/* Workspace assistant: credits, welcome, validated suggestions and alerts. Mock AI, in-memory store. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adminLogin } from './admin-login.js';

Object.assign(process.env, {
  AWS_LAMBDA_FUNCTION_NAME: 'baselattice-assistant-test', AI_MODE: 'mock', TABLE_NAME: '', WORKER_FUNCTION: '', MAIL_FROM: '',
  ADMIN_PASSWORD: 'assistant-test-admin-password', SESSION_SECRET: 'a'.repeat(40), PUBLIC_URL: 'http://localhost', GTM_ID: '', META_PIXEL_ID: '',
  ASSISTANT_CREDITS: '3',
});
const { app } = await import('../server/app.js');
// A workspace made before 21 Dec 2026 (plan review, setup form, requirements interview); open-workspace.test.js covers the new way.
(await import('../server/open-workspace.js')).straight.on = false;
const store = await import('../server/store.js');
const { ruleAlerts, cleanActions, welcomeText, speechLang } = await import('../server/assistant.js');
const server = app.listen(0, '127.0.0.1');
await new Promise(resolve => server.once('listening', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
test.after(() => server.close());

let n = 0;
function client(jar = {}) {
  const ip = `203.0.113.${++n}`;
  const req = async (path, body) => {
    const r = await fetch(base + path, { method: body === undefined ? 'GET' : 'POST', headers: { 'Content-Type': 'application/json', 'CloudFront-Viewer-Address': `${ip}:1`, Cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ') }, body: body === undefined ? undefined : JSON.stringify(body) });
    for (const c of r.headers.getSetCookie()) { const f = c.split(';')[0]; const i = f.indexOf('='); jar[f.slice(0, i)] = f.slice(i + 1); }
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  return req;
}
const plan = {
  business_name: 'Assist Co', one_line: 'x', how_it_makes_money: 'x',
  strategy: { name: 'x', what_you_offer: 'x', why_it_wins: 'x', where_it_can_cost: 'x' },
  stages: [{ name: 'x', what_happens: 'x', value_created: 'x', risk: 'x' }],
  signals: [{ name: 'Late final payment', watch_for: 'Invoice unpaid after handover', act_when: 'Day 8', why_it_matters: 'Cash', where_to_see_it: 'Invoices' }],
  playbooks: [{ signal: 'Late final payment', next_move: 'Call the client', owner_role: 'Accounts', due: 'Day 8', customer_message: 'x', approved_by: 'Owner', guardrail: 'x', check_again: 'x', if_it_works: 'x', if_not: 'x' }],
  measures: [{ name: 'Days to final payment', kind: 'cash', how_to_measure: 'x', starting_point: 'x' }],
  roles: [{ role: 'Project lead', responsibilities: 'x' }],
  first_workflow: { name: 'Extras approved first', why_first: 'x', steps: ['Project lead prices the extra.', 'Owner approves.'] },
  assumptions: [],
};
async function pilotClient() {
  const invite = await store.createInvite({ label: 'Assist Co', max_sessions: 1, budget_usd: null, expires_at: new Date(Date.now() + 864e5).toISOString(), email: `o${++n}@example.com`, name: 'Owner' });
  const token = store.randomToken();
  const s = await store.createSession(token, invite.code);
  await store.addFramework(s.id, 1, JSON.stringify(plan));
  await store.updateSession(s.id, { status: 'framework', business_name: 'Assist Co' });
  const owner = client({ bl_s: token });
  assert.equal((await owner('/api/session/review', { version: 1, checks: {} })).status, 200);
  const conf = await owner('/api/session/confirm', {});
  const p = client();
  assert.equal((await p('/api/pilot/access/redeem', { token: new URL(conf.body.access.url).searchParams.get('token') })).status, 200);
  return { p, id: s.id, owner };
}

test('welcome is free, messages use credits, run-out asks admin, admin tops up', async () => {
  const { p, id } = await pilotClient();
  assert.equal((await p('/api/assistant')).body.messages.length, 0, 'no welcome before workspace setup');
  assert.equal((await p('/api/ws/setup', { companyName: 'Assist Co', teamSize: '2-5', currency: 'AED', theme: 'dark', accent: 'green' })).status, 200);
  const first = (await p('/api/assistant')).body;
  assert.equal(first.messages.length, 1);
  assert.match(first.messages[0].content, /Your workspace is ready, Assist Co/);
  assert.match(first.messages[0].content, /Extras approved first/);
  assert.deepEqual([first.credits.left, first.credits.granted], [3, 3]);
  const r1 = (await p('/api/assistant', { text: 'add task: Send pre-handover summary' })).body;
  assert.equal(r1.credits.left, 2);
  const card = r1.messages.at(-1);
  assert.equal(card.actions.length, 1);
  assert.equal(card.actions[0].type, 'task');
  assert.equal(card.actions[0].fields.title, 'Send pre-handover summary');
  assert.equal((await store.wsList(id)).filter(r => r.title === 'Send pre-handover summary').length, 0, 'chat is stored, but the proposed task is not applied yet');
  const applied = await p('/api/assistant/action', { key: card.key, index: 0, action: 'apply' });
  assert.equal(applied.status, 200);
  assert.equal(applied.body.record.title, 'Send pre-handover summary');
  assert.equal((await store.wsList(id)).filter(r => r.title === 'Send pre-handover summary').length, 1);
  assert.equal((await p('/api/assistant')).body.messages.at(-1).actions[0].state, 'done');
  assert.equal((await p('/api/assistant/action', { key: 'A#M#bad', index: 0, action: 'apply' })).status, 400);
  assert.equal((await p('/api/assistant/action', { key: card.key, index: 0, state: 'done' })).status, 400, 'clients cannot mark an unsaved record done');
  await p('/api/assistant', { text: 'hello' });
  await p('/api/assistant', { text: 'hello again' });
  const out = await p('/api/assistant', { text: 'one more' });
  assert.equal(out.status, 402, 'no credits left');
  const asked = (await p('/api/assistant/credits/request', {})).body.credits;
  assert.ok(asked.requestedAt);
  const admin = client();
  await adminLogin(admin);
  const ov = (await admin('/api/admin/overview')).body;
  assert.ok(ov.creditRequests.some(c => c.id === id), 'request shows in admin');
  assert.ok(ov.assistantUsd100.typical > 0);
  const row = (await admin('/api/admin/pilots')).body.pilots.find(x => x.id === id);
  assert.equal(row.credits.left, 0);
  assert.equal((await client()(`/api/admin/pilots/${id}/credits`, { add: 100 })).status, 401, 'admin only');
  const topped = (await admin(`/api/admin/pilots/${id}/credits`, { add: 100 })).body.credits;
  assert.deepEqual([topped.left, topped.granted, topped.requestedAt], [100, 103, null]);
  assert.equal((await p('/api/assistant', { text: 'back again' })).status, 200);
  assert.equal((await admin(`/api/admin/pilots/${id}/credits`, { add: 5000 })).status, 400);
});

test('test-mode BaseLattice suggests a record of a ready-made list, so its Switch on note can be checked', async () => {
  const { p } = await pilotClient();
  assert.equal((await p('/api/ws/setup', { companyName: 'Assist Co', teamSize: '2-5', currency: 'AED', theme: 'dark', accent: 'green' })).status, 200);
  const card = (await p('/api/assistant', { text: 'add a product: Vanilla cake' })).body.messages.at(-1);
  assert.equal(card.actions.length, 1);
  assert.equal(card.actions[0].type, 'product');
  assert.equal(card.actions[0].fields.name, 'Vanilla cake');
  const deal = (await p('/api/assistant', { text: 'add a contract: Supply deal with Al Noor Perfumes' })).body.messages.at(-1);
  assert.equal(deal.actions.length, 1, 'a contract has its title and party, so it is not dropped');
  assert.deepEqual([deal.actions[0].type, deal.actions[0].fields.title, deal.actions[0].fields.party], ['contract', 'Supply deal with Al Noor Perfumes', 'Al Noor Perfumes']);
});

test('suggestions are validated against the workspace; bad ones are dropped', () => {
  const records = [{ type: 'project', id: 'p1', name: 'Villa' }, { type: 'task', id: 't1', title: 'Old' }];
  const out = cleanActions([
    { op: 'add', type: 'invoice', id: '', summary: 'Invoice', fields_json: JSON.stringify({ customer: 'Client', amount: '4,500', due: '2027-01-31', project: 'p1' }) },
    { op: 'add', type: 'invoice', id: '', summary: 'No amount', fields_json: JSON.stringify({ customer: 'Client' }) },
    { op: 'add', type: 'task', id: '', summary: 'Bad project', fields_json: JSON.stringify({ title: 'x', project: 'nope' }) },
    { op: 'update', type: 'task', id: 't1', summary: 'Done', fields_json: JSON.stringify({ status: 'done' }) },
    { op: 'update', type: 'task', id: 'missing', summary: 'x', fields_json: JSON.stringify({ status: 'done' }) },
    { op: 'add', type: 'secret', id: '', summary: 'x', fields_json: '{}' },
    { op: 'add', type: 'task', id: '', summary: 'x', fields_json: 'not json' },
    { op: 'add', type: 'task', id: '', summary: 'x', fields_json: JSON.stringify({ title: 'x', owner_note: 'unknown field' }) },
  ], records);
  assert.equal(out.length, 2);
  assert.equal(out[0].type, 'invoice');
  assert.equal(out[0].fields.amount, 4500, 'canonical validated fields are stored for atomic application');
  assert.deepEqual(out[1].fields, { status: 'done' });
});

test('rule alerts: late money, late and stuck tasks, cash squeeze, risks happening', () => {
  const today = '2027-03-10';
  const a = ruleAlerts([
    { type: 'invoice', id: 'i1', customer: 'Client A', amount: 9000, due: '2027-02-20', status: 'sent' },
    { type: 'invoice', id: 'i2', customer: 'Client B', amount: 1000, due: '2027-03-15', status: 'sent' },
    { type: 'invoice', id: 'i3', customer: 'Client C', amount: 1000, due: '2027-01-01', status: 'paid' },
    { type: 'bill', id: 'b1', supplier: 'Supplier', amount: 5000, due: '2027-03-18', status: 'unpaid' },
    { type: 'task', id: 't1', title: 'Late one', due: '2027-03-01', status: 'todo' },
    { type: 'task', id: 't2', title: 'Stuck one', status: 'stuck' },
    { type: 'risk', id: 'r1', title: 'Extra work unapproved', status: 'triggered', next_step: 'Price it' },
  ], { currency: 'AED' }, today);
  const ids = a.map(x => x.id);
  assert.deepEqual(ids.sort(), ['cash-14', 'inv-i1', 'risk-r1', 'tasks-late', 'tasks-stuck'].sort());
  assert.match(a.find(x => x.id === 'inv-i1').title, /18 days late/);
  assert.equal(a.find(x => x.id === 'inv-i1').level, 'bad');
  assert.deepEqual(ruleAlerts([], {}, today), []);
});

test('weekly AI check-up requires explicit opt-in, runs once a week, and costs no credits', async () => {
  const { p } = await pilotClient();
  await p('/api/ws/setup', { companyName: 'Assist Co', teamSize: '2-5', currency: 'AED', theme: 'dark', accent: 'green' });
  assert.equal((await p('/api/assistant/alerts')).body.checkupDue, false, 'no check-up on a just-seeded workspace');
  await new Promise(r => setTimeout(r, 5));
  await p('/api/ws/r/invoice', { customer: 'Client', amount: 100, due: '2020-01-01', status: 'sent' });
  await p('/api/ws/r/bill', { supplier: 'Supplier', amount: 50, due: '2020-01-02', status: 'unpaid' });
  const before = (await p('/api/assistant')).body.credits.left;
  const al = (await p('/api/assistant/alerts')).body;
  assert.equal(al.checkupEnabled, false);
  assert.equal(al.checkupDue, false);
  assert.ok(al.alerts.some(x => x.source === 'rule'));
  const callsBefore = (await store.callsThisMonth()).filter(c => c.purpose === 'checkup').length;
  assert.equal((await p('/api/assistant/checkup', {})).body.ran, false, 'direct POST cannot bypass the disabled setting');
  assert.equal((await store.callsThisMonth()).filter(c => c.purpose === 'checkup').length, callsBefore);
  assert.equal((await p('/api/ws/profile', { aiCheckupEnabled: 'true' })).status, 400, 'truthy strings are not consent');
  assert.equal((await p('/api/ws/profile', { aiCheckupEnabled: true })).status, 200);
  assert.equal((await p('/api/assistant/alerts')).body.checkupDue, true);
  const concurrent = await Promise.all([p('/api/assistant/checkup', {}), p('/api/assistant/checkup', {})]);
  assert.equal(concurrent.filter(r => r.body.ran).length, 1, 'parallel tabs claim one weekly request');
  assert.ok(concurrent.some(r => r.body.alerts.some(x => x.source === 'ai')));
  assert.equal((await p('/api/assistant/checkup', {})).body.ran, false, 'not again this week');
  assert.equal((await p('/api/assistant/alerts')).body.checkupDue, false);
  assert.equal((await p('/api/assistant')).body.credits.left, before, 'no credits used');
  await p('/api/ws/profile', { aiCheckupEnabled: false });
  const off = (await p('/api/assistant/alerts')).body;
  assert.equal(off.checkupEnabled, false);
  assert.equal(off.checkupDue, false);
  assert.ok(off.alerts.every(a => a.source === 'rule'), 'cached AI alerts are hidden after opt-out');
  assert.equal((await p('/api/assistant/checkup', {})).body.ran, false);
  assert.equal((await client()('/api/assistant')).status, 401, 'signed-out visitors get nothing');
});

test('welcome text uses only the plan and workspace', () => {
  const t = welcomeText({ businessName: 'B', workflow: { name: 'Flow' } }, { companyName: 'C' }, [{ type: 'task', id: 'x', title: 'a' }]);
  assert.match(t, /Your workspace is ready, C/);
  assert.match(t, /1\. Give your 1 plan task an owner/);
  assert.doesNotMatch(t, /Al Noor|Cafe/);
});

test('atomic apply retries and parallel requests create one record and retain one done action', async () => {
  const { p, id } = await pilotClient();
  await p('/api/ws/setup', { companyName: 'Assist Co', teamSize: '2-5', currency: 'AED', theme: 'dark', accent: 'mono' });
  const key = await store.addAssistantMessage(id, { role: 'assistant', content: 'Review this task.', actions: cleanActions([{ op: 'add', type: 'task', summary: 'Confirm project dates', fields_json: JSON.stringify({ title: 'Confirm project dates' }) }], await store.wsList(id)) });
  const send = () => p('/api/assistant/action', { key, index: 0, action: 'apply' });
  const parallel = await Promise.all([send(), send(), send()]);
  assert.ok(parallel.every(r => r.status === 200), JSON.stringify(parallel));
  assert.equal(new Set(parallel.map(r => r.body.record.id)).size, 1);
  assert.equal((await store.wsList(id)).filter(r => r.title === 'Confirm project dates').length, 1);
  assert.equal((await store.getAssistantMessage(id, key)).actions[0].state, 'done');
  const first = parallel[0].body.record;
  const edited = await p(`/api/ws/r/task/${first.id}`, { revision: first.revision, title: 'Owner changed the title' });
  assert.equal(edited.status, 200);
  const retry = await send();
  assert.equal(retry.body.existing, true);
  assert.equal(retry.body.record.title, 'Owner changed the title', 'retry returns the current record rather than overwriting UI with the old result snapshot');
  assert.equal((await p(`/api/ws/r/task/${first.id}/delete`, { revision: retry.body.record.revision })).status, 200);
  const deletedRetry = await send();
  assert.equal(deletedRetry.status, 200);
  assert.equal(deletedRetry.body.record, null);
  assert.equal((await store.wsList(id)).some(r => r.id === first.id), false, 'retry never recreates a deleted result');
});

test('different suggestions apply concurrently without losing sibling action states', async () => {
  const { p, id } = await pilotClient();
  await p('/api/ws/setup', { companyName: 'Assist Co' });
  const key = await store.addAssistantMessage(id, { role: 'assistant', content: 'Review both tasks.', actions: cleanActions([
    { op: 'add', type: 'task', summary: 'Task one', fields_json: '{"title":"Assistant task one"}' },
    { op: 'add', type: 'task', summary: 'Task two', fields_json: '{"title":"Assistant task two"}' },
  ], await store.wsList(id)) });
  const responses = await Promise.all([0, 1].map(index => p('/api/assistant/action', { key, index, action: 'apply' })));
  assert.ok(responses.every(r => r.status === 200), JSON.stringify(responses));
  assert.deepEqual((await store.getAssistantMessage(id, key)).actions.map(a => a.state), ['done', 'done']);
  assert.equal((await store.wsList(id)).filter(r => /^Assistant task (one|two)$/.test(r.title || '')).length, 2);
});

test('apply versus dismiss has one winner; a saved action cannot later be marked skipped', async () => {
  const { p, id } = await pilotClient();
  await p('/api/ws/setup', { companyName: 'Assist Co' });
  const key = await store.addAssistantMessage(id, { role: 'assistant', content: 'Review task.', actions: cleanActions([{ op: 'add', type: 'task', summary: 'Race task', fields_json: '{"title":"Race task"}' }], await store.wsList(id)) });
  const results = await Promise.all(['apply', 'dismiss'].map(action => p('/api/assistant/action', { key, index: 0, action })));
  assert.equal(results.filter(r => r.status === 200).length, 1, JSON.stringify(results));
  assert.equal(results.filter(r => r.status === 409).length, 1);
  const action = (await store.getAssistantMessage(id, key)).actions[0];
  const saved = (await store.wsList(id)).filter(r => r.title === 'Race task');
  assert.equal(saved.length, action.state === 'done' ? 1 : 0, 'record and action status always agree');
});

test('stale update and deleted references fail without any partial action or record write', async () => {
  const { p, id } = await pilotClient();
  await p('/api/ws/setup', { companyName: 'Assist Co' });
  const original = (await p('/api/ws/r/task', { title: 'Original title' })).body.record;
  const actions = cleanActions([{ op: 'update', type: 'task', id: original.id, summary: 'Assistant title change', fields_json: '{"title":"Assistant title"}' }], await store.wsList(id));
  assert.equal(actions[0].revision, original.revision);
  const key = await store.addAssistantMessage(id, { role: 'assistant', content: 'Review update.', actions });
  await p(`/api/ws/r/task/${original.id}`, { revision: original.revision, title: 'Owner updated first' });
  assert.equal((await p('/api/assistant/action', { key, index: 0, action: 'apply' })).status, 409);
  assert.equal((await store.wsGet(id, 'task', original.id)).title, 'Owner updated first');
  assert.equal((await store.getAssistantMessage(id, key)).actions[0].state, 'new');
  const project = (await p('/api/ws/r/project', { name: 'Temporary project' })).body.record;
  const add = cleanActions([{ op: 'add', type: 'task', summary: 'Task with removed project', fields_json: JSON.stringify({ title: 'Linked suggestion', project: project.id }) }], await store.wsList(id));
  const linkedKey = await store.addAssistantMessage(id, { role: 'assistant', content: 'Review task.', actions: add });
  await p(`/api/ws/r/project/${project.id}/delete`, { revision: project.revision });
  assert.equal((await p('/api/assistant/action', { key: linkedKey, index: 0, action: 'apply' })).status, 400);
  assert.equal((await store.getAssistantMessage(id, linkedKey)).actions[0].state, 'new');
  assert.equal((await store.wsList(id)).some(r => r.title === 'Linked suggestion'), false);
});

test('action API enforces owner scope and ignores no client-supplied replacement fields', async () => {
  const { p, id } = await pilotClient();
  await p('/api/ws/setup', { companyName: 'Assist Co' });
  const key = await store.addAssistantMessage(id, { role: 'assistant', content: 'Review task.', actions: cleanActions([{ op: 'add', type: 'task', summary: 'Approved suggestion', fields_json: '{"title":"Stored suggestion title"}' }], await store.wsList(id)) });
  assert.equal((await client()('/api/assistant/action', { key, index: 0, action: 'apply' })).status, 401);
  const foreign = await pilotClient();
  assert.equal((await foreign.p('/api/assistant/action', { key, index: 0, action: 'apply' })).status, 404);
  assert.equal((await p('/api/assistant/action', { key, index: 0, action: 'apply', fields: { title: 'Tampered title' } })).status, 400);
  assert.equal((await store.wsList(id)).some(r => r.title === 'Tampered title'), false);
  assert.equal((await store.getAssistantMessage(id, key)).actions[0].state, 'new');
});

test('applying a linked plan task returns the synchronized pilot state and revision', async () => {
  const { p, id } = await pilotClient();
  const setup = await p('/api/ws/setup', { companyName: 'Assist Co' });
  const task = setup.body.records.find(r => r.type === 'task' && r.planActionId);
  assert.ok(task);
  const before = await store.getPilot(id);
  const key = await store.addAssistantMessage(id, { role: 'assistant', content: 'Review this task update.', actions: cleanActions([{ op: 'update', type: 'task', id: task.id, summary: 'Complete plan task', fields_json: '{"status":"done"}' }], setup.body.records) });
  const applied = await p('/api/assistant/action', { key, index: 0, action: 'apply' });
  assert.equal(applied.status, 200);
  assert.equal(applied.body.record.status, 'done');
  assert.equal(applied.body.pilot.actions.find(a => a.id === task.planActionId).status, 'done');
  assert.equal(applied.body.pilot.actions.find(a => a.id === task.planActionId).taskRevision, applied.body.record.revision);
  assert.equal(applied.body.pilot.revision, before.revision + 1);
  const retry = await p('/api/assistant/action', { key, index: 0, action: 'apply' });
  assert.equal(retry.status, 200);
  assert.equal(retry.body.existing, true);
  assert.equal(retry.body.pilot.revision, applied.body.pilot.revision, 'retry returns the synchronized state without another write');
});

test('natural voice: needs a sign-in, falls back without a key, sends Google the right language, never spends credits', async () => {
  assert.equal(speechLang('Your invoice is late.'), 'en');
  assert.equal(speechLang('فاتورتك متأخرة'), 'ar');
  assert.equal(speechLang('നിങ്ങളുടെ ബിൽ'), 'ml');
  const anon = client();
  assert.equal((await anon('/api/assistant/speak', { text: 'Hi' })).status, 401);
  assert.equal((await anon('/api/session/speak', { text: 'Hi' })).status, 401);
  const { p, owner } = await pilotClient();
  const off = await p('/api/assistant/speak', { text: 'Hi' });
  assert.equal(off.status, 200); assert.equal(off.body.enabled, false);
  const realFetch = globalThis.fetch, sent = [];
  process.env.GOOGLE_TTS_KEY = 'test-key';
  globalThis.fetch = async (url, opts) => {
    if (!String(url).startsWith('https://texttospeech.googleapis.com/')) return realFetch(url, opts);
    sent.push({ key: opts.headers['x-goog-api-key'], body: JSON.parse(opts.body) });
    return new Response(JSON.stringify({ audioContent: 'QUJD' }), { status: 200 });
  };
  try {
    const before = (await p('/api/assistant')).body.credits.left;
    const r = await p('/api/assistant/speak', { text: '(Test mode) مرحبا، كيف أساعدك؟' });
    assert.equal(r.status, 200); assert.equal(r.body.audio, 'QUJD');
    assert.equal(sent[0].key, 'test-key');
    assert.equal(sent[0].body.voice.languageCode, 'ar-XA');
    assert.equal(sent[0].body.input.text, 'مرحبا، كيف أساعدك؟');
    assert.equal((await p('/api/assistant')).body.credits.left, before, 'voice costs no credits');
    assert.equal((await owner('/api/session/speak', { text: 'x'.repeat(5000) })).status, 200);
    assert.equal(sent.at(-1).body.input.text.length, 900, 'long text is capped');
  } finally { globalThis.fetch = realFetch; delete process.env.GOOGLE_TTS_KEY; }
});
