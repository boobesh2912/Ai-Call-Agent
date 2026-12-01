import type { Env } from "./env";
import { timingSafeEqual } from "./twilio";

const COOKIE = "gt_session";
const TTL_SECONDS = 7 * 24 * 3600;

export async function hmacHex(secret: string, data: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
  ]);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(data));
  return [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

export async function isLoggedIn(req: Request, env: Env): Promise<boolean> {
  if (!env.SESSION_SECRET) return false;
  const cookie = req.headers.get("Cookie") ?? "";
  const m = cookie.match(new RegExp(`(?:^|;\\s*)${COOKIE}=([0-9]+)\\.([0-9a-f]{64})`));
  if (!m) return false;
  const exp = Number(m[1]);
  if (!Number.isFinite(exp) || exp < Date.now() / 1000) return false;
  return timingSafeEqual(await hmacHex(env.SESSION_SECRET, `admin:${exp}`), m[2]!);
}

export async function login(req: Request, env: Env): Promise<Response> {
  if (!env.DASHBOARD_PASSWORD || !env.SESSION_SECRET) {
    return Response.json({ error: "DASHBOARD_PASSWORD and SESSION_SECRET are not set in Cloudflare yet." }, { status: 503 });
  }
  const body = (await req.json().catch(() => ({}))) as { password?: string };
  if (!body.password || !timingSafeEqual(body.password, env.DASHBOARD_PASSWORD)) {
    await new Promise((r) => setTimeout(r, 800)); // slow down guessing
    return Response.json({ error: "Wrong password." }, { status: 401 });
  }
  const exp = Math.floor(Date.now() / 1000) + TTL_SECONDS;
  const value = `${exp}.${await hmacHex(env.SESSION_SECRET, `admin:${exp}`)}`;
  return Response.json(
    { ok: true },
    { headers: { "Set-Cookie": `${COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${TTL_SECONDS}` } },
  );
}

/** Per-call secret put in the webhook URLs we give Twilio (backup to Twilio's signature). */
export async function callKey(env: Env, callId: string): Promise<string> {
  return (await hmacHex(env.SESSION_SECRET || env.TWILIO_AUTH_TOKEN, `twilio:${callId}`)).slice(0, 32);
}

export function logout(): Response {
  return Response.json({ ok: true }, { headers: { "Set-Cookie": `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0` } });
}
