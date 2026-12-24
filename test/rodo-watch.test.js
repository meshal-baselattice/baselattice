import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildAttention } from '../server/rodo-watch.js';

const today = '2026-12-10', now = `${today}T10:30`;
const check = (records, rest = {}) => buildAttention({ records, today, now, profile: { currency: 'AED' }, ...rest });
const find = (records, id, rest) => check(records, rest).alerts.find(alert => alert.id === id);

test('attention is deterministic, bounded and does not mutate saved records', () => {
  const records = Array.from({ length: 35 }, (_, index) => ({ type: 'task', id: `task-${index}`, title: `Task ${index}`, status: 'todo', due: '2026-12-01', assignee: 'Owner' }));
  const before = JSON.stringify(records);
  const first = check(records), again = check([...records].reverse());
  assert.equal(first.counts.total, 35);
  assert.equal(first.counts.shown, 20);
  assert.equal(first.counts.omitted, 15);
  assert.equal(first.counts.bad, 35);
  assert.equal(first.alerts.length, 20);
  assert.deepEqual(first, again);
  assert.equal(JSON.stringify(records), before);
  assert.ok(first.alerts.every(alert => alert.source === 'rule' && alert.sources.length > 0 && alert.fingerprint));
  assert.equal(check(records, { limit: 30 }).alerts.length, 30);
  assert.equal(check(records, { limit: 100 }).counts.omitted, 0);
  assert.equal(check(Array.from({ length: 250 }, (_, index) => ({ ...records[0], id: String(index) })), { limit: 1000 }).alerts.length, 200);
});

test('attention finds older outstanding work beyond the latest sixty records', () => {
  const records = Array.from({ length: 80 }, (_, index) => ({ type: 'task', id: `t-${index}`, title: `Task ${index}`, status: 'todo', due: '2027-02-01', assignee: 'Owner', updated_at: '2026-12-10' }));
  records.push({ type: 'task', id: 'old', title: 'Old blocker', status: 'stuck', assignee: 'Owner', updated_at: '2020-01-01' });
  assert.equal(check(records).alerts[0].id, 'task-blocked-old');
});

test('blocked, overdue and incomplete tasks use one relevant condition per task', () => {
  const records = [
    { type: 'member', id: 'm', name: 'Asha', role: 'Project lead' },
    { type: 'project', id: 'p', name: 'Maple showroom', status: 'active' },
    { type: 'task', id: 'blocked', title: 'Approve flooring', status: 'stuck', due: '2026-12-01', assigneeId: 'm', project: 'p' },
    { type: 'task', id: 'late', title: 'Send drawings', status: 'doing', due: '2026-12-09', assignee: 'Designer' },
    { type: 'task', id: 'missing', title: 'Confirm the finish', status: 'todo' },
    { type: 'task', id: 'done', title: 'Finished work', status: 'done', due: '2026-12-01' },
  ];
  const result = check(records);
  assert.equal(result.counts.total, 3);
  const blocked = result.alerts.find(alert => alert.id === 'task-blocked-blocked');
  assert.equal(blocked.owner, 'Asha');
  assert.match(blocked.detail, /Maple showroom/);
  assert.equal(blocked.level, 'bad');
  assert.equal(result.alerts.find(alert => alert.id === 'task-overdue-late').level, 'warn');
  assert.match(result.alerts.find(alert => alert.id === 'task-details-missing').detail, /an owner and a due date/);
  assert.equal(check(records.map(record => record.type === 'task' ? { ...record, status: 'done' } : record)).alerts.length, 0);
});

test('fingerprints ignore revisions and day-count text but change with material evidence or severity', () => {
  const task = { type: 'task', id: 't', title: 'Check delivery', status: 'doing', due: '2026-12-08', assignee: 'Owner', revision: 1 };
  const a = check([task]).alerts[0];
  const b = check([{ ...task, revision: 100, notes: 'A background edit' }], { today: '2026-12-11', now: '2026-12-11T09:00' }).alerts[0];
  assert.equal(a.id, b.id);
  assert.equal(a.fingerprint, b.fingerprint);
  assert.notEqual(a.detail, b.detail);
  const escalated = check([task], { today: '2026-12-16', now: '2026-12-16T09:00' }).alerts[0];
  assert.equal(escalated.id, a.id);
  assert.equal(escalated.level, 'bad');
  assert.notEqual(escalated.fingerprint, a.fingerprint);
  assert.notEqual(check([{ ...task, due: '2026-12-07' }]).alerts[0].fingerprint, a.fingerprint);
});

test('handover checks use the right project and only its open tasks', () => {
  const records = [
    { type: 'project', id: 'p1', name: 'Maple showroom', status: 'active', end: '2026-12-12' },
    { type: 'project', id: 'p2', name: 'Cedar office', status: 'active', end: '2026-12-12' },
    { type: 'task', id: 't1', title: 'Install shelves', project: 'p1', status: 'doing', assignee: 'Lead', due: '2026-12-12' },
    { type: 'task', id: 't2', title: 'Completed work', project: 'p2', status: 'done' },
  ];
  const alert = find(records, 'project-handover-p1');
  assert.match(alert.title, /Maple showroom/);
  assert.match(alert.detail, /1 task is still open/);
  assert.deepEqual(alert.sources.map(source => source.id), ['p1', 't1']);
  assert.equal(find(records, 'project-handover-p2'), undefined);
  assert.equal(find(records.map(record => record.id === 't1' ? { ...record, status: 'done' } : record), 'project-handover-p1'), undefined);
});

test('money checks use recorded statuses and due amounts without claiming a cash balance', () => {
  const records = [
    { type: 'invoice', id: 'late', customer: 'Maple', number: 'INV-5', amount: 1000, due: '2026-11-20', status: 'sent' },
    { type: 'invoice', id: 'paid', customer: 'Paid customer', amount: 9000, due: '2026-11-20', status: 'paid' },
    { type: 'invoice', id: 'draft', customer: 'Draft customer', amount: 9000, due: '2026-12-12', status: 'draft' },
    { type: 'invoice', id: 'incoming', customer: 'Cedar', amount: 1500, due: '2026-12-12', status: 'sent' },
    { type: 'bill', id: 'b', supplier: 'Timber Co', amount: 5000, due: '2026-12-13', status: 'unpaid' },
    { type: 'receipt', id: 'partial', customer: 'Maple', amount: 300, date: '2026-12-09', invoice_number: 'INV-5' },
  ];
  const result = check(records);
  const overdue = result.alerts.find(alert => alert.id === 'invoice-overdue-late');
  assert.equal(overdue.level, 'bad');
  assert.match(overdue.detail, /AED 1,000/);
  assert.match(overdue.next_step, /Confirm any payment received/);
  assert.ok(!result.alerts.some(alert => /paid|draft/.test(alert.id)));
  const cash = result.alerts.find(alert => alert.id === 'cash-dates-workspace');
  assert.match(cash.detail, /AED 5,000/);
  assert.match(cash.detail, /AED 1,500/);
  assert.match(cash.detail, /not your bank balance or a cash forecast/);
  assert.ok(!cash.detail.includes('AED 700'), 'unlinked receipts must not be subtracted from invoice balances');
  assert.equal(find(records.map(record => record.type === 'bill' ? { ...record, status: 'paid' } : record), 'cash-dates-workspace'), undefined);
});

test('reminders respect the supplied local minute and never guess a timezone', () => {
  const records = [
    { type: 'reminder', id: 'due', title: 'Call the supplier', at: '2026-12-10T10:30', status: 'open' },
    { type: 'reminder', id: 'later', title: 'Later call', at: '2026-12-10T10:31', status: 'open' },
    { type: 'reminder', id: 'done', title: 'Finished call', at: '2026-12-10T09:30', status: 'done' },
  ];
  assert.deepEqual(check(records).alerts.map(alert => alert.id), ['reminder-due-due']);
  assert.equal(check(records, { now: undefined }).alerts.length, 0);
  assert.throws(() => buildAttention({ records, today: '2026-02-30' }), /valid local date/);
});

test('sales, purchasing, stock, contracts and risks each give a concrete next step', () => {
  const records = [
    { type: 'sales_order', id: 's', customer: 'Maple', number: 'SO-1', status: 'confirmed', deliver_by: '2026-12-09' },
    { type: 'purchase_order', id: 'p', supplier: 'Cedar', number: 'PO-1', status: 'sent', expected: '2026-12-09' },
    { type: 'product', id: 'stock', name: 'Panels', stock: 3, reorder_at: 5, unit: 'boxes', status: 'active' },
    { type: 'contract', id: 'c', title: 'Workshop lease', party: 'Landlord', status: 'active', renew_by: '2026-12-12', end: '2026-12-24' },
    { type: 'risk', id: 'r', title: 'Extra scope unapproved', status: 'triggered', impact: 'high', owner: 'Project lead', next_step: 'Agree the price before extra work starts.' },
  ];
  const result = check(records);
  assert.deepEqual(result.alerts.map(alert => alert.id).sort(), ['contract-decision-c', 'purchase-order-late-p', 'risk-triggered-r', 'sales-order-late-s', 'stock-low-stock']);
  assert.ok(result.alerts.every(alert => alert.next_step && alert.proposal));
  assert.equal(result.alerts[0].id, 'risk-triggered-r');
  assert.match(result.alerts.find(alert => alert.id === 'stock-low-stock').detail, /entered manually/);
  assert.equal(result.alerts.filter(alert => alert.id.startsWith('contract-')).length, 1, 'renewal and end dates share one decision alert');
  assert.equal(result.alerts.find(alert => alert.id === 'risk-triggered-r').owner, 'Project lead');
  const resolved = records.map(record => ({ ...record, status: ({ sales_order: 'delivered', purchase_order: 'received', product: 'paused', contract: 'ended', risk: 'handled' })[record.type] }));
  assert.equal(check(resolved).alerts.length, 0);
});

test('date boundaries exclude future work and invalid dates; today is not overdue', () => {
  const records = [
    { type: 'task', id: 'today', title: 'Today', status: 'todo', due: today, assignee: 'Owner' },
    { type: 'task', id: 'future', title: 'Future', status: 'todo', due: '2027-01-01', assignee: 'Owner' },
    { type: 'invoice', id: 'i', customer: 'Maple', amount: 10, status: 'sent', due: today },
    { type: 'sales_order', id: 's', customer: 'Maple', status: 'confirmed', deliver_by: today },
    { type: 'purchase_order', id: 'p', supplier: 'Maple', status: 'sent', expected: today },
    { type: 'contract', id: 'c', title: 'Far away', status: 'active', end: '2027-02-01' },
    { type: 'project', id: 'p2', name: 'Bad date', status: 'active', end: '2026-02-30' },
  ];
  assert.equal(check(records).alerts.length, 0);
});

test('proposals remain valid task data and include project only when it exists', () => {
  const records = [
    { type: 'project', id: 'project', name: 'Maple', status: 'active' },
    { type: 'invoice', id: 'valid', customer: 'Maple', amount: 500, status: 'sent', due: '2026-12-01', project: 'project' },
    { type: 'invoice', id: 'missing', customer: 'Cedar', amount: 500, status: 'sent', due: '2026-12-01', project: 'deleted-project' },
  ];
  const a = find(records, 'invoice-overdue-valid').proposal;
  const b = find(records, 'invoice-overdue-missing').proposal;
  assert.equal(a.op, 'add'); assert.equal(a.type, 'task');
  assert.equal(JSON.parse(a.fields_json).project, 'project');
  assert.equal(JSON.parse(b.fields_json).project, undefined);
  for (const alert of check(records).alerts) if (alert.proposal) {
    const fields = JSON.parse(alert.proposal.fields_json);
    assert.ok(fields.title.length <= 300 && fields.notes.length <= 2000);
    assert.equal(fields.status, 'todo');
    assert.equal(fields.due, today);
    assert.ok(['medium', 'high'].includes(fields.priority));
    assert.ok(!('id' in fields) && !('type' in fields));
  }
});

test('deleted records, paused products and missing stock numbers do not raise alerts', () => {
  const records = [
    { type: 'task', id: 'deleted', title: 'Deleted task', due: '2020-01-01', deleting: true },
    { type: 'product', id: 'unknown', name: 'Unknown stock', stock: null, reorder_at: 5, status: 'active' },
    { type: 'product', id: 'paused', name: 'Paused', stock: 0, reorder_at: 5, status: 'paused' },
    { type: 'product', id: 'infinite', name: 'Invalid', stock: Infinity, reorder_at: 5, status: 'active' },
  ];
  assert.equal(check(records).alerts.length, 0);
  assert.equal(check([]).counts.total, 0);
});

test('an existing open follow-up task removes duplicate creation but preserves the alert', () => {
  const invoice = { type: 'invoice', id: 'invoice', customer: 'Maple', amount: 500, status: 'sent', due: '2026-12-01' };
  const task = { type: 'task', id: 'followup', title: '  FOLLOW UP payment from Maple ', status: 'todo', due: today, assignee: 'Owner' };
  const alert = find([invoice, task], 'invoice-overdue-invoice');
  assert.ok(alert);
  assert.equal(alert.proposal, undefined);
  assert.equal(alert.followup.id, 'followup');
  assert.ok(alert.sources.some(source => source.type === 'task' && source.id === 'followup'));
  assert.ok(find([invoice, { ...task, status: 'done' }], 'invoice-overdue-invoice').proposal, 'a completed old task does not hide a new follow-up');
  assert.ok(find([invoice, { ...task, project: 'another-project' }], 'invoice-overdue-invoice').proposal, 'same title in another project is not the same follow-up');
});

test('consignment notes with stock still at the shop for 30 days or more ask to be settled', () => {
  const note = (id, date, settlements = [], sold = 0) => ({ type: 'consignment', id, number: `CN-${id}`, customer: 'Toy Town Doha', date, status: 'open', settlements, lines: [{ product_id: 'p', name: 'Games table', qty: 4, sold, returned: 0, price: 239 }] });
  const records = [note('fresh', '2026-11-20'), note('old', '2026-11-01'), note('older', '2026-09-20'), note('settled-recently', '2026-09-01', [{ date: '2026-12-01' }], 1), note('empty', '2026-09-01', [], 4)];
  const ids = check(records).alerts.map(a => a.id).sort();
  assert.deepEqual(ids, ['consignment-settle-old', 'consignment-settle-older']);
  const old = find(records, 'consignment-settle-old');
  assert.equal(old.level, 'warn'); assert.equal(old.link, '#consignment');
  assert.match(old.detail, /4 items worth AED 956 at consignment prices have been at Toy Town Doha for 39 days since they went out on 2026-11-01/);
  assert.equal(find(records, 'consignment-settle-older').level, 'bad');
  assert.match(find(records, 'consignment-settle-older').proposal.fields_json, /Settle CN-older with Toy Town Doha/);
});

test('stock alerts say stock updates itself when wholesale is on', () => {
  const p = [{ type: 'product', id: 's', name: 'Kite', stock: 1, reorder_at: 5, status: 'active' }];
  assert.match(find(p, 'stock-low-s', { profile: { currency: 'QAR', modules: ['wholesale'] } }).detail, /updates as you invoice/);
});

test('case 02: a task made in the last 3 days gets no "set a due date" nudge yet', () => {
  const task = { type: 'task', id: 'fresh', title: 'Agree the handover date', status: 'todo' };
  assert.equal(check([{ ...task, created_at: '2026-12-09T08:00:00Z' }]).alerts.filter(a => a.id === 'task-details-fresh').length, 0);
  assert.equal(check([{ ...task, created_at: '2026-12-01T08:00:00Z' }]).alerts.filter(a => a.id === 'task-details-fresh').length, 1);
});
