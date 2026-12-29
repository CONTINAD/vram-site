// $VRAM app: sign in, see your charge, start your machine, talk to your own AI.
import { call, session, b58, provider, API } from "./api.js";
import { canPay, payQuote } from "./pay.js";
import { num } from "./num.js";

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const fmt = (n, d = 0) => Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
const big = (n) => (n >= 1e9 ? `${fmt(n / 1e9, 2)}B` : n >= 1e6 ? `${fmt(n / 1e6, n >= 1e8 ? 0 : 1)}M` : fmt(n));
const hm = (h) => { const m = Math.max(0, Math.round(h * 60)); return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")} m`; };
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const short = (w) => `${w.slice(0, 4)}…${w.slice(-4)}`;
// the same compact form as big(), as a rolling number
const fixed = (d) => ({ minimumFractionDigits: d, maximumFractionDigits: d });
const bigNum = (el, n) => n >= 1e9 ? num(el, +(n / 1e9).toFixed(2), fixed(2), { suffix: "B" })
  : n >= 1e6 ? num(el, +(n / 1e6).toFixed(n >= 1e8 ? 0 : 1), fixed(n >= 1e8 ? 0 : 1), { suffix: "M" })
  : num(el, Math.round(n), { maximumFractionDigits: 0 });
let tt;
const toast = (msg) => { const t = $("#toast"); t.textContent = msg; t.hidden = false; clearTimeout(tt); tt = setTimeout(() => (t.hidden = true), 3200); };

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
async function signIn() {
  const p = provider();
  if (!p) return toast(P.on ? "No Solana wallet found here. Use email or Google instead." : "No Solana wallet found. Install Phantom, Solflare or Backpack.");
  const btn = $("#signIn"); btn.disabled = true; btn.textContent = "Check your wallet…";
  try {
    const r = await p.connect();
    const wallet = (r?.publicKey || p.publicKey).toString();
    const { nonce, message } = await call("/api/auth/nonce", { method: "POST", body: { wallet } });
    const signed = await p.signMessage(new TextEncoder().encode(message), "utf8");
    const sig = signed?.signature || signed;
    const out = await call("/api/auth/verify", { method: "POST", body: { wallet, nonce, signature: b58(new Uint8Array(sig)) } });
    enter(out.token, "wallet");
    await refresh(true);
  } catch (e) {
    toast(e?.message?.includes("User rejected") ? "Cancelled in the wallet." : (e.message || "Sign-in failed."));
  } finally { btn.disabled = false; btn.textContent = "Connect wallet"; }
}
$("#signIn").addEventListener("click", signIn);
$("#walletBtn").addEventListener("click", () => (session.token ? $("#dash").scrollIntoView({ behavior: "smooth" }) : !provider() && P.on ? mailIn() : signIn()));

// email or Google (Privy). Off until the engine has its two names, and then the page says which are missing.
const P = { on: false, appId: null, kit: null };
const via = () => localStorage.getItem("vram.via") || "";
const enter = (token, how) => { session.set(token); localStorage.setItem("vram.via", how); };
const NAMES = { PRIVY_APP_ID: "app id", PRIVY_APP_SECRET: "secret" };
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
const back = /[?&]privy_oauth_/.test(location.search); // on the way back from Google
async function ways(n = 0) {
  try {
    const { privy } = await call("/api/auth/ways");
    P.on = privy.on; P.appId = privy.appId;
    $("#mailNote").textContent = privy.on ? "No wallet? Email or Google gives you one." : `Email and Google open once Privy's ${privy.waiting.map((x) => NAMES[x] || x).join(" and ")} ${privy.waiting.length > 1 ? "are" : "is"} added.`;
  } catch (e) {
    $("#mailNote").textContent = e.status ? "Email and Google sign-in isn't open yet." : "Can't reach the engine to check email sign-in. Trying again.";
    if (!e.status || e.status >= 500) setTimeout(() => ways(n + 1), Math.min(30000, 4000 * (n + 1)));
  }
  $("#mailIn").disabled = !P.on;
  // the button that works for this visitor leads: no wallet in this browser, and email does
  const mail = P.on && !provider();
  for (const [id, lead] of [["#mailIn", mail], ["#signIn", !mail]]) { $(id).classList.toggle("ink", lead); $(id).classList.toggle("line", !lead); }
}
async function kit() {
  if (!P.appId) throw new Error("Email and Google sign-in isn't on yet.");
  P.kit ??= import("../vendor/privy/privy.js").then((m) => m.mount(P.appId)).catch(() => { P.kit = null; throw new Error("Email sign-in couldn't load. Try again, or connect a wallet."); });
  return P.kit;
}
async function mailIn(resume = false) {
  const btn = $("#mailIn"); if (P.busy) return;
  P.busy = true; btn.disabled = true; btn.textContent = resume ? "Finishing sign-in…" : "Opening sign-in…";
  try {
    const k = await kit();
    const token = await k.signIn({ resume });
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
  finally { P.busy = false; btn.disabled = !P.on; btn.textContent = "Continue with email or Google"; }
}
$("#mailIn").addEventListener("click", () => mailIn());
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
$("#signOut").addEventListener("click", async () => { await call("/api/auth/out", { method: "POST" }).catch(() => {}); if (via() === "privy") kit().then((k) => k.signOut()).catch(() => {}); enter("", ""); S.me = null; S.chatId = null; newChat(); show(); });

function show() {
  const inn = !!(session.token && S.me);
  if (inn !== S.inn) { S.inn = inn; scrollTo(0, 0); }
  $("#gate").hidden = inn; $("#dash").hidden = !inn;
  $("#walletBtn").textContent = inn ? (S.me.guest ? "Guest" : short(S.me.wallet)) : "Connect";
}

/* ---------------- dashboard ---------------- */
const meter = $("#meter");
meter.innerHTML = "<i></i>".repeat(48);
const modelLabel = (me, id) => { for (const c of me.cards) { const m = c.models.find((x) => x.id === id); if (m) return m.name; } return id || "-"; };
function renderGuest(me) {
  const d = me.demo;
  $("#guestBar").hidden = false; $(".tiles").hidden = true; $("#launch").hidden = true; $("#mach").hidden = true; $("#preLaunch").hidden = true;
  $("#gbLeft").textContent = Math.max(0, d.perDay - (d.used || 0));
  const st = !d.on ? "off" : d.status;
  $("#gbState").textContent = { off: "Demo card is off", asleep: "Demo card asleep, wakes when you send", starting: "Waking the demo card", booting: "Waking the demo card", running: "Demo card running" }[st] || "Demo card";
  $("#gbDot").classList.toggle("wait", st !== "running");
  $("#gbP").textContent = d.on ? `${modelLabel(me, d.model)} on a shared 24 GB card. It writes and runs Python to check its answers. Don't upload anything private.` : "The demo card is off right now. Hold $VRAM for a card of your own.";
  $("#who").textContent = "a guest"; $("#storeMax").textContent = "20 MB";
  const ready = d.on;
  $("#msg").disabled = !ready; $("#send").disabled = !ready || S.busy;
  $("#msg").placeholder = !ready ? "The demo card is off right now" : st === "running" ? "Ask the demo card anything…" : "Send a message to wake the demo card";
  $("#modelName").textContent = d.on ? modelLabel(me, d.model) : "";
  $("#ws").classList.toggle("off", !ready);
  $(".ws-priv").lastChild.textContent = "Shared demo card";
  const eb = $("#empty b");
  if (eb) eb.textContent = !d.on ? "The demo card is off right now." : st === "running" ? "The demo card is awake. Ask it anything." : "Ask anything. Your first message wakes the card.";
  const es = $("#empty > span"); if (es) es.textContent = "Ask a question, hand it a small CSV. It writes and runs Python on the demo card to check its answers. Holders get the same thing on a private card.";
  if (S.pending && st === "running" && !S.busy) { const p = S.pending; S.pending = null; p.ai.finish(""); p.ai.el.remove(); p.you.remove(); send(p.text, p.files); }
}

function renderMe(me) {
  $("#guestBar").hidden = !me.guest; $(".tiles").hidden = !!me.guest;
  $("#ownWallet").hidden = !!me.guest || via() !== "privy"; $("#owAddr").textContent = me.wallet || "-";
  dashState(me);
  $("#store").textContent = me.storage.bytes > 1e9 ? `${fmt(me.storage.bytes / 1e9, 2)} GB` : `${fmt(me.storage.bytes / 1e6, 1)} MB`;
  if (me.guest) return renderGuest(me);
  $(".ws-priv").lastChild.textContent = "Only yours · on your card"; $("#storeMax").textContent = `${me.perks?.spaceGB || 1} GB`;
  const es = $("#empty > span"); if (es) es.textContent = "Ask anything. Hand it a CSV, a PDF's text, a wallet export. It writes and runs Python on your card to check its answers.";
  const hours = me.chargeSeconds / 3600, own = me.tier >= 0 ? me.cards[me.tier] : null;
  const ownH = own ? own.hours : hours; // charge is counted in 24 GB card-hours; bigger cards spend it faster
  $("#preLaunch").hidden = me.live;
  { const d = ownH >= 100 ? 0 : 1; num($("#chH"), +ownH.toFixed(d), fixed(d)); }
  $("#chUnit").textContent = own ? `hours on your ${own.vram} card` : "hours on the 24 GB card";
  $("#chConv").textContent = own && own.factor > 1 && hours > 0 ? `Same as ${fmt(hours, 1)} h on a 24 GB card. A ${own.vram} card spends charge ${own.factor}× as fast.` : "";
  bigNum($("#held"), me.held);
  $("#heldHint").textContent = me.held >= me.minHold || !me.live ? "$VRAM in this wallet" : `Hold ${big(me.minHold)} to start charging`;
  // the card your holding unlocks, and how far to the next one
  const top = me.tier >= 0 ? me.cards[me.tier] : null, next = me.cards[me.tier + 1];
  $("#tierName").textContent = top ? top.vram : "None yet";
  $("#tierHint").textContent = next ? `${big(Math.max(0, next.min - me.held))} more unlocks ${next.vram}` : "The biggest card there is";
  $("#tierBar").style.width = `${next ? Math.min(100, (me.held - (top ? top.min : 0)) / (next.min - (top ? top.min : 0)) * 100) : 100}%`;
  { const d = me.share < .01 ? 3 : 2; num($("#share"), +(me.share * 100).toFixed(d), fixed(d), { suffix: "%" }); }
  $("#chExp").textContent = me.nextExpiry ? `Oldest charge expires ${new Date(me.nextExpiry).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" })}` : own ? `Charge keeps ${me.perks?.keepDays || 7} days from the hour it lands.` : ""; // no holding: the hold tile and the Get $VRAM row already say what to do
  const f = own ? own.factor : 1, boughtH = Math.min(ownH, (me.boughtSeconds || 0) / 3600 / f), earnedH = Math.max(0, ownH - boughtH);
  $$("i", meter).forEach((b, i) => {
    const e = Math.max(0, Math.min(1, earnedH - i)), t = Math.max(0, Math.min(1, ownH - i));
    b.style.setProperty("--e", e.toFixed(3)); b.style.setProperty("--b", (t - e).toFixed(3));
  });
  const hh = (h) => `${fmt(h, h >= 100 ? 0 : 1)} h`;
  $("#kE").textContent = hh(earnedH); $("#kB").textContent = hh(boughtH); $("#kBw").hidden = boughtH < .05;
  $("#kN").textContent = ownH > 48 ? `+${hh(ownH - 48)} past the last cell` : "1 cell = 1 h";
  $("#who").textContent = short(me.wallet);
  // card ladder: what each size gives you, locked until you hold enough
  const mins = me.nextChargeAt ? Math.max(1, Math.round((new Date(me.nextChargeAt) - Date.now()) / 60000)) : 0;
  $("#chNext").textContent = me.held >= me.minHold && me.live ? `Next charge lands in ${mins} min` : ""; // bought hours are in the key under the cells, in the same unit as the headline
  $("#gvMin").textContent = big(me.minHold);
  renderPerks(me); renderResume(me); renderBuy(me);
  // after a stop, the picker starts on the setup you last ran, so it matches the saved-workspace line above it
  if (S.card == null && me.machine && me.machine.status === "ended") { S.card = Math.min(me.machine.card, Math.max(0, me.tier)); S.model = me.machine.model; }
  if (S.card == null || S.card > Math.max(0, me.tier)) S.card = Math.max(0, me.tier); // start on the biggest card the holding unlocks
  $("#cardPick").innerHTML = me.cards.map((c, i) => `<button type="button" role="radio" aria-checked="${i === S.card}" data-card="${i}" ${usable(c, i) ? "" : 'aria-disabled="true"'} class="${usable(c, i) ? "" : "locked"}">
    <img src="art/cards/card-${i}-sm.webp" alt="" loading="lazy" decoding="async">
    <span class="cp-t"><b>${c.vram}</b>${usable(c, i) ? "" : '<svg class="lk" viewBox="0 0 16 16" aria-hidden="true"><rect x="3.5" y="7" width="9" height="6.5" rx="1.6"/><path d="M5.5 7V5.2a2.5 2.5 0 0 1 5 0V7"/></svg>'}</span><span class="cp-n">${c.name}${c.gpus > 1 ? ` · ${c.gpus} cards` : ""}</span>
    <span class="mono cp-h">${usable(c, i) ? `${hm(c.hours)} of charge` : `Hold ${big(c.min)}`}</span><span class="mono cp-x">${c.factor}x charge</span></button>`).join("");
  $$("#cardPick button").forEach((b) => b.addEventListener("click", () => {
    const c = me.cards[+b.dataset.card];
    if (!usable(c, +b.dataset.card)) return toast(`Hold ${big(c.min)} $VRAM to unlock the ${c.vram} card.`);
    S.card = +b.dataset.card; S.model = null; renderMe(S.me);
  }));
  renderModels(me); tplAvail(me);
  const c = me.cards[S.card], enough = usable(c, S.card) && c.hours * 60 >= 15;
  const m = me.machine, active = m && ["starting", "booting", "running"].includes(m.status);
  $("#launch").hidden = !!active; $("#mach").hidden = !active;
  $("#startBtn").disabled = !me.machinesOn || !enough || S.busy;
  $("#startHint").innerHTML = !me.machinesOn ? "Machines open at launch" : !usable(c, S.card) ? `Hold ${big(c.min)} to unlock this card` : enough ? `Runs about <b>${hm(c.hours)}</b> on this card${c.ready ? ` · ready in ${esc(c.ready)}` : ""}` : "You need 15 minutes of charge on this card. Buy hours to start it";
  if (active) renderMachine(m, me); else if (m && m.status === "ended" && S.lastStatus && S.lastStatus !== "ended") toast(`Machine stopped: ${m.endReason}.`);
  S.lastStatus = m?.status;
  const ready = active && m.template === "workspace" && m.status === "running";
  $("#msg").disabled = !ready; $("#send").disabled = !ready || S.busy;
  $("#msg").placeholder = ready ? "Ask your machine anything…" : active && m.template === "workspace" ? "Your machine is starting…" : "Start your machine to talk to it";
  $("#modelName").textContent = active && m.model ? modelLabel(me, m.model) : "";
  $("#ws").classList.toggle("off", !ready);
  const eb = $("#empty b");
  if (eb) eb.textContent = ready ? "Your machine is ready. Ask it anything." : active && m.template === "workspace" ? "Your machine is starting. The model takes a few minutes to load." : "Start your machine to talk to it.";
}

// which state the dashboard is in, for the stylesheet only: panel order, headings, empty states, card art
function dashState(me) {
  const d = $("#dash").dataset, m = me.machine, top = me.tier >= 0 ? me.cards[me.tier] : null;
  const active = m && ["starting", "booting", "running"].includes(m.status);
  d.state = me.guest ? "guest" : active ? "active" : m && ((me.storage || {}).snapFiles > 0 || m.status === "ended") ? "stopped" : "idle";
  d.hold = me.guest ? "guest" : top ? "some" : "none";
  d.charge = !me.guest && (top || me.cards[0]).hours * 60 < 15 ? "empty" : "ok";
  d.tier = me.guest ? "" : String(me.tier);
}

/* ---------------- perks, saved workspace, buy time ---------------- */
function renderPerks(me) {
  const p = me.perks, top = me.tier >= 0 ? me.cards[me.tier] : null;
  $("#perksRow").innerHTML = top
    ? `<b>Level ${me.tier + 1} · ${esc(top.name)}</b><span>${p.weight}x charge weight</span><span>Charge keeps ${p.keepDays} days</span><span>${p.spaceGB} GB saved</span><span>${p.discount ? `${Math.round(p.discount * 100)}% off bought time` : "Full price on bought time"}</span>${p.priority ? "<span>Starts first when cards are busy</span>" : ""}`
    : `<b>No level yet</b><span>Hold ${big(me.minHold)} to earn charge every ${me.roundMin || 5} minutes</span><span>Buy time on the 24 GB card any time</span>`;
}
function ago(t) { const m = Math.round((Date.now() - new Date(t)) / 60000); return m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`; }
function renderResume(me) {
  const m = me.machine, active = m && ["starting", "booting", "running"].includes(m.status), st = me.storage || {};
  const show = !active && m && (st.snapFiles > 0 || m.status === "ended");
  $("#resume").hidden = !show; if (!show) return;
  const c = me.cards[Math.min(m.card, Math.max(0, me.tier))], can = c.hours * 60 >= 15 && me.machinesOn;
  const out = /charge ran out/.test(m.endReason || "");
  $("#rsK").textContent = out ? "Out of charge" : "Stopped";
  $("#rsH").textContent = st.snapFiles ? (out ? "Out of charge. Your workspace is saved." : "Your workspace is saved.") : out ? "Out of charge." : "Your machine is off.";
  const mins = Math.max(1, Math.round((new Date(me.nextChargeAt) - Date.now()) / 60000));
  $("#rsP").textContent = [st.snapFiles ? `${st.snapFiles} files from /work, ${st.snap < 1e6 ? `${fmt(Math.max(1, st.snap / 1e3))} KB` : `${fmt(st.snap / 1e6, 1)} MB`}, saved ${ago(st.snapAt)}. Chats and files are kept too.` : "Chats and files are kept.",
    can ? `Starts again on ${c.vram}${m.model ? ` with ${modelLabel(me, m.model)}` : ""}.` : me.held >= me.minHold ? `Next charge lands in ${mins} min, or buy hours below.` : "Buy hours below to start again."].join(" ");
  $("#rsDl").hidden = !st.snapFiles;
  $("#rsGo").disabled = !can || S.busy;
  $("#rsGo").textContent = can ? "Pick up where you left off" : "Waiting for charge";
}
$("#rsGo").addEventListener("click", () => {
  const m = S.me?.machine; if (!m) return;
  S.tpl = m.template; S.card = Math.min(m.card, Math.max(0, S.me.tier)); S.model = m.model;
  $$(".tpl button").forEach((x) => x.setAttribute("aria-checked", x.dataset.tpl === S.tpl));
  $("#startBtn").click();
});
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
  $("#byCards").innerHTML = me.cards.map((c, i) => `<button type="button" role="radio" aria-checked="${i === S.buyCard}" data-bc="${i}" ${i > max ? 'aria-disabled="true" class="locked"' : ""}><b>${c.vram}</b><small class="mono">${i > max ? `Hold ${big(c.min)}` : `$${fmt((t.usdPerHour?.[i] || 0) * (1 - (me.perks?.discount || 0)), 2)}/h`}</small></button>`).join("");
  $$("#byHours button").forEach((b) => b.setAttribute("aria-checked", +b.dataset.h === S.buyH));
  // an open quote fixes card, hours and amount: the pickers lock and the price shown is the quote's own
  const q = S.quote && !S.quote.done ? S.quote : null;
  $("#buy").classList.toggle("quoting", !!q);
  $$("#byCards button, #byHours button").forEach((b) => { if (q) b.setAttribute("aria-disabled", "true"); else if (!b.classList.contains("locked")) b.removeAttribute("aria-disabled"); });
  const usd = (t.usdPerHour?.[S.buyCard] || 0) * S.buyH * (1 - (me.perks?.discount || 0));
  $("#byUsd").textContent = `$${fmt(q ? q.usd : usd, 2)}`;
  $("#bySol").textContent = q ? `${q.sol} SOL · ${q.burnSol} SOL burns` : S.solUsd ? `≈ ${fmt(usd / S.solUsd, 4)} SOL · ${fmt(usd / S.solUsd * (t.burnShare ?? .5), 4)} SOL burns` : "SOL price at checkout";
  $("#byDisc").textContent = me.perks?.discount ? `${Math.round(me.perks.discount * 100)}% off for your level` : "";
  { const b = Math.round((t.burnShare ?? .5) * 100); $("#byCard").textContent = b === 50 ? "Half" : `${100 - b}%`; $("#byBurn").textContent = b === 50 ? "Half" : `${b}%`; }
  const busy = !!S.quote && !S.quote.done;
  $("#byGo").disabled = !t.open || busy;
  $("#byGo").textContent = !t.open ? "Opens at launch" : busy ? "Waiting for the payment…" : `Pay for ${S.buyH} h from my wallet`;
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
  $("#mpickWrap").hidden = !show; if (!show) return;
  const list = me.cards[S.card].models;
  if (!S.model || !list.some((x) => x.id === S.model)) S.model = list[0].id;
  $("#modelPick").innerHTML = list.map((x) => `<button type="button" role="radio" aria-checked="${x.id === S.model}" data-model="${esc(x.id)}"><b>${esc(x.name)}</b><small>${esc(x.note)}</small><span class="mono own">${x.size ? esc(x.size) : ""}${x.own ? " · made for this card" : ""}</span></button>`).join("");
}
$("#modelPick").addEventListener("click", (e) => { const b = e.target.closest("[data-model]"); if (!b) return; S.model = b.dataset.model; renderModels(S.me); });

function renderMachine(m, me) {
  $("#machName").textContent = m.cardName; $("#mach").dataset.card = m.card;
  $("#machState").textContent = m.status === "running" ? "Running on your card" : `Starting your machine${m.readyIn ? ` · usually ${m.readyIn}` : ""}`;
  $("#machDot").classList.toggle("wait", m.status !== "running");
  const stage = m.status === "running" ? 4 : m.status === "starting" ? 0 : m.boot === "pulling" || m.boot === "loading" ? 2 : m.boot === "ready" ? 3 : 1;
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
  workspace: ["An open model on your card, bigger as you hold more", "Writes and runs Python on the card to check its answers", "Chats and files kept, encrypted under your wallet"],
  jupyter: ["JupyterLab with PyTorch and CUDA ready", "Opens in your browser with a one-time password", "Train, fine-tune, run anything you like"],
  ssh: ["Ubuntu with CUDA and PyTorch, root access", "Paste your public key, connect from your terminal", "Bring your own tools and models"],
};
// SSH needs a cloud that gives a public port; hide it when none is set up
function tplAvail(me) {
  const ok = me.cards?.[0]?.ssh !== false, b = $('.tpl button[data-tpl="ssh"]');
  if (!b) return;
  b.disabled = !ok; b.querySelector("small").textContent = ok ? "A bare Linux box" : "Not available yet";
  if (!ok && S.tpl === "ssh") $('.tpl button[data-tpl="workspace"]').click();
}
function tplInfo() { $("#tplInfo").innerHTML = TPL_INFO[S.tpl].map((t) => `<li><i></i>${esc(t)}</li>`).join(""); }
$$(".tpl button").forEach((b) => b.addEventListener("click", () => {
  S.tpl = b.dataset.tpl; $$(".tpl button").forEach((x) => x.setAttribute("aria-checked", x === b));
  $("#sshK").hidden = S.tpl !== "ssh"; tplInfo(); if (S.me && !S.me.guest) renderModels(S.me);
}));
tplInfo();
$("#startBtn").addEventListener("click", async () => {
  S.busy = true; $("#startBtn").disabled = true; $("#startBtn").textContent = "Reserving a card…";
  try { await call("/api/machine/start", { method: "POST", body: { template: S.tpl, card: S.card, model: S.model, publicKey: $("#sshKey").value } }); toast("Card reserved. Your machine is booting."); }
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
    S.lastOk = Date.now(); S.failing = false;
    show(); renderMe(S.me); liveStatus();
    if (first) { loadChats(); loadFiles(); }
  } catch (e) { if (e.status === 401) { S.me = null; show(); } else { S.failing = true; liveStatus(); if (first) toast(e.message); } }
  clearTimeout(S.poll);
  const m = S.me?.machine, booting = (m && ["starting", "booting"].includes(m.status)) || (S.me?.guest && ["starting", "booting"].includes(S.me.demo?.status)) || S.pending;
  S.poll = setTimeout(refresh, booting ? 4000 : 15000);
}

function liveStatus() {
  if (!S.me) return;
  const s = S.lastOk ? Math.max(0, Math.round((Date.now() - S.lastOk) / 1000)) : 0;
  const ago = s < 5 ? "just now" : s < 60 ? `${s} s ago` : `${Math.floor(s / 60)} min ago`;
  const st = S.failing ? "down" : S.me.live ? "live" : "pre";
  $("#liveSt").dataset.st = st;
  $("#liveDot").className = st === "live" ? "dot" : "dot off";
  $("#liveTxt").textContent = st === "down" ? `Can't reach the engine · last update ${ago} · retrying` : st === "live" ? `Live · updated ${ago}` : `Pre-launch · checked ${ago}`;
}
setInterval(liveStatus, 1000);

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

comp.addEventListener("submit", (e) => {
  e.preventDefault();
  const text = ta.value.trim();
  if (!text || S.busy) return;
  const files = S.attached.slice(); S.attached = []; renderAtt();
  ta.value = ""; grow();
  send(text, files);
});
async function send(text, files) {
  S.busy = true; $("#send").disabled = true;
  const you = bubble(text, files);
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
        else if (ev.t === "done") ai.finish(`Done in ${ev.secs} s`);
        else if (ev.t === "quota") $("#gbLeft").textContent = ev.left;
        else if (ev.t === "wait") { S.pending = { text, files, ai, you }; ai.label = "Waking the demo card"; ai.t0 = Date.now(); ai.body.innerHTML = `<p>${esc(ev.v)} Your message goes through by itself as soon as it's up.</p>`; }
        else if (ev.t === "error") throw new Error(ev.v);
        th.scrollTop = th.scrollHeight;
      }
    }
  } catch (err) {
    ai.finish("Stopped");
    ai.body.innerHTML += `<p class="err">${esc(err.message)}</p>`;
  } finally {
    if (!ai.over && S.pending?.ai !== ai) ai.finish("");
    S.busy = false; $("#send").disabled = false; loadChats(); refresh();
  }
}

/* ---------------- boot ---------------- */
// contract + X link from the engine; the contract shows once the pump.fun curve is on chain (asks every 15 s)
let caShown = false;
async function pollLaunch() {
  let l = {};
  try { l = await fetch(API + "/api/launch").then((r) => r.json()); } catch { /* engine not reachable */ }
  if (l.x && /^https:\/\//.test(l.x)) { const a = $("#gvX"); a.href = l.x; a.hidden = false; }
  if (l.contract && !caShown) {
    caShown = true;
    $("#navCa").innerHTML = `<i class="dot on"></i>$VRAM ${esc(short(l.contract))}`;
    $("#gvAddr").textContent = l.contract; $("#gvSt").innerHTML = '<i class="dot on"></i>Live on pump.fun';
    const cp = $("#gvCopy"); cp.dataset.copy = l.contract; cp.disabled = false;
    const sc = $("#gvScan"); sc.href = `https://solscan.io/token/${encodeURIComponent(l.contract)}`; sc.classList.remove("is-off"); sc.removeAttribute("aria-disabled");
  }
  if (!caShown || !l.x) setTimeout(pollLaunch, 15000);
}
pollLaunch();
refresh(true);
price(); setInterval(price, 60000);
