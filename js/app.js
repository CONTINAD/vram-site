// $VRAM app: sign in, see your charge, start your machine, talk to your own AI.
import { call, session, b58, provider, API } from "./api.js";

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const fmt = (n, d = 0) => Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
const big = (n) => (n >= 1e9 ? `${fmt(n / 1e9, 2)}B` : n >= 1e6 ? `${fmt(n / 1e6, n >= 1e8 ? 0 : 1)}M` : fmt(n));
const hm = (h) => { const m = Math.max(0, Math.round(h * 60)); return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")} m`; };
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const short = (w) => `${w.slice(0, 4)}…${w.slice(-4)}`;
let tt;
const toast = (msg) => { const t = $("#toast"); t.textContent = msg; t.hidden = false; clearTimeout(tt); tt = setTimeout(() => (t.hidden = true), 3200); };

const S = { me: null, tpl: "workspace", card: 0, chatId: null, files: [], attached: [], busy: false, poll: 0 };

/* ---------------- gate: a little memory map that charges while you look ---------------- */
(() => {
  const cv = $("#gateMap"), ctx = cv.getContext("2d");
  const COLS = 18, ROWS = 11, N = COLS * ROWS;
  const shade = Array.from({ length: N }, (_, i) => ["#D2D0C7", "#C3C1B7", "#DCDAD2", "#CAC8BE"][Math.floor(Math.abs(Math.sin(i * 7.13)) * 4)]);
  let W = 0, H = 0, dpr = 1, t0 = performance.now();
  const size = () => { dpr = Math.min(2, devicePixelRatio || 1); const b = cv.getBoundingClientRect(); W = b.width; H = b.height; cv.width = W * dpr; cv.height = H * dpr; };
  function draw(now) {
    if (!$("#gate").hidden) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
      const cw = W / COLS, ch = H / ROWS, g = cw * .16, r = cw * .2;
      const mine = reduce ? 30 : Math.floor(((now - t0) / 260) % (N * .55));
      for (let i = 0; i < N; i++) {
        const y = Math.floor(i / COLS), x = y % 2 ? COLS - 1 - (i % COLS) : i % COLS;
        ctx.fillStyle = i < mine ? "#12A150" : shade[i];
        ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x * cw + g / 2, y * ch + g / 2, cw - g, ch - g, r) : ctx.rect(x * cw + g / 2, y * ch + g / 2, cw - g, ch - g); ctx.fill();
        if (i < mine && cw > 14) { ctx.fillStyle = "rgba(243,242,238,.9)"; const d = cw * .09; ctx.beginPath(); ctx.arc(x * cw + cw / 2, y * ch + ch / 2, d, 0, 7); ctx.fill(); }
      }
    }
    if (!reduce) requestAnimationFrame(draw);
  }
  new ResizeObserver(size).observe(cv); size(); requestAnimationFrame(draw);
})();

/* ---------------- sign in ---------------- */
async function signIn() {
  const p = provider();
  if (!p) return toast("No Solana wallet found. Install Phantom, Solflare or Backpack.");
  const btn = $("#signIn"); btn.disabled = true; btn.textContent = "Check your wallet…";
  try {
    const r = await p.connect();
    const wallet = (r?.publicKey || p.publicKey).toString();
    const { nonce, message } = await call("/api/auth/nonce", { method: "POST", body: { wallet } });
    const signed = await p.signMessage(new TextEncoder().encode(message), "utf8");
    const sig = signed?.signature || signed;
    const out = await call("/api/auth/verify", { method: "POST", body: { wallet, nonce, signature: b58(new Uint8Array(sig)) } });
    session.set(out.token);
    await refresh(true);
  } catch (e) {
    toast(e?.message?.includes("User rejected") ? "Cancelled in the wallet." : (e.message || "Sign-in failed."));
  } finally { btn.disabled = false; btn.textContent = "Connect wallet"; }
}
$("#signIn").addEventListener("click", signIn);
$("#walletBtn").addEventListener("click", () => (session.token ? $("#dash").scrollIntoView({ behavior: "smooth" }) : signIn()));
$("#signOut").addEventListener("click", async () => { await call("/api/auth/out", { method: "POST" }).catch(() => {}); session.set(""); S.me = null; show(); });

function show() {
  const inn = !!(session.token && S.me);
  $("#gate").hidden = inn; $("#dash").hidden = !inn;
  $("#walletBtn").textContent = inn ? short(S.me.wallet) : "Connect";
}

/* ---------------- dashboard ---------------- */
const meter = $("#meter");
meter.innerHTML = "<i></i>".repeat(48);
function renderMe(me) {
  const hours = me.chargeSeconds / 3600;
  $("#preLaunch").hidden = me.live;
  $("#chH").textContent = hours >= 100 ? fmt(hours) : fmt(hours, 1);
  $("#held").textContent = big(me.held);
  $("#heldHint").textContent = me.held >= me.minHold || !me.live ? "$VRAM in this wallet" : `Hold ${fmt(me.minHold)} to start charging`;
  $("#share").textContent = `${fmt(me.shareThisHour * 100, me.shareThisHour < .01 ? 3 : 2)}%`;
  $("#store").textContent = me.storage.bytes > 1e9 ? `${fmt(me.storage.bytes / 1e9, 2)} GB` : `${fmt(me.storage.bytes / 1e6, 1)} MB`;
  $("#chExp").textContent = me.nextExpiry ? `Oldest charge expires ${new Date(me.nextExpiry).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" })}` : "Charge keeps 7 days from the hour it lands.";
  const full = Math.floor(Math.min(48, hours)), part = Math.min(48, hours) - full;
  $$("i", meter).forEach((b, i) => { b.className = i < full ? "on" : i === full && part > .05 ? "part" : ""; b.style.setProperty("--p", part); });
  $("#who").textContent = short(me.wallet);
  // card picker with what each size gives you
  $("#cardPick").innerHTML = me.cards.map((c, i) => `<button type="button" role="radio" aria-checked="${i === S.card}" data-card="${i}"><b>${c.name}</b><span class="mono">${c.vram} · ${hm(c.hours)}</span></button>`).join("");
  $$("#cardPick button").forEach((b) => b.addEventListener("click", () => { S.card = +b.dataset.card; renderMe(S.me); }));
  const c = me.cards[S.card], enough = c.hours * 60 >= 15;
  const m = me.machine, active = m && ["starting", "booting", "running"].includes(m.status);
  $("#launch").hidden = !!active; $("#mach").hidden = !active;
  $("#startBtn").disabled = !me.machinesOn || !enough || S.busy;
  $("#startHint").innerHTML = !me.machinesOn ? "Machines open at launch" : enough ? `Runs up to <b>${hm(c.hours)}</b> on this card` : "You need 15 minutes of charge on this card";
  if (active) renderMachine(m, me); else if (m && m.status === "ended" && S.lastStatus && S.lastStatus !== "ended") toast(`Machine stopped: ${m.endReason}.`);
  S.lastStatus = m?.status;
  const ready = active && m.template === "workspace" && m.status === "running";
  $("#msg").disabled = !ready; $("#send").disabled = !ready || S.busy;
  $("#msg").placeholder = ready ? "Ask your machine anything…" : active && m.template === "workspace" ? "Your machine is starting…" : "Start your machine to talk to it";
  $("#modelName").textContent = active ? m.model.replace(":", " ").replace("qwen2.5", "Qwen 2.5").toUpperCase().replace("QWEN", "Qwen") : "-";
  $("#ws").classList.toggle("off", !ready);
  const eb = $("#empty b");
  if (eb) eb.textContent = ready ? "Your machine is ready. Ask it anything." : active && m.template === "workspace" ? "Your machine is starting. The model takes a few minutes to load." : "Start your machine to talk to it.";
}

function renderMachine(m, me) {
  $("#machName").textContent = m.cardName;
  $("#machState").textContent = m.status === "running" ? "Running on your card" : "Starting your machine";
  $("#machDot").classList.toggle("wait", m.status !== "running");
  const stage = m.status === "running" ? 4 : m.status === "starting" ? 0 : m.boot === "pulling" ? 2 : m.boot === "ready" ? 3 : 1;
  $$("#boot li").forEach((li, i) => { li.className = i < stage ? "done" : i === stage ? "now" : ""; });
  $('#boot li[data-k="model"]').hidden = m.template !== "workspace";
  $("#mGpu").textContent = m.gpu || "-";
  $("#mId").textContent = m.machineId || "-";
  $("#mUp").textContent = hm((Date.now() - new Date(m.startedAt).getTime()) / 3600e3);
  $("#mLeft").textContent = hm(me.cards[m.card].hours);
  const a = $("#access");
  if (m.jupyter) { a.hidden = false; a.innerHTML = `<span class="mono">Jupyter</span><a href="${esc(m.jupyter.url)}" target="_blank" rel="noopener">${esc(m.jupyter.url)}</a><span class="mono">Password</span><code>${esc(m.jupyter.password)}</code><button class="btn line sm" data-copy="${esc(m.jupyter.password)}">Copy password</button>`; }
  else if (m.ssh) { a.hidden = false; a.innerHTML = `<span class="mono">SSH</span><code>${esc(m.ssh)}</code><button class="btn line sm" data-copy="${esc(m.ssh)}">Copy command</button>`; }
  else a.hidden = true;
}
document.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-copy]"); if (!b) return;
  try { await navigator.clipboard.writeText(b.dataset.copy); toast("Copied."); } catch { toast(b.dataset.copy); }
});

const TPL_INFO = {
  workspace: ["Qwen 2.5 on your card: 14B, 32B or 72B by card size", "Writes and runs Python on the card to check its answers", "Chats and files kept, encrypted under your wallet"],
  jupyter: ["JupyterLab with PyTorch and CUDA ready", "Opens in your browser with a one-time password", "Train, fine-tune, run anything you like"],
  ssh: ["Ubuntu with CUDA and PyTorch, root access", "Paste your public key, connect from your terminal", "Bring your own tools and models"],
};
function tplInfo() { $("#tplInfo").innerHTML = TPL_INFO[S.tpl].map((t) => `<li><i></i>${esc(t)}</li>`).join(""); }
$$(".tpl button").forEach((b) => b.addEventListener("click", () => {
  S.tpl = b.dataset.tpl; $$(".tpl button").forEach((x) => x.setAttribute("aria-checked", x === b));
  $("#sshK").hidden = S.tpl !== "ssh"; tplInfo();
}));
tplInfo();
$("#startBtn").addEventListener("click", async () => {
  S.busy = true; $("#startBtn").disabled = true; $("#startBtn").textContent = "Reserving a card…";
  try { await call("/api/machine/start", { method: "POST", body: { template: S.tpl, card: S.card, publicKey: $("#sshKey").value } }); toast("Card reserved. Your machine is booting."); }
  catch (e) { toast(e.message); }
  finally { S.busy = false; $("#startBtn").textContent = "Start my machine"; await refresh(); }
});
$("#stopBtn").addEventListener("click", async () => {
  if (!confirm("Stop your machine? Unused charge stays yours.")) return;
  try { await call("/api/machine/stop", { method: "POST" }); toast("Machine stopped."); } catch (e) { toast(e.message); }
  await refresh();
});

async function refresh(first = false) {
  if (!session.token) { S.me = null; show(); return; }
  try {
    S.me = await call("/api/me");
    show(); renderMe(S.me);
    if (first) { loadChats(); loadFiles(); }
  } catch (e) { if (e.status === 401) { S.me = null; show(); } else if (first) toast(e.message); }
  clearTimeout(S.poll);
  const m = S.me?.machine, booting = m && ["starting", "booting"].includes(m.status);
  S.poll = setTimeout(refresh, booting ? 4000 : 15000);
}

/* ---------------- chats and files ---------------- */
async function loadChats() {
  const { chats } = await call("/api/chats").catch(() => ({ chats: [] }));
  $("#chatList").innerHTML = chats.length ? chats.map((c) => `<li class="${c.id === S.chatId ? "on" : ""}" data-chat="${c.id}"><span>${esc(c.title)}</span><button type="button" class="x" data-del="${c.id}" aria-label="Delete chat">×</button></li>`).join("") : '<li class="muted">No chats yet</li>';
}
async function loadFiles() {
  const { files } = await call("/api/files").catch(() => ({ files: [] }));
  S.files = files;
  $("#fileList").innerHTML = files.length ? files.map((f) => `<li data-file="${f.id}" title="Attach to your next message"><span>${esc(f.name)}</span><small class="mono">${fmt(f.size / 1024)} KB</small><button type="button" class="x" data-fdel="${f.id}" aria-label="Delete file">×</button></li>`).join("") : '<li class="muted">Drop files in the chat</li>';
}
$("#chatList").addEventListener("click", async (e) => {
  const del = e.target.closest("[data-del]");
  if (del) { e.stopPropagation(); if (!confirm("Delete this chat?")) return; await call(`/api/chats/${del.dataset.del}`, { method: "DELETE" }); if (+del.dataset.del === S.chatId) newChat(); return loadChats(); }
  const li = e.target.closest("[data-chat]"); if (!li) return;
  const c = await call(`/api/chats/${li.dataset.chat}`);
  S.chatId = c.id; $("#chatTitle").textContent = c.title;
  const th = $("#thread"); th.innerHTML = "";
  let ai = null;
  for (const m of c.messages) {
    if (m.role === "user") { ai = null; bubble(m.content); }
    else if (m.role === "tool") { ai = ai || aiMsg(true); addStep(ai, { id: Math.random(), label: "Wrote Python and ran it", state: "done", code: m.code, out: m.content }); }
    else { ai = ai || aiMsg(true); ai.text += m.content; ai.body.innerHTML = md(ai.text); }
  }
  th.scrollTop = th.scrollHeight; loadChats();
});
$("#fileList").addEventListener("click", async (e) => {
  const del = e.target.closest("[data-fdel]");
  if (del) { e.stopPropagation(); await call(`/api/files/${del.dataset.fdel}`, { method: "DELETE" }); return loadFiles(); }
  const li = e.target.closest("[data-file]"); if (!li) return;
  const f = S.files.find((x) => x.id === +li.dataset.file);
  if (f && !S.attached.some((a) => a.id === f.id)) { S.attached.push(f); renderAtt(); }
});
function newChat() {
  S.chatId = null; $("#chatTitle").textContent = "New chat";
  $("#thread").innerHTML = ""; $("#thread").appendChild(emptyEl); loadChats();
}
const emptyEl = $("#empty");
$("#newChat").addEventListener("click", newChat);
$("#ideas").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; $("#msg").value = b.textContent; $("#msg").focus(); grow(); });

async function upload(fileList) {
  for (const f of fileList) {
    if (f.size > 5 * 1024 * 1024) { toast(`${f.name} is over 5 MB.`); continue; }
    try {
      const { file } = await call("/api/files", { method: "POST", body: f, headers: { "X-File-Name": f.name } });
      S.attached.push(file); renderAtt();
    } catch (e) { toast(e.message); }
  }
  loadFiles();
}
$("#fileIn").addEventListener("change", (e) => { upload([...e.target.files]); e.target.value = ""; });
const comp = $("#composer");
comp.addEventListener("dragover", (e) => { e.preventDefault(); comp.classList.add("drag"); });
comp.addEventListener("dragleave", () => comp.classList.remove("drag"));
comp.addEventListener("drop", (e) => { e.preventDefault(); comp.classList.remove("drag"); upload([...e.dataTransfer.files]); });
function renderAtt() {
  $("#attRow").innerHTML = S.attached.map((f) => `<span class="att mono" data-att="${f.id}"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2h5l3 3v9H4z"/><path d="M9 2v3h3"/></svg>${esc(f.name)}<button type="button" aria-label="Remove">×</button></span>`).join("");
}
$("#attRow").addEventListener("click", (e) => { const s = e.target.closest("[data-att]"); if (s && e.target.tagName === "BUTTON") { S.attached = S.attached.filter((a) => a.id !== +s.dataset.att); renderAtt(); } });

/* ---------------- the conversation ---------------- */
const ta = $("#msg");
const grow = () => { ta.style.height = "auto"; ta.style.height = Math.min(180, ta.scrollHeight) + "px"; };
ta.addEventListener("input", grow);
ta.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); comp.requestSubmit(); } });

function bubble(text, files = []) {
  const th = $("#thread"); emptyEl.remove();
  const d = document.createElement("div"); d.className = "ws-msg you in";
  d.innerHTML = files.map((f) => `<div class="att mono"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2h5l3 3v9H4z"/><path d="M9 2v3h3"/></svg>${esc(f.name)}</div>`).join("") + `<p>${esc(text).replace(/\n/g, "<br>")}</p>`;
  th.appendChild(d); th.scrollTop = th.scrollHeight;
}
function aiMsg(done = false) {
  const d = document.createElement("div"); d.className = "ws-msg ai in";
  d.innerHTML = `<div class="ws-who mono"><img src="art/mark.svg" alt="" width="16" height="16">Your machine<span class="shimmer${done ? " done" : ""}">${done ? "" : "Working on your card"}</span></div><ul class="trace"></ul><div class="md"></div>`;
  $("#thread").appendChild(d);
  return { el: d, trace: $(".trace", d), body: $(".md", d), sh: $(".shimmer", d), text: "", steps: {} };
}
function addStep(ai, s) {
  let li = ai.steps[s.id];
  if (!li) { li = document.createElement("li"); li.className = "in"; ai.trace.appendChild(li); ai.steps[s.id] = li; }
  li.className = `in ${s.state === "done" ? "done" : s.state === "err" ? "err" : ""}`;
  li.innerHTML = `<span class="st-ic">${s.state === "run" ? '<i class="spin"></i>' : s.state === "err" ? "!" : '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3.5 8.5 3 3 6-7"/></svg>'}</span><span>${esc(s.label)}</span><small class="mono">${esc(s.detail || "")}</small>` +
    (s.code ? `<details class="run"><summary class="mono">Code${s.out ? " and output" : ""}</summary><pre class="code mono in">${esc(s.code)}</pre>${s.out ? `<pre class="out mono">${esc(s.out)}</pre>` : ""}</details>` : "");
}
// small, safe markdown: code blocks, inline code, bold, lists, tables as monospace blocks
function md(t) {
  const parts = String(t).split(/```/);
  return parts.map((p, i) => {
    if (i % 2) return `<pre class="code mono in">${esc(p.replace(/^[a-z]*\n/, ""))}</pre>`;
    return esc(p).split(/\n{2,}/).map((blk) => {
      if (/^\s*\|.*\|\s*$/m.test(blk) && blk.includes("---")) return `<pre class="tbl mono">${blk}</pre>`;
      if (/^\s*([-*]|\d+\.)\s/.test(blk)) return `<ul>${blk.split(/\n/).map((l) => `<li>${inline(l.replace(/^\s*([-*]|\d+\.)\s/, ""))}</li>`).join("")}</ul>`;
      return blk.trim() ? `<p>${inline(blk).replace(/\n/g, "<br>")}</p>` : "";
    }).join("");
  }).join("");
}
const inline = (s) => s.replace(/`([^`]+)`/g, "<code>$1</code>").replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>");

comp.addEventListener("submit", async (e) => {
  e.preventDefault();
  const text = ta.value.trim();
  if (!text || S.busy) return;
  S.busy = true; $("#send").disabled = true;
  const files = S.attached.slice(); S.attached = []; renderAtt();
  ta.value = ""; grow();
  bubble(text, files);
  const ai = aiMsg();
  const th = $("#thread");
  try {
    const r = await call("/api/chat", { method: "POST", raw: true, body: { chatId: S.chatId, message: text, fileIds: files.map((f) => f.id) } });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "The machine didn't answer.");
    const rd = r.body.getReader(), dec = new TextDecoder(); let buf = "";
    for (;;) {
      const { value, done } = await rd.read(); if (done) break;
      buf += dec.decode(value, { stream: true });
      let i;
      while ((i = buf.indexOf("\n")) >= 0) {
        const line = buf.slice(0, i); buf = buf.slice(i + 1);
        if (!line.trim()) continue;
        const ev = JSON.parse(line);
        if (ev.t === "chat") { S.chatId = ev.id; $("#chatTitle").textContent = ev.title; }
        else if (ev.t === "step") addStep(ai, ev);
        else if (ev.t === "token") { ai.text += ev.v; ai.body.innerHTML = md(ai.text); }
        else if (ev.t === "done") { ai.sh.classList.add("done"); ai.sh.textContent = `Done in ${ev.secs} s`; }
        else if (ev.t === "error") throw new Error(ev.v);
        th.scrollTop = th.scrollHeight;
      }
    }
  } catch (err) {
    ai.sh.classList.add("done"); ai.sh.textContent = "Stopped";
    ai.body.innerHTML += `<p class="err">${esc(err.message)}</p>`;
  } finally {
    S.busy = false; $("#send").disabled = false; loadChats(); refresh();
  }
});

/* ---------------- boot ---------------- */
fetch(API + "/api/stats").then((r) => r.json()).then((s) => {
  if (s.mint) $("#navCa").innerHTML = `<i class="dot"></i>${short(s.mint)}`;
}).catch(() => {});
refresh(true);
