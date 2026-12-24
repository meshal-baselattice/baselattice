/* GET /api/ws/manifest (SPEC 9): the ready-made lists described for a renderer (the iPhone app), in the web's
   words, with what is on and what can be switched on. Mock AI, in-memory store. */
import { test } from 'node:test';
import assert from 'node:assert/strict';

Object.assign(process.env, {
  AWS_LAMBDA_FUNCTION_NAME: 'baselattice-manifest-test', AI_MODE: 'mock', TABLE_NAME: '', WORKER_FUNCTION: '', MAIL_FROM: '',
  ADMIN_PASSWORD: 'assistant-test-admin-password', SESSION_SECRET: 'a'.repeat(40), PUBLIC_URL: 'http://localhost', GTM_ID: '', META_PIXEL_ID: '',
  ASSISTANT_CREDITS: '3',
});
const { app } = await import('../server/app.js');
// A workspace made before 21 Dec 2026 (plan review, setup form, requirements interview); open-workspace.test.js covers the new way.
(await import('../server/open-workspace.js')).straight.on = false;
const store = await import('../server/store.js');
const { TYPES, MODULES, MODULE_TYPES } = await import('../server/workspace.js');
const { buildManifest } = await import('../server/manifest.js');
const server = app.listen(0, '127.0.0.1');
await new Promise(resolve => server.once('listening', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
test.after(() => server.close());

const build = profile => buildManifest(profile, { TYPES, MODULES });

test('every optional module and its lists are described, in fields the server accepts', () => {
  const m = build({ modules: [], currency: 'AED' });
  assert.equal(m.manifestVersion, 1);
  assert.deepEqual(m.modules.map(x => x.id).sort(), Object.keys(MODULES).sort(), 'a new module in MODULES needs its words here');
  for (const t of Object.values(MODULE_TYPES).flat()) assert.ok(m.types[t], `${t} is listed`);
  assert.deepEqual(m.modules.filter(x => x.switch === 'on').map(x => x.id), ['catalog', 'sales', 'purchasing', 'contracts']);
  assert.equal(m.modules.find(x => x.id === 'wholesale').switch, 'request', 'wholesale is asked for, never one tap');
  for (const a of m.modules.flatMap(x => x.actions)) assert.ok(m.actions[a]?.label && m.actions[a]?.endpoint, `${a} has its words`);
  assert.ok(m.modules.every(x => x.on === false));
  for (const [type, t] of Object.entries(m.types)) {
    for (const f of t.fields) {
      assert.ok(Object.hasOwn(TYPES[type], f.key), `${type}.${f.key} is a field the server accepts`);
      assert.equal(f.required, Boolean(TYPES[type][f.key].req), `${type}.${f.key} required as on the server`);
      if (TYPES[type][f.key].k === 'enum') assert.deepEqual(f.values, TYPES[type][f.key].vals);
      if (f.kind === 'enum') for (const v of f.values) assert.ok(f.labels[v], `${type}.${f.key}: words for ${v}`);
    }
    for (const k of [t.view.title, ...(t.view.subtitle || []), t.view.value, t.view.badge, t.view.sort?.replace(/^-/, '')].filter(Boolean)) assert.ok(t.fields.some(f => f.key === k), `${type} view uses ${k}, a field it shows`);
  }
  const status = m.types.product.fields.find(f => f.key === 'status');
  assert.deepEqual(status, { key: 'status', label: 'Status', kind: 'enum', required: false, values: ['active', 'paused'], labels: { active: 'Selling', paused: 'Paused' }, default: 'active' });
  assert.deepEqual(m.types.sales_order.fields.find(f => f.key === 'customer'), { key: 'customer', label: 'Customer', kind: 'text', required: true, max: 160, suggest: ['customer'] });
  assert.deepEqual(m.types.sales_order.fields.find(f => f.key === 'project'), { key: 'project', label: 'Project', kind: 'ref', required: false, type: 'project' });
  assert.equal(m.types.customer.fields.find(f => f.key === 'notes').multiline, true);
  assert.equal(m.types.customer.fields.find(f => f.key === 'phone').kind, 'phone');
});

test('wholesale fields appear only when wholesale is on, where the web puts them', () => {
  const off = build({ modules: ['catalog', 'sales'] });
  assert.deepEqual(off.types.customer.fields.map(f => f.key), ['name', 'contact_role', 'email', 'phone', 'payment_terms', 'notes']);
  assert.equal(off.types.product.fields.find(f => f.key === 'price').label, 'Selling price');
  assert.ok(off.modules.find(x => x.id === 'catalog').on && !off.modules.find(x => x.id === 'contracts').on);
  const on = build({ modules: ['wholesale', 'sales', 'purchasing', 'catalog'] });
  assert.deepEqual(on.types.customer.fields.map(f => f.key), ['name', 'contact_role', 'email', 'phone', 'tax_id', 'address', 'payment_terms', 'credit_limit', 'price_list', 'terms_days', 'notes']);
  assert.deepEqual(on.types.customer.fields.find(f => f.key === 'price_list'), { key: 'price_list', label: 'Price tier', kind: 'ref', required: false, type: 'price_list' });
  assert.deepEqual(on.types.product.fields.slice(0, 4).map(f => f.key), ['name', 'category', 'brand', 'age_group']);
  assert.equal(on.types.product.fields.find(f => f.key === 'price').label, 'Trade price');
});

test('purchase orders are in the purchase currency, everything else in the workspace currency', () => {
  const m = build({ modules: [], currency: 'QAR', purchaseCurrency: 'USD' });
  assert.equal(m.types.purchase_order.currency, 'USD');
  assert.equal(m.types.sales_order.currency, 'QAR');
});

let n = 0;
function client(jar = {}) {
  const ip = `203.0.113.${++n}`;
  return async (path, body) => {
    const r = await fetch(base + path, { method: body === undefined ? 'GET' : 'POST', headers: { 'Content-Type': 'application/json', 'CloudFront-Viewer-Address': `${ip}:1`, Cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ') }, body: body === undefined ? undefined : JSON.stringify(body) });
    for (const c of r.headers.getSetCookie()) { const f = c.split(';')[0]; const i = f.indexOf('='); jar[f.slice(0, i)] = f.slice(i + 1); }
    return { status: r.status, body: await r.json().catch(() => null) };
  };
}
const plan = {
  business_name: 'Fold Co', one_line: 'x', how_it_makes_money: 'x',
  strategy: { name: 'x', what_you_offer: 'x', why_it_wins: 'x', where_it_can_cost: 'x' },
  stages: [{ name: 'x', what_happens: 'x', value_created: 'x', risk: 'x' }],
  signals: [{ name: 'Late payment', watch_for: 'x', act_when: 'x', why_it_matters: 'x', where_to_see_it: 'x' }],
  playbooks: [{ signal: 'Late payment', next_move: 'x', owner_role: 'Owner', due: 'x', customer_message: 'x', approved_by: 'Owner', guardrail: 'x', check_again: 'x', if_it_works: 'x', if_not: 'x' }],
  measures: [{ name: 'x', kind: 'cash', how_to_measure: 'x', starting_point: 'x' }],
  roles: [{ role: 'Owner', responsibilities: 'x' }],
  first_workflow: { name: 'x', why_first: 'x', steps: ['x'] },
  assumptions: [],
};
async function owner() {
  const invite = await store.createInvite({ label: 'Fold Co', max_sessions: 1, budget_usd: null, expires_at: new Date(Date.now() + 864e5).toISOString(), email: `m${++n}@example.com`, name: 'Owner' });
  const token = store.randomToken();
  const s = await store.createSession(token, invite.code);
  await store.addFramework(s.id, 1, JSON.stringify(plan));
  await store.updateSession(s.id, { status: 'framework', business_name: 'Fold Co' });
  const o = client({ bl_s: token });
  assert.equal((await o('/api/session/review', { version: 1, checks: {} })).status, 200);
  const conf = await o('/api/session/confirm', {});
  const p = client();
  assert.equal((await p('/api/pilot/access/redeem', { token: new URL(conf.body.access.url).searchParams.get('token') })).status, 200);
  return p;
}

test('the owner reads it; switching a list on shows in it; staff are refused', async () => {
  const p = await owner();
  assert.equal((await p('/api/ws/manifest')).status, 409, 'not before the workspace is set up');
  assert.equal((await p('/api/ws/setup', { companyName: 'Fold Co', teamSize: '1', currency: 'AED', theme: 'dark', accent: 'mono' })).status, 200);
  const first = await p('/api/ws/manifest');
  assert.equal(first.status, 200, JSON.stringify(first.body));
  assert.equal(first.body.stage, 'pilot');
  assert.ok(first.body.modules.every(x => !x.on), 'a new workspace starts with no lists on');
  assert.equal((await p('/api/ws/profile', { modules: ['sales'] })).status, 200);
  const after = (await p('/api/ws/manifest')).body;
  assert.deepEqual(after.modules.filter(x => x.on).map(x => x.id), ['sales']);
  // A record saved from the manifest's fields goes through the usual record route.
  const fields = Object.fromEntries(after.types.customer.fields.map(f => [f.key, null]));
  const saved = await p('/api/ws/r/customer', { ...fields, name: 'Clean Hotel', phone: '+971 50 000 0000' });
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  // Staff (Sales) are refused until roles come from the config.
  const ali = (await p('/api/ws/r/member', { name: 'Ali', role: 'Sales' })).body.record;
  const inv = await p('/api/pilot/team/invites', { memberId: ali.id, role: 'sales' });
  assert.equal(inv.status, 200, JSON.stringify(inv.body));
  const s = client();
  assert.equal((await s('/api/pilot/staff/join', { code: inv.body.code, email: 'ali@example.com', password: 'a long staff phrase', agree: true })).status, 200);
  assert.equal((await s('/api/ws')).status, 200);
  assert.equal((await s('/api/ws/manifest')).status, 403);
});
