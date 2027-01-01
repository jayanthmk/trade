// Accessibility scan (axe-core, WCAG 2.2 A/AA) of every tab of the four workspaces in dark and light.  npm i axe-core  (run from the folder that holds node_modules)
//   node tests/page/axe.js <repo root> <out.json>      expected result: no violations
const { chromium } = require('playwright'); const fs=require('fs'),path=require('path');
const ROOT=process.argv[2]||process.cwd(), OUT=process.argv[3]||'axe.json';
const axeSrc=fs.readFileSync('node_modules/axe-core/axe.min.js','utf8');
(async()=>{const b=await chromium.launch();const res={};
for(const theme of ['dark','light']){for(const id of ['az','nd','ic','mc','mf','nf']){
 const page=await (await b.newContext({viewport:{width:1400,height:900}})).newPage();
 await page.route('**/*',route=>{const u=new URL(route.request().url());let rel=decodeURIComponent(u.pathname).replace(/^\/(jayanthmk\/trade\/[^/]+\/|trade\/)?/,'');if(!rel)rel='index.html';const f=path.join(ROOT,rel);if(fs.existsSync(f)&&fs.statSync(f).isFile())return route.fulfill({path:f});return route.abort();});
 await page.goto('http://app.local/index.html');await page.waitForTimeout(1200);
 await page.evaluate(t=>document.documentElement.setAttribute('data-theme',t),theme);
 await page.evaluate(i=>wsSelect(i),id);await page.waitForTimeout(3500);
 const tabs=await page.evaluate(()=>[...document.querySelectorAll('[data-page],.mc-mom-tab')].filter(e=>e.offsetParent).map(e=>e.getAttribute('data-page')||'mt:'+e.dataset.mt));
 for(const t of tabs){await page.evaluate(t=>{const b=t.startsWith('mt:')?document.querySelector('.mc-mom-tab[data-mt="'+t.slice(3)+'"]'):[...document.querySelectorAll('[data-page]')].find(e=>e.getAttribute('data-page')===t&&e.offsetParent);b&&b.click()},t);await page.waitForTimeout(1200);
  await page.evaluate(axeSrc);
  const r=await page.evaluate(async()=>{const a=await axe.run(document.querySelector('.page.active')||document,{runOnly:['wcag2a','wcag2aa','wcag21aa','wcag22aa']});return a.violations.map(v=>({id:v.id,n:v.nodes.length,impact:v.impact,ex:v.nodes.slice(0,3).map(n=>(n.target||[]).join(' ').slice(0,80)+' :: '+((n.any[0]||{}).message||'').slice(0,110))}))});
  res[theme+'/'+id+'/'+t]=r;}
 await page.close();}}
fs.writeFileSync(OUT,JSON.stringify(res,null,1));
const agg={};for(const [k,v] of Object.entries(res))for(const x of v){agg[x.id]=agg[x.id]||{n:0,views:0,impact:x.impact};agg[x.id].n+=x.n;agg[x.id].views++}
console.log(Object.entries(agg).sort((a,b)=>b[1].n-a[1].n).map(([k,v])=>k+' nodes='+v.n+' views='+v.views+' '+v.impact).join('\n'));
await b.close();})();
