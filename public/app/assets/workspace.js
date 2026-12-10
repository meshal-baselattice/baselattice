/* BaseLattice owner workspace: a simple admin for a small business, built around the confirmed plan.
   Team, projects, tasks, money in, money out, profit and loss, and risks. No AI is used here.
   Started by pilot.js once the owner is signed in: window.BLWorkspace.start(ctx). */
(() => {
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pad = n => String(n).padStart(2, '0');
  const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const today = () => iso(new Date());
  const addDays = (s, n) => { const d = new Date(`${s}T12:00:00`); d.setDate(d.getDate() + n); return iso(d); };
  const daysBetween = (a, b) => Math.round((Date.parse(`${b}T12:00:00`) - Date.parse(`${a}T12:00:00`)) / 864e5);
  const fmtDate = v => { if (!v) return ''; const d = new Date(`${v}T12:00:00`); return Number.isNaN(d.getTime()) ? '' : new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' }).format(d); };
  const initials = s => String(s || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0]).join('').toUpperCase();

  const LV = { low: 'Low', medium: 'Medium', high: 'High' };
  const L = {
    task: { todo: 'To do', doing: 'Working on it', stuck: 'Stuck', done: 'Done' },
    project: { planned: 'Planned', active: 'Active', on_hold: 'On hold', done: 'Done' },
    invoice: { draft: 'Draft', sent: 'Waiting for payment', paid: 'Paid' },
    bill: { unpaid: 'Not paid yet', paid: 'Paid' },
    entry: { income: 'Money in', cost: 'Money out' },
    risk: { watching: 'Watching', triggered: 'Happening now', handled: 'Handled' },
  };
  const NAMES = { member: 'person', project: 'project', task: 'task', invoice: 'invoice', bill: 'bill', entry: 'income or cost', risk: 'risk' };
  // [key, label, kind, required, options, hint]
  const FIELDS = {
    member: [['name', 'Name', 'text', 1], ['role', 'Role', 'text'], ['email', 'Email', 'email'], ['phone', 'Phone', 'tel'], ['notes', 'Notes', 'area']],
    project: [['name', 'Project name', 'text', 1], ['customer', 'Customer', 'text'], ['value', 'Agreed value', 'money', 0, null, 'What the customer will pay in total, if known.'], ['status', 'Status', 'select', 0, L.project], ['start', 'Start date', 'date'], ['end', 'End date', 'date'], ['notes', 'Notes', 'area']],
    task: [['title', 'What needs doing', 'text', 1], ['assignee', 'Who does it', 'person'], ['due', 'Due date', 'date'], ['status', 'Status', 'select', 0, L.task], ['priority', 'Priority', 'select', 0, LV], ['project', 'Project', 'project'], ['notes', 'Notes', 'area']],
    invoice: [['customer', 'Customer', 'text', 1], ['amount', 'Amount', 'money', 1], ['status', 'Status', 'select', 0, L.invoice], ['issued', 'Date sent', 'date'], ['due', 'Payment due by', 'date'], ['paid_on', 'Paid on', 'date'], ['number', 'Invoice number', 'text'], ['project', 'Project', 'project'], ['notes', 'Notes', 'area']],
    bill: [['supplier', 'Supplier', 'text', 1], ['amount', 'Amount', 'money', 1], ['category', 'Category', 'category', 0, null, 'For example rent, salaries, materials, software.'], ['status', 'Status', 'select', 0, L.bill], ['date', 'Bill date', 'date'], ['due', 'Pay by', 'date'], ['paid_on', 'Paid on', 'date'], ['number', 'Bill number', 'text'], ['project', 'Project', 'project'], ['notes', 'Notes', 'area']],
    entry: [['kind', 'Type', 'select', 0, L.entry], ['category', 'Category', 'category', 1, null, 'For example cash sale, salaries, rent.'], ['amount', 'Amount', 'money', 1], ['date', 'Date', 'date', 1], ['project', 'Project', 'project'], ['note', 'Note', 'text']],
    risk: [['title', 'What could go wrong', 'text', 1], ['watch_for', 'Early sign to watch for', 'area'], ['act_when', 'Act when', 'text'], ['next_step', 'What we do then', 'area'], ['owner', 'Who watches it', 'person'], ['likelihood', 'How likely', 'select', 0, LV], ['impact', 'How much it would hurt', 'select', 0, LV], ['status', 'Status', 'select', 0, L.risk], ['last_seen', 'Last seen', 'date'], ['notes', 'Notes', 'area']],
  };
  const DEFAULTS = { task: { status: 'todo', priority: 'medium' }, project: { status: 'active' }, invoice: { status: 'sent' }, bill: { status: 'unpaid' }, entry: { kind: 'cost' }, risk: { status: 'watching', likelihood: 'medium', impact: 'medium' } };

  const NAV = [
    ['home', 'Home', 'M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z'],
    ['tasks', 'Tasks', 'M4 6h16M4 12h16M4 18h10M18 16l2 2 3-4'],
    ['projects', 'Projects', 'M3 7h7l2 2h9v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z'],
    ['team', 'Team', 'M16 19v-1a4 4 0 0 0-8 0v1M12 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6M20 19v-1a3 3 0 0 0-2-2.8M17 5.2a3 3 0 0 1 0 5.6'],
    ['money-in', 'Money in', 'M12 4v12M7 11l5 5 5-5M5 20h14'],
    ['money-out', 'Money out', 'M12 20V8M7 13l5-5 5 5M5 4h14'],
    ['pnl', 'Profit & loss', 'M4 20V10M10 20V4M16 20v-7M22 20H2'],
    ['risks', 'Risks', 'M12 3l10 18H2zM12 10v4M12 17.5v.5'],
    ['plan', 'Plan & results', 'M6 3h9l4 4v14H6zM9 12h7M9 16h7M9 8h3'],
    ['settings', 'Settings', 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z'],
  ];
  const TABS = [['home', 'Home'], ['tasks', 'Tasks'], ['money-in', 'Money'], ['risks', 'Risks'], ['more', 'More']];
  const MORE_ICON = 'M5 12h.01M12 12h.01M19 12h.01';
  const icon = (d, size = 20) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
  const iconOf = key => (NAV.find(n => n[0] === key) || [0, 0, MORE_ICON])[2];

  let ctx, root, S, route = 'home', busy = false, searchQ = '';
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
  const projectExample = () => wfName() ? `A live job for: ${wfName()}` : 'Name of one live project or order';
  const projectHint = () => wfName() ? `Pick one real project or order that goes through your first workflow, “${wfName()}”.` : 'Pick one real project or order you are working on now.';

  /* ---------- data ---------- */
  async function call(path, body) {
    const recordPath = path.match(/^\/api\/ws\/r\/([^/]+)\/([^/]+)(?:\/delete)?$/);
    if (body !== undefined && recordPath && body.revision === undefined) {
      const current = S?.records?.find(r => r.type === recordPath[1] && r.id === recordPath[2]);
      if (current?.revision !== undefined) body = { ...body, revision: current.revision };
    }
    const r = await fetch(path, { method: body === undefined ? 'GET' : 'POST', credentials: 'same-origin', cache: 'no-store', headers: body === undefined ? {} : { 'Content-Type': 'application/json', 'X-Pilot-Id': ctx.pilot.id }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    const data = await r.json().catch(() => ({}));
    if (r.status === 401) { ctx.signedOut(); throw Object.assign(new Error('Signed out'), { status: 401, quiet: true }); }
    if (!r.ok) throw Object.assign(new Error(data.error || 'We could not save that. Please try again.'), { status: r.status });
    if (data.pilot) { ctx.pilot = data.pilot; ctx.adopt(data.pilot); if (S?.plan) S.plan = { ...S.plan, ...data.pilot }; }
    if (data.records && S && path !== '/api/ws') S.records = data.records;
    return data;
  }
  const all = type => S.records.filter(r => r.type === type);
  const byId = id => S.records.find(r => r.id === id);
  const projName = id => byId(id)?.name || '';
  const upsert = rec => { const i = S.records.findIndex(r => r.id === rec.id); if (i >= 0) S.records[i] = rec; else S.records.push(rec); };
  let fmtMoney;
  const money = v => fmtMoney.format(Number(v) || 0);
  const moneyShort = v => { const n = Math.abs(Number(v) || 0); const s = n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e4 ? `${Math.round(n / 1e3)}k` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : String(Math.round(n)); return (v < 0 ? '−' : '') + s; };
  function setMoney() { const currency = S.profile?.currency || 'AED'; fmtMoney = new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en-AE', { style: 'currency', currency }); }

  /* ---------- derived numbers ---------- */
  const isOverdueTask = t => t.status !== 'done' && t.due && t.due < today();
  const invOpen = i => i.status === 'sent';
  const invLate = i => invOpen(i) && i.due && i.due < today();
  const billOpen = b => b.status === 'unpaid';
  const billLate = b => billOpen(b) && b.due && b.due < today();
  const sum = (list, f = r => r.amount) => list.reduce((a, r) => a + (Number(f(r)) || 0), 0);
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
    const costs = sum(bills) + sum(ents.filter(e => e.kind === 'cost'));
    const incCats = {}, costCats = {};
    if (inv.length) incCats['Invoices'] = sum(inv);
    for (const e of ents.filter(e => e.kind === 'income')) incCats[e.category] = (incCats[e.category] || 0) + Number(e.amount);
    for (const b of bills) { const c = b.category || 'Other bills'; costCats[c] = (costCats[c] || 0) + Number(b.amount); }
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
    el.dataset.theme = profile?.theme || 'dark';
    el.dataset.accent = profile?.accent || 'mono';
  }
  function brandMark(p) {
    return p?.logo ? `<img class="ws-logo" src="${esc(p.logo)}" alt="">` : `<span class="ws-logo ws-initials" aria-hidden="true">${esc(initials(p?.companyName))}</span>`;
  }
  function shell() {
    const p = S.profile;
    root.innerHTML = `<div class="ws-app">
      <aside class="ws-side" aria-label="Workspace menu">
        <div class="ws-brand">${brandMark(p)}<div><strong>${esc(p.companyName)}</strong><small>Workspace</small></div></div>
        <nav class="ws-nav">${NAV.map(([k, label, d]) => `<a href="#${k}" data-nav="${k}">${icon(d)}<span>${label}</span></a>`).join('')}</nav>
        <div class="ws-side-foot"><span class="ws-privacy">${icon('M12 3l8 3v6c0 4.5-3.4 8.3-8 9-4.6-.7-8-4.5-8-9V6z', 16)}Private to your business</span><button type="button" class="ws-link" data-act="signout">Sign out</button></div>
      </aside>
      <div class="ws-body">
        <header class="ws-top">
          <a class="ws-top-brand" href="#home" aria-label="Home">${brandMark(p)}</a>
          <h1 class="ws-title" id="ws-title">Home</h1>
          <label class="ws-search"><span class="vh">Search your workspace</span>${icon('M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14M21 21l-4.3-4.3', 18)}<input id="ws-search" type="search" placeholder="Search tasks, customers, bills…" autocomplete="off"></label>
          <button type="button" class="ws-btn ws-new" data-act="new-menu" aria-label="Add new" aria-haspopup="dialog">${icon('M12 5v14M5 12h14', 18)}<span>New</span></button>
        </header>
        <main class="ws-main" id="ws-main" tabindex="-1"></main>
      </div>
      <nav class="ws-tabs" aria-label="Main sections">${TABS.map(([k, label]) => `<a href="#${k}" data-tab="${k}">${icon(k === 'more' ? MORE_ICON : iconOf(k), 22)}<span>${label}</span></a>`).join('')}</nav>
      <div class="ws-sheet-wrap" id="ws-sheet" hidden></div>
      <div class="ws-tip" id="ws-tip" role="status" hidden></div>
    </div>`;
    applyTheme(root, p);
    root.querySelector('#ws-search').addEventListener('input', e => { searchQ = e.target.value.trim(); draw(); });
    window.BLAssistant?.attach({
      app: root.querySelector('.ws-app'), call, pilotId: ctx.pilot.id, toast: ctx.toast,
      saved: rec => { const i = S.records.findIndex(r => r.type === rec.type && r.id === rec.id); if (i >= 0) S.records[i] = rec; else S.records.push(rec); draw(); },
    });
  }
  const TITLES = { home: 'Home', tasks: 'Tasks', projects: 'Projects', team: 'Team', 'money-in': 'Money in', 'money-out': 'Money out', pnl: 'Profit & loss', risks: 'Risks', plan: 'Plan & results', settings: 'Settings', more: 'More' };
  function draw() {
    const main = root.querySelector('#ws-main');
    if (!main) return;
    const r = searchQ.length >= 2 ? 'search' : route;
    root.querySelector('#ws-title').textContent = r === 'search' ? 'Search' : TITLES[route] || 'Home';
    root.querySelectorAll('[data-nav]').forEach(a => a.classList.toggle('on', a.dataset.nav === route));
    const group = ['money-in', 'money-out', 'pnl'].includes(route) ? 'money-in' : ['home', 'tasks', 'risks'].includes(route) ? route : 'more';
    root.querySelectorAll('[data-tab]').forEach(a => { const on = a.dataset.tab === group; a.classList.toggle('on', on); on ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'); });
    main.innerHTML = (PAGES[r] || PAGES.home)();
    after[r]?.(main);
  }
  function go() {
    const h = (location.hash || '#home').slice(1).split('?')[0];
    route = TITLES[h] ? h : 'home';
    window.blLog?.('ws_view', { s: route });
    draw();
    root.querySelector('#ws-main')?.scrollTo?.(0, 0);
    window.scrollTo(0, 0);
  }

  /* ---------- shared bits ---------- */
  const lede = text => `<p class="ws-lede">${text}</p>`;
  const chip = (text, tone = '') => `<span class="ws-chip ${tone}">${esc(text)}</span>`;
  const empty = (text, type, extra = '') => `<div class="ws-empty"><p>${text}</p><div class="ws-row">${type ? `<button type="button" class="ws-btn primary" data-new="${type}">Add ${NAMES[type]}</button>` : ''}${extra}</div></div>`;
  const importHint = '<a class="ws-btn ghost" href="#settings" data-import-link>Request help importing data</a>';
  const moneyTabs = () => `<div class="ws-seg" role="tablist">${[['money-in', 'Money in'], ['money-out', 'Money out'], ['pnl', 'Profit & loss']].map(([k, l]) => `<a href="#${k}" class="${route === k ? 'on' : ''}" role="tab" aria-selected="${route === k}">${l}</a>`).join('')}</div>`;
  const listSearch = (key, ph) => `<label class="ws-filter-q"><span class="vh">${ph}</span>${icon('M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14M21 21l-4.3-4.3', 16)}<input type="search" data-q="${key}" value="${esc(ui.listQ[key] || '')}" placeholder="${ph}"></label>`;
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
      ...stuck.filter(t => !isOverdueTask(t)).map(t => ({ tone: 'warn', label: 'Stuck', text: t.title, sub: t.assignee || 'No one assigned', edit: t })),
      ...invLateL.map(i => ({ tone: 'bad', label: 'Payment late', text: `${i.customer} owes ${money(i.amount)}`, sub: dueText(i.due), edit: i })),
      ...billsLate.map(b => ({ tone: 'bad', label: 'Bill late', text: `${b.supplier}: ${money(b.amount)}`, sub: dueText(b.due), edit: b })),
      ...hot.map(r => ({ tone: 'warn', label: 'Risk happening', text: r.title, sub: r.next_step || 'Agree the next step', edit: r })),
    ];
    const months = lastMonths(6);
    const hasMoney = months.some(m => m.income || m.costs);
    const hasInvoices = all('invoice').length > 0, hasBills = all('bill').length > 0;
    const hasFigures = hasInvoices || hasBills || all('entry').length > 0;
    const nudge = S.login && !S.login.hasPassword ? `<section class="ws-card ws-nudge"><div><h3>Choose a password</h3><p class="ws-muted">Then you can sign in any time at <b>${esc(S.login.url.replace(/^https?:\/\//, ''))}</b> without waiting for an email link.</p></div><a class="ws-btn primary" href="#settings">Set password</a></section>` : '';
    return `<section class="ws-hello"><h2>Good to see you${S.profile.companyName ? `, ${esc(S.profile.companyName)}` : ''}.</h2>${lede('Everything for running your business in one place. Start with what needs attention, then keep tasks, money and risks up to date.')}</section>
      ${nudge}
      <div class="ws-tiles">
        ${tile('Open tasks', open.length, late.length ? `${late.length} late` : stuck.length ? `${stuck.length} stuck` : 'None late', late.length ? 'bad' : '', '#tasks')}
        ${tile('Customers owe you', hasInvoices ? money(sum(invs)) : '—', !hasInvoices ? 'No invoices yet' : invLateL.length ? `${money(sum(invLateL))} is late` : `${invs.length} unpaid invoice${invs.length === 1 ? '' : 's'}`, invLateL.length ? 'bad' : '', '#money-in')}
        ${tile('Bills due in 14 days', hasBills ? money(sum(billsSoon)) : '—', !hasBills ? 'No bills yet' : billsLate.length ? `${billsLate.length} already late` : `${billsSoon.length} bill${billsSoon.length === 1 ? '' : 's'}`, billsLate.length ? 'bad' : '', '#money-out')}
        ${tile('Profit this month', hasFigures ? money(month.profit) : '—', hasFigures ? `${money(month.income)} revenue · ${money(month.costs)} costs` : 'No figures yet', month.profit < 0 ? 'bad' : '', '#pnl')}
      </div>
      <div class="ws-grid2">
        <section class="ws-card"><div class="ws-card-head"><h3>Needs attention</h3>${attention.length ? chip(String(attention.length)) : ''}</div>
          ${attention.length ? `<ul class="ws-attn">${attention.slice(0, 8).map((a, i) => `<li><button type="button" data-attn="${i}"><span class="ws-chip ${a.tone}">${a.label}</span><span class="t">${esc(a.text)}</span><small>${esc(a.sub)}</small></button></li>`).join('')}</ul>` : '<p class="ws-ok">Nothing is late or stuck. Nice.</p>'}
        </section>
        <section class="ws-card"><div class="ws-card-head"><h3>Your plan</h3><a class="ws-link" href="#plan">Open</a></div>
          <p class="ws-muted">${esc(S.plan.workflow?.name || 'Your action plan')}</p>
          <div class="ws-meter" role="img" aria-label="${planDone} of ${planT.length} plan tasks done"><i style="width:${planT.length ? Math.round(planDone / planT.length * 100) : 0}%"></i></div>
          <p class="ws-small">${planDone} of ${planT.length} plan tasks done · ${risks.filter(r => r.status !== 'handled').length} risks being watched</p>
          ${hot.length ? `<p class="ws-small bad">${hot.length} risk${hot.length === 1 ? ' is' : 's are'} happening now. Check the agreed next step.</p>` : ''}
        </section>
      </div>
      <section class="ws-card"><div class="ws-card-head"><h3>Revenue and costs, last 6 months</h3><a class="ws-link" href="#pnl">Profit & loss</a></div>
        <p class="ws-small">Includes invoices sent and bills recorded, even when unpaid. This shows profit, not your bank balance. “Customers owe you” and “Bills due” show outstanding amounts.</p>
        ${hasMoney ? barChart(months) : `<p class="ws-muted">Add invoices and bills to compare revenue and costs each month.</p><div class="ws-row"><button type="button" class="ws-btn" data-new="invoice">Add invoice</button><button type="button" class="ws-btn" data-new="bill">Add bill</button>${importHint}</div>`}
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
    const bars = months.map((m, i) => { const cx = padL + cw * i + cw / 2; return `<g>${bar(cx - bw - 1, m.income, 'inc')}${bar(cx + 1, m.costs, 'cost')}<text class="xl" x="${cx}" y="${H - 8}" text-anchor="middle">${m.label}</text><rect class="hit" data-m="${i}" x="${padL + cw * i}" y="0" width="${cw}" height="${H}" tabindex="0" aria-label="${esc(m.long)}: ${money(m.income)} revenue, ${money(m.costs)} costs, ${m.profit < 0 ? 'loss' : 'profit'} ${money(Math.abs(m.profit))}"/></g>`; }).join('');
    return `<div class="ws-chart" data-months='${esc(JSON.stringify(months.map(m => [m.long, m.income, m.costs, m.profit])))}'>
      <div class="ws-legend"><span><i class="inc"></i>Revenue</span><span><i class="cost"></i>Costs</span></div>
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Revenue and costs for the last 6 months, including unpaid invoices and bills"><g class="grid">${grid}</g>${bars}</svg>
      <div class="ws-charttip" hidden></div>
      <details class="ws-table-toggle"><summary>Show as a table</summary><table class="ws-table"><thead><tr><th>Month</th><th>Revenue</th><th>Costs</th><th>Profit</th></tr></thead><tbody>${months.map(m => `<tr><td>${esc(m.long)}</td><td>${money(m.income)}</td><td>${money(m.costs)}</td><td class="${m.profit < 0 ? 'bad' : ''}">${money(m.profit)}</td></tr>`).join('')}</tbody></table></details>
    </div>`;
  }
  function niceStep(raw) { const p = 10 ** Math.floor(Math.log10(raw || 1)); const n = raw / p; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p; }
  function wireChart(main) {
    const c = main.querySelector('.ws-chart'); if (!c) return;
    const data = JSON.parse(c.dataset.months); const tip = c.querySelector('.ws-charttip');
    const show = el => { const [label, inc, cost, profit] = data[+el.dataset.m]; tip.innerHTML = `<strong>${esc(label)}</strong><span><i class="inc"></i>Revenue ${money(inc)}</span><span><i class="cost"></i>Costs ${money(cost)}</span><span>${profit < 0 ? 'Loss' : 'Profit'} ${money(Math.abs(profit))}</span>`; tip.hidden = false; const cr = c.getBoundingClientRect(), r = el.getBoundingClientRect(); tip.style.left = `${Math.min(cr.width - 170, Math.max(0, r.left - cr.left + r.width / 2 - 80))}px`; c.querySelectorAll('.hit').forEach(h => h.classList.toggle('on', h === el)); };
    const hide = () => { tip.hidden = true; c.querySelectorAll('.hit').forEach(h => h.classList.remove('on')); };
    c.querySelectorAll('.hit').forEach(h => { h.addEventListener('mouseenter', () => show(h)); h.addEventListener('focus', () => show(h)); h.addEventListener('click', () => show(h)); h.addEventListener('blur', hide); });
    c.querySelector('svg').addEventListener('mouseleave', hide);
  }

  /* Tasks: a board like Monday or Jira on bigger screens, a simple list on phones. */
  PAGES.tasks = () => {
    const f = ui.taskFilter, people = [...new Set(all('task').map(t => t.assignee).filter(Boolean))].sort();
    const tasks = all('task').filter(t => matchQ(t, f.q) && (!f.project || t.project === f.project) && (!f.who || t.assignee === f.who)).sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));
    const cols = Object.entries(L.task);
    const card = t => `<article class="ws-task ${t.priority === 'high' ? 'hi' : ''}" draggable="true" data-id="${t.id}" tabindex="0">
        <p class="t">${esc(t.title)}</p>
        <div class="m">${t.assignee ? `<span class="who" title="${esc(t.assignee)}">${esc(initials(t.assignee))}</span>` : '<span class="who none" title="No one assigned">?</span>'}${t.due ? `<span class="${isOverdueTask(t) ? 'late' : ''}">${esc(dueText(t.due, t.status === 'done'))}</span>` : ''}${t.project ? `<span class="pj">${esc(projName(t.project))}</span>` : ''}${t.priority === 'high' ? '<span class="pr">High</span>' : ''}</div>
        <label class="ws-qs"><span class="vh">Status</span><select data-status="${t.id}">${cols.map(([k, l]) => `<option value="${k}" ${t.status === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      </article>`;
    const tools = `<div class="ws-tools">${listSearch('task', 'Search tasks')}
      <select data-tf="project" aria-label="Project"><option value="">All projects</option>${all('project').map(p => `<option value="${p.id}" ${f.project === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select>
      <select data-tf="who" aria-label="Person"><option value="">Everyone</option>${people.map(p => `<option ${f.who === p ? 'selected' : ''}>${esc(p)}</option>`).join('')}</select>
      <div class="ws-seg small"><button type="button" data-view="board" class="${ui.taskView === 'board' ? 'on' : ''}">Board</button><button type="button" data-view="list" class="${ui.taskView === 'list' ? 'on' : ''}">List</button></div>
      <button type="button" class="ws-btn primary" data-new="task">Add task</button></div>`;
    if (!all('task').length) return lede('Tasks are the jobs your team needs to do. Give each one a person and a due date.') + empty('No tasks yet.', 'task', importHint);
    const body = ui.taskView === 'board'
      ? `<div class="ws-board">${cols.map(([k, l]) => { const list = tasks.filter(t => t.status === k); return `<section class="ws-col s-${k}" data-col="${k}"><header><span class="ws-dot"></span>${l}<b>${list.length}</b></header><div class="ws-col-list">${list.map(card).join('') || '<p class="ws-col-empty">Drop a task here</p>'}</div><button type="button" class="ws-add-in" data-new="task" data-preset='{"status":"${k}"}'>+ Add</button></section>`; }).join('')}</div>`
      : `<div class="ws-list">${cols.map(([k, l]) => { const list = tasks.filter(t => t.status === k); return list.length ? `<section class="ws-group s-${k}"><h3><span class="ws-dot"></span>${l} <b>${list.length}</b></h3>${list.map(card).join('')}</section>` : ''; }).join('') || '<p class="ws-muted">No tasks match your search.</p>'}</div>`;
    return lede('Tasks are the jobs your team needs to do. Move a task along as the work happens.') + tools + body;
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
    if (!all('project').length) return lede('A project is a piece of work for a customer, such as an order, a contract or an event.') + empty('No projects yet.', 'project', importHint);
    return lede('A project is a piece of work for a customer. See its tasks and whether it is making money.') + `<div class="ws-tools">${listSearch('project', 'Search projects')}<button type="button" class="ws-btn primary" data-new="project">Add project</button></div>
      <div class="ws-cards">${list.map(p => {
        const ts = all('task').filter(t => t.project === p.id), done = ts.filter(t => t.status === 'done').length;
        const f = pnl('1900-01-01', '2200-12-31', p.id);
        return `<button type="button" class="ws-card ws-pcard" data-edit="${p.id}"><div class="ws-card-head"><h3>${esc(p.name)}</h3>${chip(L.project[p.status] || p.status, p.status === 'active' ? 'good' : p.status === 'on_hold' ? 'warn' : '')}</div>
          <p class="ws-muted">${esc(p.customer || 'No customer set')}${p.end ? ` · ends ${fmtDate(p.end)}` : ''}</p>
          <div class="ws-meter"><i style="width:${ts.length ? Math.round(done / ts.length * 100) : 0}%"></i></div>
          <dl class="ws-dl"><div><dt>Tasks</dt><dd>${done}/${ts.length} done</dd></div><div><dt>Value</dt><dd>${p.value != null ? money(p.value) : '–'}</dd></div><div><dt>Profit so far</dt><dd class="${f.profit < 0 ? 'bad' : ''}">${money(f.profit)}</dd></div></dl></button>`;
      }).join('') || '<p class="ws-muted">No projects match your search.</p>'}</div>`;
  };

  PAGES.team = () => {
    const q = ui.listQ.member || '';
    const list = all('member').filter(m => matchQ(m, q));
    if (!all('member').length) return lede('Your team directory: add people so you can assign work. Only the business owner can sign in; adding a person does not give them an account or workspace access.') + empty('No one added yet.', 'member');
    return lede('Your team directory: we started this list from the roles in your plan. Add names when you are ready. Only the business owner can sign in; adding a person does not give them an account or workspace access.') + `<div class="ws-tools">${listSearch('member', 'Search team')}<button type="button" class="ws-btn primary" data-new="member">Add person</button></div>
      <div class="ws-table-wrap"><table class="ws-table ws-click"><thead><tr><th>Name</th><th>Role</th><th>Open tasks</th><th class="hide-s">Contact</th></tr></thead><tbody>${list.map(m => {
        const open = all('task').filter(t => t.status !== 'done' && (t.assigneeId ? t.assigneeId === m.id : t.assignee && [m.name, m.role].map(v => (v || '').toLowerCase()).includes(t.assignee.toLowerCase())));
        return `<tr data-edit="${m.id}" tabindex="0"><td><span class="who">${esc(initials(m.name))}</span>${esc(m.name)}</td><td>${esc(m.role || '')}</td><td>${open.length}${open.some(isOverdueTask) ? ' ' + chip('Late', 'bad') : ''}</td><td class="hide-s">${esc(m.email || m.phone || '')}</td></tr>`;
      }).join('')}</tbody></table></div>`;
  };

  function aging(list, dateOf) {
    const b = [['Not due yet', 0], ['1–30 days late', 0], ['31–60 days late', 0], ['Over 60 days late', 0]];
    for (const r of list) { const d = r.due ? daysBetween(r.due, today()) : (dateOf(r) ? daysBetween(dateOf(r), today()) - 30 : 0); b[d <= 0 ? 0 : d <= 30 ? 1 : d <= 60 ? 2 : 3][1] += Number(r.amount) || 0; }
    return b;
  }
  PAGES['money-in'] = () => {
    const invs = all('invoice'), open = invs.filter(invOpen);
    const q = ui.listQ.invoice || '', f = ui.invFilter;
    const list = invs.filter(i => matchQ(i, q) && (f === 'all' || (f === 'open' ? invOpen(i) : f === 'late' ? invLate(i) : i.status === f))).sort((a, b) => (a.due || a.issued || '9999').localeCompare(b.due || b.issued || '9999'));
    const head = moneyTabs() + lede('Money in: the invoices you send to customers. Mark one as paid when the money arrives.');
    if (!invs.length) return head + empty('No invoices yet.', 'invoice', importHint);
    const ag = aging(open, invDate);
    return head + `<div class="ws-tiles">${ag.map(([l, v], i) => tile(l, money(v), '', i >= 2 && v ? 'bad' : i === 1 && v ? 'warn' : '')).join('')}</div>
      <div class="ws-tools">${listSearch('invoice', 'Search customers or numbers')}<select data-flt="invFilter" aria-label="Show">${[['open', 'Waiting for payment'], ['late', 'Late'], ['paid', 'Paid'], ['draft', 'Draft'], ['all', 'All']].map(([k, l]) => `<option value="${k}" ${f === k ? 'selected' : ''}>${l}</option>`).join('')}</select><button type="button" class="ws-btn primary" data-new="invoice">Add invoice</button></div>
      ${moneyTable(list, 'invoice')}`;
  };
  PAGES['money-out'] = () => {
    const bills = all('bill'), open = bills.filter(billOpen);
    const q = ui.listQ.bill || '', f = ui.billFilter;
    const list = bills.filter(b => matchQ(b, q) && (f === 'all' || (f === 'open' ? billOpen(b) : f === 'late' ? billLate(b) : b.status === f))).sort((a, b) => (a.due || a.date || '9999').localeCompare(b.due || b.date || '9999'));
    const head = moneyTabs() + lede('Money out: the bills you need to pay suppliers, rent, salaries and so on. Mark one as paid once you pay it.');
    if (!bills.length) return head + empty('No bills yet.', 'bill', importHint);
    const s7 = addDays(today(), 7), s30 = addDays(today(), 30);
    return head + `<div class="ws-tiles">${tile('Late', money(sum(open.filter(billLate))), '', open.some(billLate) ? 'bad' : '')}${tile('Due in 7 days', money(sum(open.filter(b => b.due && b.due >= today() && b.due <= s7))))}${tile('Due in 30 days', money(sum(open.filter(b => b.due && b.due >= today() && b.due <= s30))))}${tile('All unpaid', money(sum(open)))}</div>
      <div class="ws-tools">${listSearch('bill', 'Search suppliers or categories')}<select data-flt="billFilter" aria-label="Show">${[['open', 'Not paid yet'], ['late', 'Late'], ['paid', 'Paid'], ['all', 'All']].map(([k, l]) => `<option value="${k}" ${f === k ? 'selected' : ''}>${l}</option>`).join('')}</select><button type="button" class="ws-btn primary" data-new="bill">Add bill</button></div>
      ${moneyTable(list, 'bill')}`;
  };
  function moneyTable(list, type) {
    if (!list.length) return '<p class="ws-muted">Nothing matches.</p>';
    const inv = type === 'invoice';
    return `<div class="ws-table-wrap"><table class="ws-table ws-click"><thead><tr><th>${inv ? 'Customer' : 'Supplier'}</th><th class="num">Amount</th><th>${inv ? 'Due' : 'Pay by'}</th><th class="hide-s">${inv ? 'Project' : 'Category'}</th><th>Status</th><th><span class="vh">Action</span></th></tr></thead><tbody>${list.map(r => {
      const late = inv ? invLate(r) : billLate(r), paid = r.status === 'paid';
      return `<tr data-edit="${r.id}" tabindex="0"><td><strong>${esc(inv ? r.customer : r.supplier)}</strong>${r.number ? `<small>#${esc(r.number)}</small>` : ''}</td><td class="num">${money(r.amount)}</td><td class="${late ? 'bad' : ''}">${esc(paid ? (r.paid_on ? `Paid ${fmtDate(r.paid_on)}` : 'Paid') : dueText(r.due) || '–')}</td><td class="hide-s">${esc(inv ? projName(r.project) : r.category || '')}</td><td>${chip(late ? 'Late' : L[type][r.status], paid ? 'good' : late ? 'bad' : '')}</td><td>${paid || r.status === 'draft' ? '' : `<button type="button" class="ws-btn small" data-paid="${r.id}">Mark paid</button>`}</td></tr>`;
    }).join('')}</tbody></table></div>`;
  }
  after['money-in'] = after['money-out'] = main => {
    main.querySelectorAll('[data-flt]').forEach(s => s.addEventListener('change', () => { ui[s.dataset.flt] = s.value; draw(); }));
    main.querySelectorAll('[data-paid]').forEach(b => b.addEventListener('click', e => { e.stopPropagation(); const r = byId(b.dataset.paid); quickSave(r.type, r.id, { status: 'paid', paid_on: today() }, 'Marked as paid.'); }));
  };

  PAGES.pnl = () => {
    const [from, to, label] = periodRange(ui.pnlPeriod);
    const r = pnl(from, to);
    const rows = obj => Object.entries(obj).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<tr><td>${esc(k)}</td><td class="num">${money(v)}</td></tr>`).join('') || '<tr><td colspan="2" class="ws-muted">Nothing in this period</td></tr>';
    const projects = all('project').map(p => ({ p, ...pnl(from, to, p.id) })).filter(x => x.income || x.costs);
    const ents = all('entry').filter(e => e.date >= from && e.date <= to).sort((a, b) => b.date.localeCompare(a.date));
    return moneyTabs() + lede('Profit and loss compares invoiced revenue and recorded costs. It includes unpaid invoices and bills, plus other income and costs you enter. It is not a cash-flow report or your bank balance.') + `
      <div class="ws-tools"><select data-period aria-label="Period">${[['this_month', 'This month'], ['last_month', 'Last month'], ['this_quarter', 'This quarter'], ['this_year', 'This year'], ['all', 'All time']].map(([k, l]) => `<option value="${k}" ${ui.pnlPeriod === k ? 'selected' : ''}>${l}</option>`).join('')}</select><button type="button" class="ws-btn" data-new="entry" data-preset='{"kind":"income"}'>Add other income</button><button type="button" class="ws-btn" data-new="entry" data-preset='{"kind":"cost"}'>Add other cost</button></div>
      <div class="ws-tiles three">${tile(`Revenue · ${label}`, money(r.income))}${tile(`Costs · ${label}`, money(r.costs))}${tile(r.profit < 0 ? 'Loss' : 'Profit', money(Math.abs(r.profit)), r.income ? `${Math.round(r.profit / r.income * 100)}% of revenue` : '', r.profit < 0 ? 'bad' : 'good')}</div>
      <div class="ws-grid2"><section class="ws-card"><h3>Revenue by type</h3><table class="ws-table">${rows(r.incCats)}<tfoot><tr><td>Total</td><td class="num">${money(r.income)}</td></tr></tfoot></table></section>
      <section class="ws-card"><h3>Costs by category</h3><table class="ws-table">${rows(r.costCats)}<tfoot><tr><td>Total</td><td class="num">${money(r.costs)}</td></tr></tfoot></table></section></div>
      ${projects.length ? `<section class="ws-card"><h3>By project</h3><div class="ws-table-wrap"><table class="ws-table"><thead><tr><th>Project</th><th class="num">Revenue</th><th class="num">Costs</th><th class="num">Profit</th></tr></thead><tbody>${projects.map(x => `<tr><td>${esc(x.p.name)}</td><td class="num">${money(x.income)}</td><td class="num">${money(x.costs)}</td><td class="num ${x.profit < 0 ? 'bad' : ''}">${money(x.profit)}</td></tr>`).join('')}</tbody></table></div></section>` : ''}
      <section class="ws-card"><div class="ws-card-head"><h3>Other income and costs</h3></div><p class="ws-small">For things without an invoice or bill, such as cash sales or bank fees.</p>
      ${ents.length ? `<div class="ws-table-wrap"><table class="ws-table ws-click"><tbody>${ents.map(e => `<tr data-edit="${e.id}" tabindex="0"><td>${fmtDate(e.date)}</td><td>${esc(e.category)}${e.note ? `<small>${esc(e.note)}</small>` : ''}</td><td>${chip(L.entry[e.kind])}</td><td class="num">${money(e.amount)}</td></tr>`).join('')}</tbody></table></div>` : '<p class="ws-muted">None in this period.</p>'}</section>`;
  };
  after.pnl = main => { main.querySelector('[data-period]').addEventListener('change', e => { ui.pnlPeriod = e.target.value; draw(); }); };

  const LVI = { low: 0, medium: 1, high: 2 };
  PAGES.risks = () => {
    const risks = all('risk'), live = risks.filter(r => r.status !== 'handled');
    const q = ui.listQ.risk || '';
    const list = risks.filter(r => matchQ(r, q)).sort((a, b) => ({ triggered: 0, watching: 1, handled: 2 }[a.status] - { triggered: 0, watching: 1, handled: 2 }[b.status]) || (LVI[b.impact] * 3 + LVI[b.likelihood]) - (LVI[a.impact] * 3 + LVI[a.likelihood]));
    const head = lede('Risks are things that could hurt the business. For each one, agree the early sign to watch for and what you will do. Your plan already added the main ones.');
    if (!risks.length) return head + empty('No risks added yet.', 'risk');
    const cell = (li, im) => { const n = live.filter(r => LVI[r.likelihood] === li && LVI[r.impact] === im).length; return `<div class="c lv${li + im}" role="gridcell" aria-label="${['Low', 'Medium', 'High'][li]} likelihood, ${['low', 'medium', 'high'][im]} impact: ${n}"><b>${n || ''}</b></div>`; };
    return head + `<div class="ws-grid2 risk-top"><section class="ws-card"><h3>Risk map</h3><p class="ws-small">Stronger colour means watch more closely. Numbers show how many risks sit in each square.</p>
        <div class="ws-heat" role="grid" aria-label="Risks by likelihood and impact"><span class="ay">How likely</span>${[2, 1, 0].map(li => `<span class="yl">${['Low', 'Med', 'High'][li]}</span>${[0, 1, 2].map(im => cell(li, im)).join('')}`).join('')}<span></span><span></span>${['Low', 'Med', 'High'].map(l => `<span class="xl">${l}</span>`).join('')}<span class="ax">How much it would hurt</span></div></section>
      <div class="ws-tiles two">${tile('Happening now', live.filter(r => r.status === 'triggered').length, 'Follow the agreed next step', live.some(r => r.status === 'triggered') ? 'bad' : '')}${tile('Being watched', live.filter(r => r.status === 'watching').length)}${tile('High impact', live.filter(r => r.impact === 'high').length)}${tile('Handled', risks.filter(r => r.status === 'handled').length, '', 'good')}</div></div>
      <div class="ws-tools">${listSearch('risk', 'Search risks')}<button type="button" class="ws-btn primary" data-new="risk">Add risk</button></div>
      <div class="ws-risks">${list.map(r => `<article class="ws-card ws-risk s-${r.status}" data-edit="${r.id}" tabindex="0"><div class="ws-card-head"><h3>${esc(r.title)}</h3>${chip(L.risk[r.status], r.status === 'triggered' ? 'bad' : r.status === 'handled' ? 'good' : '')}</div>
        ${r.watch_for ? `<p><span class="k">Watch for</span>${esc(r.watch_for)}</p>` : ''}${r.next_step ? `<p><span class="k">What we do</span>${esc(r.next_step)}</p>` : ''}
        <div class="ws-row"><span class="ws-small">${esc(r.owner || 'No owner')} · ${LV[r.likelihood]} likelihood · ${LV[r.impact]} impact${r.last_seen ? ` · seen ${fmtDate(r.last_seen)}` : ''}</span><span class="sp"></span>${r.status === 'watching' ? `<button type="button" class="ws-btn small" data-risk="${r.id}" data-to="triggered">It’s happening</button>` : ''}${r.status === 'triggered' ? `<button type="button" class="ws-btn small" data-risk="${r.id}" data-to="handled">Mark handled</button>` : ''}${r.status === 'handled' ? `<button type="button" class="ws-btn small ghost" data-risk="${r.id}" data-to="watching">Watch again</button>` : ''}</div></article>`).join('') || '<p class="ws-muted">No risks match your search.</p>'}</div>`;
  };
  after.risks = main => main.querySelectorAll('[data-risk]').forEach(b => b.addEventListener('click', e => { e.stopPropagation(); quickSave('risk', b.dataset.risk, { status: b.dataset.to, ...(b.dataset.to === 'triggered' ? { last_seen: today() } : {}) }, b.dataset.to === 'triggered' ? 'Marked as happening. Follow the next step.' : 'Risk updated.'); }));

  PAGES.plan = () => {
    const p = S.plan, ms = p.measures || [];
    return lede('Your action plan and the results you agreed to track. The workspace keeps the plan’s tasks and risks up to date.') + `
      <section class="ws-card"><div class="ws-card-head"><h3>${esc(p.workflow?.name || 'Your plan')}</h3>${chip(`Version ${p.planVersion || 1}`)}</div>${p.workflow?.why ? `<p class="ws-muted">${esc(p.workflow.why)}</p>` : ''}
        <div class="ws-row"><button type="button" class="ws-btn primary" data-act="legacy">Update results</button><a class="ws-btn ghost" href="/onboard">Read the full plan</a></div></section>
      <section class="ws-card"><h3>Results you are tracking</h3>${ms.length ? `<div class="ws-table-wrap"><table class="ws-table"><thead><tr><th>Measure</th><th class="num">Start</th><th class="num">Now</th><th class="hide-s">How to measure</th></tr></thead><tbody>${ms.map(m => `<tr><td>${esc(m.name)}</td><td class="num">${m.baseline ?? '–'}${m.baseline != null && m.unit ? ' ' + esc(m.unit) : ''}</td><td class="num">${m.actual ?? '–'}</td><td class="hide-s">${esc(m.howToMeasure || '')}</td></tr>`).join('')}</tbody></table></div>` : '<p class="ws-muted">No measures in your plan.</p>'}<p class="ws-small">Tap “Update results” to record your starting and current figures.</p></section>
      ${p.roles?.length ? `<section class="ws-card"><h3>Who does what</h3><dl class="ws-roles">${p.roles.map(r => `<div><dt>${esc(r.role)}</dt><dd>${esc(r.responsibilities)}</dd></div>`).join('')}</dl></section>` : ''}`;
  };

  PAGES.more = () => `<nav class="ws-more">${NAV.map(([k, l, d]) => `<a href="#${k}">${icon(d)}<span>${l}</span></a>`).join('')}<button type="button" data-act="signout">${icon('M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M10 17l5-5-5-5M15 12H3')}<span>Sign out</span></button></nav>`;

  PAGES.settings = () => {
    const p = S.profile, o = S.options;
    const L = S.login;
    const importLabels = { new: 'Request received', in_progress: 'Being reviewed / in progress', done: 'Request closed', declined: 'Not proceeding' };
    const imports = (S.imports || []).map(r => `<li><strong>${esc(r.systems || 'Import help')}</strong><br><span class="ws-small">${esc(importLabels[r.status] || r.status)} · ${esc(fmtDate(r.created_at?.slice(0, 10)))}</span>${r.what ? `<p>${esc(r.what)}</p>` : ''}</li>`).join('');
    const signin = L ? `<section class="ws-card" id="signin"><h3>Sign-in</h3>
      <p class="ws-muted">Your workspace address: <b>${esc(L.url.replace(/^https?:\/\//, ''))}</b>. ${L.hasPassword ? 'A password is set. You can change it here.' : 'Choose a password so you can sign in there without an email link.'}</p>
      <form id="ws-password" class="ws-form"><div class="ws-f"><label for="pw-email">Email</label><input id="pw-email" name="email" type="email" maxlength="200" autocomplete="username" value="${esc(L.email || '')}" ${L.emailLocked ? 'readonly' : 'required'}></div>
      <div class="ws-f"><label for="pw-new">${L.hasPassword ? 'New password' : 'Password'}</label><input id="pw-new" name="password" type="password" minlength="10" maxlength="200" autocomplete="new-password" required aria-describedby="pw-hint"><small class="ws-small" id="pw-hint">At least 10 characters. A short phrase is easy to remember.</small></div>
      <div class="ws-row"><button class="ws-btn small ghost" type="button" data-password-toggle aria-controls="pw-new" aria-pressed="false">Show password</button><button class="ws-btn primary" type="submit">${L.hasPassword ? 'Change password' : 'Save password'}</button></div></form><button class="ws-link" type="button" data-copy-address>Copy workspace address</button></section>` : '';
    const business = `<section class="ws-card"><h3>Your business</h3><form id="ws-profile" class="ws-form">${profileFields(p, o)}<div class="ws-row"><button class="ws-btn primary" type="submit">Save changes</button></div></form></section>`;
    const ai = `<section class="ws-card"><h3>Optional AI check-up</h3><p class="ws-muted" id="ai-checkup-help">If you enable this, a weekly check-up sends your plan and workspace records to our AI provider to suggest what needs attention. Your messages to the assistant also use those records. Fixed checks for overdue work and payments do not use AI.</p><form id="ws-ai-preference" class="ws-form"><label class="ws-row"><input type="checkbox" id="ai-checkup-enabled" aria-describedby="ai-checkup-help" ${p.aiCheckupEnabled === true ? 'checked' : ''}> Enable the weekly AI check-up</label><button class="ws-btn" type="submit">Save AI preference</button><p class="ws-small" role="status" id="ai-preference-status"></p></form></section>`;
    return (L && !L.hasPassword ? signin + business : business + signin) + ai + `
      <section class="ws-card" id="import"><h3>Request help importing data</h3><p class="ws-muted">Keep your customers, invoices or tasks in Excel, Zoho, QuickBooks, Tally or another system? Tell us what you want to move. Our team will review your request and agree the next steps by email. No data is imported by submitting this form.</p>
        <form id="ws-import" class="ws-form"><div class="ws-f"><label for="im-sys">Where is your data today?</label><input id="im-sys" name="systems" maxlength="300" placeholder="For example Excel and Zoho Books" required></div>
        <div class="ws-f"><label for="im-what">What do you want moved?</label><input id="im-what" name="what" maxlength="300" placeholder="For example customers, unpaid invoices, open tasks"></div>
        <div class="ws-f"><label for="im-size">Roughly how many records?</label><select id="im-size" name="size"><option value="">Not sure</option><option>Under 100</option><option>100 to 1,000</option><option>1,000 to 10,000</option><option>More than 10,000</option></select></div>
        <div class="ws-f"><label for="im-det">Anything else we should know?</label><textarea id="im-det" name="details" maxlength="2000" rows="3"></textarea></div>
        <div class="ws-row"><button class="ws-btn primary" type="submit">Send request</button></div><p class="ws-small" id="im-done" role="status" hidden></p></form><h4>Your requests</h4><ul id="owner-import-requests">${imports || '<li class="ws-small" id="owner-import-empty">No import-help requests yet.</li>'}</ul><p class="ws-small">These statuses track the help request. They do not confirm that data has been imported or checked. File transfer, a preview and your approval must be agreed separately before data is added.</p></section>
      <section class="ws-card"><h3>Financial records in early access</h3><p class="ws-muted">This is a management tracker. It does not calculate VAT/GST, reconcile bank transactions or provide partial-payment workflows. Keep your accounting records for those details. Revenue and cost views include unpaid invoices and bills; they do not show your bank balance.</p></section>
      <section class="ws-card"><h3>Your data</h3><p class="ws-muted">Download your workspace profile and business records here. Your onboarding page also exports your conversation, action plans and assistant history. Deleting your onboarding removes the workspace; separate access, service-request and usage records are retained as described in the privacy notice.</p><div class="ws-row"><a class="ws-btn" href="/api/ws/export" download>Download my workspace</a><a class="ws-btn" href="/onboard">Onboarding and full data controls</a><a class="ws-btn ghost" href="/privacy">Privacy notice</a><button type="button" class="ws-btn ghost" data-act="signout">Sign out</button></div></section>`;
  };
  after.settings = main => {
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
      try { S.profile = (await call('/api/ws/profile', { aiCheckupEnabled: main.querySelector('#ai-checkup-enabled').checked })).profile; status.textContent = S.profile.aiCheckupEnabled ? 'Weekly AI check-up enabled.' : 'Weekly AI check-up disabled. Fixed alerts remain available.'; }
      catch (error) { if (!error.quiet) status.textContent = error.message; }
      finally { busy = false; button.disabled = false; }
    });
    wireProfileFields(main.querySelector('#ws-profile'), true);
    main.querySelector('#ws-profile').addEventListener('submit', async e => {
      e.preventDefault(); if (busy) return;
      const body = readProfile(e.target);
      busy = true; const b = e.target.querySelector('[type=submit]'); b.disabled = true; b.textContent = 'Saving…';
      try { S.profile = (await call('/api/ws/profile', body)).profile; setMoney(); ctx.toast('Saved.'); shell(); draw(); }
      catch (err) { if (!err.quiet) ctx.toast(err.message); } finally { busy = false; if (b.isConnected) { b.disabled = false; b.textContent = 'Save changes'; } }
    });
    main.querySelector('#ws-import').addEventListener('submit', async e => {
      e.preventDefault(); if (busy) return;
      const body = Object.fromEntries(new FormData(e.target));
      if (!body.systems.trim()) { e.target.querySelector('#im-sys').focus(); ctx.toast('Tell us where your data is today.'); return; }
      busy = true; const b = e.target.querySelector('[type=submit]'); b.disabled = true; b.textContent = 'Sending…';
      try { const sent = await call('/api/ws/import-request', body); S.imports ||= []; S.imports.unshift({ id: sent.id, ...body, status: 'new', created_at: new Date().toISOString() }); main.querySelector('#owner-import-empty')?.remove(); main.querySelector('#owner-import-requests').insertAdjacentHTML('afterbegin', `<li><strong>${esc(body.systems)}</strong><br><span class="ws-small">Request received</span></li>`); const d = e.target.querySelector('#im-done'); d.textContent = 'Request sent. Our team will review it and email you to agree the next steps. No data has been imported yet.'; d.hidden = false; b.textContent = 'Request sent'; window.blTrack?.('import_request'); }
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
    if (location.hash.includes('import') || ui.jumpImport) { ui.jumpImport = false; main.querySelector('#import').scrollIntoView({ block: 'start' }); }
  };

  PAGES.search = () => {
    const q = searchQ.toLowerCase();
    const hits = S.records.filter(r => matchQ(r, q)).slice(0, 60);
    const title = r => r.title || r.name || r.customer || r.supplier || r.category;
    const where = { member: 'Team', project: 'Project', task: 'Task', invoice: 'Money in', bill: 'Money out', entry: 'Other income or cost', risk: 'Risk' };
    return hits.length ? `<ul class="ws-results">${hits.map(r => `<li><button type="button" data-edit="${r.id}"><span class="ws-chip">${where[r.type]}</span><span class="t">${esc(title(r))}</span>${r.amount != null ? `<small>${money(r.amount)}</small>` : ''}</button></li>`).join('')}</ul>` : `<p class="ws-muted">Nothing found for “${esc(searchQ)}”.</p>`;
  };

  /* ---------- forms ---------- */
  function fieldHtml(type, [key, label, kind, req, opts, hint], rec) {
    const v = rec?.[key] ?? DEFAULTS[type]?.[key] ?? '';
    const id = `f-${key}`, r = req ? 'required' : '';
    const lab = `<label for="${id}">${label}${req ? '' : ' <span class="opt">optional</span>'}</label>`;
    let input;
    if (kind === 'area') input = `<textarea id="${id}" name="${key}" rows="3" ${r}>${esc(v)}</textarea>`;
    else if (kind === 'select') input = `<select id="${id}" name="${key}">${Object.entries(opts).map(([k, l]) => `<option value="${k}" ${v === k ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
    else if (kind === 'project') input = `<select id="${id}" name="${key}"><option value="">None</option>${all('project').map(p => `<option value="${p.id}" ${v === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select>`;
    else if (kind === 'money') input = `<div class="ws-money"><span>${esc(S.profile.currency)}</span><input id="${id}" name="${key}" inputmode="decimal" value="${esc(v)}" ${r} pattern="[0-9.,\\-]*" autocomplete="off"></div>`;
    else if (kind === 'person') input = `<input id="${id}" name="${key}" list="ws-people" value="${esc(v)}" autocomplete="off">`;
    else if (kind === 'category') input = `<input id="${id}" name="${key}" list="ws-cats" value="${esc(v)}" ${r} autocomplete="off">`;
    else input = `<input id="${id}" name="${key}" type="${kind === 'date' ? 'date' : kind === 'email' ? 'email' : kind === 'tel' ? 'tel' : 'text'}" value="${esc(v)}" ${r} ${kind === 'email' ? 'autocomplete="off"' : ''}>`;
    return `<div class="ws-f ${kind === 'area' ? 'wide' : ''}">${lab}${input}${hint ? `<small>${hint}</small>` : ''}</div>`;
  }
  function openForm(type, rec, preset = {}) {
    const sheet = root.querySelector('#ws-sheet');
    const people = [...new Set([...all('member').flatMap(m => [m.name, m.role]), ...all('task').map(t => t.assignee)].filter(Boolean))];
    const cats = [...new Set([...all('bill').map(b => b.category), ...all('entry').map(e => e.category), 'Salaries', 'Rent', 'Materials', 'Software', 'Marketing', 'Transport', 'Cash sale'].filter(Boolean))];
    const data = rec || { ...preset };
    sheet.innerHTML = `<div class="ws-scrim" data-close></div><form class="ws-sheet" role="dialog" aria-modal="true" aria-labelledby="ws-sheet-title" novalidate>
      <header><h2 id="ws-sheet-title">${rec ? 'Edit' : 'Add'} ${NAMES[type]}</h2><button type="button" class="ws-x" data-close aria-label="Close">${icon('M6 6l12 12M18 6L6 18')}</button></header>
      <div class="ws-sheet-body">${FIELDS[type].map(f => fieldHtml(type, f, data)).join('')}<p class="ws-err" role="alert" hidden></p></div>
      <datalist id="ws-people">${people.map(p => `<option value="${esc(p)}">`).join('')}</datalist><datalist id="ws-cats">${cats.map(c => `<option value="${esc(c)}">`).join('')}</datalist>
      <footer>${rec ? '<button type="button" class="ws-btn ghost danger" data-del>Delete</button>' : ''}<span class="sp"></span><button type="button" class="ws-btn ghost" data-close>Cancel</button><button type="submit" class="ws-btn primary">${rec ? 'Save' : 'Add'}</button></footer></form>`;
    sheet.hidden = false;
    const form = sheet.querySelector('form'), err = sheet.querySelector('.ws-err');
    const original = JSON.stringify([...new FormData(form)]);
    let saving = false;
    const dirty = () => JSON.stringify([...new FormData(form)]) !== original;
    const unload = e => { if (saving || dirty()) { e.preventDefault(); e.returnValue = ''; } };
    window.addEventListener('beforeunload', unload);
    const close = (restore = true) => { focusScope.release(restore); sheet.hidden = true; sheet.innerHTML = ''; window.removeEventListener('beforeunload', unload); };
    const dismiss = () => {
      if (saving) { ctx.toast('Please wait until saving finishes.'); return; }
      if (!dirty() || confirm('Discard your unsaved changes?')) close();
    };
    const focusScope = modal(sheet, { initial: () => form.querySelector('input,textarea,select'), dismiss, onRelease: () => window.removeEventListener('beforeunload', unload) });
    sheet.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', dismiss));
    const setPending = pending => {
      saving = pending; busy = pending; form.setAttribute('aria-busy', String(pending));
      form.querySelectorAll('input,textarea,select,button').forEach(el => { el.disabled = pending; });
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
      const body = Object.fromEntries(new FormData(form));
      if (type === 'task') {
        const matches = all('member').filter(m => [m.name, m.role].some(v => v && v.toLowerCase() === String(body.assignee || '').trim().toLowerCase()));
        const linked = matches.find(m => m.id === rec?.assigneeId);
        body.assigneeId = linked?.id || (matches.length === 1 ? matches[0].id : null);
      }
      if (rec?.revision !== undefined) body.revision = rec.revision;
      form.querySelectorAll('[aria-invalid]').forEach(el => { el.removeAttribute('aria-invalid'); el.removeAttribute('aria-describedby'); });
      const missing = FIELDS[type].find(([k, , , req]) => req && !String(body[k] || '').trim());
      if (missing) { showError(`Please fill in “${missing[1]}”.`, form.querySelector(`[name=${missing[0]}]`)); return; }
      const invalidEmail = [...form.querySelectorAll('[type=email]')].find(el => !el.validity.valid);
      if (invalidEmail) { showError('Enter a valid email address.', invalidEmail); return; }
      for (const [k, , kind] of FIELDS[type]) if (kind === 'money' && body[k] !== '' && !Number.isFinite(Number(String(body[k]).replace(/,/g, '')))) { showError('Enter the amount as a number, for example 1500.', form.querySelector(`[name=${k}]`)); return; }
      err.hidden = true;
      setPending(true); const b = form.querySelector('[type=submit]'); b.textContent = 'Saving…';
      try {
        const res = await call(rec ? `/api/ws/r/${type}/${rec.id}` : `/api/ws/r/${type}`, body);
        upsert(res.record); close(false); draw(); focusScope.restore(); window.blLog?.(rec ? 'ws_record_saved' : 'ws_record_added', { s: type }); ctx.toast(rec ? 'Saved.' : `${NAMES[type][0].toUpperCase() + NAMES[type].slice(1)} added.`);
      } catch (x) { if (!x.quiet) { showError(x.message); if (x.status === 409 && rec) showConflict(); } } finally { saving = false; busy = false; if (b.isConnected) { setPending(false); b.textContent = rec ? 'Save' : 'Add'; if (!err.hidden) form.querySelector('input,textarea,select')?.focus(); } }
    });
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
    const items = [['task', 'Task'], ['invoice', 'Invoice (money in)'], ['bill', 'Bill (money out)'], ['entry', 'Other income or cost'], ['project', 'Project'], ['member', 'Team member'], ['risk', 'Risk']];
    sheet.innerHTML = `<div class="ws-scrim" data-close></div><div class="ws-sheet ws-menu" role="dialog" aria-modal="true" aria-label="Add something new"><header><h2>Add new</h2><button type="button" class="ws-x" data-close aria-label="Close">${icon('M6 6l12 12M18 6L6 18')}</button></header><div class="ws-sheet-body">${items.map(([t, l]) => `<button type="button" class="ws-menu-item" data-pick="${t}">${l}</button>`).join('')}</div></div>`;
    sheet.hidden = false;
    const close = () => { focusScope.release(); sheet.hidden = true; sheet.innerHTML = ''; };
    const focusScope = modal(sheet, { initial: () => sheet.querySelector('[data-pick]'), dismiss: close });
    sheet.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', close));
    sheet.querySelectorAll('[data-pick]').forEach(b => b.addEventListener('click', () => openForm(b.dataset.pick)));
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
      want('cur') ? `<div class="ws-f"><label for="pf-cur">Currency</label><select id="pf-cur" name="currency">${o.currencies.map(c => `<option ${p.currency === c ? 'selected' : ''}>${c}</option>`).join('')}</select></div>` : '',
      want('theme') ? `<fieldset class="ws-f ws-choice"><legend>Look</legend>${['dark', 'light'].map(t => `<label><input type="radio" name="theme" value="${t}" ${(p.theme || 'dark') === t ? 'checked' : ''}><span class="sw sw-${t}"></span>${t === 'dark' ? 'Dark' : 'Light'}</label>`).join('')}</fieldset>
        <fieldset class="ws-f ws-choice"><legend>Colour</legend>${o.accents.map(a => `<label><input type="radio" name="accent" value="${a}" ${(p.accent || 'mono') === a ? 'checked' : ''}><span class="sw ac-${a}"></span>${ACCENT_LABEL[a]}</label>`).join('')}</fieldset>` : '',
    ].join('');
  }
  function readProfile(form) {
    const d = Object.fromEntries(new FormData(form));
    const out = {};
    for (const k of ['companyName', 'teamSize', 'currency', 'theme', 'accent']) if (k in d) out[k] = d[k];
    if ('logo' in d) out.logo = d.logo || null;
    return out;
  }
  function wireProfileFields(form, live) {
    const file = form.querySelector('#pf-logo');
    file?.addEventListener('change', async () => {
      const f = file.files[0]; if (!f) return;
      try {
        const url = await shrinkImage(f);
        form.querySelector('[name=logo]').value = url;
        form.querySelector('.ws-logo-prev').innerHTML = `<img class="ws-logo" src="${url}" alt="">`;
        form.querySelector('[data-logo-clear]').hidden = false;
      } catch (e) { ctx.toast(e.message); }
      file.value = '';
    });
    form.querySelector('[data-logo-clear]')?.addEventListener('click', e => { form.querySelector('[name=logo]').value = ''; form.querySelector('.ws-logo-prev').innerHTML = brandMark({ companyName: form.querySelector('[name=companyName]')?.value || S?.profile?.companyName }); e.target.hidden = true; });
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

  /* ---------- first-time setup ---------- */
  function setup() {
    const o = S.options;
    const p = { companyName: S.profile?.companyName || ctx.pilot.businessName || '', teamSize: S.profile?.teamSize || '2-5', currency: S.profile?.currency || 'AED', theme: S.profile?.theme || 'dark', accent: S.profile?.accent || 'mono', logo: S.profile?.logo || null, ...(S.setupDraft || {}) };
    const pr = ctx.pilot.project || {};
    const needProject = ctx.pilot.status !== 'active';
    const steps = [
      ['Your business', 'Confirm these details, then choose one project. Logo and appearance can be changed later in Settings.', ['name', 'size', 'cur']],
      ...(needProject ? [['Your first project', 'Pick one real piece of work to run with your plan, such as an order or a contract.', ['project']]] : []),
    ];
    let i = Math.min(steps.length - 1, Math.max(0, Number(S.setupDraft?.step) || 0)), draftTimer, draftQueue = Promise.resolve();
    const persistDraft = () => {
      clearTimeout(draftTimer);
      const snapshot = { companyName: p.companyName, teamSize: p.teamSize, currency: p.currency, projectName: p.projectName || '', startDate: p.startDate || '', step: i };
      const save = draftQueue.catch(() => {}).then(async () => {
        const status = root.querySelector('#setup-save'); if (status) status.textContent = 'Saving setup…';
        const response = await call('/api/ws/setup-draft', snapshot); S.setupDraft = response.setupDraft;
        const current = root.querySelector('#setup-save'); if (current) current.textContent = 'Setup saved. You can return on this device or use your sign-in link.';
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
        <div class="ws-form">${part[0] === 'project' ? `<div class="ws-f"><label for="pj-name">Project name</label><input id="pj-name" name="projectName" maxlength="160" value="${esc(p.projectName || pr.name || '')}" placeholder="${esc(projectExample())}" required aria-describedby="pj-hint"><small id="pj-hint">${esc(projectHint())}</small></div><div class="ws-f"><label for="pj-start">Start date</label><input id="pj-start" name="startDate" type="date" value="${esc(p.startDate || pr.startDate || today())}" required><small>We set a review date three months later.</small></div>` : profileFields(p, o, part)}</div>
        <p class="ws-small" id="setup-save" role="status">${S.setupDraft ? 'Your saved setup is ready to continue.' : 'Your setup is saved as you go.'}</p><p class="ws-err" role="alert" hidden></p>
        <div class="ws-row">${i ? '<button type="button" class="ws-btn ghost" data-back>Back</button>' : ''}<span class="sp"></span><button type="submit" class="ws-btn primary">${i === steps.length - 1 ? 'Open my workspace' : 'Continue'}</button></div>
        <p class="ws-small ws-center">Private owner workspace. <a href="/privacy">How your information is used</a>.</p>
      </form></div>`;
      const form = root.querySelector('form'), err = form.querySelector('.ws-err');
      wireProfileFields(form, root);
      const collect = () => Object.assign(p, readProfileLoose(form));
      form.addEventListener('input', () => {
        collect(); clearTimeout(draftTimer);
        const status = root.querySelector('#setup-save'); status.textContent = 'Unsaved changes…';
        draftTimer = setTimeout(() => persistDraft().catch(error => { if (!error.quiet && root.querySelector('#setup-save')) root.querySelector('#setup-save').textContent = 'Setup could not be saved. Keep this page open and try Continue again.'; }), 500);
      });
      form.querySelector('[data-back]')?.addEventListener('click', async () => {
        if (busy) return; busy = true; collect(); i--;
        try { await persistDraft(); paint(); } catch (error) { i++; if (!error.quiet) { err.textContent = error.message; err.hidden = false; } } finally { busy = false; }
      });
      form.addEventListener('submit', async e => {
        e.preventDefault(); if (busy) return;
        Object.assign(p, readProfileLoose(form));
        if (part.includes('name') && !p.companyName.trim()) { err.textContent = 'Add your company name.'; err.hidden = false; form.querySelector('#pf-name').focus(); return; }
        if (part[0] === 'project' && (!String(p.projectName || '').trim() || !p.startDate)) { err.textContent = 'Add a project name and start date.'; err.hidden = false; return; }
        busy = true; const b = form.querySelector('[type=submit]'); b.disabled = true; b.textContent = 'Setting up…';
        try {
          await persistDraft();
          if (i < steps.length - 1) { const previous = i; i++; try { await persistDraft(); } catch (error) { i = previous; throw error; } busy = false; paint(); return; }
          if (needProject) ctx.adopt((await call('/api/pilot/setup', { projectName: p.projectName.trim(), startDate: p.startDate, revision: ctx.pilot.revision })).pilot);
          const res = await call('/api/ws/setup', { companyName: p.companyName.trim(), logo: p.logo || null, teamSize: p.teamSize, currency: p.currency, theme: p.theme, accent: p.accent });
          if (res.pilot) ctx.adopt(res.pilot);
          S.profile = res.profile; S.records = res.records; busy = false;
          window.blTrack?.('workspace_setup');
          await ctx.reload();
        } catch (x) { busy = false; if (!x.quiet) { err.textContent = x.message; err.hidden = false; b.disabled = false; b.textContent = i === steps.length - 1 ? 'Open my workspace' : 'Continue'; } }
      });
      setTimeout(() => form.querySelector('input:not([type=hidden]):not([type=file]),select')?.focus(), 30);
    };
    paint();
  }
  function readProfileLoose(form) {
    const d = Object.fromEntries(new FormData(form)); delete d['pf-logo'];
    if ('logo' in d) d.logo = d.logo || null;
    return d;
  }

  /* ---------- start ---------- */
  let wired = false;
  async function start(c) {
    ctx = c;
    root = c.mount;
    root.classList.add('ws');
    window.BLAssistant?.reset();
    root.innerHTML = '<div class="ws-loading">Opening your workspace…</div>';
    try { const [ws, li] = await Promise.all([call('/api/ws'), call('/api/pilot/login-details').catch(() => ({}))]); S = ws; S.login = li.login || null; }
    catch (x) { if (!x.quiet) root.innerHTML = `<div class="ws-loading"><p>We could not open your workspace just now.</p><button type="button" class="ws-btn" data-retry>Try again</button></div>`; root.querySelector('[data-retry]')?.addEventListener('click', () => start(c)); return; }
    setMoney();
    if (!S.profile?.setupDone) { setup(); return; }
    shell();
    if (!wired) {
      wired = true;
      window.addEventListener('hashchange', () => { if (root.isConnected && S?.profile?.setupDone && root.querySelector('.ws-app')) { searchQ = ''; const s = root.querySelector('#ws-search'); if (s) s.value = ''; go(); } });
      root.addEventListener('click', e => {
        const t = e.target.closest('[data-new],[data-edit],[data-act],[data-import-link]');
        if (!t || !root.contains(t)) return;
        if (t.dataset.new) { e.preventDefault(); openForm(t.dataset.new, null, t.dataset.preset ? JSON.parse(t.dataset.preset) : {}); }
        else if (t.dataset.edit) { const r = byId(t.dataset.edit); if (r) openForm(r.type, r); }
        else if (t.dataset.act === 'signout') ctx.signOut();
        else if (t.dataset.act === 'legacy') ctx.openLegacy();
        else if (t.dataset.act === 'new-menu') newMenu();
        else if ('importLink' in t.dataset) { ui.jumpImport = true; if (route === 'settings') { e.preventDefault(); draw(); } }
      });
      root.addEventListener('keydown', e => { const t = e.target.closest?.('tr[data-edit],article[data-edit]'); if (t && e.key === 'Enter' && e.target === t) { const r = byId(t.dataset.edit); if (r) openForm(r.type, r); } });
      root.addEventListener('input', e => { const k = e.target.dataset?.q; if (!k) return; if (k === 'task') ui.taskFilter.q = e.target.value; ui.listQ[k] = e.target.value; const pos = e.target.selectionStart; draw(); const n = root.querySelector(`[data-q="${k}"]`); n?.focus(); try { n?.setSelectionRange(pos, pos); } catch {} });
    }
    go();
  }
  window.BLWorkspace = { start, modal, releaseModal: () => activeModal?.release(false) };
})();
