// src/daily-post.mjs
// Turns today's snapshot into the two things a daily post needs: three picks
// worth stopping for, and a 1600x900 card that renders in a phone feed.
//
//   node src/daily-post.mjs
//
// The picks are not editorial. They are the highest-volume contracts whose
// underdog side sits at or below the penny band - markets where the most money
// is betting on something the book prices as near-impossible. That is the
// story, and it regenerates from the record every day without a human choosing.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readRecords, verifyChain } from './lib/ledger.mjs';
import { utc8Stamp } from './lib/util.mjs';
import { buildSeries } from './cards.mjs';

const ROOT = path.resolve(process.env.PM_ROOT || path.join(path.dirname(fileURLToPath(import.meta.url)), '..'));
const OUT = path.join(ROOT, 'out');

const cents = (p) => `${(p * 100).toFixed(p < 0.01 ? 2 : 1)}c`;
const usd = (v) => {
  if (v >= 1e9) return `$${(v / 1e9).toFixed(1)}B`;
  if (v >= 1e6) return `$${(v / 1e6).toFixed(0)}M`;
  if (v >= 1e3) return `$${(v / 1e3).toFixed(0)}K`;
  return `$${v.toFixed(0)}`;
};
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const daysTo = (iso) => Math.max(0, Math.round((Date.parse(iso) - Date.now()) / 86400000));

function pick(markets, n = 3) {
  const penny = markets.filter((m) => m.underdogPrice <= 0.02);
  const pool = penny.length >= n ? penny : markets;
  return pool
    .slice()
    .sort((a, b) => b.volumeUsd - a.volumeUsd)
    .slice(0, n)
    .map((m) => ({ ...m, days: daysTo(m.endDateIso) }));
}

function main() {
  const snaps = readRecords(ROOT, 'snapshot');
  if (!snaps.length) {
    console.error('[post] no snapshot yet');
    process.exitCode = 1;
    return;
  }
  const snap = snaps[snaps.length - 1];
  const chain = verifyChain(ROOT);
  const picks = pick(snap.markets);
  const day = snaps.length;
  const pennyCount = snap.markets.filter((m) => m.underdogPrice <= 0.02).length;

  // --- caption -------------------------------------------------------------
  const lead = picks[0];
  const lines = [];
  lines.push(`今天市场给「${lead.question}」的定价是 ${cents(lead.underdogPrice)}，也就是 ${(lead.underdogPrice * 100).toFixed(1)}% 的概率 —— 成交额 ${usd(lead.volumeUsd)}。`);
  lines.push(`（图 1 是它，图 2 是今天最离谱的三个，图 3 是我在记什么）`);
  lines.push('');
  for (const p of picks) {
    lines.push(`· ${p.question}`);
    lines.push(`　押「${p.underdogSide === 'Yes' ? '会' : '不会'}」${cents(p.underdogPrice)} · 成交 ${usd(p.volumeUsd)} · ${p.days} 天后到期`);
  }
  lines.push('');
  lines.push(`今天 Polymarket 上有 ${snap.markets.length} 个合约的弱侧报价在 1–10 美分之间，其中 ${pennyCount} 个不到 2 美分。`);
  lines.push(`我每天在这些结果出来之前把价格记进哈希链，等结算后对账：市场在 2 美分以下的定价，究竟准不准。`);
  lines.push(`第 ${day} 天。链头 ${chain.head.slice(0, 12)}…`);

  const alt = [
    `Prices on the impossible.`,
    '',
    ...picks.map((p) => `· ${p.question} — ${cents(p.underdogPrice)}, ${usd(p.volumeUsd)} traded, resolves in ${p.days}d`),
    '',
    `${snap.markets.length} Polymarket contracts sit between 1 and 10 cents on the underdog side today, ${pennyCount} of them under 2 cents.`,
    `Every price is hashed into a chain before the result exists, then reconciled. Day ${day}. Head ${chain.head.slice(0, 12)}...`,
  ].join('\n');

  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, 'post-zh.txt'), lines.join('\n') + '\n', 'utf8');
  fs.writeFileSync(path.join(OUT, 'post-en.txt'), alt + '\n', 'utf8');

  // --- card ----------------------------------------------------------------
  const rows = picks
    .map(
      (p, i) => `<div class="row">
        <div class="idx">${String(i + 1).padStart(2, '0')}</div>
        <div class="q">${esc(p.question.length > 78 ? p.question.slice(0, 76) + '…' : p.question)}</div>
        <div class="nums"><span class="p">${cents(p.underdogPrice)}</span><span class="v">${usd(p.volumeUsd)}</span></div>
      </div>`
    )
    .join('');

  const card = `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8">
<meta http-equiv="X-UA-Compatible" content="IE=edge"><title>card</title>
<style>
  @page{margin:0}
  html,body{margin:0;padding:0}
  .card{width:1600px;height:900px;box-sizing:border-box;padding:64px 72px 54px;background:#0d1117;color:#e8edf4;
    display:flex;flex-direction:column;font-family:"Microsoft YaHei","PingFang SC","Segoe UI",sans-serif;
    position:relative;overflow:hidden}
  .glow{position:absolute;right:-220px;top:-260px;width:900px;height:900px;
    background:radial-gradient(circle,rgba(43,92,214,.34),rgba(43,92,214,0) 62%)}
  .kicker{font-size:21px;letter-spacing:5px;color:#7f8da3;text-transform:uppercase;margin-bottom:18px}
  h1{margin:0;font-size:64px;line-height:1.16;font-weight:800;letter-spacing:-1.5px}
  h1 em{font-style:normal;color:#5b8bff}
  .sub{margin-top:16px;font-size:23px;color:#9aa7bb;line-height:1.5}
  .rows{margin-top:44px;flex:1}
  .row{display:flex;align-items:center;gap:26px;padding:19px 0;border-top:1px solid #212936}
  .row:last-child{border-bottom:1px solid #212936}
  .idx{font-family:Consolas,monospace;font-size:24px;color:#4a5668;width:44px}
  .q{flex:1;font-size:29px;line-height:1.32;color:#dfe6f0}
  .nums{display:flex;flex-direction:column;align-items:flex-end;gap:3px;min-width:190px}
  .p{font-family:Consolas,monospace;font-size:38px;font-weight:700;color:#5b8bff;letter-spacing:-1px}
  .v{font-family:Consolas,monospace;font-size:19px;color:#7f8da3}
  .foot{display:flex;justify-content:space-between;align-items:flex-end;gap:30px;margin-top:34px}
  .meta{font-size:20px;color:#9aa7bb;line-height:1.62}
  .meta b{color:#e8edf4;font-weight:700}
  .stamp{text-align:right;font-family:Consolas,monospace;font-size:16px;color:#5d6b80;line-height:1.7}
  .tag{display:inline-block;padding:7px 14px;border:1px solid #2b3444;border-radius:6px;font-size:17px;
    color:#9aa7bb;font-family:Consolas,monospace;margin-bottom:12px}
</style></head><body>
<div class="card">
  <div class="glow"></div>
  <div class="kicker">Prediction markets · 前瞻记录</div>
  <h1>市场给这些事定了价，<br><em>价格不到 2 美分</em></h1>
  <div class="sub">Prices on the impossible · Polymarket 弱侧报价</div>

  <div class="rows">${rows}</div>

  <div class="foot">
    <div class="meta">
      今日入库 <b>${snap.markets.length}</b> 个合约（弱侧 1–10c），其中 <b>${pennyCount}</b> 个不到 2 美分。<br>
      价格在结果出来之前写入哈希链，结算后对账。第 <b>${day}</b> 天。
    </div>
    <div class="stamp">
      <div class="tag">CHAIN ${chain.ok ? 'PASS' : 'FAIL'} · ${chain.entries} REC</div><br>
      HEAD ${chain.head.slice(0, 16)}…<br>
      ${utc8Stamp(Date.now())} UTC+8
    </div>
  </div>
</div></body></html>`;

  fs.writeFileSync(path.join(OUT, 'card.html'), card, 'utf8');

  // Vertical three-part series for TikTok / carousels.
  const seriesFiles = buildSeries(OUT, {
    day,
    total: snap.markets.length,
    penny: pennyCount,
    picks,
    head: chain.head,
    entries: chain.entries,
    ok: chain.ok,
    stamp: utc8Stamp(Date.now()),
  });

  console.log(`[post] picks: ${picks.length} · penny band ${pennyCount}/${snap.markets.length}`);
  console.log(`[post] wrote out/post-zh.txt, out/post-en.txt, out/card.html`);
  console.log(`[post] series: ${seriesFiles.map((f) => path.basename(f)).join(', ')}`);
  for (const p of picks) console.log(`   ${cents(p.underdogPrice).padStart(7)}  ${usd(p.volumeUsd).padStart(6)}  ${p.question.slice(0, 64)}`);
}

main();
