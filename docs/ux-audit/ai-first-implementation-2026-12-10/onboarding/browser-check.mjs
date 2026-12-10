import fs from 'node:fs/promises';
import {chromium} from '/private/tmp/claude-501/s/039296041375/scratchpad/node_modules/playwright-core/index.mjs';
const root='/Users/meshal/Documents/MY-PROJECTS/BaseLattice',out='/private/tmp/baselattice-onboarding-implementation';
await fs.mkdir(out,{recursive:true});
Object.assign(process.env,{AWS_LAMBDA_FUNCTION_NAME:'onboarding-browser-local',AI_MODE:'mock',TABLE_NAME:'',WORKER_FUNCTION:'',MAIL_FROM:'',MAIL_ADMIN_TO:'',ADMIN_PASSWORD:'synthetic-onboarding-local',SESSION_SECRET:'synthetic-onboarding-local-'.repeat(3),PUBLIC_URL:'http://localhost',GTM_ID:'',META_PIXEL_ID:''});
const {app}=await import(root+'/server/app.js'),store=await import(root+'/server/store.js');
const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));const base='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true});
const context=await browser.newContext({viewport:{width:375,height:812},reducedMotion:'reduce',hasTouch:true,isMobile:true,timezoneId:'Asia/Dubai'});
await context.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.abort());
const page=await context.newPage();page.setDefaultTimeout(12000);const result={scope:'Synthetic local app and controlled pending-response probe. Mock AI only; no production, physical-device or assistive-tech claim.',checks:{},errors:[],screens:[]};page.on('pageerror',e=>result.errors.push(e.message));page.on('dialog',d=>d.dismiss());
async function api(p,b){const r=await context.request[b===undefined?'get':'post'](base+p,b===undefined?{}:{data:b});if(!r.ok())throw new Error(p+' '+r.status());return r.json();}
async function shot(id,width=375){await page.setViewportSize({width,height:width>800?900:812});await page.screenshot({path:out+'/'+id+'-'+width+'.png'});const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth);result.screens.push({id,width,overflow});if(overflow)throw new Error('Overflow '+id+' '+width);}
try{
const inv=await store.createInvite({label:'Synthetic discovery review',max_sessions:1});
await api('/api/invite/redeem',{code:inv.code});
await page.goto(base+'/onboard',{waitUntil:'load'});await page.locator('#agree').check();await page.locator('#go').click();await page.locator('#answer').waitFor();
result.checks.incidentOpening=(await page.locator('#thread').innerText()).includes('What has changed or needs a decision');
result.checks.unknownAndSkipFirstQuestion=await page.locator('#unknown-q').isVisible()&&await page.locator('#skip-q').isVisible();
result.checks.soundDefaultsOff=await page.locator('#sound').getAttribute('aria-pressed')==='false';
for(const w of[320,375,1366])await shot('conversation',w);
await page.setViewportSize({width:375,height:812});
await page.locator('#answer').fill('An unsent note kept only in this tab.');
await page.locator('#save-exit').click();result.checks.unsentRetentionExplained=(await page.locator('#dialog').innerText()).includes('kept only in this tab');
await page.getByRole('button',{name:'Keep going',exact:true}).click();await page.locator('#answer').fill('');
await page.locator('#unknown-q').click();await page.waitForFunction(()=>document.querySelector('#answer')&&!document.querySelector('#answer').disabled);
result.checks.unknownSaved=(await api('/api/session')).messages.some(m=>m.content.includes('Please keep this unknown'));
let block=true,posts=0;
await page.route(base+'/api/session/answer',r=>{posts++;if(block){block=false;return r.abort('failed');}return r.continue();});
await page.locator('#answer').fill('Our delivery date changed and we need to review the commitment.');
await page.locator('#composer').evaluate(f=>f.requestSubmit());await page.locator('#check-answer').waitFor();
result.checks.networkDraftRetained=(await page.locator('#answer').inputValue()).startsWith('Our delivery date');
result.checks.networkCopyPlain=!(await page.locator('#err').innerText()).includes('Failed to fetch');
await page.locator('#check-answer').click();await page.waitForFunction(()=>!document.querySelector('#check-answer'));
result.checks.statusCheckDoesNotResubmit=posts===1;
await page.locator('#composer').evaluate(f=>f.requestSubmit());await page.waitForFunction(()=>document.querySelector('#answer')&&!document.querySelector('#answer').disabled&&document.querySelector('#answer').value==='');
result.checks.manualRetrySaved=posts===2&&(await api('/api/session')).messages.some(m=>m.content.startsWith('Our delivery date'));
await shot('network-recovered');
for(const text of['We fit out clinic interiors.','We agree a fixed price before work starts.','The owner approves scope changes.','We keep quotes and invoices.'])await api('/api/session/answer',{text});
await page.reload({waitUntil:'load'});await page.locator('#generate').waitFor();
const saved=await api('/api/session');let offline=false;
const getHandler=async r=>{if(offline){offline=false;return r.abort('failed');}return r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({...saved,status:'generating',generation:{status:'in_progress',startedAt:new Date(Date.now()-90000).toISOString()}})});};
const postHandler=r=>r.fulfill({status:200,contentType:'application/json',body:JSON.stringify({...saved,status:'generating',generation:{status:'in_progress',startedAt:new Date(Date.now()-90000).toISOString()}})});
await page.route(base+'/api/session',getHandler);await page.route(base+'/api/session/generate',postHandler);await page.locator('#generate').click();await page.locator('#gen-status').waitFor();
result.checks.actualPendingStatus=(await page.locator('#gen-status').innerText())==='Request accepted. Your draft is not ready yet.';
result.checks.noTimedPhases=await page.locator('.gen-steps').count()===0;
await page.locator('#gen-check').click();result.checks.elapsedDoesNotInventStage=(await page.locator('#gen-status').innerText())==='Request accepted. Your draft is not ready yet.'&&(await page.locator('#gen-elapsed').innerText()).includes('minute');
offline=true;await page.locator('#gen-check').click();await page.waitForFunction(()=>document.querySelector('#gen-connection')&&!document.querySelector('#gen-connection').hidden);
result.checks.failedStatusCheckHonest=(await page.locator('#gen-status').innerText()).includes('could not check');
await page.locator('#gen-later').click();result.checks.pendingCanContinueLater=await page.locator('#dialog').isVisible();await page.keyboard.press('Escape');
for(const w of[320,375,1366])await shot('pending-status',w);
await page.unroute(base+'/api/session',getHandler);await page.unroute(base+'/api/session/generate',postHandler);
await api('/api/session/generate',{});
for(let i=0;i<60;i++){const s=await api('/api/session');if(s.status!=='generating')break;await new Promise(r=>setTimeout(r,50));}
await page.reload({waitUntil:'load'});await page.locator('#confirm').waitFor();result.checks.assumptionsStillGate=await page.locator('#confirm').isDisabled();
const choices=page.locator('[data-check][data-v=right]');for(let i=0;i<await choices.count();i++){await choices.nth(i).click();await page.waitForTimeout(90);}await page.waitForFunction(()=>!document.querySelector('#confirm').disabled);
await page.locator('#confirm').click();await page.locator('.discovery-receipt').waitFor();
result.checks.creationReceipt=(await page.locator('.discovery-receipt').textContent()).includes('Agreed')&&(await page.locator('.discovery-receipt').innerText()).includes('proposed workflow');
result.checks.noArtificialBuildChecklist=await page.locator('.build-layer').count()===0;
for(const w of[320,375,1366])await shot('creation-receipt',w);
result.passed=Object.values(result.checks).every(Boolean)&&!result.errors.length&&result.screens.every(x=>!x.overflow);
await fs.writeFile(out+'/checks.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result,null,2));if(!result.passed)process.exitCode=1;
}finally{await browser.close();await new Promise(r=>server.close(r));}

