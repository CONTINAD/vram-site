// Tiny Solana transaction builder with no dependencies, shared by the page (pay for time from your wallet) and the
// engine (burn what the treasury bought back). Legacy transactions only; enough for transfers and token burns.
const A = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

export function b58decode(s) {
  let x = 0n;
  for (const c of s) { const d = A.indexOf(c); if (d < 0) throw new Error("bad base58"); x = x * 58n + BigInt(d); }
  const out = [];
  while (x > 0n) { out.push(Number(x & 255n)); x >>= 8n; }
  for (const c of s) { if (c === "1") out.push(0); else break; }
  return Uint8Array.from(out.reverse());
}
export function b58encode(bytes) {
  let x = 0n;
  for (const b of bytes) x = (x << 8n) + BigInt(b);
  let s = "";
  while (x > 0n) { s = A[Number(x % 58n)] + s; x /= 58n; }
  for (const b of bytes) { if (b === 0) s = "1" + s; else break; }
  return s;
}
const key = (k) => { const b = b58decode(k); if (b.length !== 32) throw new Error("bad address " + k); return b; };
function cu16(n) { const o = []; for (;;) { let b = n & 0x7f; n >>= 7; if (n) { o.push(b | 0x80); } else { o.push(b); return o; } } }
const u64 = (n) => { const o = new Uint8Array(8); let x = BigInt(n); for (let i = 0; i < 8; i++) { o[i] = Number(x & 255n); x >>= 8n; } return o; };

export const SYSTEM = "11111111111111111111111111111111";

// ixs: [{ program, accounts: [{ key, signer, writable }], data: Uint8Array }]. The payer signs and pays.
export function compile(payer, blockhash, ixs) {
  const meta = new Map([[payer, { signer: true, writable: true }]]);
  const touch = (k, s, w) => { const m = meta.get(k) || { signer: false, writable: false }; m.signer ||= s; m.writable ||= w; meta.set(k, m); };
  for (const ix of ixs) { for (const a of ix.accounts) touch(a.key, !!a.signer, !!a.writable); touch(ix.program, false, false); }
  const rest = [...meta.keys()].filter((k) => k !== payer);
  const rank = (k) => { const m = meta.get(k); return m.signer ? (m.writable ? 0 : 1) : (m.writable ? 2 : 3); };
  const keys = [payer, ...rest.sort((a, b) => rank(a) - rank(b))];
  const nSig = keys.filter((k) => meta.get(k).signer).length;
  const roSigned = keys.filter((k) => meta.get(k).signer && !meta.get(k).writable).length;
  const roUnsigned = keys.filter((k) => !meta.get(k).signer && !meta.get(k).writable).length;
  const idx = (k) => keys.indexOf(k);
  const bytes = [nSig, roSigned, roUnsigned, ...cu16(keys.length)];
  for (const k of keys) bytes.push(...key(k));
  bytes.push(...key(blockhash), ...cu16(ixs.length));
  for (const ix of ixs) {
    bytes.push(idx(ix.program), ...cu16(ix.accounts.length), ...ix.accounts.map((a) => idx(a.key)), ...cu16(ix.data.length), ...ix.data);
  }
  return { message: Uint8Array.from(bytes), nSig, keys };
}
// the wire format a wallet signs and sends: empty signature slots, then the message
export function unsigned({ message, nSig }) {
  const out = new Uint8Array(cu16(nSig).length + 64 * nSig + message.length);
  out.set(cu16(nSig), 0); out.set(message, cu16(nSig).length + 64 * nSig);
  return out;
}

// SOL transfer that carries a Solana Pay reference key, so the engine can find this exact payment
export function transferIx(from, to, lamports, reference) {
  const data = new Uint8Array(12); data.set([2, 0, 0, 0], 0); data.set(u64(lamports), 4);
  const accounts = [{ key: from, signer: true, writable: true }, { key: to, writable: true }];
  if (reference) accounts.push({ key: reference });
  return { program: SYSTEM, accounts, data };
}
// SPL / Token-2022 BurnChecked: burn `amount` raw units from the owner's token account
export function burnIx(tokenProgram, account, mint, owner, amount, decimals) {
  const data = new Uint8Array(10); data[0] = 15; data.set(u64(amount), 1); data[9] = decimals;
  return { program: tokenProgram, accounts: [{ key: account, writable: true }, { key: mint, writable: true }, { key: owner, signer: true }], data };
}
