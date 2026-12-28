/* Wholesale and distribution (optional workspace module). Loaded before workspace.js runs; the
   workspace calls window.BLWholesale with a small API (records, call, sheets, money).
   Overview · Invoices · Stock · Aging · Setup, plus sheets for a new invoice, receiving stock,
   adjusting stock and bulk upload. Invoice PDFs are built here, in the browser, with the owner's logo,
   and shared from the device (WhatsApp or any app). Nothing is sent from our servers. No AI. */
(() => {
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pad = n => String(n).padStart(2, '0');
  const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const today = () => iso(new Date());
  const addDays = (s, n) => { const d = new Date(`${s}T12:00:00`); d.setDate(d.getDate() + Number(n || 0)); return iso(d); };
  const daysLate = due => due ? Math.max(0, Math.round((Date.parse(`${today()}T12:00:00`) - Date.parse(`${due}T12:00:00`)) / 864e5)) : 0;
  const fmtDate = v => { if (!v) return ''; const d = new Date(`${v}T12:00:00`); return Number.isNaN(d.getTime()) ? '' : new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(d); };
  const r2 = n => Math.round((Number(n) || 0) * 100) / 100;
  const n0 = v => Number(v) || 0;
  const AGES = ['0–2 years', '3–5 years', '6–8 years', '9–12 years', '12+ years', 'All ages'];
  const BUCKETS = ['Not due yet', '1–30 days', '31–60 days', '61–90 days', 'Over 90 days'];
  const bucketOf = days => days <= 0 ? 0 : days <= 30 ? 1 : days <= 60 ? 2 : days <= 90 ? 3 : 4;

  let A = null; // API from workspace.js
  const ui = { tab: 'overview', side: 'ar', stockQ: '', cat: '', invQ: '', invShow: 'open', cnShow: 'open', bidShow: 'open' };
  const recs = type => A.S.records.filter(r => r.type === type && !r.deleting);
  const byId = id => A.S.records.find(r => r.id === id);
  const keep = rec => { if (!rec) return rec; const i = A.S.records.findIndex(r => r.id === rec.id); if (i >= 0) A.S.records[i] = rec; else A.S.records.push(rec); return rec; };
  const settings = () => A.S.profile?.invoiceSettings || {};
  const paid = r => r2((r.payments || []).filter(p => p.kind !== 'write_off').reduce((a, p) => a + n0(p.amount), 0));
  const bal = r => r.status === 'paid' ? 0 : Math.max(0, r2(n0(r.amount) - (r.payments || []).reduce((a, p) => a + n0(p.amount), 0)));
  const invOpen = i => i.status === 'sent' && bal(i) > 0;
  const billOpen = b => b.status === 'unpaid' && bal(b) > 0;
  const customerOf = inv => (inv.customer_id && byId(inv.customer_id)) || recs('customer').find(c => c.name === inv.customer) || null;
  const tierOf = c => recs('price_list').find(l => l.id === c?.price_list) || null;
  const tierPrice = (p, c) => r2(n0(p.price) * (1 - n0(tierOf(c)?.discount) / 100));
  const stockState = p => p.stock === null || p.stock === undefined ? '' : n0(p.stock) <= 0 ? 'Out of stock' : p.reorder_at != null && n0(p.stock) <= n0(p.reorder_at) ? 'Reorder' : 'In stock';
  const invStatus = i => i.status === 'draft' ? ['Draft', ''] : bal(i) <= 0 ? ['Paid', 'good'] : i.due && i.due < today() ? [`${daysLate(i.due)} days late`, 'bad'] : paid(i) > 0 ? ['Part paid', 'warn'] : ['Waiting', ''];
  const btn = (label, attrs, cls = '') => `<button type="button" class="ws-btn ${cls}" ${attrs}>${label}</button>`;
  const field = (id, label, control, hint = '', wide = false) => `<div class="ws-f ${wide ? 'wide' : ''}"><label for="${id}">${label}</label>${control}${hint ? `<small>${hint}</small>` : ''}</div>`;

  /* ---------- page ---------- */
  const TABS = [['overview', 'Overview'], ['invoices', 'Invoices'], ['bids', 'Bids'], ['consign', 'Consignment'], ['stock', 'Stock'], ['aging', 'Aging'], ['setup', 'Setup']];
  function page(api) {
    A = api;
    const tabs = `<div class="ws-seg wh-tabs" role="tablist">${TABS.map(([k, l]) => `<button type="button" role="tab" aria-selected="${ui.tab === k}" class="${ui.tab === k ? 'on' : ''}" data-wh-tab="${k}">${l}</button>`).join('')}</div>`;
    return tabs + ({ overview, invoices, bids, consign, stock, aging, setup }[ui.tab] || overview)();
  }

  function overview() {
    const inv = recs('invoice'), open = inv.filter(invOpen), late = open.filter(i => i.due && i.due < today());
    const products = recs('product'), low = products.filter(p => ['Reorder', 'Out of stock'].includes(stockState(p)));
    const value = products.reduce((a, p) => a + Math.max(0, n0(p.stock)) * n0(p.cost), 0);
    const steps = [
      ['Invoice details', 'Tax, bank details and your logo on every PDF', !!(settings().paymentDetails || settings().address) && !!A.S.profile.logo, 'data-wh-tab="setup"', 'Open setup'],
      ['Products', 'Upload your catalogue from Excel or a CSV file', products.length > 0, 'data-wh-upload="product"', 'Upload products'],
      ['Customers', 'Retailers you sell to, with WhatsApp numbers', recs('customer').length > 0, 'data-wh-upload="customer"', 'Upload customers'],
      ['First invoice', 'Stock comes off automatically', inv.some(i => i.lines?.length), 'data-wh-new-invoice', 'New invoice'],
    ];
    const start = steps.every(s => s[2]) ? '' : `<section class="ws-card wh-start"><h3>Get your wholesale desk ready</h3><ol class="wh-steps">${steps.map(([t, d, done, attr, cta]) => `<li class="${done ? 'done' : ''}"><span class="wh-tick" aria-hidden="true">${done ? '✓' : ''}</span><div><b>${t}</b><small>${d}</small></div>${done ? '<span class="ws-chip good">Done</span>' : btn(cta, attr, 'small')}</li>`).join('')}</ol></section>`;
    const recent = inv.filter(i => i.lines?.length || i.source === 'wholesale').sort((a, b) => String(b.issued || b.created_at).localeCompare(String(a.issued || a.created_at))).slice(0, 5);
    return `<p class="ws-lede">Sell, invoice and collect. Stock updates itself when you invoice or receive goods.</p>
      <div class="wh-actions">${btn('New invoice', 'data-wh-new-invoice', 'primary')}${btn('New bid / quotation', 'data-wh-new-quote')}${btn('Send on consignment', 'data-wh-new-consign')}${btn('Receive stock', 'data-wh-receive')}${btn('Bulk upload', 'data-wh-upload="product"')}${btn('Ask BaseLattice', 'data-ai="open"', 'ghost')}</div>
      ${start}
      <div class="ws-tiles">${A.tile('To collect', A.money(open.reduce((a, i) => a + bal(i), 0)), `${open.length} open invoice${open.length === 1 ? '' : 's'}`)}${A.tile('Overdue', A.money(late.reduce((a, i) => a + bal(i), 0)), `${late.length} late`, late.length ? 'bad' : '')}${A.tile('Stock value', A.money(value), `${products.length} products at cost`)}${A.tile('To reorder', String(low.length), low.slice(0, 2).map(p => esc(p.name)).join(', '), low.length ? 'warn' : '')}</div>
      <div class="ws-grid2">
        <section class="ws-card"><div class="ws-card-head"><h3>Recent invoices</h3><button type="button" class="ws-link" data-wh-tab="invoices">All invoices</button></div>${recent.length ? invoiceTable(recent, true) : '<p class="ws-muted">Your invoices will show here.</p>'}</section>
        <section class="ws-card"><div class="ws-card-head"><h3>Running low</h3><button type="button" class="ws-link" data-wh-tab="stock">Stock</button></div>${low.length ? `<ul class="wh-list">${low.slice(0, 6).map(p => `<li><span>${esc(p.name)}<small>${esc(p.sku || '')}</small></span><b class="${n0(p.stock) <= 0 ? 'bad' : 'warn'}">${n0(p.stock)}</b></li>`).join('')}</ul>` : '<p class="ws-muted">Nothing is below its reorder level.</p>'}</section>
      </div>`;
  }

  function invoiceTable(list, compact = false) {
    return `<div class="ws-table-wrap"><table class="ws-table ws-click"><thead><tr><th>Invoice</th>${compact ? '' : '<th class="hide-s">Date</th>'}<th class="num">Total</th><th class="num hide-s">To collect</th><th>Status</th><th><span class="vh">Share</span></th></tr></thead><tbody>${list.map(i => { const [s, tone] = invStatus(i); return `<tr data-edit="${i.id}" tabindex="0"><td><b>${esc(i.number || 'No number')}</b><br><span class="ws-small">${esc(i.customer)}</span></td>${compact ? '' : `<td class="hide-s">${esc(fmtDate(i.issued))}</td>`}<td class="num">${A.money(i.amount, i.currency)}</td><td class="num hide-s">${bal(i) ? A.money(bal(i), i.currency) : '–'}</td><td><span class="ws-chip ${tone}">${esc(s)}</span></td><td class="num"><button type="button" class="ws-btn small" data-wh-share="${i.id}" aria-label="Share ${esc(i.number || 'invoice')} as PDF">Share</button></td></tr>`; }).join('')}</tbody></table></div>`;
  }

  /* ---------- consignment ---------- */
  const leftOf = l => Math.max(0, n0(l.qty) - n0(l.sold) - n0(l.returned));
  const noteLeft = c => (c.lines || []).reduce((a, l) => a + leftOf(l), 0);
  const noteValue = c => r2((c.lines || []).reduce((a, l) => a + leftOf(l) * n0(l.price), 0));
  function consign() {
    const notes = recs('consignment').sort((a, b) => String(b.date || b.created_at).localeCompare(String(a.date || a.created_at)));
    const open = notes.filter(c => c.status === 'open');
    const shops = [...new Set(open.map(c => c.customer))];
    const byShop = shops.map(name => { const cs = open.filter(c => c.customer === name); return { name, units: cs.reduce((a, c) => a + noteLeft(c), 0), value: r2(cs.reduce((a, c) => a + noteValue(c), 0)), notes: cs }; }).sort((a, b) => b.value - a.value);
    const shown = notes.filter(c => ui.cnShow === 'all' || c.status === 'open');
    return `<p class="ws-lede">Goods placed in shops and paid for when they sell. Stock leaves the warehouse on a consignment note; at settlement, what sold is invoiced and the rest comes back.</p>
      <div class="wh-actions">${btn('Send on consignment', 'data-wh-new-consign', 'primary')}</div>
      <div class="ws-tiles">${A.tile('Shops holding stock', String(shops.length))}${A.tile('Units at shops', String(byShop.reduce((a, s) => a + s.units, 0)))}${A.tile('Value at shops', A.money(byShop.reduce((a, s) => a + s.value, 0)), 'at consignment prices')}${A.tile('Open notes', String(open.length))}</div>
      ${byShop.length ? `<section class="ws-card"><div class="ws-card-head"><h3>Stock held by each shop</h3></div><div class="ws-table-wrap"><table class="ws-table wh-shops"><thead><tr><th>Shop</th><th class="num">Units</th><th class="num">Value</th><th class="hide-s">Notes</th></tr></thead><tbody>${byShop.map(s => `<tr><td><b>${esc(s.name)}</b></td><td class="num">${s.units}</td><td class="num">${A.money(s.value)}</td><td class="hide-s">${s.notes.map(c => esc(c.number)).join(', ')}</td></tr>`).join('')}</tbody></table></div></section>` : ''}
      <div class="ws-tools"><select data-wh-set="cnShow" aria-label="Show">${[['open', 'Open notes'], ['all', 'All notes']].map(([k, l]) => `<option value="${k}" ${ui.cnShow === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      ${shown.length ? `<div class="ws-table-wrap"><table class="ws-table ws-click"><thead><tr><th>Note</th><th class="hide-s">Date</th><th class="num">Sent</th><th class="num hide-s">Sold</th><th class="num hide-s">Returned</th><th class="num">At shop</th><th>Status</th><th><span class="vh">Actions</span></th></tr></thead><tbody>${shown.map(c => { const L = c.lines || [], sum = k => L.reduce((a, l) => a + n0(l[k]), 0); return `<tr data-wh-settle="${esc(c.id)}" tabindex="0"><td><b>${esc(c.number)}</b><br><span class="ws-small">${esc(c.customer)}</span></td><td class="hide-s">${esc(fmtDate(c.date))}</td><td class="num">${sum('qty')}</td><td class="num hide-s">${sum('sold')}</td><td class="num hide-s">${sum('returned')}</td><td class="num"><b>${noteLeft(c)}</b><br><span class="ws-small">${A.money(noteValue(c))}</span></td><td>${c.status === 'open' ? '<span class="ws-chip warn">At shop</span>' : '<span class="ws-chip good">Settled</span>'}</td><td>${btn('Share', `data-wh-cn-share="${esc(c.id)}"`, 'small')}</td></tr>`; }).join('')}</tbody></table></div>` : '<div class="ws-empty"><p>No consignment notes yet. Send goods to a shop to start.</p></div>'}
      <p class="ws-small wh-foot">Tap a note to settle it: enter what the shop sold and what came back.</p>`;
  }
  const cnDoc = c => ({ consign: true, number: c.number, customer: c.customer, customer_id: c.customer_id, issued: c.date, notes: c.notes, currency: A.S.profile.currency, lines: (c.lines || []).map(l => ({ ...l, qty: leftOf(l) })).filter(l => l.qty > 0), get amount() { return r2(this.lines.reduce((a, l) => a + l.qty * l.price, 0)); }, get subtotal() { return this.amount; }, tax: 0 });
  function newConsign() {
    if (!recs('product').length) { A.toast('Add or upload your products first.'); upload('product'); return; }
    if (!recs('customer').length) { A.toast('Add the shop as a customer first.'); A.openForm('customer'); return; }
    const customers = recs('customer').sort((a, b) => a.name.localeCompare(b.name));
    const body = `<div class="wh-grid">${field('wh-c', 'Shop', `<select id="wh-c">${customers.map(c => `<option value="${esc(c.id)}">${esc(c.name)}</option>`).join('')}</select>`)}${field('wh-d', 'Date', `<input id="wh-d" type="date" value="${today()}">`)}</div>
      <div class="wh-lines" id="wh-lines"></div><button type="button" class="ws-btn small" id="wh-add-line">+ Add product</button>
      <div class="wh-grid wh-bottom">${field('wh-notes', 'Note', '<textarea id="wh-notes" rows="2" placeholder="Settlement every month, display stand…"></textarea>', '', true)}<dl class="wh-totals"><div class="grand"><dt>Goods value</dt><dd id="wh-total"></dd></div></dl></div>`;
    const ui2 = openSheet({ title: 'Send on consignment', body, foot: '<span class="sp"></span><button type="button" class="ws-btn ghost" data-close>Cancel</button><button type="submit" class="ws-btn primary">Send goods</button>' });
    const $ = id => ui2.form.querySelector(`#${id}`);
    const cust = () => byId($('wh-c').value);
    const editor = lineEditor($('wh-lines'), { price: p => tierPrice(p, cust()), showStock: true, priceLabel: 'Price if sold' });
    editor.onChange(() => { $('wh-total').textContent = A.money(r2(editor.lines().reduce((a, l) => a + l.qty * l.price, 0))); });
    $('wh-c').addEventListener('change', () => editor.reprice());
    $('wh-add-line').addEventListener('click', () => editor.add());
    editor.add();
    ui2.form.addEventListener('submit', async e => {
      e.preventDefault(); ui2.showError('');
      const lines = editor.lines();
      if (!lines.length || lines.some(l => l.qty < 1)) { ui2.showError('Each line needs a quantity of 1 or more.'); return; }
      ui2.pending(true, 'Sending…');
      try {
        const out = await A.call('/api/ws/wholesale/consignments', { customer_id: cust().id, date: $('wh-d').value, notes: $('wh-notes').value, lines: lines.map(l => ({ product_id: l.p.id, qty: l.qty, price: l.price })) });
        ui2.close(); ui.tab = 'consign'; A.draw(); cnShareSheet(out.consignment, true);
      } catch (err) { if (!err.quiet) ui2.showError(err.message); ui2.pending(false, 'Send goods'); }
    });
  }
  function cnShareSheet(c, created = false) {
    const body = `<p class="wh-done">${created ? 'Goods sent. Stock has left the warehouse; nothing is invoiced yet.' : ''}</p><div class="wh-summary"><div><span>Note</span><b>${esc(c.number)}</b></div><div><span>Shop</span><b>${esc(c.customer)}</b></div><div><span>Units at shop</span><b>${noteLeft(c)}</b></div><div><span>Value</span><b>${A.money(noteValue(c))}</b></div></div>`;
    const s = openSheet({ title: 'Consignment note', body, wide: false, foot: '<span class="sp"></span><button type="button" class="ws-btn" data-wh-dl>Download PDF</button><button type="submit" class="ws-btn primary">Share on WhatsApp</button>' });
    s.form.querySelector('[data-wh-dl]').addEventListener('click', async () => { try { download(await pdfFor(cnDoc(c)), `${c.number}.pdf`); } catch (err) { s.showError(err.message); } });
    s.form.addEventListener('submit', async e => { e.preventDefault(); s.pending(true, 'Preparing…'); try { await share(cnDoc(c), true); } catch (err) { s.showError(err.message); } finally { s.pending(false, 'Share on WhatsApp'); } });
  }
  function settle(c) {
    if (c.status !== 'open') { cnShareSheet(c); return; }
    const rows = (c.lines || []).map((l, i) => ({ l, i })).filter(({ l }) => leftOf(l) > 0);
    const body = `<p class="ws-muted">${esc(c.customer)} · ${esc(c.number)} · sent ${esc(fmtDate(c.date))}. Enter what the shop sold and what comes back. Sold items are invoiced at the note's prices; returned items go back on the shelf.</p>
      <div class="wh-grid">${field('wh-d', 'Settlement date', `<input id="wh-d" type="date" value="${today()}">`)}</div>
      <div class="ws-table-wrap"><table class="ws-table wh-settle"><thead><tr><th>Product</th><th class="num">At shop</th><th class="num">Sold</th><th class="num">Returned</th><th class="num">Stays</th></tr></thead><tbody>${rows.map(({ l, i }) => `<tr data-i="${i}" data-left="${leftOf(l)}" data-price="${n0(l.price)}"><td>${esc(l.name)}<br><span class="ws-small">${esc(l.sku || '')} · ${A.money(l.price)}</span></td><td class="num">${leftOf(l)}</td><td class="num"><input class="wh-sold" type="number" min="0" max="${leftOf(l)}" step="1" value="0" inputmode="numeric" aria-label="Sold: ${esc(l.name)}"></td><td class="num"><input class="wh-back" type="number" min="0" max="${leftOf(l)}" step="1" value="0" inputmode="numeric" aria-label="Returned: ${esc(l.name)}"></td><td class="num wh-stay">${leftOf(l)}</td></tr>`).join('')}</tbody></table></div>
      <div class="ws-row"><button type="button" class="ws-btn small" data-all="sold">All sold</button><button type="button" class="ws-btn small" data-all="back">All returned</button></div>
      <dl class="wh-totals"><div class="grand"><dt>To invoice</dt><dd id="wh-total">${A.money(0)}</dd></div></dl>`;
    const s = openSheet({ title: `Settle ${esc(c.number)}`, body, foot: `<button type="button" class="ws-btn ghost" data-wh-cn-pdf>Note PDF</button><span class="sp"></span><button type="button" class="ws-btn ghost" data-close>Cancel</button><button type="submit" class="ws-btn primary">Settle</button>` });
    const trs = [...s.form.querySelectorAll('tr[data-i]')];
    const refresh = () => { let tot = 0; for (const tr of trs) { const sold = Math.max(0, Math.floor(n0(tr.querySelector('.wh-sold').value))), back = Math.max(0, Math.floor(n0(tr.querySelector('.wh-back').value))), left = n0(tr.dataset.left); tr.querySelector('.wh-stay').textContent = left - sold - back; tr.classList.toggle('wh-over', sold + back > left); tot += sold * n0(tr.dataset.price); } s.form.querySelector('#wh-total').textContent = A.money(r2(tot)); };
    s.form.querySelectorAll('input').forEach(x => x.addEventListener('input', refresh));
    s.form.querySelectorAll('[data-all]').forEach(b => b.addEventListener('click', () => { for (const tr of trs) { tr.querySelector(b.dataset.all === 'sold' ? '.wh-sold' : '.wh-back').value = tr.dataset.left; tr.querySelector(b.dataset.all === 'sold' ? '.wh-back' : '.wh-sold').value = 0; } refresh(); }));
    s.form.querySelector('[data-wh-cn-pdf]').addEventListener('click', async () => { try { download(await pdfFor(cnDoc(c)), `${c.number}.pdf`); } catch (err) { s.showError(err.message); } });
    s.form.addEventListener('submit', async e => {
      e.preventDefault(); s.showError('');
      const lines = trs.map(tr => ({ index: Number(tr.dataset.i), sold: Math.floor(n0(tr.querySelector('.wh-sold').value)), returned: Math.floor(n0(tr.querySelector('.wh-back').value)) })).filter(x => x.sold || x.returned);
      if (!lines.length) { s.showError('Enter at least one item sold or returned.'); return; }
      if (trs.some(tr => tr.classList.contains('wh-over'))) { s.showError('Sold plus returned is more than the shop holds on a line.'); return; }
      s.pending(true, 'Settling…');
      try {
        const out = await A.call(`/api/ws/wholesale/consignments/${encodeURIComponent(c.id)}/settle`, { date: s.form.querySelector('#wh-d').value, lines });
        s.close(); A.draw();
        if (out.invoice) shareSheet(out.invoice, true); else A.toast('Returned items are back on the shelf.');
      } catch (err) { if (!err.quiet) s.showError(err.message); s.pending(false, 'Settle'); }
    });
  }

  const invoicesHead = () => `<div class="ws-tools"><label class="ws-filter-q"><span class="vh">Search invoices</span><input type="search" data-wh-q="invQ" value="${esc(ui.invQ)}" placeholder="Customer or invoice number"></label><select data-wh-set="invShow" aria-label="Show">${[['open', 'To collect'], ['late', 'Late'], ['paid', 'Paid'], ['all', 'All'], ['credits', 'Credit notes']].map(([k, l]) => `<option value="${k}" ${ui.invShow === k ? 'selected' : ''}>${l}</option>`).join('')}</select><span class="sp"></span>${btn('New invoice', 'data-wh-new-invoice', 'primary')}</div>`;
  function creditTable(list) {
    list = list.sort((a, b) => String(b.date || b.created_at).localeCompare(String(a.date || a.created_at)));
    if (!list.length) return '<div class="ws-empty"><p>No credit notes yet. Open an invoice and tap Return / credit when goods come back.</p></div>';
    return `<div class="ws-table-wrap"><table class="ws-table ws-click"><thead><tr><th>Credit note</th><th class="hide-s">Date</th><th class="hide-s">Invoice</th><th class="num">Amount</th><th class="hide-s">Reason</th><th><span class="vh">Open</span></th></tr></thead><tbody>${list.map(c => `<tr data-wh-credit="${esc(c.id)}" tabindex="0"><td><b>${esc(c.number)}</b><br><span class="ws-small">${esc(c.customer)}</span></td><td class="hide-s">${esc(fmtDate(c.date))}</td><td class="hide-s">${esc(c.invoice_number || '')}</td><td class="num">${A.money(c.amount, c.currency)}</td><td class="hide-s">${esc(c.reason || '')}${c.restock === false ? ' <span class="ws-chip">not restocked</span>' : ''}</td><td>${btn('PDF', `data-wh-credit-pdf="${esc(c.id)}"`, 'small ghost')}</td></tr>`).join('')}</tbody></table></div>`;
  }

  /* ---------- saved bids ---------- */
  const bidState = q => q.status === 'won' ? ['Won', 'good'] : q.status === 'lost' ? ['Lost', ''] : q.valid_until && q.valid_until < today() ? ['Expired', 'warn'] : ['Open', ''];
  const qDoc = q => ({ ...q, quote: true, issued: q.date, currency: q.currency || A.S.profile.currency });
  function bids() {
    const all = recs('quote').sort((a, b) => String(b.date || b.created_at).localeCompare(String(a.date || a.created_at)));
    const open = all.filter(q => q.status === 'open' && bidState(q)[0] === 'Open'), won = all.filter(q => q.status === 'won');
    const shown = all.filter(q => ui.bidShow === 'all' || (ui.bidShow === 'open' ? q.status === 'open' : q.status === ui.bidShow));
    const decided = all.filter(q => q.status !== 'open').length;
    return `<p class="ws-lede">Bids you have sent, with their prices and payment terms. When the customer says yes, turn the bid into an invoice or a consignment note in one tap.</p>
      <div class="wh-actions">${btn('New bid / quotation', 'data-wh-new-quote', 'primary')}</div>
      <div class="ws-tiles">${A.tile('Open bids', String(open.length), A.money(r2(open.reduce((a, q) => a + n0(q.amount), 0))))}${A.tile('Won', String(won.length), A.money(r2(won.reduce((a, q) => a + n0(q.amount), 0))), won.length ? 'good' : '')}${A.tile('Win rate', decided ? `${Math.round(won.length / decided * 100)}%` : '–', decided ? `of ${decided} decided` : 'once bids are won or lost')}</div>
      <div class="ws-tools"><select data-wh-set="bidShow" aria-label="Show">${[['open', 'Open bids'], ['won', 'Won'], ['lost', 'Lost'], ['all', 'All bids']].map(([k, l]) => `<option value="${k}" ${ui.bidShow === k ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      ${shown.length ? `<div class="ws-table-wrap"><table class="ws-table ws-click"><thead><tr><th>Bid</th><th class="hide-s">Date</th><th class="hide-s">Valid until</th><th class="hide-s">Terms</th><th class="num">Total</th><th>Status</th><th><span class="vh">Share</span></th></tr></thead><tbody>${shown.map(q => { const [st, tone] = bidState(q); return `<tr data-wh-bid="${esc(q.id)}" tabindex="0"><td><b>${esc(q.number)}</b><br><span class="ws-small">${esc(q.customer)}</span></td><td class="hide-s">${esc(fmtDate(q.date))}</td><td class="hide-s">${esc(fmtDate(q.valid_until))}</td><td class="hide-s">${esc(q.terms_days ? `${q.terms_days} days` : 'Ready cash')}</td><td class="num">${A.money(q.amount, q.currency)}</td><td><span class="ws-chip ${tone}">${st}</span>${q.converted_to ? `<br><span class="ws-small">${esc(q.converted_to)}</span>` : ''}</td><td>${btn('Share', `data-wh-bid-share="${esc(q.id)}"`, 'small ghost')}</td></tr>`; }).join('')}</tbody></table></div>`
        : `<div class="ws-empty"><p>${all.length ? 'No bids here.' : 'No bids yet. Prepare one with payment terms and share it on WhatsApp.'}</p></div>`}
      <p class="ws-small wh-foot">Tap a bid to share it again, turn it into an invoice or consignment, or mark it lost.</p>`;
  }
  /* The customer said yes: make the invoice or consignment note from the bid's lines and prices.
     Stock is checked then. A customer typed on the bid is added to the customer list first. */
  async function convertBid(q, to) {
    let c = (q.customer_id && byId(q.customer_id)) || recs('customer').find(x => x.name.trim().toLowerCase() === String(q.customer).trim().toLowerCase());
    if (!c) { const res = await A.call('/api/ws/r/customer', { name: q.customer, terms_days: q.terms_days }); c = keep(res.record); }
    const lines = (q.lines || []).map(l => ({ product_id: l.product_id, qty: l.qty, price: l.price }));
    if (lines.some(l => !byId(l.product_id))) throw new Error('A product on this bid is no longer in your catalogue. Make a new invoice instead.');
    const out = to === 'invoice'
      ? await A.call('/api/ws/wholesale/invoices', { customer_id: c.id, issued: today(), due: addDays(today(), n0(q.terms_days)), tax_rate: q.tax_rate, notes: [`From bid ${q.number} · ${q.terms_label}`, q.notes].filter(Boolean).join('. '), lines })
      : await A.call('/api/ws/wholesale/consignments', { customer_id: c.id, date: today(), notes: [`From bid ${q.number}`, q.notes].filter(Boolean).join('. '), lines });
    const doc = out.invoice || out.consignment;
    const fresh = A.S.records.find(r => r.id === q.id) || q;
    keep((await A.call(`/api/ws/r/quote/${encodeURIComponent(q.id)}`, { status: 'won', converted_to: doc.number, revision: fresh.revision })).record);
    return out;
  }
  function quoteSheet(q, created = false) {
    const c = customerOf(q), [st] = bidState(q);
    const body = `<p class="wh-done">${created ? 'Bid saved. Stock has not changed.' : ''}</p><div class="wh-summary"><div><span>Bid</span><b>${esc(q.number)}</b></div><div><span>For</span><b>${esc(q.customer)}</b></div><div><span>Total</span><b>${A.money(q.amount, q.currency)}</b></div><div><span>Payment</span><b>${esc(q.terms_days ? `${q.terms_days} days` : 'Ready cash')}</b></div></div>
      <p class="ws-muted">${q.status === 'won' ? `Won: turned into ${esc(q.converted_to || '')}.` : q.status === 'lost' ? 'Marked lost.' : `${st === 'Expired' ? 'Expired' : 'Valid until'} ${esc(fmtDate(q.valid_until))}. `}${q.status === 'open' ? (c?.phone ? `Send it to ${esc(c.phone)} on WhatsApp.` : 'Share the PDF on WhatsApp or download it.') : ''}</p>
      ${q.status === 'open' ? `<div class="wh-convert"><p class="ws-small"><b>Customer said yes?</b> Stock is taken out when you convert.</p><div class="ws-row"><button type="button" class="ws-btn" data-wh-conv="invoice">Turn into invoice</button><button type="button" class="ws-btn" data-wh-conv="consign">Send on consignment</button><button type="button" class="ws-btn ghost" data-wh-lost>Mark lost</button></div></div>` : ''}`;
    const s = openSheet({ title: created ? 'Send the bid' : `Bid ${esc(q.number)}`, body, wide: false, foot: '<span class="sp"></span><button type="button" class="ws-btn" data-wh-dl>Download PDF</button><button type="submit" class="ws-btn primary">Share on WhatsApp</button>' });
    s.form.querySelector('[data-wh-dl]').addEventListener('click', async () => { try { download(await pdfFor(qDoc(q)), `${q.number}.pdf`); } catch (err) { s.showError(err.message); } });
    s.form.addEventListener('submit', async e => { e.preventDefault(); s.pending(true, 'Preparing…'); try { await share(qDoc(q), true); } catch (err) { s.showError(err.message); } finally { s.pending(false, 'Share on WhatsApp'); } });
    s.form.querySelectorAll('[data-wh-conv]').forEach(b => b.addEventListener('click', async () => {
      const to = b.dataset.whConv;
      if (!confirm(`${to === 'invoice' ? 'Invoice' : 'Send on consignment'} ${q.customer} for bid ${q.number}? Stock comes off now.`)) return;
      s.showError(''); b.disabled = true;
      try { const out = await convertBid(q, to); s.close(); ui.tab = to === 'invoice' ? 'invoices' : 'consign'; A.draw(); if (out.invoice) shareSheet(out.invoice, true); else cnShareSheet(out.consignment, true); }
      catch (err) { b.disabled = false; if (!err.quiet) s.showError(err.message); }
    }));
    s.form.querySelector('[data-wh-lost]')?.addEventListener('click', async () => {
      try { keep((await A.call(`/api/ws/r/quote/${encodeURIComponent(q.id)}`, { status: 'lost', revision: q.revision })).record); s.close(); A.draw(); A.toast(`${q.number} marked lost.`); }
      catch (err) { if (!err.quiet) s.showError(err.message); }
    });
  }

  /* ---------- credit notes and delivery notes ---------- */
  const crDoc = c => ({ ...c, credit: true, issued: c.date, currency: c.currency || A.S.profile.currency });
  const dnDoc = inv => ({ delivery: true, number: /^INV-/.test(inv.number || '') ? inv.number.replace(/^INV-/, 'DN-') : `DN-${inv.number || ''}`, invoice_number: inv.number, customer: inv.customer, customer_id: inv.customer_id, issued: inv.issued, notes: inv.notes, lines: inv.lines || [], amount: 0, currency: inv.currency });
  async function deliveryNote(inv) { const d = dnDoc(inv); download(await pdfFor(d), `${d.number}.pdf`); }
  function creditSheet(inv) {
    const rows = (inv.lines || []).map((l, i) => ({ l, i, left: n0(l.qty) - n0(l.credited) })).filter(x => x.left > 0);
    if (!rows.length) { A.toast('Everything on this invoice has already been credited.'); return; }
    const REASONS = ['Goods returned', 'Damaged or faulty', 'Wrong item sent', 'Price correction', 'Short delivery'];
    const body = `<p class="ws-muted">${esc(inv.customer)} · ${esc(inv.number)} · ${esc(fmtDate(inv.issued))}. Enter how many of each item to credit. The credit comes off what this invoice still owes.</p>
      <div class="wh-grid">${field('wh-d', 'Date', `<input id="wh-d" type="date" value="${today()}" min="${esc(inv.issued || '')}">`)}${field('wh-r', 'Reason', `<select id="wh-r">${REASONS.map(r => `<option>${r}</option>`).join('')}</select>`)}</div>
      <div class="ws-table-wrap"><table class="ws-table wh-settle"><thead><tr><th>Product</th><th class="num">Can credit</th><th class="num">Credit qty</th><th class="num">Value</th></tr></thead><tbody>${rows.map(({ l, i, left }) => `<tr data-i="${i}" data-left="${left}" data-price="${n0(l.price)}"><td>${esc(l.name)}<br><span class="ws-small">${esc(l.sku || '')} · ${A.money(l.price, inv.currency)}</span></td><td class="num">${left}</td><td class="num"><input class="wh-cq" type="number" min="0" max="${left}" step="1" inputmode="numeric" value="0" aria-label="Credit quantity for ${esc(l.name)}"></td><td class="num wh-cv">${A.money(0)}</td></tr>`).join('')}</tbody></table></div>
      <label class="wh-check"><input type="checkbox" id="wh-restock" checked><span>Put the returned goods back in stock<small>untick for damaged goods</small></span></label>
      ${field('wh-notes', 'Note', '<textarea id="wh-notes" rows="2"></textarea>', '', true)}
      <dl class="wh-totals"><div class="grand"><dt>Credit total</dt><dd id="wh-total">${A.money(0)}</dd></div></dl>`;
    const s = openSheet({ title: `Return / credit · ${esc(inv.number)}`, body, foot: '<span class="sp"></span><button type="button" class="ws-btn ghost" data-close>Cancel</button><button type="submit" class="ws-btn primary">Make credit note</button>' });
    const trs = [...s.form.querySelectorAll('tr[data-i]')], rate = n0(inv.tax_rate);
    const refresh = () => { let sub = 0; for (const tr of trs) { const q = Math.max(0, Math.floor(n0(tr.querySelector('.wh-cq').value))); tr.classList.toggle('wh-over', q > n0(tr.dataset.left)); const v = r2(q * n0(tr.dataset.price)); tr.querySelector('.wh-cv').textContent = A.money(v); sub += v; } s.form.querySelector('#wh-total').textContent = A.money(r2(sub + sub * rate / 100)); };
    s.form.querySelectorAll('.wh-cq').forEach(x => x.addEventListener('input', refresh));
    s.form.querySelector('#wh-r').addEventListener('change', e => { s.form.querySelector('#wh-restock').checked = !['Damaged or faulty', 'Price correction'].includes(e.target.value); });
    s.form.addEventListener('submit', async e => {
      e.preventDefault(); s.showError('');
      const lines = trs.map(tr => ({ index: Number(tr.dataset.i), qty: Math.floor(n0(tr.querySelector('.wh-cq').value)) })).filter(x => x.qty > 0);
      if (!lines.length) { s.showError('Enter at least one item to credit.'); return; }
      if (trs.some(tr => tr.classList.contains('wh-over'))) { s.showError('A line is more than can still be credited.'); return; }
      s.pending(true, 'Saving…');
      try {
        const out = await A.call(`/api/ws/wholesale/invoices/${encodeURIComponent(inv.id)}/credit`, { date: s.form.querySelector('#wh-d').value, reason: s.form.querySelector('#wh-r').value, restock: s.form.querySelector('#wh-restock').checked, notes: s.form.querySelector('#wh-notes').value, lines });
        s.close(); A.draw(); creditDone(out.credit_note, true);
      } catch (err) { if (!err.quiet) s.showError(err.message); s.pending(false, 'Make credit note'); }
    });
  }
  function creditDone(c, created = false) {
    const body = `<p class="wh-done">${created ? `Credit note saved.${c.restock ? ' Returned goods are back in stock.' : ''}` : ''}</p><div class="wh-summary"><div><span>Credit note</span><b>${esc(c.number)}</b></div><div><span>Customer</span><b>${esc(c.customer)}</b></div><div><span>Credit</span><b>${A.money(c.amount, c.currency)}</b></div><div><span>Invoice</span><b>${esc(c.invoice_number || '')}</b></div></div>
      <p class="ws-muted">${n0(c.applied) > 0 ? `${A.money(c.applied, c.currency)} taken off ${esc(c.invoice_number)}.` : ''}${n0(c.unapplied) > 0 ? ` ${A.money(c.unapplied, c.currency)} kept as credit on ${esc(c.customer)}'s account.` : ''}</p>`;
    const s = openSheet({ title: created ? 'Send the credit note' : `Credit note ${esc(c.number)}`, body, wide: false, foot: '<span class="sp"></span><button type="button" class="ws-btn" data-wh-dl>Download PDF</button><button type="submit" class="ws-btn primary">Share on WhatsApp</button>' });
    s.form.querySelector('[data-wh-dl]').addEventListener('click', async () => { try { download(await pdfFor(crDoc(c)), `${c.number}.pdf`); } catch (err) { s.showError(err.message); } });
    s.form.addEventListener('submit', async e => { e.preventDefault(); s.pending(true, 'Preparing…'); try { await share(crDoc(c), true); } catch (err) { s.showError(err.message); } finally { s.pending(false, 'Share on WhatsApp'); } });
  }

  function invoices() {
    const q = ui.invQ.toLowerCase();
    if (ui.invShow === 'credits') return invoicesHead() + creditTable(recs('credit_note').filter(c => !q || [c.number, c.customer, c.invoice_number, c.reason].some(v => String(v || '').toLowerCase().includes(q))));
    const list = recs('invoice').filter(i => ui.invShow === 'all' || (ui.invShow === 'open' ? invOpen(i) : ui.invShow === 'late' ? invOpen(i) && i.due && i.due < today() : bal(i) <= 0))
      .filter(i => !q || [i.number, i.customer, i.notes].some(v => String(v || '').toLowerCase().includes(q)))
      .sort((a, b) => String(b.issued || b.created_at).localeCompare(String(a.issued || a.created_at)));
    return `${invoicesHead()}
      ${list.length ? invoiceTable(list) : `<div class="ws-empty"><p>No invoices here yet.</p></div>`}
      <p class="ws-small wh-foot">Tap an invoice to record a payment. Share sends the PDF with your logo through WhatsApp or any app on this device.</p>`;
  }

  function stock() {
    const q = ui.stockQ.toLowerCase();
    const cats = recs('category').map(c => c.name);
    const list = recs('product').filter(p => (!ui.cat || p.category === ui.cat) && (!q || [p.name, p.sku, p.brand, p.barcode, p.category].some(v => String(v || '').toLowerCase().includes(q)))).sort((a, b) => a.name.localeCompare(b.name));
    const chips = cats.length ? `<div class="wh-chips" role="group" aria-label="Category">${['', ...cats].map(c => `<button type="button" class="wh-pill ${ui.cat === c ? 'on' : ''}" data-wh-cat="${esc(c)}" aria-pressed="${ui.cat === c}">${esc(c || 'All')}</button>`).join('')}</div>` : '';
    return `<div class="ws-tools"><label class="ws-filter-q"><span class="vh">Search stock</span><input type="search" data-wh-q="stockQ" value="${esc(ui.stockQ)}" placeholder="Name, SKU, brand or barcode"></label><span class="sp"></span>${btn('Bulk upload', 'data-wh-upload="product"')}${btn('Receive stock', 'data-wh-receive')}<button type="button" class="ws-btn primary" data-new="product">Add product</button></div>${chips}
      ${recs('product').length ? `<div class="ws-table-wrap"><table class="ws-table ws-click"><thead><tr><th>Product</th><th class="hide-s">Category</th><th class="num">On hand</th><th class="num hide-s">Cases</th><th class="num hide-s">Trade price</th><th class="num hide-s">Value</th><th>Status</th><th><span class="vh">Adjust</span></th></tr></thead><tbody>${list.map(p => { const st = stockState(p); return `<tr data-edit="${p.id}" tabindex="0"><td><b>${esc(p.name)}</b><br><span class="ws-small">${esc([p.sku, p.brand, p.age_group].filter(Boolean).join(' · '))}</span></td><td class="hide-s">${esc(p.category || '')}</td><td class="num">${p.stock == null ? '–' : n0(p.stock).toLocaleString('en-GB')}</td><td class="num hide-s">${p.case_pack > 1 && p.stock != null ? Math.floor(Math.max(0, n0(p.stock)) / p.case_pack) : '–'}</td><td class="num hide-s">${p.price != null ? A.money(p.price) : '–'}</td><td class="num hide-s">${A.money(Math.max(0, n0(p.stock)) * n0(p.cost))}</td><td>${st ? `<span class="ws-chip ${st === 'In stock' ? 'good' : st === 'Reorder' ? 'warn' : 'bad'}">${st}</span>` : ''}</td><td class="num"><button type="button" class="ws-btn small" data-wh-adjust="${p.id}">Adjust</button></td></tr>`; }).join('') || '<tr><td colspan="8" class="ws-muted">Nothing matches.</td></tr>'}</tbody></table></div>`
        : `<div class="ws-empty"><p>Upload your product list from Excel, or add products one by one.</p><div class="ws-row">${btn('Bulk upload', 'data-wh-upload="product"', 'primary')}<button type="button" class="ws-btn" data-new="product">Add product</button></div></div>`}`;
  }

  function agingData(side) {
    const docs = side === 'ar' ? recs('invoice').filter(invOpen) : recs('bill').filter(billOpen);
    const groups = new Map();
    for (const d of docs) {
      const who = side === 'ar' ? d.customer : d.supplier, k = String(who || '').toLowerCase();
      if (!groups.has(k)) groups.set(k, { name: who, b: [0, 0, 0, 0, 0], docs: [] });
      const g = groups.get(k); g.b[bucketOf(daysLate(d.due))] += A.cur.conv(bal(d), d, side === 'ar' ? A.cur.sell() : A.cur.buy()); g.docs.push(d);
    }
    const list = [...groups.values()].sort((a, b) => b.b.reduce((x, y) => x + y, 0) - a.b.reduce((x, y) => x + y, 0));
    const totals = [0, 1, 2, 3, 4].map(i => r2(list.reduce((a, g) => a + g.b[i], 0)));
    return { list, totals, total: r2(totals.reduce((a, b) => a + b, 0)) };
  }
  function aging() {
    const { list, totals, total } = agingData(ui.side);
    const isAr = ui.side === 'ar';
    // What customers owe is in the selling currency; what you owe suppliers is in the purchase currency.
    const cur = isAr ? A.cur.sell() : A.cur.buy(), m = v => A.money(v, cur);
    const bar = total ? `<div class="wh-bar" role="img" aria-label="${BUCKETS.map((b, i) => `${b}: ${m(totals[i])}`).join(', ')}">${totals.map((v, i) => v ? `<span class="wh-b${i}" style="flex:${v}"></span>` : '').join('')}</div>` : '';
    return `<div class="ws-tools"><div class="ws-seg" role="tablist">${[['ar', 'Customers owe you'], ['ap', 'You owe suppliers']].map(([k, l]) => `<button type="button" role="tab" aria-selected="${ui.side === k}" class="${ui.side === k ? 'on' : ''}" data-wh-side="${k}">${l}</button>`).join('')}</div><span class="sp"></span>${list.length ? btn('Export CSV', 'data-wh-export-aging', 'ghost') : ''}</div>
      <section class="ws-card"><div class="ws-card-head"><h3>${m(total)}</h3><span class="ws-small">${isAr ? 'still to collect' : 'still to pay'}, by days past the due date${!isAr && A.cur.two() ? ` · in ${esc(cur)}, as your suppliers bill you` : ''}</span></div>${bar}
      <ul class="wh-legend">${BUCKETS.map((b, i) => `<li><i class="wh-b${i}"></i>${b}<b>${m(totals[i])}</b></li>`).join('')}</ul></section>
      ${list.length ? `<div class="ws-table-wrap"><table class="ws-table"><thead><tr><th>${isAr ? 'Customer' : 'Supplier'}</th>${BUCKETS.map((b, i) => `<th class="num ${i === 0 ? 'hide-s' : ''}">${b}</th>`).join('')}<th class="num">Total</th></tr></thead><tbody>${list.map(g => `<tr><td><b>${esc(g.name)}</b><br><span class="ws-small">${g.docs.length} open</span></td>${g.b.map((v, i) => `<td class="num ${i === 0 ? 'hide-s' : ''} ${i >= 3 && v ? 'wh-bad' : ''}">${v ? m(v) : '–'}</td>`).join('')}<td class="num"><b>${m(g.b.reduce((a, b) => a + b, 0))}</b></td></tr>`).join('')}</tbody><tfoot><tr><td>Total</td>${totals.map((v, i) => `<td class="num ${i === 0 ? 'hide-s' : ''}">${m(v)}</td>`).join('')}<td class="num">${m(total)}</td></tr></tfoot></table></div>` : `<div class="ws-empty"><p>${isAr ? 'No customer owes you anything right now.' : 'Nothing to pay suppliers right now.'}</p></div>`}`;
  }

  function setup() {
    const s = settings(), cats = recs('category'), tiers = recs('price_list');
    const inp = (k, label, ph = '', type = 'text', hint = '') => field(`wh-s-${k}`, label, `<input id="wh-s-${k}" name="${k}" type="${type}" value="${esc(s[k] ?? '')}" placeholder="${esc(ph)}" ${type === 'number' ? 'inputmode="decimal" min="0" max="100" step="0.01"' : ''}>`, hint);
    return `<div class="ws-grid2">
      <section class="ws-card"><h3>Invoice details</h3><p class="ws-muted">Printed on every invoice PDF. ${A.S.profile.logo ? 'Your logo from Settings is included.' : '<a href="#settings">Add your logo in Settings</a> to put it on your invoices.'}</p>
        <form id="wh-settings" class="ws-form">${inp('prefix', 'Invoice number starts with', 'INV-')}${inp('taxLabel', 'Tax name', 'VAT')}${inp('taxRate', 'Tax rate %', '0', 'number', 'Use 0 if you do not charge tax.')}${inp('taxId', 'Tax or trade licence number', 'TRN / VAT / CR')}${inp('phone', 'Phone or WhatsApp', '+974 5000 0000')}
        ${field('wh-s-address', 'Business address', `<textarea id="wh-s-address" name="address" rows="2">${esc(s.address || '')}</textarea>`, '', true)}
        ${field('wh-s-paymentDetails', 'How to pay you', `<textarea id="wh-s-paymentDetails" name="paymentDetails" rows="3" placeholder="Bank, account name, IBAN">${esc(s.paymentDetails || '')}</textarea>`, '', true)}
        ${inp('footer', 'Thank-you note', 'Thank you for your business.')}
        <div class="ws-row"><button class="ws-btn primary" type="submit">Save invoice details</button></div><p class="ws-small" role="status" id="wh-settings-status"></p></form></section>
      <div>
        <section class="ws-card"><div class="ws-card-head"><h3>Categories</h3><button type="button" class="ws-btn small" data-new="category">Add</button></div>${cats.length ? `<div class="wh-chips">${cats.map(c => `<button type="button" class="wh-pill" data-edit="${c.id}">${esc(c.name)} <small>${recs('product').filter(p => p.category === c.name).length}</small></button>`).join('')}</div>` : '<p class="ws-muted">Group products, for example Plush toys, Puzzles, Outdoor. Uploads add categories for you.</p>'}</section>
        <section class="ws-card"><div class="ws-card-head"><h3>Price tiers</h3><button type="button" class="ws-btn small" data-new="price_list">Add</button></div><p class="ws-muted">A tier is a discount off your trade price. Pick one for each customer; new invoices use it.</p>${tiers.length ? `<ul class="wh-list">${tiers.map(t => `<li data-edit="${t.id}" tabindex="0" class="wh-click"><span>${esc(t.name)}<small>${recs('customer').filter(c => c.price_list === t.id).length} customers</small></span><b>${n0(t.discount) ? `${n0(t.discount)}% off` : 'Trade price'}</b></li>`).join('')}</ul>` : ''}</section>
        <section class="ws-card"><h3>Bulk upload</h3><p class="ws-muted">Bring everything in from Excel or Google Sheets: copy the cells and paste, or upload a CSV file.</p><div class="ws-row">${btn('Products', 'data-wh-upload="product"')}${btn('Customers', 'data-wh-upload="customer"')}${btn('Suppliers', 'data-wh-upload="supplier"')}${btn('Stock count', 'data-wh-upload="stock"')}</div></section>
      </div></div>`;
  }

  function after(main, api) {
    A = api;
    const rerender = () => A.draw();
    main.querySelectorAll('[data-wh-tab]').forEach(b => b.addEventListener('click', () => { ui.tab = b.dataset.whTab; rerender(); }));
    main.querySelectorAll('[data-wh-side]').forEach(b => b.addEventListener('click', () => { ui.side = b.dataset.whSide; rerender(); }));
    main.querySelectorAll('[data-wh-cat]').forEach(b => b.addEventListener('click', () => { ui.cat = b.dataset.whCat; rerender(); }));
    main.querySelectorAll('[data-wh-set]').forEach(s => s.addEventListener('change', () => { ui[s.dataset.whSet] = s.value; rerender(); }));
    main.querySelectorAll('[data-wh-q]').forEach(input => input.addEventListener('input', () => { const k = input.dataset.whQ; ui[k] = input.value; const pos = input.selectionStart; rerender(); const n = document.querySelector(`[data-wh-q="${k}"]`); n?.focus(); try { n?.setSelectionRange(pos, pos); } catch {} }));
    const stop = (sel, fn) => main.querySelectorAll(sel).forEach(b => b.addEventListener('click', e => { e.stopPropagation(); fn(b); }));
    stop('[data-wh-new-invoice]', () => newInvoice());
    stop('[data-wh-new-quote]', () => newQuote());
    stop('[data-wh-new-consign]', () => newConsign());
    stop('[data-wh-cn-share]', b => { const c = byId(b.dataset.whCnShare); if (c) cnShareSheet(c); });
    main.querySelectorAll('[data-wh-settle]').forEach(tr => { const go = () => { const c = byId(tr.dataset.whSettle); if (c) settle(c); }; tr.addEventListener('click', go); tr.addEventListener('keydown', e => { if (e.key === 'Enter') go(); }); });
    stop('[data-wh-receive]', () => receive());
    stop('[data-wh-bid-share]', b => { const q = byId(b.dataset.whBidShare); if (q) share(qDoc(q)); });
    stop('[data-wh-credit-pdf]', async b => { const c = byId(b.dataset.whCreditPdf); if (c) download(await pdfFor(crDoc(c)), `${c.number}.pdf`); });
    const rowGo = (sel, key, fn) => main.querySelectorAll(sel).forEach(tr => { const go = () => { const r = byId(tr.dataset[key]); if (r) fn(r); }; tr.addEventListener('click', go); tr.addEventListener('keydown', e => { if (e.key === 'Enter') go(); }); });
    rowGo('[data-wh-bid]', 'whBid', q => quoteSheet(q));
    rowGo('[data-wh-credit]', 'whCredit', c => creditDone(c));
    stop('[data-wh-upload]', b => upload(b.dataset.whUpload));
    stop('[data-wh-adjust]', b => adjust(b.dataset.whAdjust));
    stop('[data-wh-share]', b => { const inv = byId(b.dataset.whShare); if (inv) share(inv); });
    stop('[data-wh-export-aging]', () => exportAging());
    main.querySelector('#wh-settings')?.addEventListener('submit', async e => {
      e.preventDefault();
      const f = e.target, status = f.querySelector('#wh-settings-status'), b = f.querySelector('[type=submit]');
      const body = Object.fromEntries([...new FormData(f)].map(([k, v]) => [k, String(v)]));
      if (body.taxRate === '') body.taxRate = '0';
      b.disabled = true; status.textContent = 'Saving…';
      try { A.S.profile = (await A.call('/api/ws/profile', { invoiceSettings: body })).profile; status.textContent = 'Saved. New invoices use these details.'; }
      catch (err) { status.textContent = err.quiet ? '' : err.message; }
      finally { b.disabled = false; }
    });
  }

  /* ---------- sheets ---------- */
  function openSheet({ title, body, foot, wide = true, onClose }) {
    const sheet = A.sheet();
    sheet.innerHTML = `<div class="ws-scrim" data-close></div><form class="ws-sheet wh-sheet ${wide ? 'wh-wide' : ''}" role="dialog" aria-modal="true" aria-labelledby="wh-sheet-title" novalidate><header><h2 id="wh-sheet-title">${title}</h2><button type="button" class="ws-x" data-close aria-label="Close">${A.icon('M6 6l12 12M18 6L6 18')}</button></header><div class="ws-sheet-body">${body}<p class="ws-err" role="alert" hidden></p></div><footer>${foot}</footer></form>`;
    sheet.hidden = false;
    const form = sheet.querySelector('form'), err = sheet.querySelector('.ws-err');
    let scope;
    const close = () => { scope.release(); sheet.hidden = true; sheet.innerHTML = ''; onClose?.(); };
    scope = A.modal(sheet, { initial: () => form.querySelector('input:not([type=hidden]),select,textarea'), dismiss: close });
    sheet.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', close));
    const showError = m => { err.textContent = m; err.hidden = !m; if (m) err.scrollIntoView({ block: 'nearest' }); };
    const pending = (on, label) => { const s = form.querySelector('[type=submit]'); if (s) { s.disabled = on; if (label) s.textContent = label; } };
    return { sheet, form, close, showError, pending };
  }

  const productOptions = () => recs('product').sort((a, b) => a.name.localeCompare(b.name)).map(p => `<option value="${esc(p.id)}">${esc(p.name)}${p.sku ? ` · ${esc(p.sku)}` : ''}</option>`).join('');
  function lineEditor(container, { price, showStock, priceLabel, currency }) {
    const read = row => { const p = byId(row.querySelector('.wh-p').value); return { p, qty: Math.floor(Number(row.querySelector('.wh-q').value) || 0), price: r2(row.querySelector('.wh-pr').value) }; };
    const listeners = [];
    const refresh = () => {
      container.querySelectorAll('.wh-line').forEach(row => {
        const { p, qty, price: pr } = read(row);
        row.querySelector('.wh-lt').textContent = A.money(qty * pr, currency);
        const cp = n0(p?.case_pack), cases = cp > 1 ? `${Math.floor(qty / cp)} case${Math.floor(qty / cp) === 1 ? '' : 's'} of ${cp}${qty % cp ? ` + ${qty % cp}` : ''}` : '';
        const short = showStock && p && p.stock != null && qty > n0(p.stock);
        const hint = row.querySelector('.wh-hint');
        hint.textContent = [cases, showStock && p?.stock != null ? `${n0(p.stock)} in stock` : '', short ? 'not enough stock' : ''].filter(Boolean).join(' · ');
        hint.classList.toggle('bad', !!short);
      });
      listeners.forEach(fn => fn(lines()));
    };
    const lines = () => [...container.querySelectorAll('.wh-line')].map(read).filter(l => l.p);
    const add = () => {
      const first = recs('product').filter(p => !showStock || p.stock == null || n0(p.stock) > 0).sort((a, b) => a.name.localeCompare(b.name))[0] || recs('product')[0];
      const row = document.createElement('div'); row.className = 'wh-line';
      const n = container.children.length + 1;
      row.innerHTML = `<div class="ws-f"><label for="wh-p${n}">Product</label><select id="wh-p${n}" class="wh-p">${productOptions()}</select><small class="wh-hint"></small></div><div class="ws-f"><label for="wh-q${n}">Qty</label><input id="wh-q${n}" class="wh-q" inputmode="numeric" pattern="[0-9]*"></div><div class="ws-f"><label for="wh-pr${n}">${priceLabel}</label><input id="wh-pr${n}" class="wh-pr" inputmode="decimal"></div><div class="wh-lt" aria-live="off"></div><button type="button" class="ws-x wh-rm" aria-label="Remove line">${A.icon('M6 6l12 12M18 6L6 18', 16)}</button>`;
      container.append(row);
      const sel = row.querySelector('.wh-p');
      const setFrom = p => { row.querySelector('.wh-q').value = Math.max(1, n0(p?.case_pack) || 1); row.querySelector('.wh-pr').value = p ? price(p) : ''; };
      sel.value = first?.id || ''; setFrom(first);
      sel.addEventListener('change', () => { setFrom(byId(sel.value)); refresh(); });
      row.querySelectorAll('input').forEach(i => i.addEventListener('input', refresh));
      row.querySelector('.wh-rm').addEventListener('click', () => { row.remove(); refresh(); });
      refresh();
      if (container.children.length > 1) sel.focus();
    };
    const reprice = () => { container.querySelectorAll('.wh-line').forEach(row => { const p = byId(row.querySelector('.wh-p').value); if (p) row.querySelector('.wh-pr').value = price(p); }); refresh(); };
    return { add, lines, refresh, reprice, onChange: fn => listeners.push(fn) };
  }

  function newInvoice(customerId) {
    if (!recs('product').length) { A.toast('Add or upload your products first.'); upload('product'); return; }
    if (!recs('customer').length) { A.toast('Add a customer first.'); A.openForm('customer'); return; }
    const customers = recs('customer').sort((a, b) => a.name.localeCompare(b.name));
    const first = byId(customerId) || customers[0], s = settings();
    const body = `<div class="wh-grid">${field('wh-c', 'Customer', `<select id="wh-c">${customers.map(c => `<option value="${esc(c.id)}" ${c.id === first.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}</select>`, '<span id="wh-c-info"></span>')}
      ${field('wh-d', 'Invoice date', `<input id="wh-d" type="date" value="${today()}">`)}${field('wh-due', 'Payment due', `<input id="wh-due" type="date">`)}</div>
      <div class="wh-lines" id="wh-lines"></div><button type="button" class="ws-btn small" id="wh-add-line">+ Add product</button>
      <div class="wh-grid wh-bottom">${field('wh-notes', 'Note on invoice', '<textarea id="wh-notes" rows="2" placeholder="PO number, delivery note…"></textarea>', '', true)}
      <dl class="wh-totals"><div><dt>Subtotal</dt><dd id="wh-sub"></dd></div><div><dt><label for="wh-tax">${esc(s.taxLabel || 'Tax')} %</label> <input id="wh-tax" inputmode="decimal" value="${n0(s.taxRate)}"></dt><dd id="wh-taxv"></dd></div><div class="grand"><dt>Total</dt><dd id="wh-total"></dd></div></dl></div>`;
    const ui2 = openSheet({ title: 'New invoice', body, foot: '<span class="sp"></span><button type="button" class="ws-btn ghost" data-close>Cancel</button><button type="submit" class="ws-btn primary">Create invoice</button>' });
    const $ = id => ui2.form.querySelector(`#${id}`);
    const cust = () => byId($('wh-c').value);
    const editor = lineEditor($('wh-lines'), { price: p => tierPrice(p, cust()), showStock: true, priceLabel: 'Unit price' });
    const total = () => { const sub = r2(editor.lines().reduce((a, l) => a + l.qty * l.price, 0)), tax = r2(sub * n0($('wh-tax').value) / 100); return { sub, tax, total: r2(sub + tax) }; };
    const showTotals = () => { const t = total(); $('wh-sub').textContent = A.money(t.sub); $('wh-taxv').textContent = A.money(t.tax); $('wh-total').textContent = A.money(t.total); creditInfo(); };
    const owed = c => recs('invoice').filter(i => invOpen(i) && (i.customer_id === c.id || i.customer === c.name)).reduce((a, i) => a + bal(i), 0);
    const creditInfo = () => {
      const c = cust(), o = owed(c), lim = n0(c.credit_limit), t = total().total;
      const over = lim > 0 && o + t > lim;
      $('wh-c-info').innerHTML = `${esc(tierOf(c)?.name || 'Trade price')} · ${c.terms_days != null ? `${c.terms_days} days` : '30 days'} · owes ${A.money(o)}${lim ? ` of ${A.money(lim)} limit` : ''}${over ? ' · <b class="wh-bad">over credit limit</b>' : ''}${c.phone ? '' : ' · <b class="wh-bad">no WhatsApp number</b>'}`;
    };
    const setDue = () => { const c = cust(); $('wh-due').value = addDays($('wh-d').value || today(), c.terms_days != null ? c.terms_days : 30); };
    editor.onChange(showTotals);
    $('wh-c').addEventListener('change', () => { setDue(); editor.reprice(); });
    $('wh-d').addEventListener('change', setDue);
    $('wh-tax').addEventListener('input', showTotals);
    $('wh-add-line').addEventListener('click', () => editor.add());
    setDue(); editor.add();
    ui2.form.addEventListener('submit', async e => {
      e.preventDefault(); ui2.showError('');
      const lines = editor.lines();
      if (!lines.length || lines.some(l => l.qty < 1)) { ui2.showError('Each line needs a quantity of 1 or more.'); return; }
      const c = cust(), t = total();
      if (n0(c.credit_limit) > 0 && owed(c) + t.total > n0(c.credit_limit) && !confirm(`${c.name} will owe ${A.money(owed(c) + t.total)}, over their ${A.money(c.credit_limit)} credit limit. Create the invoice anyway?`)) return;
      ui2.pending(true, 'Creating…');
      try {
        const out = await A.call('/api/ws/wholesale/invoices', { customer_id: c.id, issued: $('wh-d').value, due: $('wh-due').value, tax_rate: $('wh-tax').value, notes: $('wh-notes').value, lines: lines.map(l => ({ product_id: l.p.id, qty: l.qty, price: l.price })) });
        ui2.close(); A.draw(); shareSheet(out.invoice, true);
      } catch (err) { if (!err.quiet) ui2.showError(err.message); ui2.pending(false, 'Create invoice'); }
    });
  }

  /* Bid / quotation: same lines and prices as an invoice, with payment terms and a validity date.
     Saved as a bid (Wholesale → Bids); stock does not move until it is turned into an invoice or consignment. */
  const QUOTE_TERMS = [['0', 'Ready cash'], ['30', '30 days credit'], ['60', '60 days credit'], ['90', '90 days credit']];
  function newQuote(customerId) {
    if (!recs('product').length) { A.toast('Add or upload your products first.'); upload('product'); return; }
    const customers = recs('customer').sort((a, b) => a.name.localeCompare(b.name));
    const first = byId(customerId) || customers[0], s = settings();
    const custCtl = customers.length
      ? `<select id="wh-c">${customers.map(c => `<option value="${esc(c.id)}" ${c.id === first?.id ? 'selected' : ''}>${esc(c.name)}</option>`).join('')}<option value="">Someone new (type below)</option></select><input id="wh-cn" placeholder="Customer or shop name" maxlength="120" hidden>`
      : '<input id="wh-cn" placeholder="Customer or shop name" maxlength="120" required>';
    const body = `<div class="wh-grid">${field('wh-c', 'Bid for', custCtl)}
      ${field('wh-d', 'Bid date', `<input id="wh-d" type="date" value="${today()}">`)}${field('wh-v', 'Valid until', `<input id="wh-v" type="date" value="${addDays(today(), 14)}">`)}
      ${field('wh-t', 'Payment terms', `<div class="wh-terms" role="radiogroup">${QUOTE_TERMS.map(([v, l], i) => `<label class="wh-term"><input type="radio" name="wh-t" value="${v}" ${i === 1 ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div>`, '', true)}</div>
      <div class="wh-lines" id="wh-lines"></div><button type="button" class="ws-btn small" id="wh-add-line">+ Add product</button>
      <div class="wh-grid wh-bottom">${field('wh-notes', 'Note on bid', '<textarea id="wh-notes" rows="2" placeholder="Delivery, minimum order, consignment terms…"></textarea>', '', true)}
      <dl class="wh-totals"><div><dt>Subtotal</dt><dd id="wh-sub"></dd></div><div><dt><label for="wh-tax">${esc(s.taxLabel || 'Tax')} %</label> <input id="wh-tax" inputmode="decimal" value="${n0(s.taxRate)}"></dt><dd id="wh-taxv"></dd></div><div class="grand"><dt>Bid total</dt><dd id="wh-total"></dd></div></dl></div>`;
    const ui2 = openSheet({ title: 'New bid / quotation', body, foot: '<span class="sp"></span><button type="button" class="ws-btn ghost" data-close>Cancel</button><button type="submit" class="ws-btn primary">Save bid</button>' });
    const $ = id => ui2.form.querySelector(`#${id}`);
    const cust = () => $('wh-c') ? byId($('wh-c').value) : null;
    $('wh-c')?.addEventListener('change', () => { const n = $('wh-cn'); n.hidden = !!$('wh-c').value; if (!n.hidden) n.focus(); editor.reprice(); });
    const editor = lineEditor($('wh-lines'), { price: p => tierPrice(p, cust()), showStock: true, priceLabel: 'Unit price' });
    const total = () => { const sub = r2(editor.lines().reduce((a, l) => a + l.qty * l.price, 0)), tax = r2(sub * n0($('wh-tax').value) / 100); return { sub, tax, total: r2(sub + tax) }; };
    const showTotals = () => { const t = total(); $('wh-sub').textContent = A.money(t.sub); $('wh-taxv').textContent = A.money(t.tax); $('wh-total').textContent = A.money(t.total); };
    editor.onChange(showTotals);
    $('wh-tax').addEventListener('input', showTotals);
    $('wh-add-line').addEventListener('click', () => editor.add());
    editor.add();
    ui2.form.addEventListener('submit', async e => {
      e.preventDefault(); ui2.showError('');
      const lines = editor.lines();
      if (!lines.length || lines.some(l => l.qty < 1)) { ui2.showError('Each line needs a quantity of 1 or more.'); return; }
      const c = cust(), name = c ? c.name : ($('wh-cn')?.value || '').trim();
      if (!name) { ui2.showError('Who is this bid for?'); return; }
      const days = Number(ui2.form.querySelector('input[name="wh-t"]:checked')?.value || 0);
      ui2.pending(true, 'Saving…');
      try {
        const out = await A.call('/api/ws/wholesale/quotes', { customer_id: c?.id || null, customer: name, date: $('wh-d').value || today(), valid_until: $('wh-v').value || null, terms_days: days, tax_rate: n0($('wh-tax').value), notes: $('wh-notes').value, lines: lines.map(l => ({ product_id: l.p.id, qty: l.qty, price: l.price })) });
        ui2.close(); ui.tab = 'bids'; A.draw(); quoteSheet(out.quote, true);
      } catch (err) { if (!err.quiet) ui2.showError(err.message); ui2.pending(false, 'Save bid'); }
    });
  }
  function shareSheet(inv, created = false) {
    const c = customerOf(inv);
    const body = `<p class="wh-done">${created ? (inv.consignment_id ? 'Invoice created for the items the shop sold.' : 'Invoice created. Stock has been updated.') : ''}</p><div class="wh-summary"><div><span>Invoice</span><b>${esc(inv.number || '')}</b></div><div><span>Customer</span><b>${esc(inv.customer)}</b></div><div><span>Total</span><b>${A.money(inv.amount, inv.currency)}</b></div><div><span>Due</span><b>${esc(fmtDate(inv.due))}</b></div></div>
      <p class="ws-muted">${c?.phone ? `Send the PDF to ${esc(c.phone)} on WhatsApp. On a phone, choose WhatsApp in the share menu. On a computer, the PDF downloads and WhatsApp opens so you can attach it.` : 'This customer has no WhatsApp number yet. You can still share or download the PDF.'}</p>`;
    const s = openSheet({ title: created ? 'Send the invoice' : `Invoice ${esc(inv.number || '')}`, body, wide: false, foot: `${inv.lines?.length && !paid(inv) && !inv.consignment_id ? '<button type="button" class="ws-btn ghost danger" data-wh-cancel>Cancel invoice</button>' : ''}${inv.lines?.length ? '<button type="button" class="ws-btn ghost" data-wh-dn>Delivery note</button>' : ''}${inv.lines?.length && !created ? '<button type="button" class="ws-btn ghost" data-wh-cr>Return / credit</button>' : ''}<span class="sp"></span><button type="button" class="ws-btn" data-wh-dl>Download PDF</button><button type="submit" class="ws-btn primary">Share on WhatsApp</button>` });
    s.form.querySelector('[data-wh-dl]').addEventListener('click', async () => { try { download(await pdfFor(inv), `${inv.number || 'invoice'}.pdf`); } catch (err) { s.showError(err.message); } });
    s.form.querySelector('[data-wh-dn]')?.addEventListener('click', async () => { try { await deliveryNote(inv); } catch (err) { s.showError(err.message); } });
    s.form.querySelector('[data-wh-cr]')?.addEventListener('click', () => { s.close(); creditSheet(byId(inv.id) || inv); });
    s.form.querySelector('[data-wh-cancel]')?.addEventListener('click', async () => {
      if (!confirm(`Cancel ${inv.number}? Its stock goes back on the shelf and the invoice is removed.`)) return;
      try { await A.call(`/api/ws/wholesale/invoices/${encodeURIComponent(inv.id)}/cancel`, { revision: inv.revision }); s.close(); A.draw(); A.toast('Invoice cancelled. Stock returned.'); }
      catch (err) { if (!err.quiet) s.showError(err.message); }
    });
    s.form.addEventListener('submit', async e => { e.preventDefault(); s.pending(true, 'Preparing…'); try { await share(inv, true); } catch (err) { s.showError(err.message); } finally { s.pending(false, 'Share on WhatsApp'); } });
  }

  function receive() {
    if (!recs('product').length) { A.toast('Add or upload your products first.'); upload('product'); return; }
    const sups = recs('supplier').sort((a, b) => a.name.localeCompare(b.name));
    // Buying in another currency (AED from the UAE, selling in QAR): costs and the bill are in the
    // suppliers' currency; product cost is kept in the selling currency at the rate below.
    const two = A.cur.two(), buy = A.cur.buy(), sell = A.cur.sell(), mBuy = v => A.money(v, buy);
    const lastCost = p => { for (const b of recs('bill').filter(x => (x.currency || sell) === buy && Array.isArray(x.lines)).sort((x, y) => String(y.date || '').localeCompare(String(x.date || '')))) { const l = b.lines.find(z => z.product_id === p.id); if (l) return l.cost; } return p.cost == null || p.cost === '' ? '' : two && A.cur.rate() ? r2(n0(p.cost) / A.cur.rate()) : p.cost; };
    const body = `<div class="wh-grid">${field('wh-s', 'Supplier', `<input id="wh-s" list="wh-sups" autocomplete="off" value="${esc(sups[0]?.name || '')}" maxlength="160"><datalist id="wh-sups">${sups.map(x => `<option value="${esc(x.name)}">`).join('')}</datalist>`, 'A new name adds the supplier.')}${field('wh-bn', "Supplier's bill number", '<input id="wh-bn" maxlength="60">')}${field('wh-bd', 'Bill date', `<input id="wh-bd" type="date" value="${today()}">`)}</div>
      <div class="wh-lines" id="wh-rlines"></div><button type="button" class="ws-btn small" id="wh-radd">+ Add product</button>
      <div class="wh-grid wh-bottom">${field('wh-ba', two ? `Bill total (${esc(buy)})` : 'Bill total', '<input id="wh-ba" inputmode="decimal">', 'What the supplier billed. Leave as is to use the line total.')}${two ? field('wh-fx', `Exchange rate: ${esc(buy)} 1 = ${esc(sell)}`, `<input id="wh-fx" inputmode="decimal" value="${esc(String(A.cur.rate() ?? ''))}">`, 'From your bank, or the fixed peg. Saved on this bill.') : ''}${field('wh-fr', `Freight and clearing (${esc(sell)})`, '<input id="wh-fr" inputmode="decimal" placeholder="0">', 'What you paid to bring it in. Optional.')}${field('wh-cu', `Customs duty (${esc(sell)})`, '<input id="wh-cu" inputmode="decimal" placeholder="0">', 'Optional. Both are added to each unit’s cost, so your margins are real.')}<p class="ws-small" id="wh-rsum"></p></div>`;
    const s = openSheet({ title: 'Receive stock', body, foot: '<span class="sp"></span><button type="button" class="ws-btn ghost" data-close>Cancel</button><button type="submit" class="ws-btn primary">Receive and add bill</button>' });
    const $ = id => s.form.querySelector(`#${id}`);
    const editor = lineEditor($('wh-rlines'), { price: lastCost, showStock: false, priceLabel: two ? `Unit cost (${buy})` : 'Unit cost', currency: buy });
    let touched = false;
    $('wh-ba').addEventListener('input', () => { touched = true; });
    const rate = () => n0(String($('wh-fx')?.value || '').replace(/,/g, ''));
    const landed = () => r2(n0(String($('wh-fr').value || '').replace(/,/g, '')) + n0(String($('wh-cu').value || '').replace(/,/g, '')));
    const sum = () => { const lines = editor.lines(), t = r2(lines.reduce((a, l) => a + l.qty * l.price, 0)), units = lines.reduce((a, l) => a + l.qty, 0);
      const extra = landed() > 0 ? ` Plus ${A.money(landed(), sell)} freight and customs${units ? `, about ${A.money(r2(landed() / units), sell)} a unit` : ''}.` : '';
      $('wh-rsum').textContent = (two ? `${units} units · lines total ${mBuy(t)}${rate() > 0 ? ` ≈ ${A.money(r2(t * rate()), sell)}` : ''}. Product costs are kept in ${sell} as a running average.` : `${units} units · lines total ${A.money(t)}. Unit costs become a running average.`) + extra;
      if (!touched) $('wh-ba').value = t || ''; };
    editor.onChange(sum);
    $('wh-fx')?.addEventListener('input', sum);
    $('wh-fr').addEventListener('input', sum); $('wh-cu').addEventListener('input', sum);
    $('wh-radd').addEventListener('click', () => editor.add());
    editor.add();
    s.form.addEventListener('submit', async e => {
      e.preventDefault(); s.showError('');
      const lines = editor.lines();
      if (!$('wh-s').value.trim()) { s.showError('Choose or type the supplier.'); return; }
      if (!lines.length || lines.some(l => l.qty < 1)) { s.showError('Each line needs a quantity of 1 or more.'); return; }
      if (two && !(rate() > 0)) { s.showError(`Enter the exchange rate: what ${buy} 1 is worth in ${sell}.`); return; }
      s.pending(true, 'Saving…');
      try { const out = await A.call('/api/ws/wholesale/receive', { supplier: $('wh-s').value.trim(), number: $('wh-bn').value.trim(), date: $('wh-bd').value, amount: $('wh-ba').value, ...(two && { fx_rate: rate() }), freight: $('wh-fr').value.replace(/,/g, ''), customs: $('wh-cu').value.replace(/,/g, ''), lines: lines.map(l => ({ product_id: l.p.id, qty: l.qty, cost: l.price })) }); s.close(); A.draw(); A.toast(`Stock received. Bill ${out.bill.number || ''} added to payables.`); }
      catch (err) { if (!err.quiet) s.showError(err.message); s.pending(false, 'Receive and add bill'); }
    });
  }

  function adjust(productId) {
    const p = byId(productId); if (!p) return;
    const kinds = { opening: 'Opening', sale: 'Invoice', purchase: 'Received', adjust: 'Adjusted', count: 'Counted', return: 'Returned', cancel: 'Undone', consign: 'To shop (consignment)' };
    const moves = (p.moves || []).slice(0, 12);
    const body = `<p class="wh-done"><b>${esc(p.name)}</b> · ${p.stock == null ? 'not counted yet' : `${n0(p.stock)} on hand`}</p><div class="wh-grid">${field('wh-am', 'Change', '<select id="wh-am"><option value="set">Set counted quantity</option><option value="add">Add units</option><option value="remove">Remove units</option></select>')}${field('wh-aq', 'Units', `<input id="wh-aq" inputmode="numeric" pattern="[0-9]*" value="${p.stock ?? ''}">`)}${field('wh-ar', 'Reason', `<select id="wh-ar">${['Stock count', 'Damaged', 'Customer return', 'Samples', 'Found stock', 'Other'].map(r => `<option>${r}</option>`).join('')}</select>`)}${field('wh-an', 'Note', '<input id="wh-an" maxlength="200">')}</div>
      ${moves.length ? `<h3 class="ws-h3">Recent movements</h3><ul class="wh-list wh-moves">${moves.map(m => `<li><span>${esc(kinds[m.kind] || m.kind)} ${m.ref ? `· ${esc(m.ref)}` : ''}<small>${esc(fmtDate(m.date))}${m.note ? ` · ${esc(m.note)}` : ''}</small></span><b class="${m.qty < 0 ? 'bad' : 'good'}">${m.qty > 0 ? '+' : ''}${m.qty}</b><small class="wh-balance">${m.balance}</small></li>`).join('')}</ul>` : ''}`;
    const s = openSheet({ title: 'Adjust stock', body, wide: false, foot: '<span class="sp"></span><button type="button" class="ws-btn ghost" data-close>Cancel</button><button type="submit" class="ws-btn primary">Save</button>' });
    const $ = id => s.form.querySelector(`#${id}`);
    $('wh-am').addEventListener('change', () => { $('wh-aq').value = $('wh-am').value === 'set' ? (p.stock ?? '') : ''; });
    s.form.addEventListener('submit', async e => {
      e.preventDefault(); s.showError(''); s.pending(true, 'Saving…');
      try { await A.call('/api/ws/wholesale/stock', { product_id: p.id, mode: $('wh-am').value, qty: $('wh-aq').value, reason: $('wh-ar').value, note: $('wh-an').value }); s.close(); A.draw(); A.toast('Stock updated.'); }
      catch (err) { if (!err.quiet) s.showError(err.message); s.pending(false, 'Save'); }
    });
  }

  /* ---------- bulk upload ---------- */
  const COLS = {
    product: [['sku', 'SKU', ['sku', 'code', 'itemcode', 'productcode', 'item']], ['name', 'Name', ['name', 'product', 'productname', 'description', 'itemname', 'title']], ['category', 'Category', ['category', 'group', 'type']], ['brand', 'Brand', ['brand', 'make', 'manufacturer']], ['age_group', 'Age group', ['age', 'agegroup', 'agerange', 'ages']], ['case_pack', 'Case pack', ['casepack', 'case', 'cartonqty', 'pack', 'unitspercase', 'cspack', 'carton', 'packsize']], ['barcode', 'Barcode', ['barcode', 'ean', 'upc', 'gtin']], ['unit', 'Unit', ['unit', 'uom']], ['cost', 'Unit cost', ['cost', 'unitcost', 'costprice', 'purchaseprice', 'buyprice']], ['price', 'Trade price', ['price', 'tradeprice', 'wholesale', 'wholesaleprice', 'sellingprice', 'trade', 'saleprice']], ['retail_price', 'Retail price', ['retail', 'rrp', 'retailprice', 'mrp', 'srp']], ['stock', 'Stock', ['stock', 'qty', 'quantity', 'onhand', 'openingstock', 'units', 'balance']], ['reorder_at', 'Reorder at', ['reorder', 'reorderpoint', 'reorderat', 'min', 'minstock', 'minimum']]],
    customer: [['name', 'Customer', ['name', 'customer', 'customername', 'company', 'store', 'shop', 'account']], ['contact_role', 'Contact', ['contact', 'contactperson', 'role', 'contactrole']], ['phone', 'WhatsApp', ['phone', 'mobile', 'whatsapp', 'whatsappnumber', 'tel', 'telephone', 'contactnumber']], ['email', 'Email', ['email', 'emailaddress', 'mail']], ['address', 'Address', ['address', 'location', 'city']], ['tax_id', 'Tax number', ['taxid', 'trn', 'vat', 'vatnumber', 'gstin', 'cr', 'taxnumber']], ['terms_days', 'Credit days', ['terms', 'termsdays', 'paymentterms', 'creditdays', 'days', 'creditterms']], ['credit_limit', 'Credit limit', ['creditlimit', 'limit', 'credit']], ['price_list', 'Price tier', ['pricelist', 'tier', 'pricetier', 'pricelevel']], ['notes', 'Notes', ['notes', 'note', 'remarks']]],
    supplier: [['name', 'Supplier', ['name', 'supplier', 'suppliername', 'vendor', 'company']], ['contact_role', 'Contact', ['contact', 'contactperson', 'role']], ['phone', 'Phone', ['phone', 'mobile', 'whatsapp', 'tel']], ['email', 'Email', ['email', 'mail']], ['terms_days', 'Credit days', ['terms', 'termsdays', 'paymentterms', 'creditdays', 'days']], ['notes', 'Notes', ['notes', 'note', 'remarks']]],
    stock: [['sku', 'SKU', ['sku', 'code', 'itemcode', 'productcode']], ['name', 'Name', ['name', 'product', 'productname', 'description']], ['stock', 'Counted', ['stock', 'qty', 'quantity', 'count', 'counted', 'onhand', 'physical']]],
  };
  const KIND_LABEL = { product: 'Products', customer: 'Customers', supplier: 'Suppliers', stock: 'Stock count' };
  const EXAMPLE = {
    product: ['BLK-1042', 'Rainbow Stacking Blocks', 'Building toys', 'BrightBlocks', '0–2 years', '12', '5012345678900', 'piece', '8.40', '13.20', '16.50', '184', '60'],
    customer: ['Little Acorn Stores', 'Purchasing manager', '+974 5555 0101', 'buying@example.com', 'Doha', '', '30', '5000', 'Key accounts', ''],
    supplier: ['Northstar Toy Works', 'Sales manager', '+86 138 0000 0000', 'sales@example.com', '45', ''],
    stock: ['BLK-1042', 'Rainbow Stacking Blocks', '170'],
  };
  const norm = h => String(h || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  function parseTable(text) {
    text = String(text || '').replace(/^﻿/, '');
    const firstLine = text.split(/\r?\n/, 1)[0] || '';
    const delim = firstLine.includes('\t') ? '\t' : (firstLine.split(';').length > firstLine.split(',').length ? ';' : ',');
    const rows = []; let row = [], cell = '', quoted = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (quoted) { if (ch === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; } else cell += ch; }
      else if (ch === '"' && cell === '') quoted = true;
      else if (ch === delim) { row.push(cell); cell = ''; }
      else if (ch === '\n' || ch === '\r') { if (ch === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
      else cell += ch;
    }
    if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
    return rows.filter(r => r.some(c => String(c).trim()));
  }
  function mapRows(kind, table) {
    const head = table[0].map(norm), cols = COLS[kind];
    const index = Object.fromEntries(cols.map(([k, , aliases]) => [k, head.findIndex(h => aliases.includes(h) || h === norm(k))]));
    const found = cols.filter(([k]) => index[k] >= 0);
    const rows = table.slice(1).map(r => Object.fromEntries(found.map(([k]) => [k, String(r[index[k]] ?? '').trim()])));
    return { found, rows, missing: cols.filter(([k]) => index[k] < 0).map(c => c[1]) };
  }
  function upload(kind = 'product') {
    let parsed = null;
    const body = `<div class="ws-seg" role="tablist" aria-label="What are you uploading?">${Object.entries(KIND_LABEL).map(([k, l]) => `<button type="button" role="tab" data-kind="${k}" aria-selected="${k === kind}" class="${k === kind ? 'on' : ''}">${l}</button>`).join('')}</div>
      <p class="ws-muted wh-cols" id="wh-cols"></p>
      <div class="wh-drop"><label class="ws-btn" for="wh-file">Choose CSV file</label><input id="wh-file" type="file" accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values" class="vh"><button type="button" class="ws-btn ghost" id="wh-tpl">Download template</button></div>
      ${field('wh-paste', 'Or paste from Excel or Google Sheets', '<textarea id="wh-paste" rows="5" placeholder="Copy the cells with the header row, then paste here"></textarea>', 'Saved as .xlsx? Select the cells in Excel, copy, and paste them here.', true)}
      <div id="wh-preview" aria-live="polite"></div>`;
    const s = openSheet({ title: 'Bulk upload', body, foot: '<span class="sp"></span><button type="button" class="ws-btn ghost" data-close>Close</button><button type="submit" class="ws-btn primary" disabled>Upload</button>' });
    const $ = id => s.form.querySelector(`#${id}`), submit = s.form.querySelector('[type=submit]');
    const describe = () => { $('wh-cols').innerHTML = `Columns: <b>${COLS[kind].map(c => c[1]).join(', ')}</b>. ${kind === 'stock' ? 'Matches products by SKU, or by name. Counted becomes the new stock.' : kind === 'product' ? 'Name is needed. A SKU that already exists updates that product.' : 'Name is needed. A name that already exists updates that record.'} Other column names like “Item code”, “RRP” or “Qty” are understood too.`; };
    const preview = text => {
      parsed = null; submit.disabled = true;
      const out = $('wh-preview');
      if (!text.trim()) { out.innerHTML = ''; return; }
      const table = parseTable(text);
      if (table.length < 2) { out.innerHTML = '<p class="ws-err">Include the header row and at least one row of data.</p>'; return; }
      const m = mapRows(kind, table);
      const key = kind === 'stock' ? m.found.some(f => f[0] === 'sku' || f[0] === 'name') && m.found.some(f => f[0] === 'stock') : m.found.some(f => f[0] === 'name') || (kind === 'product' && m.found.some(f => f[0] === 'sku'));
      if (!key) { out.innerHTML = `<p class="ws-err">We could not find the ${kind === 'stock' ? 'SKU and Counted' : 'Name'} column. Check the header row, or download the template.</p>`; return; }
      parsed = m;
      out.innerHTML = `<p class="ws-small"><b>${m.rows.length}</b> row${m.rows.length === 1 ? '' : 's'} ready. Using: ${m.found.map(f => esc(f[1])).join(', ')}.${m.missing.length ? ` Not in your sheet: ${esc(m.missing.join(', '))}.` : ''}</p><div class="ws-table-wrap"><table class="ws-table"><thead><tr>${m.found.map(f => `<th>${esc(f[1])}</th>`).join('')}</tr></thead><tbody>${m.rows.slice(0, 5).map(r => `<tr>${m.found.map(f => `<td>${esc(r[f[0]])}</td>`).join('')}</tr>`).join('')}</tbody></table></div>${m.rows.length > 5 ? `<p class="ws-small">…and ${m.rows.length - 5} more.</p>` : ''}`;
      submit.disabled = false; submit.textContent = `Upload ${m.rows.length} row${m.rows.length === 1 ? '' : 's'}`;
    };
    describe();
    s.form.querySelectorAll('[data-kind]').forEach(b => b.addEventListener('click', () => { kind = b.dataset.kind; s.form.querySelectorAll('[data-kind]').forEach(x => { const on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-selected', on); }); describe(); preview($('wh-paste').value || ''); }));
    $('wh-tpl').addEventListener('click', () => downloadCsv(`${kind}-template.csv`, [COLS[kind].map(c => c[1]), EXAMPLE[kind]]));
    $('wh-file').addEventListener('change', async e => { const f = e.target.files[0]; if (!f) return; if (/\.xlsx?$/i.test(f.name)) { s.showError('That is an Excel file. In Excel choose File → Save As → CSV, or copy the cells and paste them below.'); return; } s.showError(''); const text = await f.text(); $('wh-paste').value = text.length > 400000 ? '' : text; preview(text); });
    $('wh-paste').addEventListener('input', e => preview(e.target.value));
    s.form.addEventListener('submit', async e => {
      e.preventDefault(); if (!parsed) return; s.showError('');
      const total = { added: 0, updated: 0, unchanged: 0, skipped: [] };
      const rows = parsed.rows, size = 100;
      submit.disabled = true;
      try {
        for (let i = 0; i < rows.length; i += size) {
          submit.textContent = `Uploading ${Math.min(i + size, rows.length)} of ${rows.length}…`;
          const out = await A.call('/api/ws/wholesale/import', { kind, rows: rows.slice(i, i + size), firstRow: i + 2 });
          for (const k of ['added', 'updated', 'unchanged']) total[k] += out.result[k];
          total.skipped.push(...out.result.skipped);
        }
      } catch (err) { if (!err.quiet) s.showError(`${err.message} Rows before this point were saved.`); }
      A.draw();
      $('wh-preview').innerHTML = `<div class="wh-result"><p><b>${total.added}</b> added · <b>${total.updated}</b> updated · <b>${total.unchanged}</b> already up to date${total.skipped.length ? ` · <b class="wh-bad">${total.skipped.length}</b> skipped` : ''}</p>${total.skipped.length ? `<ul class="wh-skips">${total.skipped.slice(0, 30).map(x => `<li>Row ${x.row}: ${esc(x.reason)}</li>`).join('')}</ul>` : ''}</div>`;
      submit.textContent = 'Done'; parsed = null;
      A.toast(`${KIND_LABEL[kind]}: ${total.added} added, ${total.updated} updated.`);
    });
  }

  /* ---------- export ---------- */
  function downloadCsv(name, rows) {
    const csv = '﻿' + rows.map(r => r.map(v => `"${String(v ?? '').replaceAll('"', '""')}"`).join(',')).join('\r\n');
    download(new Blob([csv], { type: 'text/csv;charset=utf-8' }), name);
  }
  function download(blob, name) {
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  function exportAging() {
    const isAr = ui.side === 'ar';
    const docs = isAr ? recs('invoice').filter(invOpen) : recs('bill').filter(billOpen);
    downloadCsv(`${isAr ? 'receivables' : 'payables'}-aging-${today()}.csv`, [[isAr ? 'Customer' : 'Supplier', 'Number', 'Date', 'Due', 'Days late', 'Bucket', 'Balance', 'Currency'], ...docs.map(d => { const late = daysLate(d.due); return [isAr ? d.customer : d.supplier, d.number || '', isAr ? d.issued || '' : d.date || '', d.due || '', late, BUCKETS[bucketOf(late)], bal(d), d.currency || A.S.profile.currency]; })]);
  }

  /* ---------- PDF (no library): A4, Helvetica, optional JPEG logo ---------- */
  const W_REG = [278, 278, 355, 556, 556, 889, 667, 191, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 278, 278, 584, 584, 584, 556, 1015, 667, 667, 722, 722, 667, 611, 778, 722, 278, 500, 667, 556, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 278, 278, 278, 469, 556, 333, 556, 556, 500, 556, 556, 278, 556, 556, 222, 222, 500, 222, 833, 556, 556, 556, 556, 333, 500, 278, 556, 500, 722, 500, 500, 500, 334, 260, 334, 584];
  const W_BOLD = [278, 333, 474, 556, 556, 889, 722, 238, 333, 333, 389, 584, 278, 333, 278, 278, 556, 556, 556, 556, 556, 556, 556, 556, 556, 556, 333, 333, 584, 584, 584, 611, 975, 722, 722, 722, 722, 667, 611, 778, 722, 278, 556, 722, 611, 833, 722, 778, 667, 778, 722, 667, 611, 722, 667, 944, 667, 667, 611, 333, 278, 333, 584, 556, 333, 556, 611, 556, 611, 556, 333, 611, 611, 278, 278, 556, 278, 889, 611, 611, 611, 611, 389, 556, 333, 611, 556, 778, 556, 556, 500, 389, 280, 389, 584];
  const WIN = { 0x20ac: 128, 0x201a: 130, 0x192: 131, 0x201e: 132, 0x2026: 133, 0x2020: 134, 0x2021: 135, 0x2c6: 136, 0x2030: 137, 0x160: 138, 0x2039: 139, 0x152: 140, 0x17d: 142, 0x2018: 145, 0x2019: 146, 0x201c: 147, 0x201d: 148, 0x2022: 149, 0x2013: 150, 0x2014: 151, 0x2dc: 152, 0x2122: 153, 0x161: 154, 0x203a: 155, 0x153: 156, 0x17e: 158, 0x178: 159 };
  // Helvetica covers Western European text. Other scripts (for example Arabic) print as "?" in this first version.
  const winCodes = s => [...String(s ?? '').replace(/[   ]/g, ' ')].map(ch => { const c = ch.codePointAt(0); return c < 128 || (c >= 160 && c <= 255) ? c : WIN[c] || 63; });
  const widthOf = (s, size, bold) => winCodes(s).reduce((a, c) => a + ((c >= 32 && c <= 126 ? (bold ? W_BOLD : W_REG)[c - 32] : 556)), 0) * size / 1000;
  const pdfStr = s => `(${winCodes(s).map(c => c === 40 || c === 41 || c === 92 ? `\\${String.fromCharCode(c)}` : c < 32 || c > 126 ? `\\${c.toString(8).padStart(3, '0')}` : String.fromCharCode(c)).join('')})`;

  function makePdf() {
    const PW = 595.28, PH = 841.89, mm = v => v * 72 / 25.4;
    const pages = [[]];
    let page = pages[0], image = null;
    const col = c => c.map(v => (v / 255).toFixed(3)).join(' ');
    const api = {
      W: 210, H: 297,
      addPage() { page = []; pages.push(page); },
      text(x, y, s, { size = 9, bold = false, align = 'left', color = [28, 33, 31] } = {}) {
        const w = widthOf(s, size, bold) * 25.4 / 72; const left = align === 'right' ? x - w : align === 'center' ? x - w / 2 : x;
        page.push(`BT /${bold ? 'F2' : 'F1'} ${size} Tf ${col(color)} rg ${mm(left).toFixed(2)} ${(PH - mm(y)).toFixed(2)} Td ${pdfStr(s)} Tj ET`);
      },
      width: (s, size = 9, bold = false) => widthOf(s, size, bold) * 25.4 / 72,
      wrap(s, size, maxW, bold = false) {
        const out = []; let line = '';
        for (const word of String(s || '').split(/\s+/).filter(Boolean)) {
          const next = line ? `${line} ${word}` : word;
          if (api.width(next, size, bold) <= maxW || !line) line = next; else { out.push(line); line = word; }
        }
        if (line) out.push(line);
        return out.length ? out : [''];
      },
      line(x1, y1, x2, y2, color = [225, 229, 226], w = 0.6) { page.push(`${col(color)} RG ${w} w ${mm(x1).toFixed(2)} ${(PH - mm(y1)).toFixed(2)} m ${mm(x2).toFixed(2)} ${(PH - mm(y2)).toFixed(2)} l S`); },
      rect(x, y, w, h, color) { page.push(`${col(color)} rg ${mm(x).toFixed(2)} ${(PH - mm(y + h)).toFixed(2)} ${mm(w).toFixed(2)} ${mm(h).toFixed(2)} re f`); },
      image(img, x, y, w, h) { image = img; page.push(`q ${mm(w).toFixed(2)} 0 0 ${mm(h).toFixed(2)} ${mm(x).toFixed(2)} ${(PH - mm(y + h)).toFixed(2)} cm /Im1 Do Q`); },
      pageCount: () => pages.length,
      setPage(i) { page = pages[i]; },
      blob() {
        const chunks = []; const offsets = []; let length = 0;
        const push = data => { const bytes = typeof data === 'string' ? Uint8Array.from(data, c => c.charCodeAt(0) & 255) : data; chunks.push(bytes); length += bytes.length; };
        const obj = (n, body) => { offsets[n] = length; push(`${n} 0 obj\n`); if (Array.isArray(body)) body.forEach(push); else push(body); push('\nendobj\n'); };
        push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
        const fontObj = name => `<< /Type /Font /Subtype /Type1 /BaseFont /${name} /Encoding /WinAnsiEncoding >>`;
        const first = 6; // 1 catalog, 2 pages, 3-4 fonts, 5 image (may be empty)
        const kids = pages.map((_, i) => `${first + i * 2} 0 R`).join(' ');
        obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
        obj(2, `<< /Type /Pages /Kids [${kids}] /Count ${pages.length} >>`);
        obj(3, fontObj('Helvetica'));
        obj(4, fontObj('Helvetica-Bold'));
        if (image) obj(5, [`<< /Type /XObject /Subtype /Image /Width ${image.w} /Height ${image.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${image.bytes.length} >>\nstream\n`, image.bytes, '\nendstream']);
        else obj(5, '<< >>');
        pages.forEach((ops, i) => {
          const n = first + i * 2, content = ops.join('\n');
          obj(n, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >>${image ? ' /XObject << /Im1 5 0 R >>' : ''} >> /Contents ${n + 1} 0 R >>`);
          obj(n + 1, `<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
        });
        const count = first + pages.length * 2;
        const xref = length;
        push(`xref\n0 ${count}\n0000000000 65535 f \n${Array.from({ length: count - 1 }, (_, i) => `${String(offsets[i + 1]).padStart(10, '0')} 00000 n \n`).join('')}`);
        push(`trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`);
        return new Blob(chunks, { type: 'application/pdf' });
      },
    };
    return api;
  }
  let logoCache = { src: null, img: null };
  async function logoJpeg(src) {
    if (!src) return null;
    if (logoCache.src === src) return logoCache.img;
    const img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('logo')); i.src = src; }).catch(() => null);
    if (!img) return null;
    const scale = Math.min(1, 600 / Math.max(img.naturalWidth, img.naturalHeight));
    const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(img.naturalWidth * scale)); c.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
    const blob = await new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.9));
    const out = blob ? { w: c.width, h: c.height, bytes: new Uint8Array(await blob.arrayBuffer()) } : null;
    logoCache = { src, img: out };
    return out;
  }
  function pdfMoney(v, currency) {
    try { return new Intl.NumberFormat('en-GB', { style: 'currency', currency: currency || A.S.profile.currency || 'AED', currencyDisplay: 'code' }).format(Number(v) || 0).replace(/[  ]/g, ' '); }
    catch { return (Number(v) || 0).toFixed(2); }
  }

  async function pdfFor(inv) {
    const p = A.S.profile, s = settings(), c = customerOf(inv) || {};
    const cur = inv.currency || p.currency, m = v => pdfMoney(v, cur);
    const doc = makePdf(), M = 16, R = doc.W - M;
    const ink = [28, 33, 31], mute = [110, 118, 114], accent = [30, 110, 80];
    let y = 16, tx = M;
    const logo = await logoJpeg(p.logo);
    if (logo) { const r = Math.min(40 / logo.w, 20 / logo.h); const w = logo.w * r, h = logo.h * r; doc.image(logo, M, y, w, h); tx = M + w + 5; }
    doc.text(tx, y + 5, p.companyName || '', { size: 13, bold: true, color: ink });
    let ly = y + 10;
    for (const line of [...doc.wrap(s.address || '', 8.5, 120 - tx), s.taxId ? `${s.taxLabel || 'Tax'} no. ${s.taxId}` : '', s.phone || ''].filter(Boolean).slice(0, 5)) { doc.text(tx, ly, line, { size: 8.5, color: mute }); ly += 4; }
    const taxed = n0(inv.tax) > 0 || n0(inv.tax_rate) > 0;
    const Q = !!inv.quote, C = !!inv.consign, K = !!inv.credit, D = !!inv.delivery;
    const units = (inv.lines || []).reduce((a, l) => a + n0(l.qty), 0);
    doc.text(R, y + 6, D ? 'DELIVERY NOTE' : K ? 'CREDIT NOTE' : C ? 'CONSIGNMENT NOTE' : Q ? 'QUOTATION' : taxed ? 'TAX INVOICE' : 'INVOICE', { size: 17, bold: true, align: 'right', color: accent });
    doc.text(R, y + 13, inv.number || '', { size: 10, bold: true, align: 'right', color: ink });
    doc.text(R, y + 18, `Date ${fmtDate(inv.issued || inv.created_at?.slice(0, 10))}`, { size: 8.5, align: 'right', color: mute });
    if (Q && inv.valid_until) doc.text(R, y + 22.5, `Valid until ${fmtDate(inv.valid_until)}`, { size: 8.5, align: 'right', color: mute });
    if ((K || D) && inv.invoice_number) doc.text(R, y + 22.5, `${K ? 'Against invoice' : 'Invoice'} ${inv.invoice_number}`, { size: 8.5, align: 'right', color: mute });
    if (!Q && !C && !K && !D && inv.due) doc.text(R, y + 22.5, `Due ${fmtDate(inv.due)}`, { size: 8.5, align: 'right', color: mute });
    y = Math.max(ly, y + 26, logo ? y + 22 : 0) + 4;
    doc.line(M, y, R, y); y += 8;
    doc.text(M, y, D ? 'DELIVER TO' : K ? 'CREDIT TO' : C ? 'DELIVERED TO' : Q ? 'QUOTE FOR' : 'BILL TO', { size: 7.5, bold: true, color: mute });
    doc.text(R, y, D ? 'TOTAL UNITS' : K ? 'CREDIT TOTAL' : C ? 'GOODS VALUE' : Q ? 'BID TOTAL' : 'AMOUNT DUE', { size: 7.5, bold: true, align: 'right', color: mute });
    y += 5.5;
    doc.text(M, y, inv.customer || '', { size: 11, bold: true, color: ink });
    doc.text(R, y + 1, D ? String(units) : m(Q || C || K ? inv.amount : bal(inv)), { size: 14, bold: true, align: 'right', color: ink });
    let by = y + 5;
    for (const line of [c.contact_role, ...doc.wrap(c.address || '', 8.5, 100), c.tax_id ? `${s.taxLabel || 'Tax'} no. ${c.tax_id}` : '', [c.phone, c.email].filter(Boolean).join('  ·  ')].filter(Boolean).slice(0, 6)) { doc.text(M, by, line, { size: 8.5, color: mute }); by += 4; }
    if (Q) doc.text(R, y + 6.5, `Payment terms: ${inv.terms_label}`, { size: 8.5, bold: true, align: 'right', color: accent });
    else if (C) doc.text(R, y + 6.5, 'Payable only for items sold', { size: 8.5, bold: true, align: 'right', color: accent });
    else if (K) doc.text(R, y + 6.5, inv.restock === false ? 'Goods not returned to stock' : 'Goods returned to stock', { size: 8.5, align: 'right', color: mute });
    else if (!D && c.terms_days != null) doc.text(R, y + 6.5, c.terms_days ? `Payment terms: ${c.terms_days} days` : 'Payment due on receipt', { size: 8.5, align: 'right', color: mute });
    y = Math.max(by, y + 10) + 5;
    const X = { n: M + 2.5, d: M + 10, q: 128, u: 158, a: R - 2.5 };
    const head = () => { doc.rect(M, y, R - M, 7.5, [243, 246, 244]); for (const [x, t, al] of D ? [[X.n, '#'], [X.d, 'DESCRIPTION'], [X.u, 'CASES', 'right'], [X.a, 'QTY', 'right']] : [[X.n, '#'], [X.d, 'DESCRIPTION'], [X.q, 'QTY', 'right'], [X.u, 'UNIT PRICE', 'right'], [X.a, 'AMOUNT', 'right']]) doc.text(x, y + 5, t, { size: 7.5, bold: true, align: al || 'left', color: mute }); y += 7.5; };
    const newPage = () => { doc.addPage(); y = 18; doc.text(M, y, `${p.companyName || ''} · ${inv.number || ''} (continued)`, { size: 8, color: mute }); y += 6; head(); };
    head();
    const lines = inv.lines?.length ? inv.lines : [{ name: inv.notes || 'As agreed', qty: 1, price: n0(inv.subtotal) || n0(inv.amount) }];
    lines.forEach((l, i) => {
      const desc = doc.wrap(l.name, 9, X.q - X.d - 16);
      const cases = n0(l.case_pack) > 1 ? `${Math.floor(l.qty / l.case_pack)} × ${l.case_pack}${l.qty % l.case_pack ? ` + ${l.qty % l.case_pack}` : ''}` : '';
      const sub = [l.sku, D ? '' : cases].filter(Boolean).join('  ·  ');
      const h = desc.length * 4.2 + (sub ? 4 : 0) + 4.5;
      if (y + h > doc.H - 30) newPage();
      doc.text(X.n, y + 5, String(i + 1), { size: 9, color: mute });
      desc.forEach((d, k) => doc.text(X.d, y + 5 + k * 4.2, d, { size: 9, color: ink }));
      if (sub) doc.text(X.d, y + 5 + desc.length * 4.2, sub, { size: 7.5, color: mute });
      if (D) { if (cases) doc.text(X.u, y + 5, cases, { size: 9, align: 'right', color: ink }); doc.text(X.a, y + 5, String(l.qty), { size: 9, bold: true, align: 'right', color: ink }); }
      else {
        doc.text(X.q, y + 5, String(l.qty), { size: 9, align: 'right', color: ink });
        doc.text(X.u, y + 5, m(l.price), { size: 9, align: 'right', color: ink });
        doc.text(X.a, y + 5, m(l.qty * l.price), { size: 9, align: 'right', color: ink });
      }
      y += h; doc.line(M, y, R, y, [236, 239, 237]);
    });
    const paidAmt = Q || C || K || D ? 0 : paid(inv) + (inv.payments || []).filter(x => x.kind === 'write_off').reduce((a, x) => a + n0(x.amount), 0);
    if (y + (paidAmt ? 40 : 28) > doc.H - 22) newPage();
    y += 7; const lx = 122;
    const row = (label, value, bold = false) => { doc.text(lx, y, label, { size: bold ? 10.5 : 9, bold, color: bold ? ink : mute }); doc.text(R, y, value, { size: bold ? 10.5 : 9, bold, align: 'right', color: ink }); y += bold ? 6.5 : 5.2; };
    const subtotal = inv.subtotal ?? inv.amount;
    if (D) row('Total units', String(units), true);
    else {
      row('Subtotal', m(subtotal));
      if (taxed) row(`${s.taxLabel || 'Tax'} ${n0(inv.tax_rate)}%`, m(inv.tax));
      doc.line(lx, y - 2.5, R, y - 2.5); y += 2.5;
      row(K ? 'Credit total' : 'Total', m(inv.amount), true);
      if (K && n0(inv.applied) > 0) { row(`Taken off ${inv.invoice_number}`, `-${m(inv.applied)}`); if (n0(inv.unapplied) > 0) row('Credit on your account', m(inv.unapplied), true); }
    }
    if (paidAmt) { row('Paid', `-${m(paidAmt)}`); row('Balance due', m(bal(inv)), true); }
    y += 4;
    const block = (title, text) => { if (!text) return; const ls = doc.wrap(text.replace(/\s*\n\s*/g, ' • '), 8.5, R - M); if (y + ls.length * 4 + 8 > doc.H - 18) newPage(); if (title) { doc.text(M, y, title, { size: 7.5, bold: true, color: mute }); y += 4.5; } ls.forEach(t => { doc.text(M, y, t, { size: 8.5, color: ink }); y += 4; }); y += 3; };
    if (C) block('CONSIGNMENT TERMS', `These goods are supplied on consignment and remain the property of ${p.companyName || 'the supplier'} until sold. The shop pays only for items sold, at the prices above, when the note is settled. Unsold items are returned. Please keep the goods in good condition and report any damage.`);
    if (Q) block('TERMS', `Payment: ${inv.terms_label}.${inv.valid_until ? ` Prices valid until ${fmtDate(inv.valid_until)}.` : ''} Subject to stock availability at the time of order.`);
    if (K) block('REASON', inv.reason);
    block('NOTES', inv.lines?.length ? inv.notes : '');
    if (!C && !K && !D) block('HOW TO PAY', s.paymentDetails);
    if (C || D) block('', `${D ? 'Received in good condition by' : 'Received by'} (name, signature, date): ______________________________`);
    else if (K) block('', `This credit note reduces what you owe ${p.companyName || 'us'}. Please keep it with invoice ${inv.invoice_number || ''}.`);
    else block('', Q ? `${s.footer || 'Thank you for your business.'} Please quote ${inv.number} when you place the order.` : `${s.footer || 'Thank you for your business.'} Please use ${inv.number || 'the invoice number'} as your payment reference.`);
    const total = doc.pageCount();
    for (let i = 0; i < total; i++) { doc.setPage(i); doc.text(M, doc.H - 10, `${p.companyName || ''} · ${inv.number || ''}`, { size: 7.5, color: [160, 166, 163] }); doc.text(R, doc.H - 10, `Page ${i + 1} of ${total}`, { size: 7.5, align: 'right', color: [160, 166, 163] }); }
    return doc.blob();
  }

  async function share(inv, fromSheet = false) {
    const c = customerOf(inv), name = `${inv.number || 'invoice'}.pdf`;
    const blob = await pdfFor(inv);
    const text = inv.delivery ? `Hello, here is delivery note ${inv.number} from ${A.S.profile.companyName} for invoice ${inv.invoice_number}: ${inv.lines.reduce((a, l) => a + l.qty, 0)} items. Thank you!` : inv.credit ? `Hello, here is credit note ${inv.number} from ${A.S.profile.companyName} for ${pdfMoney(inv.amount, inv.currency)} against invoice ${inv.invoice_number}. Thank you!` : inv.consign ? `Hello, here is consignment note ${inv.number} from ${A.S.profile.companyName}: ${inv.lines.reduce((a, l) => a + l.qty, 0)} items, value ${pdfMoney(inv.amount, inv.currency)}. You pay only for what sells. Thank you!` : inv.quote ? `Hello, please find our quotation ${inv.number} from ${A.S.profile.companyName} for ${pdfMoney(inv.amount, inv.currency)}. Payment terms: ${inv.terms_label}${inv.valid_until ? `, valid until ${fmtDate(inv.valid_until)}` : ''}. Thank you!` : `Hello, please find invoice ${inv.number || ''} from ${A.S.profile.companyName} for ${pdfMoney(inv.amount, inv.currency)}${inv.due ? `, due ${fmtDate(inv.due)}` : ''}. Thank you!`;
    const file = new File([blob], name, { type: 'application/pdf' });
    if (navigator.canShare?.({ files: [file] }) && navigator.share) {
      try { await navigator.share({ files: [file], text, title: name }); A.toast(inv.consign ? 'Consignment note ready to send.' : inv.quote ? 'Bid ready to send.' : 'Invoice shared.'); return; }
      catch (err) { if (err?.name === 'AbortError') return; }
    }
    download(blob, name);
    const phone = String(c?.phone || '').replace(/[^\d+]/g, '').replace(/^\+/, '').replace(/^00/, '');
    window.open(`https://wa.me/${phone}?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
    A.toast(fromSheet ? 'PDF downloaded. Attach it in the WhatsApp chat that opened.' : 'PDF downloaded. Attach it in WhatsApp.');
  }

  /* ---------- customer statement ---------- */
  function statementData(api, name, from, to) {
    A = api;
    const key = String(name || '').trim().toLowerCase();
    if (!key) return null;
    const ev = [];
    for (const i of recs('invoice').filter(x => x.status !== 'draft' && String(x.customer || '').trim().toLowerCase() === key)) {
      const day = i.issued || String(i.created_at || '').slice(0, 10);
      ev.push({ date: day, text: `Invoice ${i.number || ''}${i.due ? ` · due ${fmtDate(i.due)}` : ''}`, debit: n0(i.amount), credit: 0 });
      for (const p of i.payments || []) ev.push({ date: p.date, text: p.kind === 'write_off' ? (p.credit_note ? `${p.note || 'Credit note'} · ${i.number || ''}` : `Discount / written off · ${i.number || ''}`) : `Payment${p.method ? ` (${p.method})` : ''} · ${i.number || ''}`, debit: 0, credit: n0(p.amount) });
      if (i.status === 'paid' && !(i.payments || []).length) ev.push({ date: i.paid_on || day, text: `Paid · ${i.number || ''}`, debit: 0, credit: n0(i.amount) });
    }
    for (const c of recs('credit_note').filter(x => String(x.customer || '').trim().toLowerCase() === key && n0(x.unapplied) > 0)) ev.push({ date: c.date, text: `Credit note ${c.number} · credit on account`, debit: 0, credit: n0(c.unapplied) });
    for (const r of recs('receipt').filter(x => String(x.customer || '').trim().toLowerCase() === key && n0(x.unapplied ?? (x.applied ? 0 : x.amount)) > 0)) ev.push({ date: r.date, text: 'Payment on account', debit: 0, credit: n0(r.unapplied ?? r.amount) });
    ev.sort((a, b) => String(a.date).localeCompare(String(b.date)) || b.debit - a.debit);
    let opening = 0;
    for (const e of ev.filter(e => e.date < from)) opening = r2(opening + e.debit - e.credit);
    let run = opening;
    const rows = ev.filter(e => e.date >= from && e.date <= to).map(e => { run = r2(run + e.debit - e.credit); return { ...e, balance: run }; });
    return { name, from, to, opening, closing: run, rows };
  }
  async function statementPdf(st) {
    const p = A.S.profile, s = settings(), c = recs('customer').find(x => x.name === st.name) || {};
    const cur = p.currency, m = v => pdfMoney(v, cur);
    const doc = makePdf(), M = 16, R = doc.W - M;
    const ink = [28, 33, 31], mute = [110, 118, 114], accent = [30, 110, 80];
    let y = 16, tx = M;
    const logo = await logoJpeg(p.logo);
    if (logo) { const r = Math.min(40 / logo.w, 20 / logo.h); const w = logo.w * r, h = logo.h * r; doc.image(logo, M, y, w, h); tx = M + w + 5; }
    doc.text(tx, y + 5, p.companyName || '', { size: 13, bold: true, color: ink });
    let ly = y + 10;
    for (const line of [...doc.wrap(s.address || '', 8.5, 120 - tx), s.phone || ''].filter(Boolean).slice(0, 4)) { doc.text(tx, ly, line, { size: 8.5, color: mute }); ly += 4; }
    const span = st.from === '0000-01-01' ? `Up to ${fmtDate(st.to === '9999-12-31' ? today() : st.to)}` : `${fmtDate(st.from)} – ${fmtDate(st.to === '9999-12-31' ? today() : st.to)}`;
    doc.text(R, y + 6, 'STATEMENT', { size: 17, bold: true, align: 'right', color: accent });
    doc.text(R, y + 13, span, { size: 9, align: 'right', color: mute });
    y = Math.max(ly, y + 24, logo ? y + 22 : 0) + 4;
    doc.line(M, y, R, y); y += 8;
    doc.text(M, y, 'CUSTOMER', { size: 7.5, bold: true, color: mute });
    doc.text(R, y, 'BALANCE DUE', { size: 7.5, bold: true, align: 'right', color: mute });
    y += 5.5;
    doc.text(M, y, st.name, { size: 11, bold: true, color: ink });
    doc.text(R, y + 1, m(st.closing), { size: 14, bold: true, align: 'right', color: ink });
    if (c.phone) doc.text(M, y + 5, c.phone, { size: 8.5, color: mute });
    y += 13;
    const X = { d: M + 2.5, t: M + 30, dr: 132, cr: 160, b: R - 2.5 };
    const head = () => { doc.rect(M, y, R - M, 7.5, [243, 246, 244]); for (const [x, t, al] of [[X.d, 'DATE'], [X.t, 'DETAILS'], [X.dr, 'INVOICED', 'right'], [X.cr, 'PAID', 'right'], [X.b, 'BALANCE', 'right']]) doc.text(x, y + 5, t, { size: 7.5, bold: true, align: al || 'left', color: mute }); y += 7.5; };
    head();
    const row = (d, t, dr, cr, b, bold = false) => { if (y > doc.H - 30) { doc.addPage(); y = 18; head(); } doc.text(X.d, y + 5, d, { size: 8.5, color: mute }); doc.text(X.t, y + 5, doc.wrap(t, 8.5, X.dr - X.t - 20)[0] || '', { size: 8.5, bold, color: ink }); if (dr) doc.text(X.dr, y + 5, m(dr), { size: 8.5, align: 'right', color: ink }); if (cr) doc.text(X.cr, y + 5, m(cr), { size: 8.5, align: 'right', color: ink }); doc.text(X.b, y + 5, m(b), { size: 8.5, bold, align: 'right', color: ink }); y += 7; doc.line(M, y, R, y, [236, 239, 237]); };
    row(st.from === '0000-01-01' ? '' : fmtDate(st.from), 'Opening balance', 0, 0, st.opening, true);
    for (const e of st.rows) row(fmtDate(e.date), e.text, e.debit, e.credit, e.balance);
    row('', 'Closing balance', 0, 0, st.closing, true);
    y += 6;
    if (s.paymentDetails) { doc.text(M, y, 'HOW TO PAY', { size: 7.5, bold: true, color: mute }); y += 4.5; for (const t of doc.wrap(s.paymentDetails.replace(/\s*\n\s*/g, ' • '), 8.5, R - M)) { doc.text(M, y, t, { size: 8.5, color: ink }); y += 4; } }
    const total = doc.pageCount();
    for (let i = 0; i < total; i++) { doc.setPage(i); doc.text(M, doc.H - 10, `${p.companyName || ''} · Statement · ${st.name}`, { size: 7.5, color: [160, 166, 163] }); doc.text(R, doc.H - 10, `Page ${i + 1} of ${total}`, { size: 7.5, align: 'right', color: [160, 166, 163] }); }
    return doc.blob();
  }
  async function statement(api, name, from, to, viaShare) {
    A = api;
    const st = statementData(api, name, from, to);
    if (!st) throw new Error('Choose a customer first.');
    const blob = await statementPdf(st), file = `Statement-${st.name.replace(/[^\w-]+/g, '-')}.pdf`;
    if (!viaShare) { download(blob, file); return; }
    const text = `Hello, here is your statement from ${A.S.profile.companyName}. Balance due: ${pdfMoney(st.closing, A.S.profile.currency)}. Thank you!`;
    const f = new File([blob], file, { type: 'application/pdf' });
    if (navigator.canShare?.({ files: [f] }) && navigator.share) { try { await navigator.share({ files: [f], text, title: file }); return; } catch (err) { if (err?.name === 'AbortError') return; } }
    download(blob, file);
    const c = recs('customer').find(x => x.name === st.name);
    const phone = String(c?.phone || '').replace(/[^\d+]/g, '').replace(/^\+/, '').replace(/^00/, '');
    window.open(`https://wa.me/${phone}?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
    A.toast('PDF downloaded. Attach it in the WhatsApp chat that opened.');
  }

  /* Extra controls on the ordinary invoice form: the lines, share and cancel. */
  function invoiceExtra(rec) {
    if (!rec) return '';
    const lines = rec.lines?.length ? `<div class="ws-f wide"><label>Items</label><ul class="wh-list">${rec.lines.map(l => `<li><span>${esc(l.name)}<small>${esc(l.sku || '')}</small></span><b>${l.qty} × ${A.money(l.price, rec.currency)}</b></li>`).join('')}</ul><small>Stock was taken out when this invoice was created. Change items by cancelling it and making a new one.</small></div>` : '';
    return `${lines}<div class="ws-f wide"><div class="ws-row"><button type="button" class="ws-btn" data-wh-form-share>Share PDF on WhatsApp</button><button type="button" class="ws-btn ghost" data-wh-form-pdf>Download PDF</button>${rec.lines?.length ? '<button type="button" class="ws-btn ghost" data-wh-form-dn>Delivery note</button><button type="button" class="ws-btn ghost" data-wh-form-cr>Return / credit</button>' : ''}</div></div>`;
  }
  function invoiceAfter(form, rec, api) {
    A = api;
    form.querySelector('[data-wh-form-share]')?.addEventListener('click', async () => { try { await share(rec); } catch (err) { A.toast(err.message); } });
    form.querySelector('[data-wh-form-pdf]')?.addEventListener('click', async () => { try { download(await pdfFor(rec), `${rec.number || 'invoice'}.pdf`); } catch (err) { A.toast(err.message); } });
    form.querySelector('[data-wh-form-dn]')?.addEventListener('click', async () => { try { await deliveryNote(rec); } catch (err) { A.toast(err.message); } });
    form.querySelector('[data-wh-form-cr]')?.addEventListener('click', () => { A.sheet().querySelector('[data-close]')?.click(); creditSheet(byId(rec.id) || rec); });
    // A plain delete would leave the stock out; invoices with items are cancelled instead, which puts it back.
    const del = form.querySelector('[data-del]');
    if (del && rec.lines?.length) {
      const cancel = document.createElement('button'); cancel.type = 'button'; cancel.className = 'ws-btn ghost danger'; cancel.textContent = 'Cancel invoice';
      del.replaceWith(cancel);
      cancel.addEventListener('click', async () => {
        if ((rec.payments || []).length) { A.toast('Remove the payments on this invoice first.'); return; }
        if (!confirm(`Cancel ${rec.number}? Its stock goes back on the shelf and the invoice is removed.`)) return;
        try { await A.call(`/api/ws/wholesale/invoices/${encodeURIComponent(rec.id)}/cancel`, { revision: rec.revision }); A.sheet().querySelector('[data-close]')?.click(); A.draw(); A.toast('Invoice cancelled. Stock returned.'); }
        catch (err) { if (!err.quiet) A.toast(err.message); }
      });
    }
  }

  window.BLWholesale = {
    page, after, invoiceExtra, invoiceAfter,
    newInvoice: (api, id) => { A = api; newInvoice(id); }, setTab: k => { ui.tab = k; }, statementData, statement, newQuote: (api, id) => { A = api; newQuote(id); }, receive: api => { A = api; receive(); }, upload: (api, kind) => { A = api; upload(kind); },
    _test: { pdf: (api, inv) => { A = api; return pdfFor(inv); }, parseTable, mapRows, makePdf, widthOf, bucketOf, tierPrice: (p, d) => r2(n0(p.price) * (1 - n0(d) / 100)) },
  };
})();
