import {chromium} from '/private/tmp/claude-501/s/039296041375/scratchpad/node_modules/playwright-core/index.mjs';
import fs from 'node:fs/promises';
const out=new URL('./',import.meta.url).pathname,report=new URL('../00_research_report.html',import.meta.url).href;
const browser=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true});
const context=await browser.newContext({viewport:{width:375,height:812},reducedMotion:'reduce'});
await context.route('**/*',r=>r.request().url().startsWith('file:')?r.continue():r.abort());
const page=await context.newPage();const result={method:'Independent local-file Chromium render; no external network; viewport emulation only',views:[],keyboard:[],errors:[]};page.on('pageerror',e=>result.errors.push(e.message));
try{
for(const width of [320,375,1366]){
 await page.setViewportSize({width,height:width===1366?900:812});await page.goto(report,{waitUntil:'load'});
 const dom=await page.evaluate(()=>({title:document.title,width:innerWidth,scrollWidth:document.documentElement.scrollWidth,h1:document.querySelector('h1').innerText,sections:document.querySelectorAll('main>section').length,toc:document.querySelectorAll('.toc a').length,tables:document.querySelectorAll('.table-wrap').length,links:document.querySelectorAll('a').length}));
 await page.waitForTimeout(250);await page.screenshot({path:out+'report-'+width+'.png'});result.views.push({...dom,screenshot:'report-'+width+'.png',passNoDocumentOverflow:dom.scrollWidth===width});
 await page.keyboard.press('Tab');const first=await page.evaluate(()=>({text:document.activeElement.textContent.trim(),href:document.activeElement.getAttribute('href')}));await page.keyboard.press('Enter');const focus=await page.evaluate(()=>document.activeElement.id);result.keyboard.push({width,check:'Skip to report',firstStop:first,focusAfterEnter:focus,pass:first.href==='#report'&&focus==='report'});
 const link=page.locator('.toc a[href="#s04"]');await link.focus();await page.keyboard.press('Enter');result.keyboard.push({width,check:'Keyboard table-of-contents navigation to defects',hash:new URL(page.url()).hash,targetTop:await page.locator('#s04').evaluate(e=>Math.round(e.getBoundingClientRect().top)),pass:new URL(page.url()).hash==='#s04'});
 if(width===375)await page.screenshot({path:out+'report-defects-375.png'});
 const table=page.locator('#s04 .table-wrap');await table.focus();const before=await table.evaluate(e=>e.scrollLeft);await page.keyboard.press('ArrowRight');await page.waitForTimeout(150);const after=await table.evaluate(e=>e.scrollLeft);result.keyboard.push({width,check:'Scrollable table keyboard access',before,after,clientWidth:await table.evaluate(e=>e.clientWidth),scrollWidth:await table.evaluate(e=>e.scrollWidth),pass:await table.evaluate(e=>e.scrollWidth<=e.clientWidth||e.scrollLeft>0)});
}
await fs.writeFile(out+'report-browser-checks.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));
}finally{await browser.close();}
