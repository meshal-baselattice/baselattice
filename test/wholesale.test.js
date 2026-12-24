/* Wholesale module: bulk upload, invoices that take stock out, stock receipts, adjustments. No AI. */
import { test } from 'node:test';
import assert from 'node:assert/strict';

Object.assign(process.env, {
  AWS_LAMBDA_FUNCTION_NAME: 'baselattice-wholesale-test',
  AI_MODE: 'mock', TABLE_NAME: '', WORKER_FUNCTION: '', MAIL_FROM: '',
  ADMIN_PASSWORD: 'ws-test-admin-password', SESSION_SECRET: 'p'.repeat(40),
  PUBLIC_URL: 'http://localhost', GTM_ID: '', META_PIXEL_ID: '',
});
const { app } = await import('../server/app.js');
const store = await import('../server/store.js');
const server = app.listen(0, '127.0.0.1');
await new Promise(resolve => server.once('listening', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
test.after(() => server.close());

let sequence = 0;
function client(cookies = {}) {
  const jar = { ...cookies };
  const ip = `198.51.100.${++sequence}`;
  const request = async (path, body, method, extraHeaders = {}) => {
    const response = await fetch(base + path, {
      method: method || (body === undefined ? 'GET' : 'POST'), redirect: 'manual',
      headers: {
        'Content-Type': 'application/json', 'CloudFront-Viewer-Address': `${ip}:1234`,
        Cookie: Object.entries(jar).map(([key, value]) => `${key}=${value}`).join('; '),
        ...extraHeaders,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const setCookies = response.headers.getSetCookie();
    for (const cookie of setCookies) {
      const first = cookie.split(';')[0];
      const equal = first.indexOf('=');
      jar[first.slice(0, equal)] = first.slice(equal + 1);
    }
    return {
      status: response.status, body: await response.json().catch(() => null),
      headers: response.headers, cookies: setCookies,
    };
  };
  request.jar = jar;
  return request;
}

const plan = name => ({
  business_name: name,
  one_line: 'Agree client changes before beginning extra work.',
  how_it_makes_money: 'Project fees and agreed additions.',
  strategy: { name: 'Low deposit', what_you_offer: 'Ten percent upfront.', why_it_wins: 'Easy commitment.', where_it_can_cost: 'Changes need agreement.' },
  stages: [{ name: 'Deliver', what_happens: 'Complete the project.', value_created: 'Finished work.', risk: 'Unpriced additions.' }],
  signals: [{ name: 'Client change', watch_for: 'Extra scope.', act_when: 'Before work.', why_it_matters: 'Paid additions.', where_to_see_it: 'Project messages.' }],
  playbooks: [{ signal: 'Client change', next_move: 'Price the addition.', owner_role: 'Project manager', due: 'Before work starts', customer_message: 'Please approve this addition.', approved_by: 'Owner', guardrail: 'No unapproved extra work.', check_again: 'On approval.', if_it_works: 'Schedule the change.', if_not: 'Keep original scope.' }],
  measures: [
    { name: 'Changes agreed before work', kind: 'profit', how_to_measure: 'Agreed changes divided by all changes.', starting_point: 'Owner must enter baseline.' },
    { name: 'Days to final payment', kind: 'cash', how_to_measure: 'Payment date minus handover date.', starting_point: 'Owner must enter baseline.' },
  ],
  roles: [{ role: 'Project manager', responsibilities: 'Agree changes.' }, { role: 'Owner', responsibilities: 'Approve limits.' }],
  first_workflow: { name: 'Client changes', why_first: 'Protect project revenue.', steps: ['Record the change.', 'Agree the price before work.'] },
  assumptions: ['Owner confirms project dates and starting measures.'],
});

async function fixture({ confirmed = false, withPlan = true, email = true } = {}) {
  const unique = ++sequence;
  const name = `Pilot Business ${unique}`;
  const address = `owner${unique}@example.com`;
  const invite = await store.createInvite({
    label: name, max_sessions: 1, budget_usd: null,
    expires_at: new Date(Date.now() + 864e5).toISOString(),
    ...(email && { email: address, name: 'Pilot Owner' }),
  });
  const token = store.randomToken();
  const session = await store.createSession(token, invite.code);
  if (withPlan) {
    await store.addFramework(session.id, 1, JSON.stringify(plan(name)));
    if (confirmed) await store.updateFramework(session.id, 1, { confirmed_at: new Date().toISOString() });
  }
  await store.updateSession(session.id, { status: confirmed ? 'confirmed' : withPlan ? 'framework' : 'interview', business_name: name });
  const owner = client({ bl_s: token });
  if (withPlan && !confirmed) assert.equal((await owner('/api/session/review', { version: 1, checks: { 0: 'right' } })).status, 200);
  return { owner, sessionId: session.id, name, email: address, token };
}

const accessToken = result => new URL(result.access.url).searchParams.get('token');
async function confirmAndOpen(f) {
  f ||= await fixture();
  const result = await f.owner('/api/session/confirm', {});
  assert.equal(result.status, 200);
  const pilot = client();
  const redemption = await pilot('/api/pilot/access/redeem', { token: accessToken(result.body) });
  assert.equal(redemption.status, 200);
  assert.ok(redemption.cookies.some(cookie => cookie.startsWith('bl_p=') && /HttpOnly/i.test(cookie) && /SameSite=Lax/i.test(cookie)), 'pilot authentication uses an HttpOnly SameSite cookie');
  return { ...f, pilot, access: result.body.access, confirmation: result.body, redemption };
}

async function workspace() {
  const f = await confirmAndOpen();
  assert.equal((await f.pilot('/api/ws/setup', { companyName: 'Little Toys Trading', currency: 'QAR', modules: ['wholesale'] })).status, 200);
  return f;
}

const ok = r => { assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body; };
const { nextNumber, tierPrice, totals, withMove, MAX_MOVES } = await import('../server/wholesale.js');
const { modulesByRules, withModuleDeps } = await import('../server/workspace.js');

test('wholesale helpers: numbering, tier price, totals, short move history', () => {
  assert.equal(nextNumber([], 'INV-'), 'INV-1001');
  assert.equal(nextNumber([{ number: 'INV-1009' }, { number: 'X-5000' }, { number: 'INV-abc' }], 'INV-'), 'INV-1010');
  assert.equal(tierPrice({ price: 20 }, { discount: 12.5 }), 17.5);
  assert.deepEqual(totals([{ qty: 3, price: 10 }, { qty: 1, price: 0.05 }], 5), { subtotal: 30.05, tax: 1.5, total: 31.55 });
  let p = {};
  for (let i = 0; i < MAX_MOVES + 5; i++) p = { moves: withMove(p, { kind: 'adjust', qty: 1 }) };
  assert.equal(p.moves.length, MAX_MOVES);
});

test('a toy distribution plan switches on wholesale, which brings sales, purchasing and catalog', () => {
  const picked = modulesByRules('Toys wholesale: we sell to retailers on 30-day credit');
  for (const m of ['wholesale', 'sales', 'purchasing', 'catalog']) assert.ok(picked.includes(m), m);
  assert.ok(!modulesByRules('A small hair salon').includes('wholesale'));
  assert.deepEqual(withModuleDeps(['wholesale']).sort(), ['catalog', 'purchasing', 'sales', 'wholesale']);
});

test('wholesale routes need the module switched on', async () => {
  const f = await confirmAndOpen();
  ok(await f.pilot('/api/ws/setup', { companyName: 'Plain Co', currency: 'AED', modules: ['sales'] }));
  const r = await f.pilot('/api/ws/wholesale/stock', { product_id: 'x', mode: 'add', qty: 1 });
  assert.equal(r.status, 409);
  assert.match(r.body.error, /Wholesale/);
});

test('settings save invoice details and turning on wholesale adds its companions', async () => {
  const f = await confirmAndOpen();
  ok(await f.pilot('/api/ws/setup', { companyName: 'Toy Hub', currency: 'QAR' }));
  const p = ok(await f.pilot('/api/ws/profile', { modules: ['wholesale'], invoiceSettings: { prefix: 'TH-', taxRate: '5', paymentDetails: 'QNB 1234', address: 'Doha' } })).profile;
  assert.deepEqual([...p.modules].sort(), ['catalog', 'purchasing', 'sales', 'wholesale']);
  assert.deepEqual(p.invoiceSettings, { prefix: 'TH-', taxRate: 5, paymentDetails: 'QNB 1234', address: 'Doha' });
  assert.equal((await f.pilot('/api/ws/profile', { invoiceSettings: { taxRate: 150 } })).status, 400);
  assert.equal((await f.pilot('/api/ws/profile', { invoiceSettings: { colour: 'red' } })).status, 400);
});

test('bulk upload adds and updates products, creates categories, and records opening stock', async () => {
  const f = await workspace();
  const rows = [
    { sku: 'blk-1', name: 'Rainbow Blocks', category: 'Building', case_pack: '12', cost: '8.40', price: 'QAR 13.20', stock: '120', reorder_at: 24 },
    { sku: 'PLS-2', name: 'Fox Plush', category: 'building', price: 9.6, stock: 40 },
    { sku: 'BAD-3', name: 'Broken', price: 'twelve' },
    { sku: 'NONAME' },
  ];
  const out = ok(await f.pilot('/api/ws/wholesale/import', { kind: 'product', rows }));
  assert.deepEqual({ added: out.result.added, updated: out.result.updated }, { added: 2, updated: 0 });
  assert.equal(out.result.skipped.length, 2);
  assert.deepEqual(out.result.skipped.map(s => s.row), [4, 5], 'rows are numbered as in the sheet');
  const blocks = out.records.find(r => r.type === 'product' && r.sku === 'BLK-1');
  assert.equal(blocks.price, 13.2); assert.equal(blocks.stock, 120); assert.equal(blocks.case_pack, 12);
  assert.equal(blocks.moves[0].kind, 'opening');
  assert.equal(blocks.currency, 'QAR');
  assert.equal(out.records.filter(r => r.type === 'category').length, 1, 'one category, matched without case');
  // Same rows again: nothing changes. A new price and count update in place.
  const again = ok(await f.pilot('/api/ws/wholesale/import', { kind: 'product', rows: rows.slice(0, 2) }));
  assert.equal(again.result.unchanged, 2);
  const upd = ok(await f.pilot('/api/ws/wholesale/import', { kind: 'product', rows: [{ sku: 'BLK-1', price: 14, stock: 100 }] }));
  const b2 = upd.records.find(r => r.sku === 'BLK-1');
  assert.equal(b2.price, 14); assert.equal(b2.stock, 100); assert.equal(b2.moves[0].kind, 'count'); assert.equal(b2.moves[0].qty, -20);
  assert.equal((await f.pilot('/api/ws/wholesale/import', { kind: 'product', rows: Array(101).fill({ name: 'x' }) })).status, 400);
  assert.equal((await f.pilot('/api/ws/wholesale/import', { kind: 'spaceships', rows: [{}] })).status, 400);
});

test('customers upload with a price tier; invoice takes stock out at the tier price; cancel puts it back', async () => {
  const f = await workspace();
  ok(await f.pilot('/api/ws/profile', { invoiceSettings: { prefix: 'LT-', taxRate: 0 } }));
  const tier = ok(await f.pilot('/api/ws/r/price_list', { name: 'Key accounts', discount: 10 })).record;
  let recs = ok(await f.pilot('/api/ws/wholesale/import', { kind: 'product', rows: [{ sku: 'A1', name: 'Puzzle', price: 20, cost: 12, stock: 50 }, { sku: 'B2', name: 'Kite', price: 10, stock: 5 }] })).records;
  recs = ok(await f.pilot('/api/ws/wholesale/import', { kind: 'customer', rows: [{ name: 'Doha Toy Store', phone: '+974 5555 1234', terms_days: '30', credit_limit: 5000, price_list: 'key accounts' }] })).records;
  const cust = recs.find(r => r.type === 'customer');
  assert.equal(cust.price_list, tier.id);
  const puzzle = recs.find(r => r.sku === 'A1'), kite = recs.find(r => r.sku === 'B2');
  const short = await f.pilot('/api/ws/wholesale/invoices', { customer_id: cust.id, lines: [{ product_id: kite.id, qty: 6, price: 9 }] });
  assert.equal(short.status, 409); assert.match(short.body.error, /Not enough stock for Kite/);
  const out = ok(await f.pilot('/api/ws/wholesale/invoices', { customer_id: cust.id, tax_rate: 5, issued: '2026-12-01', lines: [{ product_id: puzzle.id, qty: 12, price: 18 }, { product_id: kite.id, qty: 5, price: 9 }] }));
  const inv = out.invoice;
  assert.equal(inv.number, 'LT-1001');
  assert.equal(inv.due, '2026-12-31', 'customer terms set the due date');
  assert.deepEqual([inv.subtotal, inv.tax, inv.amount], [261, 13.05, 274.05]);
  assert.equal(inv.status, 'sent'); assert.equal(inv.currency, 'QAR');
  assert.equal(out.records.find(r => r.id === puzzle.id).stock, 38);
  assert.equal(out.records.find(r => r.id === kite.id).stock, 0);
  assert.equal(out.records.find(r => r.id === kite.id).moves[0].kind, 'sale');
  assert.equal((await f.pilot('/api/ws/wholesale/invoices', { customer_id: cust.id, number: 'LT-1001', lines: [{ product_id: puzzle.id, qty: 1, price: 1 }] })).status, 409, 'numbers stay unique');
  // A paid invoice cannot be cancelled; an unpaid one can, and the stock comes back.
  const paid = ok(await f.pilot(`/api/ws/payments/invoice/${inv.id}`, { amount: 10, revision: inv.revision })).record;
  assert.equal((await f.pilot(`/api/ws/wholesale/invoices/${inv.id}/cancel`, {})).status, 409);
  const unpaid = ok(await f.pilot(`/api/ws/payments/invoice/${inv.id}/remove`, { payment_id: paid.payments[0].id, revision: paid.revision })).record;
  const back = ok(await f.pilot(`/api/ws/wholesale/invoices/${inv.id}/cancel`, { revision: unpaid.revision }));
  assert.ok(!back.records.some(r => r.id === inv.id));
  assert.equal(back.records.find(r => r.id === puzzle.id).stock, 50);
  assert.equal(back.records.find(r => r.id === kite.id).moves[0].kind, 'return');
});

test('receiving stock on a bill adds stock, averages the cost and adds a payable', async () => {
  const f = await workspace();
  const recs = ok(await f.pilot('/api/ws/wholesale/import', { kind: 'product', rows: [{ sku: 'C3', name: 'Robot kit', cost: 20, price: 35, stock: 10 }] })).records;
  const robot = recs.find(r => r.sku === 'C3');
  const out = ok(await f.pilot('/api/ws/wholesale/receive', { supplier: 'Northstar Toys', number: 'NS-1', date: '2026-12-01', lines: [{ product_id: robot.id, qty: 10, cost: 26 }] }));
  const p = out.records.find(r => r.id === robot.id);
  assert.equal(p.stock, 20); assert.equal(p.cost, 23); assert.equal(p.moves[0].kind, 'purchase');
  assert.equal(out.bill.amount, 260); assert.equal(out.bill.status, 'unpaid'); assert.equal(out.bill.due, '2026-12-31');
  assert.ok(out.records.some(r => r.type === 'supplier' && r.name === 'Northstar Toys'), 'a new supplier is added');
  assert.equal((await f.pilot('/api/ws/wholesale/receive', { supplier: 'northstar toys', number: 'NS-1', lines: [{ product_id: robot.id, qty: 1, cost: 1 }] })).status, 409, 'no duplicate bill');
});

test('buying in AED and selling in QAR: bills stay in AED, product cost is converted at the saved rate', async () => {
  const f = await workspace();
  assert.equal((await f.pilot('/api/ws/profile', { purchaseCurrency: 'XYZ' })).status, 400);
  assert.equal((await f.pilot('/api/ws/profile', { fxRate: -1 })).status, 400);
  const prof = ok(await f.pilot('/api/ws/profile', { purchaseCurrency: 'AED' })).profile;
  assert.equal(prof.purchaseCurrency, 'AED'); assert.equal(prof.currency, 'QAR');
  const recs = ok(await f.pilot('/api/ws/wholesale/import', { kind: 'product', rows: [{ sku: 'RC1', name: 'Rocket car', price: 79, stock: 0 }] })).records;
  const car = recs.find(r => r.sku === 'RC1');
  // No rate sent: the peg is used (AED 1 = QAR 0.99115).
  const out = ok(await f.pilot('/api/ws/wholesale/receive', { supplier: 'Top Gear Dubai', number: 'TG-1', date: '2026-12-01', lines: [{ product_id: car.id, qty: 10, cost: 40 }] }));
  assert.equal(out.bill.currency, 'AED'); assert.equal(out.bill.amount, 400);
  assert.equal(out.bill.fx_rate, 0.99115); assert.equal(out.bill.fx_to, 'QAR'); assert.equal(out.bill.amount_local, 396.46);
  assert.equal(out.bill.lines[0].cost, 40); assert.equal(out.bill.lines[0].cost_local, 39.65);
  let p = out.records.find(r => r.id === car.id);
  assert.equal(p.cost, 39.65, 'product cost is in QAR'); assert.equal(p.stock, 10);
  assert.match(p.moves[0].note, /AED 40\.00 at 0\.99115 = QAR 39\.65/);
  // A rate from the bank, typed on the receipt, is used and saved.
  const second = ok(await f.pilot('/api/ws/wholesale/receive', { supplier: 'Top Gear Dubai', number: 'TG-2', fx_rate: '1.1', lines: [{ product_id: car.id, qty: 10, cost: 50 }] }));
  p = second.records.find(r => r.id === car.id);
  assert.equal(second.bill.fx_rate, 1.1);
  assert.equal(p.cost, Math.round(((10 * 39.65 + 10 * 55) / 20) * 100) / 100);
  assert.equal((await f.pilot('/api/ws/wholesale/receive', { supplier: 'Top Gear Dubai', fx_rate: 'abc', lines: [{ product_id: car.id, qty: 1, cost: 1 }] })).status, 400);
  // Bills and purchase orders typed by hand are saved in AED; customer invoices stay in QAR.
  assert.equal(ok(await f.pilot('/api/ws/r/bill', { supplier: 'Top Gear Dubai', amount: 120 })).record.currency, 'AED');
  assert.equal(ok(await f.pilot('/api/ws/r/purchase_order', { supplier: 'Top Gear Dubai', amount: 900 })).record.currency, 'AED');
  assert.equal(ok(await f.pilot('/api/ws/r/invoice', { customer: 'Toy Town Doha', amount: 500 })).record.currency, 'QAR');
  // A rate saved in Settings (the same body the Settings form sends) is used when a receipt gives none.
  assert.equal(ok(await f.pilot('/api/ws/profile', { companyName: 'Little Toys Trading', currency: 'QAR', purchaseCurrency: 'AED', fxRate: 0.99 })).profile.fxRate, 0.99);
  assert.equal(ok(await f.pilot('/api/ws/wholesale/receive', { supplier: 'Top Gear Dubai', number: 'TG-3', lines: [{ product_id: car.id, qty: 1, cost: 100 }] })).bill.fx_rate, 0.99);
  // Clearing the purchase currency goes back to one currency: new bills are in QAR again.
  ok(await f.pilot('/api/ws/profile', { purchaseCurrency: '' }));
  assert.equal(ok(await f.pilot('/api/ws/r/bill', { supplier: 'Doha Print', amount: 50 })).record.currency, 'QAR');
});

test('freight and customs are spread over the lines by value and added to each unit cost (landed cost)', async () => {
  const f = await workspace();
  ok(await f.pilot('/api/ws/profile', { purchaseCurrency: 'AED', fxRate: 1 }));
  const recs = ok(await f.pilot('/api/ws/wholesale/import', { kind: 'product', rows: [{ sku: 'RC', name: 'Ride-on car', price: 400, stock: 0 }, { sku: 'DL', name: 'Doll', price: 60, stock: 0 }] })).records;
  const car = recs.find(r => r.sku === 'RC'), doll = recs.find(r => r.sku === 'DL');
  // Goods: 10 cars × 300 and 100 dolls × 30, 3000 each. Freight 400 + customs 300 = 700, split 350 / 350 by value.
  const out = ok(await f.pilot('/api/ws/wholesale/receive', { supplier: 'Dubai Toys LLC', number: 'DX-1', date: '2026-12-01', freight: '400', customs: '300', lines: [{ product_id: car.id, qty: 10, cost: 300 }, { product_id: doll.id, qty: 100, cost: 30 }] }));
  assert.equal(out.records.find(r => r.id === car.id).cost, 335, '300 + 350 ÷ 10 cars');
  assert.equal(out.records.find(r => r.id === doll.id).cost, 33.5, '30 + 350 ÷ 100 dolls');
  assert.equal(out.bill.amount, 6000, 'the supplier bill stays what the supplier billed');
  assert.equal(out.bill.freight, 400); assert.equal(out.bill.customs, 300); assert.equal(out.bill.landed_currency, 'QAR');
  assert.equal(out.bill.lines[0].landed_unit, 35);
  assert.match(out.records.find(r => r.id === car.id).moves[0].note, /\+ QAR 35\.00 freight and customs/);
  // Without them nothing changes, and a bad number is refused.
  const plain = ok(await f.pilot('/api/ws/wholesale/receive', { supplier: 'Dubai Toys LLC', number: 'DX-2', lines: [{ product_id: doll.id, qty: 100, cost: 35 }] }));
  assert.equal(plain.records.find(r => r.id === doll.id).cost, 34.25, 'average of 33.50 and 35'); assert.equal(plain.bill.freight, undefined);
  assert.equal((await f.pilot('/api/ws/wholesale/receive', { supplier: 'Dubai Toys LLC', freight: '-5', lines: [{ product_id: doll.id, qty: 1, cost: 1 }] })).status, 400);
});

test('stock adjustments and stock-count upload keep a movement history and never go below zero', async () => {
  const f = await workspace();
  const recs = ok(await f.pilot('/api/ws/wholesale/import', { kind: 'product', rows: [{ sku: 'D4', name: 'Ball', stock: 8 }] })).records;
  const ball = recs.find(r => r.sku === 'D4');
  assert.equal((await f.pilot('/api/ws/wholesale/stock', { product_id: ball.id, mode: 'remove', qty: 9 })).status, 400);
  let out = ok(await f.pilot('/api/ws/wholesale/stock', { product_id: ball.id, mode: 'remove', qty: 2, reason: 'Damaged' }));
  assert.equal(out.product.stock, 6); assert.equal(out.product.moves[0].ref, 'Damaged');
  out = ok(await f.pilot('/api/ws/wholesale/import', { kind: 'stock', rows: [{ sku: 'd4', stock: 11 }, { sku: 'ZZZ', stock: 1 }] }));
  assert.equal(out.result.updated, 1); assert.equal(out.result.skipped.length, 1);
  assert.equal(out.records.find(r => r.id === ball.id).stock, 11);
});

test('a product’s first cost price fills the blank cost on its earlier sale lines, and never overwrites one', async () => {
  const f = await workspace();
  let recs = ok(await f.pilot('/api/ws/wholesale/import', { kind: 'product', rows: [{ sku: 'P1', name: 'Pool table', price: 395, stock: 30 }, { sku: 'C1', name: 'Car', price: 80, cost: 40, stock: 30 }] })).records;
  const pool = recs.find(r => r.sku === 'P1'), car = recs.find(r => r.sku === 'C1');
  const cust = ok(await f.pilot('/api/ws/r/customer', { name: 'Hamleys' })).record;
  const inv = ok(await f.pilot('/api/ws/wholesale/invoices', { customer_id: cust.id, lines: [{ product_id: pool.id, qty: 6, price: 395 }, { product_id: car.id, qty: 2, price: 80 }] })).invoice;
  assert.equal(inv.lines[0].cost, null);
  const latest = ok(await f.pilot('/api/ws')).records.find(r => r.id === pool.id);
  const saved = ok(await f.pilot(`/api/ws/r/product/${pool.id}`, { cost: 228.96, revision: latest.revision }));
  assert.equal(saved.backfilled, 1);
  const after = ok(await f.pilot('/api/ws')).records.find(r => r.id === inv.id);
  assert.deepEqual(after.lines.map(l => l.cost), [228.96, 40]);
  const again = ok(await f.pilot(`/api/ws/r/product/${pool.id}`, { cost: 250, revision: saved.record.revision }));
  assert.equal(again.backfilled, undefined, 'only the first cost fills old lines');
  assert.equal(ok(await f.pilot('/api/ws')).records.find(r => r.id === inv.id).lines[0].cost, 228.96);
});
