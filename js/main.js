// $VRAM site. The memory map is the product: each block is a slice of today's GPU pool,
// every holder owns a run of blocks, yours is the green one. Everything before launch is labelled Example.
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
function rng(seed) { return () => { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const B58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
const fakeAddr = (r) => Array.from({ length: 4 }, () => B58[Math.floor(r() * 58)]).join("") + "…" + Array.from({ length: 4 }, () => B58[Math.floor(r() * 58)]).join("");

/* ---------------- calculator ---------------- */
const AMOUNTS = [0, 10e3, 25e3, 50e3, 100e3, 250e3, 500e3, 750e3, 1e6, 1.5e6, 2e6, 2.5e6, 3e6, 4e6, 5e6, 6e6, 7.5e6, 10e6, 12.5e6, 15e6, 20e6, 25e6, 30e6, 40e6, 50e6];
const SUPPLY = 1e9, MIN_HOLD = 100e3;
const CARD_FACTOR = [1, 2, 4];
const CARD_NAME = ["Mid-range card", "Workstation card", "Datacenter card"];
const S = { amt: 20e6, card: 0 };
const num = (el) => { const v = parseFloat(String(el.value).replace(/[^0-9.]/g, "")); return isFinite(v) ? v : 0; };

function calc() {
  const vol = num($("#aVol")), fee = num($("#aFee")) / 100, price = Math.max(.01, num($("#aGpu"))), held = Math.min(100, num($("#aLocked"))) / 100;
  const pool = (vol * fee) / price;
  const others = SUPPLY * held;
  const you = S.amt >= MIN_HOLD ? S.amt : 0;
  const share = you > 0 ? you / (others + you) : 0;
  return { pool, share, hours: pool * share };
}
const slider = $("#amt"), amtNum = $("#amtNum");
slider.max = AMOUNTS.length - 1;
slider.value = AMOUNTS.indexOf(S.amt);

function render(fromMap = true) {
  const r = calc();
  const f = CARD_FACTOR[S.card], onCard = r.hours / f;
  ticker(onCard);
  $("#outSub").textContent = r.hours > 0 ? `${fmt(onCard / 24, 2)} h for every hour you hold` : `Hold at least ${fmt(MIN_HOLD)} to charge`;
  $("#amtHint").textContent = `${fmt((S.amt / SUPPLY) * 100, 2)}% of supply`;
  $("#cardHint").textContent = CARD_NAME[S.card];
  $("#blockSize").textContent = `1 block = ${fmt(r.pool / BLOCKS, r.pool / BLOCKS < 10 ? 2 : 1)} GPU-h`;
  rate = onCard / 24 / 3600; // card-hours per second of holding
  $("#lxLeft").innerHTML = r.hours > 0 ? `A day of holding = <b>${hm(onCard)}</b> on this card` : `Hold at least ${fmt(MIN_HOLD)} $VRAM to charge`;
  const wl = document.getElementById("wsLeft"); if (wl) wl.textContent = hm(onCard);
  $$(".seg button").forEach((x) => x.setAttribute("aria-checked", +x.dataset.card === S.card));
  $$(".cards-pick button").forEach((x) => x.setAttribute("aria-checked", +x.dataset.gpu === S.card));
  if (fromMap) map.setShare(r.share);
}
slider.addEventListener("input", () => { S.amt = AMOUNTS[+slider.value]; amtNum.value = fmt(S.amt); render(); });
amtNum.addEventListener("input", () => {
  S.amt = Math.min(SUPPLY, num(amtNum));
  let best = 0; AMOUNTS.forEach((a, i) => { if (Math.abs(a - S.amt) < Math.abs(AMOUNTS[best] - S.amt)) best = i; });
  slider.value = best; render();
});
amtNum.addEventListener("blur", () => (amtNum.value = fmt(S.amt)));
$$(".seg button").forEach((b) => b.addEventListener("click", () => { S.card = +b.dataset.card; render(false); }));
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

/* ---------------- memory map ---------------- */
const BLOCKS = 512, COLS = 32, ROWS = 16;
const map = (() => {
  const cv = $("#map"), ctx = cv.getContext("2d"), tip = $("#mapTip");
  const r = rng(7);
  // example locks: a long tail, like a real holder list
  const wallets = Array.from({ length: 22 }, (_, i) => ({ id: fakeAddr(r), w: Math.pow(r(), 2.2) * 10 + .25, tone: i % 4 }));
  const tones = ["#CFCDC4", "#BEBCB2", "#DAD8D0", "#C6C4BA"]; // everyone else in stone; green is only ever you
  const order = []; // serpentine fill order
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) order.push(y * COLS + (y % 2 ? COLS - 1 - x : x));
  let owner = new Array(BLOCKS).fill(-2); // -2 empty, -1 you, else wallet index
  const flip = new Float32Array(BLOCKS).fill(-1e9);
  const born = new Float32Array(BLOCKS);
  const pulse = new Float32Array(BLOCKS).fill(-1e9);
  let share = 0, hover = -3, W = 0, H = 0, dpr = 1, t0 = performance.now(), visible = true, raf = 0, live = false;

  function assign(s) {
    const next = new Array(BLOCKS);
    const mine = s > 0 ? Math.max(1, Math.round(s * BLOCKS)) : 0;
    const tot = wallets.reduce((a, w) => a + w.w, 0);
    let k = 0;
    for (; k < mine && k < BLOCKS; k++) next[order[k]] = -1;
    const rest = BLOCKS - k; let acc = 0;
    wallets.forEach((w, i) => {
      acc += w.w; const end = Math.round((acc / tot) * rest) + mine;
      for (; k < end && k < BLOCKS; k++) next[order[k]] = i;
    });
    for (; k < BLOCKS; k++) next[order[k]] = wallets.length - 1;
    const now = performance.now();
    next.forEach((o, i) => { if (owner[i] !== o && owner[i] !== -2) flip[i] = now + (order.indexOf(i) % 40) * 6; });
    owner = next;
  }
  function size() {
    dpr = Math.min(2, devicePixelRatio || 1);
    const b = cv.getBoundingClientRect(); W = b.width; H = b.height;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  }
  function rr(x, y, w, h, r) { ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, h, r) : ctx.rect(x, y, w, h); }
  function draw(now) {
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
    const cw = W / COLS, ch = H / ROWS, g = Math.max(1.5, cw * .13), rad = Math.max(1.5, cw * .2);
    const hoverOwner = hover >= 0 ? owner[hover] : -3;
    for (let i = 0; i < BLOCKS; i++) {
      const x = (i % COLS) * cw, y = Math.floor(i / COLS) * ch;
      const appear = Math.min(1, Math.max(0, (now - born[i]) / 380));
      const e = 1 - Math.pow(1 - appear, 3);
      ctx.fillStyle = "#ECEBE6"; rr(x + g / 2, y + g / 2, cw - g, ch - g, rad); ctx.fill();
      if (e <= 0) continue;
      const o = owner[i];
      let k = Math.min(1, Math.max(0, (now - flip[i]) / 320)); k = k < 0 ? 0 : k;
      const s = e * (flip[i] > now - 320 ? .55 + .45 * (1 - Math.pow(1 - k, 3)) : 1);
      const p = Math.max(0, 1 - (now - pulse[i]) / 900);
      const sc = s * (1 - p * .35);
      const w = (cw - g) * sc, h = (ch - g) * sc;
      ctx.globalAlpha = hoverOwner !== -3 && o !== hoverOwner ? .35 : 1;
      ctx.fillStyle = o === -1 ? GREEN : tones[wallets[o].tone];
      rr(x + cw / 2 - w / 2, y + ch / 2 - h / 2, w, h, rad * sc); ctx.fill();
      if (o === -1 && cw > 12) { ctx.fillStyle = PAPER; ctx.globalAlpha *= .9; const d = Math.max(1.5, cw * .09); rr(x + cw / 2 - d, y + ch / 2 - d, d * 2, d * 2, d); ctx.fill(); }
      ctx.globalAlpha = 1;
    }
  }
  function loop(now) {
    raf = 0; draw(now);
    if (visible && !reduce) raf = requestAnimationFrame(loop);
  }
  const kick = () => { if (!raf) raf = requestAnimationFrame(loop); };
  // entrance: blocks land in fill order, once
  function intro() {
    const now = performance.now();
    order.forEach((cell, k) => (born[cell] = reduce ? 0 : now + 200 + k * 2.4));
    kick();
  }
  // something is always running on the rig: blocks pulse now and then
  setInterval(() => { if (!visible || reduce) return; const i = Math.floor(Math.random() * BLOCKS); pulse[i] = performance.now(); }, 420);
  cv.addEventListener("pointermove", (e) => {
    const b = cv.getBoundingClientRect(), x = Math.floor(((e.clientX - b.left) / b.width) * COLS), y = Math.floor(((e.clientY - b.top) / b.height) * ROWS);
    const i = y * COLS + x; if (i < 0 || i >= BLOCKS) return;
    hover = i; const o = owner[i];
    const n = owner.filter((v) => v === o).length;
    tip.textContent = o === -1 ? `Your charge · ${n} block${n === 1 ? "" : "s"} today` : `${live ? "Holder" : "Example holder"} ${wallets[o].id} · ${n} blocks`;
    tip.hidden = false; tip.style.left = `${((x + .5) / COLS) * 100}%`; tip.style.top = `${(y / ROWS) * 100}%`;
    kick();
  });
  cv.addEventListener("pointerleave", () => { hover = -3; tip.hidden = true; kick(); });
  new ResizeObserver(() => { size(); kick(); }).observe(cv);
  new IntersectionObserver(([en]) => { visible = en.isIntersecting; if (visible) kick(); }).observe(cv);
  size();
  // a pinned label at the end of your run, so the idea reads without hovering
  const tag = $("#youTag");
  function placeTag() {
    const mine = owner.filter((v) => v === -1).length;
    if (!mine) { tag.hidden = true; return; }
    const last = order[mine - 1], x = last % COLS, y = Math.floor(last / COLS);
    tag.hidden = false;
    tag.innerHTML = `<b>You</b> ${mine} block${mine === 1 ? "" : "s"}`;
    tag.style.left = `${((x + .5) / COLS) * 100}%`; tag.style.top = `${((y + 1) / ROWS) * 100}%`;
    tag.classList.toggle("flip", x > COLS - 6);
  }
  return {
    setShare(s) { share = s; assign(s); kick(); placeTag(); },
    // real holders from the engine replace the Example once the coin is live
    setHolders(list) {
      if (!list.length) return;
      live = true;
      wallets.length = 0;
      list.forEach((h, i) => wallets.push({ id: `${h.wallet.slice(0, 4)}…${h.wallet.slice(-4)}`, w: h.amount, tone: i % 4 }));
      assign(share); kick(); placeTag();
    },
    intro,
  };
})();
render();
map.intro();

/* ---------------- your machine: the workspace (Example) ---------------- */
const CARDS = [["Mid-range", "24 GB"], ["Workstation", "48 GB"], ["Datacenter", "80 GB"]];
const MODELS = ["Qwen 2.5 14B", "Qwen 2.5 32B", "Qwen 2.5 72B"];
function syncModel() {
  $$(".ws-models li").forEach((li) => li.classList.toggle("on", +li.dataset.m === S.card));
  $("#wsModel").textContent = MODELS[S.card];
}
$$(".tpl button").forEach((b) => b.addEventListener("click", () => $$(".tpl button").forEach((x) => x.setAttribute("aria-checked", x === b))));
$$(".cards-pick button").forEach((b) => b.addEventListener("click", () => {
  S.card = +b.dataset.gpu; render(false); syncModel();
}));
$$(".seg button").forEach((b) => b.addEventListener("click", syncModel));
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
    const bl = boot.querySelector(".trace");
    await step(bl, "Card reserved", `${CARDS[S.card][0]} · ${CARDS[S.card][1]}`, my, 700); if (my !== run) return;
    await step(bl, "Model loaded", MODELS[S.card], my, 900); if (my !== run) return;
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

/* ---------------- crews (Example) ---------------- */
(() => {
  const r = rng(41);
  const crew = [23.6, 31.2, 12, 18.4, 10.8].map((h) => ({ h, id: fakeAddr(r), px: Array.from({ length: 4 }, () => ["#0E0F0C", GREEN, "#8ED3A9", "#D9D8D2"][Math.floor(r() * 4)]) }));
  const total = 96;
  $("#members").innerHTML = crew.map((m) => `<li><span class="av">${m.px.map((c) => `<i style="background:${c}"></i>`).join("")}</span><span>${m.id}<div class="mb"><i style="width:0"></i></div></span><small>${fmt(m.h, 1)} h</small></li>`).join("");
  $("#jobGpus").innerHTML = "<i></i>".repeat(8);
  const bars = $$("#members .mb i"), gpus = $$("#jobGpus i");
  let running = false, visible = false;
  const wait = (ms) => new Promise((res) => setTimeout(res, ms));
  async function cycle() {
    if (running) return; running = true;
    while (visible) {
      let have = 0;
      bars.forEach((b) => (b.style.width = "0"));
      gpus.forEach((g) => g.classList.remove("on"));
      $("#jobFill").style.width = "0"; $("#jobHave").textContent = "0"; $("#jobState").textContent = "Pooling…";
      await wait(700);
      for (let i = 0; i < crew.length && visible; i++) {
        bars[i].style.width = "100%"; have += crew[i].h;
        $("#jobFill").style.width = `${(have / total) * 100}%`;
        $("#jobHave").textContent = fmt(have, 1);
        gpus.forEach((g, k) => g.classList.toggle("on", k < Math.round((have / total) * 8)));
        await wait(reduce ? 0 : 750);
      }
      $("#jobState").textContent = "Running · 8 cards";
      await wait(4200);
    }
    running = false;
  }
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) cycle(); }, { threshold: .35 }).observe($("#crewStage"));
})();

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
["hold", "rig", "crews", "fees", "log", "datasheet"].forEach((id) => io.observe(document.getElementById(id)));

// Connect opens the app, where sign-in happens (a signed message, never a transaction).
$("#connect").addEventListener("click", () => { location.href = "app.html"; });

/* ---------------- live data from the engine ---------------- */
const ago = (t) => { const s = (Date.now() - new Date(t).getTime()) / 1000; return s < 90 ? "just now" : s < 5400 ? `${Math.round(s / 60)} m ago` : s < 129600 ? `${Math.round(s / 3600)} h ago` : `${Math.round(s / 86400)} d ago`; };
const escH = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
async function loadLive() {
  try {
    const [st, lg] = await Promise.all([fetch(API + "/api/stats").then((r) => r.json()), fetch(API + "/api/log").then((r) => r.json())]);
    if (st.live && st.top?.length) {
      map.setHolders(st.top);
      const chip = $("#hold .ex-chip"); if (chip) { chip.textContent = "Live"; chip.classList.add("live"); }
      if (st.held > 0) { $("#aLocked").value = fmt(Math.min(100, (st.held / SUPPLY) * 100), 1); render(); }
    }
    const t = lg.totals || {};
    $("#tSess").textContent = fmt(t.sessions || 0);
    $("#tGpu").textContent = fmt(t.gpuH || 0, 1);
    $("#tPaid").textContent = `$${fmt(t.paidUsd || 0, 2)}`;
    $("#tClaims").textContent = fmt(t.claims || 0);
    if (lg.sessions?.length) {
      $("#logEmpty")?.remove();
      $$(".log .tr.row").forEach((r) => r.remove());
      const table = $(".log .table");
      lg.sessions.slice(0, 25).forEach((s) => {
        const d = document.createElement("div"); d.className = "tr row"; d.setAttribute("role", "row");
        d.innerHTML = [ago(s.at), s.wallet, s.card, { workspace: "Your AI", jupyter: "Jupyter", ssh: "SSH" }[s.tool] || s.tool,
          s.running ? "running" : fmt(s.minutes), `$${fmt(s.cost, 2)}`, s.machineId || "-"].map((v) => `<span role="cell">${escH(v)}</span>`).join("");
        table.appendChild(d);
      });
    }
  } catch { /* engine not reachable: the page keeps its Example and empty states */ }
}
loadLive();
setInterval(loadLive, 60000);
