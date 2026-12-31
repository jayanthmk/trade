// ── NF workspace (user 2026-12-30): Nifty hedge ladder. Sell one tranche (1/5) of Nifty call options when the daily close crosses BELOW the 10, 20, 50, 100 or 200 EMA,
// close that tranche when the close crosses back ABOVE the same EMA; open tranches = the number of EMAs the close is below. Full-size candle chart with the five EMAs, cross callouts,
// an end-of-day alert on top. Reads nf-live/data/nf_chart.json (nf-live/scripts/refresh_nf.py). Information only: no order, no broker. ──
const nfSt = { j: null, range: '6M', ranged: false, phone: false, allEv: false };
// Phone (user 2026-12-31 UI review): the 1200-wide chart shrank to 170px high with 3px text at 390px, so under 641px it is drawn on a 480 x 440 canvas with readable text, 3M by default,
// callout numbers only on the short ranges, and the crosses table shows five rows until 'Show all'
const nfPhone = () => window.innerWidth <= 640;
// How many sessions can carry a callout number: about 7px of chart width per session (user 2026-12-31 UI review: on a tablet the 6M numbers piled up); a desktop keeps 250
const nfLabelMax = () => { const w = window.innerWidth; return w <= 640 ? 70 : w >= 1280 ? 250 : Math.floor(Math.min(w - 44, 1234) * 0.87 / 7); };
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
    const asof = document.getElementById('nf-asof'); if (asof && nfSt.j) asof.textContent = 'Close of ' + ndFmtDate(nfSt.j.as_of) + ' · ' + txt;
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
    nfRender();
    d2RenderNifty(); d2RenderMetals();   // market data panels live on this page (user 2026-12-31)
    nfSt.stamped = true; nfStamp();
  } catch (e) { root.innerHTML = '<div class="a2-pending"><b>Could not load the NF data.</b><br>' + ndEsc(e.message) + ' — run python nf-live/scripts/refresh_nf.py to generate it.</div>'; }
}
function nfSetRange(r) { nfSt.range = r; nfSt.ranged = true; nfRender(); }
function nfAllEv() { nfSt.allEv = !nfSt.allEv; nfRender(); }
window.addEventListener('resize', () => { clearTimeout(nfAllEv._t); nfAllEv._t = setTimeout(() => { if (nfSt.j && (nfPhone() !== nfSt.phone || nfLabelMax() !== nfSt.lm)) { if (!nfSt.ranged) nfSt.range = nfPhone() ? '3M' : '6M'; nfRender(); } }, 200); });
function nfChart(J) {
  const B = J.bars, N = Math.min(B.d.length, NF_RANGES[nfSt.range] || 126), o = B.d.length - N, ns = J.emas;
  const P = nfPhone(), FS = P ? 13.5 : 11, W = P ? 480 : 1200, H = P ? 440 : 520, ml = 8, mr = P ? 100 : 150, mt = 16, mb = P ? 28 : 26, n = N, step = (W - ml - mr) / n, cw = Math.max(1.6, Math.min(9, step * 0.62));
  const hi0 = Math.max(...B.h.slice(o), ...ns.map(k => Math.max(...B.e[k].slice(o).filter(v => v != null)))), lo0 = Math.min(...B.l.slice(o), ...ns.map(k => Math.min(...B.e[k].slice(o).filter(v => v != null))));
  const pad = (hi0 - lo0) * 0.05, hi = hi0 + pad, lo = lo0 - pad;
  const x = i => ml + step * (i + 0.5), y = v => mt + (H - mt - mb) * (1 - (v - lo) / (hi - lo));
  let g = '';
  for (let k = 0; k <= 5; k++) { const v = lo + (hi - lo) * k / 5, yy = y(v); g += '<line x1="' + ml + '" x2="' + (W - mr) + '" y1="' + yy.toFixed(1) + '" y2="' + yy.toFixed(1) + '" stroke="var(--border)" stroke-width="0.5"/><text x="' + (P ? ml + 2 : W - mr + 6) + '" y="' + (P ? yy - 4 : yy + 4).toFixed(1) + '" font-size="' + (P ? 12 : FS) + '" fill="var(--text-muted)">' + nfNum(v, 0) + '</text>'; }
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
  for (const l of lab) g += P ? '<rect x="' + (W - mr + 2) + '" y="' + (l.y - 9).toFixed(1) + '" width="3" height="13" fill="' + NF_COL[l.k] + '"/><text x="' + (W - mr + 8) + '" y="' + (l.y + 3.5).toFixed(1) + '" font-size="13" font-weight="700" fill="' + NF_COL[l.k] + '">' + l.k + ' ' + nfNum(l.v, 0) + '</text>' : '<rect x="' + (W - mr + 54) + '" y="' + (l.y - 8).toFixed(1) + '" width="3" height="12" fill="' + NF_COL[l.k] + '"/><text x="' + (W - mr + 61) + '" y="' + (l.y + 3).toFixed(1) + '" font-size="11" font-weight="700" fill="' + NF_COL[l.k] + '">' + l.k + ' · ' + nfNum(l.v, 0) + '</text>';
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
function nfRender() {
  const root = document.getElementById('nf-root'), J = nfSt.j; if (!root || !J) return;
  nfSt.phone = nfPhone(); nfSt.lm = nfLabelMax(); if (nfSt.phone && !nfSt.ranged && nfSt.range === '6M') nfSt.range = '3M';   // a phone opens on three months
  const asof = document.getElementById('nf-asof'); if (asof) asof.textContent = 'Close of ' + ndFmtDate(J.as_of) + ' · ' + wsAgo(J.generated_at);
  if (nfSt.stamped) nfStamp();
  const S = J.state, T = J.tranches, openN = J.open_tranches, below = S.filter(s => s.below), chg = (J.close / J.prev_close - 1) * 100, ev = J.latest_events || [];
  const near = S.slice().sort((a, b) => Math.abs(a.pct) - Math.abs(b.pct))[0];
  const kpi = (l, v, sub, cls) => '<div class="d2-kpi"><div class="d2-label">' + l + '</div><div class="d2-value"' + (cls ? ' style="color:var(--' + cls + ')"' : '') + '>' + v + '</div>' + (sub ? '<div class="d2-note">' + sub + '</div>' : '') + '</div>';
  // alert on top: what the last completed daily candle did against each EMA
  let al;
  if (ev.length) al = '<div class="nf-alert nf-alert-on">' + ev.map(e => '<div class="nf-ev ' + (e.dir === 'down' ? 'nf-dn' : 'nf-up') + '"><b>' + (e.dir === 'down' ? '▼ SELL 1 tranche' : '▲ CLOSE 1 tranche') + '</b> · ' + nfSw(e.ema) + 'Nifty closed ' + nfNum(e.close, 2) + ', ' + (e.dir === 'down' ? 'below' : 'back above') + ' the ' + e.ema + ' EMA (' + nfNum(e.ema_value, 2) + ')</div>').join('')
    + '<div class="nf-ev-sum">' + ndFmtDate(J.as_of) + ' close: open tranches ' + J.prev_open_tranches + ' → <b>' + openN + ' of ' + T + '</b></div></div>';
  else al = '<div class="nf-alert"><b>No EMA cross on the ' + ndFmtDate(J.as_of) + ' close.</b> Open tranches stay at <b>' + openN + ' of ' + T + '</b>' + (below.length ? ' (close below the ' + below.map(s => s.ema).join(', ') + ' EMA)' : ' (close above every EMA: no hedge open)') + '.</div>';
  const rows = S.map(s => '<tr><td class="txt"><b>' + nfSw(s.ema) + s.ema + ' EMA</b></td><td>' + nfNum(s.value, 2) + '</td><td style="font-weight:700;color:var(--' + (s.below ? 'red' : 'green') + ')">' + nfPct(s.pct) + '</td><td class="txt" style="font-weight:700;color:var(--' + (s.below ? 'red' : 'green') + ')">' + (s.below ? 'Close below' : 'Close above') + '</td><td>' + s.sessions + '</td><td class="txt">' + (s.last_cross ? ndFmtDate(s.last_cross) + (s.last_dir === 'down' ? ' ▼' : ' ▲') : '–') + '</td><td class="txt" style="font-weight:700">' + (s.below ? 'Tranche OPEN (call sold)' : 'Tranche closed') + '</td></tr>').join('');
  const evRows = J.events.slice().reverse().slice(0, nfPhone() && !nfSt.allEv ? 5 : 14).map(e => '<tr><td class="txt">' + ndFmtDate(e.date) + '</td><td class="txt"><b>' + nfSw(e.ema) + e.ema + ' EMA</b></td><td class="txt" style="font-weight:700;color:var(--' + (e.dir === 'down' ? 'red' : 'green') + ')">' + (e.dir === 'down' ? '▼ Closed below' : '▲ Closed back above') + '</td><td>' + nfNum(e.close, 2) + '</td><td>' + nfNum(e.ema_value, 2) + '</td><td class="txt">' + (e.dir === 'down' ? 'Sell 1 tranche' : 'Close 1 tranche') + '</td><td>' + e.open_after + ' of ' + T + '</td></tr>').join('');
  let h = al + '<div class="d2-kpis d2-kpis4">' + kpi('Nifty close', nfNum(J.close, 2), '<span style="color:var(--' + (chg >= 0 ? 'green' : 'red') + ')">' + nfPct(chg) + '</span> on the day · ' + ndFmtDate(J.as_of))
    + kpi('Open tranches', openN + ' of ' + T, openN ? 'sold calls: ' + openN + '/' + T + ' of the hedge' : 'no hedge open', openN ? 'red' : 'green')
    + kpi('Below EMA', below.length ? below.map(s => s.ema).join(' · ') : 'none', below.length ? 'one tranche per EMA' : 'close above all five')
    + kpi('Nearest EMA', near.ema + ' EMA', nfPct(near.pct) + ' · ' + (near.below ? 'a close back above closes a tranche' : 'a close below sells a tranche')) + '</div>';
  h += '<div style="overflow-x:auto;margin-bottom:13px"><table class="a2-t"><thead><tr><th class="txt">EMA</th><th>Value</th><th>Close vs EMA</th><th class="txt">Side</th><th>Sessions on this side</th><th class="txt">Last cross</th><th class="txt">Hedge tranche (1/' + T + ')</th></tr></thead><tbody>' + rows + '</tbody></table></div>';
  h += '<div class="mf-range" role="group" aria-label="Chart range">' + Object.keys(NF_RANGES).map(r => '<button class="d2-chip d2-chip-btn' + (r === nfSt.range ? ' mf-on' : '') + '" onclick="nfSetRange(\'' + r + '\')" aria-pressed="' + (r === nfSt.range) + '">' + r + '</button>').join('')
    + '<span class="mf-key">' + J.emas.map(k => nfSw(k) + k + (nfPhone() ? '' : ' EMA')).join(' ') + ' <span style="margin-left:8px">▼ sell a tranche · ▲ close a tranche</span></span></div>';
  h += '<div class="nf-card"><div class="nf-readout" id="nf-ro">' + (matchMedia('(pointer: coarse)').matches ? 'Touch and drag on the chart' : 'Hover the chart') + ' for a day\'s candle, EMAs and open tranches</div><div class="nf-scroll">' + nfChart(J) + '</div></div>';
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
