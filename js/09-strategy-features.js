// ── STRATEGY PAGE ─────────────────────────────────────────────────────────

const STRAT_RULES_KEY = 'tj_strategy_rules_v1';
const STRAT_LOG_KEY   = 'tj_strategy_log_v1';

const STRAT_DEFAULT_RULES = {
  entry: `• Universe: Fundamentally strong stocks above 200 EMA and 50 EMA\n• Signal: Stock touches 21-Day High (breakout candidate)\n• Action: Place GTT order at the 21-Day High price — entry triggers automatically when price breaks out\n• All four setup types work: Breakout, Pullback, 50 EMA Pullback, 10 EMA Pullback\n• Never chase — if GTT misses, wait for the next 21DH signal`,
  stop: `• SST Trailing Stop — NO hard stop loss\n\n  IN PROFIT (P&L > 0):\n  • Hold position — do nothing unless at lock-in or target zone\n  • At 6% profit (lock-in zone): trailing SL becomes active — verify GTT is set\n  • At 7%+ (target zone): raise GTT further to lock in more profit\n  • Hold indefinitely while fundamentals are intact\n\n  IN LOSS (P&L < 0):\n  • If stock is above 200 EMA AND 50 EMA: place a new GTT at 21-Day High for 50% add-on qty\n  • If stock drops below 50 EMA: hold indefinitely, do nothing — wait for structure to return\n  • No hard stop loss — exit only on genuine fundamental deterioration of the company`,
  profit: `• Lock-in at 6%: trailing SL activates — minimum 6% profit is protected\n• At 7%+: raise trailing SL higher to capture more of the move\n• Continue trailing as long as stock holds above support\n• No fixed profit target — let the trailing SL do the exiting\n• Hold for weeks or months if the trend is intact`,
  sizing: `• Base position size: ₹20,000 per trade\n• Increase: +₹1,000 every 100 closed trades\n• Hard cap: 0.8% of portfolio\n• Add-on size: 50% of current position size (when adding to a losing trade above 200+50 EMA)\n• Max open positions: 200`,
  exit: `• Exit only when trailing SL is hit (GTT triggers)\n• In profit: GTT trailing SL at 6%+ locks exit automatically\n• In loss above 200+50 EMA: wait and consider adding — SST expects recovery on strong stocks\n• In loss below 50 EMA: hold, no exit — wait for structure return\n• Full exit only on fundamental company issue (earnings collapse, fraud, sector disruption)\n• Time-based exits: not used — hold as long as fundamentals and trend are intact`,
  mindset: `• This is a high-WR system — target ≥70% win rate on closed trades\n• Losses are held until recovery (above 200+50 EMA) — this is intentional\n• Patience is the edge: GTT entries are automatic, no screen time needed\n• Never add below 50 EMA — the structure is broken, wait for it to rebuild\n• The system works on volume: 200 open positions, ₹20K each, diversified across N100`
};

function loadStrategyRules() {
  try { return JSON.parse(localStorage.getItem(STRAT_RULES_KEY)) || STRAT_DEFAULT_RULES; }
  catch(e) { return STRAT_DEFAULT_RULES; }
}
function saveStrategyRulesData(rules) {
  localStorage.setItem(STRAT_RULES_KEY, JSON.stringify(rules));
}
function loadStrategyLog() {
  try { return JSON.parse(localStorage.getItem(STRAT_LOG_KEY)) || []; }
  catch(e) { return []; }
}
function saveStrategyLogData(log) {
  localStorage.setItem(STRAT_LOG_KEY, JSON.stringify(log));
}

const STRAT_CAT_EMOJI = { 'Entry':'🎯','Stop Loss':'🛑','Profit Taking':'💰','Position Sizing':'⚖️','Exit Rules':'🚫','Mindset':'🧠','General':'📝' };
const STRAT_CAT_COLOR = { 'Entry':'var(--accent)','Stop Loss':'var(--red)','Profit Taking':'var(--green)','Position Sizing':'#60a5fa','Exit Rules':'var(--amber)','Mindset':'#a78bfa','General':'var(--text-secondary)' };

function renderStrategyPage() {
  const rules = loadStrategyRules();
  const renderBullets = (text) => text.split('\n').map(line => {
    const trimmed = line.trim();
    if (!trimmed) return '';
    const isIndent = line.startsWith('  ');
    return `<div style="display:flex;gap:6px;${isIndent?'padding-left:14px;':''}margin-bottom:3px">
      <span style="color:var(--text-muted);flex-shrink:0;font-size:11px;margin-top:2px">${isIndent?'·':'•'}</span>
      <span>${trimmed.replace(/^[•·]\s*/,'')}</span>
    </div>`;
  }).join('');

  const fields = [
    ['strat-entry', rules.entry],
    ['strat-stop', rules.stop],
    ['strat-profit', rules.profit],
    ['strat-sizing', rules.sizing],
    ['strat-exit', rules.exit],
    ['strat-mindset', rules.mindset],
  ];
  fields.forEach(([id, text]) => {
    const el = document.getElementById(id);
    if (el) el.innerHTML = renderBullets(text || '');
  });

  // Populate edit textareas
  const edits = [
    ['strat-edit-entry', rules.entry],
    ['strat-edit-stop', rules.stop],
    ['strat-edit-profit', rules.profit],
    ['strat-edit-sizing', rules.sizing],
    ['strat-edit-exit', rules.exit],
    ['strat-edit-mindset', rules.mindset],
  ];
  edits.forEach(([id, text]) => { const el = document.getElementById(id); if (el) el.value = text || ''; });

  renderStrategyChangelog();
}

function saveStrategyRules() {
  const rules = {
    entry: document.getElementById('strat-edit-entry').value,
    stop: document.getElementById('strat-edit-stop').value,
    profit: document.getElementById('strat-edit-profit').value,
    sizing: document.getElementById('strat-edit-sizing').value,
    exit: document.getElementById('strat-edit-exit').value,
    mindset: document.getElementById('strat-edit-mindset').value,
  };
  saveStrategyRulesData(rules);
  renderStrategyPage();
  // Collapse edit panel
  const panel = document.getElementById('strat-edit-panel');
  if (panel) panel.style.display = 'none';
  showToast('Strategy rules saved');
}

function renderStrategyChangelog() {
  const log = loadStrategyLog().sort((a,b) => new Date(b.date) - new Date(a.date));
  const container = document.getElementById('strat-changelog');
  const empty = document.getElementById('strat-changelog-empty');
  const countEl = document.getElementById('strat-log-count');
  if (!container) return;
  if (countEl) countEl.textContent = log.length + ' entr' + (log.length === 1 ? 'y' : 'ies');
  if (!log.length) {
    container.innerHTML = '';
    if (empty) empty.style.display = 'block';
    return;
  }
  if (empty) empty.style.display = 'none';
  container.innerHTML = log.map((entry, i) => {
    const color = STRAT_CAT_COLOR[entry.category] || 'var(--text-secondary)';
    const emoji = STRAT_CAT_EMOJI[entry.category] || '📝';
    const dateStr = entry.date ? new Date(entry.date + 'T00:00:00').toLocaleDateString('en-IN', { day:'numeric', month:'short', year:'numeric' }) : '';
    return `<div style="border:1px solid var(--border);border-radius:10px;overflow:hidden;background:var(--surface)">
      <div style="display:flex;align-items:flex-start;gap:12px;padding:14px 16px">
        <div style="width:40px;height:40px;border-radius:10px;background:${color}22;display:flex;align-items:center;justify-content:center;font-size:20px;flex-shrink:0">${emoji}</div>
        <div style="flex:1;min-width:0">
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:4px">
            <span style="font-size:11px;font-weight:700;color:${color};background:${color}18;padding:2px 8px;border-radius:8px">${entry.category}</span>
            <span style="font-size:11px;color:var(--text-muted)">${dateStr}</span>
          </div>
          <div style="font-size:14px;font-weight:700;color:var(--text-primary);margin-bottom:6px">${entry.title || ''}</div>
          ${entry.why ? `<div style="font-size:12px;color:var(--text-secondary);line-height:1.6;margin-bottom:8px">${entry.why}</div>` : ''}
          ${(entry.oldRule || entry.newRule) ? `<div style="display:flex;gap:8px;flex-wrap:wrap">
            ${entry.oldRule ? `<div style="flex:1;min-width:180px;background:var(--red-soft,rgba(239,68,68,0.08));border:1px solid rgba(239,68,68,0.2);border-radius:6px;padding:8px 10px">
              <div style="font-size:10px;font-weight:700;color:var(--red);text-transform:uppercase;letter-spacing:0.05em;margin-bottom:3px">Before</div>
              <div style="font-size:12px;color:var(--text-secondary)">${entry.oldRule}</div>
            </div>` : ''}
            ${entry.newRule ? `<div style="flex:1;min-width:180px;background:rgba(52,199,89,0.08);border:1px solid rgba(52,199,89,0.2);border-radius:6px;padding:8px 10px">
              <div style="font-size:10px;font-weight:700;color:var(--green);text-transform:uppercase;letter-spacing:0.05em;margin-bottom:3px">After</div>
              <div style="font-size:12px;color:var(--text-secondary)">${entry.newRule}</div>
            </div>` : ''}
          </div>` : ''}
        </div>
        <div style="display:flex;gap:6px;flex-shrink:0">
          <button onclick="editStrategyLog(${i})" title="Edit" style="background:none;border:1px solid var(--border);border-radius:6px;padding:4px 8px;font-size:11px;cursor:pointer;color:var(--text-muted)">✏️</button>
          <button onclick="deleteStrategyLog(${i})" title="Delete" style="background:none;border:1px solid var(--border);border-radius:6px;padding:4px 8px;font-size:11px;cursor:pointer;color:var(--text-muted)">🗑</button>
        </div>
      </div>
    </div>`;
  }).join('');
}

function openStrategyEditor(editIndex) {
  const modal = document.getElementById('strat-modal');
  const titleEl = document.getElementById('strat-modal-title');
  const editIdEl = document.getElementById('strat-modal-edit-id');
  if (!modal) return;
  // Set today's date
  const today = new Date();
  const yyyy = today.getFullYear(), mm = String(today.getMonth()+1).padStart(2,'0'), dd = String(today.getDate()).padStart(2,'0');
  document.getElementById('strat-log-date').value = `${yyyy}-${mm}-${dd}`;
  if (editIndex !== undefined) {
    const log = loadStrategyLog();
    const entry = log[editIndex];
    if (entry) {
      document.getElementById('strat-log-date').value = entry.date || '';
      document.getElementById('strat-log-cat').value = entry.category || 'General';
      document.getElementById('strat-log-title').value = entry.title || '';
      document.getElementById('strat-log-why').value = entry.why || '';
      document.getElementById('strat-log-old').value = entry.oldRule || '';
      document.getElementById('strat-log-new').value = entry.newRule || '';
      if (titleEl) titleEl.textContent = 'Edit Rule Change';
      if (editIdEl) editIdEl.textContent = editIndex;
    }
  } else {
    document.getElementById('strat-log-cat').value = 'General';
    document.getElementById('strat-log-title').value = '';
    document.getElementById('strat-log-why').value = '';
    document.getElementById('strat-log-old').value = '';
    document.getElementById('strat-log-new').value = '';
    if (titleEl) titleEl.textContent = 'Log a Rule Change';
    if (editIdEl) editIdEl.textContent = '';
  }
  modal.style.display = 'flex';
}

function closeStrategyEditor() {
  const modal = document.getElementById('strat-modal');
  if (modal) modal.style.display = 'none';
}

function saveStrategyLog() {
  const date = document.getElementById('strat-log-date').value;
  const category = document.getElementById('strat-log-cat').value;
  const title = document.getElementById('strat-log-title').value.trim();
  const why = document.getElementById('strat-log-why').value.trim();
  const oldRule = document.getElementById('strat-log-old').value.trim();
  const newRule = document.getElementById('strat-log-new').value.trim();
  if (!title) { alert('Please enter what changed.'); return; }
  const log = loadStrategyLog();
  const editIdEl = document.getElementById('strat-modal-edit-id');
  const editIndex = editIdEl && editIdEl.textContent !== '' ? parseInt(editIdEl.textContent) : -1;
  const entry = { date, category, title, why, oldRule, newRule };
  if (editIndex >= 0 && editIndex < log.length) {
    log[editIndex] = entry;
  } else {
    log.unshift(entry);
  }
  saveStrategyLogData(log);
  closeStrategyEditor();
  renderStrategyChangelog();
  showToast('Rule change logged');
}

function editStrategyLog(index) {
  openStrategyEditor(index);
}

function deleteStrategyLog(index) {
  if (!confirm('Delete this log entry?')) return;
  const log = loadStrategyLog();
  log.splice(index, 1);
  saveStrategyLogData(log);
  renderStrategyChangelog();
}

// ── END STRATEGY PAGE ──────────────────────────────────────────────────────

window.onerror = function(msg, src, line, col, err) {
  // ApexCharts CDN failures are handled gracefully with try/catch — don't show banner
  if (typeof msg === 'string' && msg.includes('ApexCharts')) return;
  const el = document.getElementById('js-error-banner');
  if (el) { el.style.display = 'block'; el.textContent = '⚠ JS Error: ' + msg + ' (line ' + line + ')'; }
};

document.addEventListener('DOMContentLoaded', () => {
  const savedTheme = localStorage.getItem('tj_theme');
  if (savedTheme) {
    document.documentElement.setAttribute('data-theme', savedTheme);
    const btn = document.querySelector('[onclick="toggleTheme()"]');
    if (btn) btn.textContent = savedTheme === 'dark' ? '☀️' : '🌙';
  }

  // ── Keyboard accessibility: make onclick divs navigable via Tab + Enter/Space ──
  document.querySelectorAll('.card [onclick]:not(button):not(a):not(input):not(select):not(textarea)').forEach(el => {
    if (!el.getAttribute('tabindex')) el.setAttribute('tabindex', '0');
    if (!el.getAttribute('role')) el.setAttribute('role', 'button');
    el.addEventListener('keydown', e => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); el.click(); }
    });
  });

  const lastRefresh = localStorage.getItem('tj_last_refresh');
  if (lastRefresh && Date.now() - parseInt(lastRefresh) > 4 * 60 * 60 * 1000) {
    const ri = document.querySelector('.refresh-info');
    if (ri) ri.textContent = '⚠ Data may be stale — last updated ' + new Date(parseInt(lastRefresh)).toLocaleTimeString('en-IN', {hour:'2-digit',minute:'2-digit'});
    if (ri) ri.style.color = 'var(--amber)';
  }
  populateConfigPage();
  renderColMappings();
  const cfg = loadConfig();
  if (cfg.url) {
    // user, 2026-12-26: the legacy sheet is fetched ON DEMAND only (opening the Sheet Dashboard tab, or its own refresh), never at page load
  } else {
    renderPositions([]);
    const ri = document.querySelector('.refresh-info');
    if (ri) ri.textContent = 'No data — configure in Config tab';
  }
  window._strategy = 'swing'; // default strategy on load
  // Seed strategy log with known historical rule changes if first visit
  if (!localStorage.getItem(STRAT_LOG_KEY)) {
    const seedLog = [
      { date: '2026-07-25', category: 'Stop Loss', title: 'Switched to SST-Hybrid trailing stop — no hard stop', why: 'Old Minervini two-phase stop was shaking out too many fundamentally strong stocks. SST holds indefinitely when above 200+50 EMA, trailing via GTT at 6% profit floor.', oldRule: 'Hard stop via 7-Day Low / 50 EMA two-phase rule', newRule: 'No hard stop: trailing SL at 6%+, add when in loss above 200+50 EMA, hold below 50 EMA' },
      { date: '2026-07-25', category: 'Position Sizing', title: 'Changed to ₹20,000 base position size', why: 'SST uses fixed position size rather than risk-based sizing. ₹20K per trade with +₹1K every 100 closed trades. 0.8% portfolio cap still applies.', oldRule: '₹1,000 risk per trade (risk-based), +₹500 every 100 trades', newRule: '₹20,000 per position (fixed), +₹1,000 every 100 closed trades, cap 0.8% of portfolio' },
    ];
    saveStrategyLogData(seedLog);
  }
});

// ════════════════════════════════════════════════════════════════════════════
// ██  SWING MODULE — END                                                    ██
// ════════════════════════════════════════════════════════════════════════════
// Everything above this line is Swing trading journal logic.
// Data source: TRADES sheet · Functions: renderDashboard, renderPositionsReal,
// renderPerfStats, initPerfCharts, renderClosedTradesReal, initAnalysisCharts
// ────────────────────────────────────────────────────────────────────────────

// ════════════════════════════════════════════════════════════════════════════
// ██  F&O MODULE — START                                                    ██
// ════════════════════════════════════════════════════════════════════════════
// Data source: NSEFO sheet · Strategy: Credit spreads (put spread / call spread)
// Functions prefixed fno* · Entry point: switchStrategy('fno')
// Completely isolated — no shared state with Swing module except cfg.url
// ────────────────────────────────────────────────────────────────────────────

// spreadActive is now 'CALL' | 'PUT' | 'CALLPUT' | '' — helper functions
function fnoHasSpread(s)    { return s.spreadActive === 'CALL' || s.spreadActive === 'PUT' || s.spreadActive === 'CALLPUT'; }
function fnoSpreadLabel(s)  { return s.spreadActive === 'CALLPUT' ? 'CALL+PUT' : s.spreadActive || ''; }
function fnoHasPutSpread(s) { return s.spreadActive === 'PUT'  || s.spreadActive === 'CALLPUT'; }
function fnoHasCallSpread(s){ return s.spreadActive === 'CALL' || s.spreadActive === 'CALLPUT'; }

function fnoScore(s) {
  // Bullish signals (max 6)
  const bull = [s.ema200, s.ema50, s.ema20, s.haColour.toLowerCase()==='green',
    s.ath||s.wk52h||s.nd21||s.nd7, s.hasGapUp].filter(Boolean).length;
  // Bearish signals (max 4)
  const bear = [!s.ema200, !s.ema50, !s.ema20, s.haColour.toLowerCase()==='red'].filter(Boolean).length;
  return { bull, bear };
}

function fnoTrend(s) {
  const { bull, bear } = fnoScore(s);
  if (bull >= 4) return 'bullish';
  if (bear >= 3) return 'bearish';
  return 'mixed';
}

// Fresh EMA cross today — stronger/timelier than "already above/below" (which could be 40 days old)
function fnoFreshCross(s) {
  const crosses = [];
  if (s.ema200cross) crosses.push('200E');
  if (s.ema50cross)  crosses.push('50E');
  if (s.ema21cross)  crosses.push('21E');
  return crosses;
}

function fnoAction(s) {
  const trend = fnoTrend(s);
  const haRed = s.haColour.toLowerCase() === 'red';
  const haRedToday = haRed && s.haChanged;
  if (fnoHasPutSpread(s) && haRedToday) return 'add-call'; // PUT spread active + candle flipped red → add call leg
  // Hard gate: put spreads REQUIRE stock above 200 EMA — selling puts below 200 EMA is structurally wrong
  if (trend === 'bullish' && !haRed && s.ema200) return 'put-spread';
  // Call spreads: bearish trend regardless of 200 EMA (intermediate downtrend valid above 200 EMA too)
  if (trend === 'bearish' || (haRedToday && !fnoHasSpread(s))) return 'call-spread';
  return 'wait';
}

async function fetchFnoData() {
  const cfg = loadConfig();
  if (!cfg.url) return null;
  const params = new URLSearchParams({ mode: 'fno', sheet: 'NSEFO', key: cfg.key || '' });
  params.append('_t', Date.now());
  try {
    const res = await fetch(cfg.url + '?' + params.toString(), { redirect: 'follow', cache: 'no-store' });
    const data = await res.json();
    if (!data.success) throw new Error(data.error || 'Unknown');
    return data;
  } catch(e) {
    showToast('F&O fetch error: ' + e.message, 'red');
    return null;
  }
}

async function refreshFnoData() {
  const btn = document.querySelector('[title="Refresh"]');
  if (btn) { btn.textContent = '⟳'; btn.disabled = true; }
  document.body.classList.add('loading');
  const data = await fetchFnoData();
  document.body.classList.remove('loading');
  if (btn) { btn.textContent = '↻'; btn.disabled = false; }
  if (!data) {
    const alertsEl = document.getElementById('fno-alerts');
    if (alertsEl) alertsEl.innerHTML = '<div style="padding:16px;color:var(--red);font-size:13px">⚠ Could not load F&O data. Check: (1) sheet script redeployed with new version? (2) NSEFO sheet name correct?</div>';
    return;
  }
  window._fnoData = data;
  fnoRenderBrokerTabs(data.watchlist);
  const list = fnoFilteredWatchlist();
  renderFnoDashboard(list);
  renderFnoWatchlist(list);
  const ri = document.querySelector('.refresh-info');
  if (ri) ri.textContent = 'F&O updated ' + new Date().toLocaleTimeString('en-IN', {hour:'2-digit',minute:'2-digit'});
  showToast('F&O data refreshed ✓', 'green');
}

function renderFnoDashboard(watchlist) {
  const set = (id,v) => { const el=document.getElementById(id); if(el) el.textContent=v; };

  // ── NIFTYBEES Market Direction ──
  // Always read from full watchlist (not broker-filtered) so it always shows
  const allList = window._fnoData ? window._fnoData.watchlist : watchlist;
  const niftybees = allList.find(s => s.stock && /NIFTY.*BEES|NIFTYBEES/i.test(s.stock));
  const trendEl    = document.getElementById('fno-market-trend');
  const trendLabel = document.getElementById('fno-trend-label');
  const trendSub   = document.getElementById('fno-trend-sub');
  const trendBias  = document.getElementById('fno-trend-bias');
  if (niftybees && trendEl) {
    const above50 = niftybees.ema50;   // 50 EMA ABOVE
    const above21 = niftybees.ema20;   // 50 EMA ABOVE (col K in sheet = ema20 field)
    const above200 = niftybees.ema200;
    if (above50 && above21) {
      trendEl.style.background = 'rgba(34,197,94,0.1)';
      trendEl.style.borderLeft = '4px solid var(--green)';
      if (trendLabel) { trendLabel.textContent = '📈 Uptrend'; trendLabel.style.color = 'var(--green)'; }
      if (trendSub)   trendSub.textContent = 'NIFTYBEES above 50 EMA & 50 EMA — favour Put Spreads';
      if (trendBias)  { trendBias.textContent = above200 ? '✓ Also above 200 EMA — strong bull' : '⚠ Below 200 EMA — intermediate caution'; trendBias.style.color = above200 ? 'var(--green)' : 'var(--amber)'; }
    } else if (!above50 && !above21) {
      trendEl.style.background = 'rgba(239,68,68,0.1)';
      trendEl.style.borderLeft = '4px solid var(--red)';
      if (trendLabel) { trendLabel.textContent = '📉 Downtrend'; trendLabel.style.color = 'var(--red)'; }
      if (trendSub)   trendSub.textContent = 'NIFTYBEES below 50 EMA & 50 EMA — favour Call Spreads';
      if (trendBias)  { trendBias.textContent = 'Avoid new Put Spreads'; trendBias.style.color = 'var(--red)'; }
    } else {
      trendEl.style.background = 'rgba(245,158,11,0.1)';
      trendEl.style.borderLeft = '4px solid var(--amber)';
      if (trendLabel) { trendLabel.textContent = '↔ Mixed'; trendLabel.style.color = 'var(--amber)'; }
      if (trendSub)   trendSub.textContent = above50 ? 'NIFTYBEES above 50 EMA but below 50 EMA' : 'NIFTYBEES above 50 EMA but below 50 EMA';
      if (trendBias)  { trendBias.textContent = 'Wait for clearer trend'; trendBias.style.color = 'var(--amber)'; }
    }
  } else if (trendEl) {
    if (trendLabel) { trendLabel.textContent = '— No NIFTYBEES data'; trendLabel.style.color = 'var(--text-muted)'; }
    if (trendSub)   trendSub.textContent = 'Add NIFTYBEES to NSEFO sheet to enable market direction';
  }

  set('fno-total', watchlist.length);
  set('fno-put-cands', watchlist.filter(s => !fnoHasSpread(s) && fnoAction(s)==='put-spread').length);
  set('fno-call-cands', watchlist.filter(s => !fnoHasSpread(s) && fnoAction(s)==='call-spread').length);
  set('fno-add-call-count', watchlist.filter(s => fnoAction(s)==='add-call').length);
  fnoRenderBreadth(watchlist);
  fnoRenderActiveSpreads(watchlist);
  fnoRenderAlerts(watchlist);
  fnoRenderTopCandidates(watchlist);
}

function fnoRenderBreadth(watchlist) {
  const el = document.getElementById('fno-breadth');
  if (!el) return;

  // Always use full unfiltered watchlist for index ETF cards
  const allList = window._fnoData ? window._fnoData.watchlist : watchlist;

  // ── Index ETF definitions (flexible name matching) ──
  const INDEX_ETFS = [
    { label: 'Nifty 50',   regex: /NIFTY.*BEES|NIFTYBEES/i,   tier: 'Large Cap' },
    { label: 'Midcap',     regex: /MIDCAP/i,   tier: 'Mid Cap'   },
    { label: 'Smallcap',   regex: /SMALLCAP/i, tier: 'Small Cap' },
  ];

  const normaliseHA = v => typeof v === 'string' ? v : (v === true ? 'Green' : v === false ? 'Red' : '');

  const etfScore = etf => {
    const ha = normaliseHA(etf.haColour).toLowerCase() === 'green';
    return [etf.ema200, etf.ema50, etf.ema20, ha].filter(Boolean).length; // 0–4
  };

  const etfCard = (etf, label, tier) => {
    if (!etf) return `
      <div style="flex:1;min-width:150px;padding:10px 12px;border-radius:8px;background:var(--surface2);border:1px solid var(--border);opacity:0.5">
        <div style="font-size:11px;font-weight:700;color:var(--text-muted)">${label} <span style="font-weight:400">(${tier})</span></div>
        <div style="font-size:10px;color:var(--text-muted);margin-top:4px">Not in NSEFO sheet</div>
      </div>`;
    const score = etfScore(etf);
    const ha = normaliseHA(etf.haColour);
    const haGrn = ha.toLowerCase() === 'green';
    const haChg = etf.haChanged;
    const regime = score >= 3 ? { label:'Bull', color:'var(--green)', bg:'rgba(34,197,94,0.1)', border:'rgba(34,197,94,0.3)' }
                 : score === 2 ? { label:'Neutral', color:'var(--amber)', bg:'rgba(245,158,11,0.08)', border:'rgba(245,158,11,0.3)' }
                 : { label:'Bear', color:'var(--red)', bg:'rgba(239,68,68,0.08)', border:'rgba(239,68,68,0.3)' };
    const dot = v => `<span style="display:inline-block;width:6px;height:6px;border-radius:50%;margin-right:2px;flex-shrink:0;background:${v ? 'var(--green)' : 'rgba(239,68,68,0.6)'}"></span>`;
    const row = (lbl, val) => `<div style="display:flex;align-items:center;gap:3px;font-size:10px;color:var(--text-secondary)">${dot(val)}${lbl}: <strong style="color:${val?'var(--green)':'var(--red)'}">${val?'✓':'✗'}</strong></div>`;
    return `
      <div style="flex:1;min-width:150px;padding:10px 12px;border-radius:8px;background:${regime.bg};border:1px solid ${regime.border}">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:7px">
          <div>
            <div style="font-size:12px;font-weight:700;color:var(--text-primary)">${label}</div>
            <div style="font-size:10px;color:var(--text-muted)">${tier} · ${etf.stock}</div>
          </div>
          <span style="font-size:10px;font-weight:700;color:${regime.color};padding:2px 8px;border-radius:10px;background:${regime.color}18">${regime.label}</span>
        </div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:2px 6px">
          ${row('200 EMA', etf.ema200)}
          ${row('50 EMA', etf.ema50)}
          ${row('50 EMA', etf.ema20)}
          <div style="display:flex;align-items:center;gap:3px;font-size:10px;color:var(--text-secondary)">${dot(haGrn)}HA: <strong style="color:${ha?(haGrn?'var(--green)':'var(--red)'):'var(--text-muted)'}">${ha||'—'}</strong>${haChg ? ' <span style="color:var(--amber)">🔄</span>':''}</div>
        </div>
        <div style="margin-top:6px;height:4px;border-radius:2px;background:var(--surface2)">
          <div style="width:${score/4*100}%;height:100%;border-radius:2px;background:${regime.color};transition:width .4s"></div>
        </div>
      </div>`;
  };

  // Map ETFs from the full watchlist
  const foundEtfs = INDEX_ETFS.map(def => ({
    ...def,
    etf: allList.find(s => s.stock && def.regex.test(s.stock))
  }));

  // Overall market score (avg of found ETFs)
  const foundOnly = foundEtfs.filter(e => e.etf);
  const avgScore = foundOnly.length > 0 ? foundOnly.reduce((s, e) => s + etfScore(e.etf), 0) / foundOnly.length : null;
  const overallRegime = avgScore === null ? null
    : avgScore >= 3 ? { icon:'🟢', text:'Broad market bullish — put spreads favoured across all caps', color:'var(--green)', bg:'var(--green-soft)' }
    : avgScore >= 2 ? { icon:'⚪', text:'Mixed breadth across cap segments — be selective by tier', color:'var(--amber)', bg:'rgba(245,158,11,0.08)' }
    : { icon:'🔴', text:'Broad market under pressure — call spreads favoured, reduce new put spreads', color:'var(--red)', bg:'var(--red-soft)' };

  // Divergence signal: large cap vs small cap (trend confirmation vs warning)
  const niftyScore   = foundEtfs[0].etf ? etfScore(foundEtfs[0].etf) : null;
  const midcapScore  = foundEtfs[1].etf ? etfScore(foundEtfs[1].etf) : null;
  const smallScore   = foundEtfs[2].etf ? etfScore(foundEtfs[2].etf) : null;
  let divergenceNote = '';
  if (niftyScore !== null && smallScore !== null) {
    if (niftyScore >= 3 && smallScore <= 1) divergenceNote = `⚠ <strong>Large-small divergence</strong>: Nifty bullish but Smallcap bearish — rally is narrow, risk-off in small caps.`;
    else if (niftyScore <= 1 && smallScore >= 3) divergenceNote = `⚠ <strong>Reverse divergence</strong>: Smallcap leading but Nifty weak — speculative, typically unsustainable.`;
    else if (niftyScore >= 3 && smallScore >= 3) divergenceNote = `✅ <strong>Broad participation</strong>: both large and small caps bullish — strong market environment.`;
  }

  // Stock-level breadth (exclude the index ETF rows from the stock count)
  const etfRegexes = INDEX_ETFS.map(d => d.regex);
  const stocks = watchlist.filter(s => !etfRegexes.some(r => r.test(s.stock || '')));
  const total = stocks.length;
  const above200 = stocks.filter(s => s.ema200).length;
  const above50  = stocks.filter(s => s.ema50).length;
  const above20  = stocks.filter(s => s.ema20).length;
  const pct = n => total > 0 ? Math.round(n / total * 100) : 0;
  const p200 = pct(above200), p50 = pct(above50), p20 = pct(above20);
  const barColor = p => p >= 60 ? 'var(--green)' : p >= 40 ? 'var(--amber)' : 'var(--red)';
  const lbl = p => p >= 60 ? 'Bullish' : p >= 40 ? 'Mixed' : 'Bearish';

  const breadthRow = (label, p, n) => `
    <div style="display:flex;align-items:center;gap:10px;margin-bottom:8px">
      <div style="width:56px;font-size:12px;color:var(--text-secondary);flex-shrink:0;font-weight:600">${label}</div>
      <div style="flex:1;height:7px;border-radius:4px;background:var(--border);overflow:hidden">
        <div style="width:${p}%;height:100%;background:${barColor(p)};border-radius:4px;transition:width .4s"></div>
      </div>
      <div style="width:38px;text-align:right;font-size:12px;font-weight:700;color:${barColor(p)}">${p}%</div>
      <div style="width:90px;font-size:10px;color:var(--text-muted)">${n}/${total} · ${lbl(p)}</div>
    </div>`;

  el.innerHTML = `
    ${overallRegime ? `<div style="display:flex;align-items:center;gap:8px;padding:8px 12px;border-radius:8px;background:${overallRegime.bg};margin-bottom:12px;font-size:12px;font-weight:600;color:${overallRegime.color}">${overallRegime.icon} ${overallRegime.text}</div>` : ''}

    <div style="font-size:11px;font-weight:700;color:var(--text-muted);letter-spacing:0.5px;text-transform:uppercase;margin-bottom:8px">Index ETF Regime</div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:${divergenceNote ? '10px' : '16px'}">
      ${foundEtfs.map(e => etfCard(e.etf, e.label, e.tier)).join('')}
    </div>
    ${divergenceNote ? `<div style="font-size:11px;color:var(--text-secondary);margin-bottom:14px;padding:7px 10px;border-radius:6px;background:var(--surface2)">${divergenceNote}</div>` : ''}

    ${total > 0 ? `
    <div style="font-size:11px;font-weight:700;color:var(--text-muted);letter-spacing:0.5px;text-transform:uppercase;margin-bottom:8px">Watchlist Stock Breadth (${total} stocks)</div>
    <div class="card card-sm">
      ${breadthRow('200 EMA', p200, above200)}
      ${breadthRow('50 EMA', p50, above50)}
      ${breadthRow('50 EMA', p20, above20)}
    </div>` : ''}`;
}

function fnoRenderActiveSpreads(watchlist) {
  const el = document.getElementById('fno-active-spreads');
  const countEl = document.getElementById('fno-active-count');
  if (!el) return;
  const active = watchlist.filter(s => fnoHasSpread(s));
  if (countEl) countEl.textContent = active.length + ' active';

  if (active.length === 0) {
    el.innerHTML = '<div style="padding:12px 0;color:var(--text-muted);font-size:13px">No active spreads right now</div>';
    return;
  }

  const rows = active.map(s => {
    const haRed   = s.haColour.toLowerCase() === 'red';
    const haGreen = !haRed;
    const flipped = s.haChanged;
    const spread  = s.spreadActive; // 'CALL', 'PUT', 'CALLPUT'
    const { bull, bear } = fnoScore(s);

    // Score thresholds: bull ≥ 4 = strong bullish, bear ≥ 3 = strong bearish
    const strongBull = bull >= 4;
    const strongBear = bear >= 3;

    let statusIcon, statusText, badge, critical = false;

    if (spread === 'PUT') {
      // PUT spread profits when stock is bullish — threatened by bearish signals
      if (haRed && flipped) {
        critical = true;
        statusIcon = '🔴'; statusText = `candle turned Red today (bear ${bear}/4) — add Call Spread to hedge`;
        badge = `<span class="fno-badge fno-badge-call">Add Call Spread</span>`;
      } else if (haRed || strongBear) {
        const reasons = [haRed ? 'HA Red' : null, strongBear ? `bear ${bear}/4` : null].filter(Boolean).join(', ');
        statusIcon = '⚠'; statusText = `${reasons} — monitor put premium, exit if 2×`;
        badge = `<span class="fno-badge" style="background:var(--amber-soft);color:var(--amber);border:1px solid rgba(245,158,11,.3)">Monitor Premium</span>`;
      } else if (strongBull) {
        statusIcon = '✅'; statusText = `Strong bull (${bull}/6) + HA Green — put spread in strong shape`;
        badge = `<span class="fno-badge fno-badge-put">Strong Hold</span>`;
      } else {
        statusIcon = '✅'; statusText = `HA Green (bull ${bull}/6) — put spread winning`;
        badge = `<span class="fno-badge fno-badge-put">Hold</span>`;
      }

    } else if (spread === 'CALL') {
      // CALL spread profits when stock is bearish — threatened by bullish signals
      if (haGreen && flipped) {
        critical = true;
        statusIcon = '🔴'; statusText = `candle turned Green today (bull ${bull}/6) — bullish reversal threatens call spread`;
        badge = `<span class="fno-badge fno-badge-call">Consider Exit</span>`;
      } else if (haGreen || strongBull) {
        const reasons = [haGreen ? 'HA Green' : null, strongBull ? `bull ${bull}/6` : null].filter(Boolean).join(', ');
        statusIcon = '⚠'; statusText = `${reasons} — bullish pressure, monitor call premium, exit if 2×`;
        badge = `<span class="fno-badge" style="background:var(--amber-soft);color:var(--amber);border:1px solid rgba(245,158,11,.3)">Monitor Premium</span>`;
      } else if (strongBear) {
        statusIcon = '✅'; statusText = `Strong bear (${bear}/4) + HA Red — call spread in strong shape`;
        badge = `<span class="fno-badge fno-badge-put">Strong Hold</span>`;
      } else {
        statusIcon = '✅'; statusText = `HA Red (bear ${bear}/4) — call spread winning`;
        badge = `<span class="fno-badge fno-badge-put">Hold</span>`;
      }

    } else { // CALLPUT
      if (flipped) {
        const leg = haRed ? 'Put leg' : 'Call leg';
        const score = haRed ? `bear ${bear}/4` : `bull ${bull}/6`;
        statusIcon = '⚠'; statusText = `candle flipped — ${leg} under pressure (${score}), monitor that premium`;
        badge = `<span class="fno-badge" style="background:var(--amber-soft);color:var(--amber);border:1px solid rgba(245,158,11,.3)">Check ${haRed ? 'Put' : 'Call'} Leg</span>`;
      } else if (strongBull && !strongBear) {
        statusIcon = '⚠'; statusText = `Strong bull (${bull}/6) — call leg at risk, put leg winning`;
        badge = `<span class="fno-badge" style="background:var(--amber-soft);color:var(--amber);border:1px solid rgba(245,158,11,.3)">Monitor Call Leg</span>`;
      } else if (strongBear && !strongBull) {
        statusIcon = '⚠'; statusText = `Strong bear (${bear}/4) — put leg at risk, call leg winning`;
        badge = `<span class="fno-badge" style="background:var(--amber-soft);color:var(--amber);border:1px solid rgba(245,158,11,.3)">Monitor Put Leg</span>`;
      } else {
        statusIcon = '✅'; statusText = haRed ? `HA Red (bear ${bear}/4) — call leg winning` : `HA Green (bull ${bull}/6) — put leg winning`;
        badge = `<span class="fno-badge fno-badge-put">Hold Both</span>`;
      }
    }

    const spreadBadge = spread === 'CALLPUT'
      ? `<span class="fno-badge fno-badge-active">CALL+PUT</span>`
      : `<span class="fno-badge fno-badge-active">${spread}</span>`;
    const cmpFmt = s.cmp ? '₹' + s.cmp.toLocaleString('en-IN') : '—';
    const pct7dl = s.pctFrom7DL != null && s.pctFrom7DL !== ''
      ? (v => (v >= 0 ? '+' : '') + v.toFixed(1) + '%')(parseFloat(s.pctFrom7DL) * 100) : '—';
    return `<tr class="${critical ? 'fno-row-alert' : ''}">
        <td><span class="stock-name">${s.stock}</span></td>
        <td>${s.broker ? `<span class="fno-tag fno-tag-yes">${s.broker}</span>` : '—'}</td>
        <td>${spreadBadge}</td>
        <td>${cmpFmt}</td>
        <td>${pct7dl}</td>
        <td>${statusIcon} <span style="color:var(--text-secondary)">${statusText}</span></td>
        <td>${badge}</td>
      </tr>`;
  }).join('');

  // Concentration check — use actual spread type from col X
  const putCount  = active.filter(s => fnoHasPutSpread(s)).length;
  const callCount = active.filter(s => fnoHasCallSpread(s)).length;
  const dominant  = putCount >= callCount ? putCount : callCount;
  const dominantLabel = putCount >= callCount ? 'put-spread side' : 'call-spread side';
  const concentrationWarning = active.length >= 3 && (dominant / active.length) >= 0.75
    ? `<div style="padding:10px 14px;font-size:11.5px;color:var(--amber);background:var(--amber-soft);border-bottom:1px solid var(--border)">⚠ <strong>Concentration risk:</strong> ${dominant} of ${active.length} active spreads are on the same ${dominantLabel}. A single market-wide reversal could hit most of these on the same day — consider trimming size on new adds until this balances out.</div>`
    : '';

  // Per-broker concentration — same idea, but split by which broker holds the position (the user's actual risk-management axis)
  const brokerCounts = {};
  active.forEach(s => { const b = s.broker || 'Unassigned'; brokerCounts[b] = (brokerCounts[b]||0) + 1; });
  const brokerEntries = Object.entries(brokerCounts);
  const brokerWarning = brokerEntries.length >= 2 && active.length >= 3
    ? (() => {
        const [topBroker, topCount] = brokerEntries.sort((a,b)=>b[1]-a[1])[0];
        return topCount / active.length >= 0.75
          ? `<div style="padding:10px 14px;font-size:11.5px;color:var(--amber);background:var(--amber-soft);border-bottom:1px solid var(--border)">⚠ <strong>Broker concentration:</strong> ${topCount} of ${active.length} active spreads are with <strong>${topBroker}</strong>. Consider routing new adds to your other broker to keep risk split.</div>`
          : '';
      })()
    : '';

  el.innerHTML = `
    <div class="card" style="padding:0;overflow:hidden;margin-bottom:4px">
      ${concentrationWarning}
      ${brokerWarning}
      <div style="overflow-x:auto">
        <table class="trades-table" style="font-size:12px">
          <thead><tr><th>Stock</th><th>Broker</th><th>Spread</th><th>CMP</th><th>% from 7DL</th><th>Status</th><th>Action</th></tr></thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
      <div style="padding:8px 14px;font-size:11px;color:var(--text-muted);background:var(--surface)">⚠ Exit any spread if premium doubles (2×). Check broker terminal for live premiums.</div>
    </div>`;
}

function fnoRenderAlerts(watchlist) {
  const alertsEl = document.getElementById('fno-alerts');
  if (!alertsEl) return;

  // Compute breadth for market warning
  const total = watchlist.length;
  const p200 = total > 0 ? Math.round(watchlist.filter(s => s.ema200).length / total * 100) : 50;

  const allAlerts = [];
  watchlist.forEach(s => {
    const action = fnoAction(s);
    const { bull, bear } = fnoScore(s);
    const haRed = s.haColour.toLowerCase() === 'red';
    const haGreen = !haRed;
    const extended = parseFloat(s.pctFrom7DL) * 100 > 8;
    const trend = fnoTrend(s);

    if (fnoHasPutSpread(s) && haRed && s.haChanged)
      allAlerts.push({ group:'add-call', score:10, stock:s.stock, spreadType: fnoSpreadLabel(s) });

    if (fnoHasSpread(s) && haRed && !s.haChanged)
      allAlerts.push({ group:'exit-risk', score:5, stock:s.stock, spreadType: fnoSpreadLabel(s) });

    // Today's HA flip — separated into Green (put-spread bucket) and Red (call-spread bucket)
    if (s.haChanged)
      allAlerts.push({ group: haRed ? 'ha-flip-red' : 'ha-flip-green', score: haRed ? bear : bull, stock:s.stock, direction: haRed ? 'down' : 'up' });

    if (!fnoHasSpread(s) && action === 'put-spread')
      allAlerts.push({ group:'new-put', score:bull, stock:s.stock });

    if (!fnoHasSpread(s) && action === 'call-spread')
      allAlerts.push({ group:'new-call', score:bear, stock:s.stock });

    // Reversal signals — extended move + HA flip
    if (extended && haRed && s.haChanged && trend === 'bullish')
      allAlerts.push({ group:'reversal', score: parseFloat(s.pctFrom7DL)*100||0, stock:s.stock,
        reversalType:'top', detail:`${(parseFloat(s.pctFrom7DL)*100).toFixed(1)}% from 7DL · HA just turned Red — momentum fading` });
    if (extended && haGreen && s.haChanged && trend === 'bearish')
      allAlerts.push({ group:'reversal', score: parseFloat(s.pctFrom7DL)*100||0, stock:s.stock,
        reversalType:'bottom', detail:`${(parseFloat(s.pctFrom7DL)*100).toFixed(1)}% from 7DL · HA just turned Green — downtrend may be stalling` });
  });

  const groups = [
    { key:'add-call',     icon:'🔄', label:'Add Call Spread — Action Required',  color:'var(--red)',   bg:'var(--red-soft)',   autoOpen:false },
    { key:'ha-flip-green',icon:'⬆',  label:'Today’s HA Flip — Green (Put Bucket)',  color:'var(--green)', bg:'var(--green-soft)', autoOpen:false },
    { key:'ha-flip-red',  icon:'⬇',  label:'Today’s HA Flip — Red (Call Bucket)',   color:'var(--red)',   bg:'var(--red-soft)',   autoOpen:false },
    { key:'reversal',  icon:'🔁', label:'Reversal Watch — Extended + HA Flip', color:'var(--amber)', bg:'var(--amber-soft)', autoOpen:false },
    { key:'exit-risk', icon:'⚠',  label:'Exit Risk — Monitor Premium',       color:'var(--amber)', bg:'var(--amber-soft)', autoOpen:false },
    { key:'new-put',   icon:'🟢', label:'New Put Spread Candidates',          color:'var(--green)', bg:'var(--green-soft)', autoOpen:false },
    { key:'new-call',  icon:'⬇',  label:'New Call Spread Candidates',         color:'var(--red)',   bg:'var(--red-soft)',   autoOpen:false },
  ];

  const marketWarning = p200 < 40
    ? `<div class="alert-banner alert-red" style="margin-bottom:8px"><div class="alert-icon">📉</div><div class="alert-text"><div class="alert-title">Market broadly bearish — only ${p200}% above 200 EMA</div><div class="alert-desc">Avoid new put spreads. Focus on call spreads or stay flat until breadth recovers above 40%.</div></div></div>`
    : '';

  const rendered = groups.map(g => {
    const items = allAlerts.filter(a => a.group === g.key).sort((a,b) => b.score - a.score);
    if (items.length === 0) return '';
    const isOpen = g.autoOpen;

    const thead = `<tr><th>Stock</th><th>Alert</th><th>Action</th></tr>`;

    const tbody = items.map(a => {
      const s = watchlist.find(w => w.stock === a.stock);
      if (!s) return '';
      const { bull, bear } = fnoScore(s);
      const trend = fnoTrend(s);
      const haRed = s.haColour.toLowerCase() === 'red';
      const extended = parseFloat(s.pctFrom7DL) * 100 > 8;

      const brokerTag = s.broker ? ` <span class="fno-tag fno-tag-yes" style="margin-left:4px">${s.broker}</span>` : '';

      if (g.key === 'reversal') {
        const badge = a.reversalType === 'top'
          ? `<span class="fno-badge fno-badge-call">⬇ Possible Top</span>`
          : `<span class="fno-badge fno-badge-put">⬆ Possible Bottom</span>`;
        return `<tr>
          <td><span class="stock-name">${s.stock}</span>${brokerTag}</td>
          <td style="color:var(--text-secondary)">${a.detail}</td>
          <td>${badge}</td>
        </tr>`;
      }

      if (g.key === 'ha-flip-green') {
        const ctx = fnoHasSpread(s)
          ? `Active ${fnoSpreadLabel(s)} spread — momentum improving, watch for early exit on the put spread hedge`
          : trend === 'bullish' ? `Confirms uptrend (${bull}/6 bullish) — fresh put spread candidate`
          : `Early flip only — trend not confirmed yet (${bull}/6 bullish)`;
        return `<tr>
          <td><span class="stock-name">${s.stock}</span>${brokerTag}</td>
          <td style="color:var(--text-secondary)">${ctx}</td>
          <td><span class="fno-badge fno-badge-put">⬆ Flipped Green</span></td>
        </tr>`;
      }

      if (g.key === 'ha-flip-red') {
        const ctx = fnoHasSpread(s)
          ? `Active ${fnoSpreadLabel(s)} spread — this is your Add Call Spread trigger`
          : trend === 'bearish' ? `Confirms downtrend (${bear}/4 bearish) — fresh call spread candidate`
          : `Early flip only — trend not confirmed yet (${bear}/4 bearish)`;
        return `<tr>
          <td><span class="stock-name">${s.stock}</span>${brokerTag}</td>
          <td style="color:var(--text-secondary)">${ctx}</td>
          <td><span class="fno-badge fno-badge-call">⬇ Flipped Red</span></td>
        </tr>`;
      }

      const freshTag = ` · <span style="color:${extended ? 'var(--amber)' : 'var(--green)'}">${extended ? '⚠ extended from 7DL — chase risk' : '✓ fresh signal'}</span>`;
      const alertText = g.key==='add-call'
        ? `candle turned Red today · spread active`
        : g.key==='exit-risk'
          ? `candle is Red (ongoing) · check if premium doubled`
          : g.key==='new-put'
            ? `${bull}/6 bullish signals${freshTag}`
            : `${bear}/4 bearish signals${freshTag}`;

      const actionBadge = g.key==='add-call'
        ? `<span class="fno-badge fno-badge-call">🔄 Add Call</span>`
        : g.key==='exit-risk'
          ? `<span class="fno-badge" style="background:var(--amber-soft);color:var(--amber);border:1px solid rgba(245,158,11,.3)">⚠ Monitor</span>`
          : g.key==='new-put'
            ? `<span class="fno-badge fno-badge-put">🟢 Put Spread</span>`
            : `<span class="fno-badge fno-badge-call">⬇ Call Spread</span>`;

      return `<tr>
        <td><span class="stock-name">${s.stock}</span>${brokerTag}</td>
        <td style="color:var(--text-secondary)">${alertText}</td>
        <td>${actionBadge}</td>
      </tr>`;
    }).join('');

    return `
      <div class="alert-group" style="margin-bottom:6px">
        <div class="alert-group-header${isOpen?' open':''}" id="fno-ag-hdr-${g.key}"
             style="background:${g.bg};color:${g.color};cursor:pointer"
             onclick="toggleFnoAlertGroup('${g.key}')">
          <span style="font-size:14px">${g.icon}</span>
          <span style="flex:1;font-size:12px;font-weight:700">${g.label}</span>
          <span style="background:${g.bg};border:1px solid ${g.color}30;color:${g.color};padding:1px 8px;border-radius:10px;font-size:11px;font-weight:700">${items.length}</span>
          <span class="ag-chevron" style="color:${g.color}">${isOpen?'▼':'▶'}</span>
        </div>
        <div class="alert-group-body${isOpen?' open':''}" id="fno-ag-body-${g.key}" style="padding:0">
          <div style="overflow-x:auto">
            <table class="trades-table" style="font-size:12px">
              <thead>${thead}</thead>
              <tbody>${tbody}</tbody>
            </table>
          </div>
        </div>
      </div>`;
  }).join('');

  alertsEl.innerHTML = marketWarning + (rendered.trim() || '<div style="padding:16px;text-align:center;color:var(--text-muted);font-size:13px">✓ No alerts — watchlist within parameters</div>');
}

function toggleFnoAlertGroup(key) {
  const hdr  = document.getElementById('fno-ag-hdr-' + key);
  const body = document.getElementById('fno-ag-body-' + key);
  if (!hdr || !body) return;
  const isOpen = hdr.classList.toggle('open');
  body.classList.toggle('open', isOpen);
  hdr.querySelector('.ag-chevron').textContent = isOpen ? '▼' : '▶';
}

function fnoRenderTopCandidates(watchlist) {
  const topEl = document.getElementById('fno-top-candidates');
  if (!topEl) return;
  const candidates = watchlist
    .filter(s => fnoAction(s) !== 'wait')
    .sort((a,b) => {
      const scoreA = fnoScore(a); const scoreB = fnoScore(b);
      return (Math.max(scoreB.bull, scoreB.bear*1.5)) - (Math.max(scoreA.bull, scoreA.bear*1.5));
    }).slice(0, 8);

  if (candidates.length === 0) {
    topEl.innerHTML = '<div style="padding:16px;text-align:center;color:var(--text-muted);font-size:13px">No strong candidates right now</div>';
    return;
  }

  topEl.innerHTML = `<table class="trades-table" style="font-size:12px">
    <thead><tr><th>Stock</th><th>Broker</th><th>CMP</th><th>Trend</th><th>Score</th><th>HA</th><th>% from 7DL</th><th>Action</th></tr></thead>
    <tbody>${candidates.map(s => {
      const { bull, bear } = fnoScore(s);
      const action = fnoAction(s);
      const trend = fnoTrend(s);
      const haLabel = s.haColour + (s.haChanged ? ' 🔄' : '');
      const haClass = s.haColour.toLowerCase()==='green' ? 'pnl-pos' : 'pnl-neg';
      const actionLabel = action==='put-spread'?'🟢 Put Spread':action==='call-spread'?'🔴 Call Spread':action==='add-call'?'🔄 Add Call':'⚪ Wait';
      const actionBadge = action==='put-spread'?'fno-badge-put':action==='call-spread'||action==='add-call'?'fno-badge-call':'fno-badge-wait';
      const pips = trend==='bullish'
        ? Array(6).fill(0).map((_,i)=>`<div class="fno-score-pip${i<bull?' bull':''}"></div>`).join('')
        : Array(4).fill(0).map((_,i)=>`<div class="fno-score-pip${i<bear?' bear':''}"></div>`).join('');
      const extended = parseFloat(s.pctFrom7DL) * 100 > 8;
      const pct7dlVal = s.pctFrom7DL!=null&&s.pctFrom7DL!==''?(v=>v>=0?'+'+v.toFixed(1)+'%':v.toFixed(1)+'%')(parseFloat(s.pctFrom7DL)*100):'—';
      const freshness = (action==='put-spread'||action==='call-spread') && s.pctFrom7DL!=null && s.pctFrom7DL!==''
        ? `<div style="font-size:10px;color:${extended?'var(--amber)':'var(--green)'}">${extended?'⚠ extended':'✓ fresh'}</div>` : '';
      return `<tr class="${fnoHasSpread(s)?'fno-row-active':''}${action==='add-call'?' fno-row-alert':''}">
        <td><span class="stock-name">${s.stock}</span>${fnoHasSpread(s)?` <span class="fno-badge fno-badge-active">${fnoSpreadLabel(s)}</span>`:''}</td>
        <td>${s.broker ? `<span class="fno-tag fno-tag-yes">${s.broker}</span>` : '—'}</td>
        <td>₹${s.cmp.toLocaleString('en-IN')}</td>
        <td>${trend==='bullish'?'🟢 Bullish':trend==='bearish'?'🔴 Bearish':'⚪ Mixed'}</td>
        <td><div class="fno-score-bar">${pips}</div><div style="font-size:10px;color:var(--text-muted)">${trend==='bullish'?bull+'/6':bear+'/4'}</div></td>
        <td class="${haClass}">${haLabel}</td>
        <td>${pct7dlVal}${freshness}</td>
        <td><span class="fno-badge ${actionBadge}">${actionLabel}</span></td>
      </tr>`;
    }).join('')}</tbody></table>`;
}

// F&O watchlist filter/sort state
window._fnoFilterAction = 'all';
window._fnoFilterTrend  = 'all';
window._fnoActiveBroker = 'all'; // global broker tab — filters Dashboard + Watchlist together
window._fnoSortCol      = null; // null = default (spread first, then bull score)
window._fnoSortDir      = 1;    // 1 = asc, -1 = desc

function fnoSetPill(type, value, btn) {
  if (type === 'action') {
    window._fnoFilterAction = value;
    document.querySelectorAll('#fno-action-pills .fno-pill').forEach(b => b.classList.remove('active'));
  } else {
    window._fnoFilterTrend = value;
    document.querySelectorAll('#fno-trend-pills .fno-pill').forEach(b => b.classList.remove('active'));
  }
  btn.classList.add('active');
  fnoApplyFilters();
}

// Returns the watchlist scoped to the currently-selected broker tab — feeds both Dashboard and Watchlist renders
function fnoFilteredWatchlist() {
  if (!window._fnoData) return [];
  const all = window._fnoData.watchlist;
  if (window._fnoActiveBroker === 'all') return all;
  return all.filter(s => (s.broker || '') === window._fnoActiveBroker);
}

// Build broker tab bar dynamically from whatever broker values appear in the watchlist.
// Selecting a tab re-renders the entire F&O Dashboard + Watchlist scoped to that broker.
function fnoRenderBrokerTabs(watchlist) {
  const el = document.getElementById('fno-broker-tabs');
  if (!el) return;
  const brokers = [...new Set(watchlist.map(s => s.broker).filter(Boolean))].sort();
  if (brokers.length === 0) { el.style.display = 'none'; el.innerHTML = ''; return; }
  el.style.display = 'flex';
  const current = window._fnoActiveBroker || 'all';
  el.innerHTML = `<button class="nav-tab${current==='all'?' active':''}" onclick="fnoSetBrokerTab('all',this)">All Brokers</button>` +
    brokers.map(b => `<button class="nav-tab${current===b?' active':''}" onclick="fnoSetBrokerTab('${b.replace(/'/g,"\\'")}',this)">${b}</button>`).join('');
}

function fnoSetBrokerTab(value, btn) {
  window._fnoActiveBroker = value;
  document.querySelectorAll('#fno-broker-tabs .nav-tab').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  const list = fnoFilteredWatchlist();
  renderFnoDashboard(list);
  renderFnoWatchlist(list);
}

function fnoSetSort(col) {
  if (window._fnoSortCol === col) window._fnoSortDir *= -1;
  else { window._fnoSortCol = col; window._fnoSortDir = col === 'stock' ? 1 : -1; }
  fnoApplyFilters();
}

function fnoApplyFilters() {
  if (!window._fnoData) return;
  renderFnoWatchlist(fnoFilteredWatchlist());
}

function renderFnoWatchlist(watchlist) {
  const tbody = document.getElementById('fno-watchlist-tbody');
  if (!tbody) return;

  // Filter
  const query = (document.getElementById('fno-wl-search')?.value || '').trim().toLowerCase();
  const actionF = window._fnoFilterAction || 'all';
  const trendF  = window._fnoFilterTrend  || 'all';
  let list = watchlist.filter(s => {
    if (query && !s.stock.toLowerCase().includes(query)) return false;
    if (actionF !== 'all' && fnoAction(s) !== actionF) return false;
    if (trendF  !== 'all' && fnoTrend(s)  !== trendF)  return false;
    return true;
  });

  // Sort
  const sortCol = window._fnoSortCol;
  const sortDir = window._fnoSortDir || 1;
  if (sortCol) {
    list = [...list].sort((a, b) => {
      let av, bv;
      if (sortCol === 'stock')  { av = a.stock; bv = b.stock; return sortDir * av.localeCompare(bv); }
      if (sortCol === 'broker') { av = a.broker || ''; bv = b.broker || ''; return sortDir * av.localeCompare(bv); }
      if (sortCol === 'cmp')    { av = a.cmp || 0; bv = b.cmp || 0; }
      if (sortCol === 'bull')   { av = fnoScore(a).bull; bv = fnoScore(b).bull; }
      if (sortCol === 'bear')   { av = fnoScore(a).bear; bv = fnoScore(b).bear; }
      if (sortCol === 'pct7dl') { av = parseFloat(a.pctFrom7DL) || 0; bv = parseFloat(b.pctFrom7DL) || 0; }
      return sortDir * (bv - av);
    });
  } else {
    list = [...list].sort((a,b) => {
      if (fnoHasSpread(a) !== fnoHasSpread(b)) return fnoHasSpread(a) ? -1 : 1;
      return fnoScore(b).bull - fnoScore(a).bull;
    });
  }

  // Update sort icons
  ['stock','broker','cmp','bull','bear','pct7dl'].forEach(col => {
    const el = document.getElementById('fno-sort-' + col);
    if (!el) return;
    if (sortCol === col) el.textContent = sortDir > 0 ? '▲' : '▼';
    else el.textContent = '⇅';
  });

  tbody.innerHTML = list.map(s => {
    const { bull, bear } = fnoScore(s);
    const action = fnoAction(s);
    const trend = fnoTrend(s);
    const haRed = s.haColour.toLowerCase()==='red';
    const haClass = haRed ? 'pnl-neg' : 'pnl-pos';
    const actionBadge = action==='put-spread'?'fno-badge-put':action==='call-spread'||action==='add-call'?'fno-badge-call':'fno-badge-wait';
    const actionLabel = action==='put-spread'?'🟢 Put Spread':action==='call-spread'?'🔴 Call Spread':action==='add-call'?'🔄 Add Call':'⚪ Wait';
    const bullPips = Array(6).fill(0).map((_,i)=>`<div class="fno-score-pip${i<bull?' bull':''}"></div>`).join('');
    const bearPips = Array(4).fill(0).map((_,i)=>`<div class="fno-score-pip${i<bear?' bear':''}"></div>`).join('');
    const bk = v => v ? '<span class="fno-tag fno-tag-yes">✓</span>' : '<span class="fno-tag fno-tag-no">—</span>';
    const rowClass = fnoHasSpread(s) ? 'fno-row-active' : action==='add-call' ? 'fno-row-alert' : '';
    const freshCross = fnoFreshCross(s);
    const pct7dlFmt = s.pctFrom7DL!=null&&s.pctFrom7DL!==''?(v=>v>=0?'+'+v.toFixed(1)+'%':v.toFixed(1)+'%')(parseFloat(s.pctFrom7DL)*100):'—';
    const sevenDlTitle = s.sevenDayLow ? `7-Day Low: ₹${parseFloat(s.sevenDayLow).toLocaleString('en-IN')}` : '';
    return `<tr class="${rowClass}">
      <td><span class="stock-name">${s.stock}</span>${fnoHasSpread(s)?` <span class="fno-badge fno-badge-active">${fnoSpreadLabel(s)}</span>`:''}</td>
      <td>${s.broker ? `<span class="fno-tag fno-tag-yes">${s.broker}</span>` : '—'}</td>
      <td>₹${s.cmp.toLocaleString('en-IN')}</td>
      <td>${trend==='bullish'?'🟢 Bullish':trend==='bearish'?'🔴 Bearish':'⚪ Mixed'}</td>
      <td><div class="fno-score-bar">${bullPips}</div><div style="font-size:10px;color:var(--text-muted)">${bull}/6 bull</div></td>
      <td><div class="fno-score-bar">${bearPips}</div><div style="font-size:10px;color:var(--text-muted)">${bear}/4 bear</div></td>
      <td class="${haClass}">${s.haColour}${s.haChanged?' 🔄':''}</td>
      <td>${bk(s.ema200)}</td><td>${bk(s.ema50)}</td><td>${bk(s.ema20)}</td>
      <td>${s.ath?'<span class="fno-tag fno-tag-yes">ATH</span>':''}${s.wk52h?'<span class="fno-tag fno-tag-yes">52W</span>':''}${s.nd21?'<span class="fno-tag fno-tag-yes">21D</span>':''}${s.nd7?'<span class="fno-tag fno-tag-yes">7D</span>':''}</td>
      <td>${freshCross.length ? `<span class="fno-tag fno-tag-yes" title="Fresh cross today">⚡ ${freshCross.join(', ')}</span>` : '—'}</td>
      <td title="${sevenDlTitle}">${pct7dlFmt}</td>
      <td><span class="fno-badge ${actionBadge}">${actionLabel}</span></td>
    </tr>`;
  }).join('') || '<tr><td colspan="14" style="text-align:center;color:var(--text-muted);padding:20px">No stocks match filter</td></tr>';

  const countEl = document.getElementById('fno-wl-count');
  if (countEl) countEl.textContent = list.length + ' of ' + watchlist.length + ' stocks';
}

function showFnoPage(id, btn) {
  document.querySelectorAll('#fno-pages .page').forEach(p => { p.style.display='none'; p.classList.remove('active'); });
  document.querySelectorAll('#fno-nav-tabs .nav-tab').forEach(t => t.classList.remove('active'));
  const el = document.getElementById('page-' + id);
  if (el) { el.style.display=''; el.classList.add('active'); }
  if (btn) btn.classList.add('active');
}


// ── FEATURE 1: PORTFOLIO HEAT MAP ─────────────────────────────────────────────
function renderPortfolioHeatMap(open) {
  try {
    const el = document.getElementById('dash-heatmap-canvas');
    const legendEl = document.getElementById('dash-heatmap-legend');
    const card = document.getElementById('dash-heatmap-card');
    if (!el) return;
    el.style.cssText = 'display:flex;flex-wrap:wrap;gap:8px';
    if (!open || open.length === 0) { if(card) card.style.display='none'; return; }
    if(card) card.style.display='';

    const items = open.map(t => ({
      stock: (t.stock||'').replace(/^(NSE|BSE):/i,''),
      plPct: t.plPct || 0,
      notionalPl: t.notionalPl || 0,
      age: parseInt(t.age||0),
      haColour: (t.haColour||'').toLowerCase(),
      haWarn: t.haWarn
    })).sort((a,b) => b.plPct - a.plPct);

    function tileStyle(plPct) {
      if (plPct >= 15) return { bg: 'rgba(0,201,100,0.18)', border: '#00c964', text: '#00c964' };
      if (plPct >= 8)  return { bg: 'rgba(0,201,100,0.12)', border: '#00c964', text: '#00c964' };
      if (plPct >= 3)  return { bg: 'rgba(0,201,100,0.08)', border: 'rgba(0,201,100,0.4)', text: '#4ade80' };
      if (plPct >= 0)  return { bg: 'rgba(0,201,100,0.04)', border: 'rgba(0,201,100,0.2)', text: 'var(--text-secondary)' };
      if (plPct >= -3) return { bg: 'rgba(239,68,68,0.06)', border: 'rgba(239,68,68,0.25)', text: '#f87171' };
      if (plPct >= -8) return { bg: 'rgba(239,68,68,0.12)', border: 'rgba(239,68,68,0.5)', text: '#ef4444' };
      return { bg: 'rgba(239,68,68,0.18)', border: '#ef4444', text: '#ef4444' };
    }

    const wins = items.filter(t => t.plPct > 0).length;
    const losses = items.filter(t => t.plPct < 0).length;
    const totalMTM = items.reduce((s,t) => s + t.notionalPl, 0);
    if (legendEl) {
      const mtmSign = totalMTM >= 0 ? '+' : '';
      const mtmColor = totalMTM >= 0 ? '#00c964' : '#ef4444';
      legendEl.innerHTML = `
        <span style="color:#00c964">▲ ${wins} up</span>
        <span style="color:#ef4444">▼ ${losses} down</span>
        <span style="color:${mtmColor}">MTM ${mtmSign}₹${Math.abs(Math.round(totalMTM/1000))}k</span>`;
    }

    el.innerHTML = items.map(item => {
      const s = tileStyle(item.plPct);
      const sign = item.plPct >= 0 ? '+' : '';
      const plRs = item.notionalPl ? `${item.notionalPl>=0?'+':'-'}₹${Math.abs(Math.round(item.notionalPl/1000))}k` : '—';
      const ageStr = item.age > 0 ? `${item.age}d` : '';
      const warn = item.haWarn ? ' ⚠' : '';
      return `<div style="background:${s.bg};border:1.5px solid ${s.border};border-radius:8px;padding:8px 12px;min-width:90px;cursor:default;flex:1 1 90px;max-width:160px" title="${item.stock}: ${sign}${item.plPct.toFixed(1)}% · ${plRs} · ${ageStr}">
        <div style="font-size:12px;font-weight:700;color:var(--text-primary);white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${item.stock}${warn}</div>
        <div style="font-size:15px;font-weight:800;color:${s.text};margin-top:2px">${sign}${item.plPct.toFixed(1)}%</div>
        <div style="font-size:11px;color:var(--text-muted);margin-top:1px">${plRs}</div>
        ${ageStr ? `<div style="font-size:10px;color:var(--text-muted);margin-top:2px">${ageStr}</div>` : ''}
      </div>`;
    }).join('');
  } catch(e) { console.error('Portfolio heat map error:', e); }
}

// ── FEATURE 2: SYSTEM MOMENTUM STRIP ──────────────────────────────────────────
function renderMomentumStrip(closed) {
  try {
    const dotsEl = document.getElementById('dash-momentum-dots');
    const verdictEl = document.getElementById('dash-momentum-verdict');
    const card = document.getElementById('dash-momentum-card');
    if (!dotsEl || !verdictEl) return;
    if (!closed || closed.length === 0) { if(card) card.style.display='none'; return; }
    if(card) card.style.display='';

    const last10 = [...closed].sort((a,b) => parseDate(b.closeDate) - parseDate(a.closeDate)).slice(0, 10).reverse();
    const wins = last10.filter(t => t.finalPlPct > 0);

    let streak = 0, streakType = '';
    for (let i = last10.length - 1; i >= 0; i--) {
      const isWin = last10[i].finalPlPct > 0;
      if (i === last10.length - 1) { streakType = isWin ? 'W' : 'L'; streak = 1; }
      else if ((isWin && streakType === 'W') || (!isWin && streakType === 'L')) { streak++; }
      else break;
    }

    const recentWR = last10.length > 0 ? wins.length / last10.length * 100 : 0;
    const avgWin = wins.length > 0 ? wins.reduce((s,t) => s + t.finalPlPct, 0) / wins.length : 0;

    dotsEl.innerHTML = last10.map((t, i) => {
      const isWin = t.finalPlPct > 0;
      const isLast = i === last10.length - 1;
      const bg = isWin ? 'rgba(0,201,100,0.85)' : 'rgba(239,68,68,0.75)';
      const border = isLast ? '2px solid var(--text-primary)' : '2px solid transparent';
      const sign = isWin ? 'W' : 'L';
      const tip = `${t.stock}: ${(t.finalPlPct>=0?'+':'')}${t.finalPlPct.toFixed(1)}%`;
      return `<div title="${tip}" style="width:34px;height:34px;border-radius:50%;background:${bg};border:${border};display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:700;color:white;cursor:default;flex-shrink:0">${sign}</div>`;
    }).join('') + '<div style="font-family:monospace;font-size:10px;color:var(--text-muted);margin-left:4px">← latest</div>';

    let msg = '', color = 'var(--text-secondary)';
    if (streakType === 'W' && streak >= 4) {
      msg = `🔥 ${streak}-win streak — system firing. Maintain position size, don't chase extended setups.`;
      color = 'var(--green)';
    } else if (streakType === 'W' && streak >= 2) {
      msg = `✅ ${streak} consecutive wins · Recent WR ${recentWR.toFixed(0)}% · avg winner +${avgWin.toFixed(1)}% — system working well.`;
      color = 'var(--green)';
    } else if (streakType === 'L' && streak >= 3) {
      msg = `🚨 ${streak} consecutive exits not working. Review your last 3 entries for setup quality. Wait for an A-grade setup before next entry.`;
      color = 'var(--red)';
    } else if (streakType === 'L' && streak === 2) {
      msg = `⚠ 2 exits in a row not working. Next setup must be high conviction only. Recent WR: ${recentWR.toFixed(0)}%.`;
      color = 'var(--amber)';
    } else {
      msg = `Recent WR: ${recentWR.toFixed(0)}% (last ${last10.length} exits) · avg winner +${avgWin.toFixed(1)}% — normal variance.`;
    }
    verdictEl.innerHTML = `<span style="color:${color}">${msg}</span>`;
  } catch(e) { console.error('Momentum strip error:', e); }
}

// ── GTT MAINTENANCE CARD ───────────────────────────────────────────────────────
function renderGttMaintenance(open) {
  try {
    const card = document.getElementById('dash-gtt-card');
    if (!card) return;
    if (!open || open.length === 0) { card.style.display = 'none'; return; }

    const profitable = open.filter(t => (t.plPct || 0) > 0);
    if (profitable.length === 0) { card.style.display = 'none'; return; }
    card.style.display = '';

    const missing  = [];  // profitable, no GTT set
    const raiseBE  = [];  // profit ≥6%, GTT still below entry
    const raiseMore = []; // profit ≥10%, GTT within 6% of entry (not keeping up)
    const ok       = [];  // GTT looks current

    profitable.forEach(t => {
      const plPct   = t.plPct || 0;
      const gtt     = t.stopLoss || t.gttPlaced || 0;
      const entry   = t.entryPrice || 0;
      const cmp     = t.cmp || 0;
      const gttPctBelowCmp = cmp > 0 && gtt > 0 ? (cmp - gtt) / cmp * 100 : null;

      if (!gtt || gtt === 0) {
        missing.push(t);
      } else if (plPct >= 6 && gtt < entry) {
        raiseBE.push({ ...t, gtt, gttPctBelowCmp });
      } else if (plPct >= 10 && gttPctBelowCmp !== null && gttPctBelowCmp > 8) {
        raiseMore.push({ ...t, gtt, gttPctBelowCmp });
      } else {
        ok.push(t);
      }
    });

    document.getElementById('dash-gtt-be-count').textContent = raiseBE.length;
    document.getElementById('dash-gtt-trail-count').textContent = raiseMore.length;
    document.getElementById('dash-gtt-missing-count').textContent = missing.length;
    document.getElementById('dash-gtt-ok-count').textContent = ok.length;

    const total = raiseBE.length + raiseMore.length + missing.length;
    document.getElementById('dash-gtt-summary').textContent =
      total === 0 ? '✅ All GTTs current' :
      `${total} position${total === 1 ? '' : 's'} need attention`;

    const fmtRs = v => v >= 1000 ? `₹${(v/1000).toFixed(1)}k` : `₹${Math.round(v)}`;

    const rows = [
      ...missing.map(t => ({
        stock: t.stock, plPct: t.plPct, action: 'Set GTT now',
        detail: `No GTT placed — profit of +${t.plPct.toFixed(1)}% is unprotected`,
        color: 'var(--red)', priority: 1
      })),
      ...raiseBE.map(t => ({
        stock: t.stock, plPct: t.plPct, action: 'Raise to BE',
        detail: `GTT at ${fmtRs(t.gtt)} (below entry ${fmtRs(t.entryPrice)}) — raise to entry price`,
        color: 'var(--amber)', priority: 2
      })),
      ...raiseMore.map(t => ({
        stock: t.stock, plPct: t.plPct, action: 'Trail higher',
        detail: `GTT is ${t.gttPctBelowCmp.toFixed(1)}% below CMP — tighten to 6% below CMP`,
        color: 'var(--amber)', priority: 3
      })),
    ].sort((a, b) => a.priority - b.priority);

    document.getElementById('dash-gtt-list').innerHTML = rows.map(r =>
      `<div style="display:flex;align-items:center;gap:10px;padding:8px 10px;border-radius:6px;background:var(--surface2)">
        <div style="min-width:90px;font-weight:700;font-size:13px;color:var(--text-primary)">${r.stock}</div>
        <div style="min-width:50px;font-size:12px;color:var(--green)">+${r.plPct.toFixed(1)}%</div>
        <div style="font-size:11px;padding:2px 8px;border-radius:10px;background:${r.color};color:#fff;font-weight:600;white-space:nowrap">${r.action}</div>
        <div style="font-size:11px;color:var(--text-muted);flex:1">${r.detail}</div>
      </div>`
    ).join('');

  } catch(e) { console.error('GTT maintenance error:', e); }
}

// ── STUCK POSITIONS CARD ───────────────────────────────────────────────────────
function renderStuckPositions(open, initialCapital) {
  try {
    const card = document.getElementById('dash-stuck-card');
    if (!card) return;
    if (!open || open.length === 0) { card.style.display = 'none'; return; }

    const losing = open.filter(t => (t.plPct || 0) < 0);
    if (losing.length === 0) { card.style.display = 'none'; return; }
    card.style.display = '';

    const totalDeployed = open.reduce((s, t) => s + (t.entryPrice > 0 && t.qty > 0 ? t.entryPrice * t.qty : 0), 0);
    const stuckCapital = losing.reduce((s, t) => s + (t.entryPrice > 0 && t.qty > 0 ? t.entryPrice * t.qty : 0), 0);
    const stuckPct = totalDeployed > 0 ? stuckCapital / totalDeployed * 100 : 0;

    const ages = losing.map(t => parseInt(t.age || 0)).filter(a => a > 0);
    const longest = ages.length > 0 ? Math.max(...ages) : 0;
    const longestStock = losing.find(t => parseInt(t.age || 0) === longest);

    // Duration buckets
    const buckets = [
      { label: '< 30 days',    min: 0,   max: 29,  items: [] },
      { label: '30–90 days',   min: 30,  max: 90,  items: [] },
      { label: '91–180 days',  min: 91,  max: 180, items: [] },
      { label: '> 180 days',   min: 181, max: Infinity, items: [] },
    ];
    losing.forEach(t => {
      const age = parseInt(t.age || 0);
      const b = buckets.find(b => age >= b.min && age <= b.max);
      if (b) b.items.push(t);
    });

    const fmtRs = v => v >= 100000 ? `₹${(v/100000).toFixed(1)}L` : v >= 1000 ? `₹${(v/1000).toFixed(0)}k` : `₹${Math.round(v)}`;
    const colorForBucket = (i) => ['var(--text-muted)', 'var(--amber)', '#f97316', 'var(--red)'][i];

    document.getElementById('dash-stuck-count').textContent = losing.length;
    document.getElementById('dash-stuck-count-sub').textContent = `of ${open.length} open positions`;
    document.getElementById('dash-stuck-capital').textContent = fmtRs(stuckCapital);
    document.getElementById('dash-stuck-capital-sub').textContent = `notional cost basis`;
    document.getElementById('dash-stuck-longest').textContent = longest > 0 ? `${longest}d` : '—';
    document.getElementById('dash-stuck-longest-sub').textContent = longestStock ? longestStock.stock : '';
    document.getElementById('dash-stuck-pct').textContent = `${stuckPct.toFixed(1)}%`;

    const pctColor = stuckPct >= 30 ? 'var(--red)' : stuckPct >= 15 ? 'var(--amber)' : 'var(--green)';
    document.getElementById('dash-stuck-pct').style.color = pctColor;
    document.getElementById('dash-stuck-summary').textContent =
      stuckPct < 10 ? 'Healthy — minimal capital frozen' :
      stuckPct < 20 ? 'Moderate — monitor oldest positions' :
      'High — review fundamental health of losing positions';

    const bucketsEl = document.getElementById('dash-stuck-buckets');
    bucketsEl.innerHTML = buckets.map((b, i) => {
      if (b.items.length === 0) return '';
      const bCapital = b.items.reduce((s, t) => s + (t.entryPrice > 0 && t.qty > 0 ? t.entryPrice * t.qty : 0), 0);
      const bPct = stuckCapital > 0 ? bCapital / stuckCapital * 100 : 0;
      const color = colorForBucket(i);
      const stocks = b.items.sort((a,b) => parseInt(b.age||0) - parseInt(a.age||0))
        .map(t => `<span title="${parseInt(t.age||0)}d · ${(t.plPct||0).toFixed(1)}%" style="font-size:11px;padding:2px 7px;border-radius:10px;background:var(--surface2);color:var(--text-secondary)">${t.stock}</span>`).join('');
      return `<div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:2px">
        <div style="min-width:90px;font-size:11px;color:${color};font-weight:600">${b.label}</div>
        <div style="width:80px;height:6px;border-radius:3px;background:var(--surface2);overflow:hidden">
          <div style="width:${bPct.toFixed(0)}%;height:100%;background:${color};border-radius:3px"></div>
        </div>
        <div style="font-size:11px;color:var(--text-muted);min-width:60px">${b.items.length} pos · ${fmtRs(bCapital)}</div>
        <div style="display:flex;flex-wrap:wrap;gap:4px">${stocks}</div>
      </div>`;
    }).join('');
  } catch(e) { console.error('Stuck positions error:', e); }
}

// ── FEATURE 4: TILT ANALYSIS ──────────────────────────────────────────────────
function renderTiltAnalysis(closed) {
  try {
    const sorted = [...closed].sort((a,b) => parseDate(a.openDate) - parseDate(b.openDate));

    // After-loss WR
    let afterLossWins = 0, afterLossTrades = 0;
    let consecutiveLosses = 0;
    for (let i = 0; i < sorted.length - 1; i++) {
      const isLoss = sorted[i].finalPlPct <= 0;
      if (isLoss) consecutiveLosses++;
      else consecutiveLosses = 0;
      if (consecutiveLosses >= 2) {
        afterLossTrades++;
        if (sorted[i+1].finalPlPct > 0) afterLossWins++;
      }
    }
    const overallWR = closed.length > 0 ? closed.filter(t=>t.finalPlPct>0).length / closed.length * 100 : 0;
    const afterLossWR = afterLossTrades > 0 ? afterLossWins / afterLossTrades * 100 : null;

    if (afterLossWR !== null) {
      const drop = overallWR - afterLossWR;
      const el = document.getElementById('tilt-wr-after');
      const sub = document.getElementById('tilt-wr-sub');
      const badge = document.getElementById('tilt-wr-badge');
      if (el) { el.textContent = afterLossWR.toFixed(0) + '%'; el.style.color = drop > 10 ? 'var(--red)' : drop > 5 ? 'var(--amber)' : 'var(--green)'; }
      if (sub) sub.textContent = `vs overall ${overallWR.toFixed(0)}% · ${afterLossTrades} trades analysed`;
      if (badge) { badge.className = 'stat-badge ' + (drop > 10 ? 'badge-red' : drop > 5 ? 'badge-amber' : 'badge-green'); badge.textContent = drop > 5 ? `⚠ WR drops ${drop.toFixed(0)}pp after loss run — tilt signal` : '✓ Consistent after losses'; }

      const avgTrade = closed.length > 0 ? closed.reduce((s,t)=>s+Math.abs(t.finalPl||0),0)/closed.length : 0;
      const tiltCostPerTrade = drop/100 * avgTrade;
      const annualTrades = closed.length > 0 ? closed.length / 2 : 20;
      const annualCost = tiltCostPerTrade * afterLossTrades / closed.length * annualTrades;
      const costEl = document.getElementById('tilt-cost');
      const costBadge = document.getElementById('tilt-cost-badge');
      if (costEl) { costEl.textContent = '₹' + Math.round(Math.abs(annualCost)/1000) + 'k'; costEl.style.color = annualCost > 50000 ? 'var(--red)' : 'var(--amber)'; }
      if (costBadge) { costBadge.className = 'stat-badge ' + (annualCost > 50000 ? 'badge-red' : 'badge-amber'); costBadge.textContent = 'Estimated annual drag from post-loss decisions'; }
    }

    const withQty = sorted.filter(t => t.qty > 0 && t.entryPrice > 0);
    if (withQty.length >= 5) {
      let afterLossSum = 0, afterLossCount = 0, normalSum = 0, normalCount = 0;
      let prevWasLoss = false;
      for (let i = 1; i < withQty.length; i++) {
        const s = withQty[i].entryPrice * withQty[i].qty;
        if (prevWasLoss) { afterLossSum += s; afterLossCount++; }
        else { normalSum += s; normalCount++; }
        prevWasLoss = withQty[i-1].finalPlPct <= 0;
      }
      if (afterLossCount > 0 && normalCount > 0) {
        const afterLossAvg = afterLossSum / afterLossCount;
        const normalAvg = normalSum / normalCount;
        const pctChange = (afterLossAvg - normalAvg) / normalAvg * 100;
        const sizeEl = document.getElementById('tilt-size-change');
        const sizeSub = document.getElementById('tilt-size-sub');
        const sizeBadge = document.getElementById('tilt-size-badge');
        if (sizeEl) { sizeEl.textContent = (pctChange >= 0 ? '+' : '') + pctChange.toFixed(0) + '%'; sizeEl.style.color = Math.abs(pctChange) > 15 ? 'var(--red)' : 'var(--amber)'; }
        if (sizeSub) sizeSub.textContent = `after a loss vs normal entry`;
        if (sizeBadge) { sizeBadge.className = 'stat-badge ' + (Math.abs(pctChange)>15 ? 'badge-red' : Math.abs(pctChange)>5 ? 'badge-amber' : 'badge-green'); sizeBadge.textContent = Math.abs(pctChange)>10 ? '⚠ Size changes after losses — revenge trading signal' : '✓ Consistent sizing'; }
      }
    }

    const byDay = {1:[], 2:[], 3:[], 4:[], 5:[]};
    closed.forEach(t => {
      if (!t.openDate) return;
      const d = parseDate(t.openDate);
      const day = d.getDay();
      if (day >= 1 && day <= 5) byDay[day].push(t.finalPlPct > 0);
    });
    const dayLabels = ['Mon','Tue','Wed','Thu','Fri'];
    const dayWRs = [1,2,3,4,5].map(d => {
      const trades = byDay[d];
      return trades.length >= 2 ? (trades.filter(Boolean).length / trades.length * 100) : null;
    });
    const bestDayIdx = dayWRs.reduce((best, wr, i) => (wr !== null && (best === -1 || wr > dayWRs[best])) ? i : best, -1);
    if (bestDayIdx >= 0) {
      const bd = document.getElementById('tilt-best-day');
      const bdSub = document.getElementById('tilt-best-day-sub');
      const bdBadge = document.getElementById('tilt-best-day-badge');
      if (bd) { bd.textContent = dayLabels[bestDayIdx]; bd.style.color = 'var(--green)'; }
      if (bdSub) bdSub.textContent = `WR: ${dayWRs[bestDayIdx].toFixed(0)}% on ${dayLabels[bestDayIdx]} entries`;
      if (bdBadge) { bdBadge.className = 'stat-badge badge-green'; bdBadge.textContent = `Prefer ${dayLabels[bestDayIdx]} entries when market is in sync`; }
    }

    const chartEl = document.getElementById('chart-tilt-dayofweek');
    if (chartEl && typeof ApexCharts !== 'undefined') {
      const isDarkMode = document.documentElement.getAttribute('data-theme') === 'dark' || (!document.documentElement.getAttribute('data-theme') && window.matchMedia('(prefers-color-scheme:dark)').matches);
      const textCol = isDarkMode ? '#8da3be' : '#5a6b7d';
      const validWRs = dayWRs.map(v => v !== null ? parseFloat(v.toFixed(1)) : 0);
      const colors = validWRs.map(v => v >= 50 ? '#00c96b' : v >= 35 ? '#f5a623' : '#ef4444');
      if (window._tiltDayChart) { try { window._tiltDayChart.destroy(); } catch(e){} }
      window._tiltDayChart = new ApexCharts(chartEl, {
        chart: { type: 'bar', height: 180, toolbar: { show: false }, background: 'transparent', animations: { enabled: false } },
        series: [{ name: 'Win Rate %', data: validWRs }],
        xaxis: { categories: dayLabels, labels: { style: { colors: textCol, fontSize: '11px' } } },
        yaxis: { max: 100, labels: { style: { colors: textCol, fontSize: '10px' }, formatter: v => v + '%' } },
        colors: colors,
        plotOptions: { bar: { distributed: true, borderRadius: 4, columnWidth: '60%' } },
        annotations: { yaxis: [{ y: 50, borderColor: '#7a96b4', strokeDashArray: 4, label: { text: '50%', style: { color: textCol, fontSize: '10px', background: 'transparent' } } }] },
        legend: { show: false },
        tooltip: { y: { formatter: v => v + '%' } },
        theme: { mode: isDarkMode ? 'dark' : 'light' },
        grid: { borderColor: isDarkMode ? '#1e3352' : '#e0e8f0', strokeDashArray: 3 }
      });
      window._tiltDayChart.render();
    }
  } catch(e) { console.error('Tilt analysis error:', e); }
}

// ── FEATURE 5: CAPITAL DEPLOYMENT CHART ───────────────────────────────────────
function renderCapitalDeployChart(closed, open, initialCapital) {
  try {
    const el = document.getElementById('chart-capital-deploy');
    if (!el || typeof ApexCharts === 'undefined') return;

    const ic = initialCapital || 5000000;
    const isDarkMode = document.documentElement.getAttribute('data-theme') === 'dark' || (!document.documentElement.getAttribute('data-theme') && window.matchMedia('(prefers-color-scheme:dark)').matches);
    const textCol = isDarkMode ? '#8da3be' : '#5a6b7d';

    const monthMap = {};
    const allTrades = [...(closed||[]), ...(open||[])];
    allTrades.forEach(t => {
      if (!t.openDate || !t.entryPrice) return;
      const d = parseDate(t.openDate);
      if (isNaN(d)) return;
      const key = d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0');
      if (!monthMap[key]) monthMap[key] = { deployed: 0, count: 0 };
      const posVal = t.entryPrice * (t.qty || 10);
      monthMap[key].deployed += posVal;
      monthMap[key].count++;
    });

    const months = Object.keys(monthMap).sort();
    if (months.length < 2) { const card = document.getElementById('perf-deploy-card'); if(card) card.style.display='none'; return; }

    const deployedPcts = months.map(m => {
      const pct = Math.min(100, (monthMap[m].deployed / ic) * 100);
      return parseFloat(pct.toFixed(1));
    });
    const idlePcts = deployedPcts.map(v => parseFloat(Math.max(0, 100 - v).toFixed(1)));
    const labels = months.map(m => {
      const [y, mo] = m.split('-');
      return ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][parseInt(mo)-1] + ' ' + y.slice(2);
    });

    if (window._deployChart) { try { window._deployChart.destroy(); } catch(e){} }
    window._deployChart = new ApexCharts(el, {
      chart: { type: 'bar', height: 220, stacked: true, toolbar: { show: false }, background: 'transparent', animations: { enabled: false } },
      series: [
        { name: 'Deployed', data: deployedPcts },
        { name: 'Idle Cash', data: idlePcts }
      ],
      colors: ['rgba(0,201,100,0.75)', 'rgba(239,68,68,0.20)'],
      xaxis: { categories: labels, labels: { style: { colors: textCol, fontSize: '10px' }, rotate: -30 } },
      yaxis: { max: 100, labels: { style: { colors: textCol, fontSize: '10px' }, formatter: v => v + '%' } },
      plotOptions: { bar: { columnWidth: '80%' } },
      legend: { labels: { colors: textCol } },
      tooltip: { y: { formatter: v => v + '%' } },
      theme: { mode: isDarkMode ? 'dark' : 'light' },
      grid: { borderColor: isDarkMode ? '#1e3352' : '#e0e8f0', strokeDashArray: 3 }
    });
    window._deployChart.render();
  } catch(e) { console.error('Capital deploy chart error:', e); }
}

// ── FEATURE 7: ALPHA vs NIFTY ─────────────────────────────────────────────────
function renderAlphaNifty(closed, initialCapital) {
  try {
    const el = document.getElementById('chart-alpha-nifty');
    const card = document.getElementById('perf-alpha-card');
    if (!el || typeof ApexCharts === 'undefined') return;
    if (!closed || closed.length < 3) { if(card) card.style.display='none'; return; }
    if(card) card.style.display='';

    const isDarkMode = document.documentElement.getAttribute('data-theme') === 'dark' || (!document.documentElement.getAttribute('data-theme') && window.matchMedia('(prefers-color-scheme:dark)').matches);
    const textCol = isDarkMode ? '#8da3be' : '#5a6b7d';
    const ic = initialCapital || 5000000;

    const NIFTY_REF = {
      '2024-01': 21725, '2024-02': 22493, '2024-03': 22327, '2024-04': 22604,
      '2024-05': 22530, '2024-06': 24010, '2024-07': 24857, '2024-08': 25235,
      '2024-09': 25810, '2024-10': 24206, '2024-11': 23644, '2024-12': 23644,
      '2025-01': 23163, '2025-02': 22124, '2025-03': 23519, '2025-04': 24339,
      '2025-05': 24971, '2025-06': 25021, '2025-07': 25518, '2025-08': 25235,
      '2025-09': 26178, '2025-10': 25815, '2025-11': 23908, '2025-12': 23647,
      '2026-01': 23163, '2026-02': 22414, '2026-03': 23350, '2026-04': 24039,
      '2026-05': 24500, '2026-06': 25100, '2026-07': 25620, '2026-08': 26000,
    };

    const byMonth = {};
    closed.forEach(t => {
      if (!t.closeDate) return;
      const d = parseDate(t.closeDate);
      if (isNaN(d)) return;
      const key = d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0');
      if (!byMonth[key]) byMonth[key] = 0;
      byMonth[key] += t.finalPl || 0;
    });

    const months = Object.keys(byMonth).sort();
    if (months.length < 2) { if(card) card.style.display='none'; return; }

    let cumPl = 0;
    const myReturns = [0];
    const niftyReturns = [0];
    const labels = [months[0].replace('-', ' ')];

    const firstNifty = NIFTY_REF[months[0]];
    months.slice(1).forEach(m => {
      cumPl += byMonth[m] || 0;
      myReturns.push(parseFloat((cumPl / ic * 100).toFixed(2)));
      const niftyLevel = NIFTY_REF[m];
      if (niftyLevel && firstNifty) {
        niftyReturns.push(parseFloat(((niftyLevel - firstNifty) / firstNifty * 100).toFixed(2)));
      } else {
        niftyReturns.push(niftyReturns[niftyReturns.length - 1] || 0);
      }
      const [y, mo] = m.split('-');
      labels.push(['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][parseInt(mo)-1] + ' ' + y.slice(2));
    });

    const latestAlpha = myReturns[myReturns.length-1] - niftyReturns[niftyReturns.length-1];
    const alphaEl = document.getElementById('perf-alpha-value');
    if (alphaEl) { alphaEl.textContent = (latestAlpha >= 0 ? '+' : '') + latestAlpha.toFixed(1) + '% alpha'; alphaEl.style.color = latestAlpha >= 0 ? 'var(--green)' : 'var(--red)'; }

    if (window._alphaChart) { try { window._alphaChart.destroy(); } catch(e){} }
    window._alphaChart = new ApexCharts(el, {
      chart: { type: 'area', height: 200, toolbar: { show: false }, background: 'transparent', animations: { enabled: false } },
      series: [
        { name: 'Your Return', data: myReturns },
        { name: 'NIFTY 50', data: niftyReturns }
      ],
      colors: ['#00c96b', '#7a96b4'],
      stroke: { width: [2, 1.5], dashArray: [0, 5] },
      fill: { type: ['gradient', 'solid'], opacity: [0.15, 0], gradient: { shadeIntensity: 0.5, opacityFrom: 0.3, opacityTo: 0.02 } },
      xaxis: { categories: labels, labels: { style: { colors: textCol, fontSize: '10px' }, rotate: -30 }, tickAmount: Math.min(labels.length, 8) },
      yaxis: { labels: { style: { colors: textCol, fontSize: '10px' }, formatter: v => v.toFixed(1) + '%' } },
      legend: { labels: { colors: textCol } },
      tooltip: { y: { formatter: v => v.toFixed(2) + '%' } },
      theme: { mode: isDarkMode ? 'dark' : 'light' },
      grid: { borderColor: isDarkMode ? '#1e3352' : '#e0e8f0', strokeDashArray: 3 }
    });
    window._alphaChart.render();
  } catch(e) { console.error('Alpha vs NIFTY error:', e); }
}


// Mobile card tables: copy each table's header labels onto its cells (data-l), flag wide and empty cells; re-runs whenever the page re-renders a table (user, 2026-12-06)
(function () {
  const SEL = 'table.a2-t, table.nd-blotter, table.p2-table';
  function label(t) {
    const hr = t.querySelector('thead tr:last-child'); if (!hr) return;
    const hs = [...hr.children].filter(h => getComputedStyle(h).display !== 'none').map(h => h.textContent.replace(/[▲▼]/g, '').replace(/\s+/g, ' ').trim());
    t.classList.add('mob-cards');
    t.querySelectorAll('tbody tr').forEach(tr => { if (tr.classList.contains('cc-grp') || tr.classList.contains('cc-det')) return;
      [...tr.children].filter(td => td.style.display !== 'none').forEach((td, i) => { if (td.colSpan > 1) return; const h = hs[i] || ''; if (h) td.dataset.l = h; else delete td.dataset.l;
        const tx = td.textContent.replace(/\s+/g, ' ').trim();
        td.classList.toggle('mob-empty', tx === '' || tx === '—' || tx === '-' || tx === '–');
        td.classList.toggle('mob-wide', /^(action|actions|note|reason|detail)/i.test(h) || tx.length > 38); }); });
  }
  function sortBar(t) {
    const hr = t.querySelector('thead tr:last-child'); if (!hr) return;
    const ths = [...hr.children].map((h, i) => ({ i, h, tx: h.textContent.replace(/[▲▼]/g, '').replace(/\s+/g, ' ').trim() })).filter(o => o.tx && getComputedStyle(o.h).display !== 'none');
    let mode = null, id = null;
    if (t.querySelector('thead[id^="cc-th-"]')) { id = t.querySelector('thead').id.slice(6); if (typeof CC_T !== 'undefined' && CC_T[id]) mode = 'cc'; }
    else if (t._te) mode = 'te';
    const host = t.closest('.p2-scroll, .table-wrap') || t;
    let bar = host.previousElementSibling && host.previousElementSibling.classList.contains('mob-sort') ? host.previousElementSibling : null;
    if (!mode || !ths.length) { if (bar) bar.remove(); return; }
    const sig = ths.map(o => o.i + o.tx).join('|');
    const cur = mode === 'cc' ? CC_T[id].st : t._te;
    const curKey = mode === 'cc' ? (cur.sort == null ? '' : cur.sort + '|' + cur.dir) : (cur.col == null ? '' : cur.col + '|' + cur.dir);
    if (!bar) { bar = document.createElement('div'); bar.className = 'mob-sort'; bar.innerHTML = '<span>Sort by</span><select></select>'; host.parentNode.insertBefore(bar, host);
      bar.querySelector('select').addEventListener('change', e => { const v = e.target.value;
        if (mode === 'cc') { const st = CC_T[id].st; if (!v) { st.sort = null; st.dir = 1; } else { const [c, d] = v.split('|').map(Number); st.sort = c; st.dir = d; } ccTblApply(id); }
        else { const st = t._te; if (!v) { st.col = null; st.dir = 1; } else { const [c, d] = v.split('|').map(Number); st.col = c; st.dir = d; } teApply(t); } }); }
    const sel = bar.querySelector('select');
    if (bar.dataset.sig !== sig) { bar.dataset.sig = sig;
      sel.innerHTML = '<option value="">Default order</option>' + ths.map(o => `<option value="${o.i}|1">${o.tx} ↑</option><option value="${o.i}|-1">${o.tx} ↓</option>`).join(''); }
    sel.value = curKey; if (sel.value !== curKey) sel.value = '';
  }
  let busy = false, queued = false;
  function run() { if (busy) { queued = true; return; } busy = true; try { document.querySelectorAll(SEL).forEach(t => { label(t); sortBar(t); }); } catch (e) {} busy = false; if (queued) { queued = false; setTimeout(run, 50); } }
  let tm = null;
  const mo = new MutationObserver(() => { clearTimeout(tm); tm = setTimeout(() => { mo.disconnect(); run(); mo.observe(document.body, { childList: true, subtree: true }); }, 120); });
  mo.observe(document.body, { childList: true, subtree: true }); run();
})();
