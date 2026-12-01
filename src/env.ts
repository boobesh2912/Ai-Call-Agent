import type { Store } from "./store";

export interface Env {
  STORE: DurableObjectNamespace<Store>;

  // Secrets — set in the Cloudflare dashboard, never committed.
  TWILIO_ACCOUNT_SID: string;
  TWILIO_AUTH_TOKEN: string;
  TWILIO_FROM_NUMBER: string;
  OPENROUTER_API_KEY: string;
  FISH_API_KEY: string;
  DASHBOARD_PASSWORD: string;
  SESSION_SECRET: string;

  // Plain settings from wrangler.jsonc.
  OPENROUTER_MODEL: string;
  OPENROUTER_FALLBACK_MODEL: string;
  FISH_MODEL: string;
  FISH_VOICE_ID: string;
  FALLBACK_VOICE: string;
  SPEECH_LANGUAGE: string;
  DAILY_CALL_LIMIT: string;
  MAX_CALL_SECONDS: string;
}

export function store(env: Env) {
  return env.STORE.get(env.STORE.idFromName("main"));
}

/** Names of secrets that are not set, so the dashboard can say what is missing. */
export function missingSecrets(env: Env): string[] {
  const names = [
    "TWILIO_ACCOUNT_SID",
    "TWILIO_AUTH_TOKEN",
    "TWILIO_FROM_NUMBER",
    "OPENROUTER_API_KEY",
    "FISH_API_KEY",
    "DASHBOARD_PASSWORD",
    "SESSION_SECRET",
  ] as const;
  return names.filter((n) => !env[n]);
}
