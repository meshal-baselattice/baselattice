/* Money in Rodo's modules shows in the record's own currency, run-rate tiles can leave out stopped statuses,
   and documents never print a currency twice (task 5 test, 16 Dec 2026). No server, no AI. */
import { test } from 'node:test';
import assert from 'node:assert/strict';

Object.assign(process.env, { AI_MODE: 'mock', TABLE_NAME: '', MAIL_FROM: '', SESSION_SECRET: 'a'.repeat(40) });
const { designSpec, linkCurrency } = await import('../server/made.js');

const F = (key, label, type, options = []) => ({ key, label, type, required: false, list: true, options, ref: '', help: '' });
const design = (fields, extra = {}) => designSpec({ intro: '', cannot: [], modules: [{ key: 'tools', name: 'Tools', purpose: 'p', icon: 'money', why: '', needs: [], level_hint: 1, entities: [
  { key: 'tool', base: 'other', role: '', name: 'Tool', plural: 'Tools', intro: '', empty: '', add: '', title: 'name', fields,
    period: { on: false }, due: { on: false }, document: { on: false, name: '', template: '', color: '' }, tiles: [], ...extra }] }] }).modules[0].entities[0];

test('a money field follows the record’s currency choice; one that names a currency keeps it', () => {
  const e = design([F('name', 'Name', 'text'), F('currency', 'Currency', 'select', ['USD', 'AED']), F('price', 'Price', 'money'), F('aed', 'Monthly cost AED incl. fee', 'money')]);
  const money = Object.fromEntries(e.fields.filter(f => f.type === 'money').map(f => [f.key, f]));
  assert.equal(money.price.currency_field, 'currency');
  assert.equal(money.price.currency_code, undefined);
  assert.equal(money.aed.currency_code, 'AED', 'the AED total stays AED on a USD tool');
});

test('without a currency choice field, money keeps the workspace currency', () => {
  const e = design([F('name', 'Name', 'text'), F('status', 'Status', 'select', ['Active', 'Cancelled']), F('price', 'Price', 'money')]);
  const price = e.fields.find(f => f.key === 'price');
  assert.equal(price.currency_field, undefined);
  assert.equal(price.currency_code, undefined);
});

test('a contract document does not print "QAR AED 6,000": the extra code before an amount goes', () => {
  const e = design([F('name', 'Name', 'text'), F('currency', 'Currency', 'select', ['AED', 'QAR']), F('setup', 'Setup fee', 'money'), F('notes', 'Notes', 'text')],
    { document: { on: true, name: 'Contract', template: 'Setup fee: {{currency}} {{setup}}. Also QAR {{setup}}. Paid in {{currency}}. {{notes}}', color: '' } });
  assert.equal(e.document.template, 'Setup fee: {{setup}}. Also {{setup}}. Paid in {{currency}}. {{notes}}');
  const t = design([F('name', 'Name', 'text'), F('currency', 'Currency', 'select', ['AED', 'QAR']), F('setup', 'Setup fee', 'money')],
    { document: { on: true, name: 'Invoice', template: 'TOTAL {{setup}}', color: '' } });
  assert.equal(t.document.template, 'TOTAL {{setup}}', 'only a whole 3-letter code is removed');
});

test('linking currencies is idempotent, so designs saved before this change are fixed when shown', () => {
  const e = design([F('name', 'Name', 'text'), F('currency', 'Currency', 'select', ['USD', 'AED']), F('price', 'Price', 'money')]);
  assert.deepEqual(linkCurrency(e), e);
  const old = { ...e, fields: e.fields.map(({ currency_field, ...f }) => f) };
  assert.equal(linkCurrency(old).fields.find(f => f.key === 'price').currency_field, 'currency');
});

test('a run-rate tile can count everything except Cancelled', () => {
  const e = design([F('name', 'Name', 'text'), F('status', 'Status', 'select', ['Active', 'Trial turned paid', 'Cancelled']), F('cost', 'Monthly cost AED', 'money')],
    { tiles: [{ label: 'Run-rate', kind: 'sum', field: 'cost', where_field: 'status', where_op: 'is_not', where_value: 'Cancelled' },
      { label: 'Active', kind: 'count', field: '', where_field: 'status', where_op: 'is', where_value: 'Active' }] });
  assert.deepEqual(e.tiles, [
    { label: 'Run-rate', kind: 'sum', field: 'cost', where_field: 'status', where_value: 'Cancelled', where_op: 'is_not' },
    { label: 'Active', kind: 'count', where_field: 'status', where_value: 'Active' },
  ]);
});
