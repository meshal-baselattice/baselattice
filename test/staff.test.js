/* Staff logins with roles: invite with a role, join once with the code, then email and password.
   Every request is checked against the role. Mock AI, in-memory store. */
import { test } from 'node:test';
import assert from 'node:assert/strict';

Object.assign(process.env, {
  AWS_LAMBDA_FUNCTION_NAME: 'baselattice-staff-test', AI_MODE: 'mock', TABLE_NAME: '', WORKER_FUNCTION: '', MAIL_FROM: '',
  ADMIN_PASSWORD: 'assistant-test-admin-password', SESSION_SECRET: 'a'.repeat(40), PUBLIC_URL: 'http://localhost', GTM_ID: '', META_PIXEL_ID: '',
  ASSISTANT_CREDITS: '3',
});
const { app } = await import('../server/app.js');
const store = await import('../server/store.js');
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



async function business() {
  const { p, id } = await pilotClient();
  assert.equal((await p('/api/ws/setup', { companyName: 'Assist Co', teamSize: '2-5', currency: 'QAR', theme: 'dark', accent: 'green', modules: ['wholesale'] })).status, 200);
  const H = {};
  const add = async (type, data) => { const r = await p(`/api/ws/r/${type}`, data); assert.equal(r.status, 200, `${type}: ${JSON.stringify(r.body)}`); return r.body.record; };
  const ali = await add('member', { name: 'Ali Hassan', role: 'Sales' });
  const sam = await add('member', { name: 'Sam Store', role: 'Store' });
  const product = await add('product', { name: 'Toy car', sku: 'TC1', price: 20, cost: 12, stock: 50 });
  const customer = await add('customer', { name: 'Toy Town' });
  const bill = await add('bill', { supplier: 'Dubai Toys', amount: 500 });
  const mine = await add('task', { title: 'Visit Toy Town', assigneeId: ali.id });
  const other = await add('task', { title: 'Count stock', assigneeId: sam.id });
  return { p, id, ali, sam, product, customer, bill, mine, other };
}
async function joinAs(p, member, role, email) {
  const inv = await p('/api/pilot/team/invites', { memberId: member.id, role });
  assert.equal(inv.status, 200);
  assert.match(inv.body.url, /\/pilot\/[a-z0-9-]+\?join=/);
  const s = client();
  const check = (await s(`/api/pilot/staff/join/check?code=${inv.body.code}`)).body;
  assert.equal(check.state, 'ok');
  assert.equal(check.role, role);
  assert.equal((await s('/api/pilot/staff/join', { code: inv.body.code, email, password: 'short', agree: true })).status, 400);
  const joined = await s('/api/pilot/staff/join', { code: inv.body.code, email, password: 'a long staff phrase', agree: true });
  assert.equal(joined.status, 200, JSON.stringify(joined.body));
  return { s, code: inv.body.code };
}

test('sales staff see only sales records, never cost, and cannot reach owner pages', async () => {
  const b = await business();
  const { s, code } = await joinAs(b.p, b.ali, 'sales', 'ali@example.com');
  assert.equal((await client()('/api/pilot/staff/join', { code, email: 'x@example.com', password: 'a long staff phrase', agree: true })).status, 400, 'code works once');
  const ws = (await s('/api/ws')).body;
  assert.deepEqual(ws.staff, { name: 'Ali Hassan', role: 'sales', edit: ['customer', 'sales_order', 'reminder'] });
  const types = new Set(ws.records.map(r => r.type));
  assert.ok(!types.has('bill') && !types.has('risk') && !types.has('project'), [...types].join());
  assert.equal(ws.records.find(r => r.id === b.product.id).cost, undefined, 'no cost price for sales');
  assert.equal(ws.records.find(r => r.id === b.product.id).price, 20);
  assert.deepEqual(ws.records.filter(r => r.type === 'task').map(r => r.title), ['Visit Toy Town'], 'only their own tasks');
  assert.equal(ws.plan.businessName !== undefined, true);
  assert.equal(JSON.stringify(ws).includes('Extras approved first'), false, 'the plan does not reach staff');
  for (const path of ['/api/ws/export', '/api/assistant', '/api/ws/journey', '/api/pilot/team', '/api/ws/memory', '/api/pilot/login-details']) assert.equal((await s(path)).status, 403, path);
  assert.equal((await s('/api/ws/r/bill', { supplier: 'X', amount: 1 })).status, 403);
  assert.equal((await s('/api/ws/profile', { companyName: 'Hacked' })).status, 403);
  assert.equal((await s(`/api/ws/r/bill/${b.bill.id}`, { amount: 1 })).status, 403);
  assert.equal((await s(`/api/ws/r/product/${b.product.id}`, { price: 1 })).status, 403, 'sales cannot change prices');
  assert.equal((await s('/api/ws/r/customer', { name: 'Kids Corner' })).status, 200);
  { const r = await s(`/api/ws/r/task/${b.mine.id}`, { status: 'done', revision: b.mine.revision }); assert.equal(r.status, 200, JSON.stringify(r.body)); }
  assert.equal((await s(`/api/ws/r/task/${b.mine.id}`, { title: 'Renamed' })).status, 403, 'only the status');
  assert.equal((await s(`/api/ws/r/task/${b.other.id}`, { status: 'done' })).status, 403, 'not someone else’s task');
  // A wholesale invoice by sales: the reply carries records, filtered for the role.
  const inv = await s('/api/ws/wholesale/invoices', { customer_id: b.customer.id, lines: [{ product_id: b.product.id, qty: 2, price: 20 }] });
  assert.equal(inv.status, 200, JSON.stringify(inv.body));
  assert.ok(!inv.body.records.some(r => r.type === 'bill'));
  const saved = inv.body.records.find(r => r.type === 'invoice' && r.lines);
  assert.ok(saved && saved.lines.length && saved.lines.every(l => !('cost' in l)), 'no line cost for sales');
  const stored = (await store.wsList(b.id)).find(r => r.id === saved.id);
  assert.equal(stored.lines[0].cost, 12, 'cost is still saved for the owner’s profit figures');
  assert.equal((await s('/api/ws/wholesale/stock', { product_id: b.product.id, qty: 5, mode: 'add' })).status, 403);
});

test('staff sign in with their password; the owner changes the role or removes them', async () => {
  const b = await business();
  await joinAs(b.p, b.sam, 'store', 'sam@example.com');
  const slug = (await b.p('/api/pilot/login-details')).body.login.slug;
  const s = client();
  assert.equal((await s('/api/pilot/login', { email: 'sam@example.com', password: 'wrong password!!', slug })).status, 401);
  const ok = await s('/api/pilot/login', { email: 'sam@example.com', password: 'a long staff phrase', slug });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.staff, true);
  let ws = (await s('/api/ws')).body;
  const prod = ws.records.find(r => r.id === b.product.id);
  assert.equal(prod.price, undefined, 'store sees no prices');
  assert.equal(prod.stock, 50);
  assert.ok(!ws.records.some(r => r.type === 'invoice' || r.type === 'customer'));
  assert.equal((await s('/api/ws/wholesale/stock', { product_id: b.product.id, qty: 5, mode: 'add', reason: 'Stock count' })).status, 200);
  assert.equal((await s('/api/pilot/staff/me')).body.staff.roleLabel, 'Store');
  // Owner sees the role and email; changes the role.
  const team = (await b.p('/api/pilot/team')).body.members.find(m => m.id === b.sam.id);
  assert.deepEqual([team.access, team.staffRole, team.staffEmail], ['joined', 'store', 'sam@example.com']);
  assert.equal((await b.p(`/api/pilot/team/members/${b.sam.id}/role`, { role: 'accounts' })).status, 200);
  ws = (await s('/api/ws')).body;
  assert.ok(ws.records.some(r => r.type === 'bill'), 'accounts now sees bills');
  // The owner email can't be reused, and removing access ends the session at once.
  const again = await b.p('/api/pilot/team/invites', { memberId: b.ali.id, role: 'sales' });
  assert.equal((await client()('/api/pilot/staff/join', { code: again.body.code, email: 'sam@example.com', password: 'another long phrase', agree: true })).status, 409);
  assert.equal((await b.p(`/api/pilot/team/members/${b.sam.id}/revoke`, {})).status, 200);
  assert.equal((await s('/api/ws')).status, 401);
  assert.equal((await client()('/api/pilot/login', { email: 'sam@example.com', password: 'a long staff phrase', slug })).status, 401);
});

test('every role adds and changes records in Rodo’s modules; the modules themselves stay with the owner', async () => {
  const { p, id, ali, sam } = await business();
  const ok = r => { assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body; };
  await store.wsCreate(id, { type: 'requirement', kind: 'module', title: 'Clients and subscriptions', details: 'x', module: '', status: 'agreed', source: 'interview' });
  ok(await p('/api/ws/made/design', {}));
  ok(await p('/api/ws/data/setup/subscriptions', { mode: 'fresh' }));
  await store.addAssistantMessage(id, { role: 'user', content: 'Toy Town pays late again' });
  const { s } = await joinAs(p, ali, 'sales', 'ali@example.com');
  const { s: st } = await joinAs(p, sam, 'store', 'sam@example.com');

  // The teammate's view: the modules in use (or new and empty), without Rodo's designs, decisions or runs.
  const view = ok(await s('/api/ws/made'));
  const clients = view.modules.find(m => m.key === 'clients');
  assert.ok(clients, 'a new module waiting for its first record is shown');
  assert.equal(clients.decision, null);
  assert.equal(clients.run, null);
  assert.deepEqual(view.agreed, []);

  // Its first record starts it fresh, as the owner's Add does; nothing else about its data.
  assert.equal((await s('/api/ws/made/r', { app: 'clients', entity: 'client', values: { name: 'Faisal' } })).status, 404);
  assert.equal((await s('/api/ws/data/setup/clients', { mode: 'import' })).status, 403);
  ok(await s('/api/ws/data/setup/clients', { mode: 'fresh' }));
  assert.equal((await s('/api/ws/data/setup/clients', { mode: 'fresh' })).status, 403, 'only a module still waiting');

  const rec = ok(await s('/api/ws/made/r', { app: 'clients', entity: 'client', values: { name: 'Faisal' } })).record;
  assert.equal(rec.added_by.name, 'Ali Hassan');
  const changed = ok(await st(`/api/ws/made/r/${rec.id}`, { values: { name: 'Faisal Al Kindi' }, revision: rec.revision })).record;
  assert.equal(changed.values.name, 'Faisal Al Kindi', 'any role may change them');
  assert.equal(changed.changed_by.name, 'Sam Store');
  assert.ok((ok(await s('/api/ws')).records || []).some(r => r.type === 'made' && r.id === rec.id), 'the workspace sends them to staff');

  // Notes: a teammate removes only their own; the story leaves out the owner's Rodo chats.
  const mine = ok(await s(`/api/ws/made/r/${rec.id}/note`, { text: 'Prefers WhatsApp' })).record.story_notes.at(-1);
  const theirs = ok(await p(`/api/ws/made/r/${rec.id}/note`, { text: 'Owner note' })).record.story_notes.at(-1);
  const story = ok(await s(`/api/ws/made/r/${rec.id}/story`)).story;
  assert.ok(!story.items.some(i => i.kind === 'chat'));
  assert.deepEqual(story.items.filter(i => i.kind === 'note').map(i => [i.text, i.who, i.mine]).sort(), [['Owner note', undefined, false], ['Prefers WhatsApp', 'Ali Hassan', true]]);
  assert.ok(story.items.some(i => i.text === 'Added by Ali Hassan') && story.items.some(i => i.text === 'Changed by Sam Store'));
  assert.equal((await s(`/api/ws/made/r/${rec.id}/note/${theirs.id}/delete`, {})).status, 403);
  ok(await s(`/api/ws/made/r/${rec.id}/note/${mine.id}/delete`, {}));
  assert.equal(ok(await p(`/api/ws/made/r/${rec.id}/story`)).story.items.find(i => i.kind === 'note').text, 'Owner note');

  // Still the owner's: deleting records, changing modules, Rodo's fill.
  assert.equal((await s(`/api/ws/made/r/${rec.id}/delete`, { revision: changed.revision })).status, 403);
  assert.equal((await s('/api/ws/made/design', {})).status, 403);
  assert.equal((await s('/api/ws/made/m/clients/retire', {})).status, 403);
  assert.equal((await s('/api/ws/made/fill', { app: 'clients', entity: 'client', text: 'Mona' })).status, 403);
});

test('a refusal leaves the live API as 422, so the front door does not swap it for its 404 page', async () => {
  const { frontDoorStatus } = await import('../server/lambda.js');
  assert.equal(frontDoorStatus(403), 422);
  for (const s of [200, 400, 401, 404, 409, 429, 500]) assert.equal(frontDoorStatus(s), s);
});

test('a teammate in the iPhone app (bl_m) adds and changes module records, and reaches nothing else', async () => {
  const { p, id, ali } = await business();
  const ok = r => { assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body; };
  await store.wsCreate(id, { type: 'requirement', kind: 'module', title: 'Clients and subscriptions', details: 'x', module: '', status: 'agreed', source: 'interview' });
  ok(await p('/api/ws/made/design', {}));
  const invite = ok(await p('/api/pilot/team/invites', { memberId: ali.id }));
  const m = client();
  ok(await m('/api/pilot/team/join', { code: invite.code, agree: true }));

  assert.ok(ok(await m('/api/ws/made')).modules.some(x => x.key === 'clients'));
  ok(await m('/api/ws/data/setup/clients', { mode: 'fresh' }));
  const rec = ok(await m('/api/ws/made/r', { app: 'clients', entity: 'client', values: { name: 'Faisal' } })).record;
  assert.equal(rec.added_by.name, 'Ali Hassan');
  ok(await m(`/api/ws/made/r/${rec.id}`, { values: { name: 'Faisal K' }, revision: rec.revision }));
  ok(await m(`/api/ws/made/r/${rec.id}/note`, { text: 'Called today' }));
  assert.ok(!ok(await m(`/api/ws/made/r/${rec.id}/story`)).story.items.some(i => i.kind === 'chat'));

  // Only the modules: not the workspace, its money or its records, and not the owner's module tools.
  for (const path of ['/api/ws', '/api/ws/r/customer']) assert.equal((await m(path, path === '/api/ws' ? undefined : { name: 'X' })).status, 403, path);
  assert.equal((await m(`/api/ws/made/r/${rec.id}/delete`, {})).status, 403);
  assert.equal((await m('/api/ws/made/design', {})).status, 403);
  ok(await m('/api/pilot/member'));
});

test('case 02 (SPEC 5, 5f): totals of linked records, owner-only figures, the owner’s approval over a limit, and alerts', async () => {
  const { p, id, ali } = await business();
  const ok = r => { assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body; };
  const { designSpec } = await import('../server/made.js');
  const F = (key, label, type, extra = {}) => ({ key, label, type, required: false, list: true, options: [], ref: '', help: '', number_format: '', number_reset: 'period', fill_from: '', formula: '', columns: [], rows_from: '', book: '', rollup: null, owner_only: false, ...extra });
  const E = (key, name, fields, extra = {}) => ({ key, base: 'other', role: 'other', name, plural: `${name}s`, intro: '', empty: '', add: `Add ${name}`, title: 'name', fields: JSON.stringify(fields),
    period: { on: false }, due: { on: false }, document: { on: false }, tiles: [], contact: '[]', copy_to: '', open: 'sheet', steps: '', alerts: '[]', owner_only: false, ...extra });
  const design = designSpec({ intro: '', modules: [
    { key: 'projects', name: 'Projects', purpose: '', icon: 'box', why: '', level_hint: 1, needs: [], books: '[]', rules: '[]', entities: [E('project', 'Project', [
      F('name', 'Project name', 'text', { required: true }),
      F('contract', 'Contract value AED', 'money', { owner_only: true }),
      F('budget', 'Budget AED', 'money'),
      F('spent', 'Spent on purchases AED', 'money', { rollup: { from: 'purchases.purchase', via: 'project', op: 'sum', field: 'total', where: { field: 'status', op: 'is_not', value: 'Rejected' } } }),
      F('left', 'Budget left AED', 'money', { formula: 'budget - spent' }),
      F('profit', 'Profit so far AED', 'money', { formula: 'contract - spent' }),
    ], { alerts: JSON.stringify([{ title: 'Over budget', level: 'bad', when: [{ field: 'left', op: '<', value: 0 }] }]) })] },
    { key: 'purchases', name: 'Purchases', purpose: '', icon: 'box', why: '', level_hint: 1, needs: [], books: '[]', rules: '[]', entities: [E('purchase', 'Purchase', [
      F('name', 'What', 'text', { required: true }),
      F('project', 'Project', 'ref', { ref: 'projects.project' }),
      F('total', 'Total AED', 'money'),
      F('status', 'Status', 'select', { options: ['Waiting approval', 'Approved', 'Rejected'] }),
    ], { steps: JSON.stringify({ field: 'status', owner_only: ['Approved', 'Rejected'], start: 'Waiting approval', when: { field: 'total', op: '>', value: 2000 } }),
      alerts: JSON.stringify([{ title: 'Waiting for your OK', level: 'warn', when: [{ field: 'status', op: 'is', value: 'Waiting approval' }] }]) })] },
  ], cannot: [] });
  const spent = design.modules[0].entities[0].fields.find(f => f.key === 'spent');
  assert.equal(spent.rollup?.from, 'purchases.purchase', 'the rollup is kept');
  assert.ok(design.modules[1].entities[0].steps, 'the steps are kept');
  for (const m of design.modules) await store.wsCreate(id, { type: 'made_module', key: m.key, version: 1, status: 'ACTIVE', spec: m, data: { mode: 'fresh', status: 'fresh' }, history: [] });

  const project = ok(await p('/api/ws/made/r', { app: 'projects', entity: 'project', values: { name: 'Dubai Hills', contract: 85000, budget: 5000, spent: 999999 } })).record;
  assert.equal(project.values.spent ?? null, null, 'a rollup sent in is never stored');
  const { s } = await joinAs(p, ali, 'sales', 'ali.case02@example.com');

  // A teammate: a small purchase may be approved; one over the limit starts waiting and cannot be approved by them.
  const small = ok(await s('/api/ws/made/r', { app: 'purchases', entity: 'purchase', values: { name: 'Hoses', project: project.id, total: 500, status: 'Approved' } })).record;
  assert.equal(small.values.status, 'Approved');
  const refused = await s('/api/ws/made/r', { app: 'purchases', entity: 'purchase', values: { name: 'Palms', project: project.id, total: 3500, status: 'Approved' } });
  assert.notEqual(refused.status, 200);
  assert.match(refused.body.error, /Only the owner can set Status to Approved/);
  const big = ok(await s('/api/ws/made/r', { app: 'purchases', entity: 'purchase', values: { name: 'Palms', project: project.id, total: 3500 } })).record;
  assert.equal(big.values.status, 'Waiting approval', 'it starts waiting');
  assert.notEqual((await s(`/api/ws/made/r/${big.id}`, { values: { status: 'Approved' }, revision: big.revision })).status, 200, 'and the teammate cannot approve it');
  const raised = await s(`/api/ws/made/r/${small.id}`, { values: { total: 4000 }, revision: small.revision });
  assert.notEqual(raised.status, 200, 'raising an approved small purchase over the limit is refused too');
  const approved = ok(await p(`/api/ws/made/r/${big.id}`, { values: { status: 'Approved' }, revision: big.revision })).record;
  assert.equal(approved.values.status, 'Approved', 'the owner approves');
  assert.ok(ok(await p(`/api/ws/made/r/${big.id}/story`)).story.items.some(i => i.text === 'Approved · set by Owner'), 'the story keeps the step');

  // The owner sees the purchases added up into the project, and its formulas worked out with them.
  const mine = ok(await p('/api/ws/made')).records.find(r => r.id === project.id);
  assert.equal(mine.values.spent, 4000);
  assert.equal(mine.values.left, 1000);
  assert.equal(mine.values.profit, 81000);
  ok(await p('/api/ws/made/r', { app: 'purchases', entity: 'purchase', values: { name: 'Soil', project: project.id, total: 1500, status: 'Approved' } }));
  assert.equal(ok(await p('/api/ws/made')).records.find(r => r.id === project.id).values.left, -500);

  // The teammate never gets the contract value or what is worked out from it, and their save keeps it.
  const theirs = ok(await s('/api/ws/made'));
  const pspec = theirs.modules.find(m => m.key === 'projects').spec.entities[0];
  assert.ok(!pspec.fields.some(f => ['contract', 'profit'].includes(f.key)), 'not in their spec');
  const prow = theirs.records.find(r => r.id === project.id);
  assert.ok(!('contract' in prow.values) && !('profit' in prow.values), 'not in their records');
  assert.equal(prow.values.spent, 5500, 'the totals they may see are there');
  ok(await s(`/api/ws/made/r/${project.id}`, { values: { name: 'Dubai Hills Villa', contract: 1 }, revision: project.revision }));
  assert.equal((await store.wsGet(id, 'made', project.id)).values.contract, 85000, 'a teammate’s save never changes it');

  // The owner's Messages lead with the alerts on their lists.
  const { loadRodoContext } = await import('../server/rodo-agent.js');
  const { buildAttention } = await import('../server/rodo-watch.js');
  const data = await loadRodoContext(await store.getPilot(id));
  const titles = buildAttention({ ...data, now: data.localTime, includeAll: true, limit: 200 }).alerts.map(a => a.title);
  assert.ok(titles.includes('Over budget: Dubai Hills Villa'), titles.join(' | '));
});

test('case 02 rows 2, 96: initials are not a first name, and a teammate is called by their own role', async () => {
  const { firstNameOf } = await import('../server/prompts.js');
  const { roleLabelOf } = await import('../server/staff.js');
  assert.equal(firstNameOf('AV'), '');
  assert.equal(firstNameOf('TB Group'), '');
  assert.equal(firstNameOf('Ahmed Saleh'), 'Ahmed');
  assert.equal(firstNameOf('Al'), 'Al');
  assert.equal(firstNameOf(''), '');
  assert.equal(roleLabelOf('team', { role: 'Site engineer' }), 'Site engineer');
  assert.equal(roleLabelOf('team', { role: 'Gardener × 3' }), 'Gardener');
  assert.equal(roleLabelOf('team', {}), 'Teammate');
  assert.equal(roleLabelOf('store', { role: 'Site engineer' }), 'Store', 'older roles keep their access name');
});
