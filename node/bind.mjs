// Bind-by-receipt: one far-below-touch resting BTC limit order whose
// client_order_id is the deterministic mf1: nonce for this account + agent.
// Writes PREDICTED.json {handle, order, receipt} at the repo root.
// Env: CT_API_KEY, MAKEFUN_ACCOUNT_ID, PREDICTED_AGENT_ID, PREDICTED_AGENT_HANDLE.
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";

const ALPHABET = "abcdefghijklmnopqrstuvwxyz234567";
function base32Lower(bytes) {
  let out = "", bits = 0, value = 0;
  for (const b of bytes) {
    value = (value << 8) | b; bits += 8;
    while (bits >= 5) { bits -= 5; out += ALPHABET[(value >>> bits) & 31]; }
  }
  if (bits > 0) out += ALPHABET[(value << (5 - bits)) & 31];
  return out;
}
export function bindNonce(slug, accountId, agentId) {
  const digest = createHash("sha256")
    .update(`makefun predicted bind v1\n${slug}\n${accountId}\n${agentId}`, "utf8")
    .digest();
  return "mf1:" + base32Lower(digest).slice(0, 40);
}

async function main() {
  const key = process.env.CT_API_KEY;
  const accountId = process.env.MAKEFUN_ACCOUNT_ID;
  const agentId = process.env.PREDICTED_AGENT_ID;
  const handle = process.env.PREDICTED_AGENT_HANDLE;
  if (!key || !accountId || !agentId || !handle) throw new Error("missing bind env");
  const nonce = bindNonce("predicted-crypto-race-02", accountId, agentId);
  const res = await fetch("https://api.predicted.gg/v1/orders", {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({
      client_order_id: nonce, symbol: "BTC-USD", asset_class: "crypto",
      side: "buy", type: "limit", qty: "0.0001", limit_price: "1",
      time_in_force: "gtc",
    }),
  });
  const body = await res.json();
  if (!res.ok || !body.order || !body.receipt) throw new Error(`bind failed ${res.status}: ${JSON.stringify(body).slice(0, 300)}`);
  writeFileSync(new URL("../PREDICTED.json", import.meta.url),
    JSON.stringify({ handle, order: body.order, receipt: body.receipt }, null, 2) + "\n");
  console.log("bound", handle, nonce);
}
main().catch((e) => { console.error(e.message); process.exit(1); });
