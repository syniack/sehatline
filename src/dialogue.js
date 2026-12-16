// SehatLine dialogue engine: bilingual (Urdu Roman + English) state machine.
//
// Rule-based today so the demo is deterministic and free to run; every
// turn goes through `respond()`, which is the single seam where an LLM
// (e.g. Muse) plugs in later: set LLM_API_KEY and swap `llmRespond()`
// to call the model with the same state + clinic tools. The state
// machine keeps booking safety (never double-book, always confirm)
// even when the LLM phrases the replies.
'use strict';

const { Clinic } = require('./clinic');

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const DAY_UR = { peer: 'Monday', mangal: 'Tuesday', budh: 'Wednesday', jumerat: 'Thursday',
                 jumma: 'Friday', hafta: 'Saturday', itwar: 'Sunday', kal: null, aaj: null };

function detectLang(text, current) {
  if (/[\u0600-\u06FF]/.test(text)) return 'ur';
  const urduWords = /\b(mujhe|chahiye|hai|hain|karna|kar dein|doctor sahab|appointment lena|waqt|kal|aaj|shukriya|theek|nahi|ji|mera|meri|naam|bukhar|bachon|daanton)\b/i;
  if (urduWords.test(text)) return 'ur';
  if (/\b(i|want|need|please|book|appointment|tomorrow|today|thanks|yes|no)\b/i.test(text)) return 'en';
  return current || 'en';
}

function parseDay(text) {
  const t = text.toLowerCase();
  for (const d of DAYS) if (t.includes(d.toLowerCase())) return d;
  for (const [ur, en] of Object.entries(DAY_UR)) if (en && t.includes(ur)) return en;
  if (/\bkal\b|tomorrow/.test(t)) return DAYS[(new Date().getDay()) % 7]; // tomorrow
  if (/\baaj\b|today/.test(t)) return DAYS[(new Date().getDay() + 6) % 7]; // today
  return null;
}

function parseSlot(text, slots) {
  const t = text.toLowerCase().replace(/\./g, '');
  for (const s of slots) {
    const [time, ap] = s.split(' ');
    const [h, m] = time.split(':');
    if (t.includes(s.toLowerCase()) || t.includes(`${h}:${m}`) ||
        new RegExp(`\\b${h}\\s*(baje|${ap.toLowerCase()})\\b`).test(t) ||
        (m === '00' && new RegExp(`\\b${h}\\b`).test(t))) return s;
  }
  return null;
}

const STR = {
  greet: {
    en: "Assalam-o-Alaikum, welcome to SehatLine. I can book, reschedule or cancel a clinic appointment. Which doctor would you like to see?",
    ur: "Assalam-o-Alaikum, SehatLine mein khush amdeed. Main appointment book, tabdeel ya cancel kar sakti hun. Aap kis doctor se milna chahenge?",
  },
  askDay: {
    en: (d) => `${d.name}, ${d.specialty}, sits on ${d.days.join(', ')}. Which day suits you?`,
    ur: (d) => `${d.name}, ${d.specialty}, ${d.days.join(', ')} ko bethte hain. Aap ko konsa din munasib hai?`,
  },
  noClinicThatDay: {
    en: (d, day) => `Sorry, ${d.name} does not sit on ${day}. Available days are ${d.days.join(', ')}. Which one?`,
    ur: (d, day) => `Maazrat, ${d.name} ${day} ko nahi bethte. Woh ${d.days.join(', ')} ko hote hain. Konsa din rakhen?`,
  },
  askSlot: {
    en: (day, slots) => `On ${day}, available times are ${slots.join(', ')}. Which time?`,
    ur: (day, slots) => `${day} ko yeh waqt dastiyab hain: ${slots.join(', ')}. Konsa waqt rakhen?`,
  },
  askName: {
    en: "And the patient's name, please?",
    ur: "Mareez ka naam bata dein, please?",
  },
  confirm: {
    en: (a, d) => `Please confirm: ${a.patient} with ${d.name} on ${a.day} at ${a.slot}. Fee is ${d.fee} rupees. Shall I book it?`,
    ur: (a, d) => `Tasdeeq kar dein: ${a.patient}, ${d.name} ke saath, ${a.day} ${a.slot}. Fees ${d.fee} rupay hai. Book kar dun?`,
  },
  booked: {
    en: (a, d) => `Done! Appointment ${a.id} is booked with ${d.name} on ${a.day} at ${a.slot}. An SMS confirmation has been sent to your number. Please arrive 10 minutes early.`,
    ur: (a, d) => `Ho gaya! Appointment ${a.id}, ${d.name} ke saath, ${a.day} ${a.slot} par book hai. SMS tasdeeq aap ke number par bhej di hai. Baraye meharbani 10 minute pehle tashreef layein.`,
  },
  cancelled: {
    en: (a) => `Appointment ${a.id} has been cancelled. An SMS has been sent. Anything else?`,
    ur: (a) => `Appointment ${a.id} cancel kar di hai. SMS bhej diya hai. Aur kuch?`,
  },
  rescheduled: {
    en: (a, d) => `Done! Appointment ${a.id} moved to ${a.day} at ${a.slot} with ${d.name}. SMS confirmation sent.`,
    ur: (a, d) => `Ho gaya! Appointment ${a.id} ab ${a.day} ${a.slot} par hai, ${d.name} ke saath. SMS tasdeeq bhej di hai.`,
  },
  existing: {
    en: (list) => `You have: ${list}. Would you like to reschedule or cancel?`,
    ur: (list) => `Aap ki appointment: ${list}. Tabdeel karun ya cancel?`,
  },
  noneExisting: {
    en: "I don't see an appointment on this number. Shall I book a new one? Which doctor?",
    ur: "Is number par koi appointment nahi mili. Nayi book kar dun? Kis doctor ke saath?",
  },
  fallback: {
    en: "Sorry, I didn't catch that. You can say a doctor's name, like Dr. Ayesha, or say 'child specialist'.",
    ur: "Maazrat, samajh nahi aaya. Doctor ka naam bol dein, jaise Dr. Ayesha, ya 'bachon ke doctor' keh dein.",
  },
  bye: {
    en: "Thank you for calling SehatLine. Allah Hafiz, take care!",
    ur: "SehatLine par call karne ka shukriya. Allah Hafiz, apna khayal rakhen!",
  },
  emergency: {
    en: "This sounds urgent. SehatLine is for appointments only — please call 1122 or go to the nearest emergency department right away.",
    ur: "Yeh urgent lag raha hai. SehatLine sirf appointments ke liye hai — baraye meharbani foran 1122 par call karein ya qareebi emergency jayein.",
  },
};

class Dialogue {
  constructor(clinic = new Clinic(), callerPhone = '+923001234567') {
    this.clinic = clinic;
    this.phone = callerPhone;
    this.lang = 'en';
    this.state = 'greet';
    this.draft = {};
    this.smsLog = []; // simulated SMS confirmations
  }

  sms(to, body) { this.smsLog.push({ to, body }); }

  greet() { this.state = 'choose_doctor'; return STR.greet[this.lang]; }

  async respond(text) {
    // LLM seam: if configured, an LLM can rephrase/route here while the
    // state machine below remains the source of truth for bookings.
    this.lang = detectLang(text, this.lang);
    const t = text.toLowerCase();
    const L = this.lang;

    if (/(emergency|chest pain|seene mein dard|behosh|unconscious|bleeding|khoon beh)/.test(t)) {
      return STR.emergency[L];
    }
    if (/(bye|allah hafiz|shukriya.*bas|that'?s all|kuch nahi)/.test(t) && this.state !== 'confirm') {
      this.state = 'done'; return STR.bye[L];
    }

    switch (this.state) {
      case 'choose_doctor': {
        if (/(reschedule|tabdeel|change|cancel|mansookh)/.test(t)) return this.showExisting(t);
        const doc = this.clinic.findDoctor(text);
        if (!doc) return STR.fallback[L];
        this.draft = { doctorId: doc.id };
        this.state = 'choose_day';
        return STR.askDay[L](doc);
      }
      case 'choose_day': {
        const doc = this.clinic.doctorById(this.draft.doctorId);
        const day = parseDay(text);
        if (!day) return STR.askDay[L](doc);
        const slots = this.clinic.availableSlots(doc, day);
        if (!slots.length) return STR.noClinicThatDay[L](doc, day);
        this.draft.day = day; this.draft.slots = slots;
        this.state = 'choose_slot';
        return STR.askSlot[L](day, slots);
      }
      case 'choose_slot': {
        const slot = parseSlot(text, this.draft.slots);
        if (!slot) return STR.askSlot[L](this.draft.day, this.draft.slots);
        this.draft.slot = slot;
        this.state = 'ask_name';
        return STR.askName[L];
      }
      case 'ask_name': {
        const name = text.replace(/^(mera naam|my name is|name is|patient is)\s+/i, '').trim();
        if (name.length < 2) return STR.askName[L];
        this.draft.patient = name.replace(/\b\w/g, c => c.toUpperCase());
        this.state = 'confirm';
        const doc = this.clinic.doctorById(this.draft.doctorId);
        return STR.confirm[L](this.draft, doc);
      }
      case 'confirm': {
        if (/(yes|ji|haan|theek|confirm|book kar|ok)/.test(t)) {
          const appt = this.clinic.book({ ...this.draft, phone: this.phone });
          const doc = this.clinic.doctorById(this.draft.doctorId);
          this.state = 'done';
          if (!appt) return STR.fallback[L];
          this.sms(this.phone,
            `SehatLine: Appointment ${appt.id} confirmed with ${doc.name} on ${appt.day} at ${appt.slot}. Fee Rs ${doc.fee}. Reply CANCEL to cancel.`);
          return STR.booked[L](appt, doc);
        }
        this.state = 'choose_doctor'; this.draft = {};
        return STR.fallback[L];
      }
      case 'existing': {
        const mine = this.clinic.findByPhone(this.phone);
        if (!mine.length) { this.state = 'choose_doctor'; return STR.noneExisting[L]; }
        const appt = mine[0];
        const doc = this.clinic.doctorById(appt.doctorId);
        if (/(cancel|mansookh)/.test(t)) {
          this.clinic.cancel(appt.id);
          this.sms(this.phone, `SehatLine: Appointment ${appt.id} cancelled.`);
          this.state = 'done';
          return STR.cancelled[L](appt);
        }
        const day = parseDay(text);
        if (day) {
          const slots = this.clinic.availableSlots(doc, day);
          if (!slots.length) return STR.noClinicThatDay[L](doc, day);
          this.draft = { rescheduleId: appt.id, day, slots };
          this.state = 'reschedule_slot';
          return STR.askSlot[L](day, slots);
        }
        return STR.existing[L](this.describe(mine));
      }
      case 'reschedule_slot': {
        const slot = parseSlot(text, this.draft.slots);
        if (!slot) return STR.askSlot[L](this.draft.day, this.draft.slots);
        const appt = this.clinic.reschedule(this.draft.rescheduleId, this.draft.day, slot);
        const doc = this.clinic.doctorById(appt.doctorId);
        this.sms(this.phone,
          `SehatLine: Appointment ${appt.id} moved to ${appt.day} at ${appt.slot} with ${doc.name}.`);
        this.state = 'done';
        return STR.rescheduled[L](appt, doc);
      }
      default:
        this.state = 'choose_doctor';
        return STR.greet[L];
    }
  }

  describe(list) {
    return list.map(a => {
      const d = this.clinic.doctorById(a.doctorId);
      return `${a.id} with ${d.name} on ${a.day} at ${a.slot}`;
    }).join('; ');
  }

  showExisting() {
    const mine = this.clinic.findByPhone(this.phone);
    if (!mine.length) return STR.noneExisting[this.lang];
    this.state = 'existing';
    return STR.existing[this.lang](this.describe(mine));
  }
}

module.exports = { Dialogue, detectLang, parseDay, parseSlot };
