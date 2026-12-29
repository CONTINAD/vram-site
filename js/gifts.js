// Give charge to a friend: make a link, see your links, take one back. And the other side: open a link somebody sent you.
import { call } from "./api.js";
import { chips as cells } from "./card.js";
import { $, $$, hm, ago, ask, paint, toast, esc, day } from "./ui.js";

const G = { me: null, d: null, code: sessionStorage.getItem("vram.gift") || "", in: null };
let hooks = {};
const time = (s) => { const m = Math.round(s / 60), h = Math.floor(m / 60); return [h && `${h} h`, (m % 60 || !h) && `${m % 60} min`].filter(Boolean).join(" "); };
// The link goes through a small page that only knows the amount, so a chat app can show "1 h 30 min on a real GPU".
// The code sits behind the #, which never leaves the browser. Pages are made by tools/gift-cards.mjs.
export const hasPage = (min) => (min % 15 === 0 && min >= 15 && min <= 480) || (min % 60 === 0 && min <= 1440);
const url = (g) => { const min = Math.round(g.seconds / 60); return new URL(`gift/${hasPage(min) ? min : "charge"}.html#${g.code}`, location.href).href; };
/** The link again, to open it in a wallet app's own browser. */
export const giftUrl = () => (G.code && G.in?.state === "open" ? url({ seconds: G.in.seconds, code: G.code }) : "");

// the charge as cells on the card
const chips = (sec) => { $("#gfU").textContent = cells($("#gfChips"), sec); };

/** A link was opened: keep the code for after the sign-in, and take it out of the address bar. */
export async function openGift(code) {
  G.code = code; sessionStorage.setItem("vram.gift", code);
  await lookGift();
}
export async function lookGift() {
  if (!G.code) return;
  incoming(); // the screen is up while we ask, so nobody sees the sign-in page flash by
  try { G.in = await call("/api/gift/look", { method: "POST", body: { code: G.code } }); } catch { G.in = { state: "offline" }; clearTimeout(G.t); G.t = setTimeout(lookGift, 6000); }
  const open = G.in.state === "open";
  $("#gateGift").hidden = G.in.state === "offline";
  $("#gateGift").textContent = open ? `Somebody gave you ${time(G.in.seconds)} on a 24 GB card. Sign in to take it.` : G.in.state === "taken" ? "That charge link was already used." : "That charge link doesn't work anymore.";
  incoming();
}
export const hasGift = () => !!G.code;
const drop = () => { clearTimeout(G.t); G.code = ""; G.in = null; G.ways = false; sessionStorage.removeItem("vram.gift"); $("#gateGift").hidden = true; incoming(); };

const HEAD = { open: "Somebody gave you your own AI.", taken: "Somebody already took this one.", offline: "Can't open it right now.", wait: "Opening your charge." };
function incoming() {
  const g = G.in || { state: "wait" }, on = !!G.code, inn = hooks.inn?.(), open = g.state === "open", off = g.state === "offline";
  $("#gvIn").hidden = !on; $("#gvOut").hidden = on; $("#vGive").toggleAttribute("data-in", on);
  if (on) {
    $("#giH").textContent = HEAD[g.state] || "This link doesn't work anymore.";
    $("#giP").textContent = open ? `Chat with it, hand it files, let it write code and run it. It has a real graphics card to itself while your time lasts. ${inn ? "" : "You don't need to hold anything. "}Use it before ${day(g.expires)}.` : off ? "The link is fine. Trying again in a few seconds." : g.state === "wait" ? "" : "Each link works once, and the person who made it can take it back.";
    $("#giTake").hidden = !open; $("#giN").hidden = !open; $("#giN").textContent = open ? time(g.seconds) : "";
    $("#giTake").textContent = inn ? "Take it" : "Connect wallet and take it"; $("#giNote").hidden = inn || !open;
    $("#giNo").hidden = open && !inn || off || g.state === "wait"; $("#giNo").textContent = open ? "Not now" : inn ? "Back to your machine" : "What is VRAM?";
    $("#gfT").textContent = "Your time on it";
    if (open) chips(g.seconds);
  } else { $("#gfT").textContent = "Charge on the card"; if (G.d) amount(); }
  $("#gvFig").classList.toggle("bare", on && !open);
  hooks.view?.();
}
/** A stranger with a gift link sees the gift, not the sign-in page, until they ask for the other ways to sign in. */
export const strangerGift = () => !!G.code && !G.ways;
export const giftTitle = () => (G.in?.state === "open" ? `${time(G.in.seconds)} on a real GPU` : "Charge for a real GPU");
/** Signed in or out: the buttons on the gift screen say something else. */
export const giftAgain = () => { if (G.code) incoming(); };

export async function openGive() { await load(); if (G.code && !G.in) lookGift(); }
async function load() { try { G.d = await call("/api/gifts"); render(); } catch (e) { toast(e.message); } }
export function renderGive(me) { G.me = me; }
export function forgetGive() { G.d = null; $("#gvNew").hidden = true; $("#gvList").innerHTML = ""; $("#gvList")._html = null; }

const STATE = { open: (g) => `Open until ${day(g.until)}`, taken: (g) => `Taken ${ago(g.doneAt)}`, back: () => "Taken back", expired: () => "Nobody took it, so it went back" };
function render() {
  const d = G.d, r = $("#gvAmt"), most = Math.floor(d.canGive / 900) * 15, least = d.min || 15, can = most >= least; r.min = least;
  $("#gvForm").classList.toggle("none", !can);
  r.disabled = !can; $("#gvMake").disabled = !can; r.max = Math.max(least * 2, most); if (+r.value > most) r.value = Math.max(least, most);
  $("#gvNone").hidden = can;
  $("#gvNone").textContent = !G.me?.live ? "Charge starts when the coin is live. You can give some of it away from then on." : G.me?.machine && ["starting", "booting", "running"].includes(G.me.machine.status) && G.me.chargeSeconds - d.bought >= least * 60 ? "Your card needs the charge you have left. Stop it, or wait for more." : d.bought > 900 ? "You only have hours you bought. Those stay with your wallet." : `You need at least ${least} minutes of charge to give some away.`;
  amount();
  $("#gvH2").hidden = !d.gifts.some((g) => g.state !== "back"); $$("#gvQ button").forEach((b) => (b.hidden = !can || +b.dataset.m > most));
  paint($("#gvList"), d.gifts.filter((g) => g.state !== "back").map((g) => `<li><div class="kl-t"><b>${time(g.seconds)}</b><small>${esc(STATE[g.state](g))}</small></div>${g.state === "open" ? `${g.code ? `<button type="button" class="btn line sm" data-copy="${esc(url(g))}" aria-label="Copy link for ${time(g.seconds)}">Copy link</button>` : ""}<button type="button" class="btn line sm" data-back="${g.id}" aria-label="Take back ${time(g.seconds)}">Take back</button>` : ""}</li>`).join(""));
}
function amount() {
  const r = $("#gvAmt"), m = +r.value; $("#gvBig").textContent = time(m * 60);
  r.style.setProperty("--p", `${((m - r.min) / Math.max(1, r.max - r.min)) * 100}%`); r.setAttribute("aria-valuetext", time(m * 60));
  $$("#gvQ button").forEach((b) => b.setAttribute("aria-pressed", +b.dataset.m === m));
  if (!G.code) chips(m * 60);
  $("#gvLeft").textContent = G.d && !$("#gvAmt").disabled ? `You can give up to ${time(Math.floor(G.d.canGive / 900) * 900)}` : "";
}

export function bootGive(h) {
  hooks = h;
  $("#gvAmt").addEventListener("input", amount);
  $("#gvQ").addEventListener("click", (e) => { const b = e.target.closest("[data-m]"); if (b) { $("#gvAmt").value = b.dataset.m; amount(); } });
  $("#gvForm").addEventListener("submit", async (e) => {
    e.preventDefault(); const b = $("#gvMake"); b.disabled = true;
    try {
      const { gift } = await call("/api/gifts", { method: "POST", body: { minutes: +$("#gvAmt").value } }), u = url(gift);
      $("#gvNew").hidden = false; $("#gvForm").hidden = true; $("#gvNewH").textContent = `${time(gift.seconds)}, ready to send.`; $("#gvUrl").textContent = u; $("#gvNewCopy").dataset.copy = u; $("#gvShare").hidden = !navigator.share; $("#gvNewCopy").focus();
      hooks.refresh();
    } catch (x) { toast(x.message); }
    await load(); 
  });
  $("#gvShare").addEventListener("click", () => navigator.share({ title: `${$("#gvNewH").textContent.split(",")[0]} on a real GPU`, url: $("#gvUrl").textContent }).catch(() => {}));
  $("#gvAgain").addEventListener("click", () => { $("#gvNew").hidden = true; $("#gvForm").hidden = false; $("#gvAmt").focus(); });
  $("#gvList").addEventListener("click", async (e) => {
    const b = e.target.closest("[data-back]"); if (!b || !(await ask({ title: "Take this back?", text: "The link stops working and the charge is yours again.", yes: "Take it back" }))) return;
    try { await call(`/api/gifts/${b.dataset.back}`, { method: "DELETE" }); $("#gvNew").hidden = true; $("#gvForm").hidden = false; toast("Taken back. The link is dead."); } catch (x) { toast(x.message); }
    await load(); hooks.refresh();
  });
  $("#giTake").addEventListener("click", async () => {
    const b = $("#giTake"); b.disabled = true;
    try {
      if (!hooks.inn()) { await hooks.signIn(b); if (!hooks.inn()) return; } const { seconds } = await call("/api/gift/claim", { method: "POST", body: { code: G.code } }); drop(); toast(`${time(seconds)} added to your charge.`); await hooks.refresh(); location.hash = "#machine"; }
    catch (x) { toast(x.message); await lookGift(); } finally { b.disabled = false; }
  });
  $("#giNo").addEventListener("click", () => { const inn = hooks.inn(); drop(); if (inn) location.hash = "#machine"; else location.href = "./"; });
  $("#giWays").addEventListener("click", () => { G.ways = true; hooks.view(); scrollTo(0, 0); $("#gateH").focus({ preventScroll: true }); });
}
