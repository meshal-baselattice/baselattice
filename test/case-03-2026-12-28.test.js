/* Case 03 (a made-up toy importer, 28 Dec 2026): the 16 web fixes found in its live run, and the new start page. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

Object.assign(process.env, { AWS_LAMBDA_FUNCTION_NAME: 'case-03-test', AI_MODE: 'mock', TABLE_NAME: '', WORKER_FUNCTION: '', MAIL_FROM: '', ADMIN_PASSWORD: 'case-03-test-admin-password', SESSION_SECRET: 'c'.repeat(40), PUBLIC_URL: 'http://localhost', GTM_ID: '', META_PIXEL_ID: '' });
const { app } = await import('../server/app.js');
const store = await import('../server/store.js');
const M = await import('../server/made.js');
const { followBalance, balanceOf } = await import('../server/balance.js');
const { recordTitle } = await import('../server/titles.js');
const { planImport } = await import('../server/delivery.js');
const { turnContent, withNotes } = await import('../server/assistant.js');
const { buildAttention } = await import('../server/rodo-watch.js');
const { attentionFor } = await import('../server/rodo-agent.js');
const server = app.listen(0, '127.0.0.1');
await new Promise(r => server.once('listening', r));
const base = `http://127.0.0.1:${server.address().port}`;
test.after(() => server.close());
const file = p => readFile(new URL(`../${p}`, import.meta.url), 'utf8');

const F = (key, label, type, more = {}) => ({ key, label, type, options: [], ...more });
/* Shops and their invoices, then the change that added part payments: left, on the invoice. */
const design = () => ({ modules: [{ key: 'inv', name: 'Shops & invoices', entities: [
  { key: 'shop', name: 'Shop', plural: 'Shops', base: 'party', role: 'customer', title: 'name', fields: [F('name', 'Name', 'text'), F('credit_limit', 'Credit limit', 'money'),
    F('owed', 'Still owes', 'money', { rollup: { op: 'sum', from: 'inv.invoice', via: 'shop', field: 'total', where_field: 'paid', where_value: 'no' } }), F('credit_left', 'Credit left', 'money', { formula: 'credit_limit - owed' })] },
  { key: 'invoice', name: 'Invoice', plural: 'Invoices', base: 'invoice', role: 'out', title: 'number', fields: [F('number', 'Invoice number', 'text'), F('shop', 'Shop', 'ref', { ref: 'inv.shop' }), F('total', 'Total', 'money'), F('due', 'Due date', 'date'), F('paid', 'Paid', 'yesno'),
    F('received', 'Paid so far', 'money', { rollup: { op: 'sum', from: 'pay.payment', via: 'invoice', field: 'amount' } }), F('left', 'Still owed', 'money', { formula: 'total - received' })],
  tiles: [{ label: 'Owed', kind: 'sum', field: 'total', where_field: 'paid', where_value: 'no' }, { label: 'Open', kind: 'count', where_field: 'paid', where_value: 'no' }],
  due: { field: 'due', done: 'paid', label: 'Overdue' }, lock: { field: 'paid', values: ['yes'] }, alerts: [{ title: 'Late', level: 'bad', when: [{ field: 'paid', op: 'is', value: 'no' }, { field: 'due', op: 'before_today' }] }] },
] }, { key: 'pay', name: 'Payments', entities: [{ key: 'payment', name: 'Payment', plural: 'Payments', base: 'payment', role: 'in', title: 'date', fields: [F('invoice', 'Invoice', 'ref', { ref: 'inv.invoice' }), F('shop', 'Shop', 'ref', { ref: 'inv.shop' }), F('date', 'Date', 'date'), F('amount', 'Amount', 'money')] }] },
{ key: 'del', name: 'Deliveries', entities: [{ key: 'drop', name: 'Delivery', plural: 'Deliveries', base: 'other', role: 'other', title: 'shop', fields: [F('shop', 'Shop', 'ref', { ref: 'inv.shop' }), F('short', 'Short', 'yesno')], alerts: [{ title: 'Short', level: 'warn', when: [{ field: 'short', op: 'is', value: 'yes' }] }] }] }] });
const rec = (app, entity, id, values) => ({ type: 'made', app, entity, id, revision: 1, values });
const data = () => [rec('inv', 'shop', 's1', { name: 'Blue Kite Toys', credit_limit: 1000 }),
  rec('inv', 'invoice', 'i1', { number: 'INV-1', shop: 's1', total: 600, due: '2026-12-01', paid: false }),
  rec('inv', 'invoice', 'i2', { number: 'INV-2', shop: 's1', total: 300, due: '2026-12-01', paid: true }),
  rec('pay', 'payment', 'p1', { invoice: 'i1', shop: 's1', date: '2026-12-20', amount: 450 }), rec('del', 'drop', 'd1', { shop: 's1', short: true })];

test('money: once an invoice has Still owed, every sum, total, message, date and lock follows it', () => {
  const d = design(); followBalance(d, []);
  const [shop, inv] = d.modules[0].entities;
  assert.equal(balanceOf(inv).left, 'left');
  assert.equal(shop.fields.find(f => f.key === 'owed').rollup.field, 'left');
  assert.equal(inv.tiles[0].field, 'left');
  assert.deepEqual(inv.due.done_when, { field: 'left', values: ['0'] });
  assert.deepEqual(inv.lock.values, ['0']);
  const rows = M.withRollups(data(), d.modules), v = id => rows.find(r => r.id === id).values;
  assert.equal(v('i1').left, 150);
  assert.equal(v('i2').left, 0, 'ticked as paid is paid');
  assert.equal(v('s1').owed, 150, 'the shop owes what is left, a sum of a sum');
  assert.equal(v('s1').credit_left, 850);
  assert.equal(M.isOverdue(inv.due, v('i1'), '2026-12-28'), true);
  assert.equal(M.isOverdue(inv.due, { ...v('i1'), left: 0 }, '2026-12-28'), false, 'fully paid in parts is not overdue');
  assert.equal(M.lockedNow(inv, { left: 0 }), true); assert.equal(M.lockedNow(inv, { left: 5 }), false);
  const again = structuredClone(d); followBalance(again, []);
  assert.deepEqual(again.modules, d.modules, 'a second pass changes nothing');
});

test('payments: the same one twice, or more than is left, is asked about first', () => {
  const d = design(); followBalance(d, []);
  const pay = d.modules[1].entities[0], ask = (values, answer) => M.payAsk(data(), d.modules, pay, rec('pay', 'payment', 'new', values), answer, { currency: 'QAR' });
  const twin = ask({ invoice: 'i1', shop: 's1', date: '2026-12-20', amount: 450 });
  assert.match(twin.error, /already saved.*Save anyway\?$/); assert.equal(twin.ask, 'below_zero'); assert.deepEqual(twin.short, []);
  assert.match(ask({ invoice: 'i1', shop: 's1', date: '2026-12-21', amount: 200 }).error, /INV-1 has QAR 150\.00 left to pay/);
  assert.equal(ask({ invoice: 'i1', shop: 's1', date: '2026-12-21', amount: 150 }), null, 'paying the rest is fine');
  assert.equal(ask({ invoice: 'i1', shop: 's1', date: '2026-12-20', amount: 450 }, 'ok'), null, 'the owner said yes');
});

test('names: a record named by its shop carries the shop’s name, never an id, in alerts too', () => {
  const d = design(), rows = data();
  assert.equal(recordTitle(rows[4], d.modules, id => rows.find(r => r.id === id)), 'Blue Kite Toys');
  const mods = d.modules.map(spec => ({ type: 'made_module', id: spec.key, key: spec.key, status: 'ACTIVE', spec }));
  const hits = M.madeAlertHits([...mods, ...rows], '2026-12-28');
  assert.equal(hits.find(h => h.module === 'Deliveries').title, 'Blue Kite Toys');
});

test('import: a customer’s invoices are different invoices, not repeats of the first', () => {
  const d = design(), inv = d.modules[0].entities[1]; inv.title = 'shop';
  const rows = [['Invoice', 'Shop', 'Total'], ['INV-7', 'Blue Kite Toys', '10'], ['INV-8', 'Blue Kite Toys', '10'], ['INV-9', 'Blue Kite Toys', '30']];
  const plan = planImport({ entity: inv, appKey: 'inv', rows, mapping: { number: 0, shop: 1, total: 2 }, records: data(), fileHash: 'x', specs: d.modules });
  assert.equal(plan.rows.filter(i => i.status === 'new').length, 3, JSON.stringify(plan.rows.map(i => i.status)));
});

test('design: an invoice is named by its number, and a paper never states a fact the record does not hold', () => {
  const tpl = '# {{number}}\nAll toys carry the Gulf safety certificate.\nCertificate: {{number}}\nThank you.';
  assert.equal(M.withoutClaims(tpl, 'invoice'), '# {{number}}\nCertificate: {{number}}\nThank you.');
  assert.match(M.withoutClaims('The supplier complies with the law.', 'agreement'), /complies/, 'the terms of a contract stay');
});

test('currency: a column of rows that names its currency prints it', () => {
  const e = M.linkCurrency({ fields: [F('rows', 'Goods', 'lines', { columns: [F('v', 'Value AED', 'money'), F('q', 'Quantity', 'number')] })] });
  assert.equal(e.fields[0].columns[0].currency_code, 'AED');
  assert.equal(e.fields[0].columns[1].currency_code, undefined);
});

test('a picture or PDF stays whole when the page or a title note is added', () => {
  const parts = turnContent('What is this?', { kind: 'image', name: 'a.jpg', mediaType: 'image/jpeg', data: 'AAAA' }, null);
  const out = withNotes('(page) ', parts, ' (title)');
  assert.equal(out[0].source.data, 'AAAA');
  assert.match(out[1].text, /^\(page\) .*What is this\? \(title\)$/s);
  assert.equal(withNotes('a', 'b', 'c'), 'abc');
});

test('stock: rows from a file wait for Add only in lists that move stock', () => {
  const mods = [{ type: 'made_module', status: 'ACTIVE', spec: { key: 'stock', rules: [{ entity: 'receipt' }] } }];
  assert.equal(M.movesStock(mods, 'stock.receipt'), true);
  assert.equal(M.movesStock(mods, 'stock.supplier'), false);
});

test('attention: one alert on many records is one row, and the badge counts rows', async () => {
  const hits = ['a', 'b', 'c'].map(id => ({ i: 0, alert: { title: 'No safety certificate', level: 'bad' }, record: { id, type: 'made' }, title: `Toy ${id}`, list: 'Toy', module: 'Stock', href: `#made?m=s&e=toy&r=${id}` }));
  const { alerts } = buildAttention({ records: [], today: '2026-12-28', madeHits: hits });
  assert.equal(new Set(alerts.map(a => a.group.key)).size, 1);
  assert.deepEqual([alerts[0].group.title, alerts[0].group.list], ['No safety certificate', 'Toy']);
  assert.equal(typeof attentionFor, 'function');
});

test('the planning link: opens the conversation, holds no key, and ends when the workspace opens', async () => {
  const jar = {}, call = async (path, body, cookies = jar) => {
    const r = await fetch(base + path, { method: body ? 'POST' : 'GET', redirect: 'manual', headers: { 'Content-Type': 'application/json', 'CloudFront-Viewer-Address': '203.0.113.9:1', Cookie: Object.entries(cookies).map(x => x.join('=')).join('; ') }, body: body && JSON.stringify(body) });
    for (const c of r.headers.getSetCookie()) { const f = c.split(';')[0], i = f.indexOf('='); if (f.slice(i + 1)) cookies[f.slice(0, i)] = f.slice(i + 1); else delete cookies[f.slice(0, i)]; }
    return r;
  };
  const link = (await (await call('/api/session/start', {})).json()).resumeUrl, path = new URL(link).pathname;
  assert.ok(!link.includes(jar.bl_s), 'the browser’s own key is not in the link');
  const other = {}; assert.equal((await call(path, null, other)).headers.get('location'), '/onboard');
  const state = await (await call('/api/session', null, other)).json();
  assert.equal(state.status, 'consent', 'the other device carries on');
  assert.equal((await call(`${path.slice(0, -2)}xx`, null, {})).headers.get('location'), '/start?resume=invalid');
  await store.addFramework(state.id, 1, JSON.stringify({ business_name: 'X', assumptions: [], roles: [], signals: [], playbooks: [], measures: [], stages: [], first_workflow: { name: 'x', steps: ['a'] }, strategy: {} }));
  await store.updateSession(state.id, { status: 'framework' });
  assert.equal((await call('/api/session/confirm', {})).status, 200);
  const late = {}; assert.equal((await call(path, null, late)).headers.get('location'), '/pilot', 'sign in from now on');
  assert.equal((await call(`/resume/${jar.bl_s}`, null, late)).headers.get('location'), '/pilot', 'an old link too');
  assert.deepEqual(late, {});
});

test('the pages: start page, menu order, papers, messages and files', async () => {
  const [ws, chat, made, css, pilot, onboard] = await Promise.all(['public/app/assets/workspace.js', 'public/app/assets/assistant.js', 'public/app/assets/made.js', 'public/app/assets/ws-shell.css', 'public/pilot.html', 'public/onboard.html'].map(file));
  const side = ws.slice(ws.indexOf('const SIDE = ['), ws.indexOf('const MODULE_GROUPS'));
  const at = k => side.indexOf(`['${k}'`);
  assert.ok(at('modules') < at('connectors') && at('connectors') < at('reports'), 'New chat, Modules, Connectors, Reports');
  assert.match(ws, /\['Operations', \[\['attention', 'Attention', ''\]/);
  assert.ok(!/BLWorkspace\?\.today/.test(chat), 'the start page holds no cards');
  for (const [html, page] of [[pilot, 'assistant.js'], [onboard, 'onboard.js']]) assert.ok(html.indexOf('sheet-read.js') > 0 && html.indexOf('sheet-read.js') < html.indexOf(`/${page}`));
  assert.ok(!/pilot-toast \{ bottom/.test(css), 'on a phone a message is one line at the top');
  const fn = made.slice(made.indexOf('const isFigure'), made.indexOf('const doneWords')) + made.slice(made.indexOf('function ownerOnly'), made.indexOf('const PATHS'));
  const { ownerOnly, paperCols } = new Function(`${fn}; return { ownerOnly, paperCols };`)();
  const cols = [F('qty', 'Quantity', 'number'), F('price', 'Price', 'money'), F('cost', 'Unit cost', 'money'), F('m', 'Margin %', 'number')], f = { columns: cols };
  assert.deepEqual(paperCols(f, { role: 'sale' }).map(c => c.key), ['qty', 'price']);
  assert.deepEqual(paperCols({ columns: [cols[0], { ...cols[1], label: 'Their price', private: 'cost' }] }, { role: 'other' }).map(c => c.key), ['qty'], 'what BaseLattice marked as the owner’s own');
  assert.deepEqual(paperCols(f, { role: 'purchase' }).map(c => c.key), ['qty', 'price', 'cost']);
  assert.deepEqual(paperCols(f, { role: 'other' }).map(c => c.key), ['qty', 'price']);
  assert.equal(ownerOnly(F('d', 'Delivery cost', 'money'), { role: 'sale', fields: [] }), false);
});
