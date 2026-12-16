# SehatLine — Urdu/English Clinic Appointment Hotline

**Twilio Voice AI Hackathon (Devpost) · Track 1: The Voice AI Agent · $30,000 prize pool**

![SehatLine cover](cover.png)

In Pakistan, most clinic appointments are still booked by phone — and most
callers are more comfortable in Urdu than English. SehatLine is a real-time
voice agent patients can simply **call**: it understands Urdu (Roman or
script) and English, checks doctor availability, books / reschedules /
cancels appointments, confirms the fee before booking, and sends an SMS
confirmation. No app, no internet, no literacy barrier.

## Demo flow

> **Caller:** Mujhe Dr. Ayesha se appointment lena hai
> **SehatLine:** Dr. Ayesha Khan, General Physician, Monday, Wednesday, Friday ko bethte hain. Aap ko konsa din munasib hai?
> **Caller:** Jumma ko … 5:30 baje … Mera naam Ali Hassan
> **SehatLine:** Tasdeeq kar dein: Ali Hassan, Dr. Ayesha Khan ke saath, Friday 5:30 PM. Fees 1500 rupay hai. Book kar dun?
> **Caller:** Ji haan
> **SehatLine:** Ho gaya! Appointment SH-1002 book hai. SMS tasdeeq bhej di hai.

## Architecture

```
Caller ──PSTN──▶ Twilio number ──POST /voice──▶ TwiML <ConversationRelay>
                                                      │ wss://…/relay
                              ┌───────────────────────▼───────────────────────┐
                              │  src/server.js                                │
                              │  Conversation Relay WS: setup/prompt/       │
                              │  interrupt/dtmf in, text/language/end out   │
                              └───────────────────────┬───────────────────────┘
                                                      ▼
                              ┌───────────────────────────────────────────────┐
                              │  src/dialogue.js  bilingual state machine     │
                              │  language detect · day/slot parsing (Urdu +   │
                              │  English) · confirm-before-book · emergency   │
                              │  guardrail (1122) · LLM-ready respond() seam  │
                              └───────────────────────┬───────────────────────┘
                                                      ▼
                              ┌───────────────────────────────────────────────┐
                              │  src/clinic.js  doctors, slots, bookings      │
                              │  (simulated; swaps for clinic EHR/schedule    │
                              │   API in production)                          │
                              └───────────────────────────────────────────────┘
        Booking confirmed ──▶ Twilio SMS REST API (simulated/logged locally)
```

**Why a state machine + LLM seam?** Booking is a safety-critical
transaction: never double-book, always confirm fee and time, always
escalate emergencies. The deterministic state machine owns those
guarantees; `Dialogue.respond()` is the single seam where an LLM
(e.g. Muse) plugs in to phrase replies and handle free-form speech,
with the state machine still validating every booking action.

**Language handling:** per-turn detection (Urdu script, Roman Urdu
keywords, English), replies in the caller's language, and a
`{type:"language"}` message switches Twilio TTS/STT to `ur-PK` mid-call.
Urdu day names (Jumma, Peer, Mangal…) and "5:30 baje" time expressions
are parsed natively.

## Run locally (no Twilio account needed)

```bash
npm test          # simulates 5 full calls: Urdu booking, English booking,
                  # reschedule, cancel, guardrails — with assertions
```

## Run with Twilio

```bash
npm install
PUBLIC_HOST=your-public-host.example.com npm start   # POST /voice, WS /relay
# expose locally: ngrok http 8080  →  PUBLIC_HOST=<ngrok-host>
```

1. In Twilio Console, set your number's Voice webhook to
   `https://<PUBLIC_HOST>/voice` (POST).
2. Call the number and talk.
3. For real SMS confirmations set `TWILIO_ACCOUNT_SID`,
   `TWILIO_AUTH_TOKEN`, `TWILIO_FROM`; without them SMS is logged as
   simulated.

## Files

| File | Purpose |
|---|---|
| `src/server.js` | TwiML webhook + Conversation Relay WebSocket + SMS |
| `src/dialogue.js` | Bilingual dialogue engine (state machine, LLM seam) |
| `src/clinic.js` | Simulated clinic: 4 doctors, slots, booking store |
| `test/simulate-call.js` | Local call simulator + assertions (no Twilio) |
| `PLAN.md` | Hackathon submission checklist and timeline |

## Safety & honesty

- Emergency symptoms → immediate 1122 escalation, never medical advice.
- Fee and time always confirmed aloud before booking.
- Demo data is simulated; no real patient data.
- MIT licensed.

## Screenshots

Cover image above; call demo video to be added before final submission. Live phone number will be listed here once wired to Twilio.
