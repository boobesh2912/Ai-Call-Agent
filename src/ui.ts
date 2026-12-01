// The whole dashboard: one page, no build step. All dynamic text is inserted with textContent / esc().
export const DASHBOARD_HTML = /* html */ `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>AI Boo · Gari Tech</title>
<style>
:root{--bg:#f6f5f2;--card:#fff;--ink:#1d1d1b;--muted:#6b6a66;--line:#e4e2dc;--accent:#2f5d50;--accent-ink:#fff;--warn:#9a5b00;--warn-bg:#fff4e0;--bad:#a12c2c;--bad-bg:#fdeaea;--ok:#22663f;--ok-bg:#e7f4ec;--sim:#4b3a8f;--sim-bg:#eeeafb}
@media (prefers-color-scheme:dark){:root{--bg:#151614;--card:#1f201e;--ink:#ecebe6;--muted:#a3a29c;--line:#34352f;--accent:#7fc0a8;--accent-ink:#10231c;--warn:#f0b65a;--warn-bg:#3a2c12;--bad:#f08a8a;--bad-bg:#3a1a1a;--ok:#8fd4a9;--ok-bg:#16301f;--sim:#c2b6ff;--sim-bg:#272040}}
*{box-sizing:border-box}
body{margin:0;background:var(--bg);color:var(--ink);font:15px/1.5 system-ui,-apple-system,"Segoe UI",sans-serif}
header{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 20px;border-bottom:1px solid var(--line);background:var(--card);position:sticky;top:0;z-index:5}
header b{font-size:17px}
nav{display:flex;gap:4px;flex-wrap:wrap}
nav button{background:none;border:0;color:var(--muted);padding:8px 12px;border-radius:8px;cursor:pointer;font:inherit}
nav button[aria-current=true]{background:var(--bg);color:var(--ink);font-weight:600}
main{max-width:1040px;margin:0 auto;padding:20px 16px 60px}
.card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:18px;margin-bottom:16px}
h2{font-size:18px;margin:0 0 12px}
h3{font-size:15px;margin:16px 0 8px}
.muted{color:var(--muted)}
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px;margin-bottom:16px}
.stat{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:12px 14px}
.stat .n{font-size:26px;font-weight:700}
.stat .l{color:var(--muted);font-size:13px}
label{display:block;font-weight:600;font-size:13px;margin:12px 0 4px}
label small{font-weight:400;color:var(--muted)}
input,select,textarea{width:100%;padding:9px 11px;border:1px solid var(--line);border-radius:8px;background:var(--bg);color:var(--ink);font:inherit}
textarea{min-height:90px;resize:vertical}
.row{display:grid;grid-template-columns:1fr 1fr;gap:0 14px}
@media (max-width:640px){.row{grid-template-columns:1fr}header{flex-direction:column;align-items:flex-start}}
.btn{display:inline-flex;align-items:center;gap:6px;border:1px solid var(--line);background:var(--card);color:var(--ink);padding:9px 14px;border-radius:8px;cursor:pointer;font:inherit;font-weight:600}
.btn.primary{background:var(--accent);border-color:var(--accent);color:var(--accent-ink)}
.btn.danger{background:var(--bad);border-color:var(--bad);color:#fff}
.btn:disabled{opacity:.5;cursor:not-allowed}
.btn:focus-visible,input:focus-visible,select:focus-visible,textarea:focus-visible,nav button:focus-visible{outline:2px solid var(--accent);outline-offset:2px}
.actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:16px}
.note{padding:10px 12px;border-radius:8px;margin:10px 0;font-size:14px}
.note.warn{background:var(--warn-bg);color:var(--warn)}
.note.bad{background:var(--bad-bg);color:var(--bad)}
.note.ok{background:var(--ok-bg);color:var(--ok)}
.note.sim{background:var(--sim-bg);color:var(--sim);font-weight:600}
table{width:100%;border-collapse:collapse;font-size:14px}
th,td{text-align:left;padding:9px 8px;border-bottom:1px solid var(--line);vertical-align:top}
th{color:var(--muted);font-weight:600;font-size:12px;text-transform:uppercase;letter-spacing:.03em}
tr.click{cursor:pointer}
tr.click:hover td{background:var(--bg)}
.tablewrap{overflow-x:auto}
.pill{display:inline-block;padding:2px 9px;border-radius:99px;font-size:12px;font-weight:600;background:var(--bg);border:1px solid var(--line);white-space:nowrap}
.pill.live{background:var(--ok-bg);color:var(--ok);border-color:transparent}
.pill.bad{background:var(--bad-bg);color:var(--bad);border-color:transparent}
.pill.sim{background:var(--sim-bg);color:var(--sim);border-color:transparent}
.confirm{border:2px solid var(--accent);border-radius:12px;padding:14px;margin-top:14px}
.confirm dl{display:grid;grid-template-columns:140px 1fr;gap:4px 10px;margin:0}
.confirm dt{color:var(--muted)}
.chat{display:flex;flex-direction:column;gap:8px;max-height:420px;overflow-y:auto;padding:4px}
.bubble{max-width:80%;padding:9px 12px;border-radius:12px;white-space:pre-wrap}
.bubble.ai{background:var(--bg);border:1px solid var(--line);align-self:flex-start}
.bubble.caller{background:var(--accent);color:var(--accent-ink);align-self:flex-end}
.bubble small{display:block;opacity:.7;font-size:11px}
.chatbar{display:flex;gap:8px;margin-top:10px}
.chatbar input{flex:1}
dialog{border:1px solid var(--line);border-radius:14px;background:var(--card);color:var(--ink);width:min(760px,calc(100vw - 32px));max-height:calc(100vh - 40px);padding:0}
dialog::backdrop{background:rgba(0,0,0,.45)}
dialog .inner{padding:20px}
.kv{display:grid;grid-template-columns:170px 1fr;gap:4px 12px;font-size:14px}
.kv dt{color:var(--muted)}
.kv dd{margin:0}
.hidden{display:none!important}
#login{max-width:380px;margin:12vh auto}
</style>
</head>
<body>
<div id="login" class="card hidden">
  <h2>AI Boo · Gari Tech</h2>
  <p class="muted">Operator login</p>
  <form id="loginForm">
    <label for="pw">Password</label>
    <input id="pw" type="password" autocomplete="current-password" required>
    <div id="loginErr" class="note bad hidden"></div>
    <div class="actions"><button class="btn primary" type="submit">Log in</button></div>
  </form>
</div>

<div id="app" class="hidden">
<header>
  <b>AI Boo <span class="muted" style="font-weight:400">· Gari Tech outbound calls</span></b>
  <nav id="nav">
    <button data-tab="home" aria-current="true">Calls</button>
    <button data-tab="new">New call</button>
    <button data-tab="sim">Test chat</button>
    <button data-tab="dnc">Do-not-call</button>
    <button data-tab="settings">Settings</button>
    <button id="logoutBtn">Log out</button>
  </nav>
</header>
<main>
  <div id="setupWarn" class="note warn hidden"></div>

  <section data-view="home">
    <div class="stats" id="stats"></div>
    <div class="card">
      <h2>Recent calls</h2>
      <div class="tablewrap"><table>
        <thead><tr><th>When</th><th>Who</th><th>Status</th><th>Outcome</th><th>Length</th></tr></thead>
        <tbody id="callRows"><tr><td colspan="5" class="muted">Loading…</td></tr></tbody>
      </table></div>
    </div>
  </section>

  <section data-view="new" class="hidden">
    <div class="card">
      <h2>New AI call</h2>
      <p class="muted">AI Boo will ring this number from your Twilio number, say it is an AI assistant, and talk in English.</p>
      <form id="callForm">
        <div class="row">
          <div><label for="f_name">Recipient name <small>(optional)</small></label><input id="f_name" name="name" maxlength="120"></div>
          <div><label for="f_phone">Phone number</label><input id="f_phone" name="phone" required placeholder="98765 43210" inputmode="tel"></div>
        </div>
        <label for="f_business">Business name <small>(optional)</small></label><input id="f_business" name="business" maxlength="160">
        <div class="row">
          <div><label for="f_source">Where did this number come from?</label>
            <select id="f_source" name="source" required>
              <option value="">Choose…</option>
              <option>Pilot tester who agreed to receive a test call</option>
              <option>Submitted an enquiry on the Gari Tech website</option>
              <option>Requested a callback</option>
              <option>Shared during an earlier business conversation</option>
            </select></div>
          <div><label for="f_perm">Permission basis</label>
            <select id="f_perm" name="permission_basis" required>
              <option value="">Choose…</option>
              <option>Explicitly agreed to a test call</option>
              <option>Asked to be contacted</option>
              <option>Existing business relationship</option>
            </select></div>
        </div>
        <label for="f_purpose">Call purpose <small>(AI Boo uses this as the reason for calling)</small></label>
        <textarea id="f_purpose" name="purpose" required>Introduce Gari Tech's services and find out if their business needs help with its website, social media or online presence.</textarea>
        <label for="f_notes">Notes <small>(for you; not read aloud)</small></label><input id="f_notes" name="notes" maxlength="1000">
        <label style="display:flex;gap:8px;align-items:center;font-weight:400"><input type="checkbox" id="f_record" name="record" style="width:auto"> Record this call (AI Boo will tell them it is recorded)</label>
        <div id="checkOut"></div>
        <div class="actions">
          <button type="submit" class="btn">Check eligibility</button>
          <button type="reset" class="btn">Clear</button>
        </div>
      </form>
      <div id="confirmBox" class="confirm hidden">
        <h3 style="margin-top:0">Confirm before dialling</h3>
        <dl id="confirmDl"></dl>
        <p class="muted" style="font-size:13px">This places a real phone call and uses Twilio credit.</p>
        <div class="actions">
          <button id="startBtn" class="btn primary">📞 Start AI call</button>
          <button id="cancelConfirm" class="btn">Cancel</button>
        </div>
      </div>
    </div>
  </section>

  <section data-view="sim" class="hidden">
    <div class="card">
      <div class="note sim">Simulation – no phone call is being placed</div>
      <p class="muted">Chat with AI Boo by typing what the person on the phone would say. Same brain as real calls. Tick “voice” to hear each reply in Boo's Fish Audio voice.</p>
      <div class="row">
        <div><label for="s_name">Pretend recipient name <small>(optional)</small></label><input id="s_name" maxlength="120"></div>
        <div><label for="s_business">Pretend business <small>(optional)</small></label><input id="s_business" maxlength="160"></div>
      </div>
      <label style="display:flex;gap:8px;align-items:center;font-weight:400"><input type="checkbox" id="s_voice" style="width:auto"> Voice (uses Fish Audio credit)</label>
      <div class="actions"><button id="simStart" class="btn primary">Start test conversation</button><button id="simEnd" class="btn hidden">End &amp; summarise</button></div>
      <div id="chat" class="chat" style="margin-top:14px" aria-live="polite"></div>
      <form id="simForm" class="chatbar hidden"><input id="simInput" placeholder="Type what the caller says…" autocomplete="off"><button class="btn primary">Send</button></form>
      <div id="simResult"></div>
    </div>
  </section>

  <section data-view="dnc" class="hidden">
    <div class="card">
      <h2>Do-not-call list</h2>
      <p class="muted">Numbers here are never dialled. Entries are added automatically when someone asks not to be called. Removing an entry is deliberately not possible from the app.</p>
      <form id="dncForm" class="row" style="align-items:end">
        <div><label for="d_phone">Phone number</label><input id="d_phone" required></div>
        <div><label for="d_reason">Reason</label><input id="d_reason" placeholder="Asked by email not to be called"></div>
        <div class="actions" style="margin:0"><button class="btn">Add to list</button></div>
      </form>
      <div class="tablewrap" style="margin-top:14px"><table><thead><tr><th>Number</th><th>Reason</th><th>Added</th></tr></thead><tbody id="dncRows"></tbody></table></div>
    </div>
  </section>

  <section data-view="settings" class="hidden">
    <div class="card">
      <h2>System check</h2>
      <p class="muted">Tests Twilio, OpenRouter and your exact Fish Audio voice with the keys saved in Cloudflare. No phone call is made. Run this first after deploying.</p>
      <div class="actions" style="margin-top:0"><button id="runCheck" class="btn primary">Run system check</button><button id="runConv" class="btn">Test 7 conversations</button></div>
      <div id="checkResults"></div>
    </div>
    <div class="card">
      <h2>Kill switch</h2>
      <label style="display:flex;gap:8px;align-items:center;font-weight:400"><input type="checkbox" id="liveToggle" style="width:auto"> Real phone calls allowed</label>
      <p class="muted" style="font-size:13px">Untick to block every real call immediately. Test chat still works.</p>
      <h3>Voice on phone calls</h3>
      <label style="display:flex;gap:8px;align-items:center;font-weight:400"><input type="radio" name="phoneVoice" value="fish" style="width:auto"> Boo's Fish Audio voice</label>
      <label style="display:flex;gap:8px;align-items:center;font-weight:400"><input type="radio" name="phoneVoice" value="twilio" style="width:auto"> Twilio's built-in voice (for troubleshooting)</label>
    </div>
    <div class="card">
      <h2>What AI Boo may say about Gari Tech</h2>
      <p class="muted">AI Boo only states facts written here. Add prices only if you want them quoted.</p>
      <textarea id="knowledge" style="min-height:300px"></textarea>
      <div class="actions"><button id="saveKnowledge" class="btn primary">Save</button><span id="savedMsg" class="muted"></span></div>
    </div>
    <div class="card"><h2>Setup</h2><dl class="kv" id="setupKv"></dl></div>
  </section>
</main>
</div>

<dialog id="detail"><div class="inner" id="detailBody"></div></dialog>

<script>
const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const fmtTime = (iso) => iso ? new Date(iso).toLocaleString("en-IN", {day:"numeric",month:"short",hour:"numeric",minute:"2-digit"}) : "";
const fmtDur = (s) => s == null ? "" : (s >= 60 ? Math.floor(s/60) + "m " : "") + (s % 60) + "s";
const STATUS = {queued:"Queued",ringing:"Ringing","in-progress":"In progress",completed:"Completed",busy:"Busy","no-answer":"No answer",failed:"Failed",canceled:"Cancelled",simulating:"Simulating"};
const ACTIVE = ["queued","ringing","in-progress"];
let state = null, calls = [], pollTimer = null, openCallId = null;

async function api(path, opts = {}) {
  const res = await fetch(path, {method: opts.method || (opts.body ? "POST" : "GET"),
    headers: opts.body ? {"Content-Type":"application/json"} : {}, body: opts.body ? JSON.stringify(opts.body) : undefined});
  if (res.status === 401 && path !== "/api/login") { showLogin(); throw new Error("Please log in."); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) { const e = new Error(data.error || "Request failed"); e.data = data; throw e; }
  return data;
}

function showLogin(){ $("#app").classList.add("hidden"); $("#login").classList.remove("hidden"); $("#pw").focus(); }
$("#loginForm").onsubmit = async (e) => {
  e.preventDefault(); $("#loginErr").classList.add("hidden");
  try { await api("/api/login", {body:{password:$("#pw").value}}); $("#pw").value=""; start(); }
  catch (err) { $("#loginErr").textContent = err.message; $("#loginErr").classList.remove("hidden"); }
};
$("#logoutBtn").onclick = async () => { await api("/api/logout", {body:{}}).catch(()=>{}); showLogin(); };

function tab(name) {
  document.querySelectorAll("[data-view]").forEach((v) => v.classList.toggle("hidden", v.dataset.view !== name));
  document.querySelectorAll("#nav [data-tab]").forEach((b) => b.setAttribute("aria-current", b.dataset.tab === name));
  if (name === "dnc") loadDnc();
  if (name === "settings") renderSettings();
}
document.querySelectorAll("#nav [data-tab]").forEach((b) => b.onclick = () => tab(b.dataset.tab));

async function start() {
  try { state = await api("/api/state"); } catch { return; }
  $("#login").classList.add("hidden"); $("#app").classList.remove("hidden");
  const miss = state.missingSecrets;
  $("#setupWarn").classList.toggle("hidden", !miss.length);
  $("#setupWarn").textContent = miss.length ? "Not set up yet in Cloudflare: " + miss.join(", ") + ". Calls or voice will not work until these secrets are added." : "";
  renderStats(); await loadCalls();
}

function renderStats() {
  const s = state.stats;
  const items = [["Calls today", s.callsToday + " / " + state.dailyLimit],["Answered today", s.answeredToday],["Not answered / busy", s.notAnsweredToday],["Interested today", s.interestedToday],["Follow-ups", s.followUpsOpen],["Do-not-call", s.suppressed]];
  $("#stats").innerHTML = items.map(([l,n]) => '<div class="stat"><div class="n">'+esc(n)+'</div><div class="l">'+esc(l)+'</div></div>').join("")
    + '<div class="stat"><div class="n" style="font-size:16px;padding-top:8px">'+(state.settings.liveCallsEnabled ? '<span class="pill live">Calls on</span>' : '<span class="pill bad">Calls off</span>')+'</div><div class="l">Kill switch</div></div>';
}

function statusPill(c) {
  if (c.simulation) return '<span class="pill sim">Test chat</span>';
  const cls = c.status === "in-progress" || c.status === "ringing" ? "live" : (["failed","busy","no-answer"].includes(c.status) ? "bad" : "");
  return '<span class="pill '+cls+'">'+esc(STATUS[c.status] || c.status)+'</span>';
}

async function loadCalls() {
  calls = await api("/api/calls");
  $("#callRows").innerHTML = calls.length ? calls.map((c) =>
    '<tr class="click" tabindex="0" data-id="'+esc(c.id)+'"><td>'+esc(fmtTime(c.created_at))+'</td><td>'+esc(c.name || "Unknown")
    +'<div class="muted" style="font-size:12px">'+esc(c.phone || "—")+(c.business ? " · " + esc(c.business) : "")+'</div></td><td>'+statusPill(c)
    +(c.do_not_call ? ' <span class="pill bad">DNC</span>' : '')+'</td><td>'+esc(c.outcome || (c.summary_status === "pending" && c.answered_at ? "Summarising…" : ""))
    +(c.follow_up ? ' <span class="pill">Follow up</span>' : '')+'</td><td>'+esc(fmtDur(c.duration_seconds))+'</td></tr>').join("")
    : '<tr><td colspan="5" class="muted">No calls yet. Start with “Test chat”, then “New call”.</td></tr>';
  document.querySelectorAll("#callRows tr.click").forEach((tr) => { tr.onclick = () => openCall(tr.dataset.id); tr.onkeydown = (e) => { if (e.key === "Enter") openCall(tr.dataset.id); }; });
  const busy = calls.some((c) => ACTIVE.includes(c.status) || (c.summary_status === "pending" && c.answered_at && !ACTIVE.includes(c.status) && c.status !== "simulating"));
  clearTimeout(pollTimer);
  pollTimer = setTimeout(async () => { try { state = await api("/api/state"); renderStats(); await loadCalls(); } catch {} }, busy ? 2500 : 15000);
  if (openCallId && $("#detail").open) renderCall(openCallId);
}

async function openCall(id) { openCallId = id; await renderCall(id); if (!$("#detail").open) $("#detail").showModal(); }
$("#detail").addEventListener("close", () => { openCallId = null; });

async function renderCall(id) {
  const {call: c, turns, lead} = await api("/api/calls/" + id);
  const live = ACTIVE.includes(c.status);
  const elapsed = c.answered_at && live ? Math.round((Date.now() - Date.parse(c.answered_at)) / 1000) : c.duration_seconds;
  let h = '<div style="display:flex;justify-content:space-between;align-items:start;gap:10px"><h2>'+esc(c.name || "Unknown")+' '+statusPill(c)+'</h2><button class="btn" onclick="document.getElementById(\\'detail\\').close()">Close</button></div>';
  if (c.simulation) h += '<div class="note sim">Simulation – no phone call was placed</div>';
  if (c.error) h += '<div class="note bad">'+esc(c.error)+'</div>';
  if (c.do_not_call) h += '<div class="note bad">Asked not to be called again — number added to the do-not-call list.</div>';
  if (live) h += '<div class="actions" style="margin-top:0"><button class="btn danger" id="endBtn">End call now</button></div>';
  h += '<h3>Call</h3><dl class="kv"><dt>Phone</dt><dd>'+esc(c.phone || "—")+'</dd><dt>Business</dt><dd>'+esc(c.business || "—")+'</dd><dt>Started</dt><dd>'+esc(fmtTime(c.created_at))
    +'</dd><dt>Duration</dt><dd>'+esc(fmtDur(elapsed) || "—")+'</dd><dt>Source</dt><dd>'+esc(c.source)+'</dd><dt>Permission</dt><dd>'+esc(c.permission_basis)
    +'</dd><dt>Purpose</dt><dd>'+esc(c.purpose)+'</dd>'+(c.notes ? '<dt>Notes</dt><dd>'+esc(c.notes)+'</dd>' : '')
    +(c.twilio_sid ? '<dt>Twilio call ID</dt><dd style="font-family:monospace;font-size:12px">'+esc(c.twilio_sid)+'</dd>' : '')+'</dl>';
  h += '<h3>Outcome</h3>';
  if (c.summary_status === "done") {
    h += '<dl class="kv"><dt>Category</dt><dd><b>'+esc(c.outcome)+'</b>'+(c.follow_up ? ' <span class="pill">Follow up</span>' : '')+'</dd><dt>Summary</dt><dd>'+esc(c.summary)+'</dd>';
    if (lead) for (const [k,v] of Object.entries(lead)) if (v) h += '<dt>'+esc(k.replace(/_/g," "))+'</dt><dd>'+esc(v)+'</dd>';
    h += '</dl>';
  } else if (c.summary_status === "failed") {
    h += '<div class="note warn">Summary could not be generated. <button class="btn" id="resumBtn">Try again</button></div>';
  } else if (c.summary_status === "skipped") {
    h += '<p class="muted">'+esc(c.outcome || "Not answered")+' — no conversation to summarise.</p>';
  } else h += '<p class="muted">'+(live || c.status === "simulating" ? "Summary appears after the call ends." : "Summarising…")+'</p>';
  if (c.recording_sid) h += '<h3>Recording</h3><audio controls preload="none" src="/api/calls/'+esc(c.id)+'/recording" style="width:100%"></audio>';
  else if (c.record && !live) h += '<p class="muted">Recording was requested; it appears here once Twilio finishes processing it.</p>';
  h += '<h3>Transcript</h3>' + (turns.length ? '<div class="chat">' + turns.map((t) => '<div class="bubble '+(t.role === "ai" ? "ai" : "caller")+'"><small>'+(t.role === "ai" ? "AI Boo" : "Caller")+' · '+esc(new Date(t.at).toLocaleTimeString("en-IN",{hour:"numeric",minute:"2-digit",second:"2-digit"}))+'</small>'+esc(t.text)+'</div>').join("") + '</div>' : '<p class="muted">Nothing said yet.</p>')
    + '<p class="muted" style="font-size:12px">Caller lines are speech-to-text and may contain mistakes.</p>';
  $("#detailBody").innerHTML = h;
  const end = $("#endBtn"); if (end) end.onclick = async () => { end.disabled = true; try { await api("/api/calls/"+c.id+"/end", {body:{}}); } catch (e) { alert(e.message); } loadCalls(); };
  const rs = $("#resumBtn"); if (rs) rs.onclick = async () => { rs.disabled = true; try { await api("/api/calls/"+c.id+"/resummarise", {body:{}}); } catch (e) { alert(e.message); } renderCall(c.id); };
}

// ---- New call ----
function formData() {
  const f = $("#callForm");
  return {name:f.name.value, phone:f.phone.value, business:f.business.value, source:f.source.value, permission_basis:f.permission_basis.value, purpose:f.purpose.value, notes:f.notes.value, record:f.record.checked};
}
$("#callForm").onsubmit = async (e) => {
  e.preventDefault(); $("#confirmBox").classList.add("hidden");
  const d = formData();
  try {
    const r = await api("/api/calls/check", {body:d});
    if (!r.ok) { $("#checkOut").innerHTML = '<div class="note bad"><b>Cannot call:</b><br>'+r.problems.map(esc).join("<br>")+'</div>'; return; }
    $("#checkOut").innerHTML = '<div class="note ok">Eligible. Review and confirm below.</div>';
    const rows = [["Destination", r.phone],["Name", d.name || "Unknown"],["Business", d.business || "—"],["Source", d.source],["Permission", d.permission_basis],["Purpose", d.purpose],["Caller ID", r.callerId || "—"],["Recording", d.record ? "Yes (announced)" : "No"],["Cost", "Twilio per-minute charges apply"]];
    $("#confirmDl").innerHTML = rows.map(([k,v]) => '<dt>'+esc(k)+'</dt><dd>'+esc(v)+'</dd>').join("");
    $("#confirmBox").classList.remove("hidden"); $("#startBtn").disabled = false; $("#startBtn").focus();
  } catch (err) { $("#checkOut").innerHTML = '<div class="note bad">'+esc(err.message)+'</div>'; }
};
$("#callForm").onreset = () => { $("#confirmBox").classList.add("hidden"); $("#checkOut").innerHTML = ""; };
$("#cancelConfirm").onclick = () => $("#confirmBox").classList.add("hidden");
$("#startBtn").onclick = async () => {
  $("#startBtn").disabled = true;
  try {
    const c = await api("/api/calls", {body:{...formData(), confirm:true}});
    $("#confirmBox").classList.add("hidden"); $("#checkOut").innerHTML = ""; $("#callForm").reset();
    tab("home"); await loadCalls(); openCall(c.id);
  } catch (err) {
    $("#checkOut").innerHTML = '<div class="note bad">'+esc(err.message)+'</div>'; $("#confirmBox").classList.add("hidden");
    loadCalls();
  }
};

// ---- Simulation ----
let simId = null;
function bubble(role, text, audioUrl) {
  const b = document.createElement("div"); b.className = "bubble " + role;
  const sm = document.createElement("small"); sm.textContent = role === "ai" ? "AI Boo" : "You (as the caller)"; b.append(sm, document.createTextNode(text));
  $("#chat").append(b); $("#chat").scrollTop = $("#chat").scrollHeight;
  if (audioUrl) { const a = new Audio(audioUrl); a.play().catch(() => {}); }
}
$("#simStart").onclick = async () => {
  $("#chat").innerHTML = ""; $("#simResult").innerHTML = ""; $("#simStart").disabled = true;
  try {
    const r = await api("/api/simulate", {body:{name:$("#s_name").value, business:$("#s_business").value, voice:$("#s_voice").checked}});
    simId = r.call.id; bubble("ai", r.reply, r.audioUrl);
    if ($("#s_voice").checked && !r.audioUrl) $("#simResult").innerHTML = '<div class="note warn">Fish Audio voice failed — check FISH_API_KEY. Text still works.</div>';
    $("#simForm").classList.remove("hidden"); $("#simEnd").classList.remove("hidden"); $("#simInput").focus();
  } catch (err) { $("#simResult").innerHTML = '<div class="note bad">'+esc(err.message)+'</div>'; }
  $("#simStart").disabled = false;
};
$("#simForm").onsubmit = async (e) => {
  e.preventDefault(); const text = $("#simInput").value; $("#simInput").value = ""; bubble("caller", text || "(silence)");
  try {
    const r = await api("/api/simulate/"+simId+"/say", {body:{text, voice:$("#s_voice").checked}});
    bubble("ai", r.reply, r.audioUrl);
    if (r.action !== "continue") { endSimUi(r.action === "do_not_call" ? "Conversation ended — opt-out recorded (test number, if any, added to do-not-call)." : "AI Boo ended the conversation."); }
  } catch (err) { $("#simResult").innerHTML = '<div class="note bad">'+esc(err.message)+'</div>'; }
};
$("#simEnd").onclick = async () => { if (!simId) return; await api("/api/simulate/"+simId+"/end", {body:{}}).catch(()=>{}); endSimUi("Ended."); };
function endSimUi(msg) {
  $("#simForm").classList.add("hidden"); $("#simEnd").classList.add("hidden");
  const id = simId; simId = null;
  $("#simResult").innerHTML = '<div class="note ok">'+esc(msg)+' <button class="btn" id="simView">View summary</button></div>';
  $("#simView").onclick = () => openCall(id); loadCalls();
}

// ---- DNC ----
async function loadDnc() {
  const rows = await api("/api/suppression");
  $("#dncRows").innerHTML = rows.length ? rows.map((r) => '<tr><td>'+esc(r.phone)+'</td><td>'+esc(r.reason)+'</td><td>'+esc(fmtTime(r.created_at))+'</td></tr>').join("") : '<tr><td colspan="3" class="muted">Empty.</td></tr>';
}
$("#dncForm").onsubmit = async (e) => {
  e.preventDefault();
  try { await api("/api/suppression", {body:{phone:$("#d_phone").value, reason:$("#d_reason").value}}); $("#dncForm").reset(); loadDnc(); }
  catch (err) { alert(err.message); }
};

// ---- System check ----
function checkRow(c) {
  return '<div class="note '+(c.warn ? "warn" : c.ok ? "ok" : "bad")+'"><b>'+(c.warn ? "⚠ " : c.ok ? "✓ " : "✗ ")+esc(c.name)+'</b><br>'+esc(c.detail)
    +(c.audioUrl ? '<br><audio controls src="'+esc(c.audioUrl)+'" style="width:100%;margin-top:6px"></audio>' : '')
    +(c.transcript ? '<details style="margin-top:6px"><summary>Transcript</summary>'+c.transcript.map((t) => '<div><b>'+(t.role === "ai" ? "AI Boo" : "Caller")+':</b> '+esc(t.text)+'</div>').join("")+'</details>' : '')+'</div>';
}
async function runChecks(path, btn, label) {
  btn.disabled = true; $("#checkResults").innerHTML = '<p class="muted">'+label+'</p>';
  try { const r = await api(path, {body:{}}); const pass = r.filter((c) => c.ok).length, warns = r.filter((c) => c.warn).length;
    $("#checkResults").innerHTML = '<p><b>'+pass+' / '+r.length+' passed</b>'+(warns ? ' ('+warns+' to confirm with a real call)' : '')+'</p>' + r.map(checkRow).join(""); }
  catch (e) { $("#checkResults").innerHTML = '<div class="note bad">'+esc(e.message)+'</div>'; }
  btn.disabled = false;
}
$("#runCheck").onclick = () => runChecks("/api/selftest", $("#runCheck"), "Checking Twilio, OpenRouter and Fish Audio… (up to 30 seconds)");
$("#runConv").onclick = () => runChecks("/api/selftest/conversations", $("#runConv"), "Running 7 practice conversations through the AI… (about 20 seconds)");

// ---- Settings ----
function renderSettings() {
  $("#knowledge").value = state.settings.knowledge; $("#liveToggle").checked = state.settings.liveCallsEnabled;
  document.querySelectorAll('input[name=phoneVoice]').forEach((r) => { r.checked = r.value === state.settings.phoneVoice; r.onchange = async () => { state.settings = await api("/api/settings", {body:{phoneVoice:r.value}}); }; });
  const rows = [["Caller ID (Twilio)", state.callerId || "not set"],["AI model (OpenRouter)", state.model],["Daily real-call limit", state.dailyLimit],["Missing secrets", state.missingSecrets.join(", ") || "none"]];
  $("#setupKv").innerHTML = rows.map(([k,v]) => '<dt>'+esc(k)+'</dt><dd>'+esc(v)+'</dd>').join("");
}
$("#liveToggle").onchange = async () => { state.settings = await api("/api/settings", {body:{liveCallsEnabled:$("#liveToggle").checked}}); renderStats(); };
$("#saveKnowledge").onclick = async () => { state.settings = await api("/api/settings", {body:{knowledge:$("#knowledge").value}}); $("#savedMsg").textContent = "Saved."; setTimeout(() => $("#savedMsg").textContent = "", 2000); };

start();
</script>
</body>
</html>`;
