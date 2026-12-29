// $VRAM app: sign in, see your charge, start your machine, talk to your own AI.
import { call, session, b58, provider, API } from "./api.js";
import { canPay, payQuote } from "./pay.js";
import { num } from "./num.js";

import { $, $$, reduce, fmt, big, hm, esc, short, ago, toast, hush, ask, paint, day } from "./ui.js";
import { bootKeys, openKeys, renderKeys, forgetKeys } from "./keys.js";
import { bootPics, openPics, renderPics, forgetPics, showPicture, picGone } from "./pics.js";
import { setCard, chips, boot, bootNow, wake } from "./card.js";
import { bootGive, openGive, openGift, lookGift, hasGift, renderGive, forgetGive, strangerGift, giftTitle, giftAgain, giftUrl } from "./gifts.js";
import { md, youHtml, stepHtml } from "./md.js";

// the same compact form as big(), as a rolling number
const fixed = (d) => ({ minimumFractionDigits: d, maximumFractionDigits: d });
const bigNum = (el, n) => n >= 1e9 ? num(el, +(n / 1e9).toFixed(2), fixed(2), { suffix: "B" })
  : n >= 1e6 ? num(el, +(n / 1e6).toFixed(n >= 1e8 ? 0 : 1), fixed(n >= 1e8 ? 0 : 1), { suffix: "M" })
  : num(el, Math.round(n), { maximumFractionDigits: 0 });

const S = { me: null, tpl: "workspace", card: null, model: null, chatId: null, files: [], attached: [], busy: false, poll: 0, pending: null, proof: null, buyCard: 0, buyH: 3, solUsd: 0, quote: null };
const usable = (c, i) => c.unlocked || i === 0; // the 24 GB card runs on bought time for anyone

/* ---------------- gate: a little memory map that charges while you look ---------------- */
(() => {
  const cv = $("#gateMap"), ctx = cv.getContext("2d");
  const COLS = 18, ROWS = 11, N = COLS * ROWS;
  const shade = Array.from({ length: N }, (_, i) => ["#D2D0C7", "#C3C1B7", "#DCDAD2", "#CAC8BE"][Math.floor(Math.abs(Math.sin(i * 7.13)) * 4)]);
  // it fills once to just past half and stops: a settled screen doesn't loop, and a frame is drawn only when a cell changes
  const END = Math.floor(N * .55);
  let W = 0, H = 0, dpr = 1, t0 = performance.now(), drawn = -1, raf = 0;
  const size = () => { dpr = Math.min(2, devicePixelRatio || 1); const b = cv.getBoundingClientRect(); W = b.width; H = b.height; cv.width = W * dpr; cv.height = H * dpr; drawn = -1; if (!raf) raf = requestAnimationFrame(draw); };
  function draw(now) {
    raf = 0;
    const mine = reduce ? END : Math.min(END, Math.floor((now - t0) / 260));
    if (!$("#gate").hidden && mine !== drawn) {
      drawn = mine;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
      const cw = W / COLS, ch = H / ROWS, g = cw * .16, r = cw * .2;
      for (let i = 0; i < N; i++) {
        const y = Math.floor(i / COLS), x = y % 2 ? COLS - 1 - (i % COLS) : i % COLS;
        ctx.fillStyle = i < mine ? "#A9D4FF" : shade[i];
        ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x * cw + g / 2, y * ch + g / 2, cw - g, ch - g, r) : ctx.rect(x * cw + g / 2, y * ch + g / 2, cw - g, ch - g); ctx.fill();
        if (i < mine && cw > 14) { ctx.fillStyle = "rgba(243,242,238,.9)"; const d = cw * .09; ctx.beginPath(); ctx.arc(x * cw + cw / 2, y * ch + ch / 2, d, 0, 7); ctx.fill(); }
      }
    }
    if (mine < END) raf = requestAnimationFrame(draw);
  }
  new ResizeObserver(size).observe(cv); size();
})();

/* ---------------- sign in ---------------- */
async function signIn(b) {
  const p = provider();
  if (!p) {
    if (!matchMedia("(pointer: coarse)").matches) return toast(P.on ? "No Solana wallet found here. Use " + P.say + " instead." : "No Solana wallet found. Install Phantom, Solflare or Backpack.");
    // phone browsers have no wallet in them: Phantom opens this page in its own browser, where there is one
    if (await ask({ title: "Open this in Phantom?", text: "This browser has no wallet in it. The Phantom app can open the page and sign you in there.", yes: "Open Phantom" })) location.href = `https://phantom.app/ul/browse/${encodeURIComponent(giftUrl() || location.href)}?ref=${encodeURIComponent(location.origin)}`;
    return;
  }
  const btn = b?.id === "giTake" ? b : $("#signIn"), was = btn.textContent; btn.disabled = true; btn.textContent = "Check your wallet…";
  try {
    const r = await p.connect();
    const wallet = (r?.publicKey || p.publicKey).toString();
    const { nonce, message } = await call("/api/auth/nonce", { method: "POST", body: { wallet } });
    const signed = await p.signMessage(new TextEncoder().encode(message), "utf8");
    const sig = signed?.signature || signed;
    const out = await call("/api/auth/verify", { method: "POST", body: { wallet, nonce, signature: b58(new Uint8Array(sig)) } });
    enter(out.token, "wallet");
    await refresh(true); price();
  } catch (e) {
    toast(e?.message?.includes("User rejected") ? "Cancelled in the wallet." : (e.message || "Sign-in failed."));
  } finally { btn.disabled = false; btn.textContent = was; if (btn !== b) giftAgain(); }
}
$("#signIn").addEventListener("click", () => signIn());
$("#walletBtn").addEventListener("click", () => { if (!S.me) return !provider() && P.on ? mailIn() : signIn(); location.hash = "#machine"; $("#foot").scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" }); });

// email or Google (Privy). Off until the engine has its two names, and then the page says which are missing.
// The engine also says which of the two are switched on at Privy: only those are offered, and it's asked again now and then.
const P = { on: false, appId: null, kit: null, ways: null, say: "email", at: 0, t: 0 };
function offer(list, say) {
  P.ways = list; P.say = list.map((w) => (w === "google" ? "Google" : w)).join(" or ") || "email";
  const b = $("#mailIn"), note = $("#mailNote"); b.hidden = note.hidden = !list.length; b.style.color = note.style.visibility = ""; // blank until the words are sure, so they never change under your eyes
  if (!P.busy) b.textContent = `Continue with ${P.say}`;
  note.textContent = say || `No wallet? ${P.say[0].toUpperCase() + P.say.slice(1)} gives you one.`;
}
const via = () => localStorage.getItem("vram.via") || "";
const enter = (token, how) => { session.set(token); localStorage.setItem("vram.via", how); };
const NAMES = { PRIVY_APP_ID: "app id", PRIVY_APP_SECRET: "secret" };
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
const back = /[?&]privy_oauth_/.test(location.search); // on the way back from Google
async function ways(n = 0) {
  let next = 120e3;
  try {
    const { privy } = await call("/api/auth/ways"), on = privy.ways || { email: true }; // an engine from before this says nothing: email only
    const list = privy.on ? ["email", "google"].filter((w) => on[w]) : ["email"];
    P.on = privy.on && !!list.length; P.appId = privy.appId;
    offer(list, !privy.on && `Email sign-in opens once Privy's ${privy.waiting.map((x) => NAMES[x] || x).join(" and ")} ${privy.waiting.length > 1 ? "are" : "is"} added.`);
    if (privy.on) localStorage.setItem("vram.ways", list.join()); else localStorage.removeItem("vram.ways");
  } catch (e) {
    if (!P.on) offer(P.ways || ["email"], e.status ? "Email sign-in isn't open yet." : "Can't reach the engine to check email sign-in. Trying again.");
    if (!e.status || e.status >= 500) next = Math.min(30000, 4000 * (n + 1));
  }
  P.at = Date.now(); clearTimeout(P.t); P.t = setTimeout(waysAgain, next, next < 120e3 ? n + 1 : 0);
  $("#mailIn").disabled = !P.on || !!P.busy;
  // the button that works for this visitor leads: no wallet in this browser, and email does
  const mail = P.on && !provider();
  for (const [id, lead] of [["#mailIn", mail], ["#signIn", !mail]]) { $(id).classList.toggle("ink", lead); $(id).classList.toggle("line", !lead); }
}
// somebody who is signed in, is signing in or looks at another tab doesn't need it now
function waysAgain(n = 0) { if (S.me || P.busy || document.hidden) { clearTimeout(P.t); P.t = setTimeout(waysAgain, 30e3, n); } else ways(n); }
document.addEventListener("visibilitychange", () => { if (!document.hidden && Date.now() - P.at > 120e3) waysAgain(); });
async function kit() {
  if (!P.appId) throw new Error("Email sign-in isn't on yet.");
  P.kit ??= import("../vendor/privy/privy.js").then((m) => m.mount(P.appId, P.ways)).catch(() => { P.kit = null; throw new Error("Sign-in couldn't load. Try again, or connect a wallet."); });
  return P.kit;
}
async function mailIn(resume = false) {
  const btn = $("#mailIn"); if (P.busy) return;
  P.busy = true; btn.disabled = true; btn.textContent = resume ? "Finishing sign-in…" : "Opening sign-in…";
  try {
    const k = await kit();
    const token = await k.signIn({ resume, ways: P.ways });
    btn.textContent = "Getting your wallet ready…";
    let out = null;
    for (let i = 0; i < 8 && !out?.token; i++) {
      if (i) await wait(2500);
      if (i === 4) await k.createWallet().catch(() => {}); // it makes one by itself; this is for when it didn't
      out = await call("/api/auth/privy", { method: "POST", body: { token } });
    }
    if (!out.token) throw new Error("Your wallet isn't ready yet. Try again in a minute.");
    enter(out.token, "privy");
    await refresh(true);
  } catch (e) { if (!e.closed) toast(e.message || "Sign-in failed."); }
  finally { P.busy = false; btn.disabled = !P.on; offer(P.ways || ["email"]); }
}
$("#mailIn").addEventListener("click", () => mailIn());
{ const was = localStorage.getItem("vram.ways"); if (was !== null) offer(was.split(",").filter((w) => w === "email" || w === "google")); } // the same words as last time, at once
setTimeout(() => { if (!P.at && !P.ways) offer(["email"], "Checking if email sign-in is on."); }, 3000); // no answer from the engine: a plain button is better than a blank one
ways().then(() => {
  if (!back) return;
  if (P.on && !session.token) mailIn(true);
});
$("#owCopy").addEventListener("click", async () => { try { await navigator.clipboard.writeText(S.me.wallet); toast("Address copied."); } catch { toast(S.me.wallet); } });
$("#owKey").addEventListener("click", async (e) => {
  const b = e.currentTarget; b.disabled = true;
  try { await (await kit()).exportKey(S.me.wallet); } catch (x) { if (!/exited|closed/i.test(x.message)) toast(x.message); } finally { b.disabled = false; }
});

// try without a wallet (the button shows only while the demo card is switched on)
call("/api/demo").then((d) => { $("#wayGuest").hidden = !d.on; }).catch(() => {});
$("#wayGuest").addEventListener("click", async () => {
  const b = $("#wayGuest"); b.disabled = true;
  try { const out = await call("/api/auth/guest", { method: "POST", body: {} }); enter(out.token, "guest"); await refresh(true); }
  catch (e) { toast(e.message); } finally { b.disabled = false; }
});

// prove without connecting: paste address -> see what it unlocks -> send an exact tiny amount -> signed in
const way = (proof) => { $("#wayMain").hidden = proof; $("#wayProof").hidden = !proof; if (proof) setTimeout(() => $("#proveAddr").focus(), 50); };
$("#wayProve").addEventListener("click", () => way(true));
$("#proveBack").addEventListener("click", () => { stopProof(); way(false); });
const ladder = (cards, held) => `<ol class="lad mono">${cards.map((c) => `<li class="${held >= c.min ? "on" : ""}"><b>${c.vram}</b><span>${held >= c.min ? "Unlocked" : "Hold " + big(c.min)}</span></li>`).join("")}</ol>`;
$("#proveForm").addEventListener("submit", async (e) => {
  e.preventDefault();
  const w = $("#proveAddr").value.trim(); if (!w) return;
  stopProof(); $("#codeBox").hidden = true;
  const look = $("#look"); look.hidden = false; look.innerHTML = '<span class="mono muted">Reading the chain…</span>';
  try {
    const c = await call(`/api/charge?wallet=${encodeURIComponent(w)}`);
    const top = c.tier >= 0 ? c.cards[c.tier] : null;
    look.innerHTML = `<div class="lk-row"><span class="mono">Holds</span><b>${big(c.held)} $VRAM</b></div>
      <div class="lk-row"><span class="mono">Unlocks</span><b>${top ? `${top.name} · ${top.vram}` : c.live ? "Nothing yet" : "Opens at launch"}</b></div>
      ${c.chargeSeconds > 0 ? `<div class="lk-row"><span class="mono">Charge</span><b>${hm(c.chargeSeconds / 3600)} on 24 GB</b></div>` : ""}
      ${ladder(c.cards, c.held)}
      <button class="btn ink" type="button" id="pvGo">Prove it's mine</button>`;
    $("#pvGo").addEventListener("click", () => startProof(w));
  } catch (err) { look.innerHTML = `<p class="err">${esc(err.message)}</p>`; }
});
async function startProof(wallet) {
  try {
    const p = await call("/api/auth/proof", { method: "POST", body: { wallet } });
    S.proof = { ...p, until: new Date(p.expiresAt).getTime() };
    $("#look").hidden = true; $("#codeBox").hidden = false;
    $("#pvAmt").textContent = p.sol; $("#pvTo").textContent = p.to; $("#pvFrom").textContent = short(wallet);
    $("#pvCopyAmt").dataset.copy = p.sol; $("#pvCopyTo").dataset.copy = p.to;
    proofTick();
  } catch (e) { toast(e.message); }
}
function stopProof() { if (S.proof) clearTimeout(S.proof.t); S.proof = null; }
async function proofTick() {
  const P = S.proof; if (!P) return;
  const left = Math.max(0, P.until - Date.now());
  $("#pvLeft").textContent = `${Math.floor(left / 60000)}:${String(Math.floor(left / 1000) % 60).padStart(2, "0")} left`;
  if (!left) { $("#pvWatch").innerHTML = '<span>That code expired. Check the address again for a new one.</span>'; return; }
  if (!P.last || Date.now() - P.last > 6000) {
    P.last = Date.now();
    try {
      const r = await call(`/api/auth/proof/${P.id}`);
      if (r.token) { stopProof(); enter(r.token, "proof"); toast("Proved. You're in."); way(false); return refresh(true); }
    } catch (e) { toast(e.message); stopProof(); return; }
  }
  P.t = setTimeout(proofTick, 1000);
}
$("#signOut").addEventListener("click", async () => { await call("/api/auth/out", { method: "POST" }).catch(() => {}); S.run?.ai.finish(""); if (via() === "privy") kit().then((k) => k.signOut()).catch(() => {}); enter("", ""); S.me = null; S.chatId = null; forgetKeys(); forgetPics(); forgetGive(); wsTab("chat"); newChat(); show(); });

function show() {
  const inn = !!(session.token && S.me);
  if (inn !== S.inn) { S.inn = inn; scrollTo(0, 0); giftAgain(); }
  $("#appTop").hidden = !inn; view();
  $("#walletBtn").textContent = inn ? (S.me.guest ? "Guest" : short(S.me.wallet)) : "Connect";
}

/* ---------------- the parts of the app: #machine, #anywhere, #give ---------------- */
const VIEWS = { machine: ["#dash"], anywhere: ["#vAnywhere", openKeys], give: ["#vGive", openGive] };
// links from outside: #gift=code and #continue=code. Kept for after the sign-in, and taken out of the address bar.
function fromLink() {
  const m = location.hash.match(/^#(gift|continue)=([a-f0-9]{20,40})$/); if (!m) return;
  history.replaceState(null, "", m[1] === "gift" ? "#give" : "#machine");
  if (m[1] === "gift") openGift(m[2]); else sessionStorage.setItem("vram.continue", m[2]);
}
async function carryOn() {
  const slug = sessionStorage.getItem("vram.continue"); if (!slug || !S.me) return;
  if (S.me.guest) return toast("Sign in with a wallet to continue that chat on your own card.");
  sessionStorage.removeItem("vram.continue"); if (!hasGift()) $("#gateGift").hidden = true;
  try { const { chat } = await call("/api/chats/from", { method: "POST", body: { slug } }); location.hash = "#machine"; await openChat(chat.id); $("#ws").scrollIntoView({ behavior: "auto", block: "start" }); toast("It's yours now. Say something to go on with it."); }
  catch (e) { toast(e.message); }
}
function view() {
  const inn = !!S.inn, guest = !!S.me?.guest, want = location.hash.slice(1), v = inn && !guest && VIEWS[want] ? want : "machine";
  const gift = !inn && strangerGift(); // somebody opened a gift link and isn't signed in: the gift comes first
  $("#gate").hidden = inn || gift;
  for (const k in VIEWS) $(VIEWS[k][0]).hidden = gift ? k !== "give" : !inn || k !== v;
  $("#views").hidden = guest;
  $$("#views a").forEach((a) => (a.hash === `#${v}` ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current")));
  if (inn && v !== S.view) { const first = S.view === undefined; S.view = v; VIEWS[v][1]?.(); if (!first) scrollTo(0, 0); }
  if (!inn) { S.view = undefined; if (sessionStorage.getItem("vram.continue") && !hasGift()) { $("#gateGift").hidden = false; $("#gateGift").textContent = "Sign in to go on with that chat on your own card."; } }
  document.title = `${gift ? giftTitle() : !inn ? "Sign in" : v === "anywhere" ? "Use it anywhere" : v === "give" ? "Give charge" : "Your machine"} · $VRAM`;
}
addEventListener("hashchange", () => { fromLink(); view(); carryOn(); });

/* ---------------- dashboard ---------------- */
const modelLabel = (me, id) => { for (const c of me.cards) { const m = c.models.find((x) => x.id === id); if (m) return m.name; } return id || "-"; };
function renderGuest(me) {
  const d = me.demo;
  $("#guestBar").hidden = false; $("#yc").hidden = true; $("#mach").hidden = true; $("#preLaunch").hidden = true;
  $("#gbLeft").textContent = Math.max(0, d.perDay - (d.used || 0));
  const st = !d.on ? "off" : d.status;
  $("#gbState").textContent = { off: "Demo card is off", asleep: "Demo card asleep, wakes when you send", starting: "Waking the demo card", booting: "Waking the demo card", running: "Demo card running" }[st] || "Demo card";
  $("#gbDot").classList.toggle("wait", st !== "running");
  $("#gbP").textContent = d.on ? `${modelLabel(me, d.model)} on a shared 24 GB card. It writes and runs Python to check its answers. Don't upload anything private.` : "The demo card is off right now. Hold $VRAM for a card of your own.";
  if (hasGift()) $("#gbP").textContent = "Somebody gave you charge for a card of your own. Connect a wallet to take it.";
  $("#who").textContent = "a guest"; $("#storeMax").textContent = "20 MB";
  const ready = d.on;
  $("#msg").disabled = !ready; sendBtn(ready);
  $("#msg").placeholder = !ready ? "The demo card is off right now" : st === "running" ? "Ask the demo card anything…" : "Send a message to wake the demo card";
  $("#modelName").textContent = d.on ? modelLabel(me, d.model) : "";
  $("#ws").classList.toggle("off", !ready);
  $(".ws-priv").lastChild.textContent = "Shared demo card";
  const eb = $("#empty b");
  if (eb) eb.textContent = !d.on ? "The demo card is off right now." : st === "running" ? "The demo card is awake. Ask it anything." : "Ask anything. Your first message wakes the card.";
  const es = $("#empty > span"); if (es) es.textContent = "Ask a question, hand it a small CSV. It writes and runs Python on the demo card to check its answers. Holders get the same thing on a card of their own.";
  if (S.pending && st === "running" && !S.busy) { const p = S.pending; S.pending = null; p.ai.finish(""); p.ai.el.remove(); p.you.remove(); send(p.text, p.files); }
}

function renderMe(me) {
  $("#guestBar").hidden = !me.guest; $("#yc").hidden = !!me.guest;
  $("#ownWallet").hidden = !!me.guest || via() !== "privy"; $("#owAddr").textContent = me.wallet || "-";
  dashState(me);
  $("#store").textContent = me.storage.bytes > 1e9 ? `${fmt(me.storage.bytes / 1e9, 2)} GB` : `${fmt(me.storage.bytes / 1e6, 1)} MB`;
  if (me.guest) return renderGuest(me);
  $("#storeMax").textContent = `${me.perks?.spaceGB || 1} GB`;
  const es = $("#empty > span"); if (es) es.textContent = "Ask anything. Hand it a CSV, a PDF's text, a wallet export. It writes and runs Python on your card to check its answers.";
  const hours = me.chargeSeconds / 3600, own = me.tier >= 0 ? me.cards[me.tier] : null;
  const ownH = own ? own.hours : hours; // charge is counted in 24 GB card-hours; bigger cards spend it faster
  $("#preLaunch").hidden = me.live;
  bigNum($("#held"), me.held);
  // the card your holding unlocks, and how far to the next one
  const top = me.tier >= 0 ? me.cards[me.tier] : null, next = me.cards[me.tier + 1];
  $("#tierName").textContent = top ? `Level ${me.tier + 1}` : `Hold ${big(me.minHold)} $VRAM and charge lands every ${me.roundMin || 5} minutes`; $("#ycHeld").hidden = !top;
  $("#tierHint").textContent = next ? `${big(Math.max(0, next.min - me.held))} more $VRAM unlocks ${next.vram}` : "You have the biggest card there is";
  $("#tierBar").style.width = `${next ? Math.min(100, (me.held - (top ? top.min : 0)) / (next.min - (top ? top.min : 0)) * 100) : 100}%`;
  $("#ycShare").hidden = !top; { const d = me.share < .01 ? 3 : 2; num($("#share"), +(me.share * 100).toFixed(d), fixed(d), { suffix: "%" }); }
  const row = (sel, txt) => { $(sel).textContent = txt; $(sel).closest("div").hidden = !txt; };
  row("#chExp", me.nextExpiry ? `${own ? `${me.perks?.keepDays || 7} days from the hour it lands. ` : ""}The oldest runs out ${day(me.nextExpiry)}` : own ? `${me.perks?.keepDays || 7} days from the hour it lands` : "");
  const f = own ? own.factor : 1, boughtH = Math.min(ownH, (me.boughtSeconds || 0) / 3600 / f), earnedH = Math.max(0, ownH - boughtH), giftH = Math.min(earnedH, (me.giftSeconds || 0) / 3600 / f);
  const hh = (h) => `${fmt(h, h >= 100 ? 0 : 1)} h`;
  $("#kE").textContent = hh(earnedH - giftH); $("#kG").textContent = hh(giftH); $("#kGw").hidden = giftH < .05; $("#kEw").hidden = giftH >= .05 && earnedH - giftH < .05; $("#kB").textContent = hh(boughtH); $("#kBw").hidden = boughtH < .05;
  $("#chConv").textContent = own && own.factor > 1 && hours > 0 ? `The same as ${fmt(hours, 1)} h on a 24 GB card` : "";
  $("#who").textContent = short(me.wallet);
  row("#chNext", me.held >= me.minHold && me.live ? `Charge lands in ${nextMin(me)} min` : "");
  $("#gvMin").textContent = big(me.minHold);
  renderPerks(me); renderBuy(me); renderKeys(me); renderPics(me); renderGive(me); shareBtn();
  // it starts on the setup you last ran, or else on the biggest card that can run now
  const last = me.machine?.status === "ended" ? me.machine : null, most = Math.max(0, me.tier), can = (i) => i <= most && me.cards[i].hours * 60 >= need(me.cards[i]);
  if (S.card != null && !can(S.card) && last && S.lastStatus && S.lastStatus !== "ended") S.card = null; // it just ran out: is there a smaller card it can go on with?
  if (S.card == null && last && can(last.card)) { S.card = last.card; S.model = last.model; }
  if (S.card == null || S.card > most) S.card = me.cards.findLastIndex((_, i) => can(i));
  if (S.card < 0) S.card = most;
  paint($("#cardPick"), me.cards.map((c, i) => `<button type="button" role="radio" aria-checked="${i === S.card}" tabindex="${i === S.card ? 0 : -1}" data-card="${i}" ${usable(c, i) ? "" : 'aria-disabled="true"'} class="${usable(c, i) ? "" : "locked"}">
    <img src="art/cards/card-${i}-sm.webp" alt="" loading="lazy" decoding="async">
    <span class="cp-t"><b>${c.vram}</b>${usable(c, i) ? "" : '<svg class="lk" viewBox="0 0 16 16" aria-hidden="true"><rect x="3.5" y="7" width="9" height="6.5" rx="1.6"/><path d="M5.5 7V5.2a2.5 2.5 0 0 1 5 0V7"/></svg>'}</span><span class="cp-h">${!usable(c, i) ? `Hold ${big(c.min)}` : c.hours * 60 >= need(c) ? hm(c.hours) : c.hours * 60 >= 1 ? `Under ${need(c)} min` : "No charge"}</span></button>`).join(""));
  renderModels(me); tplAvail(me);
  const c = me.cards[S.card], enough = usable(c, S.card) && c.hours * 60 >= need(c);
  const m = me.machine, active = m && ["starting", "booting", "running"].includes(m.status), waking = active && m.status !== "running";
  S.boot = waking && !m.stopping ? m : null;
  $("#yc").toggleAttribute("data-wake", !!waking); $("#mach").hidden = !active || waking;
  renderCard(me, c, enough, waking ? m : null, active);
  if (active && !waking) renderMachine(m, me); else if (m && m.status === "ended" && S.lastStatus && S.lastStatus !== "ended") toast(ended(m));
  { const b = emptyEl.querySelector("#emStart"); if (b) b.hidden = !enough || !me.machinesOn || !!active || S.tpl !== "workspace"; }
  S.lastStatus = m?.status;
  const ready = active && m.template === "workspace" && m.status === "running";
  $("#msg").disabled = !ready; sendBtn(ready);
  $("#msg").placeholder = ready ? "Ask your machine anything…" : active && !m.stopping && m.template === "workspace" ? "Your machine is starting…" : "Start your machine to talk to it";
  $("#modelName").textContent = active && m.model ? modelLabel(me, m.model) : "";
  $("#ws").classList.toggle("off", !ready);
  const eb = $("#empty b");
  if (eb) eb.textContent = ready ? "Your machine is ready." : active && !m.stopping && m.template === "workspace" ? "Your machine is starting. The model takes a few minutes to load." : "Start your machine to talk to it.";
}

const notYet = (me) => (me.live ? "Not open right now" : "Opens at launch");
const need = (c) => c.startMin || 15; // minutes of charge a start takes on this card, from the engine
const nextMin = (me) => (me.nextChargeAt ? Math.max(1, Math.round((new Date(me.nextChargeAt) - Date.now()) / 60000)) : 0);

/* the card: off, or waking up. One object: the same picture, the same place, and the chips on it say what is going on */
function renderCard(me, c, enough, m, active) {
  const i = m ? m.card : S.card, card = me.cards[i], tpl = m ? m.template : S.tpl, mins = c.hours * 60, last = me.machine?.status === "ended" ? me.machine : null, st = me.storage || {};
  const out = !!last && /charge ran out/.test(last.endReason || ""), saved = st.snapFiles > 0, closed = !me.machinesOn, going = !!m?.stopping; // going: Stop was pressed, and the cloud is still setting the card up
  setCard($("#ycCard"), i, !!m); mark(i);
  // the words on the left
  $("#ycH").textContent = going ? "Your card is going off." : m ? "Your card is waking up." : !enough ? (mins >= 1 ? "Not enough to start yet." : out ? "Your charge ran out." : me.tier < 0 ? "Get a card of your own." : "Your card is waiting for charge.") : saved ? "Your workspace is saved." : "Your card is off.";
  const inMin = c.hours < 1; // under an hour it counts in minutes
  { const h = inMin ? Math.floor(mins) : c.hours, d = inMin || h >= 100 ? 0 : 1; num($("#chH"), +h.toFixed(d), fixed(d)); }
  const words = going ? "Stopping" : m || enough ? "" : mins >= 1 ? `Under ${need(c)} min` : "";
  $("#chH").hidden = !!m || !enough; $("#ycW").hidden = !m && !words; $("#ycN").hidden = !m && !enough && !words;
  if (m && !going) { wakeClock(); } else $("#ycW").textContent = words;
  $("#ycN").classList.toggle("words", !!words);
  const soon = me.held >= me.minHold && me.live ? `The next charge lands in ${nextMin(me)} min` : "";
  $("#chUnit").textContent = going ? "It takes a minute or two. You can close the page." : m ? `since you pressed start.${m.readyIn ? ` Usually ready in ${m.readyIn}.` : ""} You can close the page, it carries on.` : enough ? `${inMin ? "minutes" : "hours"} on ${me.tier < 0 ? "the" : "your"} ${c.vram} card` : mins >= 1 ? `left on the ${c.vram} card. A start needs ${need(c)}, so ${Math.ceil(need(c) - mins)} more. ${soon ? `${soon}.` : ""}` : me.tier < 0 ? "Buy hours below. They run on the 24 GB card, and you don't have to hold anything." : soon ? `${soon}, or buy hours now.` : "Buy hours to start it again.";
  // what is kept from last time
  $("#resume").hidden = !last || !!m || !(saved || st.bytes > 0);
  $("#rsP").textContent = saved ? `${st.snapFiles} ${st.snapFiles === 1 ? "file" : "files"} from /work, saved ${ago(st.snapAt)}, along with your chats. ${enough ? "It picks up where you left off." : ""}` : "Your chats and files are kept.";
  $("#rsDl").hidden = !saved;
  // one button
  const b = $("#startBtn"); b.hidden = !!m; $("#wakeStop").hidden = !m; $("#wakeStop").disabled = going; $("#wakeStop").textContent = going ? "Stopping" : "Stop it"; $("#pickBtn").hidden = !!m;
  const hold = !m && enough && !closed && me.holds?.[tpl]?.[i]; // starts are paused, or this wallet has to wait a little
  b.dataset.buy = !enough && !closed ? "1" : ""; b.disabled = closed || S.starting || !!hold;
  if (!S.starting) b.textContent = closed ? notYet(me) : !enough ? "Buy hours" : hold ? (hold.minutes ? `Opens in ${hold.minutes} min` : "Starts are paused") : tpl === "workspace" ? "Start my AI" : "Start my machine";
  $("#startHint").textContent = `${enough ? `Runs about ${hm(c.hours)}` : "Too little charge to start"}${c.ready ? `, ready in ${c.ready}` : ""}.${c.factor > 1 ? ` Spends charge ${c.factor}x as fast as the 24 GB card.` : ""}`;
  $("#leastP").hidden = !hold && (!m && (!enough || closed) || !c.leastMin); $("#leastP").textContent = hold ? hold.say : going ? `This start costs ${c.leastMin} minutes, or nothing if the card never got to run.` : `A start costs at least ${c.leastMin} minutes, even if you stop sooner. Free if it never wakes up.`;
  if (m || active) fold(null);
  // what is on the card
  const ai = tpl === "workspace", name = { jupyter: "Jupyter", ssh: "SSH" }[tpl] || modelLabel(me, m ? m.model : S.model);
  $("#ycMt").textContent = ai ? "Model on the card" : "On the card"; $("#ycM").textContent = name; $("#ycMs").textContent = ai ? "Chats, reads files, runs code." : tpl === "jupyter" ? "Notebooks with CUDA." : "A bare Linux box.";
  $("#ycT").textContent = m && !going ? "Waking up" : "Charge on the card"; $("#boot").hidden = !m || going;
  if (m && !going) { const s = boot($("#ycChips"), $$("#boot li"), bootNow(m), ai); $("#ycU").textContent = s; if ($("#ycSay").textContent !== s) $("#ycSay").textContent = s; }
  else { $("#ycSay").textContent = ""; $("#ycU").textContent = `${chips($("#ycChips"), (m ? card : c).hours * 3600)}${m || enough ? "" : ". Not enough for a start"}`; }
}
// where the two lines touch each card
const MARKS = [[77.5, 37.3, 40, 64.4], [81.6, 40.2, 47, 73], [79.4, 38, 40, 58.6], [73, 38, 40, 55.2]];
function mark(i) {
  if (mark.at === i) return; mark.at = i; const [x, y, u, v] = MARKS[i] || MARKS[0];
  $("#ycP1").setAttribute("d", `M${x} ${y}V12`); $("#ycP2").setAttribute("d", `M${u} ${v}V76`);
  $("#ycD1").style.cssText = `left:${x}%;top:${y}%`; $("#ycD2").style.cssText = `left:${u}%;top:${v}%`;
}
const clock = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`; };
function wakeClock() { // each digit keeps its own fixed slot
  if (!S.boot) return; const t = clock(Date.now() - new Date(S.boot.startedAt).getTime()); if ($("#ycW").textContent === t) return;
  $("#ycW").replaceChildren(...[...t].map((c) => (/\d/.test(c) ? Object.assign(document.createElement("i"), { textContent: c }) : c)));
}
setInterval(wakeClock, 1000);
// one of the two folds under the button at a time
function fold(id, by) { // the button you pressed stays under your finger, whatever opens or shuts above it
  const y = by?.getBoundingClientRect().top; for (const [btn, box] of [["#pickBtn", "#launch"], ["#ycDet", "#ycMore"]]) { const on = box === id; $(box).hidden = !on; $(btn).setAttribute("aria-expanded", on); } $("#pickBtn").textContent = id === "#launch" ? "Close" : "Another card or model";
  if (by === $("#pickBtn") && id && innerWidth <= 860) $("#launch").scrollIntoView({ block: "nearest", behavior: reduce ? "auto" : "smooth" }); else if (by) scrollBy(0, by.getBoundingClientRect().top - y);
}
$("#pickBtn").addEventListener("click", () => fold($("#launch").hidden ? "#launch" : null, $("#pickBtn")));
$("#ycDet").addEventListener("click", () => fold($("#ycMore").hidden ? "#ycMore" : null, $("#ycDet")));
$("#wakeStop").addEventListener("click", () => $("#stopBtn").click());
$("#views").addEventListener("click", hush); // a message about the last screen doesn't follow you
$("#cardPick").addEventListener("click", (e) => {
  const b = e.target.closest("[data-card]"); if (!b) return;
  const c = S.me.cards[+b.dataset.card];
  if (!usable(c, +b.dataset.card)) return toast(`Hold ${big(c.min)} $VRAM to unlock the ${c.vram} card.`);
  S.card = +b.dataset.card; S.model = null; renderMe(S.me);
});

// which state the dashboard is in, for the stylesheet only: panel order, headings, empty states, card art
function dashState(me) {
  const d = $("#dash").dataset, m = me.machine, top = me.tier >= 0 ? me.cards[me.tier] : null;
  const active = m && ["starting", "booting", "running"].includes(m.status);
  d.state = me.guest ? "guest" : active ? "active" : m && ((me.storage || {}).snapFiles > 0 || m.status === "ended") ? "stopped" : "idle";
  d.run = active ? (m.status === "running" ? "running" : "waking") : "";
  d.hold = me.guest ? "guest" : top ? "some" : "none";
  d.charge = !me.guest && (top || me.cards[0]).hours * 60 < need(top || me.cards[0]) ? "empty" : "ok";
}

/* ---------------- perks, saved workspace, buy time ---------------- */
function renderPerks(me) {
  const p = me.perks, top = me.tier >= 0 ? me.cards[me.tier] : null;
  $("#perksRow").innerHTML = top
    ? `<b>Level ${me.tier + 1}, ${esc(top.name)}.</b> ${p.weight > 1 ? `Earns ${Math.round((p.weight - 1) * 100)}% more per token. ` : ""}${p.spaceGB} GB saved. ${p.discount ? `${Math.round(p.discount * 100)}% off bought time.` : "Full price on bought time."}${p.priority ? " Starts first when cards are busy." : ""}`
    : `<b>No level yet.</b> ${p.spaceGB || 1} GB saved. You can buy time on the 24 GB card any time.`;
}
$("#rsDl").addEventListener("click", async () => {
  try {
    const r = await call("/api/snapshot", { raw: true });
    if (!r.ok) throw new Error("Nothing saved yet.");
    const a = document.createElement("a"); a.href = URL.createObjectURL(await r.blob()); a.download = "vram-workspace.tar.gz"; a.click();
  } catch (e) { toast(e.message); }
});

function renderBuy(me) {
  const t = me.topups || {}, max = Math.max(0, me.tier);
  if (S.buyCard > max) S.buyCard = max;
  paint($("#byCards"), me.cards.map((c, i) => `<button type="button" role="radio" aria-checked="${i === S.buyCard}" tabindex="${i === S.buyCard ? 0 : -1}" data-bc="${i}" ${i > max ? 'aria-disabled="true" class="locked"' : ""}><b>${c.vram}</b><small class="mono">${i > max ? `Hold ${big(c.min)}` : `$${fmt((t.usdPerHour?.[i] || 0) * (1 - (me.perks?.discount || 0)), 2)}/h`}</small></button>`).join(""));
  $$("#byHours button").forEach((b) => { const on = +b.dataset.h === S.buyH; b.setAttribute("aria-checked", on); b.tabIndex = on ? 0 : -1; });
  // an open quote fixes card, hours and amount: the pickers lock and the price shown is the quote's own
  const q = S.quote && !S.quote.done ? S.quote : null;
  $("#buy").classList.toggle("quoting", !!q);
  $$("#byCards button, #byHours button").forEach((b) => { if (q) b.setAttribute("aria-disabled", "true"); else if (!b.classList.contains("locked")) b.removeAttribute("aria-disabled"); });
  const usd = (t.usdPerHour?.[S.buyCard] || 0) * S.buyH * (1 - (me.perks?.discount || 0));
  $("#byUsd").textContent = `$${fmt(q ? q.usd : usd, 2)}`;
  $("#bySol").textContent = q ? `${q.sol} SOL · ${q.burnSol} SOL set aside to burn` : S.solUsd ? `≈ ${fmt(usd / S.solUsd, 4)} SOL · ${fmt(usd / S.solUsd * (t.burnShare ?? .5), 4)} SOL set aside to burn` : "SOL price at checkout";
  $("#byDisc").textContent = me.perks?.discount ? `${Math.round(me.perks.discount * 100)}% off for your level` : "";
  { const b = Math.round((t.burnShare ?? .5) * 100); $("#byCard").textContent = b === 50 ? "Half" : `${100 - b}%`; $("#byBurn").textContent = b === 50 ? "Half" : `${b}%`; }
  const busy = !!S.quote && !S.quote.done;
  $("#byGo").disabled = !t.open || busy;
  $("#byGo").textContent = !t.open ? notYet(me) : busy ? "Waiting for the payment…" : `Pay for ${S.buyH} h from my wallet`;
}
$("#byCards").addEventListener("click", (e) => { const b = e.target.closest("[data-bc]"); if (!b || b.classList.contains("locked") || (S.quote && !S.quote.done)) return; S.buyCard = +b.dataset.bc; renderBuy(S.me); });
$("#byHours").addEventListener("click", (e) => { const b = e.target.closest("[data-h]"); if (!b || (S.quote && !S.quote.done)) return; S.buyH = +b.dataset.h; renderBuy(S.me); });
async function price() { try { const p = await call("/api/price"); S.solUsd = p.solUsd || 0; if (S.me && !S.me.guest) renderBuy(S.me); } catch {} }
$("#byGo").addEventListener("click", async () => {
  try {
    const q = await call("/api/topup", { method: "POST", body: { card: S.buyCard, hours: S.buyH } });
    S.quote = q; renderBuy(S.me);
    $("#byPay").hidden = false; $("#byAmt").textContent = q.sol; $("#byTo").textContent = q.to;
    $("#byCopyAmt").dataset.copy = q.sol; $("#byCopyTo").dataset.copy = q.to; $("#byLink").href = q.url;
    $("#byState").textContent = "Watching the chain for it";
    buyTick();
    if (canPay()) {
      $("#byState").textContent = "Confirm it in your wallet";
      payQuote(q).then(() => { $("#byState").textContent = "Sent. Waiting for the chain"; }).catch((e) => { $("#byState").textContent = /reject|cancel/i.test(e.message) ? "Cancelled in the wallet. You can still send it by hand" : "Watching the chain for it"; });
    }
  } catch (e) { toast(e.message); }
});
// drop the open quote to pick again; if it was already sent the engine still credits it, for 24 h
$("#byChange").addEventListener("click", () => {
  const q = S.quote; if (!q || q.done) return;
  clearTimeout(q.t); S.quote = null; $("#byPay").hidden = true; renderBuy(S.me);
  toast("Quote dropped. If you already sent it, it still lands.");
});
async function buyTick() {
  const q = S.quote; if (!q || q.done) return;
  try {
    const r = await call(`/api/topup/${q.id}`);
    if (S.quote !== q) return; // dropped while we were asking
    if (r.done) { q.done = true; S.quote = null; $("#byPay").hidden = true; toast(`Paid. ${q.hours} hours added on the ${S.me.cards[q.card].vram} card.`); return refresh(); }
    if (r.expired) { S.quote = null; $("#byPay").hidden = true; renderBuy(S.me); return toast("That quote expired. Start a new one."); }
  } catch (e) { toast(e.message); }
  q.t = setTimeout(buyTick, 4000);
}

function renderModels(me) {
  const show = S.tpl === "workspace";
  $("#mpickL").hidden = $("#modelPick").hidden = !show; if (!show) return;
  const list = me.cards[S.card].models;
  if (!S.model || !list.some((x) => x.id === S.model)) S.model = list[0].id;
  paint($("#modelPick"), list.map((x, i) => `<button type="button" role="radio" aria-checked="${x.id === S.model}" tabindex="${x.id === S.model ? 0 : -1}" data-model="${esc(x.id)}"><b>${esc(x.name)}</b><small>${esc(x.note)}</small><span class="mono own">${x.size ? esc(x.size) : ""}${i ? "" : " · not sure? this one"}</span></button>`).join(""));
}
$("#modelPick").addEventListener("click", (e) => { const b = e.target.closest("[data-model]"); if (!b) return; S.model = b.dataset.model; renderMe(S.me); });

// why it stopped, in words
const kept = (m) => m.template === "workspace"; // only the workspace is copied off the card (machine.js saveSnap)
const ended = (m) => { const r = m.endReason || ""; return m.free ? "Your card didn't wake up. That's on us, and it cost you nothing. Try again, or pick another card." : /stopped by owner/.test(r) ? "Machine stopped." : /charge ran out/.test(r) ? "Your charge ran out, so the machine stopped." + (kept(m) ? " Your workspace is saved." : "") : /quiet|idle/.test(r) ? "Nobody was using it, so your machine stopped by itself." : `Your machine stopped: ${r}. What you didn't use is still yours.`; };
function renderMachine(m, me) {
  $("#idleL").hidden = m.template !== "workspace" || m.status !== "running";
  if (document.activeElement !== $("#idleSel")) $("#idleSel").value = m.idleMin || "";
  { const min = me.cards[m.card].hours * 60, low = m.status === "running" && min < 20; $("#mLow").hidden = !low; if (low) paint($("#mLow"), `About ${Math.max(1, Math.round(min))} min of charge left. ${kept(m) ? "Then it saves your work and stops." : "Then it stops, and nothing on it is kept. Copy your work off first."} <a href="#buy">Buy hours</a>`); }
  $("#stopBtn").disabled = !!m.stopping; $("#stopBtn").textContent = m.stopping ? "Stopping" : "Stop machine";
  $("#machName").textContent = m.cardName; setCard($("#machCard"), m.card, true);
  chips($("#mChips"), me.cards[m.card].hours * 3600);
  $("#mGpu").textContent = m.gpu || "-";
  $("#mId").textContent = m.machineId || "-";
  $("#mUp").textContent = hm((Date.now() - new Date(m.startedAt).getTime()) / 3600e3);
  $("#mLeft").textContent = hm(me.cards[m.card].hours);
  const a = $("#access");
  if (m.jupyter && /^https?:\/\//.test(m.jupyter.url)) { a.hidden = false; a.innerHTML = `<span class="mono">Jupyter</span><a href="${esc(m.jupyter.url)}" target="_blank" rel="noopener">${esc(m.jupyter.url)}</a><span class="mono">Password</span><code>${esc(m.jupyter.password)}</code><button class="btn line sm" data-copy="${esc(m.jupyter.password)}">Copy password</button>`; }
  else if (m.ssh) { a.hidden = false; a.innerHTML = `<span class="mono">SSH</span><code>${esc(m.ssh)}</code><button class="btn line sm" data-copy="${esc(m.ssh)}">Copy command</button>`; }
  else a.hidden = true;
}

const TPL_INFO = {
  workspace: "Writes and runs Python to check its answers. Chats and files are kept encrypted under your wallet. While it runs, the company that owns the machine could technically look at what's on it, so keep passwords and wallet keys off it.",
  jupyter: "JupyterLab with PyTorch and CUDA ready, behind a password only you see. Nothing on it is kept after it stops, so copy your work off.",
  ssh: "Ubuntu with CUDA and PyTorch, root access. Paste your public key and connect from your terminal. Nothing on it is kept after it stops, so copy your work off.",
};
// Not every cloud can do all three: SSH needs a public port, Jupyter a real HTTPS address
function tplAvail(me) {
  for (const [tpl, says] of [["ssh", "A bare Linux box"], ["jupyter", "Notebooks with CUDA"]]) {
    const ok = me.cards?.[0]?.[tpl] !== false, b = $(`.tpl button[data-tpl="${tpl}"]`); if (!b) continue;
    b.disabled = !ok; b.querySelector("small").textContent = ok ? says : "Not available yet";
    if (!ok && S.tpl === tpl) $('.tpl button[data-tpl="workspace"]').click();
  }
}
function tplInfo() { $("#tplInfo").textContent = TPL_INFO[S.tpl]; }
$$(".tpl button").forEach((b) => b.addEventListener("click", () => {
  S.tpl = b.dataset.tpl; $$(".tpl button").forEach((x) => x.setAttribute("aria-checked", x === b));
  $("#sshK").hidden = S.tpl !== "ssh"; tplInfo(); if (S.me && !S.me.guest) renderMe(S.me);
}));
tplInfo();
$("#startBtn").addEventListener("click", async () => {
  if ($("#startBtn").dataset.buy) return $("#buy").scrollIntoView({ block: "start", behavior: reduce ? "auto" : "smooth" });
  S.starting = true; $("#startBtn").disabled = true; $("#startBtn").textContent = "Reserving a card…";
  try { await call("/api/machine/start", { method: "POST", body: { template: S.tpl, card: S.card, model: S.model, publicKey: $("#sshKey").value } }); }
  catch (e) { toast(e.message); }
  finally { S.starting = false; await refresh(); }
});
$("#idleSel").addEventListener("change", async (e) => {
  const v = e.target.value;
  try { await call("/api/machine/idle", { method: "POST", body: { minutes: v ? +v : null } }); toast(v ? `It stops by itself after ${v === "60" ? "an hour" : `${v} minutes`} of quiet.` : "It keeps running until you stop it."); } catch (x) { toast(x.message); }
  refresh();
});
$("#stopBtn").addEventListener("click", async () => {
  if (!["starting", "booting", "running"].includes(S.me?.machine?.status)) return;
  if (!(await ask({ title: "Stop your machine?", text: (new Date(S.me.machine.leastUntil || 0) > Date.now() ? `A start costs ${S.me.cards[S.me.machine.card].leastMin} minutes, so stopping now costs as much as stopping in ${Math.ceil((new Date(S.me.machine.leastUntil) - Date.now()) / 60000)} min. ` : "") + (kept(S.me.machine) ? "Unused charge stays yours. Your chats and files are saved." : "Unused charge stays yours. Nothing on this machine is kept, so copy your work off first."), yes: "Stop it" }))) return;
  try { const { machine: m } = await call("/api/machine/stop", { method: "POST" }); if (!m?.stopping) toast("Machine stopped."); } catch (e) { toast(e.message); }
  await refresh();
});

async function refresh(first = false) {
  if (!session.token) { S.me = null; show(); document.documentElement.classList.remove("wait"); return; }
  try {
    S.me = await call("/api/me");
    S.lastOk = Date.now(); S.failing = false;
    show(); await wake(runOf(S.me), () => renderMe(S.me)); liveStatus();
    if (first) { loadChats(); loadFiles(); carryOn(); if (hasGift() && !S.me.guest) location.hash = "#give"; }
  } catch (e) { if (e.status === 401) { S.me = null; show(); } else { S.failing = true; liveStatus(); if (first) toast(e.message); } }
  document.documentElement.classList.remove("wait");
  clearTimeout(S.poll);
  const m = S.me?.machine, booting = (m && ["starting", "booting"].includes(m.status)) || (S.me?.guest && ["starting", "booting"].includes(S.me.demo?.status)) || S.pending;
  S.poll = setTimeout(refresh, booting ? 4000 : 15000);
}

const runOf = (me) => { const s = !me.guest && me.machine?.status; return s === "running" ? "running" : ["starting", "booting"].includes(s) ? "waking" : ""; };

function liveStatus() {
  if (!S.me) return;
  const s = S.lastOk ? Math.max(0, Math.round((Date.now() - S.lastOk) / 1000)) : 0;
  const ago = s < 5 ? "just now" : s < 60 ? `${s} s ago` : `${Math.floor(s / 60)} min ago`;
  const st = S.failing ? "down" : S.me.live ? "live" : "pre";
  $("#liveSt").dataset.st = st;
  $("#liveDot").className = st === "live" ? "dot" : "dot off";
  $("#liveTxt").textContent = st === "down" ? `Can't reach VRAM · last update ${ago} · retrying` : st === "live" ? `Live · updated ${ago}` : `Pre-launch · checked ${ago}`;
}
setInterval(liveStatus, 1000);

/* ---------------- the workspace: chat or pictures ---------------- */
function wsTab(t) {
  S.ws = t; const pics = t === "pics";
  $("#chatPane").hidden = pics; $("#picPane").hidden = !pics; $("#chatTitle").hidden = pics;
  $$("#wsTabs button").forEach((b) => { const on = b.dataset.ws === t; b.setAttribute("aria-selected", on); b.tabIndex = on ? 0 : -1; });
  shareBtn(); if (pics) openPics();
}
$("#wsTabs").addEventListener("click", (e) => { const b = e.target.closest("[data-ws]"); if (!b) return; wsTab(b.dataset.ws); if (b.dataset.ws === "pics") $("#ws").scrollIntoView({ block: "start", behavior: reduce ? "auto" : "smooth" }); }); // pictures take the whole screen

/* ---------------- chats and files ---------------- */
async function loadChats() {
  let chats; try { ({ chats } = await call("/api/chats")); } catch { return; } // keep the list that's there
  const cur = chats.find((c) => c.id === S.chatId); if (cur) $("#chatTitle").textContent = cur.title; // the card may have found it a better name
  paint($("#chatList"), chats.length ? chats.map((c) => `<li class="${c.id === S.chatId ? "on" : ""}" data-chat="${c.id}"><button type="button" class="ln" data-open="${c.id}">${esc(c.title)}</button><button type="button" class="x" data-del="${c.id}" aria-label="Delete chat">×</button></li>`).join("") : '<li class="muted">No chats yet</li>');
}
async function loadFiles() {
  let files; try { ({ files } = await call("/api/files")); } catch { return; }
  S.files = files;
  paint($("#fileList"), files.length ? files.map((f) => `<li data-file="${f.id}"><button type="button" class="ln" data-open="${f.id}" title="${f.kind === "picture" ? "Open it in Pictures" : "Add it to your next message"}">${esc(f.title || f.name)}</button>${f.kind === "picture" ? "" : `<small class="mono">${fmt(Math.max(1, f.size / 1024))} KB</small>`}<button type="button" class="x" data-fdel="${f.id}" aria-label="Delete file">×</button></li>`).join("") : '<li class="muted">Drop files in the chat</li>');
}
$("#chatList").addEventListener("click", async (e) => {
  const del = e.target.closest("[data-del]");
  if (del) {
    if (!(await ask({ title: "Delete this chat?", text: "It can't be brought back. If you shared it, the page goes too.", yes: "Delete chat" }))) return;
    try { await call(`/api/chats/${del.dataset.del}`, { method: "DELETE" }); if (+del.dataset.del === S.chatId) newChat(); } catch (x) { toast(x.message); }
    return loadChats();
  }
  const li = e.target.closest("[data-chat]"); if (li) { wsTab("chat"); openChat(+li.dataset.chat); }
});
async function openChat(id) {
  let c; try { c = await call(`/api/chats/${id}`); } catch (e) { return toast(e.status === 404 ? "That chat is gone." : "That chat didn't load. Try again."); }
  S.chatId = c.id; S.share = c.share; $("#chatTitle").textContent = c.title; shareBtn();
  const th = $("#thread"); th.innerHTML = ""; emptyEl.remove(); S.stick = true;
  // still writing in this tab: put the live answer back instead of a frozen copy
  const live = S.run?.chatId === c.id && !S.run.ai.over ? S.run : null, msgs = live ? c.messages.slice(0, c.messages.findLastIndex((m) => m.role === "user")) : c.messages;
  let ai = null;
  for (const m of msgs) {
    if (m.role === "user") { ai = null; bubble(m.content); }
    else if (m.role === "tool") { ai = ai || aiMsg(true); addStep(ai, { id: Math.random(), label: "Wrote Python and ran it", state: "done", code: m.code, out: m.content }); }
    else { ai = ai || aiMsg(true); ai.text += (ai.text ? "\n\n" : "") + m.content; ai.body.innerHTML = md(ai.text); }
  }
  if (live) th.append(live.you, live.ai.el); else if (c.writing) follow(c.id);
  th.scrollTop = th.scrollHeight; loadChats();
}
// an answer that's being written without us (the page was closed, or the line dropped): look again until it's done
async function follow(id) {
  const ai = aiMsg(); ai.label = "Still working on your card"; clearTimeout(S.follow);
  const look = async () => {
    if (S.chatId !== id || !ai.el.isConnected) return ai.finish("");
    const c = await call(`/api/chats/${id}`).catch(() => null);
    if (S.chatId !== id) return ai.finish("");
    if (c && !c.writing) { ai.finish(""); return openChat(id); }
    S.follow = setTimeout(look, 3000);
  };
  S.follow = setTimeout(look, 2500);
}
$("#fileList").addEventListener("click", async (e) => {
  const del = e.target.closest("[data-fdel]");
  if (del) {
    if (!(await ask({ title: "Delete this file?", text: "It can't be brought back.", yes: "Delete file" }))) return;
    try { await call(`/api/files/${del.dataset.fdel}`, { method: "DELETE" }); S.attached = S.attached.filter((a) => a.id !== +del.dataset.fdel); renderAtt(); picGone(); } catch (x) { toast(x.message); }
    return loadFiles();
  }
  const li = e.target.closest("[data-file]"); if (!li) return;
  const f = S.files.find((x) => x.id === +li.dataset.file);
  if (f?.kind === "picture" && !$("#wsTabs").hidden) { wsTab("pics"); return showPicture(f.id); }
  if (f && !S.attached.some((a) => a.id === f.id)) { S.attached.push(f); renderAtt(); }
});
function newChat() {
  S.chatId = null; S.share = null; shareBtn(); $("#chatTitle").textContent = "New chat";
  $("#thread").innerHTML = ""; $("#thread").appendChild(emptyEl); loadChats();
}
const emptyEl = $("#empty");
emptyEl.querySelector("#emStart").addEventListener("click", () => $("#startBtn").click());
$("#newChat").addEventListener("click", () => { wsTab("chat"); newChat(); $("#msg").focus(); });
$("#ideas").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; $("#msg").value = b.textContent; $("#msg").focus(); grow(); });

async function upload(fileList) {
  for (const f of fileList) {
    if (f.size > 5 * 1024 * 1024) { toast(`${f.name} is over 5 MB.`); continue; }
    try {
      const { file } = await call("/api/files", { method: "POST", body: f, headers: { "X-File-Name": encodeURIComponent(f.name) } });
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
  $("#attRow").innerHTML = S.attached.map((f) => `<span class="att mono" data-att="${f.id}"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2h5l3 3v9H4z"/><path d="M9 2v3h3"/></svg>${esc(f.title || f.name)}<button type="button" aria-label="Remove">×</button></span>`).join("");
}
$("#attRow").addEventListener("click", (e) => { const s = e.target.closest("[data-att]"); if (s && e.target.tagName === "BUTTON") { S.attached = S.attached.filter((a) => a.id !== +s.dataset.att); renderAtt(); } });

/* ---------------- the conversation ---------------- */
const ta = $("#msg");
const grow = () => { ta.style.height = "auto"; ta.style.height = Math.min(180, ta.scrollHeight) + "px"; };
ta.addEventListener("input", grow);
ta.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); comp.requestSubmit(); } });

function bubble(text, files = []) {
  const th = $("#thread"); emptyEl.remove();
  const d = document.createElement("div"); d.className = "ws-msg you in";
  d.innerHTML = youHtml(text, files);
  th.appendChild(d); th.scrollTop = th.scrollHeight;
  return d;
}
function aiMsg(done = false) {
  const d = document.createElement("div"); d.className = "ws-msg ai in";
  d.innerHTML = `<div class="ws-who mono"><img src="art/logo.svg" alt="" width="16" height="16">${S.me?.guest ? "Demo card" : "Your machine"}<span class="took${done ? " done" : ""}"></span></div><ul class="trace"></ul><div class="md"></div>`;
  $("#thread").appendChild(d);
  const ai = { el: d, trace: $(".trace", d), body: $(".md", d), sh: $(".took", d), text: "", steps: {}, label: S.me?.guest ? "Working on the demo card" : "Working on your card", t0: Date.now() };
  // while it works, the line counts real seconds; finish() stops the count and writes the final word
  const tick = () => { if (!ai.over) ai.sh.textContent = `${ai.label} · ${Math.floor((Date.now() - ai.t0) / 1000)} s`; };
  ai.finish = (txt) => { ai.over = true; clearInterval(ai.iv); ai.sh.classList.add("done"); ai.sh.textContent = txt; };
  if (done) ai.over = true; else { tick(); ai.iv = setInterval(tick, 1000); }
  return ai;
}
function addStep(ai, s) {
  let li = ai.steps[s.id];
  if (!li) { li = document.createElement("li"); li.className = "in"; ai.trace.appendChild(li); ai.steps[s.id] = li; }
  li.className = `in ${s.state === "done" ? "done" : s.state === "err" ? "err" : ""}`;
  li.innerHTML = stepHtml(s);
}

comp.addEventListener("submit", (e) => {
  e.preventDefault();
  const text = ta.value.trim();
  if (!text || S.busy) return;
  const files = S.attached.slice(); S.attached = []; renderAtt();
  ta.value = ""; grow();
  send(text, files);
});
// one button: send, or stop while an answer is being written
function sendBtn(ready = !$("#msg").disabled) {
  const b = $("#send"), stop = S.busy && !!S.run?.chatId;
  b.classList.toggle("stop", stop); b.setAttribute("aria-label", stop ? "Stop this answer" : "Send"); b.disabled = !stop && (!ready || S.busy);
}
$("#send").addEventListener("click", (e) => { if (!S.busy || !S.run?.chatId) return; e.preventDefault(); $("#send").disabled = true; call(`/api/chats/${S.run.chatId}/stop`, { method: "POST" }).catch((x) => { toast(x.message); sendBtn(); }); });
// follow the answer down, unless you scrolled up to read
$("#thread").addEventListener("scroll", () => { const t = $("#thread"); S.stick = t.scrollHeight - t.scrollTop - t.clientHeight < 60; }, { passive: true });

async function send(text, files) {
  const you = bubble(text, files), ai = aiMsg(), th = $("#thread"), run = { chatId: S.chatId, fresh: !S.chatId, ai, you };
  S.busy = true; S.run = run; S.stick = true; sendBtn();
  let ended = false, raf = 0;
  const here = () => ai.el.isConnected, down = () => { if (here() && S.stick) th.scrollTop = th.scrollHeight; };
  const draw = () => { raf = 0; ai.body.innerHTML = md(ai.text); down(); };
  const fail = (m) => { ai.finish("Stopped"); if (raf) { cancelAnimationFrame(raf); draw(); } ai.body.insertAdjacentHTML("beforeend", `<p class="err">${esc(m)}</p>`); down(); };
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
        if (ev.t === "chat") { run.chatId = ev.id; if (here()) { S.chatId = ev.id; $("#chatTitle").textContent = ev.title; } sendBtn(); loadChats(); }
        else if (ev.t === "step") { addStep(ai, ev); down(); }
        else if (ev.t === "token") { ai.text += ev.v; raf ||= requestAnimationFrame(draw); }
        else if (ev.t === "done") { ended = true; ai.finish(ev.stopped ? "You stopped it" : `Done in ${ev.secs} s`); }
        else if (ev.t === "quota") $("#gbLeft").textContent = ev.left;
        else if (ev.t === "wait") { ended = true; S.pending = { text, files, ai, you }; ai.label = "Waking the demo card"; ai.t0 = Date.now(); ai.body.innerHTML = `<p>${esc(ev.v)} Your message goes through by itself as soon as it's up.</p>`; }
        else if (ev.t === "error") { ended = true; fail(ev.v); }
      }
    }
  } catch (err) {
    if (!run.chatId || !(err instanceof TypeError)) { ended = true; fail(err instanceof TypeError ? "Can't reach VRAM. Check your connection and send it again." : err.message); if (!ta.value) { ta.value = text; grow(); } }
  }
  // the line dropped but the card keeps writing: pick the answer up from the engine
  if (!ended) { ai.finish("Connection dropped"); if (here()) { ai.el.remove(); follow(run.chatId); } }
  if (raf) { cancelAnimationFrame(raf); draw(); }
  $$(".trace li:not(.done):not(.err) .spin", ai.el).forEach((x) => x.closest("li").remove());
  S.busy = false; if (S.run === run) S.run = null; sendBtn(); shareBtn(); if (here()) $("#say").textContent = "Your machine is done answering."; loadChats(); refresh();
  if (run.fresh) [2500, 8000, 20000].forEach((ms) => setTimeout(() => { if (S.me) loadChats(); }, ms)); // your card names a new chat right after answering
}
// the keyboard on a phone covers half the screen: keep the box you type in right above it
visualViewport?.addEventListener("resize", () => { const a = document.activeElement; if (a?.matches(".ws-ta") && innerWidth < 900) a.closest(".ws-composer").scrollIntoView({ block: "end" }); });

/* ---------------- share a chat ---------------- */
function shareBtn() { const on = !!S.me?.shares && !S.me.guest && !!S.chatId && S.ws !== "pics"; $("#shareBtn").hidden = !on; $("#shareBtn").textContent = S.share ? "Shared" : "Share"; const p = $(".ws-priv"), out = on && !!S.share; if (S.me && !S.me.guest) { p.lastChild.textContent = out ? "Anyone with the link can read it" : "Not shared · on your card"; p.toggleAttribute("data-out", out); } }
const shareUrl = () => new URL(`chat.html#${S.share.slug}`, location.href).href;
function shareD() {
  const on = !!S.share;
  $("#sdLink").hidden = !on; $("#sdOff").hidden = !on; $("#sdGo").textContent = on ? "Update the page" : "Make the page";
  $("#sdGo").className = on ? "btn line" : "btn ink"; $("#sdH").textContent = on ? "This chat has a page." : "Share this chat";
  $("#sdNot").hidden = true;
  if (on) { $("#sdUrl").textContent = shareUrl(); $("#sdCopy").dataset.copy = shareUrl(); $("#sdSteps").checked = S.share.steps; }
}
$("#shareBtn").addEventListener("click", () => { if (!S.share) $("#sdSteps").checked = false; shareD(); $("#shareD").showModal(); });
$("#sdSteps").addEventListener("change", () => { if (!S.share) return; const d = $("#sdSteps").checked !== S.share.steps; $("#sdNot").hidden = !d; $("#sdGo").className = d ? "btn ink" : "btn line"; });
$("#shareD").addEventListener("click", (e) => { if (e.target.id === "shareD") e.target.close(); });
$("#sdGo").addEventListener("click", async () => {
  const b = $("#sdGo"), was = !!S.share; b.disabled = true;
  try { S.share = (await call(`/api/chats/${S.chatId}/share`, { method: "POST", body: { steps: $("#sdSteps").checked } })).share; shareD(); shareBtn(); if (was) { b.textContent = "Updated"; setTimeout(shareD, 1400); } else $("#sdCopy").focus(); }
  catch (e) { $("#shareD").close(); toast(e.message); } finally { b.disabled = false; }
});
$("#sdOff").addEventListener("click", async () => { if (!(await ask({ title: "Delete the page?", text: "The link stops working for good. Your chat stays.", yes: "Delete it" }))) return; try { await call(`/api/chats/${S.chatId}/share`, { method: "DELETE" }); S.share = null; $("#shareD").close(); shareBtn(); toast("Shared link removed."); } catch (e) { toast(e.message); } });

/* ---------------- boot ---------------- */
// contract + X link from the engine; the contract shows once the pump.fun curve is on chain (asks every 5 s, and at once when somebody comes back to the tab)
let caShown = false, polling = 0;
const CA = "vram.ca"; // the address this browser saw live, for when the engine can't be reached
async function pollLaunch() {
  clearTimeout(polling); let l = {};
  try {
    const r = await fetch(API + "/api/launch", { signal: AbortSignal.timeout(12000) }); if (!r.ok) throw new Error("no answer"); l = await r.json();
    if (!l.contract && !caShown) { $("#navCa").lastChild.data = $("#gvSt").lastChild.data = "Launching on pump.fun"; $("#gvAddr").textContent = "Posted here the minute it's live"; }
    try { if (l.contract) localStorage.setItem(CA, JSON.stringify(l)); else localStorage.removeItem(CA); } catch { /* private window */ }
    if (l.contract && S.me && !S.me.live) refresh(); // live now: the rest of the page follows at once
  } catch { try { l = JSON.parse(localStorage.getItem(CA)) || {}; } catch { /* nothing saved */ } }
  if (l.x && /^https:\/\//.test(l.x)) { const a = $("#gvX"); a.href = l.x; a.hidden = false; }
  if (l.contract && !caShown) {
    caShown = true;
    $("#navCa").innerHTML = `<i class="dot on"></i>$VRAM ${esc(short(l.contract))}`;
    $("#gvAddr").textContent = l.contract; $("#gvSt").innerHTML = '<i class="dot on"></i>Live on pump.fun';
    const cp = $("#gvCopy"); cp.dataset.copy = l.contract; cp.disabled = false;
    const sc = $("#gvScan"); sc.href = `https://solscan.io/token/${encodeURIComponent(l.contract)}`; sc.classList.remove("is-off"); sc.removeAttribute("aria-disabled");
  }
  clearTimeout(polling); if (!caShown || !l.x) polling = setTimeout(pollLaunch, caShown ? 15000 : 5000);
}
document.addEventListener("visibilitychange", () => { if (!document.hidden) { if (!caShown) pollLaunch(); if (session.token) refresh(); } });
bootKeys({ refresh }); bootGive({ refresh, signIn, inn: () => !!S.inn && !S.me?.guest, view: () => { if (S.inn !== undefined) view(); } }); fromLink(); lookGift(); bootPics({ refresh, files: loadFiles });
pollLaunch();
refresh(true);
price(); setInterval(price, 60000);
