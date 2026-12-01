# AI Boo — Gari Tech outbound AI calling agent

A web dashboard where you type a name and phone number, click **Start AI call**, and a real phone rings.
When the person answers, **AI Boo** says it is an AI assistant from Gari Tech, then holds a short
conversation in Boo's cloned voice. It saves the transcript, a summary, the lead details, and an
optional recording.

Basic MVP for a controlled pilot: one operator, calls one at a time, English only.

## How it works

```
Dashboard (browser) ──► Cloudflare Worker ──► Twilio dials the phone
                                │
   person speaks ──► Twilio speech-to-text ──► Worker ──► OpenRouter (AI reply)
                                                  └────► Fish Audio (Boo's voice, MP3)
   person hears  ◄── Twilio plays the MP3 ◄───────┘
```

- **Twilio** places the call, turns the caller's speech into text, and plays our audio.
- **OpenRouter** writes AI Boo's next sentence. With `OPENROUTER_MODEL = "auto-free"` (the default),
  the app picks the best currently-free models (ids ending `:free`), so the AI costs ₹0. To use a
  paid model instead, put its id in `wrangler.jsonc`.
- **Fish Audio** speaks each reply in voice `187bde6573874285861536f026464ca3`. If Fish fails, that
  sentence is spoken in Twilio's built-in Indian English voice, so the call does not drop.
- **Cloudflare Worker + Durable Object (SQLite)** host the dashboard, handle the Twilio webhooks, and
  store calls, transcripts and the do-not-call list. All of this runs on the free plan.

Each reply takes about 2–4 seconds to come back. AI Boo is listening while it talks, so if the person
starts speaking, AI Boo stops and listens.

## Safety rules built in

- AI Boo's first sentence always says it is **an AI assistant**, calling on Boo's behalf.
- No call goes out without: a valid number, a contact source, a permission basis, a purpose, **and**
  you clicking **Start AI call** on the confirmation panel.
- If someone says "don't call me again" (or something similar), the call ends and their number goes on the
  **do-not-call list**. A simple rule catches this, so it works even when the AI is down. Numbers on
  that list can never be dialled, and the app has no way to remove them.
- Daily limit on real calls (`DAILY_CALL_LIMIT`, default 5, which fits OpenRouter's free 50 AI
  requests a day). Each call is capped at `MAX_CALL_SECONDS` (default 150), so 30 calls fit in
  Twilio's 75 free trial minutes.
- Kill switch: **Settings → Real phone calls allowed**.
- AI Boo only states the facts on **Settings → What AI Boo may say**. It never quotes a price unless
  you add one there.
- Recording is off by default. When you tick it, AI Boo tells the person the call is recorded.
- Every Twilio webhook must carry a valid Twilio signature. API keys live only in Cloudflare
  secrets and never reach the browser.

## Setup (one time)

For a slower, click-by-click version, see **SETUP.md**.

### 1. Twilio
1. In the Twilio console, go to **Phone Numbers → Verified Caller IDs** and verify each mobile you will
   test on. A trial account can only call verified numbers.
2. Allow calls to India: open
   <https://console.twilio.com/us1/develop/voice/settings/geo-permissions> (or search "Geo
   permissions" in the Twilio console search bar). Under **Asia**, tick **India**, then **Save**.
3. Note these three values:
   - **Account SID** and **Auth Token**, from the console home page.
   - Your **Twilio phone number**, in +1… format.

Trial accounts play a short "trial account" message on every call, and the person must press a key
before AI Boo starts. Upgrading the Twilio account removes this.

### 2. OpenRouter
Create an API key at <https://openrouter.ai/keys> and add a few dollars of credit.

### 3. Fish Audio
Create an API key at <https://fish.audio> (API keys page). The voice ID is already set in
`wrangler.jsonc`.

### 4. Deploy to Cloudflare (no terminal needed)
1. Go to <https://dash.cloudflare.com> and open **Workers & Pages → Create → Import a repository**.
2. Connect GitHub and pick this repository (`Ai-Call-Agent`). Keep the default settings and click
   **Deploy**.
3. Open the new Worker, then **Settings → Variables and Secrets**. Add each of these as type
   **Secret**:

   | Name | Value |
   | --- | --- |
   | `TWILIO_ACCOUNT_SID` | from Twilio |
   | `TWILIO_AUTH_TOKEN` | from Twilio |
   | `TWILIO_FROM_NUMBER` | your Twilio number, e.g. `+1415…` |
   | `OPENROUTER_API_KEY` | from OpenRouter |
   | `FISH_API_KEY` | from Fish Audio |
   | `DASHBOARD_PASSWORD` | a password you choose for logging in |
   | `SESSION_SECRET` | any long random text (e.g. mash the keyboard for 40 characters) |

4. Open the Worker's URL (`https://garitech-ai-caller.<your-name>.workers.dev`) and log in.

Every push to `main` redeploys automatically.

## Test it (do this first)

Open **Settings → System check**. Nothing here places a phone call.

- **Run system check** tests:
  - your Twilio login
  - that your caller number belongs to your account
  - that India is allowed in Geo Permissions
  - your list of verified numbers
  - one OpenRouter reply
  - a clip in **your exact Fish voice**: press play and it should sound like you
- **Test 7 conversations** runs practice calls through the real AI and checks that AI Boo:
  - never quotes a price
  - ends politely when the person is busy, not interested, or reached a wrong number
  - always admits it is an AI
  - states the real source of the number
  - records a do-not-call request

When everything is ✓, place one real call to your own verified mobile.

## Using it

1. **Test chat** first. You type what the caller would say, and AI Boo replies using the same AI as a
   real call. Tick **Voice** to hear the Fish Audio voice. No phone call is placed.
2. **New call**. Fill in the form, then **Check eligibility**, review the panel, and click **Start AI
   call**. The call opens in a window that shows its live status, an **End call now** button and the
   transcript.
3. After the call ends, the summary, category (e.g. *Qualified lead*, *Not interested*) and lead
   fields appear within a few seconds.

## Developing locally

```bash
npm install
cp .dev.vars.example .dev.vars   # fill in real values
npm run dev                      # http://localhost:8787
npm run check                    # typecheck + unit tests
```

Twilio cannot reach `localhost`, so real phone calls only work from the deployed Worker. Test chat
works locally.

## Not in this version (planned)
Google Sheets sync, Tamil/Tanglish, an Indian caller ID (Exotel, after KYC), transfer to a human,
calendar booking, and multiple operators.

## Licences and compliance
- Check that Fish Audio's terms for the model in `FISH_MODEL` allow business calls before using it on real
  prospects. Use only voices you own or have permission to clone.
- Before calling real prospects in India (not consenting testers), confirm the TRAI/DLT
  commercial-calling requirements with your telecom provider. A trial Twilio number is for testing only.
