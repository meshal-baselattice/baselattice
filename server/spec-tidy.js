/* Two corrections to a module's design, made by the server and not left to Rodo (28 Dec 2026, a trial of a perfume shop
   in two cities). Pure, and the same when run again, so they apply to new designs and to modules made before
   (store.js reads every module through tidySpec).
   - A day someone promises (delivery, pickup, dispatch) is never locked to a formula: add_days(order_date, 1) becomes
     where it starts ("start"), and the person can change it. A due date or a warranty end stays worked out.
   - An order that comes back (refused, returned) goes back into stock at the place it came back to: the list gets
     "Returned to", and the stock keeps both movements, out and back. Left empty, it is the place that sent it. */
import { withRefund, profitTile } from './refunds.js';

const PROMISED = /\b(deliver\w*|dispatch\w*|pick-? ?ups?|collection|ship(?:ping|ment)?|send)\b/i;
const NOT_PROMISED = /\b(due|warranty|expir\w*|pay\w*|invoice)\b/i;
const BACK = /\b(return\w*|refus\w*|sent back|came back)\b/i, SPOILT = /\b(damag\w*|broken|lost|expired|spoil\w*)\b/i;
export const RETURNED_TO = 'returned_to';

const tidyDate = f => {
  if (f.type !== 'date' || !f.formula || !PROMISED.test(f.label) || NOT_PROMISED.test(f.label)) return f;
  const { formula, ...rest } = f;
  return { ...rest, start: formula };
};
/* A list never says that orders come in by themselves: until WhatsApp is connected nothing does (28 Dec 2026). */
const BY_ITSELF = /\b(whats ?app|instagram|facebook|online shop|website)\b[^.!?]*\b(automatic\w*|by (?:itself|themselves)|arrives?|appears?|comes? in|(?:is|are) (?:added|saved|captured))\b|\b(automatic\w*|by (?:itself|themselves))\b[^.!?]*\b(whats ?app|instagram|facebook)\b/i;
const honest = s => (typeof s === 'string' && BY_ITSELF.test(s) ? s.split(/(?<=[.!?])\s+/).filter(x => !BY_ITSELF.test(x)).join(' ') : s);
const tidyWords = e => (honest(e.intro) === e.intro && honest(e.empty) === e.empty ? e : { ...e, intro: honest(e.intro), empty: honest(e.empty) });
/* An order that goes out or is picked up always has the day it was promised, and shows Late when that day passes
   (28 Dec 2026, live trial: "delivery tomorrow" went into the notes, so nothing could say it was late). Only for lists
   made now (made.js), never when a saved module is read: an owner who takes the date away keeps it away. */
const GOES_OUT = /\b(deliver\w*|pick-? ?up|shipped|shipping|dispatch\w*)\b/i, AN_ORDER = /\border/i;
const PROMISED_DAY = /\b(deliver\w*|dispatch\w*|pick-? ?ups?|collect\w*|ship\w*|needed|wanted|ready|expected|promised|arriv\w*|due)\b/i;
const OVER = /^(done|delivered|completed?|closed|cancell?ed|refused|returned|picked up|collected|received|sent back)\b/i;
/* The choices that finish a record, in their own order. The first choice is where a record starts, never its end
   ("Received" on a new order); Paid ends it only where nothing else does (an order can be paid before it goes out). */
const OVER_TOO = /^(resolved|fixed|rejected|declined|expired|lost|settled|picked-up)\b/i, WELL_ENDED = /^(done|delivered|completed?|closed|picked[ -]up|collected|received|resolved|fixed|settled)\b/i;
const finished = f => {
  const later = (f?.options || []).slice(1), over = later.filter(o => OVER.test(o) || OVER_TOO.test(o));
  return over.some(o => WELL_ENDED.test(o)) ? over : later.filter(o => over.includes(o) || /^paid\b/i.test(o));
};
/* A total named Open (or Not done yet) counts every record that is not finished (28 Dec 2026, live trial: "Open orders"
   counted only New and said 0 beside two Confirmed ones). where_values holds all the finished choices, where_value the
   first of them, so an app that reads only where_value still counts nearly right. */
const STILL_OPEN = /\b(open|unfinished|ongoing|not (?:yet )?(?:done|finished|completed?|delivered|closed|fulfilled))\b/i;
const openTile = (t, e) => {
  if (!STILL_OPEN.test(t?.label || '') || ['invoice', 'payment'].includes(e.base)) return t;
  const state = e.fields.find(f => f.key === t.where_field && f.type === 'select'), over = state ? finished(state) : [];
  // Its own choice by that name ("Open tickets" where the status is Open) is left as it is.
  if (!over.length || (t.where_op !== 'is_not' && STILL_OPEN.test(t.where_value || ''))) return t;
  if (t.where_op === 'is_not' && t.where_value === over[0] && JSON.stringify(t.where_values) === JSON.stringify(over)) return t;
  return { ...t, where_op: 'is_not', where_value: over[0], where_values: over };
};
const tidyTiles = e => {
  if (!Array.isArray(e.tiles) || !Array.isArray(e.fields)) return e;
  const tiles = e.tiles.map(t => profitTile(openTile(t, e), e));
  return tiles.every((t, i) => t === e.tiles[i]) ? e : { ...e, tiles };
};
export function withDeliveryDay(spec, before = null) {
  if (!Array.isArray(spec?.entities)) return spec;
  let changed = false;
  const entities = spec.entities.map(e => {
    if (before?.entities?.some(x => x.key === e.key) || !Array.isArray(e.fields)) return e;
    const picks = e.fields.filter(f => f.type === 'select');
    if (!(e.base === 'order' || AN_ORDER.test(e.name)) || !picks.some(f => GOES_OUT.test(f.label) || (f.options || []).some(o => GOES_OUT.test(o)))) return e;
    if (e.fields.some(f => f.key === 'delivery_date' || (f.type === 'date' && PROMISED_DAY.test(f.label) && !/\b(pay\w*|invoice)\b/i.test(f.label)))) return e;
    changed = true;
    const at = e.fields.findLastIndex ? e.fields.findLastIndex(f => f.type === 'date') : e.fields.map(f => f.type).lastIndexOf('date');
    const field = { key: 'delivery_date', label: 'Delivery date', type: 'date', required: false, list: true, options: [], help: 'The day it was promised, for delivery or pickup.' };
    const state = picks.map(f => ({ f, values: finished(f) })).find(x => x.values.length);
    const due = e.due || (state && { field: field.key, done: '', done_when: { field: state.f.key, values: state.values }, label: 'Late' });
    return { ...e, fields: [...e.fields.slice(0, at + 1), field, ...e.fields.slice(at + 1)], ...(due && { due }) };
  });
  return changed ? { ...spec, entities } : spec;
}
export function tidySpec(spec) {
  if (!Array.isArray(spec?.entities)) return spec;
  const entities = spec.entities.map(x => { const e = withRefund(tidyTiles(tidyWords(x))); return Array.isArray(e.fields) && e.fields.some(f => tidyDate(f) !== f) ? { ...e, fields: e.fields.map(tidyDate) } : e; });
  const given = spec.rules || [];
  let rules = given;
  for (const out of spec.rules || []) {
    if (out.kind !== 'on_hand' || out.sign !== 'remove' || !out.when || !out.place || out.place.includes('.')) continue;
    const i = entities.findIndex(e => e.key === out.entity), e = entities[i];
    const state = e?.fields.find(f => f.key === out.when.field && f.type === 'select'), from = e?.fields.find(f => f.key === out.place && f.type === 'ref');
    if (!state || !from) continue;
    const mine = rules.filter(r => r.entity === out.entity && r.book === out.book && r.item === out.item && r.kind === 'on_hand');
    // Only choices no rule reads yet: a design that already brings returned goods back is left as it is.
    const back = (state.options || []).filter(o => BACK.test(o) && !SPOILT.test(o) && !mine.some(r => r.when?.field === state.key && r.when.values.includes(o)));
    if (!back.length) continue;
    const has = e.fields.find(f => f.type === 'ref' && f.ref === from.ref && f.key !== from.key && (f.key === RETURNED_TO || BACK.test(f.label)));
    if (!has && e.fields.some(f => f.key === RETURNED_TO)) continue;
    if (!has) {
      const at = e.fields.findIndex(f => f.key === state.key) + 1;
      const field = { key: RETURNED_TO, label: 'Returned to', type: 'ref', required: false, list: false, options: [], ref: from.ref, help: `Where it came back to. Empty means ${from.label}.` };
      entities[i] = { ...e, fields: [...e.fields.slice(0, at), field, ...e.fields.slice(at)] };
    }
    rules = [...rules.map(r => (r === out ? { ...r, when: { ...r.when, values: [...r.when.values, ...back] } } : r)),
      { entity: out.entity, book: out.book, kind: 'on_hand', sign: 'add', item: out.item, qty: out.qty, place: has?.key || RETURNED_TO, place_or: out.place, when: { field: state.key, values: back }, label: 'Came back' }];
  }
  return rules === given && entities.every((e, i) => e === spec.entities[i]) ? spec : { ...spec, entities, ...(rules.length && { rules }) };
}
