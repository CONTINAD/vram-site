// Small, safe markdown for answers: everything is escaped first, then a few shapes are put back. Links only with https.
import { esc } from "./ui.js";

const inline = (s, links) => s.split(/(`[^`]+`)/).map((x) => x.startsWith("`") && x.length > 2 ? `<code>${x.slice(1, -1)}</code>`
  : (links ? x.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer nofollow">$1</a>') : x.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, "$1 ($2)"))
    .replace(/\*\*([^*]+)\*\*/g, "<b>$1</b>").replace(/(^|[\s(])\*([^*\s][^*]*)\*(?=[\s).,!?:;]|$)/g, "$1<em>$2</em>")).join("");
const code = (p) => { const t = p.replace(/^[a-zA-Z0-9+#-]*\n/, "").replace(/\n$/, ""); return `<div class="cb"><pre class="code mono">${esc(t)}</pre><button type="button" class="btn line sm" data-copy="${esc(t)}">Copy</button></div>`; };
const cells = (l) => l.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());

function block(lines, L) {
  const out = []; let i = 0;
  const run = (re) => { const a = i; while (i < lines.length && re.test(lines[i])) i++; return lines.slice(a, i); };
  while (i < lines.length) {
    const l = lines[i]; let m;
    if (!l.trim()) { i++; continue; }
    if ((m = l.match(/^(#{1,6})\s+(.+)$/))) { out.push(`<h4>${inline(m[2], L)}</h4>`); i++; continue; }
    if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(l)) { out.push("<hr>"); i++; continue; }
    if (/^\s*\|.*\|\s*$/.test(l) && /^\s*\|?[\s:|-]+\|?\s*$/.test(lines[i + 1] || "") && (lines[i + 1] || "").includes("-")) {
      const rows = run(/^\s*\|.*\|?\s*$/).map(cells), num = rows[0].map((_, k) => rows.slice(2).every((r) => /^[-+$€£]?[\d.,]+\s*[%a-zA-Z]{0,4}$/.test(r[k] || "")));
      const tr = (r, t) => `<tr>${rows[0].map((_, k) => `<${t}${num[k] ? ' class="n"' : ""}>${inline(r[k] || "", L)}</${t}>`).join("")}</tr>`;
      out.push(`<div class="tb"><table><thead>${tr(rows[0], "th")}</thead><tbody>${rows.slice(2).map((r) => tr(r, "td")).join("")}</tbody></table></div>`); continue;
    }
    if (/^\s*[-*•]\s/.test(l)) { out.push(`<ul>${run(/^\s*[-*•]\s|^\s{2,}\S/).reduce((a, x) => { /^\s*[-*•]\s/.test(x) ? a.push(x.replace(/^\s*[-*•]\s+/, "")) : (a[a.length - 1] += " " + x.trim()); return a; }, []).map((x) => `<li>${inline(x, L)}</li>`).join("")}</ul>`); continue; }
    if ((m = l.match(/^\s*(\d+)[.)]\s/))) { out.push(`<ol start="${+m[1]}">${run(/^\s*\d+[.)]\s|^\s{2,}\S/).reduce((a, x) => { /^\s*\d+[.)]\s/.test(x) ? a.push(x.replace(/^\s*\d+[.)]\s+/, "")) : (a[a.length - 1] += " " + x.trim()); return a; }, []).map((x) => `<li>${inline(x, L)}</li>`).join("")}</ol>`); continue; }
    const p = [l]; i++;
    while (i < lines.length && lines[i].trim() && !/^(#{1,6}\s|\s*[-*•]\s|\s*\d+[.)]\s|\s*\|.*\|\s*$)/.test(lines[i])) p.push(lines[i++]);
    out.push(`<p>${p.map((x) => inline(x, L)).join("<br>")}</p>`);
  }
  return out.join("");
}
export const md = (t, { links = true } = {}) => String(t).split(/```/).map((p, i) => (i % 2 ? code(p) : block(esc(p).split("\n"), links))).join("");

const file = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 2h5l3 3v9H4z"/><path d="M9 2v3h3"/></svg>';
export const youHtml = (text, files = []) => files.map((f) => `<div class="att mono">${file}${esc(f.name)}</div>`).join("") + `<p>${esc(text).replace(/\n/g, "<br>")}</p>`;
export const stepHtml = (s) => `<span class="st-ic">${s.state === "run" ? '<i class="spin"></i>' : s.state === "err" ? "!" : '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="m3.5 8.5 3 3 6-7"/></svg>'}</span><span>${esc(s.label)}</span><small class="mono">${esc(s.detail || "")}</small>` +
  (s.code ? `<details class="run"><summary class="mono">Code${s.out ? " and output" : ""}</summary><pre class="code mono">${esc(s.code)}</pre>${s.out ? `<pre class="out mono">${esc(s.out)}</pre>` : ""}</details>` : "");
