/* Money that goes back, and profit that is real (SPEC 5b3, 28 Dec 2026). Pure: no store, no AI.
   - A sale that is marked Returned or Refunded records what the customer had paid, and the day, by itself. The owner can
     change the amount. Nothing is guessed: with no sign that money came in, nothing is filled in.
   - A total called Profit counts only what was sold: pieces still in the shop made it look like a loss. */
import { balanceOf } from './balance.js';

const BACK = /\b(return(?:ed)?|refund(?:ed)?|refused|sent back|came back)\b/i, NOT_BACK = /\b(not|no|request\w*|ask\w*|wait\w*|pending|to be)\b/i;
const words = f => `${f?.label || ''} ${String(f?.key || '').replace(/_/g, ' ')}`;
const OTHER_MONEY = /\b(cost|bought|profit|margin|fee|charges?|discount|tax|vat|balance|unpaid|owe[sd]?|outstanding|remaining|left|due|commission|supplier|refund\w*)\b/i;
const CAME_IN = /\b(paid|received|collected)\b/i, DEPOSIT = /\b(deposit|advance|down ?payment)\b/i, TRADE = /\b(trade-?d?[ -]?in|exchange|store credit|voucher)\b/i;
const TOTAL = [/\b(grand )?total\b/i, /\bsold for\b/i, /\b(sale|selling|agreed) price\b/i, /\b(price|amount|value)\b/i];
const TICK = /^(?:fully |already |is )?(?:paid|settled|collected|received)(?: in full)?\??$/i, PAID_CHOICE = /^(?:fully )?(?:paid|settled|received)(?: in full)?$/i;
const PAID_STATE = /^(sold|paid|delivered|completed?|collected|picked[ -]up|closed|done|settled)\b/i;
export const REFUNDED = 'refunded', REFUNDED_ON = 'refunded_on';

/* A list of sales with a choice for goods or money that came back gets "Refunded" and "Refunded on". */
export function withRefund(e) {
  if (e?.base !== 'order' || e.role === 'purchase' || !Array.isArray(e.fields)) return e;
  const state = e.fields.find(f => f.type === 'select' && (f.options || []).some(o => BACK.test(o) && !NOT_BACK.test(o)));
  if (!state || !totalOf(e)) return e;
  const values = state.options.filter(o => BACK.test(o) && !NOT_BACK.test(o));
  const own = e.fields.find(f => f.type === 'money' && (f.key === REFUNDED || /\brefund/i.test(f.label)));
  if (own?.formula || own?.rollup || (!own && e.fields.some(f => f.key === REFUNDED))) return e;
  const day = e.fields.find(f => f.type === 'date' && (f.key === REFUNDED_ON || /\brefund/i.test(f.label)));
  if (!day && e.fields.some(f => f.key === REFUNDED_ON)) return e;
  const refund = { field: state.key, values, on: day?.key || REFUNDED_ON };
  if (own && day && JSON.stringify(own.refund) === JSON.stringify(refund)) return e;
  const code = totalOf(e).currency_code;
  const money = own ? { ...own, refund } : { key: REFUNDED, label: 'Refunded', type: 'money', required: false, list: false, options: [], help: 'What you gave back. Filled in with what the customer had paid; change it if it was different, 0 for nothing.', ...(code && { currency_code: code }), refund };
  const added = [...(own ? [] : [money]), ...(day ? [] : [{ key: REFUNDED_ON, label: 'Refunded on', type: 'date', required: false, list: false, options: [], help: '' }])];
  const fields = e.fields.map(f => (f === own ? money : f)), at = fields.findIndex(f => f.key === state.key) + 1;
  return { ...e, fields: [...fields.slice(0, at), ...added, ...fields.slice(at)] };
}
const moneyOf = e => e.fields.filter(f => f.type === 'money' && !f.refund);
function totalOf(e) {
  const b = balanceOf(e);
  if (b) return e.fields.find(f => f.key === b.total);
  const list = moneyOf(e).filter(f => !OTHER_MONEY.test(words(f)) && !CAME_IN.test(words(f)) && !DEPOSIT.test(words(f)) && !TRADE.test(words(f)));
  for (const t of TOTAL) { const f = list.find(x => t.test(words(x))); if (f) return f; }
  return null;
}
const amount = v => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
/* What the customer had paid on this record, as it was before it came back. 0 when nothing says that money came in. */
export function paidOn(e, before) {
  const v = before || {}, at = f => amount(v[f?.key]) ?? 0, sum = l => l.reduce((t, f) => t + at(f), 0);
  const total = totalOf(e), full = Math.max(0, at(total) - sum(moneyOf(e).filter(f => TRADE.test(words(f)) && !CAME_IN.test(words(f)) && f.key !== total?.key)));
  const cash = moneyOf(e).find(f => CAME_IN.test(words(f)) && !DEPOSIT.test(words(f)) && !OTHER_MONEY.test(words(f)) && f.key !== total?.key);
  const deposit = sum(moneyOf(e).filter(f => DEPOSIT.test(words(f)) && !/\b(balance|left|due)\b/i.test(words(f))));
  const tick = e.fields.find(f => (f.type === 'yesno' && TICK.test(String(f.label).trim())) || (f.type === 'select' && f.key !== e.fields.find(x => x.refund)?.refund.field && (f.options || []).some(o => PAID_CHOICE.test(o))));
  const state = e.fields.find(f => f.refund)?.refund.field;
  const some = cash && at(cash) > 0 ? at(cash) : deposit;
  if (tick) return (tick.type === 'yesno' ? v[tick.key] === true : PAID_CHOICE.test(v[tick.key] || '')) ? full : some;
  if (cash) return some;
  return PAID_STATE.test(v[state] || '') ? full : some;
}
/* The values with the refund filled in, or taken away again when the sale did not come back after all.
   { values, refunded? | undone? }; the same values when there is nothing to do. */
export function refundValues(e, before, values, { given = {}, today } = {}) {
  const f = e.fields.find(x => x.refund), r = f?.refund, was = !!before && r?.values.includes(before[r.field]), now = !!r && r.values.includes(values[r.field]);
  if (!f || !before || was === now) return { values };
  if (now) {
    const typed = amount(values[f.key]), back = typed ?? Math.round(paidOn(e, before) * 100) / 100;
    if (typed === null && !(back > 0)) return { values };
    return { values: { ...values, [f.key]: back, ...(back > 0 && !values[r.on] && { [r.on]: today }) }, ...(back > 0 && { refunded: back, field: f }) };
  }
  const own = k => Object.hasOwn(given, k) && (given[k] ?? null) !== (before[k] ?? null);
  if (amount(values[f.key]) === null || own(f.key)) return { values };
  return { values: { ...values, [f.key]: null, ...(!own(r.on) && { [r.on]: null }) }, undone: true };
}

/* ---------- a total called Profit ---------- */
const PROFIT = /\b(profit|margin)\b/i, PLANNED = /\b(expected|forecast|planned|target|potential|possible|estimated|if sold)\b/i, ASKED = /\b(asking|list|expected|target|planned|estimated|retail|tag|unit)\b/i;
const NEVER_SOLD = /^(quote\w*|draft|enquiry|inquiry|on deposit|deposit\w*|reserved|held|on hold|released|expired|cancell?ed|returned|refunded|refused|rejected|declined|lost|sent back)\b/i;
const SOLD = /^(sold|delivered|collected|picked[ -]up|completed?|closed|paid)\b/i;
/* When a record's profit is real: { field, over: true } (its income is above 0), { field, values } (a choice says so),
   { field, not } (a choice says it was no sale), or null: every record counts, as before. */
export function soldWhen(e, key) {
  const f = e?.fields?.find(x => x.key === key);
  if (!f?.formula || !PROFIT.test(words(f)) || PLANNED.test(words(f))) return null;
  const states = e.fields.filter(x => x.type === 'select');
  if (e.base === 'order' && e.role !== 'purchase') {
    const s = states.map(x => ({ field: x.key, not: x.options.filter(o => NEVER_SOLD.test(o)) })).find(x => x.not.length && x.not.length < e.fields.find(y => y.key === x.field).options.length);
    return s || null;
  }
  if (e.base === 'order') return null;
  const m = /^\s*([a-z][a-z0-9_]*)\s*(?:-|\+)/.exec(f.formula), income = m && e.fields.find(x => x.key === m[1] && x.type === 'money');
  const state = states.map(x => ({ field: x.key, values: x.options.filter(o => SOLD.test(o)) })).find(x => x.values.some(o => /^sold\b/i.test(o)));
  if (income && !ASKED.test(words(income)) && /\b(sold|sales?)\b/i.test(words(income))) return { field: income.key, over: true };
  return state || null;
}
export function profitTile(t, e) {
  if (t?.kind !== 'sum' || t.where_field || PLANNED.test(t.label || '')) return t;
  const w = soldWhen(e, t.field);
  if (!w) return t;
  if (w.over) return { ...t, where_field: w.field, where_op: 'is_not', where_value: '0', where_set: true };
  const list = w.values || w.not;
  return { ...t, where_field: w.field, where_value: list[0], where_values: list, ...(w.not && { where_op: 'is_not' }) };
}
/* A report that adds up only profit (and counts) is of the same records, so Rodo and the reports say what the list says. */
export function followProfit(spec, e) {
  if (spec?.rows) return spec;
  const sums = (spec?.measures || []).filter(m => m.kind !== 'count'), w = sums.length && sums.every(m => m.field === sums[0].field) ? soldWhen(e, sums[0].field) : null;
  if (!w || (spec.filters || []).some(f => f.field === w.field)) return spec;
  const add = w.over ? [{ field: w.field, op: '>', value: 0 }] : (w.not || e.fields.find(f => f.key === w.field).options.filter(o => !w.values.includes(o))).map(value => ({ field: w.field, op: 'is_not', value }));
  return { ...spec, filters: [...(spec.filters || []), ...add] };
}
