import { chromium } from '/private/tmp/claude-501/s/039296041375/scratchpad/node_modules/playwright-core/index.mjs';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const evidence=path.dirname(fileURLToPath(import.meta.url));
const root=path.dirname(evidence);
const browser=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true});
const results={tested_at_utc:new Date().toISOString(),scope:'Local code-native conceptual research wireframes loaded from file://. Real installed headless Chrome; emulated viewport sizes only. No real-device, live-AI, physical touch or screen-reader claim.',checks:[]};
try{
 for(const width of [320,375,1366]){
  const page=await browser.newPage({viewport:{width,height:900},reducedMotion:'reduce'});
  await page.goto('file://'+path.join(root,'18_concept_wireframes.html'));
  const count=await page.evaluate(()=>({concepts:document.querySelectorAll('section.concept').length,figures:document.querySelectorAll('section.concept figure').length,mobile:document.querySelectorAll('.screen.mobile').length,desktop:document.querySelectorAll('.screen.desktop').length,details:document.querySelectorAll('details').length,pageOverflow:document.documentElement.scrollWidth>innerWidth,documentWidth:document.documentElement.scrollWidth,viewport:innerWidth,staticAppAffordances:document.querySelectorAll('.screen button,.screen input,.screen textarea,.screen a').length,unlabelledDiagrams:[...document.querySelectorAll('.screen[role=img]')].filter(e=>!e.getAttribute('aria-label')).length}));
  await page.keyboard.press('Tab');const skipFocused=await page.evaluate(()=>document.activeElement?.classList.contains('skip'));
  await page.keyboard.press('Enter');const skipTarget=await page.evaluate(()=>location.hash==='#concepts');
  const summary=page.locator('section.concept details summary').first();await summary.focus();await page.keyboard.press('Enter');const detailsOpened=await page.locator('section.concept details').first().evaluate(e=>e.open);await page.keyboard.press('Enter');const detailsClosed=await page.locator('section.concept details').first().evaluate(e=>!e.open);
  const jump=page.locator('nav.jump a').nth(5);await jump.focus();await page.keyboard.press('Enter');const navToConcept=await page.evaluate(()=>location.hash==='#C06');
  await page.locator('#C06').evaluate(e=>window.scrollTo(0,e.getBoundingClientRect().top+scrollY-20));await page.screenshot({path:path.join(evidence,`concept-capture-${width}.png`)});
  await page.locator('#C05').evaluate(e=>window.scrollTo(0,e.getBoundingClientRect().top+scrollY-20));await page.screenshot({path:path.join(evidence,`concept-generative-${width}.png`)});
  results.checks.push({width,...count,keyboard:{skipFocused,skipTarget,detailsOpened,detailsClosed,navToConcept},screenshots:[`concept-capture-${width}.png`,`concept-generative-${width}.png`]});
  await page.close();
 }
}finally{await browser.close();}
results.passed=results.checks.every(r=>r.concepts===10&&r.figures===20&&r.mobile===10&&r.desktop===10&&r.details===20&&!r.pageOverflow&&r.staticAppAffordances===0&&r.unlabelledDiagrams===0&&Object.values(r.keyboard).every(Boolean));
await fs.writeFile(path.join(evidence,'concept-browser-checks.json'),JSON.stringify(results,null,2)+'\n');
console.log(JSON.stringify(results,null,2));
if(!results.passed)process.exitCode=1;
