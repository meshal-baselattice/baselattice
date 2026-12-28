/* Who uses each of Rodo's modules, and what each teammate role sees in them (Time House test, 24 Dec 2026).
   B82: a Store teammate saw every module, cost prices and wholesale prices included, and could edit them. Now the owner
   picks the roles of each module; Sales never gets cost or profit, Store no prices or money; what is hidden is never sent
   and never set. B93: an issued invoice is locked for teammates. B97: a list's numbers are unique and given once.
   B92: a save that takes stock below zero asks first. B79/B64/B99: Rodo says what a change leaves empty, and a change
   that is not what the agreed card said waits for the owner. Mock AI, in-memory store. */
import { test } from 'node:test';
import assert from 'node:assert/strict';

Object.assign(process.env, {
  AWS_LAMBDA_FUNCTION_NAME: 'baselattice-access-test', AI_MODE: 'mock', TABLE_NAME: '', WORKER_FUNCTION: '', MAIL_FROM: '',
  ADMIN_PASSWORD: 'access-test-admin-password', SESSION_SECRET: 'k'.repeat(40), PUBLIC_URL: 'http://localhost', GTM_ID: '', META_PIXEL_ID: '',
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
const F = (key, label, type, extra = {}) => ({ key, label, type, required: false, list: true, options: [], ref: '', help: '', number_format: '', number_reset: 'period', fill_from: '', fill_by: '', formula: '', columns: [], rows_from: '', book: '', rollup: '', private: '', ...extra });
const C = (key, label, type, extra = {}) => ({ key, label, type, options: [], ref: '', fill_from: '', fill_by: '', formula: '', private: '', ...extra });
const E = (key, base, role, name, plural, title, fields, extra = {}) => ({ key, base, role, name, plural, intro: '', empty: '', add: `Add ${name.toLowerCase()}`, title, contact: '[]', copy_to: '', open: 'page', lock: '', fields: JSON.stringify(fields),
  period: { on: false, start: '', end: '', soon_days: 14, active: '', soon: '', ended: '' }, due: { on: false, field: '', done: '', label: '' }, document: { on: false, name: '', template: '', color: '' }, tiles: [], ...extra });
const M = (key, name, roles, entities, extra = {}) => ({ key, name, purpose: 'x', icon: 'box', why: 'x', level_hint: 1, needs: [], books: '[]', rules: '[]', moves: '[]', roles, entities, ...extra });

/* A watch shop: products with price and cost, invoices that take stock and lock once issued, the owner's own people list
   (salaries) that invoices link to, and purchases for Store and Accounts only. */
function design() {
  return made.designSpec({ intro: '', cannot: [], modules: [
    M('people', 'People', [], [E('seller', 'party', 'other', 'Salesperson', 'Salespeople', 'name', [F('name', 'Name', 'text', { required: true }), F('salary', 'Salary AED', 'money')])]),
    M('shop', 'Shop', ['sales', 'store', 'accounts'], [
      E('product', 'item', 'product', 'Product', 'Products', 'name', [F('name', 'Name', 'text', { required: true }), F('price', 'Price AED', 'money'), F('cost', 'Cost price AED', 'money', { required: true }),
        F('margin', 'Margin AED', 'money', { formula: 'price - cost' }), F('on_hand', 'On hand', 'number', { book: 'stock:on_hand' })]),
      E('place', 'place', 'warehouse', 'Place', 'Places', 'name', [F('name', 'Name', 'text')]),
      E('invoice', 'invoice', 'out', 'Invoice', 'Invoices', 'number', [F('number', 'Invoice number', 'text'), F('customer', 'Customer', 'text'), F('seller', 'Salesperson', 'ref', { ref: 'people.seller' }),
        F('status', 'Status', 'select', { options: ['Draft', 'Issued', 'Paid'] }), F('paid', 'Paid', 'yesno'), F('place', 'From', 'ref', { ref: 'place' }),
        F('items', 'Items', 'lines', { list: false, columns: [C('product', 'Product', 'ref', { ref: 'product' }), C('qty', 'Quantity', 'number'), C('price', 'Price', 'money', { fill_from: 'product.price' }),
          C('unit_cost', 'Unit cost', 'money', { fill_from: 'product.cost' }), C('amount', 'Amount', 'money', { formula: 'qty * price' }), C('gain', 'Gain', 'money', { formula: 'amount - qty * unit_cost' })] }),
        F('total', 'Total', 'money', { formula: 'sum(items.amount)' }), F('gain_total', 'Gain total', 'money', { formula: 'sum(items.gain)' })],
      { lock: JSON.stringify({ field: 'status', values: ['issued', 'Paid'], open: ['paid', 'nothing'] }),
        tiles: [{ label: 'Invoiced', kind: 'sum', field: 'total', where_field: '', where_op: 'is', where_value: '' }, { label: 'Gain', kind: 'sum', field: 'gain_total', where_field: '', where_op: 'is', where_value: '' }, { label: 'Invoices', kind: 'count', field: '', where_field: '', where_op: 'is', where_value: '' }],
        document: { on: true, name: 'Invoice', template: '# Invoice\nNumber: {{number}}\n{{items}}\nTotal: {{total}}\nGain: {{gain_total}}\nCost of the first: {{items.unit_cost}}', color: '' } }),
      E('adjust', 'other', 'other', 'Stock count', 'Stock counts', 'note', [F('note', 'Note', 'text'), F('product', 'Product', 'ref', { ref: 'product' }), F('place', 'Place', 'ref', { ref: 'place' }), F('qty', 'Quantity', 'number')]),
    ], { books: JSON.stringify([{ key: 'stock', label: 'Stock', item: 'product', place: 'place' }]),
      rules: JSON.stringify([{ entity: 'adjust', book: 'stock', kind: 'on_hand', sign: 'add', item: 'product', qty: 'qty', place: 'place', when_field: '', when_values: [], label: 'Counted' },
        { entity: 'invoice', book: 'stock', kind: 'on_hand', sign: 'remove', item: 'items.product', qty: 'items.qty', place: 'place', when_field: 'status', when_values: ['Issued', 'Paid'], label: 'Sold' }]) }),
    M('buying', 'Buying', ['store', 'accounts'], [E('purchase', 'order', 'purchase', 'Purchase', 'Purchases', 'note', [F('note', 'Note', 'text'), F('amount', 'Amount AED', 'money')])]),
  ] });
}

async function workspace() {
  const invite = await store.createInvite({ label: 'Watch Co', max_sessions: 1, budget_usd: null, expires_at: new Date(Date.now() + 864e5).toISOString(), email: `k${++n}@example.com`, name: 'Owner' });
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
  for (const spec of design().modules) await store.wsCreate(s.id, { type: 'made_module', key: spec.key, version: 1, spec, decision: { level: 'instant', reasons: [] }, status: 'ACTIVE', data: { status: 'done' }, history: [] });
  const add = async (app, entity, values) => ok(await p('/api/ws/made/r', { app, entity, values })).record;
  const watch = await add('shop', 'product', { name: 'Kenneth Scott', price: 100, cost: 60 });
  const store1 = await add('shop', 'place', { name: 'Karama' });
  const rashid = await add('people', 'seller', { name: 'Rashid', salary: 9000 });
  await add('shop', 'adjust', { note: 'Opening', product: watch.id, place: store1.id, qty: 1 });
  await add('buying', 'purchase', { note: 'From Japan', amount: 4000 });
  return { p, id: s.id, watch, store1, rashid };
}
async function joinAs(p, name, role) {
  const member = ok(await p('/api/ws/r/member', { name, role })).record;
  const inv = ok(await p('/api/pilot/team/invites', { memberId: member.id, role }));
  const s = client();
  ok(await s('/api/pilot/staff/join', { code: inv.code, email: `${role}${++n}@example.com`, password: 'a long staff phrase', agree: true }));
  return s;
}

test('what each role is never given: cost and what follows from it for Sales, every amount for Store', () => {
  const spec = design();
  const specs = spec.modules;
  const shop = specs.find(m => m.key === 'shop');
  assert.deepEqual(shop.roles, ['sales', 'store', 'accounts']);
  assert.deepEqual(specs.find(m => m.key === 'people').roles, [], 'only the owner');
  const invoice = shop.entities.find(e => e.key === 'invoice');
  assert.deepEqual(invoice.lock, { field: 'status', values: ['Issued', 'Paid'], open: ['paid'] }, 'final states as the field offers them; open fields that exist');
  const sales = made.roleLens('sales', specs), storeLens = made.roleLens('store', specs), accounts = made.roleLens('accounts', specs);
  const keys = h => [[...h.fields].sort(), Object.fromEntries([...h.columns].map(([k, v]) => [k, [...v].sort()]))];
  assert.deepEqual(keys(sales.hidden('shop', 'product')), [['cost', 'margin'], {}], 'a cost by its label, and the margin worked out from it');
  assert.deepEqual(keys(sales.hidden('shop', 'invoice')), [['gain_total'], { items: ['gain', 'unit_cost'] }], 'a copy of a hidden cost, and the figures that use it');
  assert.deepEqual(keys(storeLens.hidden('shop', 'product')), [['cost', 'margin', 'price'], {}]);
  assert.deepEqual(keys(storeLens.hidden('shop', 'invoice')), [['gain_total', 'total'], { items: ['amount', 'gain', 'price', 'unit_cost'] }], 'no prices or money at all');
  assert.deepEqual(keys(accounts.hidden('shop', 'invoice')), [[], {}], 'Accounts sees every figure');
  // The list as Sales gets it: no hidden column, tile, document line or open field.
  const seen = sales.entity('shop', invoice);
  assert.deepEqual(seen.fields.find(f => f.key === 'items').columns.map(c => c.key), ['product', 'qty', 'price', 'amount']);
  assert.deepEqual(seen.tiles.map(t => t.label), ['Invoiced', 'Invoices']);
  assert.equal(seen.document.template, '# Invoice\nNumber: {{number}}\n{{items}}\nTotal: {{total}}');
  assert.equal(storeLens.entity('shop', invoice).document.template, '# Invoice\nNumber: {{number}}\n{{items}}');
  assert.equal(made.roleLens('owner', specs).entity('shop', invoice), invoice, 'the owner gets the list as it is');
});

test('teammates get only their modules, never what their role may not see, and cannot set it either', async () => {
  const { p, id, watch, store1, rashid } = await workspace();
  await store.wsSaveProfile(id, { coreOnly: true });
  const sales = await joinAs(p, 'Sana', 'sales'), storeS = await joinAs(p, 'Rashid', 'store'), acc = await joinAs(p, 'Amal', 'accounts');

  // The Team screen names what each role really gets in this workspace.
  const roles = ok(await p('/api/pilot/team')).roles;
  assert.equal(roles.sales.summary, 'Shop and tasks. No cost prices or profit.');
  assert.equal(roles.store.summary, 'Shop, Buying and tasks. No prices or money.');
  assert.equal(ok(await sales('/api/pilot/staff/me')).staff.roleSummary, roles.sales.summary);

  // B07: a new workspace has nothing left to do before Rodo makes modules: no "Start the interview" step.
  assert.deepEqual(ok(await p('/api/ws/made')).steps, { business: true, interview: 'done', agreed: true });
  const view = ok(await sales('/api/ws/made'));
  assert.deepEqual(view.modules.filter(m => !m.linked).map(m => m.key), ['shop'], 'not the owner’s People, not Buying');
  const stub = view.modules.find(m => m.linked);
  assert.deepEqual([stub.key, stub.spec.entities[0].fields.map(f => f.key)], ['people', ['name']], 'the salespeople to choose from, by name only');
  assert.deepEqual(view.records.find(r => r.id === rashid.id).values, { name: 'Rashid' }, 'never their salary');
  const product = view.records.find(r => r.id === watch.id);
  assert.equal(product.values.price, 100);
  assert.ok(!('cost' in product.values) && !('margin' in product.values), JSON.stringify(product.values));
  assert.equal(product.values.on_hand, 1, 'stock figures are for everyone');
  const shopSpec = view.modules.find(m => m.key === 'shop').spec;
  assert.ok(!shopSpec.entities.find(e => e.key === 'product').fields.some(f => f.key === 'cost'));
  const sv = ok(await storeS('/api/ws/made'));
  assert.deepEqual(sv.modules.filter(m => !m.linked).map(m => m.key).sort(), ['buying', 'shop']);
  assert.deepEqual(Object.keys(sv.records.find(r => r.id === watch.id).values).sort(), ['name', 'on_hand']);
  assert.ok(!('amount' in sv.records.find(r => r.app === 'buying').values), 'Store sees a purchase, not its amount');
  assert.equal(ok(await acc('/api/ws/made')).records.find(r => r.id === watch.id).values.cost, 60, 'Accounts sees the cost');
  assert.ok(!(ok(await sales('/api/ws')).records || []).some(r => r.type === 'made'), 'never through the workspace list');
  assert.equal((await sales(`/api/ws/made/r/${rashid.id}/story`)).status, 404, 'a record of a module they do not use is not theirs');
  assert.equal((await sales('/api/ws/made/r', { app: 'buying', entity: 'purchase', values: { note: 'x' } })).status, 404);

  // A product added by Sales: the cost (required) is not asked of them, and they cannot set it.
  assert.equal((await sales('/api/ws/made/r', { app: 'shop', entity: 'product', values: { name: 'Aviator', price: 80, cost: 1 } })).status, 403);
  const aviator = ok(await sales('/api/ws/made/r', { app: 'shop', entity: 'product', values: { name: 'Aviator', price: 80 } })).record;
  assert.ok(!('cost' in aviator.values));

  // An invoice by Sales: the hidden cost is copied and worked out by the server, and never comes back to them.
  const body = { app: 'shop', entity: 'invoice', values: { customer: 'Doha Watches', seller: rashid.id, status: 'Issued', place: store1.id, items: [{ product: watch.id, qty: 2 }] } };
  const asked = await sales('/api/ws/made/r', body);
  assert.equal(asked.status, 409, 'two asked, one in stock: asked first (B92)');
  assert.equal(asked.body.ask, 'below_zero');
  assert.equal(asked.body.error, 'Not enough stock. Kenneth Scott has 1 available in Karama and this needs 2. Nothing was saved. Change the quantity or the place, or keep it as a back-order that waits for stock. Save it as a back-order?');
  assert.deepEqual(asked.body.short.map(s => [s.item_name, s.place_name, s.available, s.after]), [['Kenneth Scott', 'Karama', 1, -1]]);
  const computed = ok(await sales('/api/ws/made/compute', body));
  assert.deepEqual(computed.values.items, [{ product: watch.id, qty: 2, price: 100, amount: 200 }], 'the form’s live figures without the hidden ones');
  assert.equal(computed.short[0].after, -1, 'the form can say it before Save');
  const inv = ok(await sales('/api/ws/made/r', { ...body, below_zero: 'ok' })).record;
  assert.deepEqual(inv.values.items, [{ product: watch.id, qty: 2, price: 100, amount: 200 }]);
  assert.equal(inv.values.gain_total, undefined);
  assert.match(inv.values.number, /\d$/, 'numbered by the list');
  const stored = (await store.wsList(id)).find(r => r.id === inv.id);
  assert.deepEqual([stored.values.items[0].unit_cost, stored.values.items[0].gain, stored.values.gain_total], [60, 80, 80], 'worked out in full on the server');
  assert.equal(ok(await p('/api/ws/made')).records.find(r => r.id === watch.id).values.on_hand, 1, 'a back-order takes nothing: stock never goes below zero');

  // Issued: locked for teammates (B93). They may mark it paid and move it on to Paid; nothing else.
  const tryIt = async (values, rev) => sales(`/api/ws/made/r/${inv.id}`, { values, revision: rev });
  let rec = stored;
  const qty = await tryIt({ items: [{ product: watch.id, qty: 3 }] }, rec.revision);
  assert.equal(qty.status, 403);
  assert.equal(qty.body.error, 'This invoice is Issued, so only the owner can change Items now.');
  assert.equal((await tryIt({ number: 'X-1' }, rec.revision)).body.error, 'Invoice number is given by the list. Ask the owner if it must change.', 'B97');
  rec = ok(await tryIt({ ...inv.values, paid: true }, rec.revision)).record;
  assert.equal(rec.values.paid, true, 'an app that sends every field unchanged, with the open one changed');
  rec = ok(await tryIt({ status: 'Paid' }, rec.revision)).record;
  assert.equal((await tryIt({ status: 'Draft' }, rec.revision)).status, 403, 'never back out of a final state');
  assert.equal((await tryIt({ items: [{ product: watch.id, qty: 2, unit_cost: 1 }] }, rec.revision)).status, 403, 'a hidden column is never set');
  // The owner can still correct it; it goes on waiting for stock.
  rec = ok(await p(`/api/ws/made/r/${inv.id}`, { values: { items: [{ product: watch.id, qty: 3 }] }, revision: rec.revision })).record;
  assert.equal((await store.wsList(id)).find(r => r.id === inv.id).back_order.short[0].needs, 3);
  assert.equal(rec.values.total, 300);

  // A draft edited by Sales keeps the cost the owner typed on its row (hidden from Sales).
  const draft = ok(await p('/api/ws/made/r', { app: 'shop', entity: 'invoice', values: { customer: 'Mall', status: 'Draft', place: store1.id, items: [{ product: watch.id, qty: 1, unit_cost: 55 }] } })).record;
  const edited = ok(await sales(`/api/ws/made/r/${draft.id}`, { values: { items: [{ product: watch.id, qty: 4 }] }, revision: draft.revision })).record;
  assert.deepEqual(edited.values.items, [{ product: watch.id, qty: 4, price: 100, amount: 400 }]);
  assert.equal((await store.wsList(id)).find(r => r.id === draft.id).values.items[0].unit_cost, 55, 'never emptied by a teammate’s save');

  // B97: a number another invoice has is refused, for the owner too.
  const dup = await p('/api/ws/made/r', { app: 'shop', entity: 'invoice', values: { number: inv.values.number.toLowerCase(), customer: 'X', status: 'Draft' } });
  assert.equal(dup.status, 409);
  assert.equal(dup.body.error, `${inv.values.number.toLowerCase()} is already used by another invoice. Leave Invoice number empty to get the next one.`);

  // The owner picks who uses a module; Sales then loses it at once.
  const owner = ok(await p('/api/ws/made/m/shop/access', { roles: ['store', 'accounts'] }));
  assert.deepEqual(owner.modules.find(m => m.key === 'shop').access, { roles: ['store', 'accounts'], chosen: true });
  assert.equal(owner.roleWords.member, 'App teammates');
  // Hanan (24 Dec 2026): the owner is told who now sees no module, by name and role.
  const sana = owner.team.find(t => t.name === 'Sana');
  assert.deepEqual([sana.role, sana.joined, sana.modules], ['sales', true, 0], JSON.stringify(owner.team));
  assert.ok(owner.team.find(t => t.name === 'Amal').modules >= 1);
  assert.equal(ok(await sales('/api/ws/made')).team, undefined, 'a teammate is never given the team list');
  assert.ok(!ok(await sales('/api/ws/made')).modules.some(m => m.key === 'shop'));
  assert.equal((await sales(`/api/ws/made/r/${draft.id}`, { values: { customer: 'Y' }, revision: edited.revision })).status, 404);
  assert.equal((await sales('/api/ws/made/m/shop/access', { roles: ['sales'] })).status, 403, 'only the owner decides');
  assert.equal((await p('/api/ws/made/m/shop/access', { roles: 'everyone' })).status, 400);
});

test('a teammate’s BaseLattice is given only what their role sees, and saves only that', async () => {
  const { id, watch } = await workspace();
  const records = await store.wsList(id);
  const seen = made.forTeammate(records, 'sales');
  assert.deepEqual(seen.modules.map(m => m.key), ['shop']);
  assert.ok(!seen.modules[0].spec.entities.find(e => e.key === 'product').fields.some(f => f.key === 'cost'));
  assert.ok(!('cost' in seen.record(records.find(r => r.id === watch.id)).values));
  const out = await made.addMadeRecords(id, [{ app: 'shop', entity: 'product', values: { name: 'Pilot', price: 50, cost: 2 } }, { app: 'people', entity: 'seller', values: { name: 'Sneaky' } }], { role: 'sales' });
  assert.equal(out.added.length, 1);
  assert.deepEqual(out.errors, ['That module is not on.']);
  const pilot = (await store.wsList(id)).find(r => r.id === out.added[0].id);
  assert.equal(pilot.values.cost ?? null, null, 'the cost BaseLattice was told is never set by a teammate’s BaseLattice');
});

test('a change says how many saved records a new field leaves empty (B79)', async () => {
  const { id } = await workspace();
  const records = await store.wsList(id);
  const shop = records.find(r => r.type === 'made_module' && r.key === 'shop').spec;
  const next = { ...shop, entities: shop.entities.map(e => (e.key !== 'product' ? e : { ...e, fields: [...e.fields, { key: 'country', label: 'Country', type: 'select', options: ['UAE', 'Qatar'], required: false, list: false, ref: '', help: '' }, { key: 'vat', label: 'VAT %', type: 'number', formula: 'pick(country, "UAE", 5, "Qatar", 0, 5)', required: false, list: false, options: [], ref: '', help: '' }] })) };
  const said = made.specChanges(shop, next, records);
  assert.ok(said.includes('Products: new field “Country”; 1 saved product doesn’t have it yet'), JSON.stringify(said));
  assert.ok(said.includes('Products: new field “VAT %”'), 'a worked-out field is never empty');
});

test('what the agreed card promised and the build lacks is found, and only that (B64, B99, B42)', () => {
  const spec = { entities: [{ key: 'item', fields: [{ key: 'category', label: 'Category', type: 'select', options: ['Analog watch', 'Smart watch', 'Accessories'] }, { key: 'currency', label: 'Currency', type: 'select', options: ['AED', 'QAR', 'USD'] }] },
    { key: 'repair', fields: [{ key: 'status', label: 'Status', type: 'select', options: ['Received', 'Checking', 'Ready'] }] }] };
  const b99 = 'Change Category. Remove the options Men, Women, Unisex and Kids. New options: Watches, Smart watch, Sunglasses, Bags and luggage, Accessories. Move all 102 existing items to Watches.';
  assert.deepEqual(made.cardGaps(b99, [spec], []), [{ kind: 'choice', what: 'Watches' }, { kind: 'choice', what: 'Sunglasses' }, { kind: 'choice', what: 'Bags and luggage' }, { kind: 'move', what: 'Watches' }]);
  assert.equal(made.gapWords(made.cardGaps(b99, [spec], [])), 'Watches, Sunglasses and Bags and luggage are not choices; the saved values were not moved to Watches');
  assert.deepEqual(made.cardGaps('Repairs: the statuses would be Received, With supplier, Ready, Collected.', [spec]).map(g => g.what), ['With supplier', 'Collected']);
  assert.deepEqual(made.cardGaps('I’ll add a Currency choice to invoices. I also added a Rate to AED field.', [spec]), [{ kind: 'field', what: 'Rate to AED' }]);
  assert.deepEqual(made.cardGaps('Orders move to Shipped when sent. Statuses for each step of a repair.', [spec]), [], 'a step of the work and a sentence are not promises');
  assert.deepEqual(made.cardGaps('Move all items to Smart watch.', [spec], [{ entity: 'item', field: 'category', from: 'Men', to: 'Smart watch' }]), []);
});

test('stock below zero: block refuses, allow says nothing, and BaseLattice’s saves say it (B92)', async () => {
  const { id, watch, store1 } = await workspace();
  const records = await store.wsList(id);
  const shop = records.find(r => r.type === 'made_module' && r.key === 'shop');
  const rule = shop.spec.rules.find(r => r.entity === 'invoice');
  assert.equal(rule.below_zero, undefined, 'warn is the default and is not stored');
  const sale = { type: 'made', id: '(new)', app: 'shop', entity: 'invoice', values: { status: 'Issued', place: store1.id, items: [{ product: watch.id, qty: 3 }] } };
  const { shortages } = await import('../server/books.js');
  const specs = [shop.spec];
  assert.deepEqual(shortages(records, specs, sale).map(s => [s.before, s.after, s.mode]), [[1, -2, 'warn']]);
  assert.deepEqual(shortages(records, [{ ...shop.spec, rules: shop.spec.rules.map(r => ({ ...r, below_zero: 'allow' })) }], sale), []);
  assert.deepEqual(shortages(records, specs, { ...sale, values: { ...sale.values, status: 'Draft' } }), [], 'a draft takes nothing');
  const out = await made.addMadeRecords(id, [{ app: 'shop', entity: 'invoice', values: sale.values }]);
  assert.equal(out.added.length, 1);
  assert.deepEqual(out.notes, ['Kept as a back-order that waits for stock: Kenneth Scott has 1 in Karama, needs 3.']);
  await store.wsUpdate(id, 'made_module', shop.id, { spec: { ...shop.spec, rules: shop.spec.rules.map(r => ({ ...r, below_zero: 'block' })) } }, shop.revision);
  const blocked = await made.addMadeRecords(id, [{ app: 'shop', entity: 'invoice', values: sale.values }]);
  assert.deepEqual([blocked.added.length, blocked.errors], [0, ['Not enough stock. Kenneth Scott has 1 available in Karama and this needs 3. Nothing was saved. Change the quantity or the place, or add the stock first.']]);
});

test('a change that is not what the agreed card said waits for the owner, and BaseLattice says why (B99)', async () => {
  const { p, id } = await workspace();
  await store.wsCreate(id, { type: 'requirement', kind: 'module', title: 'Product certificates', details: 'Add a PDF certificate to products. New options: Watches, Sunglasses.', module: '', status: 'agreed', source: 'rodo' });
  ok(await p('/api/ws/made/design', { change: 'Build what I just agreed: Product certificates' }));
  const shop = ok(await p('/api/ws/made')).modules.find(m => m.key === 'shop');
  assert.equal(shop.next?.differs, 'Watches and Sunglasses are not choices');
  assert.ok(!shop.spec.entities.find(e => e.key === 'product').fields.some(f => f.key === 'certificate'), 'the live version keeps working');
  const said = (await store.assistantMessages(id)).map(m => m.content).join('\n');
  assert.match(said, /Shop: version 2 waits for you in Modules, because it is not what the card said: Watches and Sunglasses are not choices\./);
  const after = ok(await p(`/api/ws/made/m/shop/${shop.next.level === 'test' ? 'approve-update' : 'apply-update'}`, {}));
  assert.ok(after.modules.find(m => m.key === 'shop').spec.entities.find(e => e.key === 'product').fields.some(f => f.key === 'certificate'), 'the owner can still use it');
});

test('B116: tapping Add agrees a card BaseLattice marked "proposed", and the build reads that card, not only its name', async () => {
  const { cleanActions } = await import('../server/assistant.js');
  const card = (title, details, status) => ({ op: 'add', type: 'requirement', id: '', summary: title, fields_json: JSON.stringify({ kind: 'module', title, details, status }) });
  assert.equal(cleanActions([card('Make Consignment stock', 'Fields: Model, Serial number.', 'proposed')], [])[0].fields.status, 'agreed', 'a new card is agreed once added');
  assert.equal(cleanActions([card('Make Consignment stock', 'Later.', 'deferred')], [])[0].fields.status, 'deferred', 'a card for later stays for later');
  // A card that waited in chat from before the fix still says "proposed"; Add saves it agreed.
  const { p, id } = await workspace();
  const waiting = cleanActions([card('Product certificates', 'Add a PDF certificate to products. New options: Watches, Sunglasses.', 'agreed')], [])[0];
  const key = await store.addAssistantMessage(id, { role: 'assistant', content: 'Here is the card.', actions: [{ ...waiting, fields: { ...waiting.fields, status: 'proposed' } }] });
  assert.equal(ok(await p('/api/assistant/action', { key, index: 0, action: 'apply' })).record.status, 'agreed');
  // One already saved as "proposed" (Time House, 24 Dec) is still the card the build reads: its choices are checked.
  const old = (await store.wsList(id)).find(r => r.type === 'requirement');
  await store.wsUpdate(id, 'requirement', old.id, { status: 'proposed' }, old.revision);
  ok(await p('/api/ws/made/design', { change: 'Build what I just agreed: Product certificates' }));
  assert.equal(ok(await p('/api/ws/made')).modules.find(m => m.key === 'shop').next?.differs, 'Watches and Sunglasses are not choices', 'the card was read');
});

test('B116: a note the interview proposed is not a card the owner agreed', async () => {
  const { p, id } = await workspace();
  await store.wsCreate(id, { type: 'requirement', kind: 'module', title: 'Product certificates', details: 'New options: Watches, Sunglasses.', module: '', status: 'proposed', source: 'interview' });
  ok(await p('/api/ws/made/design', { change: 'Build what I just agreed: Product certificates' }));
  assert.ok(!ok(await p('/api/ws/made')).modules.find(m => m.key === 'shop').next?.differs, 'no card to check against');
});

test('B120: a module made again after being removed is the one found, never the removed copy', async () => {
  const { p, id } = await workspace();
  const live = (await store.wsList(id)).find(r => r.type === 'made_module' && r.key === 'shop');
  // The removed copy is older, so it comes first in the workspace's records.
  await store.wsCreate(id, { id: '0000removed', type: 'made_module', key: 'shop', version: 1, spec: live.spec, decision: { level: 'instant', reasons: [] }, status: 'RETIRED', history: [] });
  ok(await p('/api/ws/made/m/shop/access', { roles: ['sales'] }));
  const both = (await store.wsList(id)).filter(r => r.type === 'made_module' && r.key === 'shop');
  assert.deepEqual(both.map(r => [r.status, r.access?.roles || null]), [['RETIRED', null], ['ACTIVE', ['sales']]]);
  // A change makes the module's next version, not a second module.
  ok(await p('/api/ws/made/design', { change: 'add a PDF certificate to products' }));
  assert.equal((await store.wsList(id)).filter(r => r.type === 'made_module' && r.key === 'shop').length, 2);
});

test('B121: Add on a module made again starts the module in use fresh, not the removed copy', async () => {
  const { p, id } = await workspace();
  const live = (await store.wsList(id)).find(r => r.type === 'made_module' && r.key === 'buying');
  await store.wsUpdate(id, 'made_module', live.id, { data: { status: 'needed' } }, live.revision);
  await store.wsCreate(id, { id: '0000removed', type: 'made_module', key: 'buying', version: 1, spec: live.spec, decision: { level: 'instant', reasons: [] }, status: 'RETIRED', data: { status: 'needed' }, history: [] });
  // Until its data is set up, the module's form cannot open.
  assert.equal((await p('/api/ws/made/compute', { app: 'buying', entity: 'purchase', values: {}, fresh: true })).status, 404);
  ok(await p('/api/ws/data/setup/buying', { mode: 'fresh' }));
  const both = (await store.wsList(id)).filter(r => r.type === 'made_module' && r.key === 'buying');
  assert.deepEqual(both.map(r => [r.status, r.data?.status]), [['RETIRED', 'needed'], ['ACTIVE', 'fresh']]);
  ok(await p('/api/ws/made/compute', { app: 'buying', entity: 'purchase', values: {}, fresh: true }));
});

test('B117: Done names a module made again once, and a list named like its module once', async () => {
  const { p, id } = await workspace();
  await store.wsCreate(id, { id: '0000shopping', type: 'made_module', key: 'shopping', version: 1, spec: { key: 'shopping', name: 'Shopping', entities: [] }, decision: { level: 'instant', reasons: [] }, status: 'RETIRED', history: [] });
  ok(await p('/api/ws/made/design', { change: 'Make a shopping list module' }));
  let said = (await store.assistantMessages(id)).map(m => m.content).join('\n');
  assert.equal(said.split('Shopping is new and').length, 2, said);
  assert.doesNotMatch(said, /being prepared/);
  // The shop module named like its product list: "Products: new field …", never "Products: Products: …".
  const shop = (await store.wsList(id)).find(r => r.type === 'made_module' && r.key === 'shop');
  await store.wsUpdate(id, 'made_module', shop.id, { spec: { ...shop.spec, name: 'Products' } }, shop.revision);
  ok(await p('/api/ws/made/design', { change: 'add a PDF certificate to products' }));
  said = (await store.assistantMessages(id)).map(m => m.content).join('\n');
  assert.match(said, /Products: [^\n]*new field “Certificate”/);
  assert.doesNotMatch(said, /Products: Products:/);
});
