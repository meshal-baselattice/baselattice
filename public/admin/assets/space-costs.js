/* Admin space: Cost, the first page after sign-in (requirements ADM-2, ADM-6.2).
   AI cost and total cost for a period, then one card per source. Anthropic adds up by itself; other
   sources (Google APIs, AWS, and any service added below) are copied from their bills.
   Server: server/admin-costs.js. */
(() => {
  const PERIODS = [['1m', 'This month'], ['2m', '2 months'], ['3m', '3 months'], ['custom', 'Custom']];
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

  (window.ADMIN_SPACES ||= []).push({
    key: 'costs', label: 'Cost', order: 0,
    render(c) {
      const R = S.data, [from, to] = range(), fresh = R && R.from === from && R.to === to;
      const head = `<h1 class="adm-h1">Running cost</h1>
        <p class="sub">What BaseLattice has cost to run, from every source. Dates in UTC.</p>
        <div class="cost-period"><div class="adm-seg" role="group" aria-label="Period">${PERIODS.map(([k, l]) => `<button type="button" data-cost-period="${k}" class="${S.period === k ? 'on' : ''}" aria-pressed="${S.period === k}">${l}</button>`).join('')}</div>
        ${S.period === 'custom' ? `<form class="cost-custom" id="cost-custom"><label>From <input type="date" id="cost-from" value="${c.esc(S.from)}" max="${today()}" required></label><label>To <input type="date" id="cost-to" value="${c.esc(S.to)}" max="${today()}" required></label><button class="btn sm" type="submit">Show</button></form>` : ''}</div>`;
      if (S.error && !fresh) return `${head}<p class="msg err">Could not load the cost: ${c.esc(S.error)} <button class="linkbtn" type="button" data-cost-retry>Try again</button></p>`;
      if (!fresh) return `${head}<p class="sub">Loading…</p>`;
      const max = Math.max(...R.sources.map(s => s.usd), 0.0001), manual = R.sources.filter(s => !s.auto), ob = R.onboarding;
      return `${head}
        <p class="sub cost-range">${c.esc(nice(R.from))} – ${c.esc(nice(R.to))}</p>
        <div class="cost-hero">
          <div class="cost-big"><span>AI cost</span><b class="mono">${money(R.ai_usd)}</b><small>${R.sources.filter(s => s.ai).map(s => c.esc(s.name)).join(' + ') || 'No source counts as AI'}</small></div>
          <div class="cost-big total"><span>Total cost</span><b class="mono">${money(R.total_usd)}</b><small>all ${R.sources.length} sources, spent so far</small></div>
        </div>
        <div class="cost-sources">${R.sources.map(s => `<button type="button" class="cost-src" data-cost-src="${c.esc(s.key)}">
          <span class="cost-src-top"><b>${c.esc(s.name)}</b>${s.ai ? '<span class="tag">AI</span>' : ''}${s.auto ? '<span class="tag">Automatic</span>' : ''}</span>
          <span class="cost-src-usd mono">${money(s.usd)}</span>
          <span class="ht"><i style="width:${s.usd ? Math.max(2, Math.round(s.usd / max * 100)) : 0}%"></i></span>
          <span class="sub">${method(c, s)}</span></button>`).join('')}</div>
        <a class="cost-cap" href="#live"><span>Onboarding chat today</span><b class="mono">${money(ob.usd)} <small>of ${money(ob.cap)} a day</small></b>${c.meter(ob.usd, ob.cap)}<small>${ob.reached ? 'Cap reached for today.' : 'Change the cap on Live.'}</small></a>
        <section class="adm-sec"><h2>Add a cost from a bill</h2>
          <p class="sub">For sources without an automatic total. Copy the amount from the provider’s bill (Google Cloud Billing, AWS Billing).</p>
          <form class="formrow" id="cost-add">
            <div class="field"><label for="ca-src">Source</label><select id="ca-src">${manual.map(s => `<option value="${c.esc(s.key)}">${c.esc(s.name)}</option>`).join('')}</select></div>
            <div class="field"><label for="ca-date">Bill date</label><input id="ca-date" type="date" max="${today()}" value="${today()}" required></div>
            <div class="field"><label for="ca-usd">Amount (US$)</label><input id="ca-usd" type="number" min="0" step="0.01" required></div>
            <div class="field"><label for="ca-note">Note (optional)</label><input id="ca-note" maxlength="160" placeholder="e.g. November invoice"></div>
            <button class="btn" type="submit">Add</button>
          </form></section>
        <section class="adm-sec"><h2>New service</h2>
          <p class="sub">Started paying for something new? Add it here and it gets its own card.</p>
          <form class="formrow" id="cost-src-new">
            <div class="field"><label for="cn-name">Name</label><input id="cn-name" maxlength="40" placeholder="e.g. Twilio" required></div>
            <label class="adm-check"><input type="checkbox" id="cn-ai"> Counts as AI cost</label>
            <button class="btn sm" type="submit">Add service</button>
          </form></section>
        <p class="sub"><button class="linkbtn" type="button" data-cost-refresh>Refresh figures</button></p>`;
    },
    mount(c) {
      const [from, to] = range();
      if ((!S.data || S.data.from !== from || S.data.to !== to) && S.loading !== `${from}|${to}` && !S.error) fetchCosts(c).catch(() => {});
      const page = document.querySelector('.adm-page');
      page.querySelectorAll('[data-cost-period]').forEach(b => b.addEventListener('click', () => { S.period = b.dataset.costPeriod; S.error = null; c.render(); }));
      page.querySelector('[data-cost-retry]')?.addEventListener('click', () => { S.error = null; c.render(); });
      page.querySelector('[data-cost-refresh]')?.addEventListener('click', e => c.action('cost-refresh', e.target, () => fetchCosts(c, true), 'Figures refreshed.', 'Refreshing…'));
      document.getElementById('cost-custom')?.addEventListener('submit', e => {
        e.preventDefault();
        const f = document.getElementById('cost-from').value, t = document.getElementById('cost-to').value;
        if (!f || !t || f > t) { c.notice('Choose a start date on or before the end date.', 'error'); return; }
        S.from = f; S.to = t; S.error = null; c.render();
      });
      page.querySelectorAll('[data-cost-src]').forEach(b => b.addEventListener('click', () => sourceDialog(c, b.dataset.costSrc, b)));
      document.getElementById('cost-add')?.addEventListener('submit', e => {
        e.preventDefault();
        const body = { source: document.getElementById('ca-src').value, date: document.getElementById('ca-date').value, usd: document.getElementById('ca-usd').value, note: document.getElementById('ca-note').value };
        c.action('cost-add', e.target, async () => { await c.api('/api/admin/costs/entries', body); await fetchCosts(c); }, 'Added. The figures are updated.');
      });
      document.getElementById('cost-src-new')?.addEventListener('submit', e => {
        e.preventDefault();
        const body = { name: document.getElementById('cn-name').value, ai: document.getElementById('cn-ai').checked };
        c.action('cost-src-new', e.target, async () => { await c.api('/api/admin/costs/sources', body); await fetchCosts(c); }, 'Service added.');
      });
    },
  });
})();
