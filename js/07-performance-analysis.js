// ── PERFORMANCE 2.0 (renders the active workspace's contract data) ───────────
const P2_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
function p2SignedK(v) {
  if (v == null) return '';
  const a = Math.abs(v), s = v >= 0 ? '+' : '−';
  return s + '₹' + (a >= 1000 ? (a / 1000).toFixed(a >= 10000 ? 0 : 1) + 'k' : Math.round(a));
}
// Daily series from the engine's equity curve: delta = day-over-day change in total P&L
function p2Series(d) {
  let prev = 0;
  return (d.equity || []).map(r => { const delta = r.pnl - prev; prev = r.pnl; return { date: r.date, pnl: r.pnl, equity: r.equity, delta }; });
}
function p2MaxDd(series, base) {
  let peak = base, dd = 0;
  series.forEach(s => { if (s.equity > peak) peak = s.equity; const x = (s.equity - peak) / peak * 100; if (x < dd) dd = x; });
  return dd;
}
function p2MonthSums(series) { // 'YYYY-MM' -> summed daily deltas
  const m = {};
  series.forEach(s => { const k = s.date.slice(0, 7); m[k] = (m[k] || 0) + s.delta; });
  return m;
}

function p2RenderCal(d) {
  const ser = p2Series(d), el = document.getElementById('p2-cal');
  if (!ser.length) { el.innerHTML = '<div style="grid-column:1/-1;color:var(--text-muted);font-size:12px;padding:10px 0">Daily P&amp;L appears once price history is available.</div>'; return; }
  const first = ser[0].date.slice(0, 7), lastK = ser[ser.length - 1].date.slice(0, 7);
  if (!window._p2Cal || window._p2Cal.ws !== WS.id) window._p2Cal = { ws: WS.id, key: lastK };
  const key = window._p2Cal.key, [y, m] = key.split('-').map(Number);
  // realised P&L per day (user, 2026-11-16): sum of the closed trades' P&L on their exit date, like the old sheet dashboard; days with no exit stay blank
  const byDate = {}, cnt = {}, names = {};
  (d.closed || []).forEach(c => { if (!c.exitDate) return; byDate[c.exitDate] = (byDate[c.exitDate] || 0) + (c.plRs || 0); cnt[c.exitDate] = (cnt[c.exitDate] || 0) + 1; (names[c.exitDate] = names[c.exitDate] || []).push(c.symbol); });
  const offset = (new Date(y, m - 1, 1).getDay() + 6) % 7, days = new Date(y, m, 0).getDate();
  const mk = `${y}-${String(m).padStart(2, '0')}`, mDates = Object.keys(byDate).filter(k => k.startsWith(mk));
  const sumEl = document.getElementById('p2-cal-sum'), mSum = mDates.reduce((s, k) => s + byDate[k], 0), mN = mDates.reduce((s, k) => s + cnt[k], 0);
  if (sumEl) sumEl.innerHTML = mN ? `${mN} closed · <b class="${mSum >= 0 ? 'pnl-pos' : 'pnl-neg'}">${p2SignedK(mSum)}</b>` : '<span style="color:var(--text-muted)">No closed trades</span>';
  let html = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(h => `<div class="h">${h}</div>`).join('') + '<div class="p2-day blank"></div>'.repeat(offset);
  for (let day = 1; day <= days; day++) {
    const iso = `${y}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`, v = byDate[iso];
    const wd = (offset + day - 1) % 7, we = wd >= 5;
    html += `<div class="p2-day ${v == null ? '' : v >= 0 ? 'pos' : 'neg'}${we ? ' we' : ''}"${v == null ? '' : ` title="${ndEsc((names[iso] || []).join(', '))} (${cnt[iso]} closed)"`}>${day}<small>${v == null ? '&nbsp;' : p2SignedK(v)}</small></div>`;
  }
  el.innerHTML = html;
  document.getElementById('p2-cal-label').textContent = `${P2_MONTHS[m - 1]} ${y}`;
  const nav = document.querySelectorAll('.p2-calnav button');
  nav[0].disabled = key <= first; nav[1].disabled = key >= lastK;
}
function p2CalNav(dir) {
  const d = WS.data[WS.id]; if (!d || !window._p2Cal) return;
  let [y, m] = window._p2Cal.key.split('-').map(Number); m += dir;
  if (m < 1) { m = 12; y--; } else if (m > 12) { m = 1; y++; }
  window._p2Cal.key = `${y}-${String(m).padStart(2, '0')}`;
  p2RenderCal(d);
}

// ── Closed trades by stock (user, 2026-11-29): this workspace's own closed round trips grouped by stock. Information only. ──
function p2ByStock(d) {
  const panel = document.getElementById('p2-bystock-panel'); if (!panel) return;
  const closed = (d.closed || []).filter(c => c && c.symbol);
  if (!closed.length) { panel.style.display = 'none'; return; }
  panel.style.display = '';
  const g = {};
  closed.forEach(c => { (g[c.symbol] = g[c.symbol] || []).push(c); });
  const gw = closed.filter(c => c.plRs > 0).reduce((s, c) => s + c.plRs, 0), gl = Math.abs(closed.filter(c => c.plRs < 0).reduce((s, c) => s + c.plRs, 0));
  const tot = closed.reduce((s, c) => s + (c.plRs || 0), 0), wins = closed.filter(c => c.plRs > 0).length;
  const holds = closed.map(c => c.holdDays).filter(x => x != null);
  const repeat = Object.keys(g).filter(k => g[k].length > 1);
  document.getElementById('p2-bystock-sum').innerHTML = `${closed.length} closed trade${closed.length === 1 ? '' : 's'} across ${Object.keys(g).length} stock${Object.keys(g).length === 1 ? '' : 's'} · win rate ${(wins / closed.length * 100).toFixed(0)}% · profit factor ${gl ? (gw / gl).toFixed(2) : '—'} · net ${d2Signed(tot)}`
    + (repeat.length ? ` · traded more than once: ${repeat.map(ndEsc).join(', ')}` : ' · every stock traded once so far');
  const rows = Object.keys(g).map(k => {
    const t = g[k], pl = t.reduce((s, c) => s + (c.plRs || 0), 0), pcts = t.map(c => c.plPct).filter(x => x != null), hd = t.map(c => c.holdDays).filter(x => x != null);
    const last = t.map(c => c.exitDate).filter(Boolean).sort().slice(-1)[0];
    return { k, n: t.length, w: t.filter(c => c.plRs > 0).length, pl, avg: pcts.length ? pcts.reduce((a, b) => a + b, 0) / pcts.length : null,
             best: pcts.length ? Math.max(...pcts) : null, worst: pcts.length ? Math.min(...pcts) : null, hold: hd.length ? hd.reduce((a, b) => a + b, 0) / hd.length : null, last };
  }).sort((a, b) => b.pl - a.pl);
  const nt = v => '<td style="text-align:right;font-family:var(--font-mono)">' + v + '</td>';
  document.getElementById('p2-bystock').innerHTML =
    '<thead><tr><th>Stock</th><th>Trades</th><th>Wins</th><th>Net P&amp;L</th><th>Avg %</th><th>Best %</th><th>Worst %</th><th>Avg hold (d)</th><th>Last exit</th></tr></thead><tbody>'
    + rows.map(r => `<tr><td>${ndEsc(r.k)}</td>${nt(r.n)}${nt(r.w)}<td class="${d2Cls(r.pl)}" style="text-align:right;font-family:var(--font-mono)">${d2Signed(r.pl)}</td>`
      + `${nt(ndFmtPct(r.avg))}${nt(ndFmtPct(r.best))}${nt(ndFmtPct(r.worst))}${nt(r.hold == null ? '—' : Math.round(r.hold))}<td>${r.last ? ndFmtDate(r.last) : '—'}</td></tr>`).join('')
    + `<tr class="p2-total"><td>All stocks</td>${nt(closed.length)}${nt(wins)}<td class="${d2Cls(tot)}" style="text-align:right;font-family:var(--font-mono)">${d2Signed(tot)}</td>${nt('')}${nt('')}${nt('')}${nt(holds.length ? Math.round(holds.reduce((a, b) => a + b, 0) / holds.length) : '—')}<td></td></tr></tbody>`;
  document.getElementById('p2-bystock-hint').textContent = 'Every closed round trip since tracking began (' + (WORKSPACES[WS.id].label) + '), grouped by stock; click a heading to sort';
}
function p2Render(d) {
  const set = (id, v, cls) => { const el = document.getElementById(id); if (!el) return; el.innerHTML = v; if (cls !== undefined) el.className = el.className.replace(/\b(pos|neg)\b/g, '').trim() + (cls ? ' ' + cls : ''); };
  const ws = WORKSPACES[WS.id], P = d.positions, closed = d.closed || [], base = d.capital.initial || 0;
  const fy = d2FyBounds(new Date()), ser = p2Series(d);
  set('p2-ws', ndEsc(ws.label) + ' workspace'); set('p2-fy', fy.label);
  wsPaintFresh();

  const mtm = P.reduce((s, p) => s + (p.plRs || 0), 0);
  const closedFy = closed.filter(c => c.exitDate && new Date(c.exitDate + 'T00:00:00') >= fy.start);
  const realised = closedFy.reduce((s, c) => s + (c.plRs || 0), 0);
  const total = realised + mtm, ret = base ? total / base * 100 : null;
  const dd = ser.length && base ? p2MaxDd(ser, base) : null;

  set('p2-k-pl', d2Signed(total), d2Cls(total));
  set('p2-k-ret', ret == null ? '—' : ndFmtPct(ret), d2Cls(ret));
  set('p2-k-ret-n', base ? 'On ' + ndFmtRs(base) + ' starting capital' : 'On starting capital');
  set('p2-k-real', closedFy.length ? d2Signed(realised) : '—', closedFy.length ? d2Cls(realised) : '');
  set('p2-k-real-n', closedFy.length ? 'Closed positions only' : 'No closed trades yet');
  set('p2-k-dd', dd == null ? '—' : dd === 0 ? '0.00%' : dd.toFixed(2).replace('-', '−') + '%', dd ? 'neg' : '');
  set('p2-k-closed', closedFy.length);

  document.getElementById('p2-chart').innerHTML = d2CurveSvg(d, 'p2');
  p2Projection(d);
  p2OptPerf();

  // Monthly returns
  const ms = p2MonthSums(ser), keys = Object.keys(ms).sort();
  const barsEl = document.getElementById('p2-bars');
  if (!keys.length) barsEl.innerHTML = '<div class="d2-empty-s">Monthly returns appear once price history is available.</div>';
  else {
    const maxAbs = Math.max(...keys.map(k => Math.abs(ms[k])), 1);
    barsEl.innerHTML = keys.map(k => {
      const v = ms[k], h = Math.max(3, Math.abs(v) / maxAbs * 110), mo = P2_MONTHS[+k.slice(5) - 1];
      return `<div class="p2-bar"><b class="${v >= 0 ? 'pos' : 'neg'}">${p2SignedK(v)}</b><i class="${v < 0 ? 'neg' : ''}" style="height:${h.toFixed(0)}px"></i>${mo}</div>`;
    }).join('');
  }
  if (keys.length >= 2) {
    const best = keys.reduce((a, b) => ms[b] > ms[a] ? b : a), worst = keys.reduce((a, b) => ms[b] < ms[a] ? b : a);
    set('p2-best', `Best month <b class="pos">${P2_MONTHS[+best.slice(5) - 1]}</b> · Weakest month <b class="neg">${P2_MONTHS[+worst.slice(5) - 1]}</b>`);
  } else set('p2-best', keys.length ? 'Needs at least two months of history for best / weakest.' : '—');

  // Trade quality — closed trades only
  const wins = closed.filter(c => c.plRs > 0), losses = closed.filter(c => c.plRs < 0);
  const avg = (a, f) => a.length ? a.reduce((s, x) => s + f(x), 0) / a.length : null;
  const sumW = wins.reduce((s, c) => s + c.plRs, 0), sumL = Math.abs(losses.reduce((s, c) => s + c.plRs, 0));
  const dash = '<span class="p2-sub">—</span>';
  const q = (label, val, cls) => `<tr><td>${label}</td><td class="${cls || ''}">${val}</td></tr>`;
  const prof = P.filter(p => p.plPct > 0).length;
  document.getElementById('p2-quality').innerHTML = [
    q('Win rate', closed.length ? (wins.length / closed.length * 100).toFixed(1) + '%' : dash),
    q('Profit factor', closed.length && sumL ? (sumW / sumL).toFixed(2) : dash),
    q('Expectancy / trade', closed.length ? d2Signed(avg(closed, c => c.plRs)) : dash),
    q('Average winning trade', wins.length ? ndFmtPct(avg(wins, c => c.plPct)) : dash, wins.length ? 'pos' : ''),
    q('Average losing trade', losses.length ? ndFmtPct(avg(losses, c => c.plPct)) : dash, losses.length ? 'neg' : ''),
    q('Average holding period', closed.length ? Math.round(avg(closed, c => c.holdDays)) + ' days' : dash),
    `<tr class="p2-muted"><td colspan="2" style="font-size:11px">${closed.length ? '' : 'No closed trades yet — these fill in as exits are recorded. '}Open book: ${prof} of ${P.length} positions in profit.</td></tr>`,
  ].join('');

  // Workspace comparison — only the active, connected workspace has contract data so far
  const row = (id, w) => id === WS.id
    ? `<tr><td>${w.label}</td><td class="${d2Cls(total)}">${d2Signed(total)}</td><td class="${d2Cls(ret)}">${ret == null ? '—' : ndFmtPct(ret)}</td></tr>`
    : `<tr class="p2-muted"><td>${w.label}</td><td>—</td><td>—</td></tr>`;
  document.getElementById('p2-compare').innerHTML = '<thead><tr><th>Workspace</th><th style="text-align:right">Net P&amp;L</th><th style="text-align:right">Return</th></tr></thead><tbody>'
    + Object.entries(WORKSPACES).map(([id, w]) => row(id, w)).join('')
    + '<tr class="p2-total p2-muted"><td>All workspaces</td><td>—</td><td>—</td></tr></tbody>';
  document.querySelectorAll('#p2-compare td:nth-child(2), #p2-compare td:nth-child(3)').forEach(td => { td.style.textAlign = 'right'; td.style.fontFamily = 'var(--font-mono)'; });

  p2ByStock(d);
  // Top contributors / detractors
  const byPl = P.slice().sort((a, b) => b.plRs - a.plRs);
  const top = byPl.filter(p => p.plRs > 0).slice(0, 4), bot = byPl.slice().reverse().filter(p => p.plRs < 0).slice(0, 4);
  const mrow = (p, cls) => `<tr><td>${ndEsc(p.symbol)} <span class="p2-sub">${ndFmtPct(p.plPct)}</span></td><td class="${cls}">${d2Signed(p.plRs)}</td></tr>`;
  document.getElementById('p2-movers').innerHTML =
    '<tr class="p2-muted"><td colspan="2" style="font-size:11px;font-weight:600">Top contributors</td></tr>' + (top.map(p => mrow(p, 'pos')).join('') || '<tr class="p2-muted"><td colspan="2">None</td></tr>')
    + '<tr class="p2-muted"><td colspan="2" style="font-size:11px;font-weight:600">Largest detractors</td></tr>' + (bot.map(p => mrow(p, 'neg')).join('') || '<tr class="p2-muted"><td colspan="2">None</td></tr>');
  document.getElementById('p2-movers-hint').textContent = closed.length ? 'Open-position P&L (unrealised) — the ' + closed.length + ' closed trade' + (closed.length === 1 ? ' is' : 's are') + ' listed under Analysis' : 'Open-position P&L (unrealised) — realised ranking appears once exits are recorded';

  p2RenderCal(d);

  // Quarterly & annual summary for the current FY
  const fyY = fy.start.getFullYear(), now = new Date();
  const quarters = [['Q1 · Apr–Jun', 3, 5], ['Q2 · Jul–Sep', 6, 8], ['Q3 · Oct–Dec', 9, 11], ['Q4 · Jan–Mar', 12, 14]].map(([label, m0, m1]) => {
    const from = new Date(fyY, m0, 1), to = new Date(fyY, m1 + 1, 0);
    const pl = ser.filter(s => { const t = new Date(s.date + 'T00:00:00'); return t >= from && t <= to; }).reduce((a, s) => a + s.delta, 0);
    const has = ser.some(s => { const t = new Date(s.date + 'T00:00:00'); return t >= from && t <= to; });
    const status = now < from ? 'Upcoming' : now <= to ? 'In progress' : (has ? 'Complete' : 'No data');
    return { label, pl, has, status };
  });
  const pill = s => `<span class="d2-pill${s === 'Complete' ? '' : ' muted'}" style="${s === 'In progress' ? 'border-color:var(--amber);color:var(--amber)' : ''}">${s}</span>`;
  document.getElementById('p2-quarters').innerHTML = '<thead><tr><th>Period</th><th style="text-align:right">Net P&amp;L</th><th style="text-align:right">Return</th><th style="text-align:right">Status</th></tr></thead><tbody>'
    + quarters.map(r => `<tr><td>${r.label}</td><td class="${r.has ? d2Cls(r.pl) : ''}">${r.has ? d2Signed(r.pl) : '—'}</td><td class="${r.has ? d2Cls(r.pl) : ''}">${r.has && base ? ndFmtPct(r.pl / base * 100) : '—'}</td><td>${pill(r.status)}</td></tr>`).join('')
    + `<tr class="p2-total"><td>${fy.label}</td><td class="${d2Cls(total)}">${d2Signed(total)}</td><td class="${d2Cls(ret)}">${ret == null ? '—' : ndFmtPct(ret)}</td><td></td></tr></tbody>`;
  document.querySelectorAll('#p2-quarters td:nth-child(2), #p2-quarters td:nth-child(3)').forEach(td => { td.style.textAlign = 'right'; td.style.fontFamily = 'var(--font-mono)'; });
  document.querySelectorAll('#p2-quarters td:nth-child(4)').forEach(td => { td.style.textAlign = 'right'; td.style.fontFamily = 'var(--font-ui)'; });

  set('p2-foot', `${ws.label} workspace · ${ws.strategy} · fixed starting capital of ${base ? ndFmtRs(base) : '—'} (deposits ignored). Net P&L combines realised and open-book MTM; closed trades come from ${ndCopy().closedSrc || 'the recorded fills'}.`);
}


// ── Options performance (user, 2026-12-05: 'how can I track my option trading performance', 'let's start from Dec 1'): this workspace's own data/option_ledger.json
// (closed option contracts with P&L and exit reason, built by compute_insights_facts.py). Stats are on SHORT legs (the trade decisions); hedge legs and intraday rows
// are shown separately and inside the net. Information only.
const OPT_PERF_FROM = '2026-12-01';
WS.optLedger = WS.optLedger || {};
function p2OptPerf() {
  const id = WS.id, panel = document.getElementById('p2-opt-panel'); if (!panel) return;
  const url = (WORKSPACES[id] || {}).optLedgerUrl;
  if (!url) { panel.style.display = 'none'; return; }
  const draw = j => { if (id === WS.id) p2OptDraw(j); };
  if (WS.optLedger[id]) { draw(WS.optLedger[id]); return; }
  fetch(url + '?t=' + Date.now()).then(r => r.ok ? r.json() : Promise.reject()).then(j => { WS.optLedger[id] = j; draw(j); }).catch(() => { if (id === WS.id) panel.style.display = 'none'; });
}
// Pair closed legs into spreads (user, 2026-12-05: 'pair spreads for per-spread P&L'): same stock, expiry and option type, a short and a hedge (long) leg closed within 3 days of each other form one spread; the rest stay unpaired.
function p2OptParse(c) {
  const m = /^([A-Z0-9&]+?)-?(\d{2}[A-Z]{3}|[A-Z][a-z]{2}\d{4})-?(\d+(?:\.\d+)?)-?(CE|PE)$/.exec(String(c || '')); if (!m) return null;
  const e = m[2], exp = /^\d/.test(e) ? e.slice(2).toUpperCase() + e.slice(0, 2) : e.slice(0, 3).toUpperCase() + e.slice(5);
  return { sym: m[1], exp, strike: +m[3], type: m[4] };
}
function p2OptPair(all) {
  const groups = {}, unp = [];
  all.forEach(e => { const p = p2OptParse(e.contract); if (!p || (e.side !== 'short' && e.side !== 'long')) { unp.push(e); return; } const k = p.sym + '|' + p.exp + '|' + p.type; (groups[k] = groups[k] || []).push({ e, p }); });
  const spreads = [], rest = [];
  Object.keys(groups).forEach(k => {
    const legs = groups[k].sort((a, b) => a.e.date < b.e.date ? -1 : 1), cl = []; let cur = [];
    legs.forEach(l => { if (cur.length && (Date.parse(l.e.date) - Date.parse(cur[cur.length - 1].e.date)) / 86400000 > 3) { cl.push(cur); cur = []; } cur.push(l); }); if (cur.length) cl.push(cur);
    cl.forEach(c => { const sh = c.filter(l => l.e.side === 'short'), lg = c.filter(l => l.e.side === 'long');
      if (sh.length && lg.length) spreads.push({ sym: c[0].p.sym, exp: c[0].p.exp, type: c[0].p.type, date: c[c.length - 1].e.date, short: sh.reduce((t, l) => t + l.e.pnl_rs, 0), hedge: lg.reduce((t, l) => t + l.e.pnl_rs, 0), shorts: sh.map(l => l.p.strike), hedges: lg.map(l => l.p.strike), ivp: sh[0].e.ivp, reason: sh[0].e.reason, net: c.reduce((t, l) => t + l.e.pnl_rs, 0) });
      else c.forEach(l => rest.push(l.e)); });
  });
  return { spreads, shortOnly: rest.filter(e => e.side === 'short'), hedgeOnly: rest.filter(e => e.side === 'long'), other: unp };
}
function p2OptDraw(j) {
  const panel = document.getElementById('p2-opt-panel'), body = document.getElementById('p2-opt-body'); if (!panel || !body) return;
  const all = ((j && j.entries) || []).filter(e => e.date >= OPT_PERF_FROM);
  panel.style.display = '';
  document.getElementById('p2-opt-title').textContent = WORKSPACES[WS.id].label + ' options performance · closed trades since ' + ndFmtDate(OPT_PERF_FROM);
  const sh = all.filter(e => e.side === 'short'), hedge = all.filter(e => e.side === 'long'), intra = all.filter(e => e.side === 'intraday');
  const sum = a => a.reduce((t, e) => t + (e.pnl_rs || 0), 0), cls = v => v >= 0 ? 'pos' : 'neg';
  if (!all.length) { body.innerHTML = '<div class="d2-note">No closed option trades yet since ' + ndFmtDate(OPT_PERF_FROM) + '.</div>'; return; }
  const win = sh.filter(e => e.pnl_rs > 0), loss = sh.filter(e => e.pnl_rs < 0);
  const gw = sum(win), gl = -sum(loss), n = sh.length;
  const pf = gl ? (gw / gl) : null, avgW = win.length ? gw / win.length : null, avgL = loss.length ? -gl / loss.length : null, exp = n ? sum(sh) / n : null;
  const tier = n < 10 ? ['anecdote', 'var(--red, #ef4444)'] : n < 30 ? ['weak evidence', 'var(--amber)'] : ['moderate evidence', 'var(--green, #22c55e)'];
  const kp = [['Closed short trades', n, `${win.length} won · ${loss.length} lost`], ['Win rate', n ? Math.round(win.length / n * 100) + '%' : '—', 'short legs'],
    ['Avg win / avg loss', `${ndFmtRs(avgW)} / ${ndFmtRs(avgL)}`, avgW && avgL ? 'payoff ratio ' + (avgW / Math.abs(avgL)).toFixed(2) : ''], ['Profit factor', pf == null ? '—' : pf.toFixed(2), 'gross wins ÷ gross losses', pf != null && pf < 1 ? 'neg' : 'pos'],
    ['Expectancy / trade', ndFmtRs(exp), 'short legs', exp != null ? cls(exp) : ''], ['Net P&L, all legs', ndFmtRs(sum(all)), `short ${ndFmtRs(sum(sh))} · hedge ${ndFmtRs(sum(hedge))}${intra.length ? ' · intraday ' + ndFmtRs(sum(intra)) : ''}`, cls(sum(all))]];
  const kpis = '<div class="d2-kpis a2-kpis" style="margin:0 0 12px">' + kp.map(([l, v, d, c]) => `<div class="d2-kpi"><div class="d2-label">${l}</div><div class="d2-value ${c || ''}">${v}</div><div class="d2-note">${d || ''}</div></div>`).join('') + '</div>';
  const grp = (rows, keyf, order) => { const m = {}; rows.forEach(e => { const k = keyf(e); (m[k] = m[k] || []).push(e); });
    return (order || Object.keys(m).sort((a, b) => m[b].length - m[a].length)).filter(k => m[k]).map(k => { const a = m[k], w = a.filter(e => e.pnl_rs > 0).length;
      return `<tr><td>${ndEsc(k)}</td><td class="n">${a.length}</td><td class="n">${Math.round(w / a.length * 100)}%</td><td class="n ${cls(sum(a))}">${ndFmtRs(sum(a))}</td><td class="n ${cls(sum(a) / a.length)}">${ndFmtRs(sum(a) / a.length)}</td></tr>`; }).join(''); };
  const tbl = (title, first, rows) => `<div style="flex:1 1 300px;min-width:280px"><div class="d2-title" style="font-size:13px;margin:6px 0">${title}</div><table class="p2-table"><thead><tr><th>${first}</th><th class="n">Trades</th><th class="n">Win</th><th class="n">P&amp;L</th><th class="n">Avg</th></tr></thead><tbody>${rows}</tbody></table></div>`;
  const ivb = e => e.ivp == null ? 'IVP n/a' : e.ivp >= 80 ? 'IVP 80+' : e.ivp >= 50 ? 'IVP 50-79' : 'IVP under 50';
  const days = {}; all.forEach(e => { days[e.date] = (days[e.date] || 0) + (e.pnl_rs || 0); });
  let run = 0; const dayRows = Object.keys(days).sort().map(d => { run += days[d]; return `<tr><td>${ndFmtDate(d)}</td><td class="n ${cls(days[d])}">${ndFmtRs(days[d])}</td><td class="n ${cls(run)}">${ndFmtRs(run)}</td></tr>`; }).join('');
  const worst = sh.slice().sort((a, b) => a.pnl_rs - b.pnl_rs).slice(0, 5).map(e => `<tr><td>${ndEsc(e.contract)}</td><td>${ndFmtDate(e.date)}</td><td>${ndEsc(e.reason || '')}</td><td class="n neg">${ndFmtRs(e.pnl_rs)}</td></tr>`).join('');
  const pr = p2OptPair(all), sp = pr.spreads, spW = sp.filter(x => x.net > 0), spL = sp.filter(x => x.net < 0), spGW = spW.reduce((t, x) => t + x.net, 0), spGL = -spL.reduce((t, x) => t + x.net, 0);
  const spTier = sp.length < 10 ? ['anecdote', 'var(--red, #ef4444)'] : sp.length < 30 ? ['weak evidence', 'var(--amber)'] : ['moderate evidence', 'var(--green, #22c55e)'];
  const spKp = [['Closed spreads', sp.length, `${spW.length} won · ${spL.length} lost`], ['Win rate', sp.length ? Math.round(spW.length / sp.length * 100) + '%' : '—', 'whole spread'],
    ['Avg win / avg loss', `${ndFmtRs(spW.length ? spGW / spW.length : null)} / ${ndFmtRs(spL.length ? -spGL / spL.length : null)}`, spW.length && spL.length ? 'payoff ratio ' + ((spGW / spW.length) / (spGL / spL.length)).toFixed(2) : ''],
    ['Profit factor', spGL ? (spGW / spGL).toFixed(2) : '—', 'gross wins ÷ gross losses', spGL && spGW < spGL ? 'neg' : 'pos'], ['Expectancy / spread', sp.length ? ndFmtRs(sum(sp.map(x => ({ pnl_rs: x.net })))/ sp.length) : '—', 'short + hedge', sp.length ? cls(sum(sp.map(x => ({ pnl_rs: x.net })))) : ''],
    ['Net, paired spreads', ndFmtRs(sp.reduce((t, x) => t + x.net, 0)), `short ${ndFmtRs(sp.reduce((t, x) => t + x.short, 0))} · hedge ${ndFmtRs(sp.reduce((t, x) => t + x.hedge, 0))}`, cls(sp.reduce((t, x) => t + x.net, 0))]];
  const spRows = sp.slice().sort((a, b) => a.net - b.net).map(x => `<tr><td>${ndEsc(x.sym)}</td><td>${x.type === 'CE' ? 'CS' : 'BPS'} ${x.shorts.join('/')} · hedge ${x.hedges.join('/')}</td><td>${ndFmtDate(x.date)}</td><td>${ndEsc(x.reason || '')}</td><td class="n ${cls(x.short)}">${ndFmtRs(x.short)}</td><td class="n ${cls(x.hedge)}">${ndFmtRs(x.hedge)}</td><td class="n ${cls(x.net)}"><b>${ndFmtRs(x.net)}</b></td></tr>`).join('');
  const spreadHtml = `<div class="d2-title" style="font-size:14px;margin:22px 0 8px">Per-spread P&amp;L (short + hedge legs paired)</div>`
    + (sp.length ? '<div class="d2-kpis a2-kpis" style="margin:0 0 12px">' + spKp.map(([l, v, d, c]) => `<div class="d2-kpi"><div class="d2-label">${l}</div><div class="d2-value ${c || ''}">${v}</div><div class="d2-note">${d || ''}</div></div>`).join('') + '</div>'
      + `<div class="d2-note" style="margin-bottom:8px">Sample: ${sp.length} paired spreads — <b style="color:${spTier[1]}">${spTier[0]}</b>. Paired by stock, expiry and option type with the short and hedge legs closed within 3 days of each other (a stock traded twice in the same expiry could be merged).</div>`
      + `<table class="p2-table"><thead><tr><th>Stock</th><th>Spread</th><th>Closed</th><th>Short exit</th><th class="n">Short P&amp;L</th><th class="n">Hedge P&amp;L</th><th class="n">Net</th></tr></thead><tbody>${spRows}</tbody></table>`
      : '<div class="d2-note">No spread has both legs closed yet.</div>')
    + `<div class="d2-note" style="margin-top:10px">Not paired: <b>${pr.shortOnly.length}</b> short legs closed with the hedge still open or closed earlier (${ndFmtRs(sum(pr.shortOnly))}) · <b>${pr.hedgeOnly.length}</b> hedge legs closed alone (${ndFmtRs(sum(pr.hedgeOnly))})${pr.other.length ? ' · ' + pr.other.length + ' intraday / unparsed (' + ndFmtRs(sum(pr.other)) + ')' : ''}. These sit in the leg tables above and in the net.</div>`;
  body.innerHTML = kpis
    + `<div class="d2-note" style="margin-bottom:8px">Sample: ${n} closed short trades — <b style="color:${tier[1]}">${tier[0]}</b> (under 10 anecdote, 10-29 weak, 30+ moderate). Legs are judged one by one: a spread's hedge leg is counted under hedge, not as a trade. Exit reasons are the engine's inference from the positions pull.</div>`
    + '<div style="display:flex;flex-wrap:wrap;gap:18px">'
    + tbl('Exit reason (short legs)', 'Reason', grp(sh, e => e.reason || 'unclear'))
    + tbl('Calls vs puts', 'Short leg', grp(sh, e => e.type === 'CE' ? 'Call (CS)' : 'Put (BPS)'))
    + tbl('Implied-vol percentile', 'IVP at close', grp(sh, ivb, ['IVP 80+', 'IVP 50-79', 'IVP under 50', 'IVP n/a']))
    + `<div style="flex:1 1 300px;min-width:280px"><div class="d2-title" style="font-size:13px;margin:6px 0">By day (all legs)</div><table class="p2-table"><thead><tr><th>Day</th><th class="n">P&amp;L</th><th class="n">Running</th></tr></thead><tbody>${dayRows}</tbody></table></div>`
    + `<div style="flex:1 1 420px;min-width:280px"><div class="d2-title" style="font-size:13px;margin:6px 0">Worst 5 short trades</div><table class="p2-table"><thead><tr><th>Contract</th><th>Closed</th><th>Reason</th><th class="n">P&amp;L</th></tr></thead><tbody>${worst}</tbody></table></div>`
    + '</div>' + spreadHtml;
}
// ── Equity projection panel (user, 2026-11-26): this workspace's own data/projection.json (compute_projection.py, run by the refresh). Information only.
WS.proj = WS.proj || {}; WS.projScen = WS.projScen || 'since_2022';
function p2Projection(d) {
  const id = WS.id, panel = document.getElementById('p2-proj-panel'); if (!panel) return;
  const url = (WORKSPACES[id] || {}).projectionUrl;
  if (!url) { panel.style.display = 'none'; return; }
  const draw = j => { if (id !== WS.id) return; p2ProjDraw(d, j); };
  if (WS.proj[id]) { draw(WS.proj[id]); return; }
  fetch(url + '?t=' + Date.now()).then(r => r.ok ? r.json() : Promise.reject()).then(j => { WS.proj[id] = j; draw(j); }).catch(() => { if (id === WS.id) panel.style.display = 'none'; });
}
function p2ProjSet(k) { WS.projScen = k; const j = WS.proj[WS.id]; if (j && WS.data[WS.id]) p2ProjDraw(WS.data[WS.id], j); }
function p2ProjDraw(d, j) {
  const panel = document.getElementById('p2-proj-panel'); panel.style.display = '';
  const sc = j.scenarios[WS.projScen] || j.scenarios.since_2022, keys = Object.keys(j.scenarios);
  document.getElementById('p2-proj-tabs').innerHTML = keys.map(k => `<button class="d2-chip d2-chip-btn" style="${k === WS.projScen ? 'background:var(--surface2);font-weight:700' : ''}" onclick="p2ProjSet('${k}')">${ndEsc(j.scenarios[k].label)}</button>`).join('');
  const act = (d.equity || []).filter(r => r && r.pnl != null).map(r => ({ t: new Date(r.date + 'T00:00:00').getTime(), y: r.pnl }));
  const fut = j.dates.map((x, i) => ({ t: new Date(x + 'T00:00:00').getTime(), lo: sc.p10[i], mid: sc.p50[i], hi: sc.p90[i] }));
  const W = 1150, H = 300, L = 66, R = 22, T = 16, B = 26;
  const ys = act.map(p => p.y).concat(fut.map(p => p.lo), fut.map(p => p.hi), [0, j.stop_out.pnl_if_all_hit_line]);
  let lo = Math.min(...ys), hi = Math.max(...ys); const pad = (hi - lo) * 0.08 || 1000; lo -= pad; hi += pad;
  const t0 = act.length ? act[0].t : fut[0].t, t1 = fut[fut.length - 1].t;
  const X = t => L + (t - t0) / (t1 - t0) * (W - L - R), Y = v => T + (1 - (v - lo) / (hi - lo)) * (H - T - B);
  let g = '';
  for (let i = 0; i <= 4; i++) { const v = lo + (hi - lo) * i / 4, y = Y(v); g += `<path d="M${L} ${y.toFixed(1)}H${W - R}" stroke="var(--border)" stroke-dasharray="3 5"/><text x="${L - 7}" y="${(y + 3).toFixed(1)}" text-anchor="end" fill="var(--text-muted)" font-size="10">${d2Compact(v)}</text>`; }
  const band = fut.map((p, i) => (i ? 'L' : 'M') + X(p.t).toFixed(1) + ' ' + Y(p.hi).toFixed(1)).join(' ') + ' ' + fut.slice().reverse().map(p => 'L' + X(p.t).toFixed(1) + ' ' + Y(p.lo).toFixed(1)).join(' ') + 'Z';
  const line = (arr, f) => arr.map((p, i) => (i ? 'L' : 'M') + X(p.t).toFixed(1) + ' ' + Y(f(p)).toFixed(1)).join(' ');
  let ticks = ''; for (let i = 0; i <= 5; i++) { const t = t0 + (t1 - t0) * i / 5; ticks += `<text x="${X(t).toFixed(1)}" y="${H - 8}" text-anchor="${i === 0 ? 'start' : i === 5 ? 'end' : 'middle'}" fill="var(--text-muted)" font-size="10">${new Date(t).toLocaleDateString('en-IN', { month: 'short', year: '2-digit' })}</text>`; }
  const floorY = Y(j.stop_out.pnl_if_all_hit_line), zeroY = Y(0);
  document.getElementById('p2-proj-chart').innerHTML = `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Equity projection">${g}
    <path d="M${L} ${zeroY.toFixed(1)}H${W - R}" stroke="var(--text-muted)" stroke-width="1"/>
    <path d="M${L} ${floorY.toFixed(1)}H${W - R}" stroke="var(--red)" stroke-width="1" stroke-dasharray="4 4"/><text x="${W - R}" y="${(floorY - 4).toFixed(1)}" text-anchor="end" fill="var(--red)" font-size="10">stop-out floor ${d2Compact(j.stop_out.pnl_if_all_hit_line)}</text>
    <path d="${band}" fill="var(--accent)" opacity="0.15"/>
    <path d="${line(fut, p => p.lo)}" fill="none" stroke="var(--accent)" stroke-width="1" stroke-dasharray="3 3"/><path d="${line(fut, p => p.hi)}" fill="none" stroke="var(--accent)" stroke-width="1" stroke-dasharray="3 3"/>
    <path d="${line(fut, p => p.mid)}" fill="none" stroke="var(--accent)" stroke-width="2.2"/>
    ${act.length > 1 ? `<path d="${line(act, p => p.y)}" fill="none" stroke="var(--green)" stroke-width="2.4"/>` : ''}${ticks}</svg>`;
  const row = (lbl, i) => `<tr><td>${lbl}</td><td class="${d2Cls(sc.p10[i])}">${d2Signed(sc.p10[i])}</td><td class="${d2Cls(sc.p50[i])}"><b>${d2Signed(sc.p50[i])}</b></td><td class="${d2Cls(sc.p90[i])}">${d2Signed(sc.p90[i])}</td></tr>`;
  document.getElementById('p2-proj-table').innerHTML = `<thead><tr><th>Total P&amp;L at</th><th>Bad year (P10)</th><th>Median</th><th>Good year (P90)</th></tr></thead><tbody>${row('3 months', 3)}${row('6 months', 6)}${row('12 months', 12)}</tbody>`;
  const z = j.sizing || {}, kv = (k, v) => `<tr><td>${k}</td><td style="text-align:right">${v}</td></tr>`;
  document.getElementById('p2-proj-size').innerHTML = '<tbody>'
    + kv('Capital base', ndFmtRs(j.base) + ' (fixed; deposits ignored)')
    + kv('Position size now', `<b>${ndFmtRs(z.effective_tier_rs)}</b> per new position (base ${ndFmtRs(z.base_tier_rs)}${z.doubled ? ' × 2: doubled while the book has 100+ positions ever opened and P&L is not negative' : ''})`)
    + kv('Size ladder', `+${ndFmtRs(z.increment_rs)} for every ${z.increment_per_trades} ${ndEsc(z.ladder_basis)} · counted so far ${z.trades_counted_now} · next step at ${z.next_step_at_trades}`)
    + kv('Invested now', `${ndFmtRs(z.invested_now)} in ${j.open_positions} positions (average ${ndFmtRs(z.avg_position_now)} each)`)
    + kv('New entries per year (assumed)', `${sc.entries_per_year}, from the backtest rate · after the cash limit about ${sc.new_trades_12m_median} are taken and ${sc.entries_skipped_no_cash_12m_median} skipped for lack of cash`)
    + kv('Position size in 12 months', `<b>${ndFmtRs(sc.tier_at_12m_median)}</b> (median) as closed trades pile up and the ladder steps up`)
    + kv('Peak invested', `about ${sc.peak_invested_pct_of_base}% of the capital base (cash-limited, no leverage)`)
    + '</tbody>';
  const base = j.base || 0, med = sc.p50[12];
  document.getElementById('p2-proj-note').innerHTML = `Today ${d2Signed(j.pnl_now)} · ${j.open_positions} open positions · tier ${ndFmtRs(j.tier_now)} · about ${sc.entries_per_year} new entries a year · chance of a loss at 12 months ${sc.prob_loss_12m_pct}% · median 12-month result is ${base ? (med / base * 100).toFixed(1) + '% of the ' + ndFmtRs(base) + ' base' : '—'}.<br>`
    + `<b>Stop-out floor:</b> if every open position closed on its own Supertrend line today (${j.positions_with_stop_line} of ${j.open_positions} have a green line), total P&amp;L would be about ${d2Signed(j.stop_out.pnl_if_all_hit_line)} (a further ${d2Signed(j.stop_out.extra_loss_if_all_hit_line)} from here, before any gap).<br>`
    + `<span style="color:var(--text-muted)">${(j.caveats || []).map(ndEsc).join(' ')} Simulated ${j.runs} runs on ${ndEsc(j.market_data_date)} data. Information only.</span>`;
}
// Performance sub-tabs (user 2026-12-31): Overview (equity, months, trade quality), Options & projection, Trades (contributors, by stock, comparison), Calendar & quarters
const p2St = { tab: 'overview' };
// Long lists on a phone (user 2026-12-31 UI review): a table of more than 20 rows shows its first 15 stacked cards with a 'Show all N' button; desktop and tablet are unchanged (the button and the row limit are phone-only CSS)
function p2Long() {
  document.querySelectorAll('#page-performance2 table.p2-table').forEach(t => {
    const n = t.tBodies[0] ? t.tBodies[0].rows.length : 0; let b = t.nextElementSibling && t.nextElementSibling.classList.contains('p2-more') ? t.nextElementSibling : null;
    if (n <= 20) { t.classList.remove('p2-long', 'p2-all'); if (b) b.remove(); return; }
    t.classList.add('p2-long');
    if (!b) { b = document.createElement('button'); b.className = 'd2-chip d2-chip-btn p2-more'; b.onclick = () => { t.classList.toggle('p2-all'); p2Long(); }; t.after(b); }
    b.textContent = t.classList.contains('p2-all') ? 'Show fewer' : 'Show all ' + n + ' rows';
  });
}
function p2Tab(name) {
  if (name) p2St.tab = name;
  const t = p2St.tab, pg = document.getElementById('page-performance2'); if (!pg) return;
  p2Long();
  pg.querySelectorAll('[data-ptab]').forEach(el => el.classList.toggle('p2-off', el.dataset.ptab !== t));
  pg.querySelectorAll('#p2-tabs [data-p2tab]').forEach(b => { const on = b.dataset.p2tab === t; b.classList.toggle('active', on); b.setAttribute('aria-selected', on); });
  const em = document.getElementById('p2-opt-empty');   // shown only when the Options tab is open and neither options panel has data for this workspace
  if (em) { const has = ['p2-opt-panel', 'p2-proj-panel'].some(i => { const e = document.getElementById(i); return e && e.style.display !== 'none'; }); em.style.display = t === 'options' && !has ? '' : 'none'; }
}
function p2Ensure() {
  const id = WS.id, done = d => { p2Render(d); p2Tab(); setTimeout(p2Tab, 1200); };   // the options panels fill in after their own fetch, so the empty note is re-checked
  if (WS.data[id]) { done(WS.data[id]); return; }
  if (!WS_ADAPTERS[id]) return;
  wsLoad(id).then(done).catch(e => console.error('Performance load error:', e));
}

// ── ANALYSIS 2.0 (renders the active workspace's contract data) ──────────────
// Built only from what the contract really has (open positions, entry signals, equity series).
// Sections that need closed-trade history say so instead of showing invented numbers, and all
// copy follows the workspace strategy's own rules (nd252: single exit = Supertrend red, add-on rule,
// no stops / partials) — not stop-loss / R-multiple language.
const A2_TABS = ['overview', 'risk', 'loss', 'trend', 'behaviour', 'attribution', 'opportunities'];
const A2_TAB_KEY = 'tj_a2_tab';
const A2_AGE = [['≤ 7 days', 7], ['7–30 days', 30], ['30–60 days', 60], ['60–90 days', 90], ['> 90 days', Infinity]];
const a2Cost = p => (p.qty || 0) * (p.avgCost || 0);
const a2Share = (a, b) => b ? (a / b * 100) : 0;
const a2Avg = (arr, f) => arr.length ? arr.reduce((s, x) => s + f(x), 0) / arr.length : null;
const a2Dash = '<span style="color:var(--text-muted)">—</span>';
const a2Pct = v => v == null ? a2Dash : ndFmtPct(v).replace('-', '−');

function a2Tab(name) {
  if (!A2_TABS.includes(name)) name = 'overview';
  A2_TABS.forEach(t => {
    const v = document.getElementById('a2-v-' + t); if (v) v.classList.toggle('active', t === name);
    const b = document.querySelector('#a2-tabs .ndm-tab[data-tab="' + t + '"]'); if (b) b.classList.toggle('active', t === name);
  });
  try { localStorage.setItem(A2_TAB_KEY, name); } catch (e) {}
}

function a2Panel(title, small, body) {
  return `<div class="d2-panel"><div class="d2-panel-head"><div><div class="d2-title">${title}</div>${small ? `<div class="d2-hint">${small}</div>` : ''}</div></div>${body}</div>`;
}
const a2Rows = rows => '<div class="p2-body">' + rows.map(([l, v, c]) => `<div class="a2-row"><span>${l}</span><b class="${c || ''}">${v}</b></div>`).join('') + '</div>';
const a2Table = (heads, rows) => `<table class="p2-table a2-t"><thead><tr>${heads.map(h => `<th>${h}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>`;
const ccBare = items => items.map(([l, v, , c]) => [l, v, '', c]);   // Options header: no explanation under the numbers (user, 2026-12-06)
const a2Metrics = items => '<section class="d2-kpis a2-kpis' + (items.length === 7 ? ' a2-kpis7' : items.length === 8 ? ' a2-kpis8' : items.length === 9 ? ' a2-kpis9' : items.length === 10 ? ' a2-kpis10' : '') + '">' + items.map(([l, v, desc, c]) => `<div class="d2-kpi"><div class="d2-label">${l}</div><div class="d2-value ${c || ''}">${v}</div><div class="d2-note">${desc}</div></div>`).join('') + '</section>';
const a2Items = items => '<div class="a2-items">' + items.map(([dot, t, desc]) => `<div class="a2-item"><i class="dot ${dot || ''}"></i><div><b>${t}</b><div class="d">${desc}</div></div></div>`).join('') + '</div>';
const a2Pending = (what, why) => `<div class="a2-pending"><b>${what}</b><br>${why}</div>`;
const a2Bars = items => {
  const max = Math.max(...items.map(i => i.n), 1);
  return '<div class="a2-bars">' + items.map(i => `<div class="a2-bar"><b>${i.n}</b><i class="${i.cls || ''}" style="height:${Math.max(3, i.n / max * 100).toFixed(0)}px"></i>${i.label}</div>`).join('') + '</div>';
};
const a2Grid = (cls, ...panels) => `<div class="a2-grid ${cls}">${panels.join('')}</div>`;

function a2Stats(d) {
  const P = d.positions, n = P.length, rules = d.rules || {};
  const cost = P.reduce((s, p) => s + a2Cost(p), 0), mtm = P.reduce((s, p) => s + (p.plRs || 0), 0);
  const ages = P.map(p => p.ageDays || 0).sort((a, b) => a - b);
  let lo = -1;
  const buckets = A2_AGE.map(([label, hi]) => {
    const g = P.filter(p => (p.ageDays || 0) > lo && (p.ageDays || 0) <= hi); lo = hi;
    return { label, n: g.length, prof: g.filter(p => p.plPct > 0).length, avg: a2Avg(g, p => p.plPct), mtm: g.reduce((s, p) => s + (p.plRs || 0), 0) };
  });
  const sec = {};
  P.forEach(p => { const k = p.sector || 'Unclassified'; const o = sec[k] = sec[k] || { k, n: 0, cost: 0, mtm: 0, pls: [] }; o.n++; o.cost += a2Cost(p); o.mtm += p.plRs || 0; o.pls.push(p.plPct); });
  const sectors = Object.values(sec).sort((a, b) => b.cost - a.cost);
  const ent = d.signals.entry;
  return {
    P, n, rules, cost, mtm, ent,
    prof: P.filter(p => p.plPct > 0).length, loss: P.filter(p => p.plPct < 0).length,
    green: P.filter(p => (p.supertrend || '').toLowerCase() === 'green').length,
    ageAvg: n ? ages.reduce((s, x) => s + x, 0) / n : 0, ageMed: n ? ages[Math.floor(n / 2)] : 0, ageMax: n ? ages[n - 1] : 0,
    buckets, sectors, byCost: P.slice().sort((a, b) => a2Cost(b) - a2Cost(a)),
    exits: P.filter(p => p.signal === 'EXIT'), addons: P.filter(p => p.signal === 'ADD-ON'), added: P.filter(p => p.adds > 0),
    hasSma: P.some(p => p.sma200 != null),
    entCapital: ent.reduce((s, e) => s + (e.qtyToBuy || 0) * (e.cmp || 0), 0),
    hotEnt: ent.filter(e => e.hot52wh || e.hotTurn),
    tier: d.capital.tierSize, trigger: rules.addTriggerPct,
  };
}

function a2Overview(d, S) {
  const profPct = a2Share(S.prof, S.n), greenPct = a2Share(S.green, S.n);
  const metrics = a2Metrics([
    ['Open book in profit', `${S.prof} / ${S.n}`, `${profPct.toFixed(0)}% of positions`, profPct >= 60 ? 'pos' : 'neg'],
    ['Supertrend green', `${S.green} / ${S.n}`, 'Trend intact — exit only on a red flip', greenPct >= 80 ? 'pos' : ''],
    ['Average holding', Math.round(S.ageAvg) + ' days', `Median ${S.ageMed}d · longest ${S.ageMax}d`, ''],
    ['Add-ons', `${S.addons.length} eligible`, `${S.added.length} position${S.added.length === 1 ? '' : 's'} already added to`, S.addons.length ? 'pos' : ''],
    ['Open MTM', d2Signed(S.mtm), `${ndFmtPct(a2Share(S.mtm, S.cost))} on deployed capital`, d2Cls(S.mtm)],
  ]);
  const insight = `<div class="a2-insight"><strong>Primary diagnostic:</strong> ${S.green} of ${S.n} positions are Supertrend-green. The strategy's only exit is a red flip, so ${S.exits.length ? `${S.exits.length} position${S.exits.length === 1 ? ' is' : 's are'} due for exit (${S.exits.map(p => ndEsc(p.symbol)).join(', ')})` : 'no position is due for exit'}; `
    + `${S.addons.length} ${S.addons.length === 1 ? 'is' : 'are'} eligible for the add-on (${S.trigger >= 0 ? 'position in loss' : String(S.trigger).replace('-', '−') + '% or worse'}). The book is ${S.prof} / ${S.n} in profit, with an average hold of ${Math.round(S.ageAvg)} days.</div>`;
  const risk = a2Panel('Capital at risk', 'Open portfolio snapshot', a2Rows([
    ['Open portfolio MTM', d2Signed(S.mtm), d2Cls(S.mtm)],
    ['Profitable open positions', `${S.prof} / ${S.n} <span class="${profPct >= 60 ? 'pos' : 'neg'}">(${profPct.toFixed(0)}%)</span>`],
    ['Deployed capital', ndFmtRs(S.cost)],
    ['Largest sector', S.sectors[0] ? `${ndEsc(S.sectors[0].k)} · ${a2Share(S.sectors[0].cost, S.cost).toFixed(0)}%` : '—'],
  ]) + `<div class="p2-body" style="padding-top:0"><div class="a2-note">${(d.capital && d.capital.initial) ? `Deployed capital is ${(S.cost / d.capital.initial * 100).toFixed(1)}% of the ${ndFmtRs(d.capital.initial)} base, so ${ndFmtRs(d.capital.initial - S.cost)} is still undeployed.` : 'Starting capital is not set.'}</div></div>`);
  const book = a2Panel("Today's action book", 'What the rules ask for right now', a2Rows([
    ['Exit signals (Supertrend red)', `${S.exits.length} · realises ${d2Signed(S.exits.reduce((s, p) => s + (p.plRs || 0), 0))}`],
    ['Add-on candidates', `${S.addons.length} · ${ndFmtRs(S.addons.reduce((s, p) => s + (p.addQty || 0) * (p.cmp || 0), 0))} to add`],
    ['Entry candidates', `${S.ent.length} · ${ndFmtRs(S.entCapital)} if all taken`],
    ['…in hot sectors', `${S.hotEnt.length} of ${S.ent.length}`],
  ]) + '<div class="p2-body" style="padding-top:0"><div class="a2-note">Entry capital uses the tier size with a one-share minimum, so expensive stocks exceed the tier.</div></div>');
  const sizing = a2Panel('Position sizing', 'Against the current tier', a2Rows([
    ['Tier size', ndFmtRs(S.tier)],
    ['Average position (cost)', S.n ? ndFmtRs(S.cost / S.n) : '—'],
    ['Positions above tier', `${S.P.filter(p => a2Cost(p) > S.tier * 1.05).length} of ${S.n}`],
    ['Largest position', S.byCost[0] ? `${ndEsc(S.byCost[0].symbol)} · ${ndFmtRs(a2Cost(S.byCost[0]))}` : '—'],
  ]) + '<div class="p2-body" style="padding-top:0"><div class="a2-callout">Quantity is floored to <b>one share</b>, so high-priced stocks naturally exceed the ₹ tier — the system never skips a signal for price.</div></div>');
  const age = a2Panel('Open positions by age', 'Capital by holding duration', a2Table(['Age bucket', 'Positions', 'Profitable', 'Avg P&L', 'Total MTM'],
    S.buckets.map(b => `<tr><td>${b.label}</td><td>${b.n}</td><td>${b.prof} / ${b.n}</td><td class="${d2Cls(b.avg)}">${a2Pct(b.avg)}</td><td class="${d2Cls(b.mtm)}">${b.n ? d2Signed(b.mtm) : '—'}</td></tr>`)));
  const attn = a2Panel('What deserves attention', 'Evidence-led review queue', a2Items([
    [S.exits.length ? 'bad' : 'good', 'Exit signals', S.exits.length ? `${S.exits.length} position(s) flipped Supertrend red — the strategy exits unconditionally, regardless of P&L.` : 'No position has a red Supertrend right now.'],
    [S.addons.length ? '' : 'good', 'Add-on discipline', S.addons.length ? `${S.addons.length} position(s) meet the ${String(S.trigger).replace('-', '−')}% add-on rule with the cooldown satisfied.` : 'No position currently meets the add-on rule.'],
    [a2Share(S.sectors[0] ? S.sectors[0].cost : 0, S.cost) > 35 ? '' : 'good', 'Sector concentration', S.sectors[0] ? `${ndEsc(S.sectors[0].k)} holds ${a2Share(S.sectors[0].cost, S.cost).toFixed(0)}% of deployed capital across ${S.sectors[0].n} positions.` : 'No sector data.'],
  ]));
  return metrics + insight + a2Grid('a2-g3', risk, book, sizing) + a2Grid('a2-g2', age, attn);
}

function a2Risk(d, S) {
  const age = a2Panel('Capital leakage by age', 'Open positions by holding duration', a2Table(['Age', 'Positions', 'Profitable', 'Avg P&L', 'Total MTM'],
    S.buckets.map(b => `<tr><td>${b.label}</td><td>${b.n}</td><td>${b.prof} / ${b.n}</td><td class="${d2Cls(b.avg)}">${a2Pct(b.avg)}</td><td class="${d2Cls(b.mtm)}">${b.n ? d2Signed(b.mtm) : '—'}</td></tr>`)));
  const conc = a2Panel('Concentration by sector', 'Share of deployed capital', a2Table(['Sector', 'Positions', 'Invested', 'Share', 'MTM'],
    S.sectors.map(s => `<tr><td>${ndEsc(s.k)}</td><td>${s.n}</td><td>${ndFmtRs(s.cost)}</td><td><div class="a2-meter" style="display:inline-block;width:46px;vertical-align:middle;margin-right:6px"><i style="width:${a2Share(s.cost, S.cost).toFixed(0)}%"></i></div>${a2Share(s.cost, S.cost).toFixed(0)}%</td><td class="${d2Cls(s.mtm)}">${d2Signed(s.mtm)}</td></tr>`)));
  const top = a2Panel('Largest holdings', 'Top 8 by capital invested', a2Table(['Stock', 'Invested', 'Share', 'P&L %', 'Signal'],
    S.byCost.slice(0, 8).map(p => `<tr><td>${ndEsc(p.symbol)}</td><td>${ndFmtRs(a2Cost(p))}</td><td>${a2Share(a2Cost(p), S.cost).toFixed(1)}%</td><td class="${ndPnlCls(p.plPct)}">${a2Pct(p.plPct)}</td><td>${p.signal}</td></tr>`)));
  const redMtm = S.exits.reduce((s, p) => s + (p.plRs || 0), 0);
  const act = a2Panel('Pending actions & capital', 'Sensitivity of the open book to the rules', a2Rows([
    ['Base — current open MTM', d2Signed(S.mtm), d2Cls(S.mtm)],
    ['If red-flip exits execute at today\'s close', `${d2Signed(redMtm)} realised`, d2Cls(redMtm)],
    ['Cash to add on eligible positions', ndFmtRs(S.addons.reduce((s, p) => s + (p.addQty || 0) * (p.cmp || 0), 0))],
    ['Cash for all entry candidates', ndFmtRs(S.entCapital)],
  ]) + '<div class="p2-body" style="padding-top:0"><div class="a2-note">Sensitivity views of today\'s rules — not forecasts.</div></div>');
  return a2Grid('a2-g2', age, conc) + a2Grid('a2-g2', top, act);
}

function a2ClosedTable(d) {
  const c = d.closed || [];
  if (!c.length) return a2Pending('No closed trades yet.', 'Closed-trade analysis fills in as exits are recorded.');
  const pl = c.reduce((x, t) => x + t.plRs, 0);
  return a2Table(['Stock', 'Entry', 'Exit', 'Held', 'Adds', 'P&L %', 'P&L ₹'], c.map(t => `<tr><td>${ndEsc(t.symbol)}</td><td>${ndFmtDate(t.entryDate)}</td><td>${ndFmtDate(t.exitDate)}</td><td>${t.holdDays}d</td><td>${t.adds}</td><td class="${ndPnlCls(t.plPct)}">${a2Pct(t.plPct)}</td><td class="${d2Cls(t.plRs)}">${d2Signed(t.plRs)}</td></tr>`))
    + `<div class="d2-edge-foot">${c.length} closed trade${c.length === 1 ? '' : 's'} · net ${d2Signed(pl)} (gross of charges) — too small a sample for conclusions yet.</div>`;
}

function a2Loss(d, S) {
  const P = S.P;
  const edges = [['< −10%', -Infinity, -10], ['−10 to −6%', -10, -6], ['−6 to −3%', -6, -3], ['−3 to 0%', -3, 0], ['0 to 5%', 0, 5], ['5 to 10%', 5, 10], ['> 10%', 10, Infinity]];
  const bars = edges.map(([label, lo, hi]) => ({ label, n: P.filter(p => p.plPct >= lo && p.plPct < hi).length, cls: hi <= 0 ? 'neg' : '' }));
  const dist = a2Panel('Open P&L distribution', 'Where the open book sits today', a2Bars(bars));
  const trig = S.trigger;
  const inLoss = P.filter(p => p.plPct <= trig).sort((a, b) => a.plPct - b.plPct);
  const trigPanel = a2Panel(trig >= 0 ? 'Positions in loss' : `Positions beyond the ${String(trig).replace('-', '−')}% add-on trigger`, 'Held until recovery by design — add when eligible', inLoss.length
    ? a2Table(['Stock', 'P&L %', 'Age', 'Trend', 'Flip', 'Add-on'], inLoss.map(p => `<tr><td>${ndEsc(p.symbol)}</td><td class="neg">${a2Pct(p.plPct)}</td><td>${p.ageDays}d</td><td>${ndTrendPill(p.supertrend)}</td><td class="${ndFlipDays(p) === 0 ? 'nd-flip-today' : ''}">${ndFlipText(p) || ndDash}</td><td>${p.signal === 'ADD-ON' ? '<span class="pos">Eligible</span>' : (p.supertrend || '').toLowerCase() === 'red' ? 'Exit rule' : 'Cooldown'}</td></tr>`))
    : a2Pending(trig >= 0 ? 'No position is in loss.' : 'No position is beyond the add-on trigger.', trig >= 0 ? 'Every open position is in profit.' : 'Every open position is above ' + String(trig).replace('-', '−') + '%.'));
  const closed = a2Panel('Closed trades', ndCopy().closedHint || 'Round trips from the imported transaction report', a2ClosedTable(d));
  return a2Grid('a2-g2', dist, trigPanel) + a2Grid('a2-g2', closed, a2Panel('How ' + (ndCopy().strat || 'the strategy') + ' treats losses', 'Strategy rules, not stop-losses', a2Items([
    ['', 'No stop-loss', 'A loss is held. The only exit is the Supertrend turning red' + (WS.id === 'az' ? ', whatever the profit or loss.' : ', regardless of P&L.')],
    ['', 'Add on weakness', `${trig >= 0 ? 'In loss vs WAC' : 'At ' + String(trig).replace('-', '−') + '% or worse vs WAC'} with Supertrend still green and the ${(d.rules || {}).addCooldownDays || 7}-day cooldown met, add ${Math.round(((d.rules || {}).addFraction || 0.1) * 100)}% of the quantity.`],
  ].concat((WORKSPACES[WS.id].cfg || {}).ref ? [['good', 'Backtest reference', 'nd252 10-year backtest: 42.05% win rate and +8.45% average P&L per trade — a low-win-rate, large-winner profile.']] : []))));
}

function a2Trend(d, S) {
  const P = S.P, n = S.n;
  const row = (label, k, goodWhenTrue = true) => `<tr><td>${label}</td><td>${k}</td><td>${a2Share(k, n).toFixed(1)}%</td></tr>`;
  const a200 = P.filter(p => p.sma200 != null && p.cmp >= p.sma200).length, b200 = P.filter(p => p.sma200 != null && p.cmp < p.sma200).length;
  const a50 = P.filter(p => p.sma50 != null && p.cmp >= p.sma50).length, b50 = P.filter(p => p.sma50 != null && p.cmp < p.sma50).length;
  const sma = S.hasSma ? a2Table(['Trend state', 'Positions', '% of total'], [row('Supertrend green', S.green), row('Supertrend red', n - S.green), row('Above 200 SMA', a200), row('Below 200 SMA', b200), row('Above 50 SMA', a50), row('Below 50 SMA', b50)])
    : a2Table(['Trend state', 'Positions', '% of total'], [row('Supertrend green', S.green), row('Supertrend red', n - S.green)]);
  const smaAsOf = (P.find(p => p.smaAsOf) || {}).smaAsOf;
  const trendPanel = a2Panel('Trend health', 'Supertrend and moving averages', sma + (smaAsOf ? `<div class="d2-edge-foot">Moving averages use price history through ${ndFmtDate(smaAsOf)}.</div>` : ''));
  const dist = [['≤ 2% below high', 0, 2], ['2–5%', 2, 5], ['5–10%', 5, 10], ['> 10% below', 10, Infinity]];
  const away = a2Panel('Distance from 52-week high', 'How far open positions sit below their highs', a2Table(['Bucket', 'Positions', 'Avg P&L'], dist.map(([l, lo, hi]) => {
    const g = P.filter(p => p.pctFromHigh != null && -p.pctFromHigh >= lo && -p.pctFromHigh < hi); return `<tr><td>${l}</td><td>${g.length}</td><td class="${d2Cls(a2Avg(g, p => p.plPct))}">${a2Pct(a2Avg(g, p => p.plPct))}</td></tr>`; })));
  const rsi = [['RSI > 70', 70, 101], ['50–70', 50, 70], ['30–50', 30, 50], ['< 30', 0, 30]];
  const rsiPanel = a2Panel('RSI(14) of open positions', 'Momentum read', a2Table(['RSI bucket', 'Positions', 'Avg P&L'], rsi.map(([l, lo, hi]) => {
    const g = P.filter(p => p.rsi != null && p.rsi >= lo && p.rsi < hi); return `<tr><td>${l}</td><td>${g.length}</td><td class="${d2Cls(a2Avg(g, p => p.plPct))}">${a2Pct(a2Avg(g, p => p.plPct))}</td></tr>`; })));
  const flips = P.filter(p => /Flipped/.test(p.flip || '')).sort((a, b) => (a.flip || '').localeCompare(b.flip || ''));
  const flipPanel = a2Panel('Recent Supertrend flips', 'Positions whose trend turned recently', flips.length
    ? a2Table(['Stock', 'Trend', 'Flip', 'P&L %'], flips.map(p => `<tr><td>${ndEsc(p.symbol)}</td><td>${ndTrendPill(p.supertrend)}</td><td class="${ndFlipDays(p) === 0 ? 'nd-flip-today' : ''}">${ndFlipText(p) || ndDash}</td><td class="${ndPnlCls(p.plPct)}">${a2Pct(p.plPct)}</td></tr>`))
    : a2Pending('No recent flips.', 'No open position has flipped Supertrend colour in the recent window.'));
  return a2Grid('a2-g2', trendPanel, away) + a2Grid('a2-g2', rsiPanel, flipPanel);
}

function a2Behaviour(d, S) {
  const metrics = a2Metrics([
    ['Average position', S.n ? ndFmtRs(S.cost / S.n) : '—', `Tier ${ndFmtRs(S.tier)}`, ''],
    ['Positions with add-ons', S.added.length, 'Averaged down so far', ''],
    ['Add-ons eligible now', S.addons.length, 'Rule met, cooldown satisfied', S.addons.length ? 'pos' : ''],
    ['Exit signals open', S.exits.length, 'Red Supertrend, still held', S.exits.length ? 'neg' : 'pos'],
    ['Average holding', Math.round(S.ageAvg) + ' days', 'Open positions', ''],
  ]);
  const rule = (name, status, cls, detail) => `<tr><td>${name}</td><td class="${cls}">${status}</td><td style="font-family:var(--font-ui);color:var(--text-muted);font-size:11.5px">${detail}</td></tr>`;
  const adherence = a2Panel('Rule adherence', 'Is the book following the ' + (ndCopy().strat || '') + ' rules?', a2Table(['Rule', 'Status', 'Detail'], [
    rule('Exit when Supertrend turns red', S.exits.length ? `${S.exits.length} open` : 'Clear', S.exits.length ? 'neg' : 'pos', S.exits.length ? S.exits.map(p => ndEsc(p.symbol) + ' (' + (p.flip || 'red') + ')').join(', ') : 'No red position is still held'),
    rule(S.trigger >= 0 ? 'Add 10% when in loss' : 'Add 10% when ≤ ' + String(S.trigger).replace('-', '−') + '%', `${S.addons.length} eligible`, S.addons.length ? 'pos' : '', `${S.added.length} position(s) already added to`),
    rule('Quantity floor of one share', `${S.P.filter(p => a2Cost(p) > S.tier * 1.05).length} above tier`, '', 'High-priced stocks exceed the tier by design'),
    rule(ndCopy().entryRule || 'Enter on a fresh signal', `${S.ent.length} candidates`, '', `${S.hotEnt.length} in hot sectors`),
  ]));
  const hold = a2Panel('Holding period of open positions', 'Distribution of time in trade', a2Rows([
    ['Average', Math.round(S.ageAvg) + ' days'], ['Median', S.ageMed + ' days'], ['Longest', S.ageMax + ' days'],
    ['Entered in the last 7 days', S.P.filter(p => p.ageDays <= 7).length + ' positions'],
  ]));
  const closed = a2Panel('Closed-trade behaviour modules', 'Need recorded exits', a2Table(['Diagnostic', 'Why it matters', 'Status'], [
    '<tr><td>Winner vs loser holding period</td><td style="font-family:var(--font-ui)">Losers are held by design; compare to winners</td><td>Needs closed trades</td></tr>',
    '<tr><td>MAE / MFE</td><td style="font-family:var(--font-ui)">How deep losers go before recovering</td><td>Needs closed trades</td></tr>',
    '<tr><td>Win rate vs 42% reference</td><td style="font-family:var(--font-ui)">Is realised edge near the backtest?</td><td>Needs closed trades</td></tr>',
  ]) + '<div class="d2-edge-foot">' + (ndCopy().strat || 'This strategy') + ' has no partial exits or break-even trigger — a single Supertrend-red exit — so those diagnostics don\'t apply.</div>');
  return metrics + a2Grid('a2-g2', adherence, hold) + a2Grid('a2-g2', closed, '<div></div>');
}

function a2Attribution(d, S) {
  const total = S.mtm;
  const secP = a2Panel('P&L by sector', 'Open-position MTM contribution', a2Table(['Sector', 'Positions', 'MTM', 'Share of P&L', 'Avg P&L %'],
    S.sectors.slice().sort((a, b) => b.mtm - a.mtm).map(s => `<tr><td>${ndEsc(s.k)}</td><td>${s.n}</td><td class="${d2Cls(s.mtm)}">${d2Signed(s.mtm)}</td><td>${total ? a2Share(s.mtm, total).toFixed(0) + '%' : '—'}</td><td class="${d2Cls(a2Avg(s.pls, x => x))}">${a2Pct(a2Avg(s.pls, x => x))}</td></tr>`)));
  const wk = {};
  S.P.forEach(p => { if (!p.entryDate) return; const dt = new Date(p.entryDate + 'T00:00:00'); dt.setDate(dt.getDate() - ((dt.getDay() + 6) % 7)); const k = dt.toISOString().slice(0, 10); (wk[k] = wk[k] || []).push(p); });
  const cohorts = a2Panel('P&L by entry week', 'Cohorts of positions by when they were opened', a2Table(['Week of', 'Positions', 'Invested', 'MTM', 'Avg P&L %'],
    Object.keys(wk).sort().map(k => { const g = wk[k]; return `<tr><td>${ndFmtDate(k)}</td><td>${g.length}</td><td>${ndFmtRs(g.reduce((s, p) => s + a2Cost(p), 0))}</td><td class="${d2Cls(g.reduce((s, p) => s + p.plRs, 0))}">${d2Signed(g.reduce((s, p) => s + p.plRs, 0))}</td><td class="${d2Cls(a2Avg(g, p => p.plPct))}">${a2Pct(a2Avg(g, p => p.plPct))}</td></tr>`; })));
  const age = a2Panel('P&L by holding period', 'MTM by age bucket', a2Table(['Age', 'Positions', 'MTM', 'Avg P&L'], S.buckets.map(b => `<tr><td>${b.label}</td><td>${b.n}</td><td class="${d2Cls(b.mtm)}">${b.n ? d2Signed(b.mtm) : '—'}</td><td class="${d2Cls(b.avg)}">${a2Pct(b.avg)}</td></tr>`)));
  const pend = a2Panel('Realised attribution', 'Closed trades by stock', (d.closed || []).length ? a2ClosedTable(d) : a2Pending('Builds as exits are recorded.', 'Realised attribution needs closed trades. Everything above is open-position (unrealised) P&L.'));
  return a2Grid('a2-g2', secP, cohorts) + a2Grid('a2-g2', age, pend);
}

function a2Opportunities(d, S) {
  const hotNames = d.hotSectors ? [...new Set([...(d.hotSectors.by_52wh_entries || []), ...(d.hotSectors.by_supertrend_turns || [])])] : [];
  const freshHot = S.ent.filter(e => (e.hot52wh || e.hotTurn) && /Flipped/.test(e.flip || ''));
  const top = S.sectors[0], topShare = top ? a2Share(top.cost, S.cost) : 0;
  const q = a2Panel('Improvement queue', 'Hypotheses to validate — not automated trade instructions', a2Items([
    [S.addons.length ? 'bad' : 'good', 'Act on add-on candidates', S.addons.length ? `${S.addons.map(p => ndEsc(p.symbol) + ' (' + a2Pct(p.plPct) + ')').join(', ')} meet the rule. Confirm Supertrend is still green before adding.` : 'No add-on candidates today.'],
    [S.hotEnt.length ? '' : 'good', 'Prefer entries in hot sectors', S.hotEnt.length ? `${S.hotEnt.length} of ${S.ent.length} entry candidates sit in hot sectors (${hotNames.map(ndEsc).join(', ')}) — several stocks breaking out together is a stronger signal than one alone.` : 'No entry candidate is in a hot sector.'],
    [freshHot.length ? 'good' : '', 'Fresh flips in hot sectors', freshHot.length ? `${freshHot.length} candidates flipped Supertrend green recently AND sit in a hot sector: ${freshHot.slice(0, 6).map(e => ndEsc(e.symbol)).join(', ')}${freshHot.length > 6 ? '…' : ''}.` : 'No candidate combines a fresh flip with a hot sector today.'],
    [topShare > 35 ? 'bad' : '', 'Watch sector concentration', top ? `${ndEsc(top.k)} is ${topShare.toFixed(0)}% of deployed capital. Compare with how the backtest spreads across sectors before adding more there.` : 'No sector data.'],
    ['good', 'Unlock realised analytics', 'Recording exits (rather than only today\'s trades) unlocks win rate vs the 42% reference, loss/hold analysis and attribution.'],
  ]));
  return q;
}

function a2Render(d) {
  const ws = WORKSPACES[WS.id], S = a2Stats(d);
  const set = (id, v) => { const el = document.getElementById(id); if (el) el.innerHTML = v; };
  set('a2-fy', d2FyBounds(new Date()).label); set('a2-strat', ndEsc(ws.strategy || '') + ' strategy');
  wsPaintFresh();
  set('a2-v-overview', a2Overview(d, S)); set('a2-v-risk', a2Risk(d, S)); set('a2-v-loss', a2Loss(d, S));
  set('a2-v-trend', a2Trend(d, S)); set('a2-v-behaviour', a2Behaviour(d, S)); set('a2-v-attribution', a2Attribution(d, S));
  set('a2-v-opportunities', a2Opportunities(d, S));
  set('a2-foot', `${ndEsc(ws.label)} workspace · ${ndEsc(ws.strategy)} · analytics use open positions and today's signals; closed-trade sections use ${ndEsc(ndCopy().closedSrc || 'the recorded fills')}. Hot sectors follow the backtester's top-3 rule.`);
  let saved = 'overview'; try { saved = localStorage.getItem(A2_TAB_KEY) || 'overview'; } catch (e) {}
  a2Tab(saved);
}

function a2Ensure() {
  const id = WS.id;
  if (WS.data[id]) { a2Render(WS.data[id]); return; }
  if (!WS_ADAPTERS[id]) return;
  wsLoad(id).then(a2Render).catch(e => console.error('Analysis load error:', e));
}

