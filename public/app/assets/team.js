/* PILOT: the teammate page (/team). The web version of the iPhone app's teammate home
   (baselattice-app Features/Teammate): join with the code the owner shared, then see your own
   tasks, change their status, send notes (and a photo) to Rodo, and do the daily stand-up.
   Same routes as the app (server/team.js), same words. A teammate never sees anything else. */
(() => {
  const $ = id => document.getElementById(id);
  const main = $('tm-main'), bar = $('tm-bar');
  const ROUND = '/app/assets/rodo-round.svg';
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const SIGNED_OUT = 'Your sign-in has ended. Ask your manager for a new invitation code.';
  const STATUSES = [['todo', 'To do'], ['doing', 'Doing'], ['stuck', 'Stuck'], ['done', 'Done']];
  const NOTE_STATUS = { read: 'BaseLattice read it', added: 'Added to the workspace', dismissed: 'Not needed' };
  const QUESTIONS = [
    { say: 'Hey! How’s it going? What did you get done since we last talked?', key: 'done', label: 'Done since last time' },
    { say: 'Nice. And what are you working on today?', key: 'today', label: 'Today' },
    { say: 'Last one. Is anything in your way, or do you need help with something?', key: 'stuck', label: 'Anything stuck?' },
  ];
  const NOTHING = ['no', 'nope', 'nothing', 'none', 'not really', 'no blockers', 'nothing stuck', 'all good', 'no thanks'];
  const ICON = {
    plus: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>',
    mic: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg>',
    up: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5M6 11l6-6 6 6"/></svg>',
    x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>',
    note: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M4 5h16v11H9l-5 4z"/><path d="M8 9h8M8 12h5" stroke-linecap="round"/></svg>',
    check: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="m8 12 3 3 5-6"/></svg>',
    talk: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M4 5h16v11H9l-5 4z"/></svg>',
    person: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="8" r="3.5"/><path d="M5 20a7 7 0 0 1 14 0" stroke-linecap="round"/></svg>',
    flag: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M5 21V4h11l-2 4 2 4H5"/></svg>',
    cal: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4" stroke-linecap="round"/></svg>',
    checklist: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m4 7 2 2 3-4M4 15l2 2 3-4M13 8h7M13 16h7"/></svg>',
  };

  let home = null, showDone = false, closeMenu = null, sentAt = 0;
  // One listener for the account menu, however often the bar is drawn.
  document.addEventListener('click', e => closeMenu?.(e));

  /* ---------- the server ---------- */
  async function api(path, body) {
    let res;
    try {
      res = await fetch(path, body === undefined ? { credentials: 'same-origin' } : { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    } catch {
      const e = new Error('You’re offline. Check your connection and try again.'); e.network = true; throw e;
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { const e = new Error(data.error || 'Something went wrong. Please try again.'); e.status = res.status; throw e; }
    return data;
  }
  // Any request that finds the sign-in gone goes back to joining.
  const handle = err => { if (err.status === 401) { home = null; renderJoin({ message: SIGNED_OUT }); return true; } return false; };

  const localDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const localMinute = (d = new Date()) => `${localDay(d)}T${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

  function toast(text) {
    const t = $('tm-toast'); t.textContent = text; t.hidden = false;
    clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 3000);
  }

  /* ---------- start ---------- */
  async function boot() {
    const code = (new URLSearchParams(location.search).get('code') || '').trim().toUpperCase().replace(/[^A-Z0-9-]/g, '').slice(0, 20);
    try { home = await api('/api/pilot/member'); renderHome(); if (code) history.replaceState(null, '', '/team'); }
    catch (err) { if (err.status === 401 || err.status === 404) renderJoin({ code }); else renderProblem(err.message); }
  }

  function renderProblem(message) {
    bar.querySelector('.tm-who')?.remove(); bar.querySelector('.tm-me')?.remove();
    main.removeAttribute('aria-busy');
    main.innerHTML = `<div class="tm-join"><img class="tm-rodo" src="${ROUND}" alt=""><h1>Couldn’t open your tasks</h1><p class="lead">${esc(message)}</p><button class="tm-btn" id="tm-retry" type="button">Try again</button></div>`;
    $('tm-retry').onclick = () => { main.innerHTML = '<div class="tm-loading" role="status"><span class="tm-spin" aria-hidden="true"></span><p>Opening your tasks…</p></div>'; boot(); };
  }

  /* ---------- joining with the code ---------- */
  function renderJoin({ code = '', message = '' } = {}) {
    document.title = 'Join your team | BaseLattice';
    bar.querySelector('.tm-who')?.remove(); bar.querySelector('.tm-me')?.remove();
    main.removeAttribute('aria-busy');
    main.innerHTML = `<div class="tm-join">
      <img class="tm-rodo" src="${ROUND}" alt="">
      <h1>Join your team</h1>
      <p class="lead">Enter the code your manager shared with you.</p>
      <form id="tm-code-form" novalidate>
        <label class="sr" for="tm-code">Team code</label>
        <input class="tm-input code" id="tm-code" name="code" autocomplete="one-time-code" autocapitalize="characters" spellcheck="false" placeholder="Team code" value="${esc(code)}" maxlength="20" required>
        <p class="tm-err" id="tm-join-err" role="alert">${esc(message)}</p>
        <button class="tm-btn" id="tm-continue" type="submit">Continue</button>
      </form>
      <p class="tm-apps">You can also use the BaseLattice app for iPhone with the same code.</p>
    </div>`;
    const input = $('tm-code'), btn = $('tm-continue');
    const sync = () => { btn.disabled = !input.value.trim(); };
    input.addEventListener('input', sync); sync();
    $('tm-code-form').addEventListener('submit', e => { e.preventDefault(); check(input.value); });
    if (code && !message) check(code); else input.focus();
  }

  async function check(raw) {
    const code = raw.trim().toUpperCase(), err = $('tm-join-err'), btn = $('tm-continue');
    if (!code) return;
    busy(btn, true); err.textContent = '';
    try {
      const r = await api(`/api/pilot/team/join/check?code=${encodeURIComponent(code)}`);
      if (r.state === 'ok') return renderAgree(code, r);
      err.textContent = { used: 'This code has already been used. Ask your manager for a new one.', expired: 'This code has expired. Ask your manager for a new one.' }[r.state] || 'We could not find that code. Check it with your manager.';
    } catch (e) { err.textContent = e.message; }
    busy(btn, false);
  }

  function renderAgree(code, r) {
    const business = r.business || 'your team';
    const hi = r.name && !(r.role || '').toLowerCase().startsWith(r.name.toLowerCase()) ? `Hi ${r.name}. ` : '';
    main.innerHTML = `<div class="tm-join">
      <img class="tm-rodo" src="${ROUND}" alt="">
      <h1>Join ${esc(business)}</h1>
      <p class="lead">${esc(hi)}${r.role ? `You’re joining as ${esc(r.role)}. ` : ''}You’ll see the tasks that are yours and can send notes to BaseLattice, the team’s assistant.</p>
      <form id="tm-agree-form" novalidate>
        <label class="tm-check"><input type="checkbox" id="tm-agree"><span>I agree to the privacy notice. My notes are shared with ${esc(r.business || 'the business')} and read by BaseLattice, which uses AI.</span></label>
        <a class="tm-link" href="/privacy" target="_blank" rel="noopener">Read the privacy notice</a>
        <p class="tm-err" id="tm-join-err" role="alert"></p>
        <button class="tm-btn" id="tm-join" type="submit" disabled>Join the team</button>
        <button class="tm-btn ghost" id="tm-other" type="button">Use a different code</button>
      </form>
    </div>`;
    const agree = $('tm-agree'), btn = $('tm-join');
    agree.addEventListener('change', () => { btn.disabled = !agree.checked; });
    $('tm-other').onclick = () => renderJoin();
    $('tm-agree-form').addEventListener('submit', async e => {
      e.preventDefault();
      if (!agree.checked) return;
      busy(btn, true); $('tm-join-err').textContent = '';
      try { home = await api('/api/pilot/team/join', { code, agree: true }); history.replaceState(null, '', '/team'); window.blLog?.('team_join'); renderHome(); }
      catch (err) { $('tm-join-err').textContent = err.message; busy(btn, false); }
    });
  }

  function busy(btn, on) {
    if (!btn) return;
    if (on) { btn.dataset.label = btn.textContent; btn.disabled = true; btn.innerHTML = '<span class="tm-spin" aria-hidden="true"></span>'; btn.setAttribute('aria-busy', 'true'); }
    else { btn.disabled = false; btn.textContent = btn.dataset.label || btn.textContent; btn.removeAttribute('aria-busy'); }
  }

  /* ---------- home ---------- */
  const firstName = m => (m.name && m.name.toLowerCase() !== (m.role || '').toLowerCase() ? m.name.split(/\s+/)[0] : '');
  const memberLine = m => (m.role && m.role.toLowerCase() !== m.name.toLowerCase() ? `${m.name} · ${m.role}` : m.name);
  const initials = name => (name || '').split(/\s+/).slice(0, 2).map(p => p[0] || '').join('').toUpperCase() || '?';
  const open = () => (home.tasks || []).filter(t => t.status !== 'done').sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999'));
  const done = () => (home.tasks || []).filter(t => t.status === 'done');
  const myStandup = () => (home.standups || []).find(s => s.date === localDay());

  async function reload() {
    try { home = await api('/api/pilot/member'); renderHome({ keep: true }); }
    catch (err) { if (!handle(err)) toast(err.message); }
  }

  function renderBar() {
    bar.querySelector('.tm-who')?.remove(); bar.querySelector('.tm-me')?.remove();
    const who = document.createElement('div'); who.className = 'tm-who';
    who.innerHTML = `<b>${esc(home.business)}</b><span>${esc(memberLine(home.member))}</span>`;
    const me = document.createElement('div'); me.className = 'tm-me';
    me.innerHTML = `<button class="tm-avatar" id="tm-avatar" type="button" aria-haspopup="menu" aria-expanded="false" aria-label="Your account">${esc(initials(home.member.name))}</button>
      <div class="tm-menu" id="tm-menu" role="menu" hidden>
        <p>${esc(memberLine(home.member))}</p>
        <button type="button" role="menuitem" id="tm-signout">Sign out</button>
        <button type="button" role="menuitem" class="danger" id="tm-leave">Leave and delete my access</button>
      </div>`;
    bar.querySelector('.tm-brand').after(who); who.after(me);
    const btn = $('tm-avatar'), menu = $('tm-menu');
    const close = () => { menu.hidden = true; btn.setAttribute('aria-expanded', 'false'); };
    btn.onclick = e => { e.stopPropagation(); menu.hidden = !menu.hidden; btn.setAttribute('aria-expanded', String(!menu.hidden)); if (!menu.hidden) menu.querySelector('button').focus(); };
    closeMenu = e => { if (!me.contains(e.target)) close(); };
    me.addEventListener('keydown', e => { if (e.key === 'Escape') { close(); btn.focus(); } });
    $('tm-signout').onclick = async () => { close(); await api('/api/pilot/member/logout', {}).catch(() => {}); home = null; renderJoin({ message: 'You’re signed out. Enter a new code from your manager to sign in again.' }); };
    $('tm-leave').onclick = () => { close(); confirmLeave(); };
  }

  function renderHome({ keep = false } = {}) {
    document.title = `${home.business} | BaseLattice`;
    renderBar();
    main.removeAttribute('aria-busy');
    // Keep what is being typed in the big box when the page redraws after a change.
    const typed = keep ? main.querySelector('#tm-home-box textarea')?.value || '' : '';
    const hi = firstName(home.member) ? `Hi ${firstName(home.member)}. ` : '';
    main.innerHTML = `
      <section class="tm-hero">
        <img class="tm-rodo" src="${ROUND}" alt="">
        <p class="tm-eyebrow">BaseLattice · your team’s assistant</p>
        <h1>Tell BaseLattice what happened.</h1>
        <p>${esc(hi)}An update, a problem or a photo of a receipt. BaseLattice reads it and suggests updates; ${esc(home.business)} decides what is saved.</p>
      </section>
      ${Array.isArray(home.standups) ? standupCard() : ''}
      <div id="tm-home-box"></div>
      <div id="tm-home-sent">${Date.now() - sentAt < 3000 ? `<p class="tm-sent">${ICON.check.replace('<svg', '<svg width="18" height="18"')} Sent to BaseLattice</p>` : ''}</div>
      <section class="tm-section" aria-labelledby="tm-tasks-h">${tasksHtml()}</section>
      ${notesHtml()}
      ${roleHtml()}
      ${planHtml()}`;
    const box = noteBox({ placeholder: 'What happened today?', label: 'Note to BaseLattice', big: true, onSend: async (text, photo) => {
      const ok = await sendNote(text, photo, null, box.error);
      // "Sent to Rodo" for three seconds; the page redraws when the notes come back, so it is drawn from sentAt.
      if (ok) { sentAt = Date.now(); const s = $('tm-home-sent'); s.innerHTML = `<p class="tm-sent">${ICON.check.replace('<svg', '<svg width="18" height="18"')} Sent to BaseLattice</p>`; setTimeout(() => { const n = $('tm-home-sent'); if (n) n.innerHTML = ''; }, 3000); }
      return ok;
    } });
    $('tm-home-box').append(box.el);
    if (typed) box.set(typed);
    wireTasks();
    $('tm-standup')?.addEventListener('click', openStandup);
  }

  function standupCard() {
    const s = myStandup();
    if (s) {
      const line = s.today || s.done || s.stuck;
      return `<button class="tm-standup noted" id="tm-standup" type="button"><span class="tm-icon">${ICON.check}</span><span class="tm-grow"><b>Today’s stand-up is noted</b><small>${esc(line)}</small></span><em>Change</em></button>`;
    }
    return `<button class="tm-standup" id="tm-standup" type="button"><span class="tm-icon">${ICON.talk}</span><span class="tm-grow"><b>Today’s stand-up</b><small>Three quick questions</small></span><em>Start</em></button>`;
  }

  function tasksHtml() {
    const list = open(), finished = done();
    return `<h2 class="tm-eyebrow" id="tm-tasks-h">Your tasks ${list.length ? `<span class="tm-count">${list.length}</span>` : ''}</h2>
      <div class="tm-tasks">
        ${list.length ? '' : `<div class="tm-card tm-row"><span class="tm-icon">${ICON.check}</span><span><b>Nothing open for you right now.</b><small>When a task is yours, it shows here.</small></span></div>`}
        ${list.map(taskHtml).join('')}
        ${finished.length ? `<button class="tm-done-toggle" id="tm-done-toggle" type="button" aria-expanded="${showDone}" aria-controls="tm-done-list">Done (${finished.length}) <i aria-hidden="true"></i></button>
          <div class="tm-tasks" id="tm-done-list" ${showDone ? '' : 'hidden'}>${finished.map(taskHtml).join('')}</div>` : ''}
      </div>`;
  }

  function taskHtml(t) {
    const late = t.due && t.status !== 'done' && t.due < localDay();
    const due = t.due ? new Date(`${t.due}T12:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : '';
    return `<article class="tm-task ${t.status === 'done' ? 'done' : ''}" data-id="${esc(t.id)}">
      <div class="tm-task-top"><h3>${esc(t.title || 'Task')}</h3>
        <button class="tm-note-btn" type="button" data-note="${esc(t.id)}" aria-label="Send a note about this task">${ICON.note}</button></div>
      ${t.notes ? `<p>${esc(t.notes)}</p>` : ''}
      <div class="tm-chips">
        <label class="tm-status" data-s="${esc(t.status)}"><span class="sr">Status of ${esc(t.title)}</span>
          <select data-status="${esc(t.id)}">${STATUSES.map(([v, l]) => `<option value="${v}" ${v === t.status ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
        ${due ? `<span class="tm-due ${late ? 'late' : ''}">${ICON.cal} Due ${esc(due)}</span>` : ''}
      </div>
    </article>`;
  }

  function wireTasks() {
    $('tm-done-toggle')?.addEventListener('click', e => { showDone = !showDone; e.currentTarget.setAttribute('aria-expanded', String(showDone)); $('tm-done-list').hidden = !showDone; });
    main.querySelectorAll('[data-status]').forEach(sel => sel.addEventListener('change', async () => {
      const task = home.tasks.find(t => t.id === sel.dataset.status);
      sel.parentElement.dataset.s = sel.value; sel.disabled = true;
      try {
        await api(`/api/pilot/member/tasks/${encodeURIComponent(task.id)}`, { status: sel.value, ...(Number.isInteger(task.revision) ? { revision: task.revision } : {}) });
        if (sel.value === 'done') toast('Nice work. Marked done.');
      } catch (err) { if (handle(err)) return; toast(err.message); }
      reload();
    }));
    main.querySelectorAll('[data-note]').forEach(b => b.addEventListener('click', () => openComposer(home.tasks.find(t => t.id === b.dataset.note))));
  }

  function notesHtml() {
    const notes = home.notes || [];
    if (!notes.length) return '';
    const rel = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });
    const when = iso => {
      const s = (Date.parse(iso) - Date.now()) / 1000;
      if (!Number.isFinite(s)) return '';
      const a = Math.abs(s);
      return a < 60 ? rel.format(0, 'second') : a < 3600 ? rel.format(Math.round(s / 60), 'minute') : a < 86400 ? rel.format(Math.round(s / 3600), 'hour') : rel.format(Math.round(s / 86400), 'day');
    };
    return `<section class="tm-section" aria-labelledby="tm-notes-h"><h2 class="tm-eyebrow" id="tm-notes-h">Your notes to BaseLattice</h2>
      <div class="tm-notes">${notes.map(n => `<div class="tm-bubble-wrap">
        <div class="tm-bubble">${n.hasPhoto ? '<span class="tm-ph">Photo</span>' : ''}${esc(n.text)}</div>
        <div class="tm-bubble-meta ${esc(n.status)}">${esc(NOTE_STATUS[n.status] || 'Sent')}${when(n.createdAt) ? ` · ${esc(when(n.createdAt))}` : ''}</div>
      </div>`).join('')}</div></section>`;
  }

  function roleHtml() {
    const role = home.member.role, match = role && (home.roles || []).find(r => (r.role || '').toLowerCase() === role.toLowerCase());
    if (!match?.responsibilities) return '';
    return `<section class="tm-section"><h2 class="tm-eyebrow">Your role</h2>
      <div class="tm-card tm-row"><span class="tm-icon">${ICON.person}</span><span><b>${esc(match.role)}</b><small>${esc(match.responsibilities)}</small></span></div></section>`;
  }

  function planHtml() {
    const wf = home.workflow;
    if (!wf) return '';
    return `<section class="tm-section"><h2 class="tm-eyebrow">What the team is working on</h2>
      <div class="tm-card tm-row"><span class="tm-icon">${ICON.flag}</span><span><b>${esc(wf.name)}</b>${wf.why ? `<small>${esc(wf.why)}</small>` : ''}</span></div></section>`;
  }

  /* ---------- the message box: text, a photo, the mic and a round send button ---------- */
  function noteBox({ placeholder, label, big, onSend }) {
    const el = document.createElement('div');
    const canMic = !!window.Voice?.canListen;
    el.innerHTML = `<div class="tm-box">
        <div class="tm-photo" hidden><img alt=""><span>Photo attached</span><button type="button" aria-label="Remove the photo">${ICON.x}</button></div>
        <textarea rows="${big ? 3 : 2}" placeholder="${esc(placeholder)}" maxlength="2000" aria-label="${esc(label)}"></textarea>
        <div class="tm-tools">
          <label class="tm-tool" aria-label="Add a photo" title="Add a photo">${ICON.plus}<input class="sr" type="file" accept="image/*"></label>
          <span class="tm-grow"></span>
          ${canMic ? `<button class="tm-tool tm-mic" type="button" aria-label="Dictate a note">${ICON.mic}</button>` : ''}
          <button class="tm-send" type="button" aria-label="Send" disabled>${ICON.up}</button>
        </div>
      </div>
      <p class="tm-hint" hidden>Your browser turns your speech into text; only the text is sent.</p>
      <p class="tm-err" role="alert"></p>`;
    const ta = el.querySelector('textarea'), send = el.querySelector('.tm-send'), file = el.querySelector('input[type=file]');
    const chip = el.querySelector('.tm-photo'), mic = el.querySelector('.tm-mic'), hint = el.querySelector('.tm-hint'), err = el.querySelector('.tm-err');
    let photo = null, sending = false, listening = false;
    const grow = () => { ta.style.height = 'auto'; ta.style.height = `${Math.min(ta.scrollHeight, 240)}px`; };
    const sync = () => { const ready = !sending && (ta.value.trim() || photo); send.disabled = !ready; send.classList.toggle('ready', !!ready); };
    ta.addEventListener('input', () => { grow(); sync(); });
    // Enter sends on a computer; on a phone the return key makes a new line.
    ta.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && matchMedia('(hover:hover) and (pointer:fine)').matches) { e.preventDefault(); if (!send.disabled) send.click(); } });
    file.addEventListener('change', async () => {
      const f = file.files[0]; file.value = '';
      if (!f) return;
      err.textContent = '';
      try { photo = await prepPhoto(f); chip.querySelector('img').src = `data:image/jpeg;base64,${photo}`; chip.hidden = false; sync(); }
      catch (e) { err.textContent = e.message; }
    });
    chip.querySelector('button').onclick = () => { photo = null; chip.hidden = true; sync(); };
    mic?.addEventListener('click', () => {
      if (listening) { window.Voice.stop(); return; }
      const before = ta.value.trim() ? `${ta.value.trim()} ` : '';
      const ok = window.Voice.listen({
        onText: (f, i) => { ta.value = before + f + (i ? ` ${i}` : ''); grow(); sync(); },
        onEnd: () => setListening(false),
        onError: code => { setListening(false); if (code !== 'aborted') err.textContent = code === 'not-allowed' || code === 'service-not-allowed' ? 'Allow the microphone for this site to dictate, or type your note.' : code === 'no-input' ? 'I didn’t hear anything. Tap the mic to try again, or type your note.' : 'Dictation stopped. Please try again or type your note.'; },
      });
      if (ok) { err.textContent = ''; setListening(true); }
    });
    function setListening(on) {
      listening = on;
      if (!mic) return;
      mic.classList.toggle('on', on); mic.setAttribute('aria-label', on ? 'Stop dictation' : 'Dictate a note');
      hint.hidden = !on; ta.placeholder = on ? 'Listening… tap the mic again to stop' : placeholder;
    }
    send.addEventListener('click', async () => {
      if (listening) window.Voice.stop();
      if (send.disabled) return;
      sending = true; sync(); send.innerHTML = '<span class="tm-spin" style="width:18px;height:18px;border-width:2px" aria-hidden="true"></span>'; send.setAttribute('aria-label', 'Sending');
      err.textContent = '';
      const ok = await onSend(ta.value.trim(), photo);
      sending = false; send.innerHTML = ICON.up; send.setAttribute('aria-label', 'Send');
      if (ok) { ta.value = ''; photo = null; chip.hidden = true; grow(); }
      sync();
    });
    return { el, error: err, focus: () => ta.focus(), set: v => { ta.value = v; grow(); sync(); } };
  }

  /* A photo as JPEG, no wider than 1600 px and small enough for the server (1.5 MB of base64). */
  async function prepPhoto(file) {
    if (!file.type.startsWith('image/')) throw new Error('Attach a photo.');
    let img;
    try { img = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
    catch {
      img = await new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('That photo could not be read. Try another one.')); i.src = URL.createObjectURL(file); });
    }
    for (const [side, quality] of [[1600, 0.82], [1280, 0.75], [1024, 0.7], [800, 0.65]]) {
      const scale = Math.min(1, side / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      const data = c.toDataURL('image/jpeg', quality).split(',')[1];
      if (data.length < 1.4e6) return data;
    }
    throw new Error('That picture is too large. Try a smaller photo or a screenshot.');
  }

  async function sendNote(text, photo, taskId, errEl) {
    errEl.textContent = '';
    try {
      await api('/api/pilot/member/notes', { text, now: localMinute(), ...(taskId ? { taskId } : {}), ...(photo ? { file: { kind: 'image', name: 'photo.jpg', mediaType: 'image/jpeg', data: photo } } : {}) });
      window.blLog?.('team_note');
      reload();
      return true;
    } catch (err) { if (!handle(err)) errEl.textContent = err.message; return false; }
  }

  /* ---------- sheets ---------- */
  function sheet(title, { save } = {}) {
    const d = document.createElement('dialog');
    d.className = 'tm-sheet';
    d.setAttribute('aria-label', title);
    d.innerHTML = `<div class="tm-sheet-in"><div class="tm-sheet-top">
        <button class="tm-tool" type="button" data-close aria-label="Close">${ICON.x}</button>
        <h2>${esc(title)}</h2>${save ? `<button class="tm-save" type="button" data-save disabled>${esc(save)}</button>` : '<span style="width:44px"></span>'}
      </div><div class="tm-sheet-body"></div></div>`;
    document.body.append(d);
    const close = () => { d.close(); };
    d.querySelector('[data-close]').onclick = close;
    d.addEventListener('close', () => { window.Voice?.abort?.(); d.remove(); });
    d.addEventListener('click', e => { if (e.target === d) close(); });
    d.showModal();
    return { d, body: d.querySelector('.tm-sheet-body'), save: d.querySelector('[data-save]'), close };
  }

  // A note for Rodo about one task.
  function openComposer(task) {
    const s = sheet('Note to BaseLattice', { save: 'Send' });
    s.body.innerHTML = `${task ? `<div class="tm-about"><span class="tm-icon">${ICON.checklist}</span><span><small>About this task</small><b>${esc(task.title)}</b></span></div>` : ''}
      <div class="tm-ask"><img src="${ROUND}" alt=""><p>${task ? 'How is this going? Tell me what happened, what you need, or add a photo.' : 'What happened? Tell me in your own words, or add a photo.'}</p></div>
      <div id="tm-compose-box"></div>
      <p class="tm-fine">BaseLattice reads your note and suggests updates. ${esc(home.business || 'Your manager')} decides what is saved.</p>`;
    const box = noteBox({ placeholder: 'Write your note…', label: 'Note to BaseLattice', big: true, onSend: async (text, photo) => {
      const ok = await sendNote(text, photo, task?.id, box.error);
      if (ok) { s.close(); toast('Sent to BaseLattice'); }
      return ok;
    } });
    s.body.querySelector('#tm-compose-box').append(box.el);
    // The top Send does what the round button does.
    const round = box.el.querySelector('.tm-send');
    new MutationObserver(() => { s.save.disabled = round.disabled; }).observe(round, { attributes: true, attributeFilter: ['disabled'] });
    s.save.onclick = () => round.click();
    box.focus();
  }

  // The daily stand-up: three questions, one at a time, then what was noted to change and save.
  function openStandup() {
    const noted = myStandup();
    const s = sheet('Your stand-up');
    const draft = { done: noted?.done || '', today: noted?.today || '', stuck: noted?.stuck || '' };
    let step = noted ? QUESTIONS.length : 0;
    const title = s.d.querySelector('h2');

    function ask() {
      if (step >= QUESTIONS.length) return review();
      const q = QUESTIONS[step];
      title.textContent = `${step + 1} of ${QUESTIONS.length}`;
      s.body.innerHTML = `<div class="tm-q"><img class="tm-rodo" src="${ROUND}" alt=""><h3 id="tm-q-h">${esc(q.say)}</h3></div><div id="tm-q-box"></div>`;
      const box = noteBox({ placeholder: 'Type your answer', label: q.label, big: false, onSend: async text => {
        const plain = text.toLowerCase().replace(/[.!]+$/, '').trim();
        draft[q.key] = q.key === 'stuck' && NOTHING.includes(plain) ? '' : text;
        step += 1; ask();
        return true;
      } });
      // Answers only: no photo here (as in the app, files go to Rodo's chat).
      box.el.querySelector('label.tm-tool').remove();
      box.el.querySelector('.tm-send').setAttribute('aria-label', step === QUESTIONS.length - 1 ? 'Finish' : 'Next');
      s.body.querySelector('#tm-q-box').append(box.el);
      box.focus();
    }

    function review() {
      title.textContent = 'Your stand-up';
      s.body.innerHTML = `<p>${noted ? 'Change anything, then save.' : 'Thanks! Here’s what I noted. Change anything, then save.'}</p>
        ${QUESTIONS.map(q => `<label class="tm-field"><span>${esc(q.label)}</span><textarea data-k="${q.key}" rows="2" maxlength="1000">${esc(draft[q.key])}</textarea></label>`).join('')}
        <p class="tm-err" id="tm-su-err" role="alert"></p>
        <div class="tm-stack"><button class="tm-btn" id="tm-su-save" type="button">Save stand-up</button><button class="tm-btn ghost" id="tm-su-again" type="button">Start again</button></div>`;
      s.body.querySelectorAll('textarea').forEach(t => t.addEventListener('input', () => { draft[t.dataset.k] = t.value; }));
      $('tm-su-again').onclick = () => { draft.done = draft.today = draft.stuck = ''; step = 0; ask(); };
      $('tm-su-save').onclick = async e => {
        const btn = e.currentTarget, err = $('tm-su-err');
        if (!draft.done.trim() && !draft.today.trim() && !draft.stuck.trim()) { err.textContent = 'Write at least one line.'; return; }
        busy(btn, true); err.textContent = '';
        try {
          await api('/api/pilot/member/standup', { date: localDay(), done: draft.done.trim(), today: draft.today.trim(), stuck: draft.stuck.trim() });
          window.blLog?.('team_standup');
          s.close(); toast('Stand-up saved'); reload();
        } catch (er) { if (handle(er)) { s.close(); return; } err.textContent = er.message || 'Couldn’t save it. Try again.'; busy(btn, false); }
      };
    }
    ask();
  }

  function confirmLeave() {
    const s = sheet(`Leave ${home.business || 'the team'}?`);
    s.body.innerHTML = `<p>Your sign-in is deleted. Tasks and notes you shared stay with the business.</p>
      <p class="tm-err" id="tm-leave-err" role="alert"></p>
      <div class="tm-stack"><button class="tm-btn" id="tm-leave-yes" type="button" style="background:var(--warn)">Leave and delete my access</button><button class="tm-btn ghost" id="tm-leave-no" type="button">Cancel</button></div>`;
    $('tm-leave-no').onclick = s.close;
    $('tm-leave-yes').onclick = async e => {
      busy(e.currentTarget, true);
      try { await api('/api/pilot/member/delete', {}); s.close(); home = null; renderJoin({ message: 'You’ve left the team and your sign-in is deleted.' }); }
      catch (err) { if (handle(err)) { s.close(); return; } $('tm-leave-err').textContent = err.message; busy(e.currentTarget, false); }
    };
  }

  boot();
})();
