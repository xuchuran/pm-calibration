// src/cards.mjs
// Renders the daily post as a three-part vertical series (1080x1920):
//   01 cover   - the number, nothing else competing with it
//   02 list    - the three contracts, price and volume in a readable column
//   03 why     - what the record is, in plain Chinese, with the chain head
//
// Three different layouts on purpose: a carousel where every slide looks the
// same gets swiped past. Shared identity comes from colour, kicker and footer,
// not from repeating the same block.

import fs from 'node:fs';
import path from 'node:path';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const cents = (p) => (p * 100).toFixed(p < 0.01 ? 2 : 1);
const usd = (v) => {
  if (v >= 1e9) return `$${(v / 1e9).toFixed(1)}B`;
  if (v >= 1e6) return `$${(v / 1e6).toFixed(0)}M`;
  return `$${(v / 1e3).toFixed(0)}K`;
};

const BASE = `
  *{box-sizing:border-box;margin:0;padding:0}
  html,body{width:1080px;height:1920px;overflow:hidden}
  body{background:#0b0f15;color:#e9eef6;font-family:"Microsoft YaHei","PingFang SC","Segoe UI",sans-serif;
       -webkit-font-smoothing:antialiased}
  .s{position:relative;width:1080px;height:1920px;display:flex;flex-direction:column;overflow:hidden}
  .bar{position:absolute;top:0;left:0;right:0;height:6px;
       background:linear-gradient(90deg,#2f6bff,#6ea8ff 55%,rgba(110,168,255,0))}
  .kicker{font-size:24px;letter-spacing:8px;color:#6f7f96;font-family:Consolas,monospace}
  .pad{padding:0 84px;position:relative}
  .pad.top{padding-top:140px;flex:1}
  .foot{display:flex;justify-content:space-between;align-items:flex-end;
        font-size:22px;color:#5f6e84;font-family:Consolas,monospace;letter-spacing:1px;
        padding-bottom:78px}
`;

function shell(inner, extra) {
  return `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8">
<meta http-equiv="X-UA-Compatible" content="IE=edge"><style>${BASE}${extra}</style></head>
<body><div class="s">${inner}</div></body></html>`;
}

/* ---------------- 01 cover: one market, named in large type ---------------- */
function cover({ day, total, penny, lead, stamp }) {
  const inner = `
  <div class="glow"></div>
  <div class="bar"></div>
  <div class="pad top">
    <div class="kicker">PREDICTION MARKETS · DAY ${String(day).padStart(2, '0')}</div>
    <div class="label">今天最离谱的一个</div>
    <h1>${esc(lead.question)}</h1>
    <div class="lede">今天入库的 ${penny} 个合约里，它成交最大、价格最低</div>
    <div class="price"><div class="pline">
      <span class="num">${cents(lead.underdogPrice)}</span><span class="unit">美分</span></div>
      <div class="cap">押「${lead.underdogSide === 'Yes' ? '会' : '不会'}」的价格 —— 市场认为它几乎不会发生</div>
    </div>
    <div class="stats">
      <div class="st"><div class="k">成交额</div><div class="v">${usd(lead.volumeUsd)}</div></div>
      <div class="st"><div class="k">到期</div><div class="v">${lead.days} 天</div></div>
      <div class="st"><div class="k">今日同类</div><div class="v">${penny - 1} 个</div></div>
    </div>
  </div>
  <div class="pad foot"><div>2 美分以下的合约，全部入库</div><div>01 / 03</div></div>`;

  const extra = `
  .glow{position:absolute;top:-340px;right:-320px;width:1200px;height:1200px;
    background:radial-gradient(circle,rgba(47,107,255,.42),rgba(47,107,255,0) 62%)}
  .top{display:flex;flex-direction:column}
  .kicker{padding-top:6px}
  .label{font-size:32px;color:#7aa8ff;font-weight:700;margin-top:56px;letter-spacing:1px}
  h1{font-size:68px;line-height:1.3;font-weight:800;letter-spacing:-1.2px;margin-top:26px;
     color:#f2f6fc;max-width:920px}
  .price{flex:1;display:flex;flex-direction:column;justify-content:center}
  .lede{font-size:31px;color:#8b9bb3;margin-top:40px;line-height:1.6}
  .pline{white-space:nowrap}
  .num{font-family:Consolas,monospace;font-size:204px;line-height:.9;font-weight:700;color:#5b8bff;letter-spacing:-10px}
  .unit{font-size:52px;color:#8aa8e8;margin-left:8px;font-weight:700}
  .cap{font-size:34px;color:#dfe7f2;margin-top:26px;line-height:1.5}
  .stats{display:flex;gap:0;margin-top:auto;padding-bottom:14px;border-top:1px solid #1d2735;padding-top:44px}
  .st{flex:1;border-right:1px solid #1d2735}
  .st:last-child{border-right:0}
  .k{font-size:25px;color:#7c8ba1;letter-spacing:1px}
  .v{font-family:Consolas,monospace;font-size:46px;color:#dfe7f2;font-weight:700;margin-top:12px}
  .foot div:first-child{color:#7c8ba1}`;

  return shell(inner, extra);
}

/* ---------------- 02 list ---------------- */
function list({ day, picks, stamp }) {
  const sumVol = picks.reduce((a, p) => a + (p.volumeUsd || 0), 0);
  const rows = picks
    .map(
      (p, i) => `
      <div class="row">
        <div class="n">${String(i + 1).padStart(2, '0')}</div>
        <div class="body">
          <div class="q">${esc(p.question)}</div>
          <div class="meta">押「${p.underdogSide === 'Yes' ? '会' : '不会'}」· ${p.days} 天后到期</div>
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
    <div class="legend"><div class="lk">读法</div>
      <div class="lt">价格就是市场给的概率：1.4 美分 = 1.4% 的概率。花 1.4 美分买一股，猜中结算 100 美分。</div></div>
  </div>
  <div class="pad foot"><div>02 / 03</div><div>${stamp} · 数据 Polymarket</div></div>`;

  const extra = `
  .kicker{padding-bottom:30px}
  h2{font-size:82px;font-weight:800;letter-spacing:-2px;line-height:1.16}
  .top{display:flex;flex-direction:column}
  .sub{font-size:30px;color:#8b9bb3;margin-top:22px;line-height:1.55}
  .rows{margin-top:70px}
  .row{display:flex;gap:26px;align-items:flex-start;padding:42px 0;border-top:1px solid #1d2735}
  .row:last-child{border-bottom:1px solid #1d2735}
  .n{font-family:Consolas,monospace;font-size:30px;color:#41506a;padding-top:8px;width:52px}
  .body{flex:1}
  .q{font-size:37px;line-height:1.34;color:#e3eaf4;font-weight:600;letter-spacing:-.3px}
  .meta{font-size:25px;color:#7c8ba1;margin-top:14px}
  .val{text-align:right;min-width:200px}
  .p{font-family:Consolas,monospace;font-size:62px;font-weight:700;color:#5b8bff;letter-spacing:-2px}
  .p span{font-size:30px;margin-left:2px;color:#8aa8e8}
  .v{font-family:Consolas,monospace;font-size:26px;color:#7c8ba1;margin-top:6px}
  .total{font-size:31px;color:#8b9bb3;margin-top:52px;line-height:1.5}
  .total b{color:#7aa8ff;font-family:Consolas,monospace;font-size:35px}
  .legend{margin-top:auto;padding:34px 0 44px;border-top:1px solid #1d2735}
  .lk{font-size:24px;color:#5b8bff;letter-spacing:2px;font-weight:700}
  .lt{font-size:28px;color:#8b9bb3;margin-top:14px;line-height:1.6}`;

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
    <div class="hashbox">
      <div class="hl-label">CHAIN ${ok ? 'PASS' : 'FAIL'} · ${entries} RECORD${entries === 1 ? '' : 'S'}</div>
      <div class="hl-val">HEAD ${head.slice(0, 32)}…</div>
      <div class="hl-note">任何人可以克隆仓库，用一行命令复算整条链 —— 改一个数字，链就断。</div>
    </div>
  </div>
  <div class="pad foot"><div>03 / 03</div><div>今日 ${total} 个合约 · ${penny} 个不到 2 美分</div></div>`;

  const extra = `
  .kicker{padding-bottom:30px}
  .top{display:flex;flex-direction:column}
  h2{font-size:82px;font-weight:800;letter-spacing:-2px;line-height:1.22}
  .text{margin-top:76px;border-left:5px solid #2f6bff;padding-left:38px}
  .text p{font-size:38px;line-height:1.62;color:#c9d5e6;margin-bottom:22px}
  .text b{color:#7aa8ff;font-weight:700}
  .q-mark{font-size:41px;color:#8b9bb3;line-height:1.55;margin-top:52px}
  .q-hl{font-size:56px;font-weight:800;color:#ffffff;line-height:1.46;letter-spacing:-1px}
  .q-tail{font-size:31px;color:#6f7f96;margin-top:56px;line-height:1.6}
  .hashbox{margin-top:auto;margin-bottom:26px;background:#111823;border:1px solid #1f2a3a;border-radius:14px;padding:38px 40px}
  .hl-label{font-family:Consolas,monospace;font-size:25px;color:#4ec98a;letter-spacing:1.5px}
  .hl-val{font-family:Consolas,monospace;font-size:24px;color:#7c8ba1;margin-top:18px;word-break:break-all;line-height:1.5}
  .hl-note{font-size:29px;color:#8b9bb3;margin-top:24px;line-height:1.6}`;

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
