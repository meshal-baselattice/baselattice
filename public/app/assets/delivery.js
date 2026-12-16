/* Delivery hub (server/delivery.js, server/reports.js). Loaded before workspace.js; the workspace calls
   window.BLDelivery.page(api) for #delivery and after(main, api) to wire it.
   Agentic UI parts used here, by their usual names:
     progress tracker   scope approved → modules designed → data set up → live
     segmented control  Scope · Data · Reports · Downloads · Inbox · Your Rodo
     approval checkpoint  the human-in-the-loop step before anything is saved (approve scope, import rows,
                        accept an import, undo an import)
     suggestion chips   one-tap answers (Import a file / Start fresh / Connect a system; agreed reports)
     status badge       a quiet word on each card (Ready, Waiting, Testing, With the team…)
     preview / diff view  the import preview: mapping, new vs update, problems, reconciled totals
     citation card      news with source, date and why it matters
     notification inbox owner notices; activity feed the change history; toast for short confirmations.
   Everything is escaped; nothing from the server runs as code. */
(() => {
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const day = v => { try { return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(v)); } catch { return ''; } };
  const num = v => (v === null || v === undefined ? '—' : new Intl.NumberFormat('en-GB', { maximumFractionDigits: 2 }).format(v));
  const TABS = [['scope', 'Scope'], ['data', 'Data'], ['reports', 'Reports'], ['downloads', 'Downloads'], ['inbox', 'Inbox'], ['rodo', 'Your Rodo']];
  const RODOS = [['classic', 'Classic'], ['cupcake', 'Cupcake'], ['squishy', 'Squishy'], ['christmas', 'Christmas']];
  const COLOURS = ['', '#9cbdb7', '#e0a458', '#d96c75', '#7b8fe0', '#7fbf6a', '#b07be0'];
  let A = null, tab = 'scope', D = {}, busy = '', err = '', imp = null, rep = null, loadingTab = '';
  const q = () => new URLSearchParams(location.hash.split('?')[1] || '');
  const fmt = (res, i, v) => (v === null || v === undefined ? '—' : res.money?.[i] && A?.money ? A.money(v) : num(v));
  const badge = (word, tone = '') => `<span class="dl-badge ${tone}">${esc(word)}</span>`;

  async function load(t) {
    loadingTab = t;
    try {
      if (t === 'scope') { D.scope = await A.call('/api/ws/scope'); D.news = D.news || await A.call('/api/ws/news').catch(() => ({ items: [] })); }
      if (t === 'data') D.data = await A.call('/api/ws/data');
      if (t === 'reports') { D.reports = await A.call('/api/ws/reports'); D.scope = D.scope || await A.call('/api/ws/scope').catch(() => null); }
      if (t === 'downloads') D.downloads = await A.call('/api/ws/downloads');
      if (t === 'inbox') D.inbox = await A.call('/api/ws/notices');
      err = '';
    } catch (e) { err = e.message; }
    loadingTab = '';
    A.draw();
  }
  const act = async (label, fn) => { busy = label; err = ''; A.draw(); try { await fn(); } catch (e) { err = e.message; } busy = ''; A.draw(); };

  function tracker() {
    const s = D.scope, d = D.data;
    const steps = [['Scope approved', s?.approved], ['Modules designed', (d?.modules || []).length > 0], ['Data set up', d ? d.modules.length > 0 && d.modules.every(m => !m.gate.length) : false], ['Live', d ? d.modules.some(m => m.status === 'ACTIVE' && !m.gate.length) : false]];
    return `<ol class="dl-track" aria-label="Progress">${steps.map(([l, done]) => `<li class="${done ? 'done' : ''}">${done ? '✓' : '◌'} ${esc(l)}</li>`).join('')}</ol>`;
  }

  /* ---------- Scope ---------- */
  function scopePage() {
    const s = D.scope; if (!s) return '<p class="ws-lede">Loading…</p>';
    const group = g => `<section class="dl-card"><h3>${esc(g.label)} <span class="dl-n">${g.items.length}</span></h3><ol class="dl-list">${g.items.map(i => `<li><b>${esc(i.title)}</b>${i.details ? `<span>${esc(i.details)}</span>` : ''}${i.qa ? ` ${badge(i.qa.state === 'delivered' ? 'Delivered' : i.qa.state === 'issue' ? 'Issue found' : 'Deferred', i.qa.state === 'issue' ? 'warn' : 'ok')}` : ''}</li>`).join('')}</ol></section>`;
    const last = s.versions.at(-1);
    return `${news()}
      <div class="dl-callout">${s.proposed ? `<b>${s.proposed} point${s.proposed === 1 ? '' : 's'} still waiting for your check.</b> Agree, remove or choose “Later” for each in <a href="#interview">Your system</a> before approving.` : s.approved ? `<b>Approved as version ${last.version}.</b> Modules are prepared from this version. Any change needs a new approval.` : s.total ? '<b>Ready for your approval.</b> Read it through, then approve. Only an approved version is used to prepare your modules.' : 'Nothing agreed yet. Talk to Rodo in <a href="#interview">Your system</a> first.'}</div>
      <div class="dl-actions">
        ${!s.approved && s.total ? `<button class="ws-btn primary" data-dl="approve" ${s.proposed || busy ? 'disabled' : ''}>${busy === 'approve' ? 'Approving…' : `Approve as version ${(last?.version || 0) + 1}`}</button>` : ''}
        <a class="ws-btn ghost" href="/api/ws/scope/print${s.approved && last ? `?v=${last.version}` : ''}#print" target="_blank" rel="noopener">Download PDF${s.approved ? '' : ' (draft)'}</a>
      </div>
      ${s.groups.map(group).join('') || ''}
      ${s.deferred.length ? `<h3 class="dl-h">Agreed for later</h3>${s.deferred.map(group).join('')}` : ''}
      ${s.versions.length ? `<h3 class="dl-h">Approved versions</h3><ul class="dl-list dl-files">${s.versions.slice().reverse().map(v => `<li><b>Version ${v.version}</b><span>${day(v.approved_at)} · ${v.count} items</span><a href="/api/ws/scope/print?v=${v.version}#print" target="_blank" rel="noopener">PDF</a></li>`).join('')}</ul>` : ''}`;
  }
  function news() {
    const n = D.news; if (!n || n.off || !n.items?.length) return '';
    return `<section class="dl-news" aria-label="News for your business"><div class="dl-news-head"><b>While your modules are prepared</b><button class="ws-link" data-dl="news-off">Turn off</button></div>${n.items.map(i => `<a class="dl-cite" href="${esc(i.url)}" target="_blank" rel="noopener"><b>${esc(i.title)}</b><span>${esc(i.why)}</span><small>${esc(i.source)} · ${day(i.published)}</small></a>`).join('')}</section>`;
  }

  /* ---------- Data ---------- */
  function dataPage() {
    const d = D.data; if (!d) return '<p class="ws-lede">Loading…</p>';
    // "Live" only when the module is on: data set up for a module still in preview or with the team is not live.
    const state = m => m.status === 'ACTIVE' ? badge('Live', 'ok') : ['TEST_MODE', 'TESTING', 'AWAITING_CUSTOMER'].includes(m.status) ? badge('In preview', 'wait') : m.status === 'READY' ? badge('Ready', 'ok') : badge('With the team', 'wait');
    const word = m => m.gate.length ? (m.data?.status === 'integration' ? badge('With the team', 'wait') : m.data?.status === 'importing' ? badge('Import pending', 'wait') : badge('Choose data setup', 'warn')) : state(m);
    const card = m => `<section class="dl-card"><div class="dl-row"><h3>${esc(m.name)}</h3>${word(m)}</div>
      ${m.gate.map(g => `<p class="dl-gate">${esc(g)}</p>`).join('')}
      ${m.data?.status === 'needed' ? `<p>How should your existing ${esc(m.name.toLowerCase())} come in?</p><div class="dl-chips" role="group" aria-label="Data setup for ${esc(m.name)}">
        <button class="dl-chip" data-dl="setup" data-key="${esc(m.key)}" data-mode="import">Import a file</button>
        <button class="dl-chip" data-dl="setup" data-key="${esc(m.key)}" data-mode="fresh">Start fresh</button>
        <button class="dl-chip" data-dl="connect" data-key="${esc(m.key)}">Connect a system</button></div>` : ''}
      ${m.data?.status === 'importing' || (m.status === 'ACTIVE' && !m.gate.length) ? `<button class="ws-btn ghost small" data-dl="import" data-key="${esc(m.key)}">Import a file</button>` : ''}
      ${m.data?.system ? `<p class="dl-meta">Connection requested: ${esc(m.data.system)}</p>` : ''}</section>`;
    return `${imp ? importPanel() : ''}
      <p class="ws-lede">Each module asks how your existing records come in before you use it. Nothing is imported until you check the preview.</p>
      ${d.modules.map(card).join('') || '<p class="dl-empty">No modules yet. Rodo designs them after you agree your requirements.</p>'}
      ${d.imports.length ? `<h3 class="dl-h">Imports</h3><ul class="dl-list dl-files">${d.imports.map(i => `<li><b>${esc(i.file?.name || 'File')} v${esc(i.file?.version)}</b><span>${day(i.created_at)} · ${i.counts.saved} saved, ${i.counts.invalid} not imported ${i.status === 'review' ? badge('Check totals', 'warn') : i.status === 'accepted' ? badge('Accepted', 'ok') : badge('Undone')}</span>
        ${i.status === 'review' ? `<span class="dl-totals">${i.totals.map(t => `${esc(t.label)}: file ${num(t.source)} · imported ${num(t.imported)}${Math.abs(t.source - t.imported) > 0.005 ? ' ⚠' : ' ✓'}`).join('<br>')}</span><span class="dl-actions"><button class="ws-btn primary small" data-dl="accept" data-id="${esc(i.id)}">Accept import</button><button class="ws-btn ghost small" data-dl="undo" data-id="${esc(i.id)}">Undo</button></span>` : ''}
        ${i.status === 'accepted' ? `<button class="ws-link" data-dl="undo" data-id="${esc(i.id)}">Undo this import</button>` : ''}
        ${i.manual?.length ? `<span class="dl-gate">${i.manual.length} record${i.manual.length === 1 ? '' : 's'} changed after the import and need a manual check.</span>` : ''}</li>`).join('')}</ul>` : ''}
      ${d.incidents.length ? `<h3 class="dl-h">Sent for review</h3><ul class="dl-list">${d.incidents.map(i => `<li><b>${esc(i.file?.name || 'A file')}</b><span>${esc(i.error)} ${badge({ open: 'With the team', reviewing: 'Reviewing', waiting_customer: 'Needs a new file', resolved: 'Resolved' }[i.status] || i.status, i.status === 'resolved' ? 'ok' : 'wait')}</span>${i.resolution ? `<span>${esc(i.resolution)}</span>` : ''}</li>`).join('')}</ul>` : ''}
      ${d.locked ? `<p class="dl-meta">${d.locked} trial record${d.locked === 1 ? ' is' : 's are'} kept read-only from module previews. They never count in your figures.</p>` : ''}
      ${d.history.length ? `<details class="dl-feed"><summary>Change history</summary><ul>${d.history.map(h => `<li><b>${esc(h.title)}</b> ${esc(h.text)} <small>${day(h.at)}</small></li>`).join('')}</ul></details>` : ''}`;
  }
  function importPanel() {
    const m = D.data.modules.find(x => x.key === imp.key);
    const files = D.data.files.filter(f => f.kind === 'table');
    if (!imp.preview) return `<section class="dl-card dl-wizard" aria-label="Import into ${esc(m?.name)}"><div class="dl-row"><h3>Import into ${esc(m?.name)}</h3><button class="ws-link" data-dl="close-import">Close</button></div>
      <label class="dl-f">List<select id="dl-entity">${(m?.entities || []).map(e => `<option value="${esc(e.key)}" ${imp.entity === e.key ? 'selected' : ''}>${esc(e.plural)}</option>`).join('')}</select></label>
      <label class="dl-f">File<select id="dl-file"><option value="">Choose a file…</option>${files.map(f => `<option value="${esc(f.id)}" ${imp.file === f.id ? 'selected' : ''}>${esc(f.name)} · v${f.version} · ${f.rows} rows${f.source === 'discovery' ? ' · shared in the interview' : ''}</option>`).join('')}</select></label>
      <label class="dl-f">Or upload the full file<input type="file" id="dl-upload" accept=".csv,.xlsx,.tsv,.txt"></label>
      <button class="ws-btn primary" data-dl="preview" ${busy ? 'disabled' : ''}>${busy === 'preview' ? 'Checking…' : 'Preview the import'}</button></section>`;
    const p = imp.preview;
    if (p.say) return `<section class="dl-card dl-wizard"><p>${esc(p.say)}</p><button class="ws-btn ghost" data-dl="close-import">Close</button></section>`;
    const opt = (f) => `<select data-map="${esc(f.key)}"><option value="">(not imported)</option>${p.header.map((h, i) => `<option value="${i}" ${p.mapping[f.key] === i ? 'selected' : ''}>${esc(h)}</option>`).join('')}</select>`;
    const c = p.counts;
    return `<section class="dl-card dl-wizard" aria-label="Import preview"><div class="dl-row"><h3>Preview: ${esc(p.file.name)} → ${esc(p.entity.plural)}</h3><button class="ws-link" data-dl="close-import">Cancel</button></div>
      ${p.sameFile ? '<p class="dl-gate">This exact file was imported into this list before.</p>' : ''}
      <div class="dl-stats">${[['New', c.new], ['Updates', c.update], ['Already there', c.same], ['Duplicates in file', c.duplicate], ['Cannot import', c.invalid]].map(([l, v]) => `<div><b>${v}</b><span>${l}</span></div>`).join('')}</div>
      <details open><summary>Columns</summary><div class="dl-map">${p.entity.fields.map(f => `<label>${esc(f.label)}${f.required ? ' *' : ''}${opt(f)}</label>`).join('')}</div><button class="ws-btn ghost small" data-dl="remap">Check again with these columns</button></details>
      ${p.totals.length ? `<table class="dl-table"><thead><tr><th>Total</th><th>In the file</th><th>Will be imported</th></tr></thead><tbody>${p.totals.map(t => `<tr><td>${esc(t.label)}</td><td>${num(t.source)}</td><td>${num(t.imported)}${Math.abs(t.source - t.imported) > 0.005 ? ' ⚠' : ''}</td></tr>`).join('')}</tbody></table>` : ''}
      ${p.problems.length ? `<details><summary>${p.problems.length} row${p.problems.length === 1 ? '' : 's'} to look at</summary><ul class="dl-list">${p.problems.map(r => `<li><b>Row ${r.row}</b><span>${esc(r.why)}</span></li>`).join('')}</ul></details>` : ''}
      <p class="dl-meta">Only the valid rows are saved. Rows that cannot be imported are sent to the team for review, and you can undo the whole import later.</p>
      <button class="ws-btn primary" data-dl="run-import" ${c.new + c.update === 0 || busy ? 'disabled' : ''}>${busy === 'run-import' ? 'Importing…' : `Import ${c.new + c.update} row${c.new + c.update === 1 ? '' : 's'}`}</button></section>`;
  }

  /* ---------- Reports ---------- */
  function reportsPage() {
    const r = D.reports; if (!r) return '<p class="ws-lede">Loading…</p>';
    const agreed = (D.scope?.groups || []).find(g => g.kind === 'report')?.items || [];
    const table = x => { const res = x.result; if (!res || res.error) return `<p class="dl-gate">${esc(res?.error || 'No result.')}</p>`;
      const max = Math.max(1, ...res.rows.map(row => row.values[0] || 0));
      return `<p class="dl-meta">${res.covers ? `Covers ${day(res.covers.from)} to ${day(res.covers.to)}` : 'All dates'} · as of ${day(res.asOf)} · ${res.count} records · <a href="${esc(res.link)}">Open the records</a></p>
        <table class="dl-table"><thead><tr>${res.columns.map(c => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${res.rows.map(row => `<tr><td>${esc(row.group)}</td>${row.values.map((v, i) => `<td>${x.spec?.chart === 'bar' && i === 0 ? `<span class="dl-bar" style="width:${Math.round((v || 0) / max * 100)}%"></span>` : ''}${fmt(res, i, v)}</td>`).join('')}</tr>`).join('')}</tbody><tfoot><tr><td>Total</td>${res.totals.map((v, i) => `<td>${fmt(res, i, v)}</td>`).join('')}</tr></tfoot></table>`; };
    return `<section class="dl-card dl-ask" aria-label="Ask Rodo for a report"><h3>Ask Rodo for a report</h3>
        ${rep?.messages?.length ? `<div class="sy-log dl-convo" aria-live="polite">${rep.messages.map((m, i) => m.role === 'me' ? `<div class="sy-turn me"><div class="sy-me"><p>${esc(m.text)}</p></div></div>` : `<div class="sy-turn rodo"><span class="sy-av">${rep.messages[i - 1]?.role !== 'rodo' && A.avatar ? A.avatar(30) : ''}</span><div class="sy-b"><p>${esc(m.text)}</p></div></div>`).join('')}${busy === 'report' ? `<div class="sy-think" role="status">${A.avatar ? A.avatar(30) : ''}<span>Rodo is thinking…</span><i></i><i></i><i></i></div>` : ''}</div>` : '<p class="dl-meta">Say what you need in your own words, for example “unpaid invoices by client this month”. Rodo asks if anything is unclear and never makes up figures.</p>'}
        ${rep?.done ? '<button class="ws-btn ghost small" data-dl="new-report">Ask for another report</button>' : `<form class="dl-composer" data-dl-form="report"><input id="dl-report-text" maxlength="600" placeholder="Describe the report…" autocomplete="off" required><button class="ws-btn primary" ${busy ? 'disabled' : ''}>${busy === 'report' ? '…' : 'Send'}</button></form>`}
        ${agreed.length && !rep?.messages?.length ? `<div class="dl-chips" role="group" aria-label="Reports you agreed">${agreed.slice(0, 6).map(a => `<button class="dl-chip" data-dl="ask-agreed" data-text="${esc(`${a.title}. ${a.details}`.slice(0, 590))}">${esc(a.title)}</button>`).join('')}</div>` : ''}</section>
      ${r.reports.map(x => `<section class="dl-card"><div class="dl-row"><h3>${esc(x.name)}</h3>${x.status === 'ready' ? badge('Ready', 'ok') : badge(x.request?.status === 'live' ? 'Available, ask again' : `Pending · ${x.ref}`, 'wait')}</div>
        ${x.about ? `<p>${esc(x.about)}</p>` : ''}${x.status === 'ready' ? table(x) : `<p class="dl-gate">${esc(x.missing || 'The team is looking at what this needs.')}</p>${x.request?.estimate ? `<p class="dl-meta">${esc(x.request.estimate)}</p>` : ''}`}
        <button class="ws-link" data-dl="del-report" data-id="${esc(x.id)}">Remove</button></section>`).join('')}`;
  }

  /* ---------- Downloads, Inbox, Rodo ---------- */
  function downloadsPage() {
    const d = D.downloads; if (!d) return '<p class="ws-lede">Loading…</p>';
    return `<p class="ws-lede">Everything you shared or keep here, without asking Rodo.</p>
      <section class="dl-card"><h3>Your lists (spreadsheets)</h3><ul class="dl-list dl-files">${d.lists.map(l => `<li><b>${esc(l.label)}</b><span>${l.count} records</span><a href="/api/ws/data/export/${esc(l.app)}/${esc(l.entity)}" download>CSV</a></li>`).join('') || '<li>No lists yet.</li>'}</ul></section>
      <section class="dl-card"><h3>Files you shared</h3><ul class="dl-list dl-files">${d.files.map(f => `<li><b>${esc(f.name)}</b><span>v${f.version} · ${day(f.created_at)} · ${f.source === 'discovery' ? 'shared in the interview' : 'uploaded'}</span><a href="/api/ws/data/files/${esc(f.id)}" download>Download</a></li>`).join('') || '<li>No files yet.</li>'}</ul></section>
      <section class="dl-card"><h3>Requirements</h3><ul class="dl-list dl-files">${d.scope.map(v => `<li><b>Version ${v.version}</b><span>${day(v.approved_at)}</span><a href="/api/ws/scope/print?v=${v.version}#print" target="_blank" rel="noopener">PDF</a></li>`).join('') || '<li><a href="/api/ws/scope/print#print" target="_blank" rel="noopener">Draft PDF</a></li>'}</ul></section>
      ${d.documents.length ? `<section class="dl-card"><h3>Documents</h3><p class="dl-meta">Open a record and choose Print to save its ${esc(d.documents.map(x => x.label).join(', '))} as a PDF.</p></section>` : ''}
      <section class="dl-card"><h3>Everything</h3><p><a class="ws-btn ghost small" href="/api/ws/export" download>Download the whole workspace (JSON)</a></p></section>`;
  }
  function inboxPage() {
    const n = D.inbox; if (!n) return '<p class="ws-lede">Loading…</p>';
    const p = A.profile() || {};
    return `<div class="dl-actions">${n.unread ? '<button class="ws-btn ghost small" data-dl="read-all">Mark all as read</button>' : ''}</div>
      <ul class="dl-inbox">${n.notices.map(x => `<li class="${x.read ? '' : 'unread'}"><a href="${esc(x.link || '#delivery')}"><b>${esc(x.title)}</b><span>${esc(x.text)}</span><small>${day(x.created_at)}</small></a></li>`).join('') || '<li class="dl-empty">No updates yet.</li>'}</ul>
      <section class="dl-card"><h3>How you hear from us</h3>
        <label class="dl-toggle"><input type="checkbox" data-set="email" ${p.noticeEmail === false ? '' : 'checked'}> Email me these updates</label>
        <label class="dl-toggle"><input type="checkbox" data-set="alertEmail" ${p.alertEmail ? 'checked' : ''}> Email me when Rodo spots something urgent</label>
        <label class="dl-toggle"><input type="checkbox" data-set="news" ${p.newsOff ? '' : 'checked'}> Show relevant news while modules are prepared</label></section>`;
  }
  function rodoPage() {
    const look = (A.profile() || {}).rodoLook || { character: '', color: '' };
    return `<p class="ws-lede">Choose the Rodo you see in this workspace. Your business details and chats stay as they are.</p>
      <div class="dl-pick" role="radiogroup" aria-label="Rodo">${[['', 'Team default'], ...RODOS].map(([k, l]) => `<label><input type="radio" name="dl-rodo" value="${k}" ${look.character === k || (!look.character && !k) ? 'checked' : ''}> ${esc(l)}</label>`).join('')}</div>
      <div class="dl-swatches" role="radiogroup" aria-label="Colour">${COLOURS.map(c => `<label class="dl-sw" style="${c ? `background:${c}` : ''}" title="${c || 'Original colour'}"><input type="radio" name="dl-colour" value="${c}" ${(look.color || '') === c ? 'checked' : ''}><span class="vh">${c || 'Original colour'}</span></label>`).join('')}</div>
      <button class="ws-btn primary" data-dl="save-rodo">${busy === 'rodo' ? 'Saving…' : 'Save my Rodo'}</button>`;
  }

  function page(api) {
    A = api;
    const want = q().get('tab');
    if (want && TABS.some(t => t[0] === want)) tab = want;
    const needs = { scope: 'scope', data: 'data', reports: 'reports', downloads: 'downloads', inbox: 'inbox' }[tab];
    if (needs && !D[needs] && loadingTab !== tab) setTimeout(() => load(tab));
    if (!D.data && loadingTab !== 'data' && tab !== 'data') setTimeout(() => A.call('/api/ws/data').then(d => { D.data = d; A.draw(); }).catch(() => {}));
    const body = { scope: scopePage, data: dataPage, reports: reportsPage, downloads: downloadsPage, inbox: inboxPage, rodo: rodoPage }[tab]();
    return `<div class="dl">${tracker()}
      <div class="dl-seg" role="tablist">${TABS.map(([k, l]) => `<a href="#delivery?tab=${k}" role="tab" aria-selected="${tab === k}" class="${tab === k ? 'on' : ''}">${l}</a>`).join('')}</div>
      ${err ? `<p class="dl-err" role="alert">${esc(err)}</p>` : ''}${body}</div>`;
  }

  function after(main, api) {
    A = api;
    const on = (sel, fn) => main.querySelectorAll(sel).forEach(el => el.addEventListener('click', e => { e.preventDefault(); fn(el, e); }));
    on('[data-dl=approve]', () => act('approve', async () => { D.scope = await A.call('/api/ws/scope/approve', {}); A.toast(`Approved as version ${D.scope.version}.`); }));
    on('[data-dl=news-off]', () => act('news', async () => { await A.call('/api/ws/notices/settings', { news: false }); D.news = { off: true, items: [] }; }));
    on('[data-dl=setup]', el => act('setup', async () => { await A.call(`/api/ws/data/setup/${el.dataset.key}`, { mode: el.dataset.mode }); window.BLMade?.reset(); D.data = await A.call('/api/ws/data'); if (el.dataset.mode === 'import') imp = { key: el.dataset.key, entity: D.data.modules.find(m => m.key === el.dataset.key)?.entities[0]?.key }; }));
    on('[data-dl=connect]', el => {
      const system = prompt('Which system do you use for this today? (for example QuickBooks, Zoho, Shopify)'); // a native prompt keeps this short; the team follows up
      if (system) act('setup', async () => { await A.call(`/api/ws/data/setup/${el.dataset.key}`, { mode: 'integration', system }); window.BLMade?.reset(); D.data = await A.call('/api/ws/data'); A.toast('Sent to the team. We’ll tell you when the connection is ready.'); });
    });
    on('[data-dl=import]', el => { imp = { key: el.dataset.key, entity: D.data.modules.find(m => m.key === el.dataset.key)?.entities[0]?.key }; A.draw(); });
    on('[data-dl=close-import]', () => { imp = null; A.draw(); });
    main.querySelector('#dl-entity')?.addEventListener('change', e => { imp.entity = e.target.value; });
    main.querySelector('#dl-file')?.addEventListener('change', e => { imp.file = e.target.value; });
    main.querySelector('#dl-upload')?.addEventListener('change', e => { const f = e.target.files[0]; if (!f) return; act('upload', async () => {
      let file;
      try {
        if (/\.(csv|txt)$/i.test(f.name)) { const text = await f.text(); if (!text.trim()) throw new Error('That file looks empty.'); file = { name: f.name, kind: 'table', text }; }
        else { file = await A.readFile(f); if (file.cut) throw new Error('This Excel file is too large to read here. Save it as CSV and upload that.'); }
      } catch (x) { const r = await A.call('/api/ws/data/incident', { name: f.name, error: x.message }); imp.preview = { say: r.say }; return; }
      if (file.kind !== 'table') throw new Error('Only Excel or CSV files can be imported.');
      const saved = (await A.call('/api/ws/data/files', { name: file.name, kind: 'table', text: file.text })).file;
      D.data = await A.call('/api/ws/data'); imp.file = saved.id; A.toast(`${saved.name} saved as version ${saved.version}.`);
    }); });
    const preview = mapping => act('preview', async () => { if (!imp.file) throw new Error('Choose or upload a file first.'); imp.preview = await A.call('/api/ws/data/preview', { file: imp.file, app: imp.key, entity: imp.entity, ...(mapping && { mapping }) }); });
    on('[data-dl=preview]', () => preview());
    const mapNow = () => Object.fromEntries([...main.querySelectorAll('[data-map]')].filter(s => s.value !== '').map(s => [s.dataset.map, Number(s.value)]));
    on('[data-dl=remap]', () => preview(mapNow()));
    on('[data-dl=run-import]', () => act('run-import', async () => {
      const r = await A.call('/api/ws/data/import', { file: imp.file, app: imp.key, entity: imp.entity, mapping: mapNow(), ...(imp.preview?.sameFile && { again: true }) });
      imp = null; D.data = await A.call('/api/ws/data');
      A.toast(r.say || `Imported ${r.import?.counts.saved || 0} rows. Check the totals, then accept.`);
    }));
    on('[data-dl=accept]', el => act('accept', async () => {
      try { await A.call(`/api/ws/data/import/${el.dataset.id}/accept`, {}); }
      catch (x) { if (!/totals differ/i.test(x.message) || !confirm(`${x.message}\n\nAccept the difference?`)) throw x; await A.call(`/api/ws/data/import/${el.dataset.id}/accept`, { acceptDifferences: true }); }
      window.BLMade?.reset(); D.data = await A.call('/api/ws/data'); A.toast('Import accepted.');
    }));
    on('[data-dl=undo]', el => { if (confirm('Undo this import? Records it added are removed and records it changed go back, unless you changed them since.')) act('undo', async () => { const r = await A.call(`/api/ws/data/import/${el.dataset.id}/undo`, {}); window.BLMade?.reset(); D.data = await A.call('/api/ws/data'); A.toast(`Undone: ${r.removed} removed, ${r.restored} restored${r.manual.length ? `, ${r.manual.length} need a manual check` : ''}.`); }); });
    const ask = text => act('report', async () => {
      rep = rep && !rep.done ? rep : { conv: Math.random().toString(36).slice(2, 12).padEnd(8, '0'), messages: [] };
      rep.messages.push({ role: 'me', text });
      const r = await A.call('/api/ws/reports/ask', { conv: rep.conv, messages: rep.messages });
      rep.messages.push({ role: 'rodo', text: r.reply }); rep.done = r.done;
      if (r.done) D.reports = await A.call('/api/ws/reports');
    });
    main.querySelector('[data-dl-form=report]')?.addEventListener('submit', e => { e.preventDefault(); const t = main.querySelector('#dl-report-text').value.trim(); if (t) ask(t); });
    on('[data-dl=ask-agreed]', el => ask(el.dataset.text));
    on('[data-dl=new-report]', () => { rep = null; A.draw(); });
    on('[data-dl=del-report]', el => act('del', async () => { await A.call(`/api/ws/reports/${el.dataset.id}/delete`, {}); D.reports = await A.call('/api/ws/reports'); }));
    on('[data-dl=read-all]', () => act('read', async () => { await A.call('/api/ws/notices/read', {}); D.inbox = await A.call('/api/ws/notices'); }));
    main.querySelectorAll('[data-set]').forEach(el => el.addEventListener('change', () => act('set', async () => { const r = await A.call('/api/ws/notices/settings', { [el.dataset.set]: el.checked }); Object.assign(A.profile() || {}, r); A.toast('Saved.'); })));
    on('[data-dl=save-rodo]', () => act('rodo', async () => {
      const character = main.querySelector('[name=dl-rodo]:checked')?.value || null, color = main.querySelector('[name=dl-colour]:checked')?.value || null;
      const r = await A.call('/api/ws/rodo-look', { character, color });
      Object.assign(A.profile() || {}, r);
      try { localStorage.removeItem('rodo-theme'); } catch {}
      A.toast('Saved. Rodo changes when the page reloads.'); setTimeout(() => location.reload(), 900);
    }));
  }
  window.BLDelivery = { page, after, reset: () => { D = {}; imp = null; rep = null; tab = 'scope'; }, unread: async api => { try { return (await api.call('/api/ws/notices')).unread; } catch { return 0; } } };
})();
