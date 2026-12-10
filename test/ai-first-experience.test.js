import { test } from 'node:test';
import assert from 'node:assert/strict';
Object.assign(process.env, { AWS_LAMBDA_FUNCTION_NAME: 'ai-first-experience-test', AI_MODE: 'mock', TABLE_NAME: '', WORKER_FUNCTION: '', MAIL_FROM: '', ADMIN_PASSWORD: 'synthetic-ai-first-test', SESSION_SECRET: 'e'.repeat(48) });
const { buildAttention } = await import('../server/rodo-watch.js');
const { attentionFor } = await import('../server/rodo-agent.js');
const { createRodoTools, RodoToolError } = await import('../server/rodo-tools.js');
const { cleanActions } = await import('../server/assistant.js');
const records = Array.from({ length: 425 }, (_, i) => ({ type: 'task', id: `task-${String(i).padStart(4,'0')}`, title: `Confirm handover ${i}`, due: '2026-12-01', status: 'todo', assignee: 'Owner', revision: 1 }));
const context = { pilot: { id: 'queue-business' }, profile: { currency: 'AED' }, records, today: '2026-12-10', localTime: '2026-12-10T09:00', timeZone: 'UTC' };

test('the complete attention queue remains reachable beyond two hundred items', async () => {
  const seen = new Set();
  for (let offset = 0; offset !== null;) {
    const page = await attentionFor(context.pilot, { context, offset, limit: 100 });
    assert.equal(page.counts.total,425); assert.equal(page.counts.open,425);
    assert.ok(page.alerts.length <= 100); assert.match(page.coverage.basis,/do not confirm real-world events/);
    for (const alert of page.alerts) { assert.ok(!seen.has(alert.id)); seen.add(alert.id); }
    offset=page.nextOffset;
  }
  assert.equal(seen.size,425);
});
test('bounded rule pages preserve ordering and a changing queue has a new version', async () => {
  const first=buildAttention({ ...context, limit:200 });
  const second=buildAttention({ ...context, limit:200,offset:first.nextOffset });
  assert.equal(first.alerts.length,200); assert.equal(second.alerts.length,200);
  assert.equal(new Set([...first.alerts,...second.alerts].map(a=>a.id)).size,400);
  const a=await attentionFor(context.pilot,{context});
  const b=await attentionFor(context.pilot,{context:{...context,records:records.slice(1)}});
  assert.notEqual(a.queueVersion,b.queueVersion);
});
test('memory lookup preserves owner evidence and receipt diffs without crossing tenant scope', async () => {
  const tools=createRodoTools({pilot:{id:'mine'},memory:[
    {id:'note-a',kind:'note',text:'Clinic cannot confirm payment',truthStatus:'owner_reported',capturedAt:'2026-12-10T09:00:00Z'},
    {id:'receipt-a',kind:'record_change',text:'Clinic invoice',truthStatus:'recorded_action',changes:{due:{before:'2026-12-14',after:'2026-12-18'}},capturedAt:'2026-12-10T10:00:00Z'},
    {id:'other',tenantId:'foreign',text:'Clinic private financial record'},
  ]});
  const result=await tools.execute('search_business_memory',{query:'Clinic'});
  assert.equal(result.total,2); assert.equal(result.events[0].changes.due.after,'2026-12-18');
  assert.equal(result.events[1].truthStatus,'owner_reported'); assert.equal(result.events[1].occurredAt,null);
  assert.ok(tools.sources().every(s=>s.href.startsWith('#memory?event=')));
  await assert.rejects(tools.execute('search_business_memory',{query:'Clinic',tenantId:'foreign'}),RodoToolError);
});
test('financial context does not add unlike currencies or infer a cash balance', async () => {
  const tools=createRodoTools({pilot:{id:'mine'},profile:{currency:'AED'},records:[
    {type:'invoice',id:'aed',customer:'Clinic',amount:100,currency:'AED',status:'sent'},
    {type:'invoice',id:'usd',customer:'Other',amount:999,currency:'USD',status:'sent'},
  ]});
  const summary=await tools.execute('get_workspace_summary',{});
  assert.equal(summary.recordedUnpaidInvoiceValue,100); assert.equal(summary.excludedOtherCurrencyRecords,1);
  assert.match(summary.financialBasis,/never converted/); assert.ok(!('bankBalance' in summary));
  assert.equal((await tools.execute('get_workspace_record',{type:'invoice',id:'usd'})).record.currency,'USD');
});
test('approval previews bind old values, current revision, original currency and expiry',()=>{
  const [proposal]=cleanActions([{op:'update',type:'invoice',id:'invoice-a',fields_json:JSON.stringify({amount:120,due:'2026-12-18'})}], [{type:'invoice',id:'invoice-a',customer:'Clinic',amount:100,due:'2026-12-14',currency:'AED',revision:4}], {currency:'AED'});
  assert.deepEqual(proposal.before,{amount:100,due:'2026-12-14'});
  assert.equal(proposal.revision,4); assert.equal(proposal.currency,'AED');
  assert.ok(Date.parse(proposal.expiresAt)>Date.now()); assert.equal(proposal.state,'new');
});

test('inherited object keys cannot become model-proposed record types',()=>{
  for (const type of ['__proto__','constructor','toString']) {
    assert.deepEqual(cleanActions([{op:'add',type,fields_json:'{}'}],[]),[]);
  }
});
