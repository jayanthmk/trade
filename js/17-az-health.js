// AZ strategy health (user 2027-01-02; information only). Draws az-live/data/health.json (one card per strategy: a light per lens, three headline KPIs, one chart,
// alert chips; all numbers and lights come from az-live/scripts/health.py, thresholds in az-live/data/health_rules.json) and az-live/data/value_log.json (daily total P&L of
// each book) against the Nifty 500 (market-data/n500_regime.json, the same series the MOM curve uses). AZ only; the other workspaces keep their Dashboard as it is.
window._ah = window._ah || { mode: null };
const AH_LIGHT = { g: 'Green', a: 'Amber', r: 'Red', n: 'No data yet' };
const ahCol = l => l === 'r' ? 'var(--red)' : l === 'a' ? 'var(--amber)' : l === 'g' ? 'var(--green)' : 'var(--text-muted)';
const ahSgn = (v, d) => (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(d == null ? 1 : d);

function ahBar(b) {
  if (!b) return '';
  const W = 150, p = v => Math.min(1, v / b.max) * W;
  return '<svg class="ah-bar" viewBox="0 0 ' + W + ' 14" preserveAspectRatio="none" width="100%" height="14" aria-hidden="true"><rect y="5" width="' + W + '" height="5" rx="2.5" fill="var(--border)"/><rect y="5" width="' + Math.max(3, p(b.val)).toFixed(1) + '" height="5" rx="2.5" fill="' + ahCol(b.col) + '"/>'
    + (b.gate ? '<line x1="' + p(b.gate) + '" x2="' + p(b.gate) + '" y1="1" y2="14" stroke="var(--amber)" stroke-width="2"/>' : '') + '<line x1="' + p(b.plan) + '" x2="' + p(b.plan) + '" y1="0" y2="14" stroke="var(--text-primary)" stroke-width="2"/></svg>';
}
function ahKpi(k) {
  return '<div class="ah-k"><div class="ah-kl">' + ndEsc(k.l) + '</div><div class="ah-kv ' + (k.cls || '') + '">' + ndEsc(k.v) + '</div>' + ahBar(k.bar) + '<div class="ah-ks">' + ndEsc(k.sub || '') + '</div></div>';
}

// ---- the four mini charts (each one SVG; the last value is printed on the chart, no hover needed)
function ahChartRank(c) {
  const W = 600, H = 150, pts = c.pts || [], lo = Math.min(-2, ...pts.map(p => p[2])) - 1, hi = Math.max(2, ...pts.map(p => p[2])) + 2, X = r => 10 + (W - 20) * (r - 1) / 44, Y = v => H - 18 - (H - 30) * (v - lo) / (hi - lo);
  let s = '<rect x="' + X(c.cut) + '" y="4" width="' + (W - 10 - X(c.cut)) + '" height="' + (H - 22) + '" fill="var(--red)" opacity=".08"/><line x1="' + X(c.cut) + '" x2="' + X(c.cut) + '" y1="4" y2="' + (H - 18) + '" stroke="var(--red)" stroke-dasharray="4 3"/>'
    + '<text x="' + (X(c.cut) + 6) + '" y="16" font-size="11" fill="var(--red)">sell zone (rank ' + c.cut + '+)</text><line x1="10" x2="' + (W - 10) + '" y1="' + Y(0) + '" y2="' + Y(0) + '" stroke="var(--border)"/>';
  s += pts.map(p => '<circle cx="' + X(p[1]).toFixed(1) + '" cy="' + Y(p[2]).toFixed(1) + '" r="5" fill="' + (p[2] >= 0 ? 'var(--green)' : 'var(--red)') + '" opacity=".85"><title>' + ndEsc(p[0]) + ' rank ' + p[1] + ', ' + ahSgn(p[2]) + '%</title></circle>').join('');
  s += pts.filter(p => Math.abs(p[2]) > 3).map(p => '<text x="' + (X(p[1]) + 8).toFixed(1) + '" y="' + (Y(p[2]) + 4).toFixed(1) + '" font-size="11" fill="var(--text-secondary)">' + ndEsc(p[0]) + ' ' + ahSgn(p[2]) + '%</text>').join('');
  s += [1, 10, 20, 30, 40].map(k => '<text x="' + X(k) + '" y="' + (H - 4) + '" font-size="10.5" text-anchor="middle" fill="var(--text-muted)">' + k + '</text>').join('');
  return '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" height="' + H + '" role="img" aria-label="Each holding: rank across, profit up">' + s + '</svg><div class="ah-cap">Each dot is a holding: rank across, profit up. All inside the top 40.</div>';
}
function ahChartCum(c) {
  const W = 600, H = 150, pts = c.pts || []; if (pts.length < 2) return '<div class="ah-cap">Not enough closed trades to draw yet.</div>';
  const ys = pts.map(p => p[1]), lo0 = Math.min(0, ...ys), hi0 = Math.max(0, ...ys), pad = (hi0 - lo0) * .1 || 1, lo = lo0 - pad, hi = hi0 + pad, X = i => 8 + (W - 70) * i / (pts.length - 1), Y = v => H - 8 - (H - 16) * (v - lo) / (hi - lo);
  const d = pts.map((p, i) => (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(p[1]).toFixed(1)).join(''), z = Y(0).toFixed(1), last = ys[ys.length - 1], col = last >= 0 ? 'var(--green)' : 'var(--red)';
  return '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" height="' + H + '" role="img" aria-label="' + ndEsc(c.label) + '"><line x1="8" x2="' + (W - 62) + '" y1="' + z + '" y2="' + z + '" stroke="var(--border)" stroke-dasharray="3 3"/><path d="' + d + 'L' + X(pts.length - 1).toFixed(1) + ' ' + z + 'L8 ' + z + 'Z" fill="' + col + '" opacity=".14"/>'
    + '<path d="' + d + '" fill="none" stroke="' + col + '" stroke-width="2.2" stroke-linejoin="round"/><circle cx="' + X(pts.length - 1).toFixed(1) + '" cy="' + Y(last).toFixed(1) + '" r="3.5" fill="' + col + '"/><text x="' + (W - 56) + '" y="' + (Y(last) + 4).toFixed(1) + '" font-size="12" font-weight="600" fill="' + col + '">' + ahRs(last) + '</text></svg><div class="ah-cap">' + ndEsc(c.label) + '</div>';
}
function ahChartEma(c) {
  const rows = c.rows || [], W = 600, rh = 21, H = rows.length * rh + 6, cx = 300, sc = 120 / 3.2; let s = '<line x1="' + cx + '" x2="' + cx + '" y1="0" y2="' + H + '" stroke="var(--border)"/>';
  rows.forEach((r, i) => { const y = 4 + i * rh, v = r[1] == null ? 0 : r[1], w = Math.min(Math.abs(v) * sc, 140), pl = r[2];
    s += '<text x="4" y="' + (y + 13) + '" font-size="11.5" fill="var(--text-secondary)">' + ndEsc(r[0]) + '</text><rect x="' + (v >= 0 ? cx : cx - w) + '" y="' + (y + 3) + '" width="' + w.toFixed(1) + '" height="11" rx="2" fill="' + (v >= 0 ? 'var(--amber)' : 'var(--green)') + '" opacity=".85"/>'
      + '<text x="' + (v >= 0 ? cx + w + 6 : cx - w - 6) + '" y="' + (y + 13) + '" text-anchor="' + (v >= 0 ? 'start' : 'end') + '" font-size="11" fill="var(--text-muted)">' + ahSgn(v) + '%</text>'
      + '<text x="' + (W - 4) + '" y="' + (y + 13) + '" text-anchor="end" font-size="11.5" font-weight="600" fill="' + (pl >= 0 ? 'var(--green)' : 'var(--red)') + '">' + (pl == null ? '' : ahSgn(pl) + '%') + '</text>'; });
  return '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" height="' + H + '" role="img" aria-label="Close against the 50-day EMA for each wheel stock">' + s + '</svg><div class="ah-cap">← below the 50 EMA (buy zone) · above (exit zone) → &nbsp;|&nbsp; right: profit on cost</div>';
}
function ahChartDaily(c) {
  const pts = c.pts || [], W = 600, H = 150; if (pts.length < 2) return '<div class="ah-cap">Not enough closed trades to draw yet.</div>';
  const mxd = Math.max(...pts.map(p => Math.abs(p[1]))) || 1, mxc = Math.max(...pts.map(p => Math.abs(p[2]))) || 1, bw = (W - 70) / pts.length; let s = '';
  pts.forEach((p, i) => { const h = Math.abs(p[1]) / mxd * 52, zy = 96; s += '<rect x="' + (8 + i * bw + 1).toFixed(1) + '" y="' + (p[1] >= 0 ? zy - h : zy).toFixed(1) + '" width="' + (bw - 2).toFixed(1) + '" height="' + Math.max(1.5, h).toFixed(1) + '" rx="1.5" fill="' + (p[1] >= 0 ? 'var(--green)' : 'var(--red)') + '" opacity=".35"/>'; });
  const lastC = pts[pts.length - 1][2], col = lastC >= 0 ? 'var(--green)' : 'var(--red)';
  s += '<line x1="8" x2="' + (W - 62) + '" y1="96" y2="96" stroke="var(--border)"/><path d="' + pts.map((p, i) => (i ? 'L' : 'M') + (8 + i * bw + bw / 2).toFixed(1) + ' ' + (140 - p[2] / mxc * 128).toFixed(1)).join('') + '" fill="none" stroke="' + col + '" stroke-width="2.4" stroke-linejoin="round"/>'
    + '<text x="' + (W - 56) + '" y="' + (140 - lastC / mxc * 128 + 4).toFixed(1) + '" font-size="12" font-weight="600" fill="' + col + '">' + ahRs(lastC) + '</text>';
  return '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" height="' + H + '" role="img" aria-label="' + ndEsc(c.label) + '">' + s + '</svg><div class="ah-cap">' + ndEsc(c.label) + '</div>';
}
function ahRs(v) { const a = Math.abs(v), t = a >= 1e5 ? (a / 1e5).toFixed(2) + 'L' : a >= 1e3 ? (a / 1e3).toFixed(1) + 'k' : String(Math.round(a)); return (v < 0 ? '−' : '+') + '₹' + t; }
const AH_CHART = { rank_dots: ahChartRank, cum_line: ahChartCum, ema_bars: ahChartEma, daily_cum: ahChartDaily };

function ahCard(s) {
  const L = s.lenses || {}, dot = (k, n) => '<span class="ah-lens" title="' + n + ': ' + AH_LIGHT[L[k] || 'n'] + '"><i style="background:' + ahCol(L[k] || 'n') + '"></i>' + k[0].toUpperCase() + '</span>';
  return '<section class="ah-card ah-' + s.light + '" aria-label="' + ndEsc(s.name) + ' ' + AH_LIGHT[s.light] + '"><div class="ah-top"><div class="ah-name">' + ndEsc(s.name) + '<span class="ah-code">' + ndEsc(s.code) + (s.note ? ' · ' + ndEsc(s.note) : '') + '</span></div>'
    + '<div class="ah-lenses">' + dot('edge', 'Edge') + dot('risk', 'Risk') + dot('process', 'Process') + '<span class="ah-pill">' + ndEsc(s.pill) + '</span></div></div>'
    + '<div class="ah-kr">' + (s.kpis || []).map(ahKpi).join('') + '</div><div class="ah-ch">' + ((AH_CHART[(s.chart || {}).type] || (() => ''))(s.chart || {})) + '</div>'
    + '<div class="ah-chips">' + (s.chips || []).map(c => '<span class="ah-chip ' + (c.c || '') + '">' + ndEsc(c.t) + '</span>').join('') + '</div></section>';
}

// ---- equity curve against the Nifty 500
function ahBenchAt(d) { let v = null; for (const s of window._ah.n5) { if (s[0] <= d) v = s[1]; else break; } return v; }
function ahSeries(mode) {
  const A = window._ah, rows = A.rows, b = A.base || {}, sb = b.swing_base || 3000000, dep = b.mom_deposits || 0;
  let pts = [];
  if (mode === 'swing') { const r0 = rows.filter(r => r.swing != null); pts = r0.map(r => ({ date: r.date, v: 100 * (sb + r.swing) / (sb + r0[0].swing) })); }
  else if (mode === 'mom') { pts = rows.filter(r => r.mom != null && dep).map(r => ({ date: r.date, v: 100 * (dep + r.mom) / dep })); }
  else { const f = rows.filter(r => r.full), tot = r => (r.swing || 0) + (r.mom || 0) + (r.wheel || 0) + (r.options || 0); pts = f.map(r => ({ date: r.date, v: 100 + 100 * (tot(r) - tot(f[0])) / (sb + dep) })); }
  const b0 = pts.length ? ahBenchAt(pts[0].date) : null;
  pts.forEach(p => { const bb = ahBenchAt(p.date); p.n = (bb != null && b0) ? 100 * bb / b0 : null; });
  return pts;
}
function ahDd(a) { let pk = -1e9, dd = 0; a.forEach(v => { pk = Math.max(pk, v); dd = Math.min(dd, v / pk - 1); }); return dd * 100; }
const AH_MODES = [['combined', 'Combined AZ', 'Swing, Momentum, Wheel and Options together'], ['mom', 'Momentum', 'AZMI only'], ['swing', 'Swing', 'AZSW only']];
function ahHero() {
  const A = window._ah, cnt = m => ahSeries(m).length;
  if (!A.mode) A.mode = cnt('combined') >= 2 ? 'combined' : 'swing';
  const pts = ahSeries(A.mode), tg = AH_MODES.map(m => { const ok = cnt(m[0]) >= 2; return '<button class="ah-tg' + (A.mode === m[0] ? ' on' : '') + '" ' + (ok ? 'onclick="ahMode(\'' + m[0] + '\')"' : 'disabled') + ' title="' + ndEsc(m[2]) + (ok ? '' : ' · needs two days of history') + '">' + m[1] + '</button>'; }).join('');
  const since = pts.length ? ndFmtDate(pts[0].date) : '—';
  let body;
  if (pts.length < 2) body = '<div class="ah-cap" style="padding:30px 0">One point so far. The curve grows by a day at every refresh.</div>';
  else {
    const W = 860, H = 230, all = pts.flatMap(p => [p.v, p.n]).filter(v => v != null), lo = Math.floor(Math.min(...all) - .5), hi = Math.ceil(Math.max(...all) + .5), X = i => 40 + (W - 110) * i / (pts.length - 1), Y = v => H - 26 - (H - 40) * (v - lo) / (hi - lo);
    const span = hi - lo, step = span <= 4 ? 1 : span <= 10 ? 2 : span <= 25 ? 5 : 10; let g = '';
    for (let v = Math.ceil(lo / step) * step; v <= hi; v += step) g += '<line x1="40" x2="' + (W - 70) + '" y1="' + Y(v).toFixed(1) + '" y2="' + Y(v).toFixed(1) + '" stroke="var(--border)"' + (v === 100 ? '' : ' stroke-dasharray="2 4"') + '/><text x="32" y="' + (Y(v) + 4).toFixed(1) + '" font-size="10.5" text-anchor="end" fill="var(--text-muted)">' + v + '</text>';
    const P = key => pts.map((p, i) => p[key] == null ? null : (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(p[key]).toFixed(1)).filter(Boolean).join(''), last = pts[pts.length - 1], nl = k => Math.round(k * (pts.length - 1) / 4);
    g += '<path d="' + P('n') + '" fill="none" stroke="var(--text-muted)" stroke-width="2" stroke-dasharray="5 3"/><path d="' + P('v') + '" fill="none" stroke="var(--accent)" stroke-width="2.6" stroke-linejoin="round"/>'
      + '<circle cx="' + X(pts.length - 1) + '" cy="' + Y(last.v).toFixed(1) + '" r="4" fill="var(--accent)"/>' + (last.n != null ? '<circle cx="' + X(pts.length - 1) + '" cy="' + Y(last.n).toFixed(1) + '" r="4" fill="var(--text-muted)"/>' : '')
      + '<text x="' + (X(pts.length - 1) + 9) + '" y="' + (Y(last.v) + (last.v >= (last.n == null ? -1e9 : last.n) ? -6 : 14)).toFixed(1) + '" font-size="12" font-weight="600" fill="var(--accent)">AZ ' + last.v.toFixed(1) + '</text>'
      + (last.n != null ? '<text x="' + (X(pts.length - 1) + 9) + '" y="' + (Y(last.n) + (last.v >= last.n ? 14 : -6)).toFixed(1) + '" font-size="12" font-weight="600" fill="var(--text-muted)">N500 ' + last.n.toFixed(1) + '</text>' : '');
    for (let k = 0; k <= 4; k++) g += '<text x="' + X(nl(k)).toFixed(1) + '" y="' + (H - 6) + '" font-size="10.5" text-anchor="middle" fill="var(--text-muted)">' + ndEsc(ndFmtDate(pts[nl(k)].date)) + '</text>';
    window._ah.hov = { W, xs: pts.map((p, i) => X(i)), pts }; const n5 = last.n != null;
    const ddA = ahDd(pts.map(p => p.v)), ddN = n5 ? ahDd(pts.map(p => p.n)) : null, gap = n5 ? last.v - last.n : null;
    body = '<div class="ah-hg"><div class="ah-hc"><svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" height="' + H + '" role="img" aria-label="AZ equity index against the Nifty 500 since ' + ndEsc(since) + '" onmousemove="ahHover(event)" onmouseleave="ahLeave()">' + g
      + '<line id="ah-cur" x1="0" x2="0" y1="6" y2="' + (H - 26) + '" stroke="var(--text-muted)" stroke-dasharray="4 3" style="display:none"/></svg><div class="ah-tip" id="ah-tip" style="display:none"></div></div>'
      + '<div class="ah-hs"><div class="ah-hsr"><span>' + (AH_MODES.find(m => m[0] === A.mode) || [0, 'AZ'])[1] + '</span><b class="' + (last.v >= 100 ? 'pos' : 'neg') + '">' + ahSgn(last.v - 100) + '%</b></div>'
      + (n5 ? '<div class="ah-hsr"><span>Nifty 500</span><b class="' + (last.n >= 100 ? 'pos' : 'neg') + '">' + ahSgn(last.n - 100) + '%</b></div><div class="ah-hsr ah-big"><span>Gap</span><b class="' + (gap >= 0 ? 'pos' : 'neg') + '">' + ahSgn(gap) + ' pts</b></div>' : '')
      + '<div class="ah-hsr"><span>Max drawdown, AZ</span><b>' + ddA.toFixed(1).replace('-', '−') + '%</b></div>' + (n5 ? '<div class="ah-hsr"><span>Max drawdown, Nifty 500</span><b>' + ddN.toFixed(1).replace('-', '−') + '%</b></div>' : '')
      + '<div class="ah-hn">' + (A.mode === 'combined' ? 'Every book\'s total P&amp;L (realised and open) as a share of the ₹' + ahCr(((A.base || {}).swing_base || 0) + ((A.base || {}).mom_deposits || 0)) + ' base. It starts on the first day the wheel and options open marks were logged.' : A.mode === 'swing' ? 'Swing book only, on its ₹30L base. Nifty 500 is the same dates.' : 'MOM portfolio only, on the money put in.') + '</div></div></div>';
  }
  return '<section class="ah-card ah-hero"><div class="ah-top"><div class="ah-name">Equity vs Nifty 500<span class="ah-code">indexed to 100 on ' + ndEsc(since) + '</span></div><div class="ah-tgs">' + tg + '</div></div>' + body + '</section>';
}
function ahCr(v) { return (v / 1e5).toFixed(v % 1e5 ? 1 : 0) + 'L'; }
function ahMode(m) { window._ah.mode = m; const el = document.getElementById('ah-hero-slot'); if (el) el.innerHTML = ahHero(); }
function ahHover(ev) {
  const D = window._ah.hov, tip = document.getElementById('ah-tip'), cur = document.getElementById('ah-cur'); if (!D || !tip) return;
  const svg = ev.currentTarget, r = svg.getBoundingClientRect(), px = (ev.clientX - r.left) / r.width * D.W; let k = 0; D.xs.forEach((x, i) => { if (Math.abs(x - px) < Math.abs(D.xs[k] - px)) k = i; });
  const p = D.pts[k];
  tip.innerHTML = '<div class="ah-tip-d">' + ndEsc(ndFmtDate(p.date)) + '</div><div><i style="background:var(--accent)"></i>AZ: <span class="ah-tv">' + ahSgn(p.v - 100, 2) + '%</span></div>' + (p.n != null ? '<div><i style="background:var(--text-muted)"></i>Nifty 500: <span class="ah-tv">' + ahSgn(p.n - 100, 2) + '%</span></div>' : '');
  tip.style.display = 'block'; const wr = tip.parentNode.getBoundingClientRect(), left = (D.xs[k] / D.W) * r.width + (r.left - wr.left), flip = left + 12 + tip.offsetWidth > wr.width;
  tip.style.left = (flip ? left - tip.offsetWidth - 12 : left + 12) + 'px'; tip.style.top = '8px'; cur.setAttribute('x1', D.xs[k]); cur.setAttribute('x2', D.xs[k]); cur.style.display = '';
}
function ahLeave() { const t = document.getElementById('ah-tip'), c = document.getElementById('ah-cur'); if (t) t.style.display = 'none'; if (c) c.style.display = 'none'; }

function ahBottom(h) {
  const nm = { momentum: 'Momentum', wheel: 'Wheel', swing: 'Swing', options: 'Options' }, col = { momentum: '#14b8a6', wheel: '#f59e0b', swing: '#6366f1' }, cap = h.capital || {}, ks = h.order.filter(k => cap[k]);
  const tot = ks.reduce((s, k) => s + cap[k], 0) || 1;
  const stk = ks.map(k => { const w = cap[k] / tot * 100; return '<div style="width:' + w.toFixed(1) + '%;background:' + col[k] + '" title="' + nm[k] + '"><span>' + (w < 14 ? '' : nm[k] + ' ') + '₹' + (cap[k] / 1e5).toFixed(2) + 'L</span></div>'; }).join('');
  const leg = ks.map(k => '<span><i style="background:' + col[k] + '"></i>' + nm[k] + ' ' + Math.round(cap[k] / tot * 100) + '%</span>').join('');
  const pl = h.order.filter(k => (h.pnl || {})[k] != null), mx = Math.max(...pl.map(k => Math.abs(h.pnl[k])), 1);
  const bars = pl.map(k => '<div class="ah-pr"><span>' + nm[k] + '</span><div class="ah-pb"><i style="width:' + (Math.abs(h.pnl[k]) / mx * 100).toFixed(1) + '%;background:' + (h.pnl[k] >= 0 ? 'var(--green)' : 'var(--red)') + '"></i></div><span class="ah-pv ' + (h.pnl[k] >= 0 ? 'pos' : 'neg') + '">' + ahRs(h.pnl[k]) + '</span></div>').join('');
  return '<div class="ah-bt"><section class="ah-card"><div class="ah-bxt">Capital deployed · ₹' + (tot / 1e5).toFixed(1) + 'L <span class="ah-dim">(options use margin, not shown)</span></div><div class="ah-stk">' + stk + '</div><div class="ah-leg">' + leg + '</div></section>'
    + '<section class="ah-card"><div class="ah-bxt">Total P&amp;L by strategy · realised + open</div>' + bars + '</section></div>';
}

async function azHealthRender() {
  const wrap = document.getElementById('d2-health-wrap'); if (!wrap) return;
  if (WS.id !== 'az') { wrap.innerHTML = ''; wrap.style.display = 'none'; return; }
  const [h, vl, n5] = await Promise.all([momJson('az-live/data/health.json'), momJson('az-live/data/value_log.json'), momJson('market-data/n500_regime.json')]);
  if (WS.id !== 'az') return;
  if (!h || !h.strategies) { wrap.innerHTML = ''; wrap.style.display = 'none'; return; }
  const keep = window._ah.mode; window._ah = { mode: keep, h, rows: (vl || {}).rows || [], base: (vl || {}).base || h.base || {}, n5: (n5 || {}).series || [] };
  wrap.style.display = '';
  wrap.innerHTML = '<div class="ah-head"><div class="ah-title">Strategy health · AZ</div><div class="ah-sub">E edge · R risk · P process · card colour = worst of the three · as of ' + ndEsc(ndFmtDate(h.as_of)) + ' close</div></div>'
    + '<div id="ah-hero-slot">' + ahHero() + '</div><div class="ah-grid">' + h.order.map(k => ahCard(h.strategies[k])).join('') + '</div>' + ahBottom(h);
}
