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
async function flush(){await fs.writeFile(out+'focus-browser-checks.json',JSON.stringify(result,null,2));}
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
  const invitation=await store.createInvite({label:'Integrated local QA',email:'qa@example.com',name:'QA',max_sessions:1});const token=store.randomToken();const session=await store.createSession(token,invitation.code,'QA Interiors');result.fixture='Synthetic QA Interiors';
  await store.addFramework(session.id,1,JSON.stringify(SAMPLE_PLAN));await store.updateSession(session.id,{status:'framework',business_name:'QA Interiors'});
  const headers={'content-type':'application/json',cookie:'bl_s='+token};
  await fetch(base+'/api/session/review',{method:'POST',headers,body:JSON.stringify({version:1,checks:Object.fromEntries(SAMPLE_PLAN.assumptions.map((_,i)=>[i,'right']))})});
  const confirmed=await(await fetch(base+'/api/session/confirm',{method:'POST',headers,body:'{}'})).json();
  await api('/api/pilot/access/redeem',{token:new URL(confirmed.access.url).searchParams.get('token')});await api('/api/ws/setup',{companyName:'QA Interiors',currency:'AED',teamSize:'2-5',theme:'dark',accent:'mono'});
  await api('/api/ws/r/invoice',{customer:'Late payment fixture',amount:10000,status:'sent',due:'2026-01-01'});

  for(const width of [320,375,1366]){
    await page.setViewportSize({width,height:812});await openRodo();await send('Add task: Keyboard focus check '+width);await settled();
    const action=page.locator('.ws-ai-act.new').last();
    for(const kind of ['apply','dismiss']){
      const button=action.locator('[data-ai='+kind+']');await button.focus();
      const geometry=await button.evaluate(el=>{const r=el.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2),foot=document.querySelector('.rodo-dock .ws-ai-foot')?.getBoundingClientRect();return {top:r.top,bottom:r.bottom,centerHit:hit?.tagName,centerHitClass:hit?.className,uncovered:hit===el||el.contains(hit),footerTop:foot?.top};});
      await check('Keyboard '+kind+' unobscured at'+width,geometry.uncovered,geometry);
    }
    const field=action.locator('.ws-ai-review dd').last();await field.evaluate(el=>el.scrollIntoView({block:'center'}));
    const readable=await field.evaluate(el=>{const r=el.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return{top:r.top,bottom:r.bottom,uncovered:hit===el||el.contains(hit),hit:hit?.className};});
    await check('Last review field readable at'+width,readable.uncovered,readable);await shot('rodo-focus-review-'+width);
  }
  await check('Focus checks have no runtime errors',errors.length===0);await fs.writeFile(out+'focus-browser-checks.json',JSON.stringify(result,null,2));console.log(JSON.stringify(result.checks,null,2));if(result.checks.some(c=>!c.pass))process.exitCode=1;
}catch(error){result.failure={message:error.message};await flush();throw error;}finally{await browser.close();server.close();}
