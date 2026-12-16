// Local test harness: simulates full phone calls through the dialogue
// engine without Twilio. Run: npm test  (or: node test/simulate-call.js)
'use strict';

const assert = require('assert');
const { Dialogue } = require('../src/dialogue');
const { Clinic } = require('../src/clinic');

async function runCall(title, lines, phone = '+923001234567') {
  console.log(`\n=== ${title} ===`);
  const clinic = new Clinic();
  const d = new Dialogue(clinic, phone);
  console.log(`SehatLine: ${d.greet()}`);
  const replies = [];
  for (const line of lines) {
    console.log(`Caller:    ${line}`);
    const reply = await d.respond(line);
    replies.push(reply);
    console.log(`SehatLine: ${reply}`);
  }
  for (const sms of d.smsLog) console.log(`[SMS -> ${sms.to}] ${sms.body}`);
  return { d, clinic, replies };
}

(async () => {
  // 1) Urdu booking flow
  const ur = await runCall('Urdu booking — Dr. Ayesha', [
    'Mujhe Dr. Ayesha se appointment lena hai',
    'Jumma ko',
    '5:30 baje',
    'Mera naam Ali Hassan',
    'Ji haan, book kar dein',
  ]);
  assert.strictEqual(ur.d.state, 'done');
  assert.ok(ur.replies.at(-1).includes('SH-'), 'booking id in reply');
  assert.strictEqual(ur.d.smsLog.length, 1, 'SMS confirmation sent');
  assert.ok(ur.d.smsLog[0].body.includes('Ali Hassan') === false); // SMS has id/doctor, privacy-safe

  // 2) English booking by specialty (child specialist)
  const en = await runCall('English booking — child specialist', [
    'I need an appointment with the child specialist',
    'Thursday',
    '6 PM',
    'My name is Sara Imran',
    'Yes please confirm',
  ], '+923219876543');
  assert.strictEqual(en.d.state, 'done');
  assert.ok(en.replies.at(-1).includes('Dr. Bilal'));

  // 3) Reschedule existing appointment (pre-seeded for default number)
  const rs = await runCall('Reschedule existing appointment', [
    'I want to reschedule my appointment',
    'Monday',
    '10 AM',
  ]);
  assert.strictEqual(rs.d.state, 'done');
  assert.ok(rs.replies.at(-1).includes('Monday'));

  // 4) Cancel flow
  const cx = await runCall('Cancel appointment', [
    'Cancel my appointment please',
    'cancel',
  ]);
  assert.strictEqual(cx.d.state, 'done');
  assert.ok(/cancel/i.test(cx.replies.at(-1)));

  // 5) Wrong day handling + emergency guardrail
  const guard = await runCall('Guardrails — wrong day, emergency', [
    'Dr. Omar, dentist',
    'Monday',
    'I have chest pain, emergency',
  ]);
  assert.ok(guard.replies[1].includes('does not sit') || guard.replies[1].includes('nahi bethte'));
  assert.ok(guard.replies.at(-1).includes('1122'));

  console.log('\nAll simulated calls passed ✅');
})().catch((e) => { console.error('\nTEST FAILED:', e.message); process.exit(1); });
