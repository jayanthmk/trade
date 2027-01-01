// ── WORKSPACES (2.0) — broker-agnostic shell ────────
/* One shell, common pages, one adapter per broker. Pages never talk to a broker directly.
   DATA CONTRACT — every adapter must eventually return this shape; pages migrate to it one
   step at a time (Step 0 only wires the switcher + page gating, Swing Trading already reads ND):
     { meta:    { broker, strategy, source, fetchedAt, marketDate },
       capital: { initial, realised, unrealised, current },
       positions: [{ symbol, sector, entryDate, ageDays, qty, avgCost, cmp, plPct, plRs,
                     signal: 'EXIT'|'ADD-ON'|'HOLD', supertrend, flip, pctFromHigh, adds, rsi, addQty,
                     daysSinceBuy, ema200, ema50 }],
       closed:    [{ symbol, entryDate, exitDate, qty, entry, exit, plRs, plPct, holdDays }],
       signals:   { entry: [{ symbol, sector, date, cmp, supertrend, flip, pctFromHigh, hitDays, qtyToBuy,
                              hot52wh, hotTurn, ... }] },   // exit / add-on = positions[].signal
       rules:     { addTriggerPct, addCooldownDays, addFraction, staleDays } }
   Adapters live in WS_ADAPTERS (wsLoad caches into WS.data[brokerId]); ND's is wsNormalizeNd.
   Sources: browsers can't call MCP, so a Claude session (or later a scheduled job) pulls broker
   data over MCP and commits a snapshot JSON the adapter reads. AZ uses the legacy the sheet provider
   Sheet feed until its MCP snapshot exists. Strategy rules/thresholds belong to the workspace
   (nd252 vs SST differ), never to the pages. `pages` = which pages have real data today. */
const WS_KEY = 'tj_workspace';
const WORKSPACES = {
  nd:    { id: 'nd',    label: 'ND',      strategy: 'nd252', source: 'MCP snapshot',  status: 'live',
             snapshotUrl: 'nd-live/nd_live_signals.json', insightsUrl: 'nd-live/insights.json', banUrl: 'nd-live/data/fno_ban.json',
             ordersUrl: 'nd-live/data/orders_snapshot.json', swingChartUrl: 'nd-live/data/swing_chart.json', exitNotesUrl: 'nd-live/data/exit_notes.json', projectionUrl: 'nd-live/data/projection.json', optLedgerUrl: 'nd-live/data/option_ledger.json', crosscheckUrl: 'nd-live/data/signal_crosscheck.json', guardUrl: 'nd-live/data/guardrails.json',
             copy: { refreshCmd: '/nd-refresh', hasCC: true, strat: 'nd252', liveTitle: 'ND Live · nd252',
                     liveSub: "Live ND positions vs. backtester's daily Supertrend / 52-week-high signals", logoA: 'dh', logoB: '252', logoSub: '52-week-high swing',
                     entryShort: '52-week high, trend green', addShort: 'Down 6%+, trend green',
                     entryHint: 'Close at 52-week high + Supertrend green · not already a nd252 position · 🔥 = top-3 sector by 52WH breakouts or Supertrend turnarounds',
                     posHint: 'Every nd252 position', hideEntryCols: false,
                     entryFilter: ['All breakouts', '🔥 Hot sectors only', 'Hit today only'], entryEmpty: 'No fresh 52-week-high breakouts right now.',
                     otherOrderKind: 'Investment share', closedHint: 'Round trips from the imported transaction report',
                     closedSrc: 'the imported ND Global Transaction Report (equity only; option-hedge portfolio excluded; nd252 era from 21-Oct-26)',
                     entryRule: 'Enter only on a fresh 52-week high', lossTitle: 'Positions beyond the add-on trigger' },
             cfg: { staleDays: 3, addTriggerPct: -6, addCooldownDays: 7, addFraction: 0.1, // fallbacks; engine output wins
                    ref: { label: 'nd252 10-yr backtest', winRate: 42.05, avgPlPct: 8.45, trades: 5203 },
                    bt: { label: '10-yr backtest · Rs50L start · Rs5k + Rs2.5k ladder · 6% on idle cash', cagr: 28.01, maxDd: -15.6, winRate: 41.4, pf: 2.0, avgWin: 32.9, avgLoss: -9.1, holdWin: 102, holdLoss: 39, maxPos: 468, trades: 7847 } },
             pages: { live: true, covcall: true, dashboard: 'v2', performance: 'v2', analysis: 'v2', momentum: true } },   // 'v2' = contract-driven page-dashboard2
  az: { id: 'az', label: 'AZ',      strategy: 'F&O Supertrend', source: 'MCP snapshot', status: 'live',
             snapshotUrl: 'az-live/az_live_signals.json', wheelUrl: 'az-live/data/wheel_state.json', insightsUrl: 'az-live/insights.json', banUrl: 'az-live/data/fno_ban.json',
             ordersUrl: 'az-live/data/orders_snapshot.json', swingChartUrl: 'az-live/data/swing_chart.json', exitNotesUrl: 'az-live/data/exit_notes.json', projectionUrl: 'az-live/data/projection.json', optLedgerUrl: 'az-live/data/option_ledger.json', crosscheckUrl: 'az-live/data/signal_crosscheck.json', guardUrl: 'az-live/data/guardrails.json',
             ccUrl: 'az-live/covered_call_signals.json',
             cfg: { staleDays: 3, addTriggerPct: -6, addCooldownDays: 7, addFraction: 0.1,
                    bt: { label: '10-yr backtest · Rs30L start · Rs20k + Rs5k ladder · flip-today entry · 6% on idle cash', cagr: 20.21, maxDd: -21.32, winRate: 41.2, pf: 1.75, avgWin: 21.0, avgLoss: -6.8, holdWin: 106, holdLoss: 36, maxPos: 136, trades: 3656 } },
             copy: { refreshCmd: '/az-refresh', hasCC: false, optCol: true, strat: 'F&O Supertrend', liveTitle: 'AZ Live · Nifty F&O',
                     liveSub: "AZ holdings in Nifty F&O stocks vs. the backtester's daily Supertrend signals", logoA: 'F&O', logoB: '', logoSub: 'Supertrend swing',
                     entryShort: 'Supertrend flipped to green in the last 3 trading days', addShort: 'Down 6% or more, trend green',
                     entryHint: 'Supertrend flipped to green in the last 3 trading days · no open position in the stock · Nifty F&O stocks only · 🔥 = top-3 sector by Supertrend turnarounds',
                     posHint: 'Every Nifty F&O holding', hideEntryCols: true,
                     entryFilter: ['All flips', '🔥 Hot sectors only', 'Flipped today'], entryEmpty: 'No Supertrend flips to green in the last 3 trading days.', flipTodayMode: true,
                     otherOrderKind: 'Outside this dashboard', hideOtherOrders: true, closedHint: 'Round trips closed through this dashboard (none yet)',
                     closedSrc: 'trades closed through this dashboard (it starts with none; closed trades from the old sheet are not included)',
                     entryRule: 'Enter on a fresh Supertrend flip to green (within the last 3 trading days)', lossTitle: 'Positions in loss' },
             // 'sheet' = the old legacy-sheet dashboard, kept as one tab; every other page reads the MCP snapshot
             pages: { sheet: false, live: true, covcall: true, wheel: true, dashboard: 'v2', performance: 'v2', analysis: 'v2', momentum: true } },
  ic:   { id: 'ic',   label: 'IC',      strategy: 'Dividend · ETFs and wheel, bought below the 50-day EMA', source: 'the price feed + uploads', status: 'live',
             snapshotUrl: 'ic-live/ic_live_signals.json', holdingsUrl: 'ic-live/data/holdings_income.json', ccUrl: 'ic-live/covered_call_signals.json', banUrl: 'ic-live/data/fno_ban.json',
             copy: { refreshCmd: '/ic-refresh' },
             alt: { dashboard: { el: 'page-dashboard-ic', fn: 'icEnsure' } },   // IC has its own Dashboard (universe, dividends, entry signals)
             pages: { dashboard: 'v2', icuniverse: true, covcall: true } },     // no Swing Trading / Performance / Analysis: a dividend-only portfolio
  mc:      { id: 'mc',       label: 'MC',      strategy: 'Microcap · weekly 12-month ROC momentum', source: 'NSE + the price feed', status: 'live',
             snapshotUrl: 'mc-live/data/mc_universe.json', holdingsUrl: 'mc-live/data/holdings_snapshot.json', configUrl: 'mc-live/data/mc_config.json', copy: { refreshCmd: '/mc-refresh' },
             alt: { dashboard: { el: 'page-dashboard-mc', fn: 'mcEnsure' } },   // MC has its own Dashboard (the weekly ROC book), Open positions and Momentum Investing (user, 2026-12-30)
             pages: { dashboard: 'v2', momentum: true } },
  mf:      { id: 'mf',       label: 'MF',      strategy: 'Mutual funds · buy when NAV is below its 50-day EMA', source: 'AMFI NAV + mfapi.in', status: 'live',
             snapshotUrl: 'mf-live/data/mf_nav.json', configUrl: 'mf-live/data/rules.json', copy: { refreshCmd: 'python mf-live/scripts/refresh_mf.py' },
             alt: { dashboard: { el: 'page-dashboard-mf', fn: 'mfEnsure' } },   // MF has one page: its Dashboard (NAV chart, 50-day EMA, below-EMA alert), user 2026-12-30
             pages: { dashboard: 'v2' } },
  nf:      { id: 'nf',       label: 'NF',      strategy: 'Nifty hedge · sell calls on a close below the 10 / 20 / 50 / 100 / 200 EMA, close 1/5 on each way back', source: 'price feed, Nifty daily', status: 'live',
             snapshotUrl: 'nf-live/data/nf_chart.json', niftyUrl: 'nf-live/data/nifty_trend.json', metalsUrl: 'nf-live/data/metals_trend.json', configUrl: 'nf-live/data/rules.json', copy: { refreshCmd: 'python nf-live/scripts/refresh_nf.py' },
             alt: { dashboard: { el: 'page-dashboard-nf', fn: 'nfEnsure' } },   // NF has one page: its Dashboard (Nifty candles with five EMAs, end-of-day cross alert, hedge ladder), user 2026-12-30
             pages: { dashboard: 'v2' } },
};
const WS_PAGE_ORDER = ['dashboard', 'momentum', 'icuniverse', 'ndlive', 'covcall', 'wheel', 'performance', 'analysis', 'sheet'];
const WS = { id: 'nf' }; // NF is always the workspace on launch (user, 2026-12-31; was AZ from 2026-12-05); a saved choice is no longer read
const WS_ALT = { // pages whose DOM differs per workspace version: legacy page id -> { v2 element, ensure fn }
  dashboard:   { el: 'page-dashboard2',   fn: 'd2Ensure' },
  performance: { el: 'page-performance2', fn: 'p2Ensure' },
  analysis:    { el: 'page-analysis2',    fn: 'a2Ensure' },
};

function wsPageKey(id) { return id === 'ndlive' ? 'live' : id; }
function wsHasPage(wsId, pageId) {
  return pageId === 'config' || !!(WORKSPACES[wsId] && WORKSPACES[wsId].pages[wsPageKey(pageId)]);
}
function wsActivePageId() {
  if (window._sheetActive) return 'sheet';
  const p = document.querySelector('#swing-pages .page.active');
  return p ? p.id.replace(/^page-/, '') : null;
}

function wsGate(pageId) {
  const swing = document.getElementById('swing-pages');
  if (pageId === 'sheet') { // the legacy legacy-sheet dashboard: always the old page element, never the contract one
    const old = document.getElementById('page-dashboard'), alt = document.getElementById('page-dashboard2'), ph0 = document.getElementById('ws-empty');
    const ok0 = wsHasPage(WS.id, 'sheet');
    if (old) old.style.display = ok0 ? '' : 'none';
    if (alt) alt.style.display = 'none';
    if (ph0) ph0.style.display = 'none';
    return;
  }
  const page = document.getElementById('page-' + pageId);
  if (!swing || !page) return;
  const ok = wsHasPage(WS.id, pageId);
  const alt = (((WORKSPACES[WS.id] || {}).alt || {})[pageId]) || WS_ALT[pageId], altEl = alt && document.getElementById(alt.el);
  const useAlt = !!altEl && WORKSPACES[WS.id].pages[wsPageKey(pageId)] === 'v2';
  if (pageId === 'dashboard') ['page-dashboard2', 'page-dashboard-ic', 'page-dashboard-mc', 'page-dashboard-mf', 'page-dashboard-nf'].forEach(i => { const e = document.getElementById(i); if (e && e !== altEl) e.style.display = 'none'; });
  page.style.display = (ok && !useAlt) ? '' : 'none';
  if (altEl) altEl.style.display = (ok && useAlt) ? 'block' : 'none';
  if (ok && useAlt && typeof window[alt.fn] === 'function') window[alt.fn]();
  if (ok && pageId === 'icuniverse') icEnsure();
  if (ok && pageId === 'momentum') momEnsure();
  if (ok && pageId === 'wheel') whEnsure();
  let ph = document.getElementById('ws-empty');
  if (!ph) { ph = document.createElement('div'); ph.id = 'ws-empty'; swing.prepend(ph); }
  if (ok) { ph.style.display = 'none'; return; }
  const ws = WORKSPACES[WS.id];
  const names = { dashboard: 'Dashboard', performance: 'Performance', analysis: 'Analysis', strategy: 'Strategy', ndlive: 'Swing Trading', covcall: 'Options', icuniverse: 'Universe', momentum: 'Momentum Investing', wheel: 'Wheel' };
  const msg = ws.status === 'pending'
    ? `${ws.label} isn't connected yet. Its data will arrive over MCP — this page lights up automatically once a snapshot exists.`
    : (WS.id === 'nd'
        ? `The ND ${names[pageId]} page is next in the page-by-page rebuild. Swing Trading is ready now.`
        : `${ws.label} ${names[pageId]} needs the MCP connection, which isn't wired yet.`);
  ph.className = 'card ws-empty';
  ph.style.display = 'block';
  ph.innerHTML = `<div class="ws-empty-mark">${ws.label} · ${names[pageId] || pageId}</div><h2>Not available for this workspace yet</h2><p>${msg}</p>`;
}

function wsApply() {
  const ws = WORKSPACES[WS.id];
  document.querySelectorAll('.nd-stale-slot').forEach(s => { s.innerHTML = ''; });   // stale / guardrail chips belong to one broker: clear them, the page render repaints this broker's (IC has none)
  document.querySelectorAll('#ws-switch .ws-btn').forEach(b => {
    const on = b.dataset.ws === WS.id;
    b.classList.toggle('active', on);
    b.classList.toggle('pending', WORKSPACES[b.dataset.ws].status === 'pending');
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
    b.title = WORKSPACES[b.dataset.ws].label + ' · ' + WORKSPACES[b.dataset.ws].source;
  });
  const st = document.getElementById('ws-status');
  if (st) st.innerHTML = (ws.status === 'live' ? '● ' : '○ ') + `<b>${ws.label}</b> · ${ws.source}` + (ws.strategy ? ` · ${ws.strategy}` : '');
  document.querySelectorAll('.app-header .mc-mom-tab').forEach(t => { t.style.display = WS.id === 'mc' ? '' : 'none'; });
  document.querySelectorAll('.app-header .nav-tab[data-page]').forEach(t => {
    t.classList.toggle('nav-tab-off', !wsHasPage(WS.id, t.dataset.page));
    if (t.dataset.page === 'sheet') t.style.display = wsHasPage(WS.id, 'sheet') ? '' : 'none'; // only AZ has the old sheet dashboard
    if (t.dataset.page === 'momentum') t.style.display = wsHasPage(WS.id, 'momentum') && WS.id !== 'mc' ? '' : 'none';   // MC shows the four momentum tabs at the top level instead (user 2026-12-31)   // AZ, ND and MC (user, 2026-12-28); IC stays on dividends
    if (t.dataset.page === 'icuniverse') t.style.display = wsHasPage(WS.id, 'icuniverse') ? '' : 'none'; // only IC has the Universe tab
    if (t.dataset.page === 'wheel') t.style.display = wsHasPage(WS.id, 'wheel') ? '' : 'none';   // only AZ has the Wheel tab (user, 2026-12-13)
    if (['ndlive', 'performance', 'analysis'].includes(t.dataset.page)) t.style.display = (WS.id === 'ic' || WS.id === 'mc' || WS.id === 'mf' || WS.id === 'nf') ? 'none' : '';
    if (t.dataset.page === 'covcall') { const lab = t.querySelector('.nav-label-full'), sh = t.querySelector('.nav-label-short'); if (lab) lab.textContent = WS.id === 'nd' ? 'Wheel' : 'Options'; if (sh) sh.textContent = WS.id === 'nd' ? 'Whl' : 'Opt'; }   // ND's Options tab is the Wheel tab (user 2026-12-31)
    if (t.dataset.page === 'covcall') t.style.display = (WS.id === 'mc' || WS.id === 'mf' || WS.id === 'nf') ? 'none' : '';   // MC, MF and NF have no Options tab (user, 2026-12-27)   // IC (user, 2026-12-07): Dashboard, Universe and Options only, no swing trading
  });
  if (typeof momNavInit === 'function') momNavInit();   // rebalance-week badge on the Momentum tab
  if (typeof n500Alert === 'function') n500Alert();   // Nifty 500 vs 200 EMA banner sits above this workspace's Today panel
  const sig = document.getElementById('signal-run-info'); // "Signals: …" comes from the sheet feed only
  if (sig) sig.style.visibility = WS.id === 'az' ? '' : 'hidden';
  const cur = wsActivePageId();
  if (cur) wsGate(cur);
}

function wsSelect(id) {
  if (!WORKSPACES[id]) return;
  WS.id = id;
  try { localStorage.setItem(WS_KEY, id); } catch (e) {}
  ccAlias(); ccPrefetch(id);   // covered-call cache is per workspace: point the alias at this broker and load its file in the background
  // If the page we're on has no data for this workspace, hop to the first page that does
  const cur = wsActivePageId();
  if (cur && !wsHasPage(id, cur)) {
    const next = WS_PAGE_ORDER.find(p => wsHasPage(id, p));
    const btn = next && document.querySelector('.app-header .nav-tab[data-page="' + next + '"]');
    if (btn) showPage(next, btn);
  }
  wsApply();
  if (id === 'mc' || id === 'mf' || id === 'nf') { try { wsPaintFresh(); } catch (e) {} }
  if (wsActivePageId() === 'ndlive') ndLiveEnsure();
  if (wsActivePageId() === 'covcall') ccEnsure();   // switching broker while on Covered Call: load that broker's data (it used to keep the old broker's view)
  // AZ is still sheet-backed: load the legacy sheet feed the first time it's selected
}

// 'Last completed close 31-Dec-26' (+ '(today's session still open)' while NSE trades): the date a page's numbers are based on, not the refresh time (user 2026-12-31)
function wsCloseLabel(asOf) {
  const n = new Date(Date.now() + 5.5 * 3600e3), iso = n.toISOString(), today = iso.slice(0, 10), mins = +iso.slice(11, 13) * 60 + +iso.slice(14, 16), wd = n.getUTCDay();
  const hol = new Set(((window._momHol || {}).holidays) || []), open = asOf && asOf < today && wd !== 0 && wd !== 6 && !hol.has(today) && mins >= 555 && mins < 945;   // 09:15 to 15:45 IST
  return 'Last completed close ' + ndFmtDate(asOf) + (open ? ' (today\'s session still open)' : '');
}
function wsInit() {
  WS.id = 'nf';   // always open on NF (user, 2026-12-31; was AZ from 2026-12-05)
  // Opening on a workspace whose first page isn't Dashboard: land on a page that has data
  if (!wsHasPage(WS.id, 'dashboard')) {
    const next = WS_PAGE_ORDER.find(p => wsHasPage(WS.id, p));
    const btn = next && document.querySelector('.app-header .nav-tab[data-page="' + next + '"]');
    if (btn) showPage(next, btn);
  }
  wsApply();
  ccPrefetch(WS.id);
}
document.addEventListener('DOMContentLoaded', wsInit);

// ── NAVIGATION ──────────────────────────────────────
function showPage(id, btn) {
  window._sheetActive = id === 'sheet';
  const pid = id === 'sheet' ? 'dashboard' : id; // the 'sheet' tab shows the old legacy-sheet dashboard element
  document.querySelectorAll('.page-alt').forEach(p => p.style.display = 'none'); // wsGate re-shows the right one
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.nav-tab').forEach(t => t.classList.remove('active'));
  document.getElementById('page-' + pid).classList.add('active');
  btn.classList.add('active');
  if (typeof wsGate === 'function' && document.getElementById('page-' + pid).closest('#swing-pages')) wsGate(id);
  if (id === 'sheet' && !window._sheetRequested && loadConfig().url) { window._sheetRequested = true; refreshData(); }
  if (id === 'performance' && !window._perfChartsInit && WORKSPACES[WS.id].pages.performance !== 'v2') {
    const d = window._data;
    initPerfCharts(d ? d.closed : [], d ? d.initialCapital : 0, d ? d.open : []);
    window._perfChartsInit = true;
  }
  if (id === 'analysis' && !window._analysisChartsInit && WORKSPACES[WS.id].pages.analysis !== 'v2') {
    const d = window._data;
    initAnalysisCharts(d ? d.open : [], d ? d.closed : []);
    window._analysisChartsInit = true;
  }
  if (id === 'today') {
    const d = window._data;
    if (d) renderTodayActions(d.open, loadConfig());
  }
  if (id === 'strategy') {
    renderStrategyPage();
  }
  if (id === 'ndlive') ndLiveEnsure(); // Swing Trading: render the active workspace's data (fetch on first use)
  if (id === 'covcall') ccEnsure();
}

// ── ADAPTERS (broker data → the common contract; see WORKSPACES above) ────────
// Only ND has one today. AZ will get its own (sheet → contract now, MCP snapshot later).
const WS_ADAPTERS = {
  nd: {
    load: async cfg => {
      const res = await fetch(cfg.snapshotUrl + '?t=' + Date.now());
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return wsNormalizeNd(await res.json(), cfg);
    },
  },
  // AZ's engine writes the same snapshot shape, so it goes through the same normaliser
  az: {
    load: async cfg => {
      const res = await fetch(cfg.snapshotUrl + '?t=' + Date.now());
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return wsNormalizeNd(await res.json(), cfg);
    },
  },
};
WS.data = {};
async function wsLoad(id, force) {
  if (!force && WS.data[id]) return WS.data[id];
  const ad = WS_ADAPTERS[id];
  if (!ad) throw new Error('No adapter for workspace "' + id + '"');
  WS.data[id] = await ad.load(WORKSPACES[id]);
  return WS.data[id];
}

// nd_live_signals.json (snake_case, engine output) → contract (camelCase). One place to change if the
// engine's output shape changes; pages never read the raw file.
function wsNormalizeNd(raw, ws) {
  const cfg = ws.cfg || {};
  const marketDate = raw.market_data_date || null;
  const mk = (r, signal) => ({
    symbol: r.symbol, sector: r.sector || null, entryDate: r.entry_date, ageDays: r.age_days,
    qty: r.qty, avgCost: r.avg_cost, cmp: r.cmp, plPct: r.pl_pct, plRs: r.notional_pl_rs, signal,
    supertrend: r.supertrend_color, flip: r.flip_label, flipDate: r.flip_date || null, pctFromHigh: r.pct_from_52w_high,
    adds: r.num_adds, rsi: r.rsi14, addQty: r.add_qty, daysSinceBuy: r.cooldown_days_since_last_buy,
    sma200: r.sma200 ?? null, sma50: r.sma50 ?? null, smaAsOf: r.sma_asof || null,
  });
  const positions = [
    ...(raw.exits || []).map(r => mk(r, 'EXIT')),
    ...(raw.addons || []).map(r => mk(r, 'ADD-ON')),
    ...(raw.holds || []).map(r => mk(r, 'HOLD')),
  ];
  const entry = (raw.entries || []).map(e => ({
    symbol: e.symbol, sector: e.sector || null, date: e.date, cmp: e.close, high52: e.high_52w,
    supertrend: e.supertrend_color,
    // Flip is always filled: engine label, else rebuild from the raw flip fields
    flip: e.flip_label || (e.flipped_today ? 'Flipped to GREEN (0)'
          : e.recent_bullish_flip_days_ago == null ? 'GREEN' : `Flipped to GREEN (${e.recent_bullish_flip_days_ago})`),
    flipDate: e.flip_date || null,
    pctFromHigh: e.pct_from_high,
    // Older files carried recent_52w_high_*; the current screener only emits today's breakouts
    hitDays: e.recent_52w_high_days_ago != null ? e.recent_52w_high_days_ago : ((marketDate && e.date !== marketDate) ? 99 : 0),
    hitDate: e.recent_52w_high_date || e.date,
    qtyToBuy: e.qty_to_buy,
    hot52wh: !!e.hot_52wh, hotTurn: !!e.hot_turn,
    sector52whCount: e.sector_52wh_count || 0, sectorTurnCount: e.sector_turn_count || 0,
  }));
  const sz = raw.sizing || {};
  const rules = raw.rules || {};
  return {
    meta: { broker: ws.id, strategy: ws.strategy, universe: raw.universe || null, source: ws.source, marketDate, computedAt: raw.generated_at,
            fetchedAt: raw.holdings_fetched_at || null, sourceAt: (raw.source_generated_at && (raw.source_generated_at.supertrend || raw.source_generated_at.market_screens)) || null, positionCount: raw.nd252_position_count ?? positions.length },
    equity: raw.equity_curve || [],
    capital: { initial: (raw.capital_base && raw.capital_base.initial_capital) || null, tierSize: sz.effective_tier_rs, baseTier: sz.base_tier_rs, doubled: !!sz.doubled, posEver: sz.total_positions_ever_opened, tierNote: sz.tier_note || null,
               invested: positions.reduce((s, p) => s + (p.qty || 0) * (p.avgCost || 0), 0),
               realised: sz.realized_pl_rs, unrealised: sz.unrealized_pl_rs, combined: sz.combined_pl_rs },
    positions,
    // Closed trades are derived by the engine from the real dated fills (ND Global Transaction Report import)
    closed: (raw.closed_trades || []).map(c => ({
      symbol: c.symbol, entryDate: c.entry_date, exitDate: c.exit_date, qty: c.qty, entry: c.entry_price, exit: c.exit_price,
      plRs: c.pl_rs, plPct: c.pl_pct, holdDays: c.hold_days, adds: c.num_adds,
    })),
    signals: { entry },
    rules: {
      addTriggerPct: rules.add_trigger_pct ?? cfg.addTriggerPct, addCooldownDays: rules.add_cooldown_days ?? cfg.addCooldownDays,
      addFraction: rules.add_fraction ?? cfg.addFraction, staleDays: cfg.staleDays, addOn: rules.add_on_enabled !== false,
    },
    hotSectors: raw.hot_sectors || null,
  };
}

