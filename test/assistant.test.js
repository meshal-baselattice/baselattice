/* Workspace assistant: credits, welcome, validated suggestions and alerts. Mock AI, in-memory store. */
import { test } from 'node:test';
import assert from 'node:assert/strict';

Object.assign(process.env, {
  AWS_LAMBDA_FUNCTION_NAME: 'baselattice-assistant-test', AI_MODE: 'mock', TABLE_NAME: '', WORKER_FUNCTION: '', MAIL_FROM: '',
  ADMIN_PASSWORD: 'assistant-test-admin-password', SESSION_SECRET: 'a'.repeat(40), PUBLIC_URL: 'http://localhost', GTM_ID: '', META_PIXEL_ID: '',
  ASSISTANT_CREDITS: '3',
});
const { app } = await import('../server/app.js');
const store = await import('../server/store.js');
const { ruleAlerts, cleanActions, welcomeText } = await import('../server/assistant.js');
const server = app.listen(0);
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
  assert.match(first.messages[0].content, /Welcome to your workspace, Assist Co/);
  assert.match(first.messages[0].content, /Extras approved first/);
  assert.deepEqual([first.credits.left, first.credits.granted], [3, 3]);
  const r1 = (await p('/api/assistant', { text: 'add task: Send pre-handover summary' })).body;
  assert.equal(r1.credits.left, 2);
  const card = r1.messages.at(-1);
  assert.equal(card.actions.length, 1);
  assert.equal(card.actions[0].type, 'task');
  assert.equal(card.actions[0].fields.title, 'Send pre-handover summary');
  assert.equal((await store.wsList(id)).filter(r => r.title === 'Send pre-handover summary').length, 0, 'nothing saved until the owner taps Add');
  assert.equal((await p('/api/assistant/action', { key: card.key, index: 0, state: 'done' })).status, 200);
  assert.equal((await p('/api/assistant')).body.messages.at(-1).actions[0].state, 'done');
  assert.equal((await p('/api/assistant/action', { key: 'A#M#bad', index: 0, state: 'done' })).status, 400);
  await p('/api/assistant', { text: 'hello' });
  await p('/api/assistant', { text: 'hello again' });
  const out = await p('/api/assistant', { text: 'one more' });
  assert.equal(out.status, 402, 'no credits left');
  const asked = (await p('/api/assistant/credits/request', {})).body.credits;
  assert.ok(asked.requestedAt);
  const admin = client();
  await admin('/api/admin/login', { password: 'assistant-test-admin-password' });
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
  assert.equal(out[0].fields.amount, '4,500', 'raw fields are sent to the normal save route, which validates again');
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

test('weekly check-up runs once a week and costs no credits', async () => {
  const { p } = await pilotClient();
  await p('/api/ws/setup', { companyName: 'Assist Co', teamSize: '2-5', currency: 'AED', theme: 'dark', accent: 'green' });
  assert.equal((await p('/api/assistant/alerts')).body.checkupDue, false, 'no check-up on a just-seeded workspace');
  await new Promise(r => setTimeout(r, 5));
  await p('/api/ws/r/invoice', { customer: 'Client', amount: 100, due: '2020-01-01', status: 'sent' });
  await p('/api/ws/r/bill', { supplier: 'Supplier', amount: 50, due: '2020-01-02', status: 'unpaid' });
  const before = (await p('/api/assistant')).body.credits.left;
  const al = (await p('/api/assistant/alerts')).body;
  assert.equal(al.checkupDue, true);
  assert.ok(al.alerts.some(x => x.source === 'rule'));
  const c1 = (await p('/api/assistant/checkup', {})).body;
  assert.equal(c1.ran, true);
  assert.ok(c1.alerts.some(x => x.source === 'ai'));
  assert.equal((await p('/api/assistant/checkup', {})).body.ran, false, 'not again this week');
  assert.equal((await p('/api/assistant/alerts')).body.checkupDue, false);
  assert.equal((await p('/api/assistant')).body.credits.left, before, 'no credits used');
  assert.equal((await client()('/api/assistant')).status, 401, 'signed-out visitors get nothing');
});

test('welcome text uses only the plan and workspace', () => {
  const t = welcomeText({ businessName: 'B', workflow: { name: 'Flow' } }, { companyName: 'C' }, [{ type: 'task', id: 'x', title: 'a' }]);
  assert.match(t, /Welcome to your workspace, C/);
  assert.match(t, /1\. Give each of your 1 first-workflow tasks an owner/);
  assert.doesNotMatch(t, /Al Noor|Cafe/);
});
