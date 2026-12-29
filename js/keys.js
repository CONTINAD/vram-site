// "Use it anywhere": keys for your own card, and examples that really run.
import { call, API, session } from "./api.js";
import { $, $$, esc, ago, ask, paint, toast, fmt } from "./ui.js";
import { examples } from "./examples.js";

const url = () => (API || location.origin) + "/v1";
const K = { keys: null, max: 5, idleMin: 20, fresh: null, tab: "python", me: null, testing: null };
let refreshApp = () => {};

export async function openKeys() {
  $("#anUrl").textContent = url(); $("#anUrlCopy").dataset.copy = url();
  try { Object.assign(K, await call("/api/keys")); } catch (e) { if (e.status !== 401) toast(e.message); }
  render();
}
export const forgetKeys = () => { K.testing?.abort(); K.keys = null; K.fresh = null; $("#exOut").hidden = true; };

export function renderKeys(me) { K.me = me; render(); }
function render() {
  const me = K.me; if (!me || me.guest) return;
  const m = me.machine, on = m && ["starting", "booting", "running"].includes(m.status), ai = on && m.template === "workspace";
  const model = ai ? (me.cards.flatMap((c) => c.models).find((x) => x.id === m.model)?.name || m.model) : "";
  $("#anNow").dataset.on = ai && m.status === "running" ? "1" : "";
  $("#anNowT").textContent = !me.machinesOn ? `${me.live ? "No card can start right now." : "Cards open at launch."} You can make your key now.` : ai && m.status === "running" ? `${model} is on your card and ready.` : ai ? "Your card is starting." : on ? "Your card is running without an AI on it." : "Your card is off.";
  if (!K.keys) return;
  const full = K.keys.length >= K.max;
  $("#keyMake").disabled = full; $("#keyName").disabled = full;
  $("#keyFull").hidden = !full; $("#keyFull").textContent = `${K.max} keys is the most. Delete one to make another.`;
  $("#keyAutoNote").textContent = `A call starts your card when it's off${me.cards?.[0]?.leastMin ? `, and a start costs at least ${me.cards[0].leastMin} minutes` : ""}. It stops again after ${K.idleMin} quiet minutes.`;
  $("#keyNew").hidden = !K.fresh; $("#keyForm").hidden = !!K.fresh;
  if (K.fresh) { $("#keyVal").textContent = K.fresh.key; $("#keyCopy").dataset.copy = K.fresh.key; }
  $("#keysH").hidden = !K.keys.length;
  paint($("#keyList"), K.keys.map((k) => `<li>
    <div class="kl-t"><b>${esc(k.name)}</b><code>vram_…${esc(k.hint)}</code><small>${k.lastUsed ? `Used ${ago(k.lastUsed)}` : "Not used yet"}</small></div>
    <label class="sw"><input type="checkbox" role="switch" data-auto="${k.id}" ${k.autostart ? "checked" : ""}><i aria-hidden="true"></i><span>Starts my card</span><span class="sr">with the key ${esc(k.name)}</span></label>
    <button type="button" class="btn line sm" data-kdel="${k.id}" aria-label="Delete ${esc(k.name)}">Delete</button></li>`).join(""));
  const f = K.fresh?.key;
  $("#anKey").hidden = $("#anKeyCopy").hidden = !f; $("#anMake").hidden = !!f;
  if (f) { $("#anKey").textContent = `${f.slice(0, 9)}…${f.slice(-4)}`; $("#anKeyCopy").dataset.copy = f; } else $("#anMake").textContent = K.keys.length ? "The key you saved, or a new one" : "Make a key first";
  code();
}
function code() {
  const ex = examples({ url: url(), key: K.fresh?.key || "YOUR_KEY" }), cur = K.tab === "cursor";
  $$("#exTabs button").forEach((b) => { const s = b.dataset.ex === K.tab; b.setAttribute("aria-selected", s); b.tabIndex = s ? 0 : -1; });
  $("#exCode").hidden = cur; $("#exCursor").hidden = !cur; $("#exCopy").hidden = cur;
  if (!cur) { $("#exCode").textContent = ex[K.tab]; $("#exCopy").dataset.copy = ex[K.tab]; }
  $("#curUrl").textContent = url();
  const ctx = K.me?.cards?.[Math.max(0, K.me.tier)]?.ctx || 16384;
  $("#curCtx").textContent = ctx < 32000
    ? `Cursor sends about 25,000 tokens of its own with every question. The 24 GB card holds ${fmt(ctx)}, so Cursor needs the 48 GB card or bigger. Scripts and chat apps are fine on any card.`
    : `Cursor sends about 25,000 tokens of its own with every question. Use the 48 GB card or bigger for it: the 24 GB card holds 16,384.`;
}

export function bootKeys({ refresh }) {
  refreshApp = refresh;
  $("#keyForm").addEventListener("submit", async (e) => {
    e.preventDefault(); const b = $("#keyMake"); b.disabled = true;
    try {
      const { key } = await call("/api/keys", { method: "POST", body: { name: $("#keyName").value, autostart: $("#keyAuto").checked } });
      K.fresh = key; const { key: _, ...row } = key; K.keys.unshift(row); $("#keyName").value = ""; $("#keyAuto").checked = false;
      render(); $("#keyCopy").focus();
    } catch (x) { toast(x.message); b.disabled = false; }
  });
  $("#anMake").addEventListener("click", () => { $("#keyForm").scrollIntoView({ block: "center", behavior: "smooth" }); $("#keyName").focus({ preventScroll: true }); });
  $("#keyDone").addEventListener("click", () => { K.testing?.abort(); $("#exOut").hidden = true; K.fresh = null; render(); $("#keyName").focus({ preventScroll: true }); });
  $("#keyList").addEventListener("change", async (e) => {
    const id = +e.target.dataset.auto, k = K.keys.find((x) => x.id === id); if (!k) return;
    k.autostart = e.target.checked;
    try { await call(`/api/keys/${id}`, { method: "POST", body: { autostart: k.autostart } }); } catch (x) { k.autostart = !k.autostart; $("#keyList")._html = ""; render(); toast(x.message); }
  });
  $("#keyList").addEventListener("click", async (e) => {
    const b = e.target.closest("[data-kdel]"); if (!b) return;
    const k = K.keys.find((x) => x.id === +b.dataset.kdel);
    if (!(await ask({ title: `Delete ${k.name}?`, text: "Anything using it stops working right away.", yes: "Delete key" }))) return;
    try { await call(`/api/keys/${k.id}`, { method: "DELETE" }); K.keys = K.keys.filter((x) => x !== k); if (K.fresh?.id === k.id) K.fresh = null; render(); } catch (x) { toast(x.message); }
  });
  $("#exTabs").addEventListener("click", (e) => { const b = e.target.closest("[data-ex]"); if (b) { K.tab = b.dataset.ex; code(); } });
  $("#exTest").addEventListener("click", test);
}

// what the engine tells an app out there, said for somebody who is on this page
const HERE = { card_off: "Your card is off. Start it under Your machine, then try again.", card_stopped: "You stopped your card a moment ago. Start it under Your machine, then try again.", card_starting: "Your card is starting. Try again when it's ready." };
// a real call with the real key, the way any other app would make it: no session, only the key
async function test() {
  if (K.testing) return K.testing.abort();
  const ac = (K.testing = new AbortController()), out = $("#exOut"), say = $("#exSay"), b = $("#exTest"), t0 = performance.now();
  out.hidden = false; say.className = ""; say.textContent = ""; $("#exMs").textContent = "Calling your card"; b.textContent = "Stop";
  try {
    const r = await fetch(url() + "/chat/completions", { method: "POST", signal: ac.signal, headers: { Authorization: `Bearer ${K.fresh.key}`, "Content-Type": "application/json" }, body: JSON.stringify({ model: "vram", stream: true, max_tokens: 600, messages: [{ role: "user", content: "Say hello in one short sentence." }] }) });
    if (!r.ok) { const e = (await r.json().catch(() => null))?.error || {}; throw Object.assign(new Error(HERE[e.code] || e.message || `Error ${r.status}`), { calm: e.code in HERE }); }
    const rd = r.body.getReader(), dec = new TextDecoder(); let buf = "", first = 0;
    for (;;) {
      const { value, done } = await rd.read(); if (done) break;
      buf += dec.decode(value, { stream: true }); let i;
      while ((i = buf.indexOf("\n")) >= 0) {
        const l = buf.slice(0, i).trim(); buf = buf.slice(i + 1);
        if (!l.startsWith("data: {")) continue;
        const d = JSON.parse(l.slice(6)); if (d.error) throw new Error(d.error.message);
        const dl = d.choices?.[0]?.delta, v = dl?.content; if (!v && dl?.reasoning) $("#exMs").textContent = "It's thinking"; if (v) { first ||= performance.now() - t0; say.textContent += v; }
      }
    }
    $("#exMs").textContent = first ? `It answered. First word after ${(first / 1000).toFixed(1)} s` : "It answered with no text.";
  } catch (e) {
    if (ac.signal.aborted) $("#exMs").textContent = "Stopped"; else { $("#exMs").textContent = "No answer yet"; say.className = e.calm ? "calm" : "err"; say.textContent = e.message; }
  } finally { K.testing = null; b.textContent = "Try the key"; if (session.token) { refreshApp(); call("/api/keys").then((r) => { K.keys = r.keys; render(); }).catch(() => {}); } }
}
