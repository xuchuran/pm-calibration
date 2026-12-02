// src/settle.mjs
// Reconciles recorded contracts against Polymarket's resolved outcome.
//
//   node src/settle.mjs
//
// Only contracts whose endDate has passed are queried, so a daily run touches a
// handful of markets rather than the whole book. Resolution is taken from the
// same public endpoint - prices become exactly 1 / 0 - and the winner is written
// into the ledger as its own record, chained after the snapshot it settles.

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getMarket, resolvedOutcome } from './lib/pm.mjs';
import { publish, readRecords } from './lib/ledger.mjs';
import { sleep, iso, utc8Date, utc8Stamp } from './lib/util.mjs';

const ROOT = path.resolve(process.env.PM_ROOT || path.join(path.dirname(fileURLToPath(import.meta.url)), '..'));

async function main() {
  const now = Date.now();

  const snapshots = readRecords(ROOT, 'snapshot');
  if (snapshots.length === 0) {
    console.log('[settle] no snapshots yet - run src/snapshot.mjs first');
    return;
  }

  const settledIds = new Set();
  for (const rec of readRecords(ROOT, 'settlement')) {
    for (const r of rec.results || []) settledIds.add(r.marketId);
  }

  // only look at contracts that should be decided by now
  const due = [];
  const seen = new Set();
  for (const snap of snapshots) {
    for (const m of snap.markets) {
      if (seen.has(m.marketId)) continue;
      seen.add(m.marketId);
      if (settledIds.has(m.marketId)) continue;
      if (Date.parse(m.endDateIso) > now - 0) continue;
      due.push({ ...m, firstSeenSnapshot: snap.snapshotDateUtc8, firstSeenAtIso: snap.takenAtIso });
    }
  }

  if (due.length === 0) {
    console.log(`[settle] nothing due (recorded ${seen.size} contracts, ${settledIds.size} already settled)`);
    return;
  }

  console.log(`[settle] checking ${due.length} contract(s) past endDate`);
  const results = [];
  let stillOpen = 0;
  let errors = 0;

  for (const m of due) {
    try {
      const raw = await getMarket(m.marketId);
      const res = raw ? resolvedOutcome(raw) : null;
      if (!res) {
        stillOpen++;
      } else {
        const underdogWon = res.winnerSide === m.underdogSide;
        results.push({
          marketId: m.marketId,
          question: m.question,
          underdogSide: m.underdogSide,
          underdogPrice: m.underdogPrice,
          favouritePrice: m.favouritePrice,
          winnerSide: res.winnerSide,
          underdogWon,
          // cash payoff per $1 staked on the underdog at the recorded price
          pnlPerDollar: underdogWon ? Number(((1 - m.underdogPrice) / m.underdogPrice).toFixed(4)) : -1,
          endDateIso: m.endDateIso,
          firstSeenSnapshot: m.firstSeenSnapshot,
          resolutionStatus: res.resolutionStatus,
          settledAtIso: iso(now),
        });
      }
    } catch (err) {
      errors++;
      console.error(`[settle] ${m.marketId} failed: ${err.message}`);
    }
    await sleep(150);
  }

  if (results.length === 0) {
    console.log(`[settle] none resolved yet (${stillOpen} still open, ${errors} errors) - no record written`);
    return;
  }

  results.sort((a, b) => a.marketId.localeCompare(b.marketId));
  const id = `r-${utc8Date(now)}-${utc8Stamp(now).slice(11).replace(':', '')}`;
  const payload = {
    schema: 'pm-calibration/settlement/v1',
    kind: 'settlement',
    settledAtIso: iso(now),
    settledDateUtc8: utc8Date(now),
    source: 'https://gamma-api.polymarket.com/markets/{id}',
    rule: 'winner = the outcome whose resolved price is exactly 1; underdogWon = winner equals the side recorded in the snapshot',
    resultCount: results.length,
    results,
  };

  const { entry } = publish(ROOT, { type: 'settlement', id, payload });
  const wins = results.filter((r) => r.underdogWon).length;
  console.log(`[settle] wrote ${results.length} outcomes as ${id}: underdog won ${wins}/${results.length}`);
  console.log(`[settle] head ${entry.sha256.slice(0, 16)}…  seq ${entry.seq}`);
  if (stillOpen) console.log(`[settle] ${stillOpen} still awaiting resolution`);
}

main().catch((err) => {
  console.error('[settle] failed:', err.message);
  process.exitCode = 1;
});
