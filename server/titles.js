/* What a record is called (case 03, L06, 28 Dec 2026). A list may name its records by a link: a delivery check by its
   shop. The stored value is then the shop's inner code, and "8445855713573cb8" was shown and sent as a name. A link
   is followed to the record it names, at most three deep. Pure. */
export const entityIn = (specs, r) => specs.find(m => m.key === r?.app)?.entities.find(e => e.key === r.entity) || null;
/* find: id → record (a Map, an array of records, or a function). Gives '' when there is no name. */
export function recordTitle(r, specs, find, deep = 0) {
  const e = entityIn(specs, r), f = e?.fields.find(x => x.key === e.title), v = r?.values?.[e?.title];
  if (v === null || v === undefined || v === '') return '';
  if (f?.type !== 'ref') return String(v);
  const linked = typeof find === 'function' ? find(v) : find instanceof Map ? find.get(v) : (find || []).find(x => x.type === 'made' && x.id === v);
  return linked && deep < 3 ? recordTitle(linked, specs, find, deep + 1) : '';
}
