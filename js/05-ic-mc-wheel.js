// ── IC DASHBOARD — dividend portfolio: universe view, dividends, 52-week-low entry signals (ic-live/ic_live_signals.json) ──
const icNum = (v, d = 2) => v == null ? '—' : Number(v).toLocaleString('en-IN', { minimumFractionDigits: d, maximumFractionDigits: d });
async function icLoad(force) {
  if (window._ic && !force) return window._ic;
  const res = await fetch(((WORKSPACES.ic || {}).snapshotUrl) + '?t=' + Date.now());
  if (!res.ok) throw new Error('HTTP ' + res.status);
  window._ic = await res.json();
  try { const hr = await fetch(((WORKSPACES.ic || {}).holdingsUrl) + '?t=' + Date.now()); window._icH = hr.ok ? await hr.json() : null; } catch (e) { window._icH = null; }   // the holdings income file is optional
  return window._ic;
}
// ── MC (microcap) Dashboard (user, 2026-12-27). Reads mc-live/data/mc_universe.json (build_mc_universe.py) and mc-live/data/mc_signals.json (build_mc_signals.py: daily RSI, 50 EMA, CMP from the backtester's candles).
// Lists ONLY the stocks with daily RSI below 30 or a close that crossed above its 50 EMA in the last 3 sessions (user, 2026-12-27: 'I do not need all in the dashboard'); hover a stock for its candle chart. Information only: no rule, signal or order. ──
async function mcEnsure() {
  const root = document.getElementById('mc-root'); if (!root) return;
  try {
    if (!window._mc) {
      const [a, b] = await Promise.all([fetch(WORKSPACES.mc.snapshotUrl + '?t=' + Date.now()), fetch(WORKSPACES.mc.signalsUrl + '?t=' + Date.now())]);
      if (!a.ok) throw new Error('universe HTTP ' + a.status);
      window._mc = await a.json(); window._mcSig = b.ok ? await b.json() : null;
    }
    try { const c = await fetch(WORKSPACES.mc.holdingsUrl.replace('holdings_snapshot', 'candidate_fundamentals') + '?t=' + Date.now()); window._mcC = c.ok ? await c.json() : null; } catch (e) { window._mcC = null; }
    try { const h = await fetch(WORKSPACES.mc.holdingsUrl + '?t=' + Date.now()); window._mcH = h.ok ? await h.json() : null; } catch (e) { window._mcH = null; }
    try { const f = await fetch(WORKSPACES.mc.holdingsUrl.replace('holdings_snapshot', 'holdings_fundamentals') + '?t=' + Date.now()); window._mcF = f.ok ? await f.json() : null; } catch (e) { window._mcF = null; }
    mcRender();
  } catch (e) { root.innerHTML = '<div class="a2-pending"><b>Could not load the MC data.</b><br>' + ndEsc(e.message) + ' — run python mc-live/scripts/build_mc_universe.py and build_mc_signals.py to generate it.</div>'; }
}
const mcSt = { q: '', ex: 'all', band: 'all', sig: 'all', score: 'buy', rsiMax: '', vsMin: '', vsMax: '', sort: 'score', dir: -1 };
function mcHoldBlock(g, withOther) {
  const R = g.rules || {};
  // Your MC holdings (holdings_snapshot.json) against the strategy: exit above average cost below the 50 EMA, add on RSI under 30 or a 50 EMA cross within 7 sessions. Information only.
  const sigBy = {}; (g.stocks || []).forEach(x => sigBy[x.symbol] = x);
  const H = window._mcH, mine = H ? (H.holdings || []).filter(h => h.in_mc_universe) : [], other = H ? (H.holdings || []).length - mine.length : 0;
  const money = n => (n < 0 ? '−' : '') + 'Rs' + Math.round(Math.abs(n)).toLocaleString('en-IN');
  const FU = (window._mcF && window._mcF.stocks) || {};
  const fcell = s => { const f = FU[s]; if (!f) return '<td class="txt" style="opacity:.55">Not pulled</td>';
    const c = f.verdict === 'Sound' ? 'var(--green)' : f.verdict === 'Watch' ? 'var(--amber)' : 'var(--red)', n = (v, d) => v == null ? '–' : v.toFixed(d);
    return '<td class="txt" title="P/E ' + n(f.pe, 1) + ' (industry ' + n(f.industry_pe, 1) + ') · P/B ' + n(f.pb, 1) + ' · ROE ' + n(f.roe, 1) + '% · D/E ' + n(f.de, 1) + ' · EPS ' + n(f.eps, 1) + ' · mcap Rs' + (f.mcap_cr || 0).toLocaleString('en-IN') + ' Cr"><b style="color:' + c + '">' + f.verdict + '</b>' + (f.flags.length ? '<div style="font-size:11px;opacity:.75">' + ndEsc(f.flags.join('; ')) + '</div>' : '') + '</td>'; };
  const hrows = mine.map(h => { const x = sigBy[h.symbol], inv = h.qty * h.avg_cost;
    if (!x) return '<tr><td><b>' + ndEsc(h.symbol) + '</b></td><td style="text-align:right">' + h.qty + '</td><td style="text-align:right">' + h.avg_cost + '</td><td colspan="8" class="txt" style="opacity:.6">No candle data for this stock yet</td></tr>';
    const val = h.qty * x.cmp, pl = val - inv, pc = pl / inv * 100, below = x.cmp < x.ema50, inProfit = x.cmp > h.avg_cost;
    const st = below && inProfit ? ['var(--red)', 'Exit: closed below the ' + R.ema_period + ' EMA in profit. Sell all ' + h.qty]
      : (x.rsi_low || x.cross7) ? ['var(--green)', 'Add ' + h.qty + ' (' + (x.rsi_low ? 'RSI under ' + R.rsi_below : 'crossed above the ' + R.ema_period + ' EMA') + '), if no buy in the last 7 days']
      : below ? ['var(--amber)', 'Hold: below the EMA but in loss, no exit'] : ['inherit', 'Hold'];
    return '<tr><td><b class="stk">' + ndEsc(h.symbol) + '</b></td><td style="text-align:right">' + h.qty + '</td><td style="text-align:right">' + h.avg_cost.toLocaleString('en-IN') + '</td><td style="text-align:right">' + x.cmp.toLocaleString('en-IN') + '</td><td style="text-align:right">' + money(inv) + '</td><td style="text-align:right">' + money(val) + '</td><td style="text-align:right;color:' + (pl >= 0 ? 'var(--green)' : 'var(--red)') + '">' + (pl >= 0 ? '+' : '−') + money(Math.abs(pl)) + '</td><td style="text-align:right;color:' + (pl >= 0 ? 'var(--green)' : 'var(--red)') + '">' + (pc >= 0 ? '+' : '−') + Math.abs(pc).toFixed(1) + '%</td><td style="text-align:right">' + x.ema50.toLocaleString('en-IN') + '</td><td style="text-align:right">' + x.rsi.toFixed(1) + '</td>' + fcell(h.symbol) + '<td class="txt" style="color:' + st[0] + ';font-weight:600">' + st[1] + '</td></tr>'; }).join('');
  const holdBlock = '<div style="margin:14px 0 6px;font-weight:600">Your MC holdings' + (H ? ' <span style="font-weight:400;opacity:.65;font-size:12px">Pulled ' + (wsFmtT(H.fetched_at, true) || '') + ' IST · ' + wsAgo(H.fetched_at) + '</span>' : '') + '</div>'
    + (!H ? '<div style="font-size:12px;opacity:.7">No holdings pulled yet: run /mc-refresh.</div>'
      : !mine.length ? '<div style="font-size:12px;opacity:.7">You hold no MC stock right now' + (other ? ' (' + other + ' other holding' + (other > 1 ? 's' : '') + ' ignored)' : '') + '. Buy at a score of ' + (R.buy_at_score || 80) + ' or more.</div>'
      : '<div style="overflow-x:auto"><table class="a2-t"><thead><tr><th class="txt">Stock</th><th style="text-align:right">Qty</th><th style="text-align:right">Avg cost</th><th style="text-align:right">CMP</th><th style="text-align:right">Invested</th><th style="text-align:right">Value</th><th style="text-align:right">P&amp;L</th><th style="text-align:right">P&amp;L %</th><th style="text-align:right">' + R.ema_period + ' EMA</th><th style="text-align:right">RSI</th><th class="txt">Fundamentals</th><th class="txt">Rule</th></tr></thead><tbody>' + hrows + '</tbody></table></div><div style="font-size:11px;opacity:.6;margin-top:4px">Add = same quantity as the current position. The 7-day no-buy check is yours to confirm (buy dates are not available). Information only: nothing is placed.</div>');
  if (!withOther || !H) return holdBlock;
  const others = (H.holdings || []).filter(h => !h.in_mc_universe);
  return holdBlock + (others.length ? '<div style="margin:18px 0 6px;font-weight:600">Other holdings <span style="font-weight:400;opacity:.65;font-size:12px">not MC stocks, shown for reference</span></div><div style="overflow-x:auto"><table class="a2-t"><thead><tr><th class="txt">Stock</th><th class="txt">Name</th><th style="text-align:right">Qty</th><th style="text-align:right">Avg cost</th><th style="text-align:right">Invested</th></tr></thead><tbody>'
    + others.map(h => '<tr style="opacity:.8"><td><b>' + ndEsc(h.symbol) + '</b></td><td class="txt">' + ndEsc(h.name || '') + '</td><td style="text-align:right">' + h.qty + '</td><td style="text-align:right">' + h.avg_cost.toLocaleString('en-IN') + '</td><td style="text-align:right">' + money(h.qty * h.avg_cost) + '</td></tr>').join('') + '</tbody></table></div>' : '');
}
async function mcposEnsure() {
  const root = document.getElementById('mcpos-root'); if (!root) return;
  try {
    if (!window._mc || !window._mcSig) await mcEnsure();
    else { try { const h = await fetch(WORKSPACES.mc.holdingsUrl + '?t=' + Date.now()); window._mcH = h.ok ? await h.json() : null; } catch (e) {} try { const f = await fetch(WORKSPACES.mc.holdingsUrl.replace('holdings_snapshot', 'holdings_fundamentals') + '?t=' + Date.now()); window._mcF = f.ok ? await f.json() : null; } catch (e) { window._mcF = null; } }
    const g = window._mcSig; if (!g) { root.innerHTML = '<div class="a2-pending"><b>No MC signals yet.</b><br>Run python mc-live/scripts/build_mc_signals.py.</div>'; return; }
    root.innerHTML = mcHoldBlock(g, true).replace('margin:14px 0 6px', 'margin:4px 0 6px');
  } catch (e) { root.innerHTML = '<div class="a2-pending"><b>Could not load the MC positions.</b><br>' + ndEsc(e.message) + '</div>'; }
}
// the price feed fundamentals of the Score 80+ stocks (build_mc_fundamentals.py): Sound / Watch / Weak from loss-making, ROE under 10%, debt-to-equity over 1. Information only.
function mcCandF(sym) {
  const f = window._mcC && window._mcC.stocks && window._mcC.stocks[sym]; if (!f) return '<td class="txt" style="opacity:.45">–</td>';
  const c = f.verdict === 'Sound' ? 'var(--green)' : f.verdict === 'Watch' ? 'var(--amber)' : f.verdict === 'Weak' ? 'var(--red)' : 'inherit', n = (v, d) => v == null ? '–' : v.toFixed(d);
  return '<td class="txt" title="P/E ' + n(f.pe, 1) + ' · P/B ' + n(f.pb, 1) + ' · ROE ' + n(f.roe, 1) + '% · D/E ' + n(f.de, 1) + ' · EPS ' + n(f.eps, 1) + (f.sector ? ' · ' + ndEsc(f.sector) : '') + ' (the price feed, current)"><b style="color:' + c + '">' + f.verdict + '</b>' + (f.flags && f.flags.length ? '<div style="font-size:11px;opacity:.75">' + ndEsc(f.flags.join('; ')) + '</div>' : '') + '</td>'; }
function mcRender() {
  const fid = document.activeElement && document.activeElement.id && document.activeElement.id.indexOf('mcf-') === 0 ? document.activeElement.id : '';
  const d = window._mc, g = window._mcSig, root = document.getElementById('mc-root'); if (!d || !root) return;
  if (!g) { root.innerHTML = '<div class="a2-pending"><b>No MC signals yet.</b><br>Run python mc-live/scripts/build_mc_signals.py to compute RSI, 50 EMA and CMP.</div>'; return; }
  const uni = {}; (d.stocks || []).forEach(s => uni[s.symbol] = s);
  const all = (g.stocks || []).filter(s => s.rsi_low || s.cross_up).map(s => Object.assign({}, uni[s.symbol] || {}, s));
  const bands = { all: [0, 1e9], b1: [100, 500], b2: [500, 1000], b3: [1000, 2500], b4: [2500, 5000], b5: [5000, 10000] };
  const R0 = g.rules || {}, [lo, hi] = bands[mcSt.band] || bands.all, q = mcSt.q.trim().toUpperCase();
  let rows = all.filter(s => (mcSt.ex === 'all' || s.exchange === mcSt.ex) && (mcSt.band === 'all' || (s.mcap_cr >= lo && s.mcap_cr <= hi)) && (!q || s.symbol.includes(q) || (s.name || '').toUpperCase().includes(q)) && (mcSt.sig === 'all' || (mcSt.sig === 'rsi' ? s.rsi_low : s.cross_up)) && (mcSt.rsiMax === '' || s.rsi <= +mcSt.rsiMax) && (mcSt.vsMin === '' || s.vs_ema_pct >= +mcSt.vsMin) && (mcSt.vsMax === '' || s.vs_ema_pct <= +mcSt.vsMax) && (mcSt.score === 'all' || (s.score != null && s.score >= (R0.buy_at_score || 80))));
  const k = mcSt.sort, dir = mcSt.dir;
  rows.sort((a, b) => (typeof a[k] === 'string' ? a[k].localeCompare(b[k]) : ((a[k] == null ? 1e9 : a[k]) - (b[k] == null ? 1e9 : b[k]))) * dir);
  const asof = document.getElementById('mc-asof'); if (asof) asof.textContent = 'Candles to ' + ndFmtDate(g.as_of) + ' · built ' + (wsFmtT(g.generated_at, true) || '') + ' IST · ' + wsAgo(g.generated_at);
  const kpi = (l, v, sub) => '<div class="d2-kpi"><div class="d2-label">' + l + '</div><div class="d2-value">' + v + '</div>' + (sub ? '<div class="d2-note">' + sub + '</div>' : '') + '</div>';
  const nLow = (g.stocks || []).filter(s => s.rsi_low).length, nX = (g.stocks || []).filter(s => s.cross_up).length, R = g.rules || {};
  const th = (key, label, right) => '<th' + (right ? '' : ' class="txt"') + ' onclick="mcSort(\'' + key + '\')" style="cursor:pointer' + (right ? ';text-align:right' : '') + '">' + label + (mcSt.sort === key ? (mcSt.dir < 0 ? ' ▼' : ' ▲') : '') + '</th>';
  const fmt = n => n == null ? '—' : n >= 1000 ? Math.round(n).toLocaleString('en-IN') : n.toFixed(1);
  const sig = s => (s.rsi_low ? '<span class="pill" style="color:var(--green);border:1px solid var(--green);border-radius:10px;padding:1px 7px;font-size:11px;white-space:nowrap">RSI under ' + R.rsi_below + '</span> ' : '') + (s.cross_up ? '<span class="pill" style="color:var(--accent);border:1px solid var(--accent);border-radius:10px;padding:1px 7px;font-size:11px;white-space:nowrap">Crossed above ' + R.ema_period + ' EMA · ' + ndFmtDate(s.cross_date) + '</span>' : '');
  const W = R.score_weights || {}, buyAt = R.buy_at_score || 80;
  const scoreCell = s => { if (s.score == null) return '<span style="opacity:.5" title="Needs 260 sessions of candles (52-week low and monthly levels)">n/a</span>';
    const tip = 'RSI under ' + R.rsi_below + ': ' + (s.s_rsi ? '+' + W.rsi_below_30 : '0') + ' · near monthly support' + (s.sup_band ? ' (' + fmt(s.sup_band[0]) + ' to ' + fmt(s.sup_band[1]) + ')' : '') + ': ' + (s.s_sup ? '+' + W.near_monthly_support : '0') + ' · closing 52-week low: ' + (s.s_low ? '+' + W.closing_52w_low : '0');
    const buy = s.score >= buyAt; return '<span title="' + tip + '" style="' + (buy ? 'color:var(--green);font-weight:700' : s.score ? '' : 'opacity:.5') + '">' + s.score + (buy ? ' ●' : '') + '</span>'; };
  const body = rows.map(s => '<tr><td><b class="stk">' + ndEsc(s.symbol) + '</b></td><td class="txt">' + ndEsc(s.name || '') + '</td><td class="txt">' + (s.exchange || '') + '</td><td style="text-align:right">' + s.cmp.toLocaleString('en-IN') + '</td><td style="text-align:right;color:' + (s.rsi < R.rsi_below ? 'var(--green)' : 'inherit') + '">' + s.rsi.toFixed(1) + '</td><td style="text-align:right">' + s.ema50.toLocaleString('en-IN') + '</td><td style="text-align:right;color:' + (s.vs_ema_pct >= 0 ? 'var(--green)' : 'var(--red)') + '">' + (s.vs_ema_pct >= 0 ? '+' : '') + s.vs_ema_pct.toFixed(1) + '%</td><td style="text-align:right">' + scoreCell(s) + '</td>' + mcCandF(s.symbol) + '<td class="txt">' + sig(s) + '</td><td style="text-align:right">' + fmt(s.mcap_cr) + '</td></tr>').join('');
  root.innerHTML = '<div class="d2-kpis">' + kpi('Match now', all.length.toLocaleString('en-IN'), 'RSI under ' + R.rsi_below + ': ' + nLow + ' · crossed above ' + R.ema_period + ' EMA: ' + nX) + kpi('Universe', (g.universe || 0).toLocaleString('en-IN'), 'Rs' + d.band_cr[0].toLocaleString('en-IN') + ' to Rs' + d.band_cr[1].toLocaleString('en-IN') + ' Cr') + kpi('With candles', (g.with_candles || 0).toLocaleString('en-IN'), (g.no_candles || 0) ? (g.no_candles + ' still being backfilled') : 'all stocks') + kpi('Candles to', ndFmtDate(g.as_of), 'daily close') + '</div>'
    + '<div style="margin:10px 0;font-size:12px;opacity:.75">Only stocks with a daily RSI(14) under ' + R.rsi_below + ', or a close that crossed from below to above its ' + R.ema_period + ' EMA in the last ' + R.cross_lookback_sessions + ' sessions and is still above it, are listed. Candles from the backtester\'s daily update (the price feed bars); market cap from the price feed. Hover a stock for its chart. Information only.</div>'
    + '<div style="display:flex;gap:8px;flex-wrap:wrap;margin:8px 0"><input id="mcf-q" type="search" placeholder="Search symbol or name" value="' + ndEsc(mcSt.q) + '" oninput="mcSt.q=this.value;mcRender()" style="padding:6px 10px;min-width:200px"> '
    + '<select aria-label="Exchange" onchange="mcSt.ex=this.value;mcRender()"><option value="all">NSE and BSE</option><option value="NSE"' + (mcSt.ex === 'NSE' ? ' selected' : '') + '>NSE</option><option value="BSE"' + (mcSt.ex === 'BSE' ? ' selected' : '') + '>BSE only</option></select> '
    + '<select aria-label="Market cap band" onchange="mcSt.band=this.value;mcRender()">' + [['all', 'All market caps'], ['b1', 'Rs100 to 500 Cr'], ['b2', 'Rs500 to 1,000 Cr'], ['b3', 'Rs1,000 to 2,500 Cr'], ['b4', 'Rs2,500 to 5,000 Cr'], ['b5', 'Rs5,000 to 10,000 Cr']].map(o => '<option value="' + o[0] + '"' + (mcSt.band === o[0] ? ' selected' : '') + '>' + o[1] + '</option>').join('') + '</select>'
    + ' <select aria-label="Signal" onchange="mcSt.sig=this.value;mcRender()">' + [['all', 'All signals'], ['rsi', 'RSI under ' + R.rsi_below + ' only'], ['cross', 'Crossed above ' + R.ema_period + ' EMA only']].map(o => '<option value="' + o[0] + '"' + (mcSt.sig === o[0] ? ' selected' : '') + '>' + o[1] + '</option>').join('') + '</select> '
    + '<select aria-label="Score" onchange="mcSt.score=this.value;mcRender()"><option value="all"' + (mcSt.score === 'all' ? ' selected' : '') + '>All scores</option><option value="buy"' + (mcSt.score === 'buy' ? ' selected' : '') + '>Score ' + buyAt + '+ (buy)</option></select> '
    + '<input id="mcf-r" type="text" title="RSI (14) at most" aria-label="RSI (14) at most" inputmode="decimal" placeholder="RSI at most" value="' + ndEsc(mcSt.rsiMax) + '" oninput="mcSt.rsiMax=this.value;mcRender()" style="padding:6px 8px;width:110px"> '
    + '<input id="mcf-v1" type="text" title="Distance from the 50 EMA, at least (%)" aria-label="Distance from the 50 EMA, at least (%)" inputmode="decimal" placeholder="vs EMA % from" value="' + ndEsc(mcSt.vsMin) + '" oninput="mcSt.vsMin=this.value;mcRender()" style="padding:6px 8px;width:110px"> '
    + '<input id="mcf-v2" type="text" title="Distance from the 50 EMA, at most (%)" aria-label="Distance from the 50 EMA, at most (%)" inputmode="decimal" placeholder="vs EMA % to" value="' + ndEsc(mcSt.vsMax) + '" oninput="mcSt.vsMax=this.value;mcRender()" style="padding:6px 8px;width:110px"> '
    + ' <span style="align-self:center;opacity:.7;font-size:12px">' + rows.length.toLocaleString('en-IN') + ' shown</span></div>'
    + '<div style="overflow-x:auto"><table class="a2-t"><thead><tr>' + th('symbol', 'Stock') + th('name', 'Name') + th('exchange', 'Exchange') + th('cmp', 'CMP (Rs)', 1) + th('rsi', 'RSI (14)', 1) + th('ema50', '50 EMA', 1) + th('vs_ema_pct', 'vs 50 EMA', 1) + th('score', 'Score', 1) + '<th class="txt">Fundamentals</th><th class="txt">Signal</th>' + th('mcap_cr', 'Market cap (Rs Cr)', 1) + '</tr></thead><tbody>' + (body || '<tr><td colspan="11">No stock matches right now.</td></tr>') + '</tbody></table></div>';
  mcToday();   // the Today queue (js/10-today.js)
  if (fid) { const i = document.getElementById(fid); if (i) { i.focus(); try { const n = i.value.length; i.setSelectionRange(n, n); } catch (e) {} } }
}
function mcSort(k) { if (mcSt.sort === k) mcSt.dir = -mcSt.dir; else { mcSt.sort = k; mcSt.dir = (k === 'symbol' || k === 'name' || k === 'exchange' || k === 'rsi') ? 1 : -1; } mcRender(); }
function mcChartSvg(sym, b) {
  const W = 620, H = 330, ml = 8, mr = 52, mt = 10, mb = 22, n = b.c.length;
  const vals = b.h.concat(b.l, b.e), lo = Math.min(...vals), hi = Math.max(...vals), pad = (hi - lo) * 0.05;
  const y = v => mt + (H - mt - mb) * (1 - (v - (lo - pad)) / ((hi + pad) - (lo - pad))), step = (W - ml - mr) / n, x = i => ml + step * (i + 0.5), bw = Math.max(1, step * 0.7);
  let g = '';
  for (let k = 0; k <= 4; k++) { const v = lo + (hi - lo) * k / 4, yy = y(v); g += '<line x1="' + ml + '" x2="' + (W - mr) + '" y1="' + yy + '" y2="' + yy + '" stroke="var(--border)" stroke-width="0.5"/><text x="' + (W - mr + 4) + '" y="' + (yy + 4) + '" font-size="11" fill="var(--text-muted)">' + (v >= 1000 ? Math.round(v) : v.toFixed(1)) + '</text>'; }
  let pm = null; for (let i = 0; i < n; i++) { const m = Math.floor(b.t[i] / 100) % 100; if (m !== pm) { if (pm !== null) g += '<text x="' + x(i) + '" y="' + (H - 6) + '" font-size="11" fill="var(--text-muted)" text-anchor="middle">' + ['', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m] + '</text>'; pm = m; } }
  // major weekly / monthly levels (mc_levels.py), very light dotted lines, only those inside the visible price range
  ((window._mcSig && window._mcSig.levels && window._mcSig.levels[sym]) || []).forEach(L => { const v = L[0]; if (v < lo - pad || v > hi + pad) return; const yy = y(v);
    g += '<line x1="' + ml + '" x2="' + (W - mr) + '" y1="' + yy + '" y2="' + yy + '" stroke="var(--text-muted)" stroke-opacity="0.45" stroke-width="1" stroke-dasharray="1 4" stroke-linecap="round"/><text x="' + (ml + 2) + '" y="' + (yy - 3) + '" font-size="9" fill="var(--text-muted)" fill-opacity="0.7">' + L[3] + ' ' + (v >= 1000 ? Math.round(v) : v.toFixed(1)) + '</text>'; });
  for (let i = 0; i < n; i++) { const up = b.c[i] >= b.o[i], col = up ? 'var(--green)' : 'var(--red)', top = y(Math.max(b.o[i], b.c[i])), bot = y(Math.min(b.o[i], b.c[i]));
    g += '<line x1="' + x(i) + '" x2="' + x(i) + '" y1="' + y(b.h[i]) + '" y2="' + y(b.l[i]) + '" stroke="' + col + '" stroke-width="1"/><rect x="' + (x(i) - bw / 2) + '" y="' + top + '" width="' + bw + '" height="' + Math.max(1, bot - top) + '" fill="' + col + '"/>'; }
  g += '<polyline points="' + b.e.map((v, i) => x(i).toFixed(1) + ',' + y(v).toFixed(1)).join(' ') + '" fill="none" stroke="var(--accent)" stroke-width="1.6"/>';
  return '<svg width="' + W + '" height="' + H + '" viewBox="0 0 ' + W + ' ' + H + '" xmlns="http://www.w3.org/2000/svg">' + g + '</svg>';
}
(function mcChartInit() {
  let pop = null, shown = null;
  const el = () => pop || (pop = Object.assign(document.body.appendChild(document.createElement('div')), { className: 'cc-hapop' }));
  const hide = () => { shown = null; if (pop) pop.style.display = 'none'; };
  document.addEventListener('mouseover', e => {
    const t = e.target && e.target.closest ? e.target.closest('b.stk') : null;
    if (!t || !t.closest('#mc-root')) return;
    const sym = t.textContent.trim(), c = window._mcSig && window._mcSig.chart && window._mcSig.chart[sym], row = ((window._mcSig || {}).stocks || []).find(s => s.symbol === sym);
    if (!c || shown === sym) return;
    const p = el();
    p.innerHTML = '<div class="hd"><b>' + ndEsc(sym) + '</b><span>Daily candles · last ' + c.c.length + ' sessions · <b style="color:var(--accent)">50 EMA ' + c.e[c.e.length - 1] + '</b>' + (row ? ' · RSI ' + row.rsi : '') + ' · dotted = major weekly (W) / monthly (M) levels</span></div>' + mcChartSvg(sym, c);
    p.style.display = 'block'; shown = sym;
    const r = t.getBoundingClientRect(), pw = p.offsetWidth, ph = p.offsetHeight;
    p.style.left = Math.max(8, Math.min(window.innerWidth - pw - 8, r.right + 12)) + 'px';
    p.style.top = Math.max(8, Math.min(window.innerHeight - ph - 8, r.top - 20)) + 'px';
  });
  document.addEventListener('mouseout', e => { const t = e.target && e.target.closest ? e.target.closest('b.stk') : null; if (t && t.closest('#mc-root')) hide(); });
  document.addEventListener('scroll', hide, true);
})();
function icEnsure() {
  icLoad(false).then(icRender).catch(e => { const r = document.getElementById('ic-root'); if (r) r.innerHTML = `<div class="a2-pending"><b>Could not load IC data.</b><br>${ndEsc(e.message)} — run /ic-refresh to generate ic-live/ic_live_signals.json.</div>`; console.error('IC load error:', e); });
}
// ── WHEEL tab (user, 2026-12-13; AZ only; spec WHEEL_STRATEGY.md). Reads az-live/data/wheel_state.json (scripts/wheel.py). Information only: nothing here places an order. ──
async function whLoad(force) {
  if (window._wh && !force) return window._wh;
  const u = (WORKSPACES[WS.id] || {}).wheelUrl;
  if (!u) return null;
  const r = await fetch(u + '?t=' + Date.now());
  if (!r.ok) throw new Error('HTTP ' + r.status);
  window._wh = await r.json();
  return window._wh;
}
function whEnsure() {
  whLoad(false).then(whRender).catch(e => { const r = document.getElementById('wh-root'); if (r) r.innerHTML = `<div class="a2-pending"><b>Could not load the wheel data.</b><br>${ndEsc(e.message)}. Run /az-refresh (or /opr az) to build az-live/data/wheel_state.json.</div>`; console.error('Wheel load error:', e); });
}
const whPill = (t, k) => `<span class="wh-pill ${k || ''}">${t}</span>`;
const whRs = v => v == null ? '—' : `<span class="${v > 0 ? 'pos' : v < 0 ? 'neg' : ''}">${ndFmtRs(v)}</span>`;
const whSt = c => c ? `<span style="color:var(--${c === 'green' ? 'green' : 'red'});font-weight:600">● ${c === 'green' ? 'Green' : 'Red'}</span>` : '—';
const whSpread = x => `${ccSD(x.expiry)} ${x.long != null ? ccStrike(x.long) + '/' : ''}${ccStrike(x.short)} PE`;
function whLotCell(w) {
  if (!w.lot) return '—';
  const f = Math.min(1, w.lots_held || 0);
  return `<div class="wh-lot"><span class="num">${(w.lots_held || 0).toFixed(2)} lot</span><div class="wh-bar${w.full_lot ? ' full' : ''}"><i style="width:${Math.max(2, Math.round(f * 100))}%"></i></div></div>`;
}
function whActionRows(d) {
  const A = d.actions || [];
  if (!A.length) return `<div class="a2-pending">Nothing needs action. The rules are evaluated on the last daily close (${ndEsc(d.market_data_date || '—')}).</div>`;
  const tone = { bad: 'neg', warn: 'amb', info: 'acc' };
  return A.map(a => `<div class="wh-act"><div class="wh-stripe ${tone[a.level] || 'acc'}"></div><div class="wh-what"><b class="stk">${ndEsc(a.symbol)}</b> ${whPill(ndEsc(a.title), a.level === 'bad' ? 'r' : a.level === 'warn' ? 'a' : 'b')}`
    + `<span class="wh-sub">${ndEsc(a.why || '')}</span><ol>${(a.steps || []).map(t => `<li>${ndEsc(t)}</li>`).join('')}</ol></div></div>`).join('');
}
function whWheelDetail(w) {
  const log = (w.log || []).map(e => `<li><span class="d">${ccSD(e.date)}</span><span>${ndEsc(e.contract || '')} ${e.reason ? '· ' + ndEsc(e.reason) : ''}</span>${whRs(e.pnl_rs)}</li>`).join('') || '<li><span>No closed option legs since the wheel started.</span></li>';
  const legs = [...(w.spreads || []).map(x => `Put spread ${whSpread(x)} · ${x.qty} qty · open ${ndFmtRs(x.pnl_rs)}${x.max_loss != null ? ' · max loss ' + ndFmtRs(x.max_loss) : ''}${x.dist_pct != null ? ' · ' + ccSigned(x.dist_pct) + ' to the short strike' : ''}`),
    ...(w.calls || []).map(x => `Short call ${ccSD(x.expiry)} ${ccStrike(x.strike)} CE · ${x.qty} qty · open ${ndFmtRs(x.pnl_rs)}${x.dist_pct != null ? ' · ' + ccSigned(x.dist_pct) + ' to strike' : ''}`)];
  const pl = w.plan ? `<div class="wh-plan"><b>Plan (model estimate)</b>: ${ccSD(w.plan.expiry)} sell ${ccStrike(w.plan.sell)} ${w.plan.type}${w.plan.buy != null ? ', buy ' + ccStrike(w.plan.buy) + ' ' + w.plan.type : ''} · about ${w.plan.delta.toFixed(2)} delta · ${w.plan.dte} days${w.plan.credit_est != null ? ' · credit about ' + ndFmtRs(w.plan.credit_est) : ''}</div>` : '';
  return `<div class="wh-det"><div><b>Closed option legs since ${ccSD(w.started)}</b><ul class="wh-tl">${log}</ul></div><div><b>Open legs</b><div class="wh-legs">${legs.length ? legs.map(ndEsc).join('<br>') : 'None'}</div>${pl}</div></div>`;
}
function whRender(d) {
  const root = document.getElementById('wh-root');
  if (!root || !d) return;
  const S = d.summary || {}, asof = document.getElementById('wh-asof');
  if (asof) asof.textContent = 'Market data ' + ndFmtDate(d.market_data_date) + ' close' + (d.generated_at ? ' · built ' + d.generated_at.slice(11, 16) : '');
  const kpis = a2Metrics([
    ['Active wheels', S.wheels || 0, `${S.building || 0} building (no cap) · ${S.full_lot || 0} at full lot (cap ${S.full_lot_cap || 5})`],
    ['Needs action', S.actions || 0, 'Decided on the last daily close', (S.actions || 0) ? 'neg' : ''],
    ['Shares cost', ndFmtRs(S.shares_cost || 0), 'Across the active wheels'],
    ['Put spread max loss', ndFmtRs(S.spread_max_loss || 0), 'If every open spread ran to full width'],
    ['Realised option legs', (S.realised_spreads >= 0 ? '+' : '') + ndFmtRs(S.realised_spreads || 0), `${S.cycles || 0} closed legs since each wheel started`, (S.realised_spreads || 0) < 0 ? 'neg' : 'pos'],
    ['Shares unrealised', (S.shares_pnl >= 0 ? '+' : '') + ndFmtRs(S.shares_pnl || 0), 'On the wheel shares', (S.shares_pnl || 0) < 0 ? 'neg' : 'pos'],
 ]).replace('d2-kpis a2-kpis', 'd2-kpis a2-kpis d2-kpis6');
  const W = (d.wheels || []).filter(w => !w.missing);
  const wheelsT = W.length ? ccTbl('whw', {
    title: 'Active wheels', rows: W, search: w => w.symbol, empty: 'No wheels yet.', sort: [0, 1], rowKey: w => w.symbol, detail: whWheelDetail, fixed: false,
    filters: [['all', 'All wheels', () => true], ['spread', 'Building (put spreads)', w => !w.full_lot], ['call', 'Full lot (covered calls)', w => w.full_lot], ['act', 'Needs action', w => (d.actions || []).some(a => a.symbol === w.symbol)]],
    cols: [
      { h: 'Stock', txt: true, v: w => w.symbol, c: w => `<b class="stk">${ndEsc(w.symbol)}</b>${w.ban ? ' ' + whPill('F&O ban', 'r') : ''}${w.results ? ' ' + whPill('results ' + ccSD(w.results.date), 'a') : ''}` },
      { h: 'Phase', txt: true, v: w => w.phase, c: w => w.full_lot ? whPill('Covered call', 'g') : whPill('Put spread', 'b') },
      { h: 'Shares / avg cost', num: true, v: w => w.shares, c: w => `${w.shares.toLocaleString('en-IN')}<span class="wh-sub">avg ${w.avg_cost ? w.avg_cost.toLocaleString('en-IN') : '—'}</span>` },
      { h: 'Progress to 1 lot', txt: true, v: w => w.lots_held, c: whLotCell },
      { h: 'Adds', num: true, v: w => w.adds, c: w => w.adds },
      { h: 'Open option', txt: true, v: w => (w.spreads[0] || w.calls[0] || {}).expiry || '', c: w => (w.spreads.map(x => `${whSpread(x)}<span class="wh-sub">${x.dist_pct != null ? `<span class="${Math.abs(x.dist_pct) < 5 ? 'neg' : ''}">${ccSigned(x.dist_pct)}</span> to the short strike` : ''}</span>`).concat(w.calls.map(x => `Call ${ccSD(x.expiry)} ${ccStrike(x.strike)} CE<span class="wh-sub">${ccSigned(x.dist_pct)} to strike${w.shares < x.qty ? ' · <span class="neg">uncovered</span>' : ''}</span>`))).join('') || '<span class="wh-sub">none</span>' },
      { h: 'ST', txt: true, v: w => w.st_colour, c: w => whSt(w.st_colour) },
      { h: 'RSI', num: true, v: w => w.rsi, c: w => ccRsi(w.rsi) },
      { h: 'Shares P&L', num: true, v: w => w.pnl_shares, c: w => whRs(w.pnl_shares) },
      { h: 'Option legs realised', num: true, v: w => w.realised_spreads, c: w => whRs(w.realised_spreads) + `<span class="wh-sub">${w.cycles} legs</span>` },
    ],
  }) : `<div class="d2-panel"><div class="d2-panel-head"><div class="d2-title">Active wheels</div></div><div class="a2-pending">No wheels yet. Pick a stock from the candidates below and tell me to start it, or run <code>python az-live/scripts/wheel.py --add SYMBOL</code>.</div></div>`;
  const C = d.candidates || [];
  const candT = ccTbl('whc', {
    title: 'Candidates: RSI below 30', rows: C, search: c => c.symbol, empty: 'No F&O stock is below RSI 30 on the last close.', sort: [1, 1], rowKey: c => c.symbol, fixed: false,
    filters: [['all', 'All', () => true], ['free', 'Not in ban, no results within 7 days', c => !c.ban && !(c.results && c.results.days <= 7)], ['plan', 'With a spread plan', c => !!c.plan]],
    cols: [
      { h: 'Stock', txt: true, v: c => c.symbol, c: c => `<b class="stk">${ndEsc(c.symbol)}</b>${c.sector ? `<span class="wh-sub">${ndEsc(c.sector)}</span>` : ''}` },
      { h: 'RSI', num: true, v: c => c.rsi, c: c => ccRsi(c.rsi) },
      { h: 'Price', num: true, v: c => c.price, c: c => c.price != null ? c.price.toLocaleString('en-IN') : '—' },
      { h: 'ST', txt: true, v: c => c.st_colour, c: c => whSt(c.st_colour) },
      { h: 'Results', txt: true, v: c => c.results ? c.results.days : 999, c: c => c.results ? (c.results.days <= 7 ? whPill(ccSD(c.results.date), 'a') : ccSD(c.results.date)) + (c.results.estimated ? '*' : '') : '—' },
      { h: 'F&O ban', txt: true, v: c => c.ban ? 1 : 0, c: c => c.ban ? whPill('In ban', 'r') : '—' },
      { h: '₹1 L buys', num: true, v: c => c.shares_1l, c: c => c.shares_1l != null ? c.shares_1l.toLocaleString('en-IN') + ' sh' + (c.lot ? `<span class="wh-sub">lot ${c.lot.toLocaleString('en-IN')}</span>` : '') : '—' },
      { h: 'Starter spread (model)', txt: true, v: c => c.plan ? c.plan.sell : null, c: c => c.plan ? `${ccSD(c.plan.expiry)} ${ccStrike(c.plan.buy)}/${ccStrike(c.plan.sell)} PE<span class="wh-sub">${c.plan.lots} lots · ${c.plan.delta.toFixed(2)} delta · max loss ${ndFmtRs(c.plan.max_loss)}</span>` : '<span class="wh-sub">no listed strikes or IV</span>' },
      { h: 'Credit (est.)', num: true, v: c => c.plan ? c.plan.credit_est : null, c: c => c.plan ? ndFmtRs(c.plan.credit_est) : '—' },
    ],
  });
  root.innerHTML = kpis
    + `<div class="d2-panel" style="margin-top:13px"><div class="d2-panel-head"><div class="d2-title">Needs action</div><span class="wh-sub">${ndEsc((d.rules && 'Evaluated on the daily close; orders go in the next session') || '')}</span></div>${whActionRows(d)}</div>`
    + `<div style="margin-top:13px">${wheelsT}</div><div style="margin-top:13px">${candT}</div>`
    + `<div class="a2-note" style="margin-top:10px">${ndEsc(d.note || '')} You decide quality, news and sector spread; the system only screens RSI(14) below 30 on the daily close. A full-lot wheel counts toward the cap of ${S.full_lot_cap || 5}; stocks still building have no cap. * = estimated results date.</div>`;
  ccTblApply('whw'); ccTblApply('whc');
}
function icSigPill(s) {
  if (s.short_history_days) return '<span class="trend-pill" style="background:var(--surface2);color:var(--text-muted)" title="Too little price history on the price feed to judge a 52-week low">NO HISTORY</span>';
  if (s.signal === 'ENTRY') return '<span class="trend-pill" style="background:var(--green-soft);color:var(--green);font-weight:700">ENTRY</span>';
  if (s.signal === 'COOLDOWN') return '<span class="trend-pill" style="background:var(--amber-soft, var(--surface2));color:var(--amber)" title="New 52-week low, but a buy was recorded in the last 7 days">COOLDOWN</span>';
  if (s.pct_above_low != null && s.pct_above_low <= 5) return '<span class="trend-pill" style="background:var(--amber-soft, var(--surface2));color:var(--amber)" title="Within 5% of the 52-week closing low">NEAR LOW</span>';
  return '';
}
// ── IC holdings and dividend income (user, 2026-11-30): the user's own IC holdings (pasted about every 2 weeks) with the annual dividend each one pays. Information only. ──
const icDays = (iso, asof) => { if (!iso) return null; const a = new Date((asof || new Date().toISOString().slice(0, 10)) + 'T00:00:00'), b = new Date(iso + 'T00:00:00'); return Math.round((a - b) / 86400000); };
// Supertrend colour with the days since it flipped in brackets; a flip under a week old is highlighted (user, 2026-11-30)
const icStCell = (colour, flip, asof) => {
  if (!colour) return '—';
  const n = icDays(flip, asof), fresh = n != null && n < 7, col = colour === 'green' ? 'green' : 'red';
  return `<span style="color:var(--${col})${fresh ? ';font-weight:700' : ''}">● ${colour}</span>` + (n != null ? ` <span style="${fresh ? 'background:var(--amber-soft, var(--surface2));color:var(--amber);border-radius:4px;padding:1px 5px;font-weight:700' : 'color:var(--text-muted)'}" title="Supertrend flipped to ${colour} on ${ndFmtDate(flip)}${fresh ? ' (under a week ago)' : ''}">(${n}d)</span>` : '');
};
const icL = v => { v = v || 0; return v >= 1e7 ? (v / 1e7).toFixed(1) + ' Cr' : v >= 1e5 ? (v / 1e5) + 'L' : (v / 1e3) + 'k'; };   // ₹1,00,000 -> 1L
function icHoldingsBlock(H) {
  const panel = (t, h) => `<div class="d2-panel" style="margin-bottom:13px"><div class="d2-panel-head"><div><div class="d2-title">${t}</div><div class="d2-hint">${h}</div></div></div></div>`;
  if (!H || !(H.rows || []).length) return panel('Your dividend holdings', 'No holdings on file yet. Paste your IC holdings screen into the chat and run /ic-refresh.');
  const T = H.totals || {}, rows = H.rows, tgtL = (T.target_annual_dividend || 0) / 1e5, r0 = { target_dividend_per_stock: T.target_dividend_per_stock };
  const due = H.holdings_due ? `<div class="d2-panel" style="border:2px solid var(--amber);margin-bottom:13px"><div class="d2-panel-head"><div><div class="d2-title" style="color:var(--amber)">Time to upload your latest holdings</div>`
    + `<div class="d2-hint">Last pasted ${H.holdings_as_of ? ndFmtDate(H.holdings_as_of) : 'never'}${H.holdings_age_days != null ? ' (' + H.holdings_age_days + ' days ago)' : ''}. Run /ic-refresh and paste the current IC holdings: every dividend figure below uses that paste.</div></div></div></div>` : '';
  const nonPay = T.value ? (T.non_paying_value / T.value * 100) : 0;
  const kpis = a2Metrics([
    ['Portfolio value', '₹' + icNum(T.value, 0), 'Cost ₹' + icNum(T.cost, 0) + ' · ' + (T.unrealised >= 0 ? 'gain ' : 'loss ') + '₹' + icNum(Math.abs(T.unrealised), 0), T.unrealised >= 0 ? 'pos' : 'neg'],
    ['Dividends per year (est.)', '₹' + icNum(T.annual_dividend, 0), 'Last 12 months\' dividend × your quantity' + (T.one_off_dividend ? ' · ₹' + icNum(T.one_off_dividend, 0) + ' of it looks like a one-off' : ''), 'pos'],
    ['Yield on your cost', icNum(T.yield_on_cost_pct) + '%', 'On today\'s value ' + icNum(T.yield_on_value_pct) + '%'],
    ['₹' + icNum(tgtL, 0) + 'L target', icNum(T.target_pct, 1) + '%', '₹' + icNum(T.gap_to_target, 0) + ' a year still to find', T.target_pct >= 100 ? 'pos' : ''],
    ['Not paying dividends', '₹' + icNum(T.non_paying_value, 0), icNum(nonPay, 0) + '% of the portfolio (ETFs, gold, small stakes)'],
    ['To reach ₹' + icL(T.target_dividend_per_stock) + ' a year from every stock', '₹' + icL(T.cost_to_reach_per_stock_target), 'Buying the shares still missing in each dividend payer (one-offs left out)'],
  ]);
  const tbl = ccTbl('ic_hold', {
    title: 'Your holdings: dividends and yield', hint: `Pasted ${H.holdings_as_of ? ndFmtDate(H.holdings_as_of) : '—'} from IC · dividends per year = quantity × the last 12 months\' dividend per share · yield on cost = that income ÷ what you paid · prices from the latest market data.`,
    rows, search: r => r.symbol, empty: 'No holdings.', sort: [9, -1],
    filters: [['all', 'All holdings', () => true], ['pay', 'Pays a dividend', r => r.annual_dividend > 0], ['nopay', 'No dividend', r => !(r.annual_dividend > 0)], ['one', 'Looks like a one-off', r => r.one_off_suspect]],
    cols: [
      { h: 'Stock', txt: true, v: r => r.symbol, c: r => `<b class="stk">${ndEsc(r.symbol)}</b>${r.one_off_suspect ? ' <span class="neg" title="Yield above 12% of the price: probably a one-off or special dividend, do not count on it repeating">⚠ one-off?</span>' : ''}${r.price_source === 'paste' ? ' <span style="color:var(--text-muted)" title="Not in the IC universe: price is from your paste">(paste price)</span>' : ''}` },
      { h: 'Qty', num: true, v: r => r.qty, c: r => icNum(r.qty, 0) },
      { h: 'Avg cost', num: true, v: r => r.avg_cost, c: r => '₹' + icNum(r.avg_cost) },
      { h: 'Price', num: true, v: r => r.price, c: r => '₹' + icNum(r.price) },
      { h: '52W low (above it)', num: true, v: r => r.pct_above_low, c: r => r.low_52w_close != null ? '₹' + icNum(r.low_52w_close) + (r.pct_above_low != null ? ` <span class="${r.signal === 'ENTRY' ? 'pos' : r.pct_above_low <= 5 ? 'neg' : ''}" style="${r.signal === 'ENTRY' || r.pct_above_low <= 5 ? '' : 'color:var(--text-muted)'}">(${r.signal === 'ENTRY' ? '● new low' : r.pct_above_low.toFixed(1) + '%'})</span>` : '') : '—' },
      { h: 'Supertrend (days)', txt: true, v: r => r.flip_date || '', c: r => icStCell(r.colour, r.flip_date, H.market_data_date) },
      { h: 'Value', num: true, v: r => r.value, c: r => '₹' + icNum(r.value, 0) },
      { h: 'Gain / loss', num: true, v: r => r.unrealised_pct, c: r => r.unrealised_pct == null ? '—' : `<span class="${r.unrealised_pct >= 0 ? 'pos' : 'neg'}">${r.unrealised_pct >= 0 ? '+' : ''}${icNum(r.unrealised_pct, 1)}%</span>` },
      { h: 'Dividend / share', num: true, v: r => r.div_per_share, c: r => r.div_per_share ? '₹' + icNum(r.div_per_share) + (r.div_count_12m ? ` <span style="color:var(--text-muted)">(${r.div_count_12m}×)</span>` : '') : '—' },
      { h: 'Dividend / year', num: true, v: r => r.annual_dividend, c: r => r.annual_dividend > 0 ? `<b>₹${icNum(r.annual_dividend, 0)}</b>` : '—' },
      { h: 'Shares for ₹' + icL(r0.target_dividend_per_stock) + '/yr', num: true, v: r => r.target_shares, c: r => r.target_shares ? icNum(r.target_shares, 0) : '—' },
      { h: 'Shares to add', num: true, v: r => r.shares_to_add, c: r => r.target_shares ? (r.shares_to_add > 0 ? `<b>${icNum(r.shares_to_add, 0)}</b>` : '<span class="pos">reached</span>') : '—' },
      { h: 'Cost to add', num: true, v: r => r.cost_to_add, c: r => r.target_shares && r.shares_to_add > 0 ? '₹' + icNum(r.cost_to_add, 0) : '—' },
      { h: 'Yield on cost', num: true, v: r => r.yield_on_cost_pct, c: r => r.annual_dividend > 0 ? icNum(r.yield_on_cost_pct, 1) + '%' : '—' },
      { h: 'Yield on value', num: true, v: r => r.yield_on_value_pct, c: r => r.annual_dividend > 0 ? icNum(r.yield_on_value_pct, 1) + '%' : '—' },
      { h: 'Share of income', num: true, v: r => r.share_of_income_pct, c: r => r.annual_dividend > 0 ? icNum(r.share_of_income_pct, 1) + '%' : '—' },
      { h: 'Next ex-div (est.)', txt: true, v: r => r.next_exdiv_est, c: r => r.next_exdiv_est ? `<span style="white-space:nowrap">${ndFmtDate(r.next_exdiv_est)}</span>` : '—' },
    ],
  });
  return due + kpis + tbl;
}
// IC header freshness, same two lines and wording as ND / AZ (user, 2026-12-07: 'why is this inconsistent for IC'): Options data = the keyed IC positions, Indicator signals = the the price feed close
function icHeaderFresh(d, ccData) {
  const hf = document.getElementById('ws-fresh'); if (!hf || WS.id !== 'ic') return;
  const paint = cc => {
    const exp = ndExpectedSession(ndNowIst()), okM = !!d.market_data_date && d.market_data_date >= exp, pa = cc && (cc.positions || {}).fetched_at, okP = !!pa && String(pa).slice(0, 10) >= exp;
    hf.innerHTML = `<span class="${okP ? 'ok' : 'bad'}" title="Typed in from the IC positions screen (no broker feed for IC): only as fresh as the last paste">Options data as of ${pa ? (wsFmtT(pa, true) || '') + ' IST · ' + wsAgo(pa) : '— never keyed'}</span>`
      + `<span class="${okM ? 'ok' : 'bad'}" title="Prices, Supertrend and 52-week lows from the price feed">Indicator signals as of ${d.market_data_date ? ndFmtDate(d.market_data_date) : '?'} close</span>`;
  };
  const have = ccData || (WS.cc && WS.cc.ic);
  paint(have);
  if (!have) fetch(ccUrlFor('ic') + '?t=' + Date.now()).then(r => r.ok ? r.json() : null).then(c => { if (c && WS.id === 'ic') paint(c); }).catch(() => {});
}
const IC_ADD_RS = 20000;   // size of one add when a signal comes (user, 2026-12-05): whole shares, at least 1; once placed it holds for that week
function icRender(d) {
  const root = document.getElementById('ic-root'); if (!root) return;
  const S = d.stocks || [], R = d.rules || {}, tier = R.position_rs || 20000;
  const asof = document.getElementById('ic-asof');
  const asof2 = document.getElementById('ic-asof2');
  if (asof) { asof.textContent = 'Market data ' + ndFmtDate(d.market_data_date) + ' · built ' + (wsFmtT(d.generated_at, true) || '') + ' IST · ' + wsAgo(d.generated_at); icFreshPaint(asof, d.market_data_date); }
  if (asof2 && asof) { asof2.textContent = asof.textContent; icFreshPaint(asof2, d.market_data_date); }
  if (asof) asof.style.display = 'none'; if (asof2) asof2.style.display = 'none';   // IC uses the same two header lines as ND and AZ (user, 2026-12-07)
  icHeaderFresh(d);
  const entries = S.filter(s => s.signal === 'ENTRY'), cool = S.filter(s => s.signal === 'COOLDOWN');
  const near = S.filter(s => !s.short_history_days && s.pct_above_low != null && s.pct_above_low <= 10);
  const payers = S.filter(s => (s.div_ttm || 0) > 0 && s.div_yield_pct != null);
  const best = payers.slice().sort((a, b) => b.div_yield_pct - a.div_yield_pct)[0];
  const cost = entries.reduce((a, s) => a + (s.cost_at_signal || 0), 0);
  const kpis = a2Metrics([
    ['Entry signals today', entries.length, entries.length ? 'New 52-week closing low · ₹' + icNum(cost, 0) + ' to deploy' : 'No stock closed at a new 52-week low', entries.length ? 'pos' : ''],
    ['Universe', S.length, `${S.filter(s => s.has_options).length} have options · ${S.filter(s => (s.div_ttm || 0) > 0).length} pay a dividend`],
    ['Average yield', ((d.summary || {}).avg_yield_pct != null ? d.summary.avg_yield_pct + '%' : '—'), 'Trailing 12-month dividends ÷ price (stocks with history)'],
    ['Highest yield', best ? best.div_yield_pct + '%' : '—', best ? best.symbol + (best.div_yield_pct > 12 ? ' · check for a one-off dividend' : '') : '', best && best.div_yield_pct > 12 ? 'neg' : ''],
    ['Within 10% of a low', near.length, near.slice().sort((a, b) => a.pct_above_low - b.pct_above_low).slice(0, 3).map(s => s.symbol + ' +' + s.pct_above_low.toFixed(1) + '%').join(' · ') || 'None'],
  ]);
  // entry banner: the thing to act on, highlighted
  let banner;
  if (entries.length) {
    banner = `<div class="d2-panel" style="border:2px solid var(--green);background:var(--green-soft)"><div class="d2-panel-head"><div><div class="d2-title" style="color:var(--green)">ENTRY SIGNAL${entries.length > 1 ? 'S' : ''} · ${entries.length}</div>`
      + `<div class="d2-hint">Each stock closed at a new 52-week low: add a ₹${icNum(tier, 0)} position (at most once a week per stock). Averaging in at the bottom lifts the dividend yield.</div></div></div>`
      + `<div class="p2-scroll" tabindex="0"><table class="p2-table a2-t"><thead><tr><th class="txt">Stock</th><th class="num">Price</th><th class="num">Buy qty</th><th class="num">Cost</th><th class="num">Yield now</th><th class="num">Yield on the new cost</th><th class="txt">Last buy</th></tr></thead><tbody>`
      + entries.map(s => `<tr><td class="txt"><b class="stk">${ndEsc(s.symbol)}</b></td><td class="num">₹${icNum(s.price)}</td><td class="num">${s.qty_to_buy}</td><td class="num">₹${icNum(s.cost_at_signal, 0)}</td><td class="num">${s.div_yield_pct != null ? s.div_yield_pct + '%' : '—'}</td><td class="num">${s.div_ttm ? icNum(s.div_ttm / s.price * 100) + '%' : '—'}</td><td class="txt">${s.last_buy ? ndFmtDate(s.last_buy) : 'none recorded'}</td></tr>`).join('')
      + `</tbody></table></div>${cool.length ? `<div class="d2-edge-foot" style="border:0">In cooldown (recent recorded buy): ${cool.map(s => ndEsc(s.symbol)).join(', ')}</div>` : ''}</div>`;
  } else {
    const nearest = S.filter(s => !s.short_history_days).slice().sort((a, b) => a.pct_above_low - b.pct_above_low).slice(0, 5);
    banner = `<div class="d2-panel"><div class="d2-panel-head"><div><div class="d2-title">No entry signal today</div><div class="d2-hint">A signal needs a close at a new 52-week closing low. Nearest to one: `
      + nearest.map(s => `<b>${ndEsc(s.symbol)}</b> +${s.pct_above_low.toFixed(1)}%`).join(' · ') + `.</div></div></div></div>`;
  }
  const dueSoon = S.filter(s => s.next_exdiv_est).slice().sort((a, b) => a.next_exdiv_est.localeCompare(b.next_exdiv_est));
  const tbl = ccTbl('ic_uni', {
    title: 'Universe', hint: 'All stocks in the IC universe. ENTRY rows first. Yield = trailing 12-month dividends ÷ price; next ex-dividend is the same date a year later (an estimate). Prices are unadjusted closes.',
    rows: S, search: s => s.symbol, empty: 'No data.', sort: [2, 1], rowCls: s => s.signal === 'ENTRY' ? 'row-green' : '',
    group: s => s.signal === 'ENTRY' ? 'sig' : 'rest', groups: [{ key: 'sig', label: 'Entry signals today' }, { key: 'rest', label: 'Universe' }],
    filters: [['all', 'All stocks', () => true], ['entry', 'Entry signal', s => s.signal === 'ENTRY'], ['near', 'Within 10% of the low', s => !s.short_history_days && s.pct_above_low <= 10],
      ['div', 'Pays a dividend', s => (s.div_ttm || 0) > 0], ['opt', 'Has options', s => s.has_options], ['ex', 'Ex-dividend within 30 days', s => { const x = s.next_exdiv_est; return !!x && (new Date(x) - new Date()) / 86400000 <= 30; }]],
    cols: [
      { h: 'Stock', txt: true, v: s => s.symbol, c: s => `<b class="stk">${ndEsc(s.symbol)}</b>${s.feed_symbol && /\.BO$/.test(s.feed_symbol) ? ' <span title="Priced from BSE: the price feed has no NSE price" style="color:var(--text-muted)">(BSE)</span>' : ''}` },
      { h: 'Price', num: true, v: s => s.price, c: s => '₹' + icNum(s.price) },
      { h: '52w low (above it)', num: true, v: s => s.pct_above_low, c: s => s.low_52w_close != null ? '₹' + icNum(s.low_52w_close) + (s.pct_above_low != null ? ` <span class="${s.pct_above_low <= 5 ? 'neg' : ''}" style="${s.pct_above_low <= 5 ? '' : 'color:var(--text-muted)'}">(${s.pct_above_low.toFixed(1)}%)</span>` : '') : '—' },
      { h: 'Shares for ₹' + icL(IC_ADD_RS), num: true, v: s => s.price > 0 ? Math.max(1, Math.floor(IC_ADD_RS / s.price)) : null, c: s => { if (!(s.price > 0)) return '—'; const q = Math.max(1, Math.floor(IC_ADD_RS / s.price)); return `<span title="${q} × ₹${icNum(s.price)} = ₹${icNum(q * s.price, 0)}">${icNum(q, 0)}</span>`; } },
      { h: '% below high', num: true, v: s => s.pct_below_high, c: s => s.pct_below_high != null ? s.pct_below_high.toFixed(1) + '%' : '—' },
      { h: 'Yield', num: true, v: s => s.div_yield_pct, c: s => s.div_yield_pct == null ? '—' : (s.div_yield_pct > 12 ? `<span class="neg" title="Unusually high: check for a one-off or special dividend">${s.div_yield_pct}% ⚠</span>` : s.div_yield_pct + '%') },
      { h: 'Dividend / yr', num: true, v: s => s.div_ttm, c: s => s.div_ttm ? '₹' + icNum(s.div_ttm) + (s.div_count_12m ? ` <span style="color:var(--text-muted)">(${s.div_count_12m}×)</span>` : '') : '—' },
      { h: '₹/yr on ' + (tier >= 100000 ? '₹' + (tier / 100000) + 'L' : '₹' + (tier / 1000) + 'k'), num: true, v: s => s.div_yield_pct == null ? null : s.div_yield_pct * tier / 100, c: s => s.div_yield_pct == null ? '—' : '₹' + icNum(s.div_yield_pct * tier / 100, 0) },
      { h: 'Shares for ₹' + icL(R.target_dividend_per_stock_rs) + '/yr', num: true, v: s => s.div_ttm > 0 ? Math.ceil(R.target_dividend_per_stock_rs / s.div_ttm) : null, c: s => s.div_ttm > 0 ? icNum(Math.ceil(R.target_dividend_per_stock_rs / s.div_ttm), 0) : '—' },
      { h: 'Cost for ₹' + icL(R.target_dividend_per_stock_rs) + '/yr', num: true, v: s => s.div_ttm > 0 ? Math.ceil(R.target_dividend_per_stock_rs / s.div_ttm) * s.price : null, c: s => s.div_ttm > 0 ? '₹' + icNum(Math.ceil(R.target_dividend_per_stock_rs / s.div_ttm) * s.price, 0) : '—' },
      { h: 'Last ex-div', txt: true, v: s => s.last_exdiv, c: s => s.last_exdiv ? `<span style="white-space:nowrap">${ndFmtDate(s.last_exdiv)}${s.last_div_amount ? ` · ₹${icNum(s.last_div_amount)}` : ''}</span>` : '—' },
      { h: 'Next ex-div (est.)', txt: true, v: s => s.next_exdiv_est, c: s => s.next_exdiv_est ? `<span style="white-space:nowrap">${ndFmtDate(s.next_exdiv_est)}</span>` : '—' },
      { h: 'Supertrend (days)', txt: true, v: s => s.flip_date || '', c: s => icStCell(s.colour, s.flip_date, d.market_data_date) },
      { h: 'RSI', num: true, v: s => s.rsi, c: s => s.rsi == null ? '—' : s.rsi.toFixed(1) },
      { h: 'Options', txt: true, v: s => s.has_options ? 1 : 0, c: s => s.has_options ? 'Yes' + (s.lot ? ` <span style="color:var(--text-muted)">lot ${s.lot}</span>` : '') : '—' },
      { h: 'Signal', txt: true, v: s => s.signal === 'ENTRY' ? 0 : s.signal === 'COOLDOWN' ? 1 : 2, c: s => icSigPill(s) },
    ],
  });
  const cal = dueSoon.length ? a2Panel('Next ex-dividend dates', 'Estimates: last year\'s ex-dividend date moved forward. Confirm the real date before relying on it.',
    `<div class="p2-scroll" tabindex="0"><table class="p2-table a2-t"><thead><tr><th class="txt">Stock</th><th class="txt">Estimated ex-date</th><th class="num">In days</th><th class="num">Last amount</th><th class="num">Yield</th></tr></thead><tbody>`
    + dueSoon.slice(0, 8).map(s => { const n = Math.round((new Date(s.next_exdiv_est) - new Date()) / 86400000); return `<tr><td class="txt"><b class="stk">${ndEsc(s.symbol)}</b></td><td class="txt">${ndFmtDate(s.next_exdiv_est)}</td><td class="num">${n}</td><td class="num">${s.last_div_amount ? '₹' + icNum(s.last_div_amount) : '—'}</td><td class="num">${s.div_yield_pct != null ? s.div_yield_pct + '%' : '—'}</td></tr>`; }).join('')
    + '</tbody></table></div>') : '';
  const sm = d.summary || {};
  const notes = [];
  if ((sm.short_history || []).length) notes.push(`${sm.short_history.join(', ')}: too little price history on the price feed, so no 52-week low or signal`);
  if (S.some(s => /\.BO$/.test(s.feed_symbol || ''))) notes.push(`${S.filter(s => /\.BO$/.test(s.feed_symbol || '')).map(s => s.symbol).join(', ')}: priced from BSE (no NSE price on the price feed)`);
  if ((d.failed || []).length) notes.push('no data: ' + d.failed.join(', '));
  const foot = `<div class="d2-edge-foot" style="border:0">Signal rule: today's close is the lowest close of the last ${R.window_sessions || 252} sessions (unadjusted prices), one ₹${icNum(tier, 0)} add per stock per weekend refresh (trades are placed on weekends, from the latest snapshot). Source: the price feed (daily bars and dividend history)${notes.length ? ' · ' + ndEsc(notes.join(' · ')) : ''}. Holdings and tradebook uploads are not connected yet, so positions and the weekly cooldown are not tracked automatically.</div>`;
  root.innerHTML = '<div id="ic-chart-alert"></div>' + icHoldingsBlock(window._icH) + (entries.length ? banner : '');   // Dashboard: holdings and dividends, plus the green entry banner when there is a signal
  const uroot = document.getElementById('ic-uni-root');
  if (uroot) uroot.innerHTML = (entries.length ? '' : banner) + kpis + tbl + cal + foot;   // Universe tab
  fetch('ic-live/data/ha_chart_asof.json?t=' + Date.now()).then(r => r.ok ? r.json() : null).catch(() => null).then(j => { const a = ccChartAlert(j && j.as_of), el = document.getElementById('ic-chart-alert'); if (el && a) el.innerHTML = `<div class="nd-stale" role="alert" style="padding:8px 14px;margin-bottom:10px;font-size:12.5px"><b>⚠ ${ndEsc(a.title)}</b> <span style="color:var(--text-secondary)">${ndEsc(a.text)} Run <code>/ic-refresh</code> after the close.</span></div>`; });
  if (CC_T.ic_hold) ccTblApply('ic_hold');
  ccTblApply('ic_uni');
  icToday();   // the Today queue (js/10-today.js)
}

// Header ↻ — refresh whatever the active workspace/page is showing
async function wsRefresh() {
  if (window._strategy === 'fno') return refreshFnoData();
  if (WS.id === 'mc') {   // MC reads its own universe file
    try { window._mc = null; await mcEnsure(); if (typeof showToast === 'function') showToast('Refreshed MC data', 'green'); }
    catch (e) { if (typeof showToast === 'function') showToast('Refresh failed: ' + e.message, 'red'); }
    return;
  }
  if (WS.id === 'ic') {   // IC reads its own JSON files (no broker snapshot adapter)
    const c = wsActivePageId();
    try { if (c === 'covcall') await ccRefresh(true); else { await icLoad(true); icEnsure(); } if (typeof showToast === 'function') showToast('Refreshed IC data', 'green'); }
    catch (e) { if (typeof showToast === 'function') showToast('Refresh failed: ' + e.message, 'red'); }
    return;
  }
  const cur = wsActivePageId(), ws = WORKSPACES[WS.id];
  if (WS_ADAPTERS[WS.id] && cur && cur !== 'config' && ws.pages[wsPageKey(cur)]) {
    try {
      await wsLoad(WS.id, true);
      if (cur === 'dashboard') d2Ensure(); else if (cur === 'performance') p2Ensure(); else if (cur === 'analysis') a2Ensure(); else if (cur === 'ndlive') ndLiveEnsure(); else if (cur === 'covcall') ccRefresh(true);
      if (typeof showToast === 'function') showToast('Refreshed ' + ws.label + ' data', 'green');
    } catch (e) { if (typeof showToast === 'function') showToast('Refresh failed: ' + e.message, 'red'); }
  } else if (wsHasPage(WS.id, 'sheet')) {   // the legacy sheet tab is hidden (user, 2026-12-26), so a Config-tab refresh no longer calls it
    refreshData();
  }
}

