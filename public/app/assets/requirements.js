/* "Your system": Rodo's requirements interview (server/requirements.js). Loaded before workspace.js;
   the workspace calls window.BLInterview with a small API (call, draw, toast, avatar, readFile…).
   Steps: Rodo's expert read → the owner confirms the kind of system → topic by topic, one question
   at a time, with sample files (CSV, Excel, PDF, photo) → each noted requirement checked one by one,
   with a word of thanks along the way → sent to the team; the tiny core is open meanwhile. */
(() => {
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const para = t => String(t || '').split(/\n{2,}/).map(p => `<p>${esc(p).replace(/\n/g, '<br>')}</p>`).join('');
  /* Every kind the interview notes (REQ_KINDS in server/requirements.js). A kind missing here was never
     shown for checking, so its notes stayed unchecked (17 Dec 2026: rules, data sources, integrations). */
  const KIND_ORDER = ['module', 'workflow', 'rule', 'document', 'report', 'question', 'access', 'data_source', 'integration', 'open_question', 'file'];
  const KIND_LABEL = { module: 'Modules', workflow: 'Workflows', rule: 'Business rules', document: 'Documents', report: 'Reports', question: 'Questions for BaseLattice', access: 'Team and access', data_source: 'Where your records come from', integration: 'Connections to other systems', open_question: 'Still to clarify', file: 'Bulk import plan' };
  const KIND_ONE = { module: 'Module', workflow: 'Workflow', rule: 'Business rule', document: 'Document', report: 'Report', question: 'Question for BaseLattice', access: 'Team and access', data_source: 'Where records come from', integration: 'Connection', open_question: 'Still to clarify', file: 'File to bring in' };
  const SYSTEM_ORDER = ['erp', 'crm', 'projects', 'team', 'pa'];
  const touch = () => matchMedia('(hover: none)').matches;

  let A = null, V = null, loading = false, busy = '', err = '', draft = '', file = null, picked = null, decided = [], again = null;

  async function act(kind, fn) {
    if (busy) return;
    busy = kind; err = ''; again = () => act(kind, fn); A.draw();
    try { await fn(); again = null; }
    catch (x) { if (!x.quiet) err = x.message; }
    finally { busy = ''; A.draw(); }
  }
  const post = async (path, body = {}) => { V = await A.call(path, body); };
  async function load() {
    loading = true;
    try { V = await A.call('/api/ws/interview'); err = ''; }
    catch (x) { if (!x.quiet) err = x.message; }
    finally { loading = false; }
    if (V?.status === 'new' && V.stage === 'pilot') act('read', () => post('/api/ws/interview/start')); else A.draw();
  }

  const rodo = (html, cls = '') => `<div class="sy-b ${cls}">${html}</div>`;
  let restartAsk = false;
  const restartRow = () => restartAsk
    ? `<div class="sy-restart" role="group" aria-label="Start again"><p class="ws-small">Start again from BaseLattice’s read of your business? Notes you have not checked yet are set aside; ones you agreed stay.</p><div class="sy-btns"><button type="button" class="ws-btn ghost" data-sy="restart-no">Keep going</button><button type="button" class="ws-btn" data-sy="restart-yes" ${busy ? 'disabled' : ''}>${busy === 'restart' ? 'Starting again…' : 'Start again'}</button></div></div>`
    : `<p class="sy-restart"><button type="button" class="ws-link" data-sy="restart" ${busy ? 'disabled' : ''}>Not what you need? Start again</button></p>`;
  const thinking = text => `<div class="sy-think" role="status">${A.avatar(30)}<span>${esc(text)}</span><i></i><i></i><i></i></div>`;
  const errorRow = () => err ? `<p class="sy-err" role="alert">${esc(err)}${again ? ' <button type="button" class="ws-link" data-sy="retry">Try again</button>' : ''}</p>` : '';
  const crumbs = at => `<ol class="sy-crumbs" aria-label="Where you are">${['Your business', 'Your system', 'Team prepares'].map((l, i) => `<li class="${i < at ? 'done' : i === at ? 'now' : ''}">${i < at ? '✓ ' : ''}${esc(l)}</li>`).join('')}</ol>`;

  /* ---------- 1 · Rodo's read, and the kind of system ---------- */
  function kindView() {
    if (!picked) picked = new Set([V.read?.pick].filter(Boolean));
    const keys = SYSTEM_ORDER.filter(k => V.systems[k]);
    return `<div class="sy sy-kind">${crumbs(1)}
      <div class="sy-head">${A.avatar(56)}<div><p class="ws-eyebrow">Your system · step 1</p><h2>What should we build for you?</h2></div></div>
      ${rodo(`<p>Thank you for the first interview${V.business ? `, ${esc(V.business)}` : ''}. Before I set anything up, I want to be sure we build the right thing.</p>`)}
      ${V.read ? rodo(`<p class="sy-k">My read, from our first talk</p>${para(V.read.text)}`, 'sy-read') : ''}
      <p class="sy-q">What are you mainly looking for? Pick one, or more than one.</p>
      <div class="sy-kinds" role="group" aria-label="Kind of system">${keys.map(k => `<button type="button" class="sy-kindbtn${picked.has(k) ? ' on' : ''}" data-sy-kind="${k}" aria-pressed="${picked.has(k)}"><b>${esc(V.systems[k].label)}</b><span>${esc(V.systems[k].note)}</span>${k === V.read?.pick ? '<em>BaseLattice’s pick</em>' : ''}</button>`).join('')}
        <button type="button" class="sy-kindbtn ghost" data-sy-kind="unsure"><b>Not sure</b><span>${V.read?.pick ? 'Go with BaseLattice’s pick. You can add more later.' : 'BaseLattice asks a few questions to work it out with you.'}</span></button></div>
      ${errorRow()}
      <div class="sy-foot"><button type="button" class="ws-btn primary" data-sy="kind-go" ${picked.size && !busy ? '' : 'disabled'}>${busy === 'kind' ? 'Starting…' : picked.size > 1 ? 'Yes, these' : 'Yes, that’s it'}</button></div>
      ${busy === 'kind' ? thinking('BaseLattice is getting its first question ready…') : ''}</div>`;
  }

  /* ---------- 2 · the interview ---------- */
  function notesHtml() {
    const items = V.requirements.filter(r => r.status !== 'removed');
    const groups = KIND_ORDER.map(k => [k, items.filter(r => r.kind === k)]).filter(([, l]) => l.length);
    return `<p class="sy-notes-h">Your requirements so far</p><p class="ws-small">${items.length ? `${items.length} noted. You’ll check each one before anything is sent.` : 'BaseLattice notes what you need here as you talk.'}</p>
      ${groups.map(([k, list]) => `<p class="sy-g">${esc(KIND_LABEL[k])}</p>${list.map(r => `<div class="sy-n${k === 'file' ? ' file' : ''}"><b>${esc(r.title)}</b>${r.details ? `<small>${esc(r.details.length > 110 ? `${r.details.slice(0, 107)}…` : r.details)}</small>` : ''}${r.status === 'agreed' ? '<span class="sy-ok" aria-label="Checked">✓</span>' : ''}</div>`).join('')}`).join('')}`;
  }
  function askView() {
    const topics = V.topics, done = topics.filter(t => t.done).length, now = topics.find(t => t.current);
    const last = V.turns.at(-1), options = !busy && last?.role === 'rodo' ? last.options || [] : [];
    const proposed = V.requirements.filter(r => r.status === 'proposed').length;
    const label = V.kinds.map(k => V.systems[k]?.label).filter(Boolean).join(' + ') || 'Working it out together';
    const log = V.turns.map((t, i) => t.role === 'rodo'
      ? `<div class="sy-turn rodo"><span class="sy-av">${i === 0 || V.turns[i - 1].role !== 'rodo' ? A.avatar(30) : ''}</span>${rodo(para(t.text))}</div>`
      : `<div class="sy-turn me"><div class="sy-me">${t.file ? `<span class="sy-file">${esc(t.file.name)}</span>` : ''}${para(t.text)}</div></div>`).join('');
    return `<div class="sy sy-ask">
      <aside class="sy-rail" aria-label="Interview topics"><div class="sy-rail-h">${A.avatar(34)}<div><b>Your system</b><span>${esc(label)}</span></div></div>
        <div class="sy-prog" role="progressbar" aria-label="Topics covered" aria-valuemin="0" aria-valuemax="${topics.length}" aria-valuenow="${done}"><i style="width:${Math.round(done / Math.max(1, topics.length) * 100)}%"></i></div>
        <ol class="sy-topics">${topics.map(t => `<li class="${t.done ? 'done' : t.current ? 'now' : ''}"><span>${t.done ? '✓' : ''}</span>${esc(t.label)}</li>`).join('')}</ol>
        <button type="button" class="ws-btn${proposed && !now ? ' primary' : ''}" data-sy="review" ${proposed && !busy ? '' : 'disabled'}>Check what we noted${proposed ? ` (${proposed})` : ''}</button>
        <p class="ws-small">Stop any time. Your answers are saved, and you can carry on later.</p>${restartRow()}</aside>
      <section class="sy-chat" aria-label="Interview with BaseLattice">
        <p class="sy-strip">${now ? `Topic ${done + 1} of ${topics.length} · ${esc(now.label)}` : 'All topics covered'}${proposed ? ` · <button type="button" class="ws-link" data-sy="review" ${busy ? 'disabled' : ''}>Check ${proposed} noted</button>` : ''}</p>
        <div class="sy-log" id="sy-log" aria-live="polite">${log}${busy === 'answer' ? thinking(file ? 'BaseLattice is reading your file…' : 'BaseLattice is thinking…') : ''}</div>
        ${options.length ? `<div class="sy-opts" role="group" aria-label="Quick answers">${options.map(o => `<button type="button" class="sy-opt" data-sy-opt="${esc(o)}">${esc(o)}</button>`).join('')}</div>` : ''}
        ${errorRow()}
        <form class="sy-input" id="sy-form">
          ${file ? `<p class="sy-chip"><span class="sy-file">${esc(file.name)}</span><span class="ws-small">${esc(file.label || '')}</span><button type="button" class="ws-link" data-sy="file-clear" aria-label="Remove ${esc(file.name)}">Remove</button></p>` : ''}
          <div class="sy-row"><label class="sy-attach" for="sy-file" title="Attach a sample"><span aria-hidden="true">+</span><span class="vh">Attach a sample</span></label><input id="sy-file" type="file" class="vh" accept=".csv,.tsv,.txt,.xlsx,.pdf,application/pdf,image/png,image/jpeg,image/webp,image/gif,image/heic">
            <textarea id="sy-text" rows="1" maxlength="2000" placeholder="${now ? 'Type your answer' : 'Anything else?'}" aria-label="Your answer">${esc(draft)}</textarea>
            <button class="ws-btn primary" type="submit" ${busy ? 'disabled' : ''}>Send</button></div>
        </form>
        ${now ? `<p class="sy-under"><button type="button" class="ws-link" data-sy="skip" ${busy ? 'disabled' : ''}>Skip this topic</button><span>Attach anything you use today, in any format: CSV, Excel, PDF or a phone photo.</span></p>` : ''}
      </section>
      <details class="sy-notes" ${matchMedia('(min-width: 1100px)').matches ? 'open' : ''}><summary>Your requirements so far (${V.requirements.filter(r => r.status !== 'removed').length})</summary>${notesHtml()}</details>
    </div>`;
  }

  /* ---------- 3 · one by one ---------- */
  function cheer(done, total) {
    if (done === 0) return `Let’s check these together, one at a time. ${total} to go, it only takes a few minutes.`;
    if (total - done === 1) return 'Last one. Nearly there.';
    if (done === Math.ceil(total / 2)) return 'Halfway there. Thank you for your patience. This is what makes the setup fit your business.';
    if (done === 1) return 'Good start. We’ll get this right together.';
    if (total >= 10 && done % 5 === 0) return `${done} checked. You’re doing great, keep going.`;
    return '';
  }
  const ordered = () => KIND_ORDER.flatMap(k => V.requirements.filter(r => r.kind === k && !(r.status === 'removed' && r.aside)));
  /* What Rodo set aside before the check (not the owner's own business, or a repeat): shown, and any can be put back. */
  function asideRow() {
    const list = V.requirements.filter(r => r.status === 'removed' && r.aside);
    if (!list.length) return '';
    return `<details class="sy-aside"><summary>${A.avatar(26)}<span>BaseLattice set aside ${list.length} ${list.length === 1 ? 'note that does' : 'notes that do'} not fit your business. See why</span></summary>
      <ul>${list.map(r => `<li><div><b>${esc(r.title)}</b><small>${esc(r.aside)}</small></div><button type="button" class="ws-link" data-sy-back="${esc(r.id)}" ${busy ? 'disabled' : ''}>Put back</button></li>`).join('')}</ul></details>`;
  }
  function reviewView() {
    const all = ordered(), total = all.length, open = all.filter(r => r.status === 'proposed'), done = total - open.length;
    const bar = `<div class="sy-prog big" role="progressbar" aria-label="Requirements checked" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${done}"><i style="width:${total ? Math.round(done / total * 100) : 100}%"></i></div>`;
    const head = `${crumbs(1)}<div class="sy-deck-h"><h2>Check your requirements</h2><span>${open.length ? `${done + 1} of ${total}` : `${total} checked`}</span></div>${bar}${asideRow()}`;
    if (!open.length) {
      const added = all.filter(r => r.status === 'agreed').length, later = all.filter(r => r.status === 'deferred').length, removed = total - added - later;
      return `<div class="sy sy-review">${head}
        <div class="sy-cheer">${A.avatar(40)}<p>All ${total} checked: ${added} added${later ? `, ${later} for later` : ''}${removed ? `, ${removed} removed` : ''}. Thank you for your patience. We worked this out together, and that’s what makes the setup right for you.</p></div>
        ${added ? `<div class="sy-card sy-build">${A.avatar(40)}<div><h3>Let BaseLattice build your modules now</h3><p>BaseLattice designs the modules you need from what you agreed: your names, your fields, your documents. You preview them and switch them on.</p><a class="ws-btn primary" href="#made?design=1">Build my modules</a></div></div>` : ''}
        <div class="sy-card done"><h3>Anything BaseLattice cannot build?</h3><p>Send the list to the BaseLattice team. They build what the modules cannot do yet and send you an estimated date.</p>
          ${errorRow()}
          <p class="sy-d">Read and approve the whole scope as a version, and download it as a PDF, in <a href="#delivery?tab=scope">Delivery &amp; data</a>.</p>
          <div class="sy-btns"><button type="button" class="ws-btn ghost" data-sy="resume" ${busy ? 'disabled' : ''}>Add something else</button><button type="button" class="ws-btn primary" data-sy="send" ${added && !busy ? '' : 'disabled'}>${busy === 'send' ? 'Sending…' : 'Send to the team'}</button></div>
          ${decided.length ? '<button type="button" class="ws-link" data-sy="back">Back to the last one</button>' : ''}</div></div>`;
    }
    const r = open[0], line = cheer(done, total);
    const past = decided.slice(-3).reverse();
    return `<div class="sy sy-review">${head}
      ${past.length ? `<ul class="sy-past">${past.map(p => `<li class="${p.ok ? 'sy-yes' : 'sy-no'}"><span>${p.ok ? '✓' : p.later ? '⏱' : '–'}</span><b>${esc(p.title)}</b></li>`).join('')}${decided.length > 3 ? `<li class="more">+${decided.length - 3} earlier</li>` : ''}</ul>` : ''}
      ${line ? `<div class="sy-cheer">${A.avatar(40)}<p>${esc(line)}</p></div>` : ''}
      <div class="sy-card"><p class="sy-ck"><span>${esc(KIND_ONE[r.kind] || 'Requirement')}</span><span>From the interview</span></p>
        <h3>${esc(r.title)}</h3>${r.details ? `<p class="sy-d">${esc(r.details)}</p>` : ''}
        ${r.why ? `<div class="sy-view">${A.avatar(28)}<p>${esc(r.why)}</p></div>` : '<p class="sy-q">Does your business need this?</p>'}
        ${errorRow()}
        <div class="sy-btns"><button type="button" class="ws-btn ghost" data-sy-dec="removed" data-id="${esc(r.id)}" ${busy ? 'disabled' : ''}>Remove</button><button type="button" class="ws-btn ghost" data-sy-dec="deferred" data-id="${esc(r.id)}" ${busy ? 'disabled' : ''} title="Keep it for a later phase">Later</button><button type="button" class="ws-btn primary" data-sy-dec="agreed" data-id="${esc(r.id)}" ${busy ? 'disabled' : ''}>Looks right</button></div>
        <p class="sy-links">${decided.length ? '<button type="button" class="ws-link" data-sy="back">‹ Back</button>' : '<span></span>'}<button type="button" class="ws-link" data-sy="resume">Add something else</button></p>${restartRow()}</div></div>`;
  }

  /* ---------- 4 · sent ---------- */
  function sentView() {
    const n = V.requirements.filter(r => r.status === 'agreed').length;
    return `<div class="sy sy-sent">${crumbs(2)}
      <div class="sy-sent-h">${A.avatar(56)}<div><h2>Your ${n} requirement${n === 1 ? ' is' : 's are'} with the team. Thank you${V.business ? `, ${esc(V.business)}` : ''}.</h2><p>The modules BaseLattice built for you are ready to use now. I’ll tell you when the team finishes the rest.</p></div></div>
      <ol class="sy-next"><li class="done"><span>✓</span>Requirements sent</li><li class="now"><span>2</span>The team prepares your modules and sends an estimated date</li><li><span>3</span>You check them</li><li><span>4</span>Press Start. Your free months begin</li></ol>
      <div class="sy-btns wrap"><a class="ws-btn primary" href="#made">Modules made for you</a><a class="ws-btn" href="#customers">Add customers</a><a class="ws-btn" href="#products">Add products</a><a class="ws-btn ghost" href="#setup">Track your setup</a></div>
      <p class="ws-small">Need a change? Ask BaseLattice. It goes to the team as a change request.</p></div>`;
  }

  function page(api) {
    A = api;
    if (!V) { if (!loading && !err) load(); return err ? `<div class="sy">${errorRow()}<button type="button" class="ws-btn" data-sy="reload">Try again</button></div>` : `<div class="sy">${thinking('Opening your interview…')}</div>`; }
    if (V.status === 'new') return `<div class="sy sy-kind">${crumbs(1)}${busy === 'read' ? thinking('BaseLattice is reading your first interview…') : ''}${errorRow()}${!busy && V.stage === 'pilot' ? '<button type="button" class="ws-btn primary" data-sy="start">Start</button>' : ''}${V.stage !== 'pilot' ? '<p>Your requirements were already sent. <a href="#setup">Track your setup</a>.</p>' : ''}</div>`;
    if (V.status === 'kind') return kindView();
    if (V.status === 'asking') return askView();
    if (V.status === 'review') return reviewView();
    return sentView();
  }

  async function send(text, attached) {
    if (busy) return;
    const body = { text };
    if (attached) body.file = attached.kind === 'table' ? { name: attached.name, kind: 'table', text: attached.text, cut: attached.cut === true } : { name: attached.name, kind: attached.kind, mediaType: attached.mediaType, data: attached.data };
    const keep = { draft, file };
    V.turns = [...V.turns, { role: 'owner', text: text || 'Here is a sample.', ...(attached && { file: { name: attached.name } }) }];
    draft = '';
    await act('answer', async () => {
      try { await post('/api/ws/interview/answer', body); file = null; }
      catch (x) { V.turns = V.turns.slice(0, -1); draft = keep.draft; file = keep.file; throw x; }
    });
  }

  function after(main, api) {
    A = api;
    const on = (sel, fn) => main.querySelectorAll(sel).forEach(b => b.addEventListener('click', fn));
    on('[data-sy=reload]', () => { err = ''; V = null; A.draw(); });
    on('[data-sy=start]', () => act('read', () => post('/api/ws/interview/start')));
    on('[data-sy=retry]', () => again?.());
    on('[data-sy-kind]', e => {
      const k = e.currentTarget.dataset.syKind;
      if (k === 'unsure') { act('kind', () => post('/api/ws/interview/kind', { kinds: ['unsure'] })); return; }
      picked.has(k) ? picked.delete(k) : picked.add(k); A.draw();
    });
    on('[data-sy=kind-go]', () => act('kind', () => post('/api/ws/interview/kind', { kinds: [...picked] })));
    on('[data-sy-opt]', e => send(e.currentTarget.dataset.syOpt, null));
    on('[data-sy=skip]', () => act('answer', () => post('/api/ws/interview/answer', { skip: true })));
    on('[data-sy=review]', () => act('review', async () => { await post('/api/ws/interview/review'); decided = []; }));
    on('[data-sy=resume]', () => act('resume', () => post('/api/ws/interview/resume')));
    on('[data-sy-back]', e => {
      const id = e.currentTarget.dataset.syBack, r = V.requirements.find(x => x.id === id);
      if (!r) return;
      act('decide', async () => {
        const rec = (await A.call(`/api/ws/r/requirement/${encodeURIComponent(id)}`, { status: 'proposed', aside: '', revision: r.revision })).record;
        A.upsert(rec); Object.assign(r, { status: rec.status, aside: '', revision: rec.revision });
      });
    });
    on('[data-sy=restart]', () => { restartAsk = true; A.draw(); });
    on('[data-sy=restart-no]', () => { restartAsk = false; A.draw(); });
    on('[data-sy=restart-yes]', () => act('restart', async () => { await post('/api/ws/interview/restart'); restartAsk = false; decided = []; picked = null; draft = ''; file = null; busy = 'read'; A.draw(); await post('/api/ws/interview/start'); }));
    on('[data-sy=file-clear]', () => { file = null; A.draw(); });
    on('[data-sy-dec]', e => {
      const id = e.currentTarget.dataset.id, status = e.currentTarget.dataset.syDec, r = V.requirements.find(x => x.id === id);
      if (!r) return;
      act('decide', async () => {
        const rec = (await A.call(`/api/ws/r/requirement/${encodeURIComponent(id)}`, { status, revision: r.revision })).record;
        A.upsert(rec); Object.assign(r, { status: rec.status, revision: rec.revision });
        decided.push({ id, title: r.title, ok: status === 'agreed', later: status === 'deferred' });
      });
    });
    on('[data-sy=back]', () => {
      const last = decided.at(-1), r = last && V.requirements.find(x => x.id === last.id);
      if (!r) return;
      act('decide', async () => {
        const rec = (await A.call(`/api/ws/r/requirement/${encodeURIComponent(r.id)}`, { status: 'proposed', revision: r.revision })).record;
        A.upsert(rec); Object.assign(r, { status: rec.status, revision: rec.revision }); decided.pop();
      });
    });
    on('[data-sy=send]', () => act('send', async () => {
      await A.call('/api/ws/journey/submit', {});
      await A.refreshJourney();
      V = await A.call('/api/ws/interview');
      A.toast('Thank you. We’ll review your setup and let you know when your modules are ready.');
    }));
    const form = main.querySelector('#sy-form'), ta = main.querySelector('#sy-text');
    if (form) {
      form.addEventListener('submit', e => { e.preventDefault(); const t = ta.value.trim(); if (!t && !file) { ta.focus(); return; } send(t, file); });
      const fit = () => { ta.style.height = 'auto'; ta.style.height = `${Math.min(160, ta.scrollHeight)}px`; };
      ta.addEventListener('input', () => { draft = ta.value; fit(); });
      if (draft) fit();
      ta.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !touch()) { e.preventDefault(); form.requestSubmit(); } });
      main.querySelector('#sy-file').addEventListener('change', async e => {
        const f = e.target.files[0]; e.target.value = '';
        if (!f) return;
        try { file = await A.readFile(f); err = ''; } catch (x) { err = x.message; }
        A.draw(); main.ownerDocument.querySelector('#sy-text')?.focus();
      });
      const log = main.querySelector('#sy-log');
      if (log) log.scrollTop = log.scrollHeight;
      if (!busy && !touch()) ta.focus({ preventScroll: true });
    }
    if (V?.status === 'review' && !busy) main.querySelector('[data-sy-dec=agreed], [data-sy=send]')?.focus({ preventScroll: true });
  }

  window.BLInterview = { page, after, status: () => V?.status || null, reset: () => { V = null; picked = null; decided = []; draft = ''; file = null; err = ''; } };
})();
