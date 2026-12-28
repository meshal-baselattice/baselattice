/* Reports (SPEC 7a; Time House B106, B108, 24 Dec 2026): the reports of Rodo's modules in a new workspace
   (profile.coreOnly), after Modules in the menu. The owner sees every report; a teammate sees those of the modules
   their role uses, read only (the server leaves out what their role is never given). Loaded before workspace.js; the
   workspace calls window.BLReports.page(api) for #reports and after(main, api) to wire it.
   The figures are the server's: this page never works one out. Each report shows its period in words, its rows and
   totals (one per currency: never added across), a period choice that changes only what is shown, Open the records,
   Export to Excel, and for the owner Send it to me and Remove. Everything is escaped. */
(() => {
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const zone = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { return ''; } })();
  const withZone = query => [query, zone && `tz=${encodeURIComponent(zone)}`].filter(Boolean).join('&');
  const nf2 = new Intl.NumberFormat('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const nf = new Intl.NumberFormat('en-GB', { maximumFractionDigits: 2 });
  const RANGE_LABEL = { yesterday: 'Yesterday', this_week: 'This week', last_week: 'Last week', this_month: 'This month', last_month: 'Last month', last_30: 'Last 30 days', this_quarter: 'This quarter', this_year: 'This year', last_year: 'Last year', all: 'All dates', custom: 'The dates chosen' };
  const CHOICES = ['this_week', 'last_week', 'this_month', 'last_month', 'this_year', 'all'];
  const WEEKDAYS = [['monday', 'Monday'], ['tuesday', 'Tuesday'], ['wednesday', 'Wednesday'], ['thursday', 'Thursday'], ['friday', 'Friday'], ['saturday', 'Saturday'], ['sunday', 'Sunday']];
  const ordinal = n => `${n}${n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th'}`;
  const dayWords = d => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(d || '')); if (!m) return ''; const t = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])); return t.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', ...(t.getUTCFullYear() !== new Date().getFullYear() && { year: 'numeric' }), timeZone: 'UTC' }); };
  const q = () => new URLSearchParams(location.hash.split('?')[1] || '');

  let A = null, R = null, loading = false, err = '', busy = '', sendOpen = '', focusId = '', scrolled = '';
  const shown = {}; // a period chosen on the page: { range, report, loading } by report id; never saved

  async function load() {
    loading = true;
    try { R = await A.call(`/api/ws/reports?${withZone('')}`); err = ''; } catch (e) { err = e.message; }
    loading = false;
    A.draw();
  }
  const act = async (label, fn) => { busy = label; A.draw(); try { await fn(); } catch (e) { if (!e.quiet) A.toast(e.message); } busy = ''; A.draw(); };

  /* An amount as the lists show it, with its own currency ("AED 1,250.00"); a count or number plainly; unknown is a dash. */
  const amount = (v, isMoney, code) => (v === null || v === undefined ? '<span class="rp-unknown" title="Not known">–</span>'
    : esc(isMoney ? `${code || R?.currency || ''} ${nf2.format(v)}`.trim() : nf.format(v)));

  function figures(res) {
    const totals = res.totals_by_currency ? res.totals_by_currency.map(t => ({ values: t.values, cs: t.currencies })) : [{ values: res.totals, cs: res.total_currencies }];
    return `<div class="rp-figures">${res.columns.slice(1).map((label, i) => `<div class="rp-figure"><span>${esc(label)}</span>${totals.map(t => `<b>${amount(t.values[i], res.money[i], t.cs?.[i])}</b>`).join('')}</div>`).join('')}</div>`;
  }
  function table(x, res) {
    if (!res) return '<p class="rp-gate">No figures yet.</p>';
    if (res.error) return `<p class="rp-gate">${esc(res.error)}</p>`;
    if (!res.rows.length) return '<p class="rp-empty">Nothing to show for this period.</p>';
    if (!res.columns[0]) return figures(res);
    // Bars only when every row's first figure is in the same currency: never AED beside USD on one scale.
    const codes = new Set(res.rows.map(r => r.currencies?.[0] || ''));
    // …and only when some row has a figure: unknown or zero figures drew a 2 px stub under every row (25 Dec 2026).
    const bars = x.spec?.chart === 'bar' && codes.size === 1 && res.rows.some(r => Number(r.values[0]));
    const max = bars ? Math.max(1e-9, ...res.rows.map(r => Math.abs(r.values[0] || 0))) : 1;
    const totals = res.totals_by_currency ? res.totals_by_currency.map(t => ({ values: t.values, cs: t.currencies })) : [{ values: res.totals, cs: res.total_currencies }];
    return `<div class="rp-scroll"><table class="rp-table">
      <thead><tr><th scope="col">${esc(res.columns[0])}</th>${res.columns.slice(1).map(c => `<th scope="col">${esc(c)}</th>`).join('')}</tr></thead>
      <tbody>${res.rows.map(r => `<tr><th scope="row"><span>${esc(r.group)}</span>${bars ? `<span class="rp-bar" style="width:${Math.round(Math.abs(r.values[0] || 0) / max * 100)}%" aria-hidden="true"></span>` : ''}</th>${r.values.map((v, i) => `<td>${amount(v, res.money[i], r.currencies?.[i])}</td>`).join('')}</tr>`).join('')}</tbody>
      <tfoot>${totals.map(t => `<tr><th scope="row">Total</th>${t.values.map((v, i) => `<td>${amount(v, res.money[i], t.cs?.[i])}</td>`).join('')}</tr>`).join('')}</tfoot>
    </table></div>`;
  }
  function periodSelect(x, range) {
    const options = [...new Set([...(CHOICES.includes(x.spec.range) ? [] : [x.spec.range]), ...CHOICES])];
    return `<label class="rp-period"><span class="vh">Period for ${esc(x.name)}</span><select data-rp="period" data-id="${esc(x.id)}" ${shown[x.id]?.loading ? 'disabled' : ''}>${options.map(k => `<option value="${esc(k)}" ${k === range ? 'selected' : ''}>${esc(RANGE_LABEL[k] || k)}</option>`).join('')}</select></label>`;
  }
  function sendForm(x) {
    const s = x.send || { every: 'week', day: 'monday', hour: 9 };
    const pick = (name, options, value) => `<select name="${name}">${options.map(([v, l]) => `<option value="${esc(v)}" ${String(v) === String(value) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>`;
    return `<form class="rp-send" data-rp-form="send" data-id="${esc(x.id)}">
      <div class="rp-send-row">
        <label>Every ${pick('every', [['day', 'day'], ['week', 'week'], ['month', 'month']], s.every)}</label>
        <label data-when="week" ${s.every === 'week' ? '' : 'hidden'}>on ${pick('weekday', WEEKDAYS, s.every === 'week' ? s.day : 'monday')}</label>
        <label data-when="month" ${s.every === 'month' ? '' : 'hidden'}>on the ${pick('mday', Array.from({ length: 28 }, (_, i) => [i + 1, ordinal(i + 1)]), s.every === 'month' ? s.day : 1)}</label>
        <label>at ${pick('hour', Array.from({ length: 24 }, (_, h) => [h, `${h}:00`]), s.hour)}</label>
      </div>
      <p class="rp-note">BaseLattice posts it in your chat and notices${zone ? `, at that time where you are (${esc(zone.replace(/_/g, ' '))})` : ''}. No AI is used.</p>
      <div class="rp-actions"><button class="ws-btn primary small" ${busy ? 'disabled' : ''}>${busy === `send:${x.id}` ? 'Saving…' : x.send ? 'Save' : 'Send it to me'}</button>${x.send ? `<button type="button" class="ws-link" data-rp="stop" data-id="${esc(x.id)}" ${busy ? 'disabled' : ''}>Stop sending</button>` : ''}<button type="button" class="ws-link" data-rp="send-cancel">Cancel</button></div>
    </form>`;
  }
  function card(x) {
    const owner = A.owner();
    const pick = shown[x.id], view = pick?.report || x, res = view.result;
    const range = pick?.range || x.spec?.range || 'all', dated = !!x.spec?.date_field;
    const ok = x.status === 'ready' && res && !res.error;
    const when = res && !res.error ? (res.covers?.words || 'All dates') : '';
    const meta = [x.module_name, when, res?.asOf ? `as of ${dayWords(res.asOf)}` : ''].filter(Boolean).join(' · ');
    const exportQuery = withZone(dated ? `range=${encodeURIComponent(range)}${range === 'custom' ? `&from=${encodeURIComponent(x.spec.from || '')}&to=${encodeURIComponent(x.spec.to || '')}` : ''}` : '');
    return `<section class="rp-card${focusId === x.id ? ' focus' : ''}" id="rp-${esc(x.id)}" aria-labelledby="rp-h-${esc(x.id)}">
      <header class="rp-head"><div class="rp-title"><h3 id="rp-h-${esc(x.id)}">${esc(x.name)}</h3>${meta ? `<p class="rp-meta">${esc(meta)}</p>` : ''}</div>${dated && x.status === 'ready' ? periodSelect(x, range) : ''}</header>
      ${x.about ? `<p class="rp-about">${esc(x.about)}</p>` : ''}
      ${pick?.loading ? '<p class="rp-empty" role="status">Working it out…</p>' : x.status === 'ready' ? table(x, res) : `<p class="rp-gate">${esc(x.missing || 'The team is looking at what this report needs.')}${x.ref ? ` (${esc(x.ref)})` : ''}</p>`}
      ${owner && x.send_words ? `<p class="rp-sent">Sent to you ${esc(x.send_words)}.</p>` : ''}
      ${owner && sendOpen === x.id ? sendForm(x) : ''}
      ${(() => {
        // B158 (QC 25 Dec): one row of actions; on the phone the others are in a ••• menu.
        const others = [
          ok ? `<a class="ws-btn ghost small" href="/api/ws/reports/${encodeURIComponent(x.id)}/export?${exportQuery}" download>Export to Excel</a>` : '',
          owner && ok && sendOpen !== x.id ? `<button type="button" class="ws-btn ghost small" data-rp="send" data-id="${esc(x.id)}">${x.send ? 'Change when it’s sent' : 'Send it to me'}</button>` : '',
          owner && res?.error && window.BLAssistant ? `<button type="button" class="ws-btn ghost small" data-rp="ask-change" data-id="${esc(x.id)}">Ask BaseLattice to change it</button>` : '',
          owner ? `<button type="button" class="ws-link" data-rp="remove" data-id="${esc(x.id)}" ${busy ? 'disabled' : ''}>Remove</button>` : '',
        ].filter(Boolean);
        const first = ok && res.link ? `<a class="ws-btn ghost small" href="${esc(res.link)}">Open the records</a>` : '';
        if (!first && !others.length) return '';
        return `<div class="rp-actions">${first}<span class="rp-inline">${others.join('')}</span>${others.length ? `<details class="rp-more"><summary class="ws-btn ghost small" aria-label="More for ${esc(x.name)}">•••</summary><div class="rp-more-menu">${others.join('')}</div></details>` : ''}</div>`;
      })()}
    </section>`;
  }

  function page(api) {
    A = api;
    const want = q().get('r');
    if (want && want !== focusId) { focusId = want; scrolled = ''; }
    if (!R && !loading && !err) setTimeout(load);
    if (!R) return err ? `<p class="rp-gate" role="alert">${esc(err)} <button type="button" class="ws-link" data-rp="reload">Try again</button></p>` : '<p class="ws-muted" role="status">Loading your reports…</p>';
    const owner = A.owner();
    const ask = owner && window.BLAssistant ? '<button type="button" class="ws-btn ghost small" data-rp="ask" data-head-act>Ask BaseLattice for a report</button>' : '';
    return `<div class="rp">
      <div class="rp-top"><p class="ws-lede" data-head-sub>${owner ? 'Figures from your modules, worked out from your records each time you open them.' : 'Figures from the modules you work in.'}</p>${ask}</div>
      ${R.reports.length ? R.reports.map(card).join('') : `<section class="rp-card rp-none"><p>${!owner ? 'No reports for your modules yet.' : R.lists?.length ? 'No reports yet. Your modules were made before modules came with reports.' : 'No reports yet. A module BaseLattice makes comes with the reports you will look at every week, and you can ask it for any other.'}</p>${owner && R.lists?.length && window.BLAssistant ? '<div class="rp-actions"><button type="button" class="ws-btn primary small" data-rp="ask-set">Ask BaseLattice for weekly reports</button></div>' : ''}</section>`}
    </div>`;
  }

  function after(main, api) {
    A = api;
    const on = (sel, fn) => main.querySelectorAll(sel).forEach(el => el.addEventListener('click', e => { e.preventDefault(); fn(el, e); }));
    const byId = id => R?.reports.find(r => r.id === id);
    on('[data-rp=reload]', () => { err = ''; R = null; A.draw(); });
    on('[data-rp=ask]', () => { window.BLAssistant?.draft?.('Make me a report: '); location.hash = '#rodo'; });
    // B157 (QC 25 Dec): modules made before modules came with reports: one tap asks Rodo for the weekly ones (a draft
    // in the chat; nothing is sent until the owner sends it).
    on('[data-rp=ask-set]', () => { window.BLAssistant?.draft?.('Make me the reports I should look at every week, from my modules.'); location.hash = '#rodo'; });
    on('[data-rp=ask-change]', el => { const x = byId(el.dataset.id); if (!x) return; window.BLAssistant?.draft?.(`Change my report “${x.name}”: `); location.hash = '#rodo'; });
    on('[data-rp=send]', el => { sendOpen = el.dataset.id; A.draw(); main.querySelector('.rp-send select')?.focus(); });
    on('[data-rp=send-cancel]', () => { sendOpen = ''; A.draw(); });
    on('[data-rp=stop]', el => act(`send:${el.dataset.id}`, async () => {
      R = await A.call(`/api/ws/reports/${encodeURIComponent(el.dataset.id)}/send?${withZone('')}`, { send: null });
      sendOpen = ''; A.toast('It won’t be sent any more.');
    }));
    on('[data-rp=remove]', el => {
      const x = byId(el.dataset.id);
      if (!x || !confirm(`Remove “${x.name}”? ${x.module ? 'You can ask BaseLattice for it again later.' : ''}`.trim())) return;
      act('remove', async () => { await A.call(`/api/ws/reports/${encodeURIComponent(x.id)}/delete`, {}); delete shown[x.id]; R = await A.call(`/api/ws/reports?${withZone('')}`); A.toast('Removed.'); });
    });
    main.querySelectorAll('[data-rp-form=send]').forEach(form => {
      const every = form.querySelector('[name=every]');
      every.addEventListener('change', () => form.querySelectorAll('[data-when]').forEach(l => { l.hidden = l.dataset.when !== every.value; }));
      form.addEventListener('submit', e => {
        e.preventDefault();
        const id = form.dataset.id, v = name => form.querySelector(`[name=${name}]`).value;
        const send = { every: v('every'), hour: Number(v('hour')), ...(v('every') === 'week' && { day: v('weekday') }), ...(v('every') === 'month' && { day: Number(v('mday')) }), ...(zone && { tz: zone }) };
        act(`send:${id}`, async () => {
          R = await A.call(`/api/ws/reports/${encodeURIComponent(id)}/send?${withZone('')}`, { send });
          sendOpen = '';
          A.toast(`BaseLattice will send it ${byId(id)?.send_words || 'as you chose'}.`);
        });
      });
    });
    main.querySelectorAll('[data-rp=period]').forEach(sel => sel.addEventListener('change', async () => {
      const id = sel.dataset.id, x = byId(id), range = sel.value;
      if (!x) return;
      if (range === x.spec.range) { delete shown[id]; A.draw(); return; }
      shown[id] = { range, report: shown[id]?.report || null, loading: true };
      A.draw();
      try {
        const extra = range === 'custom' ? `&from=${encodeURIComponent(x.spec.from || '')}&to=${encodeURIComponent(x.spec.to || '')}` : '';
        const r = await A.call(`/api/ws/reports/${encodeURIComponent(id)}?${withZone(`range=${encodeURIComponent(range)}${extra}`)}`);
        shown[id] = { range, report: r.report };
      } catch (e) { delete shown[id]; if (!e.quiet) A.toast(e.message); }
      A.draw();
    }));
    // #reports?r=<id> (a sent report's link): that report, once.
    if (focusId && scrolled !== focusId) { const el = main.querySelector(`#${CSS.escape(`rp-${focusId}`)}`); if (el) { scrolled = focusId; el.scrollIntoView({ block: 'start' }); } }
  }

  window.BLReports = { page, after, reset: () => { R = null; err = ''; busy = ''; sendOpen = ''; focusId = ''; scrolled = ''; for (const k of Object.keys(shown)) delete shown[k]; }, refresh: () => { if (A) { R = null; err = ''; } } };
})();
