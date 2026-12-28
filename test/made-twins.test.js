/* Rodo never adds a record a list already has (Time House test, 23 Dec 2026, B02/B28): with the stock file he offered
   20 "New product" cards for SKUs that were all in Products, and four locations that were already there; he now saves
   what he offers at once, so each would have been a duplicate. Also: a lookup by several codes finds them (B38), and
   when nothing Rodo proposed can be offered he says why in plain words (B100). Mock AI, in-memory store. */
import { test } from 'node:test';
import assert from 'node:assert/strict';

Object.assign(process.env, {
  AWS_LAMBDA_FUNCTION_NAME: 'baselattice-twins-test', AI_MODE: 'mock', TABLE_NAME: '', WORKER_FUNCTION: '', MAIL_FROM: '',
  ADMIN_PASSWORD: 'twins-test-admin-password', SESSION_SECRET: 't'.repeat(40), PUBLIC_URL: 'http://localhost', GTM_ID: '', META_PIXEL_ID: '',
  ASSISTANT_CREDITS: '20',
});
const { app } = await import('../server/app.js');
(await import('../server/open-workspace.js')).straight.on = false;
const store = await import('../server/store.js');
const made = await import('../server/made.js');
const assistant = await import('../server/assistant.js');
const { createRodoTools } = await import('../server/rodo-tools.js');
const server = app.listen(0, '127.0.0.1');
await new Promise(resolve => server.once('listening', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
test.after(() => server.close());

let n = 0;
function client(jar = {}) {
  const ip = `203.0.113.${150 + ++n}`;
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
const ok = r => { assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body; };
const F = (key, label, type, extra = {}) => ({ key, label, type, required: false, list: true, options: [], ref: '', help: '', number_format: '', number_reset: 'period', fill_from: '', formula: '', columns: [], rows_from: '', book: '', ...extra });
const E = (key, base, name, plural, title, fields) => ({ key, base, role: base === 'item' ? 'product' : base === 'payment' ? 'out' : 'other', name, plural, intro: '', empty: '', add: `Add ${name.toLowerCase()}`, title, contact: '[]', copy_to: '', open: 'page', fields: JSON.stringify(fields),
  period: { on: false, start: '', end: '', soon_days: 14, active: '', soon: '', ended: '' }, due: { on: false, field: '', done: '', label: '' }, document: { on: false, name: '', template: '', color: '' }, tiles: [] });
const spec = () => made.designSpec({ intro: '', cannot: [], modules: [{ key: 'stock', name: 'Stock', purpose: 'Products, places and costs.', icon: 'box', why: 'x', level_hint: 1, needs: [], books: '[]', rules: '[]', moves: '[]',
  entities: [
    E('product', 'item', 'Product', 'Products', 'name', [F('name', 'Name', 'text', { required: true }), F('sku', 'SKU', 'text')]),
    E('place', 'other', 'Location', 'Locations', 'name', [F('name', 'Name', 'text', { required: true }), F('code', 'Code', 'text')]),
    E('cost', 'payment', 'Cost', 'Costs', 'what', [F('what', 'What', 'text', { required: true }), F('on', 'Date', 'date'), F('amount', 'Amount', 'money')]),
  ] }] }).modules[0];

async function workspace() {
  const invite = await store.createInvite({ label: 'Watch Co', max_sessions: 1, budget_usd: null, expires_at: new Date(Date.now() + 864e5).toISOString(), email: `t${++n}@example.com`, name: 'Owner' });
  const token = store.randomToken();
  const s = await store.createSession(token, invite.code);
  await store.addFramework(s.id, 1, JSON.stringify(plan));
  await store.updateSession(s.id, { status: 'framework', business_name: 'Watch Co' });
  const owner = client({ bl_s: token });
  assert.equal((await owner('/api/session/review', { version: 1, checks: {} })).status, 200);
  const conf = await owner('/api/session/confirm', {});
  const p = client();
  assert.equal((await p('/api/pilot/access/redeem', { token: new URL(conf.body.access.url).searchParams.get('token') })).status, 200);
  ok(await p('/api/ws/setup', { companyName: 'Watch Co', teamSize: '2-5', currency: 'AED', theme: 'light', accent: 'green' }));
  await store.wsCreate(s.id, { type: 'made_module', key: 'stock', version: 1, spec: spec(), decision: { level: 'instant', reasons: [] }, status: 'ACTIVE', data: { status: 'done' }, history: [] });
  const add = async (entity, values) => ok(await p('/api/ws/made/r', { app: 'stock', entity, values })).record;
  const ks = await add('product', { name: 'Kenneth Scott watch', sku: 'MTP-1375D-7AVDF' });
  const av = await add('product', { name: 'Aviator', sku: 'GA-B2100C-9ADR' });
  const quoz = await add('place', { name: 'Main Warehouse Al Quoz', code: 'WH-QZ' });
  const rent = await add('cost', { what: 'Shop rent', on: '2026-12-01', amount: 4500 });
  return { p, id: s.id, ks, av, quoz, rent };
}
const card = (list, values) => ({ op: 'add', type: 'made', list, id: '', summary: '', fields_json: JSON.stringify(values), lines_json: '' });

test('a card for a record the list already has is not offered: by code, by name, or a file code found in a code field', async () => {
  const { id, ks, av, quoz } = await workspace();
  const records = await store.wsList(id);
  const p = a => made.madeProposal(records, a, { currency: 'AED' });
  assert.deepEqual(p(card('stock.product', { name: 'Casio steel', sku: 'mtp-1375d-7avdf ' })), { op: 'skip', why: 'exists', list: 'stock.product', plural: 'Products', title: 'Kenneth Scott watch', id: ks.id }, 'the same SKU, whatever the case and spaces');
  assert.equal(p(card('stock.product', { name: 'aviator' })).id, av.id, 'the same name, with no code to tell them apart');
  assert.equal(p(card('stock.product', { name: 'Aviator', sku: 'GA-NEW-1' })).op, 'add', 'the same name with another SKU is another product');
  assert.equal(p(card('stock.place', { name: 'WH-QZ' })).id, quoz.id, 'the file’s code finds the place whose code it is (B02)');
  assert.equal(p(card('stock.cost', { what: 'Shop rent', on: '2027-01-01', amount: 4500 })).op, 'add', 'events are not matched by name: two rents are two costs');
  // Twice in one reply: offered once.
  const twice = assistant.cleanActions([card('stock.product', { name: 'Rolex', sku: 'RX-1' }), card('stock.product', { name: 'rolex', sku: 'RX-1' }), card('stock.product', { name: 'Aviator' })], records, { currency: 'AED' });
  assert.deepEqual(twice.map(a => a.fields.Name), ['Rolex']);
  assert.deepEqual(twice.skipped.map(s => s.why), ['twice', 'exists']);
  assert.equal(assistant.knownText(twice.skipped), 'Aviator is already in Products, so I didn’t add it again.');
  assert.equal(assistant.knownText([1, 2, 3].map(i => ({ why: 'exists', plural: 'Products', title: `SKU ${i}` }))), '3 of these are already in Products, so I didn’t add them again: SKU 1, SKU 2, SKU 3.');
});

test('in the chat BaseLattice saves only what is new and says what was already there; a teammate’s BaseLattice the same', async () => {
  const { p, id, ks } = await workspace();
  const reply = ok(await p('/api/assistant', { text: 'add Aviator, Omega and Kenneth Scott watch to products' }));
  const last = (reply.messages || (await p('/api/assistant')).body.messages).at(-1);
  assert.match(last.content, /^Added 1 to Products\./, last.content);
  assert.match(last.content, /2 of these are already in Products, so I didn’t add them again: Aviator, Kenneth Scott watch\./, last.content);
  const names = (await store.wsList(id)).filter(r => r.type === 'made' && r.entity === 'product').map(r => r.values.name).sort();
  assert.deepEqual(names, ['Aviator', 'Kenneth Scott watch', 'Omega'], 'no duplicates were saved');
  // The teammate path (team Rodo saves at once too).
  const saved = await made.addMadeRecords(id, [{ app: 'stock', entity: 'product', values: { name: 'Something else', sku: 'MTP-1375D-7AVDF' } }]);
  assert.equal(saved.added.length, 0);
  assert.deepEqual(saved.results, [ks.id], 'the record that is there is the result');
  assert.deepEqual(saved.notes, ['Kenneth Scott watch is already in Products, so it wasn’t added again.']);
  // An old card, saved later after the record was added by hand: refused in plain words, not a second record.
  const records = await store.wsList(id);
  const later = await made.madeFromProposal(id, made.madeProposal(records, card('stock.product', { name: 'Seiko 5', sku: 'SK-5' }), {}));
  assert.ok(later.data && !later.twin);
  ok(await p('/api/ws/made/r', { app: 'stock', entity: 'product', values: { name: 'Seiko 5', sku: 'SK-5' } }));
  const again = await made.madeFromProposal(id, made.madeProposal(records, card('stock.product', { name: 'Seiko 5', sku: 'SK-5' }), {}));
  assert.equal(again.twinTitle, 'Seiko 5');
  assert.ok(!again.data, 'nothing is made for it');
});

test('a lookup by several codes finds the records with any of them (B38); nothing usable is said plainly (B100)', async () => {
  const { id } = await workspace();
  const records = await store.wsList(id);
  const tools = createRodoTools({ pilot: { id }, records });
  const out = await tools.execute('get_module_records', { source: 'stock.product', query: 'MTP-1375D-7AVDF, GA-B2100C-9ADR, NH8354-58A' });
  assert.deepEqual(out.records.map(r => r.Name).sort(), ['Aviator', 'Kenneth Scott watch']);
  assert.match(out.matched, /^No record has all of the codes/);
  const one = await tools.execute('get_module_records', { source: 'stock.product', query: 'kenneth watch' });
  assert.deepEqual(one.records.map(r => r.Name), ['Kenneth Scott watch'], 'words still all have to match');
  assert.equal(one.matched, undefined);
  assert.equal((await tools.execute('get_module_records', { source: 'stock.product', query: 'omega seamaster' })).records.length, 0, 'names are not matched by any one word');
  assert.match(assistant.nothingMade([{ op: 'update', type: 'made', id: 'x' }]), /^I couldn’t tell which record to change, so nothing has changed\./);
  assert.match(assistant.nothingMade([{ op: 'add', type: 'nope' }]), /^I couldn’t turn that into a change I can make, so nothing has changed\./);
});

test('a long list is read by name in one go, so BaseLattice counts by every name (B100)', async () => {
  const { id, ks } = await workspace();
  const records = await store.wsList(id);
  const like = records.find(r => r.id === ks.id);
  const kinds = ['Aviator Pilot Watch', 'RAY-BAN Sunglasses Black', 'Discovery Backpack Grey'];
  const more = Array.from({ length: 450 }, (_, i) => ({ ...like, id: `p${i}`, values: { name: `${kinds[i % 3]} ${i}`, sku: `SKU-${i}` } }));
  const tools = createRodoTools({ pilot: { id }, records: [...records, ...more] });
  const out = await tools.execute('get_module_records', { source: 'stock.product', names: true });
  assert.equal(out.total, 452);
  assert.equal(out.names.length, 400, 'up to 400 names in one read');
  assert.deepEqual(out.names[0], { id: ks.id, name: 'Kenneth Scott watch' });
  assert.equal(out.nextOffset, 400);
  assert.ok(JSON.stringify(out).length < 24000, 'within what one read may return');
  const rest = await tools.execute('get_module_records', { source: 'stock.product', names: true, offset: 400 });
  assert.equal(rest.names.length, 52);
  assert.equal(rest.nextOffset, undefined);
  assert.equal(rest.names.filter(n => /backpack/i.test(n.name)).length + out.names.filter(n => /backpack/i.test(n.name)).length, 150, 'every backpack is there to count, though none says "bag"');
  const some = await tools.execute('get_module_records', { source: 'stock.product', names: true, query: 'sunglasses' });
  assert.equal(some.total, 150, 'a search still narrows it');
});

test('a report on a list that is not on is answered with the lists that are, so BaseLattice can ask again (B114)', async () => {
  const { id } = await workspace();
  const tools = createRodoTools({ pilot: { id }, records: await store.wsList(id) });
  await assert.rejects(tools.execute('run_module_report', { source: 'returns.return', measure: 'count' }), err => {
    assert.match(err.message, /^That report needs a list that is not switched on\. The lists that are on: stock\.product \(Stock: Products\), stock\.place \(Stock: Locations\), stock\.cost \(Stock: Costs\)\.$/);
    return true;
  });
});
