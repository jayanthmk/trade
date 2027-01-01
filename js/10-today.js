// ── TODAY (Phase 4d, user 2026-12-28): one decision queue per workspace ──
// Each workspace's Dashboard opens with a 'Today' panel built ONLY from that workspace's own loaded data (no cross-broker view, per the separation rule):
//   ND / AZ: swing exits, entries, add-ons (existing d2RenderActions rows, now first on the page) + the Options tabs' own counts (Exit, Fix, Hedge, Entry); ND also shares sell / buy.
//   IC: new 52-week-low entries + the Options counts.   MC: the weekly ROC sells and buys.
// Counts come from the same functions the tabs use (window._ccSegs, mcHoldBlock's rules), so the queue and the tabs cannot disagree. Information only: nothing is placed.
const TODAY_OPT = [['exit', 'Exit'], ['fix', 'Fix'], ['hedge', 'Hedge'], ['entry', 'Entry']];
const TODAY_OPT_ND = [['exit', 'Exit'], ['fix', 'Fix']];   // ND (user 2026-12-31): the open v3 book still needs Exit and Fix; Hedge and Entry (v3 signals) are retired for the wheel
const todayAsked = {};
const todayChip = (cls, label, tip, go) => `<button class="d2-ch ${cls}" onclick="${go}" title="${ndEsc(tip || '')}">${ndEsc(label)}</button>`;
// Strategy codes (user 2026-12-31): workspace + SW swing, MI momentum, WH wheel, OP options, IS investment shares, ET ETFs, so every row names its strategy (AZSW, AZMI, NDWH ...)
const todayCode = k => `<span class="d2-code">${WS.id.toUpperCase()}${k}</span>`;
const todayNone = t => `<span class="d2-none-chip">${t}</span>`;
function todayGoAzWheel() { try { document.querySelector('.app-header .nav-tab[data-page=wheel]').click(); } catch (e) {} }
// AZ (user 2026-12-31): a Wheel row above the Options row; the Options counts stay as they were (AZ keeps the v3 signals)
function todayAzWheel() {
  const opt = document.getElementById('d2-r-opt'); if (!opt || typeof azwToday !== 'function') return;
  const row = opt.parentNode; let w = document.getElementById('d2-r-whl');
  if (!w) { const el = document.createElement('div'); el.className = 'd2-act-row'; el.innerHTML = '<div class="d2-act-lab"><b>' + todayCode('WH') + 'Wheel</b><span>Buys, calls to sell, breached calls</span></div><div class="d2-act-chips" id="d2-r-whl"></div><div class="d2-act-st" id="d2-r-whl-s"></div>'; row.parentNode.insertBefore(el, row); w = document.getElementById('d2-r-whl'); }
  const T = azwToday(), go = 'todayGoAzWheel()';
  if (!T) { w.innerHTML = todayNone('Loading the wheel…'); if (!todayAsked.azw) { todayAsked.azw = 1; azwLoad().then(() => todayRefresh()).catch(() => { w.innerHTML = todayNone('Wheel data not available'); }); } return; }
  const n = T.breach.length + T.sell.length + T.buys.length + T.exit.length;
  w.innerHTML = n ? T.exit.map(r => todayChip('sell', `${r.symbol} exit ×${r.plan.shares}`, 'Below the 50-day EMA and in profit: sell the shares', go)).join('') + T.breach.map(r => todayChip('sell', `${r.symbol} call breached`, 'Roll out or let it go', go)).join('') + T.sell.map(r => todayChip('', `${r.symbol} sell call`, 'Full lot held: sell a call about 5% out of the money', go)).join('')
    + T.buys.map(r => todayChip('', `${r.symbol} ×${r.plan.shares}`, icxBuyTip(r), go)).join('') : todayNone('Nothing to buy or sell on the wheel');
  document.getElementById('d2-r-whl-s').textContent = n ? `${n} to act on` : '';
  window._azwN = n;
}
function todayGoWheel() { d2Go('covcall', 'options-alerts'); setTimeout(() => { try { ndwView('wheel'); } catch (e) {} }, 160); }
function todayGoOpt(k) { d2Go('covcall', 'options-alerts'); setTimeout(() => { try { ccTop(k); } catch (e) {} }, 160); }
// The Options tabs' own segment counts for the CURRENT workspace; the data is requested once (the view renders hidden until the tab is opened).
function todayOpt() {
  const ws = WS.id;
  if (window._ccSegsWs !== ws && !todayAsked[ws]) { todayAsked[ws] = 1; try { ccEnsure(); } catch (e) {} }   // asked again after every workspace switch (the counts on hand belong to the last one rendered); one request at a time
  if (window._ccSegsWs !== ws) return { loaded: false, n: 0, html: todayNone('Loading options…'), st: '' };
  const N = window._ccSegN || {}, nd = ws === 'nd', hit = (nd ? TODAY_OPT_ND : TODAY_OPT).filter(([k]) => N[k] > 0); let n = hit.reduce((a, [k]) => a + N[k], 0), pre = '';
  if (nd) {   // wheel to-dos first: buys, full lots to sell a call on, breached calls (js/15-nd-wheel.js)
    if (typeof ndw !== 'undefined' && !ndw.j && typeof ndwEnsure === 'function' && !todayAsked.ndw) { todayAsked.ndw = 1; fetch('nd-live/data/nd_wheel.json?t=' + Date.now()).then(r => r.ok ? r.json() : null).then(j => { if (j) { ndw.j = j; todayRefresh(); } }).catch(() => {}); }
    const T = typeof ndwToday === 'function' ? ndwToday(window._cc) : null;
    if (!T) return { loaded: false, n: 0, html: todayNone('Loading the wheel…'), st: '' };
    const go = "todayGoWheel()";
    pre = T.breach.map(r => todayChip('sell', `${r.symbol} call breached`, 'Roll out or let it go', go)).join('') + T.sell.map(r => todayChip('', `${r.symbol} sell call`, 'Full lot held: sell a call about 5% out of the money', go)).join('')
      + T.buys.map(r => todayChip('', `${r.symbol} ×${r.plan.shares}`, icxBuyTip(r), go)).join('');
    pre += T.exit.map(r => todayChip('sell', `${r.symbol} exit ×${r.plan.shares}`, 'Below the 50-day EMA and in profit: sell the shares', go)).join('');
    n += T.breach.length + T.sell.length + T.buys.length + T.exit.length;
  }
  return { loaded: true, n, html: pre + (hit.length ? hit.map(([k, l]) => todayChip(k === 'exit' ? 'sell' : '', `${l} ${N[k]}`, `Open the ${l} tab on the Options page`, `todayGoOpt('${k}')`)).join('') : (pre ? '' : todayNone(nd ? 'Nothing to do on the wheel or the open option legs' : 'Nothing flagged on the option legs'))), st: hit.length ? `${n} stock${n === 1 ? '' : 's'} flagged` : '' };
}
const todayRow = (lab, sub, chips, st) => `<div class="d2-act-row"><div class="d2-act-lab"><b>${lab}</b><span>${sub}</span></div><div class="d2-act-chips">${chips}</div><div class="d2-act-st">${st || ''}</div></div>`;
function todayPanel(id, rows, total, extra) {
  const el = document.getElementById(id); if (!el) return;
  el.style.display = '';
  const U = window._todayUser = window._todayUser || {}, open = id in U ? U[id] : total > 0;   // closed when nothing is due, open when any row has an action (user 2026-12-31); a manual toggle wins until reload
  el.innerHTML = `<div class="d2-panel-head" style="cursor:pointer" onclick="todayToggle('${id}')" role="button" tabindex="0" aria-expanded="${open}" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();todayToggle('${id}')}"><div><div class="d2-title"><span class="today-chev" style="display:inline-block;width:14px;color:var(--text-muted)">${open ? '▾' : '▸'}</span>Today</div><div class="d2-hint">${total ? total + ' to act on' : 'Nothing to act on'}${extra ? ' · ' + extra : ''}</div></div><span class="d2-pill">${total ? total + ' open' : 'clear'}</span></div><div class="today-body"${open ? '' : ' style="display:none"'}>` + rows.join('') + '</div>';
}
function todayToggle(id) {
  const el = document.getElementById(id), b = el && el.querySelector('.today-body'), h = el && el.querySelector('.d2-panel-head'); if (!b) return;
  const open = b.style.display === 'none'; b.style.display = open ? '' : 'none';
  const ch = el.querySelector('.today-chev'); if (ch) ch.textContent = open ? '▾' : '▸'; if (h) h.setAttribute('aria-expanded', open);
  (window._todayUser = window._todayUser || {})[id] = open;
}
// ND / AZ momentum row (user 2026-12-31): the monthly rank rule's sells (rank below 40) and buys from <ws>-live/data/mom_rank.json, shown inside the last 6 days before the month's last trading day
async function todayMom() {
  const ws = WS.id; if ((ws !== 'nd' && ws !== 'az') || typeof momJson !== 'function') return;
  const anchor = document.getElementById('d2-r-whl') || document.getElementById('d2-r-opt'); if (!anchor) return;
  let m = document.getElementById('d2-r-mom');
  if (!m) { const el = document.createElement('div'); el.className = 'd2-act-row'; el.innerHTML = '<div class="d2-act-lab"><b>' + todayCode('MI') + 'Momentum</b><span>Monthly rank: sell below 40, refill the top 20</span></div><div class="d2-act-chips" id="d2-r-mom"></div><div class="d2-act-st" id="d2-r-mom-s"></div>'; anchor.parentNode.parentNode.insertBefore(el, anchor.parentNode); m = document.getElementById('d2-r-mom'); }
  try { m.parentNode.querySelector('.d2-act-lab b').innerHTML = todayCode('MI') + 'Momentum'; } catch (e) {}   // the row outlives a workspace switch: relabel it for this workspace
  const now = Date.now(); if (!window._todayMom || window._todayMom.ws !== ws || now - window._todayMom.t > 60000) { const [j, hol] = await Promise.all([momJson(momUrl(ws, 'mom_rank.json')), momJson('market-data/nse_holidays.json')]); window._todayMom = { ws, t: now, j, hol: new Set((hol || {}).holidays || []) }; }
  if (WS.id !== ws) return;
  const { j, hol } = window._todayMom, st = document.getElementById('d2-r-mom-s'); let n = 0;
  if (!j) { m.innerHTML = todayNone('No ranking yet: run /mom-rank'); if (st) st.textContent = ''; return; }
  const rb = momRebal(hol), go = "document.querySelector('.app-header .nav-tab[data-page=momentum]').click()", SP = j.sleeve_positions || {}, cap = 8;
  const sells = j.sell || [], buys = j.buy || [];
  if (rb.days > 6) m.innerHTML = todayNone(`Next rebalance ${momDay(rb.last)} (${rb.days} days)`);
  else {
    n = sells.length + buys.length;
    m.innerHTML = (sells.map(x => todayChip('sell', `${x.symbol}${(SP[x.symbol] || {}).qty ? ' ×' + SP[x.symbol].qty : ''}`, x.reason || 'Ranked below the sell line', go)).join('')
      + buys.slice(0, cap).map(b => todayChip('', `${b.symbol}${b.qty ? ' ×' + b.qty : ''} #${b.rank}`, `Rank ${b.rank}, score ${b.score}, close ${b.close}`, go)).join('') + (buys.length > cap ? `<span class="d2-none-chip">+${buys.length - cap} more buys</span>` : '')) || todayNone('No sells or buys: the MOM portfolio matches the ranking');
  }
  if (st) st.textContent = n ? `${sells.length} to sell · ${buys.length} to buy · ranked ${ndFmtDate(j.as_of)}` : '';
  if (window._d2Sum) { window._d2Sum.mom = n; try { d2ActSummary(); } catch (e) {} }
}
// ND and AZ: the Options row of the existing panel (its other rows are drawn by d2RenderActions)
function todayRefresh() {
  try { n500Alert(); } catch (e) {}
  if (WS.id === 'nd' || WS.id === 'az') {
    const o = todayOpt(), set = (id, v) => { const e = document.getElementById(id); if (e) e.innerHTML = v; };
    set('d2-r-opt', o.html); set('d2-r-opt-s', o.st);
    try { const lab = document.getElementById('d2-r-opt').parentNode.querySelector('.d2-act-lab'); if (lab) lab.innerHTML = WS.id === 'nd' ? '<b>' + todayCode('WH') + 'Wheel</b><span>Buys, calls to sell, open spreads to fix</span>' : '<b>' + todayCode('OP') + 'Options</b><span>Open the tab, work top to bottom</span>'; } catch (e) {}
    try { [['d2-r-exit', 'SW', 'Sell'], ['d2-r-shx', 'IS', 'Shares: sell'], ['d2-r-shr', 'IS', 'Shares: buy']].forEach(([id, k, t]) => { const b = document.getElementById(id) && document.getElementById(id).parentNode.querySelector('.d2-act-lab b'); if (b) b.innerHTML = todayCode(k) + t; }); } catch (e) {}
    todayMom();
    if (WS.id === 'az') todayAzWheel(); else { const e = document.getElementById('d2-r-whl'); if (e) e.parentNode.remove(); }   // the AZ-only row must not linger after a workspace switch
    if (window._d2Sum) { window._d2Sum.opt = o.loaded ? o.n + (WS.id === 'az' ? (window._azwN || 0) : 0) : null; window._d2Sum.optNote = ''; try { d2ActSummary(); } catch (e) {} }
  } else if (WS.id === 'ic') icToday();
  else if (WS.id === 'mc') mcToday();
}
function todayAfterCc() {
  window._ccSegsWs = WS.id; delete todayAsked[WS.id];
  // a render done only for these counts (Options tab not showing) must not pin the tab choice: the first real open picks the first tab with rows, as before
  const pg = document.getElementById('page-covcall'); if (!(pg && pg.offsetParent)) window._ccSeg = null;
  todayRefresh();
}
function icToday() {
  try { n500Alert(); } catch (e) {}
  const o = todayOpt(), J = (typeof icx !== 'undefined') && icx.j, go = "document.getElementById('ic-root').scrollIntoView({behavior:'smooth'})";
  const goW = "icxTab('wheel');document.getElementById('ic-root').scrollIntoView({behavior:'smooth'})";
  const E = J ? (J.etfs || []).filter(r => r.below) : [];
  // Wheel row (user 2026-12-31, same as ND and AZ): buys, full lots to sell a call on, breached calls; the same stage logic as the Wheel tab (icxInfo)
  const call = J ? icxCalls(J.as_of) : null, rows = J ? (J.wheel || []).map(r => Object.assign({ r }, icxInfo(r, call, J))) : [];
  const WB = rows.filter(x => icxBuyish(x.r)).map(x => x.r), WS_ = rows.filter(x => x.st === 'sell').map(x => x.r), WR = rows.filter(x => x.st === 'breach').map(x => x.r), WX = rows.filter(x => x.st === 'exit').map(x => x.r), wn = WB.length + WS_.length + WR.length + WX.length;
  const hv = (sym, html) => html.replace('<button ', '<button data-s="' + ndEsc(sym) + '" ');   // hover chart on the chip (icxPopInit, js/14-ic-dash.js); its header carries the close, EMA and depth, so no native tooltip
  const hc = (cls, sym, label, go) => hv(sym, todayChip(cls + ' icx-hv', label, '', go));
  const etfChips = !J ? todayNone('Loading the 50-day EMA data') : E.length ? E.map(r => hc('', r.symbol, `${r.symbol} ₹${Math.round(r.buy_rs).toLocaleString('en-IN')}`, go)).join('') : todayNone('No ETF is below its 50-day EMA');
  const wChips = !J ? todayNone('Loading the wheel…') : wn ? WX.map(r => hc('sell', r.symbol, `${r.symbol} exit ×${r.plan.shares}`, goW)).join('') + WR.map(r => hc('sell', r.symbol, `${r.symbol} call breached`, goW)).join('') + WS_.map(r => hc('', r.symbol, `${r.symbol} sell call`, goW)).join('')
    + WB.map(r => hc('', r.symbol, `${r.symbol} ×${r.plan.shares}`, goW)).join('') : todayNone('Nothing to buy or sell on the wheel');
  todayPanel('ic-today', [
    todayRow(todayCode('ET') + 'Buy: ETFs', 'Weekend, below the 50-day EMA', etfChips, J ? `${E.length} ETF${E.length === 1 ? '' : 's'}` : ''),
    todayRow(todayCode('WH') + 'Wheel', 'Buys, calls to sell, breached calls', wChips, J && wn ? `${wn} to act on` : ''),
    todayRow(todayCode('OP') + 'Options', 'Open the tab, work top to bottom', o.html, o.st)], E.length + wn + o.n, o.loaded ? '' : 'options loading');
}
// MC (user 2026-12-29): the Today panel follows the weekly 12-month ROC rule (mc-live/data/mom_rank_roc.json, scripts/mom_rank.py --broker mc --rule roc); the old score-80 rows are retired.
// Sells = holdings ranked below 40 (or illiquid), buys = the top-ranked stocks not held, quantities at the 5% slot. Orders are due only after a Thursday (rebalance-day) ranking, for the next open.
async function mcToday() {
  try { n500Alert(); } catch (e) {}
  if (typeof momJson !== 'function') return;
  const now = Date.now(), ok = window._mcRoc && now - window._mcRoc.t < 60000;
  if (!ok) { const [j, hol] = await Promise.all([momJson(momUrl('mc', 'mom_rank_roc.json')), momJson('market-data/nse_holidays.json')]); window._mcRoc = { t: now, j, hol: new Set((hol || {}).holidays || []) }; }
  if (WS.id !== 'mc') return;
  const { j, hol } = window._mcRoc;
  const goMom = "document.querySelector('.app-header .nav-tab[data-page=momentum]').click()";
  if (!j) { todayPanel('mc-today', [todayRow(todayCode('MI') + 'Weekly ROC', 'Rank Thursday close, orders for Friday\'s open', todayNone('No ranking yet: run /mc-refresh (or python scripts/mom_rank.py --broker mc --rule roc)'), '')], 0, ''); return; }
  const rb = momRebalWeek(hol), sl = j.sleeve || {}, SP = j.sleeve_positions || {}, px = {}; (j.table || []).forEach(r => px[r.symbol] = r.close);
  const fresh = j.as_of >= momIso(rb.last) || (rb.placing ? false : j.as_of >= momIso(momAdd(rb.last, -7)));
  const sells = (j.sell || []).map(s => ({ symbol: s.symbol, qty: (SP[s.symbol] || {}).qty, reason: s.reason })), buys = j.buy || [], cap = 12;
  const when = rb.placing ? `Weekend: place the orders for ${momDay(rb.order)} open` : rb.days === 0 ? 'Rebalance day: rank after the close' : `Next weekly rebalance ${momDay(rb.last)} (${rb.days} day${rb.days === 1 ? '' : 's'})`;
  const stale = rb.placing && j.as_of < momIso(rb.last) ? ' · ranking is from ' + ndFmtDate(j.as_of) + ', re-run it first' : ' · ranked ' + ndFmtDate(j.as_of) + (j.week_end ? ' (week-end)' : ' (interim look)');
  const sellChips = sells.length ? sells.map(s => todayChip('sell', `${s.symbol}${s.qty ? ' ×' + s.qty : ''}`, s.reason, goMom)).join('') : todayNone(Object.keys(SP).length ? 'No sells: every holding is inside the top ' + (j.rule || {}).sell_below_rank : 'No MOM holdings yet');
  const buyChips = buys.length ? buys.slice(0, cap).map(b => { const q = b.qty != null ? b.qty : (sl.slot_rs ? Math.floor(sl.slot_rs / b.close) : 0); return todayChip('', `${b.symbol}${q ? ' ×' + q : ''} #${b.rank}`, `Rank ${b.rank}, ROC ${b.roc12_pct}%, close ${b.close}`, goMom); }).join('') + (buys.length > cap ? `<span class="d2-none-chip">+${buys.length - cap} more</span>` : '') : todayNone('MOM is full');
  const due = rb.placing && j.week_end ? sells.length + buys.length : 0;
  todayPanel('mc-today', [
    todayRow(todayCode('MI') + 'Weekly ROC rebalance', 'Rank Thursday close, orders for Friday\'s open', todayNone(when), stale.replace(/^ · /, '')),
    todayRow(todayCode('MI') + 'Sell', 'Ranked below ' + ((j.rule || {}).sell_below_rank || 40) + ' or under ₹' + ((j.rule || {}).min_traded_cr || 1) + ' Cr a day', sellChips, sells.length ? `${sells.length} to sell` : ''),
    todayRow(todayCode('MI') + 'Buy', 'Top ranked, not held, ' + (sl.buy_basis === 'sale proceeds' ? momInr(sl.buy_each_rs || 0) + ' each from the sale proceeds' : momInr(sl.slot_rs || 0) + ' a slot (5%), no sale'), buyChips, buys.length ? `${buys.length} to buy` : '')], due, rb.placing ? '' : 'nothing due until the week-end');
}

// ── Nifty 500 vs 200 EMA alert (user 2026-12-29: the momentum strategies hold positions only while the Nifty 500 is above its 200 EMA; shown as an alert on every workspace) ──
// market-data/n500_regime.json (scripts/n500_regime.py, run by each refresh). Information only: nothing is sold or blocked by it.
const n500St = { j: null, asked: false };
function n500Ensure() {
  if (n500St.asked) return; n500St.asked = true;
  fetch('market-data/n500_regime.json?t=' + Date.now()).then(r => r.ok ? r.json() : Promise.reject()).then(j => { n500St.j = j; n500Alert(); try { if (typeof momRender === 'function' && document.getElementById('mom-root') && document.getElementById('mom-root').offsetParent) momRender(); } catch (e) {} }).catch(() => { n500St.asked = false; });
}
function n500Html() {
  const j = n500St.j; if (!j) { n500Ensure(); return ''; }
  const below = j.state === 'below', d = x => new Date(x + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  const stale = (Date.now() - new Date(j.as_of + 'T00:00:00').getTime()) / 864e5 > 5;
  const head = below ? 'Nifty 500 is BELOW its 200 EMA: momentum cash signal' : 'Nifty 500 is above its 200 EMA: momentum positions allowed';
  const body = (below ? 'Below since ' : 'Above since ') + d(j.since) + ' (' + j.age_td + ' session' + (j.age_td === 1 ? '' : 's') + ') · close ' + Math.round(j.close).toLocaleString('en-IN') + ' vs EMA ' + Math.round(j.ema200).toLocaleString('en-IN') + ' (' + (j.vs_ema_pct >= 0 ? '+' : '') + j.vs_ema_pct.toFixed(1) + '%) · ' + j.crossings_12m + ' crossings in 12 months'
    + (below ? '. The backtests hold no momentum positions in this state; information only, nothing is sold for you.' : '.') + (stale ? ' Data is from ' + d(j.as_of) + ': run the refresh.' : '');
  return '<div class="mom-alert ' + (below ? 'mom-alert-on' : '') + '" role="status"><b>' + (below ? '● ' : '') + ndEsc(head) + '</b><span>' + ndEsc(body) + '</span></div>';
}
// Dashboard: one banner just above this workspace's Today panel (ND / AZ: d2-actions, IC: ic-today, MC: mc-today)
function n500Alert() {
  if (WS.id === 'mf' || WS.id === 'nf') { const a = document.getElementById('n500-alert'); if (a) a.innerHTML = ''; return; }   // MF is a mutual-fund workspace: no Nifty 500 regime banner
  const target = document.getElementById(WS.id === 'ic' ? 'ic-today' : WS.id === 'mc' ? 'mc-today' : 'd2-actions'); if (!target) return;
  let el = document.getElementById('n500-alert');
  if (!el) { el = document.createElement('div'); el.id = 'n500-alert'; }
  if (el.nextElementSibling !== target) target.parentNode.insertBefore(el, target);
  el.innerHTML = n500Html();
}

// ── Phone: one line per Today row (user 2026-12-31 UI review) ──
// On a phone each strategy row shows its code, name and a short summary on one line; a tap opens the chips and the status text (CSS under 721px; on wider screens the rows are unchanged).
// The summary comes from the row's own chips (a few short chips joined, else the count, red when any chip is a sell, amber when blocked) or its status text.
function todayFoldRow(row) {
  let s = row.querySelector(':scope > .d2-act-sum');
  if (!s) { s = document.createElement('span'); s.className = 'd2-act-sum'; const lab = row.querySelector(':scope > .d2-act-lab'); if (lab) lab.after(s); else row.prepend(s); }
  const chips = row.querySelector(':scope > .d2-act-chips'), st = row.querySelector(':scope > .d2-act-st');
  const cs = chips ? [...chips.querySelectorAll('.d2-ch')] : [], joined = cs.map(c => c.textContent.trim().replace(/\s+/g, ' ')).join(' · ');
  const stT = st ? st.textContent.trim().replace(/\s+/g, ' ') : '', plain = chips ? chips.textContent.trim().replace(/\s+/g, ' ') : '';
  let txt = cs.length ? (cs.length <= 4 && joined.length <= 34 ? joined : cs.length + (cs.length === 1 ? ' item' : ' items')) : (plain && plain.length <= 28 ? plain : stT.split(' · ')[0] || plain.slice(0, 28));
  if (/\+\d+ more/.test(plain) && stT) txt = stT.split(' · ').slice(0, 2).join(' · ');   // a capped chip list ('+12 more buys') is summarised by its own status line, not the chip count
  if (!txt) txt = '—';
  const cls = 'd2-act-sum' + (cs.some(c => c.classList.contains('sell')) ? ' sell' : cs.some(c => c.classList.contains('blk')) ? ' blk' : '');
  if (s.textContent !== txt) s.textContent = txt;
  if (s.className !== cls) s.className = cls;
}
const TODAY_FOLD_IN = ['d2-act-body', 'ic-today', 'mc-today'];
function todayFold() { document.querySelectorAll('#d2-act-body .d2-act-row, #ic-today .d2-act-row, #mc-today .d2-act-row').forEach(todayFoldRow); }
(function () {
  TODAY_FOLD_IN.map(id => document.getElementById(id)).filter(Boolean).forEach(body => {
    if (window.MutationObserver) new MutationObserver(() => todayFold()).observe(body, { childList: true, subtree: true, characterData: true });
    body.addEventListener('click', e => {
      if (window.innerWidth > 720) return;
      const row = e.target.closest('.d2-act-row'); if (!row || e.target.closest('.d2-ch, a, button')) return;
      row.classList.toggle('open');
    });
  });
  todayFold();
})();
