/* A change that takes choices away never loses saved values (Time House test, 23 Dec 2026, B98/B99).
   "Remove Gender" took Men, Women, Unisex and Kids out of Category while 102 products held them; the form showed
   "Choose…" and the next plain Save emptied the value. Now: the value stays on the record and can be sent back,
   a change may move values to a new choice, and the summary says how many records keep an old one. */
import { test } from 'node:test';
import assert from 'node:assert/strict';

Object.assign(process.env, {
  AWS_LAMBDA_FUNCTION_NAME: 'baselattice-made-choices-test', AI_MODE: 'mock', TABLE_NAME: '', WORKER_FUNCTION: '', MAIL_FROM: '',
  ADMIN_PASSWORD: 'choices-test-admin-password', SESSION_SECRET: 'c'.repeat(40), PUBLIC_URL: 'http://localhost', GTM_ID: '', META_PIXEL_ID: '',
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
  const ip = `203.0.113.${++n}`;
  return async (path, body) => {
    const r = await fetch(base + path, { method: body === undefined ? 'GET' : 'POST', headers: { 'Content-Type': 'application/json', 'CloudFront-Viewer-Address': `${ip}:1`, Cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ') }, body: body === undefined ? undefined : JSON.stringify(body) });
    for (const c of r.headers.getSetCookie()) { const f = c.split(';')[0]; const i = f.indexOf('='); jar[f.slice(0, i)] = f.slice(i + 1); }
    return { status: r.status, body: await r.json().catch(() => null) };
  };
}
const plan = {
  business_name: 'Watch Co', one_line: 'x', how_it_makes_money: 'x', strategy: { name: 'x', what_you_offer: 'x', why_it_wins: 'x', where_it_can_cost: 'x' },
  stages: [{ name: 'x', what_happens: 'x', value_created: 'x', risk: 'x' }], signals: [], playbooks: [], measures: [], roles: [],
  first_workflow: { name: 'x', why_first: 'x', steps: ['x'] }, assumptions: [],
};
async function pilotClient() {
  const invite = await store.createInvite({ label: 'Watch Co', max_sessions: 1, budget_usd: null, expires_at: new Date(Date.now() + 864e5).toISOString(), email: `c${++n}@example.com`, name: 'Owner' });
  const token = store.randomToken();
  const s = await store.createSession(token, invite.code);
  await store.addFramework(s.id, 1, JSON.stringify(plan));
  await store.updateSession(s.id, { status: 'framework', business_name: 'Watch Co' });
  const owner = client({ bl_s: token });
  assert.equal((await owner('/api/session/review', { version: 1, checks: {} })).status, 200);
  const conf = await owner('/api/session/confirm', {});
  const p = client();
  assert.equal((await p('/api/pilot/access/redeem', { token: new URL(conf.body.access.url).searchParams.get('token') })).status, 200);
  assert.equal((await p('/api/ws/setup', { companyName: 'Watch Co', teamSize: '2-5', currency: 'AED', theme: 'light', accent: 'green' })).status, 200);
  return { p, id: s.id };
}
const ok = r => { assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body; };

const F = (key, label, type, extra = {}) => ({ key, label, type, required: false, list: true, options: [], ref: '', help: '', number_format: '', number_reset: 'period', fill_from: '', formula: '', columns: [], rows_from: '', book: '', ...extra });
const raw = (category, state, moves = '[]') => ({ intro: '', cannot: [], modules: [{ key: 'catalogue', name: 'Catalogue', purpose: 'What we sell.', icon: 'box', why: 'x', level_hint: 1, needs: [], books: '[]', rules: '[]', moves,
  entities: [{ key: 'item', base: 'item', role: 'product', name: 'Item', plural: 'Items', intro: '', empty: '', add: 'Add item', title: 'name', contact: '[]', copy_to: '', open: 'page',
    fields: JSON.stringify([F('name', 'Name', 'text', { required: true }), F('category', 'Category', 'select', { options: category }),
      F('parts', 'Parts', 'lines', { list: false, columns: [{ key: 'part', label: 'Part', type: 'text', options: [], ref: '', fill_from: '', formula: '' }, { key: 'state', label: 'State', type: 'select', options: state, ref: '', fill_from: '', formula: '' }] })]),
    period: { on: false, start: '', end: '', soon_days: 14, active: '', soon: '', ended: '' }, due: { on: false, field: '', done: '', label: '' }, document: { on: false, name: '', template: '', color: '' }, tiles: [] }] }] });

test('moves are checked: only to one of the new choices, on a real choice field or choice column', () => {
  const spec = made.designSpec(raw(['Watches', 'Sunglasses'], ['New', 'Serviced'], JSON.stringify([
    { entity: 'item', field: 'category', from: 'Unisex', to: 'Watches' },
    { entity: 'item', field: 'category', from: 'Kids', to: 'Toys' }, // not a choice of the new version
    { entity: 'item', field: 'name', from: 'A', to: 'B' }, // not a choice field
    { entity: 'item', field: 'parts.state', from: 'Used', to: 'Serviced' },
    { entity: 'nope', field: 'category', from: 'Men', to: 'Watches' },
    { entity: 'item', field: 'category', from: 'Unisex', to: 'Sunglasses' }, // the same value twice: the first wins
  ])));
  assert.deepEqual(spec.modules[0].moves, [
    { entity: 'item', field: 'category', from: 'Unisex', to: 'Watches' },
    { entity: 'item', field: 'parts.state', from: 'Used', to: 'Serviced' },
  ]);
  assert.equal(made.designSpec(raw(['Watches', 'Sunglasses'], ['New', 'Used'])).modules[0].moves, undefined, 'no moves: nothing extra in the spec');
});

test('a removed choice: saved values stay, Save keeps them, the summary counts them, and a move takes them over', async () => {
  const { p, id } = await pilotClient();
  const before = made.designSpec(raw(['Men', 'Women', 'Unisex', 'Kids'], ['New', 'Used'])).modules[0];
  const mod = await store.wsCreate(id, { type: 'made_module', key: 'catalogue', version: 1, spec: before, decision: { level: 'instant', reasons: [] }, status: 'ACTIVE', data: { status: 'done' }, history: [] });
  const add = async (name, category, state) => ok(await p('/api/ws/made/r', { app: 'catalogue', entity: 'item', values: { name, category, parts: [{ part: 'Strap', state }] } })).record;
  const luggage = await add('Discovery Trails Luggage', 'Unisex', 'Used');
  const men = await add('Kenneth Scott watch', 'Men', 'New');
  await add('Aviator', 'Unisex', 'New');

  // "Remove Gender": Category now offers other choices; the part states lose "Used".
  const after = made.designSpec(raw(['Watches', 'Sunglasses', 'Bags'], ['New', 'Serviced'])).modules[0];
  const records = await store.wsList(id);
  const dropped = made.droppedChoices(before, after, records);
  assert.deepEqual(dropped.map(d => [d.field, d.gone, d.held]), [['category', ['Men', 'Women', 'Unisex', 'Kids'], 3], ['parts.state', ['Used'], 1]]);
  const said = made.specChanges(before, after, records);
  assert.ok(said.some(s => s.includes('“Category” no longer offers Men, Women, Unisex, Kids') && s.includes('3 saved keep their value until changed')), said.join(' | '));
  assert.ok(said.some(s => s.includes('“Category” now offers Watches, Sunglasses, Bags')), 'new choices are named too');
  assert.ok(made.specChanges(before, after).some(s => s.includes('(values already saved are kept)')), 'without the records it still says they are kept');

  await store.wsUpdate(id, 'made_module', mod.id, { spec: after, version: 2 }, mod.revision);
  let v = ok(await p('/api/ws/made'));
  assert.equal(v.records.find(r => r.id === luggage.id).values.category, 'Unisex', 'the saved value is still there');

  // The form sends the value back as it was: kept. A record never takes an old choice it did not hold.
  let r = ok(await p(`/api/ws/made/r/${luggage.id}`, { values: { name: 'Discovery Trails Luggage Medium', category: 'Unisex', parts: [{ part: 'Strap', state: 'Used' }, { part: 'Wheel', state: 'New' }] }, revision: luggage.revision })).record;
  assert.equal(r.values.category, 'Unisex');
  assert.deepEqual(r.values.parts.map(x => x.state), ['Used', 'New'], 'a row keeps a state its record already held');
  r = ok(await p(`/api/ws/made/r/${luggage.id}`, { values: { name: 'Discovery Trails Luggage M' }, revision: r.revision })).record;
  assert.equal(r.values.category, 'Unisex', 'a field that was not sent is never emptied');
  assert.equal((await p(`/api/ws/made/r/${luggage.id}`, { values: { category: 'Kids' }, revision: r.revision })).status, 400, 'an old choice the record did not hold is refused');
  assert.equal((await p(`/api/ws/made/r/${men.id}`, { values: { parts: [{ part: 'Strap', state: 'Used' }] }, revision: men.revision })).status, 400, 'nor a row state it never had');
  assert.equal((await p('/api/ws/made/r', { app: 'catalogue', entity: 'item', values: { name: 'New one', category: 'Men' } })).status, 400, 'a new record only takes the current choices');

  // A move the owner agreed takes the old value over, once.
  const moved = await made.applyMoves(id, 'catalogue', [{ entity: 'item', field: 'category', from: 'Unisex', to: 'Watches' }, { entity: 'item', field: 'parts.state', from: 'Used', to: 'Serviced' }]);
  assert.equal(moved, 2);
  v = ok(await p('/api/ws/made'));
  const lug = v.records.find(x => x.id === luggage.id);
  assert.equal(lug.values.category, 'Watches');
  assert.deepEqual(lug.values.parts.map(x => x.state), ['Serviced', 'New']);
  assert.equal(v.records.find(x => x.id === men.id).values.category, 'Men', 'a value with no move stays as it was');
  assert.ok(made.specChanges(before, after, records, [{ entity: 'item', field: 'category', from: 'Unisex', to: 'Watches' }]).some(s => s.includes('saved values move: Unisex → Watches') && s.includes('1 saved one keeps its value')));
});
