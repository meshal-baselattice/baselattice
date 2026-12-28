/* Rodo fills a record's rows from chat (Time House test, 23 Dec 2026, B36/B69/B78). He said "I've saved one stock move
   … with all 10 lines" while the rows could not be sent at all: the move was saved empty. Now rows travel with the
   record, links are found by name or code, a row that names nothing is left out and named, and the message counts
   the rows that were really saved. Mock AI, in-memory store. */
import { test } from 'node:test';
import assert from 'node:assert/strict';

Object.assign(process.env, {
  AWS_LAMBDA_FUNCTION_NAME: 'baselattice-chat-rows-test', AI_MODE: 'mock', TABLE_NAME: '', WORKER_FUNCTION: '', MAIL_FROM: '',
  ADMIN_PASSWORD: 'chat-rows-test-admin-password', SESSION_SECRET: 'r'.repeat(40), PUBLIC_URL: 'http://localhost', GTM_ID: '', META_PIXEL_ID: '',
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
  const ip = `203.0.113.${100 + ++n}`;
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
  const spec = made.designSpec({ intro: '', cannot: [], modules: [{ key: 'stock', name: 'Stock', purpose: 'Products and their moves.', icon: 'box', why: 'x', level_hint: 1, needs: [], books: '[]', rules: '[]', moves: '[]',
    entities: [E('product', 'Product', 'Products', 'name', [F('name', 'Name', 'text', { required: true }), F('code', 'Code', 'text')]),
      E('move', 'Stock move', 'Stock moves', 'note', [F('note', 'Note', 'text'), F('items', 'Items', 'lines', { list: false, columns: [
        { key: 'product', label: 'Product', type: 'ref', options: [], ref: 'product', fill_from: '', formula: '' },
        { key: 'qty', label: 'Quantity', type: 'number', options: [], ref: '', fill_from: '', formula: '' }] })])] }] }).modules[0];
  await store.wsCreate(s.id, { type: 'made_module', key: 'stock', version: 1, spec, decision: { level: 'instant', reasons: [] }, status: 'ACTIVE', data: { status: 'done' }, history: [] });
  const ks = ok(await p('/api/ws/made/r', { app: 'stock', entity: 'product', values: { name: 'Kenneth Scott watch', code: 'KS-1' } })).record;
  const av = ok(await p('/api/ws/made/r', { app: 'stock', entity: 'product', values: { name: 'Aviator', code: 'AV-2' } })).record;
  return { p, id: s.id, ks, av };
}

test('rows from chat: found by code or name, saved with the record, and counted in what BaseLattice says', async () => {
  const { p, id, ks, av } = await workspace();
  const reply = ok(await p('/api/assistant', { text: 'add stock move with rows: KS-1 x 4, aviator x 3, NOPE-9 x 2' }));
  const last = (reply.messages || (await p('/api/assistant')).body.messages).at(-1);
  assert.match(last.content, /Added 1 to Stock moves \(2 rows\)\./, last.content);
  assert.match(last.content, /1 row of Items left out, not found: NOPE-9\./, 'the row that names nothing is said, not saved half empty');
  const move = (await store.wsList(id)).find(r => r.type === 'made' && r.entity === 'move');
  assert.deepEqual(move.values.items.map(r => [r.product, r.qty]), [[ks.id, 4], [av.id, 3]]);
});

test('the card shows how many rows; the teammate path finds links and rows by name too', async () => {
  const { id, ks, av } = await workspace();
  const records = await store.wsList(id);
  const card = made.madeProposal(records, { op: 'add', type: 'made', list: 'stock.move', fields_json: JSON.stringify({ note: 'Opening Karama', items: [{ product: 'Kenneth Scott watch', qty: '1,200' }, { product: 'AV-2', qty: 5 }] }) }, { currency: 'AED' });
  assert.equal(card.fields.Items, 'Kenneth Scott watch × 1,200, Aviator × 5', 'what is on it, not how many rows');
  assert.deepEqual(card.values.items, [{ product: ks.id, qty: 1200 }, { product: av.id, qty: 5 }], 'a count with a thousands comma is a number');
  // Older replies may put the rows in lines_json when the list has one rows field.
  const old = made.madeProposal(records, { op: 'add', type: 'made', list: 'stock.move', fields_json: '{}', lines_json: JSON.stringify([{ product: 'KS-1', qty: 2 }]) }, {});
  assert.deepEqual(old.values.items, [{ product: ks.id, qty: 2 }]);
  const saved = await made.addMadeRecords(id, [{ app: 'stock', entity: 'move', values: { note: 'From Sana', items: [{ product: 'AV-2', qty: 1 }, { product: 'Missing', qty: 9 }] } }]);
  assert.equal(saved.added.length, 1);
  assert.deepEqual(saved.notes, ['1 row of Items left out, not found: Missing.']);
  const rec = (await store.wsList(id)).find(r => r.id === saved.results[0]);
  assert.deepEqual(rec.values.items, [{ product: av.id, qty: 1 }]);
});
