/* Wholesale and distribution (optional module). No AI.
   Builds on the ordinary workspace records: products carry stock, customers carry trade terms and a
   price tier, and invoices carry line items. Server-made fields (invoice and bill lines, product stock
   moves) live on the record itself, like payments in money.js, so export and delete already cover them.
   - Invoices with lines take stock out; cancelling an unpaid one puts it back.
   - Receiving stock on a supplier bill puts stock in and updates the average unit cost.
   - Bulk upload adds or updates products, customers, suppliers or a stock count, 100 rows at a time.
   Several records change per request. DynamoDB has no transaction across them here, so stock is changed
   first and undone if a later step fails: an invoice is never saved without its stock change. */
import * as store from './store.js';
import { PilotError } from './pilot.js';
import { paidSoFar, writtenOff, balance } from './money.js';
import { purchaseCurrency, salesCurrency, defaultRate } from './currency.js';

const fail = (status, message) => { throw new PilotError(status, message); };
const cents = n => Math.round((Number(n) || 0) * 100) / 100;
const qtyOf = n => Math.round((Number(n) || 0) * 1000) / 1000;
const clip = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const stamp = () => new Date().toISOString();
const isoDay = t => new Date(t).toISOString().slice(0, 10);
const validDay = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && Number.isFinite(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;
const addDays = (day, n) => { const d = new Date(`${day}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return isoDay(d); };
/* Numbers as people type them in sheets: "QAR 1,250.50" is 1250.5; text without digits is not a number. */
const num = v => {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : NaN;
  const t = String(v).replace(/[^\d.\-]/g, '');
  return /\d/.test(t) && Number.isFinite(Number(t)) ? Number(t) : NaN;
};
const moveId = () => `mv-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

export const MAX_LINES = 60;
export const MAX_IMPORT_ROWS = 100;
export const MAX_MOVES = 60;
const MOVE_KINDS = ['opening', 'sale', 'purchase', 'adjust', 'count', 'return', 'cancel', 'consign'];
const ADJUST_REASONS = ['Stock count', 'Damaged', 'Customer return', 'Samples', 'Found stock', 'Other'];

/* A product's recent stock history, newest first, kept short so the record stays small. */
export function withMove(product, move) {
  return [{ id: moveId(), at: stamp(), ...move }, ...(product.moves || [])].slice(0, MAX_MOVES);
}
/* Next number after the highest one already used with this prefix, from 1001. */
export function nextNumber(invoices, prefix = 'INV-') {
  let high = 1000;
  for (const inv of invoices) {
    const n = String(inv.number || '');
    if (!n.startsWith(prefix)) continue;
    const digits = n.slice(prefix.length);
    if (/^\d{1,9}$/.test(digits)) high = Math.max(high, Number(digits));
  }
  return `${prefix}${high + 1}`;
}
/* Price for a customer: their tier's discount off the product's trade (selling) price. */
export function tierPrice(product, list) {
  const base = Number(product?.price) || 0;
  const discount = Number(list?.discount) || 0;
  return cents(base * (1 - discount / 100));
}
export function totals(lines, taxRate) {
  const subtotal = cents(lines.reduce((a, l) => a + l.qty * l.price, 0));
  const tax = cents(subtotal * (Number(taxRate) || 0) / 100);
  return { subtotal, tax, total: cents(subtotal + tax) };
}

/* Change stock on one product, reading it fresh so the revision is current. */
async function changeStock(pilotId, productId, delta, move) {
  const p = await store.wsGet(pilotId, 'product', productId);
  if (!p || p.deleting) throw new store.WorkspaceConflict('A product on this list was deleted. Reload and try again.');
  const before = Number(p.stock) || 0, after = qtyOf(before + delta);
  return store.wsUpdate(pilotId, 'product', p.id, { stock: after, moves: withMove(p, { ...move, qty: qtyOf(delta), balance: after }) }, p.revision);
}
/* Apply several stock changes; if one fails, put back the ones already made. */
async function changeStockAll(pilotId, changes) {
  const done = [];
  try {
    for (const c of changes) { await changeStock(pilotId, c.productId, c.delta, c.move); done.push(c); }
  } catch (err) {
    for (const c of done.reverse()) {
      try { await changeStock(pilotId, c.productId, -c.delta, { kind: 'cancel', ref: c.move.ref, note: 'Undone: the save did not finish', date: c.move.date }); }
      catch (undo) { console.error('stock undo failed', undo?.message); }
    }
    throw err;
  }
  return () => changeStockAll(pilotId, changes.map(c => ({ ...c, delta: -c.delta, move: { kind: 'cancel', ref: c.move.ref, note: 'Undone: the save did not finish', date: c.move.date } })));
}

/* Rodo's approved invoice proposal, saved the wholesale way: lines matched to the catalogue,
   stock checked and taken off, next invoice number. Returns the invoice data to store and an
   undo for the stock if the save does not finish. */
export async function rodoWholesaleInvoice(pilotId, { customer: name, lines: raw, issued: day, due: dueDay, status, paid_on, notes: note, ref }) {
  const profile = await store.wsProfile(pilotId);
  if (!(profile?.modules || []).includes('wholesale')) fail(409, 'Turn on Wholesale in Settings first.');
  const records = (await store.wsList(pilotId)).filter(r => !r.deleting);
  const of = type => records.filter(r => r.type === type);
  const customer = of('customer').find(c => String(c.name).trim().toLowerCase() === String(name || '').trim().toLowerCase());
  if (!customer) fail(409, `Add ${name || 'the customer'} as a customer first (tap Add on the customer card), then save this invoice.`);
  if (!Array.isArray(raw) || !raw.length || raw.length > MAX_LINES) fail(400, 'This invoice has no product lines. Ask BaseLattice to prepare it again.');
  const lines = raw.map((l, i) => {
    const p = records.find(r => r.type === 'product' && r.id === l.product_id);
    if (!p) fail(409, `Line ${i + 1}: that product is no longer in your catalogue.`);
    const qty = Number(l.qty), price = Number(l.price);
    if (!Number.isInteger(qty) || qty <= 0) fail(400, `Line ${i + 1}: the quantity must be a whole number above 0.`);
    if (!Number.isFinite(price) || price < 0) fail(400, `Line ${i + 1}: the price is not valid.`);
    return { p, qty, price: cents(price) };
  });
  const need = new Map();
  for (const l of lines) need.set(l.p.id, (need.get(l.p.id) || 0) + l.qty);
  for (const [id, q] of need) { const p = records.find(r => r.id === id && r.type === 'product'); if (p.stock !== null && p.stock !== undefined && Number(p.stock) < q) fail(409, `Not enough stock for ${p.name}: ${Number(p.stock)} available, ${q} on this invoice.`); }
  const issued = validDay(day) ? day : isoDay(Date.now());
  const terms = Number.isFinite(Number(customer.terms_days)) && customer.terms_days !== null ? Number(customer.terms_days) : 30;
  const due = validDay(dueDay) && dueDay >= issued ? dueDay : addDays(issued, terms);
  const settings = profile.invoiceSettings || {};
  const taxRate = Number(settings.taxRate) || 0;
  const number = nextNumber(of('invoice'), settings.prefix ?? 'INV-');
  const snap = lines.map(l => ({ product_id: l.p.id, sku: l.p.sku || null, name: l.p.name, qty: l.qty, price: l.price, cost: l.p.cost ?? null, case_pack: l.p.case_pack || null }));
  const t = totals(snap, taxRate);
  const tracked = [...need].filter(([id]) => { const p = records.find(r => r.id === id && r.type === 'product'); return p.stock !== null && p.stock !== undefined; });
  const undo = await changeStockAll(pilotId, tracked.map(([productId, q]) => ({ productId, delta: -q, move: { kind: 'sale', ref: number, note: customer.name, date: issued } })));
  const paid = status === 'paid';
  return { undo, data: { customer: customer.name, customer_id: customer.id, number, amount: t.total, subtotal: t.subtotal, tax: t.tax, tax_rate: taxRate, issued, due, status: paid ? 'paid' : 'sent', paid_on: paid ? (validDay(paid_on) ? paid_on : issued) : null, project: null, notes: clip(note, 1000) || null, lines: snap, source: 'wholesale', currency: profile.currency || 'AED' } };
}

/* When a product gets its first cost price, earlier sales of it that were saved without a cost take
   that cost, so gross profit and the P&L stop leaving those units out. Only blank costs are filled;
   a cost already on a line is never changed. Returns how many lines were filled. */
export async function backfillLineCosts(pilotId, product, records) {
  const cost = Number(product?.cost);
  if (!product?.id || product.cost === null || product.cost === undefined || !Number.isFinite(cost)) return 0;
  const blank = l => l?.product_id === product.id && (l.cost === null || l.cost === undefined || l.cost === '');
  let filled = 0;
  for (const r of records.filter(r => ['invoice', 'consignment'].includes(r.type) && Array.isArray(r.lines) && r.lines.some(blank))) {
    const lines = r.lines.map(l => (blank(l) ? (filled++, { ...l, cost }) : l));
    try { await store.wsUpdate(pilotId, r.type, r.id, { lines }, r.revision); }
    catch { filled -= r.lines.filter(blank).length; }   // edited in another window: leave it for next time
  }
  return filled;
}

export function installWholesaleRoutes({ app, wrap, needPilot, limited, validate, MAX_PER_TYPE }) {
  const conflict = err => { if (err instanceof store.WorkspaceConflict) fail(409, err.message); throw err; };
  async function context(req) {
    const profile = await store.wsProfile(req.pilot.id);
    if (!profile?.setupDone) fail(409, 'Finish setting up your workspace first.');
    if (!(profile.modules || []).includes('wholesale')) fail(409, 'Turn on Wholesale in Settings first.');
    const records = (await store.wsList(req.pilot.id)).filter(r => !r.deleting);
    return { profile, records, of: type => records.filter(r => r.type === type) };
  }
  const product = (records, id) => records.find(r => r.type === 'product' && r.id === id);

  const respond = async (req, res, extra = {}) => res.json({ ...extra, records: await store.wsList(req.pilot.id) });

  function readLines(raw, records, { priceKey, label }) {
    if (!Array.isArray(raw) || !raw.length) fail(400, `Add at least one ${label} line.`);
    if (raw.length > MAX_LINES) fail(400, `Use up to ${MAX_LINES} lines. Split larger orders into two.`);
    return raw.map((l, i) => {
      if (!l || typeof l !== 'object') fail(400, `Check line ${i + 1}.`);
      const p = product(records, l.product_id);
      if (!p) fail(400, `Line ${i + 1}: choose a product from your list.`);
      const qty = num(l.qty), price = num(l[priceKey]);
      if (!Number.isFinite(qty) || qty <= 0 || qty > 1e7 || !Number.isInteger(qty)) fail(400, `Line ${i + 1}: the quantity must be a whole number above 0.`);
      if (!Number.isFinite(price) || price < 0 || price > 1e9) fail(400, `Line ${i + 1}: enter the unit ${priceKey === 'cost' ? 'cost' : 'price'} as a number.`);
      return { product: p, qty, price: cents(price) };
    });
  }

  /* ---------- invoices with lines ---------- */
  app.post('/api/ws/wholesale/invoices', needPilot, wrap(async (req, res) => {
    const { profile, records, of } = await context(req);
    const b = req.body || {};
    const customer = of('customer').find(c => c.id === b.customer_id);
    if (!customer) fail(400, 'Choose a customer from your list.');
    if (of('invoice').length >= MAX_PER_TYPE) fail(409, `You have reached ${MAX_PER_TYPE} invoices.`);
    const lines = readLines(b.lines, records, { priceKey: 'price', label: 'product' });
    const need = new Map();
    for (const l of lines) need.set(l.product.id, (need.get(l.product.id) || 0) + l.qty);
    for (const [id, q] of need) {
      const p = product(records, id);
      if (p.stock !== null && p.stock !== undefined && Number(p.stock) < q) fail(409, `Not enough stock for ${p.name}: ${Number(p.stock)} available, ${q} on this invoice.`);
    }
    const issued = b.issued || isoDay(Date.now());
    if (!validDay(issued)) fail(400, 'Choose a valid invoice date.');
    const terms = Number.isFinite(Number(customer.terms_days)) && customer.terms_days !== null ? Number(customer.terms_days) : 30;
    const due = b.due || addDays(issued, terms);
    if (!validDay(due) || due < issued) fail(400, 'The due date must be on or after the invoice date.');
    const settings = profile.invoiceSettings || {};
    const taxRate = b.tax_rate === undefined || b.tax_rate === '' ? Number(settings.taxRate) || 0 : num(b.tax_rate);
    if (!Number.isFinite(taxRate) || taxRate < 0 || taxRate > 100) fail(400, 'The tax rate must be from 0 to 100.');
    const number = clip(b.number, 60) || nextNumber(of('invoice'), settings.prefix ?? 'INV-');
    if (of('invoice').some(i => i.number === number)) fail(409, `Invoice number ${number} is already used.`);
    const notes = clip(b.notes, 1000) || null;
    const snap = lines.map(l => ({ product_id: l.product.id, sku: l.product.sku || null, name: l.product.name, qty: l.qty, price: l.price, cost: l.product.cost ?? null, case_pack: l.product.case_pack || null }));
    const t = totals(snap, taxRate);
    const tracked = [...need].filter(([id]) => { const p = product(records, id); return p.stock !== null && p.stock !== undefined; });
    const undo = await changeStockAll(req.pilot.id, tracked.map(([productId, q]) => ({ productId, delta: -q, move: { kind: 'sale', ref: number, note: customer.name, date: issued } }))).catch(conflict);
    let invoice;
    try {
      invoice = await store.wsCreate(req.pilot.id, { type: 'invoice', customer: customer.name, customer_id: customer.id, number, amount: t.total, subtotal: t.subtotal, tax: t.tax, tax_rate: taxRate, issued, due, status: 'sent', paid_on: null, project: null, notes, lines: snap, source: 'wholesale' });
    } catch (err) { await undo().catch(e => console.error('stock undo failed', e?.message)); conflict(err); }
    await respond(req, res, { invoice });
  }));

  /* ---------- consignment ----------
     Goods go to a shop on a numbered note: stock leaves the warehouse, nothing is invoiced yet.
     At settlement the shop reports what sold and what comes back: sold items are invoiced at the
     note's prices, returned items go back on the shelf, and the note stays open until nothing is left. */
  const remainingOf = l => Math.max(0, Number(l.qty) - Number(l.sold || 0) - Number(l.returned || 0));
  app.post('/api/ws/wholesale/consignments', needPilot, wrap(async (req, res) => {
    const { records, of } = await context(req);
    const b = req.body || {};
    const customer = of('customer').find(c => c.id === b.customer_id);
    if (!customer) fail(400, 'Choose a shop from your customers.');
    if (of('consignment').length >= MAX_PER_TYPE) fail(409, `You have reached ${MAX_PER_TYPE} consignment notes.`);
    const lines = readLines(b.lines, records, { priceKey: 'price', label: 'product' });
    const need = new Map();
    for (const l of lines) need.set(l.product.id, (need.get(l.product.id) || 0) + l.qty);
    for (const [id, q] of need) {
      const p = product(records, id);
      if (p.stock !== null && p.stock !== undefined && Number(p.stock) < q) fail(409, `Not enough stock for ${p.name}: ${Number(p.stock)} available, ${q} on this note.`);
    }
    const date = b.date || isoDay(Date.now());
    if (!validDay(date)) fail(400, 'Choose a valid date.');
    const number = nextNumber(of('consignment'), 'CN-');
    const snap = lines.map(l => ({ product_id: l.product.id, sku: l.product.sku || null, name: l.product.name, qty: l.qty, price: l.price, sold: 0, returned: 0, case_pack: l.product.case_pack || null }));
    const tracked = [...need].filter(([id]) => { const p = product(records, id); return p.stock !== null && p.stock !== undefined; });
    const undo = await changeStockAll(req.pilot.id, tracked.map(([productId, q]) => ({ productId, delta: -q, move: { kind: 'consign', ref: number, note: customer.name, date } }))).catch(conflict);
    let consignment;
    try {
      consignment = await store.wsCreate(req.pilot.id, { type: 'consignment', customer: customer.name, customer_id: customer.id, number, date, status: 'open', notes: clip(b.notes, 1000) || null, lines: snap, settlements: [], source: 'wholesale' });
    } catch (err) { await undo().catch(e => console.error('stock undo failed', e?.message)); conflict(err); }
    await respond(req, res, { consignment });
  }));

  app.post('/api/ws/wholesale/consignments/:id/settle', needPilot, wrap(async (req, res) => {
    const { profile, records, of } = await context(req);
    const note = of('consignment').find(c => c.id === req.params.id);
    if (!note) fail(404, 'That consignment note was not found.');
    if (note.status !== 'open') fail(409, 'This consignment note is already settled.');
    const b = req.body || {};
    if (!Array.isArray(b.lines)) fail(400, 'Enter what was sold and what came back.');
    const lines = (note.lines || []).map(l => ({ ...l }));
    let units = 0;
    for (const x of b.lines) {
      const l = lines[Number(x?.index)];
      if (!l) fail(400, 'A line on this settlement does not match the note. Reload and try again.');
      const sold = Number(x.sold || 0), back = Number(x.returned || 0);
      if (!Number.isInteger(sold) || !Number.isInteger(back) || sold < 0 || back < 0) fail(400, `${l.name}: enter whole numbers.`);
      if (sold + back > remainingOf(l)) fail(400, `${l.name}: only ${remainingOf(l)} left at the shop.`);
      l.sold = Number(l.sold || 0) + sold; l.returned = Number(l.returned || 0) + back; l._sold = sold; l._back = back; units += sold + back;
    }
    if (!units) fail(400, 'Enter at least one item sold or returned.');
    const date = b.date || isoDay(Date.now());
    if (!validDay(date)) fail(400, 'Choose a valid date.');
    const customer = of('customer').find(c => c.id === note.customer_id) || of('customer').find(c => c.name === note.customer);
    const soldLines = lines.filter(l => l._sold > 0).map(l => ({ product_id: l.product_id, sku: l.sku, name: l.name, qty: l._sold, price: l.price, cost: product(records, l.product_id)?.cost ?? null, case_pack: l.case_pack || null }));
    const back = lines.filter(l => l._back > 0 && product(records, l.product_id) && product(records, l.product_id).stock !== null && product(records, l.product_id).stock !== undefined);
    const undo = back.length ? await changeStockAll(req.pilot.id, back.map(l => ({ productId: l.product_id, delta: l._back, move: { kind: 'return', ref: note.number, note: `${note.customer}: unsold, back from consignment`, date } }))).catch(conflict) : null;
    let invoice = null;
    try {
      if (soldLines.length) {
        const settings = profile.invoiceSettings || {};
        const taxRate = Number(settings.taxRate) || 0, t = totals(soldLines, taxRate);
        const terms = customer && Number.isFinite(Number(customer.terms_days)) && customer.terms_days !== null ? Number(customer.terms_days) : 30;
        invoice = await store.wsCreate(req.pilot.id, { type: 'invoice', customer: note.customer, customer_id: customer?.id || note.customer_id, number: nextNumber(of('invoice'), settings.prefix ?? 'INV-'), amount: t.total, subtotal: t.subtotal, tax: t.tax, tax_rate: taxRate, issued: date, due: addDays(date, terms), status: 'sent', paid_on: null, project: null, notes: `Consignment ${note.number}: items sold by the shop`, lines: soldLines, source: 'wholesale', consignment_id: note.id, stock_moved: false });
      }
      const clean = lines.map(({ _sold, _back, ...l }) => l);
      const settlement = { date, invoice: invoice?.number || null, sold: soldLines.reduce((a, l) => a + l.qty, 0), returned: lines.reduce((a, l) => a + (l._back || 0), 0), amount: invoice?.amount || 0 };
      const updated = await store.wsUpdate(req.pilot.id, 'consignment', note.id, { lines: clean, status: clean.every(l => remainingOf(l) === 0) ? 'settled' : 'open', settlements: [...(note.settlements || []), settlement] }, note.revision);
      await respond(req, res, { consignment: updated, invoice });
    } catch (err) {
      if (invoice) await store.wsDelete(req.pilot.id, 'invoice', invoice.id, invoice.revision).catch(e => console.error('settlement invoice undo failed', e?.message));
      if (undo) await undo().catch(e => console.error('stock undo failed', e?.message));
      conflict(err);
    }
  }));

  /* ---------- saved bids ----------
     A bid keeps its lines, prices and payment terms. Nothing moves in stock; converting it to an
     invoice or a consignment note uses the normal routes, which check stock then. */
  const QUOTE_TERMS = [0, 30, 60, 90];
  app.post('/api/ws/wholesale/quotes', needPilot, wrap(async (req, res) => {
    const { profile, records, of } = await context(req);
    const b = req.body || {};
    if (of('quote').length >= MAX_PER_TYPE) fail(409, `You have reached ${MAX_PER_TYPE} bids.`);
    const customer = b.customer_id ? of('customer').find(c => c.id === b.customer_id) : null;
    const name = customer?.name || clip(b.customer, 160);
    if (!name) fail(400, 'Who is this bid for?');
    const lines = readLines(b.lines, records, { priceKey: 'price', label: 'product' });
    const date = b.date || isoDay(Date.now());
    if (!validDay(date)) fail(400, 'Choose a valid bid date.');
    const valid = b.valid_until || null;
    if (valid !== null && (!validDay(valid) || valid < date)) fail(400, 'The valid-until date must be on or after the bid date.');
    const days = Number(b.terms_days || 0);
    if (!QUOTE_TERMS.includes(days)) fail(400, 'Choose ready cash, 30, 60 or 90 days.');
    const settings = profile.invoiceSettings || {};
    const taxRate = b.tax_rate === undefined || b.tax_rate === '' ? Number(settings.taxRate) || 0 : num(b.tax_rate);
    if (!Number.isFinite(taxRate) || taxRate < 0 || taxRate > 100) fail(400, 'The tax rate must be from 0 to 100.');
    const snap = lines.map(l => ({ product_id: l.product.id, sku: l.product.sku || null, name: l.product.name, qty: l.qty, price: l.price, case_pack: l.product.case_pack || null }));
    const t = totals(snap, taxRate);
    const quote = await store.wsCreate(req.pilot.id, { type: 'quote', customer: name, customer_id: customer?.id || null, number: nextNumber(of('quote'), 'QT-'), date, valid_until: valid, status: 'open', converted_to: null, notes: clip(b.notes, 1000) || null, lines: snap, terms_days: days, terms_label: days ? `${days} days credit from delivery` : 'Ready cash on delivery', tax_rate: taxRate, subtotal: t.subtotal, tax: t.tax, amount: t.total, source: 'wholesale' }).catch(conflict);
    await respond(req, res, { quote });
  }));

  /* ---------- credit notes (returns) ----------
     The shop sends goods back, or a price is corrected. Returned units go back on the shelf when
     restock is on (damaged goods do not). The credit comes off what the invoice still owes; any
     credit above that is kept on the note as credit for the customer. */
  const creditedOf = (inv, i) => Number(inv.lines?.[i]?.credited || 0);
  app.post('/api/ws/wholesale/invoices/:id/credit', needPilot, wrap(async (req, res) => {
    const { profile, records, of } = await context(req);
    const inv = records.find(r => r.type === 'invoice' && r.id === String(req.params.id).slice(0, 40));
    if (!inv) fail(404, 'That invoice was not found. It may have been deleted in another window.');
    if (!Array.isArray(inv.lines) || !inv.lines.length) fail(409, 'Credit notes need an invoice made with product lines.');
    if (of('credit_note').length >= MAX_PER_TYPE) fail(409, `You have reached ${MAX_PER_TYPE} credit notes.`);
    const b = req.body || {};
    if (!Array.isArray(b.lines) || !b.lines.length) fail(400, 'Enter how many of each item came back.');
    const lines = inv.lines.map(l => ({ ...l }));
    const credit = [];
    for (const x of b.lines) {
      const i = Number(x?.index), l = lines[i];
      if (!l) fail(400, 'A line on this credit does not match the invoice. Reload and try again.');
      const qty = Number(x.qty || 0);
      if (!Number.isInteger(qty) || qty < 0) fail(400, `${l.name}: enter a whole number.`);
      if (!qty) continue;
      const left = Number(l.qty) - creditedOf(inv, i);
      if (qty > left) fail(400, `${l.name}: only ${left} can still be credited on this invoice.`);
      l.credited = creditedOf(inv, i) + qty;
      credit.push({ index: i, product_id: l.product_id, sku: l.sku, name: l.name, qty, price: l.price, cost: l.cost ?? null, case_pack: l.case_pack || null });
    }
    if (!credit.length) fail(400, 'Enter at least one item to credit.');
    const date = b.date || isoDay(Date.now());
    if (!validDay(date)) fail(400, 'Choose a valid date.');
    if (date < inv.issued) fail(400, 'The credit date cannot be before the invoice date.');
    const restock = b.restock !== false;
    const reason = clip(b.reason, 300) || 'Goods returned';
    const t = totals(credit, inv.tax_rate);
    const applied = Math.min(t.total, balance(inv));
    const number = nextNumber(of('credit_note'), 'CR-');
    const back = new Map();
    if (restock) for (const l of credit) { const p = product(records, l.product_id); if (p && p.stock !== null && p.stock !== undefined) back.set(l.product_id, (back.get(l.product_id) || 0) + l.qty); }
    const undo = back.size ? await changeStockAll(req.pilot.id, [...back].map(([productId, q]) => ({ productId, delta: q, move: { kind: 'return', ref: number, note: `${inv.customer}: returned on ${inv.number}`, date } }))).catch(conflict) : null;
    let note = null;
    try {
      note = await store.wsCreate(req.pilot.id, { type: 'credit_note', customer: inv.customer, customer_id: inv.customer_id || null, number, date, invoice_number: inv.number, invoice_id: inv.id, amount: t.total, subtotal: t.subtotal, tax: t.tax, tax_rate: inv.tax_rate || 0, reason, notes: clip(b.notes, 1000) || null, lines: credit.map(({ index, ...l }) => ({ ...l, restocked: restock })), restock, applied, unapplied: cents(t.total - applied), source: 'wholesale', currency: profile.currency || 'AED' });
      const payments = [...(inv.payments || [])];
      if (applied > 0) payments.push({ id: `pay-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, kind: 'write_off', amount: applied, date, note: `Credit note ${number}`, credit_note: note.id, at: stamp() });
      const left = cents(Number(inv.amount) - paidSoFar({ payments }) - writtenOff({ payments }));
      const patch = { lines, payments };
      if (inv.status !== 'paid' && left <= 0) { patch.status = 'paid'; patch.paid_on = date; }
      const invoice = await store.wsUpdate(req.pilot.id, 'invoice', inv.id, patch, inv.revision);
      await respond(req, res, { credit_note: note, invoice });
    } catch (err) {
      if (note) await store.wsDelete(req.pilot.id, 'credit_note', note.id, note.revision).catch(e => console.error('credit note undo failed', e?.message));
      if (undo) await undo().catch(e => console.error('stock undo failed', e?.message));
      conflict(err);
    }
  }));

  /* Cancel an unpaid invoice that took stock out: the stock goes back and the invoice is removed. */
  app.post('/api/ws/wholesale/invoices/:id/cancel', needPilot, wrap(async (req, res) => {
    const { records } = await context(req);
    const inv = records.find(r => r.type === 'invoice' && r.id === String(req.params.id).slice(0, 40));
    if (!inv) fail(404, 'That invoice was not found. It may have been deleted in another window.');
    if (!Array.isArray(inv.lines) || !inv.lines.length) fail(409, 'Only invoices made with product lines can be cancelled here. Delete other invoices from the invoice form.');
    if (inv.consignment_id) fail(409, 'This invoice settles a consignment note. Record a payment or a credit instead of cancelling it.');
    if (paidSoFar(inv) > 0 || inv.status === 'paid') fail(409, 'This invoice has payments. Remove them before cancelling it.');
    if (req.body?.revision !== undefined && req.body.revision !== inv.revision) fail(409, 'This invoice changed in another window. Reload and try again.');
    const back = new Map();
    for (const l of inv.lines) { const p = product(records, l.product_id); if (p && p.stock !== null && p.stock !== undefined) back.set(l.product_id, (back.get(l.product_id) || 0) + l.qty); }
    const undo = await changeStockAll(req.pilot.id, [...back].map(([productId, q]) => ({ productId, delta: q, move: { kind: 'return', ref: inv.number, note: 'Invoice cancelled', date: isoDay(Date.now()) } }))).catch(conflict);
    try { await store.wsDelete(req.pilot.id, 'invoice', inv.id, inv.revision); }
    catch (err) { await undo().catch(e => console.error('stock undo failed', e?.message)); conflict(err); }
    await respond(req, res, { ok: true });
  }));

  /* ---------- stock ---------- */
  app.post('/api/ws/wholesale/stock', needPilot, wrap(async (req, res) => {
    const { records } = await context(req);
    const b = req.body || {};
    const p = product(records, b.product_id);
    if (!p) fail(400, 'Choose a product from your list.');
    const qty = num(b.qty);
    if (!Number.isFinite(qty) || qty < 0 || qty > 1e7 || !Number.isInteger(qty)) fail(400, 'Enter a whole number of units.');
    const mode = ['add', 'remove', 'set'].includes(b.mode) ? b.mode : fail(400, 'Choose add, remove or set.');
    const current = Number(p.stock) || 0;
    const delta = mode === 'add' ? qty : mode === 'remove' ? -qty : qty - current;
    if (current + delta < 0) fail(400, `Only ${current} in stock. Stock cannot go below zero.`);
    if (delta === 0) fail(400, mode === 'set' ? 'Stock already matches that count.' : 'Enter a quantity above zero.');
    const reason = ADJUST_REASONS.includes(b.reason) ? b.reason : 'Other';
    const product2 = await changeStock(req.pilot.id, p.id, delta, { kind: mode === 'set' ? 'count' : 'adjust', ref: reason, note: clip(b.note, 200) || null, date: isoDay(Date.now()) }).catch(conflict);
    await respond(req, res, { product: product2 });
  }));

  /* Receive stock against a supplier bill: stock in, average cost updated, bill added to payables.
     With a purchase currency (say AED, selling in QAR) the bill and its unit costs stay in AED as the
     supplier billed them, and the rate is saved on the bill. Product cost is kept in the selling
     currency, so each unit cost is converted at that rate before the average is worked out. */
  app.post('/api/ws/wholesale/receive', needPilot, wrap(async (req, res) => {
    const { profile, records, of } = await context(req);
    const b = req.body || {};
    const buy = purchaseCurrency(profile), sell = salesCurrency(profile), foreign = buy !== sell;
    let rate = 1;
    if (foreign) {
      rate = b.fx_rate === undefined || b.fx_rate === null || b.fx_rate === '' ? defaultRate(profile) : num(b.fx_rate);
      if (!Number.isFinite(rate) || rate <= 0 || rate > 1e6) fail(400, `Enter the exchange rate: what ${buy} 1 is worth in ${sell}.`);
      rate = Math.round(rate * 1e6) / 1e6;
    }
    const toSell = v => cents(v * rate);
    /* Landed cost: freight and customs, paid to others in the selling currency, are spread over the lines by
       value and added to each unit's cost, so margins show what the stock really cost to bring in. */
    const extra = k => { if (b[k] === undefined || b[k] === null || b[k] === '') return 0; const v = num(b[k]); if (!Number.isFinite(v) || v < 0 || v > 1e9) fail(400, `Enter the ${k === 'freight' ? 'freight' : 'customs'} as a number.`); return cents(v); };
    const freight = extra('freight'), customs = extra('customs'), landed = cents(freight + customs);
    const supplierName = clip(b.supplier, 160);
    if (!supplierName) fail(400, 'Choose or type the supplier.');
    const lines = readLines(b.lines, records, { priceKey: 'cost', label: 'stock' });
    const date = b.date || isoDay(Date.now());
    if (!validDay(date)) fail(400, 'Choose a valid bill date.');
    let supplier = of('supplier').find(s => s.name.toLowerCase() === supplierName.toLowerCase());
    const terms = supplier && supplier.terms_days !== null && supplier.terms_days !== undefined ? Number(supplier.terms_days) : 30;
    const due = b.due || addDays(date, terms);
    if (!validDay(due) || due < date) fail(400, 'The pay-by date must be on or after the bill date.');
    const linesTotal = cents(lines.reduce((a, l) => a + l.qty * l.price, 0));
    const valueSell = lines.reduce((a, l) => a + l.qty * l.price * rate, 0), unitsAll = lines.reduce((a, l) => a + l.qty, 0);
    const landedPerUnit = l => !landed ? 0 : (valueSell > 0 ? landed * (l.qty * l.price * rate) / valueSell : landed * l.qty / unitsAll) / l.qty;
    const amount = b.amount === undefined || b.amount === '' || b.amount === null ? linesTotal : num(b.amount);
    if (!Number.isFinite(amount) || amount <= 0 || amount > 1e12) fail(400, 'Enter the bill total as a number.');
    const number = clip(b.number, 60) || null;
    if (number && of('bill').some(x => x.number === number && x.supplier.toLowerCase() === supplierName.toLowerCase())) fail(409, `Bill ${number} from ${supplierName} is already recorded.`);
    if (of('bill').length >= MAX_PER_TYPE) fail(409, `You have reached ${MAX_PER_TYPE} bills.`);
    if (!supplier) supplier = await store.wsCreate(req.pilot.id, { type: 'supplier', name: supplierName, contact_role: null, email: null, phone: null, payment_terms: null, notes: null, terms_days: null }).catch(conflict);
    const ref = number || 'Stock received';
    // Weighted average cost: (stock on hand × old cost + received × new cost) ÷ new stock.
    const done = [];
    try {
      for (const l of lines) {
        const p = await store.wsGet(req.pilot.id, 'product', l.product.id);
        if (!p || p.deleting) throw new store.WorkspaceConflict('A product on this list was deleted. Reload and try again.');
        const onHand = Math.max(0, Number(p.stock) || 0), oldCost = Number(p.cost), unit = cents(l.price * rate + landedPerUnit(l));
        const cost = Number.isFinite(oldCost) && p.cost !== null && onHand > 0 ? cents((onHand * oldCost + l.qty * unit) / (onHand + l.qty)) : unit;
        const after = qtyOf((Number(p.stock) || 0) + l.qty);
        const add = landed ? ` + ${sell} ${cents(landedPerUnit(l)).toFixed(2)} freight and customs` : '';
        const note = foreign ? `${supplierName} · ${buy} ${l.price.toFixed(2)} at ${rate} = ${sell} ${toSell(l.price).toFixed(2)}${add}` : `${supplierName}${add}`;
        await store.wsUpdate(req.pilot.id, 'product', p.id, { stock: after, cost, moves: withMove(p, { kind: 'purchase', qty: l.qty, balance: after, ref, note, date }) }, p.revision);
        done.push(l);
      }
    } catch (err) {
      for (const l of done.reverse()) await changeStock(req.pilot.id, l.product.id, -l.qty, { kind: 'cancel', ref, note: 'Undone: the save did not finish', date }).catch(e => console.error('stock undo failed', e?.message));
      conflict(err);
    }
    const snap = lines.map(l => ({ product_id: l.product.id, sku: l.product.sku || null, name: l.product.name, qty: l.qty, cost: l.price, ...(foreign && { cost_local: toSell(l.price) }), ...(landed && { landed_unit: cents(landedPerUnit(l)) }) }));
    let bill;
    try {
      bill = await store.wsCreate(req.pilot.id, { type: 'bill', supplier: supplier.name, number, project: null, category: 'Stock', amount: cents(amount), date, due, status: 'unpaid', paid_on: null, notes: clip(b.notes, 1000) || null, lines: snap, source: 'wholesale', currency: buy, ...(foreign && { fx_rate: rate, fx_to: sell, amount_local: toSell(amount) }), ...(landed && { freight, customs, landed_currency: sell }) });
    } catch (err) {
      for (const l of lines) await changeStock(req.pilot.id, l.product.id, -l.qty, { kind: 'cancel', ref, note: 'Undone: the bill was not saved', date }).catch(e => console.error('stock undo failed', e?.message));
      conflict(err);
    }
    await respond(req, res, { bill });
  }));

  /* ---------- bulk upload ---------- */
  const IMPORT_KINDS = {
    product: ['sku', 'name', 'category', 'brand', 'age_group', 'case_pack', 'barcode', 'unit', 'cost', 'price', 'retail_price', 'stock', 'reorder_at'],
    customer: ['name', 'contact_role', 'email', 'phone', 'address', 'tax_id', 'terms_days', 'credit_limit', 'price_list', 'notes'],
    supplier: ['name', 'contact_role', 'email', 'phone', 'terms_days', 'notes'],
    stock: ['sku', 'name', 'stock'],
  };
  const NUMERIC = new Set(['case_pack', 'cost', 'price', 'retail_price', 'stock', 'reorder_at', 'terms_days', 'credit_limit']);
  app.post('/api/ws/wholesale/import', needPilot, wrap(async (req, res) => {
    if (await limited(req, 'wholesale-import', 300, 3600e3)) fail(429, 'Many uploads in the last hour. Please wait a little and try again.');
    const { profile, records, of } = await context(req);
    const kind = req.body?.kind, rows = req.body?.rows;
    if (!IMPORT_KINDS[kind]) fail(400, 'Choose what you are uploading: products, customers, suppliers or a stock count.');
    if (!Array.isArray(rows) || !rows.length) fail(400, 'The upload has no rows.');
    if (rows.length > MAX_IMPORT_ROWS) fail(400, `Send up to ${MAX_IMPORT_ROWS} rows at a time.`);
    const type = kind === 'stock' ? 'product' : kind;
    const at = stamp(), today = isoDay(Date.now());
    const result = { added: 0, updated: 0, unchanged: 0, skipped: [] };
    const categories = of('category'), lists = of('price_list');
    let count = of(type).length;
    const bySku = new Map(of('product').filter(p => p.sku).map(p => [p.sku.toLowerCase(), p]));
    const byName = new Map(of(type).map(r => [String(r.name).toLowerCase(), r]));
    for (let i = 0; i < rows.length; i++) {
      const row = rows[i], line = Number(req.body.firstRow || 2) + i;
      const skip = reason => result.skipped.push({ row: line, reason });
      try {
        if (!row || typeof row !== 'object' || Array.isArray(row)) { skip('Not a row of values.'); continue; }
        const data = {};
        for (const k of IMPORT_KINDS[kind]) {
          if (!(k in row) || row[k] === null || row[k] === undefined || String(row[k]).trim() === '') continue;
          if (NUMERIC.has(k)) { const n = num(row[k]); if (!Number.isFinite(n)) { throw new PilotError(400, `${k.replace('_', ' ')} is not a number.`); } data[k] = n; }
          else data[k] = String(row[k]).trim();
        }
        if (data.sku) data.sku = data.sku.toUpperCase();
        const existing = (data.sku && bySku.get(data.sku.toLowerCase())) || (data.name && byName.get(data.name.toLowerCase())) || null;
        if (kind === 'stock') {
          if (!existing) { skip(`No product with ${data.sku ? `SKU ${data.sku}` : `name ${data.name || '(blank)'}`}.`); continue; }
          if (!('stock' in data) || data.stock < 0 || !Number.isInteger(data.stock)) { skip('Stock must be a whole number of 0 or more.'); continue; }
          const delta = qtyOf(data.stock - (Number(existing.stock) || 0));
          if (!delta && existing.stock !== null && existing.stock !== undefined) { result.unchanged++; continue; }
          const p = await changeStock(req.pilot.id, existing.id, delta, { kind: 'count', ref: 'Stock count upload', note: null, date: today });
          bySku.set((p.sku || '').toLowerCase(), p); result.updated++; continue;
        }
        if (kind === 'product' && data.category) {
          let cat = categories.find(c => c.name.toLowerCase() === data.category.toLowerCase());
          if (!cat) { cat = await store.wsPutIfMissing(req.pilot.id, { type: 'category', id: store.wsNewId(), name: data.category.slice(0, 80), notes: null, created_at: at, updated_at: at }); categories.push(cat); }
          data.category = cat.name;
        }
        if (kind === 'customer' && data.price_list) {
          const list = lists.find(l => l.name.toLowerCase() === data.price_list.toLowerCase() || l.id === data.price_list);
          if (list) data.price_list = list.id; else { delete data.price_list; }
        }
        if (existing) {
          const { stock, ...rest } = data;
          const fields = validate(type, rest, { partial: true });
          const changed = Object.keys(fields).filter(k => String(fields[k] ?? '') !== String(existing[k] ?? ''));
          const stockChange = kind === 'product' && stock !== undefined && Number.isInteger(stock) && stock >= 0 && stock !== Number(existing.stock);
          if (!changed.length && !stockChange) { result.unchanged++; continue; }
          let rec = existing;
          if (changed.length) rec = await store.wsUpdate(req.pilot.id, type, existing.id, Object.fromEntries(changed.map(k => [k, fields[k]])), existing.revision);
          if (stockChange) rec = await changeStock(req.pilot.id, existing.id, qtyOf(stock - (Number(rec.stock) || 0)), { kind: 'count', ref: 'Upload', note: null, date: today });
          if (rec.sku) bySku.set(rec.sku.toLowerCase(), rec);
          byName.set(String(rec.name).toLowerCase(), rec);
          result.updated++;
        } else {
          if (!data.name) { skip(kind === 'product' ? 'Each new product needs a name.' : 'Each row needs a name.'); continue; }
          if (count >= MAX_PER_TYPE) { skip(`You have reached ${MAX_PER_TYPE} ${type} records.`); continue; }
          const { stock, ...rest } = data;
          const fields = validate(type, rest);
          const rec = { type, id: store.wsNewId(), ...fields, created_at: at, updated_at: at };
          if (kind === 'product') {
            if (stock !== undefined && (stock < 0 || !Number.isInteger(stock))) { skip('Stock must be a whole number of 0 or more.'); continue; }
            rec.stock = stock ?? null;
            if (stock) rec.moves = [{ id: moveId(), at, kind: 'opening', qty: stock, balance: stock, ref: 'Upload', note: 'Opening stock', date: today }];
            if (rec.price != null || rec.cost != null || rec.retail_price != null) rec.currency = profile.currency || 'AED';
          }
          const saved = await store.wsPutIfMissing(req.pilot.id, rec);
          count++;
          if (saved.sku) bySku.set(saved.sku.toLowerCase(), saved);
          byName.set(String(saved.name).toLowerCase(), saved);
          result.added++;
        }
      } catch (err) {
        if (err instanceof PilotError || err instanceof store.WorkspaceConflict) { skip(err.message); continue; }
        throw err;
      }
    }
    await respond(req, res, { result });
  }));
}
