# pm-calibration

**A forward-recorded, hash-chained calibration record of Polymarket's extreme-price contracts.**

预测市场极限价格（长尾 ≤10 美分）的校准记录：结果出来**之前**把价格快照写进哈希链，事后对账，公开误差。

Live record: **https://xuchuran.github.io/pm-calibration/**

---

## What this repo actually is

Every day the collector asks Polymarket for binary markets whose underdog side is trading between
1 and 10 cents, keeps the liquid ones, and writes their prices into an append-only ledger. When a
market later resolves, the settlement script writes the outcome into the same chain. Nothing is
edited afterwards - every record carries the hash of the one before it.

The output is not a trading strategy. It is a **measurement**: at which prices does the crowd's
implied probability diverge from the realised frequency, and by how much, on data that could not
have been chosen after the fact.

## Why the timestamps matter

The value of this dataset is entirely in the ordering:

```
snapshot written  →  market resolves  →  outcome appended
```

A calibration table built from resolved markets alone can always be curated. A table where each
price was hashed into a chain *before* the result existed cannot be. That is the only structural
advantage this project has over reading the same numbers off a dashboard, so the pipeline never
backfills, never overwrites, and `publish()` refuses to write over an existing record.

## Verify it yourself

```bash
node verify-ledger.mjs
```

This recomputes `sha256(canonicalJson(payload))` for every record, re-links the chain from the
genesis hash, and fails loudly if a price was edited, a record deleted, or one inserted mid-chain.
No dependencies, no trust in the author required.

## Commands

```bash
node src/snapshot.mjs     # record today's extreme-price contracts   (once per UTC+8 day)
node src/settle.mjs       # append outcomes for contracts past endDate
node src/report.mjs       # rebuild out/dashboard.html
node verify-ledger.mjs    # recompute the whole chain
```

On Windows: `run-daily.cmd` runs all four in order.

Environment overrides: `MIN_UNDERDOG` (0.01), `MAX_UNDERDOG` (0.10), `MIN_VOLUME` (50000),
`MAX_MARKETS` (400), `PM_ROOT`.

## Layout

```
snapshots/s-YYYY-MM-DD.json    one per day: every eligible contract and its price at fetch time
settlements/r-*.json           outcomes appended once those contracts resolve
index/LEDGER.jsonl             seq · type · file · sha256 · prevSha256
out/dashboard.html            generated view (buckets, calibration curve, latest resolutions)
```

## What this does NOT prove

Being explicit, because the temptation to over-read this dataset is large:

- **Prices are quotes, not fills.** The recorded number is the market's printed price, not an
  executable one. Fees, spread and depth are not modelled, so every per-$1 figure shown is an
  upper bound.
- **The sample accrues slowly.** Contracts resolve on their own schedule; the first weeks are an
  inventory, not a result. A bucket with `n < 30` means nothing.
- **Selection is by volume, not by chance.** Only markets above a $50k lifetime volume floor are
  recorded, and only the 400 most active per day. That is a deliberate liquidity filter, and it
  means the sample describes liquid extreme-price contracts, not all of them.
- **This is not alpha.** Even a clear, persistent miscalibration here would be a fact about the
  price of lottery tickets, not a strategy that survives fees, capacity limits and the fact that
  the mispricing has been shrinking.
- **One venue.** Polymarket only. Kalshi's structure differs and is not covered.

## Provenance

Data: `https://gamma-api.polymarket.com/markets` (public, unauthenticated).
Resolution rule: the outcome whose resolved price is exactly `1`; `underdogWon` is whether that
outcome equals the side recorded in the snapshot.

The ledger construction is shared with the author's BTC volatility record, so the two datasets can
be verified with the same mental model.
