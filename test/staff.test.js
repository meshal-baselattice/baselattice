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
