// Page render fingerprint (A/B check for refactors of index.html / js/): renders every tab and Options sub-tab of the four workspaces
// offline, with a frozen clock and a fixed Math.random, and hashes the markup. Compare two runs on trees that hold the same data:
//   node tests/page/render_hash.js <repo root> <out.json>     then   node tests/page/compare.js a.json b.json
// Needs Playwright (`npm i playwright` or the one preinstalled). CDN hosts are blocked offline, so charts are not drawn: that is the same on both sides.
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path'), crypto = require('crypto');
const ROOT = path.resolve(process.argv[2]), OUT = process.argv[3];
const FIXED = Date.parse('2026-12-27T15:30:00Z');
const INIT = `(() => { const F = ${FIXED}; const RD = Date; class D extends RD { constructor(...a) { if (a.length) super(...a); else super(F); } static now() { return F; } } D.UTC = RD.UTC; D.parse = RD.parse; window.Date = D;
  let s = 12345; Math.random = () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; }; })();`;
const hash = s => crypto.createHash('sha1').update(s).digest('hex').slice(0, 12);
(async () => {
  const browser = await chromium.launch(); const res = {};
  for (const id of ['az', 'nd', 'ic', 'mc', 'mf', 'nf']) {
    const page = await (await browser.newContext({ viewport: { width: 1500, height: 900 } })).newPage();
    const errs = [], missing = [];
    page.on('pageerror', e => errs.push(String(e).slice(0, 160)));
    await page.addInitScript(INIT);
    await page.route('**/*', route => {
      const u = new URL(route.request().url());
      let rel = decodeURIComponent(u.pathname).replace(/^\/(jayanthmk\/trade\/[^/]+\/|trade\/)?/, ''); if (!rel) rel = 'index.html';
      const f = path.join(ROOT, rel);
      if (fs.existsSync(f) && fs.statSync(f).isFile()) return route.fulfill({ path: f });
      if (u.hostname === 'app.local') missing.push(rel);
      return route.abort();
    });
    await page.goto('http://app.local/index.html'); await page.waitForTimeout(1500);
    await page.evaluate(i => wsSelect(i), id); await page.waitForTimeout(2500);
    const snap = () => page.evaluate(() => {
      const hid = [...document.querySelectorAll('.page')].filter(e => !e.offsetParent); hid.forEach(e => e.setAttribute('data-fp-h', '1'));
      const c = document.body.cloneNode(true); hid.forEach(e => e.removeAttribute('data-fp-h'));
      c.querySelectorAll('script,[data-fp-h]').forEach(x => x.remove());   // pages that are not showing are left out: each tab is visited in turn
      const vis = [...document.querySelectorAll('table tbody tr')].filter(r => r.offsetParent).length;
      return { html: c.innerHTML.replace(/<!--[\s\S]*?-->/g, '').replace(/\s+/g, ' '), rows: vis };   // comments and whitespace runs carry no meaning
    });
    const out = {};
    const tabs = await page.evaluate(() => [...document.querySelectorAll('[data-page]')].filter(e => e.offsetParent).map(e => e.getAttribute('data-page')));
    for (const t of tabs) {
      await page.evaluate(t => { const b = [...document.querySelectorAll('[data-page]')].find(e => e.getAttribute('data-page') === t && e.offsetParent); b && b.click(); }, t);
      await page.waitForTimeout(1300);
      let s = await snap(); out[t] = { rows: s.rows, h: hash(s.html) }; if (process.env.FP_DUMP) fs.writeFileSync(process.env.FP_DUMP + '_' + id + '_' + t + '.html', s.html);
      const subs = await page.evaluate(() => [...document.querySelectorAll('.ndm-tab')].filter(e => e.offsetParent).map(e => (e.getAttribute('onclick') || '')));
      for (const oc of subs) {
        await page.evaluate(oc => { const b = [...document.querySelectorAll('.ndm-tab')].find(e => e.getAttribute('onclick') === oc && e.offsetParent); b && b.click(); }, oc);
        await page.waitForTimeout(500); s = await snap(); out[t + '/' + oc] = { rows: s.rows, h: hash(s.html) };
      }
    }
    res[id] = { tabs: out, errors: errs, missing: [...new Set(missing)] };
  }
  fs.writeFileSync(OUT, JSON.stringify(res, null, 1)); await browser.close();
  console.log('fingerprinted', Object.entries(res).map(([k, v]) => k + ':' + Object.keys(v.tabs).length).join(' '), 'errors', Object.values(res).reduce((a, v) => a + v.errors.length, 0));
})();
