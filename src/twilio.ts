import type { Env } from "./env";

const API = "https://api.twilio.com/2010-04-01";

function authHeader(env: Env) {
  return "Basic " + btoa(`${env.TWILIO_ACCOUNT_SID}:${env.TWILIO_AUTH_TOKEN}`);
}

export interface StartCallOptions {
  to: string;
  answerUrl: string;
  statusUrl: string;
  record: boolean;
  recordingStatusUrl: string;
  timeLimitSeconds: number;
}

export interface StartedCall {
  sid: string;
  /** True when Twilio only accepted the basic fields (trial accounts): no status callbacks, time limit or recording. */
  limited: boolean;
}

const TRIAL_LIMIT = /trial accounts have limited parameter|disallowed parameters/i;

/**
 * Ask Twilio to dial the number. Newer trial accounts reject optional fields, so on that specific
 * error we retry with fewer fields, ending with the basic To/From/Url that every account accepts.
 */
export async function startCall(env: Env, o: StartCallOptions): Promise<StartedCall> {
  const basic = { To: o.to, From: env.TWILIO_FROM_NUMBER, Url: o.answerUrl };
  const withStatus = new URLSearchParams({ ...basic, StatusCallback: o.statusUrl });
  for (const ev of ["initiated", "ringing", "answered", "completed"]) withStatus.append("StatusCallbackEvent", ev);
  const full = new URLSearchParams(withStatus);
  full.set("Timeout", "30");
  full.set("TimeLimit", String(o.timeLimitSeconds));
  if (o.record) {
    full.set("Record", "true");
    full.set("RecordingChannels", "dual");
    full.set("RecordingStatusCallback", o.recordingStatusUrl);
  }
  const attempts: [URLSearchParams, boolean][] = [
    [full, false],
    [withStatus, true],
    [new URLSearchParams(basic), true],
  ];
  let lastError = "";
  for (const [body, limited] of attempts) {
    const res = await fetch(`${API}/Accounts/${env.TWILIO_ACCOUNT_SID}/Calls.json`, {
      method: "POST",
      headers: { Authorization: authHeader(env), "Content-Type": "application/x-www-form-urlencoded" },
      body,
    });
    const data = (await res.json().catch(() => ({}))) as { sid?: string; message?: string; code?: number };
    if (res.ok && data.sid) return { sid: data.sid, limited };
    lastError = `${data.message ?? res.statusText}${data.code ? ` (code ${data.code})` : ""}`;
    if (!TRIAL_LIMIT.test(data.message ?? "")) break;
  }
  throw new Error(`Twilio refused the call: ${lastError}`);
}

/** Current status of a call, straight from Twilio (used when Twilio can't send us status updates). */
export async function getCallStatus(env: Env, callSid: string): Promise<{ status: string; duration: number | null } | null> {
  const res = await fetch(`${API}/Accounts/${env.TWILIO_ACCOUNT_SID}/Calls/${callSid}.json`, {
    headers: { Authorization: authHeader(env) },
    signal: AbortSignal.timeout(6000),
  });
  if (!res.ok) return null;
  const d = (await res.json().catch(() => ({}))) as { status?: string; duration?: string | null };
  return d.status ? { status: d.status, duration: d.duration ? Number(d.duration) : null } : null;
}

/** Hang up (or cancel, if still ringing) a call. */
export async function endCall(env: Env, callSid: string): Promise<void> {
  const res = await fetch(`${API}/Accounts/${env.TWILIO_ACCOUNT_SID}/Calls/${callSid}.json`, {
    method: "POST",
    headers: { Authorization: authHeader(env), "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ Status: "completed" }),
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { message?: string };
    throw new Error(`Twilio could not end the call: ${data.message ?? res.statusText}`);
  }
}

/** Fetch a recording's audio (Twilio requires our credentials to download it). */
export function fetchRecording(env: Env, recordingSid: string): Promise<Response> {
  return fetch(`${API}/Accounts/${env.TWILIO_ACCOUNT_SID}/Recordings/${recordingSid}.mp3`, {
    headers: { Authorization: authHeader(env) },
  });
}

/**
 * Verify the X-Twilio-Signature header: base64(HMAC-SHA1(authToken, url + sorted key+value pairs)).
 * https://www.twilio.com/docs/usage/webhooks/webhooks-security
 */
export async function validSignature(
  authToken: string,
  url: string,
  params: Record<string, string>,
  signature: string | null,
): Promise<boolean> {
  if (!signature || !authToken) return false;
  const data = url + Object.keys(params).sort().map((k) => k + params[k]).join("");
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(authToken),
    { name: "HMAC", hash: "SHA-1" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(data));
  const expected = btoa(String.fromCharCode(...new Uint8Array(mac)));
  return timingSafeEqual(expected, signature);
}

export function timingSafeEqual(a: string, b: string): boolean {
  const ea = new TextEncoder().encode(a);
  const eb = new TextEncoder().encode(b);
  let diff = ea.length ^ eb.length;
  for (let i = 0; i < Math.max(ea.length, eb.length); i++) diff |= (ea[i] ?? 0) ^ (eb[i] ?? 0);
  return diff === 0;
}

// ---- TwiML ----

export function xml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

/** What AI Boo says this turn: a Fish Audio clip, or Twilio's own voice if Fish failed. */
export type Speech = { audioUrl: string } | { text: string; voice: string; language: string };

function speak(s: Speech): string {
  if ("audioUrl" in s) return `<Play>${xml(s.audioUrl)}</Play>`;
  return `<Say voice="${xml(s.voice)}" language="${xml(s.language)}">${xml(s.text)}</Say>`;
}

/** Speak, then listen for the reply (caller can talk over AI Boo to interrupt). */
export function twimlSpeakAndListen(s: Speech, turnUrl: string, language: string): string {
  return (
    `<?xml version="1.0" encoding="UTF-8"?><Response>` +
    `<Gather input="speech" action="${xml(turnUrl)}" method="POST" language="${xml(language)}" ` +
    `speechTimeout="auto" timeout="6" actionOnEmptyResult="true">` +
    speak(s) +
    `</Gather>` +
    // Only reached if Gather somehow returns without calling the action URL.
    `<Redirect method="POST">${xml(turnUrl)}</Redirect>` +
    `</Response>`
  );
}

/** Speak a final line and hang up. */
export function twimlSpeakAndHangUp(s: Speech): string {
  return `<?xml version="1.0" encoding="UTF-8"?><Response>${speak(s)}<Hangup/></Response>`;
}

export function twimlHangUp(): string {
  return `<?xml version="1.0" encoding="UTF-8"?><Response><Hangup/></Response>`;
}
