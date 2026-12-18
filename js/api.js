// Where the engine lives. Pages served by the engine itself call it same-origin; everywhere else (usevram.fun, github.io) calls the Railway URL.
export const ENGINE = "https://vram-production.up.railway.app";
// A local run of the engine (localhost / 127.0.0.1) talks to itself, never to production.
export const API = location.origin === ENGINE || /^(localhost|127\.0\.0\.1)$/.test(location.hostname) ? "" : ENGINE;

let token = localStorage.getItem("vram.token") || "";
export const session = {
  get token() { return token; },
  set(t) { token = t || ""; t ? localStorage.setItem("vram.token", t) : localStorage.removeItem("vram.token"); },
};

export async function call(path, { method = "GET", body, headers = {}, raw = false } = {}) {
  const h = { ...headers };
  if (token) h.Authorization = `Bearer ${token}`;
  let b = body;
  if (body && !(body instanceof Blob) && !(body instanceof ArrayBuffer)) { h["Content-Type"] = "application/json"; b = JSON.stringify(body); }
  const r = await fetch(API + path, { method, headers: h, body: b });
  if (raw) return r;
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && token) { session.set(""); }
  if (!r.ok) throw Object.assign(new Error(j.error || `Error ${r.status}`), { status: r.status });
  return j;
}

const A = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
export function b58(bytes) {
  let x = 0n;
  for (const b of bytes) x = (x << 8n) + BigInt(b);
  let s = "";
  while (x > 0n) { s = A[Number(x % 58n)] + s; x /= 58n; }
  for (const b of bytes) { if (b === 0) s = "1" + s; else break; }
  return s;
}

export const provider = () => window.phantom?.solana || window.solflare || window.backpack || window.solana || null;
