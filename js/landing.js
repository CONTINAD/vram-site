// $VRAM landing v2. The hero sentence is the calculator: what you hold picks the card, how long you hold sets the hours.
// Everything before launch is an Example worked out from visible assumptions; live numbers come only from the engine.
import { API } from "./api.js";
import { num as roll } from "./num.js";

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const fmt = (n, d = 0) => n.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
const num = (v) => { const x = parseFloat(String(v).replace(/[^0-9.]/g, "")); return isFinite(x) ? x : 0; };
const short = (n) => (n >= 1e6 ? fmt(n / 1e6, n % 1e6 ? 1 : 0) + "M" : fmt(n / 1e3) + "K");
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------------- the numbers (same as the engine's config.js) ---------------- */
const SUPPLY = 1e9, MIN_HOLD = 100e3;
const AMOUNTS = [0, 10e3, 25e3, 50e3, 100e3, 250e3, 500e3, 750e3, 1e6, 1.5e6, 2e6, 2.5e6, 3e6, 4e6, 5e6, 6e6, 7.5e6, 10e6, 12.5e6, 15e6, 20e6, 25e6, 30e6, 40e6, 50e6];
const TIER_MIN = [100e3, 1e6, 5e6, 20e6];
const CARD = [
  { name: "Mid-range", gb: "24 GB", cap: 24, cls: "RTX A5000 class", ready: "3-7", model: "Qwen3.8 27B", size: 17.7 },
  { name: "Workstation", gb: "48 GB", cap: 48, cls: "A40 class", ready: "4-9", model: "Qwen4 35B", size: 37 },
  { name: "Datacenter", gb: "80 GB", cap: 80, cls: "A100 or H100 class", ready: "6-15", model: "gpt-oss 120B", size: 65 },
  { name: "Cluster", gb: "2 × 80 GB", cap: 160, cls: "two A100 or H100 class", ready: "12-35", model: "Nemotron 3.5 Super", size: 90 },
];
const FACTOR = [1, 2, 6, 12], WEIGHT = [1, 1.1, 1.25, 1.5], KEEP = [7, 10, 14, 30], SPACE = [1, 2, 5, 10];
// where the callout leaders aim on each studio render (x, y as a share of the picture): A cooler, B gold fingers, C top rail.
// At draw time each aim is snapped to the nearest point that sits well inside the card's opaque pixels (alpha mask below),
// so a dot can never land on empty paper, whatever the width or tier.
const ANCHOR = [
  { a: [0.76, 0.39], b: [0.40, 0.80], c: [0.50, 0.08] },
  { a: [0.86, 0.34], b: [0.40, 0.72], c: [0.42, 0.18] },
  { a: [0.84, 0.30], b: [0.42, 0.88], c: [0.45, 0.08] },
  { a: [0.84, 0.30], b: [0.42, 0.88], c: [0.52, 0.10] },
];
const MASK_W = 200, masks = [];
function maskOf(n) {
  if (masks[n]) return masks[n];
  const img = imgs[n]; if (!img || !img.naturalWidth) return null;
  const mw = MASK_W, mh = Math.round(MASK_W * img.naturalHeight / img.naturalWidth);
  const cv = document.createElement("canvas"); cv.width = mw; cv.height = mh;
  const cx = cv.getContext("2d", { willReadFrequently: true }); cx.drawImage(img, 0, 0, mw, mh);
  let d; try { d = cx.getImageData(0, 0, mw, mh).data; } catch { return null; }
  const a = new Uint8Array(mw * mh); for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3];
  return (masks[n] = { a, mw, mh });
}
// nearest solid point to (fx, fy), at least r mask cells inside the silhouette, between fx limits lo..hi
function snap(n, fx, fy, r, lo, hi) {
  const m = maskOf(n); if (!m) return [fx, fy];
  const { a, mw, mh } = m;
  const solid = (x, y) => { for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) { const X = x + i, Y = y + j; if (X < 0 || Y < 0 || X >= mw || Y >= mh || a[Y * mw + X] < 250) return false; } return true; };
  const x0 = Math.round(fx * mw), y0 = Math.round(fy * mh), xl = Math.ceil(lo * mw), xh = Math.floor(hi * mw);
  if (x0 >= xl && x0 <= xh && solid(x0, y0)) return [fx, fy];
  for (let d = 1; d < mw; d++) {
    let best = null, bd = 1e9;
    for (let j = -d; j <= d; j++) for (let i = -d; i <= d; i++) {
      if (Math.max(Math.abs(i), Math.abs(j)) !== d) continue;
      const x = x0 + i, y = y0 + j; if (x < xl || x > xh || y < 0 || y >= mh) continue;
      const dd = i * i + j * j; if (dd < bd && solid(x, y)) { bd = dd; best = [x, y]; }
    }
    if (best) return [best[0] / mw, best[1] / mh];
  }
  return [fx, fy];
}
const CARD_IMG = ["card-0", "card-1-front", "card-2", "card-3"];
const tierOf = (a) => TIER_MIN.reduce((t, m, i) => (a >= m ? i : t), -1);
const S = { amt: 2e6 };

// once the coin is live the sentence runs on its real fees and real holders; the example is gone
const REAL = { on: false, known: false, gpuHDay: 0, dayGpuH: 0, byHour: [], readAt: 0, weight: 0, usd: 0, minutes: 0, holders: 0 };
// known = the engine has said whether the coin is live. Until then no example is shown: it could be a page opened after
// launch while the engine restarts. A browser that saw the coin live keeps the last real numbers instead.
const SAVED = "vram.lastLive";
const mode = () => { document.documentElement.dataset.mode = !REAL.known ? "wait" : REAL.on ? "live" : "example"; }; // css: .ex and .re
function calc() {
  if (!REAL.known) { const tier = tierOf(S.amt); return { tier, card: Math.max(0, tier), hours: 0, wait: true }; }
  if (REAL.on) {
    const tier = tierOf(S.amt), you = S.amt >= MIN_HOLD ? S.amt * WEIGHT[Math.max(0, tier)] : 0, card = Math.max(0, tier);
    return { tier, card, hours: you > 0 ? (REAL.gpuHDay * you) / (REAL.weight + you) / FACTOR[card] : 0 };
  }
  const vol = num($("#aVol").value), fee = num($("#aFee").value) / 100, price = Math.max(0.01, num($("#aGpu").value));
  const held = Math.min(100, num($("#aHeld").value)) / 100;
  const pool = (vol * fee) / price; // 24 GB card-hours a day
  const tier = tierOf(S.amt);
  const you = S.amt >= MIN_HOLD ? S.amt * WEIGHT[Math.max(0, tier)] : 0;
  const share = you > 0 ? you / (SUPPLY * held + you) : 0;
  const card = Math.max(0, tier);
  return { tier, card, hours: (pool * share) / FACTOR[card] };
}

/* ---------------- odometer: every digit rolls on its own ---------------- */
function odo(el, text, { from } = {}) {
  const chars = [...text];
  const pattern = chars.map((c) => (/\d/.test(c) ? "d" : c)).join("");
  if (el.dataset.pat !== pattern) {
    el.dataset.pat = pattern;
    el.innerHTML = chars.map((c) => (/\d/.test(c)
      ? `<span class="d"><span>${"0123456789".split("").map((n) => `<i>${n}</i>`).join("")}</span></span>`
      : `<span class="c">${c}</span>`)).join("");
    if (!reduce && from !== false) el.offsetWidth; // start the new columns at 0, then roll
  }
  const cols = $$(".d > span", el);
  let k = 0;
  chars.forEach((c) => { if (/\d/.test(c)) { cols[k].style.transform = `translateY(-${+c * 10}%)`; k++; } });
}

/* ---------------- hero ---------------- */
const amt = $("#amt"), slide = $("#slide"), hoursEl = $("#hours");
const imgs = $$("#cardBox img");
let shownCard = -1, introDone = false, rate = 0;
const opened = performance.now();
slide.max = AMOUNTS.length - 1;
$$(".notches span").forEach((s) => s.style.setProperty("--i", +s.dataset.i / (AMOUNTS.length - 1)));
// the input is exactly as wide as its number (a hidden twin measures it), so no digit is ever clipped
const amtM = $("#amtM");
function fitAmt() { amtM.textContent = amt.value || "0"; amt.style.width = Math.ceil(amtM.getBoundingClientRect().width) + 2 + "px"; }
document.fonts?.ready.then(fitAmt);
// the rolling columns are clipped to the digits' own ink band (cap top to baseline), so no neighbour digit peeks out mid-roll
function clipBand() {
  const cs = getComputedStyle(hoursEl), F = parseFloat(cs.fontSize);
  const cx = document.createElement("canvas").getContext("2d");
  cx.font = `${cs.fontWeight} ${F}px ${cs.fontFamily}`;
  const m = cx.measureText("0123456789");
  const box = 0.86 * F, base = (box - (m.fontBoundingBoxAscent + m.fontBoundingBoxDescent)) / 2 + m.fontBoundingBoxAscent;
  const pad = 0.004 * F;
  const top = Math.max(0, base - m.actualBoundingBoxAscent - pad), bot = Math.max(0, box - (base + m.actualBoundingBoxDescent + pad));
  hoursEl.style.setProperty("--clip-t", (top / F).toFixed(4) + "em");
  hoursEl.style.setProperty("--clip-b", (bot / F).toFixed(4) + "em");
}
document.fonts?.ready.then(clipBand);

function setSlider() {
  let best = 0; AMOUNTS.forEach((a, i) => { if (Math.abs(a - S.amt) < Math.abs(AMOUNTS[best] - S.amt)) best = i; });
  slide.value = best;
  slide.style.setProperty("--p", (best / (AMOUNTS.length - 1)) * 100 + "%");
}

function render() {
  const r = calc(), c = CARD[r.card];
  const h = r.hours;
  const txt = r.wait ? "–" : h <= 0 ? "0" : h >= 24 ? "24" : h >= 10 ? fmt(h, 0) : fmt(h, 1);
  hoursEl.classList.toggle("wait", !!r.wait);
  if (introDone || reduce) odo(hoursEl, txt);
  $("#hoursSr").textContent = r.wait ? "some" : h <= 0 ? "no" : txt;
  $("#gbWord").textContent = c.gb;
  $("#gbA").textContent = c.gb.startsWith("8") ? "an" : "a";
  $("#why").textContent = r.card > 0 ? `${c.gb.startsWith("8") ? "An" : "A"} ${c.gb} card spends charge ${FACTOR[r.card]}× as fast as 24 GB.` : r.tier < 0 ? "" : "Charge is counted in 24 GB card hours.";
  rate = Math.min(24, h) / 24; // card-hours per hour of holding
  // callouts
  $("#coModel").textContent = c.model;
  $("#coGb").textContent = fmt(c.size, c.size % 1 ? 1 : 0);
  $("#coCap").textContent = c.cap;
  $("#coMeter").style.setProperty("--f", introDone || reduce ? c.size / c.cap : 0);
  $("#coLevel").textContent = r.tier < 0 ? "Below level 1" : `Level ${r.tier + 1}`;
  $("#coName").textContent = r.tier < 0 ? `Hold ${short(MIN_HOLD)} to charge` : c.name;
  $("#coClass").textContent = `${c.cls[0].toUpperCase()}${c.cls.slice(1)}, ready in about ${c.ready} min`;
  const next = TIER_MIN[r.tier + 1];
  $("#nextUp").textContent = r.tier < 0 ? `Hold ${short(MIN_HOLD)} $VRAM to start charging` : next ? `${short(next - S.amt)} more gets you the ${CARD[r.tier + 1].gb} card` : "Every card is yours. Your tokens count 1.5×";
  $$(".notches span").forEach((s, i) => s.classList.toggle("on", r.tier >= i));
  if (r.card !== shownCard) swapCard(r.card);
  // the rest of the page follows the hero
  $("#wBal").textContent = fmt(S.amt);
  $("#wLevel").textContent = r.tier < 0 ? "None yet" : `${r.tier + 1} · ${c.gb} card`;
  $("#actH").textContent = REAL.known && !REAL.on ? fmt(Math.min(24, h) * 7, 1) : fmt(REAL.dayGpuH, REAL.dayGpuH < 100 ? 1 : 0);
  $("#termR").textContent = `${c.ready} min`; $("#askModel").textContent = c.model; $("#saveRoom").textContent = `${SPACE[r.card]} GB`;
  $("#actCard").textContent = c.gb;
  $("#actKeep").textContent = KEEP[r.card];
  $("#bootImg").src = `art/cards/${CARD_IMG[r.card]}-sm.webp`;
  const ta = $("#tArt"); if (!ta.src.endsWith(`${CARD_IMG[r.card]}-sm.webp`)) ta.src = `art/cards/${CARD_IMG[r.card]}-sm.webp`;
  $("#blW").textContent = r.tier < 0 ? "Wallet read, no level yet" : `Wallet read, level ${r.tier + 1}`;
  $("#bl1").textContent = `Pulling ${c.model}`;
  $("#bootName").textContent = `Starting ${c.name} · ${c.gb}`;
  $("#bootEta").textContent = `Ready in about ${c.ready} minutes.`;
  $("#bl0").textContent = `Card found, ${c.cls}`;
  $("#bl2").textContent = `${c.model} on the card`;
  $("#memCap").textContent = c.cap; $("#memModel").textContent = `${c.model} · ${fmt(c.size, c.size % 1 ? 1 : 0)} GB`;
  $("#cmModel").textContent = c.model;
  $("#saveCap").textContent = SPACE[r.card];
  const mb = $(".st2 .mem-bar"); mb.style.setProperty("--n", Math.min(c.cap, 80)); mb.style.setProperty("--k", Math.max(1, Math.round(Math.min(c.cap, 80) * c.size / c.cap)));
  const perks = $(".perks"); perks.dataset.on = r.tier < 0 ? "-1" : r.tier;
  $$(".lu").forEach((l) => l.classList.toggle("on", +l.dataset.l === r.tier));
  placePin(r.tier);
  heatBuilt && buildHeat();
}

function swapCard(n) {
  const prev = imgs.find((i) => i.classList.contains("on"));
  const next = imgs[n];
  shownCard = n;
  if (prev && prev !== next) { prev.classList.remove("on"); prev.classList.add("out"); setTimeout(() => prev.classList.remove("out"), 320); }
  const go = () => { next.classList.add("on"); drawLeaders(true); };
  if (next.complete && next.naturalWidth) go(); else { next.loading = "eager"; next.addEventListener("load", go, { once: true }); }
}

// callout leaders: an elbow from the part on the card to the nearest edge of its tag
const svg = $("#leaders"), stage = $("#stage");
function drawLeaders(animate) {
  if (getComputedStyle(svg).display === "none") return;
  const img = imgs[shownCard]; if (!img || !img.naturalWidth) return;
  const cb = $("#cardBox");
  const bw = img.offsetWidth, bh = img.offsetHeight, ar = img.naturalWidth / img.naturalHeight;
  let w = bw, h = bh;
  if (w / h > ar) w = h * ar; else h = w / ar;
  const [px, py] = getComputedStyle(img).objectPosition.split(" ").map((v) => parseFloat(v) / 100);
  const box = { x: cb.offsetLeft + img.offsetLeft + (bw - w) * px, y: cb.offsetTop + img.offsetTop + (bh - h) * py, w, h };
  // keep every dot on screen: the stage can run past the viewport on phones
  const sl = stage.getBoundingClientRect().left, vis = (x) => (x - (sl + box.x)) / box.w;
  const lo = Math.max(0, vis(14)), hi = Math.min(1, vis(innerWidth - 14));
  const r = Math.max(2, Math.ceil(12 / (box.w / MASK_W)));
  const out = [];
  ["a", "b", "c"].forEach((k, i) => {
    const el = $(`.co-${k}`);
    if (getComputedStyle(el).display === "none") return;
    const [fx, fy] = snap(shownCard, ...ANCHOR[shownCard][k], r, lo, hi);
    const ax = Math.round(box.x + fx * box.w), ay = Math.round(box.y + fy * box.h);
    const L = el.offsetLeft, R = L + el.offsetWidth, T = el.offsetTop, Bt = T + el.offsetHeight;
    let d;
    if (ax < L) d = `M${ax} ${ay}V${Math.round((T + Bt) / 2)}H${L}`;
    else if (ax > R) d = `M${ax} ${ay}V${Math.round((T + Bt) / 2)}H${R}`;
    else if (ay > Bt) d = `M${ax} ${ay}V${Bt}`;
    else d = `M${ax} ${ay}V${T}`;
    out.push(`<path data-k="${k}" d="${d}" style="--dl:${(i * 0.12).toFixed(2)}s"/><circle cx="${ax}" cy="${ay}" r="4.5" style="--dl:${(i * 0.12).toFixed(2)}s"/><circle class="pt" cx="${ax}" cy="${ay}" r="1.6" style="--dl:${(i * 0.12).toFixed(2)}s"/>`);
  });
  svg.classList.remove("drawn");
  svg.innerHTML = out.join("");
  $$("path", svg).forEach((p) => p.style.setProperty("--len", Math.ceil(p.getTotalLength()) + 1));
  if (!animate || reduce) { svg.classList.add("drawn"); return; }
  svg.getBoundingClientRect();
  setTimeout(() => svg.classList.add("drawn"), 420);
}
let rz; addEventListener("resize", () => { clearTimeout(rz); rz = setTimeout(() => { fitAmt(); clipBand(); drawLeaders(false); placePin(calc().tier); if (!splitting) { stripsReady = false; strips.innerHTML = ""; prebuild(); } }, 120); });

// inputs
amt.addEventListener("input", () => {
  const caret = amt.selectionStart ?? amt.value.length;
  const digitsBefore = amt.value.slice(0, caret).replace(/\D/g, "").length;
  S.amt = Math.min(SUPPLY, Math.floor(num(amt.value)));
  const out = amt.value.replace(/\D/g, "") === "" ? "" : fmt(S.amt);
  amt.value = out;
  let pos = 0, seen = 0;
  while (pos < out.length && seen < digitsBefore) { if (/\d/.test(out[pos])) seen++; pos++; }
  amt.setSelectionRange(pos, pos);
  fitAmt(); setSlider(); render();
});
amt.addEventListener("blur", () => { amt.value = fmt(S.amt); fitAmt(); });
amt.addEventListener("keydown", (e) => { if (e.key === "Enter") amt.blur(); });
amt.addEventListener("focus", () => amt.select());
slide.addEventListener("input", () => { S.amt = AMOUNTS[+slide.value]; amt.value = fmt(S.amt); fitAmt(); setSlider(); render(); });

// assumptions: visible summary, editable panel
const asBtn = $("#asBtn"), asPanel = $("#asPanel");
const asOpen = (o) => { asPanel.hidden = !o; asBtn.setAttribute("aria-expanded", o); $("#hero").classList.toggle("as-open", o); if (o) $("#aVol").focus(); };
asBtn.addEventListener("click", () => asOpen(asPanel.hidden));
document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !asPanel.hidden) { asOpen(false); asBtn.focus(); } });
document.addEventListener("click", (e) => { if (!asPanel.hidden && !e.target.closest(".assume")) asOpen(false); });
$$("#asPanel input").forEach((i) => i.addEventListener("input", () => {
  if (REAL.on) return;
  $("#asSum").textContent = `$${short(num($("#aVol").value))} daily volume, ${fmt(num($("#aFee").value), 2)}% fees, $${fmt(num($("#aGpu").value), 2)} a GPU hour, ${fmt(num($("#aHeld").value))}% held by\u00a0others`;
  render();
}));

// card time charged since the page opened, at the rate above; the story wallet counts down to the next 60 s read
setInterval(() => {
  const el = Math.floor((performance.now() - opened) / 1000) % 60;
  $("#wNext").textContent = `in ${60 - el} s`;
  const bar = $("#wNextBar");
  if (el === 0) { bar.style.transition = "none"; bar.style.setProperty("--f", 0); bar.offsetWidth; bar.style.transition = ""; }
  else bar.style.setProperty("--f", (el / 60).toFixed(3));
  const s = Math.round(rate * ((performance.now() - opened) / 1000));
  $("#wLast").textContent = !REAL.readAt ? "Every 60 s" : ((n) => (n < 5 ? "just now" : n < 90 ? `${n} s ago` : `${Math.round(n / 60)} min ago`))(Math.max(0, Math.round((Date.now() - REAL.readAt) / 1000)));
  $("#coSince").textContent = !REAL.known ? "Checking" : rate > 0 ? `${Math.floor(s / 60)} m ${String(s % 60).padStart(2, "0")} s` : "Nothing yet";
}, 1000);

// a little depth: the card and the number move apart under the pointer
if (!reduce && matchMedia("(pointer: fine)").matches) {
  let tx = 0, ty = 0, cx = 0, cy = 0, raf = 0;
  const cb = $("#cardBox"), big = $(".s2");
  addEventListener("pointermove", (e) => {
    if (scrollY > innerHeight) return;
    tx = (e.clientX / innerWidth - 0.5); ty = (e.clientY / innerHeight - 0.5);
    if (!raf) raf = requestAnimationFrame(loop);
  });
  function loop() {
    cx += (tx - cx) * 0.08; cy += (ty - cy) * 0.08;
    cb.style.transform = `translate(${(cx * 10).toFixed(2)}px, ${(cy * 6).toFixed(2)}px)`;
    big.style.transform = `translate(${(-cx * 5).toFixed(2)}px, ${(-cy * 3).toFixed(2)}px)`;
    raf = Math.abs(tx - cx) + Math.abs(ty - cy) > 0.001 ? requestAnimationFrame(loop) : 0;
  }
}

// the line under the hero: the example's assumptions before launch, the real pace after, and honest words in between
const EXAMPLE_NOTE = $("#amtNote").innerHTML;
function heroNote(late) {
  const was = document.documentElement.dataset.mode; mode(); if (was && was !== document.documentElement.dataset.mode) go(step); // the window starts its step over with what is true now
  const n = $("#amtNote");
  if (REAL.known && !REAL.on) { n.innerHTML = EXAMPLE_NOTE; asBtn.hidden = false; return; }
  if (!asPanel.hidden) asOpen(false);
  asBtn.hidden = true;
  n.textContent = !REAL.known ? "Checking the live numbers."
    : late ? `Last real numbers, from ${ago(late)}. The engine can't be reached right now.`
    : REAL.usd > 0
      ? `Live, at the pace of the last ${REAL.minutes >= 60 ? "hour" : `${REAL.minutes} minutes`}: $${fmt(REAL.usd, REAL.usd < 100 ? 2 : 0)} of creator fees, ${fmt(REAL.holders)} ${REAL.holders === 1 ? "wallet" : "wallets"} charging. It moves with every trade.`
      : "Live. The number starts moving with the first trades.";
}

// intro: the number rolls up from zero, the card slides in and settles, the callouts draw to it
async function intro() {
  setSlider(); fitAmt();
  await Promise.race([document.fonts.ready, wait(1200)]);
  await Promise.race([firstLook, wait(1500)]); // know whether the coin is live before the number rolls, so no example flashes by
  if (!REAL.known) heroNote();
  $("#amtNote").removeAttribute("data-wait");
  if (reduce) { introDone = true; render(); $$(".co").forEach((c) => c.classList.add("in")); drawLeaders(false); return; }
  odo(hoursEl, "0.0", { from: false });
  render();
  await wait(120);
  introDone = true;
  render();
  await wait(650);
  $$(".co").forEach((c, i) => setTimeout(() => c.classList.add("in"), i * 110));
  drawLeaders(true);
}

/* ---------------- levels: the pin ---------------- */
function placePin(tier) {
  const pin = $("#pin"), lu = $(`.lu[data-l="${tier}"]`);
  if (!lu || tier < 0) { pin.style.opacity = 0; return; }
  const L = $("#lineup").getBoundingClientRect(), r = lu.getBoundingClientRect();
  pin.style.opacity = 1;
  pin.style.setProperty("--x", r.left - L.left + r.width / 2 + "px");
  pin.style.top = r.top - L.top - 40 + "px";
}

/* ---------------- story: five words drive one window ---------------- */
const DUR = [5200, 6800, 7600, 8600, 6400];
const words = $$(".words button"), panels = $$(".st");
const CAPS = ["Your wallet", "Your charge", "Starting your card", "Chat on your card", "Card stopped"];
let step = 0, paused = reduce, visible = false, t0 = 0, held = 0, timers = [], rafS = 0;
const later = (fn, ms) => timers.push(setTimeout(fn, ms));
function go(i, user) {
  timers.forEach(clearTimeout); timers = [];
  step = (i + panels.length) % panels.length;
  words.forEach((w, k) => {
    w.setAttribute("aria-selected", k === step); w.tabIndex = k === step ? 0 : -1;
    w.classList.toggle("done", k < step);
    w.querySelector("b").style.setProperty("--p", k < step ? 1 : 0);
  });
  panels.forEach((p, k) => { p.hidden = k !== step; p.classList.toggle("on", k === step); });
  $("#winCap").textContent = CAPS[step];
  $(".story-world").dataset.step = step;
  t0 = performance.now(); held = 0;
  ENTER[step](paused || reduce);
  if (user) words[step].focus();
}
function tick(now) {
  rafS = 0;
  if (!paused && visible) {
    const p = Math.min(1, (now - t0) / DUR[step]);
    words[step].querySelector("b").style.setProperty("--p", p.toFixed(4));
    if (p >= 1) go(step + 1);
  }
  if (visible) rafS = requestAnimationFrame(tick);
}
function setPaused(p) {
  if (p === paused) return;
  paused = p;
  const pp = $("#pp");
  pp.classList.toggle("paused", p); pp.querySelector("span").textContent = p ? "Play" : "Pause";
  pp.setAttribute("aria-label", p ? "Play the steps" : "Pause the steps");
  if (p) held = performance.now() - t0; else { t0 = performance.now() - held; ENTER[step](false); }
}
$("#pp").addEventListener("click", () => setPaused(!paused));
words.forEach((w, i) => {
  w.addEventListener("click", () => go(i, true));
  w.addEventListener("keydown", (e) => {
    const d = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (d) { e.preventDefault(); go(step + d, true); }
  });
});
new IntersectionObserver(([e]) => {
  visible = e.isIntersecting;
  if (visible) { t0 = performance.now() - held; if (!rafS) rafS = requestAnimationFrame(tick); }
  else held = performance.now() - t0;
}, { threshold: 0.35 }).observe($("#story"));

// step 2: the heatmap of your charge by hour (Example, shaped like a trading day), with a tooltip that walks
let heatBuilt = false, heatVals = [];
const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"], DAYL = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
function rnd(seed) { return () => ((seed = (seed * 16807) % 2147483647) / 2147483647); }
function buildHeat() {
  const g = $("#heat");
  if (!heatBuilt) { g.innerHTML = DAYS.map((d) => `<span>${d}</span>` + "<i></i>".repeat(24)).join(""); heatBuilt = true; }
  const paint = (rel) => $$("i", g).forEach((c, k) => c.style.setProperty("--a", (0.07 + 0.93 * rel(k)).toFixed(3)));
  if (REAL.on || !REAL.known) { // what the engine really handed out, in your own time zone
    heatVals = Array(168).fill(0);
    for (const x of REAL.byHour) { const t = new Date(x.at); heatVals[((t.getDay() + 6) % 7) * 24 + t.getHours()] += x.gpuH; }
    const max = Math.max(...heatVals); return paint((k) => (max > 0 ? Math.sqrt(heatVals[k] / max) : 0));
  }
  const r = rnd(7), week = Math.min(24, calc().hours) * 7, raw = [];
  for (let d = 0; d < 7; d++) for (let h = 0; h < 24; h++) {
    const v = 0.35 + Math.exp(-((h - 15) ** 2) / 14) + 0.55 * Math.exp(-((h - 21) ** 2) / 6) + (d >= 5 ? -0.12 : 0.06 * d) + r() * 0.35;
    raw.push(Math.max(0.05, v));
  }
  const sum = raw.reduce((a, b) => a + b, 0), max = Math.max(...raw);
  heatVals = raw.map((v) => (v / sum) * week);
  paint((k) => Math.pow(raw[k] / max, 2.2));
}
const WALK = [[3, 20], [1, 14], [5, 21], [0, 9], [3, 15]];
const walk = () => (REAL.known && !REAL.on ? WALK : heatVals.map((v, k) => [v, k]).filter(([v]) => v > 0).sort((a, b) => b[0] - a[0]).slice(0, 5).map(([, k]) => [Math.floor(k / 24), k % 24])); // live: the fullest hours
function tipTo(at) {
  const g = $("#heat"), cells = $$("i", g), tip = $("#tip"); cells.forEach((c) => c.classList.remove("hot"));
  tip.style.display = at ? "" : "none"; if (!at) return; // nothing handed out yet
  const [d, h] = at, cell = cells[d * 24 + h]; cell.classList.add("hot");
  const day = heatVals.slice(d * 24, d * 24 + 24).reduce((a, b) => a + b, 0), v = heatVals[d * 24 + h];
  $("#tipH").textContent = `${DAYS[d]} ${h % 12 || 12} ${h < 12 ? "am" : "pm"}`;
  $("#tipV").textContent = `+${fmt(v, 2)} h`;
  $("#tipS").textContent = `${fmt(day > 0 ? (v / day) * 100 : 0, 1)}% of ${DAYL[d]}`;
  const H = $(".heat").getBoundingClientRect(), c = cell.getBoundingClientRect();
  const tw = tip.offsetWidth, th = tip.offsetHeight;
  const x = Math.max(0, Math.min(H.width - tw, c.left - H.left + c.width / 2 - tw / 2));
  tip.style.setProperty("--tx", x + "px"); const up = c.top - H.top - th - 10; // the top row has no room above it, so the tip drops below the cell
  tip.style.setProperty("--ty", (d < 2 ? c.bottom - H.top + 10 : up) + "px");
}
const ANSWER = "Supply and vesting add up to 100%. One thing doesn’t: the team share is 12% in the table and 15% in the text.";
const ENTER = [
  () => {},
  (still) => {
    buildHeat();
    const w = walk(); requestAnimationFrame(() => tipTo(w[0]));
    if (!still) w.slice(1).forEach((c, i) => later(() => tipTo(c), 1150 * (i + 1)));
  },
  (still) => {
    const lis = $$("#bootLog li"), c = CARD[calc().card];
    const memNow = $("#memNow"), bar = $("#memBar"), pct = $("#blPct"), pull = lis[3], tt = $("#termT");
    const done = () => { lis.forEach((l) => l.classList.add("in")); pull.classList.add("done"); pct.textContent = `${fmt(c.size, c.size % 1 ? 1 : 0)} GB`; memNow.textContent = fmt(c.size, 1); bar.style.setProperty("--f", c.size / c.cap); tt.textContent = "4:12"; };
    if (still || !REAL.known || REAL.on) return done(); // the clock and the download are an example too
    lis.forEach((l) => l.classList.toggle("in", false)); pull.classList.toggle("done", false); bar.style.setProperty("--f", 0); memNow.textContent = "0.0"; pct.textContent = "0%"; tt.textContent = "0:00";
    [0, 1, 2, 3].forEach((k) => later(() => lis[k].classList.add("in"), 200 + k * 420));
    const start = 1700, dur = 3200, t = performance.now() + start;
    later(() => {
      const f = (now) => {
        const k = Math.max(0, Math.min(1, (now - t) / dur)), e = 1 - Math.pow(1 - k, 2);
        memNow.textContent = fmt(c.size * e, 1); bar.style.setProperty("--f", ((c.size / c.cap) * e).toFixed(4));
        pct.textContent = `${Math.round(e * 100)}%`;
        const sec = Math.round(e * 240 + 12); tt.textContent = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, "0")}`;
        if (k < 1 && step === 2) requestAnimationFrame(f); else if (k >= 1) { pull.classList.add("done"); pct.textContent = `${fmt(c.size, c.size % 1 ? 1 : 0)} GB`; }
      };
      requestAnimationFrame(f);
    }, start);
    [4, 5, 6].forEach((k, n) => later(() => lis[k].classList.add("in"), start + dur + 200 + n * 450));
  },
  (still) => {
    const a = $("#ans"), t1 = $("#tool"), t2 = $("#tool2"), t3 = $("#tool3"), out = $("#out"), cites = $("#cites"), os = $("#outS");
    if (still) { [t1, t2, t3, out, cites].forEach((x) => x.classList.add("in")); a.textContent = ANSWER; os.textContent = "output"; return; }
    [t1, t2, t3, out, cites].forEach((x) => x.classList.toggle("in", false)); a.innerHTML = '<span class="cur"></span>';
    os.textContent = "queued";
    later(() => t1.classList.add("in"), 600);
    later(() => (os.textContent = "running"), 1000);
    later(() => t2.classList.add("in"), 1400);
    later(() => { out.classList.add("in"); os.textContent = "output"; }, 1800);
    later(() => t3.classList.add("in"), 2200);
    let k = 0;
    const type = () => { k = Math.min(ANSWER.length, k + 2); a.innerHTML = `${ANSWER.slice(0, k)}<span class="cur"></span>`; if (k < ANSWER.length) later(type, 30); else { later(() => cites.classList.add("in"), 250); later(() => (a.textContent = ANSWER), 900); } };
    later(type, 2700);
  },
  (still) => {
    const s = $("#stamp"), rows = $$("#tree li").filter((x) => still || x.offsetParent), win = $("#win");
    if (still) { rows.forEach((r) => r.classList.add("in")); s.classList.toggle("open", false); s.classList.add("hit"); return; }
    rows.forEach((r) => r.classList.toggle("in", false)); s.classList.toggle("hit", false); s.classList.add("open"); win.classList.toggle("thud", false);
    rows.forEach((r, n) => later(() => r.classList.add("in"), 250 + n * 160));
    const at = 250 + rows.length * 160 + 300;
    later(() => { s.classList.toggle("open", false); void s.offsetWidth; s.classList.add("hit"); }, at);
    later(() => win.classList.add("thud"), at + 220);
  },
];

/* ---------------- buy time: hold to split the ticket ---------------- */
const ticket = $("#ticket"), tR = $("#tR"), strips = $("#strips"), holdBtn = $("#hold"), holdN = $("#holdN");
const HOLD_NOTE = holdN.textContent;
let holdT = 0, splitting = false, splitRun = 0, splitAnims = [], stripsReady = false;
function placeStrips() {
  stripsReady = true;
  const T = ticket.getBoundingClientRect(), R = tR.getBoundingClientRect();
  Object.assign(strips.style, { left: R.left - T.left + "px", top: R.top - T.top + "px", width: R.width + "px", height: R.height + "px", right: "auto", bottom: "auto" });
  const n = 14, w = R.width;
  const clone = tR.outerHTML.replace(' id="tR"', "");
  strips.innerHTML = Array.from({ length: n }, (_, i) => `<div style="left:${(i * w) / n}px;width:${w / n + 0.6}px">${clone.replace('class="t-half t-r"', `class="t-half t-r cl" style="left:${(-i * w) / n}px;width:${w}px"`)}</div>`).join("");
}
// put the ticket back together at once, cancelling whatever is still running
function resetSplit() {
  splitRun++; splitAnims.forEach((a) => a.cancel()); splitAnims = [];
  ticket.classList.remove("split"); strips.innerHTML = ""; stripsReady = false; splitting = false;
}
const prebuild = () => (window.requestIdleCallback || setTimeout)(() => { if (!splitting && !stripsReady) placeStrips(); });
async function split() {
  if (splitting) resetSplit();
  const run = ++splitRun;
  splitting = true;
  if (!stripsReady) placeStrips();
  ticket.classList.add("split");
  holdN.textContent = "Half rents the card. Half is set aside to buy $VRAM and burn it. Each burn posts here with its Solscan link.";
  const parts = $$(":scope > div", strips);
  splitAnims = parts.map((p, i) => p.animate([
    { transform: "none", opacity: 1 },
    { transform: `translateY(${70 + ((i * 37) % 90)}px) rotate(${(i % 2 ? 1 : -1) * (3 + ((i * 13) % 9))}deg)`, opacity: 0 },
  ], { duration: 950, delay: 120 + i * 38, easing: "cubic-bezier(.55,0,.85,.4)", fill: "forwards" }));
  try { await Promise.all(splitAnims.map((a) => a.finished)); } catch { return; } // cancelled by a new hold
  await wait(1500); if (run !== splitRun) return;
  ticket.classList.remove("split");
  strips.innerHTML = ""; stripsReady = false;
  await wait(700); if (run !== splitRun) return;
  holdN.textContent = HOLD_NOTE;
  splitting = false;
  prebuild();
}
function holdStart(e) {
  if (e && e.type === "keydown") { if (e.repeat || (e.key !== " " && e.key !== "Enter")) return; e.preventDefault(); }
  // holding again mid-split never gets ignored: the ticket snaps back whole and this hold starts fresh
  if (splitting) { resetSplit(); holdN.textContent = HOLD_NOTE; }
  holdBtn.classList.add("down");
  clearTimeout(holdT);
  holdT = setTimeout(() => { holdBtn.classList.remove("down"); split(); }, reduce ? 0 : 900);
}
function holdEnd() {
  if (!holdBtn.classList.contains("down")) return;
  holdBtn.classList.remove("down"); clearTimeout(holdT);
  if (!splitting) { holdN.textContent = "Keep holding to split it."; setTimeout(() => !splitting && (holdN.textContent = HOLD_NOTE), 1800); }
}
holdBtn.addEventListener("pointerdown", (e) => { holdBtn.setPointerCapture?.(e.pointerId); holdStart(e); });
["pointerup", "pointercancel", "lostpointercapture"].forEach((t) => holdBtn.addEventListener(t, holdEnd));
holdBtn.addEventListener("keydown", holdStart);
holdBtn.addEventListener("keyup", (e) => { if (e.key === " " || e.key === "Enter") holdEnd(); });
holdBtn.addEventListener("click", (e) => e.preventDefault());
holdBtn.addEventListener("contextmenu", (e) => e.preventDefault());
// play it once on its own when it comes into view, so a scroller sees what holding does
if (!reduce) {
  const io = new IntersectionObserver(([e]) => {
    if (!e.isIntersecting) return;
    io.disconnect();
    setTimeout(() => { if (holdBtn.classList.contains("down") || splitting) return; holdBtn.classList.add("down"); holdT = setTimeout(() => { holdBtn.classList.remove("down"); split(); }, 900); }, 500);
  }, { threshold: 0.7 });
  io.observe(ticket);
}
// build the strips before the ticket arrives, so the split never stalls a scroll
new IntersectionObserver(([e], o) => { if (e.isIntersecting) { o.disconnect(); prebuild(); } }, { rootMargin: "600px 0px" }).observe(ticket);

/* ---------------- proof: one pulse runs the money path and lights each pad ---------------- */
const pulse = $(".tr-pulse"), pads = $$(".pads li");
// the pulse path has pathLength 1000; each pad sits at its column centre along the trace
const PAD_AT = [91, 336, 582, 828, 1073].map((x) => {
  const segs = [[0, 216], [216, 445], [445, 674], [674, 904], [904, 1120]], rise = 48, total = 1120 + 4 * rise;
  let len = 0;
  for (const [a, b] of segs) { if (x <= b) return ((len + x - a) / total) * 1000; len += b - a + rise; }
  return 1000;
});
const PERIOD = 4200, HEAD = 70;
if (!reduce && pulse.animate) {
  const anim = pulse.animate([{ strokeDashoffset: HEAD }, { strokeDashoffset: -1000 }], { duration: PERIOD, iterations: Infinity, easing: "linear" });
  let rafP = 0;
  const lit = () => {
    const head = (((anim.currentTime || 0) % PERIOD) / PERIOD) * (1000 + HEAD);
    pads.forEach((p, i) => p.classList.toggle("lit", head >= PAD_AT[i] && head < PAD_AT[i] + 260));
    rafP = requestAnimationFrame(lit);
  };
  new IntersectionObserver(([e]) => {
    if (e.isIntersecting) { anim.play(); if (!rafP) rafP = requestAnimationFrame(lit); }
    else { anim.pause(); cancelAnimationFrame(rafP); rafP = 0; }
  }).observe($(".trace"));
}

/* ---------------- nav ---------------- */
const nav = $("#nav"), links = $$(".nav-links a");
const topMark = Object.assign(document.createElement("div"), { className: "top-mark" }); topMark.setAttribute("aria-hidden", "true");
document.body.prepend(topMark);
new IntersectionObserver(([e]) => nav.classList.toggle("scrolled", !e.isIntersecting)).observe(topMark);
const ioNav = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) links.forEach((a) => a.classList.toggle("on", a.getAttribute("href") === `#${e.target.id}`)); }), { rootMargin: "-45% 0px -50% 0px" });
["hero", "story", "levels", "buy", "proof", "rules", "end"].forEach((id) => ioNav.observe(document.getElementById(id)));

/* ---------------- contract + app link ---------------- */
let tt;
const toast = (msg) => { const t = $("#toast"); t.textContent = msg; t.hidden = false; clearTimeout(tt); tt = setTimeout(() => (t.hidden = true), 2400); };
// The contract and X link come from the engine (TOKEN_MINT / X_URL on Railway). The engine keeps the contract
// back until the pump.fun curve is on chain, so this asks every 5 s until it is there, and at once when somebody comes back to the tab.
let CA = "";
const engine = (p) => fetch(API + p, { signal: AbortSignal.timeout(12000) }).then((r) => { if (!r.ok) throw new Error(`Error ${r.status}`); return r.json(); }); // an error with words in it is no answer either
function showLaunch({ contract, x } = {}) {
  if (x && /^https:\/\//.test(x)) ["#caX", "#footX"].forEach((s) => { const a = $(s); a.href = x; a.hidden = false; });
  if (!contract || CA) return;
  CA = contract;
  if (!REAL.on) loadLive(); // live now: the example leaves the page at once
  $("#caAddr").textContent = CA;
  $("#caSt").innerHTML = '<i class="dot on"></i>Live on pump.fun';
  const scan = $("#caScan"); scan.href = `https://solscan.io/token/${CA}`; scan.classList.remove("is-off"); scan.removeAttribute("aria-disabled");
  const cp = $("#caCopy"); cp.disabled = false;
  cp.addEventListener("click", async () => { try { await navigator.clipboard.writeText(CA); cp.textContent = "Copied"; setTimeout(() => (cp.textContent = "Copy"), 1600); } catch { toast(CA); } });
  $$("[data-ca-short]").forEach((el) => (el.innerHTML = `<i class="dot on"></i><span>$VRAM ${CA.slice(0, 4)}…${CA.slice(-4)}</span>`));
}
let polling = 0;
async function pollLaunch() {
  clearTimeout(polling); let l = {};
  try { l = await engine("/api/launch"); showLaunch(l); } catch { /* engine not reachable: what is there stays */ }
  clearTimeout(polling); if (!CA || !l.x) polling = setTimeout(pollLaunch, CA ? 15000 : 5000);
}
pollLaunch();
document.addEventListener("visibilitychange", () => { if (!document.hidden) { if (!CA) pollLaunch(); loadLive(); } });
const appUrl = new URL("app.html", location.href).href;
$("#urlText").textContent = appUrl.replace(/^https?:\/\//, "").replace(/^[^/]*github\.io\//, "");
$("#urlPill").addEventListener("click", async () => {
  const b = $("#urlPill");
  try { await navigator.clipboard.writeText(appUrl); } catch { toast(appUrl); return; }
  b.classList.add("ok"); b.setAttribute("aria-label", "App link copied");
  setTimeout(() => { b.classList.remove("ok"); b.setAttribute("aria-label", "Copy the app link"); }, 1800);
});

/* ---------------- live data from the engine (empty states until it reports) ---------------- */
const ago = (t) => { const s = (Date.now() - new Date(t).getTime()) / 1000; return s < 90 ? "just now" : s < 5400 ? `${Math.round(s / 60)} m ago` : s < 129600 ? `${Math.round(s / 3600)} h ago` : `${Math.round(s / 86400)} d ago`; };
const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const LIVE = { at: 0, live: false, down: false };
function liveLabel() {
  if (!LIVE.live) return; // before launch the header keeps "Starts at launch"
  const s = Math.max(0, Math.round((Date.now() - LIVE.at) / 1000));
  const ago = s < 5 ? "just now" : s < 60 ? `${s} s ago` : `${Math.floor(s / 60)} min ago`;
  const el = $("#lgLive");
  el.dataset.st = LIVE.down ? "down" : "live";
  el.innerHTML = LIVE.down ? `<i class="dot off"></i>Can't reach the engine · last update ${ago}` : `<i class="dot on"></i>Live · updated ${ago}`;
}
setInterval(liveLabel, 1000);
const seenRows = new Set();
let firstRows = true, again = 0;
/** The totals, the burns and the prices: from the engine, or the last real ones while it can't be reached. */
function totals(st, t) {
  const d = (n) => ({ minimumFractionDigits: n, maximumFractionDigits: n });
  roll($("#tSess"), t.sessions || 0, d(0));
  roll($("#tGpu"), +(t.gpuH || 0).toFixed(1), d(1));
  roll($("#tPaid"), +(t.paidUsd || 0).toFixed(2), d(2), { prefix: "$" });
  roll($("#tClaims"), t.claims || 0, d(0));
  roll($("#tBurns"), t.burns || 0, d(0));
  const b = st.burn || {};
  if (b.burnedTokens > 0) {
    odo($("#burnBig"), b.burnedTokens >= 1e6 ? `${fmt(b.burnedTokens / 1e6, 2)}M` : fmt(b.burnedTokens));
    $("#burnSub").textContent = `${fmt(b.burns)} ${b.burns === 1 ? "burn" : "burns"} so far.${b.owedSol > 0 ? ` ${fmt(b.owedSol, 3)} SOL set aside for the next one.` : ""}`;
  } else if (b.owedSol > 0) $("#burnSub").textContent = `Nothing burned yet. ${fmt(b.owedSol, 3)} SOL is set aside for the first burn.`;
  roll($("#bnSol"), +(b.burnedSol || 0).toFixed(2), d(2));
  roll($("#bnHours"), Math.round(b.boughtHours || 0), d(0));
  const usd = st.topups?.usdPerHour, disc = (st.perks || []).map((x) => x.discount || 0);
  if (usd?.length) $$("#prices li b").forEach((el, i) => { roll(el, +(usd[i] * (1 - (i ? disc[i] || 0 : 0))).toFixed(2), d(2), { prefix: "$", suffix: " an hour" }); el.classList.add("v"); });
  if (st.treasury) $("#padT").innerHTML = `Public wallet <a class="link" href="https://solscan.io/account/${encodeURIComponent(st.treasury)}" target="_blank" rel="noopener">${esc(st.treasury.slice(0, 4))}…${esc(st.treasury.slice(-4))}</a>`;
}
async function loadLive() {
  try {
    const [st, lg] = await Promise.all([engine("/api/stats"), engine("/api/log")]);
    if (typeof st.live !== "boolean") throw new Error("not the engine");
    const t = lg.totals || {}, on = st.live || !!st.mint; // an address that is out counts, too, even when the engine misses a key
    LIVE.at = Date.now(); LIVE.down = false; LIVE.live ||= on; liveLabel();
    if (on) {
      Object.assign(REAL, { on: true, known: true, gpuHDay: (st.pace?.gpuHPerHour || 0) * 24, dayGpuH: st.dayPoolGpuH || 0, byHour: st.byHour || [], readAt: st.lastTickAt ? Date.parse(st.lastTickAt) : 0, weight: st.weight || 0, usd: st.pace?.feesUsd || 0, minutes: st.pace?.minutes || 0, holders: st.holders || 0 });
      heroNote();
      try { if (st.mint) localStorage.setItem(SAVED, JSON.stringify({ at: LIVE.at, real: REAL, mint: st.mint, x: st.x, t, st: { burn: st.burn, topups: st.topups, perks: st.perks, treasury: st.treasury } })); } catch { /* private window */ }
      render(); showLaunch({ contract: st.mint, x: st.x });
    } else if (!REAL.known) { REAL.known = true; try { localStorage.removeItem(SAVED); } catch { /* private window */ } heroNote(); render(); }
    totals(st, t);
    const sig = (x) => (x ? `${x.slice(0, 4)}…${x.slice(-4)}` : "-");
    const rows = [
      ...(lg.sessions || []).map((s) => ({ at: s.at, cells: [s.wallet, s.card, { workspace: "Your AI", jupyter: "Jupyter", ssh: "SSH" }[s.tool] || s.tool, s.running ? "running" : fmt(s.minutes), `$${fmt(s.cost, 2)}`, s.machineId || "-"] })),
      ...(lg.topups || []).map((u) => ({ at: u.at, tx: u.sig, cells: [u.wallet, u.card, `Bought ${fmt(u.hours)} h`, fmt(u.hours * 60), `${fmt(u.sol, 4)} SOL`, sig(u.sig)] })),
      ...(lg.burns || []).map((x) => ({ at: x.at, tx: x.burn_sig || x.buy_sig, cells: ["Treasury", "-", x.burn_sig ? `Burned ${fmt(x.tokens)} $VRAM` : "Bought back, burning", "-", `${fmt(x.sol, 4)} SOL`, sig(x.burn_sig || x.buy_sig)] })),
      ...(lg.claims || []).slice(0, 3).map((x) => ({ at: x.at, tx: x.sig, cells: ["Creator", "-", "Claimed creator fees", "-", `${fmt(Number(x.sol), 4)} SOL`, sig(x.sig)] })), // the newest three: there can be one a minute, and they'd push everything else out
    ].sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, 20);
    const last = rows.find((r) => r.tx && !/^mock/.test(r.tx));
    if (last) {
      $("#rcptSig").textContent = `${last.tx.slice(0, 6)}…${last.tx.slice(-6)} · ${ago(last.at)}`;
      const l = $("#rcptLink"); l.href = `https://solscan.io/tx/${encodeURIComponent(last.tx)}`; l.classList.toggle("is-off", false); l.removeAttribute("aria-disabled");
    }
    if (rows.length) {
      $("#logEmpty")?.remove();
      $$(".ledger .tr.row").forEach((r) => r.remove());
      const table = $(".ledger .table");
      let fresh = 0;
      rows.forEach((r) => {
        // a row slides in only the first time it appears after the page loaded; a refresh doesn't replay the list
        const key = `${r.at}|${r.cells.join("|")}`, isNew = !firstRows && !seenRows.has(key);
        seenRows.add(key);
        const d = document.createElement("div"); d.className = isNew ? "tr row new" : "tr row"; d.setAttribute("role", "row"); if (isNew) d.style.animationDelay = fresh++ * 40 + "ms";
        d.innerHTML = [ago(r.at), ...r.cells].map((v, k) => (k === 6 && r.tx && !/^mock/.test(r.tx) ? `<span role="cell"><a href="https://solscan.io/tx/${encodeURIComponent(r.tx)}" target="_blank" rel="noopener">${esc(v)}</a></span>` : `<span role="cell">${esc(v)}</span>`)).join("");
        table.appendChild(d);
      });
    }
    firstRows = false;
  } catch { // engine not reachable: the last real numbers stay, never the example, and it asks again soon
    LIVE.down = true; liveLabel();
    if (!REAL.known) try {
      const o = JSON.parse(localStorage.getItem(SAVED) || "null");
      if (o?.real?.on) { Object.assign(REAL, o.real); LIVE.live = true; LIVE.at = o.at; liveLabel(); heroNote(o.at); render(); if (o.st) totals(o.st, o.t || {}); showLaunch({ contract: o.mint, x: o.x }); }
    } catch { /* nothing saved */ }
    clearTimeout(again); again = setTimeout(loadLive, 10000);
  }
}

/* ---------------- go ---------------- */
go(0);
const firstLook = loadLive();
intro();
setInterval(loadLive, 60000);
