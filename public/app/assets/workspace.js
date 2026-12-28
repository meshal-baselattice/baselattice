/* BaseLattice owner workspace: a simple admin for a small business, built around the confirmed plan.
   People, projects, tasks, invoices, bills, recorded revenue and costs, and risks.
   Started by pilot.js once the owner is signed in: window.BLWorkspace.start(ctx). */
(() => {
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pad = n => String(n).padStart(2, '0');
  const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const today = () => iso(new Date());
  const addDays = (s, n) => { const d = new Date(`${s}T12:00:00`); d.setDate(d.getDate() + n); return iso(d); };
  const daysBetween = (a, b) => Math.round((Date.parse(`${b}T12:00:00`) - Date.parse(`${a}T12:00:00`)) / 864e5);
  const fmtDate = v => { if (!v) return ''; const d = new Date(`${v}T12:00:00`); return Number.isNaN(d.getTime()) ? '' : new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', ...(d.getFullYear() !== new Date().getFullYear() && { year: 'numeric' }) }).format(d); };
  const initials = s => String(s || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase();
  /* A person the plan added for a role is stored with the role as the name ("Project manager").
     Show the role once and ask for a real name, instead of repeating the role. */
  const roleOnly = m => !!(m?.name && m?.role) && m.name.trim().toLowerCase() === m.role.trim().toLowerCase();

  const LV = { low: 'Low', medium: 'Medium', high: 'High' };
  const L = {
    task: { todo: 'To do', doing: 'In progress', stuck: 'Blocked', done: 'Done' },
    project: { planned: 'Planned', active: 'Active', on_hold: 'On hold', done: 'Done' },
    invoice: { draft: 'Draft', sent: 'Waiting for payment', paid: 'Paid' },
    bill: { unpaid: 'Not paid yet', paid: 'Paid' },
    entry: { income: 'Income', cost: 'Cost' },
    risk: { watching: 'Watching', triggered: 'Happening now', handled: 'Handled' },
    sales_order: { draft: 'Draft', confirmed: 'Confirmed', delivered: 'Delivered', invoiced: 'Invoiced', cancelled: 'Cancelled' },
    purchase_order: { draft: 'Draft', sent: 'Sent to supplier', received: 'Received', billed: 'Billed', cancelled: 'Cancelled' },
    method: { bank: 'Bank transfer', cash: 'Cash', card: 'Card', cheque: 'Cheque', other: 'Other' },
    product: { active: 'Selling', paused: 'Paused' },
    contract: { draft: 'Draft', active: 'Active', ended: 'Ended' },
    side: { customer: 'With a customer', supplier: 'With a supplier' },
    reminder: { open: 'Open', done: 'Done' },
    repeat: { '': 'Does not repeat', day: 'Every day', week: 'Every week', month: 'Every month' },
  };
  const NAMES = { member: 'person', project: 'project', task: 'task', invoice: 'invoice', bill: 'bill', entry: 'income or cost', risk: 'risk', customer: 'customer', supplier: 'supplier', sales_order: 'sales order', purchase_order: 'purchase order', receipt: 'payment received', product: 'product', contract: 'contract', reminder: 'reminder', category: 'category', price_list: 'price tier', requirement: 'setup item', change_request: 'change request' };
  // [key, label, kind, required, options, hint]
  const FIELDS = {
    member: [['name', 'Name', 'text', 1], ['role', 'Role', 'text'], ['email', 'Email', 'email'], ['phone', 'Phone', 'tel'], ['notes', 'Notes', 'area']],
    project: [['name', 'Project name', 'text', 1], ['customer', 'Customer', 'text'], ['value', 'Agreed value', 'money', 0, null, 'What the customer will pay in total, if known.'], ['status', 'Status', 'select', 0, L.project], ['start', 'Start date', 'date'], ['end', 'End date', 'date'], ['notes', 'Notes', 'area']],
    task: [['title', 'Task', 'text', 1], ['assignee', 'Assigned to', 'person'], ['due', 'Due date', 'date'], ['status', 'Status', 'select', 0, L.task], ['priority', 'Priority', 'select', 0, LV], ['project', 'Project', 'project'], ['notes', 'Notes', 'area']],
    invoice: [['customer', 'Customer', 'text', 1], ['amount', 'Amount', 'money', 1], ['status', 'Status', 'select', 0, L.invoice], ['issued', 'Date sent', 'date'], ['due', 'Payment due by', 'date'], ['paid_on', 'Paid on', 'date'], ['number', 'Invoice number', 'text'], ['project', 'Project', 'project'], ['notes', 'Notes', 'area']],
    bill: [['supplier', 'Supplier', 'text', 1], ['amount', 'Amount', 'money', 1], ['category', 'Category', 'category', 0, null, 'For example rent, salaries, materials, software.'], ['status', 'Status', 'select', 0, L.bill], ['date', 'Bill date', 'date'], ['due', 'Pay by', 'date'], ['paid_on', 'Paid on', 'date'], ['number', 'Bill number', 'text'], ['project', 'Project', 'project'], ['notes', 'Notes', 'area']],
    entry: [['kind', 'Type', 'select', 0, L.entry], ['category', 'Category', 'category', 1, null, 'For example cash sale, salaries, rent.'], ['amount', 'Amount', 'money', 1], ['date', 'Date', 'date', 1], ['project', 'Project', 'project'], ['note', 'Note', 'text']],
    customer: [['name', 'Customer name', 'text', 1], ['contact_role', 'Contact (role)', 'text', 0, null, 'For example “Purchasing manager”. Roles are enough.'], ['email', 'Email', 'email'], ['phone', 'Phone', 'tel'], ['payment_terms', 'Payment terms', 'text', 0, null, 'For example 30 days after invoice.'], ['notes', 'Notes', 'area']],
    supplier: [['name', 'Supplier name', 'text', 1], ['contact_role', 'Contact (role)', 'text'], ['email', 'Email', 'email'], ['phone', 'Phone', 'tel'], ['payment_terms', 'Payment terms', 'text', 0, null, 'For example 50% upfront, rest on delivery.'], ['notes', 'Notes', 'area']],
    sales_order: [['customer', 'Customer', 'customer', 1], ['amount', 'Order value', 'money', 1], ['items', 'What was ordered', 'area'], ['status', 'Status', 'select', 0, L.sales_order], ['date', 'Order date', 'date'], ['deliver_by', 'Deliver by', 'date'], ['number', 'Order number', 'text'], ['project', 'Project', 'project'], ['notes', 'Notes', 'area']],
    purchase_order: [['supplier', 'Supplier', 'supplier', 1], ['amount', 'Order value', 'money', 1], ['items', 'What you ordered', 'area'], ['status', 'Status', 'select', 0, L.purchase_order], ['date', 'Order date', 'date'], ['expected', 'Expected by', 'date'], ['number', 'PO number', 'text'], ['project', 'Project', 'project'], ['notes', 'Notes', 'area']],
    receipt: [['customer', 'Received from', 'customer', 1], ['amount', 'Amount', 'money', 1], ['date', 'Date received', 'date', 1], ['method', 'How it was paid', 'select', 0, L.method], ['invoice_number', 'For invoice number', 'text', 0, null, 'Reference only. Update the invoice status separately once it is fully paid.'], ['project', 'Project', 'project'], ['notes', 'Note', 'text']],
    product: [['name', 'Product name', 'text', 1], ['price', 'Selling price', 'money'], ['cost', 'What it costs you', 'money'], ['stock', 'Recorded stock', 'number'], ['reorder_at', 'Reorder when stock is at', 'number'], ['unit', 'Unit', 'text', 0, null, 'For example piece, box, kg.'], ['sku', 'SKU or code', 'text'], ['status', 'Status', 'select', 0, L.product], ['notes', 'Notes', 'area']],
    contract: [['title', 'Contract', 'text', 1], ['party', 'With', 'party', 1, null, 'The customer or supplier.'], ['side', 'Type', 'select', 0, L.side], ['value', 'Contract value', 'money'], ['start', 'Starts', 'date'], ['end', 'Ends', 'date'], ['renew_by', 'Decide on renewal by', 'date'], ['payment_terms', 'Payment terms', 'text'], ['status', 'Status', 'select', 0, L.contract], ['notes', 'Notes', 'area']],
    reminder: [['title', 'Remind me to', 'text', 1], ['at', 'When', 'datetime', 1], ['repeat', 'Repeats', 'select', 0, L.repeat, 'Done moves a repeating reminder on to its next time.'], ['status', 'Status', 'select', 0, L.reminder], ['notes', 'Notes', 'area']],
    category: [['name', 'Category name', 'text', 1, null, 'For example Plush toys, Puzzles, Outdoor.'], ['notes', 'Notes', 'area']],
    price_list: [['name', 'Tier name', 'text', 1, null, 'For example Key accounts, Retail shops.'], ['discount', 'Discount off trade price (%)', 'number', 0, null, 'Use 0 for the plain trade price.'], ['notes', 'Notes', 'area']],
    risk: [['title', 'Risk', 'text', 1], ['watch_for', 'Early sign to watch for', 'area'], ['act_when', 'Act when', 'text'], ['next_step', 'Next step', 'area'], ['owner', 'Responsible person', 'person'], ['likelihood', 'Likelihood', 'select', 0, LV], ['impact', 'Impact', 'select', 0, LV], ['status', 'Status', 'select', 0, L.risk], ['last_seen', 'Last occurrence', 'date'], ['notes', 'Notes', 'area']],
  };
  // Extra fields shown only when the Wholesale module is on: [type, after key, field].
  const WH_FIELDS = {
    customer: [['phone', ['address', 'Address', 'area']], ['phone', ['tax_id', 'Tax number', 'text']], ['payment_terms', ['terms_days', 'Credit days', 'number', 0, null, 'Sets the due date on new invoices. Default 30.']], ['payment_terms', ['price_list', 'Price tier', 'pricelist']], ['payment_terms', ['credit_limit', 'Credit limit', 'money', 0, null, 'You are warned before invoicing past it.']]],
    supplier: [['payment_terms', ['terms_days', 'Credit days', 'number', 0, null, 'Sets the pay-by date when you receive stock.']]],
    product: [['name', ['category', 'Category', 'prodcat']], ['category', ['brand', 'Brand', 'text']], ['brand', ['age_group', 'Age group', 'age']], ['price', ['retail_price', 'Retail price (RRP)', 'money']], ['unit', ['case_pack', 'Units per case', 'number', 0, null, 'Invoices suggest full cases.']], ['sku', ['barcode', 'Barcode', 'text']]],
  };
  const wholesaleOn = () => (S?.profile?.modules || []).includes('wholesale');
  function fieldsFor(type) {
    const base = FIELDS[type];
    if (!wholesaleOn() || !WH_FIELDS[type]) return base;
    const out = base.map(f => type === 'product' && f[0] === 'price' ? ['price', 'Trade price', 'money', 0, null, 'What retailers pay before any tier discount.'] : f);
    for (const [afterKey, f] of WH_FIELDS[type]) { const i = out.findIndex(x => x[0] === afterKey); out.splice(i < 0 ? out.length : i + 1, 0, f); }
    return out;
  }
  const DEFAULTS = { task: { status: 'todo', priority: 'medium' }, project: { status: 'active' }, invoice: { status: 'sent' }, bill: { status: 'unpaid' }, entry: { kind: 'cost' }, risk: { status: 'watching', likelihood: 'medium', impact: 'medium' }, sales_order: { status: 'confirmed' }, purchase_order: { status: 'sent' }, receipt: { method: 'bank' }, product: { status: 'active' }, contract: { status: 'active', side: 'customer' }, reminder: { status: 'open' } };

  const NAV_ALL = [
    ['home', 'Home', 'M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z'],
    ['tasks', 'Tasks', 'M4 6h16M4 12h16M4 18h10M18 16l2 2 3-4'],
    ['reminders', 'Reminders', 'M12 8v4l2.5 2.5M12 21a8 8 0 1 0 0-16 8 8 0 0 0 0 16M5 3 2.5 5.5M19 3l2.5 2.5'],
    ['projects', 'Projects', 'M3 7h7l2 2h9v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z'],
    ['team', 'People & roles', 'M16 19v-1a4 4 0 0 0-8 0v1M12 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6M20 19v-1a3 3 0 0 0-2-2.8M17 5.2a3 3 0 0 1 0 5.6'],
    ['customers', 'Customers', 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8M4 21a8 8 0 0 1 16 0', 'sales'],
    ['sales-orders', 'Sales orders', 'M6 2h12v20l-3-2-3 2-3-2-3 2zM9 7h6M9 11h6M9 15h4', 'sales'],
    ['money-in', 'Customer invoices', 'M12 4v12M7 11l5 5 5-5M5 20h14'],
    ['receipts', 'Payments received', 'M3 7h18v10H3zM12 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5M6 10v4M18 10v4', 'sales'],
    ['suppliers', 'Suppliers', 'M3 21V9l9-6 9 6v12M9 21v-6h6v6', 'purchasing'],
    ['purchase-orders', 'Purchase orders', 'M4 4h2l2.5 11h10L21 7H7M10 20a1 1 0 1 0 0-2 1 1 0 0 0 0 2M18 20a1 1 0 1 0 0-2 1 1 0 0 0 0 2', 'purchasing'],
    ['money-out', 'Supplier bills', 'M12 20V8M7 13l5-5 5 5M5 4h14'],
    ['wholesale', 'Wholesale', 'M3 9l1.5-5h15L21 9M3 9h18v2a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0zM5 13v8h14v-8M10 21v-5h4v5', 'wholesale'],
    ['products', 'Product catalogue', 'M21 8l-9-5-9 5 9 5zM3 8v8l9 5 9-5V8M12 13v8', 'catalog'],
    ['contracts', 'Contracts', 'M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6', 'contracts'],
    ['pnl', 'Revenue & costs', 'M4 20V10M10 20V4M16 20v-7M22 20H2'],
    ['risks', 'Risks', 'M12 3l10 18H2zM12 10v4M12 17.5v.5'],
    ['decisions', 'Decisions', 'M4 5h6v6H4zM14 13h6v6h-6zM10 8h4v8M14 16h-4'],
    ['facts', 'What BaseLattice knows', 'M4 4h16v16H4zM8 8h8M8 12h8M8 16h5'],
    ['plan', 'Your plan', 'M6 3h9l4 4v14H6zM9 12h7M9 16h7M9 8h3'],
    ['settings', 'Settings', 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z'],
  ];
  // Three stable places. Existing detail routes and records remain accessible.
  // The owner's order (28 Dec 2026): New chat, Modules, Connectors, Reports. Memory is in Settings, by Sign out.
  const SIDE = [
    ['rodo', 'Chat', 'M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z'],
    ['now', 'Now', 'M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10M12 1.5v2M12 20.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M1.5 12h2M20.5 12h2'],
    ['dashboard', 'Dashboard', 'M4 20V10M10 20V4M16 20v-7M22 20H2'],
    ['modules', 'Modules', 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z'],
    // SPEC 5h (24 Dec 2026): where customers reach the business (WhatsApp, Instagram), linked to Rodo's modules. Owner only.
    ['connectors', 'Connectors', 'M10 13a5 5 0 0 0 7.5.5l3-3a5 5 0 0 0-7-7l-1.7 1.7M14 11a5 5 0 0 0-7.5-.5l-3 3a5 5 0 0 0 7 7l1.7-1.7'], // a chain link (the owner's pick, 28 Dec 2026)
    // SPEC 7a (B106, B108): a new workspace's reports on Rodo's modules, last (sideOn); older workspaces keep theirs under Modules.
    ['reports', 'Reports', 'M7 3h7l5 5v13H7zM14 3v5h5M10 17v-3M13 17v-5M16 17v-2'],
  ];
  // ERP-style module launcher: every list is reachable by hand, without Rodo.
  const MODULE_GROUPS = [
    ['Your setup', [['setup', 'Setup & requests', ''], ['delivery', 'Delivery & data', '']]],
    ['Product management', [['products', 'Products', 'product'], ['categories', 'Categories', 'category'], ['wholesale', 'Wholesale', '']]],
    ['Consignment', [['consignment', 'Stock at shops', 'consignment']]],
    ['Sales', [['customers', 'Customers', 'customer'], ['sales-orders', 'Sales orders', 'sales_order'], ['money-in', 'Customer invoices', 'invoice'], ['receipts', 'Payments received', 'receipt']]],
    ['Purchasing', [['suppliers', 'Suppliers / vendors', 'supplier'], ['purchase-orders', 'Purchase orders', 'purchase_order'], ['money-out', 'Supplier bills', 'bill']]],
    ['Reports & money', [['dashboard', 'Dashboard', ''], ['reports', 'Reports', ''], ['expenses', 'Expenses', ''], ['pnl', 'Revenue & costs', 'entry'], ['contracts', 'Contracts', 'contract']]],
    ['Operations', [['attention', 'Attention', ''], ['projects', 'Projects', 'project'], ['tasks', 'Tasks', 'task'], ['reminders', 'Reminders', 'reminder'], ['team', 'People & roles', 'member']]],
  ];
  const PAGE_MODULE = { products: 'catalog', categories: 'catalog', wholesale: 'wholesale', consignment: 'wholesale', customers: 'sales', 'sales-orders': 'sales', 'money-in': 'sales', receipts: 'sales', suppliers: 'purchasing', 'purchase-orders': 'purchasing', 'money-out': 'purchasing', contracts: 'contracts' };
  /* A workspace opened straight from the interview (profile.coreOnly, 21 Dec 2026) has only Team and Tasks built
     in: no ready-made lists, no money screens and no setup journey. Everything else is a module Rodo makes. */
  const coreOnly = () => S?.profile?.coreOnly === true;
  const CORE_HIDDEN = new Set(['plan', 'decisions', 'projects', 'reminders', 'risks', 'money-in', 'money-out', 'receipts', 'pnl', 'expenses', 'reports', 'dashboard', 'customers', 'sales-orders', 'suppliers', 'purchase-orders', 'products', 'categories', 'wholesale', 'consignment', 'contracts', 'setup', 'delivery', 'interview']);
  /* The old plan's pages (the plan, its measures and responsibilities, Decisions & Plan B, Risks) are not part of a
     new workspace: a tester read them as tasks from Rodo she could not complete (23 Dec 2026). Opening one goes to the chat. */
  const PLAN_PAGES = new Set(['plan', 'decisions', 'risks']);
  /* B108: the old built-in lists and money pages read only the old built-in records. Opened by their address in a new
     workspace, they go to Modules. Setup, Delivery & data and the interview stay reachable: links still lead there
     (Set up its data). Reports opens the reports of Rodo's modules there (reports.js, SPEC 7a). */
  const OLD_PAGES = new Set([...CORE_HIDDEN].filter(k => !PLAN_PAGES.has(k) && !['setup', 'delivery', 'interview', 'reports'].includes(k)));
  const builtInOn = k => coreOnly() ? !CORE_HIDDEN.has(k) : !PAGE_MODULE[k] || (S?.profile?.modules || []).includes(PAGE_MODULE[k]);
  // The menu: Reports is a place of its own only in a new workspace (SPEC 7a).
  const sideOn = k => (k === 'reports' ? coreOnly() : builtInOn(k));
  /* Ready-made lists the owner can switch on with one tap (from Rodo's suggestions or Modules). Records save either
     way; switching on only shows the list. Wholesale stays a request: it changes how invoices and stock work. */
  const SWITCH_LABEL = { sales: 'Orders & Customers', purchasing: 'Suppliers & Purchases', catalog: 'Products', contracts: 'Contracts' };
  async function switchOn(m, from = 'modules') {
    if (!SWITCH_LABEL[m] || staff()) return false;
    const now = S?.profile?.modules || [];
    if (!now.includes(m)) S.profile = (await call('/api/ws/profile', { modules: [...now, m] })).profile;
    window.blLog?.('module_on', { l: `${m}:${from}` });
    ctx.toast(`${SWITCH_LABEL[m]} is on. Find it under Modules.`);
    draw();
    return true;
  }
  const MODULE_KEYS = new Set(MODULE_GROUPS.flatMap(([, items]) => items.map(i => i[0])));
  /* Staff (staff.js on the server decides; this only trims what they would be refused anyway). */
  const STAFF_PAGES = {
    sales: ['customers', 'sales-orders', 'money-in', 'receipts', 'products', 'categories', 'wholesale', 'consignment', 'tasks', 'reminders'],
    store: ['products', 'categories', 'wholesale', 'suppliers', 'purchase-orders', 'tasks', 'reminders'],
    accounts: ['customers', 'suppliers', 'money-in', 'money-out', 'receipts', 'sales-orders', 'purchase-orders', 'products', 'categories', 'wholesale', 'consignment', 'dashboard', 'reports', 'expenses', 'pnl', 'contracts', 'tasks', 'reminders'],
  };
  const STAFF_LABEL = { sales: 'Sales', store: 'Store', accounts: 'Accounts' };
  const staff = () => S?.staff || null;
  // made: Rodo's modules, open to every role (staff.js MADE); the server trims them to the ones in use.
  // reports: in a new workspace every role reads the reports of the modules it uses (staff.js REPORTS; SPEC 7a).
  const staffMay = page => !staff() || ['rodo', 'now', 'modules', 'account', 'search', 'made'].includes(page) || (page === 'reports' && coreOnly()) || (STAFF_PAGES[staff().role] || []).includes(page);
  const TABS = [...SIDE.map(([key, label]) => [key, label]), ['settings', 'Settings']];
  const groupOf = r => r === 'account' ? 'account' : ['now', 'home', 'interview'].includes(r) ? 'now' : r === 'rodo' ? 'rodo' : r === 'dashboard' ? 'dashboard' : r === 'settings' ? 'settings' : r === 'reports' && coreOnly() ? 'reports' : r === 'connectors' ? 'connectors' : (r === 'modules' || r === 'made' || MODULE_KEYS.has(r)) ? 'modules' : 'settings';
  const MORE_ICON = 'M5 12h.01M12 12h.01M19 12h.01';
  const icon = (d, size = 20) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
  const navList = () => { const on = new Set(S?.profile?.modules || []); return NAV_ALL.filter(n => coreOnly() ? !CORE_HIDDEN.has(n[0]) : !n[3] || on.has(n[3])); };
  const iconOf = key => key === 'attention' ? 'M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9M13.7 21a2 2 0 0 1-3.4 0' : key === 'account' ? 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8M4 21a8 8 0 0 1 16 0' : key === 'setup' ? 'M9 11l3 3 8-8M20 12v7a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h11' : key === 'reports' ? 'M7 3h7l5 5v13H7zM14 3v5h5M10 17v-3M13 17v-5M16 17v-2' : key === 'expenses' ? 'M3 7h18v10H3zM12 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5M7 4h10' : key === 'consignment' ? 'M1 6h13v10H1zM14 10h4l3 3v3h-7M5.5 19a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3M17.5 19a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3' : key === 'categories' ? 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM16.5 13l3.5 3.5-3.5 3.5-3.5-3.5z' : ([...SIDE, ...NAV_ALL].find(n => n[0] === key) || [0, 0, MORE_ICON])[2];

  let ctx, root, S, route = 'now', busy = false, searchQ = '';
  const memoryState = { items: null, total: 0, nextCursor: null, query: '', loading: false, error: '', epoch: 0 };
  let returnVisitDays = 0, captureDraft = '', captureOperationId = null;
  const fmtStamp = value => { const d = new Date(value); return value && Number.isFinite(d.getTime()) ? new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }).format(d) : 'Date not recorded'; };
  const ui = { taskView: matchMedia('(min-width: 900px)').matches ? 'board' : 'list', taskFilter: { q: '', project: '', who: '', mine: '' }, pnlPeriod: 'this_month', listQ: {}, invFilter: 'open', billFilter: 'open' };

  // Shared by workspace sheets and the assistant. Inert backgrounds and a single
  // focus boundary keep both pointer and keyboard interaction inside the dialog.
  let activeModal = null;
  function modal(container, { initial, dismiss, fallback, onRelease } = {}) {
    const previous = activeModal;
    const trigger = previous?.trigger || document.activeElement;
    previous?.release(false);
    const changed = [];
    for (let node = container; node?.parentElement && node !== document.body; node = node.parentElement) {
      for (const sibling of node.parentElement.children) {
        if (sibling !== node && !sibling.inert && sibling.getAttribute('role') !== 'status') { changed.push(sibling); sibling.inert = true; }
      }
    }
    const controls = () => [...container.querySelectorAll('a[href],button,input:not([type=hidden]),select,textarea,[tabindex]')]
      .filter(el => !el.disabled && el.tabIndex >= 0 && !el.closest('[inert]') && el.getClientRects().length);
    const focus = () => {
      const preferred = initial?.();
      const first = (preferred && !preferred.disabled && preferred.getClientRects().length ? preferred : null) || controls()[0] || container.querySelector('[role=dialog]') || container;
      if (first.tabIndex < 0 && !first.hasAttribute('tabindex')) first.tabIndex = -1;
      first.focus({ preventScroll: true });
    };
    const restore = () => {
      const target = trigger?.isConnected && !trigger.closest('[inert]') ? trigger : fallback?.() || root?.querySelector('#ws-main');
      target?.focus({ preventScroll: true });
    };
    const key = e => {
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); dismiss?.(); }
      if (e.key !== 'Tab') return;
      const list = controls(), first = list[0], last = list[list.length - 1];
      if (!list.length) { e.preventDefault(); focus(); }
      else if (e.shiftKey && (document.activeElement === first || !container.contains(document.activeElement))) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && (document.activeElement === last || !container.contains(document.activeElement))) { e.preventDefault(); first.focus(); }
    };
    const guard = e => { if (!container.contains(e.target)) focus(); };
    let released = false;
    const release = (returnFocus = true) => {
      if (released) return;
      released = true;
      document.removeEventListener('keydown', key, true); document.removeEventListener('focusin', guard, true);
      changed.forEach(el => { el.inert = false; });
      if (activeModal?.release === release) { activeModal = null; document.body.classList.remove('ws-locked'); }
      onRelease?.();
      if (returnFocus) restore();
    };
    activeModal = { trigger, release };
    document.body.classList.add('ws-locked');
    document.addEventListener('keydown', key, true); document.addEventListener('focusin', guard, true);
    focus();
    return { release, restore, focus };
  }

  /* Placeholders come from the owner's own approved plan, never a made-up company. */
  const wfName = () => String(ctx?.pilot?.workflow?.name || '').trim();
  const projectExample = () => 'e.g. Order for Bloom Cafe';
  const projectHint = () => wfName() ? `One real job or order you are working on now, for example one that goes through “${wfName()}”.` : 'One real job or order you are working on now.';

  /* ---------- data ---------- */
  async function call(path, body) {
    const recordPath = path.match(/^\/api\/ws\/r\/([^/]+)\/([^/]+)(?:\/delete)?$/);
    if (body !== undefined && recordPath && body.revision === undefined) {
      const current = S?.records?.find(r => r.type === recordPath[1] && r.id === recordPath[2]);
      if (current?.revision !== undefined) body = { ...body, revision: current.revision };
    }
    let r;
    try { r = await fetch(path, { method: body === undefined ? 'GET' : 'POST', credentials: 'same-origin', cache: 'no-store', headers: body === undefined ? {} : { 'Content-Type': 'application/json', 'X-Pilot-Id': ctx.pilot.id }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }); }
    catch { throw Object.assign(new Error('The connection was interrupted. Your changes could not be confirmed. Try again when you are online.'), { code: 'network' }); }
    const data = await r.json().catch(() => ({}));
    if (r.status === 401) { ctx.signedOut(); throw Object.assign(new Error('Signed out'), { status: 401, quiet: true }); }
    if (!r.ok) { const msg = data.error || 'We could not save that. Please try again.'; window.BLHelp?.noteError(msg, r.status, path); throw Object.assign(new Error(msg), { status: r.status, body: data }); }
    if (data.pilot) { ctx.pilot = data.pilot; ctx.adopt(data.pilot); if (S?.plan) S.plan = { ...S.plan, ...data.pilot }; }
    // Made-module answers carry only Rodo's module records: they must not replace the workspace's (Tasks showed 0).
    if (data.records && S && path !== '/api/ws' && !path.startsWith('/api/ws/made')) { S.records = data.records; memoryState.items = null; }
    return data;
  }
  const all = type => S.records.filter(r => r.type === type);
  const byId = id => S.records.find(r => r.id === id);
  const projName = id => byId(id)?.name || '';
  const upsert = rec => { const i = S.records.findIndex(r => r.id === rec.id); if (i >= 0) S.records[i] = rec; else S.records.push(rec); memoryState.items = null; };
  let fmtMoney;
  const money = (v, currency) => currency && currency !== S.profile?.currency ? new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en-AE', { style: 'currency', currency }).format(Number(v) || 0) : fmtMoney.format(Number(v) || 0);
  const moneyShort = v => { const n = Math.abs(Number(v) || 0); const s = n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e4 ? `${Math.round(n / 1e3)}k` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : String(Math.round(n)); return (v < 0 ? '−' : '') + s; };
  function setMoney() { const currency = S.profile?.currency || 'AED'; fmtMoney = new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en-AE', { style: 'currency', currency }); }

  /* ---------- derived numbers ---------- */
  const isOverdueTask = t => t.status !== 'done' && t.due && t.due < today();
  const invOpen = i => i.status === 'sent';
  const invLate = i => invOpen(i) && i.due && i.due < today();
  const billOpen = b => b.status === 'unpaid';
  const billLate = b => billOpen(b) && b.due && b.due < today();
  const sum = (list, f = r => r.amount) => list.reduce((a, r) => a + (Number(f(r)) || 0), 0);
  /* Two currencies: the business sells in the workspace currency and may buy in another (purchase
     currency, set in Settings). Supplier bills and purchase orders are saved in the purchase currency.
     Totals that mix them convert at the rate saved on each bill, else the default rate. */
  const PEGS = { USD: 1, AED: 3.6725, SAR: 3.75, QAR: 3.64, BHD: 0.376, OMR: 0.3845 };
  const pegRate = (from, to) => from === to ? 1 : PEGS[from] && PEGS[to] ? Math.round(PEGS[to] / PEGS[from] * 1e6) / 1e6 : null;
  const sellCur = () => S.profile?.currency || 'AED';
  const buyCur = () => S.profile?.purchaseCurrency || sellCur();
  const twoCur = () => buyCur() !== sellCur();
  const fxRate = () => twoCur() ? (Number(S.profile?.fxRate) > 0 ? Number(S.profile.fxRate) : pegRate(buyCur(), sellCur())) : 1;
  const conv = (amount, r, to) => {
    const v = Number(amount) || 0, from = r?.currency || sellCur();
    if (from === to) return v;
    const rate = Number(r?.fx_rate) || (from === buyCur() && to === sellCur() || from === sellCur() && to === buyCur() ? fxRate() : null);
    if (rate && from === buyCur() && to === sellCur()) return v * rate;
    if (rate && from === sellCur() && to === buyCur()) return v / rate;
    const peg = pegRate(from, to);
    return peg ? v * peg : 0;
  };
  const curApi = { sell: sellCur, buy: buyCur, two: twoCur, rate: fxRate, peg: pegRate, conv };
  /* Part-payments (roundtable step 4): what is still owed. Same rule as server/money.js. */
  const r2 = n => Math.round((Number(n) || 0) * 100) / 100;
  const paidSoFar = r => r2((r.payments || []).filter(p => p.kind !== 'write_off').reduce((a, p) => a + (Number(p.amount) || 0), 0));
  const bal = r => r.status === 'paid' ? 0 : Math.max(0, r2((Number(r.amount) || 0) - sum(r.payments || [])));
  const partPaid = r => r.status !== 'paid' && paidSoFar(r) > 0 && bal(r) > 0;
  const invDate = i => i.issued || i.created_at?.slice(0, 10);
  const billDate = b => b.date || b.created_at?.slice(0, 10);

  function periodRange(p) {
    const d = new Date(); const y = d.getFullYear(), m = d.getMonth();
    if (p === 'this_month') return [iso(new Date(y, m, 1)), iso(new Date(y, m + 1, 0)), 'This month'];
    if (p === 'last_month') return [iso(new Date(y, m - 1, 1)), iso(new Date(y, m, 0)), 'Last month'];
    if (p === 'this_quarter') { const q = Math.floor(m / 3) * 3; return [iso(new Date(y, q, 1)), iso(new Date(y, q + 3, 0)), 'This quarter']; }
    if (p === 'this_year') return [`${y}-01-01`, `${y}-12-31`, 'This year'];
    return ['1900-01-01', '2200-12-31', 'All time'];
  }
  function pnl(from, to, project) {
    const inRange = d => d && d >= from && d <= to;
    const pj = r => !project || r.project === project;
    const inv = all('invoice').filter(i => i.status !== 'draft' && inRange(invDate(i)) && pj(i));
    const bills = all('bill').filter(b => inRange(billDate(b)) && pj(b));
    const ents = all('entry').filter(e => inRange(e.date) && pj(e));
    const income = sum(inv) + sum(ents.filter(e => e.kind === 'income'));
    const costs = sum(bills, b => conv(b.amount, b, sellCur())) + sum(ents.filter(e => e.kind === 'cost'));
    const incCats = {}, costCats = {};
    if (inv.length) incCats['Invoices'] = sum(inv);
    for (const e of ents.filter(e => e.kind === 'income')) incCats[e.category] = (incCats[e.category] || 0) + Number(e.amount);
    for (const b of bills) { const c = b.category || 'Other bills'; costCats[c] = (costCats[c] || 0) + conv(b.amount, b, sellCur()); }
    for (const e of ents.filter(e => e.kind === 'cost')) costCats[e.category] = (costCats[e.category] || 0) + Number(e.amount);
    return { income, costs, profit: income - costs, incCats, costCats };
  }
  function lastMonths(n) {
    const out = []; const d = new Date();
    for (let i = n - 1; i >= 0; i--) {
      const s = new Date(d.getFullYear(), d.getMonth() - i, 1), e = new Date(d.getFullYear(), d.getMonth() - i + 1, 0);
      out.push({ label: new Intl.DateTimeFormat('en-GB', { month: 'short' }).format(s), long: new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric' }).format(s), ...pnl(iso(s), iso(e)) });
    }
    return out;
  }

  /* ---------- shell ---------- */
  function applyTheme(el, profile) {
    el.dataset.theme = profile?.theme || 'light';
    el.dataset.accent = profile?.accent || 'mono';
    // Kept for the next visit, so "Opening your workspace…" is already in the right theme (no dark flash on refresh).
    document.body.dataset.wsTheme = el.dataset.theme;
    try { localStorage.setItem('bl-ws-theme', el.dataset.theme); } catch {}
    // And its logo, so "Opening your workspace…" shows the business's logo next time (BaseLattice's when it has none).
    const slug = location.pathname.split('/')[2];
    if (profile && slug) try { if (profile.logo) localStorage.setItem(`bl-ws-logo:${slug}`, JSON.stringify({ src: profile.logo, name: profile.companyName || '' })); else localStorage.removeItem(`bl-ws-logo:${slug}`); } catch {}
  }
  function brandMark(p) {
    return p?.logo ? `<img class="ws-logo ws-logo-img" src="${esc(p.logo)}" alt="">` : `<span class="ws-logo ws-initials" aria-hidden="true">${esc(initials(p?.companyName))}</span>`;
  }
  /* The side menu on a computer, laid out like ChatGPT (24 Dec 2026): the business and search at the top; the main
     pages (New chat, Modules, Connectors, Reports); the chats under Recents; and who is signed in at the bottom, with Settings and
     Sign out. A teammate keeps Rodo, Modules and Reports.
     28 Dec 2026 (the owner's order): New chat, Modules, Connectors, Reports. What needs the owner is Attention, in
     Modules; its number shows on Modules here, and on the menu button while the menu is closed. S04: Recents is one
     row that opens (assistant.js sideChats). */
  const SIDE_ICON = {
    search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14M21 21l-4.3-4.3',
    panel: 'M4 4h16v16H4zM9.5 4v16',
    new: 'M12 3H6a3 3 0 0 0-3 3v12a3 3 0 0 0 3 3h12a3 3 0 0 0 3-3v-6M17.6 3.4a2 2 0 0 1 2.9 2.9L12 14.8 8.5 15.5l.7-3.5z',
  };
  const personName = () => (staff() ? staff().name : ctx?.person?.name) || '';
  function sideMenu(p) {
    const owner = !staff();
    const pages = (owner ? SIDE.filter(([k]) => sideOn(k) && k !== 'now' && k !== 'rodo') : SIDE.filter(([k]) => k === 'modules' || (k === 'reports' && coreOnly())));
    const who = personName(), sub = owner ? 'Owner' : STAFF_LABEL[staff().role] || 'Teammate';
    return `<div class="ws-side-head">
        <a class="ws-brand" href="#rodo"${owner ? ` data-ai="chat-new" aria-label="${esc(p.companyName)}: new chat with BaseLattice" title="New chat"` : ''}>${brandMark(p)}<strong>${esc(p.companyName)}</strong></a>
        <button type="button" class="ws-side-btn" data-act="side-search" aria-label="Search your workspace" title="Search">${icon(SIDE_ICON.search, 20)}</button>
        <button type="button" class="ws-side-btn" data-act="side-close" aria-label="Close the side menu" title="Close the side menu">${icon(SIDE_ICON.panel, 20)}</button>
      </div>
      <nav class="ws-nav ws-nav-main" aria-label="Main">
        ${owner ? `<button type="button" class="ws-nav-item ws-nav-new" data-ai="chat-new">${icon(SIDE_ICON.new)}<span>New chat</span></button>` : `<a href="#rodo" data-nav="rodo">${window.Voice ? Voice.avatar(22, 'idle') : icon(SIDE[0][2])}<span>Chat</span></a>`}
        ${pages.map(([k, label, d]) => `<a href="#${k}" data-nav="${k}">${icon(d)}<span>${label}</span>${owner && k === 'modules' ? attentionBadge() : ''}</a>`).join('')}
      </nav>
      ${owner ? `<section class="ws-side-sec" id="ws-side-recents" aria-label="Recent chats" data-n="0">
        <button type="button" class="ws-side-h ws-recents-t" data-ai="recents" aria-expanded="false" aria-controls="ws-side-chats"><span class="ws-recents-l">Recents</span><span class="ws-recents-n"></span>${icon('m9 6 6 6-6 6', 16)}</button>
        <div class="ws-side-chats" id="ws-side-chats"></div>
        <div class="ws-side-more" id="ws-side-more"></div>
      </section>` : ''}
      <div class="ws-side-foot">
        <button type="button" class="ws-me" data-act="me" aria-haspopup="menu" aria-expanded="false" aria-controls="ws-me-menu"><span class="ws-me-av" aria-hidden="true">${who ? esc(initials(who)) : icon('M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8M5 20a7 7 0 0 1 14 0', 18)}</span><span class="ws-me-t"><b>${esc(who || 'Your account')}</b><small>${esc(sub)}</small></span></button>
        ${owner ? '<button type="button" class="ws-use" data-act="use" aria-haspopup="dialog" aria-expanded="false" aria-controls="ws-use-card" hidden></button><div class="ws-me-menu ws-use-card" id="ws-use-card" role="dialog" aria-label="Your AI use" hidden></div>' : ''}
        <div class="ws-me-menu" id="ws-me-menu" role="menu" hidden>
          <a role="menuitem" href="#${owner ? 'settings' : 'account'}" data-nav="${owner ? 'settings' : 'account'}">${icon(iconOf('settings'))}<span>${owner ? 'Settings' : 'My account'}</span></a>
          <button type="button" role="menuitem" data-act="signout">${icon('M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10')}<span>Sign out</span></button>
        </div>
      </div>`;
  }
  function shell() {
    const p = S.profile;
    root.innerHTML = `<div class="ws-app"><a href="#ws-main" class="ws-skip">Skip to business workspace</a>
      <aside class="ws-side" id="ws-side" aria-label="Workspace menu">${sideMenu(p)}</aside>
      <div class="ws-scrim" hidden></div>
      <div class="ws-body">
        <header class="ws-top">
          <button type="button" class="ws-side-btn ws-burger" data-act="drawer" aria-label="Open the menu" aria-expanded="false" aria-controls="ws-side">${icon('M4 9h16M4 15h16', 22)}${attentionBadge()}</button>
          ${staff() ? `<a class="ws-top-brand${p?.logo ? ' has-logo' : ''}" href="#now" aria-label="Now — your business workspace">${brandMark(p)}${p?.logo ? '' : `<span class="ws-top-name" aria-hidden="true">${esc(p.companyName)}</span>`}</a>`
            : `<a class="ws-top-brand${p?.logo ? ' has-logo' : ''}" href="#rodo" data-ai="chat-new" aria-label="${esc(p.companyName)}: new chat with BaseLattice">${brandMark(p)}${p?.logo ? '' : `<span class="ws-top-name" aria-hidden="true">${esc(p.companyName)}</span>`}</a>`}
          <span class="ws-top-side"><button type="button" class="ws-side-btn" data-act="side-open" aria-label="Open the side menu" title="Open the side menu">${icon(SIDE_ICON.panel, 20)}${attentionBadge()}</button></span>
          <div class="ws-top-context"><a class="ws-top-back" id="ws-top-back" href="#modules" hidden aria-label="Back to modules">${icon('M15 18l-6-6 6-6', 20)}</a><h1 class="ws-title" id="ws-title">Now</h1><span class="ws-top-business">${esc(p.companyName)}</span></div>
          <label class="ws-search"><span class="vh">Search your workspace</span>${icon('M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14M21 21l-4.3-4.3', 18)}<input id="ws-search" type="search" placeholder="${coreOnly() ? 'Search your workspace…' : 'Search tasks, customers, bills…'}" autocomplete="off"><button type="button" class="ws-search-x" data-act="search-close" aria-label="Close search">${icon('M6 6l12 12M18 6 6 18', 18)}</button></label>
          <button type="button" class="ws-side-btn ws-top-search" data-act="side-search" aria-label="Search your workspace" title="Search">${icon(SIDE_ICON.search, 20)}</button>
          ${staff() ? '' : `<button type="button" class="ws-side-btn ws-top-new" data-ai="chat-new" aria-label="New chat" title="New chat">${icon(SIDE_ICON.new, 20)}</button>`}
        </header>
        <main class="ws-main" id="ws-main" tabindex="-1"></main>
      </div>
      <nav class="ws-tabs" aria-label="Main sections">${(staff() ? [['rodo', 'Chat'], ['modules', 'Modules'], ...(coreOnly() ? [['reports', 'Reports']] : []), ['account', 'Account']] : TABS.filter(([k]) => sideOn(k) && k !== 'now')).map(([k, label]) => `<a href="#${k}" data-tab="${k}">${k === 'rodo' && window.Voice ? Voice.avatar(26, 'idle') : icon(k === 'more' ? MORE_ICON : iconOf(k), 22)}<span>${label}</span></a>`).join('')}</nav>
      <div class="ws-sheet-wrap" id="ws-sheet" hidden></div>
      <div class="ws-tip" id="ws-tip" role="status" hidden></div>
    </div>`;
    applyTheme(root, p);
    usage();
    root.querySelector('.ws-skip').addEventListener('click', e => { e.preventDefault(); const main = root.querySelector('#ws-main'); main?.focus(); main?.scrollIntoView({ block: 'start' }); });
    root.querySelector('#ws-search').addEventListener('input', e => { searchQ = e.target.value.trim(); draw(); });
    { const input = root.querySelector('#ws-search'), app = root.querySelector('.ws-app');
      input.addEventListener('keydown', e => { if (e.key !== 'Escape') return; input.value = ''; searchQ = ''; app.classList.remove('searching'); draw(); root.querySelector('[data-act="side-search"]')?.focus(); });
      input.addEventListener('blur', () => { if (!input.value.trim()) app.classList.remove('searching'); });
      try { if (localStorage.getItem('bl-ws-side') === 'closed') app.classList.add('side-closed'); } catch {} }
    if (!staff()) window.BLAssistant?.attach({
      app: root.querySelector('.ws-app'), call, pilotId: ctx.pilot.id, toast: ctx.toast, person: () => ctx.person || null, searching: () => searchQ.length >= 2,
      profile: () => S.profile, records: () => S.records, switchOn: m => switchOn(m, 'rodo'), switchLabel: SWITCH_LABEL,
      saved: rec => { const i = S.records.findIndex(r => r.type === rec.type && r.id === rec.id); if (i >= 0) S.records[i] = rec; else S.records.push(rec); memoryState.items = null; draw(); },
    });
    // Rodo's chat draws the modules he makes and the imports it runs, so made.js can work before Modules opens.
    if (!staff()) window.BLMade?.use?.(madeApi());
    root.querySelector('.ws-app').addEventListener('bl-attention', attentionChanged);
  }
  const TITLES = { attention: 'Attention', account: 'My account', now: 'Now', memory: 'Memory', rodo: 'Chat', workspace: 'Records', insights: 'Insights', strategy: 'Your plan', home: 'Now', tasks: 'Tasks', reminders: 'Reminders', projects: 'Projects', team: 'People & roles', customers: 'Customers', 'sales-orders': 'Sales orders', receipts: 'Payments received', suppliers: 'Suppliers', 'purchase-orders': 'Purchase orders', products: 'Product catalogue', wholesale: 'Wholesale', contracts: 'Contracts', 'money-in': 'Customer invoices', 'money-out': 'Supplier bills', pnl: 'Revenue & costs', risks: 'Risks', decisions: 'Decisions', facts: 'What BaseLattice knows', plan: 'Your plan', settings: 'Settings', more: 'More', modules: 'Modules', setup: 'Your setup', interview: 'Your system', made: 'Made for you', delivery: 'Delivery & data', categories: 'Categories', consignment: 'Consignment', dashboard: 'Dashboard', reports: 'Reports', connectors: 'Connectors', expenses: 'Expenses' };
  const RECORD_ROUTE_TYPES = { tasks: 'task', reminders: 'reminder', projects: 'project', team: 'member', customers: 'customer', 'sales-orders': 'sales_order', receipts: 'receipt', suppliers: 'supplier', 'purchase-orders': 'purchase_order', products: 'product', categories: 'category', contracts: 'contract', 'money-in': 'invoice', 'money-out': 'bill', pnl: 'entry', risks: 'risk' };
  function draw() {
    const main = root.querySelector('#ws-main');
    if (!main) return;
    const r = searchQ.length >= 2 ? 'search' : route;
    // A teammate's home (Rodo) carries the business's name, with its logo beside it on the phone (B90).
    root.querySelector('#ws-title').textContent = r === 'search' ? 'Search' : staff() && (route === 'now' || route === 'rodo') ? S.profile?.companyName || 'Home' : TITLES[route] || 'Now';
    const g = groupOf(route);
    { const back = root.querySelector('#ws-top-back'); if (back) back.hidden = !(r !== 'search' && g === 'modules' && route !== 'modules'); }
    root.querySelector('.ws-app').dataset.route = route;
    window.BLAssistant?.sideChats?.();
    root.querySelector('.ws-app').dataset.staff = staff() ? '1' : '';
    // While search results show, the side menu marks no page: the page is Search (24 Dec 2026).
    root.querySelectorAll('[data-nav]').forEach(a => { const on = r !== 'search' && a.dataset.nav === g; a.classList.toggle('on', on); on ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'); });
    const group = g;
    root.querySelectorAll('[data-tab]').forEach(a => { const on = a.dataset.tab === group; a.classList.toggle('on', on); on ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'); });
    const list = main.querySelector('.mf-scroll'), at = list && { key: list.dataset.k, top: list.scrollTop, left: list.scrollLeft };
    main.innerHTML = (PAGES[r] || PAGES.now)();
    pageHead(main, r);
    paintAttentionBadge();
    after[r]?.(main);
    // A list that scrolls in its own box (made.js) keeps its place when the page is drawn again.
    { const now = at && main.querySelector('.mf-scroll'); if (now && now.dataset.k === at.key) { now.scrollTop = at.top; now.scrollLeft = at.left; } }
  }
  /* Modern look (25 Dec 2026, ChatGPT as the reference): a page's title sits in the page, with one grey line under it
     and the page's main actions beside it (Create a module, the search, Add task on a computer). The top bar keeps the
     title as the page's heading for screen readers. Rodo, Now, search results, a record's own page, a module's About
     and a connector's page have their own heading and no head. A page marks its grey line with data-head-sub (or
     starts with a .ws-lede) and its actions with data-head-act; they move into the head, so their listeners keep
     working. data-head-act="wide" copies the action there for computers only: a phone keeps it where it was (the +
     beside the search, B159). */
  const HEAD_SUB = { attention: () => attentionLine(), modules: () => (staff() ? '' : 'What BaseLattice made for your business. Ask it for a new one any time.') };
  function pageHead(main, r) {
    const app = root.querySelector('.ws-app'), hash = location.hash;
    const own = ['rodo', 'now', 'home', 'interview', 'search'].includes(r) || (r === 'made' && (/[?&](d|ask|doc)=/.test(hash) || !!main.querySelector('.mf-recpage')))
      || (r === 'connectors' && /[?&]c=/.test(hash));
    app.classList.toggle('has-head', !own);
    if (own) return;
    const head = document.createElement('header'), text = document.createElement('div'), title = document.createElement('p');
    head.className = 'ws-page-head'; text.className = 'ws-page-t'; title.className = 'ws-page-title';
    title.setAttribute('aria-hidden', 'true');
    title.textContent = root.querySelector('#ws-title').textContent;
    text.append(title);
    const line = main.querySelector('[data-head-sub]') || [...main.children].slice(0, 3).find(el => el.matches('p.ws-lede')), words = HEAD_SUB[r]?.();
    if (line) { line.className = 'ws-page-sub'; line.removeAttribute('data-head-sub'); text.append(line); }
    else if (words) { const p = document.createElement('p'); p.className = 'ws-page-sub'; p.textContent = words; text.append(p); }
    head.append(text);
    const acts = [...main.querySelectorAll('[data-head-act]')].map(el => {
      if (el.dataset.headAct !== 'wide') return el;
      const copy = el.cloneNode(true);
      el.classList.add('ws-narrow-only'); copy.classList.add('ws-wide-only'); copy.removeAttribute('data-head-act'); el.removeAttribute('data-head-act');
      return copy;
    });
    if (acts.length) { const box = document.createElement('div'); box.className = 'ws-page-acts'; box.append(...acts); head.append(box); }
    main.prepend(head);
  }
  function go() {
    const hash = (location.hash || '#rodo').slice(1), queryAt = hash.indexOf('?');
    let h = queryAt < 0 ? hash : hash.slice(0, queryAt);
    const query = new URLSearchParams(queryAt < 0 ? '' : hash.slice(queryAt + 1));
    if (h === 'home') h = 'now';
    if (h === 'insights') h = 'pnl';
    if (h === 'strategy') h = 'decisions';
    if (h === 'consignment') { window.BLWholesale?.setTab?.('consign'); h = 'wholesale'; }
    const wasRoute = route;
    route = TITLES[h] ? h : 'now';
    if (!staffMay(route)) route = 'now';
    if (coreOnly() && PLAN_PAGES.has(route)) route = 'now';
    if (coreOnly() && OLD_PAGES.has(route)) route = 'modules';
    /* S03 (UX review, 25 Dec 2026): an owner's Now is Rodo's first message in the chat, so Now, and any
       address that used to fall back to it, opens the chat. A teammate's home is unchanged. */
    if (!staff() && route === 'now') { route = 'rodo'; if (h !== 'rodo') history.replaceState(history.state, '', `${location.pathname}${location.search}#rodo`); }
    ui.fullQueue = h === 'now' && query.get('all') === '1';
    // B94: the Team page reads who has joined each time it opens, not only the first time.
    if (route === 'team' && wasRoute !== 'team' && teamAccess && !staff()) call('/api/pilot/team').then(t => { const moved = JSON.stringify(t) !== JSON.stringify(teamAccess); teamAccess = t; if (moved && route === 'team') draw(); }).catch(() => {});
    window.blLog?.('ws_view', { s: route });
    draw();
    // Setup changes from Rodo's Add cards and from the team, so pages that show it fetch the latest.
    if (!staff() && ['now', 'modules', 'setup'].includes(route)) { const at = route; call('/api/ws/journey').then(j => { S.journey = j; if (route === at) draw(); }).catch(() => {}); }
    // B124: closing a record panel with Back keeps the list where it was; any other move starts at the top.
    if (!window.BLMade?.keepScroll?.()) { root.querySelector('#ws-main')?.scrollTo?.(0, 0); root.querySelector('.mf-scroll')?.scrollTo(0, 0); window.scrollTo(0, 0); }
    if (query.has('record')) {
      const id = query.get('record'), type = RECORD_ROUTE_TYPES[route];
      const record = typeof id === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(id) && type ? S.records.find(r => r.type === type && r.id === id) : null;
      if (record) openForm(type, record);
      else ctx.toast('This record wasn’t found in this view.');
    }
    if (route === 'memory' && query.has('event')) {
      const id = query.get('event');
      if (typeof id === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(id)) openMemoryEvent(id);
      else ctx.toast('This memory link is not valid.');
    }
  }

  /* ---------- shared bits ---------- */
  const lede = text => `<p class="ws-lede">${text}</p>`;
  const chip = (text, tone = '') => `<span class="ws-chip ${tone}">${esc(text)}</span>`;
  const empty = (text, type, extra = '') => `<div class="ws-empty"><p>${text}</p><div class="ws-row">${type ? `<button type="button" class="ws-btn primary" data-new="${type}">Add ${NAMES[type]}</button>` : ''}${extra}</div></div>`;
  const importHint = '<a class="ws-btn ghost" href="#settings" data-import-link>Bring your records with you</a>';
  const moneyTabs = () => `<div class="ws-seg" role="tablist">${[['money-in', 'Customer invoices'], ['money-out', 'Supplier bills'], ['pnl', 'Revenue & costs']].map(([k, l]) => `<a href="#${k}" class="${route === k ? 'on' : ''}" role="tab" aria-selected="${route === k}">${l}</a>`).join('')}</div>`;
  const listSearch = (key, ph, attrs = '') => `<label class="ws-filter-q"${attrs}><span class="vh">${ph}</span>${icon('M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14M21 21l-4.3-4.3', 16)}<input type="search" data-q="${key}" value="${esc(ui.listQ[key] || '')}" placeholder="Search"></label>`;
  const matchQ = (r, q) => !q || Object.values(r).some(v => typeof v === 'string' && v.toLowerCase().includes(q.toLowerCase())) || (r.project && projName(r.project).toLowerCase().includes(q.toLowerCase()));
  const tile = (label, value, sub = '', tone = '', href = '') => {
    const currency = fmtMoney.formatToParts(0).find(p => p.type === 'currency')?.value;
    const amount = typeof value === 'string' && currency && value.includes(currency) ? value.replace(currency, '').replace(/\s/g, '') : null;
    const figure = amount ? `<strong class="ws-amount"><span class="ws-currency">${esc(currency)}</span><span class="ws-amount-value">${esc(amount)}</span></strong>` : `<strong>${value}</strong>`;
    return `<${href ? `a href="${href}"` : 'div'} class="ws-tile ${tone}${amount?.length > 10 ? ' ws-tile-wide' : ''}"><span>${label}</span>${figure}${sub ? `<small>${sub}</small>` : ''}</${href ? 'a' : 'div'}>`;
  };
  const dueText = (d, done) => { if (!d) return ''; if (done) return fmtDate(d); const n = daysBetween(today(), d); return n < 0 ? `${-n} day${n === -1 ? '' : 's'} late` : n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : fmtDate(d); };

  /* ---------- pages ---------- */
  const PAGES = {};
  const after = {};

  PAGES.rodo = () => staff() ? '<div id="team-rodo" class="tr"></div>' : '<div id="rodo-dock" class="rodo-dock"></div>';
  after.rodo = main => staff() ? window.BLTeamRodo?.mount(main.querySelector('#team-rodo'), { call, refresh: () => window.BLMade?.refresh?.() }) : window.BLAssistant?.dock(main.querySelector('#rodo-dock'));

  /* A short brief is a view over saved records, not a claim that we can see
     everything happening inside the business. The full queue stays inspectable. */
  function attentionItems() {
    const shared = window.BLAssistant?.attention?.();
    if (Array.isArray(shared?.alerts)) {
      const items = shared.alerts.filter(alert => !alert.state || alert.state === 'open').map(alert => {
        const refs = alert.sources || [];
        // A new workspace has no Reminders page: a due reminder's card in the chat has Done itself (SPEC 7a, S03).
        const viaMessages = coreOnly() && !!alert.reminder;
        const record = viaMessages ? null : refs.map(ref => S.records.find(r => r.type === ref.type && r.id === ref.id)).find(Boolean) || null;
        return { id: alert.id, group: alert.group || null, reminder: alert.reminder || null, proposal: alert.proposalAvailable === true, record, title: alert.title, why: alert.detail || '', label: alert.source === 'ai' ? 'BaseLattice’s suggestion' : 'From your records', detail: [alert.detail, alert.next_step].filter(Boolean).join(' '), priority: alert.level === 'bad' ? 0 : 1, href: viaMessages ? '' : safeMemoryHref(alert.link) || (record ? recordHref(record) : ''), ai: alert.source === 'ai', reviewedAt: alert.source === 'ai' ? shared.watch?.lastAiAt : null };
      });
      items.total = shared.counts?.open ?? items.length;
      items.shared = true;
      return items;
    }
    const out = [];
    const add = (record, label, detail, priority) => out.push({ record, label, detail, priority });
    for (const r of all('risk').filter(r => r.status === 'triggered')) add(r, 'A risk is happening', r.next_step || 'Check the next step you agreed.', 0);
    for (const r of all('task').filter(r => r.status !== 'done' && (r.status === 'stuck' || isOverdueTask(r)))) add(r, r.status === 'stuck' ? 'Work is stuck' : 'Task is late', `${r.assignee || 'No one assigned'}${r.due ? ` · due ${fmtDate(r.due)}` : ' · no due date'}`, 1);
    for (const r of all('invoice').filter(invLate)) add(r, 'Payment is late', `${money(bal(r), r.currency)} still owed · was due ${fmtDate(r.due)}. Check if it has been paid.`, 2);
    for (const r of all('bill').filter(billLate)) add(r, 'Bill is late', `${money(bal(r), r.currency)} still to pay · was due ${fmtDate(r.due)}. Check if it has been paid.`, 2);
    for (const r of all('reminder').filter(r => r.status !== 'done' && r.at && r.at <= nowLocal())) add(r, 'Reminder is due', fmtWhen(r.at), 3);
    for (const r of all('project').filter(r => r.status === 'active' && r.end && r.end < today())) add(r, 'Project end date has passed', `Was due to end ${fmtDate(r.end)}. Check if the work or the date has changed.`, 4);
    for (const r of all('invoice').filter(r => invOpen(r) && !r.due)) add(r, 'No payment date', `${money(bal(r), r.currency)} unpaid. Add a due date so you know when it is late.`, 5);
    for (const r of all('bill').filter(r => billOpen(r) && !r.due)) add(r, 'No bill date', `${money(bal(r), r.currency)} unpaid. Add a due date so it is not missed.`, 5);
    return out.sort((a, b) => a.priority - b.priority || String(a.record.due || a.record.at || '').localeCompare(String(b.record.due || b.record.at || '')));
  }
  const recordTitle = r => r.title || r.name || r.text || r.customer || r.supplier || r.party || r.category || 'Saved record';
  // The watch's task headings that do not name the task (server/rodo-watch.js); Now names it after these words.
  const GENERIC_TITLE = { 'Set a due date for this task': 'Set a due date for', 'Agree who owns this task': 'Agree who owns', 'Agree an owner and due date': 'Agree an owner and due date for' };
  // How the watch words those tasks' detail: “<task>” needs a due date[ in <project>]. (task-details in server/rodo-watch.js,
  // the name cut at 200 characters). test/ux-review-2026-12-26.test.js checks it against the server's own words.
  const TASK_DETAIL = /^“([\s\S]+)” needs (?:an owner and a due date|an owner|a due date)(?: in ([\s\S]+?))?\.$/;
  const recordHref = r => r.type === 'fact' ? `#facts?fact=${encodeURIComponent(r.id)}` : r.type === 'decision' ? `#decisions?id=${encodeURIComponent(r.id)}` : `#${Object.entries(RECORD_ROUTE_TYPES).find(([, type]) => type === r.type)?.[0] || 'workspace'}?record=${encodeURIComponent(r.id)}`;
  function coverageText() {
    const dates = S.records.map(r => r.updated_at || r.created_at).filter(Boolean).sort();
    return `${S.records.length} saved record${S.records.length === 1 ? '' : 's'}${dates.length ? ` · last change ${fmtStamp(dates.at(-1))}` : ''}. BaseLattice only sees what you add here. No bank or email is connected.`;
  }
  /* S02: the last scheduled review, which Messages from Rodo used to say, is told in Settings next to its switch. */
  function lastReview() {
    const w = window.BLAssistant?.attention?.()?.watch;
    if (!w?.enabled) return '';
    return `<p class="ws-small" id="rodo-watch-last">${w.lastRunAt ? `Last review ${esc(fmtStamp(w.lastRunAt))}.` : 'Your first scheduled review is pending.'}${w.reviewUnavailable ? ' The latest AI review couldn’t finish; date and status checks still run.' : ''}</p>`;
  }
  PAGES.staffHome = () => {
    const me = staff(), mine = all('task').filter(t => t.status !== 'done');
    const pages = STAFF_PAGES[me.role] || [];
    // Only the screens this workspace has: a new workspace (coreOnly) has Tasks and Rodo's modules, not the ready-made lists.
    const tiles = MODULE_GROUPS.flatMap(([, items]) => items).filter(([k]) => pages.includes(k) && builtInOn(k));
    const made = window.BLMade ? BLMade.launcher(madeApi()) : '';
    const summary = coreOnly() ? 'Add and change records in the business’s modules, and update your tasks.' : S.me?.roleSummary || '';
    return `<section class="ws-now-intro"><p class="ws-eyebrow">${esc(S.profile.companyName)}${coreOnly() ? '' : ` · ${esc(STAFF_LABEL[me.role])}`}</p><h2>Hi ${esc(String(me.name || '').split(/\s+/)[0])}.</h2><p class="ws-lede">${esc(summary)}</p></section>
      <section class="ws-card"><div class="ws-card-head"><h3>Your tasks</h3>${chip(String(mine.length))}</div>${mine.length ? `<ul class="ws-req-list">${mine.map(t => `<li><div><strong>${esc(t.title)}</strong>${t.due ? `<small>${esc(dueText(t.due))}</small>` : ''}</div><a class="ws-btn small" href="#tasks">Open</a></li>`).join('')}</ul>` : '<p class="ws-muted">No open tasks for you.</p>'}</section>
      ${made}<section class="ws-mod-group"><p class="ws-mod-h">Your work</p><div class="ws-mod-grid">${tiles.map(([k, l]) => `<a class="ws-mod-tile" href="#${k}"><span class="ws-mod-ic">${icon(iconOf(k), 22)}</span><span class="ws-mod-txt"><strong>${esc(l)}</strong><small>Open</small></span></a>`).join('')}</div></section>`;
  };
  PAGES.account = () => {
    if (!staff()) return lede('Your account settings are in Settings.') + '<a class="ws-btn" href="#settings">Open Settings</a>';
    const me = S.me || {};
    return `<section class="ws-card"><p class="ws-eyebrow">Signed in as</p><h3>${esc(staff().name)}</h3><p>${esc(me.email || '')}</p><p class="ws-small">Role: <b>${esc(STAFF_LABEL[staff().role])}</b>. ${esc(me.roleSummary || '')} The owner can change your role or remove your access.</p><div class="ws-row"><button type="button" class="ws-btn" data-act="signout">Sign out</button></div></section>
      <section class="ws-card"><h3>Change your password</h3><form class="ws-form" id="staff-pw"><div class="ws-f"><label for="pw-cur">Current password</label><input id="pw-cur" type="password" autocomplete="current-password" required></div><div class="ws-f"><label for="pw-new">New password</label><input id="pw-new" type="password" autocomplete="new-password" minlength="10" required><small>At least 10 characters.</small></div><div class="ws-row"><button class="ws-btn" type="submit">Change password</button></div><p class="ws-small" role="status" id="pw-status"></p></form></section>`;
  };
  after.account = main => main.querySelector('#staff-pw')?.addEventListener('submit', async e => {
    e.preventDefault();
    const out = main.querySelector('#pw-status'), btn = e.target.querySelector('button');
    btn.disabled = true; out.textContent = 'Saving…';
    try { await call('/api/pilot/staff/password', { current: main.querySelector('#pw-cur').value, password: main.querySelector('#pw-new').value }); e.target.reset(); out.textContent = 'Password changed.'; }
    catch (x) { if (!x.quiet) out.textContent = x.message; }
    btn.disabled = false;
  });

  /* Owners who joined with an invitation code and never chose a password can only get back in from this browser.
     Rodo's first message says so calmly (no popup) until they save a password or add a passkey. */
  function accessWhy() {
    const L = S.login;
    if (staff() || !L || L.hasPassword || L.hasPasskey) return '';
    // A confirmed email already signs in anywhere by an emailed link: say so, not "only this browser".
    return L.emailLocked || L.emailVerified ? 'Save a password so you can sign in from any phone or computer without waiting for an email link.'
      : 'Right now only this browser can open your workspace. Save an email and password, or add a passkey, so you can sign in from any phone or computer.';
  }
  /* Attention (28 Dec 2026): what needs the owner, in Modules beside Tasks and People, with its number on a badge like
     a shopping cart's. The chat stays an empty new chat. It was Rodo's first message (S03, 25 Dec 2026): the same
     cards with the same buttons. One alert on many records is one row that opens (server/rodo-watch.js group), and the
     badge is the number of rows on the page. */
  const askedToday = () => { try { return localStorage.getItem('hp-v-day') === new Date().toDateString(); } catch { return false; } };
  const VERDICT_LATER = key => { try { return !!sessionStorage.getItem(`hp-v-${key}`); } catch { return false; } };
  function attentionRows() {
    if (staff() || !S) return null;
    const shared = window.BLAssistant?.attention?.();
    if (!shared) return null; // the first check is still on its way: say nothing rather than "nothing needs you"
    // Today's question (brief.js) asks about one record with its own answers: that record has no second card here.
    const brief = window.BLBrief ? BLBrief.today(decisionApi()) : '';
    const asked = window.BLBrief?.question?.() || null;
    const all = attentionItems(), items = all.filter(a => !(asked && a.record && a.record.type === asked.type && a.record.id === asked.id));
    const pending = Number(shared.pendingReviews) || 0;
    const toConfirm = window.BLFacts?.count?.(decisionApi()) || 0;
    const help = window.BLHelp?.state?.() || null;
    const nameOf = a => a.record ? String(recordTitle(a.record)).trim().replace(/[.!]+$/, '') : '';
    const head = a => {
      const name = nameOf(a);
      if (!a.title) return name && a.label ? `${a.label}: ${name}` : name || a.label || '';
      return GENERIC_TITLE[a.title] && name ? `${GENERIC_TITLE[a.title]} “${name}”` : a.title;
    };
    // B167: once the heading names the task, the grey line under it does not name it again: only the project is
    // left to say, if there is one. Any other wording keeps its line.
    const whyOf = a => {
      const why = a.why ?? a.detail ?? '', name = nameOf(a);
      const m = GENERIC_TITLE[a.title] && name ? TASK_DETAIL.exec(why) : null;
      const said = m ? m[1].trim().replace(/[.!]+$/, '') : '';
      if (!said || !name.startsWith(said)) return why;
      const project = (m[2] || '').trim().replace(/[.!]+$/, '');
      return project ? `In ${project}.` : '';
    };
    const btn = (label, attrs, tone = '') => `<button type="button" class="ws-btn small${tone ? ` ${tone}` : ''}" ${attrs}>${esc(label)}</button>`;
    const card = (title, sub, acts, { cls = '', attrs = '' } = {}) => `<li class="rd-tc${cls ? ` ${cls}` : ''}"${attrs}><div class="rd-tc-t"><b>${title}</b>${sub ? `<small>${sub}</small>` : ''}</div>${acts ? `<div class="rd-tc-a">${acts}</div>` : ''}</li>`;
    const cards = [];
    let quiet = 0; // cards that are not about the business (a password, how a module works): shown, never counted on the badge
    if (pending) cards.push(card(`${pending} suggestion${pending === 1 ? '' : 's'} from BaseLattice need${pending === 1 ? 's' : ''} your OK`, 'Nothing has changed yet.', btn('Review', 'data-ai="thread"', 'primary')));
    const itemCard = a => {
      const href = a.href || (a.record ? recordHref(a.record) : '');
      const acts = (href ? `<a class="ws-btn small primary" href="${esc(href)}">Open</a>` : '')
        + (a.reminder?.id ? btn('Done', `data-ai="reminder-done" data-k="${esc(a.reminder.id)}"`, href ? 'ghost' : 'primary') + (a.reminder.repeat ? btn('Stop repeating', `data-ai="reminder-stop" data-k="${esc(a.reminder.id)}"`, 'ghost') : '') : '')
        + (a.proposal && a.id ? btn('Prepare next step', `data-ai="attention-prepare" data-k="${esc(a.id)}"`, 'ghost') : '')
        + (a.id ? btn('Later', `data-ai="attention-snooze" data-k="${esc(a.id)}" title="Hide it until tomorrow"`, 'ghost') : '');
      const why = whyOf(a);
      return card(esc(head(a)), esc(why), acts, { cls: `rd-tc-due${a.priority === 0 ? ' bad' : ''}`, attrs: a.detail && a.detail !== why ? ` title="${esc(a.detail)}"` : '' });
    };
    const groups = new Map();
    for (const a of items) { const k = a.group?.key || a.id || a; groups.set(k, [...(groups.get(k) || []), a]); }
    for (const [key, list] of groups) {
      if (list.length === 1) { cards.push(itemCard(list[0])); continue; }
      const open = ui.attOpen === key, more = ui.attMore === key, g = list[0].group;
      const part = open ? list.slice(0, more ? list.length : 10) : [];
      cards.push(`<li class="rd-tg${list[0].priority === 0 ? ' bad' : ''}${open ? ' open' : ''}"><button type="button" class="rd-tg-h" data-act="att-open" data-k="${esc(key)}" aria-expanded="${open}"><span class="rd-tc-t"><b>${esc(g.title)}</b><small>${esc(g.list)}</small></span><span class="rd-tg-n">${list.length.toLocaleString('en-GB')}</span>${icon('m9 6 6 6-6 6', 18)}</button>${open ? `<ul class="rd-tg-l">${part.map(a => `<li><a href="${esc(a.href)}">${esc(a.group.name)}</a><button type="button" class="ws-link" data-ai="attention-snooze" data-k="${esc(a.id)}" title="Hide it until tomorrow" aria-label="Later: ${esc(a.group.name)}">Later</button></li>`).join('')}${list.length > part.length ? `<li><button type="button" class="ws-link" data-act="att-more" data-k="${esc(key)}">Show all ${list.length.toLocaleString('en-GB')}</button></li>` : ''}</ul>` : ''}</li>`);
    }
    // A teammate's ask (help.js): one tap to sort it, as Messages had it.
    const ASK = { access: 'can’t open a page', signin: 'can’t sign in', module: 'says a module isn’t right', error: 'hit a problem', other: 'asks for help' };
    for (const q of help?.asks || []) {
      cards.push(card(`${esc(q.name || 'A teammate')} ${ASK[q.about] || ASK.other}${q.page?.label ? ` on ${esc(q.page.label)}` : ''}`, q.text && q.about !== 'signin' ? `“${esc(q.text)}”` : '',
        (q.about === 'signin' || q.about === 'access' ? `<a class="ws-btn small primary" href="#team" data-hp-go>${q.about === 'signin' ? 'Send a new invitation' : 'Change their role'}</a>` : '') + `<button type="button" class="ws-btn small ghost" data-hp-ask="${esc(q.id)}" data-do="done">Done</button>`));
    }
    // Today's question (and what passed while away): brief.js fills its slot and answers through the record's route.
    const hasBrief = /<section/.test(brief);
    if (brief) cards.push(`<li class="rd-tc rd-tc-brief">${brief}</li>`);
    if (toConfirm) cards.push(card(`${toConfirm} fact${toConfirm === 1 ? '' : 's'} to confirm`, '', '<a class="ws-btn small primary" href="#facts">Check</a>'));
    const why = accessWhy();
    if (why) quiet++;
    if (why) cards.push(card('Keep your way back in', esc(why), btn('Save a password', 'data-act="password"', 'primary') + '<a class="ws-btn small ghost" href="#settings">Add a passkey</a>'));
    // "Does <module> work the way you need?" once a module has five records (28 Dec 2026: it asked before the first order): one a day, the most used first.
    if (help && !help.failed && !askedToday()) {
      const v = help.verdicts || {}, open = k => { const d = v[k]; return !d || d.good === null || (d.good === false && d.no < 2); };
      const m = (window.BLMade?.inUse?.() || []).filter(x => x.n >= 5 && open(x.key) && !VERDICT_LATER(x.key)).sort((a, b) => b.n - a.n)[0];
      if (m) quiet++;
      if (m) cards.push(card(`Does ${esc(m.name)} work the way you need?`, '', btn('Yes', 'data-hp-verdict="yes"', 'primary') + btn('Not yet', 'data-hp-verdict="no"', 'ghost'), { cls: 'rd-tc-verdict', attrs: ` role="group" aria-label="Your verdict" data-key="${esc(m.key)}" data-name="${esc(m.name)}"` }));
    }
    // Checks past the first page are counted by the server and read once the page opens.
    const unread = Math.max(0, (Number(shared.counts?.rows) || 0) - new Set(all.map(a => a.group?.key || a.id)).size);
    return { cards, count: Math.max(0, cards.length - quiet - (brief && !hasBrief ? 1 : 0) + unread) };
  }
  const attentionLine = () => {
    const n = attentionRows()?.count;
    if (n == null) return 'Checking your records…';
    const back = returnVisitDays >= 30 ? 'It has been over a month: check that your plans and dates still hold. ' : returnVisitDays >= 7 ? 'It has been over a week: check any important dates. ' : '';
    return `${back}${n ? `${n} thing${n === 1 ? '' : 's'} to look at.` : 'Nothing needs you right now.'}`;
  };
  // Older workspaces keep their plan pages: the links Now had stay at the end of the page.
  const attentionHtml = () => {
    const links = coreOnly() ? [] : [['#decisions', 'Decisions & Plan B'], ['#plan', 'Your plan'], ['#workspace', 'All records'], ['#pnl', 'Money in and out']];
    const cards = attentionRows()?.cards || [];
    return `<section class="rd-today" aria-label="What needs you">${cards.length ? `<ul class="rd-today-list">${cards.join('')}</ul>` : ''}
      ${links.length ? `<nav class="rd-today-links" aria-label="More">${links.map(([href, label]) => `<a href="${href}">${esc(label)}</a>`).join('')}</nav>` : ''}</section>`;
  };
  let attentionDrawn = '';
  PAGES.attention = () => (attentionDrawn = attentionHtml());
  after.attention = () => window.BLAssistant?.allAttention?.();
  /* The badge, like a shopping cart's: on Modules in the menu, on the menu button and on the Attention tile. */
  const badgeText = n => (n > 99 ? '99+' : String(n));
  const attentionBadge = () => (staff() ? '' : '<span class="ws-badge" data-att-badge hidden></span>');
  function attentionTile() {
    const n = attentionRows()?.count;
    return `<a class="ws-mod-tile" href="#attention"><span class="ws-mod-ic">${icon(iconOf('attention'), 22)}${attentionBadge()}</span><span class="ws-mod-txt"><strong>Attention</strong><small data-att-line>${attentionSmall(n)}</small></span></a>`;
  }
  const attentionSmall = n => (n == null ? 'Checking…' : n ? `${n.toLocaleString('en-GB')} thing${n === 1 ? '' : 's'} to look at` : 'Nothing needs you');
  function paintAttentionBadge() {
    if (staff() || !root) return;
    const n = attentionRows()?.count;
    root.querySelectorAll('[data-att-badge]').forEach(el => { el.hidden = !n; el.innerHTML = n ? `<span aria-hidden="true">${badgeText(n)}</span><span class="vh"> ${n} need${n === 1 ? 's' : ''} your attention</span>` : ''; });
    root.querySelectorAll('[data-att-line]').forEach(el => { el.textContent = attentionSmall(n); });
  }
  // Rodo's checks refresh by themselves: only what changed is drawn again, so the page never jumps under a finger.
  function attentionChanged() {
    if (!S || !root.querySelector('#ws-main')) return;
    if (route === 'attention' && searchQ.length < 2 && attentionHtml() !== attentionDrawn) {
      const k = document.activeElement?.dataset?.k, act = document.activeElement?.dataset?.act;
      draw();
      if (k && act) [...root.querySelectorAll(`[data-act="${act}"]`)].find(b => b.dataset.k === k)?.focus({ preventScroll: true });
    } else paintAttentionBadge();
  }
  // An owner's Now is the chat (go() sends them there); a teammate's home is unchanged.
  PAGES.now = () => staff() ? PAGES.staffHome() : PAGES.rodo();
  after.now = main => { if (!staff()) after.rodo(main); };

  function safeMemoryHref(href) {
    return typeof href === 'string' && /^#(?:[a-z-]+(?:\?(?:record|event|id|fact)=[a-zA-Z0-9_%-]+)?|made\?m=[a-zA-Z0-9_-]+&e=[a-zA-Z0-9_-]+&r=[a-zA-Z0-9_-]+)$/.test(href) ? href : '';
  }
  PAGES.memory = () => {
    const list = memoryState.items || [];
    return `<p class="ws-lede" data-head-sub>What you shared, what BaseLattice said and what changed in your records.</p>
      <div class="ws-memory-tools"><form id="ws-memory-search" class="ws-memory-search"><label for="ws-memory-q" class="vh">Search business memory</label><input type="search" id="ws-memory-q" maxlength="200" placeholder="Search" value="${esc(memoryState.query)}"><button class="ws-btn" type="submit">Search</button></form><button type="button" class="ws-btn primary" data-act="capture">Save an update</button></div>
      <nav class="ws-memory-links" aria-label="Business detail">${coreOnly() ? '' : '<a href="#decisions">Decisions &amp; Plan B</a>'}<a href="#facts">Facts &amp; sources</a><a href="#workspace">All records</a><button type="button" class="ws-btn small ghost" data-act="new-menu">Add a record</button>${coreOnly() ? '' : '<a href="#plan">Your plan</a><a href="#pnl">Recorded figures</a>'}<a href="#settings">Data &amp; privacy</a><a href="/api/ws/export" download>Export business memory</a></nav>
      <p class="ws-coverage">BaseLattice’s replies are AI guidance. A saved change shows what changed here.</p>
      ${memoryState.error ? `<div class="ws-context-notice" role="alert"><p>${esc(memoryState.error)}</p><button class="ws-btn" type="button" data-act="memory-retry">Try again</button></div>` : ''}
      ${memoryState.loading && !memoryState.items ? '<p role="status" class="ws-muted">Loading saved business memory…</p>' : ''}
      ${list.length ? `<p class="ws-small">Showing ${list.length} of ${memoryState.total} matching entries</p><ol class="ws-memory-list">${list.map(item => { const href = safeMemoryHref(item.href); const source = item.source === 'rodo' ? 'BaseLattice chat' : item.kind === 'record_change' ? 'Saved change' : item.source === 'workspace' ? 'Record' : 'Your note'; const tag = { planned: 'Plan', ai_generated: 'AI', source_reported: 'From a source', confirmed: 'You checked it', candidate: 'Not checked', disputed: 'Conflicting', superseded: 'Replaced', rejected: 'Rejected' }[item.truthStatus]; return `<li class="ws-card"><div class="ws-card-head"><span class="ws-eyebrow">${source}</span>${tag ? chip(tag) : ''}</div><h3>${esc(item.title || (item.kind === 'note' ? 'Business update' : 'Saved context'))}</h3><p class="ws-memory-text">${esc(item.text || '')}</p><p class="ws-small"><time datetime="${esc(item.capturedAt || '')}">${esc(fmtStamp(item.capturedAt))}</time>${item.occurredAt ? ` · happened ${esc(fmtStamp(item.occurredAt))}` : ''}</p>${['note', 'record_change'].includes(item.kind) ? `<a href="#memory?event=${encodeURIComponent(item.id)}" class="ws-btn small">${item.kind === 'note' ? 'Open the note' : 'See what changed'}</a>` : href ? `<a href="${href}" class="ws-btn small">Open the record</a>` : ''}</li>`; }).join('')}</ol>` : !memoryState.loading && !memoryState.error ? '<section class="ws-empty"><p>No matching entries yet. Save a business update or change the search.</p><button type="button" class="ws-btn primary" data-act="capture">Save a first update</button></section>' : ''}
      ${memoryState.nextCursor ? `<button type="button" class="ws-btn" data-act="memory-more" ${memoryState.loading ? 'disabled' : ''}>${memoryState.loading ? 'Loading…' : 'Show more entries'}</button>` : ''}`;
  };
  after.memory = main => {
    main.querySelector('#ws-memory-search')?.addEventListener('submit', e => { e.preventDefault(); memoryState.query = main.querySelector('#ws-memory-q').value.trim(); memoryState.items = null; loadMemory(); });
    if (!memoryState.items && !memoryState.loading && !memoryState.error) loadMemory();
  };
  async function loadMemory(more = false) {
    if (memoryState.loading) return;
    const epoch = memoryState.epoch, pilotId = ctx.pilot.id;
    memoryState.loading = true; memoryState.error = '';
    if (route === 'memory') draw();
    try {
      const query = new URLSearchParams({ q: memoryState.query, limit: '30' });
      if (more && memoryState.nextCursor) query.set('cursor', memoryState.nextCursor);
      const result = await call(`/api/ws/memory?${query}`);
      if (epoch !== memoryState.epoch || pilotId !== ctx.pilot.id) return;
      memoryState.items = more ? [...(memoryState.items || []), ...(result.items || [])] : result.items || [];
      memoryState.total = result.total ?? memoryState.items.length; memoryState.nextCursor = result.nextCursor || null;
    } catch (error) { if (epoch === memoryState.epoch && !error.quiet) memoryState.error = 'Your saved memory couldn’t load. Try again when the connection is available.'; }
    finally { if (epoch === memoryState.epoch) { memoryState.loading = false; if (route === 'memory') draw(); } }
  }

  async function openMemoryEvent(id) {
    const sheet = root.querySelector('#ws-sheet'); if (!sheet) return;
    const epoch = memoryState.epoch, pilotId = ctx.pilot.id;
    sheet.innerHTML = `<div class="ws-scrim" data-close></div><section class="ws-sheet ws-memory-source" role="dialog" aria-modal="true" aria-labelledby="ws-memory-source-title"><header><h2 id="ws-memory-source-title">Original business memory</h2><button type="button" class="ws-x" data-close aria-label="Close original memory">${icon('M6 6l12 12M18 6L6 18')}</button></header><div class="ws-sheet-body" id="ws-memory-source-body"><p role="status" class="ws-muted">Loading this saved source…</p></div><footer><button type="button" class="ws-btn" data-close>Return to memory</button></footer></section>`;
    sheet.hidden = false;
    let closed = false;
    const close = () => {
      closed = true; scope.release(); sheet.hidden = true; sheet.innerHTML = '';
      if (location.hash.startsWith('#memory?event=')) history.replaceState(history.state, '', location.pathname + location.search + '#memory');
    };
    const scope = modal(sheet, { initial: () => sheet.querySelector('[data-close]'), dismiss: close });
    sheet.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', close));
    try {
      const result = await call(`/api/ws/memory/event/${encodeURIComponent(id)}`);
      if (closed || epoch !== memoryState.epoch || pilotId !== ctx.pilot.id || !sheet.querySelector('#ws-memory-source-body')) return;
      const item = result.item;
      const value = v => v === null || v === undefined || v === '' ? '—' : typeof v === 'object' ? (Array.isArray(v) ? `${v.length} ${v.length === 1 ? 'item' : 'items'}` : 'Several values') : String(v);
      const changes = item.changes && typeof item.changes === 'object' ? Object.entries(item.changes) : [];
      const title = item.kind === 'record_change' ? 'What changed' : 'Your note';
      sheet.querySelector('#ws-memory-source-title').textContent = title;
      sheet.querySelector('#ws-memory-source-body').innerHTML = `<p class="ws-eyebrow">${item.truthStatus === 'recorded_action' ? 'Saved change' : 'From you'}</p><h3>${esc(item.title || 'Saved business context')}</h3><p class="ws-memory-text">${esc(item.text || '')}</p><p class="ws-small">Saved ${esc(fmtStamp(item.capturedAt))}.${item.occurredAt ? ` Happened ${esc(fmtStamp(item.occurredAt))}.` : ''}</p>${changes.length ? `<h3>Values saved in this change</h3><dl class="ws-source-diff">${changes.map(([key, change]) => `<div><dt>${esc(FIELDS[item.recordType]?.find(field => field[0] === key)?.[1] || key.replace(/_/g, ' '))}</dt><dd><span class="ws-small">Before</span><span>${esc(value(change.before))}</span><span class="ws-small">After</span><span>${esc(value(change.after))}</span></dd></div>`).join('')}</dl>` : ''}<p class="ws-coverage">${esc(result.basis || 'This is the saved source in your business memory. Capturing a note or a record change does not independently verify what happened outside this workspace.')}</p>`;
    } catch (error) {
      if (closed || epoch !== memoryState.epoch || pilotId !== ctx.pilot.id || !sheet.querySelector('#ws-memory-source-body')) return;
      sheet.querySelector('#ws-memory-source-body').innerHTML = `<p class="ws-err" role="alert">${esc(error.status === 404 ? 'This source was not found in this business memory. Your other notes and records remain available.' : 'This saved source could not load. Close this view and open the source again when the connection is available.')}</p>`;
    }
  }

  function captureUpdate(prefill) {
    const sheet = root.querySelector('#ws-sheet');
    if (!sheet) return;
    if (typeof prefill === 'string') { captureDraft = prefill; captureOperationId = null; }
    sheet.innerHTML = `<div class="ws-scrim" data-close></div><form class="ws-sheet ws-capture" role="dialog" aria-modal="true" aria-labelledby="ws-capture-title"><header><h2 id="ws-capture-title">Share a business update</h2><button type="button" class="ws-x" data-close aria-label="Close update">${icon('M6 6l12 12M18 6L6 18')}</button></header><div class="ws-sheet-body"><p class="ws-muted" id="ws-capture-help">Keep the important part in your own words. Saving keeps an owner-reported note in business memory; it does not change an invoice, task or other record.</p><div class="ws-f"><label for="ws-capture-text">What changed?</label><textarea id="ws-capture-text" name="text" maxlength="4000" rows="5" required aria-describedby="ws-capture-help ws-capture-draft">${esc(captureDraft)}</textarea></div><p class="ws-small" id="ws-capture-draft">No AI credits are used. An unsent draft stays in this tab until you reload or sign out. Review any record changes separately with BaseLattice.</p><p class="ws-err" role="alert" hidden></p></div><footer><button class="ws-btn ghost" type="button" data-close>Continue later</button><span class="sp"></span><button class="ws-btn primary" type="submit">Save original update</button></footer></form>`;
    sheet.hidden = false;
    const form = sheet.querySelector('form'), input = form.querySelector('textarea'), error = form.querySelector('[role=alert]');
    let saving = false;
    const close = () => { if (saving) return; captureDraft = input.value; scope.release(); sheet.hidden = true; sheet.innerHTML = ''; };
    const scope = modal(sheet, { initial: () => input, dismiss: close });
    sheet.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', close));
    input.addEventListener('input', () => { captureDraft = input.value; captureOperationId = null; error.hidden = true; });
    form.addEventListener('submit', async e => {
      e.preventDefault(); if (saving) return;
      const text = input.value.trim();
      if (!text) { input.focus(); return; }
      captureOperationId ||= window.crypto?.randomUUID?.() || `note-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      saving = true; error.hidden = true; input.readOnly = true;
      const button = form.querySelector('[type=submit]'); button.disabled = true; button.textContent = 'Saving original update…';
      try {
        const result = await call('/api/ws/memory', { text, operationId: captureOperationId });
        captureDraft = ''; captureOperationId = null; memoryState.items = null; memoryState.error = '';
        scope.release(); sheet.hidden = true; sheet.innerHTML = '';
        if (route === 'memory') draw();
        ctx.toast(result.receipt?.message || 'Original update saved. No business records changed.');
      } catch (x) {
        if (!x.quiet) { error.textContent = x.status === 409 ? x.message : 'Your update could not be confirmed as saved. Keep the draft and try again; the same save will not be duplicated.'; error.hidden = false; }
      } finally { saving = false; if (form.isConnected) { input.readOnly = false; button.disabled = false; button.textContent = 'Save original update'; } }
    });
  }

  function decisionView(id) {
    const record = byId(id); if (!record) return;
    const sheet = root.querySelector('#ws-sheet'); if (!sheet) return;
    const moneyRecord = ['invoice', 'bill'].includes(record.type);
    const optionA = moneyRecord ? 'Confirm the current payment timing' : record.type === 'risk' ? 'Check the reported trigger' : 'Clarify the blocker and owner';
    const optionB = moneyRecord ? 'Review the other commitments before deciding' : 'Review the recorded next step or date';
    const helpA = moneyRecord ? 'Check with the relevant person whether this recorded date still applies. No message is sent from this view.' : 'Check the original situation with the responsible person. An old status alone does not explain the latest circumstances.';
    sheet.innerHTML = `<div class="ws-scrim" data-close></div><section class="ws-sheet ws-decision" role="dialog" aria-modal="true" aria-labelledby="ws-decision-title"><header><h2 id="ws-decision-title">Compare next steps</h2><button type="button" class="ws-x" data-close aria-label="Close decision view">${icon('M6 6l12 12M18 6L6 18')}</button></header><div class="ws-sheet-body"><p class="ws-small">Based on one saved record · owner-reported · no AI prediction</p><h3>${esc(recordTitle(record))}</h3><p class="ws-muted">${moneyRecord ? `${esc(money(record.amount, record.currency))} · ` : ''}${record.due ? `Recorded due date ${esc(fmtDate(record.due))}.` : 'No due date recorded.'} Record edited ${esc(fmtStamp(record.updated_at || record.created_at))}.</p><article class="ws-decision-option"><h3>${optionA}</h3><p>${helpA}</p><button type="button" class="ws-btn small" data-choice="${esc(optionA)}">Keep this as a decision note</button></article><article class="ws-decision-option"><h3>${optionB}</h3><p>Check related records and agree any changes before updating them. ${moneyRecord ? 'This view does not establish bank cash, complete financial coverage or an agreed extension.' : 'No task status, responsibility or date will change automatically.'}</p><button type="button" class="ws-btn small" data-choice="${esc(optionB)}">Keep this as a decision note</button></article><details class="ws-evidence"><summary>Evidence and missing information</summary><p>${esc(record.notes || record.note || 'No additional source note is recorded.')}</p><p>Only the saved record is available here. Current real-world status and any unshared developments remain unknown.</p></details></div><footer><a href="${recordHref(record)}" class="ws-btn" data-source>Inspect source record</a><span class="sp"></span><button type="button" class="ws-btn ghost" data-close>Close</button></footer></section>`;
    sheet.hidden = false;
    const close = () => { scope.release(); sheet.hidden = true; sheet.innerHTML = ''; };
    const scope = modal(sheet, { initial: () => sheet.querySelector('[data-close]'), dismiss: close });
    sheet.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', close));
    sheet.querySelector('[data-source]').addEventListener('click', close);
    sheet.querySelectorAll('[data-choice]').forEach(button => button.addEventListener('click', () => { const text = `Decision to review: ${button.dataset.choice}. Related record: ${recordTitle(record)}. Current outcome is not yet confirmed.`; scope.release(false); captureUpdate(text); }));
  }

  const HUB = [
    ['Wholesale', ['wholesale']],
    ['Work', ['projects', 'tasks', 'reminders', 'team']],
    ['Money', ['money-in', 'money-out', 'receipts']],
    ['Selling', ['customers', 'sales-orders']],
    ['Buying', ['suppliers', 'purchase-orders']],
    ['Stock and contracts', ['products', 'contracts']],
  ];
  function hubCount(k) {
    const n = (t, f = () => true) => all(t).filter(f).length;
    const tasksOpen = all('task').filter(t => t.status !== 'done');
    return {
      projects: [n('project', p => p.status === 'active'), 'active'], tasks: [tasksOpen.length, tasksOpen.some(isOverdueTask) ? `open · ${tasksOpen.filter(isOverdueTask).length} late` : 'open'],
      reminders: [n('reminder', r => r.status !== 'done'), 'coming up'], team: [n('member'), 'people'],
      'money-in': [n('invoice', invOpen), all('invoice').some(invLate) ? `unpaid · ${n('invoice', invLate)} late` : 'unpaid'], 'money-out': [n('bill', billOpen), 'to pay'], receipts: [n('receipt'), 'recorded'],
      customers: [n('customer'), 'customers'], 'sales-orders': [n('sales_order'), 'orders'], suppliers: [n('supplier'), 'suppliers'], 'purchase-orders': [n('purchase_order'), 'orders'],
      wholesale: [n('invoice', invOpen), 'to collect'], products: [n('product'), 'products'], contracts: [n('contract'), 'contracts'],
    }[k] || [0, ''];
  }
  PAGES.workspace = () => {
    const have = new Set(navList().map(n => n[0]));
    const label = k => (NAV_ALL.find(n => n[0] === k) || [k, k])[1];
    return lede(`Keep your next steps clear. Ask ${window.Voice ? Voice.NAME : 'the assistant'} to add or find a record.`)
      + `<form class="ws-hub-search" role="search" novalidate><label for="ws-hub-q">Search all records</label><div class="row"><input id="ws-hub-q" type="search" autocomplete="off" enterkeyhint="search" placeholder="Name, invoice number or amount"><button type="submit" class="ws-btn">Search</button><button type="button" class="ws-btn" data-hub-clear hidden>Clear</button></div><p class="ws-small" id="ws-hub-hint">Type at least 2 characters. Searching your records doesn’t use BaseLattice.</p></form><div id="ws-hub-results" aria-live="polite"></div>`
      + `<div id="ws-hub-sections">` + HUB.map(([title, keys]) => {
      const ks = keys.filter(k => have.has(k)); if (!ks.length) return '';
      return `<section class="ws-hub"><h3>${title}</h3><div class="ws-hub-grid">${ks.map(k => { const [c, sub] = hubCount(k); return `<a class="ws-hub-tile" href="#${k}">${icon(iconOf(k), 22)}<span class="t">${label(k)}</span><span class="n">${c} <small>${esc(sub)}</small></span></a>`; }).join('')}</div></section>`;
    }).join('') + '</div>';
  };
  after.workspace = main => {
    const form = main.querySelector('.ws-hub-search'); if (!form) return;
    const input = form.querySelector('#ws-hub-q'), clear = form.querySelector('[data-hub-clear]'), out = main.querySelector('#ws-hub-results'), sections = main.querySelector('#ws-hub-sections');
    const run = () => { const q = input.value.trim(), on = q.length >= 2; out.innerHTML = on ? PAGES.search(q) : ''; sections.hidden = on; clear.hidden = !input.value; };
    input.addEventListener('input', run);
    form.addEventListener('submit', e => { e.preventDefault(); run(); });
    clear.addEventListener('click', () => { input.value = ''; run(); input.focus(); });
  };

  /* ---------- Rodo's answer cards: built from the owner's own records, no AI and no credits ---------- */
  const pct = (a, b) => (b ? Math.round(a / b * 100) : 0);
  const rcStat = (k, v, sub = '', tone = '') => `<div class="rc-stat"><span>${k}</span><b class="${tone}">${v}</b>${sub ? `<small class="${tone}">${sub}</small>` : ''}</div>`;
  const rcLinks = links => `<div class="rc-links">${links.map(([h, l]) => `<a class="rc-pill" href="${h}">${l}</a>`).join('')}</div>`;
  function insight(kind) {
    if (kind === 'pnl') return window.BLInsights ? BLInsights.pnlCard(insightsApi()) : null;
    const t = today(), tasks = all('task'), open = tasks.filter(x => x.status !== 'done');
    if (kind === 'cash') {
      const [mf, mt] = periodRange('this_month'), [lf, lt] = periodRange('last_month');
      const m = pnl(mf, mt), l = pnl(lf, lt), owed = all('invoice').filter(invOpen), late = owed.filter(invLate);
      const months = lastMonths(6), has = months.some(x => x.income || x.costs);
      if (!has && !owed.length) return { text: 'Add invoices and bills to review your recorded revenue, costs and unpaid amounts.', html: rcLinks([['#money-in', 'Add an invoice'], ['#money-out', 'Add a bill']]) };
      const change = l.income ? Math.round((m.income - l.income) / l.income * 100) : null;
      const text = `Recorded revenue this month is ${money(m.income)}, against ${money(m.costs)} in costs${m.income || m.costs ? `, a recorded ${m.profit < 0 ? 'shortfall' : 'surplus'} of ${money(Math.abs(m.profit))}` : ''}. Customers owe you ${money(sum(owed))}${late.length ? `, and ${money(sum(late))} of that is late` : ''}.`;
      return { text, chart: true, html: `<div class="rc-stats">${rcStat('Revenue', money(m.income), change == null ? 'this month' : `${change >= 0 ? '↑' : '↓'} ${Math.abs(change)}% vs last month`, change == null ? '' : change >= 0 ? 'good' : 'bad')}${rcStat('Costs', money(m.costs), 'this month')}${rcStat('Customers owe you', money(sum(owed)), late.length ? `${late.length} late` : `${owed.length} unpaid`, late.length ? 'bad' : '')}</div>
        ${has ? `<p class="rc-cap">Revenue and costs, last 6 months</p>${barChart(months)}` : ''}${rcLinks([['#pnl', 'Revenue & costs'], ['#money-in', 'Customer invoices'], ['#money-out', 'Supplier bills']])}` };
    }
    if (kind === 'projects') {
      const ps = all('project').filter(p => p.status !== 'done').slice(0, 4);
      if (!ps.length) return { text: 'Add a current project to give its next steps a clear place.', html: rcLinks([['#projects', 'Add a project']]) };
      let needs = 0;
      const cards = ps.map(p => {
        const ts = tasks.filter(x => x.project === p.id), done = ts.filter(x => x.status === 'done').length, lateT = ts.filter(isOverdueTask), stuckT = ts.filter(x => x.status === 'stuck');
        const lateInv = all('invoice').filter(i => i.project === p.id && invLate(i)), f = pnl('1900-01-01', '2200-12-31', p.id);
        const issue = lateT.length ? `${lateT.length} task${lateT.length === 1 ? ' is' : 's are'} late: ${lateT.slice(0, 2).map(x => `“${esc(x.title)}”`).join(', ')}.` : stuckT.length ? `${stuckT.length} task${stuckT.length === 1 ? ' is' : 's are'} stuck: “${esc(stuckT[0].title)}”.` : lateInv.length ? `${esc(lateInv[0].customer)} is late paying ${money(sum(lateInv))}.` : '';
        if (issue) needs++;
        return `<article class="rc-proj"><div class="rc-proj-top"><div><b>${esc(p.name)}</b><span>${esc(p.customer || 'No customer set')}${p.end ? ` · ends ${fmtDate(p.end)}` : ''}</span><em class="${issue ? 'warn' : 'good'}">${issue ? 'Needs attention' : 'No issues flagged'}</em></div><strong>${pct(done, ts.length)}%</strong></div>
          <div class="ws-meter"><i style="width:${pct(done, ts.length)}%"></i></div>
          <dl class="rc-dl"><div><dt>Value</dt><dd>${p.value != null ? money(p.value) : '–'}</dd></div><div><dt>Recorded result</dt><dd class="${f.profit < 0 ? 'bad' : ''}">${money(f.profit)}</dd></div><div><dt>Tasks</dt><dd>${done} / ${ts.length}</dd></div></dl>
          ${issue ? `<div class="rc-alert"><b>Needs a decision</b><p>${issue}</p></div>` : ''}</article>`;
      }).join('');
      return { text: `Here are ${ps.length} open project${ps.length === 1 ? '' : 's'}. ${needs ? `${needs} need${needs === 1 ? 's' : ''} your attention.` : ps.length === 1 ? 'No issues flagged in this record.' : 'No issues flagged in these records.'}`, html: cards + rcLinks([['#projects', 'Open projects'], ['#tasks', 'View tasks']]) };
    }
    if (kind === 'track') {
      const planT = tasks.filter(x => x.source === 'plan'), done = planT.filter(x => x.status === 'done').length;
      const risks = all('risk'), live = risks.filter(r => r.status !== 'handled'), hot = live.filter(r => r.status === 'triggered');
      const text = `${planT.length ? `You’ve finished ${done} of ${planT.length} plan tasks.` : 'Your plan has no tasks yet.'} ${live.length} risk${live.length === 1 ? ' is' : 's are'} being watched${hot.length ? `, and ${hot.length} ${hot.length === 1 ? 'is' : 'are'} happening now` : ', none marked as happening'}.`;
      return { text, html: `<article class="rc-proj"><div class="rc-proj-top"><div><b>${esc(S.plan.workflow?.name || 'Your action plan')}</b><span>Your first workflow</span><em class="${hot.length || planT.some(isOverdueTask) ? 'warn' : 'good'}">${hot.length || planT.some(isOverdueTask) ? 'Needs attention' : 'No overdue plan tasks or triggered risks'}</em></div><strong>${pct(done, planT.length)}%</strong></div>
        <div class="ws-meter"><i style="width:${pct(done, planT.length)}%"></i></div>
        <dl class="rc-dl"><div><dt>Plan tasks</dt><dd>${done} / ${planT.length}</dd></div><div><dt>Risks watched</dt><dd>${live.length}</dd></div><div><dt>Happening now</dt><dd class="${hot.length ? 'bad' : ''}">${hot.length}</dd></div></dl>
        ${hot.length ? `<div class="rc-alert"><b>Happening now</b><p>${esc(hot[0].title)}${hot[0].next_step ? `. Agreed step: ${esc(hot[0].next_step)}` : ''}</p></div>` : ''}</article>${rcLinks([['#plan', 'Open plan'], ['#risks', 'Risks']])}` };
    }
    // brief: what needs the owner today
    const due = open.filter(x => x.due && x.due <= t).sort((a, b) => String(a.due).localeCompare(String(b.due)));
    const rems = all('reminder').filter(r => r.status !== 'done' && String(r.at || '').slice(0, 10) <= t);
    const lateInv = all('invoice').filter(invLate), soonBills = all('bill').filter(b => billOpen(b) && b.due && b.due <= addDays(t, 7));
    const rows = [
      ...due.slice(0, 5).map(x => [x.due < t ? 'bad' : '', x.due < t ? 'Late task' : 'Due today', esc(x.title), esc(x.assignee || 'No one assigned')]),
      ...rems.slice(0, 3).map(r => ['', 'Reminder', esc(r.title), esc(String(r.at).slice(11, 16))]),
      ...lateInv.slice(0, 3).map(i => ['bad', 'Payment late', `${esc(i.customer)} owes ${money(bal(i), i.currency)}`, dueText(i.due)]),
      ...soonBills.slice(0, 3).map(b => ['', 'Bill due', `${esc(b.supplier)}: ${money(bal(b), b.currency)}`, dueText(b.due)]),
    ];
    const parts = [due.length && `${due.length} task${due.length === 1 ? '' : 's'} due`, rems.length && `${rems.length} reminder${rems.length === 1 ? '' : 's'}`, lateInv.length && `${lateInv.length} late payment${lateInv.length === 1 ? '' : 's'}`, soonBills.length && `${soonBills.length} bill${soonBills.length === 1 ? '' : 's'} due this week`].filter(Boolean);
    return { text: parts.length ? `Here’s today: ${parts.join(', ')}.` : 'No items flagged by today’s checks. Choose your next step.', html: rows.length ? `<ul class="rc-list">${rows.map(([tone, k, v, sub]) => `<li><span class="ws-chip ${tone}">${k}</span><b>${v}</b><small>${sub}</small></li>`).join('')}</ul>${rcLinks([['#home', 'Open Today'], ['#tasks', 'Tasks']])}` : rcLinks(coreOnly() ? [['#tasks', 'Tasks'], ['#modules', 'Modules']] : [['#plan', 'See my plan'], ['#tasks', 'Tasks']]) };
  }

  PAGES.home = () => {
    const tasks = all('task'), open = tasks.filter(t => t.status !== 'done');
    const late = open.filter(isOverdueTask), stuck = open.filter(t => t.status === 'stuck');
    const invs = all('invoice').filter(invOpen), invLateL = invs.filter(invLate);
    const soon = addDays(today(), 14);
    const bills = all('bill').filter(billOpen), billsSoon = bills.filter(b => !b.due || b.due <= soon), billsLate = bills.filter(billLate);
    const [mf, mt] = periodRange('this_month'); const month = pnl(mf, mt);
    const risks = all('risk'), hot = risks.filter(r => r.status === 'triggered');
    const planT = tasks.filter(t => t.source === 'plan'), planDone = planT.filter(t => t.status === 'done').length;
    const attention = [
      ...late.map(t => ({ tone: 'bad', label: 'Task late', text: t.title, sub: `${t.assignee || 'No one assigned'} · ${dueText(t.due)}`, edit: t })),
      ...stuck.filter(t => !isOverdueTask(t)).map(t => ({ tone: 'warn', label: 'Blocked', text: t.title, sub: t.assignee || 'No one assigned', edit: t })),
      ...invLateL.map(i => ({ tone: 'bad', label: 'Payment late', text: `${i.customer} owes ${money(bal(i), i.currency)}`, sub: dueText(i.due), edit: i })),
      ...billsLate.map(b => ({ tone: 'bad', label: 'Bill late', text: `${b.supplier}: ${money(bal(b), b.currency)}`, sub: dueText(b.due), edit: b })),
      ...hot.map(r => ({ tone: 'warn', label: 'Risk happening', text: r.title, sub: r.next_step || 'Agree the next step', edit: r })),
    ];
    const months = lastMonths(6);
    const hasMoney = months.some(m => m.income || m.costs);
    const hasInvoices = all('invoice').length > 0, hasBills = all('bill').length > 0;
    const hasFigures = hasInvoices || hasBills || all('entry').length > 0;
    const rems = all('reminder').filter(r => r.status !== 'done').sort((a, b) => String(a.at).localeCompare(String(b.at))).slice(0, 3);
    const R = window.Voice;
    const ask = R ? `<div class="ws-askbar"><button type="button" class="ws-askbar-main" data-ai="open">${R.avatar(40, 'idle')}<span>Ask ${R.NAME} a question or add a next step</span></button>${R ? `<button type="button" class="ws-askbar-ic" data-ai="talk" aria-label="Talk with ${R.NAME}">${R.ICONS.TALK}</button>` : ''}</div>` : '';
    const remCard = rems.length ? `<section class="ws-card"><div class="ws-card-head"><h3>Reminders</h3><a class="ws-link" href="#reminders">All</a></div><ul class="ws-rems">${rems.map(r => `<li class="ws-rem ${r.at < nowLocal() ? 'due' : ''}"><button type="button" class="ws-rem-check" data-rem-done="${r.id}" aria-label="Mark “${esc(r.title)}” done"></button><button type="button" class="ws-rem-t" data-edit="${r.id}"><b>${esc(r.title)}</b><span>${esc(fmtWhen(r.at))}${r.at < nowLocal() ? ' · due' : ''}</span></button></li>`).join('')}</ul></section>` : '';
    return `<section class="ws-hello"><h2>Good to see you${S.profile.companyName ? `, ${esc(String(S.profile.companyName).replace(/[.\s]+$/, ''))}` : ''}.</h2>${lede('Keep today’s priorities in view.')}</section>
      ${ask}
      ${window.BLBrief ? BLBrief.today(decisionApi()) : ''}
      ${window.BLDecisions ? BLDecisions.today(decisionApi()) : ''}
      ${window.BLFacts ? BLFacts.today(decisionApi()) : ''}
      ${remCard}
      <div class="ws-tiles">
        ${tile('Open tasks', open.length, late.length ? `${late.length} late` : stuck.length ? `${stuck.length} blocked` : 'None late', late.length ? 'bad' : '', '#tasks')}
        ${tile('Customers owe you', hasInvoices ? money(sum(invs, bal)) : '—', !hasInvoices ? 'No invoices yet' : invLateL.length ? `${money(sum(invLateL, bal))} is late` : `${invs.length} unpaid invoice${invs.length === 1 ? '' : 's'}`, invLateL.length ? 'bad' : '', '#money-in')}
        ${tile('Bills due in 14 days', hasBills ? money(sum(billsSoon, bal)) : '—', !hasBills ? 'No bills yet' : billsLate.length ? `${billsLate.length} already late` : `${billsSoon.length} bill${billsSoon.length === 1 ? '' : 's'}`, billsLate.length ? 'bad' : '', '#money-out')}
        ${tile('Recorded result this month', hasFigures ? money(month.profit) : '—', hasFigures ? `${money(month.income)} revenue · ${money(month.costs)} costs` : 'No figures yet', month.profit < 0 ? 'bad' : '', '#pnl')}
      </div>
      <div class="ws-grid2">
        <section class="ws-card"><div class="ws-card-head"><h3>Needs attention</h3>${attention.length ? chip(String(attention.length)) : ''}</div>
          ${attention.length ? `<ul class="ws-attn">${attention.slice(0, 8).map((a, i) => `<li><button type="button" data-attn="${i}"><span class="ws-chip ${a.tone}">${a.label}</span><span class="t">${esc(a.text)}</span><small>${esc(a.sub)}</small></button></li>`).join('')}</ul>` : '<p class="ws-ok">No overdue or blocked items in these checks.</p>'}
        </section>
        <section class="ws-card"><div class="ws-card-head"><h3>Your plan</h3><a class="ws-link" href="#plan">Open</a></div>
          <p class="ws-muted">${esc(S.plan.workflow?.name || 'Your action plan')}</p>
          <div class="ws-meter" role="img" aria-label="${planDone} of ${planT.length} plan tasks done"><i style="width:${planT.length ? Math.round(planDone / planT.length * 100) : 0}%"></i></div>
          <p class="ws-small">${planDone} of ${planT.length} plan tasks done · ${risks.filter(r => r.status !== 'handled').length} risks being watched</p>
          ${hot.length ? `<p class="ws-small bad">${hot.length} risk${hot.length === 1 ? ' is' : 's are'} happening now. Check the agreed next step.</p>` : ''}
        </section>
      </div>
      <section class="ws-card"><div class="ws-card-head"><h3>Revenue and costs, last 6 months</h3><a class="ws-link" href="#pnl">Revenue &amp; costs</a></div>
        <p class="ws-small">Based on recorded invoices, bills and other entries, including unpaid amounts. It does not show your bank balance.</p>
        ${hasMoney ? barChart(months) : `<p class="ws-muted">Add an invoice or a bill to see this chart.</p><div class="ws-row"><button type="button" class="ws-btn" data-new="invoice">Add invoice</button><button type="button" class="ws-btn" data-new="bill">Add bill</button>${importHint}</div>`}
      </section>`;
  };
  after.home = main => {
    const items = [];
    const tasks = all('task').filter(t => t.status !== 'done');
    const late = tasks.filter(isOverdueTask); const stuck = tasks.filter(t => t.status === 'stuck' && !isOverdueTask(t));
    items.push(...late, ...stuck, ...all('invoice').filter(invLate), ...all('bill').filter(billLate), ...all('risk').filter(r => r.status === 'triggered'));
    main.querySelectorAll('[data-attn]').forEach(b => b.addEventListener('click', () => openForm(items[+b.dataset.attn].type, items[+b.dataset.attn])));
    wireChart(main);
  };

  /* Grouped bars, one money axis. Hover or tap a month for the exact figures; a table view is below. */
  function barChart(months) {
    const box = root.querySelector('#ws-main')?.clientWidth || 640;
    const W = Math.max(300, Math.min(900, box - 34)), H = W < 500 ? 200 : 230, padL = 44, padB = 26, padT = 10;
    const max = Math.max(1, ...months.flatMap(m => [m.income, m.costs]));
    const step = niceStep(max / 4); const top = Math.ceil(max / step) * step;
    const y = v => padT + (H - padT - padB) * (1 - v / top);
    const cw = (W - padL) / months.length, bw = Math.min(22, cw / 3.2);
    const bar = (x, v, cls) => { const yy = y(v), h = (H - padB) - yy; if (h <= 0.5) return ''; const r = Math.min(4, h, bw / 2); return `<path class="${cls}" d="M${x},${H - padB} V${yy + r} Q${x},${yy} ${x + r},${yy} H${x + bw - r} Q${x + bw},${yy} ${x + bw},${yy + r} V${H - padB} Z"/>`; };
    let grid = '';
    for (let v = 0; v <= top + 1e-9; v += step) grid += `<line x1="${padL}" x2="${W}" y1="${y(v)}" y2="${y(v)}"/><text x="${padL - 8}" y="${y(v) + 4}" text-anchor="end">${moneyShort(v)}</text>`;
    const bars = months.map((m, i) => { const cx = padL + cw * i + cw / 2; return `<g>${bar(cx - bw - 1, m.income, 'inc')}${bar(cx + 1, m.costs, 'cost')}<text class="xl" x="${cx}" y="${H - 8}" text-anchor="middle">${m.label}</text><rect class="hit" data-m="${i}" x="${padL + cw * i}" y="0" width="${cw}" height="${H}" tabindex="0" aria-label="${esc(m.long)}: ${money(m.income)} revenue, ${money(m.costs)} costs, ${m.profit < 0 ? 'recorded shortfall' : 'recorded surplus'} ${money(Math.abs(m.profit))}"/></g>`; }).join('');
    return `<div class="ws-chart" data-months='${esc(JSON.stringify(months.map(m => [m.long, m.income, m.costs, m.profit])))}'>
      <div class="ws-legend"><span><i class="inc"></i>Revenue</span><span><i class="cost"></i>Costs</span></div>
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Revenue and costs for the last 6 months, including unpaid invoices and bills"><g class="grid">${grid}</g>${bars}</svg>
      <div class="ws-charttip" hidden></div>
      <details class="ws-table-toggle"><summary>Show as a table</summary><table class="ws-table"><thead><tr><th>Month</th><th>Revenue</th><th>Costs</th><th>Recorded result</th></tr></thead><tbody>${months.map(m => `<tr><td>${esc(m.long)}</td><td>${money(m.income)}</td><td>${money(m.costs)}</td><td class="${m.profit < 0 ? 'bad' : ''}">${money(m.profit)}</td></tr>`).join('')}</tbody></table></details>
    </div>`;
  }
  function niceStep(raw) { const p = 10 ** Math.floor(Math.log10(raw || 1)); const n = raw / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p; }
  function wireChart(main) {
    const c = main.querySelector('.ws-chart'); if (!c) return;
    const data = JSON.parse(c.dataset.months); const tip = c.querySelector('.ws-charttip');
    const show = el => { const [label, inc, cost, profit] = data[+el.dataset.m]; tip.innerHTML = `<strong>${esc(label)}</strong><span><i class="inc"></i>Revenue ${money(inc)}</span><span><i class="cost"></i>Costs ${money(cost)}</span><span>${profit < 0 ? 'Recorded shortfall' : 'Recorded surplus'} ${money(Math.abs(profit))}</span>`; tip.hidden = false; const cr = c.getBoundingClientRect(), r = el.getBoundingClientRect(); tip.style.left = `${Math.min(cr.width - 170, Math.max(0, r.left - cr.left + r.width / 2 - 80))}px`; c.querySelectorAll('.hit').forEach(h => h.classList.toggle('on', h === el)); };
    const hide = () => { tip.hidden = true; c.querySelectorAll('.hit').forEach(h => h.classList.remove('on')); };
    c.querySelectorAll('.hit').forEach(h => { h.addEventListener('mouseenter', () => show(h)); h.addEventListener('focus', () => show(h)); h.addEventListener('click', () => show(h)); h.addEventListener('blur', hide); });
    c.querySelector('svg').addEventListener('mouseleave', hide);
  }

  /* Tasks: a board like Monday or Jira on bigger screens, a simple list on phones. */
  PAGES.tasks = () => {
    const f = ui.taskFilter, people = [...new Set(all('task').map(t => t.assignee).filter(Boolean))].sort();
    const tasks = all('task').filter(t => matchQ(t, f.q) && (!f.project || t.project === f.project) && (!f.who || t.assignee === f.who)).sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));
    const cols = Object.entries(L.task);
    // Staff change the status of their own tasks; adding tasks is the owner's (staff.js EDIT).
    const addTask = !staff() || (staff().edit || []).includes('task');
    const card = t => `<article class="ws-task ${t.priority === 'high' ? 'hi' : ''}" draggable="true" data-id="${t.id}" tabindex="0">
        <p class="t">${esc(t.title)}</p>
        <div class="m">${t.assignee ? `<span class="who" title="${esc(t.assignee)}">${esc(initials(t.assignee))}</span>` : '<span class="who none" title="No one assigned">?</span>'}${t.due ? `<span class="${isOverdueTask(t) ? 'late' : ''}">${esc(dueText(t.due, t.status === 'done'))}</span>` : ''}${t.project ? `<span class="pj">${esc(projName(t.project))}</span>` : ''}${t.priority === 'high' ? '<span class="pr">High</span>' : ''}<label class="ws-qs"><span class="vh">Status</span><select data-status="${t.id}">${cols.map(([k, l]) => `<option value="${k}" ${t.status === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>
      </article>`;
    const tools = `<div class="ws-tools">${listSearch('task', 'Search tasks')}
      <select data-tf="project" aria-label="Project"><option value="">All projects</option>${all('project').map(p => `<option value="${p.id}" ${f.project === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select>
      <select data-tf="who" aria-label="Person"><option value="">Everyone</option>${people.map(p => `<option ${f.who === p ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select>
      <div class="ws-seg small"><button type="button" data-view="board" class="${ui.taskView === 'board' ? 'on' : ''}">Board</button><button type="button" data-view="list" class="${ui.taskView === 'list' ? 'on' : ''}">List</button></div>
      ${addTask ? `<button type="button" class="ws-btn primary ws-add-btn" data-new="task" data-head-act="wide">${icon('M12 5v14M5 12h14', 20)}<span>Add task</span></button>` : ''}</div>`;
    if (!all('task').length) return staff() ? lede('Tasks the owner gives you show here.') + '<p class="ws-muted">No tasks for you yet.</p>' : lede('Give every next step an owner and a due date.') + empty('Add your first task to keep work moving.', 'task', importHint);
    const body = ui.taskView === 'board'
      ? `<div class="ws-board">${cols.map(([k, l]) => { const list = tasks.filter(t => t.status === k); return `<section class="ws-col s-${k}" data-col="${k}"><header><span class="ws-dot"></span>${l}<b>${list.length}</b></header><div class="ws-col-list">${list.map(card).join('') || '<p class="ws-col-empty">Drop a task here</p>'}</div>${addTask ? `<button type="button" class="ws-add-in" data-new="task" data-preset='{"status":"${k}"}'>+ Add</button>` : ''}</section>`; }).join('')}</div>`
      : `<div class="ws-list">${cols.map(([k, l]) => { const list = tasks.filter(t => t.status === k); return list.length ? `<section class="ws-group s-${k}"><h3><span class="ws-dot"></span>${l} <b>${list.length}</b></h3>${list.map(card).join('')}</section>` : ''; }).join('') || '<p class="ws-muted">No tasks match your search.</p>'}</div>`;
    return lede('Keep work moving. Update each task as it progresses.') + tools + body;
  };
  after.tasks = main => {
    main.querySelectorAll('[data-tf]').forEach(s => s.addEventListener('change', () => { ui.taskFilter[s.dataset.tf] = s.value; draw(); }));
    main.querySelectorAll('[data-view]').forEach(b => b.addEventListener('click', () => { ui.taskView = b.dataset.view; draw(); }));
    main.querySelectorAll('[data-status]').forEach(s => { s.addEventListener('click', e => e.stopPropagation()); s.addEventListener('change', () => quickSave('task', s.dataset.status, { status: s.value }, 'Task moved.')); });
    main.querySelectorAll('.ws-task').forEach(c => {
      const open = () => openForm('task', byId(c.dataset.id));
      c.addEventListener('click', e => { if (!e.target.closest('select,label')) open(); });
      c.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target === c) open(); });
      c.addEventListener('dragstart', e => { e.dataTransfer.setData('text/plain', c.dataset.id); c.classList.add('drag'); });
      c.addEventListener('dragend', () => c.classList.remove('drag'));
    });
    main.querySelectorAll('[data-col]').forEach(col => {
      col.addEventListener('dragover', e => { e.preventDefault(); col.classList.add('over'); });
      col.addEventListener('dragleave', () => col.classList.remove('over'));
      col.addEventListener('drop', e => { e.preventDefault(); col.classList.remove('over'); const id = e.dataTransfer.getData('text/plain'); const t = byId(id); if (t && t.status !== col.dataset.col) quickSave('task', id, { status: col.dataset.col }, 'Task moved.'); });
    });
  };

  PAGES.projects = () => {
    const q = ui.listQ.project || '';
    const list = all('project').filter(p => matchQ(p, q));
    if (!all('project').length) return lede('Give a current project, order or contract a clear place to start.') + empty('No projects yet.', 'project', importHint);
    return lede('See each project’s tasks, invoiced revenue and recorded costs together.') + `<div class="ws-tools">${listSearch('project', 'Search projects')}<button type="button" class="ws-btn primary" data-new="project">Add project</button></div>
      <div class="ws-cards">${list.map(p => {
        const ts = all('task').filter(t => t.project === p.id), done = ts.filter(t => t.status === 'done').length;
        const f = pnl('1900-01-01', '2200-12-31', p.id);
        return `<button type="button" class="ws-card ws-pcard" data-edit="${p.id}"><div class="ws-card-head"><h3>${esc(p.name)}</h3>${chip(L.project[p.status] || p.status, p.status === 'active' ? 'good' : p.status === 'on_hold' ? 'warn' : '')}</div>
          <p class="ws-muted">${esc(p.customer || 'No customer set')}${p.end ? ` · ends ${fmtDate(p.end)}` : ''}</p>
          <div class="ws-meter"><i style="width:${ts.length ? Math.round(done / ts.length * 100) : 0}%"></i></div>
          <dl class="ws-dl"><div><dt>Tasks</dt><dd>${done}/${ts.length} done</dd></div><div><dt>Value</dt><dd>${p.value != null ? money(p.value) : '–'}</dd></div><div><dt>Recorded result</dt><dd class="${f.profit < 0 ? 'bad' : ''}">${money(f.profit)}</dd></div></dl></button>`;
      }).join('') || '<p class="ws-muted">No projects match your search.</p>'}</div>`;
  };

  PAGES.team = () => {
    const q = ui.listQ.member || '';
    const list = all('member').filter(m => matchQ(m, q)), contact = list.some(m => m.email || m.phone);
    // Case 02 row 95: roles from the interview with no person yet sit apart, not as "? Add a name" rows among people.
    const people = list.filter(m => !roleOnly(m)), unfilled = list.filter(roleOnly);
    if (!all('member').length) return lede('Give each next step a clear owner. Add people and roles here. Adding a person does not give them a sign-in; you can invite them once they are added.') + empty('No one added yet.', 'member');
    return lede(`${coreOnly() ? 'BaseLattice set up these roles from your interview.' : 'Your plan’s roles are ready.'} Add names and assign responsibilities. To give someone their own sign-in, use Staff sign-in below.`) + `<div class="ws-tools">${listSearch('member', 'Search people and roles')}<button type="button" class="ws-btn primary ws-add-btn" data-new="member" data-head-act="wide">${icon('M12 5v14M5 12h14', 20)}<span>Add person</span></button></div>
      ${people.length ? `<div class="ws-table-wrap"><table class="ws-table ws-click"><thead><tr><th>Name</th><th>Role</th><th>Open tasks</th>${contact ? '<th class="hide-s">Contact</th>' : ''}</tr></thead><tbody>${people.map(m => {
        const open = all('task').filter(t => t.status !== 'done' && (t.assigneeId ? t.assigneeId === m.id : t.assignee && [m.name, m.role].map(v => (v || '').toLowerCase()).includes(t.assignee.toLowerCase())));
        return `<tr data-edit="${m.id}" tabindex="0"><td><span class="ws-who-cell">${roleOnly(m) ? '<span class="who none" aria-hidden="true">?</span><span class="ws-muted">Add a name</span>' : `<span class="who">${esc(initials(m.name))}</span><span>${esc(m.name)}</span>`}</span></td><td>${esc(m.role || '')}</td><td>${open.length}${open.some(isOverdueTask) ? ' ' + chip('Late', 'bad') : ''}</td>${contact ? `<td class="hide-s">${esc(m.email || m.phone || '')}</td>` : ''}</tr>`;
      }).join('')}</tbody></table></div>` : `<p class="ws-muted">${q ? 'No one matches your search.' : 'No one added with a name yet.'}</p>`}
      ${unfilled.length ? `<section class="ws-card ws-roles-open"><h3>Roles still to fill</h3><p class="ws-small">From your interview. Add the person who does each one, or remove a role you don’t need.</p><ul class="ws-roles-list">${unfilled.map(m => `<li><button type="button" data-edit="${m.id}"><span>${esc(m.role)}</span><small>Add a name</small></button></li>`).join('')}</ul></section>` : ''}` + staffAccessCard();
  };
  /* Owner: give a person a sign-in with a role. Loaded on demand from /api/pilot/team. */
  let teamAccess = null;
  function staffAccessCard() {
    if (staff()) return '';
    if (!teamAccess) { call('/api/pilot/team').then(t => { teamAccess = t; if (route === 'team') draw(); }).catch(() => {}); return '<section class="ws-card"><h3>Staff sign-in</h3><p class="ws-muted">Loading…</p></section>'; }
    const roles = teamAccess.roles || {}, byId = new Map(teamAccess.members.map(m => [m.id, m]));
    const people = all('member').filter(m => !roleOnly(m));
    const labels = teamAccess.roleLabels || {}, only = Object.keys(roles).length === 1 ? Object.keys(roles)[0] : null;
    // A first pick from the person's role, said beside it so it is never a silent guess (B85). A manager sees every
    // figure without settings or team: the Accounts access.
    // Case 02 row 95 (and the 24 Dec decision on B85): never guessed from the job title. A site engineer is not
    // "Sales"; the owner picks, and the line under the choice says what that access uses.
    const guess = () => only || '';
    // Hanan (24 Dec 2026): a role that uses no module yet sees only Tasks; said beside each person who has it.
    const blind = r => coreOnly() && !!r && /^Tasks only/.test(roles[r]?.summary || '');
    const opts = sel => (sel ? '' : '<option value="" selected disabled>Choose their access</option>') + Object.entries(roles).map(([k, r]) => `<option value="${k}" ${sel === k ? 'selected' : ''}>${esc(r.label)}</option>`).join('');
    const uses = k => (k && roles[k] ? `<small class="ws-staff-uses" data-staff-uses>${esc(roles[k].label)} uses: ${esc(roles[k].summary)}</small>` : '<small class="ws-staff-uses" data-staff-uses></small>');
    return `<section class="ws-card" id="staff-access"><div class="ws-card-head"><h3>Staff sign-in</h3>${chip(`${teamAccess.members.filter(m => m.staffRole && m.access === 'joined').length} signed up`)}</div>
      <p class="ws-small">Give someone their own sign-in to this workspace.${only ? '' : ' They see only what their access allows.'}</p>${only ? '' : `<ul class="ws-role-sum">${Object.values(roles).map(r => `<li><b>${esc(r.label)}</b> ${esc(r.summary)}</li>`).join('')}</ul>`}
      ${people.length ? `<ul class="ws-req-list">${people.map(m => { const a = byId.get(m.id) || {}; const joined = a.access === 'joined' && a.staffRole; return `<li data-staff="${esc(m.id)}"${joined ? ' data-joined' : ''}><div><strong>${esc(m.name)}</strong><small>${joined ? `${esc(roles[a.staffRole]?.label || labels[a.staffRole] || '')} · ${esc(a.staffEmail || '')}${a.lastSeenAt ? ` · last active ${esc(fmtStamp(a.lastSeenAt))}` : ''}` : a.access === 'invited' && a.staffRole ? `Invited as ${esc(roles[a.staffRole]?.label || labels[a.staffRole] || "")} · waiting for them to join` : `${m.role ? `${esc(m.role)} · ` : ''}No sign-in yet${only || a.staffRole ? '' : '. Choose their access before you invite them.'}`}</small>${(joined || a.access === 'invited') && blind(a.staffRole) ? `<small class="ws-staff-blind">Sees no module yet: none is given to ${esc(roles[a.staffRole]?.label || '')}. <a href="#modules">Choose in Modules</a></small>` : ''}<div class="ws-staff-link" hidden></div></div>
        ${only ? '' : uses(a.staffRole || guess())}<div class="ws-row"><select aria-label="Access for ${esc(m.name)}" data-staff-role>${opts(a.staffRole || guess())}</select>${joined ? `<button type="button" class="ws-btn small" data-staff-act="role">Save role</button><button type="button" class="ws-btn small ghost" data-staff-act="invite">New sign-in link</button><button type="button" class="ws-btn small ghost" data-staff-act="remove">Remove access</button>` : `<button type="button" class="ws-btn small primary" data-staff-act="invite">${a.access === 'invited' ? 'New invitation' : 'Invite'}</button>${a.access === 'invited' ? '<button type="button" class="ws-btn small ghost" data-staff-act="remove">Cancel</button>' : ''}`}</div></li>`; }).join('')}</ul>` : '<p class="ws-small">Add a person with their name first.</p>'}</section>`;
  }
  after.team = main => { main.querySelectorAll('[data-staff-role]').forEach(sel => sel.addEventListener('change', () => {
    const line = sel.closest('[data-staff]')?.querySelector('[data-staff-uses]'), r = teamAccess?.roles?.[sel.value];
    if (line) line.textContent = r ? `${r.label} uses: ${r.summary}` : '';
  }));
  main.querySelectorAll('[data-staff-act]').forEach(b => b.addEventListener('click', async () => {
    const li = b.closest('[data-staff]'), id = li.dataset.staff, role = li.querySelector('[data-staff-role]').value, name = li.querySelector('strong').textContent;
    const act = b.dataset.staffAct;
    if (!role && act !== 'remove') { ctx.toast(`Choose ${name}’s access first.`); li.querySelector('[data-staff-role]').focus(); return; }
    if (act === 'remove' && !confirm(`Remove ${name}’s access? They are signed out straight away. Their records and notes stay.`)) return;
    if (act === 'invite' && 'joined' in li.dataset && !confirm(`Make a new sign-in link for ${name}? Their current sign-in ends, and they choose a new password with the link.`)) return;
    b.disabled = true;
    try {
      if (act === 'role') { await call(`/api/pilot/team/members/${encodeURIComponent(id)}/role`, { role }); ctx.toast('Role saved. It applies from their next click.'); }
      else if (act === 'remove') { await call(`/api/pilot/team/members/${encodeURIComponent(id)}/revoke`, {}); ctx.toast('Access removed.'); }
      else {
        const inv = await call('/api/pilot/team/invites', { memberId: id, role });
        teamAccess = await call('/api/pilot/team'); draw();
        const box = root.querySelector(`[data-staff="${CSS.escape(id)}"] .ws-staff-link`);
        if (box) { box.hidden = false; box.innerHTML = `<p class="ws-small">Send this link to ${esc(name)}. It works once, until ${esc(fmtStamp(inv.expiresAt))}.</p><div class="ws-row"><input class="ws-mono" readonly value="${esc(inv.url)}" aria-label="Invitation link"><button type="button" class="ws-btn small" data-copy-link>Copy</button><a class="ws-btn small ghost" target="_blank" rel="noopener" href="https://wa.me/?text=${encodeURIComponent(`You're invited to ${S.profile.companyName} on BaseLattice. Open this link to set your password: ${inv.url}`)}">WhatsApp</a></div>`;
          box.querySelector('[data-copy-link]').addEventListener('click', async () => { try { await navigator.clipboard.writeText(inv.url); ctx.toast('Link copied.'); } catch { box.querySelector('input').select(); } }); }
        return;
      }
      teamAccess = await call('/api/pilot/team'); draw();
    } catch (x) { if (!x.quiet) ctx.toast(x.message); b.disabled = false; }
  })); };

  function aging(list) {
    const b = [['Not due yet', 0], ['1–30 days late', 0], ['31–60 days late', 0], ['Over 60 days late', 0], ['Unknown due date', 0]];
    for (const r of list) {
      if (!r.due) { b[4][1] += bal(r); continue; }
      const d = daysBetween(r.due, today());
      if (!Number.isFinite(d)) { b[4][1] += bal(r); continue; }
      b[d <= 0 ? 0 : d <= 30 ? 1 : d <= 60 ? 2 : 3][1] += bal(r);
    }
    return b;
  }
  /* Next 14 days from recorded balances. A payment-planning view, not a bank balance or forecast. */
  function nextDaysCard() {
    const t = today(), end = addDays(t, 14);
    const invs = all('invoice').filter(i => invOpen(i) && bal(i) > 0), bills = all('bill').filter(b => billOpen(b) && bal(b) > 0);
    if (!invs.length && !bills.length) return '';
    const inSoon = sum(invs.filter(i => i.due && i.due >= t && i.due <= end), bal), inLate = sum(invs.filter(invLate), bal);
    const outSoon = sum(bills.filter(b => b.due && b.due <= end), b => conv(bal(b), b, sellCur()));
    const gap = inSoon - outSoon;
    return `<section class="ws-card ws-next14" aria-labelledby="n14-h"><div class="ws-card-head"><h3 id="n14-h">Next 14 days</h3><span class="ws-small">to ${esc(fmtDate(end))}</span></div>
      <dl class="ws-n14"><div><dt>Customers due to pay</dt><dd>${money(inSoon)}</dd></div><div><dt>Bills to pay${bills.some(billLate) ? ', including late' : ''}</dt><dd>${money(outSoon)}</dd></div><div class="${gap < 0 ? 'bad' : ''}"><dt>${gap < 0 ? 'Bills exceed expected payments by' : 'Expected payments exceed bills by'}</dt><dd>${money(Math.abs(gap))}</dd></div></dl>
      ${inLate ? `<p class="ws-small">Also ${money(inLate)} is already late from customers and not counted above.</p>` : ''}
      <p class="ws-small">From the amounts left on your recorded invoices and bills${twoCur() ? `; ${esc(buyCur())} bills are shown in ${esc(sellCur())} at the rate saved on each bill` : ''}. This is not your bank balance, and customers may pay late.</p></section>`;
  }
  PAGES['money-in'] = () => {
    const invs = all('invoice'), open = invs.filter(invOpen);
    const q = ui.listQ.invoice || '', f = ui.invFilter;
    const list = invs.filter(i => matchQ(i, q) && (f === 'all' || (f === 'open' ? invOpen(i) : f === 'late' ? invLate(i) : f === 'unknown' ? invOpen(i) && !i.due : i.status === f))).sort((a, b) => (a.due || a.issued || '9999').localeCompare(b.due || b.issued || '9999'));
    const head = moneyTabs() + lede('Keep what customers owe in view. Record each payment as it arrives; an invoice is marked paid when nothing is left.');
    if (!invs.length) return head + empty('Record a customer invoice to track what’s owed.', 'invoice', importHint);
    const ag = aging(open);
    return head + nextDaysCard() + `<div class="ws-tiles">${ag.map(([l, v], i) => tile(l, money(v), '', i === 4 && v ? 'warn' : i >= 2 && v ? 'bad' : i === 1 && v ? 'warn' : '')).join('')}</div>
      <div class="ws-tools">${listSearch('invoice', 'Search customers or numbers')}<select data-flt="invFilter" aria-label="Show invoices">${[['open', 'Waiting for payment'], ['late', 'Late'], ['unknown', 'Unknown due date'], ['paid', 'Paid'], ['draft', 'Draft'], ['all', 'All']].map(([k, l]) => `<option value="${k}" ${f === k ? 'selected' : ''}>${l}</option>`).join('')}</select><button type="button" class="ws-btn primary" data-new="invoice">Add invoice</button></div>
      ${moneyTable(list, 'invoice')}`;
  };
  PAGES['money-out'] = () => {
    const bills = all('bill'), open = bills.filter(billOpen);
    const q = ui.listQ.bill || '', f = ui.billFilter;
    const list = bills.filter(b => matchQ(b, q) && (f === 'all' || (f === 'open' ? billOpen(b) : f === 'late' ? billLate(b) : b.status === f))).sort((a, b) => (a.due || a.date || '9999').localeCompare(b.due || b.date || '9999'));
    const head = moneyTabs() + lede('Keep upcoming costs in view. Record each payment you make; a bill is marked paid when nothing is left.');
    if (!bills.length) return head + empty('Add a bill to keep upcoming payments in view.', 'bill', importHint);
    const s7 = addDays(today(), 7), s30 = addDays(today(), 30);
    // Supplier totals in the purchase currency (AED when buying from the UAE).
    const bb = b => conv(bal(b), b, buyCur()), mb = v => money(v, buyCur());
    return head + nextDaysCard() + `<div class="ws-tiles">${tile('Late', mb(sum(open.filter(billLate), bb)), '', open.some(billLate) ? 'bad' : '')}${tile('Due in 7 days', mb(sum(open.filter(b => b.due && b.due >= today() && b.due <= s7), bb)))}${tile('Due in 30 days', mb(sum(open.filter(b => b.due && b.due >= today() && b.due <= s30), bb)))}${tile('All unpaid', mb(sum(open, bb)))}</div>
      <div class="ws-tools">${listSearch('bill', 'Search suppliers or categories')}<select data-flt="billFilter" aria-label="Show">${[['open', 'Not paid yet'], ['late', 'Late'], ['paid', 'Paid'], ['all', 'All']].map(([k, l]) => `<option value="${k}" ${f === k ? 'selected' : ''}>${l}</option>`).join('')}</select><button type="button" class="ws-btn primary" data-new="bill">Add bill</button></div>
      ${moneyTable(list, 'bill')}`;
  };
  function moneyTable(list, type) {
    if (!list.length) return '<p class="ws-muted">Nothing matches.</p>';
    const inv = type === 'invoice';
    return `<div class="ws-table-wrap"><table class="ws-table ws-click"><thead><tr><th>${inv ? 'Customer' : 'Supplier'}</th><th class="num">Amount</th><th>${inv ? 'Due' : 'Pay by'}</th><th class="hide-s">${inv ? 'Project' : 'Category'}</th><th>Status</th><th><span class="vh">Action</span></th></tr></thead><tbody>${list.map(r => {
      const late = inv ? invLate(r) : billLate(r), paid = r.status === 'paid';
      return `<tr data-edit="${r.id}" tabindex="0"><td><strong>${esc(inv ? r.customer : r.supplier)}</strong>${r.number ? `<small>#${esc(r.number)}</small>` : ''}</td><td class="num">${money(r.amount, r.currency)}${partPaid(r) ? `<small>${money(bal(r), r.currency)} left</small>` : ''}</td><td class="${late ? 'bad' : ''}">${esc(paid ? (r.paid_on ? `Paid ${fmtDate(r.paid_on)}` : 'Paid') : dueText(r.due) || '–')}</td><td class="hide-s">${esc(inv ? projName(r.project) : r.category || '')}</td><td>${chip(late ? (partPaid(r) ? 'Part paid · late' : 'Late') : partPaid(r) ? 'Part paid' : L[type][r.status], paid ? 'good' : late ? 'bad' : partPaid(r) ? 'warn' : '')}</td><td>${paid || r.status === 'draft' ? '' : `<button type="button" class="ws-btn small" data-pay="${r.id}">Record payment</button>`}</td></tr>`;
    }).join('')}</tbody></table></div>`;
  }
  after['money-in'] = after['money-out'] = main => {
    main.querySelectorAll('[data-flt]').forEach(s => s.addEventListener('change', () => { ui[s.dataset.flt] = s.value; draw(); }));
    main.querySelectorAll('[data-pay]').forEach(b => b.addEventListener('click', e => { e.stopPropagation(); const r = byId(b.dataset.pay); if (r) openForm(r.type, r, {}, { pay: true }); }));
  };

  PAGES.pnl = () => {
    const [from, to, label] = periodRange(ui.pnlPeriod);
    const r = pnl(from, to);
    const rows = obj => Object.entries(obj).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<tr><td>${esc(k)}</td><td class="num">${money(v)}</td></tr>`).join('') || '<tr><td colspan="2" class="ws-muted">Nothing in this period</td></tr>';
    const projects = all('project').map(p => ({ p, ...pnl(from, to, p.id) })).filter(x => x.income || x.costs);
    const ents = all('entry').filter(e => e.date >= from && e.date <= to).sort((a, b) => b.date.localeCompare(a.date));
    return moneyTabs() + lede('See recorded revenue and costs together. This management view includes unpaid invoices and bills, plus other entries. It does not show your bank balance or a cash forecast.') + `
      <div class="ws-tools"><select data-period aria-label="Period">${[['this_month', 'This month'], ['last_month', 'Last month'], ['this_quarter', 'This quarter'], ['this_year', 'This year'], ['all', 'All time']].map(([k, l]) => `<option value="${k}" ${ui.pnlPeriod === k ? 'selected' : ''}>${l}</option>`).join('')}</select><button type="button" class="ws-btn" data-new="entry" data-preset='{"kind":"income"}'>Add other income</button><button type="button" class="ws-btn" data-new="entry" data-preset='{"kind":"cost"}'>Add other cost</button></div>
      <div class="ws-tiles three">${tile(`Revenue · ${label}`, money(r.income))}${tile(`Costs · ${label}`, money(r.costs))}${tile(r.profit < 0 ? 'Recorded shortfall' : 'Recorded surplus', money(Math.abs(r.profit)), r.income ? `${Math.round(r.profit / r.income * 100)}% of revenue` : '', r.profit < 0 ? 'bad' : 'good')}</div>
      <div class="ws-grid2"><section class="ws-card"><h3>Revenue by type</h3><table class="ws-table">${rows(r.incCats)}<tfoot><tr><td>Total</td><td class="num">${money(r.income)}</td></tr></tfoot></table></section>
      <section class="ws-card"><h3>Costs by category</h3><table class="ws-table">${rows(r.costCats)}<tfoot><tr><td>Total</td><td class="num">${money(r.costs)}</td></tr></tfoot></table></section></div>
      ${projects.length ? `<section class="ws-card"><h3>By project</h3><div class="ws-table-wrap"><table class="ws-table"><thead><tr><th>Project</th><th class="num">Revenue</th><th class="num">Costs</th><th class="num">Recorded result</th></tr></thead><tbody>${projects.map(x => `<tr><td>${esc(x.p.name)}</td><td class="num">${money(x.income)}</td><td class="num">${money(x.costs)}</td><td class="num ${x.profit < 0 ? 'bad' : ''}">${money(x.profit)}</td></tr>`).join('')}</tbody></table></div></section>` : ''}
      <section class="ws-card"><div class="ws-card-head"><h3>Other income and costs</h3></div><p class="ws-small">For items with no invoice or bill, such as cash sales or bank fees. Do not enter an existing invoice receipt again as income.</p>
      ${ents.length ? `<div class="ws-table-wrap"><table class="ws-table ws-click"><tbody>${ents.map(e => `<tr data-edit="${e.id}" tabindex="0"><td>${fmtDate(e.date)}</td><td>${esc(e.category)}${e.note ? `<small>${esc(e.note)}</small>` : ''}</td><td>${chip(L.entry[e.kind])}</td><td class="num">${money(e.amount)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="ws-muted">None in this period.</p>'}</section>`;
  };
  after.pnl = main => { main.querySelector('[data-period]').addEventListener('change', e => { ui.pnlPeriod = e.target.value; draw(); }); };

  const LVI = { low: 0, medium: 1, high: 2 };
  PAGES.risks = () => {
    const risks = all('risk'), live = risks.filter(r => r.status !== 'handled');
    const q = ui.listQ.risk || '';
    const list = risks.filter(r => matchQ(r, q)).sort((a, b) => ({ triggered: 0, watching: 1, handled: 2 }[a.status] - { triggered: 0, watching: 1, handled: 2 }[b.status]) || (LVI[b.impact] * 3 + LVI[b.likelihood]) - (LVI[a.impact] * 3 + LVI[a.likelihood]));
    const head = stratTabs() + lede('Be ready when things change. Review each warning sign, agree the next step and name the person responsible.');
    if (!risks.length) return head + empty('No risks added yet.', 'risk');
    const cell = (li, im) => { const n = live.filter(r => LVI[r.likelihood] === li && LVI[r.impact] === im).length; return `<td class="c lv${li + im}"><b>${n}</b></td>`; };
    return head + `<div class="ws-grid2 risk-top"><section class="ws-card"><h3>Risk matrix</h3><p class="ws-small">Shown by likelihood and impact. Review each rating before using it. Numbers show how many risks sit in each square.</p>
        <div class="ws-heat"><span class="ay" aria-hidden="true">How likely</span><table><caption class="vh">Risks by likelihood and impact</caption><colgroup><col class="lab"><col><col><col></colgroup><tbody>${[2, 1, 0].map(li => `<tr><th scope="row" class="yl"><span aria-hidden="true">${['Low', 'Med', 'High'][li]}</span><span class="vh">${['Low', 'Medium', 'High'][li]} likelihood</span></th>${[0, 1, 2].map(im => cell(li, im)).join('')}</tr>`).join('')}</tbody><tfoot><tr><td></td>${['Low', 'Medium', 'High'].map(l => `<th scope="col" class="xl"><span aria-hidden="true">${l.slice(0, l === 'Medium' ? 3 : 4)}</span><span class="vh">${l} impact</span></th>`).join('')}</tr></tfoot></table><span class="ax" aria-hidden="true">How much it would hurt</span></div></section>
      <div class="ws-tiles two">${tile('Happening now', live.filter(r => r.status === 'triggered').length, 'Follow the agreed next step', live.some(r => r.status === 'triggered') ? 'bad' : '')}${tile('Being watched', live.filter(r => r.status === 'watching').length)}${tile('High impact', live.filter(r => r.impact === 'high').length)}${tile('Handled', risks.filter(r => r.status === 'handled').length, '', 'good')}</div></div>
      <div class="ws-tools">${listSearch('risk', 'Search risks')}<button type="button" class="ws-btn primary" data-new="risk">Add risk</button></div>
      <div class="ws-risks">${list.map(r => `<article class="ws-card ws-risk s-${r.status}" data-edit="${r.id}" tabindex="0"><div class="ws-card-head"><h3>${esc(r.title)}</h3>${chip(L.risk[r.status], r.status === 'triggered' ? 'bad' : r.status === 'handled' ? 'good' : '')}</div>
        ${r.watch_for ? `<p><span class="k">Watch for</span>${esc(r.watch_for)}</p>` : ''}${r.next_step ? `<p><span class="k">What we do</span>${esc(r.next_step)}</p>` : ''}
        <div class="ws-row"><span class="ws-small">${esc(r.owner || 'No owner')} · ${LV[r.likelihood]} likelihood · ${LV[r.impact]} impact${r.last_seen ? ` · seen ${fmtDate(r.last_seen)}` : ''}</span><span class="sp"></span>${r.status === 'watching' ? `<button type="button" class="ws-btn small" data-risk="${r.id}" data-to="triggered">It’s happening</button>` : ''}${r.status === 'triggered' ? `<button type="button" class="ws-btn small" data-risk="${r.id}" data-to="handled">Mark handled</button>` : ''}${r.status === 'handled' ? `<button type="button" class="ws-btn small ghost" data-risk="${r.id}" data-to="watching">Watch again</button>` : ''}</div></article>`).join('') || '<p class="ws-muted">No risks match your search.</p>'}</div>`;
  };
  after.risks = main => main.querySelectorAll('[data-risk]').forEach(b => b.addEventListener('click', e => { e.stopPropagation(); quickSave('risk', b.dataset.risk, { status: b.dataset.to, ...(b.dataset.to === 'triggered' ? { last_seen: today() } : {}) }, b.dataset.to === 'triggered' ? 'Marked as happening. Follow the next step.' : 'Risk updated.'); }));

  const stratTabs = () => coreOnly() ? '' : `<div class="ws-seg" role="tablist">${[['decisions', 'Decisions'], ['facts', 'What BaseLattice knows'], ['plan', 'Your plan'], ['risks', 'Risks']].map(([k, l]) => `<a href="#${k}" class="${route === k ? 'on' : ''}" role="tab" aria-selected="${route === k}">${l}</a>`).join('')}</div>`;
  PAGES.plan = () => {
    const p = S.plan, ms = p.measures || [];
    return stratTabs() + lede('A clear way forward. Use your plan to guide tasks, responsibilities and the figures you choose to review.') + `
      <section class="ws-card"><div class="ws-card-head"><h3>${esc(p.workflow?.name || 'Your plan')}</h3>${chip(`Version ${p.planVersion || 1}`)}</div>${p.workflow?.why ? `<p class="ws-muted">${esc(p.workflow.why)}</p>` : ''}
        <div class="ws-row"><button type="button" class="ws-btn primary" data-act="legacy">Update results</button><a class="ws-btn ghost" href="/onboard">Read the full plan</a></div></section>
      <section class="ws-card"><h3>Results you are tracking</h3>${ms.length ? `<div class="ws-table-wrap"><table class="ws-table"><thead><tr><th>Measure</th><th class="num">Start</th><th class="num">Now</th><th class="hide-s">How to measure</th></tr></thead><tbody>${ms.map(m => `<tr><td>${esc(m.name)}</td><td class="num">${m.baseline ?? '–'}${m.baseline != null && m.unit ? ' ' + esc(m.unit) : ''}</td><td class="num">${m.actual ?? '–'}</td><td class="hide-s">${esc(m.howToMeasure || '')}</td></tr>`).join('')}</tbody></table></div>` : '<p class="ws-muted">No measures in your plan.</p>'}<p class="ws-small">Choose “Update results” to record your starting and latest figures.</p></section>
      ${p.roles?.length ? `<section class="ws-card"><h3>Clear responsibilities</h3><dl class="ws-roles">${p.roles.map(r => `<div><dt>${esc(r.role)}</dt><dd>${esc(r.responsibilities)}</dd></div>`).join('')}</dl></section>` : ''}`;
  };

  /* Decisions live in decisions.js; this passes the few workspace helpers they need. */
  const decisionApi = () => ({ S, call, draw, money, toast: ctx.toast });
  const wholesaleApi = () => ({ S, call, draw, money, cur: curApi, toast: ctx.toast, openForm, modal, icon, tile, sheet: () => root.querySelector('#ws-sheet') });
  PAGES.wholesale = () => window.BLWholesale ? BLWholesale.page(wholesaleApi()) : '<p class="ws-muted">Wholesale could not load. Reload the page.</p>';
  after.wholesale = main => window.BLWholesale?.after(main, wholesaleApi());
  const insightsApi = () => ({ S, call, draw, money, cur: curApi, toast: ctx.toast, openForm, icon, tile });
  const insightsMissing = '<p class="ws-muted">This page could not load. Reload the page.</p>';
  PAGES.dashboard = () => window.BLInsights ? BLInsights.dashboard(insightsApi()) : insightsMissing;
  // A new workspace's Reports are the reports of Rodo's modules (reports.js, SPEC 7a); an older one keeps its own.
  const reportsApi = () => ({ call, draw, toast: m => ctx.toast(m), owner: () => !staff() });
  PAGES.reports = () => coreOnly() ? (window.BLReports ? BLReports.page(reportsApi()) : lede('This page could not load. Reload the page.')) : window.BLInsights ? BLInsights.reports(insightsApi()) : insightsMissing;
  PAGES.expenses = () => window.BLInsights ? BLInsights.expenses(insightsApi()) : insightsMissing;
  after.dashboard = after.expenses = main => window.BLInsights?.after(main, insightsApi());
  // SPEC 5h: Connectors (connectors.js), the owner's only.
  const connectorsApi = () => ({ call, draw, toast: m => ctx.toast(m), business: () => S?.profile?.companyName || '' });
  PAGES.connectors = () => (window.BLConnectors ? BLConnectors.page(connectorsApi()) : lede('This page could not load. Reload the page.'));
  after.connectors = main => window.BLConnectors?.after(main, connectorsApi());
  after.reports = main => (coreOnly() ? window.BLReports?.after(main, reportsApi()) : window.BLInsights?.after(main, insightsApi()));

  PAGES.decisions = () => stratTabs() + (window.BLDecisions ? BLDecisions.page(decisionApi()) : '<p class="ws-muted">Decisions could not load. Reload the page.</p>');
  after.decisions = main => window.BLDecisions?.after(main, decisionApi());
  PAGES.facts = () => stratTabs() + (window.BLFacts ? BLFacts.page(decisionApi()) : '<p class="ws-muted">This page could not load. Reload the page.</p>');
  after.facts = main => window.BLFacts?.after(main, decisionApi());

  PAGES.more = () => `<nav class="ws-more">${[...navList().filter(([k]) => ['decisions', 'facts', 'plan', 'settings'].includes(k))].map(([k, l, d]) => `<a href="#${k}">${icon(d)}<span>${l}</span></a>`).join('')}<button type="button" data-act="signout">${icon('M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M10 17l5-5-5-5M15 12H3')}<span>Sign out</span></button></nav>`;

  PAGES.settings = () => {
    const p = S.profile, o = S.options;
    const L = S.login;
    const importLabels = { new: 'Request received', in_progress: 'Being reviewed / in progress', done: 'Request closed', declined: 'Not proceeding' };
    const imports = (S.imports || []).map(r => `<li><strong>${esc(r.systems || 'Import help')}</strong><br><span class="ws-small">${esc(importLabels[r.status] || r.status)} · ${esc(fmtDate(r.created_at?.slice(0, 10)))}</span>${r.what ? `<p>${esc(r.what)}</p>` : ''}</li>`).join('');
    const signin = L ? `<section class="ws-card" id="signin"><h3>Sign-in</h3>
      <p class="ws-muted">Your workspace address: <b>${esc(L.url.replace(/^https?:\/\//, ''))}</b>. ${L.hasPassword ? 'A password is set. You can change it here.' : 'Choose a password so you can sign in there without an email link.'}</p>
      <form id="ws-password" class="ws-form"><div class="ws-f"><label for="pw-email">Email</label><input id="pw-email" name="email" type="email" maxlength="200" autocomplete="username" value="${esc(L.email || '')}" ${L.emailLocked ? 'readonly' : 'required'}></div>
      <div class="ws-f"><label for="pw-new">${L.hasPassword ? 'New password' : 'Password'}</label><input id="pw-new" name="password" type="password" minlength="10" maxlength="200" autocomplete="new-password" required aria-describedby="pw-hint"><small class="ws-small" id="pw-hint">At least 10 characters. A short phrase is easy to remember.</small></div>
      <div class="ws-row"><button class="ws-btn small ghost" type="button" data-password-toggle aria-controls="pw-new" aria-pressed="false">Show password</button><button class="ws-btn primary" type="submit">${L.hasPassword ? 'Change password' : 'Save password'}</button></div></form><button class="ws-link" type="button" data-copy-address>Copy workspace address</button>${window.BLPasskeys ? '<div class="ws-passkeys-panel" id="ws-passkeys"></div>' : ''}</section>` : '';
    const business = `<section class="ws-card"><h3>Your business</h3><form id="ws-profile" class="ws-form">${profileFields(p, o)}<div class="ws-row"><button class="ws-btn primary" type="submit">Save changes</button></div></form></section>`;
    const ai = `<section class="ws-card"><h3>Optional AI review</h3><p class="ws-muted" id="ai-checkup-help">Enable an AI review of your ${coreOnly() ? 'business' : 'plan'} and workspace records, at most once a week when you open the app. Your messages to BaseLattice also use these records. Checks for overdue work and payments do not use AI.</p><form id="ws-ai-preference" class="ws-form"><label class="ws-row"><input type="checkbox" id="ai-checkup-enabled" aria-describedby="ai-checkup-help" ${p.aiCheckupEnabled === true ? 'checked' : ''}> Enable the optional AI review</label><button class="ws-btn" type="submit">Save AI preference</button><p class="ws-small" role="status" id="ai-preference-status"></p></form></section>`;
    const watchZone = p.watchTimeZone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    const watch = `<section class="ws-card" id="rodo-watch"><h3>Choose when BaseLattice reviews records</h3><p class="ws-muted" id="rodo-watch-help">Scheduled reviews are optional. When enabled, saved dates and statuses are checked hourly and your ${coreOnly() ? 'workspace' : 'plan and relevant'} records are sent to our AI provider at the cadence you choose. Findings stay inside this workspace; this setting does not send email or phone notifications. Suggested record changes still need your approval.</p><form id="ws-watch-preference" class="ws-form"><label class="ws-row ws-check"><input type="checkbox" id="rodo-watch-enabled" aria-describedby="rodo-watch-help rodo-watch-zone" ${p.rodoWatchEnabled === true ? 'checked' : ''}> Enable scheduled BaseLattice reviews</label><div class="ws-f"><label for="ws-watch-cadence">AI review cadence when enabled</label><select id="ws-watch-cadence"><option value="weekly" ${p.watchCadence === 'weekly' ? 'selected' : ''}>Weekly</option><option value="daily" ${p.watchCadence !== 'weekly' ? 'selected' : ''}>Daily</option></select></div><p class="ws-small" id="rodo-watch-zone">Review day follows ${esc(watchZone)}. With scheduled reviews off, your saved dates and statuses are still checked each time you open the chat.</p>${lastReview()}<div class="ws-row"><button class="ws-btn" type="submit">Save review preference</button><button class="ws-btn ghost" type="button" id="ws-watch-review">Review now</button></div><p class="ws-small" role="status" id="watch-preference-status"></p></form><p class="ws-small">Review now requests an AI review when scheduled reviews are enabled. You can turn scheduling off again at any time. <a href="/privacy">How your information is used</a>.</p></section>`;
    const on = new Set(p.modules || []);
    // A new workspace (coreOnly) has no ready-made lists to switch on or off: its modules are the ones Rodo made (case 02, row 32).
    const modules = coreOnly() ? '' : `<section class="ws-card" id="modules"><h3>Keep your workspace focused</h3><p class="ws-muted">${window.Voice ? Voice.NAME : 'We'} suggested these from your plan. Tasks, projects, people, invoices, bills, revenue and costs, risks and reminders stay available. Hiding a module does not delete its records.</p>
      <form id="ws-modules" class="ws-form">${Object.entries(o.modules || {}).map(([k, label]) => `<label class="ws-row ws-check"><input type="checkbox" name="m" value="${k}" ${on.has(k) ? 'checked' : ''}> ${esc(label)}</label>`).join('')}
      <div class="ws-row"><button class="ws-btn" type="submit">Save</button></div><p class="ws-small" role="status" id="modules-status"></p></form></section>`;
    const privateRows = S.records.filter(r => r.ai_private === true);
    const privLabel = r => r.title || r.name || r.text || r.customer || r.supplier || r.number || r.category || NAMES[r.type] || r.type;
    const privacy = `<section class="ws-card" id="ai-private"><h3>Private from AI</h3><p class="ws-muted">Items you mark private stay in your workspace but are not sent to our AI provider: BaseLattice’s answers, the weekly review, the daily review and decision suggestions leave them out. So do facts about them, tasks in a private project, and alerts or earlier messages that name them. BaseLattice’s advice may be less complete. Checks for overdue work and payments still include them, because they do not use AI.</p>
      ${privateRows.length ? `<ul class="ws-priv-list">${privateRows.map(r => `<li><span><b>${esc(privLabel(r))}</b><small>${esc(r.type === 'fact' ? 'fact' : r.type === 'decision' ? 'decision' : NAMES[r.type] || r.type)}</small></span><button class="ws-btn small ghost" type="button" data-ai-allow="${esc(r.type)}" data-id="${esc(r.id)}">Allow AI</button></li>`).join('')}</ul>` : '<p class="ws-small">Nothing is private from AI yet. Open any record, fact or decision and choose “Keep private from BaseLattice”.</p>'}
      <p class="ws-small">Messages you type to BaseLattice are sent as written, so leave out anything you want to keep private.</p></section>`;
    // Memory (notes, records and what changed them) lives here now, not in the menu.
    const memory = `<section class="ws-card" id="memory-link"><h3>Memory</h3><p class="ws-muted">What you told BaseLattice, your saved records and every change to them.</p><div class="ws-row"><a class="ws-btn" href="#memory">Open memory</a></div></section>`;
    const dataUse = `<section class="ws-card" id="rodo-data-use"><h3>How BaseLattice uses your data</h3><p class="ws-muted">${esc(coverageText())} Memory keeps your original notes and saved changes.</p>${window.BLAssistant?.dataNote?.() || ''}</section>`;
    const helpCard = `<section class="ws-card" id="help-link"><h3>Need a person?</h3><p class="ws-muted">If a module isn’t right or something doesn’t work, tell the BaseLattice team. A person replies within one working day, and it never uses BaseLattice credits.</p><div class="ws-row"><button type="button" class="ws-btn" data-hp-open="other">Tell the team</button></div></section>`;
    // A new workspace keeps Settings short: Rodo's reviews, the AI review and what is private from AI sit together
    // under one "Rodo and your data" (case 02, row 33), now one of the parts below (B60).
    const rodoData = watch + ai + privacy;
    // B46: in a new workspace each list brings in its own file (Import from a file), so this card says that first and
    // keeps the request for a big move from another system.
    const importIntro = coreOnly() ? 'Every list has <b>Import from a file</b> in its ⋯ menu: bring in a spreadsheet or CSV and see what fits before anything is added. Moving a whole system, or many files at once? Tell the team here and we’ll agree the steps with you by email.'
      : 'Tell us where your records are and what you want to bring across. We’ll review your request and agree the next steps by email. This form does not import data.';
    const importCard = `
      <section class="ws-card" id="import"><h3>Bring your records with you</h3><p class="ws-muted">${importIntro}</p>
        <form id="ws-import" class="ws-form"><div class="ws-f"><label for="im-sys">Current system or file</label><input id="im-sys" name="systems" maxlength="300" placeholder="For example Excel and Zoho Books" required></div>
        <div class="ws-f"><label for="im-what">Records to bring across</label><input id="im-what" name="what" maxlength="300" placeholder="For example customers, unpaid invoices, open tasks"></div>
        <div class="ws-f"><label for="im-size">Approximate record count</label><select id="im-size" name="size"><option value="">Not sure</option><option>Under 100</option><option>100 to 1,000</option><option>1,000 to 10,000</option><option>More than 10,000</option></select></div>
        <div class="ws-f"><label for="im-det">Additional details</label><textarea id="im-det" name="details" maxlength="2000" rows="3"></textarea></div>
        <div class="ws-row"><button class="ws-btn primary" type="submit">Send request</button></div><p class="ws-small" id="im-done" role="status" hidden></p></form><h4>Your requests</h4><ul id="owner-import-requests">${imports || '<li class="ws-small" id="owner-import-empty">No import requests yet.</li>'}</ul><p class="ws-small">These statuses track the help request. They do not confirm that data has been imported or checked. File transfer, a preview and your approval must be agreed separately before data is added.</p></section>`;
    const dataCard = `<section class="ws-card" id="your-data"><h3>Your data</h3><p class="ws-muted">Download your business memory, workspace records, onboarding conversations${coreOnly() ? '' : ', plans'} and BaseLattice history in one file. Original notes and saved actions are included. Deleting your onboarding removes the workspace; separate access, service-request and usage records are retained as described in the privacy notice.</p><div class="ws-row"><a class="ws-btn" href="/api/ws/export" download>Export my business memory</a><a class="ws-btn" href="/onboard">${coreOnly() ? 'Data controls' : 'Plan and data controls'}</a><a class="ws-btn ghost" href="/privacy">Privacy notice</a><button type="button" class="ws-btn ghost" data-act="signout">Sign out</button></div></section>`;
    // B60: a new workspace's Settings is a short list. Each part opens in place with its own Save, so nothing is
    // seven screens down. Older workspaces keep the long page.
    if (coreOnly()) {
      const grp = (id, title, line, inner, open = false) => `<details class="ws-card ws-group ws-set" id="${id}"${open ? ' open' : ''}><summary><h3>${title}</h3><span class="ws-muted">${line}</span></summary><div class="ws-group-in">${inner}</div></details>`;
      return grp('set-business', 'Your business', 'Its name, logo and the workspace’s look.', business)
        + (L ? grp('set-signin', 'Sign-in', 'Your workspace address and password.', signin, !L.hasPassword) : '')
        + grp('rodo-data', 'BaseLattice and your data', 'How BaseLattice uses your data, its memory, when it reviews your records, and what stays private from AI.', dataUse + memory + watch + ai + privacy)
        + grp('set-import', 'Bring your records', 'Import from a file, or ask the team for a big move.', importCard)
        + grp('set-data', 'Your data', 'Download everything, data controls and sign out.', dataCard)
        + helpCard;
    }
    return (L && !L.hasPassword ? signin + business : business + signin) + memory + helpCard + modules + rodoData + importCard + `
      ${coreOnly() ? '' : `<section class="ws-card"><h3>Know what the figures include</h3><p class="ws-muted">This is a management tracker. It does not calculate VAT/GST or reconcile bank transactions. Part-payments are recorded by you on each invoice or bill. Keep your accounting records for those details. Revenue and cost views include unpaid invoices and bills; they do not show your bank balance.</p></section>`}
      ${dataCard}`;
  };
  after.settings = main => {
    main.querySelectorAll('[data-ai-allow]').forEach(b => b.addEventListener('click', async () => {
      b.disabled = true;
      try { const res = await call('/api/ws/ai-private', { type: b.dataset.aiAllow, id: b.dataset.id, private: false }); S.records = res.records; draw(); ctx.toast('AI can use this item again.'); }
      catch (x) { b.disabled = false; if (!x.quiet) ctx.toast(x.message); }
    }));
    main.querySelector('[data-password-toggle]')?.addEventListener('click', e => {
      const input = main.querySelector('#pw-new'), show = input.type === 'password';
      input.type = show ? 'text' : 'password'; e.currentTarget.textContent = show ? 'Hide password' : 'Show password'; e.currentTarget.setAttribute('aria-pressed', String(show));
    });
    main.querySelector('[data-copy-address]')?.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(S.login.url); ctx.toast('Workspace address copied.'); }
      catch { prompt('Copy your workspace address', S.login.url); }
    });
    main.querySelector('#ws-ai-preference').addEventListener('submit', async e => {
      e.preventDefault(); if (busy) return; busy = true;
      const button = e.target.querySelector('button'), status = e.target.querySelector('[role=status]'); button.disabled = true; status.textContent = 'Saving…';
      try { S.profile = (await call('/api/ws/profile', { aiCheckupEnabled: main.querySelector('#ai-checkup-enabled').checked })).profile; status.textContent = S.profile.aiCheckupEnabled ? 'Optional AI review enabled.' : 'Optional AI review disabled. Recorded-date and status checks remain available.'; window.BLAssistant?.refresh(); }
      catch (error) { if (!error.quiet) status.textContent = error.message; }
      finally { busy = false; button.disabled = false; }
    });
    main.querySelector('#ws-watch-preference').addEventListener('submit', async e => {
      e.preventDefault(); if (busy) return; busy = true;
      const button = e.target.querySelector('[type=submit]'), status = main.querySelector('#watch-preference-status'); button.disabled = true; status.textContent = 'Saving…';
      const enabled = main.querySelector('#rodo-watch-enabled').checked;
      const watchTimeZone = S.profile.watchTimeZone || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
      try {
        S.profile = (await call('/api/ws/profile', { rodoWatchEnabled: enabled, watchTimeZone, watchCadence: main.querySelector('#ws-watch-cadence').value })).profile;
        status.textContent = S.profile.rodoWatchEnabled ? 'Scheduled ' + (S.profile.watchCadence || 'daily') + ' AI reviews enabled. What BaseLattice finds comes in the chat.' : 'Scheduled reviews are off. Your saved dates and statuses are still checked each time you open the chat.';
        window.BLAssistant?.refresh();
      } catch (error) { if (!error.quiet) status.textContent = error.message; }
      finally { busy = false; button.disabled = false; }
    });
    main.querySelector('#ws-watch-review').addEventListener('click', async e => {
      if (busy) return; busy = true;
      const button = e.currentTarget, status = main.querySelector('#watch-preference-status'); button.disabled = true; button.textContent = 'Reviewing…'; status.textContent = 'Reviewing your saved records…';
      try { const result = await call('/api/assistant/watch/run', {}); status.textContent = result.queued ? 'Review started. Your next actions will update when it finishes.' : result.reason === 'disabled' ? 'Save your preference with scheduled reviews enabled to request this AI review.' : result.watch?.reviewUnavailable ? 'Date and status checks are updated. The AI review couldn’t finish; try again later.' : result.ran === false ? 'A recent review is available. What it found is in the chat.' : result.aiRan === false ? 'Date and status checks are updated. No new AI review was needed.' : 'Review complete. What BaseLattice found is in the chat.'; window.BLAssistant?.refresh(); }
      catch (error) { if (!error.quiet) status.textContent = error.message; }
      finally { busy = false; button.disabled = false; button.textContent = 'Review now'; }
    });
    main.querySelector('#ws-modules')?.addEventListener('submit', async e => {
      e.preventDefault(); if (busy) return; busy = true;
      const status = e.target.querySelector('[role=status]'); status.textContent = 'Saving…';
      try { S.profile = (await call('/api/ws/profile', { modules: [...e.target.querySelectorAll('[name=m]:checked')].map(i => i.value) })).profile; shell(); draw(); ctx.toast('Saved. Your menu is updated.'); }
      catch (error) { if (!error.quiet) status.textContent = error.message; }
      finally { busy = false; }
    });
    wireProfileFields(main.querySelector('#ws-profile'), true);
    main.querySelector('#ws-profile').addEventListener('submit', async e => {
      e.preventDefault(); if (busy) return;
      const body = readProfile(e.target);
      busy = true; const b = e.target.querySelector('[type=submit]'); b.disabled = true; b.textContent = 'Saving…';
      try { S.profile = (await call('/api/ws/profile', body)).profile; setMoney(); shell(); draw(); const row = root.querySelector('#ws-profile .ws-row'); if (row) row.insertAdjacentHTML('beforeend', '<span class="ws-saved" role="status">Saved.</span>'); else ctx.toast('Saved.'); }
      catch (err) { if (!err.quiet) ctx.toast(err.message); } finally { busy = false; if (b.isConnected) { b.disabled = false; b.textContent = 'Save changes'; } }
    });
    main.querySelector('#ws-import').addEventListener('submit', async e => {
      e.preventDefault(); if (busy) return;
      const body = Object.fromEntries(new FormData(e.target));
      if (!body.systems.trim()) { e.target.querySelector('#im-sys').focus(); ctx.toast('Tell us where your data is today.'); return; }
      busy = true; const b = e.target.querySelector('[type=submit]'); b.disabled = true; b.textContent = 'Sending…';
      try { const sent = await call('/api/ws/import-request', body); S.imports ||= []; S.imports.unshift({ id: sent.id, ...body, status: 'new', created_at: new Date().toISOString() }); main.querySelector('#owner-import-empty')?.remove(); main.querySelector('#owner-import-requests').insertAdjacentHTML('afterbegin', `<li><strong>${esc(body.systems)}</strong><br><span class="ws-small">Request received</span></li>`); const d = e.target.querySelector('#im-done'); d.textContent = 'Request received. We’ll review it and email you about next steps. No records have been imported.'; d.hidden = false; b.textContent = 'Request sent'; window.blTrack?.('import_request'); }
      catch (err) { if (!err.quiet) ctx.toast(err.message); b.disabled = false; b.textContent = 'Send request'; } finally { busy = false; }
    });
    main.querySelector('#ws-password')?.addEventListener('submit', async e => {
      e.preventDefault(); if (busy) return;
      const f = e.target, body = { password: f.password.value }; if (!S.login.emailLocked) body.email = f.email.value.trim();
      if (body.password.length < 10) { ctx.toast('Use a password of at least 10 characters.'); f.password.focus(); return; }
      busy = true; const b = f.querySelector('[type=submit]'); b.disabled = true; b.textContent = 'Saving…';
      try { S.login = (await call('/api/pilot/password', body)).login; window.blLog?.('pilot_password_set'); ctx.toast('Password saved. Sign in at ' + S.login.url.replace(/^https?:\/\//, '')); busy = false; draw(); }
      catch (err) { if (!err.quiet) ctx.toast(err.message); } finally { busy = false; if (b.isConnected) { b.disabled = false; b.textContent = S.login.hasPassword ? 'Change password' : 'Save password'; } }
    });
    const passkeys = main.querySelector('#ws-passkeys'); if (passkeys) window.BLPasskeys.panel(passkeys, ctx.toast);
    if (location.hash.includes('import') || ui.jumpImport) { ui.jumpImport = false; const im = main.querySelector('#import'); im?.closest('details')?.setAttribute('open', ''); im?.scrollIntoView({ block: 'start' }); }
  };

  /* ---------- optional modules: sales, purchasing, catalog, contracts; and reminders ---------- */
  const partyNames = type => all(type).map(r => r.name).filter(Boolean);
  const nowLocal = () => { const d = new Date(); return `${iso(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  const fmtWhen = v => { if (!v) return ''; const d = new Date(v); if (Number.isNaN(d.getTime())) return ''; const day = v.slice(0, 10) === today() ? 'Today' : v.slice(0, 10) === addDays(today(), 1) ? 'Tomorrow' : fmtDate(v.slice(0, 10)); return `${day}, ${new Intl.DateTimeFormat('en-GB', { hour: 'numeric', minute: '2-digit' }).format(d)}`; };
  /* A searchable table for one record type. cols: [label, row => html, className]. */
  function listPage({ type, intro, emptyText, add, cols, rows, tools = '', tiles = '' }) {
    const q = ui.listQ[type] || '';
    const list = rows.filter(r => matchQ(r, q));
    // Staff: Add only where their role may add, and no Ask Rodo (Rodo's chat is the owner's).
    const mayAdd = !staff() || (staff().edit || []).includes(type);
    if (!all(type).length) return lede(intro) + tiles + empty(emptyText, mayAdd ? type : null, staff() ? '' : '<button type="button" class="ws-btn ghost" data-ai="open">Ask BaseLattice to add them</button>');
    return lede(intro) + tiles + `<div class="ws-tools">${listSearch(type, `Search ${NAMES[type]}s`)}${tools}${staff() && !(staff().edit || []).includes(type) ? '' : `<button type="button" class="ws-btn primary" data-new="${type}">${add}</button>`}</div>
      <div class="ws-table-wrap"><table class="ws-table ws-click"><thead><tr>${cols.map(([l, , c]) => `<th class="${c || ''}">${l}</th>`).join('')}</tr></thead><tbody>${list.map(r => `<tr data-edit="${r.id}" tabindex="0">${cols.map(([, f, c]) => `<td class="${c || ''}">${f(r)}</td>`).join('')}</tr>`).join('') || `<tr><td colspan="${cols.length}" class="ws-muted">Nothing matches your search.</td></tr>`}</tbody></table></div>`;
  }
  const byDate = k => (a, b) => String(b[k] || b.created_at || '').localeCompare(String(a[k] || a.created_at || ''));
  const amt = r => (r.amount != null ? money(r.amount, r.currency) : '–');

  PAGES.customers = () => listPage({ type: 'customer', intro: 'Keep customer details together. Use contact roles and only the personal information you need.', emptyText: 'No customers yet.', add: 'Add customer', rows: all('customer').sort((a, b) => a.name.localeCompare(b.name)),
    cols: [['Customer', r => `<span class="who">${esc(initials(r.name))}</span>${esc(r.name)}`], ['Owes you', r => { const o = all('invoice').filter(i => invOpen(i) && i.customer === r.name); return o.length ? money(sum(o, bal)) + (o.some(invLate) ? ' ' + chip('Late', 'bad') : '') : '–'; }], ['Terms', r => esc(r.payment_terms || ''), 'hide-s'], ['Contact', r => esc(r.contact_role || r.email || r.phone || ''), 'hide-s']] });
  PAGES.suppliers = () => listPage({ type: 'supplier', intro: 'The businesses you buy from: materials, stock, services and subcontractors.', emptyText: 'No suppliers yet.', add: 'Add supplier', rows: all('supplier').sort((a, b) => a.name.localeCompare(b.name)),
    cols: [['Supplier', r => `<span class="who">${esc(initials(r.name))}</span>${esc(r.name)}`], ['You owe', r => { const o = all('bill').filter(b => billOpen(b) && b.supplier === r.name); return o.length ? money(sum(o, b => conv(bal(b), b, buyCur())), buyCur()) + (o.some(billLate) ? ' ' + chip('Late', 'bad') : '') : '–'; }], ['Terms', r => esc(r.payment_terms || ''), 'hide-s'], ['Contact', r => esc(r.contact_role || r.email || r.phone || ''), 'hide-s']] });
  PAGES['sales-orders'] = () => {
    const open = all('sales_order').filter(o => ['draft', 'confirmed', 'delivered'].includes(o.status));
    const late = open.filter(o => o.deliver_by && o.deliver_by < today() && o.status !== 'delivered');
    return listPage({ type: 'sales_order', intro: 'Keep customer orders moving. Record progress from confirmation to delivery and invoicing.', emptyText: 'No sales orders yet.', add: 'Add sales order', rows: all('sales_order').sort(byDate('date')),
      tiles: all('sales_order').length ? `<div class="ws-tiles">${tile('Open orders', String(open.length))}${tile('Open order value', money(sum(open)))}${tile('Late to deliver', String(late.length), '', late.length ? 'bad' : '')}${tile('Delivered, not invoiced', String(all('sales_order').filter(o => o.status === 'delivered').length), '', '')}</div>` : '',
      cols: [['Customer', r => esc(r.customer)], ['Value', amt], ['Status', r => chip(L.sales_order[r.status] || r.status, r.status === 'cancelled' ? '' : r.status === 'invoiced' ? 'good' : '')], ['Deliver by', r => esc(dueText(r.deliver_by, ['delivered', 'invoiced', 'cancelled'].includes(r.status))), 'hide-s'], ['Number', r => esc(r.number || ''), 'hide-s']] });
  };
  PAGES['purchase-orders'] = () => {
    const open = all('purchase_order').filter(o => ['draft', 'sent'].includes(o.status));
    return listPage({ type: 'purchase_order', intro: 'Keep supplier orders in view. Record arrival and billing separately as they happen.', emptyText: 'No purchase orders yet.', add: 'Add purchase order', rows: all('purchase_order').sort(byDate('date')),
      tiles: all('purchase_order').length ? `<div class="ws-tiles">${tile('Draft or sent orders', String(open.length))}${tile('Draft and sent value', money(sum(open, o => conv(o.amount, o, buyCur())), buyCur()))}${tile('Received, not billed', String(all('purchase_order').filter(o => o.status === 'received').length))}</div>` : '',
      cols: [['Supplier', r => esc(r.supplier)], ['Value', amt], ['Status', r => chip(L.purchase_order[r.status] || r.status, r.status === 'billed' ? 'good' : '')], ['Expected', r => esc(dueText(r.expected, ['received', 'billed', 'cancelled'].includes(r.status))), 'hide-s'], ['PO number', r => esc(r.number || ''), 'hide-s']] });
  };
  PAGES.receipts = () => {
    const [from, to] = periodRange('this_month'), month = all('receipt').filter(r => r.date >= from && r.date <= to);
    return moneyTabs() + listPage({ type: 'receipt', intro: 'Keep received payments in view. Log receipts here; update invoice status separately after full payment.', emptyText: 'No payments recorded yet.', add: 'Add payment received', rows: all('receipt').sort(byDate('date')),
      tiles: all('receipt').length ? `<div class="ws-tiles">${tile('Received this month', money(sum(month)), `${month.length} payment${month.length === 1 ? '' : 's'}`, 'good')}${tile('Customers still owe', money(sum(all('invoice').filter(invOpen))), '', '', '#money-in')}</div>` : '',
      cols: [['Date', r => esc(fmtDate(r.date))], ['From', r => esc(r.customer)], ['Amount', amt], ['How', r => esc(L.method[r.method] || ''), 'hide-s'], ['Invoice', r => esc(r.invoice_number || ''), 'hide-s']] });
  };
  PAGES.products = () => {
    const low = all('product').filter(p => p.status !== 'paused' && p.stock != null && p.reorder_at != null && Number(p.stock) <= Number(p.reorder_at));
    const value = all('product').reduce((a, p) => a + (Number(p.stock) || 0) * (Number(p.cost) || 0), 0);
    return listPage({ type: 'product', intro: 'Keep product prices and recorded stock together. Quantities are manual snapshots; orders do not update them.', emptyText: 'Add a product, or ask BaseLattice to review a price list.', add: 'Add product', rows: all('product').sort((a, b) => a.name.localeCompare(b.name)),
      tiles: all('product').length ? `<div class="ws-tiles">${tile('Products', String(all('product').length))}${tile('Low on stock', String(low.length), low.slice(0, 2).map(p => esc(p.name)).join(', '), low.length ? 'warn' : '')}${staff() ? '' : tile('Recorded stock value', money(value))}</div>` : '',
      cols: [['Product', r => `${esc(r.name)}${r.sku ? `<br><span class="ws-small">${esc(r.sku)}</span>` : ''}`], ['Price', r => (r.price != null ? money(r.price) : '–')], ['Margin', r => (r.price != null && r.cost != null && Number(r.price) ? `${Math.round((r.price - r.cost) / r.price * 100)}%` : '–'), 'hide-s'], ['In stock', r => (r.stock != null ? `${Number(r.stock).toLocaleString('en-GB')} ${esc(r.unit || '')}${low.includes(r) ? ' ' + chip('Reorder', 'warn') : ''}` : '–')]] });
  };
  /* ---------- the module journey: Pilot → requirements → preparing → ready → live ---------- */
  const J = () => S.journey?.journey || { stage: 'live', legacy: true };
  const STAGE_TEXT = {
    pilot: ['Pilot', 'Next, BaseLattice asks you about how your business runs and suggests a setup that fits. Nothing is set up until you check it and send it.', ''],
    submitted: ['Requirements sent', 'Thank you for the details. We’ll review your setup and send you an estimated timeline. Keep talking with BaseLattice about your day-to-day work in the meantime.', 'Keep talking with BaseLattice'],
    preparing: ['Preparing your modules', 'We’re preparing your modules. Keep using BaseLattice for your day-to-day work, ideas and plans.', 'Keep talking with BaseLattice'],
    ready: ['Your modules are ready', 'Your agreed modules are ready. Start using them to bring in your full business files and check the numbers with us.', ''],
  };
  function journeyBanner() {
    const j = J();
    // B07: a new workspace has no plan steps after the interview, so it never offers "Start the interview" again.
    if (coreOnly() || j.legacy || j.stage === 'live' || !STAGE_TEXT[j.stage]) return '';
    const iv = S.journey?.interview?.status || 'new';
    // Before sending, the words follow the interview: "Rodo interviews you" is wrong once it is done.
    const [title, text] = j.stage === 'pilot' && iv === 'review' ? ['Pilot', 'You finished the interview with BaseLattice. Check what it noted, then send it to the team for anything BaseLattice cannot build itself.']
      : j.stage === 'pilot' && iv === 'asking' ? ['Pilot', 'You started the interview with BaseLattice. Carry on when you have a few minutes; what you said so far is kept.'] : STAGE_TEXT[j.stage];
    const go = j.stage === 'pilot' ? `<a class="ws-btn primary" href="#interview">${iv === 'new' ? 'Start the interview' : iv === 'review' ? 'Check what we noted' : 'Carry on the interview'}</a>` : `<a class="ws-btn${j.stage === 'ready' ? ' primary' : ''}" href="#setup">${j.stage === 'ready' ? 'Start using them' : 'Track progress'}</a>`;
    return `<aside class="ws-journey-bar" data-stage="${esc(j.stage)}"><div><p class="ws-eyebrow">${esc(j.stage === 'pilot' ? 'Your system' : title)}${j.estimateReadyBy && j.stage !== 'ready' ? ` · estimated ready by ${esc(fmtDate(j.estimateReadyBy))}` : ''}</p><p>${esc(text)}</p></div>${go}</aside>`;
  }
  const CR_STATUS = { recorded: ['Recorded', ''], reviewing: ['Being reviewed', 'warn'], accepted: ['Accepted', 'good'], declined: ['Not planned', ''], live: ['Live', 'good'] };
  /* Check one by one: long setups are read as one card at a time with a short line of thanks as the
     owner goes, instead of one long list. Removing works as on the list; nothing else changes. */
  let reqCheck = null;
  function reqCheer(done, total) {
    if (done === 0) return `Let’s read these together, one at a time. ${total} to check.`;
    if (total - done === 1) return 'Last one. Nearly there.';
    if (done === Math.ceil(total / 2)) return 'Halfway there. Thank you for your patience. This is what makes the setup right for your business.';
    if (done === 1) return 'Good start. We’ll get this right together.';
    if (total >= 10 && done % 5 === 0) return `${done} checked. You’re doing great, keep going.`;
    return '';
  }
  function reqCheckView(groups) {
    const items = groups.flatMap(g => g.items.map(i => ({ ...i, group: g.label })));
    const total = items.length, at = Math.min(reqCheck.at, total), bar = `<div class="rq-prog" role="progressbar" aria-label="Setup items checked" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${at}"><i style="width:${total ? Math.round(at / total * 100) : 100}%"></i></div>`;
    if (at >= total) return `<div class="rq-deck done">${bar}<p class="rq-cheer">All ${total} checked${reqCheck.removed ? `, ${reqCheck.removed} removed` : ''}. Thank you for your patience. We worked this out together, and it’s ready for the team.</p>
      <div class="ws-row"><button type="button" class="ws-btn ghost" data-req-check="list">See the full list</button><button type="button" class="ws-btn primary" data-journey="submit" ${total ? '' : 'disabled'}>Send my requirements</button></div><p class="ws-small" role="status" id="journey-status"></p></div>`;
    const i = items[at], line = reqCheer(at, total);
    return `<div class="rq-deck">${bar}${line ? `<p class="rq-cheer">${esc(line)}</p>` : ''}
      <div class="rq-card"><p class="rq-k"><span>${esc(i.group)}</span><span>${at + 1} of ${total}</span></p><h4>${esc(i.title)}</h4>${i.details ? `<p class="rq-d">${esc(i.details)}</p>` : ''}
        <p class="rq-q">Is this right for your business?</p>
        <div class="rq-btns"><button type="button" class="ws-btn ghost" data-req-remove="${esc(i.id)}">Remove</button><button type="button" class="ws-btn primary" data-req-check="next">Looks right</button></div>
        <div class="ws-row">${at ? '<button type="button" class="ws-link" data-req-check="back">Back</button>' : ''}<button type="button" class="ws-link" data-req-check="list">See the full list</button></div></div></div>`;
  }
  PAGES.setup = () => {
    const d = S.journey;
    if (!d) return lede('Your setup could not load. Reload to try again.');
    const j = J(), at = d.stages.findIndex(x => x.key === j.stage);
    const tracker = j.legacy ? '' : `<ol class="ws-journey-steps">${d.stages.map((x, i) => `<li class="${i < at ? 'done' : i === at ? 'now' : ''}"><span>${i < at ? '✓' : i + 1}</span>${esc(x.label)}</li>`).join('')}</ol>`;
    const [, stageText, rodoLabel] = STAGE_TEXT[j.stage] || ['', '', ''];
    const groups = d.requirements.groups;
    const editable = j.stage === 'pilot';
    const summary = `<section class="ws-card"><div class="ws-card-head"><h3>${editable ? 'Your proposed setup' : 'Your agreed setup'}</h3>${chip(`${d.requirements.total} item${d.requirements.total === 1 ? '' : 's'}`)}</div>
      <p class="ws-small">${editable ? 'BaseLattice suggests modules, reports and questions from your files and your answers. Only items you added are here. Review, remove anything that is not right, then send it.' : 'What you sent us. To change it now, ask for a change below.'}</p>
      ${editable && reqCheck ? reqCheckView(groups) : `${editable && d.requirements.total > 1 ? `<div class="ws-row"><button type="button" class="ws-btn primary" data-req-check="start">Check one by one</button><span class="ws-small">Easier than reading the whole list.</span></div>` : ''}${groups.map(g => `<div class="ws-req-group"><p class="ws-mod-h">${esc(g.label)}</p>${g.items.length ? `<ul class="ws-req-list">${g.items.map(i => `<li><div><strong>${esc(i.title)}</strong>${i.details ? `<small>${esc(i.details)}</small>` : ''}</div>${editable ? `<button type="button" class="ws-btn small ghost" data-req-remove="${esc(i.id)}">Remove</button>` : ''}</li>`).join('')}</ul>` : `<p class="ws-muted ws-small">${g.kind === 'open_question' ? 'Nothing open.' : editable ? 'Not covered yet. BaseLattice will ask about this.' : 'None.'}</p>`}</div>`).join('')}`}
      ${editable && d.requirements.proposed ? `<p class="ws-small">${d.requirements.proposed} more noted in the interview, waiting for your check. <a href="#interview">Check them</a>.</p>` : ''}
      ${editable && !reqCheck ? `<div class="ws-row"><a class="ws-btn" href="#interview">${S.journey?.interview?.status === 'new' ? 'Start the interview' : 'Back to the interview'}</a><button type="button" class="ws-btn primary" data-journey="submit" ${d.requirements.total ? '' : 'disabled'}>Send my requirements</button></div><p class="ws-small" role="status" id="journey-status"></p>` : ''}</section>`;
    const ready = j.stage === 'ready' ? `<section class="ws-card ws-journey-ready"><h3>Your modules are ready</h3><p>Starting them begins your three free months. Next: upload your full business files, check the imported figures with us before relying on reports, and invite your team.</p><div class="ws-row"><button type="button" class="ws-btn primary" data-journey="start">Start using my modules</button></div><p class="ws-small" role="status" id="journey-status"></p></section>` : '';
    const offer = j.freeUntil ? `<section class="ws-card"><p class="ws-eyebrow">Your offer</p><h3>Free until ${esc(fmtDate(j.freeUntil))}</h3><p class="ws-small">Started ${esc(fmtDate(j.activatedAt))} when your modules went live.</p></section>` : '';
    const u = d.usage;
    const usage = u ? `<section class="ws-card"><p class="ws-eyebrow">BaseLattice this month</p><h3>${u.granted ? Math.round(100 - Math.min(100, u.left / u.granted * 100)) : 0}% of this month’s AI used</h3><p class="ws-small">Messages and files use it, and it starts again on the 1st of each month. Your lists, stock and reports keep working if it runs out.</p></section>` : '';
    const crs = d.changeRequests;
    const changes = j.stage === 'pilot' ? '' : `<section class="ws-card"><div class="ws-card-head"><h3>Change requests</h3>${chip(String(crs.length))}</div>
      <p class="ws-small">Something your modules don’t do yet? Tell us. We review what’s needed and come back with a timeline and any effect on your credits before anything is built.</p>
      ${crs.length ? `<ul class="ws-req-list">${crs.map(c => { const [l, tone] = CR_STATUS[c.status] || [c.status, '']; return `<li><div><strong>${esc(c.title)}</strong><small>${esc([c.kind === 'limit' ? 'Usage limit' : 'Feature', c.estimate && `Estimate: ${c.estimate}`, c.credit_impact && `Credits: ${c.credit_impact}`].filter(Boolean).join(' · '))}</small></div>${chip(l, tone)}</li>`; }).join('')}</ul>` : ''}
      <form class="ws-form" id="cr-form"><div class="ws-f"><label for="cr-title">What do you need?</label><input id="cr-title" name="title" maxlength="200" required placeholder="For example: scan barcodes when stock arrives"></div><div class="ws-f"><label for="cr-details">Details <span class="opt">(optional)</span></label><textarea id="cr-details" name="details" maxlength="2000" rows="2"></textarea></div><div class="ws-row"><button class="ws-btn" type="submit">Send request</button></div><p class="ws-small" role="status" id="cr-status"></p></form></section>`;
    return (j.legacy ? lede('Your modules are live. Ask for changes here, and see how much BaseLattice you have left this month.') : lede(esc(stageText || 'Your modules are live.'))) + tracker +
      (rodoLabel ? `<div class="ws-now-actions"><a class="ws-btn ghost" href="#rodo">${esc(rodoLabel)}</a></div>` : '') +
      ready + (j.legacy ? '' : summary) + changes + offer + usage;
  };
  after.setup = main => {
    const status = (id, text) => { const el = main.querySelector(id); if (el) el.textContent = text; };
    const refresh = async () => { S.journey = await call('/api/ws/journey'); };
    main.querySelectorAll('[data-req-check]').forEach(b => b.addEventListener('click', () => {
      const k = b.dataset.reqCheck;
      if (k === 'start') reqCheck = { at: 0, removed: 0 };
      else if (k === 'list') reqCheck = null;
      else if (k === 'next') reqCheck.at++;
      else if (k === 'back') reqCheck.at = Math.max(0, reqCheck.at - 1);
      draw(); main.querySelector('.rq-card [data-req-check=next], .rq-deck.done [data-journey=submit], [data-req-check=start]')?.focus({ preventScroll: true });
    }));
    main.querySelectorAll('[data-req-remove]').forEach(b => b.addEventListener('click', async () => {
      b.disabled = true;
      try { upsert((await call(`/api/ws/r/requirement/${encodeURIComponent(b.dataset.reqRemove)}`, { status: 'removed' })).record); if (reqCheck) reqCheck.removed++; await refresh(); draw(); }
      catch (x) { if (!x.quiet) ctx.toast(x.message); b.disabled = false; }
    }));
    main.querySelector('[data-journey="submit"]')?.addEventListener('click', async e => {
      e.target.disabled = true; status('#journey-status', 'Sending…');
      try { S.journey = await call('/api/ws/journey/submit', {}); reqCheck = null; draw(); ctx.toast('Thank you. We’ll review your setup and let you know when your modules are ready.'); }
      catch (x) { if (!x.quiet) status('#journey-status', x.message); e.target.disabled = false; }
    });
    main.querySelector('[data-journey="start"]')?.addEventListener('click', async e => {
      e.target.disabled = true;
      try { S.journey = await call('/api/ws/journey/start', {}); draw(); ctx.toast('Your modules are live. Your three free months start today.'); }
      catch (x) { if (!x.quiet) status('#journey-status', x.message); e.target.disabled = false; }
    });
    main.querySelector('#cr-form')?.addEventListener('submit', async e => {
      e.preventDefault();
      const f = new FormData(e.target), btn = e.target.querySelector('button');
      btn.disabled = true;
      try { upsert((await call('/api/ws/r/change_request', { title: String(f.get('title') || '').trim(), details: String(f.get('details') || '').trim() })).record); await refresh(); draw(); ctx.toast('We’ve recorded your request. We’ll review what’s needed and come back with a timeline and any effect on your credits.'); }
      catch (x) { if (!x.quiet) status('#cr-status', x.message); btn.disabled = false; }
    });
  };

  /* Your system: Rodo's requirements interview (requirements.js). */
  const interviewApi = () => ({ call, draw, upsert, toast: m => ctx.toast(m), avatar: size => (window.Voice ? Voice.avatar(size, 'idle') : ''), readFile: f => window.BLAssistant.readAttachment(f, { pdf: true }), refreshJourney: async () => { S.journey = await call('/api/ws/journey'); } });
  // Modules Rodo designed for this business (made.js): drawn from his design, with its own wording.
  const madeApi = () => ({ call, draw, owner: () => !staff(), upsert, remove: id => { S.records = S.records.filter(r => r.id !== id); }, records: () => S.records, profile: () => S.profile, toast: m => ctx.toast(m), avatar: size => (window.Voice ? Voice.avatar(size, 'idle') : ''), money: (v, currency) => money(v, currency), date: (v, long) => (long ? new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(`${v}T12:00:00`)) : fmtDate(v)) });
  PAGES.made = () => { const html = window.BLMade ? BLMade.page(madeApi()) : lede('This page could not load. Reload the page.'); const t = root.querySelector('#ws-title'); if (t && window.BLMade) t.textContent = BLMade.title(); return html; };
  after.made = main => window.BLMade?.after(main, madeApi());
  const deliveryApi = () => ({ call, draw, avatar: size => (window.Voice ? Voice.avatar(size, 'idle') : ''), profile: () => S.profile, toast: m => ctx.toast(m), money: v => money(v), readFile: f => window.BLAssistant.readAttachment(f, { pdf: false }) });
  PAGES.delivery = () => window.BLDelivery ? BLDelivery.page(deliveryApi()) : lede('This page could not load. Reload the page.');
  after.delivery = main => window.BLDelivery?.after(main, deliveryApi());
  PAGES.interview = () => window.BLInterview ? BLInterview.page(interviewApi()) : lede('The interview could not load. Reload the page.');
  after.interview = main => window.BLInterview?.after(main, interviewApi());

  PAGES.modules = () => {
    const q = (ui.listQ.modules || '').toLowerCase();
    const count = t => t ? all(t).length : null;
    // Built-in business screens show only when their module is on; Rodo's own modules come first (made.js).
    // Only the screens that are on (21 Dec 2026): greyed "Switch on" and "Request" tiles made Modules hard to read.
    // Anything else, the owner asks Rodo for and he makes it as a module.
    const mine = MODULE_GROUPS.map(([g, items]) => [g, items.filter(([k]) => staffMay(k) && builtInOn(k))]);
    const groups = mine.map(([g, items]) => [g, items.filter(([, l]) => !q || l.toLowerCase().includes(q) || g.toLowerCase().includes(q))]).filter(([, items]) => items.length);
    // B59: the search sits on top, and only once there are enough modules to need it (8 or more), or while it holds a word.
    const find = q || mine.reduce((n, [, items]) => n + items.length, 0) + (window.BLMade?.count?.() || 0) >= 8;
    const made = window.BLMade ? BLMade.launcher(madeApi(), find ? q : '', { create: false, cannot: !coreOnly() }) : '';
    // Modern look (25 Dec 2026): Create a module and the search sit in the page head, beside the title.
    const create = window.BLMade && !staff() ? `<button type="button" class="ws-magic ws-page-create" data-mf-create data-head-act title="Tell BaseLattice what to keep or track. It makes it in 1 to 3 minutes.">${icon('M12 5v14M5 12h14', 18)}<span>Create a module</span></button>` : '';
    const built = groups.map(([g, items]) => `<section class="ws-mod-group"><p class="ws-mod-h">${esc(g)}</p><div class="ws-mod-grid">${items.map(([k, l, t]) => { if (k === 'attention') return attentionTile(); const n = count(t); return `<a class="ws-mod-tile" href="#${k}"><span class="ws-mod-ic">${icon(iconOf(k), 22)}</span><span class="ws-mod-txt"><strong>${esc(l)}</strong><small>${n == null ? 'Open' : n === 0 ? (staff() && k === 'tasks' ? 'No tasks for you' : 'Nothing yet') : k === 'tasks' ? `${n.toLocaleString('en-GB')} task${n === 1 ? '' : 's'}` : `${n.toLocaleString('en-GB')} record${n === 1 ? '' : 's'}`}</small></span></a>`; }).join('')}</div></section>`).join('');
    // No line of text on top (23 Dec 2026: "make it minimal"): the tiles say it.
    return journeyBanner() + create + (find ? listSearch('modules', 'Find a module', ' data-head-act') : '') +
      made + (built || (q && !made ? '<p class="ws-muted">No module matches your search.</p>' : '')) + (q ? '' : requestsHere());
  };
  /* Being set up (S05, UX review, 25 Dec 2026; first "Requests for the team", 23 Dec 2026): what
     Rodo can't make himself (a WhatsApp link, a connection to another system) is set up behind the scenes. The owner
     only ever deals with Rodo, so the list says Setting up, then Ready, and Rodo tells them in the chat. What Rodo
     can't build from the interview is folded away here too, so the top of Modules stays the modules. New workspaces
     have no Setup page; older ones keep Setup & requests. */
  const SETUP_WORD = { recorded: ['Setting up', 'warn'], reviewing: ['Setting up', 'warn'], accepted: ['Setting up', 'warn'], live: ['Ready', 'good'], declined: ['Not planned', ''] };
  function requestsHere() {
    if (staff() || !coreOnly()) return '';
    const crs = S.journey?.changeRequests || [], cannot = window.BLMade?.cannot?.() || [];
    if (!crs.length && !cannot.length) return '';
    const list = crs.length ? `<ul class="ws-req-list">${crs.map(c => { const [l, tone] = SETUP_WORD[c.status] || ['Setting up', 'warn']; return `<li><div><strong>${esc(c.title)}</strong><small>${esc([c.kind === 'limit' && 'Usage limit', c.created_at && `Asked ${fmtDate(String(c.created_at).slice(0, 10))}`, c.estimate && `Estimate: ${c.estimate}`, c.credit_impact && `Credits: ${c.credit_impact}`].filter(Boolean).join(' · '))}</small></div>${chip(l, tone)}</li>`; }).join('')}</ul>` : '';
    const later = cannot.length ? `<details class="mf-cannot"><summary>Not set up yet (${cannot.length})</summary><p class="ws-small">From your interview. Ask BaseLattice in the chat when you need one of these.</p><ul>${cannot.map(c => `<li><b>${esc(c.need)}</b><small>${esc(c.why)}</small></li>`).join('')}</ul></details>` : '';
    return `<section class="ws-mod-group ws-mod-reqs" id="requests"><p class="ws-mod-h">Being set up</p>
      ${crs.length ? '<p class="ws-small">BaseLattice tells you in the chat when it’s ready.</p>' : ''}${list}${later}</section>`;
  }
  // "See it in Modules" in Rodo's chat opens #modules?requests and lands on the list.
  after.modules = main => { if (/[?&]requests\b/.test(location.hash)) setTimeout(() => main.querySelector('#requests')?.scrollIntoView({ block: 'start' }), 0); };
  PAGES.categories = () => {
    const prods = all('product');
    const names = [...new Set([...all('category').map(c => c.name), ...prods.map(p => p.category)].filter(Boolean))];
    const rows = all('category').sort((a, b) => a.name.localeCompare(b.name));
    const uncat = prods.filter(p => !p.category).length;
    return listPage({ type: 'category', intro: 'Group products into categories so stock, prices and reports are easier to read.', emptyText: 'No categories yet.', add: 'Add category', rows,
      tiles: `<div class="ws-tiles">${tile('Categories', String(names.length))}${tile('Products', String(prods.length))}${tile('Without a category', String(uncat), '', uncat ? 'warn' : '')}</div>`,
      cols: [['Category', r => `<strong>${esc(r.name)}</strong>`], ['Products', r => String(prods.filter(p => p.category === r.name).length)], ['Notes', r => esc(r.notes || ''), 'hide-s']] });
  };
  PAGES.contracts = () => {
    const soon = addDays(today(), 45);
    const due = all('contract').filter(c => c.status === 'active' && ((c.renew_by && c.renew_by <= soon) || (c.end && c.end <= soon)));
    return listPage({ type: 'contract', intro: 'Keep agreed terms and renewal dates in view. Customer and supplier agreements are recorded here.', emptyText: 'No contracts yet.', add: 'Add contract', rows: all('contract').sort((a, b) => String(a.end || '9').localeCompare(String(b.end || '9'))),
      tiles: all('contract').length ? `<div class="ws-tiles">${tile('Active', String(all('contract').filter(c => c.status === 'active').length))}${tile('Decide in the next 45 days', String(due.length), due.slice(0, 2).map(c => esc(c.title)).join(', '), due.length ? 'warn' : '')}${tile('Active contract value', money(sum(all('contract').filter(c => c.status === 'active'), c => c.value)))}</div>` : '',
      cols: [['Contract', r => esc(r.title)], ['With', r => `${esc(r.party)}<br><span class="ws-small">${esc(L.side[r.side] || '')}</span>`], ['Value', r => (r.value != null ? money(r.value) : '–'), 'hide-s'], ['Ends', r => (r.end ? esc(fmtDate(r.end)) : '–') + (due.includes(r) ? ' ' + chip('Decide soon', 'warn') : '')], ['Status', r => chip(L.contract[r.status] || r.status, r.status === 'active' ? 'good' : ''), 'hide-s']] });
  };
  PAGES.reminders = () => {
    const rs = all('reminder').sort((a, b) => String(a.at).localeCompare(String(b.at)));
    const open = rs.filter(r => r.status !== 'done'), done = rs.filter(r => r.status === 'done').reverse().slice(0, 20);
    const perm = 'Notification' in window ? Notification.permission : 'unsupported';
    const row = r => `<li class="ws-rem ${r.status === 'done' ? 'done' : r.at < nowLocal() ? 'due' : ''}"><button type="button" class="ws-rem-check" data-rem-done="${r.id}" aria-label="${r.status === 'done' ? 'Done' : `Mark “${esc(r.title)}” done`}" ${r.status === 'done' ? 'disabled' : ''}></button><button type="button" class="ws-rem-t" data-edit="${r.id}"><b>${esc(r.title)}</b><span>${esc(fmtWhen(r.at))}${r.status !== 'done' && r.at < nowLocal() ? ' · due' : ''}</span></button></li>`;
    return lede(`Keep your next step in mind. Add a reminder here or ask BaseLattice. Reminders run while this workspace is open${perm === 'granted' ? ', and as a notification on this device' : ''}.`)
      + `<div class="ws-tools">${perm === 'default' ? '<button type="button" class="ws-btn ghost" data-act="notify">Allow notifications on this device</button>' : ''}<span class="sp"></span><button type="button" class="ws-btn ghost" data-ai="open">Ask BaseLattice</button><button type="button" class="ws-btn primary" data-new="reminder" data-preset='${esc(JSON.stringify({ at: `${addDays(today(), 1)}T09:00` }))}'>Add reminder</button></div>`
      + (open.length ? `<ul class="ws-rems">${open.map(row).join('')}</ul>` : '<div class="ws-empty"><p>Add a reminder, or tell BaseLattice what you need to remember.</p></div>')
      + (done.length ? `<h3 class="ws-h3">Done</h3><ul class="ws-rems">${done.map(row).join('')}</ul>` : '');
  };
  /* Reminders appear while the workspace is open. Device notifications require permission and omit private text. */
  let remTimer = null;
  function watchReminders() {
    clearInterval(remTimer);
    const key = `bl_rem_fired_${ctx.pilot.id}`;
    const check = () => {
      if (!S?.records) return;
      let fired; try { fired = new Set(JSON.parse(localStorage.getItem(key) || '[]')); } catch { fired = new Set(); }
      const now = nowLocal();
      const due = all('reminder').filter(r => r.status !== 'done' && r.at && r.at <= now && !fired.has(`${r.id}@${r.at}`));
      for (const r of due) {
        fired.add(`${r.id}@${r.at}`);
        // Only alert for reminders that came due in the last 12 hours; older ones simply show as due.
        if (Date.parse(r.at) < Date.now() - 12 * 3600e3) continue;
        ctx.toast(`Reminder: ${r.title}`);
        try { if ('Notification' in window && Notification.permission === 'granted') new Notification('A BaseLattice reminder is due', { body: 'Open your workspace to see the details.', tag: r.id }); } catch { /* some browsers only allow this from a service worker */ }
        // Quiet by default. The visible status and optional device notification carry the reminder.
      }
      try { localStorage.setItem(key, JSON.stringify([...fired].slice(-200))); } catch { /* private mode */ }
      if (due.length && ['now', 'home', 'reminders'].includes(route)) draw();
    };
    check();
    remTimer = setInterval(check, 20000);
  }

  /* After setup: offer to move existing projects and tasks in. Asked once; the request reaches our team by email and in admin. */
  // Ask once for a password in a popup, not a card that fills the home page. "Remind me later" saves a reminder
  // for tomorrow morning and the popup stays away until then.
  const PW_LATER = () => `bl-pw-later-${S.login?.url || ''}`;
  function offerPassword(asked = false) {
    const L = S.login;
    if (!L || L.hasPassword || root.querySelector('.ws-pw')) return;
    const sheet = root.querySelector('#ws-sheet');
    if (!sheet || !sheet.hidden) return;
    try { if (!asked && Number(localStorage.getItem(PW_LATER())) > Date.now()) return; } catch { /* storage blocked: ask */ }
    const addr = esc(L.url.replace(/^https?:\/\//, ''));
    sheet.innerHTML = `<div class="ws-scrim"></div><form class="ws-sheet ws-move ws-pw" role="dialog" aria-modal="true" aria-labelledby="ws-pw-h" novalidate>
      <div class="ws-sheet-body ws-move-body">
        <h2 id="ws-pw-h">Choose a password</h2>
        <p class="ws-muted">Sign in any time without waiting for an email link. Your workspace address:</p><p class="ws-addr">${addr}</p>
        <div class="ws-f"><label for="pwm-email">Email</label><input id="pwm-email" name="email" type="email" maxlength="200" autocomplete="username" value="${esc(L.email || '')}" ${L.emailLocked ? 'readonly' : 'required'}></div>
        <div class="ws-f"><label for="pwm-new">Password</label><input id="pwm-new" name="password" type="password" minlength="10" maxlength="200" autocomplete="new-password" required aria-describedby="pwm-hint"><small class="ws-small" id="pwm-hint">At least 10 characters. A short phrase is easy to remember.</small></div>
        <p class="ws-err" role="alert" hidden></p>
      </div>
      <footer><button type="button" class="ws-btn ghost" data-pw="later">Remind me later</button><span class="sp"></span><button type="submit" class="ws-btn primary">Save password</button></footer></form>`;
    sheet.hidden = false;
    const form = sheet.querySelector('form'), err = form.querySelector('.ws-err');
    let busy = false;
    const close = () => { scope.release(); sheet.hidden = true; sheet.innerHTML = ''; };
    const later = async () => {
      if (busy) return; busy = true; close();
      const at = new Date(); at.setDate(at.getDate() + 1); at.setHours(9, 0, 0, 0);
      try { localStorage.setItem(PW_LATER(), String(at.getTime())); } catch { /* fine */ }
      const when = `${iso(at)}T09:00`;
      try {
        const res = await call('/api/ws/r/reminder', { title: 'Choose a password for your workspace', at: when, status: 'open', notes: 'Settings → Sign in. Then you can sign in without an email link.' });
        upsert(res.record); draw(); ctx.toast('Reminder set for tomorrow at 9:00.');
      } catch (x) { if (!x.quiet) ctx.toast('Okay. You can set a password any time in Settings.'); }
      window.blLog?.('password_offer', { l: 'later' });
    };
    const scope = modal(sheet, { initial: () => form.querySelector(L.emailLocked || L.email ? '#pwm-new' : '#pwm-email'), dismiss: () => { if (!busy) close(); } });
    form.querySelector('[data-pw=later]').addEventListener('click', later);
    form.addEventListener('submit', async e => {
      e.preventDefault(); if (busy) return;
      const body = { password: form.password.value }; if (!L.emailLocked) body.email = form.email.value.trim();
      if (!L.emailLocked && !form.email.validity.valid) { err.textContent = 'Enter a valid email address.'; err.hidden = false; form.email.focus(); return; }
      if (body.password.length < 10) { err.textContent = 'Use a password of at least 10 characters.'; err.hidden = false; form.password.focus(); return; }
      busy = true; const b = form.querySelector('[type=submit]'); b.disabled = true; b.textContent = 'Saving…';
      try {
        S.login = (await call('/api/pilot/password', body)).login; close(); draw();
        window.blLog?.('pilot_password_set'); ctx.toast('Password saved. Sign in at ' + S.login.url.replace(/^https?:\/\//, ''));
      } catch (x) { busy = false; b.disabled = false; b.textContent = 'Save password'; if (!x.quiet) { err.textContent = x.message; err.hidden = false; } }
    });
  }

  function offerMove() {
    if (S.profile.moveOffered || (S.imports || []).length || root.querySelector('.ws-move')) return offerPassword();
    const sheet = root.querySelector('#ws-sheet');
    if (!sheet || !sheet.hidden) return;
    sheet.innerHTML = `<div class="ws-scrim"></div><form class="ws-sheet ws-move" role="dialog" aria-modal="true" aria-labelledby="ws-move-h" novalidate>
      <div class="ws-sheet-body ws-move-body">
        <h2 id="ws-move-h">Your workspace is ready</h2>
        <p class="ws-muted">Bring your existing work with you. Tell us where your records are to request import help. Or attach a spreadsheet or photo to ${window.Voice ? Voice.NAME : 'the assistant'} and review the records it suggests.</p>
        <div class="ws-f"><label for="mv-sys">Where are they now?</label><input id="mv-sys" name="systems" maxlength="300" placeholder="For example Excel, Trello, WhatsApp or paper"></div>
        <div class="ws-f"><label for="mv-size">Roughly how many?</label><select id="mv-size" name="size"><option value="">Not sure</option><option>Under 100</option><option>100 to 1,000</option><option>1,000 to 10,000</option><option>More than 10,000</option></select></div>
        <p class="ws-err" role="alert" hidden></p>
      </div>
      <footer><button type="button" class="ws-btn ghost" data-move="no">Not now</button><span class="sp"></span><button type="submit" class="ws-btn primary">Request import help</button></footer></form>`;
    sheet.hidden = false;
    const form = sheet.querySelector('form'), err = form.querySelector('.ws-err');
    let sending = false;
    const close = () => { scope.release(); sheet.hidden = true; sheet.innerHTML = ''; setTimeout(offerPassword, 900); };
    const done = async () => { try { S.profile = (await call('/api/ws/profile', { moveOffered: true })).profile; } catch { /* ask again next time */ } };
    const scope = modal(sheet, { initial: () => form.querySelector('#mv-sys'), dismiss: () => { if (!sending) { close(); done(); } } });
    form.querySelector('[data-move=no]').addEventListener('click', () => { if (sending) return; close(); done(); window.blLog?.('move_offer', { l: 'no' }); });
    form.addEventListener('submit', async e => {
      e.preventDefault(); if (sending) return;
      const systems = form.systems.value.trim();
      if (!systems) { err.textContent = 'Tell us where your projects and tasks are today.'; err.hidden = false; form.systems.focus(); return; }
      sending = true; const b = form.querySelector('[type=submit]'); b.disabled = true; b.textContent = 'Sending…';
      try {
        const sent = await call('/api/ws/import-request', { systems, what: 'All existing projects and tasks (offered after workspace setup)', size: form.size.value });
        S.imports = [{ id: sent.id, systems, what: 'All existing projects and tasks', status: 'new', created_at: new Date().toISOString() }, ...(S.imports || [])];
        await done(); close(); window.blLog?.('move_offer', { l: 'yes' });
        ctx.toast('Request received. We’ll review it and email you about next steps. No records have been imported.');
      } catch (x) { sending = false; b.disabled = false; b.textContent = 'Request import help'; if (!x.quiet) { err.textContent = x.message; err.hidden = false; } }
    });
  }

  PAGES.search = (raw = searchQ) => {
    const q = raw.toLowerCase(), searchQ = raw;
    const title = r => r.title || r.name || r.customer || r.supplier || r.party || r.category;
    const where = { member: 'Person or role', project: 'Project', task: 'Task', invoice: 'Customer invoice', bill: 'Supplier bill', entry: 'Other income or cost', risk: 'Risk', customer: 'Customer', supplier: 'Supplier', sales_order: 'Sales order', purchase_order: 'Purchase order', receipt: 'Payment received', product: 'Product', contract: 'Contract', reminder: 'Reminder' };
    // B122 (QC 25 Dec): only what says what it is and has a title; Rodo's cards and other kept items showed "undefined".
    const hits = S.records.filter(r => where[r.type] && String(title(r) || '').trim() && matchQ(r, q)).slice(0, 60);
    // Also Rodo's chats (as ChatGPT's search) and, in any workspace, the records of Rodo's modules (24 Dec 2026).
    const chats = staff() ? [] : (window.BLAssistant?.chats?.() || []).filter(c => String(c.title || '').toLowerCase().includes(q)).slice(0, 8);
    const made = window.BLMade?.find?.(raw, madeApi());
    const rows = chats.map(c => `<li><button type="button" data-ai="chat-open" data-id="${esc(c.id)}"><span class="ws-chip">Chat with BaseLattice</span><span class="t">${esc(c.title)}</span></button></li>`).join('')
      + (made || []).map(h => `<li><a href="${esc(h.href)}"><span class="ws-chip">${esc(h.where)}</span><span class="t">${esc(h.title)}</span></a></li>`).join('')
      + `${hits.map(r => `<li><button type="button" data-edit="${r.id}"><span class="ws-chip">${where[r.type]}</span><span class="t">${esc(title(r))}</span>${r.amount != null ? `<small>${money(r.amount, r.currency)}</small>` : ''}</button></li>`).join('')}`;
    return rows ? `<ul class="ws-results">${rows}</ul>${made === null ? '<p class="ws-muted">Looking in your modules…</p>' : ''}` : made === null ? '<p class="ws-muted" role="status">Looking in your modules…</p>' : `<p class="ws-muted">Nothing found for “${esc(searchQ)}”.</p>`;
  };

  /* ---------- forms ---------- */
  function fieldHtml(type, [key, label, kind, req, opts, hint], rec) {
    const v = rec?.[key] ?? DEFAULTS[type]?.[key] ?? '';
    const id = `f-${key}`, r = req ? 'required' : '';
    const lab = `<label for="${id}">${label}</label>`; // no "optional" tags, as in the iPhone app (B86)
    let input;
    if (kind === 'area') input = `<textarea id="${id}" name="${key}" rows="3" ${r}>${esc(v)}</textarea>`;
    else if (kind === 'select') input = `<select id="${id}" name="${key}">${Object.entries(opts).map(([k, l]) => `<option value="${k}" ${v === k ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
    else if (kind === 'project') input = `<select id="${id}" name="${key}"><option value="">None</option>${all('project').map(p => `<option value="${p.id}" ${v === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select>`;
    else if (kind === 'money') input = `<div class="ws-money"><span>${esc(rec?.currency || (['bill', 'purchase_order'].includes(type) ? buyCur() : S.profile.currency))}</span><input id="${id}" name="${key}" inputmode="decimal" value="${esc(v)}" ${r} pattern="[0-9.,\\-]*" autocomplete="off"></div>`;
    else if (kind === 'pricelist') input = `<select id="${id}" name="${key}"><option value="">Trade price</option>${all('price_list').map(l => `<option value="${esc(l.id)}" ${v === l.id ? 'selected' : ''}>${esc(l.name)}${Number(l.discount) ? ` (${Number(l.discount)}% off)` : ''}</option>`).join('')}</select>`;
    else if (kind === 'prodcat') input = `<input id="${id}" name="${key}" list="ws-prodcats" value="${esc(v)}" maxlength="80" autocomplete="off"><datalist id="ws-prodcats">${[...new Set([...all('category').map(c => c.name), ...all('product').map(p => p.category)].filter(Boolean))].map(c => `<option value="${esc(c)}">`).join('')}</datalist>`;
    else if (kind === 'age') input = `<select id="${id}" name="${key}"><option value="">Not set</option>${[...new Set(['0–2 years', '3–5 years', '6–8 years', '9–12 years', '12+ years', 'All ages', v].filter(Boolean))].map(a => `<option ${v === a ? 'selected' : ''}>${esc(a)}</option>`).join('')}</select>`;
    else if (kind === 'person') input = `<input id="${id}" name="${key}" list="ws-people" value="${esc(v)}" autocomplete="off">`;
    else if (kind === 'category') input = `<input id="${id}" name="${key}" list="ws-cats" value="${esc(v)}" ${r} autocomplete="off">`;
    else if (['customer', 'supplier', 'party'].includes(kind)) input = `<input id="${id}" name="${key}" list="ws-${kind}s" value="${esc(v)}" ${r} maxlength="160" autocomplete="off">`;
    else if (kind === 'number') input = `<input id="${id}" name="${key}" inputmode="decimal" value="${esc(v)}" ${r} pattern="[0-9.,\\-]*" autocomplete="off">`;
    else if (kind === 'datetime') input = `<input id="${id}" name="${key}" type="datetime-local" value="${esc(v)}" ${r}>`;
    else input = `<input id="${id}" name="${key}" type="${kind === 'date' ? 'date' : kind === 'email' ? 'email' : kind === 'tel' ? 'tel' : 'text'}" value="${esc(v)}" ${r} ${kind === 'email' ? 'autocomplete="off"' : ''}>`;
    return `<div class="ws-f ${kind === 'area' ? 'wide' : ''}">${lab}${input}${hint ? `<small>${hint}</small>` : ''}</div>`;
  }
  /* Payments on an invoice or bill. Inputs have no name, so the record form ignores them. */
  function paymentsHtml(type, rec) {
    if (!rec || !['invoice', 'bill'].includes(type)) return '';
    const left = bal(rec), list = [...(rec.payments || [])].sort((a, b) => b.date.localeCompare(a.date));
    const manual = rec.status === 'paid' && !list.length;
    return `<section class="ws-pay wide" aria-labelledby="ws-pay-h"><h3 id="ws-pay-h">Payments</h3>
      <p class="ws-small">${manual ? `Marked paid${rec.paid_on ? ` on ${esc(fmtDate(rec.paid_on))}` : ''}.` : `${money(paidSoFar(rec), rec.currency)} paid · <b>${money(left, rec.currency)} left</b>${rec.status === 'paid' ? ' · Paid in full' : ''}`}</p>
      ${list.length ? `<ul class="ws-pay-list">${list.map(p => `<li><span>${esc(fmtDate(p.date))}</span><span class="num">${p.kind === 'write_off' ? 'Written off ' : ''}${money(p.amount, rec.currency)}</span><small>${esc(p.kind === 'write_off' ? (p.note || 'Discount or fee') : [L.method?.[p.method] || p.method, p.note].filter(Boolean).join(' · '))}</small><button type="button" class="ws-link" data-pay-remove="${esc(p.id)}">Remove</button></li>`).join('')}</ul>` : ''}
      ${left > 0 && !manual ? `<div class="ws-pay-new"><div class="ws-f"><label for="pay-amt">Amount ${type === 'invoice' ? 'received' : 'paid'}</label><input id="pay-amt" inputmode="decimal" value="${left}" autocomplete="off"></div>
        <div class="ws-f"><label for="pay-date">Date</label><input id="pay-date" type="date" value="${today()}" max="${today()}"></div>
        <div class="ws-f"><label for="pay-method">How</label><select id="pay-method">${Object.entries(L.method || { bank: 'Bank transfer', cash: 'Cash', card: 'Card', cheque: 'Cheque', other: 'Other' }).map(([k, v]) => `<option value="${k}">${esc(v)}</option>`).join('')}</select></div>
        <div class="ws-f wide"><label for="pay-note">Note</label><input id="pay-note" maxlength="300" placeholder="For example: first instalment"></div>
        <label class="ws-row ws-check wide"><input type="checkbox" id="pay-writeoff"> Write off whatever is left after this payment (a discount or bank fee)</label>
        <div class="ws-row wide"><button type="button" class="ws-btn primary small" data-pay-save>Save payment</button><small class="ws-small">Only record money that has actually ${type === 'invoice' ? 'arrived' : 'left'}.</small></div></div>` : ''}
    </section>`;
  }
  function openForm(type, rec, preset = {}, opts = {}) {
    const sheet = root.querySelector('#ws-sheet');
    const people = [...new Set([...all('member').flatMap(m => [m.name, m.role]), ...all('task').map(t => t.assignee)].filter(Boolean))];
    const cats = [...new Set([...all('bill').map(b => b.category), ...all('entry').map(e => e.category), 'Salaries', 'Rent', 'Materials', 'Software', 'Marketing', 'Transport', 'Cash sale'].filter(Boolean))];
    const data = rec ? (type === 'member' && roleOnly(rec) ? { ...rec, name: '' } : rec) : { ...preset };
    // Staff (staff.js): on their own task only the status changes, and they delete only what their role may.
    const statusOnly = !!(staff() && rec && type === 'task' && !(staff().edit || []).includes('task'));
    const mayDelete = !staff() || type === 'reminder';
    sheet.innerHTML = `<div class="ws-scrim" data-close></div><form class="ws-sheet" role="dialog" aria-modal="true" aria-labelledby="ws-sheet-title" novalidate>
      <header><h2 id="ws-sheet-title">${rec ? 'Edit' : 'Add'} ${NAMES[type]}</h2><button type="button" class="ws-x" data-close aria-label="Close">${icon('M6 6l12 12M18 6L6 18')}</button></header>
      <div class="ws-sheet-body">${fieldsFor(type).map(f => fieldHtml(type, f, data)).join('')}
        ${type === 'invoice' && rec && wholesaleOn() && window.BLWholesale ? BLWholesale.invoiceExtra(rec) : ''}
        ${statusOnly ? '<p class="ws-small wide">You can change the status of your task. The owner changes the rest.</p>' : ''}<div class="ws-f wide ws-priv"${staff() ? ' hidden' : ''}><label class="ws-row ws-check"><input type="checkbox" name="ai_private" ${data.ai_private === true ? 'checked' : ''} aria-describedby="ws-priv-hint"> Keep private from BaseLattice (AI)</label><small id="ws-priv-hint">Stays in your workspace; not sent to our AI provider.${type === 'project' ? ' Its tasks are kept private too.' : type === 'member' ? ' Their name is hidden where other records mention them.' : ['customer', 'supplier'].includes(type) ? ' Its name is hidden where other records mention it.' : ''}</small></div>
        ${paymentsHtml(type, rec)}
        <p class="ws-err" role="alert" hidden></p></div>
      <datalist id="ws-people">${people.map(p => `<option value="${esc(p)}">`).join('')}</datalist><datalist id="ws-cats">${cats.map(c => `<option value="${esc(c)}">`).join('')}</datalist>
      ${[['customers', partyNames('customer')], ['suppliers', partyNames('supplier')], ['partys', [...partyNames('customer'), ...partyNames('supplier')]]].map(([k, list]) => `<datalist id="ws-${k}">${[...new Set(list)].map(n => `<option value="${esc(n)}">`).join('')}</datalist>`).join('')}
      <footer>${rec && mayDelete ? '<button type="button" class="ws-btn ghost danger" data-del>Delete</button>' : ''}<span class="sp"></span><button type="button" class="ws-btn ghost" data-close>Cancel</button><button type="submit" class="ws-btn primary">${rec ? 'Save' : 'Add'}</button></footer></form>`;
    sheet.hidden = false;
    const form = sheet.querySelector('form'), err = sheet.querySelector('.ws-err');
    const locked = el => statusOnly && el.name !== 'status' && el.tagName !== 'BUTTON';
    form.querySelectorAll('input,textarea,select').forEach(el => { if (locked(el)) el.disabled = true; });
    if (type === 'member' && rec && roleOnly(rec)) form.querySelector('[name=name]').placeholder = `Who is the ${rec.role.trim().toLowerCase()}? e.g. Aisha Khan`;
    const original = JSON.stringify([...new FormData(form)]);
    let saving = false;
    const dirty = () => JSON.stringify([...new FormData(form)]) !== original;
    const unload = e => { if (saving || dirty()) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', unload);
    const close = (restore = true) => {
      focusScope.release(restore); sheet.hidden = true; sheet.innerHTML = ''; window.removeEventListener('beforeunload', unload);
      const [hashRoute, queryText = ''] = location.hash.slice(1).split('?'), query = new URLSearchParams(queryText);
      if (rec && RECORD_ROUTE_TYPES[hashRoute === 'insights' ? 'pnl' : hashRoute] === type && query.get('record') === rec.id) {
        query.delete('record');
        history.replaceState(history.state, '', `${location.pathname}${location.search}#${hashRoute}${query.size ? `?${query}` : ''}`);
      }
    };
    const dismiss = () => {
      if (saving) { ctx.toast('Please wait until saving finishes.'); return; }
      if (!dirty() || confirm('Discard your unsaved changes?')) close();
    };
    const focusScope = modal(sheet, { initial: () => form.querySelector('input,textarea,select'), dismiss, onRelease: () => window.removeEventListener('beforeunload', unload) });
    sheet.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', dismiss));
    const setPending = pending => {
      saving = pending; busy = pending; form.setAttribute('aria-busy', String(pending));
      form.querySelectorAll('input,textarea,select,button').forEach(el => { el.disabled = pending || locked(el); });
      // Disabled fields leave the tab order; keep a visible focus target while saving.
      if (pending) { form.tabIndex = -1; form.focus({ preventScroll: true }); }
    };
    const showError = (message, input) => {
      err.id = 'ws-form-error'; err.textContent = message; err.hidden = false;
      if (input) { input.setAttribute('aria-invalid', 'true'); input.setAttribute('aria-describedby', 'ws-form-error'); input.focus(); }
    };
    const showConflict = () => {
      const reload = document.createElement('button'); reload.type = 'button'; reload.className = 'ws-btn small'; reload.textContent = 'Reload saved record';
      err.append(document.createElement('br'), reload);
      reload.addEventListener('click', async () => {
        if (dirty() && !confirm('Your current draft has not been saved. Discard it and load the latest saved record?')) return;
        reload.disabled = true;
        try { const latest = await call('/api/ws'); const current = latest.records.find(r => r.type === type && r.id === rec.id); S.records = latest.records; close(false); if (current) openForm(type, current); else { draw(); ctx.toast('This record was deleted in another window.'); } }
        catch (error) { if (!error.quiet) showError(error.message); }
        finally { reload.disabled = false; }
      });
    };
    const statusSel = form.querySelector('[name=status]'), paidOn = form.querySelector('[name=paid_on]');
    if (statusSel && paidOn) statusSel.addEventListener('change', () => { if (statusSel.value === 'paid' && !paidOn.value) paidOn.value = today(); });
    form.addEventListener('submit', async e => {
      e.preventDefault(); if (busy) return;
      if (statusOnly) {
        err.hidden = true; setPending(true);
        try { const res = await call(`/api/ws/r/task/${rec.id}`, { status: form.elements.status.value, ...(rec.revision !== undefined && { revision: rec.revision }) }); upsert(res.record); close(false); draw(); focusScope.restore(); ctx.toast('Saved.'); }
        catch (x) { if (!x.quiet) { showError(x.message); if (x.status === 409) showConflict(); } }
        finally { saving = false; busy = false; if (form.isConnected) setPending(false); }
        return;
      }
      const body = Object.fromEntries(new FormData(form));
      body.ai_private = form.elements.ai_private.checked;
      if (!rec && !body.ai_private) delete body.ai_private;
      if (type === 'task') {
        const matches = all('member').filter(m => [m.name, m.role].some(v => v && v.toLowerCase() === String(body.assignee || '').trim().toLowerCase()));
        const linked = matches.find(m => m.id === rec?.assigneeId);
        body.assigneeId = linked?.id || (matches.length === 1 ? matches[0].id : null);
      }
      if (rec?.revision !== undefined) body.revision = rec.revision;
      // A person may stay a role for now: the role stands in as the name the record needs.
      if (type === 'member' && !String(body.name || '').trim() && String(body.role || '').trim()) body.name = String(body.role).trim();
      form.querySelectorAll('[aria-invalid]').forEach(el => { el.removeAttribute('aria-invalid'); el.removeAttribute('aria-describedby'); });
      const missing = fieldsFor(type).find(([k, , , req]) => req && !String(body[k] || '').trim());
      if (missing) { showError(`Please fill in “${missing[1]}”.`, form.querySelector(`[name=${missing[0]}]`)); return; }
      const invalidEmail = [...form.querySelectorAll('[type=email]')].find(el => !el.validity.valid);
      if (invalidEmail) { showError('Enter a valid email address.', invalidEmail); return; }
      for (const [k, , kind] of fieldsFor(type)) if ((kind === 'money' || kind === 'number') && body[k] !== '' && !Number.isFinite(Number(String(body[k]).replace(/,/g, '')))) { showError('Enter the amount as a number, for example 1500.', form.querySelector(`[name=${k}]`)); return; }
      err.hidden = true;
      setPending(true); const b = form.querySelector('[type=submit]'); b.textContent = 'Saving…';
      try {
        const res = await call(rec ? `/api/ws/r/${type}/${rec.id}` : `/api/ws/r/${type}`, body);
        upsert(res.record);
        if (res.backfilled) { try { S.records = (await call('/api/ws')).records; } catch { /* the next load picks them up */ } }
        close(false); draw(); focusScope.restore(); window.blLog?.(rec ? 'ws_record_saved' : 'ws_record_added', { s: type }); ctx.toast(res.backfilled ? `Saved. The cost was added to ${res.backfilled} earlier sale line${res.backfilled === 1 ? '' : 's'} that had none.` : rec ? 'Saved.' : `${NAMES[type][0].toUpperCase() + NAMES[type].slice(1)} added.`);
      } catch (x) { if (!x.quiet) { showError(x.message); if (x.status === 409 && rec) showConflict(); } } finally { saving = false; busy = false; if (b.isConnected) { setPending(false); b.textContent = rec ? 'Save' : 'Add'; if (!err.hidden) form.querySelector('input,textarea,select')?.focus(); } }
    });
    // Payments save on their own; other unsaved edits must be saved first so nothing is lost.
    const payCall = async (path, body) => {
      if (busy) return;
      if (dirty()) { showError('Save or discard your other changes first, then record the payment.'); return; }
      setPending(true);
      try {
        let res;
        try { res = await call(path, { ...body, revision: rec.revision }); }
        catch (x) { if (x.status === 409 && x.body?.duplicate && confirm(x.message)) res = await call(path, { ...body, revision: rec.revision, confirm_duplicate: true }); else throw x; }
        if (!res) return;
        upsert(res.record); close(false); draw(); focusScope.restore();
        ctx.toast(body.payment_id ? 'Payment removed.' : res.balance > 0 ? `Payment saved. ${money(res.balance, rec.currency)} left.` : 'Payment saved. Paid in full.');
        window.blLog?.('ws_payment', { s: type });
      } catch (x) { if (!x.quiet) { showError(x.message); if (x.status === 409 && !x.body?.duplicate) showConflict(); } }
      finally { saving = false; busy = false; if (form.isConnected) setPending(false); }
    };
    form.querySelector('[data-pay-save]')?.addEventListener('click', () => {
      const amount = form.querySelector('#pay-amt').value.trim().replace(/,/g, '');
      if (!amount || !Number.isFinite(Number(amount)) || Number(amount) <= 0) { showError('Enter the amount as a number, for example 1500.', form.querySelector('#pay-amt')); return; }
      payCall(`/api/ws/payments/${type}/${rec.id}`, { amount: Number(amount), date: form.querySelector('#pay-date').value, method: form.querySelector('#pay-method').value, note: form.querySelector('#pay-note').value, write_off_rest: form.querySelector('#pay-writeoff').checked });
    });
    form.querySelectorAll('[data-pay-remove]').forEach(b => b.addEventListener('click', () => {
      if (confirm('Remove this payment? The amount left goes back up.')) payCall(`/api/ws/payments/${type}/${rec.id}/remove`, { payment_id: b.dataset.payRemove });
    }));
    if (type === 'invoice' && rec && wholesaleOn()) window.BLWholesale?.invoiceAfter(form, rec, wholesaleApi());
    if (opts.pay) requestAnimationFrame(() => { const a = form.querySelector('#pay-amt'); if (a) { a.scrollIntoView({ block: 'center' }); a.focus(); a.select(); } });
    form.querySelector('[data-del]')?.addEventListener('click', async () => {
      if (busy || !confirm(`Delete this ${NAMES[type]}? This cannot be undone.`)) return;
      setPending(true);
      try { await call(`/api/ws/r/${type}/${rec.id}/delete`, {}); S.records = S.records.filter(r => r.id !== rec.id); if (type === 'project') S.records.forEach(r => { if (r.project === rec.id) r.project = null; }); close(false); draw(); focusScope.restore(); ctx.toast('Deleted.'); }
      catch (x) { if (!x.quiet) { showError(x.message); if (x.status === 409) showConflict(); } } finally { saving = false; busy = false; if (form.isConnected) setPending(false); }
    });
  }
  async function quickSave(type, id, body, msg) {
    if (busy) return; busy = true;
    try { upsert((await call(`/api/ws/r/${type}/${id}`, body)).record); draw(); ctx.toast(msg); }
    catch (x) { if (!x.quiet) { if (x.status === 409) { try { const latest = await call('/api/ws'); S.records = latest.records; S.plan = latest.plan; } catch { /* preserve current view until a retry succeeds */ } } ctx.toast(x.message); draw(); } } finally { busy = false; }
  }
  function newMenu() {
    const sheet = root.querySelector('#ws-sheet');
    const on = new Set(S.profile.modules || []);
    const items = [['task', 'Task'], ['reminder', 'Reminder'], ['invoice', 'Customer invoice'], ['bill', 'Supplier bill'], ['entry', 'Other income or cost'], ['project', 'Project'], ['member', 'Person or role'], ['risk', 'Risk'],
      ...(on.has('sales') ? [['customer', 'Customer'], ['sales_order', 'Sales order'], ['receipt', 'Payment received']] : []),
      ...(on.has('purchasing') ? [['supplier', 'Supplier'], ['purchase_order', 'Purchase order']] : []),
      ...(on.has('catalog') ? [['product', 'Product']] : []), ...(on.has('contracts') ? [['contract', 'Contract']] : []),
      ...(on.has('wholesale') && window.BLWholesale ? [['wh:invoice', 'Wholesale invoice (takes stock out)'], ['wh:receive', 'Receive stock from a supplier'], ['wh:upload', 'Bulk upload from Excel']] : [])];
    items.sort((a, b) => (b[0].startsWith('wh:') ? 1 : 0) - (a[0].startsWith('wh:') ? 1 : 0));
    // A new workspace (coreOnly) has Team and Tasks built in; everything else is added in Rodo's modules.
    if (coreOnly()) items.splice(0, items.length, ['task', 'Task'], ['member', 'Person']);
    sheet.innerHTML = `<div class="ws-scrim" data-close></div><div class="ws-sheet ws-menu" role="dialog" aria-modal="true" aria-label="Add something new"><header><h2>Add new</h2><button type="button" class="ws-x" data-close aria-label="Close">${icon('M6 6l12 12M18 6L6 18')}</button></header><div class="ws-sheet-body">${items.map(([t, l]) => `<button type="button" class="ws-menu-item" data-pick="${t}">${l}</button>`).join('')}</div></div>`;
    sheet.hidden = false;
    const close = () => { focusScope.release(); sheet.hidden = true; sheet.innerHTML = ''; };
    const focusScope = modal(sheet, { initial: () => sheet.querySelector('[data-pick]'), dismiss: close });
    sheet.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', close));
    sheet.querySelectorAll('[data-pick]').forEach(b => b.addEventListener('click', () => {
      const k = b.dataset.pick;
      if (!k.startsWith('wh:')) { openForm(k); return; }
      close();
      if (k === 'wh:invoice') BLWholesale.newInvoice(wholesaleApi()); else if (k === 'wh:receive') BLWholesale.receive(wholesaleApi()); else BLWholesale.upload(wholesaleApi(), 'product');
    }));
  }

  /* ---------- profile fields (setup and settings) ---------- */
  const ACCENT_LABEL = { green: 'Green', blue: 'Blue', orange: 'Orange', purple: 'Purple', mono: 'Black and white' };
  const TEAM_LABEL = { '1': 'Just me', '2-5': '2 to 5', '6-10': '6 to 10', '11-25': '11 to 25', '26-50': '26 to 50', '51-200': '51 to 200', '200+': 'More than 200' };
  function profileFields(p, o, part = 'all') {
    const want = k => part === 'all' || part.includes(k);
    return [
      want('name') ? `<div class="ws-f"><label for="pf-name">Company name</label><input id="pf-name" name="companyName" maxlength="120" value="${esc(p.companyName || '')}" required autocomplete="organization"></div>` : '',
      want('logo') ? `<div class="ws-f"><span class="lab">Logo <span class="opt">optional</span></span><div class="ws-logo-pick"><span class="ws-logo-prev">${brandMark(p)}</span><label class="ws-btn small" for="pf-logo">Upload logo</label><input id="pf-logo" type="file" accept="image/png,image/jpeg,image/webp" class="vh"><button type="button" class="ws-btn small ghost" data-logo-clear ${p.logo ? '' : 'hidden'}>Remove</button><input type="hidden" name="logo" value="${esc(p.logo || '')}"></div><small>PNG or JPG. We shrink it to fit.</small></div>` : '',
      want('size') ? `<div class="ws-f"><label for="pf-size">How many people work in the business?</label><select id="pf-size" name="teamSize">${o.teamSizes.map(s => `<option value="${s}" ${p.teamSize === s ? 'selected' : ''}>${TEAM_LABEL[s] || s}</option>`).join('')}</select></div>` : '',
      want('cur') ? `<div class="ws-f"><label for="pf-cur">Currency</label><select id="pf-cur" name="currency">${o.currencies.map(c => `<option ${p.currency === c ? 'selected' : ''}>${c}</option>`).join('')}</select><small>What you sell in. Existing monetary records keep their original currency. Changing the default is blocked while money amounts are recorded.</small></div>
${part === 'all' && !coreOnly() ? `<div class="ws-f"><label for="pf-pcur">Suppliers bill you in</label><select id="pf-pcur" name="purchaseCurrency"><option value="">Same as above</option>${o.currencies.map(c => `<option ${p.purchaseCurrency === c ? 'selected' : ''}>${c}</option>`).join('')}</select><small>For example AED when you buy from the UAE and sell in Qatar. Supplier bills and purchase orders are kept in this currency.</small></div>
        <div class="ws-f"><label for="pf-fx">Exchange rate <span class="opt">optional</span></label><input id="pf-fx" name="fxRate" inputmode="decimal" value="${esc(p.fxRate ?? '')}" placeholder="${esc(String(pegRate(p.purchaseCurrency || p.currency, p.currency) ?? ''))}" autocomplete="off"><small>What 1 unit of the suppliers’ currency is worth in yours. Blank uses the fixed dollar-peg rate where there is one. You can change it on each stock receipt.</small></div>` : ''}` : '',
      want('theme') ? `<fieldset class="ws-f ws-choice"><legend>Look</legend>${['dark', 'light'].map(t => `<label><input type="radio" name="theme" value="${t}" ${(p.theme || 'dark') === t ? 'checked' : ''}><span class="sw sw-${t}"></span>${t === 'dark' ? 'Dark' : 'Light'}</label>`).join('')}</fieldset>
        <fieldset class="ws-f ws-choice"><legend>Colour</legend>${o.accents.map(a => `<label><input type="radio" name="accent" value="${a}" ${(p.accent || 'mono') === a ? 'checked' : ''}><span class="sw ac-${a}"></span>${ACCENT_LABEL[a]}</label>`).join('')}</fieldset>` : '',
    ].join('');
  }
  function readProfile(form) {
    const d = Object.fromEntries(new FormData(form));
    const out = {};
    for (const k of ['companyName', 'teamSize', 'currency', 'theme', 'accent']) if (k in d) out[k] = d[k];
    if ('purchaseCurrency' in d) out.purchaseCurrency = d.purchaseCurrency || null;
    if ('fxRate' in d) out.fxRate = String(d.fxRate).trim() === '' ? null : Number(String(d.fxRate).replace(/,/g, ''));
    if ('logo' in d) out.logo = d.logo || null;
    return out;
  }
  /* In Settings the logo is saved as soon as it is chosen or removed, and shows at once in the menu (case 02, row 35). */
  async function saveLogo(form, url) {
    S.profile = (await call('/api/ws/profile', { logo: url })).profile;
    root.querySelectorAll('.ws-brand .ws-logo, .ws-top-brand .ws-logo').forEach(el => { el.outerHTML = brandMark(S.profile); });
    root.querySelector('.ws-top-brand')?.classList.toggle('has-logo', !!S.profile.logo);
    const slug = location.pathname.split('/')[2]; if (slug) try { if (S.profile.logo) localStorage.setItem(`bl-ws-logo:${slug}`, JSON.stringify({ src: S.profile.logo, name: S.profile.companyName || '' })); else localStorage.removeItem(`bl-ws-logo:${slug}`); } catch {}
    const pick = form.querySelector('.ws-logo-pick'); pick?.querySelector('.ws-saved')?.remove();
    pick?.insertAdjacentHTML('beforeend', `<span class="ws-saved" role="status">${url ? 'Logo saved.' : 'Logo removed.'}</span>`);
  }
  function wireProfileFields(form, live) {
    const file = form.querySelector('#pf-logo');
    file?.addEventListener('change', async () => {
      const f = file.files[0]; if (!f) return;
      try {
        const url = await shrinkImage(f);
        form.querySelector('[name=logo]').value = url;
        form.querySelector('.ws-logo-prev').innerHTML = `<img class="ws-logo ws-logo-img" src="${url}" alt="">`;
        form.querySelector('[data-logo-clear]').hidden = false;
        if (live === true) await saveLogo(form, url);
      } catch (e) { ctx.toast(e.message); }
      file.value = '';
    });
    form.querySelector('[data-logo-clear]')?.addEventListener('click', e => { form.querySelector('[name=logo]').value = ''; if (live === true) saveLogo(form, null).catch(x => ctx.toast(x.message)); form.querySelector('.ws-logo-prev').innerHTML = brandMark({ companyName: form.querySelector('[name=companyName]')?.value || S?.profile?.companyName }); e.target.hidden = true; });
    if (live) form.addEventListener('change', e => { if (['theme', 'accent'].includes(e.target.name)) { const d = Object.fromEntries(new FormData(form)); applyTheme(live === true ? root : live, { theme: d.theme, accent: d.accent }); } });
  }
  function shrinkImage(file) {
    return new Promise((resolve, reject) => {
      if (!/^image\/(png|jpeg|webp)$/.test(file.type)) return reject(new Error('Choose a PNG, JPG or WebP image.'));
      if (file.size > 8e6) return reject(new Error('That image is too large. Choose one under 8 MB.'));
      const img = new Image(), u = URL.createObjectURL(file);
      img.onload = () => {
        URL.revokeObjectURL(u);
        for (const max of [256, 192, 128, 96]) {
          const s = Math.min(1, max / Math.max(img.width, img.height));
          const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(img.width * s)); c.height = Math.max(1, Math.round(img.height * s));
          c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
          let url = c.toDataURL('image/webp', 0.86);
          if (!url.startsWith('data:image/webp')) url = c.toDataURL('image/png');
          if (url.length < 190000) return resolve(url);
        }
        reject(new Error('We could not shrink that image enough. Try a simpler logo.'));
      };
      img.onerror = () => { URL.revokeObjectURL(u); reject(new Error('We could not read that image.')); };
      img.src = u;
    });
  }

  // Rodo with one short line while something really loads (rodo-live.js). Plain text if Rodo is missing.
  function loaderHtml(text, extra = '') { return window.RodoLoader ? window.RodoLoader.html(text, extra) : `<div class="ws-loading" role="status">${esc(text)}</div>`; }
  // Phones: the keyboard opens only when the person taps a field.
  const touch = () => matchMedia('(pointer: coarse)').matches;

  /* ---------- first-time setup ---------- */
  function setup() {
    const o = S.options;
    const p = { companyName: S.profile?.companyName || ctx.pilot.businessName || '', teamSize: S.profile?.teamSize || S.options?.teamSize || '2-5', currency: S.profile?.currency || 'AED', theme: S.profile?.theme || 'light', accent: S.profile?.accent || 'mono', logo: S.profile?.logo || null, ...(S.setupDraft || {}) };
    const pr = ctx.pilot.project || {};
    const needProject = ctx.pilot.status !== 'active';
    const steps = [
      ['Your business', 'Check these details. You can add your logo later.', ['name', 'size', 'cur']],
      ...(needProject ? [['Your first project', 'Pick one job or order you are working on now. We will start with it.', ['project']]] : []),
    ];
    let i = Math.min(steps.length - 1, Math.max(0, Number(S.setupDraft?.step) || 0)), draftTimer, draftQueue = Promise.resolve();
    const persistDraft = () => {
      clearTimeout(draftTimer);
      const snapshot = { companyName: p.companyName, teamSize: p.teamSize, currency: p.currency, projectName: p.projectName || '', startDate: p.startDate || '', step: i };
      const save = draftQueue.catch(() => {}).then(async () => {
        const status = root.querySelector('#setup-save'); if (status) status.textContent = 'Saving…';
        const response = await call('/api/ws/setup-draft', snapshot); S.setupDraft = response.setupDraft;
        const current = root.querySelector('#setup-save'); if (current) current.textContent = 'Saved. You can come back to this any time.';
      });
      draftQueue = save;
      return save;
    };
    applyTheme(root, p);
    const paint = () => {
      const [title, sub, part] = steps[i];
      root.innerHTML = `<div class="ws-setup"><form class="ws-setup-card" novalidate>
        <div class="ws-steps" aria-hidden="true">${steps.map((_, k) => `<i class="${k <= i ? 'on' : ''}"></i>`).join('')}</div>
        <p class="ws-kicker">Step ${i + 1} of ${steps.length}</p><h1>${title}</h1><p class="ws-muted">${sub}</p>
        <div class="ws-form">${part[0] === 'project' ? `<div class="ws-f"><label for="pj-name">Project name</label><input id="pj-name" name="projectName" maxlength="160" autocomplete="off" enterkeyhint="done" value="${esc(p.projectName || pr.name || '')}" placeholder="${esc(projectExample())}" required aria-describedby="pj-hint"><small id="pj-hint">${esc(projectHint())}</small></div><div class="ws-f"><label for="pj-start">Start date</label><input id="pj-start" name="startDate" type="date" value="${esc(p.startDate || pr.startDate || today())}" required><small>We set a review date three months later.</small></div>` : profileFields(p, o, part)}</div>
        <p class="ws-small" id="setup-save" role="status">Your answers are saved as you go.</p><p class="ws-err" role="alert" hidden></p>
        <div class="ws-setup-actions"><button type="submit" class="ws-btn primary">${i === steps.length - 1 ? 'Open my workspace' : 'Continue'}</button>${i || part[0] === 'project' ? `<div class="ws-row">${i ? '<button type="button" class="ws-btn ghost" data-back>Back</button>' : ''}<span class="sp"></span>${part[0] === 'project' ? '<button type="button" class="ws-btn ghost" data-skip-project>Skip for now</button>' : ''}</div>` : ''}</div>
        <p class="ws-small ws-setup-foot">Your workspace is private. <a href="/privacy">How your information is used</a></p>
      </form></div>`;
      const form = root.querySelector('form'), err = form.querySelector('.ws-err');
      wireProfileFields(form, root);
      const collect = () => Object.assign(p, readProfileLoose(form));
      form.addEventListener('input', () => {
        collect(); clearTimeout(draftTimer); err.hidden = true;
        const status = root.querySelector('#setup-save'); status.textContent = 'Saving…';
        draftTimer = setTimeout(() => persistDraft().catch(error => { if (!error.quiet && root.querySelector('#setup-save')) root.querySelector('#setup-save').textContent = 'Could not save. Keep this page open and press Continue again.'; }), 500);
      });
      form.querySelector('[data-back]')?.addEventListener('click', async () => {
        if (busy) return; busy = true; collect(); i--;
        try { await persistDraft(); paint(); } catch (error) { i++; if (!error.quiet) { err.textContent = error.message; err.hidden = false; } } finally { busy = false; }
      });
      // No project to name yet: start with a general one dated today; it can be renamed later.
      form.querySelector('[data-skip-project]')?.addEventListener('click', () => {
        if (busy) return;
        form.querySelector('#pj-name').value = 'Getting started'; form.querySelector('#pj-start').value = today();
        form.requestSubmit();
      });
      form.addEventListener('submit', async e => {
        e.preventDefault(); if (busy) return;
        Object.assign(p, readProfileLoose(form));
        if (part.includes('name') && !p.companyName.trim()) { err.textContent = 'Add your company name.'; err.hidden = false; form.querySelector('#pf-name').focus(); return; }
        if (part[0] === 'project' && !String(p.projectName || '').trim()) { err.textContent = 'Add a project name, or press Skip for now.'; err.hidden = false; form.querySelector('#pj-name').focus(); return; }
        if (part[0] === 'project' && !p.startDate) { err.textContent = 'Add a start date.'; err.hidden = false; form.querySelector('#pj-start').focus(); return; }
        busy = true; const b = form.querySelector('[type=submit]'); b.disabled = true; b.textContent = 'Setting up…';
        let veil = null;
        if (i === steps.length - 1) { document.activeElement?.blur(); root.insertAdjacentHTML('beforeend', loaderHtml('Getting your workspace ready…', 'fill')); veil = root.lastElementChild; }
        try {
          await persistDraft();
          if (i < steps.length - 1) { const previous = i; i++; try { await persistDraft(); } catch (error) { i = previous; throw error; } busy = false; paint(); return; }
          if (needProject) ctx.adopt((await call('/api/pilot/setup', { projectName: p.projectName.trim(), startDate: p.startDate, revision: ctx.pilot.revision })).pilot);
          const res = await call('/api/ws/setup', { companyName: p.companyName.trim(), logo: p.logo || null, teamSize: p.teamSize, currency: p.currency, theme: p.theme, accent: p.accent });
          if (res.pilot) ctx.adopt(res.pilot);
          S.profile = res.profile; S.records = res.records; busy = false;
          window.blTrack?.('workspace_setup');
          // Straight on to Rodo's requirements interview.
          if (res.profile?.journey?.stage === 'pilot') history.replaceState(history.state, '', `${location.pathname}#interview`);
          await ctx.reload();
        } catch (x) { veil?.remove(); busy = false; if (!x.quiet) { err.textContent = x.message; err.hidden = false; b.disabled = false; b.textContent = i === steps.length - 1 ? 'Open my workspace' : 'Continue'; } }
      });
      form.addEventListener('keydown', e => {
        if (e.key !== 'Enter' || !touch() || e.target.tagName !== 'INPUT') return;
        e.preventDefault(); e.target.blur();
      });
      if (!touch()) setTimeout(() => form.querySelector('input:not([type=hidden]):not([type=file]),select')?.focus(), 30);
    };
    paint();
  }
  function readProfileLoose(form) {
    const d = Object.fromEntries(new FormData(form)); delete d['pf-logo'];
    if ('logo' in d) d.logo = d.logo || null;
    return d;
  }

  /* Liquid glass (22 Dec 2026): the light on a glass control follows the mouse; app-brand.css reads --lg-x and --lg-y. */
  document.addEventListener('pointermove', e => {
    if (e.pointerType !== 'mouse') return;
    const b = e.target.closest?.('.ws .ws-btn.primary, .ws .ws-update, .ws .ws-new, .ws .nw-ask, .ws .rz-go, .ws .mf-go, .ws .ws-account, .ws .ws-bell');
    const el = b?.matches('.nw-ask') ? b.querySelector('.nw-ask-go') : b;
    if (!el) return;
    const r = el.getBoundingClientRect();
    el.style.setProperty('--lg-x', `${Math.round((e.clientX - r.left) / r.width * 100)}%`);
    el.style.setProperty('--lg-y', `${Math.round((e.clientY - r.top) / r.height * 100)}%`);
  }, { passive: true });

  /* ---------- start ---------- */
  let wired = false;
  /* How much of the client's AI is used: a small ring beside the name, and a card with the words. The server sends the
     share of all the AI included (credits.ai) and this month's messages; the ring shows whichever is nearer its end. */
  let used = null;
  function usage(c) {
    const btn = root?.querySelector('.ws-use'); if (c) used = c;
    if (!btn || !used?.granted) return;
    const month = Math.round(100 - Math.min(100, used.left / used.granted * 100)), out = used.ai?.out || used.left <= 0;
    const p = out ? 100 : Math.max(used.ai?.pct || 0, month), key = `${p}|${used.left}|${used.requestedAt}|${out}`;
    if (btn.dataset.key === key) return;
    btn.dataset.key = key; btn.hidden = false; btn.classList.toggle('low', p >= 80);
    btn.setAttribute('aria-label', `${p}% of your AI used`); btn.title = `${p}% of your AI used`;
    btn.innerHTML = `<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke-width="2.5" aria-hidden="true"><circle cx="12" cy="12" r="9.5" stroke="var(--line2)"/>${p ? `<circle cx="12" cy="12" r="9.5" stroke="currentColor" stroke-linecap="round" pathLength="100" stroke-dasharray="${p} 100" transform="rotate(-90 12 12)"/>` : ''}</svg>`;
    const total = used.ai?.out, line = total ? 'BaseLattice’s chat, files and new modules have stopped. Your lists, orders, stock, reports and team keep working. Ask for a top-up to go on.'
      : (used.ai?.pct || 0) >= Math.max(1, month) ? 'Chats, files and new modules use it. If it runs out, your lists, stock and reports keep working, and you can ask for a top-up.'
      : `Chats and files use it.${used.resetsOn ? ` It starts again on ${fmtDate(used.resetsOn)}.` : ''}`;
    root.querySelector('#ws-use-card').innerHTML = `<b>${p}% of your AI used</b><div class="ws-meter"><i style="width:${p}%"></i></div><p>${line}</p>
      ${p >= 80 ? (used.requestedAt ? '<p>We have your message and will email you.</p>' : `<button type="button" class="ws-btn primary" data-ai="more">Ask for a top-up</button>`) : ''}`;
  }
  function useCard(open) {
    const card = root.querySelector('#ws-use-card'), btn = root.querySelector('.ws-use'); if (!card || !btn) return;
    card.hidden = !open; btn.setAttribute('aria-expanded', String(Boolean(open)));
  }
  /* The account menu at the foot of the side menu: Settings (My account for a teammate) and Sign out. */
  function meMenu(open) {
    const menu = root.querySelector('#ws-me-menu'), btn = root.querySelector('[data-act="me"]');
    if (!menu || !btn) return;
    menu.hidden = !open; btn.setAttribute('aria-expanded', String(Boolean(open)));
    if (open) menu.querySelector('[role="menuitem"]')?.focus();
  }
  // Closing the side menu on a computer gives the page the whole width; it stays closed next time.
  function sideOpen(open) {
    const app = root.querySelector('.ws-app'); if (!app) return;
    app.classList.toggle('side-closed', !open);
    try { if (open) localStorage.removeItem('bl-ws-side'); else localStorage.setItem('bl-ws-side', 'closed'); } catch {}
    root.querySelector(open ? '[data-act="side-close"]' : '[data-act="side-open"]')?.focus();
  }
  /* The phone's menu (25 Dec 2026): no tab bar; ≡ opens the side menu as a drawer over the page. A tap outside it,
     Escape, its close button or choosing a page or chat closes it; behind it nothing can be reached while it is open. */
  const phone = () => matchMedia('(max-width: 899px)').matches;
  let drawerLock = null;
  function drawer(open, refocus = true) {
    const app = root.querySelector('.ws-app'); if (!app) return;
    const side = app.querySelector('.ws-side'), scrim = app.querySelector('.ws-scrim'), btn = app.querySelector('.ws-burger');
    open = Boolean(open) && phone();
    if (open === app.classList.contains('drawer-open')) return;
    app.classList.toggle('drawer-open', open);
    btn?.setAttribute('aria-expanded', String(open));
    if (scrim) scrim.hidden = !open;
    if (open) drawerLock = modal(side, { initial: () => side.querySelector('.ws-nav a.on') || side.querySelector('.ws-nav a, .ws-nav button'), dismiss: () => drawer(false), fallback: () => btn });
    else { const lock = drawerLock; drawerLock = null; lock?.release(false); if (refocus) btn?.focus({ preventScroll: true }); }
  }
  // B123 (QC 25 Dec): on a phone the search box opens over the top bar, with its own close button.
  function searchClose() {
    const app = root.querySelector('.ws-app'), input = root.querySelector('#ws-search');
    if (input) input.value = '';
    searchQ = ''; app?.classList.remove('searching'); draw();
    root.querySelector('.ws-top-search')?.focus();
  }
  // Search opens in the top bar; Escape, or leaving it empty, closes it again.
  function searchOpen() {
    const app = root.querySelector('.ws-app'), input = root.querySelector('#ws-search');
    if (!app || !input) return;
    app.classList.add('searching'); input.focus();
  }
  async function start(c) {
    ctx = c;
    root = c.mount;
    root.classList.add('ws');
    window.BLAssistant?.reset();
    window.BLBrief?.reset();
    window.BLInterview?.reset();
    window.BLMade?.reset(); window.BLDelivery?.reset(); window.BLReports?.reset(); window.BLConnectors?.reset();
    memoryState.epoch++; memoryState.items = null; memoryState.loading = false; memoryState.error = ''; memoryState.query = '';
    captureDraft = ''; captureOperationId = null;
    try {
      const key = 'bl-workspace-last-open-' + c.pilot.id;
      const previous = Number(localStorage.getItem(key));
      returnVisitDays = previous > 0 ? Math.max(0, Math.floor((Date.now() - previous) / 86400000)) : 0;
      localStorage.setItem(key, String(Date.now()));
    } catch { returnVisitDays = 0; }
    // Rodo is already there when the page or the setup screen put him up; keep him, no restart.
    if (!root.querySelector('.rodo-loader')) root.innerHTML = loaderHtml('Opening your workspace…');
    try {
      S = await call('/api/ws');
      if (S.staff) { S.login = null; S.journey = null; S.me = (await call('/api/pilot/staff/me').catch(() => ({}))).staff || null; }
      else { const [li, jr] = await Promise.all([call('/api/pilot/login-details').catch(() => ({})), call('/api/ws/journey').catch(() => null)]); S.login = li.login || null; S.journey = jr; }
    }
    catch (x) { if (!x.quiet) root.innerHTML = `<div class="ws-loading"><p>Your workspace couldn’t load. Try again.</p><div class="ws-row"><button type="button" class="ws-btn" data-retry>Try again</button><button type="button" class="ws-btn ghost" data-hp-open="error">Tell the team</button></div></div>`; root.querySelector('[data-retry]')?.addEventListener('click', () => start(c)); return; }
    // Each business has its own address, /pilot/<name>. Show it in the address bar so it can be bookmarked and shared.
    if (S?.login?.slug) {
      const inUrl = (location.pathname.match(/^\/pilot\/([a-z0-9-]{3,44})\/?$/) || [])[1];
      if (inUrl !== S.login.slug) history.replaceState(history.state, '', `/pilot/${S.login.slug}${location.hash}`);
      if (inUrl && inUrl !== S.login.slug) setTimeout(() => ctx.toast(`You are signed in to ${S.profile?.companyName || 'another workspace'}. To open a different business, sign out first.`), 600);
    }
    setMoney();
    if (!S.profile?.setupDone) { setup(); return; }
    shell();
    if (!wired) {
      wired = true;
      // The side menu is still (28 Dec 2026): the wheel over it moves only its own list of chats, never the page beside it.
      root.addEventListener('wheel', e => {
        const side = !e.ctrlKey && e.target.closest?.('.ws-side'); if (!side) return;
        const box = e.target.closest('.ws-side-chats'), room = box && box.scrollHeight > box.clientHeight + 1;
        if (!room || (e.deltaY < 0 ? box.scrollTop <= 0 : box.scrollTop + box.clientHeight >= box.scrollHeight - 1)) e.preventDefault();
      }, { passive: false });
      // Only the rows of a module's list scroll (28 Dec 2026): the wheel over the still part above moves them too.
      root.addEventListener('wheel', e => {
        const box = !e.ctrlKey && !e.defaultPrevented && e.target.closest('#ws-main') && !e.target.closest('.mf-scroll, .mf-sheet, .mf-more-menu, dialog, textarea, select') && root.querySelector('#ws-main .mf-scroll');
        if (box && getComputedStyle(box).overflowY === 'auto') box.scrollTop += e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY;
      }, { passive: true });
      // B125 (QC 25 Dec): on a phone the Ask Rodo bar slides away while the page scrolls down and comes back when it
      // scrolls up (or at the top), so the bottom area takes less room. Its CSS does nothing on a computer.
      { let lastY = window.scrollY, tick = false;
        window.addEventListener('scroll', () => {
          if (tick) return; tick = true;
          requestAnimationFrame(() => {
            tick = false;
            const y = window.scrollY, app = root.querySelector('.ws-app');
            if (app && Math.abs(y - lastY) > 6) { app.classList.toggle('bars-low', y > lastY && y > 120); lastY = y; }
          });
        }, { passive: true });
        window.addEventListener('hashchange', () => { lastY = 0; root.querySelector('.ws-app')?.classList.remove('bars-low'); });
      }
      // The phone's menu closes on a new page, and when the screen becomes wide enough for the side menu.
      window.addEventListener('hashchange', () => drawer(false, false));
      matchMedia('(max-width: 899px)').addEventListener('change', () => drawer(false, false));
      // B101: a form with typed work is asked about first (made.js); kept, the page is not drawn again.
      window.addEventListener('hashchange', () => { if (window.BLMade?.holdNav?.()) return; if (root.isConnected && S?.profile?.setupDone && root.querySelector('.ws-app')) { searchQ = ''; const s = root.querySelector('#ws-search'); if (s) s.value = ''; root.querySelector('.ws-app')?.classList.remove('searching'); meMenu(false); go(); } });
      root.addEventListener('keydown', e => { if (e.key !== 'Escape') return; if (root.querySelector('#ws-use-card')?.hidden === false) { useCard(false); root.querySelector('.ws-use')?.focus(); } const menu = root.querySelector('#ws-me-menu'); if (menu && !menu.hidden) { meMenu(false); root.querySelector('[data-act="me"]')?.focus(); } });
      root.addEventListener('click', e => {
        const done = e.target.closest('[data-rem-done]');
        if (done && root.contains(done)) { quickSave('reminder', done.dataset.remDone, { status: 'done' }, 'Done.'); return; }
        // A chat chosen from search opens on the Rodo page: search closes.
        if (e.target.closest('.ws-results [data-ai="chat-open"]')) { const input = root.querySelector('#ws-search'); if (input) input.value = ''; searchQ = ''; root.querySelector('.ws-app')?.classList.remove('searching'); draw(); }
        // The phone's menu closes once a page, a chat or Settings is chosen in it, and on a tap outside it.
        if (root.querySelector('.ws-app.drawer-open')) {
          const inSide = e.target.closest('.ws-side');
          if (!inSide || e.target.closest('.ws-side a[href], .ws-side .ws-nav-item, .ws-side .ws-side-chats button, .ws-side [role="menuitem"]')) setTimeout(() => drawer(false, !inSide));
        }
        // The account menu closes on any other click, and once one of its links is chosen.
        { const menu = root.querySelector('#ws-me-menu'); if (menu && !menu.hidden && (e.target.closest('#ws-me-menu a') || !e.target.closest('#ws-me-menu, [data-act="me"]'))) meMenu(false); }
        if (!e.target.closest('#ws-use-card, .ws-use')) useCard(false);
        const t = e.target.closest('[data-new],[data-edit],[data-act],[data-import-link]');
        if (!t || !root.contains(t)) return;
        if (t.dataset.new) { e.preventDefault(); openForm(t.dataset.new, null, t.dataset.preset ? JSON.parse(t.dataset.preset) : {}); }
        else if (t.dataset.edit) { const r = byId(t.dataset.edit); if (r) openForm(r.type, r); }
        else if (t.dataset.act === 'signout') ctx.signOut();
        else if (t.dataset.act === 'use') { useCard(root.querySelector('#ws-use-card')?.hidden); meMenu(false); }
        else if (t.dataset.act === 'me') meMenu(root.querySelector('#ws-me-menu')?.hidden);
        else if (t.dataset.act === 'drawer') drawer(!root.querySelector('.ws-app')?.classList.contains('drawer-open'));
        else if (t.dataset.act === 'side-close' || t.dataset.act === 'side-open') { if (phone()) drawer(false); else sideOpen(t.dataset.act === 'side-open'); }
        else if (t.dataset.act === 'side-search') { if (phone()) drawer(false, false); searchOpen(); }
        else if (t.dataset.act === 'search-close') searchClose();
        else if (t.dataset.act === 'legacy') ctx.openLegacy();
        else if (t.dataset.act === 'new-menu') newMenu();
        else if (t.dataset.act === 'att-open') { ui.attOpen = ui.attOpen === t.dataset.k ? null : t.dataset.k; ui.attMore = null; attentionChanged(); }
        else if (t.dataset.act === 'att-more') { ui.attMore = t.dataset.k; attentionChanged(); }
        else if (t.dataset.act === 'capture') captureUpdate();
        else if (t.dataset.act === 'switch-on') { t.disabled = true; switchOn(t.dataset.m).catch(err => { t.disabled = false; ctx.toast(err.message); }); }
        else if (t.dataset.act === 'password') { offerPassword(true); window.blLog?.('password_offer', { l: 'now-card' }); }
        else if (t.dataset.act === 'decision') decisionView(t.dataset.record);
        else if (t.dataset.act === 'memory-retry') { memoryState.items = null; memoryState.error = ''; loadMemory(); }
        else if (t.dataset.act === 'memory-more') loadMemory(true);
        else if (t.dataset.act === 'notify') { Notification.requestPermission?.().then(() => draw()).catch(() => {}); }
        else if ('importLink' in t.dataset) { ui.jumpImport = true; if (route === 'settings') { e.preventDefault(); draw(); } }
      });
      root.addEventListener('keydown', e => { const t = e.target.closest?.('tr[data-edit],article[data-edit]'); if (t && e.key === 'Enter' && e.target === t) { const r = byId(t.dataset.edit); if (r) openForm(r.type, r); } });
      root.addEventListener('input', e => { const k = e.target.dataset?.q; if (!k) return; if (k === 'task') ui.taskFilter.q = e.target.value; ui.listQ[k] = e.target.value; const pos = e.target.selectionStart; draw(); const n = root.querySelector(`[data-q="${k}"]`); n?.focus(); try { n?.setSelectionRange(pos, pos); } catch {} });
    }
    go();
    watchReminders();
    watchVersion();
    // Import help and password setup remain in Settings; do not interrupt the first useful task.
  }
  /* A new version of the pilot (a deploy) reaches pages that are already open: every minute, and when the tab is
     shown again, the page asks which version is live. It reloads by itself when nothing would be lost (no form,
     sheet or dialog open, nothing typed); otherwise a bar offers Refresh. Without this a tab opened before a fix
     kept the old code, and a teammate still could not add (23 Dec 2026). As in the students portal. */
  let versionWatched = false;
  function watchVersion() {
    if (versionWatched) return;
    versionWatched = true;
    let shipped = null;
    const version = () => fetch('/deployed/pilot.json', { cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).then(v => v?.at || null).catch(() => null);
    version().then(v => { shipped = v; });
    const nothingToLose = () => !busy && !document.querySelector('[aria-modal="true"], .mf-recpage')
      && !/^(input|textarea|select)$/i.test(document.activeElement?.tagName || '')
      && ![...document.querySelectorAll('textarea, input[type=text], input:not([type])')].some(el => el.value.trim() && !el.disabled && !el.readOnly);
    const offerRefresh = () => {
      if (document.getElementById('ws-new-version')) return;
      document.body.insertAdjacentHTML('beforeend', '<div class="ws-new-version" id="ws-new-version" role="status"><span>A new version of your workspace is ready.</span><button type="button" class="ws-btn small primary">Refresh</button></div>');
      document.querySelector('#ws-new-version button').addEventListener('click', () => location.reload());
    };
    const check = async () => {
      if (!shipped || document.hidden) return;
      const live = await version();
      if (!live || live === shipped) return;
      if (nothingToLose()) location.reload(); else offerRefresh();
    };
    setInterval(check, 60e3);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
  }
  window.BLWorkspace = { start, usage, journey: () => S?.journey?.journey || null, modal, releaseModal: () => activeModal?.release(false), insight: k => (S ? insight(k) : null), wireChart: el => wireChart(el), coverage: () => (S ? coverageText() : '') };
})();
