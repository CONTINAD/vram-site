// The public page of a shared chat. Reads it once and never signs anyone in.
import { API } from "./api.js";
import { $, esc, ago } from "./ui.js";
import { md, youHtml, stepHtml } from "./md.js";

async function open() {
  const slug = (location.hash.match(/^#([a-f0-9]{20})$/) || [])[1];
  const say = (t, p) => { $("#shT").textContent = t; $("#shP").textContent = p; $("#shGo").hidden = $("#shN").hidden = true; $("#shR").innerHTML = ""; $("#sh").removeAttribute("aria-busy"); document.title = `${t} · $VRAM`; };
  if (!slug) return say("No chat here.", "This link is missing its last part. Ask for it again.");
  let r;
  try { r = await fetch(`${API}/api/share/${slug}`); } catch { say("Can't reach it right now.", "Trying again in a few seconds."); return setTimeout(open, 5000); }
  if (r.status === 404) return say("This chat isn't shared anymore.", "Its page was taken down.");
  if (!r.ok) { say("Can't open it right now.", "Trying again in a few seconds."); return setTimeout(open, 8000); }
  const s = await r.json();
  $("#shT").textContent = s.title; document.title = `${s.title} · $VRAM`;
  $("#shP").textContent = `Somebody's chat with ${s.model || "the AI"} on their own card, shared ${ago(s.at)}. The AI can be wrong.`;
  $("#shGo").href = `app.html#continue=${slug}`; $("#shGo").hidden = $("#shN").hidden = false;
  const out = []; let ai = null;
  const end = () => { if (ai) out.push(`<div class="ws-msg ai in"><div class="ws-who mono"><img src="art/logo.svg" alt="" width="16" height="16">Their machine</div>${ai.steps ? `<ul class="trace">${ai.steps}</ul>` : ""}<div class="md">${md(ai.text, { links: false })}</div></div>`); ai = null; };
  for (const m of s.messages) {
    if (m.role === "user") { end(); out.push(`<div class="ws-msg you in">${youHtml(m.content)}</div>`); continue; }
    ai ||= { steps: "", text: "" };
    if (m.role === "tool") ai.steps += `<li class="in done">${stepHtml({ label: "Wrote Python and ran it", state: "done", code: m.code, out: m.content })}</li>`; else ai.text += (ai.text ? "\n\n" : "") + m.content;
  }
  end(); $("#shR").innerHTML = out.join(""); $("#sh").removeAttribute("aria-busy");
}
addEventListener("hashchange", open); open();
