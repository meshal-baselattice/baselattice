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
  const errOnly = () => err ? `<p class="mf-err" role="alert">${esc(err)}</p>` : '';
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
  /* Rodo made these, so they carry his magic: a "New" label until the owner opens one (or for a week),
     and the purpose types itself in the first time it is shown. Still with Reduce Motion on. */
  const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const store = (k, v) => { try { if (v === undefined) return JSON.parse(localStorage.getItem(k) || '[]'); localStorage.setItem(k, JSON.stringify(v.slice(-100))); } catch { return []; } };
  const typedSeen = () => store('bl-mf-typed') || [];
  const openedSeen = () => store('bl-mf-opened') || [];
  const madeAt = m => [...(m.history || [])].reverse().find(h => h.to === 'ACTIVE')?.at;
  const isNew = m => { const at = Date.parse(madeAt(m) || ''); return !openedSeen().includes(m.key) && (!at || Date.now() - at < 7 * 864e5); };
  function typeIn() {
    const els = [...document.querySelectorAll('[data-mf-type]')];
    if (!els.length) return;
    store('bl-mf-typed', [...typedSeen(), ...els.map(el => el.dataset.mfType)]);
    els.forEach((el, k) => {
      const words = el.textContent.split(' ');
      el.removeAttribute('data-mf-type'); el.setAttribute('aria-label', el.textContent);
      el.innerHTML = words.map(w => `<span class="mf-w">${esc(w)}</span>`).join(' ');
      el.querySelectorAll('.mf-w').forEach((w, i) => { w.style.animationDelay = `${0.25 + k * 0.35 + i * 0.055}s`; });
    });
  }
  document.addEventListener('click', e => { const t = e.target.closest?.('[data-mf-open]'); if (t) store('bl-mf-opened', [...openedSeen(), t.dataset.mfOpen]); });
  function launcher(api) {
    A = api;
    if (!V) { if (!loading) load(); return ''; }
    const on = newestFirst(V.modules.filter(m => m.status === 'ACTIVE')).map(m => {
      const n = m.spec.entities.reduce((s, e) => s + records(m.key, e.key).length, 0);
      const lists = m.spec.entities.map(e => e.plural).join(' · ');
      if (m.gate?.length && !startsEmpty(m)) return `<a class="mf-tile mf-off" href="#delivery?tab=data" aria-label="${esc(m.name)}: data setup needed"><span class="ws-mod-ic">${svg(m.icon)}</span><span class="mf-tile-txt"><strong>${esc(m.name)}</strong><span class="mf-tile-p">${esc(m.gate[0])}</span><small>Set up its data first</small></span></a>`;
      const fresh = isNew(m), typed = !typedSeen().includes(m.key);
      return `<a class="mf-tile mf-ai${fresh ? ' mf-new' : ''}" href="#made?m=${esc(m.key)}" data-mf-open="${esc(m.key)}" title="${esc(m.purpose)}"><span class="ws-mod-ic">${svg(m.icon)}</span><span class="mf-tile-txt"><span class="mf-tile-top"><strong>${esc(m.name)}</strong>${fresh ? '<span class="mf-new-tag"><i aria-hidden="true"></i>New</span>' : ''}</span><span class="mf-tile-p"${typed && !reduceMotion() ? ` data-mf-type="${esc(m.key)}"` : ''}>${esc(m.purpose)}</span><small>${n ? `${n.toLocaleString('en-GB')} record${n === 1 ? '' : 's'}` : 'No records yet'}${m.spec.entities.length > 1 ? ` · ${esc(lists)}` : ''}</small></span></a>`;
    }).join('');
    const waiting = V.modules.filter(m => m.status !== 'ACTIVE' && m.status !== 'DISABLED').length;
    const note = waiting ? `<a class="mf-banner" href="#made">${A.avatar(30)}<span><b>${waiting} module${waiting === 1 ? '' : 's'} ${waiting === 1 ? 'is' : 'are'} not on yet.</b> See what ${waiting === 1 ? 'it needs' : 'they need'}.</span></a>` : '';
    if (!on && !note) return '';
    setTimeout(typeIn, 0);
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
    // Kept minimal (22 Dec 2026): a title and one short line, the cards, one "Tell Rodo" bar, and what
    // Rodo cannot build folded away.
    return `<div class="mf mf-min">
      <header class="mf-intro"><p class="mf-sub">${esc(mods.length ? summaryLine() || 'Modules Rodo made for your business.' : said)}</p></header>
      ${designing() ? loaderView() : ''}
      ${mods.length ? `<div class="mf-cards">${mods.map(card).join('')}</div>` : ''}
      ${errorRow()}
      <form class="mf-change" id="mf-change"><label for="mf-text" class="vh">${mods.length ? 'Need something else? Tell Rodo' : 'Anything Rodo should know first?'}</label>
        <div class="mf-bar"><textarea id="mf-text" rows="1" maxlength="600" placeholder="${mods.length ? 'Need something else? Tell Rodo…' : 'Anything Rodo should know first?'}">${esc(change)}</textarea>
        <button class="mf-go" type="submit" aria-label="${designing() ? 'Rodo is working it out' : mods.length ? 'Ask Rodo' : 'Design my modules'}" ${busy || designing() ? 'disabled' : ''}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button></div>
        <p class="mf-small">${designing() ? 'Rodo is working it out…' : 'Rodo builds what he can right away. Nothing is bought or switched on without you.'}</p></form>
      ${cannot.length ? `<details class="mf-cannot"><summary>What Rodo can’t build (${cannot.length})</summary><p class="ws-small">Ask the team if you need these.</p><ul>${cannot.map(c => `<li><b>${esc(c.need)}</b><small>${esc(c.why)}</small></li>`).join('')}</ul></details>` : ''}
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
    return `<form class="mf-form" id="mf-form"><h3 id="mf-form-h">${rec ? esc(titleOf(rec, e)) : esc(e.add)}</h3>
      ${rec && !rec.locked ? contactRow(rec, e) : ''}
      <div class="mf-fields">${e.fields.filter(f => !f.book || (rec && !rec.books?.length)).map(f => input(f, rec?.values?.[f.key])).join('')}</div>
      ${(rec?.books || []).map(bookView).join('')}
      ${errOnly()}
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
  /* ---------- import a file into a list ----------
     Bulk upload for any module Rodo made (22 Dec 2026): a spreadsheet (CSV or Excel), a PDF or a photo of
     the owner's book. The server matches the columns (Rodo when the headings are unclear), the owner sees
     the rows before anything is saved, imports every valid row at once, and can undo it. The same steps
     as the iPhone app's ImportSheet, on the server's /api/ws/data endpoints. */
  const CHEVRON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6 6 6-6 6"/></svg>';
  const CLOSE = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>';
  /* SPEC 5d (22 Dec 2026): a record tells its story under its form. Everything that touches it, newest first:
     records that link to it, Rodo chats that used or named it, the notes and links the owner adds, and when it
     was added, imported or changed. The server works it out; the panel loads it when the record opens and puts
     it in place, so a form being filled in is never redrawn. */
  let story = null, sheetFor = null; // story: { id, items, loading, err }; sheetFor: the record whose panel has had the focus
  const STORY_IC = { link: 'M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1', chat: 'M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z', note: 'M5 4h14v16H5zM9 9h6M9 13h6M9 17h3', event: 'M12 8v4l2.5 1.5M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z' };
  const storyIc = k => `<span class="mf-si-ic" aria-hidden="true"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${STORY_IC[k] || STORY_IC.event}"/></svg></span>`;
  const storyWhen = (at, time) => { const d = new Date(at); return at && Number.isFinite(d.getTime()) ? new Intl.DateTimeFormat('en-GB', time ? { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' } : { day: 'numeric', month: 'short', year: 'numeric' }).format(d) : ''; };
  // Links in a note open in a new tab; a post on a known site says which (an Instagram post, a TikTok video).
  const SITES = [[/instagram\.com\/(?:p|reel|reels|tv)\//i, 'Instagram post'], [/instagram\.com/i, 'Instagram'], [/tiktok\.com/i, 'TikTok'], [/youtube\.com|youtu\.be/i, 'YouTube'], [/facebook\.com|fb\.watch/i, 'Facebook'], [/(?:^|\/\/)(?:www\.)?(?:x|twitter)\.com/i, 'X post'], [/linkedin\.com/i, 'LinkedIn'], [/wa\.me|whatsapp\.com/i, 'WhatsApp']];
  const linkify = text => String(text ?? '').split(/(https?:\/\/[^\s<>"']+)/g).map((part, i) => {
    if (i % 2 === 0) return esc(part);
    const [, url, tail] = part.match(/^(.*?)([.,;:!?)\]]*)$/);
    const site = SITES.find(([re]) => re.test(url))?.[1];
    return `<a class="mf-si-link" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(site || url.replace(/^https?:\/\/(?:www\.)?/, '').replace(/\/$/, '').slice(0, 48))}</a>${esc(tail)}`;
  }).join('');
  function storyItem(it) {
    const when = storyWhen(it.at, it.kind === 'chat' || it.kind === 'note');
    if (it.kind === 'link' && it.open) return `<li class="mf-si k-link">${storyIc('link')}<a class="mf-si-b" href="#made?m=${encodeURIComponent(it.open.app)}&e=${encodeURIComponent(it.open.entity)}&r=${encodeURIComponent(it.open.id)}"><b>${esc(it.title)}</b><small>${esc(it.list)}${when ? ` · ${esc(when)}` : ''}</small></a></li>`;
    if (it.kind === 'chat') return `<li class="mf-si k-chat">${storyIc('chat')}<a class="mf-si-b" href="#rodo"><span><b>${esc(it.who)}:</b> ${esc(it.text)}</span><small>Rodo chat${when ? ` · ${esc(when)}` : ''}</small></a></li>`;
    if (it.kind === 'note') return `<li class="mf-si k-note">${storyIc('note')}<div class="mf-si-b"><span class="mf-si-t">${linkify(it.text)}</span><small>Note${when ? ` · ${esc(when)}` : ''}</small></div><button type="button" class="mf-si-x" data-mf-note-del="${esc(it.id)}" aria-label="Remove this note">${CLOSE}</button></li>`;
    if (it.kind === 'event') return `<li class="mf-si k-event">${storyIc('event')}<div class="mf-si-b"><span>${esc(it.text)}</span>${when ? `<small>${esc(when)}</small>` : ''}</div></li>`;
    return ''; // a kind this page does not know yet is left out (SPEC 5d)
  }
  function storyList(rec, e) {
    const s = story?.id === rec.id ? story : null;
    if (!s?.items) return s?.err ? `<p class="mf-err" role="alert">${esc(s.err)}</p>` : '<p class="mf-small mf-story-empty">Loading the story…</p>';
    return `${s.err ? `<p class="mf-err" role="alert">${esc(s.err)}</p>` : ''}${s.items.length ? `<ol class="mf-story-list">${s.items.map(storyItem).join('')}</ol>` : ''}
      ${s.items.length <= 1 ? `<p class="mf-small mf-story-empty">Notes, links and Rodo chats about ${esc(titleOf(rec, e))} will show here, with every record that links to it.</p>` : ''}`;
  }
  function storyView(rec, e) {
    const name = titleOf(rec, e);
    return `<section class="mf-story" aria-labelledby="mf-story-h">
      <div class="mf-story-head"><h4 id="mf-story-h">Story</h4>${rec.locked ? '' : `<button type="button" class="ws-magic mf-story-ask" data-mf-story="ask"><span class="mg-ico" aria-hidden="true"></span>Ask Rodo about ${esc(name.length > 26 ? `${name.slice(0, 25)}…` : name)}</button>`}</div>
      ${rec.locked ? '' : `<form class="mf-note" id="mf-note"><label class="vh" for="mf-note-t">Add a note or a link about ${esc(name)}</label><input id="mf-note-t" name="text" maxlength="2000" autocomplete="off" placeholder="Add a note or paste a link…"><button class="ws-btn small" type="submit">Add</button></form>`}
      <div id="mf-story-box" aria-live="polite">${storyList(rec, e)}</div>
    </section>`;
  }
  const entityOfRec = rec => modOf(rec?.app)?.spec?.entities?.find(x => x.key === rec.entity) || null;
  /* Closing the record panel also takes its &r= out of the address (a link from a chat or a story opens a record that
     way); otherwise the next draw would open it again. */
  const closeSheet = () => {
    editing = null; story = null;
    const p = query();
    if (p.has('r')) { p.delete('r'); history.replaceState(history.state, '', `${location.hash.split('?')[0]}?${p}`); }
  };
  // A note changes only the record's notes and revision; what the list worked out for it (its books) stays.
  const keepNotes = rec => { const had = byId(rec.id); upsert(had ? { ...had, story_notes: rec.story_notes, revision: rec.revision, updated_at: rec.updated_at } : rec); };
  const putStory = id => { const box = document.getElementById('mf-story-box'), rec = byId(id); if (box && rec && editing === id) box.innerHTML = storyList(rec, entityOfRec(rec)); };
  async function loadStory(id) {
    story = { id, items: story?.id === id ? story.items : null, loading: true, err: '' };
    try { const out = await A.call(`/api/ws/made/r/${encodeURIComponent(id)}/story`); if (story?.id === id) story = { id, items: out.story?.items || [], loading: false, err: '' }; }
    catch (x) { if (story?.id === id) story = { ...story, loading: false, err: x.quiet ? '' : x.message || 'The story could not load.' }; }
    putStory(id);
  }

  let imp = null; // { app, entity, step: 'pick'|'preview'|'done', busy, error, fileId, said, preview, done, pending }
  const STATUS_WORD = { new: ['New', 'ok'], update: ['Update', 'warn'], same: ['Already here', ''], invalid: ['Problem', 'bad'], duplicate: ['Repeated', ''] };
  function importView(m, e) {
    if (!imp || imp.app !== m.key || imp.entity !== e.key) return '';
    const plural = e.plural.toLowerCase(), one = (e.name || e.plural).toLowerCase();
    const head = `<div class="mf-imp-h"><h3>Import ${esc(plural)}</h3><button type="button" class="ws-link" data-mf-imp="close">${imp.step === 'done' ? 'Close' : 'Cancel'}</button></div>`;
    const bad = imp.error ? `<p class="mf-err" role="alert">${esc(imp.error)}</p>` : '';
    if (imp.step === 'done') {
      const n = imp.done?.import?.counts?.saved ?? 0;
      return `<section class="mf-imp" id="mf-imp" aria-label="Import ${esc(plural)}">${head}<p class="mf-imp-said"><b>${n} ${n === 1 ? esc(one) : esc(plural)} imported.</b>${imp.done?.say ? ` ${esc(imp.done.say)}` : ''}</p>${bad}
        <div class="ws-row"><button type="button" class="ws-btn primary" data-mf-imp="close">Done</button><button type="button" class="ws-btn ghost" data-mf-imp="undo" ${imp.busy ? 'disabled' : ''}>${imp.busy ? 'Undoing…' : 'Undo this import'}</button></div></section>`;
    }
    if (imp.step === 'preview' && imp.preview) {
      const p = imp.preview, c = p.counts || {}, go = (c.new || 0) + (c.update || 0);
      const fields = p.entity?.fields?.length ? p.entity.fields : e.fields;
      const cols = fields.slice(0, 4);
      const parts = [c.new && `${c.new} new`, c.update && `${c.update} to update`, c.same && `${c.same} already here`, c.duplicate && `${c.duplicate} repeated`, c.invalid && `${c.invalid} with a problem`].filter(Boolean);
      const pick = f => `<select data-mf-map="${esc(f.key)}" aria-label="Column for ${esc(f.label)}"><option value="">Not imported</option>${(p.header || []).map((h, i) => `<option value="${i}" ${p.mapping?.[f.key] === i ? 'selected' : ''}>${esc(h || `Column ${i + 1}`)}</option>`).join('')}</select>`;
      return `<section class="mf-imp" id="mf-imp" aria-label="Import ${esc(plural)}">${head}
        ${imp.said || p.rodo ? `<p class="mf-imp-said">${esc(imp.said || p.rodo)}</p>` : ''}
        <p class="mf-imp-count"><b>${c.rows || 0} row${c.rows === 1 ? '' : 's'}</b> in ${esc(p.file?.name || 'your file')}${parts.length ? `: ${parts.join(' · ')}` : ''}.</p>
        <div class="ws-table-wrap"><table class="ws-table mf-imp-rows"><thead><tr>${cols.map(f => `<th>${esc(f.label)}</th>`).join('')}<th class="mf-imp-m"></th><th></th></tr></thead><tbody>${(p.sample || []).slice(0, 6).map(r => { const cells = cols.map(f => show(f, r.values?.[f.key], r)); return `<tr>${cells.map(c => `<td>${esc(c)}</td>`).join('')}<td class="mf-imp-m">${esc(cells.slice(1).filter(Boolean).join(' · '))}</td><td>${chip(STATUS_WORD[r.status] || [r.status, ''])}</td></tr>`; }).join('')}</tbody></table></div>
        <details class="mf-imp-more"><summary>Which column fills which field</summary><div class="mf-imp-map">${fields.map(f => `<label><span>${esc(f.label)}${f.required ? ' <small>needed</small>' : ''}</span>${pick(f)}</label>`).join('')}</div></details>
        ${p.problems?.length ? `<details class="mf-imp-more"><summary>${p.problems.length} row${p.problems.length === 1 ? '' : 's'} with a problem</summary><ul class="mf-imp-prob">${p.problems.slice(0, 30).map(x => `<li>Row ${esc(x.row)}: ${esc(x.why)}</li>`).join('')}</ul></details>` : ''}
        ${p.sameFile ? '<p class="mf-small">This exact file was imported here before. Import it again only if you mean to.</p>' : ''}${bad}
        <div class="ws-row"><button type="button" class="ws-btn primary" data-mf-imp="run" ${!go || imp.busy ? 'disabled' : ''}>${imp.busy ? 'Importing…' : go ? `Import ${go} ${go === 1 ? esc(one) : esc(plural)}` : 'Nothing new to import'}</button></div></section>`;
    }
    return `<section class="mf-imp" id="mf-imp" aria-label="Import ${esc(plural)}">${head}
      <p class="mf-sub">A spreadsheet (CSV or Excel), a PDF or a photo of your book. Rodo matches the columns, and you see every row before anything is saved.</p>
      <label class="mf-imp-pick${imp.busy ? ' busy' : ''}"><input type="file" id="mf-imp-file" class="vh" accept=".csv,.tsv,.txt,.xlsx,.pdf,image/png,image/jpeg,image/webp,image/heic" ${imp.busy ? 'disabled' : ''}><span>${imp.busy ? 'Reading your file…' : 'Choose a file'}</span></label>${bad}</section>`;
  }
  /* The whole file as the server's import reads it: CSV text up to its 330,000 characters, an Excel file
     as it is (the server turns it into a table), a PDF or a picture for Rodo to read. */
  async function importSource(f) {
    const name = f.name.slice(0, 120);
    const b64 = async () => { const bytes = new Uint8Array(await f.arrayBuffer()); let bin = ''; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(bin); };
    if (/\.xlsx$/i.test(name)) { if (f.size > 3e6) throw new Error('That Excel file is too large. Split it into smaller files.'); return { name, kind: 'xlsx', data: await b64() }; }
    if (/\.(csv|tsv|txt)$/i.test(name) || /^text\//.test(f.type)) {
      let text = await f.text();
      if (/\.tsv$/i.test(name)) text = text.split(/\r?\n/).map(l => l.split('\t').map(c => /[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c).join(',')).join('\n');
      if (!text.trim()) throw new Error('That file looks empty.');
      if (text.length > 330000) throw new Error('That file is too large to import at once. Split it into smaller files.');
      return { name, kind: 'table', text };
    }
    if (/\.xls$/i.test(name)) throw new Error('Older .xls files cannot be read here. Save it as .xlsx or CSV and choose that.');
    return window.BLAssistant.readAttachment(f, { pdf: true });
  }
  async function importRead(src) {
    const it = imp; if (!it || !A) return;
    it.busy = true; it.error = ''; A.draw();
    try {
      const f = src instanceof Blob ? await importSource(src) : src;
      const saved = f.kind === 'table' ? await A.call('/api/ws/data/files', { name: f.name, kind: 'table', text: f.text })
        : await A.call('/api/ws/data/convert', { app: it.app, entity: it.entity, name: f.name, kind: f.kind, data: f.data, mediaType: f.mediaType || '' });
      it.fileId = saved.file.id; it.said = saved.say || '';
      const p = await A.call('/api/ws/data/preview', { app: it.app, entity: it.entity, file: it.fileId });
      if (p.say && !p.counts) it.error = p.say; else { it.preview = p; it.step = 'preview'; }
    } catch (x) { if (!x.quiet) it.error = x.message || 'That file could not be read.'; }
    it.busy = false; if (imp === it) A.draw();
  }
  async function importRemap(mapping) {
    const it = imp; if (!it?.fileId) return;
    it.busy = true; A.draw();
    try { it.preview = await A.call('/api/ws/data/preview', { app: it.app, entity: it.entity, file: it.fileId, mapping }); }
    catch (x) { if (!x.quiet) it.error = x.message; }
    it.busy = false; if (imp === it) A.draw();
  }
  async function importRun() {
    const it = imp, p = it?.preview; if (!p) return;
    it.busy = true; it.error = ''; A.draw();
    try {
      const sum = modOf(it.app);
      if (sum?.gate?.length && (sum.data?.status ?? 'needed') === 'needed') await A.call(`/api/ws/data/setup/${encodeURIComponent(it.app)}`, { mode: 'import' });
      const done = await A.call('/api/ws/data/import', { app: it.app, entity: it.entity, file: it.fileId, ...(p.mapping && { mapping: p.mapping }), ...(p.sameFile && { again: true }) });
      // The owner saw the rows with problems before tapping Import, so the totals are accepted (as on the iPhone).
      if (done.import?.id) await A.call(`/api/ws/data/import/${encodeURIComponent(done.import.id)}/accept`, { acceptDifferences: true }).catch(() => {});
      it.done = done; it.step = 'done';
      V = await A.call('/api/ws/made'); window.BLDelivery?.reset();
    } catch (x) { if (!x.quiet) it.error = x.message; }
    it.busy = false; if (imp === it) A.draw();
  }
  async function importUndo() {
    const it = imp, id = it?.done?.import?.id; if (!id) return;
    it.busy = true; A.draw();
    try {
      const r = await A.call(`/api/ws/data/import/${encodeURIComponent(id)}/undo`, {});
      V = await A.call('/api/ws/made'); window.BLDelivery?.reset();
      imp = null; A.toast(r.manual?.length ? `Import undone, except ${r.manual.length} record${r.manual.length === 1 ? '' : 's'} changed since.` : 'Import undone.');
    } catch (x) { if (!x.quiet) it.error = x.message; }
    if (imp === it) it.busy = false; A.draw();
  }
  /* From Rodo's chat: the owner sent a list that one of their modules keeps. Opens the import with that file. */
  function importFile(app, entity, file) {
    imp = { app, entity, step: 'pick', ...(file && { pending: file }) };
    const hash = `#made?m=${encodeURIComponent(app)}&e=${encodeURIComponent(entity)}`;
    if (location.hash === hash) A?.draw(); else location.hash = hash;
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
    // Import stays open while the data setup waits for a file, also after an import was undone.
    const canImport = !preview && (A.owner?.() ?? true) && (canAdd || ['needed', 'importing'].includes(sum?.data?.status ?? 'needed'));
    const gated = !preview && sum?.gate?.length && !fresh ? `<div class="mf-sandbox mf-gate" role="note"><b>Not ready to use yet.</b> ${sum.gate.map(esc).join(' ')} <a class="ws-link" href="#delivery?tab=data">Set up its data</a></div>` : '';
    const banner = gated || (preview ? `<div class="mf-sandbox" role="note"><b>Test mode.</b> Records here are samples, kept apart from your real records, and removed when you switch the module on. <a class="ws-link" href="#made?d=${esc(m.key)}">Approve or change it</a></div>` : '');
    return `<div class="mf">${banner}${tabs}${e.intro ? `<p class="ws-lede">${esc(e.intro)}</p>` : ''}${counts}
      ${importView(m, e)}
      ${editing ? `<div class="mf-scrim" data-mf="cancel" aria-hidden="true"></div><div class="mf-sheet" role="dialog" aria-modal="true" aria-labelledby="mf-form-h" tabindex="-1"><button type="button" class="mf-sheet-x" data-mf="cancel" aria-label="Close">${CLOSE}</button>${form(m, e)}${editing !== 'new' && byId(editing) ? storyView(byId(editing), e) : ''}</div>` : ''}
      ${tilesView(m, e)}
      ${records(m.key, e.key).length ? `<div class="ws-tools"><label class="ws-filter-q"><span class="vh">Search</span><input type="search" id="mf-q" value="${esc(q)}" placeholder="Search ${esc(e.plural.toLowerCase())}"></label>${canImport ? '<button type="button" class="ws-btn ghost" data-mf="import">Import</button>' : ''}<button type="button" class="ws-btn ghost" data-mf="csv">Download CSV</button>${editing || !canAdd ? '' : `<button type="button" class="ws-btn primary" data-mf="new">${esc(e.add)}</button>`}</div>
        <div class="ws-table-wrap"><table class="ws-table ws-click mf-rows"><thead><tr>${shown.map(f => `<th>${esc(f.label)}</th>`).join('')}${e.period || e.due ? '<th></th>' : ''}<th class="mf-meta"></th><th class="mf-chev"><span class="vh">Open</span></th></tr></thead><tbody>${rows.map(r => { const cells = shown.map(f => show(f, r.values?.[f.key], r)); return `<tr data-mf-edit="${esc(r.id)}" tabindex="0">${cells.map(c => `<td>${esc(c)}</td>`).join('')}${e.period || e.due ? `<td class="mf-st">${chip(status(r, e))}</td>` : ''}<td class="mf-meta">${esc(cells.slice(1).filter(Boolean).join(' · '))}</td><td class="mf-chev" aria-hidden="true">${CHEVRON}</td></tr>`; }).join('') || `<tr><td colspan="${shown.length + 3}">Nothing matches your search.</td></tr>`}</tbody></table></div>`
        : editing || (imp?.app === m.key && imp?.entity === e.key) ? '' : `<div class="ws-empty"><p>${esc(e.empty || `No ${e.plural.toLowerCase()} yet.`)}</p>${canAdd ? `<div class="ws-row"><button type="button" class="ws-btn primary" data-mf="new" ${busy ? 'disabled' : ''}>${busy === `data:${m.key}` ? 'One moment…' : esc(e.add)}</button></div>` : ''}${canImport && !imp ? `<p><button type="button" class="ws-link" data-mf="import">Import from a file</button></p>` : ''}${errOnly()}</div>`}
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
    on('[data-mf=cancel]', () => { closeSheet(); err = ''; A.draw(); });
    // Import a file into this list (made.js "import a file into a list").
    on('[data-mf=import]', () => { const p = query(); imp = { app: p.get('m'), entity: p.get('e') || modOf(p.get('m'))?.spec?.entities?.[0]?.key, step: 'pick' }; editing = null; A.draw(); main.querySelector('#mf-imp')?.scrollIntoView({ block: 'nearest' }); });
    on('[data-mf-imp]', e => { const what = e.currentTarget.dataset.mfImp; if (what === 'close') { imp = null; A.draw(); } else if (what === 'run') importRun(); else if (what === 'undo') importUndo(); });
    main.querySelector('#mf-imp-file')?.addEventListener('change', ev => { const f = ev.target.files?.[0]; if (f) importRead(f); });
    main.querySelectorAll('[data-mf-map]').forEach(sel => sel.addEventListener('change', () => {
      const mapping = {};
      main.querySelectorAll('[data-mf-map]').forEach(x => { if (x.value !== '') mapping[x.dataset.mfMap] = Number(x.value); });
      importRemap(mapping);
    }));
    if (imp?.pending && imp.app === query().get('m')) { const f = imp.pending; delete imp.pending; importRead(f); }
    on('[data-mf=print]', () => window.print());
    on('[data-mf=csv]', () => { const p = query(), m = modOf(p.get('m'))?.spec, en = m && (m.entities.find(x => x.key === p.get('e')) || m.entities[0]); if (en) csv(m, en); });
    on('[data-mf-edit]', e => { editing = e.currentTarget.dataset.mfEdit; err = ''; A.draw(); main.querySelector('#mf-form input:not([type=hidden]), #mf-form select, #mf-form textarea')?.focus({ preventScroll: true }); });
    main.querySelector('.mf-sheet')?.addEventListener('keydown', ev => { if (ev.key === 'Escape') { closeSheet(); err = ''; A.draw(); } });
    // A record opened by a link (a chat source, a story) takes the focus too, so Escape closes it.
    const sheet = main.querySelector('.mf-sheet');
    if (!sheet) sheetFor = null;
    else if (sheetFor !== editing) { sheetFor = editing; if (!sheet.contains(document.activeElement)) sheet.focus({ preventScroll: true }); }
    // The record's story: loaded each time a record opens, then kept up to date in place (notes added or removed).
    if (!editing || editing === 'new') story = null;
    else if (main.querySelector('#mf-story-box') && story?.id !== editing) loadStory(editing);
    const noteForm = main.querySelector('#mf-note');
    noteForm?.addEventListener('submit', async ev => {
      ev.preventDefault();
      const input = noteForm.elements.text, text = input.value.trim(), id = editing, btn = noteForm.querySelector('button');
      if (!text || !byId(id) || btn.disabled) return;
      btn.disabled = true;
      try {
        const out = await A.call(`/api/ws/made/r/${encodeURIComponent(id)}/note`, { text });
        keepNotes(out.record); // Save keeps the record's latest revision
        if (editing === id) { input.value = ''; await loadStory(id); }
      } catch (x) { if (!x.quiet) A.toast(x.message || 'That note was not added. Please try again.'); }
      finally { btn.disabled = false; }
    });
    main.querySelector('#mf-story-box')?.addEventListener('click', async ev => {
      const del = ev.target.closest?.('[data-mf-note-del]'), id = editing;
      if (!del || !byId(id) || del.disabled) return;
      del.disabled = true;
      try { const out = await A.call(`/api/ws/made/r/${encodeURIComponent(id)}/note/${encodeURIComponent(del.dataset.mfNoteDel)}/delete`, {}); keepNotes(out.record); A.toast('Note removed.'); }
      catch (x) { if (!x.quiet) A.toast(x.message || 'That note was not removed. Please try again.'); }
      if (editing === id) loadStory(id);
    });
    on('[data-mf-story=ask]', () => {
      const rec = byId(editing), en = rec && entityOfRec(rec);
      if (!rec) return;
      window.BLAssistant?.draft?.(`About “${titleOf(rec, en)}” (${en?.name || 'record'}): `);
      location.hash = '#rodo';
    });
    main.querySelectorAll('[data-mf-edit]').forEach(tr => tr.addEventListener('keydown', e => { if (e.key === 'Enter') tr.click(); }));
    on('[data-mf-del]', e => {
      const rec = byId(e.currentTarget.dataset.mfDel);
      if (!rec) return;
      act('delete', async () => { await A.call(`/api/ws/made/r/${encodeURIComponent(rec.id)}/delete`, { revision: rec.revision }); V.records = V.records.filter(r => r.id !== rec.id); closeSheet(); A.toast('Deleted.'); });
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
        upsert(out.record); if (out.copy) upsert(out.copy); closeSheet(); A.toast(out.note ? `Saved. ${out.note}` : 'Saved.');
      });
    });
  }
  const setChange = v => { change = v; };

  window.BLMade = { page, after, launcher, title, asked, importFile, reset: () => { imp = null; story = null; clearTimeout(poll); poll = null; clearTimeout(runPoll); runPoll = null; ask = null; V = null; editing = null; q = ''; err = ''; confirmRetire = ''; } };
})();
