// $VRAM site. The hero is the card itself with its lid off: each memory chip is a slice of a day on it,
// and the green part is yours. Everything before launch is labelled Example.
import { API } from "./api.js";
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
const css = (n) => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const INK = "#0E0F0C", PAPER = "#F3F2EE", GREEN = "#12A150";
const fmt = (n, d = 0) => n.toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
const hm = (h) => { const m = Math.round(h * 60); return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")} m`; };
let tt;
const toast = (msg) => { const t = $("#toast"); t.textContent = msg; t.hidden = false; clearTimeout(tt); tt = setTimeout(() => (t.hidden = true), 2800); };

// seeded random so the Example looks the same on every visit

/* ---------------- calculator ---------------- */
const AMOUNTS = [0, 10e3, 25e3, 50e3, 100e3, 250e3, 500e3, 750e3, 1e6, 1.5e6, 2e6, 2.5e6, 3e6, 4e6, 5e6, 6e6, 7.5e6, 10e6, 12.5e6, 15e6, 20e6, 25e6, 30e6, 40e6, 50e6];
const SUPPLY = 1e9, MIN_HOLD = 100e3;
const CARD_FACTOR = [1, 2, 6, 12]; // typical; a running machine spends at its real price (engine config.js)
const CARD_NAME = ["Mid-range", "Workstation", "Datacenter", "Cluster"];
const CARD_GB = ["24 GB", "48 GB", "80 GB", "2×80 GB"];
const TIER_MIN = [100e3, 1e6, 5e6, 20e6];
const CARDS = [["Mid-range", "24 GB"], ["Workstation", "48 GB"], ["Datacenter", "80 GB"], ["Cluster", "2×80 GB"]];
const MODELS = ["Qwen3.8 27B", "Qwen4 35B", "gpt-oss 120B", "Nemotron 3.5 Super"];
const WEIGHT = [1, 1.1, 1.25, 1.5], KEEP = [7, 10, 14, 30]; // per level, as in the engine
const CHIPS = [12, 24, 6, 12]; // memory chips drawn on each card in the hero
const GPU_CLASS = ["RTX A5000 class · GDDR6", "A40 class · GDDR6", "A100 / H100 class · HBM", "2 × A100 / H100 · HBM"]; // the biggest model each card runs // matches the engine's TIER_MINS default
const tierOf = (a) => TIER_MIN.reduce((t, m, i) => (a >= m ? i : t), -1);
const short = (n) => (n >= 1e6 ? fmt(n / 1e6, n % 1e6 ? 1 : 0) + "M" : fmt(n / 1e3) + "K");
const S = { amt: 2e6, card: 1, auto: true };
const num = (el) => { const v = parseFloat(String(el.value).replace(/[^0-9.]/g, "")); return isFinite(v) ? v : 0; };

function calc() {
  const vol = num($("#aVol")), fee = num($("#aFee")) / 100, price = Math.max(.01, num($("#aGpu"))), held = Math.min(100, num($("#aLocked"))) / 100;
  const pool = (vol * fee) / price;
  const others = SUPPLY * held;
  const you = S.amt >= MIN_HOLD ? S.amt * WEIGHT[Math.max(0, tierOf(S.amt))] : 0;
  const share = you > 0 ? you / (others + you) : 0;
  return { pool, share, hours: pool * share };
}
const slider = $("#amt"), amtNum = $("#amtNum");
slider.max = AMOUNTS.length - 1;
slider.value = AMOUNTS.indexOf(S.amt);

function render(fromMap = true) {
  const r = calc();
  const tier = tierOf(S.amt);
  if (S.auto || S.card > tier) S.card = Math.max(0, tier);
  const f = CARD_FACTOR[S.card], onCard = r.hours / f;
  ticker(onCard);
  $("#outSub").textContent = r.hours <= 0 ? `Hold at least ${fmt(MIN_HOLD)} to charge` : onCard >= 24 ? `The whole card, all day. The rest keeps ${KEEP[Math.max(0, tier)]} days` : `${fmt(onCard / 24, 2)} h for every hour you hold`;
  $("#amtHint").textContent = `${fmt((S.amt / SUPPLY) * 100, 2)}% of supply`;
  const next = TIER_MIN[tier + 1];
  $("#cardHint").textContent = tier < 0 ? `Hold ${short(MIN_HOLD)} to unlock the first card` : next ? `${CARD_NAME[S.card]} · ${short(next - S.amt)} more unlocks ${CARD_GB[tier + 1]}` : `${CARD_NAME[S.card]} · every card unlocked`;
  $$(".seg button, .cards-pick button").forEach((x) => { const c = +(x.dataset.card ?? x.dataset.gpu); x.classList.toggle("locked", c > tier); });
  const per = 24 / CHIPS[S.card];
  $("#blockSize").innerHTML = `<i></i>Each chip is ${per === 1 ? "one hour" : `${fmt(per)} hours`} a day of this card. Green is yours.`;
  $("#stName").textContent = `${CARD_NAME[S.card]} · ${CARD_GB[S.card]}`;
  $("#stGpu").textContent = GPU_CLASS[S.card];
  $("#scModel").textContent = MODELS[S.card];
  rate = onCard / 24 / 3600; // card-hours per second of holding
  $("#lxLeft").innerHTML = r.hours > 0 ? `A day of holding = <b>${hm(onCard)}</b> on this card` : `Hold at least ${fmt(MIN_HOLD)} $VRAM to charge`;
  const wl = document.getElementById("wsLeft"); if (wl) wl.textContent = hm(onCard);
  $$(".seg button").forEach((x) => x.setAttribute("aria-checked", +x.dataset.card === S.card));
  $$(".cards-pick button").forEach((x) => x.setAttribute("aria-checked", +x.dataset.gpu === S.card));
  syncModel();
  rigShow(S.card, onCard / 24);
  $$(".lv").forEach((x) => x.classList.toggle("on", +x.dataset.lv === Math.max(0, tier)));
}
slider.addEventListener("input", () => { S.amt = AMOUNTS[+slider.value]; amtNum.value = fmt(S.amt); render(); });
amtNum.addEventListener("input", () => {
  S.amt = Math.min(SUPPLY, num(amtNum));
  let best = 0; AMOUNTS.forEach((a, i) => { if (Math.abs(a - S.amt) < Math.abs(AMOUNTS[best] - S.amt)) best = i; });
  slider.value = best; render();
});
amtNum.addEventListener("blur", () => (amtNum.value = fmt(S.amt)));
// picking a card you haven't unlocked moves the slider to the holding that unlocks it
function pickCard(c) {
  if (c > tierOf(S.amt)) { S.amt = TIER_MIN[c]; slider.value = AMOUNTS.indexOf(S.amt); amtNum.value = fmt(S.amt); S.auto = true; render(); }
  else { S.card = c; S.auto = c === tierOf(S.amt); render(false); }
}
$$(".seg button").forEach((b) => b.addEventListener("click", () => pickCard(+b.dataset.card)));
// charge since the page opened, at the rate above: shows that charge grows by the minute
let rate = 0; const opened = performance.now();
setInterval(() => {
  const s = Math.round(rate * ((performance.now() - opened) / 1000) * 3600);
  $("#since b").textContent = rate > 0 ? `${Math.floor(s / 60)} m ${String(s % 60).padStart(2, "0")} s` : "nothing yet";
}, 1000);
// number ticker: the big figure counts to its new value instead of jumping
let shown = 0, tickRaf = 0;
function ticker(to) {
  const el = $("#outH"), from = shown, t0 = performance.now(), dur = reduce ? 0 : 520;
  cancelAnimationFrame(tickRaf);
  const out = (v) => (el.textContent = v >= 100 ? fmt(v) : fmt(v, 1));
  const step = (now) => {
    const k = dur ? Math.min(1, (now - t0) / dur) : 1, e = 1 - Math.pow(1 - k, 4);
    shown = from + (to - from) * e; out(shown);
    if (k < 1) tickRaf = requestAnimationFrame(step);
  };
  tickRaf = requestAnimationFrame(step);
}
["#aVol", "#aFee", "#aGpu", "#aLocked"].forEach((s) => $(s).addEventListener("input", () => render()));

/* ---------------- the card on the bench ---------------- */
let rig = null, rigWant = [1, 0];
function rigShow(card, fill) { rigWant = [card, fill]; if (rig) { rig.setTier(card); rig.setFill(fill); } }
// the 3D card sits in the space the overlays leave free
function rigBand() {
  if (!rig) return;
  const cv = $("#card3d").getBoundingClientRect();
  if (innerWidth <= 900) { rig.setBand({ x: 8, y: 10, w: cv.width - 16, h: cv.height - 16 }); return; }
  const hold = $(".st-hold").getBoundingClientRect(), chat = $("#stChat"), head = $(".st-head").getBoundingClientRect(), leg = $("#blockSize").getBoundingClientRect();
  const left = hold.right - cv.left + 12;
  const right = chat.offsetParent ? chat.getBoundingClientRect().left - cv.left - 12 : cv.width - 24;
  const top = head.bottom - cv.top + 6, bottom = leg.top - cv.top - 4;
  rig.setBand({ x: left, y: top, w: Math.max(200, right - left), h: Math.max(160, bottom - top) });
}
(async () => {
  try {
    const { createRig } = await import("./rig3d.js?v=9");
    rig = await createRig($("#card3d"));
    rig.setTier(rigWant[0]); rig.setFill(rigWant[1]);
    rigBand();
    new ResizeObserver(rigBand).observe($("#console"));
  } catch (e) { $("#console").classList.add("no-gl"); }
})();
render();

/* ---------------- section headings rise word by word, once ---------------- */
(() => {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const hs = $$("main section:not(.hero) h2");
  hs.forEach((h) => {
    let i = 0;
    const walk = (n) => [...n.childNodes].forEach((c) => {
      if (c.nodeType === 3) {
        const f = document.createDocumentFragment();
        c.textContent.split(/(\s+)/).forEach((t) => {
          if (!t) return;
          if (/^\s+$/.test(t)) { f.append(t); return; }
          const w = document.createElement("span"); w.className = "w";
          const s = document.createElement("span"); s.textContent = t; s.style.setProperty("--i", i++);
          w.append(s); f.append(w);
        });
        c.replaceWith(f);
      } else if (c.nodeType === 1) walk(c);
    });
    walk(h); h.classList.add("split");
  });
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { rootMargin: "0px 0px -12% 0px" });
  hs.forEach((h) => io.observe(h));
})();

/* ---------------- your machine: the workspace (Example) ---------------- */
function syncModel() {
  const wc = document.getElementById("wsCard"); if (wc) wc.textContent = `${CARDS[S.card][0]} · ${CARDS[S.card][1]}`;
  $$(".ws-models li").forEach((li) => li.classList.toggle("on", +li.dataset.m === S.card));
  $("#wsModel").textContent = MODELS[S.card];
}
$$(".tpl button").forEach((b) => b.addEventListener("click", () => $$(".tpl button").forEach((x) => x.setAttribute("aria-checked", x === b))));
$$(".cards-pick button").forEach((b) => b.addEventListener("click", () => pickCard(+b.dataset.gpu)));
const ws = (() => {
  const thread = $("#wsThread"), input = $("#wsInput");
  let run = 0, visible = false, paused = false, ended = false;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const wait = async (ms) => { await sleep(reduce ? 0 : ms); while (paused) await sleep(120); };
  const pp = $("#wsPP");
  const setPP = () => { pp.textContent = ended ? "Replay" : paused ? "Play" : "Pause"; pp.setAttribute("aria-label", `${pp.textContent} the example`); };
  pp.addEventListener("click", () => { if (ended) { paused = false; ended = false; setPP(); play(); return; } paused = !paused; setPP(); });
  const esc = (t) => t.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
  const add = (html, cls) => { const d = document.createElement("div"); d.className = cls; d.innerHTML = html; thread.appendChild(d); requestAnimationFrame(() => d.classList.add("in")); thread.scrollTop = thread.scrollHeight; return d; };
  async function type(text, my) {
    input.innerHTML = '<span class="typed"></span><i class="caret"></i>';
    const t = input.firstChild;
    for (let i = 1; i <= text.length; i++) { if (my !== run) return; t.textContent = text.slice(0, i); await wait(18 + Math.random() * 22); }
  }
  async function stream(el, text, my) {
    const words = text.split(" ");
    for (let i = 1; i <= words.length; i++) { if (my !== run) return; el.textContent = words.slice(0, i).join(" "); thread.scrollTop = thread.scrollHeight; await wait(34); }
  }
  async function step(list, label, detail, my, ms = 900) {
    const li = document.createElement("li");
    li.innerHTML = `<span class="st-ic"><i class="spin"></i></span><span>${label}</span><small class="mono">${detail || ""}</small>`;
    list.appendChild(li); requestAnimationFrame(() => li.classList.add("in"));
    await wait(ms); if (my !== run) return;
    li.querySelector(".st-ic").innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3.5 8.5 3 3 6-7"/></svg>'; li.classList.add("done");
  }
  async function play() {
    const my = ++run; ended = false; setPP(); thread.innerHTML = ""; input.innerHTML = '<span class="ph">Ask your machine anything…</span>';
    // 1. the machine boots
    const boot = add('<p class="mono ws-sys">Starting your machine</p><ul class="trace"></ul>', "ws-msg sys");
    const bl = boot.querySelector(".trace"), c = S.card;
    await step(bl, "Card reserved", `${CARDS[c][0]} · ${CARDS[c][1]}`, my, 700); if (my !== run) return;
    await step(bl, "Model loaded", MODELS[c], my, 900); if (my !== run) return;
    await step(bl, "Workspace ready", "only you can open it", my, 600); if (my !== run) return;
    await wait(700); if (my !== run) return;
    // 2. you ask
    const q = "Here are my trades from this year. Where did I lose the most, and what do the losses have in common?";
    await type(q, my); if (my !== run) return;
    await wait(350); if (my !== run) return;
    input.innerHTML = '<span class="ph">Ask your machine anything…</span>';
    add(`<div class="att mono"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2h5l3 3v9H4z"/><path d="M9 2v3h3"/></svg>trades.csv<small>1,204 rows</small></div><p>${esc(q)}</p>`, "ws-msg you");
    await wait(600); if (my !== run) return;
    // 3. it works on your card: an agent trace
    const work = add('<div class="ws-who mono"><img src="art/mark.svg" alt="" width="16" height="16">Your machine<span class="shimmer">Working on your card</span></div><ul class="trace"></ul>', "ws-msg ai");
    const tl = work.querySelector(".trace"), sh = work.querySelector(".shimmer"), began = performance.now();
    await step(tl, "Read trades.csv", "1,204 rows", my, 800); if (my !== run) return;
    await step(tl, "Wrote analysis.py and ran it", "0.8 s on the card", my, 1300); if (my !== run) return;
    const code = document.createElement("pre"); code.className = "code mono";
    code.innerHTML = '<span class="k">df</span> = read_csv(<span class="s">"trades.csv"</span>)\nlosses = df[df.pnl &lt; 0].groupby(<span class="s">"coin"</span>)\nlosses.pnl.sum().nsmallest(<span class="n">3</span>)';
    tl.appendChild(code); requestAnimationFrame(() => code.classList.add("in"));
    await step(tl, "Grouped losses by how long you held", "", my, 900); if (my !== run) return;
    sh.classList.add("done"); sh.textContent = `Done in ${fmt((performance.now() - began) / 1000, 1)} s`;
    // 4. the answer
    const p1 = document.createElement("p"); work.appendChild(p1);
    await stream(p1, "Three coins made up most of it. You bought all three in their first hour and sold inside ten minutes:", my); if (my !== run) return;
    const tbl = document.createElement("div"); tbl.className = "mini mono";
    tbl.innerHTML = [["$GLOOP", "−4.1 SOL", "held 6 m"], ["$ZINGO", "−2.7 SOL", "held 9 m"], ["$PLONK", "−1.9 SOL", "held 4 m"]].map((r) => `<span>${r[0]}</span><span class="neg">${r[1]}</span><span>${r[2]}</span>`).join("");
    work.appendChild(tbl); requestAnimationFrame(() => tbl.classList.add("in"));
    await wait(500); if (my !== run) return;
    const p2 = document.createElement("p"); work.appendChild(p2);
    await stream(p2, "Everything you held longer than a day finished up. Want me to write that as a rule and check it against the whole year?", my); if (my !== run) return;
    ended = true; setPP();
    await sleep(9000); if (my === run && visible && ended && !paused) play();
  }
  new IntersectionObserver(([e]) => { const was = visible; visible = e.isIntersecting; if (visible && !was) play(); else if (!visible) run++; }, { threshold: .25 }).observe($("#ws"));
  return { restart() { if (visible) play(); } };
})();

/* ---------------- hero chat: the model on your card (Example) ---------------- */
(() => {
  const body = $("#scBody"); if (!body) return;
  let run = 0, visible = false;
  const sleep = (ms) => new Promise((res) => setTimeout(res, reduce ? 0 : ms));
  const add = (html, cls) => { const d = document.createElement("div"); d.className = `sc-msg ${cls}`; d.innerHTML = html; body.appendChild(d); requestAnimationFrame(() => d.classList.add("in")); while (body.children.length > 4) body.firstChild.remove(); return d; };
  async function play() {
    const my = ++run; body.innerHTML = "";
    await sleep(500); if (my !== run) return;
    add('<span class="sc-file">whitepaper.pdf · 14 pages</span><br>Does the token math in this add up?', "sc-you");
    await sleep(700); if (my !== run) return;
    const ai = add('<ul class="sc-steps"></ul>', "sc-ai");
    const steps = ai.querySelector(".sc-steps");
    for (const [label, note, ms] of [["Read whitepaper.pdf", "14 pages", 900], ["Ran Python on the card", "0.6 s", 1200]]) {
      const li = document.createElement("li"); li.innerHTML = `<i></i>${label}<small>${note}</small>`; steps.appendChild(li);
      await sleep(ms); if (my !== run) return; li.classList.add("done");
    }
    const p = document.createElement("p"); ai.appendChild(p);
    const words = "Supply and vesting add up to 100%. One thing doesn't: the team share is <b>12%</b> in the table and <b>15%</b> in the text.".split(" ");
    for (let i = 1; i <= words.length; i++) { if (my !== run) return; p.innerHTML = words.slice(0, i).join(" "); await sleep(55); }
    await sleep(7000); if (my === run && visible) play();
  }
  new IntersectionObserver(([e]) => { const was = visible; visible = e.isIntersecting; if (visible && !was) play(); else if (!visible) run++; }, { threshold: .3 }).observe($("#stChat"));
})();

/* ---------------- buy & burn: the supply as chips, burned ones go hollow ---------------- */
const BURN = { burned: 0, supply: SUPPLY };
const drawSupply = (() => {
  const cv = $("#bnMap"), ctx = cv.getContext("2d");
  let COLS = 50, ROWS = 20; const N = 1000; // 1,000 chips, 1M $VRAM each
  const shade = Array.from({ length: N }, (_, i) => ["#2A2C26", "#30322B", "#26281F", "#2D2F28"][Math.floor(Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 4)]);
  let W = 0, H = 0, dpr = 1, visible = false, raf = 0, t0 = 0;
  const size = () => { dpr = Math.min(2, devicePixelRatio || 1); const r = cv.getBoundingClientRect(); W = r.width; H = r.height; cv.width = W * dpr; cv.height = H * dpr; [COLS, ROWS] = W / H > 2 ? [50, 20] : [40, 25]; draw(performance.now()); };
  function draw(now) {
    if (!W) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
    const cw = W / COLS, ch = H / ROWS, g = Math.max(1.5, cw * .2), r = cw * .18;
    const gone = Math.min(N, (BURN.burned / BURN.supply) * N), full = Math.floor(gone);
    const k = reduce ? 1 : Math.min(1, (now - t0) / 1400); // burned chips fade out when the number lands
    for (let i = 0; i < N; i++) {
      const x = (i % COLS) * cw + g / 2, y = Math.floor(i / COLS) * ch + g / 2, w = cw - g, h = ch - g;
      ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, h, r) : ctx.rect(x, y, w, h);
      const burnt = i < full || (i === full && gone - full > .02);
      if (!burnt) {
        ctx.fillStyle = shade[i]; ctx.fill();
        ctx.fillStyle = "rgba(243,242,238,.05)"; ctx.fillRect(x + r * .6, y + 1, w - r * 1.2, Math.max(1, h * .14)); // a lit top edge, like the chips on the card
        if (!reduce) { const d = ((i % COLS) / COLS + Math.floor(i / COLS) / ROWS * .5) - ((now / 7000) % 1.6) + .2; const l = Math.max(0, 1 - Math.abs(d) * 9); if (l > 0) { ctx.fillStyle = `rgba(243,242,238,${l * .1})`; ctx.fill(); } }
        continue;
      }
      ctx.globalAlpha = 1 - k; ctx.fillStyle = shade[i]; ctx.fill(); ctx.globalAlpha = 1;
      ctx.strokeStyle = GREEN; ctx.lineWidth = 1.2; ctx.stroke();
    }
  }
  function loop(now) { raf = 0; draw(now); if (visible && !reduce) raf = requestAnimationFrame(loop); }
  new ResizeObserver(size).observe(cv);
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible && !raf) raf = requestAnimationFrame(loop); }).observe(cv);
  return () => { t0 = performance.now(); if (visible && !raf) raf = requestAnimationFrame(loop); };
})();
// odometer: each digit is a column of 0-9 that rolls to its value
function odo(el, text) {
  if (el.dataset.v === text) return; el.dataset.v = text;
  el.innerHTML = [...text].map((c) => /\d/.test(c) ? `<span class="od"><span class="od-s">${"0123456789".split("").map((d) => `<span>${d}</span>`).join("")}</span></span>` : `<span>${c}</span>`).join("");
  const cols = $$(".od-s", el), digits = text.replace(/\D/g, "");
  requestAnimationFrame(() => requestAnimationFrame(() => cols.forEach((c, i) => (c.style.transform = `translateY(-${+digits[i] * 10}%)`))));
}
odo($("#bnBig"), "0");

/* ---------------- the board: traces between the chips ---------------- */
(() => {
  const svg = $("#traces"), board = $("#board");
  const NS = "http://www.w3.org/2000/svg";
  let path, len = 0, packets = [], raf = 0, visible = false;
  function build() {
    const b = board.getBoundingClientRect();
    svg.setAttribute("viewBox", `0 0 ${b.width} ${b.height}`);
    svg.innerHTML = "";
    const pts = $$(".nodes .chip-n").map((c) => { const r = c.getBoundingClientRect(); return [r.left + r.width / 2 - b.left, r.top + r.height / 2 - b.top]; });
    let d = `M${pts[0][0]} ${pts[0][1]}`;
    for (let i = 1; i < pts.length; i++) {
      const [x0, y0] = pts[i - 1], [x1, y1] = pts[i];
      if (Math.abs(y1 - y0) < 2) d += ` L${x1} ${y1}`;
      else { const my = (y0 + y1) / 2; d += ` L${x0} ${my} L${x1} ${my} L${x1} ${y1}`; }
    }
    path = document.createElementNS(NS, "path");
    path.setAttribute("d", d); path.setAttribute("fill", "none"); path.setAttribute("stroke", "rgba(232,245,236,.42)"); path.setAttribute("stroke-width", "3"); path.setAttribute("stroke-linejoin", "round");
    svg.appendChild(path);
    pts.forEach(([x, y]) => { const c = document.createElementNS(NS, "circle"); c.setAttribute("cx", x); c.setAttribute("cy", y); c.setAttribute("r", 7); c.setAttribute("fill", "none"); c.setAttribute("stroke", "rgba(232,245,236,.42)"); c.setAttribute("stroke-width", "2"); svg.appendChild(c); });
    len = path.getTotalLength();
    packets = Array.from({ length: 6 }, (_, i) => { const r = document.createElementNS(NS, "rect"); r.setAttribute("width", 10); r.setAttribute("height", 10); r.setAttribute("rx", 2.5); r.setAttribute("fill", "#E8F5EC"); svg.appendChild(r); return { el: r, off: i / 6 }; });
    tick(performance.now());
  }
  function tick(now) {
    raf = 0;
    packets.forEach((p) => { const t = ((now / 9000 + p.off) % 1) * len; const pt = path.getPointAtLength(t); p.el.setAttribute("x", pt.x - 5); p.el.setAttribute("y", pt.y - 5); });
    if (visible && !reduce) raf = requestAnimationFrame(tick);
  }
  new ResizeObserver(build).observe(board);
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible && !raf) raf = requestAnimationFrame(tick); }).observe(board);
  document.fonts.ready.then(build);
})();

/* ---------------- owned card slots ---------------- */
$("#slots").innerHTML = Array.from({ length: 8 }, (_, i) => `<li><b>CARD ${String(i + 1).padStart(2, "0")}</b><span>${i === 0 ? "Reserved the first time fees cover a month up front" : "Empty"}</span><span class="pins"></span></li>`).join("");

/* ---------------- footer: the word in memory blocks ---------------- */
(async () => {
  const cv = $("#footMap"), ctx = cv.getContext("2d");
  try { await document.fonts.load('800 200px "Unbounded"'); } catch (e) { /* fallback font */ }
  let cells = [], cols = 0, rows = 0, W = 0, H = 0, dpr = 1, visible = false, raf = 0;
  function sample() {
    dpr = Math.min(2, devicePixelRatio || 1);
    const b = cv.getBoundingClientRect(); const pad = parseFloat(getComputedStyle(cv).paddingLeft) || 0;
    W = b.width - pad * 2; H = b.height; cv.width = Math.round(b.width * dpr); cv.height = Math.round(H * dpr);
    cols = W < 600 ? 60 : 128; rows = Math.round(cols * (H / W));
    const off = document.createElement("canvas"); off.width = cols; off.height = rows; const o = off.getContext("2d");
    o.fillStyle = "#000"; o.textBaseline = "middle"; o.textAlign = "center";
    let fs = rows * .95; o.font = `800 ${fs}px Unbounded`; const w = o.measureText("VRAM").width; if (w > cols * .96) { fs *= (cols * .96) / w; o.font = `800 ${fs}px Unbounded`; }
    o.textBaseline = "alphabetic"; const m = o.measureText("VRAM");
    o.fillText("VRAM", cols / 2, rows / 2 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
    const d = o.getImageData(0, 0, cols, rows).data;
    cells = Array.from({ length: cols * rows }, (_, i) => d[i * 4 + 3] > 110);
    draw(performance.now(), pad);
  }
  function draw(now, pad = parseFloat(getComputedStyle(cv).paddingLeft) || 0) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, cv.width, cv.height);
    const cw = W / cols, ch = H / rows, g = Math.max(1, cw * .16);
    for (let i = 0; i < cells.length; i++) {
      const x = pad + (i % cols) * cw, y = Math.floor(i / cols) * ch;
      const on = cells[i];
      const ph = (Math.sin(i * 12.9898) * 43758.5453) % 1; const flick = on && Math.sin(now / 1400 + Math.abs(ph) * 6.283) > .9985;
      ctx.fillStyle = on ? (flick ? "#E8F5EC" : GREEN) : "#1A1C17";
      ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x + g / 2, y + g / 2, cw - g, ch - g, Math.max(1, cw * .18)) : ctx.rect(x + g / 2, y + g / 2, cw - g, ch - g); ctx.fill();
    }
  }
  function loop(now) { raf = 0; draw(now); if (visible && !reduce) raf = requestAnimationFrame(loop); }
  new ResizeObserver(sample).observe(cv);
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible && !raf) raf = requestAnimationFrame(loop); }).observe(cv);
})();

/* ---------------- contract panel ---------------- */
const CA = ""; // paste the mint here at launch; everything below switches on
if (CA) {
  $("#caAddr").textContent = CA; $("#caState").textContent = "Live on pump.fun";
  $("#caCopy").disabled = false;
  [["#caScan", `https://solscan.io/token/${CA}`], ["#caPump", `https://pump.fun/coin/${CA}`]].forEach(([s, h]) => { const a = $(s); a.href = h; a.classList.remove("is-off"); a.removeAttribute("aria-disabled"); });
  $$(".ca").forEach((el) => (el.innerHTML = `<i class="dot"></i>${CA.slice(0, 4)}…${CA.slice(-4)}`));
  $("#caCopy").addEventListener("click", async () => { try { await navigator.clipboard.writeText(CA); toast("Contract copied."); } catch (e) { toast(CA); } });
}

/* ---------------- nav ---------------- */
const nav = $("#nav");
addEventListener("scroll", () => nav.classList.toggle("scrolled", scrollY > 8), { passive: true });
const links = $$(".nav-links a");
const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) links.forEach((a) => a.classList.toggle("on", a.getAttribute("href") === `#${e.target.id}`)); }), { rootMargin: "-45% 0px -50% 0px" });
["hold", "rig", "levels", "burn", "fees", "log", "datasheet"].forEach((id) => io.observe(document.getElementById(id)));

// Connect opens the app, where sign-in happens (a signed message, never a transaction).
$("#connect").addEventListener("click", () => { location.href = "app.html"; });

/* ---------------- live data from the engine ---------------- */
const ago = (t) => { const s = (Date.now() - new Date(t).getTime()) / 1000; return s < 90 ? "just now" : s < 5400 ? `${Math.round(s / 60)} m ago` : s < 129600 ? `${Math.round(s / 3600)} h ago` : `${Math.round(s / 86400)} d ago`; };
const escH = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
async function loadLive() {
  try {
    const [st, lg] = await Promise.all([fetch(API + "/api/stats").then((r) => r.json()), fetch(API + "/api/log").then((r) => r.json())]);
    if (st.live && st.top?.length) {
      const chip = $("#hold .ex-chip"); if (chip) { chip.textContent = "Live"; chip.classList.add("live"); }
      if (st.held > 0) { $("#aLocked").value = fmt(Math.min(100, (st.held / SUPPLY) * 100), 1); render(); }
    }
    const t = lg.totals || {};
    if (st.live) {
      $("#pulse").classList.add("on");
      $("#pulseT").innerHTML = `<b>${fmt(t.running || 0)}</b> ${t.running === 1 ? "card" : "cards"} running now · <b>${fmt(t.gpuH || 0, 1)}</b> GPU-hours served · <b>${fmt(t.sessions || 0)}</b> sessions`;
    }
    $("#tSess").textContent = fmt(t.sessions || 0);
    $("#tGpu").textContent = fmt(t.gpuH || 0, 1);
    $("#tPaid").textContent = `$${fmt(t.paidUsd || 0, 2)}`;
    $("#tClaims").textContent = fmt(t.claims || 0);
    $("#tBuys").textContent = fmt(t.topups || 0);
    $("#tBurns").textContent = fmt(t.burns || 0);
    // buy & burn
    const b = st.burn || {};
    if (st.supply > 0) { BURN.supply = st.supply + (b.burnedTokens || 0); $("#bnSup").textContent = fmt(st.supply); }
    if (b.burnedTokens > 0) {
      BURN.burned = b.burnedTokens;
      odo($("#bnBig"), b.burnedTokens >= 1e9 ? `${fmt(b.burnedTokens / 1e9, 2)}B` : b.burnedTokens >= 1e6 ? `${fmt(b.burnedTokens / 1e6, 2)}M` : fmt(b.burnedTokens));
      $("#bnSub").textContent = `${fmt(b.burns)} ${b.burns === 1 ? "burn" : "burns"} so far, ${fmt((b.burnedTokens / BURN.supply) * 100, 3)}% of supply gone for good.${b.owedSol > 0 ? ` ${fmt(b.owedSol, 3)} SOL waiting for the next one.` : ""}`;
      drawSupply();
    } else if (b.owedSol > 0) $("#bnSub").textContent = `Nothing burned yet. ${fmt(b.owedSol, 3)} SOL is set aside for the first burn.`;
    $("#bnSol").textContent = fmt(b.burnedSol || 0, 2);
    $("#bnHours").textContent = fmt(b.boughtHours || 0);
    $("#bnBuys").textContent = fmt(b.topups || 0);
    const usd = st.topups?.usdPerHour, disc = (st.perks || []).map((x) => x.discount || 0);
    if (usd?.length) $$("#bnPrice li:not(.h)").forEach((li, i) => (li.lastElementChild.textContent = `$${fmt(usd[i] * (1 - (i ? disc[i] || 0 : 0)), 2)}/h`));
    const sig = (x) => (x ? `${x.slice(0, 4)}…${x.slice(-4)}` : "-");
    const rows = [
      ...(lg.sessions || []).map((s) => ({ at: s.at, cells: [s.wallet, s.card, { workspace: "Your AI", jupyter: "Jupyter", ssh: "SSH" }[s.tool] || s.tool, s.running ? "running" : fmt(s.minutes), `$${fmt(s.cost, 2)}`, s.machineId || "-"] })),
      ...(lg.topups || []).map((u) => ({ at: u.at, tx: u.sig, cells: [u.wallet, u.card, `Bought ${fmt(u.hours)} h`, fmt(u.hours * 60), `${fmt(u.sol, 4)} SOL`, sig(u.sig)] })),
      ...(lg.burns || []).map((x) => ({ at: x.at, tx: x.burn_sig || x.buy_sig, cells: ["Treasury", "-", x.burn_sig ? `Burned ${fmt(x.tokens)} $VRAM` : "Bought back, burning", "-", `${fmt(x.sol, 4)} SOL`, sig(x.burn_sig || x.buy_sig)] })),
    ].sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, 30);
    if (rows.length) {
      $("#logEmpty")?.remove();
      $$(".log .tr.row").forEach((r) => r.remove());
      const table = $(".log .table");
      rows.forEach((r) => {
        const d = document.createElement("div"); d.className = "tr row"; d.setAttribute("role", "row");
        d.innerHTML = [ago(r.at), ...r.cells].map((v, i) => i === 6 && r.tx && !/^mock/.test(r.tx) ? `<span role="cell"><a href="https://solscan.io/tx/${encodeURIComponent(r.tx)}" target="_blank" rel="noopener">${escH(v)}</a></span>` : `<span role="cell">${escH(v)}</span>`).join("");
        table.appendChild(d);
      });
    }
  } catch { /* engine not reachable: the page keeps its Example and empty states */ }
}
loadLive();
setInterval(loadLive, 60000);
