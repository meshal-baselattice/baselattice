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

  let A = null, V = null, loading = false, busy = '', err = '', change = '', editing = null, q = '', autoDesigned = false, confirmRetire = '', designStart = 0, designAsk = '', ticker = null, poll = null, ask = null;

  const query = () => new URLSearchParams((location.hash.split('?')[1]) || '');
  const PREVIEW = ['TEST_MODE', 'TESTING', 'AWAITING_CUSTOMER'];
  /* Rodo designs in the background; the page follows the job the server keeps. */
  const designing = () => busy === 'design' || V?.job?.status === 'running';
  /* What Rodo built in his last finished design comes first, so the owner sees what they asked for (same as the iPhone app). */
  const newestFirst = ms => { const fresh = V?.job?.status === 'done' ? V.job.placed || [] : []; return [...ms].sort((a, b) => fresh.includes(b.key) - fresh.includes(a.key)); };
  const jobFailed = () => V?.job?.status === 'failed' && Date.now() - Date.parse(V.job.started_at) < 15 * 60e3 ? V.job.error : '';
  function follow() {
    const j = V?.job;
    if (j?.status === 'running') { designStart = Date.parse(j.started_at) || designStart; designAsk = j.change || ''; if (!poll) poll = setTimeout(() => { poll = null; if (/^#(made|modules)/.test(location.hash)) load(); }, 3000); }
  }
  const modOf = key => V?.modules.find(x => x.key === key) || null;
  const usable = m => m && (m.status === 'ACTIVE' || PREVIEW.includes(m.status));
  /* Switched on and waiting only for its data choice (start fresh or import): a new, empty module. */
  const startsEmpty = m => m?.status === 'ACTIVE' && m.gate?.length === 1 && m.data?.status === 'needed';
  /* A preview shows only its sample records; a live module only real ones. */
  const records = (app, entity) => { const sb = PREVIEW.includes(modOf(app)?.status); return (V?.records || []).filter(r => r.app === app && r.entity === entity && !!r.sandbox === sb && !r.locked); };
  const byId = id => (V?.records || []).find(r => r.id === id);
  const findEntity = ref => { const [m, e] = String(ref).split('.'); return modOf(m)?.spec.entities.find(x => x.key === e) || null; };
  const titleOf = (rec, entity) => { const v = rec?.values?.[entity?.title]; return v == null || v === '' ? '(no name)' : String(v); };
  const upsert = rec => { V.records = [...V.records.filter(r => r.id !== rec.id), rec]; };

  /* A money field's currency: fixed by its label (currency_code), or the record's own currency choice (currency_field). */
  const curOf = (f, rec) => f.currency_code || (f.currency_field && /^[A-Z]{3}$/.test(rec?.values?.[f.currency_field] || '') ? rec.values[f.currency_field] : undefined);
  function show(f, v, rec) {
    if (v == null || v === '') return '';
    if (f.type === 'money') return A.money(v, curOf(f, rec));
    if (f.type === 'number') return Number(v).toLocaleString('en-GB');
    if (f.type === 'date') return A.date(v);
    if (f.type === 'yesno') return v ? 'Yes' : 'No';
    if (f.type === 'image') return 'Photo';
    if (f.type === 'file') return v?.name || 'Document';
    if (f.type === 'lines') return Array.isArray(v) ? `${v.length} ${v.length === 1 ? 'item' : 'items'}` : '';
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
    try { V = await A.call('/api/ws/made'); err = ''; follow(); } catch (x) { if (!x.quiet) err = x.message; }
    finally { loading = false; A.draw(); }
  }
  async function act(kind, fn) {
    if (busy) return;
    busy = kind; err = ''; A.draw();
    try { await fn(); } catch (x) { if (!x.quiet) err = x.message; }
    finally { busy = ''; A.draw(); }
  }
  const errorRow = () => (err || jobFailed()) ? `<p class="mf-err" role="alert">${esc(err || jobFailed())}</p>` : '';
  const post = (key, what, body = {}) => act(`${what}:${key}`, async () => { V = await A.call(`/api/ws/made/m/${encodeURIComponent(key)}/${what}`, body); });

  /* ---------- the state of a module, in the owner's words ---------- */
  const setupNeeded = m => (m.spec.needs || []).some(n => n.essential && V.registry?.capabilities.find(c => c.id === n.capability)?.availability === 'setup');
  function state(m) {
    switch (m.status) {
      // New and empty (only its data choice open): adding the first record starts it fresh, as in the iPhone app.
      case 'ACTIVE': if (startsEmpty(m)) return { word: 'New', tone: 'ok', line: m.purpose, action: 'Open module', href: `#made?m=${m.key}` };
        if (m.gate?.length) return { word: 'Data setup needed', tone: 'warn', line: m.gate[0], action: 'Set up its data', href: '#delivery?tab=data' };
        return { word: 'Ready', tone: 'ok', line: m.purpose, action: 'Open module', href: `#made?m=${m.key}` };
      case 'TESTING': return { word: 'Testing', tone: 'testing', line: 'You are trying it with sample records. Approve it when it works for you.', action: 'Continue testing', href: `#made?d=${m.key}` };
      case 'TEST_MODE': case 'AWAITING_CUSTOMER': return { word: 'Test mode', tone: 'test', line: 'Try it with sample records first. Nothing here touches your real records.', action: 'Explore test mode', href: `#made?d=${m.key}` };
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


  /* ---------- while Rodo designs: he talks you through his real steps, in chat ---------- */
  const face = size => (window.Voice?.avatar ? Voice.avatar(size, 'thinking') : A.avatar(size));
  function talk() {
    const items = V?.agreed || [];
    const n = V?.agreedCount ?? items.length; // the server sends at most 30 titles, and the full count
    return [
      [0, designAsk ? `Got it: “${designAsk}”. Let me work out the best way to do that.` : `I’m reading the ${n || ''} thing${n === 1 ? '' : 's'} we agreed in the interview.`.replace('  ', ' '), true],
      [4, 'Now I’m working out which modules you need and what each one should keep.'],
      [10, 'I’m checking every need against what the platform can already do, so I never promise something that doesn’t work.'],
      [18, 'Writing the lists, fields, dates and documents in your words.'],
      [30, 'Last step: the platform’s rules check risk and cost. Simple modules switch on straight away; anything new waits for a try or the team.'],
    ];
  }
  function loaderView() {
    const items = designAsk ? [] : (V?.agreed || []);
    return `<section class="mf-talk" aria-live="polite" aria-busy="true">
      <div class="mf-talk-head">${face(44)}<div><b>Rodo</b><small id="mf-talk-state">${designAsk ? 'Working on your request' : 'Designing your modules'}</small></div></div>
      <div class="mf-load-bar" role="progressbar" aria-label="Progress" aria-valuemin="0" aria-valuemax="100"><span id="mf-load-fill"></span></div>
      <div class="mf-talk-log">
        ${designAsk ? `<p class="mf-bub me">${esc(designAsk)}</p>` : ''}
        ${talk().map(([at, text, reading], i) => `<div class="mf-bub-row" data-at="${at}" hidden><p class="mf-bub">${esc(text)}${reading && items.length ? `<span class="mf-read"><small>Reading now</small><b id="mf-load-item">${esc(items[0])}</b></span>` : ''}</p></div>`).join('')}
        <div class="mf-bub-row"><p class="mf-bub mf-typing" aria-label="Rodo is typing"><i></i><i></i><i></i></p></div>
      </div>
      <p class="mf-small">Usually 20 to 40 seconds. You can leave this page; the result is saved.</p></section>`;
  }
  /* Moves the chat without redrawing the page (so focus and scroll stay put). */
  function tickLoader() {
    const root = document.querySelector('.mf-talk');
    if (!root || !designing()) { clearInterval(ticker); ticker = null; return; }
    const sec = (Date.now() - designStart) / 1000;
    root.querySelectorAll('[data-at]').forEach(row => { const show = sec >= +row.dataset.at; if (row.hidden === show) row.hidden = !show; });
    // Eases towards 95% and waits there; never claims to be finished before Rodo answers.
    const pct = Math.min(95, 95 * (1 - Math.exp(-sec / 22)));
    const fill = root.querySelector('#mf-load-fill'); if (fill) fill.style.width = `${pct.toFixed(1)}%`;
    root.querySelector('[role=progressbar]')?.setAttribute('aria-valuenow', String(Math.round(pct)));
    const items = V?.agreed || [], item = root.querySelector('#mf-load-item');
    if (item && items.length) { const t = items[Math.floor(sec / 2.2) % items.length]; if (item.textContent !== t) item.textContent = t; }
  }
  /* What Rodo says once the design is in: counted from the states the server decided, never from the AI. */
  function summaryLine() {
    const ms = V.modules, ready = ms.filter(m => m.status === 'ACTIVE').length, test = ms.filter(m => PREVIEW.includes(m.status)).length;
    const review = ms.filter(m => ['REVIEW_REQUIRED', 'AWAITING_INTERNAL_REVIEW', 'APPROVED'].includes(m.status)).length;
    const held = ms.filter(m => m.status === 'ACTIVE' && m.features.some(f => !f.active)).length;
    const parts = [ready && `${ready} ${ready === 1 ? 'is' : 'are'} ready to use now`, test && `${test} ${test === 1 ? 'is' : 'are'} ready to try with sample records first`, review && `${review} need${review === 1 ? 's' : ''} the team’s review before ${review === 1 ? 'it' : 'they'} can work`].filter(Boolean);
    return parts.length ? `${parts.join(', ').replace(/, ([^,]*)$/, ' and $1')}.${held ? ` ${held === 1 ? 'One has' : `${held} have`} an extra that waits for the team; the rest of ${held === 1 ? 'it' : 'them'} works.` : ''} Nothing has been bought or charged.` : '';
  }
  /* Step 3 of 3: only after the business onboarding and the feature interview. */
  function lockedView() {
    const iv = V.steps?.interview || 'new';
    const two = iv === 'review' ? 'Check what Rodo noted and agree it' : iv === 'new' ? 'Start the interview' : 'Carry on the interview';
    return `<div class="mf"><section class="mf-talk">
      <div class="mf-talk-head">${A.avatar(44)}<div><b>Rodo</b><small>Made for you</small></div></div>
      <div class="mf-talk-log"><p class="mf-bub">I design your modules once I understand what your business needs. That comes from our interview, so let’s finish that first.</p></div>
      <ol class="mf-steps">
        <li class="done"><span aria-hidden="true">✓</span><div><b>Your business</b><small>Onboarding done.</small></div></li>
        <li class="now"><span aria-hidden="true">2</span><div><b>What you need</b><small>${iv === 'review' ? 'Rodo has noted your needs. Check and agree them.' : 'Rodo interviews you about how you work.'}</small></div><a class="ws-btn primary" href="#interview">${esc(two)}</a></li>
        <li><span aria-hidden="true">3</span><div><b>Made for you</b><small>Rodo builds your modules from what you agreed.</small></div></li>
      </ol></section></div>`;
  }
  const design = body => { designStart = Date.now(); designAsk = body.change || ''; return act('design', async () => { V = await A.call('/api/ws/made/design', body); follow(); }); };


  /* ---------- #made?ask=<key>&l=<label>: ask the team for a feature that is not set up ---------- */
  function askView(key, label) {
    if (!ask || ask.key !== key) {
      ask = { key, label, conv: Math.random().toString(36).slice(2, 12).padEnd(8, '0'), msgs: [], done: false, note: null };
      setTimeout(() => askSend(''), 0);
    }
    const prior = V?.asked?.[key];
    return `<div class="mf"><p><a class="ws-link" href="#modules">← Modules</a></p><section class="mf-talk">
      <div class="mf-talk-head">${A.avatar(44)}<div><b>Rodo</b><small>${esc(label)} · not set up yet</small></div></div>
      ${prior && !ask.note ? `<p class="mf-small">You already asked for this (“${esc(prior.title)}”). Anything new is added as another note.</p>` : ''}
      <div class="mf-talk-log" id="mf-ask-log">${ask.msgs.map(m => `<div class="mf-bub-row"><p class="mf-bub${m.role === 'me' ? ' me' : ''}">${esc(m.text)}</p></div>`).join('')}
        ${busy === 'ask' ? '<div class="mf-bub-row"><p class="mf-bub mf-typing" aria-label="Rodo is typing"><i></i><i></i><i></i></p></div>' : ''}</div>
      ${ask.note ? `<div class="mf-note-card"><small>Noted for the team</small><b>${esc(ask.note.title)}</b><p>${esc(ask.note.details.split('\n\n')[0])}</p><p class="mf-small">Nothing is switched on or charged. The team will look at it and you’ll see the answer in <a class="ws-link" href="#setup">Setup &amp; requests</a>.</p></div>`
        : `<form class="mf-ask" id="mf-ask"><label class="vh" for="mf-ask-text">Your answer</label><textarea id="mf-ask-text" rows="2" maxlength="600" placeholder="Type your answer" ${busy ? 'disabled' : ''}></textarea><button class="ws-btn primary" type="submit" ${busy || !ask.msgs.length ? 'disabled' : ''}>Send</button></form>`}
      ${errorRow()}</section></div>`;
  }
  function askSend(text) {
    if (!ask || ask.done) return;
    if (text) ask.msgs.push({ role: 'me', text });
    const cur = ask;
    act('ask', async () => {
      const out = await A.call('/api/ws/made/ask', { key: cur.key, label: cur.label, conv: cur.conv, messages: cur.msgs });
      if (ask !== cur) return;
      cur.msgs.push({ role: 'rodo', text: out.reply });
      if (out.done) { cur.done = true; cur.note = out.note; V = null; load(); }
    }).then(() => { document.querySelector('#mf-ask-text')?.focus(); const log = document.querySelector('#mf-ask-log'); if (log) log.scrollTop = log.scrollHeight; });
  }
  /* For the Modules page: has the owner already asked for this one? */
  const asked = (api, key) => { A = api; if (!V && !loading) load(); return V?.asked?.[key] || null; };

  /* ---------- the Modules page: what is made for you ---------- */
  function launcher(api) {
    A = api;
    if (!V) { if (!loading) load(); return ''; }
    const on = newestFirst(V.modules.filter(m => m.status === 'ACTIVE')).map(m => {
      const n = m.spec.entities.reduce((s, e) => s + records(m.key, e.key).length, 0);
      const lists = m.spec.entities.map(e => e.plural).join(' · ');
      if (m.gate?.length && !startsEmpty(m)) return `<a class="mf-tile mf-off" href="#delivery?tab=data" aria-label="${esc(m.name)}: data setup needed"><span class="ws-mod-ic">${svg(m.icon)}</span><span class="mf-tile-txt"><strong>${esc(m.name)}</strong><span class="mf-tile-p">${esc(m.gate[0])}</span><small>Set up its data first</small></span></a>`;
      return `<a class="mf-tile" href="#made?m=${esc(m.key)}" title="${esc(m.purpose)}"><span class="ws-mod-ic">${svg(m.icon)}</span><span class="mf-tile-txt"><strong>${esc(m.name)}</strong><span class="mf-tile-p">${esc(m.purpose)}</span><small>${n ? `${n.toLocaleString('en-GB')} record${n === 1 ? '' : 's'}` : 'No records yet'}${m.spec.entities.length > 1 ? ` · ${esc(lists)}` : ''}</small></span></a>`;
    }).join('');
    const waiting = V.modules.filter(m => m.status !== 'ACTIVE' && m.status !== 'DISABLED').length;
    const note = waiting ? `<a class="mf-banner" href="#made">${A.avatar(30)}<span><b>${waiting} module${waiting === 1 ? '' : 's'} ${waiting === 1 ? 'is' : 'are'} not on yet.</b> See what ${waiting === 1 ? 'it needs' : 'they need'}.</span></a>` : '';
    if (!on && !note) return '';
    return `<section class="ws-mod-group mf-group"><div class="mf-group-h"><p class="ws-mod-h">Made for you</p><a class="ws-link" href="#made">Manage modules</a></div>${note}${on ? `<div class="mf-tiles">${on}</div>` : ''}</section>`;
  }

  /* ---------- #made: the cards ---------- */
  function card(m) {
    const s = state(m);
    return `<article class="mf-card"><div class="mf-card-h"><span class="ws-mod-ic">${svg(m.icon)}</span><h3>${esc(m.name)}</h3><span class="mf-state ${s.tone}">${esc(s.word)}</span></div>
      <p>${esc(s.line)}</p>${m.status === 'ACTIVE' && m.features.some(f => !f.active) ? `<p class="mf-small">${m.features.filter(f => !f.active).length === 1 ? 'One extra waits' : 'Some extras wait'} for the team. The rest works now.</p>` : ''}${m.next ? `<p class="mf-small">A new version is ready to look at.</p>` : ''}
      <a class="ws-btn ${m.status === 'ACTIVE' ? 'primary' : ''} mf-wide" href="${esc(s.href)}">${esc(s.action)}</a></article>`;
  }
  const TYPE_WORD = { text: 'text', longtext: 'long text', number: 'number', money: 'amount', date: 'date', email: 'email', phone: 'phone', url: 'link', select: 'choice', yesno: 'yes or no', ref: 'link' };
  const shape = m => m.spec.entities.map(e => `<div class="mf-ent"><b>${esc(e.plural)}</b><ul>${e.fields.map(f => `<li>${esc(f.label)}<small>${esc(TYPE_WORD[f.type] || f.type)}${f.type === 'ref' ? ` → ${esc(findEntity(f.ref)?.name || '')}` : ''}${f.type === 'select' ? `: ${esc(f.options.join(', '))}` : ''}</small></li>`).join('')}</ul>
    ${[e.period && `Shows ${esc(e.period.active.toLowerCase())}, ${esc(e.period.soon.toLowerCase())} and ${esc(e.period.ended.toLowerCase())}`, e.due && `Flags ${esc(e.due.label.toLowerCase())}`, e.document && `Prints a ${esc(e.document.name)} as PDF`].filter(Boolean).map(t => `<p class="mf-blk">${t}</p>`).join('')}</div>`).join('');

  function overview() {
    const mods = newestFirst(V.modules), cannot = V.cannot || [];
    if (!mods.length && !V.steps?.agreed && !designing()) return lockedView();
    const said = mods.length ? [V.intro, summaryLine()].filter(Boolean).join(' ') : 'I’m ready to design your modules from what we agreed in the interview.';
    return `<div class="mf">
      <div class="mf-intro">${A.avatar(40)}<div><h2>${mods.length ? 'Your workspace is taking shape' : 'Made for you'}</h2><p class="mf-bub">${esc(said)}</p></div></div>
      ${designing() ? loaderView() : ''}
      ${mods.length ? `<div class="mf-cards">${mods.map(card).join('')}</div>` : ''}
      ${errorRow()}
      <form class="mf-change" id="mf-change"><label for="mf-text">${mods.length ? 'Need something else? Tell Rodo' : 'Anything Rodo should know first?'}</label>
        <textarea id="mf-text" rows="2" maxlength="600" placeholder="For example: add a KYC check to clients, or plan my Instagram posts">${esc(change)}</textarea>
        <button class="ws-btn${mods.length ? '' : ' primary'}" type="submit" ${busy || designing() ? 'disabled' : ''}>${designing() ? 'Rodo is working it out…' : mods.length ? 'Ask Rodo' : 'Design my modules'}</button>
        <p class="mf-small">Rodo checks what the platform can already do. What it can, he builds now; anything new waits for a preview or the team’s review. Nothing is bought or switched on behind your back.</p></form>
      ${cannot.length ? `<section class="mf-cannot"><h3>Not software</h3><p class="ws-small">Rodo’s modules cannot do these. Ask the team if you need them.</p><ul>${cannot.map(c => `<li><b>${esc(c.need)}</b><small>${esc(c.why)}</small></li>`).join('')}</ul></section>` : ''}
    </div>`;
  }

  /* ---------- #made?d=…: one module, its checks and what it needs ---------- */
  const CHECK_WORD = { schema: 'Module design prepared', smoke: 'Tested with sample records', conflict: 'Fits with your other modules', isolation: 'Kept inside your workspace', permissions: 'Only you can use and change it', cost: 'No extra cost', capabilities: 'Everything it needs is available' };
  const capName = id => V.registry?.capabilities.find(c => c.id === id)?.name || 'Something the platform does not do yet';
  /* A new version of a live module: what changes, and the step its level needs (instant, preview, team review). */
  function nextView(m, btn) {
    const n = m.next, lvl = n.level, changes = n.changes || [];
    const what = changes.length ? `<ul class="mf-checks">${changes.map(c => `<li class="ok"><span aria-hidden="true">•</span><div><b>${esc(c)}</b></div></li>`).join('')}</ul>` : '<p class="ws-small">No visible change to lists or fields.</p>';
    const step = n.status === 'APPROVED' ? { word: 'Approved by the team', tone: 'ok', line: 'The team approved this change. Switch it on when you are ready.', acts: [btn('apply-update', `Switch on version ${n.version}`, true)] }
      : n.status === 'AWAITING_INTERNAL_REVIEW' ? { word: 'With the team', tone: 'muted', line: `The team is reviewing this change${n.request?.at ? ` (sent ${esc(A.date(String(n.request.at).slice(0, 10)))})` : ''}. The current version keeps working.`, acts: [] }
      : n.status === 'BLOCKED' ? { word: 'Not possible yet', tone: 'muted', line: 'The team could not take this change on yet. The current version keeps working.', acts: [] }
      : lvl === 'instant' ? { word: 'Ready', tone: 'ok', line: 'Every check passed. You can use it now and go back if needed.', acts: [btn('apply-update', `Use version ${n.version}`, true)] }
      : lvl === 'test' ? { word: 'Preview needed', tone: 'test', line: 'Look at what changes below. Approve it to switch it on; until then the current version keeps working.', acts: [btn('approve-update', `Approve version ${n.version}`, true)] }
      : { word: 'Team review needed', tone: 'warn', line: `It needs something the platform does not do yet: ${esc((n.decision?.reasons || []).join(' '))}`, acts: [btn('request-update', 'Send to the team', true)] };
    return `<section class="mf-sec mf-next" aria-label="Version ${n.version} waiting"><div class="mf-card-h"><h3>Version ${n.version}: your change</h3><span class="mf-state ${step.tone}">${esc(step.word)}</span></div>
      <p class="ws-small">${step.line}</p>${what}
      <div class="mf-acts">${step.acts.join('')}${n.status === 'AWAITING_INTERNAL_REVIEW' ? '' : btn('discard-update', 'Discard this change')}</div></section>`;
  }
  /* ---------- the daily Rodo run of a module (SPEC 10a): the team switches it on, the owner sets it ---------- */
  let runPoll = null;
  const money = v => `US$${Number(v || 0).toFixed(2)}`;
  const hourWord = h => `${String(h).padStart(2, '0')}:00`;
  function watchRun() {
    clearTimeout(runPoll); runPoll = null;
    if (!V?.modules.some(m => m.run?.job)) return;
    runPoll = setTimeout(async () => { try { V = await A.call('/api/ws/made'); } catch { /* the next draw shows the error */ } A.draw(); watchRun(); }, 5000);
  }
  function runPanel(m) {
    const r = m.run;
    if (!r) return '';
    // A new module that only waits for its data choice can run: Run now starts it fresh first, as in the iPhone app.
    const live = m.status === 'ACTIVE' && (!m.gate?.length || startsEmpty(m));
    const head = `<div class="mf-card-h"><h3>Daily Rodo run</h3><span class="mf-state ${r.granted && r.on ? 'ok' : 'muted'}">${r.granted ? (r.on ? 'On' : 'Off') : r.requested ? 'With the team' : 'Not on yet'}</span></div>`;
    const about = `<p class="ws-small">${esc(r.what)}. Every day Rodo adds new records for you to check. Nothing is posted or sent: you decide what happens with them.</p>`;
    if (!r.granted) {
      const reply = r.request?.status === 'declined' ? `<p class="mf-small">The team could not switch it on yet${r.request.reply ? `: ${esc(r.request.reply)}` : '.'}</p>` : '';
      return `<section class="mf-sec mf-run" aria-label="Daily Rodo run">${head}${about}
        <p class="ws-small">Each run is a paid AI call, so the team switches it on for your workspace first. You set a daily limit, and Rodo never goes past it.</p>${reply}
        ${r.requested ? '<p class="mf-small">The team has your request.</p>' : `<div class="mf-acts"><button type="button" class="ws-btn primary" data-mf-feature="ai_recurring" ${busy ? 'disabled' : ''}>Ask the team</button></div>`}</section>`;
    }
    const lists = m.spec.entities.map(x => `<option value="${esc(x.key)}" ${x.key === r.entity ? 'selected' : ''}>${esc(x.plural)}</option>`).join('');
    const hours = Array.from({ length: 24 }, (_, h) => `<option value="${h}" ${h === r.hour ? 'selected' : ''}>${hourWord(h)}</option>`).join('');
    const runs = (r.runs || []).map(x => `<li class="${x.ok ? 'ok' : 'wait'}"><span aria-hidden="true">${x.ok ? '✓' : '◌'}</span><div><b>${esc(A.date(x.day))} · ${x.made ? `${x.made} added` : 'nothing added'}</b><small>${x.by === 'owner' ? 'Run by you' : 'Daily run'} · ${money(x.usd)}${x.searches ? ` · ${x.searches} web ${x.searches === 1 ? 'search' : 'searches'}` : ''}${x.note ? ` · ${esc(x.note)}` : ''}</small></div></li>`).join('');
    const working = !!r.job;
    return `<section class="mf-sec mf-run" aria-label="Daily Rodo run">${head}${about}
      <form id="mf-run" class="mf-run-form" data-key="${esc(m.key)}">
        <label class="mf-run-on"><input type="checkbox" name="on" ${r.on ? 'checked' : ''}> Run every day</label>
        <label>What Rodo should make<textarea name="brief" rows="5" maxlength="1500" placeholder="For example: 5 short video ideas a day for Instagram Reels and YouTube Shorts about our product. Our audience is small business owners. Friendly, a little funny, no jargon.">${esc(r.brief)}</textarea></label>
        <div class="mf-run-row">
          <label>Add to<select name="entity">${lists}</select></label>
          <label>How many a day<input type="number" name="count" min="1" max="10" step="1" value="${esc(r.count)}"></label>
          <label>From<select name="hour">${hours}</select></label>
          <label>Daily limit (US$)<input type="number" name="daily_usd" min="0.1" max="5" step="0.1" value="${esc(r.daily_usd)}"></label>
        </div>
        <label class="mf-run-on"><input type="checkbox" name="web" ${r.web ? 'checked' : ''}> Look at what is current on the web first (up to 3 searches, ${money(0.03)})</label>
        <p class="mf-small">Times are in ${esc(r.tz)}. Spent today: ${money(r.spentToday)} of ${money(r.daily_usd)}. A run is skipped when it could go past the limit.</p>
        <div class="mf-acts"><button class="ws-btn primary" type="submit" ${busy ? 'disabled' : ''}>${busy === `run:${m.key}` ? 'One moment…' : 'Save'}</button>
          <button type="button" class="ws-btn" data-mf-run-now ${busy || working || !live || !r.brief ? 'disabled' : ''}>${working ? 'Rodo is working on it…' : 'Run now'}</button></div>
        ${live ? '' : '<p class="mf-small">Switch the module on and set up its data to run it.</p>'}
      </form>
      ${runs ? `<h4 class="mf-run-h">Recent runs</h4><ul class="mf-checks">${runs}</ul>` : ''}</section>`;
  }
  function detail(m) {
    const s = state(m), d = m.decision || {}, live = m.status === 'ACTIVE';
    const checks = (d.checks || []).map(c => `<li class="${c.ok ? 'ok' : 'wait'}"><span aria-hidden="true">${c.ok ? '✓' : '◌'}</span><div><b>${esc(CHECK_WORD[c.id] || c.id)}</b>${c.ok ? '' : `<small>${esc(c.why)}</small>`}</div></li>`).join('');
    const essential = (m.spec.needs || []).filter(n => n.essential);
    const costOk = (d.checks || []).find(c => c.id === 'cost')?.ok;
    const features = m.features.filter(f => !(m.run && f.capability === 'ai_recurring')).map(f => `<li class="${f.active ? 'ok' : 'wait'}"><span aria-hidden="true">${f.active ? '✓' : '◌'}</span><div><b>${esc(f.what || capName(f.capability))}</b><small>${f.active ? 'Works now.' : `${esc(f.why)}${f.requested ? ' The team has your request.' : ''}`}</small></div>
      ${!f.active && !f.requested ? `<button type="button" class="ws-btn small" data-mf-feature="${esc(f.capability)}" ${busy ? 'disabled' : ''}>Ask the team</button>` : ''}</li>`).join('');
    const btn = (what, label, primary) => `<button type="button" class="ws-btn${primary ? ' primary' : ''}" data-mf-act="${what}" ${busy ? 'disabled' : ''}>${busy === `${what}:${m.key}` ? 'One moment…' : esc(label)}</button>`;
    const acts = {
      ACTIVE: [m.gate?.length && !startsEmpty(m) ? '<a class="ws-btn primary" href="#delivery?tab=data">Set up its data</a>' : `<a class="ws-btn primary" href="#made?m=${esc(m.key)}">Open module</a>`, m.previous && btn('rollback', `Go back to version ${m.previous.version}`), btn('disable', 'Switch off')],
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
      ${runPanel(m)}
      ${m.next ? nextView(m, btn) : ''}
      ${live && !m.next ? `<form class="mf-sec mf-change" id="mf-mod-change"><h3>Change or add something</h3><label for="mf-mod-text" class="ws-small">Tell Rodo what to change in ${esc(m.name)}: a new field, a new list, a document, a reminder. The current version keeps working while he prepares it.</label>
        <textarea id="mf-mod-text" rows="2" maxlength="500" placeholder="For example: add a field for the passport expiry date"></textarea>
        <button class="ws-btn" type="submit" ${busy || designing() ? 'disabled' : ''}>${designing() ? 'Rodo is working it out…' : 'Ask Rodo to change it'}</button>
        <p class="mf-small">Small changes made from tested blocks go live straight away, and you can go back to the previous version. Bigger ones wait for you to preview them, and anything new is checked by the team first.</p></form>` : ''}
      <section class="mf-sec"><h3>What it keeps</h3>${shape(m)}</section>
      ${m.spec.rules?.length ? `<section class="mf-sec"><h3>How stock moves</h3><ul class="mf-checks">${m.spec.rules.map(r => `<li>${esc(m.spec.entities.find(x => x.key === r.entity)?.plural || r.entity)} ${r.sign === 'add' ? 'add to' : 'take from'} ${r.kind === 'reserved' ? 'reserved' : 'on hand'}${r.when ? ` while ${esc(m.spec.entities.find(x => x.key === r.entity)?.fields.find(f => f.key === r.when.field)?.label || r.when.field)} is ${esc(r.when.values.join(' or '))}` : ''}.</li>`).join('')}</ul><p class="mf-small">Stock is worked out from these records each time, so a changed status or a deleted record corrects it by itself.</p></section>` : ''}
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
    if (f.formula || f.book) el = `<input id="${id}" type="text" value="${esc(v == null ? '' : show(f, v))}" readonly placeholder="${f.book ? 'Worked out from the records' : 'Worked out when you save'}"${desc}>`;
    else if (f.type === 'longtext') el = `<textarea id="${id}" name="${esc(f.key)}" rows="4"${req}${desc}>${esc(v ?? '')}</textarea>`;
    else if (f.type === 'select') el = `<select id="${id}" name="${esc(f.key)}"${req}${desc}><option value="">Choose…</option>${f.options.map(o => `<option${o === v ? ' selected' : ''}>${esc(o)}</option>`).join('')}</select>`;
    else if (f.type === 'yesno') return `<label class="mf-check"><input type="checkbox" name="${esc(f.key)}"${v ? ' checked' : ''}${desc}><span>${esc(f.label)}</span>${help}</label>`;
    else if (f.type === 'image') el = `<div class="mf-img">${v ? `<img src="/api/ws/made/image/${esc(v)}" alt="">` : ''}<input id="${id}" type="file" accept="image/*" data-mf-img="${esc(f.key)}"${desc}><input type="hidden" name="${esc(f.key)}" value="${esc(v ?? '')}"></div>`;
    else if (f.type === 'lines') {
      const cols = f.columns || [], rows = Array.isArray(v) && v.length ? v : [{}];
      const cellOf = (c, row, i) => {
        const cv = row?.[c.key], name = `data-line="${esc(f.key)}" data-row="${i}" data-col="${esc(c.key)}"`;
        if (c.formula) return `<input type="text" readonly value="${esc(cv == null ? '' : show(c, cv, null))}" placeholder="On save" aria-label="${esc(c.label)}">`;
        if (c.type === 'ref') { const t = findEntity(c.ref), [m, e] = c.ref.split('.'); return `<select ${name} aria-label="${esc(c.label)}"><option value="">Choose…</option>${records(m, e).map(r => `<option value="${esc(r.id)}"${r.id === cv ? ' selected' : ''}>${esc(titleOf(r, t))}</option>`).join('')}</select>`; }
        if (c.type === 'select') return `<select ${name} aria-label="${esc(c.label)}"><option value="">Choose…</option>${c.options.map(o => `<option${o === cv ? ' selected' : ''}>${esc(o)}</option>`).join('')}</select>`;
        const type = { number: 'number', money: 'number', date: 'date' }[c.type] || 'text';
        return `<input ${name} type="${type}"${c.type === 'money' ? ' step="0.01"' : c.type === 'number' ? ' step="any"' : ''} value="${esc(cv ?? '')}" aria-label="${esc(c.label)}">`;
      };
      el = `<div class="mf-lines" data-mf-lines="${esc(f.key)}"><table><thead><tr>${cols.map(c => `<th>${esc(c.label)}</th>`).join('')}<th></th></tr></thead><tbody>${rows.map((row, i) => `<tr>${cols.map(c => `<td>${cellOf(c, row, i)}</td>`).join('')}<td><button type="button" class="ws-btn ghost" data-mf-line-del="${i}" aria-label="Remove row">×</button></td></tr>`).join('')}</tbody></table><button type="button" class="ws-btn ghost" data-mf-line-add>Add a row</button><input type="hidden" name="${esc(f.key)}" value="${esc(JSON.stringify(Array.isArray(v) ? v : []))}"></div>`;
    }
    else if (f.type === 'file') el = `<div class="mf-file">${v?.id ? `<a href="/api/ws/made/file/${esc(v.id)}" target="_blank" rel="noopener">${esc(v.name || 'Document')}</a>` : ''}<input id="${id}" type="file" data-mf-doc="${esc(f.key)}"${desc}><input type="hidden" name="${esc(f.key)}" value="${esc(v?.id ? JSON.stringify(v) : '')}"></div>`;
    else if (f.type === 'ref') { const t = findEntity(f.ref), [m, e] = f.ref.split('.'); el = `<select id="${id}" name="${esc(f.key)}"${req}${desc}><option value="">Choose…</option>${records(m, e).map(r => `<option value="${esc(r.id)}"${r.id === v ? ' selected' : ''}>${esc(titleOf(r, t))}</option>`).join('')}</select>`; }
    else { const type = { number: 'number', money: 'number', date: 'date', email: 'email', phone: 'tel', url: 'url' }[f.type] || 'text'; el = `<input id="${id}" name="${esc(f.key)}" type="${type}"${f.type === 'money' ? ' step="0.01"' : f.type === 'number' ? ' step="any"' : ''} value="${esc(v ?? '')}"${req}${desc}>`; }
    return `<div class="mf-field"><label for="${id}">${esc(f.label)}${f.required ? '' : ' <span class="ws-small">(optional)</span>'}</label>${el}${help}</div>`;
  }
  /* A book's account on its item (SPEC 5b): the figures by place and the latest movements, as the server works them out. */
  function bookView(b) {
    const n = x => Number(x || 0).toLocaleString('en-GB');
    const places = b.by_place?.length > 1 || b.by_place?.[0]?.place ? `<table class="ws-table"><thead><tr><th>Place</th><th class="num">On hand</th><th class="num">Reserved</th><th class="num">Available</th></tr></thead><tbody>${b.by_place.map(p => `<tr><td>${esc(p.name)}</td><td class="num">${n(p.on_hand)}</td><td class="num">${n(p.reserved)}</td><td class="num">${n(p.available)}</td></tr>`).join('')}</tbody></table>` : '';
    const moves = b.moves?.length ? `<ol class="mf-hist">${b.moves.map(x => `<li><small>${esc(A.date(String(x.at).slice(0, 10)))}</small> <b>${x.qty > 0 ? '+' : ''}${n(x.qty)}</b>${x.kind === 'reserved' && !/reserv/i.test(x.label) ? ' reserved' : ''} · ${esc(x.label)}: <a class="ws-link" href="#made?m=${esc(x.source.app)}&e=${esc(x.source.entity)}">${esc(x.source.title)}</a>${x.place ? ` · ${esc(x.place)}` : ''}</li>`).join('')}</ol>` : '<p class="ws-small">Nothing has moved yet.</p>';
    return `<section class="mf-sec mf-book"><h3>${esc(b.label)}</h3>
      <div class="ws-tiles"><div class="ws-tile"><span>On hand</span><strong>${n(b.on_hand)}</strong></div><div class="ws-tile"><span>Reserved</span><strong>${n(b.reserved)}</strong></div><div class="ws-tile"><span>Available</span><strong>${n(b.available)}</strong></div></div>
      ${places}<h4>Recent movements</h4>${moves}</section>`;
  }
  /* Reaching a person (SPEC 5c): the phone's or computer's own apps send or call, and the owner taps Send. */
  const CONTACT = { whatsapp: 'WhatsApp', call: 'Call', email: 'Email' };
  const message = (template, rec, e) => String(template || '').replace(/\{\{\s*([a-z0-9_]+(?:\.[a-z0-9_]+)?)\s*\}\}/g, (_, p) => fieldText(p, rec, e)).trim();
  function contactRow(rec, e) {
    let written = false;
    const links = (Array.isArray(e.contact) ? e.contact : []).slice(0, 3).map(c => {
      const to = String(rec.values?.[c.to] ?? '').trim();
      if (!CONTACT[c.kind] || !to) return '';
      const text = c.kind === 'call' ? '' : message(c.text, rec, e);
      let href;
      if (c.kind === 'whatsapp') {
        // With a country code the person's chat opens; without one WhatsApp asks which chat.
        const n = to.replace(/[^\d+]/g, ''), digits = /^(\+|00)/.test(n) ? n.replace(/^(\+|00)/, '').replace(/\D/g, '') : '';
        href = `https://wa.me/${digits}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
      } else if (c.kind === 'call') { if (!/\d/.test(to)) return ''; href = `tel:${to.replace(/[^\d+]/g, '')}`; }
      else {
        const subject = message(c.subject, rec, e), parts = [subject && `subject=${encodeURIComponent(subject)}`, text && `body=${encodeURIComponent(text)}`].filter(Boolean);
        href = `mailto:${encodeURIComponent(to).replace(/%40/g, '@')}${parts.length ? `?${parts.join('&')}` : ''}`;
      }
      if (text) written = true;
      return `<a class="ws-btn ghost" href="${esc(href)}"${c.kind === 'whatsapp' ? ' target="_blank" rel="noopener"' : ''} data-mf-contact="${c.kind}">${CONTACT[c.kind]}</a>`;
    }).filter(Boolean);
    const copied = rec.copied && findEntity(rec.copied.to);
    const handed = rec.copied ? `<p class="mf-small">Added to ${copied ? `<a class="ws-link" href="#made?m=${esc(rec.copied.to.split('.')[0])}&e=${esc(rec.copied.to.split('.')[1])}&r=${esc(rec.copied.id)}">${esc(copied.plural)}</a>` : 'the other list'}${rec.copied.at ? ` on ${esc(A.date(String(rec.copied.at).slice(0, 10)))}` : ''}.</p>` : '';
    return (links.length ? `<div class="mf-acts mf-contact" role="group" aria-label="Reach ${esc(titleOf(rec, e))}">${links.join('')}</div>${written ? '<p class="mf-small">The message is written for you. Nothing is sent until you tap Send.</p>' : ''}` : '') + handed;
  }
  function form(m, e) {
    const rec = editing === 'new' ? null : byId(editing);
    return `<form class="mf-form" id="mf-form"><h3>${rec ? esc(titleOf(rec, e)) : esc(e.add)}</h3>
      ${rec && !rec.locked ? contactRow(rec, e) : ''}
      <div class="mf-fields">${e.fields.filter(f => !f.book || (rec && !rec.books?.length)).map(f => input(f, rec?.values?.[f.key])).join('')}</div>
      ${(rec?.books || []).map(bookView).join('')}
      ${errorRow()}
      <div class="mf-acts"><button class="ws-btn primary" type="submit" ${busy ? 'disabled' : ''}>${busy === 'save' ? 'Saving…' : 'Save'}</button><button type="button" class="ws-btn ghost" data-mf="cancel">Cancel</button>
        ${rec && e.document ? `<a class="ws-btn ghost" href="#made?m=${esc(m.key)}&e=${esc(e.key)}&doc=${esc(rec.id)}">${esc(e.document.name)} as PDF</a>` : ''}
        ${rec ? `<button type="button" class="ws-link mf-del" data-mf-del="${esc(rec.id)}" ${busy ? 'disabled' : ''}>Delete</button>` : ''}</div></form>`;
  }
  function tilesView(m, e) {
    if (!e.tiles?.length) return '';
    const all = records(m.key, e.key);
    return `<div class="ws-tiles">${e.tiles.map(t => {
      const hit = r => { const v = r.values?.[t.where_field]; return t.where_value === 'yes' ? v === true : t.where_value === 'no' ? v !== true : v === t.where_value; };
      const rows = t.where_field ? all.filter(r => (t.where_op === 'is_not' ? !hit(r) : hit(r))) : all;
      const f = e.fields.find(x => x.key === t.field);
      // A sum never adds different currencies together: one total per currency.
      const sums = new Map();
      for (const r of rows) { const c = f?.type === 'money' ? curOf(f, r) || '' : ''; sums.set(c, (sums.get(c) || 0) + (Number(r.values?.[t.field]) || 0)); }
      const value = t.kind === 'sum' ? ([...sums].map(([c, n]) => (f.type === 'money' ? A.money(n, c || undefined) : show(f, n))).join(' + ') || '0') : rows.length.toLocaleString('en-GB');
      return `<div class="ws-tile"><span>${esc(t.label)}</span><strong>${esc(value)}</strong></div>`; }).join('')}</div>`;
  }
  /* A spreadsheet of the list as shown, made in the browser: nothing new leaves the workspace. */
  function csv(m, e) {
    const cell = v => { const t = String(v ?? ''); return /[",\n]/.test(t) || /^[=+\-@]/.test(t) ? `"${(/^[=+\-@]/.test(t) ? `'${t}` : t).replace(/"/g, '""')}"` : t; };
    const rows = [e.fields.map(f => cell(f.label)).join(','), ...records(m.key, e.key).map(r => e.fields.map(f => cell(f.type === 'date' ? r.values?.[f.key] || '' : show(f, r.values?.[f.key], r))).join(','))];
    const url = URL.createObjectURL(new Blob(['\ufeff' + rows.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a'); a.href = url; a.download = `${e.plural.replace(/[^\w -]+/g, '').trim() || 'records'} ${today()}.csv`; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  function modulePage(m, e) {
    const list = records(m.key, e.key).filter(r => !q || Object.values(r.values || {}).some(v => String(v).toLowerCase().includes(q.toLowerCase())));
    const cols = e.fields.filter(f => f.list).slice(0, 5);
    const shown = cols.length ? cols : e.fields.slice(0, 3);
    const counts = e.period ? (() => { const all = records(m.key, e.key).map(r => status(r, e)?.[0] || ''); return `<div class="ws-tiles">${[e.period.active, e.period.soon, e.period.ended].map(w => `<div class="ws-tile"><span>${esc(w)}</span><strong>${all.filter(s => s.startsWith(w)).length}</strong></div>`).join('')}</div>`; })() : '';
    const tabs = m.entities.length > 1 ? `<div class="ws-seg" role="tablist">${m.entities.map(x => `<a href="#made?m=${esc(m.key)}&e=${esc(x.key)}" class="${x.key === e.key ? 'on' : ''}" role="tab" aria-selected="${x.key === e.key}">${esc(x.plural)}</a>`).join('')}</div>` : '';
    const rows = list.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
    const sum = modOf(m.key), preview = PREVIEW.includes(sum?.status), fresh = startsEmpty(sum);
    // A new module (only its data choice open) has no "Not ready" note: adding the first record starts it fresh.
    // Other modules waiting for their data setup hide Add, as the server refuses their records until then.
    const canAdd = preview || !sum?.gate?.length || fresh;
    const gated = !preview && sum?.gate?.length && !fresh ? `<div class="mf-sandbox mf-gate" role="note"><b>Not ready to use yet.</b> ${sum.gate.map(esc).join(' ')} <a class="ws-link" href="#delivery?tab=data">Set up its data</a></div>` : '';
    const banner = gated || (preview ? `<div class="mf-sandbox" role="note"><b>Test mode.</b> Records here are samples, kept apart from your real records, and removed when you switch the module on. <a class="ws-link" href="#made?d=${esc(m.key)}">Approve or change it</a></div>` : '');
    return `<div class="mf">${banner}${tabs}${e.intro ? `<p class="ws-lede">${esc(e.intro)}</p>` : ''}${counts}
      ${editing ? form(m, e) : ''}
      ${tilesView(m, e)}
      ${records(m.key, e.key).length ? `<div class="ws-tools"><label class="ws-filter-q"><span class="vh">Search</span><input type="search" id="mf-q" value="${esc(q)}" placeholder="Search ${esc(e.plural.toLowerCase())}"></label><button type="button" class="ws-btn ghost" data-mf="csv">Download CSV</button>${editing || !canAdd ? '' : `<button type="button" class="ws-btn primary" data-mf="new">${esc(e.add)}</button>`}</div>
        <div class="ws-table-wrap"><table class="ws-table ws-click"><thead><tr>${shown.map(f => `<th>${esc(f.label)}</th>`).join('')}${e.period || e.due ? '<th></th>' : ''}</tr></thead><tbody>${rows.map(r => `<tr data-mf-edit="${esc(r.id)}" tabindex="0">${shown.map(f => `<td>${esc(show(f, r.values?.[f.key], r))}</td>`).join('')}${e.period || e.due ? `<td>${chip(status(r, e))}</td>` : ''}</tr>`).join('') || `<tr><td colspan="${shown.length + 1}">Nothing matches your search.</td></tr>`}</tbody></table></div>`
        : editing ? '' : `<div class="ws-empty"><p>${esc(e.empty || `No ${e.plural.toLowerCase()} yet.`)}</p>${canAdd ? `<div class="ws-row"><button type="button" class="ws-btn primary" data-mf="new" ${busy ? 'disabled' : ''}>${busy === `data:${m.key}` ? 'One moment…' : esc(e.add)}</button></div>` : ''}${fresh ? `<p><a class="ws-link" href="#delivery?tab=data">Import from a file</a></p>${errorRow()}` : ''}</div>`}
      ${sum?.run?.granted && sum.run.on && sum.run.entity === e.key ? `<p class="mf-small">Rodo adds ${sum.run.count} a day from ${hourWord(sum.run.hour)}. <a class="ws-link" href="#made?d=${esc(m.key)}">Change the daily run</a></p>` : ''}
      <p class="mf-foot"><a class="ws-link" href="#made?d=${esc(m.key)}">About this module</a> · <a class="ws-link" href="#made">Ask Rodo to change it</a></p></div>`;
  }

  /* ---------- a document: the template filled in, with the logo; the browser saves it as PDF ---------- */
  /* One {{path}} of a template as text: a field, a field of a linked record, the business or today. */
  function fieldText(path, rec, e) {
    if (path === 'business') return (A.profile() || {}).companyName || '';
    if (path === 'today') return A.date(today(), true);
    const [a, b] = path.split('.'), f = e.fields.find(x => x.key === a);
    if (!f) return '';
    if (b && f.type === 'ref') { const linked = byId(rec.values?.[a]), le = findEntity(f.ref), lf = le?.fields.find(x => x.key === b); return linked && lf ? show(lf, linked.values?.[b], linked) : ''; }
    return f.type === 'date' ? (rec.values?.[a] ? A.date(rec.values[a], true) : '') : show(f, rec.values?.[a], rec);
  }
  function fill(template, rec, e) {
    const value = path => fieldText(path, rec, e);
    const sub = line => esc(line).replace(/\{\{\s*([a-z0-9_]+(?:\.[a-z0-9_]+)?)\s*\}\}/g, (_, p) => esc(value(p)) || '<span class="mf-blank">________</span>');
    const table = key => {
      const f = e.fields.find(x => x.key === key && x.type === 'lines');
      if (!f) return null;
      const rows = Array.isArray(rec.values?.[key]) ? rec.values[key] : [], cols = f.columns || [];
      const cellText = (c, row) => { const v = row?.[c.key]; if (c.type === 'ref') { const r = byId(v); return r ? titleOf(r, findEntity(c.ref)) : ''; } return show(c, v, rec); };
      return `<table class="mf-doc-lines"><thead><tr>${cols.map(c => `<th${['number', 'money'].includes(c.type) ? ' class="num"' : ''}>${esc(c.label)}</th>`).join('')}</tr></thead><tbody>${rows.map(row => `<tr>${cols.map(c => `<td${['number', 'money'].includes(c.type) ? ' class="num"' : ''}>${esc(cellText(c, row))}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
    };
    return template.split(/\n{2,}/).map(block => {
      const t = block.trim();
      const only = /^\{\{\s*([a-z0-9_]+)\s*\}\}$/.exec(t), lines = only && table(only[1]);
      if (lines) return lines;
      if (t.startsWith('# ')) return `<h1>${sub(t.slice(2))}</h1>`;
      if (t.startsWith('## ')) return `<h2>${sub(t.slice(3))}</h2>`;
      return `<p>${t.split('\n').map(sub).join('<br>')}</p>`;
    }).join('');
  }
  function docView(m, e, rec) {
    const prof = A.profile() || {};
    const logo = /^data:image\/(png|jpeg|webp);base64,/.test(prof.logo || '') ? `<img src="${esc(prof.logo)}" alt="">` : `<b>${esc(prof.companyName || '')}</b>`;
    return `<div class="mf-doc-bar"><a class="ws-btn ghost" href="#made?m=${esc(m.key)}&e=${esc(e.key)}">Back</a><button type="button" class="ws-btn primary" data-mf="print">Save as PDF</button><span class="ws-small">Choose “Save as PDF” as the printer.</span></div>
      <article class="mf-doc" id="mf-doc"${/^#[0-9a-f]{6}$/.test(e.document.color || '') ? ` style="--doc-ink:${e.document.color}"` : ''}><header>${logo}<span>${esc(e.document.name)}</span></header>${fill(e.document.template, rec, e)}</article>`;
  }

  /* ---------- the page ---------- */
  function page(api) {
    A = api;
    if (!V) { if (!loading && !err) load(); return err ? `<p class="mf-err">${esc(err)}</p>` : '<p class="ws-muted">Opening…</p>'; }
    const p = query(), sum = modOf(p.get('m')), m = usable(sum) ? sum.spec : null;
    // From the interview's "Build my modules": Rodo starts designing straight away, once.
    if (!m && p.get('design') === '1' && !V.modules.length && !designing() && !jobFailed() && !autoDesigned) {
      autoDesigned = true;
      setTimeout(() => design({}), 0);
    }
    if (p.get('ask')) return askView(p.get('ask').replace(/[^a-z0-9-]/g, '').slice(0, 30), (p.get('l') || p.get('ask')).slice(0, 40));
    const d = modOf(p.get('d'));
    if (d) return detail(d);
    if (!m) return designing() && !V.modules.length ? `<div class="mf">${loaderView()}</div>` : overview();
    const e = m.entities.find(x => x.key === p.get('e')) || m.entities[0];
    const doc = p.get('doc') && byId(p.get('doc'));
    if (doc && e.document && doc.entity === e.key) return docView(m, e, doc);
    const open = p.get('r');
    if (open && byId(open) && editing !== open && !busy) editing = open;
    return modulePage(m, e);
  }
  const title = () => { const p = query(), m = modOf(p.get('m')) || modOf(p.get('d')); return m ? m.name : p.get('ask') ? `Ask for ${(p.get('l') || 'a feature').slice(0, 40)}` : 'Made for you'; };

  function after(main, api) {
    A = api;
    const on = (sel, fn) => main.querySelectorAll(sel).forEach(el => el.addEventListener('click', fn));
    main.querySelector('#mf-ask')?.addEventListener('submit', ev => { ev.preventDefault(); const t = main.querySelector('#mf-ask-text').value.trim(); if (t) askSend(t); });
    main.querySelector('#mf-ask-text')?.addEventListener('keydown', ev => { if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); main.querySelector('#mf-ask').requestSubmit(); } });
    if (designing()) follow();
    if (main.querySelector('.mf-talk[aria-busy]')) { tickLoader(); if (!ticker) ticker = setInterval(tickLoader, 250); }
    const key = () => query().get('d');
    on('[data-mf-act]', e => { const what = e.currentTarget.dataset.mfAct; confirmRetire = ''; post(key(), what).then(() => { if (!err && what === 'retire') location.hash = '#made'; }); });
    on('[data-mf-feature]', e => post(key(), 'request', { capability: e.currentTarget.dataset.mfFeature }));
    const runForm = main.querySelector('#mf-run');
    runForm?.addEventListener('submit', ev => {
      ev.preventDefault();
      const f = runForm.elements;
      let tz = ''; try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { /* the server keeps its own */ }
      post(runForm.dataset.key, 'run', { on: f.on.checked, brief: f.brief.value, entity: f.entity.value, count: Number(f.count.value), hour: Number(f.hour.value), daily_usd: Number(f.daily_usd.value), web: f.web.checked, ...(tz && { tz }) }).then(() => { if (!err) A.toast('Saved.'); });
    });
    on('[data-mf-run-now]', () => {
      const k = runForm?.dataset.key, m = modOf(k);
      if (!m) return;
      act(`run/now:${k}`, async () => {
        // Start fresh (an empty list) first, then the run. The module takes the server's new data state at once,
        // so a run that fails after it is not set up twice, and Delivery & data reads it again when next opened.
        if (startsEmpty(m)) { Object.assign(m, await A.call(`/api/ws/data/setup/${encodeURIComponent(k)}`, { mode: 'fresh' })); window.BLDelivery?.reset(); }
        V = await A.call(`/api/ws/made/m/${encodeURIComponent(k)}/run/now`, {});
      }).then(() => { if (!err) { A.toast('Rodo is on it. New records appear here and in the module.'); watchRun(); } });
    });
    if (V?.modules.some(m => m.run?.job) && !runPoll) watchRun();
    on('[data-mf-retire]', e => { confirmRetire = e.currentTarget.dataset.mfRetire; A.draw(); });
    on('[data-mf=keep]', () => { confirmRetire = ''; A.draw(); });
    on('[data-mf=new]', () => {
      const open = () => { editing = 'new'; err = ''; A.draw(); main.querySelector('#mf-form input, #mf-form select, #mf-form textarea')?.focus(); };
      const k = query().get('m');
      if (!startsEmpty(modOf(k))) return open();
      // A new module starts with an empty list first (the server's "start fresh"), as in the iPhone app; then the form opens.
      act(`data:${k}`, async () => { await A.call(`/api/ws/data/setup/${encodeURIComponent(k)}`, { mode: 'fresh' }); V = await A.call('/api/ws/made'); window.BLDelivery?.reset(); }).then(() => { if (!err) open(); });
    });
    on('[data-mf=cancel]', () => { editing = null; err = ''; A.draw(); });
    on('[data-mf=print]', () => window.print());
    on('[data-mf=csv]', () => { const p = query(), m = modOf(p.get('m'))?.spec, en = m && (m.entities.find(x => x.key === p.get('e')) || m.entities[0]); if (en) csv(m, en); });
    on('[data-mf-edit]', e => { editing = e.currentTarget.dataset.mfEdit; err = ''; A.draw(); main.querySelector('#mf-form')?.scrollIntoView({ block: 'start' }); });
    main.querySelectorAll('[data-mf-edit]').forEach(tr => tr.addEventListener('keydown', e => { if (e.key === 'Enter') tr.click(); }));
    on('[data-mf-del]', e => {
      const rec = byId(e.currentTarget.dataset.mfDel);
      if (!rec) return;
      act('delete', async () => { await A.call(`/api/ws/made/r/${encodeURIComponent(rec.id)}/delete`, { revision: rec.revision }); V.records = V.records.filter(r => r.id !== rec.id); editing = null; A.toast('Deleted.'); });
    });
    const qEl = main.querySelector('#mf-q');
    qEl?.addEventListener('input', () => { q = qEl.value; const at = qEl.selectionStart; A.draw(); const n = document.querySelector('#mf-q'); n?.focus(); n?.setSelectionRange(at, at); });
    main.querySelector('#mf-mod-change')?.addEventListener('submit', ev => {
      ev.preventDefault();
      const text = main.querySelector('#mf-mod-text').value.trim(), m = modOf(key());
      if (!text || !m) return;
      design({ change: `Change the ${m.name} module (key ${m.key}): ${text}`.slice(0, 600) }).then(() => { if (!err) location.hash = '#made'; });
    });
    const change = main.querySelector('#mf-change');
    change?.addEventListener('submit', ev => {
      ev.preventDefault();
      const text = main.querySelector('#mf-text').value.trim();
      design({ change: text }).then(() => { if (!err) setChange(''); });
    });
    main.querySelector('#mf-text')?.addEventListener('input', ev => setChange(ev.target.value));
    const formEl = main.querySelector('#mf-form');
    // A photo is made smaller here, saved on its own, and the field keeps its id.
    // Lines: add a row (a copy of the last, emptied) or take one away.
    formEl?.addEventListener('click', ev => {
      const add = ev.target.closest?.('[data-mf-line-add]'), del = ev.target.closest?.('[data-mf-line-del]');
      if (!add && !del) return;
      const box = (add || del).closest('.mf-lines'), body = box.querySelector('tbody');
      if (add) {
        if (body.rows.length >= 100) return A.toast('One record holds up to 100 rows.');
        const row = body.rows[body.rows.length - 1].cloneNode(true), i = body.rows.length;
        row.querySelectorAll('input, select').forEach(x => { x.value = ''; if (x.dataset.row) x.dataset.row = i; });
        row.querySelector('[data-mf-line-del]').dataset.mfLineDel = i;
        body.appendChild(row);
      } else if (body.rows.length > 1) del.closest('tr').remove();
      else del.closest('tr').querySelectorAll('input, select').forEach(x => { x.value = ''; });
    });
    // A document goes up as it is (any kind, up to 3 MB); the field keeps its id and name.
    formEl?.addEventListener('change', async ev => {
      const input = ev.target.closest?.('[data-mf-doc]');
      const file = input?.files?.[0];
      if (!file) return;
      const box = input.closest('.mf-file'), hidden = formEl.elements[input.dataset.mfDoc];
      try {
        if (file.size > 3e6) throw new Error('That file is over 3 MB. Please choose a smaller one.');
        const r = await fetch('/api/ws/made/file', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/octet-stream', 'X-File-Name': encodeURIComponent(file.name), 'X-File-Type': file.type || 'application/octet-stream' }, body: file });
        const out = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(out.error || 'That file could not be added. Please try again.');
        hidden.value = JSON.stringify(out.file);
        box.querySelector('a')?.remove();
        box.insertAdjacentHTML('afterbegin', `<a href="/api/ws/made/file/${esc(out.file.id)}" target="_blank" rel="noopener">${esc(out.file.name)}</a>`);
      } catch (e) { A.toast(e?.message || 'That file could not be added. Please try again.'); input.value = ''; }
    });
    formEl?.addEventListener('change', async ev => {
      const input = ev.target.closest?.('[data-mf-img]');
      const file = input?.files?.[0];
      if (!file) return;
      const box = input.closest('.mf-img'), hidden = formEl.elements[input.dataset.mfImg];
      try {
        const bmp = await createImageBitmap(file);
        const k = Math.min(1, 1024 / Math.max(bmp.width, bmp.height));
        const c = document.createElement('canvas');
        c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
        c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
        const { id } = await A.call('/api/ws/made/image', { data: c.toDataURL('image/jpeg', 0.8) });
        hidden.value = id;
        box.querySelector('img')?.remove();
        box.insertAdjacentHTML('afterbegin', `<img src="/api/ws/made/image/${esc(id)}" alt="">`);
      } catch (e) { A.toast(e?.message || 'That photo could not be added. Please try another.'); input.value = ''; }
    });
    formEl?.addEventListener('submit', ev => {
      ev.preventDefault();
      const p = query(), m = modOf(p.get('m'))?.spec, en = m && (m.entities.find(x => x.key === p.get('e')) || m.entities[0]);
      if (!en) return;
      const values = {};
      for (const f of en.fields) {
        const el = formEl.elements[f.key];
        if (!el) continue;
        if (f.type === 'file') { try { values[f.key] = el.value ? JSON.parse(el.value) : null; } catch { values[f.key] = null; } continue; }
        if (f.type === 'lines') {
          // The rows as typed; worked-out columns are left to the server.
          const box = formEl.querySelector(`[data-mf-lines="${CSS.escape(f.key)}"]`), rows = [];
          box?.querySelectorAll('tbody tr').forEach((tr, i) => {
            const row = {};
            tr.querySelectorAll('[data-col]').forEach(inp => { const c = f.columns.find(x => x.key === inp.dataset.col); if (!c || inp.value === '') return; row[c.key] = ['number', 'money'].includes(c.type) ? Number(inp.value) : inp.value; });
            if (Object.keys(row).length) rows.push(row);
            void i;
          });
          values[f.key] = rows;
          continue;
        }
        values[f.key] = f.type === 'yesno' ? el.checked : f.type === 'number' || f.type === 'money' ? (el.value === '' ? null : Number(el.value)) : el.value.trim() || null;
      }
      const rec = editing === 'new' ? null : byId(editing);
      act('save', async () => {
        const out = rec ? await A.call(`/api/ws/made/r/${encodeURIComponent(rec.id)}`, { values, revision: rec.revision }) : await A.call('/api/ws/made/r', { app: m.key, entity: en.key, values });
        upsert(out.record); if (out.copy) upsert(out.copy); editing = null; A.toast(out.note ? `Saved. ${out.note}` : 'Saved.');
      });
    });
  }
  const setChange = v => { change = v; };

  window.BLMade = { page, after, launcher, title, asked, reset: () => { clearTimeout(poll); poll = null; clearTimeout(runPoll); runPoll = null; ask = null; V = null; editing = null; q = ''; err = ''; confirmRetire = ''; } };
})();
