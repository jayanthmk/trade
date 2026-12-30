// ── MF workspace (user 2026-12-30): mutual funds, accumulate units when a fund is down. Daily NAV chart with the 50-day EMA per fund, and an alert
// for every fund whose latest NAV is below its EMA (buy a fixed amount at the weekend). Reads mf-live/data/mf_nav.json (mf-live/scripts/refresh_mf.py).
// Information only: no order, no broker. ──
const mfSt = { j: null, range: '1Y', tab: 'funds' };
const MF_RANGES = { '3M': 63, '6M': 126, '1Y': 252, '3Y': 780 };
const mfNum = (v, d) => v == null ? '–' : v.toLocaleString('en-IN', { minimumFractionDigits: d, maximumFractionDigits: d });
const mfRs = v => '₹' + Math.round(v || 0).toLocaleString('en-IN');
const mfPct = v => v == null ? '–' : (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(2) + '%';
async function mfEnsure(force) {
  const root = document.getElementById('mf-root'); if (!root) return;
  try {
    if (!mfSt.j || force) {
      const r = await fetch('mf-live/data/mf_nav.json?t=' + Date.now()); if (!r.ok) throw new Error('mf_nav.json HTTP ' + r.status);
      mfSt.j = await r.json();
    }
    mfRender();
  } catch (e) { root.innerHTML = '<div class="a2-pending"><b>Could not load the MF data.</b><br>' + ndEsc(e.message) + ' — run python mf-live/scripts/refresh_mf.py to generate it.</div>'; }
}
function mfSetRange(r) { mfSt.range = r; mfRender(); }
function mfSetTab(t) { mfSt.tab = t; mfRender(); }   // two tabs (user 2026-12-30): Funds (buy list and table) and Charts (one NAV + EMA chart per fund), so the page needs little scrolling
function mfChart(f, idx) {
  const S = f.series, N = Math.min(S.d.length, MF_RANGES[mfSt.range] || 252), o = S.d.length - N;
  const d = S.d.slice(o), nv = S.n.slice(o), em = S.e.slice(o);
  const W = 560, H = 230, ml = 6, mr = 50, mt = 10, mb = 22, n = d.length;
  const vals = nv.concat(em.filter(v => v != null)), lo0 = Math.min(...vals), hi0 = Math.max(...vals), pad = (hi0 - lo0) * 0.06 || 1, lo = lo0 - pad, hi = hi0 + pad;
  const x = i => ml + (W - ml - mr) * (n <= 1 ? 0 : i / (n - 1)), y = v => mt + (H - mt - mb) * (1 - (v - lo) / (hi - lo));
  let g = '';
  for (let k = 0; k <= 4; k++) { const v = lo + (hi - lo) * k / 4, yy = y(v); g += '<line x1="' + ml + '" x2="' + (W - mr) + '" y1="' + yy.toFixed(1) + '" y2="' + yy.toFixed(1) + '" stroke="var(--border)" stroke-width="0.5"/><text x="' + (W - mr + 4) + '" y="' + (yy + 3).toFixed(1) + '" font-size="10" fill="var(--text-muted)">' + mfNum(v, v >= 100 ? 0 : 1) + '</text>'; }
  let pm = null, lx = -99; for (let i = 0; i < n; i++) { const m = d[i].slice(0, 7); if (m !== pm) { if (pm !== null && x(i) - lx >= 46) { lx = x(i); g += '<text x="' + x(i).toFixed(1) + '" y="' + (H - 6) + '" font-size="10" fill="var(--text-muted)" text-anchor="middle">' + ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][+d[i].slice(5, 7) - 1] + (d[i].slice(5, 7) === '01' ? ' ' + d[i].slice(2, 4) : '') + '</text>'; } pm = m; } }
  // shading where the NAV is below its EMA (the accumulation zone)
  let sh = '';
  for (let i = 0; i + 1 < n; i++) {
    if (em[i] == null || em[i + 1] == null) continue;
    const d0 = nv[i] - em[i], d1 = nv[i + 1] - em[i + 1], x0 = x(i), x1 = x(i + 1);
    if (d0 <= 0 && d1 <= 0) sh += '<polygon points="' + [x0, y(nv[i]), x1, y(nv[i + 1]), x1, y(em[i + 1]), x0, y(em[i])].map(v => v.toFixed(1)).join(',') + '"/>';
    else if (d0 < 0 !== d1 < 0) { const t = d0 / (d0 - d1), xc = x0 + (x1 - x0) * t, yc = y(nv[i] + (nv[i + 1] - nv[i]) * t);
      sh += d0 < 0 ? '<polygon points="' + [x0, y(nv[i]), xc, yc, x0, y(em[i])].map(v => v.toFixed(1)).join(',') + '"/>' : '<polygon points="' + [xc, yc, x1, y(nv[i + 1]), x1, y(em[i + 1])].map(v => v.toFixed(1)).join(',') + '"/>'; }
  }
  g += '<g fill="var(--red)" fill-opacity="0.18">' + sh + '</g>';
  const pe = em.map((v, i) => v == null ? null : x(i).toFixed(1) + ',' + y(v).toFixed(1)).filter(Boolean).join(' ');
  if (pe) g += '<polyline points="' + pe + '" fill="none" stroke="var(--accent)" stroke-width="1.6"/>';
  g += '<polyline points="' + nv.map((v, i) => x(i).toFixed(1) + ',' + y(v).toFixed(1)).join(' ') + '" fill="none" stroke="var(--text-primary)" stroke-width="1.4"/>';
  g += '<g class="mf-hov" style="display:none"><line y1="' + mt + '" y2="' + (H - mb) + '" stroke="var(--text-muted)" stroke-width="0.8" stroke-dasharray="3 3"/><circle r="3.5" fill="var(--text-primary)"/></g>';
  return '<svg class="mf-chart" data-f="' + idx + '" data-o="' + o + '" viewBox="0 0 ' + W + ' ' + H + '" width="100%" role="img" aria-label="' + ndEsc(f.short) + ' NAV and 50-day EMA" xmlns="http://www.w3.org/2000/svg">' + g + '<rect x="' + ml + '" y="' + mt + '" width="' + (W - ml - mr) + '" height="' + (H - mt - mb) + '" fill="transparent" class="mf-hit"/></svg>';
}
function mfRender() {
  const root = document.getElementById('mf-root'), J = mfSt.j; if (!root || !J) return;
  const asof = document.getElementById('mf-asof'), F = J.funds || [], below = F.filter(f => f.below).sort((a, b) => a.pct_vs_ema - b.pct_vs_ema), ema = J.ema_days || 50;
  if (asof) asof.textContent = 'NAV of ' + ndFmtDate(J.as_of) + ' · ' + wsAgo(J.generated_at);
  const kpi = (l, v, sub, cls) => '<div class="d2-kpi"><div class="d2-label">' + l + '</div><div class="d2-value"' + (cls ? ' style="color:var(--' + cls + ')"' : '') + '>' + v + '</div>' + (sub ? '<div class="d2-note">' + sub + '</div>' : '') + '</div>';
  const chip = f => '<div class="mf-chip"><b class="mf-hv" data-f="' + J.funds.indexOf(f) + '">' + ndEsc(f.short) + '</b><span>NAV ' + mfNum(f.latest_nav, 2) + ' · EMA ' + mfNum(f.ema, 2) + '</span><span style="color:var(--red);font-weight:700">' + mfPct(f.pct_vs_ema) + ' · ' + f.days_below + ' day' + (f.days_below === 1 ? '' : 's') + ' below</span><span class="mf-buy">Buy ' + mfRs(f.buy_rs) + '</span></div>';
  const stale = F.filter(f => f.stale), short = F.filter(f => !f.enough_history);
  let h = '<div class="d2-kpis d2-kpis4">' + kpi('Funds', F.length, 'Direct plan, Growth option')
    + kpi('Below ' + ema + '-day EMA', below.length, below.length ? 'buy this weekend' : 'nothing to buy', below.length ? 'red' : 'green')
    + kpi('Weekend buy', mfRs(J.buy_total_rs), below.length ? 'across ' + below.length + ' fund' + (below.length === 1 ? '' : 's') : 'nothing to buy', below.length ? 'red' : '') + kpi('NAV date', ndFmtDate(J.as_of), 'the latest published NAV') + '</div>';
  h += '<div class="mf-range mf-tabs" role="tablist" aria-label="MF views">' + [['funds', 'Funds'], ['charts', 'Charts']].map(t => '<button class="d2-chip d2-chip-btn' + (t[0] === mfSt.tab ? ' mf-on' : '') + '" role="tab" aria-selected="' + (t[0] === mfSt.tab) + '" onclick="mfSetTab(\'' + t[0] + '\')">' + t[1] + '</button>').join('') + '</div>';
  if (mfSt.tab === 'funds') {
  h += '<section class="d2-panel" style="margin-bottom:13px"><div class="d2-panel-head"><div><div class="d2-title">Buy this weekend</div><div class="d2-hint">' + (below.length ? below.length + ' fund' + (below.length === 1 ? '' : 's') + ' below the ' + ema + '-day EMA, deepest first · ' + mfRs(J.buy_total_rs) + ' in total' : 'No fund is below its ' + ema + '-day EMA: nothing to buy') + '</div></div></div>'
    + '<div class="mf-chips">' + (below.length ? below.map(chip).join('') : '<span class="d2-none">None</span>') + '</div></section>';
  if (stale.length || short.length) h += '<div class="a2-pending" style="margin-bottom:13px">' + (stale.length ? '<b>Stale NAV:</b> ' + stale.map(f => ndEsc(f.short) + ' (' + ndFmtDate(f.latest_date) + ')').join(', ') + '. ' : '') + (short.length ? '<b>Under ' + ema + ' NAV days, no EMA yet:</b> ' + short.map(f => ndEsc(f.short)).join(', ') + '.' : '') + '</div>';
  const rows = F.slice().sort((a, b) => (a.pct_vs_ema == null) - (b.pct_vs_ema == null) || a.pct_vs_ema - b.pct_vs_ema).map(f => '<tr><td class="txt"><b class="mf-hv" data-f="' + J.funds.indexOf(f) + '">' + ndEsc(f.short) + '</b></td><td class="txt">' + ndEsc(f.category || '') + '</td><td>' + mfNum(f.latest_nav, 4) + '</td><td>' + mfNum(f.ema, 4) + '</td><td style="font-weight:700;color:var(--' + (f.below ? 'red' : 'green') + ')">' + mfPct(f.pct_vs_ema) + '</td><td>' + (f.below ? f.days_below : '–') + '</td><td style="font-weight:700">' + (f.below ? mfRs(f.buy_rs) : '–') + '</td><td class="txt">' + (f.enough_history ? (f.below ? '<b style="color:var(--red)">Below EMA: buy</b>' : 'Above EMA') : 'No EMA yet') + '</td><td>' + ndFmtDate(f.latest_date) + '</td></tr>').join('');
  h += '<div style="overflow-x:auto;margin-bottom:13px"><table class="a2-t"><thead><tr><th class="txt">Fund</th><th class="txt">Category</th><th>NAV</th><th>' + ema + '-day EMA</th><th>NAV vs EMA</th><th>Days below</th><th>Buy</th><th class="txt">Signal</th><th>NAV date</th></tr></thead><tbody>' + rows + '</tbody></table></div>';
  } else {
  h += '<div class="mf-range" role="group" aria-label="Chart range">' + Object.keys(MF_RANGES).map(r => '<button class="d2-chip d2-chip-btn' + (r === mfSt.range ? ' mf-on' : '') + '" onclick="mfSetRange(\'' + r + '\')" aria-pressed="' + (r === mfSt.range) + '">' + r + '</button>').join('') + '<span class="mf-key"><i style="background:var(--text-primary)"></i>NAV <i style="background:var(--accent)"></i>' + ema + '-day EMA <i style="background:var(--red);opacity:.4"></i>NAV below EMA</span></div>';
  h += '<div class="mf-grid">' + F.map((f, i) => '<div class="mf-card"><div class="mf-card-h"><b>' + ndEsc(f.name) + '</b><span class="mf-tag ' + (f.below ? 'mf-below' : '') + '">' + (f.enough_history ? (f.below ? 'Below EMA ' + mfPct(f.pct_vs_ema) : 'Above EMA ' + mfPct(f.pct_vs_ema)) : 'No EMA yet') + '</span></div><div class="mf-readout" id="mf-ro-' + i + '">NAV ' + mfNum(f.latest_nav, 4) + ' · EMA ' + mfNum(f.ema, 4) + ' · ' + ndFmtDate(f.latest_date) + '</div>' + mfChart(f, i) + '</div>').join('') + '</div>';
  }
  h += '<div style="margin-top:10px;font-size:12.5px;opacity:.8">Direct plan, Growth option. NAV is the day\'s published close (AMFI), so it never moves intraday. ' + ema + '-day EMA of the daily NAV, seeded with the average of the first ' + ema + ' NAVs. Weekend buy by depth below the EMA: ' + (J.buy_tiers || []).map((t, i, a) => (t.max_below_pct == null ? 'over ' + a[i - 1].max_below_pct + '%' : (i ? 'over ' + a[i - 1].max_below_pct + ' to ' : 'up to ') + t.max_below_pct + '%') + ' ' + mfRs(t.amount_rs)).join(', ') + '. Information only: nothing is placed.</div>';
  root.innerHTML = h;
}
// Hover a fund name (buy list or table): the NAV + 50-day EMA chart pops up beside it (user 2026-12-30: 'in MF list, why can't you give chart hover as well'). Uses the selected range.
(function mfPopInit() {
  let pop = null, shown = null;
  const el = () => pop || (pop = Object.assign(document.body.appendChild(document.createElement('div')), { className: 'cc-hapop' }));
  const hide = () => { shown = null; if (pop) pop.style.display = 'none'; };
  const at = e => { const t = e.target && e.target.closest ? e.target.closest('b.mf-hv') : null; return t && t.closest('#mf-root') ? t : null; };
  document.addEventListener('mouseover', e => {
    const t = at(e); if (!t || !mfSt.j) return;
    const i = +t.dataset.f, f = mfSt.j.funds[i]; if (!f || !f.series || shown === i) return;
    const p = el(); shown = i;
    p.innerHTML = '<div class="hd"><b>' + ndEsc(f.name) + '</b><span>' + ndFmtDate(f.latest_date) + ' · NAV ' + mfNum(f.latest_nav, 4) + (f.ema == null ? '' : ' · EMA ' + mfNum(f.ema, 4) + ' · ' + mfPct(f.pct_vs_ema)) + ' · ' + mfSt.range + '</span></div><div style="width:460px;max-width:86vw">' + mfChart(f, i).replace('class="mf-chart"', 'class="mf-pop"') + '</div>';
    p.style.display = 'block';
    const r = t.getBoundingClientRect(), pw = p.offsetWidth, ph = p.offsetHeight;
    p.style.left = Math.max(8, Math.min(window.innerWidth - pw - 8, r.right + 14)) + 'px';
    p.style.top = Math.max(8, Math.min(window.innerHeight - ph - 8, r.top - ph / 2)) + 'px';
  });
  document.addEventListener('mouseout', e => { if (at(e)) hide(); });
  document.addEventListener('scroll', hide, true);
})();
(function mfHoverInit() {
  const at = e => { const s = e.target && e.target.closest ? e.target.closest('svg.mf-chart') : null; return s; };
  document.addEventListener('mousemove', e => {
    const s = at(e); if (!s || !mfSt.j) return;
    const f = mfSt.j.funds[+s.dataset.f], o = +s.dataset.o, S = f.series, n = S.d.length - o, box = s.getBoundingClientRect(), W = 560, ml = 6, mr = 50;
    const px = (e.clientX - box.left) / box.width * W, i = Math.max(0, Math.min(n - 1, Math.round((px - ml) / (W - ml - mr) * (n - 1)))), k = o + i;
    const hov = s.querySelector('.mf-hov'), H = 230, mt = 10, mb = 22; if (!hov) return;
    const vals = S.n.slice(o).concat(S.e.slice(o).filter(v => v != null)), lo0 = Math.min(...vals), hi0 = Math.max(...vals), pad = (hi0 - lo0) * 0.06 || 1, lo = lo0 - pad, hi = hi0 + pad;
    const xx = ml + (W - ml - mr) * (n <= 1 ? 0 : i / (n - 1)), yy = mt + (H - mt - mb) * (1 - (S.n[k] - lo) / (hi - lo));
    hov.style.display = ''; hov.querySelector('line').setAttribute('x1', xx); hov.querySelector('line').setAttribute('x2', xx); const c = hov.querySelector('circle'); c.setAttribute('cx', xx); c.setAttribute('cy', yy);
    const ro = document.getElementById('mf-ro-' + s.dataset.f), em = S.e[k];
    if (ro) ro.textContent = ndFmtDate(S.d[k]) + ' · NAV ' + mfNum(S.n[k], 4) + (em == null ? '' : ' · EMA ' + mfNum(em, 4) + ' · ' + mfPct((S.n[k] / em - 1) * 100));
  });
  document.addEventListener('mouseout', e => { const s = at(e); if (!s || !mfSt.j) return; const hov = s.querySelector('.mf-hov'); if (hov) hov.style.display = 'none'; const f = mfSt.j.funds[+s.dataset.f], ro = document.getElementById('mf-ro-' + s.dataset.f); if (ro) ro.textContent = 'NAV ' + mfNum(f.latest_nav, 4) + ' · EMA ' + mfNum(f.ema, 4) + ' · ' + ndFmtDate(f.latest_date); });
})();
