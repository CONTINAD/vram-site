// Pictures in the workspace, made on your own card. The big one leads; the strip under it is everything you made.
import { call } from "./api.js";
import { $, $$, ask, toast } from "./ui.js";

const P = { list: null, at: null, shape: "square", from: null, busy: false, me: null, urls: new Map(), more: false };
const cells = $("#pcCells"); cells.innerHTML = "<i></i>".repeat(48);
const BOX = { square: [1024, 1024], wide: [1216, 832], tall: [832, 1216] };
let hooks = {};
const thumb = (p, size) => { // built piece by piece, never as html: these words and numbers came from a card
  const i = new Image(); i.alt = ""; if (/^[A-Za-z0-9+/]+=*$/.test(p.thumb || "")) i.src = small(p); if (size) { i.width = +p.w || 1; i.height = +p.h || 1; } return i;
};
const small = (p) => `data:image/jpeg;base64,${p.thumb}`;
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };
const ready = () => { const m = P.me?.machine; return !!(m && m.status === "running" && m.template === "workspace"); };

export function renderPics(me) {
  P.me = me; $("#wsTabs").hidden = !me.pictures;
  const on = ready(), m = me.machine, starting = m && ["starting", "booting"].includes(m.status);
  $("#pcGo").disabled = !on || P.busy; $("#pcMsg").disabled = !on;
  $("#pcMsg").placeholder = on ? (P.from ? "What should change?" : "Describe a picture") : starting ? "Your machine is starting…" : "Start your machine to make pictures";
  $("#pcEmptyH").textContent = on ? "Make a picture on your card." : starting ? "Your machine is starting." : "Start your machine to make pictures.";
  $("#pcIdeas").hidden = !on; $("#pcChange").disabled = !on; $("#pcAgain").disabled = !on;
}
export async function openPics() {
  if (P.list) return;
  P.loading = true; stage(); // your own pictures first, the ideas only if there are none
  try { const { pictures } = await call("/api/pictures"); P.list = pictures; P.more = pictures.length === 24; } catch (e) { P.loading = false; stage(); return toast(e.message); }
  P.loading = false;
  if (!P.at && P.list[0]) P.at = P.list[0].id;
  strip(); stage();
}
export function forgetPics() { for (const u of P.urls.values()) URL.revokeObjectURL(u); P.urls.clear(); P.list = null; P.at = null; P.from = null; from(); strip(); stage(); }
/** A file was deleted in the list on the side: it may have been a picture. */
export async function picGone() { if (!P.list) return; P.list = null; P.at = null; P.from = null; from(); await openPics(); }
export async function showPicture(id) {
  await openPics();
  while (P.list && P.more && !P.list.some((p) => p.id === id)) await older();
  if (P.list?.some((p) => p.id === id)) { P.at = id; strip(); stage(); }
}
async function older() {
  try { const { pictures } = await call(`/api/pictures?before=${P.list.at(-1).id}`); P.list.push(...pictures); P.more = pictures.length === 24; } catch (e) { P.more = false; toast(e.message); }
}

function strip() {
  const l = P.list || [];
  $("#pcStrip").hidden = l.length < 2;
  const box = $("#pcStrip"), now = JSON.stringify([l.map((p) => p.id), P.at, P.more]); if (box._now === now) return; box._now = now;
  const had = box.contains(document.activeElement) ? document.activeElement.dataset.pic || "more" : null; // the keyboard stays where it was
  box.replaceChildren(...l.map((p) => {
    const b = el("button", { type: "button", ariaLabel: p.prompt.slice(0, 80) }, thumb(p, true)); b.dataset.pic = p.id; if (p.id === P.at) b.setAttribute("aria-current", "true"); return el("li", {}, b);
  }), ...(P.more ? [el("li", {}, (() => { const b = el("button", { type: "button", className: "btn line sm", textContent: "Older" }); b.dataset.more = "1"; return b; })())] : []));
  if (had) box.querySelector(had === "more" ? "[data-more]" : `[data-pic="${CSS.escape(had)}"]`)?.focus({ preventScroll: true });
}
async function file(p) {
  if (!P.urls.has(p.id)) {
    const r = await call(`/api/files/${p.id}`, { raw: true });
    if (!r.ok) throw new Error("That picture didn't load. Try again.");
    P.urls.set(p.id, URL.createObjectURL(new Blob([await r.arrayBuffer()], { type: "image/png" })));
  }
  return P.urls.get(p.id);
}
async function stage() {
  const p = (P.list || []).find((x) => x.id === P.at);
  $("#pcStrip").classList.toggle("busy", P.busy); $("#pcWork").hidden = cells.hidden = !P.busy; $("#pcNow").hidden = $("#pcImg").hidden = P.busy || !p; $("#pcEmpty").hidden = P.busy || P.loading || !!p;
  $("#pcInfo").hidden = !P.busy && !p;
  const [w, h] = P.busy ? BOX[P.shape] : p ? [p.w, p.h] : [1, 1]; $("#pcStage").classList.toggle("tall", h > w); $("#pcStage").style.cssText = `--r:${(+w / +h || 1).toFixed(4)};--w:${+w || 1}`; // the picture, and the cells that turn into it, take the same place
  if (!p || P.busy) return;
  const im = $("#pcImg"); im.alt = p.prompt; im.src = P.urls.get(p.id) || (p.thumb ? small(p) : "");
  $("#pcWords").textContent = p.prompt;
  if (!P.urls.has(p.id)) { try { const u = await file(p); if (P.at === p.id) im.src = u; } catch (e) { toast(e.message); } }
}
function from() {
  const p = P.from;
  $("#pcFrom").replaceChildren(...(p ? [el("span", { className: "att pc-att" }, thumb(p), "Changing this one", el("button", { type: "button", ariaLabel: "Start from nothing instead", textContent: "×" }))] : []));
  if (P.me) renderPics(P.me);
}
const shape = (s) => { P.shape = s; $$("#pcShape button").forEach((b) => { const on = b.dataset.shape === s; b.setAttribute("aria-checked", on); b.tabIndex = on ? 0 : -1; }); };
const grow = () => { const t = $("#pcMsg"); t.style.height = "auto"; t.style.height = Math.min(140, t.scrollHeight) + "px"; };

// what the card is doing, in words and in cells: the cells fill with real numbers only (gigabytes down, steps done)
function work(ev) {
  const fill = (k, next = 0) => $$("i", cells).forEach((c, i) => { c.classList.toggle("on", i < Math.round(k * 48)); c.classList.toggle("next", i < Math.round(next * 48)); }); // next: the step it is on now
  const say = (a, b = "") => { $("#pcStep").textContent = a; $("#pcSub").textContent = b || P.making || ""; };
  cells.classList.toggle("idle", !["downloading", "making"].includes(ev.s));
  if (ev.s === "installing") { fill(0); say("Setting up pictures on your card", "Only the first picture on a fresh card needs this. It takes a few minutes and spends charge like everything else."); }
  else if (ev.s === "downloading") { fill(ev.gb / ev.of); say(`Downloading the picture model, ${ev.gb} of ${ev.of}\u00a0GB`, "Only the first picture on a fresh card needs this."); }
  else if (ev.s === "swapping") { fill(0); say("Making room on the card", "The chat model steps aside and comes back with your next message."); }
  else if (ev.s === "loading") { fill(0); say("Loading the picture model"); }
  else if (ev.s === "waiting") { fill(0); say("Waiting for the chat to finish its answer"); }
  else if (ev.s === "making") { fill(ev.step / ev.of, Math.min(1, (ev.step + 1) / ev.of)); say(ev.step < ev.of ? `Making it, step ${ev.step + 1} of ${ev.of}` : "Finishing it"); }
  else { fill(0); say("Asking your card"); }
}
async function make(prompt) {
  P.busy = true; P.making = prompt; work({}); stage(); renderPics(P.me);
  const start = P.from, note = (t) => { $("#pcMsg").value = prompt; grow(); toast(t); };
  try {
    const r = await call("/api/pictures", { method: "POST", raw: true, body: { prompt, size: P.shape, from: start?.id } });
    if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "Your card didn't answer.");
    const rd = r.body.getReader(), dec = new TextDecoder(); let buf = "", over = false;
    for (;;) {
      const { value, done } = await rd.read(); if (done) break;
      buf += dec.decode(value, { stream: true }); let i;
      while ((i = buf.indexOf("\n")) >= 0) {
        const l = buf.slice(0, i); buf = buf.slice(i + 1); if (!l.trim()) continue;
        const ev = JSON.parse(l);
        if (ev.t === "stage") work(ev);
        else if (ev.t === "done") { over = true; (P.list ||= []).unshift(ev.picture); P.at = ev.picture.id; P.from = null; }
        else if (ev.t === "refused") { over = true; note(ev.v); }
        else if (ev.t === "error") throw new Error(ev.v);
      }
    }
    if (!over) throw new Error("The connection dropped. If the picture gets done, it shows up here.");
  } catch (e) { note(/fetch|network/i.test(e.message) ? "The connection dropped. If the picture gets done, it shows up here." : e.message); P.list = null; }
  finally { P.busy = false; from(); if (!P.list) await openPics(); strip(); stage(); hooks.files(); hooks.refresh(); }
}

export function bootPics(h) {
  hooks = h;
  $("#pcMsg").addEventListener("input", grow);
  $("#pcMsg").addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); $("#pcForm").requestSubmit(); } });
  $("#pcForm").addEventListener("submit", (e) => { e.preventDefault(); const t = $("#pcMsg").value.trim(); if (!t || P.busy || !ready()) return; $("#pcMsg").value = ""; grow(); make(t); });
  $("#pcShape").addEventListener("click", (e) => { const b = e.target.closest("[data-shape]"); if (b) shape(b.dataset.shape); });
  $("#pcIdeas").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) { $("#pcMsg").value = b.textContent; grow(); $("#pcMsg").focus(); } });
  $("#pcStrip").addEventListener("click", async (e) => {
    if (e.target.closest("[data-more]")) { await older(); return strip(); }
    const b = e.target.closest("[data-pic]"); if (b && !P.busy) { P.at = +b.dataset.pic; strip(); stage(); }
  });
  $("#pcFrom").addEventListener("click", (e) => { if (e.target.closest("button")) { P.from = null; from(); $("#pcMsg").focus(); } });
  const cur = () => P.list?.find((x) => x.id === P.at);
  $("#pcSave").addEventListener("click", async () => { const p = cur(); if (!p) return; try { const a = document.createElement("a"); a.href = await file(p); a.download = p.name; a.click(); } catch (e) { toast(e.message); } });
  $("#pcAgain").addEventListener("click", () => { const p = cur(); if (!p) return; P.from = null; from(); shape(p.shape); $("#pcMsg").value = p.prompt; grow(); $("#pcMsg").focus(); });
  $("#pcChange").addEventListener("click", () => { const p = cur(); if (!p) return; P.from = p; shape(p.shape); from(); $("#pcMsg").value = ""; grow(); $("#pcMsg").focus(); });
  $("#pcDel").addEventListener("click", async () => {
    const p = cur(); if (!p || !(await ask({ title: "Delete this picture?", text: "It can't be brought back.", yes: "Delete picture" }))) return;
    try { await call(`/api/files/${p.id}`, { method: "DELETE" }); const i = P.list.indexOf(p); P.list.splice(i, 1); P.at = (P.list[i] || P.list[i - 1])?.id || null; if (P.from?.id === p.id) { P.from = null; from(); } strip(); stage(); hooks.files(); } catch (e) { toast(e.message); }
  });
}
