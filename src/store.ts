import { DurableObject } from "cloudflare:workers";
import type { Env } from "./env";
import { DEFAULT_KNOWLEDGE } from "./knowledge";

export type CallStatus =
  | "queued"
  | "ringing"
  | "in-progress"
  | "completed"
  | "busy"
  | "no-answer"
  | "failed"
  | "canceled"
  | "simulating";

export const FINAL_STATUSES: CallStatus[] = ["completed", "busy", "no-answer", "failed", "canceled"];

export type CallRow = {
  id: string;
  simulation: number;
  name: string;
  phone: string;
  business: string;
  source: string;
  permission_basis: string;
  purpose: string;
  notes: string;
  record: number;
  status: CallStatus;
  twilio_sid: string | null;
  error: string | null;
  created_at: string;
  answered_at: string | null;
  ended_at: string | null;
  duration_seconds: number | null;
  outcome: string | null;
  summary: string | null;
  lead_json: string | null;
  follow_up: number;
  do_not_call: number;
  summary_status: "pending" | "done" | "failed" | "skipped";
  recording_sid: string | null;
  silence_count: number;
  ending: number;
};

export interface Turn {
  role: "ai" | "caller";
  text: string;
  at: string;
}

export interface NewCall {
  id: string;
  simulation: boolean;
  name: string;
  phone: string;
  business: string;
  source: string;
  permission_basis: string;
  purpose: string;
  notes: string;
  record: boolean;
}

const now = () => new Date().toISOString();

/** Start of "today" in India, as a UTC ISO string. */
function startOfTodayIST(): string {
  const offsetMs = 330 * 60 * 1000;
  const ist = new Date(Date.now() + offsetMs);
  ist.setUTCHours(0, 0, 0, 0);
  return new Date(ist.getTime() - offsetMs).toISOString();
}

/**
 * The single source of truth: calls, transcripts, generated audio, do-not-call list, settings.
 * One instance ("main") for the whole app — plenty for a one-operator pilot.
 */
export class Store extends DurableObject<Env> {
  private sql: SqlStorage;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS calls (
        id TEXT PRIMARY KEY,
        simulation INTEGER NOT NULL DEFAULT 0,
        name TEXT NOT NULL DEFAULT '',
        phone TEXT NOT NULL,
        business TEXT NOT NULL DEFAULT '',
        source TEXT NOT NULL,
        permission_basis TEXT NOT NULL,
        purpose TEXT NOT NULL,
        notes TEXT NOT NULL DEFAULT '',
        record INTEGER NOT NULL DEFAULT 0,
        status TEXT NOT NULL,
        twilio_sid TEXT,
        error TEXT,
        created_at TEXT NOT NULL,
        answered_at TEXT,
        ended_at TEXT,
        duration_seconds INTEGER,
        outcome TEXT,
        summary TEXT,
        lead_json TEXT,
        follow_up INTEGER NOT NULL DEFAULT 0,
        do_not_call INTEGER NOT NULL DEFAULT 0,
        summary_status TEXT NOT NULL DEFAULT 'pending',
        recording_sid TEXT,
        silence_count INTEGER NOT NULL DEFAULT 0,
        ending INTEGER NOT NULL DEFAULT 0
      );
      CREATE INDEX IF NOT EXISTS calls_created ON calls(created_at);
      CREATE UNIQUE INDEX IF NOT EXISTS calls_sid ON calls(twilio_sid);
      CREATE TABLE IF NOT EXISTS turns (
        call_id TEXT NOT NULL,
        seq INTEGER NOT NULL,
        role TEXT NOT NULL,
        text TEXT NOT NULL,
        at TEXT NOT NULL,
        PRIMARY KEY (call_id, seq)
      );
      CREATE TABLE IF NOT EXISTS audio (
        id TEXT PRIMARY KEY,
        call_id TEXT NOT NULL,
        bytes BLOB NOT NULL,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS suppression (
        phone TEXT PRIMARY KEY,
        reason TEXT NOT NULL,
        source_call_id TEXT,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS settings (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
    `);
  }

  // ---------- settings ----------

  getSettings(): { knowledge: string; liveCallsEnabled: boolean; phoneVoice: "fish" | "twilio" } {
    const rows = this.sql.exec<{ key: string; value: string }>("SELECT key, value FROM settings").toArray();
    const m = new Map(rows.map((r) => [r.key, r.value]));
    return {
      knowledge: m.get("knowledge") ?? DEFAULT_KNOWLEDGE,
      liveCallsEnabled: (m.get("live_calls_enabled") ?? "1") === "1",
      phoneVoice: m.get("phone_voice") === "twilio" ? "twilio" : "fish",
    };
  }

  saveSettings(s: { knowledge?: string; liveCallsEnabled?: boolean; phoneVoice?: "fish" | "twilio" }) {
    const put = (k: string, v: string) =>
      this.sql.exec("INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value", k, v);
    if (s.knowledge !== undefined) put("knowledge", s.knowledge);
    if (s.liveCallsEnabled !== undefined) put("live_calls_enabled", s.liveCallsEnabled ? "1" : "0");
    if (s.phoneVoice !== undefined) put("phone_voice", s.phoneVoice === "twilio" ? "twilio" : "fish");
    return this.getSettings();
  }

  // ---------- suppression (do-not-call) ----------

  isSuppressed(phone: string): { reason: string; created_at: string } | null {
    return (
      this.sql
        .exec<{ reason: string; created_at: string }>("SELECT reason, created_at FROM suppression WHERE phone = ?", phone)
        .toArray()[0] ?? null
    );
  }

  /** Adds a number. Never removes or overwrites an existing entry. */
  suppress(phone: string, reason: string, sourceCallId: string | null) {
    this.sql.exec(
      "INSERT OR IGNORE INTO suppression (phone, reason, source_call_id, created_at) VALUES (?, ?, ?, ?)",
      phone,
      reason,
      sourceCallId,
      now(),
    );
  }

  listSuppression() {
    return this.sql
      .exec<{ phone: string; reason: string; source_call_id: string | null; created_at: string }>(
        "SELECT * FROM suppression ORDER BY created_at DESC",
      )
      .toArray();
  }

  // ---------- calls ----------

  /** Real (non-simulated) calls placed since midnight India time. */
  realCallsToday(): number {
    return this.sql
      .exec<{ n: number }>("SELECT COUNT(*) AS n FROM calls WHERE simulation = 0 AND created_at >= ?", startOfTodayIST())
      .one().n;
  }

  /** A real call to this number that is not finished yet (prevents double-dialling). */
  activeCallTo(phone: string): string | null {
    const row = this.sql
      .exec<{ id: string }>(
        "SELECT id FROM calls WHERE phone = ? AND simulation = 0 AND status IN ('queued','ringing','in-progress') LIMIT 1",
        phone,
      )
      .toArray()[0];
    return row?.id ?? null;
  }

  createCall(c: NewCall) {
    // Housekeeping: generated speech is only needed briefly (simulation clips are kept ~2 hours).
    this.sql.exec("DELETE FROM audio WHERE created_at < ?", new Date(Date.now() - 2 * 3600 * 1000).toISOString());
    this.sql.exec(
      `INSERT INTO calls (id, simulation, name, phone, business, source, permission_basis, purpose, notes, record, status, created_at, summary_status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
      c.id,
      c.simulation ? 1 : 0,
      c.name,
      c.phone,
      c.business,
      c.source,
      c.permission_basis,
      c.purpose,
      c.notes,
      c.record ? 1 : 0,
      c.simulation ? "simulating" : "queued",
      now(),
    );
    return this.getCall(c.id)!;
  }

  getCall(id: string): CallRow | null {
    return this.sql.exec<CallRow>("SELECT * FROM calls WHERE id = ?", id).toArray()[0] ?? null;
  }

  listCalls(limit = 100): CallRow[] {
    return this.sql.exec<CallRow>("SELECT * FROM calls ORDER BY created_at DESC LIMIT ?", limit).toArray();
  }

  setTwilioSid(id: string, sid: string) {
    this.sql.exec("UPDATE calls SET twilio_sid = ? WHERE id = ?", sid, id);
  }

  failCall(id: string, error: string) {
    this.sql.exec(
      "UPDATE calls SET status = 'failed', error = ?, ended_at = COALESCE(ended_at, ?), summary_status = 'skipped' WHERE id = ?",
      error,
      now(),
      id,
    );
  }

  markAnswered(id: string) {
    this.sql.exec(
      "UPDATE calls SET status = 'in-progress', answered_at = COALESCE(answered_at, ?) WHERE id = ? AND status NOT IN ('completed','busy','no-answer','failed','canceled')",
      now(),
      id,
    );
  }

  /**
   * Apply a Twilio status callback. Idempotent, and never moves a finished call back to an
   * earlier state (callbacks can arrive out of order). Returns true when this update finished the call.
   */
  applyStatus(id: string, status: CallStatus, durationSeconds: number | null, errorText: string | null): boolean {
    const call = this.getCall(id);
    if (!call) return false;
    if (FINAL_STATUSES.includes(call.status)) return false;
    const order: Record<string, number> = { queued: 0, ringing: 1, "in-progress": 2 };
    if (!FINAL_STATUSES.includes(status) && (order[status] ?? 0) <= (order[call.status] ?? 0)) return false;

    if (FINAL_STATUSES.includes(status)) {
      const answered = call.answered_at !== null;
      this.sql.exec(
        `UPDATE calls SET status = ?, ended_at = ?, duration_seconds = ?, error = COALESCE(?, error),
           summary_status = CASE WHEN ? THEN summary_status ELSE 'skipped' END,
           outcome = COALESCE(outcome, ?)
         WHERE id = ?`,
        status,
        now(),
        durationSeconds,
        errorText,
        answered ? 1 : 0,
        answered ? null : ({ busy: "Busy", "no-answer": "No answer", failed: "Failed", canceled: "Cancelled" } as Record<string, string>)[status] ?? null,
        id,
      );
      // Generated speech is only needed during the call.
      this.sql.exec("DELETE FROM audio WHERE call_id = ?", id);
      return true;
    }
    this.sql.exec("UPDATE calls SET status = ? WHERE id = ?", status, id);
    return false;
  }

  /** End a simulated conversation. Returns true the first time. */
  finishSimulation(id: string): boolean {
    const call = this.getCall(id);
    if (!call || call.status !== "simulating") return false;
    const started = Date.parse(call.created_at);
    this.sql.exec(
      "UPDATE calls SET status = 'completed', ended_at = ?, duration_seconds = ? WHERE id = ?",
      now(),
      Math.round((Date.now() - started) / 1000),
      id,
    );
    return true;
  }

  noteError(id: string, message: string) {
    this.sql.exec("UPDATE calls SET error = ? WHERE id = ?", message, id);
  }

  setEnding(id: string) {
    this.sql.exec("UPDATE calls SET ending = 1 WHERE id = ?", id);
  }

  bumpSilence(id: string): number {
    this.sql.exec("UPDATE calls SET silence_count = silence_count + 1 WHERE id = ?", id);
    return this.getCall(id)?.silence_count ?? 0;
  }

  resetSilence(id: string) {
    this.sql.exec("UPDATE calls SET silence_count = 0 WHERE id = ?", id);
  }

  markDoNotCall(id: string) {
    const call = this.getCall(id);
    if (!call) return;
    this.sql.exec("UPDATE calls SET do_not_call = 1 WHERE id = ?", id);
    this.suppress(call.phone, "Asked not to be called again (during AI call)", id);
  }

  setRecording(id: string, recordingSid: string) {
    this.sql.exec("UPDATE calls SET recording_sid = ? WHERE id = ?", recordingSid, id);
  }

  saveSummary(
    id: string,
    r: { outcome: string; summary: string; lead: unknown; followUp: boolean; doNotCall: boolean } | null,
  ) {
    if (!r) {
      this.sql.exec("UPDATE calls SET summary_status = 'failed' WHERE id = ?", id);
      return;
    }
    this.sql.exec(
      `UPDATE calls SET summary_status = 'done', outcome = ?, summary = ?, lead_json = ?, follow_up = ?,
         do_not_call = MAX(do_not_call, ?) WHERE id = ?`,
      r.outcome,
      r.summary,
      JSON.stringify(r.lead),
      r.followUp ? 1 : 0,
      r.doNotCall ? 1 : 0,
      id,
    );
    if (r.doNotCall) this.markDoNotCall(id);
  }

  findBySid(sid: string): CallRow | null {
    return this.sql.exec<CallRow>("SELECT * FROM calls WHERE twilio_sid = ?", sid).toArray()[0] ?? null;
  }

  // ---------- transcript ----------

  addTurn(callId: string, role: Turn["role"], text: string) {
    const next = this.sql
      .exec<{ n: number }>("SELECT COALESCE(MAX(seq), -1) + 1 AS n FROM turns WHERE call_id = ?", callId)
      .one().n;
    this.sql.exec("INSERT INTO turns (call_id, seq, role, text, at) VALUES (?, ?, ?, ?, ?)", callId, next, role, text, now());
  }

  getTurns(callId: string): Turn[] {
    return this.sql
      .exec<{ role: Turn["role"]; text: string; at: string }>(
        "SELECT role, text, at FROM turns WHERE call_id = ? ORDER BY seq",
        callId,
      )
      .toArray();
  }

  // ---------- generated audio ----------

  putAudio(id: string, callId: string, bytes: ArrayBuffer) {
    this.sql.exec("INSERT INTO audio (id, call_id, bytes, created_at) VALUES (?, ?, ?, ?)", id, callId, bytes, now());
  }

  getAudio(id: string): ArrayBuffer | null {
    const row = this.sql.exec<{ bytes: ArrayBuffer }>("SELECT bytes FROM audio WHERE id = ?", id).toArray()[0];
    return row?.bytes ?? null;
  }

  // ---------- dashboard numbers ----------

  stats() {
    const since = startOfTodayIST();
    const q = (where: string) =>
      this.sql.exec<{ n: number }>(`SELECT COUNT(*) AS n FROM calls WHERE simulation = 0 AND created_at >= ? AND ${where}`, since).one().n;
    return {
      callsToday: q("1=1"),
      answeredToday: q("answered_at IS NOT NULL"),
      notAnsweredToday: q("status IN ('no-answer','busy')"),
      interestedToday: q("outcome IN ('Qualified lead','Interested - follow-up')"),
      followUpsOpen: this.sql.exec<{ n: number }>("SELECT COUNT(*) AS n FROM calls WHERE follow_up = 1").one().n,
      suppressed: this.sql.exec<{ n: number }>("SELECT COUNT(*) AS n FROM suppression").one().n,
    };
  }
}
