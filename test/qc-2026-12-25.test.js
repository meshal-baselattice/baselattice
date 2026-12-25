/* QC of 25 Dec 2026 (bug sheet B122–B163): the server side of the fixes. Pure functions, no store. */
import { test } from 'node:test';
import assert from 'node:assert/strict';

Object.assign(process.env, {
  AWS_LAMBDA_FUNCTION_NAME: 'baselattice-qc-1225-test', AI_MODE: 'mock', TABLE_NAME: '', WORKER_FUNCTION: '', MAIL_FROM: '',
  ADMIN_PASSWORD: 'qc-1225-test-admin-password', SESSION_SECRET: 'q'.repeat(40), PUBLIC_URL: 'http://localhost', GTM_ID: '', META_PIXEL_ID: '',
});
const { storyOf, excerpt, withRollups, distinctLabels, linkCurrency } = await import('../server/made.js');
const { businessMemory } = await import('../server/business-memory.js');

const F = (key, label, type, extra = {}) => ({ key, label, type, required: false, list: false, options: [], ref: '', help: '', ...extra });

test('B132: Memory calls a module and its records by name and says what changed in owner words', () => {
  const spec = { key: 'consignment', name: 'Consignment stock', entities: [{ key: 'item', name: 'Item', plural: 'Items', title: 'name', fields: [F('name', 'Name', 'text')] }] };
  const records = [
    { type: 'made_module', id: 'm1', key: 'consignment', status: 'ACTIVE', spec, updated_at: '2026-12-24T10:00:00Z' },
    { type: 'made_module', id: 'm0', key: 'consignment', status: 'RETIRED', spec: { ...spec, name: 'Consignment' }, updated_at: '2026-12-20T10:00:00Z' },
    { type: 'made', id: 'r1', app: 'consignment', entity: 'item', values: { name: 'Seiko Presage' }, updated_at: '2026-12-24T11:00:00Z' },
    { type: 'made', id: 'r2', app: 'consignment', entity: 'item', values: {}, updated_at: '2026-12-24T11:30:00Z' },
  ];
  const events = [{ id: 'change-1', kind: 'record_change', title: 'Updated made module', text: 'made_module', recordType: 'made_module', recordId: 'm1', capturedAt: '2026-12-24T12:00:00Z', source: 'workspace', truthStatus: 'recorded_action' },
    { id: 'change-2', kind: 'record_change', title: 'Added invoice', text: 'INV-7', recordType: 'invoice', recordId: 'i7', capturedAt: '2026-12-24T12:30:00Z', source: 'workspace', truthStatus: 'recorded_action' }];
  const items = businessMemory({ records, events, limit: 20 }).items;
  const by = id => items.find(i => i.id === id);
  assert.equal(by('change-1').title, 'Changed module');
  assert.equal(by('change-1').text, 'Consignment stock', 'the module by its name, never "made_module"');
  assert.deepEqual([by('change-2').title, by('change-2').text], ['Added invoice', 'INV-7'], 'other changes keep their words and label');
  assert.deepEqual([by('record-made_module-m1').title, by('record-made_module-m1').text], ['Consignment stock', 'module · in use']);
  assert.equal(by('record-made_module-m0').text, 'module · replaced by a newer version');
  assert.deepEqual([by('record-made-r1').title, by('record-made-r1').text], ['Seiko Presage', 'record']);
  assert.equal(by('record-made-r2').title, 'Item in Consignment stock', 'a record without a name says what it is');
  assert.ok(!/made[_ ]module/.test(items.map(i => `${i.title} ${i.text}`).join(' ')), 'no key in the words the owner reads');
});

test('B135: a formula is worked out again when the record is read, for a record saved before the formula', () => {
  const spec = { key: 'wholesale', name: 'Wholesale', entities: [{ key: 'customer', name: 'Customer', title: 'name', fields: [F('name', 'Name', 'text'), F('credit_limit', 'Credit limit', 'money'), F('owed', 'Owed', 'money'), F('credit_left', 'Credit left', 'money', { formula: 'credit_limit - owed' })] }] };
  const old = { type: 'made', id: 'c1', app: 'wholesale', entity: 'customer', values: { name: 'Walk-in Customer Karama', credit_limit: 0 } };
  const [read] = withRollups([old], [spec]);
  assert.equal(read.values.credit_left, 0, 'Credit left reads AED 0.00 in the record, as in Edit, not empty');
  const [other] = withRollups([{ ...old, values: { name: 'Gulf Petro', credit_limit: 15000, owed: 2500 } }], [spec]);
  assert.equal(other.values.credit_left, 12500);
});

test('B143: a story line starts at a word, and a reply that only looked the record up for something else is left out', () => {
  assert.equal(excerpt('The opening amount is unknown, so I left it empty for now.', 6, 30).startsWith('…ening'), false);
  const spec = { key: 'wholesale', name: 'Wholesale', entities: [{ key: 'invoice', name: 'Invoice', title: 'number', fields: [F('number', 'Number', 'text')] }] };
  const inv = { type: 'made', id: 'i1', app: 'wholesale', entity: 'invoice', values: { number: 'TH-INV-2612-0001' }, created_at: '2026-12-20T10:00:00Z' };
  const messages = [
    { role: 'user', content: 'Is Karama losing money?', created_at: '2026-12-24T10:00:00Z' },
    { role: 'assistant', content: 'I can’t tell yet. Karama has no sales or costs recorded.', sources: [{ type: 'made', id: 'i1' }], created_at: '2026-12-24T10:00:01Z' },
    { role: 'user', content: 'What is on TH-INV-2612-0001?', created_at: '2026-12-24T11:00:00Z' },
    { role: 'assistant', content: 'Two watches for Oasis Telecom.', sources: [{ type: 'made', id: 'i1' }], created_at: '2026-12-24T11:00:01Z' },
  ];
  const chats = storyOf(inv, { records: [inv], specs: [spec], messages }).items.filter(i => i.kind === 'chat').map(i => i.text);
  assert.deepEqual(chats, ['Two watches for Oasis Telecom.', 'What is on TH-INV-2612-0001?']);
});

test('B144: a linked record named by a date reads as one in the story', () => {
  const specs = [{ key: 'vehicles', name: 'Vehicles', entities: [
    { key: 'vehicle', name: 'Vehicle', title: 'plate', fields: [F('plate', 'Plate', 'text')] },
    { key: 'daylog', name: 'Vehicle day log', title: 'day', fields: [F('day', 'Day', 'date'), F('vehicle', 'Vehicle', 'ref', { ref: 'vehicle' })] }] }];
  const van = { type: 'made', id: 'v1', app: 'vehicles', entity: 'vehicle', values: { plate: 'DXB 12345' }, created_at: '2026-12-01T10:00:00Z' };
  const log = { type: 'made', id: 'l1', app: 'vehicles', entity: 'daylog', values: { day: '2026-12-24', vehicle: 'v1' }, created_at: '2026-12-24T10:00:00Z' };
  const link = storyOf(van, { records: [van, log], specs }).items.find(i => i.kind === 'link');
  assert.equal(link.title, '24 December 2026');
});

test('B137: two fields of a list never share a name; the currency in the key says the difference', () => {
  const fields = [F('price', 'Wholesale price', 'money'), F('price_qar', 'Wholesale price', 'money'), F('amount', 'Amount', 'money'), F('amount_2', 'Amount', 'money'), F('name', 'Name', 'text')];
  const named = distinctLabels(fields).map(f => f.label);
  assert.deepEqual(named, ['Wholesale price', 'Wholesale price (QAR)', 'Amount', 'Amount 2', 'Name']);
  assert.deepEqual(distinctLabels(distinctLabels(fields)).map(f => f.label), named, 'idempotent');
  const e = linkCurrency({ key: 'product', fields });
  assert.equal(e.fields.find(f => f.key === 'price_qar').currency_code, 'QAR', 'and the amount is in that currency');
  const plain = [F('a', 'Cost', 'money'), F('b', 'Price', 'money')];
  assert.equal(distinctLabels(plain), plain, 'a list with different names is left as it is');
});
