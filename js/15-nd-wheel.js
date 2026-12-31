// ── ND Wheel (user 2026-12-31): the Options tab of the ND workspace became a Wheel tab like IC's. The 14 option stocks are bought a fraction of ONE F&O lot per week while 5%+ below their
// 50-day EMA until a full lot is held, then a covered call about 5% out of the money is sold by hand. Reads nd-live/data/nd_wheel.json (nd-live/scripts/refresh_nd_wheel.py); shares, lots and open
// call legs come from the covered-call data already loaded for this page. The v3 spread book stays listed below, read-only, until it expires. Information only. ──
const ndw = { j: null, stage: 'all' };
async function ndwEnsure(d) {
  const root = document.getElementById('ndw-root'); if (!root) return;
  try {
    if (!ndw.j) { const r = await fetch('nd-live/data/nd_wheel.json?t=' + Date.now()); if (!r.ok) throw new Error('nd_wheel.json HTTP ' + r.status); ndw.j = await r.json(); }
    ndwRender(d);
  } catch (e) { root.innerHTML = '<div class="a2-pending"><b>Could not load the ND wheel data.</b><br>' + ndEsc(e.message) + ' — run python nd-live/scripts/refresh_nd_wheel.py to generate it.</div>'; }
}
function ndwStage(s) { ndw.stage = s; ndwRender(window._cc); }
function ndwCalls(d) {   // open short calls per stock from the covered-call legs (expired legs ignored)
  const out = {}; if (!d) return out; const asof = d.as_of || d.market_data_date || '';
  (d.stocks || []).forEach(s => (s.legs || []).forEach(l => { if (l.type === 'CE' && l.side === 'SHORT' && (!asof || l.expiry >= asof)) (out[s.symbol] = out[s.symbol] || []).push(l); }));
  return out;
}
function ndwRender(d) {
  const root = document.getElementById('ndw-root'), J = ndw.j; if (!root || !J) return;
  const W = J.wheel || [], otm = (J.rules || {}).call_otm_pct || 5, call = ndwCalls(d), rs = v => '₹' + Math.round(v || 0).toLocaleString('en-IN');
  const info = r => {
    const cl = call[r.symbol] || [], pl = r.plan;
    if (pl.status === 'no_lot') return { st: 'nolot', rank: 5, txt: '<span class="icx-dim">Hold only: no F&amp;O lot</span>' };
    if (pl.status === 'full' || (r.lot && cl.length && r.held >= r.lot)) {
      const lots = Math.floor(r.held / r.lot);
      if (cl.length) {
        const c = cl.slice().sort((a, b) => a.strike - b.strike)[0], dd = Math.round((new Date(c.expiry) - new Date(J.as_of)) / 86400000), o = (c.strike / r.close - 1) * 100, br = r.close >= c.strike;
        return { st: br ? 'breach' : 'open', rank: br ? 0 : 2, txt: (br ? '<b style="color:var(--red)">Call breached</b> · ' : '<b style="color:var(--green)">Call open</b> · ') + c.strike + ' CE · ' + ndFmtDate(c.expiry) + ' · ' + dd + 'd · ' + (br ? 'roll out or let it go (your call)' : (o > 0 ? '+' : '') + o.toFixed(1) + '% out of the money') };
      }
      return { st: 'sell', rank: 1, txt: '<b style="color:var(--amber)">Full lot: sell ' + lots + ' call lot' + (lots === 1 ? '' : 's') + '</b> · about ' + otm + '% out of the money = ' + icNum(r.close * (1 + otm / 100), 0) + ' or the next strike above' };
    }
    return { st: 'build', rank: 3, txt: pl.status === 'buy' ? '<b style="color:var(--red)">Buy ' + pl.shares.toLocaleString('en-IN') + ' sh</b> (' + pl.tenths + '/10 of a lot) · ' + rs(pl.rs) + ' · lot ' + Math.round((r.held + pl.shares) / r.lot * 100) + '% after' : '<span class="icx-dim">Wait: not 5% below the EMA</span>' };
  };
  const R = W.map(r => Object.assign({ r }, info(r))), cnt = k => R.filter(x => k === 'all' || x.st === k).length, buys = W.filter(r => r.plan.status === 'buy');
  const stages = [['all', 'All'], ['breach', 'Call breached'], ['sell', 'Full lot · sell a call'], ['open', 'Call open'], ['build', 'Building a lot'], ['nolot', 'Hold only']];
  let h = '<section class="d2-panel" style="margin-bottom:13px"><div class="d2-panel-head"><div><div class="d2-title">This week\'s wheel buys</div><div class="d2-hint">' + (buys.length
    ? 'A fraction of one lot per stock, by how far it sits below its ' + J.ema_days + '-day EMA, until a full lot is held. ' + rs(J.wheel_buy_total_rs) + ' in total.' : 'No wheel stock is 5% or more below its ' + J.ema_days + '-day EMA, so nothing to buy this week.') + '</div></div></div>';
  if (buys.length) h += '<div style="overflow-x:auto"><table class="a2-t"><thead><tr><th class="txt">Stock</th><th>Depth</th><th>Fraction</th><th>Buy (shares)</th><th>Value</th><th>Lot after</th></tr></thead><tbody>'
    + buys.slice().sort((a, b) => b.depth_pct - a.depth_pct).map(r => '<tr><td class="txt"><b>' + ndEsc(r.symbol) + '</b></td><td>' + r.depth_pct.toFixed(1) + '% below</td><td>' + r.plan.tenths + '/10 of a lot</td><td>' + r.plan.shares.toLocaleString('en-IN')
    + '</td><td>' + rs(r.plan.rs) + '</td><td>' + Math.round((r.held + r.plan.shares) / r.lot * 100) + '%</td></tr>').join('') + '</tbody></table></div>';
  h += '</section><div class="mf-range icx-stages" role="group" aria-label="Wheel stage">' + stages.map(s => '<button class="d2-chip d2-chip-btn' + (s[0] === ndw.stage ? ' mf-on' : '') + '" onclick="ndwStage(\'' + s[0] + '\')" aria-pressed="' + (s[0] === ndw.stage) + '">' + s[1] + ' <b>' + cnt(s[0]) + '</b></button>').join('') + '</div>';
  const list = R.filter(x => ndw.stage === 'all' || x.st === ndw.stage).sort((a, b) => a.rank - b.rank || (b.r.lot ? b.r.held / b.r.lot : 0) - (a.r.lot ? a.r.held / a.r.lot : 0) || a.r.symbol.localeCompare(b.r.symbol));
  h += '<div class="icx-list"><div class="icx-lh"><span>Stock</span><span>Shares toward one lot</span><span>Dip below the ' + J.ema_days + '-day EMA</span><span>What to do</span></div>'
    + list.map(x => { const r = x.r; return '<div class="icx-row icx-' + x.st + '"><div class="icx-s"><b>' + ndEsc(r.symbol) + '</b><span>' + icNum(r.close) + '</span></div>' + icxMeter(r.held, r.lot) + icxGauge(r.depth_pct, r.below, r.enough_history) + '<div class="icx-do">' + x.txt + '</div></div>'; }).join('')
    + (list.length ? '' : '<div class="icx-row"><span class="icx-dim">No stock in this stage.</span></div>') + '</div>';
  h += '<div class="d2-edge-foot" style="border:0">Shares held and lots come from the latest ND holdings pull; open call legs from the ND positions pull. Close of ' + ndFmtDate(J.as_of) + '. The open v3 spreads below stay until they expire; no new spread is opened by a signal.</div>'
    + '<div class="d2-title" style="margin:18px 0 6px">Open option book <span class="icx-dim" style="font-weight:400">· v3 spreads, read-only until they expire</span></div>';
  root.innerHTML = h;
}
