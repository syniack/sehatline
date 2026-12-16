// SehatLine server: Twilio Conversation Relay integration.
//
// Flow:
//   1. Caller dials the Twilio number -> Twilio POSTs /voice (webhook).
//   2. We return TwiML <Connect><ConversationRelay url="wss://.../relay">
//      with Urdu+English TTS/STT language hints.
//   3. Twilio opens a WebSocket and streams JSON messages:
//        in : {type:"setup", callSid, from, ...}
//             {type:"prompt", voicePrompt:"...", lang:"ur-PK"|"en-US"}
//             {type:"interrupt"} {type:"dtmf", digit} {type:"error"}
//        out: {type:"text", token:"...", last:true}   (spoken by Twilio TTS)
//             {type:"language", ttsLanguage, transcriptionLanguage}
//             {type:"end"}                              (hang up gracefully)
//   4. Dialogue engine (src/dialogue.js) decides each reply; booking
//      confirmations are sent as real SMS via Twilio REST when
//      TWILIO_ACCOUNT_SID / TWILIO_AUTH_TOKEN / TWILIO_FROM are set,
//      otherwise logged (simulated) so local dev needs no account.
'use strict';

const http = require('http');
const { Dialogue } = require('./dialogue');
const { Clinic } = require('./clinic');

const clinic = new Clinic(); // shared schedule across calls
const PORT = process.env.PORT || 8080;
const PUBLIC_HOST = process.env.PUBLIC_HOST || `localhost:${PORT}`;

async function sendSms(to, body) {
  const { TWILIO_ACCOUNT_SID: sid, TWILIO_AUTH_TOKEN: token, TWILIO_FROM: from } = process.env;
  if (!sid || !token || !from) {
    console.log(`[SMS simulated] to=${to} :: ${body}`);
    return { simulated: true };
  }
  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: 'POST',
    headers: {
      Authorization: 'Basic ' + Buffer.from(`${sid}:${token}`).toString('base64'),
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({ To: to, From: from, Body: body }),
  });
  if (!res.ok) console.error('[SMS failed]', res.status, await res.text());
  return { simulated: false, status: res.status };
}

function twiml() {
  return `<?xml version="1.0" encoding="UTF-8"?>
<Response>
  <Connect>
    <ConversationRelay url="wss://${PUBLIC_HOST}/relay"
        welcomeGreeting="Assalam-o-Alaikum, welcome to SehatLine."
        ttsProvider="ElevenLabs" voice="21m00Tcm4TlvDq8ikWAM"
        transcriptionProvider="Deepgram" speechModel="nova-2-general"
        language="en-US" interruptible="true" />
  </Connect>
</Response>`;
}

const server = http.createServer((req, res) => {
  if (req.url === '/voice' && req.method === 'POST') {
    res.writeHead(200, { 'Content-Type': 'text/xml' });
    return res.end(twiml());
  }
  if (req.url === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    return res.end(JSON.stringify({ ok: true, service: 'sehatline' }));
  }
  res.writeHead(404); res.end('not found');
});

function attachRelay(wss) {
  wss.on('connection', (ws) => {
    let dialogue = null;
    const say = (token, lang) => {
      if (lang === 'ur') {
        ws.send(JSON.stringify({ type: 'language', ttsLanguage: 'ur-PK', transcriptionLanguage: 'ur-PK' }));
      }
      ws.send(JSON.stringify({ type: 'text', token, last: true }));
    };
    ws.on('message', async (raw) => {
      let msg;
      try { msg = JSON.parse(raw); } catch { return; }
      if (msg.type === 'setup') {
        dialogue = new Dialogue(clinic, msg.from || '+923001234567');
        console.log(`[call ${msg.callSid}] from ${msg.from}`);
        say(dialogue.greet(), dialogue.lang);
      } else if (msg.type === 'prompt' && dialogue) {
        console.log(`[caller] ${msg.voicePrompt}`);
        const reply = await dialogue.respond(msg.voicePrompt || '');
        console.log(`[sehatline] ${reply}`);
        for (const sms of dialogue.smsLog.splice(0)) await sendSms(sms.to, sms.body);
        say(reply, dialogue.lang);
        if (dialogue.state === 'done') {
          setTimeout(() => ws.send(JSON.stringify({ type: 'end' })), 4000);
        }
      } else if (msg.type === 'interrupt') {
        console.log('[caller interrupted]');
      } else if (msg.type === 'error') {
        console.error('[relay error]', msg.description);
      }
    });
  });
}

if (require.main === module) {
  let WebSocketServer;
  try {
    ({ WebSocketServer } = require('ws'));
  } catch {
    console.error('Missing dependency "ws". Run: npm install');
    process.exit(1);
  }
  const wss = new WebSocketServer({ server, path: '/relay' });
  attachRelay(wss);
  server.listen(PORT, () => console.log(`SehatLine listening on :${PORT} (POST /voice, WS /relay)`));
}

module.exports = { server, twiml, sendSms, attachRelay };
