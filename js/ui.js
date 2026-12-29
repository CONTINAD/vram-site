// Small things every app screen uses.
export const $ = (s, r = document) => r.querySelector(s);
export const $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
export const fmt = (n, d = 0) => Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
export const big = (n) => (n >= 1e9 ? `${fmt(n / 1e9, 2)}B` : n >= 1e6 ? `${fmt(n / 1e6, n >= 1e8 ? 0 : 1)}M` : fmt(n));
export const hm = (h) => { const m = Math.max(0, Math.round(h * 60)); return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")} m`; };
/** "Tue 2:40 AM", with the date once that could mean more than one day. */
export const day = (t) => new Date(t).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit", ...(new Date(t) - Date.now() > 6 * 864e5 ? { month: "short", day: "numeric" } : {}) });
export const esc = (t) => String(t).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
export const short = (w) => `${w.slice(0, 4)}…${w.slice(-4)}`;
export function ago(t) { const m = Math.round((Date.now() - new Date(t)) / 60000); return m < 1 ? "just now" : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`; }

let tt;
export const toast = (msg) => { const t = $("#toast"); t.textContent = msg; t.hidden = false; document.documentElement.style.setProperty("--say", `${t.offsetHeight}px`); // on a phone the page makes room for it
  clearTimeout(tt); tt = setTimeout(() => (t.hidden = true), Math.max(3200, msg.length * 60)); };

export const hush = () => { $("#toast").hidden = true; };

/** Write html only when it changed, and put the keyboard back where it was: screens repaint every few seconds. */
export function paint(el, html) {
  if (el._html === html) return false;
  const a = el.contains(document.activeElement) ? document.activeElement : null, d = a && Object.entries(a.dataset)[0];
  el._html = html; el.innerHTML = html;
  if (d) el.querySelector(`[data-${d[0].replace(/[A-Z]/g, (c) => "-" + c.toLowerCase())}="${CSS.escape(d[1])}"]`)?.focus({ preventScroll: true });
  return true;
}

/** A question in the page's own style. Resolves true for yes; Escape, a click outside or the other button is no. */
export function ask({ title, text = "", yes = "OK", no = "Cancel" }) {
  const d = $("#ask");
  $("#askH").textContent = title; $("#askP").textContent = text; $("#askP").hidden = !text; $("#askYes").textContent = yes; $("#askNo").textContent = no;
  d.returnValue = ""; d.showModal();
  return new Promise((ok) => d.addEventListener("close", () => ok(d.returnValue === "yes"), { once: true }));
}
document.addEventListener("click", (e) => { if (e.target.id === "ask") e.target.close(); });

/** Any [data-copy] button: copies, and says so on the button itself. */
document.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-copy]"); if (!b) return;
  try { await navigator.clipboard.writeText(b.dataset.copy); } catch { return toast("Copying is blocked here. Select it and copy by hand."); }
  if (!b.dataset.was) { b.dataset.was = b.textContent; b.style.minWidth = `${b.offsetWidth}px`; }
  b.textContent = "Copied"; b.classList.add("did"); clearTimeout(b._t);
  b._t = setTimeout(() => { b.textContent = b.dataset.was; b.classList.remove("did"); }, 1400);
});

/** Arrow keys inside a row of radio buttons or tabs, as people expect from a real one. */
document.addEventListener("keydown", (e) => {
  const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key], g = step && e.target.closest?.('[role="radiogroup"], [role="tablist"]');
  if (!g || !["radio", "tab"].includes(e.target.getAttribute("role"))) return;
  const all = $$('[role="radio"], [role="tab"]', g).filter((b) => !b.disabled && b.getAttribute("aria-disabled") !== "true"), i = all.indexOf(e.target);
  if (i < 0) return;
  e.preventDefault(); const to = all[(i + step + all.length) % all.length]; to.focus(); to.click();
});
