/* Admin space: Cost, the first page after sign-in (requirements ADM-2, ADM-6.2).
   AI cost and total cost for a period, then one card per source. Anthropic adds up by itself; other
   sources (Google APIs, AWS, and any service added below) are copied from their bills.
   Server: server/admin-costs.js. */
(() => {
  const PERIODS = [['1m', 'This month'], ['3m', 'Last 3 months'], ['custom', 'Custom']];
  const day = d => d.toISOString().slice(0, 10);
  const today = () => day(new Date());
  const monthStart = back => { const n = new Date(); return day(new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth() - back, 1))); };
  const S = { period: '1m', from: monthStart(0), to: today(), data: null, loading: null, error: null };
  const key = () => `${S.from}|${S.to}`;
  const range = () => S.period === 'custom' ? [S.from, S.to] : [monthStart(Number(S.period[0]) - 1), today()];
  // Two decimals for the big figures; small amounts keep more so a few cents still show.
  const money = n => `$${Number(n || 0).toFixed(n > 0 && n < 0.01 ? 4 : 2)}`;
  const nice = d => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });

  async function fetchCosts(c, fresh = false) {
    [S.from, S.to] = range();
    const k = key();
    S.loading = k; S.error = null;
    try {
      const r = await c.api(`/api/admin/costs?from=${S.from}&to=${S.to}${fresh ? '&fresh=1' : ''}`);
      if (S.loading === k) S.data = r;
    } catch (e) { S.error = e.status === 401 ? 'Your session ended. Refresh the page to sign in again.' : e.message; }
    finally { if (S.loading === k) S.loading = null; }
    if (c.tab() === 'costs') c.render();
  }

  function method(c, s) {
    if (s.method === 'bill') return `From Anthropic’s own bill${s.bill.refreshed_at ? `, updated ${c.esc(c.when(s.bill.refreshed_at))} UTC` : ''}. This app logged ${c.usd(s.logged_usd)}.`;
    if (s.method === 'log') return s.bill.error ? `Logged by this app. Anthropic’s bill: ${c.esc(s.bill.error)}` : 'Logged by this app for every AI call. Connect the Anthropic admin key to show the real bill.';
    return s.entries ? `${s.entries} ${s.entries === 1 ? 'amount' : 'amounts'} from the bill in this period.` : `Nothing entered for this period${s.last_entry ? ` (last: ${c.esc(nice(s.last_entry))})` : ''}.`;
  }

  function sourceDialog(c, k, trigger) {
    const R = S.data, s = R.sources.find(x => x.key === k);
    if (!s) return;
    const rows = R.entries.filter(e => e.source === k);
    c.openDialog(`<div class="adm-dialog-head"><h2 id="dialog-title">${c.esc(s.name)}</h2><button class="btn sm ghost" id="close" type="button">Close</button></div>
      <p class="sub">${c.esc(nice(R.from))} to ${c.esc(nice(R.to))}${s.note ? ` · ${c.esc(s.note)}` : ''}</p>
      <div class="stats">${c.stat('Spent in this period', c.price(s.usd))}${s.auto ? c.stat('This app logged', c.price(s.logged_usd), `${c.int(s.logged_calls)} AI calls`) + c.stat('Anthropic’s bill', s.bill.usd == null ? '–' : c.price(s.bill.usd), s.bill.configured ? (s.bill.error ? 'could not be read' : 'every key, before credits') : 'admin key not set') : ''}</div>
      ${s.auto ? `<p class="sub">Added up by itself. Per customer and per step: open <a href="#cost">AI calls</a>.</p>` : `
      <h3>Amounts from the bill</h3>
      ${c.table('<th>Date</th><th class="n">US$</th><th>Note</th><th></th>', rows.map(e => `<tr><td class="mono">${c.esc(e.date)}</td><td class="n">${c.price(e.usd)}</td><td>${c.esc(e.note)}</td><td><button class="linkbtn" type="button" data-cost-del="${c.esc(e.id)}">Remove</button></td></tr>`).join(''), 'Nothing entered for this period.', 4)}
      <form class="formrow" id="cost-add-dialog" style="margin-top:12px">
        <div class="field"><label for="cd-date">Bill date</label><input id="cd-date" type="date" max="${today()}" value="${today()}" required></div>
        <div class="field"><label for="cd-usd">Amount (US$)</label><input id="cd-usd" type="number" min="0" step="0.01" required></div>
        <div class="field"><label for="cd-note">Note (optional)</label><input id="cd-note" maxlength="160" placeholder="e.g. November invoice"></div>
        <button class="btn" type="submit">Add</button>
      </form>`}
      <details class="adm-detail"><summary>Name and type</summary>
        <form class="formrow" id="cost-src-edit"><div class="field"><label for="cs-name">Name</label><input id="cs-name" maxlength="40" value="${c.esc(s.name)}"></div>
        <div class="field"><label for="cs-note">Note</label><input id="cs-note" maxlength="200" value="${c.esc(s.note || '')}"></div>
        <label class="adm-check"><input type="checkbox" id="cs-ai" ${s.ai ? 'checked' : ''}> Counts as AI cost</label>
        <button class="btn sm" type="submit">Save</button></form></details>`, trigger);
    const again = () => { const t = document.querySelector(`[data-cost-src="${k}"]`); c.closeDialog(); sourceDialog(c, k, t); };
    document.getElementById('cost-add-dialog')?.addEventListener('submit', e => {
      e.preventDefault();
      const body = { source: k, date: document.getElementById('cd-date').value, usd: document.getElementById('cd-usd').value, note: document.getElementById('cd-note').value };
      c.action('cost-add', e.target, async () => { await c.api('/api/admin/costs/entries', body); await fetchCosts(c); again(); }, 'Added.');
    });
    document.getElementById('cost-src-edit').addEventListener('submit', e => {
      e.preventDefault();
      const body = { key: k, name: document.getElementById('cs-name').value, note: document.getElementById('cs-note').value, ai: document.getElementById('cs-ai').checked };
      c.action('cost-src', e.target, async () => { await c.api('/api/admin/costs/sources', body); await fetchCosts(c); again(); }, 'Saved.');
    });
    document.getElementById('dialog').querySelectorAll('[data-cost-del]').forEach(b => b.addEventListener('click', () => {
      if (confirm('Remove this amount?')) c.action(`cost-del-${b.dataset.costDel}`, b, async () => { await c.api(`/api/admin/costs/entries/${encodeURIComponent(b.dataset.costDel)}`, {}, 'DELETE'); await fetchCosts(c); again(); }, 'Removed.');
    }));
  }

  /* Add a bill: which service, the amount, the date. */
  function billSheet(c, trigger) {
    const manual = S.data.sources.filter(s => !s.auto);
    c.openDialog(`<form class="nc" id="cs-bill-form">
        <div class="inv-head"><h2 id="dialog-title">Add a bill</h2><button class="inv-x" id="close" type="button" aria-label="Close">×</button></div>
        <p class="nc-sub">Copy the amount from the provider’s bill (Google Cloud, AWS…).</p>
        <label class="nc-f"><span>Service</span><select id="ca-src">${manual.map(s => `<option value="${c.esc(s.key)}">${c.esc(s.name)}</option>`).join('')}</select></label>
        <label class="nc-f"><span>Amount (US$)</span><input id="ca-usd" type="number" min="0" step="0.01" required placeholder="0.00"></label>
        <label class="nc-f"><span>Bill date</span><input id="ca-date" type="date" max="${today()}" value="${today()}" required></label>
        <label class="nc-f"><span>Note</span><input id="ca-note" maxlength="160" placeholder="Optional, e.g. November invoice"></label>
        <button class="hm-btn nc-go" type="submit">Add bill</button>
      </form>`, trigger);
    document.getElementById('ca-usd').focus();
    document.getElementById('cs-bill-form').addEventListener('submit', e => {
      e.preventDefault();
      const body = { source: document.getElementById('ca-src').value, date: document.getElementById('ca-date').value, usd: document.getElementById('ca-usd').value, note: document.getElementById('ca-note').value };
      c.action('cost-add', e.target, async () => { await c.api('/api/admin/costs/entries', body); c.closeDialog(); await fetchCosts(c); }, 'Bill added.');
    });
  }
  /* New service: something new we pay for gets its own line. */
  function serviceSheet(c, trigger) {
    c.openDialog(`<form class="nc" id="cs-new-form">
        <div class="inv-head"><h2 id="dialog-title">New service</h2><button class="inv-x" id="close" type="button" aria-label="Close">×</button></div>
        <p class="nc-sub">Started paying for something new? It gets its own line.</p>
        <label class="nc-f"><span>Name</span><input id="cn-name" maxlength="40" placeholder="For example, Twilio" required></label>
        <label class="adm-check"><input type="checkbox" id="cn-ai"> It is an AI service</label>
        <button class="hm-btn nc-go" type="submit">Add service</button>
      </form>`, trigger);
    document.getElementById('cn-name').focus();
    document.getElementById('cs-new-form').addEventListener('submit', e => {
      e.preventDefault();
      const body = { name: document.getElementById('cn-name').value, ai: document.getElementById('cn-ai').checked };
      c.action('cost-src-new', e.target, async () => { await c.api('/api/admin/costs/sources', body); c.closeDialog(); await fetchCosts(c); }, 'Service added.');
    });
  }

  /* Case 02, row 17: which AI cap is full right now, and what each one refused today. */
  const CAP_NAME = { daily: 'All AI today', monthly: 'All AI this month', onboarding_day: 'Onboarding chat today', workspace: 'BaseLattice per workspace, today', onboarding: 'One onboarding’s own budget' };
  const CHEVRON = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>';
  const clock = t => new Date(t).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  const stopHtml = (c, Lm) => { const full = (Lm?.caps || []).filter(k => k.full); return full.length ? `<a class="cs-stop" role="status" href="#costs" data-cost-limits>Stopping AI now: ${full.map(k => c.esc(CAP_NAME[k.key] || k.key)).join(', ')}. See AI limits below.</a>` : ''; };
  function capsHtml(c, Lm) {
    const caps = (Lm?.caps || []).filter(k => k.key !== 'onboarding' || k.refused);
    if (!caps.length) return '';
    const said = k => {
      const out = [];
      if (k.key === 'daily' || k.key === 'monthly') {
        const until = k.key === 'daily' ? 'tomorrow (UTC)' : 'next month';
        if (k.full) out.push(`AI calls stop until ${until}.`);
        else if (k.reserved) out.push(`<b>Only interviews already going</b> can use the last ${money(k.reserve)}. Everything else stops until ${until}.`);
        else if (k.reserve) out.push(`New work stops at ${money(k.cap - k.reserve)}. The last ${money(k.reserve)} is kept for interviews already going.`);
      } else if (k.key === 'onboarding_day') {
        out.push(k.full ? (k.stops_chats ? 'Onboarding chats stop until tomorrow (UTC).' : 'Start is closed to new customers until tomorrow (UTC). Chats already going can finish.') : 'Change it on Live.');
      } else if (k.key === 'workspace') {
        const full = (k.workspaces || []).filter(w => w.full), near = (k.workspaces || []).filter(w => !w.full);
        out.push(full.length ? `Full for ${full.map(w => `${c.esc(w.name || 'a workspace')} (${money(w.usd)})`).join(', ')}. Their BaseLattice stops until tomorrow (UTC).` : 'No workspace has reached it today.');
        if (near.length) out.push(`Close: ${near.map(w => `${c.esc(w.name || 'a workspace')} (${money(w.usd)})`).join(', ')}.`);
      } else if (k.key === 'onboarding') out.push('An onboarding reached its own budget (Per onboarding, on AI cost).');
      if (k.refused) out.push(`${c.int(k.refused)} AI ${k.refused === 1 ? 'call' : 'calls'} refused today, the last at ${c.esc(clock(k.refused_at))}.`);
      return out.join(' ');
    };
    const figure = k => k.key === 'workspace' ? `${money(k.cap)} <small>each</small>` : k.key === 'onboarding' ? '' : `${money(k.usd)} <small>of ${money(k.cap)}</small>`;
    const href = { daily: '#cost', monthly: '#cost', onboarding_day: '#live', onboarding: '#cost' };
    const row = k => {
      const inner = `<span><b>${c.esc(CAP_NAME[k.key] || k.key)}${k.full ? ' <em class="cs-full">Full</em>' : ''}</b><small>${said(k)}</small></span><span class="mono">${figure(k)}</span>`;
      return `<li class="${k.full ? 'is-full' : ''}">${href[k.key] ? `<a href="${href[k.key]}">${inner}${CHEVRON}</a>` : `<div class="cs-row">${inner}<span></span></div>`}</li>`;
    };
    const full = caps.filter(k => k.full);
    const lead = full.length
      ? ''
      : `<p class="cs-ok">No limit is stopping AI right now.${Lm.last_at ? ` The last refusal today was at ${c.esc(clock(Lm.last_at))} (${c.esc(CAP_NAME[Lm.last_code] || Lm.last_code)}).` : ''}</p>`;
    return `<h2 class="cs-h" id="cs-limits">AI limits now</h2>${lead}<ul class="cs-list cs-caps">${caps.map(row).join('')}</ul>`;
  }

  (window.ADMIN_SPACES ||= []).push({
    key: 'costs', label: 'Cost', order: 0,
    render(c) {
      // Simple on purpose (Dec 2026): one total, one line per source, two buttons. Details open in sheets.
      const R = S.data, [from, to] = range(), fresh = R && R.from === from && R.to === to;
      const head = `<div class="cs">
        <h1 class="adm-h1">Cost</h1>
        <div class="cs-period"><div class="adm-seg" role="group" aria-label="Period">${PERIODS.map(([k, l]) => `<button type="button" data-cost-period="${k}" class="${S.period === k ? 'on' : ''}" aria-pressed="${S.period === k}">${l}</button>`).join('')}</div>
        ${S.period === 'custom' ? `<form class="cost-custom" id="cost-custom"><label>From <input type="date" id="cost-from" value="${c.esc(S.from)}" max="${today()}" required></label><label>To <input type="date" id="cost-to" value="${c.esc(S.to)}" max="${today()}" required></label><button class="btn sm" type="submit">Show</button></form>` : ''}</div>`;
      if (S.error && !fresh) return `${head}<p class="msg err">Could not load the cost: ${c.esc(S.error)} <button class="linkbtn" type="button" data-cost-retry>Try again</button></p></div>`;
      if (!fresh) return `${head}<p class="sub">Loading…</p></div>`;
      const ob = R.onboarding;
      return `${head}
        ${stopHtml(c, R.limits)}
        <div class="cs-total"><span>${c.esc(nice(R.from))} – ${c.esc(nice(R.to))}</span><b class="mono">${money(R.total_usd)}</b><small>of which AI ${money(R.ai_usd)}</small></div>
        <ul class="cs-list">${R.sources.map(s => `<li><button type="button" data-cost-src="${c.esc(s.key)}"><span><b>${c.esc(s.name)}</b><small>${s.auto ? 'Counted by itself' : s.entries ? `${s.entries} ${s.entries === 1 ? 'bill' : 'bills'} added` : 'No bill added yet'}</small></span><span class="mono">${money(s.usd)}</span><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button></li>`).join('')}
${R.limits ? '' : `
          <li><a href="#live"><span><b>Onboarding chat today</b><small>${ob.reached ? 'Daily cap reached' : 'Daily cap, change it on Live'}</small></span><span class="mono">${money(ob.usd)} <small>of ${money(ob.cap)}</small></span>${CHEVRON}</a></li>`}</ul>
        ${capsHtml(c, R.limits)}
        <div class="cs-acts"><button class="btn" type="button" id="cs-bill">Add a bill</button><button class="btn ghost" type="button" id="cs-new">New service</button></div>
        <p class="cs-foot">Dates in UTC. <button class="linkbtn" type="button" data-cost-refresh>Refresh</button></p></div>`;
    },
    mount(c) {
      const [from, to] = range();
      if ((!S.data || S.data.from !== from || S.data.to !== to) && S.loading !== `${from}|${to}` && !S.error) fetchCosts(c).catch(() => {});
      const page = document.querySelector('.adm-page');
      page.querySelectorAll('[data-cost-period]').forEach(b => b.addEventListener('click', () => { S.period = b.dataset.costPeriod; S.error = null; c.render(); }));
      page.querySelector('[data-cost-limits]')?.addEventListener('click', e => { e.preventDefault(); document.getElementById('cs-limits')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); });
      page.querySelector('[data-cost-retry]')?.addEventListener('click', () => { S.error = null; c.render(); });
      page.querySelector('[data-cost-refresh]')?.addEventListener('click', e => c.action('cost-refresh', e.target, () => fetchCosts(c, true), 'Figures refreshed.', 'Refreshing…'));
      document.getElementById('cost-custom')?.addEventListener('submit', e => {
        e.preventDefault();
        const f = document.getElementById('cost-from').value, t = document.getElementById('cost-to').value;
        if (!f || !t || f > t) { c.notice('Choose a start date on or before the end date.', 'error'); return; }
        S.from = f; S.to = t; S.error = null; c.render();
      });
      page.querySelectorAll('[data-cost-src]').forEach(b => b.addEventListener('click', () => sourceDialog(c, b.dataset.costSrc, b)));
      document.getElementById('cs-bill')?.addEventListener('click', e => billSheet(c, e.currentTarget));
      document.getElementById('cs-new')?.addEventListener('click', e => serviceSheet(c, e.currentTarget));
    },
  });
})();
