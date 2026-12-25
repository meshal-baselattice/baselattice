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

test('a change keeps who uses the module and every field and list it did not ask to take away (B113)', () => {
  const before = made.designSpec({ intro: '', cannot: [], modules: [M('repairs', [
    E('ticket', 'other', 'Return or repair', 'Returns and repairs', 'number', [F('number', 'Ticket number', 'text'), F('status', 'Status', 'select', { options: ['Received', 'Refunded'] }), F('photo', 'Photo of condition', 'image'), F('notes', 'Notes', 'longtext')]),
    E('part', 'other', 'Spare part', 'Spare parts', 'what', [F('what', 'What', 'text')]),
  ])] }).modules;
  const change = () => made.designSpec({ intro: '', cannot: [], modules: [M('repairs', [
    E('ticket', 'other', 'Return or repair', 'Returns and repairs', 'number', [F('number', 'Ticket number', 'text'), F('condition', 'Condition', 'select', { options: ['Good', 'Damaged'] }), F('status', 'Status', 'select', { options: ['Received', 'Refunded'] }), F('notes_2', 'Notes', 'longtext')]),
  ], { roles: ['sales', 'store'] })] }, before);
  // Made before roles existed: every role used it, and still does after the change.
  const d1 = change();
  const back = made.keepAsAsked(d1, before, 'Change Returns and repairs: add a Condition field (Good or Damaged).');
  assert.equal(d1.modules[0].roles, undefined, 'every role, as before');
  assert.deepEqual(d1.modules[0].entities.map(e => e.key), ['ticket', 'part'], 'the empty list is put back');
  assert.deepEqual(d1.modules[0].entities[0].fields.map(f => f.key), ['number', 'condition', 'status', 'photo', 'notes_2'], 'the photo field back after Status; Notes not twice');
  assert.deepEqual(back, ['Photo of condition', 'Spare parts']);
  // One Product became many items: kept in another form, not put back; a field put back never blocks a save.
  const one = made.designSpec({ intro: '', cannot: [], modules: [M('repairs', [E('ticket', 'other', 'Return or repair', 'Returns and repairs', 'number', [F('number', 'Ticket number', 'text'), F('product', 'Watch', 'ref', { ref: 'ticket', required: true }), F('serial', 'Serial number', 'text', { required: true })])])] }).modules;
  const many = made.designSpec({ intro: '', cannot: [], modules: [M('repairs', [E('ticket', 'other', 'Return or repair', 'Returns and repairs', 'number', [F('number', 'Ticket number', 'text'), F('items', 'Watches', 'lines', { columns: [F('product', 'Watch', 'ref', { ref: 'ticket' }), F('qty', 'Qty', 'number')] })])])] }, one);
  assert.deepEqual(made.keepAsAsked(many, one, 'Change Returns and repairs: several watches on one ticket'), ['Serial number']);
  assert.deepEqual(many.modules[0].entities[0].fields.map(f => [f.key, f.required]), [['number', false], ['serial', false], ['items', false]]);
  // Roles the module had stay as they were; what the request takes away stays away.
  const withRoles = [{ ...before[0], roles: ['sales', 'store', 'accounts'] }];
  const d2 = change();
  made.keepAsAsked(d2, withRoles, 'Replace the Photo of condition with a Condition choice, and remove the Spare parts list.');
  assert.deepEqual(d2.modules[0].roles, ['sales', 'store', 'accounts']);
  assert.deepEqual(d2.modules[0].entities.map(e => e.key), ['ticket']);
  assert.ok(!d2.modules[0].entities[0].fields.some(f => f.key === 'photo'));
  // A new module keeps the roles Rodo suggests.
  const fresh = made.designSpec({ intro: '', cannot: [], modules: [{ ...M('warranty', [E('claim', 'other', 'Claim', 'Claims', 'what', [F('what', 'What', 'text')])], { roles: ['store'] }), name: 'Warranty claims' }] }, before);
  made.keepAsAsked(fresh, before, 'Make Warranty claims');
  assert.deepEqual(fresh.modules[0].roles, ['store']);
});

test('a change keeps field names, choices and stock rules the request does not change; a rule it cannot keep is named (B118)', () => {
  const change = (fields, extra = {}) => made.designSpec({ intro: '', cannot: [], modules: [M('repairs', [
    E('product', 'item', 'Watch', 'Watches', 'name', [F('name', 'Name', 'text', { required: true }), F('stock', 'On hand', 'number', { book: 'stock:on_hand' })]),
    E('ticket', 'other', 'Ticket', 'Tickets', 'number', fields),
  ], { books: JSON.stringify([{ key: 'stock', label: 'Stock', item: 'product', place: '' }]), ...extra })] }, current);
  const swapped = () => [F('number', 'Job number', 'text'), F('product', 'Watch', 'ref', { ref: 'product' }), F('qty', 'Quantity', 'number'),
    F('status', 'Status', 'select', { options: ['Received', 'With supplier', 'Collected'] }), F('phone', 'Customer phone', 'phone')];
  const moves = JSON.stringify([{ entity: 'ticket', field: 'status', from: 'Back in stock', to: 'Collected' }]);
  const ticket = d => d.modules[0].entities.find(e => e.key === 'ticket');
  // Time House, R3: asked for a phone, the change renamed Ticket number, swapped the statuses and dropped the stock rule.
  const d1 = change(swapped(), { moves });
  const back = made.keepAsAsked(d1, current, 'Change Returns and repairs: add a Customer phone field. Keep the Status choices and stock rules as they are.');
  assert.equal(ticket(d1).fields.find(f => f.key === 'number').label, 'Ticket number');
  assert.deepEqual(ticket(d1).fields.find(f => f.key === 'status').options, ['Received', 'Checking', 'Back in stock']);
  assert.deepEqual(d1.modules[0].moves, [], 'no saved value moves');
  assert.deepEqual(d1.modules[0].rules.map(r => r.label), ['Back in stock'], 'the stock rule is back');
  assert.deepEqual([...back], ['Ticket number', 'Status', 'Back in stock']);
  assert.deepEqual(back.lost, []);
  // Asked for the new name and statuses: they stand; the rule's status is gone, so the rule is named.
  const d2 = change(swapped(), { moves });
  const b2 = made.keepAsAsked(d2, current, 'Rename Ticket number to Job number. The statuses become Received, With supplier, Collected.');
  assert.equal(ticket(d2).fields.find(f => f.key === 'number').label, 'Job number');
  assert.deepEqual(ticket(d2).fields.find(f => f.key === 'status').options, ['Received', 'With supplier', 'Collected']);
  assert.equal(d2.modules[0].moves.length, 1);
  assert.deepEqual(b2.lost, ['Back in stock']);
  assert.equal(made.gapWords(b2.lost.map(what => ({ kind: 'rule', what }))), '“Back in stock” would no longer change stock');
  // Asked to take the stock rule away: it stays away, and nothing is named.
  const d3 = change(swapped());
  const b3 = made.keepAsAsked(d3, current, 'Remove the stock rule; everything else stays.');
  assert.equal(d3.modules[0].rules, undefined);
  assert.deepEqual(b3.lost, []);
  // Done says it either way.
  assert.ok(made.specChanges(current[0], d2.modules[0]).includes('“Back in stock” no longer changes stock'));
  assert.ok(made.specChanges(d3.modules[0], current[0]).includes('“Back in stock” now changes stock'));
});

test('an amount already in the home currency needs no rate; a VAT rate is never touched (B119)', () => {
  const d = made.designSpec({ intro: '', cannot: [], modules: [{ ...M('costs', [E('cost', 'other', 'Cost', 'Costs', 'what', [
    F('what', 'What for', 'text'), F('currency', 'Currency', 'select', { options: ['QAR', 'AED'] }), F('amount', 'Amount', 'money'), F('rate', 'Rate to AED', 'number'),
    F('vat_rate', 'VAT rate', 'number'), F('amount_aed', 'Amount AED', 'money', { formula: 'amount * rate' }), F('vat', 'VAT', 'money', { formula: 'amount * vat_rate / 100' }),
    F('items', 'Items', 'lines', { list: false, columns: [F('qty', 'Qty', 'number'), F('cost', 'Unit cost', 'money'), F('value', 'Value AED', 'money', { formula: 'qty * cost * rate' })] }),
  ])]), name: 'Branch costs' }] });
  made.homeCurrencyRate(d, 'AED');
  const e = d.modules[0].entities[0], f = k => e.fields.find(x => x.key === k);
  assert.equal(f('amount_aed').formula, 'amount * pick(currency, "AED", 1, rate)');
  assert.equal(f('vat').formula, 'amount * vat_rate / 100');
  assert.equal(f('items').columns[2].formula, 'qty * cost * pick(currency, "AED", 1, rate)');
  const v = values => made.madeValues(e, 'costs', 'cost', values, [], { currency: 'AED' });
  assert.equal(v({ what: 'Courier', currency: 'AED', amount: 500 }).amount_aed, 500, 'AED counts without a rate');
  assert.equal(v({ what: 'Rent', currency: 'QAR', amount: 1000, rate: 1.01 }).amount_aed, 1010);
  assert.equal(v({ what: 'Rent', currency: 'AED', amount: 100, items: [{ qty: 2, cost: 30 }] }).items[0].value, 60, 'a row too');
  // No currency choice with the home currency: left as it is.
  const q = made.designSpec({ intro: '', cannot: [], modules: [M('q', [E('cost', 'other', 'Cost', 'Costs', 'what', [F('what', 'What', 'text'), F('currency', 'Currency', 'select', { options: ['QAR', 'USD'] }), F('amount', 'Amount', 'money'), F('rate', 'Rate to AED', 'number'), F('aed', 'AED', 'money', { formula: 'amount * rate' })])])] });
  made.homeCurrencyRate(q, 'AED');
  assert.equal(q.modules[0].entities[0].fields.find(x => x.key === 'aed').formula, 'amount * rate');
});
