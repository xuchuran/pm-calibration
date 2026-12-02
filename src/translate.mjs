// src/translate.mjs
// Polymarket only ships English questions. The cards are read by Chinese
// speakers, so each question is translated once and cached: the same market
// always renders with the same Chinese wording, and re-running the daily
// pipeline costs no network calls.

import fs from 'node:fs';
import path from 'node:path';

const CACHE_DIR = path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..', 'data');
const CACHE_FILE = path.join(CACHE_DIR, 'zh-cache.json');

function load() {
  try {
    return JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8'));
  } catch {
    return {};
  }
}

function save(cache) {
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  fs.writeFileSync(CACHE_FILE, JSON.stringify(cache, null, 2) + '\n', 'utf8');
}

async function request(text) {
  const url =
    'https://translate.googleapis.com/translate_a/single?client=gtx&sl=en&tl=zh-CN&dt=t&q=' +
    encodeURIComponent(text);
  const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`translate http ${res.status}`);
  const json = await res.json();
  const parts = Array.isArray(json?.[0]) ? json[0] : [];
  const out = parts.map((p) => (Array.isArray(p) ? p[0] : '')).join('').trim();
  if (!out) throw new Error('translate empty');
  return out;
}

export async function translateAll(texts) {
  const cache = load();
  const result = new Map();
  let fetched = 0;

  for (const text of texts) {
    if (!text) continue;
    if (cache[text]) {
      result.set(text, cache[text]);
      continue;
    }
    try {
      const zh = await request(text);
      cache[text] = zh;
      result.set(text, zh);
      fetched += 1;
      await new Promise((r) => setTimeout(r, 300));
    } catch (err) {
      // English is still readable; a failed translation must never stop the run.
      console.warn(`[zh] translate failed, keeping english: ${err.message}`);
      result.set(text, null);
    }
  }

  if (fetched) save(cache);
  return result;
}
