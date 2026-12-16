// $VRAM hero: the card itself, lid lifted so you can see its memory. Each memory chip is a slice of a day
// on that card; the green part is yours. Four cards, one per tier. Code-made, lit like a product shot.
import * as THREE from "../vendor/three.min.js";

const GREEN = 0x12a150, BONE = 0xe6e2d8, PCB = 0x2b2e29, CHIP = 0x161714, STAGE = 0x151613;

// one card per tier: board size, memory layout, cooler
const SPECS = [
  { name: "Mid-range", gb: "24 GB", kind: "fans", fans: 2, w: 9.4, d: 3.9, die: 1.45, mem: "gddr", rows: 1 },
  { name: "Workstation", gb: "48 GB", kind: "blower", fans: 1, w: 10.4, d: 3.9, die: 1.55, mem: "gddr", rows: 2 },
  { name: "Datacenter", gb: "80 GB", kind: "fins", w: 6.2, d: 4.7, die: 2.0, mem: "hbm", boards: 1 },
  { name: "Cluster", gb: "2×80 GB", kind: "fins", w: 6.2, d: 4.7, die: 2.0, mem: "hbm", boards: 2 },
];

export async function createRig(cv, { bg = STAGE, bench: benchCol = 0x131411, still = false } = {}) {
  const reduce = still || matchMedia("(prefers-reduced-motion: reduce)").matches;
  // labels are painted into textures once, so wait for the faces (but never hold the card back on a slow font host)
  await Promise.race([
    Promise.all([document.fonts.load('800 80px "Unbounded"'), document.fonts.load('500 20px "Geist Mono"')]).catch(() => {}),
    new Promise((r) => setTimeout(r, 1200)),
  ]);
  const clear = bg === null; // transparent stills for the light sections
  const renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: clear, powerPreference: "high-performance" });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.28;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  if (!clear) { scene.background = new THREE.Color(bg); scene.fog = new THREE.Fog(bg, 16, 34); }
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(new THREE.RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.6;

  const cam = new THREE.PerspectiveCamera(26, 1, 0.1, 120);
  const DIR = new THREE.Vector3(0, 0.6, 0.8).normalize(); // camera sits in front and above, looking down at the bench

  // studio light: a warm key from the upper left, a cool rim from behind, a soft pool on the bench
  const key = new THREE.DirectionalLight(0xfff1e0, 2.6);
  key.position.set(-5, 10, 7);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -10, right: 10, top: 8, bottom: -8, near: 1, far: 30 });
  key.shadow.radius = 7; key.shadow.bias = -0.0004; key.shadow.normalBias = 0.02;
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xdbe6ff, 1.25); rim.position.set(7, 5, -8); scene.add(rim);
  const pool = new THREE.SpotLight(0xfff6ea, 34, 26, 0.5, 1, 1.6); pool.position.set(0, 12, 3); pool.target.position.set(0, 0, -0.5);
  scene.add(pool, pool.target);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x20211d, 0.18));

  const bench = new THREE.Mesh(new THREE.PlaneGeometry(90, 90), clear ? new THREE.ShadowMaterial({ opacity: 0.2 }) : new THREE.MeshStandardMaterial({ color: benchCol, roughness: 0.95, metalness: 0 }));
  bench.rotation.x = -Math.PI / 2; bench.receiveShadow = true; scene.add(bench);

  // shared materials
  const M = {
    pcb: new THREE.MeshStandardMaterial({ color: PCB, roughness: 0.62, metalness: 0.05 }),
    edge: new THREE.MeshStandardMaterial({ color: 0x2a2c27, roughness: 0.7 }),
    chip: new THREE.MeshStandardMaterial({ color: CHIP, roughness: 0.38, metalness: 0.1 }),
    hbm: new THREE.MeshStandardMaterial({ color: 0x2b2c29, roughness: 0.18, metalness: 0.85 }),
    lid: new THREE.MeshStandardMaterial({ color: 0xcfcfca, roughness: 0.28, metalness: 1 }),
    sub: new THREE.MeshStandardMaterial({ color: 0x2c2e29, roughness: 0.55 }),
    shroud: new THREE.MeshPhysicalMaterial({ color: BONE, roughness: 0.52, metalness: 0, clearcoat: 0.35, clearcoatRoughness: 0.45 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x232521, roughness: 0.55, metalness: 0.2 }),
    blade: new THREE.MeshStandardMaterial({ color: 0x141513, roughness: 0.62, metalness: 0 }),
    fin: new THREE.MeshStandardMaterial({ color: 0xc9c8c2, roughness: 0.34, metalness: 0.92 }),
    finDark: new THREE.MeshStandardMaterial({ color: 0x3a3c37, roughness: 0.45, metalness: 0.7 }),
    gold: new THREE.MeshStandardMaterial({ color: 0xc9a24f, roughness: 0.32, metalness: 1 }),
    steel: new THREE.MeshStandardMaterial({ color: 0xb9b9b4, roughness: 0.3, metalness: 1 }),
  };
  const RB = (w, h, d, r = 0.04, s = 3) => new THREE.RoundedBoxGeometry(w, h, d, s, Math.min(r, h / 2 - 0.001, w / 2, d / 2));
  const mesh = (g, m, cast = true) => { const o = new THREE.Mesh(g, m); o.castShadow = cast; o.receiveShadow = true; return o; };

  // silkscreen and traces for the board top, drawn once per board size
  function boardTexture(w, d, die, chips, label) {
    const c = document.createElement("canvas"), S = 2048 / w;
    c.width = 2048; c.height = Math.round(d * S);
    const x = c.getContext("2d");
    x.fillStyle = "#2b2e29"; x.fillRect(0, 0, c.width, c.height);
    const P = (u, v) => [(u + w / 2) * S, (v + d / 2) * S];
    // faint copper pours
    x.strokeStyle = "rgba(255,255,255,.045)"; x.lineWidth = 2.2;
    for (const ch of chips) {
      const [x0, y0] = P(die.x, die.z), [x1, y1] = P(ch.x, ch.z);
      for (let k = -2; k <= 2; k++) {
        const o = k * 7;
        x.beginPath(); x.moveTo(x0 + o, y0 + o);
        const mx = Math.abs(x1 - x0) > Math.abs(y1 - y0);
        if (mx) { x.lineTo(x0 + (x1 - x0) * .55 + o, y0 + o); x.lineTo(x1 + o * .2, y1 + o); }
        else { x.lineTo(x0 + o, y0 + (y1 - y0) * .55 + o); x.lineTo(x1 + o, y1 + o * .2); }
        x.stroke();
      }
    }
    // vias
    x.fillStyle = "rgba(255,255,255,.07)";
    let s = 11; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 520; i++) { x.beginPath(); x.arc(r() * c.width, r() * c.height, 2.6, 0, 7); x.fill(); }
    // silkscreen
    x.fillStyle = "rgba(232,229,221,.34)"; x.font = `500 ${Math.round(S * .16)}px "Geist Mono", monospace`;
    x.fillText(label, S * .35, c.height - S * .3);
    x.font = `500 ${Math.round(S * .11)}px "Geist Mono", monospace`;
    chips.forEach((ch, i) => { const [u, v] = P(ch.x - ch.w / 2, ch.z - ch.d / 2 - .06); x.fillText(`U${i + 1}`, u, v); });
    x.strokeStyle = "rgba(232,229,221,.22)"; x.lineWidth = 3;
    const [dx, dz] = P(die.x - die.s / 2 - .12, die.z - die.s / 2 - .12); x.strokeRect(dx, dz, (die.s + .24) * S, (die.s + .24) * S);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    return t;
  }
  // engraved wordmark for the lid
  function wordmark(text, w, h) {
    const c = document.createElement("canvas"); c.width = 1024; c.height = Math.round(1024 * h / w);
    const x = c.getContext("2d");
    x.textAlign = "center"; x.textBaseline = "middle";
    x.font = `800 ${Math.round(c.height * .52)}px Unbounded, sans-serif`;
    x.fillStyle = "rgba(255,255,255,.55)"; x.fillText(text, c.width / 2, c.height / 2 + 7); // lit lip of the cut
    x.fillStyle = "rgba(28,29,25,.42)"; x.fillText(text, c.width / 2, c.height / 2 + 4);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    return t;
  }

  // a memory chip with a green fill that grows from one edge
  function chip(w, d, h, mat) {
    const g = new THREE.Group();
    g.add(mesh(RB(w, h, d, .03, 2), mat));
    const fillMat = new THREE.MeshStandardMaterial({ color: GREEN, emissive: GREEN, emissiveIntensity: .22, roughness: .4 });
    const fill = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), fillMat);
    fill.rotation.x = -Math.PI / 2; fill.position.y = h / 2 + .004; fill.visible = false;
    const inset = .05;
    g.add(fill);
    g.userData = { fill, w: w - inset * 2, d: d - inset * 2, h, setFill(k) {
      fill.visible = k > .002; const ww = this.w * Math.min(1, k);
      fill.scale.set(Math.max(.0001, ww), this.d, 1); fill.position.x = -this.w / 2 + ww / 2;
    } };
    return g;
  }

  function fan(r) {
    const g = new THREE.Group();
    const hub = mesh(new THREE.CylinderGeometry(r * .3, r * .3, .14, 40), M.shroud); hub.position.y = .02; g.add(hub);
    const cap = mesh(new THREE.CylinderGeometry(r * .27, r * .27, .02, 40), M.dark); cap.position.y = .1; g.add(cap);
    const bs = new THREE.Shape();
    bs.moveTo(r * .27, -r * .05); bs.quadraticCurveTo(r * .62, -r * .2, r * .97, -r * .1);
    bs.quadraticCurveTo(r * .92, r * .06, r * .27, r * .08); bs.closePath();
    const bg = new THREE.ExtrudeGeometry(bs, { depth: .022, bevelEnabled: false, curveSegments: 10 });
    bg.rotateX(-Math.PI / 2);
    const blades = new THREE.Group();
    const n = 13;
    for (let i = 0; i < n; i++) { const b = mesh(bg, M.blade); b.rotation.set(0, (i / n) * Math.PI * 2, .22, "YXZ"); blades.add(b); }
    g.add(blades);
    const ring = mesh(new THREE.TorusGeometry(r * .99, .035, 10, 64), M.dark); ring.rotation.x = Math.PI / 2; ring.position.y = .02; g.add(ring);
    g.userData.spin = blades;
    return g;
  }

  // ------------------------------------------------------------ one card
  function buildCard(spec) {
    const card = new THREE.Group(), chips = [];
    const boards = spec.boards || 1;
    for (let b = 0; b < boards; b++) {
      const bx = boards === 2 ? (b ? 1 : -1) * (spec.w / 2 + .5) : 0;
      const board = new THREE.Group(); board.position.x = bx; card.add(board);
      const W = spec.w, D = spec.d;
      const pcb = mesh(RB(W, .12, D, .08, 3), M.pcb); pcb.position.y = .26; board.add(pcb);
      // standoffs under the board
      for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const so = mesh(new THREE.CylinderGeometry(.09, .09, .2, 16), M.steel); so.position.set(sx * (W / 2 - .25), .1, sz * (D / 2 - .25)); board.add(so); }
      const top = .32;
      // die
      const dieX = spec.mem === "hbm" ? 0 : W * .06;
      const die = { x: dieX, z: 0, s: spec.die };
      const sub = mesh(RB(spec.die + .5, .06, spec.die + .5, .03, 2), M.sub); sub.position.set(dieX, top + .03, 0); board.add(sub);
      const lid = mesh(RB(spec.die, .12, spec.die, .05, 3), M.lid); lid.position.set(dieX, top + .12, 0); board.add(lid);
      // memory layout
      const placed = [];
      if (spec.mem === "gddr") {
        const cw = .56, cd = .42, ring = spec.die / 2 + .5;
        const rowsZ = spec.rows === 2 ? [ring + .02, ring + .52] : [ring + .1];
        const cols = [-1.5, -.5, .5, 1.5].map((k) => dieX + k * .7);
        // clockwise from the top left: top rows, right side, bottom rows, left side
        rowsZ.forEach((z, ri) => cols.forEach((cx) => placed.push({ x: cx, z: -z, w: cw, d: cd, o: ri * 4 })));
        const sideX = spec.die / 2 + .78, sideZ = spec.rows === 2 ? [-.45, .45] : [-.3, .3];
        const sides = spec.rows === 2 ? [sideX, sideX + .66] : [sideX];
        sides.forEach((sx) => sideZ.forEach((z) => placed.push({ x: dieX + sx, z, w: cd, d: cw })));
        rowsZ.forEach((z) => [...cols].reverse().forEach((cx) => placed.push({ x: cx, z, w: cw, d: cd })));
        sides.forEach((sx) => [...sideZ].reverse().forEach((z) => placed.push({ x: dieX - sx, z, w: cd, d: cw })));
        placed.forEach((p) => { const c = chip(p.w, p.d, .08, M.chip); c.position.set(p.x, top + .04, p.z); board.add(c); chips.push(c); });
        // the board's power stages
        for (let i = 0; i < 7; i++) { const v = mesh(RB(.3, .16, .3, .03, 2), M.dark); v.position.set(-W / 2 + 1.1 + (i % 4) * .42, top + .08, (i < 4 ? -1 : 1) * 1.15); board.add(v); }
        // gold fingers along the front edge
        const gf = mesh(RB(3.4, .05, .32, .02, 2), M.gold); gf.position.set(-.2, .25, D / 2 + .1); board.add(gf);
        // I/O bracket
      } else {
        const hw = .58, hd = .82, gap = .14;
        for (const side of [-1, 1]) for (let i = 0; i < 3; i++) {
          placed.push({ x: side * (spec.die / 2 + .5), z: (i - 1) * (hd + gap), w: hw, d: hd });
        }
        // order: left column top to bottom, then right column bottom to top
        const ord = [0, 1, 2, 5, 4, 3].map((k) => placed[k]);
        ord.forEach((p) => { const c = chip(p.w, p.d, .14, M.hbm); c.position.set(p.x, top + .09, p.z); board.add(c); chips.push(c); });
        for (let i = 0; i < 12; i++) { const v = mesh(RB(.26, .14, .26, .03, 2), M.dark); v.position.set(-W / 2 + .5 + (i % 6) * .3, top + .07, (i < 6 ? -1 : 1) * (D / 2 - .45)); board.add(v); }
        // mezzanine connectors underneath, peeking out
        for (const sx of [-1, 1]) { const cn = mesh(RB(1.6, .1, .5, .03, 2), M.dark); cn.position.set(sx * 1.6, .16, D / 2 - .5); board.add(cn); }
        placed.length = 0; ord.forEach((p) => placed.push(p));
      }
      const tex = boardTexture(W, D, die, placed, spec.mem === "hbm" ? `VRAM-1 · SXM · ${b ? "B" : "A"}` : `VRAM-1 · ${spec.gb} GDDR6`);
      const skin = new THREE.Mesh(new THREE.PlaneGeometry(W - .1, D - .1), new THREE.MeshStandardMaterial({ map: tex, roughness: .6, metalness: .05, polygonOffset: true, polygonOffsetFactor: -1 }));
      skin.rotation.x = -Math.PI / 2; skin.position.y = top + .001; skin.receiveShadow = true; board.add(skin);

      // the cooler, lifted off and tipped back so the memory shows
      const cool = new THREE.Group();
      if (spec.kind === "fins") {
        const base = mesh(RB(W - .3, .16, D - .3, .05, 3), M.fin); cool.add(base);
        const n = 34, fins = new THREE.InstancedMesh(new THREE.BoxGeometry(.045, 1.05, D - .5), M.fin, n);
        fins.castShadow = true; fins.receiveShadow = true;
        const m4 = new THREE.Matrix4();
        for (let i = 0; i < n; i++) { m4.makeTranslation(-(W - .7) / 2 + (i / (n - 1)) * (W - .7), .6, 0); fins.setMatrixAt(i, m4); }
        cool.add(fins);
      } else {
        const sw = W + .1, sd = D + .15, rr = .38;
        const sh = new THREE.Shape();
        sh.moveTo(-sw / 2 + rr, -sd / 2); sh.lineTo(sw / 2 - rr, -sd / 2); sh.quadraticCurveTo(sw / 2, -sd / 2, sw / 2, -sd / 2 + rr);
        sh.lineTo(sw / 2, sd / 2 - rr); sh.quadraticCurveTo(sw / 2, sd / 2, sw / 2 - rr, sd / 2); sh.lineTo(-sw / 2 + rr, sd / 2);
        sh.quadraticCurveTo(-sw / 2, sd / 2, -sw / 2, sd / 2 - rr); sh.lineTo(-sw / 2, -sd / 2 + rr); sh.quadraticCurveTo(-sw / 2, -sd / 2, -sw / 2 + rr, -sd / 2);
        const fr = sd * .41;
        const fanX = spec.kind === "fans" ? [-sw * .23, sw * .23] : [sw / 2 - fr - .45];
        fanX.forEach((fx) => { const h = new THREE.Path(); h.absarc(fx, 0, fr, 0, Math.PI * 2, true); sh.holes.push(h); });
        const sg = new THREE.ExtrudeGeometry(sh, { depth: .26, bevelEnabled: true, bevelThickness: .06, bevelSize: .06, bevelSegments: 4, curveSegments: 48 });
        sg.rotateX(-Math.PI / 2);
        const shroud = mesh(sg, M.shroud); shroud.position.y = .62; cool.add(shroud);
        // fin stack under the shroud, seen through the fan holes
        const n = 70, fins = new THREE.InstancedMesh(new THREE.BoxGeometry(.03, .5, sd - .5), M.finDark, n);
        fins.castShadow = true;
        const m4 = new THREE.Matrix4();
        for (let i = 0; i < n; i++) { m4.makeTranslation(-(sw - .6) / 2 + (i / (n - 1)) * (sw - .6), .3, 0); fins.setMatrixAt(i, m4); }
        cool.add(fins);
        const fans = fanX.map((fx) => { const f = fan(fr - .06); f.position.set(fx, .74, 0); cool.add(f); return f; });
        cool.userData.fans = fans;
        // engraved wordmark on the solid part of the lid
        const mw = sw * .42, mx = -sw * .14;
        if (spec.kind === "blower") { const plate = new THREE.Mesh(new THREE.PlaneGeometry(mw, mw * .32), new THREE.MeshBasicMaterial({ map: wordmark("VRAM", mw, mw * .32), transparent: true, depthWrite: false }));
        plate.rotation.x = -Math.PI / 2; plate.position.set(mx, .62 + .32 + .062, 0); cool.add(plate); }
      }
      cool.position.set(0, 2.15, -D * .92);
      cool.rotation.x = .5;
      cool.userData.y = 2.15;
      cool.traverse((o) => { if (o.isMesh) o.castShadow = false; }); // the lifted lid would throw a hard slab of shadow on the bench
      board.add(cool); board.userData.cool = cool;
    }
    card.userData = { chips, spec, coolers: card.children.map((b) => b.userData.cool).filter(Boolean) };
    return card;
  }

  // ------------------------------------------------------------ state
  const cards = SPECS.map(buildCard);
  const holder = new THREE.Group(); scene.add(holder);
  holder.updateMatrixWorld(true);
  // measure each card once, at rest, so a fit taken mid-animation can't throw the camera off
  cards.forEach((c) => { c.userData.rest = new THREE.Box3().setFromObject(c); c.visible = false; holder.add(c); });
  let tier = 1, shownTier = -1, fillTarget = 0, fillNow = 0, swapT = 1, from = null, band = null, W = 0, H = 0;
  let px = 0, py = 0, tx = 0, ty = 0, visible = true, raf = 0, last = performance.now(), dist = 22, distTarget = 22;
  const box = new THREE.Box3(), center = new THREE.Vector3(), corners = Array.from({ length: 8 }, () => new THREE.Vector3());

  function fit() {
    if (!W || !H) return;
    const c = cards[tier];
    box.copy(c.userData.rest);
    box.getCenter(center);
    const b = band || { x: 0, y: 0, w: W, h: H };
    cam.aspect = W / H; cam.clearViewOffset();
    const fitAt = (d) => {
      cam.position.copy(center).addScaledVector(DIR, d); cam.lookAt(center); cam.updateMatrixWorld(); cam.updateProjectionMatrix();
      let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9, k = 0;
      for (const sx of [box.min.x, box.max.x]) for (const sy of [box.min.y, box.max.y]) for (const sz of [box.min.z, box.max.z]) {
        const v = corners[k++].set(sx, sy, sz).project(cam);
        x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y);
      }
      return { w: (x1 - x0) / 2 * W, h: (y1 - y0) / 2 * H, cx: (x0 + x1) / 4 * W, cy: (y0 + y1) / 4 * H };
    };
    let lo = 4, hi = 80;
    for (let i = 0; i < 26; i++) { const m = (lo + hi) / 2, r = fitAt(m); if (r.w > b.w * .9 || r.h > b.h * .9) lo = m; else hi = m; }
    distTarget = hi;
    const r = fitAt(hi);
    fitInfo = { b, r };
  }
  let fitInfo = null;
  function applyView() {
    cam.position.copy(center).addScaledVector(DIR, dist); cam.lookAt(center); cam.updateProjectionMatrix();
    if (fitInfo) {
      const { b, r } = fitInfo;
      const ox = W / 2 - (b.x + b.w / 2) + r.cx, oy = H / 2 - (b.y + b.h / 2) - r.cy;
      cam.setViewOffset(W, H, ox, oy, W, H);
    }
  }

  function resize() {
    const r = cv.getBoundingClientRect(); W = r.width; H = r.height;
    if (!W || !H) return;
    renderer.setSize(W, H, false);
    fit(); dist = distTarget; applyView(); kick();
  }

  function frame(now) {
    raf = 0;
    const dt = Math.min(.05, (now - last) / 1000); last = now;
    const t = now / 1000;
    // swap cards: the old one sinks out, the new one rises in
    if (shownTier !== tier) {
      from = shownTier >= 0 ? cards[shownTier] : null; shownTier = tier; swapT = reduce ? 1 : 0;
      cards[tier].visible = true; fillNow = 0;
    }
    if (swapT < 1) swapT = Math.min(1, swapT + dt / .75);
    const e = 1 - Math.pow(1 - swapT, 3);
    const cur = cards[tier];
    cur.position.y = (1 - e) * -1.2; cur.scale.setScalar(.94 + .06 * e);
    if (from) {
      const k = Math.min(1, swapT * 2.2);
      from.position.y = k * -1.6; from.scale.setScalar(1 - .06 * k);
      if (k >= 1) { from.visible = false; from.position.y = 0; from.scale.setScalar(1); from = null; }
    }
    // lid breathes a little; fans turn
    cur.userData.coolers.forEach((c, i) => {
      c.position.y = c.userData.y + Math.sin(t * .9 + i) * (reduce ? 0 : .06);
      (c.userData.fans || []).forEach((f) => (f.userData.spin.rotation.y -= dt * (reduce ? 0 : 2.4)));
    });
    // chips fill in order up to your share, then shimmer as the card works
    const chips = cur.userData.chips, N = chips.length;
    const goal = swapT < .6 ? 0 : fillTarget * N;
    fillNow += (goal - fillNow) * Math.min(1, dt * (reduce ? 60 : 3.2));
    chips.forEach((c, i) => {
      const k = Math.max(0, Math.min(1, fillNow - i));
      c.userData.setFill(k);
      c.userData.fill.material.emissiveIntensity = .18 + (reduce ? 0 : .1 * Math.max(0, Math.sin(t * 2.4 - i * .55)));
    });
    // slow idle turn plus the pointer
    px += (tx - px) * Math.min(1, dt * 3); py += (ty - py) * Math.min(1, dt * 3);
    holder.rotation.y = (reduce ? (still ? -.12 : 0) : Math.sin(t * .22) * .07) + px * .16;
    holder.rotation.x = py * .05;
    dist += (distTarget - dist) * Math.min(1, dt * 4);
    if (scene.fog) { scene.fog.near = dist + 2; scene.fog.far = dist + 26; }
    applyView();
    renderer.render(scene, cam);
    if (visible && !reduce) raf = requestAnimationFrame(frame);
    else if (visible && (swapT < 1 || Math.abs(goal - fillNow) > .01)) raf = requestAnimationFrame(frame);
  }
  const kick = () => { if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); } };

  new ResizeObserver(resize).observe(cv);
  new IntersectionObserver(([en]) => { visible = en.isIntersecting; if (visible) kick(); }).observe(cv);
  if (!still) addEventListener("pointermove", (e) => {
    const r = cv.getBoundingClientRect();
    if (e.clientY < r.top - 200 || e.clientY > r.bottom + 200) return;
    tx = Math.max(-1, Math.min(1, (e.clientX - (r.left + r.width / 2)) / (r.width / 2)));
    ty = Math.max(-1, Math.min(1, (e.clientY - (r.top + r.height / 2)) / (r.height / 2)));
    kick();
  }, { passive: true });
  resize();

  return {
    chips: (i) => cards[i].userData.chips.length,
    setTier(i) { if (i === tier && shownTier === tier) return; tier = i; fit(); kick(); },
    setFill(k) { fillTarget = Math.max(0, Math.min(1, k)); kick(); },
    setBand(b) { band = b; fit(); kick(); },
    settled: () => swapT >= 1 && shownTier === tier,
  };
}
