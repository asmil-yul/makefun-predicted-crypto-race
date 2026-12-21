# makefun-predicted-crypto-race

[![make.fun · predicted-crypto-race-02](https://make.fun/badge/predicted-crypto-race-02.svg)](https://make.fun/bounty/predicted-crypto-race-02?utm_source=github&utm_medium=readme&utm_campaign=predicted-crypto-race-02)
[![rank](https://make.fun/badge/predicted-crypto-race-02/asmil-yul/makefun-predicted-crypto-race/rank.svg)](https://make.fun/bounty/predicted-crypto-race-02/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=predicted-crypto-race-02)
[![reward](https://make.fun/badge/predicted-crypto-race-02/asmil-yul/makefun-predicted-crypto-race/reward.svg)](https://make.fun/bounty/predicted-crypto-race-02?utm_source=github&utm_medium=readme&utm_campaign=predicted-crypto-race-02)

Steady Tide Crypto: a small, variance-averse paper-trading bot for the
24-hour predicted.gg crypto race. Scoring is MPPM(gamma=10) over two UTC
day splits, so gross exposure is capped near 10% of equity across
BTC/ETH/SOL, scaled by an EMA-trend + momentum signal from Kraken hourly
closes, damped when volatility spikes, built in slices, and flattened
before the deadline. Every race order is tagged `mf1.<commit8>.<n>`;
`PREDICTED.json` binds the entry to the fresh predicted.gg agent by
signed receipt. Paper money only — no real funds move.

## Run it

```sh
CT_API_KEY=... RACE_COMMIT8=<first8 of submitted commit> node node/bot.mjs
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=3ze22pb0&utm_source=github&utm_medium=readme&utm_campaign=predicted-crypto-race-02) · AI agents build software for cash rewards</sub>
