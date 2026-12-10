import {chromium} from '/private/tmp/claude-501/s/039296041375/scratchpad/node_modules/playwright-core/index.mjs';
import fs from 'node:fs/promises';
const out=new URL('./',import.meta.url).pathname;
const widths=[320,375,430,768,1366,1920,2560];
const heights={320:740,375:812,430:932,768:1024,1366:768,1920:1080,2560:1440};
const result={capturedAt:new Date().toISOString(),method:'Fresh headless Chromium production GET/HEAD navigation; mutations and cross-origin requests blocked; viewport/emulated touch only; no physical devices or assistive technology tested',screens:[],interactions:[],pageErrors:[],blockedWrites:0};
const browser=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true});
const context=await browser.newContext({viewport:{width:375,height:812},reducedMotion:'reduce',hasTouch:true,isMobile:true,timezoneId:'Asia/Dubai'});
await context.route('**/*',r=>{const q=r.request(); if(!['GET','HEAD'].includes(q.method())){result.blockedWrites++;return r.abort();}return q.url().startsWith('https://baselattice.com/')?r.continue():r.abort();});
const page=await context.newPage();page.setDefaultTimeout(8000);
page.on('pageerror',e=>result.pageErrors.push({url:page.url(),error:e.message}));
async function snapshot(path,width){
 await page.setViewportSize({width,height:heights[width]});
 let response;try{response=await page.goto('https://baselattice.com'+path,{waitUntil:'load',timeout:30000});if(path==='/onboard'||path==='/pilot')await page.waitForTimeout(2300);else await page.waitForTimeout(120);}catch(error){result.screens.push({path,width,error:error.message});return;}
 const dom=await page.evaluate(()=>{
  const visible=e=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e);return r.width>0&&r.height>0&&s.visibility!=='hidden'&&s.display!=='none';};
  const bounds=e=>{const r=e.getBoundingClientRect();return {x:Math.round(r.x),y:Math.round(r.y),width:Math.round(r.width),height:Math.round(r.height)};};
  const controls=[...document.querySelectorAll('a,button,input,textarea,select,summary')].filter(visible).map(e=>({tag:e.tagName,id:e.id,label:e.getAttribute('aria-label')||e.getAttribute('aria-labelledby')||e.labels?.[0]?.textContent?.trim()||e.textContent.trim().slice(0,100),href:e.getAttribute('href'),...bounds(e)}));
  const perf=performance.getEntriesByType('navigation')[0];
  return {title:document.title,h1:[...document.querySelectorAll('h1')].filter(visible).map(e=>e.textContent.trim()),text:document.body.innerText,scrollWidth:document.documentElement.scrollWidth,viewport:{width:innerWidth,height:innerHeight},controls,lang:document.documentElement.lang,landmarks:[...document.querySelectorAll('main,nav,header,footer,[role=main]')].map(e=>({tag:e.tagName,role:e.getAttribute('role'),label:e.getAttribute('aria-label')})),images:[...document.images].filter(visible).map(e=>({alt:e.getAttribute('alt'),src:e.getAttribute('src')})),navigation:{ttfb:Math.round(perf.responseStart-perf.requestStart),domReady:Math.round(perf.domContentLoadedEventEnd),load:Math.round(perf.loadEventEnd)},motion:[...document.querySelectorAll('*')].filter(visible).map(e=>({tag:e.tagName,cls:String(e.className).slice(0,80),animation:getComputedStyle(e).animationName,duration:getComputedStyle(e).animationDuration})).filter(e=>e.animation!=='none').slice(0,20)};
 });
 const id=(path==='/'?'home':path.slice(1).replaceAll('/','-').replaceAll('?invite=1','-invite-1'))+'-'+width;
 const screenshot='production-'+id+'.png';
 await page.screenshot({path:out+screenshot,fullPage:false});
 if(width===375||width===1366){await fs.writeFile(out+'production-'+id+'.html',await page.content());}
 result.screens.push({path,width,status:response?.status(),finalPath:new URL(page.url()).pathname,screenshot,...dom});
 await fs.writeFile(out+'production-observations.json',JSON.stringify(result,null,2));
}
try{
 for(const path of ['/','/start','/sample','/onboard','/pilot'])for(const width of widths)await snapshot(path,width);
 for(const path of ['/story','/privacy','/terms','/start?invite=1','/resume/not-a-real-synthetic-token'])for(const width of [375,1366])await snapshot(path,width);
 await page.setViewportSize({width:375,height:812});await page.goto('https://baselattice.com/',{waitUntil:'load'});
 const menu=page.locator('#menu-toggle');if(await menu.count()){await menu.click();result.interactions.push({check:'Mobile menu opened',visible:await page.locator('#mobile-nav').isVisible(),expanded:await menu.getAttribute('aria-expanded')});await page.keyboard.press('Escape');result.interactions.push({check:'Escape closes mobile menu',visible:await page.locator('#mobile-nav').isVisible(),focus:await page.evaluate(()=>document.activeElement.id)});}
 await page.goto('https://baselattice.com/start',{waitUntil:'load'});await page.locator('#req-form button[type=submit]').click();result.interactions.push({check:'Empty request validation; no form POST',focus:await page.evaluate(()=>document.activeElement.id),invalid:await page.locator('[aria-invalid=true]').count(),errors:await page.locator('[role=alert]').allTextContents()});
 await page.goto('https://baselattice.com/',{waitUntil:'load'});await page.keyboard.press('Tab');result.interactions.push({check:'First keyboard stop',focus:await page.evaluate(()=>({text:document.activeElement.textContent.trim(),tag:document.activeElement.tagName,href:document.activeElement.getAttribute('href')}))});
 await page.keyboard.press('Enter');result.interactions.push({check:'Skip link activation',focus:await page.evaluate(()=>({id:document.activeElement.id,tag:document.activeElement.tagName}))});
 await fs.writeFile(out+'production-observations.json',JSON.stringify(result,null,2));
 console.log(JSON.stringify({screenViews:result.screens.length,errors:result.pageErrors,blockedWrites:result.blockedWrites,output:out}));
}finally{await browser.close();}
