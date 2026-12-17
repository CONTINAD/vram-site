// Live numbers roll per digit with number-flow (vendored, MIT), but only when a real value changes:
// the first value lands as-is (no count-up on load); a missing value shows a dash, never a made-up zero.
// If the element can't load, the same text is written plainly, so nothing depends on the animation.
let ready = false;
const loaded = import("../vendor/number-flow/index.js").then(() => (ready = !!customElements.get("number-flow"))).catch(() => {});
const text = (v, f, pre, suf) => pre + new Intl.NumberFormat("en-US", f).format(v) + suf;

export function num(el, value, format = {}, { prefix = "", suffix = "" } = {}) {
  if (!el) return;
  if (!isFinite(value)) { el.textContent = "-"; delete el.dataset.v; return; }
  const key = `${prefix}|${value}|${suffix}|${JSON.stringify(format)}`;
  if (el.dataset.v === key) return;
  el.dataset.v = key;
  if (!ready) { el.textContent = text(value, format, prefix, suffix); loaded.then(() => ready && el.dataset.v === key && put(el, value, format, prefix, suffix, false)); return; }
  put(el, value, format, prefix, suffix, true);
}
function put(el, value, format, prefix, suffix, roll) {
  let nf = el.firstElementChild;
  if (!nf || nf.localName !== "number-flow") { el.textContent = ""; nf = document.createElement("number-flow"); el.append(nf); roll = false; }
  nf.locales = "en-US"; nf.format = format; nf.numberPrefix = prefix; nf.numberSuffix = suffix;
  // screen readers get the whole number once, not digit by digit
  nf.setAttribute("role", "img"); nf.setAttribute("aria-label", text(value, format, prefix, suffix));
  nf.animated = roll;
  nf.update(value);
  nf.animated = true;
}
