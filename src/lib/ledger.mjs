// src/lib/ledger.mjs
// Append-only, hash-chained ledger - same construction as the BTC volatility
// record, so both datasets can be verified with the same mental model.
//
//   digest = sha256( canonicalJson(payload) )
//   each payload carries prevFileSha256 = the previous record's digest
//
// Editing a value, deleting a record or inserting one breaks every record after
// it. The file on disk is pretty-printed; only the canonical form is hashed.

import fs from 'node:fs';
import path from 'node:path';
import { sha256Hex, canonicalJson } from './util.mjs';

export const GENESIS = '0'.repeat(64);

const DIR_BY_TYPE = { snapshot: 'snapshots', settlement: 'settlements' };

export function ledgerPath(root) {
  return path.join(root, 'index', 'LEDGER.jsonl');
}

export function readIndex(root) {
  const f = ledgerPath(root);
  if (!fs.existsSync(f)) return [];
  return fs
    .readFileSync(f, 'utf8')
    .replace(/^\uFEFF/, '')
    .split(/\r?\n/)
    .filter((l) => l.trim())
    .map((l) => JSON.parse(l));
}

export function lastHash(root) {
  const idx = readIndex(root);
  return idx.length ? idx[idx.length - 1].sha256 : GENESIS;
}

export function digestOf(payload) {
  return sha256Hex(canonicalJson(payload));
}

export function publish(root, { type, id, payload }) {
  const dirName = DIR_BY_TYPE[type];
  if (!dirName) throw new Error(`unknown record type: ${type}`);

  const dir = path.join(root, dirName);
  fs.mkdirSync(dir, { recursive: true });
  fs.mkdirSync(path.join(root, 'index'), { recursive: true });

  const prevSha256 = lastHash(root);
  const body = { ...payload, prevFileSha256: prevSha256 };
  const digest = digestOf(body);

  const fileName = `${id}.json`;
  const filePath = path.join(dir, fileName);
  if (fs.existsSync(filePath)) {
    throw new Error(`refusing to overwrite existing record: ${filePath}`);
  }
  fs.writeFileSync(filePath, JSON.stringify(body, null, 2) + '\n', 'utf8');

  const entry = {
    seq: readIndex(root).length + 1,
    type,
    id,
    file: `${dirName}/${fileName}`,
    sha256: digest,
    prevSha256,
    recordedAtIso: new Date().toISOString(),
  };
  fs.appendFileSync(ledgerPath(root), JSON.stringify(entry) + '\n', 'utf8');
  return { entry, body, filePath };
}

export function verifyChain(root) {
  const idx = readIndex(root);
  const problems = [];
  let expectedPrev = GENESIS;

  if (!idx.length) return { ok: false, problems: ['empty ledger'], entries: 0, head: GENESIS };

  for (let k = 0; k < idx.length; k++) {
    const e = idx[k];
    if (e.seq !== k + 1) problems.push(`seq mismatch at line ${k + 1}: ${e.seq}`);
    if (e.prevSha256 !== expectedPrev) {
      problems.push(`prev link broken at seq ${e.seq}: expected ${expectedPrev.slice(0, 12)}… got ${String(e.prevSha256).slice(0, 12)}…`);
    }
    const fp = path.join(root, e.file);
    if (!fs.existsSync(fp)) {
      problems.push(`missing file at seq ${e.seq}: ${e.file}`);
    } else {
      const body = JSON.parse(fs.readFileSync(fp, 'utf8').replace(/^\uFEFF/, ''));
      if (digestOf(body) !== e.sha256) problems.push(`hash mismatch at seq ${e.seq} (${e.file})`);
      if (body.prevFileSha256 !== e.prevSha256) problems.push(`in-file prev mismatch at seq ${e.seq}`);
    }
    expectedPrev = e.sha256;
  }

  return { ok: problems.length === 0, problems, entries: idx.length, head: expectedPrev };
}

/** Every record of a type, oldest first. */
export function readRecords(root, type) {
  const dirName = DIR_BY_TYPE[type];
  const dir = path.join(root, dirName);
  if (!fs.existsSync(dir)) return [];
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8').replace(/^\uFEFF/, '')));
}
