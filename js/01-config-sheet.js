
// ── CONFIG ───────────────────────────────────────────
const CONFIG_KEY = 'tj_config_v4'; // v4: flagCol back to B (col A is not YES/NO)
const DEFAULT_CONFIG = {
  url: '<sheet-script-url>',
  key: '',  // Sheet access key (2026-12-26): must equal SHEET_KEY in the sheet script's Script Properties; kept only in this browser, never exported
  sheet: 'TRADES', headerRows: '1',
  // Column mapping — matches actual TRADES sheet layout (confirmed from sheet screenshot)
  flagCol: 'B',        // col B: Open Position flag (YES=open, NO=closed)
  stockCol: 'E',       // col E: Stock name (NSE:TICKER)
  openDateCol: 'C',    // col C: Open Date
  closeDateCol: 'D',   // col D: Close Date
  ema200Col: 'F',      // col F: Above 200 SMA (TRUE/FALSE)
  ema50Col: 'G',       // col G: Above 50 SMA (TRUE/FALSE)
  cmpCol: 'J',         // col J: CMP (Current Market Price)
  sevenDayLowCol: 'K', // col K: 21-Day High (aliased as twentyOneDayHigh in sstProcess)
  stopLossCol: 'L',    // col L: GTT Placed price (aliased as gttPlaced)
  initRiskRsCol: 'M',  // col M: Initial Risk per Trade ₹
  initRiskPctCol: 'N', // col N: Risk % of portfolio
  qtyCol: 'Q',         // col Q: Purchased qty
  entryPriceCol: 'R',  // col R: Entry price
  setupTypeCol: 'S',   // col S: Total Invested ₹ (parsed as number in sstProcess)
  plPctCol: 'X',       // col X: 6% Target CMP price (aliased as sixPctTargetCmp)
  notionalPlCol: 'W',  // col W: Notional P&L ₹
  finalExitPriceCol: 'AC', // col AC: Final Exit Price
  finalPlCol: 'AD',    // col AD: Final P&L ₹
  finalPlPctCol: 'AE', // col AE: Final P&L %
  ageCol: 'AF',        // col AF: Age (days)
  portfolioCell: 'AH3',   // AH3: Compounded portfolio value
  initialCapCell: 'AH2',  // AH2: Initial portfolio size
  // SST strategy params
  targetPct: 7,        // trail target %
  lockInPct: 6,        // trailing SL lock-in %
  maxPositions: 200,   // max open positions
  baseLotSize: 20000,  // base ₹ per lot
  lotSizeStep: 1000,   // +₹1000 every 100 closed trades
  portfolioCapPct: 0.8,// cap: 0.8% of portfolio
};

const MKT_DIR_KEY = 'tj_mkt_direction';
function setMktDirection(state) {
  localStorage.setItem(MKT_DIR_KEY, state);
  renderMktDirection();
}
function renderMktDirection() {
  const state = localStorage.getItem(MKT_DIR_KEY) || '';
  const advice = { uptrend: 'Full position sizing · look for breakouts and pullback entries · trail stops', pressure: 'Reduce size 50% · no new breakout entries · tighten stops on open positions', correction: 'No new entries · protect open profits · raise stops to breakeven on all positions' };
  const colors = { uptrend: 'var(--green)', pressure: 'var(--amber)', correction: 'var(--red)' };
  const bgs    = { uptrend: 'rgba(34,197,94,0.12)', pressure: 'rgba(245,158,11,0.12)', correction: 'rgba(239,68,68,0.12)' };
  ['uptrend','pressure','correction'].forEach(s => {
    const btn = document.getElementById('mkt-btn-' + s);
    if (!btn) return;
    const active = state === s;
    btn.style.background = active ? bgs[s] : 'var(--surface)';
    btn.style.borderColor = active ? colors[s] : 'var(--border)';
    btn.style.color = active ? colors[s] : 'var(--text-secondary)';
  });
  const adv = document.getElementById('mkt-direction-advice');
  if (adv) adv.textContent = advice[state] || 'Set market direction each morning before trading';
  const bar = document.getElementById('mkt-direction-bar');
  if (bar && state) {
    bar.style.borderColor = colors[state] + '60';
    bar.style.background = bgs[state];
  }
}

function loadConfig() {
  try {
    const saved = JSON.parse(localStorage.getItem(CONFIG_KEY) || '{}');
    // Migration: fix wrong column letters written by previous broken config
    const wrongCols = {
      flagCol:'B', openDateCol:'C', closeDateCol:'D',
      cmpCol:'H', sevenDayLowCol:'I', stopLossCol:'J', initRiskRsCol:'K', initRiskPctCol:'L',
      notionalPlCol:'V', notionalPlCol2:'Y', finalPlCol:'AE',
      finalPlPctCol:'AF', ageCol:'AG', portfolioCell:'AK26', initialCapCell:'AK20'
    };
    let migrated = false;
    for (const [k, wrongVal] of Object.entries(wrongCols)) {
      const realKey = k.replace('2','');
      if (saved[realKey] === wrongVal) { delete saved[realKey]; migrated = true; }
    }
    if (migrated) localStorage.setItem(CONFIG_KEY, JSON.stringify(saved));
    return { ...DEFAULT_CONFIG, ...saved };
  }
  catch(e) { return { ...DEFAULT_CONFIG }; }
}
function saveConfig(cfg) { localStorage.setItem(CONFIG_KEY, JSON.stringify(cfg)); }

// ── SETUP TYPE PARSER ────────────────────────────────
// Col S format: simple label — "Breakout" or "Pullback"
function parseSetupType(code) {
  if (!code || code.trim() === '') return { label: 'Unlabelled', pattern: '' };
  const label = code.trim();
  return { label, pattern: label };
}

// ── DATE PARSING ─────────────────────────────────────
// sheet script returns dates as "21-Apr-2026" (dd-MMM-yyyy).
// new Date("21-Apr-2026") → Invalid Date in V8. Convert to "Apr 21, 2026".
function parseDate(s) {
  if (!s) return new Date(0);
  const m = s.match(/^(\d{1,2})-([A-Za-z]{3})-(\d{4})$/);
  if (m) return new Date(`${m[2]} ${parseInt(m[1])}, ${m[3]}`);
  return new Date(s);
}

// ══════════════════════════════════════════════════════
// EQUITY TRADING JOURNAL — separate from the SST TRADES sheet above.
// Fed by AZ's raw Tradebook export (fill-by-fill), stored in its own
// legacy sheet ("Equity Trade Analysis DB" / FILLS tab), FIFO-matched into
// open/closed positions client-side, overlaid with Supertrend(10,3) from
// backtester's daily pipeline for exit/add-on/hold signals.
// ══════════════════════════════════════════════════════














































// ── FETCH ────────────────────────────────────────────
const TJ_CACHE_KEY = 'tj_data_cache';

function saveDataCache(data) {
  try { localStorage.setItem(TJ_CACHE_KEY, JSON.stringify({ ts: Date.now(), data })); } catch(e) {}
}
function loadDataCache() {
  try {
    const raw = localStorage.getItem(TJ_CACHE_KEY);
    if (!raw) return null;
    const { ts, data } = JSON.parse(raw);
    return { ts, data };
  } catch(e) { return null; }
}

async function fetchData() {
  const cfg = loadConfig();
  if (!cfg.url) { showToast('No sheet script URL configured. Go to Config tab.', 'amber'); return null; }
  const params = new URLSearchParams({
    key: cfg.key || '', sheet: cfg.sheet, headerRows: cfg.headerRows,
    flagCol: cfg.flagCol, stockCol: cfg.stockCol,
    openDateCol: cfg.openDateCol, closeDateCol: cfg.closeDateCol,
    ema200Col: cfg.ema200Col, ema50Col: cfg.ema50Col,
    cmpCol: cfg.cmpCol,
    sevenDayLowCol: cfg.sevenDayLowCol, stopLossCol: cfg.stopLossCol,
    initRiskRsCol: cfg.initRiskRsCol, initRiskPctCol: cfg.initRiskPctCol,
    qtyCol: cfg.qtyCol, entryPriceCol: cfg.entryPriceCol,
    setupTypeCol: cfg.setupTypeCol, plPctCol: cfg.plPctCol,
    notionalPlCol: cfg.notionalPlCol,
    finalExitPriceCol: cfg.finalExitPriceCol,
    finalPlCol: cfg.finalPlCol, finalPlPctCol: cfg.finalPlPctCol,
    ageCol: cfg.ageCol,
    portfolioCell: cfg.portfolioCell, initialCapCell: cfg.initialCapCell,
  });

  // Retry up to 3 times with exponential backoff
  const MAX_RETRIES = 3;
  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      params.set('_t', Date.now());
      const res = await fetch(cfg.url + '?' + params.toString(), { redirect: 'follow', cache: 'no-store' });
      const data = await res.json();
      if (!data.success) { if (data.error === 'Unauthorized') { const ue = new Error('Unauthorized'); ue.auth = true; throw ue; } throw new Error(data.error || 'Unknown error'); }
      saveDataCache(data); // cache on success
      return data;
    } catch(e) {
      if (e.auth) { showToast('Sheet access key missing or wrong: set it in Config > Sheet access key', 'red'); return null; }   // no retries on a rejected key
      if (attempt < MAX_RETRIES) {
        const delay = Math.pow(2, attempt) * 1000; // 2s, 4s
        showToast(`Fetch attempt ${attempt} failed — retrying in ${delay/1000}s…`, 'amber');
        await new Promise(r => setTimeout(r, delay));
      } else {
        // All retries exhausted — try cached data
        const cached = loadDataCache();
        if (cached) {
          const minsAgo = Math.round((Date.now() - cached.ts) / 60000);
          showToast(`Network error — showing cached data from ${minsAgo} min ago`, 'amber');
          return cached.data;
        }
        showToast('Could not load data. Check your internet connection and try again.', 'red');
        return null;
      }
    }
  }
}

async function refreshData() {
  const btn = document.querySelector('[title="Refresh"]');
  if (btn) { btn.textContent = '⟳'; btn.disabled = true; }
  document.body.classList.add('loading');
  let data;
  try {
    data = await fetchData();
  } catch(e) {
    showToast('Refresh failed: ' + e.message, 'red');
    if (btn) { btn.textContent = '↻'; btn.disabled = false; }
    document.body.classList.remove('loading');
    return;
  }
  document.body.classList.remove('loading');
  if (!data) {
    if (btn) { btn.textContent = '↻'; btn.disabled = false; }
    // Show error state on dashboard
    const strip = document.getElementById('dash-alert-strip');
    if (strip) {
      strip.style.display = '';
      strip.innerHTML = `<div style="background:var(--red-soft);border:1px solid var(--red);border-radius:8px;padding:12px 16px;display:flex;align-items:center;gap:10px">
        <span style="font-size:18px">⚠️</span>
        <div>
          <div style="font-weight:700;color:var(--red);font-size:13px">Could not load data from legacy sheet</div>
          <div style="font-size:12px;color:var(--text-muted);margin-top:2px">Check your internet connection or sheet script URL in Config. <span style="cursor:pointer;text-decoration:underline" onclick="refreshData()">Tap to retry ↻</span></div>
        </div>
      </div>`;
    }
    return;
  }
  // ── SST post-processing: semantic aliases + computed fields ──────────────
  function sstProcess(t) {
    // Strip "NSE:" / "BSE:" prefix from stock name
    t.stock = (t.stock || '').replace(/^(NSE|BSE):/i, '').trim();
    // Semantic aliases (sheet script returns old field names, we alias to new meaning)
    t.twentyOneDayHigh = t.sevenDayLow || 0;  // col I → 21-Day High
    t.gttPlaced        = t.stopLoss    || 0;  // col J → GTT placed price
    t.positionSize     = t.initRiskRs  || 0;  // col M → position size ₹
    t.totalInvested    = parseFloat(t.setupType) || 0; // col S → total invested ₹
    t.sixPctTargetCmp  = t.plPct || 0;        // col X → 6% target CMP price
    // Normalise EMA status (sheet script may return TRUE/FALSE string or boolean)
    const toBool = v => v === true || ['true','yes','above'].includes(String(v||'').trim().toLowerCase());
    t.ema200 = toBool(t.ema200);
    t.ema50  = toBool(t.ema50);
    // Compute actual P&L% from CMP and entry price
    t.plPct = (t.cmp && t.entryPrice) ? (t.cmp - t.entryPrice) / t.entryPrice * 100 : 0;
    // Compute unrealised P&L ₹ if col Y is empty
    // Prefer totalInvested (col S); fall back to qty × entryPrice
    if (!t.notionalPl && t.plPct) {
      const basis = t.totalInvested || (t.qty && t.entryPrice ? t.qty * t.entryPrice : 0);
      if (basis) t.notionalPl = (t.plPct / 100) * basis;
    }
    return t;
  }
  if (data && data.open)    data.open    = data.open.map(sstProcess);
  if (data && data.closed)  data.closed  = data.closed.map(sstProcess);
  // Tracker rows: flag=NO, stock name present, both openDate AND closeDate blank
  // sheet script must return these in data.tracker (array of {stock} objects)
  // Fall back to scanning data.closed for rows with no dates (in case AS returns them)
  if (data && !data.tracker) {
    data.tracker = (data.closed || []).filter(t => !t.openDate && !t.closeDate && t.stock);
  }
  window._trackerStocks = new Set(
    (data.tracker || []).map(t => (t.stock || '').replace(/^(NSE|BSE):/i, '').toUpperCase().trim()).filter(Boolean)
  );
  // ─────────────────────────────────────────────────────────────────────────
  window._data = data;
  const cfg = loadConfig();
  // Silently fetch F&O data for NIFTYBEES/MIDCAPBEES market regime signals (no spinner, no toast on failure)
  if (cfg.url && !window._breadthData) {
    fetchFnoData().then(d => {
      if (d && d.watchlist) {
        window._breadthData = d.watchlist;
        // Re-render Today breadth panel now that market regime data is available
        if (window._data) renderTodayActions(window._data.open, loadConfig());
      }
    }).catch(() => {});
  }
  renderDashboard(data, cfg);
  renderTodayActions(data.open, cfg);
  renderPositionsReal(data.open, cfg);
  renderPerfStats(data.closed, data.open, data.portfolioValue, data.initialCapital);
  // Reset period filter to All Time on refresh — data is full set
  document.querySelectorAll('.period-btn').forEach(b => b.classList.remove('active'));
  const _allBtn = document.querySelector('.period-btn[onclick*="\'all\'"]');
  if (_allBtn) _allBtn.classList.add('active');
  const _perfLabel = document.getElementById('perf-period-label');
  if (_perfLabel) _perfLabel.textContent = `Showing: All Time · ${data.closed.length} closed trades`;
  renderClosedTradesReal(data.closed);
  renderCalendarReal(data.closed);
  renderStreakReal(data.closed, data.open);
  if (window._perfChartsInit) { perfCharts.forEach(c => c.destroy()); perfCharts = []; initPerfCharts(data.closed, data.initialCapital, data.open); }
  if (window._analysisChartsInit) { analysisCharts.forEach(c => c.destroy()); analysisCharts = []; initAnalysisCharts(data.open, data.closed); }
  const now = new Date();
  const ts = now.toLocaleTimeString('en-IN', { hour:'2-digit', minute:'2-digit' });
  const ri = document.querySelector('.refresh-info');
  if (ri) ri.textContent = 'Updated at ' + ts;
  const sri = document.getElementById('signal-run-info');
  if (sri && data.signalRunAt) {
    try {
      const sd = new Date(data.signalRunAt.replace(' ', 'T'));
      if (isNaN(sd.getTime())) throw new Error('unparseable signalRunAt');
      const nth = n => n + (['st','nd','rd'][((n%100-20)%10-1)]||'th');
      const sDay = nth(sd.getDate());
      const sMon = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][sd.getMonth()];
      const sH = sd.getHours() % 12 || 12;
      const sM = String(sd.getMinutes()).padStart(2,'0');
      const sAmPm = sd.getHours() >= 12 ? 'pm' : 'am';
      sri.textContent = `Signals: ${sDay} ${sMon}, ${sH}:${sM} ${sAmPm}`;
    } catch { sri.textContent = 'Signals: ' + data.signalRunAt; }
  } else if (sri) {
    sri.textContent = '';
  }
  localStorage.setItem('tj_last_refresh', Date.now());
  if (btn) { btn.textContent = '↻'; btn.disabled = false; }
  showToast('Data refreshed ✓', 'green');
}

// ── DASHBOARD ────────────────────────────────────────
function renderDashboard(data, cfg) {
  const { portfolioValue, initialCapital, open, closed } = data;
  const totalFinalPl = closed.reduce((s, t) => s + t.finalPl, 0);
  const totalUnrealisedPl = open.reduce((s, t) => s + (t.notionalPl || 0), 0);
  // AH3 already includes unrealised MTM — use it as the single source of truth for portfolio value
  const totalCombinedPl = portfolioValue - initialCapital;
  const totalReturn = initialCapital > 0 ? (totalCombinedPl / initialCapital * 100) : 0;
  const totalInitRisk = open.reduce((s, t) => s + (t.positionSize || 0), 0);
  // SST heat: capital deployed as % of portfolio
  const totalDeployed = open.reduce((s, t) => s + (t.totalInvested || t.positionSize || 0), 0);
  const totalHeat = initialCapital > 0 ? totalDeployed / initialCapital * 100 : 0;
  const protectedCount = open.filter(t => (t.plPct || 0) >= (cfg.lockInPct || 6)).length;
  const fmt = v => '₹' + Math.abs(v).toLocaleString('en-IN', { maximumFractionDigits: 0 });
  const fmtSigned = v => (v >= 0 ? '+' : '-') + fmt(v);

  const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };

  // ── FY Summary Card ──
  (function() {
    try {
      const today = new Date();
      const MNAMES = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
      const fmtPl = v => (v >= 0 ? '+' : '') + '₹' + Math.abs(Math.round(v)).toLocaleString('en-IN');
      const fmtK  = v => {
        const a = Math.abs(v);
        const s = v < 0 ? '-' : '+';
        if (a >= 10000000) return s + '₹' + (a/10000000).toFixed(2) + 'Cr';
        if (a >= 100000)   return s + '₹' + (a/100000).toFixed(2) + 'L';
        if (a >= 1000)     return s + '₹' + (a/1000).toFixed(1) + 'k';
        return s + '₹' + Math.round(a);
      };

      // Indian FY: Apr–Mar
      const fyStartMonth = 3; // April = month index 3
      const curMonth = today.getMonth(); // 0-based
      const curYear  = today.getFullYear();
      // FY year: if current month < April, FY started last year
      const fyYear = curMonth >= fyStartMonth ? curYear : curYear - 1;
      const fyStart = new Date(fyYear, fyStartMonth, 1); // April 1
      const fyEnd   = new Date(fyYear + 1, fyStartMonth, 0); // March 31 next year

      // All 12 months of this FY
      const fyMonths = [];
      for (let i = 0; i < 12; i++) {
        const mo = (fyStartMonth + i) % 12;
        const yr = fyYear + (fyStartMonth + i >= 12 ? 1 : 0);
        fyMonths.push({ mo, yr, key: yr + '-' + String(mo + 1).padStart(2, '0'), label: MNAMES[mo] + ' ' + yr });
      }

      // Build month → P&L map from closed trades
      const monthMap = {};
      const monthCount = {}; // wins/losses per month
      closed.forEach(t => {
        if (!t.closeDate) return;
        const d = parseDate(t.closeDate);
        if (isNaN(d)) return;
        const key = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
        monthMap[key] = (monthMap[key] || 0) + (t.finalPl || 0);
        if (!monthCount[key]) monthCount[key] = { w: 0, l: 0 };
        if ((t.finalPl || 0) > 0) monthCount[key].w++; else monthCount[key].l++;
      });

      // FY stats
      const fyTrades = closed.filter(t => {
        if (!t.closeDate) return false;
        const d = parseDate(t.closeDate);
        return !isNaN(d) && d >= fyStart && d <= fyEnd;
      });
      const fyPl    = fyTrades.reduce((s, t) => s + (t.finalPl || 0), 0);
      const fyWins  = fyTrades.filter(t => (t.finalPl || 0) > 0).length;
      const fyLoss  = fyTrades.filter(t => (t.finalPl || 0) < 0).length;
      const fyWR    = fyTrades.length > 0 ? fyWins / fyTrades.length * 100 : 0;
      const fyRet   = initialCapital > 0 ? fyPl / initialCapital * 100 : 0;

      // Current quarter
      const qtrDef = [
        { name: 'Q1', months: [3,4,5] }, // Apr-Jun
        { name: 'Q2', months: [6,7,8] }, // Jul-Sep
        { name: 'Q3', months: [9,10,11] }, // Oct-Dec
        { name: 'Q4', months: [0,1,2] }, // Jan-Mar
      ];
      const qtr = qtrDef.find(q => q.months.includes(curMonth)) || qtrDef[0];
      // Q1 of FY: Apr-Jun of fyYear; Q4: Jan-Mar of fyYear+1
      const qtrIsNextYear = qtr.name === 'Q4';
      const qtrYr = qtrIsNextYear ? fyYear + 1 : fyYear;
      const qtrTrades = closed.filter(t => {
        if (!t.closeDate) return false;
        const d = parseDate(t.closeDate);
        if (isNaN(d)) return false;
        return qtr.months.includes(d.getMonth()) && d.getFullYear() === qtrYr;
      });
      const qtrPl    = qtrTrades.reduce((s, t) => s + (t.finalPl || 0), 0);
      const qtrWins  = qtrTrades.filter(t => (t.finalPl || 0) > 0).length;
      const qtrLoss  = qtrTrades.filter(t => (t.finalPl || 0) < 0).length;
      const qtrStart = new Date(qtrYr, qtr.months[0], 1);
      const qtrDays  = Math.round((today - qtrStart) / 86400000);

      // Current month
      const curMonKey = curYear + '-' + String(curMonth + 1).padStart(2, '0');
      const curMonPl  = monthMap[curMonKey] || 0;
      const curMonC   = monthCount[curMonKey] || { w: 0, l: 0 };
      const curMonDays = today.getDate();

      // Populate: month chips
      const chipsEl = document.getElementById('dash-fy-months');
      if (chipsEl) {
        chipsEl.innerHTML = fyMonths.filter(m => new Date(m.yr, m.mo, 1) <= today).reverse().map(m => {
          const pl = monthMap[m.key];
          const isActive = m.mo === curMonth && m.yr === curYear;
          const hasTrades = pl !== undefined;
          const isPos = hasTrades && pl >= 0;
          const bg = hasTrades ? (isPos ? 'var(--green-soft)' : 'var(--red-soft)') : 'var(--surface2)';
          const textColor = hasTrades ? (isPos ? 'var(--green)' : 'var(--red)') : 'var(--text-muted)';
          const border = isActive ? `2px solid ${isPos ? 'var(--green)' : 'var(--red)'}` : '1px solid var(--border)';
          return `<div style="flex-shrink:0;min-width:90px;padding:8px 10px;border-radius:8px;background:${bg};border:${border};cursor:default">
            <div style="font-size:10px;font-weight:700;color:${textColor};margin-bottom:3px">${m.label}</div>
            <div style="font-size:12px;font-weight:800;color:${textColor};white-space:nowrap">${hasTrades ? fmtK(pl) : '—'}</div>
          </div>`;
        }).join('');
      }

      // Capital
      const icFmt = v => { const a = Math.abs(v); if (a >= 10000000) return '₹' + (a/10000000).toFixed(2) + 'Cr'; if (a >= 100000) return '₹' + (a/100000).toFixed(2) + 'L'; return '₹' + Math.round(a).toLocaleString('en-IN'); };
      set('dash-fy-capital', icFmt(initialCapital));
      set('dash-fy-capital-sub', 'Current: ' + icFmt(portfolioValue));

      // FY P&L
      const fyPlEl = document.getElementById('dash-fy-pl');
      if (fyPlEl) { fyPlEl.textContent = fyTrades.length > 0 ? fmtPl(fyPl) : '—'; fyPlEl.style.color = fyPl >= 0 ? 'var(--green)' : 'var(--red)'; }
      const fyLabelEl = document.getElementById('dash-fy-label');
      if (fyLabelEl) fyLabelEl.textContent = `FY ${fyYear}-${String(fyYear+1).slice(2)} P&L`;
      set('dash-fy-pl-sub', fyTrades.length > 0 ? `${fyTrades.length} trades · ${fyWins}W / ${fyLoss}L` : 'No closed trades this FY');

      // Current month
      const curMonEl = document.getElementById('dash-curmon-pl');
      if (curMonEl) { curMonEl.textContent = curMonC.w + curMonC.l > 0 ? fmtPl(curMonPl) : '—'; curMonEl.style.color = curMonPl >= 0 ? 'var(--green)' : 'var(--red)'; }
      const curMonLabelEl = document.getElementById('dash-curmon-label');
      if (curMonLabelEl) curMonLabelEl.textContent = MNAMES[curMonth] + ' ' + curYear + ' P&L';
      set('dash-curmon-sub', curMonC.w + curMonC.l > 0 ? `${curMonDays} days · ${curMonC.w}W / ${curMonC.l}L` : 'No trades this month');

      // FY Return
      const fyRetEl = document.getElementById('dash-fy-return');
      if (fyRetEl) { fyRetEl.textContent = fyTrades.length > 0 ? (fyRet >= 0 ? '+' : '') + fyRet.toFixed(2) + '%' : '—'; fyRetEl.style.color = fyRet >= 0 ? 'var(--green)' : 'var(--red)'; }

      // Win Rate
      const fyWREl = document.getElementById('dash-fy-wr');
      if (fyWREl) { fyWREl.textContent = fyTrades.length > 0 ? fyWR.toFixed(1) + '%' : '—'; fyWREl.style.color = fyWR >= 70 ? 'var(--green)' : fyWR >= 50 ? 'var(--amber)' : 'var(--red)'; }
      set('dash-fy-wr-sub', fyTrades.length > 0 ? `Trading days · ${fyWins}W / ${fyLoss}L` : '—');

      // Current quarter
      const qtrPlEl = document.getElementById('dash-qtr-pl');
      if (qtrPlEl) { qtrPlEl.textContent = qtrTrades.length > 0 ? fmtPl(qtrPl) : '—'; qtrPlEl.style.color = qtrPl >= 0 ? 'var(--green)' : 'var(--red)'; }
      const qtrLabelEl = document.getElementById('dash-qtr-label');
      if (qtrLabelEl) qtrLabelEl.textContent = qtr.name + ' P&L';
      const qtrStartLabel = MNAMES[qtr.months[0]] + ' ' + String(qtrYr).slice(2);
      const qtrEndLabel   = MNAMES[qtr.months[2]];
      set('dash-qtr-sub', qtrTrades.length > 0 ? `${qtrStartLabel} – ${qtrEndLabel} · ${qtrDays}d · ${qtrWins}W/${qtrLoss}L` : 'No trades this quarter');

      // Q1–Q4 breakdown row
      const qtrRowEl = document.getElementById('dash-qtr-row');
      if (qtrRowEl) {
        qtrRowEl.innerHTML = qtrDef.map(q => {
          const qYr = q.name === 'Q4' ? fyYear + 1 : fyYear;
          const qt = closed.filter(t => {
            if (!t.closeDate) return false;
            const d = parseDate(t.closeDate);
            return !isNaN(d) && q.months.includes(d.getMonth()) && d.getFullYear() === qYr;
          });
          const qPl = qt.reduce((s,t) => s+(t.finalPl||0), 0);
          const qW  = qt.filter(t => (t.finalPl||0) > 0).length;
          const qL  = qt.filter(t => (t.finalPl||0) < 0).length;
          const isCur = q.name === qtr.name;
          const clr = qPl > 0 ? 'var(--green)' : qPl < 0 ? 'var(--red)' : 'var(--text-muted)';
          const bg  = isCur ? 'rgba(99,102,241,0.08)' : '';
          const border = isCur ? 'border-top:2px solid var(--accent)' : 'border-top:2px solid transparent';
          return `<div style="padding:10px 14px;${border};background:${bg};border-right:1px solid var(--border)">
            <div style="font-size:9px;font-weight:800;text-transform:uppercase;letter-spacing:.07em;color:${isCur?'var(--accent)':'var(--text-muted)'}">${q.name}${isCur?' ←':''}</div>
            <div style="font-size:15px;font-weight:800;color:${qt.length?clr:'var(--text-muted)'};margin-top:3px">${qt.length ? fmtK(qPl) : '—'}</div>
            <div style="font-size:10px;color:var(--text-muted);margin-top:2px">${qt.length ? `${qW}W / ${qL}L` : 'No trades'}</div>
          </div>`;
        }).join('');
      }
    } catch(e) { console.error('FY summary error:', e); }
  })();

  // ── Last Refreshed timestamp + stale warning ─────────────────────────────
  try {
    const tsEl = document.getElementById('dash-refresh-ts');
    const staleEl = document.getElementById('dash-stale-warn');
    const lastMs = parseInt(localStorage.getItem('tj_last_refresh') || '0');
    const now = Date.now();
    const minsAgo = lastMs ? Math.floor((now - lastMs) / 60000) : null;
    if (tsEl) {
      const t = new Date(lastMs || now);
      const hh = t.getHours() % 12 || 12, mm = String(t.getMinutes()).padStart(2,'0'), ap = t.getHours()>=12?'pm':'am';
      tsEl.textContent = lastMs ? `Last refreshed: ${hh}:${mm} ${ap}${minsAgo > 0 ? ' · ' + minsAgo + ' min ago' : ''}` : 'Not yet refreshed this session';
    }
    if (staleEl) staleEl.style.display = (minsAgo !== null && minsAgo > 30) ? '' : 'none';
  } catch(e) {}

  // ── Next Position Size Tier progress bar ─────────────────────────────────
  try {
    const n = closed.length;
    const sizeForCount = c => Math.min(20000 + Math.floor(c/100)*5000, 100000);
    const cur = sizeForCount(n);
    const next = sizeForCount(n + 100);
    const tradesInTier = n % 100;
    const pct = tradesInTier; // out of 100
    const atCap = cur >= 100000;
    const tierBar = document.getElementById('dash-tier-bar');
    const tierLabel = document.getElementById('dash-tier-label');
    const tierNextLabel = document.getElementById('dash-tier-next-label');
    const fmtSz = v => v >= 100000 ? '₹1L' : '₹' + (v/1000).toFixed(0) + 'k';
    if (tierLabel) tierLabel.textContent = `Size: ${fmtSz(cur)} / trade${atCap ? ' · At cap' : ''}`;
    if (tierNextLabel) tierNextLabel.textContent = atCap ? '🎯 Max tier reached' : `${100-tradesInTier} trades → ${fmtSz(next)}`;
    if (tierBar) tierBar.style.width = atCap ? '100%' : pct + '%';
  } catch(e) {}

  // ── Long-held losers alert (>90 days in loss) ────────────────────────────
  try {
    const longLoss = open.filter(t => parseInt(t.age||0) > 90 && (t.plPct||0) < 0)
      .sort((a,b) => parseInt(a.age||0) - parseInt(b.age||0));
    const card = document.getElementById('dash-long-loss-card');
    const list = document.getElementById('dash-long-loss-list');
    const summary = document.getElementById('dash-long-loss-summary');
    if (card) card.style.display = longLoss.length > 0 ? '' : 'none';
    if (summary) summary.textContent = longLoss.length > 0 ? `${longLoss.length} position${longLoss.length > 1 ? 's' : ''} > 90 days in loss` : '';
    if (list && longLoss.length > 0) {
      list.innerHTML = longLoss.map(t =>
        `<div style="padding:5px 10px;border-radius:6px;background:var(--surface2);border:1px solid var(--border);font-size:12px">
          <span style="font-weight:700">${t.stock}</span>
          <span style="color:var(--red);margin-left:6px">${(t.plPct||0).toFixed(1)}%</span>
          <span style="color:var(--text-muted);margin-left:6px">${t.age}d</span>
        </div>`
      ).join('');
    }
  } catch(e) {}

  // Below 200 SMA alert — hold only, no GTT
  try {
    const below200 = open.filter(t => t.ema200 === false || String(t.ema200||'').trim().toLowerCase() === 'false' || String(t.ema200||'').trim().toLowerCase() === 'no')
      .sort((a,b) => (a.plPct||0) - (b.plPct||0)); // worst first
    const b200card = document.getElementById('dash-below200-card');
    const b200list = document.getElementById('dash-below200-count');
    const b200items = document.getElementById('dash-below200-list');
    if (b200card) b200card.style.display = below200.length > 0 ? '' : 'none';
    if (b200list) b200list.textContent = below200.length > 0 ? below200.length + ' position' + (below200.length > 1 ? 's' : '') : '';
    if (b200items && below200.length > 0) {
      b200items.innerHTML = below200.map(t =>
        `<div style="padding:5px 10px;border-radius:6px;background:var(--surface2);border:1px solid var(--amber)40;font-size:12px">
          <span style="font-weight:700">${t.stock}</span>
          <span style="color:var(--red);margin-left:6px">${(t.plPct||0).toFixed(1)}%</span>
          <span style="color:var(--text-muted);margin-left:6px">${t.age ? t.age+'d' : ''}</span>
        </div>`
      ).join('');
    }
  } catch(e) {}

  // Max positions breach alert
  try {
    const maxPosCard = document.getElementById('dash-maxpos-alert');
    const maxPosCount = document.getElementById('dash-maxpos-count');
    if (maxPosCard) maxPosCard.style.display = open.length >= 200 ? '' : 'none';
    if (maxPosCount) maxPosCount.textContent = open.length;
  } catch(e) {}

  // Card 1: Portfolio Value — AH3 is the single source of truth (includes unrealised MTM)
  set('dash-pv', fmt(portfolioValue));
  set('dash-pv-sub', 'Combined · ' + fmt(initialCapital) + ' base');
  const pvBadge = document.getElementById('dash-pv-badge');
  if (pvBadge) {
    // Check if combined equity is at all-time high
    const _sortedCl = [...closed].filter(t => t.closeDate).sort((a,b) => parseDate(a.closeDate)-parseDate(b.closeDate));
    let _cumPl = 0, _peakPl = 0;
    _sortedCl.forEach(t => { _cumPl += (t.finalPl||0); if (_cumPl > _peakPl) _peakPl = _cumPl; });
    const _openMTM = open.reduce((s,t) => s + (t.notionalPl||0), 0);
    const _combinedNow = _cumPl + _openMTM;
    const _atNewHigh = _combinedNow >= _peakPl && closed.length > 5;
    pvBadge.className = 'stat-badge ' + (_atNewHigh ? 'badge-green' : totalCombinedPl >= 0 ? 'badge-green' : 'badge-red');
    pvBadge.textContent = _atNewHigh
      ? '★ New Equity High · ' + fmt(portfolioValue)
      : (totalCombinedPl >= 0 ? '▲ +' : '▼ ') + fmt(Math.abs(totalCombinedPl)) + ' combined';
  }

  // 12-Month Projection — SST 3-component model
  // Component 1: Existing open winners closing out
  // Component 2: Existing open losers resolving (WR-weighted)
  // Component 3: New trades entered over next 12 months with tier step-ups
  (function() {
    const projEl = document.getElementById('dash-projection');
    if (!projEl) return;
    try {
      const sortedCl = [...closed].filter(t => t.closeDate)
        .sort((a,b) => parseDate(a.closeDate) - parseDate(b.closeDate));
      if (sortedCl.length < 5) { projEl.style.display = 'none'; return; }

      // SST position sizing tier: ₹20k base, +₹5k per 100 closed trades, cap ₹1L
      const sizeForCount = n => Math.min(20000 + Math.floor(n / 100) * 5000, 100000);
      const currentSize  = sizeForCount(sortedCl.length);

      // ── Edge metrics from all closed trades ──
      const posSize   = t => (t.entryPrice > 0 && t.qty > 0 ? t.entryPrice * t.qty : currentSize);
      const allWins   = sortedCl.filter(t => (t.finalPl || 0) > 0);
      const allLosses = sortedCl.filter(t => (t.finalPl || 0) <= 0);
      const recent30  = sortedCl.slice(-30);
      const wins30    = recent30.filter(t => (t.finalPl || 0) > 0);
      const wrAllTime = allWins.length / sortedCl.length;
      const wrLast30  = recent30.length > 0 ? wins30.length / recent30.length : wrAllTime;
      // Use all-time WR as primary — last 30 can be on a hot/cold streak and distort projections
      const wr        = wrAllTime;

      // Strategy: winners exit at minimum 6% (GTT trail from 7% profit locks 6% floor).
      // Avg exit% from closed winners reflects the true distribution — floor 6%, some trail much higher.
      const avgExitPct = allWins.length > 0
        ? Math.max(0.06, allWins.reduce((s,t) => s + t.finalPl / posSize(t), 0) / allWins.length)
        : 0.08;

      const avgLossPct = allLosses.length > 0
        ? Math.abs(allLosses.reduce((s,t) => s + t.finalPl / posSize(t), 0) / allLosses.length) : 0.04;

      // Base = portfolioValue (AK26, realised-only — open MTM NOT included).
      // comp1 + comp2 must capture the FULL expected final P&L of open positions.

      // ── Component 1: Open winners ──
      // Each profitable open position will exit at minimum 6% (GTT floor).
      // If already above avgExitPct, use current plPct (conservative — they may run further).
      const openWinners = (open || []).filter(t => (t.plPct || 0) > 0);
      let comp1 = 0;
      openWinners.forEach(t => {
        const size       = posSize(t);
        const currentPct = (t.plPct || 0) / 100;
        // Floor at 6% (strategy guarantee), use avg exit if higher, use current if already past avg
        const expectedPct = Math.max(0.06, Math.max(currentPct, avgExitPct));
        comp1 += size * expectedPct;
      });

      // ── Component 2: Open losers resolving ──
      // Only include losers likely to resolve within 12 months:
      //   age < 180 days (not deeply stale) OR loss < 15% (not deeply underwater).
      // Deep old losers (age ≥ 180d AND plPct ≤ −15%) are SST long-holds — unlikely to close in 12m.
      const openLosers = (open || []).filter(t => (t.plPct || 0) <= 0);
      const resolvableLosers = openLosers.filter(t => {
        const age = parseInt(t.age || 0);
        const lossDepth = Math.abs(t.plPct || 0);
        return age < 180 || lossDepth < 15;
      });
      let comp2 = 0;
      resolvableLosers.forEach(t => {
        const size = posSize(t);
        comp2 += size * (wr * avgExitPct - (1 - wr) * avgLossPct);
      });

      // ── Component 3: New trades over next 12 months with tier step-ups ──
      // Use 6-month trailing average for trade frequency (more stable than 3-month).
      const nowKey = new Date().getFullYear() + '-' + String(new Date().getMonth()+1).padStart(2,'0');
      const monthMap = {};
      sortedCl.forEach(t => {
        const d = parseDate(t.closeDate);
        if (!d || d.getFullYear() < 2000) return;
        const key = d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0');
        if (!monthMap[key]) monthMap[key] = 0;
        monthMap[key]++;
      });
      const allMonthKeys = Object.keys(monthMap).sort();
      const recentMonths = allMonthKeys.filter(k => k < nowKey).slice(-6);
      const useMonths = recentMonths.length > 0 ? recentMonths : allMonthKeys.slice(-6);
      const avgTradesPerMonth = useMonths.length > 0
        ? useMonths.reduce((s,k) => s + monthMap[k], 0) / useMonths.length : 5;

      let tradeCount = sortedCl.length;
      let comp3 = 0, tierChanges = 0;
      for (let m = 0; m < 12; m++) {
        const n = Math.round(avgTradesPerMonth);
        for (let i = 0; i < n; i++) {
          const prev = sizeForCount(tradeCount);
          tradeCount++;
          const tier = sizeForCount(tradeCount);
          if (tier > prev) tierChanges++;
          comp3 += tier * (wr * avgExitPct - (1 - wr) * avgLossPct);
        }
      }

      const finalTier      = sizeForCount(tradeCount);
      const projectedGain  = comp1 + comp2 + comp3;
      const projectedValue = portfolioValue + projectedGain;
      const projectedRetPct = initialCapital > 0 ? projectedGain / initialCapital * 100 : 0;
      const isPos = projectedGain >= 0;

      const fmtV = v => '₹' + Math.round(Math.abs(v)).toLocaleString('en-IN');
      const fmtP = v => (v >= 0 ? '+' : '-') + Math.abs(v).toFixed(1) + '%';
      const fmtL = v => v >= 100000 ? '₹' + (v/100000).toFixed(1) + 'L' : '₹' + (v/1000).toFixed(0) + 'k';

      const projValEl   = document.getElementById('dash-proj-value');
      const projRetEl   = document.getElementById('dash-proj-return');
      const projBasisEl = document.getElementById('dash-proj-basis');
      const pbWin = document.getElementById('dash-pb-winners');
      const pbLos = document.getElementById('dash-pb-losers');
      const pbNew = document.getElementById('dash-pb-new');
      const excludedLosers = openLosers.length - resolvableLosers.length;

      if (projValEl)  { projValEl.textContent = fmtV(projectedValue); projValEl.style.color = isPos ? 'var(--green)' : 'var(--red)'; }
      if (projRetEl)  { projRetEl.textContent = fmtP(projectedRetPct) + ' on capital · ' + (isPos?'+':'-') + fmtV(projectedGain) + ' gain'; projRetEl.style.color = isPos ? 'var(--green)' : 'var(--red)'; }
      if (pbWin) pbWin.textContent = '+' + fmtV(comp1);
      if (pbLos) { pbLos.textContent = (comp2 >= 0 ? '+' : '-') + fmtV(comp2); pbLos.style.color = comp2 >= 0 ? 'var(--green)' : 'var(--amber)'; }
      if (pbNew) pbNew.textContent = '+' + fmtV(comp3);
      if (projBasisEl) projBasisEl.textContent =
        'Avg exit ' + (avgExitPct * 100).toFixed(1) + '% · WR ' + (wrAllTime * 100).toFixed(0) + '% all-time'
        + ' (' + (wrLast30 * 100).toFixed(0) + '% last 30)'
        + (excludedLosers > 0 ? ' · ' + excludedLosers + ' deep loser' + (excludedLosers > 1 ? 's' : '') + ' held (SST)' : '')
        + (tierChanges > 0 ? ' · ' + tierChanges + ' tier upgrade' + (tierChanges > 1 ? 's' : '') + ' → ' + fmtL(finalTier) + '/trade' : '');

      // ── Full Scale Potential ──
      // Show what same WR + pace produces at ₹25k, ₹50k, ₹1L per trade with 200 positions
      const scaleEl = document.getElementById('dash-proj-scale');
      if (scaleEl) {
        const evRatio = wr * avgExitPct - (1 - wr) * avgLossPct; // EV as fraction of position size
        const scales = [
          { label: '₹25k/trade · 200 pos', size: 25000, pos: 200 },
          { label: '₹50k/trade · 200 pos', size: 50000, pos: 200 },
          { label: '₹1L/trade · 200 pos',  size: 100000, pos: 200 },
        ];
        const tradesPerYr = Math.round(avgTradesPerMonth) * 12;
        scaleEl.innerHTML = scales.map(s => {
          const deployedCapital = s.pos * s.size;           // true capital base at this tier
          const openGain  = s.pos * s.size * evRatio;       // open book contribution
          const newGain   = tradesPerYr * s.size * evRatio; // new trades contribution
          const totalGain = openGain + newGain;
          const retPct    = deployedCapital > 0 ? totalGain / deployedCapital * 100 : 0;
          const color = retPct >= 20 ? 'var(--green)' : retPct >= 10 ? 'var(--amber)' : 'var(--text-secondary)';
          const capLabel = deployedCapital >= 10000000 ? '₹' + (deployedCapital/10000000).toFixed(1) + 'Cr base'
                         : deployedCapital >= 100000  ? '₹' + (deployedCapital/100000).toFixed(0) + 'L base' : '';
          return `<div style="display:flex;justify-content:space-between;align-items:center;font-size:11px">
            <span style="color:var(--text-muted)">${s.label} <span style="opacity:0.6">(${capLabel})</span></span>
            <span style="font-weight:700;color:${color}">${retPct >= 0 ? '+' : ''}${retPct.toFixed(1)}% · +${fmtL(totalGain)}/yr</span>
          </div>`;
        }).join('');
      }

      projEl.style.display = 'block';
    } catch(e) { const projEl2 = document.getElementById('dash-projection'); if (projEl2) projEl2.style.display = 'none'; }
  })();

  // Card 2: Combined P&L (moved to prime position)
  const dashPlEl2 = document.getElementById('dash-realised-pl');
  set('dash-realised-pl', fmtSigned(totalCombinedPl));
  if (dashPlEl2) dashPlEl2.className = 'stat-value ' + (totalCombinedPl >= 0 ? 'green' : 'red');
  set('dash-realised-sub', 'Realised + Unrealised MTM');
  set('dash-realised-breakdown', 'Closed P&L: ' + fmtSigned(totalFinalPl) + ' · Open MTM: ' + fmtSigned(totalUnrealisedPl));
  const realBadge2 = document.getElementById('dash-realised-badge');
  if (realBadge2) { realBadge2.className = 'stat-badge ' + (totalCombinedPl >= 0 ? 'badge-green' : 'badge-red'); realBadge2.textContent = (totalCombinedPl >= 0 ? '▲ Profit' : '▼ Loss'); }

  // Card 3: Yesterday's Exits — always last trading day (skip weekends)
  const today = new Date();
  const lastTradeDay = new Date();
  lastTradeDay.setDate(lastTradeDay.getDate() - 1);
  while (lastTradeDay.getDay() === 0 || lastTradeDay.getDay() === 6) lastTradeDay.setDate(lastTradeDay.getDate() - 1);
  const yesterdayStr = lastTradeDay.toDateString();
  const yExits = closed.filter(t => t.closeDate && parseDate(t.closeDate).toDateString() === yesterdayStr);
  const todayPl = yExits.reduce((s,t) => s + t.finalPl, 0);
  const todayTrades = yExits.length;

  if (todayTrades > 0) {
    set('dash-today-pl', (todayPl >= 0 ? '+' : '') + '₹' + Math.abs(Math.round(todayPl)).toLocaleString('en-IN'));
    const todayEl = document.getElementById('dash-today-pl');
    if (todayEl) todayEl.style.color = todayPl >= 0 ? 'var(--green)' : 'var(--red)';
    const dayLabel = lastTradeDay.toLocaleDateString('en-IN', {weekday:'short', day:'numeric', month:'short'});
    set('dash-today-sub', todayTrades + ' exit' + (todayTrades > 1 ? 's' : '') + ' · ' + dayLabel);
  } else {
    set('dash-today-pl', '—');
    const dayLabel = lastTradeDay.toLocaleDateString('en-IN', {weekday:'short', day:'numeric', month:'short'});
    set('dash-today-sub', 'No exits · ' + dayLabel);
  }
  set('dash-open', open.length);
  set('dash-closed', closed.length);

  // ── System health strip ──────────────────────────────────────────────────
  const dWins   = closed.filter(t => t.finalPlPct > 0);
  const dLosses = closed.filter(t => t.finalPlPct < 0);

  // Win/loss counts + avg win for new clean strip
  set('dash-win-count', dWins.length);
  set('dash-loss-count', dLosses.length);
  set('dash-win-count-foot', dWins.length);
  set('dash-loss-count-foot', dLosses.length);

  // Avg closed trades per month
  try {
    if (closed.length > 0) {
      const tradeDates = closed.map(t => parseDate(t.closeDate)).filter(d => !isNaN(d));
      if (tradeDates.length > 0) {
        const minD = new Date(Math.min(...tradeDates));
        const maxD = new Date(Math.max(...tradeDates));
        const monthSpan = (maxD.getFullYear() - minD.getFullYear()) * 12 + (maxD.getMonth() - minD.getMonth()) + 1;
        const avgPerMonth = (closed.length / monthSpan).toFixed(1);
        set('dash-avg-trades-month', avgPerMonth);
      }
    }
  } catch(e) {}
  const avgWinPct = dWins.length > 0 ? dWins.reduce((s,t) => s + t.finalPlPct, 0) / dWins.length : 0;
  const avgWinEl = document.getElementById('dash-avg-win');
  if (avgWinEl) { avgWinEl.textContent = dWins.length > 0 ? '+' + avgWinPct.toFixed(1) + '%' : '—'; avgWinEl.style.color = 'var(--green)'; }
  const dWR     = closed.length > 0 ? dWins.length / closed.length * 100 : 0;
  const totalOpenMTM = open.reduce((s,t) => s + (t.notionalPl || 0), 0);

  // 1. Exit WR + Entry Hit Rate
  // Exit WR: % of closed trades that were winners (discipline check — should be 25-40% for this style)
  // Entry Hit Rate: (open profitable + closed winners) / all entries — true "is my picking working?" signal
  const allEntries  = open.length + closed.length;
  const openWinning = open.filter(t => (t.notionalPl || 0) > 0).length;
  const entryHitPct = allEntries > 0 ? (openWinning + dWins.length) / allEntries * 100 : 0;
  const dWREl = document.getElementById('dash-sys-wr');
  // For this style, 25-40% exit WR is healthy — don't show amber just because WR < 40
  set('dash-sys-wr', dWR.toFixed(1) + '%');
  if (dWREl) dWREl.style.color = dWR >= 70 ? 'var(--green)' : dWR >= 50 ? 'var(--amber)' : 'var(--red)';

  // Strike Rate: all positive trades (open profitable + closed wins) / all trades ever
  const srEl = document.getElementById('dash-strike-rate');
  const srSubEl = document.getElementById('dash-strike-rate-sub');
  set('dash-strike-rate', entryHitPct.toFixed(1) + '%');
  if (srEl) srEl.style.color = entryHitPct >= 60 ? 'var(--green)' : entryHitPct >= 45 ? 'var(--amber)' : 'var(--red)';
  if (srSubEl) srSubEl.textContent = `${openWinning} open + ${dWins.length} closed / ${allEntries} total`;

  const recentWREl = document.getElementById('dash-sys-wr-recent');
  if (recentWREl) {
    const recent30wr = closed.slice(-30);
    const wr30 = recent30wr.length > 0 ? recent30wr.filter(t => t.finalPlPct > 0).length / recent30wr.length * 100 : 0;
    recentWREl.textContent = `last 30: ${wr30.toFixed(0)}% · target ≥70%`;
    recentWREl.style.color = dWR >= 70 ? 'var(--green)' : dWR >= 50 ? 'var(--amber)' : 'var(--red)';
  }

  // 2. Avg loss size — calibrated: ≤5% great, ≤7% ok, >7% problem
  const avgLossSz = dLosses.length > 0 ? dLosses.reduce((s,t) => s + Math.abs(t.finalPlPct), 0) / dLosses.length : 0;
  const avgLossEl = document.getElementById('dash-sys-avgloss');
  if (avgLossEl) {
    avgLossEl.textContent = dLosses.length > 0 ? avgLossSz.toFixed(1) + '%' : '—';
    avgLossEl.style.color = avgLossSz <= 5 ? 'var(--green)' : avgLossSz <= 7 ? 'var(--amber)' : 'var(--red)';
  }
  // avg loss sub: just show context, no hostile "cut fast" language — SST holds losers by design

  // 3. Combined Profit Factor = (closed wins ₹ + open MTM ₹) / closed losses ₹
  // This is the TRUE system quality measure — includes running winners
  // >2 = strong, >1.3 = healthy, >1 = marginal, <1 = system not paying yet
  const dGrossWins = dWins.reduce((s,t) => s + t.finalPl, 0);
  const dGrossLoss = Math.abs(dLosses.reduce((s,t) => s + t.finalPl, 0));
  const combinedPF = dGrossLoss > 0 ? (dGrossWins + totalOpenMTM) / dGrossLoss : (dGrossWins + totalOpenMTM > 0 ? Infinity : 0);
  const dPFEl    = document.getElementById('dash-sys-pf');
  const dPFSubEl = document.getElementById('dash-sys-pf-sub');
  set('dash-sys-pf', isFinite(combinedPF) ? combinedPF.toFixed(2) : '∞');
  if (dPFEl) dPFEl.style.color = combinedPF >= 2 ? 'var(--green)' : combinedPF >= 1 ? 'var(--amber)' : 'var(--red)';
  if (dPFSubEl) {
    if (!isFinite(combinedPF) || combinedPF >= 2)      { dPFSubEl.textContent = '✓ strong edge'; dPFSubEl.style.color = 'var(--green)'; }
    else if (combinedPF >= 1.3)                         { dPFSubEl.textContent = '✓ system profitable'; dPFSubEl.style.color = 'var(--green)'; }
    else if (combinedPF >= 1)                           { dPFSubEl.textContent = '⚠ marginal'; dPFSubEl.style.color = 'var(--amber)'; }
    else                                                { dPFSubEl.textContent = '🚨 open gains not covering losses yet'; dPFSubEl.style.color = 'var(--red)'; }
  }

  // Win:Loss ₹ Ratio
  const avgWinRs  = dWins.length > 0 ? dGrossWins / dWins.length : 0;
  const avgLossRs = dLosses.length > 0 ? dGrossLoss / dLosses.length : 0;
  const wlRsEl    = document.getElementById('dash-win-loss-rs-ratio');
  const wlRsSubEl = document.getElementById('dash-win-loss-rs-sub');
  if (wlRsEl) {
    if (avgWinRs > 0 && avgLossRs > 0) {
      const ratio = avgWinRs / avgLossRs;
      wlRsEl.textContent = ratio.toFixed(2) + '×';
      wlRsEl.style.color = ratio >= 2 ? 'var(--green)' : ratio >= 1 ? 'var(--amber)' : 'var(--red)';
      if (wlRsSubEl) wlRsSubEl.textContent = `₹${Math.round(avgWinRs).toLocaleString('en-IN')} ÷ ₹${Math.round(avgLossRs).toLocaleString('en-IN')}`;
    } else {
      wlRsEl.textContent = '—';
    }
  }

  // 4. Hold Ratio: avg winner hold (closed winners + open profitable) vs avg loser hold (closed losers only)
  // Target: winners held 3×+ longer — that's the cut-fast/run-long edge
  const closedWinnerAge = dWins.filter(t => parseInt(t.age||0) > 0).map(t => parseInt(t.age));
  const openAge         = open.filter(t => parseInt(t.age||0) > 0 && (t.notionalPl || 0) > 0).map(t => parseInt(t.age)); // only currently profitable open trades
  const allWinnerAge    = closedWinnerAge.concat(openAge);
  const avgWinAge  = allWinnerAge.length > 0 ? allWinnerAge.reduce((s,v) => s+v, 0) / allWinnerAge.length : 0;
  const avgLossAge = dLosses.filter(t => parseInt(t.age||0) > 0).length > 0
    ? dLosses.filter(t => parseInt(t.age||0) > 0).reduce((s,t) => s+parseInt(t.age), 0) / dLosses.filter(t => parseInt(t.age||0) > 0).length : 0;
  const holdRatio  = avgLossAge > 0 ? avgWinAge / avgLossAge : 0;
  const dREl      = document.getElementById('dash-sys-r');
  const holdSubEl = document.getElementById('dash-sys-hold-sub');
  if (avgLossAge > 0 && avgWinAge > 0) {
    set('dash-sys-r', holdRatio.toFixed(1) + '×');
    const openProfitableCount = open.filter(t => (t.notionalPl || 0) > 0).length;
    const mostlyOpen = openProfitableCount > closedWinnerAge.length; // more winners running than closed
    let holdVerd, holdColor;
    if (holdRatio >= 3) {
      holdVerd = '✓ running winners long'; holdColor = 'var(--green)';
    } else if (mostlyOpen) {
      holdVerd = '⏳ ' + openProfitableCount + ' winners still running — ratio will grow'; holdColor = 'var(--amber)';
    } else if (holdRatio >= 2) {
      holdVerd = '⚠ could hold winners longer'; holdColor = 'var(--amber)';
    } else {
      holdVerd = '🚨 cutting winners too soon'; holdColor = 'var(--red)';
    }
    if (holdSubEl) { holdSubEl.textContent = holdVerd + ' (' + Math.round(avgWinAge) + 'd vs ' + Math.round(avgLossAge) + 'd)'; holdSubEl.style.color = holdColor; }
    if (dREl) dREl.style.color = holdColor;
  } else {
    set('dash-sys-r', '—');
    if (holdSubEl) holdSubEl.textContent = 'winner days / loser days';
  }

  // 5. Open Unrealised — as % of initial capital so it's meaningful regardless of ₹ size
  const dExpEl    = document.getElementById('dash-sys-exp');
  const dExpSubEl = document.getElementById('dash-sys-exp-sub');
  const openMTMPct = initialCapital > 0 ? totalOpenMTM / initialCapital * 100 : 0;
  const openMTMStr = (totalOpenMTM >= 0 ? '+' : '') + openMTMPct.toFixed(1) + '%';
  set('dash-sys-exp', openMTMStr);
  if (dExpEl) dExpEl.style.color = totalOpenMTM > 0 ? 'var(--green)' : totalOpenMTM < 0 ? 'var(--red)' : 'var(--text-muted)';
  if (dExpSubEl) {
    const rsStr = (totalOpenMTM >= 0 ? '+₹' : '-₹') + Math.round(Math.abs(totalOpenMTM)).toLocaleString('en-IN');
    dExpSubEl.textContent = rsStr + ' unrealised';
    dExpSubEl.style.color = totalOpenMTM > 0 ? 'var(--green)' : 'var(--text-muted)';
  }

  // ── Open Portfolio Health card ──────────────────────────────────────────
  (function() {
    const targetPct2 = cfg.targetPct || 7;
    const lockInPct2 = cfg.lockInPct || 6;
    // Profitable = plPct > 0 (CMP above entry). No stop-loss concept in SST.
    const profitCount = open.filter(t => (t.plPct || 0) > 0).length;
    const lossCount   = open.length - profitCount;
    const atTarget    = open.filter(t => (t.plPct || 0) >= targetPct2).length;
    const inLockin    = open.filter(t => (t.plPct || 0) >= lockInPct2 && (t.plPct || 0) < targetPct2).length;

    set('dash-open-profitable', profitCount);
    set('dash-open-losing', lossCount);
    set('dash-at-target', atTarget);
    set('dash-in-lockin', inLockin);

    // Book Health %
    const bkEl = document.getElementById('dash-open-pct-profitable');
    if (bkEl && open.length > 0) {
      const healthPct2 = Math.round(profitCount / open.length * 100);
      bkEl.textContent = healthPct2 + '%';
      bkEl.style.color = healthPct2 >= 60 ? 'var(--green)' : healthPct2 >= 40 ? 'var(--amber)' : 'var(--red)';
    } else if (bkEl) { bkEl.textContent = '—'; }

    // Update label references
    document.querySelectorAll('.dash-tgt-ref').forEach(el => { el.textContent = targetPct2; });
    const tgtLbl = document.getElementById('dash-target-pct-lbl');
    if (tgtLbl) tgtLbl.textContent = targetPct2;

    const healthPct = open.length > 0 ? profitCount / open.length * 100 : 0;
    const bar = document.getElementById('dash-health-bar');
    if (bar) {
      bar.style.width = healthPct + '%';
      bar.style.background = healthPct >= 60 ? 'var(--green)' : healthPct >= 40 ? 'var(--amber)' : 'var(--red)';
    }
    const badge = document.getElementById('dash-health-badge');
    if (badge && open.length > 0) {
      if (healthPct >= 60) {
        badge.className = 'stat-badge badge-green';
        badge.textContent = `✓ ${profitCount} of ${open.length} positions in profit · ${atTarget} at target`;
      } else if (healthPct >= 40) {
        badge.className = 'stat-badge badge-amber';
        badge.textContent = `${profitCount} of ${open.length} profitable · ${lossCount} below entry`;
      } else {
        badge.className = 'stat-badge badge-red';
        badge.textContent = `⚠ Only ${profitCount} of ${open.length} in profit — review open positions`;
      }
    } else if (badge) {
      badge.className = 'stat-badge badge-blue';
      badge.textContent = 'No open positions';
    }
  })();

  // ── DD from Peak ──────────────────────────────────────────────────────────
  (function() {

    // DD from Peak: combined equity (realised + open MTM) vs its all-time high from closed equity path
    const sortedClosed = [...closed].filter(t => t.closeDate).sort((a,b) => parseDate(a.closeDate) - parseDate(b.closeDate));
    let cumPl = 0, peakCumPl = 0;
    sortedClosed.forEach(t => { cumPl += (t.finalPl||0); if (cumPl > peakCumPl) peakCumPl = cumPl; });
    const openMTM = open.reduce((s,t) => s + (t.notionalPl||0), 0);
    const combinedNow = cumPl + openMTM;
    const peakCombined = Math.max(peakCumPl, combinedNow); // peak includes today if at new high
    const ddRs = combinedNow - peakCombined;
    const ddPct = initialCapital > 0 ? ddRs / initialCapital * 100 : 0;
    const atNewHigh = ddRs >= 0;

    const ddEl = document.getElementById('dash-dd-from-peak');
    const ddSubEl = document.getElementById('dash-dd-from-peak-sub');
    if (ddEl) {
      if (atNewHigh) {
        ddEl.textContent = '★ New High';
        ddEl.style.color = 'var(--green)';
        if (ddSubEl) { ddSubEl.textContent = 'combined equity at peak'; ddSubEl.style.color = 'var(--green)'; }
      } else {
        ddEl.textContent = ddPct.toFixed(1) + '%';
        ddEl.style.color = Math.abs(ddPct) <= 5 ? 'var(--amber)' : 'var(--red)';
        if (ddSubEl) {
          ddSubEl.textContent = '₹' + Math.abs(Math.round(ddRs)).toLocaleString('en-IN') + ' below peak';
          ddSubEl.style.color = 'var(--text-muted)';
        }
      }
    }
  })();

  // ── Loss Discipline card ────────────────────────────────────────────────
  (function() {
    const losers = closed.filter(t => t.finalPlPct < 0);
    const avgLoss = losers.length > 0 ? losers.reduce((s,t) => s + Math.abs(t.finalPlPct), 0) / losers.length : 0;

    // Stop slippage: (stopLoss - finalExitPrice) / entryPrice × 100
    // Positive = exited below stop (held past it); negative = cut before stop (good)
    const slippageTrades = losers.filter(t => t.stopLoss > 0 && t.finalExitPrice > 0 && t.entryPrice > 0);
    const avgSlippage = slippageTrades.length > 0
      ? slippageTrades.reduce((s,t) => s + (t.stopLoss - t.finalExitPrice) / t.entryPrice * 100, 0) / slippageTrades.length : 0;

    // Days since last closed winner
    const winners = closed.filter(t => t.finalPlPct > 0 && t.closeDate).sort((a,b) => parseDate(b.closeDate) - parseDate(a.closeDate));
    const daysSinceWin = winners.length > 0
      ? Math.round((today - parseDate(winners[0].closeDate)) / 86400000) : null;

    const avgLossValEl = document.getElementById('dash-avgloss-val');
    if (avgLossValEl) {
      avgLossValEl.textContent = losers.length > 0 ? avgLoss.toFixed(1) + '%' : '—';
      avgLossValEl.style.color = avgLoss <= 5 ? 'var(--green)' : avgLoss <= 7 ? 'var(--amber)' : 'var(--red)';
    }

    const slipEl = document.getElementById('dash-slippage-val');
    if (slipEl) {
      slipEl.textContent = slippageTrades.length > 0 ? (avgSlippage >= 0 ? '+' : '') + avgSlippage.toFixed(1) + '%' : '—';
      slipEl.style.color = avgSlippage <= 0 ? 'var(--green)' : avgSlippage <= 1.5 ? 'var(--amber)' : 'var(--red)';
    }

    const daysEl = document.getElementById('dash-days-winner');
    if (daysEl) {
      daysEl.textContent = daysSinceWin !== null ? daysSinceWin + 'd' : '—';
      daysEl.style.color = daysSinceWin === null ? 'var(--text-muted)'
        : daysSinceWin <= 14 ? 'var(--green)' : daysSinceWin <= 30 ? 'var(--amber)' : 'var(--red)';
    }

    const discBadge = document.getElementById('dash-discipline-badge');
    if (discBadge) {
      const issues = [];
      if (avgLoss > 7) issues.push(`avg loss ${avgLoss.toFixed(1)}% > 7% rule`);
      if (avgSlippage > 1.5) issues.push(`exits avg ${avgSlippage.toFixed(1)}% below stop price`);
      if (daysSinceWin !== null && daysSinceWin > 30) issues.push(`no winner banked in ${daysSinceWin} days`);
      // No-winner alert pill on dashboard
      const noWinAlertEl = document.getElementById('dash-no-winner-alert');
      if (noWinAlertEl) {
        if (daysSinceWin !== null && daysSinceWin > 30) {
          noWinAlertEl.style.display = 'flex';
          noWinAlertEl.innerHTML = `<span style="font-size:15px">⏰</span><span style="font-size:12px;font-weight:700;color:var(--amber)">No closed winner in <strong>${daysSinceWin} days</strong> — is your system still producing? Review open positions and market conditions.</span>`;
        } else {
          noWinAlertEl.style.display = 'none';
        }
      }
      if (issues.length === 0) {
        discBadge.className = 'stat-badge badge-green';
        discBadge.textContent = '✓ Cutting losses cleanly — discipline on track';
      } else {
        discBadge.className = 'stat-badge badge-red';
        discBadge.textContent = '⚠ ' + issues.join(' · ');
      }
    }
  })();

  // ── This Week Activity ──
  (function() {
    const now = new Date();
    const dayOfWeek = now.getDay();
    const daysFromMon = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
    const monStart = new Date(now); monStart.setDate(now.getDate() - daysFromMon); monStart.setHours(0,0,0,0);
    const last30 = new Date(now); last30.setDate(now.getDate() - 30);

    const monNames = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    const rangeEl = document.getElementById('dash-week-range');
    if (rangeEl) rangeEl.textContent = `Mon ${monStart.getDate()} ${monNames[monStart.getMonth()]} — today`;

    // Entries: any trade (open or closed) opened this week
    const weekEntries = [...open, ...closed].filter(t => t.openDate && parseDate(t.openDate) >= monStart);
    // Exits: closed trades with closeDate this week
    const weekClosed = closed.filter(t => t.closeDate && parseDate(t.closeDate) >= monStart);
    const weekWins   = weekClosed.filter(t => (t.finalPl || 0) > 0);
    const weekLosses = weekClosed.filter(t => (t.finalPl || 0) < 0);
    const weekRealisedPl = weekClosed.reduce((s, t) => s + (t.finalPl || 0), 0);
    const weekWinRate = weekClosed.length ? weekWins.length / weekClosed.length * 100 : 0;
    const avgWin  = weekWins.length   ? weekWins.reduce((s,t) => s + (t.finalPl||0), 0) / weekWins.length   : 0;
    const avgLoss = weekLosses.length ? weekLosses.reduce((s,t) => s + Math.abs(t.finalPl||0), 0) / weekLosses.length : 0;

    const fmtPl = v => (v >= 0 ? '+' : '-') + '₹' + Math.abs(Math.round(v)).toLocaleString('en-IN');
    const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    const col = (id, c) => { const el = document.getElementById(id); if (el) el.style.color = c; };

    set('dash-week-entries', weekEntries.length);
    set('dash-week-exits', weekClosed.length);
    set('dash-week-pl', weekClosed.length ? fmtPl(weekRealisedPl) : '—');
    col('dash-week-pl', weekRealisedPl >= 0 ? 'var(--green)' : 'var(--red)');

    // Bar = exit win rate this week (green fill)
    const weekBarEl = document.getElementById('dash-week-bar');
    if (weekBarEl) {
      weekBarEl.style.width = weekClosed.length ? weekWinRate.toFixed(0) + '%' : '0%';
      weekBarEl.style.background = weekWinRate >= 40 ? 'var(--green)' : weekWinRate >= 25 ? 'var(--amber)' : 'var(--red)';
      weekBarEl.title = 'Exit win rate this week';
    }

    const weekBadgeEl = document.getElementById('dash-week-badge');
    if (weekBadgeEl) {
      if (weekClosed.length === 0 && weekEntries.length === 0) {
        weekBadgeEl.className = 'stat-badge badge-blue';
        weekBadgeEl.textContent = 'No activity yet this week — market open?';
      } else if (weekClosed.length === 0) {
        weekBadgeEl.className = 'stat-badge badge-blue';
        weekBadgeEl.textContent = `${weekEntries.length} entr${weekEntries.length===1?'y':'ies'} this week · no exits yet · winners running`;
      } else {
        const parts = [];
        if (weekWins.length)   parts.push(`${weekWins.length} win${weekWins.length>1?'s':''} avg ${fmtPl(avgWin)}`);
        if (weekLosses.length) parts.push(`${weekLosses.length} stop${weekLosses.length>1?'s':''} avg ${fmtPl(avgLoss)} — ${avgLoss < 10000 ? 'cutting fast ✓' : 'review size'}`);
        const wr = Math.round(weekWinRate);
        weekBadgeEl.className = 'stat-badge ' + (weekRealisedPl >= 0 ? 'badge-green' : weekLosses.length > 0 && weekWins.length === 0 ? 'badge-amber' : 'badge-blue');
        weekBadgeEl.textContent = wr + '% exit WR · ' + parts.join(' · ');
      }
    }

    // Entry Cadence
    const entriesThisWeek = [...closed, ...open].filter(t => t.openDate && parseDate(t.openDate) >= monStart).length;
    const entriesLast30 = [...closed, ...open].filter(t => t.openDate && parseDate(t.openDate) >= last30).length;
    const cadWeekEl = document.getElementById('dash-cadence-week');
    const cadMonthEl = document.getElementById('dash-cadence-month');
    const cadBadge = document.getElementById('dash-cadence-badge');
    if (cadWeekEl) cadWeekEl.textContent = entriesThisWeek;
    if (cadMonthEl) cadMonthEl.textContent = entriesLast30;
    if (cadBadge) {
      if (entriesThisWeek >= 5) {
        cadBadge.className = 'stat-badge badge-red';
        cadBadge.textContent = '⚠ ' + entriesThisWeek + ' entries this week — high cadence, risk of overtrading. Optimal: 2–3/week.';
      } else if (entriesThisWeek >= 3) {
        cadBadge.className = 'stat-badge badge-amber';
        cadBadge.textContent = entriesThisWeek + ' entries this week — at upper bound. Be selective on new entries.';
      } else if (entriesThisWeek === 0) {
        cadBadge.className = 'stat-badge badge-blue';
        cadBadge.textContent = 'No new entries this week — waiting for right setup.';
      } else {
        cadBadge.className = 'stat-badge badge-green';
        cadBadge.textContent = '✓ ' + entriesThisWeek + ' entr' + (entriesThisWeek === 1 ? 'y' : 'ies') + ' this week — healthy cadence';
      }
    }
  })();

  // Alert count: positions needing attention (at target, lock-in zone, or in loss)
  const alertCount = open.filter(t => (t.plPct||0) >= (cfg.lockInPct||6) || (t.plPct||0) < 0).length;
  set('dash-open-count', open.length);
  set('dash-closed-count', closed.length);
  const openBadge = document.getElementById('dash-open-badge');
  if (openBadge) { openBadge.className = 'stat-badge ' + (alertCount > 0 ? 'badge-amber' : 'badge-green'); openBadge.textContent = alertCount > 0 ? alertCount + ' need attention' : 'All clear'; }
  const closedBadge = document.getElementById('dash-closed-badge');
  if (closedBadge) { closedBadge.className = 'stat-badge badge-blue'; closedBadge.textContent = closed.length + ' completed'; }

  // Card 4: Return — portfolioValue from AK26 already includes open positions at market price
  // So this is the TRUE combined return (realised + unrealised), not closed-only
  const retDecimals = Math.abs(totalReturn) < 0.1 ? 2 : 1;
  const retStr = (totalReturn >= 0 ? '+' : '') + totalReturn.toFixed(retDecimals) + '%';
  const retRs   = totalCombinedPl;
  const realisedPct  = initialCapital > 0 ? totalFinalPl / initialCapital * 100 : 0;
  const unrealisedPct = initialCapital > 0 ? totalUnrealisedPl / initialCapital * 100 : 0;
  set('dash-return', retStr);
  set('dash-return-sub', 'Combined · ' + fmt(initialCapital) + ' base');
  set('dash-return-breakdown',
    'Realised: ' + (realisedPct >= 0 ? '+' : '') + realisedPct.toFixed(1) + '%' +
    '  ·  Open MTM: ' + (unrealisedPct >= 0 ? '+' : '') + unrealisedPct.toFixed(1) + '%');
  const retEl = document.getElementById('dash-return');
  if (retEl) { retEl.className = 'stat-value ' + (totalReturn >= 0 ? 'green' : 'red'); }
  const retBadge = document.getElementById('dash-return-badge');
  if (retBadge) {
    if (totalReturn >= 5)          { retBadge.className = 'stat-badge badge-green';  retBadge.textContent = '▲ ' + fmt(retRs) + ' ahead'; }
    else if (totalReturn >= 0)     { retBadge.className = 'stat-badge badge-green';  retBadge.textContent = '▲ ' + fmt(retRs) + ' — building'; }
    else if (totalReturn >= -2)    { retBadge.className = 'stat-badge badge-amber';  retBadge.textContent = 'Flat — open winners will show here as they run'; }
    else                           { retBadge.className = 'stat-badge badge-red';    retBadge.textContent = '▼ ' + fmt(Math.abs(retRs)) + ' below base — review open positions'; }
  }

  // Blended return vs pure liquid baseline
  (function() {
    const el = document.getElementById('dash-return-breakdown');
    if (!el || initialCapital <= 0) return;
    // Find earliest trade date across all trades for elapsed days
    const allTrades = [...open, ...closed];
    const dates = allTrades.map(t => parseDate(t.openDate)).filter(d => d && d.getFullYear() > 2000);
    if (!dates.length) return;
    const earliest = new Date(Math.min(...dates.map(d => d.getTime())));
    const today = new Date();
    const daysElapsed = Math.max(1, Math.round((today - earliest) / 86400000));
    const liquidReturn = initialCapital * 0.06 * (daysElapsed / 365);
    const liquidPct = (liquidReturn / initialCapital * 100).toFixed(1);
    const alphaPl = totalCombinedPl - liquidReturn;
    const alphaPct = (alphaPl / initialCapital * 100).toFixed(1);
    const alphaSign = alphaPl >= 0 ? '+' : '';
    el.textContent = `vs liquid fund @ 6% p.a. over ${daysElapsed}d = +${liquidPct}% · Alpha: ${alphaSign}${alphaPct}%`;
    el.style.color = alphaPl >= 0 ? 'var(--green)' : 'var(--red)';
  })();

  // Capital Deployed card — sum(entryPrice × qty) for all open positions
  (function() {
    const deployed = open.reduce((s, t) => s + ((t.entryPrice || 0) * (t.qty || 0)), 0);
    const cash = initialCapital > 0 ? Math.max(0, initialCapital - deployed) : 0;
    const deployedPct = initialCapital > 0 ? (deployed / initialCapital * 100) : 0;
    const returnOnDeployed = deployed > 0 ? (totalUnrealisedPl / deployed * 100) : 0;
    const depEl = document.getElementById('dash-deployed');
    const depSubEl = document.getElementById('dash-deployed-sub');
    const depBar = document.getElementById('dash-deployed-bar');
    const depBadge = document.getElementById('dash-deployed-badge');
    if (!depEl) return;
    if (deployed === 0) {
      depEl.textContent = '—';
      if (depSubEl) depSubEl.textContent = 'No qty data — map col Q in Config';
      if (depBadge) { depBadge.className = 'stat-badge badge-blue'; depBadge.textContent = 'Map Qty col (Q) in Config'; }
      return;
    }
    depEl.textContent = fmt(deployed);
    depEl.style.color = 'var(--text-primary)';
    if (depSubEl) depSubEl.textContent = deployedPct.toFixed(1) + '% of capital · In liquid fund: ' + fmt(cash);
    if (depBar) depBar.style.width = Math.min(100, deployedPct).toFixed(1) + '%';
    if (depBadge) {
      const rodStr = (returnOnDeployed >= 0 ? '+' : '') + returnOnDeployed.toFixed(1) + '% return on deployed';
      const blendedPct = initialCapital > 0 ? (totalCombinedPl / initialCapital * 100) : 0;
      const blendedSign = blendedPct >= 0 ? '+' : '';
      depBadge.className = 'stat-badge badge-blue';
      depBadge.textContent = rodStr + ' · Blended: ' + blendedSign + blendedPct.toFixed(1) + '% on total capital';
    }
  })();

  // Risk tier card — ₹1000 start, +₹500 per 100 closed trades, cap 0.8% of portfolio
  const riskCapRs = initialCapital > 0 ? Math.round(initialCapital * 0.008) : 40000;
  const tierStep = Math.floor(closed.length / 100);
  const riskTierRs = Math.min(1000 + tierStep * 500, riskCapRs);
  const nextTierAt = (tierStep + 1) * 100;
  const tradesUntilNext = riskTierRs < riskCapRs ? (nextTierAt - closed.length) : 0;
  set('dash-risk-tier', '₹' + riskTierRs.toLocaleString('en-IN'));
  set('dash-risk-tier-sub', `Tier ${tierStep + 1} · ${closed.length} closed trades`);
  const oversizedPositions = open.filter(t => (t.initRiskRs || 0) > riskTierRs * 1.2);
  const rtBadge = document.getElementById('dash-risk-tier-badge');
  if (rtBadge) {
    if (oversizedPositions.length > 0) {
      rtBadge.className = 'stat-badge badge-red';
      rtBadge.textContent = `⚠ ${oversizedPositions.length} position${oversizedPositions.length > 1 ? 's' : ''} oversized vs ₹${riskTierRs.toLocaleString('en-IN')} tier`;
    } else if (riskTierRs >= riskCapRs) { rtBadge.className = 'stat-badge badge-green'; rtBadge.textContent = 'At cap (0.8% of portfolio)'; }
    else { rtBadge.className = 'stat-badge badge-blue'; rtBadge.textContent = `Next tier in ${tradesUntilNext} trade${tradesUntilNext !== 1 ? 's' : ''}`; }
  }

  // Risk cards
  const totalCurrRisk = open.reduce((s, t) => {
    const effStop = t.stopLoss || 0;
    return s + Math.max(0, ((t.entryPrice || 0) - effStop) * (t.qty || 0));
  }, 0);
  const riskFreePct = open.length > 0 ? (protectedCount / open.length * 100) : 0;
  const riskSaved = totalInitRisk - totalCurrRisk;
  set('dash-init-risk', fmt(totalInitRisk));
  set('dash-curr-risk', fmt(totalCurrRisk));
  set('dash-curr-risk-sub', `${protectedCount} of ${open.length} positions risk-free`);

  // Trend pill: % reduction in risk vs initial
  const riskReductionPct = totalInitRisk > 0 ? (riskSaved / totalInitRisk * 100) : 0;
  const trendPill = document.getElementById('dash-risk-trend-pill');
  const currRiskEl = document.getElementById('dash-curr-risk');
  if (trendPill) {
    trendPill.style.display = 'block';
    if (riskReductionPct >= 50) {
      trendPill.style.background = 'rgba(52,199,89,0.18)';
      trendPill.style.color = 'var(--green)';
      trendPill.textContent = '↓ ' + riskReductionPct.toFixed(0) + '% safer';
      if (currRiskEl) currRiskEl.style.color = 'var(--green)';
    } else if (riskReductionPct > 0) {
      trendPill.style.background = 'rgba(52,199,89,0.12)';
      trendPill.style.color = 'var(--green)';
      trendPill.textContent = '↓ ' + riskReductionPct.toFixed(0) + '%';
      if (currRiskEl) currRiskEl.style.color = 'var(--green)';
    } else {
      trendPill.style.background = 'rgba(245,158,11,0.15)';
      trendPill.style.color = 'var(--amber)';
      trendPill.textContent = '= no change';
      if (currRiskEl) currRiskEl.style.color = 'var(--amber)';
    }
  }

  const riskBadge = document.getElementById('dash-init-risk-badge');
  if (riskBadge) {
    if (riskReductionPct >= 75) {
      riskBadge.className = 'stat-badge badge-green';
      riskBadge.textContent = `✓ ${riskReductionPct.toFixed(0)}% risk eliminated — mostly risk-free book`;
    } else if (riskSaved > 0) {
      riskBadge.className = 'stat-badge badge-green';
      riskBadge.textContent = `↓ Saved ₹${Math.round(riskSaved).toLocaleString('en-IN')} · ${protectedCount} position${protectedCount !== 1 ? 's' : ''} risk-free`;
    } else {
      riskBadge.className = 'stat-badge badge-amber';
      riskBadge.textContent = `No stops at BE yet · ${totalHeat.toFixed(2)}% of capital at risk`;
    }
  }

  // Heat gauge
  const heatWidth = Math.min(100, (totalHeat / (cfg.maxHeat || 5)) * 100);
  const heatFill = document.getElementById('heat-actual-fill');
  if (heatFill) heatFill.style.width = heatWidth + '%';
  set('heat-actual-value', totalHeat.toFixed(2) + '%');
  const heatValEl = document.getElementById('heat-actual-value');
  if (heatValEl) heatValEl.className = 'heat-value ' + (totalHeat <= cfg.heatGreen ? 'text-green' : totalHeat <= cfg.heatAmber ? 'text-amber' : 'text-red');
  set('heat-green-marker', cfg.heatGreen + '% 🟢');
  set('heat-amber-marker', cfg.heatAmber + '% 🟡');
  set('heat-max-marker', cfg.maxHeat + '% 🔴 ceiling');
  const heatStatus = document.getElementById('heat-status-badge');
  const protectedNote = protectedCount > 0 ? ` · ${protectedCount} position${protectedCount>1?'s':''} at breakeven excluded` : '';
  if (heatStatus) {
    if (totalHeat <= cfg.heatGreen) { heatStatus.className = 'stat-badge badge-green'; heatStatus.textContent = '✓ GREEN — Capacity for new positions' + protectedNote; }
    else if (totalHeat <= cfg.heatAmber) { heatStatus.className = 'stat-badge badge-amber'; heatStatus.textContent = '⚠ AMBER — Approaching ceiling. Reduce size.' + protectedNote; }
    else { heatStatus.className = 'stat-badge badge-red'; heatStatus.textContent = '🚫 RED — Above limit. No new positions.' + protectedNote; }
  }
  const posHeat = document.getElementById('pos-heat-badge');
  if (posHeat) posHeat.textContent = 'Portfolio Heat: ' + totalHeat.toFixed(2) + '%' + (protectedCount > 0 ? ` (${protectedCount} protected)` : '');

  // Position Concentration card — uses qty (col Q) × entryPrice for notional size
  (function() {
    const withNotional = open.map(t => {
      const qty = parseFloat(t.qty) || 0;
      const notional = qty > 0 ? qty * (t.entryPrice || 0) : 0;
      return { stock: t.stock, notional, plPct: t.plPct || 0, notionalPl: t.notionalPl || 0 };
    }).filter(t => t.notional > 0).sort((a, b) => b.notional - a.notional);
    const totalNotional = withNotional.reduce((s, t) => s + t.notional, 0);
    const top3 = withNotional.slice(0, 3);
    const top3Notional = top3.reduce((s, t) => s + t.notional, 0);
    const concPct = portfolioValue > 0 && top3Notional > 0 ? (top3Notional / portfolioValue * 100) : 0;
    const concEl = document.getElementById('dash-conc-pct');
    const concBadge = document.getElementById('dash-conc-badge');
    const concSub = document.getElementById('dash-conc-sub');
    if (concPct > 0) {
      if (concEl) { concEl.textContent = concPct.toFixed(1) + '%'; concEl.className = 'stat-value ' + (concPct > 50 ? 'red' : concPct > 35 ? 'amber' : 'green'); }
      if (concSub) concSub.textContent = top3.map(t => t.stock).join(' · ') + ' (top 3)';
      if (concBadge) {
        if (concPct > 50) { concBadge.className = 'stat-badge badge-red'; concBadge.textContent = '⚠ High concentration — correlated risk'; }
        else if (concPct > 35) { concBadge.className = 'stat-badge badge-amber'; concBadge.textContent = 'Moderate concentration'; }
        else { concBadge.className = 'stat-badge badge-green'; concBadge.textContent = '✓ Well distributed'; }
      }
    } else if (open.length > 0) {
      // No qty data available — fallback note
      if (concEl) { concEl.textContent = '—'; concEl.className = 'stat-value'; }
      if (concSub) concSub.textContent = 'Top 3 positions as % of portfolio';
      if (concBadge) { concBadge.className = 'stat-badge badge-blue'; concBadge.textContent = 'Map col Q (Initial Qty) in Config'; }
    }

    // Open P&L Waterfall
    const wfWrap = document.getElementById('waterfall-wrap');
    const wfCount = document.getElementById('waterfall-count');
    if (wfWrap) {
      const wfItems = open.map(t => ({ stock: t.stock, plPct: t.plPct || 0, notionalPl: t.notionalPl || 0 }))
        .sort((a, b) => b.plPct - a.plPct);
      if (wfCount) wfCount.textContent = wfItems.length + ' positions';
      if (wfItems.length === 0) { wfWrap.innerHTML = '<div style="color:var(--text-muted);font-size:13px;text-align:center;padding:12px">No open positions</div>'; return; }
      const maxAbs = Math.max(...wfItems.map(t => Math.abs(t.plPct)), 0.1);
      wfWrap.innerHTML = wfItems.map(t => {
        const barPct = Math.min(100, Math.abs(t.plPct) / maxAbs * 100);
        const isPos = t.plPct >= 0;
        const color = isPos ? 'var(--green)' : 'var(--red)';
        const plLabel = (isPos ? '+' : '') + t.plPct.toFixed(1) + '%';
        const plRs = t.notionalPl !== 0 ? ' · ' + (t.notionalPl >= 0 ? '+' : '') + '₹' + Math.abs(Math.round(t.notionalPl)).toLocaleString('en-IN') : '';
        return `<div style="display:flex;align-items:center;gap:10px;font-size:12px">
          <div style="width:72px;text-align:right;font-weight:600;color:var(--text-primary);flex-shrink:0">${t.stock}</div>
          <div style="flex:1;background:var(--surface2);border-radius:4px;height:18px;overflow:hidden">
            <div style="width:${barPct}%;height:100%;background:${color};opacity:0.85;border-radius:4px;transition:width 0.4s"></div>
          </div>
          <div style="width:100px;flex-shrink:0;color:${color};font-weight:600">${plLabel}${plRs}</div>
        </div>`;
      }).join('');
    }
  })();

  // ── Sector Concentration ──
  (function() {
    const sectorCard = document.getElementById('dash-sector-card');
    const topEl = document.getElementById('dash-sector-top');
    const subEl = document.getElementById('dash-sector-sub');
    const barsEl = document.getElementById('dash-sector-bars');
    const badgeEl = document.getElementById('dash-sector-badge');
    if (!sectorCard) return;
    const withSector = open.filter(t => t.sector && t.sector.trim());
    if (withSector.length === 0) { sectorCard.style.display = 'none'; return; }
    sectorCard.style.display = '';
    const sectorMap = {};
    withSector.forEach(t => {
      const s = t.sector.trim();
      if (!sectorMap[s]) sectorMap[s] = { count: 0, mtm: 0 };
      sectorMap[s].count++;
      sectorMap[s].mtm += (t.notionalPl || 0);
    });
    const total = withSector.length;
    const sorted = Object.entries(sectorMap).sort((a, b) => b[1].count - a[1].count);
    const [topName, topVal] = sorted[0];
    const topPct = Math.round(topVal.count / total * 100);
    if (topEl) { topEl.textContent = topName; topEl.style.color = topPct > 50 ? 'var(--red)' : topPct > 35 ? 'var(--amber)' : 'var(--green)'; }
    if (subEl) subEl.textContent = topPct + '% of open positions · ' + total + ' positions across ' + sorted.length + ' sector' + (sorted.length !== 1 ? 's' : '');
    if (barsEl) {
      barsEl.innerHTML = sorted.slice(0, 5).map(([s, v]) => {
        const pct = Math.round(v.count / total * 100);
        const barColor = pct > 50 ? 'var(--red)' : pct > 35 ? 'var(--amber)' : 'var(--accent)';
        const mtmSign = v.mtm >= 0 ? '+₹' : '-₹';
        const mtmFmt = mtmSign + Math.abs(Math.round(v.mtm)).toLocaleString('en-IN');
        return `<div>
          <div style="display:flex;justify-content:space-between;font-size:11px;margin-bottom:3px;gap:6px;flex-wrap:wrap">
            <span style="font-weight:600;flex-shrink:0">${s}</span>
            <span style="color:var(--text-muted);text-align:right">${v.count} pos · ${pct}% · MTM ${mtmFmt}</span>
          </div>
          <div style="height:5px;background:var(--surface2);border-radius:3px">
            <div style="width:${pct}%;height:100%;background:${barColor};border-radius:3px;transition:width 0.4s"></div>
          </div>
        </div>`;
      }).join('');
    }
    if (badgeEl) {
      if (topPct > 50) { badgeEl.className = 'stat-badge badge-red'; badgeEl.textContent = '⚠ ' + topName + ' is >50% of portfolio — if sector corrects, multiple stops hit simultaneously'; }
      else if (topPct > 35) { badgeEl.className = 'stat-badge badge-amber'; badgeEl.textContent = topName + ' at ' + topPct + '% — monitor sector news closely'; }
      else { badgeEl.className = 'stat-badge badge-green'; badgeEl.textContent = '✓ Diversified across ' + sorted.length + ' sectors — largest: ' + topName + ' at ' + topPct + '%'; }
    }
  })();

  // SST Alerts (hidden wrap — alerts shown via Positions tab instead)
  const alertsWrap = document.getElementById('alerts-wrap');
  if (alertsWrap) {
    const targetPct = cfg.targetPct || 7;
    const lockInPct = cfg.lockInPct || 6;
    const alerts = [];
    open.forEach(t => {
      if (t.plPct >= targetPct)
        alerts.push({ type:'green', groupKey:'target', icon:'🚀', title:`${t.stock}`, desc:`Up ${t.plPct.toFixed(1)}% — above ${targetPct}% target. Trail your SL up.` });
      else if (t.plPct >= lockInPct)
        alerts.push({ type:'amber', groupKey:'lockin', icon:'🟡', title:`${t.stock}`, desc:`Up ${t.plPct.toFixed(1)}% — at ${lockInPct}% lock-in zone. Trailing SL protecting profit.` });
      else if (t.plPct < 0)
        alerts.push({ type:'info', groupKey:'add', icon:'🔵', title:`${t.stock}`, desc:`Down ${Math.abs(t.plPct).toFixed(1)}%. Check 200+50 EMA. If above both, place GTT at 21DH ₹${t.twentyOneDayHigh ? t.twentyOneDayHigh.toLocaleString('en-IN') : '—'} for 50% add.` });
    });

    const groups = [
      { key:'target', icon:'🚀', label:'Trail SL Up — At Target (≥'+( cfg.targetPct||7)+'%)', color:'var(--green)', bg:'rgba(34,197,94,0.08)', countBg:'rgba(34,197,94,0.2)', autoOpen:true },
      { key:'lockin', icon:'🟡', label:'At Lock-in Zone ('+( cfg.lockInPct||6)+'%)',          color:'var(--amber)', bg:'var(--amber-soft)',       countBg:'rgba(245,158,11,0.2)', autoOpen:false },
      { key:'add',    icon:'🔵', label:'In Loss — Check EMAs to Add',                        color:'#60A5FA',      bg:'rgba(96,165,250,0.08)',    countBg:'rgba(96,165,250,0.2)', autoOpen:false },
    ];

      alertsWrap.innerHTML = groups.map(g => {
        const items = alerts.filter(a => a.groupKey === g.key);
        if (items.length === 0) return '';
        const headerId = 'ag-hdr-' + g.key;
        const bodyId   = 'ag-body-' + g.key;
        const isOpen   = g.autoOpen;
        const tbody = items.map(a => {
          const badge = g.key === 'target'
            ? `<span class="fno-badge" style="background:rgba(34,197,94,0.15);color:var(--green);border:1px solid rgba(34,197,94,.3)">🚀 Trail SL</span>`
            : g.key === 'lockin'
              ? `<span class="fno-badge" style="background:var(--amber-soft);color:var(--amber);border:1px solid rgba(245,158,11,.3)">🟡 Lock-in active</span>`
              : `<span class="fno-badge" style="background:rgba(96,165,250,0.15);color:#60A5FA;border:1px solid rgba(96,165,250,.3)">🔵 Check add</span>`;
          return `<tr style="cursor:pointer" onclick="showPage('positions',document.querySelectorAll('.nav-tab')[3])">
            <td><span class="stock-name">${a.title}</span></td>
            <td style="color:var(--text-secondary);font-size:11px">${a.desc}</td>
            <td>${badge}</td>
          </tr>`;
        }).join('');
        return `
          <div class="alert-group">
            <div class="alert-group-header ${isOpen ? 'open' : ''}" id="${headerId}"
                 style="background:${g.bg};color:${g.color}"
                 onclick="toggleAlertGroup('${g.key}')">
              <span>${g.icon}</span>
              <span style="flex:1;font-size:12px;font-weight:700">${g.label}</span>
              <span class="ag-count" style="background:${g.countBg};color:${g.color}">${items.length}</span>
              <span class="ag-chevron">▶</span>
            </div>
            <div class="alert-group-body ${isOpen ? 'open' : ''}" id="${bodyId}" style="padding:0">
              <div style="overflow-x:auto">
                <table class="trades-table" style="font-size:12px">
                  <thead><tr><th>Stock</th><th>Alert</th><th>Action</th></tr></thead>
                  <tbody>${tbody}</tbody>
                </table>
              </div>
            </div>
          </div>`;
      }).join('');
  }

  // Update legend target label
  const legEl = document.getElementById('dash-legend-target');
  if (legEl) legEl.textContent = cfg.targetPct || 7;

  // ── Dashboard Alert Strip (hidden per user preference) ───────────────────
  (function() {
    return; // hidden
    const strip = document.getElementById('dash-alert-strip');
    if (!strip || !open.length) return;
    const targetPct2 = cfg.targetPct || 7;
    const lockInPct2 = cfg.lockInPct || 6;
    const trailUp   = open.filter(t => (t.plPct||0) >= targetPct2);
    const lockin    = open.filter(t => (t.plPct||0) >= lockInPct2 && (t.plPct||0) < targetPct2);
    const addSig    = open.filter(t => (t.plPct||0) < 0 && (t.ema200 === true || String(t.ema200||'').toLowerCase() === 'true') && (t.ema50 === true || String(t.ema50||'').toLowerCase() === 'true'));
    const totalActions = trailUp.length + lockin.length + addSig.length;
    if (totalActions === 0) {
      strip.style.display = 'none';
      return;
    }
    strip.style.display = 'block';
    const pill = (emoji, label, n, bg, color) =>
      `<span style="display:inline-flex;align-items:center;gap:5px;padding:5px 12px;border-radius:20px;background:${bg};border:1px solid ${color}40;font-size:12px;font-weight:700;color:${color};white-space:nowrap">${emoji} ${n} ${label}</span>`;
    const chips = [
      trailUp.length ? pill('🚀', 'Trail SL Up', trailUp.length, 'rgba(34,197,94,0.10)', 'var(--green)') : '',
      lockin.length  ? pill('🟡', 'Lock-In Zone', lockin.length, 'rgba(245,158,11,0.10)', 'var(--amber)') : '',
      addSig.length  ? pill('🔵', 'Add Signal', addSig.length, 'rgba(96,165,250,0.10)', '#60A5FA') : '',
    ].filter(Boolean).join('');
    // Top 3 stocks needing the most urgent action
    const urgentStocks = [...trailUp, ...lockin].slice(0,4).map(t =>
      `<span style="font-size:11px;padding:2px 8px;border-radius:10px;background:var(--surface2);border:1px solid var(--border);color:var(--text-secondary);font-weight:600">${t.stock} <span style="color:${(t.plPct||0)>=0?'var(--green)':'var(--red)'}${(t.plPct||0)>=0?'':''}">${(t.plPct||0)>=0?'+':''}${(t.plPct||0).toFixed(1)}%</span></span>`
    ).join('');
    strip.innerHTML = `<div style="background:var(--surface);border:1px solid var(--border);border-radius:8px;padding:11px 14px">
      <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
        <span style="font-size:10px;font-weight:700;letter-spacing:.1em;text-transform:uppercase;color:var(--text-muted);margin-right:4px">Actions Today</span>
        ${chips}
      </div>
      ${urgentStocks ? `<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:8px">${urgentStocks}</div>` : ''}
    </div>`;
  })();

  // ── Re-entry Watchlist ──
  // Show stocks eligible for re-entry: closed > 6 days ago AND not currently open.
  // Groups all closed trades by stock, picks the most recent close per stock,
  // excludes stocks still held open, keeps only those where the cooldown has passed.
  (function() {
    try {
      // Stocks already in the sheet tracker (flag=NO, stock name filled, both dates blank)
      const trackedStocks = window._trackerStocks || new Set();

      const today = new Date();
      // Count trading days (Mon–Fri) between two dates
      const tradingDaysBetween = (from, to) => {
        let count = 0, d = new Date(from);
        d.setHours(0,0,0,0);
        const end = new Date(to); end.setHours(0,0,0,0);
        while (d < end) { d.setDate(d.getDate()+1); const w = d.getDay(); if (w!==0 && w!==6) count++; }
        return count;
      };
      const openStocks = new Set(open.map(t => (t.stock||'').toUpperCase().trim()));

      // Group closed trades by stock
      const byStock = {};
      closed.forEach(t => {
        const s = (t.stock||'').toUpperCase().trim();
        if (!s) return;
        if (!byStock[s]) byStock[s] = [];
        byStock[s].push(t);
      });

      // Build watchlist: one row per stock (exclude open positions AND already-tracked stocks)
      const watchlist = Object.entries(byStock)
        .filter(([stock]) => !openStocks.has(stock) && !trackedStocks.has(stock))
        .map(([stock, trades]) => {
          const withClose = trades.filter(t => t.closeDate);
          if (!withClose.length) return null;
          const sorted = [...withClose].sort((a,b) => parseDate(b.closeDate) - parseDate(a.closeDate));
          const last = sorted[0];
          const lastCloseD = parseDate(last.closeDate);
          if (isNaN(lastCloseD)) return null;
          const tradingDaysSince = tradingDaysBetween(lastCloseD, today);
          if (tradingDaysSince < 6) return null;
          const daysSince = tradingDaysSince;
          const wins = trades.filter(t => (t.finalPlPct||0) > 0).length;
          const losses = trades.filter(t => (t.finalPlPct||0) < 0).length;
          const totalPl = trades.reduce((s,t) => s + (t.finalPl||0), 0);
          return {
            stock: last.stock || stock,
            lastClose: last.closeDate,
            lastPlPct: last.finalPlPct,
            daysSince,
            count: trades.length,
            wins,
            losses,
            totalPl
          };
        })
        .filter(Boolean)
        .sort((a,b) => a.daysSince - b.daysSince);

      const card = document.getElementById('dash-reentry-card');
      const summary = document.getElementById('dash-reentry-summary');
      const tbody = document.getElementById('dash-reentry-tbody');

      if (card) card.style.display = 'block';

      if (summary) summary.textContent = watchlist.length
        ? `${watchlist.length} stock${watchlist.length===1?'':'s'} eligible for re-entry`
        : 'None — all stocks either open or within 6-day cooldown';

      const fmtD = s => {
        if (!s) return '—';
        const d = parseDate(s);
        if (isNaN(d)) return s;
        return d.getDate()+' '+['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][d.getMonth()];
      };
      const plClr = pct => pct > 0 ? 'var(--green)' : pct < 0 ? 'var(--red)' : 'var(--text-muted)';

      if (tbody) {
        if (watchlist.length === 0) {
          tbody.innerHTML = `<tr><td colspan="7" style="text-align:center;padding:14px;color:var(--text-muted);font-size:12px">No stocks eligible yet — all closed within last 6 days, currently open, or already in your sheet tracker</td></tr>`;
        } else {
          tbody.innerHTML = watchlist.map((r,i) => `
            <tr style="border-bottom:1px solid var(--border)">
              <td style="padding:8px 10px;font-size:12px;color:var(--text-muted)">${i+1}</td>
              <td style="padding:8px 10px;font-weight:700;font-size:13px">${r.stock}</td>
              <td style="padding:8px 10px;font-size:12px">${fmtD(r.lastClose)}</td>
              <td style="padding:8px 10px;font-size:12px;color:${r.daysSince <= 10 ? 'var(--green)' : 'var(--text-muted)'}">${r.daysSince} trading days</td>
              <td style="padding:8px 10px;font-size:12px;color:${plClr(r.lastPlPct||0)};font-weight:600">${r.lastPlPct!=null?(r.lastPlPct>=0?'+':'')+r.lastPlPct.toFixed(1)+'%':'—'}</td>
              <td style="padding:8px 10px;font-size:12px">${r.count}</td>
              <td style="padding:8px 10px;font-size:12px"><span style="color:var(--green)">${r.wins}W</span> / <span style="color:var(--red)">${r.losses}L</span></td>
            </tr>`).join('');
        }
      }
    } catch(e) { console.error('Re-entry watchlist error:', e); }
  })();

  // ── Average Down Watchlist ────────────────────────────────────────────────
  (function() {
    try {
      const fmtL = v => { const a=Math.abs(v); return (v<0?'-':'')+(a>=100000?'₹'+(a/100000).toFixed(2)+'L':a>=1000?'₹'+(a/1000).toFixed(1)+'k':'₹'+Math.round(a).toLocaleString('en-IN')); };
      // Add-On Watchlist: loss > -7% AND above both 200 EMA + 50 EMA
      // Rule: add 1/10 of that stock's qty — all eligible stocks get add-on, max 1 per stock per week
      const smaBool = v => v === true ? true : v === false ? false : null;
      const eligible = open
        .filter(t => (t.plPct || 0) < -7) // loss greater than -7%
        .filter(t => {
          const a200 = smaBool(t.ema200);
          const a50  = smaBool(t.ema50);
          if (a200 !== null && a50 !== null) return a200 && a50; // must be above both
          return true; // SMA unknown — show and let user check
        })
        .sort((a, b) => (a.plPct||0) - (b.plPct||0)); // worst first

      const tbody = document.getElementById('dash-avgdown-tbody');
      const summary = document.getElementById('dash-avgdown-summary');
      const card = document.getElementById('dash-avgdown-card');

      if (summary) {
        summary.textContent = eligible.length > 0
          ? `${eligible.length} position${eligible.length>1?'s':''} with loss >−7% · above 200 & 50 EMA · add 1/10 qty each`
          : 'No positions with loss >−7% above 200 & 50 EMA';
      }
      if (card) card.querySelector('.card').style.borderColor = eligible.length > 0 ? 'var(--amber)' : 'var(--border)';

      if (!tbody) return;
      if (!eligible.length) {
        tbody.innerHTML = '<tr><td colspan="8" style="padding:20px;text-align:center;color:var(--text-muted)">✓ No positions with loss >−7% above 200 & 50 EMA — no add-on signal</td></tr>';
        return;
      }

      const smaCell = v => {
        const b = smaBool(v);
        if (b === true)  return `<span style="color:var(--green);font-weight:700">✓ Above</span>`;
        if (b === false) return `<span style="color:var(--red);font-weight:700">✗ Below</span>`;
        return `<span style="color:var(--text-muted)">? Check</span>`;
      };

      tbody.innerHTML = eligible.map((t, i) => {
        const pl = t.plPct || 0;
        const invested = t.totalInvested || (t.qty && t.entryPrice ? t.qty * t.entryPrice : 0);
        const lossRs = t.notionalPl || (invested ? pl/100*invested : 0);
        const addQty = t.qty ? Math.ceil(t.qty / 10) : '—';
        const a200 = smaBool(t.ema200), a50 = smaBool(t.ema50);
        const bothAbove = a200 === true && a50 === true;
        return `<tr style="border-bottom:1px solid var(--border);${bothAbove?'background:rgba(251,191,36,0.05)':i%2===0?'':''}">
          <td style="padding:9px 14px;color:var(--text-muted);font-size:12px">${i+1}</td>
          <td style="padding:9px 14px;font-weight:700;font-size:13px">${t.stock}</td>
          <td style="padding:9px 14px;text-align:right;font-weight:800;color:var(--red)">${pl.toFixed(2)}%</td>
          <td style="padding:9px 14px;text-align:right;color:var(--red)">${lossRs ? fmtL(lossRs) : '—'}</td>
          <td style="padding:9px 14px;text-align:right;color:var(--text-muted)">${invested ? fmtL(invested) : '—'}</td>
          <td style="padding:9px 14px;text-align:right;font-weight:700;color:var(--amber)">${addQty} shares</td>
          <td style="padding:9px 14px;text-align:right">${smaCell(t.ema200)}</td>
          <td style="padding:9px 14px;text-align:right">${smaCell(t.ema50)}</td>
        </tr>`;
      }).join('');
    } catch(e) { console.error('Average down watchlist error:', e); }
  })();

  // Avg holding period — open positions
  try {
    const openAges = open.filter(t => parseInt(t.age||0) > 0).map(t => parseInt(t.age));
    const avgOpenHold = openAges.length > 0 ? Math.round(openAges.reduce((s,a)=>s+a,0)/openAges.length) : 0;
    const el1 = document.getElementById('dash-open-avg-hold');
    if (el1) el1.textContent = avgOpenHold > 0 ? avgOpenHold + 'd' : '—';
    const el1b = document.getElementById('dash-open-avg-hold-sys');
    if (el1b) el1b.textContent = avgOpenHold > 0 ? avgOpenHold + 'd' : '—';
  } catch(e) {}

  // Active deployed capital — sum of (entryPrice × qty) for all open positions
  try {
    const deployedRs = open.reduce((s, t) => {
      const ep = parseFloat(t.entryPrice || 0);
      const qty = parseFloat(t.qty || 0);
      return s + (ep * qty);
    }, 0);
    const dcEl = document.getElementById('dash-deployed-capital');
    const dcSub = document.getElementById('dash-deployed-capital-sub');
    if (dcEl) {
      if (deployedRs >= 1e7) dcEl.textContent = '₹' + (deployedRs/1e7).toFixed(2) + 'Cr';
      else if (deployedRs >= 1e5) dcEl.textContent = '₹' + (deployedRs/1e5).toFixed(1) + 'L';
      else if (deployedRs >= 1e3) dcEl.textContent = '₹' + (deployedRs/1e3).toFixed(1) + 'k';
      else dcEl.textContent = deployedRs > 0 ? '₹' + Math.round(deployedRs).toLocaleString('en-IN') : '—';
    }
    if (dcSub && open.length > 0) dcSub.textContent = open.length + ' positions';
  } catch(e) {}

  // Avg gain % of profitable open positions & avg loss % of losing open positions
  try {
    const openProfitable = open.filter(t => (t.plPct || 0) > 0);
    const openLosing     = open.filter(t => (t.plPct || 0) < 0);
    const avgGain = openProfitable.length > 0
      ? openProfitable.reduce((s,t) => s + (t.plPct||0), 0) / openProfitable.length : null;
    const avgLoss = openLosing.length > 0
      ? openLosing.reduce((s,t) => s + (t.plPct||0), 0) / openLosing.length : null;
    const gainEl    = document.getElementById('dash-open-avg-gain');
    const gainSubEl = document.getElementById('dash-open-avg-gain-sub');
    const lossEl    = document.getElementById('dash-open-avg-loss');
    const lossSubEl = document.getElementById('dash-open-avg-loss-sub');
    if (gainEl) gainEl.textContent = avgGain !== null ? '+' + avgGain.toFixed(1) + '%' : '—';
    if (gainSubEl) gainSubEl.textContent = openProfitable.length + ' profitable position' + (openProfitable.length !== 1 ? 's' : '');
    if (lossEl) lossEl.textContent = avgLoss !== null ? avgLoss.toFixed(1) + '%' : '—';
    if (lossSubEl) lossSubEl.textContent = openLosing.length + ' losing position' + (openLosing.length !== 1 ? 's' : '');

    // Best and worst single open position by plPct
    const sorted = [...open].filter(t => t.plPct != null).sort((a,b) => (b.plPct||0) - (a.plPct||0));
    const best  = sorted[0];
    const worst = sorted[sorted.length - 1];
    const bestEl  = document.getElementById('dash-open-best-pct');
    const bestSt  = document.getElementById('dash-open-best-stock');
    const worstEl = document.getElementById('dash-open-worst-pct');
    const worstSt = document.getElementById('dash-open-worst-stock');
    if (bestEl)  bestEl.textContent  = best  ? '+' + (best.plPct||0).toFixed(1)  + '%' : '—';
    if (bestSt)  bestSt.textContent  = best  ? best.stock  : '';
    if (worstEl) worstEl.textContent = worst ? (worst.plPct||0).toFixed(1) + '%' : '—';
    if (worstSt) worstSt.textContent = worst ? worst.stock : '';
  } catch(e) {}

  // Loss distribution buckets
  try {
    const buckets = [
      { label: '0% to −1%',   min: -1,   max: 0   },
      { label: '−1% to −5%',  min: -5,   max: -1  },
      { label: '−5% to −10%', min: -10,  max: -5  },
      { label: '−10% to −20%',min: -20,  max: -10 },
      { label: '−20% to −30%',min: -30,  max: -20 },
      { label: 'Below −30%',  min: -Infinity, max: -30 },
    ];
    const fmtRsShort = v => v >= 1e5 ? '₹'+(v/1e5).toFixed(1)+'L' : v >= 1e3 ? '₹'+(v/1e3).toFixed(1)+'k' : '₹'+Math.round(v);
    const losers = open.filter(t => (t.plPct||0) < 0);
    const container = document.getElementById('dash-loss-buckets-tbody');
    if (container) {
      const bucketData = buckets.map(b => {
        const group = losers.filter(t => (t.plPct||0) > b.min && (t.plPct||0) <= b.max);
        const capital = group.reduce((s,t) => s + (t.entryPrice||0)*(t.qty||0), 0);
        const mtmLoss = group.reduce((s,t) => s + (t.notionalPl||0), 0);
        const avgAge = group.length > 0 ? Math.round(group.reduce((s,t) => s + parseInt(t.age||0), 0) / group.length) : 0;
        return { ...b, count: group.length, capital, mtmLoss, avgAge };
      }).filter(b => b.count > 0);

      if (bucketData.length === 0) {
        container.innerHTML = '<div style="color:var(--green);font-size:12px;font-weight:600;padding:4px 0">✓ No positions in loss</div>';
      } else {
        const maxCapital = Math.max(...bucketData.map(b => b.capital), 1);
        const totalLoss  = bucketData.reduce((s,b) => s + Math.abs(b.mtmLoss), 0);
        // depth colours: mild amber → deeper red
        const depthColors = ['#f59e0b','#ef8c34','#ef6534','#ef4444','#dc2626','#991b1b'];
        container.innerHTML = bucketData.map((b, i) => {
          const barPct  = Math.round(b.capital / maxCapital * 100);
          const lossPct = totalLoss > 0 ? (Math.abs(b.mtmLoss) / totalLoss * 100).toFixed(0) : 0;
          const color   = depthColors[Math.min(i, depthColors.length - 1)];
          return `<div style="padding:8px 10px;border-radius:8px;background:var(--surface2);border-left:3px solid ${color}">
            <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:5px">
              <span style="font-size:11px;font-weight:700;color:${color}">${b.label}</span>
              <span style="font-size:16px;font-weight:900;color:${color}">−${b.mtmLoss < 0 ? fmtRsShort(Math.abs(b.mtmLoss)) : '—'}</span>
            </div>
            <div style="display:flex;gap:12px;margin-bottom:5px;font-size:10px;color:var(--text-muted)">
              <span><b style="color:var(--text-secondary)">${b.count}</b> positions</span>
              <span><b style="color:var(--text-secondary)">${b.capital > 0 ? fmtRsShort(b.capital) : '—'}</b> deployed</span>
              ${b.avgAge > 0 ? `<span><b style="color:var(--text-secondary)">${b.avgAge}d</b> avg hold</span>` : ''}
              <span style="margin-left:auto;color:var(--text-muted)">${lossPct}% of total loss</span>
            </div>
            <div style="position:relative;height:4px;background:var(--border);border-radius:2px;overflow:hidden">
              <div style="position:absolute;left:0;top:0;height:100%;width:${barPct}%;background:${color};border-radius:2px;opacity:0.9"></div>
            </div>
          </div>`;
        }).join('');
        // Summary footer
        const totalCapital = bucketData.reduce((s,b) => s + b.capital, 0);
        container.innerHTML += `<div style="margin-top:6px;padding-top:6px;border-top:1px solid var(--border);display:flex;justify-content:space-between;font-size:10px;color:var(--text-muted)">
          <span>${losers.length} positions in loss · ${fmtRsShort(totalCapital)} deployed</span>
          <span style="font-weight:700;color:var(--red)">Total MTM −${fmtRsShort(totalLoss)}</span>
        </div>`;
      }
    }
  } catch(e) {}

  // Avg holding period — closed positions (winners vs losers split)
  try {
    const cwAge = closed.filter(t => parseInt(t.age||0) > 0);
    const avgClosed = cwAge.length > 0 ? Math.round(cwAge.reduce((s,t)=>s+parseInt(t.age||0),0)/cwAge.length) : 0;
    const winH = cwAge.filter(t => (t.finalPl||0) > 0);
    const lossH = cwAge.filter(t => (t.finalPl||0) <= 0);
    const avgWH = winH.length > 0 ? Math.round(winH.reduce((s,t)=>s+parseInt(t.age||0),0)/winH.length) : 0;
    const avgLH = lossH.length > 0 ? Math.round(lossH.reduce((s,t)=>s+parseInt(t.age||0),0)/lossH.length) : 0;
    const el2 = document.getElementById('dash-closed-avg-hold');
    if (el2) el2.textContent = avgClosed > 0 ? avgClosed + 'd' : '—';
    const el3 = document.getElementById('dash-closed-hold-split');
    if (el3) el3.textContent = avgWH > 0 ? `W: ${avgWH}d · L: ${avgLH}d` : '';
  } catch(e) {}

  // Top 10 stocks by cumulative realised profit
  try {
    const stockMap = {};
    (closed||[]).forEach(t => {
      if (!t.stock) return;
      if (!stockMap[t.stock]) stockMap[t.stock] = { pl: 0, trades: 0, wins: 0, plPcts: [] };
      stockMap[t.stock].pl += (t.finalPl || 0);
      stockMap[t.stock].trades++;
      if ((t.finalPl || 0) > 0) { stockMap[t.stock].wins++; stockMap[t.stock].plPcts.push(t.finalPlPct || 0); }
    });
    const top10 = Object.entries(stockMap)
      .filter(([, s]) => s.pl > 0)
      .sort((a, b) => b[1].pl - a[1].pl)
      .slice(0, 10);
    const top10tbody = document.getElementById('dash-top10-tbody');
    if (top10tbody) {
      if (top10.length === 0) {
        top10tbody.innerHTML = '<tr><td colspan="5" style="padding:16px;text-align:center;color:var(--text-muted)">No profitable stocks yet</td></tr>';
      } else {
        top10tbody.innerHTML = top10.map(([stock, s], i) => {
          const wr = Math.round(s.wins / s.trades * 100);
          const wrColor = wr >= 70 ? 'var(--green)' : wr >= 50 ? 'var(--amber)' : 'var(--red)';
          const bar = Math.round((s.pl / top10[0][1].pl) * 100);
          return `<tr style="border-bottom:1px solid var(--border)">
            <td style="padding:9px 14px;color:var(--text-muted);font-size:11px;font-weight:600">${i+1}</td>
            <td style="padding:9px 14px">
              <div style="font-weight:700;font-size:13px">${stock}</div>
              <div style="height:3px;background:var(--surface2);border-radius:2px;margin-top:4px;width:100%"><div style="height:100%;background:var(--green);border-radius:2px;width:${bar}%"></div></div>
            </td>
            <td style="padding:9px 14px;text-align:right;font-weight:800;font-size:14px;color:var(--green)">₹${Math.round(s.pl).toLocaleString('en-IN')}</td>
            <td style="padding:9px 14px;text-align:right;font-size:12px;color:var(--text-muted)">${s.trades} trade${s.trades>1?'s':''}</td>
            <td style="padding:9px 14px;text-align:right;font-weight:700;color:${wrColor}">${wr}%</td>
          </tr>`;
        }).join('');
      }
    }
  } catch(e) { console.warn('top10 error', e); }

  // ── GTT Price Calculator ───────────────────────────────────────────────────
  try {
    const lockIn = cfg.lockInPct || 6;
    const trail  = cfg.targetPct || 7;
    const gttStocks = open
      .filter(t => (t.plPct||0) >= lockIn && t.cmp > 0 && t.entryPrice > 0)
      .sort((a,b) => (b.plPct||0) - (a.plPct||0));
    const calcTbody = document.getElementById('dash-gtt-calc-tbody');
    const calcCard  = document.getElementById('dash-gtt-calc-card');
    if (calcCard) calcCard.style.display = gttStocks.length > 0 ? '' : 'none';
    if (calcTbody) {
      if (gttStocks.length === 0) {
        calcTbody.innerHTML = '<tr><td colspan="6" style="padding:16px;text-align:center;color:var(--text-muted)">No positions at trail-up level</td></tr>';
      } else {
        calcTbody.innerHTML = gttStocks.map(t => {
          const atTarget = (t.plPct||0) >= trail;
          // At target (≥7%): trail at 6% below CMP to lock in profit above entry
          // At lock-in (6–7%): set GTT at entry price (breakeven protection)
          const gttPrice = atTarget
            ? Math.round(t.cmp * (1 - lockIn/100) * 100) / 100
            : Math.round(t.entryPrice * 100) / 100;
          const protectsPct = atTarget
            ? ((gttPrice - t.entryPrice) / t.entryPrice * 100).toFixed(1)
            : '0.0';
          const protectsColor = parseFloat(protectsPct) > 0 ? 'var(--green)' : 'var(--text-muted)';
          const badge = atTarget
            ? `<span style="font-size:10px;padding:1px 6px;border-radius:8px;background:rgba(34,197,94,0.15);color:var(--green);font-weight:700">Trail</span>`
            : `<span style="font-size:10px;padding:1px 6px;border-radius:8px;background:rgba(245,158,11,0.15);color:var(--amber);font-weight:700">BE</span>`;
          return `<tr style="border-bottom:1px solid var(--border)">
            <td style="padding:9px 14px;font-weight:700">${t.stock} ${badge}</td>
            <td style="padding:9px 14px;text-align:right;color:var(--green);font-weight:700">+${(t.plPct||0).toFixed(1)}%</td>
            <td style="padding:9px 14px;text-align:right">₹${t.cmp.toLocaleString('en-IN',{maximumFractionDigits:1})}</td>
            <td style="padding:9px 14px;text-align:right;color:var(--text-muted)">₹${t.entryPrice.toLocaleString('en-IN',{maximumFractionDigits:1})}</td>
            <td style="padding:9px 14px;text-align:right;font-weight:800;font-size:14px;color:var(--accent)">₹${gttPrice.toLocaleString('en-IN',{maximumFractionDigits:2})}</td>
            <td style="padding:9px 14px;text-align:right;font-weight:700;color:${protectsColor}">+${protectsPct}%</td>
          </tr>`;
        }).join('');
      }
    }
  } catch(e) { console.warn('gtt-calc error', e); }

  // ── Capital Concentration ──────────────────────────────────────────────────
  try {
    const totalDeployed = open.reduce((s,t) => s + (t.entryPrice||0)*(t.qty||0), 0);
    const ranked = [...open]
      .filter(t => t.entryPrice > 0 && t.qty > 0)
      .map(t => ({ stock: t.stock, capital: t.entryPrice * t.qty, plPct: t.plPct||0 }))
      .sort((a,b) => b.capital - a.capital)
      .slice(0, 10);
    const concList = document.getElementById('dash-concentration-list');
    if (concList && ranked.length > 0) {
      const maxCap = ranked[0].capital;
      concList.innerHTML = ranked.map((r, i) => {
        const pct = totalDeployed > 0 ? (r.capital / totalDeployed * 100) : 0;
        const barW = maxCap > 0 ? (r.capital / maxCap * 100) : 0;
        const plColor = r.plPct >= 0 ? 'var(--green)' : 'var(--red)';
        const barColor = r.plPct >= 0 ? 'var(--green)' : 'var(--red)';
        const capFmt = r.capital >= 1e5 ? '₹'+(r.capital/1e5).toFixed(1)+'L' : '₹'+(r.capital/1e3).toFixed(1)+'k';
        return `<div style="display:grid;grid-template-columns:16px 90px 1fr 60px 55px;align-items:center;gap:8px">
          <span style="font-size:10px;color:var(--text-muted);font-weight:600">${i+1}</span>
          <span style="font-weight:700;font-size:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${r.stock}</span>
          <div style="height:6px;background:var(--surface2);border-radius:3px;overflow:hidden">
            <div style="width:${barW.toFixed(0)}%;height:100%;background:${barColor};border-radius:3px;opacity:0.7"></div>
          </div>
          <span style="font-size:11px;color:var(--text-muted);text-align:right">${capFmt}</span>
          <span style="font-size:11px;font-weight:700;color:${plColor};text-align:right">${r.plPct>=0?'+':''}${r.plPct.toFixed(1)}%</span>
        </div>`;
      }).join('');
      // Summary line
      const top3pct = ranked.slice(0,3).reduce((s,r) => s + (totalDeployed>0 ? r.capital/totalDeployed*100 : 0), 0);
      const summary = document.createElement('div');
      summary.style.cssText = 'margin-top:10px;padding-top:8px;border-top:1px solid var(--border);font-size:11px;color:var(--text-muted)';
      summary.textContent = `Top 3 positions = ${top3pct.toFixed(1)}% of deployed capital · ${ranked.length} shown of ${open.length} total`;
      concList.appendChild(summary);
    }
  } catch(e) { console.warn('concentration error', e); }

  renderDashCalendar(closed);
  renderPortfolioHeatMap(open);
  renderMomentumStrip(closed);
  renderStuckPositions(open, initialCapital);
  // renderGttMaintenance(open); // hidden per user preference
  renderDashCharts(open, closed, cfg, portfolioValue, initialCapital);
}

// ── DASHBOARD EQUITY CURVE ───────────────────────────────────────────────────
window._dashEqMode  = '₹';
window._dashEqDDOn  = false;
window._dashEqMonth = 'all';

function renderDashEquity(closed, initialCapital, open) {
  if (!closed || !closed.length || !window.ApexCharts) return;
  window._dashEqSorted = [...closed].filter(t => t.closeDate).sort((a,b) => parseDate(a.closeDate)-parseDate(b.closeDate));
  window._dashEqOpen   = open || [];
  window._dashEqCap    = initialCapital || 0;

  // Build month pills
  const eqMonths = [...new Set(window._dashEqSorted.map(t => {
    const d = parseDate(t.closeDate); if (isNaN(d)) return null;
    return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0');
  }).filter(Boolean))].sort();
  const pillsEl = document.getElementById('dash-eq-month-pills');
  if (pillsEl) {
    pillsEl.innerHTML = '<button class="eq-pill active" onclick="filterDashEqMonth(this,\'all\')">All</button>';
    const MN = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    eqMonths.forEach(m => {
      const [y, mo] = m.split('-');
      const btn = document.createElement('button');
      btn.className = 'eq-pill';
      btn.textContent = MN[parseInt(mo)-1] + ' ' + y.slice(2);
      btn.setAttribute('data-month', m);
      btn.onclick = function() { filterDashEqMonth(this, m); };
      pillsEl.appendChild(btn);
    });
  }
  // Sync button labels
  const modeBtn = document.getElementById('dash-eq-mode-toggle');
  const ddBtn   = document.getElementById('dash-eq-dd-toggle');
  if (modeBtn) { const isAbs = window._dashEqMode === '₹'; modeBtn.textContent = isAbs ? '₹ Absolute' : '% Return'; modeBtn.style.background = isAbs ? 'rgba(99,102,241,0.15)' : ''; modeBtn.style.borderColor = isAbs ? 'var(--accent)' : ''; modeBtn.style.color = isAbs ? 'var(--accent)' : ''; }
  if (ddBtn)   { ddBtn.textContent = window._dashEqDDOn ? '■ DD ON' : '▶ DD OFF'; }

  _renderDashEqChart();
}

function _renderDashEqChart() {
  const c = chartColors();
  const allTrades = window._dashEqSorted || [];
  const cap       = window._dashEqCap    || 0;
  const openArr   = window._dashEqOpen   || [];
  const month     = window._dashEqMonth  || 'all';
  const isAbsMode = window._dashEqMode   === '₹';
  const ddOn      = window._dashEqDDOn;
  const amberColor = '#F6AD55';

  if (!allTrades.length) {
    const eqEl = document.getElementById('dash-equity-mini');
    if (eqEl) eqEl.innerHTML = '<div style="height:260px;display:flex;align-items:center;justify-content:center;color:var(--text-muted);font-size:13px">No closed trades yet — equity curve will appear after your first exit</div>';
    return;
  }

  let displayTrades, startEq;
  if (month === 'all') {
    displayTrades = allTrades; startEq = cap;
  } else {
    const [fy, fm] = month.split('-').map(Number);
    const before = allTrades.filter(t => { const d = parseDate(t.closeDate); return d.getFullYear() < fy || (d.getFullYear() === fy && d.getMonth()+1 < fm); });
    startEq = cap + before.reduce((s,t) => s+t.finalPl, 0);
    displayTrades = allTrades.filter(t => { const d = parseDate(t.closeDate); return d.getFullYear() === fy && d.getMonth()+1 === fm; });
  }

  // Aggregate trades by date — one point per unique close date
  let runEq = startEq, peak = month === 'all' ? cap : startEq;
  const byDate = {};
  displayTrades.forEach(t => {
    const d = t.closeDate || 'Unknown';
    if (!byDate[d]) byDate[d] = { pl: 0, stocks: [] };
    byDate[d].pl += t.finalPl || 0;
    byDate[d].stocks.push(t.stock + (t.finalPl>=0?' +':' -') + '₹' + Math.abs(Math.round(t.finalPl||0)).toLocaleString('en-IN'));
  });
  const retData = [], ddData = [], labels = [], tradeLabels = [];
  Object.keys(byDate).sort((a,b) => parseDate(a)-parseDate(b)).forEach(date => {
    runEq += byDate[date].pl; if (runEq > peak) peak = runEq;
    const ret = cap > 0 ? (runEq - cap) / cap * 100 : 0;
    retData.push(isAbsMode ? parseFloat(runEq.toFixed(0)) : parseFloat(ret.toFixed(4)));
    ddData.push(parseFloat(((runEq - peak) / peak * 100).toFixed(4)));
    labels.push(date);
    tradeLabels.push(byDate[date].stocks.join(', ') + ' · ' + date);
  });

  // Today dashed amber series
  const totalUnrealised = openArr.reduce((s,t) => s+(t.notionalPl||0), 0);
  const todayData = retData.map(() => null);
  let todayTooltipLabel = '';
  if (month === 'all' && totalUnrealised !== 0) {
    todayData[todayData.length-1] = retData[retData.length-1];
    const combinedEq = runEq + totalUnrealised;
    todayData.push(isAbsMode ? parseFloat(combinedEq.toFixed(0)) : parseFloat(((combinedEq-cap)/cap*100).toFixed(4)));
    retData.push(null); labels.push('Today');
    todayTooltipLabel = 'Open MTM · ' + (totalUnrealised>=0?'+':'-') + '₹' + Math.abs(Math.round(totalUnrealised)).toLocaleString('en-IN');
    tradeLabels.push(todayTooltipLabel);
  }
  const hasTodaySeries = todayData.some(v => v !== null);

  // Use all unique dates as x-axis labels (already deduplicated by aggregation)
  const sparseLabels = labels.slice();

  const validRet = retData.filter(v=>v!=null);
  const retMin = validRet.length ? Math.min(...validRet) : 0;
  const retMax = validRet.length ? Math.max(...validRet) : 1;
  const retRange = (retMax-retMin)||1;
  const allNegative = retMax<=0;
  const lineColor = allNegative ? c.red : c.green;

  if (window._dashEqInst) { try { window._dashEqInst.destroy(); } catch(e){} }
  if (window._dashDDInst) { try { window._dashDDInst.destroy(); } catch(e){} }

  const eqEl = document.getElementById('dash-equity-mini');
  const ddEl = document.getElementById('dash-eq-drawdown');
  if (!eqEl) return;

  // Y-axis formatter — compact and readable
  const yFmt = v => {
    if (v==null) return '';
    if (isAbsMode) {
      const lac = 100000;
      if (Math.abs(v) >= lac) return '₹'+(v/lac).toFixed(1)+'L';
      if (Math.abs(v) >= 1000) return '₹'+(v/1000).toFixed(0)+'k';
      return '₹'+Math.round(v);
    }
    const decimals = retRange < 0.5 ? 3 : retRange < 5 ? 2 : 1;
    return (v>=0?'+':'')+v.toFixed(decimals)+'%';
  };

  const series = [{ name:'Portfolio', data: retData }];
  if (hasTodaySeries) series.push({ name:'With open positions', data: todayData });

  // Sparse x-axis: show at most 8 labels spread evenly
  const xLabels = sparseLabels.map((l,i) => {
    if (!l) return '';
    // Format: "Aug 26" style
    const d = parseDate(l);
    if (isNaN(d) || l==='Today') return l;
    const MN = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    return MN[d.getMonth()]+' '+String(d.getFullYear()).slice(2);
  });
  // Keep at most 8 visible labels spread evenly
  const visibleCount = xLabels.filter(Boolean).length;
  if (visibleCount > 8) {
    const idxs = xLabels.map((l,i)=>l?i:-1).filter(i=>i>=0);
    const keep = new Set(idxs.filter((_,i)=>i%(Math.ceil(idxs.length/8))===0||i===idxs.length-1));
    xLabels.forEach((l,i)=>{ if(l && !keep.has(i)) xLabels[i]=''; });
  }

  window._dashEqInst = new ApexCharts(eqEl, {
    chart: { type:'area', height:260, toolbar:{show:false}, background:'transparent', animations:{enabled:false}, zoom:{enabled:false}, sparkline:{enabled:false} },
    series,
    grid: { borderColor: c.border||'rgba(255,255,255,0.06)', strokeDashArray:3, yaxis:{lines:{show:true}}, xaxis:{lines:{show:false}}, padding:{left:0,right:4} },
    xaxis: {
      categories: xLabels,
      labels:{ style:{colors:c.text,fontSize:'11px'}, rotate:0, hideOverlappingLabels:true },
      axisBorder:{show:false}, axisTicks:{show:false}
    },
    yaxis: { tickAmount:5, forceNiceScale:true, labels:{ style:{colors:c.text,fontSize:'11px'}, formatter: yFmt }, opposite:false },
    colors: hasTodaySeries ? [lineColor, amberColor] : [lineColor],
    fill: {
      type:'gradient',
      gradient:{ type:'vertical', opacityFrom:0.2, opacityTo:0.01, stops:[0,100] }
    },
    stroke: { curve:'smooth', width: hasTodaySeries?[2,1.5]:[2], dashArray: hasTodaySeries?[0,5]:[0] },
    dataLabels: { enabled:false },
    markers: { size:0, hover:{size:4} },
    tooltip: {
      theme: document.documentElement.getAttribute('data-theme')==='dark'?'dark':'light',
      custom:({seriesIndex,dataPointIndex}) => {
        const isToday = seriesIndex===1;
        const val = isToday ? todayData[dataPointIndex] : retData[dataPointIndex];
        if (val==null) return '';
        const label = isToday ? todayTooltipLabel : (tradeLabels[dataPointIndex]||'');
        const col = isToday ? amberColor : (val>=0?'var(--green)':'var(--red)');
        const valStr = isAbsMode
          ? '₹'+Math.round(val).toLocaleString('en-IN')+' ('+(cap>0?((val-cap)/cap*100).toFixed(2):0)+'%)'
          : (val>=0?'+':'')+val.toFixed(2)+'%';
        return `<div style="padding:8px 12px;font-size:12px;background:var(--surface);border:1px solid var(--border);border-radius:8px">
          <div style="color:${col};font-weight:700;font-size:13px">${valStr}</div>
          <div style="color:var(--text-muted);font-size:11px;margin-top:2px">${label}</div>
        </div>`;
      }
    },
    legend: { show: hasTodaySeries, position:'top', horizontalAlign:'right', labels:{colors:c.text}, markers:{fillColors:[lineColor, amberColor]} },
  });
  window._dashEqInst.render();

  if (ddOn && ddEl && ddData.length) {
    const maxDD = Math.min(...ddData);
    const ddDecimals = Math.abs(maxDD) < 1 ? 2 : 1;
    const ddFmt = v => v === 0 ? '0%' : v.toFixed(ddDecimals) + '%';
    ddEl.style.height = '100px'; ddEl.style.marginTop = '4px';
    // Simple label above chart instead of crowded annotation
    ddEl.setAttribute('data-maxdd', 'Max drawdown: ' + maxDD.toFixed(ddDecimals) + '%');
    window._dashDDInst = new ApexCharts(ddEl, {
      chart:{ type:'area', height:100, toolbar:{show:false}, background:'transparent', animations:{enabled:false}, sparkline:{enabled:false} },
      series:[{name:'Drawdown', data:ddData}],
      grid:{ show:false },
      xaxis:{ categories:sparseLabels, labels:{style:{colors:c.text,fontSize:'10px'},rotate:0,hideOverlappingLabels:true}, axisBorder:{show:false}, axisTicks:{show:false} },
      yaxis:{ tickAmount:3, max:0, min: Math.min(maxDD * 1.3, maxDD - 0.05), labels:{style:{colors:c.text,fontSize:'10px'}, formatter: ddFmt} },
      colors:[c.red], fill:{type:'gradient',gradient:{shadeIntensity:1,opacityFrom:0.4,opacityTo:0.02}},
      stroke:{curve:'smooth',width:2}, dataLabels:{enabled:false}, markers:{size:0},
      tooltip:{ theme:document.documentElement.getAttribute('data-theme')==='dark'?'dark':'light', y:{formatter: v => v.toFixed(ddDecimals)+'% drawdown'} },
      annotations:{yaxis:[{y:maxDD, borderColor:'rgba(239,68,68,0.5)', strokeDashArray:4, label:{text:'Max '+maxDD.toFixed(ddDecimals)+'%', style:{color:c.red,fontSize:'9px',background:'transparent',padding:{top:0,bottom:0,left:4,right:4}}}}]},
    });
    window._dashDDInst.render();
  } else if (ddEl) { ddEl.style.height='0'; ddEl.style.marginTop='0'; }
}

function filterDashEqMonth(btn, month) {
  window._dashEqMonth = month;
  document.querySelectorAll('#dash-eq-month-pills .eq-pill').forEach(b => b.classList.remove('active'));
  if (btn) btn.classList.add('active');
  _renderDashEqChart();
}
function toggleTop10() {
  const body = document.getElementById('dash-top10-body');
  const chevron = document.getElementById('dash-top10-chevron');
  if (!body) return;
  const open = body.style.display === 'none';
  body.style.display = open ? '' : 'none';
  if (chevron) chevron.textContent = open ? '▲' : '▼';
}
function toggleHeatmap() {
  const body = document.getElementById('dash-heatmap-body');
  const chevron = document.getElementById('dash-heatmap-chevron');
  if (!body) return;
  const open = body.style.display === 'none';
  body.style.display = open ? '' : 'none';
  if (chevron) chevron.textContent = open ? '▲' : '▼';
}
function toggleAvgDown() {
  const body = document.getElementById('dash-avgdown-body');
  const icon = document.getElementById('dash-avgdown-toggle-icon');
  if (!body) return;
  const open = body.style.display === 'none';
  body.style.display = open ? '' : 'none';
  if (icon) icon.textContent = open ? '▼' : '▶';
}
function toggleLongLoss() {
  const body = document.getElementById('dash-long-loss-body');
  const chevron = document.getElementById('dash-long-loss-chevron');
  if (!body) return;
  const open = body.style.display === 'none';
  body.style.display = open ? '' : 'none';
  if (chevron) chevron.textContent = open ? '▼' : '▶';
}
function toggleStuckList(btn) {
  const body = document.getElementById('dash-stuck-buckets');
  if (!body) return;
  const opening = body.style.display === 'none';
  body.style.display = opening ? 'flex' : 'none';
  if (btn) btn.textContent = opening ? '▲ Hide positions' : '▼ Show positions by bucket';
}
function toggleBelow200() {
  const body = document.getElementById('dash-below200-body');
  const chevron = document.getElementById('dash-below200-chevron');
  if (!body) return;
  const open = body.style.display === 'none';
  body.style.display = open ? '' : 'none';
  if (chevron) chevron.textContent = open ? '▲' : '▼';
}
function toggleGttCalc() {
  const body = document.getElementById('dash-gtt-calc-body');
  const chevron = document.getElementById('dash-gtt-calc-chevron');
  if (!body) return;
  const opening = body.style.display === 'none';
  body.style.display = opening ? '' : 'none';
  if (chevron) chevron.textContent = opening ? '▲' : '▼';
}
function toggleConcentration() {
  const body = document.getElementById('dash-concentration-body');
  const chevron = document.getElementById('dash-concentration-chevron');
  if (!body) return;
  const opening = body.style.display === 'none';
  body.style.display = opening ? '' : 'none';
  if (chevron) chevron.textContent = opening ? '▲' : '▼';
}
function toggleReentryList() {
  const list = document.getElementById('dash-reentry-list');
  const icon = document.getElementById('dash-reentry-toggle-icon');
  if (!list) return;
  const open = list.style.display === 'none';
  list.style.display = open ? 'block' : 'none';
  if (icon) icon.textContent = open ? '▼ Hide' : '▶ Show';
}
function toggleDashEqMode() {
  window._dashEqMode = window._dashEqMode === '%' ? '₹' : '%';
  const btn = document.getElementById('dash-eq-mode-toggle');
  const isAbs = window._dashEqMode === '₹';
  if (btn) { btn.textContent = isAbs?'₹ Absolute':'% Return'; btn.style.background=isAbs?'rgba(99,102,241,0.15)':''; btn.style.borderColor=isAbs?'var(--accent)':''; btn.style.color=isAbs?'var(--accent)':''; }
  _renderDashEqChart();
}
function toggleDashEqDD() {
  window._dashEqDDOn = !window._dashEqDDOn;
  const btn = document.getElementById('dash-eq-dd-toggle');
  if (btn) { btn.textContent = window._dashEqDDOn?'■ DD ON':'▶ DD OFF'; btn.style.background=window._dashEqDDOn?'rgba(239,68,68,0.12)':''; btn.style.borderColor=window._dashEqDDOn?'var(--red)':''; btn.style.color=window._dashEqDDOn?'var(--red)':''; }
  _renderDashEqChart();
}

// ── DASHBOARD CHARTS ─────────────────────────────────────────────────────────
const _dashCharts = {};
function renderDashCharts(open, closed, cfg, portfolioValue, initialCapital) {
  if (!window.ApexCharts) return;
  const isDark    = document.documentElement.getAttribute('data-theme') === 'dark';
  const textClr   = isDark ? '#A0AEC0' : '#64748B';
  const gridClr   = isDark ? '#2A3347' : '#E2E8F0';
  const targetPct = cfg.targetPct || 7;
  const lockInPct = cfg.lockInPct || 6;

  // ── Dashboard Equity Curve (full, mirrors Performance tab) ──────────────
  renderDashEquity(closed, initialCapital, open);

  // ── Chart 1: P&L Distribution Histogram (open unrealised + closed final) ─
  try {
    if (_dashCharts.dist) { _dashCharts.dist.destroy(); delete _dashCharts.dist; }
    // Find actual max plPct across open positions to auto-scale buckets
    const maxPlPct = Math.max(...open.map(t => t.plPct||0), targetPct + 5);
    const highBuckets = [];
    let b = targetPct;
    const step = maxPlPct > 40 ? 10 : maxPlPct > 20 ? 5 : 3;
    while (b < maxPlPct) {
      const next = b + step;
      highBuckets.push({ label: `${b}% to ${next}%`, color:'#10B981', min:b, max:next });
      b = next;
    }
    highBuckets.push({ label: `≥ ${b}%`, color:'#059669', min:b, max:Infinity });
    const buckets = [
      { label: '< −10%',                              color:'#EF4444', min:-Infinity, max:-10 },
      { label: '−10% to −5%',                         color:'#F87171', min:-10,       max:-5  },
      { label: '−5% to 0%',                           color:'#FCA5A5', min:-5,        max:0   },
      { label: '0% to 3%',                            color:'#6EE7B7', min:0,         max:3   },
      { label: `3% to ${lockInPct}%`,                 color:'#34D399', min:3,         max:lockInPct },
      { label: `${lockInPct}% to ${targetPct}%`,      color:'#FBBF24', min:lockInPct, max:targetPct },
      ...highBuckets,
    ];
    // Open: use computed plPct (CMP vs entry). Closed: use finalPlPct.
    const openCounts   = buckets.map(b => open.filter(t => { const p=t.plPct||0; return p>=b.min && p<b.max; }).length);
    const closedCounts = buckets.map(b => closed.filter(t => { const p=t.finalPlPct||0; return p>=b.min && p<b.max; }).length);
    const distEl = document.getElementById('dash-pl-chart');
    if (distEl) {
      // Manual log transform: log10(n+1) so 0 stays 0, 1→0.3, 10→1, 100→2
      const logOpen   = openCounts.map(n => parseFloat(Math.log10(n + 1).toFixed(4)));
      const logClosed = closedCounts.map(n => parseFloat(Math.log10(n + 1).toFixed(4)));
      // Build y-axis tick labels at round powers (0,1,2,5,10,20,50,100)
      const allMax = Math.max(...openCounts, ...closedCounts, 1);
      const ticksReal = [0,1,2,5,10,20,50,100].filter(t => t <= allMax + 1);
      if (!ticksReal.includes(allMax)) ticksReal.push(allMax);
      _dashCharts.dist = new ApexCharts(distEl, {
        chart: { type:'bar', height:250, toolbar:{show:false}, background:'transparent', animations:{enabled:false} },
        plotOptions: { bar: { borderRadius:3, columnWidth:'65%' } },
        series: [
          { name:'Open (unrealised)', data: logOpen },
          { name:'Closed (realised)', data: logClosed },
        ],
        xaxis: { categories: buckets.map(b=>b.label), labels:{ style:{ colors: buckets.map(b=>b.color), fontSize:'10px', fontWeight:700 }, rotate:-15 } },
        yaxis: {
          min: 0,
          max: parseFloat(Math.log10(allMax + 1).toFixed(4)),
          tickAmount: ticksReal.length - 1,
          labels: {
            style: { colors:textClr, fontSize:'11px' },
            formatter: v => {
              // Reverse the log transform to show real count
              const real = Math.round(Math.pow(10, v) - 1);
              return real >= 0 ? real : '';
            }
          },
          title: { text:'# Trades (log scale)', style:{color:textClr,fontSize:'10px'} }
        },
        colors: ['#60A5FA','#A78BFA'],
        fill: { opacity:[0.85, 1] },
        legend: { show:true, position:'top', fontSize:'11px', labels:{colors:textClr} },
        dataLabels: {
          enabled: true,
          formatter: (v, {seriesIndex, dataPointIndex}) => {
            const real = seriesIndex===0 ? openCounts[dataPointIndex] : closedCounts[dataPointIndex];
            return real > 0 ? real : '';
          },
          style: { fontSize:'10px', fontWeight:700, colors:[isDark?'#E2E8F0':'#1E293B'] },
          dropShadow: { enabled:false },
          offsetY: -4,
        },
        tooltip: {
          theme: isDark?'dark':'light', shared:true, intersect:false,
          y: { formatter:(v,{seriesIndex, dataPointIndex}) => {
            const real = seriesIndex===0 ? openCounts[dataPointIndex] : closedCounts[dataPointIndex];
            return real + (seriesIndex===0?' open':' closed');
          }}
        },
        grid: { borderColor:gridClr, strokeDashArray:3 },
        theme: { mode:isDark?'dark':'light' },
      });
      _dashCharts.dist.render();
    }
  } catch(e) { console.warn('dash-pl-chart error', e); }

  // ── Chart 2: Zone Donut ───────────────────────────────────────────────────
  try {
    if (_dashCharts.zone) { _dashCharts.zone.destroy(); delete _dashCharts.zone; }
    const atTarget  = open.filter(t => (t.plPct||0) >= targetPct).length;
    const atLockIn  = open.filter(t => (t.plPct||0) >= lockInPct && (t.plPct||0) < targetPct).length;
    const profitable= open.filter(t => (t.plPct||0) > 0 && (t.plPct||0) < lockInPct).length;
    const inLoss    = open.filter(t => (t.plPct||0) <= 0).length;
    const setLbl = (id, txt) => { const el=document.getElementById(id); if(el) el.textContent=txt; };
    setLbl('dash-zone-target-lbl', atTarget);
    setLbl('dash-zone-lockin-lbl', atLockIn);
    setLbl('dash-zone-profit-lbl', profitable);
    setLbl('dash-zone-loss-lbl',   inLoss);
    const zoneEl = document.getElementById('dash-zone-chart');
    if (zoneEl && open.length) {
      _dashCharts.zone = new ApexCharts(zoneEl, {
        chart: { type:'donut', height:190, background:'transparent', toolbar:{show:false} },
        series: [atTarget, atLockIn, profitable, inLoss],
        labels: [`≥${targetPct}% target`, `Lock-in`, 'Profitable', 'In loss'],
        colors: ['#10B981','#FBBF24','#34D399','#F87171'],
        legend: { show:false },
        plotOptions: { pie: { donut: { size:'65%', labels:{ show:true, total:{ show:true, showAlways:true, label:'Open', color:textClr, fontSize:'11px', fontWeight:700, formatter:()=>open.length } } } } },
        dataLabels: { enabled:true, formatter:(v,opts)=>opts.w.config.series[opts.seriesIndex]>0?opts.w.config.series[opts.seriesIndex]:'', style:{fontSize:'11px',fontWeight:700}, dropShadow:{enabled:false} },
        tooltip: { theme:isDark?'dark':'light', y:{ formatter:v=>v+' positions' } },
        stroke: { show:false },
        theme: { mode:isDark?'dark':'light' },
      });
      _dashCharts.zone.render();
    }
  } catch(e) { console.warn('dash-zone-chart error', e); }

  // ── Top Movers: HTML tables (no chart needed) ─────────────────────────────
  try {
    const sorted = [...open].sort((a,b) => (b.plPct||0) - (a.plPct||0));
    const top5   = sorted.slice(0, 7);
    const bot5   = sorted.slice(-7).reverse();
    const moversRow = (t) => {
      const p = t.plPct || 0;
      const clr = p >= targetPct ? '#10B981' : p >= lockInPct ? '#FBBF24' : p > 0 ? '#34D399' : '#F87171';
      const pl_rs = t.notionalPl ? ` · ₹${Math.abs(t.notionalPl).toLocaleString('en-IN',{maximumFractionDigits:0})}` : '';
      return `<div style="display:flex;justify-content:space-between;align-items:center;padding:6px 0;border-bottom:1px solid var(--border)">
        <span style="font-size:12px;font-weight:600">${t.stock}</span>
        <span style="font-size:12px;font-weight:700;color:${clr}">${p>0?'+':''}${p.toFixed(2)}%${pl_rs}</span>
      </div>`;
    };
    const gEl = document.getElementById('dash-top-gainers');
    if (gEl) gEl.innerHTML = top5.length ? top5.map(moversRow).join('') : '<div style="color:var(--text-muted);font-size:12px">No data</div>';
    const lEl = document.getElementById('dash-top-losers');
    if (lEl) lEl.innerHTML = bot5.length ? bot5.map(moversRow).join('') : '<div style="color:var(--text-muted);font-size:12px">No data</div>';
  } catch(e) { console.warn('top-movers error', e); }

  // ── Performance Summary Cards ─────────────────────────────────────────────
  try {
    const allTrades = [...open, ...closed];
    const wins = closed.filter(t => (t.finalPl||0) > 0);
    const losses = closed.filter(t => (t.finalPl||0) < 0);
    const profitOpen = open.filter(t => (t.plPct||0) > 0);
    const totalWinPl = wins.reduce((s,t) => s+(t.finalPl||0), 0);
    const totalLossPl = Math.abs(losses.reduce((s,t) => s+(t.finalPl||0), 0));
    const totalOpenMTM = open.reduce((s,t) => s+(t.notionalPl||0), 0);
    const combinedWinPl = totalWinPl + Math.max(0, totalOpenMTM);
    const pf = totalLossPl > 0 ? combinedWinPl / totalLossPl : Infinity;
    const avgWin = wins.length > 0 ? totalWinPl / wins.length : 0;
    const avgLoss = losses.length > 0 ? totalLossPl / losses.length : 0;
    const avgWinPct = wins.length > 0 ? wins.reduce((s,t)=>s+(t.finalPlPct||0),0)/wins.length : 0;
    const avgLossPct = losses.length > 0 ? losses.reduce((s,t)=>s+Math.abs(t.finalPlPct||0),0)/losses.length : 0;
    const avgDur = allTrades.length > 0 ? allTrades.reduce((s,t)=>s+parseInt(t.age||0),0)/allTrades.length : 0;
    const closedWR = closed.length > 0 ? wins.length / closed.length * 100 : 0;
    // CAGR — two versions: realised-only and combined (realised + open MTM)
    const dates = allTrades.map(t=>parseDate(t.openDate)).filter(d=>d&&d.getFullYear()>2000).sort((a,b)=>a-b);
    const numYears = dates.length > 0 ? (new Date() - dates[0]) / (365.25*24*3600*1000) : 1;
    // Realised only
    const totalReturnR = initialCapital > 0 ? (portfolioValue - initialCapital) / initialCapital : 0;
    const cagrR = numYears > 0 ? (Math.pow(1 + totalReturnR, 1/numYears) - 1) * 100 : 0;
    // Combined (realised + open MTM)
    const combinedValue = portfolioValue + totalOpenMTM;
    const totalReturnC = initialCapital > 0 ? (combinedValue - initialCapital) / initialCapital : 0;
    const cagrC = numYears > 0 ? (Math.pow(1 + totalReturnC, 1/numYears) - 1) * 100 : 0;
    // Max drawdown — two versions
    // Realised-only DD (closed equity path)
    let eq = 0, peak = 0, maxDDR = 0;
    [...closed].sort((a,b)=>parseDate(a.closeDate)-parseDate(b.closeDate)).forEach(t => {
      eq += t.finalPl||0;
      if (eq > peak) peak = eq;
      const dd = peak > 0 ? (peak - eq) / peak * 100 : 0;
      if (dd > maxDDR) maxDDR = dd;
    });
    // Combined DD (closed equity path extended by current open MTM)
    let eqC = 0, peakC = 0, maxDDC = 0;
    [...closed].sort((a,b)=>parseDate(a.closeDate)-parseDate(b.closeDate)).forEach(t => {
      eqC += t.finalPl||0;
      if (eqC > peakC) peakC = eqC;
      const dd = peakC > 0 ? (peakC - eqC) / peakC * 100 : 0;
      if (dd > maxDDC) maxDDC = dd;
    });
    // Extend combined path with current open MTM
    const eqCFinal = eqC + totalOpenMTM;
    if (eqCFinal < eqC && peakC > 0) {
      const dd = (peakC - eqCFinal) / peakC * 100;
      if (dd > maxDDC) maxDDC = dd;
    }
    const maxDD = maxDDR; // keep for legacy compatibility
    const calmarR = maxDDR > 0 ? cagrR / maxDDR : 0;
    const calmarC = maxDDC > 0 ? cagrC / maxDDC : 0;
    const cagr = cagrR; // keep for legacy compatibility

    const fmtL = v => {
      const abs = Math.abs(v);
      if (abs >= 100000) return (v<0?'-':'') + '₹' + (abs/100000).toFixed(2) + 'L';
      if (abs >= 1000) return (v<0?'-':'') + '₹' + (abs/1000).toFixed(1) + 'k';
      return (v<0?'-':'') + '₹' + Math.round(abs).toLocaleString('en-IN');
    };
    const G = 'var(--green)', R = 'var(--red)', A = 'var(--amber)', N = 'var(--text-primary)';

    const sc = (id, val, color) => { const el=document.getElementById(id); if(el){el.textContent=val;if(color)el.style.color=color;} };

    sc('ds-initial-cap', fmtL(initialCapital));
    sc('ds-current-val', fmtL(portfolioValue));
    document.getElementById('ds-current-sub') && (document.getElementById('ds-current-sub').textContent = `${totalReturnR>=0?'+':''}${(totalReturnR*100).toFixed(1)}% realised vs initial`);

    const retStr = (totalReturnR>=0?'+':'') + (totalReturnR*100).toFixed(2) + '%';
    sc('ds-total-return', retStr, totalReturnR >= 0 ? G : R);
    document.getElementById('ds-total-return-sub') && (document.getElementById('ds-total-return-sub').textContent = `${numYears.toFixed(1)}y active · realised only`);

    sc('ds-cagr', (cagrR>=0?'+':'') + cagrR.toFixed(1) + '%', cagrR >= 15 ? G : cagrR >= 0 ? A : R);
    document.getElementById('ds-cagr-sub') && (document.getElementById('ds-cagr-sub').textContent = `${numYears.toFixed(1)}y · realised · ${(cagrC>=0?'+':'')+cagrC.toFixed(1)}% combined`);

    sc('ds-wr', closedWR.toFixed(1) + '%', closedWR >= 70 ? G : closedWR >= 50 ? A : R);
    document.getElementById('ds-wr-sub') && (document.getElementById('ds-wr-sub').textContent = `${wins.length}W · ${losses.length}L · target ≥70%`);

    sc('ds-pf', pf === Infinity ? '∞' : pf.toFixed(2), pf >= 2 ? G : pf >= 1 ? A : R);

    sc('ds-avg-win', '+' + avgWinPct.toFixed(1) + '%');
    document.getElementById('ds-avg-win-sub') && (document.getElementById('ds-avg-win-sub').textContent = `${wins.length} wins · ${fmtL(avgWin)} avg ₹`);

    sc('ds-avg-loss', avgLossPct.toFixed(1) + '%');

    const wlRatio = avgLoss > 0 ? avgWin / avgLoss : 0;
    sc('ds-wl-ratio', wlRatio.toFixed(2) + '×', wlRatio >= 1.5 ? G : wlRatio >= 1 ? A : R);
    document.getElementById('ds-wl-ratio-sub') && (document.getElementById('ds-wl-ratio-sub').textContent = `${fmtL(avgWin)} ÷ ${fmtL(avgLoss)}`);

    sc('ds-max-dd', maxDDR.toFixed(1) + '%', maxDDR < 15 ? G : maxDDR < 30 ? A : R);
    const ddCEl = document.getElementById('ds-max-dd-combined');
    if (ddCEl) { ddCEl.textContent = maxDDC.toFixed(1) + '%'; ddCEl.style.color = maxDDC < 15 ? G : maxDDC < 30 ? A : R; }
    sc('ds-calmar', calmarR.toFixed(2), calmarR >= 0.5 ? G : A);

    // Avg loser hold / avg winner hold
    const closedLosses = closed.filter(t => (t.finalPl||0) < 0);
    const avgLossHold = closedLosses.length > 0 ? Math.round(closedLosses.reduce((s,t)=>s+parseInt(t.age||0),0)/closedLosses.length) : 0;
    const avgWinHold  = wins.length > 0 ? Math.round(wins.reduce((s,t)=>s+parseInt(t.age||0),0)/wins.length) : 0;
    sc('ds-avg-loss-hold', avgLossHold > 0 ? avgLossHold + 'd' : '—', avgLossHold >= avgWinHold ? G : A);
    sc('ds-avg-win-hold',  avgWinHold  > 0 ? avgWinHold  + 'd' : '—');

    sc('ds-avg-hold', Math.round(avgDur) + 'd');
    document.getElementById('ds-avg-hold-sub') && (document.getElementById('ds-avg-hold-sub').textContent = `${allTrades.length} trades total`);

    const dsFooter = document.getElementById('ds-footer');
    if (dsFooter) dsFooter.textContent = `${closed.length} closed trades · ${open.length} open · ${wins.length}W / ${losses.length}L · years active: ${numYears.toFixed(1)}`;
  } catch(e) { console.warn('summary-cards error', e); }
}

// ── COPY DASHBOARD STATS ──────────────────────────────
function copyPerfSummary() {
  try {
    const d = window._data;
    if (!d) { showToast('No data loaded', 'red'); return; }
    const cfg = loadConfig();
    const dt = new Date();
    const dateStr = dt.getDate() + ' ' + ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][dt.getMonth()] + ' ' + dt.getFullYear();
    const g = id => { const el = document.getElementById(id); return el ? el.textContent.trim() : '—'; };
    const lines = [
      '📊 SST Performance Summary — ' + dateStr,
      '',
      '── P&L ──',
      'Combined P&L: ' + g('perf-capture') + ' (' + g('perf-capture-label') + ')',
      'Realised: ' + g('perf-final-pl') + ' (' + g('perf-final-plpct') + ')',
      'Unrealised (open): ' + g('perf-notional-pl-hero'),
      '',
      '── System Quality ──',
      'Closed Win Rate: ' + g('perf-final-wr') + ' · Combined WR: ' + g('perf-combined-wr'),
      'Win:Loss Ratio: ' + g('perf-rmultiple') + ' · Avg Win: ' + g('perf-avg-final-win') + ' · Avg Loss: ' + g('perf-avg-final-loss'),
      'Profit Factor (combined): ' + g('perf-profit-factor'),
      'R-Expectancy: ' + g('perf-r-expectancy'),
      'MAR Ratio: ' + g('perf-mar') + ' (CAGR ' + g('perf-mar-cagr') + ' / MaxDD ' + g('perf-mar-dd') + ')',
      'Hold: Winners ' + g('perf-hold-win') + ' · Losers ' + g('perf-hold-loss'),
      '',
      '── SST Health ──',
      'Win Rate: ' + g('sst-h1-val').replace(/[✓~⚠ ]/g,'').trim() + ' (target ≥70%)',
      'Avg Loss at Exit: ' + g('sst-h2-val').replace(/[✓~⚠ ]/g,'').trim(),
      'Win:Loss ₹ Ratio: ' + g('sst-h3-val').replace(/[✓~⚠ ]/g,'').trim(),
      'Open Positions: ' + g('sst-h5-val').replace(/[✓~⚠ ]/g,'').trim() + ' profitable',
    ];
    const text = lines.join('\n');
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => showToast('Performance summary copied', 'green')).catch(() => _copyFallback(text));
    } else { _copyFallback(text); }
  } catch(e) { showToast('Copy failed', 'red'); }
}
function copyDashStats() {
  try {
    const tbody = document.getElementById('dash-summary-tbody');
    if (!tbody) return;
    const rows = Array.from(tbody.querySelectorAll('tr'));
    const d = new Date();
    const dateStr = d.getDate() + ' ' + ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][d.getMonth()] + ' ' + d.getFullYear();
    const lines = ['📊 TradeIQ — ' + dateStr, ''];
    rows.forEach(tr => {
      const cells = tr.querySelectorAll('td');
      if (cells.length >= 2) lines.push(cells[0].textContent.trim() + ': ' + cells[1].textContent.trim());
    });
    const text = lines.join('\n');
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(() => showToast('Stats copied to clipboard', 'green')).catch(() => _copyFallback(text));
    } else { _copyFallback(text); }
  } catch(e) { showToast('Copy failed', 'red'); }
}
function _copyFallback(text) {
  const ta = document.createElement('textarea');
  ta.value = text; ta.style.cssText = 'position:fixed;opacity:0;top:0;left:0';
  document.body.appendChild(ta); ta.select();
  try { document.execCommand('copy'); showToast('Stats copied to clipboard', 'green'); } catch(e) { showToast('Copy failed', 'red'); }
  document.body.removeChild(ta);
}

// ── TODAY'S ACTION BOARD ─────────────────────────────
function renderTodayActions(open, cfg) {
  const body = document.getElementById('today-actions-body');
  const summaryBar = document.getElementById('today-summary-bar');
  const subtitle = document.getElementById('today-subtitle');
  const dashPills = document.getElementById('today-dash-pills');
  if (!body) return;

  const fmtRs = v => '₹' + Math.round(v).toLocaleString('en-IN');
  const today = new Date();
  const dayNames = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
  const monthNames = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  if (subtitle) subtitle.textContent = `${dayNames[today.getDay()]} ${today.getDate()} ${monthNames[today.getMonth()]} · Review before market open · ${open.length} open positions`;
  renderMktDirection();

  // ── Portfolio Breadth Panel ──────────────────────────────────────────────────
  const breadthPanel = document.getElementById('today-breadth-panel');
  const breadthMeters = document.getElementById('today-breadth-meters');
  const breadthInsight = document.getElementById('today-breadth-insight');
  const breadthSignal = document.getElementById('today-breadth-signal');
  if (open.length > 0 && breadthPanel) {
    const n = open.length;

    // ── Market Regime from NIFTYBEES / MIDCAPETF / SMALLCAP ──
    const regimeEl = document.getElementById('today-breadth-body');
    const wl = window._breadthData || (window._fnoData && window._fnoData.watchlist) || [];
    const nifty   = wl.find(s => s.stock && /NIFTY.*BEES|NIFTYBEES/i.test(s.stock));
    const midcap  = wl.find(s => s.stock && /MIDCAP/i.test(s.stock));
    const smallcap = wl.find(s => s.stock && /SMALLCAP/i.test(s.stock));
    if ((nifty || midcap || smallcap) && regimeEl) {
      const etfCard = (etf, label) => {
        if (!etf) return `<div style="flex:1;min-width:170px;padding:9px 12px;border-radius:8px;background:var(--surface2);border:1px solid var(--border)"><div style="font-size:12px;font-weight:700;color:var(--text-muted)">${label}</div><div style="font-size:11px;color:var(--text-muted);margin-top:4px">Not found in NSEFO sheet.</div></div>`;
        const above200 = etf.ema200, above50 = etf.ema50, above20 = etf.ema20;
        // haColour may be bool true/false (sheet stores "Green"/"Red" but sheet script may return boolean) — normalise
        const haColourRaw = etf.haColour;
        const haColourStr = typeof haColourRaw === 'string' ? haColourRaw : (haColourRaw === true ? 'Green' : haColourRaw === false ? 'Red' : '');
        const haGrn = haColourStr.toLowerCase() === 'green';
        const haChg = etf.haChanged;
        const bullCount = [above200, above50, above20, haGrn].filter(Boolean).length;
        const regime  = bullCount >= 3 ? { label:'Bull', color:'var(--green)', bg:'rgba(34,197,94,0.08)' }
                      : bullCount === 2 ? { label:'Neutral', color:'var(--amber)', bg:'rgba(245,158,11,0.08)' }
                      : { label:'Bear', color:'var(--red)', bg:'rgba(239,68,68,0.08)' };
        const dot = v => `<span style="display:inline-block;width:7px;height:7px;border-radius:50%;background:${v?'var(--green)':'rgba(239,68,68,0.5)'};margin-right:3px"></span>`;
        const haDisplay = haColourStr || '—';
        return `<div style="flex:1;min-width:170px;padding:9px 12px;border-radius:8px;background:${regime.bg};border:1px solid ${regime.color}40">
          <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px">
            <span style="font-size:12px;font-weight:700;color:var(--text-primary)">${label} <span style="font-size:10px;font-weight:400;color:var(--text-muted)">${etf.stock}</span></span>
            <span style="font-size:11px;font-weight:700;color:${regime.color};padding:1px 8px;border-radius:10px;background:${regime.color}18">${regime.label}</span>
          </div>
          <div style="font-size:11px;line-height:2;color:var(--text-secondary)">
            ${dot(above200)}200 EMA: <strong style="color:${above200?'var(--green)':'var(--red)'}">${above200?'Above':'Below'}</strong> &nbsp;
            ${dot(above50)}50 EMA: <strong style="color:${above50?'var(--green)':'var(--red)'}">${above50?'Above':'Below'}</strong> &nbsp;
            ${dot(above20)}50 EMA: <strong style="color:${above20?'var(--green)':'var(--red)'}">${above20?'Above':'Below'}</strong><br>
            ${dot(haGrn)}HA: <strong style="color:${haColourStr?(haGrn?'var(--green)':'var(--red)'):'var(--text-muted)'}">${haDisplay}</strong>
            ${haChg ? ' <span style="color:var(--amber);font-size:10px">🔄 changed today</span>' : ''}
          </div>
        </div>`;
      };

      // Market regime implication for swing trades
      // "Bull" = 3+ of [200,50,50 EMA, HA] above. "Neutral" = 2. "Bear" = <2.
      const score = etf => etf ? [etf.ema200, etf.ema50, etf.ema20, (etf.haColour||'').toLowerCase()==='green'].filter(Boolean).length : null;
      const niftyScore   = score(nifty)   ?? 0;
      const midcapScore  = score(midcap);
      const smallScore   = score(smallcap);
      const scored = [niftyScore, midcapScore, smallScore].filter(v => v !== null);
      const combinedScore = scored.reduce((s,v) => s+v, 0) / scored.length;
      const regimeImplication = combinedScore >= 3
        ? `<div style="font-size:11px;color:var(--green);margin-top:8px">✅ <strong>Market tailwind (Bull)</strong> — broad market supports holding open positions. Trail stops, let winners run.</div>`
        : combinedScore >= 2
          ? `<div style="font-size:11px;color:var(--amber);margin-top:8px">⚡ <strong>Mixed market signal (Neutral)</strong> — be selective. Prefer strong individual setups over broad entries.</div>`
          : `<div style="font-size:11px;color:var(--red);margin-top:8px">⚠ <strong>Market under pressure (Bear)</strong> — tighten stops, reduce new entries, protect open profits aggressively.</div>`;
      const niftyBull = niftyScore >= 3;
      const marketOk  = combinedScore >= 3;

      const regimeSec = document.createElement('div');
      regimeSec.id = 'today-regime-section';
      regimeSec.style.cssText = 'margin-bottom:14px';
      regimeSec.innerHTML = `
        <div style="font-size:11px;font-weight:700;color:var(--text-muted);letter-spacing:0.5px;margin-bottom:6px;text-transform:uppercase">Market Regime (from NSEFO sheet)</div>
        <div style="display:flex;gap:10px;flex-wrap:wrap">
          ${etfCard(nifty,'Nifty 50')}
          ${etfCard(midcap,'Midcap')}
          ${etfCard(smallcap,'Smallcap')}
        </div>
        ${regimeImplication}
        <div style="height:1px;background:var(--border);margin:12px 0"></div>`;
      // Insert regime section before the meters div
      const metersDiv = document.getElementById('today-breadth-meters');
      if (metersDiv && !document.getElementById('today-regime-section')) {
        regimeEl.insertBefore(regimeSec, metersDiv);
      } else if (document.getElementById('today-regime-section')) {
        document.getElementById('today-regime-section').replaceWith(regimeSec);
      }

      // Update breadth signal to include market regime
      if (breadthSignal) {
        const mktLabel = marketOk ? '📈 Market OK' : (!niftyBull) ? '📉 Mkt Weak' : '↔ Mixed';
        const mktColor = marketOk ? 'var(--green)' : (!niftyBull) ? 'var(--red)' : 'var(--amber)';
        breadthSignal.innerHTML = `<span style="color:${mktColor};margin-right:8px">${mktLabel}</span>`;
      }
    }

    // SST breadth dimensions
    const profitable    = open.filter(t => (t.plPct||0) > 0).length;
    const atTarget      = open.filter(t => (t.plPct||0) >= (cfg.targetPct||7)).length;
    const atLockin      = open.filter(t => (t.plPct||0) >= (cfg.lockInPct||6) && (t.plPct||0) < (cfg.targetPct||7)).length;
    const inLoss        = open.filter(t => (t.plPct||0) < 0).length;
    const addEligible   = open.filter(t => {
      if ((t.plPct||0) >= 0) return false;
      const a200 = t.ema200 === true || String(t.ema200||'').toLowerCase() === 'true';
      const a50  = t.ema50  === true || String(t.ema50 ||'').toLowerCase() === 'true';
      return a200 && a50;
    }).length;

    // Breadth score: profitable %, atTarget/lockin as green signal
    const scorePct = Math.max(0, Math.min(100, Math.round((profitable/n*50) + (atTarget/n*30) + (atLockin/n*20))));
    const scoreColor = scorePct >= 50 ? 'var(--green)' : scorePct >= 25 ? 'var(--amber)' : 'var(--red)';
    const scoreLabel = scorePct >= 50 ? 'HEALTHY' : scorePct >= 25 ? 'MIXED' : 'UNDER PRESSURE';

    const meter = (label, count, total, activeColor, tooltip) => {
      const pct = total > 0 ? Math.round(count/total*100) : 0;
      const barColor = count === 0 ? 'var(--surface2)' : activeColor;
      return `<div title="${tooltip||''}">
        <div style="display:flex;justify-content:space-between;margin-bottom:3px">
          <span style="font-size:11px;color:var(--text-muted)">${label}</span>
          <span style="font-size:11px;font-weight:700;color:${activeColor}">${count}/${total} <span style="font-weight:400;color:var(--text-muted)">(${pct}%)</span></span>
        </div>
        <div style="height:6px;border-radius:3px;background:var(--surface2);overflow:hidden">
          <div style="height:100%;width:${pct}%;background:${barColor};border-radius:3px;transition:width 0.4s"></div>
        </div>
      </div>`;
    };

    breadthMeters.innerHTML = [
      meter('Profitable (MTM > 0)', profitable, n, 'var(--green)', 'Open positions with positive mark-to-market P&L'),
      meter('At Target (≥'+(cfg.targetPct||7)+'%)', atTarget, n, '#22d3ee', 'Reached profit target — trailing SL should be raised'),
      atLockin > 0 ? meter('Lock-In Zone (6–'+(cfg.targetPct||7)+'%)', atLockin, n, 'var(--amber)', '6% profit locked — verify GTT is active') : '',
      inLoss > 0 ? meter('In Loss', inLoss, n, 'rgba(239,68,68,0.7)', 'Positions below entry — evaluate add signal or hold') : '',
      addEligible > 0 ? meter('Add Eligible (above 200+50 EMA)', addEligible, n, '#60A5FA', 'In loss but above 200+50 EMA — place GTT at 21DH for add') : '',
    ].filter(Boolean).join('');

    // Insight text
    let insight = '';
    if (atTarget > 0)     insight += `🚀 <strong>${atTarget} position${atTarget>1?'s':''} at target</strong> — trail your SL up to lock in more profit. `;
    if (atLockin > 0)     insight += `🟡 <strong>${atLockin} in lock-in zone</strong> — verify GTT is active. `;
    if (addEligible > 0)  insight += `🔵 <strong>${addEligible} add-eligible</strong> — in loss but above 200+50 EMA, GTT at 21DH. `;
    if (!insight && profitable === n && n > 0) insight = `✅ <strong>All ${n} positions profitable</strong> — book is healthy, hold plan. `;
    if (!insight) insight = `📊 ${n} open positions · ${profitable} profitable · ${inLoss} in loss · No urgent signals.`;
    breadthInsight.innerHTML = insight;

    if (breadthSignal) breadthSignal.innerHTML = `<span style="color:${scoreColor}">${scoreLabel}</span> <span style="color:var(--text-muted);font-weight:400">${scorePct}/100</span>`;
    breadthPanel.style.display = 'block';
  }

  // ── SST Action List ─────────────────────────────────────────────────────────
  // SST alert types: target (≥7%), lockin (6-7%), add (in loss), none (0-6%)
  const actions = [];
  const targetPctDash = cfg.targetPct || 7;
  const lockInPctDash = cfg.lockInPct || 6;

  open.forEach(t => {
    const plPct = t.plPct || 0;
    const pnlLabel = (plPct >= 0 ? '+' : '') + plPct.toFixed(1) + '%';
    const pnlColor = plPct >= 0 ? 'var(--green)' : 'var(--red)';
    const cmp = t.cmp || 0;
    const gtt = t.gttPlaced || 0;
    const sixTgt = t.sixPctTargetCmp || (t.entryPrice ? Math.round(t.entryPrice * 1.06) : 0);
    const invested = t.totalInvested || t.positionSize || 0;

    if (plPct >= targetPctDash) {
      // 🚀 TARGET HIT — trail trailing SL up
      actions.push({ priority: 0, group: 'target', stock: t.stock,
        pnlLabel, pnlColor, cmp, gtt, sixTgt, invested, age: t.age || '',
        verb: 'TRAIL SL UP', verbBg: 'rgba(34,197,94,0.18)', verbColor: 'var(--green)',
        directive: 'Update GTT — raise trailing SL to lock in more profit',
        detail: `+${plPct.toFixed(1)}% ≥ +${targetPctDash}% target. Profit locked in at 6%. Raise your GTT stop to protect more gains. Hold while above support.` });
    } else if (plPct >= lockInPctDash) {
      // 🟡 LOCK-IN ZONE — 6% profit zone
      actions.push({ priority: 1, group: 'lockin', stock: t.stock,
        pnlLabel, pnlColor, cmp, gtt, sixTgt, invested, age: t.age || '',
        verb: 'LOCK-IN ACTIVE', verbBg: 'rgba(245,158,11,0.18)', verbColor: 'var(--amber)',
        directive: 'Trailing SL should be active — verify GTT is set',
        detail: `+${plPct.toFixed(1)}% in lock-in zone (6–${targetPctDash}%). Trailing SL active — verify your GTT is placed. Hold while above 21D high.` });
    } else if (plPct < 0) {
      // 🔵 IN LOSS — evaluate add signal
      const above200 = (t.ema200 === true || String(t.ema200||'').toLowerCase() === 'true');
      const above50  = (t.ema50  === true || String(t.ema50 ||'').toLowerCase() === 'true');
      const canAdd   = above200 && above50;
      actions.push({ priority: 2, group: 'add', stock: t.stock,
        pnlLabel, pnlColor, cmp, gtt, sixTgt, invested, age: t.age || '',
        canAdd,
        verb: canAdd ? 'CHECK ADD' : 'HOLD',
        verbBg: canAdd ? 'rgba(96,165,250,0.18)' : 'rgba(100,116,139,0.12)',
        verbColor: canAdd ? '#60A5FA' : 'var(--text-muted)',
        directive: canAdd
          ? 'Loss >−7% · above 200+50 EMA — add 1/10 qty (max 1 add per stock/week)'
          : 'Below 50 EMA — hold, do nothing. Wait for structure to return.',
        detail: canAdd
          ? `${plPct.toFixed(1)}% — above 200+50 EMA. Add 1/10 qty on next signal (max 1/week). Hold current position.`
          : `${plPct.toFixed(1)}% and below 50 EMA. SST rule: hold indefinitely unless company fundamentals deteriorate.` });
    }
  });

  actions.sort((a, b) => a.priority - b.priority);

  // Counts for pills
  const targetCount = actions.filter(a => a.group === 'target').length;
  const lockinCount = actions.filter(a => a.group === 'lockin').length;
  const addCount    = actions.filter(a => a.group === 'add' && a.canAdd).length;
  const holdCount   = actions.filter(a => a.group === 'add' && !a.canAdd).length;

  const pillsHtml = [
    targetCount > 0 ? `<span class="today-summary-pill" style="background:rgba(34,197,94,0.15);color:var(--green)">🚀 ${targetCount} trail up</span>` : '',
    lockinCount > 0 ? `<span class="today-summary-pill" style="background:rgba(245,158,11,0.15);color:var(--amber)">🟡 ${lockinCount} lock-in</span>` : '',
    addCount > 0    ? `<span class="today-summary-pill" style="background:rgba(96,165,250,0.15);color:#60A5FA">🔵 ${addCount} add signal</span>` : '',
    holdCount > 0   ? `<span class="today-summary-pill" style="background:rgba(100,116,139,0.12);color:var(--text-muted)">⏳ ${holdCount} hold (below 50 EMA)</span>` : '',
    actions.length === 0 ? `<span class="today-summary-pill" style="background:var(--green-soft);color:var(--green)">✓ All tracking — no actions</span>` : '',
  ].join('');
  if (dashPills) dashPills.innerHTML = pillsHtml;

  // Dashboard urgent banner
  const banner = document.getElementById('dash-urgent-banner');
  if (banner) {
    if (targetCount > 0) {
      const stks = actions.filter(a => a.group === 'target').map(a => a.stock).join(', ');
      banner.style.display = 'flex';
      banner.style.background = 'rgba(34,197,94,0.12)';
      banner.style.border = '1.5px solid rgba(34,197,94,0.4)';
      document.getElementById('dash-urgent-icon').textContent = '🚀';
      document.getElementById('dash-urgent-text').textContent = `Trail SL up: ${stks} — at or above ${targetPctDash}% target`;
      document.getElementById('dash-urgent-text').style.color = 'var(--green)';
    } else if (lockinCount > 0) {
      banner.style.display = 'flex';
      banner.style.background = 'rgba(245,158,11,0.1)';
      banner.style.border = '1.5px solid rgba(245,158,11,0.35)';
      document.getElementById('dash-urgent-icon').textContent = '🟡';
      document.getElementById('dash-urgent-text').textContent = `${lockinCount} position${lockinCount>1?'s':''} at lock-in zone — verify GTT is active`;
      document.getElementById('dash-urgent-text').style.color = 'var(--amber)';
    } else {
      banner.style.display = 'none';
    }
  }

  // Summary bar
  if (summaryBar) {
    if (actions.length === 0) {
      summaryBar.innerHTML = '<span style="color:var(--green);font-weight:700;font-size:13px">✓ All positions tracking.</span> <span style="color:var(--text-muted);font-size:12px">' + open.length + ' open · no actions needed today.</span>';
    } else {
      summaryBar.innerHTML = [
        targetCount > 0 ? `<span class="today-summary-pill" style="background:rgba(34,197,94,0.15);color:var(--green);font-size:13px">🚀 ${targetCount} TRAIL SL</span>` : '',
        lockinCount > 0 ? `<span class="today-summary-pill" style="background:rgba(245,158,11,0.15);color:var(--amber);font-size:13px">🟡 ${lockinCount} LOCK-IN</span>` : '',
        addCount > 0    ? `<span class="today-summary-pill" style="background:rgba(96,165,250,0.15);color:#60A5FA;font-size:13px">🔵 ${addCount} ADD SIGNAL</span>` : '',
        `<span style="margin-left:auto;font-size:11px;color:var(--text-muted)">${open.length} open · ${actions.length} actions</span>`,
      ].join('');
    }
  }

  if (actions.length === 0) {
    body.innerHTML = `<div class="today-empty">
      <div style="font-size:32px;margin-bottom:12px">📊</div>
      <div style="font-size:16px;font-weight:700;color:var(--green);margin-bottom:8px">All positions tracking</div>
      <div style="font-size:13px">All ${open.length} positions between 0–${lockInPctDash}%. Hold plan — no GTT changes needed today.</div>
    </div>`;
    return;
  }

  // Collapsible sections per SST alert type
  const verbSections = [
    { verb: 'TRAIL SL UP',   label: '🚀 Trail SL Up',        color: 'var(--green)', bg: 'rgba(34,197,94,0.12)',   desc: `≥${targetPctDash}% — raise GTT stop`,     defaultOpen: true },
    { verb: 'LOCK-IN ACTIVE',label: '🟡 Lock-In Zone',        color: 'var(--amber)', bg: 'rgba(245,158,11,0.12)', desc: `${lockInPctDash}–${targetPctDash}% — verify GTT`,  defaultOpen: true },
    { verb: 'CHECK ADD',     label: '🔵 Add Signal',          color: '#60A5FA',      bg: 'rgba(96,165,250,0.1)',  desc: 'In loss, above 200+50 EMA',               defaultOpen: true },
    { verb: 'HOLD',          label: '⏳ Hold (Below 50 EMA)', color: 'var(--text-muted)', bg: 'rgba(100,116,139,0.08)', desc: 'In loss, below 50 EMA — do nothing', defaultOpen: false },
  ];

  let sectionsHtml = '';
  let sectionId = 0;
  verbSections.forEach(vs => {
    const items = actions.filter(a => a.verb === vs.verb);
    if (!items.length) return;
    const sid = 'tas-' + (sectionId++);
    const isOpen = vs.defaultOpen;
    const tableRows = items.map(a => {
      const cmpStr = a.cmp ? fmtRs(a.cmp) : '—';
      const gttStr = a.gtt ? fmtRs(a.gtt) : '—';
      const sixStr = a.sixTgt ? fmtRs(a.sixTgt) : '—';
      return `<tr style="cursor:default" title="${a.detail.replace(/"/g,'&quot;')}">
        <td style="font-weight:700;min-width:90px">${a.stock}</td>
        <td style="font-weight:700;color:${a.pnlColor};text-align:right;white-space:nowrap">${a.pnlLabel}</td>
        <td style="text-align:right;white-space:nowrap">${cmpStr}</td>
        <td style="text-align:right;white-space:nowrap;color:var(--text-muted)">${sixStr}</td>
        <td style="text-align:right;white-space:nowrap;color:var(--text-muted)">${gttStr}</td>
        <td style="text-align:right;white-space:nowrap;color:var(--text-muted)">${a.age ? a.age+'d' : '—'}</td>
        <td class="today-directive-desktop" style="color:${vs.color};font-size:11px;font-weight:500">${a.directive}</td>
      </tr>`;
    }).join('');

    sectionsHtml += `
    <div style="border:1px solid var(--border);border-radius:8px;overflow:hidden;margin-bottom:8px">
      <div onclick="(function(el){var b=document.getElementById('${sid}');var open=b.style.display==='none';b.style.display=open?'block':'none';el.querySelector('.tas-chevron').textContent=open?'▾':'▸';})(this)"
           style="display:flex;align-items:center;gap:10px;padding:9px 12px;cursor:pointer;background:${vs.bg};user-select:none">
        <span class="tas-chevron" style="font-size:11px;color:${vs.color};width:10px">${isOpen ? '▾' : '▸'}</span>
        <span style="font-size:12px;font-weight:700;color:${vs.color};flex:1">${vs.label}</span>
        <span style="font-size:11px;background:${vs.color};color:#fff;border-radius:10px;padding:1px 9px;font-weight:700">${items.length}</span>
        <span style="font-size:11px;color:var(--text-muted)">${vs.desc}</span>
      </div>
      <div id="${sid}" style="display:${isOpen ? 'block' : 'none'};overflow-x:auto">
        <table class="trades-table" style="width:100%;min-width:520px;border-radius:0;border:none">
          <thead><tr>
            <th>Stock</th>
            <th style="text-align:right">P&amp;L%</th>
            <th style="text-align:right">CMP</th>
            <th style="text-align:right">6% Target</th>
            <th style="text-align:right">GTT ₹</th>
            <th style="text-align:right">Age</th>
            <th>What to do</th>
          </tr></thead>
          <tbody>${tableRows}</tbody>
        </table>
      </div>
    </div>`;
  });

  body.innerHTML = sectionsHtml +
    `<div style="font-size:11px;color:var(--text-muted);margin-top:4px;padding:0 2px">Hover any row for full detail · ${open.length} open positions · ${actions.length} actions</div>`;
}

// ── POSITIONS (REAL DATA) ─────────────────────────────
function renderPositionsReal(open, cfg) {
  const tbody = document.getElementById('positions-tbody');
  if (!tbody) return;
  const targetPct  = cfg.targetPct  || 7;
  const lockInPct  = cfg.lockInPct  || 6;

  // ── SST alert classification ─────────────────────────────────────────────
  const trades = open.map(t => {
    let alertType = 'none';
    if (t.plPct >= targetPct)      alertType = 'target';   // 🚀 ≥7% — trail up
    else if (t.plPct >= lockInPct) alertType = 'lockin';   // 🟡 6–7% — at lock-in
    else if (t.plPct < 0)          alertType = 'add';      // 🔵 in loss — check EMAs to add
    return { ...t, alertType };
  }).sort((a, b) => {
    const p = { target: 0, lockin: 1, add: 2, none: 3 };
    if (p[a.alertType] !== p[b.alertType]) return p[a.alertType] - p[b.alertType];
    return b.plPct - a.plPct; // within group: highest P&L first
  });

  const fmtRs = v => v ? '₹' + Math.round(v).toLocaleString('en-IN') : '—';
  const _rows = [];

  trades.forEach((t, i) => {
    const pnlClass = t.plPct >= 0 ? 'pnl-pos' : 'pnl-neg';
    const notionalPl = t.notionalPl || (t.cmp && t.totalInvested && t.qty
      ? (t.cmp - t.entryPrice) * (t.qty || 0) : 0);
    // Row styling: left-border stripe + tinted bg for instant scan
    const isRiskFree = (t.stopLoss || 0) > 0 && (t.entryPrice || 0) > 0 && t.stopLoss >= t.entryPrice;
    const rowStyle = t.alertType === 'target'
      ? 'background:rgba(34,197,94,0.07);box-shadow:inset 3px 0 0 var(--green)'
      : t.alertType === 'lockin'
      ? 'background:rgba(245,158,11,0.07);box-shadow:inset 3px 0 0 var(--amber)'
      : t.alertType === 'add' && (t.ema200===true||String(t.ema200||'').toLowerCase()==='true') && (t.ema50===true||String(t.ema50||'').toLowerCase()==='true')
      ? 'background:rgba(96,165,250,0.05);box-shadow:inset 3px 0 0 #60A5FA'
      : t.alertType === 'add'
      ? 'background:rgba(239,68,68,0.05);box-shadow:inset 3px 0 0 var(--red)'
      : isRiskFree
      ? 'background:rgba(34,197,94,0.03);box-shadow:inset 3px 0 0 rgba(34,197,94,0.3)'
      : '';
    const rowBg = ''; // kept for compat — rowStyle replaces it

    // Status badge
    const statusBadge = t.alertType === 'target'
      ? `<span style="background:rgba(34,197,94,0.15);color:var(--green);border-radius:10px;padding:2px 8px;font-size:11px;font-weight:700">🚀 Trail SL up</span>`
      : t.alertType === 'lockin'
      ? `<span style="background:rgba(245,158,11,0.15);color:var(--amber);border-radius:10px;padding:2px 8px;font-size:11px;font-weight:700">🟡 At lock-in</span>`
      : t.alertType === 'add'
      ? `<span style="background:rgba(96,165,250,0.15);color:#60A5FA;border-radius:10px;padding:2px 8px;font-size:11px;font-weight:700">🔵 Check add</span>`
      : `<span style="color:var(--text-muted);font-size:11px">📊 Tracking</span>`;

    const gttStr = t.gttPlaced ? fmtRs(t.gttPlaced) : '—';
    const sixPctStr = t.sixPctTargetCmp ? fmtRs(t.sixPctTargetCmp) : (t.entryPrice ? fmtRs(Math.round(t.entryPrice * 1.06)) : '—');
    const invested = t.totalInvested || t.positionSize || 0;

    _rows.push(`
      <tr style="${rowStyle}" onclick="toggleExpand(${i})">
        <td><span class="stock-name">${t.stock}</span></td>
        <td>${t.age || '—'}d</td>
        <td style="font-size:11px;color:var(--text-secondary)">${t.qty || '—'}</td>
        <td>₹${(t.entryPrice||0).toLocaleString('en-IN')}</td>
        <td style="font-size:11px;color:var(--text-secondary)">${invested ? '₹'+Math.round(invested).toLocaleString('en-IN') : '—'}</td>
        <td style="font-weight:700">₹${(t.cmp||0).toLocaleString('en-IN')}</td>
        <td class="${pnlClass}" style="font-weight:700">${t.plPct >= 0 ? '+' : ''}${t.plPct.toFixed(1)}%</td>
        <td class="${pnlClass}">${notionalPl ? (notionalPl>=0?'+':'')+fmtRs(Math.abs(notionalPl)) : '—'}</td>
        <td style="font-size:11px;color:var(--text-muted)">${sixPctStr}</td>
        <td style="font-size:11px;color:var(--text-muted)">${gttStr}</td>
        <td>${statusBadge}</td>
      </tr>
      <tr class="expand-row" id="expand-${i}">
        <td colspan="11" style="padding:0">
          <div class="expand-content">
            <div class="expand-item"><div class="expand-label">Entry Date</div><div class="expand-value">${t.openDate || '—'}</div></div>
            <div class="expand-item"><div class="expand-label">Entry Price</div><div class="expand-value">₹${(t.entryPrice||0).toLocaleString('en-IN')}</div></div>
            <div class="expand-item"><div class="expand-label">CMP</div><div class="expand-value">₹${(t.cmp||0).toLocaleString('en-IN')}</div></div>
            <div class="expand-item"><div class="expand-label">Qty Purchased</div><div class="expand-value">${t.qty || '—'}</div></div>
            <div class="expand-item"><div class="expand-label">Total Invested</div><div class="expand-value">${invested ? '₹'+Math.round(invested).toLocaleString('en-IN') : '—'}</div></div>
            <div class="expand-item"><div class="expand-label">Position Size ₹</div><div class="expand-value">${t.positionSize ? '₹'+Math.round(t.positionSize).toLocaleString('en-IN') : '—'}</div></div>
            <div class="expand-item"><div class="expand-label">21-Day High</div><div class="expand-value">${t.twentyOneDayHigh ? '₹'+t.twentyOneDayHigh.toLocaleString('en-IN') : '—'}</div></div>
            <div class="expand-item"><div class="expand-label">GTT Order ₹</div><div class="expand-value" style="color:var(--amber)">${gttStr}</div></div>
            <div class="expand-item"><div class="expand-label">6% Lock-in Target</div><div class="expand-value" style="color:var(--green)">${sixPctStr}</div></div>
            <div class="expand-item" style="grid-column:span 2"><div class="expand-label">SST Guidance</div><div class="expand-value" style="font-size:12px">${(function(){
              if (t.plPct >= targetPct) return `<span style="color:var(--green);font-weight:700">🚀 Position up ${t.plPct.toFixed(1)}% — above 7% target. Trail your SL up to lock in more than the 6% minimum. Let it run.</span>`;
              if (t.plPct >= lockInPct) return `<span style="color:var(--amber);font-weight:700">🟡 At 6% lock-in zone. Trailing SL is protecting your profit. Watch for reversal — exit when SL is hit.</span>`;
              if (t.plPct < 0)         return `<span style="color:#60A5FA;font-weight:700">🔵 In loss ${t.plPct.toFixed(1)}%. Check: is stock above 200 EMA + 50 EMA? If yes, place another GTT at current 21-day high (₹${t.twentyOneDayHigh ? t.twentyOneDayHigh.toLocaleString('en-IN') : '—'}) to add 50% more. If below 50 EMA → hold, wait.</span>`;
              return `<span style="color:var(--text-muted)">📊 Tracking — up ${t.plPct.toFixed(1)}%. Hold until 6% trailing SL locks in. No action needed.</span>`;
            })()}</div></div>
          </div>
        </td>
      </tr>`);
  });

  tbody.innerHTML = _rows.join('');

  const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
  set('pos-count-text', `${open.length} active positions · 🚀 Target hit → trail SL · 🔵 In loss → check EMAs to add`);

  const targets  = trades.filter(t => t.alertType === 'target').length;
  const lockins  = trades.filter(t => t.alertType === 'lockin').length;
  const adds     = trades.filter(t => t.alertType === 'add').length;
  const waiting  = trades.filter(t => t.alertType === 'none').length;
  set('strip-red',   `🚀 ${targets} target hit (≥${targetPct}%)`);
  set('strip-amber', `🟡 ${lockins} lock-in zone (${lockInPct}%)`);
  set('strip-green', `🔵 ${adds} add signal`);
  set('strip-ha',    `⏳ ${waiting} in loss`);

  // Update portfolio heat badge for SST
  const heatEl = document.getElementById('pos-heat-badge');
  if (heatEl) {
    const totalDeployed = open.reduce((s, t) => s + (t.totalInvested || t.positionSize || 0), 0);
    heatEl.textContent = `Capital deployed: ₹${Math.round(totalDeployed).toLocaleString('en-IN')}`;
    heatEl.className = 'stat-badge badge-green';
  }
}

// ── PERFORMANCE STATS ─────────────────────────────────
function renderPerfStats(closed, open, portfolioValue, initialCapital) {
  if (!closed.length && !open.length) return;

  const fmtRs = v => (v < 0 ? '-' : '') + '₹' + Math.abs(Math.round(v)).toLocaleString('en-IN');
  const fmtPct = v => (v >= 0 ? '+' : '') + v.toFixed(1) + '%';
  const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };

  // ── Closed trade stats ──
  const totalFinalPl = closed.reduce((s, t) => s + t.finalPl, 0);
  const wins = closed.filter(t => t.finalPlPct > 0);
  const losses = closed.filter(t => t.finalPlPct < 0);
  const finalWR = closed.length > 0 ? (wins.length / closed.length * 100) : 0;
  const avgFinalWin = wins.length > 0 ? wins.reduce((s,t) => s + t.finalPlPct, 0) / wins.length : 0;
  const avgFinalLoss = losses.length > 0 ? losses.reduce((s,t) => s + t.finalPlPct, 0) / losses.length : 0;
  const expectancy = closed.length > 0 ? closed.reduce((s,t) => s + t.finalPlPct, 0) / closed.length : 0;
  // R-Multiple: use ₹ (finalPl / initRiskRs) when initRiskRs available — more accurate than %
  // because position size varies (fixed ₹ risk ÷ stop% = position size, so % swings differ by stop width)
  const winsWithRisk  = wins.filter(t => (t.initRiskRs||0) > 0);
  const lossWithRisk  = losses.filter(t => (t.initRiskRs||0) > 0);
  // R-Multiple: avg winner P&L% / avg loser P&L% — SST target ≥2R (7% win / 3% loss)
  // Only use ₹ initRiskRs if most trades have it (otherwise % fallback is more reliable)
  const riskCoverage = closed.length > 0 ? (winsWithRisk.length + lossWithRisk.length) / closed.length : 0;
  const rMultiple = (riskCoverage >= 0.5 && winsWithRisk.length > 0 && lossWithRisk.length > 0)
    ? Math.abs(
        (winsWithRisk.reduce((s,t) => s + t.finalPl / t.initRiskRs, 0) / winsWithRisk.length) /
        (lossWithRisk.reduce((s,t) => s + t.finalPl / t.initRiskRs, 0) / lossWithRisk.length)
      )
    : (avgFinalLoss !== 0 ? Math.abs(avgFinalWin / avgFinalLoss) : 0);
  const rop = initialCapital > 0 ? (totalFinalPl / initialCapital * 100) : 0;

  // ── Open trade (notional) stats — col Y (notionalPl) is mark-to-market for open positions ──
  const openWithData = open.filter(t => t.notionalPl !== 0);
  const totalNotionalPl = openWithData.reduce((s, t) => s + t.notionalPl, 0);
  const hasOpenData = openWithData.length > 0;
  const notionalRoP = initialCapital > 0 ? totalNotionalPl / initialCapital * 100 : 0;

  // ── Final P&L card (left side of compare) ──
  set('perf-final-pl', fmtRs(totalFinalPl));
  set('perf-final-plpct', fmtPct(rop));
  const finalPlEl = document.getElementById('perf-final-pl');
  if (finalPlEl) finalPlEl.className = 'compare-value ' + (totalFinalPl >= 0 ? 'text-green' : 'text-red');

  // ── Combined stats (closed + open) ──
  const combined = totalFinalPl + totalNotionalPl;
  const totalTrades = closed.length + open.length;
  const combinedRoP = initialCapital > 0 ? combined / initialCapital * 100 : 0;
  const avgUnrealisedRs = open.length > 0 ? totalNotionalPl / open.length : 0;
  const combinedExpPct = totalTrades > 0 && initialCapital > 0
    ? combined / totalTrades / initialCapital * 100 : 0;
  // Combined win rate — use plPct (CMP-based) for open, not notionalPl (col W often empty)
  const openWinning = open.filter(t => (t.plPct||0) > 0).length;
  const combinedWins = wins.length + openWinning;
  const combinedWR = totalTrades > 0 ? combinedWins / totalTrades * 100 : 0;

  // ── Notional breakdown in compare card ──
  set('perf-notional-pl', hasOpenData ? fmtRs(totalNotionalPl) : (open.length ? '₹0' : 'N/A'));
  set('perf-notional-plpct', hasOpenData ? fmtPct(notionalRoP) : '—');
  const notionalPlEl = document.getElementById('perf-notional-pl');
  if (notionalPlEl) notionalPlEl.style.color = totalNotionalPl >= 0 ? 'var(--green)' : 'var(--red)';
  const notionalHeroEl = document.getElementById('perf-notional-pl-hero');
  if (notionalHeroEl) { notionalHeroEl.textContent = hasOpenData ? fmtRs(totalNotionalPl) : (open.length ? '₹0' : 'N/A'); notionalHeroEl.style.color = totalNotionalPl >= 0 ? 'var(--green)' : 'var(--red)'; }
  set('perf-left-table', hasOpenData
    ? `Unrealised (col Y) across ${openWithData.length} open positions`
    : open.length ? 'Open positions have no mark-to-market data (col Y)' : 'No open positions');

  // ── Combined P&L hero card ──
  const captureEl = document.getElementById('perf-capture');
  set('perf-capture', fmtRs(combined));
  if (captureEl) captureEl.style.color = combined >= 0 ? 'var(--green)' : 'var(--red)';
  set('perf-capture-label', fmtPct(combinedRoP) + ' combined return on portfolio');
  set('perf-capture-sub', closed.length + ' closed · ' + open.length + ' open · Initial: ' + fmtRs(initialCapital));
  set('perf-final-pl-mini', fmtRs(totalFinalPl));
  const finalMiniEl = document.getElementById('perf-final-pl-mini');
  if (finalMiniEl) finalMiniEl.style.color = totalFinalPl >= 0 ? 'var(--green)' : 'var(--red)';

  // ── RoP card ──
  const ropEl = document.getElementById('perf-rop');
  set('perf-rop', fmtPct(rop));
  if (ropEl) ropEl.className = 'stat-value ' + (rop >= 0 ? 'green' : 'red');
  set('perf-rop-sub', 'Realised (' + fmtRs(initialCapital) + ' initial capital)');
  const ropCombEl = document.getElementById('perf-rop-combined');
  set('perf-rop-combined', fmtPct(combinedRoP));
  if (ropCombEl) ropCombEl.style.color = combinedRoP >= 0 ? 'var(--green)' : 'var(--red)';
  set('perf-rop-combined-sub', 'Combined (' + fmtRs(combined) + ')');
  set('perf-closed-count', closed.length + ' closed · ' + open.length + ' open');

  // ── Expectancy — 3 lines ──
  const expEl = document.getElementById('perf-expectancy');
  set('perf-expectancy', fmtPct(expectancy));
  if (expEl) expEl.style.color = expectancy >= 0 ? 'var(--green)' : 'var(--red)';
  set('perf-expectancy-sub', 'Realised (' + closed.length + ' closed trades)' + (closed.length < 30 ? ' · small sample' : ''));
  const expOpenEl = document.getElementById('perf-expectancy-open');
  set('perf-expectancy-open', open.length ? fmtRs(avgUnrealisedRs) : 'N/A');
  if (expOpenEl) expOpenEl.style.color = avgUnrealisedRs >= 0 ? 'var(--green)' : 'var(--red)';
  set('perf-expectancy-open-sub', 'Avg unrealised ₹ per open trade (' + open.length + ')');
  const expCombEl = document.getElementById('perf-expectancy-combined');
  const avgCombinedRs = totalTrades > 0 ? combined / totalTrades : 0;
  set('perf-expectancy-combined', totalTrades ? fmtRs(avgCombinedRs) + ' / trade' : 'N/A');
  if (expCombEl) expCombEl.style.color = avgCombinedRs >= 0 ? 'var(--green)' : 'var(--red)';

  // ── Sharpe-style: mean finalPlPct / std dev of finalPlPct ──
  if (closed.length > 1) {
    const mean = expectancy;
    const variance = closed.reduce((s,t) => s + Math.pow(t.finalPlPct - mean, 2), 0) / closed.length;
    const stdDev = Math.sqrt(variance);
    const sharpe = stdDev > 0 ? mean / stdDev : 0;
    const sharpeEl = document.getElementById('perf-sharpe');
    set('perf-sharpe', sharpe.toFixed(2));
    // Closed-only Sharpe is structurally negative for trailing-stop systems (closed returns dominated by small losses).
    // Show amber not red — this is expected behaviour, not a signal to act.
    if (sharpeEl) sharpeEl.style.color = sharpe > 0.5 ? 'var(--green)' : sharpe > -0.5 ? 'var(--amber)' : 'var(--red)';
    set('perf-sharpe-sub', sharpe > 0.5 ? 'Strong risk-adjusted edge (closed trades)' : 'Closed trades only — expected negative; open winners excluded');
  }

  // ── R-Multiple (closed trades only — open have no % basis) ──
  set('perf-rmultiple', rMultiple.toFixed(2) + 'R');
  const smallSample = closed.length < 30;
  const rmLabel = smallSample
    ? `⚠ ${closed.length} trades — need 30+ for reliable R`
    : rMultiple >= 2 ? '✓ Strong asymmetry — SST target met' : rMultiple >= 1.3 ? '✓ Asymmetric edge' : rMultiple >= 1 ? 'Edge — room to improve (SST target: ≥2R)' : '⚠ Below 1R — check exits';
  set('perf-rmultiple-badge', rmLabel);
  const rmBadge = document.getElementById('perf-rmultiple-badge');
  if (rmBadge) rmBadge.className = 'stat-badge ' + (smallSample ? 'badge-amber' : rMultiple >= 1.3 ? 'badge-green' : rMultiple >= 1 ? 'badge-amber' : 'badge-red');

  // ── Win Rate Health: Breakeven WR vs Actual WR ──
  // Breakeven WR = avgLoss / (avgWin + avgLoss) — the minimum WR to not lose money
  const closedWRPct = closed.length > 0 ? wins.length / closed.length * 100 : 0;
  const beWR = (avgFinalLoss > 0 && avgFinalWin > 0)
    ? avgFinalLoss / (avgFinalWin + avgFinalLoss) * 100 : 0;
  const wrGap = closedWRPct - beWR;
  const beEl = document.getElementById('perf-r-expectancy');
  const actualEl = document.getElementById('perf-r-expectancy-badge');
  const contextEl = document.getElementById('perf-r-expectancy-closed');
  if (beEl) { beEl.textContent = beWR > 0 ? beWR.toFixed(1) + '%' : '—'; beEl.style.color = closedWRPct > beWR ? 'var(--green)' : 'var(--red)'; }
  if (actualEl) { actualEl.textContent = closedWRPct > 0 ? closedWRPct.toFixed(1) + '%' : '—'; actualEl.style.color = closedWRPct >= 70 ? 'var(--green)' : closedWRPct >= 50 ? 'var(--amber)' : 'var(--red)'; }
  if (contextEl) {
    if (wrGap > 0) contextEl.textContent = `✓ ${wrGap.toFixed(1)}% cushion above breakeven — system has edge`;
    else if (beWR > 0) contextEl.textContent = `⚠ Below breakeven WR — exits need review`;
    else contextEl.textContent = 'Not enough data';
    contextEl.style.color = wrGap > 10 ? 'var(--green)' : wrGap > 0 ? 'var(--amber)' : 'var(--red)';
  }

  // ── Hold Time: Winners vs Losers (SST framing) ──
  // In SST, losers are held until recovery — losers being held longer than winners is CORRECT.
  const winnersWithAge = wins.filter(t => parseInt(t.age||0) > 0);
  const losersWithAge = losses.filter(t => parseInt(t.age||0) > 0);
  const avgHoldWin = winnersWithAge.length > 0 ? winnersWithAge.reduce((s,t) => s + parseInt(t.age), 0) / winnersWithAge.length : 0;
  const avgHoldLoss = losersWithAge.length > 0 ? losersWithAge.reduce((s,t) => s + parseInt(t.age), 0) / losersWithAge.length : 0;
  set('perf-hold-win', avgHoldWin > 0 ? Math.round(avgHoldWin) + 'd' : '—');
  set('perf-hold-loss', avgHoldLoss > 0 ? Math.round(avgHoldLoss) + 'd' : '—');
  const holdBadge = document.getElementById('perf-hold-badge');
  if (holdBadge && avgHoldWin > 0 && avgHoldLoss > 0) {
    const ratio = avgHoldLoss / avgHoldWin; // losers / winners — for SST higher is normal
    if (avgHoldLoss >= avgHoldWin) {
      holdBadge.className = 'stat-badge badge-green';
      holdBadge.textContent = `✓ Losers held ${ratio.toFixed(1)}× longer than winners — SST system holding correctly`;
    } else {
      holdBadge.className = 'stat-badge badge-amber';
      holdBadge.textContent = `⚡ Winners held longer than losers — check if losses are being exited prematurely`;
    }
  }

  // ── Monthly Consistency ──
  (function() {
    try {
      const allClosed2 = (window._data && window._data.closed) ? window._data.closed : closed;
      // Build month → P&L map
      const monthMap = {};
      allClosed2.forEach(t => {
        if (!t.closeDate || !t.finalPl) return;
        const d = parseDate(t.closeDate);
        if (isNaN(d)) return;
        const key = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
        monthMap[key] = (monthMap[key] || 0) + t.finalPl;
      });
      const monthKeys = Object.keys(monthMap).sort();
      if (monthKeys.length === 0) return;
      const greenMonths = monthKeys.filter(k => monthMap[k] > 0);
      const redMonths   = monthKeys.filter(k => monthMap[k] <= 0);
      const pct = Math.round(greenMonths.length / monthKeys.length * 100);
      const pctEl = document.getElementById('perf-monthly-pct');
      if (pctEl) { pctEl.textContent = pct + '%'; pctEl.style.color = pct >= 70 ? 'var(--green)' : pct >= 50 ? 'var(--amber)' : 'var(--red)'; }
      const subEl = document.getElementById('perf-monthly-sub');
      if (subEl) subEl.textContent = `${greenMonths.length} of ${monthKeys.length} months profitable`;
      const badge = document.getElementById('perf-monthly-badge');
      if (badge) {
        badge.className = 'stat-badge ' + (pct >= 70 ? 'badge-green' : pct >= 50 ? 'badge-amber' : 'badge-red');
        badge.textContent = pct >= 70 ? '✓ Highly consistent' : pct >= 50 ? '⚠ More green than red' : '🚨 More red months — review cadence';
      }
      set('perf-monthly-green', greenMonths.length);
      set('perf-monthly-red', redMonths.length);

      // Current streak
      let streak = 0, streakType = '';
      for (let i = monthKeys.length - 1; i >= 0; i--) {
        const isGreen = monthMap[monthKeys[i]] > 0;
        if (i === monthKeys.length - 1) { streakType = isGreen ? 'green' : 'red'; streak = 1; }
        else if ((isGreen && streakType === 'green') || (!isGreen && streakType === 'red')) streak++;
        else break;
      }
      const streakEl = document.getElementById('perf-monthly-streak');
      const streakSubEl = document.getElementById('perf-monthly-streak-sub');
      if (streakEl) { streakEl.textContent = streak + ' mo'; streakEl.style.color = streakType === 'green' ? 'var(--green)' : 'var(--red)'; }
      if (streakSubEl) streakSubEl.textContent = streakType === 'green' ? '🟢 green streak' : '🔴 red streak';

      // Dot timeline
      const dotsEl = document.getElementById('perf-monthly-dots');
      if (dotsEl) {
        const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
        dotsEl.innerHTML = monthKeys.map(k => {
          const pl = monthMap[k];
          const isG = pl > 0;
          const [yr, mo] = k.split('-');
          const label = months[parseInt(mo) - 1] + ' ' + yr.slice(2);
          const abspl = Math.abs(pl);
          const plStr = (isG ? '+' : '-') + (abspl >= 100000 ? (abspl/100000).toFixed(1)+'L' : abspl >= 1000 ? (abspl/1000).toFixed(1)+'k' : Math.round(abspl));
          return `<div title="${label}: ${plStr}" style="width:28px;height:28px;border-radius:5px;background:${isG?'var(--green)':'var(--red)'};opacity:${isG?0.85:0.7};display:flex;align-items:center;justify-content:center;cursor:default">
            <span style="font-size:8px;font-weight:700;color:#fff">${months[parseInt(mo)-1].slice(0,1)}</span>
          </div>`;
        }).join('');
      }

      // Best and worst month
      const bestKey  = monthKeys.reduce((a, b) => monthMap[a] > monthMap[b] ? a : b);
      const worstKey = monthKeys.reduce((a, b) => monthMap[a] < monthMap[b] ? a : b);
      const fmtPl = v => (v >= 0 ? '+₹' : '-₹') + Math.abs(Math.round(v)).toLocaleString('en-IN');
      const bwEl = document.getElementById('perf-monthly-best-worst');
      if (bwEl) {
        const [by, bm] = bestKey.split('-'); const [wy, wm] = worstKey.split('-');
        const mns = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
        bwEl.innerHTML = `<span style="color:var(--green)">Best: ${mns[parseInt(bm)-1]} ${by} ${fmtPl(monthMap[bestKey])}</span> &nbsp;·&nbsp; <span style="color:var(--red)">Worst: ${mns[parseInt(wm)-1]} ${wy} ${fmtPl(monthMap[worstKey])}</span>`;
      }
    } catch(e) { console.error('Monthly consistency error:', e); }
  })();

  // ── Position Sizing Tier ──
  (function() {
    try {
      const n = closed.length;
      const sizeForCount = c => Math.min(20000 + Math.floor(c / 100) * 5000, 100000);
      const currentSize = sizeForCount(n);
      const nextTierAt = Math.ceil((n + 1) / 100) * 100;
      const tradesInTier = n % 100;
      const tierPct = tradesInTier / 100;
      const tierEl = document.getElementById('perf-tier-size');
      if (tierEl) {
        tierEl.textContent = currentSize >= 100000
          ? '₹1L' : currentSize >= 10000
          ? '₹' + (currentSize / 1000).toFixed(0) + 'k' : '₹' + currentSize.toLocaleString('en-IN');
      }
      const labelEl = document.getElementById('perf-tier-label');
      if (labelEl) labelEl.textContent = 'per trade · base position size';
      const badgeEl = document.getElementById('perf-tier-badge');
      if (badgeEl) {
        if (currentSize >= 100000) { badgeEl.className = 'stat-badge badge-green'; badgeEl.textContent = '🏆 At maximum ₹1L tier'; }
        else { badgeEl.className = 'stat-badge badge-amber'; badgeEl.textContent = `Tier ${Math.floor(n/100)+1} of 16 — next: ₹${(sizeForCount(nextTierAt)/1000).toFixed(0)}k`; }
      }
      const nextSzEl = document.getElementById('perf-tier-next-size');
      const nextLbEl = document.getElementById('perf-tier-next-label');
      const barEl    = document.getElementById('perf-tier-bar');
      if (nextSzEl) nextSzEl.textContent = currentSize >= 100000 ? 'At cap' : `₹${(sizeForCount(nextTierAt)/1000).toFixed(0)}k`;
      if (nextLbEl) nextLbEl.textContent = currentSize >= 100000 ? 'Maximum tier reached' : `next tier in ${100 - tradesInTier} trades`;
      if (barEl) barEl.style.width = (tierPct * 100).toFixed(0) + '%';
    } catch(e) {}
  })();

  // ── Capital Efficiency ──
  (function() {
    try {
      const winsForCap = wins.filter(t => t.entryPrice > 0 && t.qty > 0);
      const avgDeployed = winsForCap.length > 0
        ? winsForCap.reduce((s,t) => s + t.entryPrice * t.qty, 0) / winsForCap.length : 0;
      const avgWinPl = winsForCap.length > 0
        ? winsForCap.reduce((s,t) => s + t.finalPl, 0) / winsForCap.length : 0;
      const avgWinPct = avgDeployed > 0 ? avgWinPl / avgDeployed * 100 : (avgFinalWin || 0);
      const lossesForCap = losses.filter(t => t.entryPrice > 0 && t.qty > 0);
      const avgLossDeployed = lossesForCap.length > 0
        ? lossesForCap.reduce((s,t) => s + t.entryPrice * t.qty, 0) / lossesForCap.length : 0;
      const avgLossPl = lossesForCap.length > 0
        ? lossesForCap.reduce((s,t) => s + t.finalPl, 0) / lossesForCap.length : 0;
      const avgLossPct = avgLossDeployed > 0 ? avgLossPl / avgLossDeployed * 100 : (avgFinalLoss || 0);
      const fmtRs = v => (v >= 0 ? '+' : '') + '₹' + Math.abs(Math.round(v)).toLocaleString('en-IN');
      const effEl = document.getElementById('perf-cap-eff-pct');
      if (effEl) {
        effEl.textContent = (avgWinPct > 0 ? '+' : '') + avgWinPct.toFixed(1) + '%';
        effEl.style.color = avgWinPct >= 10 ? 'var(--green)' : avgWinPct >= 6 ? 'var(--amber)' : 'var(--red)';
      }
      const rsEl = document.getElementById('perf-cap-eff-rs');
      if (rsEl) { rsEl.textContent = avgWinPl > 0 ? fmtRs(avgWinPl) : '—'; rsEl.style.color = 'var(--green)'; }
      const bEl = document.getElementById('perf-cap-eff-badge');
      if (bEl) {
        if (avgWinPct >= 10) { bEl.className = 'stat-badge badge-green'; bEl.textContent = '✓ Excellent — >10% return on capital'; }
        else if (avgWinPct >= 6) { bEl.className = 'stat-badge badge-amber'; bEl.textContent = '⚡ Good — holding at 6%+ lock-in'; }
        else { bEl.className = 'stat-badge badge-red'; bEl.textContent = '⚠ Low efficiency — exits may be too early'; }
      }
      const posEl = document.getElementById('perf-cap-avg-pos');
      if (posEl) posEl.textContent = avgDeployed > 0 ? '₹' + Math.round(avgDeployed).toLocaleString('en-IN') : '—';
      const lEl = document.getElementById('perf-cap-loss-pct');
      if (lEl) {
        lEl.textContent = 'Avg loss: ' + (avgLossPct < 0 ? '' : '+') + avgLossPct.toFixed(1) + '%';
        lEl.style.color = Math.abs(avgLossPct) < 7 ? 'var(--green)' : Math.abs(avgLossPct) < 12 ? 'var(--amber)' : 'var(--red)';
      }
    } catch(e) {}
  })();

  // ── Profit Factor (Combined) ──
  // Closed wins + open unrealised MTM (col Y) as numerator — winners are still running open.
  // Closed losses only as denominator — the actual cost incurred.
  const grossWins = wins.reduce((s,t) => s + t.finalPl, 0);
  const grossLosses = Math.abs(losses.reduce((s,t) => s + t.finalPl, 0));
  const grossOpenMTM = Math.max(0, totalNotionalPl); // only positive open MTM counts as "winning"
  const combinedPF = grossLosses > 0 ? (grossWins + grossOpenMTM) / grossLosses : (grossWins + grossOpenMTM > 0 ? Infinity : 0);
  const closedPF = grossLosses > 0 ? grossWins / grossLosses : (grossWins > 0 ? Infinity : 0);
  const pfEl = document.getElementById('perf-profit-factor');
  const pfBadge = document.getElementById('perf-profit-factor-badge');
  set('perf-profit-factor', isFinite(combinedPF) ? combinedPF.toFixed(2) : '∞');
  if (pfEl) pfEl.style.color = combinedPF >= 1.5 ? 'var(--green)' : combinedPF >= 1 ? 'var(--amber)' : 'var(--red)';
  if (pfBadge) {
    if (combinedPF >= 2) { pfBadge.className = 'stat-badge badge-green'; pfBadge.textContent = '✓ Strong edge (>2)'; }
    else if (combinedPF >= 1.3) { pfBadge.className = 'stat-badge badge-green'; pfBadge.textContent = '✓ Healthy edge (>1.3)'; }
    else if (combinedPF >= 1) { pfBadge.className = 'stat-badge badge-amber'; pfBadge.textContent = 'Marginal — winners need to run'; }
    else { pfBadge.className = 'stat-badge badge-red'; pfBadge.textContent = '⚠ Below 1 — review system'; }
  }
  // Show closed-only PF as footnote context
  const pfSub = document.getElementById('perf-profit-factor-sub');
  if (pfSub) pfSub.textContent = `Combined (closed wins + open MTM) ÷ closed losses · Closed-only: ${isFinite(closedPF) ? closedPF.toFixed(2) : '∞'}`;

  // ── Max consecutive wins/losses ──
  const sortedForStreaks = [...closed].filter(t => t.closeDate).sort((a,b) => parseDate(a.closeDate) - parseDate(b.closeDate));
  let maxW = 0, maxL = 0, curW = 0, curL = 0;
  sortedForStreaks.forEach(t => {
    if (t.finalPlPct > 0) { curW++; curL = 0; maxW = Math.max(maxW, curW); }
    else { curL++; curW = 0; maxL = Math.max(maxL, curL); }
  });
  set('perf-max-consec-wins', maxW);
  set('perf-max-consec-losses', maxL);

  // ── Win rate: closed vs open, plus combined ──
  const wrEl = document.getElementById('perf-final-wr');
  set('perf-final-wr', finalWR.toFixed(1) + '%');
  // Trailing-stop system: 25-35% closed WR is healthy (most winners still running open)
  if (wrEl) wrEl.style.color = finalWR >= 40 ? 'var(--green)' : finalWR >= 20 ? 'var(--amber)' : 'var(--red)';
  const combWREl = document.getElementById('perf-combined-wr');
  set('perf-combined-wr', totalTrades ? combinedWR.toFixed(1) + '%' : 'N/A');
  if (combWREl) combWREl.style.color = combinedWR >= 40 ? 'var(--green)' : combinedWR >= 28 ? 'var(--amber)' : 'var(--red)';
  set('perf-wr-gap', open.length
    ? `${openWinning} of ${open.length} open profitable · ${combinedWins} of ${totalTrades} total`
    : `${wins.length} of ${closed.length} closed trades profitable`);

  // ── Avg unrealised on winning vs losing open positions ──
  const openWins = openWithData.filter(t => t.notionalPl > 0);
  const openLosses = openWithData.filter(t => t.notionalPl < 0);
  const avgNWin = openWins.length > 0 ? openWins.reduce((s,t) => s + t.notionalPl, 0) / openWins.length : 0;
  const avgNLoss = openLosses.length > 0 ? openLosses.reduce((s,t) => s + t.notionalPl, 0) / openLosses.length : 0;
  set('perf-avg-notional-win', openWins.length ? fmtRs(avgNWin) : 'N/A');
  set('perf-avg-notional-loss', openLosses.length ? fmtRs(avgNLoss) : 'N/A');
  set('perf-avg-final-win', fmtPct(avgFinalWin));
  set('perf-avg-final-loss', fmtPct(avgFinalLoss));

  // Avg win ₹ / avg loss ₹
  const avgWinRs  = wins.length > 0   ? wins.reduce((s,t) => s + t.finalPl, 0) / wins.length   : 0;
  const avgLossRs = losses.length > 0 ? Math.abs(losses.reduce((s,t) => s + t.finalPl, 0)) / losses.length : 0;
  const winLossRsRatio = avgLossRs > 0 ? avgWinRs / avgLossRs : 0;
  set('perf-avg-win-rs',  wins.length   ? fmtRs(avgWinRs)  : '—');
  set('perf-avg-loss-rs', losses.length ? fmtRs(avgLossRs) : '—');

  // ── SST System Health Banner ──
  (function() {
    const setCell = (id, valHtml, subHtml, status) => {
      const cell = document.getElementById(id);
      if (cell) cell.className = 'sst-health-cell ' + status;
      const valEl = document.getElementById(id+'-val');
      const subEl = document.getElementById(id+'-sub');
      if (valEl) valEl.innerHTML = valHtml;
      if (subEl) subEl.textContent = subHtml;
    };
    const icon = s => s === 'pass' ? '✓ ' : s === 'warn' ? '~ ' : '⚠ ';
    let passCount = 0;

    // H1: Win Rate ≥70% (SST target — high WR system)
    const h1ok   = closedWRPct >= 70;
    const h1part = closedWRPct >= 50;
    const h1s    = h1ok ? 'pass' : h1part ? 'warn' : 'fail';
    if (h1ok) passCount++;
    const h1wrCol = h1ok ? 'green' : h1part ? 'amber' : 'red';
    const h1txt  = closed.length > 0
      ? `<span style="color:var(--${h1wrCol})">${icon(h1s)}${closedWRPct.toFixed(1)}%</span>`
      : '<span style="color:var(--text-muted)">—</span>';
    setCell('sst-h1', h1txt, h1ok ? 'Win rate on target ✓' : h1part ? 'WR improving — target ≥70%' : 'Below 50% — review entry signals', h1s);

    // H2: Avg loss size < 7%
    const absAvgLoss = Math.abs(avgFinalLoss);
    const h2ok   = losses.length > 0 && absAvgLoss < 7;
    const h2part = losses.length > 0 && absAvgLoss < 10;
    const h2s    = h2ok ? 'pass' : h2part ? 'warn' : 'fail';
    if (h2ok) passCount++;
    const h2col  = h2ok ? 'green' : h2part ? 'amber' : 'red';
    const h2txt  = losses.length > 0
      ? `<span style="color:var(--${h2col})">${icon(h2s)}${absAvgLoss.toFixed(1)}%</span>`
      : '<span style="color:var(--text-muted)">—</span>';
    setCell('sst-h2', h2txt, h2ok ? 'Losses contained ✓' : absAvgLoss < 10 ? 'Slightly large — hold open per SST rules' : 'Large losses — hold, do not cut', h2s);

    // H3: Win:Loss ₹ ratio ≥ 2×
    const h3ok   = winLossRsRatio >= 2;
    const h3part = winLossRsRatio >= 1.3;
    const h3s    = h3ok ? 'pass' : h3part ? 'warn' : (wins.length > 0 && losses.length > 0 ? 'fail' : 'warn');
    if (h3ok) passCount++;
    const h3col  = h3ok ? 'green' : h3part ? 'amber' : 'red';
    const h3txt  = wins.length > 0 && losses.length > 0
      ? `<span style="color:var(--${h3col})">${icon(h3s)}${winLossRsRatio.toFixed(1)}×</span>`
      : '<span style="color:var(--text-muted)">—</span>';
    setCell('sst-h3', h3txt,
      h3ok ? 'Strong asymmetry ✓' : h3part ? 'Room to grow — let winners run' : 'Below 1.3× — hold winners longer',
      h3s);

    // H4: Combined profit factor ≥ 1.5
    const h4ok   = isFinite(combinedPF) && combinedPF >= 1.5;
    const h4part = isFinite(combinedPF) && combinedPF >= 1.0;
    const h4s    = h4ok ? 'pass' : h4part ? 'warn' : 'fail';
    if (h4ok) passCount++;
    const h4col  = h4ok ? 'green' : h4part ? 'amber' : 'red';
    const h4txt  = `<span style="color:var(--${h4col})">${icon(h4s)}${isFinite(combinedPF) ? combinedPF.toFixed(2) : '∞'}</span>`;
    setCell('sst-h4', h4txt, h4ok ? 'Healthy edge ✓' : h4part ? 'Marginal — need runners to close' : 'Below 1 — review system', h4s);

    // H5: Open positions — profitable / total
    const openProfCount = open.filter(t => (t.plPct||0) > 0).length;
    const h5pct = open.length > 0 ? openProfCount / open.length * 100 : 0;
    const h5ok   = open.length > 0 && h5pct >= 50;
    const h5part = open.length > 0 && h5pct >= 30;
    const h5s    = open.length === 0 ? 'warn' : h5ok ? 'pass' : h5part ? 'warn' : 'fail';
    if (h5ok) passCount++;
    const h5col  = h5ok ? 'green' : h5part ? 'amber' : 'red';
    const h5txt  = open.length > 0
      ? `<span style="color:var(--${h5col})">${icon(h5s)}${openProfCount}/${open.length}</span>`
      : '<span style="color:var(--text-muted)">No open positions</span>';
    setCell('sst-h5', h5txt,
      open.length === 0 ? 'No positions' : `${h5pct.toFixed(0)}% green · ` + (h5ok ? 'Portfolio healthy ✓' : 'Review laggards'),
      h5s);

    const scoreEl = document.getElementById('sst-health-score');
    const verdictEl = document.getElementById('sst-health-verdict');
    if (scoreEl) {
      const total = 5;
      const col = passCount >= 4 ? 'var(--green)' : passCount >= 3 ? 'var(--amber)' : 'var(--red)';
      scoreEl.innerHTML = `<span style="font-weight:700;color:${col}">${passCount}/${total} checks passing</span>`;
    }
    if (verdictEl) {
      if (passCount === 5) {
        verdictEl.innerHTML = '<span style="color:var(--green)">✓ <strong>System operating well.</strong> All 5 SST health checks green — discipline, loss size, edge, and portfolio health are all in order. Keep following the rules.</span>';
      } else if (passCount >= 3) {
        const fails = [];
        if (!h1ok) fails.push(!h1part ? 'win rate well below 70% — review entry signals and market conditions' : 'win rate below target 70% — tighten entry criteria');
        if (!h2ok) fails.push('review closed losses (' + absAvgLoss.toFixed(1) + '% avg) — hold open per SST, only exit on fundamental collapse');
        if (!h3ok) fails.push('hold winners longer for better win:loss ratio');
        if (!h4ok) fails.push('profit factor needs more winners to close');
        if (!h5ok && open.length > 0) fails.push('review underperforming open positions');
        verdictEl.innerHTML = `<span style="color:var(--amber)">⚡ <strong>System mostly healthy — focus areas:</strong> ${fails.join(' · ')}</span>`;
      } else {
        verdictEl.innerHTML = '<span style="color:var(--red)">⚠ <strong>Multiple checks failing.</strong> Review entry quality (WR target ≥70%), ensure GTT trailing SLs are active on all profitable positions, and avoid exiting wins early. Losses should be held per SST rules.</span>';
      }
    }
  })();

  const toggle = document.getElementById('closed-toggle');
  if (toggle) { const arrow = toggle.querySelector('span'); toggle.innerHTML = `<span>${arrow ? arrow.textContent : '▶'}</span> Show all closed trades (${closed.length})`; }

  // ── Hold Duration → Win Rate table (populated here so it works before chart init) ──
  const sortedByClose = [...closed].filter(t => t.closeDate).sort((a,b) => parseDate(a.closeDate)-parseDate(b.closeDate));
  const holdBucketDefs2 = [
    {label:'Same day exit',min:0,max:0,note:'Gap-down / GTT triggered same day'},
    {label:'1–5 days',min:1,max:5,note:'Very fast exit — GTT or early reversal'},
    {label:'6–15 days',min:6,max:15,note:'Early resolution'},
    {label:'16–30 days',min:16,max:30,note:'Developing winner'},
    {label:'31–60 days',min:31,max:60,note:'Running winner ✓'},
    {label:'61–90 days',min:61,max:90,note:'Strong runner ✓✓'},
    {label:'90+ days',min:91,max:Infinity,note:'Multi-bagger zone 🚀'},
  ];
  const holdTbody2 = document.getElementById('hold-duration-tbody');
  if (holdTbody2) {
    let bestWR2 = -1, bestIdx2 = -1;
    const bd2 = holdBucketDefs2.map((b,idx) => {
      const trades = sortedByClose.filter(t => { const age=parseInt(t.age)||0; return age>=b.min && age<=b.max; });
      const bw = trades.filter(t=>t.finalPlPct>0);
      const wr = trades.length>0 ? bw.length/trades.length*100 : null;
      const avg = trades.length>0 ? trades.reduce((s,t)=>s+t.finalPlPct,0)/trades.length : null;
      if (wr!==null && wr>bestWR2) { bestWR2=wr; bestIdx2=idx; }
      return {...b,trades,wr,avg};
    });
    holdTbody2.innerHTML = bd2.map((b,idx) => {
      if (b.trades.length===0) return '';
      const wrColor = b.wr>=70?'var(--green)':b.wr>=50?'var(--amber)':'var(--red)';
      const avgColor = b.avg>=0?'var(--green)':'var(--red)';
      const isBest = idx===bestIdx2;
      return `<tr style="border-bottom:1px solid var(--border)${isBest?';background:var(--green-soft)':''}">
        <td style="padding:8px 10px;font-weight:${isBest?'700':'500'}">${b.label}${isBest?' ★':''}</td>
        <td style="padding:8px 10px;text-align:right;color:var(--text-muted)">${b.trades.length}</td>
        <td style="padding:8px 10px;text-align:right;font-weight:700;color:${wrColor}">${b.wr!==null?b.wr.toFixed(0)+'%':'—'}</td>
        <td style="padding:8px 10px;text-align:right;color:${avgColor}">${b.avg!==null?(b.avg>=0?'+':'')+b.avg.toFixed(1)+'%':'—'}</td>
        <td style="padding:8px 10px;text-align:right;font-size:11px;color:var(--text-muted)">${b.note}</td>
      </tr>`;
    }).join('');

    // Hold duration insight
    const insHold = document.getElementById('insight-hold');
    if (insHold) {
      const withData = bd2.filter(b => b.trades.length >= 3 && b.wr !== null);
      const sweetSpot = withData.reduce((best, b) => (!best || b.avg > best.avg) ? b : best, null);
      const shortTrades = bd2.filter(b => b.max <= 5).reduce((s,b)=>s+b.trades.length,0);
      const longBuckets = bd2.filter(b => b.min >= 31 && b.trades.length > 0);
      const longCount = longBuckets.reduce((s,b)=>s+b.trades.length,0);
      const longWR = longCount > 0 ? longBuckets.reduce((s,b)=>s+(b.wr||0)*b.trades.length,0)/longCount : 0;
      const longAvg = longCount > 0 ? longBuckets.reduce((s,b)=>s+(b.avg||0)*b.trades.length,0)/longCount : 0;
      const shortPct = closed.length > 0 ? shortTrades/closed.length*100 : 0;
      const openLongRunners = open.filter(t => parseInt(t.age||0) >= 31).length;
      const openRunnerNote = openLongRunners > 0 ? ` <strong>${openLongRunners} open position${openLongRunners>1?'s are':' is'} currently 30d+ old</strong> — these active runners will shift long-hold stats significantly when they eventually close.` : '';
      let color, msg;
      if (sweetSpot && sweetSpot.min >= 31) {
        color = 'green';
        msg = `✓ <strong>Edge compounds with hold time — strategy confirmed.</strong> The ${sweetSpot.label} bucket shows the best avg P&L (${sweetSpot.avg>=0?'+':''}${sweetSpot.avg.toFixed(1)}%, ${sweetSpot.trades.length} closed trades, ${sweetSpot.wr.toFixed(0)}% WR). Short holds (≤5 days, ${shortPct.toFixed(0)}% of trades) are your fast stops — exactly right.${openRunnerNote}<br>→ <strong>Action:</strong> Never exit a long runner just because of time. Exit only when the 7-day low stop triggers. Your patience IS the edge.`;
      } else if (sweetSpot && sweetSpot.min <= 10) {
        color = 'amber';
        msg = `⚡ <strong>Closed data shows short holds performing best — but this is a bias, not the truth.</strong> Long-hold winners are likely still <em>open</em> (not yet in closed data). ${shortPct.toFixed(0)}% of closed trades exited ≤5 days (stops). The ${longCount} long-hold closed trades show ${longAvg>=0?'+':''}${longAvg.toFixed(1)}% avg.${openRunnerNote}<br>→ <strong>Don't conclude</strong> short holds are better. Your real winners are in the open portfolio. Wait for them to close before judging the long-hold buckets.`;
      } else {
        color = 'green';
        msg = `✓ <strong>${shortPct.toFixed(0)}% of closed trades were ≤5 days</strong> — stop discipline working. Long holds (31d+): ${longCount} closed, ${longWR.toFixed(0)}% WR, avg ${longAvg>=0?'+':''}${longAvg.toFixed(1)}%.${openRunnerNote}<br>→ <strong>Pattern to expect:</strong> Short holds = small losses (stops), long holds = big wins. If long-hold avg P&L is still low, you may be trimming winners too early or stops are moving in the wrong direction.`;
      }
      insHold.className = `chart-insight ${color}`;
      insHold.innerHTML = msg;
    }
  }

  // ── Monthly Performance table ──
  const monthlyMap2 = {};
  sortedByClose.forEach(t => {
    if (!t.closeDate) return;
    const d = parseDate(t.closeDate); if (isNaN(d)) return;
    const key = d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0');
    if (!monthlyMap2[key]) monthlyMap2[key]={wins:0,total:0,pl:0,unreal:0};
    monthlyMap2[key].total++;
    if (t.finalPlPct>0) monthlyMap2[key].wins++;
    monthlyMap2[key].pl+=t.finalPl;
  });
  // Add unrealised MTM for the current month from open positions (opened this month)
  const nowKey = new Date().getFullYear()+'-'+String(new Date().getMonth()+1).padStart(2,'0');
  const totalOpenMTM = open.reduce((s,t)=>s+(t.notionalPl||0),0);
  if (!monthlyMap2[nowKey]) monthlyMap2[nowKey]={wins:0,total:0,pl:0,unreal:0};
  monthlyMap2[nowKey].unreal = totalOpenMTM; // all open MTM belongs to current period
  monthlyMap2[nowKey].isCurrent = true;

  const monthlyTbody2 = document.getElementById('monthly-perf-tbody');
  if (monthlyTbody2) {
    const mKeys2 = Object.keys(monthlyMap2).sort();
    const MNAMES4 = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    monthlyTbody2.innerHTML = mKeys2.length===0
      ? '<tr><td colspan="6" style="padding:20px;text-align:center;color:var(--text-muted)">No data</td></tr>'
      : mKeys2.map(k => {
        const m=monthlyMap2[k];
        const wr=m.total>0?m.wins/m.total*100:0;
        const [yr,mo]=k.split('-');
        const label=MNAMES4[parseInt(mo)-1]+' '+yr.slice(2);
        const wrColor=wr>=40?'var(--green)':wr>=20?'var(--amber)':'var(--red)';
        const combined=m.pl+(m.unreal||0);
        const plColor=m.pl>=0?'var(--green)':'var(--red)';
        const combColor=combined>=0?'var(--green)':'var(--red)';
        const unreal=m.unreal||0;
        const isNow=m.isCurrent;
        const fmtRs2 = v => (v>=0?'+':'')+'₹'+Math.abs(Math.round(v)).toLocaleString('en-IN');
        return `<tr style="border-bottom:1px solid var(--border)${isNow?';background:rgba(99,179,237,0.06)':''}">
          <td style="padding:7px 10px;font-weight:600">${label}${isNow?' <span style="font-size:10px;color:var(--accent);font-weight:400">live</span>':''}</td>
          <td style="padding:7px 10px;text-align:right;color:var(--text-muted)">${m.total||'—'}</td>
          <td style="padding:7px 10px;text-align:right;font-weight:700;color:${m.total>0?wrColor:'var(--text-muted)'}">${m.total>0?wr.toFixed(0)+'%':'—'}</td>
          <td style="padding:7px 10px;text-align:right;font-weight:600;color:${plColor}">${m.pl!==0?fmtRs2(m.pl):'—'}</td>
          <td style="padding:7px 10px;text-align:right;color:${unreal>=0?'var(--green)':'var(--red)'};font-style:italic">${unreal!==0?fmtRs2(unreal):'—'}</td>
          <td style="padding:7px 10px;text-align:right;font-weight:700;color:${combColor};${isNow?'border-left:2px solid var(--accent)':''}">${isNow||unreal!==0?fmtRs2(combined):(m.pl!==0?fmtRs2(m.pl):'—')}</td>
        </tr>`;
      }).join('');

    // Insight for monthly table
    const insMonthlyTable = document.getElementById('insight-monthly-table');
    if (insMonthlyTable) {
      const currentM = monthlyMap2[nowKey];
      const realisedThis = currentM ? currentM.pl : 0;
      const unrealThis = currentM ? (currentM.unreal||0) : 0;
      const combinedThis = realisedThis + unrealThis;
      if (unrealThis !== 0) {
        const color = combinedThis >= 0 ? 'green' : realisedThis < 0 && combinedThis > 0 ? 'amber' : 'amber';
        const msg = realisedThis < 0 && combinedThis > 0
          ? `⚡ <strong>Current month looks red on realised (${(realisedThis>=0?'+':'')+'₹'+Math.abs(Math.round(realisedThis)).toLocaleString('en-IN')}) but is actually positive when open positions are included.</strong> Unrealised MTM across all open positions: +₹${Math.abs(Math.round(unrealThis)).toLocaleString('en-IN')}. Combined: ${(combinedThis>=0?'+':'')+'₹'+Math.abs(Math.round(combinedThis)).toLocaleString('en-IN')}.<br>→ This is expected for a cut-fast/hold-long strategy — stops close this month, winners stay open. Judge the month by the combined column.`
          : `📊 <strong>Current month (live):</strong> Realised ${(realisedThis>=0?'+':'')+'₹'+Math.abs(Math.round(realisedThis)).toLocaleString('en-IN')} from closed trades · Unrealised ${(unrealThis>=0?'+':'')+'₹'+Math.abs(Math.round(unrealThis)).toLocaleString('en-IN')} MTM on all open positions · Combined ${(combinedThis>=0?'+':'')+'₹'+Math.abs(Math.round(combinedThis)).toLocaleString('en-IN')}.<br>→ The "Combined" column is the true month-to-date picture. Past months show realised only (open positions from those months are now closed or still running).`;
        insMonthlyTable.className = `chart-insight ${color}`;
        insMonthlyTable.innerHTML = msg;
      }
    }
  }

  // ── Win Rate Confidence Interval (Wilson score) ──
  (function() {
    const n = closed.length;
    if (n < 5) return;
    const wins = closed.filter(t => t.finalPlPct > 0).length;
    const p = wins / n;
    const z = 1.96; // 95% CI
    const denom = 1 + z*z/n;
    const centre = (p + z*z/(2*n)) / denom;
    const margin = (z * Math.sqrt(p*(1-p)/n + z*z/(4*n*n))) / denom;
    const lo = Math.max(0, (centre - margin) * 100);
    const hi = Math.min(100, (centre + margin) * 100);
    const ciPctEl = document.getElementById('perf-wr-ci-pct');
    const ciMarginEl = document.getElementById('perf-wr-ci-margin');
    const ciVerdictEl = document.getElementById('perf-wr-ci-verdict');
    if (ciPctEl) { ciPctEl.textContent = (p*100).toFixed(0) + '%'; ciPctEl.style.color = p >= 0.4 ? 'var(--green)' : p >= 0.2 ? 'var(--amber)' : 'var(--red)'; }
    if (ciMarginEl) ciMarginEl.textContent = '±' + (margin*100).toFixed(0) + '%';
    const tradesNeeded = Math.max(0, Math.round(100 - n));
    if (ciVerdictEl) {
      const range = `True WR likely between <strong>${lo.toFixed(0)}%–${hi.toFixed(0)}%</strong> (95% confidence, n=${n})`;
      if (n < 30) ciVerdictEl.innerHTML = `⚠ Too few trades to trust this number. ${range}. Need ${tradesNeeded}+ more closed trades for statistical confidence.`;
      else if (n < 100) ciVerdictEl.innerHTML = `${range}. Need ${tradesNeeded} more closed trades for high confidence. <span style="color:var(--text-muted)">Don't abandon strategy yet.</span>`;
      else ciVerdictEl.innerHTML = `✓ Statistically meaningful. ${range}. Your edge is confirmed by sample size.`;
      ciVerdictEl.style.color = n >= 100 ? 'var(--green)' : n >= 30 ? 'var(--amber)' : 'var(--red)';
    }
  })();

  // ── P&L Distribution Skew ──
  (function() {
    if (closed.length < 5) return;
    const vals = closed.map(t => t.finalPlPct);
    const mean = vals.reduce((s,v) => s+v, 0) / vals.length;
    const variance = vals.reduce((s,v) => s + Math.pow(v-mean, 2), 0) / vals.length;
    const sd = Math.sqrt(variance);
    const skew = sd > 0 ? vals.reduce((s,v) => s + Math.pow((v-mean)/sd, 3), 0) / vals.length : 0;
    const rightTailCount = closed.filter(t => t.finalPlPct > 10).length;
    const rightTailPct = (rightTailCount / closed.length * 100).toFixed(0);
    const skewEl = document.getElementById('perf-skew-val');
    const tailEl = document.getElementById('perf-skew-tail');
    const verdictEl = document.getElementById('perf-skew-verdict');
    if (skewEl) {
      skewEl.textContent = (skew >= 0 ? '+' : '') + skew.toFixed(2);
      skewEl.style.color = skew > 0.3 ? 'var(--green)' : skew > -0.3 ? 'var(--amber)' : 'var(--red)';
    }
    if (tailEl) tailEl.textContent = rightTailPct + '%';
    if (verdictEl) {
      if (skew > 0.5) verdictEl.innerHTML = `<span style="color:var(--green)">✓ Strong positive skew</span> — your distribution has a long right tail of big winners. This is the ideal SST-Hybrid outcome: losses held small, winners allowed to run. Keep cutting losses fast and running winners.`;
      else if (skew > 0) verdictEl.innerHTML = `<span style="color:var(--amber)">~ Mild positive skew</span> — leaning right but not strongly. ${rightTailPct}% of trades are +10% winners. Ideally this grows as you hold winners longer.`;
      else if (skew > -0.5) verdictEl.innerHTML = `<span style="color:var(--amber)">⚠ Near-neutral skew</span> — wins and losses are roughly symmetric. Momentum system should have positive skew. Check if you are cutting winners too early.`;
      else verdictEl.innerHTML = `<span style="color:var(--red)">🚨 Negative skew</span> — you have more large losses than large wins. This is the wrong shape for a momentum system. Review stop discipline — are losers running past plan?`;
    }
  })();

  // ── SQN Score (Van Tharp) ──
  try {
    const closedWithPl = closed.filter(t => t.finalPlPct !== 0);
    if (closedWithPl.length >= 5) {
      const expR = closedWithPl.reduce((s,t) => s + t.finalPlPct, 0) / closedWithPl.length;
      const variance = closedWithPl.reduce((s,t) => s + Math.pow(t.finalPlPct - expR, 2), 0) / closedWithPl.length;
      const stdR = Math.sqrt(variance);
      const sqn = stdR > 0 ? (expR / stdR) * Math.sqrt(closedWithPl.length) : 0;
      const sqnEl = document.getElementById('perf-sqn-score');
      const ratingEl = document.getElementById('perf-sqn-rating');
      const badgeEl = document.getElementById('perf-sqn-badge');
      const markerEl = document.getElementById('perf-sqn-you-marker');
      if (sqnEl) { sqnEl.textContent = sqn.toFixed(2); sqnEl.style.color = sqn >= 3 ? 'var(--green)' : sqn >= 2 ? 'var(--accent)' : sqn >= 1.6 ? 'var(--amber)' : 'var(--red)'; }
      let rating = '', badgeCls = '', advice = '';
      if (sqn >= 5) { rating = 'Super System'; badgeCls = 'badge-green'; advice = 'Exceptional edge — scale with confidence'; }
      else if (sqn >= 3) { rating = 'Excellent'; badgeCls = 'badge-green'; advice = 'Strong system quality — maintain discipline'; }
      else if (sqn >= 2) { rating = 'Good'; badgeCls = 'badge-blue'; advice = 'Tradeable edge — continue refining entry quality'; }
      else if (sqn >= 1.6) { rating = 'Average'; badgeCls = 'badge-amber'; advice = 'Marginal edge — focus on A-grade setups only'; }
      else { rating = 'Below threshold'; badgeCls = 'badge-red'; advice = 'System needs improvement — review setup criteria'; }
      if (ratingEl) ratingEl.textContent = rating;
      if (badgeEl) { badgeEl.className = 'stat-badge ' + badgeCls; badgeEl.textContent = advice; }
      if (markerEl) markerEl.innerHTML = `Your score: <strong style="color:var(--accent)">${sqn.toFixed(2)}</strong> (${rating}) · based on ${closedWithPl.length} closed trades`;
    }
  } catch(e) { console.error('SQN error:', e); }
}

// ── CLOSED TRADES TABLE ───────────────────────────────
function renderClosedTradesReal(closed) {
  const tbody = document.getElementById('closed-trades-tbody');
  if (!tbody) return;
  const sorted = [...closed].sort((a, b) => parseDate(b.closeDate) - parseDate(a.closeDate));
  tbody.innerHTML = sorted.map(t => {
    const pnlClass = t.finalPlPct >= 0 ? 'pnl-pos' : 'pnl-neg';
    const invested = t.totalInvested || t.positionSize || 0;
    return `<tr>
      <td><span class="stock-name">${t.stock}</span></td>
      <td>${t.openDate || '—'}</td>
      <td>${t.closeDate || '—'}</td>
      <td>${t.age || '—'}d</td>
      <td>₹${(t.entryPrice||0).toLocaleString('en-IN')}</td>
      <td style="color:var(--text-secondary)">${invested ? '₹'+Math.round(invested).toLocaleString('en-IN') : '—'}</td>
      <td class="${pnlClass}">${t.finalPlPct >= 0 ? '+' : ''}${(t.finalPlPct||0).toFixed(1)}%</td>
      <td class="${t.finalPl >= 0 ? 'pnl-pos' : 'pnl-neg'}">${(t.finalPl||0) >= 0 ? '+' : ''}₹${Math.abs(Math.round(t.finalPl||0)).toLocaleString('en-IN')}</td>
    </tr>`;
  }).join('');
}

