/* Read-only attention checks over one business's saved workspace records.
   This module does not call AI, send messages, or save the suggested follow-ups. */
import { createHash } from 'node:crypto';
import { balance, paidSoFar } from './money.js';
import { defaultRate } from './currency.js';

const DAY = 864e5;
const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 200;
const text = (v, max = 200) => String(v ?? '').trim().slice(0, max);
const amount = value => typeof value === 'number' && Number.isFinite(value) ? value : 0;
const addDays = (date, days) => new Date(Date.parse(`${date}T12:00:00Z`) + days * DAY).toISOString().slice(0, 10);
const dayGap = (from, to) => Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / DAY);
const date = value => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const stamp = new Date(`${value}T12:00:00Z`);
  return Number.isFinite(stamp.getTime()) && stamp.toISOString().slice(0, 10) === value ? value : null;
};
const localDateTime = value => {
  const match = typeof value === 'string' && value.match(/^(\d{4}-\d{2}-\d{2})T([01]\d|2[0-3]):([0-5]\d)$/);
  return match && date(match[1]) ? value : null;
};
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 24);
const source = row => ({ type: row.type, id: row.id, label: text(row.title || row.name || row.number || row.customer || row.supplier || row.party || row.type) });
const money = (value, currency) => `${currency} ${value.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
/* A local date and time as people say it (SPEC 7a, B106): "Monday 28 December, 9:00"; the year only when it is not this year's. */
const atWords = (at, thisYear) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(String(at || ''));
  if (!m) return String(at || '');
  const day = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', ...(m[1] !== thisYear && { year: 'numeric' }), timeZone: 'UTC' }).replace(',', '');
  return `${day}, ${Number(m[4])}:${m[5]}`;
};
/* A day as people write it (B169, 27 Dec 2026): "24 Dec", with the year only when it is not this year's. */
const dayWords = (day, today) => {
  if (!day) return '';
  return new Date(`${day}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(String(day).slice(0, 4) !== String(today || '').slice(0, 4) && { year: 'numeric' }), timeZone: 'UTC' });
};
const REPEAT_WORDS = { day: 'every day', week: 'every week', month: 'every month' };

/**
 * today and now are dates in the owner's configured time zone. The caller owns
 * time-zone conversion. now has no zone suffix: YYYY-MM-DDTHH:mm.
 * counts covers every detected condition; alerts contains the requested top
 * results (20 by default, at most 200). counts.omitted makes partial output clear.
 */
export function buildAttention({ pilot = {}, profile = {}, records = [], today, now, limit = DEFAULT_LIMIT, offset = 0, includeAll = false, madeHits = [] } = {}) {
  const localNow = localDateTime(now);
  const localToday = date(today) || localNow?.slice(0, 10);
  if (!localToday) throw new TypeError('Attention checks need a valid local date.');
  const rows = records.filter(row => row && typeof row.id === 'string' && typeof row.type === 'string' && !row.deleting);
  const of = type => rows.filter(row => row.type === type);
  const projects = new Map(of('project').map(row => [row.id, row]));
  const people = new Map(of('member').map(row => [row.id, row]));
  const openTasks = of('task').filter(row => row.status !== 'done');
  const shownLimit = Number.isInteger(limit) ? Math.max(1, Math.min(MAX_LIMIT, limit)) : DEFAULT_LIMIT;
  const start = Number.isInteger(offset) && offset >= 0 ? offset : 0;
  const currency = /^[A-Z]{3}$/.test(profile.currency || '') ? profile.currency : 'AED';
  const alerts = [];

  const taskOwner = task => text(people.get(task.assigneeId)?.name || task.assignee || '');
  const projectLabel = row => text(projects.get(row.project)?.name || '');
  const add = ({ condition, record, evidence, rank, due, ...alert }) => {
    const id = `${condition}-${record?.id || 'workspace'}`;
    const owner = text(alert.owner || 'Owner', 120);
    const out = { id, fingerprint: digest([id, alert.level, evidence]), ...alert, title: text(alert.title, 100), owner, source: 'rule' };
    if (!out.sources) out.sources = record ? [source(record)] : [];
    // A suggestion stays a proposal. The caller must use the ordinary reviewed,
    // validated action flow to save it, never write it during a watch scan.
    if (out.proposal) {
      const fields = JSON.parse(out.proposal.fields_json);
      fields.title = text(fields.title, 300);
      fields.notes = text(fields.notes, 2000);
      if (record?.project && projects.has(record.project)) fields.project = record.project;
      out.proposal.fields_json = JSON.stringify(fields);
      out.proposal.summary = text(out.proposal.summary, 200);
      const normalize = value => text(value, 300).replace(/\s+/g, ' ').toLowerCase();
      const existing = openTasks.find(task => normalize(task.title) === normalize(fields.title) && (task.project || '') === (fields.project || ''));
      if (existing) {
        out.followup = source(existing);
        out.sources = [...out.sources, source(existing)];
        delete out.proposal;
      }
    }
    alerts.push({ ...out, _rank: rank, _due: due || '9999-12-31' });
  };
  const followup = (title, notes, priority = 'medium') => ({
    op: 'add', type: 'task', summary: text(title),
    fields_json: JSON.stringify({ title: text(title, 300), notes: text(notes, 2000), due: localToday, priority, status: 'todo' }),
  });

  for (const task of openTasks) {
    const title = text(task.title || 'Untitled task');
    const owner = taskOwner(task);
    const due = date(task.due);
    const late = due && due < localToday;
    const project = projectLabel(task);
    if (task.status === 'stuck') {
      add({ condition: 'task-blocked', record: task, level: 'bad', rank: 10, due,
        title: `“${title}” is blocked`,
        detail: `${project ? `${project}. ` : ''}Marked blocked${late ? `, due ${dayWords(due, localToday)}` : ''}.`,
        next_step: `${owner ? `Ask ${owner} to` : 'Review the task and'} confirm the blocker and the next step.`, owner,
        link: '#tasks', evidence: [task.title, task.project, task.status, due, task.assigneeId, task.assignee] });
    } else if (late) {
      const days = dayGap(due, localToday);
      add({ condition: 'task-overdue', record: task, level: days >= 7 ? 'bad' : 'warn', rank: 20, due,
        title: `“${title}” is late`,
        detail: `${project ? `${project}. ` : ''}${days} day${days === 1 ? '' : 's'} late. It was due ${dayWords(due, localToday)}.`,
        next_step: `${owner ? `Ask ${owner} to` : 'Review the task and'} confirm progress and agree a next step.`, owner,
        link: '#tasks', evidence: [task.title, task.project, task.status, due, task.assigneeId, task.assignee] });
    } else if ((!owner || !due) && !(date(task.created_at?.slice?.(0, 10)) && dayGap(date(task.created_at.slice(0, 10)), localToday) < 3)) {
      // A task made in the last 3 days (often by Rodo from the interview) gets time before a nudge: a new owner's
      // first messages were six "Set a due date" reminders for tasks Rodo had just made (case 02, row 36).
      const missing = !owner && !due ? 'an owner and a due date' : !owner ? 'an owner' : 'a due date';
      add({ condition: 'task-details', record: task, level: 'warn', rank: 85, due,
        title: !owner && !due ? 'Agree an owner and due date' : !owner ? 'Agree who owns this task' : 'Set a due date for this task',
        detail: `“${title}” needs ${missing}${project ? ` in ${project}` : ''}.`,
        next_step: `Agree ${missing} so the next step is clear.`, owner,
        link: '#tasks', evidence: [task.title, task.project, !owner, !due, task.assigneeId, task.assignee] });
    }
  }

  for (const project of projects.values()) {
    const end = date(project.end);
    if (!['active', 'on_hold'].includes(project.status) || !end || end > addDays(localToday, 7)) continue;
    const tasks = openTasks.filter(task => task.project === project.id);
    if (!tasks.length) continue;
    const passed = end < localToday;
    add({ condition: 'project-handover', record: project, level: passed ? 'bad' : 'warn', rank: 25, due: end,
      title: `Review ${text(project.name || 'the project')} before handover`,
      detail: `${tasks.length} task${tasks.length === 1 ? ' is' : 's are'} still open. The recorded end date ${passed ? 'was' : 'is'} ${end}.`,
      next_step: 'Agree which work must finish and confirm the delivery date.', link: '#projects',
      sources: [source(project), ...tasks.slice(0, 4).map(source)],
      evidence: [project.name, project.status, end, tasks.map(task => [task.id, task.status]).sort()] });
  }

  const invoices = of('invoice').filter(row => row.status === 'sent' && balance(row) > 0);
  for (const invoice of invoices) {
    const due = date(invoice.due);
    if (!due || due >= localToday) continue;
    const days = dayGap(due, localToday);
    const name = text(invoice.customer || 'the customer');
    const label = invoice.number ? `Invoice ${text(invoice.number, 60)}` : 'The invoice';
    add({ condition: 'invoice-overdue', record: invoice, level: days >= 14 ? 'bad' : 'warn', rank: 15, due,
      title: `Follow up ${name}’s payment`,
      detail: paidSoFar(invoice) > 0 ? `${label} has ${money(balance(invoice), currency)} left to pay of ${money(invoice.amount, currency)} and is ${days} day${days === 1 ? '' : 's'} overdue.` : `${label} for ${money(invoice.amount, currency)} is ${days} day${days === 1 ? '' : 's'} overdue. It is still marked waiting for payment.`,
      next_step: 'Confirm any payment received, then agree a payment date for the balance.', link: '#money-in',
      evidence: [invoice.customer, invoice.number, invoice.amount, balance(invoice), due, invoice.status],
      proposal: followup(`Follow up payment from ${name}`, `Check invoice ${invoice.number || invoice.id}, due ${due}. Confirm any payment already received before agreeing the next step.`, days >= 14 ? 'high' : 'medium') });
  }

  const bills = of('bill').filter(row => row.status !== 'paid' && balance(row) > 0);
  for (const bill of bills) {
    const due = date(bill.due);
    if (!due || due > addDays(localToday, 3)) continue;
    const past = due < localToday;
    const name = text(bill.supplier || 'the supplier');
    add({ condition: 'bill-due', record: bill, level: past ? 'bad' : 'warn', rank: past ? 18 : 45, due,
      title: `Review the payment to ${name}`,
      detail: `${money(balance(bill), bill.currency || currency)}${paidSoFar(bill) > 0 ? ` left of ${money(bill.amount, bill.currency || currency)}` : ''} is ${past ? 'past its recorded due date' : 'due'}, ${dayWords(due, localToday)}. The bill is not marked paid.`,
      next_step: 'Confirm whether it has been paid and agree the next step with the supplier.', link: '#money-out',
      evidence: [bill.supplier, bill.number, bill.amount, balance(bill), due, bill.status],
      proposal: followup(`Review payment to ${name}`, `Check supplier bill ${bill.number || bill.id}, due ${due}. Confirm payment status and available cash before acting.`, past ? 'high' : 'medium') });
  }

  const horizon = addDays(localToday, 14);
  const upcomingBills = bills.filter(row => date(row.due) && row.due <= horizon);
  const upcomingInvoices = invoices.filter(row => date(row.due) && row.due >= localToday && row.due <= horizon);
  // Bills in a purchase currency count at the rate saved on the bill, else the default rate; with no rate they are left out.
  const inSales = row => (row.currency || currency) === currency ? 1 : Number(row.fx_rate) || defaultRate(profile) || 0;
  const dueOut = upcomingBills.filter(row => inSales(row) > 0).reduce((sum, row) => sum + balance(row) * inSales(row), 0);
  const dueIn = upcomingInvoices.reduce((sum, row) => sum + balance(row), 0);
  if (dueOut > dueIn) {
    add({ condition: 'cash-dates', level: 'warn', rank: 30, due: localToday,
      title: 'Review the next payment dates',
      detail: `Recorded supplier bills due by ${horizon}, including overdue bills, total ${money(dueOut, currency)}. Customer invoices due from ${localToday} to ${horizon} total ${money(dueIn, currency)}. This is not your bank balance or a cash forecast.`,
      next_step: 'Check available cash and expected payment dates before committing to payments.', link: '#money-out',
      sources: [...upcomingBills.slice(0, 5), ...upcomingInvoices.slice(0, 5)].map(source),
      evidence: [currency, dueOut, dueIn, upcomingBills.map(row => [row.id, row.due, balance(row)]).sort(), upcomingInvoices.map(row => [row.id, row.due, balance(row)]).sort()],
      proposal: followup('Review upcoming payments and available cash', `Compare unpaid bills due by ${horizon} with customer payment dates. Recorded due amounts do not establish the bank balance or a cash forecast.`) });
  }

  for (const risk of of('risk').filter(row => row.status === 'triggered')) {
    add({ condition: 'risk-triggered', record: risk, level: risk.impact === 'high' ? 'bad' : 'warn', rank: 12,
      title: `Act on ${text(risk.title || 'the recorded risk')}`,
      detail: 'This risk is marked as happening now.',
      next_step: text(risk.next_step, 600) || 'Confirm what has happened and agree the next step.', owner: risk.owner,
      link: '#risks', evidence: [risk.title, risk.impact, risk.status, risk.owner, risk.next_step],
      proposal: followup(`Respond to ${text(risk.title || 'the risk')}`, text(risk.next_step, 600) || 'Confirm what has happened and agree the next step.', risk.impact === 'high' ? 'high' : 'medium') });
  }

  if (localNow) for (const reminder of of('reminder').filter(row => row.status !== 'done')) {
    const at = localDateTime(reminder.at);
    if (!at || at > localNow) continue;
    // SPEC 7a: Done in Messages closes it, or moves a repeating one on (reminder); a new workspace has no Reminders page.
    const repeat = REPEAT_WORDS[reminder.repeat] || '';
    add({ condition: 'reminder-due', record: reminder, level: 'warn', rank: 35, due: at,
      title: text(reminder.title || 'Review your reminder'), detail: `Due ${atWords(at, localToday.slice(0, 4))}${repeat ? `, ${repeat}` : ''}.`,
      next_step: repeat ? 'Tap Done when it’s done, and it moves on to its next time.' : 'Take the next step, or update the reminder if plans have changed.',
      link: profile.coreOnly ? '' : '#reminders', reminder: { id: reminder.id, repeat: reminder.repeat || '' },
      evidence: [reminder.title, reminder.at, reminder.status] });
  }

  for (const order of of('sales_order').filter(row => row.status === 'confirmed')) {
    const due = date(order.deliver_by);
    if (!due || due >= localToday) continue;
    add({ condition: 'sales-order-late', record: order, level: 'warn', rank: 40, due,
      title: `Confirm delivery for ${text(order.customer || 'the customer')}`,
      detail: `Sales order ${text(order.number || order.id, 60)} was due ${dayWords(due, localToday)} and is still marked confirmed.`,
      next_step: 'Check delivery progress and agree an updated date with the customer.', link: '#sales-orders',
      evidence: [order.customer, order.number, due, order.status],
      proposal: followup(`Confirm delivery for ${text(order.customer || 'the customer')}`, `Check sales order ${order.number || order.id}, due ${due}, and agree an updated delivery date if needed.`) });
  }
  for (const order of of('purchase_order').filter(row => row.status === 'sent')) {
    const due = date(order.expected);
    if (!due || due >= localToday) continue;
    add({ condition: 'purchase-order-late', record: order, level: 'warn', rank: 42, due,
      title: `Follow up delivery from ${text(order.supplier || 'the supplier')}`,
      detail: `Purchase order ${text(order.number || order.id, 60)} was expected ${dayWords(due, localToday)} and is still marked sent.`,
      next_step: 'Confirm arrival with the supplier and review any work waiting on it.', link: '#purchase-orders',
      evidence: [order.supplier, order.number, due, order.status],
      proposal: followup(`Follow up delivery from ${text(order.supplier || 'the supplier')}`, `Check purchase order ${order.number || order.id}, expected ${due}, and confirm the arrival date.`) });
  }

  /* Consignment: goods sit in a shop until it reports what sold. A note with items still at the
     shop and no settlement for 30 days or more needs a visit: ask what sold, invoice it, take back
     the rest. Counted from the last settlement, or from the date the goods went out. */
  for (const note of of('consignment').filter(row => row.status === 'open' && Array.isArray(row.lines))) {
    const left = l => Math.max(0, amount(Number(l.qty)) - amount(Number(l.sold || 0)) - amount(Number(l.returned || 0)));
    const units = note.lines.reduce((sum, l) => sum + left(l), 0);
    if (!units) continue;
    const value = Math.round(note.lines.reduce((sum, l) => sum + left(l) * amount(Number(l.price)), 0) * 100) / 100;
    const settled = (note.settlements || []).map(x => date(x?.date)).filter(Boolean).sort().at(-1);
    const since = settled || date(note.date);
    if (!since) continue;
    const days = dayGap(since, localToday);
    if (days < 30) continue;
    const shop = text(note.customer || 'the shop');
    add({ condition: 'consignment-settle', record: note, level: days >= 60 ? 'bad' : 'warn', rank: days >= 60 ? 20 : 38, due: addDays(since, 30),
      title: `Settle ${text(note.number || 'consignment', 40)} with ${shop}`,
      detail: `${units} item${units === 1 ? '' : 's'} worth ${money(value, currency)} at consignment prices ${units === 1 ? 'has' : 'have'} been at ${shop} for ${days} days since ${settled ? `the last settlement on ${settled}` : `they went out on ${since}`}.`,
      next_step: 'Ask the shop what sold, then settle the note: sold items are invoiced and the rest come back to stock.', link: '#consignment',
      evidence: [note.number, note.customer, units, value, since],
      proposal: followup(`Settle ${note.number || 'consignment'} with ${shop}`, `Visit or call ${shop}: count what is left of consignment note ${note.number || note.id}, settle what sold and bring back slow items.`, days >= 60 ? 'high' : 'medium') });
  }

  for (const product of of('product').filter(row => row.status === 'active')) {
    if (typeof product.stock !== 'number' || !Number.isFinite(product.stock) || typeof product.reorder_at !== 'number' || !Number.isFinite(product.reorder_at) || product.stock > product.reorder_at) continue;
    add({ condition: 'stock-low', record: product, level: product.stock <= 0 ? 'bad' : 'warn', rank: 50,
      title: `Check stock for ${text(product.name || 'the product')}`,
      detail: `Recorded stock is ${product.stock}${product.unit ? ` ${text(product.unit, 30)}` : ''}; the recorded reorder point is ${product.reorder_at}. ${(profile.modules || []).includes('wholesale') ? 'Stock updates as you invoice, consign and receive goods.' : 'Quantities are entered manually.'}`,
      next_step: 'Check the actual quantity and demand before placing an order.', link: '#products',
      evidence: [product.name, product.stock, product.reorder_at, product.unit, product.status],
      proposal: followup(`Check stock for ${text(product.name || 'the product')}`, `Verify the physical quantity and expected demand. The recorded stock is a manual snapshot, not an automatic inventory count.`) });
  }

  for (const contract of of('contract').filter(row => row.status === 'active')) {
    const renew = date(contract.renew_by), end = date(contract.end);
    const renewalDue = renew && renew <= addDays(localToday, 14);
    const endDue = end && end <= addDays(localToday, 14);
    if (!renewalDue && !endDue) continue;
    const deadline = [renewalDue && renew, endDue && end].filter(Boolean).sort()[0];
    const past = deadline < localToday;
    add({ condition: 'contract-decision', record: contract, level: past ? 'bad' : 'warn', rank: 28, due: deadline,
      title: `Review ${text(contract.title || 'the contract')}`,
      detail: `${renewalDue ? `The renewal decision date is ${renew}. ` : ''}${endDue ? `The contract end date is ${end}. ` : ''}It is still marked active.`,
      next_step: 'Review the terms and decide whether to renew, end or update the record.', link: '#contracts',
      evidence: [contract.title, contract.party, contract.status, renew, end],
      proposal: followup(`Review ${text(contract.title || 'the contract')}`, `Review the contract with ${text(contract.party || 'the other party', 160)}. ${renew ? `Renewal decision: ${renew}. ` : ''}${end ? `End date: ${end}.` : ''}`, past ? 'high' : 'medium') });
  }

  // Alerts Rodo set on the owner's own lists (SPEC 5g, made.js madeAlertHits): a project over budget, a purchase
  // waiting for the owner's OK, papers expiring. The real news, ahead of chores (case 02, row 99).
  for (const hit of Array.isArray(madeHits) ? madeHits : []) {
    if (!hit?.record?.id) continue;
    add({ condition: `made-alert-${hit.i}`, record: { ...hit.record, type: 'made', title: hit.title }, level: hit.alert.level === 'bad' ? 'bad' : 'warn', rank: hit.alert.level === 'bad' ? 12 : 26, due: localToday,
      title: `${hit.alert.title}: ${hit.title}`, detail: hit.detail || `${hit.list} in ${hit.module}.`, next_step: hit.next_step || `Open ${hit.title} and decide what to do.`,
      link: hit.href, group: { key: `${hit.module}/${hit.list}/${hit.alert.title}`.slice(0, 240), title: hit.alert.title, list: hit.list, name: hit.title }, evidence: [hit.record.id, hit.alert.title, hit.record.updated_at || hit.record.created_at || '', ...(hit.evidence || [])] });
  }
  alerts.sort((a, b) => (a.level === 'bad' ? 0 : 1) - (b.level === 'bad' ? 0 : 1) || a._rank - b._rank || a._due.localeCompare(b._due) || a.id.localeCompare(b.id));
  // The authenticated service may need the complete queue for state counts and
  // exact-ID lookup. Public responses still page and cap this collection.
  const selected = includeAll ? alerts : alerts.slice(start, start + shownLimit);
  return {
    alerts: selected.map(({ _rank, _due, ...alert }) => alert),
    counts: { total: alerts.length, shown: Math.max(0, Math.min(alerts.length - start, shownLimit)), omitted: Math.max(0, alerts.length - shownLimit), bad: alerts.filter(alert => alert.level === 'bad').length, warn: alerts.filter(alert => alert.level === 'warn').length },
    offset: start, nextOffset: start + shownLimit < alerts.length ? start + shownLimit : null,
    checkedAt: localNow || `${localToday}T00:00`,
  };
}
