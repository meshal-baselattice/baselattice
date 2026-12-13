/* Modules Rodo designs for the business (made.js): the design is checked, switched on, and records are
   saved against it. Mock AI, in-memory store. */
import { test } from 'node:test';
import assert from 'node:assert/strict';

Object.assign(process.env, {
  AWS_LAMBDA_FUNCTION_NAME: 'baselattice-made-test', AI_MODE: 'mock', TABLE_NAME: '', WORKER_FUNCTION: '', MAIL_FROM: '',
  ADMIN_PASSWORD: 'assistant-test-admin-password', SESSION_SECRET: 'a'.repeat(40), PUBLIC_URL: 'http://localhost', GTM_ID: '', META_PIXEL_ID: '',
  ASSISTANT_CREDITS: '3',
});
const { app } = await import('../server/app.js');
const store = await import('../server/store.js');
const { setJourneyStage, journeyOf } = await import('../server/journey.js');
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
  assert.equal((await owner('/api/session/review', { version: 1, checks: {} })).status, 200);
  const conf = await owner('/api/session/confirm', {});
  const p = client();
  assert.equal((await p('/api/pilot/access/redeem', { token: new URL(conf.body.access.url).searchParams.get('token') })).status, 200);
  return { p, id: s.id, owner };
}


const setup = p => p('/api/ws/setup', { companyName: 'Dana Toys', teamSize: '2-5', currency: 'QAR', theme: 'dark', accent: 'green' });
const ok = r => { assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body; };


const { designSpec } = await import('../server/made.js');

test('a design is checked strictly: unknown types, broken links and bad blocks never get through', () => {
  const d = designSpec({ intro: 'x', cannot: [{ need: 'E-signatures', why: 'needs a signing step' }], modules: [
    { key: 'Clients!', name: 'Clients', purpose: 'p', icon: 'rocket', why: '', entities: [
      { key: 'client', base: 'party', role: 'vendorish', name: 'Client', plural: 'Clients', intro: '', empty: '', add: '', title: 'nope', fields: [
        { key: 'name', label: '<b>Name</b>', type: 'text', required: true, list: true, options: [], ref: '', help: '' },
        { key: 'run', label: 'Script', type: 'javascript', required: false, list: false, options: [], ref: '', help: '' },
        { key: 'tier', label: 'Tier', type: 'select', required: false, list: false, options: ['Only one'], ref: '', help: '' },
        { key: 'owner', label: 'Owner', type: 'ref', required: false, list: false, options: [], ref: 'ghost.thing', help: '' },
        { key: 'starts', label: 'Starts', type: 'date', required: false, list: false, options: [], ref: '', help: '' }],
        period: { on: true, start: 'starts', end: 'starts', soon_days: 900, active: '', soon: '', ended: '' }, due: { on: true, field: 'name', done: '', label: '' }, document: { on: true, name: '', template: '' } }] }] });
  assert.equal(d.modules.length, 1);
  const m = d.modules[0], e = m.entities[0];
  assert.equal(m.key, 'clients');
  assert.equal(m.icon, 'box', 'unknown icon falls back');
  assert.equal(e.base, 'party');
  assert.equal(e.role, 'customer', 'unknown role falls back to the base default');
  assert.deepEqual(e.fields.map(f => f.key), ['name', 'owner', 'starts'], 'unknown type and a one-option choice are dropped');
  assert.equal(e.fields[0].label, '<b>Name</b>', 'kept as text; the page escapes it');
  assert.equal(e.fields.find(f => f.key === 'owner').type, 'text', 'a link to nothing becomes text');
  assert.equal(e.title, 'name');
  assert.equal(e.period, null, 'start and end must be two date fields');
  assert.equal(e.due, null, 'due needs a date field');
  assert.equal(e.document, null, 'a document needs a template');
  assert.equal(d.cannot[0].need, 'E-signatures');
});

test('Rodo designs the modules from the agreed requirements; the owner switches them on and keeps records in them', async () => {
  const { p, id } = await pilotClient();
  ok(await setup(p));
  assert.equal((await p('/api/ws/made/design', {})).status, 409, 'requirements first');
  await store.wsCreate(id, { type: 'requirement', kind: 'module', title: 'Clients with KYC', details: 'x', module: '', status: 'agreed', source: 'interview' });

  let v = ok(await p('/api/ws/made/design', {}));
  assert.ok(v.draft.modules.length >= 3);
  assert.deepEqual(v.modules, [], 'nothing is on until the owner says so');
  assert.equal((await p('/api/ws/made/r', { app: 'clients', entity: 'client', values: { name: 'Acme' } })).status, 404, 'not on yet');
  v = ok(await p('/api/ws/made/switch-on', {}));
  assert.equal(v.draft, null);
  assert.ok(v.modules.some(m => m.key === 'subscriptions'));
  assert.ok(v.cannot.length);
  assert.deepEqual(ok(await p('/api/ws')).profile.modules, [], 'built-in modules without records are switched off');

  const acme = ok(await p('/api/ws/made/r', { app: 'clients', entity: 'client', values: { name: 'Acme', email: 'ops@acme.test', kyc_done: true } })).record;
  assert.equal(acme.type, 'made');
  assert.equal(acme.base, 'party');
  assert.equal(acme.role, 'customer');
  assert.equal((await p('/api/ws/made/r', { app: 'clients', entity: 'client', values: { email: 'x@y.test' } })).status, 400, 'name is needed');
  assert.equal((await p('/api/ws/made/r', { app: 'clients', entity: 'client', values: { name: 'B', email: 'not-an-email' } })).status, 400);
  assert.equal((await p('/api/ws/made/r', { app: 'clients', entity: 'client', values: { name: 'B', secret: 1 } })).status, 400, 'unknown field');

  const bad = await p('/api/ws/made/r', { app: 'subscriptions', entity: 'subscription', values: { client: 'nope', plan: 'Starter', starts: '2027-01-01', ends: '2027-04-01' } });
  assert.equal(bad.status, 400, 'a link must point at a real client');
  assert.equal((await p('/api/ws/made/r', { app: 'subscriptions', entity: 'subscription', values: { client: acme.id, plan: 'Platinum', starts: '2027-01-01', ends: '2027-04-01' } })).status, 400, 'choice must be one of the options');
  const sub = ok(await p('/api/ws/made/r', { app: 'subscriptions', entity: 'subscription', values: { client: acme.id, plan: 'Starter', starts: '2027-01-01', ends: '2027-04-01' } })).record;
  assert.equal(sub.values.client, acme.id);

  const moved = ok(await p(`/api/ws/made/r/${sub.id}`, { values: { ends: '2027-05-01' }, revision: sub.revision })).record;
  assert.equal(moved.values.ends, '2027-05-01');
  assert.equal(moved.values.plan, 'Starter', 'other values stay');
  assert.equal((await p(`/api/ws/made/r/${sub.id}`, { values: { ends: '2027-06-01' }, revision: sub.revision })).status, 409, 'stale revision');

  assert.equal((await p(`/api/ws/made/r/${acme.id}/delete`, { revision: acme.revision })).status, 409, 'a client with a subscription cannot go');
  ok(await p(`/api/ws/made/r/${sub.id}/delete`, { revision: moved.revision }));
  ok(await p(`/api/ws/made/r/${acme.id}/delete`, { revision: acme.revision }));

  const ws = ok(await p('/api/ws'));
  assert.ok(!ws.records.some(r => r.type === 'made'), 'records live with the workspace records');
});
