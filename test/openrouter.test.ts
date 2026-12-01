import { afterEach, describe, expect, it, vi } from "vitest";
import { decideNextTurn, resolveModels } from "../src/brain";
import type { Env } from "../src/env";
import type { CallRow } from "../src/store";

const env = { OPENROUTER_API_KEY: "k", OPENROUTER_MODEL: "auto-free", OPENROUTER_FALLBACK_MODEL: "" } as Env;
const call = { name: "", business: "", source: "test", purpose: "test" } as CallRow;
const free = (id: string) => ({ id, context_length: 32000, pricing: { prompt: "0", completion: "0" } });

afterEach(() => vi.unstubAllGlobals());

describe("OpenRouter free models", () => {
  it("prefers direct models over thinking ones, skips paid, and falls through empty replies", async () => {
    const tried: string[] = [];
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      if (url.endsWith("/models")) {
        return Response.json({
          data: [
            free("openai/gpt-oss-120b:free"),
            free("deepseek/deepseek-r1:free"),
            free("meta-llama/llama-3.3-70b-instruct:free"),
            free("google/gemini-2.0-flash-exp:free"),
            { id: "openai/gpt-4o", context_length: 128000, pricing: { prompt: "0.000005", completion: "0.00001" } },
          ],
        });
      }
      const model = JSON.parse(String(init?.body)).model as string;
      tried.push(model);
      if (model.includes("gemini")) return Response.json({ choices: [{ message: { content: "" }, finish_reason: "length" }] });
      return Response.json({ choices: [{ message: { content: '{"reply":"Sure, happy to explain.","action":"continue"}' } }] });
    });
    const ids = await resolveModels(env);
    expect(ids[0]).toContain("gemini");
    expect(ids[1]).toContain("llama-3.3");
    expect(ids.slice(2).every((m) => /gpt-oss|r1/.test(m))).toBe(true);
    expect(ids).not.toContain("openai/gpt-4o");

    const d = await decideNextTurn(env, call, "facts", [{ role: "caller", text: "What is this?", at: "" }]);
    expect(d).toEqual({ reply: "Sure, happy to explain.", action: "continue" });
    expect(tried).toEqual([ids[0], ids[1]]);
  });

  it("reports every model's problem when all fail", async () => {
    vi.stubGlobal("fetch", async () => Response.json({ error: { message: "rate limited" } }, { status: 429 }));
    await expect(decideNextTurn(env, call, "facts", [])).rejects.toThrow(/rate limited/);
  });
});
