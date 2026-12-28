/* Imports that fit the file (Time House test, 23 Dec 2026, group 3: B01 B03 B10 B11 B30 B31 B32 B65). SAP exports
   have one row per line, a stock report has one row per product and place, a partners file mixes customers and
   suppliers. Now rows that share a document number or a place make one record with its rows, a field can take one
   value for every row, the file's own words are matched to choices and linked records, only the rows of one kind come
   in, names marked OLD are left out unless kept, and every row says what it is and why it cannot come in. An app that
   sends back only the columns imports what its preview showed. Mock AI, in-memory store. */
import { test } from 'node:test';
import assert from 'node:assert/strict';

Object.assign(process.env, {
  AWS_LAMBDA_FUNCTION_NAME: 'baselattice-import-fit-test', AI_MODE: 'mock', TABLE_NAME: '', WORKER_FUNCTION: '', MAIL_FROM: '',
  ADMIN_PASSWORD: 'import-fit-test-admin-password', SESSION_SECRET: 'i'.repeat(40), PUBLIC_URL: 'http://localhost', GTM_ID: '', META_PIXEL_ID: '',
  ASSISTANT_CREDITS: '20',
});
const { app } = await import('../server/app.js');
(await import('../server/open-workspace.js')).straight.on = false;
const store = await import('../server/store.js');
const made = await import('../server/made.js');
const { clipNote, unmarked, kindsOf } = await import('../server/delivery.js');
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
const C = (key, label, type, extra = {}) => ({ key, label, type, options: [], ref: '', fill_from: '', formula: '', ...extra });
const E = (key, name, plural, title, fields) => ({ key, base: 'other', role: 'other', name, plural, intro: '', empty: '', add: `Add ${name.toLowerCase()}`, title, contact: '[]', copy_to: '', open: 'page', fields: JSON.stringify(fields),
  period: { on: false, start: '', end: '', soon_days: 14, active: '', soon: '', ended: '' }, due: { on: false, field: '', done: '', label: '' }, document: { on: false, name: '', template: '', color: '' }, tiles: [] });
const ITEMS = F('items', 'Watches', 'lines', { list: false, columns: [C('product', 'Product', 'ref', { ref: 'product' }), C('qty', 'Quantity', 'number'), C('cost', 'Unit cost', 'money'), C('amount', 'Amount', 'money', { formula: 'qty * cost' })] });
async function workspace() {
  const invite = await store.createInvite({ label: 'Watch Co', max_sessions: 1, budget_usd: null, expires_at: new Date(Date.now() + 864e5).toISOString(), email: `fit${++n}@example.com`, name: 'Owner' });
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
  const spec = made.designSpec({ intro: '', cannot: [], modules: [{ key: 'buying', name: 'Buying', purpose: 'Suppliers, products, purchase orders and stock.', icon: 'box', why: 'x', level_hint: 1, needs: [], books: '[]', rules: '[]', moves: '[]',
    entities: [
      E('supplier', 'Supplier', 'Suppliers', 'name', [F('name', 'Name', 'text', { required: true }), F('phone', 'Phone', 'phone')]),
      E('customer', 'Customer', 'Customers', 'name', [F('name', 'Name', 'text', { required: true }), F('phone', 'Phone', 'phone')]),
      E('product', 'Product', 'Products', 'name', [F('name', 'Name', 'text', { required: true }), F('code', 'Code', 'text')]),
      E('location', 'Location', 'Locations', 'name', [F('name', 'Name', 'text', { required: true }), F('code', 'Code', 'text')]),
      E('po', 'Purchase order', 'Purchase orders', 'number', [F('number', 'PO number', 'text'), F('supplier', 'Supplier', 'ref', { ref: 'supplier', required: true }),
        F('deliver_to', 'Deliver to', 'ref', { ref: 'location', required: true }), F('status', 'Status', 'select', { options: ['Draft', 'Ordered', 'Received', 'Cancelled'] }), ITEMS,
        F('total', 'Total', 'money', { formula: 'sum(items.amount)' })]),
      E('move', 'Stock move', 'Stock moves', 'note', [F('note', 'Note', 'text'), F('kind', 'Type', 'select', { options: ['Opening stock', 'Adjustment', 'Transfer'], required: true }),
        F('location', 'Location', 'ref', { ref: 'location', required: true }), F('date', 'Date', 'date'),
        F('items', 'Watches', 'lines', { list: false, columns: [C('product', 'Product', 'ref', { ref: 'product' }), C('qty', 'Quantity', 'number'), C('cost', 'Unit cost', 'money')] })]),
    ] }] }).modules[0];
  await store.wsCreate(s.id, { type: 'made_module', key: 'buying', version: 1, spec, decision: { level: 'instant', reasons: [] }, status: 'ACTIVE', data: { status: 'done' }, history: [] });
  const add = async (entity, values) => ok(await p('/api/ws/made/r', { app: 'buying', entity, values })).record;
  return { p, id: s.id, add };
}
const recordsOf = async (id, entity) => (await store.wsList(id)).filter(r => r.type === 'made' && r.app === 'buying' && r.entity === entity && !r.deleting);
const upload = async (p, name, text) => ok(await p('/api/ws/data/files', { name, kind: 'table', text })).file;

test('rows of one purchase order make one order with its rows; one value for every row; Open is matched to Ordered; suppliers show by name (B03 B30 B31 B32 B11)', async () => {
  const { p, id, add } = await workspace();
  const noor = await add('supplier', { name: 'Al Noor Trading' }), swiss = await add('supplier', { name: 'Swiss Time LLC' });
  const seiko = await add('product', { name: 'Seiko 5', code: 'SK-5' }), prx = await add('product', { name: 'Tissot PRX', code: 'TS-PRX' });
  const main = await add('location', { name: 'Main Warehouse Al Quoz', code: 'AQ' });
  // As SAP exports purchase orders: one row per line, the supplier's name, an "Open" status, no location.
  const csv = 'DocNum,CardName,DocStatus,ItemCode,Dscription,Quantity,Price,LineTotal\n'
    + '1001,Al Noor Trading,Open,SK-5,Seiko 5,10,350,3500\n1001,Al Noor Trading,Open,TS-PRX,Tissot PRX,2,1200,2400\n'
    + '1002,Swiss Time LLC,Open,TS-PRX,Tissot PRX,5,1150,5750\n1003,Unknown Supplier,Open,SK-5,Seiko 5,1,350,350\n';
  const file = await upload(p, 'POR1 purchase order lines.csv', csv);
  const target = { app: 'buying', entity: 'po', file: file.id };
  // Without Rodo (canned here), the guess makes one order per DocNum, never per status: Open repeats on every order's rows.
  const guessed = ok(await p('/api/ws/data/preview', target));
  assert.equal(guessed.group, 0, 'grouped by DocNum, not DocStatus');
  assert.equal(guessed.counts.records, 3);
  // Without the plan: each row is its own order and nothing can come in ("Deliver to is needed"), but every row says what it is.
  const flat = ok(await p('/api/ws/data/preview', { ...target, mapping: { number: 0, supplier: 1, status: 2 }, values: {}, group: null, lines: {}, choices: {} }));
  assert.equal(flat.counts.records, 4);
  assert.equal(flat.counts.invalid, 4);
  assert.equal(flat.sample[0].label, '1001', 'the row names itself (B11)');
  assert.equal(flat.sample[0].why, 'Deliver to is needed.', 'and says why it cannot come in (B11)');
  assert.deepEqual(flat.unmatched.find(u => u.field === 'status').values, [{ value: 'Open', rows: 4 }], 'Open is not one of the choices (B31)');
  assert.deepEqual(flat.unmatched.find(u => u.field === 'status').options, ['Draft', 'Ordered', 'Received', 'Cancelled']);
  // With the plan, as the import screen sends it.
  const planned = { ...target, mapping: { number: 0, supplier: 1, status: 2 }, group: 0, lines: { items: { product: 3, qty: 5, cost: 6 } },
    values: { deliver_to: 'Main Warehouse Al Quoz' }, choices: { status: { open: 'Ordered' } }, only: null, keepLikely: false };
  const pv = ok(await p('/api/ws/data/preview', planned));
  assert.deepEqual([pv.counts.rows, pv.counts.records, pv.counts.new, pv.counts.invalid], [4, 3, 2, 1], '4 rows make 3 orders: 2 new, 1 with a problem');
  const first = pv.sample[0];
  assert.equal(first.label, '1001 · 2 rows');
  assert.equal(first.shown.supplier, 'Al Noor Trading', 'the supplier shows by name, not "(no name)" (B32)');
  assert.equal(first.values.supplier, noor.id);
  assert.equal(first.values.deliver_to, main.id, 'one value for every row, given by name (B30)');
  assert.equal(first.values.status, 'Ordered', 'the file’s Open is matched to Ordered (B31)');
  assert.deepEqual(first.values.items.map(r => [r.product, r.qty, r.cost, r.amount]), [[seiko.id, 10, 350, 3500], [prx.id, 2, 1200, 2400]]);
  assert.equal(first.values.total, 5900, 'the order’s total is worked out from its rows');
  assert.equal(pv.sample[1].shown.supplier, 'Swiss Time LLC');
  const bad = pv.sample.find(r => r.status === 'invalid');
  assert.equal(bad.label, '1003 · 1 row');
  assert.equal(bad.why, 'Supplier: no supplier called “Unknown Supplier”.', 'a row that cannot come in says why (B11)');
  const sup = pv.unmatched.find(u => u.field === 'supplier');
  assert.deepEqual(sup.values, [{ value: 'Unknown Supplier', rows: 1 }], 'names that matched no supplier are listed (B32)');
  assert.deepEqual(sup.options.map(o => o.title), ['Al Noor Trading', 'Swiss Time LLC'], 'with the suppliers they could be');
  assert.deepEqual(pv.totals.find(t => t.field === 'items.qty'), { field: 'items.qty', label: 'Watches · Quantity', source: 18, imported: 17 }, 'the rows’ quantities are reconciled with the file');
  // The owner matches the unknown name to a supplier: the third order comes in too.
  const all = ok(await p('/api/ws/data/preview', { ...planned, choices: { status: { open: 'Ordered' }, supplier: { 'unknown supplier': swiss.id } } }));
  assert.deepEqual([all.counts.new, all.counts.invalid], [3, 0]);
  const done = ok(await p('/api/ws/data/import', { ...planned, choices: { status: { open: 'Ordered' }, supplier: { 'unknown supplier': swiss.id } } }));
  assert.equal(done.import.counts.saved, 3);
  const pos = (await recordsOf(id, 'po')).sort((a, b) => a.values.number.localeCompare(b.values.number));
  assert.deepEqual(pos.map(r => [r.values.number, r.values.items.length, r.values.total, r.values.status]), [['1001', 2, 5900, 'Ordered'], ['1002', 1, 5750, 'Ordered'], ['1003', 1, 350, 'Ordered']]);
  assert.ok(pos.every(r => r.values.deliver_to === main.id && r.import_key));
  // The same file again: nothing is saved twice.
  assert.equal((await p('/api/ws/data/import', { ...planned, again: true })).status, 409);
  assert.equal((await recordsOf(id, 'po')).length, 3);
});

test('opening stock from a stock report: one move per location with a row per product, by code, longer groups in parts (B01)', async () => {
  const { p, id, add } = await workspace();
  const aq = await add('location', { name: 'Main Warehouse Al Quoz', code: 'AQ' }), dm = await add('location', { name: 'Dubai Mall Store', code: 'DM' });
  for (let i = 1; i <= 105; i++) await store.wsCreate(id, { type: 'made', app: 'buying', entity: 'product', values: { name: `Watch ${i}`, code: `P-${String(i).padStart(3, '0')}` } });
  // As SAP's OITW: product × warehouse, with on hand and average cost; the warehouse by its code.
  const lines = ['ItemCode,ItemName,WhsCode,OnHand,AvgPrice'];
  for (let i = 1; i <= 105; i++) lines.push(`P-${String(i).padStart(3, '0')},Watch ${i},AQ,${i % 7},${100 + i}`);
  for (let i = 1; i <= 3; i++) lines.push(`P-00${i},Watch ${i},DM,2,${100 + i}`);
  const file = await upload(p, '04_OITW stock by warehouse.csv', `${lines.join('\n')}\n`);
  const planned = { app: 'buying', entity: 'move', file: file.id, mapping: { location: 2 }, group: 2, lines: { items: { product: 0, qty: 3, cost: 4 } },
    values: { kind: 'Opening stock', date: '2026-12-24' }, choices: {}, only: null, keepLikely: false };
  const pv = ok(await p('/api/ws/data/preview', planned));
  assert.deepEqual([pv.counts.rows, pv.counts.records, pv.counts.new, pv.counts.invalid], [108, 3, 3, 0], '108 rows: Al Quoz in two moves (100 + 5 rows), Dubai Mall in one');
  assert.deepEqual(pv.sample.map(r => r.label), ['WhsCode AQ · 100 rows (part 1 of 2)', 'WhsCode AQ · 5 rows (part 2 of 2)', 'WhsCode DM · 3 rows']);
  assert.equal(pv.sample[0].shown.location, 'Main Warehouse Al Quoz', 'the location is found by its code');
  assert.equal(pv.sample[2].values.location, dm.id);
  assert.equal(pv.sample[0].values.kind, 'Opening stock');
  const done = ok(await p('/api/ws/data/import', planned));
  assert.equal(done.import.counts.saved, 3);
  const moves = await recordsOf(id, 'move');
  assert.deepEqual(moves.map(m => m.values.items.length).sort((a, b) => a - b), [3, 5, 100]);
  const onHand = moves.filter(m => m.values.location === aq.id).flatMap(m => m.values.items).reduce((t, r) => t + (r.qty || 0), 0);
  assert.equal(onHand, Array.from({ length: 105 }, (_, i) => (i + 1) % 7).reduce((t, x) => t + x, 0), 'every product’s quantity came in');
  assert.ok(moves.every(m => m.values.items.every(r => typeof r.product === 'string' && r.cost > 100)));
});

test('a partners file: the rows of one kind only, names marked OLD left out unless kept, and kinds pointed out (B10)', async () => {
  const { p, id, add } = await workspace();
  await add('customer', { name: 'Gulf Time', phone: '+971 50 222 3333' });
  const csv = 'CardCode,CardName,CardType,Phone1\nC001,Hamdan Watches,C,+971 50 111 2222\nC002,Gulf Time,C,0502223333\nS001,Swiss Time LLC,S,\n'
    + 'C003,Hamdan Watches (OLD),C,\nC004,Lulu Retail,C,\nS002,Al Noor Trading,S,\n';
  const file = await upload(p, '02_OCRD business partners.csv', csv);
  const target = { app: 'buying', entity: 'customer', file: file.id };
  const pv = ok(await p('/api/ws/data/preview', target));
  assert.deepEqual(pv.kinds, { column: 2, heading: 'CardType', values: [{ value: 'C', rows: 4 }, { value: 'S', rows: 2 }] }, 'the file holds two kinds of rows');
  assert.equal(pv.counts.likely, 1);
  assert.deepEqual(pv.likely, [{ row: 5, label: 'Hamdan Watches (OLD)', why: 'Marked “OLD” in your file, like row 2.', status: 'likely' }]);
  const only = { ...target, mapping: pv.mapping, only: { column: 2, values: ['C'] } };
  const c = ok(await p('/api/ws/data/preview', only));
  assert.deepEqual([c.counts.rows, c.counts.other, c.counts.records, c.counts.new, c.counts.same + c.counts.update, c.counts.likely], [6, 2, 4, 2, 1, 1], 'suppliers are left out; Gulf Time is already here');
  const kept = ok(await p('/api/ws/data/preview', { ...only, keepLikely: true }));
  assert.equal(kept.counts.new, 3, 'the owner can keep a marked row');
  const done = ok(await p('/api/ws/data/import', only));
  assert.equal(done.import.counts.saved, c.counts.new + c.counts.update);
  const names = (await recordsOf(id, 'customer')).map(r => r.values.name).sort();
  assert.deepEqual(names, ['Gulf Time', 'Hamdan Watches', 'Lulu Retail'], 'no supplier and no OLD copy came in');
});

test('an app that sends back only the columns imports what its preview showed: BaseLattice’s plan is kept with the file', async () => {
  const { p, id, add } = await workspace();
  await add('supplier', { name: 'Al Noor Trading' });
  await add('product', { name: 'Seiko 5' }); await add('product', { name: 'Tissot PRX' });
  await add('location', { name: 'Main Warehouse Al Quoz' });
  const csv = 'PO number,Supplier,Deliver to,Status,Product,Quantity,Unit cost\n'
    + 'PO-1,Al Noor Trading,Main Warehouse Al Quoz,Ordered,Seiko 5,3,350\nPO-1,Al Noor Trading,Main Warehouse Al Quoz,Ordered,Tissot PRX,1,1200\n'
    + 'PO-2,Al Noor Trading,Main Warehouse Al Quoz,Ordered,Seiko 5,4,340\n';
  const file = await upload(p, 'orders.csv', csv);
  // First preview: Rodo (canned here: by the headings) maps the columns, the rows' columns and the repeating PO number.
  const pv = ok(await p('/api/ws/data/preview', { app: 'buying', entity: 'po', file: file.id }));
  assert.equal(pv.group, 0);
  assert.deepEqual(pv.lines, { items: { product: 4, qty: 5, cost: 6 } });
  assert.deepEqual([pv.counts.records, pv.counts.new], [2, 2]);
  assert.ok((await store.wsFileGet(id, file.id)).plans['buying.po'], 'the plan is kept with the file');
  // An older iPhone sends back only mapping: the import still makes 2 orders with their rows, as its preview said.
  const done = ok(await p('/api/ws/data/import', { app: 'buying', entity: 'po', file: file.id, mapping: pv.mapping }));
  assert.equal(done.import.counts.saved, 2);
  assert.deepEqual((await recordsOf(id, 'po')).map(r => r.values.items.length).sort(), [1, 2]);
  // And the columns-only preview answers as it always did: field → column numbers only.
  assert.ok(Object.values(pv.mapping).every(Number.isInteger));
});

test('BaseLattice’s note is never cut mid-word; names marked old; kinds of rows (B65 B10)', () => {
  const long = `${'Your file has headings in row one and I matched them. '.repeat(6)}The statuses don't match the list's choices exactly, so check them. Item code, price and stock value have no field yet.`;
  const note = clipNote(long, 400);
  assert.ok(note.length <= 400 && note.endsWith('.'), note);
  const words = clipNote('word '.repeat(120), 300);
  assert.ok(words.endsWith('…') && !/\bwor…$/.test(words), words);
  assert.equal(clipNote('Short note.', 400), 'Short note.');
  assert.deepEqual(unmarked('Al Futtaim (OLD)'), { name: 'Al Futtaim', word: 'OLD' });
  assert.deepEqual(unmarked('OLD - Al Futtaim'), { name: 'Al Futtaim', word: 'OLD' });
  assert.equal(unmarked('Al Futtaim INACTIVE').word, 'INACTIVE');
  assert.equal(unmarked('Old Town Café').word, '', 'a name that starts with Old is a name');
  assert.equal(unmarked('OLD TOWN CAFE').word, '', 'a name in capitals is a name');
  assert.equal(kindsOf([['Name', 'Currency'], ['A', 'AED'], ['B', 'QAR'], ['C', 'AED'], ['D', 'QAR']]), null, 'a currency is not a kind of row');
});
