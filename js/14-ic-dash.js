// ── IC Dashboard (user 2026-12-30): ETFs (NIFTYIETF, GOLDBEES) bought below their 50-day EMA like MF; every other dividend stock runs the wheel (weekly fraction of one lot by depth below the
// 50-day EMA until a full lot, then a covered call about 5% out of the money). Reads ic-live/data/ic_ema.json (ic-live/scripts/refresh_ic_ema.py), the holdings paste and the covered-call file. Information only. ──
const icx = { j: null, cc: null, tab: 'etf', range: '1Y', stage: 'all' };
const ICX_RANGES = { '3M': 63, '6M': 126, '1Y': 252, '2Y': 520 };
const icxRs = v => '₹' + Math.round(v || 0).toLocaleString('en-IN');
const icxPct = (v, d = 1) => v == null ? '–' : (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(d) + '%';
async function icxEnsure(force) {
  const root = document.getElementById('ic-root'); if (!root) return;
  try {
    if (!icx.j || force) {
      const r = await fetch('ic-live/data/ic_ema.json?t=' + Date.now()); if (!r.ok) throw new Error('ic_ema.json HTTP ' + r.status);
      icx.j = await r.json();
      try { const c = await fetch('ic-live/covered_call_signals.json?t=' + Date.now()); icx.cc = c.ok ? await c.json() : null; } catch (e) { icx.cc = null; }
    }
    icxRender();
  } catch (e) { root.innerHTML = '<div class="a2-pending"><b>Could not load the IC EMA data.</b><br>' + ndEsc(e.message) + ' — run python ic-live/scripts/refresh_ic_ema.py to generate it.</div>'; }
}
function icxTab(t) { icx.tab = t; icxRender(); }
function icxRange(r) { icx.range = r; icxRender(); }
function icxStage(s) { icx.stage = s; icxRender(); }
// open short calls per stock from the pasted IC positions; a leg whose expiry has passed is ignored (the paste is old)
function icxCalls(asof) {
  const out = {}, stale = { n: 0 }; if (!icx.cc) return { out, stale: null };
  (icx.cc.stocks || []).forEach(s => (s.legs || []).forEach(l => {
    if (l.type !== 'CE' || l.side !== 'SHORT') return;
    if (l.expiry < asof) { stale.n++; return; }
    (out[s.symbol] = out[s.symbol] || []).push(l);
  }));
  return { out, stale: stale.n ? stale.n : 0, pasted: (icx.cc.positions || {}).fetched_at };
}
function icxChart(S, n, id, dim) {
  const N = Math.min(S.d.length, n), o = S.d.length - N, d = S.d.slice(o), nv = S.c.slice(o), em = S.e.slice(o);
  const W = dim ? 440 : 560, H = dim ? 170 : 230, ml = 6, mr = 50, mt = 10, mb = 22, m = d.length;
  const vals = nv.concat(em.filter(v => v != null)), lo0 = Math.min(...vals), hi0 = Math.max(...vals), pad = (hi0 - lo0) * 0.06 || 1, lo = lo0 - pad, hi = hi0 + pad;
  const x = i => ml + (W - ml - mr) * (m <= 1 ? 0 : i / (m - 1)), y = v => mt + (H - mt - mb) * (1 - (v - lo) / (hi - lo));
  let g = '';
  for (let k = 0; k <= 4; k++) { const v = lo + (hi - lo) * k / 4, yy = y(v); g += '<line x1="' + ml + '" x2="' + (W - mr) + '" y1="' + yy.toFixed(1) + '" y2="' + yy.toFixed(1) + '" stroke="var(--border)" stroke-width="0.5"/><text x="' + (W - mr + 4) + '" y="' + (yy + 3).toFixed(1) + '" font-size="10" fill="var(--text-muted)">' + v.toLocaleString('en-IN', { maximumFractionDigits: v < 100 ? 2 : 0 }) + '</text>'; }
  let pm = null, lx = -99; for (let i = 0; i < m; i++) { const mo = d[i].slice(0, 7); if (mo !== pm) { if (pm !== null && x(i) - lx >= 46) { lx = x(i); g += '<text x="' + x(i).toFixed(1) + '" y="' + (H - 6) + '" font-size="10" fill="var(--text-muted)" text-anchor="middle">' + new Date(d[i] + 'T00:00:00').toLocaleDateString('en-GB', { month: 'short' }) + '</text>'; } pm = mo; } }
  let sh = '';
  for (let i = 0; i + 1 < m; i++) {   // shade where the close is below its EMA
    if (em[i] == null || em[i + 1] == null) continue;
    const d0 = nv[i] - em[i], d1 = nv[i + 1] - em[i + 1], x0 = x(i), x1 = x(i + 1);
    if (d0 <= 0 && d1 <= 0) sh += '<polygon points="' + [x0, y(nv[i]), x1, y(nv[i + 1]), x1, y(em[i + 1]), x0, y(em[i])].map(v => v.toFixed(1)).join(',') + '"/>';
    else if (d0 < 0 !== d1 < 0) { const t = d0 / (d0 - d1), xc = x0 + (x1 - x0) * t, yc = y(nv[i] + (nv[i + 1] - nv[i]) * t);
      sh += d0 < 0 ? '<polygon points="' + [x0, y(nv[i]), xc, yc, x0, y(em[i])].map(v => v.toFixed(1)).join(',') + '"/>' : '<polygon points="' + [xc, yc, x1, y(nv[i + 1]), x1, y(em[i + 1])].map(v => v.toFixed(1)).join(',') + '"/>'; }
  }
  g += '<g fill="var(--red)" fill-opacity="0.18">' + sh + '</g>';
  const pe = em.map((v, i) => v == null ? null : x(i).toFixed(1) + ',' + y(v).toFixed(1)).filter(Boolean).join(' ');
  if (pe) g += '<polyline points="' + pe + '" fill="none" stroke="var(--accent)" stroke-width="1.6"/>';
  g += '<polyline points="' + nv.map((v, i) => x(i).toFixed(1) + ',' + y(v).toFixed(1)).join(' ') + '" fill="none" stroke="var(--text-primary)" stroke-width="1.4"/>';
  g += '<g class="icx-hov" style="display:none"><line y1="' + mt + '" y2="' + (H - mb) + '" stroke="var(--text-muted)" stroke-width="0.8" stroke-dasharray="3 3"/><circle r="3.5" fill="var(--text-primary)"/></g>';
  return '<svg class="icx-chart" data-id="' + id + '" data-o="' + o + '" data-dim="' + (dim ? 1 : 0) + '" viewBox="0 0 ' + W + ' ' + H + '" width="100%" role="img" aria-label="' + ndEsc(id) + ' close and 50-day EMA" xmlns="http://www.w3.org/2000/svg">' + g + '<rect x="' + ml + '" y="' + mt + '" width="' + (W - ml - mr) + '" height="' + (H - mt - mb) + '" fill="transparent"/></svg>';
}
function icxRow(sym) { const J = icx.j; return (J.etfs || []).concat(J.wheel || []).find(r => r.symbol === sym); }
// lot meter: filled share of one lot, a tick at 100%; amber fill under a lot, green at a full lot
function icxMeter(held, lot) {
  if (!lot) return '<span class="icx-dim">no lot (no options)</span>';
  const p = held / lot * 100, w = Math.min(100, p);
  return '<div class="icx-meter" title="' + held.toLocaleString('en-IN') + ' of ' + lot.toLocaleString('en-IN') + ' shares"><div class="icx-bar"><i style="width:' + w.toFixed(1) + '%" class="' + (p >= 100 ? 'icx-full' : '') + '"></i></div><span><b>' + Math.round(p) + '%</b> of a lot <em>' + held.toLocaleString('en-IN') + ' / ' + lot.toLocaleString('en-IN') + '</em></span></div>';
}
// dip gauge: 0 to 20% below the 50-day EMA, ticks at the 5 / 10 / 15 / 20% bands, marker at today's depth
function icxGauge(depth, below, ok) {
  if (!ok) return '<span class="icx-dim">needs 50 sessions</span>';
  const p = below ? Math.min(100, Math.max(0, depth / 20 * 100)) : 0;
  return '<div class="icx-gauge" title="Depth below the 50-day EMA; bands at 5, 10, 15 and 20%"><div class="icx-gbar"><i class="icx-t" style="left:25%"></i><i class="icx-t" style="left:50%"></i><i class="icx-t" style="left:75%"></i>' + (below ? '<i class="icx-mk" style="left:' + p.toFixed(1) + '%"></i><i class="icx-gf" style="width:' + p.toFixed(1) + '%"></i>' : '') + '</div><span' + (below ? ' style="color:var(--red);font-weight:700"' : '') + '>' + (below ? depth.toFixed(1) + '% below EMA' : Math.abs(depth).toFixed(1) + '% above EMA') + '</span></div>';
}
function icxRender() {
  const root = document.getElementById('ic-root'), J = icx.j; if (!root || !J) return;
  const asof = document.getElementById('ic-asof'); if (asof) { asof.style.display = ''; asof.textContent = 'Close of ' + ndFmtDate(J.as_of) + ' · ' + wsAgo(J.generated_at); }
  const E = J.etfs || [], W = J.wheel || [], n = J.ema_days || 50, call = icxCalls(J.as_of), eb = E.filter(r => r.below);
  const buys = W.filter(r => icxBuyish(r)), full = W.filter(r => r.plan.status === 'full'), build = W.filter(r => r.plan.status === 'wait' || icxBuyish(r)), nolot = W.filter(r => r.plan.status === 'no_lot');
  const kpi = (l, v, sub, cls) => '<div class="d2-kpi"><div class="d2-label">' + l + '</div><div class="d2-value"' + (cls ? ' style="color:var(--' + cls + ')"' : '') + '>' + v + '</div>' + (sub ? '<div class="d2-note">' + sub + '</div>' : '') + '</div>';
  let h = '<div class="d2-kpis d2-kpis4">' + kpi('ETFs below ' + n + '-day EMA', eb.length + ' of ' + E.length, eb.length ? eb.map(r => ndEsc(r.symbol)).join(', ') : 'nothing to buy', eb.length ? 'red' : 'green')
    + kpi('ETF weekend buy', icxRs(J.etf_buy_total_rs), eb.length ? 'MF tiers by depth' : 'nothing to buy', eb.length ? 'red' : '')
    + kpi('Wheel buys this week', buys.length, buys.length ? icxRs(J.wheel_buy_total_rs) + ' across ' + buys.length + ' stock' + (buys.length === 1 ? '' : 's') : 'no stock is 5% below its EMA', buys.length ? 'red' : '')
    + kpi('Wheel stocks', W.length, build.length + ' building · ' + full.length + ' at a full lot · ' + nolot.length + ' hold only') + '</div>';
  h += '<div class="mf-range mf-tabs" role="tablist" aria-label="IC views">' + [['etf', 'ETFs'], ['wheel', 'Wheel'], ['div', 'Dividends']].map(t => '<button class="d2-chip d2-chip-btn' + (t[0] === icx.tab ? ' mf-on' : '') + '" role="tab" aria-selected="' + (t[0] === icx.tab) + '" onclick="icxTab(\'' + t[0] + '\')">' + t[1] + '</button>').join('') + '</div>';
  if (icx.tab === 'etf') h += icxEtfTab(J, E, eb, n);
  else if (icx.tab === 'wheel') h += icxWheelTab(J, W, buys, full, nolot, call);
  else h += window._icDivHtml || '<div class="a2-pending">Dividend data not loaded.</div>';
  root.innerHTML = h;
  if (typeof icToday === 'function') icToday();   // the Today panel reads these numbers
  if (icx.tab === 'div' && typeof CC_T !== 'undefined' && CC_T.ic_hold) ccTblApply('ic_hold');
}
function icxEtfTab(J, E, eb, n) {
  const chip = r => '<div class="mf-chip"><b class="icx-hv" data-s="' + ndEsc(r.symbol) + '">' + ndEsc(r.symbol) + '</b><span>Close ' + icNum(r.close) + ' · EMA ' + icNum(r.ema) + '</span><span style="color:var(--red);font-weight:700">' + icxPct(-r.depth_pct, 2) + ' · below ' + r.days_below + ' day' + (r.days_below === 1 ? '' : 's') + '</span><span class="mf-buy">Buy ' + icxRs(r.buy_rs) + '</span></div>';
  let h = '<section class="d2-panel" style="margin-bottom:13px"><div class="d2-panel-head"><div><div class="d2-title">Buy this weekend</div><div class="d2-hint">' + (eb.length ? eb.length + ' ETF' + (eb.length === 1 ? '' : 's') + ' below the ' + n + '-day EMA, ' + icxRs(J.etf_buy_total_rs) + ' in total. Buy in your own app.' : 'No ETF is below its ' + n + '-day EMA.') + '</div></div></div><div class="mf-chips">' + (eb.length ? eb.map(chip).join('') : '<span class="d2-none">None</span>') + '</div></section>';
  const short = E.filter(r => !r.enough_history);
  if (short.length) h += '<div class="a2-pending" style="margin-bottom:13px"><b>Under ' + n + ' sessions of price history:</b> ' + short.map(r => ndEsc(r.symbol) + ' (' + r.sessions + ' sessions, EMA from the ' + (n - r.sessions) + ' after today)').join(', ') + '. The price feed holds only this much; no EMA and no alert until then.</div>';
  const rows = E.map(r => '<tr><td class="txt"><b class="icx-hv stk" data-s="' + ndEsc(r.symbol) + '">' + ndEsc(r.symbol) + '</b>' + (r.signal_source ? ' <span class="icx-dim">signal on ' + ndEsc(r.signal_source) + '</span>' : '') + '</td><td>' + icNum(r.close) + '</td><td>' + (r.ema == null ? '–' : icNum(r.ema)) + '</td><td' + (r.below ? ' style="color:var(--red);font-weight:700"' : '') + '>' + (r.depth_pct == null ? '–' : icxPct(-r.depth_pct, 2)) + '</td><td>' + (r.below ? r.days_below : '–') + '</td><td>' + (r.buy_rs ? '<b>' + icxRs(r.buy_rs) + '</b>' : '–') + '</td><td class="txt">' + (!r.enough_history ? 'No EMA yet' : r.below ? '<span style="color:var(--red);font-weight:700">Below EMA</span>' : 'Above EMA') + '</td><td class="txt">' + ndFmtDate(r.latest_date) + (r.stale ? ' <span class="neg">stale</span>' : '') + '</td></tr>').join('');
  h += '<div style="overflow-x:auto;margin-bottom:13px"><table class="a2-t"><thead><tr><th class="txt">ETF</th><th>Close</th><th>' + n + '-day EMA</th><th>Close vs EMA</th><th>Days below</th><th>Buy</th><th class="txt">Signal</th><th class="txt">Last close</th></tr></thead><tbody>' + rows + '</tbody></table></div>';
  h += '<div class="mf-range" role="group" aria-label="Chart range">' + Object.keys(ICX_RANGES).map(r => '<button class="d2-chip d2-chip-btn' + (r === icx.range ? ' mf-on' : '') + '" onclick="icxRange(\'' + r + '\')" aria-pressed="' + (r === icx.range) + '">' + r + '</button>').join('') + '<span class="mf-key"><i style="background:var(--text-primary)"></i>Close<i style="background:var(--accent)"></i>' + n + '-day EMA<i style="background:var(--red);opacity:.4"></i>below the EMA</span></div>';
  h += '<div class="mf-grid">' + E.map(r => '<div class="mf-card"><div class="mf-card-h"><b>' + ndEsc(r.symbol) + (r.signal_source ? ' <span class="icx-dim">· ' + ndEsc(r.signal_source) + ' chart</span>' : '') + '</b><span class="mf-tag ' + (r.below ? 'mf-below' : '') + '">' + (r.enough_history ? (r.below ? 'Below EMA ' + icxPct(-r.depth_pct, 2) : 'Above EMA') : 'No EMA yet') + '</span></div><div class="mf-readout" id="icx-ro-' + ndEsc(r.symbol) + '">' + ndFmtDate(r.latest_date) + ' · close ' + icNum(r.close) + (r.ema == null ? '' : ' · EMA ' + icNum(r.ema)) + '</div>' + icxChart(r.series, ICX_RANGES[icx.range], r.symbol, false) + '</div>').join('') + '</div>';
  h += '<div style="margin-top:10px;font-size:12.5px;opacity:.8">Both ETFs use the MF buy tiers by depth below the ' + n + '-day EMA: up to 3.0% ₹5,000 · over 3.0 to 5.0% ₹10,000 · over 5.0 to 10.0% ₹15,000 · over 10.0% ₹20,000, every weekend the ETF stays flagged. Daily closes from the price feed; NIFTYIETF is judged on the Nifty 50 (same signal, longer history), the buy is the ETF. Information only: no order.</div>';
  return h;
}
// Wheel exit and weekly add (user 2026-12-31): below the 50-day EMA and the shares in profit = Exit (sell the shares); at or above the EMA = add about Rs 5,000 a week (rounded up to whole shares).
// Shared by the IC, ND and AZ wheel pages and their Today chips (one global scope); plan fields come from each workspace's own wheel_plan (pl_abs, pl_pct, status exit / add).
const icxBuyish = r => r.plan.status === 'buy' || r.plan.status === 'add';
const icxPlTxt = p => (p.pl_abs >= 0 ? '+' : '−') + '₹' + Math.abs(Math.round(p.pl_abs)).toLocaleString('en-IN') + ' · ' + (p.pl_pct >= 0 ? '+' : '−') + Math.abs(p.pl_pct).toFixed(1) + '%';
function icxPlCells(r) {
  // the two cells sit in one wrapper (display:contents on desktop, so the grid is unchanged); in the stacked phone card each carries its label (data-l), user 2026-12-31 UI review
  const p = r.plan || {}; if (p.pl_abs == null) return '<span class="icx-plw"><span class="icx-dim" data-l="P/L ₹">—</span><span class="icx-dim" data-l="P/L %">—</span></span>';
  const c = p.pl_abs >= 0 ? 'var(--green)' : 'var(--red)';
  return '<span class="icx-plw"><span data-l="P/L ₹" style="color:' + c + ';font-weight:600">' + (p.pl_abs >= 0 ? '+' : '−') + '₹' + Math.abs(Math.round(p.pl_abs)).toLocaleString('en-IN') + '</span><span data-l="P/L %" style="color:' + c + ';font-weight:600">' + (p.pl_pct >= 0 ? '+' : '−') + Math.abs(p.pl_pct).toFixed(1) + '%</span></span>';
}
const icxFrac = r => r.plan.status === 'add' ? 'about ₹5,000 add' : r.plan.buy_rs ? 'about ₹' + r.plan.buy_rs.toLocaleString('en-IN') + ' a week' : r.plan.parts + '/' + r.plan.den + ' of a lot';
const icxDepthTxt = r => r.depth_pct >= 0 ? r.depth_pct.toFixed(1) + '% below' : Math.abs(r.depth_pct).toFixed(1) + '% above';
const icxBuyTip = r => r.plan.status === 'add' ? 'Weekly add: about ₹5,000 of shares (rounded up), close above the 50-day EMA' : 'Wheel buy: ' + (r.plan.buy_rs ? 'about ₹' + r.plan.buy_rs.toLocaleString('en-IN') + ' of shares' : r.plan.parts + '/' + r.plan.den + ' of a lot') + ', ' + r.depth_pct.toFixed(1) + '% below its 50-day EMA';
function icxExitAdd(r, cl) {
  const p = r.plan;
  if (p.status === 'exit') return { st: 'exit', rank: 0.5, txt: '<b style="color:var(--red)">Exit: sell ' + p.shares.toLocaleString('en-IN') + ' sh</b> · below the EMA and in profit (' + icxPlTxt(p) + ') · ' + icxRs(p.rs) + (cl.length ? ' · <b>buy back the open call first</b>' : '') };
  if (p.status === 'add') return { st: 'build', rank: 3, txt: '<b style="color:var(--amber)">Add ' + p.shares.toLocaleString('en-IN') + ' sh</b> · about ₹5,000 a week above the EMA · ' + icxRs(p.rs) + ' · lot ' + Math.round((r.held + p.shares) / r.lot * 100) + '% after' };
  return null;
}
function icxInfo(r, call, J) {   // stage and call text (also read by the Today panel, js/10-today.js)
  const otm = (J.rules || {}).call_otm_pct || 5, asofD = J.as_of;
    const cl = call.out[r.symbol] || [], pl = r.plan;
    if (pl.status === 'no_lot') return { st: 'nolot', rank: 5, txt: '<span class="icx-dim">Hold only: no F&amp;O lot, so no wheel</span>' };
    { const ea = icxExitAdd(r, cl); if (ea) return ea; }
    if (pl.status === 'full') {
      const lots = Math.floor(r.held / r.lot);
      if (cl.length) {
        const c = cl.slice().sort((a, b) => a.strike - b.strike)[0], d = Math.round((new Date(c.expiry) - new Date(asofD)) / 86400000), o = (c.strike / r.close - 1) * 100, br = r.close >= c.strike;
        return { st: br ? 'breach' : 'open', rank: br ? 0 : 2, txt: (br ? '<b style="color:var(--red)">Call breached</b> · ' : '<b style="color:var(--green)">Call open</b> · ') + c.strike + ' CE · ' + ndFmtDate(c.expiry) + ' · ' + d + 'd · ' + (br ? 'spot is ' + icxPct(-o, 1).replace('−', '') + ' past the strike: roll out or let it go (your call)' : icxPct(o, 1) + ' out of the money') };
      }
      return { st: 'sell', rank: 1, txt: '<b style="color:var(--amber)">Full lot: sell ' + lots + ' call lot' + (lots === 1 ? '' : 's') + '</b> · about ' + otm + '% out of the money = ' + icNum(r.close * (1 + otm / 100), 0) + ' or the next strike above' };
    }
    return { st: 'build', rank: 3, txt: pl.status === 'buy' ? '<b style="color:var(--red)">Buy ' + pl.shares.toLocaleString('en-IN') + ' sh</b> (' + (pl.buy_rs ? 'about ₹' + pl.buy_rs.toLocaleString('en-IN') + ' a week' : pl.parts + '/' + pl.den + ' of a lot') + ') · ' + icxRs(pl.rs) + ' · lot ' + Math.round((r.held + pl.shares) / r.lot * 100) + '% after' : '<span class="icx-dim">Wait: not more than 5% below the EMA</span>' };
}
function icxWheelTab(J, W, buys, full, nolot, call) {
  const bands = (J.rules || {}).wheel_bands || [], otm = (J.rules || {}).call_otm_pct || 5, asofD = J.as_of;
  const info = r => icxInfo(r, call, J);
  const R = W.map(r => Object.assign({ r }, info(r))), cnt = k => R.filter(x => k === 'all' ? true : x.st === k).length;
  const stages = [['all', 'All', cnt('all')], ['breach', 'Call breached', cnt('breach')], ['exit', 'Exit · sell shares', cnt('exit')], ['sell', 'Full lot · sell a call', cnt('sell')], ['open', 'Call open', cnt('open')], ['build', 'Building a lot', cnt('build')], ['nolot', 'Hold only', cnt('nolot')]];
  let h = '<section class="d2-panel" style="margin-bottom:13px"><div class="d2-panel-head"><div><div class="d2-title">This week\'s wheel buys and adds</div><div class="d2-hint">' + (buys.length ? 'A fraction of one lot per stock, by how far it sits below its ' + J.ema_days + '-day EMA, until a full lot is held. ' + icxRs(J.wheel_buy_total_rs) + ' in total.' : 'No wheel stock is more than 5% below its ' + J.ema_days + '-day EMA, so nothing to buy this week.') + '</div></div></div>';
  if (buys.length) h += '<div style="overflow-x:auto"><table class="a2-t"><thead><tr><th class="txt">Stock</th><th>Depth</th><th>Fraction</th><th>Buy (shares)</th><th>Value</th><th>Lot after</th></tr></thead><tbody>' + buys.slice().sort((a, b) => b.depth_pct - a.depth_pct).map(r => '<tr><td class="txt"><b class="icx-hv stk" data-s="' + ndEsc(r.symbol) + '">' + ndEsc(r.symbol) + '</b></td><td style="color:var(--red);font-weight:700">' + icxDepthTxt(r) + '</td><td>' + icxFrac(r) + '</td><td><b>' + r.plan.shares.toLocaleString('en-IN') + '</b></td><td>' + icxRs(r.plan.rs) + '</td><td>' + Math.round((r.held + r.plan.shares) / r.lot * 100) + '%</td></tr>').join('') + '</tbody></table></div>';
  h += '</section>';
  { const ex = W.filter(r => r.plan.status === 'exit'); if (ex.length) h += '<div class="d2-edge-foot" style="border:0;color:var(--red)"><b>Exit (sell shares):</b> ' + ex.map(r => ndEsc(r.symbol) + ' ×' + r.plan.shares.toLocaleString('en-IN') + ' (' + icxPlTxt(r.plan) + ')').join(' · ') + '</div>'; }
  h += '<div class="mf-range icx-stages" role="group" aria-label="Wheel stage">' + stages.map(s => '<button class="d2-chip d2-chip-btn' + (s[0] === icx.stage ? ' mf-on' : '') + '" onclick="icxStage(\'' + s[0] + '\')" aria-pressed="' + (s[0] === icx.stage) + '">' + s[1] + ' <b>' + s[2] + '</b></button>').join('') + '</div>';
  const list = R.filter(x => icx.stage === 'all' || x.st === icx.stage).sort((a, b) => a.rank - b.rank || (b.r.lot ? b.r.held / b.r.lot : 0) - (a.r.lot ? a.r.held / a.r.lot : 0) || a.r.symbol.localeCompare(b.r.symbol));
  h += '<div class="icx-list"><div class="icx-lh"><span>Stock</span><span>Shares toward one lot</span><span>Dip below the ' + J.ema_days + '-day EMA</span><span>P/L ₹</span><span>P/L %</span><span>What to do</span></div>'
    + list.map(x => { const r = x.r; return '<div class="icx-row icx-' + x.st + '"><div class="icx-s"><b class="icx-hv stk" data-s="' + ndEsc(r.symbol) + '">' + ndEsc(r.symbol) + '</b><span>' + icNum(r.close) + (r.avg_cost ? ' · avg ' + icNum(r.avg_cost, 0) : '') + '</span></div>' + icxMeter(r.held, r.lot) + icxGauge(r.depth_pct, r.below, r.enough_history) + icxPlCells(r) + '<div class="icx-do">' + x.txt + '</div></div>'; }).join('') + (list.length ? '' : '<div class="d2-none" style="padding:10px">None in this stage.</div>') + '</div>';
  const asofH = J.holdings_as_of ? ndFmtDate(J.holdings_as_of) : 'never', ccAt = call.pasted ? ndFmtDate(String(call.pasted).slice(0, 10)) : 'never';
  const age = J.holdings_as_of ? Math.round((new Date(J.as_of) - new Date(J.holdings_as_of)) / 86400000) : null;
  h += '<div class="d2-edge-foot" style="border:0">Shares held come from your IC holdings paste of ' + asofH + (age > 14 ? ' (<b class="neg">' + age + ' days old: paste again so the lot progress is right</b>)' : '') + '; option legs from the positions paste of ' + ccAt + (call.stale ? ' (' + call.stale + ' short call leg' + (call.stale === 1 ? '' : 's') + ' already expired and ignored)' : '') + '. Weekly buy = ' + ((J.rules || {}).wheel_buy_rs ? 'about ₹' + J.rules.wheel_buy_rs.toLocaleString('en-IN') + ' of shares (rounded up to whole shares) a week for any wheel stock more than ' + (bands.length ? bands[0].from_pct : 5) + '% below the 50-day EMA' : (bands.length ? bands[0].parts + '/' + (J.rules || {}).wheel_denominator + ' of one lot a week while more than ' + bands[0].from_pct + '% below the EMA, whole shares rounded down' : '')) + ', never past one full lot. At a full lot sell a call about ' + otm + '% out of the money; a call that is breached is rolled out only if you choose to. IC is a dividend strategy: no Exit and no weekly add here (calls and puts are sold by hand); P/L is against your average cost. Hover a stock for its chart. Information only: no order.</div>';
  return h;
}
// hover a stock or ETF name: close + 50-day EMA chart beside it
(function icxPopInit() {
  let pop = null, shown = null;
  const el = () => pop || (pop = Object.assign(document.body.appendChild(document.createElement('div')), { className: 'cc-hapop' }));
  const hide = () => { shown = null; if (pop) pop.style.display = 'none'; };
  const at = e => { const t = e.target && e.target.closest ? e.target.closest('.icx-hv') : null; return t && t.closest('#ic-root, #ic-today') ? t : null; };   // also the chips of the Today panel (user 2026-12-31)
  document.addEventListener('mouseover', e => {
    const t = at(e); if (!t || !icx.j) return; const sym = t.dataset.s, r = icxRow(sym); if (!r || shown === sym) return;
    const p = el(); shown = sym;
    p.innerHTML = '<div class="hd"><b>' + ndEsc(sym) + '</b><span>' + ndFmtDate(r.latest_date) + ' · close ' + icNum(r.close) + (r.ema == null ? '' : ' · EMA ' + icNum(r.ema) + ' · ' + icxPct(-r.depth_pct, 2)) + '</span></div>' + icxChart(r.series, ICX_RANGES[(r.lot !== undefined) ? '6M' : icx.range], '__pop', true);
    p.style.display = 'block';
    const b = t.getBoundingClientRect(), pw = p.offsetWidth, ph = p.offsetHeight;
    p.style.left = Math.max(8, Math.min(window.innerWidth - pw - 8, b.right + 14)) + 'px'; p.style.top = Math.max(8, Math.min(window.innerHeight - ph - 8, b.top - ph / 2)) + 'px';
  });
  document.addEventListener('mouseout', e => { if (at(e)) hide(); });
  document.addEventListener('scroll', hide, true);
})();
(function icxHoverInit() {
  const at = e => e.target && e.target.closest ? e.target.closest('svg.icx-chart') : null;
  document.addEventListener('mousemove', e => {
    const s = at(e); if (!s || !icx.j || s.dataset.id === '__pop') return;
    const r = icxRow(s.dataset.id); if (!r) return; const S = r.series, o = +s.dataset.o, n = S.d.length - o, box = s.getBoundingClientRect(), W = 560, ml = 6, mr = 50, H = 230, mt = 10, mb = 22;
    const px = (e.clientX - box.left) / box.width * W, i = Math.max(0, Math.min(n - 1, Math.round((px - ml) / (W - ml - mr) * (n - 1)))), k = o + i, hov = s.querySelector('.icx-hov'); if (!hov) return;
    const vals = S.c.slice(o).concat(S.e.slice(o).filter(v => v != null)), lo0 = Math.min(...vals), hi0 = Math.max(...vals), pad = (hi0 - lo0) * 0.06 || 1, lo = lo0 - pad, hi = hi0 + pad;
    const xx = ml + (W - ml - mr) * (n <= 1 ? 0 : i / (n - 1)), yy = mt + (H - mt - mb) * (1 - (S.c[k] - lo) / (hi - lo));
    hov.style.display = ''; hov.querySelector('line').setAttribute('x1', xx); hov.querySelector('line').setAttribute('x2', xx); const c = hov.querySelector('circle'); c.setAttribute('cx', xx); c.setAttribute('cy', yy);
    const ro = document.getElementById('icx-ro-' + s.dataset.id), em = S.e[k];
    if (ro) ro.textContent = ndFmtDate(S.d[k]) + ' · close ' + icNum(S.c[k]) + (em == null ? '' : ' · EMA ' + icNum(em) + ' · ' + icxPct((S.c[k] / em - 1) * 100, 2));
  });
  document.addEventListener('mouseout', e => { const s = at(e); if (!s || !icx.j || s.dataset.id === '__pop') return; const hov = s.querySelector('.icx-hov'); if (hov) hov.style.display = 'none'; const r = icxRow(s.dataset.id), ro = document.getElementById('icx-ro-' + s.dataset.id); if (r && ro) ro.textContent = ndFmtDate(r.latest_date) + ' · close ' + icNum(r.close) + (r.ema == null ? '' : ' · EMA ' + icNum(r.ema)); });
})();
