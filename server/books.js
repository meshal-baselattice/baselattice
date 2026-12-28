/* Books and rules (SPEC 5b, 19 Dec 2026): quantities that move, such as stock.
   A module may keep a book (for example "Stock": products, per warehouse) and rules that say which records
   move it while they are in a state:
     purchase orders   add on_hand    while Status is Received
     sales             add reserved   while Status is Confirmed
     sales             remove on_hand while Status is Shipped
     stock adjustments add on_hand    always (a negative quantity takes stock away)
   Nothing is stored for a book. Every figure is worked out from the records each time they are shown, so a
   changed status, an edited row or a deleted order corrects the stock by itself, and every movement names
   the record it came from. The app never works a figure out: it shows what the server returns.
   Rodo writes books and rules as JSON text in the design; cleanBooks checks them like any other part. */
import { recordTitle } from './titles.js';

const clip = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const keyOf = (v, n = 30) => String(v ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, n);
const list = raw => {
  if (typeof raw === 'string') { try { raw = JSON.parse(raw.trim() || '[]'); } catch { return []; } }
  return Array.isArray(raw) ? raw : [];
};
export const BOOK_KINDS = ['on_hand', 'reserved', 'available'];
// The places the owner named, to start the list of places with (made.js firstPlaces).
const places = b => (Array.isArray(b?.places) && b?.place ? [...new Set(b.places.filter(x => typeof x === 'string').map(x => clip(x, 60)).filter(Boolean))].slice(0, 12) : []);
const numeric = f => ['number', 'money'].includes(f?.type);

/* A field's book figure: "stock:on_hand" (this module's book) or "inventory.stock:available". */
export function parseBookField(raw) {
  const m = /^\s*(?:([a-z0-9_]{1,30})\.)?([a-z0-9_]{1,30}):(on_hand|reserved|available)\s*$/.exec(String(raw ?? ''));
  return m ? { module: m[1] || '', book: m[2], kind: m[3] } : null;
}

/* Check books, rules and book fields once every module's refs are resolved ("module.entity").
   modules: the new design's modules (each with _books, _rules from the raw design); others: the live specs. */
export function cleanBooks(modules, others = [], unalias = (a, b) => [a, b]) {
  const all = [...modules, ...others.filter(o => !modules.some(m => m.key === o.key))];
  // "warehouse" (this module) or "inventory.warehouse": the entity's full name, or '' when there is none. Keys a change
  // wrote anew for a module or list the owner has are read as theirs (B102/B105).
  const resolve = (mod, ref) => {
    const parts = String(ref ?? '').split('.').map(x => keyOf(x));
    const [a, b] = unalias(...(parts.length > 1 ? parts : [mod.key, parts[0]]));
    const m = all.find(x => x.key === a), e = m?.entities.find(x => x.key === b);
    return e ? `${m.key}.${e.key}` : '';
  };
  for (const m of modules) {
    const books = [], seen = new Set();
    for (const b of list(m._books).slice(0, 3)) {
      const key = keyOf(b?.key || b?.label);
      const item = resolve(m, b?.item);
      if (!key || seen.has(key) || !item) continue;
      seen.add(key);
      books.push({ key, label: clip(b.label, 30) || key, item, place: b?.place ? resolve(m, b.place) : '', ...(places(b).length && { places: places(b) }) });
    }
    m.books = books;
  }
  const bookOf = (mod, ref) => {
    const [a, b] = String(ref ?? '').includes('.') ? String(ref).split('.') : [mod.key, ref];
    const m = all.find(x => x.key === unalias(keyOf(a))[0]);
    const book = (m?.books || []).find(x => x.key === keyOf(b));
    return book ? { ...book, full: `${m.key}.${book.key}` } : null;
  };
  for (const m of modules) {
    const rules = [];
    for (const r of list(m._rules).slice(0, 12)) {
      const e = m.entities.find(x => x.key === unalias(m.key, keyOf(r?.entity))[1]);
      const book = e && bookOf(m, r?.book);
      if (!book || !['on_hand', 'reserved'].includes(r?.kind) || !['add', 'remove'].includes(r?.sign)) continue;
      // A path is a field of the record ("warehouse") or a column of one of its lines fields ("items.product").
      const at = path => {
        const [a, b] = String(path ?? '').split('.').map(x => keyOf(x));
        const f = e.fields.find(x => x.key === a);
        if (!f) return null;
        if (b) { const c = f.type === 'lines' ? (f.columns || []).find(x => x.key === b) : null; return c ? { path: `${a}.${b}`, lines: a, field: c } : null; }
        return f.type === 'lines' ? null : { path: a, lines: '', field: f };
      };
      const item = at(r.item), qty = at(r.qty), place = r.place ? at(r.place) : null, other = r.place && r.place_or ? at(r.place_or) : null;
      if (!item || item.field.type !== 'ref' || item.field.ref !== book.item) continue;
      if (!qty || !numeric(qty.field) || (item.lines && qty.lines !== item.lines) || (!item.lines && qty.lines)) continue;
      if (r.place && (!place || place.field.type !== 'ref' || place.field.ref !== book.place || (place.lines && place.lines !== item.lines))) continue;
      let when = null;
      if (r.when_field) {
        const w = e.fields.find(x => x.key === keyOf(r.when_field) && ['select', 'yesno'].includes(x.type));
        const vals = (Array.isArray(r.when_values) ? r.when_values : [r.when_values]).map(v => (w?.type === 'yesno' ? (/^(yes|true)$/i.test(String(v)) ? 'yes' : 'no') : String(v ?? ''))).filter(v => (w?.type === 'yesno' ? true : w?.options.includes(v)));
        if (!w || !vals.length) continue;
        when = { field: w.key, values: [...new Set(vals)] };
      }
      rules.push({ entity: e.key, book: book.full, kind: r.kind, sign: r.sign, item: item.path, qty: qty.path, place: place?.path || '', ...(other && !other.lines && !place.lines && other.field.type === 'ref' && other.field.ref === book.place && { place_or: other.path }), when, label: clip(r.label, 60) || `${e.plural}: ${r.sign === 'add' ? 'adds' : 'removes'} ${r.kind === 'reserved' ? 'reserved' : 'stock'}`,
        // B92: what a save that takes it below zero does: "warn" (the default, not stored), "block" or "allow".
        ...(['block', 'allow'].includes(r.below_zero) && { below_zero: r.below_zero }) });
    }
    m.rules = rules;
    delete m._books; delete m._rules;
  }
  // Book figures sit on number fields of the book's own item list; the server fills them, so they are never typed.
  for (const m of modules) for (const e of m.entities) for (const f of e.fields) {
    if (!f._book) continue;
    const p = parseBookField(f._book);
    delete f._book;
    const book = p && bookOf(p.module ? { key: p.module } : m, p.book);
    if (!book || f.type !== 'number' || book.item !== `${m.key}.${e.key}`) continue;
    f.book = `${book.full}:${p.kind}`;
    f.required = false;
    delete f.formula; delete f.fill_from;
  }
  for (const m of modules) if (!m.books.length) delete m.books;
  for (const m of modules) if (!m.rules.length) delete m.rules;
  return modules;
}

/* Every movement the rules make from these records (live, or the preview's trial records). */
export function movements(records, specs, { sandbox = false } = {}) {
  const books = new Map();
  for (const m of specs) for (const b of m.books || []) books.set(`${m.key}.${b.key}`, b);
  const moves = [];
  for (const m of specs) for (const rule of m.rules || []) {
    if (!books.has(rule.book)) continue;
    for (const r of records) {
      if (r.type !== 'made' || r.deleting || r.app !== m.key || r.entity !== rule.entity || !!r.sandbox !== sandbox) continue;
      // A back-order waits for stock (28 Dec 2026): it holds and takes nothing until it is saved with enough there.
      if (r.back_order) continue;
      const v = r.values || {};
      if (rule.when) {
        const now = typeof v[rule.when.field] === 'boolean' ? (v[rule.when.field] ? 'yes' : 'no') : String(v[rule.when.field] ?? '');
        if (!rule.when.values.includes(now)) continue;
      }
      const [lines] = rule.item.includes('.') ? rule.item.split('.') : [''];
      const col = p => (p.includes('.') ? p.split('.')[1] : p);
      const rows = lines ? (Array.isArray(v[lines]) ? v[lines] : []) : [v];
      rows.forEach(row => {
        const item = row?.[col(rule.item)];
        const qty = Number(row?.[col(rule.qty)]);
        if (typeof item !== 'string' || !item || !Number.isFinite(qty) || qty === 0) return;
        // place_or: the place when the first is left empty (goods that came back went to the place that sent them).
        const place = (rule.place ? (rule.place.includes('.') ? row?.[col(rule.place)] : v[rule.place]) : '') || (rule.place_or ? v[rule.place_or] : '');
        moves.push({ book: rule.book, item, place: typeof place === 'string' ? place : '', kind: rule.kind, qty: rule.sign === 'remove' ? -qty : qty,
          source: { id: r.id, app: r.app, entity: r.entity }, label: rule.label, at: r.updated_at || r.created_at || '' });
      });
    }
  }
  return moves;
}

/* What a save would take below zero (B92, 24 Dec 2026). For each item and place the record's rules take from (on hand
   out, or reserved), the figure available there (on hand less reserved; the whole item when the rule names no place)
   before and after the save, when after is below zero and lower than before. mode is the strictest below_zero of the
   record's rules for that book: "block", or "warn" (the default); "allow" is never reported, except on an order: what is
   not there cannot be sold as if it were (28 Dec 2026). leaving: the goods would leave the place now, on a list that
   also holds stock before it leaves, so a back-order is no answer. */
export function shortages(records, specs, record) {
  const sandbox = !!record?.sandbox;
  const others = records.filter(r => !(r.type === 'made' && r.id === record.id));
  const before = movements(records, specs, { sandbox }), after = movements([...others, record], specs, { sandbox });
  const avail = (moves, book, item, place) => moves.filter(m => m.book === book && m.item === item && (!place || m.place === place)).reduce((t, m) => t + (m.kind === 'on_hand' ? m.qty : -m.qty), 0);
  const takes = after.filter(m => m.source.id === record.id && (m.kind === 'on_hand' ? m.qty < 0 : m.qty > 0));
  const rules = specs.filter(m => m.key === record.app).flatMap(m => (m.rules || []).filter(r => r.entity === record.entity));
  const rank = { allow: 0, warn: 1, block: 2 }, out = [], seen = new Set();
  const isOrder = specs.find(m => m.key === record.app)?.entities?.find(e => e.key === record.entity)?.base === 'order';
  const holdsFirst = book => rules.some(r => r.book === book && r.kind === 'reserved' && r.sign === 'add');
  for (const m of takes) {
    const k = `${m.book}|${m.item}|${m.place}`;
    if (seen.has(k)) continue;
    seen.add(k);
    const a = avail(after, m.book, m.item, m.place), b = avail(before, m.book, m.item, m.place);
    if (!(a < 0 && a < b)) continue;
    const mode = rules.filter(r => r.book === m.book).map(r => (r.below_zero === 'allow' && isOrder ? 'warn' : r.below_zero || 'warn')).sort((x, y) => rank[y] - rank[x])[0] || 'warn';
    if (mode !== 'allow') out.push({ book: m.book, item: m.item, place: m.place, before: Math.round(b * 1e6) / 1e6, after: Math.round(a * 1e6) / 1e6, mode, ...(holdsFirst(m.book) && takes.some(x => x.kind === 'on_hand' && `${x.book}|${x.item}|${x.place}` === k) && { leaving: true }) });
  }
  return out;
}

/* Items whose stock is below zero now, place by place (28 Dec 2026): an order went out with more than the city had, and
   nothing said so. available is on hand less reserved, so an order that promises more than there is counts too. A book
   whose rules all allow going below zero is left alone. records: with their books worked out (withBooks). */
export function belowZero(records, specs) {
  const out = [];
  for (const r of records) for (const b of r.books || []) {
    const takes = specs.flatMap(m => m.rules || []).filter(x => x.book === b.book && (x.kind === 'reserved' ? x.sign === 'add' : x.sign === 'remove'));
    if (takes.length && takes.every(x => x.below_zero === 'allow')) continue;
    const places = b.by_place.length ? b.by_place.filter(p => p.available < 0) : b.available < 0 ? [{ name: '', on_hand: b.on_hand, reserved: b.reserved, available: b.available }] : [];
    if (places.length) out.push({ record: r, book: b.label, places });
  }
  return out;
}

/* The records as the owner sees them: each item record of a book gets its figures (into its book fields) and
   a short account (by place, and the latest movements). The stored records are never changed. */
export function withBooks(records, liveSpecs, previewSpecs) {
  const specsOf = sandbox => (sandbox ? previewSpecs : liveSpecs);
  const books = sandbox => specsOf(sandbox).flatMap(m => (m.books || []).map(b => ({ ...b, full: `${m.key}.${b.key}` })));
  if (!books(false).length && !books(true).length) return records;
  const byId = new Map(records.map(r => [r.id, r]));
  const titleOf = id => {
    const r = byId.get(id);
    if (!r) return '';
    return recordTitle(r, [...liveSpecs, ...previewSpecs], byId).slice(0, 60) || 'Record';
  };
  const cache = {};
  const movesOf = sandbox => (cache[sandbox] ||= movements(records, specsOf(sandbox), { sandbox }));
  return records.map(r => {
    if (r.type !== 'made' || r.deleting) return r;
    const sandbox = !!r.sandbox;
    const mine = books(sandbox).filter(b => b.item === `${r.app}.${r.entity}`);
    if (!mine.length) return r;
    const entity = specsOf(sandbox).find(m => m.key === r.app)?.entities.find(e => e.key === r.entity);
    const values = { ...r.values };
    const accounts = mine.map(b => {
      const moves = movesOf(sandbox).filter(x => x.book === b.full && x.item === r.id);
      const sum = (kind, place) => moves.filter(x => x.kind === kind && (place === undefined || x.place === place)).reduce((t, x) => t + x.qty, 0);
      const total = { on_hand: sum('on_hand'), reserved: sum('reserved') };
      total.available = total.on_hand - total.reserved;
      for (const f of entity?.fields || []) {
        const [bk, kind] = String(f.book || '').split(':');
        if (bk === b.full && BOOK_KINDS.includes(kind)) values[f.key] = round(total[kind]);
      }
      const places = b.place ? [...new Set(moves.map(x => x.place))] : [];
      return {
        book: b.full, label: b.label, on_hand: round(total.on_hand), reserved: round(total.reserved), available: round(total.available),
        by_place: places.map(p => { const on = sum('on_hand', p), res = sum('reserved', p); return { place: p, name: p ? titleOf(p) : 'No place given', on_hand: round(on), reserved: round(res), available: round(on - res) }; })
          .sort((a, c) => a.name.localeCompare(c.name)),
        moves: moves.sort((a, c) => String(c.at).localeCompare(String(a.at))).slice(0, 15)
          .map(x => ({ at: x.at, qty: round(x.qty), kind: x.kind, label: x.label, source: { ...x.source, title: titleOf(x.source.id) }, ...(x.place && { place: titleOf(x.place) }) })),
      };
    });
    return { ...r, values, books: accounts };
  });
}
const round = n => Math.round(n * 1e6) / 1e6;
