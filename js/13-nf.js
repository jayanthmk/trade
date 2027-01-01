// ── NF workspace (user 2026-12-30): Nifty hedge ladder. Sell one tranche (1/5) of Nifty call options when the daily close crosses BELOW the 10, 20, 50, 100 or 200 EMA,
// close that tranche when the close crosses back ABOVE the same EMA; open tranches = the number of EMAs the close is below. Full-size candle chart with the five EMAs, cross callouts,
// an end-of-day alert on top. Reads nf-live/data/nf_chart.json (nf-live/scripts/refresh_nf.py). Information only: no order, no broker. ──
const nfSt = { j: null, range: '6M', ranged: false, phone: false, allEv: false, tab: 'n50', card: false, x: {} };
// Two-card layout (user 2027-01-01, mockup): chart card left, EMA ladder card right from 1100px; the chart is then drawn on a 640-wide canvas
const nfCard = () => window.innerWidth >= 1100;
// Phone (user 2026-12-31 UI review): the 1200-wide chart shrank to 170px high with 3px text at 390px, so under 641px it is drawn on a 480 x 440 canvas with readable text, 3M by default,
// callout numbers only on the short ranges, and the crosses table shows five rows until 'Show all'
const nfPhone = () => window.innerWidth <= 640;
// How many sessions can carry a callout number: about 7px of chart width per session (user 2026-12-31 UI review: on a tablet the 6M numbers piled up); a desktop keeps 250
const nfLabelMax = () => { const w = window.innerWidth; if (nfCard()) return 90; return w <= 640 ? 70 : w >= 1280 ? 250 : Math.floor(Math.min(w - 44, 1234) * 0.87 / 7); };
const NF_RANGES = { '3M': 63, '6M': 126, '1Y': 252, '2Y': 520 };
const NF_COL = { 10: '#14b8a6', 20: '#f59e0b', 50: '#3b82f6', 100: '#a855f7', 200: '#ec4899' };   // one fixed colour per EMA, readable on the dark and the light theme
const nfNum = (v, d) => v == null ? '–' : v.toLocaleString('en-IN', { minimumFractionDigits: d, maximumFractionDigits: d });
const nfPct = v => v == null ? '–' : (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(2) + '%';
const nfSw = n => '<i class="nf-sw" style="background:' + NF_COL[n] + '"></i>';
// Every workspace refresh also runs scripts/nf_market_refresh.py (user 2026-12-31), which stamps nf-live/data/market_refresh.json; show that time next to the data date and on both market panels
async function nfStamp() {
  try {
    const r = await fetch('nf-live/data/market_refresh.json?t=' + Date.now()); if (!r.ok) return;
    const m = await r.json(), t = m.refreshed_at, hm = t.slice(11, 16) + ' IST', stale = Object.values(m.ok || {}).some(v => !v);
    const txt = 'refreshed ' + ndFmtDate(t.slice(0, 10)) + ' ' + hm + ' · ' + wsAgo(t) + (stale ? ' · a part failed' : '');
    const asof = document.getElementById('nf-asof'); if (asof && nfSt.j) asof.textContent = wsCloseLabel(nfSt.j.as_of) + ' · ' + txt;
    [['d2-nifty', 'nifty'], ['d2-metals', 'metals']].forEach(([id, k]) => { const ti = document.querySelector('#' + id + ' .d2-title'); if (!ti) return; let sp = ti.querySelector('.nf-stamp'); if (!sp) { sp = document.createElement('span'); sp.className = 'nf-stamp'; sp.style.cssText = 'font-weight:400;font-size:11px;color:var(--text-muted);margin-left:10px'; ti.appendChild(sp); } sp.textContent = 'data of ' + ndFmtDate((m.as_of || {})[k] || '') + ' · ' + txt; });
  } catch (e) { /* the stamp is optional */ }
}
async function nfEnsure(force) {
  const root = document.getElementById('nf-root'); if (!root) return;
  try {
    if (!nfSt.j || force) {
      const r = await fetch('nf-live/data/nf_chart.json?t=' + Date.now()); if (!r.ok) throw new Error('nf_chart.json HTTP ' + r.status);
      nfSt.j = await r.json();
    }
    if (!nfSt.xLoaded || force) { nfSt.xLoaded = true; const g = async u => { try { const r = await fetch(u + '?t=' + Date.now()); return r.ok ? await r.json() : null; } catch (e) { return null; } };
      const [n5, nt, mt, gs] = await Promise.all([g('market-data/n500_regime.json'), g('nf-live/data/nifty_trend.json'), g('nf-live/data/metals_trend.json'), g('nf-live/data/gold_series.json')]); nfSt.x = { n5, nt, mt, gs }; }
    nfRender();
    d2RenderNifty(); d2RenderMetals();   // market data panels live on this page (user 2026-12-31)
    nfSt.stamped = true; nfStamp();
  } catch (e) { root.innerHTML = '<div class="a2-pending"><b>Could not load the NF data.</b><br>' + ndEsc(e.message) + ' — run python nf-live/scripts/refresh_nf.py to generate it.</div>'; }
}
function nfSetRange(r) { nfSt.range = r; nfSt.ranged = true; nfRender(); }
function nfTab(t) { nfSt.tab = t; nfRender(); }
function nfAllEv() { nfSt.allEv = !nfSt.allEv; nfRender(); }
window.addEventListener('resize', () => { clearTimeout(nfAllEv._t); nfAllEv._t = setTimeout(() => { if (nfSt.j && (nfPhone() !== nfSt.phone || nfCard() !== nfSt.card || nfLabelMax() !== nfSt.lm)) { if (!nfSt.ranged) nfSt.range = nfPhone() ? '3M' : '6M'; nfRender(); } }, 200); });
function nfChart(J) {
  const B = J.bars, N = Math.min(B.d.length, NF_RANGES[nfSt.range] || 126), o = B.d.length - N, ns = J.emas;
  const PH = nfPhone(), P = PH || nfCard(), FS = PH ? 13.5 : nfCard() ? 11.5 : 11, W = PH ? 480 : nfCard() ? 640 : 1200, H = P ? 440 : 520, ml = 8, mr = PH ? 100 : nfCard() ? 134 : 150, mt = 16, mb = P ? 28 : 26, n = N, step = (W - ml - mr) / n, cw = Math.max(1.6, Math.min(9, step * 0.62));
  const hi0 = Math.max(...B.h.slice(o), ...ns.map(k => Math.max(...B.e[k].slice(o).filter(v => v != null)))), lo0 = Math.min(...B.l.slice(o), ...ns.map(k => Math.min(...B.e[k].slice(o).filter(v => v != null))));
  const pad = (hi0 - lo0) * 0.05, hi = hi0 + pad, lo = lo0 - pad;
  const x = i => ml + step * (i + 0.5), y = v => mt + (H - mt - mb) * (1 - (v - lo) / (hi - lo));
  let g = '';
  for (let k = 0; k <= 5; k++) { const v = lo + (hi - lo) * k / 5, yy = y(v); g += '<line x1="' + ml + '" x2="' + (W - mr) + '" y1="' + yy.toFixed(1) + '" y2="' + yy.toFixed(1) + '" stroke="var(--border)" stroke-width="0.5"/><text x="' + (PH ? ml + 2 : W - mr + 6) + '" y="' + (PH ? yy - 4 : yy + 4).toFixed(1) + '" font-size="' + (PH ? 12 : FS) + '" fill="var(--text-muted)">' + nfNum(v, 0) + '</text>'; }
  let pm = null, lx = -99; for (let i = 0; i < n; i++) { const d = B.d[o + i], m = d.slice(0, 7); if (m !== pm) { if (pm !== null && x(i) - lx >= (P ? 46 : 60)) { lx = x(i); g += '<text x="' + x(i).toFixed(1) + '" y="' + (H - 8) + '" font-size="' + FS + '" fill="var(--text-muted)" text-anchor="middle">' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+d.slice(5, 7) - 1] + (d.slice(5, 7) === '01' ? ' ' + d.slice(2, 4) : '') + '</text>'; } pm = m; } }
  for (let i = 0; i < n; i++) {   // candles
    const k = o + i, up = B.c[k] >= B.o[k], col = up ? 'var(--green)' : 'var(--red)', yt = y(Math.max(B.o[k], B.c[k])), yb = y(Math.min(B.o[k], B.c[k]));
    g += '<line x1="' + x(i).toFixed(1) + '" x2="' + x(i).toFixed(1) + '" y1="' + y(B.h[k]).toFixed(1) + '" y2="' + y(B.l[k]).toFixed(1) + '" stroke="' + col + '" stroke-width="1"/><rect x="' + (x(i) - cw / 2).toFixed(1) + '" y="' + yt.toFixed(1) + '" width="' + cw.toFixed(1) + '" height="' + Math.max(1, yb - yt).toFixed(1) + '" fill="' + col + '"/>';
  }
  const lab = [];
  for (const k of ns) {   // EMAs, thicker for the slower ones
    const pts = B.e[k].slice(o).map((v, i) => v == null ? null : x(i).toFixed(1) + ',' + y(v).toFixed(1)).filter(Boolean).join(' ');
    if (pts) g += '<polyline points="' + pts + '" fill="none" stroke="' + NF_COL[k] + '" stroke-width="' + (k >= 100 ? 2.2 : 1.6) + '" stroke-linejoin="round"/>';
    const last = B.e[k][B.e[k].length - 1]; if (last != null) lab.push({ k, y: y(last), v: last });
  }
  lab.sort((a, b) => a.y - b.y); for (let i = 1; i < lab.length; i++) if (lab[i].y - lab[i - 1].y < (P ? 15 : 14)) lab[i].y = lab[i - 1].y + (P ? 15 : 14);   // end labels never overlap
  for (const l of lab) g += PH ? '<rect x="' + (W - mr + 2) + '" y="' + (l.y - 9).toFixed(1) + '" width="3" height="13" fill="' + NF_COL[l.k] + '"/><text x="' + (W - mr + 8) + '" y="' + (l.y + 3.5).toFixed(1) + '" font-size="13" font-weight="700" fill="' + NF_COL[l.k] + '">' + l.k + ' ' + nfNum(l.v, 0) + '</text>' : '<rect x="' + (W - mr + 54) + '" y="' + (l.y - 8).toFixed(1) + '" width="3" height="12" fill="' + NF_COL[l.k] + '"/><text x="' + (W - mr + 61) + '" y="' + (l.y + 3).toFixed(1) + '" font-size="11" font-weight="700" fill="' + NF_COL[l.k] + '">' + l.k + ' · ' + nfNum(l.v, 0) + '</text>';
  // cross callouts: a triangle in the EMA's colour on the candle that crossed (down = sell a tranche above the candle, up = close it below), the EMA number beside it
  const first = B.d[o], per = {};
  for (const e of J.events) { if (e.date < first) continue; const i = B.d.indexOf(e.date) - o; if (i < 0) continue; (per[i] = per[i] || []).push(e); }
  for (const i of Object.keys(per)) for (const [j, e] of per[i].entries()) {
    const k = o + +i, dn = e.dir === 'down', cx = x(+i), cy = dn ? y(B.h[k]) - 9 - j * 15 : y(B.l[k]) + 9 + j * 15, s = P ? 5 : 6;
    g += '<polygon points="' + (dn ? [cx - s, cy - s, cx + s, cy - s, cx, cy + s] : [cx - s, cy + s, cx + s, cy + s, cx, cy - s]).map(v => v.toFixed(1)).join(',') + '" fill="' + NF_COL[e.ema] + '" stroke="var(--bg, #000)" stroke-width="0.8"/>'
      + (n > nfLabelMax() ? '' : '<text x="' + (cx + 9).toFixed(1) + '" y="' + (cy + 4).toFixed(1) + '" font-size="' + (P ? 12.5 : 10.5) + '" font-weight="700" fill="' + NF_COL[e.ema] + '">' + e.ema + '</text>');
  }
  g += '<g class="nf-hov" style="display:none"><line y1="' + mt + '" y2="' + (H - mb) + '" stroke="var(--text-muted)" stroke-width="0.8" stroke-dasharray="3 3"/></g>';
  // open-tranche step strip under the price chart
  const SH = P ? 96 : 112, sy = c => 8 + (SH - 22) * (1 - c / J.tranches);
  let st = '<line x1="' + ml + '" x2="' + (W - mr) + '" y1="' + sy(0) + '" y2="' + sy(0) + '" stroke="var(--border)"/>';
  for (let c = 1; c <= J.tranches; c++) st += '<line x1="' + ml + '" x2="' + (W - mr) + '" y1="' + sy(c).toFixed(1) + '" y2="' + sy(c).toFixed(1) + '" stroke="var(--border)" stroke-width="0.4"/><text x="' + (W - mr + 6) + '" y="' + (sy(c) + 4).toFixed(1) + '" font-size="' + (P ? 12.5 : 10.5) + '" fill="var(--text-muted)">' + c + ' open</text>';
  let d = ''; for (let i = 0; i < n; i++) { const yy = sy(B.n[o + i]).toFixed(1); d += (i ? 'L' : 'M') + (ml + step * i).toFixed(1) + ' ' + yy + 'L' + (ml + step * (i + 1)).toFixed(1) + ' ' + yy; }
  st += '<path d="' + d + 'L' + (ml + step * n).toFixed(1) + ' ' + sy(0) + 'L' + ml + ' ' + sy(0) + 'Z" fill="var(--red)" fill-opacity="0.18"/><path d="' + d + '" fill="none" stroke="var(--red)" stroke-width="1.6"/>';
  return '<svg class="nf-chart" data-o="' + o + '" data-w="' + W + '" data-ml="' + ml + '" data-mr="' + mr + '" viewBox="0 0 ' + W + ' ' + H + '" width="100%" role="img" aria-label="Nifty daily candles with the 10, 20, 50, 100 and 200 EMA" xmlns="http://www.w3.org/2000/svg">' + g + '<rect x="' + ml + '" y="' + mt + '" width="' + (W - ml - mr) + '" height="' + (H - mt - mb) + '" fill="transparent"/></svg>'
    + '<svg class="nf-steps" viewBox="0 0 ' + W + ' ' + SH + '" width="100%" role="img" aria-label="Open hedge tranches over time" xmlns="http://www.w3.org/2000/svg">' + st + '</svg>';
}
const NF_MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// Plain line chart on a date axis (the Nifty 500 and Nifty vs Gold tabs). lines = [{name, col, v:[...], fill?}], opt = {lo, hi (fixed axis), zero (draw a 0 line), H}
function nfLines(dates, lines, opt) {
  opt = opt || {}; const P = nfPhone() || nfCard(), FS = P ? 12.5 : 11, W = nfPhone() ? 480 : nfCard() ? 640 : 1200, H = opt.H || (P ? 300 : 380), ml = 8, ew = P ? 46 : 54, mr = opt.noEnd ? ew : ew + 50, mt = 14, mb = 26, n = dates.length, step = (W - ml - mr) / Math.max(1, n - 1);
  const all = lines.flatMap(l => l.v.filter(v => v != null)); let lo = opt.lo != null ? opt.lo : Math.min(...all), hi = opt.hi != null ? opt.hi : Math.max(...all); if (opt.lo == null) { const pd = (hi - lo) * 0.06 || 1; lo -= pd; hi += pd; }
  const x = i => ml + step * i, y = v => mt + (H - mt - mb) * (1 - (v - lo) / (hi - lo)); let g = '';
  for (let k = 0; k <= 4; k++) { const v = lo + (hi - lo) * k / 4, yy = y(v); g += '<line x1="' + ml + '" x2="' + (W - mr) + '" y1="' + yy.toFixed(1) + '" y2="' + yy.toFixed(1) + '" stroke="var(--border)" stroke-width="0.5"/><text x="' + (W - mr + 6) + '" y="' + (yy + 4).toFixed(1) + '" font-size="' + FS + '" fill="var(--text-muted)">' + nfNum(v, opt.dec != null ? opt.dec : (hi - lo > 20 ? 0 : 1)) + '</text>'; }
  if (opt.zero && lo < 0 && hi > 0) g += '<line x1="' + ml + '" x2="' + (W - mr) + '" y1="' + y(0).toFixed(1) + '" y2="' + y(0).toFixed(1) + '" stroke="var(--text-muted)" stroke-width="0.9" stroke-dasharray="4 3"/>';
  let pm = null, lx = -99; for (let i = 0; i < n; i++) { const m = dates[i].slice(0, 7); if (m !== pm) { if (pm !== null && x(i) - lx >= (P ? 46 : 60)) { lx = x(i); g += '<text x="' + x(i).toFixed(1) + '" y="' + (H - 8) + '" font-size="' + FS + '" fill="var(--text-muted)" text-anchor="middle">' + NF_MON[+dates[i].slice(5, 7) - 1] + (dates[i].slice(5, 7) === '01' ? ' ' + dates[i].slice(2, 4) : '') + '</text>'; } pm = m; } }
  const ends = [];
  for (const l of lines) {
    const pts = l.v.map((v, i) => v == null ? null : x(i).toFixed(1) + ',' + y(v).toFixed(1)).filter(Boolean); if (!pts.length) continue;
    if (l.fill) { const base = y(Math.max(lo, Math.min(hi, 0))).toFixed(1); g += '<polygon points="' + pts[0].split(',')[0] + ',' + base + ' ' + pts.join(' ') + ' ' + pts[pts.length - 1].split(',')[0] + ',' + base + '" fill="' + l.col + '" fill-opacity="0.13"/>'; }
    g += '<polyline points="' + pts.join(' ') + '" fill="none" stroke="' + l.col + '" stroke-width="' + (l.w || 1.8) + '" stroke-linejoin="round"' + (l.dash ? ' stroke-dasharray="6 4"' : '') + '/>';
    const last = l.v[l.v.length - 1]; if (last != null) ends.push({ l, y: y(last), v: last });
  }
  ends.sort((a, b) => a.y - b.y); for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 14) ends[i].y = ends[i - 1].y + 14;
  if (!opt.noEnd) for (const e of ends) g += '<circle cx="' + x(n - 1).toFixed(1) + '" cy="' + y(e.v).toFixed(1) + '" r="3.2" fill="' + e.l.col + '"/><text x="' + (W - mr + ew) + '" y="' + (e.y + 4).toFixed(1) + '" font-size="' + FS + '" font-weight="700" fill="' + e.l.col + '">' + nfNum(e.v, opt.dec != null ? opt.dec : (Math.abs(e.v) >= 1000 ? 0 : 1)) + '</text>';
  return '<svg class="nf-lines" viewBox="0 0 ' + W + ' ' + H + '" width="100%" role="img" aria-label="' + ndEsc(opt.label || 'Line chart') + '" xmlns="http://www.w3.org/2000/svg">' + g + '</svg>';
}
const nfKey = lines => '<div class="nf-key">' + lines.map(l => '<span><i class="nf-sw" style="background:' + l.col + '"></i>' + l.name + '</span>').join('') + '</div>';
// Nifty 50 and gold on the Nifty session dates (gold carried forward over days the gold market was shut), daily-return correlation over a rolling 30 sessions
function nfGoldSeries() {
  const gs = (nfSt.x || {}).gs, B = nfSt.j && nfSt.j.bars; if (!gs || !gs.series || !B) return null;
  const gm = new Map(gs.series), d = [], nf = [], au = []; let lastG = null;
  for (let i = 0; i < B.d.length; i++) { if (gm.has(B.d[i])) lastG = gm.get(B.d[i]); if (lastG == null) continue; d.push(B.d[i]); nf.push(B.c[i]); au.push(lastG); }
  const r = (a, i) => a[i] / a[i - 1] - 1, cor = [];
  for (let i = 0; i < d.length; i++) { if (i < 30) { cor.push(null); continue; } let sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0; for (let k = i - 29; k <= i; k++) { const a = r(nf, k), b = r(au, k); sx += a; sy += b; sxx += a * a; syy += b * b; sxy += a * b; }
    const den = Math.sqrt((30 * sxx - sx * sx) * (30 * syy - sy * sy)); cor.push(den ? (30 * sxy - sx * sy) / den : null); }
  return { d, nf, au, cor };
}
const nfCorWord = c => c == null ? '–' : c <= -0.3 ? 'Inverse' : c >= 0.3 ? 'Positive' : 'Weak / none';
function nfLeft(J) {
  const N = NF_RANGES[nfSt.range] || 126, x = nfSt.x || {}, note = t => '<div class="nf-note">' + t + '</div>';
  if (nfSt.tab === 'n500') {
    const n5 = x.n5; if (!n5 || !n5.ema200_series) return note('The Nifty 500 200 EMA series is built at the next data run.');
    const ser = n5.series.slice(-N), em = new Map(n5.ema200_series), d = ser.map(r => r[0]), c = ser.map(r => r[1]), e = d.map(k => em.has(k) ? em.get(k) : null);
    const L = [{ name: 'Nifty 500 close', col: 'var(--text-primary, #e5e7eb)', v: c, w: 1.7 }, { name: '200 EMA', col: NF_COL[200], v: e, w: 2.2 }];
    return nfKey(L) + nfLines(d, L, { label: 'Nifty 500 close against its 200 EMA' }) + note('Nifty 500 ' + (n5.state === 'above' ? 'above' : 'below') + ' its 200 EMA since ' + ndFmtDate(n5.since) + ' (' + n5.age_td + ' sessions, ' + n5.crossings_12m + ' crossings in 12 months). Alert only: nothing is sold or blocked by it.');
  }
  if (nfSt.tab === 'gold') {
    const G = nfGoldSeries(); if (!G) return note('The gold series is built at the next data run.');
    const a = Math.max(0, G.d.length - N), d = G.d.slice(a), nb = G.nf[a], gb = G.au[a];
    const L = [{ name: 'Nifty 50 (100 at start)', col: NF_COL[50], v: G.nf.slice(a).map(v => v / nb * 100) }, { name: 'Gold, USD/oz (100 at start)', col: NF_COL[20], v: G.au.slice(a).map(v => v / gb * 100) }];
    const C = [{ name: 'Rolling 30-session correlation of daily returns', col: NF_COL[100], v: G.cor.slice(a), fill: true }];
    return nfKey(L) + nfLines(d, L, { label: 'Nifty 50 against gold, both indexed to 100', dec: 0 }) + '<div class="nf-sub">Rolling 30-session correlation: ' + (G.cor[G.cor.length - 1] != null ? (G.cor[G.cor.length - 1] < 0 ? '−' : '+') + Math.abs(G.cor[G.cor.length - 1]).toFixed(2) + ' (' + nfCorWord(G.cor[G.cor.length - 1]).toLowerCase() + ')' : '–') + '</div>' + nfLines(d, C, { lo: -1, hi: 1, zero: true, noEnd: true, H: nfPhone() || nfCard() ? 150 : 170, dec: 1, label: 'Rolling 30-session correlation of Nifty 50 and gold' })
      + note('Correlation of daily returns, Nifty 50 against gold futures; below −0.3 inverse, above +0.3 positive. Gold is carried forward over days its market was shut.');
  }
  return '<div class="nf-readout" id="nf-ro">' + (matchMedia('(pointer: coarse)').matches ? 'Touch and drag on the chart' : 'Hover the chart') + ' for a day\'s candle, EMAs and open tranches</div><div class="nf-scroll">' + nfChart(J) + '</div>';
}
function nfStrip(J) {
  const x = nfSt.x || {}, n5 = x.n5, G = nfGoldSeries(), c = G ? G.cor[G.cor.length - 1] : null, nt = x.nt, mt = x.mt, gd = mt && mt.gold;
  const badge = (t, k) => '<span class="nf-badge nf-b-' + k + '">' + t + '</span>';
  const left = n5 ? '<div class="nf-strip-t">Nifty 500 vs 200 EMA ' + badge(n5.state === 'above' ? 'ABOVE' : 'BELOW', n5.state === 'above' ? 'g' : 'r') + ' <span class="nf-dim">alert only</span></div>'
    + '<div>Close ' + nfNum(n5.close, 2) + ' vs 200 EMA ' + nfNum(n5.ema200, 2) + ' (' + nfPct(n5.vs_ema_pct) + ')</div><div>' + (n5.state === 'above' ? 'Above' : 'Below') + ' since ' + ndFmtDate(n5.since) + ' · ' + n5.age_td + ' sessions · ' + n5.crossings_12m + ' crossings in 12 months</div>'
    : '<div class="nf-strip-t">Nifty 500 vs 200 EMA</div><div class="nf-dim">not loaded</div>';
  const right = '<div class="nf-strip-t">Nifty vs Gold ' + (c != null ? badge(nfCorWord(c).toUpperCase(), c <= -0.3 ? 'a' : c >= 0.3 ? 'g' : 'n') : '') + '</div>'
    + '<div>30-session correlation: ' + (c != null ? (c > 0 ? '+' : c < 0 ? '−' : '') + Math.abs(c).toFixed(2) + ' (' + nfCorWord(c).toLowerCase() + ')' : '–') + '</div>'
    + '<div>Nifty direction: ' + (nt ? 'Supertrend ' + String(nt.st).toLowerCase() + ' since ' + ndFmtDate(nt.since) : '–') + '</div>'
    + '<div>Gold: ' + (gd ? nfNum(gd.close, 1) + ' USD/oz (' + nfPct(gd.chg_pct) + ') · Supertrend ' + String(gd.st).toLowerCase() : '–') + '</div>';
  return '<div class="nf-strip"><div class="nf-strip-c">' + left + '</div><div class="nf-strip-c">' + right + '</div></div>';
}
function nfLadder(J) {
  const S = J.state, T = J.tranches, openN = J.open_tranches, chg = (J.close / J.prev_close - 1) * 100, near = S.slice().sort((a, b) => Math.abs(a.pct) - Math.abs(b.pct))[0];
  const rows = S.map(s => '<tr><td class="txt" style="white-space:nowrap"><b>' + nfSw(s.ema) + s.ema + ' EMA</b></td><td>' + nfNum(s.value, 2) + '</td><td style="font-weight:700;color:var(--' + (s.below ? 'red' : 'green') + ')">' + (s.below ? 'Below ' : 'Above ') + '(' + nfPct(s.pct) + ')</td>'
    + '<td class="txt">' + (s.below ? '1 of ' + T + ' sold' : '0 sold') + '<div class="nf-dim">' + (s.last_cross ? 'since ' + ndFmtDate(s.last_cross) + (s.last_dir === 'down' ? ' ▼' : ' ▲') + ' · ' : '') + s.sessions + ' sessions</div></td>'
    + '<td class="txt"><span class="nf-badge nf-b-' + (s.below ? 'a' : 'g') + '">' + (s.below ? 'ACTIVE' : 'READY') + '</span></td><td class="txt">' + (s.below ? 'Close back above closes it' : 'Close below sells 1/' + T) + '</td></tr>').join('');
  return '<div class="nf-pane-h"><div class="nf-pane-t">Nifty 50 hedge ladder</div><div class="nf-dim">Close <b>' + nfNum(J.close, 2) + '</b> <span style="color:var(--' + (chg >= 0 ? 'green' : 'red') + ')">' + nfPct(chg) + '</span> · ' + ndFmtDate(J.as_of) + '</div></div>'
    + '<div class="nf-note" style="margin-top:0">Rule: a close below an EMA sells one tranche (1/' + T + ') of Nifty call options; a close back above the same EMA closes it.</div>'
    + '<div style="overflow-x:auto"><table class="a2-t nf-lad"><thead><tr><th class="txt">EMA rung</th><th>Value</th><th>Spot vs EMA</th><th class="txt">Tranche</th><th class="txt">Status</th><th class="txt">Next</th></tr></thead><tbody>' + rows + '</tbody></table></div>'
    + '<div class="nf-note">Open tranches <b>' + openN + ' of ' + T + '</b>' + (openN ? ' (sold calls ' + openN + '/' + T + ' of the hedge)' : ' (no hedge open)') + ' · nearest EMA ' + near.ema + ' (' + nfPct(near.pct) + ')</div>';
}
function nfRender() {
  const root = document.getElementById('nf-root'), J = nfSt.j; if (!root || !J) return;
  nfSt.phone = nfPhone(); nfSt.card = nfCard(); nfSt.lm = nfLabelMax(); if ((nfSt.phone || nfSt.card) && !nfSt.ranged && nfSt.range === '6M') nfSt.range = '3M';   // a phone or the half-width card opens on three months
  const asof = document.getElementById('nf-asof'); if (asof) asof.textContent = wsCloseLabel(J.as_of) + ' · ' + wsAgo(J.generated_at);
  if (nfSt.stamped) nfStamp();
  const S = J.state, T = J.tranches, openN = J.open_tranches, below = S.filter(s => s.below), ev = J.latest_events || [];
  // alert on top: what the last completed daily candle did against each EMA
  let al;
  if (ev.length) al = '<div class="nf-alert nf-alert-on">' + ev.map(e => '<div class="nf-ev ' + (e.dir === 'down' ? 'nf-dn' : 'nf-up') + '"><b>' + (e.dir === 'down' ? '▼ SELL 1 tranche' : '▲ CLOSE 1 tranche') + '</b> · ' + nfSw(e.ema) + 'Nifty closed ' + nfNum(e.close, 2) + ', ' + (e.dir === 'down' ? 'below' : 'back above') + ' the ' + e.ema + ' EMA (' + nfNum(e.ema_value, 2) + ')</div>').join('')
    + '<div class="nf-ev-sum">' + ndFmtDate(J.as_of) + ' close: open tranches ' + J.prev_open_tranches + ' → <b>' + openN + ' of ' + T + '</b></div></div>';
  else al = '<div class="nf-alert"><b>No EMA cross on the ' + ndFmtDate(J.as_of) + ' close.</b> Open tranches stay at <b>' + openN + ' of ' + T + '</b>' + (below.length ? ' (close below the ' + below.map(s => s.ema).join(', ') + ' EMA)' : ' (close above every EMA: no hedge open)') + '.</div>';
  const evRows = J.events.slice().reverse().slice(0, nfPhone() && !nfSt.allEv ? 5 : 14).map(e => '<tr><td class="txt">' + ndFmtDate(e.date) + '</td><td class="txt"><b>' + nfSw(e.ema) + e.ema + ' EMA</b></td><td class="txt" style="font-weight:700;color:var(--' + (e.dir === 'down' ? 'red' : 'green') + ')">' + (e.dir === 'down' ? '▼ Closed below' : '▲ Closed back above') + '</td><td>' + nfNum(e.close, 2) + '</td><td>' + nfNum(e.ema_value, 2) + '</td><td class="txt">' + (e.dir === 'down' ? 'Sell 1 tranche' : 'Close 1 tranche') + '</td><td>' + e.open_after + ' of ' + T + '</td></tr>').join('');
  const tabs = [['n50', 'Nifty 50 + all EMAs'], ['n500', 'Nifty 500 + 200 EMA'], ['gold', 'Nifty vs Gold']];
  let h = al + nfStrip(J) + '<div class="nf-grid"><section class="nf-pane"><div class="nf-pane-h"><div class="nf-pane-t">' + (nfSt.tab === 'gold' ? 'Nifty vs Gold: correlation and regime' : nfSt.tab === 'n500' ? 'Nifty 500 against its 200 EMA' : 'Nifty 50: EMA ladder chart') + '</div></div>'
    + '<div class="nf-tabrow"><div class="mf-range" role="tablist" aria-label="Chart">' + tabs.map(([k, l]) => '<button class="d2-chip d2-chip-btn' + (k === nfSt.tab ? ' mf-on' : '') + '" role="tab" onclick="nfTab(\'' + k + '\')" aria-selected="' + (k === nfSt.tab) + '">' + l + '</button>').join('') + '</div>'
    + '<div class="mf-range" role="group" aria-label="Chart range">' + Object.keys(NF_RANGES).map(r => '<button class="d2-chip d2-chip-btn' + (r === nfSt.range ? ' mf-on' : '') + '" onclick="nfSetRange(\'' + r + '\')" aria-pressed="' + (r === nfSt.range) + '">' + r + '</button>').join('') + '</div></div>'
    + (nfSt.tab === 'n50' ? '<div class="nf-key">' + J.emas.map(k => '<span>' + nfSw(k) + k + ' EMA</span>').join('') + '<span>▼ sell a tranche</span><span>▲ close a tranche</span></div>' : '')
    + '<div class="nf-card">' + nfLeft(J) + '</div></section><section class="nf-pane">' + nfLadder(J) + '</section></div>';
  h += '<section class="d2-panel" style="margin-top:13px"><div class="d2-panel-head"><div><div class="d2-title">Recent crosses</div><div class="d2-hint">Every close through an EMA, newest first</div></div></div><div style="overflow-x:auto"><table class="a2-t"><thead><tr><th class="txt">Date</th><th class="txt">EMA</th><th class="txt">Event</th><th>Nifty close</th><th>EMA value</th><th class="txt">Hedge action</th><th>Open after</th></tr></thead><tbody>' + (evRows || '<tr><td class="txt" colspan="7">None</td></tr>') + '</tbody></table></div>' + (nfPhone() && J.events.length > 5 ? '<div style="padding:8px 14px 12px"><button class="d2-chip d2-chip-btn" onclick="nfAllEv()">' + (nfSt.allEv ? 'Show fewer' : 'Show more crosses') + '</button></div>' : '') + '</section>';
  h += '<div style="margin-top:10px;font-size:12.5px;opacity:.8">Daily candles of the Nifty 50, completed sessions only (a session counts after 15:45 IST). Rule: a close below an EMA sells one tranche (1/' + T + ') of Nifty call options, a close back above the same EMA closes it; open tranches = the number of the five EMAs the close is below. EMA = standard recursive, seeded with the average of the first n closes of about ten years. Information only: no order is placed, no strike or expiry is chosen.</div>';
  root.innerHTML = h;
}
(function nfHoverInit() {
  const at = e => e.target && e.target.closest ? e.target.closest('svg.nf-chart') : null;
  document.addEventListener('mousemove', e => {
    const s = at(e); if (!s || !nfSt.j) return;
    const J = nfSt.j, B = J.bars, o = +s.dataset.o, n = B.d.length - o, box = s.getBoundingClientRect(), W = +s.dataset.w || 1200, ml = +s.dataset.ml || 8, mr = +s.dataset.mr || 150, step = (W - ml - mr) / n;
    const px = (e.clientX - box.left) / box.width * W, i = Math.max(0, Math.min(n - 1, Math.floor((px - ml) / step))), k = o + i, hov = s.querySelector('.nf-hov'); if (!hov) return;
    const xx = ml + step * (i + 0.5); hov.style.display = ''; hov.querySelector('line').setAttribute('x1', xx); hov.querySelector('line').setAttribute('x2', xx);
    const ro = document.getElementById('nf-ro');
    if (ro) ro.innerHTML = '<b>' + ndFmtDate(B.d[k]) + '</b> · O ' + nfNum(B.o[k], 2) + ' H ' + nfNum(B.h[k], 2) + ' L ' + nfNum(B.l[k], 2) + ' C <b>' + nfNum(B.c[k], 2) + '</b> · ' + J.emas.map(m => nfSw(m) + m + ' ' + nfNum(B.e[m][k], 0)).join(' ') + ' · open tranches <b>' + B.n[k] + ' of ' + J.tranches + '</b>';
  });
  document.addEventListener('mouseout', e => { const s = at(e); if (!s) return; const hov = s.querySelector('.nf-hov'); if (hov) hov.style.display = 'none'; const ro = document.getElementById('nf-ro'); if (ro) ro.textContent = 'Hover the chart for a day\'s candle, EMAs and open tranches'; });
})();
