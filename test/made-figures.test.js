/* Figures the server works out for the modules Rodo makes (Time House test, 23 Dec 2026): money shown as fact must be
   right. B34 a shipment's charges shared by each row's value; B79 VAT % from the customer's country; B42 a QAR
   invoice takes QAR prices; B68 what a customer owes is the total of their unpaid invoices, never typed.
   Mock AI, in-memory store. */
import { test } from 'node:test';
import assert from 'node:assert/strict';

Object.assign(process.env, {
  AWS_LAMBDA_FUNCTION_NAME: 'baselattice-made-figures-test', AI_MODE: 'mock', TABLE_NAME: '', WORKER_FUNCTION: '', MAIL_FROM: '',
  ADMIN_PASSWORD: 'figures-test-admin-password', SESSION_SECRET: 'f'.repeat(40), PUBLIC_URL: 'http://localhost', GTM_ID: '', META_PIXEL_ID: '',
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
async function workspace(spec) {
  const invite = await store.createInvite({ label: 'Watch Co', max_sessions: 1, budget_usd: null, expires_at: new Date(Date.now() + 864e5).toISOString(), email: `fig${++n}@example.com`, name: 'Owner' });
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
  await store.wsCreate(s.id, { type: 'made_module', key: spec.key, version: 1, spec, decision: { level: 'instant', reasons: [] }, status: 'ACTIVE', data: { status: 'done' }, history: [] });
  return { p, id: s.id };
}
const F = (key, label, type, extra = {}) => ({ key, label, type, required: false, list: true, options: [], ref: '', help: '', number_format: '', number_reset: 'period', fill_from: '', fill_by: '', formula: '', columns: [], rows_from: '', book: '', rollup: '', ...extra });
const C = (key, label, type, extra = {}) => ({ key, label, type, options: [], ref: '', fill_from: '', fill_by: '', formula: '', ...extra });
const E = (key, name, plural, title, fields, extra = {}) => ({ key, base: 'other', role: 'other', name, plural, intro: '', empty: '', add: `Add ${name.toLowerCase()}`, title, contact: '[]', copy_to: '', open: 'page', fields: JSON.stringify(fields),
  period: { on: false, start: '', end: '', soon_days: 14, active: '', soon: '', ended: '' }, due: { on: false, field: '', done: '', label: '' }, document: { on: false, name: '', template: '', color: '' }, tiles: [], ...extra });
const M = (key, name, entities) => made.designSpec({ intro: '', cannot: [], modules: [{ key, name, purpose: 'x', icon: 'box', why: 'x', level_hint: 1, needs: [], books: '[]', rules: '[]', moves: '[]', entities }] }).modules[0];

const wholesale = () => M('wholesale', 'Wholesale', [
  E('product', 'Product', 'Products', 'name', [F('name', 'Name', 'text'), F('price_aed', 'Price AED', 'money'), F('price_qar', 'Price QAR', 'money')]),
  E('customer', 'Customer', 'Customers', 'name', [F('name', 'Name', 'text'), F('country', 'Country', 'select', { options: ['UAE', 'Qatar', 'Other'] }),
    F('vat', 'VAT %', 'number', { formula: 'pick(country, "uae", 5, "Qatar", 0, 5)' }), F('limit', 'Credit limit', 'money'),
    F('owed', 'Owed', 'money', { rollup: { from: 'invoice', via: 'customer', op: 'sum', field: 'total', where_field: 'paid', where_value: 'no', where_op: 'is', date_field: '', period: '' } }),
    F('sales_month', 'Sales this month', 'money', { rollup: { from: 'wholesale.invoice', via: 'customer', op: 'sum', field: 'total', date_field: 'issued', period: 'month' } }),
    F('open', 'Open invoices', 'number', { rollup: { from: 'invoice', via: 'customer', op: 'count', field: '', where_field: 'paid', where_value: 'no' } }),
    F('left', 'Credit left', 'money', { formula: 'limit - owed' })]),
  E('invoice', 'Invoice', 'Invoices', 'number', [F('number', 'Invoice number', 'text'), F('customer', 'Customer', 'ref', { ref: 'customer' }), F('issued', 'Issued', 'date'),
    F('currency', 'Currency', 'select', { options: ['AED', 'QAR'] }), F('paid', 'Paid', 'yesno'),
    F('items', 'Items', 'lines', { list: false, columns: [C('product', 'Product', 'ref', { ref: 'product' }), C('qty', 'Quantity', 'number'),
      C('price', 'Price', 'money', { fill_from: 'product.price_aed', fill_by: { field: 'currency', from: { qar: 'product.price_qar', USD: 'product.price_usd' } } }),
      C('amount', 'Amount', 'money', { formula: 'qty * price' })] }),
    F('total', 'Total', 'money', { formula: 'sum(items.amount)' })]),
]);

test('the design keeps pick with the field’s own choices, and drops one that names a choice it does not offer', () => {
  const spec = wholesale();
  const cust = spec.entities.find(e => e.key === 'customer'), inv = spec.entities.find(e => e.key === 'invoice');
  assert.equal(cust.fields.find(f => f.key === 'vat').formula, 'pick(country, "UAE", 5, "Qatar", 0, 5)', 'choices written as the field offers them');
  assert.deepEqual(inv.fields.find(f => f.key === 'items').columns.find(c => c.key === 'price').fill_by, { field: 'currency', from: { QAR: 'product.price_qar' } }, 'only choices the currency offers');
  assert.deepEqual(cust.fields.find(f => f.key === 'owed').rollup, { from: 'wholesale.invoice', via: 'customer', op: 'sum', field: 'total', where_field: 'paid', where_value: 'no' });
  assert.equal(cust.fields.find(f => f.key === 'open').rollup.op, 'count');
  const bad = M('w2', 'W2', [E('customer', 'Customer', 'Customers', 'name', [F('name', 'Name', 'text'), F('country', 'Country', 'select', { options: ['UAE', 'Qatar'] }), F('vat', 'VAT %', 'number', { formula: 'pick(country, "Oman", 5, 0)' })])]);
  assert.equal(bad.entities[0].fields.find(f => f.key === 'vat').formula, undefined, 'a choice the field does not offer: no formula rather than a wrong VAT');
  const noVia = M('w3', 'W3', [E('customer', 'Customer', 'Customers', 'name', [F('name', 'Name', 'text'), F('owed', 'Owed', 'money', { rollup: { from: 'invoice', via: 'nobody', op: 'sum', field: 'total' } })]),
    E('invoice', 'Invoice', 'Invoices', 'total', [F('total', 'Total', 'money')])]);
  assert.equal(noVia.entities[0].fields.find(f => f.key === 'owed').rollup, undefined, 'a rollup needs a link from those records to this list');
});

test('VAT by country, the price in the invoice’s currency, and what a customer owes, worked out by the server', async () => {
  const { p, id } = await workspace(wholesale());
  const add = async (entity, values) => ok(await p('/api/ws/made/r', { app: 'wholesale', entity, values })).record;
  const watch = await add('product', { name: 'Casio MTP', price_aed: 419, price_qar: 432 });
  const dubai = await add('customer', { name: 'Al Noor', country: 'UAE', limit: 25000 });
  const doha = await add('customer', { name: 'Doha Time', country: 'Qatar', limit: 10000 });
  assert.equal(dubai.values.vat, 5);
  assert.equal(doha.values.vat, 0, 'Qatar: no VAT');
  const today = new Date().toISOString().slice(0, 10);
  const i1 = await add('invoice', { customer: dubai.id, issued: today, currency: 'AED', items: [{ product: watch.id, qty: 2 }] });
  assert.equal(i1.values.items[0].price, 419);
  assert.equal(i1.values.total, 838);
  const i2 = await add('invoice', { customer: doha.id, issued: today, currency: 'QAR', items: [{ product: watch.id, qty: 3 }] });
  assert.equal(i2.values.items[0].price, 432, 'a QAR invoice takes the QAR price');
  await add('invoice', { customer: dubai.id, issued: '2020-01-05', currency: 'AED', paid: true, items: [{ product: watch.id, qty: 1 }] });
  const v = ok(await p('/api/ws/made'));
  const d = v.records.find(r => r.id === dubai.id).values;
  assert.equal(d.owed, 838, 'the unpaid invoice only');
  assert.equal(d.open, 1);
  assert.equal(d.sales_month, 838, 'this month only');
  assert.equal(d.left, 24162, 'credit left follows the invoices, worked out on read');
  // Typed values for a worked-out figure are ignored.
  const changed = ok(await p(`/api/ws/made/r/${dubai.id}`, { values: { owed: 1 }, revision: dubai.revision }));
  assert.notEqual(changed.record.values.owed, 1);
  // Money in two currencies is never added up without a rate.
  await add('invoice', { customer: dubai.id, issued: today, currency: 'QAR', items: [{ product: watch.id, qty: 1 }] });
  const v2 = ok(await p('/api/ws/made'));
  assert.equal(v2.records.find(r => r.id === dubai.id).values.owed, null);
  assert.equal(v2.records.find(r => r.id === doha.id).values.owed, 1296);
  void id;
});

test('a shipment’s charges are shared by each row’s value, and the landed cost includes them (B34)', async () => {
  const spec = M('shipments', 'Shipments', [
    E('product', 'Product', 'Products', 'name', [F('name', 'Name', 'text')]),
    E('shipment', 'Shipment', 'Shipments', 'ref_no', [F('ref_no', 'Shipment number', 'text'), F('rate', 'Yen to AED', 'number'), F('charges', 'Charges AED', 'money'),
      F('items', 'Watches', 'lines', { list: false, columns: [C('product', 'Product', 'ref', { ref: 'product' }), C('qty', 'Quantity', 'number'), C('cost_jpy', 'Unit cost JPY', 'money'),
        C('value', 'Value AED', 'money', { formula: 'qty * cost_jpy * rate' }), C('share', 'Charges share AED', 'money', { formula: 'charges * value / goods' }),
        C('landed', 'Landed AED', 'money', { formula: 'value + share' }), C('unit_landed', 'Landed per watch AED', 'money', { formula: 'landed / qty' })] }),
      F('goods', 'Goods value AED', 'money', { formula: 'sum(items.value)' }), F('landed_total', 'Landed cost AED', 'money', { formula: 'sum(items.landed)' })]),
  ]);
  const cols = spec.entities[1].fields.find(f => f.key === 'items').columns;
  assert.equal(cols.find(c => c.key === 'share').formula, 'charges * value / goods', 'a row may use the record’s worked-out goods value');
  const { p } = await workspace(spec);
  const a = ok(await p('/api/ws/made/r', { app: 'shipments', entity: 'product', values: { name: 'Casio MTP-1375D' } })).record;
  const b = ok(await p('/api/ws/made/r', { app: 'shipments', entity: 'product', values: { name: 'G-Shock' } })).record;
  const s = ok(await p('/api/ws/made/r', { app: 'shipments', entity: 'shipment', values: { ref_no: 'LC-2611-01', rate: 0.025, charges: 1000,
    items: [{ product: a.id, qty: 10, cost_jpy: 12000 }, { product: b.id, qty: 5, cost_jpy: 24000 }] } })).record;
  assert.equal(s.values.goods, 6000);
  assert.deepEqual(s.values.items.map(r => [r.value, r.share, r.landed, r.unit_landed]), [[3000, 500, 3500, 350], [3000, 500, 3500, 700]]);
  assert.equal(s.values.landed_total, 7000, 'goods 6,000 + charges 1,000');
  // A record figure that adds up a row which uses record figures would go round in a circle: refused.
  const circle = M('c', 'C', [E('s', 'S', 'Ss', 'n', [F('n', 'N', 'text'), F('charges', 'Charges', 'money'),
    F('items', 'Items', 'lines', { list: false, columns: [C('value', 'Value', 'money'), C('share', 'Share', 'money', { formula: 'charges * value / shares' })] }),
    F('shares', 'Shares', 'money', { formula: 'sum(items.share)' })])]);
  assert.equal(circle.entities[0].fields.find(f => f.key === 'items').columns.find(c => c.key === 'share').formula, undefined);
});
