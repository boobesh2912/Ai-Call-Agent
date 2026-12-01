import { callKey, isLoggedIn, login, logout } from "./auth";
import { cleanSpeech, decideNextTurn, isOptOut, openingLine, summariseCall, type Action } from "./brain";
import { missingSecrets, store, type Env } from "./env";
import { toE164 } from "./phone";
import { FINAL_STATUSES, type CallRow, type CallStatus } from "./store";
import {
  endCall,
  fetchRecording,
  getCallStatus,
  startCall,
  twimlHangUp,
  twimlSpeakAndHangUp,
  twimlSpeakAndListen,
  validSignature,
  type Speech,
} from "./twilio";
import { conversationTests, systemCheck } from "./selftest";
import { DASHBOARD_HTML } from "./ui";
import { fishTts } from "./voice";

export { Store } from "./store";

const TECH_PROBLEM_LINE = "Sorry, I'm having a technical problem right now. Boo will call you back personally. Thank you, bye.";

export default {
  async fetch(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    try {
      return await route(req, env, ctx);
    } catch (err) {
      console.error("Unhandled error", err);
      const url = new URL(req.url);
      if (url.pathname.startsWith("/twilio/")) return twiml(twimlHangUp());
      return Response.json({ error: "Something went wrong on the server." }, { status: 500 });
    }
  },
  // Every minute: keep call statuses right even if the dashboard is closed.
  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    await syncActiveCalls(env, ctx);
  },
} satisfies ExportedHandler<Env>;

const TWILIO_STATUS: Record<string, CallStatus> = {
  queued: "queued",
  initiated: "queued",
  ringing: "ringing",
  "in-progress": "in-progress",
  completed: "completed",
  busy: "busy",
  "no-answer": "no-answer",
  failed: "failed",
  canceled: "canceled",
};

/**
 * Ask Twilio for the status of unfinished calls. Needed on trial accounts, where Twilio
 * does not send status updates; harmless (idempotent) otherwise.
 */
async function syncActiveCalls(env: Env, ctx: ExecutionContext): Promise<void> {
  if (!env.TWILIO_ACCOUNT_SID || !env.TWILIO_AUTH_TOKEN) return;
  const s = store(env);
  const active = (await s.listCalls(50)).filter((c) => c.twilio_sid && !c.simulation && ["queued", "ringing", "in-progress"].includes(c.status));
  await Promise.all(
    active.slice(0, 5).map(async (c) => {
      try {
        const st = await getCallStatus(env, c.twilio_sid!);
        const status = st && TWILIO_STATUS[st.status];
        if (!status) return;
        if (status === "in-progress") await s.markAnswered(c.id);
        if (await s.applyStatus(c.id, status, st.duration, null)) {
          if ((await s.getCall(c.id))?.answered_at) ctx.waitUntil(summarise(env, c.id));
        }
      } catch (err) {
        console.error("Status sync failed", err);
      }
    }),
  );
}

async function route(req: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
  const url = new URL(req.url);
  const path = url.pathname;
  const method = req.method;

  if (method === "GET" && (path === "/" || path === "/index.html")) {
    return new Response(DASHBOARD_HTML, {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Content-Security-Policy":
          "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; media-src 'self'; img-src 'self' data:",
        "X-Frame-Options": "DENY",
      },
    });
  }

  // Audio clips Twilio plays on the call. IDs are random UUIDs, so they work as one-time links.
  const audio = path.match(/^\/audio\/([0-9a-f-]{36}(?:-open)?)\.mp3$/);
  if (audio && method === "GET") {
    const bytes = await store(env).getAudio(audio[1]!);
    if (!bytes) return new Response("Not found", { status: 404 });
    return new Response(bytes, { headers: { "Content-Type": "audio/mpeg", "Cache-Control": "no-store" } });
  }

  if (path.startsWith("/twilio/")) return twilioWebhook(req, env, ctx, url);

  if (path === "/api/login" && method === "POST") return login(req, env);
  if (path === "/api/logout" && method === "POST") return logout();

  if (path.startsWith("/api/")) {
    if (!(await isLoggedIn(req, env))) return Response.json({ error: "Please log in." }, { status: 401 });
    if (method === "POST" && !(req.headers.get("Content-Type") ?? "").includes("application/json")) {
      return Response.json({ error: "Expected JSON." }, { status: 415 });
    }
    return api(req, env, ctx, url);
  }

  return new Response("Not found", { status: 404 });
}

// ======================================================================
// Dashboard API
// ======================================================================

interface CallForm {
  name?: string;
  phone?: string;
  business?: string;
  source?: string;
  permission_basis?: string;
  purpose?: string;
  notes?: string;
  record?: boolean;
  confirm?: boolean;
}

async function eligibility(env: Env, f: CallForm): Promise<{ phone: string | null; problems: string[] }> {
  const s = store(env);
  const problems: string[] = [];
  const settings = await s.getSettings();
  if (!settings.liveCallsEnabled) problems.push("Real calls are switched off (Settings → kill switch).");
  const missing = missingSecrets(env).filter((n) => n.startsWith("TWILIO"));
  if (missing.length) problems.push(`Twilio is not set up yet: missing ${missing.join(", ")}.`);

  const phone = toE164(f.phone ?? "");
  if (!phone) problems.push("Phone number is not valid. Use a 10-digit Indian number or +country code.");
  if (!f.source?.trim()) problems.push("Contact source is required (where did this number come from?).");
  if (!f.permission_basis?.trim()) problems.push("Permission basis is required (why are we allowed to call?).");
  if (!f.purpose?.trim()) problems.push("Call purpose is required.");

  if (phone) {
    const sup = await s.isSuppressed(phone);
    if (sup) problems.push(`This number is on the do-not-call list (${sup.reason}, ${sup.created_at.slice(0, 10)}).`);
    if (await s.activeCallTo(phone)) problems.push("There is already an active call to this number.");
  }
  const limit = Number(env.DAILY_CALL_LIMIT) || 20;
  if ((await s.realCallsToday()) >= limit) problems.push(`Daily limit of ${limit} real calls reached.`);
  return { phone, problems };
}

async function api(req: Request, env: Env, ctx: ExecutionContext, url: URL): Promise<Response> {
  const s = store(env);
  const path = url.pathname;
  const method = req.method;
  const origin = url.origin;

  if (path === "/api/state" && method === "GET") {
    return Response.json({
      stats: await s.stats(),
      settings: await s.getSettings(),
      missingSecrets: missingSecrets(env),
      dailyLimit: Number(env.DAILY_CALL_LIMIT) || 20,
      callerId: env.TWILIO_FROM_NUMBER || null,
      model: env.OPENROUTER_MODEL === "auto-free" ? "auto-free (best free OpenRouter models)" : env.OPENROUTER_MODEL,
    });
  }

  if (path === "/api/selftest" && method === "POST") return Response.json(await systemCheck(env));
  if (path === "/api/selftest/conversations" && method === "POST") return Response.json(await conversationTests(env));

  if (path === "/api/settings" && method === "POST") {
    const b = (await req.json()) as { knowledge?: string; liveCallsEnabled?: boolean; phoneVoice?: "fish" | "twilio" };
    const knowledge = typeof b.knowledge === "string" ? b.knowledge.slice(0, 8000) : undefined;
    return Response.json(await s.saveSettings({ knowledge, liveCallsEnabled: b.liveCallsEnabled, phoneVoice: b.phoneVoice }));
  }

  if (path === "/api/suppression" && method === "GET") return Response.json(await s.listSuppression());
  if (path === "/api/suppression" && method === "POST") {
    const b = (await req.json()) as { phone?: string; reason?: string };
    const phone = toE164(b.phone ?? "");
    if (!phone) return Response.json({ error: "Phone number is not valid." }, { status: 400 });
    await s.suppress(phone, (b.reason ?? "").trim() || "Added manually by operator", null);
    return Response.json(await s.listSuppression());
  }

  if (path === "/api/calls" && method === "GET") {
    await syncActiveCalls(env, ctx);
    return Response.json(await s.listCalls(200));
  }

  if (path === "/api/calls/check" && method === "POST") {
    const f = (await req.json()) as CallForm;
    const { phone, problems } = await eligibility(env, f);
    return Response.json({ ok: problems.length === 0, phone, problems, callerId: env.TWILIO_FROM_NUMBER || null });
  }

  if (path === "/api/calls" && method === "POST") {
    const f = (await req.json()) as CallForm;
    const { phone, problems } = await eligibility(env, f);
    if (!f.confirm) problems.push("Please confirm the call before dialling.");
    if (problems.length || !phone) return Response.json({ error: problems.join(" "), problems }, { status: 400 });

    const id = crypto.randomUUID();
    // Save the call before asking Twilio, so it is never "lost" if anything fails.
    const call = await s.createCall({
      id,
      simulation: false,
      name: (f.name ?? "").trim().slice(0, 120),
      phone,
      business: (f.business ?? "").trim().slice(0, 160),
      source: f.source!.trim().slice(0, 300),
      permission_basis: f.permission_basis!.trim().slice(0, 300),
      purpose: f.purpose!.trim().slice(0, 500),
      notes: (f.notes ?? "").trim().slice(0, 1000),
      record: !!f.record,
    });
    // Prepare the opening line in Boo's voice while the phone rings.
    ctx.waitUntil(prepareAudio(env, `${id}-open`, id, openingLine(call)).catch(() => undefined));
    try {
      const key = await callKey(env, id);
      const started = await startCall(env, {
        to: phone,
        answerUrl: `${origin}/twilio/voice?c=${id}&k=${key}`,
        statusUrl: `${origin}/twilio/status?c=${id}&k=${key}`,
        recordingStatusUrl: `${origin}/twilio/recording?c=${id}&k=${key}`,
        record: !!f.record,
        timeLimitSeconds: Number(env.MAX_CALL_SECONDS) || 300,
      });
      await s.setTwilioSid(id, started.sid);
      if (started.limited && f.record) await s.noteError(id, "Recording isn't available on a Twilio trial account, so this call is not recorded.");
    } catch (err) {
      await s.failCall(id, (err as Error).message);
      return Response.json({ error: (err as Error).message, call: await s.getCall(id) }, { status: 502 });
    }
    return Response.json(await s.getCall(id));
  }

  const one = path.match(/^\/api\/calls\/([0-9a-f-]{36})(\/[a-z]+)?$/);
  if (one) {
    const id = one[1]!;
    const action = one[2];
    const call = await s.getCall(id);
    if (!call) return Response.json({ error: "Call not found." }, { status: 404 });

    if (!action && method === "GET") {
      if (["queued", "ringing", "in-progress"].includes(call.status)) await syncActiveCalls(env, ctx);
      return Response.json({ call: await s.getCall(id), turns: await s.getTurns(id), lead: call.lead_json ? JSON.parse(call.lead_json) : null });
    }
    if (action === "/end" && method === "POST") {
      if (FINAL_STATUSES.includes(call.status)) return Response.json(call);
      if (call.twilio_sid) {
        try {
          await endCall(env, call.twilio_sid);
        } catch (err) {
          return Response.json({ error: (err as Error).message }, { status: 502 });
        }
      } else {
        await s.applyStatus(id, "canceled", null, "Cancelled by operator before dialling");
      }
      return Response.json(await s.getCall(id));
    }
    if (action === "/recording" && method === "GET") {
      if (!call.recording_sid) return new Response("No recording", { status: 404 });
      const rec = await fetchRecording(env, call.recording_sid);
      if (!rec.ok) return new Response("Recording not available from Twilio", { status: 502 });
      return new Response(rec.body, { headers: { "Content-Type": "audio/mpeg", "Cache-Control": "private, no-store" } });
    }
    if (action === "/resummarise" && method === "POST") {
      if (call.status === "simulating" || !FINAL_STATUSES.includes(call.status)) {
        return Response.json({ error: "Call has not finished." }, { status: 400 });
      }
      await summarise(env, id);
      return Response.json(await s.getCall(id));
    }
  }

  // ---- Simulation: the same AI brain and voice, typed in the browser, no phone call ----
  if (path === "/api/simulate" && method === "POST") {
    const f = (await req.json()) as CallForm & { voice?: boolean };
    const id = crypto.randomUUID();
    const call = await s.createCall({
      id,
      simulation: true,
      name: (f.name ?? "").trim().slice(0, 120),
      phone: toE164(f.phone ?? "") ?? "",
      business: (f.business ?? "").trim().slice(0, 160),
      source: (f.source ?? "").trim() || "Simulation test",
      permission_basis: (f.permission_basis ?? "").trim() || "Simulation test",
      purpose: (f.purpose ?? "").trim() || "Introduce Gari Tech services and see if they need help",
      notes: "",
      record: false,
    });
    const text = openingLine(call);
    await s.addTurn(id, "ai", text);
    const audioUrl = f.voice ? await simAudio(env, id, text) : null;
    return Response.json({ call, reply: text, action: "continue", audioUrl });
  }

  const sim = path.match(/^\/api\/simulate\/([0-9a-f-]{36})\/(say|end)$/);
  if (sim && method === "POST") {
    const id = sim[1]!;
    const call = await s.getCall(id);
    if (!call || call.simulation !== 1) return Response.json({ error: "Simulation not found." }, { status: 404 });
    if (sim[2] === "end") {
      if (await s.finishSimulation(id)) await summarise(env, id);
      return Response.json(await s.getCall(id));
    }
    if (call.status !== "simulating") return Response.json({ error: "This simulation has ended." }, { status: 400 });
    const b = (await req.json()) as { text?: string; voice?: boolean };
    const { reply, action } = await callerTurn(env, call, (b.text ?? "").slice(0, 1000));
    const audioUrl = b.voice ? await simAudio(env, id, reply) : null;
    if (action !== "continue") {
      if (await s.finishSimulation(id)) ctx.waitUntil(summarise(env, id));
    }
    return Response.json({ reply, action, audioUrl });
  }

  return Response.json({ error: "Not found." }, { status: 404 });
}

async function simAudio(env: Env, callId: string, text: string): Promise<string | null> {
  const audioId = crypto.randomUUID();
  try {
    await prepareAudio(env, audioId, callId, text);
    return `/audio/${audioId}.mp3`;
  } catch (err) {
    console.error("Fish TTS failed in simulation", err);
    return null;
  }
}

// ======================================================================
// Conversation logic shared by real calls and simulation
// ======================================================================

/** Handle what the caller said and decide AI Boo's reply. Records both in the transcript. */
async function callerTurn(env: Env, call: CallRow, heard: string): Promise<{ reply: string; action: Action }> {
  const s = store(env);
  const text = heard.trim();

  if (!text) {
    const misses = await s.bumpSilence(call.id);
    const reply =
      misses >= 2
        ? "I'm not able to hear you, so I'll let you go. Boo may try you again another time. Bye."
        : "Sorry, I couldn't hear you. Could you say that again?";
    await s.addTurn(call.id, "ai", reply);
    return { reply, action: misses >= 2 ? "end" : "continue" };
  }

  await s.resetSilence(call.id);
  await s.addTurn(call.id, "caller", text);

  // Opt-out is handled first and without the AI, so it works even if the model is down.
  if (isOptOut(text)) {
    await s.markDoNotCall(call.id);
    const reply = "Sorry for disturbing you. I've noted that, and we won't call this number again. Have a good day.";
    await s.addTurn(call.id, "ai", reply);
    return { reply, action: "do_not_call" };
  }

  let reply: string;
  let action: Action;
  try {
    const settings = await s.getSettings();
    const d = await decideNextTurn(env, call, settings.knowledge, await s.getTurns(call.id));
    reply = d.reply;
    action = d.action;
  } catch (err) {
    console.error("LLM failed", err);
    reply = TECH_PROBLEM_LINE;
    action = "end";
  }
  if (action === "do_not_call") await s.markDoNotCall(call.id);
  await s.addTurn(call.id, "ai", reply);
  return { reply, action };
}

async function prepareAudio(env: Env, audioId: string, callId: string, text: string, timeoutMs = 9000): Promise<void> {
  const bytes = await fishTts(env, text, timeoutMs);
  await store(env).putAudio(audioId, callId, bytes);
}

/** Boo's voice via Fish Audio; if that fails, Twilio's built-in voice so the call carries on. */
async function speechFor(env: Env, origin: string, callId: string, text: string): Promise<Speech> {
  if ((await store(env).getSettings()).phoneVoice === "twilio") {
    return { text: cleanSpeech(text), voice: env.FALLBACK_VOICE, language: env.SPEECH_LANGUAGE };
  }
  const audioId = crypto.randomUUID();
  try {
    // Twilio waits at most 15 s for our reply: AI (≤7 s) + voice (≤6.5 s).
    await prepareAudio(env, audioId, callId, text, 6500);
    return { audioUrl: `${origin}/audio/${audioId}.mp3` };
  } catch (err) {
    console.error("Fish TTS failed, using fallback voice", err);
    return { text: cleanSpeech(text), voice: env.FALLBACK_VOICE, language: env.SPEECH_LANGUAGE };
  }
}

async function summarise(env: Env, callId: string): Promise<void> {
  const s = store(env);
  const call = await s.getCall(callId);
  if (!call) return;
  try {
    await s.saveSummary(callId, await summariseCall(env, call, await s.getTurns(callId)));
  } catch (err) {
    console.error("Summary failed", err);
    await s.saveSummary(callId, null);
  }
}

// ======================================================================
// Twilio webhooks
// ======================================================================

function twiml(body: string): Response {
  return new Response(body, { headers: { "Content-Type": "text/xml" } });
}

async function twilioWebhook(req: Request, env: Env, ctx: ExecutionContext, url: URL): Promise<Response> {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const form = await req.formData();
  const params: Record<string, string> = {};
  for (const [k, v] of form) if (typeof v === "string") params[k] = v;

  const s = store(env);
  const id = url.searchParams.get("c") ?? "";
  const signed = await validSignature(env.TWILIO_AUTH_TOKEN, req.url, params, req.headers.get("X-Twilio-Signature"));
  const keyed = !!id && url.searchParams.get("k") === (await callKey(env, id));
  if (!signed && !keyed) {
    console.warn("Rejected Twilio webhook: bad signature and key", url.pathname);
    return new Response("Invalid signature", { status: 403 });
  }

  const call = await s.getCall(id);
  if (!call || call.simulation === 1) return url.pathname === "/twilio/voice" || url.pathname === "/twilio/turn" ? twiml(twimlHangUp()) : new Response("ok");
  if (params.CallSid && call.twilio_sid && params.CallSid !== call.twilio_sid) return new Response("Call mismatch", { status: 403 });
  if (!signed && !call.error) {
    // Accepted via the per-call key, but worth flagging so the operator can fix the token.
    await s.noteError(id, "Note: Twilio's signature didn't match TWILIO_AUTH_TOKEN — use the PRIMARY Auth Token from the Twilio console home page.");
  }
  try {
    return await handleTwilio(env, ctx, url, call, params);
  } catch (err) {
    console.error("Twilio webhook failed", url.pathname, err);
    await s.noteError(id, `Server error during the call (${url.pathname}): ${(err as Error).message}`);
    if (url.pathname === "/twilio/voice" || url.pathname === "/twilio/turn") {
      return twiml(twimlSpeakAndHangUp({ text: TECH_PROBLEM_LINE, voice: env.FALLBACK_VOICE, language: env.SPEECH_LANGUAGE }));
    }
    return new Response("ok");
  }
}

async function handleTwilio(
  env: Env,
  ctx: ExecutionContext,
  url: URL,
  call: CallRow,
  params: Record<string, string>,
): Promise<Response> {
  const s = store(env);
  const id = call.id;
  const turnUrl = `${url.origin}/twilio/turn?c=${id}&k=${await callKey(env, id)}`;

  switch (url.pathname) {
    case "/twilio/voice": {
      // Twilio may answer before our REST call returned the SID; record it now.
      if (!call.twilio_sid && params.CallSid) await s.setTwilioSid(id, params.CallSid);
      await s.markAnswered(id);
      const text = openingLine(call);
      await s.addTurn(id, "ai", text);
      const pre = (await s.getSettings()).phoneVoice === "fish" ? await s.getAudio(`${id}-open`) : null;
      const speech: Speech = pre ? { audioUrl: `${url.origin}/audio/${id}-open.mp3` } : await speechFor(env, url.origin, id, text);
      return twiml(twimlSpeakAndListen(speech, turnUrl, env.SPEECH_LANGUAGE));
    }

    case "/twilio/turn": {
      if (call.ending || FINAL_STATUSES.includes(call.status)) return twiml(twimlHangUp());
      // Enforce the call length ourselves (trial accounts can't set Twilio's TimeLimit).
      const maxSeconds = Number(env.MAX_CALL_SECONDS) || 150;
      if (call.answered_at && Date.now() - Date.parse(call.answered_at) > (maxSeconds - 15) * 1000) {
        if (params.SpeechResult) await s.addTurn(id, "caller", params.SpeechResult);
        const bye = "I'm sorry, I have to wrap up now. Boo will follow up with you personally. Thank you, bye.";
        await s.addTurn(id, "ai", bye);
        await s.setEnding(id);
        return twiml(twimlSpeakAndHangUp(await speechFor(env, url.origin, id, bye)));
      }
      const { reply, action } = await callerTurn(env, call, params.SpeechResult ?? "");
      const speech = await speechFor(env, url.origin, id, reply);
      if (action === "continue") return twiml(twimlSpeakAndListen(speech, turnUrl, env.SPEECH_LANGUAGE));
      await s.setEnding(id);
      return twiml(twimlSpeakAndHangUp(speech));
    }

    case "/twilio/status": {
      const status = TWILIO_STATUS[params.CallStatus ?? ""];
      if (!status) return new Response("ok");
      const duration = params.CallDuration ? Number(params.CallDuration) : null;
      const errorText = params.ErrorCode ? `Twilio error ${params.ErrorCode}${params.ErrorMessage ? `: ${params.ErrorMessage}` : ""}` : null;
      if (status === "in-progress") await s.markAnswered(id);
      const finished = await s.applyStatus(id, status, duration, errorText);
      const after = await s.getCall(id);
      if (finished && after?.answered_at) ctx.waitUntil(summarise(env, id));
      return new Response("ok");
    }

    case "/twilio/recording": {
      if (params.RecordingStatus === "completed" && params.RecordingSid) await s.setRecording(id, params.RecordingSid);
      return new Response("ok");
    }
  }
  return new Response("Not found", { status: 404 });
}
