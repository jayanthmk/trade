// ── LIVE TRADING (renders the active workspace's contract data; ND only for now) ────────
function ndFmtRs(v) { if (v == null) return '—'; const r = Math.round(v); return (r < 0 ? '−' : '') + '₹' + Math.abs(r).toLocaleString('en-IN'); }
function ndFmtPct(v) { if (v == null) return '—'; const r = Math.round(v * 100) / 100; return (r > 0 ? '+' : r < 0 ? '−' : '') + Math.abs(r).toFixed(2) + '%'; }

function ndLiveWsId() { return WORKSPACES[WS.id] && WORKSPACES[WS.id].pages.live ? WS.id : null; }
function ndLiveData() { const id = ndLiveWsId(); return id ? WS.data[id] || null : null; }

async function ndLiveRefresh(forceSpinner) {
  const id = ndLiveWsId();
  if (!id) return;
  const asofEl = document.getElementById('nd-live-asof');
  if (forceSpinner && asofEl) asofEl.textContent = 'Loading…';
  try {
    ndLiveRender(await wsLoad(id, true));
  } catch (e) {
    if (asofEl) asofEl.textContent = 'Could not load ' + WORKSPACES[id].label + ' data: ' + e.message;
    console.error('Swing Trading load error:', e);
  }
}
// Called whenever the Live page is shown or the workspace changes: render cached data, else fetch
function ndLiveEnsure() {
  const d = ndLiveData();
  if (d) ndLiveRender(d); else ndLiveRefresh(false);
}

const ND_TABS = ['exit', 'entry', 'addon', 'pos', 'orders', 'perf'];   // perf (user 2026-12-31): swing Performance panel, no table of its own to filter
const ND_TAB_KEY = 'tj_nd_tab';

function ndEsc(s) { return String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }
const ndFmtAge = v => v == null ? '—' : v + 'd';
const ndPnlCls = v => v == null ? '' : v >= 0 ? 'pnl-pos' : 'pnl-neg';
const ndFmtAway = v => v == null ? '—' : `<span class="${ndPnlCls(v)}">${ndFmtPct(v)}</span>`;
const ndDash = '<span style="color:var(--text-muted)">—</span>';
function ndTrendPill(color) {
  const c = (color || '').toLowerCase();
  if (!c) return ndDash;
  return `<span class="trend-pill" style="background:${c === 'green' ? 'var(--green-soft)' : 'var(--red-soft)'};color:${c === 'green' ? 'var(--green)' : 'var(--red)'}">${c.toUpperCase()}</span>`;
}
function ndSignalPill(sig) {
  const bg = sig === 'EXIT' ? 'var(--red-soft)' : sig === 'ADD-ON' ? 'var(--green-soft)' : 'var(--surface2)';
  const fg = sig === 'EXIT' ? 'var(--red)' : sig === 'ADD-ON' ? 'var(--green)' : 'var(--text-muted)';
  return `<span class="trend-pill" style="background:${bg};color:${fg}">${sig}</span>`;
}

// ISO yyyy-mm-dd -> "10-Sep-26" (string parsing only, no timezone shifts)
function ndFmtDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso || '');
  if (!m) return ndDash;
  return `${m[3]}-${['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][+m[2] - 1]}-${m[1].slice(2)}`;
}
// Sector text with the backtester's hot-sector tag: top-3 by fresh 52WH count and/or Supertrend turnarounds
function ndSectorText(r) {
  if (!r.sector) return '—';
  const tags = [];
  if (r.hot52wh) tags.push(r.sector52whCount + ' at 52WH');
  if (r.hotTurn) tags.push(r.sectorTurnCount + ' turned');
  return tags.length ? `🔥 ${r.sector} (${tags.join(' · ')})` : r.sector;
}
function ndFmtHit(r) {
  return r.hitDays === 0 ? 'today' : r.hitDays === 99 ? ndFmtDate(r.date) : `${r.hitDays}d ago (${ndFmtDate(r.hitDate)})`;
}

// Flip = date of the last Supertrend flip + trading days since it, e.g. "16-Sep-26 (20)"; highlighted when it flipped today (0). The colour lives on the Trend pill.
function ndFlipDays(r) { const m = /\((\d+)\)\s*$/.exec(r.flip || '') || /(\d+)d\s*$/.exec(r.flip || ''); return m ? +m[1] : null; }
function ndFlipText(r) { if (!r.flipDate) return ''; const n = ndFlipDays(r); return ndFmtDate(r.flipDate) + (n == null ? '' : ` (${n})`); }
const ND_FLIP_CELL = ['Flip', r => r.flipDate || '', r => { const t = ndFlipText(r); return t ? `<td class="num${ndFlipDays(r) === 0 ? ' nd-flip-today' : ''}">${t}</td>` : `<td class="num">${ndDash}</td>`; }];

// Position columns shared by the Exit and Open positions tabs
// The option trade open on a share position (AZ only, user 2026-11-16): is there a bull put spread (green) or a short call (red), and does it match the Supertrend colour?
function ndOptText(r) {
  const c = WS.cc && WS.cc[WS.id]; if (!c) return null;
  const st = (c.stocks || []).find(s => s.symbol === r.symbol), legs = (st && st.legs) || [];
  const out = [], exps = [...new Set(legs.map(l => l.expiry))].sort();
  exps.forEach(e => {
    const L = legs.filter(l => l.expiry === e), sp = L.filter(l => l.side === 'SHORT' && l.type === 'PE'), lp = L.filter(l => l.side === 'LONG' && l.type === 'PE');
    const sc = L.filter(l => l.side === 'SHORT' && l.type === 'CE');
    const d = ndFmtDate(e).replace(/-\d\d$/, '');
    sp.forEach(s => { const h = lp.filter(l => l.strike < s.strike).sort((a, b) => b.strike - a.strike)[0]; out.push({ k: h ? 'BPS' : 'PUT', t: h ? `BPS ${s.strike}/${h.strike} · ${d}` : `Short put ${s.strike} · ${d} (no hedge)` }); });
    sc.forEach(s => out.push({ k: 'CALL', t: `Short call ${s.strike} · ${d}` }));
  });
  return out;
}
const ndOptCell = r => {
  const o = ndOptText(r);
  if (o == null) return '<td style="color:var(--text-muted)">…</td>';
  const g = r.supertrend === 'green', rd = r.supertrend === 'red';
  if (!o.length) return `<td style="color:var(--text-muted)" title="No open option trade on this stock">${g ? 'No BPS' : rd ? 'No call' : 'None'}</td>`;
  return '<td style="white-space:normal;min-width:150px">' + o.map(x => {
    const ok = (g && x.k === 'BPS') || (rd && x.k === 'CALL'), bad = (g && x.k === 'CALL') || (rd && x.k !== 'CALL');
    return `<div title="${ok ? 'Matches the Supertrend colour' : bad ? 'Opposite of what the Supertrend colour wants (green = bull put spread, red = short call)' : ''}">${ndEsc(x.t)} <span style="color:${ok ? 'var(--green)' : bad ? 'var(--amber)' : 'var(--text-muted)'}">${ok ? '✓' : bad ? '≠' : ''}</span></div>`;
  }).join('') + '</td>';
};
const ND_OPT_CELL = ['Option trade', r => { const o = ndOptText(r); return o == null ? '' : o.length ? o.map(x => x.t).join('; ') : 'none'; }, ndOptCell];
const ND_POS_CELLS = [
  ['Stock', r => r.symbol, r => `<td class="stock-name">${ndEsc(r.symbol)}</td>`],
  ['Entry', r => r.entryDate, r => `<td>${ndFmtDate(r.entryDate)}</td>`],
  ['Qty', r => r.qty, r => `<td class="num">${r.qty}</td>`],
  ['WAC', r => r.avgCost, r => `<td class="num">${ndFmtRs(r.avgCost)}</td>`],
  ['CMP', r => r.cmp, r => `<td class="num">${ndFmtRs(r.cmp)}</td>`],
  ['Supertrend', r => r.supertrend, r => `<td>${ndTrendPill(r.supertrend)}</td>`],
  ND_FLIP_CELL,
  ['vs 52WH %', r => r.pctFromHigh, r => `<td class="num">${ndFmtAway(r.pctFromHigh)}</td>`],
  ['P&L Rs', r => r.plRs, r => `<td class="num ${ndPnlCls(r.plRs)}">${ndFmtRs(r.plRs)}</td>`],
  ['P&L %', r => r.plPct, r => `<td class="num ${ndPnlCls(r.plPct)}">${ndFmtPct(r.plPct)}</td>`],
  ['Adds', r => r.adds, r => `<td class="num">${r.adds}</td>`],
  ['Age days', r => r.ageDays, r => `<td class="num">${ndFmtAge(r.ageDays)}</td>`],
];

// Exit now: why it exits and what looks weak in the company (data/exit_notes.json, built by exit_notes.py; fundamentals are the price feed's current trailing figures, information only)
const ND_EXIT_REASON_CELL = ['Reason for exit', r => r.exitNote ? r.exitNote.reason : '', r => `<td style="white-space:normal;min-width:210px;max-width:300px">${r.exitNote ? ndEsc(r.exitNote.reason) : ndDash}</td>`];
const ND_EXIT_CONCERN_CELL = ['Fundamental concerns', r => r.exitNote ? r.exitNote.concerns.join('; ') : '', r => {
  const n = r.exitNote; if (!n) return `<td>${ndDash}</td>`;
  const f = n.figures, bad = n.concerns.length > 0 && !/no fundamentals/.test(n.concerns[0]);
  const tip = f ? `Profit growth ${f.eps_growth_pct}%, sales growth ${f.sales_growth_pct}%, ROE ${f.roe_pct}%, debt ${f.debt_to_equity_pct}%, P/E ${f.pe}. the price feed trailing figures, current.` : 'No figures';
  return `<td style="white-space:normal;min-width:220px;max-width:320px;${bad ? 'color:var(--amber)' : ''}" title="${ndEsc(tip)}">${ndEsc(n.concerns.length ? n.concerns.join('; ') : 'No serious concern')}${n.tests_passed != null ? `<span style="display:block;color:var(--text-muted);font-size:11px">Passes ${n.tests_passed} of 3 quality tests</span>` : ''}</td>`;
}];
const ND_ENTRY_FUND_CELL = ['Fundamentals', r => r.entryNote && r.entryNote.tests_passed != null ? r.entryNote.tests_passed : '', r => {
  const n = r.entryNote; if (!n) return `<td>${ndDash}</td>`;
  const f = n.figures, tip = f ? `Profit growth ${f.eps_growth_pct}%, sales growth ${f.sales_growth_pct}%, ROE ${f.roe_pct}%, debt ${f.debt_to_equity_pct}%, P/E ${f.pe}. the price feed trailing figures, current (information only: the entry rule does not read them).` : 'No figures';
  const bad = n.concerns.filter(c => !/no fundamentals/.test(c));
  return `<td style="white-space:normal;min-width:230px;max-width:330px" title="${ndEsc(tip)}">${n.strengths.length ? `<span style="color:var(--green)">${ndEsc(n.strengths.join('; '))}</span>` : ''}${n.strengths.length && bad.length ? '<br>' : ''}${bad.length ? `<span style="color:var(--amber)">${ndEsc(bad.join('; '))}</span>` : ''}${!n.strengths.length && !bad.length ? ndEsc(n.concerns[0] || 'No figures') : ''}${n.tests_passed != null ? `<span style="display:block;color:var(--text-muted);font-size:11px">Passes ${n.tests_passed} of 3 quality tests</span>` : ''}</td>`;
}];
const ND_ORDER_CELL = ['Order', r => r.ord ? r.ord.st : '', r => `<td>${ndOrdPill(r.ord)}</td>`];
// Per-tab definition over the contract: rows, filter, row class, CSV/table cells, empty message
const ND_DEFS = {
  exit: {
    rows: d => d.positions.filter(p => p.signal === 'EXIT').sort((a, b) => a.plRs - b.plRs),
    filter: (r, f) => f === 'loss' ? r.plRs < 0 : f === 'profit' ? r.plRs >= 0 : true,
    cls: () => 'row-red', empty: 'No exit signals right now.', cols: 15,
    cells: [...ND_POS_CELLS, ND_EXIT_REASON_CELL, ND_EXIT_CONCERN_CELL, ND_ORDER_CELL],
  },
  entry: {
    rows: d => d.signals.entry.slice().sort((a, b) => a.hitDays - b.hitDays || b.pctFromHigh - a.pctFromHigh),
    // signals blocked by the price cross-check are hidden unless "Show blocked" is ticked
    filter: (r, f) => (f === 'today' ? (ndCopy().flipTodayMode ? /\(0\)/.test(r.flip || '') : r.hitDays === 0) : f === 'hot' ? (r.hot52wh || r.hotTurn) : true)
      && (!(r.ord && r.ord.st === 'blk') || !!(document.getElementById('nd-show-blk') || {}).checked),
    cls: r => (r.hot52wh || r.hotTurn) ? 'row-amber' : '', empty: 'No fresh 52-week-high breakouts right now.', cols: 11,
    cells: [
      ['Signal date', r => r.date, r => `<td>${ndFmtDate(r.date)}</td>`],
      ['Stock', r => r.symbol, r => `<td class="stock-name">${ndEsc(r.symbol)}</td>`],
      ['CMP', r => r.cmp, r => `<td class="num">${ndFmtRs(r.cmp)}</td>`],
      ['Qty to buy', r => r.qtyToBuy, r => `<td class="num">${r.qtyToBuy}</td>`],
      ['Sector', r => ndSectorText(r), r => `<td style="${(r.hot52wh || r.hotTurn) ? 'color:var(--amber);' : ''}white-space:normal;min-width:150px">${ndEsc(ndSectorText(r))}</td>`],
      ['Supertrend', r => r.supertrend, r => `<td>${ndTrendPill(r.supertrend)}</td>`],
      ND_FLIP_CELL,
      ['vs 52WH %', r => r.pctFromHigh, r => `<td class="num">${r.pctFromHigh == null ? '—' : ndFmtPct(r.pctFromHigh)}</td>`],
      ['52WH hit', r => r.hitDate, r => `<td class="num">${ndFmtHit(r)}</td>`],
      ND_ENTRY_FUND_CELL,
      ND_ORDER_CELL,
    ],
  },
  addon: {
    rows: d => d.positions.filter(p => p.signal === 'ADD-ON'),
    sort: (rows, f) => rows.sort(f === 'cooldown' ? (a, b) => b.daysSinceBuy - a.daysSinceBuy : (a, b) => a.plPct - b.plPct),
    filter: () => true,
    cls: () => 'row-green', empty: 'No add-on signals right now.', cols: 11,
    cells: [
      ['Stock', r => r.symbol, r => `<td class="stock-name">${ndEsc(r.symbol)}</td>`],
      ['Qty', r => r.qty, r => `<td class="num">${r.qty}</td>`],
      ['WAC', r => r.avgCost, r => `<td class="num">${ndFmtRs(r.avgCost)}</td>`],
      ['CMP', r => r.cmp, r => `<td class="num">${ndFmtRs(r.cmp)}</td>`],
      ['P&L %', r => r.plPct, r => `<td class="num ${ndPnlCls(r.plPct)}">${ndFmtPct(r.plPct)}</td>`],
      ['Add qty', r => r.addQty, r => `<td class="num">${r.addQty}</td>`],
      ['Days since buy', r => r.daysSinceBuy, r => `<td class="num">${r.daysSinceBuy}d</td>`],
      ['Supertrend', r => r.supertrend, r => `<td>${ndTrendPill(r.supertrend)}</td>`],
      ND_FLIP_CELL,
      ['RSI14', r => r.rsi, r => `<td class="num">${r.rsi != null ? r.rsi.toFixed(1) : '—'}</td>`],
      ND_ORDER_CELL,
    ],
  },
  pos: {
    rows: d => d.positions.slice().sort((a, b) => a.plPct - b.plPct),
    filter: (r, f) => f === 'all' ? true : r.signal === f,
    cls: r => r.signal === 'EXIT' ? 'row-red' : r.signal === 'ADD-ON' ? 'row-green' : '',
    empty: 'No position data.', cols: 14,
    cells: [...ND_POS_CELLS.filter(c => c[0] !== 'vs 52WH %').flatMap(c => c[0] === 'CMP' ? [c, ['Invested Rs', r => r.qty * r.avgCost, r => `<td class="num">${ndFmtRs(r.qty * r.avgCost)}</td>`]] : [c]), ['Signal', r => r.signal, r => `<td>${ndSignalPill(r.signal)}</td>`], ND_OPT_CELL, ND_POS_CELLS.find(c => c[0] === 'vs 52WH %')],
  },
  orders: {
    rows: d => (d.orders || []).slice().sort((a, b) => (a.side === b.side ? a.symbol.localeCompare(b.symbol) : a.side === 'SELL' ? -1 : 1)),
    filter: (r, f) => f === 'all' ? true : r.side === f,
    cls: r => r.side === 'SELL' ? 'row-red' : '', empty: 'No orders in the snapshot yet. They appear here after you place them and refresh ND.', cols: 8,
    cells: [
      ['Stock', r => r.symbol, r => `<td class="stock-name">${ndEsc(r.symbol)}</td>`],
      ['Side', r => r.side, r => `<td><span class="trend-pill" style="background:${r.side === 'SELL' ? 'var(--red-soft)' : 'var(--green-soft)'};color:${r.side === 'SELL' ? 'var(--red)' : 'var(--green)'}">${r.side}</span></td>`],
      ['Qty', r => r.qty, r => `<td class="num">${r.qty}</td>`],
      ['Type', r => r.type, r => `<td>${ndEsc(r.type)}</td>`],
      ['Limit', r => r.price, r => `<td class="num">${r.price == null ? 'Market' : ndFmtRs(r.price)}</td>`],
      ['Status', r => r.status, r => `<td>${ndEsc(r.status)}</td>`],
      ['Signal', r => r.kind, r => `<td>${ndEsc(r.kind)}</td>`],
      ['Order ID', r => r.id, r => `<td class="num" style="color:var(--text-muted)">${ndEsc(r.id)}</td>`],
    ],
  },
};
function ndLiveVisible(tab) {
  const d = ndLiveData(), def = ND_DEFS[tab];
  if (!d) return { all: [], rows: [] };
  const q = ((document.getElementById('nd-search-' + tab) || {}).value || '').trim().toLowerCase();
  const f = (document.getElementById('nd-filter-' + tab) || {}).value || 'all';
  let all = def.rows(d);
  if (def.sort) all = def.sort(all, f);
  const rows = all.filter(r => def.filter(r, f) && (!q || String(r.symbol).toLowerCase().includes(q)));
  return { all, rows };
}

// AZ's rule is flip-based, so it has no 52-week-high columns in the entry, exit or positions tables
function ndCells(tab) { const def = ND_DEFS[tab], hide = (tab === 'entry' || tab === 'exit' || tab === 'pos') && ndCopy().hideEntryCols; let cells = hide ? def.cells.filter(c => !/52WH/.test(c[0])) : def.cells; if (!ndCopy().optCol) cells = cells.filter(c => c !== ND_OPT_CELL); return cells; }
function ndLiveApply(tab) {
  const def = ND_DEFS[tab];
  const { all, rows } = ndLiveVisible(tab);
  const cells = ndCells(tab);
  document.getElementById('nd-live-' + tab + '-tbody').innerHTML = rows.length
    ? rows.map(r => `<tr class="${def.cls(r)}">${cells.map(c => c[2](r)).join('')}</tr>`).join('')
    : `<tr><td colspan="${def.cols}" style="color:var(--text-muted)">${all.length ? 'No rows match the search / filter.' : def.empty}</td></tr>`;
  const foot = document.getElementById('nd-foot-' + tab);
  if (foot) foot.textContent = rows.length === all.length ? `${all.length} row${all.length === 1 ? '' : 's'}` : `${rows.length} of ${all.length} rows shown`;
  if (tab === 'entry') { // blocked-signal toggle: label with the count, hidden when there are none
    const nb = all.filter(r => r.ord && r.ord.st === 'blk').length, wrap = document.getElementById('nd-blk-wrap'), lab = document.getElementById('nd-blk-label');
    if (wrap) wrap.style.display = nb ? 'inline-flex' : 'none';
    if (lab) lab.textContent = `Show blocked (${nb})`;
    if (foot && nb && !(document.getElementById('nd-show-blk') || {}).checked) foot.textContent = rows.length === all.length - nb ? `${rows.length} row${rows.length === 1 ? '' : 's'} · ${nb} blocked hidden` : foot.textContent + ` · ${nb} blocked hidden`;
  }
}

function ndLiveTab(name) {
  if (!ND_TABS.includes(name)) name = 'exit';
  ND_TABS.forEach(t => {
    document.getElementById('nd-panel-' + t).classList.toggle('active', t === name);
    const btn = document.querySelector('#page-ndlive .ndm-tab[data-tab="' + t + '"]');
    if (btn) btn.classList.toggle('active', t === name);
  });
  try { localStorage.setItem(ND_TAB_KEY, name); } catch (e) {}
  if (name === 'perf') { try { d2Ensure(); } catch (e) {} }   // the Performance panel is filled by the dashboard renderers: refresh it for the current workspace
}


function ndLiveRender(d) {
  const m = d.meta, cap = d.capital, rules = d.rules;
  const set = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
  const cp = ndCopy();
  set('nd-live-title', '/ ' + (cp.liveTitle || '')); set('nd-live-subtitle', cp.liveSub || ''); set('nd-entry-hint', cp.entryHint || ''); set('nd-pos-hint-t', cp.posHint || '');
  { const lg = document.getElementById('nd-logo'); if (lg) lg.innerHTML = `<b>${ndEsc(cp.logoA || '')}${cp.logoB ? `<em>${ndEsc(cp.logoB)}</em>` : ''}</b><span>${ndEsc(cp.logoSub || '')}</span>`; }
  document.querySelectorAll('#nd-live-entry-table thead th, #nd-live-exit-table thead th, #nd-live-pos-table thead th').forEach(th => { th.style.display = ((cp.hideEntryCols && /52WH/.test(th.textContent)) || (th.classList.contains('opt-col') && !cp.optCol)) ? 'none' : ''; });

  const ranD = new Date(m.computedAt);
  wsPaintFresh();

  // Data freshness — static snapshot, so show the market date honestly (not a fake "LIVE")
  const statusEl = document.getElementById('nd-live-status');
  const md = m.marketDate ? new Date(m.marketDate + 'T00:00:00') : null;
  if (md && !isNaN(md)) {
    const ageDays = Math.floor((Date.now() - md.getTime()) / 86400000);
    set('nd-live-mdate', md.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' }) + ' close');
    if (statusEl) {
      const ok = ageDays <= (rules.staleDays ?? 3);
      statusEl.className = 'ndm-status ' + (ok ? 'ok' : 'stale');
      statusEl.textContent = ok ? 'DATA CURRENT' : 'STALE · ' + ageDays + 'd old';
      statusEl.title = ok ? '' : 'Refresh the backtester screens, then re-run compute_nd252_live_signals.py';
    }
  } else {
    set('nd-live-mdate', 'unknown');
    if (statusEl) { statusEl.className = 'ndm-status stale'; statusEl.textContent = 'DATE UNKNOWN'; }
  }

  // When the live holdings were last pulled (separate from market-data date and compute time)
  const fd = m.fetchedAt ? new Date(m.fetchedAt) : null;
  if (!fd || isNaN(fd)) set('nd-pos-fetched', 'positions fetched: unknown');
  else {
    const hasTime = !/T00:00:00/.test(m.fetchedAt); // midnight stamp = date-only
    set('nd-pos-fetched', 'positions fetched: ' + fd.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
      + (hasTime ? ', ' + fd.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }) : ''));
  }

  // Strategy-specific copy comes from the workspace's rules, not hardcoded in the page
  const addSub = document.getElementById('nd-addon-sub');
  if (addSub && rules.addOn === false) addSub.textContent = 'Averaging is OFF for swing shares (user rule, from 30-Nov-26): losers are held to the Supertrend-red exit, never added to';
  else if (addSub && rules.addTriggerPct != null) {
    addSub.textContent = rules.addTriggerPct >= 0 ? `Position in loss · Supertrend green · once every ${rules.addCooldownDays} days`
      : `P&L ≤ ${String(rules.addTriggerPct).replace('-', '−')}% vs WAC · Supertrend green · ${rules.addCooldownDays}-day cooldown met`;
  }

  const n = s => d.positions.filter(p => p.signal === s).length;
  const exitN = n('EXIT'), addN = n('ADD-ON'), entryN = d.signals.entry.length;
  set('nd-live-holdings-count', m.positionCount ?? '—');
  set('nd-live-invested', d.positions.length ? ndFmtRs(cap.invested) : '—');
  set('nd-live-tier', ndFmtRs(cap.tierSize));
  const combinedEl = document.getElementById('nd-live-combined-pl');
  combinedEl.textContent = ndFmtRs(cap.combined);
  combinedEl.className = 'ndm-kpi-val' + (cap.combined == null ? '' : cap.combined >= 0 ? ' green' : ' red');
  { const ae = document.getElementById('nd-live-avgpos'), as = document.getElementById('nd-live-avgpos-sub'), N0 = d.positions.length;
    if (ae) { ae.textContent = N0 && cap.invested > 0 ? ndFmtRs(cap.invested / N0) : '—'; if (as) as.textContent = N0 ? `invested ÷ ${N0} open` : ' '; } }
  { const re = document.getElementById('nd-live-roic'), rs = document.getElementById('nd-live-roic-sub');
    if (re) { const ok = cap.invested > 0 && cap.combined != null, r = ok ? cap.combined / cap.invested * 100 : null;
      re.textContent = ok ? (r >= 0 ? '+' : '−') + Math.abs(r).toFixed(2) + '%' : '—';
      re.className = 'ndm-kpi-val' + (ok ? (r >= 0 ? ' green' : ' red') : '');
      if (rs) rs.textContent = ok ? 'P&L ÷ invested' : ' '; } }
  { // portfolio health strip (all from the open positions in the contract)
    const P = d.positions, N = P.length, trig = rules.addTriggerPct != null ? rules.addTriggerPct : -6;
    const put = (id, txt, cls, sub) => { const el = document.getElementById(id); if (el) { el.textContent = txt; el.className = 'ndm-kpi-val' + (cls ? ' ' + cls : ''); } const s = document.getElementById(id + '-sub'); if (s) s.textContent = sub || ' '; };
    if (!N) { put('nd-h-profit', '—'); put('nd-h-deep', '—'); put('nd-h-sma', '—'); put('nd-h-age', '—'); }
    else {
      const win = P.filter(p => p.plPct > 0).length, pct = win / N * 100;
      put('nd-h-profit', pct.toFixed(0) + '%', pct >= 60 ? 'green' : pct >= 45 ? '' : 'red', `${win} of ${N}`);
      const deep = P.filter(p => p.plPct != null && p.plPct <= trig).length;
      put('nd-h-deep', String(deep), deep / N > 0.25 ? 'red' : '', `≤ ${String(trig).replace('-', '−')}% vs WAC`);
      const withSma = P.filter(p => p.sma200 != null), below = withSma.filter(p => p.cmp < p.sma200).length;
      put('nd-h-sma', withSma.length ? String(below) : '—', withSma.length && below / withSma.length > 0.3 ? 'red' : '', withSma.length ? `of ${withSma.length} with data` : 'no 200 SMA data');
      const ages = P.map(p => p.ageDays).filter(a => a != null && !isNaN(a));
      put('nd-h-age', ages.length ? Math.round(ages.reduce((a, b) => a + b, 0) / ages.length) + 'd' : '—');
    }
  }
  set('nd-live-entry-count', entryN); set('nd-live-exit-count', exitN); set('nd-live-addon-count', addN);
  set('nd-tabcount-exit', exitN); set('nd-tabcount-entry', entryN); set('nd-tabcount-addon', addN); set('nd-tabcount-pos', d.positions.length);

  { const cp2 = ndCopy(), sel = document.getElementById('nd-filter-entry');
    if (cp2.entryEmpty) ND_DEFS.entry.empty = cp2.entryEmpty;
    ND_DEFS.orders.empty = `No orders in the snapshot yet. They appear here after you place them and refresh ${(WORKSPACES[WS.id] || {}).label || 'the workspace'}.`;
    if (sel && cp2.entryFilter) [...sel.options].forEach((o, i) => { o.textContent = cp2.entryFilter[i] || o.textContent; }); }
  ND_TABS.filter(t => t !== 'perf').forEach(ndLiveApply);
  ndRenderStale(d);
  ndExtras(true).then(ex => {
    const dd = ndLiveData(); if (!dd) return;
    dd.signals.entry.forEach(e => { e.ord = ndOrderState(ex, e.symbol, 'BUY', e.qtyToBuy); });
    dd.signals.entry.forEach(r => { r.entryNote = (ex.entryNotes || {})[r.symbol] || null; });   // Fundamentals column of the Entry signals table (user, 2026-12-25)
    dd.positions.forEach(p => { if (p.signal === 'EXIT') p.exitNote = (ex.exitNotes || {})[p.symbol] || null; });   // Reason for exit and Fundamental concerns columns (user, 2026-12-25)
    dd.positions.forEach(p => { if (p.signal === 'EXIT') p.ord = ndOrderState(ex, p.symbol, 'SELL', p.qty); else if (p.signal === 'ADD-ON') p.ord = ndOrderState(ex, p.symbol, 'BUY', p.addQty); });
    const kindOf = o => o.side === 'SELL' ? (dd.positions.some(p => p.signal === 'EXIT' && p.symbol === o.symbol) ? 'Exit' : 'Sell')
      : dd.positions.some(p => p.signal === 'ADD-ON' && p.symbol === o.symbol) ? 'Add-on' : dd.signals.entry.some(e => e.symbol === o.symbol) ? 'Entry' : (dd.positions.some(p => p.symbol === o.symbol) ? 'Buy' : (ndCopy().otherOrderKind || 'Buy'));
    dd.orders = ex.orders.filter(o => ndOwnOrder(o, dd)).map(o => ({ id: o.order_id, symbol: o.symbol, side: o.side, qty: o.qty, type: o.order_type + (o.amo === false ? ' (today, lapses)' : ' · after-market'), price: o.price, status: o.status === 'PENDING' ? 'Pending' : o.status, kind: kindOf(o) }));
    const cnt = st => dd.signals.entry.filter(e => e.ord && e.ord.st === st).length;
    const sub = (id, t) => { const el = document.getElementById(id); if (el) el.textContent = t; };
    const eo = cnt('ok'), eb = cnt('blk'), en = dd.signals.entry.length;
    const xs = dd.positions.filter(p => p.signal === 'EXIT'), as = dd.positions.filter(p => p.signal === 'ADD-ON');
    sub('nd-live-entry-sub', ex.hasOrders ? `${eo} ordered${eb ? ' · ' + eb + ' blocked' : ''}` : '\u00a0');
    sub('nd-live-exit-sub', ex.hasOrders ? `${xs.filter(p => p.ord && p.ord.st === 'ok').length} of ${xs.length} ordered` : '\u00a0');
    sub('nd-live-addon-sub', ex.hasOrders ? `${as.filter(p => p.ord && p.ord.st === 'ok').length} of ${as.length} ordered` : '\u00a0');
    sub('nd-tabcount-orders', dd.orders.length);
    sub('nd-orders-sub', ex.hasOrders ? `After-market orders placed through ${WORKSPACES[WS.id].label}; they fill at the next session's open. Status as of ${ex.fetchedAt ? new Date(ex.fetchedAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : 'unknown time'}.` : 'Order snapshot not found.');
    ND_TABS.filter(t => t !== 'perf').forEach(ndLiveApply);
  });
  let saved = 'exit';
  try { saved = localStorage.getItem(ND_TAB_KEY) || 'exit'; } catch (e) {}
  ndLiveTab(saved);
}

