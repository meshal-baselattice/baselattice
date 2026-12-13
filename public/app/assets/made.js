/* Modules made for this business (server/made.js). Loaded before workspace.js; the workspace calls
   window.BLMade with a small API. Everything the owner reads here (module and record names, intros, empty
   states, button text, field labels and help, status words, document templates) comes from Rodo's design
   on the server; this file only draws it. Every value is escaped; nothing from the design runs as code.
   Pilot 2.0: each module has a state the server decides (policy.js), never this page: Ready (on), Test mode
   (a preview with sample records kept apart), Review needed / With the team (nothing runs until approved).
   Routes: #made (the cards), #made?d=<module> (what it is, its checks, what it needs, its cost),
   #made?m=<module>&e=<entity> (records; a preview shows sample records only), ?r=<id> to open one, ?doc=<id> to print. */
(() => {
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ICON = {
    people: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8M4 21a8 8 0 0 1 16 0',
    doc: 'M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6',
    money: 'M3 7h18v10H3zM12 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5M6 10v4M18 10v4',
    calendar: 'M4 5h16v15H4zM4 10h16M8 3v4M16 3v4',
    note: 'M4 4h16v16H4zM8 8h8M8 12h8M8 16h5',
    shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM9 12l2 2 4-4',
    box: 'M21 8l-9-5-9 5 9 5zM3 8v8l9 5 9-5V8M12 13v8',
    chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
    clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M12 7v5l3 3',
    chat: 'M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z',
  };
  const svg = (name, size = 22) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ICON[name] || ICON.box}"/></svg>`;
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const days = (a, b) => Math.round((new Date(`${b}T00:00:00Z`) - new Date(`${a}T00:00:00Z`)) / 864e5);

  let A = null, V = null, loading = false, busy = '', err = '', change = '', editing = null, q = '', autoDesigned = false, confirmRetire = '';

  const query = () => new URLSearchParams((location.hash.split('?')[1]) || '');
  const PREVIEW = ['TEST_MODE', 'TESTING', 'AWAITING_CUSTOMER'];
  const modOf = key => V?.modules.find(x => x.key === key) || null;
  const usable = m => m && (m.status === 'ACTIVE' || PREVIEW.includes(m.status));
  /* A preview shows only its sample records; a live module only real ones. */
  const records = (app, entity) => { const sb = PREVIEW.includes(modOf(app)?.status); return (V?.records || []).filter(r => r.app === app && r.entity === entity && !!r.sandbox === sb); };
  const byId = id => (V?.records || []).find(r => r.id === id);
  const findEntity = ref => { const [m, e] = String(ref).split('.'); return modOf(m)?.spec.entities.find(x => x.key === e) || null; };
  const titleOf = (rec, entity) => { const v = rec?.values?.[entity?.title]; return v == null || v === '' ? '(no name)' : String(v); };
  const upsert = rec => { V.records = [...V.records.filter(r => r.id !== rec.id), rec]; };

  function show(f, v) {
    if (v == null || v === '') return '';
    if (f.type === 'money') return A.money(v);
    if (f.type === 'number') return Number(v).toLocaleString('en-GB');
    if (f.type === 'date') return A.date(v);
    if (f.type === 'yesno') return v ? 'Yes' : 'No';
    if (f.type === 'ref') { const r = byId(v); return r ? titleOf(r, findEntity(f.ref)) : ''; }
    return String(v);
  }
  /* period and due: the status words come from the design. */
  function status(rec, e) {
    const v = rec.values || {}, t = today();
    if (e.period && v[e.period.start] && v[e.period.end]) {
      if (v[e.period.end] < t) return [e.period.ended, 'muted'];
      if (v[e.period.start] > t) return null;
      const left = days(t, v[e.period.end]);
      return left <= e.period.soon_days ? [`${e.period.soon} · ${left === 0 ? 'today' : `${left} day${left === 1 ? '' : 's'}`}`, 'warn'] : [e.period.active, 'ok'];
    }
    if (e.due && v[e.due.field] && !(e.due.done && v[e.due.done]) && v[e.due.field] < t) return [`${e.due.label} · ${days(v[e.due.field], t)}d`, 'bad'];
    return null;
  }
  const chip = s => s ? `<span class="ws-chip ${s[1]}">${esc(s[0])}</span>` : '';

  async function load() {
    loading = true;
    try { V = await A.call('/api/ws/made'); err = ''; } catch (x) { if (!x.quiet) err = x.message; }
    finally { loading = false; A.draw(); }
  }
  async function act(kind, fn) {
    if (busy) return;
    busy = kind; err = ''; A.draw();
    try { await fn(); } catch (x) { if (!x.quiet) err = x.message; }
    finally { busy = ''; A.draw(); }
  }
  const errorRow = () => err ? `<p class="mf-err" role="alert">${esc(err)}</p>` : '';
  const post = (key, what, body = {}) => act(`${what}:${key}`, async () => { V = await A.call(`/api/ws/made/m/${encodeURIComponent(key)}/${what}`, body); });

  /* ---------- the state of a module, in the owner's words ---------- */
  const setupNeeded = m => (m.spec.needs || []).some(n => n.essential && V.registry?.capabilities.find(c => c.id === n.capability)?.availability === 'setup');
  function state(m) {
    switch (m.status) {
      case 'ACTIVE': return { word: 'Ready', tone: 'ok', line: m.purpose, action: 'Open module', href: `#made?m=${m.key}` };
      case 'TEST_MODE': case 'TESTING': case 'AWAITING_CUSTOMER': return { word: 'Test mode', tone: 'test', line: 'Try it with sample records first. Nothing here touches your real records.', action: 'Explore test mode', href: `#made?d=${m.key}` };
      case 'REVIEW_REQUIRED': return setupNeeded(m)
        ? { word: 'Setup needed', tone: 'warn', line: 'A connection has to be set up and approved before it can work.', action: 'View setup', href: `#made?d=${m.key}` }
        : { word: 'Review needed', tone: 'warn', line: 'It needs something the platform does not do yet, so the team reviews it first.', action: 'Explore review request', href: `#made?d=${m.key}` };
      case 'AWAITING_INTERNAL_REVIEW': return { word: 'With the team', tone: 'muted', line: 'The team is reviewing it. Nothing runs or costs anything meanwhile.', action: 'View request', href: `#made?d=${m.key}` };
      case 'APPROVED': return { word: 'Approved', tone: 'ok', line: 'The team approved it.', action: 'View details', href: `#made?d=${m.key}` };
      case 'BLOCKED': return { word: 'Not possible yet', tone: 'muted', line: 'The team could not take this on yet.', action: 'View details', href: `#made?d=${m.key}` };
      case 'DISABLED': return { word: 'Off', tone: 'muted', line: 'Switched off. Its records are kept.', action: 'View details', href: `#made?d=${m.key}` };
      default: return { word: m.status.toLowerCase().replace(/_/g, ' '), tone: 'muted', line: m.purpose, action: 'View details', href: `#made?d=${m.key}` };
    }
  }

  /* ---------- the Modules page: what is made for you ---------- */
  function launcher(api) {
    A = api;
    if (!V) { if (!loading) load(); return ''; }
    const on = V.modules.filter(m => m.status === 'ACTIVE').map(m => { const n = m.spec.entities.reduce((s, e) => s + records(m.key, e.key).length, 0); return `<a class="ws-mod-tile" href="#made?m=${esc(m.key)}"><span class="ws-mod-ic">${svg(m.icon)}</span><span class="ws-mod-txt"><strong>${esc(m.name)}</strong><small>${n ? `${n.toLocaleString('en-GB')} record${n === 1 ? '' : 's'}` : esc(m.purpose || 'Open')}</small></span></a>`; }).join('');
    const waiting = V.modules.filter(m => m.status !== 'ACTIVE' && m.status !== 'DISABLED').length;
    const note = waiting ? `<a class="mf-banner" href="#made">${A.avatar(30)}<span><b>${waiting} module${waiting === 1 ? '' : 's'} ${waiting === 1 ? 'is' : 'are'} not on yet.</b> See what ${waiting === 1 ? 'it needs' : 'they need'}.</span></a>` : '';
    if (!on && !note) return '';
    return `<section class="ws-mod-group mf-group"><p class="ws-mod-h">Made for you <a class="ws-link" href="#made">Manage</a></p>${note}${on ? `<div class="ws-mod-grid">${on}</div>` : ''}</section>`;
  }

  /* ---------- #made: the cards ---------- */
  function card(m) {
    const s = state(m);
    return `<article class="mf-card"><div class="mf-card-h"><span class="ws-mod-ic">${svg(m.icon)}</span><h3>${esc(m.name)}</h3><span class="mf-state ${s.tone}">${esc(s.word)}</span></div>
      <p>${esc(s.line)}</p>${m.next ? `<p class="mf-small">A new version is ready to look at.</p>` : ''}
      <a class="ws-btn ${m.status === 'ACTIVE' ? 'primary' : ''} mf-wide" href="${esc(s.href)}">${esc(s.action)}</a></article>`;
  }
  const TYPE_WORD = { text: 'text', longtext: 'long text', number: 'number', money: 'amount', date: 'date', email: 'email', phone: 'phone', url: 'link', select: 'choice', yesno: 'yes or no', ref: 'link' };
  const shape = m => m.spec.entities.map(e => `<div class="mf-ent"><b>${esc(e.plural)}</b><ul>${e.fields.map(f => `<li>${esc(f.label)}<small>${esc(TYPE_WORD[f.type] || f.type)}${f.type === 'ref' ? ` → ${esc(findEntity(f.ref)?.name || '')}` : ''}${f.type === 'select' ? `: ${esc(f.options.join(', '))}` : ''}</small></li>`).join('')}</ul>
    ${[e.period && `Shows ${esc(e.period.active.toLowerCase())}, ${esc(e.period.soon.toLowerCase())} and ${esc(e.period.ended.toLowerCase())}`, e.due && `Flags ${esc(e.due.label.toLowerCase())}`, e.document && `Prints a ${esc(e.document.name)} as PDF`].filter(Boolean).map(t => `<p class="mf-blk">${t}</p>`).join('')}</div>`).join('');

  function overview() {
    const mods = V.modules, cannot = V.cannot || [];
    return `<div class="mf">
      <div class="mf-intro">${A.avatar(40)}<div><h2>${mods.length ? 'Your workspace is taking shape' : 'Made for you'}</h2><p>${esc(mods.length ? (V.intro || 'Rodo designed these from your interview. The simple ones are ready; the rest show what they need first.') : 'Rodo designs your modules from the requirements you agreed in the interview.')}</p></div></div>
      ${mods.length ? `<div class="mf-cards">${mods.map(card).join('')}</div>` : ''}
      ${errorRow()}
      <form class="mf-change" id="mf-change"><label for="mf-text">${mods.length ? 'Need something else? Tell Rodo' : 'Anything Rodo should know first?'}</label>
        <textarea id="mf-text" rows="2" maxlength="600" placeholder="For example: add a KYC check to clients, or plan my Instagram posts">${esc(change)}</textarea>
        <button class="ws-btn${mods.length ? '' : ' primary'}" type="submit" ${busy ? 'disabled' : ''}>${busy === 'design' ? 'Rodo is working it out…' : mods.length ? 'Ask Rodo' : 'Design my modules'}</button>
        <p class="mf-small">Rodo checks what the platform can already do. What it can, he builds now; anything new waits for a preview or the team’s review. Nothing is bought or switched on behind your back.</p></form>
      ${cannot.length ? `<section class="mf-cannot"><h3>Not software</h3><p class="ws-small">Rodo’s modules cannot do these. Ask the team if you need them.</p><ul>${cannot.map(c => `<li><b>${esc(c.need)}</b><small>${esc(c.why)}</small></li>`).join('')}</ul></section>` : ''}
    </div>`;
  }

  /* ---------- #made?d=…: one module, its checks and what it needs ---------- */
  const CHECK_WORD = { schema: 'Module design prepared', smoke: 'Tested with sample records', conflict: 'Fits with your other modules', isolation: 'Kept inside your workspace', permissions: 'Only you can use and change it', cost: 'No extra cost', capabilities: 'Everything it needs is available' };
  const capName = id => V.registry?.capabilities.find(c => c.id === id)?.name || 'Something the platform does not do yet';
  function detail(m) {
    const s = state(m), d = m.decision || {}, live = m.status === 'ACTIVE';
    const checks = (d.checks || []).map(c => `<li class="${c.ok ? 'ok' : 'wait'}"><span aria-hidden="true">${c.ok ? '✓' : '◌'}</span><div><b>${esc(CHECK_WORD[c.id] || c.id)}</b>${c.ok ? '' : `<small>${esc(c.why)}</small>`}</div></li>`).join('');
    const essential = (m.spec.needs || []).filter(n => n.essential);
    const costOk = (d.checks || []).find(c => c.id === 'cost')?.ok;
    const features = m.features.map(f => `<li class="${f.active ? 'ok' : 'wait'}"><span aria-hidden="true">${f.active ? '✓' : '◌'}</span><div><b>${esc(f.what || capName(f.capability))}</b><small>${f.active ? 'Works now.' : `${esc(f.why)}${f.requested ? ' The team has your request.' : ''}`}</small></div>
      ${!f.active && !f.requested ? `<button type="button" class="ws-btn small" data-mf-feature="${esc(f.capability)}" ${busy ? 'disabled' : ''}>Ask the team</button>` : ''}</li>`).join('');
    const btn = (what, label, primary) => `<button type="button" class="ws-btn${primary ? ' primary' : ''}" data-mf-act="${what}" ${busy ? 'disabled' : ''}>${busy === `${what}:${m.key}` ? 'One moment…' : esc(label)}</button>`;
    const acts = {
      ACTIVE: [`<a class="ws-btn primary" href="#made?m=${esc(m.key)}">Open module</a>`, m.previous && btn('rollback', `Go back to version ${m.previous.version}`), m.next && m.next.decision?.level === 'instant' && btn('apply-update', `Use version ${m.next.version}`), btn('disable', 'Switch off')],
      TEST_MODE: [btn('sample', 'Try it with sample records', true), `<a class="ws-btn" href="#made?m=${esc(m.key)}">Open the preview</a>`],
      TESTING: [`<a class="ws-btn" href="#made?m=${esc(m.key)}">Open the preview</a>`, btn('approve', 'Approve and switch on', true)],
      AWAITING_CUSTOMER: [`<a class="ws-btn" href="#made?m=${esc(m.key)}">Open the preview</a>`, btn('approve', 'Approve and switch on', true)],
      REVIEW_REQUIRED: [btn('request', 'Send to the team for review', true)],
      APPROVED: [btn('activate', 'Switch on', true)],
      DISABLED: [btn('enable', 'Switch back on', true)],
    }[m.status] || [];
    const retire = confirmRetire === m.key
      ? `<span class="mf-confirm">Remove ${esc(m.name)}? Its records are kept. ${btn('retire', 'Remove')}<button type="button" class="ws-link" data-mf="keep">Keep it</button></span>`
      : `<button type="button" class="ws-link" data-mf-retire="${esc(m.key)}">Remove this module</button>`;
    return `<div class="mf mf-detail">
      <p><a class="ws-link" href="#made">← All modules</a></p>
      <div class="mf-card mf-card-big"><div class="mf-card-h"><span class="ws-mod-ic">${svg(m.icon)}</span><h3>${esc(m.name)}</h3><span class="mf-state ${s.tone}">${esc(s.word)}</span></div>
        <p>${esc(m.purpose)}</p>${m.why ? `<p class="mf-why">${A.avatar(22)}<span>${esc(m.why)}</span></p>` : ''}
        <ul class="mf-checks">${checks}${essential.map(n => { const c = V.registry?.capabilities.find(x => x.id === n.capability); const ok = c?.availability === 'approved'; return `<li class="${ok ? 'ok' : 'wait'}"><span aria-hidden="true">${ok ? '✓' : '◌'}</span><div><b>${esc(n.what || capName(n.capability))}</b><small>${esc(c ? `${c.name}: ${c.availability === 'approved' ? 'available' : c.availability === 'setup' ? 'a provider exists; connecting it and approving its use come first' : c.availability === 'discoverable' ? 'possible providers exist, none approved yet' : 'not available yet'}` : 'Not something the platform knows yet.')}</small></div></li>`; }).join('')}</ul>
        <div class="mf-cost"><b>Cost</b><span>${costOk ? 'Included. It uses only what your workspace already has.' : 'To be confirmed by the team before anything is switched on. Nothing is charged meanwhile.'}</span></div>
        ${live ? '' : `<p class="mf-note">${m.status === 'APPROVED' ? 'The team approved it. It switches on once what it needs is ready.' : 'The module is not active yet.'}</p>`}
        ${m.request ? `<p class="mf-small">Sent to the team on ${esc(A.date(String(m.request.at || '').slice(0, 10)))}.</p>` : ''}
        ${errorRow()}
        <div class="mf-acts">${acts.filter(Boolean).join('')}</div></div>
      ${features ? `<section class="mf-sec"><h3>Extra features</h3><p class="ws-small">These are separate. The module works without them.</p><ul class="mf-checks">${features}</ul></section>` : ''}
      ${m.next ? `<section class="mf-sec"><h3>Version ${m.next.version} is waiting</h3><p class="ws-small">${esc((m.next.decision?.reasons || []).join(' '))}</p></section>` : ''}
      <section class="mf-sec"><h3>What it keeps</h3>${shape(m)}</section>
      <section class="mf-sec"><h3>History</h3><ol class="mf-hist">${m.history.slice().reverse().map(h => `<li><small>${esc(A.date(String(h.at).slice(0, 10)))}</small> ${esc(h.note || h.to)}</li>`).join('')}</ol>
        <p class="mf-small">Version ${m.version} · decided by the platform’s rules${d.ai_suggested ? `; Rodo suggested level ${d.ai_suggested}` : ''}.</p></section>
      <p>${m.status === 'RETIRED' ? '' : retire}</p>
    </div>`;
  }

  /* ---------- #made?m=…: a module's records ---------- */
  function input(f, v) {
    const id = `mf-f-${esc(f.key)}`, req = f.required ? ' required' : '';
    const help = f.help ? `<small id="${id}-h">${esc(f.help)}</small>` : '';
    const desc = f.help ? ` aria-describedby="${id}-h"` : '';
    let el;
    if (f.type === 'longtext') el = `<textarea id="${id}" name="${esc(f.key)}" rows="4"${req}${desc}>${esc(v ?? '')}</textarea>`;
    else if (f.type === 'select') el = `<select id="${id}" name="${esc(f.key)}"${req}${desc}><option value="">Choose…</option>${f.options.map(o => `<option${o === v ? ' selected' : ''}>${esc(o)}</option>`).join('')}</select>`;
    else if (f.type === 'yesno') return `<label class="mf-check"><input type="checkbox" name="${esc(f.key)}"${v ? ' checked' : ''}${desc}><span>${esc(f.label)}</span>${help}</label>`;
    else if (f.type === 'ref') { const t = findEntity(f.ref), [m, e] = f.ref.split('.'); el = `<select id="${id}" name="${esc(f.key)}"${req}${desc}><option value="">Choose…</option>${records(m, e).map(r => `<option value="${esc(r.id)}"${r.id === v ? ' selected' : ''}>${esc(titleOf(r, t))}</option>`).join('')}</select>`; }
    else { const type = { number: 'number', money: 'number', date: 'date', email: 'email', phone: 'tel', url: 'url' }[f.type] || 'text'; el = `<input id="${id}" name="${esc(f.key)}" type="${type}"${f.type === 'money' ? ' step="0.01"' : f.type === 'number' ? ' step="any"' : ''} value="${esc(v ?? '')}"${req}${desc}>`; }
    return `<div class="mf-field"><label for="${id}">${esc(f.label)}${f.required ? '' : ' <span class="ws-small">(optional)</span>'}</label>${el}${help}</div>`;
  }
  function form(m, e) {
    const rec = editing === 'new' ? null : byId(editing);
    return `<form class="mf-form" id="mf-form"><h3>${rec ? esc(titleOf(rec, e)) : esc(e.add)}</h3>
      <div class="mf-fields">${e.fields.map(f => input(f, rec?.values?.[f.key])).join('')}</div>
      ${errorRow()}
      <div class="mf-acts"><button class="ws-btn primary" type="submit" ${busy ? 'disabled' : ''}>${busy === 'save' ? 'Saving…' : 'Save'}</button><button type="button" class="ws-btn ghost" data-mf="cancel">Cancel</button>
        ${rec && e.document ? `<a class="ws-btn ghost" href="#made?m=${esc(m.key)}&e=${esc(e.key)}&doc=${esc(rec.id)}">${esc(e.document.name)} as PDF</a>` : ''}
        ${rec ? `<button type="button" class="ws-link mf-del" data-mf-del="${esc(rec.id)}" ${busy ? 'disabled' : ''}>Delete</button>` : ''}</div></form>`;
  }
  function modulePage(m, e) {
    const list = records(m.key, e.key).filter(r => !q || Object.values(r.values || {}).some(v => String(v).toLowerCase().includes(q.toLowerCase())));
    const cols = e.fields.filter(f => f.list).slice(0, 5);
    const shown = cols.length ? cols : e.fields.slice(0, 3);
    const counts = e.period ? (() => { const all = records(m.key, e.key).map(r => status(r, e)?.[0] || ''); return `<div class="ws-tiles">${[e.period.active, e.period.soon, e.period.ended].map(w => `<div class="ws-tile"><span>${esc(w)}</span><strong>${all.filter(s => s.startsWith(w)).length}</strong></div>`).join('')}</div>`; })() : '';
    const tabs = m.entities.length > 1 ? `<div class="ws-seg" role="tablist">${m.entities.map(x => `<a href="#made?m=${esc(m.key)}&e=${esc(x.key)}" class="${x.key === e.key ? 'on' : ''}" role="tab" aria-selected="${x.key === e.key}">${esc(x.plural)}</a>`).join('')}</div>` : '';
    const rows = list.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
    const sum = modOf(m.key), preview = PREVIEW.includes(sum?.status);
    const banner = preview ? `<div class="mf-sandbox" role="note"><b>Test mode.</b> Records here are samples, kept apart from your real records, and removed when you switch the module on. <a class="ws-link" href="#made?d=${esc(m.key)}">Approve or change it</a></div>` : '';
    return `<div class="mf">${banner}${tabs}${e.intro ? `<p class="ws-lede">${esc(e.intro)}</p>` : ''}${counts}
      ${editing ? form(m, e) : ''}
      ${records(m.key, e.key).length ? `<div class="ws-tools"><label class="ws-filter-q"><span class="vh">Search</span><input type="search" id="mf-q" value="${esc(q)}" placeholder="Search ${esc(e.plural.toLowerCase())}"></label>${editing ? '' : `<button type="button" class="ws-btn primary" data-mf="new">${esc(e.add)}</button>`}</div>
        <div class="ws-table-wrap"><table class="ws-table ws-click"><thead><tr>${shown.map(f => `<th>${esc(f.label)}</th>`).join('')}${e.period || e.due ? '<th></th>' : ''}</tr></thead><tbody>${rows.map(r => `<tr data-mf-edit="${esc(r.id)}" tabindex="0">${shown.map(f => `<td>${esc(show(f, r.values?.[f.key]))}</td>`).join('')}${e.period || e.due ? `<td>${chip(status(r, e))}</td>` : ''}</tr>`).join('') || `<tr><td colspan="${shown.length + 1}">Nothing matches your search.</td></tr>`}</tbody></table></div>`
        : editing ? '' : `<div class="ws-empty"><p>${esc(e.empty || `No ${e.plural.toLowerCase()} yet.`)}</p><div class="ws-row"><button type="button" class="ws-btn primary" data-mf="new">${esc(e.add)}</button></div></div>`}
      <p class="mf-foot"><a class="ws-link" href="#made?d=${esc(m.key)}">About this module</a> · <a class="ws-link" href="#made">Ask Rodo to change it</a></p></div>`;
  }

  /* ---------- a document: the template filled in, with the logo; the browser saves it as PDF ---------- */
  function fill(template, rec, e) {
    const prof = A.profile() || {};
    const value = path => {
      if (path === 'business') return prof.companyName || '';
      if (path === 'today') return A.date(today(), true);
      const [a, b] = path.split('.'), f = e.fields.find(x => x.key === a);
      if (!f) return '';
      if (b && f.type === 'ref') { const linked = byId(rec.values?.[a]), le = findEntity(f.ref), lf = le?.fields.find(x => x.key === b); return linked && lf ? show(lf, linked.values?.[b]) : ''; }
      return f.type === 'date' ? (rec.values?.[a] ? A.date(rec.values[a], true) : '') : show(f, rec.values?.[a]);
    };
    const sub = line => esc(line).replace(/\{\{\s*([a-z0-9_]+(?:\.[a-z0-9_]+)?)\s*\}\}/g, (_, p) => esc(value(p)) || '<span class="mf-blank">________</span>');
    return template.split(/\n{2,}/).map(block => {
      const t = block.trim();
      if (t.startsWith('# ')) return `<h1>${sub(t.slice(2))}</h1>`;
      if (t.startsWith('## ')) return `<h2>${sub(t.slice(3))}</h2>`;
      return `<p>${t.split('\n').map(sub).join('<br>')}</p>`;
    }).join('');
  }
  function docView(m, e, rec) {
    const prof = A.profile() || {};
    const logo = /^data:image\/(png|jpeg|webp);base64,/.test(prof.logo || '') ? `<img src="${esc(prof.logo)}" alt="">` : `<b>${esc(prof.companyName || '')}</b>`;
    return `<div class="mf-doc-bar"><a class="ws-btn ghost" href="#made?m=${esc(m.key)}&e=${esc(e.key)}">Back</a><button type="button" class="ws-btn primary" data-mf="print">Save as PDF</button><span class="ws-small">Choose “Save as PDF” as the printer.</span></div>
      <article class="mf-doc" id="mf-doc"><header>${logo}<span>${esc(e.document.name)}</span></header>${fill(e.document.template, rec, e)}</article>`;
  }

  /* ---------- the page ---------- */
  function page(api) {
    A = api;
    if (!V) { if (!loading && !err) load(); return err ? `<p class="mf-err">${esc(err)}</p>` : '<p class="ws-muted">Opening…</p>'; }
    const p = query(), sum = modOf(p.get('m')), m = usable(sum) ? sum.spec : null;
    // From the interview's "Build my modules": Rodo starts designing straight away, once.
    if (!m && p.get('design') === '1' && !V.modules.length && !busy && !autoDesigned) {
      autoDesigned = true;
      setTimeout(() => act('design', async () => { V = await A.call('/api/ws/made/design', {}); }), 0);
    }
    const d = modOf(p.get('d'));
    if (d) return detail(d);
    if (!m) return busy === 'design' && !V.modules.length ? `<div class="mf"><div class="mf-intro">${A.avatar(40)}<div><h2>Rodo is designing your modules…</h2><p>He checks each one against what the platform can do. This takes a few seconds.</p></div></div></div>` : overview();
    const e = m.entities.find(x => x.key === p.get('e')) || m.entities[0];
    const doc = p.get('doc') && byId(p.get('doc'));
    if (doc && e.document && doc.entity === e.key) return docView(m, e, doc);
    const open = p.get('r');
    if (open && byId(open) && editing !== open && !busy) editing = open;
    return modulePage(m, e);
  }
  const title = () => { const p = query(), m = modOf(p.get('m')) || modOf(p.get('d')); return m ? m.name : 'Made for you'; };

  function after(main, api) {
    A = api;
    const on = (sel, fn) => main.querySelectorAll(sel).forEach(el => el.addEventListener('click', fn));
    const key = () => query().get('d');
    on('[data-mf-act]', e => { const what = e.currentTarget.dataset.mfAct; confirmRetire = ''; post(key(), what).then(() => { if (!err && what === 'retire') location.hash = '#made'; }); });
    on('[data-mf-feature]', e => post(key(), 'request', { capability: e.currentTarget.dataset.mfFeature }));
    on('[data-mf-retire]', e => { confirmRetire = e.currentTarget.dataset.mfRetire; A.draw(); });
    on('[data-mf=keep]', () => { confirmRetire = ''; A.draw(); });
    on('[data-mf=new]', () => { editing = 'new'; err = ''; A.draw(); main.querySelector('#mf-form input, #mf-form select, #mf-form textarea')?.focus(); });
    on('[data-mf=cancel]', () => { editing = null; err = ''; A.draw(); });
    on('[data-mf=print]', () => window.print());
    on('[data-mf-edit]', e => { editing = e.currentTarget.dataset.mfEdit; err = ''; A.draw(); main.querySelector('#mf-form')?.scrollIntoView({ block: 'start' }); });
    main.querySelectorAll('[data-mf-edit]').forEach(tr => tr.addEventListener('keydown', e => { if (e.key === 'Enter') tr.click(); }));
    on('[data-mf-del]', e => {
      const rec = byId(e.currentTarget.dataset.mfDel);
      if (!rec) return;
      act('delete', async () => { await A.call(`/api/ws/made/r/${encodeURIComponent(rec.id)}/delete`, { revision: rec.revision }); V.records = V.records.filter(r => r.id !== rec.id); editing = null; A.toast('Deleted.'); });
    });
    const qEl = main.querySelector('#mf-q');
    qEl?.addEventListener('input', () => { q = qEl.value; const at = qEl.selectionStart; A.draw(); const n = document.querySelector('#mf-q'); n?.focus(); n?.setSelectionRange(at, at); });
    const change = main.querySelector('#mf-change');
    change?.addEventListener('submit', ev => {
      ev.preventDefault();
      const text = main.querySelector('#mf-text').value.trim();
      act('design', async () => { V = await A.call('/api/ws/made/design', { change: text }); setChange(''); });
    });
    main.querySelector('#mf-text')?.addEventListener('input', ev => setChange(ev.target.value));
    const formEl = main.querySelector('#mf-form');
    formEl?.addEventListener('submit', ev => {
      ev.preventDefault();
      const p = query(), m = modOf(p.get('m'))?.spec, en = m && (m.entities.find(x => x.key === p.get('e')) || m.entities[0]);
      if (!en) return;
      const values = {};
      for (const f of en.fields) {
        const el = formEl.elements[f.key];
        if (!el) continue;
        values[f.key] = f.type === 'yesno' ? el.checked : f.type === 'number' || f.type === 'money' ? (el.value === '' ? null : Number(el.value)) : el.value.trim() || null;
      }
      const rec = editing === 'new' ? null : byId(editing);
      act('save', async () => {
        const out = rec ? await A.call(`/api/ws/made/r/${encodeURIComponent(rec.id)}`, { values, revision: rec.revision }) : await A.call('/api/ws/made/r', { app: m.key, entity: en.key, values });
        upsert(out.record); editing = null; A.toast('Saved.');
      });
    });
  }
  const setChange = v => { change = v; };

  window.BLMade = { page, after, launcher, title, reset: () => { V = null; editing = null; q = ''; err = ''; confirmRetire = ''; } };
})();
