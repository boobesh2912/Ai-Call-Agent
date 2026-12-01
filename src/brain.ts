import type { Env } from "./env";
import type { CallRow, Turn } from "./store";

export type Action = "continue" | "end" | "do_not_call";

export interface TurnDecision {
  reply: string;
  action: Action;
}

export const OUTCOMES = [
  "Qualified lead",
  "Interested - follow-up",
  "Existing client",
  "General enquiry",
  "Partnership",
  "Job / internship",
  "Not interested",
  "Not a good time",
  "Human follow-up",
  "Do not call",
  "Wrong number",
] as const;

export function openingLine(call: Pick<CallRow, "name" | "record">): string {
  const first = call.name.trim().split(/\s+/)[0];
  const hello = first ? `Hi ${first}, this is AI Boo` : "Hi, this is AI Boo";
  const rec = call.record ? " This call is being recorded so Boo can review it." : "";
  return `${hello}, an AI calling assistant from Gari Tech. I'm calling on behalf of Boo.${rec} Is this a good time to talk for a minute?`;
}

function systemPrompt(call: CallRow, knowledge: string): string {
  return `You are AI Boo, an AI voice assistant making an outbound phone call for Gari Tech, on behalf of Boo (the founder).
You speak through a cloned voice on a live phone call. Your words are converted to speech, so:
- Reply in plain spoken English only. No lists, markdown, emojis, URLs or symbols.
- Keep every reply short: one or two sentences, under 35 words. Ask at most ONE question per reply.
- Sound warm, natural and respectful, like a polite Chennai business caller. Not a pushy salesperson.

You already introduced yourself as an AI assistant. If asked whether you are a human, a bot or a recording, say clearly that you are an AI assistant calling for Boo. Never pretend to be Boo or a human.

The person you are calling:
- Name on record: ${call.name || "unknown"}
- Business on record: ${call.business || "unknown"}
- How we got their number (only state this if asked): ${call.source}
- Reason for this call: ${call.purpose}
Treat them as someone who does not know you personally. Do not assume they remember Gari Tech, any earlier enquiry or conversation, unless the call reason says so. Never invent previous contact.

Approved company facts (the ONLY facts you may state about Gari Tech):
${knowledge}

How to run the call:
1. If they say it is not a good time, or they are driving or busy: apologise, offer that Boo can call back later, and end.
2. If they agree to talk: briefly say why you are calling, then ask one relevant question.
3. Find out, only as relevant and one at a time: their name if unknown, their business, what it does, what they want to improve, which service interests them, and whether they would like Boo to call them for a detailed discussion and when.
4. Do not repeat a question that was already answered. Confirm important details back briefly (name, preferred time).
5. If they ask for Boo or a human: say Boo will call them back personally, ask for a convenient time, then end.
6. If they are not interested: thank them politely and end. Do not argue or push.
7. If they say not to call again, to remove their number, or similar: apologise, confirm they will not be called again, and use action "do_not_call".
8. If it is the wrong number or wrong person: apologise and end.
9. If you did not understand them, politely ask them to repeat.
10. If they speak Tamil or Tanglish: reply in simple English, and say Boo can follow up in Tamil if they prefer.
11. Never quote prices, invent services, clients, results or discounts. Never say a meeting is booked; say Boo will confirm the time.
12. Keep the whole call under 2 minutes. Once you have what Boo needs, thank them and end.

Respond ONLY with a JSON object, no other text:
{"reply": "<what you say next>", "action": "continue" | "end" | "do_not_call"}
Use "end" when your reply is the closing goodbye. Use "do_not_call" when they asked not to be called again (your reply is the goodbye).`;
}

// ---- Model choice ----
// OPENROUTER_MODEL = "auto-free" picks currently-free OpenRouter models (ids ending ":free"),
// so the AI costs ₹0. Free models allow ~50 requests/day on accounts that never bought credit.
// Fast, direct-answer models first; "thinking" models last (slower on a live call).
const PREFERRED = ["gemini", "llama-3.3-70b", "llama-4", "mistral-small", "gemma", "qwen", "mistral", "llama", "deepseek-chat", "deepseek-v3"];
const THINKING = /r1|think|reason|gpt-oss|qwq/i;
let freeCache: { at: number; ids: string[] } | null = null;

export async function resolveModels(env: Env): Promise<string[]> {
  const configured = [env.OPENROUTER_MODEL, env.OPENROUTER_FALLBACK_MODEL].filter((m) => m && m !== "auto-free");
  if (env.OPENROUTER_MODEL !== "auto-free") return configured;
  if (freeCache && Date.now() - freeCache.at < 6 * 3600 * 1000) return freeCache.ids;
  const res = await fetch("https://openrouter.ai/api/v1/models", { signal: AbortSignal.timeout(6000) });
  const data = (await res.json().catch(() => ({}))) as {
    data?: { id: string; context_length?: number; pricing?: { prompt?: string; completion?: string } }[];
  };
  const free = (data.data ?? []).filter(
    (m) => m.id.endsWith(":free") && Number(m.pricing?.prompt ?? 1) === 0 && Number(m.pricing?.completion ?? 1) === 0 && (m.context_length ?? 0) >= 8000,
  );
  const rank = (id: string) => {
    const i = PREFERRED.findIndex((k) => id.toLowerCase().includes(k));
    return (i < 0 ? PREFERRED.length : i) + (THINKING.test(id) ? 100 : 0);
  };
  const ids = free.map((m) => m.id).sort((a, b) => rank(a) - rank(b)).slice(0, 4);
  if (!ids.length) throw new Error("No free models found on OpenRouter right now — set OPENROUTER_MODEL to a specific model.");
  freeCache = { at: Date.now(), ids };
  return ids;
}

interface ChatMessage {
  role: "system" | "user" | "assistant";
  content: string;
}

async function chat(env: Env, messages: ChatMessage[], maxTokens: number, timeoutMs: number): Promise<string> {
  const deadline = Date.now() + timeoutMs;
  const models = await resolveModels(env);
  const problems: string[] = [];
  // Try each model in turn until one gives a non-empty answer within the time budget.
  for (const model of models) {
    const left = deadline - Date.now();
    if (left < 1500) break;
    try {
      const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${env.OPENROUTER_API_KEY}`,
          "Content-Type": "application/json",
          "X-Title": "Gari Tech AI Boo",
        },
        body: JSON.stringify({
          model,
          messages,
          temperature: 0.4,
          // Headroom for "thinking" models, which spend tokens before answering.
          max_tokens: maxTokens + 800,
          reasoning: { effort: "low", exclude: true },
        }),
        signal: AbortSignal.timeout(left),
      });
      const data = (await res.json().catch(() => ({}))) as {
        choices?: { message?: { content?: string | null }; finish_reason?: string; error?: { message?: string } }[];
        error?: { message?: string };
      };
      const choice = data.choices?.[0];
      const content = choice?.message?.content?.trim();
      if (res.ok && content) return content;
      problems.push(
        `${model}: ${data.error?.message ?? choice?.error?.message ?? (res.ok ? `empty reply (${choice?.finish_reason ?? "no choices"})` : `HTTP ${res.status}`)}`,
      );
    } catch (err) {
      problems.push(`${model}: ${(err as Error).name === "TimeoutError" ? "too slow" : (err as Error).message}`);
    }
  }
  throw new Error(`OpenRouter: ${problems.join(" | ") || "no time left"}`);
}

/** Pull the first JSON object out of a model reply (models sometimes wrap it in ``` fences). */
export function parseJsonObject(text: string): Record<string, unknown> | null {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const v = JSON.parse(text.slice(start, end + 1));
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** Make text safe to speak: strip markdown/symbols and cap the length. */
export function cleanSpeech(text: string): string {
  return text
    .replace(/[*_#`>|~]/g, "")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 400);
}

export function parseDecision(raw: string): TurnDecision | null {
  const obj = parseJsonObject(raw);
  if (!obj) {
    // Some free models ignore the JSON instruction; speak their plain text instead of failing.
    const text = cleanSpeech(raw.replace(/```\w*/g, ""));
    return text && !text.includes("{") ? { reply: text, action: "continue" } : null;
  }
  if (typeof obj.reply !== "string" || !obj.reply.trim()) return null;
  const action: Action = obj.action === "end" || obj.action === "do_not_call" ? obj.action : "continue";
  return { reply: cleanSpeech(obj.reply), action };
}

/** Clear opt-out phrases are handled even if the model misses them or is down. */
export function isOptOut(text: string): boolean {
  return /\b(don'?t|do not|never|stop)\b.{0,20}\b(call|calling|contact|ring)\b|\bremove (my|this) number\b|\bdo not disturb\b|\bunsubscribe\b/i.test(
    text,
  );
}

export async function decideNextTurn(env: Env, call: CallRow, knowledge: string, turns: Turn[]): Promise<TurnDecision> {
  const messages: ChatMessage[] = [{ role: "system", content: systemPrompt(call, knowledge) }];
  for (const t of turns.slice(-24)) {
    messages.push(
      t.role === "ai"
        ? { role: "assistant", content: JSON.stringify({ reply: t.text, action: "continue" }) }
        : { role: "user", content: t.text },
    );
  }
  const raw = await chat(env, messages, 220, 7000);
  const d = parseDecision(raw);
  if (!d) throw new Error("Model reply was not valid JSON");
  return d;
}

export interface CallSummary {
  outcome: string;
  summary: string;
  followUp: boolean;
  doNotCall: boolean;
  lead: {
    name: string | null;
    business: string | null;
    interested_service: string | null;
    requirement: string | null;
    preferred_callback: string | null;
    email: string | null;
    website: string | null;
    current_presence: string | null;
  };
}

export async function summariseCall(env: Env, call: CallRow, turns: Turn[]): Promise<CallSummary> {
  const transcript = turns.map((t) => `${t.role === "ai" ? "AI Boo" : "Caller"}: ${t.text}`).join("\n");
  const prompt = `Summarise this outbound phone call made by AI Boo (an AI assistant) for Gari Tech.
Called: ${call.name || "unknown name"} (${call.business || "business unknown"}). Purpose: ${call.purpose}.

Transcript:
${transcript || "(no conversation was captured)"}

Return ONLY a JSON object:
{
  "outcome": one of ${JSON.stringify(OUTCOMES)},
  "summary": "3-5 short sentences: who was called, what they said they need, whether interested, the next action, and any do-not-call request",
  "follow_up": true if Boo should call or contact them,
  "do_not_call": true only if they asked not to be called again,
  "lead": {"name": string|null, "business": string|null, "interested_service": string|null, "requirement": string|null,
           "preferred_callback": string|null, "email": string|null, "website": string|null, "current_presence": string|null}
}
Use null for anything not actually said. Do not guess.`;
  const raw = await chat(env, [{ role: "user", content: prompt }], 700, 25000);
  const o = parseJsonObject(raw);
  if (!o) throw new Error("Summary was not valid JSON");
  const lead = (o.lead && typeof o.lead === "object" ? o.lead : {}) as Record<string, unknown>;
  const str = (v: unknown) => (typeof v === "string" && v.trim() ? v.trim() : null);
  const outcome = OUTCOMES.find((x) => x === o.outcome) ?? "General enquiry";
  return {
    outcome,
    summary: str(o.summary) ?? "",
    followUp: o.follow_up === true,
    doNotCall: o.do_not_call === true,
    lead: {
      name: str(lead.name),
      business: str(lead.business),
      interested_service: str(lead.interested_service),
      requirement: str(lead.requirement),
      preferred_callback: str(lead.preferred_callback),
      email: str(lead.email),
      website: str(lead.website),
      current_presence: str(lead.current_presence),
    },
  };
}
