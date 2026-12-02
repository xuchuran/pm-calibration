// verify-ledger.mjs
// Recomputes every hash from the record files on disk and re-links the chain.
// Anyone who clones the repo can run this without trusting us:
//
//   node verify-ledger.mjs
//
// It fails loudly if a price was edited, a record was deleted, or one was
// inserted in the middle.

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { verifyChain, readIndex } from './src/lib/ledger.mjs';
import { utc8Stamp } from './src/lib/util.mjs';

const ROOT = path.resolve(process.env.PM_ROOT || path.dirname(fileURLToPath(import.meta.url)));

const idx = readIndex(ROOT);
const res = verifyChain(ROOT);

console.log('--- pm-calibration ledger ---');
console.log(`records : ${res.entries}`);
if (idx.length) {
  console.log(`first   : ${idx[0].id} (${idx[0].type})`);
  console.log(`last    : ${idx[idx.length - 1].id} (${idx[idx.length - 1].type})`);
}
console.log(`head    : ${res.head}`);
console.log(`checked : ${utc8Stamp(Date.now())} UTC+8`);

if (res.ok) {
  console.log('result  : PASS - every record hashes to its index entry and the chain re-links');
  process.exitCode = 0;
} else {
  console.log('result  : FAIL');
  for (const p of res.problems) console.log(`  - ${p}`);
  process.exitCode = 1;
}
