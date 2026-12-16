// Pay for time from the wallet in this browser. The page builds a plain SOL transfer to the treasury that carries
// the quote's reference key, and the wallet shows it, signs it and sends it. Nothing is signed by the page.
import { compile, unsigned, transferIx, b58encode } from "./soltx.js";
import { call } from "./api.js";

// Wallet Standard (Phantom, Solflare, Backpack and the rest register here)
const found = [];
const api = { register: (...ws) => { found.push(...ws); return () => {}; } };
window.addEventListener("wallet-standard:register-wallet", (e) => { try { e.detail(api); } catch {} });
try { window.dispatchEvent(new CustomEvent("wallet-standard:app-ready", { detail: api })); } catch {}

const standard = () => found.find((w) => w.features?.["solana:signAndSendTransaction"] && w.features?.["standard:connect"]);
export const canPay = () => !!(standard() || window.phantom?.solana?.request);

// q: the quote from POST /api/topup. Returns the transaction signature.
export async function payQuote(q) {
  const { blockhash } = await call("/api/blockhash");
  const w = standard();
  if (w) {
    const { accounts } = await w.features["standard:connect"].connect();
    const acc = accounts?.[0];
    if (!acc) throw new Error("The wallet didn't share an account.");
    const tx = unsigned(compile(acc.address, blockhash, [transferIx(acc.address, q.to, q.lamports, q.reference)]));
    const [out] = await w.features["solana:signAndSendTransaction"].signAndSendTransaction({ account: acc, chain: "solana:mainnet", transaction: tx });
    return b58encode(out.signature);
  }
  const p = window.phantom.solana;
  const r = await p.connect();
  const from = (r?.publicKey || p.publicKey).toString();
  const t = compile(from, blockhash, [transferIx(from, q.to, q.lamports, q.reference)]);
  const { signature } = await p.request({ method: "signAndSendTransaction", params: { message: b58encode(t.message) } });
  return signature;
}
