/* GET /api/ws/manifest (SPEC section 9, module-config): what a renderer draws the ready-made lists from.
   Built from TYPES and MODULES; workspaces have no config yet (SPEC section 4), so the words
   are the web's own (public/app/assets/workspace.js FIELDS, L, WH_FIELDS and the list pages). The iPhone
   app draws Products, Orders & Customers, Suppliers & Purchases and Contracts from it; the web keeps its
   own copy of these words for now, so change both together.
   Owner only for now: staff.js refuses this route for staff, until access comes from the config (step 6).
   No business figures here (owes, stock value, margin): those stay on the server's own reports. */
import * as store from './store.js';
import { PilotError } from './pilot.js';
import { currencyFor } from './currency.js';
import { journeyOf } from './journey.js';

export const MANIFEST_VERSION = 1;

/* Enum words, as the web shows them (L in workspace.js). */
const LABELS = {
  sales_order: { draft: 'Draft', confirmed: 'Confirmed', delivered: 'Delivered', invoiced: 'Invoiced', cancelled: 'Cancelled' },
  purchase_order: { draft: 'Draft', sent: 'Sent to supplier', received: 'Received', billed: 'Billed', cancelled: 'Cancelled' },
  method: { bank: 'Bank transfer', cash: 'Cash', card: 'Card', cheque: 'Cheque', other: 'Other' },
  product: { active: 'Selling', paused: 'Paused' },
  contract: { draft: 'Draft', active: 'Active', ended: 'Ended' },
  side: { customer: 'With a customer', supplier: 'With a supplier' },
};
const AGE_GROUPS = ['0–2 years', '3–5 years', '6–8 years', '9–12 years', '12+ years', 'All ages'];

/* [key, label, how, help]. how: text, area, email, tel, money, number, date, select:<LABELS key>,
   suggest:<type>[,<type>] (text, with names from those lists), ref:<type>, age. */
const FIELDS = {
  product: [['name', 'Product name', 'text'], ['price', 'Selling price', 'money'], ['cost', 'What it costs you', 'money'], ['stock', 'Recorded stock', 'number'], ['reorder_at', 'Reorder when stock is at', 'number'], ['unit', 'Unit', 'text', 'For example piece, box, kg.'], ['sku', 'SKU or code', 'text'], ['status', 'Status', 'select:product'], ['notes', 'Notes', 'area']],
  category: [['name', 'Category name', 'text', 'For example Plush toys, Puzzles, Outdoor.'], ['notes', 'Notes', 'area']],
  customer: [['name', 'Customer name', 'text'], ['contact_role', 'Contact (role)', 'text', 'For example “Purchasing manager”. Roles are enough.'], ['email', 'Email', 'email'], ['phone', 'Phone', 'tel'], ['payment_terms', 'Payment terms', 'text', 'For example 30 days after invoice.'], ['notes', 'Notes', 'area']],
  supplier: [['name', 'Supplier name', 'text'], ['contact_role', 'Contact (role)', 'text'], ['email', 'Email', 'email'], ['phone', 'Phone', 'tel'], ['payment_terms', 'Payment terms', 'text', 'For example 50% upfront, rest on delivery.'], ['notes', 'Notes', 'area']],
  sales_order: [['customer', 'Customer', 'suggest:customer'], ['amount', 'Order value', 'money'], ['items', 'What was ordered', 'area'], ['status', 'Status', 'select:sales_order'], ['date', 'Order date', 'date'], ['deliver_by', 'Deliver by', 'date'], ['number', 'Order number', 'text'], ['project', 'Project', 'ref:project'], ['notes', 'Notes', 'area']],
  purchase_order: [['supplier', 'Supplier', 'suggest:supplier'], ['amount', 'Order value', 'money'], ['items', 'What you ordered', 'area'], ['status', 'Status', 'select:purchase_order'], ['date', 'Order date', 'date'], ['expected', 'Expected by', 'date'], ['number', 'PO number', 'text'], ['project', 'Project', 'ref:project'], ['notes', 'Notes', 'area']],
  receipt: [['customer', 'Received from', 'suggest:customer'], ['amount', 'Amount', 'money'], ['date', 'Date received', 'date'], ['method', 'How it was paid', 'select:method'], ['invoice_number', 'For invoice number', 'text', 'Reference only. Update the invoice status separately once it is fully paid.'], ['project', 'Project', 'ref:project'], ['notes', 'Note', 'text']],
  contract: [['title', 'Contract', 'text'], ['party', 'With', 'suggest:customer,supplier', 'The customer or supplier.'], ['side', 'Type', 'select:side'], ['value', 'Contract value', 'money'], ['start', 'Starts', 'date'], ['end', 'Ends', 'date'], ['renew_by', 'Decide on renewal by', 'date'], ['payment_terms', 'Payment terms', 'text'], ['status', 'Status', 'select:contract'], ['notes', 'Notes', 'area']],
  price_list: [['name', 'Tier name', 'text', 'For example Key accounts, Retail shops.'], ['discount', 'Discount off trade price (%)', 'number', 'Use 0 for the plain trade price.'], ['notes', 'Notes', 'area']],
};
/* Shown only when Wholesale is on: [type, after key, field], placed as the web places them. */
const WHOLESALE_FIELDS = {
  customer: [['phone', ['address', 'Address', 'area']], ['phone', ['tax_id', 'Tax number', 'text']], ['payment_terms', ['terms_days', 'Credit days', 'number', 'Sets the due date on new invoices. Default 30.']], ['payment_terms', ['price_list', 'Price tier', 'ref:price_list']], ['payment_terms', ['credit_limit', 'Credit limit', 'money', 'You are warned before invoicing past it.']]],
  supplier: [['payment_terms', ['terms_days', 'Credit days', 'number', 'Sets the pay-by date when you receive stock.']]],
  product: [['name', ['category', 'Category', 'suggest:category']], ['category', ['brand', 'Brand', 'text']], ['brand', ['age_group', 'Age group', 'age']], ['price', ['retail_price', 'Retail price (RRP)', 'money']], ['unit', ['case_pack', 'Units per case', 'number', 'Invoices suggest full cases.']], ['sku', ['barcode', 'Barcode', 'text']]],
};

/* Each list's words and how it is listed (SPEC 6: title, subtitle, value, badge, sort; a leading - sorts
   newest or largest first). subtitle is a list: the renderer joins the filled ones with " · ". */
const TYPE_WORDS = {
  product: { label: 'Product', plural: 'Products', add: 'Add product', intro: 'Keep product prices and recorded stock together. Quantities are manual snapshots; orders do not update them.', empty: 'Add a product, or ask BaseLattice to review a price list.', view: { kind: 'list', title: 'name', subtitle: ['sku'], value: 'price', sort: 'name' } },
  category: { label: 'Category', plural: 'Categories', add: 'Add category', intro: 'Group products into categories so stock, prices and reports are easier to read.', empty: 'No categories yet.', view: { kind: 'list', title: 'name', subtitle: ['notes'], sort: 'name' } },
  customer: { label: 'Customer', plural: 'Customers', add: 'Add customer', intro: 'Keep customer details together. Use contact roles and only the personal information you need.', empty: 'No customers yet.', view: { kind: 'list', title: 'name', subtitle: ['contact_role', 'phone', 'email'], sort: 'name' } },
  sales_order: { label: 'Sales order', plural: 'Sales orders', add: 'Add sales order', intro: 'Keep customer orders moving. Record progress from confirmation to delivery and invoicing.', empty: 'No sales orders yet.', view: { kind: 'list', title: 'customer', subtitle: ['number', 'items'], value: 'amount', badge: 'status', sort: '-date' } },
  receipt: { label: 'Payment received', plural: 'Payments received', add: 'Add payment received', intro: 'Keep received payments in view. Log receipts here; update invoice status separately after full payment.', empty: 'No payments recorded yet.', view: { kind: 'list', title: 'customer', subtitle: ['date', 'method'], value: 'amount', sort: '-date' } },
  supplier: { label: 'Supplier', plural: 'Suppliers', add: 'Add supplier', intro: 'The businesses you buy from: materials, stock, services and subcontractors.', empty: 'No suppliers yet.', view: { kind: 'list', title: 'name', subtitle: ['contact_role', 'phone', 'email'], sort: 'name' } },
  purchase_order: { label: 'Purchase order', plural: 'Purchase orders', add: 'Add purchase order', intro: 'Keep supplier orders in view. Record arrival and billing separately as they happen.', empty: 'No purchase orders yet.', view: { kind: 'list', title: 'supplier', subtitle: ['number', 'items'], value: 'amount', badge: 'status', sort: '-date' } },
  contract: { label: 'Contract', plural: 'Contracts', add: 'Add contract', intro: 'Keep agreed terms and renewal dates in view. Customer and supplier agreements are recorded here.', empty: 'No contracts yet.', view: { kind: 'list', title: 'title', subtitle: ['party'], value: 'value', badge: 'status', sort: 'end' } },
  price_list: { label: 'Price tier', plural: 'Price tiers', add: 'Add price tier', intro: 'A tier is a discount off your trade price. Pick one for each customer; new invoices use it.', empty: 'No price tiers yet.', view: { kind: 'list', title: 'name', subtitle: ['notes'], sort: 'name' } },
};

/* The ready-made modules, in the order the web's Modules page shows them. switch: "on" means the owner
   switches it on with one tap (the web's SWITCH_LABEL); "request" means it is asked for (it changes how
   invoices and stock work). Categories sit with Products, as on the web. */
const READY = [
  { id: 'catalog', title: 'Products', icon: 'shippingbox', types: ['product', 'category'], switch: 'on' },
  { id: 'sales', title: 'Orders & Customers', icon: 'person.2', types: ['customer', 'sales_order', 'receipt'], switch: 'on' },
  { id: 'purchasing', title: 'Suppliers & Purchases', icon: 'cart', types: ['supplier', 'purchase_order'], switch: 'on' },
  { id: 'contracts', title: 'Contracts', icon: 'doc.text', types: ['contract'], switch: 'on' },
  { id: 'wholesale', title: 'Wholesale', icon: 'building.2', types: ['price_list'], switch: 'request', actions: ['wholesale.invoice', 'wholesale.quote', 'wholesale.consignment', 'wholesale.receive'] },
];
/* Server actions (SPEC 10), here with their words only: a renderer without a form for one shows it as
   "on the web" (the fallback). The forms come with the action catalogue. */
const ACTIONS = {
  'wholesale.invoice': { label: 'Create invoice', endpoint: '/api/ws/wholesale/invoices' },
  'wholesale.quote': { label: 'Make a bid', endpoint: '/api/ws/wholesale/quotes' },
  'wholesale.consignment': { label: 'Send on consignment', endpoint: '/api/ws/wholesale/consignments' },
  'wholesale.receive': { label: 'Receive stock', endpoint: '/api/ws/wholesale/receive' },
};

function fieldOf(TYPES, type, [key, label, how, help]) {
  const base = TYPES[type][key];
  const f = { key, label, kind: 'text', required: Boolean(base.req) };
  const [what, arg] = how.split(':');
  if (what === 'text' || what === 'area') { f.max = base.max; if (what === 'area') f.multiline = true; }
  else if (what === 'email') { f.kind = 'email'; f.max = base.max; }
  else if (what === 'tel') { f.kind = 'phone'; f.max = base.max; }
  else if (what === 'money' || what === 'number' || what === 'date') f.kind = what;
  else if (what === 'select') Object.assign(f, { kind: 'enum', values: [...base.vals], labels: { ...LABELS[arg] }, default: base.def });
  else if (what === 'age') Object.assign(f, { kind: 'enum', values: [...AGE_GROUPS], labels: Object.fromEntries(AGE_GROUPS.map(a => [a, a])) });
  else if (what === 'suggest') Object.assign(f, { max: base.max, suggest: arg.split(',') });
  else if (what === 'ref') Object.assign(f, { kind: 'ref', type: arg });
  if (help) f.help = help;
  return f;
}

function fieldsFor(TYPES, type, wholesaleOn) {
  const out = [...FIELDS[type]].map(f => wholesaleOn && type === 'product' && f[0] === 'price' ? ['price', 'Trade price', 'money', 'What retailers pay before any tier discount.'] : f);
  if (wholesaleOn) for (const [after, f] of WHOLESALE_FIELDS[type] || []) { const i = out.findIndex(x => x[0] === after); out.splice(i < 0 ? out.length : i + 1, 0, f); }
  return out.map(f => fieldOf(TYPES, type, f));
}

/* The manifest for one workspace profile, from workspace.js's TYPES and MODULES (passed in, as made.js gets
   MODULE_TYPES, so the two files do not import each other). Pure, so it is tested without a server. */
export function buildManifest(profile, { TYPES, MODULES }) {
  const on = new Set(Array.isArray(profile?.modules) ? profile.modules : []);
  const wholesaleOn = on.has('wholesale');
  // A workspace opened straight from the interview has no ready-made lists: Rodo makes modules instead.
  const modules = READY.filter(m => MODULES[m.id] && profile?.coreOnly !== true).map(m => ({ id: m.id, title: m.title, about: MODULES[m.id], icon: m.icon, types: m.types, actions: m.actions || [], on: on.has(m.id), switch: m.switch }));
  const types = {};
  for (const m of modules) for (const t of m.types) {
    const w = TYPE_WORDS[t];
    types[t] = { label: w.label, plural: w.plural, add: w.add, intro: w.intro, empty: w.empty, currency: currencyFor(t, profile), fields: fieldsFor(TYPES, t, wholesaleOn), view: w.view, can: ['view', 'add', 'edit', 'delete'] };
  }
  const actions = Object.fromEntries(modules.flatMap(m => m.actions).map(a => [a, ACTIONS[a]]));
  return { manifestVersion: MANIFEST_VERSION, configVersion: 0, stage: journeyOf(profile).stage, modules, types, actions };
}

export function installManifestRoutes({ app, wrap, needPilot, TYPES, MODULES }) {
  app.get('/api/ws/manifest', needPilot, wrap(async (req, res) => {
    if (req.staff) throw new PilotError(403, 'This part of the workspace is for the owner.');
    const profile = await store.wsProfile(req.pilot.id);
    if (!profile?.setupDone) throw new PilotError(409, 'Finish setting up your workspace first.');
    res.json(buildManifest(profile, { TYPES, MODULES }));
  }));
}
