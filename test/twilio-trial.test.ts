import { afterEach, describe, expect, it, vi } from "vitest";
import type { Env } from "../src/env";
import { startCall } from "../src/twilio";

const env = { TWILIO_ACCOUNT_SID: "AC1", TWILIO_AUTH_TOKEN: "t", TWILIO_FROM_NUMBER: "+17372508034" } as Env;
const opts = { to: "+919500155519", answerUrl: "https://x.dev/twilio/voice?c=1", statusUrl: "https://x.dev/twilio/status?c=1", recordingStatusUrl: "https://x.dev/r", record: true, timeLimitSeconds: 150 };
const TRIAL_ERR = { code: 21236, message: "Invalid or disallowed parameters provided - trial accounts have limited parameter access, upgrade your account to unlock full functionality" };
afterEach(() => vi.unstubAllGlobals());

describe("startCall on trial accounts", () => {
  it("falls back to basic To/From/Url when the trial refuses extra fields", async () => {
    const bodies: string[][] = [];
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      const keys = [...new Set([...(init.body as URLSearchParams).keys()])];
      bodies.push(keys);
      return keys.length > 3 ? Response.json(TRIAL_ERR, { status: 400 }) : Response.json({ sid: "CA9" }, { status: 201 });
    });
    expect(await startCall(env, opts)).toEqual({ sid: "CA9", limited: true });
    expect(bodies.length).toBe(3);
    expect(bodies[0]).toContain("Record");
    expect(bodies[2]).toEqual(["To", "From", "Url"]);
  });

  it("uses all features on a full account", async () => {
    vi.stubGlobal("fetch", async () => Response.json({ sid: "CA1" }, { status: 201 }));
    expect(await startCall(env, opts)).toEqual({ sid: "CA1", limited: false });
  });

  it("does not retry other errors (e.g. unverified number)", async () => {
    let n = 0;
    vi.stubGlobal("fetch", async () => (n++, Response.json({ code: 21219, message: "The number is unverified." }, { status: 400 })));
    await expect(startCall(env, opts)).rejects.toThrow(/unverified/);
    expect(n).toBe(1);
  });
});
