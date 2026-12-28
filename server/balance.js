/* What is left to pay (case 03, 28 Dec 2026; SPEC 5f). An invoice list first knows only a total and a "Paid" tick.
   Then the owner asks for part payments, and Rodo adds "Still owed" (total less what was paid). Everything that asked
   "is it paid?" must now ask "is anything left?": what the customer owes, the totals above the list, the messages,
   the due date, the lock and the reports. Left on the tick, each of them showed a different, wrong debt.
   Pure: no store, no AI. */

const LEFT = /\b(?:owe[sd]?|owing|outstanding|balance|remaining|unpaid|still to (?:pay|collect|receive)|left to (?:pay|collect|receive)|(?:amount )?due)\b/i;
const TAKEN = /paid|pay(?:ment|ments)?|credit|receiv|collect|deposit|advance|settl|refund|return/i;
const TICK = /^(?:fully |already |is )?(?:paid|settled|collected|received|cleared)(?: in full)?\??$/i;
const OPEN_CHOICE = /^(?:unpaid|not paid|open|sent|issued|overdue|late|due|part(?:ly|ial|ially)?[ -]?paid|pending)$/i;
const DONE_CHOICE = /^(?:paid|fully paid|paid in full|settled|closed|cleared)$/i;
const words = f => `${f?.label || ''} ${String(f?.key || '').replace(/_/g, ' ')}`;

/* The balance of a list, or null: { left, total, tick }. left is a money field worked out as another money field less
   what came in ("total - paid_so_far - credit_given"); tick is the yes/no field that says it is paid ('' for none). */
export function balanceOf(e) {
  const fields = e?.fields || [];
  for (const f of fields) {
    if (f.type !== 'money' || !f.formula || !LEFT.test(words(f))) continue;
    const inner = /^\s*pick\(\s*([a-z][a-z0-9_]*)\s*,\s*"yes"\s*,\s*0\s*,(.+)\)\s*$/.exec(f.formula);
    const m = /^\s*([a-z][a-z0-9_]*)\s*-\s*([a-z0-9_ .()+-]+)$/.exec(inner ? inner[2] : f.formula);
    if (!m) continue; // times, divided by and choices are something else (a discount, a commission)
    const total = fields.find(x => x.key === m[1] && x.type === 'money');
    const less = (m[2].match(/[a-z][a-z0-9_]*(?:\.[a-z0-9_]+)?/g) || []).filter(n => n !== 'sum');
    const label = n => { const [a, b] = n.split('.'), x = fields.find(y => y.key === a); return b ? `${words(x)} ${words((x?.columns || []).find(c => c.key === b))}` : words(x); };
    if (!total || !less.length || !less.some(n => TAKEN.test(label(n)))) continue;
    const yesno = k => fields.find(x => x.key === k && x.type === 'yesno');
    const tick = (inner && yesno(inner[1])) || (yesno(e.due?.done) && TICK.test(String(yesno(e.due.done).label || '').trim()) && yesno(e.due.done)) || fields.find(x => x.type === 'yesno' && TICK.test(String(x.label || '').trim()));
    return { left: f.key, total: total.key, tick: tick?.key || '' };
  }
  return null;
}
/* A condition that means "not paid": the tick is no, or a status is a not-paid one. */
const asksUnpaid = (e, b, field, value, not = false) => {
  if (!field) return false;
  if (field === b.tick) return (value === 'no' || value === false) !== not && ['yes', 'no', true, false].includes(value);
  const f = e.fields.find(x => x.key === field && x.type === 'select');
  return !!f && (not ? DONE_CHOICE : OPEN_CHOICE).test(String(value || ''));
};
const usesTick = (e, b) => !!b.tick && new RegExp(`\\b${b.tick}\\b`).test(e.fields.find(f => f.key === b.left).formula);

/* One report on a list with a balance: "the total of invoices not paid" is what is left of those with something left.
   An older report, or one the owner made, is read the same way each time it runs. */
export function followReport(spec, e) {
  const b = spec?.rows ? null : balanceOf(e);
  const at = b ? (spec.filters || []).findIndex(x => ['is', 'is_not'].includes(x.op) && asksUnpaid(e, b, x.field, x.value, x.op === 'is_not')) : -1;
  if (at < 0) return spec;
  const some = { field: b.left, op: '>', value: 0 }, f = spec.filters[at];
  // Without the tick in its formula, the balance of an invoice only ticked as paid is still its whole total: ask both.
  const keep = f.field !== b.tick || !usesTick(e, b);
  const filters = [...spec.filters.slice(0, at), ...(keep ? [f] : []), ...spec.filters.slice(at + 1).filter(x => !(x.field === b.left && x.op === '>'))];
  if (filters.length < 4) filters.push(some);
  return { ...spec, filters, measures: (spec.measures || []).map(m => (m.kind !== 'count' && m.field === b.total ? { ...m, field: b.left } : m)) };
}

/* A design (all the modules as they will be): every part that asked whether an invoice is paid follows its balance.
   Mutates design.modules; a module of current that holds a sum of the changed list is added to the design with only
   that sum moved. Gives the labels of the lists it moved. */
export function followBalance(design, current = []) {
  const moved = [];
  for (const mod of [...design.modules]) for (const e of mod.entities || []) {
    const b = balanceOf(e);
    if (!b) continue;
    const before = JSON.stringify(e), left = e.fields.find(f => f.key === b.left);
    // Ticked as paid is paid, whatever was typed as received.
    if (b.tick && !usesTick(e, b)) left.formula = `pick(${b.tick}, "yes", 0, ${left.formula})`;
    e.tiles = (e.tiles || []).map(t => {
      const unpaid = asksUnpaid(e, b, t.where_field, t.where_value, t.where_op === 'is_not'), byTick = unpaid && t.where_field === b.tick;
      if (t.kind === 'sum' && (t.field === b.total || t.field === b.left) && unpaid) { const { where_field, where_op, where_value, ...rest } = t; return { ...rest, field: b.left }; }
      return byTick && t.kind === 'count' ? { ...t, where_field: b.left, where_op: 'is_not', where_value: '0' } : t;
    }).filter((t, i, all) => all.findIndex(x => x.kind === t.kind && x.field === t.field && x.where_field === t.where_field && x.where_op === t.where_op && x.where_value === t.where_value) === i);
    if (e.alerts) {
      e.alerts = e.alerts.map(a => ({ ...a, when: (a.when || []).map(c => (c.field === b.tick && ['is', 'is_not'].includes(c.op) && asksUnpaid(e, b, c.field, c.value, c.op === 'is_not') ? { field: b.left, op: '>', value: 0 } : c)).filter((c, i, all) => all.findIndex(x => x.field === c.field && x.op === c.op && x.value === c.value) === i) }));
      const same = a => JSON.stringify([...a.when].map(c => `${c.field}|${c.op}|${c.value ?? ''}`).sort());
      e.alerts = e.alerts.filter((a, i, all) => all.findIndex(x => same(x) === same(a)) === i);
    }
    // A due date with no finishing state, or only the tick, ends when nothing is left.
    if (e.due && !e.due.done_when) e.due = { ...e.due, done_when: { field: b.left, values: ['0'] } };
    if (b.tick && e.lock?.field === b.tick && e.lock.values.length === 1 && e.lock.values[0] === 'yes') e.lock = { ...e.lock, field: b.left, values: ['0'] };
    if (JSON.stringify(e) !== before) moved.push(e.plural);
    if (mod.reports) mod.reports = mod.reports.map(r => (r.list === e.key ? followReport(r, e) : r));
    // The sums of this list on other lists (what a shop owes), also in modules this change did not touch.
    const from = `${mod.key}.${e.key}`;
    const fix = f => {
      const R = f.rollup;
      if (R?.from !== from || R.field !== b.total) return false;
      const unpaid = asksUnpaid(e, b, R.where_field, R.where_value, R.where_op === 'is_not');
      if (!unpaid && !(!R.where_field && LEFT.test(words(f)))) return false;
      const { where_field, where_op, where_value, ...rest } = R;
      f.rollup = { ...rest, field: b.left };
      return true;
    };
    for (const other of design.modules) for (const x of other.entities || []) for (const f of x.fields) if (fix(f)) moved.push(x.plural);
    for (const c of current) {
      if (design.modules.some(d => d.key === c.key) || !(c.entities || []).some(x => x.fields.some(f => f.rollup?.from === from && f.rollup.field === b.total))) continue;
      const copy = structuredClone(c);
      let hit = false;
      for (const x of copy.entities) for (const f of x.fields) if (fix(f)) { hit = true; moved.push(x.plural); }
      if (hit) design.modules.push(copy);
    }
  }
  return [...new Set(moved)];
}
