/* Part-payments on invoices and bills (roundtable step 4). No AI.
   Payments are kept on the invoice or bill itself (payments[]), so export, deletion and
   revision checks already cover them. The balance is the amount less recorded payments and
   any amount the owner chose to write off. An invoice is marked paid only when nothing is left;
   an ambiguous message never marks it paid: only the owner records a payment. */
import * as store from './store.js';
import { PilotError } from './pilot.js';

const fail = (status, message) => { throw new PilotError(status, message); };
const cents = n => Math.round((Number(n) || 0) * 100) / 100;
export const MONEY_TYPES = ['invoice', 'bill'];
const OPEN = { invoice: 'sent', bill: 'unpaid' };
const METHODS = ['bank', 'cash', 'card', 'cheque', 'other'];
const MAX_PAYMENTS = 100;

export const paidSoFar = r => cents((r?.payments || []).filter(p => p.kind !== 'write_off').reduce((a, p) => a + (Number(p.amount) || 0), 0));
export const writtenOff = r => cents((r?.payments || []).filter(p => p.kind === 'write_off').reduce((a, p) => a + (Number(p.amount) || 0), 0));
/* What is still owed. A record marked paid by hand (before part-payments existed) owes nothing. */
export const balance = r => r?.status === 'paid' ? 0 : Math.max(0, cents((Number(r?.amount) || 0) - paidSoFar(r) - writtenOff(r)));
export const isPartPaid = r => r?.status !== 'paid' && paidSoFar(r) > 0 && balance(r) > 0;

const validDay = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;
const isoDay = t => new Date(t).toISOString().slice(0, 10);
const newId = () => `pay-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

/* Status and paid date that follow from the payments. */
function settle(record, payments) {
  const next = { ...record, payments, status: record.status === 'draft' && record.type === 'invoice' ? 'sent' : record.status === 'paid' ? OPEN[record.type] : record.status };
  const left = balance(next);
  const last = [...payments].sort((a, b) => a.date.localeCompare(b.date)).at(-1);
  if (left <= 0 && payments.length) return { payments, status: 'paid', paid_on: last.date };
  return { payments, status: next.status, paid_on: null };
}

/* A payment received from a customer (a receipt record, from the form or from Rodo) is applied to
   that customer's open invoices: the named invoice first, then the oldest due. Anything left over
   stays on the receipt as unapplied credit. Returns the receipt with what was applied. */
export async function applyReceipt(pilotId, receipt) {
  if (!receipt || receipt.type !== 'receipt' || receipt.applied) return receipt;
  const records = (await store.wsList(pilotId)).filter(r => !r.deleting);
  const name = String(receipt.customer || '').trim().toLowerCase();
  const open = records.filter(r => r.type === 'invoice' && r.status !== 'draft' && balance(r) > 0 && String(r.customer || '').trim().toLowerCase() === name)
    .sort((a, b) => (a.number && a.number === receipt.invoice_number ? -1 : b.number && b.number === receipt.invoice_number ? 1 : String(a.due || a.issued || '').localeCompare(String(b.due || b.issued || ''))));
  let left = cents(receipt.amount);
  const applied = [];
  const day = receipt.date || isoDay(Date.now());
  for (const inv of open) {
    if (left <= 0) break;
    const take = cents(Math.min(left, balance(inv)));
    const payments = [...(inv.payments || []), { id: newId(), kind: 'payment', amount: take, date: day, method: METHODS.includes(receipt.method) ? receipt.method : 'bank', note: `Payment received${receipt.notes ? `: ${String(receipt.notes).slice(0, 200)}` : ''}`, receipt_id: receipt.id, at: new Date().toISOString() }];
    try { await store.wsUpdate(pilotId, 'invoice', inv.id, settle(inv, payments), inv.revision); applied.push({ invoice: inv.number || inv.id, amount: take }); left = cents(left - take); }
    catch (err) { if (!(err instanceof store.WorkspaceConflict)) throw err; }
  }
  try { return await store.wsUpdate(pilotId, 'receipt', receipt.id, { applied, unapplied: left }, receipt.revision); }
  catch (err) { if (err instanceof store.WorkspaceConflict) return receipt; throw err; }
}

export function installMoneyRoutes({ app, wrap, needPilot }) {
  const load = async req => {
    const { type, id } = req.params;
    if (!MONEY_TYPES.includes(type)) fail(404, 'Payments can be recorded on invoices and bills.');
    const rec = await store.wsGet(req.pilot.id, type, String(id).slice(0, 40));
    if (!rec || rec.deleting) fail(404, 'That record was not found. It may have been deleted in another window.');
    return rec;
  };
  const save = async (req, rec, data) => {
    try { return await store.wsUpdate(req.pilot.id, rec.type, rec.id, data, req.body?.revision ?? rec.revision); }
    catch (err) { if (err instanceof store.WorkspaceConflict) fail(409, 'This record changed in another window. Reload to see the latest payments.'); throw err; }
  };

  app.post('/api/ws/payments/:type/:id', needPilot, wrap(async (req, res) => {
    const rec = await load(req);
    const b = req.body || {};
    const amount = cents(typeof b.amount === 'string' ? b.amount.replace(/,/g, '') : b.amount);
    if (!(amount > 0) || amount > 1e12) fail(400, 'Enter the amount received as a number, for example 5000.');
    const day = b.date || isoDay(Date.now());
    if (!validDay(day)) fail(400, 'Choose a valid payment date.');
    if (day > isoDay(Date.now() + 864e5)) fail(400, 'The payment date cannot be in the future.');
    const method = METHODS.includes(b.method) ? b.method : 'bank';
    const note = typeof b.note === 'string' ? b.note.trim().slice(0, 300) : '';
    if (rec.status === 'paid' && !(rec.payments || []).length) fail(409, 'This is already marked paid. Change its status first if that was a mistake.');
    const left = balance({ ...rec, status: rec.status === 'paid' ? OPEN[rec.type] : rec.status });
    if (left <= 0) fail(409, 'Nothing is left to pay on this one.');
    if (amount > left + 0.005) fail(400, `That is more than the ${left.toLocaleString('en', { maximumFractionDigits: 2 })} left. Check the amount, or edit the ${rec.type === 'invoice' ? 'invoice' : 'bill'} total first.`);
    const payments = [...(rec.payments || [])];
    if (payments.length >= MAX_PAYMENTS) fail(409, `This already has ${MAX_PAYMENTS} payments recorded.`);
    if (b.confirm_duplicate !== true && payments.some(p => p.kind !== 'write_off' && p.date === day && cents(p.amount) === amount)) {
      return res.status(409).json({ error: 'A payment of this amount on this date is already recorded. Record it again only if it really was a second payment.', duplicate: true });
    }
    const at = new Date().toISOString();
    payments.push({ id: newId(), kind: 'payment', amount, date: day, method, note, at });
    const rest = cents(left - amount);
    if (b.write_off_rest === true && rest > 0) payments.push({ id: newId(), kind: 'write_off', amount: rest, date: day, note: typeof b.write_off_note === 'string' ? b.write_off_note.trim().slice(0, 120) : 'Discount or fee', at });
    const record = await save(req, rec, settle(rec, payments));
    res.json({ record, balance: balance(record) });
  }));

  app.post('/api/ws/payments/:type/:id/remove', needPilot, wrap(async (req, res) => {
    const rec = await load(req);
    const pid = String(req.body?.payment_id || '');
    const payments = (rec.payments || []).filter(p => p.id !== pid);
    if (payments.length === (rec.payments || []).length) fail(404, 'That payment was not found.');
    // Removing a payment also removes a write-off made with it, so the balance is honest again.
    const removed = (rec.payments || []).find(p => p.id === pid);
    const kept = removed.kind === 'write_off' ? payments : payments.filter(p => !(p.kind === 'write_off' && p.at === removed.at));
    const record = await save(req, rec, settle({ ...rec, status: rec.status === 'paid' ? OPEN[rec.type] : rec.status }, kept));
    res.json({ record, balance: balance(record) });
  }));
}
