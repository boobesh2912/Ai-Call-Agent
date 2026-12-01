import { describe, expect, it } from "vitest";
import { cleanSpeech, isOptOut, openingLine, parseDecision, parseJsonObject } from "../src/brain";
import { maskPhone, toE164 } from "../src/phone";
import { twimlSpeakAndHangUp, twimlSpeakAndListen, validSignature, xml } from "../src/twilio";

describe("toE164", () => {
  it.each([
    ["98765 43210", "+919876543210"],
    ["098765-43210", "+919876543210"],
    ["+91 98765 43210", "+919876543210"],
    ["919876543210", "+919876543210"],
    ["0091 9876543210", "+919876543210"],
    ["044 2345 6789", "+914423456789"],
    ["+1 415 555 0100", "+14155550100"],
  ])("%s -> %s", (input, out) => expect(toE164(input)).toBe(out));

  it.each(["", "12345", "+91 1234567890", "+91 98765", "abc", "+0 123456789"])("rejects %s", (bad) =>
    expect(toE164(bad)).toBeNull(),
  );

  it("masks numbers", () => expect(maskPhone("+919876543210")).toBe("+91 98•••••210"));
});

describe("Twilio signature", () => {
  // Expected value computed with the official twilio npm library (getExpectedTwilioSignature).
  const url = "https://mycompany.com/myapp.php?foo=1&bar=2";
  const params = { CallSid: "CA1234567890ABCDE", Caller: "+12349013030", Digits: "1234", From: "+12349013030", To: "+18005551212" };
  it("accepts a valid signature", async () => {
    expect(await validSignature("12345", url, params, "0/KCTR6DLpKmkAf8muzZqo1nDgQ=")).toBe(true);
  });
  it("rejects tampered params, wrong token, missing header", async () => {
    expect(await validSignature("12345", url, { ...params, To: "+18005551213" }, "0/KCTR6DLpKmkAf8muzZqo1nDgQ=")).toBe(false);
    expect(await validSignature("54321", url, params, "0/KCTR6DLpKmkAf8muzZqo1nDgQ=")).toBe(false);
    expect(await validSignature("12345", url, params, null)).toBe(false);
  });
});

describe("TwiML", () => {
  it("escapes text and URLs", () => {
    expect(xml(`a<b>&"c'`)).toBe("a&lt;b&gt;&amp;&quot;c&apos;");
    const t = twimlSpeakAndListen({ text: "Hi <there> & bye", voice: "Polly.Raveena", language: "en-IN" }, "https://x.dev/twilio/turn?c=1&d=2", "en-IN");
    expect(t).toContain("Hi &lt;there&gt; &amp; bye");
    expect(t).toContain('action="https://x.dev/twilio/turn?c=1&amp;d=2"');
    expect(t).toContain('input="speech"');
    expect(t).toContain('actionOnEmptyResult="true"');
  });
  it("plays audio then hangs up", () => {
    expect(twimlSpeakAndHangUp({ audioUrl: "https://x.dev/audio/a.mp3" })).toMatch(/<Play>https:\/\/x\.dev\/audio\/a\.mp3<\/Play><Hangup\/>/);
  });
});

describe("brain helpers", () => {
  it("opening always discloses AI and mentions recording only when on", () => {
    const a = openingLine({ name: "Priya Kumar", record: 0 });
    expect(a).toMatch(/^Hi Priya, this is AI Boo, an AI calling assistant from Gari Tech/);
    expect(a).not.toMatch(/recorded/);
    expect(openingLine({ name: "", record: 1 })).toMatch(/^Hi, this is AI Boo.*recorded/);
  });
  it("parses model JSON, including fenced output", () => {
    expect(parseDecision('```json\n{"reply":"Sure, **great**!","action":"end"}\n```')).toEqual({ reply: "Sure, great!", action: "end" });
    expect(parseDecision('{"reply":"Okay","action":"weird"}')).toEqual({ reply: "Okay", action: "continue" });
    expect(parseDecision("Sure, happy to help.")).toEqual({ reply: "Sure, happy to help.", action: "continue" });
    expect(parseDecision('{"reply": broken')).toBeNull();
    expect(parseDecision('{"reply":""}')).toBeNull();
    expect(parseJsonObject("[1,2]")).toBeNull();
  });
  it("cleans speech", () => expect(cleanSpeech("Visit https://x.com  now # ok")).toBe("Visit now ok"));
  it.each([
    "Please don't call me again",
    "do not call this number",
    "stop calling me",
    "remove my number from your list",
    "Never contact me",
  ])("detects opt-out: %s", (t) => expect(isOptOut(t)).toBe(true));
  it.each(["Yes I can talk now", "call me tomorrow at 5", "I don't need a website right now", "Can Boo call me later?"])(
    "no false opt-out: %s",
    (t) => expect(isOptOut(t)).toBe(false),
  );
});
