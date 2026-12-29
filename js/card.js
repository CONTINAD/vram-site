// The card you use, as one object: the same picture and the same chips when it is off, waking up, and running in the strip.
import { $, $$, reduce } from "./ui.js";

const SIZE = [[1600, 934], [1600, 1148], [1600, 848], [1600, 793]];
/** Which card a picture shows, and whether its fans turn. Never a wrong card: until the right picture is here, the place stays empty. */
export function setCard(el, i, on) {
  el.toggleAttribute("data-on", !!on);
  if (el._to === i) return;
  if (+el.dataset.c === i) { el._to = null; el.classList.remove("wait"); return; }
  el._to = i; el.classList.add("wait");
  const im = el.querySelector("img"), src = im.getAttribute("src").replace(/card-\d/, `card-${i}`), n = new Image();
  const put = () => { if (el._to !== i) return; el._to = null; im.src = src; [im.width, im.height] = SIZE[i]; el.dataset.c = i; el.classList.remove("wait"); };
  n.src = src; n.decode().then(put, put);
}

const cells = (box) => { if (!box.firstChild) box.innerHTML = Array.from({ length: 24 }, (_, i) => `<i style="--i:${i}"></i>`).join(""); return [...box.children]; };
/** Charge as cells: at most 24, each a round amount of time. Returns what one cell is worth. */
export function chips(box, sec) {
  const l = cells(box), [unit, name] = [[900, "15 min"], [3600, "1 h"], [14400, "4 h"], [43200, "12 h"], [86400, "24 h"]].find(([u]) => sec <= u * 24) || [86400, "24 h"];
  const fill = () => l.forEach((c, i) => { c.className = ""; c.style.setProperty("--e", Math.max(0, Math.min(1, sec / unit - i)).toFixed(3)); });
  if (box._done) { box.classList.add("live"); fill(); } else { box._done = true; requestAnimationFrame(() => requestAnimationFrame(fill)); }
  return `1 cell = ${name}`;
}

/** How far a start is: 0 card, 1 boot, 2 model, 3 ready. */
export const bootNow = (m) => (m.status === "starting" ? 0 : m.boot === "pulling" || m.boot === "loading" ? 2 : m.boot === "ready" ? 3 : 1);
const SAY = ["Renting it for you", "The machine is booting", "The model is loading", "Almost there"];
/** The same cells while it wakes: a quarter for each step, lit when the step is done, blinking while it runs. */
export function boot(box, names, now, model) {
  const steps = [0, 1, ...(model ? [2] : []), 3], w = 12 / steps.length, at = steps.indexOf(now) < 0 ? 1 : steps.indexOf(now);
  cells(box).forEach((c, i) => { const g = Math.floor((i % 12) / w); c.style.setProperty("--e", g < at ? 1 : 0); c.className = g === at ? "now" : ""; });
  box.classList.add("live"); box._done = true;
  names.forEach((li, i) => { li.hidden = !steps.includes(i); li.className = steps.indexOf(i) < at ? "done" : i === steps[at] ? "now" : ""; });
  return SAY[steps[at]];
}

/** From waking to running, and from running to off, the card moves to its other place instead of being swapped out. */
let was = null;
export async function wake(run, draw) {
  const moves = (was === "waking" && run === "running") || (was === "running" && run === ""), seen = !$("#dash").hidden && !document.hidden, far = scrollY > 160;
  const first = was === "waking" && run === "running"; was = run;
  if (!moves || !seen) return draw();
  const all = () => { draw(); if (first && far) $("#ws").scrollIntoView({ block: "start", behavior: "auto" }); };
  if (reduce || far || !document.startViewTransition) return all();
  const t = document.startViewTransition(all); t.ready.catch(() => {}); t.finished.catch(() => {});
  await t.updateCallbackDone;
}
