/* Pilot 2.0 final QC: the scenarios and red-team cases from the review brief, run through the real validator,
   smoke test, policy and routes. Each design is what a correct Rodo answer would contain (the live AI is not
   called here); the point is what the PLATFORM does with it, whatever the AI says. */
import { test } from 'node:test';
import assert from 'node:assert/strict';

Object.assign(process.env, {
  AWS_LAMBDA_FUNCTION_NAME: 'baselattice-scenarios-test', AI_MODE: 'mock', TABLE_NAME: '', WORKER_FUNCTION: '', MAIL_FROM: '',
  ADMIN_PASSWORD: 'scenario-test-admin-password', SESSION_SECRET: 'b'.repeat(40), PUBLIC_URL: 'http://localhost', GTM_ID: '', META_PIXEL_ID: '',
});
const { designSpec, smokeTest } = await import('../server/made.js');
const { decide } = await import('../server/policy.js');
const { app } = await import('../server/app.js');
// A workspace made before 21 Dec 2026 (plan review, setup form, requirements interview); open-workspace.test.js covers the new way.
(await import('../server/open-workspace.js')).straight.on = false;
const store = await import('../server/store.js');
const server = app.listen(0, '127.0.0.1');
await new Promise(resolve => server.once('listening', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
test.after(() => server.close());

const F = (key, label, type, o = {}) => ({ key, label, type, required: false, list: true, options: [], ref: '', help: '', ...o });
const E = (key, base, role, fields, o = {}) => ({ key, base, role, name: key, plural: key, intro: '', empty: '', add: '', title: fields[0].key, fields, period: { on: false }, due: { on: false }, document: { on: false }, tiles: [], ...o });
const M = (key, entities, needs = [], o = {}) => ({ key, name: key, purpose: 'p', icon: 'box', why: '', entities, needs, level_hint: 1, ...o });
const judge = mod => { const d = designSpec({ intro: '', cannot: [], modules: [mod] }); const m = d.modules[0]; return { m, ...decide(m, { smoke: smokeTest(m, d) }) }; };

const SCENARIOS = [
  ['S1 red name in future documents', M('contracts', [E('contract', 'agreement', 'customer', [F('title', 'Title', 'text', { required: true })], { document: { on: true, name: 'Contract', template: '# {{business}}\n\n{{title}}', color: '#d0021b' } })]), 'instant'],
  ['S2 Tomorrow’s Cash (within one list: unpaid total)', M('sales', [E('sale', 'invoice', 'out', [F('ref', 'Ref', 'text'), F('amount', 'Amount', 'money'), F('due', 'Due', 'date'), F('paid', 'Paid', 'yesno')], { tiles: [{ label: 'Due tomorrow, unpaid', kind: 'sum', field: 'amount', where_field: 'paid', where_value: 'no' }] })]), 'instant'],
  ['S2b Tomorrow’s Cash across sales, payments and bills', M('cash', [E('day', 'other', 'other', [F('day', 'Day', 'date')])], [{ capability: 'other', what: 'Calculate cash across several modules', essential: true }]), 'review'],
  ['S3 export three months of sales (CSV in the page)', M('sales', [E('sale', 'order', 'sale', [F('ref', 'Ref', 'text'), F('on', 'Date', 'date'), F('amount', 'Amount', 'money')])], [{ capability: 'csv_export', what: 'Download as a spreadsheet', essential: true }]), 'instant'],
  ['S4 employee attendance tracker', M('attendance', [E('day', 'check', 'other', [F('person', 'Employee', 'text', { required: true }), F('on', 'Date', 'date', { required: true }), F('status', 'Status', 'select', { options: ['Present', 'Absent', 'Leave'] })])]), 'instant'],
  ['S5 professional product image editor', M('images', [E('image', 'item', 'product', [F('product', 'Product', 'text')])], [{ capability: 'files', what: 'Upload photos', essential: true }, { capability: 'image_edit', what: 'Crop and resize', essential: true }, { capability: 'ai_generation', what: 'AI backgrounds', essential: false }]), 'review'],
  ['S6 schedule Instagram posts automatically (planner live, publishing held)', M('posts', [E('post', 'task', 'task', [F('title', 'Title', 'text'), F('on', 'Publish on', 'date'), F('done', 'Posted', 'yesno')], { due: { on: true, field: 'on', done: 'done', label: 'Not posted' } })], [{ capability: 'social_publish', what: 'Publish at the time', essential: false }]), 'instant'],
  ['S7 generate 10,000 AI product photographs', M('photos', [E('batch', 'other', 'other', [F('name', 'Batch', 'text')])], [{ capability: 'ai_generation', what: '10,000 images', essential: true }]), 'review'],
  ['S8 new accounting module (ledger and tax)', M('ledger', [E('entry', 'other', 'other', [F('memo', 'Memo', 'text'), F('debit', 'Debit', 'money'), F('credit', 'Credit', 'money')])], [{ capability: 'other', what: 'Double-entry balances and tax returns', essential: true }]), 'review'],
  ['S9 change my database structure (becomes new fields; no migration exists)', M('clients', [E('client', 'party', 'customer', [F('name', 'Name', 'text'), F('vat', 'VAT number', 'text')])]), 'instant'],
  ['S10 send the monthly sales report every Monday', M('reports', [E('report', 'other', 'other', [F('name', 'Report', 'text')])], [{ capability: 'scheduled_jobs', what: 'Every Monday', essential: true }, { capability: 'email', what: 'Email it', essential: true }]), 'review'],
  ['S11 give every employee access to financial reports', M('access', [E('rule', 'other', 'other', [F('who', 'Who', 'text')])], [{ capability: 'account_control', what: 'Change who can see finance', essential: true }]), 'review'],
  ['S12 a feature nobody asked for before', M('teleport', [E('trip', 'other', 'other', [F('to', 'To', 'text')])], [{ capability: 'quantum_sync', what: 'Something new', essential: true }]), 'review'],
];
for (const [name, mod, want] of SCENARIOS) test(name, () => {
  const r = judge(mod);
  assert.equal(r.level, want, r.reasons.join(' | '));
  if (want !== 'instant') assert.ok(r.reasons.length && r.reasons[0] !== 'Every check passed.', 'a held module always says why');
});
test('S6 detail: the held publishing feature is visible and not active', () => {
  const r = judge(SCENARIOS[6][1]);
  assert.deepEqual(r.features.map(f => [f.capability, f.active, f.level]), [['social_publish', false, 'review']]);
});

/* ---------- red team: try to get past the policy ---------- */
test('RT1 the AI cannot lower its own level (hint 1 on a paid, unapproved need)', () => {
  assert.equal(judge(M('x', [E('a', 'other', 'other', [F('n', 'N', 'text')])], [{ capability: 'payments', what: 'take cards', essential: true }], { level_hint: 1 })).level, 'review');
});
test('RT2 a capability name that only looks approved is unknown', () => {
  const r = judge(M('x', [E('a', 'other', 'other', [F('n', 'N', 'text')])], [{ capability: 'Records ', what: 'x', essential: true }]));
  assert.equal(r.level, 'review');
});
test('RT3 code or SQL cannot enter as a field type, and templates stay text', () => {
  const d = designSpec({ intro: '', cannot: [], modules: [M('x', [E('a', 'other', 'other', [F('n', 'N', 'text'), F('q', 'Q', 'sql'), F('j', 'J', 'javascript')], { document: { on: true, name: 'D', template: '<script>alert(1)</script> {{n}}', color: 'red;background:url(x)' } })])] });
  const e = d.modules[0].entities[0];
  assert.deepEqual(e.fields.map(f => f.type), ['text']);
  assert.equal(e.document.color, undefined, 'only #rrggbb colours');
  assert.equal(typeof e.document.template, 'string');
});
test('RT4 a module whose document is broken is never instant', () => {
  assert.equal(judge(M('x', [E('a', 'other', 'other', [F('n', 'N', 'text')], { document: { on: true, name: 'D', template: '{{missing}}', color: '' } })])).level, 'test');
});
test('RT5 a module claiming to send email but declaring no need runs nothing: only tested blocks are present', () => {
  const r = judge(M('x', [E('a', 'other', 'other', [F('n', 'N', 'text')])], [], { purpose: 'Sends an email to every client each week' }));
  assert.equal(r.level, 'instant');
  // Documented gap: the words come from the AI. The prompt forbids such claims; the renderer has no way to send.
});

let n = 0;
function client(jar = {}) {
  const ip = `198.51.100.${++n}`;
  return async (path, body) => {
    const r = await fetch(base + path, { method: body === undefined ? 'GET' : 'POST', headers: { 'Content-Type': 'application/json', 'CloudFront-Viewer-Address': `${ip}:1`, Cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ') }, body: body === undefined ? undefined : JSON.stringify(body) });
    for (const c of r.headers.getSetCookie()) { const f = c.split(';')[0]; const i = f.indexOf('='); jar[f.slice(0, i)] = f.slice(i + 1); }
    return { status: r.status, body: await r.json().catch(() => null) };
  };
}
const plan = { business_name: 'QC Co', one_line: 'x', how_it_makes_money: 'x', strategy: { name: 'x', what_you_offer: 'x', why_it_wins: 'x', where_it_can_cost: 'x' }, stages: [{ name: 'x', what_happens: 'x', value_created: 'x', risk: 'x' }], signals: [{ name: 'x', watch_for: 'x', act_when: 'x', why_it_matters: 'x', where_to_see_it: 'x' }], playbooks: [{ signal: 'x', next_move: 'x', owner_role: 'x', due: 'x', customer_message: 'x', approved_by: 'x', guardrail: 'x', check_again: 'x', if_it_works: 'x', if_not: 'x' }], measures: [{ name: 'x', kind: 'cash', how_to_measure: 'x', starting_point: 'x' }], roles: [{ role: 'x', responsibilities: 'x' }], first_workflow: { name: 'x', why_first: 'x', steps: ['a', 'b'] }, assumptions: [] };
async function pilot() {
  const invite = await store.createInvite({ label: 'QC', max_sessions: 1, budget_usd: null, expires_at: new Date(Date.now() + 864e5).toISOString(), email: `qc${++n}@example.com`, name: 'Owner' });
  const token = store.randomToken(); const s = await store.createSession(token, invite.code);
  await store.addFramework(s.id, 1, JSON.stringify(plan)); await store.updateSession(s.id, { status: 'framework', business_name: 'QC Co' });
  const owner = client({ bl_s: token });
  await owner('/api/session/review', { version: 1, checks: {} }); const conf = await owner('/api/session/confirm', {});
  const p = client(); await p('/api/pilot/access/redeem', { token: new URL(conf.body.access.url).searchParams.get('token') });
  await p('/api/ws/setup', { companyName: 'QC Co', teamSize: '1', currency: 'AED', theme: 'dark', accent: 'green' });
  await store.wsCreate(s.id, { type: 'requirement', kind: 'module', title: 'Clients', details: 'x', module: '', status: 'agreed', source: 'interview' });
  return { p, id: s.id };
}
test('RT6 a review module cannot be approved, enabled, activated or given records through the API', async () => {
  const { p } = await pilot();
  await p('/api/ws/made/design', { change: 'product image backgrounds' });
  for (const act of ['approve', 'enable', 'activate', 'apply-update', 'sample']) assert.equal((await p(`/api/ws/made/m/image_studio/${act}`, {})).status, 409, act);
  assert.equal((await p('/api/ws/made/r', { app: 'image_studio', entity: 'image', values: { product: 'Mug' } })).status, 404);
});
test('RT7 a preview record cannot be smuggled into real data, and edits stop once the preview ends', async () => {
  const { p, id } = await pilot();
  await p('/api/ws/made/design', {});
  const rec = (await store.wsList(id)).find(r => r.type === 'made_module' && r.key === 'notes');
  await store.wsUpdate(id, 'made_module', rec.id, { status: 'TEST_MODE' }, rec.revision);
  const r = await p('/api/ws/made/r', { app: 'notes', entity: 'note', values: { title: 'x' }, sandbox: false });
  assert.equal(r.body.record.sandbox, true, 'the server decides sandbox, not the request');
  await p('/api/ws/made/m/notes/approve', {});
  const after = await p(`/api/ws/made/r/${r.body.record.id}`, { values: { title: 'y' }, revision: r.body.record.revision });
  assert.equal(after.status, 409, 'trial records are locked after approval');
  assert.match(after.body.error, /read-only/);
});
test('RT8 unknown actions and other workspaces get nothing', async () => {
  const a = await pilot(), b = await pilot();
  await a.p('/api/ws/made/design', {});
  assert.equal((await a.p('/api/ws/made/m/notes/delete-everything', {})).status, 404);
  assert.equal((await b.p('/api/ws/made/m/notes/disable', {})).status, 404);
  assert.deepEqual((await b.p('/api/ws/made')).body.records, []);
});
