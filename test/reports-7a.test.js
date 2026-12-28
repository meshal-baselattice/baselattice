/* SPEC 7a (Time House B106, B108, 24 Dec 2026): reports on Rodo's modules. A module comes with its reports; totals are
   never added across currencies; a report can count the rows of an invoice; worked-out figures (a book's stock, a
   formula on it) are read as the list shows them; periods are said in words; a report exports for Excel and can be sent
   by itself; teammates see only what their role may; Rodo proposes a report card in chat; reminders repeat.
   Mock AI, in-memory store. */
import { test } from 'node:test';
import assert from 'node:assert/strict';

Object.assign(process.env, {
  AWS_LAMBDA_FUNCTION_NAME: 'baselattice-reports-test', AI_MODE: 'mock', TABLE_NAME: '', WORKER_FUNCTION: '', MAIL_FROM: '',
  ADMIN_PASSWORD: 'reports-test-admin-password', SESSION_SECRET: 'r'.repeat(40), PUBLIC_URL: 'http://localhost', GTM_ID: '', META_PIXEL_ID: '',
  ASSISTANT_CREDITS: '20',
});
const { app } = await import('../server/app.js');
(await import('../server/open-workspace.js')).straight.on = false;
const store = await import('../server/store.js');
const made = await import('../server/made.js');
const reports = await import('../server/reports.js');
const assistant = await import('../server/assistant.js');
const { nextReminderAt } = await import('../server/workspace.js');
const server = app.listen(0, '127.0.0.1');
await new Promise(resolve => server.once('listening', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
test.after(() => server.close());

let n = 0;
function client(jar = {}) {
  const ip = `203.0.113.${60 + ++n}`;
  return async (path, body, { raw = false } = {}) => {
    const r = await fetch(base + path, { method: body === undefined ? 'GET' : 'POST', headers: { 'Content-Type': 'application/json', 'CloudFront-Viewer-Address': `${ip}:1`, Cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ') }, body: body === undefined ? undefined : JSON.stringify(body) });
    for (const c of r.headers.getSetCookie()) { const f = c.split(';')[0]; const i = f.indexOf('='); jar[f.slice(0, i)] = f.slice(i + 1); }
    if (raw) return { status: r.status, type: r.headers.get('content-type'), disposition: r.headers.get('content-disposition'), text: Buffer.from(await r.arrayBuffer()).toString('utf8') };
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
const M = (key, name, roles, entities, extra = {}) => ({ key, name, purpose: 'x', icon: 'box', why: 'x', level_hint: 1, needs: [], books: '[]', rules: '[]', moves: '[]', reports: '[]', roles, entities, ...extra });

/* A watch shop in two currencies, with stock worked out from counts and invoices, and the reports Rodo makes with it. */
const SHOP_REPORTS = [
  { name: 'Sales by store', list: 'invoice', measures: [{ kind: 'sum', field: 'total', label: 'Sales' }, { kind: 'count', field: '', label: 'Invoices' }], group_by: 'store', date_field: 'issued', range: 'all', filters: [{ field: 'status', op: 'is_not', value: 'Cancelled' }], chart: 'bar' },
  { name: 'Sales by product', list: 'invoice', rows: 'items', measures: [{ kind: 'sum', field: 'items.amount', label: 'Sales' }, { kind: 'sum', field: 'items.qty', label: 'Pieces' }], group_by: 'items.product', date_field: '', range: 'all', filters: [{ field: 'status', op: 'is_not', value: 'Cancelled' }], chart: 'table' },
  { name: 'Who owes you', list: 'invoice', measures: [{ kind: 'sum', field: 'total', label: 'Owed' }], group_by: 'customer', date_field: '', range: 'all', filters: [{ field: 'paid', op: 'is', value: 'no' }, { field: 'status', op: 'is_not', value: 'Cancelled' }], chart: 'table' },
  { name: 'Stock value', list: 'product', measures: [{ kind: 'sum', field: 'value', label: 'Stock value' }, { kind: 'count', field: '', label: 'Products' }], group_by: '', date_field: '', range: 'all', filters: [], chart: 'table' },
  { name: 'A fifth one', list: 'invoice', measures: [], group_by: '', date_field: '', range: 'all', filters: [], chart: 'table' },
];
function design() {
  return made.designSpec({ intro: '', cannot: [], modules: [
    M('shop', 'Shop', ['sales', 'store', 'accounts'], [
      E('product', 'item', 'product', 'Product', 'Products', 'name', [F('name', 'Name', 'text', { required: true }), F('price', 'Price', 'money'), F('cost', 'Cost price', 'money'),
        F('on_hand', 'On hand', 'number', { book: 'stock:on_hand' }), F('value', 'Stock value', 'money', { formula: 'on_hand * cost', private: 'cost' })]),
      E('invoice', 'invoice', 'out', 'Invoice', 'Invoices', 'number', [F('number', 'Invoice number', 'text'), F('customer', 'Customer', 'text'), F('store', 'Store', 'select', { options: ['Dubai Mall', 'Mall of the Emirates'] }),
        F('issued', 'Issued', 'date'), F('currency', 'Currency', 'select', { options: ['AED', 'USD'] }), F('status', 'Status', 'select', { options: ['Issued', 'Cancelled'] }), F('paid', 'Paid', 'yesno'),
        F('items', 'Items', 'lines', { list: false, columns: [C('product', 'Product', 'ref', { ref: 'product' }), C('qty', 'Quantity', 'number'), C('price', 'Price', 'money', { fill_from: 'product.price' }), C('amount', 'Amount', 'money', { formula: 'qty * price' })] }),
        F('total', 'Total', 'money', { formula: 'sum(items.amount)' })]),
      E('count', 'other', 'other', 'Stock count', 'Stock counts', 'note', [F('note', 'Note', 'text'), F('product', 'Product', 'ref', { ref: 'product' }), F('qty', 'Quantity', 'number')]),
    ], { books: JSON.stringify([{ key: 'stock', label: 'Stock', item: 'product', place: '' }]),
      rules: JSON.stringify([{ entity: 'count', book: 'stock', kind: 'on_hand', sign: 'add', item: 'product', qty: 'qty', place: '', when_field: '', when_values: [], label: 'Counted' },
        { entity: 'invoice', book: 'stock', kind: 'on_hand', sign: 'remove', item: 'items.product', qty: 'items.qty', place: '', when_field: 'status', when_values: ['Issued'], label: 'Sold' }]),
      reports: JSON.stringify(SHOP_REPORTS) }),
    M('buying', 'Buying', ['store', 'accounts'], [E('purchase', 'order', 'purchase', 'Purchase', 'Purchases', 'note', [F('note', 'Note', 'text'), F('amount', 'Amount AED', 'money')])],
      { reports: JSON.stringify([{ name: 'Not a field', list: 'purchase', measures: [{ kind: 'sum', field: 'no_such', label: 'X' }], group_by: '', date_field: '', range: 'all', filters: [], chart: 'table' },
        { name: 'Purchases by note', list: 'purchase', measures: [{ kind: 'sum', field: 'amount', label: 'Spent' }], group_by: 'note', date_field: '', range: 'all', filters: [], chart: 'table' }]) }),
  ] });
}

async function joinAs(p, name, role) {
  const member = ok(await p('/api/ws/r/member', { name, role })).record;
  const inv = ok(await p('/api/pilot/team/invites', { memberId: member.id, role }));
  const s = client();
  ok(await s('/api/pilot/staff/join', { code: inv.code, email: `${role}${++n}@example.com`, password: 'a long staff phrase', agree: true }));
  return s;
}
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
  for (const spec of design().modules) await store.wsCreate(s.id, { type: 'made_module', key: spec.key, version: 1, spec, decision: { level: 'instant', reasons: [] }, status: 'ACTIVE', data: { status: 'done' }, history: [] });
  const add = async (entity, values, app = 'shop') => ok(await p('/api/ws/made/r', { app, entity, values })).record;
  const a = await add('product', { name: 'Aviator', price: 100, cost: 60 });
  const b = await add('product', { name: 'Kenneth Scott', price: 50, cost: 20 });
  await add('count', { note: 'Opening', product: a.id, qty: 10 });
  await add('count', { note: 'Opening', product: b.id, qty: 5 });
  await add('invoice', { number: 'INV-1', customer: 'Sara', store: 'Dubai Mall', issued: '2026-12-21', currency: 'AED', status: 'Issued', paid: false, items: [{ product: a.id, qty: 2 }] });
  await add('invoice', { number: 'INV-2', customer: 'Omar', store: 'Mall of the Emirates', issued: '2026-12-23', currency: 'AED', status: 'Issued', paid: true, items: [{ product: b.id, qty: 3 }] });
  await add('invoice', { number: 'INV-3', customer: 'Sara', store: 'Dubai Mall', issued: '2026-12-24', currency: 'USD', status: 'Issued', paid: false, items: [{ product: a.id, qty: 1 }] });
  await add('invoice', { number: 'INV-4', customer: 'Omar', store: 'Dubai Mall', issued: '2026-12-10', currency: 'AED', status: 'Cancelled', paid: false, items: [{ product: a.id, qty: 4 }] });
  await add('purchase', { note: 'Straps', amount: 300 }, 'buying');
  return { p, id: s.id, a, b };
}
const byName = (list, name) => list.reports.find(r => r.name === name);

test('periods in words, weeks from Monday, and the day in the workspace\'s own time zone', () => {
  const w = reports.periodWords;
  assert.equal(w('2026-12-21', '2026-12-27', '2026-12-28'), 'Monday 21 to Sunday 27 December');
  assert.equal(w('2026-12-01', '2026-12-31', '2026-12-28'), 'December 2026');
  assert.equal(w('2026-10-01', '2026-12-31', '2026-12-28'), 'October to December 2026');
  assert.equal(w('2026-01-01', '2026-12-31', '2026-12-28'), '2026');
  assert.equal(w('2026-12-23', '2026-12-23', '2026-12-24'), 'Wednesday 23 December');
  assert.equal(w('2026-12-01', '2026-12-24', '2026-12-24'), '1 to 24 December');
  assert.equal(w('2026-11-28', '2026-12-04', '2026-12-24'), '28 November to 4 December');
  assert.equal(w('2026-12-28', '2027-01-03', '2027-01-04'), 'Monday 28 December 2026 to Sunday 3 January 2027');
  assert.equal(w('2025-12-23', '2025-12-23', '2026-12-24'), 'Tuesday 23 December 2025', 'another year says its year');
  assert.equal(w('0000-01-01', '9999-12-31'), 'All dates');
  // Sunday 27 December 21:30 UTC is already Monday 28 December in Dubai.
  const at = new Date('2026-12-27T21:30:00Z');
  assert.deepEqual(reports.rangeDates('this_week', '', '', at, 'Asia/Dubai'), ['2026-12-28', '2027-01-03']);
  assert.deepEqual(reports.rangeDates('last_week', '', '', at, 'Asia/Dubai'), ['2026-12-21', '2026-12-27']);
  assert.deepEqual(reports.rangeDates('this_week', '', '', at), ['2026-12-21', '2026-12-27'], 'without a time zone, the UTC day');
  assert.deepEqual(reports.rangeDates('yesterday', '', '', at, 'Asia/Dubai'), ['2026-12-27', '2026-12-27']);
  assert.deepEqual(reports.rangeDates('last_month', '', '', new Date('2027-01-05T08:00:00Z')), ['2026-12-01', '2026-12-31']);
});

test('a module comes with its reports: checked, saved once, figures per currency, rows and worked-out stock (B108)', async () => {
  const { p, id, a } = await workspace();
  const shop = design().modules[0];
  assert.equal(shop.reports.length, 4, 'up to 4 reports a design');
  assert.deepEqual(shop.reports[1].measures.map(m => m.field), ['items.amount', 'items.qty'], 'a row column keeps its dotted key');
  const list = ok(await p('/api/ws/reports'));
  assert.deepEqual(list.reports.map(r => r.name), ['Sales by store', 'Sales by product', 'Who owes you', 'Stock value', 'Purchases by note'], 'each module\'s reports, in module order; one naming a field its list lacks is left out');
  assert.ok(list.reports.every(r => r.made_by === 'rodo' && r.module), 'made by BaseLattice with the module');
  assert.equal(list.reports[0].module_name, 'Shop');
  // Sales by store: AED and USD are never added together.
  const store1 = byName(list, 'Sales by store').result;
  assert.deepEqual(store1.rows.map(r => [r.group, r.values, r.currencies]), [
    ['Dubai Mall', [200, 1], ['AED', null]], ['Mall of the Emirates', [150, 1], ['AED', null]], ['Dubai Mall', [100, 1], ['USD', null]]], 'a store with two currencies comes as two rows; the cancelled one is left out');
  assert.deepEqual(store1.totals, [null, 3], 'a total in two currencies stays empty');
  assert.deepEqual(store1.totals_by_currency, [{ currencies: ['AED', null], values: [350, 2] }, { currencies: ['USD', null], values: [100, 1] }]);
  // Sales by product: the rows of every invoice, by product.
  const prod = byName(list, 'Sales by product').result;
  assert.deepEqual(prod.rows.map(r => [r.group, r.values, r.currencies[0]]), [['Aviator', [200, 2], 'AED'], ['Kenneth Scott', [150, 3], 'AED'], ['Aviator', [100, 1], 'USD']]);
  assert.equal(prod.count, 3, 'three rows');
  assert.equal(prod.records, 3, 'from three invoices');
  // Who owes you: unpaid, by customer, in each currency.
  assert.deepEqual(byName(list, 'Who owes you').result.rows.map(r => [r.group, r.values[0], r.currencies[0]]), [['Sara', 200, 'AED'], ['Sara', 100, 'USD']]);
  // Stock value: the book works on hand out (10 − 2 − 1 and 5 − 3), and the formula on it after the book.
  const value = byName(list, 'Stock value').result;
  assert.deepEqual(value.totals, [7 * 60 + 2 * 20, 2]);
  assert.deepEqual(value.total_currencies, ['AED', null], 'the workspace currency');
  assert.equal(shop.entities[0].fields.find(f => f.key === 'value').formula, 'on_hand * cost', 'a formula may use a book\'s figure');
  assert.equal(ok(await p('/api/ws/made')).records.find(r => r.id === a.id).values.value, 420, 'and the list shows it worked out');
  assert.equal(ok(await p('/api/ws/made/compute', { app: 'shop', entity: 'product', id: a.id, values: { name: 'Aviator', price: 100, cost: 70 } })).values.value, 490, 'as the owner types a new cost');
  // Removed stays removed.
  const owes = byName(list, 'Who owes you');
  ok(await p(`/api/ws/reports/${owes.id}/delete`, {}));
  const again = ok(await p('/api/ws/reports'));
  assert.equal(byName(again, 'Who owes you'), undefined, 'a removed module report is not made again');
  assert.equal(again.reports.length, 4);
  assert.ok((await store.wsList(id)).some(r => r.type === 'report' && r.id === owes.id && r.removed), 'kept as removed');
});

test('another period without saving it, the period in words, and a CSV that opens in Excel', async () => {
  const { p } = await workspace();
  const list = ok(await p('/api/ws/reports'));
  const sales = byName(list, 'Sales by store');
  const week = ok(await p(`/api/ws/reports/${sales.id}?range=custom&from=2026-12-21&to=2026-12-27`)).report;
  assert.match(week.result.covers.words, /^Monday 21 to Sunday 27 December/);
  assert.deepEqual(week.result.rows.map(r => r.values[0]), [200, 150, 100]);
  const dec10 = ok(await p(`/api/ws/reports/${sales.id}?range=custom&from=2026-12-01&to=2026-12-20`)).report;
  assert.equal(dec10.result.rows.length, 0, 'only the cancelled invoice is before the 21st');
  assert.equal(ok(await p('/api/ws/reports')).reports.find(r => r.id === sales.id).spec.range, 'all', 'the saved report is unchanged');
  const csv = await p(`/api/ws/reports/${sales.id}/export`, undefined, { raw: true });
  assert.equal(csv.status, 200);
  assert.match(csv.type, /text\/csv/);
  assert.match(csv.disposition, /attachment; filename="sales_by_store-\d{4}-\d{2}-\d{2}\.csv"/);
  assert.ok(csv.text.startsWith('\ufeffSales by store\n'), 'a byte-order mark, so Excel reads it as UTF-8');
  const lines = csv.text.slice(1).split('\n');
  assert.equal(lines[1].split(',')[0], 'All dates');
  assert.equal(lines[3], 'Store,Sales,Number of invoices,Currency', 'a count says what it counts (B158)');
  assert.deepEqual(lines.slice(4), ['Dubai Mall,200,1,AED', 'Mall of the Emirates,150,1,AED', 'Dubai Mall,100,1,USD', 'Total,350,2,AED', 'Total,100,1,USD']);
  assert.equal((await p('/api/ws/reports/rp-nothing/export', undefined, { raw: true })).status, 404);
});

test('a report sent by itself: every Monday at 9:00 in Dubai, once, with last week in words (B106)', async () => {
  const { p, id } = await workspace();
  const sales = byName(ok(await p('/api/ws/reports')), 'Sales by store');
  assert.equal((await p(`/api/ws/reports/${sales.id}/send`, { send: { every: 'fortnight' } })).status, 400);
  const set = ok(await p(`/api/ws/reports/${sales.id}/send`, { send: { every: 'week', day: 'Monday', hour: 9, tz: 'Asia/Dubai' } }));
  const r = set.reports.find(x => x.id === sales.id);
  assert.deepEqual(r.send, { every: 'week', day: 'monday', hour: 9, tz: 'Asia/Dubai' });
  assert.equal(r.send_words, 'every Monday at 9:00');
  assert.ok((await store.madeRunIds()).includes(id), 'the hourly sweep visits this workspace');
  // The report covers last week: make it so, then send on the next Monday after it was set.
  const rec = await store.wsGet(id, 'report', sales.id);
  await store.wsUpdate(id, 'report', sales.id, { spec: { ...rec.spec, range: 'last_week' }, send_since: '2026-12-24T15:00' }, rec.revision);
  assert.equal((await reports.sendDueReports(id, { at: new Date('2026-12-28T04:30:00Z') })).sent, 0, 'Monday 8:30 in Dubai: not yet');
  assert.equal((await reports.sendDueReports(id, { at: new Date('2026-12-28T05:30:00Z') })).sent, 1, 'Monday 9:30 in Dubai: sent');
  assert.equal((await reports.sendDueReports(id, { at: new Date('2026-12-28T07:00:00Z') })).sent, 0, 'once for that Monday');
  const notice = (await store.wsList(id)).filter(x => x.type === 'notice').at(-1);
  assert.equal(notice.title, 'Sales by store');
  assert.equal(notice.link, `#reports?r=${encodeURIComponent(sales.id)}`);
  assert.match(notice.text, /^Sales by store, Monday 21 to Sunday 27 December\. Dubai Mall: Sales AED 200\.00, Number of invoices 1\. Mall of the Emirates: Sales AED 150\.00, Number of invoices 1\. Dubai Mall: Sales USD 100\.00, Number of invoices 1\. Total: Sales AED 350\.00, Number of invoices 2; Sales USD 100\.00, Number of invoices 1\.$/);
  assert.equal((await reports.sendDueReports(id, { at: new Date('2027-01-04T05:30:00Z') })).sent, 1, 'and the next Monday');
  // Stopping takes it off the sweep once nothing else is planned.
  ok(await p(`/api/ws/reports/${sales.id}/send`, { send: null }));
  const runs = await import('../server/made-runs.js');
  await runs.runDueModules(id);
  assert.ok(!(await store.madeRunIds()).includes(id));
  // The schedule's latest time, in its own zone.
  const slot = (send, at) => reports.lastSlot(send, new Date(at));
  assert.equal(slot({ every: 'week', day: 'monday', hour: 9, tz: 'Asia/Dubai' }, '2026-12-28T04:59:00Z'), '2026-12-21T09:00');
  assert.equal(slot({ every: 'week', day: 'monday', hour: 9, tz: 'Asia/Dubai' }, '2026-12-28T05:00:00Z'), '2026-12-28T09:00');
  assert.equal(slot({ every: 'day', hour: 18 }, '2026-12-24T17:59:00Z'), '2026-12-23T18:00');
  assert.equal(slot({ every: 'month', day: 1, hour: 9 }, '2027-01-01T08:00:00Z'), '2026-12-01T09:00');
  assert.equal(slot({ every: 'month', day: 1, hour: 9 }, '2027-01-01T09:00:00Z'), '2027-01-01T09:00');
});

test('teammates see the reports of their modules, without figures their role never receives (SPEC 8a)', async () => {
  const { id } = await workspace();
  const records = await store.wsList(id);
  await reports.ensureModuleReports(id, records);
  const all = await store.wsList(id), profile = await store.wsProfile(id);
  const names = role => reports.reportsFor(all, profile, { role }).reports.map(r => r.name);
  assert.deepEqual(names(null), ['Sales by store', 'Sales by product', 'Who owes you', 'Stock value', 'Purchases by note']);
  assert.deepEqual(names('accounts'), ['Sales by store', 'Sales by product', 'Who owes you', 'Stock value', 'Purchases by note'], 'Accounts sees every figure');
  assert.deepEqual(names('sales'), ['Sales by store', 'Sales by product', 'Who owes you'], 'no stock value (worked out from cost) and no Buying');
  assert.deepEqual(names('store'), [], 'Store receives no money at all, and every report here adds up money');
  assert.deepEqual(names('member'), [], 'App teammates do not use these modules');
});

test('a teammate opens Reports: read only, their modules, and nothing their role is never given', async () => {
  const { p } = await workspace();
  const sales = await joinAs(p, 'Sana', 'sales'), keeper = await joinAs(p, 'Rashid', 'store');
  const seen = ok(await sales('/api/ws/reports'));
  assert.deepEqual(seen.reports.map(r => r.name), ['Sales by store', 'Sales by product', 'Who owes you'], 'saved on the teammate\'s first visit too');
  assert.deepEqual(seen.lists.map(l => l.source), ['shop.product', 'shop.invoice', 'shop.count'], 'only the lists of the modules Sales uses');
  assert.ok(!JSON.stringify(seen).includes('"cost"'), 'no cost anywhere');
  const one = seen.reports[0];
  assert.equal(ok(await sales(`/api/ws/reports/${one.id}?range=this_year`)).report.id, one.id);
  assert.equal((await sales(`/api/ws/reports/${one.id}/export`, undefined, { raw: true })).status, 200);
  const stock = ok(await p('/api/ws/reports')).reports.find(r => r.name === 'Stock value');
  assert.equal((await sales(`/api/ws/reports/${stock.id}`)).status, 404, 'a report on a figure Sales is never given is not found');
  assert.equal((await sales(`/api/ws/reports/${stock.id}/export`, undefined, { raw: true })).status, 404);
  assert.equal((await sales(`/api/ws/reports/${one.id}/send`, { send: { every: 'day' } })).status, 403, 'only the owner sends a report');
  assert.equal((await sales(`/api/ws/reports/${one.id}/delete`, {})).status, 403);
  assert.equal((await sales('/api/ws/reports/ask', { conv: 'abcdef12', messages: [{ role: 'me', text: 'sales by month' }] })).status, 403);
  assert.deepEqual(ok(await keeper('/api/ws/reports')).reports, [], 'Store is given no money, and every report here adds money up');
});

test('BaseLattice proposes a report card in chat, saved with its schedule when the owner taps Add', async () => {
  const { p, id } = await workspace();
  const r1 = ok(await p('/api/assistant', { text: 'Every Monday, give me last week\'s sales by store' }));
  const card = r1.messages.at(-1);
  const action = card.actions.find(a => a.type === 'report');
  assert.ok(action, 'a report card');
  assert.equal(action.summary, 'Report: Sales by store, last week, sent every Monday at 9:00');
  assert.deepEqual(action.review, [['Shows', 'Sales, Invoices'], ['For each', 'Store'], ['Period', 'Last week, by issued date'], ['Leaves out', 'Status: Cancelled'], ['Sent to you', 'Every Monday at 9:00']], 'the card says what the report adds up, in words');
  const specs = design().modules;
  assert.deepEqual(reports.reportReview(reports.checkSpec({ ...SHOP_REPORTS[2], source: 'shop.invoice' }, specs), null, specs), [['Shows', 'Owed'], ['For each', 'Customer'], ['Leaves out', 'Status: Cancelled'], ['Only', 'Paid: No']]);
  assert.deepEqual(reports.reportReview(reports.checkSpec({ ...SHOP_REPORTS[1], source: 'shop.invoice' }, specs), null, specs).slice(0, 2), [['Shows', 'Sales, Pieces'], ['For each', 'Items: Product']]);
  assert.equal((await p('/api/assistant/action', { key: card.key, index: card.actions.indexOf(action), action: 'apply', tz: 'Not/AZone' })).status, 400, 'a time zone that does not exist');
  const applied = ok(await p('/api/assistant/action', { key: card.key, index: card.actions.indexOf(action), action: 'apply', tz: 'Asia/Dubai' }));
  assert.equal(applied.record.type, 'report');
  assert.equal(applied.record.made_by, 'chat');
  assert.deepEqual(applied.record.send, { every: 'week', day: 'monday', hour: 9, tz: 'Asia/Dubai' });
  assert.match(applied.record.send_since, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
  assert.ok((await store.madeRunIds()).includes(id));
  const listed = ok(await p('/api/ws/reports')).reports.find(r => r.id === applied.record.id);
  assert.equal(listed.send_words, 'every Monday at 9:00');
  assert.ok(listed.result && !listed.result.error, 'it works out');
  // A card that names a field its list does not have is not offered.
  const records = await store.wsList(id);
  const bad = assistant.cleanActions([{ op: 'add', type: 'report', list: '', id: '', summary: '', lines_json: '', fields_json: JSON.stringify({ name: 'X', source: 'shop.invoice', measures: [{ kind: 'sum', field: 'nothing', label: 'X' }] }) }], records, { currency: 'AED' });
  assert.equal(bad.length, 0);
  assert.equal(assistant.knownText(bad.skipped), 'I couldn’t save “X” as a report: That report names something its list does not have. Shall I note it for the team?', 'the reply says why');
  const rows = assistant.cleanActions([{ op: 'add', type: 'report', list: '', id: '', summary: '', lines_json: '', fields_json: JSON.stringify({ name: 'By product', source: 'shop.invoice', rows: 'items', measures: [{ kind: 'sum', field: 'total', label: 'Sales' }] }) }], records, { currency: 'AED' });
  assert.equal(rows.length, 0, 'over rows, an invoice\'s total would count once per row, so it is refused');
});

test('reminders repeat: Done moves one on to its next time, and the card says it in words', async () => {
  assert.equal(nextReminderAt('2026-12-25T18:00', 'week', '2026-12-25T18:30'), '2027-01-01T18:00');
  assert.equal(nextReminderAt('2026-12-25T18:00', 'week', '2026-12-25T17:00'), '2027-01-01T18:00', 'Done before the time still moves on once');
  assert.equal(nextReminderAt('2026-12-01T09:00', 'day', '2026-12-24T10:00'), '2026-12-25T09:00', 'missed days are skipped');
  assert.equal(nextReminderAt('2027-01-31T09:00', 'month', '2027-01-31T10:00'), '2027-02-28T09:00', 'a shorter month: its last day');
  assert.equal(nextReminderAt('2027-01-31T09:00', 'month', '2027-02-28T10:00'), '2027-03-31T09:00', 'and back to the 31st');
  assert.equal(nextReminderAt('2026-12-25T18:00', '', '2026-12-25T18:30'), null);
  assert.equal(assistant.atWords('2026-12-28T09:00', new Date('2026-12-24T12:00:00Z')), 'Monday 28 December, 9:00');
  assert.equal(assistant.atWords('2027-01-04T18:30', new Date('2026-12-24T12:00:00Z')), 'Monday 4 January 2027, 18:30');
  assert.equal(assistant.reminderWords({ title: 'Pay the cleaner', at: '2026-12-25T18:00', repeat: 'week' }), `Reminder: Pay the cleaner, Friday 25 December${new Date().getUTCFullYear() === 2026 ? '' : ' 2026'}, 18:00, every Friday`);
  const { p, id } = await workspace();
  const r1 = ok(await p('/api/assistant', { text: 'Remind me to pay the cleaner every Friday at 6 pm' }));
  const card = r1.messages.at(-1), action = card.actions.find(a => a.type === 'reminder');
  assert.equal(action.fields.repeat, 'week');
  assert.match(action.summary, /^Reminder: pay the cleaner, Friday \d{1,2} [A-Z][a-z]+( \d{4})?, 18:00, every Friday$/);
  const saved = ok(await p('/api/assistant/action', { key: card.key, index: card.actions.indexOf(action), action: 'apply' })).record;
  const done = ok(await p(`/api/ws/r/reminder/${saved.id}`, { status: 'done', revision: saved.revision })).record;
  assert.equal(done.status, 'open', 'a repeating reminder stays open');
  assert.equal(done.at, nextReminderAt(saved.at, 'week', new Date().toISOString().slice(0, 16)));
  assert.ok(done.last_done);
  const stop = ok(await p(`/api/ws/r/reminder/${saved.id}`, { status: 'done', repeat: '', revision: done.revision })).record;
  assert.equal(stop.status, 'done', 'Stop repeating closes it');
  assert.equal((await store.wsList(id)).filter(r => r.type === 'reminder').length, 1);
});

test('a change keeps the module\'s reports, and the designer never sees them', () => {
  const [shop] = design().modules;
  const shown = made.modulesForDesign([shop], 'add a field');
  assert.ok(!shown.text.includes('Sales by store'), 'the reports are left out of what the designer reads');
  const next = { modules: [{ ...JSON.parse(JSON.stringify(shop)), reports: [{ ...shop.reports[0], name: 'Sales by month', group_by: 'issued' }] }], cannot: [] };
  delete next.modules[0].reports[0].about;
  made.keepAsAsked(next, [shop], 'add a sales by month report');
  assert.deepEqual(next.modules[0].reports.map(r => r.name), ['Sales by store', 'Sales by product', 'Who owes you', 'Stock value', 'Sales by month']);
});
