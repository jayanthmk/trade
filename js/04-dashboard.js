// ── DASHBOARD 2.0 (renders the active workspace's contract data) ─────────────
function d2Compact(v) {
  const a = Math.abs(v), s = v < 0 ? '−' : '';
  if (a >= 1e7) return s + '₹' + (a / 1e7).toFixed(2) + 'Cr';
  if (a >= 1e5) return s + '₹' + (a / 1e5).toFixed(1) + 'L';
  if (a >= 1e3) return s + '₹' + (a / 1e3).toFixed(a >= 1e4 ? 0 : 1) + 'k';
  return s + '₹' + Math.round(a);
}
const d2Signed = v => v == null ? '—' : (v >= 0 ? '+' : '−') + '₹' + Math.abs(Math.round(v)).toLocaleString('en-IN');
const d2Cls = v => v == null || v === 0 ? '' : v > 0 ? 'pos' : 'neg';

function d2FyBounds(now) {
  const y = now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1;
  return { start: new Date(y, 3, 1), label: `FY ${y}–${String(y + 1).slice(2)}` };
}

// Equity = fixed starting capital + realised + unrealised P&L, day by day (engine-built from daily closes).
// Deposits are ignored by design, so adding capital never moves the line.
function d2CurveSvg(d, uid) {
  uid = uid || 'd2';
  const eq = d.equity || [], base = d.capital.initial;
  if (eq.length < 2 || !base) return '<div class="d2-empty">' + (WS.id === 'az' ? 'The equity curve starts with the first snapshot and adds one point each time you refresh, so it fills in over the coming days.' : 'Equity curve needs daily price history — run build_nd252_daily_closes.py, then the signal engine.') + '</div>';
  const ser = eq.map(r => ({ t: new Date(r.date + 'T00:00:00').getTime(), y: r.equity, pnl: r.pnl }));
  const W = 900, H = 220, L = 66, R = 22, T = 16, B = 26;
  const ys = ser.map(p => p.y).concat(base);
  let lo = Math.min(...ys), hi = Math.max(...ys);
  const pad = Math.max((hi - lo) * 0.18, 500); lo -= pad; hi += pad;
  const t0 = ser[0].t, t1 = Math.max(ser[ser.length - 1].t, t0 + 86400000);
  const X = t => L + (t - t0) / (t1 - t0) * (W - L - R), Y = v => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  const fmtAxis = v => (hi - lo) < 1e5 ? '₹' + Math.round(v).toLocaleString('en-IN') : d2Compact(v);
  const last = ser[ser.length - 1], up = last.y >= base, col = up ? 'var(--green)' : 'var(--red)';
  let g = '';
  for (let i = 0; i <= 4; i++) {
    const v = lo + (hi - lo) * i / 4, y = Y(v);
    g += `<path d="M${L} ${y.toFixed(1)}H${W - R}" stroke="var(--border)" stroke-dasharray="3 5"/><text x="${L - 7}" y="${(y + 3).toFixed(1)}" text-anchor="end" fill="var(--text-muted)" font-size="10">${fmtAxis(v)}</text>`;
  }
  const line = ser.map((p, i) => (i ? 'L' : 'M') + X(p.t).toFixed(1) + ' ' + Y(p.y).toFixed(1)).join(' ');
  const area = line + ` L${X(last.t).toFixed(1)} ${Y(base).toFixed(1)} L${X(t0).toFixed(1)} ${Y(base).toFixed(1)}Z`;
  let ticks = '';
  const n = 5;
  for (let i = 0; i <= n; i++) {
    const t = t0 + (t1 - t0) * i / n;
    ticks += `<text x="${X(t).toFixed(1)}" y="${H - 8}" text-anchor="${i === 0 ? 'start' : i === n ? 'end' : 'middle'}" fill="var(--text-muted)" font-size="10">${new Date(t).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}</text>`;
  }
  const dot = document.getElementById(uid + '-leg-dot'); if (dot) dot.style.background = col;
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Equity curve: starting capital plus cumulative P&L">
    <defs><linearGradient id="${uid}area" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="${col}" stop-opacity=".22"/><stop offset="1" stop-color="${col}" stop-opacity="0"/></linearGradient></defs>
    ${g}<path d="${area}" fill="url(#${uid}area)"/>
    <path d="M${L} ${Y(base).toFixed(1)}H${W - R}" stroke="var(--amber)" stroke-width="1.5" stroke-dasharray="5 5"/>
    <path d="${line}" fill="none" stroke="${col}" stroke-width="2.6"/>
    <circle cx="${X(last.t).toFixed(1)}" cy="${Y(last.y).toFixed(1)}" r="3.8" fill="${col}"/>${ticks}
    <text x="${W - R}" y="11" text-anchor="end" fill="var(--text-muted)" font-size="10.5">Axis zoomed: spans ${((hi - lo) / base * 100).toFixed(2)}% of starting capital</text></svg>`;
}

function tradingDaysSince(isoDate) { // Mon–Fri only, same rule as the Re-entry Watchlist
  const from = new Date(isoDate + 'T00:00:00'), to = new Date(); to.setHours(0, 0, 0, 0);
  let n = 0; for (let t = new Date(from.getTime() + 86400000); t <= to; t.setDate(t.getDate() + 1)) { const w = t.getDay(); if (w && w < 6) n++; }
  return n;
}

function d2Queues(d) {
  const P = d.positions, closed = d.closed || [];
  const hasSma = P.some(p => p.sma200 != null);
  const sma200 = P.filter(p => p.sma200 != null && p.cmp < p.sma200).sort((a, b) => (a.cmp / a.sma200) - (b.cmp / b.sma200));
  const longloss = P.filter(p => p.ageDays > 90 && p.plPct < 0).sort((a, b) => b.ageDays - a.ageDays);
  const addon = P.filter(p => p.signal === 'ADD-ON').sort((a, b) => a.plPct - b.plPct);
  const openSyms = new Set(P.map(p => p.symbol)), last = {};
  closed.forEach(c => { if (!last[c.symbol] || c.exitDate > last[c.symbol].exitDate) last[c.symbol] = c; });
  const reentry = Object.values(last).filter(c => !openSyms.has(c.symbol) && tradingDaysSince(c.exitDate) >= 6)
    .map(c => ({ ...c, days: tradingDaysSince(c.exitDate) })).sort((a, b) => a.days - b.days);
  return { hasSma, sma200, longloss, addon, reentry };
}

function d2Attn(kind) {
  const d = WS.data[WS.id]; if (!d) return;
  if (kind === 'addon') { // full detail already lives on Swing Trading (swing) and Covered Call > Shares (averaging)
    const sh = d2ShareStats();
    if (!d2Queues(d).addon.length && sh && (sh.due || sh.wait)) { d2Go('covcall', 'shares-addon'); return; }
    const btn = document.querySelector('.app-header .nav-tab[data-page="ndlive"]');
    if (btn && wsHasPage(WS.id, 'ndlive')) { showPage('ndlive', btn); ndLiveTab('addon'); }
    return;
  }
  const q = d2Queues(d), dr = document.getElementById('d2-attn-drawer');
  const items = document.querySelectorAll('.d2-attn-item');
  const idx = { sma200: 0, longloss: 1, reentry: 2 }[kind];
  if (dr.dataset.kind === kind && dr.style.display !== 'none') { dr.style.display = 'none'; dr.dataset.kind = ''; items.forEach(i => i.classList.remove('open')); return; }
  dr.dataset.kind = kind; dr.style.display = 'block';
  items.forEach((i, n) => i.classList.toggle('open', n === idx));
  const tbl = (head, rows) => `<table><thead><tr>${head.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>`;
  if (kind === 'sma200') {
    dr.innerHTML = !q.hasSma ? '<div class="d2-none">200-day average data isn\'t available for this workspace yet.</div>'
      : !q.sma200.length ? '<div class="d2-none">No open position is below its 200-day average.</div>'
      : tbl(['Stock', 'CMP', '200 SMA', 'vs 200 SMA', 'P&L %'], q.sma200.map(p => `<tr><td>${ndEsc(p.symbol)}</td><td>${ndFmtRs(p.cmp)}</td><td>${ndFmtRs(p.sma200)}</td><td class="neg">${ndFmtPct((p.cmp / p.sma200 - 1) * 100)}</td><td class="${ndPnlCls(p.plPct)}">${ndFmtPct(p.plPct)}</td></tr>`));
  } else if (kind === 'longloss') {
    dr.innerHTML = !q.longloss.length ? '<div class="d2-none">No position has been in loss for more than 90 days.</div>'
      : tbl(['Stock', 'Age', 'P&L %', 'P&L ₹'], q.longloss.map(p => `<tr><td>${ndEsc(p.symbol)}</td><td>${p.ageDays}d</td><td class="neg">${ndFmtPct(p.plPct)}</td><td class="neg">${ndFmtRs(p.plRs)}</td></tr>`));
  } else {
    dr.innerHTML = !q.reentry.length ? '<div class="d2-none">No exited stock has completed its 6-trading-day cooldown (no exits recorded yet).</div>'
      : `<div class="d2-none" style="padding:0 0 8px"><b>No action.</b> These exits are allowed to come back after the 6-trading-day cooldown, but only through the normal entry rule: ${d2ReentryRule()}. They appear in Swing Trading entry signals when they qualify.</div>` + tbl(['Stock', 'Last closed', 'Days since', 'Last P&L %'], q.reentry.map(c => `<tr><td>${ndEsc(c.symbol)}</td><td>${ndFmtDate(c.exitDate)}</td><td>${c.days}</td><td class="${ndPnlCls(c.plPct)}">${ndFmtPct(c.plPct)}</td></tr>`));
  }
}

// ── Investment shares (the covered-call universe) on the ND Dashboard: signals, averaging, cooldown (user, 2026-11-16) ──
function d2ShareStats() {
  const cc = (window._cc && window._ccWs === WS.id) ? window._cc : null, rows = cc && cc.shares && cc.shares.rows;
  if (!rows) return null;
  const sh = cc.shares;
  return { rows, exits: sh.exits || [], entries: sh.entries || [], cool: ((cc.rules || {}).averaging_cooldown_days) || 7,
           due: rows.filter(r => r.avg_status === 'ADD').length, wait: rows.filter(r => r.avg_status === 'WAIT').length };
}
function d2AddonCard() {
  const st = d2ShareStats(), d = WS.data[WS.id], el = document.getElementById('d2-a-addon'), dd = document.getElementById('d2-a-addon-d');
  if (!st || !d || !el || !dd) return;
  const swing = d2Queues(d).addon.length;
  el.innerHTML = swing + st.due;
  dd.innerHTML = `${swing} swing · ${st.due} share${st.due === 1 ? '' : 's'} due` + (st.wait ? ` · ${st.wait} waiting (cooldown)` : '') + ' →';
}
function d2SharesPanel(cc) {
  const wrap = document.getElementById('d2-shares-wrap'), st = d2ShareStats();
  if (!wrap || !st) return;
  const R = st.rows, cool = st.cool, exitSyms = new Set(st.exits.map(e => e.symbol));
  const dueDate = r => { if (!r.last_add) return null; const [yy, mm, dd] = r.last_add.split('-').map(Number); return new Date(Date.UTC(yy, mm - 1, dd + cool)).toISOString().slice(0, 10); };
  const status = r => exitSyms.has(r.symbol) ? ['SELL', 'Sell all: red and in profit', 0]
    : r.avg_status === 'ADD' ? ['ADD', `Add ${r.add_qty} share${r.add_qty === 1 ? '' : 's'} (₹${icNum(r.add_value_rs, 0)})`, 1]
    : r.avg_status === 'WAIT' ? ['WAIT', 'Cooldown · due ' + (dueDate(r) ? ndFmtDate(dueDate(r)) : '—'), 2]
    : r.colour === 'red' ? ['NO', 'Red: hold, no averaging', 3] : r.pl_pct > 0 ? ['NO', 'In profit: nothing to average', 3] : ['NO', 'Not down enough to average', 3];
  const pill = (k, t) => { const c = { SELL: 'var(--red)', ADD: 'var(--green)', WAIT: 'var(--amber)', NO: 'var(--text-muted)' }[k]; return `<span style="color:${c};${k === 'ADD' || k === 'SELL' ? 'font-weight:700' : ''}">${ndEsc(t)}</span>`; };
  const tbl = ccTbl('d2_shares', {
    title: 'Investment shares', hint: `The options universe: exit when the Supertrend is red and the position is in profit; average (1/10 of the holding) when green and down 6% or more, once every ${cool} days. Cooldown dates are counted from your last averaging buy.`,
    rows: R, search: r => r.symbol, empty: 'No data.', sort: [7, 1], rowCls: r => (status(r)[0] === 'ADD' || status(r)[0] === 'SELL') ? 'row-green' : '',
    cols: [
      { h: 'Stock', txt: true, v: r => r.symbol, c: r => `<b class="stk">${ndEsc(r.symbol)}</b>` },
      { h: 'Qty', num: true, v: r => r.qty, c: r => r.qty },
      { h: 'Avg cost', num: true, v: r => r.avg_cost, c: r => '₹' + icNum(r.avg_cost) },
      { h: 'Price', num: true, v: r => r.spot, c: r => '₹' + icNum(r.spot) },
      { h: 'P&L %', num: true, v: r => r.pl_pct, c: r => `<span class="${r.pl_pct >= 0 ? 'pos' : 'neg'}">${r.pl_pct >= 0 ? '+' : ''}${r.pl_pct.toFixed(1)}%</span>` },
      { h: 'P&L ₹', num: true, v: r => r.pl_rs, c: r => `<span class="${r.pl_rs >= 0 ? 'pos' : 'neg'}">${r.pl_rs >= 0 ? '+' : '−'}₹${icNum(Math.abs(r.pl_rs), 0)}</span>` },
      { h: 'Supertrend', txt: true, v: r => r.colour, c: r => `<span style="color:var(--${r.colour === 'green' ? 'green' : 'red'})">● ${r.colour}</span>${r.flip_date ? ' <span style="color:var(--text-muted)">since ' + ndFmtDate(r.flip_date) + '</span>' : ''}` },
      { h: 'Signal', txt: true, v: r => status(r)[2] * 1000 + (status(r)[0] === 'WAIT' && dueDate(r) ? new Date(dueDate(r)).getTime() / 1e11 : 0), c: r => pill(status(r)[0], status(r)[1]) },
    ],
  });
  const ent = st.entries.length ? `<div class="d2-edge-foot" style="border:0;color:var(--green)"><b>Entry signals:</b> ${st.entries.map(e => ndEsc(e.symbol) + (e.qty_to_buy ? ' ×' + e.qty_to_buy : '')).join(', ')}</div>` : '';
  wrap.innerHTML = tbl + ent;
  wrap.style.display = '';
  ccTblApply('d2_shares');
}

// Re-entry is a watchlist, not an alert: a stock you exited is only bought again through the normal entry rule (user, 2026-11-16)
const d2ReentryRule = () => WS.id === 'az' ? 're-enter only when the Supertrend flips to green' : 're-enter only on a fresh 52-week high with green Supertrend';

// Order status + cross-check, read from the committed snapshots (a browser cannot call the ND MCP)
function ndCopy() { return (WORKSPACES[WS.id] || {}).copy || {}; }
function ndExtras(force) {
  const wsCfg = WORKSPACES[WS.id] || {}, ND_ORD_URL = wsCfg.ordersUrl, ND_XC_URL = wsCfg.crosscheckUrl, ND_GD_URL = wsCfg.guardUrl, ND_CH_URL = ccUrlFor(WS.id).replace('covered_call_signals.json', 'data/ha_chart_asof.json'), ND_EN_URL = wsCfg.exitNotesUrl, ND_UN_URL = WS.id === 'az' ? ccUrlFor(WS.id).replace('covered_call_signals.json', 'data/fno_universe.json') : null;
  window._ndXs = window._ndXs || {};
  if (!force && window._ndXs[WS.id]) return window._ndXs[WS.id];
  const get = u => u ? fetch(u + '?t=' + Date.now()).then(r => r.ok ? r.json() : null).catch(() => null) : Promise.resolve(null);
  window._ndXs[WS.id] = Promise.all([get(ND_ORD_URL), get(ND_XC_URL), get(ND_GD_URL), get(ND_CH_URL), get(ND_UN_URL), get(ND_EN_URL), ndHolLoad()]).then(([o, x, gd, ch, un, en]) => {
    const orders = (o && o.orders) || [], amo = {}, blocked = {};
    orders.filter(r => ndIsPending(r.status) && r.amo !== false).forEach(r => { const k = r.symbol + '|' + r.side; amo[k] = (amo[k] || 0) + (r.qty || 0); });
    ((x && x.results) || []).filter(r => !r.ok).forEach(r => { blocked[r.symbol] = (r.reasons || []).join('; '); });
    return { orders, amo, blocked, fetchedAt: o && o.fetched_at, hasOrders: !!o, guard: gd, chartAsOf: ch && ch.as_of, hasChartMeta: !!ND_CH_URL, fnoUni: un, exitNotes: (en && en.rows) || {}, entryNotes: (en && en.entry_rows) || {} };
  });
  return window._ndXs[WS.id];
}
// AZ (user, 2026-11-09): orders for stocks that are not part of this dashboard (the old sheet dashboard's own orders) are ignored everywhere on the page.
function ndOwnOrder(o, d) {
  if (!ndCopy().hideOtherOrders || !d) return true;
  return (d.signals.entry || []).some(e => e.symbol === o.symbol) || (d.positions || []).some(p => p.symbol === o.symbol);
}
// Order still live at the exchange. ND writes PENDING; AZ writes AMO REQ RECEIVED / OPEN / TRIGGER PENDING (user, 2026-12-16: AZ exits showed 'Not ordered' while the orders were in).
const ND_PENDING_ST = new Set(['PENDING', 'TRANSIT', 'AMO REQ RECEIVED', 'OPEN', 'TRIGGER PENDING']);
const ndIsPending = st => ND_PENDING_ST.has(String(st || '').toUpperCase());
// 'ok' = a pending after-market order covers the signal quantity, 'blk' = blocked by the cross-check, 'none' = nothing placed
function ndOrderState(ex, sym, side, qty) {
  if (!ex) return { st: '', why: '' };
  if (ex.blocked[sym] && !((ex.amo[sym + '|' + side] || 0) >= qty)) return { st: 'blk', why: ex.blocked[sym] };
  if (!ex.hasOrders) return { st: '', why: '' }; // no order snapshot: say nothing rather than claim "not ordered"
  return (ex.amo[sym + '|' + side] || 0) >= qty ? { st: 'ok', why: '' } : { st: 'none', why: '' };
}
const ndOrdPill = o => !o || !o.st ? ndDash : o.st === 'ok' ? '<span class="ord-pill ok">Ordered</span>' : o.st === 'blk' ? `<span class="ord-pill blk" title="${ndEsc(o.why)}">Blocked</span>` : '<span class="ord-pill none">Not ordered</span>';

// ── Staleness alerts: tell the user when /nd-refresh is overdue ─────────────────────────────────────
// IST clock; ?ndnow=2026-11-10T10:00 simulates a time for testing. Trading days = Mon-Fri minus market-data/nse_holidays.json.
function ndNowIst() {
  let q = null; try { q = new URLSearchParams(location.search).get('ndnow'); } catch (e) {}
  if (q) { const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(q); if (m) return { iso: `${m[1]}-${m[2]}-${m[3]}`, mins: +m[4] * 60 + +m[5], dow: new Date(`${m[1]}-${m[2]}-${m[3]}T12:00:00Z`).getUTCDay() }; }
  const p = {}; new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', weekday: 'short' })
    .formatToParts(new Date()).forEach(x => { p[x.type] = x.value; });
  return { iso: `${p.year}-${p.month}-${p.day}`, mins: +p.hour * 60 + +p.minute, dow: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday) };
}
const ndIsoAdd = (iso, n) => { const t = new Date(iso + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const ndDowOf = iso => new Date(iso + 'T12:00:00Z').getUTCDay();
// NSE holidays (user, 2026-12-26): market-data/nse_holidays.json; a weekday listed there is not a trading day. Missing file = Mon-Fri only.
window._nseHol = window._nseHol || null;
const ndHolLoad = () => window._nseHolP || (window._nseHolP = fetch('market-data/nse_holidays.json?t=' + Date.now()).then(r => r.ok ? r.json() : null).catch(() => null).then(j => { window._nseHol = new Set((j && j.holidays) || []); return window._nseHol; }));
ndHolLoad();
const ndIsTd = iso => ![0, 6].includes(ndDowOf(iso)) && !(window._nseHol && window._nseHol.has(iso));
const ndNextWeekday = iso => { let d = ndIsoAdd(iso, 1); while (!ndIsTd(d)) d = ndIsoAdd(d, 1); return d; };
const ndPrevWeekday = iso => { let d = ndIsoAdd(iso, -1); while (!ndIsTd(d)) d = ndIsoAdd(d, -1); return d; };
// The most recent session whose closing data should already be published (backtester posts ~16:00 IST; allow until 16:30)
function ndExpectedSession(now) {
  if (ndIsTd(now.iso) && now.mins >= 16 * 60 + 30) return now.iso;
  return ndPrevWeekday(now.iso);
}
// Freshness label: market data date, when the source published it, when we last pulled/refreshed, and how long ago (amber when the market is open and it is over two hours)
const wsFmtT = (iso, withDate) => { const x = new Date(iso); if (!iso || isNaN(x)) return null;
  const o = { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false };
  const t = x.toLocaleTimeString('en-GB', o), day = x.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }), today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
  return (day === today && !withDate ? '' : ndFmtDate(day) + ' ') + t; };
const wsAgo = iso => { const m = Math.round((Date.now() - new Date(iso)) / 60000); return isNaN(m) ? '' : m < 1 ? 'just now' : m < 60 ? m + ' min ago' : m < 1440 ? Math.floor(m / 60) + 'h ' + (m % 60) + 'm ago' : Math.floor(m / 1440) + ' d ago'; };
const wsLiveStamp = cc => cc ? (cc.live_pull_at || cc.live_prices_at || null) : null;   // the pull's own time, not the engine's same-day copy
function wsFresh(meta, extra) {
  const m = meta || {}, cc = WS.cc[WS.id] || null, live = (extra && extra.livePricesAt) || wsLiveStamp(cc);
  const stamps = [m.fetchedAt, m.computedAt, live].filter(x => x && !isNaN(new Date(x)));
  const last = stamps.length ? stamps.reduce((a, b) => (new Date(a) > new Date(b) ? a : b)) : null;
  const mins = last ? Math.round((Date.now() - new Date(last)) / 60000) : null;
  const wd = new Date(new Date().toLocaleString('en-US', { timeZone: 'Asia/Kolkata' })), hm = wd.getHours() * 60 + wd.getMinutes(), mktOpen = wd.getDay() >= 1 && wd.getDay() <= 5 && hm >= 555 && hm <= 930;
  const stale = mktOpen && mins != null && mins > 120;   // user, 2026-11-30: no warning during market hours unless the last refresh is over 2 hours old
  const parts = [];
  parts.push('Market data ' + (m.marketDate ? ndFmtDate(m.marketDate) : 'date unknown') + (m.sourceAt ? ' (published ' + wsFmtT(m.sourceAt) + ')' : ''));
  if (last) parts.push('refreshed ' + wsFmtT(last) + ' IST · ' + wsAgo(last));
  const tip = ['Market data date: ' + (m.marketDate || '?'), m.sourceAt ? 'Prices published by the source: ' + wsFmtT(m.sourceAt, true) + ' IST' : null,
    m.fetchedAt ? 'Holdings pulled: ' + wsFmtT(m.fetchedAt, true) + ' IST' : null, m.computedAt ? 'Signals computed: ' + wsFmtT(m.computedAt, true) + ' IST' : null,
    live ? 'Live prices (options): ' + wsFmtT(live, true) + ' IST' : 'Live prices: not pulled today'].filter(Boolean).join('\n');
  // green = market data is from the last session whose close is published AND the holdings were pulled after that close; red otherwise (user, 2026-11-16)
  const nowI = ndNowIst(), exp = ndExpectedSession(nowI);
  const mdOk = !!m.marketDate && m.marketDate >= exp;
  const pulledAt = [m.fetchedAt, live].filter(x => x && !isNaN(new Date(x))).sort().pop() || null, hOk = !pulledAt || new Date(pulledAt) >= new Date(exp + 'T15:30:00+05:30');   // user 2027-01-01: the newest broker pull counts (holdings OR live option prices), see wsFreshParts
  const ok = mdOk && hOk && !stale;
  const why = [!mdOk ? `Market data is ${m.marketDate ? ndFmtDate(m.marketDate) : 'unknown'}; the latest published close is ${ndFmtDate(exp)}` : null,
    !hOk ? `The last broker pull was before the ${ndFmtDate(exp)} close` : null, stale ? 'The market is open and the last refresh is over two hours old' : null].filter(Boolean);
  return { text: parts.join(' · ') + (stale ? ' · refresh overdue' : ''), tip: tip + String.fromCharCode(10) + (ok ? 'Up to date as of the last market close' : 'NOT up to date: ' + why.join('; ')), stale, ok };
}
// Two separate sources, shown as two labelled pills (user, 2026-11-17): (1) BROKER data = holdings, positions, orders and live option prices pulled from ND / AZ;
// (2) BACKTESTER signals = the daily close prices, Supertrend and 52-week highs the backtester publishes after the market closes.
function wsFreshParts(meta) {
  const m = meta || {}, cc = WS.cc[WS.id] || null, live = wsLiveStamp(cc), label = (WORKSPACES[WS.id] || {}).label || '';
  const nowI = ndNowIst(), exp = ndExpectedSession(nowI), f = wsFresh(m);
  const pulled = [m.fetchedAt, live].filter(x => x && !isNaN(new Date(x))).sort().pop() || null;
  const mdOk = !!m.marketDate && m.marketDate >= exp;
  const hOk = !pulled || new Date(pulled) >= new Date(exp + 'T15:30:00+05:30');   // user 2027-01-01: the newest broker pull counts (holdings OR live option prices); the option refresh pulls positions and prices, not holdings, so the holdings stamp alone kept this red after a post-close pull
  const bOk = hOk && !f.stale;
  const broker = {
    ok: bOk,
    text: pulled ? `<b>${ndEsc(label)} broker data</b> pulled ${wsFmtT(pulled, true)} IST · ${wsAgo(pulled)}` : `<b>${ndEsc(label)} broker data</b> not pulled yet`,
    tip: ['Holdings, positions, orders and live option prices from the broker (ND / AZ MCP).', m.fetchedAt ? 'Holdings pulled: ' + wsFmtT(m.fetchedAt, true) + ' IST' : null,
      live ? 'Live option prices: ' + wsFmtT(live, true) + ' IST' : 'Live option prices: not pulled today',
      bOk ? 'Up to date.' : (!hOk ? 'The last broker pull (holdings or option prices) was before the ' + ndFmtDate(exp) + ' close: run the refresh.' : 'The market is open and the last pull is over two hours old: run the refresh.')].filter(Boolean).join('\n')
  };
  const signals = {
    ok: mdOk,
    text: `<b>Backtester signals</b> ${m.marketDate ? ndFmtDate(m.marketDate) : 'date unknown'} close` + (m.sourceAt ? ` · published ${wsFmtT(m.sourceAt, true)} IST` : ''),
    tip: ['Daily closes, Supertrend and 52-week highs from the backtester. They are built once the market has closed (about 16:00 to 20:00 IST) and never from a live price.',
      'Close of: ' + (m.marketDate ? ndFmtDate(m.marketDate) : '?'), m.sourceAt ? 'Published: ' + wsFmtT(m.sourceAt, true) + ' IST' : null, m.computedAt ? 'Our signals computed from it: ' + wsFmtT(m.computedAt, true) + ' IST' : null,
      mdOk ? 'Up to date: this is the latest published close.' : 'Behind: the latest close should be ' + ndFmtDate(exp) + '. The backtester has not published it yet (or the refresh has not picked it up).'].filter(Boolean).join('\n')
  };
  return { broker, signals, stale: f.stale, ok: f.ok };
}
function wsPaintFresh() {
  if (WS.id === 'mc' || WS.id === 'mf' || WS.id === 'nf') { const h = document.getElementById('ws-fresh'); if (h) h.innerHTML = ''; return; }   // MC and MF have no broker feed: clear the other workspace's header lines
  if (WS.id === 'ic') return;   // IC writes its own header lines in icRender
  const d = WS.data && WS.data[WS.id]; if (!d || !d.meta) return;
  const p = wsFreshParts(d.meta), m = d.meta, cc = WS.cc[WS.id] || null, label = (WORKSPACES[WS.id] || {}).label || '';
  const pulled = [m.fetchedAt, wsLiveStamp(cc)].filter(x => x && !isNaN(new Date(x))).sort().pop() || null;
  // header top right, two tiny lines; red + warning sign when the data is not the latest (user, 2026-12-06)
  const line = (x, txt) => `<span class="${x.ok ? 'ok' : 'bad'}" title="${ndEsc(x.tip)}">${txt}</span>`;
  const hf = document.getElementById('ws-fresh');
  if (hf) hf.innerHTML = line(p.broker, `Options data as of ${pulled ? wsFmtT(pulled, true) + ' · ' + wsAgo(pulled) : '— not pulled'}`)
    + line(p.signals, `Indicator signals as of ${m.marketDate ? ndFmtDate(m.marketDate) : '?'} close${m.sourceAt ? ' · published ' + wsFmtT(m.sourceAt) : ''}`);
  ['d2-asof', 'p2-asof', 'a2-asof', 'cc-asof', 'nd-live-asof'].forEach(id => { const el = document.getElementById(id); if (!el) return;
    el.innerHTML = ''; el.style.display = 'none'; });
}
setInterval(() => { try { wsPaintFresh(); } catch (e) {} }, 60000);
// Candle hover-chart data (data/ha_chart_asof.json, written by each engine with the chart): after 5 pm IST on a weekday it must hold today's session, otherwise the last weekday's (user, 2026-11-30).
// Holidays come from market-data/nse_holidays.json (ndIsTd).
function ccChartAlert(asOf) {
  const now = ndNowIst(), need = (ndIsTd(now.iso) && now.mins >= 17 * 60) ? now.iso : ndPrevWeekday(now.iso);
  if (asOf && asOf >= need) return null;
  return { sev: 'warn', title: 'Candle chart data not updated', text: asOf ? `It is from ${ndFmtDate(asOf)} but should hold ${ndFmtDate(need)}'s close (due by 5 pm IST).` : 'The chart file has not been built yet.' };
}
function ndStaleAlerts(d, ex) {
  const now = ndNowIst(), out = [], exp = ndExpectedSession(now), md = d.meta.marketDate;
  const fmt = iso => ndFmtDate(iso);
  if (md && md < exp) out.push({ sev: 'warn', title: 'Signals are out of date', text: `The data is from ${fmt(md)}, but the market has closed since (${fmt(exp)}).` });
  { const f = wsFresh(d.meta); if (f.stale) out.push({ sev: 'warn', title: 'Refresh overdue: the market is open', text: f.text + '. Prices, positions and strike alerts may be out of date.' }); }
  if (ex && ex.hasChartMeta) { const ca = ccChartAlert(ex.chartAsOf); if (ca) out.push(ca); }
  // AZ: NSE's monthly F&O stock list (user, 2026-12-05: 'on every 1st of the month and highlight very boldly'): changes found on the month's first refresh stay in bold for 1 day (user 2027-01-01, was 7); after the 1st with no check yet, a reminder
  if (ex && ex.fnoUni) { const u = ex.fnoUni, ch = u.changes, mon = now.iso.slice(0, 7);
    if (u.month && u.month < mon) out.push({ sev: 'warn', title: `F&O stock list not checked for ${mon} yet`, text: `NSE publishes the new list on the 1st. Run the refresh to check for added or removed stocks (stored list is from ${u.month}).` });
    else if (ch && ((ch.added || []).length || (ch.removed || []).length) && ch.checked_at && (Date.parse(now.iso) - Date.parse(String(ch.checked_at).slice(0, 10))) / 86400000 <= 1)
      out.push({ sev: 'high', title: '🔔 NSE CHANGED THE F&O STOCK LIST', text: `${(ch.added || []).length ? 'ADDED: ' + ch.added.join(', ') : ''}${(ch.added || []).length && (ch.removed || []).length ? '  ·  ' : ''}${(ch.removed || []).length ? 'REMOVED: ' + ch.removed.join(', ') : ''} (checked ${ndFmtDate(String(ch.checked_at).slice(0, 10))}). Removed stocks drop out of the AZ signals and option tabs; check any open positions in them.`, big: true }); }   // ex is null until the extra files have loaded
  const hf = d.meta.fetchedAt ? String(d.meta.fetchedAt).slice(0, 10) : null;
  if (hf && hf < exp) out.push({ sev: 'warn', title: 'Holdings not pulled since ' + fmt(hf), text: 'Quantities, average costs and P&L may be wrong.' });
  // Orders that should have executed at a session open since they were placed, with no refresh after that open
  if (ex && ex.hasOrders) {
    const byDay = {};
    ex.orders.filter(o => ndIsPending(o.status) && o.amo !== false && o.placed && ndOwnOrder(o, ndLiveData())).forEach(o => { const pd = String(o.placed).slice(0, 10); (byDay[pd] = byDay[pd] || []).push(o); }); // AZ stores placed as a full IST timestamp, ND as nothing: key by the date
    const snapAt = ex.fetchedAt ? String(ex.fetchedAt).slice(0, 10) : '';
    Object.keys(byDay).sort().forEach(p => {
      const n = ndNextWeekday(p), opened = now.iso > n || (now.iso === n && now.mins >= 9 * 60 + 30);
      if (!opened || snapAt >= n) return; // not open yet, or already refreshed on/after the fill day
      const k = byDay[p].length;
      if (now.iso === n) out.push({ sev: 'high', title: `Run the refresh today: ${k} orders placed ${fmt(p)} have probably executed`, text: WORKSPACES[WS.id].label + ' only returns today\'s trades. If you don\'t refresh today, these fills are not recorded automatically.' });
      else out.push({ sev: 'high', title: `${k} orders placed ${fmt(p)} filled at the ${fmt(n)} open and were not recorded`, text: WORKSPACES[WS.id].label + '\'s tradebook only covers the current day, so these fills have to be rebuilt from the broker\'s transaction report or from the broker app.' });
    });
  }
  return out;
}
// Guardrails (scripts/guardrails.py): BLOCK = no order may be placed (whole workspace, or the named stocks); WARN = look before ordering
const GUARD_TYPES = { F1: 'Old market data', F2: 'Old holdings', F3: 'Signals older than holdings', F4: 'Old order list', F5: 'Price data mismatch', I1: 'Bad numbers in data', I2: 'Position data mismatch', I3: 'Fills vs holdings', I8: 'Split not recorded', I4: 'Stock in two lists', I5: 'Excluded stock signalled', I6: 'Fill data wrong', I7: 'Recent buy not in holdings',
  S1: 'Exit not red', S2: 'Add-on rule broken', S3: 'Entry rule broken', S5: 'Too many entries / mass exit', C1: 'Capital over-deployed', C2: 'Concentration', C3: 'Pending buys too big', O1: 'Sell more than held', O2: 'Duplicate orders', O3: 'Order without signal',
  P1: 'Expiry week', P2: 'No lot size', P3: 'Open option alerts', P5: 'Invalid GTT / stop orders', X1: 'Broker code mix', H1: 'Trading halted' };
// Click a guardrail row to open the page and section it is about (user, 2026-11-16). page = nav tab; tab = Swing Trading tab; alertTypes = Covered Call alert sub-tabs to prefer.
const GUARD_GO = {
  P3: { page: 'covcall', label: 'Options alerts', alertTypes: ['3× premium', 'Through hedge', 'Beyond strike', 'Expiry risk', 'Exit', 'Event close', 'Near strike'] },
  P5: { page: 'covcall', label: 'Options stop / GTT alerts', alertTypes: ['Invalid stop order', 'Invalid GTT', 'No stop placed', 'No GTT placed'] },
  F5: { page: 'ndlive', tab: 'entry', label: 'Swing Trading entry signals' }, S3: { page: 'ndlive', tab: 'entry', label: 'Swing Trading entry signals' },
  S1: { page: 'ndlive', tab: 'exit', label: 'Swing Trading exits' }, S2: { page: 'ndlive', tab: 'addon', label: 'Swing Trading add-ons' },
  I2: { page: 'ndlive', tab: 'pos', label: 'Swing Trading open positions' }, I3: { page: 'ndlive', tab: 'pos', label: 'Swing Trading open positions' },
  C1: { page: 'ndlive', tab: 'pos', label: 'Swing Trading open positions' }, C2: { page: 'ndlive', tab: 'pos', label: 'Swing Trading open positions' },
  O1: { page: 'ndlive', tab: 'orders', label: 'Swing Trading orders' }, O2: { page: 'ndlive', tab: 'orders', label: 'Swing Trading orders' }, O3: { page: 'ndlive', tab: 'orders', label: 'Swing Trading orders' }
};
function ndGuardGo(id) {
  const g = GUARD_GO[id]; if (!g) return;
  const btn = document.querySelector('.app-header .nav-tab[data-page="' + g.page + '"]'); if (!btn) return;
  showPage(g.page, btn);
  let tries = 0;
  const step = () => {   // the page renders from the loaded snapshot; wait for its section to exist, then pick the tab
    tries++;
    if (g.page === 'covcall') {
      const bar = document.getElementById('cc-otabs');
      if (!bar && tries < 25) return setTimeout(step, 150);
      try { ccTab('options'); ccOTab('alerts'); } catch (e) {}
      if (bar) {
        const pick = (g.alertTypes || []).find(t => CC_T[(window._ccActPfx || '') + '_' + ccKind(t)] && CC_T[(window._ccActPfx || '') + '_' + ccKind(t)].def.rows.some(r => r.type === t));
        if (pick) ccAlertSub(pick);
        bar.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }
    } else if (g.tab) {
      if (typeof ndLiveTab === 'function') { try { ndLiveTab(g.tab); } catch (e) {} }
      const t = document.getElementById('page-ndlive'); if (t) t.scrollIntoView({ block: 'start', behavior: 'smooth' });
    }
  };
  setTimeout(step, 150);
}
function ndGuardHtml(g, d, alerts) {
  // ONE status bar for the Dashboard: stale-data alerts + guardrail summary + refresh command; the guardrail table opens on click
  alerts = alerts || [];
  g = null;   // guardrail box hidden everywhere (user, 2026-12-05: 'i am not using this'); the guardrail engine and the order gate still run
  const f = (g && g.findings) || [];
  const bl = f.filter(x => x.level === 'BLOCK'), wa = f.filter(x => x.level === 'WARN');
  const stale = !!(g && d && d.meta && g.market_data_date && d.meta.marketDate && g.market_data_date !== d.meta.marketDate);
  if (!bl.length && !wa.length && !stale && !alerts.length) return '';
  // short phrases: issue + what to do (the full engine message stays in the tooltip)
  // each action says what resolves the row (user, 2026-11-16: "how can I resolve these")
  const rc = ndCopy().refreshCmd || '/nd-refresh', fixOpt = WS.id === 'az' ? '/az-gtt-order' : '/nd-superorder';
  const SHORT = { F5: ['Price mismatch', 'Not ordered. Clears when the next refresh agrees, or ask Claude to override a stock by name'],
    I8: ['Split not recorded', 'A split / bonus came after your buys: tell Claude what happened so it can be added to corporate_actions.json'],
    I3: ['Log vs holdings differ', 'Settlement lag: clears after ' + rc + ' next session (holdings are used meanwhile)'],
    P3: ['Option near/past strike', 'Decide in the broker app: close, roll or hold (click to open the alerts)'],
    P5: ['Stop order problem', 'Open the alerts, confirm in the broker app, then fix with ' + fixOpt],
    F1: ['Market data old', 'Run ' + rc + ' after the close'], F2: ['Holdings old', 'Run ' + rc], F3: ['Signals older than holdings', 'Run ' + rc], F4: ['Order list old', 'Run ' + rc],
    C1: ['Over-deployed', 'Review the open positions'], C2: ['Too concentrated', 'Review the open positions'], C3: ['Pending buys too big', 'Review the pending orders'], H1: ['Trading halted', 'Switch off the halt to order'] };
  // a finding about the whole book has no single stock: show how many it covers instead of an empty cell (user, 2026-11-16)
  const stocksOf = x => {
    if (x.symbol) return x.symbol;
    const m = String(x.msg || ''); let r;
    if (x.id === 'F5') return m.split(': ').pop() || '—';
    if (x.id === 'P3' && (r = / on (\d+) stocks?/.exec(m))) return r[1] + (r[1] === '1' ? ' stock' : ' stocks');
    if (x.id === 'P5' && (r = /^(\d+) /.exec(m))) return r[1] + (r[1] === '1' ? ' finding' : ' findings');
    if ((r = /^(\d+) (entries|orders|signals|positions|stocks)/.exec(m))) return r[1] + ' ' + r[2];
    return '—';
  };
  const all = bl.concat(wa), rows = all.slice(0, 40).map(x => { const s = SHORT[x.id] || [GUARD_TYPES[x.id] || 'Check ' + x.id, 'Review'], isB = x.level === 'BLOCK';
    const go = GUARD_GO[x.id];
    return `<tr title="${ndEsc(x.msg + (go ? ' — click to open ' + go.label : ''))}"${go ? ` style="cursor:pointer" onclick="ndGuardGo('${x.id}')"` : ''}><td><span class="${isB ? 'pnl-neg' : ''}" style="font-weight:700;${isB ? '' : 'color:var(--amber)'}">${isB ? 'Blocked' : 'Check'}</span></td><td><b>${ndEsc(stocksOf(x))}</b></td><td>${ndEsc(s[0])}</td><td>${ndEsc(isB ? 'No order for this stock' : s[1])}</td></tr>`; }).join('');
  const cmd = ndCopy().refreshCmd || '/nd-refresh';
  const high = bl.length || stale || alerts.some(x => x.sev === 'high');
  const guardTxt = (stale ? 'Check older than signals · ' : '') + (g && g.global_block ? 'ALL ORDERS BLOCKED · ' : '')
    + (bl.length || wa.length ? `Guardrails: ${bl.length} blocked · ${wa.length} to check` : (g ? 'Guardrails: all clear' : ''));
  const parts = alerts.map(x => x.big ? `<span style="flex:1 1 100%;font-size:16px;font-weight:800;color:var(--red, #ef4444)">${ndEsc(x.title)}: ${ndEsc(x.text.split(' (checked')[0])}<span style="display:block;font-size:12.5px;font-weight:500;color:var(--text-secondary)">${ndEsc('(checked' + x.text.split(' (checked')[1])}</span></span>` : `<span><b>⚠ ${ndEsc(x.title)}</b> <span style="color:var(--text-secondary)">${ndEsc(x.text)}</span></span>`).join('')
    + (guardTxt ? `<b>${ndEsc(guardTxt)}${all.length ? ' ▾' : ''}</b>` : '');
  const copy = alerts.length ? `<span style="margin-left:auto;display:flex;align-items:center;gap:8px;font-size:12px;color:var(--text-secondary);white-space:nowrap">run <code>${ndEsc(cmd)}</code> <button class="copy-btn" style="background:var(--surface2);color:var(--text-primary,inherit);border:1px solid var(--border);border-radius:6px;padding:2px 9px;font-size:11px;cursor:pointer" onclick="event.preventDefault();event.stopPropagation();navigator.clipboard&&navigator.clipboard.writeText('${cmd}');this.textContent='Copied'">Copy</button></span>` : '';
  const sumStyle = 'cursor:' + (all.length ? 'pointer' : 'default') + ';display:flex;flex-wrap:wrap;align-items:center;gap:4px 14px;font-size:12.5px;list-style:none';
  const cls = `nd-stale ${high ? 'high' : ''}`, box = 'padding:8px 14px;margin-bottom:10px';
  if (!all.length) return `<div class="${cls}" role="alert" style="${box}"><div style="${sumStyle}">${parts}${copy}</div></div>`;
  return `<details class="${cls}" style="${box}"><summary style="${sumStyle}">${parts}${copy}</summary>`
    + `<div class="al-wrap"><table class="al-tbl" data-te="off"><thead><tr><th>Status</th><th>Stock / count</th><th>Issue</th><th>Action</th></tr></thead><tbody>${rows}</tbody></table></div>`
    + (all.length > 40 ? `<div class="nd-stale-act">+${all.length - 40} more</div>` : '') + '</details>';
}
function ndRenderStale(d) {
  const slots = document.querySelectorAll('.nd-stale-slot'); if (!slots.length || !d) return;
  const paint = ex => {
    const a = ndStaleAlerts(d, ex);
    // full detail only on the Dashboard; every other tab gets one crisp chip row that jumps to the Dashboard
    const g = [], nb = g.filter(x => x.level === 'BLOCK').length, nw = g.filter(x => x.level === 'WARN').length;
    const chips = [];
    if (a.length) chips.push(`<span class="nd-chip ${a.some(x => x.sev === 'high') ? 'high' : ''}" title="${ndEsc(a.map(x => x.title + ': ' + x.text).join(' | '))}">⚠ STALE</span>`);
    if (nb) chips.push(`<span class="nd-chip high">⛔ ${nb} BLOCKED</span>`);
    if (nw) chips.push(`<span class="nd-chip">⚠ ${nw} TO CHECK</span>`);
    const compact = chips.length ? `<div class="nd-chip-row" onclick="const b=document.querySelector('.app-header .nav-tab[data-page=dashboard]');b&&showPage('dashboard',b)" title="Open the Dashboard for details">${chips.join('')}<span class="nd-chip-go">details on Dashboard ›</span></div>` : '';
    slots.forEach(s => { s.innerHTML = s.closest('#page-dashboard2') ? ndGuardHtml(ex && ex.guard, d, a) : compact; });
  };
  paint(null); ndExtras().then(paint);
}

function d2Go(page, tab) {
  const btn = document.querySelector('.app-header .nav-tab[data-page="' + page + '"]');
  if (!btn || !wsHasPage(WS.id, page)) return;
  showPage(page, btn);
  setTimeout(() => {
    if (page === 'ndlive') ndLiveTab(tab);
    else { const [a, b] = tab.split('-'); ccTab(a); if (a === 'options') ccOTab(b); else ccSTab(b); }
  }, 60);
}
function d2ToggleActions() {
  const b = document.getElementById('d2-act-body'), c = document.getElementById('d2-act-chev'); if (!b) return;
  const open = b.style.display === 'none'; b.style.display = open ? '' : 'none'; if (c) c.textContent = open ? '▾' : '▸';
  window._d2ActUser = true;   // the user's own toggle wins over the automatic rule until the page is reloaded
}
// Today box (user 2026-12-31): closed when nothing is due, open as soon as any row has an action
function d2ActAuto(s) {
  const b = document.getElementById('d2-act-body'), c = document.getElementById('d2-act-chev'); if (!b || window._d2ActUser) return;
  const any = [s.exit, s.mom, s.hasCC ? s.opt : 0, s.hasCC ? s.shx : 0, s.hasCC ? s.shr : 0].some(n => +n > 0);
  b.style.display = any ? '' : 'none'; if (c) c.textContent = any ? '▾' : '▸';
}
// one-line header for the collapsed "At the next open" panel: counts per action so you can decide whether to expand
function d2ActSummary() {
  const s = window._d2Sum || {}, el = document.getElementById('d2-act-sum'); if (!el) return;
  const part = (label, n, extra) => `${label} <b>${n == null ? '—' : n}</b>${extra ? ' (' + extra + ')' : ''}`;
  const parts = [part('SW sell', s.exit)];
  if (s.mom != null) parts.push(part('MI orders', s.mom));   // Entries and Add-ons dropped 2026-12-31 (user): both are off, their rows are gone from the panel
  if (s.hasCC) parts.push(part('OP / WH', s.opt, s.optNote), part('IS sell', s.shx), part('IS buy', s.shr));
  el.innerHTML = parts.join(' · ');
  d2ActAuto(s);
}
function d2RenderActions(d) {
  const set = (id, v) => { const el = document.getElementById(id); if (el) el.innerHTML = v; };
  window._d2Sum = { hasCC: !!ndCopy().hasCC };
  const P = d.positions, cap = d.capital || {};
  const exits = P.filter(p => p.signal === 'EXIT'), addons = P.filter(p => p.signal === 'ADD-ON'), entries = d.signals.entry;
  set('d2-a-pos', P.length); set('d2-a-inv', P.length ? ndFmtRs(cap.invested) : '—');
  const pl = document.getElementById('d2-a-pl');
  if (pl) { pl.textContent = cap.combined == null ? '—' : ndFmtRs(cap.combined); pl.className = 'ndm-kpi-val' + (cap.combined == null ? '' : cap.combined >= 0 ? ' green' : ' red'); }
  // Tier doubles automatically once 100 positions have been opened AND combined P&L >= 0 (engine rule, re-evaluated every refresh)
  set('d2-a-tier', cap.tierSize == null ? '—' : ndFmtRs(cap.tierSize));
  const ever = cap.posEver, thr = 100;
  set('d2-a-tier-n', cap.tierNote ? ndEsc(cap.tierNote) : cap.doubled ? `Doubled from ${ndFmtRs(cap.baseTier)} · ${ever} positions opened`
    : ever == null ? '' : ever >= thr ? `${ever} opened · P&L must be ≥ 0 to double` : `${ever} of ${thr} positions · doubles to ${ndFmtRs((cap.baseTier || 0) * 2)}`);
  const cp = ndCopy();
  set('d2-lab-entry', ndEsc(cp.entryShort || '')); set('d2-lab-addon', ndEsc(cp.addShort || ''));
  { const sw = document.getElementById('d2-shares-wrap'); if (sw && !cp.hasCC) sw.style.display = 'none'; }   // the investment-shares panel is ND only
  ['d2-r-shx', 'd2-r-shr'].forEach(id => { const row = document.getElementById(id) && document.getElementById(id).closest('.d2-act-row'); if (row) row.style.display = cp.hasCC ? '' : 'none'; });
  const chip = (cls, label, tip, go) => `<button class="d2-ch ${cls}" onclick="${go}" title="${ndEsc(tip || '')}">${ndEsc(label)}</button>`;
  const none = t => `<span class="d2-none-chip">${t}</span>`;
  const rank = { none: 0, blk: 1, ok: 2, '': 3 };
  const draw = ex => {
    const stOf = (sym, side, qty) => ndOrderState(ex, sym, side, qty);
    const n = { ok: 0, none: 0, blk: 0 };
    set('d2-r-exit', exits.length ? exits.map(p => chip(stOf(p.symbol, 'SELL', p.qty).st === 'ok' ? 'ok' : '', `${p.symbol} ×${p.qty}`, `${p.plPct.toFixed(1)}% since entry`, "d2Go('ndlive','exit')")).join('') : none('No exit signals'));
    const exOrd = exits.filter(p => stOf(p.symbol, 'SELL', p.qty).st === 'ok').length;
    set('d2-r-exit-s', !exits.length || !ex ? '' : exOrd === exits.length ? 'Sell orders placed at market for the full quantity' : `${exits.length - exOrd} of ${exits.length} still need an order`);
    const es = entries.map(e => ({ e, o: stOf(e.symbol, 'BUY', e.qtyToBuy) }));
    es.forEach(x => { if (x.o.st) n[x.o.st]++; });
    es.sort((a, b) => rank[a.o.st] - rank[b.o.st] || a.e.symbol.localeCompare(b.e.symbol));
    set('d2-r-entry', entries.length ? es.map(x => chip(x.o.st === 'ok' ? 'ok' : x.o.st === 'blk' ? 'blk' : '', x.e.symbol, x.o.st === 'blk' ? 'Blocked: ' + x.o.why : x.e.qtyToBuy + ' share(s) at ' + ndFmtRs(x.e.cmp), "d2Go('ndlive','entry')")).join('') : none('No entry signals'));
    set('d2-r-entry-s', !entries.length ? '' : !ex ? `${entries.length} signals` : `${n.ok} ordered · ${n.none} not ordered${n.blk ? ' · ' + n.blk + ' blocked' : ''}`);
    const as = addons.map(p => ({ p, o: stOf(p.symbol, 'BUY', p.addQty) })), na = as.filter(x => x.o.st === 'ok').length;
    set('d2-r-addon', addons.length ? as.map(x => chip(x.o.st === 'ok' ? 'ok' : '', `${x.p.symbol} ×${x.p.addQty}`, `${x.p.plPct.toFixed(1)}% vs average cost`, "d2Go('ndlive','addon')")).join('') : none('No add-on signals'));
    set('d2-r-addon-s', !addons.length || !ex ? '' : `${na} ordered · ${addons.length - na} not ordered`);
    const total = entries.length + addons.length + exits.length;
    Object.assign(window._d2Sum, { exit: exits.length, entry: entries.length, addon: addons.length, entryNote: !entries.length ? '' : !ex ? '' : `${n.ok} ordered${n.blk ? ', ' + n.blk + ' blocked' : ''}` });
    d2ActSummary();
    set('d2-act-pill', ex && ex.hasOrders ? `${n.ok + na + exOrd} of ${total} ordered` : `${total} signals`);
    const sync = document.getElementById('d2-ord-sync');
    if (sync) sync.textContent = ex && ex.hasOrders && !ex.fetchedAt ? 'No orders recorded yet' : ex && ex.hasOrders ? 'Order status as of ' + (ex.fetchedAt ? new Date(ex.fetchedAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : 'unknown time') : (ex ? 'Order status unavailable' : '');
  };
  const drawCc = cc => {
    const al = cc.alerts || [], rows = (cc.shares || {}).rows || [];
    const avg = rows.filter(r => r.avg_status === 'ADD');
    const shEnt = (cc.shares || {}).entries || [];
    const shx = (cc.shares || {}).exits || [];
    const shDraw = ex => {
      const stOf = (sym, side, qty) => ndOrderState(ex, sym, side, qty);
      set('d2-r-shx', shx.length ? shx.map(r => chip(stOf(r.symbol, 'SELL', r.qty).st === 'ok' ? 'ok' : '', `${r.symbol} ×${r.qty}`, `Red and ${r.pl_pct}% in profit`, "d2Go('covcall','shares-exit')")).join('') : none('No profit exits'));
      set('d2-r-shx-s', shx.length ? `${shx.length} to sell${ex && ex.hasOrders ? ' · ' + shx.filter(r => stOf(r.symbol, 'SELL', r.qty).st === 'ok').length + ' ordered' : ''}` : '');
      const buys = shEnt.map(e => ({ sym: e.symbol, qty: e.qty_to_buy, tip: e.sizing_note, go: "d2Go('covcall','shares-entry')" }))
        .concat(avg.map(r => ({ sym: r.symbol, qty: r.add_qty, tip: `${r.pl_pct}% vs average cost`, go: "d2Go('covcall','shares-addon')" })));
      set('d2-r-shr', buys.length ? buys.map(b => chip(b.qty != null && stOf(b.sym, 'BUY', b.qty).st === 'ok' ? 'ok' : '', b.qty != null ? `${b.sym} ×${b.qty}` : `${b.sym} (set qty)`, b.tip, b.go)).join('') : none('No share buys'));
      set('d2-r-shr-s', `${shEnt.length} new ${shEnt.length === 1 ? 'entry' : 'entries'} · ${avg.length} averaging`);
      Object.assign(window._d2Sum, { shx: shx.length, shr: shEnt.length + avg.length }); d2ActSummary();
    };
    shDraw(null); ndExtras().then(shDraw);
    d2SharesPanel(cc); d2AddonCard();
  };
  draw(null);
  ndExtras(true).then(draw);
  todayRefresh();   // the Options row (Exit / Fix / Hedge / Entry counts), AZ and ND
  if (!cp.hasCC) return;
  if (ccAlias()) drawCc(window._cc);
  else { const ws0 = WS.id; fetch(ccUrl() + '?t=' + Date.now()).then(r => r.ok ? r.json() : Promise.reject()).then(j => { ccPut(ws0, j); if (ws0 !== WS.id) return; drawCc(j); })   // this workspace's own file, stamped with the workspace it was fetched for (was ND's file stamped as whichever broker was open: AZ then showed ND option data)
    .catch(() => { set('d2-r-opt', none('Options data not loaded')); set('d2-r-shr', none('Options data not loaded')); }); }
}

function d2Render(d) {
  if (typeof momDashStrip === 'function') momDashStrip().catch(e => console.error('momentum strip', e));
  if (typeof azHealthRender === 'function') azHealthRender().catch(e => console.error('az health', e));   // AZ strategy-health cards (user 2027-01-02); hides itself on the other workspaces
  const set = (id, v, cls) => { const el = document.getElementById(id); if (!el) return; el.innerHTML = v; if (cls !== undefined) el.className = el.className.replace(/\b(pos|neg)\b/g, '').trim() + (cls ? ' ' + cls : ''); };
  const ws = WORKSPACES[WS.id], P = d.positions, closed = d.closed || [];
  const fy = d2FyBounds(new Date());
  set('d2-ws-name', ndEsc(ws.label)); set('d2-fy', fy.label);
  wsPaintFresh();

  const inv = d.capital.invested || 0;
  const mtm = P.reduce((s, p) => s + (p.plRs || 0), 0);
  const ret = inv ? mtm / inv * 100 : null;
  const closedFy = closed.filter(c => c.exitDate && new Date(c.exitDate + 'T00:00:00') >= fy.start);
  const realised = closedFy.reduce((s, c) => s + (c.plRs || 0), 0);

  const base = d.capital.initial || 0;
  const fyRet = base ? (realised + mtm) / base * 100 : null;
  set('d2-k-deployed', base ? ndFmtRs(base) : '—'); set('d2-k-deployed-n', 'Fixed base');
  set('d2-k-realised', closedFy.length ? d2Signed(realised) : '—', closedFy.length ? d2Cls(realised) : '');
  set('d2-k-realised-n', closedFy.length ? `${closedFy.length} closed trade${closedFy.length === 1 ? '' : 's'}` : 'No closed trades yet');
  set('d2-k-mtm', d2Signed(mtm), d2Cls(mtm));
  set('d2-k-total', d2Signed(realised + mtm), d2Cls(realised + mtm));
  set('d2-k-ret', fyRet == null ? '—' : ndFmtPct(fyRet), d2Cls(fyRet));
  { // return on invested capital (user, 2026-11-16): combined realised + unrealised P&L over the capital currently invested
    const comb = realised + mtm, roic = inv ? comb / inv * 100 : null;
    set('d2-k-roic', roic == null ? '—' : ndFmtPct(roic), d2Cls(roic));
    set('d2-k-roic-n', inv ? `${d2Signed(comb)} on ${d2Compact(inv)} invested` : 'No open positions');
  }
  set('d2-k-value', base ? ndFmtRs(base + realised + mtm) : '—');

  d2RenderActions(d);
  ndRenderStale(d);

  const prof = P.filter(p => p.plPct > 0).length, loss = P.filter(p => p.plPct < 0).length, n = P.length || 1;
  const holdAvg = P.length ? Math.round(P.reduce((s, p) => s + (p.ageDays || 0), 0) / P.length) : null;
  set('d2-pill-open', `${P.length} open positions`);
  set('d2-h-mtm', d2Signed(mtm), d2Cls(mtm)); document.getElementById('d2-h-mtm').className = 'd2-health-total ' + d2Cls(mtm);
  set('d2-h-mtm-n', ret == null ? '—' : `${ndFmtPct(ret)} on deployed capital`);
  const meter = document.getElementById('d2-h-meter'); meter.style.width = (prof / n * 100).toFixed(0) + '%';
  meter.style.background = prof / n >= 0.6 ? 'var(--green)' : 'var(--amber)';
  set('d2-h-profit', `${prof} <span class="d2-note">(${Math.round(prof / n * 100)}%)</span>`);
  set('d2-h-loss', `${loss} <span class="d2-note">(${Math.round(loss / n * 100)}%)</span>`);
  set('d2-h-deployed', d2Compact(inv)); set('d2-h-hold', holdAvg == null ? '—' : holdAvg + ' days');

  // System edge — closed AND open together (user, 2026-11-16): the only exit is a red Supertrend, so every winner is still open and the
  // closed-only win rate is biased down by design. Closed trades are shown separately and flagged until there are enough of them.
  const cfgRef = ws.cfg && ws.cfg.ref;
  const avg = (a, f) => a.length ? a.reduce((s, x) => s + f(x), 0) / a.length : null;
  const EDGE_MATURE = 30;
  const cW = closed.filter(c => c.plRs > 0), cL = closed.filter(c => c.plRs < 0);
  const oW = P.filter(p => p.plPct > 0), oL = P.filter(p => p.plPct <= 0);
  const allN = closed.length + P.length, allW = cW.length + oW.length;
  const realisedRs = closed.reduce((s2, c) => s2 + (c.plRs || 0), 0), combined = realisedRs + mtm;
  const allPl = closed.map(c => c.plPct).concat(P.map(p => p.plPct)).filter(x => x != null);
  const winPl = closed.filter(c => c.plRs > 0).map(c => c.plPct).concat(oW.map(p => p.plPct)), lossPl = closed.filter(c => c.plRs <= 0).map(c => c.plPct).concat(oL.map(p => p.plPct));
  const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
  set('d2-edge-pill', `${closed.length} closed · ${P.length} open`);
  document.getElementById('d2-edge-pill').className = 'd2-pill' + (allN ? '' : ' muted');
  if (allN) {
    const wr = allW / allN * 100;
    set('d2-e-wr', wr.toFixed(1) + '%', cfgRef ? (wr >= cfgRef.winRate ? 'pos' : 'neg') : (wr >= 50 ? 'pos' : ''));
    set('d2-e-wr-n', `${allW} of ${allN} trades (closed wins + open in profit)`);
    const m = mean(allPl);
    set('d2-e-avg', m == null ? '—' : ndFmtPct(m), m != null && m >= 0 ? 'pos' : 'neg');
    set('d2-e-avg-n', `winners ${winPl.length ? ndFmtPct(mean(winPl)) : '—'} · losers ${lossPl.length ? ndFmtPct(mean(lossPl)) : '—'}`);
    set('d2-e-pl', d2Signed(combined), d2Cls(combined));
    set('d2-e-pl-n', `realised ${d2Signed(realisedRs)} · open ${d2Signed(mtm)}`);
  } else {
    ['d2-e-wr', 'd2-e-avg', 'd2-e-pl'].forEach(id => set(id, '—', ''));
    set('d2-e-wr-n', 'No trades yet'); set('d2-e-avg-n', '—'); set('d2-e-pl-n', '—');
  }
  const ages = P.map(p => p.ageDays || 0), oldest = ages.length ? Math.max(...ages) : null;
  set('d2-e-hold', holdAvg == null ? '—' : holdAvg + ' days');
  set('d2-e-hold-n', oldest == null ? '—' : `average open age · oldest ${oldest} days`);
  const cl = (lab, v, cls) => `<tr><td>${lab}</td><td class="${cls || ''}">${v}</td></tr>`;
  document.getElementById('d2-e-closed').innerHTML = closed.length
    ? cl('Closed trades', closed.length) + cl('Win rate', (cW.length / closed.length * 100).toFixed(0) + '%', '') + cl('Average win', cW.length ? ndFmtPct(avg(cW, c => c.plPct)) : '—', 'pos')
      + cl('Average loss', cL.length ? ndFmtPct(avg(cL, c => c.plPct)) : '—', 'neg') + cl('Average hold', Math.round(avg(closed, c => c.holdDays)) + ' days') + cl('Realised', d2Signed(realisedRs), d2Cls(realisedRs))
    : '<tr><td colspan="2" style="color:var(--text-muted)">No closed trades yet.</td></tr>';
  document.getElementById('d2-e-open').innerHTML = P.length
    ? cl('Open trades', P.length) + cl('In profit', (oW.length / P.length * 100).toFixed(0) + '%', '') + cl('Average gain', oW.length ? ndFmtPct(avg(oW, p => p.plPct)) : '—', 'pos')
      + cl('Average loss', oL.length ? ndFmtPct(avg(oL, p => p.plPct)) : '—', 'neg') + cl('Average hold', holdAvg == null ? '—' : holdAvg + ' days') + cl('Unrealised', d2Signed(mtm), d2Cls(mtm))
    : '<tr><td colspan="2" style="color:var(--text-muted)">No open positions.</td></tr>';
  const bands = [[0, 7, '0–7 days'], [8, 14, '8–14 days'], [15, 30, '15–30 days'], [31, 90, '31–90 days'], [91, 99999, 'Over 90 days']];
  const rowsAge = bands.map(([lo, hi, lab]) => { const g = P.filter(p => (p.ageDays || 0) >= lo && (p.ageDays || 0) <= hi); if (!g.length) return '';
    const w = g.filter(p => p.plPct > 0).length, a = mean(g.map(p => p.plPct));
    return `<tr><td>${lab}</td><td>${g.length}</td><td>${Math.round(w / g.length * 100)}% in profit</td><td class="${a >= 0 ? 'pos' : 'neg'}">${ndFmtPct(a)}</td></tr>`; }).join('');
  document.getElementById('d2-e-age').innerHTML = rowsAge ? '<tr><th>Age</th><th>Positions</th><th>Profit</th><th>Average</th></tr>' + rowsAge : '<tr><td style="color:var(--text-muted)">No open positions.</td></tr>';
  set('d2-edge-foot', (closed.length < EDGE_MATURE ? `Too early to judge from closed trades alone: ${closed.length} closed so far, they become meaningful after about ${EDGE_MATURE}. ` : '')
    + (cfgRef ? `Reference — ${cfgRef.label}: ${cfgRef.winRate}% win rate · +${cfgRef.avgPlPct}% average P&L · ${cfgRef.trades.toLocaleString('en-IN')} trades, all closed, so not comparable until your winners have also closed. ` : '')
    + `Marked to market at the last close.`);

  try { d2RenderScore(d); } catch (e) { console.error('Scorecard error:', e); }
  d2RenderInsights();

  // Attention queues
  const q = d2Queues(d);
  set('d2-a-sma200', q.hasSma ? q.sma200.length : '—'); set('d2-a-longloss', q.longloss.length);
  set('d2-a-reentry', q.reentry.length); set('d2-a-addon', q.addon.length);
  set('d2-a-reentry-d', q.reentry.length ? 'No action: ' + d2ReentryRule() + ' →' : 'None past the cooldown →');
  set('d2-a-addon-d', q.addon.length ? 'Open in Swing Trading →' : 'None eligible right now');
  d2AddonCard();
  document.getElementById('d2-a-sma200').className = 'd2-count' + (q.sma200.length ? ' neg' : '');
  document.getElementById('d2-a-longloss').className = 'd2-count' + (q.longloss.length ? ' neg' : '');
  const dr = document.getElementById('d2-attn-drawer'); dr.style.display = 'none'; dr.dataset.kind = '';
  document.querySelectorAll('.d2-attn-item').forEach(i => i.classList.remove('open'));

  // Recent trading summary
  const mStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1);
  const monthClosed = closed.filter(c => c.exitDate && new Date(c.exitDate + 'T00:00:00') >= mStart);
  const monthPl = monthClosed.reduce((s, c) => s + (c.plRs || 0), 0);
  set('d2-r-closed', closedFy.length ? closedFy.length : '—');
  set('d2-r-closed-n', closedFy.length ? `FY to date · turned red, ${closedFy.filter(c => c.plRs > 0).length} in profit` : 'None closed yet: a position only exits when the Supertrend turns red');
  const oProf = P.filter(p => p.plPct > 0), oLoss = P.filter(p => p.plPct <= 0), oAvg = a => a.length ? a.reduce((x, p) => x + p.plPct, 0) / a.length : null;
  set('d2-r-win', P.length ? oProf.length : '—', P.length ? 'pos' : ''); set('d2-r-win-n', P.length ? `${(oProf.length / P.length * 100).toFixed(0)}% of open positions · average ${oProf.length ? ndFmtPct(oAvg(oProf)) : '—'}` : 'No open positions');
  set('d2-r-loss', P.length ? oLoss.length : '—', P.length ? 'neg' : ''); set('d2-r-loss-n', P.length ? `${(oLoss.length / P.length * 100).toFixed(0)}% of open positions · average ${oLoss.length ? ndFmtPct(oAvg(oLoss)) : '—'} · held, not cut` : 'No open positions');
  set('d2-r-month', monthClosed.length ? d2Signed(monthPl) : '—', monthClosed.length ? d2Cls(monthPl) : '');
  set('d2-r-month-n', new Date().toLocaleDateString('en-IN', { month: 'long', year: 'numeric' }) + ' · open P&L ' + d2Signed(mtm) + ' not included');

  const sma = P.find(p => p.smaAsOf);
  set('d2-foot', `${ws.label} workspace · ${ws.strategy} · fixed starting capital of ${d.capital.initial ? ndFmtRs(d.capital.initial) : '—'} (deposits ignored). `
    + (sma ? `200-day averages use price history through ${ndFmtDate(sma.smaAsOf)}. ` : '')
    + 'Closed trades come from ' + (ndCopy().closedSrc || 'the recorded fills') + '.');
}


// ── Strategy insights (user, 2026-11-18): one box per workspace, written by Claude at each refresh into <broker>-live/insights.json ──
// ── Nifty direction strip (user, 2026-11-28): this workspace's own data/nifty_trend.json (scripts/nifty_trend.py, run by the refresh). Information only.
WS.nifty = WS.nifty || {};
// Gold and silver strip (user, 2026-12-07): Supertrend, Candle, 50 EMA side and cross for GC=F / SI=F, the gold / silver ratio and rupee equivalents (no duty or GST). Information only.
WS.metals = WS.metals || {};
function d2RenderMetals() {
  const id = WS.id, panel = document.getElementById('d2-metals'); if (!panel) return;
  const url = (WORKSPACES[id] || {}).metalsUrl;
  if (!url) { panel.style.display = 'none'; return; }
  const draw = j => { if (id === WS.id) d2MetalsDraw(j); };
  if (WS.metals[id]) { draw(WS.metals[id]); return; }
  fetch(url + '?t=' + Date.now()).then(r => r.ok ? r.json() : Promise.reject()).then(j => { WS.metals[id] = j; draw(j); }).catch(() => { if (id === WS.id) panel.style.display = 'none'; });
}
function d2MetalsDraw(j) {
  const panel = document.getElementById('d2-metals'); panel.style.display = '';
  const fmtD = x => new Date(x + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }), sg = x => (x >= 0 ? '+' : '') + x.toFixed(2) + '%', n0 = x => Math.round(x).toLocaleString('en-IN');
  const cell = (lab, val, note, cls) => `<div class="d2-kpi"><div class="d2-label">${lab}</div><div class="d2-value ${cls || ''}">${val}</div><div class="d2-note">${note}</div></div>`;
  const row = (name, m, unit) => {
    const h = m.ha, up = m.st === 'GREEN', xc = h.xc || {}, above = h.side === 'above';
    return cell(name + ' (' + unit + ')', m.close.toLocaleString('en-US', { maximumFractionDigits: 2 }), sg(m.chg_pct) + ' on the day · ' + fmtD(m.as_of) + ' close', m.chg_pct >= 0 ? 'pos' : 'neg')
      + cell('Supertrend', up ? 'Green' : 'Red', 'since ' + fmtD(m.since) + ' · ' + m.age_td + ' session' + (m.age_td === 1 ? '' : 's') + ' · ' + m.to_flip_pct.toFixed(1) + '% to flip line', up ? 'pos' : 'neg')
      + cell('Candle', h.colour === 'green' ? 'Green' : 'Red', h.colour + ' for ' + h.run + ' bar' + (h.run > 1 ? 's' : ''), h.colour === 'green' ? 'pos' : 'neg')
      + cell('Vs 50 EMA (close)', above ? 'Above' : 'Below', sg(h.vs_ema_pct), above ? 'pos' : 'neg')
      + cell('50 EMA cross', 'Crossed ' + (xc.side || ''), (xc.age != null ? xc.age + ' sessions ago · ' : '') + (xc.colour || '') + ' candle' + (xc.date ? ' · ' + fmtD(xc.date) : ''), xc.side === 'above' ? 'pos' : 'neg');
  };
  document.getElementById('d2-mt-body').innerHTML = row('Gold', j.gold, 'USD/oz') + row('Silver', j.silver, 'USD/oz')
    + cell('Gold / silver ratio', j.ratio.toFixed(1), sg(j.ratio_chg_20d_pct) + ' in 20 sessions · ' + (j.ratio_chg_20d_pct > 0 ? 'gold leading' : 'silver leading'))
    + cell('USD / INR', j.usdinr ? j.usdinr.toFixed(2) : '—', 'rupee converts the dollar price')
    + cell('Gold in rupees', j.gold_inr_10g ? '₹' + n0(j.gold_inr_10g) : '—', 'per 10 g, estimate · no duty or GST')
    + cell('Silver in rupees', j.silver_inr_kg ? '₹' + n0(j.silver_inr_kg) : '—', 'per kg, estimate · no duty or GST')
    + cell('20-session return', sg(j.gold.ret_20d_pct), 'gold · silver ' + sg(j.silver.ret_20d_pct), j.gold.ret_20d_pct >= 0 ? 'pos' : 'neg');
  const pill = document.getElementById('d2-mt-pill'), g = j.gold.st === 'GREEN', s2 = j.silver.st === 'GREEN';
  pill.textContent = g && s2 ? 'BOTH UP' : !g && !s2 ? 'BOTH DOWN' : 'MIXED'; pill.className = 'd2-pill' + (g && s2 ? '' : !g && !s2 ? ' down' : ' muted');
  pill.title = 'Gold Supertrend ' + j.gold.st.toLowerCase() + ', silver ' + j.silver.st.toLowerCase() + '. the price feed futures, daily, completed sessions.';
}
function d2RenderNifty() {
  const id = WS.id, panel = document.getElementById('d2-nifty'); if (!panel) return;
  const url = (WORKSPACES[id] || {}).niftyUrl;
  if (!url) { panel.style.display = 'none'; return; }
  const draw = j => { if (id === WS.id) d2NiftyDraw(j); };
  if (WS.nifty[id]) { draw(WS.nifty[id]); return; }
  fetch(url + '?t=' + Date.now()).then(r => r.ok ? r.json() : Promise.reject()).then(j => { WS.nifty[id] = j; draw(j); }).catch(() => { if (id === WS.id) panel.style.display = 'none'; });
}
// Nifty Candle row (user, 2026-12-07: 'make it more intelligent: today's candle colour, EMA cross, above / below EMA, important event in 7 days'). Information only.
function d2NiftyHa(j, up, fmtD, cell) {
  const h = j.ha; if (!h) return '';
  const pv = h.prov, xc = h.xc || {}, cls = c => c === 'green' ? 'pos' : 'neg', sg = x => (x >= 0 ? '+' : '') + x.toFixed(2) + '%';
  const colNow = pv ? pv.colour : h.colour, above = (pv ? pv.side : h.side) === 'above', vs = pv ? pv.vs_ema_pct : h.vs_ema_pct;
  const haCell = cell('Candle today', colNow === 'green' ? 'Green' : 'Red', pv ? 'forming at ' + pv.at + ' IST · last close ' + h.colour + ' (' + h.run + ' bars)' : h.colour + ' for ' + h.run + ' bar' + (h.run > 1 ? 's' : '') + ' · ' + fmtD(h.date) + ' close', cls(colNow));
  const emaCell = cell('Vs 50 EMA (close)', above ? 'Above' : 'Below', sg(vs) + ' · EMA ' + Math.round(h.ema).toLocaleString('en-IN'), above ? 'pos' : 'neg');
  const xTxt = pv && pv.cross_today ? 'Crossed today' : xc.age === 0 ? 'Crossed ' + xc.side + ' on the last close' : 'Crossed ' + xc.side;
  const xNote = pv && pv.cross_today ? 'provisional: the close decides' : (xc.age === 0 ? '' : xc.age + ' sessions ago · ') + (xc.colour || '') + ' candle · ' + (xc.date ? fmtD(xc.date) : '');
  const crossCell = cell('50 EMA cross', xTxt, xNote, (xc.side === 'above') ? 'pos' : 'neg');
  const ev = j.events || [];
  const evCell = `<div class="d2-kpi"><div class="d2-label">Events · next 7 days</div><div class="d2-value" style="font-size:${ev.length ? 14 : 22}px">${ev.length ? ev.slice(0, 3).map(e => ndEsc(e.label) + ' <span style="color:var(--text-muted)">' + (e.days === 0 ? 'today' : e.days === 1 ? 'tomorrow' : fmtD(e.date)) + (e.estimated ? '*' : '') + '</span>').join('<br>') : 'None'}</div><div class="d2-note">${ev.length ? (ev.length > 3 ? '+' + (ev.length - 3) + ' more · ' : '') + (ev.some(e => e.estimated) ? '* estimated date' : 'macro, expiry, heavyweight results') : 'Nothing dated in the window'}</div></div>`;
  const hg = colNow === 'green';
  const read = up && hg && above ? ['Aligned up', 'Supertrend, candle and EMA all bullish', 'pos'] : up && !hg ? ['Pullback in uptrend', above ? 'candle red but still above its EMA' : 'candle red and below its EMA: pullback deepening', above ? '' : 'neg'] : !up && hg ? ['Bounce in downtrend', above ? 'candle green and above its EMA: watch for a Supertrend flip' : 'candle green but below its EMA', ''] : !up && !hg && !above ? ['Aligned down', 'Supertrend, candle and EMA all bearish', 'neg'] : ['Mixed', 'The three signals disagree', ''];
  return haCell + emaCell + crossCell + evCell + cell('Read', '<span style="font-size:16px">' + read[0] + '</span>', read[1], read[2]);
}
function d2NiftyDraw(j) {
  const panel = document.getElementById('d2-nifty'); panel.style.display = '';
  const up = j.st === 'GREEN', fmtD = x => new Date(x + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  const pill = document.getElementById('d2-nf-pill'); pill.textContent = up ? 'UPTREND' : 'DOWNTREND'; pill.className = 'd2-pill' + (up ? '' : ' down'); pill.title = 'Supertrend(10,3) on the Nifty 50 daily close, as of ' + fmtD(j.as_of);
  document.getElementById('d2-nf-sub').textContent = 'Supertrend(10,3) on the Nifty 50 daily close · as of ' + fmtD(j.as_of);
  const cell = (lab, val, note, cls) => `<div class="d2-kpi"><div class="d2-label">${lab}</div><div class="d2-value ${cls || ''}">${val}</div><div class="d2-note">${note}</div></div>`;
  const sg = x => (x >= 0 ? '+' : '') + x.toFixed(2) + '%';
  document.getElementById('d2-nf-body').innerHTML =
    cell('Nifty 50', j.close.toLocaleString('en-IN', { maximumFractionDigits: 0 }), sg(j.chg_pct) + ' on the day', j.chg_pct >= 0 ? 'pos' : 'neg') +
    cell('Supertrend', up ? 'Green' : 'Red', 'since ' + fmtD(j.since) + ' · ' + j.age_td + ' sessions', up ? 'pos' : 'neg') +
    cell('Flip line', j.line.toLocaleString('en-IN', { maximumFractionDigits: 0 }), j.to_flip_pct.toFixed(1) + '% ' + (up ? 'below' : 'above') + ' the close') +
    cell('Vs 200-day average', sg(j.vs_sma200_pct), j.vs_sma200_pct >= 0 ? 'above it' : 'below it', j.vs_sma200_pct >= 0 ? 'pos' : 'neg') +
    cell('Last 20 sessions', sg(j.ret_20d_pct), 'Nifty 50 return', j.ret_20d_pct >= 0 ? 'pos' : 'neg') + d2NiftyHa(j, up, fmtD, cell);
  const last = (j.flips || []).slice(-1)[0];
  document.getElementById('d2-nf-line').textContent = (up ? 'Trend is up: a close below ' : 'Trend is down: a close above ') + j.line.toLocaleString('en-IN', { maximumFractionDigits: 0 }) +
    ' would flip it' + (last ? '. Last flip: to ' + last.to.toLowerCase() + ' on ' + fmtD(last.date) + '.' : '.') + ' Information only: no rule or order reads this.';
}
async function d2RenderInsights() {
  const ws = WORKSPACES[WS.id], box = document.getElementById('d2-insights'); if (!box) return;
  if (!ws.insightsUrl) { box.style.display = 'none'; return; }
  try {
    const res = await fetch(ws.insightsUrl + '?t=' + Date.now()); if (!res.ok) throw new Error('HTTP ' + res.status);
    const j = await res.json();
    if (WS.id !== ws.id) return;
    const pts = (j.points || []).map(x => `<div class="d2-ins-pt"><b>${ndEsc(x.label)}</b><span>${ndEsc(x.text)}</span></div>`).join('');
    document.getElementById('d2-ins-body').innerHTML = `<div class="d2-ins-head">${ndEsc(j.headline || '')}</div>${pts}`
      + (j.action ? `<div class="d2-ins-act"><b>Next:</b> ${ndEsc(j.action)}</div>` : '')
      + (j.maturity ? `<div class="d2-ins-mat">${ndEsc(j.maturity)}</div>` : '');
    const pill = document.getElementById('d2-ins-pill'); pill.textContent = `${(j.confidence || '—')} confidence · ${j.as_of ? (/^\d{4}-\d{2}-\d{2}/.test(j.as_of) ? ndFmtDate(j.as_of) : j.as_of) : ''}`; pill.className = 'd2-pill' + (j.confidence === 'low' ? ' muted' : '');
    box.style.display = '';
  } catch (e) { box.style.display = 'none'; }
}

// ── Strategy scorecard (user, 2026-11-18): live max drawdown, profit factor, CAGR, win rate etc. against the workspace's backtest (ws.cfg.bt) ──
function d2RenderScore(d) {
  const ws = WORKSPACES[WS.id], bt = ws.cfg && ws.cfg.bt, P = d.positions || [], closed = d.closed || [];
  const t = document.getElementById('d2-score-t'); if (!t) return;
  const base = d.capital.initial || 0;
  const eq = (d.equity || []).filter(r => r && r.equity != null);
  const mean = a => a.length ? a.reduce((x, y) => x + y, 0) / a.length : null;
  // drawdown on the equity curve (start capital counts as the first peak)
  let peak = base || (eq[0] ? eq[0].equity : 0), maxDd = 0, ddDate = null;
  eq.forEach(r => { if (r.equity > peak) peak = r.equity; const dd = peak ? (r.equity - peak) / peak * 100 : 0; if (dd < maxDd) { maxDd = dd; ddDate = r.date; } });
  const last = eq.length ? eq[eq.length - 1] : null, curDd = last && peak ? (last.equity - peak) / peak * 100 : null;
  // drawdown measured on the capital actually invested that day (user, 2026-11-18): fall of total P&L from its peak, divided by the invested capital
  let pnlPeak = -Infinity, maxDdInv = 0;
  eq.forEach(r => { if (r.pnl == null) return; if (r.pnl > pnlPeak) pnlPeak = r.pnl; if (r.invested > 0) maxDdInv = Math.min(maxDdInv, (r.pnl - pnlPeak) / r.invested * 100); });
  const days = eq.length && base ? Math.max(1, Math.round((new Date(last.date + 'T00:00:00') - new Date(eq[0].date + 'T00:00:00')) / 864e5)) : 0;
  const totRet = last && base ? (last.equity - base) / base * 100 : null;
  const cagr = totRet != null && days >= 90 ? (Math.pow(1 + totRet / 100, 365 / days) - 1) * 100 : null;
  // trade-level statistics, closed and open together
  const pl = closed.map(c => ({ rs: c.plRs || 0, pct: c.plPct, hold: c.holdDays })).concat(P.map(p => ({ rs: p.plRs || 0, pct: p.plPct, hold: p.ageDays })));
  const wins = pl.filter(x => x.rs > 0), loss = pl.filter(x => x.rs < 0);
  const gain = wins.reduce((a, x) => a + x.rs, 0), lossRs = Math.abs(loss.reduce((a, x) => a + x.rs, 0));
  const pf = lossRs ? gain / lossRs : (gain ? null : null);
  const wr = pl.length ? wins.length / pl.length * 100 : null;
  const aW = mean(wins.map(x => x.pct).filter(x => x != null)), aL = mean(loss.map(x => x.pct).filter(x => x != null));
  const hW = mean(wins.map(x => x.hold).filter(x => x != null)), hL = mean(loss.map(x => x.hold).filter(x => x != null));
  const expRs = pl.length ? pl.reduce((a, x) => a + x.rs, 0) / pl.length : null;
  const early = days < 90 || closed.length < 30;   // too little history to judge against a 10-year test
  const chip = (st, txt) => `<span class="d2-sc-chip ${st}">${txt}</span>`;
  const fx = (v, dp = 1) => v == null ? '—' : Number(v).toFixed(dp);
  const cmp = (live, ref, higherBetter, tol) => { if (live == null || ref == null) return chip('', '—'); if (early) return chip('early', 'Too early'); const ok = higherBetter ? live >= ref - tol : live <= ref + tol; return ok ? chip('ok', 'On track') : chip('warn', 'Below backtest'); };
  const row = (lab, live, ref, st, cls) => `<tr><td>${lab}</td><td class="${cls || ''}">${live}</td><td>${ref}</td><td>${st}</td></tr>`;
  const B = bt || {};
  const rows = [
    row('Max drawdown', eq.length ? ndFmtPct(maxDd) : '—', bt ? ndFmtPct(B.maxDd) : '—', bt ? cmp(maxDd, B.maxDd, true, 0) : chip('', '—'), maxDd < 0 ? 'neg' : ''),
    row('Max drawdown on invested capital', eq.length ? ndFmtPct(maxDdInv) : '—', '—', chip('', 'Live only'), maxDdInv < 0 ? 'neg' : ''),
    row('Current drawdown from peak', curDd == null ? '—' : ndFmtPct(curDd), '—', chip('', 'Live only'), curDd < 0 ? 'neg' : ''),
    row(`Return since start${days ? ` (${days} days)` : ''}`, totRet == null ? '—' : ndFmtPct(totRet), '—', chip('', 'Live only'), d2Cls(totRet)),
    row('Annualised return (CAGR)', cagr == null ? 'needs 3 months' : ndFmtPct(cagr), bt ? ndFmtPct(B.cagr) : '—', bt ? cmp(cagr, B.cagr, true, 3) : chip('', '—'), d2Cls(cagr)),
    row('Profit factor (closed + open)', pf == null ? '—' : fx(pf, 2), bt ? fx(B.pf, 2) : '—', bt ? cmp(pf, B.pf, true, 0.3) : chip('', '—')),
    row('Win rate (closed + open)', wr == null ? '—' : fx(wr) + '%', bt ? fx(B.winRate) + '% (closed only)' : '—', chip('', 'Not like for like')),
    row('Average winner', aW == null ? '—' : ndFmtPct(aW), bt ? ndFmtPct(B.avgWin) : '—', bt ? cmp(aW, B.avgWin, true, 3) : chip('', '—'), 'pos'),
    row('Average loser', aL == null ? '—' : ndFmtPct(aL), bt ? ndFmtPct(B.avgLoss) : '—', bt ? cmp(aL, B.avgLoss, true, 1.5) : chip('', '—'), 'neg'),
    row('Average hold: winners / losers', `${hW == null ? '—' : Math.round(hW) + 'd'} / ${hL == null ? '—' : Math.round(hL) + 'd'}`, bt ? `${B.holdWin}d / ${B.holdLoss}d` : '—', chip('', 'Context')),
    row('Expectancy per trade', expRs == null ? '—' : d2Signed(expRs), '—', chip('', 'Live only'), d2Cls(expRs)),
    row('Capital invested', base ? (((d.capital.invested || 0) / base) * 100).toFixed(1) + '% of base' : '—', '—', chip('', 'Live only')),
    row('Open positions', P.length, bt ? `up to ${B.maxPos}` : '—', chip('', 'Context'))
  ];
  t.innerHTML = '<tr><th>Metric</th><th>Live</th><th>Backtest</th><th>Status</th></tr>' + rows.join('');
  const pill = document.getElementById('d2-score-pill');
  pill.textContent = early ? `Early: ${days} days · ${closed.length} closed` : `${days} days · ${closed.length} closed`; pill.className = 'd2-pill' + (early ? ' muted' : '');
  document.getElementById('d2-score-foot').innerHTML = (bt ? `Backtest reference: ${ndEsc(B.label)} (${B.trades.toLocaleString('en-IN')} closed trades). ` : 'No backtest reference set for this workspace. ')
    + (early ? 'Statuses stay at "Too early" until there are 90 days of history and 30 closed trades: a short live run can look better or worse than a 10-year test by chance. ' : '')
    + (ddDate ? `Deepest drawdown so far was on ${ndFmtDate(ddDate)}. ` : '')
    + 'Max drawdown (first row) is on total equity, the same basis as the backtest; the invested-capital version divides the fall in P&L by the capital invested that day, so it reads larger while only part of the base is deployed, and has no backtest comparison. Return uses the equity curve (fixed starting capital, realised + unrealised); profit factor, win rate and averages use closed and open trades together.';
}

function d2Ensure() {
  const id = WS.id;
  if (WS.data[id]) { d2Render(WS.data[id]); return; }
  if (!WS_ADAPTERS[id]) return;
  wsLoad(id).then(d2Render).catch(e => console.error('Dashboard load error:', e));
}

const icFreshPaint = (el, marketDate) => { if (!el) return; const ok = !!marketDate && marketDate >= ndExpectedSession(ndNowIst()); el.style.color = ok ? 'var(--green)' : 'var(--red)'; el.style.borderColor = ok ? 'var(--green)' : 'var(--red)'; el.title = ok ? 'Up to date as of the last market close' : 'NOT up to date: the latest published close is ' + ndFmtDate(ndExpectedSession(ndNowIst())); };

// Phone header (user 2026-12-31 UI review): the freshness lines live in a panel opened from the dot; the dot turns red when either line is late, a tap anywhere else closes the panel
(function () {
  const f = document.getElementById('ws-fresh'), dot = document.getElementById('ws-dot'); if (!f || !dot) return;
  const upd = () => { dot.classList.toggle('bad', !!f.querySelector('.bad')); dot.style.visibility = f.children.length ? '' : 'hidden'; };
  if (window.MutationObserver) new MutationObserver(upd).observe(f, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
  document.addEventListener('click', e => { if (!f.contains(e.target) && !dot.contains(e.target)) f.classList.remove('open'); });
  upd();
})();

// Tab strips that scroll sideways (user 2026-12-31 UI review): a fade on the edge that still has tabs hidden (.cue-r / .cue-l, set from the scroll position, only while the strip really overflows),
// and the tab you pick scrolls to the centre so the next one is visible
(function scrollCues() {
  const SEL = '.ndm-tabs, .nav-tabs, .mom-seg, .mf-tabs, .mf-range';
  const upd = el => { const max = el.scrollWidth - el.clientWidth; el.classList.toggle('cue-r', max > 4 && el.scrollLeft < max - 4); el.classList.toggle('cue-l', max > 4 && el.scrollLeft > 4); };
  let q = 0;
  const all = () => { q = 0; document.querySelectorAll(SEL).forEach(el => { if (!el._cue) { el._cue = 1; el.addEventListener('scroll', () => upd(el), { passive: true }); } upd(el); }); };
  const kick = () => { if (!q) q = requestAnimationFrame(all); };
  if (window.MutationObserver) new MutationObserver(kick).observe(document.body, { childList: true, subtree: true });
  window.addEventListener('resize', kick); kick();
  document.addEventListener('click', e => {
    const t = e.target && e.target.closest ? e.target.closest('.ndm-tab, .nav-tab') : null; if (!t || !t.parentElement) return;
    setTimeout(() => { const p = t.parentElement; if (p.scrollWidth > p.clientWidth + 4) p.scrollTo({ left: t.offsetLeft - (p.clientWidth - t.offsetWidth) / 2, behavior: 'smooth' }); }, 60);   // sideways only: the page itself never jumps
  }, true);
})();
