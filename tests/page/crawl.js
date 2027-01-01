// Functional crawl: clicks every control on every tab of the four workspaces (desktop or `mobile`), cycles selects, hovers stock names, and lists every JS error and 404.
//   node tests/page/crawl.js <repo root> [desktop|mobile]     (needs Playwright; CDN hosts are blocked offline, so ApexCharts is not loaded)
const { chromium } = require('playwright'); const fs=require('fs'),path=require('path');
const ROOT=process.argv[2]||process.cwd(), MOBILE=process.argv[3]==='mobile';
(async()=>{const b=await chromium.launch();const out=[];let clicks=0;
for(const id of ['az','nd','ic','mc','mf','nf']){
 const ctx=await b.newContext(MOBILE?{viewport:{width:390,height:844},isMobile:true,hasTouch:true}:{viewport:{width:1400,height:900}});const page=await ctx.newPage();
 let cur='';const errs=[];
 page.on('pageerror',e=>errs.push({ctx:cur,err:String(e).slice(0,220)}));
 page.on('dialog',d=>d.dismiss().catch(()=>{}));
 await page.route('**/*',route=>{const u=new URL(route.request().url());let rel=decodeURIComponent(u.pathname).replace(/^\/(jayanthmk\/trade\/[^/]+\/|trade\/)?/,'');if(!rel)rel='index.html';const f=path.join(ROOT,rel);if(fs.existsSync(f)&&fs.statSync(f).isFile())return route.fulfill({path:f});if(u.hostname==='app.local')errs.push({ctx:'404',err:rel});return route.abort();});
 await page.goto('http://app.local/index.html');await page.waitForTimeout(1500);
 await page.evaluate(i=>wsSelect(i),id);await page.waitForTimeout(3000);
 const tabs=await page.evaluate(()=>[...document.querySelectorAll('[data-page],.mc-mom-tab')].filter(e=>e.offsetParent).map(e=>e.getAttribute('data-page')||'mt:'+e.dataset.mt));
 for(const t of tabs){cur=id+'/'+t;
  await page.evaluate(t=>{const b=t.startsWith('mt:')?document.querySelector('.mc-mom-tab[data-mt="'+t.slice(3)+'"]'):[...document.querySelectorAll('[data-page]')].find(e=>e.getAttribute('data-page')===t&&e.offsetParent);b&&b.click()},t);await page.waitForTimeout(900);
  // controls inside the active page
  const n=await page.evaluate(()=>{const pg=[...document.querySelectorAll('.page')].find(p=>p.offsetParent);return pg?pg.querySelectorAll('button,select,[role=tab],th,summary,.d2-ch,[onclick]').length:0});
  for(let i=0;i<Math.min(n,160);i++){
   cur=id+'/'+t+'#'+i;
   const r=await page.evaluate(i=>{const pg=[...document.querySelectorAll('.page')].find(p=>p.offsetParent);if(!pg)return null;const els=[...pg.querySelectorAll('button,select,[role=tab],th,summary,.d2-ch,[onclick]')];const e=els[i];if(!e||!e.offsetParent)return null;
     const txt=(e.textContent||'').trim().slice(0,30);if(/delete|remove|clear all|reset|restore|import|export|backup/i.test(txt+(e.getAttribute('onclick')||'')))return {skip:txt};
     if(e.tagName==='SELECT'){const o=[...e.options];const k=(o.findIndex(x=>x.selected)+1)%o.length;e.selectedIndex=k;e.dispatchEvent(new Event('change',{bubbles:true}));return {sel:txt};}
     e.click();return {c:txt};},i).catch(()=>null);
   if(r&&r.c!==undefined)clicks++;
   if(r&&r.sel!==undefined)clicks++;
   await page.waitForTimeout(40);
  }
  // hover first stock names (popover charts)
  for(const sel of ['td.stock-name','b.stk','.stk']){const els=await page.$$(sel);for(const e of els.slice(0,3)){cur=id+'/'+t+' hover '+sel;try{await e.hover({timeout:800});await page.waitForTimeout(250);clicks++}catch(x){}}}
  await page.mouse.move(0,0);
 }
 out.push({id,tabs:tabs.length,errs});await ctx.close();}
await b.close();
const all=out.flatMap(o=>o.errs.map(e=>o.id+' | '+e.ctx+' | '+e.err));const uniq=[...new Set(all)];
console.log(MOBILE?'MOBILE':'DESKTOP','clicks',clicks,'errors',all.length,'unique',uniq.length);uniq.slice(0,40).forEach(x=>console.log(x));})();
