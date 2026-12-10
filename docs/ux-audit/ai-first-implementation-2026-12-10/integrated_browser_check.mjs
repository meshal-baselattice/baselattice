/* Actual app integration checks. Isolated in-memory fixtures, canned AI, no
   email/analytics/external requests; never a production/live-model result. */
import { chromium } from '/private/tmp/claude-501/s/039296041375/scratchpad/node_modules/playwright-core/index.mjs';
import fs from 'node:fs/promises';
const root='/Users/meshal/Documents/MY-PROJECTS/BaseLattice',out=new URL('./',import.meta.url).pathname;
Object.assign(process.env,{AWS_LAMBDA_FUNCTION_NAME:'integrated-local-qa',AI_MODE:'mock',TABLE_NAME:'',WORKER_FUNCTION:'',MAIL_FROM:'',MAIL_ADMIN_TO:'',ADMIN_PASSWORD:'synthetic-local-only',SESSION_SECRET:'synthetic-isolated-session-'.repeat(3),PUBLIC_URL:'http://localhost',GTM_ID:'',META_PIXEL_ID:''});
const {app}=await import(root+'/server/app.js');const store=await import(root+'/server/store.js');const {SAMPLE_PLAN}=await import(root+'/scripts/dev-data.mjs');
const server=app.listen(0,'127.0.0.1');await new Promise(r=>server.once('listening',r));const base='http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({headless:true,executablePath:'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
const context=await browser.newContext({viewport:{width:375,height:812},reducedMotion:'reduce',timezoneId:'Asia/Dubai'});
await context.route('**/*',r=>r.request().url().startsWith(base)?r.continue():r.abort());
const page=await context.newPage();page.setDefaultTimeout(20000);const errors=[];page.on('pageerror',e=>errors.push({url:new URL(page.url()).pathname,error:e.message}));
const result={testedAt:new Date().toISOString(),scope:'Actual local app; synthetic in-memory fixtures; mock AI; headless installed Chrome, viewport emulation only; no production/physical-device/live-AI or AT claims.',checks:[],screenshots:[],errors};
async function flush(){await fs.writeFile(out+'integrated-browser-checks.json',JSON.stringify(result,null,2));}
async function check(name,pass,detail={}){result.checks.push({name,pass,...detail});await flush();if(!pass)console.log('FAILED: '+name+' '+JSON.stringify(detail));}
async function shot(name){await page.screenshot({path:out+name+'.png'});result.screenshots.push(name+'.png');await flush();}
async function api(path,body){const r=await context.request[body===undefined?'get':'post'](base+path,body===undefined?{}:{data:body});const j=await r.json();if(!r.ok())throw Error(path+':'+r.status()+':'+JSON.stringify(j));return j;}
async function overflow(name){const d=await page.evaluate(()=>({width:innerWidth,documentWidth:document.documentElement.scrollWidth}));await check(name,d.width===d.documentWidth,d);}
async function readyRodo(){await page.locator('#ws-ai-text').waitFor();await page.waitForFunction(()=>{const t=document.querySelector('#ws-ai-text');return t&&!t.disabled&&!t.readOnly;});}
async function send(text){await readyRodo();await page.locator('#ws-ai-text').fill(text);await page.locator('[data-ai-form]').evaluate(f=>f.requestSubmit());}
async function settled(){await page.waitForFunction(()=>{const app=document.querySelector('#rodo-dock');return app&&app.getAttribute('aria-busy')==='false';});}
async function openRodo(){await page.goto(base+'/pilot#rodo',{waitUntil:'load'});await readyRodo();}
async function assertOneTurn(text,before,label){const after=await api('/api/assistant');const users=after.messages.filter(m=>m.role==='user'&&m.content===text);const actions=after.messages.flatMap(m=>m.actions||[]).filter(a=>a.summary?.toLowerCase().includes(text.split(':').slice(1).join(':').trim().toLowerCase()));await check(label,users.length===1&&actions.length===1&&after.credits.used-before.credits.used===1,{userTurns:users.length,proposals:actions.length,creditsUsed:after.credits.used-before.credits.used});return after;}
try{
  // Homepage loads without private access and the fictional selector runs locally.
  for(const width of [320,375,430,768,1366,1920,2560]){
    await page.setViewportSize({width,height:width>=1366?900:812});await page.goto(base+'/',{waitUntil:'load'});await page.locator('#example-update').waitFor();
    await overflow('Homepage reflow '+width);await shot('homepage-'+width);
    const style=await page.locator('.hero2-copy h1, #hero-title').first().evaluate(el=>({font:getComputedStyle(el).fontFamily,colour:getComputedStyle(el).color,background:getComputedStyle(document.body).backgroundColor}));
    await check('Homepage retains Geist and monochrome '+width,/Geist/.test(style.font)&&['rgb(0, 0, 0)','rgb(5, 5, 5)'].includes(style.background),style);
  }
  const copy=[];for(const value of ['delayed','unknown','original']){await page.locator('#example-update').selectOption(value);copy.push(await page.locator('#example-result').innerText());}
  await check('All3fictional choices change next-step text',new Set(copy).size===3&&copy[1].includes('unknown')&&copy[2].includes('does not confirm payment'),{copy});

  // Approve a synthetic plan, then access its own isolated workspace only.
  const invitation=await store.createInvite({label:'Integrated local QA',email:'qa@example.com',name:'QA',max_sessions:1});const token=store.randomToken();const session=await store.createSession(token,invitation.code,'QA Interiors');result.fixture='Synthetic QA Interiors';
  await store.addFramework(session.id,1,JSON.stringify(SAMPLE_PLAN));await store.updateSession(session.id,{status:'framework',business_name:'QA Interiors'});
  const headers={'content-type':'application/json',cookie:'bl_s='+token};
  await fetch(base+'/api/session/review',{method:'POST',headers,body:JSON.stringify({version:1,checks:Object.fromEntries(SAMPLE_PLAN.assumptions.map((_,i)=>[i,'right']))})});
  const confirmed=await(await fetch(base+'/api/session/confirm',{method:'POST',headers,body:'{}'})).json();
  await api('/api/pilot/access/redeem',{token:new URL(confirmed.access.url).searchParams.get('token')});await api('/api/ws/setup',{companyName:'QA Interiors',currency:'AED',teamSize:'2-5',theme:'dark',accent:'mono'});
  await api('/api/ws/r/invoice',{customer:'Late payment fixture',amount:10000,status:'sent',due:'2026-01-01'});
  for(const width of [320,375,430,768,1366,1920,2560]){
    await page.setViewportSize({width,height:width>=1366?900:812});await page.goto(base+'/pilot#now',{waitUntil:'load'});await page.waitForFunction(()=>window.BLAssistant?.attention()?.counts&&window.BLAssistant.attention().loading===false);
    await overflow('Now reflow '+width);await shot('now-'+width);
  }
  const attention=await api('/api/assistant/attention');const state=await page.evaluate(()=>window.BLAssistant.attention());const queue=await page.locator('.ws-brief .ws-chip').first().innerText();const bell=await page.locator('.ws-bell').getAttribute('aria-label');
  await check('Now brief and bell share server review counts',state.counts.open===attention.counts.open&&queue.endsWith('of '+attention.counts.open)&&bell.includes(String(attention.counts.open)),{serverOpen:attention.counts.open,brief:queue,bell});
  await page.setViewportSize({width:320,height:812});await openRodo();await shot('rodo-empty-320');
  await check('Rodo opening has composer and no duplicated dashboard',await page.locator('.rd-home #ws-ai-text').isVisible()&&await page.locator('.rd-home .ws-tiles').count()===0&&(await page.locator('.rd-hi').innerText())==='Tell me what changed.');
  const normal='Add task: Review supplier timing';await send(normal);await settled();await page.locator('.ws-ai-review').waitFor();
  await check('Proposal review exposes readable fields before approval',(await page.locator('.ws-ai-review').innerText()).includes('Review supplier timing')&&(await page.locator('.ws-ai-review').innerText()).includes('has not changed a business record'));
  await overflow('Rodo proposal reflow320');await shot('rodo-review-320');
  await page.locator('[data-ai=apply]').first().click();await page.locator('.ws-ai-receipt').waitFor();await shot('rodo-receipt-320');
  const receipt=await page.locator('.ws-ai-receipt').getAttribute('href');await check('Approved task has source correction receipt',receipt.startsWith('#tasks?record=')&&(await page.locator('.ws-ai-thread').innerText()).includes('Saved after your approval'));
  await overflow('Rodo receipt reflow320');

  // First lose the request before the server sees it; then retry normally.
  const beforeDrop='Add task: Retry a blocked connection';const beforeA=await api('/api/assistant');
  await page.route('**/api/assistant',r=>r.request().method()==='POST'?r.abort():r.continue());await send(beforeDrop);await settled();await page.locator('.ws-ai-recovery').waitFor();
  await check('Before-write abort retains draft with plain recovery',(await page.locator('#ws-ai-text').inputValue())===beforeDrop&&!(await page.locator('.ws-ai-recovery').innerText()).includes('Failed to fetch'));
  await page.unroute('**/api/assistant');await send(beforeDrop);await settled();await assertOneTurn(beforeDrop,beforeA,'Before-write retry spends one credit and creates one turn/proposal');

  // Server saves a result but the network hides it; same operation retry is safe.
  const afterDrop='Add task: Recover a saved response';const beforeB=await api('/api/assistant');let lostOperation;
  await page.route('**/api/assistant',async r=>{if(r.request().method()==='POST'){lostOperation=r.request().postDataJSON().operationId;await r.fetch();await r.abort();}else await r.continue();});await send(afterDrop);await settled();
  await check('After-save abort keeps the exact text draft',(await page.locator('#ws-ai-text').inputValue())===afterDrop);await shot('rodo-after-save-network-recovery-320');
  await page.unroute('**/api/assistant');await send(afterDrop);await settled();await assertOneTurn(afterDrop,beforeB,'After-save same-text retry has one credit/turn/proposal');
  const savedRequest=await api('/api/assistant/requests/'+encodeURIComponent(lostOperation));await check('Saved request endpoint confirms completed request',savedRequest.job?.status==='done');

  // A separate hidden response is recovered through the explicit check control.
  const recoverText='Add task: Recover through saved conversation';const beforeC=await api('/api/assistant');
  await page.route('**/api/assistant',async r=>{if(r.request().method()==='POST'){await r.fetch();await r.abort();}else await r.continue();});await send(recoverText);await settled();await page.unroute('**/api/assistant');
  await page.locator('[data-ai=check-conversation]').click();await page.waitForFunction(()=>document.querySelector('#ws-ai-text')?.value==='');
  await check('Check saved conversation clears recovered draft',(await page.locator('#ws-ai-text').inputValue())===''&&(await page.locator('.ws-ai-thread').innerText()).includes('Recover through saved conversation'));
  await assertOneTurn(recoverText,beforeC,'Conversation recovery does not repeat the AI request');

  // Exact evidence links open the original scoped event, not a generic list.
  const source=await api('/api/ws/memory',{text:'Exact original source: supplier date remains unknown; do not invent 18 Dec.',operationId:'source-qa-original-001'});
  await page.goto(base+'/pilot#memory?event='+encodeURIComponent(source.item.id),{waitUntil:'load'});await page.locator('.ws-memory-source .ws-memory-text').waitFor();
  await check('Exact memory source opens original unmodified text',(await page.locator('.ws-memory-source .ws-memory-text').innerText())===source.item.text);await overflow('Exact source reflow320');await shot('memory-exact-source-320');
  await page.keyboard.press('Escape');await check('Exact source Escape returns to Memory',await page.locator('#ws-sheet').isHidden()&&new URL(page.url()).hash==='#memory');
  const events=await store.wsMemoryList(session.id);const change=events.find(x=>x.kind==='record_change');
  await page.goto(base+'/pilot#memory?event='+encodeURIComponent(change.id),{waitUntil:'load'});await page.locator('.ws-source-diff').waitFor();await check('Saved change source exposes before and after values',(await page.locator('.ws-source-diff').innerText()).includes('Before')&&(await page.locator('.ws-source-diff').innerText()).includes('After'));await page.keyboard.press('Escape');
  const other=await store.createSession(store.randomToken(),invitation.code,'Other synthetic business');const foreign=await store.wsCaptureMemory(other.id,'Foreign synthetic source; must stay inaccessible.','foreign-source-qa-001');
  await page.goto(base+'/pilot#memory?event='+encodeURIComponent(foreign.item.id),{waitUntil:'load'});await page.locator('.ws-memory-source [role=alert]').waitFor();await check('Foreign memory source displays safe not-found state',!(await page.locator('.ws-memory-source').innerText()).includes('Foreign synthetic source')&&(await page.locator('.ws-memory-source [role=alert]').innerText()).includes('not found'));await shot('memory-foreign-source-not-found-320');await page.keyboard.press('Escape');

  // A second synthetic state contains exactly425independent blocked-task signals.
  for(const r of await store.wsList(session.id))await store.wsDel(session.id,r.type,r.id);
  const at=new Date().toISOString();await Promise.all(Array.from({length:425},(_,i)=>store.wsPut(session.id,{type:'task',id:'queue-'+String(i).padStart(4,'0'),title:'Synthetic blocked item '+i,status:'stuck',assignee:'QA owner',due:'2026-12-01',priority:'medium',created_at:at,updated_at:at,revision:1})));
  await page.setViewportSize({width:375,height:812});await page.goto(base+'/pilot#now',{waitUntil:'load'});await page.waitForFunction(()=>window.BLAssistant?.attention()?.counts?.total===425);
  await page.locator('.ws-bell').click();await page.locator('#ws-ai-panel .ws-ai-alerts').waitFor();
  await check('Large review queue keeps exact total425',(await page.locator('[data-ai=alert-filter][data-k=open]').innerText())==='Open (425)');
  let pages=0;while(await page.locator('[data-ai=load-more-alerts]').isVisible()){const count=await page.locator('#ws-ai-panel .ws-ai-alerts>li').count();await page.locator('[data-ai=load-more-alerts]').click();await page.waitForFunction(n=>document.querySelectorAll('#ws-ai-panel .ws-ai-alerts>li').length>n,count);pages++;if(pages>8)throw Error('Review pagination failed to terminate');}
  await check('Load-more reaches all425checks without duplicates',await page.locator('#ws-ai-panel .ws-ai-alerts>li').count()===425&&await page.locator('#ws-ai-panel [data-alert-id]').evaluateAll(es=>new Set(es.map(e=>e.dataset.alertId)).size)===425,{pages});
  await check('Rule-only queue has no fabricated AI review labels',await page.locator('#ws-ai-panel .ws-ai-alerts .ws-chip').filter({hasText:'AI review'}).count()===0);
  await shot('alerts-all425-375');
  await page.locator('[data-ai=attention-dismiss]').first().click();await page.waitForFunction(()=>document.querySelector('[data-ai=alert-filter][data-k=dismissed]')?.textContent==='Dismissed (1)');
  await check('Global filter counts remain accurate after dismissal',(await page.locator('[data-ai=alert-filter][data-k=open]').innerText())==='Open (424)');
  await page.locator('[data-ai=alert-filter][data-k=dismissed]').click();await check('Dismissed filter shows the dismissed item',await page.locator('#ws-ai-panel .ws-ai-alerts>li').count()===1);await page.locator('[data-ai=attention-reopen]').first().click();await page.waitForFunction(()=>document.querySelector('[data-ai=alert-filter][data-k=open]')?.textContent==='Open (425)');
  await check('Reopen restores global count425',(await page.locator('[data-ai=alert-filter][data-k=dismissed]').innerText())==='Dismissed (0)');await page.keyboard.press('Escape');
  await check('Integrated browser has no runtime errors',errors.length===0,{errors});await flush();
  console.log(JSON.stringify({checks:result.checks,errors},null,2));if(result.checks.some(v=>!v.pass))process.exitCode=1;
}catch(error){result.failure={message:error.message,stack:error.stack};try{await shot('failure');}catch{}await flush();console.log(error.stack);process.exitCode=1;}
finally{await browser.close();server.close();}
