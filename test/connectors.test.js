/* SPEC 5h (24 Dec 2026): connectors. WhatsApp and Instagram are linked to Rodo's modules, each module gets an
   automation flow from a closed list of steps, and the auto replies are off, a draft or sent by themselves.
   Connect records a request for the team, once. Owner only. Mock AI, in-memory store. */
import { test } from 'node:test';
import assert from 'node:assert/strict';

Object.assign(process.env, {
  AWS_LAMBDA_FUNCTION_NAME: 'baselattice-connectors-test', AI_MODE: 'mock', TABLE_NAME: '', WORKER_FUNCTION: '', MAIL_FROM: '',
  ADMIN_PASSWORD: 'connectors-test-admin-password', SESSION_SECRET: 'c'.repeat(40), PUBLIC_URL: 'http://localhost', GTM_ID: '', META_PIXEL_ID: '',
  ASSISTANT_CREDITS: '20',
});
const { app } = await import('../server/app.js');
(await import('../server/open-workspace.js')).straight.on = false;
const store = await import('../server/store.js');
const made = await import('../server/made.js');
const server = app.listen(0, '127.0.0.1');
await new Promise(resolve => server.once('listening', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
test.after(() => server.close());

let n = 0;
function client(jar = {}) {
  const ip = `203.0.113.${120 + ++n}`;
  return async (path, body) => {
    const r = await fetch(base + path, { method: body === undefined ? 'GET' : 'POST', headers: { 'Content-Type': 'application/json', 'CloudFront-Viewer-Address': `${ip}:1`, Cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ') }, body: body === undefined ? undefined : JSON.stringify(body) });
    for (const c of r.headers.getSetCookie()) { const f = c.split(';')[0]; const i = f.indexOf('='); jar[f.slice(0, i)] = f.slice(i + 1); }
    return { status: r.status, body: await r.json().catch(() => null) };
  };
}
const plan = {
  business_name: 'Kitchen Co', one_line: 'x', how_it_makes_money: 'x', strategy: { name: 'x', what_you_offer: 'x', why_it_wins: 'x', where_it_can_cost: 'x' },
  stages: [{ name: 'x', what_happens: 'x', value_created: 'x', risk: 'x' }], signals: [], playbooks: [], measures: [], roles: [],
  first_workflow: { name: 'x', why_first: 'x', steps: ['x'] }, assumptions: [],
};
const ok = r => { assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body; };
const F = (key, label, type, extra = {}) => ({ key, label, type, required: false, list: true, options: [], ref: '', help: '', number_format: '', number_reset: 'period', fill_from: '', fill_by: '', formula: '', columns: [], rows_from: '', book: '', rollup: '', private: '', ...extra });
const E = (key, name, plural, title, fields) => ({ key, base: 'other', role: 'other', name, plural, intro: '', empty: '', add: `Add ${name.toLowerCase()}`, title, contact: '[]', copy_to: '', open: 'page', lock: '', fields: JSON.stringify(fields),
  period: { on: false, start: '', end: '', soon_days: 14, active: '', soon: '', ended: '' }, due: { on: false, field: '', done: '', label: '' }, document: { on: false, name: '', template: '', color: '' }, tiles: [] });
const M = (key, name, entities) => ({ key, name, purpose: 'x', icon: 'box', why: 'x', level_hint: 1, needs: [], books: '[]', rules: '[]', moves: '[]', reports: '[]', roles: ['sales', 'store'], entities });

async function workspace() {
  const invite = await store.createInvite({ label: 'Kitchen Co', max_sessions: 1, budget_usd: null, expires_at: new Date(Date.now() + 864e5).toISOString(), email: `c${++n}@example.com`, name: 'Owner' });
  const token = store.randomToken();
  const s = await store.createSession(token, invite.code);
  await store.addFramework(s.id, 1, JSON.stringify(plan));
  await store.updateSession(s.id, { status: 'framework', business_name: 'Kitchen Co' });
  const owner = client({ bl_s: token });
  assert.equal((await owner('/api/session/review', { version: 1, checks: {} })).status, 200);
  const conf = await owner('/api/session/confirm', {});
  const p = client();
  assert.equal((await p('/api/pilot/access/redeem', { token: new URL(conf.body.access.url).searchParams.get('token') })).status, 200);
  ok(await p('/api/ws/setup', { companyName: 'Kitchen Co', teamSize: '2-5', currency: 'AED', theme: 'light', accent: 'green' }));
  const design = made.designSpec({ intro: '', cannot: [], modules: [
    M('kitchen', 'Kitchen orders', [E('order', 'Order', 'Orders', 'customer', [F('customer', 'Customer', 'text', { required: true }), F('status', 'Status', 'select', { options: ['New', 'Confirmed', 'Ready'] })])]),
    M('menu', 'Menu', [E('dish', 'Dish', 'Dishes', 'name', [F('name', 'Name', 'text', { required: true })])]),
  ] });
  for (const spec of design.modules) await store.wsCreate(s.id, { type: 'made_module', key: spec.key, version: 1, spec, decision: { level: 'instant', reasons: [] }, status: 'ACTIVE', data: { status: 'done' }, history: [] });
  return { p, id: s.id };
}

test('the owner links WhatsApp to modules, sets a flow and the auto replies, and asks the team to connect', async () => {
  const { p, id } = await workspace();
  let v = ok(await p('/api/ws/connectors'));
  assert.deepEqual(v.connectors.map(c => [c.kind, c.status, c.modules.length]), [['whatsapp', 'off', 0], ['instagram', 'off', 0]]);
  assert.deepEqual(v.modules.map(m => m.key), ['kitchen', 'menu']);
  assert.equal(v.connectors[0].replies.order.mode, 'draft', 'replies start as drafts for the owner');
  assert.equal(v.more.length, 4);

  assert.equal((await p('/api/ws/connectors/whatsapp', { modules: ['nope'] })).status, 400, 'only modules that are switched on');
  assert.equal((await p('/api/ws/connectors/whatsapp', { flow: { module: 'kitchen', steps: [] } })).status, 409, 'a flow needs the module linked first');
  v = ok(await p('/api/ws/connectors/whatsapp', { modules: ['kitchen'] }));
  const wa = v.connectors[0];
  assert.deepEqual(wa.modules, ['kitchen']);
  assert.deepEqual(wa.flows.kitchen.steps, [{ do: 'add', entity: 'order' }, { do: 'reply', reply: 'order' }], 'BaseLattice’s first flow: make an order and reply');

  const flow = { module: 'kitchen', on: true, check: 'Is it an order?', steps: [
    { do: 'add', entity: 'order' }, { do: 'reply', reply: 'order' },
    { do: 'notify', who: 'store', text: 'Cook {{items}}', when: { field: 'status', value: 'Confirmed' } },
  ] };
  v = ok(await p('/api/ws/connectors/whatsapp', { flow }));
  assert.deepEqual(v.connectors[0].flows.kitchen.steps[2], { do: 'notify', who: 'store', text: 'Cook {{items}}', when: { field: 'status', value: 'Confirmed' } });
  assert.equal(v.connectors[0].flows.kitchen.on, true);
  const bad = async steps => (await p('/api/ws/connectors/whatsapp', { flow: { module: 'kitchen', steps } })).status;
  assert.equal(await bad([{ do: 'notify', who: 'store', text: 'x', when: { field: 'status', value: 'Confirmed' } }]), 400, '“when” needs a record made earlier');
  assert.equal(await bad([{ do: 'add', entity: 'order' }, { do: 'notify', who: 'store', text: 'x', when: { field: 'status', value: 'Gone' } }]), 400, 'only a real choice');
  assert.equal(await bad([{ do: 'add', entity: 'dish' }]), 400, 'only lists of that module');
  assert.equal(await bad([{ do: 'notify', who: 'boss', text: 'x' }]), 400);
  assert.equal(await bad([{ do: 'run_code' }]), 400, 'a closed list of steps');
  assert.equal(await bad(Array(9).fill({ do: 'reply', reply: 'order' })), 400);

  v = ok(await p('/api/ws/connectors/whatsapp', { replies: { order: { mode: 'auto', text: 'Thanks {{name}}!' }, after_hours: { mode: 'auto', text: 'Closed now.', from: '10:00', to: '22:00' } } }));
  assert.deepEqual(v.connectors[0].replies.order, { mode: 'auto', text: 'Thanks {{name}}!' });
  assert.deepEqual(v.connectors[0].replies.after_hours, { mode: 'auto', text: 'Closed now.', from: '10:00', to: '22:00' });
  assert.equal(v.connectors[0].replies.questions.mode, 'draft', 'a reply not sent keeps what it had');
  assert.equal((await p('/api/ws/connectors/whatsapp', { replies: { order: { mode: 'loud', text: 'x' } } })).status, 400);
  assert.equal((await p('/api/ws/connectors/whatsapp', { replies: { order: { mode: 'auto', text: '' } } })).status, 400);

  v = ok(await p('/api/ws/connectors/whatsapp/connect', { number: '+971 4 000 0000' }));
  assert.equal(v.connectors[0].status, 'requested');
  ok(await p('/api/ws/connectors/whatsapp/connect', {}));
  ok(await p('/api/ws/connectors-more/email', {}));
  ok(await p('/api/ws/connectors-more/email', {}));
  const crs = (await store.wsList(id)).filter(r => r.type === 'change_request');
  assert.deepEqual(crs.map(r => r.title).sort(), ['Add a connector: Email', 'Connect WhatsApp'], 'one request each, asked twice');
  assert.equal(ok(await p('/api/ws/connectors')).more.find(m => m.kind === 'email').asked, true);
  assert.equal((await p('/api/ws/connectors/telegram', { modules: [] })).status, 404);
});

test('a teammate cannot open or change connectors', async () => {
  const { p } = await workspace();
  const member = ok(await p('/api/ws/r/member', { name: 'Anu', role: 'store' })).record;
  const inv = ok(await p('/api/pilot/team/invites', { memberId: member.id, role: 'store' }));
  const s = client();
  ok(await s('/api/pilot/staff/join', { code: inv.code, email: `anu${++n}@example.com`, password: 'a long staff phrase', agree: true }));
  assert.equal((await s('/api/ws/connectors')).status, 403);
  assert.equal((await s('/api/ws/connectors/whatsapp', { modules: ['kitchen'] })).status, 403);
  assert.equal((await s('/api/ws/connectors/whatsapp/connect', {})).status, 403);
});
