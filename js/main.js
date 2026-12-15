// $VRAM site. The memory map is the product: each block is a slice of today's GPU pool,
// every lock owns a run of blocks, yours is the dark one. Everything before launch is labelled Example.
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
const SUPPLY = 1e9, AVG_MULT = 1.5;
const MULT = { 30: 1, 90: 2, 180: 3 };
const CARD_FACTOR = [1, 2, 4];
const S = { amt: 5e6, days: 90, card: 0 };
const num = (el) => { const v = parseFloat(String(el.value).replace(/[^0-9.]/g, "")); return isFinite(v) ? v : 0; };

function calc() {
  const vol = num($("#aVol")), fee = num($("#aFee")) / 100, price = Math.max(.01, num($("#aGpu"))), locked = Math.min(100, num($("#aLocked"))) / 100;
  const pool = (vol * fee) / price;
  const others = SUPPLY * locked * AVG_MULT;
  const you = S.amt * MULT[S.days];
  const share = you > 0 ? you / (others + you) : 0;
  return { pool, share, hours: pool * share };
}
const slider = $("#amt"), amtNum = $("#amtNum");
slider.max = AMOUNTS.length - 1;
slider.value = AMOUNTS.indexOf(S.amt);

function render(fromMap = true) {
  const r = calc();
  $("#outH").textContent = r.hours >= 100 ? fmt(r.hours) : fmt(r.hours, 1);
  $("#outSub").textContent = r.hours > 0 ? `${hm(r.hours)} on a mid-range card, every day` : "Lock any amount to get a share";
  $("#amtHint").textContent = `${fmt((S.amt / SUPPLY) * 100, 2)}% of supply`;
  $("#blockSize").textContent = `1 block = ${fmt(r.pool / BLOCKS, r.pool / BLOCKS < 10 ? 2 : 1)} GPU-h`;
  const f = CARD_FACTOR[S.card];
  $("#lxLeft").innerHTML = `Your ${fmt(r.hours, 1)} GPU-h = <b>${hm(r.hours / f)}</b> on this card`;
  if (fromMap) map.setShare(r.share);
}
slider.addEventListener("input", () => { S.amt = AMOUNTS[+slider.value]; amtNum.value = fmt(S.amt); render(); });
amtNum.addEventListener("input", () => {
  S.amt = Math.min(SUPPLY, num(amtNum));
  let best = 0; AMOUNTS.forEach((a, i) => { if (Math.abs(a - S.amt) < Math.abs(AMOUNTS[best] - S.amt)) best = i; });
  slider.value = best; render();
});
amtNum.addEventListener("blur", () => (amtNum.value = fmt(S.amt)));
$$(".seg button").forEach((b) => b.addEventListener("click", () => {
  $$(".seg button").forEach((x) => x.setAttribute("aria-checked", x === b));
  S.days = +b.dataset.days; render();
}));
["#aVol", "#aFee", "#aGpu", "#aLocked"].forEach((s) => $(s).addEventListener("input", () => render()));

/* ---------------- memory map ---------------- */
const BLOCKS = 512, COLS = 32, ROWS = 16;
const map = (() => {
  const cv = $("#map"), ctx = cv.getContext("2d"), tip = $("#mapTip");
  const r = rng(7);
  // example locks: a long tail, like a real holder list
  const wallets = Array.from({ length: 22 }, (_, i) => ({ id: fakeAddr(r), w: Math.pow(r(), 2.2) * 10 + .25, days: [30, 90, 180][Math.floor(r() * 3)], tone: i % 4 }));
  const tones = ["#CFCDC4", "#BEBCB2", "#DAD8D0", "#C6C4BA"]; // everyone else in stone; green is only ever you
  const order = []; // serpentine fill order
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) order.push(y * COLS + (y % 2 ? COLS - 1 - x : x));
  let owner = new Array(BLOCKS).fill(-2); // -2 empty, -1 you, else wallet index
  const flip = new Float32Array(BLOCKS).fill(-1e9);
  const born = new Float32Array(BLOCKS);
  const pulse = new Float32Array(BLOCKS).fill(-1e9);
  let share = 0, hover = -3, W = 0, H = 0, dpr = 1, t0 = performance.now(), visible = true, raf = 0;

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
    tip.textContent = o === -1 ? `Your lock · ${n} blocks · ${S.days} days` : `Example wallet ${wallets[o].id} · ${n} blocks · ${wallets[o].days} days`;
    tip.hidden = false; tip.style.left = `${((x + .5) / COLS) * 100}%`; tip.style.top = `${(y / ROWS) * 100}%`;
    kick();
  });
  cv.addEventListener("pointerleave", () => { hover = -3; tip.hidden = true; kick(); });
  new ResizeObserver(() => { size(); kick(); }).observe(cv);
  new IntersectionObserver(([en]) => { visible = en.isIntersecting; if (visible) kick(); }).observe(cv);
  size();
  return {
    setShare(s) { share = s; assign(s); kick(); },
    intro,
  };
})();
render();
map.intro();

/* ---------------- launcher + session log (Example) ---------------- */
const CARDS = ["mid-range", "workstation", "datacenter"];
const SCRIPTS = {
  comfyui: [["cmd", "$ vram start comfyui"], ["", "signed in · message only, no transaction"], ["ok", "card reserved · 24 GB"], ["bar", "pulling ComfyUI"], ["ok", "models loaded · SDXL, Flux"], ["url", "ready · your ComfyUI opens in the browser"], ["", "auto-stop when your hours run out"]],
  ollama: [["cmd", "$ vram start ollama"], ["", "signed in · message only, no transaction"], ["ok", "card reserved"], ["bar", "pulling Ollama"], ["ok", "model pulled · llama 3.1 8B"], ["url", "ready · API and chat open in the browser"], ["", "auto-stop when your hours run out"]],
  jupyter: [["cmd", "$ vram start jupyter"], ["", "signed in · message only, no transaction"], ["ok", "card reserved"], ["bar", "pulling PyTorch + CUDA"], ["ok", "your files mounted · /workspace"], ["url", "ready · JupyterLab opens in the browser"], ["", "auto-stop when your hours run out"]],
  ssh: [["cmd", "$ vram start ssh"], ["", "signed in · message only, no transaction"], ["ok", "card reserved"], ["bar", "booting Ubuntu + CUDA"], ["ok", "your public key added"], ["url", "ready · ssh command copied"], ["", "auto-stop when your hours run out"]],
};
const term = (() => {
  const log = $("#termLog"); let run = 0, visible = false, tpl = "comfyui";
  const stamp = (s) => `00:${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
  async function play() {
    const my = ++run; log.innerHTML = "";
    $("#termTitle").textContent = `session · ${tpl} · ${CARDS[S.card]}`;
    let sec = 0;
    for (const [kind, text] of SCRIPTS[tpl]) {
      if (my !== run) return;
      const li = document.createElement("li");
      sec += kind === "bar" ? 38 : 3 + Math.floor(Math.random() * 5);
      li.innerHTML = `<span class="t">${stamp(sec)}</span><span class="${kind === "cmd" ? "cmd" : kind === "url" ? "url" : ""}">${text}${kind === "bar" ? '<span class="bar"><i></i></span>' : ""}</span><span class="ok">${kind === "ok" || kind === "bar" ? "ok" : ""}</span>`;
      log.appendChild(li); requestAnimationFrame(() => li.classList.add("in"));
      if (kind === "bar") { const i = li.querySelector(".bar i"); await wait(60); i.style.transition = "width 1.6s cubic-bezier(.22,1,.36,1)"; i.style.width = "100%"; await wait(1700); }
      else await wait(reduce ? 0 : kind === "cmd" ? 900 : 650);
    }
    const r = calc(); const left = r.hours / CARD_FACTOR[S.card];
    const li = document.createElement("li");
    li.innerHTML = `<span class="t">${stamp(sec + 2)}</span><span>time left today <b class="cmd">${hm(left)}</b></span><span></span>`;
    log.appendChild(li); requestAnimationFrame(() => li.classList.add("in"));
    await wait(5200); if (my === run && visible) play();
  }
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  new IntersectionObserver(([e]) => { const was = visible; visible = e.isIntersecting; if (visible && !was) play(); else if (!visible) run++; }, { threshold: .3 }).observe(log);
  return { set(t) { tpl = t; if (visible) play(); }, again() { if (visible) play(); } };
})();
$$(".tpl button").forEach((b) => b.addEventListener("click", () => { $$(".tpl button").forEach((x) => x.setAttribute("aria-checked", x === b)); term.set(b.dataset.tpl); }));
$$(".cards-pick button").forEach((b) => b.addEventListener("click", () => { $$(".cards-pick button").forEach((x) => x.setAttribute("aria-checked", x === b)); S.card = +b.dataset.gpu; render(false); term.again(); }));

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

/* ---------------- nav ---------------- */
const nav = $("#nav");
addEventListener("scroll", () => nav.classList.toggle("scrolled", scrollY > 8), { passive: true });
const links = $$(".nav-links a");
const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) links.forEach((a) => a.classList.toggle("on", a.getAttribute("href") === `#${e.target.id}`)); }), { rootMargin: "-45% 0px -50% 0px" });
["lock", "rig", "crews", "fees", "datasheet"].forEach((id) => io.observe(document.getElementById(id)));

// Connect only reads the public address. Locks open at launch; nothing is signed here.
$("#connect").addEventListener("click", async () => {
  const p = window.phantom?.solana || window.solana || window.solflare || window.backpack;
  if (!p) return toast("No Solana wallet found in this browser.");
  try {
    const r = await p.connect(); const k = (r?.publicKey || p.publicKey)?.toString();
    if (k) { $("#connect").textContent = `${k.slice(0, 4)}…${k.slice(-4)}`; toast("Connected. Your lock shows up here at launch."); }
  } catch (e) { toast("Connection cancelled."); }
});
