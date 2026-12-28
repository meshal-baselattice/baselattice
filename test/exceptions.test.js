/* When something is wrong, the software stops it (28 Dec 2026): more than there is, a one-of-a-kind piece sold twice, two
   people at the same moment, a quantity of zero or a price below zero, a card or form sent twice, half an order saved.
   Every rule is checked here at the server, so chat, forms, edits, imports and old buttons follow it. Mock AI, memory. */
import { test } from 'node:test';
import assert from 'node:assert/strict';

Object.assign(process.env, {
  AWS_LAMBDA_FUNCTION_NAME: 'baselattice-exceptions-test', AI_MODE: 'mock', TABLE_NAME: '', WORKER_FUNCTION: '', MAIL_FROM: '',
  ADMIN_PASSWORD: 'exceptions-test-admin-password', SESSION_SECRET: 'o'.repeat(40), PUBLIC_URL: 'http://localhost', GTM_ID: '', META_PIXEL_ID: '',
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
  const ip = `198.51.100.${10 + ++n}`;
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
async function workspace() {
  const invite = await store.createInvite({ label: 'Watch Co', max_sessions: 1, budget_usd: null, expires_at: new Date(Date.now() + 864e5).toISOString(), email: `r${++n}@example.com`, name: 'Owner' });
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
  const F = (key, label, type, extra = {}) => ({ key, label, type, required: false, list: true, options: [], ref: '', help: '', number_format: '', number_reset: 'period', fill_from: '', formula: '', columns: [], rows_from: '', book: '', ...extra });
  const E = (key, name, plural, title, fields) => ({ key, base: key === 'product' ? 'item' : 'other', role: key === 'product' ? 'product' : 'other', name, plural, intro: '', empty: '', add: `Add ${name.toLowerCase()}`, title, contact: '[]', copy_to: '', open: 'page', fields: JSON.stringify(fields),
    period: { on: false, start: '', end: '', soon_days: 14, active: '', soon: '', ended: '' }, due: { on: false, field: '', done: '', label: '' }, document: { on: false, name: '', template: '', color: '' }, tiles: [] });
  const ref = (key, label, to, extra = {}) => F(key, label, 'ref', { ref: to, ...extra });
  const col = (key, label, type, to = '') => ({ key, label, type, options: [], ref: to, fill_from: '', formula: '' });
  const M = (key, name, entities, extra = {}) => ({ key, name, purpose: 'x', icon: 'box', why: 'x', level_hint: 1, needs: [], books: '[]', rules: '[]', moves: '[]', entities, ...extra });
  const rule = (entity, kind, sign, values, item = 'items.product', qty = 'items.qty') => ({ entity, book: 'stock', kind, sign, item, qty, place: 'location', when_field: values ? 'status' : '', when_values: values || [], label: 'x' });
  const sale = (key, name, extra, fields) => ({ ...E(key, name, `${name}s`, 'number', [F('number', 'Number', 'text', { number_format: `${key.slice(0, 3).toUpperCase()}-{seq:3}` }), F('date', 'Date', 'date', { required: true }), ref('customer', 'Customer', 'customers.customer'), ...fields]), base: 'order', role: 'sale', ...extra });
  const only = { while: 'status', values: ['On deposit', 'Sold'], until: 'hold_until', ends: ['On deposit'] };
  const specs = made.designSpec({ intro: '', cannot: [], modules: [
    M('shop', 'Orders & stock', [
      sale('order', 'Order', {}, [ref('location', 'Send from', 'location', { required: true }), F('status', 'Status', 'select', { required: true, options: ['New', 'Sent', 'Cancelled'] }),
        F('items', 'Items', 'lines', { list: false, required: true, columns: [col('product', 'Product', 'ref', 'product'), col('qty', 'Quantity', 'number'), col('price', 'Price', 'money')] })]),
      E('product', 'Product', 'Products', 'name', [F('name', 'Name', 'text', { required: true }), F('price', 'Price', 'money'), F('available', 'Available', 'number', { book: 'stock:available' })]),
      E('location', 'City', 'Cities', 'name', [F('name', 'Name', 'text', { required: true })]),
      E('adjustment', 'Stock change', 'Stock changes', 'product', [ref('product', 'Product', 'product', { required: true }), ref('location', 'City', 'location', { required: true }), F('qty', 'Quantity', 'number', { required: true })])],
    { books: JSON.stringify([{ key: 'stock', label: 'Stock', item: 'product', place: 'location' }]), rules: JSON.stringify([rule('order', 'reserved', 'add', ['New']), rule('order', 'on_hand', 'remove', ['Sent']), rule('adjustment', 'on_hand', 'add', null, 'product', 'qty')]) }),
    M('customers', 'Customers', [{ ...E('customer', 'Customer', 'Customers', 'name', [F('name', 'Name', 'text', { required: true }), F('phone', 'Phone', 'phone')]), base: 'party', role: 'customer' }]),
    M('used', 'Used furniture', [
      E('piece', 'Piece', 'Pieces', 'name', [F('name', 'Name', 'text', { required: true }), F('price', 'Price', 'money')]),
      sale('sale', 'Sale', {}, [ref('piece', 'Piece', 'piece', { required: true, only_one: only }), F('status', 'Status', 'select', { required: true, options: ['On deposit', 'Sold', 'Cancelled'] }), F('deposit', 'Deposit', 'money'), F('hold_until', 'Hold until', 'date', { start: 'add_days(date, 2)' })])]),
  ] }).modules;
  for (const spec of specs) await store.wsCreate(s.id, { type: 'made_module', key: spec.key, version: 1, spec, decision: { level: 'instant', reasons: [] }, status: 'ACTIVE', data: { status: 'done' }, history: [] });
  const post = (entity, values, extra = {}) => p('/api/ws/made/r', { app: ['piece', 'sale'].includes(entity) ? 'used' : entity === 'customer' ? 'customers' : 'shop', entity, values, ...extra });
  const add = async (entity, values) => ok(await post(entity, values)).record;
  const amber = await add('product', { name: 'Amber Night' }), dubai = await add('location', { name: 'Dubai' }), sharjah = await add('location', { name: 'Sharjah' });
  await add('adjustment', { product: amber.id, location: dubai.id, qty: 4 }); await add('adjustment', { product: amber.id, location: sharjah.id, qty: 7 });
  const huda = await add('customer', { name: 'Huda', phone: '0501112222' });
  const say = async text => { const r = ok(await p('/api/assistant', { text })); return (r.messages || (await p('/api/assistant')).body.messages).at(-1); };
  const list = async entity => (await store.wsList(s.id)).filter(r => r.type === 'made' && r.entity === entity);
  const stock = async () => { const b = ok(await p('/api/ws/made')).records.find(r => r.id === amber.id).books[0]; return Object.fromEntries(b.by_place.map(x => [x.name, [x.on_hand, x.available]])); };
  const order = (qty, extra = {}) => ({ date: TODAY, customer: huda.id, location: dubai.id, status: 'New', items: [{ product: amber.id, qty }], ...extra });
  return { p, id: s.id, amber, dubai, sharjah, huda, add, post, say, list, stock, order };
}
const TODAY = new Date().toISOString().slice(0, 10), dayOn = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const card = (w, key, index = 0, extra = {}) => w.p('/api/assistant/action', { key, index, action: 'apply', ...extra });

test('1 an order for more than the place has is refused, and says what is there and elsewhere', async () => {
  const w = await workspace(), r = await w.post('order', w.order(6));
  assert.equal(r.status, 409);
  assert.match(r.body.error, /Amber Night.*4 .*Dubai.*Sharjah.*7/s, r.body.error);
  assert.match(r.body.error, /[Nn]othing was saved/); assert.match(r.body.error, /back-order/);
  assert.equal((await w.list('order')).length, 0);
});

test('1 a back-order is a clear choice, is marked, and stock never goes below zero', async () => {
  const w = await workspace();
  const rec = ok(await w.post('order', w.order(6), { below_zero: 'ok' })).record;
  assert.ok(rec.back_order, 'marked as a back-order');
  assert.deepEqual(await w.stock(), { Dubai: [4, 4], Sharjah: [7, 7] }, 'it holds no stock while it waits');
  // It cannot be sent while the goods are not there, not even with the same "yes".
  for (const extra of [{}, { below_zero: 'ok' }]) {
    const no = await w.p(`/api/ws/made/r/${rec.id}`, { values: { status: 'Sent' }, revision: rec.revision, ...extra });
    assert.equal(no.status, 409, JSON.stringify(no.body)); assert.match(no.body.error, /[Nn]othing was saved/);
  }
  assert.deepEqual((await w.stock()).Dubai, [4, 4]);
  // Goods arrive: saving it again takes its stock and it is a normal order.
  await w.add('adjustment', { product: w.amber.id, location: w.dubai.id, qty: 5 });
  const back = ok(await w.p(`/api/ws/made/r/${rec.id}`, { values: {}, revision: rec.revision })).record;
  assert.ok(!back.back_order); assert.deepEqual((await w.stock()).Dubai, [9, 3]);
});

test('1 an edit, a direct Sent and a stock change cannot take more than there is', async () => {
  const w = await workspace(), rec = await w.add('order', w.order(2));
  const more = await w.p(`/api/ws/made/r/${rec.id}`, { values: { items: [{ product: w.amber.id, qty: 9 }] }, revision: rec.revision });
  assert.equal(more.status, 409);
  assert.equal((await w.post('order', w.order(6, { status: 'Sent' }), { below_zero: 'ok' })).status, 409, 'what is not there cannot leave');
  assert.equal((await w.post('adjustment', { product: w.amber.id, location: w.dubai.id, qty: -9 }, { below_zero: 'ok' })).status, 409);
  assert.deepEqual(await w.stock(), { Dubai: [4, 2], Sharjah: [7, 7] });
});

/* A database that takes its time, so saves really overlap, as they do on the live table. */
async function slowly(run) {
  const kv = store.localKv, real = { query: kv.query, get: kv.get, transact: kv.transact }, late = () => new Promise(r => setTimeout(r, 1 + Math.random() * 6));
  for (const k of Object.keys(real)) kv[k] = async (...a) => { const out = await real[k].apply(kv, a); await late(); return out; };
  try { return await run(); } finally { Object.assign(kv, real); }
}
test('1 two people order the last pieces at the same moment: one is saved', async () => {
  const w = await workspace();
  const all = await slowly(() => Promise.all(Array.from({ length: 6 }, () => w.post('order', w.order(3)))));
  assert.deepEqual(all.map(r => r.status).sort(), [200, 409, 409, 409, 409, 409]);
  assert.deepEqual((await w.stock()).Dubai, [4, 1]);
  // From chat and from a form at once.
  const v = await workspace(), waiting = await v.say('add order for Huda from Dubai with rows: Amber Night x 9');
  await v.add('adjustment', { product: v.amber.id, location: v.dubai.id, qty: 5 });
  const two = await slowly(() => Promise.all([card(v, waiting.key), v.post('order', v.order(9))]));
  assert.deepEqual(two.map(r => r.status).sort(), [200, 409], JSON.stringify(two.map(r => r.body?.error)));
});

test('2 a one-of-a-kind piece has one active deposit or sale; the second is told until when', async () => {
  const w = await workspace(), piece = await w.add('piece', { name: 'Oak wardrobe', price: 700 });
  const sale = (extra = {}) => ({ date: TODAY, customer: w.huda.id, piece: piece.id, status: 'On deposit', deposit: 100, ...extra });
  const first = await w.add('sale', sale());
  assert.equal(first.values.hold_until, dayOn(2));
  for (const extra of [{}, { below_zero: 'ok' }]) {
    const no = await w.post('sale', sale({ status: 'Sold' }), extra);
    assert.equal(no.status, 409, JSON.stringify(no.body)); assert.match(no.body.error, /Oak wardrobe is already on deposit.*until \d+ \w+.*[Nn]othing was saved/s, no.body.error);
  }
  // The same customer finishing on the same record is fine, and so is a new sale once the first is cancelled.
  const sold = ok(await w.p(`/api/ws/made/r/${first.id}`, { values: { status: 'Sold' }, revision: first.revision })).record;
  assert.match((await w.post('sale', sale())).body.error, /already sold/i);
  ok(await w.p(`/api/ws/made/r/${first.id}`, { values: { status: 'Cancelled' }, revision: sold.revision }));
  const next = await w.add('sale', sale());
  const again = await w.p(`/api/ws/made/r/${first.id}`, { values: { status: 'On deposit' }, revision: sold.revision + 1 });
  assert.equal(again.status, 409, 'an edit follows the same rule'); assert.ok(next.id);
});

test('2 two staff take a deposit on the same piece at the same moment: one is saved', async () => {
  const w = await workspace(), piece = await w.add('piece', { name: 'Sofa' });
  const all = await slowly(() => Promise.all(Array.from({ length: 5 }, () => w.post('sale', { date: TODAY, piece: piece.id, status: 'On deposit' }))));
  assert.deepEqual(all.map(r => r.status).sort(), [200, 409, 409, 409, 409]);
  assert.equal((await w.list('sale')).length, 1);
});

test('2 a deposit past its day no longer holds the piece, and the owner is told', async () => {
  const w = await workspace(), piece = await w.add('piece', { name: 'Desk' });
  await w.add('sale', { date: dayOn(-3), piece: piece.id, status: 'On deposit' });
  const { madeAlertHits } = made, hits = madeAlertHits(await store.wsList(w.id), TODAY);
  assert.ok(hits.some(h => /hold/i.test(h.alert.title) && /Desk/.test(h.detail)), JSON.stringify(hits.map(h => [h.alert, h.detail])));
  await w.add('sale', { date: TODAY, piece: piece.id, status: 'Sold' });
});

test('3 a stock answer is written from the saved records: the place first, then the total', async () => {
  const w = await workspace(), at = async t => made.stockAnswer(await store.wsList(w.id), t);
  await w.add('order', w.order(1));
  const one = await at('How many Amber Night are available in Dubai?');
  assert.match(one.text, /Dubai: 3 available/); assert.match(one.text, /[Aa]ll places.*10/s);
  for (const other of ['Who is Amber Night for?', 'How many Amber Night orders do we have this week?', 'How many Amber Night have we sold in Dubai?', 'What price is Amber Night in Dubai?']) assert.equal(await at(other), null, other);
  assert.match((await at('How many Amber Night do we have?')).text, /Dubai: 3 available[^]*Sharjah: 7 available[^]*All places together: 10/);
  // A wrong figure from the AI never reaches the owner.
  const { stockChecked } = await import('../server/assistant.js');
  assert.doesNotMatch(stockChecked('You have 11 Amber Night in Dubai.', one), /You have/);
  assert.match(stockChecked('Dubai has 3 Amber Night.', one), /^Dubai has 3/, 'a right answer stays, with the figures under it');
  assert.match(stockChecked('You have 11 Amber Night in Dubai.', one), /Dubai: 3 available/);
  assert.match((await w.say('how many Amber Night are available in Sharjah?')).content, /Sharjah: 7 available/);
});

test('4 zero, negative and non-number quantities, and prices below zero, are refused on every way in', async () => {
  const w = await workspace();
  for (const qty of [0, -1, 'two', true, [2], '0x10']) assert.equal((await w.post('order', w.order(qty))).status, 400, `order ${JSON.stringify(qty)}`);
  assert.equal((await w.post('order', w.order(1, { items: [{ product: w.amber.id, qty: 1, price: -5 }] }))).status, 400);
  assert.equal((await w.post('product', { name: 'Cheap', price: -5 })).status, 400);
  assert.equal((await w.post('adjustment', { product: w.amber.id, location: w.dubai.id, qty: 0 })).status, 400);
  const p = await w.add('product', { name: 'Musk', price: 5 });
  const edit = await w.p(`/api/ws/made/r/${p.id}`, { values: { price: -1 }, revision: p.revision });
  assert.equal(edit.status, 400); assert.match(edit.body.error, /[Nn]othing was saved/);
  const { planImport } = await import('../server/delivery.js');
  const records = (await store.wsList(w.id)).map(r => (r.type === 'made' ? { ...r, titleOf: { ref: `${r.app}.${r.entity}`, title: String(r.values.name || r.id), keys: [] } } : r)), specs = records.filter(r => r.type === 'made_module').map(r => r.spec), entity = specs.find(s => s.key === 'shop').entities.find(e => e.key === 'adjustment');
  const plan = planImport({ entity, appKey: 'shop', records, specs, fileHash: 'x', rows: [['Product', 'City', 'Quantity'], ['Amber Night', 'Dubai', '0'], ['Amber Night', 'Dubai', 'ten'], ['Amber Night', 'Dubai', '3']], mapping: { product: 0, location: 1, qty: 2 } });
  assert.deepEqual(plan.rows.map(r => r.status), ['invalid', 'invalid', 'new'], JSON.stringify(plan.rows.map(r => r.why)));
});

test('4 an import cannot take more stock than there is, nor sell a piece twice', async () => {
  const w = await workspace(), piece = await w.add('piece', { name: 'Lamp' });
  const csv = (name, text) => w.p('/api/ws/data/files', { name, text }).catch(() => null);
  const out = await made.saveMade(w.id, () => ({ app: 'shop', entity: 'adjustment', values: { product: w.amber.id, location: w.dubai.id, qty: -9 } })).then(() => 'saved', e => e.message);
  assert.match(out, /Amber Night/); void csv;
  await made.saveMade(w.id, () => ({ app: 'used', entity: 'sale', values: { date: TODAY, piece: piece.id, status: 'Sold' } }));
  await assert.rejects(made.saveMade(w.id, () => ({ app: 'used', entity: 'sale', values: { date: TODAY, piece: piece.id, status: 'Sold' } })), /already sold/i);
});

test('5 a card is saved once: double tap, a second window, a retry; and it names the saved record', async () => {
  const w = await workspace(), m = await w.say('add order for Huda from Dubai with rows: Amber Night x 9');
  await w.add('adjustment', { product: w.amber.id, location: w.dubai.id, qty: 20 });
  const all = await slowly(() => Promise.all([card(w, m.key), card(w, m.key), card(w, m.key)]));
  assert.deepEqual(all.map(r => r.status), [200, 200, 200], JSON.stringify(all.map(r => r.body.error)));
  assert.equal(new Set(all.map(r => r.body.record.id)).size, 1);
  const later = await card(w, m.key); assert.equal(later.body.existing, true);
  assert.equal((await w.list('order')).length, 1);
  const seen = (await w.p('/api/assistant')).body.messages.find(x => x.key === m.key).actions[0];
  assert.deepEqual([seen.state, seen.result.id], ['done', all[0].body.record.id]);
});

test('5 a form sent twice is saved once, and a real second order can still be saved', async () => {
  const w = await workspace(), save_id = 'abcdef1234567890';
  const [a, b] = await slowly(() => Promise.all([w.post('order', w.order(1), { save_id }), w.post('order', w.order(1), { save_id })]));
  const c = await w.post('order', w.order(1), { save_id });
  assert.equal(new Set([a, b, c].map(r => ok(r).record.id)).size, 1);
  assert.notEqual((await w.add('order', w.order(1))).id, a.body.record.id);
  assert.equal((await w.list('order')).length, 2);
});

test('6 a new customer and the order are saved together or not at all', async () => {
  const w = await workspace(), m = await w.say('add order for Zed from Dubai with rows: Amber Night x 9');
  await w.add('adjustment', { product: w.amber.id, location: w.dubai.id, qty: 20 });
  // The database fails on the write that holds the order: the customer must not stay behind.
  const kv = store.localKv, real = kv.transact;
  kv.transact = async ops => { if (ops.some(o => o.set?.entity === 'order')) throw new Error('database down'); return real.call(kv, ops); };
  try { assert.notEqual((await card(w, m.key)).status, 200); } finally { kv.transact = real; }
  assert.deepEqual([(await w.list('order')).length, (await w.list('customer')).filter(c => c.values.name === 'Zed').length], [0, 0]);
  ok(await card(w, m.key));
  assert.deepEqual([(await w.list('order')).length, (await w.list('customer')).filter(c => c.values.name === 'Zed').length], [1, 1]);
});

test('6 a name like a saved customer’s is asked about, never guessed', async () => {
  const w = await workspace();
  const [one] = [await w.add('customer', { name: 'Sara Ahmed', phone: '0501234567' })]; await w.add('customer', { name: 'Sara Khan', phone: '0507654321' });
  const m = await w.say('add order for Sara from Dubai with rows: Amber Night x 1');
  assert.equal((await w.list('order')).length, 0, m.content);
  const q = m.actions[0].which; assert.deepEqual(q.options.map(o => o.name).sort(), ['Sara Ahmed', 'Sara Khan']);
  assert.equal((await card(w, m.key)).body.ask, 'which');
  ok(await card(w, m.key, 0, { pick: { [q.field]: one.id } }));
  assert.equal((await w.list('order'))[0].values.customer, one.id);
  const n2 = await w.say('add order for Sara from Dubai with rows: Amber Night x 2');
  ok(await card(w, n2.key, 0, { pick: { [q.field]: 'new' } }));
  assert.equal((await w.list('customer')).filter(c => c.values.name === 'Sara').length, 1);
});

test('refusals from chat are in the owner’s language', async () => {
  const { refusal } = await import('../server/refusals.js');
  for (const lang of ['ar', 'ml']) assert.notEqual(refusal(lang, 'nothing_saved'), refusal('en', 'nothing_saved'));
});

/* The live test of a used furniture shop, 28 Dec 2026: one message, several actions. */
const reply = (content, actions) => [{ role: 'user', content: 'x' }, { role: 'assistant', content, actions: actions.map(a => ({ type: 'made', state: 'new', ...a })) }];
async function shop() {
  const w = await workspace(), { autoAddMade } = await import('../server/assistant.js');
  const piece = await w.add('piece', { name: 'Oak wardrobe', price: 800 });
  const sale = (customer, extra = {}) => ({ op: 'add', list: 'used.sale', title: 'Sale', values: { date: TODAY, piece: piece.id, status: 'On deposit', deposit: 100, ...(customer && { customer }) }, ...extra });
  const mark = () => ({ op: 'update', list: 'used.piece', id: piece.id, revision: piece.revision, title: 'Oak wardrobe', summary: 'Oak wardrobe: price 700', values: { price: 700 } });
  return { w, piece, sale, mark, run: async (text, actions) => (await autoAddMade(w.id, reply(text, actions), `t${++n}`)).at(-1) };
}
test('a refused deposit leaves the piece as it was, and nothing says it was recorded', async () => {
  const { w, sale, mark, run } = await shop();
  await w.add('sale', sale(w.huda.id).values);
  for (const actions of [[mark(), sale(w.huda.id)], [sale(w.huda.id), mark()]]) {
    actions.find(a => a.op === 'add').values.deposit = 50;
    const m = await run('Deposit of AED 100.00 from Omar for the oak wardrobe is recorded. The rest is due on collection.', actions);
    assert.doesNotMatch(m.content, /is recorded/); assert.match(m.content, /already on deposit/); assert.match(m.content, /rest is due/);
    assert.match(m.content, /Oak wardrobe was left as it is/); assert.match(m.content, /Nothing was saved/);
    assert.equal((await w.list('piece'))[0].values.price, 800); assert.equal((await w.list('sale')).length, 1);
    assert.deepEqual(m.actions.map(a => a.op), actions.map(a => a.op), 'the cards keep their order');
  }
});
test('a deposit that is saved also makes the change that goes with it', async () => {
  const { w, sale, mark, run } = await shop(), m = await run('ok', [mark(), sale(w.huda.id)]);
  assert.ok(m.actions.every(a => a.state === 'done'), m.content); assert.equal((await w.list('piece'))[0].values.price, 700);
});
test('a new customer and their deposit in one message are both saved, with no question', async () => {
  const { w, sale, run } = await shop();
  const layla = { op: 'add', list: 'customers.customer', title: 'Layla', values: { name: 'Layla' }, saysNew: true };
  const m = await run('ok', [layla, sale(null, { newRefs: { customer: 'Layla' }, saysNew: true })]);
  assert.ok(m.actions.every(a => a.state === 'done'), m.content);
  const [one, more] = (await w.list('customer')).filter(c => c.values.name === 'Layla'); assert.ok(one && !more);
  assert.equal((await w.list('sale'))[0].values.customer, one.id);
});
test('beside something saved, the refused one says "this one", and a Layla saved before is still asked about', async () => {
  const { w, sale, run } = await shop(); await w.add('customer', { name: 'Layla' });
  const m = await run('ok', [{ op: 'add', list: 'used.piece', title: 'Desk', values: { name: 'Desk' } }, sale(null, { newRefs: { customer: 'Layla' }, saysNew: true })]);
  assert.deepEqual(m.actions.map(a => a.state), ['done', 'new']); assert.equal(m.actions[1].ask, 'which');
  assert.match(m.content, /This one was not saved/); assert.doesNotMatch(m.content, /Nothing was saved/);
});

/* SPEC 5b3, 28 Dec 2026: money that goes back is recorded, and a Profit total counts only what was sold. */
const refunds = await import('../server/refunds.js'), { tidySpec } = await import('../server/spec-tidy.js');
const fd = (key, type, extra = {}) => ({ key, label: key[0].toUpperCase() + key.slice(1).replace(/_/g, ' '), type, options: [], ...extra });
const used = extra => ({ key: 'sale', base: 'order', role: 'sale', name: 'Sale', plural: 'Sales', title: 'number', tiles: [], ...extra,
  fields: [fd('number', 'text'), fd('price', 'money'), fd('deposit', 'money'), fd('balance', 'money', { formula: 'price - deposit' }), fd('status', 'select', { options: ['On deposit', 'Sold', 'Returned', 'Cancelled'] }), ...(extra?.more || [])] });
test('what the customer had paid: the price when sold, the deposit before that, nothing when nothing says so', () => {
  const paid = (v, more = [], opts) => { const e = refunds.withRefund({ ...used({ more }), ...(opts && { fields: used({ more }).fields.map(f => (f.key === 'status' ? { ...f, options: opts } : f)) }) }); return refunds.paidOn(e, v); };
  assert.equal(paid({ price: 800, deposit: 100, status: 'Sold' }), 800);
  assert.equal(paid({ price: 800, deposit: 100, status: 'On deposit' }), 100);
  assert.equal(paid({ price: 900, status: 'Sold', trade_in_value: 250 }, [fd('trade_in_value', 'money')]), 650);
  assert.equal(paid({ price: 900, status: 'Sold', trade_in_value: 250, cash_paid: 650 }, [fd('trade_in_value', 'money'), fd('cash_paid', 'money', { formula: 'price - trade_in_value' })]), 650);
  assert.equal(paid({ price: 300, status: 'Delivered', paid: false }, [fd('paid', 'yesno')], ['New', 'Delivered', 'Returned']), 0, 'delivered, never paid');
  assert.equal(paid({ price: 300, status: 'Delivered', paid: true }, [fd('paid', 'yesno')], ['New', 'Delivered', 'Returned']), 300);
  assert.equal(paid({ price: 300, status: 'Sent' }, [], ['New', 'Sent', 'Refused - returned']), 0, 'cash on delivery, refused at the door');
});
test('the refund fields are added once, only to sales that can come back', () => {
  const spec = { key: 'x', rules: [], entities: [used()] }, once = tidySpec(spec), f = once.entities[0].fields;
  assert.deepEqual(f.filter(x => /refund/.test(x.key)).map(x => x.key), ['refunded', 'refunded_on']);
  assert.equal(tidySpec(once), once, 'the same when read again');
  for (const e of [{ ...used(), role: 'purchase' }, { ...used(), base: 'other' }, { ...used(), fields: used().fields.map(x => (x.key === 'status' ? { ...x, options: ['New', 'Return requested', 'Sold'] } : x)) }]) assert.equal(refunds.withRefund(e), e);
});
async function returns() {
  const w = await workspace(), rec = (await store.wsList(w.id)).find(r => r.type === 'made_module' && r.key === 'used'), spec = structuredClone(rec.spec);
  const sale = spec.entities.find(e => e.key === 'sale'), piece = spec.entities.find(e => e.key === 'piece');
  sale.fields.find(f => f.key === 'status').options = ['On deposit', 'Sold', 'Returned', 'Cancelled'];
  sale.fields.push(fd('price', 'money'), fd('sold_value', 'money', { formula: 'pick(status, "Sold", price, 0)' }));
  piece.fields.push(fd('paid', 'money'), fd('sold_for', 'money', { rollup: { from: 'used.sale', via: 'piece', op: 'sum', field: 'sold_value' } }), fd('profit', 'money', { formula: 'sold_for - paid' }));
  piece.tiles = [{ label: 'Profit', kind: 'sum', field: 'profit' }];
  await store.wsUpdate(w.id, 'made_module', rec.id, { spec }, rec.revision);
  const oak = await w.add('piece', { name: 'Oak wardrobe', paid: 500 }); await w.add('piece', { name: 'Red chair', paid: 420 });
  const s = await w.add('sale', { date: TODAY, customer: w.huda.id, piece: oak.id, status: 'Sold', price: 800, deposit: 100 });
  const set = (values, revision) => w.p(`/api/ws/made/r/${s.id}`, { values, revision });
  return { w, oak, s, set, compute: values => w.p('/api/ws/made/compute', { app: 'used', entity: 'sale', id: s.id, values: { ...s.values, ...values } }) };
}
test('a sale marked Returned records the refund and the day, says so, and takes it off again', async () => {
  const { w, s, set, compute } = await returns();
  assert.equal(ok(await compute({ status: 'Returned' })).values.refunded, 800, 'shown before Save');
  assert.equal(ok(await compute({ status: 'Sold' })).values.refunded, null);
  // The web form sends every field, empty ones too.
  const back = ok(await set({ status: 'Returned', refunded: null, refunded_on: null }, s.revision));
  assert.deepEqual([back.record.values.refunded, back.record.values.refunded_on], [800, TODAY]);
  assert.match(back.note, /refund of AED 800\.00 is recorded/);
  const fixed = ok(await set({ refunded: 700 }, back.record.revision)); assert.equal(fixed.record.values.refunded, 700); assert.ok(!fixed.note);
  const sold = ok(await set({ status: 'Sold' }, fixed.record.revision)); assert.deepEqual([sold.record.values.refunded, sold.record.values.refunded_on], [null, null]);
  const typed = ok(await set({ status: 'Returned', refunded: 0 }, sold.record.revision)); assert.equal(typed.record.values.refunded, 0, '0 means nothing went back'); assert.ok(!typed.note);
  assert.equal((await w.list('sale')).length, 1);
});
test('Rodo marking a sale Returned in chat records the refund too, in the owner’s language', async () => {
  const { w, s } = await returns(), { autoAddMade } = await import('../server/assistant.js');
  const messages = reply('ok', [{ op: 'update', list: 'used.sale', id: s.id, revision: s.revision, title: 'SAL-001', summary: 'SAL-001: status Returned', values: { status: 'Returned' } }]);
  messages[0].content = 'هدى أعادت الخزانة';
  const m = (await autoAddMade(w.id, messages, 'ret1')).at(-1);
  assert.equal((await w.list('sale'))[0].values.refunded, 800, m.content); assert.match(m.content, /تم تسجيل المبلغ المُعاد/);
});
test('a Profit total and a profit report count only what was sold', async () => {
  const { w, s, set } = await returns(), body = ok(await w.p('/api/ws/made'));
  const mod = body.modules.find(m => m.key === 'used'), e = mod.spec.entities.find(x => x.key === 'piece'), tile = e.tiles[0];
  assert.deepEqual([tile.where_field, tile.where_op, tile.where_value, tile.where_set], ['sold_for', 'is_not', '0', true]);
  const { runReport } = await import('../server/reports.js');
  const total = async () => { const b = ok(await w.p('/api/ws/made')), rows = b.records.map(r => ({ ...r, type: 'made' })); return JSON.stringify(runReport({ source: 'used.piece', rows: '', measures: [{ kind: 'sum', field: 'profit', label: 'Profit' }], group_by: '', date_field: '', range: 'all', filters: [] }, rows, b.modules.map(m => m.spec), new Date(), { currency: 'AED' })); };
  assert.match(await total(), /\b300\b/); assert.doesNotMatch(await total(), /-120/);
  ok(await set({ status: 'Returned' }, s.revision)); assert.doesNotMatch(await total(), /\b300\b|-500|-920/);
});
test('profit on a list of sales leaves out quotes, deposits and returns; other lists and planned profit are left alone', () => {
  const e = used({ more: [fd('profit', 'money', { formula: 'price - deposit' })] }), t = { label: 'Profit', kind: 'sum', field: 'profit' };
  assert.deepEqual(refunds.profitTile(t, e), { ...t, where_field: 'status', where_op: 'is_not', where_value: 'On deposit', where_values: ['On deposit', 'Returned', 'Cancelled'] });
  assert.equal(refunds.profitTile(refunds.profitTile(t, e), e).where_values.length, 3);
  const job = { base: 'other', fields: [fd('contract_value', 'money'), fd('cost', 'money'), fd('profit', 'money', { formula: 'contract_value - cost' }), fd('status', 'select', { options: ['Running', 'Done'] })] };
  assert.equal(refunds.profitTile(t, job), t);
  const car = { base: 'item', fields: [fd('asking_price', 'money'), fd('paid', 'money'), fd('profit', 'money', { formula: 'asking_price - paid' }), fd('status', 'select', { options: ['For sale', 'Sold'] })] };
  assert.deepEqual(refunds.profitTile(t, car).where_values, ['Sold']);
  assert.equal(refunds.profitTile({ ...t, label: 'Expected profit' }, car).where_field, undefined);
});
