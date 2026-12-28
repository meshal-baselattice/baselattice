/* One of a kind (SPEC 5b2, 28 Dec 2026): a used wardrobe, a car, a painting is one piece, so only one deposit or sale may
   hold it at a time. A link to the piece says so with only_one: { while, values, until?, ends? }. A record holds the
   piece while its choice field (while) has one of values. until is a date field: once that day has passed, a record in
   one of ends (On deposit) no longer holds it. Pure: made.js refuses the save, inside the stock lock (store.js). */
const rowsOf = (f, v) => (f.lines ? (Array.isArray(v?.[f.lines]) ? v[f.lines] : []) : [v || {}]);
export const todayUtc = () => new Date().toISOString().slice(0, 10);

/* The links of a list that hold one piece at a time: a field, or a column of a lines field. */
export const onlyFields = entity => (entity?.fields || []).flatMap(f => (f.type === 'ref' && f.only_one ? [{ key: f.key, ref: f.ref, label: f.label, ...f.only_one }]
  : f.type === 'lines' ? (f.columns || []).filter(c => c.type === 'ref' && f.only_one?.column === c.key).map(c => ({ key: c.key, lines: f.key, ref: c.ref, label: c.label, ...f.only_one })) : []));

const stateOf = (o, r) => String(r.values?.[o.while] ?? '');
export const holdOver = (o, r, today) => !!o.until && (o.ends || []).includes(stateOf(o, r)) && !!r.values?.[o.until] && String(r.values[o.until]).slice(0, 10) < today;
/* Every piece held now: [{ item, record, field, state, until }]. ended: those whose day has passed instead. */
export function holdsOf(records, specs, { sandbox = false, today = todayUtc(), ended = false } = {}) {
  const out = [];
  for (const m of specs) for (const e of m.entities || []) for (const o of onlyFields(e)) for (const r of records) {
    if (r.type !== 'made' || r.app !== m.key || r.entity !== e.key || r.deleting || r.locked || !!r.sandbox !== sandbox || !o.values.includes(stateOf(o, r)) || holdOver(o, r, today) !== ended) continue;
    for (const row of rowsOf(o, r.values)) if (row?.[o.key]) out.push({ item: row[o.key], record: r, entity: e, ref: o.ref, state: stateOf(o, r), until: (o.ends || []).includes(stateOf(o, r)) ? r.values?.[o.until] || null : null, ends: (o.ends || []).includes(stateOf(o, r)) });
  }
  return out;
}
/* The other record that holds what this one wants, or null. A customer's own deposit in another list (Deposits, then
   Sales) does not stop their sale. */
export function heldBy(records, specs, candidate, { today = todayUtc() } = {}) {
  const sandbox = !!candidate.sandbox, mine = holdsOf([candidate], specs, { sandbox, today });
  if (!mine.length) return null;
  const twice = mine.find((h, i) => mine.findIndex(x => x.item === h.item) !== i);
  const party = (r, e) => (e.fields || []).filter(f => f.type === 'ref' && specs.find(m => m.key === f.ref.split('.')[0])?.entities.find(x => x.key === f.ref.split('.')[1])?.base === 'party').map(f => r.values?.[f.key]).filter(Boolean);
  const all = holdsOf(records.filter(r => r.id !== candidate.id), specs, { sandbox, today });
  for (const h of mine) {
    const hit = all.find(x => x.item === h.item && x.ref === h.ref && !(x.ends && (x.record.app !== candidate.app || x.record.entity !== candidate.entity) && party(x.record, x.entity).some(id => party(candidate, h.entity).includes(id))));
    if (hit) return hit;
  }
  return twice ? { ...twice, record: null } : null;
}
/* Rodo's only_one, checked against the list: the choice, its values and the day must be there. Else null. */
export function cleanOnlyOne(raw, fields, columns = null) {
  let o = raw;
  if (typeof o === 'string') { try { o = JSON.parse(o); } catch { return null; } }
  if (!o || typeof o !== 'object' || Array.isArray(o)) return null;
  const w = fields.find(f => f.key === String(o.while || '') && f.type === 'select');
  const pick = v => [...new Set((Array.isArray(v) ? v : [v]).map(x => w?.options.find(y => y.toLowerCase() === String(x ?? '').toLowerCase())).filter(Boolean))];
  const values = pick(o.values), day = fields.find(f => f.key === String(o.until || '') && f.type === 'date'), ends = day ? pick(o.ends).filter(x => values.includes(x)) : [];
  const column = columns ? columns.find(c => c.type === 'ref' && c.key === String(o.column || ''))?.key : null;
  if (!w || !values.length || (columns && !column)) return null;
  return { while: w.key, values, ...(ends.length && { until: day.key, ends }), ...(column && { column }) };
}
