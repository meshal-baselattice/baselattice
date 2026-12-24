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

test('the same list named with its words in another order keeps its key (B109)', () => {
  // The live change came back with "Repair or return" for the list called "Return or repair".
  const old = made.designSpec({ intro: '', cannot: [], modules: [M('repairs', [E('ticket', 'other', 'Return or repair', 'Returns and repairs', 'number', [F('number', 'Ticket number', 'text')])])] }).modules;
  const design = made.designSpec({ intro: '', cannot: [], modules: [M('repairs', [E('case', 'other', 'Repair or return', 'Repairs and returns', 'number', [F('number', 'Ticket number', 'text'), F('condition', 'Condition', 'select', { options: ['Good', 'Damaged'] })])])] }, old);
  assert.deepEqual(design.modules[0].entities.map(e => e.key), ['ticket']);
  // Other words are another list.
  const other = made.designSpec({ intro: '', cannot: [], modules: [M('repairs', [E('ticket', 'other', 'Return or repair', 'Returns and repairs', 'number', [F('number', 'Ticket number', 'text')]),
    E('part', 'other', 'Spare part', 'Spare parts', 'what', [F('what', 'What', 'text')])])] }, old);
  assert.deepEqual(other.modules[0].entities.map(e => e.key), ['ticket', 'part']);
});

test('the designer sees the module it changes whole, however many modules there are (B109)', () => {
  const big = (key, name, n) => ({ ...current[0], key, name, purpose: `${name}. ${'Kept with care. '.repeat(n)}` });
  // Seven modules that fit are all given whole, as they are.
  const few = ['wholesale', 'stock', 'purchasing', 'shipments', 'repairs', 'doha', 'specials'].map((k, i) => big(k, `Module ${i}`, 300));
  const all = made.modulesForDesign(few, 'Change Module 4: add Damaged');
  assert.deepEqual(all.part, []);
  assert.deepEqual(JSON.parse(all.text), few, 'nothing cut');
  assert.ok(all.text.length > 20000, 'more than the old 20,000 characters');
  // Past the room: the ones the request names go whole, the others in outline or by name, and nothing is cut in half.
  const many = Array.from({ length: 260 }, (_, i) => big(`m${i}`, `Module ${i}`, 160));
  many[200] = { ...big('repairs', 'Returns and repairs', 160) };
  const shown = made.modulesForDesign(many, 'Build what I just agreed: Change Returns and repairs: add a Damaged condition.');
  assert.ok(shown.text.length <= made.DESIGN_ROOM, 'within the room');
  const list = JSON.parse(shown.text);
  assert.equal(list.length, 260, 'every module is there, at least by name');
  assert.deepEqual(list.find(m => m.key === 'repairs'), many[200], 'the module asked about, whole');
  assert.ok(!shown.part.includes('repairs') && shown.part.length === 259);
  assert.ok(list.filter(m => m.outline && m.entities).length > 0 && list.filter(m => m.outline && !m.entities).length > 0, 'outlines while they fit, then names');
  const outline = list.find(m => m.outline && m.entities);
  assert.deepEqual(outline.entities[1].fields.map(f => f.key), ['number', 'product', 'qty', 'status'], 'an outline keeps every list and field, to link to');
  assert.equal(outline.entities[1].fields[1].ref, 'repairs.product');
});

test('a module the designer saw only in part is left as it is, and the owner is told (B109)', () => {
  const design = { modules: [{ key: 'repairs', name: 'Returns and repairs', entities: [] }, { key: 'specials', name: 'Special orders', entities: [] }], cannot: [] };
  const left = made.leaveUnseen(design, ['repairs', 'stock'], [{ key: 'repairs', name: 'Returns and repairs' }, { key: 'stock', name: 'Products and stock' }]);
  assert.deepEqual(left, ['Returns and repairs']);
  assert.deepEqual(design.modules.map(m => m.key), ['specials'], 'the new module is still made');
  assert.deepEqual(design.cannot, [{ need: 'Changing Returns and repairs', why: 'only part of it was in front of me, so I left it as it is. Ask me for that change on its own' }]);
  assert.deepEqual(made.leaveUnseen(design, [], []), []);
});
