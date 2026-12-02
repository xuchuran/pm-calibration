// src/cards.mjs
// Renders the daily post as a three-part vertical series (1080x1920):
//   01 cover   - one market, named in large Chinese, with its price
//   02 list    - the three contracts, price and volume in a readable column
//   03 why     - what the record is, in plain Chinese, with the chain head
//
// White background: these are posted into feeds that are mostly white, and a
// dark card reads as an ad. Chinese is the headline language everywhere; the
// original English question stays on the cover as a small line, because a
// translation should never be the only version of a market's wording.

import fs from 'node:fs';
import path from 'node:path';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const cents = (p) => (p * 100).toFixed(p < 0.01 ? 2 : 1);
const usd = (v) => {
  if (v >= 1e9) return `$${(v / 1e9).toFixed(1)}B`;
  if (v >= 1e6) return `$${(v / 1e6).toFixed(0)}M`;
  return `$${(v / 1e3).toFixed(0)}K`;
};
const zhOf = (p) => p.zh || p.question;
const fmtDate = (iso) => (iso ? String(iso).slice(0, 10) : '—');

const BASE = `
  *{box-sizing:border-box;margin:0;padding:0}
  html,body{width:1080px;height:1920px;overflow:hidden}
  body{background:#ffffff;color:#0f172a;font-family:"Microsoft YaHei","PingFang SC","Segoe UI",sans-serif;
       -webkit-font-smoothing:antialiased}
  .s{position:relative;width:1080px;height:1920px;display:flex;flex-direction:column;overflow:hidden;
     background:#ffffff}
  .bar{position:absolute;top:0;left:0;right:0;height:6px;
       background:linear-gradient(90deg,#2563eb,#60a5fa 55%,rgba(96,165,250,0))}
  .kicker{font-size:23px;letter-spacing:7px;color:#98a2b3;font-family:Consolas,monospace}
  .pad{padding:0 84px;position:relative}
  .pad.top{padding-top:140px;padding-bottom:34px;flex:1}
  .foot{display:flex;justify-content:space-between;align-items:flex-end;
        font-size:22px;color:#98a2b3;font-family:Consolas,monospace;letter-spacing:1px;
        padding-bottom:78px}
`;

function shell(inner, extra) {
  return `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8">
<meta http-equiv="X-UA-Compatible" content="IE=edge"><style>${BASE}${extra}</style></head>
<body><div class="s">${inner}</div></body></html>`;
}

/* ---------------- 01 cover: one market, named in large Chinese ---------------- */
function cover({ day, penny, lead, stamp }) {
  const zh = zhOf(lead);
  const showEn = lead.zh && lead.zh !== lead.question;

  const inner = `
  <div class="bar"></div>
  <div class="pad top">
    <div class="head">
      <div class="kicker">PREDICTION MARKETS · DAY ${String(day).padStart(2, '0')}</div>
      <div class="label">市场名</div>
      <h1>${esc(zh)}</h1>
      ${showEn ? `<div class="en">${esc(lead.question)}</div>` : ''}
      <div class="lede">今天入库的 ${penny} 个合约里，它最离谱：成交最大、价格最低</div>
    </div>
    <div class="pm">
      <div class="price"><div class="pline">
        <span class="num">${cents(lead.underdogPrice)}</span><span class="unit">美分</span></div>
      </div>
      <div class="cap">押「${lead.underdogSide === 'Yes' ? '会' : '不会'}」的价钱<br>市场认为它几乎不会发生</div>
    </div>
    <div class="gauge">
      <div class="gt">市场给它 ${(lead.underdogPrice * 100).toFixed(1)}% 的概率，整条尺子只有这么一小段</div>
      <div class="gtrack"><div class="gmark" style="left:${(lead.underdogPrice * 100).toFixed(2)}%"></div></div>
      <div class="gscale"><span>0</span><span>25%</span><span>50%</span><span>75%</span><span>100%</span></div>
    </div>
    <div class="bottom">
      <div class="timeband">
        <div class="cell"><div class="tk">到期日期</div><div class="tv">${fmtDate(lead.endDateIso)}</div></div>
        <div class="cell"><div class="tk">剩余时间</div><div class="tv">${lead.days} 天</div></div>
        <div class="cell"><div class="tk">成交额</div><div class="tv">${usd(lead.volumeUsd)}</div></div>
      </div>
      <div class="mult">猜中赔 ${Math.round(100 / (lead.underdogPrice * 100))} 倍：花 1 块钱买，真发生就变 ${Math.round(1 / lead.underdogPrice)} 块 · 合约 #${lead.marketId ?? '—'}</div>
    </div>
  </div>
  <div class="pad foot"><div>2 美分以下的合约，全部入库 · 今日同类 ${penny - 1} 个</div><div>01 / 03</div></div>`;

  const extra = `
  .top{display:flex;flex-direction:column;justify-content:space-between}
  .label{font-size:30px;color:#2563eb;font-weight:700;margin-top:52px;letter-spacing:1px}
  h1{font-size:78px;line-height:1.3;font-weight:800;letter-spacing:-1.8px;margin-top:20px;color:#0f172a;max-width:960px}
  .en{font-size:24px;color:#98a2b3;line-height:1.5;margin-top:16px;max-width:900px;
      max-height:72px;overflow:hidden}
  .lede{font-size:28px;color:#667085;margin-top:24px;line-height:1.6}
  .pm{display:flex;justify-content:space-between;align-items:center;gap:28px}
  .pline{white-space:nowrap}
  .num{font-family:Consolas,monospace;font-size:184px;line-height:.9;font-weight:700;color:#2563eb;letter-spacing:-8px}
  .unit{font-size:46px;color:#475467;margin-left:8px;font-weight:700}
  .cap{font-size:30px;color:#344054;line-height:1.55;text-align:right;flex:none}
  .gauge{margin-top:8px}
  .gt{font-size:25px;color:#98a2b3;line-height:1.5}
  .gtrack{position:relative;height:16px;background:#eef2f8;border-radius:8px;margin-top:16px}
  .gmark{position:absolute;top:-8px;width:8px;height:32px;background:#2563eb;border-radius:4px;margin-left:-4px}
  .gscale{display:flex;justify-content:space-between;font-size:22px;color:#c3cad6;
          font-family:Consolas,monospace;margin-top:10px}
  .timeband{display:flex;border-top:2px solid #0f172a;border-bottom:1px solid #e4e7ec;padding:30px 0}
  .cell{flex:1;border-right:1px solid #e4e7ec;padding-left:0}
  .cell:nth-child(2){padding-left:30px}
  .cell:nth-child(3){padding-left:30px;border-right:0}
  .tk{font-size:23px;color:#98a2b3;letter-spacing:2px}
  .tv{font-family:Consolas,monospace;font-size:50px;color:#0f172a;font-weight:700;margin-top:10px;letter-spacing:-1px}
  .mult{font-size:26px;color:#98a2b3;line-height:1.55;padding:26px 0 30px}`;

  return shell(inner, extra);
}

/* ---------------- 02 list ---------------- */
function list({ day, picks, stamp, band }) {
  const sumVol = picks.reduce((a, p) => a + (p.volumeUsd || 0), 0);
  const totalBand = band ? band.a + band.b + band.c : 0;
  const w = (n) => (totalBand ? (n / totalBand) * 100 : 0);
  const dist = band
    ? `
    <div class="dist">
      <div class="dk">今日入库 ${totalBand} 个合约，按弱侧价格分布</div>
      <div class="dbar">
        <div class="seg" style="width:${w(band.a)}%;background:#2563eb"></div>
        <div class="seg" style="width:${w(band.b)}%;background:#7aa2f0"></div>
        <div class="seg" style="width:${w(band.c)}%;background:#cdd9ee"></div>
      </div>
      <div class="dlegend">
        <span><i style="background:#2563eb"></i>1–2 美分 <b>${band.a}</b></span>
        <span><i style="background:#7aa2f0"></i>2–5 美分 <b>${band.b}</b></span>
        <span><i style="background:#cdd9ee"></i>5–10 美分 <b>${band.c}</b></span>
      </div>
    </div>`
    : '';
  const rows = picks
    .map(
      (p, i) => `
      <div class="row">
        <div class="n">${String(i + 1).padStart(2, '0')}</div>
        <div class="body">
          <div class="q">${esc(zhOf(p))}</div>
          <div class="meta">押「${p.underdogSide === 'Yes' ? '会' : '不会'}」· ${p.days} 天后到期 <b>${fmtDate(p.endDateIso)}</b></div>
        </div>
        <div class="val"><div class="p">${cents(p.underdogPrice)}<span>c</span></div><div class="v">${usd(p.volumeUsd)}</div></div>
      </div>`
    )
    .join('');

  const inner = `
  <div class="bar"></div>
  <div class="pad top">
    <div class="kicker">TODAY'S THREE · DAY ${String(day).padStart(2, '0')}</div>
    <h2>今天最离谱的三个</h2>
    <div class="sub">成交量最大、价格却最低 —— 市场认为它们几乎不会发生</div>
    <div class="rows">${rows}</div>
    <div class="total">三条合计成交 <b>${usd(sumVol)}</b>，价格全在 2 美分以内</div>
    ${dist}
    <div class="legend"><div class="lk">读法</div>
      <div class="lt">价格就是市场给的概率：1.4 美分 = 1.4% 的概率。花 1.4 美分买一股，猜中结算 100 美分。</div></div>
  </div>
  <div class="pad foot"><div>02 / 03</div><div>${stamp} · 数据 Polymarket</div></div>`;

  const extra = `
  .kicker{padding-bottom:28px}
  .top{display:flex;flex-direction:column}
  h2{font-size:76px;font-weight:800;letter-spacing:-1.5px;line-height:1.18;color:#0f172a}
  .sub{font-size:28px;color:#667085;margin-top:20px;line-height:1.55}
  .rows{margin-top:56px}
  .row{display:flex;gap:26px;align-items:flex-start;padding:38px 0;border-top:1px solid #e4e7ec}
  .row:last-child{border-bottom:1px solid #e4e7ec}
  .n{font-family:Consolas,monospace;font-size:29px;color:#c3cad6;padding-top:8px;width:52px}
  .body{flex:1}
  .q{font-size:35px;line-height:1.4;color:#0f172a;font-weight:600;letter-spacing:-.2px}
  .meta{font-size:24px;color:#98a2b3;margin-top:13px}
  .meta b{color:#2563eb;font-family:Consolas,monospace;font-size:25px;margin-left:4px}
  .val{text-align:right;min-width:190px}
  .p{font-family:Consolas,monospace;font-size:58px;font-weight:700;color:#2563eb;letter-spacing:-2px}
  .p span{font-size:28px;margin-left:2px;color:#7aa2f0}
  .v{font-family:Consolas,monospace;font-size:25px;color:#98a2b3;margin-top:6px}
  .total{font-size:29px;color:#475467;margin-top:44px;line-height:1.5}
  .total b{color:#2563eb;font-family:Consolas,monospace;font-size:33px}
  .dist{margin-top:52px}
  .dk{font-size:25px;color:#98a2b3}
  .dbar{display:flex;height:22px;border-radius:11px;overflow:hidden;margin-top:18px;background:#f2f4f7}
  .seg{height:100%}
  .dlegend{display:flex;gap:34px;margin-top:16px;font-size:24px;color:#667085}
  .dlegend b{color:#0f172a;font-family:Consolas,monospace;font-size:26px;margin-left:4px}
  .dlegend i{display:inline-block;width:12px;height:12px;border-radius:3px;margin-right:8px;vertical-align:middle}
  .legend{margin-top:auto;padding:30px 32px;background:#f8fafc;border:1px solid #eaecf0;border-radius:12px;margin-bottom:16px}
  .lk{font-size:23px;color:#2563eb;letter-spacing:2px;font-weight:700}
  .lt{font-size:27px;color:#475467;margin-top:12px;line-height:1.62}`;

  return shell(inner, extra);
}

/* ---------------- 03 why ---------------- */
function why({ day, total, penny, head, entries, ok, stamp }) {
  const inner = `
  <div class="bar"></div>
  <div class="pad top">
    <div class="kicker">WHY A RECORD · DAY ${String(day).padStart(2, '0')}</div>
    <h2>我每天记一次价<br>等市场自己出结果</h2>
    <div class="text">
      <p>这些价格，是在结果出来<b>之前</b>写进哈希链的。</p>
      <p>合约结算后逐条对账，公开误差。</p>
      <p class="q-mark">不为预测。<br>只为一个问题：</p>
      <p class="q-hl">市场在 2 美分以下的定价，<br>究竟准不准。</p>
      <p class="q-tail">记满 30 天、90 天，曲线自己说话。不删、不改、不补。</p>
    </div>
    <div class="steps">
      <div class="stp"><b>每天 22:00</b><span>抓取 1–10 美分合约的弱侧报价，写进哈希链</span></div>
      <div class="stp"><b>合约结算后</b><span>逐条比对，记下当时的价格和真实结果</span></div>
      <div class="stp"><b>每个月</b><span>公开曲线和误差，做错了也留着</span></div>
    </div>
    <div class="hashbox">
      <div class="hl-label">CHAIN ${ok ? 'PASS' : 'FAIL'} · ${entries} RECORD${entries === 1 ? '' : 'S'}</div>
      <div class="hl-val">HEAD ${head.slice(0, 32)}…</div>
      <div class="hl-note">任何人可以克隆仓库，用一行命令复算整条链 —— 改一个数字，链就断。</div>
    </div>
  </div>
  <div class="pad foot"><div>03 / 03</div><div>今日 ${total} 个合约 · ${penny} 个不到 2 美分</div></div>`;

  const extra = `
  .kicker{padding-bottom:28px}
  .top{display:flex;flex-direction:column}
  h2{font-size:76px;font-weight:800;letter-spacing:-1.5px;line-height:1.24;color:#0f172a}
  .text{margin-top:70px;border-left:5px solid #2563eb;padding-left:38px}
  .text p{font-size:36px;line-height:1.62;color:#344054;margin-bottom:20px}
  .text b{color:#2563eb;font-weight:700}
  .q-mark{font-size:39px;color:#667085;line-height:1.55;margin-top:48px}
  .q-hl{font-size:53px;font-weight:800;color:#0f172a;line-height:1.46;letter-spacing:-.5px}
  .q-tail{font-size:30px;color:#98a2b3;margin-top:50px;line-height:1.6}
  .steps{margin-top:64px;border-top:1px solid #e4e7ec;padding-top:8px}
  .stp{display:flex;gap:22px;align-items:baseline;padding:22px 0;border-bottom:1px solid #f1f3f8}
  .stp b{font-size:27px;color:#2563eb;width:210px;flex:none;font-weight:700}
  .stp span{font-size:27px;color:#475467;line-height:1.5}
  .hashbox{margin-top:auto;margin-bottom:22px;background:#f8fafc;border:1px solid #eaecf0;border-radius:12px;padding:36px 38px}
  .hl-label{font-family:Consolas,monospace;font-size:24px;color:#16a34a;letter-spacing:1.5px}
  .hl-val{font-family:Consolas,monospace;font-size:23px;color:#98a2b3;margin-top:16px;word-break:break-all;line-height:1.5}
  .hl-note{font-size:28px;color:#475467;margin-top:22px;line-height:1.6}`;

  return shell(inner, extra);
}

export function buildSeries(outDir, data) {
  fs.mkdirSync(outDir, { recursive: true });
  const safe = { ...data, lead: data.picks[0] };
  const files = [
    ['card-1.html', cover(safe)],
    ['card-2.html', list(data)],
    ['card-3.html', why(data)],
  ];
  for (const [name, html] of files) fs.writeFileSync(path.join(outDir, name), html, 'utf8');
  return files.map(([name]) => path.join(outDir, name));
}
