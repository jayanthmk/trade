// Phone check: opens every tab at 390px in both themes and reports any horizontal overflow.   node tests/page/overflow.js   (edit ROOT below if needed)
const { chromium } = require('playwright'); const fs=require('fs'),path=require('path');
const ROOT=process.argv[2]||process.cwd();
(async()=>{const b=await chromium.launch();const rows=[];
for(const theme of ['dark','light'])for(const id of ['az','nd','ic','mc','mf','nf']){const page=await (await b.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true})).newPage();
 await page.route('**/*',route=>{const u=new URL(route.request().url());let rel=decodeURIComponent(u.pathname).replace(/^\/(jayanthmk\/trade\/[^/]+\/|trade\/)?/,'');if(!rel)rel='index.html';const f=path.join(ROOT,rel);if(fs.existsSync(f)&&fs.statSync(f).isFile())return route.fulfill({path:f});return route.abort();});
 await page.goto('http://app.local/index.html');await page.waitForTimeout(1200);await page.evaluate(t=>document.documentElement.setAttribute('data-theme',t),theme);
 await page.evaluate(i=>wsSelect(i),id);await page.waitForTimeout(3000);
 const tabs=await page.evaluate(()=>[...document.querySelectorAll('[data-page],.mc-mom-tab')].filter(e=>e.offsetParent).map(e=>e.getAttribute('data-page')||'mt:'+e.dataset.mt));
 for(const t of tabs){await page.evaluate(t=>{const b=t.startsWith('mt:')?document.querySelector('.mc-mom-tab[data-mt="'+t.slice(3)+'"]'):[...document.querySelectorAll('[data-page]')].find(e=>e.getAttribute('data-page')===t&&e.offsetParent);b&&b.click()},t);await page.waitForTimeout(1000);
  const r=await page.evaluate(()=>{const de=document.documentElement;const w=de.clientWidth;const off=[...document.querySelectorAll('.page *')].filter(e=>e.offsetParent&&e.getBoundingClientRect().right>w+2&&!e.closest('.p2-scroll,.al-wrap,[style*="overflow"],.mob-sort,table,.ndm-tabs,.ndm-scroll,#cc-otabs')).slice(0,3).map(e=>e.tagName+'.'+(e.className||'').toString().slice(0,30)+' r='+Math.round(e.getBoundingClientRect().right));return {sw:de.scrollWidth,w,off}});
  if(r.sw>r.w+2||r.off.length)rows.push([theme,id,t,r.sw,r.w,r.off.join(' ; ')]);}
 await page.close();}
console.log(rows.length?rows.map(r=>r.join(' | ')).join('\n'):'no horizontal overflow on any tab');await b.close();})();
