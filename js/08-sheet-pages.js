// ── THEME ───────────────────────────────────────────
function toggleTheme() {
  const html = document.documentElement;
  const dark = html.getAttribute('data-theme') === 'dark';
  const next = dark ? 'light' : 'dark';
  html.setAttribute('data-theme', next);
  localStorage.setItem('tj_theme', next);
  document.querySelector('[onclick="toggleTheme()"]').textContent = dark ? '🌙' : '☀️';
  if (window._perfChartsInit) { destroyAndReinitPerf(); }
  if (window._analysisChartsInit) { destroyAndReinitAnalysis(); }
}
function isDark() { return document.documentElement.getAttribute('data-theme') === 'dark'; }
function chartColors() {
  return {
    bg: isDark() ? '#161A23' : '#ffffff',
    text: isDark() ? '#94A3B8' : '#64748B',
    grid: isDark() ? '#2A3347' : '#F1F5F9',
    border: isDark() ? '#2A3347' : '#E2E8F0',
    green: isDark() ? '#34D399' : '#10B981',
    red: isDark() ? '#F87171' : '#EF4444',
    amber: isDark() ? '#FBBF24' : '#F59E0B',
    accent: isDark() ? '#60A5FA' : '#3B82F6',
  };
}

// ── PERIOD FILTER ────────────────────────────────────
function setPeriod(btn, period) {
  document.querySelectorAll('.period-btn').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  const d = window._data;
  if (!d) return;
  let closed = d.closed;
  if (period !== 'all') {
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - parseInt(period));
    closed = d.closed.filter(t => t.closeDate && parseDate(t.closeDate) >= cutoff);
  }
  const labelEl = document.getElementById('perf-period-label');
  if (labelEl) {
    const label = period === 'all' ? 'All Time' : `Last ${period} Days`;
    labelEl.textContent = `Showing: ${label} · ${closed.length} closed trade${closed.length !== 1 ? 's' : ''}`;
  }
  renderPerfStats(closed, d.open, d.portfolioValue, d.initialCapital);
  renderCalendarReal(closed);
  if (window._perfChartsInit) {
    perfCharts.forEach(c => c.destroy()); perfCharts = [];
    initPerfCharts(closed, d.initialCapital, period === 'all' ? d.open : []);
  }
}

// ── ALERT GROUPS ─────────────────────────────────────
function toggleAlertGroup(key) {
  const hdr  = document.getElementById('ag-hdr-'  + key);
  const body = document.getElementById('ag-body-' + key);
  if (!hdr || !body) return;
  const isOpen = body.classList.toggle('open');
  hdr.classList.toggle('open', isOpen);
}

// ── COLLAPSIBLE ──────────────────────────────────────
function toggleCollapsible(id, btn) {
  const body = document.getElementById(id);
  const isOpen = body.classList.toggle('open');
  btn.querySelector('span').textContent = isOpen ? '▼' : '▶';
  btn.innerHTML = btn.innerHTML.replace(/Show|Hide/, isOpen ? 'Hide' : 'Show');
}

// ── POSITIONS TABLE (kept for fallback) ───────────────
function renderPositions(data) {
  if (!data || !data.length) {
    const tbody = document.getElementById('positions-tbody');
    if (tbody) tbody.innerHTML = '<tr><td colspan="8" style="text-align:center;padding:32px;color:var(--text-muted)">No data — configure sheet script URL in Config tab</td></tr>';
    return;
  }
  renderPositionsReal(data, loadConfig());
}

function toggleExpand(i) {
  const row = document.getElementById('expand-' + i);
  row.classList.toggle('open');
}

function filterTable(query) {
  const rows = document.querySelectorAll('#positions-tbody tr:not(.expand-row)');
  rows.forEach((row, i) => {
    const name = row.querySelector('.stock-name')?.textContent || '';
    const matches = name.toLowerCase().includes(query.toLowerCase());
    row.style.display = matches ? '' : 'none';
    const expandRow = document.getElementById('expand-' + i);
    if (expandRow) expandRow.style.display = matches ? '' : 'none';
  });
}

function sortTable(key) {
  const d = window._data;
  if (!d) return;
  const cfg = loadConfig();
  const sorted = [...d.open].sort((a, b) => {
    if (key === 'age') return (parseInt(b.age) || 0) - (parseInt(a.age) || 0);
    if (key === 'pnl') return b.plPct - a.plPct;
    // Priority sort: Exit → Partial Due → Near Stop → rest, then by % from stop within each group
    const epA = a.plPct || 0; const epB = b.plPct || 0;
    // SST priority: target (≥7%) → lockin (≥6%) → in loss → tracking
    const pri = (t) => t.plPct>=(cfg.targetPct||7)?0:t.plPct>=(cfg.lockInPct||6)?1:t.plPct<0?2:3;
    const pa = pri(a), pb = pri(b);
    if (pa !== pb) return pa - pb;
    return epA - epB;
  });
  renderPositionsReal(sorted, cfg);
}
function filterAlert(val) {
  const rows = document.querySelectorAll('#positions-tbody tr:not(.expand-row)');
  rows.forEach((row, i) => {
    const isAlert = row.classList.contains('row-red') || row.classList.contains('row-amber') || row.classList.contains('row-green');
    row.style.display = (val === 'all' || isAlert) ? '' : 'none';
  });
}

function filterByAlert(type) {
  const rows = document.querySelectorAll('#positions-tbody tr:not(.expand-row)');
  const clearBtn = document.getElementById('strip-all');
  // Toggle: clicking same type again clears filter
  const current = document.getElementById('positions-tbody').getAttribute('data-filter');
  if (current === type) { type = 'all'; }
  document.getElementById('positions-tbody').setAttribute('data-filter', type);
  // Highlight active badge
  ['red','amber','green','ha'].forEach(t => {
    const el = document.getElementById('strip-' + t);
    if (el) el.style.outline = (type === t) ? '2px solid var(--accent)' : 'none';
  });
  if (clearBtn) clearBtn.style.display = (type !== 'all') ? '' : 'none';
  rows.forEach((row, i) => {
    const show = type === 'all' || row.classList.contains('row-' + type) || (type === 'ha' && row.classList.contains('row-ha-warn'));
    row.style.display = show ? '' : 'none';
    const expandRow = document.getElementById('expand-' + i);
    if (expandRow) expandRow.style.display = 'none';
  });
}

// ── STREAK (REAL) ────────────────────────────────────
// Groups by ENTRY DATE. Net P&L per day = sum(finalPl for closed) + sum(notionalPl for open).
// Green day = net positive (your entries that day are working). Red = net negative.
// This measures entry correctness, not close-date sequence.
function renderStreakReal(closed, open) {
  const allTrades = [...(closed||[]), ...(open||[])].filter(t => t.openDate);

  // Group by entry date string (normalise to yyyy-mm-dd key)
  const dayMap = {};
  allTrades.forEach(t => {
    const d = parseDate(t.openDate);
    if (isNaN(d)) return;
    const key = d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0');
    if (!dayMap[key]) dayMap[key] = { pl: 0, trades: 0, openCount: 0 };
    const pl = t.closeDate ? (t.finalPl || 0) : (t.notionalPl || 0);
    dayMap[key].pl += pl;
    dayMap[key].trades++;
    if (!t.closeDate) dayMap[key].openCount++;
  });

  const days = Object.keys(dayMap).sort();
  const seq = days.map(k => dayMap[k].pl >= 0 ? 'W' : 'L');

  const container = document.getElementById('streak-blocks');
  if (container) {
    container.innerHTML = days.map((k, i) => {
      const s = seq[i];
      const d = dayMap[k];
      const sign = d.pl >= 0 ? '+' : '';
      const plFmt = sign + '₹' + Math.round(Math.abs(d.pl)).toLocaleString('en-IN');
      const openNote = d.openCount > 0 ? ` (${d.openCount} open)` : '';
      const label = k.slice(5).replace('-', '/'); // MM/DD
      return `<div class="streak-block ${s.toLowerCase()}" title="${label} · ${d.trades} trade${d.trades!==1?'s':''} · Net ${plFmt}${openNote}">${s}</div>`;
    }).join('');
  }

  // Streak stats
  let longestWin = 0, longestLoss = 0, tmp = seq.length > 0 ? 1 : 0;
  for (let i = 1; i < seq.length; i++) {
    if (seq[i] === seq[i-1]) tmp++; else tmp = 1;
    if (seq[i] === 'W' && tmp > longestWin) longestWin = tmp;
    if (seq[i] === 'L' && tmp > longestLoss) longestLoss = tmp;
  }
  if (seq.length > 0) {
    if (seq[0] === 'W') longestWin = Math.max(longestWin, 1);
    if (seq[0] === 'L') longestLoss = Math.max(longestLoss, 1);
  }
  let curRun = 0, runType = seq.length > 0 ? seq[seq.length-1] : '';
  for (let i = seq.length - 1; i >= 0; i--) { if (seq[i] === runType) curRun++; else break; }

  const streakInfo = document.getElementById('streak-info');
  if (streakInfo && seq.length > 0) {
    const col = runType === 'W' ? 'var(--green)' : 'var(--red)';
    const greenDays = seq.filter(s => s === 'W').length;
    const pct = Math.round(greenDays / seq.length * 100);
    streakInfo.innerHTML = `Current streak: <strong style="color:${col}">${curRun}${runType}</strong> &nbsp;|&nbsp; Entry success rate: <strong>${pct}%</strong> (${greenDays}/${seq.length} days) &nbsp;|&nbsp; Best: <strong>${longestWin}W</strong> &nbsp;|&nbsp; Worst: <strong style="color:var(--red)">${longestLoss}L</strong>`;
  }
}


// ── CALENDAR (REAL DATA) ─────────────────────────────
window._dashCalOffset = null; // null = auto (latest trade month), then user nav shifts from there
window._dashCalOffsetInit = false;
function dashCalNav(dir) {
  window._dashCalOffset = (window._dashCalOffset || 0) + dir;
  if (window._data) renderDashCalendar(window._data.closed);
}

function renderDashCalendar(closed) {
  const miniEl = document.getElementById('dash-cal-mini');
  if (!miniEl || !closed.length) return;
  const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const dayHeaders = ['S','M','T','W','T','F','S'];

  // Build dayMap from all closed trades
  const dayMap = {};
  closed.forEach(t => {
    if (!t.closeDate) return;
    const d = parseDate(t.closeDate);
    if (isNaN(d)) return;
    const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
    if (!dayMap[key]) dayMap[key] = { pl: 0, count: 0 };
    dayMap[key].pl += t.finalPl;
    dayMap[key].count++;
  });

  // On first render, default to latest month that has trades
  const now = new Date();
  if (window._dashCalOffset === null) {
    let latestDate = null;
    closed.forEach(t => {
      if (!t.closeDate) return;
      const d = parseDate(t.closeDate);
      if (!isNaN(d) && (!latestDate || d > latestDate)) latestDate = d;
    });
    if (latestDate) {
      window._dashCalOffset = (latestDate.getFullYear() - now.getFullYear()) * 12 + (latestDate.getMonth() - now.getMonth());
    } else {
      window._dashCalOffset = 0;
    }
  }

  // Show one month based on offset
  const offset = window._dashCalOffset || 0;
  const targetDate = new Date(now.getFullYear(), now.getMonth() + offset, 1);
  const calMonths = [{ year: targetDate.getFullYear(), month: targetDate.getMonth() }];

  // Intensity scale across all trade history
  const relevantPls = Object.values(dayMap).map(v => Math.abs(v.pl));
  const maxAbs = Math.max(...relevantPls, 1);

  const isLeapYear = y => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const daysInMonth = (y, m) => [31, isLeapYear(y)?29:28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m];

  // Build per-month trade list for hover popup
  const monthTradeMap = {};
  closed.forEach(t => {
    if (!t.closeDate) return;
    const d = parseDate(t.closeDate);
    if (isNaN(d)) return;
    const key = `${d.getFullYear()}-${d.getMonth()}`;
    if (!monthTradeMap[key]) monthTradeMap[key] = [];
    monthTradeMap[key].push({ stock: t.stock, pl: t.finalPl, date: t.closeDate });
  });

  miniEl.innerHTML = calMonths.map(({ year, month }) => {
    const firstDay = new Date(year, month, 1).getDay();
    const totalDays = daysInMonth(year, month);
    const monthPl = Object.entries(dayMap)
      .filter(([k]) => k.startsWith(`${year}-${month}-`))
      .reduce((s, [, v]) => s + v.pl, 0);
    const abspl = Math.abs(monthPl);
    const plShort = (monthPl >= 0 ? '+' : '-') + (abspl >= 100000 ? (abspl/100000).toFixed(1)+'L' : abspl >= 1000 ? (abspl/1000).toFixed(1)+'K' : Math.round(abspl));
    const plColor = monthPl >= 0 ? 'var(--green)' : 'var(--red)';

    const mKey = `${year}-${month}`;
    const mTrades = (monthTradeMap[mKey] || []).sort((a,b) => parseDate(a.date)-parseDate(b.date));
    const mTradeCount = mTrades.length;
    const tradeJson = JSON.stringify(mTrades).replace(/"/g, '&quot;');

    const isDark2 = document.documentElement.getAttribute('data-theme') === 'dark' ||
      (!document.documentElement.getAttribute('data-theme') && window.matchMedia('(prefers-color-scheme:dark)').matches);

    // Day-of-week header row
    let cellsHtml = dayHeaders.map(d =>
      `<div style="font-size:11px;color:#6b7280;text-align:center;font-weight:600;padding-bottom:4px;letter-spacing:.05em">${d}</div>`
    ).join('');

    // Empty leading cells
    for (let e = 0; e < firstDay; e++) cellsHtml += `<div></div>`;

    for (let day = 1; day <= totalDays; day++) {
      const entry = dayMap[`${year}-${month}-${day}`];
      if (entry) {
        const ratio = Math.abs(entry.pl) / maxAbs;
        let bg, textColor, plColor2;
        if (entry.pl >= 0) {
          bg = isDark2
            ? (ratio > 0.66 ? '#064E3B' : ratio > 0.33 ? '#065F46' : '#0a3d2e')
            : (ratio > 0.66 ? '#d1fae5' : ratio > 0.33 ? '#a7f3d0' : '#ecfdf5');
          textColor = isDark2 ? '#f0fdf4' : '#064E3B';
          plColor2  = isDark2 ? '#34d399' : '#059669';
        } else {
          bg = isDark2
            ? (ratio > 0.66 ? '#450A0A' : ratio > 0.33 ? '#7F1D1D' : '#3b0a0a')
            : (ratio > 0.66 ? '#fee2e2' : ratio > 0.33 ? '#fecaca' : '#fff1f2');
          textColor = isDark2 ? '#fef2f2' : '#7f1d1d';
          plColor2  = isDark2 ? '#f87171' : '#dc2626';
        }
        const sign = entry.pl >= 0 ? '+' : '-';
        const absVal = Math.abs(entry.pl);
        const plFmt = absVal >= 100000
          ? sign + (absVal/100000).toFixed(1) + 'L'
          : absVal >= 10000
          ? sign + (absVal/1000).toFixed(0) + 'k'
          : absVal >= 1000
          ? sign + (absVal/1000).toFixed(1) + 'k'
          : sign + Math.round(absVal).toLocaleString('en-IN');
        const tip = `${months[month]} ${day}: ${entry.pl>=0?'+':''}₹${Math.round(absVal).toLocaleString('en-IN')} · ${entry.count} trade${entry.count>1?'s':''}`;
        cellsHtml += `<div title="${tip}" style="border-radius:8px;background:${bg};padding:8px 4px 6px;display:flex;flex-direction:column;align-items:center;justify-content:center;cursor:default;min-height:56px;box-sizing:border-box">
          <span style="font-size:10px;font-weight:500;color:${textColor};opacity:.7;line-height:1">${day}</span>
          <span style="font-size:14px;font-weight:800;color:${plColor2};margin-top:3px;line-height:1;white-space:nowrap">${plFmt}</span>
        </div>`;
      } else {
        const bg2 = isDark2 ? '#1a2236' : '#f3f4f6';
        cellsHtml += `<div style="border-radius:8px;background:${bg2};min-height:56px;display:flex;align-items:center;justify-content:center">
          <span style="font-size:14px;font-weight:500;color:#374151;opacity:.35">${day}</span>
        </div>`;
      }
    }

    return `<div>
      <div data-cal-trades="${tradeJson}" data-cal-month="${months[month]} ${year}" data-cal-pl="${plShort}" data-cal-plcolor="${plColor}"
           onmouseenter="showCalMonthPopup(this,event)" onmouseleave="hideCalMonthPopup()"
           style="display:flex;align-items:baseline;justify-content:space-between;margin-bottom:8px;cursor:pointer;padding:2px 0">
        <span style="font-size:13px;font-weight:700;text-transform:uppercase;letter-spacing:.06em;color:var(--text-secondary)">${months[month]} ${year}</span>
        <span style="display:flex;align-items:baseline;gap:8px">
          ${mTradeCount > 0 ? `<span style="font-size:11px;font-weight:600;color:var(--text-muted)">${mTradeCount} trade${mTradeCount>1?'s':''}</span>` : ''}
          <span style="font-size:16px;font-weight:800;color:${plColor}">${plShort}</span>
        </span>
      </div>
      <div style="display:grid;grid-template-columns:repeat(7,1fr);gap:5px">${cellsHtml}</div>
    </div>`;
  }).join('');
}

function showCalMonthPopup(el, event) {
  hideCalMonthPopup();
  let trades; try { trades = JSON.parse(el.getAttribute('data-cal-trades').replace(/&quot;/g, '"')); } catch(e) { return; }
  if (!trades.length) return;
  const monthLabel = el.getAttribute('data-cal-month');
  const plLabel    = el.getAttribute('data-cal-pl');
  const plColor    = el.getAttribute('data-cal-plcolor');
  const fmtPl = v => (v >= 0 ? '+₹' : '-₹') + Math.abs(Math.round(v)).toLocaleString('en-IN');

  const rows = trades.map(t => {
    const c = (t.pl >= 0) ? '#22C55E' : '#F43F5E';
    return `<div style="display:flex;justify-content:space-between;align-items:center;gap:16px;padding:5px 0;border-bottom:1px solid rgba(255,255,255,0.06)">
      <div style="display:flex;align-items:center;gap:8px">
        <span style="font-size:12px;font-weight:700;color:var(--text-primary)">${t.stock}</span>
        <span style="font-size:10px;color:var(--text-muted)">${t.date}</span>
      </div>
      <span style="font-size:12px;font-weight:800;color:${c};white-space:nowrap">${fmtPl(t.pl)}</span>
    </div>`;
  }).join('');

  const total = trades.reduce((s,t) => s+t.pl, 0);
  const popup = document.createElement('div');
  popup.id = 'cal-month-popup';
  popup.style.cssText = 'position:fixed;z-index:9999;background:var(--surface);border:1px solid var(--border);border-radius:12px;box-shadow:0 8px 32px rgba(0,0,0,0.35);padding:14px 16px;min-width:240px;max-width:300px;pointer-events:none';
  popup.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:10px;padding-bottom:8px;border-bottom:1px solid var(--border)">
      <span style="font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:.05em;color:var(--text-secondary)">${monthLabel}</span>
      <span style="font-size:15px;font-weight:800;color:${plColor}">${plLabel}</span>
    </div>
    <div style="max-height:260px;overflow-y:auto">${rows}</div>
    <div style="display:flex;justify-content:space-between;align-items:center;margin-top:8px;padding-top:8px;border-top:1px solid var(--border)">
      <span style="font-size:11px;color:var(--text-muted)">${trades.length} trade${trades.length>1?'s':''}</span>
      <span style="font-size:13px;font-weight:800;color:${total>=0?'#22C55E':'#F43F5E'}">${fmtPl(total)}</span>
    </div>`;
  document.body.appendChild(popup);

  // Position: above/below the header row, left-aligned
  const rect = el.getBoundingClientRect();
  const popW = 300, popH = popup.offsetHeight || 200;
  let left = rect.left;
  let top  = rect.bottom + 8;
  if (left + popW > window.innerWidth - 8) left = window.innerWidth - popW - 8;
  if (top + popH > window.innerHeight - 8) top = rect.top - popH - 8;
  popup.style.left = left + 'px';
  popup.style.top  = top  + 'px';
}
function hideCalMonthPopup() {
  const p = document.getElementById('cal-month-popup');
  if (p) p.remove();
}

function renderCalendarReal(closed, forceYear) {
  const grid = document.getElementById('cal-grid');
  const months = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  const dayHeaders = ['S','M','T','W','T','F','S'];

  // Cache closed trades for year-switch without refetch
  window._calClosed = closed;

  // Group by close date (all years)
  const dayMap = {};
  closed.forEach(t => {
    if (!t.closeDate) return;
    const d = parseDate(t.closeDate);
    if (isNaN(d)) return;
    const key = `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
    if (!dayMap[key]) dayMap[key] = { date: d, pl: 0, trades: [] };
    dayMap[key].pl += t.finalPl;
    dayMap[key].trades.push(t);
  });

  const allDates = Object.values(dayMap).map(v => v.date);
  const allYears = [...new Set(allDates.map(d => d.getFullYear()))].sort();
  const latestYear = allYears.length > 0 ? Math.max(...allYears) : new Date().getFullYear();
  const year = forceYear || window._calYear || latestYear;
  window._calYear = year;

  // Render year selector buttons
  const yearBtns = document.getElementById('cal-year-btns');
  if (yearBtns) {
    yearBtns.innerHTML = allYears.map(y =>
      `<button onclick="renderCalendarReal(window._calClosed,${y})"
        style="padding:4px 10px;border-radius:16px;border:1px solid var(--border);
               background:${y===year?'var(--accent)':'var(--surface)'};
               color:${y===year?'#fff':'var(--text-secondary)'};
               font-size:12px;font-weight:600;cursor:pointer">${y}</button>`
    ).join('');
  }
  const titleEl = document.getElementById('cal-title');
  if (titleEl) titleEl.textContent = `P&L Calendar — ${year}`;

  // Filter dayMap to selected year only for intensity scaling
  const yearEntries = Object.fromEntries(Object.entries(dayMap).filter(([k]) => k.startsWith(year + '-')));
  const maxAbs = Math.max(...Object.values(yearEntries).map(v => Math.abs(v.pl)), 1);
  // Annual summary
  const annualSummaryEl = document.getElementById('cal-annual-summary');
  if (annualSummaryEl) {
    const yearPl = Object.values(yearEntries).reduce((s,v)=>s+v.pl, 0);
    const yearTradingDays = Object.keys(yearEntries).length;
    const yearWinDays = Object.values(yearEntries).filter(v=>v.pl>0).length;
    const plColor = yearPl >= 0 ? 'var(--green)' : 'var(--red)';
    annualSummaryEl.innerHTML = `<span style="color:${plColor};font-weight:700">${yearPl>=0?'+':''}₹${Math.round(Math.abs(yearPl)).toLocaleString('en-IN')}</span> &nbsp;·&nbsp; ${yearTradingDays} exit days &nbsp;·&nbsp; <span style="color:var(--green)">${yearWinDays} green</span> / <span style="color:var(--red)">${yearTradingDays-yearWinDays} red</span>`;
  }
  const isLeap = (year % 4 === 0 && year % 100 !== 0) || (year % 400 === 0);
  const daysInMonth = [31, isLeap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

  let html = '';
  months.forEach((m, mi) => {
    const firstDay = new Date(year, mi, 1).getDay();
    html += `<div class="cal-month"><div class="cal-month-name">${m} ${year}</div><div class="cal-days-grid">`;
    dayHeaders.forEach(d => { html += `<div class="cal-day-header">${d}</div>`; });
    for (let e = 0; e < firstDay; e++) html += `<div class="cal-cell empty"></div>`;
    for (let day = 1; day <= daysInMonth[mi]; day++) {
      const entry = yearEntries[`${year}-${mi}-${day}`];
      if (entry) {
        const ratio = Math.abs(entry.pl) / maxAbs;
        const cls = entry.pl >= 0 ? (ratio > 0.66 ? 'profit-3' : ratio > 0.33 ? 'profit-2' : 'profit-1') : (ratio > 0.66 ? 'loss-3' : ratio > 0.33 ? 'loss-2' : 'loss-1');
        const plFmt = (entry.pl >= 0 ? '+₹' : '-₹') + Math.round(Math.abs(entry.pl)).toLocaleString('en-IN');
        const tradesInfo = entry.trades.map(t => ({
          stock: t.stock || '—',
          pl: (t.finalPl >= 0 ? '+₹' : '-₹') + Math.round(Math.abs(t.finalPl)).toLocaleString('en-IN'),
          plSign: t.finalPl >= 0 ? '+' : '-',
          setup: parseSetupType(t.setupType).label,
          invested: t.totalInvested || t.positionSize || 0
        }));
        const tip = JSON.stringify({ pnl: plFmt, trades: tradesInfo }).replace(/"/g, '&quot;');
        const plCompact = (entry.pl >= 0 ? '+' : '-') + (Math.abs(entry.pl) >= 100000 ? (Math.abs(entry.pl)/1000).toFixed(0)+'k' : Math.abs(entry.pl) >= 1000 ? (Math.abs(entry.pl)/1000).toFixed(1)+'k' : Math.round(Math.abs(entry.pl)));
        html += `<div class="cal-cell ${cls}" data-trade="${tip}" data-date="${m} ${day}" onmouseenter="showCalTooltip(event,this)" onmouseleave="hideCalTooltip()"><span class="cal-cell-day">${day}</span><span class="cal-cell-pl">${plCompact}</span></div>`;
      } else {
        html += `<div class="cal-cell no-trade"><span class="cal-cell-day" style="color:var(--text-muted);opacity:0.4">${day}</span></div>`;
      }
    }
    html += `</div></div>`;
  });
  grid.innerHTML = html;

  if (!document.getElementById('cal-tooltip')) {
    const tt = document.createElement('div');
    tt.id = 'cal-tooltip';
    tt.style.cssText = 'position:fixed;z-index:9999;pointer-events:none;display:none;background:var(--surface);border:1px solid var(--border);border-radius:8px;padding:10px 13px;box-shadow:0 8px 24px rgba(0,0,0,0.15);font-size:12px;line-height:1.6;min-width:160px;';
    document.body.appendChild(tt);
  }
}

function showCalTooltip(e, el) {
  const tt = document.getElementById('cal-tooltip');
  const data = JSON.parse(el.getAttribute('data-trade').replace(/&quot;/g, '"'));
  const date = el.getAttribute('data-date');
  const isProfit = data.pnl.startsWith('+');
  const totalColor = isProfit ? 'var(--green)' : 'var(--red)';
  const tradesHtml = data.trades.map(t => {
    const tColor = t.plSign === '+' ? 'var(--green)' : 'var(--red)';
    return `<div style="border-top:1px solid var(--border);margin-top:6px;padding-top:6px">
      <div style="display:flex;justify-content:space-between;gap:16px">
        <span style="font-weight:700;color:var(--text-primary)">${t.stock}</span>
        <span style="font-weight:700;color:${tColor}">${t.pl}</span>
      </div>
      <div style="display:flex;gap:12px;margin-top:2px;font-size:11px;color:var(--text-muted)">
        <span>${t.setup}</span>${t.partial==='Y'?'<span style="color:var(--green)">· partial exit</span>':''}
      </div>
    </div>`;
  }).join('');
  tt.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:baseline;gap:16px;margin-bottom:2px">
      <span style="color:var(--text-muted);font-size:11px">${date}</span>
      <span style="font-weight:700;font-size:13px;color:${totalColor}">${data.pnl}</span>
    </div>
    ${data.trades.length > 1 ? `<div style="font-size:10px;color:var(--text-muted);margin-bottom:2px">${data.trades.length} trades closed</div>` : ''}
    ${tradesHtml}
  `;
  tt.style.display = 'block';
  positionCalTooltip(e, tt);
}

function positionCalTooltip(e, tt) {
  const x = e.clientX + 12;
  const y = e.clientY - 10;
  const rect = tt.getBoundingClientRect();
  tt.style.left = (x + rect.width > window.innerWidth ? x - rect.width - 24 : x) + 'px';
  tt.style.top = (y + rect.height > window.innerHeight ? y - rect.height : y) + 'px';
}

function hideCalTooltip() {
  const tt = document.getElementById('cal-tooltip');
  if (tt) tt.style.display = 'none';
}

// ── COLUMN MAPPINGS CONFIG ────────────────────────────
function renderColMappings() {
  const cfg = loadConfig();
  const fields = [
    { label: 'Open/Closed Flag (YES=open, NO=closed)', key: 'flagCol' },
    { label: 'Stock Name', key: 'stockCol' },
    { label: 'Entry / Open Date', key: 'openDateCol' },
    { label: 'Exit / Close Date', key: 'closeDateCol' },
    { label: 'CMP — Current Market Price', key: 'cmpCol' },
    { label: '21-Day High (GTT trigger price)', key: 'sevenDayLowCol' },
    { label: 'GTT Placed Price (col J)', key: 'stopLossCol' },
    { label: 'Position Size ₹ (base lot)', key: 'initRiskRsCol' },
    { label: 'Risk % of Portfolio', key: 'initRiskPctCol' },
    { label: 'Qty', key: 'qtyCol' },
    { label: 'Entry Price', key: 'entryPriceCol' },
    { label: 'Total Invested ₹ (col S)', key: 'setupTypeCol' },
    { label: '6% Target CMP (col X)', key: 'plPctCol' },
    { label: 'Notional P&L ₹ (col V)', key: 'notionalPlCol' },
    { label: 'Final Exit Price', key: 'finalExitPriceCol' },
    { label: 'Final P&L ₹', key: 'finalPlCol' },
    { label: 'Final P&L %', key: 'finalPlPctCol' },
    { label: 'Trade Age (days)', key: 'ageCol' },
    { label: 'MAE %', key: 'maeCol', optional: true },
    { label: 'MFE %', key: 'mfeCol', optional: true },
    { label: 'Sector', key: 'sectorCol', optional: true },
  ];
  const container = document.getElementById('col-mappings');
  container.innerHTML = fields.map(f => `
    <div class="config-map-row">
      <div class="config-map-label">${f.label}${f.optional ? ' <span class="config-map-opt">(optional)</span>' : ''}</div>
      <input type="text" id="cfg-${f.key}" class="col-select" value="${cfg[f.key] || DEFAULT_CONFIG[f.key]}" maxlength="3" style="text-transform:uppercase;width:70px">
    </div>`).join('');
}

// ── CONFIG SAVE / POPULATE ────────────────────────────
function populateConfigPage() {
  const cfg = loadConfig();
  const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = v; };
  setVal('cfg-url', cfg.url);
  setVal('cfg-key', cfg.key || '');
  setVal('cfg-sheet', cfg.sheet);
  setVal('cfg-header-rows', cfg.headerRows);
  setVal('cfg-portfolio-cell', cfg.portfolioCell);
  setVal('cfg-initial-cap-cell', cfg.initialCapCell);
  setVal('cfg-max-heat', cfg.maxHeat);
  setVal('cfg-target-pct', cfg.targetPct || 7);
  setVal('cfg-lockin-pct', cfg.lockInPct || 6);
  setVal('cfg-heat-green', cfg.heatGreen);
  setVal('cfg-heat-amber', cfg.heatAmber);
  setVal('cfg-max-positions', cfg.maxPositions);
  setVal('cfg-max-age', (cfg.maxAge||90));
  setVal('cfg-weekly-target', cfg.weeklyTarget || 0);
  updateConnStatus(cfg.url ? 'configured' : 'not-configured');
}

function updateConnStatus(state) {
  const dot = document.getElementById('conn-status-dot');
  const text = document.getElementById('conn-status-text');
  if (!dot || !text) return;
  const states = {
    'configured': ['var(--green)', 'URL configured — click Test to verify, or Save & Refresh to load data'],
    'connected':  ['var(--green)', 'Connected — data loaded successfully'],
    'error':      ['var(--red)',   'Connection error — check URL and try again'],
    'not-configured': ['var(--amber)', 'Not connected — enter your sheet script URL above'],
  };
  const [color, msg] = states[state] || states['not-configured'];
  dot.style.background = color;
  text.textContent = msg;
}

function exportConfig() {
  const cfg = loadConfig();
  const exportable = { ...cfg }; delete exportable.key;   // the access key never leaves this browser
  const json = JSON.stringify(exportable, null, 2);
  const box = document.getElementById('cfg-export-box');
  const txt = document.getElementById('cfg-export-text');
  if (box) box.style.display = 'block';
  if (txt) { txt.value = json; txt.select(); }
  try { document.execCommand('copy'); showToast('Config copied to clipboard', 'green'); }
  catch(e) { showToast('Select the text above and copy manually', 'amber'); }
}

function importConfig() {
  const json = prompt('Paste your config JSON here:');
  if (!json) return;
  try {
    const parsed = JSON.parse(json);
    const merged = { ...DEFAULT_CONFIG, ...parsed, key: loadConfig().key || '' };
    saveConfig(merged);
    populateConfigPage();
    renderColMappings();
    showToast('Config imported — refreshing data…', 'green');
    setTimeout(() => refreshData(), 500);
  } catch(e) {
    showToast('Invalid config — could not parse JSON', 'red');
  }
}

function saveAllConfig() {
  const cfg = loadConfig();
  const getVal = (id, fb) => { const el = document.getElementById(id); return el ? el.value.trim() : fb; };
  cfg.url = getVal('cfg-url', cfg.url);
  cfg.key = getVal('cfg-key', cfg.key || '');
  cfg.sheet = getVal('cfg-sheet', cfg.sheet) || 'TRADES';
  cfg.headerRows = getVal('cfg-header-rows', cfg.headerRows) || '1';
  cfg.portfolioCell = getVal('cfg-portfolio-cell', cfg.portfolioCell).toUpperCase() || cfg.portfolioCell;
  cfg.initialCapCell = getVal('cfg-initial-cap-cell', cfg.initialCapCell).toUpperCase() || cfg.initialCapCell;
  cfg.maxHeat    = parseFloat(getVal('cfg-max-heat', cfg.maxHeat)) || cfg.maxHeat;
  cfg.targetPct  = parseFloat(getVal('cfg-target-pct', cfg.targetPct || 7)) || cfg.targetPct || 7;
  cfg.lockInPct  = parseFloat(getVal('cfg-lockin-pct', cfg.lockInPct || 6)) || cfg.lockInPct || 6;
  cfg.heatGreen = parseFloat(getVal('cfg-heat-green', cfg.heatGreen)) || cfg.heatGreen;
  cfg.heatAmber = parseFloat(getVal('cfg-heat-amber', cfg.heatAmber)) || cfg.heatAmber;
  cfg.maxPositions = parseInt(getVal('cfg-max-positions', cfg.maxPositions)) || cfg.maxPositions;
  cfg.maxAge = parseInt(getVal('cfg-max-age', cfg.maxAge || 90)) || cfg.maxAge || 90;
  cfg.weeklyTarget = parseInt(getVal('cfg-weekly-target', cfg.weeklyTarget || 0)) || 0;
  ['flagCol','stockCol','openDateCol','closeDateCol','cmpCol','sevenDayLowCol','stopLossCol',
   'initRiskRsCol','initRiskPctCol','qtyCol','entryPriceCol','setupTypeCol','plPctCol',
   'notionalPlCol','finalExitPriceCol','finalPlCol','finalPlPctCol','ageCol','maeCol','mfeCol','sectorCol'
  ].forEach(key => { const v = getVal('cfg-' + key, cfg[key] || '').toUpperCase().trim(); if (v) cfg[key] = v; });
  // Validate column letters — warn if any col mapping looks wrong (not A-ZZ pattern)
  const colKeys = ['flagCol','stockCol','openDateCol','closeDateCol','cmpCol','sevenDayLowCol','stopLossCol',
    'initRiskRsCol','initRiskPctCol','qtyCol','entryPriceCol','setupTypeCol','plPctCol',
    'notionalPlCol','finalExitPriceCol','finalPlCol','finalPlPctCol','ageCol','maeCol','mfeCol','sectorCol'];
  const badCols = colKeys.filter(k => cfg[k] && !/^[A-Z]{1,3}$/.test(cfg[k]));
  if (badCols.length > 0) {
    showToast('⚠ Invalid column(s): ' + badCols.map(k => k.replace('Col','') + '=' + cfg[k]).join(', '), 'red');
    return;
  }
  saveConfig(cfg);
  showToast('Configuration saved!', 'green');
  updateConnStatus(cfg.url ? 'configured' : 'not-configured');
}

async function testConnection() {
  const urlEl = document.getElementById('cfg-url');
  if (!urlEl || !urlEl.value.trim()) { showToast('Enter a URL first', 'amber'); return; }
  const cfg = loadConfig();
  cfg.url = urlEl.value.trim();
  const keyEl = document.getElementById('cfg-key'); if (keyEl) cfg.key = keyEl.value.trim();
  saveConfig(cfg);
  showToast('Testing connection…', 'blue');
  const data = await fetchData();
  if (data) {
    updateConnStatus('connected');
    showToast(`Connected! ${data.open.length} open + ${data.closed.length} closed trades`, 'green');
  } else {
    updateConnStatus('error');
  }
}

// ── TOAST ─────────────────────────────────────────────
function showToast(msg, type = 'green') {
  let tt = document.getElementById('toast');
  if (!tt) {
    tt = document.createElement('div');
    tt.id = 'toast';
    tt.style.cssText = 'position:fixed;bottom:24px;right:24px;z-index:10000;padding:12px 18px;border-radius:10px;font-size:13px;font-weight:600;box-shadow:0 8px 24px rgba(0,0,0,0.2);opacity:0;transition:opacity 0.3s;pointer-events:none;max-width:360px;';
    document.body.appendChild(tt);
  }
  const colors = { green:['var(--green-soft)','var(--green)'], red:['var(--red-soft)','var(--red)'], amber:['var(--amber-soft)','var(--amber)'], blue:['var(--accent-soft)','var(--accent)'] };
  const [bg, color] = colors[type] || colors.green;
  tt.style.background = bg; tt.style.color = color; tt.style.border = `1px solid ${color}`;
  tt.textContent = msg; tt.style.opacity = '1';
  clearTimeout(tt._t); tt._t = setTimeout(() => { tt.style.opacity = '0'; }, 3500);
}

// ── APEXCHARTS HELPERS ────────────────────────────────
function baseOpts(height = 220) {
  const c = chartColors();
  return {
    chart: { height, background: c.bg, toolbar: { show: false }, animations: { speed: 500 }, fontFamily: 'inherit' },
    theme: { mode: isDark() ? 'dark' : 'light' },
    grid: { borderColor: c.grid, strokeDashArray: 3, yaxis: { lines: { show: false } } },
    xaxis: { labels: { style: { colors: c.text, fontSize: '11px' } }, axisBorder: { show: false }, axisTicks: { show: false } },
    yaxis: { labels: { style: { colors: c.text, fontSize: '11px' } } },
    tooltip: { theme: isDark() ? 'dark' : 'light' },
    legend: { labels: { colors: c.text } },
  };
}

// ── PERFORMANCE CHARTS ────────────────────────────────
// Async chart render queue — yields between each chart so UI stays responsive
const _chartQ = (() => {
  let _q = [], _running = false;
  function _drain() {
    if (!_q.length) { _running = false; return; }
    _running = true;
    const fn = _q.shift();
    setTimeout(() => { try { fn(); } catch(e) { console.warn('chart err', e); } _drain(); }, 0);
  }
  return fn => { _q.push(fn); if (!_running) _drain(); };
})();

let perfCharts = [];
function destroyAndReinitPerf() {
  perfCharts.forEach(c => { try{c.destroy();}catch(e){} }); perfCharts = [];
  if (window._eqChartInst) { try{window._eqChartInst.destroy();}catch(e){} window._eqChartInst=null; }
  if (window._ddChartInst) { try{window._ddChartInst.destroy();}catch(e){} window._ddChartInst=null; }
  const d = window._data;
  initPerfCharts(d ? d.closed : [], d ? d.initialCapital : 0, d ? d.open : []);
}
function destroyAndReinitAnalysis() {
  analysisCharts.forEach(c => c.destroy()); analysisCharts = [];
  const d = window._data;
  initAnalysisCharts(d ? d.open : [], d ? d.closed : []);
}

function initPerfCharts(closed, initialCapital, open) {
  if (!closed || !closed.length) return;
  const c = chartColors();
  const sorted = [...closed].filter(t => t.closeDate).sort((a, b) => parseDate(a.closeDate) - parseDate(b.closeDate));

  let eq = initialCapital || 0, peak = eq;
  const eqData = [], ddData = [], xLbls = [];
  sorted.forEach(t => {
    eq += t.finalPl; if (eq > peak) peak = eq;
    eqData.push(Math.round(eq));
    ddData.push(parseFloat(((eq - peak) / peak * 100).toFixed(2)));
    xLbls.push(t.closeDate);
  });

  // "Today" point = realised equity + open unrealised MTM (separate series, dashed)
  const openArr = open || [];
  const totalUnrealised = openArr.reduce((s, t) => s + (t.notionalPl || 0), 0);
  const todayEq = totalUnrealised !== 0 ? Math.round(eq + totalUnrealised) : null;
  // Build Today series: null for all closed points, then the combined value
  const todaySeries = eqData.map(() => null);
  if (todayEq !== null) {
    todaySeries[todaySeries.length - 1] = eqData[eqData.length - 1]; // connect from last closed
    todaySeries.push(todayEq);
    xLbls.push('Today');
    eqData.push(null); // closed series has no value at Today
  }

  // ── Equity Curve — interactive with month pills, DD toggle, % Y-axis ──
  // Store full sorted list for filtering; use % return not ₹
  window._eqSorted = sorted;
  window._eqOpen = open || [];
  window._eqInitialCapital = initialCapital || 0;
  window._eqDDOn = false;
  window._eqMode = window._eqMode || '%';
  window._eqMonth = 'all';

  // Reset DD button state
  const ddBtn = document.getElementById('eq-dd-toggle');
  if (ddBtn) { ddBtn.textContent = '▶ DD OFF'; ddBtn.style.background = ''; ddBtn.style.borderColor = ''; ddBtn.style.color = ''; }
  // Reset mode button state (preserve user's chosen mode across tab re-entries)
  const modeBtn = document.getElementById('eq-mode-toggle');
  if (modeBtn) {
    const isAbs = window._eqMode === '₹';
    modeBtn.textContent = isAbs ? '₹ Absolute' : '% Return';
    modeBtn.style.background = isAbs ? 'rgba(99,102,241,0.15)' : '';
    modeBtn.style.borderColor = isAbs ? 'var(--accent)' : '';
    modeBtn.style.color = isAbs ? 'var(--accent)' : '';
  }

  // Build month pills — clear first to avoid duplication on re-init
  const eqMonths = [...new Set(sorted.map(t => {
    const d = parseDate(t.closeDate); if (isNaN(d)) return null;
    return d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0');
  }).filter(Boolean))].sort();
  const pillsEl = document.getElementById('eq-month-pills');
  if (pillsEl) {
    pillsEl.innerHTML = '<button class="eq-pill active" onclick="filterEqMonth(this,\'all\')">All</button>';
    const MNAMES = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    eqMonths.forEach(m => {
      const [y, mo] = m.split('-');
      const btn = document.createElement('button');
      btn.className = 'eq-pill';
      btn.textContent = MNAMES[parseInt(mo)-1] + ' ' + y.slice(2);
      btn.setAttribute('data-month', m);
      btn.onclick = function() { filterEqMonth(this, m); };
      pillsEl.appendChild(btn);
    });
  }

  renderEqChart();

  function renderEqChart() {
    const c2 = chartColors();
    const month = window._eqMonth;
    const allTrades = window._eqSorted;
    const cap = window._eqInitialCapital;
    const openArr = window._eqOpen;

    // Filter to month if set; if month filter active, only show trades in that month
    // but start equity from the running total up to that point
    let displayTrades, startEq;
    if (month === 'all') {
      displayTrades = allTrades;
      startEq = cap;
    } else {
      // Start equity from cumulative total before this month
      const [fy, fm] = month.split('-').map(Number);
      const before = allTrades.filter(t => {
        const d = parseDate(t.closeDate); if (isNaN(d)) return false;
        return d.getFullYear() < fy || (d.getFullYear() === fy && d.getMonth()+1 < fm);
      });
      startEq = cap + before.reduce((s,t) => s+t.finalPl, 0);
      displayTrades = allTrades.filter(t => {
        const d = parseDate(t.closeDate); if (isNaN(d)) return false;
        return d.getFullYear() === fy && d.getMonth()+1 === fm;
      });
    }

    const isAbsMode = window._eqMode === '₹';
    let runEq = startEq, peak = month === 'all' ? cap : startEq;
    const retData = [], ddData2 = [], labels = [], tradeLabels = [];
    displayTrades.forEach(t => {
      runEq += t.finalPl;
      if (runEq > peak) peak = runEq;
      const ret = cap > 0 ? (runEq - cap) / cap * 100 : 0;
      retData.push(isAbsMode ? parseFloat(runEq.toFixed(0)) : parseFloat(ret.toFixed(2)));
      ddData2.push(parseFloat(((runEq - peak) / peak * 100).toFixed(2)));
      labels.push(t.closeDate);
      const plSign = t.finalPlPct >= 0 ? '+' : '';
      const capVal = isAbsMode ? '₹' + Math.round(runEq).toLocaleString('en-IN') : (ret>=0?'+':'')+ret.toFixed(2)+'%';
      tradeLabels.push(t.stock + ' · ' + plSign + t.finalPlPct.toFixed(1) + '% · ' + t.closeDate);
      tradeLabels[tradeLabels.length-1] = t.stock + ' · ' + plSign + '₹' + Math.abs(Math.round(t.finalPl)).toLocaleString('en-IN') + ' · ' + t.closeDate;
    });

    // Today point — dashed amber second series showing combined (realised + open MTM)
    const totalUnrealised2 = openArr.reduce((s,t) => s+(t.notionalPl||0), 0);
    const todayData = retData.map(() => null); // null for all closed points
    let todayTooltipLabel = '';
    if (month === 'all' && totalUnrealised2 !== 0) {
      // Anchor point at last closed value so the dashed line visually connects
      todayData[todayData.length - 1] = retData[retData.length - 1];
      // Combined value at Today
      const combinedRunEq = runEq + totalUnrealised2;
      const todayVal = isAbsMode
        ? parseFloat(combinedRunEq.toFixed(0))
        : parseFloat(((combinedRunEq - cap) / cap * 100).toFixed(2));
      todayData.push(todayVal);
      retData.push(null);
      labels.push('Today');
      todayTooltipLabel = 'Open MTM · ' + (totalUnrealised2 >= 0 ? '+' : '') + '₹' + Math.abs(Math.round(totalUnrealised2)).toLocaleString('en-IN');
      tradeLabels.push(todayTooltipLabel);
    }
    const hasTodaySeries = todayData.some(v => v !== null);

    const sparseLabels = labels.map((l, i) => {
      const step = Math.ceil(labels.length / 7);
      return (i % step === 0 || i === labels.length - 1) ? l : '';
    });

    const amberColor = '#F6AD55';
    const ddOn = window._eqDDOn;

    // Compute zero-crosspoint for gradient so fill is green above 0 and red below 0
    const validRet = retData.filter(v => v != null);
    const retMin = validRet.length ? Math.min(...validRet) : 0;
    const retMax = validRet.length ? Math.max(...validRet) : 1;
    const retRange = (retMax - retMin) || 1;
    // zeroFrac: how far down from the TOP of the chart area is the zero line (0–100)
    const zeroFrac = retMax > 0 ? Math.min(100, Math.max(0, Math.round((retMax / retRange) * 100))) : 0;
    const allPositive = retMin >= 0;
    const allNegative = retMax <= 0;
    // Line stroke color: green if overall positive, red if negative, gradient effect via fill
    const realisedColor2 = allNegative ? c2.red : c2.green;
    // Build colorStops that flip from green to red at y=0
    const eqColorStops = allPositive
      ? [[{ offset: 0, color: c2.green, opacity: 0.45 }, { offset: 100, color: c2.green, opacity: 0.02 }]]
      : allNegative
        ? [[{ offset: 0, color: c2.red, opacity: 0.02 }, { offset: 100, color: c2.red, opacity: 0.45 }]]
        : [[
            { offset: 0,           color: c2.green, opacity: 0.45 },
            { offset: zeroFrac,    color: c2.green, opacity: 0.05 },
            { offset: zeroFrac,    color: c2.red,   opacity: 0.05 },
            { offset: 100,         color: c2.red,   opacity: 0.4  },
          ]];

    // Destroy previous eq chart if exists
    if (window._eqChartInst) { try { window._eqChartInst.destroy(); } catch(e){} }
    if (window._ddChartInst) { try { window._ddChartInst.destroy(); } catch(e){} }

    const eqEl = document.getElementById('chart-equity');
    const ddEl = document.getElementById('chart-drawdown');
    if (!eqEl) return;

    const series = [{ name: 'Realised', data: retData }];
    if (hasTodaySeries) series.push({ name: 'Combined (incl. open MTM)', data: todayData });

    window._eqChartInst = new ApexCharts(eqEl, {
      ...baseOpts(260), chart: { ...baseOpts(260).chart, type: 'area', id: 'eq-main' },
      series,
      xaxis: { ...baseOpts().xaxis, categories: sparseLabels, labels: { ...baseOpts().xaxis.labels, rotate: 0, hideOverlappingLabels: true } },
      yaxis: { labels: { style:{colors:c2.text,fontSize:'11px'}, formatter: v => v != null ? (isAbsMode ? '₹'+Math.round(v).toLocaleString('en-IN') : (v>=0?'+':'')+v.toFixed(1)+'%') : '' } },
      colors: hasTodaySeries ? [realisedColor2, amberColor] : [realisedColor2],
      fill: { type: 'gradient', gradient: { type: 'vertical', colorStops: hasTodaySeries ? [...eqColorStops, [{ offset:0, color: amberColor, opacity:0.3 },{ offset:100, color: amberColor, opacity:0.02 }]] : eqColorStops } },
      stroke: { curve: 'smooth', width: hasTodaySeries ? [2.5, 2.5] : [2.5], dashArray: hasTodaySeries ? [0, 6] : [0] },
      dataLabels: { enabled: false }, markers: { size: 0, hover: { size: 5 } },
      annotations: { yaxis: [{ y: isAbsMode ? cap : 0, borderColor: c2.text, strokeDashArray: 2, label:{text:'Break-even',style:{color:c2.text,fontSize:'10px',background:'transparent'}} }] },
      tooltip: { ...baseOpts().tooltip, custom: ({ seriesIndex, dataPointIndex }) => {
        const isToday = seriesIndex === 1;
        const val = isToday ? todayData[dataPointIndex] : retData[dataPointIndex];
        if (val == null) return '';
        const label = isToday ? todayTooltipLabel : (tradeLabels[dataPointIndex] || '');
        const col = isToday ? amberColor : (val >= 0 ? 'var(--green)' : 'var(--red)');
        let cumLine;
        if (isAbsMode) {
          const retPct = cap > 0 ? (val - cap) / cap * 100 : 0;
          cumLine = `₹${Math.round(val).toLocaleString('en-IN')} <span style="opacity:.7">(${retPct>=0?'+':''}${retPct.toFixed(2)}%)</span>`;
        } else {
          const absVal = cap > 0 ? cap + val/100*cap : 0;
          cumLine = `${val>=0?'+':''}${val.toFixed(2)}% <span style="opacity:.7">(₹${Math.round(absVal).toLocaleString('en-IN')})</span>`;
        }
        const prefix = isToday ? 'Combined today: ' : 'Capital: ';
        return `<div style="padding:8px 12px;font-size:12px;font-weight:600;color:${col};background:var(--surface);border:1px solid var(--border);border-radius:8px">${label}<br><span style="font-size:11px;color:var(--text-muted)">${prefix}${cumLine}</span></div>`;
      }},
      legend: { show: hasTodaySeries, labels:{colors:c2.text}, markers:{fillColors:[allNegative ? c2.red : c2.green, amberColor]} },
    });
    window._eqChartInst.render();

    // Drawdown panel
    if (ddOn && ddEl && ddData2.length) {
      const maxDD2 = Math.min(...ddData2);
      const ddDecimals2 = Math.abs(maxDD2) < 1 ? 2 : 1;
      const ddFmt2 = v => v === 0 ? '0%' : v.toFixed(ddDecimals2) + '%';
      ddEl.style.height = '100px';
      ddEl.style.marginTop = '4px';
      window._ddChartInst = new ApexCharts(ddEl, {
        chart: { ...baseOpts(100).chart, type: 'area', sparkline:{enabled:false} },
        theme: baseOpts().theme,
        series: [{ name: 'Drawdown', data: ddData2 }],
        grid: { show: false },
        xaxis: { ...baseOpts().xaxis, categories: sparseLabels, labels: { ...baseOpts().xaxis.labels, rotate: 0, hideOverlappingLabels: true } },
        yaxis: { tickAmount: 3, max: 0, min: Math.min(maxDD2 * 1.3, maxDD2 - 0.05), labels: { style:{colors:c2.text,fontSize:'10px'}, formatter: ddFmt2 } },
        colors: [c2.red], fill: { type:'gradient', gradient:{shadeIntensity:1,opacityFrom:0.4,opacityTo:0.02} },
        stroke: { curve:'smooth', width:2 }, dataLabels:{enabled:false}, markers:{size:0},
        tooltip: { ...baseOpts().tooltip, y:{ formatter: v => v.toFixed(ddDecimals2)+'% drawdown' } },
        annotations: { yaxis: [{ y: maxDD2, borderColor:'rgba(239,68,68,0.5)', strokeDashArray:4, label:{text:'Max '+maxDD2.toFixed(ddDecimals2)+'%', style:{color:c2.red,fontSize:'9px',background:'transparent',padding:{top:0,bottom:0,left:4,right:4}}} }] },
      });
      window._ddChartInst.render();
    } else if (ddEl) {
      ddEl.style.height = '0';
      ddEl.style.marginTop = '0';
    }
  }

  // expose locally-scoped renderEqChart on window so pills/toggle can call it
  window._renderEqChart = renderEqChart;

  // P&L Distribution — single series histogram, green buckets = profit, red = loss
  const distWins = sorted.filter(t => t.finalPlPct > 0);
  const distLosses = sorted.filter(t => t.finalPlPct < 0);
  const bucketSize = 2;
  const distBuckets = {};
  sorted.forEach(t => {
    const b = Math.floor(t.finalPlPct / bucketSize) * bucketSize;
    distBuckets[b] = (distBuckets[b] || 0) + 1;
  });
  const distKeys = Object.keys(distBuckets).map(Number).sort((a,b) => a - b);
  const distData = distKeys.map(k => distBuckets[k]);
  const distColors = distKeys.map(k => k >= 0 ? c.green : c.red);
  const avgWin = distWins.length > 0 ? distWins.reduce((s,t) => s+t.finalPlPct,0)/distWins.length : null;
  const avgLoss = distLosses.length > 0 ? distLosses.reduce((s,t) => s+t.finalPlPct,0)/distLosses.length : null;
  const distAnnotations = [];
  if (avgLoss !== null) {
    const lossIdx = distKeys.findIndex(k => k <= avgLoss && avgLoss < k + bucketSize);
    if (lossIdx >= 0) distAnnotations.push({ x: distKeys[lossIdx] < 0 ? distKeys[lossIdx]+'%' : '+'+distKeys[lossIdx]+'%', label: { text: 'Avg loss', style:{color:c.red,fontSize:'10px',background:'transparent'}, orientation:'horizontal', position:'top' }, borderColor: c.red, strokeDashArray: 3 });
  }
  if (avgWin !== null) {
    const winIdx = distKeys.findIndex(k => k <= avgWin && avgWin < k + bucketSize);
    if (winIdx >= 0) distAnnotations.push({ x: distKeys[winIdx] >= 0 ? '+'+distKeys[winIdx]+'%' : distKeys[winIdx]+'%', label: { text: 'Avg win', style:{color:c.green,fontSize:'10px',background:'transparent'}, orientation:'horizontal', position:'top' }, borderColor: c.green, strokeDashArray: 3 });
  }
  const distChart = new ApexCharts(document.getElementById('chart-distribution'), {
    ...baseOpts(220), chart: { ...baseOpts(220).chart, type: 'bar' },
    series: [{ name: 'Trades', data: distData }],
    xaxis: { ...baseOpts().xaxis, categories: distKeys.map(k => (k>=0?'+':'')+k+'%'), title: { text: 'Final P&L% bucket (2% wide)', style:{color:c.text,fontSize:'10px'} } },
    yaxis: { labels: { style:{colors:c.text,fontSize:'11px'} }, title: { text: '# trades', style:{color:c.text,fontSize:'10px'} } },
    colors: distColors,
    plotOptions: { bar: { columnWidth: '85%', distributed: true, borderRadius: 2 } },
    legend: { show: false },
    dataLabels: { enabled: distData.length <= 14, formatter: v => v > 0 ? v : '', style:{fontSize:'10px', colors:[c.text]} },
    annotations: { xaxis: distAnnotations },
    tooltip: { ...baseOpts().tooltip, y: { formatter: v => v + ' trade' + (v !== 1 ? 's' : '') } },
  });
  distChart.render(); perfCharts.push(distChart);

  // True R-multiple: finalPl ÷ initRiskRs (closed) + notionalPl ÷ initRiskRs (open, live)
  const tradesWithR = sorted.filter(t => t.initRiskRs > 0);
  const usesTrueR = tradesWithR.length >= sorted.length * 0.5;
  const rSubEl = document.getElementById('rmultiple-sub');
  const rBins = ['≤-3R', '-2R', '-1R', '-0.5R', '0', '+0.5R', '+1R', '+2R', '+3R', '+5R', '>5R'];
  const rCuts = [-3, -2, -1, -0.5, 0, 0.5, 1, 2, 3, 5];
  const rBin = r => { let i = rCuts.findIndex(cut => r < cut); return i === -1 ? rBins.length - 1 : Math.max(0, i); };
  const rData = new Array(rBins.length).fill(0);
  const rDataOpen = new Array(rBins.length).fill(0);
  if (usesTrueR) {
    if (rSubEl) rSubEl.textContent = `True R = P&L ÷ Planned Risk · ${tradesWithR.length} closed · ${open.filter(t=>t.initRiskRs>0).length} open (live)`;
    tradesWithR.forEach(t => rData[rBin(t.finalPl / t.initRiskRs)]++);
  } else {
    if (rSubEl) rSubEl.textContent = `P&L % distribution — map col K (initRiskRsCol) in Config for true R`;
    const _fallbackLosses = sorted.filter(t => t.finalPlPct < 0);
    const aLoss = _fallbackLosses.length > 0 ? Math.abs(_fallbackLosses.reduce((s,t)=>s+t.finalPlPct,0)/_fallbackLosses.length) : 2;
    sorted.forEach(t => rData[rBin(aLoss > 0 ? t.finalPlPct / aLoss : 0)]++);
  }
  // Open positions — live unrealised R (notionalPl ÷ initRiskRs)
  const openWithRisk = open.filter(t => t.initRiskRs > 0 && t.notionalPl !== 0);
  openWithRisk.forEach(t => rDataOpen[rBin(t.notionalPl / t.initRiskRs)]++);
  const hasOpenR = openWithRisk.length > 0;

  // Per-bin colors for closed series
  const rColors = rBins.map((_,i) => i < 4 ? c.red : i === 4 ? c.amber : c.green);

  const rmSeries = [{ name: 'Closed trades', data: rData }];
  if (hasOpenR) rmSeries.push({ name: 'Open (live R)', data: rDataOpen });

  const rmChart = new ApexCharts(document.getElementById('chart-rmultiple'), {
    ...baseOpts(240), chart: { ...baseOpts(240).chart, type: 'bar', stacked: false },
    series: rmSeries,
    xaxis: { ...baseOpts().xaxis, categories: rBins, title: { text: usesTrueR ? 'R-Multiple (P&L ÷ Planned Risk ₹)' : 'R-Multiple (proxy)', style: { color: c.text } } },
    colors: [function({ seriesIndex, dataPointIndex }) {
      if (seriesIndex === 1) return 'rgba(99,179,237,0.9)'; // open = blue
      return rColors[dataPointIndex] || c.green;            // closed = red/amber/green per bin
    }],
    plotOptions: { bar: { columnWidth: hasOpenR ? '70%' : '80%', distributed: false } },
    legend: { show: hasOpenR, position: 'top', labels: { colors: c.text }, fontSize: '11px',
      markers: { fillColors: [rColors[6], 'rgba(99,179,237,0.9)'] } },
    dataLabels: { enabled: true, style: { fontSize: '10px', colors: ['#fff'] }, formatter: v => v > 0 ? v : '' },
    annotations: { xaxis: [{ x: '0', borderColor: c.amber, borderWidth: 2, label: { text: 'BE', style: { color: c.amber, background: 'transparent', fontSize: '10px' } } }] },
  });
  rmChart.render(); perfCharts.push(rmChart);

  // (Hold Duration and Monthly Performance tables now rendered in renderPerfStats)

  // ── Monthly P&L bar ──
  const mMap = {};
  sorted.forEach(t => {
    if (!t.closeDate) return;
    const d = parseDate(t.closeDate); if (isNaN(d)) return;
    const key = d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0');
    mMap[key] = (mMap[key]||0)+t.finalPl;
  });
  // Add current month if not already present (might have no closed trades yet)
  const mNowKey = new Date().getFullYear()+'-'+String(new Date().getMonth()+1).padStart(2,'0');
  if (!mMap[mNowKey]) mMap[mNowKey] = 0;
  const totalOpenMTMChart = open.reduce((s,t)=>s+(t.notionalPl||0),0);
  const mKeys = Object.keys(mMap).sort();
  const mData = mKeys.map(k=>Math.round(mMap[k]));
  // Unrealised series: only current month gets the open MTM value, rest null
  const mUnrealData = mKeys.map(k => k === mNowKey ? Math.round(totalOpenMTMChart) : null);
  if (mKeys.length > 0) {
    const MNAMES2 = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    const mCats = mKeys.map(k => { const [y,m]=k.split('-'); return MNAMES2[parseInt(m)-1]+' '+y.slice(2); });
    const mp = new ApexCharts(document.getElementById('chart-monthly'), {
      ...baseOpts(220),
      chart: { ...baseOpts(220).chart, type: 'bar', stacked: true },
      series: [
        { name:'Realised ₹', data: mData },
        { name:'Unrealised (open) ₹', data: mUnrealData },
      ],
      xaxis: { ...baseOpts().xaxis, categories: mCats },
      yaxis: { labels: { style:{colors:c.text,fontSize:'11px'}, formatter: v=>(v>=0?'+':'')+v.toLocaleString('en-IN') } },
      colors: [
        function({ dataPointIndex }) {
          return mData[dataPointIndex] >= 0 ? c.green : c.red;
        },
        'rgba(99,179,237,0.85)',
      ],
      plotOptions: { bar: { columnWidth:'60%', distributed:false, borderRadius:3 } },
      legend: { show: true, labels:{colors:c.text}, fontSize:'11px', position:'top', horizontalAlign:'right',
        markers:{ fillColors:[c.green, 'rgba(99,179,237,0.85)'] } },
      dataLabels: { enabled:false },
      annotations: { yaxis: [{ y:0, borderColor:c.text, strokeDashArray:2 }] },
      tooltip: { y: { formatter: v => v == null ? '—' : (v>=0?'+':'')+v.toLocaleString('en-IN') } },
    });
    mp.render(); perfCharts.push(mp);
  }

  // ── Win Rate Trend (Monthly) ──
  const monthWR = {};
  closed.forEach(t => {
    if (!t.closeDate) return;
    const d = parseDate(t.closeDate); if(isNaN(d)) return;
    const key = d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0');
    if (!monthWR[key]) monthWR[key] = {wins:0,total:0};
    monthWR[key].total++;
    if (t.finalPlPct > 0) monthWR[key].wins++;
  });
  const mWRKeys = Object.keys(monthWR).sort();
  const mWRData = mWRKeys.map(k => parseFloat((monthWR[k].wins/monthWR[k].total*100).toFixed(1)));
  const MNAMES3 = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  if (mWRKeys.length > 0) {
    const wrTrendChart = new ApexCharts(document.getElementById('chart-wr-trend'), {
      ...baseOpts(220), chart: { ...baseOpts(220).chart, type: 'line' },
      series: [{ name: 'Win Rate %', data: mWRData }],
      xaxis: { ...baseOpts().xaxis, categories: mWRKeys.map(k => { const [y,m]=k.split('-'); return MNAMES3[parseInt(m)-1]+' '+y.slice(2); }), labels: { ...baseOpts().xaxis.labels, rotate: 0 } },
      yaxis: { labels: { style:{colors:c.text,fontSize:'11px'}, formatter: v => v+'%' }, min: 0, max: 100 },
      colors: [c.accent], stroke: { curve: 'smooth', width: 2 }, markers: { size: 5 },
      annotations: { yaxis: [{ y: 70, borderColor: c.amber, strokeDashArray: 3, label: { text: '70% SST target', style:{color:c.amber,fontSize:'10px',background:'transparent'} } }] },
      dataLabels: { enabled: true, formatter: v => v+'%', style:{fontSize:'10px'} },
    });
    wrTrendChart.render(); perfCharts.push(wrTrendChart);
  }

  // ── Indexed Equity Curve (by trade number) ──
  let eq2 = initialCapital || 0;
  sorted.forEach(t => { eq2 += t.finalPl; }); // pre-compute final realised equity for insight
  const indexedEl = document.getElementById('chart-indexed-equity');
  if (indexedEl && sorted.length > 0) {
    let eq2inner = initialCapital || 0;
    const realisedPoints = []; // {x, y} — one per closed trade
    sorted.forEach((t, i) => {
      eq2inner += t.finalPl;
      const ret = initialCapital > 0 ? parseFloat(((eq2inner - initialCapital) / initialCapital * 100).toFixed(2)) : 0;
      realisedPoints.push(ret);
    });

    // Combined "Now" value — shown as a point annotation, not a second series
    const totalOpenMTM2 = (open||[]).reduce((s,t) => s + (t.notionalPl||0), 0);
    const combRet2 = initialCapital > 0 ? parseFloat(((eq2inner + totalOpenMTM2 - initialCapital) / initialCapital * 100).toFixed(2)) : 0;
    const lastRet = realisedPoints[realisedPoints.length - 1] ?? 0;
    const hasCombined = totalOpenMTM2 !== 0;

    const xCats = sorted.map((_,i) => i+1);
    // Compute zero-crosspoint for red/green gradient (same logic as equity curve)
    const idxMin = realisedPoints.length ? Math.min(...realisedPoints) : 0;
    const idxMax = realisedPoints.length ? Math.max(...realisedPoints) : 1;
    const idxRange = (idxMax - idxMin) || 1;
    const idxZeroFrac = idxMax > 0 ? Math.min(100, Math.max(0, Math.round((idxMax / idxRange) * 100))) : 0;
    const idxAllPos = idxMin >= 0, idxAllNeg = idxMax <= 0;
    const realisedColor = idxAllNeg ? c.red : c.green;
    const idxColorStops = idxAllPos
      ? [[{ offset:0, color:c.green, opacity:0.45 },{ offset:100, color:c.green, opacity:0.02 }]]
      : idxAllNeg
        ? [[{ offset:0, color:c.red, opacity:0.02 },{ offset:100, color:c.red, opacity:0.45 }]]
        : [[
            { offset:0,            color:c.green, opacity:0.45 },
            { offset:idxZeroFrac,  color:c.green, opacity:0.05 },
            { offset:idxZeroFrac,  color:c.red,   opacity:0.05 },
            { offset:100,          color:c.red,   opacity:0.4  },
          ]];

    const idxChart = new ApexCharts(indexedEl, {
      ...baseOpts(260),
      chart: { ...baseOpts(260).chart, type: 'area' },
      series: [{ name: 'Realised %', data: realisedPoints }],
      xaxis: {
        ...baseOpts().xaxis,
        categories: xCats,
        title: { text: 'Trade #', style: { color: c.text, fontSize: '11px' } },
        tickAmount: Math.min(12, sorted.length),
        labels: { ...baseOpts().xaxis.labels, rotate: 0, hideOverlappingLabels: true },
      },
      yaxis: { labels: { style: { colors: c.text, fontSize:'11px' }, formatter: v => v != null ? (v>=0?'+':'')+v.toFixed(1)+'%' : '' } },
      colors: [realisedColor],
      fill: { type: 'gradient', gradient: { type: 'vertical', colorStops: idxColorStops } },
      stroke: { curve: 'smooth', width: 2.5 },
      dataLabels: { enabled: false },
      markers: { size: 0 },
      annotations: {
        yaxis: [
          { y: 0, borderColor: c.text, strokeDashArray: 3, label: { text: 'Break-even', style: { color: c.text, fontSize: '10px', background: 'transparent' }, offsetX: 8 } },
          ...(hasCombined ? [{ y: combRet2, borderColor: c.amber, strokeDashArray: 5,
            label: { text: `Combined ${combRet2>=0?'+':''}${combRet2.toFixed(1)}% (incl. open MTM)`, borderColor: 'transparent',
              style: { color: c.amber, background: 'var(--surface2)', fontSize: '11px', fontWeight: 700, padding: { left:6, right:6, top:3, bottom:3 } } } }] : []),
        ],
      },
      legend: { show: false },
      tooltip: {
        ...baseOpts().tooltip,
        x: { formatter: (_, { dataPointIndex }) => 'Trade #' + xCats[dataPointIndex] },
        y: { formatter: v => v != null ? (v>=0?'+':'')+v.toFixed(2)+'%' : '—' },
      },
    });
    idxChart.render(); perfCharts.push(idxChart);
  }

  // Win rate by ENTRY day (openDate) — per the trader insight: entry day predicts outcome
  const dowBuckets = [{w:0,t:0},{w:0,t:0},{w:0,t:0},{w:0,t:0},{w:0,t:0}]; // Mon-Fri
  sorted.forEach(t => {
    if (!t.openDate) return;
    const d = parseDate(t.openDate).getDay();
    if (d >= 1 && d <= 5) {
      dowBuckets[d-1].t++;
      if (t.finalPlPct > 0) dowBuckets[d-1].w++;
    }
  });
  const dowWR = dowBuckets.map(b => b.t > 0 ? parseFloat((b.w/b.t*100).toFixed(1)) : null);
  const dowN = dowBuckets.map(b => b.t);
  const dowChart = new ApexCharts(document.getElementById('chart-dayofweek'), {
    ...baseOpts(220), chart: { ...baseOpts(220).chart, type: 'bar' },
    series: [{ name: 'Win Rate %', data: dowWR }],
    xaxis: { ...baseOpts().xaxis, categories: dowN.map((n,i) => (['Mon','Tue','Wed','Thu','Fri'][i]) + ' (n='+n+')') },
    yaxis: { labels: { style: { colors: c.text, fontSize:'11px' }, formatter: v => v != null ? v+'%' : '' }, min: 0, max: 100 },
    colors: dowWR.map(v => v === null ? c.amber : v >= 70 ? c.green : v >= 50 ? c.amber : c.red),
    plotOptions: { bar: { columnWidth:'55%', distributed:true, borderRadius:4 } },
    legend: { show: false },
    dataLabels: { enabled: true, formatter: v => v != null ? v+'%' : 'No data', style: { fontSize:'11px' } },
    annotations: { yaxis: [{ y: 70, borderColor: c.amber, strokeDashArray: 3, label: { text: '70% SST target', style:{color:c.amber,fontSize:'10px',background:'transparent'} } }] },
    tooltip: { ...baseOpts().tooltip, y: { formatter: (v, {dataPointIndex}) => v != null ? v+'% win rate ('+dowBuckets[dataPointIndex].w+' of '+dowN[dataPointIndex]+' trades)' : 'No trades' } },
  });
  dowChart.render(); perfCharts.push(dowChart);

  // ── Per-chart insights ──────────────────────────────
  function ins(id, cls, html) {
    const el = document.getElementById(id);
    if (!el) return;
    el.className = 'chart-insight ' + cls;
    el.innerHTML = html;
  }
  const fmtPct = v => (v >= 0 ? '+' : '') + v.toFixed(1) + '%';
  const wins2 = sorted.filter(t => t.finalPlPct > 0);
  const losses2 = sorted.filter(t => t.finalPlPct < 0);
  const wr = sorted.length > 0 ? wins2.length / sorted.length * 100 : 0;
  const avgWin2 = wins2.length > 0 ? wins2.reduce((s,t)=>s+t.finalPlPct,0)/wins2.length : 0;
  const avgLoss2 = losses2.length > 0 ? Math.abs(losses2.reduce((s,t)=>s+t.finalPlPct,0)/losses2.length) : 0;
  const rMult = avgLoss2 > 0 ? avgWin2 / avgLoss2 : 0;

  // 1. Equity curve
  const maxDD = ddData.length > 0 ? Math.min(...ddData) : 0;
  const finalEq = eqData.filter(v=>v!=null).slice(-1)[0] || initialCapital;
  const realRet = initialCapital > 0 ? (finalEq - initialCapital) / initialCapital * 100 : 0;
  const todayRet = todayEq && initialCapital > 0 ? (todayEq - initialCapital) / initialCapital * 100 : null;
  if (maxDD < -20) {
    ins('insight-equity','red',`⚠ <strong>Realised drawdown ${maxDD.toFixed(1)}%</strong> — significant. In SST this is expected (losses are held open, not realised); check if closed losses are genuinely large or if wins have been small.<br>→ <strong>Action:</strong> Review win rate trend — if WR has dropped below 50%, tighten entry criteria. Ensure GTT trailing SLs are set on all profitable positions.`);
  } else if (maxDD < -10) {
    ins('insight-equity','amber',`⚡ Realised drawdown ${maxDD.toFixed(1)}% — moderate. Realised return ${fmtPct(realRet)}${todayRet !== null ? ` · Combined incl. open positions: ${fmtPct(todayRet)}` : ''}.<br>→ <strong>Action:</strong> Confirm GTT trailing SLs are active on all positions at 6%+ profit. Patience with open book — losses held per SST rules will recover with fundamentally strong stocks.`);
  } else {
    ins('insight-equity','green',`✓ Realised drawdown ${maxDD.toFixed(1)}% — controlled. Realised return ${fmtPct(realRet)}${todayRet !== null ? ` · Combined incl. open positions: ${fmtPct(todayRet)}` : ''}.<br>→ <strong>Keep doing:</strong> Stick to the SST rules — GTT entries at 21DH, hold losses patiently, trail winners via GTT. Consistency compounds.`);
  }

  // 2. P&L Distribution
  const rightTail = wins2.filter(t => t.finalPlPct > 10).length;
  const rightTailPct = wins2.length > 0 ? rightTail / wins2.length * 100 : 0;
  const lossOver5 = losses2.filter(t => t.initRiskRs > 0 ? Math.abs(t.finalPl) > t.initRiskRs * 1.5 : t.finalPlPct < -5).length;
  if (rightTailPct < 20 && wins2.length >= 5) {
    ins('insight-distribution','amber',`⚡ Only ${rightTailPct.toFixed(0)}% of winners exceed +10% — GTT trailing may be triggering too early. Avg win: ${fmtPct(avgWin2)} vs avg loss: −${avgLoss2.toFixed(1)}%.<br>→ <strong>Action:</strong> Check Hold Duration table. Ensure GTT trailing SL is set ≥6% below CMP on all profitable positions. Don't raise the GTT manually — let the trail do its job.`);
  } else if (lossOver5 > 0 && losses2.some(t => t.initRiskRs > 0)) {
    ins('insight-distribution','amber',`⚡ <strong>${lossOver5} closed loss${lossOver5>1?'es':''} are larger than expected</strong> — avg win ${fmtPct(avgWin2)} vs avg loss −${avgLoss2.toFixed(1)}%. Large losses at exit are acceptable in SST if the stock eventually recovered partially before the GTT fired.<br>→ <strong>Action:</strong> Review if these were genuine fundamental collapses (correct to exit) or volatility shakeouts (should have held longer).`);
  } else {
    ins('insight-distribution','green',`✓ P&L distribution healthy — ${rightTailPct.toFixed(0)}% of winners exceed +10%, avg win ${fmtPct(avgWin2)} vs avg loss −${avgLoss2.toFixed(1)}%.<br>→ <strong>Keep doing:</strong> GTT trailing is capturing the big moves. Hold open positions patiently — the losers that recover will add to this picture.`);
  }

  // 3. Streak — by ENTRY DATE (open+closed combined net P&L per day)
  const allForStreak = [...closed, ...open].filter(t => t.openDate);
  const dayMapStreak = {};
  allForStreak.forEach(t => {
    const d = parseDate(t.openDate); if (isNaN(d)) return;
    const key = d.getFullYear() + '-' + String(d.getMonth()+1).padStart(2,'0') + '-' + String(d.getDate()).padStart(2,'0');
    if (!dayMapStreak[key]) dayMapStreak[key] = 0;
    dayMapStreak[key] += t.closeDate ? (t.finalPl||0) : (t.notionalPl||0);
  });
  const daySeq = Object.keys(dayMapStreak).sort().map(k => dayMapStreak[k] >= 0 ? 'W' : 'L');
  let maxConsecLoss = 0, curLoss = 0, maxConsecWin = 0, curWin = 0, curConsecLoss = 0;
  daySeq.forEach(s => {
    if (s === 'L') { curLoss++; maxConsecLoss = Math.max(maxConsecLoss, curLoss); curWin = 0; }
    else { curWin++; maxConsecWin = Math.max(maxConsecWin, curWin); curLoss = 0; }
  });
  for (let i = daySeq.length - 1; i >= 0; i--) { if (daySeq[i] === 'L') curConsecLoss++; else break; }
  const greenDays = daySeq.filter(s => s === 'W').length;
  const entrySuccessRate = daySeq.length > 0 ? Math.round(greenDays / daySeq.length * 100) : 0;
  if (maxConsecLoss >= 5) {
    ins('insight-streak','amber',`⚡ <strong>${maxConsecLoss} consecutive red entry days</strong> at worst — days where net P&L of all entries was negative. Current red run: ${curConsecLoss} day${curConsecLoss!==1?'s':''}. Entry success rate: ${entrySuccessRate}% of days.<br>→ <strong>Action:</strong> If red days cluster in one month it's a regime issue (market choppy). If spread out, it's random noise. After 3+ red days in a row, pause and review setup quality before next entry.`);
  } else if (maxConsecLoss >= 3) {
    ins('insight-streak','green',`✓ Max ${maxConsecLoss} consecutive red entry days — good entry discipline. Entry success rate: ${entrySuccessRate}% (${greenDays}/${daySeq.length} entry days net positive).<br>→ <strong>Keep doing:</strong> Net positive entry days mean your picks are working on balance. Track if red-day clusters align with choppy market weeks.`);
  } else {
    ins('insight-streak','green',`✓ Max ${maxConsecLoss} consecutive red entry days — excellent entry quality. ${entrySuccessRate}% of your entry days are net positive.<br>→ <strong>Keep doing:</strong> High entry day success rate means you're picking the right days and right stocks. Maintain selectivity.`);
  }

  // 4. R-Multiple Distribution
  const rTradesForInsight = sorted.filter(t => t.initRiskRs > 0);
  const trueRValues = rTradesForInsight.map(t => t.finalPl / t.initRiskRs);
  const trueWinR = trueRValues.filter(r => r > 0);
  const trueLossR = trueRValues.filter(r => r < 0);
  const avgTrueWinR = trueWinR.length > 0 ? trueWinR.reduce((s,r)=>s+r,0)/trueWinR.length : 0;
  const avgTrueLossR = trueLossR.length > 0 ? Math.abs(trueLossR.reduce((s,r)=>s+r,0)/trueLossR.length) : 1;
  const trueRMult = avgTrueLossR > 0 ? avgTrueWinR / avgTrueLossR : rMult;
  const displayR = usesTrueR ? trueRMult : rMult;
  const lossesOver1R = trueLossR.filter(r => Math.abs(r) > 1.2).length;
  const winsOver2R = trueWinR.filter(r => r >= 2).length;
  const winsOver3R = trueWinR.filter(r => r >= 3).length;
  const openWinnersR = open.filter(t => (t.notionalPl||0) > 0 && t.initRiskRs > 0);
  const openLosersR  = open.filter(t => (t.notionalPl||0) < 0 && t.initRiskRs > 0);
  const openFlatR    = open.filter(t => (t.notionalPl||0) === 0 && t.initRiskRs > 0);
  const avgOpenWinR  = openWinnersR.length > 0 ? openWinnersR.reduce((s,t)=>s+(t.notionalPl/t.initRiskRs),0)/openWinnersR.length : 0;
  const avgOpenLossR = openLosersR.length > 0 ? Math.abs(openLosersR.reduce((s,t)=>s+(t.notionalPl/t.initRiskRs),0)/openLosersR.length) : 0;
  const openOver2R   = openWinnersR.filter(t => t.notionalPl/t.initRiskRs >= 2).length;
  const openOver3R   = openWinnersR.filter(t => t.notionalPl/t.initRiskRs >= 3).length;
  const bestOpenR    = openWithRisk.length > 0 ? Math.max(...openWithRisk.map(t => t.notionalPl/t.initRiskRs)) : 0;
  const openNote = openWithRisk.length > 0 ? (() => {
    const trend = avgOpenWinR >= 2 ? 'running well into multi-R territory' : avgOpenWinR >= 1 ? 'in positive R but not yet extended' : 'still early stage';
    const lossWarning = openLosersR.length > 0 ? ` 📌 ${openLosersR.length} open position${openLosersR.length>1?'s are':' is'} currently below entry (−${avgOpenLossR.toFixed(2)}R) — hold per SST; check if above 200+50 EMA for potential add-on.` : '';
    const bigRunners = openOver3R > 0 ? ` ${openOver3R} position${openOver3R>1?'s are':' is'} running at 3R+ (best: +${bestOpenR.toFixed(1)}R) — let the trail do its job, don't exit early.` : openOver2R > 0 ? ` ${openOver2R} position${openOver2R>1?'s':''} at 2R+ (best: +${bestOpenR.toFixed(1)}R).` : '';
    return `<br><br><strong>📊 Live open book (blue bars):</strong> ${openWinnersR.length} winner${openWinnersR.length!==1?'s':''} averaging +${avgOpenWinR.toFixed(2)}R · ${openFlatR.length} near entry · ${openLosersR.length} below entry. Open winners are <em>${trend}</em>.${bigRunners}${lossWarning}<br>→ <strong>Open action:</strong> ${openOver3R > 0 ? `Your ${openOver3R} biggest runner${openOver3R>1?'s are':' is'} carrying the book. Trail via 7-day low — do not take profits early.` : openLosersR.length > openWinnersR.length ? 'More open positions are below entry than above — check if setups are still valid or if market regime has changed.' : 'Open book is healthy. Stay patient, let positions trail to their stops.'}`;
  })() : '';
  const lossNote = lossesOver1R > 0 ? ` ${lossesOver1R} loss${lossesOver1R>1?'es':''} exceeded −1.2R — larger exits at closure (acceptable in SST if stock held through recovery).` : ' Closed losses contained (all within ~1R at exit).';
  if (displayR < 1) {
    ins('insight-rmultiple','red',`⚠ <strong>Win:Loss ratio ${displayR.toFixed(2)} — below 1×</strong>. Avg win: +${avgTrueWinR.toFixed(2)}R, avg loss: −${avgTrueLossR.toFixed(2)}R.${lossNote}<br>→ <strong>Action:</strong> (1) Focus on entry quality — only enter setups with ≥70% WR history. (2) Ensure GTT trailing SLs are active on all profitable positions so winners compound. ${winsOver2R} trade${winsOver2R!==1?'s':''} reached 2R+ — study those setups.${openNote}`);
  } else if (displayR < 1.5) {
    ins('insight-rmultiple','amber',`⚡ <strong>R-Multiple ${displayR.toFixed(2)}</strong> — positive edge, room to grow. ${winsOver2R} trade${winsOver2R!==1?'s':''} reached 2R+, ${winsOver3R} reached 3R+.${lossNote}<br>→ <strong>Action:</strong> Study your 2R+ trades — setup type, hold time, market phase. Replicate. Target is avg win ≥ 1.5R.${openNote}`);
  } else {
    ins('insight-rmultiple','green',`✓ <strong>Win:Loss ratio ${displayR.toFixed(2)} — strong edge</strong>. Avg win +${avgTrueWinR.toFixed(2)}R vs avg loss −${avgTrueLossR.toFixed(2)}R. ${winsOver3R} trade${winsOver3R!==1?'s':''} hit 3R+.${lossNote}<br>→ <strong>Keep doing:</strong> SST system firing well. At next closed-trade milestone, move to higher position size tier. Stay patient with open book.${openNote}`);
  }

  // 5. Win Rate by Entry Day
  const bestDay = ['Mon','Tue','Wed','Thu','Fri'][dowWR.indexOf(Math.max(...dowWR.filter(v=>v!=null)))];
  const worstDay = ['Mon','Tue','Wed','Thu','Fri'][dowWR.indexOf(Math.min(...dowWR.filter(v=>v!=null)))];
  const bestDayWR = Math.max(...dowWR.filter(v=>v!=null));
  const worstDayWR = Math.min(...dowWR.filter(v=>v!=null));
  const daySpread = bestDayWR - worstDayWR;
  const lowSampleDays = dowBuckets.filter(b => b.t > 0 && b.t < 5).map((b,i) => ['Mon','Tue','Wed','Thu','Fri'][dowBuckets.indexOf(b)]).filter(Boolean);
  const sampleWarning = lowSampleDays.length > 0 ? `<br><span style="opacity:0.7;font-size:11px">⚠ Low sample size on ${lowSampleDays.join(', ')} (< 5 trades) — results not statistically reliable for those days.</span>` : '';
  if (daySpread > 25 && sorted.length >= 20) {
    ins('insight-dayofweek','amber',`⚡ <strong>${bestDay} is your best entry day (${bestDayWR.toFixed(0)}% WR)</strong> vs ${worstDay} worst (${worstDayWR.toFixed(0)}% WR) — ${daySpread.toFixed(0)}pt spread.${sampleWarning}<br>→ <strong>Action:</strong> Be more selective about entries on ${worstDay}. If a setup appears on ${worstDay}, wait for ${bestDay}–${['Mon','Tue','Wed','Thu','Fri'][(dowWR.indexOf(Math.max(...dowWR.filter(v=>v!=null)))+1)%5]} if momentum allows.`);
  } else {
    ins('insight-dayofweek','green',`✓ Entry day win rate spread of ${daySpread.toFixed(0)}pts — no strong day-of-week bias. Best: ${bestDay} (${bestDayWR.toFixed(0)}%). Entries are well-distributed.${sampleWarning}<br>→ <strong>Keep doing:</strong> Continue entering on confirmed setups regardless of day. Quality of setup matters more than day of week.`);
  }

  // 6. Monthly P&L (use combined for current month when judging)
  const mCombined = { ...mMap };
  if (totalOpenMTMChart !== 0) mCombined[mNowKey] = (mCombined[mNowKey] || 0) + totalOpenMTMChart;
  const mValues = Object.values(mCombined);
  const profitMonths = mValues.filter(v => v > 0).length;
  const lossMonths = mValues.filter(v => v < 0).length;
  const bestMonth = Math.max(...mValues);
  const worstMonth = Math.min(...mValues);
  const nowCombined = mCombined[mNowKey] || 0;
  const nowRealised = mMap[mNowKey] || 0;
  const nowUnreal = totalOpenMTMChart;
  const currentMonthNote = nowUnreal !== 0
    ? ` <span style="opacity:0.7;font-size:11px">(Current month: realised ${nowRealised >= 0 ? '+' : ''}₹${Math.round(nowRealised).toLocaleString('en-IN')} + unrealised ${nowUnreal >= 0 ? '+' : ''}₹${Math.round(nowUnreal).toLocaleString('en-IN')} = combined ${nowCombined >= 0 ? '+' : ''}₹${Math.round(nowCombined).toLocaleString('en-IN')} — blue bar shows live open MTM)</span>`
    : '';
  if (lossMonths > profitMonths) {
    ins('insight-monthly','red',`⚠ <strong>More losing months (${lossMonths}) than winning months (${profitMonths})</strong>. Best month: +₹${Math.round(bestMonth).toLocaleString('en-IN')}, worst: −₹${Math.round(Math.abs(worstMonth)).toLocaleString('en-IN')}.${currentMonthNote}<br>→ <strong>Action:</strong> Check what's different in losing months — more trades? Different setup types? Lower quality entries? Quality over quantity.`);
  } else if (lossMonths > 0) {
    ins('insight-monthly','amber',`⚡ ${profitMonths} winning months, ${lossMonths} losing. Losing months are normal — the key is their size. Worst: −₹${Math.round(Math.abs(worstMonth)).toLocaleString('en-IN')} vs best: +₹${Math.round(bestMonth).toLocaleString('en-IN')}.${currentMonthNote}<br>→ <strong>Action:</strong> If worst month loss > 2× avg monthly gain, that's a risk management gap to address.`);
  } else {
    ins('insight-monthly','green',`✓ ${profitMonths} profitable months with 0 losing months. Best: +₹${Math.round(bestMonth).toLocaleString('en-IN')}. Exceptional consistency.${currentMonthNote}<br>→ <strong>Keep doing:</strong> This level of month-over-month consistency is rare. Consider whether you can scale size now.`);
  }

  // 7. Win Rate Trend
  // Exclude current (incomplete) month from trend comparison — it has no closed winners yet
  const completedWRKeys = mWRKeys.filter(k => k !== mNowKey);
  const completedWRData = completedWRKeys.map(k => parseFloat((monthWR[k].wins/monthWR[k].total*100).toFixed(1)));
  const recent3WR = completedWRData.slice(-3);
  const early3WR = completedWRData.slice(0, 3);
  const recentAvg = recent3WR.length > 0 ? recent3WR.reduce((s,v)=>s+v,0)/recent3WR.length : 0;
  const earlyAvg = early3WR.length > 0 ? early3WR.reduce((s,v)=>s+v,0)/early3WR.length : 0;
  const trend = recentAvg - earlyAvg;
  const openWinnersNow = open.filter(t=>(t.notionalPl||0)>0).length;
  const wrBiasNote = `<br><span style="opacity:0.7;font-size:11px">⚠ Closed-trade bias: momentum strategy closes losses fast and holds winners open — monthly win rate understates true performance. ${openWinnersNow > 0 ? `${openWinnersNow} open position${openWinnersNow!==1?'s':''} currently in profit (unrealised) are not counted here.` : ''} Current month excluded (incomplete).</span>`;
  if (trend > 10) {
    ins('insight-wr-trend','green',`✓ Win rate improving — recent completed months avg ${recentAvg.toFixed(0)}% vs earlier ${earlyAvg.toFixed(0)}%. You are getting better at setup selection.${wrBiasNote}<br>→ <strong>Action:</strong> Document what you're doing differently now. Write it down — this is your evolving playbook.`);
  } else if (trend < -10) {
    ins('insight-wr-trend','red',`⚠ <strong>Win rate declining</strong> — recent completed months avg ${recentAvg.toFixed(0)}% vs earlier ${earlyAvg.toFixed(0)}%. Setup quality may be slipping or market character changed.${wrBiasNote}<br>→ <strong>Action:</strong> Stop entering marginal setups. Only trade A+ — tight base, clear level, volume confirmation. Reduce trade frequency until WR stabilises above 30%.`);
  } else {
    ins('insight-wr-trend','amber',`⚡ Win rate trend flat — recent completed months avg ${recentAvg.toFixed(0)}% vs earlier ${earlyAvg.toFixed(0)}%. Consistency is good but look for an improvement trajectory.${wrBiasNote}<br>→ <strong>Action:</strong> Run a post-trade review on your last 10 losses. Is there a repeating pattern? Eliminate the worst setup type first.`);
  }

  // 8. Indexed equity (slope analysis)
  if (sorted.length >= 10) {
    const first10 = sorted.slice(0, 10);
    const last10 = sorted.slice(-10);
    const f10pl = first10.reduce((s,t)=>s+t.finalPl,0);
    const l10pl = last10.reduce((s,t)=>s+t.finalPl,0);
    const totalOpenMTM2 = (open||[]).reduce((s,t)=>s+(t.notionalPl||0),0);
    const openCount = (open||[]).length;
    const openWinnersCount = (open||[]).filter(t=>(t.notionalPl||0)>0).length;
    const realisedRetPct = initialCapital > 0 ? ((eq2 - initialCapital) / initialCapital * 100) : 0;
    const combinedRetPct = initialCapital > 0 ? ((eq2 + totalOpenMTM2 - initialCapital) / initialCapital * 100) : 0;
    const openNote = openCount > 0
      ? ` <span style="opacity:0.7;font-size:11px">Amber dot = combined incl. ${openCount} open position${openCount!==1?'s':''} (${openWinnersCount} in profit): ${combinedRetPct>=0?'+':''}${combinedRetPct.toFixed(1)}% vs realised-only ${realisedRetPct>=0?'+':''}${realisedRetPct.toFixed(1)}%.</span>`
      : '';
    const biasNote = `<br><span style="opacity:0.7;font-size:11px">⚠ Last 10 closed trades skew toward losses in a momentum system — winners stay open and aren't captured here yet.</span>`;
    if (l10pl > f10pl) {
      ins('insight-indexed-equity','green',`✓ Last 10 closed trades: ${l10pl>=0?'+':''}₹${Math.round(l10pl).toLocaleString('en-IN')} vs first 10: ${f10pl>=0?'+':''}₹${Math.round(f10pl).toLocaleString('en-IN')}. Realised edge improving.${openNote}${biasNote}<br>→ <strong>Action:</strong> Upward slope confirms learning. Consider scaling position size by one tier.`);
    } else if (realisedRetPct < 0 && combinedRetPct > 0) {
      ins('insight-indexed-equity','amber',`⚡ Realised curve is below break-even (${realisedRetPct.toFixed(1)}%) but combined with open MTM you are at ${combinedRetPct>=0?'+':''}${combinedRetPct.toFixed(1)}%. The system is working — winners are running open.${openNote}${biasNote}<br>→ <strong>Action:</strong> Hold your open winners. The real performance picture is the amber dot, not the green/red line alone.`);
    } else {
      ins('insight-indexed-equity','amber',`⚡ Last 10 closed trades: ${l10pl>=0?'+':''}₹${Math.round(l10pl).toLocaleString('en-IN')} vs first 10: ${f10pl>=0?'+':''}₹${Math.round(f10pl).toLocaleString('en-IN')}. Recent closed results weaker — but winners may still be running open.${openNote}${biasNote}<br>→ <strong>Action:</strong> Review last 10 closed trades for setup quality. Only trade A+ — tight base, clear level, volume confirmation.`);
    }
  }

  // ── Edge Over Time (R-Expectancy by 25-trade cohort) ──
  try {
    const edgeEl = document.getElementById('chart-edge-over-time');
    const edgeInsEl = document.getElementById('insight-edge-over-time');
    if (edgeEl && sorted.length >= 10) {
      const COHORT = 25;
      const cohorts = [];
      for (let i = 0; i < sorted.length; i += COHORT) {
        const batch = sorted.slice(i, i + COHORT);
        const bWins = batch.filter(t => t.finalPlPct > 0);
        const bLoss = batch.filter(t => t.finalPlPct < 0);
        const rWins = batch.filter(t => (t.initRiskRs||0) > 0 && t.finalPlPct > 0);
        const rLoss = batch.filter(t => (t.initRiskRs||0) > 0 && t.finalPlPct < 0);
        const avgWinR = rWins.length > 0 ? rWins.reduce((s,t) => s + t.finalPl/t.initRiskRs, 0)/rWins.length : (bWins.length > 0 ? bWins.reduce((s,t) => s+t.finalPlPct,0)/bWins.length/100 * 10 : 0);
        const avgLossR = rLoss.length > 0 ? Math.abs(rLoss.reduce((s,t) => s + t.finalPl/t.initRiskRs, 0)/rLoss.length) : (bLoss.length > 0 ? Math.abs(bLoss.reduce((s,t) => s+t.finalPlPct,0)/bLoss.length/100 * 10) : 1);
        const wr = batch.length > 0 ? bWins.length/batch.length : 0;
        const rExp = avgLossR > 0 ? (wr * avgWinR) - ((1-wr) * avgLossR) : 0;
        cohorts.push({ label: `T${i+1}–${Math.min(i+COHORT, sorted.length)}`, rExp: parseFloat(rExp.toFixed(2)), n: batch.length });
      }
      const edgeChart = new ApexCharts(edgeEl, {
        ...baseOpts(220),
        chart: { ...baseOpts(220).chart, type: 'bar' },
        series: [{ name: 'R-Expectancy', data: cohorts.map(c => c.rExp) }],
        xaxis: { ...baseOpts().xaxis, categories: cohorts.map(c => c.label) },
        yaxis: { labels: { style:{colors:c.text,fontSize:'11px'}, formatter: v => v.toFixed(2)+'R' } },
        colors: cohorts.map(ch => ch.rExp > 0 ? c.green : c.red),
        plotOptions: { bar: { columnWidth: '60%', distributed: true, borderRadius: 4 } },
        legend: { show: false },
        dataLabels: { enabled: true, formatter: v => v.toFixed(2)+'R', style:{fontSize:'10px'} },
        annotations: { yaxis: [{ y: 0, borderColor: c.grid, strokeDashArray: 0, label: { text: 'Break-even', style:{color:c.text,fontSize:'10px'} } }] },
      });
      edgeChart.render(); perfCharts.push(edgeChart);
      if (edgeInsEl) {
        const last = cohorts[cohorts.length-1], first = cohorts[0];
        const trend = cohorts.length >= 2 ? (last.rExp - first.rExp) : 0;
        const posCount = cohorts.filter(c => c.rExp > 0).length;
        if (posCount === cohorts.length) edgeInsEl.innerHTML = `<span class="chart-insight green">✓ All cohorts positive R-Expectancy — edge is consistent and real. Trend: ${trend >= 0 ? 'improving ▲' : 'stable ~'}</span>`;
        else if (last.rExp > 0) edgeInsEl.innerHTML = `<span class="chart-insight amber">⚡ Most recent cohort is positive (${last.rExp.toFixed(2)}R). Earlier cohorts mixed. Edge present but not fully consistent yet.</span>`;
        else edgeInsEl.innerHTML = `<span class="chart-insight red">⚠ Most recent cohort negative (${last.rExp.toFixed(2)}R). Review setup quality — are you entering marginal setups?</span>`;
      }
    }
  } catch(e) { console.warn('chart-edge-over-time failed', e); }

  // ── Rolling 3-Month Win Rate ──
  try {
    const rollingEl = document.getElementById('chart-rolling-wr');
    const rollingInsEl = document.getElementById('insight-rolling-wr');
    if (rollingEl && sorted.length >= 10) {
      // Closed trades only — by close date, matching System Edge WR
      const closedByDate = (closed||[]).filter(t => t.closeDate)
        .sort((a,b) => parseDate(a.closeDate) - parseDate(b.closeDate));
      // Build rolling 3-month windows by close date
      const monthKeys = [];
      const monthWRs = [];
      const monthSizes = [];
      const now = new Date();
      for (let m = 11; m >= 0; m--) {
        const endDate = new Date(now.getFullYear(), now.getMonth() - m + 1, 0);
        const startDate = new Date(now.getFullYear(), now.getMonth() - m - 2, 1);
        const window3m = closedByDate.filter(t => {
          const d = parseDate(t.closeDate);
          return d >= startDate && d <= endDate;
        });
        if (window3m.length < 3) continue;
        const wins = window3m.filter(t => (t.finalPl||0) > 0).length;
        const wr = wins / window3m.length * 100;
        const label = endDate.toLocaleString('default', { month: 'short', year: '2-digit' });
        monthKeys.push(label);
        monthWRs.push(parseFloat(wr.toFixed(1)));
        monthSizes.push(window3m.length);
      }
      if (monthKeys.length >= 2) {
        const rollingChart = new ApexCharts(rollingEl, {
          ...baseOpts(220),
          chart: { ...baseOpts(220).chart, type: 'line' },
          series: [{ name: 'Rolling 3M WR', data: monthWRs }],
          xaxis: { ...baseOpts().xaxis, categories: monthKeys },
          yaxis: { min: 0, max: 100, labels: { style:{colors:c.text,fontSize:'11px'}, formatter: v => v+'%' } },
          stroke: { curve: 'smooth', width: 2 },
          markers: { size: 4 },
          colors: [c.accent],
          dataLabels: { enabled: false },
          annotations: {
            yaxis: [
              { y: 50, borderColor: c.amber, strokeDashArray: 3, label: { text: '50% floor', style:{color:c.amber,fontSize:'10px'} } },
              { y: 70, borderColor: c.green, strokeDashArray: 3, label: { text: '70% SST target', style:{color:c.green,fontSize:'10px'} } },
            ]
          },
        });
        rollingChart.render(); perfCharts.push(rollingChart);
        if (rollingInsEl) {
          const last3 = monthWRs.slice(-3);
          const last3Avg = last3.reduce((s,v)=>s+v,0)/last3.length;
          const prev3 = monthWRs.slice(-6,-3);
          const prev3Avg = prev3.length > 0 ? prev3.reduce((s,v)=>s+v,0)/prev3.length : last3Avg;
          const trend = last3Avg - prev3Avg;
          if (last3Avg >= 70) rollingInsEl.innerHTML = `<span class="chart-insight green">✓ Rolling WR on target — last 3 windows avg ${last3Avg.toFixed(0)}%. SST system firing well.</span>`;
          else if (trend > 5) rollingInsEl.innerHTML = `<span class="chart-insight green">✓ Rolling WR improving — last 3 windows avg ${last3Avg.toFixed(0)}% vs prior ${prev3Avg.toFixed(0)}%. Moving toward 70% target.</span>`;
          else if (last3Avg < 50) rollingInsEl.innerHTML = `<span class="chart-insight red">🚨 Rolling WR below 50% (avg ${last3Avg.toFixed(0)}%). SST target is ≥70% — review entry signals and market conditions.</span>`;
          else if (trend < -8) rollingInsEl.innerHTML = `<span class="chart-insight amber">⚠ Rolling WR declining — last 3 windows avg ${last3Avg.toFixed(0)}% vs prior ${prev3Avg.toFixed(0)}%. Review setup selection.</span>`;
          else rollingInsEl.innerHTML = `<span class="chart-insight amber">⚡ Rolling WR at ${last3Avg.toFixed(0)}% — below 70% SST target. Tighten entry criteria.</span>`;
        }
      }
    }
  } catch(e) { console.warn('chart-rolling-wr failed', e); }

  // ── Capital Deployment + Alpha charts ──
  renderCapitalDeployChart(closed, open, initialCapital);
  renderAlphaNifty(closed, initialCapital);
}

// ── EQUITY CURVE GLOBALS (pill + DD toggle, safe before init) ──
function filterEqMonth(btn, month) {
  document.querySelectorAll('.eq-pill').forEach(p => p.classList.remove('active'));
  if (btn) btn.classList.add('active');
  window._eqMonth = month || 'all';
  if (window._renderEqChart) window._renderEqChart();
}
function toggleEqMode() {
  window._eqMode = (window._eqMode === '₹') ? '%' : '₹';
  const btn = document.getElementById('eq-mode-toggle');
  if (btn) {
    const isAbsolute = window._eqMode === '₹';
    btn.textContent = isAbsolute ? '₹ Absolute' : '% Return';
    btn.style.background = isAbsolute ? 'rgba(99,102,241,0.15)' : '';
    btn.style.borderColor = isAbsolute ? 'var(--accent)' : '';
    btn.style.color = isAbsolute ? 'var(--accent)' : '';
  }
  if (window._renderEqChart) window._renderEqChart();
}
function toggleEqDD() {
  window._eqDDOn = !window._eqDDOn;
  const btn = document.getElementById('eq-dd-toggle');
  if (btn) {
    btn.textContent = window._eqDDOn ? '▶ DD ON' : '▶ DD OFF';
    btn.style.background = window._eqDDOn ? 'var(--red-soft)' : 'var(--surface2)';
    btn.style.borderColor = window._eqDDOn ? 'var(--red)' : 'var(--border)';
    btn.style.color = window._eqDDOn ? 'var(--red)' : 'var(--text-muted)';
  }
  if (window._renderEqChart) window._renderEqChart();
}

// ── ANALYSIS CHARTS ───────────────────────────────────
let analysisCharts = [];
function initAnalysisCharts(open, closed) {
  if (!closed) closed = []; if (!open) open = [];
  const c = chartColors();
  const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
  const _cfg = loadConfig();
  const LOCK_IN_TRIGGER = _cfg.lockInPct || 6; const BE_TRIGGER = _cfg.targetPct || 7;
  const PARTIAL_TRIGGER = _cfg.targetPct || 7; // take 50% partial at this % profit

  // ── Hold Duration Breakdown ──
  const fmtRsA = v => (v < 0 ? '-' : '+') + '₹' + Math.abs(Math.round(v)).toLocaleString('en-IN');
  const HOLD_BUCKETS = [
    { label: '< 7 days',    min: 0,   max: 7   },
    { label: '7 – 30 days', min: 7,   max: 30  },
    { label: '30 – 60 days',min: 30,  max: 60  },
    { label: '60 – 90 days',min: 60,  max: 90  },
    { label: '> 90 days',   min: 90,  max: Infinity },
  ];
  const hdBuckets = HOLD_BUCKETS.map(b => {
    const trades = closed.filter(t => {
      const age = parseInt(t.age || 0);
      return age >= b.min && age < b.max;
    });
    const wins   = trades.filter(t => (t.finalPlPct || 0) > 0);
    const losses = trades.filter(t => (t.finalPlPct || 0) < 0);
    const wr     = trades.length ? wins.length / trades.length * 100 : 0;
    const avg    = trades.length ? trades.reduce((s,t) => s + (t.finalPlPct||0), 0) / trades.length : 0;
    const aw     = wins.length   ? wins.reduce((s,t) => s + (t.finalPlPct||0), 0) / wins.length : 0;
    const al     = losses.length ? losses.reduce((s,t) => s + (t.finalPlPct||0), 0) / losses.length : 0;
    const totalPl = trades.reduce((s,t) => s + (t.finalPl||0), 0);
    return { ...b, trades, wr, avg, aw, al, totalPl, n: trades.length };
  });

  const hdTbody = document.getElementById('hold-duration-tbody');
  if (hdTbody) {
    if (closed.length === 0) {
      hdTbody.innerHTML = '<tr><td colspan="7" style="padding:20px;text-align:center;color:var(--text-muted)">No closed trades yet</td></tr>';
    } else {
      hdTbody.innerHTML = hdBuckets.map(b => {
        if (b.n === 0) return `<tr style="border-bottom:1px solid var(--border)">
          <td style="padding:8px 10px;color:var(--text-muted)">${b.label}</td>
          <td colspan="6" style="padding:8px 10px;color:var(--text-muted);font-size:12px">No trades</td></tr>`;
        const wrColor  = b.wr >= 70 ? 'var(--green)' : b.wr >= 50 ? 'var(--amber)' : 'var(--red)';
        const avgColor = b.avg >= 0 ? 'var(--green)' : 'var(--red)';
        const plColor  = b.totalPl >= 0 ? 'var(--green)' : 'var(--red)';
        return `<tr style="border-bottom:1px solid var(--border)">
          <td style="padding:8px 10px;font-weight:600">${b.label}</td>
          <td style="padding:8px 10px;text-align:right;color:var(--text-muted)">${b.n}</td>
          <td style="padding:8px 10px;text-align:right;font-weight:700;color:${wrColor}">${b.wr.toFixed(0)}%</td>
          <td style="padding:8px 10px;text-align:right;color:${avgColor}">${(b.avg>=0?'+':'')+b.avg.toFixed(1)}%</td>
          <td style="padding:8px 10px;text-align:right;color:var(--green)">${b.aw > 0 ? '+'+b.aw.toFixed(1)+'%' : '—'}</td>
          <td style="padding:8px 10px;text-align:right;color:var(--red)">${b.al < 0 ? b.al.toFixed(1)+'%' : '—'}</td>
          <td style="padding:8px 10px;text-align:right;font-weight:600;color:${plColor}">${fmtRsA(b.totalPl)}</td>
        </tr>`;
      }).join('');
    }
  }

  // Insight: which bucket performs best
  const hdInsEl = document.getElementById('hold-duration-insight');
  if (hdInsEl) {
    const withTrades = hdBuckets.filter(b => b.n >= 3);
    if (withTrades.length < 2) {
      hdInsEl.textContent = 'Need more closed trades across buckets to see hold-duration patterns.';
    } else {
      const bestAvg = withTrades.reduce((a,b) => b.avg > a.avg ? b : a);
      const bestWr  = withTrades.reduce((a,b) => b.wr  > a.wr  ? b : a);
      const longerBetter = hdBuckets.filter(b=>b.n>=3 && b.min>=30).length > 0 &&
        hdBuckets.filter(b=>b.n>=3 && b.min>=30).reduce((s,b)=>s+b.avg,0) /
        Math.max(1,hdBuckets.filter(b=>b.n>=3 && b.min>=30).length) >
        hdBuckets.filter(b=>b.n>=3 && b.min<30).reduce((s,b)=>s+b.avg,0) /
        Math.max(1,hdBuckets.filter(b=>b.n>=3 && b.min<30).length);
      hdInsEl.innerHTML = longerBetter
        ? `✅ <strong>Longer holds pay off</strong> — "${bestAvg.label}" has best avg P&L of ${(bestAvg.avg>=0?'+':'')+bestAvg.avg.toFixed(1)}% (n=${bestAvg.n}). The trailing stop is working.`
        : `⚠ Shorter holds currently outperform — best avg P&L in "${bestAvg.label}" at ${(bestAvg.avg>=0?'+':'')+bestAvg.avg.toFixed(1)}% (n=${bestAvg.n}). Review if stops are being triggered too early.`;
    }
  }

  // ── SST Analysis Health Banner ──
  try {
    const ahSet = (id, valHtml, subTxt, status) => {
      const cell = document.getElementById(id);
      if (cell) cell.className = 'sst-health-cell ' + status;
      const ve = document.getElementById(id+'-val'); if (ve) ve.innerHTML = valHtml;
      const se = document.getElementById(id+'-sub'); if (se) se.textContent = subTxt;
    };
    const ahIcon = s => s === 'pass' ? '✓ ' : s === 'warn' ? '~ ' : '⚠ ';
    let ahPass = 0;

    // C1: Loss hold duration — SST holds losses until recovery; longer hold = system working correctly
    const closedLossesWithAge = closed.filter(t => (t.finalPlPct||0) < 0 && parseInt(t.age||0) > 0);
    const avgLossDays = closedLossesWithAge.length > 0
      ? closedLossesWithAge.reduce((s,t) => s + parseInt(t.age||0), 0) / closedLossesWithAge.length : 0;
    const closedWinsWithAge = closed.filter(t => (t.finalPlPct||0) > 0 && parseInt(t.age||0) > 0);
    const avgWinDays2 = closedWinsWithAge.length > 0
      ? closedWinsWithAge.reduce((s,t) => s + parseInt(t.age||0), 0) / closedWinsWithAge.length : 0;
    // SST: loss hold ≥ win hold = losses being patiently held per rules
    const c1ok = avgLossDays > 0 && avgWinDays2 > 0 && avgLossDays >= avgWinDays2;
    const c1part = avgLossDays > 0 && avgLossDays >= 20;
    const c1s = closedLossesWithAge.length === 0 ? 'warn' : c1ok ? 'pass' : c1part ? 'warn' : 'fail';
    if (c1ok) ahPass++;
    const c1col = c1ok ? 'green' : c1part ? 'amber' : 'red';
    ahSet('ah-c1',
      avgLossDays > 0 ? `<span style="color:var(--${c1col})">${ahIcon(c1s)}${avgLossDays.toFixed(0)}d</span>` : '<span style="color:var(--text-muted)">—</span>',
      c1ok ? 'Losses held until recovery ✓' : c1part ? 'Holding per SST rules' : 'Losses closed too fast — check if forced',
      c1s);

    // C2: Avg winner % (profit capture quality)
    const closedWins = closed.filter(t => (t.finalPlPct||0) > 0);
    const avgWinPctA = closedWins.length > 0 ? closedWins.reduce((s,t) => s + (t.finalPlPct||0), 0) / closedWins.length : 0;
    const c2ok = avgWinPctA >= 10;
    const c2part = avgWinPctA >= 5;
    const c2s = c2ok ? 'pass' : c2part ? 'warn' : (closedWins.length > 0 ? 'fail' : 'warn');
    if (c2ok) ahPass++;
    const c2col = c2ok ? 'green' : c2part ? 'amber' : 'red';
    ahSet('ah-c2',
      closedWins.length > 0 ? `<span style="color:var(--${c2col})">${ahIcon(c2s)}+${avgWinPctA.toFixed(1)}%</span>` : '<span style="color:var(--text-muted)">—</span>',
      c2ok ? 'Strong profit capture ✓' : c2part ? 'Moderate — let winners run' : 'Winners closing too small',
      c2s);

    // C3: Partial exit discipline (partials taken when eligible)
    const partialEligible = closed.filter(t => (t.finalPlPct||0) >= (_cfg.targetPct||7) || (t.partialQty||0) > 0);
    const partialTaken = partialEligible.filter(t => (t.partialQty||0) > 0);
    const partialPct = partialEligible.length > 0 ? partialTaken.length / partialEligible.length * 100 : null;
    const c3ok = partialPct !== null && partialPct >= 70;
    const c3part = partialPct !== null && partialPct >= 40;
    const c3s = partialPct === null ? 'warn' : c3ok ? 'pass' : c3part ? 'warn' : 'fail';
    if (c3ok) ahPass++;
    const c3col = c3ok ? 'green' : c3part ? 'amber' : 'red';
    ahSet('ah-c3',
      partialPct !== null ? `<span style="color:var(--${c3col})">${ahIcon(c3s)}${partialPct.toFixed(0)}%</span>` : '<span style="color:var(--text-muted)">N/A</span>',
      c3ok ? `${partialTaken.length}/${partialEligible.length} eligible ✓` : partialPct !== null ? `${partialTaken.length}/${partialEligible.length} eligible` : 'No eligible trades yet',
      c3s);

    // C4: Open runners (30d+ positions — signs of big winners brewing)
    const openRunners30 = open.filter(t => parseInt(t.age||0) >= 30);
    const openRunnersProfitable = openRunners30.filter(t => (t.plPct||0) > 0);
    const c4ok = openRunners30.length >= 2;
    const c4s = c4ok ? 'pass' : openRunners30.length >= 1 ? 'warn' : 'warn';
    if (c4ok) ahPass++;
    ahSet('ah-c4',
      `<span style="color:var(--${c4ok ? 'green' : 'amber'})">${ahIcon(c4s)}${openRunners30.length}</span>`,
      `${openRunnersProfitable.length}/${openRunners30.length} profitable runners`,
      c4s);

    // C5: Open portfolio health — % profitable
    const openProfA = open.filter(t => (t.plPct||0) > 0).length;
    const openProfPctA = open.length > 0 ? openProfA / open.length * 100 : 0;
    const c5ok = open.length > 0 && openProfPctA >= 50;
    const c5part = open.length > 0 && openProfPctA >= 30;
    const c5s = open.length === 0 ? 'warn' : c5ok ? 'pass' : c5part ? 'warn' : 'fail';
    if (c5ok) ahPass++;
    const c5col = c5ok ? 'green' : c5part ? 'amber' : 'red';
    ahSet('ah-c5',
      open.length > 0 ? `<span style="color:var(--${c5col})">${ahIcon(c5s)}${openProfA}/${open.length}</span>` : '<span style="color:var(--text-muted)">No open</span>',
      open.length > 0 ? `${openProfPctA.toFixed(0)}% green · ${c5ok ? 'portfolio healthy ✓' : 'review laggards'}` : 'No positions',
      c5s);

    const ahScoreEl = document.getElementById('ah-score-label');
    const ahVerdictEl = document.getElementById('ah-verdict');
    const ahTotal = 5;
    const ahCol = ahPass >= 4 ? 'var(--green)' : ahPass >= 3 ? 'var(--amber)' : 'var(--red)';
    if (ahScoreEl) ahScoreEl.innerHTML = `<span style="font-weight:700;color:${ahCol}">${ahPass}/${ahTotal} checks passing</span>`;
    if (ahVerdictEl) {
      if (ahPass === 5) {
        ahVerdictEl.innerHTML = '<span style="color:var(--green)">✓ <strong>All analysis checks green.</strong> Losses held per SST rules, winners captured well, partials taken, runners brewing, portfolio healthy.</span>';
      } else if (ahPass >= 3) {
        const fixes = [];
        if (!c1ok) fixes.push(`hold losses longer per SST rules (currently avg ${avgLossDays.toFixed(0)}d — losses should be held until recovery)`);
        if (!c2ok) fixes.push(`let winners run longer (avg win ${avgWinPctA.toFixed(1)}% — target ≥10%)`);
        if (!c3ok && partialPct !== null) fixes.push(`take partials more consistently (${partialPct.toFixed(0)}% — target ≥70%)`);
        if (!c4ok) fixes.push('build more 30d+ open runners');
        if (!c5ok && open.length > 0) fixes.push('review underperforming open positions');
        ahVerdictEl.innerHTML = `<span style="color:var(--amber)">⚡ Focus areas: ${fixes.join(' · ')}</span>`;
      } else {
        ahVerdictEl.innerHTML = '<span style="color:var(--red)">⚠ Multiple checks failing. Review entry quality (target ≥70% WR), partial taking, and open portfolio health. Ensure losses are being held per SST rules, not cut early.</span>';
      }
    }
  } catch(e) { console.error('Analysis health banner error:', e); }

  // Open positions by hold age
  const openByAgeEl = document.getElementById('open-by-age-body');
  if (openByAgeEl && open.length > 0) {
    const openBuckets = HOLD_BUCKETS.map(b => {
      const positions = open.filter(t => {
        const age = parseInt(t.age || 0);
        return age >= b.min && age < b.max;
      });
      const profitable = positions.filter(t => (t.plPct||0) > 0).length;
      const totalMtm = positions.reduce((s,t) => s + (t.notionalPl||0), 0);
      const avgPl = positions.length ? positions.reduce((s,t) => s + (t.plPct||0), 0) / positions.length : 0;
      return { ...b, positions, profitable, totalMtm, avgPl };
    }).filter(b => b.positions.length > 0);
    if (openBuckets.length === 0) {
      openByAgeEl.innerHTML = '<tr><td colspan="5" style="padding:8px;text-align:center;color:var(--text-muted)">No open positions</td></tr>';
    } else {
      openByAgeEl.innerHTML = openBuckets.map(b => {
        const mtmColor = b.totalMtm >= 0 ? 'var(--green)' : 'var(--red)';
        const avgColor = b.avgPl >= 0 ? 'var(--green)' : 'var(--red)';
        return `<tr style="border-bottom:1px solid var(--border)">
          <td style="padding:8px 10px;font-weight:600">${b.label}</td>
          <td style="padding:8px 10px;text-align:right">${b.positions.length}</td>
          <td style="padding:8px 10px;text-align:right">${b.profitable} / ${b.positions.length} profitable</td>
          <td style="padding:8px 10px;text-align:right;color:${avgColor}">${(b.avgPl>=0?'+':'')+b.avgPl.toFixed(1)}% avg</td>
          <td style="padding:8px 10px;text-align:right;font-weight:700;color:${mtmColor}">${b.totalMtm>=0?'+':''}₹${Math.round(b.totalMtm).toLocaleString('en-IN')}</td>
        </tr>`;
      }).join('');
    }
  }

  // ── Entry Precision proxy (initRiskPct as stop-proximity metric) ──
  try {
    const withRisk = closed.filter(t => t.initRiskPct > 0);
    const tight = withRisk.filter(t => t.initRiskPct <= 5);
    const wide  = withRisk.filter(t => t.initRiskPct > 5);
    const epStats = trades => {
      const wins = trades.filter(t => t.finalPlPct > 0);
      const wr = trades.length ? wins.length / trades.length * 100 : 0;
      const avg = trades.length ? trades.reduce((s,t) => s + t.finalPlPct, 0) / trades.length : 0;
      return { wr, avg, n: trades.length };
    };
    const ts = epStats(tight), ws = epStats(wide);
    const wrCol = wr => wr >= 40 ? 'var(--green)' : wr >= 20 ? 'var(--amber)' : 'var(--red)';
    set('ep-tight-wr', tight.length ? ts.wr.toFixed(0) + '%  WR' : '—');
    set('ep-tight-sub', tight.length ? `n=${tight.length} · avg ${(ts.avg>=0?'+':'')+ts.avg.toFixed(1)}%` : 'No trades with Risk% ≤ 5%');
    set('ep-wide-wr',  wide.length  ? ws.wr.toFixed(0) + '% WR' : '—');
    set('ep-wide-sub', wide.length  ? `n=${wide.length} · avg ${(ws.avg>=0?'+':'')+ws.avg.toFixed(1)}%` : 'No trades with Risk% > 5%');
    const epEl = document.getElementById('ep-tight-wr');
    if (epEl) epEl.style.color = wrCol(ts.wr);
    const epEl2 = document.getElementById('ep-wide-wr');
    if (epEl2) epEl2.style.color = wrCol(ws.wr);
    const insEl2 = document.getElementById('ep-insight');
    if (insEl2 && tight.length >= 3 && wide.length >= 3) {
      const better = ts.wr >= ws.wr ? 'tight' : 'wide';
      const diff = Math.abs(ts.wr - ws.wr).toFixed(0);
      insEl2.innerHTML = better === 'tight'
        ? `✅ <strong>Tight entries (≤5% risk) outperform</strong> by ${diff}pp WR — O'Neil entry discipline is paying off. Keep entries close to pivot.`
        : `⚠ <strong>Extended entries (>5% risk) have higher WR</strong> by ${diff}pp — may reflect chasing breakouts that have already moved. Monitor if avg P&L compensates.`;
    } else if (insEl2) {
      insEl2.textContent = tight.length < 3 || wide.length < 3 ? 'Need 3+ trades in each tier to compare. Keep labelling initRiskPct.' : '';
    }
  } catch(e) { console.warn('Entry precision failed', e); }

  // ── Discipline Scorecard ──
  (function() {
    const dsBody = document.getElementById('discipline-scorecard-body');
    const dsVerdict = document.getElementById('discipline-scorecard-verdict');
    if (!dsBody || !closed.length) return;

    // 1. Stop discipline — % of losses where actual loss was within 110% of planned risk
    const lossTrades = closed.filter(t => (t.finalPl || 0) < 0 && (t.initRiskRs || 0) > 0);
    const stopsHeld = lossTrades.filter(t => Math.abs(t.finalPl) <= t.initRiskRs * 1.1).length;
    const stopPct = lossTrades.length > 0 ? stopsHeld / lossTrades.length * 100 : null;

    // 2. Partial execution — % of eligible trades where partial was taken
    const partialPct = null; // SST: no partial exit column — removed

    // 3. Avg hold days — winners vs losers (only trades with age > 0)
    const closedWins = closed.filter(t => (t.finalPlPct||0) > 0 && parseInt(t.age||0) > 0);
    const closedLoss = closed.filter(t => (t.finalPlPct||0) < 0 && parseInt(t.age||0) > 0);
    const avgWinDays = closedWins.length > 0 ? closedWins.reduce((s,t)=>s+parseInt(t.age),0)/closedWins.length : null;
    const avgLossDays = closedLoss.length > 0 ? closedLoss.reduce((s,t)=>s+parseInt(t.age),0)/closedLoss.length : null;

    // 4. Oversized entries — using positions that exceeded risk tier
    const _ic = window._data && window._data.initialCapital ? window._data.initialCapital : 5000000;
    const riskCapRsD = _ic * 0.008;
    const currentTierD = Math.min(1000 + Math.floor(closed.length / 100) * 500, riskCapRsD);
    const oversized = closed.filter(t => (t.initRiskRs||0) > currentTierD * 1.2).length;
    const oversizedPct = closed.length > 0 ? oversized / closed.length * 100 : null;

    const metric = (label, value, subtext, color, icon) => `
      <div style="border:1px solid var(--border);border-radius:8px;padding:14px">
        <div style="font-size:10px;font-weight:700;color:var(--text-muted);text-transform:uppercase;letter-spacing:.06em;margin-bottom:6px">${label}</div>
        <div style="font-size:22px;font-weight:700;color:${color}">${icon} ${value}</div>
        <div style="font-size:11px;color:var(--text-muted);margin-top:4px">${subtext}</div>
      </div>`;

    let html = '';
    const scoreItems = [];

    // 1. Win Rate — SST primary metric (target ≥70%)
    const wrPctD = closed.length > 0 ? lossTrades.length < closed.length ? (closed.length - lossTrades.length) / closed.length * 100 : 0 : null;
    if (wrPctD !== null) {
      const col = wrPctD >= 70 ? 'var(--green)' : wrPctD >= 50 ? 'var(--amber)' : 'var(--red)';
      const ic = wrPctD >= 70 ? '✓' : '⚠';
      html += metric('Win Rate', wrPctD.toFixed(1) + '%', `${closed.length - lossTrades.length}W / ${lossTrades.length}L of ${closed.length} closed — target ≥70%`, col, ic);
      scoreItems.push({ label: 'Win rate', ok: wrPctD >= 70, msg: wrPctD < 50 ? `${wrPctD.toFixed(0)}% WR — well below 70% target. Review entry signals and market conditions` : wrPctD < 70 ? `${wrPctD.toFixed(0)}% WR — below 70% target. Tighten entry criteria` : '' });
    }

    // 2. Loss hold discipline — SST holds losses (longer = system working)
    if (avgWinDays !== null && avgLossDays !== null) {
      const lossLonger = avgLossDays >= avgWinDays;
      const col = lossLonger ? 'var(--green)' : avgLossDays >= 20 ? 'var(--amber)' : 'var(--red)';
      const ic = lossLonger ? '✓' : '⚠';
      html += metric('Loss Hold', avgLossDays.toFixed(0) + 'd', `Avg days losses held · winners: ${avgWinDays.toFixed(0)}d · SST: hold losses until recovery`, col, ic);
      scoreItems.push({ label: 'Loss hold', ok: lossLonger, msg: !lossLonger ? `Losses held ${avgLossDays.toFixed(0)}d vs winners ${avgWinDays.toFixed(0)}d — losses may be exiting before recovery` : '' });
    }

    // 3. Position sizing within tier
    if (oversizedPct !== null) {
      const col = oversizedPct < 10 ? 'var(--green)' : oversizedPct < 20 ? 'var(--amber)' : 'var(--red)';
      const ic = oversizedPct < 10 ? '✓' : '⚠';
      html += metric('Position Sizing', oversizedPct.toFixed(0) + '%', `oversized vs current tier ₹${Math.round(currentTierD).toLocaleString('en-IN')} per trade`, col, ic);
      scoreItems.push({ label: 'Position sizing', ok: oversizedPct < 10, msg: oversizedPct >= 20 ? `${oversizedPct.toFixed(0)}% of trades exceed tier — size to ₹${Math.round(currentTierD).toLocaleString('en-IN')} consistently` : '' });
    }

    // 4. Winner hold duration — longer winners = GTT trailing working
    if (avgWinDays !== null) {
      const col = avgWinDays >= 20 ? 'var(--green)' : avgWinDays >= 10 ? 'var(--amber)' : 'var(--red)';
      const ic = avgWinDays >= 20 ? '✓' : '⚠';
      html += metric('Winner Hold', avgWinDays.toFixed(0) + 'd', `Avg hold before GTT trail SL fires — target ≥20d for compound move`, col, ic);
      scoreItems.push({ label: 'Winner hold', ok: avgWinDays >= 20, msg: avgWinDays < 10 ? `Winners exiting in avg ${avgWinDays.toFixed(0)}d — GTT trailing may be set too tight` : avgWinDays < 20 ? `Winners avg ${avgWinDays.toFixed(0)}d — can let more runway with wider trail` : '' });
    }

    dsBody.innerHTML = html || '<div style="color:var(--text-muted);padding:8px">Not enough closed trade data yet.</div>';

    const issues = scoreItems.filter(s => !s.ok);
    if (dsVerdict) {
      if (issues.length === 0) {
        dsVerdict.innerHTML = '<span style="color:var(--green);font-weight:600">✓ Excellent discipline across all metrics.</span> Keep executing your rules — the math is on your side.';
      } else {
        dsVerdict.innerHTML = '<strong>Focus areas:</strong> ' + issues.map(i => `<span style="color:var(--amber)">${i.label}</span> — ${i.msg}`).join(' · ');
      }
    }
  })();

  // Setup WR / Avg P&L charts removed — replaced by Hold Duration breakdown above
  const setupWrEl = document.getElementById('chart-setup-wr');
  const setupWrPh = document.getElementById('chart-setup-wr-placeholder');
  if (setupWrEl) setupWrEl.style.display = 'none';
  if (setupWrPh) setupWrPh.style.display = 'none';
  const setupAvgEl = document.getElementById('chart-setup-avgpl');
  const setupAvgPh = document.getElementById('chart-setup-avgpl-placeholder');
  if (setupAvgEl) setupAvgEl.style.display = 'none';
  if (setupAvgPh) setupAvgPh.style.display = 'none';

  // ── SST Add Signal Tracker ──
  try {
    const sstAddEligible = open.filter(t => {
      if ((t.plPct||0) >= 0) return false;
      const a200 = t.ema200 === true || String(t.ema200||'').toLowerCase() === 'true';
      const a50  = t.ema50  === true || String(t.ema50 ||'').toLowerCase() === 'true';
      return a200 && a50;
    });
    const sstHold = open.filter(t => {
      if ((t.plPct||0) >= 0) return false;
      const a50 = t.ema50 === true || String(t.ema50||'').toLowerCase() === 'true';
      return !a50;
    });
    const addInvested = sstAddEligible.reduce((s,t) => s + (t.totalInvested||t.positionSize||0), 0);
    set('sst-add-eligible', sstAddEligible.length);
    set('sst-add-invested', sstAddEligible.length > 0 ? '₹' + Math.round(addInvested).toLocaleString('en-IN') + ' deployed in add-eligible positions' : 'No positions eligible');
    set('sst-hold-count', sstHold.length);

    const addOutcomeEl = document.getElementById('sst-add-outcome');
    if (addOutcomeEl) addOutcomeEl.innerHTML = '<span style="color:var(--text-muted)">Add outcome comparison requires closed add-on trades with matching open dates — will populate as data accumulates.</span>';
  } catch(e) { console.warn('SST Add Signal Tracker error', e); }

  // Consecutive loss behaviour — entry-date order (open + closed combined)
  // Using close-date-only always shows a "loss streak" because winners stay open for weeks.
  // Instead: sort ALL trades by entry date, outcome = combined (notionalPl for open, finalPlPct for closed).
  const sortedByEntry = [...closed, ...open]
    .filter(t => t.openDate)
    .sort((a,b) => parseDate(a.openDate) - parseDate(b.openDate))
    .map(t => ({
      ...t,
      _outcome: t.closeDate ? (t.finalPlPct >= 0 ? 'W' : 'L') : ((t.notionalPl||0) >= 0 ? 'W' : 'L'),
      _isOpen: !t.closeDate,
    }));

  const nextTradeAfterStreak = [];
  let streak2 = 0;
  sortedByEntry.forEach((t, i) => {
    if (t._outcome === 'L') { streak2++; } else { streak2 = 0; }
    if (streak2 >= 3 && i + 1 < sortedByEntry.length) {
      nextTradeAfterStreak.push(sortedByEntry[i + 1]);
    }
  });

  // Combined overall WR (closed wins + open profitable) for fair comparison
  const allTrades = sortedByEntry;
  const allWins = allTrades.filter(t => t._outcome === 'W').length;
  const overallWR = allTrades.length > 0 ? allWins / allTrades.length * 100 : 0;
  set('consec-loss-overall-wr', overallWR.toFixed(0) + '%');
  const overallWREl = document.getElementById('consec-loss-overall-wr');
  if (overallWREl) overallWREl.style.color = 'var(--text-secondary)';

  if (nextTradeAfterStreak.length >= 3) {
    const nWins = nextTradeAfterStreak.filter(t => t._outcome === 'W').length;
    const nWR = nWins / nextTradeAfterStreak.length * 100;
    // Avg P&L: closed trades use finalPlPct; open use notionalPl as rough %
    const closedNext = nextTradeAfterStreak.filter(t => !t._isOpen);
    const nAvg = closedNext.length > 0 ? closedNext.reduce((s,t) => s + t.finalPlPct, 0) / closedNext.length : null;
    const wrDrop = overallWR - nWR;
    const openInNext = nextTradeAfterStreak.filter(t => t._isOpen).length;
    set('consec-loss-next-wr', nWR.toFixed(0) + '%');
    const wrEl = document.getElementById('consec-loss-next-wr');
    if (wrEl) wrEl.style.color = nWR >= overallWR * 0.85 ? 'var(--amber)' : 'var(--red)';
    set('consec-loss-next-avg', nAvg !== null ? (nAvg >= 0 ? '+' : '') + nAvg.toFixed(1) + '%' : '—');
    const avgEl = document.getElementById('consec-loss-next-avg');
    if (avgEl && nAvg !== null) avgEl.style.color = nAvg >= 0 ? 'var(--green)' : 'var(--red)';
    const openNote = openInNext > 0 ? ` · ${openInNext} still open` : '';
    set('consec-loss-insight', `Based on ${nextTradeAfterStreak.length} entries after 3+ consecutive non-working trades${openNote}`);
    const verdictEl = document.getElementById('consec-loss-verdict');
    if (verdictEl) {
      if (wrDrop > 15)
        verdictEl.innerHTML = `<span style="color:var(--red)">🚨 Setup quality drops ${wrDrop.toFixed(0)}pp after a losing run — tilt signal. After 3 in a row not working, wait one day before your next entry and review the setup extra carefully.</span>`;
      else if (wrDrop > 5)
        verdictEl.innerHTML = `<span style="color:var(--amber)">⚠ Slight dip (${wrDrop.toFixed(0)}pp) after losing runs — stay aware. Review last setup before entering again after 3 losses.</span>`;
      else
        verdictEl.innerHTML = `<span style="color:var(--green)">✓ Setup quality holds steady after losing runs — good emotional discipline. You are not chasing or forcing after bad stretches.</span>`;
    }
  } else {
    set('consec-loss-next-wr', 'N/A');
    set('consec-loss-next-avg', 'N/A');
    set('consec-loss-insight', 'Not enough consecutive losing sequences in entry history yet');
    const verdictEl = document.getElementById('consec-loss-verdict');
    if (verdictEl) verdictEl.textContent = '';
  }

  // Risk per trade vs recommended tier
  const allRisks = [...closed, ...open].filter(t => t.initRiskRs > 0).map(t => t.initRiskRs);
  const _ic = (window._data && window._data.initialCapital) || 5000000;
  const riskCapRs = _ic * 0.008;
  const recommendedTier = Math.min(1000 + Math.floor(closed.length / 100) * 500, riskCapRs);
  const nextTierAt = Math.ceil((closed.length + 1) / 100) * 100;
  const tradesToNextTier = nextTierAt - closed.length;
  const fmtRs = v => '₹' + Math.round(v).toLocaleString('en-IN');
  if (allRisks.length > 0) {
    const avgActualRisk = allRisks.reduce((s,v) => s+v, 0) / allRisks.length;
    set('sizing-actual', fmtRs(avgActualRisk));
    set('sizing-recommended', fmtRs(recommendedTier));
    const badge = document.getElementById('sizing-badge');
    const tierInfoEl = document.getElementById('sizing-tier-info');
    const diff = avgActualRisk - recommendedTier;
    if (tierInfoEl) {
      const nextTierRs = Math.min(recommendedTier + 500, riskCapRs);
      if (recommendedTier >= riskCapRs) {
        tierInfoEl.innerHTML = `At cap (${fmtRs(riskCapRs)} = 0.8% of ₹50L) · ${closed.length} closed trades`;
      } else {
        tierInfoEl.innerHTML = `Next tier: ${fmtRs(nextTierRs)} in <strong>${tradesToNextTier} more closed trades</strong> · ${closed.length} closed so far`;
      }
    }
    if (badge) {
      if (Math.abs(diff) < 100) {
        badge.className = 'stat-badge badge-green'; badge.textContent = '✓ On target';
      } else if (diff < -100) {
        badge.className = 'stat-badge badge-amber'; badge.textContent = `⚠ Underrisking by ${fmtRs(Math.abs(diff))} — leaving edge on the table`;
      } else {
        badge.className = 'stat-badge badge-red'; badge.textContent = `🚫 Overrisking by ${fmtRs(diff)} vs recommended tier`;
      }
    }
  }

  // ── Win Rate: First 10 Days vs After ──
  (function() {
    const early = closed.filter(t => (parseInt(t.age) || 0) <= 10);
    const late  = closed.filter(t => (parseInt(t.age) || 0) > 10);
    const wr = arr => arr.length ? (arr.filter(t => t.finalPl > 0).length / arr.length * 100) : null;
    const avgPl = arr => arr.length ? (arr.reduce((s, t) => s + (t.finalPlPct || 0), 0) / arr.length) : null;
    const earlyWR = wr(early); const lateWR = wr(late);
    const earlyPl = avgPl(early); const latePl = avgPl(late);
    const fmt1 = v => v === null ? '—' : v.toFixed(1) + '%';
    const fmtPl = v => v === null ? '—' : (v >= 0 ? '+' : '') + v.toFixed(1) + '%';
    const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
    const col = (id, c) => { const el = document.getElementById(id); if (el) el.style.color = c; };
    set('dash-wr-early', fmt1(earlyWR));
    set('dash-wr-late',  fmt1(lateWR));
    set('dash-wr-age-n', closed.length + ' closed');
    set('dash-pl-early', fmtPl(earlyPl));
    set('dash-pl-late',  fmtPl(latePl));
    if (earlyWR !== null) col('dash-wr-early', earlyWR >= 40 ? 'var(--green)' : earlyWR >= 25 ? 'var(--amber)' : 'var(--red)');
    if (lateWR  !== null) col('dash-wr-late',  lateWR  >= 40 ? 'var(--green)' : lateWR  >= 25 ? 'var(--amber)' : 'var(--red)');
    if (earlyPl !== null) col('dash-pl-early', earlyPl >= 0 ? 'var(--green)' : 'var(--red)');
    if (latePl  !== null) col('dash-pl-late',  latePl  >= 0 ? 'var(--green)' : 'var(--red)');
    const badge = document.getElementById('dash-wr-age-badge');
    const plBadge = document.getElementById('dash-pl-age-badge');
    if (badge && early.length && late.length) {
      if (lateWR > earlyWR + 10) { badge.className = 'stat-badge badge-green'; badge.textContent = '✓ Winners need time — WR improves significantly after day 10. Hold your trades.'; }
      else if (earlyWR > lateWR + 10) { badge.className = 'stat-badge badge-amber'; badge.textContent = '⚠ Early exits outperform — breakouts that haven\'t worked by day 10 rarely do. Consider tighter age stops.'; }
      else { badge.className = 'stat-badge badge-blue'; badge.textContent = 'Hold duration has minimal impact on WR — stops are doing the work.'; }
    } else if (badge) { badge.className = 'stat-badge badge-blue'; badge.textContent = 'Need more closed trades for reliable split.'; }
    if (plBadge && early.length && late.length) {
      const diff = (latePl || 0) - (earlyPl || 0);
      if (diff > 2) { plBadge.className = 'stat-badge badge-green'; plBadge.textContent = `Longer holds add ${diff.toFixed(1)}% avg P&L — patience pays in this system.`; }
      else if (diff < -2) { plBadge.className = 'stat-badge badge-amber'; plBadge.textContent = `Shorter holds show better avg P&L — overstaying may be giving back gains.`; }
      else { plBadge.className = 'stat-badge badge-blue'; plBadge.textContent = 'Similar avg P&L across hold durations.'; }
    }
  })();

  // Current Streak — last 20 entries (open + closed) by entry date
  // Open trade outcome = profitable if notionalPl > 0, else loss-so-far
  // This shows setup quality trend, not just closed-trade bias
  {
    const last20 = [...closed, ...open]
      .filter(t => t.openDate)
      .sort((a,b) => parseDate(a.openDate) - parseDate(b.openDate))
      .slice(-20);

    const outcomes = last20.map(t => {
      if (t.closeDate) return { r: t.finalPlPct >= 0 ? 'W' : 'L', open: false, stock: t.stock };
      return { r: (t.notionalPl||0) >= 0 ? 'W' : 'L', open: true, stock: t.stock };
    });

    // Count streak from most recent backwards
    let curStreakCount = 0;
    const lastR = outcomes.length > 0 ? outcomes[outcomes.length-1].r : null;
    if (lastR) {
      for (let i = outcomes.length - 1; i >= 0; i--) {
        if (outcomes[i].r === lastR) curStreakCount++; else break;
      }
    }

    // Win rate in last 20
    const last20Wins = outcomes.filter(o => o.r === 'W').length;
    const last20WR = outcomes.length > 0 ? Math.round(last20Wins / outcomes.length * 100) : 0;
    const openCount20 = outcomes.filter(o => o.open).length;

    const streakEl = document.getElementById('cur-streak-count');
    const typeEl   = document.getElementById('cur-streak-type');
    const msgEl    = document.getElementById('cur-streak-msg');
    const dotsEl   = document.getElementById('cur-streak-dots');

    if (streakEl) { streakEl.textContent = curStreakCount || '—'; streakEl.style.color = lastR === 'W' ? 'var(--green)' : lastR === 'L' ? 'var(--red)' : ''; }
    if (typeEl)   { typeEl.textContent = lastR === 'W' ? 'wins' : lastR === 'L' ? 'losses' : ''; typeEl.style.color = lastR === 'W' ? 'var(--green)' : 'var(--red)'; }

    const sub = document.getElementById('cur-streak-sub');
    if (sub) sub.textContent = `in a row · last 20 entries: ${last20WR}% working${openCount20 > 0 ? ` (${openCount20} still open)` : ''}`;

    if (msgEl) {
      if (!lastR) { msgEl.innerHTML = '<span style="color:var(--text-muted)">No trades yet.</span>'; }
      else if (lastR === 'W' && curStreakCount >= 3) msgEl.innerHTML = `<span style="color:var(--green)">✓ On a roll — ${curStreakCount} in a row working. Stay disciplined, don't add size yet.</span>`;
      else if (lastR === 'L' && curStreakCount >= 3) msgEl.innerHTML = `<span style="color:var(--red)">🚨 ${curStreakCount} recent entries not working. Pause, review last 3 setups — are they really A+? Consider sitting out one cycle.</span>`;
      else if (lastR === 'L' && curStreakCount === 2) msgEl.innerHTML = `<span style="color:var(--amber)">⚠ Last 2 entries not working. Review setup quality before next entry.</span>`;
      else msgEl.innerHTML = `<span style="color:var(--text-muted)">Normal — no action needed.</span>`;
    }

    // Dot timeline — oldest left, newest right
    if (dotsEl) {
      dotsEl.innerHTML = outcomes.map((o, i) => {
        const col = o.r === 'W' ? 'var(--green)' : 'var(--red)';
        const border = o.open ? '2px dashed ' + col : '2px solid ' + col;
        const title = `${o.stock}${o.open ? ' (open)' : ' (closed)'}`;
        const isStreak = i >= outcomes.length - curStreakCount;
        return `<div title="${title}" style="width:18px;height:18px;border-radius:50%;background:${isStreak ? col : 'transparent'};border:${border};opacity:${isStreak ? 1 : 0.45};flex-shrink:0"></div>`;
      }).join('');
    }
  }

  // Learning Curve — plain English "Am I getting better?"
  // Compare first 30 vs last 30 by ENTRY date (open+closed) to avoid recency bias
  // (close-date comparison always looks bad because recent winners are still open)
  const allByEntry = [...closed, ...open].filter(t => t.openDate).sort((a,b) => parseDate(a.openDate)-parseDate(b.openDate));
  const lcEl = document.getElementById('lc-main');
  if (lcEl) {
    if (allByEntry.length < 10) {
      lcEl.innerHTML = '<div style="color:var(--text-muted);font-size:13px">Need at least 10 trades to show learning curve.</div>';
    } else {
      const first30 = allByEntry.slice(0, 30);
      const lc30    = allByEntry.slice(-30);
      const lcCalc = arr => {
        const closedIn = arr.filter(t => t.closeDate);
        const openIn   = arr.filter(t => !t.closeDate);
        const wins = closedIn.filter(t => t.finalPlPct > 0).length + openIn.filter(t => (t.notionalPl||0) > 0).length;
        const avgLoss = closedIn.filter(t => t.finalPlPct < 0).length > 0
          ? closedIn.filter(t => t.finalPlPct < 0).reduce((s,t) => s + Math.abs(t.finalPlPct), 0) / closedIn.filter(t => t.finalPlPct < 0).length : 0;
        const avgWin = closedIn.filter(t => t.finalPlPct > 0).length > 0
          ? closedIn.filter(t => t.finalPlPct > 0).reduce((s,t) => s + t.finalPlPct, 0) / closedIn.filter(t => t.finalPlPct > 0).length : 0;
        return { wins, total: arr.length, openCount: openIn.length, closedCount: closedIn.length, avgLoss, avgWin,
          wr: arr.length > 0 ? wins / arr.length * 100 : 0 };
      };
      const early  = lcCalc(first30);
      const recent = lcCalc(lc30);

      // Too many still open in recent cohort — verdict is premature
      const recentOpenPct = recent.openCount / recent.total * 100;
      const tooEarly = recentOpenPct > 60;

      // Plain-English signals
      const lossImproved = recent.avgLoss > 0 && early.avgLoss > 0 && recent.avgLoss < early.avgLoss - 0.5;
      const lossBetter   = recent.avgLoss > 0 && early.avgLoss > 0 && recent.avgLoss < early.avgLoss;
      const winImproved  = recent.avgWin  > 0 && early.avgWin  > 0 && recent.avgWin  > early.avgWin  + 1;
      const wrImproved   = recent.wr - early.wr > 5;
      const wrDeclined   = recent.wr - early.wr < -10;

      let colour = 'var(--amber)', icon = '→';
      let headline = '', detail = '', action = '';

      if (tooEarly) {
        colour = 'var(--text-muted)'; icon = '⏳';
        headline = `Too early to judge — ${recent.openCount} of your last 30 entries are still open.`;
        detail = `Come back when more of those close. Your stops closed <strong>${recent.closedCount}</strong> trades so far from this group.`;
        action = '';
      } else if (wrImproved && (lossImproved || winImproved)) {
        colour = 'var(--green)'; icon = '✓';
        headline = `You are trading better than when you started.`;
        detail = `Win rate in last 30 entries: <strong>${recent.wr.toFixed(0)}%</strong> vs <strong>${early.wr.toFixed(0)}%</strong> in first 30.`
          + (lossImproved ? ` Avg loss tightened from <strong>${early.avgLoss.toFixed(1)}%</strong> to <strong>${recent.avgLoss.toFixed(1)}%</strong> — you are cutting faster.` : '')
          + (winImproved  ? ` Avg winner grew from <strong>+${early.avgWin.toFixed(1)}%</strong> to <strong>+${recent.avgWin.toFixed(1)}%</strong> — you are holding longer.` : '');
        action = 'Keep doing what you are doing. Document your current process before it drifts.';
      } else if (wrDeclined && recent.avgLoss > early.avgLoss + 0.5) {
        colour = 'var(--red)'; icon = '⚠';
        headline = `Recent entries are underperforming your early trades.`;
        detail = `Win rate dropped to <strong>${recent.wr.toFixed(0)}%</strong> from <strong>${early.wr.toFixed(0)}%</strong>, and avg loss grew from <strong>${early.avgLoss.toFixed(1)}%</strong> to <strong>${recent.avgLoss.toFixed(1)}%</strong>.`;
        action = 'Two things to check: (1) Are you taking stops late? (2) Are you entering weaker setups? Pull your last 5 losers and compare entry quality to your early winners.';
      } else if (!lossBetter && recent.avgLoss > early.avgLoss + 1) {
        colour = 'var(--amber)'; icon = '⚠';
        headline = `Losses are getting bigger — take stops faster.`;
        detail = `Avg loss has crept from <strong>${early.avgLoss.toFixed(1)}%</strong> to <strong>${recent.avgLoss.toFixed(1)}%</strong>. This is the #1 thing that kills momentum systems.`;
        action = 'Check your last 5 losses. Were you below your stop and still held? If yes, that is the habit to break first.';
      } else if (lossBetter) {
        colour = 'var(--green)'; icon = '✓';
        headline = `You are cutting losses faster — that is the most important skill.`;
        detail = `Avg loss tightened from <strong>${early.avgLoss.toFixed(1)}%</strong> to <strong>${recent.avgLoss.toFixed(1)}%</strong>.`
          + ` Win rate: <strong>${recent.wr.toFixed(0)}%</strong> (was ${early.wr.toFixed(0)}%).`;
        action = 'Discipline on stops is compounding. Keep it up.';
      } else {
        colour = 'var(--amber)'; icon = '→';
        headline = `Roughly consistent with your earlier trades.`;
        detail = `Win rate <strong>${recent.wr.toFixed(0)}%</strong> vs <strong>${early.wr.toFixed(0)}%</strong> early. Avg loss <strong>${recent.avgLoss.toFixed(1)}%</strong> vs <strong>${early.avgLoss.toFixed(1)}%</strong> early.`;
        action = 'No red flags. Focus on holding winners longer — that is where the big edge compounds.';
      }

      const openNote = !tooEarly && recent.openCount > 0
        ? `<div style="font-size:11px;color:var(--text-muted);margin-top:6px">${recent.openCount} of last 30 entries still open — verdict may shift as they close.</div>` : '';

      lcEl.innerHTML = `
        <div style="font-size:15px;font-weight:700;color:${colour};margin-bottom:6px">${icon} ${headline}</div>
        <div style="font-size:13px;line-height:1.6;color:var(--text-secondary)">${detail}</div>
        ${action ? `<div style="margin-top:10px;font-size:12px;color:var(--text-muted);border-top:1px solid var(--border);padding-top:8px"><strong>What to do:</strong> ${action}</div>` : ''}
        ${openNote}`;
    }
  }

  // ── Burnout Index ──
  (function() {
    const burnoutLabel = document.getElementById('burnout-verdict-label');
    const burnoutDetail = document.getElementById('burnout-detail');
    const burnoutBadge = document.getElementById('burnout-badge');
    const burnoutMetrics = document.getElementById('burnout-metrics');
    if (!burnoutLabel || allByEntry.length < 20) return;

    const now = new Date();
    const m1 = new Date(now); m1.setDate(now.getDate() - 30);
    const m3 = new Date(now); m3.setDate(now.getDate() - 90);
    const m6 = new Date(now); m6.setDate(now.getDate() - 180);

    const recent30 = allByEntry.filter(t => parseDate(t.openDate) >= m1);
    const prev30   = allByEntry.filter(t => parseDate(t.openDate) >= m3 && parseDate(t.openDate) < m1);
    const baseline = allByEntry.filter(t => parseDate(t.openDate) >= m6 && parseDate(t.openDate) < m3);

    const calcGroup = arr => {
      const wins = arr.filter(t => t.closeDate ? t.finalPlPct > 0 : (t.notionalPl||0) > 0).length;
      const closedArr = arr.filter(t => t.closeDate && t.age);
      const avgHold = closedArr.length > 0 ? closedArr.reduce((s,t) => s+parseInt(t.age||0),0)/closedArr.length : 0;
      return { n: arr.length, wr: arr.length > 0 ? wins/arr.length*100 : 0, avgHold };
    };
    const r30 = calcGroup(recent30);
    const p30 = calcGroup(prev30);
    const base = calcGroup(baseline);

    const signals = [];
    let score = 0;
    if (r30.n > p30.n * 1.5 && p30.n > 0) { signals.push(`📈 Entry rate up: ${r30.n} this month vs ${p30.n} prev — overtrading risk`); score += 2; }
    if (r30.wr < p30.wr - 10 && p30.n >= 5) { signals.push(`📉 WR dropped: ${r30.wr.toFixed(0)}% this month vs ${p30.wr.toFixed(0)}% prev`); score += 2; }
    if (r30.avgHold > 0 && p30.avgHold > 0 && r30.avgHold < p30.avgHold * 0.7) { signals.push(`⏱ Holding shorter: ${r30.avgHold.toFixed(0)}d vs ${p30.avgHold.toFixed(0)}d — cutting winners early?`); score += 1; }

    let verdict, verdictColor, badgeClass, badgeText;
    if (score >= 4) { verdict = 'Burned Out'; verdictColor = 'var(--red)'; badgeClass = 'stat-badge badge-red'; badgeText = '⚠ Reduce size and entries for 2 weeks. Follow rules mechanically, no new setups.'; }
    else if (score >= 2) { verdict = 'Fatigued'; verdictColor = 'var(--amber)'; badgeClass = 'stat-badge badge-amber'; badgeText = 'Signs of drift — stay selective. Only A+ setups this week.'; }
    else { verdict = 'Steady'; verdictColor = 'var(--green)'; badgeClass = 'stat-badge badge-green'; badgeText = '✓ Trading fresh. No signs of fatigue or overtrading.'; }

    burnoutLabel.textContent = verdict; burnoutLabel.style.color = verdictColor;
    burnoutDetail.innerHTML = signals.length > 0 ? signals.join('<br>') : 'All three burnout signals are clear.';
    burnoutBadge.className = badgeClass; burnoutBadge.textContent = badgeText;
    if (burnoutMetrics) {
      const m = (label, val, sub) => `<div style="text-align:center"><div style="font-size:15px;font-weight:700">${val}</div><div style="font-size:10px;color:var(--text-muted);margin-top:2px">${label}</div><div style="font-size:10px;color:var(--text-muted)">${sub}</div></div>`;
      burnoutMetrics.innerHTML = m('Trades/month', r30.n, `prev: ${p30.n}`) + m('Win Rate', r30.wr.toFixed(0)+'%', `prev: ${p30.wr.toFixed(0)}%`) + m('Avg Hold', r30.avgHold.toFixed(0)+'d', `prev: ${p30.avgHold.toFixed(0)}d`);
    }
  })();

  // ── Post-Drawdown Cohort ──
  (function() {
    const postDDWr = document.getElementById('post-dd-wr');
    const postDDOverall = document.getElementById('post-dd-overall-wr');
    const postDDDetail = document.getElementById('post-dd-detail');
    const postDDBadge = document.getElementById('post-dd-badge');
    if (!postDDWr || allByEntry.length < 15) return;

    // Find all 3+ consecutive loss streaks in entry order
    const allTrades2 = allByEntry.map(t => ({
      ...t,
      _outcome: t.closeDate ? (t.finalPlPct >= 0 ? 'W' : 'L') : ((t.notionalPl||0) >= 0 ? 'W' : 'L'),
    }));
    const postDDTrades = [];
    let run = 0;
    allTrades2.forEach((t, i) => {
      if (t._outcome === 'L') run++;
      else run = 0;
      if (run >= 3) {
        // Collect next 5 trades after this streak
        for (let j = 1; j <= 5; j++) {
          if (i + j < allTrades2.length) postDDTrades.push(allTrades2[i + j]);
        }
      }
    });
    const unique = [...new Map(postDDTrades.map(t => [t.openDate + t.stock, t])).values()];
    const overallWR = allTrades2.length > 0 ? allTrades2.filter(t => t._outcome === 'W').length / allTrades2.length * 100 : 0;
    const postDDWR = unique.length > 0 ? unique.filter(t => t._outcome === 'W').length / unique.length * 100 : null;

    if (postDDWR === null) {
      if (postDDWr) postDDWr.textContent = '—';
      if (postDDDetail) postDDDetail.textContent = 'Not enough drawdown events yet.';
      return;
    }
    const drop = overallWR - postDDWR;
    if (postDDWr) { postDDWr.textContent = postDDWR.toFixed(0) + '%'; postDDWr.style.color = drop > 10 ? 'var(--red)' : drop > 5 ? 'var(--amber)' : 'var(--green)'; }
    if (postDDOverall) postDDOverall.textContent = overallWR.toFixed(0) + '%';
    if (postDDDetail) {
      if (drop > 15) postDDDetail.innerHTML = `<span style="color:var(--red)">⚠ WR drops ${drop.toFixed(0)}pp after drawdowns (n=${unique.length} trades sampled). Psychological damage is real — you trade significantly worse after a rough patch.</span><br><div style="margin-top:6px;font-size:12px;color:var(--text-muted)"><strong>Action:</strong> After 3+ losses, reduce size by 50% for the next 5 entries. This protects capital during your weakest phase.</div>`;
      else if (drop > 7) postDDDetail.innerHTML = `<span style="color:var(--amber)">⚠ Mild WR dip of ${drop.toFixed(0)}pp post-drawdown. Stay selective — only high-conviction setups after a losing streak.</span>`;
      else postDDDetail.innerHTML = `<span style="color:var(--green)">✓ WR holds steady after drawdowns (${drop.toFixed(0)}pp change). Strong psychological resilience — you bounce back well.</span>`;
    }
    if (postDDBadge) {
      postDDBadge.className = drop > 10 ? 'stat-badge badge-amber' : 'stat-badge badge-green';
      postDDBadge.textContent = `Based on ${unique.length} trades across ${Math.floor(unique.length/5)} drawdown events`;
    }
  })();

  // ── Sector Analysis ──
  (function() {
    const closedWithSector = closed.filter(t => t.sector && t.sector.trim());
    const openWithSector = open.filter(t => t.sector && t.sector.trim());
    const sectorWrEl = document.getElementById('chart-sector-wr');
    const sectorPlEl = document.getElementById('chart-sector-pl');
    const sectorWrPh = document.getElementById('chart-sector-wr-ph');
    const sectorPlPh = document.getElementById('chart-sector-pl-ph');
    const sectorTableEl = document.getElementById('sector-table-body');
    if (closedWithSector.length < 2) return;
    if (sectorWrPh) sectorWrPh.style.display = 'none';
    if (sectorPlPh) sectorPlPh.style.display = 'none';

    // Build per-sector stats from closed trades
    const sMap = {};
    closedWithSector.forEach(t => {
      const s = t.sector.trim();
      if (!sMap[s]) sMap[s] = [];
      sMap[s].push(t);
    });
    const openSMap = {};
    openWithSector.forEach(t => { const s = t.sector.trim(); openSMap[s] = (openSMap[s] || 0) + 1; });

    const sectors = Object.keys(sMap).sort((a, b) => sMap[b].length - sMap[a].length);
    const calcSec = trades => {
      const wins = trades.filter(t => t.finalPlPct > 0);
      const losses = trades.filter(t => t.finalPlPct < 0);
      return {
        n: trades.length, wins: wins.length,
        wr: trades.length > 0 ? wins.length / trades.length * 100 : 0,
        avgPl: trades.length > 0 ? trades.reduce((s, t) => s + t.finalPlPct, 0) / trades.length : 0,
        totalPl: trades.reduce((s, t) => s + (t.finalPl || 0), 0),
        avgWin: wins.length > 0 ? wins.reduce((s, t) => s + t.finalPlPct, 0) / wins.length : 0,
        avgLoss: losses.length > 0 ? losses.reduce((s, t) => s + t.finalPlPct, 0) / losses.length : 0,
      };
    };

    // Sector table
    if (sectorTableEl) {
      sectorTableEl.innerHTML = `<table style="width:100%;border-collapse:collapse;font-size:12px">
        <thead><tr style="color:var(--text-muted);text-align:left;border-bottom:1px solid var(--border)">
          <th style="padding:6px 8px">Sector</th>
          <th style="padding:6px 8px;text-align:right">Closed</th>
          <th style="padding:6px 8px;text-align:right">Open</th>
          <th style="padding:6px 8px;text-align:right">WR</th>
          <th style="padding:6px 8px;text-align:right">Avg P&L%</th>
          <th style="padding:6px 8px;text-align:right">Total P&L ₹</th>
          <th style="padding:6px 8px;text-align:right" class="sector-tbl-col-hide">Avg Win%</th>
          <th style="padding:6px 8px;text-align:right" class="sector-tbl-col-hide">Avg Loss%</th>
        </tr></thead>
        <tbody>${sectors.map(s => {
          const st = calcSec(sMap[s]);
          const openCount = openSMap[s] || 0;
          const wrColor = st.wr >= 40 ? 'var(--green)' : st.wr >= 20 ? 'var(--amber)' : 'var(--red)';
          const plColor = st.avgPl >= 0 ? 'var(--green)' : 'var(--red)';
          const totColor = st.totalPl >= 0 ? 'var(--green)' : 'var(--red)';
          return `<tr style="border-bottom:1px solid var(--border)">
            <td style="padding:8px;font-weight:600">${s}</td>
            <td style="padding:8px;text-align:right;color:var(--text-muted)">${st.n}</td>
            <td style="padding:8px;text-align:right;color:var(--accent)">${openCount > 0 ? openCount : '—'}</td>
            <td style="padding:8px;text-align:right;color:${wrColor};font-weight:600">${st.wr.toFixed(0)}%</td>
            <td style="padding:8px;text-align:right;color:${plColor}">${(st.avgPl >= 0 ? '+' : '') + st.avgPl.toFixed(1)}%</td>
            <td style="padding:8px;text-align:right;color:${totColor};font-weight:600">${st.totalPl >= 0 ? '+' : ''}₹${Math.abs(Math.round(st.totalPl)).toLocaleString('en-IN')}</td>
            <td style="padding:8px;text-align:right;color:var(--green)" class="sector-tbl-col-hide">${st.avgWin > 0 ? '+' + st.avgWin.toFixed(1) + '%' : '—'}</td>
            <td style="padding:8px;text-align:right;color:var(--red)" class="sector-tbl-col-hide">${st.avgLoss < 0 ? st.avgLoss.toFixed(1) + '%' : '—'}</td>
          </tr>`;
        }).join('')}</tbody>
      </table>`;
    }

    // Win Rate by Sector chart
    _chartQ(() => { try {
      if (sectorWrEl && sectors.length >= 1) {
        sectorWrEl.style.display = '';
        const wrData = sectors.map(s => parseFloat(calcSec(sMap[s]).wr.toFixed(1)));
        const sWrChart = new ApexCharts(sectorWrEl, {
          ...baseOpts(240), chart: { ...baseOpts(240).chart, type: 'bar' },
          series: [{ name: 'Win Rate %', data: wrData }],
          xaxis: { ...baseOpts().xaxis, categories: sectors, labels: { ...baseOpts().xaxis.labels, rotate: -20 } },
          yaxis: { labels: { style:{colors:c.text,fontSize:'11px'}, formatter: v => v+'%' }, max: 100 },
          colors: wrData.map(v => v >= 70 ? c.green : v >= 50 ? c.amber : c.red),
          plotOptions: { bar: { columnWidth: '55%', distributed: true, borderRadius: 4 } },
          legend: { show: false },
          dataLabels: { enabled: true, formatter: v => v+'%', style:{fontSize:'11px'} },
          annotations: { yaxis: [{ y: 70, borderColor: c.amber, strokeDashArray: 3, label:{text:'70% target',style:{color:c.amber,fontSize:'10px'}} }] },
        });
        sWrChart.render(); analysisCharts.push(sWrChart);
      }
    } catch(e) { console.warn('chart-sector-wr failed', e); } });

    // Avg P&L% by Sector chart
    _chartQ(() => { try {
      if (sectorPlEl && sectors.length >= 1) {
        sectorPlEl.style.display = '';
        const plData = sectors.map(s => parseFloat(calcSec(sMap[s]).avgPl.toFixed(2)));
        const sPlChart = new ApexCharts(sectorPlEl, {
          ...baseOpts(240), chart: { ...baseOpts(240).chart, type: 'bar' },
          series: [{ name: 'Avg P&L %', data: plData }],
          xaxis: { ...baseOpts().xaxis, categories: sectors, labels: { ...baseOpts().xaxis.labels, rotate: -20 } },
          yaxis: { labels: { style:{colors:c.text,fontSize:'11px'}, formatter: v => (v>=0?'+':'')+v.toFixed(1)+'%' } },
          colors: plData.map(v => v >= 0 ? c.green : c.red),
          plotOptions: { bar: { columnWidth: '55%', distributed: true, borderRadius: 4 } },
          legend: { show: false },
          dataLabels: { enabled: true, formatter: v => (v>=0?'+':'')+v.toFixed(1)+'%', style:{fontSize:'11px'} },
          annotations: { yaxis: [{ y: 0, borderColor: c.text, strokeDashArray: 2 }] },
        });
        sPlChart.render(); analysisCharts.push(sPlChart);
      }
    } catch(e) { console.warn('chart-sector-pl failed', e); } });
  })();

  // Scatter — closed wins, closed losses, + open positions (amber)
  const sorted = [...closed].filter(t => t.closeDate).sort((a,b) => parseDate(a.closeDate)-parseDate(b.closeDate));
  const openScatter = open.filter(t => parseInt(t.age||0) > 0 && t.plPct != null);
  _chartQ(() => { try { const sc = new ApexCharts(document.getElementById('chart-scatter'), {
    ...baseOpts(240), chart: { ...baseOpts(240).chart, type: 'scatter', zoom: { enabled: false } },
    series: [
      { name:'Closed Win', data: sorted.filter(t=>t.finalPlPct>=0&&parseInt(t.age||0)>0).map(t=>[parseInt(t.age), parseFloat(t.finalPlPct.toFixed(1))]) },
      { name:'Closed Loss', data: sorted.filter(t=>t.finalPlPct<0&&parseInt(t.age||0)>0).map(t=>[parseInt(t.age), parseFloat(t.finalPlPct.toFixed(1))]) },
      { name:'Open (live)', data: openScatter.map(t=>[parseInt(t.age)||0, parseFloat((t.plPct||0).toFixed(1))]) },
    ],
    xaxis: { ...baseOpts().xaxis, type: 'numeric', title: { text:'Hold Days', style:{color:c.text} }, min: 0, tickAmount: 10, labels: { style: { colors: c.text, fontSize: '11px' }, formatter: v => Math.round(v) + 'd' } },
    yaxis: { labels: { style:{colors:c.text,fontSize:'11px'}, formatter: v => v+'%' }, title: { text:'P&L%', style:{color:c.text} } },
    colors: [c.green, c.red, c.amber], markers: { size: [6, 6, 7] },
    annotations: { yaxis: [{ y: 0, borderColor: c.text, strokeDashArray: 3 }] },
    tooltip: { ...baseOpts().tooltip, x: { formatter: v => v+' days' }, y: { formatter: v => v+'%' } },
    legend: { show: true, position: 'top', fontSize: '11px', labels: { colors: c.text } },
  }); sc.render(); analysisCharts.push(sc); } catch(e) { console.warn('chart-scatter failed', e); } });

  // Scatter insight line
  const scatterInsEl = document.getElementById('scatter-insight');
  if (scatterInsEl && closed.length > 0) {
    const cWinners = closed.filter(t => t.finalPlPct > 0 && parseInt(t.age||0) > 0);
    const cLosers  = closed.filter(t => t.finalPlPct < 0 && parseInt(t.age||0) > 0);
    const avgWinAge  = cWinners.filter(t=>parseInt(t.age||0)>0).length ? cWinners.filter(t=>parseInt(t.age||0)>0).reduce((s,t)=>s+parseInt(t.age),0)/cWinners.filter(t=>parseInt(t.age||0)>0).length : 0;
    const avgLossAge = cLosers.filter(t=>parseInt(t.age||0)>0).length  ? cLosers.filter(t=>parseInt(t.age||0)>0).reduce((s,t)=>s+parseInt(t.age),0)/cLosers.filter(t=>parseInt(t.age||0)>0).length  : 0;
    const openWins = open.filter(t => (t.plPct||0) > 0);
    const avgOpenAge = openWins.length ? openWins.reduce((s,t)=>s+(parseInt(t.age)||0),0)/openWins.length : 0;
    const avgOpenPl  = openWins.length ? openWins.reduce((s,t)=>s+(t.plPct||0),0)/openWins.length : 0;

    let ins = '';
    if (avgLossAge > 0) ins += `Avg closed loss held <strong>${Math.round(avgLossAge)}d</strong>`;
    if (avgWinAge > 0)  ins += ` · avg closed win held <strong>${Math.round(avgWinAge)}d</strong>`;
    if (avgWinAge > 0 && avgLossAge > 0) {
      const ratio = avgWinAge / avgLossAge;
      if (ratio >= 2) ins += ` <span style="color:var(--green)">✅ Winners held ${ratio.toFixed(1)}× longer — running profits correctly</span>`;
      else if (ratio >= 1.2) ins += ` <span style="color:var(--amber)">⚠ Winners only ${ratio.toFixed(1)}× longer than losers — let winners run more</span>`;
      else ins += ` <span style="color:var(--red)">🚨 Losers held as long as winners — cutting profits, holding losses</span>`;
    }
    if (openWins.length > 0) {
      ins += `<br>📗 <strong>${openWins.length} open winner${openWins.length>1?'s':''}</strong> averaging <strong>+${avgOpenPl.toFixed(1)}%</strong> at ${Math.round(avgOpenAge)}d avg — amber dots, your real runners (not yet final)`;
    }
    scatterInsEl.innerHTML = ins;
  }

  // Entry Velocity
  const wkMap = {};
  [...open, ...closed].forEach(t => {
    if (!t.openDate) return;
    const d = parseDate(t.openDate); if (isNaN(d)) return;
    const jan1 = new Date(d.getFullYear(), 0, 1);
    const wk = Math.ceil((((d-jan1)/86400000)+jan1.getDay()+1)/7);
    const key = d.getFullYear()+'-W'+String(wk).padStart(2,'0');
    wkMap[key] = (wkMap[key]||0)+1;
  });
  const _vnow = new Date(), _vjan1 = new Date(_vnow.getFullYear(),0,1);
  const _vwk = Math.ceil(((_vnow-_vjan1)/86400000+_vjan1.getDay()+1)/7);
  const _curWkKey = _vnow.getFullYear()+'-W'+String(_vwk).padStart(2,'0');
  const wkKeys = Object.keys(wkMap).sort(), velData = wkKeys.map(k => wkMap[k]);
  _chartQ(() => { try { const vel = new ApexCharts(document.getElementById('chart-velocity'), {
    ...baseOpts(240), chart: { ...baseOpts(240).chart, type: 'bar' },
    series: [{ name:'New Positions', data: velData }],
    xaxis: { ...baseOpts().xaxis, categories: wkKeys.map(k => {
      const [yr, wPart] = k.split('-W'); const wn = parseInt(wPart);
      const jan1 = new Date(parseInt(yr), 0, 1);
      const d = new Date(jan1.getTime() + (wn - 1) * 7 * 86400000);
      return d.toLocaleDateString('en-IN', { day:'numeric', month:'short' });
    }), labels: { ...baseOpts().xaxis.labels, rotate:-45, hideOverlappingLabels:true } },
    yaxis: { labels: { style:{colors:c.text,fontSize:'11px'} }, tickAmount:5 },
    colors: velData.map((v,i) => wkKeys[i]===_curWkKey ? c.accent : v>=3 ? c.amber : c.green),
    plotOptions: { bar: { columnWidth:'60%', distributed:true, borderRadius:3 } },
    legend: { show:false }, dataLabels: { enabled:false },
    annotations: { yaxis: [{ y:3, label:{text:'Overtrading threshold',style:{color:c.amber,fontSize:'11px',background:'transparent'}}, borderColor:c.amber, strokeDashArray:4 }] },
  }); vel.render(); analysisCharts.push(vel); } catch(e) { console.warn('chart-velocity failed', e); } });
  const velInsEl = document.getElementById('velocity-insight');
  if (velInsEl && wkKeys.length > 0) {
    const avgVel = (velData.reduce((s,v)=>s+v,0)/velData.length).toFixed(1);
    const maxVel = Math.max(...velData);
    const overWks = velData.filter(v=>v>=3).length;
    const curWkVal = wkMap[_curWkKey] || 0;

    // Performance comparison: high-velocity weeks vs normal weeks (on closed trades)
    const tradesByWk = {};
    closed.forEach(t => {
      if (!t.openDate) return;
      const d = parseDate(t.openDate); if (isNaN(d)) return;
      const jan1 = new Date(d.getFullYear(),0,1);
      const wk = Math.ceil((((d-jan1)/86400000)+jan1.getDay()+1)/7);
      const key = d.getFullYear()+'-W'+String(wk).padStart(2,'0');
      if (!tradesByWk[key]) tradesByWk[key] = [];
      tradesByWk[key].push(t);
    });
    const highWkTrades = [], normWkTrades = [];
    wkKeys.forEach((k,i) => {
      const trades = tradesByWk[k] || [];
      if (velData[i] >= 3) highWkTrades.push(...trades);
      else normWkTrades.push(...trades);
    });
    const avgPl = trades => trades.length ? trades.reduce((s,t)=>s+t.finalPlPct,0)/trades.length : null;
    const highAvg = avgPl(highWkTrades), normAvg = avgPl(normWkTrades);

    let velTxt = `Avg ${avgVel} entries/week · peak ${maxVel}`;
    if (curWkVal > 0) velTxt += ` · <strong style="color:var(--accent)">This week: ${curWkVal} so far</strong>`;

    if (highAvg !== null && normAvg !== null && highWkTrades.length >= 3) {
      const diff = highAvg - normAvg;
      if (diff < -0.5) {
        velTxt += `<br>⚠ High-entry weeks avg <strong style="color:var(--red)">${highAvg.toFixed(1)}%</strong> vs normal weeks <strong>${normAvg.toFixed(1)}%</strong> — busy weeks underperform. Possible overtrading.`;
      } else if (diff > 0.5) {
        velTxt += `<br>✅ High-entry weeks avg <strong style="color:var(--green)">${highAvg.toFixed(1)}%</strong> vs normal weeks <strong>${normAvg.toFixed(1)}%</strong> — spike weeks are catching real breakout clusters.`;
      } else {
        velTxt += `<br>High-entry weeks avg <strong>${highAvg.toFixed(1)}%</strong> vs normal <strong>${normAvg.toFixed(1)}%</strong> — no meaningful difference.`;
      }
    }
    velInsEl.innerHTML = velTxt;
  }

  // ── Monthly P&L (Analysis tab) ──
  const mMapA = {};
  closed.forEach(t => {
    if (!t.closeDate) return;
    const d = parseDate(t.closeDate); if (isNaN(d)) return;
    const key = d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0');
    mMapA[key] = (mMapA[key]||0) + t.finalPl;
  });
  const mNowKeyA = new Date().getFullYear()+'-'+String(new Date().getMonth()+1).padStart(2,'0');
  if (!mMapA[mNowKeyA]) mMapA[mNowKeyA] = 0;
  const mKeysA = Object.keys(mMapA).sort();
  const mDataA = mKeysA.map(k => Math.round(mMapA[k]));
  const totalOpenMTMA = open.reduce((s,t)=>s+(t.notionalPl||0),0);
  const mUnrealA = mKeysA.map(k => k === mNowKeyA ? Math.round(totalOpenMTMA) : null);
  if (mKeysA.length > 0) {
    const MNAMES_A = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
    const mCatsA = mKeysA.map(k => { const [y,m]=k.split('-'); return MNAMES_A[parseInt(m)-1]+' '+y.slice(2); });
    _chartQ(() => { try { const mpa = new ApexCharts(document.getElementById('chart-analysis-monthly'), {
      ...baseOpts(240), chart: { ...baseOpts(240).chart, type: 'bar', stacked: true },
      series: [{ name:'Realised ₹', data: mDataA }, { name:'Unrealised (open) ₹', data: mUnrealA }],
      xaxis: { ...baseOpts().xaxis, categories: mCatsA },
      yaxis: { labels: { style:{colors:c.text,fontSize:'11px'}, formatter: v=>(v>=0?'+':'')+v.toLocaleString('en-IN') } },
      colors: [function({ dataPointIndex }) { return mDataA[dataPointIndex] >= 0 ? c.green : c.red; }, 'rgba(99,179,237,0.85)'],
      plotOptions: { bar: { columnWidth:'60%', distributed:false, borderRadius:3 } },
      legend: { show: true, labels:{colors:c.text}, fontSize:'11px', position:'top', horizontalAlign:'right',
        markers:{ fillColors:[c.green, 'rgba(99,179,237,0.85)'] } },
      dataLabels: { enabled:false },
      annotations: { yaxis: [{ y:0, borderColor:c.text, strokeDashArray:2 }] },
      tooltip: { y: { formatter: v => v == null ? '—' : (v>=0?'+':'')+v.toLocaleString('en-IN') } },
    }); mpa.render(); analysisCharts.push(mpa); } catch(e) { console.warn('chart-analysis-monthly failed', e); } });
  }

  // ── MAE / MFE Analysis (simplified) ──
  const maeMfeTrades = closed.filter(t => t.mae > 0 || t.mfe > 0);
  const setTxt = (id, v) => { const el = document.getElementById(id); if (el) el.innerHTML = v; };
  if (maeMfeTrades.length >= 5) {
    const maeWinners = maeMfeTrades.filter(t => t.finalPlPct > 0);
    const maeLosers = maeMfeTrades.filter(t => t.finalPlPct < 0);
    const avg = (arr, fn) => arr.length ? arr.reduce((s,t)=>s+fn(t),0)/arr.length : 0;

    const avgMaeWin = avg(maeWinners, t => t.mae);
    const avgMaeLoss = avg(maeLosers, t => t.mae);
    setTxt('mae-win-val', avgMaeWin.toFixed(1) + '%');
    setTxt('mae-loss-val', avgMaeLoss.toFixed(1) + '%');
    const stopLo = Math.max(1, Math.floor(avgMaeWin + 1));
    const stopHi = Math.ceil(avgMaeWin + 3);
    setTxt('mae-plain', avgMaeWin < avgMaeLoss * 0.6
      ? `Winners barely dip before they take off. Losers hurt a lot more, a lot earlier.<br><br>` +
        `<strong>Action:</strong> Your winners almost never fall below <strong>${avgMaeWin.toFixed(1)}%</strong> from entry. Consider tightening your stop from the 7-day low to around <strong style="color:var(--green)">${stopLo}–${stopHi}%</strong> below entry instead — that would cut your losers (which dip ${avgMaeLoss.toFixed(0)}% on average) much sooner, without shaking you out of trades that were going to work anyway.`
      : `Winners and losers dip a similar amount early on — hard to tell them apart in the first few days, which is normal for breakout-style entries.<br><br>` +
        `<strong>Action:</strong> No clear early warning line here yet — keep using your 7-day-low/50-EMA stop as-is rather than tightening based on this alone.`);

    const avgMfeWin = avg(maeWinners, t => t.mfe);
    const avgFinalWin = avg(maeWinners, t => t.finalPlPct);
    const givebackPct = avgMfeWin > 0 ? (1 - avgFinalWin / avgMfeWin) * 100 : 0;
    const curPartialTrigger = (loadConfig().partialTrigger || 10);
    const suggestedTrigger = Math.max(5, Math.min(curPartialTrigger - 2, Math.round(avgMfeWin * 0.4)));
    setTxt('mfe-peak-val', '+' + avgMfeWin.toFixed(1) + '%');
    setTxt('mfe-kept-val', '+' + avgFinalWin.toFixed(1) + '%');
    setTxt('mfe-plain', `On average, your winners touched <strong>+${avgMfeWin.toFixed(1)}%</strong> at their best moment, but you walked away with <strong style="color:var(--green)">+${avgFinalWin.toFixed(1)}%</strong> — giving back about <strong style="color:${givebackPct > 50 ? 'var(--red)' : 'var(--amber)'}">${givebackPct.toFixed(0)}%</strong> of the peak gain.<br><br>` +
      (givebackPct > 50 && suggestedTrigger < curPartialTrigger
        ? `<strong>Action:</strong> You only exit when your 7-day-low/manual trail is hit, so this give-back is mostly happening between your peak and where the trail finally catches up. The lever you control is your <strong>partial-exit trigger</strong> (currently <strong>+${curPartialTrigger}%</strong>) — locking in 50% earlier, at around <strong style="color:var(--green)">+${suggestedTrigger}%</strong>, would bank more of the move before the pullback erases it. The trail still handles the remaining 50% as it does today.`
        : `<strong>Action:</strong> Your give-back is within a healthy range for a system that exits purely on the trailing stop — this is just the normal cost of letting winners run. No change needed.`));

    const ratio = avgMaeWin > 0 ? avgMfeWin / avgMaeWin : 0;
    const highRatioTrades = maeMfeTrades.filter(t => t.mae > 0 && (t.mfe / t.mae) >= 3);
    const lowRatioTrades = maeMfeTrades.filter(t => t.mae > 0 && (t.mfe / t.mae) < 3);
    const hrWR = highRatioTrades.length ? highRatioTrades.filter(t=>t.finalPlPct>0).length / highRatioTrades.length * 100 : 0;
    const lrWR = lowRatioTrades.length ? lowRatioTrades.filter(t=>t.finalPlPct>0).length / lowRatioTrades.length * 100 : 0;
    const goodSignal = hrWR > lrWR;
    setTxt('ratio-headline', goodSignal
      ? `<span style="color:var(--green)">Yes — early movers tend to win</span>`
      : `<span style="color:var(--amber)">Not a clear signal yet</span>`);
    setTxt('ratio-plain', `Trades that moved at least <strong>3× more in your favour than against you</strong> early on finished as winners <strong style="color:var(--green)">${hrWR.toFixed(0)}% of the time</strong> (n=${highRatioTrades.length}). Trades that didn't show that early strength only won <strong style="color:var(--red)">${lrWR.toFixed(0)}% of the time</strong> (n=${lowRatioTrades.length}).<br><br>` +
      `<strong>Action:</strong> ${goodSignal
        ? `If a new trade hasn't shown a 3× favourable-to-adverse move within its first few days, treat it as lower-confidence — don't add to it or increase size. If it has, you can hold with more conviction. Never use this to skip or delay your actual 7-day-low / 50-EMA stop.`
        : `Not enough of a gap yet to act on — keep sizing trades the same way regardless of early ratio, and re-check this once you have more closed trades.`}`);

    _chartQ(() => { try { const mfeFinalChart = new ApexCharts(document.getElementById('chart-mfe-vs-final'), {
      ...baseOpts(220), chart: { ...baseOpts(220).chart, type: 'bar' },
      series: [
        { name: 'Best Point Reached', data: [avgMfeWin, avg(maeLosers, t => t.mfe)] },
        { name: 'Where It Ended', data: [avgFinalWin, avg(maeLosers, t => t.finalPlPct)] },
      ],
      xaxis: { ...baseOpts().xaxis, categories: ['Winners', 'Losers'] },
      yaxis: { labels: { style:{colors:c.text,fontSize:'11px'}, formatter: v => v.toFixed(1) + '%' } },
      colors: [c.amber || '#f0b94d', c.green],
      plotOptions: { bar: { columnWidth: '50%', borderRadius: 3 } },
      legend: { show: true, labels: { colors: c.text }, fontSize: '11px' },
      dataLabels: { enabled: true, formatter: v => v.toFixed(1) + '%', style: { fontSize: '10px' } },
    }); mfeFinalChart.render(); analysisCharts.push(mfeFinalChart); } catch(e) { console.warn('chart-mfe-vs-final failed', e); } });

    const avgMfeLoss = avg(maeLosers, t => t.mfe);
    const wasGreenThreshold = 1;
    const losersWereGreen = maeLosers.filter(t => t.mfe >= wasGreenThreshold);
    const pctLosersWereGreen = maeLosers.length ? (losersWereGreen.length / maeLosers.length * 100) : 0;
    const winCapturePct = avgMfeWin > 0 ? (avgFinalWin / avgMfeWin * 100) : 0;
    setTxt('mfe-final-plain', `Winners kept <strong style="color:var(--green)">${winCapturePct.toFixed(0)}%</strong> of their best move (peak +${avgMfeWin.toFixed(1)}% → final +${avgFinalWin.toFixed(1)}%). ` +
      (pctLosersWereGreen > 0
        ? `<strong style="color:var(--amber)">${pctLosersWereGreen.toFixed(0)}%</strong> of your losing trades were actually green at some point — up to <strong>+${avgMfeLoss.toFixed(1)}%</strong> on average — before turning into a loss.<br><br>` +
          `<strong>Action:</strong> A trade that goes green and then reverses all the way to a loss is exactly what your <strong>HA Red on a profitable trade</strong> alert on the Dashboard is meant to catch. If you're seeing that alert fire and not acting on it, that's the gap — treat it as a serious signal to tighten the stop or exit, not just a watch-item.`
        : `None of your losing trades were ever green — they went straight down from entry, so this isn't a "letting a winner turn into a loser" problem, it's purely an entry-timing one (see the 7-day-low / stop distance above).`));
  } else {
    setTxt('mae-plain', 'Need at least 5 closed trades with MAE/MFE data.');
    setTxt('mfe-plain', 'Need at least 5 closed trades with MAE/MFE data.');
    setTxt('ratio-plain', 'Waiting on more MAE/MFE data.');
    setTxt('mfe-final-plain', 'Waiting on more MAE/MFE data.');
  }

  // ── TRADE MANAGEMENT ANALYSIS ──────────────────────
  const tmSet = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };

  const tmClosed = closed.filter(t => t.closeDate && t.finalPlPct !== undefined);
  const tmWinners = tmClosed.filter(t => t.finalPlPct > 0);
  const tmLosers = tmClosed.filter(t => t.finalPlPct < 0);

  // Init risk ₹ (col K = initRiskRs) vs actual loss ₹ (col AD = finalPl) — both in ₹ so apples-to-apples
  const withRisk = tmClosed.filter(t => t.initRiskRs && t.initRiskRs > 0);
  const avgInitRiskRs = withRisk.length > 0 ? withRisk.reduce((s,t) => s + t.initRiskRs, 0) / withRisk.length : 0;
  const avgActualLossRs = tmLosers.length > 0 ? tmLosers.reduce((s,t) => s + Math.abs(t.finalPl||0), 0) / tmLosers.length : 0;
  const slippageRs = avgActualLossRs - avgInitRiskRs;
  // Keep % for the breakeven analysis section
  const avgActualLoss = tmLosers.length > 0 ? tmLosers.reduce((s,t) => s + Math.abs(t.finalPlPct), 0) / tmLosers.length : 0;

  const sortedWinPct = [...tmWinners].map(t => t.finalPlPct).sort((a,b) => a - b);
  const medianWin = sortedWinPct.length > 0 ? sortedWinPct[Math.floor(sortedWinPct.length / 2)] : 0;

  const fmtRs2 = v => '₹' + Math.round(Math.abs(v)).toLocaleString('en-IN');
  // Avg invested ₹ per closed trade (position size, not risk ₹)
  const withInvested = tmClosed.filter(t => t.entryPrice && t.qty);
  const avgInvested = withInvested.length > 0
    ? withInvested.reduce((s,t) => s + (t.entryPrice||0) * (t.qty||0), 0) / withInvested.length : 0;
  tmSet('tm-avg-risk', avgInvested > 0 ? fmtRs2(avgInvested) : (avgInitRiskRs > 0 ? fmtRs2(avgInitRiskRs) : '—'));
  tmSet('tm-avg-risk-sub', avgInvested > 0 ? 'avg capital per trade (entry × qty)' : 'avg init risk ₹ per trade');
  tmSet('tm-avg-loss', avgActualLossRs > 0 ? fmtRs2(avgActualLossRs) : '—');
  tmSet('tm-avg-loss-sub', `avg ₹ lost · ${tmLosers.length} losing trades`);

  // Loss vs winner ratio (avg loss% / avg win%) — SST target < 0.5
  const avgWinPctTm  = tmWinners.length > 0 ? tmWinners.reduce((s,t) => s + (t.finalPlPct||0), 0) / tmWinners.length : 0;
  const avgLossPctTm = avgActualLoss;
  const lossWinRatio = avgWinPctTm > 0 ? avgLossPctTm / avgWinPctTm : 0;
  const slippageEl = document.getElementById('tm-slippage');
  if (slippageEl) {
    slippageEl.textContent = lossWinRatio > 0 ? lossWinRatio.toFixed(2) + '×' : '—';
    slippageEl.style.color = lossWinRatio <= 0.5 ? 'var(--green)' : lossWinRatio <= 0.8 ? 'var(--amber)' : 'var(--red)';
  }
  tmSet('tm-slippage-sub', lossWinRatio > 0
    ? `${avgLossPctTm.toFixed(1)}% avg loss ÷ ${avgWinPctTm.toFixed(1)}% avg win${lossWinRatio <= 0.5 ? ' ✓' : ''}`
    : 'Need both wins and losses');
  tmSet('tm-median-win', medianWin > 0 ? '+' + medianWin.toFixed(2) + '%' : '—');

  // ── Profit Taking Analysis — uses BE_TRIGGER and PARTIAL_TRIGGER from Config ──
  const beInsightEl = document.getElementById('tm-be-insight');
  if (beInsightEl && tmWinners.length > 0) {
    const above5  = tmWinners.filter(t => t.finalPlPct >= BE_TRIGGER).length;
    const above10 = tmWinners.filter(t => t.finalPlPct >= PARTIAL_TRIGGER).length;
    const above15 = tmWinners.filter(t => t.finalPlPct >= 15).length;
    const below5  = tmWinners.filter(t => t.finalPlPct < BE_TRIGGER).length;
    const p5  = (above5  / tmWinners.length * 100).toFixed(0);
    const p10 = (above10 / tmWinners.length * 100).toFixed(0);
    const p15 = (above15 / tmWinners.length * 100).toFixed(0);

    // R-multiple of winners in ₹ terms (1R = initRiskRs)
    const rMults = tmWinners.filter(t => (t.initRiskRs||0) > 0).map(t => (t.finalPl||0) / t.initRiskRs);
    const avgR = rMults.length > 0 ? (rMults.reduce((s,v)=>s+v,0)/rMults.length) : 0;
    const maxR = rMults.length > 0 ? Math.max(...rMults) : 0;
    const rGt3 = rMults.filter(v=>v>=3).length;
    const rGt5 = rMults.filter(v=>v>=5).length;

    // Open position R-multiples (unrealised, using notionalPl from col Y)
    const openRMults = open.filter(t => (t.initRiskRs||0) > 0 && (t.notionalPl||0) !== 0)
      .map(t => ({ stock: t.stock, r: (t.notionalPl||0) / t.initRiskRs }));
    const openWinR = openRMults.filter(o => o.r > 0);
    const openAvgR = openWinR.length > 0 ? openWinR.reduce((s,o)=>s+o.r,0)/openWinR.length : 0;
    const openMaxR = openWinR.length > 0 ? Math.max(...openWinR.map(o=>o.r)) : 0;
    const openGt3 = openWinR.filter(o=>o.r>=3).length;
    const openGt5 = openWinR.filter(o=>o.r>=5).length;
    const openGt10 = openWinR.filter(o=>o.r>=10).length;

    // Losers R-multiple
    const lossRMults = tmLosers.filter(t => (t.initRiskRs||0) > 0).map(t => Math.abs((t.finalPl||0) / t.initRiskRs));
    const avgLossR = lossRMults.length > 0 ? (lossRMults.reduce((s,v)=>s+v,0)/lossRMults.length) : 0;

    // ── Trigger analysis: cost of each BE trigger level ──
    // "Cost" = winner that closes BELOW the trigger — it never reached the trigger, so the BE rule
    // never fired on it. It's unaffected. But it means our sample of "saved" trades is limited to
    // losers that briefly went above the trigger (we don't have MFE, so we show what we can).
    // Key insight: if two triggers have the SAME cost (same # winners below), use the LOWER one —
    // earlier protection for free.
    const candidates = [2, 3, 4, 5, 6, 7, 8, 10];
    const triggerAnalysis = candidates.map(T => {
      const below = tmWinners.filter(t => t.finalPlPct < T).length;
      return { T, below, rate: below / tmWinners.length * 100 };
    });
    const currentA = triggerAnalysis.find(a => a.T === BE_TRIGGER) || triggerAnalysis.find(a => a.T === 5);
    // Optimal = lowest T that doesn't add more winners being cut than the minimum seen
    const minBelow = Math.min(...triggerAnalysis.map(a => a.below));
    const optimal = triggerAnalysis.find(a => a.below === minBelow); // lowest trigger with fewest winners affected

    let beText = '';

    // ── Winner size distribution buckets ──
    const wBuckets = [
      { label:'0–2%',  count: tmWinners.filter(t=>t.finalPlPct>=0  && t.finalPlPct<2).length },
      { label:'2–5%',  count: tmWinners.filter(t=>t.finalPlPct>=2  && t.finalPlPct<5).length },
      { label:'5–10%', count: tmWinners.filter(t=>t.finalPlPct>=5  && t.finalPlPct<10).length },
      { label:'10–20%',count: tmWinners.filter(t=>t.finalPlPct>=10 && t.finalPlPct<20).length },
      { label:'20%+',  count: tmWinners.filter(t=>t.finalPlPct>=20).length },
    ];

    beText += `<strong>Where your ${tmWinners.length} winners actually close:</strong><br>`;
    beText += `<span style="font-size:12px;line-height:1.9">`;
    wBuckets.forEach(b => {
      if (b.count === 0) return;
      const bar = '█'.repeat(Math.round(b.count / tmWinners.length * 20));
      const pct = (b.count / tmWinners.length * 100).toFixed(0);
      beText += `&nbsp;&nbsp;<span style="font-family:monospace">${b.label.padEnd(7,' ')}</span> ${bar} ${b.count} trade${b.count!==1?'s':''} (${pct}%)<br>`;
    });
    beText += `</span><br>`;

    // ── BE trigger recommendation ──
    beText += `<strong>Should you move stop to breakeven earlier than +${BE_TRIGGER}%?</strong><br>`;
    beText += `<span style="font-size:12px;line-height:1.9">`;
    triggerAnalysis.forEach(a => {
      const isCurrent = a.T === BE_TRIGGER;
      const isOptimal = a.T === optimal.T;
      const prevA = triggerAnalysis[triggerAnalysis.indexOf(a) - 1];
      const addedCost = prevA ? a.below - prevA.below : a.below;
      const rateColor = a.rate < 15 ? 'var(--green)' : a.rate < 30 ? 'var(--amber)' : 'var(--red)';
      const costStr = addedCost > 0
        ? ` +${addedCost} extra winner${addedCost!==1?'s':''} affected`
        : ` no extra cost vs +${prevA ? prevA.T : 0}%`;
      const tag = isOptimal && isCurrent ? ' ✅ current & optimal'
        : isOptimal ? ' ← <strong style="color:var(--green)">move here — earlier protection, no extra cost</strong>'
        : isCurrent ? ' ← current'
        : '';
      beText += `&nbsp;&nbsp;<strong>+${a.T}%</strong>: ${a.below} winner${a.below!==1?'s':''} close below this (${a.rate.toFixed(0)}% cost)${tag}<br>`;
    });
    beText += `</span>`;

    // Verdict
    if (optimal.T < 5) {
      beText += `<br>💡 <strong>Verdict: Move your BE stop trigger from +${BE_TRIGGER}% to +${optimal.T}%.</strong> `;
      beText += `The number of winners affected is the same (${optimal.below}) — those small winners never reach +${BE_TRIGGER}% anyway so your current rule doesn't help OR hurt them. `;
      beText += `But at +${optimal.T}% you move the stop to breakeven <em>earlier</em>, which means more of your eventual losers (that briefly went to +${optimal.T}%) would be exited at 0% instead of a loss. That's free protection.`;
    } else if (optimal.T === BE_TRIGGER) {
      beText += `<br>✅ <strong>Verdict: Your +${BE_TRIGGER}% BE trigger is already optimal.</strong> `;
      beText += `A tighter trigger would start cutting more winners short with no benefit.`;
    } else {
      beText += `<br>⚠️ <strong>Verdict: Your winners are short — even a low trigger cuts many short.</strong> `;
      beText += `Focus on finding setups that run farther before tightening the BE stop rule. Add MFE column to know definitively.`;
    }

    // ── Section 2: R-multiple framing ──
    if (rMults.length >= 3) {
      beText += `<br><br><strong>R-Multiple analysis (1R = your planned ₹ risk per trade)</strong><br>`;

      // Closed winners
      beText += `<span style="font-size:12px;line-height:1.9">`;
      beText += `📕 <strong>Closed winners:</strong> avg <strong>${avgR.toFixed(1)}R</strong> · best <strong>${maxR.toFixed(1)}R</strong> · ${rGt3} trade${rGt3!==1?'s':''} &gt;3R · ${rGt5} &gt;5R<br>`;

      // Open positions (the real picture for a momentum system)
      if (openWinR.length > 0) {
        beText += `📗 <strong>Open positions (unrealised, live):</strong> avg <strong>${openAvgR.toFixed(1)}R</strong> · best <strong>${openMaxR.toFixed(1)}R</strong> · ${openGt3} &gt;3R · ${openGt5} &gt;5R · ${openGt10} &gt;10R<br>`;
        const topOpen = [...openWinR].sort((a,b)=>b.r-a.r).slice(0,3).map(o=>`${o.stock} ${o.r.toFixed(1)}R`).join(' · ');
        if (topOpen) beText += `&nbsp;&nbsp;Top runners: <em>${topOpen}</em><br>`;
        beText += `⚡ <em style="color:var(--amber)">Closed R looks low because your big winners are still running open. This is correct momentum-system behaviour.</em><br>`;
      }
      beText += `</span>`;

      // Win:loss ratio based on closed (honest) + note
      if (avgLossR > 0) {
        const ratio = avgR / (avgLossR || 1);
        const ratioWithOpen = openWinR.length > 0
          ? ((rMults.reduce((s,v)=>s+v,0) + openWinR.reduce((s,o)=>s+o.r,0)) / (rMults.length + openWinR.length)) / avgLossR
          : ratio;
        beText += `<br>Closed win:loss R-ratio: <strong>${ratio.toFixed(1)}:1</strong>`;
        if (openWinR.length > 0) beText += ` · Combined (incl. open): <strong style="color:var(--green)">${ratioWithOpen.toFixed(1)}:1</strong>`;
        if (ratioWithOpen >= 2) {
          beText += `<br>✅ <strong>Combined R-ratio above 2:1 — solid edge.</strong> Your system is working: small closed losses, big open runners.`;
        } else if (ratio < 1 && openWinR.length > 0) {
          beText += `<br>⚠️ Closed-only ratio looks weak, but open positions lift it significantly. Let the runners run.`;
        } else if (ratio >= 1) {
          beText += ` — you need a win rate above ${(1/(1+ratio)*100).toFixed(0)}% to break even on closed trades alone.`;
        }
      }
    }

    // ── Section 3: Stop discipline ──
    if (slippageRs > 500) {
      beText += `<br><br>📌 <strong>Stop slippage:</strong> actual losses average ₹${Math.round(slippageRs).toLocaleString('en-IN')} over planned ₹ risk. Check for gap-downs or stops held past trigger price.`;
    } else if (slippageRs <= 0) {
      beText += `<br><br>✅ <strong>Stop discipline is solid</strong> — actual ₹ losses are at or within your planned ₹ risk. Clean execution.`;
    } else {
      beText += `<br><br>⚠️ <strong>Minor slippage:</strong> ₹${Math.round(slippageRs).toLocaleString('en-IN')} over planned per stop — acceptable but worth watching.`;
    }

    beInsightEl.innerHTML = beText;
  } else if (beInsightEl) {
    beInsightEl.textContent = 'Not enough closed trades to compute breakeven stop analysis.';
  }


  // ── ₹ Risk per Trade Distribution (col K = initRiskRs) ──
  // Since ₹ risk is fixed at ~₹1K, this chart shows whether you're actually consistent.
  // Buckets centred around ₹1,000 — drift above or below is a sizing discipline issue.
  const withRiskRsOnly = tmClosed.filter(t => (t.initRiskRs||0) > 0);
  const rsStep = 500;
  const rsBuckets = {'<₹500':0,'₹500–1K':0,'₹1K–1.5K':0,'₹1.5K–2K':0,'₹2K–3K':0,'>₹3K':0};
  withRiskRsOnly.forEach(t => {
    const r = t.initRiskRs;
    if (r < 500)        rsBuckets['<₹500']++;
    else if (r < 1000)  rsBuckets['₹500–1K']++;
    else if (r < 1500)  rsBuckets['₹1K–1.5K']++;
    else if (r < 2000)  rsBuckets['₹1.5K–2K']++;
    else if (r < 3000)  rsBuckets['₹2K–3K']++;
    else                rsBuckets['>₹3K']++;
  });
  const rsKeys = Object.keys(rsBuckets);
  const rsData = rsKeys.map(k => rsBuckets[k]);
  // Green = the ₹1K band, amber = adjacent, red = far out
  const rsColors = [c.red, c.amber, c.green, c.amber, c.red, c.red];
  const riskDistEl = document.getElementById('chart-tm-risk-dist');
  if (riskDistEl && withRiskRsOnly.length > 0) {
    _chartQ(() => { try { const rdChart = new ApexCharts(riskDistEl, {
      ...baseOpts(220), chart: { ...baseOpts(220).chart, type: 'bar' },
      series: [{ name: 'Trades', data: rsData }],
      xaxis: { ...baseOpts().xaxis, categories: rsKeys },
      yaxis: { labels: { style:{colors:c.text,fontSize:'11px'} }, title: { text:'# trades', style:{color:c.text,fontSize:'10px'} } },
      colors: rsColors,
      plotOptions: { bar: { columnWidth:'65%', distributed:true, borderRadius:3 } },
      legend: { show:false },
      dataLabels: { enabled: true, formatter: v => v > 0 ? v : '', style:{fontSize:'11px',colors:[c.text]} },
      annotations: { xaxis: [{ x: '₹1K–1.5K', borderColor: c.green, label: { text: 'Target zone', style:{color:c.green,fontSize:'10px',background:'transparent'}, position:'top', orientation:'horizontal' } }] },
      tooltip: { ...baseOpts().tooltip, y: { formatter: (v, {dataPointIndex}) => {
        const pct = withRiskRsOnly.length > 0 ? (v / withRiskRsOnly.length * 100).toFixed(0) : 0;
        return v + ' trade' + (v!==1?'s':'') + ' (' + pct + '%)';
      }}},
    }); rdChart.render(); analysisCharts.push(rdChart); } catch(e) { console.warn('chart-tm-risk-dist failed', e); } });
    // Dynamic insight
    const rsInsEl = document.createElement('div');
    rsInsEl.style.cssText = 'margin-top:8px;font-size:12px;color:var(--text-muted);line-height:1.8';
    const onTarget = (rsBuckets['₹500–1K'] + rsBuckets['₹1K–1.5K']);
    const onTargetPct = withRiskRsOnly.length > 0 ? (onTarget / withRiskRsOnly.length * 100).toFixed(0) : 0;
    const overRisked = rsBuckets['₹2K–3K'] + rsBuckets['>₹3K'];
    const underRisked = rsBuckets['<₹500'];
    let rsIns = `<strong>${onTargetPct}%</strong> of trades within ₹500–1.5K range`;
    if (overRisked > 0) rsIns += ` · ⚠️ ${overRisked} trade${overRisked!==1?'s':''} risked &gt;₹2K — oversized`;
    if (underRisked > 0) rsIns += ` · ⚠️ ${underRisked} trade${underRisked!==1?'s':''} risked &lt;₹500 — undersized (lost conviction?)`;
    if (parseInt(onTargetPct) >= 80) rsIns += ` · ✅ Consistent position sizing`;
    rsInsEl.innerHTML = rsIns;
    riskDistEl.parentElement.appendChild(rsInsEl);
  }

  // ── Win Rate by Risk Bucket ──
  // ── Winner vs Loser Hold Duration (grouped bar) ──
  // SST: losers are held until recovery — longer loser hold time is normal and expected.
  // Low WR on short holds may mean early GTT SL triggered before move developed — review.
  const holdBkts = ['1–7d','8–14d','15–30d','31–60d','60d+'];
  const holdBktFn = age => age <= 7 ? '1–7d' : age <= 14 ? '8–14d' : age <= 30 ? '15–30d' : age <= 60 ? '31–60d' : '60d+';
  const holdWinCounts = Object.fromEntries(holdBkts.map(k=>[k,0]));
  const holdLossCounts = Object.fromEntries(holdBkts.map(k=>[k,0]));
  tmClosed.filter(t => parseInt(t.age||0) > 0).forEach(t => {
    const b = holdBktFn(parseInt(t.age)||0);
    if (t.finalPlPct > 0) holdWinCounts[b]++; else holdLossCounts[b]++;
  });
  const avgWinHold = tmWinners.filter(t=>parseInt(t.age||0)>0).reduce((s,t)=>s+parseInt(t.age),0) / (tmWinners.filter(t=>parseInt(t.age||0)>0).length||1);
  const avgLossHold = tmLosers.filter(t=>parseInt(t.age||0)>0).reduce((s,t)=>s+parseInt(t.age),0) / (tmLosers.filter(t=>parseInt(t.age||0)>0).length||1);
  const wrByRiskEl = document.getElementById('chart-tm-wr-by-risk');
  if (wrByRiskEl && tmClosed.length > 0) {
    _chartQ(() => { try { const holdChart = new ApexCharts(wrByRiskEl, {
      ...baseOpts(220), chart: { ...baseOpts(220).chart, type: 'bar' },
      series: [
        { name: 'Winners', data: holdBkts.map(k => holdWinCounts[k]) },
        { name: 'Losers',  data: holdBkts.map(k => holdLossCounts[k]) },
      ],
      xaxis: { ...baseOpts().xaxis, categories: holdBkts },
      yaxis: { labels: { style:{colors:c.text,fontSize:'11px'} }, title:{text:'# trades',style:{color:c.text,fontSize:'10px'}} },
      colors: [c.green, c.red],
      plotOptions: { bar: { columnWidth:'60%', borderRadius:3 } },
      legend: { show:true, position:'top', fontSize:'11px', labels:{colors:c.text} },
      dataLabels: { enabled:false },
      tooltip: { ...baseOpts().tooltip },
    }); holdChart.render(); analysisCharts.push(holdChart); } catch(e) { console.warn('chart-tm-wr-by-risk failed', e); } });

    // Dynamic insight
    const holdInsEl = document.createElement('div');
    holdInsEl.style.cssText = 'margin-top:8px;font-size:12px;color:var(--text-muted);line-height:1.8';
    const ratio = avgLossHold > 0 ? avgWinHold / avgLossHold : 0;
    let holdIns = `Avg winner held <strong>${Math.round(avgWinHold)} days</strong> · avg loser held <strong>${Math.round(avgLossHold)} days</strong>`;
    if (ratio >= 2) {
      holdIns += `<br>✅ <strong>Winners held ${ratio.toFixed(1)}× longer than losers</strong> — you're running profits and cutting losses fast. Classic momentum execution.`;
    } else if (ratio >= 1.2) {
      holdIns += `<br>⚠️ Winners held ${ratio.toFixed(1)}× longer than losers — some room to let winners run further.`;
    } else if (ratio < 1) {
      holdIns += `<br>🚨 <strong>Losers held longer than winners</strong> — you're holding losses and cutting profits. This destroys the system edge.`;
    }
    // Check if long-held losers exist (held past 30d and still lost — should have been cut)
    const longLosses = tmLosers.filter(t => (parseInt(t.age)||0) > 30).length;
    if (longLosses > 0) holdIns += `<br>⚠️ ${longLosses} loser${longLosses!==1?'s':''} held &gt;30 days before closing — stop not honoured or position averaged down.`;
    holdInsEl.innerHTML = holdIns;
    wrByRiskEl.parentElement.appendChild(holdInsEl);
  }

  // ── Winner Size Distribution ──
  // NOTE: only closed winners. Open positions (your big runners) are excluded — see note below.
  const winBuckets = {'0–2%':0,'2–5%':0,'5–10%':0,'10–15%':0,'15–20%':0,'>20%':0};
  tmWinners.forEach(t => {
    const p = t.finalPlPct;
    if (p < 2)       winBuckets['0–2%']++;
    else if (p < 5)  winBuckets['2–5%']++;
    else if (p < 10) winBuckets['5–10%']++;
    else if (p < 15) winBuckets['10–15%']++;
    else if (p < 20) winBuckets['15–20%']++;
    else             winBuckets['>20%']++;
  });
  const winKeys = Object.keys(winBuckets);
  const winData = winKeys.map(k => winBuckets[k]);
  const winDistEl = document.getElementById('chart-tm-winner-dist');
  if (winDistEl && tmWinners.length > 0) {
    _chartQ(() => { try { const wdChart = new ApexCharts(winDistEl, {
      ...baseOpts(220), chart: { ...baseOpts(220).chart, type: 'bar' },
      series: [{ name: 'Winners', data: winData }],
      xaxis: { ...baseOpts().xaxis, categories: winKeys },
      yaxis: { labels: { style:{colors:c.text,fontSize:'11px'} }, title: { text:'# closed winners', style:{color:c.text,fontSize:'10px'} } },
      colors: winData.map((_, i) => {
        const intensity = ['rgba(52,199,89,0.35)','rgba(52,199,89,0.5)','rgba(52,199,89,0.65)','rgba(52,199,89,0.8)','var(--green)','var(--green)'];
        return intensity[i] || c.green;
      }),
      plotOptions: { bar: { columnWidth:'65%', distributed:true, borderRadius:3 } },
      legend: { show:false },
      dataLabels: { enabled: true, formatter: v => v > 0 ? v : '', style:{fontSize:'11px',colors:['#fff']} },
      annotations: {
        xaxis: [
          { x: winKeys.find(k=>{ const lo=parseFloat(k); return BE_TRIGGER>=lo && BE_TRIGGER<(parseFloat(k.split('–')[1])||999); }) || winKeys[2], borderColor: c.accent, strokeDashArray: 4, label: { text: `↑ BE stop (+${BE_TRIGGER}%)`, style:{color:c.accent,fontSize:'10px',background:'transparent'}, orientation:'horizontal', position:'top' } },
          { x: winKeys.find(k=>{ const lo=parseFloat(k); return PARTIAL_TRIGGER>=lo && PARTIAL_TRIGGER<(parseFloat(k.split('–')[1])||999); }) || winKeys[3], borderColor: c.amber, strokeDashArray: 4, label: { text: `↑ Partial (+${PARTIAL_TRIGGER}%)`, style:{color:c.amber,fontSize:'10px',background:'transparent'}, orientation:'horizontal', position:'top' } },
        ],
      },
      tooltip: { ...baseOpts().tooltip, y: { formatter: (v, {dataPointIndex}) => {
        const pct = tmWinners.length > 0 ? (v / tmWinners.length * 100).toFixed(0) : 0;
        return v + ' trade' + (v!==1?'s':'') + ' (' + pct + '% of closed winners)';
      }}},
    }); wdChart.render(); analysisCharts.push(wdChart); } catch(e) { console.warn('chart-tm-winner-dist failed', e); } });

    // Dynamic insight
    const winInsEl = document.createElement('div');
    winInsEl.style.cssText = 'margin-top:8px;font-size:12px;color:var(--text-muted);line-height:1.8';
    const avgWin = tmWinners.reduce((s,t)=>s+t.finalPlPct,0)/tmWinners.length;
    const hitsPartial = tmWinners.filter(t=>t.finalPlPct>=PARTIAL_TRIGGER).length;
    const hitsBE = tmWinners.filter(t=>t.finalPlPct>=BE_TRIGGER).length;
    const smallWins = tmWinners.filter(t=>t.finalPlPct<BE_TRIGGER).length;
    let winIns = `Avg closed winner: <strong>+${avgWin.toFixed(1)}%</strong> · ${hitsBE} of ${tmWinners.length} (${(hitsBE/tmWinners.length*100).toFixed(0)}%) reached +${BE_TRIGGER}% target · ${hitsPartial} (${(hitsPartial/tmWinners.length*100).toFixed(0)}%) cleared lock-in zone`;
    if (smallWins > 0) winIns += `<br>⚡ ${smallWins} winner${smallWins!==1?'s':''} close below +${BE_TRIGGER}% — these are never touched by your BE stop rule (they exit before the rule fires)`;
    // Open positions note
    if (open.length > 0) {
      const openWins = open.filter(t=>(t.plPct||0)>0);
      if (openWins.length > 0) {
        const avgOpenPl = openWins.reduce((s,t)=>s+(t.plPct||0),0)/openWins.length;
        winIns += `<br>📗 <strong>${openWins.length} open positions averaging +${avgOpenPl.toFixed(1)}% unrealised</strong> — these are your real winners, not yet in this chart`;
      }
    }
    winInsEl.innerHTML = winIns;
    winDistEl.parentElement.appendChild(winInsEl);
  }

  // ── Loss Size Distribution ──
  const lossBuckets = {'0–1%':0,'1–2%':0,'2–3%':0,'3–5%':0,'5–8%':0,'>8%':0};
  tmLosers.forEach(t => {
    const p = Math.abs(t.finalPlPct);
    if (p < 1) lossBuckets['0–1%']++;
    else if (p < 2) lossBuckets['1–2%']++;
    else if (p < 3) lossBuckets['2–3%']++;
    else if (p < 5) lossBuckets['3–5%']++;
    else if (p < 8) lossBuckets['5–8%']++;
    else lossBuckets['>8%']++;
  });
  const lossKeys = Object.keys(lossBuckets);
  const lossData = lossKeys.map(k => lossBuckets[k]);
  const lossDistEl = document.getElementById('chart-tm-loss-dist');
  if (lossDistEl && tmLosers.length > 0) {
    _chartQ(() => { try { const ldChart = new ApexCharts(lossDistEl, {
      ...baseOpts(220), chart: { ...baseOpts(220).chart, type: 'bar' },
      series: [{ name: 'Losses', data: lossData }],
      xaxis: { ...baseOpts().xaxis, categories: lossKeys },
      yaxis: { labels: { style:{colors:c.text,fontSize:'11px'} }, title: { text:'# losses', style:{color:c.text,fontSize:'10px'} } },
      colors: lossData.map((_, i) => {
        const intensity = ['rgba(255,69,58,0.35)','rgba(255,69,58,0.5)','rgba(255,69,58,0.65)','rgba(255,69,58,0.8)','var(--red)','var(--red)'];
        return intensity[i] || c.red;
      }),
      plotOptions: { bar: { columnWidth:'65%', distributed:true, borderRadius:3 } },
      legend: { show:false },
      dataLabels: { enabled: true, formatter: v => v > 0 ? v : '', style:{fontSize:'11px',colors:['#fff']} },
      annotations: {
        xaxis: avgActualLoss > 0 ? [{
          x: avgActualLoss < 1 ? '0–1%' : avgActualLoss < 2 ? '1–2%' : avgActualLoss < 3 ? '2–3%' : avgActualLoss < 5 ? '3–5%' : avgActualLoss < 8 ? '5–8%' : '>8%',
          borderColor: c.amber, strokeDashArray: 4,
          label: { text: 'Avg loss ' + avgActualLoss.toFixed(1) + '%', style:{color:c.amber,fontSize:'10px',background:'transparent'}, orientation:'horizontal', position:'top' }
        }] : [],
      },
      tooltip: { ...baseOpts().tooltip, y: { formatter: (v, {dataPointIndex}) => {
        const pct = tmLosers.length > 0 ? (v / tmLosers.length * 100).toFixed(0) : 0;
        return v + ' trade' + (v!==1?'s':'') + ' (' + pct + '% of losses)';
      }}},
    }); ldChart.render(); analysisCharts.push(ldChart); } catch(e) { console.warn('chart-tm-loss-dist failed', e); } });

    // Loss dist insight text
    const lossInsEl = document.getElementById('loss-dist-insight');
    if (lossInsEl) {
      const outsized = tmLosers.filter(t => Math.abs(t.finalPlPct) >= 5).length;
      const outsizedPct = tmLosers.length > 0 ? (outsized / tmLosers.length * 100).toFixed(0) : 0;
      const slippageRsSign = slippageRs >= 0 ? '+' : '';
      let lossIns = `Avg actual loss: <strong>${avgActualLoss.toFixed(1)}%</strong> of position`;
      if (avgInitRiskRs > 0) {
        lossIns += ` · ₹ slippage vs init risk: <strong style="color:${slippageRs > 200 ? 'var(--red)' : 'var(--text-secondary)'}">${slippageRsSign}₹${Math.abs(slippageRs).toFixed(0)}</strong>`;
      }
      if (outsized > 0) {
        lossIns += ` · <span style="color:var(--red)">${outsized} loss${outsized>1?'es':''} (${outsizedPct}%) ≥5% — review discipline</span>`;
      } else {
        lossIns += ` · <span style="color:var(--green)">No outsized losses (≥5%) — clean</span>`;
      }
      lossInsEl.innerHTML = lossIns;
    }
  }

  // ── Stock Leaderboard ──
  window._stockLeaderData = buildStockLeaderData(open, closed);
  window._stockLeaderSort = 'pl';
  renderStockLeader('pl');

  // ── Edge Diagnostics ──────────────────────────────────
  try {
    // Use ₹ amounts (finalPl / initRiskRs) for R — same as existing perf tab
    // initRiskPct is % of capital; finalPlPct is % of position — different denominators, never divide them
    const edgeClosed = closed.filter(t => t.finalPl !== undefined && t.initRiskRs && t.initRiskRs > 0);

    const rTrades = edgeClosed.map(t => ({ ...t, r: parseFloat((t.finalPl / t.initRiskRs).toFixed(2)) }));

    // ── 1. R-Multiple Distribution ──
    if (rTrades.length >= 3) {
      const buckets = { '≤-2R': 0, '-2 to -1R': 0, '-1 to 0R': 0, '0 to +1R': 0, '+1 to +2R': 0, '+2 to +3R': 0, '+3 to +5R': 0, '>+5R': 0 };
      rTrades.forEach(t => {
        if (t.r <= -2)       buckets['≤-2R']++;
        else if (t.r < -1)   buckets['-2 to -1R']++;
        else if (t.r < 0)    buckets['-1 to 0R']++;
        else if (t.r < 1)    buckets['0 to +1R']++;
        else if (t.r < 2)    buckets['+1 to +2R']++;
        else if (t.r < 3)    buckets['+2 to +3R']++;
        else if (t.r < 5)    buckets['+3 to +5R']++;
        else                 buckets['>+5R']++;
      });
      const rKeys = Object.keys(buckets);
      const rVals = rKeys.map(k => buckets[k]);
      const rColors = rKeys.map(k => k.startsWith('≤') || k.startsWith('-') ? c.red : k === '0 to +1R' ? c.amber : c.green);
      const avgR = rTrades.reduce((s, t) => s + t.r, 0) / rTrades.length;
      _chartQ(() => { try { const rDist = new ApexCharts(document.getElementById('chart-r-dist'), {
        ...baseOpts(220), chart: { ...baseOpts(220).chart, type: 'bar' },
        series: [{ name: 'Trades', data: rVals }],
        xaxis: { ...baseOpts().xaxis, categories: rKeys },
        yaxis: { labels: { style: { colors: c.text, fontSize: '11px' } }, title: { text: '# trades', style: { color: c.text, fontSize: '10px' } } },
        colors: rColors,
        plotOptions: { bar: { columnWidth: '70%', distributed: true, borderRadius: 3 } },
        legend: { show: false },
        dataLabels: { enabled: true, formatter: v => v > 0 ? v : '', style: { fontSize: '11px', colors: ['#fff'] } },
        annotations: { xaxis: [{ x: avgR < -1 ? '≤-2R' : avgR < 0 ? '-1 to 0R' : avgR < 1 ? '0 to +1R' : '+1 to +2R', borderColor: c.amber, strokeDashArray: 4, label: { text: 'Avg ' + avgR.toFixed(2) + 'R', style: { color: c.amber, fontSize: '10px', background: 'transparent' }, orientation: 'horizontal', position: 'top' } }] },
      }); rDist.render(); analysisCharts.push(rDist); } catch(e) { console.warn('chart-r-dist failed', e); } });

      const bigWinners = rTrades.filter(t => t.r >= 3).length;
      const outsizedLoss = rTrades.filter(t => t.r <= -2).length;
      const rDistEl = document.getElementById('r-dist-insight');
      if (rDistEl) rDistEl.innerHTML = `Avg R: <strong style="color:${avgR >= 0 ? 'var(--green)' : 'var(--red)'}">` + (avgR >= 0 ? '+' : '') + avgR.toFixed(2) + 'R</strong> · ' +
        `Big winners (≥+3R): <strong style="color:var(--green)">${bigWinners}</strong> · ` +
        `Outsized losses (≤-2R): <strong style="color:${outsizedLoss > 0 ? 'var(--red)' : 'var(--green)'}">${outsizedLoss}</strong>` +
        (outsizedLoss > 0 ? ' — review these for discipline issues (stop moved, missed exit)' : ' — losses staying controlled');
    }

    // ── 2. Rolling Profit Factor (last 20 trades) ──
    if (edgeClosed.length >= 5) {
      const sortedPF = [...edgeClosed].sort((a, b) => parseDate(a.closeDate) - parseDate(b.closeDate));
      const window20 = 20;
      const pfPoints = [];
      for (let i = window20 - 1; i < sortedPF.length; i++) {
        const slice = sortedPF.slice(i - window20 + 1, i + 1);
        const grossWin = slice.filter(t => t.finalPl > 0).reduce((s, t) => s + t.finalPl, 0);
        const grossLoss = Math.abs(slice.filter(t => t.finalPl < 0).reduce((s, t) => s + t.finalPl, 0));
        pfPoints.push({ x: i + 1, y: grossLoss > 0 ? parseFloat((grossWin / grossLoss).toFixed(2)) : null });
      }
      const pfLatest = pfPoints.length ? pfPoints[pfPoints.length - 1].y : null;
      const pfColor = pfLatest !== null ? (pfLatest >= 1.5 ? c.green : pfLatest >= 1 ? c.amber : c.red) : c.text;
      _chartQ(() => { try { const pfChart = new ApexCharts(document.getElementById('chart-rolling-pf'), {
        ...baseOpts(220), chart: { ...baseOpts(220).chart, type: 'line' },
        series: [{ name: 'PF (20)', data: pfPoints }],
        xaxis: { ...baseOpts().xaxis, type: 'numeric', title: { text: 'Trade #', style: { color: c.text } }, tickAmount: 8, labels: { style: { colors: c.text, fontSize: '11px' }, formatter: v => '#' + Math.round(v) } },
        yaxis: { labels: { style: { colors: c.text, fontSize: '11px' }, formatter: v => v.toFixed(1) }, min: 0 },
        colors: [pfColor],
        stroke: { curve: 'smooth', width: 2.5 },
        annotations: { yaxis: [{ y: 1, borderColor: c.amber, strokeDashArray: 5, label: { text: 'Breakeven PF=1', style: { color: c.amber, fontSize: '10px', background: 'transparent' } } }] },
        markers: { size: 0 },
      }); pfChart.render(); analysisCharts.push(pfChart); } catch(e) { console.warn('chart-rolling-pf failed', e); } });

      const pfEl = document.getElementById('rolling-pf-insight');
      if (pfEl && pfLatest !== null) pfEl.innerHTML = `Current rolling PF (last 20): <strong style="color:${pfColor}">${pfLatest.toFixed(2)}</strong>` +
        (pfLatest < 1 ? ' — edge is currently negative on recent trades · reduce size or pause until PF recovers above 1.0' :
         pfLatest < 1.5 ? ' — edge is marginal · maintain discipline, wait for trend to firm up' :
         ' — edge is working · continue');
    }

    // ── 3. Cumulative R ──
    if (rTrades.length >= 3) {
      const sortedR = [...rTrades].sort((a, b) => parseDate(a.closeDate) - parseDate(b.closeDate));
      let cumR = 0;
      const cumRPoints = sortedR.map((t, i) => { cumR += t.r; return { x: i + 1, y: parseFloat(cumR.toFixed(2)) }; });
      const cumRFinal = cumR;
      const cumRMin = Math.min(...cumRPoints.map(p => p.y));
      const cumRMax = Math.max(...cumRPoints.map(p => p.y));
      const cumRRange = (cumRMax - cumRMin) || 1;
      const zeroFrac = cumRMax > 0 ? Math.min(100, Math.max(0, Math.round((cumRMax / cumRRange) * 100))) : 0;
      const cumAllPos = cumRMin >= 0, cumAllNeg = cumRMax <= 0;
      const cumColorStops = cumAllPos
        ? [[{ offset: 0, color: c.green, opacity: 0.45 }, { offset: 100, color: c.green, opacity: 0.02 }]]
        : cumAllNeg
          ? [[{ offset: 0, color: c.red, opacity: 0.02 }, { offset: 100, color: c.red, opacity: 0.45 }]]
          : [[{ offset: 0, color: c.green, opacity: 0.45 }, { offset: zeroFrac, color: c.green, opacity: 0.05 }, { offset: zeroFrac, color: c.red, opacity: 0.05 }, { offset: 100, color: c.red, opacity: 0.4 }]];
      const cumLineColor = cumRFinal >= 0 ? c.green : c.red;
      _chartQ(() => { try { const cumRChart = new ApexCharts(document.getElementById('chart-cumulative-r'), {
        ...baseOpts(220), chart: { ...baseOpts(220).chart, type: 'area' },
        series: [{ name: 'Cumulative R', data: cumRPoints }],
        xaxis: { ...baseOpts().xaxis, type: 'numeric', title: { text: 'Trade #', style: { color: c.text } }, tickAmount: 8, labels: { style: { colors: c.text, fontSize: '11px' }, formatter: v => '#' + Math.round(v) } },
        yaxis: { labels: { style: { colors: c.text, fontSize: '11px' }, formatter: v => v.toFixed(1) + 'R' } },
        colors: [cumLineColor],
        stroke: { curve: 'smooth', width: 2 },
        fill: { type: 'gradient', gradient: { type: 'vertical', colorStops: cumColorStops } },
        annotations: { yaxis: [{ y: 0, borderColor: c.amber, strokeDashArray: 3 }] },
        markers: { size: 0 },
      }); cumRChart.render(); analysisCharts.push(cumRChart); } catch(e) { console.warn('chart-cumulative-r failed', e); } });

      const cumEl = document.getElementById('cumulative-r-insight');
      if (cumEl) cumEl.innerHTML = `Total R earned: <strong style="color:${cumRFinal >= 0 ? 'var(--green)' : 'var(--red)'}">${cumRFinal >= 0 ? '+' : ''}${cumRFinal.toFixed(1)}R</strong> across ${rTrades.length} trades · avg: ${(cumRFinal / rTrades.length).toFixed(2)}R/trade`;
    }

    // ── 4. Win Rate by Hold Duration ──
    if (edgeClosed.length >= 5) {
      const holdBuckets = { '0–5d': [], '6–15d': [], '16–30d': [], '31–60d': [], '60d+': [] };
      edgeClosed.forEach(t => {
        const age = parseInt(t.age) || 0;
        const bucket = age <= 5 ? '0–5d' : age <= 15 ? '6–15d' : age <= 30 ? '16–30d' : age <= 60 ? '31–60d' : '60d+';
        holdBuckets[bucket].push(t);
      });
      const holdKeys = Object.keys(holdBuckets).filter(k => holdBuckets[k].length > 0);
      const holdWRs = holdKeys.map(k => {
        const trades = holdBuckets[k];
        const wr = trades.length > 0 ? parseFloat((trades.filter(t => t.finalPlPct > 0).length / trades.length * 100).toFixed(1)) : 0;
        return wr;
      });
      const holdCounts = holdKeys.map(k => holdBuckets[k].length);
      const holdColors = holdWRs.map(wr => wr >= 40 ? c.green : wr >= 20 ? c.amber : c.red);
      _chartQ(() => { try { const wrHold = new ApexCharts(document.getElementById('chart-wr-hold'), {
        ...baseOpts(220), chart: { ...baseOpts(220).chart, type: 'bar' },
        series: [{ name: 'Win Rate %', data: holdWRs }],
        xaxis: { ...baseOpts().xaxis, categories: holdKeys },
        yaxis: { labels: { style: { colors: c.text, fontSize: '11px' }, formatter: v => v + '%' }, max: 100, min: 0 },
        colors: holdColors,
        plotOptions: { bar: { columnWidth: '60%', distributed: true, borderRadius: 4 } },
        legend: { show: false },
        dataLabels: { enabled: true, formatter: v => v.toFixed(0) + '%', style: { fontSize: '11px', colors: ['#fff'] } },
        annotations: { yaxis: [{ y: 70, borderColor: c.amber, strokeDashArray: 4, label: { text: '70% target', style: { color: c.amber, fontSize: '10px', background: 'transparent' } } }] },
        tooltip: { ...baseOpts().tooltip, y: { formatter: (v, { dataPointIndex }) => v + '% (' + holdCounts[dataPointIndex] + ' trades)' } },
      }); wrHold.render(); analysisCharts.push(wrHold); } catch(e) { console.warn('chart-wr-hold failed', e); } });

      const wrHoldEl = document.getElementById('wr-hold-insight');
      if (wrHoldEl) {
        const bestBucket = holdKeys.reduce((best, k, i) => holdWRs[i] > (holdWRs[holdKeys.indexOf(best)] || 0) ? k : best, holdKeys[0]);
        wrHoldEl.innerHTML = `Best win rate in the <strong>${bestBucket}</strong> hold range · ` +
          (holdBuckets['0–5d'].length >= 3 ? `Short holds (0–5d) WR: <strong style="color:${holdWRs[0] >= 30 ? 'var(--green)' : 'var(--red)'}">${holdWRs[0]}%</strong> · ` : '') +
          `Open positions (still running) excluded — this is closed trades only`;
      }
    }

    // ── 5. Risk-Reward Scatter ──
    const rrTrades = edgeClosed.filter(t => t.initRiskRs && t.initRiskRs > 0 && t.finalPl !== undefined);
    if (rrTrades.length >= 3) {
      const wins = rrTrades.filter(t => t.finalPl >= 0);
      const losses = rrTrades.filter(t => t.finalPl < 0);
      const makePoint = t => ({ x: parseFloat(t.initRiskRs.toFixed(0)), y: parseFloat(t.finalPl.toFixed(0)), z: parseInt(t.age) || 5 });
      _chartQ(() => { try { const rrChart = new ApexCharts(document.getElementById('chart-risk-reward'), {
        ...baseOpts(220), chart: { ...baseOpts(220).chart, type: 'scatter' },
        series: [
          { name: 'Winners', data: wins.map(makePoint) },
          { name: 'Losers', data: losses.map(makePoint) },
        ],
        xaxis: { ...baseOpts().xaxis, type: 'numeric', title: { text: 'Init Risk ₹', style: { color: c.text } }, tickAmount: 6, labels: { style: { colors: c.text, fontSize: '11px' }, formatter: v => '₹' + Math.round(v) } },
        yaxis: { labels: { style: { colors: c.text, fontSize: '11px' }, formatter: v => (v >= 0 ? '+' : '') + '₹' + Math.round(Math.abs(v)) } },
        colors: [c.green, c.red],
        annotations: { yaxis: [{ y: 0, borderColor: c.amber, strokeDashArray: 3 }] },
        markers: { size: 5, strokeWidth: 0 },
        legend: { show: true, labels: { colors: c.text }, fontSize: '11px' },
        tooltip: { ...baseOpts().tooltip, custom: ({ series, seriesIndex, dataPointIndex, w }) => {
          const pt = w.config.series[seriesIndex].data[dataPointIndex];
          const label = seriesIndex === 0 ? 'Win' : 'Loss';
          return `<div style="padding:6px 10px;font-size:12px;background:var(--card-bg);border:1px solid var(--border);border-radius:6px;color:var(--text-primary)">${label}<br>Risk: ₹${pt.x}<br>P&L: ${pt.y >= 0 ? '+' : ''}₹${pt.y}<br>Held: ${pt.z}d</div>`;
        }},
      }); rrChart.render(); analysisCharts.push(rrChart); } catch(e) { console.warn('chart-risk-reward failed', e); } });
    }

    // ── 6. Trade Frequency by Month + P&L ──
    if (edgeClosed.length >= 3) {
      const monthMap = {};
      edgeClosed.forEach(t => {
        if (!t.closeDate) return;
        const d = parseDate(t.closeDate);
        if (!d || d.getTime() === 0) return;
        const key = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
        if (!monthMap[key]) monthMap[key] = { count: 0, pl: 0 };
        monthMap[key].count++;
        monthMap[key].pl += t.finalPl || 0;
      });
      const monthKeys = Object.keys(monthMap).sort();
      const monthLabels = monthKeys.map(k => { const [y, m] = k.split('-'); return ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][parseInt(m)-1] + ' ' + y.slice(2); });
      const monthCounts = monthKeys.map(k => monthMap[k].count);
      const monthPLs = monthKeys.map(k => parseFloat((monthMap[k].pl / 1000).toFixed(1)));
      const avgCount = monthCounts.reduce((s, v) => s + v, 0) / (monthCounts.length || 1);
      const freqColors = monthCounts.map((c2, i) => c2 >= avgCount * 1.5 && monthPLs[i] < 0 ? c.red : c2 >= avgCount * 1.5 ? c.amber : c.green);
      _chartQ(() => { try { const freqChart = new ApexCharts(document.getElementById('chart-freq-monthly'), {
        ...baseOpts(220), chart: { ...baseOpts(220).chart, type: 'bar' },
        series: [
          { name: '# Trades', type: 'bar', data: monthCounts },
          { name: 'P&L ₹k', type: 'line', data: monthPLs },
        ],
        xaxis: { ...baseOpts().xaxis, categories: monthLabels, labels: { style: { colors: c.text, fontSize: '10px' }, rotate: -30 } },
        yaxis: [
          { labels: { style: { colors: c.text, fontSize: '11px' } }, title: { text: '# trades', style: { color: c.text, fontSize: '10px' } } },
          { opposite: true, labels: { style: { colors: c.text, fontSize: '11px' }, formatter: v => (v >= 0 ? '+' : '') + v + 'k' }, title: { text: 'P&L ₹k', style: { color: c.text, fontSize: '10px' } } },
        ],
        colors: [c.amber, c.green],
        plotOptions: { bar: { columnWidth: '65%', borderRadius: 3 } },
        stroke: { width: [0, 2.5] },
        markers: { size: [0, 3] },
        legend: { show: true, labels: { colors: c.text }, fontSize: '11px' },
        annotations: { yaxis: [{ y: avgCount, yAxisIndex: 0, borderColor: c.red, strokeDashArray: 4, label: { text: 'Avg', style: { color: c.red, fontSize: '10px', background: 'transparent' } } }] },
      }); freqChart.render(); analysisCharts.push(freqChart); } catch(e) { console.warn('chart-freq-monthly failed', e); } });

      const freqEl = document.getElementById('freq-monthly-insight');
      if (freqEl) {
        const highVolBadMonths = monthKeys.filter((k, i) => monthCounts[i] >= avgCount * 1.5 && monthPLs[i] < 0);
        freqEl.innerHTML = `Avg trades/month: <strong>${avgCount.toFixed(1)}</strong>` +
          (highVolBadMonths.length ? ` · <span style="color:var(--red)">${highVolBadMonths.length} month${highVolBadMonths.length > 1 ? 's' : ''} with above-avg entries and negative P&L — possible overtrading signal</span>` : ' · <span style="color:var(--green)">No overtrading signal detected</span>');
      }
    }

    // ── 7. Drawdown Recovery ──
    if (edgeClosed.length >= 5) {
      const sortedDD = [...edgeClosed].sort((a, b) => parseDate(a.closeDate) - parseDate(b.closeDate));
      let peak = 0, cumPL = 0, inDD = false, ddStart = 0, ddEpisodes = [];
      sortedDD.forEach((t, i) => {
        cumPL += t.finalPl || 0;
        if (cumPL > peak) {
          if (inDD) {
            ddEpisodes.push({ depth: peak - (cumPL - (t.finalPl || 0)), recoveryTrades: i - ddStart + 1 });
          }
          peak = cumPL;
          inDD = false;
        } else if (cumPL < peak && !inDD) {
          inDD = true;
          ddStart = i;
        }
      });
      if (inDD) ddEpisodes.push({ depth: peak - cumPL, recoveryTrades: null }); // still in DD
      const completedDD = ddEpisodes.filter(e => e.recoveryTrades !== null);
      if (completedDD.length >= 1) {
        const ddLabels = completedDD.map((_, i) => 'DD #' + (i + 1));
        const ddRecovery = completedDD.map(e => e.recoveryTrades);
        const ddColors = ddRecovery.map(n => n <= 5 ? c.green : n <= 15 ? c.amber : c.red);
        const avgRecovery = ddRecovery.reduce((s, v) => s + v, 0) / ddRecovery.length;
        _chartQ(() => { try { const ddChart = new ApexCharts(document.getElementById('chart-dd-recovery'), {
          ...baseOpts(220), chart: { ...baseOpts(220).chart, type: 'bar' },
          series: [{ name: 'Trades to Recover', data: ddRecovery }],
          xaxis: { ...baseOpts().xaxis, categories: ddLabels },
          yaxis: { labels: { style: { colors: c.text, fontSize: '11px' } }, title: { text: '# trades', style: { color: c.text, fontSize: '10px' } } },
          colors: ddColors,
          plotOptions: { bar: { columnWidth: '55%', distributed: true, borderRadius: 4 } },
          legend: { show: false },
          dataLabels: { enabled: true, formatter: v => v + 't', style: { fontSize: '11px', colors: ['#fff'] } },
          annotations: { yaxis: [{ y: avgRecovery, borderColor: c.amber, strokeDashArray: 4, label: { text: 'Avg ' + avgRecovery.toFixed(0) + 't', style: { color: c.amber, fontSize: '10px', background: 'transparent' } } }] },
        }); ddChart.render(); analysisCharts.push(ddChart); } catch(e) { console.warn('chart-dd-recovery failed', e); } });

        const ddEl = document.getElementById('dd-recovery-insight');
        if (ddEl) ddEl.innerHTML = `${completedDD.length} completed drawdown episode${completedDD.length > 1 ? 's' : ''} · avg recovery: <strong>${avgRecovery.toFixed(0)} trades</strong>` +
          (inDD ? ' · <span style="color:var(--amber)">Currently in a drawdown — not yet counted above</span>' : '');
      } else {
        const el = document.getElementById('dd-recovery-insight');
        if (el) el.textContent = inDD ? 'Currently in first drawdown episode — not yet recovered to previous high.' : 'No significant drawdown episodes yet.';
      }
    }
  } catch(e) { console.warn('Edge diagnostics failed', e); }

  // ── Projections & Outlook ──
  try { renderProjections(open, closed); } catch(e) { console.warn('renderProjections failed', e); }

  // ── Tilt Analysis ──
  try { renderTiltAnalysis(closed); } catch(e) { console.warn('renderTiltAnalysis failed', e); }
}

function buildStockLeaderData(open, closed) {
  const map = {};
  const fmtDate = d => d || '';

  // Closed trades
  closed.forEach(t => {
    if (!t.stock) return;
    const s = t.stock;
    if (!map[s]) map[s] = { stock: s, closedTrades: [], openTrades: [], lastDate: '' };
    map[s].closedTrades.push(t);
    if (!map[s].lastDate || (t.closeDate && t.closeDate > map[s].lastDate)) map[s].lastDate = t.closeDate || '';
  });

  // Open trades
  open.forEach(t => {
    if (!t.stock) return;
    const s = t.stock;
    if (!map[s]) map[s] = { stock: s, closedTrades: [], openTrades: [], lastDate: '' };
    map[s].openTrades.push(t);
  });

  return Object.values(map).map(r => {
    const wins = r.closedTrades.filter(t => t.finalPl > 0);
    const losses = r.closedTrades.filter(t => t.finalPl < 0);
    const closedPl = r.closedTrades.reduce((s, t) => s + t.finalPl, 0);
    const openPl = r.openTrades.reduce((s, t) => s + (t.notionalPl || 0), 0);
    const totalPl = closedPl + openPl;
    const totalTrades = r.closedTrades.length + r.openTrades.length;
    // Avg % = avg of finalPlPct (closed) + avg of plPct (open)
    const allPcts = [
      ...r.closedTrades.map(t => t.finalPlPct || 0),
      ...r.openTrades.map(t => t.plPct || 0),
    ];
    const avgPct = allPcts.length > 0 ? allPcts.reduce((s, v) => s + v, 0) / allPcts.length : 0;
    const bestTrade = [...r.closedTrades].sort((a, b) => b.finalPl - a.finalPl)[0] || null;
    const isRunning = r.openTrades.length > 0;
    const currentOpenPl = openPl;
    // Last activity date
    const openDates = r.openTrades.map(t => t.openDate || '').filter(Boolean);
    const closeDates = r.closedTrades.map(t => t.closeDate || '').filter(Boolean);
    const allDates = [...openDates, ...closeDates].sort();
    const latestDate = allDates[allDates.length - 1] || '';

    return { stock: r.stock, totalTrades, closedCount: r.closedTrades.length, openCount: r.openTrades.length,
      wins: wins.length, losses: losses.length, closedPl, openPl, totalPl, avgPct, bestTrade, isRunning, latestDate };
  });
}

function stockLeaderSort(by, btn) {
  window._stockLeaderSort = by;
  document.querySelectorAll('#stock-sort-pl, #stock-sort-roi, #stock-sort-trades').forEach(b => b.classList.remove('active'));
  if (btn) btn.classList.add('active');
  renderStockLeader(by);
}

function renderStockLeader(sortBy) {
  const el = document.getElementById('stock-leaderboard-table');
  if (!el) return;
  const rows = window._stockLeaderData || [];
  if (!rows.length) { el.innerHTML = '<div class="chart-sub">No trade data yet.</div>'; return; }

  const sorted = [...rows].sort((a, b) => {
    if (sortBy === 'roi') return b.avgPct - a.avgPct;
    if (sortBy === 'trades') return b.totalTrades - a.totalTrades;
    return b.totalPl - a.totalPl;
  });

  const fmtRs = v => (v >= 0 ? '+₹' : '-₹') + Math.abs(Math.round(v)).toLocaleString('en-IN');
  const fmtPct = v => (v >= 0 ? '+' : '') + v.toFixed(1) + '%';

  // Rank medal
  const medal = i => i === 0 ? '🥇' : i === 1 ? '🥈' : i === 2 ? '🥉' : `#${i+1}`;

  const topPl = sorted[0]?.totalPl || 1;

  el.innerHTML = `
    <div style="overflow-x:auto">
    <table style="width:100%;border-collapse:collapse;font-size:13px">
      <thead>
        <tr style="border-bottom:1px solid var(--border)">
          <th style="padding:8px 10px;text-align:left;color:var(--text-muted);font-size:11px;font-weight:600">#</th>
          <th style="padding:8px 10px;text-align:left;color:var(--text-muted);font-size:11px;font-weight:600">STOCK</th>
          <th style="padding:8px 10px;text-align:center;color:var(--text-muted);font-size:11px;font-weight:600">TRADES</th>
          <th style="padding:8px 10px;text-align:right;color:var(--text-muted);font-size:11px;font-weight:600">TOTAL P&L ₹</th>
          <th style="padding:8px 10px;text-align:right;color:var(--text-muted);font-size:11px;font-weight:600">AVG %</th>
          <th style="padding:8px 10px;text-align:center;color:var(--text-muted);font-size:11px;font-weight:600">W / L</th>
          <th style="padding:8px 10px;text-align:left;color:var(--text-muted);font-size:11px;font-weight:600">STATUS</th>
          <th style="padding:8px 10px;text-align:left;color:var(--text-muted);font-size:11px;font-weight:600">LAST ACTIVITY</th>
        </tr>
      </thead>
      <tbody>
        ${sorted.map((r, i) => {
          const plCol = r.totalPl > 0 ? 'var(--green)' : r.totalPl < 0 ? 'var(--red)' : 'var(--text-secondary)';
          const pctCol = r.avgPct > 0 ? 'var(--green)' : r.avgPct < 0 ? 'var(--red)' : 'var(--text-secondary)';
          const barWidth = topPl !== 0 ? Math.max(0, Math.min(100, Math.abs(r.totalPl) / Math.abs(topPl) * 100)) : 0;
          const barCol = r.totalPl >= 0 ? 'var(--green)' : 'var(--red)';
          const openBadge = r.isRunning
            ? `<span style="display:inline-block;padding:2px 7px;border-radius:10px;font-size:10px;font-weight:700;background:rgba(72,187,120,0.15);color:var(--green);border:1px solid rgba(72,187,120,0.3)">▶ Running (${r.openCount})</span>`
            : `<span style="color:var(--text-muted);font-size:11px">Closed</span>`;
          const openPlLine = r.isRunning && r.openPl !== 0
            ? `<div style="font-size:10px;color:${r.openPl>=0?'var(--green)':'var(--red)'};margin-top:2px">${fmtRs(r.openPl)} open MTM</div>`
            : '';
          return `<tr style="border-bottom:1px solid var(--border);transition:background .15s" onmouseenter="this.style.background='var(--surface2)'" onmouseleave="this.style.background=''">
            <td style="padding:10px 10px;font-size:14px">${medal(i)}</td>
            <td style="padding:10px 10px">
              <div style="font-weight:700;font-size:13px">${r.stock}</div>
              <div style="height:3px;width:${barWidth}%;background:${barCol};border-radius:2px;margin-top:4px;max-width:120px"></div>
            </td>
            <td style="padding:10px 10px;text-align:center">
              <span style="font-weight:700">${r.totalTrades}</span>
              <div style="font-size:10px;color:var(--text-muted)">${r.closedCount} closed${r.openCount?` · ${r.openCount} open`:''}</div>
            </td>
            <td style="padding:10px 10px;text-align:right">
              <div style="font-weight:700;color:${plCol}">${fmtRs(r.totalPl)}</div>
              ${r.closedPl !== r.totalPl ? `<div style="font-size:10px;color:var(--text-muted)">${fmtRs(r.closedPl)} realised</div>` : ''}
              ${openPlLine}
            </td>
            <td style="padding:10px 10px;text-align:right;font-weight:700;color:${pctCol}">${fmtPct(r.avgPct)}</td>
            <td style="padding:10px 10px;text-align:center;font-size:12px">
              <span style="color:var(--green)">${r.wins}W</span> / <span style="color:var(--red)">${r.losses}L</span>
            </td>
            <td style="padding:10px 10px">${openBadge}</td>
            <td style="padding:10px 10px;font-size:11px;color:var(--text-muted)">${r.latestDate || '—'}</td>
          </tr>`;
        }).join('')}
      </tbody>
    </table>
    </div>
    <div style="margin-top:8px;font-size:11px;color:var(--text-muted)">Total P&L = realised (closed trades) + unrealised MTM (running positions). Avg % = mean of finalPlPct (closed) and plPct (open).</div>
  `;
}

// ── PROJECTIONS & OUTLOOK ────────────────────────────
function renderProjections(open, closed) {
  const _ic = (window._data && window._data.initialCapital) || 5000000;
  const _cfg = loadConfig();
  const PARTIAL_TRIGGER = _cfg.targetPct || 7;
  const fmtRs = v => (v >= 0 ? '+₹' : '-₹') + Math.abs(Math.round(v)).toLocaleString('en-IN');
  const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
  const setHtml = (id, v) => { const el = document.getElementById(id); if (el) el.innerHTML = v; };
  const setCol = (id, col) => { const el = document.getElementById(id); if (el) el.style.color = col; };

  // ── 1. Trade Velocity & Year-end Projection ──
  const sortedClosed = [...closed].filter(t => t.closeDate).sort((a,b) => parseDate(a.closeDate) - parseDate(b.closeDate));
  const totalNotionalPl = open.reduce((s,t) => s + (t.notionalPl||0), 0);
  const totalFinalPl = closed.reduce((s,t) => s + t.finalPl, 0);
  const combinedRs = totalFinalPl + totalNotionalPl;
  const totalTrades = closed.length + open.length;
  const avgCombinedRsPerTrade = totalTrades > 0 ? combinedRs / totalTrades : 0;

  // Velocity from last 30 days of entries (open + closed)
  const thirtyDaysAgo = new Date(); thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
  const recentOpen = open.filter(t => t.openDate && parseDate(t.openDate) >= thirtyDaysAgo).length;
  const recentClosed = sortedClosed.filter(t => parseDate(t.closeDate) >= thirtyDaysAgo).length;
  // Better: use entry dates across all trades
  const allEntryDates = [
    ...open.map(t => t.openDate ? parseDate(t.openDate) : null),
    ...closed.map(t => t.openDate ? parseDate(t.openDate) : null)
  ].filter(d => d && !isNaN(d) && d >= thirtyDaysAgo);
  const recentEntries = allEntryDates.length;

  // Detect portfolio-building phase: >50% of all trades entered in last 30 days
  const isBuilding = totalTrades > 0 && recentEntries / totalTrades > 0.5;
  // Steady-state velocity: use closed trade entry dates spread over full period
  const allOpenDates = open.map(t => t.openDate ? parseDate(t.openDate) : null).filter(d => d && !isNaN(d));
  const firstOpenDate = allOpenDates.length ? new Date(Math.min(...allOpenDates)) : null;
  const monthsSinceFirst = firstOpenDate ? Math.max(1, (new Date() - firstOpenDate) / (30.5*24*3600*1000)) : 1;
  const steadyRate = Math.round(closed.length / Math.max(monthsSinceFirst, 1)); // new exits/month
  const effectiveRate = isBuilding ? steadyRate : recentEntries;
  const projAnnual = effectiveRate * 12 * avgCombinedRsPerTrade;
  const smallSampleProj = closed.length < 30;

  set('proj-velocity-rate', recentEntries);
  set('proj-velocity-sub', isBuilding
    ? `entries last 30d · portfolio building phase · ~${steadyRate}/mo steady state exits`
    : 'entries in last 30 days');
  set('proj-annual-pl', smallSampleProj ? '—' : fmtRs(projAnnual));
  setCol('proj-annual-pl', projAnnual >= 0 ? 'var(--green)' : 'var(--red)');
  set('proj-annual-sub', smallSampleProj
    ? `Need 30+ closed trades for reliable projection (${closed.length} so far)`
    : `${effectiveRate} trades/mo × ₹${Math.round(Math.abs(avgCombinedRsPerTrade)).toLocaleString('en-IN')} avg edge = annual run rate`);

  // ── "If WR improves to 40%" projection ──
  // Same trade velocity and avg win/loss size, but WR raised to 40%
  const closedWinsCount = closed.filter(t => (t.finalPlPct||0) > 0).length;
  const closedLossCount = closed.filter(t => (t.finalPlPct||0) < 0).length;
  const avgWinRsProj  = closedWinsCount > 0 ? closed.filter(t=>(t.finalPlPct||0)>0).reduce((s,t)=>s+(t.finalPl||0),0)/closedWinsCount : 0;
  const avgLossRsProj = closedLossCount > 0 ? Math.abs(closed.filter(t=>(t.finalPlPct||0)<0).reduce((s,t)=>s+(t.finalPl||0),0)/closedLossCount) : 0;
  const improvedWR = 0.40;
  const improvedEdge = (improvedWR * avgWinRsProj) - ((1 - improvedWR) * avgLossRsProj);
  const projFullRisk = effectiveRate * 12 * improvedEdge;
  const currentActualWR = closed.length > 0 ? closedWinsCount / closed.length : 0;
  const wrGap = (improvedWR - currentActualWR) * 100;
  set('proj-full-risk-pl', smallSampleProj ? '⚠ Too early' : fmtRs(projFullRisk));
  setCol('proj-full-risk-pl', smallSampleProj ? 'var(--amber)' : projFullRisk >= 0 ? 'var(--amber)' : 'var(--red)');
  set('proj-full-risk-sub', smallSampleProj
    ? `Only ${closed.length} closed trades — projection unreliable`
    : `At 40% WR (currently ${(currentActualWR*100).toFixed(0)}% — need ${wrGap.toFixed(0)}pp improvement)`);
  set('proj-full-risk-note', smallSampleProj
    ? 'Re-check at 30+ trades'
    : `Same velocity + position size · only improved selectivity · avg win ₹${Math.round(avgWinRsProj).toLocaleString('en-IN')} · avg loss ₹${Math.round(avgLossRsProj).toLocaleString('en-IN')}`);

  // ── 2. At Lock-In / Target (SST) ──
  const atTarget = open.filter(t => (t.plPct||0) >= PARTIAL_TRIGGER);
  const lockedIn = atTarget.reduce((s,t) => s + (t.notionalPl||0), 0);
  set('proj-partial-rs', fmtRs(lockedIn));
  set('proj-partial-count', atTarget.length + ' positions');
  set('proj-partial-detail', `≥${PARTIAL_TRIGGER}% gain — trailing SL active, profit protected`);

  // ── 3. Open Portfolio Quality (SST) ──
  const openProfCount = open.filter(t => (t.plPct||0) > 0).length;
  const openProfPct = open.length > 0 ? openProfCount / open.length * 100 : 0;
  const openTotalMTM = open.reduce((s,t) => s + (t.notionalPl||0), 0);
  set('proj-tier-current', `${openProfCount}/${open.length}`);
  const tierCol = openProfPct >= 60 ? 'var(--green)' : openProfPct >= 40 ? 'var(--amber)' : 'var(--red)';
  const tierEl = document.getElementById('proj-tier-current');
  if (tierEl) tierEl.style.color = tierCol;
  set('proj-tier-next', fmtRs(openTotalMTM));
  setCol('proj-tier-next', openTotalMTM >= 0 ? 'var(--green)' : 'var(--red)');
  set('proj-tier-sub', `${openProfPct.toFixed(0)}% positions profitable · combined MTM`);

  // ── 4. Open Portfolio Scenarios ──
  // Bear: trailing stop at lockInPct% below CMP (6% trailing stop rule)
  const bearPl = open.reduce((s,t) => {
    const cmp = t.cmp || 0;
    const qty = t.qty || 0;
    const entry = t.entryPrice || 0;
    if (!cmp || !qty || !entry) return s;
    const stopPrice = cmp * (1 - (_cfg.lockInPct||6) / 100);
    const stopPl = (stopPrice - entry) * qty;
    return s + stopPl;
  }, 0);
  const basePl = totalNotionalPl; // current MTM
  // Bull: avg closed winner % applied to open profitable positions
  const closedWinners = closed.filter(t => t.finalPlPct > 0);
  const avgWinPct = closedWinners.length > 0 ? closedWinners.reduce((s,t) => s+t.finalPlPct,0)/closedWinners.length : 10;
  const openProfitable = open.filter(t => (t.notionalPl||0) > 0);
  // Bull estimate: open profitable positions reach avg closed winner %
  const bullAddl = openProfitable.reduce((s,t) => {
    const target = t.entryPrice * (avgWinPct/100) * (t.qty||0);
    const current = t.notionalPl || 0;
    return s + Math.max(0, target - current);
  }, 0);
  const bullPl = basePl + bullAddl;

  const scenarioRow = (icon, label, pl, note) => {
    const col = pl >= 0 ? 'var(--green)' : 'var(--red)';
    return `<div style="display:flex;justify-content:space-between;align-items:center;padding:7px 0;border-bottom:1px solid var(--border)">
      <div>
        <span style="font-size:13px;font-weight:600">${icon} ${label}</span>
        <div style="font-size:10px;color:var(--text-muted);margin-top:1px">${note}</div>
      </div>
      <div style="font-weight:700;color:${col};font-size:14px">${fmtRs(pl)}</div>
    </div>`;
  };

  setHtml('proj-scenarios-rows',
    scenarioRow('🐻', 'Bear', bearPl, 'All open positions stopped out at eff. stop') +
    scenarioRow('📊', 'Base', basePl, 'All open positions close at current MTM') +
    scenarioRow('🐂', 'Bull', bullPl, `Open winners run to avg closed winner (+${avgWinPct.toFixed(1)}%)`)
  );

  // ── 5. Realised Break-even ──
  const realisedDeficit = Math.max(0, -totalFinalPl); // how much in the hole on closed trades
  // Per trade edge in ₹: combined ₹/trade, or if negative use avg risk × R-expectancy
  const openWinCount = open.filter(t=>(t.notionalPl||0)>0).length;
  const combinedWins = closedWinners.length + openWinCount;
  const combinedWRFrac = totalTrades > 0 ? combinedWins / totalTrades : 0;
  const avgFinalWin = closedWinners.length > 0 ? closedWinners.reduce((s,t)=>s+t.finalPlPct,0)/closedWinners.length : 0;
  const closedLosers = closed.filter(t=>t.finalPlPct<0);
  const avgFinalLoss = closedLosers.length > 0 ? closedLosers.reduce((s,t)=>s+t.finalPlPct,0)/closedLosers.length : 0;
  const rMultiple = avgFinalLoss !== 0 ? Math.abs(avgFinalWin/avgFinalLoss) : 0;
  const rExpCombined = rMultiple > 0 ? (combinedWRFrac * rMultiple) - ((1-combinedWRFrac) * 1) : 0;
  const currentTier = 1000 + Math.floor(closed.length / 100) * 500;   // the legacy Sheet tier ladder (was never defined here: a ReferenceError, caught and logged, whenever the edge was positive)
  const edgePerTradeRs = rExpCombined > 0 ? rExpCombined * currentTier : avgCombinedRsPerTrade;

  if (realisedDeficit <= 0) {
    set('proj-be-trades', '✓ Already profitable');
    setCol('proj-be-trades', 'var(--green)');
    set('proj-be-sub', 'Closed trades are in profit');
    set('proj-be-detail', `Realised P&L: ${fmtRs(totalFinalPl)} · Open MTM adds ${fmtRs(totalNotionalPl)}`);
  } else if (edgePerTradeRs > 0) {
    const tradesNeeded = Math.ceil(realisedDeficit / edgePerTradeRs);
    const monthsNeeded = effectiveRate > 0 ? (tradesNeeded / effectiveRate).toFixed(1) : '?';
    set('proj-be-trades', tradesNeeded + ' trades');
    setCol('proj-be-trades', 'var(--amber)');
    set('proj-be-sub', `to recover ₹${Math.round(realisedDeficit).toLocaleString('en-IN')} closed deficit`);
    set('proj-be-detail', `At ${edgePerTradeRs>=0?'+':''}₹${Math.round(Math.abs(edgePerTradeRs)).toLocaleString('en-IN')}/trade edge · ~${monthsNeeded} months at current velocity · Note: open MTM already covers this`);
  } else {
    set('proj-be-trades', 'Improve edge first');
    setCol('proj-be-trades', 'var(--red)');
    set('proj-be-sub', 'R-expectancy too low to project');
    set('proj-be-detail', 'Combined R-expectancy must be positive before projecting breakeven');
  }
}

// ── INIT ─────────────────────────────────────────────
