/* A change keeps the module and the lists it changes (Time House test, 24 Dec 2026, B102/B105). Asked to add "Damaged"
   to Returns and repairs (key repairs), Rodo's design came back as a new module "returns" with the same name: it waited
   with the team as a name clash, the owner saw two "Returns and repairs", and every later change to the real one was
   stopped by the clash; a reminder rebuilt its list under a new key, which would have hidden the saved tickets. */
import { test } from 'node:test';
import assert from 'node:assert/strict';

Object.assign(process.env, { AI_MODE: 'mock', TABLE_NAME: '', WORKER_FUNCTION: '', MAIL_FROM: '', SESSION_SECRET: 'k'.repeat(40), PUBLIC_URL: 'http://localhost' });
const made = await import('../server/made.js');

const F = (key, label, type, extra = {}) => ({ key, label, type, required: false, list: true, options: [], ref: '', help: '', number_format: '', number_reset: 'period', fill_from: '', formula: '', columns: [], rows_from: '', book: '', ...extra });
const E = (key, base, name, plural, title, fields) => ({ key, base, role: base === 'item' ? 'product' : 'other', name, plural, intro: '', empty: '', add: `Add ${name.toLowerCase()}`, title, contact: '[]', copy_to: '', open: 'page', fields: JSON.stringify(fields),
  period: { on: false, start: '', end: '', soon_days: 14, active: '', soon: '', ended: '' }, due: { on: false, field: '', done: '', label: '' }, document: { on: false, name: '', template: '', color: '' }, tiles: [] });
const M = (key, entities, extra = {}) => ({ key, name: 'Returns and repairs', purpose: 'Watches back from customers.', icon: 'tools', why: 'x', level_hint: 1, needs: [], books: '[]', rules: '[]', moves: '[]', entities, ...extra });

const current = made.designSpec({ intro: '', cannot: [], modules: [M('repairs', [
  E('product', 'item', 'Watch', 'Watches', 'name', [F('name', 'Name', 'text', { required: true }), F('stock', 'On hand', 'number', { book: 'stock:on_hand' })]),
  E('ticket', 'other', 'Ticket', 'Tickets', 'number', [F('number', 'Ticket number', 'text'), F('product', 'Watch', 'ref', { ref: 'product' }), F('qty', 'Quantity', 'number'),
    F('status', 'Status', 'select', { options: ['Received', 'Checking', 'Back in stock'] })]),
], { books: JSON.stringify([{ key: 'stock', label: 'Stock', item: 'product', place: '' }]),
  rules: JSON.stringify([{ entity: 'ticket', book: 'stock', kind: 'on_hand', sign: 'add', item: 'product', qty: 'qty', place: '', when_field: 'status', when_values: ['Back in stock'], label: 'Back in stock' }]) })] }).modules;

test('a change named like a module the owner has keeps its key, its lists’ keys, and every link to them', () => {
  // The change as it came back: new keys for the same module and the same list, links written with the new keys.
  const design = made.designSpec({ intro: '', cannot: [], modules: [M('returns', [
    E('product', 'item', 'Watch', 'Watches', 'name', [F('name', 'Name', 'text', { required: true }), F('stock', 'On hand', 'number', { book: 'returns.stock:on_hand' })]),
    E('return', 'other', 'Ticket', 'Tickets', 'number', [F('number', 'Ticket number', 'text'), F('product', 'Watch', 'ref', { ref: 'returns.product' }), F('qty', 'Quantity', 'number'),
      F('status', 'Status', 'select', { options: ['Received', 'Back in stock', 'Damaged'] })]),
    E('part', 'other', 'Part', 'Parts', 'what', [F('what', 'What', 'text'), F('ticket', 'Ticket', 'ref', { ref: 'return' })]),
  ], { books: JSON.stringify([{ key: 'stock', label: 'Stock', item: 'returns.product', place: '' }]),
    rules: JSON.stringify([{ entity: 'return', book: 'returns.stock', kind: 'on_hand', sign: 'add', item: 'product', qty: 'qty', place: '', when_field: 'status', when_values: ['Back in stock'], label: 'Back in stock' }]),
    moves: JSON.stringify([{ entity: 'return', field: 'status', from: 'Checking', to: 'Received' }]) })] }, current);
  const [m] = design.modules;
  assert.equal(m.key, 'repairs', 'the module the owner has, not a second one');
  assert.deepEqual(m.entities.map(e => e.key), ['product', 'ticket', 'part'], 'the tickets list keeps its key, so its records stay in view');
  const field = (e, k) => m.entities.find(x => x.key === e).fields.find(f => f.key === k);
  assert.equal(field('ticket', 'product').ref, 'repairs.product');
  assert.equal(field('part', 'ticket').ref, 'repairs.ticket', 'a link to the list by its new key finds it');
  assert.equal(field('product', 'stock').book, 'repairs.stock:on_hand');
  assert.deepEqual(m.books.map(b => b.item), ['repairs.product']);
  assert.deepEqual(m.rules.map(r => [r.entity, r.book]), [['ticket', 'repairs.stock']], 'the stock rule stays on the tickets');
  assert.deepEqual(m.moves, [{ entity: 'ticket', field: 'status', from: 'Checking', to: 'Received' }]);
  // A module with another name is a new module, with its own key.
  const other = made.designSpec({ intro: '', cannot: [], modules: [{ ...M('warranty', [E('claim', 'other', 'Claim', 'Claims', 'what', [F('what', 'What', 'text')])]), name: 'Warranty claims' }] }, current);
  assert.equal(other.modules[0].key, 'warranty');
});

test('a copy that never went live does not stop the live module from changing; two live ones still clash', () => {
  const live = { type: 'made_module', id: 'm1', key: 'repairs', status: 'ACTIVE', spec: current[0] };
  const copy = { type: 'made_module', id: 'm2', key: 'returns', status: 'AWAITING_INTERNAL_REVIEW', spec: { ...current[0], key: 'returns' } };
  assert.equal(made.clashOf([live, copy], current[0]), null, 'a change to the live one goes ahead');
  assert.equal(made.clashOf([live, copy], { ...current[0], key: 'returns' }), 'Another module is already called Returns and repairs.', 'the copy itself still clashes');
  assert.equal(made.clashOf([live, { ...copy, status: 'ACTIVE' }], current[0]), 'Another module is already called Returns and repairs.');
});
