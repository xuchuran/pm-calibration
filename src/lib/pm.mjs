// src/lib/pm.mjs
// Thin client for Polymarket's public Gamma API. No key, no auth, no npm.
//
// The only thing this module decides is *what counts as a contract we record*:
// a binary market whose underdog side currently trades at or below a threshold.
// Everything about resolution comes from the same endpoint later, so a reader
// can re-fetch any market id and compare it with what we recorded.

import { sleep } from './util.mjs';

const GAMMA = 'https://gamma-api.polymarket.com';
const UA = 'pm-calibration/1.0 (public calibration record; contact: repo owner)';

async function fetchJson(url, tries = 3) {
  let lastErr;
  for (let i = 0; i < tries; i++) {
    try {
      const ctl = new AbortController();
      const timer = setTimeout(() => ctl.abort(), 25000);
      const res = await fetch(url, { headers: { 'User-Agent': UA, accept: 'application/json' }, signal: ctl.signal });
      clearTimeout(timer);
      if (res.status === 429) {
        await sleep(1500 * (i + 1));
        lastErr = new Error('429 rate limited');
        continue;
      }
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
      return await res.json();
    } catch (err) {
      lastErr = err;
      if (i < tries - 1) await sleep(800 * (i + 1));
    }
  }
  throw lastErr;
}

function parseJsonArray(v) {
  if (Array.isArray(v)) return v;
  if (typeof v !== 'string') return null;
  try {
    const a = JSON.parse(v);
    return Array.isArray(a) ? a : null;
  } catch {
    return null;
  }
}

/**
 * Normalise one Gamma market into the minimal shape we record, or null when the
 * market is not eligible (not binary, no price, already closed, missing dates).
 */
export function normalise(m) {
  const outcomes = parseJsonArray(m.outcomes);
  const prices = parseJsonArray(m.outcomePrices);
  if (!outcomes || !prices || outcomes.length !== 2 || prices.length !== 2) return null;

  const p0 = Number(prices[0]);
  const p1 = Number(prices[1]);
  if (!Number.isFinite(p0) || !Number.isFinite(p1)) return null;
  if (p0 <= 0 || p0 >= 1) return null;

  const endMs = Date.parse(m.endDate);
  if (!Number.isFinite(endMs)) return null;

  // Underdog = the outcome trading below 50c. Both a cheap YES and a cheap NO
  // are the same phenomenon, so we always record the underdog's own price.
  const firstIsUnderdog = p0 <= p1;
  const underdogSide = String(firstIsUnderdog ? outcomes[0] : outcomes[1]);
  const underdogPrice = firstIsUnderdog ? p0 : p1;
  const favouriteSide = String(firstIsUnderdog ? outcomes[1] : outcomes[0]);
  const favouritePrice = firstIsUnderdog ? p1 : p0;

  return {
    marketId: String(m.id),
    conditionId: m.conditionId ? String(m.conditionId) : null,
    slug: m.slug || null,
    question: String(m.question || '').replace(/\s+/g, ' ').trim().slice(0, 180),
    outcomes: [String(outcomes[0]), String(outcomes[1])],
    underdogSide,
    underdogPrice,
    favouriteSide,
    favouritePrice,
    endDateIso: new Date(endMs).toISOString(),
    endMs,
    volumeUsd: Number(m.volumeNum ?? m.volume ?? 0) || 0,
    liquidityUsd: Number(m.liquidityNum ?? m.liquidity ?? 0) || 0,
    closed: Boolean(m.closed),
    resolutionStatus: m.umaResolutionStatus || null,
  };
}

/**
 * Whether this market is a candidate for the extreme-price sample.
 *
 * The 1c floor is deliberate: Polymarket's tick is a whole cent on most books,
 * so anything quoted below it is a stale or mid-book artefact rather than a
 * price anyone could have traded. Keeping those would swamp the cheap bucket
 * with numbers that mean nothing.
 */
export function isExtreme(rec, { maxUnderdogPrice = 0.1, minUnderdogPrice = 0.01, minVolumeUsd = 50000, nowMs = Date.now() } = {}) {
  if (!rec) return false;
  if (rec.closed) return false;
  if (rec.endMs <= nowMs) return false;
  if (rec.volumeUsd < minVolumeUsd) return false;
  return rec.underdogPrice >= minUnderdogPrice && rec.underdogPrice <= maxUnderdogPrice;
}

/**
 * Walk the open-market listing (most active first) and return the eligible
 * extreme-price contracts, highest volume first.
 */
export async function collectExtremes(opts = {}) {
  const {
    maxMarkets = 400,
    maxPages = 21,
    pageSize = 100,
    maxUnderdogPrice = 0.1,
    minUnderdogPrice = 0.01,
    minVolumeUsd = 50000,
    nowMs = Date.now(),
  } = opts;

  const picked = [];
  const seen = new Set();

  for (let page = 0; page < maxPages; page++) {
    const url = `${GAMMA}/markets?limit=${pageSize}&offset=${page * pageSize}` +
      '&active=true&closed=false&order=volume24hr&ascending=false';
    let rows;
    try {
      rows = await fetchJson(url);
    } catch (err) {
      // Gamma rejects offset >= 2100 with 422. That is the end of the listable
      // book, not a failure - stop walking instead of losing the whole run.
      if (page === 0) throw err;
      console.log(`[pm] pagination stopped at offset ${page * pageSize}: ${err.message}`);
      break;
    }
    if (!Array.isArray(rows) || rows.length === 0) break;

    for (const m of rows) {
      const rec = normalise(m);
      if (!rec || seen.has(rec.marketId)) continue;
      seen.add(rec.marketId);
      if (isExtreme(rec, { maxUnderdogPrice, minVolumeUsd, nowMs })) picked.push(rec);
    }

    if (picked.length >= maxMarkets) break;
    await sleep(120);
  }

  picked.sort((a, b) => b.volumeUsd - a.volumeUsd);
  return picked.slice(0, maxMarkets);
}

/** Current state of one market, used at settlement time. */
export async function getMarket(marketId) {
  const m = await fetchJson(`${GAMMA}/markets/${encodeURIComponent(marketId)}`);
  return Array.isArray(m) ? m[0] : m;
}

/**
 * Who won. Returns null while the market is still open.
 * Polymarket writes the resolved outcome as prices of exactly 1 and 0.
 */
export function resolvedOutcome(m) {
  const outcomes = parseJsonArray(m.outcomes);
  const prices = parseJsonArray(m.outcomePrices);
  if (!outcomes || !prices || outcomes.length !== 2) return null;
  const p0 = Number(prices[0]);
  const p1 = Number(prices[1]);
  if (!(p0 === 1 && p1 === 0) && !(p0 === 0 && p1 === 1)) return null;
  return {
    winnerSide: String(p0 === 1 ? outcomes[0] : outcomes[1]),
    resolutionStatus: m.umaResolutionStatus || null,
    closedAtIso: m.closedTime || m.updatedAt || null,
  };
}
