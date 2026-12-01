# Step-by-step setup (₹0, no KYC)

Do the steps in order. Each step ends with **✅ Done when…**, so you know you can move on.
Never paste API keys into a chat, a file, or GitHub. They only go into Cloudflare (step 4).

What it costs:

| Part | Plan | Cost |
| --- | --- | --- |
| Phone calls | Twilio free trial: 75 free minutes, up to 5 verified numbers, 30 days | ₹0 |
| AI brain | OpenRouter free models (about 50 AI replies a day) | ₹0 |
| Boo's voice | Fish Audio `s2.1-pro-free`, your voice `187bde6573874285861536f026464ca3` | ₹0 while Fish keeps the free model |
| Hosting + database | Cloudflare Workers free plan | ₹0 |

Each call is capped at 2½ minutes, so **30 calls fit inside the 75 free minutes**. The app allows 5 real
calls a day, which keeps you within the free AI limit. 30 calls is about a week of testing.

---

## Step 1 — Twilio (phone calls)

You already have a trial account and two verified numbers.

1. Sign in at https://console.twilio.com.
2. **Check the sign-up country.** Trial calls only go to your sign-up country. If you signed up with
   your +91 mobile, you are fine.
3. **Verify the people you will call.** Each person must be with you to read out the code, and the
   limit is 5 numbers:
   - Type **Verified Caller IDs** in the search bar at the top of the console and open it.
   - Click **Add a new Caller ID**, enter the number with +91, choose **Call** or **Text**, and type
     the code they receive.
4. **Calls to India.** On a trial you **cannot** open Geo Permissions (Twilio asks you to upgrade).
   That's fine: trial accounts can already call their sign-up country. If you signed up with your +91
   number, skip this step and **do not upgrade**.
5. **Copy 3 values** into a notepad on your computer, not into any chat. Go to the console home page
   (click the Twilio logo, top left) and scroll down to the **Account Info** box:
   - **Account SID**: starts with `AC…`. Click the copy icon.
   - **Auth Token**: hidden as dots. Click **Show** (or the copy icon).
   - **My Twilio phone number**: in `+1…` format. If it's empty, click **Get phone number** in that
     box first. It's free on the trial.

✅ Done when your friends' numbers are listed under Verified Caller IDs and you have the 3 values.

On the trial, each call starts with a short Twilio "trial account" message. The person presses any
key, then AI Boo speaks.

## Step 2 — OpenRouter (AI brain)

1. Sign up at https://openrouter.ai (Google login works).
2. Go to https://openrouter.ai/settings/keys → **Create Key**, name it `ai-boo`, and leave the credit
   limit empty.
3. Copy the key (`sk-or-v1-…`) into your notepad. It is shown only once.

You don't need to add credit. The app picks free models automatically.

✅ Done when you have the `sk-or-v1-…` key saved.

## Step 3 — Fish Audio (your voice)

1. Sign in at https://fish.audio → **API** (or Developer) → **API Keys** → **Create**.
2. Copy the key into your notepad.
3. The voice model ID is already set in the app, so you don't need to change anything.

If an old key was ever shared anywhere (for example inside a `curl` command with `Bearer sk-fish-…`), delete it
on this page and use a new one. The voice model ID can be public; the API key cannot.

✅ Done when you have a fresh Fish API key saved.

## Step 4 — Cloudflare (put the app online)

1. Sign up at https://dash.cloudflare.com (free plan).
2. In the left menu, open **Compute (Workers) → Workers & Pages** and click **Create application**.
3. Choose **Import a repository**, then **Connect GitHub**. Allow access to **Ai-Call-Agent** and select
   it.
4. On the settings screen:
   - Project name: `garitech-ai-caller` (it must match the name in the code).
   - Build command: leave empty.
   - Deploy command: `npx wrangler deploy` (usually filled in already).
   - Click **Create and deploy**, then wait about a minute for the green **Success**.
5. Open the Worker, go to **Settings → Variables and Secrets**, and click **+ Add**. Add these one by one. Each
   one has Type **Secret**:

   | Variable name | Value |
   | --- | --- |
   | `TWILIO_ACCOUNT_SID` | `AC…` from step 1 |
   | `TWILIO_AUTH_TOKEN` | Auth Token from step 1 |
   | `TWILIO_FROM_NUMBER` | your Twilio number, like `+14155550123` |
   | `OPENROUTER_API_KEY` | `sk-or-v1-…` from step 2 |
   | `FISH_API_KEY` | key from step 3 |
   | `DASHBOARD_PASSWORD` | a password you make up, for logging in to the app |
   | `SESSION_SECRET` | any 40+ random characters (mash the keyboard) |

   Click **Deploy** after adding them.
6. Copy your app's address from the top of the Worker page. It looks like
   `https://garitech-ai-caller.<your-name>.workers.dev`.

✅ Done when you open that address, see the **AI Boo** login, and can log in with your password.

## Step 5 — Test without calling anyone

1. Open **Settings → Run system check** and wait up to 30 seconds. Every row should be ✓:
   - Twilio login
   - Twilio caller number
   - Twilio: calls to India
   - Twilio verified numbers
   - OpenRouter AI
   - **Fish Audio voice**: press ▶ and you should hear **your** voice say "Hi Boobesh, this is AI Boo…"
2. Click **Test 7 conversations**. It checks that AI Boo:
   - never quotes prices
   - ends politely when someone is busy, not interested, or has the wrong number
   - admits it is an AI
   - gives the real source of the number
   - honours "don't call me again"
3. Open **Test chat**, tick **Voice**, and have a practice conversation by typing.

✅ Done when everything is ✓. If anything shows ✗, send the red message to Claude.

## Step 6 — First real call

1. Open **New call**. Enter **your own** verified mobile, set **Source** to "Pilot tester…" and
   **Permission** to "Explicitly agreed to a test call".
2. Click **Check eligibility**, then **📞 Start AI call**.
3. Answer your phone, press any key after the Twilio trial message, and talk to AI Boo.
4. Watch the call window: live status, transcript, then summary and outcome after you hang up.

Then call your friends. They must be verified in step 1.3.

## If something goes wrong

| What you see | Fix |
| --- | --- |
| Call fails with "permission to call +91…" | Your Twilio sign-up number wasn't Indian. Trial calls only go to the sign-up country. |
| Call fails with "unverified number" | Step 1.3 (verify that number) |
| AI Boo says "I'm having a technical problem" | Free AI limit reached for today (resets 5:30 am IST) or OpenRouter key wrong. Run System check. |
| Voice sounds like a different woman's voice | Fish failed and the backup voice was used. Run System check; check `FISH_API_KEY`. |
| "Daily limit of 5 real calls reached" | Wait until midnight India time, or raise `DAILY_CALL_LIMIT` in `wrangler.jsonc` |
| Long pause (2–4 s) before each reply | Normal for this free setup |
