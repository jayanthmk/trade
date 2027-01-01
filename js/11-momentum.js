// ── MOMENTUM INVESTING (user 2026-12-28): AZ, ND and MC each get one tab with Universe, Open positions and Performance ──
// One shared page, parametrised by the current workspace; every file it reads sits in that workspace's own folder:
//   <ws>-live/data/mom_rank.json (scripts/mom_rank.py: the ranking, the suggested portfolio, MOM sizing),
//   <ws>-live/data/mom_perf.json (scripts/mom_perf.py: the backtest statistics), <ws>-live/data/holdings_snapshot.json (the MCP pull of the last refresh).
// Information only: nothing is placed and no other page, signal or guardrail reads these files.
const momSt = { lt: 'overview', tab: 'positions', scen: 'pit', q: '', sector: 'all', sort: 'rank', dir: 1, show: 'all', hs: 'symbol', hd: 1 };
const momCache = {};
const momInr = n => n == null ? '—' : '₹' + Math.round(n).toLocaleString('en-IN');
const momSigned = n => n == null ? '—' : (n >= 0 ? '+' : '−') + '₹' + Math.abs(Math.round(n)).toLocaleString('en-IN');
const momPct = (n, d) => n == null ? '—' : (n >= 0 ? '+' : '−') + Math.abs(n).toFixed(d == null ? 1 : d) + '%';
const momCol = n => n == null ? '' : n > 0 ? 'color:var(--green)' : n < 0 ? 'color:var(--red)' : '';
function momCr(n) { const a = Math.abs(n); return (n < 0 ? '−' : '') + '₹' + (a >= 1e7 ? (a / 1e7).toFixed(2) + ' Cr' : a >= 1e5 ? (a / 1e5).toFixed(2) + ' L' : Math.round(a).toLocaleString('en-IN')); }
const momWs = () => WS.id;
const momUrl = (ws, f) => ws + '-live/data/' + f;
async function momJson(url) { try { const r = await fetch(url + '?t=' + Date.now()); return r.ok ? await r.json() : null; } catch (e) { return null; } }

// ---- calendar: last trading day of the month, next session, the rebalance-week alert ----
function momTodayIst() { const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()); return new Date(p + 'T00:00:00Z'); }
const momIso = d => d.toISOString().slice(0, 10);
const momAdd = (d, n) => new Date(d.getTime() + n * 864e5);
function momIsOff(d, hol) { const w = d.getUTCDay(); return w === 0 || w === 6 || hol.has(momIso(d)); }
function momLastTradingDay(y, m, hol) { let d = new Date(Date.UTC(y, m + 1, 0)); while (momIsOff(d, hol)) d = momAdd(d, -1); return d; }
function momNextSession(d, hol) { let n = momAdd(d, 1); while (momIsOff(n, hol)) n = momAdd(n, 1); return n; }
const momDay = d => d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
function momRebal(hol) {
  const t = momTodayIst(); let last = momLastTradingDay(t.getUTCFullYear(), t.getUTCMonth(), hol);
  if (t > last) last = momLastTradingDay(t.getUTCFullYear(), t.getUTCMonth() + 1, hol);
  const days = Math.round((last - t) / 864e5);
  return { today: t, last, days, week: days <= 6, order: momNextSession(last, hol) };
}
// MC runs the weekly 12-month ROC rule (user 2026-12-29): rank on Thursday's close (last trading day up to Thursday), sell and replacement-buy orders placed for Friday's open (user 2026-12-30)
function momRebalWeek(hol) {
  const t = momTodayIst(), wd = t.getUTCDay(), toFri = wd <= 4 ? 4 - wd : 11 - wd;   // days to Thursday
  const lastOf = fri => { let d = fri; while (momIsOff(d, hol)) d = momAdd(d, -1); return d; };
  let last = lastOf(momAdd(t, toFri)), order = momNextSession(last, hol), placing = false;
  if (t > last) { if (t <= order) placing = true; else { last = lastOf(momAdd(t, toFri + 7)); order = momNextSession(last, hol); } }
  const days = Math.round((last - t) / 864e5);
  return { today: t, last, days, week: placing || days === 0, placing, weekly: true, order };
}
const momRb = hol => momWs() === 'mc' ? momRebalWeek(hol) : momRebal(hol);
function momAlertHtml(rb, rank) {
  if (rb.weekly) {
    const asof = rank ? ndFmtDate(rank.as_of) : '', fresh = rank && rank.as_of >= momIso(rb.last);
    if (rb.placing) return '<div class="mom-alert mom-alert-on" role="status"><b>● Place the sell and buy orders for ' + momDay(rb.order) + ' open</b><span>' + (fresh ? 'Ranked on the close of ' + momDay(rb.last) + '. Place the after-market orders listed under Open positions now.' : 'Ranking is from ' + asof + ', not the close of ' + momDay(rb.last) + '. Once the backtester has published it run python scripts/mom_rank.py --broker mc --rule roc, then place the orders.') + '</span></div>';
    if (rb.days === 0) return '<div class="mom-alert mom-alert-on" role="status"><b>● Weekly rebalance day: rank after today\'s close (Thursday)</b><span>Run python scripts/mom_rank.py --broker mc --rule roc once the backtester has published the close; place the sell and buy orders for ' + momDay(rb.order) + ' open.</span></div>';
    return '<div class="mom-alert" role="status"><b>Next weekly rebalance ' + momDay(rb.last) + ' (' + rb.days + ' day' + (rb.days > 1 ? 's' : '') + ')</b><span>Rank on that day\'s close (Thursday), orders for ' + momDay(rb.order) + ' open. This view is as of ' + (asof || 'the last ranking') + '.</span></div>';
  }
  const final = rank && rank.as_of >= momIso(rb.last), asof = rank ? ndFmtDate(rank.as_of) : '';
  let cls = '', head, body;
  if (rb.days === 0) { cls = 'mom-alert-on'; head = 'Rebalance day: rank after today\'s close'; body = 'Run /mom-rank once the backtester has published the close. Orders go in at the close of ' + momDay(rb.order) + '.'; }
  else if (rb.week) { cls = 'mom-alert-on'; head = 'Rebalance week: ' + rb.days + ' day' + (rb.days > 1 ? 's' : '') + ' to go'; body = 'Rank on the last trading day, ' + momDay(rb.last) + ', after the close; place the orders at the ' + (rb.weekly ? 'open' : 'close') + ' of ' + momDay(rb.order) + '. The ranking you see is an interim view' + (asof ? ' as of ' + asof : '') + ' until then.'; }
  else { head = 'Next rebalance ' + momDay(rb.last) + ' (' + rb.days + ' days)'; body = 'Rank on that day\'s close, orders at the ' + (rb.weekly ? 'open' : 'close') + ' of ' + momDay(rb.order) + '. Between month-ends nothing is due; this view is as of ' + (asof || 'the last ranking') + '.'; }
  return '<div class="mom-alert ' + cls + '" role="status"><b>' + (rb.week ? '● ' : '') + ndEsc(head) + '</b><span>' + ndEsc(body) + (rb.week && rank && !final ? '' : '') + '</span></div>';
}

// ---- data ----
// CMP of a MOM stock (user 2026-12-29): the price pulled by the last workspace refresh (mom_live_prices.json) when it is newer than the ranking's close, else the ranking's last close
function momLimit(px) { return px == null ? '—' : (Math.round(px * 1.01 / 0.05) * 0.05).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }   // buy limit = CMP + 1%, to the 0.05 tick (user 2026-12-31)
function momPx(c, sym, row) { const L = c.live, p = L && L.prices && L.prices[sym]; return p != null && L.fetched_at && (L.price_date || L.fetched_at.slice(0, 10)) >= ((c.rank || {}).as_of || '') ? p : (row ? row.close : null); }
// Watch stocks (user 2026-12-30): they stay ranked and in the buy list; the tag and the reason are highlighted wherever the stock appears
// Under 900px the Name column is hidden and the name sits under the symbol instead (user 2026-12-31 UI review: the 10-column table overflowed on a tablet)
const momSub = n => n ? '<small class="mom-sub">' + ndEsc(n) + '</small>' : '';
const momWatch = r => r && r.watch ? ' <span class="mom-tag mom-watch" title="' + ndEsc('Watch: ' + r.watch) + '">WATCH</span>' : '';
const momPxNote = c => c.live && c.live.fetched_at ? 'live prices of ' + ndFmtDate(c.live.fetched_at.slice(0, 10)) + ' ' + c.live.fetched_at.slice(11, 16) + ' IST' : 'closes of ' + ndFmtDate((c.rank || {}).as_of) + ', no refresh price yet';
// Frozen plan (user 2026-12-31): between rebalance days the Suggested portfolio and the Rebalance list show the plan ranked on the last rebalance day (R.plan), not the daily ranking
function momPlan(R) {
  const p = R.plan;
  if (!p || R.rebalance_day) return R;
  return Object.assign({}, R, { as_of: p.as_of, suggested: p.suggested || [], buy: p.buy || [], sell: p.sell || [], sleeve: Object.assign({}, R.sleeve, p.sleeve), plan_frozen: true });
}
// MC reads its own weekly ROC ranking (mom_rank_roc.json) and gets it in the same shape as the RSI file, so the tabs below share their code; R.mode === 'roc' switches the labels
function momNormRoc(j) {
  if (!j) return null;
  const R = Object.assign({}, j); R.mode = 'roc'; R.universe = j.rule.universe; R.rebalance_day = j.week_end;
  const mp = r => Object.assign({}, r, { score: r.roc12_pct });
  R.table = (j.table || []).map(mp); R.suggested = (j.suggested || []).map(mp); R.buy = (j.buy || []).map(mp);
  if (j.plan) R.plan = Object.assign({}, j.plan, { suggested: (j.plan.suggested || []).map(mp), buy: (j.plan.buy || []).map(mp) });
  R.sleeve = Object.assign({}, j.sleeve, { slot_pct: 100 / j.sleeve.positions, deployed_pct: j.sleeve.capital ? Math.round(1000 * j.sleeve.deployed_rs / j.sleeve.capital) / 10 : 0 });
  return R;
}
async function momLoad(ws) {
  const c = momCache[ws] = momCache[ws] || {};
  const [rank, perf, hold, hol, live, ledger] = await Promise.all([(ws === 'mc' ? momJson(momUrl(ws, 'mom_rank_roc.json')).then(momNormRoc) : momJson(momUrl(ws, 'mom_rank.json'))), momJson(momUrl(ws, 'mom_perf.json')), momJson(momUrl(ws, 'holdings_snapshot.json')), c.hol ? Promise.resolve(c.hol) : momJson('market-data/nse_holidays.json'), momJson(momUrl(ws, 'mom_live_prices.json')), momJson(momUrl(ws, 'mom_ledger.json'))]);
  Object.assign(c, { rank, perf, hold, hol, live, ledger, loaded: Date.now() });
  return c;
}
async function momEnsure() {
  const root = document.getElementById('mom-root'); if (!root) return;
  const ws = momWs(), label = WORKSPACES[ws].label;
  const ey = document.getElementById('mom-eyebrow'); if (ey) ey.innerHTML = 'Momentum Investing · <span>' + label + '</span> workspace';
  if (!momCache[ws] || !momCache[ws].loaded) root.innerHTML = '<div class="a2-pending">Loading the momentum ranking…</div>';
  await momLoad(ws);
  if (momWs() !== ws) return;   // the workspace was switched while loading
  momRender();
}
function momTab(t) { momSt.tab = t; momRender(); }
// Day change (user 2026-12-31): rank on the previous ranking day minus rank now; up (positive) is better
const momDcCell = (dc, prevAs) => '<td style="' + (dc == null ? '' : momCol(dc)) + '" title="' + (dc == null ? 'No earlier ranking to compare with yet' : 'Rank on ' + ndEsc(prevAs || 'the previous ranking day') + ' minus rank now') + '">' + (dc == null ? '—' : dc > 0 ? '▲' + dc : dc < 0 ? '▼' + (-dc) : '0') + '</td>';
// Stale stamp (user 2026-12-31): amber when the data is older than the last finished trading session (IST; a session counts from 16:00 IST)
function momStale(isoDate) {
  if (!isoDate) return false;
  const hol = new Set(((window._momHol || {}).holidays) || []), n = new Date(Date.now() + 5.5 * 3600e3), ist = n.toISOString(), today = ist.slice(0, 10), after = +ist.slice(11, 13) >= 16;
  const trading = d => { const w = new Date(d + 'T00:00:00Z').getUTCDay(); return w !== 0 && w !== 6 && !hol.has(d); };
  let d = today; if (!(after && trading(d))) { do { d = new Date(new Date(d + 'T00:00:00Z').getTime() - 864e5).toISOString().slice(0, 10); } while (!trading(d)); }
  return isoDate.slice(0, 10) < d;
}
// MC (user 2026-12-31): the four momentum views are top-level tabs beside Dashboard, in this order; ND and AZ keep one Momentum Investing tab with the same four views inside
function mcMomTab(t, btn) { momSt.tab = t; showPage('momentum', btn); }
const MOM_TABS = [['positions', 'Open positions'], ['suggested', 'Suggested portfolio'], ['performance', 'Performance'], ['universe', 'Universe']];
function momRender() {
  const ws = momWs(), c = momCache[ws], root = document.getElementById('mom-root'); if (!root || !c) return;
  const tabs = MOM_TABS, top = ws === 'mc';
  const hol = new Set(((c.hol || {}).holidays) || []), rb = momRb(hol);
  let body;
  if (!c.rank) body = '<div class="a2-pending"><b>No ranking file for ' + ndEsc(WORKSPACES[ws].label) + ' yet.</b><br>' + (ws === 'mc' ? 'Run python scripts/mom_rank.py --broker mc --rule roc to write ' + ndEsc(momUrl(ws, 'mom_rank_roc.json')) : 'Run /mom-rank to write ' + ndEsc(momUrl(ws, 'mom_rank.json'))) + '.</div>';
  else body = momSt.tab === 'universe' || momSt.tab === 'suggested' ? momUniverse(c, rb, momSt.tab) : momSt.tab === 'positions' ? momPositions(c, rb, hol) : momPerformance(c);
  if (top) {   // MC: no inner strip, the page title is the tab's name and the top bar follows the tab
    const nm = (tabs.find(x => x[0] === momSt.tab) || tabs[0])[1], h1 = document.querySelector('#page-momentum h1'), ey = document.getElementById('mom-eyebrow'), sub = document.querySelector('#page-momentum .d2-sub');
    if (h1) h1.textContent = nm; if (ey) ey.textContent = 'Microcap · MC workspace'; if (sub) sub.textContent = 'Weekly 12-month ROC: rank on Thursday\'s close, orders for Friday\'s open · hold the top 20 at equal weight · sell below rank 40. Information only: nothing is placed.';
    document.querySelectorAll('.app-header .nav-tab').forEach(x => x.classList.toggle('active', x.dataset.mt === momSt.tab));
  }
  root.innerHTML = (top ? '' : '<div class="ndm-tabs" role="tablist" style="margin-bottom:12px">' + tabs.map(t => '<button class="ndm-tab' + (momSt.tab === t[0] ? ' active' : '') + '" role="tab" aria-selected="' + (momSt.tab === t[0]) + '" onclick="momTab(\'' + t[0] + '\')">' + t[1] + '</button>').join('') + '</div>')
    + (typeof n500Html === 'function' ? n500Html() : '') + (c.rank ? momAlertHtml(rb, c.rank) : '') + body;
  momNavBadge(rb);
}
function momNavBadge(rb) {
  const b = document.querySelector('.app-header .nav-tab[data-page="momentum"]'), bp = document.querySelector('.app-header .mc-mom-tab[data-mt="positions"]'); if (!b) return;
  if (bp) bp.classList.toggle('mom-nav-alert', !!rb.week);
  b.classList.toggle('mom-nav-alert', !!rb.week);
  b.title = rb.week ? 'Rebalance week: rank on ' + momDay(rb.last) : 'Next rebalance ' + momDay(rb.last);
}
// the badge is set from the calendar alone, so it shows before the tab is opened (holidays file is tiny)
async function momNavInit() {
  if (!wsHasPage(WS.id, 'momentum')) { const b = document.querySelector('.app-header .nav-tab[data-page="momentum"]'); if (b) b.classList.remove('mom-nav-alert'); return; }
  if (!window._momHol) window._momHol = (await momJson('market-data/nse_holidays.json')) || {};
  momNavBadge(momRb(new Set(window._momHol.holidays || [])));
}

// ---- Universe tab ----
function momSort(k) { if (momSt.sort === k) momSt.dir = -momSt.dir; else { momSt.sort = k; momSt.dir = (k === 'symbol' || k === 'name' || k === 'sector') ? 1 : (k === 'rank' ? 1 : -1); } momRender(); }
function momUniverse(c, rb, part) {   // part 'suggested' = the Suggested portfolio sub tab (user 2026-12-31: moved out of Universe); anything else = Universe
  const R = c.rank, sl = R.sleeve || {}, tb = R.table || [], rule = R.rule || {};
  const kpi = (l, v, sub) => '<div class="d2-kpi"><div class="d2-label">' + l + '</div><div class="d2-value">' + v + '</div>' + (sub ? '<div class="d2-note">' + sub + '</div>' : '') + '</div>';
  const kp = '<div class="d2-kpis">' + kpi('Universe', R.universe_size.toLocaleString('en-IN'), ndEsc(R.universe)) + kpi('Ranked', R.ranked.toLocaleString('en-IN'), (R.universe_size - R.ranked) + (R.mode === 'roc' ? ' not ranked: history under about 1 year and 3 months, a price-file gap, stale, not plain EQ or flagged · ' : ' left out: under ' + rule.min_closes + ' closes or stale · ') + R.tradable.toLocaleString('en-IN') + ' pass ₹' + rule.min_traded_cr + ' Cr a day') + kpi('Ranked as of', ndFmtDate(R.as_of), R.mode === 'roc' ? (R.rebalance_day ? 'week-end: final' : 'interim look, not a week-end') : (R.rebalance_day ? 'month-end: final' : 'interim look, not a month-end'))
    + kpi('MOM value', momCr(sl.capital), sl.positions + ' positions · ' + sl.slot_pct + '% = ' + momInr(sl.slot_rs) + ' each' + (sl.base && sl.base !== sl.capital ? ' · started at ' + momCr(sl.base) : '')) + kpi('Deployed if bought now', sl.deployed_pct + '%', momInr(sl.deployed_rs) + ' · cash ' + momInr(sl.cash_rs)) + '</div>';
  // suggested portfolio
  const RP = momPlan(R), slp = RP.sleeve || sl, sg = RP.suggested || [];
  const sgRows = sg.map((s, i) => '<tr><td class="txt">' + (i + 1) + '</td><td class="txt"><b class="stk">' + ndEsc(s.symbol) + '</b>' + momWatch(s) + momSub(s.name) + '</td><td class="txt mom-nm">' + ndEsc(s.name) + '</td><td class="txt">' + ndEsc(s.sector) + '</td><td>' + s.rank + '</td><td><b>' + s.score.toFixed(1) + (R.mode === 'roc' ? '%' : '') + '</b></td><td>' + s.close.toLocaleString('en-IN') + '</td><td>' + (s.qty || '<span style="color:var(--red)" title="One share costs more than the 5% slot">0</span>') + '</td><td><b>' + momLimit(momPx(c, s.symbol, s)) + '</b></td><td>' + momInr(s.value) + '</td><td>' + s.weight_pct.toFixed(1) + '%</td></tr>').join('');
  const sgTot = '<tr style="font-weight:600"><td></td><td class="txt">Total</td><td></td><td></td><td></td><td></td><td></td><td>' + sg.reduce((a, s) => a + s.qty, 0).toLocaleString('en-IN') + '</td><td></td><td>' + momInr(slp.deployed_rs) + '</td><td>' + slp.deployed_pct + '%</td></tr>';
  const sgHtml = '<section class="d2-panel" style="margin-bottom:13px"><div class="d2-panel-head"><div><div class="d2-title">Suggested portfolio · ' + ndEsc(R.mode === 'roc' ? 'week of ' + ndFmtDate(RP.as_of) : new Date(RP.as_of + 'T00:00:00Z').toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })) + '</div><div class="d2-hint">Top ' + rule.hold + ' by ' + (R.mode === 'roc' ? '12-month ROC' : 'average RSI') + ', equal weight: ' + slp.slot_pct + '% of the ' + momCr(slp.capital) + ' base = ' + momInr(slp.slot_rs) + ' a stock, whole shares at the last close'
    + (RP.plan_frozen ? ' · plan ranked on ' + ndFmtDate(RP.as_of) + ', fixed until the next rebalance; today\'s ranks are in the Universe tab' : '') + '</div></div></div><div style="overflow-x:auto"><table class="a2-t"><thead><tr><th class="txt">#</th><th class="txt">Stock</th><th class="txt mom-nm">Name</th><th class="txt">Sector</th><th>Rank</th><th>' + (R.mode === 'roc' ? 'ROC 12m' : 'Avg RSI') + '</th><th>CMP (₹)</th><th>Qty</th><th title="Place the buy as a limit order at CMP + 1% (rounded to the 0.05 tick)">Limit (CMP +1%)</th><th>Value</th><th>Weight</th></tr></thead><tbody>' + sgRows + sgTot + '</tbody></table></div></section>';
  // universe table
  const q = momSt.q.trim().toUpperCase(), sectors = [...new Set(tb.map(r => r.sector).filter(Boolean))].sort();
  let rows = tb.filter(r => (momSt.sector === 'all' || r.sector === momSt.sector) && (!q || r.symbol.includes(q) || (r.name || '').toUpperCase().includes(q)) && (momSt.show === 'all' || (momSt.show === 'top' && r.rank != null && r.rank <= rule.hold) || (momSt.show === 'buffer' && r.rank != null && r.rank > rule.hold && r.rank <= rule.sell_below_rank) || (momSt.show === 'illiquid' && r.rank == null)));
  rows.forEach(r => { r.dc = (r.prev_rank != null && r.rank != null) ? r.prev_rank - r.rank : null; });
  const k = momSt.sort, dir = momSt.dir;
  const kv = r => (r[k] == null ? 1e9 : r[k]);
  rows = rows.slice().sort((a, b) => (typeof a[k] === 'string' ? a[k].localeCompare(b[k]) : (kv(a) - kv(b))) * dir);
  const th = (key, label, left, cls) => '<th' + (left ? ' class="txt' + (cls ? ' ' + cls : '') + '"' : '') + ' onclick="momSort(\'' + key + '\')" style="cursor:pointer">' + label + (momSt.sort === key ? (momSt.dir < 0 ? ' ▼' : ' ▲') : '') + '</th>';
  const roc = R.mode === 'roc', rc = v => '<span style="' + (v > 0 ? 'color:var(--green)' : v < 0 ? 'color:var(--red)' : '') + '">' + (v > 0 ? '+' : '') + v.toFixed(0) + '%</span>', rs = v => '<span style="' + (v >= 60 ? 'color:var(--green)' : v < 45 ? 'color:var(--red)' : '') + '">' + v.toFixed(1) + '</span>';
  const hasFlags = rows.some(r => r.watch);   // Flags column (user 2026-12-31, static universes): every screen the script no longer applies shows here
  const body = rows.map(r => '<tr' + (r.rank == null ? ' style="opacity:.55" title="Under ₹' + rule.min_traded_cr + ' Cr a day: ranked by ' + (roc ? 'ROC' : 'RSI') + ' but skipped"' : r.rank <= rule.hold ? ' class="mom-top"' : r.rank <= rule.sell_below_rank ? ' class="mom-buf"' : '') + '><td>' + (r.rank == null ? '–' : r.rank) + '</td>' + momDcCell(r.dc, R.prev_as_of) + '<td class="txt"><b class="stk">' + ndEsc(r.symbol) + '</b>' + momWatch(r) + (r.held ? ' <span class="mom-tag" title="Recorded as held in this MOM portfolio">held</span>' : '') + momSub(r.name) + '</td><td class="txt mom-nm">' + ndEsc(r.name) + '</td><td class="txt">' + ndEsc(r.sector) + '</td><td>' + r.close.toLocaleString('en-IN') + '</td>' + (roc ? '<td><b>' + rc(r.score) + '</b></td><td>' + (r.mcap_cr ? Math.round(r.mcap_cr).toLocaleString('en-IN') : '10,000+') + '</td>' : '<td>' + rs(r.rsi63) + '</td><td>' + rs(r.rsi126) + '</td><td>' + rs(r.rsi252) + '</td><td><b>' + r.score.toFixed(1) + '</b></td>') + '<td>' + r.tv_cr.toLocaleString('en-IN', { maximumFractionDigits: 1 }) + '</td>' + (hasFlags ? '<td class="txt mom-nm" style="white-space:normal;min-width:150px;font-size:11px">' + ndEsc(r.watch || '') + '</td>' : '') + '</tr>').join('');
  const flt = '<div style="display:flex;gap:8px;flex-wrap:wrap;margin:8px 0;align-items:center"><input id="mom-q" type="search" aria-label="Search symbol or name" placeholder="Search symbol or name" value="' + ndEsc(momSt.q) + '" oninput="momSt.q=this.value;momRender();momRefocus()" style="padding:6px 10px;min-width:200px"> '
    + '<select aria-label="Sector" onchange="momSt.sector=this.value;momRender()"><option value="all">All sectors</option>' + sectors.map(s => '<option' + (momSt.sector === s ? ' selected' : '') + '>' + ndEsc(s) + '</option>').join('') + '</select> '
    + '<select aria-label="Rank band" onchange="momSt.show=this.value;momRender()">' + [['all', 'All ranks'], ['top', 'Top ' + rule.hold + ' (buy zone)'], ['buffer', 'Rank ' + (rule.hold + 1) + ' to ' + rule.sell_below_rank + ' (held, not bought)'], ['illiquid', 'Under ₹' + rule.min_traded_cr + ' Cr a day (skipped)']].map(o => '<option value="' + o[0] + '"' + (momSt.show === o[0] ? ' selected' : '') + '>' + o[1] + '</option>').join('') + '</select>'
    + '<span style="opacity:.7;font-size:12px">' + rows.length.toLocaleString('en-IN') + ' shown</span></div>';
  const uni = '<section class="d2-panel"><div class="d2-panel-head"><div><div class="d2-title">Universe · ranked by ' + (roc ? '12-month ROC' : 'average RSI') + '</div><div class="d2-hint"><b>Last updated ' + (R.generated_at ? (wsFmtT(R.generated_at, true) || '') + ' IST · ' + wsAgo(R.generated_at) : 'unknown') + '</b> · ranked on the ' + ndFmtDate(R.as_of) + ' close. ' + (roc ? 'ROC 12m is the close against the close 252 sessions earlier; weekly rebalance. Mcap is today\'s market cap (10,000+ = Nifty 500 or F&amp;O member, above ₹10,000 Cr). ' : 'RSI 3m, 6m and 12m are Wilder RSI over 63, 126 and 252 sessions; the rank uses their average. ') + 'Green rows = buy zone (top ' + rule.hold + '), amber = kept if held (to rank ' + rule.sell_below_rank + '), a holding below ' + rule.sell_below_rank + ' is sold. Greyed rows trade under ₹' + rule.min_traded_cr + ' Cr a day: the rank shown counts liquid stocks only, and an illiquid holding is sold.</div></div></div>' + flt
    + '<div style="overflow:auto;max-height:560px" tabindex="0" role="region" aria-label="Ranked universe table, scrollable"><table class="a2-t mom-sticky"><thead><tr>' + th('rank', 'Rank') + th('dc', 'Day chg') + th('symbol', 'Stock', 1) + th('name', 'Name', 1, 'mom-nm') + th('sector', 'Sector', 1) + th('close', 'CMP (₹)') + (roc ? th('score', 'ROC 12m') + th('mcap_cr', 'Mcap ₹ Cr') : th('rsi63', 'RSI 3m') + th('rsi126', 'RSI 6m') + th('rsi252', 'RSI 12m') + th('score', 'Avg RSI')) + th('tv_cr', '₹ Cr/day') + (hasFlags ? '<th class="txt">Flags</th>' : '') + '</tr></thead><tbody>' + body + '</tbody></table></div></section>';
  const wl = R.watch || [];
  const wlHtml = wl.length ? '<section class="d2-panel" style="margin-bottom:13px"><div class="d2-panel-head"><div><div class="d2-title">Watch list</div><div class="d2-sub">These stay in the ranking and can be bought. Read the reason and decide; to exclude one, mark it exclude in red_flags.json.</div></div></div><div style="overflow-x:auto"><table class="a2-t"><thead><tr><th class="txt">Stock</th><th>Rank</th><th class="txt">Held</th><th class="txt">Reason</th><th class="txt">Checked</th></tr></thead><tbody>' + wl.map(w => '<tr><td class="txt"><b class="stk">' + ndEsc(w.symbol) + '</b> <span class="mom-tag mom-watch">WATCH</span></td><td>' + (w.rank == null ? '–' : w.rank) + '</td><td class="txt">' + (w.held ? 'yes' : '') + '</td><td class="txt"><span class="mom-watch-reason">' + ndEsc(w.reason) + '</span></td><td class="txt">' + (w.checked ? ndFmtDate(w.checked) : '') + '</td></tr>').join('') + '</tbody></table></div></section>' : '';
  return part === 'suggested' ? kp + sgHtml : kp + wlHtml + uni;
}
function momRefocus() { const i = document.getElementById('mom-q'); if (i) { i.focus(); try { const n = i.value.length; i.setSelectionRange(n, n); } catch (e) {} } }

// ---- Open positions tab ----
function momHSort(k) { if (momSt.hs === k) momSt.hd = -momSt.hd; else { momSt.hs = k; momSt.hd = (k === 'symbol' || k === 'sector' || k === 'entry' || k === 'rank' || k === 'act') ? 1 : -1; } momRender(); }
function momPositions(c, rb, hol) {
  const R = c.rank, rule = R.rule || {}, sl = R.sleeve || {}, tb = {}; (R.table || []).forEach(r => tb[r.symbol] = r);
  const H = ((c.hold || {}).holdings || []), hmap = {}; H.forEach(h => hmap[h.symbol] = h);
  const held = R.held || [], SP = R.sleeve_positions || {};
  const sellMap = {}; (R.sell || []).forEach(s => sellMap[s.symbol] = s);
  const sb = rule.sell_below_rank || 40, hd = rule.hold || 20;
  // one record per holding, so the table can be sorted on any column (user 2026-12-31)
  const recs = held.map(s => { const h = hmap[s], t = tb[s], sp = SP[s], qty = sp ? sp.qty : (h ? h.qty : null), avg = sp && sp.avg_cost != null ? sp.avg_cost : (h ? h.avg_cost : null), cmp = momPx(c, s, t);
    const er = sp && sp.entry_rank != null ? sp.entry_rank : null, rk = t ? t.rank : null;
    return { s, t, sp, qty, avg, cmp, er, rk, sector: t ? t.sector || '' : '', sell: sellMap[s], score: t ? t.score : null,
      pl: (qty != null && avg != null && cmp != null) ? (cmp - avg) * qty : null, plp: (avg && cmp != null) ? 100 * (cmp / avg - 1) : null,
      mv: (er != null && rk != null) ? er - rk : null, dc: (t && t.prev_rank != null && rk != null) ? t.prev_rank - rk : null,
      // colour: red = out of the top 40 (sell zone or unranked); yellow = slipped from the rank it was bought at but still inside 40; green = kept or improved its buy rank (no entry rank on record: inside the top 20)
      st: (rk == null || rk > sb) ? 'out' : (er != null ? rk <= er : rk <= hd) ? 'up' : 'slip' }; });
  const hk = momSt.hs, hdir = momSt.hd, sv = { symbol: r => r.s, sector: r => r.sector, qty: r => r.qty, avg: r => r.avg, cmp: r => r.cmp, pl: r => r.pl, plp: r => r.plp, entry: r => r.er, rank: r => r.rk, dc: r => r.dc, mv: r => r.mv, score: r => r.score, act: r => (r.sell ? 0 : 1) }[hk] || (r => r.s);
  recs.sort((a, b) => { const x = sv(a), y = sv(b); if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1; return (typeof x === 'string' ? x.localeCompare(y) : x - y) * hdir; });
  const STT = { up: 'Kept or improved its buy rank', slip: 'Slipped from its buy rank, still inside the top ' + sb, out: 'Outside the top ' + sb + ': the rule sells it' };
  const rowsA = recs.map(r => { const { s, t, sp, qty, avg, cmp, pl, plp, mv, dc, sell } = r;
    return '<tr class="mh-' + r.st + '" title="' + ndEsc(STT[r.st]) + '"><td class="txt"><b class="stk">' + ndEsc(s) + '</b></td><td class="txt">' + ndEsc(r.sector) + '</td><td>' + (qty == null ? '<span title="Not in the holdings snapshot">—</span>' : qty) + '</td><td>' + (avg == null ? '—' : avg.toLocaleString('en-IN')) + '</td><td>' + (cmp == null ? '—' : cmp.toLocaleString('en-IN')) + '</td><td style="' + momCol(pl) + '">' + momSigned(pl) + '</td><td style="' + momCol(plp) + '">' + momPct(plp) + '</td><td title="' + (sp && sp.entry_rank_date ? 'Ranking of ' + ndEsc(sp.entry_rank_date) + ', score ' + sp.entry_score : 'Not recorded for this position') + '">' + (r.er != null ? '#' + r.er : '—') + '</td><td><b>' + (t ? (t.rank == null ? 'illiquid' : '#' + t.rank) : '—') + '</b></td>' + momDcCell(dc, R.prev_as_of) + '<td style="' + (mv == null ? '' : momCol(mv)) + '">' + (mv == null ? '—' : (mv > 0 ? '▲' + mv : mv < 0 ? '▼' + (-mv) : '0')) + '</td><td>' + (t ? t.score.toFixed(1) + (R.mode === 'roc' ? '%' : '') : '—') + '</td><td class="txt">' + (sell ? '<b style="color:var(--red)">SELL</b> <span style="opacity:.7">' + ndEsc(sell.reason) + '</span>' : '<b style="color:var(--green)">KEEP</b>') + '</td></tr>'; }).join('');
  const hth = (key, label, left, tip) => '<th class="' + (left ? 'txt ' : '') + 'mh-th" scope="col" aria-sort="' + (hk === key ? (hdir > 0 ? 'ascending' : 'descending') : 'none') + '"' + (tip ? ' title="' + ndEsc(tip) + '"' : '') + '><button type="button" class="mh-sort" onclick="momHSort(\'' + key + '\')">' + label + '<span class="mh-ar" aria-hidden="true">' + (hk === key ? (hdir > 0 ? '▲' : '▼') : '') + '</span></button></th>';
  const live = c.live && c.live.fetched_at, stamp = (live && R.generated_at && live > R.generated_at ? c.live.fetched_at : R.generated_at) || live || '';
  const a = '<section class="d2-panel mh-panel" style="margin-bottom:13px"><div class="d2-panel-head"><div class="d2-title">MOM holdings</div><div class="mh-ts' + (momStale(c.live && c.live.price_date && c.live.price_date > R.as_of ? c.live.price_date : R.as_of) ? ' mh-stale' : '') + '"' + (momStale(c.live && c.live.price_date && c.live.price_date > R.as_of ? c.live.price_date : R.as_of) ? ' title="Older than the last finished trading session: the automatic refresh has not landed yet"' : '') + '>' + (stamp ? 'Last refreshed ' + ndEsc(wsFmtT(stamp, true) || '') + ' IST' : 'Not refreshed yet') + '</div></div>'
    + (held.length ? '<div class="mh-wrap" tabindex="0" role="region" aria-label="MOM holdings table, scrollable"><table class="a2-t mh-t"><thead><tr>' + hth('symbol', 'Stock', 1) + hth('sector', 'Sector', 1) + hth('qty', 'Qty') + hth('avg', 'Avg cost') + hth('cmp', 'CMP') + hth('pl', 'P&amp;L ₹') + hth('plp', 'P&amp;L %') + hth('entry', 'Entry rank', 0, 'Rank on the ranking the buy was based on') + hth('rank', 'Rank now', 0, 'Rank on the latest ranking') + hth('dc', 'Day chg', 0, 'Rank on the previous ranking day minus rank now: up is better') + hth('mv', 'Move', 0, 'Entry rank minus rank now: up is better') + hth('score', R.mode === 'roc' ? 'ROC 12m' : 'Avg RSI') + hth('act', 'Action', 1) + '</tr></thead><tbody>' + rowsA + '</tbody></table></div>'
      : '<div class="a2-pending" style="margin:12px"><b>No momentum holdings recorded yet.</b><br>The MOM portfolio starts at the first rebalance, ' + momDay(rb.last) + ' (orders at the ' + (rb.weekly ? 'open' : 'close') + ' of ' + momDay(rb.order) + '). After you place them, tell /mom-rank which stocks you bought for the MOM portfolio.</div>') + '</section>';
  // rebalance actions (the frozen plan between rebalance days)
  const RP = momPlan(R), slp = RP.sleeve || sl;
  const buys = (RP.buy || []).map(b => { const q = b.qty != null ? b.qty : (slp.slot_rs ? Math.floor(slp.slot_rs / b.close) : 0); return '<tr><td class="txt"><b style="color:var(--green)">BUY</b></td><td class="txt"><b class="stk">' + ndEsc(b.symbol) + '</b>' + momWatch(b) + momSub((tb[b.symbol] || {}).name) + '</td><td class="txt mom-nm">' + ndEsc((tb[b.symbol] || {}).name || '') + '</td><td>' + b.rank + '</td><td>' + b.score.toFixed(1) + (R.mode === 'roc' ? '%' : '') + '</td><td>' + b.close.toLocaleString('en-IN') + '</td><td>' + (q || '<span style="color:var(--red)">0</span>') + '</td><td><b>' + momLimit(momPx(c, b.symbol, b)) + '</b></td><td>' + momInr(q * b.close) + '</td><td class="txt">' + (hmap[b.symbol] ? '<span style="color:var(--amber)" title="Already held outside the MOM portfolio (swing or other). The swing exit sells only those shares; record the MOM shares with /mom-rank so the two stay apart.">' + hmap[b.symbol].qty + ' outside the MOM portfolio</span>' : '') + '</td></tr>'; }).join('');
  const sells = (RP.sell || []).map(s => { const h0 = hmap[s.symbol], h = h0 && SP[s.symbol] ? Object.assign({}, h0, { qty: SP[s.symbol].qty }) : h0, t = tb[s.symbol]; return '<tr><td class="txt"><b style="color:var(--red)">SELL</b></td><td class="txt"><b class="stk">' + ndEsc(s.symbol) + '</b>' + momWatch(s) + momSub((t || {}).name) + '</td><td class="txt mom-nm">' + ndEsc((t || {}).name || '') + '</td><td>' + (s.rank || '—') + '</td><td>' + (t ? t.score.toFixed(1) + (R.mode === 'roc' ? '%' : '') : '—') + '</td><td>' + (t ? t.close.toLocaleString('en-IN') : '—') + '</td><td>' + (h ? h.qty : '—') + '</td><td></td><td>' + (h && t ? momInr(h.qty * t.close) : '—') + '</td><td></td></tr>'; }).join('');
  const act = '<section class="d2-panel" style="margin-bottom:13px"><div class="d2-panel-head"><div><div class="d2-title">Rebalance: sells and additions</div><div class="d2-hint">' + (rb.weekly ? (rb.placing ? 'Weekend: orders for ' + momDay(rb.order) + ' open. ' : 'Nothing is due until ' + momDay(rb.last) + ' (orders for ' + momDay(rb.order) + ' open). ' + (RP.plan_frozen ? 'The list below is the plan ranked on ' + ndFmtDate(RP.as_of) + '. ' : 'This is what the rule would do on the current ranking. ') + '') : rb.week ? 'Interim view for the month-end rebalance on ' + momDay(rb.last) + '. ' : 'Nothing is due until ' + momDay(rb.last) + '. ' + (RP.plan_frozen ? 'The list below is the plan ranked on ' + ndFmtDate(RP.as_of) + '. ' : 'This is what the rule would do on the current ranking. ') + '')
    + 'Sell a holding ranked below ' + rule.sell_below_rank + '; fill each empty slot with the best-ranked stock not held. ' + (slp.buy_basis === 'sale proceeds' ? 'Buys are paid from the sales: ' + momInr(slp.sale_proceeds_rs) + ' of estimated proceeds divided equally, ' + momInr(slp.buy_each_rs) + ' each.' : 'No sale this time, so each buy gets one slot, ' + momInr(slp.slot_rs) + ' (' + slp.slot_pct + '% of the MOM portfolio).') + '</div></div></div>'
    + ((buys || sells) ? '<div style="overflow-x:auto"><table class="a2-t"><thead><tr><th class="txt">Action</th><th class="txt">Stock</th><th class="txt mom-nm">Name</th><th>Rank</th><th>' + (R.mode === 'roc' ? 'ROC 12m' : 'Avg RSI') + '</th><th>Last close</th><th>Qty</th><th title="Place buys as limit orders at CMP + 1% (0.05 tick)">Buy limit (CMP +1%)</th><th>Value</th><th class="txt">Already held</th></tr></thead><tbody>' + sells + buys + '</tbody></table></div>' : '<div class="a2-pending" style="margin:12px">No change: every holding is inside the top ' + rule.sell_below_rank + ' and the MOM portfolio is full.</div>') + '</section>';
  // same-universe holdings that are not MOM stock
  const inUni = H.map(h => SP[h.symbol] ? Object.assign({}, h, { qty: h.qty - SP[h.symbol].qty }) : h).filter(h => tb[h.symbol] && h.qty > 0 && (!held.includes(h.symbol) || SP[h.symbol]));
  const oth = inUni.length ? '<section class="d2-panel"><div class="d2-panel-head"><div><div class="d2-title">Other holdings in this universe</div><div class="d2-hint">Not counted in the MOM portfolio (swing positions or other): shown with today\'s rank for reference. They keep their own rules; the momentum rank never sells them.</div></div></div><div style="overflow:auto;max-height:420px" tabindex="0" role="region" aria-label="Other holdings in this universe, scrollable"><table class="a2-t mom-sticky"><thead><tr><th class="txt">Stock</th><th class="txt">Sector</th><th>Qty</th><th>Avg cost</th><th>CMP</th><th>P&amp;L %</th><th>Rank</th><th>' + (R.mode === 'roc' ? 'ROC 12m' : 'Avg RSI') + '</th></tr></thead><tbody>'
    + inUni.map(h => { const t = tb[h.symbol], plp = h.avg_cost ? 100 * (t.close / h.avg_cost - 1) : null; return '<tr><td class="txt"><b class="stk">' + ndEsc(h.symbol) + '</b>' + momWatch(t) + '</td><td class="txt">' + ndEsc(t.sector) + '</td><td>' + h.qty + '</td><td>' + (h.avg_cost || 0).toLocaleString('en-IN') + '</td><td>' + t.close.toLocaleString('en-IN') + '</td><td style="' + momCol(plp) + '">' + momPct(plp) + '</td><td>' + (t.rank == null ? '–' : t.rank) + '</td><td>' + t.score.toFixed(1) + (R.mode === 'roc' ? '%' : '') + '</td></tr>'; }).join('') + '</tbody></table></div></section>' : '';
  // Deploy fresh money (user 2026-12-29): the undeployed deposit split equally in rupees over every stock in the book after the sells and buys
  const DP = R.deploy, dpl = DP && DP.pending_rs > 0 ? '<section class="d2-panel" style="margin-bottom:13px"><div class="d2-panel-head"><div><div class="d2-title">Deploy fresh money · ' + momInr(DP.pending_rs) + '</div><div class="d2-hint">'
    + (DP.rows.length ? 'Split equally across the ' + DP.rows.length + ' stocks in the book after the sells and buys above: ' + momInr(DP.each_rs) + ' each, whole shares. Winners stay bigger; stocks being sold get nothing. For a new buy, add this to its buy quantity above. After you place the orders run <code>python scripts/mom_rank.py --broker ' + momWs() + ' --deposit-done</code>. Left over: ' + momInr(DP.leftover_rs) + '.'
      : 'The MOM portfolio holds nothing yet, so the first buys use the slot (MOM value ÷ ' + (sl.positions || 20) + '); there is no top-up list. After you place them run <code>python scripts/mom_rank.py --broker ' + momWs() + ' --deposit-done</code>.') + '</div></div></div>'
    + (DP.rows.length ? '<div style="overflow-x:auto"><table class="a2-t"><thead><tr><th class="txt">Stock</th><th class="txt">In the book</th><th>Rank</th><th>Close</th><th>Top-up qty</th><th>Top-up ₹</th></tr></thead><tbody>'
      + DP.rows.map(r => '<tr><td class="txt"><b class="stk">' + ndEsc(r.symbol) + '</b></td><td class="txt">' + ndEsc(r.kind) + '</td><td>' + (r.rank == null ? '—' : '#' + r.rank) + '</td><td>' + r.close.toLocaleString('en-IN') + '</td><td>' + (r.qty || '<span style="color:var(--red)">0</span>') + '</td><td>' + momInr(r.value) + '</td></tr>').join('') + '</tbody></table></div>' : '') + '</section>' : '';
  return a + act + dpl + oth;
}

// ---- Live tracking (user 2026-12-29): the MOM portfolio\'s own positions, closed trades, capital and rebalances ----
// Data: <ws>-live/data/mom_portfolio.json via mom_rank.json (open: qty, avg_cost, date), mom_ledger.json (deposits, fills, closed trades, daily value log, month-end plans; written by
// scripts/mom_sleeve_sync.py from the refresh fills, a tradebook upload or the MC holdings), mom_live_prices.json (the refresh's prices) and mom_chart.json (candles). Information only.
async function momChartData(ws) { const c = momCache[ws]; if (!c.chartP) c.chartP = momJson(momUrl(ws, 'mom_chart.json')); return c.chartP; }
function momLive(c) {
  const R = c.rank, sl = R.sleeve || {}, rule = R.rule || {}, SP = R.sleeve_positions || {}, tb = {}; (R.table || []).forEach(r => tb[r.symbol] = r);
  const LG = c.ledger || { deposits: [], closed: [], fills: [], nav: [], plans: [] }, syms = Object.keys(SP).sort(), base = sl.base || sl.capital || 0;
  const hol = new Set(((c.hol || {}).holidays) || []), rb = momRb(hol), sellLine = rule.sell_below_rank || 40, f1 = x => Math.round(x * 10) / 10;
  if (!syms.length && !(LG.closed || []).length) return '<div class="a2-pending"><b>No MOM positions recorded yet, so there is nothing to track.</b><br>The MOM portfolio starts at the first rebalance, ' + momDay(rb.last) + ' (orders at the ' + (rb.weekly ? 'open' : 'close') + ' of ' + momDay(rb.order) + '). After you place the orders, the next workspace refresh records them from the fills (or upload your tradebook and tell me); this view then follows them: value, profit and loss, closed trades, fresh money, rebalances and the curve.</div>';
  const rows = syms.map(s => { const p = SP[s], t = tb[s], qty = p.qty, avg = p.avg_cost, cmp = momPx(c, s, t), cost = avg != null ? avg * qty : null, val = cmp != null ? cmp * qty : null;
    return { s, p, t, qty, avg, cmp, cost, val, pl: cost != null && val != null ? val - cost : null, plp: cost ? 100 * (val / cost - 1) : null, rank: t ? t.rank : null, score: t ? t.score : null, date: p.date || null, sell: (R.sell || []).find(x => x.symbol === s) }; });
  const dep = (LG.deposits || []).reduce((a, d) => a + d.amount, 0) || base, real = (LG.closed || []).reduce((a, x) => a + (x.pnl || 0), 0);
  const inv = rows.reduce((a, r) => a + (r.cost || 0), 0), val = rows.reduce((a, r) => a + (r.val || 0), 0), open = val - inv, cash = dep + real - inv, tot = val + cash, profit = tot - dep;
  const known = rows.filter(r => r.pl != null), win = known.filter(r => r.pl > 0).length, best = known.slice().sort((a, b) => b.plp - a.plp)[0], worst = known.slice().sort((a, b) => a.plp - b.plp)[0];
  const atRisk = rows.filter(r => r.sell || (r.rank != null && r.rank > sellLine - 10)).length, ix = (LG.nav || []).slice(-1)[0];
  const kpi = (l, v, sub, st) => '<div class="d2-kpi"><div class="d2-label">' + l + '</div><div class="d2-value" style="' + (st || '') + '">' + v + '</div>' + (sub ? '<div class="d2-note">' + sub + '</div>' : '') + '</div>';
  // the same eight headline figures as the Point-in-time and Today's list views, computed from the MOM portfolio\'s own value log (user 2026-12-29: 'where are the KPIs you have in the other 2 tabs')
  const NV = LG.nav || [], first = NV[0], last = NV[NV.length - 1], spanD = first && last ? (new Date(last.date) - new Date(first.date)) / 864e5 : 0, ixs = NV.map(r => r.index);
  let peak = -1e9, mdd = 0; ixs.forEach(v => { peak = Math.max(peak, v); mdd = Math.min(mdd, 100 * (v / peak - 1)); });
  const cagr = last && spanD >= 90 ? 100 * (Math.pow(last.index / first.index, 365 / spanD) - 1) : null, expo = NV.length ? 100 * NV.reduce((a, r) => a + (r.value ? (r.open_value || 0) / r.value : 0), 0) / NV.length : null;
  const k1 = '<div class="d2-kpis d2-kpis8">' + kpi('Initial capital', momCr(dep), first ? 'since ' + ndFmtDate(first.date) + (LG.deposits.length > 1 ? ' · incl. fresh money' : '') : 'starting capital')
    + kpi('Ending capital', momCr(tot), 'MOM value now') + kpi('Net profit', momSigned(profit), 'realised + open, fresh money excluded', momCol(profit))
    + kpi('Net profit %', momPct(dep ? 100 * profit / dep : null, 2), spanD ? Math.round(spanD) + ' days' : 'on money put in', momCol(profit))
    + kpi('Annual return', cagr == null ? '—' : momPct(cagr, 1), cagr == null ? 'shown after 3 months of history' : 'compounded, time-weighted', momCol(cagr))
    + kpi('Max drawdown', NV.length >= 2 ? f1(mdd) + '%' : '—', NV.length >= 2 ? 'peak to trough of the value log' : 'needs two refreshes', 'color:var(--red)')
    + kpi('Exposure', expo == null ? '—' : f1(expo) + '%', 'average invested share of the MOM portfolio') + kpi('Risk-adjusted return', cagr == null || !expo ? '—' : momPct(100 * cagr / expo, 1), 'annual return ÷ exposure') + '</div>';
  const k = '<div class="d2-kpis d2-kpis8">' + kpi('Realised', momSigned(real), (LG.closed || []).length + ' closed trade(s)', momCol(real)) + kpi('Open profit', momSigned(open), inv ? momPct(100 * open / inv, 2) + ' on cost' : '', momCol(open))
    + kpi('Open value', momCr(val), inv ? 'cost ' + momCr(inv) : '') + kpi('Cash', momCr(cash), tot ? f1(100 * cash / tot) + '% of the MOM portfolio' : '')
    + kpi('Positions', rows.length + ' of ' + (sl.positions || 20), win + ' of ' + known.length + ' in profit') + kpi('Best position', best ? ndEsc(best.s) : '—', (best ? momPct(best.plp, 1) : '') + (worst ? ' · worst ' + ndEsc(worst.s) + ' ' + momPct(worst.plp, 1) : ''), 'color:var(--green)')
    + kpi('Next slot', momInr(tot / (sl.positions || 20)), 'value now ÷ ' + (sl.positions || 20) + ' (compounding)') + kpi('Rank watch', atRisk, 'sell now or within 10 of the sell line (' + sellLine + ')', atRisk ? 'color:var(--amber)' : '') + '</div>';
  const body = rows.map(r => { const w = tot && r.val != null ? 100 * r.val / tot : null, held = r.date ? Math.round((new Date(momIso(momTodayIst())) - new Date(r.date)) / 864e5) : null;
    const st = r.sell ? '<b style="color:var(--red)">SELL</b> <span style="opacity:.7">' + ndEsc(r.sell.reason) + '</span>' : r.rank != null && r.rank > sellLine - 10 ? '<span style="color:var(--amber)">Watch: ' + (sellLine - r.rank) + ' places above the sell line</span>' : 'Hold';
    return '<tr><td class="txt"><b class="stk">' + ndEsc(r.s) + '</b></td><td class="txt">' + (r.date ? ndFmtDate(r.date) : '<span style="opacity:.6" title="Record it with --sleeve-date">not set</span>') + '</td><td>' + (held == null ? '—' : held) + '</td><td>' + r.qty + '</td><td>' + (r.avg == null ? '—' : r.avg.toLocaleString('en-IN')) + '</td><td>' + (r.cmp == null ? '—' : r.cmp.toLocaleString('en-IN')) + '</td><td>' + momInr(r.val) + '</td><td style="' + momCol(r.pl) + '">' + momSigned(r.pl) + '</td><td style="' + momCol(r.plp) + '">' + momPct(r.plp) + '</td><td>' + (w == null ? '—' : w.toFixed(1) + '%') + '</td><td>' + (r.rank == null ? (r.t ? 'illiquid' : '—') : r.rank) + '</td><td>' + (r.score == null ? '—' : r.score.toFixed(1)) + '</td><td class="txt">' + st + '</td></tr>'; }).join('');
  const totRow = '<tr style="font-weight:600"><td class="txt">Total open</td><td></td><td></td><td></td><td></td><td></td><td>' + momInr(val) + '</td><td style="' + momCol(open) + '">' + momSigned(open) + '</td><td style="' + momCol(open) + '">' + (inv ? momPct(100 * open / inv) : '—') + '</td><td>' + (tot ? (100 * val / tot).toFixed(1) + '% of MOM' : '') + '</td><td></td><td></td><td></td></tr>';
  const tbl = '<section class="d2-panel" style="margin-bottom:13px"><div class="d2-panel-head"><div><div class="d2-title">Open MOM positions</div><div class="d2-hint">Prices: ' + momPxNote(c) + '. Cash in the MOM portfolio ' + momInr(cash) + '. Rank is today\'s liquid rank; the rule sells below ' + sellLine + ' at the next month-end.</div></div></div>'
    + (rows.length ? '<div style="overflow-x:auto"><table class="a2-t"><thead><tr><th class="txt">Stock</th><th class="txt">Entry</th><th>Days</th><th>Qty</th><th>Avg cost</th><th>CMP</th><th>Value</th><th>P&amp;L ₹</th><th>P&amp;L %</th><th>Weight</th><th>Rank</th><th>Avg RSI</th><th class="txt">Status</th></tr></thead><tbody>' + body + totRow + '</tbody></table></div>' : '<div class="a2-pending" style="margin:12px">No open positions: everything is in cash.</div>') + '</section>';
  // closed trades with the live scorecard against the backtest
  const cl = (LG.closed || []).slice().sort((a, b) => a.exit_date < b.exit_date ? 1 : -1), cw = cl.filter(x => (x.pnl || 0) > 0), cx = cl.filter(x => (x.pnl || 0) <= 0 && x.pnl != null);
  const avg = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null, P = (c.perf || {}).scenarios || [], BT = P.find(x => x.key === 'pit') || P[0];
  const gp = cw.reduce((a, x) => a + x.pnl, 0), gl = Math.abs(cx.reduce((a, x) => a + x.pnl, 0));
  let lpk = -1e9, lstart = null, lbest = 0, lbDays = 0; NV.forEach(r => { if (r.index >= lpk) { lpk = r.index; lstart = r.date; } else { const d = (new Date(r.date) - new Date(lstart)) / 864e5; if (d > lbDays) lbDays = d; } });
  const k3 = '<div class="d2-kpis d2-kpis8">' + kpi('Winning percentage', cl.length ? Math.round(100 * cw.length / cl.length) + '%' : '—', cl.length ? cw.length + ' of ' + cl.length + ' closed trades' : 'no closed trades yet') + kpi('Average winner', cw.length ? momPct(avg(cw.map(x => x.pnl_pct)), 1) : '—', 'a typical winning trade', 'color:var(--green)') + kpi('Average loser', cx.length ? momPct(avg(cx.map(x => x.pnl_pct)), 1) : '—', 'a typical losing trade', 'color:var(--red)')
    + kpi('Profit factor', gl ? f1(gp / gl) : (gp ? '∞' : '—'), 'profit made per ₹1 lost') + kpi('Longest drawdown period', NV.length >= 2 ? (lbDays ? f1(lbDays / 30.44) + ' months' : 'none yet') : '—', NV.length >= 2 ? 'peak to now or to recovery, from the value log' : 'needs two refreshes') + '</div>';
  const sc = (l, live, bt, plain) => '<tr><td class="txt">' + l + '</td><td>' + live + '</td><td>' + (bt == null ? '—' : bt) + '</td><td class="txt" style="white-space:normal;font-size:12.5px;opacity:.9">' + plain + '</td></tr>';
  const nCl = cl.length, score = nCl ? '<table class="a2-t mom-kv" style="margin-bottom:10px"><thead><tr><th class="txt">Closed trades so far</th><th>Live</th><th>Backtest</th><th class="txt">In plain words</th></tr></thead><tbody>'
    + sc('Trades', nCl, BT ? BT.all_trades.count : null, nCl < 30 ? 'Too few to judge: the backtest needs hundreds of trades before its averages settle. Read this as a log, not a verdict.' : 'A fair sample is building.')
    + sc('Winners', nCl ? Math.round(100 * cw.length / nCl) + '%' : '—', BT ? BT.winners.share_pct.toFixed(0) + '%' : null, 'Share of closed trades that made money. Expect it near half; the size of the wins is what matters.')
    + sc('Avg. win', cw.length ? momPct(avg(cw.map(x => x.pnl_pct)), 1) : '—', BT ? momPct(BT.winners.avg_pct, 1) : null, 'A typical winner.')
    + sc('Avg. loss', cx.length ? momPct(avg(cx.map(x => x.pnl_pct)), 1) : '—', BT ? momPct(BT.losers.avg_pct, 1) : null, 'A typical loser. If live losers run well past the backtest, the rule is being executed late or at worse prices.')
    + sc('Profit factor', gl ? f1(gp / gl) : (gp ? '∞' : '—'), BT ? BT.all_trades.profit_factor : null, 'Profit made per ₹1 lost. Above 1.5 is healthy.')
    + sc('Avg. days held', f1(avg(cl.map(x => x.days).filter(x => x != null))) || '—', BT ? BT.all_trades.avg_bars : null, 'Live days are calendar days, the backtest counts trading days (about 70% of calendar days).') + '</tbody></table>' : '';
  const clRows = cl.slice(0, 40).map(x => '<tr><td class="txt"><b class="stk">' + ndEsc(x.symbol) + '</b></td><td class="txt">' + (x.entry_date ? ndFmtDate(x.entry_date) : '—') + '</td><td class="txt">' + ndFmtDate(x.exit_date) + (x.est ? ' <span title="Seen only through the holdings: priced at the last close" style="opacity:.6">est.</span>' : '') + '</td><td>' + (x.days == null ? '—' : x.days) + '</td><td>' + x.qty + '</td><td>' + (x.avg_cost == null ? '—' : x.avg_cost.toLocaleString('en-IN')) + '</td><td>' + (x.exit_price == null ? '—' : x.exit_price.toLocaleString('en-IN')) + '</td><td style="' + momCol(x.pnl) + '">' + momSigned(x.pnl) + '</td><td style="' + momCol(x.pnl_pct) + '">' + momPct(x.pnl_pct) + '</td></tr>').join('');
  const closed = '<section class="d2-panel" style="margin-bottom:13px"><div class="d2-panel-head"><div><div class="d2-title">Closed trades</div><div class="d2-hint">Every sale of a MOM stock, with its realised profit (average-cost method, before brokerage). Newest first' + (cl.length > 40 ? ', latest 40 of ' + cl.length : '') + '.</div></div></div>'
    + (nCl ? score + '<div style="overflow-x:auto"><table class="a2-t"><thead><tr><th class="txt">Stock</th><th class="txt">Bought</th><th class="txt">Sold</th><th>Days</th><th>Qty</th><th>Avg cost</th><th>Sold at</th><th>Realised ₹</th><th>Realised %</th></tr></thead><tbody>' + clRows + '</tbody></table></div>' : '<div class="a2-pending" style="margin:12px">No MOM stock has been sold yet. Each sale lands here with its profit or loss.</div>') + '</section>';
  // rebalance log: the rule's month-end plan against what the fills show in the following 10 days
  const fl = LG.fills || [], addD = (d, n) => momIso(momAdd(new Date(d + 'T00:00:00Z'), n));
  const wk = momWs() === 'mc', rbRows = (LG.plans || []).filter(pl => !wk || pl.weekly).slice().reverse().slice(0, wk ? 12 : 8).map(pl => { const lo = pl.as_of, hi = addD(pl.as_of, wk ? 6 : 10), inW = fl.filter(x => x.date > lo && x.date <= hi), soldA = new Set(inW.filter(x => x.action === 'SELL').map(x => x.symbol)), boughtA = new Set(inW.filter(x => x.action === 'BUY').map(x => x.symbol));
    const sellP = pl.sell.map(x => x.symbol), missS = sellP.filter(x => !soldA.has(x)), missB = pl.buy.filter(x => !boughtA.has(x)), extraB = [...boughtA].filter(x => !pl.buy.includes(x)), extraS = [...soldA].filter(x => !sellP.includes(x));
    const pending = !inW.length && momIso(momTodayIst()) <= hi;
    const cell = (a, b) => '<td>' + (pending ? '<span style="opacity:.6">orders due</span>' : (a.length - b.length) + ' of ' + a.length) + '</td>';
    return '<tr><td class="txt">' + ndFmtDate(pl.as_of) + '</td>' + '<td>' + sellP.length + '</td>' + cell(sellP, missS) + '<td>' + pl.buy.length + '</td>' + cell(pl.buy, missB) + '<td>' + momInr(pl.slot_rs) + '</td><td class="txt" style="white-space:normal;font-size:12.5px">' + (pending ? (wk ? 'Waiting for the orders at the next open.' : 'Waiting for the orders at the next close.') : [missS.length ? 'Not sold: ' + missS.map(ndEsc).join(', ') : '', missB.length ? 'Not bought: ' + missB.map(ndEsc).join(', ') : '', extraS.length ? 'Sold off-plan: ' + extraS.map(ndEsc).join(', ') : '', extraB.length ? 'Bought off-plan: ' + extraB.map(ndEsc).join(', ') : ''].filter(Boolean).join(' · ') || 'Followed the plan.') + '</td></tr>'; }).join('');
  const rebal = '<section class="d2-panel" style="margin-bottom:13px"><div class="d2-panel-head"><div><div class="d2-title">Rebalance log</div><div class="d2-hint">What the rule said at each ' + (wk ? 'week-end against the fills in the next 6 days (orders for the next open)' : 'month-end against the fills in the next 10 days') + '. A gap here is execution slippage, not the strategy.</div></div></div>'
    + (rbRows ? '<div style="overflow-x:auto"><table class="a2-t"><thead><tr><th class="txt">' + (wk ? 'Week-end' : 'Month-end') + '</th><th>Sells due</th><th>Sold</th><th>Buys due</th><th>Bought</th><th>Slot size</th><th class="txt">Gap</th></tr></thead><tbody>' + rbRows + '</tbody></table></div>' : '<div class="a2-pending" style="margin:12px">The first plan is saved when ' + (wk ? 'mom_rank.py --broker mc --rule roc runs on a week-end' : '/mom-rank runs on the month-end') + ' (' + momDay(rb.last) + ').</div>') + '</section>';
  // money put in
  const dpRows = (LG.deposits || []).map(d => '<tr><td class="txt">' + ndFmtDate(d.date) + '</td><td style="' + momCol(d.amount) + '">' + momSigned(d.amount) + '</td><td class="txt">' + ndEsc(d.note || '') + '</td></tr>').join('');
  const cap = '<section class="d2-panel" style="margin-bottom:13px"><div class="d2-panel-head"><div><div class="d2-title">Money put in</div><div class="d2-hint">Fresh money raises the base and is never counted as profit; each ' + (wk ? 'weekly' : 'month-end') + ' slot is the MOM value ÷ ' + (sl.positions || 20) + ' (now ' + momInr(tot / (sl.positions || 20)) + '). Add some with <code>mom_rank.py --broker ' + momWs() + ' --deposit AMOUNT</code>.</div></div></div>'
    + (dpRows ? '<table class="a2-t mom-kv"><thead><tr><th class="txt">Date</th><th>Amount</th><th class="txt">Note</th></tr></thead><tbody>' + dpRows + '</tbody></table>' : '<div class="a2-pending" style="margin:12px">The starting capital (' + momCr(base) + ') is recorded with the first buy.</div>') + '</section>';
  // Risk ratios of the live MOM portfolio (user 2026-12-29: 'what about these'), from month-end points of the time-weighted index, set beside the backtest and read in plain words
  const mEnd = {}; NV.forEach(r => { mEnd[r.date.slice(0, 7)] = r.index; });
  const mk = Object.keys(mEnd).sort(), mIdx = [NV.length ? NV[0].index : 100].concat(mk.map(m => mEnd[m])), mRet = mIdx.slice(1).map((v, i) => 100 * (v / mIdx[i] - 1)), nM = mRet.length;
  const mean = a => a.reduce((x, y) => x + y, 0) / a.length, sd = a => { const m = mean(a); return Math.sqrt(a.reduce((x, y) => x + (y - m) * (y - m), 0) / Math.max(1, a.length - 1)); };
  const enough = nM >= 3, volA = enough ? sd(mRet) * Math.sqrt(12) : null, rfm = 0.5, shp = enough && sd(mRet) ? (mean(mRet) - rfm) / sd(mRet) * Math.sqrt(12) : null;
  const dn = mRet.map(x => Math.min(0, x - rfm)), dd0 = enough ? Math.sqrt(dn.reduce((x, y) => x + y * y, 0) / nM) : 0, sor = enough && dd0 ? (mean(mRet) - rfm) / dd0 * Math.sqrt(12) : null;
  const posM = enough ? 100 * mRet.filter(x => x > 0).length / nM : null, calm = cagr != null && mdd < 0 ? cagr / Math.abs(mdd) : null, BTs = BT || {};
  const need = enough ? '' : 'needs 3 months of history (' + nM + ' so far)';
  const rr = (l, live, bt, plain) => '<tr><td class="txt">' + l + '</td><td>' + (live == null ? '<span style="opacity:.6">—</span>' : live) + '</td><td>' + (bt == null ? '—' : bt) + '</td><td class="txt" style="white-space:normal;min-width:320px;font-size:12.5px;opacity:.9">' + plain + '</td></tr>';
  const riskTbl = '<section class="d2-panel" style="margin-bottom:13px"><div class="d2-panel-head"><div><div class="d2-title">Risk so far</div><div class="d2-hint">The live MOM portfolio\'s risk ratios, from the month-end points of its value log, next to the backtest. Early numbers swing a lot: read them as a first look, not a verdict' + (enough ? '' : ' (' + need + ')') + '.</div></div></div><div style="overflow-x:auto"><table class="a2-t mom-kv"><thead><tr><th class="txt">Ratio</th><th>Live</th><th>Backtest</th><th class="txt">In plain words</th></tr></thead><tbody>'
    + rr('Max drawdown', NV.length >= 2 ? f1(mdd) + '%' : null, BTs.max_dd_pct != null ? BTs.max_dd_pct + '%' : null, NV.length >= 2 ? 'The deepest fall from a peak so far. Live runs shorter than the backtest, so a smaller number now does not mean lower risk: the backtest fell ' + Math.abs(BTs.max_dd_pct || 0) + '% at its worst.' : 'Needs two refreshes with prices.')
    + rr('Return ÷ drawdown (Calmar)', calm == null ? null : Math.round(calm * 100) / 100, BTs.calmar, calm == null ? 'Needs 3 months of history.' : 'Yearly return per 1% of worst fall. Above 1 is strong, under 0.5 is poor.')
    + rr('Volatility (annual)', volA == null ? null : f1(volA) + '%', BTs.volatility_pct != null ? BTs.volatility_pct + '%' : null, enough ? 'How bumpy the ride has been, annualised from monthly moves: about ±' + momInr(tot * volA / 100) + ' a year on the current MOM portfolio.' : need + '.')
    + rr('Sharpe (6% risk-free)', shp == null ? null : Math.round(shp * 100) / 100, BTs.sharpe, enough ? 'Return above a 6% deposit per unit of bumpiness. Above 1 is good, under 0.5 means the bumps were not worth it.' : need + '.')
    + rr('Sortino', sor == null ? null : Math.round(sor * 100) / 100, BTs.sortino, enough ? 'Like Sharpe but counts only the down months.' : need + '.')
    + rr('Positive months', posM == null ? null : Math.round(posM) + '% of ' + nM, BTs.positive_months_pct != null ? BTs.positive_months_pct + '% of ' + BTs.months : null, enough ? 'Share of months that ended in profit. Expect about 6 or 7 in 10 and a few losing months a year.' : need + '.')
    + rr('Best / worst month', nM ? momPct(Math.max(...mRet), 1) + ' / ' + momPct(Math.min(...mRet), 1) : null, BTs.best_month_pct != null ? momPct(BTs.best_month_pct) + ' / ' + momPct(BTs.worst_month_pct) : null, nM ? 'The single best and worst month so far, time-weighted.' : 'Needs a month-end point.')
    + rr('Rolling 3-year return', null, BTs.rolling_3y ? BTs.rolling_3y.min_pct + '% to ' + BTs.rolling_3y.max_pct + '%' : null, 'Needs 3 years of live history; until then the backtest range is the guide.') + '</tbody></table></div></section>';
  const ws = momWs(), nav = LG.nav || [];
  momChartData(ws).then(j => { const el = document.getElementById('mom-live-curve'); if (!el || momWs() !== ws) return;
    if (nav.length >= 2) { const lab = nav.map(r => r.date), ixv = nav.map(r => r.index - 100), pr = nav.map(r => r.deposits ? 100 * r.profit / r.deposits : 0), all = ixv.concat(pr), lo = Math.min(0, ...all), hi = Math.max(0, ...all), tk = [lo, 0, hi].map(x => Math.round(x * 10) / 10);
      el.innerHTML = momLine([{ v: ixv, c: 'var(--accent)', w: 2.2 }, { v: pr, c: 'var(--amber)', w: 1.5, dash: 1 }, { v: ixv.map(() => 0), c: 'var(--text-muted)', dash: true, w: 1 }], lab, { lo, hi, ticks: tk, fmt: x => (x > 0 ? '+' : '') + x + '%', label: 'MOM return since the start' });
      el.insertAdjacentHTML('beforeend', '<div class="d2-hint" style="margin-top:6px"><span style="color:var(--accent)">━</span> time-weighted return (fresh money is not profit) &nbsp; <span style="color:var(--amber)">┅</span> profit ÷ money put in</div>'); return; }
    const ch = j && j.chart; if (!rows.length || !ch || rows.some(r => !r.date || !ch[r.s])) { el.innerHTML = '<div class="a2-pending" style="margin:12px">The curve starts after the second refresh with prices: each refresh adds one point.</div>'; return; }
    const dates = [...new Set(rows.flatMap(r => ch[r.s].t))].sort().map(d => String(d)).filter(d => rows.some(r => momIso(new Date(Date.UTC(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6, 8)))) >= r.date));
    const lab = dates.map(d => d.slice(0, 4) + '-' + d.slice(4, 6) + '-' + d.slice(6, 8)), vv = [], cc = [];
    lab.forEach(l => { let v = 0, cs = 0; rows.forEach(r => { if (l < r.date) return; const T = ch[r.s].t.map(String), key = l.replace(/-/g, ''), n = T.filter(x => x <= key).length, px = n ? ch[r.s].c[n - 1] : null; if (px == null) return; v += px * r.qty; cs += (r.avg != null ? r.avg : px) * r.qty; }); vv.push(v); cc.push(cs); });
    if (lab.length < 2) { el.innerHTML = '<div class="a2-pending" style="margin:12px">Only one session since entry: the curve starts tomorrow.</div>'; return; }
    const pct = vv.map((v, i) => cc[i] ? 100 * (v / cc[i] - 1) : 0), lo = Math.min(0, ...pct), hi = Math.max(0, ...pct), tk = [lo, 0, hi].map(x => Math.round(x * 10) / 10);
    el.innerHTML = momLine([{ v: pct, c: 'var(--accent)', area: true }, { v: pct.map(() => 0), c: 'var(--text-muted)', dash: true, w: 1 }], lab, { lo, hi, ticks: tk, fmt: x => (x > 0 ? '+' : '') + x + '%', label: 'Open profit and loss on cost since entry' }); });
  const curve = '<section class="d2-panel" style="margin-bottom:13px"><div class="d2-panel-head"><div><div class="d2-title">' + (nav.length >= 2 ? 'MOM return since the start' : 'Open profit on cost since entry') + '</div><div class="d2-hint">' + (nav.length >= 2 ? 'One point per refresh with prices, sells and cash included.' : 'Open positions only, each from its entry date, at daily closes (last 126 sessions). Once two refreshes have logged the MOM portfolio, this becomes the full curve with sales, cash and fresh money.') + '</div></div></div><div id="mom-live-curve" style="padding:6px 10px;max-width:1000px;margin:0 auto"><div class="a2-pending" style="margin:12px">Loading…</div></div></section>';
  // sub-tabs (user 2026-12-29: 'make it into nice subtabs so that it won't be one endless scroll'): Overview, Positions, Closed trades, Rebalances and money, Risk
  const nClosed = (LG.closed || []).length, nPlans = (LG.plans || []).length;
  const tabsL = [['overview', 'Overview', ''], ['positions', 'Open positions', rows.length], ['trades', 'Closed trades', nClosed], ['rebal', 'Rebalances &amp; money', nPlans || ''], ['risk', 'Risk', '']];
  if (!tabsL.some(t => t[0] === momSt.lt)) momSt.lt = 'overview';
  const bar = '<div class="mom-seg" role="tablist" style="margin-bottom:12px">' + tabsL.map(t => '<button class="ndm-tab' + (momSt.lt === t[0] ? ' active' : '') + '" role="tab" aria-selected="' + (momSt.lt === t[0]) + '" onclick="momLiveTab(\'' + t[0] + '\')">' + t[1] + (t[2] !== '' ? ' <span style="opacity:.6">· ' + t[2] + '</span>' : '') + '</button>').join('') + '</div>';
  const pane = momSt.lt === 'positions' ? tbl : momSt.lt === 'trades' ? closed : momSt.lt === 'rebal' ? rebal + cap : momSt.lt === 'risk' ? riskTbl : k1 + k + k3 + curve;
  return bar + pane;
}

// ---- Performance tab ----
function momScen(k) { momSt.scen = k; momRender(); }
function momLiveTab(t) { momSt.lt = t; momRender(); }
function momLine(series, labels, o) {
  const W = 760, H = o.h || 250, ml = 56, mr = 12, mt = 10, mb = 22, n = labels.length;
  const all = series.flatMap(s => s.v), lo = o.lo != null ? o.lo : Math.min(...all), hi = o.hi != null ? o.hi : Math.max(...all);
  const lg = o.log, f = v => lg ? Math.log(v) : v, a = f(lo), b = f(hi) || 1;
  const x = i => ml + (W - ml - mr) * (n > 1 ? i / (n - 1) : 0), y = v => mt + (H - mt - mb) * (1 - (f(v) - a) / ((b - a) || 1));
  let g = '';
  (o.ticks || []).forEach(t => { g += '<line x1="' + ml + '" x2="' + (W - mr) + '" y1="' + y(t) + '" y2="' + y(t) + '" stroke="var(--border)" stroke-width="1"/><text x="' + (ml - 6) + '" y="' + (y(t) + 3) + '" text-anchor="end" font-size="10" fill="var(--text-muted)">' + (o.fmt ? o.fmt(t) : t) + '</text>'; });
  labels.forEach((l, i) => { if (l.endsWith('-01') && (+l.slice(0, 4)) % 2 === 0) g += '<text x="' + x(i) + '" y="' + (H - 6) + '" text-anchor="middle" font-size="10" fill="var(--text-muted)">' + l.slice(0, 4) + '</text>'; });
  series.forEach(s => { const pts = s.v.map((v, i) => x(i).toFixed(1) + ',' + y(v).toFixed(1)).join(' ');
    g += (s.area ? '<polygon points="' + x(0) + ',' + y(hi) + ' ' + pts + ' ' + x(n - 1) + ',' + y(hi) + '" fill="' + s.c + '" opacity=".16"/>' : '') + '<polyline points="' + pts + '" fill="none" stroke="' + s.c + '" stroke-width="' + (s.w || 2) + '"' + (s.dash ? ' stroke-dasharray="5 4"' : '') + '/>'; });
  return '<svg viewBox="0 0 ' + W + ' ' + H + '" style="width:100%;height:auto" role="img" aria-label="' + ndEsc(o.label || '') + '">' + g + '</svg>';
}
function momPerformance(c) {
  const P = c.perf, R = c.rank;
  if (!P || !P.scenarios || !P.scenarios.length) return '<div class="a2-pending"><b>No performance file yet.</b><br>Run python scripts/mom_perf.py --broker ' + momWs() + ' to write ' + ndEsc(momUrl(momWs(), 'mom_perf.json')) + '.</div>';
  const live = momSt.scen === 'live', S = P.scenarios.find(s => s.key === momSt.scen) || P.scenarios[0], L = P.scenarios.find(s => s.key === 'list'), PT = P.scenarios.find(s => s.key === 'pit');
  const sw = '<div class="mom-seg" role="tablist">' + P.scenarios.slice().sort((a, b) => a.key === 'pit' ? -1 : 1).map(s => '<button class="ndm-tab' + (s.key === S.key && !live ? ' active' : '') + '" role="tab" aria-selected="' + (s.key === S.key && !live) + '" onclick="momScen(\'' + s.key + '\')"><b>' + (s.key === 'pit' ? 'Point-in-time' : 'Today\'s list') + '</b> · ' + s.cagr_pct + '% a year</button>').join('') + '<button class="ndm-tab' + (live ? ' active' : '') + '" role="tab" aria-selected="' + !!live + '" onclick="momScen(\'live\')"><b>Live tracking</b> · my open positions</button></div>';
  if (live) return '<div style="margin-bottom:10px">' + sw + '</div>' + momLive(c);
  const csw = S.cash_switch ? ' Reference: with the Nifty 500 200 EMA cash switch (an alert on the dashboards, not a rule) this view gives ' + S.cash_switch.cagr_pct + '% a year with a ' + S.cash_switch.max_dd_pct + '% worst drop.' : '';
  const note = S.weekly ? (S.key === 'pit' ? 'No hindsight on size: at each weekly rebalance a stock is in only if its market cap then (today\'s cap scaled by its price, so today\'s share count) was at least ₹1,000 Cr and it passes the ₹1 Cr a day rule. Only stocks listed today are in the data, so survivorship still flatters it, most before 2017; orders are filled at the next close, Monday\'s open is untested.'
      : ndEsc(S.universe) + '. The list is fixed to today\'s membership, so it has hindsight' + (PT ? ': it reads about ' + (S.cagr_pct - PT.cagr_pct).toFixed(1) + ' points a year ' + (S.cagr_pct >= PT.cagr_pct ? 'above' : 'below') + ' the market-cap-at-the-time view here' : '') + '.') + csw
    : S.key === 'pit' ? 'No curated list: at each month-end the universe is picked by rule, ' + ndEsc(S.universe.replace('The universe is picked by rule at each month-end: ', '')) + '. This is a proxy, not the exact list: read it together with the Today\'s list view; a live book should land between the two.'
    : ndEsc(S.universe) + '. The list is fixed to today\'s membership, so it has hindsight' + (PT ? (S.cagr_pct >= PT.cagr_pct ? ': members that rose are in and those that fell out are missing, so it flatters the result by about ' + (S.cagr_pct - PT.cagr_pct).toFixed(0) + ' points a year here' : ': stocks that later rose into the index are left out of this slice, so it reads about ' + (PT.cagr_pct - S.cagr_pct).toFixed(0) + ' points a year below the point-in-time view here') : '') + '.';
  const kpi = (l, v, sub, st) => '<div class="d2-kpi"><div class="d2-label">' + l + '</div><div class="d2-value" style="' + (st || '') + '">' + v + '</div>' + (sub ? '<div class="d2-note">' + sub + '</div>' : '') + '</div>';
  const k1 = '<div class="d2-kpis d2-kpis8">' + kpi('Initial capital', momCr(S.initial_capital), S.start) + kpi('Ending capital', momCr(S.ending_capital), S.end) + kpi('Net profit', momCr(S.net_profit), '', momCol(S.net_profit)) + kpi('Net profit %', S.net_profit_pct.toLocaleString('en-IN') + '%', S.years + ' years', momCol(S.net_profit_pct))
    + kpi('Annual return', S.cagr_pct + '%', 'compounded (CAGR)', momCol(S.cagr_pct)) + kpi('Max drawdown', S.max_dd_pct + '%', 'peak to trough', 'color:var(--red)') + kpi('Exposure', S.exposure_pct + '%', 'average invested share of equity') + kpi('Risk-adjusted return', S.risk_adj_cagr_pct + '%', 'annual return ÷ exposure') + '</div>';
  const row = (l, v, tip) => '<tr><td class="txt"' + (tip ? ' title="' + ndEsc(tip) + '"' : '') + '>' + l + '</td><td>' + v + '</td></tr>';
  const T = S.all_trades, W = S.winners, Lo = S.losers;
  // trade-quality KPIs (user 2026-12-29: winning %, average winner / loser, profit factor, longest drawdown period)
  const uw = S.longest_underwater || (() => { const eq = (S.series || {}).equity || [], ms = (S.series || {}).months || []; let pk = -1, pi = 0, best = 0, bi = 0; eq.forEach((v, i) => { if (v >= pk) { pk = v; pi = i; } else if (i - pi > best) { best = i - pi; bi = pi; } }); return best ? { months: best, approx: true, peak: ms[bi] } : { months: 0 }; })();
  const k2 = '<div class="d2-kpis d2-kpis8">' + kpi('Winning percentage', W.share_pct + '%', W.count + ' of ' + T.count + ' closed trades') + kpi('Average winner', momPct(W.avg_pct, 1), 'a typical winning trade', 'color:var(--green)') + kpi('Average loser', momPct(Lo.avg_pct, 1), 'a typical losing trade', 'color:var(--red)')
    + kpi('Profit factor', T.profit_factor, 'profit made per ₹1 lost') + kpi('Longest drawdown period', uw.months ? (Math.round(uw.months * 10) / 10) + ' months' : '—', uw.approx ? 'peak to recovery, from month-end points' : 'peak to recovery' + (uw.recovered ? '' : ' (still underwater)')) + '</div>';
  const blk = (title, rows) => '<section class="d2-panel"><div class="d2-panel-head"><div class="d2-title">' + title + '</div></div><table class="a2-t mom-kv"><tbody>' + rows + '</tbody></table></section>';
  // All trades / Winners / Losers in plain words (user 2026-12-29: same plain-language column as the Risk panel); stacked full width so the third column has room
  const f1 = x => (Math.round(x * 10) / 10), capP = S.initial_capital || 2000000, yrs = S.years, inr0 = x => momInr(Math.round(x / 1000) * 1000), mo = d => d >= 42 ? 'about ' + Math.round(d / 21) + ' months' : Math.round(d) + ' trading days';   // the counts are trading days, about 21 to a month
  const prow = (l, v, plain, tip) => '<tr><td class="txt"' + (tip ? ' title="' + ndEsc(tip) + '"' : '') + '>' + l + '</td><td>' + v + '</td><td class="txt" style="white-space:normal;min-width:340px;font-size:12.5px;opacity:.9">' + plain + '</td></tr>';
  const pblk = (title, hint, rows) => '<section class="d2-panel" style="margin-bottom:13px"><div class="d2-panel-head"><div><div class="d2-title">' + title + '</div><div class="d2-hint">' + hint + '</div></div></div><div style="overflow-x:auto"><table class="a2-t mom-kv"><tbody>' + rows + '</tbody></table></div></section>';
  const winRate = W.share_pct, bigShare = W.total_rs ? Math.round(1000 * W.largest_rs / W.total_rs) / 10 : null, lossShare = Math.abs(Lo.largest_pct) * 0.05;
  const tAll = pblk('All trades', 'In plain words: ' + T.count + ' closed trades in ' + yrs + ' years; about ' + winRate.toFixed(0) + ' in 100 made money, but the winners were ' + S.all_trades.payoff + ' times the size of the losers, so the book came out ahead. A backtest, not a forecast.',
    prow('Closed trades', T.count, 'One trade = one stock bought and later sold. ' + T.count + ' trades over ' + yrs + ' years is a big enough sample to trust the averages below.')
    + prow('Trades a year', T.per_year, 'About ' + f1(T.per_year / 12) + ' trades a month, so roughly one new stock a week: slow enough to do by hand at the monthly rebalance.')
    + prow('Avg. profit / loss', momSigned(T.avg_rs), 'What the average trade made on a ' + momCr(capP) + ' MOM portfolio. It is pulled up by a few very large winners, so do not expect a typical trade to look like this.')
    + prow('Avg. profit / loss %', momPct(T.avg_pct, 2), 'The same average as a percentage of the money put in the stock.')
    + prow('Median trade %', momPct(T.median_pct, 2), 'The middle trade: half did better, half worse. ' + (T.median_pct < T.avg_pct / 3 ? 'It is far below the average, so most trades are small and a few big winners carry the result. Patience matters more than being right each time.' : 'It is close to the average, so the result does not depend on a few outliers.'), 'Half the trades did better than this, half worse')
    + prow('Avg. days held', T.avg_bars, 'A trade lasts ' + mo(T.avg_bars) + ' on average: this is investing, not trading in and out.')
    + prow('Profit factor', T.profit_factor, 'Every ₹1 lost on losing trades was matched by ₹' + T.profit_factor + ' made on winners. Above 1.5 is healthy, below 1 means the book lost money (' + (T.profit_factor >= 1.5 ? 'healthy' : T.profit_factor >= 1 ? 'thin' : 'losing') + ' here).', 'Gross profit ÷ gross loss')
    + prow('Payoff ratio', T.payoff, 'The average win was ' + T.payoff + ' times the average loss. With ' + winRate.toFixed(0) + '% winners, that size gap is what pays for the many small losses.', 'Average win % ÷ average loss %')
    + prow('Total transaction costs', momInr(S.costs_rs), 'Tax and slippage paid over the whole test, ' + (S.net_profit ? (100 * S.costs_rs / S.net_profit).toFixed(1) + '% of the net profit' : '') + '. Brokerage and depository charges are not included, so real costs are a little higher.', 'STT and slippage; brokerage and depository charges are not included'));
  const tW = pblk('Winners', 'In plain words: ' + W.count + ' winning trades earned ' + momCr(W.total_rs) + ' in total, ' + (Lo.total_rs ? f1(W.total_rs / Math.abs(Lo.total_rs)) : '—') + ' times what the losers gave back.',
    prow('Winning trades', W.count + ' (' + W.share_pct + '%)', 'About ' + f1(W.share_pct / 10) + ' trades in 10 make money. This is not a high-hit-rate system: it works because winners are big, not because most trades win.')
    + prow('Total profit', momSigned(W.total_rs), 'The sum of every winning trade, before the losers are taken off.')
    + prow('Avg. profit', momSigned(W.avg_rs), 'A typical winner made this much on a ' + momCr(capP) + ' MOM portfolio.')
    + prow('Avg. profit %', momPct(W.avg_pct, 2), 'A typical winner gained ' + f1(W.avg_pct) + '% on the money put in it: ' + f1(W.avg_pct / Math.abs(Lo.avg_pct)) + ' times the size of a typical loser.')
    + prow('Avg. days held', W.avg_bars, 'Winners were held ' + mo(W.avg_bars) + ', ' + f1(W.avg_bars / Lo.avg_bars) + ' times as long as losers: the rule lets winners run and drops laggards early.')
    + prow('Max. consecutive', W.max_consecutive, 'The longest run of winning trades in a row. Streaks happen, and so do losing ones: do not read a good month as skill or a bad one as failure.')
    + prow('Largest win', momSigned(W.largest_rs) + ' · ' + ndEsc(W.largest_name), 'The single best trade: ' + momPct(W.largest_pct, 0) + (bigShare != null ? ', yet only ' + bigShare + '% of all winning profit, so the result does not hang on one lucky stock.' : '.'))
    + prow('Days in largest win', W.largest_bars, 'The best trade took ' + mo(W.largest_bars) + ' to build. Selling winners early would have missed it.'));
  const tL = pblk('Losers', 'In plain words: ' + Lo.count + ' losing trades cost ' + momCr(Lo.total_rs) + ' in total. More than half of all trades lose; the rule accepts that.',
    prow('Losing trades', Lo.count + ' (' + Lo.share_pct + '%)', 'About ' + f1(Lo.share_pct / 10) + ' trades in 10 lose money. Expect to be wrong more often than right and to stay with the plan anyway.')
    + prow('Total loss', momSigned(Lo.total_rs), 'The sum of every losing trade: the price of finding the winners.')
    + prow('Avg. loss', momSigned(Lo.avg_rs), 'A typical loser cost this much on a ' + momCr(capP) + ' MOM portfolio.')
    + prow('Avg. loss %', momPct(Lo.avg_pct, 2), 'A typical loser fell ' + f1(Math.abs(Lo.avg_pct)) + '% before the rule sold it, far smaller than a typical winner (' + momPct(W.avg_pct, 1) + ').')
    + prow('Avg. days held', Lo.avg_bars, 'Losers were dropped after ' + mo(Lo.avg_bars) + ', much sooner than winners: laggards fall down the ranking and are sold at the next ' + (S.weekly ? 'weekly rebalance' : 'month-end') + '.')
    + prow('Max. consecutive', Lo.max_consecutive, 'The longest run of losing trades in a row. A run like this will happen again; it is part of the design and not a sign the rule has broken.')
    + prow('Largest loss', momSigned(Lo.largest_rs) + ' · ' + ndEsc(Lo.largest_name), 'The single worst trade lost ' + f1(Math.abs(Lo.largest_pct)) + '%. The rule sells on rank, not on a price stop, so one stock can fall this far; at 5% of the MOM portfolio that is about ' + f1(lossShare) + '% of the MOM portfolio.')
    + prow('Days in largest loss', Lo.largest_bars, 'The worst trade took ' + mo(Lo.largest_bars) + ' from entry to exit: the rule gives a stock time, and sometimes that costs.'));
  // Risk panel in plain words (user 2026-12-29: 'in these ratios there is no insight in layman language'): a third column that reads each ratio against the MOM portfolio\'s own numbers
  const cap0 = S.initial_capital || 2000000, r1 = x => momInr(Math.round(x / 1000) * 1000), ddAbs = Math.abs(S.max_dd_pct), loseMo = Math.round(12 * (1 - S.positive_months_pct / 100));
  const R3 = S.rolling_3y, grade = (v, hi, mid) => v >= hi ? 'strong' : v >= mid ? 'acceptable' : 'weak';
  const rrow = (l, v, plain, tip) => '<tr><td class="txt"' + (tip ? ' title="' + ndEsc(tip) + '"' : '') + '>' + l + '</td><td>' + v + '</td><td class="txt" style="white-space:normal;min-width:340px;font-size:12.5px;opacity:.9">' + plain + '</td></tr>';
  const rkRows = rrow('Max drawdown', S.max_dd_pct + '%', 'The worst fall from a peak. A ' + momCr(cap0) + ' MOM portfolio would have shown about ' + r1(cap0 * (1 - ddAbs / 100)) + ' at the bottom, before it recovered. Expect at least one stretch like this: the real test is whether you can sit through it without selling.')
    + rrow('Return ÷ drawdown (Calmar)', S.calmar, 'Yearly return divided by the worst fall: each 1% of worst-case pain earned ' + S.calmar + '% a year. Above 1 is strong, 0.5 to 1 is acceptable, under 0.5 means the pain was not well paid (' + grade(S.calmar, 1, 0.5) + ' here).')
    + rrow('Volatility (annual)', S.volatility_pct + '%', 'How bumpy the ride is. In a typical year the value swings about ' + S.volatility_pct + '% around its trend, roughly ' + r1(cap0 * S.volatility_pct / 100) + ' either way on this MOM portfolio. Higher means a rougher journey, not a worse result.')
    + rrow('Sharpe (6% risk-free)', S.sharpe, 'Return above a 6% safe deposit, per unit of ups and downs. Above 1 is good, 0.5 to 1 is fair, under 0.5 means the bumps were not worth it (' + grade(S.sharpe, 1, 0.5) + ' here).')
    + rrow('Sortino', S.sortino, 'Like Sharpe, but it counts only the down moves, which are the ones that hurt. ' + (S.sortino > S.sharpe ? 'It is higher than Sharpe, so most of the bumpiness is on the way up.' : 'It is not higher than Sharpe, so the bumpiness is mostly on the way down.'))
    + rrow('Positive months', S.positive_months_pct + '% of ' + S.months, 'About ' + f1(S.positive_months_pct / 10) + ' months in every 10 ended in profit, so expect roughly ' + loseMo + ' losing month' + (loseMo === 1 ? '' : 's') + ' in a normal year. A losing month is part of the design, not a fault.')
    + rrow('Best / worst month', momPct(S.best_month_pct) + ' / ' + momPct(S.worst_month_pct), 'A single month has gone as high as ' + momPct(S.best_month_pct) + ' and as low as ' + momPct(S.worst_month_pct) + '. The worst month alone took about ' + r1(cap0 * Math.abs(S.worst_month_pct) / 100) + ' off a ' + momCr(cap0) + ' MOM portfolio.')
    + (R3 ? rrow('Rolling 3-year return (per year)', R3.min_pct + '% to ' + R3.max_pct + '% (median ' + R3.median_pct + '%)', 'Pick any 3-year stretch in the test: the yearly return ' + (R3.min_pct > 0 ? 'was never below ' + R3.min_pct + '%' : 'ranged down to ' + R3.min_pct + '%') + ', typically about ' + R3.median_pct + '%. This is the fairest picture of what a patient investor might see; it is a past range, not a promise.', 'Every 3-year window that ended at a month-end')
      + rrow('3-year windows that lost money', R3.negative_share_pct + '%', R3.negative_share_pct === 0 ? 'In no 3-year stretch of this test would you have been down. Past results only: the shorter the history, the less this proves.' : 'In ' + R3.negative_share_pct + '% of 3-year stretches the MOM portfolio ended lower than it began: give it more than three years.') : '');
  const rk = '<section class="d2-panel"><div class="d2-panel-head"><div><div class="d2-title">Risk</div><div class="d2-hint">In plain words: the test compounded ' + S.cagr_pct + '% a year but fell as much as ' + ddAbs + '% from a peak on the way, and about ' + loseMo + ' months in a year lost money. The right column translates each ratio for a ' + momCr(cap0) + ' MOM portfolio. A backtest, not a forecast.</div></div></div><div style="overflow-x:auto"><table class="a2-t mom-kv"><tbody>' + rkRows + '</tbody></table></div></section>';
  // charts
  const se = S.series, eqS = [{ v: se.equity, c: 'var(--accent)', w: 2.2 }, { v: se.benchmark, c: 'var(--text-muted)', w: 1.5, dash: 1 }];
  const mx = Math.max(...se.equity, ...se.benchmark), mn = Math.min(...se.equity, ...se.benchmark), tk = []; for (let p = Math.pow(10, Math.floor(Math.log10(mn))); p <= mx; p *= 10) [1, 2, 5].forEach(m => { if (m * p >= mn && m * p <= mx) tk.push(m * p); });
  const ch1 = '<section class="d2-panel" style="margin:13px 0"><div class="d2-panel-head"><div><div class="d2-title">Growth of the MOM portfolio</div><div class="d2-hint"><span style="color:var(--accent)">━</span> MOM portfolio · <span style="opacity:.7">╌</span> ' + ndEsc(S.benchmark.label.toLowerCase()) + ' (' + S.benchmark.cagr_pct + '% a year, worst drop ' + S.benchmark.max_dd_pct + '%). Log scale, month-end, from ' + momCr(S.initial_capital) + '.</div></div></div><div style="padding:6px 10px">' + momLine(eqS, se.months, { log: true, lo: mn, hi: mx, ticks: tk, fmt: momCr, label: 'Equity curve' }) + '</div></section>';
  const ch2 = '<section class="d2-panel" style="margin-bottom:13px"><div class="d2-panel-head"><div><div class="d2-title">Drawdown</div><div class="d2-hint">How far the MOM portfolio sat below its previous peak at each month-end.</div></div></div><div style="padding:6px 10px">' + momLine([{ v: se.drawdown_pct, c: 'var(--red)', area: 1, w: 1.5 }], se.months, { lo: Math.min(...se.drawdown_pct, -10), hi: 0, ticks: [0, -10, -20, -30, -40, -50, -60].filter(t => t >= Math.min(...se.drawdown_pct) - 10), fmt: v => v + '%', h: 170, label: 'Drawdown' }) + '</div></section>';
  // yearly + monthly grid
  const yr = '<section class="d2-panel" style="margin-bottom:13px"><div class="d2-panel-head"><div class="d2-title">Year by year</div></div><div style="overflow-x:auto"><table class="a2-t"><thead><tr><th class="txt">Year</th>' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'].map(m => '<th>' + m + '</th>').join('') + '<th>Year</th></tr></thead><tbody>'
    + S.yearly.map(y => '<tr><td class="txt"><b>' + y.year + '</b>' + (y.partial ? ' <span style="opacity:.6;font-size:11px">part</span>' : '') + '</td>' + [...Array(12).keys()].map(m => { const v = S.monthly_returns[y.year + '-' + String(m + 1).padStart(2, '0')]; return '<td style="' + momCol(v) + ';' + (v != null && Math.abs(v) >= 8 ? 'font-weight:600' : '') + '">' + (v == null ? '' : v.toFixed(1)) + '</td>'; }).join('') + '<td style="' + momCol(y.return_pct) + ';font-weight:700">' + momPct(y.return_pct) + '</td></tr>').join('') + '</tbody></table></div></section>';
  // confidence checks
  const rn = S.random_null, hv = S.halves, g = S.grid, sv = S.score_variants, bm = S.benchmark;
  const check = (q, ans, ok, why) => '<tr><td class="txt"><b>' + q + '</b></td><td class="txt" style="color:var(--' + (ok ? 'green' : 'amber') + ')"><b>' + ans + '</b></td><td class="txt" style="white-space:normal">' + why + '</td></tr>';
  const chk = '<section class="d2-panel" style="margin-bottom:13px"><div class="d2-panel-head"><div><div class="d2-title">Can you trust it? Five checks on this backtest</div><div class="d2-hint">Each check tries to break the result. A pass does not predict the future; it only says the edge is not an accident of one setting, one period or luck.</div></div></div><div style="overflow-x:auto"><table class="a2-t mom-chk"><tbody>'
    + check('Does it beat luck?', rn.beaten_pct >= 95 ? 'Yes' : 'Doubtful', rn.beaten_pct >= 95, 'Same rules but a random ranking, ' + rn.draws + ' tries: the median made ' + rn.median_cagr_pct + '% a year, the best ' + rn.max_cagr_pct + '%. The real ranking made ' + S.cagr_pct + '% and beat ' + rn.beaten_pct + '% of the random runs.' + (S.weekly ? ' Weak evidence here: a fresh random ranking every week trades far more than the real rule, so its costs sink it.' : ''))
    + check('Does it beat owning the universe?', bm.edge_cagr_pts >= 3 ? 'Yes, by ' + bm.edge_cagr_pts + ' points' : 'Marginal', bm.edge_cagr_pts >= 3, 'Holding every stock in the universe equally (no costs, rebalanced daily) made ' + bm.cagr_pct + '% a year with a ' + bm.max_dd_pct + '% worst drop. Momentum adds ' + bm.edge_cagr_pts + ' points a year and the worst drop is ' + (S.max_dd_pct > bm.max_dd_pct ? 'shallower (' + S.max_dd_pct + '% against ' + bm.max_dd_pct + '%).' : 'no shallower (' + S.max_dd_pct + '% against ' + bm.max_dd_pct + '%).'))
    + check('Does it work in both halves?', hv[0].cagr_pct > 8 && hv[1].cagr_pct > 8 ? 'Yes' : 'Uneven', hv[0].cagr_pct > 8 && hv[1].cagr_pct > 8, hv[0].label + ': ' + hv[0].cagr_pct + '% a year (worst drop ' + hv[0].max_dd_pct + '%). ' + hv[1].label + ': ' + hv[1].cagr_pct + '% (' + hv[1].max_dd_pct + '%).')
    + check('Is it fragile to the settings?', (Math.min(...g.map(x => x.cagr_pct)) >= 0.6 * S.cagr_pct) ? 'No' : 'Somewhat', Math.min(...g.map(x => x.cagr_pct)) >= 0.6 * S.cagr_pct, 'Nine nearby settings (hold 15 to 30, sell below rank 20 to 60) gave ' + Math.min(...g.map(x => x.cagr_pct)) + '% to ' + Math.max(...g.map(x => x.cagr_pct)) + '% a year. The rule (20, sell below 40) ranks ' + (1 + g.filter(x => x.cagr_pct > S.cagr_pct).length) + ' of ' + g.length + ' among them, so it is not a lucky peak. Selling at rank 20 with no buffer gave ' + ((g.find(x => x.hold === 20 && x.sell_below === 20) || {}).cagr_pct) + '%.')
    + check(S.weekly ? 'Is 12-month ROC the right score?' : 'Is RSI the right score?', sv.every(x => x.cagr_pct <= S.cagr_pct + 1) ? 'Holds up' : 'Close call', sv.every(x => x.cagr_pct <= S.cagr_pct + 1), sv.map(x => x.label + ': ' + x.cagr_pct + '% (drop ' + x.max_dd_pct + '%)').join('; ') + '. The rule: ' + S.cagr_pct + '% (' + S.max_dd_pct + '%).')
    + '</tbody></table></div></section>';
  const gr = '<section class="d2-panel" style="margin-bottom:13px"><div class="d2-panel-head"><div class="d2-title">Settings neighbourhood</div></div><div style="overflow-x:auto"><table class="a2-t"><thead><tr><th class="txt">Hold</th><th>Sell below rank</th><th>Annual return</th><th>Max drawdown</th></tr></thead><tbody>' + g.map(x => '<tr' + (x.rule ? ' class="mom-top"' : '') + '><td class="txt">' + x.hold + (x.rule ? ' · the rule' : '') + '</td><td>' + x.sell_below + '</td><td>' + x.cagr_pct + '%</td><td>' + x.max_dd_pct + '%</td></tr>').join('') + '</tbody></table></div></section>';
  const dd = '<section class="d2-panel" style="margin-bottom:13px"><div class="d2-panel-head"><div class="d2-title">Three worst drawdowns</div><div class="d2-hint">Expect at least one of these every few years. Could you sit through the depth and the time underwater?</div></div><div style="overflow-x:auto"><table class="a2-t"><thead><tr><th class="txt">Peak</th><th class="txt">Trough</th><th class="txt">Recovered</th><th>Depth</th><th>Days to the bottom</th><th>Days underwater</th></tr></thead><tbody>' + S.drawdowns.map(d => '<tr><td class="txt">' + ndEsc(d.peak) + '</td><td class="txt">' + ndEsc(d.trough) + '</td><td class="txt">' + (d.recovered ? ndEsc(d.recovered) : 'not yet') + '</td><td style="color:var(--red)">' + d.depth_pct + '%</td><td>' + d.days_to_trough + '</td><td>' + d.days_underwater + '</td></tr>').join('') + '</tbody></table></div></section>';
  const cav = '<section class="d2-panel"><div class="d2-panel-head"><div class="d2-title">What this does not show</div></div><div class="mom-cav"><p><b>Survivorship.</b> The price files hold no delisted stocks, so every stock in the test survived to today. Real results will be lower, most of all in micro and small caps.</p><p><b>Costs.</b> 0.1% STT plus ' + S.slippage_pct + '% slippage a side; brokerage, depository charges and taxes are not included. Orders at the next session\'s close are assumed to fill at that close.</p><p><b>Capital.</b> Run at the MOM portfolio\'s own ' + momCr(P.capital) + ' with whole shares, so a stock priced above one slot is skipped.</p><p><b>One period.</b> About ' + S.years + ' years that include the 2020 and 2021 run. Losing years in this test: ' + (S.yearly.filter(y => y.return_pct < 0).map(y => y.year + ' (' + y.return_pct + '%)').join(', ') || 'none') + '.</p><p><b>MOM portfolios move together.</b> The AZ-MOM, ND-MOM and MC-MOM portfolios have a monthly return correlation of about 0.7, so running all three is not three independent bets.</p>' + (PT && L ? '<p><b>The gap.</b> Today\'s-list result ' + L.cagr_pct + '% against ' + PT.cagr_pct + '% by rule, on the same dates and costs. Plan on the lower number.</p>' : '') + '</div></section>';
  return '<div style="margin-bottom:10px">' + sw + '<div class="d2-hint" style="margin-top:8px">' + note + ' Rs ' + (P.capital / 1e5).toFixed(0) + ' lakh MOM portfolio · generated ' + ndEsc((P.generated_at || '').slice(0, 10)) + ' · prices to ' + ndEsc(P.as_of) + ' · ' + ndEsc(P.costs) + '.</div></div>'
    + k1 + k2 + '<div>' + tAll + tW + tL + '</div><div style="margin-top:13px">' + rk + '</div>' + ch1 + ch2 + yr + chk + gr + dd + cav;
}
// Hover candle chart (user, 2026-12-29: 'in momentum investing tab I don't see the candle chart while I hover'): any stock name in the page shows its last 126 daily candles with the 50 EMA.
// Data: <ws>-live/data/mom_chart.json (scripts/mom_rank.py): the liquid top 100 ranks and the held stocks only; the same drawing as the MC tab (mcChartSvg).
(function momChartInit() {
  let pop = null, shown = null; const cache = {};
  const el = () => pop || (pop = Object.assign(document.body.appendChild(document.createElement('div')), { className: 'cc-hapop' }));
  const hide = () => { shown = null; if (pop) pop.style.display = 'none'; };
  const load = ws => cache[ws] || (cache[ws] = momJson(momUrl(ws, 'mom_chart.json')));
  document.addEventListener('mouseover', e => {
    const t = e.target && e.target.closest ? e.target.closest('b.stk') : null;
    if (!t || !t.closest('#mom-root')) return;
    const sym = t.textContent.trim(); if (shown === sym) return;
    load(momWs()).then(j => {
      const c = j && j.chart && j.chart[sym]; if (!c || (!t.matches(':hover') && !document.documentElement.classList.contains('touch-ui'))) return;
      const p = el(), mc = (momCache[momWs()] || {}).rank, row = mc && (mc.table || []).find(x => x.symbol === sym);
      p.innerHTML = '<div class="hd"><b>' + ndEsc(sym) + '</b><span>Daily candles · last ' + c.c.length + ' sessions · <b style="color:var(--accent)">50 EMA ' + c.e[c.e.length - 1] + '</b>' + (row ? ' · rank ' + (row.rank == null ? '—' : row.rank) + (row.roc12_pct != null ? ' · ROC 12m ' + row.roc12_pct + '%' : ' · score ' + row.score) : '') + '</span></div>' + mcChartSvg(sym, c);
      p.style.display = 'block'; shown = sym;
      const r = t.getBoundingClientRect(), pw = p.offsetWidth, ph = p.offsetHeight;
      p.style.left = Math.max(8, Math.min(window.innerWidth - pw - 8, r.right + 12)) + 'px';
      p.style.top = Math.max(8, Math.min(window.innerHeight - ph - 8, r.top - 20)) + 'px';
    });
  });
  document.addEventListener('mouseout', e => { const t = e.target && e.target.closest ? e.target.closest('b.stk') : null; if (t && t.closest('#mom-root')) hide(); });
  document.addEventListener('scroll', hide, true);
})();
// the nav badge needs the calendar only: paint it once the page has loaded and after each workspace switch
setTimeout(() => { try { momNavInit(); } catch (e) {} }, 800);

// Momentum portfolio strip on the ND / AZ Dashboard (user 2026-12-31): the MOM portfolio\'s own value, return, realised and open profit, invested and the next rebalance,
// from the same files as the Momentum tab's Live tracking (mom_rank.json MOM portfolio + positions, mom_ledger.json, mom_live_prices.json); an empty MOM portfolio shows its starting capital
// The eight live-performance KPIs of one MOM portfolio (user 2026-12-31): used by the ND / AZ Dashboard strip and by the MC Dashboard
function momStripKpis(c, ws) {
  const R = c.rank, sl = R.sleeve || {}, SP = R.sleeve_positions || {}, tb = {}; (R.table || []).forEach(r => tb[r.symbol] = r);
  const LG = c.ledger || { deposits: [], closed: [] }, base = sl.base || sl.capital || 0;
  const dep = (LG.deposits || []).reduce((a, d) => a + d.amount, 0) || base, real = (LG.closed || []).reduce((a, x) => a + (x.pnl || 0), 0);
  let inv = 0, val = 0; Object.keys(SP).forEach(s => { const p = SP[s], px = momPx(c, s, tb[s]); inv += (p.avg_cost || 0) * p.qty; val += (px != null ? px : p.avg_cost || 0) * p.qty; });
  const open = val - inv, tot = val + dep + real - inv, profit = tot - dep, n = Object.keys(SP).length, rb = momRb(new Set(((c.hol || {}).holidays) || []));
  const kpi = (l, v, sub, st, tip) => '<div class="d2-kpi"' + (tip ? ' title="' + tip + '"' : '') + '><div class="d2-label">' + l + '</div><div class="d2-value" style="' + (st || '') + '">' + v + '</div>' + (sub ? '<div class="d2-note">' + sub + '</div>' : '') + '</div>';
  return kpi('MOM value', momCr(tot), 'Start ' + momCr(dep) + ' + P&amp;L') + kpi('Return', momPct(dep ? 100 * profit / dep : null, 2), 'On money put in', momCol(profit))
    + kpi('Return on invested', inv ? momPct(100 * open / inv, 2) : '—', inv ? 'Open profit on cost' : 'Nothing held yet', momCol(open)) + kpi('Realised P&amp;L', momSigned(real), (LG.closed || []).length + ' closed trades', momCol(real))
    + kpi('Unrealised MTM', momSigned(open), 'Open book', momCol(open)) + kpi('Total P&amp;L', momSigned(profit), 'Realised + unrealised', momCol(profit))
    + kpi('Invested', inv ? momCr(inv) : '₹0', n + ' open positions', '', 'Cost of the MOM shares held') + kpi('Next rebalance', momDay(rb.last), (sl.positions || 20) + ' positions at ' + (sl.slot_pct || 5) + '% each');
}
async function momDashStrip() {
  const wrap = document.getElementById('d2-mom-wrap'), el = document.getElementById('d2-mom-kpis'); if (!wrap || !el) return;
  const ws = WS.id, on = ws === 'nd' || ws === 'az';
  const sw = document.getElementById('d2-sw-title'); if (sw) sw.innerHTML = 'Swing portfolio <b>' + ws.toUpperCase() + 'SW</b>';
  wrap.style.display = on ? '' : 'none'; if (!on) return;
  const tt = document.getElementById('d2-mom-title'); if (tt) tt.innerHTML = 'Momentum portfolio <b>' + ws.toUpperCase() + 'MI</b>';
  const c = await momLoad(ws); if (WS.id !== ws || !c.rank) { if (!c.rank) wrap.style.display = 'none'; return; }
  el.innerHTML = momStripKpis(c);
  momEquity(ws, 'd2-mom-curve').catch(e => console.error('equity curve', e));
}

// ---- Equity curve on each Dashboard (user 2026-12-31): the MOM portfolio's value from the refresh snapshots (one row per date in mom_ledger.json nav, the last run of the day wins)
// against the Nifty 500 (market-data/n500_regime.json series), both as % since the first snapshot. Hover shows the values like the reference chart.
window._momEq = window._momEq || {};
function momEqHover(ev, id) {
  const D = window._momEq[id], tip = document.getElementById(id + '-tip'), svg = ev.currentTarget; if (!D || !tip) return;
  const r = svg.getBoundingClientRect(), px = (ev.clientX - r.left) / r.width * D.W;
  let k = 0; D.xs.forEach((x, i) => { if (Math.abs(x - px) < Math.abs(D.xs[k] - px)) k = i; });
  const p = D.pts[k], f = v => (v > 0 ? '+' : '') + v.toFixed(2) + '%';
  tip.innerHTML = '<div class="eq-tip-d">' + ndEsc(p.label) + '</div><div><i style="background:var(--accent)"></i>MOM value: <b>' + momInr(p.value) + '</b></div>' + (p.bench != null ? '<div><i style="background:#8b5cf6"></i>Nifty 500: <b>' + p.bench.toLocaleString('en-IN', { maximumFractionDigits: 2 }) + '</b></div>' : '')
    + '<hr><div class="eq-tip-s">Since ' + ndEsc(D.since) + '</div><div>MOM portfolio: <b style="color:' + (p.ret >= 0 ? 'var(--green)' : 'var(--red)') + '">' + f(p.ret) + '</b></div>' + (p.benchRet != null ? '<div>Nifty 500: <b style="color:' + (p.benchRet >= 0 ? 'var(--green)' : 'var(--red)') + '">' + f(p.benchRet) + '</b></div>' : '');
  tip.style.display = 'block';
  const wrap = tip.parentNode.getBoundingClientRect(), left = (D.xs[k] / D.W) * r.width + (r.left - wrap.left), right = left + 12 + tip.offsetWidth > wrap.width;
  tip.style.left = (right ? left - tip.offsetWidth - 12 : left + 12) + 'px'; tip.style.top = '8px';
  const cur = document.getElementById(id + '-cur'); if (cur) { cur.setAttribute('x1', D.xs[k]); cur.setAttribute('x2', D.xs[k]); cur.style.display = ''; }
}
function momEqLeave(id) { const t = document.getElementById(id + '-tip'), c = document.getElementById(id + '-cur'); if (t) t.style.display = 'none'; if (c) c.style.display = 'none'; }
async function momEquity(ws, elId) {
  const el = document.getElementById(elId); if (!el) return;
  const c = await momLoad(ws); if (!document.getElementById(elId)) return;
  const nav = ((c.ledger || {}).nav || []).filter(r => r.date && r.value != null), n5 = (await momJson('market-data/n500_regime.json')) || {}, ser = n5.series || [];
  const title = WORKSPACES[ws].label + '-MOM equity curve', head = '<div class="d2-panel-head"><div class="d2-title">' + ndEsc(title) + '</div>';
  if (!nav.length) { el.innerHTML = '<section class="d2-panel eq-panel">' + head + '</div><div class="a2-pending" style="margin:12px">The curve starts with the first refresh after the first MOM position is recorded, then adds one point per refresh day.</div></section>'; return; }
  const benchAt = d => { let v = null; for (const s of ser) { if (s[0] <= d) v = s[1]; else break; } return v; };
  const b0 = benchAt(nav[0].date), W = 900, H = nav.length < 2 ? 170 : 300, ml = 52, mr = 16, mt = 14, mb = 26;
  const pts = nav.map(r => { const b = benchAt(r.date); return { date: r.date, label: ndFmtDate(r.date) + (r.ts ? ' ' + r.ts.slice(11, 16) + ' IST' : ''), value: r.value, ret: (r.index || 100) - 100, bench: b, benchRet: (b != null && b0) ? 100 * (b / b0 - 1) : null }; });
  const vals = pts.flatMap(p => [p.ret, p.benchRet]).filter(v => v != null).concat(0), lo0 = Math.min(...vals), hi0 = Math.max(...vals), span = (hi0 - lo0) || 1, lo = lo0 - span * .12, hi = hi0 + span * .12;
  const t0 = Date.parse(pts[0].date), t1 = Date.parse(pts[pts.length - 1].date), x = i => pts.length === 1 ? (ml + (W - ml - mr) / 2) : ml + (W - ml - mr) * ((Date.parse(pts[i].date) - t0) / ((t1 - t0) || 1)), y = v => mt + (H - mt - mb) * (1 - (v - lo) / (hi - lo));
  let g = ''; const step = Math.pow(10, Math.floor(Math.log10(span / 4))), nice = [1, 2, 2.5, 5, 10].map(m => m * step).find(s => span / s <= 5) || step * 10;
  for (let v = Math.ceil(lo / nice) * nice; v <= hi; v += nice) g += '<line x1="' + ml + '" x2="' + (W - mr) + '" y1="' + y(v).toFixed(1) + '" y2="' + y(v).toFixed(1) + '" stroke="var(--border)" stroke-width="1"' + (Math.abs(v) < nice / 1e3 ? ' stroke-dasharray="4 3"' : '') + '/><text x="' + (ml - 7) + '" y="' + (y(v) + 3.5).toFixed(1) + '" text-anchor="end" font-size="11" fill="var(--text-muted)">' + (v > 0 ? '+' : '') + (Math.round(v * 100) / 100) + '%</text>';
  const xl = Math.min(6, pts.length); for (let k = 0; k < xl; k++) { const i = xl === 1 ? 0 : Math.round(k * (pts.length - 1) / (xl - 1)); g += '<text x="' + x(i).toFixed(1) + '" y="' + (H - 7) + '" text-anchor="' + (k === 0 && pts.length > 1 ? 'start' : k === xl - 1 && pts.length > 1 ? 'end' : 'middle') + '" font-size="11" fill="var(--text-muted)">' + ndEsc(ndFmtDate(pts[i].date)) + '</text>'; }
  const line = (key, col, w, area) => { const P = pts.map((p, i) => p[key] == null ? null : [x(i), y(p[key])]).filter(Boolean); if (!P.length) return ''; const s = P.map(q => q[0].toFixed(1) + ',' + q[1].toFixed(1)).join(' ');
    return (area && P.length > 1 ? '<polygon points="' + P[0][0].toFixed(1) + ',' + y(0).toFixed(1) + ' ' + s + ' ' + P[P.length - 1][0].toFixed(1) + ',' + y(0).toFixed(1) + '" fill="' + col + '" opacity=".13"/>' : '') + (P.length > 1 ? '<polyline points="' + s + '" fill="none" stroke="' + col + '" stroke-width="' + w + '" stroke-linejoin="round"/>' : '') + (P.length > 60 ? '' : P.map(q => '<circle cx="' + q[0].toFixed(1) + '" cy="' + q[1].toFixed(1) + '" r="' + (P.length > 1 ? 3 : 5) + '" fill="' + col + '"/>').join('')); };
  g += line('benchRet', '#8b5cf6', 2, false) + line('ret', 'var(--accent)', 2.6, true);
  const id = 'eq-' + elId; window._momEq[id] = { W, xs: pts.map((p, i) => x(i)), pts, since: ndFmtDate(pts[0].date) };
  const last = pts[pts.length - 1], lastTs = nav[nav.length - 1].ts, f = v => v == null ? '—' : (v > 0 ? '+' : '') + v.toFixed(2) + '%';
  el.innerHTML = '<section class="d2-panel eq-panel">' + head + '<div class="eq-legend"><span><i style="background:var(--accent)"></i>' + ndEsc(WORKSPACES[ws].label) + '-MOM portfolio</span><span><i style="background:#8b5cf6"></i>Nifty 500</span></div>'
    + '<div class="mh-ts' + (momStale(last.date) ? ' mh-stale' : '') + '">' + (lastTs ? 'Last snapshot ' + ndEsc(wsFmtT(lastTs, true) || '') + ' IST' : 'Last snapshot ' + ndEsc(ndFmtDate(last.date))) + '</div></div>'
    + '<div class="eq-body"><div class="eq-stats"><div><span>MOM value</span><b>' + momInr(last.value) + '</b></div><div><span>Since ' + ndEsc(ndFmtDate(pts[0].date)) + '</span><b style="color:' + (last.ret >= 0 ? 'var(--green)' : 'var(--red)') + '">' + f(last.ret) + '</b></div><div><span>Nifty 500</span><b>' + f(last.benchRet) + '</b></div><div><span>Snapshots</span><b>' + pts.length + '</b></div></div>'
    + '<div class="eq-chart"><svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + ndEsc(title + ': ' + f(last.ret) + ' since ' + ndFmtDate(pts[0].date) + ' against Nifty 500 ' + f(last.benchRet)) + '" onmousemove="momEqHover(event,\'' + id + '\')" onmouseleave="momEqLeave(\'' + id + '\')">' + g
    + '<line id="' + id + '-cur" x1="0" x2="0" y1="' + mt + '" y2="' + (H - mb) + '" stroke="var(--text-muted)" stroke-dasharray="4 3" style="display:none"/></svg><div class="eq-tip" id="' + id + '-tip" style="display:none"></div></div></div>'
    + (pts.length === 1 ? '<div class="eq-note">One snapshot so far: each refresh adds a point, and the last refresh of a day replaces that day\'s earlier one.</div>' : '') + '</section>';
}
