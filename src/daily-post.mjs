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
import { translateAll } from './translate.mjs';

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

function galleryHtml({ day, stamp, picks, caption }) {
  const date = stamp.slice(0, 10);
  const cell = (n, title, note) => `
      <figure class="shot">
        <a href="card-${n}.png" target="_blank"><img src="card-${n}.png" alt="${title}"></a>
        <figcaption>
          <div class="ct">${title}<span>${note}</span></div>
          <a class="dl" href="card-${n}.png" download="${date}-${title}.png">下载</a>
        </figcaption>
      </figure>`;

  return `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8">
<title>今日三张 · ${date}</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  body{background:#f4f6fa;color:#121a26;font-family:"Microsoft YaHei","PingFang SC","Segoe UI",sans-serif;
       -webkit-font-smoothing:antialiased;padding:48px 40px 80px}
  .wrap{max-width:1180px;margin:0 auto}
  .hd{display:flex;justify-content:space-between;align-items:baseline;border-bottom:1px solid #dde3ec;padding-bottom:18px}
  h1{font-size:30px;letter-spacing:-.5px}
  .hd .sub{font-size:14px;color:#6b7a90;letter-spacing:1px;font-family:Consolas,monospace}
  h2{font-size:17px;margin:44px 0 6px}
  .hint{font-size:14px;color:#6b7a90;line-height:1.7;margin-bottom:22px}
  .row{display:grid;grid-template-columns:repeat(3,1fr);gap:24px}
  .shot{background:#fff;border:1px solid #e2e8f1;border-radius:12px;overflow:hidden;
        box-shadow:0 1px 3px rgba(18,26,38,.06)}
  .shot img{width:100%;display:block;aspect-ratio:9/16;object-fit:cover}
  .shot figcaption{display:flex;justify-content:space-between;align-items:center;padding:14px 16px;border-top:1px solid #eef2f8}
  .ct{font-size:15px;font-weight:700}
  .ct span{display:block;font-size:12px;color:#6b7a90;font-weight:400;margin-top:3px}
  .dl{font-size:13px;color:#fff;background:#2f6bff;border-radius:7px;padding:7px 15px;text-decoration:none}
  .dl:hover{background:#1f57e0}
  .shot:hover{box-shadow:0 6px 20px rgba(18,26,38,.10)}
  .long{background:#fff;border:1px solid #e2e8f1;border-radius:12px;padding:18px;display:flex;gap:24px;align-items:flex-start}
  .long img{width:200px;height:520px;object-fit:cover;object-position:top;border-radius:8px;border:1px solid #eef2f8;display:block}
  .long .info{font-size:14px;color:#4a5a72;line-height:1.85}
  .long .info b{color:#121a26}
  pre{background:#fff;border:1px solid #e2e8f1;border-radius:12px;padding:20px 22px;font-size:14px;
      line-height:1.85;white-space:pre-wrap;word-break:break-word;color:#243447;
      font-family:"Microsoft YaHei","PingFang SC",sans-serif}
  .copy{margin-top:12px;font-size:13px;border:1px solid #cfd8e6;background:#fff;color:#2f6bff;
        border-radius:7px;padding:8px 16px;cursor:pointer}
  .copy:hover{background:#f0f5ff}
  .foot{margin-top:46px;font-size:13px;color:#7b8a9e;line-height:1.9;border-top:1px solid #dde3ec;padding-top:18px}
  code{font-family:Consolas,monospace;color:#2f6bff}
  @media(max-width:900px){.row{grid-template-columns:1fr}.long{flex-direction:column}.long img{width:100%}}
</style></head><body><div class="wrap">
  <div class="hd">
    <h1>今日配图 · 第 ${day} 天</h1>
    <div class="sub">${stamp} UTC+8</div>
  </div>

  <h2>① 三张竖图（TikTok / 小红书 / 相册）</h2>
  <div class="hint">1080×1920，点「下载」存到下载文件夹；也可以右键图片另存为。</div>
  <div class="row">
    ${cell(1, '上 · 一个市场', picks[0] ? `押「会」${cents(picks[0].underdogPrice)}` : '')}
    ${cell(2, '中 · 今天三个', '价格与成交额')}
    ${cell(3, '下 · 我在记什么', '哈希链凭证')}
  </div>

  <h2>② 长图（X 用，三张上下连）</h2>
  <div class="hint">一张 1080×5760，发 X 时贴这一张，滑动是连续的三段，不会被切成九宫格。</div>
  <div class="long">
    <img src="card-stack.png" alt="上下连长图">
    <div class="info">
      <b>card-stack.png</b><br>
      就是把上、中、下三张无缝拼起来，尺寸 1080×5760。<br>
      左边只是顶部一段的预览，下载下来才是完整的五倍长。<br>
      发 X 时贴这一张，配下面的文字。
      <div style="margin-top:14px"><a class="dl" href="card-stack.png" download="${date}-长图.png">下载长图</a></div>
    </div>
  </div>

  <h2>③ 配文（复制粘贴到 X / TikTok）</h2>
  <pre id="cap">${esc(caption)}</pre>
  <button class="copy" onclick="navigator.clipboard.writeText(document.getElementById('cap').innerText).then(()=>{this.innerText='已复制';setTimeout(()=>this.innerText='复制文案',1600)})">复制文案</button>

  <div class="foot">
    桌面上也存了一份：<code>桌面\\pm-calibration\\${date}\\</code>（三张 + 长图 + 文案）。<br>
    数据源 Polymarket · 图片由本机 Chrome 无头渲染 · 改价目请跑 <code>每日三张.cmd</code>。
  </div>
</div></body></html>`;
}

async function main() {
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

  // Chinese wording for the three questions. Cached, so a market keeps the
  // same translation every day it appears.
  const zh = await translateAll(picks.map((p) => p.question));
  for (const p of picks) p.zh = zh.get(p.question) || null;

  // --- caption -------------------------------------------------------------
  const lead = picks[0];
  const lines = [];
  lines.push(`今天市场给「${lead.zh || lead.question}」的定价是 ${cents(lead.underdogPrice)}，也就是 ${(lead.underdogPrice * 100).toFixed(1)}% 的概率 —— 成交额 ${usd(lead.volumeUsd)}。`);
  lines.push(`（图 1 是它，图 2 是今天最离谱的三个，图 3 是我在记什么）`);
  lines.push('');
  for (const p of picks) {
    lines.push(`· ${p.zh || p.question}`);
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
  const band = { a: 0, b: 0, c: 0 };
  for (const m of snap.markets) {
    if (m.underdogPrice <= 0.02) band.a += 1;
    else if (m.underdogPrice <= 0.05) band.b += 1;
    else band.c += 1;
  }
  const seriesFiles = buildSeries(OUT, {
    day,
    total: snap.markets.length,
    penny: pennyCount,
    band,
    picks,
    head: chain.head,
    entries: chain.entries,
    ok: chain.ok,
    stamp: utc8Stamp(Date.now()),
  });

  console.log(`[post] picks: ${picks.length} · penny band ${pennyCount}/${snap.markets.length}`);
  console.log(`[post] wrote out/post-zh.txt, out/post-en.txt, out/card.html`);
  console.log(`[post] series: ${seriesFiles.map((f) => path.basename(f)).join(', ')}`);

  fs.writeFileSync(path.join(OUT, 'gallery.html'), galleryHtml({ day, stamp: utc8Stamp(Date.now()), picks, caption: lines.join('\n') }), 'utf8');
  console.log('[post] wrote out/gallery.html');
  for (const p of picks) console.log(`   ${cents(p.underdogPrice).padStart(7)}  ${usd(p.volumeUsd).padStart(6)}  ${p.question.slice(0, 64)}`);
}

main();
