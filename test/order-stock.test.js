/* Orders from chat and the stock (28 Dec 2026, a trial of a perfume shop in two cities): the total of both cities was
   read as one city's, an order for more than the city had was saved, nothing said the stock was below zero, and an
   order from a new customer failed. Mock AI, in-memory store. */
import { test } from 'node:test';
import assert from 'node:assert/strict';

Object.assign(process.env, {
  AWS_LAMBDA_FUNCTION_NAME: 'baselattice-order-stock-test', AI_MODE: 'mock', TABLE_NAME: '', WORKER_FUNCTION: '', MAIL_FROM: '',
  ADMIN_PASSWORD: 'order-stock-test-admin-password', SESSION_SECRET: 'o'.repeat(40), PUBLIC_URL: 'http://localhost', GTM_ID: '', META_PIXEL_ID: '',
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
  const specs = made.designSpec({ intro: '', cannot: [], modules: [
    M('shop', 'Orders & stock', [
      { ...E('order', 'Order', 'Orders', 'order_no', [F('order_no', 'Order no', 'text', { number_format: 'ORD-{seq:4}' }), F('date', 'Date', 'date', { required: true }), ref('customer', 'Customer', 'customers.customer', { required: true }), F('phone', 'Phone', 'phone'), ref('location', 'Send from', 'location', { required: true }),
        F('status', 'Status', 'select', { required: true, options: ['New', 'Sent', 'Refused - returned', 'Cancelled'] }), F('delivery_date', 'Delivery date', 'date', { formula: 'add_days(date, 1)' }), F('due', 'Payment due', 'date', { formula: 'add_days(date, 30)' }), F('items', 'Items', 'lines', { list: false, required: true, columns: [col('product', 'Product', 'ref', 'product'), col('qty', 'Quantity', 'number')] })]), base: 'order', role: 'sale' },
      E('product', 'Product', 'Products', 'name', [F('name', 'Name', 'text', { required: true }), F('available', 'Available', 'number', { book: 'stock:available' })]),
      E('location', 'City', 'Cities', 'name', [F('name', 'Name', 'text', { required: true })]),
      E('adjustment', 'Stock change', 'Stock changes', 'product', [ref('product', 'Product', 'product', { required: true }), ref('location', 'City', 'location', { required: true }), F('qty', 'Quantity', 'number', { required: true })])],
    { books: JSON.stringify([{ key: 'stock', label: 'Stock', item: 'product', place: 'location' }]), rules: JSON.stringify([rule('order', 'reserved', 'add', ['New']), rule('order', 'on_hand', 'remove', ['Sent']), rule('adjustment', 'on_hand', 'add', null, 'product', 'qty')]) }),
    M('customers', 'Customers', [{ ...E('customer', 'Customer', 'Customers', 'name', [F('name', 'Name', 'text', { required: true }), F('phone', 'Phone', 'phone', { required: true })]), base: 'party', role: 'customer' }]),
  ] }).modules;
  // As a new workspace has them: in use, still waiting for their first record.
  for (const spec of specs) await store.wsCreate(s.id, { type: 'made_module', key: spec.key, version: 1, spec, decision: { level: 'instant', reasons: [] }, status: 'ACTIVE', data: { status: spec.key === 'customers' ? 'needed' : 'done' }, history: [] });
  const add = async (entity, values) => ok(await p('/api/ws/made/r', { app: 'shop', entity, values })).record;
  const amber = await add('product', { name: 'Amber Night' }), dubai = await add('location', { name: 'Dubai' }), sharjah = await add('location', { name: 'Sharjah' });
  await add('adjustment', { product: amber.id, location: dubai.id, qty: 4 }); await add('adjustment', { product: amber.id, location: sharjah.id, qty: 7 });
  const say = async text => { const r = ok(await p('/api/assistant', { text })); return (r.messages || (await p('/api/assistant')).body.messages).at(-1); };
  const list = async entity => (await store.wsList(s.id)).filter(r => r.type === 'made' && r.entity === entity);
  return { p, id: s.id, amber, dubai, sharjah, add, say, list };
}

test('an order from a new customer is saved with the customer, though Customers needs a phone and has no record yet', async () => {
  const { say, list } = await workspace();
  const last = await say('add order for Sara from Dubai with rows: Amber Night x 2');
  assert.match(last.content, /Added 1 to Orders \(1 row\)\. Added Sara to Customers\. Phone is still empty there\./, last.content);
  assert.doesNotMatch(last.content, /I'm adding/, 'the app says what was saved, not BaseLattice');
  const [order] = await list('order'), [sara] = await list('customer');
  assert.equal(order.values.customer, sara.id); assert.equal(sara.values.name, 'Sara');
});

test('a phone on the order goes to the new customer', async () => {
  const { id, amber, dubai } = await workspace();
  const p = made.madeProposal(await store.wsList(id), { op: 'add', list: 'shop.order', fields_json: JSON.stringify({ date: '2026-12-28', customer: 'Omar', phone: '+971501234567', location: 'Dubai', status: 'New', items: [{ product: 'Amber Night', qty: 1 }] }) }, {});
  const out = await made.madeFromProposal(id, p, 'seed');
  assert.deepEqual(out.notes, ['Added Omar to Customers.']);
  assert.equal((await store.wsList(id)).filter(r => r.entity === 'customer').length, 0, 'saved together with the order, never before it');
  const [omar] = out.also;
  assert.equal(omar.values.phone.replace(/\D/g, ''), '971501234567');
  assert.deepEqual([out.data.values.location, out.data.values.items[0].product], [dubai.id, amber.id]);
});

test('more than the city has is not saved: BaseLattice says so, offers what fits, and Add saves it only on a yes', async () => {
  const { p, id, say, list } = await workspace();
  const last = await say('add order for Sara from Dubai with rows: Amber Night x 6');
  assert.match(last.content, /Not enough stock\. Amber Night has 4 available in Dubai and this needs 6\. Sharjah has 7\. Nothing was saved\./, last.content);
  assert.deepEqual(last.choices, ['Make it 4', 'Send it from Sharjah']);
  assert.deepEqual([(await list('order')).length, (await list('customer')).length], [0, 0], 'nothing is saved, not even the customer');
  const asked = await p('/api/assistant/action', { key: last.key, index: 0, action: 'apply' });
  assert.equal(asked.status, 409); assert.equal(asked.body.ask, 'below_zero');
  ok(await p('/api/assistant/action', { key: last.key, index: 0, action: 'apply', below_zero: 'ok' }));
  assert.equal((await list('order')).length, 1, 'a back-order, on the owner’s word');
  // It is marked, takes nothing, and Attention speaks up once there is enough.
  const [order] = await list('order'); assert.equal(order.back_order.short[0].needs, 6);
  const { madeAlertHits } = await import('../server/made.js');
  assert.deepEqual(madeAlertHits(await store.wsList(id), '2026-12-28'), []);
  const all = await store.wsList(id), change = all.find(r => r.entity === 'adjustment');
  await store.wsUpdate(id, 'made', change.id, { values: { ...change.values, qty: 40 } }, change.revision);
  assert.deepEqual(madeAlertHits(await store.wsList(id), '2026-12-28').map(h => h.alert.title), ['Back-order can go ahead']);
});

test('the corrected order puts the waiting card away, so it cannot be added a second time', async () => {
  const { p, say, list } = await workspace();
  const first = await say('add order for Sara from Dubai with rows: Amber Night x 6');
  const other = await say('add order for Omar from Dubai with rows: Amber Night x 9');
  await say('add order for Sara from Sharjah with rows: Amber Night x 6');
  assert.equal((await list('order')).length, 1);
  const seen = (await p('/api/assistant')).body.messages;
  assert.equal(seen.find(m => m.key === first.key).actions[0].state, 'dismissed');
  assert.equal(seen.find(m => m.key === other.key).actions[0].state, 'new', 'another customer’s order still waits');
});

test('the same order again is asked about, not saved twice', async () => {
  const { say, list } = await workspace();
  await say('add order for Sara from Dubai with rows: Amber Night x 1');
  const again = await say('add order for Sara from Dubai with rows: Amber Night x 1');
  assert.match(again.content, /already saved today with the same customer and items/, again.content);
  assert.equal((await list('order')).length, 1);
});

test('BaseLattice reads the stock of each city, not only the total', async () => {
  const { id } = await workspace();
  const { createRodoTools } = await import('../server/rodo-tools.js');
  const tools = createRodoTools({ pilot: { id }, records: await store.wsList(id), today: '2026-12-28' });
  const out = await tools.execute('get_module_records', { source: 'shop.product', query: 'amber' });
  assert.equal(out.records[0].Available, 11);
  assert.deepEqual(out.records[0].stock, [{ stock: 'Stock', by_place: [{ place: 'Dubai', on_hand: 4, reserved: 0, available: 4 }, { place: 'Sharjah', on_hand: 7, reserved: 0, available: 7 }] }]);
});

test('a teammate’s BaseLattice: a new customer is added with the order; too little stock is said and not saved', async () => {
  const { id, list } = await workspace();
  const order = qty => ({ app: 'shop', entity: 'order', values: { date: '2026-12-28', customer: 'Sara', location: 'Dubai', status: 'New', items: [{ product: 'Amber Night', qty }] } });
  const by = { id: 'm1', name: 'Huda' };
  const no = await made.addMadeRecords(id, [order(6)], { by, role: 'sales' });
  assert.match(no.errors[0], /Amber Night has 4 available in Dubai.*add it in Orders/, no.errors[0]);
  assert.equal((await list('customer')).length, 0);
  const yes = await made.addMadeRecords(id, [order(2)], { by, role: 'sales' });
  assert.deepEqual([yes.errors, yes.added.length, yes.notes], [[], 1, ['Added Sara to Customers. Phone is still empty there.']]);
});

test('only BaseLattice’s own words about saving go; the rest of its message stays', async () => {
  const { saveClaimsOut } = await import('../server/save-claims.js');
  assert.equal(saveClaimsOut("I'm adding this order. Dubai delivery usually takes a day."), 'Dubai delivery usually takes a day.');
  assert.equal(saveClaimsOut('Done. I’ve saved it for Sara.\nShe still owes AED 200.'), 'Done.\nShe still owes AED 200.');
  for (const same of ['I added up your sales: AED 900.', 'Shall I add a delivery date?', 'You have 3 orders to send today.']) assert.equal(saveClaimsOut(same), same);
});

const order = (w, extra = {}) => ({ app: 'shop', entity: 'order', values: { date: '2026-12-28', customer: w.sara.id, location: w.dubai.id, status: 'New', items: [{ product: w.amber.id, qty: 2 }], ...extra } });
async function withSara() {
  const w = await workspace();
  await made.startFreshIfNeeded(w.id, 'customers');
  w.sara = ok(await w.p('/api/ws/made/r', { app: 'customers', entity: 'customer', values: { name: 'Sara', phone: '0501234567' } })).record;
  w.stock = async () => { const v = ok(await w.p('/api/ws/made')), b = v.records.find(r => r.id === w.amber.id).books[0]; return { at: Object.fromEntries(b.by_place.map(x => [x.name, x.on_hand])), moves: b.moves.map(m => m.label) }; };
  return w;
}

test('a quantity on an order is above zero, on a new order, a change and a card from chat', async () => {
  const w = await withSara();
  for (const qty of [-2, 0]) {
    const r = await w.p('/api/ws/made/r', order(w, { items: [{ product: w.amber.id, qty }] }));
    assert.deepEqual([r.status, r.body.error], [400, 'Quantity must be more than 0. Nothing was saved.']);
  }
  const saved = ok(await w.p('/api/ws/made/r', order(w))).record;
  const change = await w.p(`/api/ws/made/r/${saved.id}`, { values: { items: [{ product: w.amber.id, qty: -4 }] }, revision: saved.revision });
  assert.equal(change.status, 400);
  assert.equal(made.madeProposal(await store.wsList(w.id), { op: 'add', list: 'shop.order', fields_json: JSON.stringify({ date: '2026-12-28', customer: 'Sara', location: 'Dubai', status: 'New', items: [{ product: 'Amber Night', qty: -1 }] }) }, {}).reason, 'Quantity must be more than 0.');
  const said = await w.say('add order for Sara from Dubai with rows: Amber Night x 0');
  assert.match(said.content, /Not saved to Orders: Quantity must be more than 0\./, said.content);
  assert.doesNotMatch(said.content, /I'm adding/);
  await w.add('adjustment', { product: w.amber.id, location: w.dubai.id, qty: -1 });
  assert.equal((await w.stock()).at.Dubai, 3, 'a stock change may still take stock away');
});

test('a refused order comes back to the city chosen, else to the one that sent it, and every movement stays', async () => {
  const w = await withSara();
  let rec = ok(await w.p('/api/ws/made/r', order(w, { status: 'Sent' }))).record;
  assert.deepEqual((await w.stock()).at, { Dubai: 2, Sharjah: 7 });
  rec = ok(await w.p(`/api/ws/made/r/${rec.id}`, { values: { status: 'Refused - returned' }, revision: rec.revision })).record;
  assert.deepEqual((await w.stock()).at, { Dubai: 4, Sharjah: 7 });
  ok(await w.p(`/api/ws/made/r/${rec.id}`, { values: { returned_to: w.sharjah.id }, revision: rec.revision }));
  const now = await w.stock();
  assert.deepEqual(now.at, { Dubai: 2, Sharjah: 9 });
  assert.equal(now.moves.filter(l => l === 'Came back').length, 1); assert.equal(now.moves.length, 4, 'two counts, sent and back');
});

test('a delivery date starts the day after the order and can be changed; a payment due date stays worked out', async () => {
  const w = await withSara();
  const spec = (await store.wsList(w.id)).find(r => r.type === 'made_module' && r.key === 'shop').spec, field = k => spec.entities[0].fields.find(f => f.key === k);
  assert.deepEqual([field('delivery_date').start, field('delivery_date').formula, field('due').formula], ['add_days(date, 1)', undefined, 'add_days(date, 30)']);
  const seen = ok(await w.p('/api/ws/made/compute', { app: 'shop', entity: 'order', values: { date: '2026-12-28' }, fresh: true }));
  assert.equal(seen.values.delivery_date, '2026-12-29');
  let rec = ok(await w.p('/api/ws/made/r', order(w))).record;
  assert.equal(rec.values.delivery_date, '2026-12-29');
  rec = ok(await w.p(`/api/ws/made/r/${rec.id}`, { values: { delivery_date: '2027-01-02' }, revision: rec.revision })).record;
  assert.deepEqual([rec.values.delivery_date, rec.values.due], ['2027-01-02', '2027-01-27']);
});

test('a module made before is corrected as it is read, once, and damaged goods never come back into stock', async () => {
  const { tidySpec } = await import('../server/spec-tidy.js');
  const old = { key: 'shop', entities: [{ key: 'order', base: 'order', fields: [{ key: 'place', label: 'From', type: 'ref', ref: 'shop.city' }, { key: 'status', label: 'Status', type: 'select', options: ['Sent', 'Returned', 'Returned damaged'] }] }],
    rules: [{ entity: 'order', book: 'shop.stock', kind: 'on_hand', sign: 'remove', item: 'items.product', qty: 'items.qty', place: 'place', when: { field: 'status', values: ['Sent'] }, label: 'Sent' }] };
  const once = tidySpec(old);
  assert.deepEqual(once.rules.map(r => [r.sign, r.when.values, r.place, r.place_or]), [['remove', ['Sent', 'Returned'], 'place', undefined], ['add', ['Returned'], 'returned_to', 'place']]);
  assert.equal(tidySpec(once), once); assert.equal(old.rules.length, 1);
});

test('BaseLattice changes a saved order from chat, says what it was and is, and never guesses which one', async () => {
  const w = await withSara();
  const rec = ok(await w.p('/api/ws/made/r', order(w))).record, no = rec.values.order_no;
  let said = await w.say(`change ${no}: status Sent`);
  assert.match(said.content, new RegExp(`^Saved ${no}: Status New → Sent\\.`), said.content);
  assert.doesNotMatch(said.content, /I've changed/);
  assert.equal((await w.list('order'))[0].values.status, 'Sent');
  assert.deepEqual((await w.stock()).at, { Dubai: 2, Sharjah: 7 });
  said = await w.say(`change ${no}: status Sent`);
  assert.match(said.content, /Nothing changed: .* already says that\./, said.content);
  const live = await store.wsList(w.id), ask = id => made.madeProposal(live, { op: 'update', list: 'shop.order', id, fields_json: '{"status":"Cancelled"}' }, {});
  assert.match(ask('ORD-9999').reason, /couldn’t find “ORD-9999”/);
  assert.match(ask('').reason, /which one you mean/);
});

test('an order that left the stock is changed only with a reason, and the history keeps both', async () => {
  const w = await withSara();
  let rec = ok(await w.p('/api/ws/made/r', order(w, { status: 'Sent' }))).record;
  const url = `/api/ws/made/r/${rec.id}`, items = [{ product: w.amber.id, qty: 1 }];
  const asked = await w.p(url, { values: { items }, revision: rec.revision, asks: ['reason'] });
  assert.deepEqual([asked.status, asked.body.ask], [409, 'reason']); assert.match(asked.body.error, /already left your stock\. Why are you changing Items\?/);
  assert.deepEqual((await w.stock()).at, { Dubai: 2, Sharjah: 7 }, 'nothing saved');
  rec = ok(await w.p(url, { values: { items }, revision: rec.revision, asks: ['reason'], reason: 'One was missing' })).record;
  rec = ok(await w.p(url, { values: { status: 'Refused - returned' }, revision: rec.revision, asks: ['reason'] })).record;
  const lines = ok(await w.p(`${url}/story`)).story.items.map(i => i.text);
  assert.ok(lines.includes('Changed by the owner · Items: Amber Night × 2 → Amber Night × 1 · Reason: One was missing'), lines.join('\n'));
  assert.ok(lines.includes('Changed by the owner · Status: Sent → Refused - returned'), 'a new status needs no reason');
  // From chat the same: asked first, saved with the reason, and the waiting card is put away.
  const next = ok(await w.p('/api/ws/made/r', order(w, { status: 'Sent' }))).record, no = next.values.order_no;
  let said = await w.say(`change ${no}: items Amber Night x 1`);
  assert.match(said.content, /Not saved yet: .* already left your stock\. Tell me why/, said.content);
  said = await w.say(`change ${no}: items Amber Night x 1 because one broke`);
  assert.match(said.content, /Saved .*Items Amber Night × 2 → Amber Night × 1/, said.content);
  const waiting = ok(await w.p('/api/assistant')).messages.flatMap(m => m.actions || []).filter(a => a.state === 'new');
  assert.equal(waiting.length, 0, 'no old card can undo it');
});

test('something given free is a row at price 0 and leaves the stock', async () => {
  const { designSpec } = made;
  assert.equal(typeof designSpec, 'function');
  const w = await withSara();
  ok(await w.p('/api/ws/made/r', order(w, { status: 'Sent', items: [{ product: w.amber.id, qty: 1 }, { product: w.amber.id, qty: 1 }] })));
  assert.equal((await w.stock()).at.Dubai, 2, 'every row counts, sold or free');
  assert.match(made.madeAddText(await store.wsList(w.id)), /Something given free .* price 0/);
});

test('the places the owner named are in their list from the start, once', async () => {
  const w = await withSara();
  const recs = await store.wsList(w.id), mod = recs.find(r => r.type === 'made_module' && r.key === 'shop');
  const { cleanBooks } = await import('../server/books.js');
  const fresh = cleanBooks([{ ...mod.spec, _books: [{ key: 'stock', label: 'Stock', item: 'product', place: 'location', places: ['Dubai', 'Sharjah', 'Dubai', 7] }], _rules: [] }]);
  assert.deepEqual(fresh[0].books[0].places, ['Dubai', 'Sharjah']);
  const n = (await w.list('location')).length;
  await store.wsUpdate(w.id, 'made_module', mod.id, { spec: { ...mod.spec, books: mod.spec.books.map(b => ({ ...b, places: ['Dubai', 'Ajman'] })) } }, mod.revision);
  await made.firstPlaces(w.id, ['shop']);
  assert.equal((await w.list('location')).length, n, 'a list with places in it is left alone');
  for (const r of await store.wsList(w.id)) if (r.type === 'made' && r.entity === 'location') await store.wsDelete(w.id, 'made', r.id, r.revision);
  await made.firstPlaces(w.id, ['shop']); await made.firstPlaces(w.id, ['shop']);
  assert.deepEqual((await w.list('location')).map(r => r.values.name).sort(), ['Ajman', 'Dubai']);
});

test('what was added is said in the language of the chat, and no list says orders arrive by themselves', async () => {
  const { langOf, addedWords } = await import('../server/said.js'), { tidySpec } = await import('../server/spec-tidy.js');
  assert.deepEqual(['add an order', 'أضف طلب', 'ഓർഡർ ചേർക്കുക'].map(langOf), ['en', 'ar', 'ml']);
  assert.equal(addedWords('en', 1, 'Orders', 2), 'Added 1 to Orders (2 rows).');
  for (const l of ['ar', 'ml']) assert.doesNotMatch(addedWords(l, 1, 'Orders', 2).replace('Orders', ''), /[a-z]/i);
  const spec = tidySpec({ entities: [{ key: 'order', intro: 'Every order. WhatsApp orders appear here automatically.', empty: 'Add the orders you get on WhatsApp.', fields: [] }] });
  assert.deepEqual([spec.entities[0].intro, spec.entities[0].empty], ['Every order.', 'Add the orders you get on WhatsApp.']);
  assert.equal(tidySpec(spec), spec);
});

test('an import refuses prices below zero or missing, and shows each price that changes', async () => {
  const { planImport } = await import('../server/delivery.js');
  const entity = { key: 'product', base: 'item', title: 'name', plural: 'Products', name: 'Product', fields: [{ key: 'name', label: 'Name', type: 'text', required: true }, { key: 'price', label: 'Price', type: 'money' }] };
  const records = [{ type: 'made', id: 'p1', app: 'shop', entity: 'product', values: { name: 'Amber Night', price: 200 } }];
  const plan = planImport({ entity, appKey: 'shop', rows: [['Name', 'Price'], ['Amber Night', '250'], ['Oud', '-5'], ['Rose', ''], ['Musk', '90']], records, fileHash: 'x' });
  assert.deepEqual(plan.rows.map(r => r.status), ['update', 'invalid', 'invalid', 'new']);
  assert.deepEqual(plan.rows.map(r => r.why), ['', 'Price can’t be below zero. For money or goods that go back, record a return or a refund.', 'Price is empty or not an amount.', '']);
  assert.deepEqual(plan.priceChanges, [{ label: 'Amber Night', text: 'Price 200.00 → 250.00' }]);
});

test('a new list of orders that go out has a delivery date that shows Late; other lists and lists made before do not change', async () => {
  const { withDeliveryDay } = await import('../server/spec-tidy.js');
  const f = (key, label, type, options = []) => ({ key, label, type, required: false, list: true, options });
  const status = f('status', 'Status', 'select', ['New', 'Confirmed', 'Out for delivery', 'Done', 'Cancelled', 'Returned']);
  const order = { key: 'order', name: 'Order', base: 'order', fields: [f('order_no', 'Order no', 'text'), f('order_date', 'Order date', 'date'), status, f('handover', 'Pickup or delivery', 'select', ['Pickup', 'Delivery'])], due: null };
  const spec = { key: 'shop', entities: [order, { key: 'product', name: 'Product', base: 'item', fields: [f('name', 'Name', 'text')] }] };
  const out = withDeliveryDay(spec), e = out.entities[0];
  assert.deepEqual(e.fields.map(x => x.key), ['order_no', 'order_date', 'delivery_date', 'status', 'handover']);
  assert.deepEqual(e.due, { field: 'delivery_date', done: '', done_when: { field: 'status', values: ['Done', 'Cancelled', 'Returned'] }, label: 'Late' });
  assert.equal(made.isOverdue(e.due, { delivery_date: '2026-12-27', status: 'Confirmed' }, '2026-12-28'), true);
  assert.equal(made.isOverdue(e.due, { delivery_date: '2026-12-27', status: 'Done' }, '2026-12-28'), false);
  assert.equal(out.entities[1], spec.entities[1]);
  assert.equal(withDeliveryDay(out), out, 'once');
  assert.equal(withDeliveryDay(spec, spec), spec, 'a list the owner has is left alone');
  const pays = { ...order, due: { field: 'pay_by', done: 'paid', label: 'Overdue' } };
  assert.equal(withDeliveryDay({ entities: [pays] }).entities[0].due, pays.due, 'a due date it has stays');
  const shop = { ...order, fields: [f('order_no', 'Order no', 'text'), f('status', 'Status', 'select', ['New', 'Done'])] };
  assert.equal(withDeliveryDay({ entities: [shop] }).entities[0], shop, 'a sale over the counter needs none');
});

test('a total called Open counts every record that is not finished, in lists made before too', async () => {
  const { tidySpec } = await import('../server/spec-tidy.js');
  const list = (options, tile, base = 'order') => ({ entities: [{ key: 'x', name: 'X', base, fields: [{ key: 'status', label: 'Status', type: 'select', options }], tiles: [{ label: 'Open orders', kind: 'count', where_field: 'status', where_value: options[0], ...tile }] }] });
  const steps = ['New', 'Confirmed', 'Packed', 'Out for delivery', 'Delivered', 'Picked up', 'Cancelled', 'Returned'];
  const fixed = tidySpec(list(steps)), t = fixed.entities[0].tiles[0];
  assert.deepEqual(t, { label: 'Open orders', kind: 'count', where_field: 'status', where_op: 'is_not', where_value: 'Delivered', where_values: ['Delivered', 'Picked up', 'Cancelled', 'Returned'] });
  assert.equal(tidySpec(fixed), fixed, 'the same when read again');
  const values = (options, tile, base) => tidySpec(list(options, tile, base)).entities[0].tiles[0].where_values;
  assert.deepEqual(values(['New', 'Done', 'Cancelled'], { label: 'Not done yet', where_op: 'is_not', where_value: 'Done' }), ['Done', 'Cancelled']);
  assert.deepEqual(values(['Received', 'Paid', 'Packed', 'Delivered']), ['Delivered'], 'a first step or a payment is not the end');
  assert.deepEqual(values(['New', 'Sent', 'Paid']), ['Paid']);
  assert.equal(values(['Open', 'In progress', 'Closed'], { label: 'Open tickets' }), undefined, 'the choice it names');
  assert.equal(values(steps, { label: 'Out for delivery', where_value: 'Out for delivery' }), undefined);
  assert.equal(values(['Draft', 'Sent', 'Paid'], { label: 'Open invoices', where_value: 'Sent' }, 'invoice'), undefined);
});
