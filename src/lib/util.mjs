// src/lib/util.mjs
// Dependency-free helpers. No npm packages in this project.

import crypto from 'node:crypto';

export const DAY_MS = 86400000;
export const UTC8_OFFSET_MS = 8 * 3600000;

export function sha256Hex(input) {
  return crypto.createHash('sha256').update(input).digest('hex');
}

/** Deterministic JSON: keys sorted recursively, no insignificant whitespace. */
export function canonicalJson(value) {
  return JSON.stringify(sortDeep(value));
}

function sortDeep(v) {
  if (Array.isArray(v)) return v.map(sortDeep);
  if (v && typeof v === 'object') {
    const out = {};
    for (const k of Object.keys(v).sort()) out[k] = sortDeep(v[k]);
    return out;
  }
  return v;
}

export function iso(ms) {
  return new Date(ms).toISOString();
}

/** YYYY-MM-DD in UTC+8 (the author's working day, stated on every record). */
export function utc8Date(ms) {
  return new Date(ms + UTC8_OFFSET_MS).toISOString().slice(0, 10);
}

export function utc8Stamp(ms) {
  const d = new Date(ms + UTC8_OFFSET_MS);
  const p = (x) => String(x).padStart(2, '0');
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function round(v, n = 4) {
  if (v === null || v === undefined || Number.isNaN(v)) return null;
  const f = 10 ** n;
  return Math.round(v * f) / f;
}
