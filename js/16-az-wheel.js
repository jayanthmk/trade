// ── AZ Wheel (user 2026-12-31): the AZ Wheel page now runs the same 50-day-EMA wheel as ND: seven stocks, each bought a fraction of ONE F&O lot per week while 5%+ below its 50-day EMA until a full lot
// is held, then a covered call about 5% out of the money by hand. Reads az-live/data/az_wheel.json (az-live/scripts/refresh_az_wheel.py) and the open call legs in az-live/data/cc_positions.json. Replaces the RSI-below-30 put-spread wheel page (js/05-ic-mc-wheel.js whRender, no longer called). Information only. ──
const azw = { j: null, cc: null, stage: 'all', view: 'wheel', range: '1Y' };
const AZW_RANGES = { '3M': 63, '6M': 126, '1Y': 252 };
async function azwLoad() {   // wheel data + open call legs, without needing the page on screen (the Today panel uses it too)
  if (!azw.j) { const r = await fetch('az-live/data/az_wheel.json?t=' + Date.now()); if (!r.ok) throw new Error('az_wheel.json HTTP ' + r.status); azw.j = await r.json(); }
  try { const c = await fetch('az-live/data/cc_positions.json?t=' + Date.now()); azw.cc = c.ok ? await c.json() : null; } catch (e) { azw.cc = null; }
}
async function azwEnsure() {
  const root = document.getElementById('azw-root'); if (!root) return;
  try { await azwLoad(); azwRender(); }
  catch (e) { root.innerHTML = '<div class="a2-pending"><b>Could not load the AZ wheel data.</b><br>' + ndEsc(e.message) + ' — run python az-live/scripts/refresh_az_wheel.py to generate it.</div>'; }
}
function azwView(v) { azw.view = v; azwRender(); }
function azwRange(r) { azw.range = r; azwRender(); }
function azwRow(sym) { return ((azw.j || {}).wheel || []).find(r => r.symbol === sym); }
function azwStage(s) { azw.stage = s; azwRender(); }
function azwCalls() {   // open short calls per stock from the AZ positions pull (expired legs ignored)
  const out = {}, asof = (azw.j || {}).as_of || ''; ((azw.cc || {}).legs || []).forEach(l => { if (l.type === 'CE' && l.side === 'SHORT' && (!asof || l.expiry >= asof)) (out[l.symbol] = out[l.symbol] || []).push(l); });
  return out;
}
function azwInfo(r, call, J) {
  const otm = (J.rules || {}).call_otm_pct || 5, rs = v => '₹' + Math.round(v || 0).toLocaleString('en-IN');
    const cl = call[r.symbol] || [], pl = r.plan;
    if (pl.status === 'no_lot') return { st: 'nolot', rank: 5, txt: '<span class="icx-dim">Hold only: no F&amp;O lot</span>' };
    { const ea = icxExitAdd(r, cl); if (ea) return ea; }
    if (pl.status === 'full' || (r.lot && cl.length && r.held >= r.lot)) {
      const lots = Math.floor(r.held / r.lot);
      if (cl.length) {
        const c = cl.slice().sort((a, b) => a.strike - b.strike)[0], dd = Math.round((new Date(c.expiry) - new Date(J.as_of)) / 86400000), o = (c.strike / r.close - 1) * 100, br = r.close >= c.strike;
        return { st: br ? 'breach' : 'open', rank: br ? 0 : 2, txt: (br ? '<b style="color:var(--red)">Call breached</b> · ' : '<b style="color:var(--green)">Call open</b> · ') + c.strike + ' CE · ' + ndFmtDate(c.expiry) + ' · ' + dd + 'd · ' + (br ? 'roll out or let it go (your call)' : (o > 0 ? '+' : '') + o.toFixed(1) + '% out of the money') };
      }
      return { st: 'sell', rank: 1, txt: '<b style="color:var(--amber)">Full lot: sell ' + lots + ' call lot' + (lots === 1 ? '' : 's') + '</b> · about ' + otm + '% out of the money = ' + icNum(r.close * (1 + otm / 100), 0) + ' or the next strike above' };
    }
    return { st: 'build', rank: 3, txt: pl.status === 'buy' ? '<b style="color:var(--red)">Buy ' + pl.shares.toLocaleString('en-IN') + ' sh</b> (' + pl.parts + '/' + pl.den + ' of a lot) · ' + rs(pl.rs) + ' · lot ' + Math.round((r.held + pl.shares) / r.lot * 100) + '% after' : '<span class="icx-dim">Wait: not more than 5% below the EMA</span>' };
}
// Today panel (AZ): the wheel's own to-dos, same rows the page shows
function azwToday() {
  const J = azw.j; if (!J) return null; const call = azwCalls(), rows = (J.wheel || []).map(r => Object.assign({ r }, azwInfo(r, call, J)));
  return { exit: rows.filter(x => x.st === 'exit').map(x => x.r), buys: rows.filter(x => icxBuyish(x.r)).map(x => x.r), sell: rows.filter(x => x.st === 'sell').map(x => x.r), breach: rows.filter(x => x.st === 'breach').map(x => x.r) };
}
function azwRender() {
  const root = document.getElementById('azw-root'), J = azw.j; if (!root || !J) return;
  const W = J.wheel || [], otm = (J.rules || {}).call_otm_pct || 5, call = azwCalls(), rs = v => '₹' + Math.round(v || 0).toLocaleString('en-IN');
  const info = r => azwInfo(r, call, J);
  const R = W.map(r => Object.assign({ r }, info(r))), cnt = k => R.filter(x => k === 'all' || x.st === k).length, buys = W.filter(r => icxBuyish(r));
  const stages = [['all', 'All'], ['breach', 'Call breached'], ['exit', 'Exit · sell shares'], ['sell', 'Full lot · sell a call'], ['open', 'Call open'], ['build', 'Building a lot'], ['nolot', 'Hold only']];
  const tabs = '<div class="mf-range mf-tabs" role="tablist" aria-label="Wheel views" style="margin-bottom:12px">' + [['wheel', 'Wheel'], ['charts', 'Charts']].map(t => '<button class="d2-chip d2-chip-btn' + (t[0] === azw.view ? ' mf-on' : '') + '" role="tab" aria-selected="' + (t[0] === azw.view) + '" onclick="azwView(\'' + t[0] + '\')">' + t[1] + '</button>').join('') + '</div>';
  if (azw.view === 'charts') {
    const rng = '<div class="mf-range" role="group" aria-label="Chart range" style="margin-bottom:10px">' + Object.keys(AZW_RANGES).map(k => '<button class="d2-chip d2-chip-btn' + (k === azw.range ? ' mf-on' : '') + '" onclick="azwRange(\'' + k + '\')" aria-pressed="' + (k === azw.range) + '">' + k + '</button>').join('') + '</div>';
    const sorted = W.slice().sort((a, b) => (b.below ? b.depth_pct : -99) - (a.below ? a.depth_pct : -99) || a.symbol.localeCompare(b.symbol));
    root.innerHTML = tabs + rng + '<div class="mf-grid">' + sorted.map(r => '<div class="mf-card"><div class="mf-card-h"><b>' + ndEsc(r.symbol) + '</b><span class="mf-tag ' + (r.below ? 'mf-below' : '') + '">' + (r.enough_history ? (r.below ? 'Below EMA ' + icxPct(-r.depth_pct, 2) : 'Above EMA') : 'No EMA yet') + '</span></div><div class="mf-readout" id="icx-ro-azw-' + ndEsc(r.symbol) + '">' + ndFmtDate(r.latest_date) + ' · close ' + icNum(r.close) + (r.ema == null ? '' : ' · EMA ' + icNum(r.ema)) + '</div>' + icxChart(r.series, AZW_RANGES[azw.range], 'azw-' + r.symbol, false) + '</div>').join('') + '</div>'
      + '<div class="d2-edge-foot" style="border:0">Close (dark line) and 50-day EMA (blue); red shading = the stretch below the EMA. Charts are ordered deepest dip first.</div>';
    return;
  }
  let h = tabs + '<section class="d2-panel" style="margin-bottom:13px"><div class="d2-panel-head"><div><div class="d2-title">This week\'s wheel buys and adds</div><div class="d2-hint">' + (buys.length
    ? 'A fraction of one lot per stock, by how far it sits below its ' + J.ema_days + '-day EMA, until a full lot is held. ' + rs(J.wheel_buy_total_rs) + ' in total.' : 'No wheel stock is more than 5% below its ' + J.ema_days + '-day EMA, so nothing to buy this week.') + '</div></div></div>';
  if (buys.length) h += '<div style="overflow-x:auto"><table class="a2-t"><thead><tr><th class="txt">Stock</th><th>Depth</th><th>Fraction</th><th>Buy (shares)</th><th>Value</th><th>Lot after</th></tr></thead><tbody>'
    + buys.slice().sort((a, b) => b.depth_pct - a.depth_pct).map(r => '<tr><td class="txt"><b class="azw-hv" data-s="' + ndEsc(r.symbol) + '">' + ndEsc(r.symbol) + '</b></td><td>' + icxDepthTxt(r) + '</td><td>' + icxFrac(r) + '</td><td>' + r.plan.shares.toLocaleString('en-IN')
    + '</td><td>' + rs(r.plan.rs) + '</td><td>' + Math.round((r.held + r.plan.shares) / r.lot * 100) + '%</td></tr>').join('') + '</tbody></table></div>';
  h += '</section>' + (() => { const ex = W.filter(r => r.plan.status === 'exit'); return ex.length ? '<div class="d2-edge-foot" style="border:0;color:var(--red)"><b>Exit (sell shares):</b> ' + ex.map(r => ndEsc(r.symbol) + ' ×' + r.plan.shares.toLocaleString('en-IN') + ' (' + icxPlTxt(r.plan) + ')').join(' · ') + '</div>' : ''; })() + '<div class="mf-range icx-stages" role="group" aria-label="Wheel stage">' + stages.map(s => '<button class="d2-chip d2-chip-btn' + (s[0] === azw.stage ? ' mf-on' : '') + '" onclick="azwStage(\'' + s[0] + '\')" aria-pressed="' + (s[0] === azw.stage) + '">' + s[1] + ' <b>' + cnt(s[0]) + '</b></button>').join('') + '</div>';
  const list = R.filter(x => azw.stage === 'all' || x.st === azw.stage).sort((a, b) => a.rank - b.rank || (b.r.lot ? b.r.held / b.r.lot : 0) - (a.r.lot ? a.r.held / a.r.lot : 0) || a.r.symbol.localeCompare(b.r.symbol));
  h += '<div class="icx-list"><div class="icx-lh"><span>Stock</span><span>Shares toward one lot</span><span>Dip below the ' + J.ema_days + '-day EMA</span><span>P/L ₹</span><span>P/L %</span><span>What to do</span></div>'
    + list.map(x => { const r = x.r; return '<div class="icx-row icx-' + x.st + '"><div class="icx-s"><b class="azw-hv" data-s="' + ndEsc(r.symbol) + '">' + ndEsc(r.symbol) + '</b><span>' + icNum(r.close) + '' + '</span></div>' + icxMeter(r.held, r.lot) + icxGauge(r.depth_pct, r.below, r.enough_history) + icxPlCells(r) + '<div class="icx-do">' + x.txt + '</div></div>'; }).join('')
    + (list.length ? '' : '<div class="icx-row"><span class="icx-dim">No stock in this stage.</span></div>') + '</div>';
  h += '<div class="d2-edge-foot" style="border:0">Shares held and lots come from the latest AZ holdings pull; open call legs from the AZ positions pull. Last completed close ' + ndFmtDate(J.as_of) + '. Information only: no order is placed. Weekly rules: more than 5% below the EMA buys 1/10 of a lot; at or above it adds about ₹5,000 (rounded up to whole shares); below the EMA with the shares in profit flags Exit (sell the shares, close any open call first). P/L is against your average cost.</div>';
  root.innerHTML = h;
}

// hover a stock name in the Wheel list: close + 50-day EMA chart beside it; hover a Charts-view chart: readout of that day
(function azwHoverInit() {
  let pop = null, shown = null;
  const el = () => pop || (pop = Object.assign(document.body.appendChild(document.createElement('div')), { className: 'cc-hapop' }));
  const hide = () => { shown = null; if (pop) pop.style.display = 'none'; };
  const at = e => { const t = e.target && e.target.closest ? e.target.closest('.azw-hv') : null; return t && t.closest('#azw-root') ? t : null; };
  document.addEventListener('mouseover', e => {
    const t = at(e); if (!t || !azw.j) return; const sym = t.dataset.s, r = azwRow(sym); if (!r || shown === sym) return;
    const p = el(); shown = sym;
    p.innerHTML = '<div class="hd"><b>' + ndEsc(sym) + '</b><span>' + ndFmtDate(r.latest_date) + ' · close ' + icNum(r.close) + (r.ema == null ? '' : ' · EMA ' + icNum(r.ema) + ' · ' + icxPct(-r.depth_pct, 2)) + '</span></div>' + icxChart(r.series, AZW_RANGES['6M'], '__azwpop', true);
    p.style.display = 'block';
    const b = t.getBoundingClientRect(), pw = p.offsetWidth, ph = p.offsetHeight;
    p.style.left = Math.max(8, Math.min(window.innerWidth - pw - 8, b.right + 14)) + 'px'; p.style.top = Math.max(8, Math.min(window.innerHeight - ph - 8, b.top - ph / 2)) + 'px';
  });
  document.addEventListener('mouseout', e => { if (at(e)) hide(); });
  document.addEventListener('scroll', hide, true);
  const chart = e => { const s = e.target && e.target.closest ? e.target.closest('svg.icx-chart') : null; return s && /^azw-/.test(s.dataset.id || '') ? s : null; };
  document.addEventListener('mousemove', e => {
    const s = chart(e); if (!s || !azw.j) return; const r = azwRow(s.dataset.id.slice(4)); if (!r) return;
    const S = r.series, o = +s.dataset.o, n = S.d.length - o, box = s.getBoundingClientRect(), W = 560, ml = 6, mr = 50, H = 230, mt = 10, mb = 22;
    const px = (e.clientX - box.left) / box.width * W, i = Math.max(0, Math.min(n - 1, Math.round((px - ml) / (W - ml - mr) * (n - 1)))), k = o + i, hov = s.querySelector('.icx-hov'); if (!hov) return;
    const vals = S.c.slice(o).concat(S.e.slice(o).filter(v => v != null)), lo0 = Math.min(...vals), hi0 = Math.max(...vals), pad = (hi0 - lo0) * 0.06 || 1, lo = lo0 - pad, hi = hi0 + pad;
    const xx = ml + (W - ml - mr) * (n <= 1 ? 0 : i / (n - 1)), yy = mt + (H - mt - mb) * (1 - (S.c[k] - lo) / (hi - lo));
    hov.style.display = ''; const ln = hov.querySelector('line'); ln.setAttribute('x1', xx); ln.setAttribute('x2', xx); const c = hov.querySelector('circle'); c.setAttribute('cx', xx); c.setAttribute('cy', yy);
    const ro = document.getElementById('icx-ro-' + s.dataset.id), em = S.e[k];
    if (ro) ro.textContent = ndFmtDate(S.d[k]) + ' · close ' + icNum(S.c[k]) + (em == null ? '' : ' · EMA ' + icNum(em) + ' · ' + icxPct((S.c[k] / em - 1) * 100, 2));
  });
  document.addEventListener('mouseout', e => { const s = chart(e); if (!s || !azw.j) return; const hov = s.querySelector('.icx-hov'); if (hov) hov.style.display = 'none'; const r = azwRow(s.dataset.id.slice(4)), ro = document.getElementById('icx-ro-' + s.dataset.id); if (r && ro) ro.textContent = ndFmtDate(r.latest_date) + ' · close ' + icNum(r.close) + (r.ema == null ? '' : ' · EMA ' + icNum(r.ema)); });
})();

// the Wheel page of the AZ workspace (wsGate calls whEnsure on opening it; the Refresh button calls azwRefresh)
function azwRefresh() { azw.j = null; azwEnsure(); }
function azwPage() {
  const root = document.getElementById('wh-root'); if (!root) return;
  if (!document.getElementById('azw-root')) root.innerHTML = '<div id="azw-root"><div class="a2-pending">Loading wheel data…</div></div>';
  azwEnsure().then(() => { const a = document.getElementById('wh-asof'); if (a && azw.j) a.textContent = wsCloseLabel(azw.j.as_of) + ' · ' + wsAgo(azw.j.generated_at); });
}
