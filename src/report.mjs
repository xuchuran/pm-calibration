// src/report.mjs
// Builds out/dashboard.html from the ledger. Pure string templating, no deps.
//
//   node src/report.mjs
//
// Two views of the same records: the underdog side (what happens if you buy the
// cheap tail) and its mirror, the favourite side (what happens if you buy the
// 96c leg). Both are computed from identical settlements, so the two columns are
// exact complements - which is the point: the book cannot be mispriced on both.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readRecords, verifyChain } from './lib/ledger.mjs';
import { utc8Stamp } from './lib/util.mjs';

const ROOT = path.resolve(process.env.PM_ROOT || path.join(path.dirname(fileURLToPath(import.meta.url)), '..'));
const OUT = path.join(ROOT, 'out');

const BUCKETS = [
  { label: '1–2c', lo: 0.01, hi: 0.02 },
  { label: '2–5c', lo: 0.02, hi: 0.05 },
  { label: '5–10c', lo: 0.05, hi: 0.1001 }, // inclusive of exactly 10c
];

const pct = (x, d = 1) => (x === null || x === undefined || Number.isNaN(x) ? '—' : `${(x * 100).toFixed(d)}%`);
const cents = (x) => (x === null || x === undefined ? '—' : `${(x * 100).toFixed(1)}c`);
const money = (x) => (x === null || x === undefined || Number.isNaN(x) ? '—' : `${x >= 0 ? '+' : '−'}$${Math.abs(x).toFixed(2)}`);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function bucketOf(p) {
  for (const b of BUCKETS) if (p >= b.lo && p < b.hi) return b.label;
  return null;
}

function main() {
  const snapshots = readRecords(ROOT, 'snapshot');
  const settlements = readRecords(ROOT, 'settlement');
  const chain = verifyChain(ROOT);

  const seen = new Map(); // marketId -> first snapshot record
  for (const s of snapshots) for (const m of s.markets) if (!seen.has(m.marketId)) seen.set(m.marketId, m);

  const results = [];
  for (const s of settlements) for (const r of s.results) results.push(r);

  const nSettled = results.length;
  const wins = results.filter((r) => r.underdogWon).length;
  const meanPrice = nSettled ? results.reduce((a, r) => a + r.underdogPrice, 0) / nSettled : null;
  const realised = nSettled ? wins / nSettled : null;
  const edge = nSettled ? realised - meanPrice : null;
  const longshotPnl = nSettled ? results.reduce((a, r) => a + r.pnlPerDollar, 0) / nSettled : null;
  // Mirror trade: paying (1 - p) for the favourite returns p / (1 - p) per $1 when it wins.
  const favReturn = (r) => (r.underdogWon ? -1 : r.underdogPrice / (1 - r.underdogPrice));
  const favPnl = nSettled ? results.reduce((a, r) => a + favReturn(r), 0) / nSettled : null;

  const bucketRows = BUCKETS.map((b) => {
    const inv = [...seen.values()].filter((m) => bucketOf(m.underdogPrice) === b.label).length;
    const rs = results.filter((r) => bucketOf(r.underdogPrice) === b.label);
    const n = rs.length;
    const implied = n ? rs.reduce((a, r) => a + r.underdogPrice, 0) / n : null;
    const won = rs.filter((r) => r.underdogWon).length;
    const act = n ? won / n : null;
    const lsPnl = n ? rs.reduce((a, r) => a + r.pnlPerDollar, 0) / n : null;
    const fvPnl = n ? rs.reduce((a, r) => a + favReturn(r), 0) / n : null;
    return { ...b, inv, n, implied, act, gap: n ? act - implied : null, lsPnl, fvPnl };
  });

  const pendingCount = seen.size - nSettled;
  const latestSnap = snapshots.length ? snapshots[snapshots.length - 1] : null;
  const windowStr = snapshots.length
    ? `${snapshots[0].snapshotDateUtc8} → ${snapshots[snapshots.length - 1].snapshotDateUtc8}`
    : '—';

  const settledRows = results
    .slice()
    .sort((a, b) => (a.settledAtIso < b.settledAtIso ? 1 : -1))
    .slice(0, 25)
    .map((r) => {
      const tag = r.underdogWon ? '<span class="tag win">长尾获胜 LONG WON</span>' : '<span class="tag lose">长尾落败 LONG LOST</span>';
      return `<tr>
        <td class="q">${esc(r.question)}</td>
        <td class="num">${esc(r.underdogSide)}</td>
        <td class="num strong">${cents(r.underdogPrice)}</td>
        <td class="num">${esc(r.winnerSide)}</td>
        <td class="num ${r.pnlPerDollar >= 0 ? 'pos' : 'neg'}">${money(r.pnlPerDollar)}</td>
        <td>${tag}</td>
      </tr>`;
    })
    .join('') || `<tr><td colspan="6" class="empty">尚无已结算合约 —— 采集从今天开始，合约到期并结算后此处会自动填充。<br><span class="muted">No settled contracts yet. The record starts today; this table fills as markets resolve.</span></td></tr>`;

  const bucketHtml = bucketRows
    .map((b) => `<tr>
      <td class="num strong">${b.label}</td>
      <td class="num">${b.inv}</td>
      <td class="num">${b.n}</td>
      <td class="num">${b.implied === null ? '—' : cents(b.implied)}</td>
      <td class="num">${b.act === null ? '—' : pct(b.act)}</td>
      <td class="num ${b.gap === null ? '' : b.gap < 0 ? 'neg' : 'pos'}">${b.gap === null ? '—' : `${b.gap >= 0 ? '+' : '−'}${(Math.abs(b.gap) * 100).toFixed(1)}pp`}</td>
      <td class="num ${b.lsPnl === null ? '' : b.lsPnl < 0 ? 'neg' : 'pos'}">${b.lsPnl === null ? '—' : money(b.lsPnl)}</td>
      <td class="num ${b.fvPnl === null ? '' : b.fvPnl < 0 ? 'neg' : 'pos'}">${b.fvPnl === null ? '—' : money(b.fvPnl)}</td>
    </tr>`)
    .join('');

  const chart = nSettled === 0
    ? `<div style="padding:40px 8px;text-align:center;color:#5b6673;font-size:13.5px;line-height:1.9">
         曲线要等第一批合约出结果才有意义 —— 目前 ${seen.size} 个合约已入库、0 个已结算。<br>
         <span class="muted">The curve needs resolved contracts. ${seen.size} recorded, 0 settled so far.</span>
       </div>`
    : chartSvg(bucketRows);
  const chainBadge = chain.ok
    ? `<span class="badge ok">CHAIN PASS · ${chain.entries} records</span>`
    : `<span class="badge bad">CHAIN FAIL</span>`;

  const html = `<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8">
<meta http-equiv="X-UA-Compatible" content="IE=edge">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>预测市场极限价格校准记录 · Extreme-price calibration record</title>
<style>
  :root{--ink:#12161c;--mid:#5b6673;--line:#e3e7ee;--bg:#fbfcfd;--card:#fff;--blue:#1b4dd6;--red:#c0392b;--green:#0f7a4e;}
  *{box-sizing:border-box}
  body{margin:0;background:var(--bg);color:var(--ink);
    font-family:"Microsoft YaHei","PingFang SC","Hiragino Sans GB","Noto Sans SC","Segoe UI",sans-serif;
    -webkit-font-smoothing:antialiased;line-height:1.55;}
  .wrap{max-width:1180px;margin:0 auto;padding:44px 34px 70px}
  header{display:flex;justify-content:space-between;align-items:flex-end;gap:24px;
    border-bottom:2px solid var(--ink);padding-bottom:18px;margin-bottom:30px;flex-wrap:wrap}
  h1{margin:0;font-size:33px;letter-spacing:-.4px;font-weight:800}
  .sub{color:var(--mid);font-size:14px;margin-top:6px;letter-spacing:.3px}
  .badge{display:inline-block;padding:7px 13px;border-radius:5px;font-size:12px;font-weight:700;letter-spacing:.9px;
    font-family:ui-monospace,Consolas,monospace}
  .badge.ok{background:#e8f5ee;color:var(--green);border:1px solid #bfe3d0}
  .badge.bad{background:#fdecea;color:var(--red);border:1px solid #f5c6c1}
  .kpis{display:grid;grid-template-columns:repeat(5,1fr);gap:14px;margin-bottom:34px}
  .kpi{background:var(--card);border:1px solid var(--line);border-radius:9px;padding:17px 18px}
  .kpi .k{font-size:12px;color:var(--mid);letter-spacing:.5px;margin-bottom:7px}
  .kpi .v{font-size:27px;font-weight:800;letter-spacing:-.6px;font-variant-numeric:tabular-nums}
  .kpi .v small{font-size:13px;font-weight:600;color:var(--mid);margin-left:3px}
  .kpi .n{font-size:11.5px;color:#9aa4b1;margin-top:4px}
  h2{font-size:16px;margin:36px 0 14px;letter-spacing:.2px;display:flex;align-items:baseline;gap:10px}
  h2 span{font-size:12px;color:var(--mid);font-weight:500;letter-spacing:.2px}
  table{width:100%;border-collapse:collapse;background:var(--card);border:1px solid var(--line);border-radius:9px;overflow:hidden}
  th{background:#f4f6f9;font-size:11.5px;color:var(--mid);text-align:left;padding:11px 13px;font-weight:700;letter-spacing:.4px;border-bottom:1px solid var(--line)}
  td{font-size:13px;padding:11px 13px;border-bottom:1px solid #eef1f5;vertical-align:middle}
  tr:last-child td{border-bottom:none}
  .num{text-align:right;font-variant-numeric:tabular-nums;font-family:ui-monospace,"Cascadia Mono",Consolas,monospace;font-size:12.5px}
  .strong{font-weight:700;color:var(--ink)}
  .pos{color:var(--green);font-weight:700}
  .neg{color:var(--red);font-weight:700}
  .q{max-width:430px;line-height:1.4}
  .tag{font-size:10.5px;font-weight:700;padding:3px 8px;border-radius:4px;letter-spacing:.5px;white-space:nowrap}
  .tag.win{background:#e8f5ee;color:var(--green)}
  .tag.lose{background:#fdecea;color:var(--red)}
  .empty{text-align:center;color:var(--mid);padding:34px 20px;font-size:13.5px}
  .muted{color:#9aa4b1;font-size:12px}
  .panel{background:var(--card);border:1px solid var(--line);border-radius:9px;padding:22px 24px}
  .note{font-size:12.5px;color:var(--mid);line-height:1.7;margin-top:14px}
  footer{margin-top:44px;padding-top:18px;border-top:1px solid var(--line);font-size:11.5px;color:#9aa4b1;
    display:flex;justify-content:space-between;gap:20px;flex-wrap:wrap;font-family:ui-monospace,Consolas,monospace}
  @media(max-width:860px){.kpis{grid-template-columns:repeat(2,1fr)}h1{font-size:25px}.wrap{padding:28px 18px 50px}}
</style></head>
<body><div class="wrap">
<header>
  <div>
    <h1>预测市场极限价格校准记录</h1>
    <div class="sub">Extreme-price calibration record · Polymarket · 结果出来之前先记录，事后对账</div>
  </div>
  <div>${chainBadge}</div>
</header>

<div class="kpis">
  <div class="kpi"><div class="k">已记录合约 / recorded</div><div class="v">${seen.size}</div><div class="n">窗口 ${windowStr}</div></div>
  <div class="kpi"><div class="k">已结算 / settled</div><div class="v">${nSettled}</div><div class="n">待结算 ${pendingCount}</div></div>
  <div class="kpi"><div class="k">长尾均价 / mean price</div><div class="v">${meanPrice === null ? '—' : cents(meanPrice)}</div><div class="n">记录时的弱侧报价</div></div>
  <div class="kpi"><div class="k">长尾实际胜率 / realised</div><div class="v">${realised === null ? '—' : pct(realised)}</div><div class="n">${nSettled ? `n = ${nSettled}` : '等待首批结算'}</div></div>
  <div class="kpi"><div class="k">校准差 / calibration gap</div><div class="v ${edge === null ? '' : edge < 0 ? 'neg' : 'pos'}">${edge === null ? '—' : `${edge >= 0 ? '+' : '−'}${(Math.abs(edge) * 100).toFixed(1)}<small>pp</small>`}</div><div class="n">实际胜率 − 隐含概率</div></div>
</div>

<h2>按价位分档 <span>Calibration by price bucket · 同一批结算合约的两侧</span></h2>
<table>
  <thead><tr>
    <th>长尾价位 / bucket</th><th class="num">已入库</th><th class="num">已结算 n</th><th class="num">隐含概率</th><th class="num">实际胜率</th>
    <th class="num">校准差</th><th class="num">押长尾 每$1</th><th class="num">押热门 每$1</th>
  </tr></thead>
  <tbody>${bucketHtml}</tbody>
</table>
<div class="note">
  「已入库」= 累计快照里落入该价位、尚待结算的合约数；「已结算 n」= 其中已出结果的数量，n &lt; 30 的档位说明不了问题。<br>
  「押长尾」= 以记录价买入弱侧；「押热门」= 以 1−弱侧价 买入强侧。两列来自同一批合约，互为镜像：
  长尾每美元亏的，正是热门每美元赚的。费用、滑点、成交深度均未计入，所以这里的数字是<b>上限</b>，不是可实现收益。
</div>

<h2>校准曲线 <span>Implied vs realised, per bucket</span></h2>
<div class="panel">${chart}</div>

<h2>最近结算 <span>Latest resolved contracts</span></h2>
<table>
  <thead><tr><th>合约 / market</th><th class="num">弱侧</th><th class="num">记录价</th><th class="num">结果</th><th class="num">每$1</th><th>判定</th></tr></thead>
  <tbody>${settledRows}</tbody>
</table>

<h2>采集状态 <span>Collection status</span></h2>
<div class="panel">
  <table>
    <thead><tr><th>日期 / date</th><th class="num">合约数</th><th class="num">最便宜弱侧</th><th class="num">最快到期</th><th>链上哈希</th></tr></thead>
    <tbody>${snapshots.slice(-8).reverse().map((s) => {
      const cheapest = s.markets.reduce((a, m) => (m.underdogPrice < a.underdogPrice ? m : a), s.markets[0]);
      const soonest = s.markets.reduce((a, m) => (m.endDateIso < a.endDateIso ? m : a), s.markets[0]);
      const entry = chain.entries ? null : null;
      return `<tr>
        <td class="strong">${s.snapshotDateUtc8}</td>
        <td class="num">${s.markets.length}</td>
        <td class="num">${cents(cheapest.underdogPrice)}</td>
        <td class="num">${soonest.endDateIso.slice(0, 10)}</td>
        <td class="num muted">${s.snapshotDateUtc8 === (latestSnap && latestSnap.snapshotDateUtc8) ? chain.head.slice(0, 16) + '…' : '—'}</td>
      </tr>`;
    }).join('') || '<tr><td colspan="5" class="empty">尚无采集记录</td></tr>'}</tbody>
  </table>
  <div class="note">最近一次采集：${latestSnap ? esc(latestSnap.takenAtIso) : '—'} · 链头：<code>${chain.head.slice(0, 24)}…</code> · 复算：<code>node verify-ledger.mjs</code></div>
</div>

<footer>
  <div>generated ${utc8Stamp(Date.now())} UTC+8 · source: gamma-api.polymarket.com</div>
  <div>链头 ${chain.head.slice(0, 20)}… · ${chain.entries} records</div>
</footer>
</div></body></html>`;

  fs.mkdirSync(OUT, { recursive: true });
  const file = path.join(OUT, 'dashboard.html');
  fs.writeFileSync(file, html, 'utf8');

  console.log(`[report] wrote ${file}`);
  console.log(`[report] records ${chain.entries} · snapshots ${snapshots.length} · settled ${nSettled}/${seen.size}`);
  if (nSettled === 0) console.log('[report] no settled contracts yet - bucket table will populate as markets resolve');
}

function chartSvg(rows) {
  const W = 1060, L = 74, R = 262, T = 30;
  const rowH = 48, plotW = W - L - R;

  const vals = rows.flatMap((r) => [r.implied, r.act]).filter((v) => v !== null);
  // Two-state axis: 0-25% while every realised rate stays small, 0-100% once any
  // bucket exceeds it. A probability axis should never read 115%.
  const peak = vals.length ? Math.max(...vals) : 0;
  const xmax = peak > 0.25 ? 1 : 0.25;
  const H = T + rows.length * rowH + 42;

  const x = (v) => L + plotW * Math.min(v / xmax, 1);
  let out = `<svg viewBox="0 0 ${W} ${H}" width="100%" style="max-width:1060px;display:block">`;

  for (let i = 0; i <= 5; i++) {
    const gx = L + (plotW * i) / 5;
    out += `<line x1="${gx.toFixed(1)}" y1="${T - 6}" x2="${gx.toFixed(1)}" y2="${H - 34}" stroke="#e8ecf2" stroke-width="1"/>`;
    out += `<text x="${gx.toFixed(1)}" y="${H - 16}" text-anchor="middle" font-size="10.5" fill="#96a0ad" font-family="Consolas,monospace">${((xmax * i) / 5 * 100).toFixed(0)}%</text>`;
  }

  rows.forEach((r, i) => {
    const y = T + i * rowH;
    out += `<text x="${L - 12}" y="${y + 17}" text-anchor="end" font-size="12.5" font-weight="700" fill="#12161c" font-family="Consolas,monospace">${r.label}</text>`;

    if (r.implied !== null) {
      out += `<rect x="${L}" y="${y + 2}" width="${Math.max(x(r.implied) - L, 1.5).toFixed(1)}" height="9" fill="#c3cfe2" rx="2"/>`;
    }
    if (r.act !== null) {
      out += `<rect x="${L}" y="${y + 15}" width="${Math.max(x(r.act) - L, 1.5).toFixed(1)}" height="9" fill="#1b4dd6" rx="2"/>`;
    }

    const parts = [];
    parts.push(r.implied === null ? '隐含 —' : `隐含 ${(r.implied * 100).toFixed(1)}%`);
    parts.push(r.act === null ? '实际 —' : `实际 ${(r.act * 100).toFixed(1)}%${r.act > xmax ? '▶' : ''}`);
    parts.push(r.n ? `n=${r.n}` : 'n=0');
    const gapTxt = r.gap === null ? '' : ` · ${r.gap >= 0 ? '+' : '−'}${(Math.abs(r.gap) * 100).toFixed(1)}pp`;
    out += `<text x="${L + plotW + 16}" y="${y + 18}" font-size="11.5" fill="#3a4552" font-family="Consolas,monospace">${parts.join('  ')}<tspan fill="${r.gap === null ? '#96a0ad' : r.gap < 0 ? '#c0392b' : '#0f7a4e'}" font-weight="700">${gapTxt}</tspan></text>`;
  });

  out += `<g font-family="'Microsoft YaHei',sans-serif" font-size="11" fill="#5b6673">
    <rect x="${L}" y="4" width="10" height="8" fill="#c3cfe2" rx="2"/><text x="${L + 15}" y="12">市场隐含概率 implied</text>
    <rect x="${L + 148}" y="4" width="10" height="8" fill="#1b4dd6" rx="2"/><text x="${L + 163}" y="12">实际胜率 realised</text>
    <text x="${L + 268}" y="12" fill="#96a0ad">pp = 百分点 · ▶ 表示超出坐标上限</text>
  </g>`;
  out += `</svg>`;
  return out;
}

main();
