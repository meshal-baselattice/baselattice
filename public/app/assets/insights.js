/* Owner dashboard, reports and expenses. Everything is worked out in the browser from the saved
   records (invoices with lines, payments, products, consignment notes, bills and cost entries).
   No AI and no extra server calls. Reports export to CSV, which Excel opens. */
(() => {
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pad = n => String(n).padStart(2, '0');
  const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const today = () => iso(new Date());
  const r2 = n => Math.round((Number(n) || 0) * 100) / 100;
  const n0 = v => Number(v) || 0;
  const monthKey = d => String(d || '').slice(0, 7);
  const monthLabel = k => { const [y, m] = k.split('-').map(Number); return new Intl.DateTimeFormat('en-GB', { month: 'short', year: '2-digit' }).format(new Date(y, m - 1, 15)); };
  const addMonths = (k, n) => { const [y, m] = k.split('-').map(Number); const d = new Date(y, m - 1 + n, 15); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; };
  const monthEnd = k => { const [y, m] = k.split('-').map(Number); return iso(new Date(y, m, 0)); };
  const fmtDate = v => { if (!v) return ''; const d = new Date(`${v}T12:00:00`); return Number.isNaN(d.getTime()) ? '' : new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(d); };

  let A = null;
  const ui = { report: 'sales-month', period: 'this-month', from: '', to: '', customer: '', expMonth: '' };
  const recs = type => A.S.records.filter(r => r.type === type && !r.deleting);

  /* ---------- the numbers ---------- */
  const paidAmt = r => r2((r.payments || []).filter(p => p.kind !== 'write_off').reduce((a, p) => a + n0(p.amount), 0));
  const offAmt = r => r2((r.payments || []).filter(p => p.kind === 'write_off').reduce((a, p) => a + n0(p.amount), 0));
  const bal = r => r.status === 'paid' ? 0 : Math.max(0, r2(n0(r.amount) - paidAmt(r) - offAmt(r)));
  const sales = () => recs('invoice').filter(i => i.status !== 'draft');
  const saleDay = i => i.issued || String(i.created_at || '').slice(0, 10);
  const net = i => n0(i.subtotal ?? i.amount);
  const inRange = (d, from, to) => d && d >= from && d <= to;
  const linesOf = i => (i.lines || []).map(l => ({ ...l, total: r2(n0(l.qty) * n0(l.price)) }));
  /* Money received in a period: payments on invoices, plus invoices marked paid by hand. */
  function collected(from, to) {
    let t = 0;
    for (const i of sales()) {
      for (const p of i.payments || []) if (p.kind !== 'write_off' && inRange(p.date, from, to)) t += n0(p.amount);
      if (i.status === 'paid' && !(i.payments || []).length && inRange(i.paid_on || saleDay(i), from, to)) t += n0(i.amount);
    }
    for (const r of recs('receipt')) if (inRange(r.date, from, to)) t += n0(r.unapplied ?? (r.applied ? 0 : r.amount));
    return r2(t);
  }
  function salesIn(from, to) { return sales().filter(i => inRange(saleDay(i), from, to)); }
  /* Credit notes in a period: net value taken off sales, and the cost of goods put back on the shelf. */
  function creditsIn(from, to) {
    const list = recs('credit_note').filter(c => inRange(c.date, from, to));
    const cost = list.reduce((a, c) => a + (c.lines || []).filter(l => l.restocked && l.cost != null && l.cost !== '').reduce((x, l) => x + n0(l.qty) * n0(l.cost), 0), 0);
    return { net: r2(list.reduce((a, c) => a + n0(c.subtotal ?? c.amount), 0)), cost: r2(cost), n: list.length };
  }
  function cogs(list) {
    let cost = 0, unknown = 0;
    for (const i of list) for (const l of i.lines || []) { if (l.cost === null || l.cost === undefined || l.cost === '') unknown += n0(l.qty); else cost += n0(l.qty) * n0(l.cost); }
    return { cost: r2(cost), unknown };
  }
  const expenseRows = () => [
    ...recs('entry').filter(e => e.kind === 'cost').map(e => ({ id: e.id, type: 'entry', date: e.date, category: e.category || 'Other', amount: n0(e.amount), note: e.note || '', paid: true })),
    ...recs('bill').filter(b => (b.category || '') !== 'Stock').map(b => ({ id: b.id, type: 'bill', date: b.date || String(b.created_at || '').slice(0, 10), category: b.category || 'Supplier bills', amount: r2(A.cur.conv(b.amount, b, A.cur.sell())), note: [b.supplier, b.number, (b.currency || A.cur.sell()) !== A.cur.sell() ? `${b.currency} ${n0(b.amount).toFixed(2)}` : ''].filter(Boolean).join(' · '), paid: bal(b) <= 0 })),
  ];
  function topBy(list, keyFn, valFn, n = 5) {
    const m = new Map();
    for (const x of list) { const k = keyFn(x); if (!k) continue; m.set(k, r2((m.get(k) || 0) + valFn(x))); }
    return [...m].sort((a, b) => b[1] - a[1]).slice(0, n);
  }
  const consignValue = () => recs('consignment').filter(c => c.status === 'open').reduce((a, c) => a + (c.lines || []).reduce((s, l) => s + Math.max(0, n0(l.qty) - n0(l.sold) - n0(l.returned)) * n0(l.price), 0), 0);

  /* Profit and loss for a period, the one calculation behind the report, the dashboard and Rodo's card. */
  function pnlData(from, to) {
    const list = salesIn(from, to), cr = creditsIn(from, to), gross0 = r2(list.reduce((a, i) => a + net(i), 0)), sales = r2(gross0 - cr.net);
    const g = cogs(list); g.cost = r2(g.cost - cr.cost);
    const other = r2(recs('entry').filter(e => e.kind === 'income' && inRange(e.date, from, to)).reduce((a, e) => a + n0(e.amount), 0));
    const exp = expenseRows().filter(e => inRange(e.date, from, to));
    const byCat = topBy(exp, e => e.category, e => e.amount, 50), expTotal = r2(exp.reduce((a, e) => a + e.amount, 0));
    const gross = r2(sales - g.cost);
    return { from, to, invoices: list.length, cr, gross0, sales, g, other, byCat, expTotal, gross, profit: r2(gross + other - expTotal), margin: sales ? Math.round(gross / sales * 100) : null };
  }
  /* Rodo's P&L card: this month so far against last month, from saved records (no AI). */
  function pnlCard(api) {
    A = api;
    const t = today(), mk = monthKey(t), lk = addMonths(mk, -1);
    const m = pnlData(`${mk}-01`, t), l = pnlData(`${lk}-01`, monthEnd(lk));
    if (!m.invoices && !l.invoices && !m.expTotal && !l.expTotal) return { text: 'There are no sales or expenses recorded yet, so there is no profit to show. Invoices and expenses you record appear here.', html: `<div class="rc-links"><a class="rc-pill" href="#wholesale">New invoice</a><a class="rc-pill" href="#expenses">Add an expense</a></div>` };
    const ch = (a, b) => !b ? '' : `${a >= b ? '↑' : '↓'} ${Math.abs(Math.round((a - b) / Math.abs(b) * 100))}% vs ${monthLabel(lk)}`;
    const tone = v => v < 0 ? 'bad' : 'good';
    const row = (label, a, b, cls = '') => `<tr class="${cls}"><td>${label}</td><td class="num ${a < 0 ? 'bad' : ''}">${A.money(a)}</td><td class="num hide-s ${b < 0 ? 'bad' : ''}">${A.money(b)}</td></tr>`;
    const top = [...new Set([...m.byCat.map(x => x[0]), ...l.byCat.map(x => x[0])])].slice(0, 4);
    const restM = r2(m.expTotal - top.reduce((a, k) => a + (m.byCat.find(x => x[0] === k)?.[1] || 0), 0)), restL = r2(l.expTotal - top.reduce((a, k) => a + (l.byCat.find(x => x[0] === k)?.[1] || 0), 0));
    const table = `<div class="ws-table-wrap"><table class="ws-table rc-pnl"><thead><tr><th>${esc(monthLabel(mk))} so far</th><th class="num">This month</th><th class="num hide-s">${esc(monthLabel(lk))}</th></tr></thead><tbody>
      ${m.cr.n || l.cr.n ? row('Sales', m.gross0, l.gross0) + row('Returns & credits', -m.cr.net, -l.cr.net) : ''}
      ${row(m.cr.n || l.cr.n ? 'Net sales' : 'Sales (before tax)', m.sales, l.sales, 'b')}
      ${row('Cost of goods sold', -m.g.cost, -l.g.cost)}
      ${row('Gross profit', m.gross, l.gross, 'b')}
      ${m.other || l.other ? row('Other income', m.other, l.other) : ''}
      ${top.map(k => row(`Expense: ${esc(k)}`, -(m.byCat.find(x => x[0] === k)?.[1] || 0), -(l.byCat.find(x => x[0] === k)?.[1] || 0))).join('')}
      ${restM || restL ? row('Other expenses', -restM, -restL) : ''}
      ${row('Net profit', m.profit, l.profit, 'b rc-total')}
    </tbody></table></div>`;
    const warn = [m.g.unknown && `${m.g.unknown} unit${m.g.unknown === 1 ? ' was' : 's were'} sold this month without a cost price, so cost of goods and profit are understated. Add cost prices to your products.`,
      m.expTotal > m.gross && m.gross > 0 && `Expenses (${A.money(m.expTotal)}) are higher than gross profit (${A.money(m.gross)}) so far this month.`].filter(Boolean);
    const text = `This month so far: net sales ${A.money(m.sales)}, gross profit ${A.money(m.gross)}${m.margin != null ? ` (${m.margin}% margin)` : ''}, and ${m.profit < 0 ? 'a net loss' : 'net profit'} of ${A.money(Math.abs(m.profit))} after ${A.money(m.expTotal)} of expenses.`;
    ui.report = 'pnl'; ui.period = 'this-month';
    return { text, html: `<div class="rc-stats">${rcStat('Net sales', A.money(m.sales), ch(m.sales, l.sales) || 'this month', m.sales >= l.sales ? 'good' : 'bad')}${rcStat('Gross profit', A.money(m.gross), m.margin != null ? `${m.margin}% margin` : '', tone(m.gross))}${rcStat('Net profit', A.money(m.profit), `last month ${A.money(l.profit)}`, tone(m.profit))}</div>
      ${table}${warn.map(w => `<div class="rc-alert"><b>Check</b><p>${esc(w)}</p></div>`).join('')}
      <div class="rc-links"><a class="rc-pill" href="#reports">Full P&amp;L report</a><a class="rc-pill" href="#expenses">Expenses</a><a class="rc-pill" href="#dashboard">Dashboard</a></div>` };
  }
  const rcStat = (k, v, sub = '', tone = '') => `<div class="rc-stat"><span>${k}</span><b class="${tone}">${v}</b>${sub ? `<small class="${tone}">${sub}</small>` : ''}</div>`;

  /* ---------- dashboard ---------- */
  function bars(points) {
    const max = Math.max(1, ...points.map(p => p.v));
    const W = 960, H = 150, bw = W / points.length;
    return `<svg class="in-chart" viewBox="0 0 ${W} ${H + 34}" role="img" aria-label="Sales by month: ${points.map(p => `${p.label} ${A.money(p.v)}`).join(', ')}">${points.map((p, i) => { const h = Math.round(p.v / max * H); const x = i * bw + bw * 0.18, w = bw * 0.64; return `<g><rect x="${x}" y="${H - h}" width="${w}" height="${Math.max(h, p.v ? 2 : 0)}" rx="6" class="${i === points.length - 1 ? 'now' : ''}"></rect><text x="${x + w / 2}" y="${H + 16}" text-anchor="middle">${esc(p.label)}</text>${p.v ? `<text x="${x + w / 2}" y="${Math.max(12, H - h - 6)}" text-anchor="middle" class="v">${esc(Math.round(p.v).toLocaleString('en-GB'))}</text>` : ''}</g>`; }).join('')}</svg>`;
  }
  const pct = (a, b) => !b ? (a ? 'new this month' : '') : `${a >= b ? '▲' : '▼'} ${Math.abs(Math.round((a - b) / b * 100))}% vs last month`;
  function dashboard(api) {
    A = api;
    const t = today(), mk = monthKey(t), from = `${mk}-01`, prevK = addMonths(mk, -1), pFrom = `${prevK}-01`, pTo = monthEnd(prevK);
    const thisM = salesIn(from, t), lastM = salesIn(pFrom, pTo);
    const c1 = creditsIn(from, t);
    const s1 = r2(thisM.reduce((a, i) => a + net(i), 0) - c1.net), s0 = r2(lastM.reduce((a, i) => a + net(i), 0) - creditsIn(pFrom, pTo).net);
    const open = sales().filter(i => bal(i) > 0), late = open.filter(i => i.due && i.due < t);
    const products = recs('product');
    const atCost = r2(products.reduce((a, p) => a + Math.max(0, n0(p.stock)) * n0(p.cost), 0));
    const atRetail = r2(products.reduce((a, p) => a + Math.max(0, n0(p.stock)) * n0(p.retail_price || p.price), 0));
    const noCost = products.filter(p => n0(p.stock) > 0 && !n0(p.cost)).length;
    const low = products.filter(p => p.status !== 'paused' && p.reorder_at != null && p.stock != null && n0(p.stock) <= n0(p.reorder_at));
    const week = iso(new Date(Date.now() + 7 * 864e5));
    const toPay = recs('bill').filter(b => bal(b) > 0 && (!b.due || b.due <= week));
    const g = cogs(thisM); g.cost = r2(g.cost - c1.cost);
    const trend = Array.from({ length: 6 }, (_, k) => { const key = addMonths(mk, k - 5); return { label: monthLabel(key), v: r2(salesIn(`${key}-01`, monthEnd(key)).reduce((a, i) => a + net(i), 0)) }; });
    const topC = topBy(thisM, i => i.customer, net), topP = topBy(thisM.flatMap(linesOf), l => l.name, l => l.total);
    const list = (rows, empty) => rows.length ? `<ol class="in-top">${rows.map(([k, v], i) => `<li><span class="in-rank">${i + 1}</span><span class="in-name">${esc(k)}</span><b>${A.money(v)}</b></li>`).join('')}</ol>` : `<p class="ws-muted">${empty}</p>`;
    return `<p class="ws-lede">Your business at a glance, from your saved invoices, payments and stock. Updated as you work.</p>
      <div class="ws-tiles in-tiles">
        ${A.tile('Sales this month', A.money(s1), pct(s1, s0), s1 >= s0 ? 'good' : '', '#reports')}
        ${A.tile('Collected this month', A.money(collected(from, t)))}
        ${A.tile('To collect', A.money(open.reduce((a, i) => a + bal(i), 0)), `${open.length} open invoice${open.length === 1 ? '' : 's'}`, '', '#wholesale')}
        ${A.tile('Overdue', A.money(late.reduce((a, i) => a + bal(i), 0)), `${late.length} late`, late.length ? 'bad' : '')}
        ${A.tile('Gross profit this month', g.cost || !g.unknown ? A.money(r2(s1 - g.cost)) : '–', g.unknown ? `cost missing on ${g.unknown} unit${g.unknown === 1 ? '' : 's'}` : s1 ? `${Math.round((s1 - g.cost) / s1 * 100)}% margin` : '', g.unknown ? 'warn' : '')}
        ${A.tile('Stock value', A.money(atRetail), `at retail · ${atCost ? `${A.money(atCost)} at cost` : 'add cost prices to see cost value'}${noCost && atCost ? ` · ${noCost} without cost` : ''}`)}
        ${A.tile('Stock at shops', A.money(r2(consignValue())), 'on consignment', '', '#consignment')}
        ${A.tile('Low on stock', String(low.length), low.slice(0, 2).map(p => esc(p.name)).join(', '), low.length ? 'warn' : '', '#products')}
        ${A.tile('To pay suppliers', A.money(r2(toPay.reduce((a, b) => a + A.cur.conv(bal(b), b, A.cur.buy()), 0)), A.cur.buy()), 'due this week or late', toPay.length ? 'warn' : '', '#money-out')}
      </div>
      <div class="in-grid">
        <section class="ws-card in-wide"><div class="ws-card-head"><h3>Sales, last 6 months</h3><a class="ws-link" href="#reports">Reports</a></div>${bars(trend)}</section>
        <section class="ws-card"><div class="ws-card-head"><h3>Top customers this month</h3></div>${list(topC, 'No sales yet this month.')}</section>
        <section class="ws-card"><div class="ws-card-head"><h3>Top products this month</h3></div>${list(topP, 'Product sales show here once you invoice with product lines.')}</section>
      </div>`;
  }

  /* ---------- reports ---------- */
  const REPORTS = [
    ['sales-month', 'Sales by month'], ['sales-customer', 'Sales by customer'], ['sales-product', 'Sales by product'], ['sales-category', 'Sales by category & brand'],
    ['register', 'Sales register (all invoices)'], ['pnl', 'Profit & loss'], ['expenses', 'Expenses by category'], ['stock', 'Stock on hand & value'],
    ['receivables', 'Who owes you'], ['statement', 'Customer statement'],
  ];
  const PERIODS = [['this-month', 'This month'], ['last-month', 'Last month'], ['this-quarter', 'Last 3 months'], ['this-year', 'This year'], ['all', 'All time'], ['custom', 'Choose dates']];
  function range() {
    const t = today(), mk = monthKey(t);
    if (ui.period === 'last-month') { const k = addMonths(mk, -1); return [`${k}-01`, monthEnd(k)]; }
    if (ui.period === 'this-quarter') return [`${addMonths(mk, -2)}-01`, t];
    if (ui.period === 'this-year') return [`${t.slice(0, 4)}-01-01`, t];
    if (ui.period === 'all') return ['0000-01-01', '9999-12-31'];
    if (ui.period === 'custom') return [ui.from || `${mk}-01`, ui.to || t];
    return [`${mk}-01`, t];
  }
  /* Each report: { cols: [label, align?], rows: [[...]], total?: [...], note? } */
  function build(kind, from, to) {
    const list = salesIn(from, to);
    const m = v => A.money(v);
    if (kind === 'sales-month') {
      const by = new Map();
      for (const i of list) { const k = monthKey(saleDay(i)); const x = by.get(k) || { n: 0, net: 0, tax: 0, total: 0 }; x.n++; x.net += net(i); x.tax += n0(i.tax); x.total += n0(i.amount); by.set(k, x); }
      const rows = [...by].sort((a, b) => a[0].localeCompare(b[0])).map(([k, x]) => [monthLabel(k), x.n, r2(x.net), r2(x.tax), r2(x.total)]);
      return { cols: [['Month'], ['Invoices', 'num'], ['Sales', 'money'], ['Tax', 'money'], ['Total', 'money']], rows, total: ['Total', rows.reduce((a, r) => a + r[1], 0), ...[2, 3, 4].map(c => r2(rows.reduce((a, r) => a + r[c], 0)))] };
    }
    if (kind === 'sales-customer') {
      const by = new Map();
      for (const i of list) { const x = by.get(i.customer) || { n: 0, net: 0, owed: 0 }; x.n++; x.net += net(i); x.owed += bal(i); by.set(i.customer, x); }
      const rows = [...by].sort((a, b) => b[1].net - a[1].net).map(([k, x]) => [k, x.n, r2(x.net), r2(x.owed)]);
      return { cols: [['Customer'], ['Invoices', 'num'], ['Sales', 'money'], ['Still owed', 'money']], rows, total: ['Total', rows.reduce((a, r) => a + r[1], 0), r2(rows.reduce((a, r) => a + r[2], 0)), r2(rows.reduce((a, r) => a + r[3], 0))] };
    }
    if (kind === 'sales-product' || kind === 'sales-category') {
      const prod = new Map(recs('product').map(p => [p.id, p]));
      const by = new Map();
      for (const l of list.flatMap(linesOf)) {
        const p = prod.get(l.product_id) || {};
        const k = kind === 'sales-product' ? `${l.name}${l.sku ? ` (${l.sku})` : ''}` : `${p.category || 'No category'} · ${p.brand || 'No brand'}`;
        const x = by.get(k) || { qty: 0, sales: 0, cost: 0, unknown: false }; x.qty += n0(l.qty); x.sales += l.total;
        if (l.cost === null || l.cost === undefined) x.unknown = true; else x.cost += n0(l.qty) * n0(l.cost);
        by.set(k, x);
      }
      const rows = [...by].sort((a, b) => b[1].sales - a[1].sales).map(([k, x]) => [k, x.qty, r2(x.sales), x.unknown ? '' : r2(x.sales - x.cost)]);
      return { cols: [[kind === 'sales-product' ? 'Product' : 'Category · brand'], ['Units', 'num'], ['Sales', 'money'], ['Gross profit', 'money']], rows, total: ['Total', rows.reduce((a, r) => a + r[1], 0), r2(rows.reduce((a, r) => a + r[2], 0)), ''], note: 'Only invoices with product lines are counted. Gross profit is blank where the product had no cost price when it was sold.' };
    }
    if (kind === 'register') {
      const rows = list.sort((a, b) => saleDay(a).localeCompare(saleDay(b))).map(i => [i.number || '', fmtDate(saleDay(i)), i.customer, r2(net(i)), r2(n0(i.tax)), r2(n0(i.amount)), r2(paidAmt(i)), r2(bal(i)), i.due ? fmtDate(i.due) : '']);
      return { cols: [['Invoice'], ['Date'], ['Customer'], ['Net', 'money'], ['Tax', 'money'], ['Total', 'money'], ['Paid', 'money'], ['Balance', 'money'], ['Due']], rows, total: ['Total', '', '', ...[3, 4, 5, 6, 7].map(c => r2(rows.reduce((a, r) => a + r[c], 0))), ''] };
    }
    if (kind === 'pnl') {
      const { cr, gross0, sales: s, g, other, byCat, expTotal, gross } = pnlData(from, to);
      const rows = [...(cr.n ? [['Sales (before tax)', gross0], [`Returns & credit notes (${cr.n})`, -cr.net], ['Net sales', s]] : [['Sales (before tax)', s]]), ['Cost of goods sold', -g.cost], ['Gross profit', gross], ['Other income', other], ...byCat.map(([k, v]) => [`Expense: ${k}`, -v]), ['Total expenses', -expTotal]];
      return { cols: [['Line'], ['Amount', 'money']], rows, total: ['Net profit', r2(gross + other - expTotal)], note: g.unknown ? `Cost of goods sold is incomplete: ${g.unknown} unit${g.unknown === 1 ? '' : 's'} were sold without a cost price. Add cost prices to your products so profit is right.` : 'Stock purchases are not expenses here; their cost is counted when the goods are sold.' };
    }
    if (kind === 'expenses') {
      const exp = expenseRows().filter(e => inRange(e.date, from, to));
      const rows = topBy(exp, e => e.category, e => e.amount, 100).map(([k, v]) => [k, exp.filter(e => e.category === k).length, v]);
      return { cols: [['Category'], ['Entries', 'num'], ['Amount', 'money']], rows, total: ['Total', rows.reduce((a, r) => a + r[1], 0), r2(rows.reduce((a, r) => a + r[2], 0))] };
    }
    if (kind === 'stock') {
      const rows = recs('product').sort((a, b) => a.name.localeCompare(b.name)).map(p => [p.sku || '', p.name, p.category || '', p.brand || '', n0(p.stock), p.cost != null ? r2(n0(p.cost)) : '', r2(n0(p.retail_price || p.price)), p.cost != null ? r2(n0(p.stock) * n0(p.cost)) : '', r2(n0(p.stock) * n0(p.retail_price || p.price))]);
      return { cols: [['SKU'], ['Product'], ['Category'], ['Brand'], ['In stock', 'num'], ['Cost', 'money'], ['Retail', 'money'], ['Value at cost', 'money'], ['Value at retail', 'money']], rows, total: ['Total', '', '', '', rows.reduce((a, r) => a + r[4], 0), '', '', r2(rows.reduce((a, r) => a + n0(r[7]), 0)), r2(rows.reduce((a, r) => a + r[8], 0))], dated: false };
    }
    if (kind === 'receivables') {
      const t = today(), by = new Map();
      for (const i of sales().filter(x => bal(x) > 0)) { const x = by.get(i.customer) || { n: 0, owed: 0, late: 0, oldest: '' }; x.n++; x.owed += bal(i); if (i.due && i.due < t) x.late += bal(i); if (!x.oldest || (i.due || '') < x.oldest) x.oldest = i.due || ''; by.set(i.customer, x); }
      const rows = [...by].sort((a, b) => b[1].owed - a[1].owed).map(([k, x]) => [k, x.n, r2(x.owed), r2(x.late), x.oldest ? fmtDate(x.oldest) : '']);
      return { cols: [['Customer'], ['Open invoices', 'num'], ['Owed', 'money'], ['Overdue', 'money'], ['Oldest due']], rows, total: ['Total', rows.reduce((a, r) => a + r[1], 0), r2(rows.reduce((a, r) => a + r[2], 0)), r2(rows.reduce((a, r) => a + r[3], 0)), ''], dated: false };
    }
    return { cols: [], rows: [] };
  }
  const cell = (v, kind) => kind === 'money' ? (v === '' ? '–' : A.money(v)) : kind === 'num' ? esc(Number(v).toLocaleString('en-GB')) : esc(v);
  function statementView(from, to) {
    const customers = recs('customer').sort((a, b) => a.name.localeCompare(b.name));
    const name = ui.customer || customers[0]?.name || '';
    const st = window.BLWholesale?.statementData ? BLWholesale.statementData(A, name, from, to) : null;
    const pick = `<label class="ws-f in-cust"><span class="vh">Customer</span><select data-in-set="customer">${customers.map(c => `<option ${c.name === name ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>`;
    if (!st) return pick + '<p class="ws-muted">Add a customer first.</p>';
    return `${pick}<div class="ws-tiles three">${A.tile('Opening balance', A.money(st.opening))}${A.tile('Invoiced − paid in period', A.money(r2(st.closing - st.opening)))}${A.tile('Closing balance', A.money(st.closing), '', st.closing > 0 ? 'warn' : 'good')}</div>
      <div class="ws-table-wrap"><table class="ws-table"><thead><tr><th>Date</th><th>Details</th><th class="num">Invoiced</th><th class="num">Paid</th><th class="num">Balance</th></tr></thead><tbody>${st.rows.map(r => `<tr><td>${esc(fmtDate(r.date))}</td><td>${esc(r.text)}</td><td class="num">${r.debit ? A.money(r.debit) : ''}</td><td class="num">${r.credit ? A.money(r.credit) : ''}</td><td class="num">${A.money(r.balance)}</td></tr>`).join('') || '<tr><td colspan="5" class="ws-muted">Nothing in this period.</td></tr>'}</tbody></table></div>
      <div class="ws-row"><button type="button" class="ws-btn primary" data-in-statement="share">Share statement on WhatsApp</button><button type="button" class="ws-btn" data-in-statement="pdf">Download PDF</button></div>`;
  }
  function reports(api) {
    A = api;
    const [from, to] = range();
    const head = `<p class="ws-lede">Reports from your saved records. Choose a report and a period; export opens in Excel.</p>
      <div class="ws-tools in-tools"><label><span class="vh">Report</span><select data-in-set="report">${REPORTS.map(([k, l]) => `<option value="${k}" ${ui.report === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label><span class="vh">Period</span><select data-in-set="period">${PERIODS.map(([k, l]) => `<option value="${k}" ${ui.period === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      ${ui.period === 'custom' ? `<input type="date" data-in-set="from" value="${esc(from)}" aria-label="From"><input type="date" data-in-set="to" value="${esc(to)}" aria-label="To">` : ''}
      <span class="sp"></span>${ui.report === 'statement' ? '' : '<button type="button" class="ws-btn" data-in-export>Export to Excel</button>'}</div>`;
    if (ui.report === 'statement') return head + statementView(from, to);
    const r = build(ui.report, from, to);
    return head + (r.rows.length ? `<div class="ws-table-wrap"><table class="ws-table in-report"><thead><tr>${r.cols.map(([l, k]) => `<th class="${k ? 'num' : ''}">${esc(l)}</th>`).join('')}</tr></thead><tbody>${r.rows.map(row => `<tr>${row.map((v, c) => `<td class="${r.cols[c][1] ? 'num' : ''} ${typeof v === 'number' && v < 0 ? 'bad' : ''}">${cell(v, r.cols[c][1])}</td>`).join('')}</tr>`).join('')}</tbody>${r.total ? `<tfoot><tr>${r.total.map((v, c) => `<td class="${r.cols[c][1] ? 'num' : ''}">${v === '' ? '' : cell(v, c ? r.cols[c][1] : '')}</td>`).join('')}</tr></tfoot>` : ''}</table></div>` : '<div class="ws-empty"><p>Nothing to show for this period yet.</p></div>') + (r.note ? `<p class="ws-small">${esc(r.note)}</p>` : '');
  }
  function exportCsv() {
    const [from, to] = range(), r = build(ui.report, from, to);
    const q = v => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const lines = [r.cols.map(c => c[0]), ...r.rows, ...(r.total ? [r.total] : [])].map(row => row.map(q).join(','));
    const blob = new Blob(['﻿' + lines.join('\r\n')], { type: 'text/csv' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `${ui.report}-${from === '0000-01-01' ? 'all' : from}-${to === '9999-12-31' ? today() : to}.csv`; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }

  /* ---------- expenses ---------- */
  function expenses(api) {
    A = api;
    const months = [...new Set(expenseRows().map(e => monthKey(e.date)).filter(Boolean))].sort().reverse();
    const mk = ui.expMonth || monthKey(today());
    const list = expenseRows().filter(e => monthKey(e.date) === mk).sort((a, b) => String(b.date).localeCompare(String(a.date)));
    const cats = topBy(list, e => e.category, e => e.amount, 20);
    const total = r2(list.reduce((a, e) => a + e.amount, 0));
    const opts = [...new Set([monthKey(today()), ...months])].sort().reverse();
    return `<p class="ws-lede">Running costs: rent, salaries, transport, visas, customs and anything else that is not stock. Stock you buy is recorded when you receive it.</p>
      <div class="ws-tools"><select data-in-set="expMonth" aria-label="Month">${opts.map(k => `<option value="${k}" ${k === mk ? 'selected' : ''}>${monthLabel(k)}</option>`).join('')}</select><span class="sp"></span><button type="button" class="ws-btn primary" data-in-add-expense>Add expense</button></div>
      <div class="ws-tiles">${A.tile('Expenses this month', A.money(total), `${list.length} entr${list.length === 1 ? 'y' : 'ies'}`)}${cats.slice(0, 3).map(([k, v]) => A.tile(esc(k), A.money(v), total ? `${Math.round(v / total * 100)}% of costs` : '')).join('')}</div>
      ${list.length ? `<div class="ws-table-wrap"><table class="ws-table ws-click"><thead><tr><th>Date</th><th>Category</th><th class="hide-s">Details</th><th class="num">Amount</th><th>Status</th></tr></thead><tbody>${list.map(e => `<tr data-in-edit="${esc(e.type)}:${esc(e.id)}" tabindex="0"><td>${esc(fmtDate(e.date))}</td><td><b>${esc(e.category)}</b></td><td class="hide-s">${esc(e.note)}</td><td class="num">${A.money(e.amount)}</td><td>${e.paid ? '<span class="ws-chip good">Paid</span>' : '<span class="ws-chip warn">To pay</span>'}</td></tr>`).join('')}</tbody></table></div>` : '<div class="ws-empty"><p>No expenses recorded for this month.</p></div>'}`;
  }

  function after(main, api) {
    A = api;
    main.querySelectorAll('[data-in-set]').forEach(s => s.addEventListener('change', () => { ui[s.dataset.inSet] = s.value; A.draw(); }));
    main.querySelector('[data-in-export]')?.addEventListener('click', exportCsv);
    main.querySelector('[data-in-add-expense]')?.addEventListener('click', () => A.openForm('entry', null, { kind: 'cost', date: today() }));
    main.querySelectorAll('[data-in-edit]').forEach(tr => { const go = () => { const [type, id] = tr.dataset.inEdit.split(':'); const rec = A.S.records.find(r => r.type === type && r.id === id); if (rec) A.openForm(type, rec); }; tr.addEventListener('click', go); tr.addEventListener('keydown', e => { if (e.key === 'Enter') go(); }); });
    main.querySelectorAll('[data-in-statement]').forEach(b => b.addEventListener('click', async () => {
      const [from, to] = range(), name = ui.customer || recs('customer').sort((a, c) => a.name.localeCompare(c.name))[0]?.name;
      b.disabled = true;
      try { await BLWholesale.statement(A, name, from, to, b.dataset.inStatement === 'share'); } catch (err) { A.toast(err.message || 'The statement could not be prepared.'); } finally { b.disabled = false; }
    }));
  }

  window.BLInsights = { dashboard, reports, expenses, after, pnlCard, pnlData: (api, from, to) => { A = api; return pnlData(from, to); } };
})();
