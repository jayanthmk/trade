// ── COVERED CALL HEDGING (ND) — renders nd-live/covered_call_signals.json (compute_covered_call.py) ────────
const CC_URL = 'nd-live/covered_call_signals.json';
const ccP = v => v == null ? '—' : '₹' + Number(v).toFixed(2);
const ccStrike = v => Number(v).toString();
function ccPill(st) {
  const m = { ENTER: ['rgba(76,134,255,.16)', 'var(--accent)'], HOLD: ['var(--surface2)', 'var(--text-muted)'], WAIT: ['var(--amber-soft, var(--surface2))', 'var(--amber)'],
              FLIP: ['var(--red-soft)', 'var(--red)'], BREACH: ['var(--red-solid)', '#fff'], EXIT: ['var(--red-soft)', 'var(--red)'], ADD: ['var(--green-soft)', 'var(--green)'], NO: ['var(--surface2)', 'var(--text-muted)'], WARN: ['var(--amber-soft, var(--surface2))', 'var(--amber)'],
              OK: ['var(--green-soft)', 'var(--green)'], NEAR: ['var(--amber-soft, var(--surface2))', 'var(--amber)'], HEDGE: ['var(--surface2)', 'var(--text-muted)'], NO_DATA: ['var(--surface2)', 'var(--text-muted)'] };
  const [bg, fg] = m[st] || m.HOLD;
  return `<span class="trend-pill" style="background:${bg};color:${fg}">${st}</span>`;
}
const ccUrlFor = id => (WORKSPACES[id] || {}).ccUrl || CC_URL;
const ccUrl = () => ccUrlFor(WS.id);
// Covered-call data is cached PER WORKSPACE (WS.cc[id]); window._cc / _ccWs are only an alias of the active workspace's entry, kept in step on every switch.
WS.cc = WS.cc || {};
// NSE F&O ban list (user, 2026-11-23): each workspace reads only its own data/fno_ban.json; a stock in ban takes no NEW positions (reducing trades are allowed)
WS.ban = WS.ban || {};
async function ccBanLoad(ws) {
  const u = (WORKSPACES[ws] || {}).banUrl; if (!u) return;
  try { const r = await fetch(u + '?t=' + Date.now()); if (!r.ok) return; const j = await r.json(); WS.ban[ws] = { ok: j.ok !== false, date: j.trade_date, symbols: new Set((j.symbols || []).map(String)) }; } catch (e) {}
}
const ccInBan = sym => { const b = (WS.ban || {})[WS.id]; return !!(b && b.symbols && b.symbols.has(sym)); };
const ccBanChip = (closing) => `<b class="cc-ban" style="color:var(--red);font-weight:800;white-space:nowrap" title="NSE F&O ban period: no new positions in this stock, only reducing trades">⛔ F&amp;O BAN · ${closing ? 'closing only' : 'do not open'}</b>`;
function ccAlias() { const c = WS.cc[WS.id] || null; window._cc = c; window._ccWs = c ? WS.id : null; return c; }
function ccPut(ws, j) { WS.cc[ws] = j; if (ws === WS.id) ccAlias(); ccPullStamp(ws, j); }
// When the last broker price pull was (user 2027-01-02): the engine writes live_prices_at only for a same-day pull, so the job's weekend rebuild blanked it and the header went red on a holiday. The pull's own stamp is read here and kept as live_pull_at.
async function ccPullStamp(ws, j) { if (ws !== 'az' && ws !== 'nd') return; try { const r = await fetch(ws + '-live/data/cc_live_prices.json?t=' + Date.now()); if (!r.ok) return; const p = await r.json(); if (p && p.fetched_at) { j.live_pull_at = p.fetched_at; if (ws === WS.id) { try { wsPaintFresh(); } catch (e) {} } } } catch (e) { /* the stamp is optional */ } }
async function ccPrefetch(ws) {   // load a workspace's covered-call file in the background so the freshness chip (live-price time) never depends on having opened Covered Call
  if (WS.cc[ws]) return WS.cc[ws];
  if (ws === 'mc' || ws === 'mf' || ws === 'nf') return null;   // MC, MF and NF have no options engine
  try {
    const res = await fetch(ccUrlFor(ws) + '?t=' + Date.now()); if (!res.ok) return null;
    await ccBanLoad(ws);
    ccPut(ws, await res.json());
    if (ws === WS.id) { try { wsPaintFresh(); } catch (e) {} try { if (ndCopy().optCol && ndLiveData()) ndLiveApply('pos'); } catch (e) {} }   // the Open positions table shows each stock's option trade
    return WS.cc[ws];
  } catch (e) { return null; }
}
async function ccRefresh(spin) {
  const root = document.getElementById('cc-root'), asof = document.getElementById('cc-asof');
  if (spin && asof) asof.textContent = 'Loading…';
  try {
    const ws = WS.id, res = await fetch(ccUrl() + '?t=' + Date.now());
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const j = await res.json();
    await ccBanLoad(ws);
    ccPut(ws, j);                       // always cache it under the workspace it was fetched for
    if (ws !== WS.id) return;           // workspace switched while loading: never paint another broker's data
    ccRender(window._cc);
  } catch (e) {
    if (asof) asof.textContent = 'Could not load';
    if (root) root.innerHTML = `<div class="a2-pending"><b>Could not load options data.</b><br>${ndEsc(e.message)} — run ${ndEsc(ndCopy().refreshCmd || '/nd-refresh')} to generate ${ccUrl()}.</div>`;
    console.error('Covered call load error:', e);
  }
}
function ccEnsure() { const c = ccAlias(); if (c) { ccBanLoad(WS.id).then(() => ccRender(c)); } else ccRefresh(false); }

function ccSuggest(g, lot) {
  const x = ndFmtDate(g.expiry), tag = `<b>${x}</b>${g.expiry_week ? ' <span class="neg">expiry week</span>' : ''} · `;
  if (g.missing_chain) return `${tag}<span style="color:var(--text-muted)">no option chain loaded — run /nd-refresh</span>`;
  if (g.no_strike) return `${tag}<span style="color:var(--text-muted)">no strike with usable IV near the target delta</span>`;
  const sh = g.short;
  let t = `${tag}Sell ${ccStrike(sh.strike)}${sh.type} @ ${ccP(sh.ltp)} <span style="color:var(--text-muted)">(Δ ${Math.abs(sh.delta).toFixed(2)}, ${g.strike_distance_pct > 0 ? '+' : ''}${g.strike_distance_pct}%)</span>`;
  if (g.structure === 'PUT_SPREAD') {
    if (g.no_hedge) t += ' · <span class="neg">no strike 2 below to hedge</span>';
    else t += ` · Buy ${ccStrike(g.hedge.strike)}PE @ ${ccP(g.hedge.ltp)}`;
  }
  const bits = [`credit ${ccP(g.credit)}/sh`];
  if (g.credit_rs != null) bits.push(`${ndFmtRs(g.credit_rs)}/lot`);
  if (g.max_loss_rs != null) bits.push(`max loss ${ndFmtRs(g.max_loss_rs)}`);
  bits.push(`exit at ${ccP(g.stop_premium)}`);
  return t + `<br><span style="color:var(--text-muted)">${bits.join(' · ')}</span>`;
}

const CC_TABS = ['options', 'shares'], CC_TAB_KEY = 'tj_cc_tab';
const CC_OTABS = ['alerts', 'signals', 'legs', 'rules'], CC_OTAB_KEY = 'tj_cc_otab';
const CC_STABS = ['exit', 'entry', 'addon', 'pos', 'rules'], CC_STAB_KEY = 'tj_cc_stab';
function ccPick(bar, prefix, keys, name, store) {
  keys.forEach(t => {
    const v = document.getElementById(prefix + t); if (v) v.classList.toggle('active', t === name);
    const b = document.querySelector('#' + bar + ' .ndm-tab[data-tab="' + t + '"]'); if (b) b.classList.toggle('active', t === name);
  });
  try { localStorage.setItem(store, name); } catch (e) {}
}
function ccTab(name) { ccPick('cc-tabs', 'cc-v-', CC_TABS, CC_TABS.includes(name) ? name : 'options', CC_TAB_KEY); }
function ccOTab(name) { ccTop(['legs', 'rules', 'cover'].includes(name) && document.getElementById('cc-ov-' + name) ? name : 'alerts'); }
function ccSTab(name) { ccPick('cc-stabs', 'cc-sv-', CC_STABS, CC_STABS.includes(name) ? name : 'entry', CC_STAB_KEY); }

const ccSD = iso => { const m = /^\d{4}-(\d{2})-(\d{2})/.exec(iso || ''); return m ? m[2] + '-' + P2_MONTHS[+m[1] - 1] : '—'; };
const ccSigned = v => v == null ? '—' : (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(2) + '%';
const ccFlip = (date, days) => date ? (days === 0 ? `<span class="nd-flip-today-inline">${ndFmtDate(date)} (0)</span>` : `${ndFmtDate(date)}${days != null ? ' (' + days + ')' : ''}`) : '—';
const ccRsi = v => v == null ? '—' : `<span style="color:${v > 70 ? 'var(--amber)' : v < 30 ? 'var(--green)' : 'inherit'}">${v.toFixed(1)}</span>`;

// ── generic covered-call table: search + filter + click-to-sort + CSV export + row count (same controls as Swing Trading) ──
const CC_T = {};
const ccTblEsc = s => ndEsc(s).replace(/'/g, '&#39;');
function ccTbl(id, def) {
  const prev = CC_T[id];
  const st = prev ? prev.st : { q: '', f: def.defFilter || 'all', sort: def.sort ? def.sort[0] : null, dir: def.sort ? def.sort[1] : 1 };
  if (!st.col) { st.col = {}; (def.groups || []).forEach(g => { st.col[g.key] = !!g.collapsed; }); }   // collapsed groups
  if (!st.open) st.open = {};                                                                         // expanded detail rows
  CC_T[id] = { def, st };
  if (st.f2 == null) st.f2 = 'all';
  const filt = (def.filters ? `<select aria-label="Filter rows" onchange="ccTblSet('${id}','f',this.value)">${def.filters.map(([v, l]) => `<option value="${v}"${v === st.f ? ' selected' : ''}>${l}</option>`).join('')}</select>` : '')
    + (def.filters2 ? `<select aria-label="Second filter" onchange="ccTblSet('${id}','f2',this.value)" title="Filter on the Supertrend / candle colour and flips, open BPS / CS">${def.filters2.map(([v, l]) => `<option value="${v}"${v === st.f2 ? ' selected' : ''}>${l}</option>`).join('')}</select>` : '');
  // small tables without filters (10 rows or fewer) need no search / export / row-count line; header click still sorts
  const small = def.rows.length <= 10 && !def.filters && !def.filters2;
  return `<div class="d2-panel"><div class="d2-panel-head"><div><div class="d2-title">${def.title}</div></div>`
    + (small ? '' : `<div class="ndm-controls"><input type="search" placeholder="Search stock…" value="${ccTblEsc(st.q)}" oninput="ccTblSet('${id}','q',this.value)">${filt}`
    + `</div>`) + `</div>`
    + `<div class="p2-scroll" tabindex="0"><table class="p2-table a2-t${def.fixed ? ' cc-fixed' : ''}"><thead id="cc-th-${id}"></thead><tbody id="cc-tb-${id}"></tbody></table></div>`
    + `<div class="d2-edge-foot" id="cc-ft-${id}"${small ? ' style="display:none"' : ''}></div></div>`;
}
function ccTblRows(id) {
  const { def, st } = CC_T[id];
  const f = def.filters && def.filters.find(x => x[0] === st.f), q = st.q.trim().toLowerCase();
  const f2 = def.filters2 && def.filters2.find(x => x[0] === st.f2);
  let rows = def.rows.filter(r => (!f || f[2](r)) && (!f2 || f2[2](r)) && (!q || def.search(r).toLowerCase().includes(q)));
  if (st.sort != null) {
    const c = st.sort === -1 ? { v: def.defKey } : def.cols[st.sort];   // -1 = the default urgency order (the Type column is gone from the decision table)
    rows = rows.slice().sort((a, b) => {
      const x = c.v(a), y = c.v(b);
      if (x == null && y == null) return 0; if (x == null) return 1; if (y == null) return -1;
      const r = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true });
      return r * st.dir;
    });
  }
  return rows;
}
function ccTblApply(id) {
  const t = CC_T[id]; if (!t || !document.getElementById('cc-th-' + id)) return;   // the other broker's table is not on screen
  const { def, st } = t, rows = ccTblRows(id);
  document.getElementById('cc-th-' + id).innerHTML = '<tr>' + def.cols.map((c, i) =>
    `<th class="cc-sort${c.num ? ' num' : ''}${c.txt ? ' txt' : ''}${c.ctr ? ' ctr' : ''}"${c.w ? ` style="width:${c.w}px"` : ''} onclick="ccTblSort('${id}',${i})" title="Click to sort">${c.h}${st.sort === i ? (st.dir > 0 ? ' ▲' : ' ▼') : ''}</th>`).join('') + '</tr>';
  const rowHtml = r => {
    const k = def.rowKey ? def.rowKey(r) : null, det = !!(def.detail && k != null), ek = det ? encodeURIComponent(k) : '';
    return `<tr class="${def.rowCls ? def.rowCls(r) : ''}${det ? ' cc-clk' : ''}"${det ? ` onclick="ccTblDet('${id}','${ek}')" title="Click for details"` : ''}>`
      + def.cols.map(c => `<td${c.ctr ? ' class="ctr"' : c.num ? ' class="num"' : c.txt ? ' class="txt"' : ''}${c.nw ? ' style="white-space:normal;min-width:' + c.nw + 'px"' : c.w ? ' style="width:' + c.w + 'px"' : ''}>${c.c(r)}</td>`).join('') + '</tr>'
      + (det && st.open[k] ? `<tr class="cc-det"><td colspan="${def.cols.length}">${def.detail(r)}</td></tr>` : '');
  };
  const grouped = () => def.groups.map(g => {
    const rs = rows.filter(r => def.group(r) === g.key);
    if (!rs.length) return def.showEmpty && !st.q.trim() ? `<tr class="cc-grp"><td colspan="${def.cols.length}" style="cursor:default;opacity:.75">${g.label} <span class="cc-grp-n">0</span> <span style="font-weight:400;color:var(--text-muted)">· none</span></td></tr>` : '';
    const closed = st.col[g.key] && !st.q.trim();                                                   // a search always shows its matches
    return `<tr class="cc-grp"><td colspan="${def.cols.length}" onclick="ccTblGrp('${id}','${g.key}')">${closed ? '▸' : '▾'} ${g.label} <span class="cc-grp-n">${rs.length}</span></td></tr>` + (closed ? '' : rs.map(rowHtml).join(''));
  }).join('');
  document.getElementById('cc-tb-' + id).innerHTML = rows.length
    ? (def.groups ? grouped() : rows.map(rowHtml).join(''))
    : `<tr><td colspan="${def.cols.length}" style="color:var(--text-muted);white-space:normal;max-width:0;line-height:1.5">${def.rows.length ? 'No rows match the search / filter.' : (def.empty || 'No data.')}</td></tr>`;
  document.getElementById('cc-ft-' + id).textContent = (rows.length === def.rows.length ? `${rows.length} row${rows.length === 1 ? '' : 's'}` : `${rows.length} of ${def.rows.length} rows shown`) + ' · click a column header to sort';
}
function ccTblSet(id, k, v) { CC_T[id].st[k] = v; ccTblApply(id); }
function ccTblGrp(id, key) { const st = CC_T[id].st; st.col[key] = !st.col[key]; ccTblApply(id); }
function ccTblDet(id, ek) { const st = CC_T[id].st, k = decodeURIComponent(ek); st.open[k] = !st.open[k]; ccTblApply(id); }
function ccTblSort(id, i) {
  const st = CC_T[id].st;
  if (st.sort === i) st.dir = -st.dir; else { st.sort = i; st.dir = 1; }
  ccTblApply(id);
}
const ccTabBar = (id, tabs, extra) => `<div class="ndm-tabs" id="${id}" role="tablist" style="margin-top:14px">` + tabs.map(([k, l, n]) =>
  `<button class="ndm-tab" data-tab="${k}" onclick="${extra}('${k}')">${l}${n == null ? '' : `<span class="ndm-count">${n}</span>`}</button>`).join('') + '</div>';

// Alert type pill: the label is the alert's own type (3× premium, Near strike, Beyond strike, No GTT placed ...), the colour follows its severity
const CC_HA_TYPES = ['HA red on put spread', 'HA green on call'];   // Candle prompts for the user's discretion (user, 2026-11-30)
const CC_TYPE_ORDER = ['Exit', 'HA exit', 'F&O ban', 'Near flip', 'HA green on call', 'HA red on put spread', '3× premium', 'Near 3× stop', 'Through hedge', 'Beyond strike', 'Call 2 strikes', 'Expiry risk', 'Event close', 'Gap', 'Near strike', 'Release signal', 'Hedge signal', 'Level break', 'Spread 2x loss', 'Spread profit', 'Profit Exit', 'Invalid GTT', 'Invalid stop order', 'No GTT placed', 'No stop placed', 'No hedge', 'Partly hedged', 'Over-hedged', 'Leftover hedge', 'New trade'];
function ccTypePill(a) {
  const m = { EXIT: ['var(--red-soft)', 'var(--red)'], BREACH: ['var(--red-solid)', '#fff'], WARN: ['var(--amber-soft, var(--surface2))', 'var(--amber)'], ENTER: ['rgba(76,134,255,.16)', 'var(--accent)'], PROFIT: ['var(--green-soft)', 'var(--green)'] };
  const [bg, fg] = m[a.level] || ['var(--surface2)', 'var(--text-muted)'];
  return `<span class="trend-pill" style="background:${bg};color:${fg};white-space:nowrap">${ndEsc(a.type || a.level)}</span>`;
}
const ccAlertDetail = r => (r.text || '').replace(new RegExp('^' + r.symbol.replace(/[-.]/g, '\$&') + '( \d{4}-\d{2}-\d{2})?( [^:]*)?: '), '');
function ccShortAlert(r) { return ccShortAlert0(r).map(t => String(t).replace(/bull put spread/gi, 'BPS')); }
function ccShortAlert0(r) {
  const c = r.concern || ccAlertDetail(r) || '', a = r.action || '', m = re => re.exec(c);
  let x;
  switch (r.type) {
    case '3× premium': x = m(/Premium ([\d.]+) is ([\d.]+)x the ([\d.]+) sold/); return [x ? `${x[2]}× sold price (${x[1]} vs ${x[3]})` : 'Premium 3× sold', 'Close now'];
    case 'Near 3× stop': x = m(/Premium ([\d.]+) is ([\d.]+)x the ([\d.]+) sold/); return [x ? `${x[2]}× sold (${x[1]} vs ${x[3]})` : 'Near 3× stop', 'Watch or close'];
    case 'Profit Exit': x = m(/decayed (\d+)%/); return [x ? `${x[1]}% decayed` : 'Premium decayed', 'Buy back'];
    case 'Spread profit': x = m(/only Rs([\d,]+) of open profit left/); return [x ? `Short has Rs${x[1]} left` : 'Short profit nearly done', 'Close both legs'];
    case 'HA exit': return [r.opt_type === 'PE' ? 'candle red below its 50 EMA' : 'candle green above its 50 EMA', r.opt_type === 'PE' ? 'Close the put spread' : 'Close the call'];
    case 'Hedge signal': case 'Release signal': return [r.type === 'Hedge signal' ? 'candle turned against the short' : 'candle turned back', r.action || 'Act on the signal'];
    case 'Level break': return [r.opt_type === 'PE' ? 'Close below the support level' : 'Close above the resistance level', r.opt_type === 'PE' ? 'Breakdown: close or move the short put' : 'Breakout: close or move the short call'];
    case 'Spread 21 DTE': case 'Spread 7 DTE': return [r.concern || 'Spread near expiry', r.action || 'Manage'];
    case 'Spread 2x loss': x = m(/\(([\d.]+)x\)/); return [x ? `Spread at ${x[1]}× the credit` : 'Spread loss limit', 'Close both legs'];
    case 'Call 2 strikes': x = m(/is (\d) strikes? below the naked short ([\d.]+)CE \(([\d.]+)% away\)/); return [x ? `${x[1]} strike${x[1] === '1' ? '' : 's'} below ${x[2]}CE (${x[3]}%)` : 'Within 2 strikes of the call', 'Close the call or buy a hedge call'];
    case 'Beyond strike': x = m(/price ([\d.]+)% past the strike, Rs([\d,]+)/); return [x ? `${x[1]}% in the money · ₹${x[2]}` : 'In the money', 'Roll, close or hold'];
    case 'Through hedge': x = m(/Rs([\d,]+) intrinsic/); return [x ? `Past hedge · max loss ₹${x[1]}` : 'Past hedge', 'Close or roll'];
    case 'Near flip': x = m(/is only ([\d.]+)% from turning (\w+)/); return [x ? `${x[1]}% from turning ${x[2]}` : 'Near a Supertrend flip', 'Watch the close'];
    case 'HA red on put spread': { x = m(/red \((\d+)d\)/); const y = /sell a call above ([\d.]+)/.exec(a); return [x ? `candle red ${x[1]}d · put spread open` : 'candle red · put spread open', y ? `Sell a call above ${y[1]}?` : 'Sell a call?']; }
    case 'HA green on call': { x = m(/green again \((\d+)d\)/); const y = m(/support ([\d.]+)/); return [x ? `candle green ${x[1]}d · call open vs green trend` : 'candle green · call open vs green trend', y ? `Close the call? (support ${y[1]})` : 'Close the call?']; }
    case 'F&O ban': return ['In F&O ban: close only', 'Close the structure'];
    case 'Near strike': x = m(/([\d.]+)% from/); return [x ? `${x[1]}% from strike` : 'Near strike', 'Watch'];
    case 'No hedge': case 'Partly hedged': x = m(/(\d+) of (\d+) qty uncovered/); return [x ? `${x[1]} of ${x[2]} uncovered` : 'Not fully hedged', /shares/i.test(a) ? 'Buy hedge or hold shares' : 'Buy hedge'];
    case 'Over-hedged': x = m(/(\d+) of (\d+) hedge qty/); return [x ? `${x[1]} of ${x[2]} hedge qty covers nothing` : 'More hedge than short', 'Sell the extra long'];
    case 'Leftover hedge': x = m(/Long ([\d.]+)(PE|CE) \((\d+) qty\) (has no short|is not beyond)/); return [x ? (x[4] === 'has no short' ? `Long ${x[1]}${x[2]} · no short` : `Long ${x[1]}${x[2]} · hedges nothing`) : 'Long leg hedges nothing', a || 'Sell it or let it expire'];
    case 'Expiry risk': x = m(/(\d+)d before expiry/); return [x ? `In the money · ${x[1]}d to expiry` : 'In the money near expiry', /today/i.test(a) ? 'Close today' : 'Close before expiry'];
    case 'No GTT placed': x = /Place GTT at ([\d.]+)/.exec(a); return ['No buy-back GTT', x ? `Place GTT at ${x[1]}` : 'Place GTT'];
    case 'Invalid stop order': return [/orphan/i.test(c) ? 'Orphan stop (could buy a long)' : /quantity/i.test(c) ? 'Stop quantity differs' : 'Stop order problem', 'Cancel or fix the legs'];
    case 'No stop placed': return ['No stop on this short', 'Add a stop or close'];
    case 'Invalid GTT': return [/stale|no open position|no position/i.test(c) ? 'GTT on a closed contract' : /2\.0x|off-rule|stop is/i.test(c) ? 'Stop not at 3×' : 'GTT problem', /Re-set to ([\d.]+)/.exec(a) ? 'Re-set to ' + /Re-set to ([\d.]+)/.exec(a)[1] : 'Fix or delete'];
    case 'Exit': x = /open the (.+)$|sell the call/i.exec(a); return ['Colour flipped, old leg open', /sell the call/i.test(a) ? 'Close, sell the call' : `Close, open ${(x && x[1]) || 'new position'}`];
    case 'New trade': x = m(/flipped (\d+)d ago/); return [x ? `Flipped ${x[1]}d ago, none open` : 'Signal, none open', a];
    case 'Event close': x = m(/^(Results|Ex-dividend).*?(\d+)d away/i); return [x ? `${x[1]} in ${x[2]}d` : c.split(':')[0], /now/i.test(a) ? 'Close now' : 'Close before it'];
    default: { const t = c.split(/[:;]/)[0]; return [t.length > 46 ? t.slice(0, 44) + '…' : t, a.length > 36 ? a.slice(0, 34) + '…' : a]; }
  }
}
// Supertrend colour per stock (set from the loaded covered-call data by ccActionsBox) and the structure that colour wants: green = BPS, red = sell call (Supertrend only, no RSI)
window._ccTrend = window._ccTrend || {};
const ccTrendOf = sym => (window._ccTrend || {})[sym] || '';
// IV percentile cell (user, 2026-11-26): 70+ green (premium rich), 50-70 normal, 30-50 amber, below 30 muted. Information only: no rule uses it.
const ccIvpOf = sym => ((window._ccIvp || {})[sym] || {}).ivp ?? -1;
const ccIvpCell = sym => {
  const x = (window._ccIvp || {})[sym]; if (!x) return '<span style="color:var(--text-muted)">—</span>';
  const col = x.ivp >= 70 ? 'var(--green)' : x.ivp >= 50 ? 'var(--text-primary)' : x.ivp >= 30 ? 'var(--amber)' : 'var(--text-muted)';
  return `<b style="color:${col}" title="IV percentile ${x.ivp}: share of the last 252 sessions with a lower ATM IV · IV ${x.iv}% · IV rank ${x.ivr} · ${x.asof || '?'} close. 70+ = premium rich, below 30 = cheap. Information only.">${x.ivp}</b>`;
};
// Distance to the Supertrend flip (user, 2026-11-26): green = % the price can fall to the lower line before it turns red, red = % it can rise to the upper line before it turns green.
// Within 1.5% is amber: a feed difference of a few points could already change the colour (the HCLTECH case on 26 Nov).
const ccToFlipOf = sym => ((window._ccSt || {})[sym] || {}).d ?? 999;
// ── ACTIONS tab (user, 2026-11-17): alerts AND entry signals in one place, three segments in workflow order: Exit -> Fix -> Entry (+ All) ──
// Exit = close or watch an open leg; Fix = stop / GTT / hedge problems; Entry = new trades (the 5 tiers become a Tier column + filter).
const CC_EXIT_TYPES = ['Exit', 'HA exit', 'F&O ban', '3× premium', 'Through hedge', 'Beyond strike', 'Call 2 strikes', 'Expiry risk', 'Event close', 'Profit Exit', 'Level break', 'Spread 2x loss', 'Spread profit', 'Gap'];   // confirmed exit signals only (user, 2026-11-30); Hedge / Release signals have their own tab (user, 2026-12-05)
const CC_HEDGE_TYPES = ['Hedge signal', 'Release signal'];
const CC_WATCH_TYPES = ['Near 3× stop', 'Near strike', 'Spread 21 DTE', 'Spread 7 DTE'];   // Near flip is Supertrend-era and gone (user, 2026-12-05)   // watch items: nothing to do yet, kept in their own Watch segment
const CC_FIX_TYPES = ['Invalid GTT', 'Invalid stop order', 'No GTT placed', 'No stop placed', 'No hedge', 'Partly hedged', 'Over-hedged', 'Leftover hedge'];
const ccKind = t => CC_HA_TYPES.includes(t) ? 'ha' : CC_HEDGE_TYPES.includes(t) ? 'hedge' : CC_WATCH_TYPES.includes(t) ? 'watch' : CC_EXIT_TYPES.includes(t) ? 'exit' : CC_FIX_TYPES.includes(t) ? 'fix' : 'entry';   // Candle prompts get their own segment (user, 2026-11-30)
const CC_SEG_LABEL = { exit: 'Exit', fix: 'Fix', entry: 'Entry', hedge: 'Hedge', ha: 'Candle', watch: 'Watch', all: 'All' };
const CC_SEG_KEY = 'tj_cc_seg';
window._ccSeg = window._ccSeg || null;
function ccSegShow(k) {
  window._ccSeg = k; try { const pg = document.getElementById('page-covcall'); if (pg && pg.offsetParent) localStorage.setItem(CC_SEG_KEY, k); } catch (e) {}   // only a tab the user can see is a choice; the hidden render for the Today counts must not pin it
  document.querySelectorAll('.cc-asub').forEach(v => { v.style.display = v.dataset.k === k ? '' : 'none'; });
}
// Flat top bar (user, 2026-11-26): Exit / Fix / Entry / All sit on the SAME level as Open positions and Rules (the old 'Actions' tab with a second row of sub-tabs is gone).
// ccTop(key): key is an action segment (exit, fix, entry, all), 'legs' or 'rules'; 'alerts' (old callers, Dashboard jumps) means the current segment.
function ccTopBar(segs, nLegs, nActAll) {
  const btn = (k, l, n, hot) => `<button class="ndm-tab${n === 0 ? ' ndm-zero' : ''}" role="tab" aria-selected="false" data-tab="${k}" onclick="ccTop('${k}')">${l}${n == null ? '' : `<span class="ndm-count"${hot ? ' style="color:var(--red)"' : ''}>${n}</span>`}</button>`;
  // tab order (user, 2026-11-30): the action tabs, then Open positions, then All, then Rules
  const mk = g => btn(g.k, g.label, g.n, g.k === 'exit' && g.n > 0), allTab = segs.find(g => g.k === 'all');
  const head = segs.length ? segs.filter(g => g.k !== 'all').map(g => (g.k === 'ha' ? btn('legs', 'Open positions', nLegs) : '') + mk(g)).join('') + (segs.some(g => g.k === 'ha') ? '' : btn('legs', 'Open positions', nLegs)) + (allTab ? mk(allTab) : '') : btn('alerts', 'Actions', nActAll) + btn('legs', 'Open positions', nLegs);
  return `<div class="ndm-tabs" id="cc-otabs" role="tablist" onkeydown="ccTabKey(event)" style="margin-top:14px">` + head + (window._ccCoverN != null ? btn('cover', 'Covered calls', window._ccCoverN) : '') + '<span class="ndm-sep" aria-hidden="true"></span>' + btn('rules', 'Rules', null) + '</div>';
}
// Arrow / Home / End move between the tabs (tab pattern)
function ccTabKey(e) {
  const t = [...document.querySelectorAll('#cc-otabs .ndm-tab')], i = t.indexOf(document.activeElement);
  if (i < 0 || !['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
  e.preventDefault();
  const n = e.key === 'Home' ? 0 : e.key === 'End' ? t.length - 1 : (i + (e.key === 'ArrowRight' ? 1 : -1) + t.length) % t.length;
  t[n].focus(); t[n].click();
}
function ccTop(key) {
  const segs = (window._ccSegs || []).map(g => g.k);
  let k = key === 'alerts' ? (segs.includes(window._ccSeg) ? window._ccSeg : (segs.find(x => x !== 'all' && (window._ccSegN || {})[x] > 0) || segs[0] || 'alerts')) : key;
  if (!segs.includes(k) && !['alerts', 'legs', 'rules', 'cover'].includes(k)) k = segs[0] || 'alerts';
  const view = segs.includes(k) || k === 'alerts' ? 'alerts' : k;
  if (segs.includes(k)) ccSegShow(k);
  ['alerts', 'legs', 'rules', 'cover'].forEach(v => { const el = document.getElementById('cc-ov-' + v); if (el) el.classList.toggle('active', v === view); });
  document.querySelectorAll('#cc-otabs .ndm-tab').forEach(b => { const on = b.dataset.tab === k; b.classList.toggle('active', on); b.setAttribute('aria-selected', on); b.tabIndex = on ? 0 : -1; if (on && b.scrollIntoView) { try { b.scrollIntoView({ inline: 'nearest', block: 'nearest' }); } catch (e) {} } });
  try { localStorage.setItem(CC_OTAB_KEY, view); localStorage.setItem('tj_ccz_tab', view); } catch (e) {}
}
function ccActSeg(k) { if (document.querySelector('#cc-otabs .ndm-tab[data-tab="' + k + '"]')) ccTop(k); else ccSegShow(k); }
// jump from the Dashboard: open the segment that holds this alert type and filter it to that type
function ccAlertSub(type) {
  const k = ccKind(type), id = (window._ccActPfx || '') + '_' + k;
  ccActSeg(k);
  if (CC_T[id] && CC_T[id].def.filters.some(f => f[0] === type)) {
    ccTblSet(id, 'f', type);
    const tb = document.getElementById('cc-tb-' + id), sel = tb && tb.closest('.d2-panel') && tb.closest('.d2-panel').querySelector('select');
    if (sel) sel.value = type;
  }
}
// ── Options Strategy V2 (OPTIONS_STRATEGY_V2.md, phase 1: read-only entry list) ──
// Each stock carries `v2` from the engine: side (CS / BPS from the candle colour), score 0-100 (flip event + location in ATR from the immediate HA level + structure: double top / lower high or the put mirror), size, the
// proposed structure and a 0.12-delta strike proxy, and blocks (ban, results window, same side open, IVP under 30). Rows with score 50+ are listed, best first; blocked rows sort after the clear ones. Information only.
const ccHrText = (h, add) => `${add ? 'Add ' + (h.side === 'CS' ? 'call sale' : 'BPS') : (h.side === 'CS' ? 'Sell call' : 'Sell BPS')}, ${h.size} size: candle flipped ${h.side === 'CS' ? 'red, no head' : 'green, no tail'} ${h.flip_pos} its 50 EMA${h.age ? ' (' + h.age + ' bar' + (h.age > 1 ? 's' : '') + ' ago)' : ''}`;
const ccNum = a => { const l = a.filter(Boolean).slice(0, 3); return l.length === 1 ? ndEsc(l[0]) : l.map((x, i) => `${i + 1}. ${ndEsc(x)}`).join('<br>'); };   // a single line carries no number (user, 2026-12-06)
function ccSetV3Globals(d) {
  window._ccV3 = Object.fromEntries((d.stocks || []).filter(x => x.v3).map(x => [x.symbol, x.v3]));
  window._ccLegs = Object.fromEntries((d.stocks || []).filter(x => (x.legs || []).length).map(x => [x.symbol, x.legs]));
  // strike lines and signal markers for the hover chart: short legs, their longs, and the clean-candle signal bars
  window._ccStrikes = Object.fromEntries((d.stocks || []).filter(x => (x.legs || []).length).map(x => [x.symbol, x.legs.map(l => ({ k: l.strike, t: l.type || l.opt_type, s: l.side, e: l.expiry }))]));
  window._ccSigBars = Object.fromEntries((d.stocks || []).filter(x => x.v3).map(x => [x.symbol, [].concat((x.v3.entries || []).filter(e => !(e.blocks || []).length).map(e => ({ d: e.date, m: e.side, prov: e.prov })), x.v3.hedge ? [{ d: x.v3.hedge.date, m: 'H', prov: x.v3.hedge.prov }] : [], x.v3.release ? [{ d: x.v3.release.date, m: 'R', prov: x.v3.release.prov }] : [])]));
  const tot = {}; (d.stocks || []).forEach(x => { tot[x.symbol] = (x.legs || []).reduce((a, l) => a + (l.pnl_rs || 0), 0); }); window._ccStockPnl = tot;
}
const ccLegsOf = (sym, type, expiry) => ((window._ccLegs || {})[sym] || []).filter(l => (l.type || l.opt_type) === type && (!expiry || l.expiry === expiry));
const ccDte = e => { const t0 = new Date(); t0.setHours(0, 0, 0, 0); return e ? Math.round((new Date(e + 'T00:00:00') - t0) / 86400000) : null; };
const ccFmtPnl = v => `<span class="${ndPnlCls(v)}">${(v >= 0 ? '+' : '−') + ndFmtRs(Math.abs(v))}</span>`;
const ccNextEv = sym => { const t0 = new Date(); t0.setHours(0, 0, 0, 0); const e = ((window._ccEv || {})[sym] || []).map(x => ({ ...x, n: Math.round((new Date(x.date + 'T00:00:00') - t0) / 86400000) })).filter(x => x.n >= 0 && x.n <= 15).sort((a, b) => a.n - b.n)[0]; return e ? (e.label === 'Ex-dividend' ? 'ex-dividend ' : e.label.toLowerCase() + ' ') + ndFmtDate(e.date).replace(/-\d{2}$/, '') : ''; };
const ccOpenCol = () => ({ h: 'Open', v: r => { const o = ccOF(r); return (o.ps ? 1 : 0) + (o.cs ? 2 : 0); }, ctr: true, w: 70, c: r => { const o = ccOF(r); return o.ps && o.cs ? ccOpCell(r.symbol, 'both', 'Both') : o.ps ? ccOpCell(r.symbol, 'PE', 'BPS') : o.cs ? ccOpCell(r.symbol, 'CE', 'CS') : ''; } });
const ccIvpCol = () => ccBaseCols(ccStockCell)[1];
const ccEvCol15 = () => ({ h: 'Events (7d)', v: r => ((window._ccEv || {})[r.symbol] || []).map(e => e.date).sort()[0] || '9999', txt: true, w: 150, c: r => ccEventsCell(r.symbol, undefined, 7) });
const ccEmaArrowCol = () => ({ h: '50 EMA', v: r => { const x = (window._ccV3 || {})[r.symbol]; return x && x.vs != null ? x.vs : -999; }, ctr: true, w: 64, c: r => { const x = (window._ccV3 || {})[r.symbol]; if (!x || x.vs == null) return ccDash; const up = x.vs >= 0; return `<b style="color:var(--${up ? 'green' : 'red'});font-size:15px" title="close ${Math.abs(x.vs).toFixed(1)}% ${up ? 'above' : 'below'} its 50-day EMA">${up ? '▲' : '▼'}</b>`; } });
const ccPosPnl = r => r.strike == null ? null : ccLegsOf(r.symbol, r.opt_type, r.expiry).reduce((a, l) => a + (l.pnl_rs || 0), 0);
const ccPnlAlertCol = () => ({ h: 'P&amp;L', v: r => ccPosPnl(r) ?? -1e12, num: true, w: 96, c: r => { const v = ccPosPnl(r); return v == null ? ccDash : `<span title="Whole position: short and hedge legs of this expiry">${ccFmtPnl(v)}</span>`; } });
// Exit / Fix tabs use the same columns as Open positions (user, 2026-12-06): Stock, 50 EMA, HA, BPS, CS, Position P/L %, Short P/L %, Action.
// An alert row has no trade object, so the structure's legs (same symbol, type and expiry) are summed here.
// Open-lot figures (user, 2026-12-16: LODHA 1120PE showed 251%): AZ blends a same-day buy-back and re-sale into one net average, so AZ's cc_positions.py also writes open_avg / open_pnl (the lots still open) and booked_rs / booked_prem (the closed part). Legs without them (ND, IC, old files) fall back to the blended figures.
const ccPxO = l => l.open_avg ?? l.sell_avg ?? l.avg ?? 0, ccPxB = l => l.open_avg ?? l.buy_avg ?? l.avg ?? 0, ccPnlO = l => l.open_pnl ?? l.pnl_rs ?? 0;
const ccBooked = L => ({ pnl: L.reduce((a, l) => a + (l.booked_rs || 0), 0), prem: L.reduce((a, l) => a + (l.booked_prem || 0), 0) });
// BPS / CS P/L % per STOCK, the same figure as Open positions (user, 2026-12-09: 'Exit columns should be consistent with Open positions'): whole structure (short + hedge legs of every expiry of that type) plus closed ledger legs of the same expiry months, as a % of the premium sold.
const ccSideAgg = (sym, type) => { ccLedgerLoad(); const legs = ccLegsOf(sym, type), exps = [...new Set(legs.map(l => l.expiry))]; let open = 0, sold = 0, rp = 0, rprem = 0, rn = 0, bk = 0, any = false, spr = false, sprAll = true, sold0 = 0;
  exps.forEach(e => { const L = legs.filter(l => l.expiry === e), sh = L.filter(l => l.side === 'SHORT'); if (!sh.length) return; any = true;
    const t = { legs: L, pnl: L.reduce((a, l) => a + ccPnlO(l), 0), shortPnl: sh.reduce((a, l) => a + ccPnlO(l), 0) }; open += t.pnl; const pb = ccPlBase(t); sold += pb.base; sold0 += pb.base; if (pb.spr) spr = true; else sprAll = false; const r = ccRealised(sym, type, e), b = ccBooked(L); rp += r.pnl + b.pnl; rprem += r.prem + b.prem; rn += r.n; bk += b.pnl; });
  return any && sold0 > 0 ? { pct: open / sold0 * 100, pnl: open, open, rp, rn, bk, spr, sprOnly: true } : null; };   // OPEN position only (user, 2026-12-21: ALKEM showed +16% while the open BPS was down Rs2,269); the % is the open spread's share of its max profit, or of the open premium sold when not a positive-credit spread; closed legs of the same expiry month are shown underneath, never in the figure   // hedged spreads (user, 2026-12-16): the % is the OPEN spread's share of its max profit, the same figure as the 75% alert; closed legs of earlier cycles are shown underneath, never in the %
const ccSideCol = (h, type) => ({ h, v: r => { const a = ccSideAgg(r.symbol, type); return a ? a.pnl : -9e9; }, ctr: true, w: 110, c: r => { const a = ccSideAgg(r.symbol, type); return a ? ccPlCell(a, 'Open ' + (type === 'PE' ? 'BPS' : 'CS') + ' (short + hedge legs): ' + ccRsTxt(a.pnl) + (a.rp && Math.abs(a.rp) >= 1 ? '; closed earlier (same expiry month, short + hedge legs' + (a.bk ? ', incl. ' + ccRsTxt(a.bk) + ' booked today' : '') + '): ' + ccRsTxt(a.rp) + ', not in this figure' : '') + (a.spr ? '; % of the open spread\'s max profit (net credit)' : '; % of the open premium sold')) : ccDash; } });
// One row per stock on Exit and Fix (user, 2026-12-15: AUBANK showed 4 rows): alert rows of the same stock are folded into the most urgent one (`subs` keeps them all); actions and rules are listed together, duplicates removed.
const ccMergeBySym = rows => { const by = new Map(); rows.forEach(r => { if (!by.has(r.symbol)) by.set(r.symbol, []); by.get(r.symbol).push(r); });
  return [...by.values()].map(g => { g.sort((a, b) => a.ord - b.ord); return Object.assign({}, g[0], { subs: g }); }); };
const ccSubActs = (r, f) => [...new Set((r.subs || [r]).flatMap(s => [].concat(f(s))))];
const ccMergeFilt = (k, F) => (k === 'exit' || k === 'fix') && window._ccV3On ? F.map(f => [f[0], f[1], r => (r.subs || [r]).some(x => f[2](x))]) : F;
const ccExitRuleLbl = r => r.type === 'EMA exit' ? (r.opt_type === 'CE' ? 'close back above 50 EMA' : 'close back below 50 EMA') : ({ '3× premium': '3× stop', 'Spread 2x loss': '2× loss', 'Spread profit': 'Profit target', 'Profit Exit': '70% profit', 'Through hedge': 'Through hedge', 'Beyond strike': 'Past strike', 'Call 2 strikes': '2 strikes away', 'Event close': 'Event', 'Expiry risk': 'Expiry', 'F&O ban': 'F&O ban', 'Hedge signal': 'No hedge', 'Gap': 'Gap against short' }[r.type] || r.type);
// Exit tab (user, 2026-12-23: 'replace 4 with ShortPut, 6 with Short Call'): the open SHORT strikes of the stock, strike + option type with days to expiry, one line per short leg; the Crossed and Candle columns are gone (the crossing is still in the Action and the hover).
const ccShortCol = (h, type) => ({ h, v: r => { const L = ccLegsOf(r.symbol, type).filter(l => l.side === 'SHORT'); return L.length ? L.reduce((a, l) => a + ccPnlO(l), 0) : 9e9; }, ctr: true, w: 150, c: r => { const L = ccLegsOf(r.symbol, type).filter(l => l.side === 'SHORT').sort((a, b) => a.expiry < b.expiry ? -1 : a.expiry > b.expiry ? 1 : a.strike - b.strike); if (!L.length) return ccDash; const sp = (window._ccSpot || {})[r.symbol];
  // user, 2026-12-23: 'SP P/L / SC P/L: show only absolute P/L (P/L%) - % distance from CMP': per short leg, the leg's own open P&L in rupees (loss highlighted), its % of the premium sold in brackets, then the strike's distance from the CMP (red when the price is already through the strike)
  return L.map(l => { const pl = ccPnlO(l), sold = ccPxO(l) * (l.qty || 0), pc = sold > 0 && l.ltp != null ? pl / sold * 100 : null, loss = pl < 0, pcs = pc == null ? '' : ` (${pc > 0 ? '+' : ''}${pc.toFixed(0)}%)`;
    const dist = sp ? (l.strike / sp - 1) * 100 : null, itm = dist != null && (type === 'CE' ? dist <= 0 : dist >= 0), ds = dist == null ? '' : ` <span style="color:${itm ? 'var(--red)' : 'var(--text-muted)'};font-size:11px">· ${Math.abs(dist).toFixed(1)}%${itm ? ' ITM' : ''}</span>`;
    return `<div style="white-space:nowrap" title="Short ${ccStrike(l.strike)}${type} (${l.qty} qty, expiry ${ndFmtDate(l.expiry)}): open P&L of this leg alone ${ccRsTxt(Math.round(pl))}${pc == null ? '' : ', ' + pc.toFixed(1) + '% of the premium sold'}${dist == null ? '' : '; strike is ' + Math.abs(dist).toFixed(1) + '% ' + (dist >= 0 ? 'above' : 'below') + ' the CMP ' + sp}"><span style="${loss ? 'background:rgba(220,60,60,.16);color:var(--red);font-weight:700;padding:0 4px;border-radius:3px' : 'color:var(--green)'}">${ccRsTxt(Math.round(pl))}</span><span style="font-size:11px;color:${loss ? 'var(--red)' : 'var(--text-muted)'}">${pcs}</span>${ds}</div>`; }).join(''); } });
// Exit-tab filters (user, 2026-12-23: all exits, short put / short call loss more than 100%, profit more than 90%): true when ANY open short leg of that type has its own P/L % (open-lot P&L over the premium sold, the figure in the SP P/L / SC P/L cells) passing the test
const ccShortLegPc = (sym, type, test) => ccLegsOf(sym, type).some(l => { if (l.side !== 'SHORT' || l.ltp == null) return false; const sold = ccPxO(l) * (l.qty || 0); return sold > 0 && test(ccPnlO(l) / sold * 100); });
// the Exit tab holds only stocks with a short leg past a loss over 100% or profit over 90% (user, 2026-12-24: 'why it shows exits (36)'): the tab badge counts the same stocks as its 'All exits' filter
// user, 2026-12-29: Exit-tab filters for profit above 70% and for a short leg with under Rs500 of open profit left (its buy-back cost ltp x qty, the same 'profit left' as the spread rule); a leg must be in profit
const CC_LEFT_RS = 500;
const ccShortLegLeft = (sym, type) => ccLegsOf(sym, type).some(l => { if (l.side !== 'SHORT' || l.ltp == null) return false; return ccPnlO(l) > 0 && l.ltp * (l.qty || 0) < CC_LEFT_RS; });
const ccExitHit = sym => ccShortLegPc(sym, 'PE', x => x < -100) || ccShortLegPc(sym, 'CE', x => x < -100) || ccShortLegPc(sym, 'PE', x => x > 70) || ccShortLegPc(sym, 'CE', x => x > 70) || ccShortLegLeft(sym, 'PE') || ccShortLegLeft(sym, 'CE') || (window._ccOrphanSyms || new Set()).has(sym);
const ccCmpCol = () => ({ h: 'CMP', v: r => (window._ccSpot || {})[r.symbol] ?? -1, ctr: true, w: 80, c: r => { const x = (window._ccSpot || {})[r.symbol]; return x != null ? `<span title="Latest price${window._ccLiveAt ? ' (live pull ' + ndEsc(window._ccLiveAt) + ')' : ''}; the last close when no live price was pulled today">${x.toLocaleString('en-IN', { maximumFractionDigits: 2 })}</span>` : ccDash; } });
const ccExitCols = () => [ccBaseCols(ccStockCell)[0], ccEmaArrowCol(), ccCmpCol(), ...ccOpenCols(),
  ccShortCol('SP P/L', 'PE'), ccShortCol('SC P/L', 'CE'),
  ccSideCol('BPS P&amp;L', 'PE'), ccSideCol('CS P&amp;L', 'CE'),
  { h: 'Rule', v: r => ccRuleTxt(r), txt: true, w: 190, nw: 170, c: r => ccSubActs(r, s => ccRuleTxt(s)).map(t => `<div${/exit|EMA/i.test(t) ? ' style="font-weight:600"' : ''}>${ndEsc(t)}</div>`).join('') }];
// Fix tab on the option rules of 2026-12-26 (user: 'no GTTs on call side, alert when CMP is 5% or less from the short call, then I decide to buy a debit call spread or roll; put side must have a hedge spread with not more than 1 strike in between'). Rows are built here from the open legs; the engines' older fix alerts (GTT / stop problems, leftover or over-hedged longs) no longer show in this tab.
const CC_CALL_NEAR = 5, CC_PUT_GAP = 1;   // rule keys call_near_strike_pct and put_hedge_max_between in cc_config.json rules
const ccCallNear = () => (window._ccRules || {}).call_near_strike_pct ?? CC_CALL_NEAR;
const ccPutGap = () => (window._ccRules || {}).put_hedge_max_between ?? CC_PUT_GAP;
const ccFixRows = d => { const out = [], near = ccCallNear(), maxGap = ccPutGap(), sum = a => a.reduce((s, z) => s + (z.qty || 0), 0);
  (d.stocks || []).forEach(x => { const legs = x.legs || [], sp = x.spot; if (!legs.length) return; const ty = l => l.type || l.opt_type;
    const mk = (l, code, extra) => Object.assign({ symbol: x.symbol, kind: 'fix', level: 'WARN', type: code, opt_type: ty(l), expiry: l.expiry, strike: l.strike, qty: l.qty }, extra);
    if (sp) legs.filter(l => l.side === 'SHORT' && ty(l) === 'CE').forEach(l => { const dist = (l.strike / sp - 1) * 100; if (dist > near) return;
      const hedged = sum(legs.filter(z => z.side === 'LONG' && ty(z) === 'CE' && z.expiry === l.expiry && z.strike !== l.strike)) >= (l.qty || 0);
      out.push(mk(l, 'Call near strike', { dist, hedged, ord: dist })); });
    const pe = {}; legs.filter(l => ty(l) === 'PE').forEach(l => (pe[l.expiry] = pe[l.expiry] || []).push(l));
    Object.values(pe).forEach(g => { const sh = g.filter(l => l.side === 'SHORT'); if (!sh.length) return; const sq = sum(sh), lq = sum(g.filter(l => l.side === 'LONG' && !sh.some(s => s.strike === l.strike))), top = sh.slice().sort((a, b) => b.strike - a.strike)[0];
      if (lq <= 0) out.push(mk(top, 'Put no hedge', { unc: sq, ord: 100 }));
      else if (lq < sq) out.push(mk(top, 'Put partly hedged', { unc: sq - lq, ord: 101 }));
      else { const gs = sh.map(s => s.hedge_gap).filter(v => v != null), gap = gs.length ? Math.max(...gs) : null; if (gap != null && gap > maxGap) out.push(mk(top, 'Put hedge too far', { gap, ord: 102 })); } }); });
  return out; };
const ccFixRule = r => r.type === 'Call near strike' ? (r.dist <= 0 ? 'Call past its strike' : 'Call within ' + ccCallNear() + '% of strike') : r.type;
const ccFixGap = r => r.type === 'Call near strike' ? (r.dist <= 0 ? Math.abs(r.dist).toFixed(1) + '% in the money' : r.dist.toFixed(1) + '% below strike') : r.type === 'Put hedge too far' ? r.gap + ' strikes between' : (r.unc || 0) + ' qty bare';
const ccFixActs = r => { const put = r.opt_type === 'PE';
  if (r.type === 'Call near strike') return [(r.dist <= 0 ? 'Past the strike: ' : '') + (r.hedged ? 'already hedged, roll the call or leave it' : 'hedge with a debit call spread, or roll the call')];
  if (r.type === 'Put no hedge') return ['Buy a hedge put within 2 listed strikes of the ' + ccStrike(r.strike) + 'PE short (1 strike in between at most)', 'Or close the short put'];
  if (r.type === 'Put partly hedged') return ['Buy ' + r.unc + ' more hedge put within 2 listed strikes of the ' + ccStrike(r.strike) + 'PE short', 'Or close the uncovered part'];
  return ['Move the hedge closer: buy a put within 2 listed strikes of the ' + ccStrike(r.strike) + 'PE short, then sell the far one']; };
const ccFixCols = () => [ccBaseCols(ccStockCell)[0], ...ccOpenCols(), ccEmaArrowCol(), ccCmpCol(),
  { h: 'Rule', v: r => ccFixRule(r), txt: true, w: 200, c: r => ccSubActs(r, s => ccFixRule(s)).map(t => `<div style="white-space:nowrap${/past|money/i.test(t) ? ';color:var(--red);font-weight:600' : ''}">${ndEsc(t)}</div>`).join('') },
  { h: 'Leg', v: r => r.strike, ctr: true, w: 120, c: r => (r.subs || [r]).map(s => `<div style="white-space:nowrap">${ccStrike(s.strike)}${s.opt_type} (${ccDte(s.expiry)}d)</div>`).join('') },
  { h: 'Gap', v: r => r.dist ?? r.gap ?? r.unc ?? 0, ctr: true, w: 140, c: r => (r.subs || [r]).map(s => `<div style="white-space:nowrap">${ndEsc(ccFixGap(s))}</div>`).join('') },
  ccSideCol('BPS P&amp;L', 'PE'), ccSideCol('CS P&amp;L', 'CE'),
  { h: 'Action', v: r => ccFixActs(r)[0], txt: true, w: 420, nw: 300, c: r => `<b>${ccNum(r.subs && r.subs.length > 1 ? ccSubActs(r, s => ccFixActs(s)[0]) : ccFixActs(r))}</b>${ccInBan(r.symbol) ? '<br>' + ccBanChip(true) : ''}` }];
// Hedge / release tab
const ccHedgeAct = r => { const x = (window._ccV3 || {})[r.symbol] || {}, rel = r.type === 'Release signal', call = r.opt_type === 'CE';
  if (rel) return ['Close the bought ' + (call ? 'call' : 'put') + ' (clean ' + (call ? 'red' : 'green') + ' candle is back)', 'Re-place the GTT on the short', 'Or close the position'];
  const h = x.hedge || {}; return ['Buy the ' + (call ? 'call one strike below' : 'put one strike above') + ' the short' + ((call ? h.open_bps : h.open_cs) ? '' : ', open the ' + (call ? 'BPS' : 'CS')), 'Cancel the short\'s GTT', 'Or close the position']; };
const ccHedgeCols = () => [ccBaseCols(ccStockCell)[0], ...ccOpenCols(),
  ccPnlAlertCol(), ccEmaArrowCol(),
  { h: 'When', v: r => { const x = (window._ccV3 || {})[r.symbol] || {}, e = r.type === 'Release signal' ? x.release : x.hedge; return e ? (e.prov ? -1 : e.age) : 99; }, txt: true, w: 140, c: r => { const x = (window._ccV3 || {})[r.symbol] || {}, e = r.type === 'Release signal' ? x.release : x.hedge, h = (window._ccHa || {})[r.symbol] || {}; return e ? (e.prov ? 'today (provisional)' : ccAgoTxt(ccAgo(e.age, h.b))) : ccDash; } },
  { h: 'Action', v: r => ccHedgeAct(r)[0], txt: true, nw: 250, c: r => `<b>${ccNum(ccHedgeAct(r))}</b>` }];
const ccV3Action = r => { const e = r.v3, cs = e.side === 'CS', st = r.st || ccV3Status(r), p = e.plan, add = e.kind === 'add' ? 'Add ' : 'Sell ';
  if (e.blocks.length) return 'Skip: ' + e.blocks.join(', ');
  const trade = p ? add + e.side + ' ' + p.sell + '/' + p.buy + p.type : add + e.side + (e.ha_hi != null ? (cs ? ' above ' + e.ha_hi : ' below ' + e.ha_lo) : '');
  return st.k === 'yes' ? trade : st.k === 'no' ? 'Skip: the day moved against the signal' : st.k === 'old' ? 'Old setup: ' + st.sub : st.k === 'forming' ? 'Forming: wait for the close' : 'If today\'s running candle is ' + (cs ? 'red' : 'green') + ', ' + trade.charAt(0).toLowerCase() + trade.slice(1); };
// Setup tags and filters (user, 2026-12-12: 'add filters double top, double bottom, oversold, overbought' on the All and Entry tabs).
// Double top / bottom = engine `pat` (two confirmed real-price 3-bar swing highs / lows within 1% of each other, 5-40 bars apart, the latest within 20 bars; same definition as the V2 structure score);
// Overbought / oversold = daily RSI(14) above / below the rule levels (70 / 30 in each cc_config.json: rsi_sell_call_above / rsi_sell_put_below). Information only: no rule or order reads them.
const ccPatOf = sym => { const p = (window._ccPat || {})[sym] || {}, R = window._ccRules || {}, hi = R.rsi_sell_call_above ?? 70, lo = R.rsi_sell_put_below ?? 30, t = [];
  if (p.dt) t.push(['DT', 'red', 'Double top near ' + p.dt.level + ': swing highs ' + p.dt.p1 + ' and ' + p.dt.p2 + ', ' + p.dt.gap + ' bars apart, latest ' + p.dt.bars_ago + ' bar(s) ago']);
  if (p.db) t.push(['DB', 'green', 'Double bottom near ' + p.db.level + ': swing lows ' + p.db.p1 + ' and ' + p.db.p2 + ', ' + p.db.gap + ' bars apart, latest ' + p.db.bars_ago + ' bar(s) ago']);
  if (p.rs === 'broke') t.push(['BO', 'green', 'Breakout: price is above the 21-day high (resistance) ' + p.res]);
  if (p.ss === 'broke') t.push(['BD', 'red', 'Breakdown: price is below the 21-day low (support) ' + p.sup]);
  if (p.xc && p.xc.age <= 2 && p.xc.side === 'above') t.push(['↑X', 'green', '50 EMA up-cross: the close crossed above its 50 EMA on ' + p.xc.date + ' (' + (p.xc.age < 0 ? 'today, still forming' : p.xc.age + ' bar(s) ago') + '; crossing candle ' + p.xc.colour + ')']);
  if (p.xc && p.xc.age <= 2 && p.xc.side === 'below') t.push(['↓X', 'red', '50 EMA down-cross: the close crossed below its 50 EMA on ' + p.xc.date + ' (' + (p.xc.age < 0 ? 'today, still forming' : p.xc.age + ' bar(s) ago') + '; crossing candle ' + p.xc.colour + ')']);
  if (p.rsi != null && p.rsi > hi) t.push(['OB', 'red', 'Overbought: RSI(14) ' + p.rsi + ' is above ' + hi]);
  if (p.rsi != null && p.rsi < lo) t.push(['OS', 'green', 'Oversold: RSI(14) ' + p.rsi + ' is below ' + lo]);
  return t; };
const ccPatFilters = () => [['dt', 'Double top', r => ccPatOf(r.symbol).some(x => x[0] === 'DT')], ['db', 'Double bottom', r => ccPatOf(r.symbol).some(x => x[0] === 'DB')], ['ob', 'Overbought (RSI)', r => ccPatOf(r.symbol).some(x => x[0] === 'OB')], ['os', 'Oversold (RSI)', r => ccPatOf(r.symbol).some(x => x[0] === 'OS')], ['bo', 'Breakout', r => ccPatOf(r.symbol).some(x => x[0] === 'BO')], ['bd', 'Breakdown', r => ccPatOf(r.symbol).some(x => x[0] === 'BD')], ['xd', '50 EMA down cross', r => ccPatOf(r.symbol).some(x => x[0] === '↓X')], ['xu', '50 EMA up cross', r => ccPatOf(r.symbol).some(x => x[0] === '↑X')]];
const ccPatCol = () => ({ h: 'Setup', v: r => ccPatOf(r.symbol).map(x => x[0]).join(' '), txt: true, ctr: true, w: 120, c: r => { const t = ccPatOf(r.symbol); return t.length ? t.map(x => `<span class="cc-lv" style="color:var(--${x[1]});font-weight:700" title="${ndEsc(x[2])}">${x[0]}</span>`).join(' ') : ccDash; } });
// Day-1 direction check (user, 2026-12-06: 'i am just confirming the EMA cross signal is not fake and opening the position in the same direction'): any move in the signal's direction versus the signal candle's close.
const ccV3Status = r => { const e = r.v3, sp = (window._ccSpot || {})[r.symbol], at = window._ccLiveAt || '';
  if (e.prov || e.sig_close == null) return { k: 'forming', t: 'Forming today', sub: 'wait for the close' };
  if (e.age > 0) return { k: 'old', t: 'Old setup', sub: e.age + ' bar' + (e.age > 1 ? 's' : '') + ' ago' };
  const wd = at ? new Date(at.slice(0, 10) + 'T12:00:00Z').getUTCDay() : -1;   // a pull dated Saturday / Sunday is Friday's close, not a new session (no holiday calendar: an unchanged price is treated the same way)
  if (sp == null || !at || at.slice(0, 10) <= e.date || wd === 0 || wd === 6 || Math.abs(sp - e.sig_close) < 1e-9) return { k: 'wait', t: 'Waiting', sub: 'for the open · signal ' + ndFmtDate(e.date) };
  const chg = (sp / e.sig_close - 1) * 100, yes = e.side === 'CS' ? chg < 0 : chg > 0;
  return { k: yes ? 'yes' : 'no', t: (yes ? 'Confirmed ' : 'Not confirmed ') + (chg >= 0 ? '+' : '−') + Math.abs(chg).toFixed(1) + '%', sub: 'price ' + sp + ' vs close ' + e.sig_close, chg }; };
// an old setup (age > 0) is dropped once the close is back on the wrong side of its 50 EMA (user, 2026-12-06: SWIGGY)
const ccV3Rows = d => { window._ccSpot = Object.fromEntries((d.stocks || []).map(x => [x.symbol, x.spot])); window._ccLiveAt = d.live_prices_at || ''; const out = []; (d.stocks || []).forEach(x => (x.v3 ? x.v3.entries : []).filter(e => e.kind === 'entry' && !e.blocks.some(b => /results|dividend|event/i.test(b)) && (e.valid != null ? e.valid !== false : !(e.age > 0 && x.v3.vs != null && (e.side === 'CS' ? x.v3.vs >= 0 : x.v3.vs < 0)) && !(e.age > 0 && x.ha_prov_colour === (e.side === 'CS' ? 'green' : 'red')))).forEach(e => { const row = { symbol: x.symbol, kind: 'entry', type: 'HA ' + e.side + ' ' + e.kind, level: 'ENTER', v3: e, isV3: true, fx: e.side, v2blocked: e.blocks.length > 0 }; const st = ccV3Status(row); row.st = st; row.ord = (e.blocks.length ? 1000 : 0) + ({ yes: 0, wait: 100, forming: 100, old: 300, no: 400 }[st.k]) + (e.side === 'BPS' ? 50 : 0) + (e.prov ? -1 : e.age) * 10 + (e.kind === 'add' ? 5 : 0); out.push(row); })); return out; };
const ccV2Rows = d => { if ((d.stocks || []).some(x => x.v3)) return ccV3Rows(d); const out = []; (d.stocks || []).forEach(x => { if (!x.v2) return; const v = x.v2, e = v.ema_x, h = v.ha_rule;
    // HA flip x 50 EMA rule (user, 2026-12-03): a fresh HA flip sizes the trade by where the flip bar closed against its 50 EMA; it is listed even when that side is already open, and it owns the row of its side
    if (h) out.push({ symbol: x.symbol, kind: 'entry', type: 'V2 HA rule ' + h.side, level: 'ENTER', v2: v, isRule: true, fx: h.side, v2blocked: h.blocks.length > 0, ord: (h.blocks.length ? 1000 : 0) + h.age * 10 + (h.size === 'full' ? 0 : 5) });
    const scoreRow = v.score >= 50 && !v.blocks.some(b => /same side/.test(b)) && !(h && h.side === v.side);
    if (scoreRow) out.push({ symbol: x.symbol, kind: 'entry', type: 'V2 ' + v.side, level: 'ENTER', v2: v, v2blocked: v.blocks.length > 0, ord: 100 + (v.blocks.length ? 1000 : 0) + (100 - v.score) });
    // a fresh HA x 50 EMA cross gets its OWN row only when no score row and no HA-rule row of the same side exists; otherwise the 50 EMA column and the Action note on that row carry it (one row per stock and side)
    if (e && !e.blocks.some(b => /same side/.test(b)) && !(scoreRow && e.side === v.side) && !(h && h.side === e.side)) out.push({ symbol: x.symbol, kind: 'entry', type: 'V2 50EMA ' + e.side, level: 'ENTER', v2: v, isEma: true, fx: e.side, v2blocked: e.blocks.length > 0, ord: 500 + e.age * 10 + (e.blocks.length ? 1000 : 0) }); });
  return out; };   // V2 list (user, 2026-12-03): HA-rule rows (shown even with that side open), score 50+ rows, and a row for a fresh HA x 50 EMA cross when no row of that side exists
const ccV2Action = r => { const v = r.v2, e = v.ema_x;
  if (r.isRule) { const h = v.ha_rule; return h.blocks.length ? 'Skip: ' + h.blocks.join(', ') : ccHrText(h) + (h.open_same ? ' (already open: add)' : ''); }
  if (r.isEma) return e.blocks.length ? 'Skip: ' + e.blocks.join(', ') : `${e.side === 'CS' ? 'Sell call' : 'Sell BPS'}: price closed ${e.side === 'CS' ? 'below' : 'above'} its 50 EMA${e.age ? ' (' + e.age + ' bar' + (e.age > 1 ? 's' : '') + ' ago)' : ''}`;
  const ex = e && e.side === v.side ? ' · price closed ' + (e.side === 'CS' ? 'below' : 'above') + ' its 50 EMA' : '';
  return v.blocks.length ? 'Skip: ' + v.blocks.join(', ') : v.size === 'none' ? 'Skip: size none' : `${v.side === 'CS' ? 'Sell call' : 'Sell BPS'}, ${v.size} size${ex}`; };
const ccEmaOf = r => ((window._ccV2 || {})[r.symbol] || {}).ema_x || null;
const ccEmaCol = () => ({ h: '50 EMA', v: r => { const e = ccEmaOf(r); return e ? (e.side === 'BPS' ? 1 : -1) * (10 - e.age) : 0; }, ctr: true, w: 84, c: r => { const e = ccEmaOf(r); if (!e) return ccDash; const h = (window._ccHa || {})[r.symbol] || {}, n = ccAgo(e.age, h.b), up = e.side === 'BPS';
  return `<span style="color:var(--${up ? 'green' : 'red'});font-weight:700;white-space:nowrap" title="${ndEsc('closed ' + (up ? 'above' : 'below') + ' its 50-day EMA ' + ccAgoTxt(n) + '. EMA ' + e.ema + ', price ' + (e.dist_pct > 0 ? '+' : '') + e.dist_pct + '% from it')}">${up ? '↑' : '↓'} ${ccAgoTxt(n)}</span>`; } });   // fresh HA x 50 EMA cross (last 3 bars), user 2026-12-03
const ccV2Sig = r => { const h = (window._ccHa || {})[r.symbol]; if (!h) return ccDash;
  return ccDot(null, h.c, 'Daily candle ' + h.c + ' (close vs open), ' + h.d + ' day(s) in a row', true); };
const ccV2Of = r => r.v2 || (window._ccV2 || {})[r.symbol] || null;
const ccScoreCell = (v, hover) => { const p = v.parts, cs = v.side === 'CS', col = v.score >= 70 ? 'var(--green)' : v.score >= 50 ? 'var(--amber)' : 'var(--text-muted)', lvw = cs ? 'resistance' : 'support', clr = cs ? 'red' : 'green';
  const f = p.flip >= 30 ? 'The candle has just turned ' + clr + ': a fresh signal' : p.flip >= 20 ? 'The candle turned ' + clr + ' a day ago: still fresh' : p.flip >= 10 ? 'The candle turned ' + clr + ' two days ago: getting old' : 'No recent colour change: the signal is old';
  const l = p.loc >= 25 ? 'Price is right at ' + lvw : p.loc >= 18 ? 'Price is close to ' + lvw : p.loc >= 8 ? 'Price is approaching ' + lvw : 'Price is far from ' + lvw;
  const s = v.stru === 'double top' ? 'Double top formed' : v.stru === 'double bottom' ? 'Double bottom formed' : v.stru === 'lower high' ? 'Lower high formed' : v.stru === 'higher low' ? 'Higher low formed' : 'No clear chart pattern';
  const tip = (v.score >= 70 ? 'Strong' : v.score >= 50 ? 'Decent' : 'Weak') + ' ' + (cs ? 'call-sale' : 'put-spread') + ' setup\n' + f + '\n' + l + '\n' + s + '\n' + (cs ? 'Strong setups can be sold full size, decent ones half size.' : 'Size depends on how expensive the options are (IVP).');
  return hover ? `<b style="color:${col};font-size:15px;cursor:help" title="${ndEsc(tip)}">${v.score}</b>` : `<b style="color:${col};font-size:15px">${v.score}</b>`; };
const ccScoreCol = (get, hover) => ({ h: 'Score', v: r => (get(r) || {}).score ?? -1, ctr: true, w: 64, c: r => { const v = get(r); return v ? ccScoreCell(v, hover) : ccDash; } });   // the score breakdown hover is shown on the Entry tab only (user, 2026-12-03)
// Slim column set shared by every Options tab (user, 2026-12-03): Stock, IVP, HA Signal, BPS, [P/L], CS, Score, Events (15d), Action.
const ccSlimCols = o => { const b = ccBaseCols(o.stock || ccStockCell);
  if (window._ccV3On && !o.trade) return [b[0], ccOpenCol(), { h: 'HA', v: r => ((window._ccHa || {})[r.symbol] || {}).c || '', c: ccV2Sig, txt: true, ctr: true, w: 64 }, ccEmaArrowCol(), ccPatCol(), ccIvpCol(), ccEvCol15(), { h: 'Action', v: r => ccActText(r), txt: true, nw: 240, c: r => { const t = r.v3 ? ccV3Action(r) : r.hastock && !r.alertObj ? ccSigActV3({ v3: (window._ccV3 || {})[r.symbol] }) : r.hastock ? ccActText(r) : ccActText(r); return t === '—' ? ccDash : `<b title="${ndEsc((r.concern || '') + (r.action ? ' | ' + r.action : ''))}">${ccNum([t])}</b>${ccInBan(r.symbol) ? '<br>' + ccBanChip(true) : ''}`; } }];
  const a = [b[0], ...(window._ccV3On ? [] : [ccScoreCol(ccV2Of, false)]), b[1], { h: 'HA Signal', v: r => ((window._ccHa || {})[r.symbol] || {}).c || '', c: ccV2Sig, txt: true, ctr: true, w: 100 }, ccEmaCol(), b[6]];
  a.push(b[7]);
  if (o.pnl) a.push(o.pnl);
  if (o.lvl) a.push(o.lvl);
  a.push({ h: 'Events (7d)', v: r => ((window._ccEv || {})[r.symbol] || []).map(e => e.date).sort()[0] || '9999', txt: true, w: 150, c: r => ccEventsCell(r.symbol, o.ex ? o.ex(r) : r.expiry, 7) }, o.action);
  return a; };
const ccV2Cols = () => [
  ccBaseCols(ccStockCell)[0], ccScoreCol(r => r.v2, true), ccBaseCols(ccStockCell)[1],
  { h: 'HA Signal', v: r => ((window._ccHa || {})[r.symbol] || {}).c || '', c: ccV2Sig, txt: true, ctr: true, w: 130 },
  ccEmaCol(),
  ccBaseCols(ccStockCell)[6], ccBaseCols(ccStockCell)[7],
  { h: 'Events (7d)', v: r => ((window._ccEv || {})[r.symbol] || []).map(e => e.date).sort()[0] || '9999', txt: true, w: 150, c: r => ccEventsCell(r.symbol, r.v2.expiry, 7) },
  { h: 'Action', v: r => ccV2Action(r), txt: true, nw: 200, c: r => `<b style="color:var(--${r.v2.blocks.length ? 'text-muted' : r.v2.side === 'CS' ? 'red' : 'green'})" title="${ndEsc(r.v2.structure + (r.v2.expiry ? ' · expiry ' + r.v2.expiry + ' (' + r.v2.dte + 'd)' : '') + (r.v2.cautions.length ? ' · ' + r.v2.cautions.join(', ') : ''))}">${ndEsc(ccV2Action(r))}</b>` },
];
function ccActRows(d, tierRows) {
  const have = new Set(tierRows.map(r => r.symbol));
  const v2on = (d.stocks || []).some(x => x.v2), v3on = (d.stocks || []).some(x => x.v3), al = (d.alerts || []).filter(a => !(a.type === 'New trade' && (have.has(a.symbol) || v3on)) && !(v2on && (a.type === 'Exit' || a.type === 'Near flip'))).slice().sort(ccAlertSort)
    .map(a => Object.assign({}, a, { kind: ccKind(a.type), ord: ccTypeOrd(a) }));
  // an unhedged short with HA against it is a risk, so it is listed in the Exit tab AND the Hedge tab (user, 2026-12-05); it leaves Exit once the hedge is open
  // New exit rule (user, 2026-12-06): close the CS when the close is back above its 50 EMA on a green candle, the BPS when it is back below on a red candle
  if (v3on) (d.stocks || []).forEach(x => { const vs = x.v3 && x.v3.vs, hc = x.ha_colour; if (vs == null || !hc) return;
    const seen = new Set(); (x.legs || []).filter(l => l.side === 'SHORT').forEach(l => { const t = l.type || l.opt_type, k = t + '|' + l.expiry; if (seen.has(k)) return; seen.add(k);
      if ((t === 'CE' && vs >= 0 && hc === 'green') || (t === 'PE' && vs < 0 && hc === 'red')) { const xc = x.v3.xc, ok = !!xc && xc.colour === (t === 'CE' ? 'green' : 'red'); al.push({ symbol: x.symbol, kind: 'exit', type: 'EMA exit', level: 'EXIT', ord: 0.1 + (ok ? 0 : 0.5) + (xc ? Math.max(xc.age, 0) / 1000 : 0.4), xcAge: xc ? xc.age : null, xcOk: ok, opt_type: t, expiry: l.expiry, strike: l.strike, concern: 'close is back ' + (t === 'CE' ? 'above' : 'below') + ' its 50 EMA on a ' + hc + ' candle', action: '' }); } }); });
  (d.stocks || []).forEach(x => { if (!x.spot || al.some(a => a.type === 'Spread profit' && a.symbol === x.symbol)) return; const gs = {}; (x.legs || []).forEach(l => { const t = l.type || l.opt_type, k = t + '|' + l.expiry; (gs[k] = gs[k] || { t, e: l.expiry, legs: [] }).legs.push(l); });
    Object.values(gs).forEach(g => { if (!g.legs.some(l => l.side === 'SHORT')) return; const m = ccSpCalc(x.symbol, g.t, g.e, g.legs, x.spot, x.iv, false); if (!m || !m.hot || !m.hedged) return; const sh = g.legs.filter(l => l.side === 'SHORT').map(l => l.strike);
      al.push({ symbol: x.symbol, kind: 'exit', type: 'Spread profit', level: 'EXIT', ord: 2.5 - (m.shortLeft || 0) / 100000, opt_type: g.t, expiry: g.e, strike: g.t === 'CE' ? Math.min(...sh) : Math.max(...sh), concern: 'Short leg has only Rs' + Math.round(m.shortLeft).toLocaleString('en-IN') + ' of open profit left' + (m.shortLeft < m.leftRs ? ' (under Rs' + m.leftRs + ')' : '') + (m.shortDecay != null && m.shortDecay >= m.decayThr ? ', ' + m.shortDecay + '% decayed (over ' + m.decayThr + '%)' : '') + (m.pct != null ? '; spread ' + m.pct + '% of max profit' : ''), action: '' }); }); });   // whole-spread profit over the alert level (user, 2026-12-07)
  if (v3on) al.filter(a => ['Near strike', 'No hedge', 'Partly hedged', 'Over-hedged', 'Leftover hedge'].includes(a.type)).forEach(a => al.push(Object.assign({}, a, { kind: 'exit', dupExit: true, ord: 0.6 })));   // Exit-tab filters (user, 2026-12-11): strike close to spot, no hedge, over hedge also listed here
  if (v3on) al.filter(a => a.type === 'Hedge signal' && !al.some(e => e.type === 'EMA exit' && e.symbol === a.symbol && e.opt_type === a.opt_type)).forEach(a => al.push(Object.assign({}, a, { kind: 'exit', dupExit: true, ord: 0.5 })));
  const enTier = tierRows.slice().sort(ccEntryPrioCmp)
    .map((r, i) => Object.assign({}, r, { kind: 'entry', type: 'Tier ' + r.tier, level: 'ENTER', ord: 100 + i }));   // default order = entry priority (clean, tier A first, IV percentile), see ccEntryClean
  const v2mode = (d.stocks || []).some(x => x.v2), enV2 = ccV2Rows(d), en = v2mode ? enV2 : enTier;   // Options Strategy V2 (phase 1, user 2026-12-03): the Entry tab is the V2 ranked list; the Supertrend tier list is the fallback when the engine has no V2 block
  // BPS re-sell prompt (user, 2026-11-23): the short put was bought back (GTT target / profit exit) but its long PE hedge is still held
  // and the Supertrend is still green = the stock is moving up, so a NEW short PE can be sold above the hedge
  const rs = [], stk = Object.fromEntries((d.stocks || []).map(x => [x.symbol, x]));
  if (v2mode) return al.concat(en);   // V2 mode: the Supertrend re-sell prompt is not part of the V2 list
  (d.alerts || []).filter(a => a.type === 'Leftover hedge' && a.opt_type === 'PE').forEach(a => {
    const s = stk[a.symbol];
    if (!s || s.colour !== 'green' || ccInBan(a.symbol)) return;
    if ((s.legs || []).some(l => (l.type || l.opt_type) === 'PE' && l.side === 'SHORT')) return;   // a short PE is open: nothing to re-sell
    rs.push({ symbol: a.symbol, kind: 'entry', type: 'Re-sell PE', level: 'ENTER', ord: 99, resell: true, desired: 'PUT_SPREAD', strike: a.strike, opt_type: 'PE', expiry: a.expiry,
      concern: `Long ${a.strike}PE (${a.qty} qty) is still held after the short put was closed; Supertrend is green, the stock is moving up`,
      action: 'Open a new PE sell above the long hedge' });
  });
  return al.concat(rs, en);
}
const ccIsResell = r => !!r.resell;
const ccIsTier = r => r.kind === 'entry' && r.tier != null;
// Decision table (user, 2026-11-30): the SAME six columns on every segment (Exit, Fix, Entry, Candle, All): Stock, IVP, Supertrend, HA, Open positions, Action.
// Candle colour per stock (engine fields ha_colour / ha_days / ha_prov_colour / ha_res / ha_sup) and the open structure (BPS = a short put with its long hedge, CS = a sold call spread).
window._ccHa = window._ccHa || {}; window._ccOpen = window._ccOpen || {};
const ccDash = '<span style="color:var(--text-muted)">—</span>';
const ccOpenOf = sym => (window._ccOpen || {})[sym] || '';
function ccOpenLabel(legs) {
  const sh = (legs || []).filter(l => l.side === 'SHORT'), pe = sh.some(l => (l.type || l.opt_type) === 'PE'), ce = sh.some(l => (l.type || l.opt_type) === 'CE');
  const hedged = (legs || []).some(l => l.side === 'LONG' && (l.type || l.opt_type) === 'PE');
  const bps = pe ? (hedged ? 'BPS' : 'Short put') : '';
  return pe && ce ? 'Both BPS & CS' : pe ? bps : ce ? 'CS' : (legs || []).length ? 'Long only' : '';
}
// A colour that flipped within the last 3 trading days gets an amber pill with its age (user, 2026-11-30): the picture is the colour, the pill says it is fresh.
const CC_FRESH_DAYS = 3;
// Age of a colour flip in sessions from TODAY (IST): `age` = sessions between the flip and the last completed bar, `bar` = that bar's date; if the last bar is before today's IST date the
// market has not closed today yet, so everything is one session older: flipped on the last bar = 'yesterday', on today's bar (after the close) = 'today'.
const ccTodayIST = () => { try { return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }); } catch (e) { return new Date().toISOString().slice(0, 10); } };
const ccAgo = (age, bar) => age == null ? null : age + (bar && String(bar).slice(0, 10) < ccTodayIST() ? 1 : 0);
const ccAgoTxt = n => n === 0 ? 'today' : n === 1 ? 'yesterday' : n + 'd ago';
const ccDot = (ago, c, tip, short) => {
  const dot = `<span class="cc-d ${c === 'green' ? 'g' : 'r'}"></span>`;
  return ago != null && ago <= CC_FRESH_DAYS ? `<span class="cc-fl" title="${ndEsc(tip)} · flipped ${ccAgoTxt(ago)}">${dot}<span class="cc-fl-n">${short ? 'F' : 'flipped'}</span></span>` : `<span title="${ndEsc(tip)}">${dot}</span>`;
};
const ccStCell = r => {
  const c = ccTrendOf(r.symbol); if (!c) return ccDash;
  const x = (window._ccSt || {})[r.symbol], edge = x && x.d <= 1.5;
  return ccDot(x ? ccAgo(x.fd, window._ccMkt) : null, c, `Supertrend ${c}` + (x ? ` · ${x.d.toFixed(1)}% to the flip line ${x.line}` : '')) + (edge ? ' <span style="color:var(--amber)" title="Within 1.5% of flipping: the colour is on a knife-edge">⚠</span>' : '');
};
const ccHaCell = r => {
  const h = (window._ccHa || {})[r.symbol]; if (!h) return ccDash;
  const lv = [h.res ? 'resistance ' + h.res : '', h.sup ? 'support ' + h.sup : ''].filter(Boolean).join(' · ');
  const prov = h.p && h.p !== h.c ? `<div style="font-size:10px;color:var(--amber);white-space:nowrap" title="Today's candle is still forming and is ${h.p} so far (provisional, the close counts)">today: ${h.p}</div>` : '';
  return ccDot(null, h.c, `Daily candle ${h.c} for ${h.d} day(s)` + (lv ? ' · ' + lv : '')) + prov;
};
// Crisp decision sentence for the Action column (user, 2026-11-30): 'Do X as <reason>', for example 'Open CS above 405 as candle flipped red', 'Close CS, open BPS as ST flipped green',
// 'Watch BPS as support 2641 is breached'. BPS = bull put spread, CS = a sold call, ST = Supertrend, HA = Candle.
function ccCrispAction(r) {
  const c = r.concern || ccAlertDetail(r) || '', a = r.action || '', m = re => re.exec(c), st = ccTrendOf(r.symbol), h = (window._ccHa || {})[r.symbol] || {};
  const haWord = h.c ? (h.d != null && ccAgo(h.d - 1, h.b) <= 3 ? `candle flipped ${h.c}` : `candle is ${h.c}`) : 'HA';
  let x;
  if (ccIsResell(r)) return `Sell new PE above ${r.strike} as short put closed`;
  if (ccIsTier(r)) {
    const bps = r.desired === 'PUT_SPREAD', ev = r.evs && r.evs.length ? r.evs[0].txt : '';
    if (ccInBan(r.symbol)) return 'Skip as stock is in F&O ban';
    if (r.lvl >= 3) return `Skip as ${ev ? ev.toLowerCase().replace(/^[✕⚠]\s*/, '') : 'an event is inside the close window'}`;
    if (ccCoolOff(r)) return 'Wait as a 3× stop just fired';
    return `Open ${bps ? 'BPS' : 'CS'} as ST flipped ${bps ? 'green' : 'red'} ${r.td === 0 ? 'today' : r.td + 'd ago'}`;
  }
  switch (r.type) {
    case 'HA red on put spread': {
      if (h.ss === 'broke') return `Watch BPS as support ${h.sup} is breached`;
      const y = /above ([\d.]+)/.exec(a);
      return `Open CS${y ? ' above ' + y[1] : ''} as ${h.rs === 'rejected' ? 'resistance ' + h.res + ' rejected' : haWord}`;
    }
    case 'HA green on call':
      if (h.rs === 'broke') return `Watch CS as resistance ${h.res} is broken`;
      return `Close CS as ${haWord}`;
    case 'Exit': { const o = (window._ccOF || {})[r.symbol] || {};   // open only the structure that is not already open (user, 2026-11-30: BPS already open, so just close the call)
      return st === 'green' ? `Close CS${o.ps ? '' : ', open BPS'} as ST flipped green` : `Close BPS${o.cs ? '' : ', open CS'} as ST flipped red`; }
    case 'Near flip': x = m(/is only ([\d.]+)% from turning (\w+)/); return x ? `Watch as ST is ${x[1]}% from flipping ${x[2]}` : 'Watch as ST is near a flip';
    case '3× premium': return 'Close now as premium hit 3× the sold price';
    case 'Near 3× stop': return 'Watch as premium nears the 3× stop';
    case 'Profit Exit': x = m(/decayed (\d+)%/); return `Buy back as premium decayed${x ? ' ' + x[1] + '%' : ''}`;
    case 'Spread profit': x = m(/only Rs([\d,]+) of open profit left/); const dy = m(/(\d+)% decayed/); return `Close both legs: the short leg has ${x ? 'only Rs' + x[1] : 'under Rs500'} of open profit left${dy ? ', ' + dy[1] + '% decayed' : ''}`;
    case 'HA exit': return r.opt_type === 'PE' ? 'Close the put spread as candle is red below its 50 EMA' : 'Close the call as candle is green above its 50 EMA';
    case 'Hedge signal': case 'Release signal': return r.action || r.type;
    case 'Level break': return r.opt_type === 'PE' ? 'Breakdown: close or move the short put (alert, not an automatic exit)' : 'Breakout: close or move the short call (alert, not an automatic exit)';
    case 'Spread 21 DTE': return 'Manage the spread: 21 days or less to expiry';
    case 'Spread 7 DTE': return 'Close or let the spread expire: 7 days or less';
    case 'Spread 2x loss': return 'Close both legs as the spread hit its 2× credit loss limit';
    case 'Beyond strike': return 'Close or roll as price is past the strike';
    case 'Call 2 strikes': return 'Close the call or buy a hedge call: price is within 2 strikes of it';
    case 'Through hedge': return 'Close as price is past the hedge';
    case 'Expiry risk': return `Close ${/today/i.test(a) ? 'today' : 'before expiry'} as it is in the money`;
    case 'Event close': x = m(/^(Results|Ex-dividend).*?(\d+)d away/i); return `Close ${/now/i.test(a) ? 'now' : 'before it'} as ${x ? x[1].toLowerCase() + ' in ' + x[2] + 'd' : 'an event is near'}`;
    case 'F&O ban': return 'Close as stock is in F&O ban';
    case 'Near strike': x = m(/([\d.]+)% from/); return `Watch as price is ${x ? x[1] + '% ' : ''}from the strike`;
    case 'No GTT placed': x = /Place GTT at ([\d.]+)/.exec(a); return `Place GTT${x ? ' at ' + x[1] : ''} as short has no stop`;
    case 'No stop placed': return 'Add a stop as short has none';
    case 'Invalid stop order': return /orphan/i.test(c) ? 'Cancel stop as it is orphaned' : 'Fix stop as qty or level is off';
    case 'Invalid GTT': x = /Re-set to ([\d.]+)/.exec(a); return /stale|no open position|no position/i.test(c) ? 'Delete GTT as contract is closed' : x ? `Re-set GTT to ${x[1]} as stop is off 3×` : 'Fix GTT as it is off-rule';
    case 'No hedge': case 'Partly hedged': x = m(/(\d+) of (\d+) qty uncovered/); return `Buy hedge as ${x ? x[1] + ' of ' + x[2] + ' qty' : 'part'} is uncovered`;
    case 'Over-hedged': return 'Sell the extra long as it hedges nothing';
    case 'Leftover hedge': return 'Sell or let expire as hedge has no short';
    default: return ccShortAlert(r)[1];
  }
}


// Candle hover chart (user, 2026-11-30): hover a stock symbol on any options table to see its last year (end of day) of plain daily candles with the latest HA resistance / support lines (no Supertrend line, user 2026-11-30).
// Data: <broker>-live/data/ha_chart.json (written by that broker's compute_covered_call.py), fetched once per workspace on the first hover.
window._ccChartData = window._ccChartData || {};
function ccChartLoad(id) {
  if (window._ccChartData[id]) return window._ccChartData[id];
  const url = ccUrlFor(id).replace('covered_call_signals.json', 'data/ha_chart.json');
  window._ccChartData[id] = url ? fetch(url + '?t=' + Date.now()).then(r => r.ok ? r.json() : null).catch(() => null) : Promise.resolve(null);
  return window._ccChartData[id];
}
function ccChartSvg(sym, b) {
  const W = Math.max(420, Math.min(1100, Math.round(window.innerWidth * 0.6))), H = Math.max(300, Math.min(640, Math.round(window.innerHeight * 0.62), Math.round(W * 0.56))),   /* smaller popover (user, 2026-12-13: too large on a small screen) */ ml = 8, mr = (((window._ccStrikes || {})[sym] || []).length ? 156 : 110), mt = 8, mb = 22, n = b.t.length, h = (window._ccHa || {})[sym] || {};
  const ema = []; b.c.forEach((c, i) => ema.push(i ? c * (2 / 52) + ema[i - 1] * (50 / 52) : c));   // 50-day EMA of the close (user, 2026-12-03)
  const lastC = b.c[n - 1], stk = ((window._ccStrikes || {})[sym] || []).filter(q => q.k != null), near10 = q => Math.abs(q.k / lastC - 1) <= 0.15;
  const lv = [h.res, h.sup].filter(v => v != null), vals = b.h.concat(b.l, lv, ema.slice(1), stk.filter(near10).map(q => q.k)), lo = Math.min(...vals), hi = Math.max(...vals), pad = (hi - lo) * 0.04;
  const y = v => mt + (H - mt - mb) * (1 - (v - (lo - pad)) / ((hi + pad) - (lo - pad))), step = (W - ml - mr) / n, x = i => ml + step * (i + 0.5), bw = Math.max(1, step * 0.72);
  const G = 'var(--green)', R = 'var(--red)', M = 'var(--text-muted)';
  let g = '';
  for (let k = 0; k <= 4; k++) { const v = lo + (hi - lo) * k / 4, yy = y(v); g += `<line x1="${ml}" x2="${W - mr}" y1="${yy}" y2="${yy}" stroke="var(--border)" stroke-width="0.5"/><text x="${W - mr + 4}" y="${yy + 3}" font-size="12" fill="${M}">${v >= 1000 ? v.toFixed(0) : v.toFixed(1)}</text>`; }
  let pm = null;
  for (let i = 0; i < n; i++) { const m = Math.floor(b.t[i] / 100) % 100; if (m !== pm) { if (pm !== null) g += `<text x="${x(i)}" y="${H - 6}" font-size="12" fill="${M}" text-anchor="middle">${['', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m]}</text>`; pm = m; } }
  for (let i = 0; i < n; i++) {
    const up = b.c[i] > b.o[i], col = up ? G : R, top = y(Math.max(b.o[i], b.c[i])), bot = y(Math.min(b.o[i], b.c[i]));
    g += `<line x1="${x(i)}" x2="${x(i)}" y1="${y(b.h[i])}" y2="${y(b.l[i])}" stroke="${col}" stroke-width="1"/><rect x="${x(i) - bw / 2}" y="${top}" width="${bw}" height="${Math.max(1, bot - top)}" fill="${col}"/>`;
  }
  g += `<polyline points="${ema.map((v, i) => x(i).toFixed(1) + ',' + y(v).toFixed(1)).join(' ')}" fill="none" stroke="var(--accent)" stroke-width="1.6"/>`;
  [[h.res, 'R', R], [h.sup, 'S', G]].forEach(([v, t, c]) => { if (v == null) return; g += `<line x1="${ml}" x2="${W - mr}" y1="${y(v)}" y2="${y(v)}" stroke="${c}" stroke-width="1" stroke-dasharray="5 4"/><text x="${W - mr + 4}" y="${y(v) + 3}" font-size="12" font-weight="700" fill="${c}">${t}</text>`; });
  // open positions (user, 2026-12-05): the short strikes as solid amber lines, the long (hedge) strikes dashed; a strike more than 15% from the price is pinned to the edge of the chart
  // open positions (user, 2026-12-16: 'the chart just shows the lines'): one line per leg and EXPIRY (label carries the expiry, later expiries are lighter), a tinted band between each sold strike and its hedge so a spread reads as one shape (red CS, green BPS), and a tag per spread with its result (% of max profit, or the P&L when there is no max profit to measure against)
  const seen = new Set(), exps = [...new Set(stk.map(q => q.e).filter(Boolean))].sort(), fx = e => e ? ndFmtDate(e).replace(/-\d{2}$/, '') : '', yc = k => y(Math.max(lo - pad, Math.min(hi + pad, k)));
  const mods = (() => { try { return ccSpModels(sym, 'both', false); } catch (e) { return []; } })();
  mods.forEach(m => { const sh = m.L.filter(l => l.side === 'SHORT'), lg = m.L.filter(l => l.side === 'LONG'); if (!sh.length || !lg.length) return;
    const s0 = m.type === 'PE' ? Math.max(...sh.map(l => l.k)) : Math.min(...sh.map(l => l.k)), cand = lg.map(l => l.k).filter(k => m.type === 'PE' ? k < s0 : k > s0); if (!cand.length) return;
    const l0 = m.type === 'PE' ? Math.max(...cand) : Math.min(...cand), y1 = yc(s0), y2 = yc(l0), call = m.type === 'CE';
    g += `<rect x="${ml}" y="${Math.min(y1, y2)}" width="${W - mr - ml}" height="${Math.max(1, Math.abs(y2 - y1))}" fill="${call ? R : G}" opacity="${exps.indexOf(m.expiry) > 0 ? 0.07 : 0.12}"/>`; });
  const lblY = []; const place = yy => { let v = yy; for (let t = 0; t < 12 && lblY.some(u => Math.abs(u - v) < 15); t++) v += 15; lblY.push(v); return v; };   // labels keep their line's height but are pushed down until they no longer overlap
  stk.slice().sort((p, q) => q.k - p.k).forEach((q, qi) => { const key = q.s + q.t + q.k + q.e; if (seen.has(key)) return; seen.add(key); const short = q.s === 'SHORT', later = exps.indexOf(q.e) > 0, inr = near10(q), yy = inr ? y(q.k) : (q.k > lastC ? mt + 6 + qi * 11 : H - mb - 6 - qi * 11), col = short ? 'var(--amber)' : 'var(--text-muted)', ex = exps.length > 1 ? ' · ' + fx(q.e) : '';
    g += `<line x1="${ml}" x2="${W - mr}" y1="${yy}" y2="${yy}" stroke="${col}" stroke-width="${short ? 2.6 : 1}" ${short ? '' : 'stroke-dasharray="2 3"'}${short && later ? ' opacity="0.6"' : ''}/>${(() => { const ly = place(yy); return (short ? `<rect x="${W - mr + 2}" y="${ly - 8}" width="${mr - 4}" height="16" rx="3" fill="var(--amber)"${later ? ' opacity="0.7"' : ''}/>` : '') + `<text x="${W - mr + 5}" y="${ly + 4}" font-size="12" font-weight="${short ? 700 : 400}" fill="${short ? '#111' : col}">${short ? 'Sold' : 'Long'} ${q.k}${q.t}${ex}${inr ? '' : (q.k > lastC ? ' ▲' : ' ▼')}</text>`; })()}`; });
  mods.slice(0, 3).forEach((m, i) => { const nm = m.hedged ? (m.type === 'PE' ? 'BPS' : 'CS') : (m.type === 'PE' ? 'Short put' : 'CS'), res = m.pct != null ? (m.pct >= 0 ? '+' : '−') + Math.abs(m.pct) + (m.hedged ? '% of max' : '% of premium') : 'open ' + (m.pnl >= 0 ? '+' : '−') + '₹' + Math.abs(Math.round(m.pnl)).toLocaleString('en-IN'), tx = `${nm} ${fx(m.expiry)} · ${res}`, w = Math.round(tx.length * 6.6 + 14), c = m.pnl >= 0 ? G : R, yy = mt + 4 + i * 22;
    g += `<rect x="${ml + 6}" y="${yy}" width="${w}" height="18" rx="4" fill="var(--surface)" stroke="${c}" stroke-width="1.2" opacity="0.95"/><text x="${ml + 13}" y="${yy + 13}" font-size="12" font-weight="700" fill="${c}">${tx}</text>`; });
  // clean-candle signal bars: CS (red ▼ above the bar), BPS (green ▲ below it), H = hedge signal, R = release signal
  ((window._ccSigBars || {})[sym] || []).forEach(m => { const i = b.t.indexOf(+String(m.d).replace(/-/g, '')); if (i < 0) return;
    if (m.m === 'CS') g += `<text x="${x(i)}" y="${y(b.h[i]) - 4}" font-size="12" text-anchor="middle" fill="${R}">▼</text>`;
    else if (m.m === 'BPS') g += `<text x="${x(i)}" y="${y(b.l[i]) + 12}" font-size="12" text-anchor="middle" fill="${G}">▲</text>`;
    else g += `<circle cx="${x(i)}" cy="${y(b.h[i]) - 10}" r="7" fill="var(--amber)"/><text x="${x(i)}" y="${y(b.h[i]) - 6}" font-size="11" font-weight="700" text-anchor="middle" fill="#fff">${m.m}</text>`; });
  return `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">${g}</svg>`;
}
(function ccChartInit() {
  let pop = null, timer = null, shown = null;
  const el = () => pop || (pop = Object.assign(document.body.appendChild(document.createElement('div')), { className: 'cc-hapop' }));
  const hide = () => { clearTimeout(timer); shown = null; if (pop) pop.style.display = 'none'; };
  document.addEventListener('mouseover', e => {
    const t = e.target && e.target.closest ? e.target.closest('b.stk') : null;
    if (!t || !t.closest('[id^="cc-tb-"]') || t.classList.contains('icx-hv')) return;   // a name carrying icx-hv has the close + 50-day EMA popup of js/14-ic-dash.js instead (IC Dividends, user 2026-12-31)
    const sym = t.textContent.trim(), id = WS.id; if (shown === sym) return;
    clearTimeout(timer);
    timer = setTimeout(() => ccChartLoad(id).then(j => {
      const b = j && j.bars && j.bars[sym]; if (!b || !t.isConnected) return;
      if (b.i != null) b.t = j.t.slice(b.i, b.i + b.o.length);   // dates are stored once for all stocks
      const h = (window._ccHa || {})[sym] || {}, p = el();
      p.innerHTML = `<div class="hd"><b>${ndEsc(sym)}</b><span>Daily candles · last ${b.t.length} sessions · <b style="color:var(--accent)">50 EMA ${(() => { const v = b.c.reduce((e, c, i) => i ? c * (2 / 22) + e * (20 / 22) : c, 0), f = z => z >= 1000 ? Math.round(z) : z.toFixed(1), c = b.c[b.c.length - 1], pc = (c / v - 1) * 100; return f(v) + '</b> · close ' + f(c) + ' <b style="color:var(--' + (pc >= 0 ? 'green' : 'red') + ')">' + (pc >= 0 ? '▲ +' : '▼ −') + Math.abs(pc).toFixed(1) + '% ' + (pc >= 0 ? 'above' : 'below') + ' EMA'; })()}</b></span><span style="color:var(--${h.c === 'green' ? 'green' : 'red'})">HA ${h.c || ''}</span><span style="color:var(--text-muted)">end of day, as of ${String(b.t[b.t.length - 1]).replace(/(\d\d)(\d\d)(\d\d)/, '20$1-$2-$3')}</span></div>` + ccChartSvg(sym, b);
      p.style.display = 'block'; shown = sym;
      const r = t.getBoundingClientRect(), pw = p.offsetWidth, ph = p.offsetHeight;
      p.style.left = Math.max(8, Math.min(window.innerWidth - pw - 8, r.right + 12)) + 'px';
      p.style.top = Math.max(8, Math.min(window.innerHeight - ph - 8, r.top - 20)) + 'px';
    }), 180);
  });
  document.addEventListener('mouseout', e => { const t = e.target && e.target.closest ? e.target.closest('b.stk') : null; if (t) hide(); });
  document.addEventListener('scroll', hide, true);
})();
// Swing Trading hover chart (user, 2026-12-07: 'in swing trading we do not have chart hover ... normal candle, supertrend, 52 week high, in entry, exit, open etc').
// Hover a stock name on any Swing Trading table (Exit now, Entry signals, Add-on eligible, Open positions, Orders at next open) to see its last 252 sessions of PLAIN daily candles, the Supertrend(10,3) line
// (green under the price, red over it) and the rolling 252-session closing high; an open position also shows its cost (WAC) and its entry bar. Data: <broker>-live/data/swing_chart.json (swing_chart.py), end of day, no hover on touch screens.
window._swcData = window._swcData || {};
function swcLoad(id) {
  if (window._swcData[id]) return window._swcData[id];
  const url = (WORKSPACES[id] || {}).swingChartUrl;
  window._swcData[id] = url ? fetch(url + '?t=' + Date.now()).then(r => r.ok ? r.json() : null).catch(() => null) : Promise.resolve(null);
  return window._swcData[id];
}
function swcSvg(sym, b, pos) {
  const W = Math.max(420, Math.min(1100, Math.round(window.innerWidth * 0.6))), H = Math.max(300, Math.min(640, Math.round(window.innerHeight * 0.62), Math.round(W * 0.5))), ml = 8, mr = 96, mt = 8, mb = 22, n = b.t.length;
  const f = z => z >= 1000 ? Math.round(z).toLocaleString('en-IN') : z >= 100 ? z.toFixed(1) : z.toFixed(2), G = 'var(--green)', R = 'var(--red)', M = 'var(--text-muted)';
  const cost = pos && pos.avgCost > 0 ? pos.avgCost : null, ent = pos && pos.entryDate ? +String(pos.entryDate).replace(/-/g, '').slice(2) : null;
  const vals = b.h.concat(b.l, b.st, b.hh.slice(1), cost != null ? [cost] : []), lo = Math.min(...vals), hi = Math.max(...vals), pad = (hi - lo) * 0.04;
  const y = v => mt + (H - mt - mb) * (1 - (v - (lo - pad)) / ((hi + pad) - (lo - pad))), step = (W - ml - mr) / n, x = i => ml + step * (i + 0.5), bw = Math.max(1, step * 0.72);
  let g = '';
  for (let k = 0; k <= 4; k++) { const v = lo + (hi - lo) * k / 4, yy = y(v); g += `<line x1="${ml}" x2="${W - mr}" y1="${yy}" y2="${yy}" stroke="var(--border)" stroke-width="0.5"/><text x="${W - mr + 4}" y="${yy + 3}" font-size="12" fill="${M}">${f(v)}</text>`; }
  let pm = null;
  for (let i = 0; i < n; i++) { const m = Math.floor(b.t[i] / 100) % 100; if (m !== pm) { if (pm !== null) g += `<text x="${x(i)}" y="${H - 6}" font-size="12" fill="${M}" text-anchor="middle">${['', 'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][m]}</text>`; pm = m; } }
  // 252-session closing high (dashed amber step line)
  g += `<polyline points="${b.hh.map((v, i) => x(i).toFixed(1) + ',' + y(v).toFixed(1)).join(' ')}" fill="none" stroke="var(--amber)" stroke-width="1.3" stroke-dasharray="5 3"/>`;
  for (let i = 0; i < n; i++) {
    const up = b.c[i] >= b.o[i], col = up ? G : R, top = y(Math.max(b.o[i], b.c[i])), bot = y(Math.min(b.o[i], b.c[i]));
    g += `<line x1="${x(i)}" x2="${x(i)}" y1="${y(b.h[i])}" y2="${y(b.l[i])}" stroke="${col}" stroke-width="1"/><rect x="${x(i) - bw / 2}" y="${top}" width="${bw}" height="${Math.max(1, bot - top)}" fill="${col}"/>`;
  }
  // Supertrend line: one run per colour, broken at each flip (like the chart reference)
  let run = [], dir = null;
  const flush = () => { if (run.length > 1) g += `<polyline points="${run.join(' ')}" fill="none" stroke="${dir === '1' ? G : R}" stroke-width="2"/>`; else if (run.length === 1) { const [px, py] = run[0].split(',').map(Number); g += `<line x1="${px - step * 0.7}" x2="${px + step * 0.7}" y1="${py}" y2="${py}" stroke="${dir === '1' ? G : R}" stroke-width="2.5"/>`; } run = []; };
  for (let i = 0; i < n; i++) { const d = b.d[i]; if (d !== dir) { flush(); dir = d; } run.push(x(i).toFixed(1) + ',' + y(b.st[i]).toFixed(1)); }
  flush();
  for (let i = Math.max(1, n - 6); i < n; i++) if (b.d[i] !== b.d[i - 1]) {   // a flip in the last 6 sessions: connect the old line to the new one and say so (a one-bar red run is otherwise easy to miss)
    const c2 = b.d[i] === '1' ? G : R, lab = b.d[i] === '1' ? 'flipped GREEN' : 'flipped RED', ty = y(b.st[i]);
    g += `<line x1="${x(i - 1)}" x2="${x(i)}" y1="${y(b.st[i - 1])}" y2="${ty}" stroke="${c2}" stroke-width="1.3" stroke-dasharray="3 3"/><text x="${x(i) - 6}" y="${ty + (b.d[i] === '1' ? 18 : -22)}" font-size="12" font-weight="700" text-anchor="end" fill="${c2}">${lab} ${String(b.t[i]).slice(4)}/${String(b.t[i]).slice(2, 4)}</text>`;
  }
  const last = n - 1, tags = [{ v: b.hh[last], t: '52w ' + f(b.hh[last]), c: 'var(--amber)' }, { v: b.st[last], t: 'ST ' + f(b.st[last]), c: b.d[last] === '1' ? G : R }];
  if (cost != null) tags.push({ v: cost, t: 'Cost ' + f(cost), c: 'var(--text-secondary)' });
  tags.sort((p, q) => y(p.v) - y(q.v)); let prevY = -99;   // right-edge tags: keep them 14px apart so none hides another
  tags.forEach(q => { const yy = Math.max(y(q.v), prevY + 14); prevY = yy; g += `<line x1="${W - mr - 6}" x2="${W - mr}" y1="${y(q.v)}" y2="${y(q.v)}" stroke="${q.c}" stroke-width="1.5"/><text x="${W - mr + 4}" y="${yy + 4}" font-size="11" font-weight="700" fill="${q.c}">${q.t}</text>`; });
  if (cost != null) g += `<line x1="${ml}" x2="${W - mr}" y1="${y(cost)}" y2="${y(cost)}" stroke="var(--text-secondary)" stroke-width="1" stroke-dasharray="2 3"/>`;
  if (ent != null) { const i = b.t.indexOf(ent); if (i >= 0) g += `<text x="${x(i)}" y="${y(b.l[i]) + 13}" font-size="13" text-anchor="middle" fill="var(--accent)">▲</text><text x="${x(i)}" y="${y(b.l[i]) + 25}" font-size="10" text-anchor="middle" fill="var(--accent)">entry</text>`; }
  return `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">${g}</svg>`;
}
(function swcInit() {
  let pop = null, timer = null, shown = null;
  const el = () => pop || (pop = Object.assign(document.body.appendChild(document.createElement('div')), { className: 'cc-hapop' }));
  const hide = () => { clearTimeout(timer); shown = null; if (pop) pop.style.display = 'none'; };
  const SEL = '#nd-live-exit-table, #nd-live-entry-table, #nd-live-addon-table, #nd-live-pos-table, #nd-live-orders-table';
  document.addEventListener('mouseover', e => {
    const t = e.target && e.target.closest ? e.target.closest('td.stock-name') : null;
    if (!t || !t.closest(SEL)) return;
    const sym = t.textContent.trim(), id = WS.id; if (shown === sym) return;
    clearTimeout(timer);
    timer = setTimeout(() => swcLoad(id).then(j => {
      const b = j && j.bars && j.bars[sym]; if (!b || !t.isConnected) return;
      if (b.i != null) b.t = j.t.slice(b.i, b.i + b.c.length);   // dates are stored once for all stocks
      const d = ndLiveData(), pos = d && (d.positions || []).find(q => q.symbol === sym), n = b.t.length, c = b.c[n - 1], hh = b.hh[n - 1], up = b.d[n - 1] === '1';
      let k = n - 1; while (k > 0 && b.d[k - 1] === b.d[n - 1]) k--;
      const since = n - k, fp = z => z >= 1000 ? Math.round(z).toLocaleString('en-IN') : z.toFixed(1), pct = (c / hh - 1) * 100, p = el();
      p.innerHTML = `<div class="hd"><b>${ndEsc(sym)}</b><span>Daily candles · last ${n} sessions</span><span style="color:var(--${up ? 'green' : 'red'})"><b>Supertrend ${up ? 'green' : 'red'}</b> ${since} sessions · line ${fp(b.st[n - 1])}</span><span style="color:var(--amber)"><b>52w closing high ${fp(hh)}</b> · close ${fp(c)} (${pct >= -0.05 ? 'at the high' : pct.toFixed(1) + '%'})</span>${pos ? `<span style="color:var(--text-secondary)">cost ${fp(pos.avgCost)} · P&amp;L <b style="color:var(--${pos.plPct >= 0 ? 'green' : 'red'})">${pos.plPct >= 0 ? '+' : ''}${(+pos.plPct).toFixed(1)}%</b></span>` : ''}<span style="color:var(--text-muted)">end of day, as of ${String(b.t[n - 1]).replace(/(\d\d)(\d\d)(\d\d)/, '20$1-$2-$3')}</span></div>` + swcSvg(sym, b, pos);
      p.style.display = 'block'; shown = sym;
      const r = t.getBoundingClientRect(), pr = p.getBoundingClientRect(), pw = pr.width, ph = pr.height, vw = document.documentElement.clientWidth || window.innerWidth;
      p.style.left = Math.max(8, Math.min(vw - pw - 8, r.right + 12)) + 'px';
      p.style.top = Math.max(8, Math.min(window.innerHeight - ph - 8, r.top - 20)) + 'px';
    }), 180);
  });
  document.addEventListener('mouseout', e => { const t = e.target && e.target.closest ? e.target.closest('td.stock-name') : null; if (t) hide(); });
  document.addEventListener('scroll', hide, true);
})();
// BPS / CS columns (user, 2026-11-30): 'Yes' or blank from the open positions, no strikes. Stock rows read window._ccOF (built in ccActionsBox), trade rows (Open positions) read their own legs.
const ccOF = r => r.shorts_n != null ? { ps: r.type === 'PE' && r.shorts_n > 0, cs: r.type === 'CE' && r.shorts_n > 0, psPnl: r.type === 'PE' ? r.shortPnl : 0, csPnl: r.type === 'CE' ? r.shortPnl : 0, hedged: r.type !== 'PE' || !/^Short put/.test(r.label) } : ((window._ccOF || {})[r.symbol] || {});
function ccBuildOF(d) {
  window._ccRules = d.rules || {}; window._ccIv = Object.fromEntries((d.stocks || []).filter(x => x.iv != null).map(x => [x.symbol, x.iv])); window._ccSpAt = Date.now();   // option payoff hover and spread profit alert (user, 2026-12-07)
  window._ccHW = Object.fromEntries((d.stocks || []).filter(x => x.hedge_window).map(x => [x.symbol, x.hedge_window]));   // engine field hedge_window
  window._ccPat = Object.fromEntries((d.stocks || []).map(x => [x.symbol, { dt: x.pat && x.pat.dt, db: x.pat && x.pat.db, rsi: x.rsi, rs: x.ha_res_state, ss: x.ha_sup_state, res: x.ha_res, sup: x.ha_sup, xc: x.v3 && x.v3.xc }]));   // double top / bottom (engine `pat`) and RSI(14) for the Setup column and filters (user, 2026-12-12)
  window._ccSetup = Object.fromEntries((d.stocks || []).filter(x => x.ha_setup).map(x => [x.symbol, x.ha_setup]));   // engine field ha_setup (user, 2026-12-01: clean flip at support / resistance, information only)

  window._ccOF = Object.fromEntries((d.stocks || []).filter(x => (x.legs || []).length).map(x => {
    const sh = (x.legs || []).filter(l => l.side === 'SHORT'), ty = l => l.type || l.opt_type, pe = sh.filter(l => ty(l) === 'PE'), ce = sh.filter(l => ty(l) === 'CE'), sum = a => a.reduce((t, l) => t + (l.pnl_rs || 0), 0);
    return [x.symbol, { ps: pe.length > 0, cs: ce.length > 0, psPnl: sum(pe), csPnl: sum(ce), hedged: (x.legs || []).some(l => l.side === 'LONG' && ty(l) === 'PE') }];
  }));
}
// Position merged into the BPS / CS columns (user, 2026-12-12: 'why a separate Position column'): the structure an alert row is about is marked (amber underline, bold) and its hover gives strike, expiry, days left and hedge.
const ccOpMark = (r, type, yes) => { if (!yes) return ''; const base = ccOpCell(r.symbol, type, 'Yes'); if (r.strike == null || r.opt_type !== type) return base;
  const lg = ccLegsOf(r.symbol, r.opt_type, r.expiry).filter(l => l.side === 'LONG'), n = ccDte(r.expiry);
  return `<span style="border-bottom:2px solid var(--amber);padding-bottom:1px;font-weight:700;white-space:nowrap" title="${ndEsc('This alert is on the ' + ccStrike(r.strike) + r.opt_type + (r.expiry ? ', expiry ' + ndFmtDate(r.expiry) : '') + (n != null ? ' (' + n + 'd left)' : '') + (lg.length ? ', hedge ' + lg.map(l => ccStrike(l.strike)).join(' + ') : ', no hedge'))}">${base}</span>`; };
const ccOpenCols = () => [{ h: 'BPS', v: r => ccOF(r).ps ? 1 : 0, ctr: true, w: 64, c: r => ccOpMark(r, 'PE', ccOF(r).ps) }, { h: 'CS', v: r => ccOF(r).cs ? 1 : 0, ctr: true, w: 64, c: r => ccOpMark(r, 'CE', ccOF(r).cs) }];
// Rule column with the specific trigger (user, 2026-12-12): event name and date, strike distance, premium multiple, days to expiry, hedge state
const ccRuleTxt = r => { const ev = ccNextEv(r.symbol), t = ccShortAlert(r)[0];
  switch (r.type) {
    case 'EMA exit': return ccExitRuleLbl(r);
    case 'Event close': return ev ? 'Event: ' + ev : (t || 'Event');
    case 'Gap': { const g = r.gap_pct; return 'Gap ' + (g > 0 ? 'up ' : 'down ') + Math.abs(g).toFixed(1) + '% vs short ' + (r.opt_type === 'CE' ? 'call' : 'put'); }
    case 'Hedge signal': return 'No hedge: clean ' + (r.opt_type === 'CE' ? 'green above' : 'red below') + ' 50 EMA';
    case 'Spread profit': { const x = /only Rs([\d,]+) of open profit left/.exec(r.concern || ''); return x ? 'Short has Rs' + x[1] + ' left' : 'Spread profit'; }
    case 'Near strike': case 'Beyond strike': case 'Call 2 strikes': case '3× premium': case 'Near 3× stop': case 'Spread 2x loss': case 'Expiry risk': case 'Partly hedged': case 'No hedge': case 'Over-hedged': return t || ccExitRuleLbl(r);
    default: return ccExitRuleLbl(r) === r.type && t ? t : ccExitRuleLbl(r); } };
const ccBpsCell = r => { const o = ccOF(r); return o.ps ? ccOpCell(r.symbol, 'PE', 'Yes') : ''; };
const ccCsCell = r => ccOF(r).cs ? ccOpCell(r.symbol, 'CE', 'Yes') : '';
// Option payoff hover (user, 2026-12-07): hover BPS / CS / Both in any Options table to see the payoff of that structure.
// Expiry payoff is exact (legs: strike, side, qty, average). The 'today' curve is Black-Scholes at the stock's stored IV, shifted so it passes through the P&L the page already shows. Information only.
const CC_SP_ALERT = 75;   // % of max profit captured by a hedged spread that raises the book-profit alert (rule key spread_profit_alert_pct)
const CC_SP_LEFT_RS = 500;   // hedged spread: book profit when the SHORT leg has less than this many rupees of open profit left (its premium x qty); user 2026-12-18, replaces the 75%-of-spread rule (rule key spread_short_left_rs)
const ccSpLeftRs = () => (window._ccRules || {}).spread_short_left_rs ?? CC_SP_LEFT_RS;
const CC_SP_DECAY = 90;   // hedged spread: also book profit when the SHORT leg has decayed this % or more of the premium sold (user, 2026-12-23: 'also have short position decayed more than 90%'; rule key spread_short_decay_pct)
const ccSpDecay = () => (window._ccRules || {}).spread_short_decay_pct ?? CC_SP_DECAY;
const ccSpThr = hedged => hedged ? ((window._ccRules || {}).spread_profit_alert_pct ?? CC_SP_ALERT) : ((window._ccRules || {}).profit_exit_decay_pct ?? 70);
function ccNcdf(x) { const t = 1 / (1 + 0.2316419 * Math.abs(x)), d = 0.3989423 * Math.exp(-x * x / 2), p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return x > 0 ? 1 - p : p; }
function ccBsPx(S, K, T, s, call) { if (T <= 0 || s <= 0) return Math.max(call ? S - K : K - S, 0); const d1 = (Math.log(S / K) + 0.5 * s * s * T) / (s * Math.sqrt(T)), d2 = d1 - s * Math.sqrt(T); return call ? S * ccNcdf(d1) - K * ccNcdf(d2) : K * ccNcdf(-d2) - S * ccNcdf(-d1); }
function ccGroupsOf(sym) { const m = {}; ((window._ccLegs || {})[sym] || []).forEach(l => { const t = l.type || l.opt_type, k = t + '|' + l.expiry; (m[k] = m[k] || { type: t, expiry: l.expiry, legs: [] }).legs.push(l); }); return Object.values(m).filter(g => g.legs.some(l => l.side === 'SHORT')).sort((a, b) => a.expiry < b.expiry ? -1 : 1); }
// legs = rows of ONE stock, one option type, one expiry. full = also build the curve points (popover), otherwise only the numbers the tables need.
function ccSpCalc(sym, type, expiry, legs, S, ivPct, full) {
  if (!legs || !legs.length) return null;
  const call = type === 'CE', L = legs.map(l => ({ k: l.strike, sg: l.side === 'LONG' ? 1 : -1, px: ccPxO(l), last: l.ltp ?? l.avg ?? 0, q: l.qty || 0, pnl: ccPnlO(l), side: l.side, hasLtp: l.ltp != null }));
  const pay = x => L.reduce((a, l) => a + l.sg * (Math.max(call ? x - l.k : l.k - x, 0) - l.px) * l.q, 0);
  const ks = L.map(l => l.k), slope = call ? L.reduce((a, l) => a + l.sg * l.q, 0) : 0;
  const crit = [0].concat(ks).map(pay); let maxP = Math.max(...crit), maxL = Math.min(...crit);
  if (slope < 0) maxL = -Infinity; if (slope > 0) maxP = Infinity;
  const pnl = L.reduce((a, l) => a + l.pnl, 0), hedged = L.some(l => l.side === 'LONG'), pct = isFinite(maxP) && maxP > 0 ? Math.round(pnl / maxP * 100) : null, thr = ccSpThr(hedged);
  const SH = L.filter(l => l.side === 'SHORT'), shortLeft = SH.length && SH.every(l => l.hasLtp) ? SH.reduce((a, l) => a + l.last * l.q, 0) : null, shortPnl = SH.reduce((a, l) => a + l.pnl, 0), leftRs = ccSpLeftRs(), soldRs = SH.reduce((a, l) => a + l.px * l.q, 0), shortDecay = shortLeft != null && soldRs > 0 ? Math.round((1 - shortLeft / soldRs) * 100) : null, decayThr = ccSpDecay();   // open profit still on the short side = its premium x qty; alert only once the short has actually earned something
  const hot = hedged ? (shortLeft != null && shortPnl > 0 && (shortLeft < leftRs || (shortDecay != null && shortDecay >= decayThr))) : (pct != null && pct >= thr);   // under Rs500 left OR short decayed 90%+ (user, 2026-12-23)
  const dte = ccDte(expiry), out = { sym, type, expiry, dte, L, pay, pnl, maxP, maxL, pct, thr, hedged, hot, shortLeft, shortPnl, leftRs, shortDecay, decayThr, S, iv: ivPct };
  if (!full) return out;
  const T = Math.max(dte == null ? 1 : dte, 0.5) / 365, sg = ivPct ? ivPct / 100 : null, sd = sg ? S * sg * Math.sqrt(T) : S * 0.06;
  let lo = Math.max(0.01, Math.min(S - 2.3 * sd, Math.min(...ks) * 0.96)), hi = Math.max(S + 2.3 * sd, Math.max(...ks) * 1.04);
  const n = 140, xs = Array.from({ length: n + 1 }, (_, i) => lo + (hi - lo) * i / n), ys = xs.map(pay);
  let cur = null; if (sg) { const m0 = L.reduce((a, l) => a + l.sg * (ccBsPx(S, l.k, T, sg, call) - l.px) * l.q, 0), off = pnl - m0; cur = xs.map(x => L.reduce((a, l) => a + l.sg * (ccBsPx(x, l.k, T, sg, call) - l.px) * l.q, 0) + off); }
  const be = []; for (let i = 1; i <= n; i++) if ((ys[i - 1] < 0) !== (ys[i] < 0) && ys[i] !== ys[i - 1]) be.push(xs[i - 1] + (xs[i] - xs[i - 1]) * (0 - ys[i - 1]) / (ys[i] - ys[i - 1]));
  let pop = null; if (sg) { const s2 = sg * Math.sqrt(T), mu = -0.5 * s2 * s2, m = 400; let a = 0; for (let i = 0; i < m; i++) { const z = -4 + 8 * (i + 0.5) / m, x = S * Math.exp(mu + s2 * z); if (pay(x) > 0) a += Math.exp(-z * z / 2) * (8 / m) / Math.sqrt(2 * Math.PI); } pop = Math.round(a * 100); }
  return Object.assign(out, { lo, hi, xs, ys, cur, be, pop, sd, T, sg });
}
const _ccSpCache = {};
function ccSpModel(sym, type, full, idx) { const ha = (window._ccHa || {})[sym] || {}, iv = (window._ccIv || {})[sym], g = ccGroupsOf(sym).filter(x => x.type === type)[idx || 0]; if (!g || !ha.px) return null; const k = sym + type + g.expiry + (full ? 'f' : ''); if (_ccSpCache[k] && _ccSpCache[k].at === window._ccSpAt) return _ccSpCache[k].m; const m = ccSpCalc(sym, type, g.expiry, g.legs, ha.px, iv, full); _ccSpCache[k] = { at: window._ccSpAt, m }; return m; }
// One payoff panel per expiry, nearest first, at most 3 (user, 2026-12-16: 'i have spreads open for different expiries').
const ccSpModels = (sym, type, full) => { const ts = type === 'both' ? ['PE', 'CE'] : [type], out = []; ts.forEach(t => { const n = ccGroupsOf(sym).filter(x => x.type === t).length; for (let i = 0; i < n; i++) { const m = ccSpModel(sym, t, full, i); if (m) out.push(m); } }); return out.sort((a, b) => (a.expiry < b.expiry ? -1 : a.expiry > b.expiry ? 1 : 0)).slice(0, 3); };
const ccOpCell = (sym, type, label) => { const ms = ccSpModels(sym, type, false), hot = ms.some(m => m.hot && m.hedged), ne = new Set(ms.map(m => m.type + m.expiry)).size; return `<b class="cc-op${hot ? ' hot' : ''}" data-s="${ndEsc(sym)}" data-t="${type}"${ne > 1 ? ` title="${ne} expiries: hover shows one payoff graph per expiry"` : ''}>${label}${ne > 1 ? ` <small style="font-weight:500">×${ne}</small>` : ''}</b>`; };
function ccOpSvg(m) {
  const W = 760, H = 400, ml = 56, mr = 12, ha = (window._ccHa || {})[m.sym] || {}, call = m.type === 'CE', G = 'var(--green)', R = 'var(--red)', MU = 'var(--text-muted)', V = '#a78bfa', A = 'var(--amber)';
  // strike labels (user, 2026-12-09: 'BOUGHT 1000PE / SOLD 1000PE overlap and are not legible'): short 'Sold 1000' / 'Bought 980' pills in a band above the plot, packed into as many rows as needed so no two pills overlap
  const lblX = x => ml + (x - m.lo) / (m.hi - m.lo) * (W - ml - mr), rowEnd = [], lab = m.L.slice().sort((p, q) => p.k - q.k).map(l => { const x = lblX(l.k); if (!(x > ml && x < W - mr)) return null; const sold = l.side === 'SHORT', pc = (l.k / m.S - 1) * 100, tx = (sold ? 'Sold ' : 'Bought ') + l.k + ' (' + (pc >= 0 ? '+' : '') + pc.toFixed(1) + '%)', w = Math.round(tx.length * 7.4 + 14), lx = Math.max(ml, Math.min(W - mr - w, x - w / 2)); let r = 0; while (rowEnd[r] != null && lx < rowEnd[r] + 4) r++; rowEnd[r] = lx + w; return { l, x, sold, tx, w, lx, r }; }).filter(Boolean);
  const mt = 20 + (rowEnd.length ? rowEnd.length * 20 + 4 : 0), mb = 30;
  const all = m.ys.concat(m.cur || []), mx = Math.max(...all), mn = Math.min(...all), pad = (mx - mn) * 0.12 || 1, y0 = mn - pad, y1 = mx + pad;
  const X = x => ml + (x - m.lo) / (m.hi - m.lo) * (W - ml - mr), Y = v => mt + (1 - (v - y0) / (y1 - y0)) * (H - mt - mb), z = Y(0), f = v => Math.round(v).toLocaleString('en-IN');
  let g = '';
  if (m.sg) [-2, -1, 1, 2].forEach(k => { const x = m.S + k * m.sd; if (x > m.lo && x < m.hi) g += `<line x1="${X(x)}" x2="${X(x)}" y1="${mt}" y2="${H - mb}" stroke="var(--border)" stroke-dasharray="2 4"/><text x="${X(x)}" y="${mt - 4}" font-size="11" fill="${MU}" text-anchor="middle">${k > 0 ? '+' : '−'}${Math.abs(k)}SD</text>`; });
  let pg = `M${X(m.lo)} ${z}`, pr = pg; m.xs.forEach((x, i) => { pg += `L${X(x)} ${Y(Math.max(m.ys[i], 0))}`; pr += `L${X(x)} ${Y(Math.min(m.ys[i], 0))}`; }); pg += `L${X(m.hi)} ${z}Z`; pr += `L${X(m.hi)} ${z}Z`;
  g += `<path d="${pg}" fill="rgba(46,204,113,.16)"/><path d="${pr}" fill="rgba(239,83,80,.16)"/><line x1="${ml}" x2="${W - mr}" y1="${z}" y2="${z}" stroke="var(--border)"/>`;
  // HA levels: the relevant one is violet (CS looks at resistance, BPS at support), the other one is thin grey (user, 2026-12-07)
  const rel = call ? ha.res : ha.sup, oth = call ? ha.sup : ha.res, sh = m.L.filter(l => l.side === 'SHORT').map(l => l.k), sk = sh.length ? (call ? Math.min(...sh) : Math.max(...sh)) : null;
  if (oth != null && oth > m.lo && oth < m.hi) g += `<line x1="${X(oth)}" x2="${X(oth)}" y1="${mt}" y2="${H - mb}" stroke="${MU}" stroke-dasharray="1 4" opacity=".7"/><text x="${X(oth) + 3}" y="${mt + 10}" font-size="11" fill="${MU}">${call ? 'S' : 'R'} ${oth}</text>`;
  let relTxt = '', relOk = null;
  if (rel != null && sk != null) { const gap = call ? (sk / rel - 1) * 100 : (rel / sk - 1) * 100; relOk = gap >= 0; relTxt = `${call ? 'R' : 'S'} ${rel} · short ${sk} is ${Math.abs(gap).toFixed(1)}% ${relOk ? 'beyond' : 'inside'}`;
    if (rel > m.lo && rel < m.hi) g += `<line x1="${X(rel)}" x2="${X(rel)}" y1="${mt}" y2="${H - mb}" stroke="${V}" stroke-width="2" stroke-dasharray="6 3"/><text x="${Math.min(X(rel) + 4, W - 190)}" y="${mt + 10}" font-size="12" font-weight="700" fill="${relOk ? V : A}">${call ? 'R' : 'S'} ${rel}</text>`; }
  if (m.cur) g += `<polyline fill="none" stroke="var(--accent)" stroke-width="2" points="${m.xs.map((x, i) => X(x).toFixed(1) + ',' + Y(m.cur[i]).toFixed(1)).join(' ')}"/>`;
  g += `<polyline fill="none" stroke="var(--text-primary)" stroke-width="2" points="${m.xs.map((x, i) => X(x).toFixed(1) + ',' + Y(m.ys[i]).toFixed(1)).join(' ')}"/>`;
  g += `<line x1="${X(m.S)}" x2="${X(m.S)}" y1="${mt}" y2="${H - mb}" stroke="${A}" stroke-width="1.5"/><rect x="${X(m.S) - 34}" y="${H - mb + 2}" width="68" height="15" rx="4" fill="${A}"/><text x="${X(m.S)}" y="${H - mb + 13}" font-size="12" text-anchor="middle" fill="#111">spot ${m.S}</text>`;
  // strikes: a full-height vertical line per leg (sold = solid red, bought = dashed green) from its label pill down to the axis, plus a dot on the expiry curve
  lab.forEach(o => { const col = o.sold ? R : G, ly = 4 + o.r * 20, yv = Y(m.ys[m.xs.reduce((bi, v, j) => Math.abs(v - o.l.k) < Math.abs(m.xs[bi] - o.l.k) ? j : bi, 0)]);
    g += `<line x1="${o.x}" x2="${o.x}" y1="${ly + 17}" y2="${H - mb}" stroke="${col}" stroke-width="${o.sold ? 2.4 : 1.6}" ${o.sold ? '' : 'stroke-dasharray="5 3"'}/><circle cx="${o.x}" cy="${yv}" r="4.5" fill="${col}" stroke="var(--bg-card,#111)" stroke-width="1.5"/><rect x="${o.lx}" y="${ly}" width="${o.w}" height="17" rx="4" fill="${col}"/><text x="${o.lx + o.w / 2}" y="${ly + 12.5}" font-size="12" font-weight="700" text-anchor="middle" fill="#fff">${o.tx}</text>`; });
  // distance spot -> nearest sold strike (user, 2026-12-13: 'you dont highlight how much % far is sold leg from spot'): a double arrow along the zero line with the % above it
  const soldK = m.L.filter(l => l.side === 'SHORT').map(l => l.k);
  if (soldK.length && m.S) { const k0 = soldK.reduce((a, b) => Math.abs(b - m.S) < Math.abs(a - m.S) ? b : a), xa = X(m.S), xb = X(k0), d = (k0 / m.S - 1) * 100;
    if (Math.abs(xb - xa) > 24 && xb > ml && xb < W - mr) { const dir = xb > xa ? 1 : -1, yy = z - 14;
      g += `<line x1="${xa + dir * 3}" x2="${xb - dir * 3}" y1="${yy}" y2="${yy}" stroke="${A}" stroke-width="2"/><path d="M${xb - dir * 3} ${yy}l${-dir * 7} -4v8z" fill="${A}"/><path d="M${xa + dir * 3} ${yy}l${dir * 7} -4v8z" fill="${A}"/><text x="${(xa + xb) / 2}" y="${yy - 5}" font-size="13" font-weight="700" text-anchor="middle" fill="${A}" stroke="var(--surface,#fff)" stroke-width="3" paint-order="stroke">${Math.abs(d).toFixed(1)}% ${d >= 0 ? 'above' : 'below'} spot</text>`; } }
  [mx, 0, mn].forEach(v => { g += `<text x="${ml - 4}" y="${Y(v) + 3}" font-size="11" fill="${MU}" text-anchor="end">${f(v)}</text>`; });
  return { svg: `<svg width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">${g}</svg>`, relTxt, relOk };
}
function ccOpPanel(m) {
  const f = v => Math.round(v).toLocaleString('en-IN'), call = m.type === 'CE', sh = m.L.filter(l => l.side === 'SHORT').length, hed = m.hedged, nm = hed ? (call ? 'CS (call spread)' : 'BPS (put spread)') : (call ? 'CS (sold call, no hedge)' : 'Short put (no hedge)'), ch = (window._ccHa || {})[m.sym] || {};
  const c = ccOpSvg(m), pc = m.pct, hot = m.hot, thr = m.thr, cr = m.L.reduce((a, l) => a - l.sg * l.px * l.q, 0);
  const bar = pc == null ? '' : `<div class="cap"><div class="row"><span>${hed ? 'Spread' : 'Short'} profit captured <b class="${pc < 0 ? 'r' : 'g'}">${pc}%</b> <span class="m">(₹${f(m.pnl)} of max ₹${f(m.maxP)})</span>${hot && hed ? `<span class="alert">BOOK PROFIT: short has only ₹${f(Math.round(m.shortLeft))} left</span>` : ''}${!hed && pc >= thr ? '<span class="alert">70% decay: book profit</span>' : ''}</span><span class="m">${hed ? 'alert when the short has under ₹' + m.leftRs + ' left' : 'naked: ' + thr + '% decay target'}</span></div><div class="bar"><i class="${hot ? 'hot' : ''}" style="width:${Math.max(0, Math.min(100, pc))}%"></i>${hed ? '' : `<u style="left:${thr}%"></u>`}</div></div>`;
  const kp = (l, v, cl) => `<div><small>${l}</small><span class="${cl || ''}">${v}</span></div>`;
  return `<div class="pn"><div class="ph"><b>${ndEsc(m.sym)} <span class="m">${m.S}</span></b><span class="m">${nm} · ${ndFmtDate(m.expiry).replace(/-\d{2}$/, '')} · ${m.dte}d</span></div>
  <div class="kpg">${kp('Max profit', isFinite(m.maxP) ? '+' + f(m.maxP) : 'unlimited', 'g')}${kp('Max loss', isFinite(m.maxL) ? f(m.maxL) : 'unlimited', 'r')}${kp('Break-even', m.be.length ? m.be.map(v => v >= 1000 ? Math.round(v).toLocaleString('en-IN') : v.toFixed(1)).join(' / ') : '-')}${kp('POP (model)', m.pop != null ? m.pop + '%' : '-')}</div>
  ${bar}${c.svg}
  <div class="lgd"><span><i style="background:var(--text-primary)"></i>At expiry</span>${m.cur ? `<span><i style="background:var(--accent)"></i>Today (model, IV ${m.iv}%)</span>` : ''}<span><i style="background:#a78bfa"></i>${call ? 'resistance' : 'support'}${c.relTxt ? ' · ' + c.relTxt : ''}</span></div>
  <table class="lgt"><tr><th>Leg</th><th>Qty</th><th>Price</th><th>Last</th><th>P&amp;L</th></tr>${m.L.slice().sort((a, b) => (a.side === 'SHORT' ? 0 : 1) - (b.side === 'SHORT' ? 0 : 1)).map(l => `<tr><td>${l.side === 'SHORT' ? 'Sell' : 'Buy'} ${l.k}${m.type}</td><td>${l.q}</td><td>${l.px}</td><td>${l.last}</td><td class="${l.pnl < 0 ? 'r' : 'g'}">${f(l.pnl)}</td></tr>`).join('')}</table>
  <div class="nt">Net ${cr >= 0 ? 'credit' : 'debit'} ₹${f(Math.abs(cr))} · expiry line is exact; the blue curve is a model at the last-refresh IV, shifted to today's P&amp;L · prices as of the last refresh${ch.px ? '' : ''}</div></div>`;
}
(function ccOpInit() {
  let pop = null, timer = null, shown = null;
  const el = () => pop || (pop = Object.assign(document.body.appendChild(document.createElement('div')), { className: 'cc-oppop' }));
  const hide = () => { clearTimeout(timer); shown = null; if (pop) pop.style.display = 'none'; };
  document.addEventListener('mouseover', e => {
    const t = e.target && e.target.closest ? e.target.closest('b.cc-op') : null;
    if (!t || !t.closest('[id^="cc-tb-"]')) return;
    const key = t.dataset.s + t.dataset.t; if (shown === key) return;
    clearTimeout(timer);
    timer = setTimeout(() => {
      const ms = ccSpModels(t.dataset.s, t.dataset.t, true); if (!ms.length || !t.isConnected) return;
      const p = el(); p.style.setProperty('--n', ms.length); p.innerHTML = ms.map(ccOpPanel).join(''); p.style.display = 'flex'; shown = key;
      const r = t.getBoundingClientRect(), pw = p.offsetWidth, ph = p.offsetHeight;
      p.style.left = Math.max(8, Math.min(window.innerWidth - pw - 8, r.right + 12)) + 'px'; p.style.top = Math.max(8, Math.min(window.innerHeight - ph - 8, r.top - 20)) + 'px';
    }, 160);
  });
  document.addEventListener('mouseout', e => { const t = e.target && e.target.closest ? e.target.closest('b.cc-op') : null; if (t) hide(); });
  document.addEventListener('scroll', hide, true);
})();

// Hedge window (rule 2, user 2026-11-30): ST green + candle flipped red (mirror: ST red + candle flipped green) within 3 sessions and the price within 3% of the Supertrend line. Left out when that hedge side is already open.
const ccHW = sym => { const h = (window._ccHW || {})[sym]; if (!h) return null; const o = (window._ccOF || {})[sym] || {}; return (h.side === 'call' ? o.cs : o.ps) ? null : h; };
// HA setup (user, 2026-12-01, 'update heikenashi tab with these signals'): a clean Candle flip at support (green candle, no lower wick: BPS idea) or at resistance (red candle, no upper wick: CS idea) in the last 3 sessions.
// Hidden when that side is already open. Information only: swing-backtest/ha_flip_rule_study.py found no edge, so it changes no rule, alert or order.
const ccSetup = sym => { const h = (window._ccSetup || {})[sym]; if (!h) return null; const o = (window._ccOF || {})[sym] || {}; return (h.side === 'CS' ? o.cs : o.ps) ? null : h; };
const ccSetupText = h => `Consider ${h.side}: clean flip ${h.side === 'BPS' ? 'green at support' : 'red at resistance'} ${h.level} (${h.dist}% away, ${h.age === 0 ? 'last bar' : h.age + ' bar' + (h.age > 1 ? 's' : '') + ' ago'}); stop = close ${h.side === 'BPS' ? 'below' : 'above'} ${h.level}`;
const ccHWText = h => h.side === 'call' ? `Consider CS hedge as candle flipped red ${h.dist}% from the ST line${h.level ? ', resistance ' + h.level : ''}` : `Consider BPS hedge as candle flipped green ${h.dist}% from the ST line${h.level ? ', support ' + h.level : ''}`;
// Signal flags shared by every options table: Supertrend / candle colour and whether they flipped in the last 3 trading days, open BPS / CS and whether the short is in loss.
function ccSigOf(r) {
  const sym = r.symbol, st = (window._ccSt || {})[sym], h = (window._ccHa || {})[sym], o = ccOF(r);
  const stA = st ? ccAgo(st.fd, window._ccMkt) : null, haA = h && h.d != null ? ccAgo(h.d - 1, h.b) : null;
  return { st: ccTrendOf(sym), ha: h ? h.c : null, stF: stA != null && stA <= CC_FRESH_DAYS, haF: haA != null && haA <= CC_FRESH_DAYS, ps: !!o.ps, cs: !!o.cs, psL: !!o.ps && o.psPnl < 0, csL: !!o.cs && o.csPnl < 0 };
}
const ccSigFilters2 = [['all', 'All signals', () => true],
  ['stg', 'Supertrend green', r => ccSigOf(r).st === 'green'], ['str', 'Supertrend red', r => ccSigOf(r).st === 'red'],
  ['stf', 'Supertrend flipped (3 days)', r => ccSigOf(r).stF], ['stfg', 'Supertrend flipped green', r => ccSigOf(r).stF && ccSigOf(r).st === 'green'], ['stfr', 'Supertrend flipped red', r => ccSigOf(r).stF && ccSigOf(r).st === 'red'],
  ['bps', 'BPS open', r => ccSigOf(r).ps], ['cs', 'CS open', r => ccSigOf(r).cs], ['nopos', 'No open position', r => !ccSigOf(r).ps && !ccSigOf(r).cs],
  ['psl', 'BPS in loss', r => ccSigOf(r).psL], ['csl', 'CS in loss', r => ccSigOf(r).csL]];
// The same leading columns on every options table (Stock, IVP, Supertrend, HA, BPS, CS), then each table's own tail.
// Resistance / Support columns (user, 2026-11-30): the immediate HA flip levels as plain numbers, with the distance from the price underneath and the breach / retest tag beside the number.
const ccLvCell = (sym, res) => {
  const h = (window._ccHa || {})[sym]; if (!h) return ccDash;
  const lv = res ? h.res : h.sup; if (lv == null) return ccDash;
  const st = res ? h.rs : h.ss, tag = st ? (res ? (st === 'broke' ? ['▲ broke', 'Price is above this resistance'] : ['▼ rejected', 'Price reached this resistance in the last 3 bars and could not break it'])
    : (st === 'broke' ? ['▼ broke', 'Price is below this support'] : ['▲ held', 'Price reached this support in the last 3 bars and could not break it'])) : null;
  const d = h.px ? (lv - h.px) / h.px * 100 : null;
  return `<div style="white-space:nowrap"><b>${ccP(lv)}</b></div>` + (tag ? `<div><span class="cc-lv" title="${ndEsc(tag[1])}">${tag[0]}</span></div>` : '') + (d == null ? '' : `<div style="color:var(--text-muted);font-size:11px">${d >= 0 ? '+' : '−'}${Math.abs(d).toFixed(1)}%</div>`);
};
const ccLvDist = (sym, res) => { const h = (window._ccHa || {})[sym]; const lv = h && (res ? h.res : h.sup); return lv != null && h.px ? Math.abs((lv - h.px) / h.px) : null; };
const ccBaseCols = stock => [
  { h: 'Stock', v: r => r.symbol, c: stock, txt: true, w: 190 },
  { h: 'IVP', v: r => ccIvpOf(r.symbol), c: r => ccIvpCell(r.symbol), ctr: true, w: 56 },
  { h: 'Supertrend', v: r => ccTrendOf(r.symbol), c: ccStCell, txt: true, ctr: true, w: 96 },
  { h: 'HA', v: r => ((window._ccHa || {})[r.symbol] || {}).c || '', c: ccHaCell, txt: true, ctr: true, w: 118 },
  { h: 'Resistance', v: r => ccLvDist(r.symbol, true), c: r => ccLvCell(r.symbol, true), ctr: true, w: 86 },
  { h: 'Support', v: r => ccLvDist(r.symbol, false), c: r => ccLvCell(r.symbol, false), ctr: true, w: 86 },
  { h: 'BPS', v: r => ccOF(r).ps ? 1 : 0, c: ccBpsCell, ctr: true, w: 52 },
  { h: 'CS', v: r => ccOF(r).cs ? 1 : 0, c: ccCsCell, ctr: true, w: 52 },
];
const ccEvCol = ex => ({ h: 'Events', v: r => ((window._ccEv || {})[r.symbol] || []).map(e => e.date).sort()[0] || '9999', txt: true, w: 170, c: r => ccEventsCell(r.symbol, ex ? ex(r) : r.expiry) });
const ccActText = r => r.hastock ? (r.alertObj ? ccCrispAction(r.alertObj) : ccHW(r.symbol) ? ccHWText(ccHW(r.symbol)) : ccSetup(r.symbol) ? ccSetupText(ccSetup(r.symbol)) : '—') : ccCrispAction(r);   // Candle tab: one row per stock, the Action is the open-position prompt if there is one
const ccActCols = () => ccSlimCols({ action: { h: 'Action', v: r => ccActText(r), txt: true, nw: 230, c: r => { const t = ccActText(r); return `<b title="${ndEsc((r.concern || '') + (r.action ? ' | ' + r.action : ''))}"${t === '—' ? ' style="font-weight:400;color:var(--text-muted)"' : ''}>${ndEsc(t)}</b>${!ccIsTier(r) && r.strike != null ? `<br><span style="color:var(--text-muted);font-size:11px">${ccStrike(r.strike)}${r.opt_type || ''}${r.expiry ? ' ' + ndFmtDate(r.expiry) : ''}</span>` : ''}${ccInBan(r.symbol) ? '<br>' + ccBanChip(true) : ''}`; } } });
// Entry tab (user, 2026-12-26: 'remove all filters and keep: Call sell - 50 EMA stretch, Put sell - 50 EMA stretch, Put sell - breakout, Call sell - break down, IVP 70+ - no event in 7 days').
// One row per F&O stock with candle data; five filters only. Stretch = the close is `ema_stretch_pct` (10, assumption, rule key) or more away from its 50 EMA (above = call sell, below = put sell);
// breakout / break down = the engine's 21-session high / low breach (`ccPatOf` BO / BD: put sell on a breakout, call sell on a break down); the IVP screen = IVP above 70 and no results / ex-dividend date inside 7 days. Information only.
const ccStretchPct = () => (window._ccRules || {}).ema_stretch_pct ?? 10;
const ccVsOf = sym => ((window._ccV3 || {})[sym] || {}).vs;
const ccHasTag = (sym, t) => ccPatOf(sym).some(x => x[0] === t);
const ccEvIn7 = sym => { const n = ccEventDays({ events: (window._ccEv || {})[sym] || [] }); return n != null && n <= 7; };
const ccEntryIds = {
  cstretch: sym => { const v = ccVsOf(sym); return v != null && v >= ccStretchPct(); },
  pstretch: sym => { const v = ccVsOf(sym); return v != null && v <= -ccStretchPct(); },
  pbreak: sym => ccHasTag(sym, 'BO'),
  cbreak: sym => ccHasTag(sym, 'BD'),
  rsiob: sym => ccHasTag(sym, 'OB'),
  rsios: sym => ccHasTag(sym, 'OS'),
  ivpne: sym => ccIvpOf(sym) > 70 && !ccEvIn7(sym) };
const ccEntryRows = d => (d.stocks || []).filter(x => x.v3 && x.v3.vs != null).map(x => { const hits = Object.keys(ccEntryIds).filter(k => ccEntryIds[k](x.symbol));
  return { symbol: x.symbol, kind: 'entry', type: 'Entry', level: 'INFO', ord: hits.length ? -Math.abs(x.v3.vs) : 1000 - Math.abs(x.v3.vs), entryScan: true, hits }; });
const ccEntryFilters = () => [['cstretch', 'Call sell · 50 EMA stretch (' + ccStretchPct() + '%+ above)', r => ccEntryIds.cstretch(r.symbol)], ['pstretch', 'Put sell · 50 EMA stretch (' + ccStretchPct() + '%+ below)', r => ccEntryIds.pstretch(r.symbol)],
  ['pbreak', 'Put sell · breakout (above the 21-day high)', r => ccEntryIds.pbreak(r.symbol)], ['cbreak', 'Call sell · break down (below the 21-day low)', r => ccEntryIds.cbreak(r.symbol)],
  ['rsiob', 'Call sell · RSI overbought (above ' + ((window._ccRules || {}).rsi_sell_call_above ?? 70) + ')', r => ccEntryIds.rsiob(r.symbol)], ['rsios', 'Put sell · RSI oversold (below ' + ((window._ccRules || {}).rsi_sell_put_below ?? 30) + ')', r => ccEntryIds.rsios(r.symbol)],
  ['ivpne', 'IVP 70+ · no event in 7 days', r => ccEntryIds.ivpne(r.symbol)]];
const ccEntryAct = r => { const v = ccVsOf(r.symbol), p = (window._ccPat || {})[r.symbol] || {}, t = [];
  if (ccEntryIds.cstretch(r.symbol)) t.push('Sell call: ' + v.toFixed(1) + '% above its 50 EMA');
  if (ccEntryIds.pstretch(r.symbol)) t.push('Sell put: ' + Math.abs(v).toFixed(1) + '% below its 50 EMA');
  if (ccEntryIds.pbreak(r.symbol)) t.push('Sell put: broke out above ' + (p.res ?? 'the 21-day high'));
  if (ccEntryIds.cbreak(r.symbol)) t.push('Sell call: broke down below ' + (p.sup ?? 'the 21-day low'));
  if (ccEntryIds.rsiob(r.symbol)) t.push('Sell call: RSI ' + (p.rsi ?? '') + ' overbought');
  if (ccEntryIds.rsios(r.symbol)) t.push('Sell put: RSI ' + (p.rsi ?? '') + ' oversold');
  if (ccEntryIds.ivpne(r.symbol)) t.push('IVP ' + ccIvpOf(r.symbol) + ', no event in 7 days');
  return t; };
const ccEntryCols = () => [ccBaseCols(ccStockCell)[0], ccOpenCol(),
  { h: 'vs 50 EMA', v: r => ccVsOf(r.symbol) ?? -999, ctr: true, w: 90, c: r => { const v = ccVsOf(r.symbol); return v == null ? ccDash : `<b style="color:var(--${v >= 0 ? 'green' : 'red'})" title="Close ${Math.abs(v).toFixed(1)}% ${v >= 0 ? 'above' : 'below'} its 50 EMA">${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(1)}%</b>`; } },
  ccPatCol(), ccIvpCol(),
  { h: 'Events (7d)', v: r => ((window._ccEv || {})[r.symbol] || []).map(e => e.date).sort()[0] || '9999', txt: true, w: 150, c: r => ccEventsCell(r.symbol, null, 7) },
  { h: 'Signal', v: r => ccEntryAct(r).join(' '), txt: true, nw: 240, c: r => { const t = ccEntryAct(r); return t.length ? `<b>${ccNum(t)}</b>${ccInBan(r.symbol) ? '<br>' + ccBanChip(true) : ''}` : ccDash; } }];
function ccActionsBox(d, pfx, tierRows, showEntry) {
  window._ccV3On = (d.stocks || []).some(x => x.v3);
  window._ccV2 = Object.fromEntries((d.stocks || []).filter(x => x.v2).map(x => [x.symbol, x.v2]));
  window._ccTier = Object.fromEntries((d.stocks || []).filter(x => x.iv_tier).map(x => [x.symbol, { t: x.iv_tier, r: x.iv_tier_rank }]));   // structural IV tier A-E (user, 2026-11-27)
  window._ccIvp = Object.fromEntries((d.stocks || []).filter(x => x.ivp != null).map(x => [x.symbol, { ivp: x.ivp, iv: x.iv, ivr: x.ivr, asof: d.ivp_as_of }]));   // this broker's own IV percentile (data/ivp.json, via its engine)
  window._ccSt = Object.fromEntries((d.stocks || []).filter(x => x.st_dist_pct != null).map(x => [x.symbol, { c: x.st_colour, line: x.st_line, px: x.st_price, d: x.st_dist_pct, bar: x.st_bar, fd: x.flip_trading_days }]));   // distance to the Supertrend flip (this broker's engine)
  window._ccTrend = Object.fromEntries((d.stocks || []).filter(s => s.colour).map(s => [s.symbol, s.colour]));   // this broker's Supertrend colours (Trend / Right position columns)
  window._ccSpot = Object.fromEntries((d.stocks || []).filter(x => x.spot != null).map(x => [x.symbol, x.spot]));
  window._ccHa = Object.fromEntries((d.stocks || []).filter(x => x.ha_colour).map(x => [x.symbol, { c: x.ha_colour, d: x.ha_days, b: x.ha_bar, p: x.ha_prov_colour, res: x.ha_res, sup: x.ha_sup, rs: x.ha_res_state, ss: x.ha_sup_state, px: x.spot }]));   // Candle colour per stock (this broker's engine)
  window._ccOpen = Object.fromEntries((d.stocks || []).filter(x => (x.legs || []).length).map(x => [x.symbol, ccOpenLabel(x.legs)]));   // open structure label
  ccBuildOF(d);   // BPS / CS yes-blank flags per stock
  window._ccEv = Object.fromEntries((d.stocks || []).map(x => [x.symbol, x.events || []]));   // results / ex-dividend dates (Events column)
  window._ccHedge = Object.fromEntries((d.stocks || []).filter(x => x.hedge_call).map(x => [x.symbol, true]));   // AZ hedge calls
  window._ccMkt = d.market_data_date;   // the Supertrend flip age (flip_trading_days) counts sessions up to this market-data date, not up to the live-price bar
  window._ccActPfx = pfx; ccSetV3Globals(d);
  const all0 = ccActRows(d, tierRows), all = all0.filter(r => r.kind !== 'fix').concat(ccFixRows(d));   // Fix tab = the 2026-12-26 call / put hedge rules (ccFixRows), not the engines' older fix alerts
  window._ccSegs = []; window._ccSegN = {};
  if (!all.length) return `<div class="d2-panel"><div class="d2-panel-head"><div><div class="d2-title">Actions</div></div></div><div class="d2-edge-foot" style="border:0">Nothing to act on: no alerts on the open option legs${showEntry ? ' and no entry signals' : ''}.</div></div>`;
  window._ccOrphanSyms = new Set(all0.filter(r => r.type === 'Leftover hedge').map(r => r.symbol));   // orphaned longs (a long leg with no short against it), user 2026-12-24: Exit-tab filter
  window._ccV3On = (d.stocks || []).some(x => x.v3);
  const haveV2 = (d.stocks || []).some(x => x.v2);
  const segs = ['exit', 'fix'].concat(showEntry ? (window._ccV3On ? ['entry', 'hedge', 'all'] : ['entry', 'hedge', 'ha', 'all']) : (window._ccV3On ? ['hedge'] : ['hedge', 'ha']));
  // Candle tab (user, 2026-11-30): every stock of this workspace's option universe with its candle colour, filtered Red / Green; a stock with an open position and a prompt shows it in Action
  const haPrompt = {}; all.filter(r => r.kind === 'ha').forEach(r => { if (!haPrompt[r.symbol]) haPrompt[r.symbol] = r; });
  const haRows = (d.stocks || []).filter(x => x.ha_colour).map(x => { const a = haPrompt[x.symbol]; return { symbol: x.symbol, kind: 'ha', type: 'HA', level: 'INFO', ord: a ? a.ord : (ccHW(x.symbol) ? 150 : ccSetup(x.symbol) ? 160 : 200), hastock: true, alertObj: a || null, concern: a ? a.concern : '', action: a ? a.action : '', strike: a ? a.strike : null, opt_type: a ? a.opt_type : null, expiry: a ? a.expiry : null, haColour: x.ha_colour, haAge: x.ha_days == null ? 999 : ccAgo(x.ha_days - 1, x.ha_bar) }; });
  const allU = all.filter(r => !r.dupExit && r.kind !== 'watch'), n = k => k === 'entry' && window._ccV3On ? ccEntryRows(d).filter(r => r.hits.length).length : k === 'all' ? (window._ccV3On ? haRows.length : allU.length) : k === 'ha' ? haRows.length : (window._ccV3On && (k === 'exit' || k === 'fix') ? new Set(all.filter(r => r.kind === k && (k !== 'exit' || ccExitHit(r.symbol))).map(r => r.symbol)).size : all.filter(r => r.kind === k).length);
  const first = segs.find(k => k !== 'all' && n(k) > 0);
  let stored = null; try { stored = localStorage.getItem(CC_SEG_KEY); } catch (e) {}
  const cur = segs.includes(window._ccSeg) ? window._ccSeg : segs.includes(stored) ? stored : (first || segs[0]);
  window._ccSeg = cur;
  window._ccSegs = segs.map(k => ({ k, label: CC_SEG_LABEL[k], n: n(k) })); window._ccSegN = Object.fromEntries(segs.map(k => [k, n(k)]));
  const typeFilters = rows => [['all', 'All types', () => true]].concat(CC_TYPE_ORDER.filter(t => rows.some(r => r.type === t)).map(t => [t, t, r => r.type === t]));
  const entryFilters = rows => [['all', 'All entry signals', () => true]].concat([1, 2, 3, 4, 5].filter(t => rows.some(r => r.tier === t)).map(t => ['t' + t, 'Tier ' + t, r => r.tier === t]),
    [['put', 'BPS', r => r.desired === 'PUT_SPREAD' || /BPS|bull put/i.test(r.action || '')], ['call', 'Sell call', r => r.desired === 'CALL'], ['clear', 'Clear to open (no alert)', r => !ccRowFlag(r)], ['alert', 'Has an alert (event, ban, stop cool-off)', r => ccRowFlag(r)]]);
  const v2Filters = window._ccV3On ? [['all', 'All entries', () => true], ['cs', 'CS New (closed below 50 EMA)', r => r.v3.how === 'crossed' && r.fx === 'CS'], ['bps', 'BPS New (closed above 50 EMA)', r => r.v3.how === 'crossed' && r.fx === 'BPS']].concat(ccPatFilters()) : [['all', 'All signals', () => true], ['cs', 'CS (call sale)', r => !r.v2 || (r.fx || r.v2.side) === 'CS'], ['bps', 'BPS (put spread)', r => !r.v2 || (r.fx || r.v2.side) === 'BPS'], ['ema', 'HA × 50 EMA cross', r => !!(r.v2 && r.v2.ema_x && (r.isEma || r.v2.ema_x.side === r.v2.side))], ['nsup', 'Near support', r => (ccLvDist(r.symbol, false) ?? 9) <= 0.03], ['nres', 'Near resistance', r => (ccLvDist(r.symbol, true) ?? 9) <= 0.03]];
  const R = d.rules || {};
  const tierIntro = 'Supertrend only, no RSI: green = BPS (bull put spread), red = sell call. Tier = when the current colour began: 1 today, 2 within a week, 3 within 30 days, 4 within 90 days, 5 older. Stocks with open option legs are not listed. The Issue column warns of results / ex-dividend dates and, in bold red, the NSE F&amp;O ban (no new position in a banned stock): <b>✕ Do not open</b> = inside the ' + (R.event_close_days ?? 15) + '-day close window now, <b>⚠ Close by</b> = the window opens before the expiry. Click a tier row for details. ' + (WS.id === 'az' ? 'Place with /az-option-order' : 'Place with /nd-superorder (Part 3)') + ' (strikes and premiums come from live quotes there).';
  const meta = {
    exit: { title: 'Exit', hint: 'New rule: close the CS when the close is back above its 50 EMA on a green candle, the BPS when it is back below on a red candle. Also, most urgent first: a short with no hedge and HA against it (also in the Hedge tab; it leaves here once you hedge), F&O ban, results / ex-dividend within 7 days, 3× stop on a naked short, through the hedge, beyond the strike, expiry risk, 70% profit exit. P&L is the whole position (short and hedge legs of that expiry).', empty: 'No confirmed exit signal: nothing to close.' },
    fix: { title: 'Fix', hint: 'Rules of 2026-12-26. Calls: no GTT; an alert when the price is within 5% of a short call (or past it), then you decide: hedge with a debit call spread or roll. Puts: every short put needs a hedge put with at most 1 listed strike between it and the short; no hedge, a partial hedge or a hedge too far away is listed. The far-hedge test needs the strike list (AZ and IC); ND shows no hedge and partial hedge only.', empty: 'Nothing to fix: no call within 5% of its strike and every short put is hedged close enough.' },
    entry: { title: window._ccV3On ? 'Entry setups: price closed the 50 EMA, then confirm on day 1' : 'Entry (Options Strategy V2)', hint: haveV2 ? (window._ccV3On ? 'Options strategy v3, signals only (no strike or size): a CLEAN daily candle (red: no upper wick, green: no lower wick) that crossed the 50 EMA or flipped colour in the last 3 bars. Red below the EMA = call sale (CS), green above = bull put spread (BPS); new = that side is not open, add = it is. Provisional = today\'s candle is still forming. Open = BPS / CS already held. Events within 7 days only. Information only.' : 'Options Strategy V2, read-only. Signal = Candle colour: red = call sale (CS), green = bull put spread (BPS). BPS / CS = already open. Score 0-100 = flip + location at the level + structure. Events within 15 days only. Information only.') : tierIntro, empty: haveV2 ? 'No V2 setup today.' : 'No entry signals: no stock has flipped without already having open option legs.' },
    hedge: { title: 'Hedge and release', hint: 'v3 signals on shorts you already hold. Hedge: a short with no hedge and a clean candle against it (call: clean green above the 50 EMA, put: clean red below). Release: the hedge is held and a clean candle in the original direction is back, close the bought leg. Naked shorts keep their GTT; cancel it when you hedge, re-place it on release.', empty: 'No hedge or release signal.' },
    watch: { title: 'Watch', hint: 'Not exit signals, nothing to do yet: a premium nearing the 3× stop, a price near a short strike, a spread 21 / 7 days from expiry.', empty: 'Nothing to watch.' },
    ha: { title: 'Candle', hint: 'The daily Candle colour of every stock in the option universe (confirmed close; an arrow marks today\'s still-forming candle). Filter by red or green. Where you hold a position and HA gives a prompt, the Action column says what to consider; the call sale or the close stays your discretion.', empty: 'No Candle data yet: refresh to compute it.' },
    all: { title: 'All actions', hint: 'Exit first, then Fix, then Entry, then Candle.', empty: 'None.' },
  };
  const body = segs.map(k => {
    let rs = k === 'entry' && window._ccV3On ? ccEntryRows(d) : k === 'all' ? (window._ccV3On ? haRows : allU) : k === 'ha' ? haRows : all.filter(r => r.kind === k); const m = meta[k]; if (window._ccV3On && (k === 'exit' || k === 'fix')) rs = ccMergeBySym(rs);
    return `<div class="cc-asub" data-k="${k}" style="${k === cur ? '' : 'display:none'}">` + (k === 'entry' && !haveV2 ? ccOpenToday(rs) : '') + ccTbl(pfx + '_' + k, {
      title: m.title, hint: m.hint, rows: rs, search: r => r.symbol + ' ' + (r.concern || r.text || ''), empty: m.empty, sort: [-1, 1], defKey: r => r.ord, fixed: true,
      rowKey: r => ccIsTier(r) ? r.symbol : null, detail: ccTierDetail, 
      defFilter: k === 'entry' && window._ccV3On ? 'cstretch' : undefined,
      filters: ccMergeFilt(k, k === 'all' && window._ccV3On ? [['all', 'All F&O stocks', () => true], ['ivp', 'IVP above 70', r => ccIvpOf(r.symbol) > 70], ['ev7', 'Events in 7 days', r => { const n = ccEventDays((d.stocks || []).find(x => x.symbol === r.symbol) || {}); return n != null && n <= 7; }], ['below', 'Below 50 EMA', r => { const v = ((window._ccV3 || {})[r.symbol] || {}).vs; return v != null && v < 0; }], ['above', 'Above 50 EMA', r => { const v = ((window._ccV3 || {})[r.symbol] || {}).vs; return v != null && v >= 0; }], ['stretch', 'Stretched from 50 EMA (10% or more)', r => { const v = ((window._ccV3 || {})[r.symbol] || {}).vs; return v != null && Math.abs(v) >= 10; }]] : k === 'fix' && window._ccV3On ? [['all', 'All fixes', () => true], ['cnear', 'Call within ' + ccCallNear() + '% of its strike', r => r.type === 'Call near strike' && r.dist > 0], ['citm', 'Call past its strike', r => r.type === 'Call near strike' && r.dist <= 0], ['pnone', 'Put with no hedge', r => r.type === 'Put no hedge'], ['ppart', 'Put partly hedged', r => r.type === 'Put partly hedged'], ['pfar', 'Put hedge too far (over ' + ccPutGap() + ' strike between)', r => r.type === 'Put hedge too far']] : k === 'exit' && window._ccV3On ? [['all', 'All exits', r => ccExitHit(r.symbol)], ['splos', 'Short put loss more than 100%', r => ccShortLegPc(r.symbol, 'PE', x => x < -100)], ['scloss', 'Short call loss more than 100%', r => ccShortLegPc(r.symbol, 'CE', x => x < -100)], ['spprof', 'Short put profit more than 90%', r => ccShortLegPc(r.symbol, 'PE', x => x > 90)], ['scprof', 'Short call profit more than 90%', r => ccShortLegPc(r.symbol, 'CE', x => x > 90)], ['spp70', 'Short put profit more than 70%', r => ccShortLegPc(r.symbol, 'PE', x => x > 70)], ['scp70', 'Short call profit more than 70%', r => ccShortLegPc(r.symbol, 'CE', x => x > 70)], ['spleft', 'Short put profit left under Rs500', r => ccShortLegLeft(r.symbol, 'PE')], ['scleft', 'Short call profit left under Rs500', r => ccShortLegLeft(r.symbol, 'CE')], ['orph', 'Orphaned long (no short against it)', r => (window._ccOrphanSyms || new Set()).has(r.symbol)]] : k === 'entry' ? (window._ccV3On ? ccEntryFilters() : haveV2 ? v2Filters : entryFilters(rs)) : k === 'ha' ? [['all', 'All stocks', () => true], ['red', 'candle red', r => r.haColour === 'red'], ['green', 'candle green', r => r.haColour === 'green'], ['fred', 'Flipped red in the last 3 days', r => r.haColour === 'red' && r.haAge <= 3], ['fgreen', 'Flipped green in the last 3 days', r => r.haColour === 'green' && r.haAge <= 3], ['fgcs', 'Flipped green, call (CS) open', r => r.haColour === 'green' && r.haAge <= 3 && /CS/.test(ccOpenOf(r.symbol))], ['frbps', 'Flipped red, put spread (BPS) open', r => r.haColour === 'red' && r.haAge <= 3 && /BPS|Short put/.test(ccOpenOf(r.symbol))]] : typeFilters(rs)),
      group: k === 'all' && !window._ccV3On ? (r => r.kind) : undefined, groups: k === 'all' && !window._ccV3On ? [{ key: 'exit', label: 'Exit' }, { key: 'fix', label: 'Fix' }, { key: 'entry', label: 'Entry' }, { key: 'hedge', label: 'Hedge' }, { key: 'ha', label: 'Candle' }] : undefined,
      cols: k === 'entry' && window._ccV3On ? ccEntryCols() : k === 'entry' && haveV2 ? ccV2Cols() : window._ccV3On && k === 'hedge' ? ccHedgeCols() : window._ccV3On && k === 'fix' ? ccFixCols() : window._ccV3On && ['exit', 'watch'].includes(k) ? ccExitCols() : ccActCols() }) + '</div>'; }).join('');
  return body;
}
// Option entry priority: stocks that need an option trade (ENTER / FLIP), most recent Supertrend flip first
const CC_NEW_FLIP_DAYS = 5;
function ccPrio(S) {
  const act = S.filter(ccIsAct).sort((a, b) => (a.flip_trading_days ?? 999) - (b.flip_trading_days ?? 999) || a.symbol.localeCompare(b.symbol));
  S.forEach(s => { s.prio = null; }); act.forEach((s, i) => { s.prio = i + 1; });
  return act.length;
}
// ── Signals table (ND + AZ): crisp view - what to do, what is open, any event within 2 weeks; extras on click ──
const CC_EVENT_DAYS = 14;
const ccIsAct = s => s.status === 'FLIP' || (s.status === 'ENTER' && s.flip_trading_days != null && s.flip_trading_days <= CC_NEW_FLIP_DAYS);   // needs you now: wrong structure open, or a fresh signal
function ccDoThis(s) {
  const put = s.desired === 'PUT_SPREAD', n = s.note || '';
  if (s.status === 'ENTER') return put ? 'Open BPS' : 'Sell the call';
  if (s.status === 'FLIP') {   // follow the engine's own instruction (the exit rule goes by colour only, the RSI override never raises it)
    const sh = t => (s.legs || []).some(l => l.side === 'SHORT' && (l.type || l.opt_type) === t), hasPS = sh('PE'), hasCS = sh('CE');   // do not tell the user to open what is already open
    if (/open the (bull put spread|BPS)/i.test(n) || (!/sell the call/i.test(n) && put)) return hasPS ? 'Close call' : 'Close call, open BPS';
    return hasCS ? 'Close BPS' : 'Close BPS, sell the call';
  }
  return 'Hold';
}
const ccDoCell = s => { const t = ccDoThis(s), rsi = s.rsi_override ? ' <span title="RSI override decided this structure" style="color:var(--text-muted)">(RSI)</span>' : '';
  return ccIsAct(s) ? `<b>${ndEsc(t)}</b>${rsi}` : `<span style="color:var(--text-muted)">${ndEsc(t)}</span>`; };
function ccEventDays(s) {   // days to the nearest upcoming results / ex-dividend date, or null
  const t0 = new Date(); t0.setHours(0, 0, 0, 0);
  const ds = (s.events || []).map(e => Math.round((new Date(e.date + 'T00:00:00') - t0) / 86400000)).filter(n => n >= 0);
  return ds.length ? Math.min(...ds) : null;
}
function ccSigDetail(s, d) {
  const exps = (d.show_expiries || []).map(ndFmtDate).join(', ') || (s.expiries || []).map(x => ndFmtDate(x.expiry)).join(', ') || '—';
  const lot = s.lot || ((s.expiries || [])[0] || {}).lot || '—';
  const evs = (s.events || []).map(e => `${e.label} ${ndFmtDate(e.date)}${e.estimated ? ' (est.)' : ''}`).join(' · ') || 'no date';
  const sugg = (s.suggestions || []).length ? s.suggestions.map(g => ccSuggest(g, s.lot)).join('<br>') : '';
  const cell = (l, v) => `<div><b>${l}</b>${v}</div>`;
  return `<div class="cc-dgrid">${cell('RSI 14', ccRsi(s.rsi))}${cell('Rule', ndEsc(s.basis || ''))}${cell('Expiry', ndEsc(exps))}${cell('Lot size', ndEsc(String(lot)))}${cell('Events', ndEsc(evs))}${sugg ? cell('Suggested trade', sugg) : ''}</div>`;
}
const ccSigActV3 = s => { const x = s.v3 || {}, cs = e => e.side === 'CS'; if (x.release) return 'Release: close the bought leg'; if (x.hedge) return 'Buy hedge or close'; const e = (x.entries || []).filter(e => !e.blocks.length && e.valid !== false)[0]; return e ? (e.kind === 'add' ? 'Add ' : 'Sell ') + e.side : '—'; };
const ccSigColsV3 = () => [{ h: 'Stock', v: s => s.symbol, c: s => ccStk(s.symbol), txt: true, w: 150 }, ccOpenCol(), { h: 'HA', v: s => ((window._ccHa || {})[s.symbol] || {}).c || '', c: ccV2Sig, txt: true, ctr: true, w: 64 }, ccEmaArrowCol(), ccPatCol(), ccIvpCol(), ccEvCol15(), { h: 'Action', v: s => ccSigActV3(s), txt: true, nw: 200, c: s => { const t = ccSigActV3(s); return t === '—' ? ccDash : `<b>${ndEsc(t)}</b>`; } }];
const ccSigCols = d => (d.stocks || []).some(x => x.v3) ? (ccSetV3Globals(d), ccSigColsV3()) : ccBaseCols(r => `<b class="stk">${ndEsc(r.symbol)}</b>${r.prio != null ? ` <span style="color:var(--text-muted);font-size:11px" title="Priority: most recent flip first">#${r.prio}</span>` : ''}`).concat([
  ccEvCol(s => null),
  { h: 'Action', v: s => ccDoThis(s), c: ccDoCell, txt: true, nw: 150 },
]);
const ccSigFilters = rsi => [['all', 'All stocks', () => true], ['act', 'Act now', s => ccIsAct(s)], ['call', 'Sell call', s => s.desired === 'CALL'], ['put', 'BPS', s => s.desired === 'PUT_SPREAD'],
  ['open', 'Has open legs', s => (s.legs || []).length > 0], ['event', 'Event within 2 weeks', s => { const n = ccEventDays(s); return n != null && n <= CC_EVENT_DAYS; }]].concat(rsi ? [['rsi', 'RSI override', s => s.rsi_override]] : []);

// ── AZ ENTRY SIGNALS IN TIERS (user, 2026-11-16): Supertrend only (no RSI), by when the CURRENT colour began; stocks with open option legs are left out ──
// Tier 1 = flipped on the latest session; Tier 2 = 1-5 trading days ago; Tier 3 = within 30 days; Tier 4 = within 90 days (each stock in its freshest tier).
// Mirrors az-live/scripts/option_entry_tiers.py (the read-only /zor list); change both together.
function ccTierRows(d) {
  const R = d.rules || {}, close = R.event_close_days ?? 15, minDays = R.expiry_min_days ?? 15;
  const t0 = new Date(); t0.setHours(0, 0, 0, 0);
  const md = new Date(d.market_data_date + 'T00:00:00'), day = x => new Date(x + 'T00:00:00'), diff = (a, b) => Math.round((a - b) / 86400000);
  const out = [];
  (d.stocks || []).forEach(s => {
    if ((s.legs || []).length || s.flip_date == null || s.flip_trading_days == null) return;   // open option legs: not an entry candidate
    if (R.min_entry_price && (s.spot || 0) < R.min_entry_price) return;   // AZ (user, 2026-11-26): no option entry suggestions on stocks priced below Rs50 (config rules.min_entry_price)
    const e = (s.expiries || [])[0] || (d.show_expiries && d.show_expiries[0] && s.lot ? { expiry: d.show_expiries[0], lot: s.lot } : null); if (!e || !e.lot) return;
    const td = s.flip_trading_days, cal = diff(md, day(s.flip_date));
    const tier = td === 0 ? 1 : td <= 5 ? 2 : cal <= 30 ? 3 : cal <= 90 ? 4 : 5;   // tier 5 = flipped more than 90 days ago
    const exp = day(e.expiry), dte = diff(exp, t0), evs = [];
    let lvl = 0, main = null;
    (s.events || []).slice().sort((a, b) => a.date.localeCompare(b.date)).forEach(ev => {
      const days = diff(day(ev.date), t0); if (days < 0) return;
      const start = new Date(day(ev.date)); start.setDate(start.getDate() - close);
      const nm = /^result/i.test(ev.label) ? 'Results' : 'Ex-div', est = ev.estimated ? ' (est.)' : '';
      let l = 0, txt = '';
      if (start <= t0) { l = 3; txt = `${nm} ${ndFmtDate(ev.date)}${est} in ${days}d`; }
      else if (start < exp) { l = 2; txt = `${nm} ${ndFmtDate(ev.date)}${est}`; }
      else if (days <= 60) { l = 1; txt = `${nm} ${ndFmtDate(ev.date)}${est} · ${days}d`; }
      else return;
      evs.push({ l, txt, start });
      if (l > lvl) { lvl = l; main = { l, txt, start }; }
    });
    const short = dte < minDays;
    out.push({ symbol: s.symbol, tier, desired: s.colour === 'green' ? 'PUT_SPREAD' : 'CALL', colour: s.colour, spot: s.spot, flip_date: s.flip_date, td, cal,
      expiry: e.expiry, lot: e.lot, dte, short, evs, lvl: Math.max(lvl, short ? 2 : 0), main, events: s.events || [], stop: s.stop_fired || null, fm: s.st_flip_move_3d ?? null });
  });
  return out;
}
// Entry rows (user, 2026-11-27): everything that says "careful" sits UNDER the stock name so it is read together with the name: F&O ban, results / ex-dividend, short expiry, and a near-flip chip.
const CC_TIER_COL = { A: 'var(--green)', B: 'var(--accent)', C: 'var(--amber)', D: 'var(--text-muted)', E: 'var(--text-muted)' };
const ccTierOf = sym => ((window._ccTier || {})[sym] || {}).t || null;
const ccTierBadge = sym => { const x = (window._ccTier || {})[sym]; if (!x) return '';
  return `<span title="IV grade ${x.t}: rank ${x.r} of the F&O stocks by how consistently rich the option premium has been (A = top 25, B 26-60, C 61-100, D 101-150, E the rest). Not the same as the Tier 1-5 flip age." style="display:inline-block;min-width:16px;text-align:center;font-size:10px;font-weight:800;padding:0 4px;border-radius:4px;border:1px solid ${CC_TIER_COL[x.t]};color:${CC_TIER_COL[x.t]};margin-left:6px">${x.t}</span>`; };
// Entry priority (user, 2026-11-27): a row is CLEAN when nothing says careful (no F&O ban, no event alert or short expiry, not on a flip knife-edge) AND the IV percentile is 50 or more.
// Clean rows come first, ordered by structural IV tier (A first), then IV percentile, then the freshest flip. The gates sit above the tier: a flagged stock never outranks a clean one.
const ccNearFlip = sym => { const x = (window._ccSt || {})[sym]; return !!(x && x.d != null && x.d <= 1.5); };
// Stop cool-off and spike flip (user, 2026-11-27, from a 6-year test on 216 F&O stocks):
// after a 3x stop fired, the SAME direction is blocked for 5 trading days AND until the Supertrend is at least 6% from flipping (a spike without a flip turned against the position 66% / 59% of the time in 20 days, against 50% / 42% normally);
// a fresh flip that followed a 6% 3-day move carries about double the tail risk (22% vs 12% for a 12% adverse move), so the strike belongs 3-4 points further out for a put, 6-8 for a call.
const CC_COOL_DAYS = 5, CC_COOL_FLIP_PCT = 6, CC_SPIKE_PCT = 6;
const ccAddBiz = (iso, n) => { const d = new Date(iso + 'T00:00:00'); let k = 0; while (k < n) { d.setDate(d.getDate() + 1); if (d.getDay() !== 0 && d.getDay() !== 6) k++; } return d; };
const ccCoolOff = r => {
  const st = r.stop; if (!st) return null;
  if (!((st.type === 'CE' && r.desired === 'CALL') || (st.type === 'PE' && r.desired === 'PUT_SPREAD'))) return null;   // only the direction that was stopped out
  const until = ccAddBiz(st.date, CC_COOL_DAYS), t0 = new Date(), toFlip = ccToFlipOf(r.symbol);
  t0.setHours(0, 0, 0, 0);
  const byDays = t0 < until, byFlip = toFlip < CC_COOL_FLIP_PCT;
  if (!byDays && !byFlip) return null;
  const f = d => ndFmtDate(d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'));
  return { byDays, byFlip, txt: `⏸ Stop fired ${ndFmtDate(st.date)} · ${byDays ? 'cooling off until ' + f(until) : ''}${byDays && byFlip ? ' and ' : ''}${byFlip ? 'wait until 6% from the flip line (now ' + toFlip.toFixed(1) + '%)' : ''}` };
};
const ccRowFlag = r => (r.lvl >= 2) || ccInBan(r.symbol) || !!ccCoolOff(r);   // anything that says careful: event / short expiry, F&O ban, stop cool-off
const ccSpikeFlip = r => r.fm != null && r.td != null && r.td <= 5 && (   // only a FRESH flip (the test entered on the flip day or the day after); an older flip no longer carries the effect
  (r.desired === 'PUT_SPREAD' && r.fm >= CC_SPIKE_PCT) || (r.desired === 'CALL' && r.fm <= -CC_SPIKE_PCT));
const ccSpikeChip = r => !ccSpikeFlip(r) ? '' : `<span class="trend-pill" style="background:var(--amber-soft, var(--surface2));color:var(--amber);white-space:nowrap" title="The 3-day move into this flip was ${r.fm}%. In 6 years of F&O data a flip after such a move had about double the tail risk (22% vs 12% for a 12% adverse move), and waiting a day did not help. Give the strike more room.">⚠ Spike flip ${r.fm > 0 ? '+' : ''}${r.fm}% · strike ${r.desired === 'PUT_SPREAD' ? '3-4 pts further out (about 15% below)' : '6-8 pts further out (about 18-20% above)'}</span>`;
const ccCoolChip = r => { const c = ccCoolOff(r); return c ? `<span class="trend-pill" style="background:var(--red-soft);color:var(--red);white-space:nowrap" title="After a 3x stop the same direction is blocked for ${CC_COOL_DAYS} trading days and until the Supertrend is ${CC_COOL_FLIP_PCT}% from flipping: the flip had not happened when the stop fired, and a spike without a flip turns against the position about 66% (call) / 59% (put) of the time within 20 days.">${c.txt}</span>` : ''; };
const ccEntryClean = r => !ccInBan(r.symbol) && r.lvl < 2 && !ccNearFlip(r.symbol) && !ccCoolOff(r) && (((window._ccIvp || {})[r.symbol] || {}).ivp ?? -1) >= 50;
const ccEntryPrioKey = r => [ccEntryClean(r) ? 0 : 1, { A: 1, B: 2, C: 3, D: 4, E: 5 }[ccTierOf(r.symbol)] || 6, -(((window._ccIvp || {})[r.symbol] || {}).ivp ?? -1), r.td ?? 999];
const ccEntryPrioCmp = (a, b) => { const x = ccEntryPrioKey(a), y = ccEntryPrioKey(b); for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return x[i] - y[i]; return a.symbol.localeCompare(b.symbol); };
function ccOpenToday(rows) {
  const tier = rows.filter(ccIsTier), clean = tier.filter(ccEntryClean).sort(ccEntryPrioCmp).slice(0, 10);
  if (!tier.length) return '';
  const head = `<b>Open today</b> <span style="color:var(--text-muted)">· the best ${clean.length} of ${tier.length} entry rows that pass every gate (no F&amp;O ban, no event alert, not on a flip knife-edge, no stop cool-off, IV percentile 50 or more), best IV grade (A first) on top</span>`;
  const items = clean.map(r => `<span style="display:inline-flex;align-items:center;gap:6px;white-space:nowrap;border:1px solid var(--border);border-radius:8px;padding:5px 9px"><b class="stk">${ndEsc(r.symbol)}</b>${ccTierBadge(r.symbol)} <span style="color:${r.desired === 'PUT_SPREAD' ? 'var(--green)' : 'var(--red)'}">${r.desired === 'PUT_SPREAD' ? 'BPS' : 'Sell call'}</span> <span style="color:var(--text-muted)">IVP ${ccIvpOf(r.symbol)} · ${r.td === 0 ? 'flipped today' : 'flipped ' + r.td + 'd ago'}</span>${ccSpikeFlip(r) ? ' <span style="color:var(--amber)" title="Spike flip: give the strike more room">⚠ spike flip</span>' : ''}</span>`).join('');
  return `<div style="border:1px solid var(--border);border-radius:10px;padding:12px 14px;margin:0 0 12px;background:var(--surface)"><div style="margin-bottom:8px">${head}</div><div style="display:flex;flex-wrap:wrap;gap:8px">${items || '<span style="color:var(--text-muted)">No clean high-IV candidate today: every entry row has an alert or a low IV percentile.</span>'}</div></div>`;
}
const ccNearFlipChip = sym => {
  const x = (window._ccSt || {})[sym]; if (!x || x.d == null || x.d > 1.5) return '';
  return `<span class="trend-pill" style="background:var(--amber-soft, var(--surface2));color:var(--amber);white-space:nowrap" title="Supertrend ${ndEsc(x.c)}, line ${ndEsc(String(x.line))} vs price ${ndEsc(String(x.px))}: within 1.5% of flipping, the colour is on a knife-edge">⚠ Near flip ${x.d.toFixed(1)}% ${x.c === 'green' ? '↓red' : '↑green'}</span>`;
};
const ccStk = sym => `<b class="stk"${ccInBan(sym) ? ' style="color:var(--red)" title="In the NSE F&O ban period: no new positions, only reducing trades"' : ''}>${ndEsc(sym)}</b>`;
const ccStockCell = r => {
  if (!ccIsTier(r)) return ccStk(r.symbol);
  const base = `${ccStk(r.symbol)}${ccTierBadge(r.symbol)}`;
  const parts = []; const a = ccTierAlert(r); if (a !== '<span style="color:var(--text-muted)">—</span>') parts.push(a);
  const cc_ = ccCoolChip(r); if (cc_) parts.unshift(cc_);
  const nf = ccNearFlipChip(r.symbol); if (nf) parts.push(nf);
  const sp_ = ccSpikeChip(r); if (sp_) parts.push(sp_);
  return base + (parts.length ? `<div style="display:flex;flex-direction:column;align-items:flex-start;gap:3px;margin-top:4px">${parts.join('')}</div>` : '');
};
const ccTierAlert = r => {
  const banned = ccInBan(r.symbol);
  const chip = (bg, fg, t, tip) => `<span class="trend-pill" style="background:${bg};color:${fg};white-space:nowrap" title="${ndEsc(tip || '')}">${t}</span>`;
  const parts = [];
  if (banned) parts.push(ccBanChip(false));
  if (r.main && r.main.l === 3) parts.push(chip('var(--red-solid)', '#fff', '✕ Do not open · ' + ndEsc(r.main.txt), 'This event is inside the ' + 'close window right now: a new option would have to be closed at once'));
  else if (r.main && r.main.l === 2) parts.push(chip('var(--amber-soft, var(--surface2))', 'var(--amber)', '⚠ Close by ' + ndFmtDate(r.main.start.getFullYear() + '-' + String(r.main.start.getMonth() + 1).padStart(2, '0') + '-' + String(r.main.start.getDate()).padStart(2, '0')) + ' · ' + ndEsc(r.main.txt), 'The close window opens before the expiry: the trade must be closed early'));
  else if (r.main) parts.push(`<span style="color:var(--text-muted)">${ndEsc(r.main.txt)}</span>`);
  if (r.short) parts.push(chip('var(--amber-soft, var(--surface2))', 'var(--amber)', '⚠ Short expiry ' + r.dte + 'd', 'Only a near expiry is listed for this stock'));
  return parts.length ? parts.join(' ') : '<span style="color:var(--text-muted)">—</span>';
};
const ccTierDetail = r => {
  const evs = r.events.map(e => `${e.label} ${ndFmtDate(e.date)}${e.estimated ? ' (est.)' : ''}`).join(' · ') || 'no date';
  const cell = (l, v) => `<div><b>${l}</b>${v}</div>`;
  return `<div class="cc-dgrid">${cell('Supertrend', `${ndEsc(r.colour)} since ${ndFmtDate(r.flip_date)} (${r.td} trading days, ${r.cal} calendar days)`)}${cell('Structure', r.desired === 'PUT_SPREAD' ? 'Sell a put, buy the hedge 2 listed strikes lower' : 'Sell a call (no hedge)')}${cell('Expiry', ndFmtDate(r.expiry) + ' · ' + r.dte + 'd · lot ' + r.lot)}${cell('Events', ndEsc(evs))}${cell('To place', (WS.id === 'az' ? '/az-option-order' : '/nd-superorder (Part 3)') + ' with --structure ' + (r.desired === 'PUT_SPREAD' ? 'put-spread' : 'call') + ' (market hours)')}</div>`;
};

// ── Open positions as TRADES (one row per structure, not per leg): % of max profit vs the profit target, distance to the short strike, stop in place, next step ──
const CC_TRADE_ORDER = ['3× premium', 'Release signal', 'Hedge signal', 'HA exit', 'F&O ban', 'Near 3× stop', 'Through hedge', 'Expiry risk', 'Event close', 'Exit', 'Spread 2x loss', 'Level break', 'Beyond strike', 'Call 2 strikes', 'Spread profit', 'Profit Exit', 'No stop placed', 'No GTT placed', 'Invalid GTT', 'Near strike', 'Leftover hedge'];
function ccTrades(S, alerts, R) {
  ccSetV3Globals({ stocks: S || [] });
  window._ccTrend = Object.fromEntries((S || []).filter(s => s.colour).map(s => [s.symbol, s.colour]));   // this broker's Supertrend colours (Trend / Right position columns)
  window._ccEv = Object.fromEntries((S || []).map(s => [s.symbol, s.events || []]));   // results / ex-dividend dates per stock (Events column)
  const t0 = new Date(); t0.setHours(0, 0, 0, 0);
  const al = {};
  (alerts || []).forEach(a => { if (a.strike == null || !a.expiry) return; const k = a.symbol + '|' + a.expiry + '|' + Number(a.strike); (al[k] = al[k] || []).push(a); });
  const groups = {};
  S.forEach(st => (st.legs || []).forEach(l => { const k = st.symbol + '|' + l.expiry + '|' + l.type; (groups[k] = groups[k] || { key: k, symbol: st.symbol, expiry: l.expiry, type: l.type, legs: [] }).legs.push(l); }));
  const g = n => (Math.round(n * 100) / 100).toString();
  return Object.values(groups).map(t => {
    const shorts = t.legs.filter(l => l.side === 'SHORT'), longs = t.legs.filter(l => l.side === 'LONG');
    const strikes = a => a.map(l => g(l.strike)).join('+');
    // a long leg hedges if it is beyond at least one short (puts: lower strike, calls: higher strike); anything else is a leftover and is not called a hedge
    const sMin = shorts.length ? Math.min(...shorts.map(l => l.strike)) : null, sMax = shorts.length ? Math.max(...shorts.map(l => l.strike)) : null;
    const hedges = longs, stray = longs.filter(l => !hedges.includes(l));
    t.stray = stray;
    const tail = stray.length ? ` · long ${strikes(stray)} not a hedge` : '';
    t.label = !shorts.length ? `Long ${strikes(longs)}${t.type}` : t.type === 'PE' ? (hedges.length ? `BPS ${strikes(shorts)}/${strikes(hedges)}` : `Short put ${strikes(shorts)}`) + tail : (hedges.length ? `CS ${strikes(shorts)}/${strikes(hedges)}` : `CS ${strikes(shorts)}`) + tail;
    t.days = Math.round((new Date(t.expiry + 'T00:00:00') - t0) / 86400000);
    const sold = shorts.reduce((a, l) => a + l.qty * ccPxO(l), 0), now = shorts.reduce((a, l) => a + l.qty * (l.ltp ?? 0), 0);
    t.kept = sold > 0 ? (sold - now) / sold * 100 : null;
    t.pnl = t.legs.reduce((a, l) => a + ccPnlO(l), 0);
    t.shortPnl = shorts.reduce((a, l) => a + ccPnlO(l), 0);
    t.shorts_n = shorts.length;
    t.lvl = shorts.map(l => l.v2_level).find(v => v != null) ?? null; t.lvlSrc = (shorts.find(l => l.v2_level != null) || {}).v2_level_src || '';   // V2 phase 2b: frozen level
    { const sx = (S || []).find(x => x.symbol === t.symbol) || {}, sp = sx.spot ? ccSpCalc(t.symbol, t.type, t.expiry, t.legs, sx.spot, sx.iv, false) : null; t.spPct = sp ? sp.pct : null; t.spHot = !!(sp && sp.hot && sp.hedged); t.spThr = sp ? sp.thr : null; t.spLeft = sp ? sp.shortLeft : null; t.spDecay = sp ? sp.shortDecay : null; }   // whole-spread profit captured (user, 2026-12-07)
    t.spread = shorts.length > 0 && shorts.every(l => l.spread);   // V2 phase 2: a hedged short is part of a spread (no stop order, spread alerts instead)
    const near = shorts.filter(l => l.dist_pct != null).sort((a, b) => Math.abs(a.dist_pct) - Math.abs(b.dist_pct))[0];
    t.near = near || null;
    const mine = t.legs.flatMap(l => al[t.symbol + '|' + l.expiry + '|' + Number(l.strike)] || []);
    t.noStop = mine.some(a => a.type === 'No stop placed' || a.type === 'No GTT placed');
    const stops = shorts.map(l => l.stop_at).filter(x => x != null);
    t.stopAt = stops.length ? Math.min(...stops) : null;
    const hit = shorts.some(l => l.stop_hit);
    const kinds = mine.map(a => a.type), pick = CC_TRADE_ORDER.find(k => kinds.includes(k));
    const alert = mine.find(a => a.type === pick);
    t.alertTypes = kinds; t.alertObj = alert || null; t.haAlert = mine.find(a => CC_HA_TYPES.includes(a.type)) || null;
    t.step = hit && pick !== '3× premium' ? 'Close now' : alert ? ccShortAlert(alert)[1] : 'Hold';
    if (ccInBan(t.symbol) && t.step === 'Hold') t.step = 'Hold · no roll or new legs (F&O ban)';   // user, 2026-11-26: a held stock in the NSE F&O ban period can only be reduced, so say it on the row
    t.prio = hit ? 0 : pick ? CC_TRADE_ORDER.indexOf(pick) : 99;
    t.needs = !!(hit || (pick && pick !== 'Near strike'));
    return t;
  });
}
const ccTradeDetail = t => {
  const rows = t.legs.slice().sort((a, b) => (a.side === 'SHORT' ? 0 : 1) - (b.side === 'SHORT' ? 0 : 1) || a.strike - b.strike).map(l => {
    const px = l.side === 'SHORT' ? (l.sell_avg ?? l.avg) : (l.buy_avg ?? l.avg);
    return `<div><b>${l.side === 'SHORT' ? 'Short' : (t.stray || []).includes(l) ? 'Long (not a hedge)' : 'Hedge'} ${ccStrike(l.strike)} ${l.type}</b>${l.qty}${l.lots ? ' (' + l.lots + ' lot)' : ''} @ ${ccP(px)} → ${ccP(l.ltp)} · <span class="${ndPnlCls(l.pnl_rs)}">${(l.pnl_rs >= 0 ? '+' : '−') + ndFmtRs(Math.abs(l.pnl_rs))}</span>${l.stop_at != null && l.side === 'SHORT' ? ' · 3× = ' + ccP(l.stop_at) : ''}</div>`;
  }).join('');
  return `<div class="cc-dgrid" style="grid-template-columns:repeat(auto-fill,minmax(330px,1fr))">${rows}</div>`;
};
// Macro / market-wide dates for the Events column (user, 2026-11-30: 'results, dividends, budget etc'). Add a row here when a date is announced; est = expected, not yet confirmed.
const CC_MACRO = [{ label: 'Union Budget', date: '2027-02-01', estimated: true }];
// Events column: the nearest results / ex-dividend / macro date. Red = inside the 15-day close window and before the trade's expiry, amber = before expiry, grey = after expiry.
function ccEventsCell(sym, expiry, maxN) {
  const t0 = new Date(); t0.setHours(0, 0, 0, 0);
  const ev = ((window._ccEv || {})[sym] || []).concat(CC_MACRO).map(e => ({ ...e, n: Math.round((new Date(e.date + 'T00:00:00') - t0) / 86400000) })).filter(e => e.n >= 0 && e.n <= (maxN || 75)).sort((a, b) => a.n - b.n).slice(0, 2);
  if (!ev.length) return ccDash;
  return ev.map((e, i) => {
    const before = expiry && e.date <= expiry, col = before && e.n <= 7 ? 'var(--red)' : before ? 'var(--amber)' : 'var(--text-muted)';
    const lab = e.label === 'Ex-dividend' ? 'Ex-div' : e.label === 'Union Budget' ? 'Budget' : e.label;
    return `<div style="color:${col};white-space:nowrap${i ? ';font-size:11px;opacity:.85' : ';font-weight:600'}" title="${ndEsc(e.label + ' ' + ndFmtDate(e.date) + (e.estimated ? ' (est.)' : '') + (before ? ' - before this trade expires' : ' - after this trade expires'))}">${ndEsc(lab)} ${ndFmtDate(e.date).replace(/-\d{2}$/, '')} · ${e.n}d${e.estimated ? '*' : ''}</div>`;
  }).join('');
}
// Open-position action under the V2 rules (user, 2026-12-03: 'actions is still showing supertrend, it should show based on latest rules'): stop / strike / event / expiry / profit / GTT / Candle; Supertrend flips are not used. Returns [text, priority].
const ccTradeAct = t => {
  const ha = (window._ccHa || {})[t.symbol] || {}, cs = /^CS/.test(t.label), ps = /^(BPS|Short put)/.test(t.label), ty = (t.alertObj || {}).type, kinds = (t.alertTypes || []);
  if (t.step === 'Close now' || kinds.includes('3× premium')) return ['Close now: loss reached the stop level', 0];
  if (kinds.includes('Spread 2x loss')) return ['Close both legs: spread hit its 2× credit loss limit', 0];
  if (kinds.includes('Release signal')) return [t.type === 'CE' ? 'Close the bought call: clean red candle (release the hedge)' : 'Close the bought put: clean green candle (release the hedge)', 1];
  if (kinds.includes('Hedge signal')) return [t.type === 'CE' ? 'Hedge the call: buy a call one strike below (clean green above its 50 EMA)' : 'Hedge the put: buy a put one strike above (clean red below its 50 EMA)', 1];
  if (kinds.includes('Level break')) return [t.type === 'PE' ? 'Breakdown: close or move the short put' : 'Breakout: close or move the short call', 1];
  if (kinds.includes('Through hedge')) return ['Close now: price is through the hedge strike', 0];
  if (kinds.includes('Beyond strike')) return ['Close: price is beyond the short strike', 1];
  if (kinds.includes('Call 2 strikes')) return ['Close the call or buy a hedge call: price within 2 strikes', 1];
  if (kinds.includes('Event close')) return ['Close before the results / ex-dividend date', 1];
  if (kinds.includes('Expiry risk')) return ['Close or roll: expiry is very near', 1];
  if (kinds.includes('HA exit')) return [cs ? 'Close the call: candle green above its 50 EMA' : 'Close the put spread: candle red below its 50 EMA', 1];
  if (kinds.includes('Spread profit')) return ['Close both legs: short leg has under Rs500 of profit left or is 90%+ decayed', 2];
  if (kinds.includes('Profit Exit') || (!t.spread && t.kept != null && t.kept >= 60)) return ['Book profit: 60% of the premium is earned', 2];
  if (t.noStop) return ['Place GTT: the short has no stop', 3];
  if (kinds.includes('Invalid GTT')) return ['Fix the GTT: it does not match the position', 3];
  if (kinds.includes('Leftover hedge') || kinds.includes('Over-hedged')) return ['Sell the extra long leg: it hedges nothing', 4];
  if (cs && ha.c === 'green' && !window._ccV3On) return ['Close the call: candle turned green', 5];
  const hrl = ((window._ccV2 || {})[t.symbol] || {}).ha_rule;   // candle flip x 50 EMA rule (user, 2026-12-03): shown on open positions too, whichever side is open
  if (hrl && !hrl.blocks.length && !window._ccV3On) return [ccHrText(hrl, true), 5];
  if (kinds.includes('Near 3× stop')) return ['Watch: close to the stop level', 6];
  if (kinds.includes('Near strike')) return ['Watch: price is near the short strike', 6];
  if (t.days <= 7) return ['Close or let expire: ' + t.days + ' days left', 4];
  if (ccInBan(t.symbol)) return ['Hold: no new legs, stock is in F&O ban', 8];
  if (ps && ha.c === 'red' && !window._ccV3On) return ['Hold: candle is red, you may add a call sale', 8];
  if (t.days <= 21) return ['Manage: ' + t.days + ' days left', 7];
  return ['Hold', 9];
};
const ccTradeAction = t => ccTradeAct(t)[0];
// One row per stock on Open positions (user, 2026-12-09: 'merge into one row but keep CS and BPS columns separately; BPS P/L %, CS P/L %'): the per-structure trades of ccTrades are folded into one row, actions of each structure are prefixed BPS: / CS: when the stock holds both.
// Realised legs of the same stock, option type and expiry month from the broker's option ledger (user, 2026-12-09: 'ABB: I closed a PE on profit and opened one more PE of the same expiry, take those past trades too').
const CC_MON = { JAN: 1, FEB: 2, MAR: 3, APR: 4, MAY: 5, JUN: 6, JUL: 7, AUG: 8, SEP: 9, OCT: 10, NOV: 11, DEC: 12 };
function ccLedgerLoad() {
  const id = WS.id, u = (WORKSPACES[id] || {}).optLedgerUrl; if (!u || window._ccLedgerId === id) return;
  window._ccLedgerId = id; window._ccLedger = null;
  fetch(u + '?t=' + Date.now()).then(r => r.ok ? r.json() : null).then(j => { if (!j || !j.entries) return;
    window._ccLedger = j.entries.map(e => { const c = String(e.contract || ''); let m = c.match(/^(.+?)(\d{2})([A-Z]{3})\d+(CE|PE)$/), y, mo;
      if (m) { y = 2000 + +m[2]; mo = CC_MON[m[3]]; } else { m = c.match(/^(.+?)-([A-Za-z]{3})(\d{4})-\d+-(CE|PE)$/); if (!m) return null; y = +m[3]; mo = CC_MON[m[2].toUpperCase()]; }
      if (!mo || e.side === 'intraday') return null;
      const q = e.side === 'short' && e.sold_avg != null && e.bought_avg != null && e.sold_avg !== e.bought_avg ? Math.round(e.pnl_rs / (e.sold_avg - e.bought_avg)) : 0;
      return { sym: e.symbol, type: e.type, ym: y * 100 + mo, side: e.side, pnl: e.pnl_rs || 0, prem: e.side === 'short' && q > 0 ? q * e.sold_avg : 0, date: e.date }; }).filter(Boolean);
    if (WS.id === id && window._cc) ccRender(window._cc); }).catch(() => {});
}
const ccRealised = (sym, type, expiry) => { const L = window._ccLedger, ym = +String(expiry).slice(0, 4) * 100 + +String(expiry).slice(5, 7), r = (L || []).filter(x => x.sym === sym && x.type === type && x.ym === ym); return { pnl: r.reduce((a, x) => a + x.pnl, 0), prem: r.reduce((a, x) => a + x.prem, 0), n: r.length }; };
const ccMergeTrades = trades => { ccLedgerLoad(); const by = {}; trades.forEach(t => (by[t.symbol] = by[t.symbol] || []).push(t));
  return Object.values(by).map(subs => { const one = subs.length === 1 && subs[0], side = (ty, k) => subs.filter(x => x.type === ty && x.shorts_n > 0), ps = side('PE'), cs = side('CE');
    const agg = L => { if (!L.length) return null; const b = L.map(ccTradeBase), seen = new Set(); let rp = 0, rprem = 0, rn = 0, bk = 0;
      L.forEach(x => { const k = x.type + String(x.expiry).slice(0, 7); if (seen.has(k)) return; seen.add(k); const r = ccRealised(x.symbol, x.type, x.expiry); rp += r.pnl; rprem += r.prem; rn += r.n; });
      L.forEach(x => { const bo = ccBooked(x.legs); rp += bo.pnl; rprem += bo.prem; bk += bo.pnl; });
      const pbs = L.map(ccPlBase), open = L.reduce((a, x) => a + x.pnl, 0), sold0 = pbs.reduce((a, x) => a + x.base, 0), sold = sold0 + rprem, pnl = open + rp; return sold0 > 0 ? { pct: open / sold0 * 100, pnl: open, open, rp, rn, bk, spr: pbs.every(x => x.spr), sprOnly: true } : null; };   // open position only (user, 2026-12-21); closed legs of the same expiry month sit underneath   // % of the premium sold (open shorts + closed shorts of the same expiry)
    const ex = subs.slice().sort((a, b) => a.prio - b.prio)[0];
    return { key: subs[0].symbol, symbol: subs[0].symbol, subs, ps, cs, psAgg: agg(ps), csAgg: agg(cs), label: subs.map(x => x.label).join(' · '), legs: subs.flatMap(x => x.legs), stray: subs.flatMap(x => x.stray || []),
      days: Math.min(...subs.map(x => x.days)), expiry: subs.map(x => x.expiry).sort()[0], pnl: subs.reduce((a, x) => a + x.pnl, 0), shortPnl: subs.reduce((a, x) => a + x.shortPnl, 0), shorts_n: subs.reduce((a, x) => a + x.shorts_n, 0),
      noStop: subs.some(x => x.noStop), spread: subs.every(x => x.spread || !x.shorts_n), alertTypes: [].concat(...subs.map(x => x.alertTypes || [])), alertObj: ex.alertObj, step: ex.step, prio: ex.prio, needs: subs.some(x => x.needs),
      near: subs.map(x => x.near).filter(Boolean).sort((a, b) => Math.abs(a.dist_pct) - Math.abs(b.dist_pct))[0] || null, spHot: subs.some(x => x.spHot), kept: ex.kept, type: one ? one.type : null }; }); };
// Open positions columns (user, 2026-12-06): Stock, 50 EMA, HA (Red / Green), BPS, CS, Position P/L %, Short P/L %, Action.
// Short P/L % = short leg P&L as a % of the premium sold; Position P/L % = whole structure (short + hedge legs) P&L as a % of its net credit (net debit if it was a debit).
const ccRsTxt = x => (x >= 0 ? '+' : '−') + ndFmtRs(Math.abs(x));
const ccPlCell = (a, tip) => { if (!a) return ccDash; const v = a.pnl, c = v > 0 ? 'pos' : v < 0 ? 'neg' : '', pc = a.pct;   // spread-level P&L: whole structure in rupees (bold) with % of premium sold underneath (user, 2026-12-11)
  return `<span title="${tip}"><b class="${c}">${ccRsTxt(Math.round(v))}</b><br><span class="${c}" style="font-size:11px">${pc > 0 ? '+' : pc < 0 ? '−' : ''}${Math.abs(pc) >= 1000 ? '>1000' : Math.abs(pc).toFixed(0)}%</span>${a.rp && Math.abs(a.rp) >= 1 ? `<br><span style="font-size:10px;color:var(--text-muted)">${ccRsTxt(Math.round(a.rp))} closed earlier</span>` : ''}</span>`; };
const ccPctCell = (v, tip) => v == null ? ccDash : `<b class="${v > 0 ? 'pos' : v < 0 ? 'neg' : ''}" title="${tip}">${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v) >= 1000 ? '>1000' : Math.abs(v).toFixed(0)}%</b>`;
const ccTradeBase = t => { const sh = t.legs.filter(l => l.side === 'SHORT'), lg = t.legs.filter(l => l.side === 'LONG'),
  sold = sh.reduce((a, l) => a + l.qty * ccPxO(l), 0), paid = lg.reduce((a, l) => a + l.qty * ccPxB(l), 0), net = Math.abs(sold - paid);
  return { sold, net, shortPct: sold > 0 && sh.length ? t.shortPnl / sold * 100 : null, posPct: net > 0 ? t.pnl / net * 100 : null }; };
const ccPlBase = t => { const tb = ccTradeBase(t), sh = t.legs.filter(l => l.side === 'SHORT'), lg = t.legs.filter(l => l.side === 'LONG'), paid = lg.reduce((a, l) => a + l.qty * ccPxB(l), 0),
  hedged = lg.reduce((a, l) => a + l.qty, 0) >= sh.reduce((a, l) => a + l.qty, 0) && tb.sold - paid > 0; return { base: hedged ? tb.sold - paid : tb.sold, spr: hedged }; };   // % basis (user, 2026-12-13): a hedged spread = its max profit (net credit); a naked short = premium sold
const ccOFs = t => { const o = (window._ccOF || {})[t.symbol] || {}, own = ccOF(t); return { ps: !!(o.ps || own.ps), cs: !!(o.cs || own.cs) }; };
// Open positions in the Exit-tab format (user, 2026-12-23: 'make open positions also similar format'): Stock, 50 EMA, CMP, BPS, CS, SP P/L, SC P/L, BPS P&L, CS P&L, Action (the Candle column is gone, as on Exit)
const ccTradeColsV3 = () => [{ h: 'Stock', v: t => t.symbol, c: t => ccStk(t.symbol), txt: true, w: 150 },
  ccEmaArrowCol(),
  ccCmpCol(),
  { h: 'BPS', v: t => ccOFs(t).ps ? 1 : 0, ctr: true, w: 64, c: t => ccOFs(t).ps ? ccOpCell(t.symbol, 'PE', 'Yes') : '' },   // stock-level: a stock with a BPS row and a CS row shows both on each (user, 2026-12-09)
  { h: 'CS', v: t => ccOFs(t).cs ? 1 : 0, ctr: true, w: 64, c: t => ccOFs(t).cs ? ccOpCell(t.symbol, 'CE', 'Yes') : '' },
  ccShortCol('SP P/L', 'PE'), ccShortCol('SC P/L', 'CE'),
  { h: 'BPS P&amp;L', v: t => t.psAgg ? t.psAgg.pnl : -9e9, ctr: true, w: 110, c: t => t.psAgg ? ccPlCell(t.psAgg, 'Open BPS (short + hedge legs): ' + ccRsTxt(t.psAgg.pnl) + (t.psAgg.rp && Math.abs(t.psAgg.rp) >= 1 ? '; closed earlier (same expiry month): ' + ccRsTxt(t.psAgg.rp) + ', not in this figure' : '') + '; ' + (t.psAgg.spr ? '% of the open spread\'s max profit' : '% of the open premium sold')) : ccDash },
  { h: 'CS P&amp;L', v: t => t.csAgg ? t.csAgg.pnl : -9e9, ctr: true, w: 110, c: t => t.csAgg ? ccPlCell(t.csAgg, 'Open CS (short + hedge legs): ' + ccRsTxt(t.csAgg.pnl) + (t.csAgg.rp && Math.abs(t.csAgg.rp) >= 1 ? '; closed earlier (same expiry month): ' + ccRsTxt(t.csAgg.rp) + ', not in this figure' : '') + '; ' + (t.csAgg.spr ? '% of the open spread\'s max profit' : '% of the open premium sold')) : ccDash }];
const ccTradeCols = () => window._ccV3On ? ccTradeColsV3() : ccSlimCols({ trade: true, stock: t => ccStk(t.symbol), pnl: { h: 'P&amp;L', v: t => t.shorts_n ? t.shortPnl : t.pnl, num: true, w: 110, c: t => { const v = t.shorts_n ? t.shortPnl : t.pnl, f = x => (x >= 0 ? '+' : '−') + ndFmtRs(Math.abs(x)); return `<span class="${ndPnlCls(v)}" title="${t.shorts_n ? 'The short option only (the hedge leg is not counted). Whole trade including the hedge: ' + f(t.pnl) : 'No short leg: P&L of the open leg'}">${f(v)}</span>` + (t.kept == null ? '' : `<br><span style="color:var(--text-muted);font-size:11px" title="Share of the short option premium already earned; profit exit at 60%">${t.kept < -200 ? '< −200' : Math.round(t.kept)}% decayed</span>`); } }, ex: t => t.expiry, action: { h: 'Action', v: t => ccTradeAct(t)[1], txt: true, nw: 260, c: t => `<b${/^Break(down|out):/.test(ccTradeAction(t)) ? ' style="color:var(--red)"' : t.needs ? '' : ' style="font-weight:600"'}>${ndEsc(ccTradeAction(t))}</b>` } });
const ccTradeFilters = [['all', 'All positions', () => true], ['splos', 'Short put loss more than 100%', t => ccShortLegPc(t.symbol, 'PE', x => x < -100)], ['scloss', 'Short call loss more than 100%', t => ccShortLegPc(t.symbol, 'CE', x => x < -100)], ['spprof', 'Short put profit more than 90%', t => ccShortLegPc(t.symbol, 'PE', x => x > 90)], ['scprof', 'Short call profit more than 90%', t => ccShortLegPc(t.symbol, 'CE', x => x > 90)]];   // user, 2026-12-23: same four leg filters as the Exit tab; 'All positions' stays first so the table is not empty on load
const ccV2On = d => (d.stocks || []).some(x => x.v2);   // V2 mode: Supertrend-flip 'Exit' alerts are not shown (user, 2026-12-03: 'action still says ST flip')
const ccV3On0 = d => (d.stocks || []).some(x => x.v3);
// Call-side header cards (user, 2026-12-06: 'my strategy is predominantly on sell call side'): stocks whose close crossed below the 50 EMA in the last 3 bars, and stocks sitting below it.
const ccEmaCards = d => { if (!ccV3On0(d)) return []; const S = d.stocks || [], vs = S.filter(x => x.v3 && x.v3.vs != null), r = ccV3Rows(d).filter(e => e.v3.how === 'crossed' && e.v3.side === 'CS'), ra = ccV3Rows(d).filter(e => e.v3.how === 'crossed' && e.v3.side === 'BPS'), below = vs.filter(x => x.v3.vs < 0).length;
  return [['Crossed below 50 EMA', r.length, `${r.filter(e => e.v3.kind === 'entry').length} new · ${r.filter(e => e.v3.kind === 'add').length} add · close crossed below in the last 3 bars (clean red candle, event stocks left out)`],
    ['Below 50 EMA', below, `of ${vs.length} stocks · close under its 50-day EMA`],
    ['Crossed above 50 EMA', ra.length, `${ra.filter(e => e.v3.kind === 'entry').length} new BPS · ${ra.filter(e => e.v3.kind === 'add').length} add · close crossed above in the last 3 bars (clean green candle)`],
    ['Above 50 EMA', vs.length - below, ''],
    ['Confirmed today CS · BPS', `${ccV3Rows(d).filter(e => e.fx === 'CS' && e.st.k === 'yes').length} · ${ccV3Rows(d).filter(e => e.fx === 'BPS' && e.st.k === 'yes').length}`, '']]; };
const ccV3EntryCard = d => { const r = ccV3Rows(d).filter(e => !e.v2blocked), c = (side, kind) => r.filter(e => e.v3.side === side && (!kind || e.v3.kind === kind)).length;
  return ['Entry signals', r.length, `${c('CS')} CS · ${c('BPS')} BPS · ${r.filter(e => e.v3.kind === 'add').length} add · clean candle vs 50 EMA, open-leg and event stocks left out`]; };
const ccActNowSub = d => ccV3On0(d) ? 'Exit alerts, hedge / release signals, stop, strike, expiry, profit (see Exit / Fix / Hedge tabs)' : 'Exit, 3× premium, beyond strike, profit exit (other alerts are in the Exit / Fix / Entry tabs)';
const ccActNow = d => (d.alerts || []).filter(a => !(a.type === 'Exit' && ccV2On(d)) && ['Exit', 'HA exit', 'F&O ban', '3× premium', 'Through hedge', 'Beyond strike', 'Call 2 strikes', 'Expiry risk', 'Profit Exit', 'Level break', 'Spread 2x loss', 'Spread profit', 'Hedge signal', 'Release signal'].includes(a.type)).length;
const ccActNowBad = d => (d.alerts || []).some(a => !(a.type === 'Exit' && ccV2On(d)) && ['Exit', 'F&O ban', '3× premium', 'Through hedge', 'Beyond strike', 'Call 2 strikes', 'Expiry risk'].includes(a.type));
const ccRulesCommon = (R, stopRow) => [
  ['BPS', 'Bull put spread: sell a put and buy a lower put as the hedge (defined risk). The call side is sold unhedged; its protection is the 3× stop and the Supertrend flip'],
  ['Results / ex-dividend', `Close every open option ${R.event_close_days ?? 15} days before the stock's next results or ex-dividend date (alert type Event close); a new option whose expiry reaches that window gets a warning (not a block). Dates come from the price feed; ex-dividend dates not yet declared are estimates`],
  ['Exit · profit', `Short option premium has decayed ${R.profit_exit_decay_pct ?? 60}% or more since it was sold: book the profit (buy back)`],
  ['Strike alerts', `Near = stock price within ${R.near_strike_pct ?? 2}% of a short strike; Beyond = at or past it (in the money); Through hedge = past the hedge leg too (maximum loss)`],
  ['Expiry risk', `Stock options settle by physical delivery at expiry: any in-the-money leg within ${R.expiry_risk_days ?? 7} days of expiry (urgent in the last 3) is flagged; close it before expiry to avoid delivering or buying shares`],
  ['Hedge check', 'A short leg not covered by long legs of the same type and expiry (plus shares held, for calls) raises No hedge / Partly hedged; a long leg with no short against it (or not on the protective side of one) raises Leftover hedge'],
  stopRow,
  ['Exit · colour (priority)', 'Open structure opposite to the Supertrend colour (short call while green, short put / BPS while red) raises Exit; the RSI override never does'],
  ['Entry priority', 'Stocks needing an option trade are ranked by most recent Supertrend flip first; flips within 5 trading days are tagged NEW FLIP'],
];
const ccAlertSort = (a, b) => ccTypeOrd(a) - ccTypeOrd(b) || (a.flip_days ?? 999) - (b.flip_days ?? 999) || a.symbol.localeCompare(b.symbol);
const ccTypeOrd = a => { const i = CC_TYPE_ORDER.indexOf(a.type); return i < 0 ? 99 : i; };
// Strike alerts: stock price at/through an open short strike (BREACH), through the hedge too (EXIT) or close to it (WARN)
function ccStrikeBanner(d) {
  // OPEN by default (user, 2026-12-26: 'keep option alerts open by default'); the summary line collapses it, short Action phrases, details stay in the Alerts tab
  const hot = (d.alerts || []).filter(a => a.type === 'Beyond strike' || a.type === 'Through hedge');
  const near = (d.alerts || []).filter(a => a.type === 'Near strike');
  if (!hot.length && !near.length) return '';
  const row = a => {
    const dist = a.beyond_pct == null ? '—' : (a.beyond_pct >= 0 ? '+' : '−') + Math.abs(a.beyond_pct).toFixed(1) + '%';
    return `<tr title="${ndEsc(a.concern || '')}"><td>${ccTypePill(a)}</td><td><b class="stk">${ndEsc(a.symbol)}</b></td><td>${a.strike == null ? '' : 'Short ' + ccStrike(a.strike) + ' ' + a.opt_type}${a.hedge_strike ? ' · hedge ' + ccStrike(a.hedge_strike) : ''}</td>`
      + `<td>${a.expiry ? ndFmtDate(a.expiry) : ''}</td><td class="n">${a.spot == null ? '' : a.spot}</td><td class="n">${dist}</td><td class="n">${a.intrinsic_rs ? ndFmtRs(a.intrinsic_rs) : '—'}</td><td>${ndEsc(ccShortAlert(a)[1])}</td></tr>`;
  };
  const head = (hot.length ? `${hot.length} short strike${hot.length === 1 ? '' : 's'} reached or passed` : '') + (hot.length && near.length ? ' · ' : '') + (near.length ? `${near.length} near` : '');
  const when = d.live_prices_at ? 'live price at ' + ndEsc(String(d.live_prices_at).slice(11, 16)) + ' IST' : 'price = last close';
  return `<details open class="nd-stale ${hot.length ? 'high' : ''}" role="alert" style="padding:8px 14px;margin-bottom:10px"><summary style="cursor:pointer;display:flex;flex-wrap:wrap;align-items:center;gap:4px 14px;font-size:12.5px;list-style:none"><b>⚠ Strike alert: ${ndEsc(head)} ▾</b><span style="color:var(--text-secondary)">${when}</span></summary>`
    + `<div class="al-wrap"><table class="al-tbl" data-te="off"><thead><tr><th>Alert type</th><th>Stock</th><th>Leg</th><th>Expiry</th><th class="n">Price</th><th class="n">From strike</th><th class="n">Intrinsic</th><th>Action</th></tr></thead><tbody>${hot.concat(near).map(row).join('')}</tbody></table></div></details>`;
}

function ccSharesView(d) {
  const sh = d.shares || { rows: [] }, R = d.rules || {};
  const rows = sh.rows || [];
  const entry = sh.entries || [];
  const exits = sh.exits || [];
  const addon = rows.filter(r => r.avg_status === 'ADD');          // only what is due now; stocks in cooldown are summarised in one line, not listed as eligible
  const waiting = rows.filter(r => r.avg_status === 'WAIT');
  const cd = R.averaging_cooldown_days || 7;
  const dueOf = r => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(r.last_add || ''); if (!m) return ''; const t = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + cd)); return ' (due ' + ndFmtDate(t.toISOString().slice(0, 10)) + ')'; };
  const waitTxt = waiting.length ? `${waiting.length} more ${waiting.length === 1 ? 'is' : 'are'} green and down ${Math.abs(R.averaging_loss_pct || 6)}%+ but still in the ${cd}-day cooldown: ${waiting.map(r => r.symbol + dueOf(r)).join(', ')}.` : '';
  const invested = rows.reduce((a, r) => a + r.invested, 0), value = rows.reduce((a, r) => a + r.value, 0), pl = value - invested;
  const kpis = a2Metrics([
    ['Invested', ndFmtRs(invested), `${rows.length} stocks · market value ${ndFmtRs(value)}`],
    ['Unrealised P&L', (pl >= 0 ? '+' : '−') + ndFmtRs(Math.abs(pl)), invested ? ccSigned(pl / invested * 100) + ' on cost' : '', pl >= 0 ? 'pos' : 'neg'],
    ['Exit now', exits.length, 'Supertrend red and in profit', exits.length ? 'neg' : ''],
    ['Entry signals', entry.length, `Red to green flip on a stock you do not hold (${sh.entry_window || 7} trading days)`, entry.length ? 'pos' : ''],
    ['Averaging due', addon.filter(r => r.avg_status === 'ADD').length, 'Green, down 6%+, once a week', addon.some(r => r.avg_status === 'ADD') ? 'pos' : ''],
  ]);
  const pnl = r => `<span class="${ndPnlCls(r.pl_pct)}">${ccSigned(r.pl_pct)}</span>`;
  const lastAdd = r => r.last_add ? ndFmtDate(r.last_add) + ' (' + r.days_since_add + 'd)' : '<span style="color:var(--text-muted)">none recorded</span>';

  const exitP = ccTbl('exit', {
    title: 'Exit now', hint: 'Supertrend is red and the position is in profit: sell the whole position',
    rows: exits, search: r => r.symbol, sort: [5, -1],
    empty: 'No share is both Supertrend red and in profit. A losing position stays held, even when red.',
    cols: [
      { h: 'Stock', v: r => r.symbol, c: r => `<b class="stk">${ndEsc(r.symbol)}</b>` },
      { h: 'Qty', v: r => r.qty, c: r => r.qty, num: true },
      { h: 'Avg cost', v: r => r.avg_cost, c: r => ccP(r.avg_cost), num: true },
      { h: 'Spot', v: r => r.spot, c: r => ccP(r.spot), num: true },
      { h: 'Supertrend', v: r => r.colour, c: r => ndTrendPill(r.colour) },
      { h: 'Profit', v: r => r.pl_rs, c: r => `<span class="pnl-pos">+${ndFmtRs(r.pl_rs)}</span> <span style="color:var(--text-muted)">${ccSigned(r.pl_pct)}</span>`, num: true },
      { h: 'Flip', v: r => r.flip_date || '', c: r => ccFlip(r.flip_date, r.flip_trading_days) },
      { h: 'Sale value', v: r => r.value, c: r => ndFmtRs(r.value), num: true },
    ],
  });
  const entryT = ccTbl('entry', {
    title: 'Entry signals', hint: `Stocks you do not hold whose Supertrend flipped from red to green in the last ${sh.entry_window || 7} trading days. Size = the previous position's capital plus the profit made on it.`,
    rows: entry, search: r => r.symbol, sort: [3, 1],
    empty: `All ${rows.length} portfolio stocks are already held, so there is nothing to enter. A stock appears here after you sell it (profit exit) and its Supertrend later flips back to green.`,
    cols: [
      { h: 'Stock', v: r => r.symbol, c: r => `<b class="stk">${ndEsc(r.symbol)}</b>` },
      { h: 'Spot', v: r => r.spot, c: r => ccP(r.spot), num: true },
      { h: 'Supertrend', v: r => r.colour, c: r => ndTrendPill(r.colour) },
      { h: 'Flip', v: r => r.flip_trading_days, c: r => ccFlip(r.flip_date, r.flip_trading_days) },
      { h: 'RSI 14', v: r => r.rsi, c: r => ccRsi(r.rsi), num: true },
      { h: 'Previous capital', v: r => r.prev_capital, c: r => r.prev_capital == null ? '—' : ndFmtRs(r.prev_capital), num: true },
      { h: 'Profit made', v: r => r.prev_profit, c: r => r.prev_profit == null ? '—' : ndFmtRs(r.prev_profit), num: true },
      { h: 'Qty to buy', v: r => r.qty_to_buy, c: r => r.qty_to_buy == null ? '<span style="color:var(--amber)">You set it</span>' : `<b>${r.qty_to_buy}</b> <span style="color:var(--text-muted)">${ndFmtRs(r.entry_capital)}</span>`, num: true },
    ],
  });
  const addT = ccTbl('addon', {
    title: 'Add-on eligible', hint: `Supertrend green and down ${Math.abs(R.averaging_loss_pct || 6)}%+: buy ${(R.averaging_fraction || 0.1) * 100}% of the open quantity, once every ${R.averaging_cooldown_days || 7} days`,
    rows: addon, search: r => r.symbol, sort: [3, 1], empty: 'Nothing is due to average today.' + (waitTxt ? ' ' + waitTxt : ' No holding is both green and down enough.'),
    cols: [
      { h: 'Stock', v: r => r.symbol, c: r => `<b class="stk">${ndEsc(r.symbol)}</b>` },
      { h: 'Spot', v: r => r.spot, c: r => ccP(r.spot), num: true },
      { h: 'Avg cost', v: r => r.avg_cost, c: r => ccP(r.avg_cost), num: true },
      { h: 'P&amp;L', v: r => r.pl_pct, c: pnl, num: true },
      { h: 'Supertrend', v: r => r.colour, c: r => ndTrendPill(r.colour) },
      { h: 'Flip', v: r => r.flip_date || '', c: r => ccFlip(r.flip_date, r.flip_trading_days) },
      { h: 'Last add', v: r => r.last_add || '', c: lastAdd },
      { h: 'Add', v: r => r.add_qty, c: r => `${r.add_qty} sh · ${ndFmtRs(r.add_value_rs)}`, num: true },
    ],
  }) + (addon.length && waitTxt ? `<div class="ndm-foot">${ndEsc(waitTxt)}</div>` : '') + '<div class="ndm-foot">“Last add” comes from data/cc_adds.json, which /nd-refresh updates from the tradebook; “none recorded” means no add has been recorded, not that none happened.</div>';
  const exitSet = new Set(exits.map(e => e.symbol)), sig = r => exitSet.has(r.symbol) ? 'EXIT' : r.avg_status === 'ADD' ? 'ADD' : 'HOLD';
  const posT = ccTbl('pos', {
    title: 'Open positions', hint: 'The investment-portfolio holdings from ND',
    rows: rows, search: r => r.symbol, sort: [6, 1],
    filters: [['all', 'All positions', () => true], ['loss', 'In loss', r => r.pl_pct < 0], ['profit', 'In profit', r => r.pl_pct >= 0], ['ADD', 'Add-on due', r => r.avg_status === 'ADD'],
              ['green', 'Supertrend green', r => r.colour === 'green'], ['red', 'Supertrend red', r => r.colour === 'red']],
    cols: [
      { h: 'Stock', v: r => r.symbol, c: r => `<b class="stk">${ndEsc(r.symbol)}</b>` },
      { h: 'Qty', v: r => r.qty, c: r => r.qty, num: true },
      { h: 'Avg cost', v: r => r.avg_cost, c: r => ccP(r.avg_cost), num: true },
      { h: 'Spot', v: r => r.spot, c: r => ccP(r.spot), num: true },
      { h: 'Value', v: r => r.value, c: r => ndFmtRs(r.value), num: true },
      { h: 'P&amp;L ₹', v: r => r.pl_rs, c: r => `<span class="${ndPnlCls(r.pl_rs)}">${(r.pl_rs >= 0 ? '+' : '−') + ndFmtRs(Math.abs(r.pl_rs))}</span>`, num: true },
      { h: 'P&amp;L', v: r => r.pl_pct, c: pnl, num: true },
      { h: 'Supertrend', v: r => r.colour, c: r => ndTrendPill(r.colour) },
      { h: 'Flip', v: r => r.flip_trading_days, c: r => ccFlip(r.flip_date, r.flip_trading_days) },
      { h: 'RSI 14', v: r => r.rsi, c: r => ccRsi(r.rsi), num: true },
      { h: 'Signal', v: r => sig(r), c: r => ccPill(sig(r)) },
    ],
  });
  const cdDays = R.averaging_cooldown_days || 7, lossPct = Math.abs(R.averaging_loss_pct || 6), fracPct = Math.round((R.averaging_fraction || 0.1) * 100);
  const sharesRules = a2Panel('Share rules', 'The investment-portfolio shares (' + (rows.map(r => r.symbol).join(', ') || '—') + '). Edit nd-live/data/cc_config.json to change; shown here as applied',
    a2Rows([
      ['Exit', 'Supertrend is red AND the position is in profit: sell the whole position. A red stock that is in loss is held, never sold'],
      ['Entry', `Supertrend flips from red to green (within the last ${sh.entry_window || 7} trading days) on a stock you do not hold. Size = the previous position's capital plus the profit made on that stock last time, rounded down to whole shares (minimum 1). A stock with no recorded previous trade: you set the quantity`],
      ['Averaging (add)', `Supertrend is green and the open loss is worse than −${lossPct}%: buy ${fracPct}% of the shares held (minimum 1), at most once every ${cdDays} days`],
      ['Last add date', 'Taken from the tradebook (cc_adds.json), so a missed refresh can show an add as due again'],
      ['Stop loss', 'None. Losers are held until the Supertrend is red and the position is in profit'],
      ['Orders', 'Placed after the close as after-market orders for the next open. Buys: limit at the signal day high, capped at close + 2%. Exit: market order at the open (all through the /nd-order skill)'],
    ]));
  const bar = ccTabBar('cc-stabs', [['exit', 'Exit Now', exits.length], ['entry', 'Entry Signals', entry.length], ['addon', 'Add-on Eligible', addon.length], ['pos', 'Open Positions', rows.length], ['rules', 'Rules', null]], 'ccSTab');
  return kpis + bar + `<div id="cc-sv-exit" class="a2-view">${exitP}</div><div id="cc-sv-entry" class="a2-view">${entryT}</div><div id="cc-sv-addon" class="a2-view">${addT}</div><div id="cc-sv-pos" class="a2-view">${posT}</div><div id="cc-sv-rules" class="a2-view">${sharesRules}</div>`;
}

function ccZTab(name) { ccTop(['legs', 'rules', 'cover'].includes(name) && document.getElementById('cc-ov-' + name) ? name : 'alerts'); }
// IC covered-call eligibility (user, 2026-12-07: 'show covered call eligible stocks'): a stock is eligible when the shares held cover at least one full lot not already used by a short call. Information only: no premium, rule or order uses it.
function ccCoverRows(d) {
  const H = (window._icH && window._icH.rows) || [], hm = Object.fromEntries(H.map(r => [r.symbol, r]));
  return (d.stocks || []).filter(s => hm[s.symbol] && (s.expiries || [])[0] && s.expiries[0].lot).map(s => {
    const h = hm[s.symbol], lot = s.expiries[0].lot, held = Math.floor(h.qty / lot);
    const shortQ = (s.legs || []).filter(l => l.side === 'SHORT' && l.type === 'CE').reduce((a, l) => a + (l.qty || 0), 0), usedL = Math.ceil(shortQ / lot - 1e-9), free = Math.max(0, held - usedL);
    const ha = s.ha_colour, vs = (s.v3 || {}).vs, below = vs != null && vs < 0, ban = ccInBan(s.symbol), ev = (s.events || []).filter(e => { const n = Math.round((new Date(e.date + 'T00:00:00') - new Date(new Date().toISOString().slice(0, 10) + 'T00:00:00')) / 864e5); return n >= 0 && n <= 7; });
    let fit, cls = '', act;
    if (held < 1) { fit = 'Under 1 lot'; act = `Hold ${h.qty.toLocaleString('en-IN')} of ${lot.toLocaleString('en-IN')} shares: ${(lot - h.qty).toLocaleString('en-IN')} more make one lot`; }
    else if (usedL > held) { fit = 'Over-sold'; cls = 'neg'; act = `${usedL} lots of calls sold against ${held} lot${held > 1 ? 's' : ''} of shares: ${usedL - held} lot${usedL - held > 1 ? 's are' : ' is'} naked`; }
    else if (free < 1) { fit = 'Fully covered'; act = `${usedL} lot${usedL > 1 ? 's' : ''} already sold against the shares`; }
    else if (ban || ev.length) { fit = 'Blocked'; cls = 'neg'; act = ban ? 'In the F&O ban' : ev.map(e => e.label + ' ' + ndFmtDate(e.date)).join(', ') + ' inside 7 days'; }
    else if (ha === 'red' && below) { fit = 'Good'; cls = 'pos'; act = `Sell ${free} lot${free > 1 ? 's' : ''} of calls: candle red and below its 50 EMA`; }
    else if (ha === 'red') { fit = 'Fair'; act = 'candle red but still above its 50 EMA: wait for the cross, or sell ' + free + ' lot' + (free > 1 ? 's' : '') + ' now'; }
    else { fit = 'Not now'; act = 'candle green: no pullback to sell into'; }
    if (free >= 1 && fit !== 'Blocked' && h.unrealised_pct < -10) act += ' · below cost (' + Math.round(h.unrealised_pct) + '%): a strike above cost ' + h.avg_cost.toFixed(1) + ' sits far out of the money';
    else if (free >= 1 && fit !== 'Blocked') act += ' · strike above your cost ' + h.avg_cost.toFixed(1);
    return { symbol: s.symbol, qty: h.qty, lot, held, usedL, free, fit, cls, act, pl: h.unrealised_pct, yld: h.yield_on_value_pct, cost: h.avg_cost, ord: { Good: 0, Fair: 1, Blocked: 2, 'Not now': 3, 'Over-sold': 4, 'Fully covered': 5, 'Under 1 lot': 6 }[fit] };
  });
}
function ccCoverView(d) {
  if (window._icH === undefined) { window._icH = null; fetch(((WORKSPACES.ic || {}).holdingsUrl) + '?t=' + Date.now()).then(r => r.ok ? r.json() : null).then(j => { window._icH = j; if (WS.id === 'ic' && window._cc) ccRender(window._cc); }).catch(() => {}); }
  if (!window._icH) return { n: null, html: '' };
  const rows = ccCoverRows(d), elig = rows.filter(r => r.free >= 1);
  const age = window._icH.holdings_age_days, pill = r => `<b class="${r.cls}">${ndEsc(r.fit)}</b>`;
  const t = ccTbl('cover', {
    title: 'Covered calls', hint: 'Eligible = the shares you hold cover at least one full lot that no short call already uses. Good = candle red and below its 50 EMA (selling into weakness), Fair = candle red above the EMA, Not now = candle green. Holdings as of ' + ndFmtDate(window._icH.holdings_as_of) + (age != null ? ' (' + age + ' days ago)' : '') + '; no option prices are pulled, so premiums are not shown. Information only.',
    rows, search: r => r.symbol, empty: 'No holdings with listed options.', sort: [-1, 1], defKey: r => r.ord * 1e6 - r.free, fixed: true,
    filters: [['elig', 'Eligible (1+ free lot)', r => r.free >= 1], ['all', 'All holdings with options', () => true], ['under', 'Under 1 lot', r => r.held < 1], ['over', 'Over-sold', r => r.fit === 'Over-sold']], defFilter: 'elig',
    cols: [
      { h: 'Stock', v: r => r.symbol, c: r => ccStk(r.symbol), txt: true, w: 130 },
      { h: 'Fit', v: r => r.ord, c: pill, ctr: true, w: 100 },
      { h: 'Free lots', v: r => r.free, c: r => r.free ? '<b>' + r.free + '</b> <span style="color:var(--text-muted)">of ' + r.held + '</span>' : ccDash, ctr: true, w: 84 },
      { h: 'Shares / lot', v: r => r.qty / r.lot, c: r => r.qty.toLocaleString('en-IN') + ' <span style="color:var(--text-muted)">/ ' + r.lot.toLocaleString('en-IN') + '</span>', ctr: true, w: 130 },
      { h: 'Vs cost', v: r => r.pl, c: r => ccPctCell(r.pl, 'Unrealised gain / loss on cost, avg ' + r.cost.toFixed(2)), ctr: true, w: 80 },
      { h: 'Supertrend', v: r => ccTrendOf(r.symbol), c: ccStCell, txt: true, ctr: true, w: 96 },
      { h: 'HA', v: r => ((window._ccHa || {})[r.symbol] || {}).c || '', c: ccHaCell, txt: true, ctr: true, w: 118 },
      ccEmaArrowCol(),
      { h: 'Yield', v: r => r.yld, c: r => r.yld != null ? r.yld.toFixed(1) + '%' : ccDash, ctr: true, w: 66 },
      { h: 'Action', v: r => r.act, txt: true, nw: 300, c: r => ndEsc(r.act) },
    ],
  });
  return { n: elig.length, html: t };
}
function ccAzView(d) {
  const S = d.stocks || [], R = d.rules || {}, C = d.counts || {};
  const ic = WS.id === 'ic', nd = WS.id === 'nd', rcmd = ic ? '/ic-refresh' : nd ? '/nd-refresh' : '/az-refresh', dir = ic ? 'ic-live' : nd ? 'nd-live' : 'az-live', who = ic ? 'IC' : nd ? 'ND' : 'AZ';
  const PO = d.positions || { fetched_at: d.positions_fetched, legs: d.legs_count || 0, track_from: (d.rules || {}).track_from || '2026-11-01', ignored_legs: 0 };
  const zLegs = S.flatMap(s => (s.legs || []).map(l => ({ ...l, symbol: l.symbol || s.symbol })));
  const zMtm = zLegs.reduce((a, l) => a + (l.pnl_rs || 0), 0);
  const zNear = zLegs.filter(l => l.side === 'SHORT').sort((a, b) => Math.abs(a.dist_pct) - Math.abs(b.dist_pct))[0];
  const tierRows = ccTierRows(d), tn = k => tierRows.filter(r => r.tier === k).length;
  const kpis = a2Metrics(ccBare([
    ccV3On0(d) ? ccV3EntryCard(d) : ['Entry signals', tierRows.length, `Tier 1: ${tn(1)} · Tier 2: ${tn(2)} · Tier 3: ${tn(3)} · Tier 4: ${tn(4)} · Tier 5: ${tn(5)} · Supertrend only, open-leg stocks left out`],
    ...ccEmaCards(d),
    ['Open option legs', PO.legs || 0, 'Expiries from ' + ndFmtDate(PO.track_from) + ' · ' + (PO.ignored_legs || 0) + ' earlier legs ignored'],
    ['Act now', ccActNow(d), ccActNowSub(d), ccActNowBad(d) ? 'neg' : ''],
    ['Nearest short strike', zNear ? ccSigned(zNear.dist_pct) : '—', zNear ? `${zNear.symbol} ${ccStrike(zNear.strike)}${zNear.type} · ${ccSD(zNear.expiry)}` : 'No short legs', zNear && Math.abs(zNear.dist_pct) < 5 ? 'neg' : ''],
    ['Options MTM', (zMtm >= 0 ? '+' : '−') + ndFmtRs(Math.abs(zMtm)), 'Unrealised on the legs (broker P&L)', zMtm >= 0 ? 'pos' : 'neg'],
  ]));
  const S_legs = S.flatMap(s => (s.legs || []).map(l => ({ ...l, stock: s })));
  const struct = s => s.desired === 'PUT_SPREAD' ? 'BPS' : 'Sell call';
  ccPrio(S);
  const sigT = ccTbl('zsignals', {
    title: 'Signals', hint: 'Act now first (most recent flip on top). Click a row for spot, RSI, lot size and expiry. BPS = bull put spread. Strikes and premiums are not shown: pick the 0.10-delta strike in your broker app.',
    rows: nd ? S.filter(s => s.status !== 'NO_DATA') : S, search: s => s.symbol, empty: 'No stock data.', sort: [-1, 1], defKey: s => s.prio == null ? 9999 : s.prio, filters2: ccSigFilters2, fixed: true,
    rowKey: s => s.symbol, detail: s => ccSigDetail(s, d),
    filters: ccSigFilters(true),
    cols: ccSigCols(d),
  });
  const lvlOrd = { EXIT: 0, BREACH: 1, WARN: 2 };
  const alertsT = ccActionsBox(d, 'zal', tierRows, true), nAct = ccActRows(d, tierRows).length;
  let trades = ccTrades(S, d.alerts, R); if (window._ccV3On) trades = ccMergeTrades(trades);
  const legT = ccTbl('zlegs', {
    title: 'Open positions', hint: 'One row per trade, from the ' + who + ' positions' + (ic ? ' (keyed from the IC positions screen)' : ' call') + ' (expiries from ' + ndFmtDate(PO.track_from) + ' onwards). P&L = the whole position (short and hedge legs of that expiry), with the stock\'s total across all its option legs underneath when it differs. To strike = how far the price is from the short strike (red under 3%). Decayed = share of the short premium already earned (book profit at ' + (R.profit_exit_decay_pct ?? 70) + '%). Action lists every step that applies, most urgent first. Click a row for its legs. BPS = bull put spread, CS = sold call.',
    rows: trades, search: t => t.symbol, empty: `No open option legs with an expiry from ${ndFmtDate(PO.track_from)} onwards in the ${who} positions.`, sort: [-1, 1], defKey: t => t.subs ? Math.min(...t.subs.map(x => ccTradeAct(x)[1])) : ccTradeAct(t)[1],
    rowKey: t => t.key, detail: ccTradeDetail, filters: ccTradeFilters, cols: ccTradeCols(), fixed: true,
  });
  const rulesPanel = a2Panel('Option rules', 'Edit ' + dir + '/data/cc_config.json to change; shown here as applied',
    a2Rows((R.rsi_override === false || !ic ? [
      ['Green', `BPS (sell a put, buy ${R.hedge_strikes_below} listed strikes lower)`],
      ['Red', 'Sell the call only'],
      ['RSI', 'No RSI. Options follow the v3 Candle rule; the Supertrend colour is not an option signal (since 2026-12-07)'],
    ].concat(ic ? [] : [['Entry tiers', 'Tier 1 flipped on the latest session · Tier 2 flipped 1–5 trading days ago · Tier 3 within 30 days · Tier 4 within 90 days · Tier 5 older than 90 days. Stocks with open option legs are left out']]) : [
      ['RSI above ' + R.rsi_sell_call_above, `Sell the ${R.short_call_delta} delta call, whatever the Supertrend colour`],
      ['RSI below ' + R.rsi_sell_put_below, `BPS (sell the ${R.short_put_delta} delta put, buy ${R.hedge_strikes_below} listed strikes lower), whatever the colour`],
      ['Otherwise · green', 'BPS'],
      ['Otherwise · red', `Sell the ${R.short_call_delta} delta call only`],
    ]).concat([
      ['Expiry', (d.show_expiries || []).map(ndFmtDate).join(', ') || '—'],
      ['Exit · premium', `Short option price reaches ${R.stop_premium_multiple}× the premium sold`],
      ['Exit · colour', 'Supertrend colour changes against the colour at entry (the colour when the legs were first seen): close the structure and open the opposite one'],
      ['Positions', ic ? 'Open legs are keyed by hand from the IC positions screen (no MCP connector): paste the screen again to refresh them, otherwise they go stale' : 'Open legs with an expiry on/after ' + ndFmtDate(PO.track_from) + ' come from the ' + who + ' MCP positions call; earlier expiries are ignored'],
      ['Universe', ic ? 'The IC dividend universe: only the stocks with listed options appear here' : nd ? 'The ND option universe (the investment-portfolio stocks with listed options)' : 'All Nifty F&O stocks except ' + ((d.excluded || []).join(', ') || 'none')],
    ]).concat(ccRulesCommon(R, ic ? ['Stop protection', 'Not tracked for IC: place and watch the 3× stop in IC'] : nd ? ['Stop protection', 'Each naked short should have a super order stop leg (about 3× the sold price); an orphaned or missing one raises Invalid stop order / No stop placed (scan_super_orders.py, the nd-superorder skill)'] : ['Stop protection', 'AZ: naked short PUTS take a buy-back GTT (stop 3× + profit target) and spread shorts a stop-only GTT; a naked short CALL takes NO GTT (user, 2026-12-23): it raises Call 2 strikes (close it or buy a hedge call) once the price is within 2 listed strikes below the sold strike. An invalid or missing GTT raises Invalid GTT / No GTT placed (scan_gtts.py, the az-gtt-order skill)']))));
  const foot = `<div class="d2-edge-foot" style="border:0">Market data ${ndFmtDate(d.market_data_date)} · no option quotes are pulled, so strikes and premiums for new trades are not shown · positions fetched ${PO.fetched_at ? ndFmtDate(String(PO.fetched_at).slice(0, 10)) : (ic ? 'never (upload not connected yet)' : 'never (run ' + rcmd + ')')}.</div>`;
  const cover = ic ? ccCoverView(d) : null; window._ccCoverN = cover ? cover.n : null;
  const bar = ccTopBar(window._ccSegs || [], trades.length, nAct);
  const allStocks = `<details class="cc-allstocks" style="margin-top:12px"><summary style="cursor:pointer;font-size:12.5px;color:var(--text-secondary)">All stocks (${S.length}): trend, flip, open legs, events</summary>${sigT}</details>`;
  return ccStrikeBanner(d) + kpis + bar + `<div id="cc-ov-alerts" class="a2-view">${alertsT}</div><div id="cc-ov-legs" class="a2-view">${legT}${allStocks}</div>` + (cover ? `<div id="cc-ov-cover" class="a2-view">${cover.html}</div>` : '') + `<div id="cc-ov-rules" class="a2-view">${rulesPanel}${foot}</div>`;
}

function ccRender(d) {
  if (window._ccWs && window._ccWs !== WS.id) { window._cc = null; ccRefresh(false); return; }   // never paint another broker's data in this broker's view
  try { const c = WS.data[WS.id]; if (c) ndRenderStale(c); } catch (e) {}
  const asof = document.getElementById('cc-asof');
  wsPaintFresh();
  const ic = WS.id === 'ic', zer = WS.id === 'az' || ic, tabs = document.getElementById('cc-tabs');
  if (tabs) tabs.style.display = zer ? 'none' : '';
  if (ic && asof) { asof.style.display = 'none'; icHeaderFresh(d, d); }   // IC shows the same two header lines as ND / AZ (user, 2026-12-07)
  const pg = document.getElementById('page-covcall');
  if (pg) {
    const h1 = pg.querySelector('h1'); if (h1) h1.textContent = WS.id === 'nd' ? 'Wheel' : 'Options';
    pg.querySelector('.d2-eyebrow').textContent = ic ? 'IC workspace · dividend portfolio options' : zer ? 'AZ workspace · Nifty F&O option selling' : 'ND workspace · investment portfolio wheel';
    pg.querySelector('.d2-sub').textContent = zer ? 'Options v3 rules (same on AZ, ND and IC): Close vs its 50 EMA with a clean candle decides entries, hedges and exits. Open legs ' + (ic ? 'come from the uploaded IC positions (not connected yet).' : 'from the tracking start date are checked against the live price.')
      : 'Wheel (user 2026-12-31): buy a fraction of one lot per week while 5% or more below the 50-day EMA, then sell a covered call about 5% out of the money by hand. Open v3 spreads stay listed until they expire. Shares: entries, exits and averaging for the investment portfolio.';
  }
  if (zer) {
    document.getElementById('cc-root').innerHTML = ccAzView(d);
    Object.keys(CC_T).forEach(ccTblApply);
    let zt = null; try { zt = localStorage.getItem('tj_ccz_tab'); } catch (e) {}
    ccZTab(zt && zt !== 'signals' ? zt : 'alerts');
    todayAfterCc();
    return;
  }
  document.getElementById('cc-root').innerHTML =
    `<div id="cc-v-options" class="a2-view"><div id="ndw-root"></div>${ccAzView(d)}</div><div id="cc-v-shares" class="a2-view">${ccSharesView(d)}</div>`;
  Object.keys(CC_T).forEach(ccTblApply);
  if (typeof ndwEnsure === 'function') ndwEnsure(d);   // ND Wheel panel above the open option book (user 2026-12-31)
  let t = 'options', ot = 'alerts', st = 'entry';
  try { t = localStorage.getItem(CC_TAB_KEY) || t; ot = localStorage.getItem(CC_OTAB_KEY) || ot; st = localStorage.getItem(CC_STAB_KEY) || st; } catch (e) {}
  ccTab(t); ccOTab(ot); ccSTab(st);
  todayAfterCc();
}

// ── Generic table controls: search + filter + click-to-sort + CSV export + row count, same behaviour as the Covered Call tables ──
// Applied automatically to list tables (3+ columns, or any Swing Trading blotter) on Swing Trading, Performance, Analysis and Dashboard.
// Rows with a colspan cell or the p2-total class are kept in place (group headers, empty states, totals).
const TE_SCOPES = '#page-ndlive, #page-performance2, #page-analysis2, #page-dashboard2';
let teTimer = null;
function teNum(txt) {
  const t = String(txt).replace(/[₹,%\s+×]/g, '').replace(/[−–]/g, '-').replace(/(\d)(k|L|Cr|d)$/i, '$1');
  return /^-?\d+(\.\d+)?$/.test(t) ? parseFloat(t) : null;
}
const teDateVal = txt => { const m = /^(\d{1,2})-([A-Za-z]{3})-(\d{2})$/.exec(String(txt).trim()); return m ? Date.UTC(2000 + +m[3], P2_MONTHS.findIndex(x => x.toLowerCase() === m[2].toLowerCase()), +m[1]) : null; };
function teRows(t) { return [...(t.tBodies[0] ? t.tBodies[0].rows : [])]; }
const teIsData = tr => !tr.classList.contains('p2-total') && ![...tr.cells].some(c => c.colSpan > 1);
function teSig(t) { const r = teRows(t); return r.length + ':' + r.reduce((a, x) => a + x.textContent.length, 0); }
function teApply(t) {
  const st = t._te, rows = teRows(t), data = rows.filter(teIsData), pinned = rows.filter(r => !teIsData(r));
  data.forEach((r, i) => { if (r.dataset.teI == null) r.dataset.teI = i; });
  const q = st.q.trim().toLowerCase();
  const key = (r, c) => { const x = r.cells[c] ? r.cells[c].textContent.trim() : ''; const d = teDateVal(x), n = teNum(x); return d != null ? d : n != null ? n : x; };
  let sorted = data.slice();
  if (st.col != null) sorted.sort((a, b) => { const x = key(a, st.col), y = key(b, st.col); const r = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), undefined, { numeric: true }); return r * st.dir || a.dataset.teI - b.dataset.teI; });
  else sorted.sort((a, b) => a.dataset.teI - b.dataset.teI);
  const tb = t.tBodies[0]; sorted.concat(pinned).forEach(r => tb.appendChild(r));
  if (st.sortOnly) { [...t.querySelectorAll('thead th')].forEach((th, i) => { th.querySelectorAll('.te-arrow').forEach(a => a.remove()); if (st.col === i) th.insertAdjacentHTML('beforeend', `<span class="te-arrow">${st.dir > 0 ? ' ▲' : ' ▼'}</span>`); }); return; }
  let shown = 0;
  sorted.forEach(r => {
    const ok = (!q || r.textContent.toLowerCase().includes(q)) && (st.f === '' || (r.cells[st.fc] && r.cells[st.fc].textContent.trim() === st.f));
    r.style.display = ok ? '' : 'none'; if (ok) shown++;
  });
  st.count.textContent = data.length ? (shown === data.length ? `${shown} row${shown === 1 ? '' : 's'}` : `${shown} of ${data.length} rows shown`) + ' · click a header to sort' : '';
  [...t.querySelectorAll('thead th')].forEach((th, i) => { th.querySelectorAll('.te-arrow').forEach(a => a.remove()); if (st.col === i) th.insertAdjacentHTML('beforeend', `<span class="te-arrow">${st.dir > 0 ? ' ▲' : ' ▼'}</span>`); });
}
function teFilterOptions(t) {
  const st = t._te, data = teRows(t).filter(teIsData); if (data.length < 2) { st.sel.style.display = 'none'; return; }
  const ncol = Math.max(...data.map(r => r.cells.length));
  for (let c = 0; c < ncol; c++) {
    const vals = data.map(r => (r.cells[c] ? r.cells[c].textContent.trim() : '')).filter(Boolean);
    const set = [...new Set(vals)];
    if (set.length >= 2 && set.length <= 8 && set.length < vals.length && vals.every(v => teNum(v) == null && teDateVal(v) == null)) {
      const head = t.querySelectorAll('thead th')[c], label = head ? head.textContent.replace(/[▲▼]/g, '').trim() : 'value';
      st.fc = c; st.sel.innerHTML = `<option value="">All · ${ndEsc(label)}</option>` + set.sort().map(v => `<option value="${ndEsc(v)}"${v === st.f ? ' selected' : ''}>${ndEsc(v)}</option>`).join('');
      if (!set.includes(st.f)) st.f = '';
      st.sel.style.display = ''; return;
    }
  }
  st.sel.style.display = 'none'; st.f = '';
}
function teAttach(t) {
  const host = t.closest('.table-wrap, .p2-scroll') || t;
  const sortOnly = t.classList.contains('nd-blotter');   // Swing Trading tables already have their own search / filter / export
  const bar = document.createElement('div'); bar.className = 'te-bar';
  bar.innerHTML = '<input type="search" placeholder="Search…"><select aria-label="Filter column" style="display:none"></select><span class="te-count"></span>';
  if (!sortOnly) host.parentNode.insertBefore(bar, host);
  const st = t._te = { q: '', f: '', fc: 0, col: null, dir: 1, sortOnly, sel: bar.querySelector('select'), count: bar.querySelector('.te-count') };
  if (!sortOnly) bar.querySelector('input').addEventListener('input', e => { st.q = e.target.value; teApply(t); });
  st.sel.addEventListener('change', e => { st.f = e.target.value; teApply(t); });
  t.addEventListener('click', e => {
    const th = e.target.closest('thead th'); if (!th || !t.contains(th)) return;
    const i = th.cellIndex; if (st.col === i) st.dir = -st.dir; else { st.col = i; st.dir = 1; }
    teApply(t);
  });
  const nameEl = t.closest('.d2-panel, .a2-panel, .card, .nd-panel, section') || t.parentNode;
  const title = nameEl && nameEl.querySelector('.d2-title, .a2-title, h3, .card-title, .ndm-title');
  t.dataset.teName = (title ? title.textContent : t.id) || 'table';
  t.dataset.te = '1'; t.dataset.teSig = '';
}
function teScan() {
  document.querySelectorAll(TE_SCOPES).forEach(scope => scope.querySelectorAll('table').forEach(t => {
    if (t.dataset.te === 'off' || t.closest('#cc-root') || t.closest('.d2-attn-drawer') && !t.closest('.d2-attn-drawer').offsetParent) return;
    if (!t.dataset.te) {
      const cols = t.querySelectorAll('thead th').length || (t.rows[0] ? t.rows[0].cells.length : 0);
      const dataRows = teRows(t).filter(teIsData).length;
      if (!(t.classList.contains('nd-blotter') || (cols >= 3 && dataRows >= 11))) return;
      teAttach(t);
    }
    const sig = teSig(t);
    if (t.dataset.teSig !== sig) {
      [...t.querySelectorAll('thead th')].forEach(th => th.classList.add('te-sort'));
      teRows(t).forEach(r => { delete r.dataset.teI; });
      if (!t._te.sortOnly) teFilterOptions(t); t.dataset.teSig = sig; teApply(t); t.dataset.teSig = teSig(t);
    }
  }));
}
function teInit() {
  const kick = () => { clearTimeout(teTimer); teTimer = setTimeout(teScan, 150); };
  document.querySelectorAll(TE_SCOPES).forEach(sc => new MutationObserver(kick).observe(sc, { childList: true, subtree: true }));
  kick();
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', teInit); else teInit();


// ── Touch: tap a stock or fund name to open its chart as a bottom sheet (user 2026-12-31 UI review) ──
// The hover popups of the Wheel, Dividends, Today, Momentum, Options and MF pages are built by their own mouseover handlers; on a touch screen this bridge fires that same
// mouseover on a tap, the CSS under (hover: none) places the popup as a sheet at the bottom, and a tap outside, on the sheet's title or on the same name again closes it
// (it sends the matching mouseout so each handler resets its own state). Dragging a finger over a chart moves its readout like a mouse does.
(function touchChartSheet() {
  if (!window.matchMedia || !window.matchMedia('(hover: none), (pointer: coarse)').matches) return;
  const TRG = 'b.stk, .icx-hv, .ndw-hv, .azw-hv, td.stock-name, b.cc-op, b.mf-hv', POP = '.cc-hapop, .cc-oppop', CH = 'svg.icx-chart, svg.mf-chart, svg.nf-chart';
  let open = null, passing = false;
  document.documentElement.classList.add('touch-ui');   // some popups test :hover, which a finger never sets
  const fire = (t, type, x) => t.dispatchEvent(new MouseEvent(type, Object.assign({ bubbles: true, cancelable: true, view: window }, x || {})));
  const shownNow = () => [...document.querySelectorAll(POP)].some(p => p.style.display && p.style.display !== 'none');
  const hideSheet = () => { if (!open) return; const t = open; open = null; passing = true; try { fire(t, 'mouseout'); } finally { passing = false; } document.querySelectorAll(POP).forEach(p => { p.style.display = 'none'; }); };
  // the page's own mouseout would close the sheet as soon as the emulated pointer leaves the name; on touch only the taps above close it
  document.addEventListener('mouseout', e => { if (!passing && e.target.closest && (e.target.closest(TRG) || e.target.closest(POP))) e.stopImmediatePropagation(); }, true);
  document.addEventListener('click', e => {
    const c = e.target.closest ? e.target : null; if (!c) return;
    if (c.closest(POP)) { if (c.closest('.hd, .ph')) hideSheet(); return; }
    const t = c.closest(TRG);
    if (!t) { hideSheet(); return; }
    if (open === t && shownNow()) { hideSheet(); return; }   // a second tap closes the sheet and, on a chip with its own action, lets that action run
    if (open && open !== t) hideSheet();
    open = t; fire(t, 'mouseover');
    if (t.classList.contains('d2-ch')) { e.stopImmediatePropagation(); e.preventDefault(); }   // first tap on a Today chip previews its chart; the second tap does what the chip does
  }, true);
  const scrub = e => { const s = e.target.closest && e.target.closest(CH), tc = e.touches && e.touches[0]; if (!s || !tc) return; fire(s, 'mousemove', { clientX: tc.clientX, clientY: tc.clientY }); };
  document.addEventListener('touchstart', scrub, { passive: true }); document.addEventListener('touchmove', scrub, { passive: true });
})();
