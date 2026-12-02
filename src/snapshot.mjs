// src/snapshot.mjs
// Records, once per UTC+8 day, every liquid Polymarket contract whose underdog
// side is trading at or below the extreme-price threshold - *before* it resolves.
//
//   node src/snapshot.mjs
//
// The whole point of this file is the timestamp: it must run while the markets
// are still open. A snapshot taken after resolution proves nothing, so the
// record stores the fetch time and the chain stores when it was written.

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { collectExtremes } from './lib/pm.mjs';
import { publish, readIndex } from './lib/ledger.mjs';
import { utc8Date, iso } from './lib/util.mjs';

const ROOT = path.resolve(process.env.PM_ROOT || path.join(path.dirname(fileURLToPath(import.meta.url)), '..'));

const MAX_MARKETS = Number(process.env.MAX_MARKETS || 400);
const MAX_UNDERDOG = Number(process.env.MAX_UNDERDOG || 0.1);
const MIN_UNDERDOG = Number(process.env.MIN_UNDERDOG || 0.01);
const MIN_VOLUME = Number(process.env.MIN_VOLUME || 50000);

async function main() {
  const now = Date.now();
  const day = utc8Date(now);
  const id = `s-${day}`;

  const already = readIndex(ROOT).some((e) => e.id === id);
  if (already) {
    console.log(`[snapshot] ${day} already recorded - nothing to do (append-only).`);
    return;
  }

  console.log(`[snapshot] scanning Polymarket for underdog ${(MIN_UNDERDOG * 100).toFixed(1)}-${(MAX_UNDERDOG * 100).toFixed(1)}c, volume >= $${MIN_VOLUME.toLocaleString('en-US')}`);
  const picked = await collectExtremes({
    maxMarkets: MAX_MARKETS,
    maxUnderdogPrice: MAX_UNDERDOG,
    minUnderdogPrice: MIN_UNDERDOG,
    minVolumeUsd: MIN_VOLUME,
    nowMs: now,
  });

  if (picked.length === 0) {
    console.error('[snapshot] no eligible markets found - refusing to write an empty record');
    process.exitCode = 1;
    return;
  }

  const payload = {
    schema: 'pm-calibration/snapshot/v1',
    kind: 'snapshot',
    snapshotDateUtc8: day,
    takenAtIso: iso(now),
    source: 'https://gamma-api.polymarket.com/markets',
    selection: {
      venue: 'Polymarket',
      type: 'binary',
      maxUnderdogPrice: MAX_UNDERDOG,
      minUnderdogPrice: MIN_UNDERDOG,
      minVolumeUsd: MIN_VOLUME,
      ordering: 'volume24hr desc',
      cap: MAX_MARKETS,
      note: 'underdog = the outcome trading below 50c; price recorded is that outcome\'s own price at fetch time; sub-1c quotes excluded as below tick size',
    },
    marketCount: picked.length,
    markets: picked.map((r) => ({
      marketId: r.marketId,
      question: r.question,
      underdogSide: r.underdogSide,
      underdogPrice: r.underdogPrice,
      favouritePrice: r.favouritePrice,
      endDateIso: r.endDateIso,
      volumeUsd: Math.round(r.volumeUsd),
      liquidityUsd: Math.round(r.liquidityUsd),
    })),
  };

  const { entry } = publish(ROOT, { type: 'snapshot', id, payload });

  console.log(`[snapshot] recorded ${picked.length} contracts as ${id}`);
  console.log(`[snapshot] head ${entry.sha256.slice(0, 16)}…  seq ${entry.seq}`);
  const cheapest = picked.slice().sort((a, b) => a.underdogPrice - b.underdogPrice)[0];
  console.log(`[snapshot] cheapest underdog: ${(cheapest.underdogPrice * 100).toFixed(2)}c  ${cheapest.question.slice(0, 70)}`);
}

main().catch((err) => {
  console.error('[snapshot] failed:', err.message);
  process.exitCode = 1;
});
