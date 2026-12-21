// Steady Tide Crypto — live paper bot for predicted-crypto-race-02.
//
// Scoring is MPPM(gamma=10) over two UTC day splits: variance is punished
// roughly five times harder than mean return is rewarded, so this bot trades
// SMALL. Max gross exposure is ~10% of equity across BTC/ETH/SOL, scaled by
// trend strength and cut when hourly volatility spikes. Positions are built
// and unwound in slices (which also clears the >=10 window-fills gate), every
// order is tagged mf1.<commit8>.<n>, and everything is flattened shortly
// before the deadline so the closing equity is locked cash, not mark risk.
//
// Market data: Kraken public OHLC (the venue's own crypto feed source).
// Venue: https://api.predicted.gg, paper only. Env: CT_API_KEY,
// RACE_COMMIT8, optional STATE_FILE, POLL_SEC, RACE_END_ISO, ONCE=1.
import { readFileSync, writeFileSync, existsSync } from "node:fs";

const API = "https://api.predicted.gg";
const KEY = process.env.CT_API_KEY;
const COMMIT8 = (process.env.RACE_COMMIT8 || "").toLowerCase();
const STATE_FILE = process.env.STATE_FILE || "/tmp/steady-tide-state.json";
const POLL_SEC = Math.max(60, Number(process.env.POLL_SEC || 600));
const RACE_END = Date.parse(process.env.RACE_END_ISO || "2026-12-22T21:15:00Z");
if (!KEY || !/^[0-9a-f]{8}$/.test(COMMIT8)) throw new Error("CT_API_KEY and RACE_COMMIT8 required");

// symbol -> [kraken pair, max equity fraction]
const BOOK = {
  "BTC-USD": ["XBTUSD", 0.05],
  "ETH-USD": ["ETHUSD", 0.03],
  "SOL-USD": ["SOLUSD", 0.02],
};
const SLICE_USD = 250;       // max notional per order slice (fills gate + entry smoothing)
const MIN_TRADE_USD = 120;   // ignore dust rebalances
const FLATTEN_MS = 25 * 60 * 1000;

let state = { seq: 0 };
if (existsSync(STATE_FILE)) { try { state = JSON.parse(readFileSync(STATE_FILE, "utf8")); } catch {} }
const save = () => writeFileSync(STATE_FILE, JSON.stringify(state));

async function venue(path, init = {}) {
  const res = await fetch(API + path, {
    ...init,
    headers: { authorization: `Bearer ${KEY}`, "content-type": "application/json" },
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`${path} HTTP ${res.status}: ${JSON.stringify(body).slice(0, 240)}`);
  return body;
}

function ema(xs, n) {
  const k = 2 / (n + 1); let e = xs[0];
  for (const x of xs) e = x * k + e * (1 - k);
  return e;
}

// Trend score in [-1, 1]: EMA12 vs EMA48 on hourly closes, plus 6h momentum,
// damped when hourly realized vol is elevated (variance is the enemy here).
async function signal(pair) {
  const res = await fetch(`https://api.kraken.com/0/public/OHLC?pair=${pair}&interval=60`);
  const doc = await res.json();
  const rows = Object.values(doc.result || {}).find(Array.isArray);
  if (!rows || rows.length < 60) return { score: 0, price: null };
  const closes = rows.map((r) => Number(r[4]));
  const price = closes.at(-1);
  const trend = (ema(closes.slice(-72), 12) / ema(closes.slice(-72), 48) - 1) * 100;
  const mom6 = (price / closes.at(-7) - 1) * 100;
  const rets = closes.slice(-25).map((c, i, a) => (i ? Math.log(c / a[i - 1]) : 0)).slice(1);
  const vol = Math.sqrt(rets.reduce((s, r) => s + r * r, 0) / rets.length) * 100;
  const raw = Math.tanh(trend * 1.4 + mom6 * 0.9);
  const damp = vol > 0.55 ? 0.45 : vol > 0.35 ? 0.7 : 1;
  return { score: raw * damp, price, vol };
}

async function order(symbol, side, notionalUsd, price) {
  // The venue caps an order at 10% of the last minute's traded volume;
  // halve and retry (refusals are not accepted orders) until it fits.
  let size = Math.abs(notionalUsd);
  for (let attempt = 0; attempt < 5; attempt++) {
    state.seq += 1; save();
    const body = {
      client_order_id: `mf1.${COMMIT8}.${state.seq}`,
      symbol, asset_class: "crypto", side, type: "market",
      qty: (size / price).toFixed(6), time_in_force: "gtc",
    };
    try {
      const accepted = await venue("/v1/orders", { method: "POST", body: JSON.stringify(body) });
      console.log(new Date().toISOString(), side, symbol, "$" + size.toFixed(0),
        body.client_order_id, accepted.order?.status || "accepted");
      return accepted;
    } catch (e) {
      if (!/volume_cap/.test(e.message) || size < 30) throw e;
      size /= 2;
    }
  }
}

async function cycle() {
  const account = await venue("/v1/account");
  const equity = Number(account.equity);
  const posDoc = await venue("/v1/positions");
  const positions = new Map((posDoc.items || []).map((p) => [p.symbol, Number(p.qty)]));
  const flatten = Date.now() > RACE_END - FLATTEN_MS;
  console.log(new Date().toISOString(), "equity", equity.toFixed(2), flatten ? "FLATTEN" : "");

  for (const [symbol, [pair, maxFrac]] of Object.entries(BOOK)) {
    const { score, price } = await signal(pair);
    if (!price) continue;
    // Crypto here is cash-only (no shorts). A small always-on sleeve
    // (18% of max) keeps the bot in the race and clearing the fills gate;
    // the trend overlay scales it up only when the signal is positive.
    const frac = maxFrac * (0.18 + 0.82 * Math.max(0, score));
    const target = flatten ? 0 : equity * frac;
    const held = (positions.get(symbol) || 0) * price;
    let delta = target - held;
    if (Math.abs(delta) < MIN_TRADE_USD && !flatten) continue;
    if (flatten && Math.abs(held) < 20) continue;
    // Slice toward target; one slice per cycle keeps variance of entry low
    // and steadily accumulates tagged fills.
    delta = Math.max(-SLICE_USD, Math.min(SLICE_USD, delta));
    if (Math.abs(delta) < 20) continue;
    try { await order(symbol, delta > 0 ? "buy" : "sell", delta, price); }
    catch (e) { console.error(new Date().toISOString(), symbol, e.message); }
  }
}

async function main() {
  for (;;) {
    try { await cycle(); } catch (e) { console.error(new Date().toISOString(), e.message); }
    if (process.env.ONCE === "1" || Date.now() > RACE_END) break;
    await new Promise((r) => setTimeout(r, POLL_SEC * 1000));
  }
}
main();
