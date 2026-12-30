/* Students portal (students.baselattice.com). Desktop only (decided in students.html before this
   runs; the server refuses phones too). Pages, by the address after #:
     today       clock in/out and lunch, the day's rhythm, standup and end-of-day note with Rodo, today's tasks
     week        the clear picture: the area's purpose and goal, this week's intention, tasks day by day
     onboarding  the onboarding videos, with progress
     reading     reading documents from the team (list, then one open at a time)
     log         bugs (QA), reels (Content) or tech notes (Tech)
     history     attendance: clock times, hours, standups and notes
     profile     joining and end dates, daily hours, sign out
   The free course (D.mode 'course', 24 Dec 2026): only Course (the onboarding page: the course's
   videos, with a test after each one), Today at work (workday: each day, the tasks from work told to Rodo,
   who helps with each one), Assignments (work: real work marked by Rodo), Reading and Profile.
   Learners invited from 24 Dec 2026 start with a chat with Rodo on the Course page; video 1 opens after it.
   Server: /api/student/* in server/students.js. */
(() => {
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const nl = s => esc(s).replace(/\n/g, '<br>');
  let D = null, TZ = 'Asia/Dubai', weekShown = null, busy = new Set(), readingOpen = null, askChat = null, workOpen = null, WD = null, wdAt = 0, wdShown = null, wdLoading = false;

  if (document.documentElement.dataset.doc) return; // students-doc.js draws the document
  const touch = matchMedia('(pointer: coarse)').matches; // on a phone Enter adds a line; tap Send

  /* Viewing as the team (the admin's "Open their portal"): the portal shows what the student sees,
     read only. Changes are not sent; the server refuses them too. */
  const VIEW_OK = ['/api/student/pulse', '/api/student/view', '/api/student/view/end'];
  async function api(url, body) {
    if (D?.viewing && body !== undefined && !VIEW_OK.includes(url)) throw Object.assign(new Error('You are viewing this portal as the team. Nothing can be changed here.'), { status: 403 });
    const r = await fetch(url, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(j.error || 'Something went wrong. Please try again.'), { status: r.status, body: j });
    return j;
  }
  function toast(msg, bad = false) {
    const t = $('toast'); t.textContent = msg; t.classList.toggle('bad', bad); t.hidden = false;
    clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, bad ? 6000 : 2600);
  }
  /* Run one change at a time per key; disable the control while it runs. */
  async function act(key, control, fn, ok) {
    if (busy.has(key)) return;
    busy.add(key); if (control) control.disabled = true;
    try { const r = await fn(); if (ok) toast(ok); return r; }
    catch (e) { if (e.status === 401) return showLogin('Your session ended. Sign in again.'); toast(e.message, true); throw e; }
    finally { busy.delete(key); if (control) control.disabled = false; }
  }
  const quiet = p => p.catch(() => {});
  /* A course learner (only an email, no internship): a video is done when its test is passed. */
  const course = () => D?.mode === 'course';
  /* A course that is only watched (Under the hood, 25 Dec 2026): every video open, no tests, private links. */
  const watch = () => course() && !!D?.course?.watch;
  const vDone = v => course() ? (watch() ? !!v.progress?.done_at : !!v.quiz?.passed_at) : !!(v.progress?.done_at && v.check?.done_at);
  // A video's number as the learner sees it: its label (n, 25 Dec 2026: 2A, 2B and 2C) or its place.
  const vn = v => v?.n || String(D.videos.indexOf(v) + 1);
  /* The free course: what opens a locked video, as the server works it out (videoLocked, lockedWhy). A
     video can say what opens it (needs: tests passed, videos watched); otherwise the test before it. */
  const vById = id => D.videos.find(x => x.id === id), vPassed = id => !!vById(id)?.quiz?.passed_at;
  function lockNeed(v, i) {
    const see = (v.needs?.watched || []).filter(id => !vById(id)?.progress?.done_at && !vPassed(id));
    if (see.length) return `watch video ${see.map(id => vn(vById(id))).join(' and ')}`;
    const pass = v.needs ? (v.needs.passed || []).filter(id => !vPassed(id)) : i > 0 ? [D.videos[i - 1].id] : [], more = pass.length > 1 ? 's' : '';
    return pass.length ? `pass the test${more} on video${more} ${pass.map(id => vn(vById(id))).join(' and ')}` : 'wait a moment and reload';
  }
  // After a test is passed or a video watched: open what that opens.
  function unlockCourse() {
    D.videos.forEach((v, k) => {
      if (!v.locked) return;
      const open = vPassed(v.id) || (v.needs ? (v.needs.passed || []).every(vPassed) && (v.needs.watched || []).every(id => vById(id)?.progress?.done_at || vPassed(id)) : k > 0 && vPassed(D.videos[k - 1].id));
      if (open) v.locked = false;
    });
  }

  /* ---------- time ---------- */
  const fmtTime = iso => iso ? new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso)) : '—';
  const fmtDate = (d, opts = { weekday: 'short', day: 'numeric', month: 'short' }) => d ? new Intl.DateTimeFormat('en-GB', { ...opts, timeZone: 'UTC' }).format(new Date(`${d}T12:00:00Z`)) : '';
  const hm = mins => `${Math.floor(mins / 60)}h ${String(mins % 60).padStart(2, '0')}m`;
  // The first name for greetings, with a capital (names are typed by hand: "chalil" → "Chalil").
  /* "Show password" under a form's password boxes (Hanan's suggestion, 23 Dec 2026): ticking it shows
     what was typed in every password box of that form. One listener for all three forms. */
  const SHOW_PW = '<label class="terms-ok show-pw"><input type="checkbox" data-show-pw> <span>Show password</span></label>';
  document.addEventListener('change', e => {
    if (!e.target.matches('[data-show-pw]')) return;
    e.target.closest('form').querySelectorAll('input[data-pw]').forEach(i => { i.type = e.target.checked ? 'text' : 'password'; });
  });
  const firstName = n => { const f = String(n || '').trim().split(/\s+/)[0] || ''; return f ? f[0].toUpperCase() + f.slice(1) : ''; };
  const nowLocal = () => new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date());
  const minsUntil = hhmm => { const [h, m] = hhmm.split(':').map(Number), [nh, nm] = nowLocal().split(':').map(Number); return h * 60 + m - (nh * 60 + nm); };
  const elapsed = iso => Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60e3));

  /* ---------- sign-in and setup ---------- */
  function showAuth(html) { $('app').hidden = true; $('auth').hidden = false; $('auth-body').innerHTML = html; }
  function showLogin(message = '') {
    showAuth(`<h1>Sign in</h1><p class="sub">Use the email you were invited with and the password you chose.</p>
      ${message ? `<p class="err">${esc(message)}</p>` : ''}
      <form id="login"><div class="field"><label for="l-email">Email</label><input id="l-email" type="email" autocomplete="username" required></div>
      <div class="field"><label for="l-pw">Password</label><input id="l-pw" type="password" data-pw autocomplete="current-password" required></div>
      ${SHOW_PW}
      <p class="err" id="l-err" hidden></p><button class="btn wine block" type="submit">Sign in</button></form>
      <p class="sub" style="margin-top:16px"><a href="#" id="l-forgot">Forgot your password?</a></p>
      <p class="sub">First time here? Open the invite link from your email. Lost it? Ask the BaseLattice team for a new one.</p>`);
    $('l-forgot').addEventListener('click', e => { e.preventDefault(); showForgot($('l-email').value); });
    $('login').addEventListener('submit', async e => {
      e.preventDefault();
      const btn = e.submitter; btn.disabled = true; $('l-err').hidden = true;
      try { await api('/api/student/login', { email: $('l-email').value, password: $('l-pw').value }); await boot(); scrollTo(0, 0); }
      catch (err) { $('l-err').textContent = err.message; $('l-err').hidden = false; }
      finally { btn.disabled = false; }
    });
  }
  /* Forgot password: we email a one-use link (one hour) to choose a new one. */
  function showForgot(email = '') {
    showAuth(`<h1>Forgot your password?</h1><p class="sub">Enter the email you were invited with. We’ll send you a link to choose a new password. Your work stays as it is.</p>
      <form id="forgot"><div class="field"><label for="f-email">Email</label><input id="f-email" type="email" autocomplete="username" required value="${esc(email)}"></div>
      <p class="err" id="f-err" hidden></p><p class="note" id="f-ok" hidden></p><button class="btn wine block" type="submit">Send me a link</button></form>
      <p class="sub" style="margin-top:16px"><a href="#" id="f-back">Back to sign in</a></p>`);
    $('f-back').addEventListener('click', e => { e.preventDefault(); showLogin(); });
    $('forgot').addEventListener('submit', async e => {
      e.preventDefault();
      const btn = e.submitter; btn.disabled = true; $('f-err').hidden = true;
      try { const r = await api('/api/student/forgot', { email: $('f-email').value }); $('f-ok').textContent = r.message; $('f-ok').hidden = false; btn.textContent = 'Send it again'; }
      catch (err) { $('f-err').textContent = err.message; $('f-err').hidden = false; }
      finally { btn.disabled = false; }
    });
  }
  async function showReset(token) {
    let who;
    try { who = await api(`/api/student/reset?token=${encodeURIComponent(token)}`); }
    catch (e) { history.replaceState(null, '', location.pathname); return showLogin(e.message); }
    showAuth(`<h1>Choose a new password</h1><p class="sub">For ${esc(who.email)}. You’ll be signed out on your other devices.</p>
      <form id="reset"><input type="email" autocomplete="username" value="${esc(who.email)}" hidden>
        <div class="field"><label for="r-pw">New password</label><input id="r-pw" type="password" data-pw autocomplete="new-password" minlength="10" required></div>
        <div class="field"><label for="r-pw2">New password again</label><input id="r-pw2" type="password" data-pw autocomplete="new-password" minlength="10" required></div>
        <p class="sub" style="margin:-6px 0 14px">At least 10 characters.</p>
        ${SHOW_PW}
        <p class="err" id="r-err" hidden></p><button class="btn wine block" type="submit">Save and sign in</button></form>`);
    $('reset').addEventListener('submit', async e => {
      e.preventDefault();
      const err = m => { $('r-err').textContent = m; $('r-err').hidden = false; };
      if ($('r-pw').value !== $('r-pw2').value) return err('The two passwords are not the same.');
      const btn = e.submitter; btn.disabled = true; $('r-err').hidden = true;
      try { await api('/api/student/reset', { token, password: $('r-pw').value }); history.replaceState(null, '', location.pathname); await boot(); toast('Your new password is saved.'); }
      catch (x) { err(x.message); btn.disabled = false; }
    });
  }
  /* Dates and hours are set by the BaseLattice team and locked: Monday to Friday, 10:00–17:00 in the
     student's own time. The student only sees them. */
  const longDay = d => d ? new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${d}T12:00:00Z`)) : '';
  const HOURS_NOTE = 'Your hours count 10:00–13:00 and 14:00–17:00: 3 + 3 = 6 hours a day. Lunch is 13:00–14:00.';
  const weekBox = (join, end, zone) => `<div class="week-box"><p class="eyebrow">Your internship</p>
    <dl><dt>Dates</dt><dd>${esc(longDay(join))} to ${esc(longDay(end))}</dd><dt>Hours</dt><dd>10:00 am to 5:00 pm${zone ? ` (${esc(zone)})` : ''}, lunch 1:00 to 2:00 pm</dd></dl>
    <p class="sub">${HOURS_NOTE} The dates and hours are set by the BaseLattice team. To change them, email hello@baselattice.com.</p></div>`;
  async function showSetup(token) {
    let inv;
    try { inv = await api(`/api/student/invite?token=${encodeURIComponent(token)}`); }
    catch (e) { history.replaceState(null, '', location.pathname); return showLogin(e.message); }
    if (inv.course) return showCourseSetup(token, inv);
    showAuth(`<h1>Welcome${inv.name ? `, ${esc(firstName(inv.name))}` : ''}</h1>
      <p class="sub">You are joining the students programme in <b>${esc(inv.track)}</b>. Check your week, read the terms and choose a password.</p>
      <form id="setup">
        <div class="field"><label for="s-name">Your name</label><input id="s-name" type="text" maxlength="80" required value="${esc(inv.name)}"></div>
        <div class="field"><label for="s-email">Email</label><input id="s-email" type="email" readonly value="${esc(inv.email)}"></div>
        ${weekBox(inv.join_date, inv.end_date, inv.zone)}
        <div class="grid2">
          <div class="field"><label for="s-pw">Password</label><input id="s-pw" type="password" data-pw autocomplete="new-password" minlength="10" required></div>
          <div class="field"><label for="s-pw2">Password again</label><input id="s-pw2" type="password" data-pw autocomplete="new-password" minlength="10" required></div>
        </div>
        <p class="sub" style="margin:-6px 0 14px">At least 10 characters.</p>
        ${SHOW_PW}
        <details class="terms" open><summary>The internship terms</summary><ol>${(inv.terms || []).map(t => `<li>${esc(t)}</li>`).join('')}</ol></details>
        <label class="terms-ok"><input type="checkbox" id="s-terms" required> <span>I have read the internship terms and I accept them.</span></label>
        <p class="err" id="s-err" hidden></p>
        <button class="btn wine block" type="submit">Start the programme</button>
      </form>`);
    $('setup').addEventListener('submit', async e => {
      e.preventDefault();
      const err = m => { $('s-err').textContent = m; $('s-err').hidden = false; };
      $('s-err').hidden = true;
      if ($('s-pw').value !== $('s-pw2').value) return err('The two passwords are not the same.');
      if (!$('s-terms').checked) return err('Read the internship terms and tick the box to accept them.');
      const btn = e.submitter; btn.disabled = true;
      try {
        await api('/api/student/setup', { token, name: $('s-name').value, password: $('s-pw').value, accept_terms: true });
        history.replaceState(null, '', `${location.pathname}#start`);
        await boot(); scrollTo(0, 0);
        toast('You are all set. Here is how your week works.');
      } catch (x) { err(x.message); } finally { btn.disabled = false; }
    });
  }

  /* The free course: a name and a password, then straight to the first video. No dates, terms or letter. */
  function showCourseSetup(token, inv) {
    const C = inv.course;
    showAuth(`<h1>Welcome${inv.name ? `, ${esc(firstName(inv.name))}` : ''}</h1>
      <p class="sub">Your free course: <b>${esc(inv.track)}</b>. ${C.videos} short videos in Malayalam, with every business term in English. ${C.chat_first ? 'Choose a password, have a short chat with BaseLattice about your work, then start video 1.' : 'Choose a password and start.'}</p>
      <form id="setup">
        <div class="field"><label for="s-name">Your name</label><input id="s-name" type="text" maxlength="80" required value="${esc(inv.name)}"><span class="hint">Your certificate shows this name.</span></div>
        <div class="field"><label for="s-email">Email</label><input id="s-email" type="email" readonly value="${esc(inv.email)}"></div>
        <div class="grid2">
          <div class="field"><label for="s-pw">Password</label><input id="s-pw" type="password" data-pw autocomplete="new-password" minlength="10" required></div>
          <div class="field"><label for="s-pw2">Password again</label><input id="s-pw2" type="password" data-pw autocomplete="new-password" minlength="10" required></div>
        </div>
        <p class="sub" style="margin:-6px 0 14px">At least 10 characters.</p>
        ${SHOW_PW}
        <details class="terms" open><summary>How the course works</summary><ol>${(C.notes || []).map(t => `<li>${esc(t)}</li>`).join('')}</ol></details>
        <p class="err" id="s-err" hidden></p>
        <button class="btn wine block" type="submit">Start the course</button>
      </form>`);
    const eb = document.querySelector('.auth-card .eyebrow'); if (eb) eb.textContent = 'Free course';
    $('setup').addEventListener('submit', async e => {
      e.preventDefault();
      const err = m => { $('s-err').textContent = m; $('s-err').hidden = false; };
      $('s-err').hidden = true;
      if ($('s-pw').value !== $('s-pw2').value) return err('The two passwords are not the same.');
      const btn = e.submitter; btn.disabled = true;
      try {
        await api('/api/student/setup', { token, name: $('s-name').value, password: $('s-pw').value });
        history.replaceState(null, '', `${location.pathname}#onboarding`);
        await boot(); scrollTo(0, 0);
        toast(C.chat_first ? 'You are all set. First, a short chat with BaseLattice.' : 'You are all set. Start with video 1.');
      } catch (x) { err(x.message); } finally { btn.disabled = false; }
    });
  }

  /* ---------- shell ---------- */
  const ICON = {
    today: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', week: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    start: '<path d="M5 21V4"/><path d="M5 4h11l-2 4 2 4H5"/>',
    onboarding: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M10 9l5 3-5 3z"/>', reading: '<path d="M3 5c3-1 6-1 9 1 3-2 6-2 9-1v14c-3-1-6-1-9 1-3-2-6-2-9-1zM12 6v14"/>', log: '<path d="M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6"/>',
    ask: '<path d="M4 5h16v11H9l-5 4z"/><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .8-1 1.4"/><path d="M12 14.5h.01"/>',
    suggestions: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-4 10.5c.7.7 1 1.5 1 2.5h6c0-1 .3-1.8 1-2.5A6 6 0 0 0 12 3z"/>',
    history: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>', profile: '<circle cx="12" cy="8" r="4"/><path d="M4 21c.8-4 4-6 8-6s7.2 2 8 6"/>',
    work: '<path d="M9 4h6a1 1 0 0 1 1 1v1H8V5a1 1 0 0 1 1-1zM8 6H6v15h12V6h-2"/><path d="M9 11h6M9 15h4"/>',
    workday: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M3 12.5h18"/>',
  };
  const icon = k => `<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[k]}</svg>`;
  const PAGES = () => watch() ? [['onboarding', 'Course'], ['profile', 'Profile']] : course() ? [['onboarding', 'Course'], ...(D.workday?.open ? [['workday', 'Today at work']] : []), ...((D.work || []).length ? [['work', 'Assignments']] : []), ['reading', 'Reading'], ['profile', 'Profile']] : [['start', 'Start here'], ['today', 'Today'], ['ask', 'Ask BaseLattice'], ['week', 'Week plan'], ['onboarding', 'Onboarding'], ['reading', 'Reading'], ['log', D.track.log.label], ['suggestions', 'Suggestions'], ['history', 'Attendance'], ['profile', 'Profile']];
  const page = () => { const h = location.hash.slice(1); return PAGES().some(p => p[0] === h) ? h : course() ? 'onboarding' : 'today'; };

  function nav() {
    const t = D.today, vids = D.videos.filter(vDone).length;
    const extra = {
      today: (!t.standup?.submitted_at && t.clock_in) || (!t.eod?.submitted_at && minsUntil(D.rhythm.eodDue) <= 60 && t.clock_in) ? '<i class="dot"></i>' : '',
      workday: D.workday?.open && ((D.workday.working_day && !D.workday.answers) || planWaits()) ? '<i class="dot"></i>' : '',
      onboarding: `<span class="count">${vids}/${D.videos.length}</span>`, work: (D.work || []).length ? `<span class="count">${D.work.filter(w => w.done_at).length}/${D.work.length}</span>` : '', reading: (D.readings || []).some(r => r.own) ? `<span class="count">${D.readings.filter(r => r.own).length}</span>` : '', log: `<span class="count">${D.logs.length}</span>`, suggestions: `<span class="count">${(D.suggestions || []).length}</span>`,
    };
    $('nav').innerHTML = PAGES().map(([k, l]) => `<a href="#${k}" class="${page() === k ? 'on' : ''}">${icon(k === 'log' ? 'log' : k)}<span>${esc(l)}</span>${extra[k] || ''}</a>`).join('');
    const s = D.student;
    $('side-foot').innerHTML = `<b>${esc(s.name || s.email)}</b><span>${esc(D.track.name)}</span>${course() ? `<span>Free course · ${vids} of ${D.videos.length} tests passed</span>` : D.programme.day ? `<span>Day ${D.programme.day} · Week ${D.programme.week}</span>` : ''}`;
  }
  function render() {
    if (!D) return;
    nav();
    const p = page();
    $('view').innerHTML = VIEWS[p]();
    MOUNT[p]?.();
    document.title = `${PAGES().find(x => x[0] === p)[1]} | BaseLattice students`;
  }
  async function reload() { D = await api('/api/student/me'); TZ = D.time_zone; await sendZone(); planFirst(); render(); viewBar(); if (!D.viewing && !askTerms() && !teamNews() && !courseNews()) wrapUp(); setTimeout(pulse, 1500); }
  /* The team's plan waits for the learner: the portal opens on Today at work, where Rodo goes through it
     with them (once a visit; Today at work, students-coach.js). Whenever it would open on the Course page:
     also with #onboarding in the address, as an old tab has it when it reloads (25 Dec 2026: the plan
     stayed shut in such a tab); another page asked for by name stays. */
  function planFirst() {
    if (!course() || D.viewing || !D.workday?.open || D.workday.plan?.review !== 'pending' || page() !== 'onboarding') return;
    try { if (sessionStorage.getItem('bl-plan-first')) return; sessionStorage.setItem('bl-plan-first', '1'); } catch { /* private mode: open it anyway */ }
    history.replaceState(null, '', '#workday');
  }
  /* A course learner's days follow their own clock: their browser's time zone is sent once (Today at work). */
  async function sendZone() {
    if (!course() || D.viewing || !D.workday || D.workday.zone_set) return;
    let tz = '';
    try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { /* an old browser */ }
    if (!tz) return;
    try { await api('/api/student/workday/settings', { time_zone: tz }); D = await api('/api/student/me'); TZ = D.time_zone; } catch { /* India time until the next visit */ }
  }
  function viewBar() {
    document.body.classList.toggle('viewing', !!D?.viewing);
    if (!D?.viewing || $('view-bar')) return;
    document.body.insertAdjacentHTML('afterbegin', `<div class="view-bar" id="view-bar" role="status"><span>You are viewing <b>${esc(D.student.name || D.student.email)}</b>’s portal as the team. Read only: nothing you do here changes anything.</span><button class="btn sm" type="button" id="view-end">Stop viewing</button></div>`);
    $('view-end').addEventListener('click', async () => { await quiet(api('/api/student/view/end', {})); D = null; $('view-bar').remove(); document.body.classList.remove('viewing'); showLogin('You stopped viewing. You can close this tab.'); });
  }

  /* Students set up before the internship terms existed accept them once, before anything else. */
  function askTerms() {
    if (!D || D.student.terms_accepted_at || !(D.terms || []).length) return false;
    $('dialog').innerHTML = `<div class="dialog-h"><div><p class="eyebrow">Please read</p><h2 id="dialog-title">The internship terms</h2></div></div>
      <p class="sub">We have written down the terms of your internship, so everything is clear for both of us.</p>
      <ol class="doc-terms-list">${D.terms.map(t => `<li>${esc(t)}</li>`).join('')}</ol>
      <form id="terms-form"><label class="terms-ok"><input type="checkbox" id="t-ok" required> <span>I have read the internship terms and I accept them.</span></label>
      <p class="err" id="t-err" hidden></p><button class="btn wine" type="submit">Accept and continue</button></form>`;
    $('overlay').hidden = false; $('dialog').focus();
    $('terms-form').addEventListener('submit', async e => {
      e.preventDefault();
      const btn = e.submitter; btn.disabled = true;
      try { const r = await api('/api/student/terms', { accept: true }); D.student = r.student; $('overlay').hidden = true; $('dialog').innerHTML = ''; render(); toast('Thank you. The terms are in your internship letter.'); }
      catch (x) { $('t-err').textContent = x.message; $('t-err').hidden = false; btn.disabled = false; }
    });
    return true;
  }

  /* When the team changed the status of a bug (reel, note, suggestion) or wrote a note on it since
     the student last looked, show it once in a pop-up. It is marked seen as soon as it shows. */
  function teamNews() {
    if (!D || !$('overlay').hidden) return false;
    const unseen = e => e.team_update_at && !(e.team_seen_at >= e.team_update_at);
    const items = [...(D.logs || []).filter(unseen).map(e => ({ e, kind: 'log', L: D.track.log, page: 'log' })),
      ...(D.suggestions || []).filter(unseen).map(e => ({ e, kind: 'suggestion', L: D.suggest, page: 'suggestions' }))];
    if (!items.length) return false;
    const title = ({ e, L }) => { const f = e.fields || {}, k = L.fields[0].key; return f[k] || L.one; };
    $('dialog').innerHTML = `<div class="dialog-h"><div><p class="eyebrow">From the team</p><h2 id="dialog-title">${items.length === 1 ? `An update on your ${esc(items[0].L.one)}` : `${items.length} updates on your work`}</h2></div></div>
      <div class="team-news">${items.map(x => `<div class="team-news-i"><div class="entry-h"><b>${esc(title(x))}</b>${x.L.statuses?.[x.e.status] ? `<span class="chip ${{ fixed: 'ok', done: 'ok', used: 'ok', reviewed: 'ok', planned: 'wine', confirmed: 'wine', shortlisted: 'wine', wont_fix: 'bad', duplicate: 'bad', skip: 'bad', not_now: 'bad' }[x.e.status] || ''}">${esc(x.L.statuses[x.e.status])}</span>` : ''}</div>
        ${x.e.admin_note ? `<p class="note admin-note">${nl(x.e.admin_note)}</p>` : ''}</div>`).join('')}</div>
      <div class="wrap-acts"><button class="btn wine" type="button" id="news-go">Open ${esc(items[0].page === 'log' ? D.track.log.label : 'Suggestions')}</button><button class="btn ghost" type="button" id="news-close">Close</button></div>`;
    $('overlay').hidden = false; $('dialog').focus();
    const at = new Date().toISOString();
    items.forEach(x => { x.e.team_seen_at = at; });
    quiet(api('/api/student/team-seen', { items: items.map(x => ({ kind: x.kind, id: x.e.id })) }));
    $('news-close').addEventListener('click', closeDialog);
    $('news-go').addEventListener('click', () => { closeDialog(); location.hash = items[0].page; });
    return true;
  }

  /* New videos to watch first (25 Dec 2026: 2A, 2B and 2C, on cross-selling, after video 2): once a visit,
     while the first of them is open and none of them is started yet, a pop-up says so. */
  function courseNews() {
    if (!course() || D.viewing || !$('overlay').hidden || page() !== 'onboarding') return false;
    const news = D.videos.filter(v => v.first), go = news.find(v => !v.locked && !vDone(v));
    if (!go || news.some(v => (v.progress?.seconds || 0) > 5 || v.progress?.done_at || v.quiz?.tries)) return false;
    try { if (sessionStorage.getItem('bl-course-news')) return false; sessionStorage.setItem('bl-course-news', '1'); } catch { /* private mode: show it */ }
    const list = news.map(v => `<li><b>${esc(vn(v))}</b> · ${esc(v.title.replace(/^\d+[A-Z]?\.\s*/, ''))}<span class="sub"> · ${Math.ceil(v.seconds / 60)} min</span></li>`).join('');
    $('dialog').innerHTML = `<div class="dialog-h"><div><p class="eyebrow">New videos</p><h2 id="dialog-title">${news.length} new videos on cross-selling</h2></div></div>
      <p class="sub">Cross-selling and upselling, finding what sells together, and doing it in Shopify, Meta and GA4, with real products. Please watch these ${news.length} first, before you go on to the next videos.</p>
      <ol class="course-notes">${list}</ol>
      <p class="sub" style="margin-top:14px">Each one has a test, like the others: 5 questions and 1 written answer, ${D.course.pass} of ${D.course.total} passes. Video 3 opens when you have passed these tests and the test on video 2.</p>
      <div class="wrap-acts"><button class="btn wine" type="button" id="cnews-go">Start video ${esc(vn(go))}</button><button class="btn ghost" type="button" id="cnews-later">Later</button></div>`;
    $('overlay').hidden = false; $('dialog').focus();
    $('cnews-later').addEventListener('click', closeDialog);
    $('cnews-go').addEventListener('click', () => { closeDialog(); openVideo(go.id, 'play'); });
    return true;
  }

  /* 4:30 pm (the end-of-day note's time): once a day, a calm note to wrap up. It shows to a student
     who is clocked in and not yet clocked out on a working day. The words are the founder's (hard-coded). */
  function wrapUp() {
    if (!D?.now?.workday || !D.today?.clock_in || D.today.clock_out || minsUntil(D.rhythm.eodDue) > 0 || !$('overlay').hidden) return;
    const key = `bl-st-wrap-${D.now.date}`;
    try { if (localStorage.getItem(key)) return; localStorage.setItem(key, '1'); } catch { /* private mode: show it */ }
    const first = esc(firstName(D.student.name) || 'there'), noteSent = !!D.today.eod?.submitted_at;
    const friday = new Date(`${D.now.date}T12:00:00Z`).getUTCDay() === 5;
    $('dialog').innerHTML = `<div class="wrap-up">
      <img src="/students/assets/rodo-round-small.svg" width="64" height="64" alt="">
      <h2 id="dialog-title">It’s 4:30, ${first}</h2>
      <p>Don’t rush it. Good work takes time.</p>
      <p>${noteSent ? 'Your end-of-day note is in. Clock out when you finish' : 'Talk to BaseLattice about your day, then clock out'}, and we’ll see you ${friday ? 'on Monday' : 'tomorrow'}.</p>
      <p class="wrap-praise">${first}, you’re doing a great job. Your work and effort are noticed.</p>
      <p>We really value the time and effort you are putting into BaseLattice. Let’s grow together.</p>
      <div class="wrap-acts"><button class="btn wine" type="button" id="wrap-go">${noteSent ? 'Clock out' : 'Talk to BaseLattice about today'}</button><button class="btn ghost" type="button" id="wrap-close">Close</button></div></div>`;
    $('overlay').hidden = false; $('dialog').focus();
    $('wrap-close').addEventListener('click', closeDialog);
    $('wrap-go').addEventListener('click', () => {
      closeDialog();
      if (page() !== 'today') { location.hash = 'today'; }
      setTimeout(() => {
        const target = noteSent ? document.querySelector('.clock-actions') : document.querySelector('[data-chat-form="eod"] textarea');
        target?.scrollIntoView({ behavior: 'smooth', block: 'center' }); if (!noteSent) target?.focus({ preventScroll: true });
      }, 120);
    });
  }
  setInterval(() => { if (!D?.viewing) wrapUp(); }, 30e3);

  /* Live, without a refresh: every minute (and when the tab is shown again) the portal asks for new
     messages from the team and pops the first one up, and checks whether a new version of the portal
     was deployed. A new version reloads the page by itself when nothing would be lost (no dialog open,
     nothing typed, no screenshot waiting, not speaking); otherwise a bar offers Refresh. */
  let shipped = null, lastPulse = 0, newVersion = false;
  const version = () => fetch('/deployed/students.json', { cache: 'no-store' }).then(r => r.ok ? r.json() : null).then(v => v?.at || null).catch(() => null);
  version().then(v => { shipped = v; });
  const busyTyping = () => !$('overlay').hidden || !!micRec || pendingShots.length > 0 || busy.size > 0
    || [...document.querySelectorAll('#view textarea, #view input[type=text], #view input:not([type])')].some(el => el.value.trim() && !el.readOnly && !el.disabled)
    || /^(input|textarea|select)$/i.test(document.activeElement?.tagName || '');
  function offerRefresh() {
    if ($('new-version')) return;
    document.body.insertAdjacentHTML('beforeend', `<div class="new-version" id="new-version" role="status"><span>A new version of the portal is ready.</span><button class="btn wine sm" type="button" id="nv-go">Refresh</button></div>`);
    $('nv-go').addEventListener('click', () => location.reload());
  }
  function showNotice(n) {
    $('dialog').innerHTML = `<div class="wrap-up notice">
      <img src="/students/assets/rodo-round-small.svg" width="64" height="64" alt="">
      <p class="eyebrow">From the BaseLattice team</p>
      <h2 id="dialog-title">${esc(n.title)}</h2>
      ${n.body ? `<p>${nl(n.body)}</p>` : ''}
      <div class="wrap-acts"><button class="btn wine" type="button" id="notice-ok">OK, got it</button></div></div>`;
    $('overlay').hidden = false; $('dialog').focus();
    $('notice-ok').addEventListener('click', () => { quiet(api(`/api/student/notices/${encodeURIComponent(n.id)}/seen`, {})); closeDialog(); setTimeout(pulse, 400); });
  }
  /* Each check-in also tells the team what is open (page, and the video, its time and whether it
     plays), for the admin's "Live now". */
  let liveVideo = () => null;
  const activity = () => ({ page: page(), video: liveVideo(), hidden: document.hidden });
  const report = () => { if (D && !$('app').hidden) quiet(api('/api/student/pulse', activity())); };
  async function pulse() {
    if (!D || document.hidden || !$('app') || $('app').hidden) return;
    lastPulse = Date.now();
    const [p, v] = await Promise.all([api('/api/student/pulse', activity()).catch(e => { if (e.status === 401) showLogin('Your session ended. Sign in again.'); return null; }), version()]);
    if (v && shipped && v !== shipped) newVersion = true;
    if (newVersion) { if (busyTyping()) offerRefresh(); else return location.reload(); }
    // Today's worked time, fresh from the server: the Today page redraws it within the minute.
    if (p?.today && D.today?.date === p.today.date && !D.today.clock_out) Object.assign(D.today, { worked_minutes: p.today.worked_minutes, lunch_minutes: p.today.lunch_minutes });
    const n = p?.notices?.[0];
    // A message waits while a video plays or another pop-up is open; it shows at the next check.
    if (n && $('overlay').hidden && !D.viewing) showNotice(n);
  }
  setInterval(pulse, 60e3);
  document.addEventListener('visibilitychange', () => { if (document.hidden) setTimeout(report, 50); else if (Date.now() - lastPulse > 15e3) pulse(); else report(); });
  addEventListener('hashchange', () => setTimeout(report, 300));
  // While a video plays, tell the team every 20 seconds where it is.
  setInterval(() => { const lv = liveVideo(); if (lv?.playing && !document.hidden) report(); }, 20e3);
  addEventListener('hashchange', () => { if (D) { readingOpen = null; askChat = null; workOpen = null; workForm = null; wdShown = null; if (!$('overlay').hidden) closeDialog(); else { render(); if (!D.viewing) courseNews(); } scrollTo(0, 0); } });
  // Keep the clock, lunch timer and end-of-day countdown fresh without reloading data.
  setInterval(() => { if (D && page() === 'today' && !document.querySelector('.chat-form textarea:focus, .summary textarea:focus, .summary input:focus') && $('overlay').hidden) render(); }, 60e3);

  /* ---------- Today ---------- */
  const STEP_DONE = t => ({ clock_in: !!t.clock_in, standup: !!t.standup?.submitted_at, lunch: !!t.lunch_in, eod: !!t.eod?.submitted_at, clock_out: !!t.clock_out });
  function nextStep(t) { const d = STEP_DONE(t); return D.rhythm.steps.find(s => !d[s.key])?.key || null; }
  function header(title, sub) { return `<div class="head"><div><p class="eyebrow">${esc(fmtDate(D.now.date, { weekday: 'long', day: 'numeric', month: 'long' }))}${D.programme.day && D.programme.open ? ` · Day ${D.programme.day} · Week ${D.programme.week}` : ''}</p><h1>${esc(title)}</h1>${sub ? `<p class="sub">${sub}</p>` : ''}</div></div>`; }

  function clockCard(t) {
    const lunchOn = t.lunch_out && !t.lunch_in, lunchMins = lunchOn ? elapsed(t.lunch_out) : 0, over = lunchMins > D.rhythm.lunchMinutes;
    const late = !t.clock_in && D.now.workday && minsUntil(D.student.start_time) < 0;
    let btns;
    if (!t.clock_in) btns = `<button class="btn wine" data-clock="in">Clock in</button>${late ? `<span class="chip warn">Your day started at ${esc(D.student.start_time)}</span>` : ''}`;
    else if (t.clock_out) btns = `<span class="chip ok">Day finished · ${hm(t.worked_minutes)} worked</span>`;
    else if (lunchOn) btns = `<button class="btn wine" data-clock="lunch_in">Back from lunch</button><span class="chip ${over ? 'bad' : 'warn'}">On lunch · ${lunchMins} min${over ? ` (over ${D.rhythm.lunchMinutes})` : ''}</span>`;
    else btns = `${!t.lunch_out ? '<button class="btn ghost" data-clock="lunch_out">Start lunch (1 hour)</button>' : ''}<button class="btn" data-clock="out">Clock out</button>`;
    return `<section class="card ${!t.clock_in || lunchOn ? 'now' : ''}"><div class="card-h"><h2>Clock</h2><span class="sub">Your hours: ${esc(D.student.start_time)}–${esc(D.student.end_time)} · lunch ${D.rhythm.lunchMinutes} min</span></div>
      <div class="clock-times"><div><span>Clock in</span><b>${fmtTime(t.clock_in)}</b></div><div><span>Lunch</span><b>${t.lunch_out ? `${fmtTime(t.lunch_out)}–${t.lunch_in ? fmtTime(t.lunch_in) : '…'}` : '—'}</b></div><div><span>Clock out</span><b>${fmtTime(t.clock_out)}</b></div><div><span>Worked</span><b>${hm(t.worked_minutes || 0)}</b></div></div>
      <div class="clock-actions">${btns}</div></section>`;
  }
  function rhythmCard(t, preview = false) {
    const d = STEP_DONE(t), next = preview ? null : nextStep(t), due = minsUntil(D.rhythm.eodDue);
    return `<section class="card"><div class="card-h"><h2>${preview ? 'Every working day' : 'Your day'}</h2>${!preview && !d.eod && t.clock_in ? `<span class="chip ${due < 0 ? 'bad' : due <= 60 ? 'warn' : ''}">${due < 0 ? `End-of-day note overdue (${esc(D.rhythm.eodDue)})` : `End-of-day note in ${hm(due)}`}</span>` : ''}</div>
      <ol class="rhythm">${D.rhythm.steps.map(s => `<li><span class="tick ${d[s.key] ? 'on' : s.key === next ? 'now' : ''}">${d[s.key] ? '✓' : ''}</span><span><b>${esc(s.label)}</b><small>${esc(s.key === 'standup' && firstDay() ? FIRST_STANDUP : s.detail)}</small></span><span class="sub mono">${s.key === 'eod' ? esc(D.rhythm.eodDue) : s.key === 'clock_in' ? esc(D.student.start_time) : s.key === 'clock_out' ? esc(D.student.end_time) : ''}</span></li>`).join('')}</ol></section>`;
  }
  // Day 1 has no yesterday: the standup's first answer is what the student wants from the week.
  const firstDay = () => (D.programme.day || 0) <= 1;
  const FIRST_STANDUP = 'On your first day: what you want from this week, what you will do today, anything blocking you.';
  const fieldLabel = (mode, k, l) => mode === 'standup' && k === 'yesterday' && firstDay() ? 'This week I want to' : l;
  function chatCard(mode) {
    const t = D.today, c = t[mode], fields = D.modes[mode], title = mode === 'standup' ? 'Standup with BaseLattice' : 'End-of-day note to BaseLattice';
    const sentChip = c?.submitted_at ? `<span class="chip ok">Sent ${fmtTime(c.submitted_at)}${c.late ? ' · late' : ''}</span>` : '';
    const head = `<div class="card-h"><div class="rodo-h"><img src="/students/assets/rodo-round-small.svg" alt=""><div><h2>${title}</h2><span class="sub">${mode === 'standup' ? (firstDay() ? 'Your week · today · blockers' : 'Yesterday · today · blockers') : `Due by ${esc(D.rhythm.eodDue)} · what you did and what you learned`}</span></div></div>${sentChip}</div>`;
    if (c?.submitted_at) return `<section class="card">${head}<div class="summary done">${Object.entries(fields).map(([k, l]) => `<p><b>${esc(fieldLabel(mode, k, l))}</b>${nl(c.summary?.[k] || '—')}</p>`).join('')}</div></section>`;
    const msgs = c?.messages || [{ role: 'assistant', content: D.openers[mode] }];
    const userTurns = msgs.filter(m => m.role === 'user').length;
    const ready = c?.status === 'ready' || c?.manual;
    const isNow = (mode === 'standup' && t.clock_in) || (mode === 'eod' && t.standup?.submitted_at && minsUntil(D.rhythm.eodDue) <= 90);
    return `<section class="card ${isNow ? 'now' : ''}" data-chat="${mode}">${head}
      <div class="chat" id="chat-${mode}">${msgs.map(m => `<div class="msg ${m.role === 'user' ? 'me' : 'rodo'}">${esc(m.content)}</div>`).join('')}</div>
      ${ready ? '' : `<form class="chat-form" data-chat-form="${mode}"><textarea name="m" rows="1" maxlength="1500" placeholder="Answer BaseLattice…" required></textarea><button class="btn wine" type="submit">Send</button></form>
      <p class="sub" style="margin:8px 0 0"><button class="linkbtn" type="button" data-manual="${mode}">Write the note myself</button></p>`}
      ${ready ? summaryForm(mode, c?.summary || {}) : ''}</section>`;
  }
  function summaryForm(mode, sum) {
    const fields = D.modes[mode];
    return `<form class="summary" data-summary="${mode}"><p class="eyebrow">${mode === 'standup' ? 'Your standup' : 'Your end-of-day note'} · check it, then send</p>
      ${Object.entries(fields).map(([k, l]) => `<div class="field"><label for="sum-${mode}-${k}">${esc(fieldLabel(mode, k, l))}</label><textarea id="sum-${mode}-${k}" name="${k}" rows="2" maxlength="1500">${esc(sum[k] || '')}</textarea></div>`).join('')}
      <button class="btn wine" type="submit">Send to BaseLattice</button></form>`;
  }
  function taskItem(t, { compact = false } = {}) {
    const pday = D.programme.day, over = !t.done_at && t.day < pday;
    return `<li class="task ${t.done_at ? 'done' : ''}"><input type="checkbox" data-task="${esc(t.id)}" ${t.done_at ? 'checked' : ''} aria-label="Done: ${esc(t.title)}">
      <div><div class="t-title">${t.at ? `<span class="t-at mono">${esc(t.at)}</span>` : ''}${esc(t.title)}</div>${t.detail ? `<div class="t-detail">${nl(t.detail)}</div>` : ''}
      ${!compact && (over || t.source === 'self' || t.source === 'rodo') ? `<div class="t-tags">${over ? `<span class="chip warn">From day ${t.day}</span>` : ''}${t.source === 'self' ? '<span class="chip">Added by you</span>' : ''}${t.source === 'rodo' ? '<span class="chip">From BaseLattice</span>' : ''}</div>` : ''}</div>
      ${!compact && t.source === 'self' ? `<button class="linkbtn" type="button" data-task-rm="${esc(t.id)}" aria-label="Remove">Remove</button>` : '<span></span>'}</li>`;
  }
  function todayTasks() {
    const pday = D.programme.day;
    const list = D.tasks.filter(t => t.day === pday || (t.day < pday && !t.done_at));
    const done = list.filter(t => t.done_at).length;
    // Every task up to today ticked: Rodo hands out the next one from the area's list.
    const allDone = pday > 0 && done === list.length && D.next_tasks_left > 0;
    return `<section class="card"><div class="card-h"><h2>Today’s tasks</h2><span class="sub">${done}/${list.length} done</span></div>
      ${list.length ? `<ul class="tasks">${list.map(t => taskItem(t)).join('')}</ul>` : `<p class="sub">${pday ? 'Nothing planned for today. Ask BaseLattice for a task, or add what you are working on.' : 'Your programme has not started yet.'}</p>`}
      ${allDone ? `<div class="add-row" style="align-items:center;justify-content:space-between"><span class="sub">${list.length ? 'All done. ' : ''}BaseLattice has your next task ready.</span><button class="btn wine sm" type="button" id="next-task">Next task from BaseLattice</button></div>` : ''}
      <form class="add-row" id="add-task"><input type="text" name="title" maxlength="200" placeholder="Add a task for today" required><button class="btn ghost sm" type="submit">Add</button></form></section>`;
  }
  /* Test businesses: "Get my onboarding link" makes a one-use owner sign-up link straight away. */
  function businessCard() {
    const list = D.businesses || [], today = list.filter(b => b.date === D.now.date).length, left = Math.max(0, (D.business_limit || 2) - today);
    return `<section class="card"><div class="card-h"><h2>Test businesses</h2><span class="sub">${left} of ${D.business_limit || 2} left today</span></div>
      <p class="sub" style="margin:0 0 10px">Need a business to test? Type its name and get the same onboarding link a real owner gets. “TEST –” is added to the name for you.</p>
      <form class="add-row biz-form" id="biz-form" style="margin-top:0"><input type="text" name="name" maxlength="100" placeholder="Business name" required ${left ? '' : 'disabled'}><button class="btn wine sm" type="submit" ${left ? '' : 'disabled'}>Get my onboarding link</button></form>
      ${list.length ? `<ul class="biz">${list.map(b => `<li><div><b>${esc(b.business)}</b><span class="sub">${esc(fmtDate(b.date))} · ${b.started ? 'Sign-up started' : b.expired ? 'Link expired' : 'Not started yet'}</span></div>
        <span class="biz-a"><button class="linkbtn" type="button" data-copy="${esc(b.link)}">Copy link</button>${b.expired && !b.started ? '' : `<a class="btn ghost sm" href="${esc(b.link)}" target="_blank" rel="noopener">Open</a>`}</span></li>`).join('')}</ul>` : ''}</section>`;
  }
  /* Rest: lunch from 13:00 away from the screen, a short break every 90 minutes, and stop at the
     end of the day. The last short break is remembered on this computer for the day. */
  const breakKey = () => `bl-break-${D.now.date}`;
  function restNow(t) {
    if (!t.clock_in || t.clock_out || !D.now.workday) return null;
    const r = D.rhythm, end = D.student.end_time || r.end;
    if (t.lunch_out && !t.lunch_in) { const back = new Date(Date.parse(t.lunch_out) + r.lunchMinutes * 60e3).toISOString(); return { key: 'lunch-on', tone: 'ok', text: `Rest well. Eat, walk, rest your eyes: no screen until ${fmtTime(back)}.` }; }
    if (minsUntil(end) <= 0) return { key: 'end', tone: 'warn', text: `It’s ${end}: your day is done. Send your end-of-day note and clock out. Rest well tonight.` };
    if (!t.lunch_out && minsUntil(r.lunchAt || '13:00') <= 0) return { key: 'lunch', tone: 'warn', text: 'It’s lunch time. Press “Start lunch”, step away from the screen and take the full hour. The bugs will still be here.' };
    const last = [t.clock_in, t.lunch_in, localStorage.getItem(breakKey())].filter(Boolean).sort().pop();
    if (elapsed(last) >= (r.breakEvery || 90)) return { key: `break-${last}`, tone: 'warn', text: `You’ve worked ${hm(elapsed(last))} without a break. Take ${r.breakMinutes || 5} minutes: stand up, drink water, look at something far away.`, button: true };
    return null;
  }
  function restCard(t) {
    const r = restNow(t);
    if (!r) return '';
    return `<section class="card rest ${r.tone}"><div class="rest-b"><b>${r.key === 'lunch-on' ? 'On lunch' : r.key === 'end' ? 'Time to stop' : 'Time to rest'}</b><span>${esc(r.text)}</span></div>${r.button ? '<button class="btn ghost sm" type="button" id="took-break">I took a break</button>' : ''}</section>`;
  }
  let restShown = '';
  function restToast() { const r = D && restNow(D.today); if (r && r.key !== 'lunch-on' && r.key !== restShown) { restShown = r.key; toast(r.text); } }
  /* Before the first day, on a weekend or after the last day there is nothing to clock or send:
     one calm card says when the next working day is and what to do until then. */
  function offCard() {
    const p = D.programme, vids = D.videos.filter(v => v.progress?.done_at && v.check?.done_at).length;
    if (p.ended) return `<section class="card"><div class="card-h"><h2>Your internship has ended</h2></div>
      <p>Thank you for your work, ${esc(firstName(D.student.name) || 'and well done')}. Your letter, your stipend and, once Meshal issues them, your certificate and contribution report are on your Profile.</p>
      <p style="margin:14px 0 0"><a class="btn wine" href="#profile">Open my Profile</a></p></section>`;
    if (p.started) return `<section class="card"><div class="card-h"><h2>Not a working day</h2></div>
      <p>${esc(p.off || 'Nothing is due today.')}</p><p class="sub">Nothing is due today. Rest well.</p></section>`;
    return `<section class="card now"><div class="card-h"><h2>Before you start</h2></div>
      <p>Your internship starts on <b>${esc(fmtDate(D.student.join_date, { weekday: 'long', day: 'numeric', month: 'long' }))}</b> at ${esc(D.student.start_time)} (${esc(D.zone || 'your time')}). That morning you clock in here and do a short standup with BaseLattice.</p>
      <p class="sub" style="margin:12px 0 6px">Nothing is needed before then. If you want to look around first:</p>
      <ol class="start-steps">
        <li><a href="#start">Read how your week works</a><span class="sub">A few minutes.</span></li>
        <li><a href="#week">Read your week plan</a><span class="sub">What your area is for, the goal and each day’s tasks.</span></li>
        ${D.videos.length ? `<li><a href="#onboarding">See the onboarding videos</a><span class="sub">They are part of your first day.${vids ? ` ${vids} of ${D.videos.length} done.` : ''}</span></li>` : ''}
      </ol></section>`;
  }

  const VIEWS = {
    /* Start here: the introduction. What the week is for, what to do now, each day at a glance, the
       daily rhythm, the pay, where to get help and where things are. It opens by itself until seen once. */
    start() {
      const p = D.programme, s = D.student, st = D.stipend, first = firstName(s.name), today = D.now.date;
      const longDate = d => fmtDate(d, { weekday: 'long', day: 'numeric', month: 'long' });
      const vids = D.videos.length, vidsDone = D.videos.filter(v => v.progress?.done_at && v.check?.done_at).length;
      const step = (title, text, link = '') => `<li><b>${title}</b><span class="sub">${text}</span>${link ? `<span class="start-act">${link}</span>` : ''}</li>`;
      const now = p.ended ? step('Your internship has ended', `Thank you for your work${first ? `, ${esc(first)}` : ''}. Your letter, your stipend and, once Meshal issues them, your certificate and contribution report are on your Profile.`, '<a class="btn wine sm" href="#profile">Open my Profile</a>')
        : p.started ? (p.open ? step(`Today is day ${p.day}`, `Go to Today: clock in, do your standup with BaseLattice, work through your tasks and send your end-of-day note by ${esc(D.rhythm.eodDue)}.`, '<a class="btn wine sm" href="#today">Go to Today</a>')
          : step('Today is not a working day', esc(p.off || 'Nothing is due today.'), '<a class="btn ghost sm" href="#week">Open the week plan</a>'))
        : [step(`Your first day is ${esc(longDate(s.join_date))}`, `At ${esc(s.start_time)} (${esc(D.zone)}) open Today and press Clock in. Then a short standup with BaseLattice: what you want from this week, your plan for the day and anything blocking you.`),
          step('Nothing is needed before then', 'If you want to look around first, read your week plan.', '<a class="btn ghost sm" href="#week">Open the week plan</a>'),
          vids ? step(`The onboarding videos${vidsDone ? ` (${vidsDone} of ${vids} done)` : ''}`, 'They are part of your first day. After each one, tell BaseLattice in a few words what you understood, and the next one opens.', `<a class="btn ghost sm" href="#onboarding">${vidsDone ? 'Continue the videos' : 'See the videos'}</a>`) : ''].join('');
      // One week of days: the whole programme when it is a week, otherwise the current week.
      const wk = Math.max(1, p.week || 1), days = (p.all || []).filter(d => p.all.length <= 7 || Math.ceil(d.day / 5) === wk);
      const dayItem = d => {
        const list = D.tasks.filter(t => t.day === d.day), when = d.date === today ? 'today' : d.date < today ? 'past' : '';
        return `<li class="${when}"><div class="dp-h"><b>Day ${d.day}</b><span class="sub">${esc(fmtDate(d.date, { weekday: 'long', day: 'numeric', month: 'short' }))}</span>${when === 'today' ? '<span class="chip wine">Today</span>' : ''}</div>
          ${list.length ? `<ul>${list.map(t => `<li${t.done_at ? ' class="done"' : ''}>${t.at ? `<span class="mono">${esc(t.at)}</span>` : ''}<span>${esc(t.title)}</span></li>`).join('')}</ul>`
            : `<p class="sub">Your tasks come as you go: when the ones you have are done, press “Next task from BaseLattice” on the Today page.</p>`}</li>`;
      };
      const STEP_TIME = { clock_in: s.start_time, lunch: '13:00', eod: `By ${D.rhythm.eodDue}`, clock_out: s.end_time };
      const log = D.track.log;
      const where = [['today', 'Today', 'Clock in and out, your standup, your tasks and your end-of-day note.'], ['ask', 'Ask BaseLattice', 'Any question about your work, the tools or BaseLattice.'],
        ['week', 'Week plan', 'What your area is for, this week’s goal and the tasks day by day.'], ['onboarding', 'Onboarding', 'The videos for your first day.'],
        ['reading', 'Reading', 'Documents from the BaseLattice team.'], ['log', log.label, `Where you write each ${log.one}.`],
        ['suggestions', 'Suggestions', 'Ideas to make BaseLattice or this programme better.'], ['history', 'Attendance', `Your days and hours${st ? ', and what you earned' : ''}.`],
        ['profile', 'Profile', `Your dates${st ? ', your stipend' : ''} and your documents.`]];
      return `${header(`Welcome${first ? `, ${first}` : ''}`, 'Here is how your week works. This page stays in the menu, so come back to it any time.')}
        <div class="cols" style="margin-bottom:18px">
          <section class="card picture"><p class="eyebrow">Your area</p><h2>${esc(D.track.name)}</h2><p>${esc(D.track.purpose)}</p><div class="goal"><p class="eyebrow">By the end of the week</p>${esc(D.track.outcome)}</div></section>
          <section class="card"><div class="card-h"><h2>${p.started ? 'Now' : 'Before you start'}</h2></div><ol class="start-steps">${now}</ol></section>
        </div>
        <section class="card" style="margin-bottom:18px"><div class="card-h"><h2>${p.all?.length > 7 ? `Week ${wk} at a glance` : 'Your week at a glance'}</h2><a class="sub" href="#week">Every task in full</a></div>
          ${days.length ? `<ol class="glance">${days.map(dayItem).join('')}</ol>` : '<p class="sub">Your dates are not set yet. The BaseLattice team will add them.</p>'}
          <p class="sub" style="margin:14px 0 0">After your last day the BaseLattice team issues your certificate and a report of what you contributed. Both appear on your Profile${st?.pay_by ? `, and your stipend is paid by ${esc(fmtDate(st.pay_by, { day: 'numeric', month: 'long' }))}` : ''}.</p></section>
        <div class="cols" style="margin-bottom:18px">
          <section class="card"><div class="card-h"><h2>Every working day</h2><span class="sub">${esc(s.start_time)}–${esc(s.end_time)} · ${esc(D.zone)}</span></div>
            <ol class="rhythm">${D.rhythm.steps.map(x => `<li><span class="tick"></span><span><b>${esc(x.label)}</b><small>${x.key === 'standup' ? 'What you did yesterday, what you will do today, anything blocking you. On your first day: what you want from the week.' : esc(x.detail)}</small></span><span class="sub mono">${esc(STEP_TIME[x.key] || '')}</span></li>`).join('')}</ol>
            ${st ? `<p class="note" style="margin:12px 0 0">You earn ${esc(st.money.hourly_rate)} an hour for the hours you clock${st.estimate > 0 ? `: up to ${esc(st.money.estimate)} for the week if you clock every working day in full` : ''}. Clock in when you start and out when you finish, so every hour counts.</p>` : ''}</section>
          <section class="card"><div class="card-h"><h2>If you need help</h2></div>
            <ul class="where">
              <li><a href="#ask">Ask BaseLattice</a><span class="sub">A question about a task, a tool or BaseLattice. No question is too small.</span></li>
              <li><a href="#${D.track.log.kind === 'bug' ? 'log' : 'suggestions'}">Something does not work?</a><span class="sub">${D.track.log.kind === 'bug' ? 'Report it on the Bugs page, with the steps to repeat it.' : 'Write it on the Suggestions page, and choose the part it is in.'}</span></li>
              <li><a href="mailto:hello@baselattice.com">hello@baselattice.com</a><span class="sub">Pay, dates, or anything private.</span></li>
            </ul></section>
        </div>
        <section class="card"><div class="card-h"><h2>Where things are</h2></div>
          <ul class="where cols-2">${where.map(([h, t, d]) => `<li><a href="#${h}">${esc(t)}</a><span class="sub">${esc(d)}</span></li>`).join('')}</ul></section>`;
    },
    today() {
      const t = D.today, first = firstName(D.student.name);
      const hour = Number(nowLocal().slice(0, 2)), greet = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
      // A programme day (or a day already clocked in, so it can be finished) shows the clock and the chats.
      const working = D.programme.open || !!t.clock_in;
      return `${header(`${greet}${first ? `, ${first}` : ''}`, esc(D.track.name))}${working ? restCard(t) : ''}
        <div class="cols"><div class="stack">${working ? `${clockCard(t)}${chatCard('standup')}${chatCard('eod')}` : offCard()}</div>
        <div class="stack">${D.programme.ended ? '' : rhythmCard(t, !working)}${D.programme.started ? earnCard() : ''}${working ? `${todayTasks()}${businessCard()}` : ''}</div></div>`;
    },
    week() {
      const p = D.programme, oneWeek = p.total_days > 0 && p.total_days <= 7;
      const maxDay = Math.max(5, ...D.tasks.map(t => t.day)), weeks = oneWeek ? 1 : Math.ceil(maxDay / 5);
      const w = oneWeek ? 1 : weekShown || Math.max(1, p.week || 1);
      const days = oneWeek ? Array.from({ length: Math.max(5, p.total_days, ...D.tasks.map(t => t.day)) }, (_, i) => i + 1) : [1, 2, 3, 4, 5].map(i => (w - 1) * 5 + i);
      const wt = D.tasks.filter(t => days.includes(t.day)), done = wt.filter(t => t.done_at).length;
      const intention = D.student.intentions?.[w] || '';
      return `${header('Week plan', 'The clear picture: what your area is for, what you aim for this week, and the tasks day by day. <a href="#start">How your week works</a>')}
        <div class="cols" style="margin-bottom:20px">
          <section class="card picture"><p class="eyebrow">Your area</p><h2>${esc(D.track.name)}</h2><p>${esc(D.track.purpose)}</p><div class="goal"><p class="eyebrow">This week’s goal</p>${esc(D.track.outcome)}</div></section>
          <section class="card"><div class="card-h"><h2>My intention for week ${w}</h2><span class="sub">${done}/${wt.length} tasks done</span></div>
            <form id="intention"><div class="field"><label class="sub" for="int-text">What you are going to do this week, and what “done” looks like by Friday.</label><textarea id="int-text" rows="5" maxlength="3000" placeholder="This week I will…">${esc(intention)}</textarea></div><button class="btn sm" type="submit">Save intention</button></form>
            <div class="meter" style="margin-top:14px"><i style="width:${wt.length ? Math.round(done / wt.length * 100) : 0}%"></i></div></section>
        </div>
        <div class="card-h"><h2>Week ${w}</h2><div class="week-nav"${oneWeek ? ' hidden' : ''}><button class="btn ghost sm" data-week="${w - 1}" ${w <= 1 ? 'disabled' : ''}>← Week ${w - 1}</button><button class="btn ghost sm" data-week="${w + 1}" ${w >= weeks && w >= (p.week || 1) ? 'disabled' : ''}>Week ${w + 1} →</button></div></div>
        <div class="weekdays" style="--n:${days.length}">${days.map(n => {
          const list = D.tasks.filter(t => t.day === n), date = D.programme.dates?.[n];
          return `<div class="wd ${n === p.day ? 'today' : ''}"><div class="wd-h"><b>Day ${n}</b><span class="sub">${date ? esc(fmtDate(date)) : ''}</span></div>
            ${list.length ? `<ul class="tasks">${list.map(t => taskItem(t, { compact: true })).join('')}</ul>` : `<p class="sub">${D.next_tasks_left > 0 ? 'Nothing planned yet. When your tasks are done, press “Next task from BaseLattice” on the Today page.' : 'Nothing planned yet.'}</p>`}</div>`;
        }).join('')}</div>`;
    },
    onboarding() {
      if (course()) return watch() ? watchHome() : courseHome();
      // Netflix-style: the video to watch now as a banner, then every video in a row.
      const isDone = v => v.progress?.done_at && v.check?.done_at;
      const done = D.videos.filter(isDone).length, total = D.videos.length;
      const cur = D.videos.find(v => !v.locked && !isDone(v));
      const i = cur ? D.videos.indexOf(cur) : -1;
      const pending = cur && cur.progress?.done_at && !cur.check?.done_at;
      const started = cur && !pending && (cur.progress?.seconds || 0) > 5;
      const left = cur ? Math.max(1, Math.ceil((cur.seconds - (cur.progress?.seconds || 0)) / 60)) : 0;
      const PLAY = '<svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" fill="currentColor"/></svg>';
      const CHAT = '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/></svg>';
      const mode = pending ? 'check' : 'play';
      const hero = cur ? `<section class="hero screen" data-open="${esc(cur.id)}" data-mode="${mode}">
          <img class="hero-logo" src="/students/assets/bl-logo-orbitron.png" alt="BaseLattice">
          <img class="hero-rodo" src="/students/assets/rodo-round.svg" width="640" height="800" alt="">
          <button class="hero-c" type="button" data-open="${esc(cur.id)}" data-mode="${mode}" aria-label="${pending ? 'Talk to BaseLattice' : started ? 'Continue' : 'Play'}: ${esc(cur.title)}">${pending ? CHAT : PLAY}</button>
          <span class="hero-cap">${pending ? 'Talk to BaseLattice' : started ? `Continue · ${left} min left` : `Play · ${Math.ceil(cur.seconds / 60)} min`}</span>
          <div class="hero-in">
            <p class="hero-k">${pending ? 'Before the next video' : started ? 'Continue watching' : i === 0 ? 'Start here' : 'Up next'} · Video ${i + 1} of ${total} · ${esc(cur.short || '')}</p>
            <h2 class="hero-t">${esc(cur.title)}</h2>
            <p class="hero-s">${esc(pending ? 'You watched it. Now tell BaseLattice what you understood, and the next video opens.' : cur.summary)}</p>
            ${pending ? `<button class="linkbtn hero-again" type="button" data-open="${esc(cur.id)}" data-mode="play">Watch it again</button>` : ''}
          </div>
          ${started ? `<div class="hero-bar"><i style="width:${Math.round(cur.progress.seconds / cur.seconds * 100)}%"></i></div>` : ''}
        </section>`
        : `<section class="hero screen">
          <img class="hero-logo" src="/students/assets/bl-logo-orbitron.png" alt="BaseLattice">
          <img class="hero-rodo" src="/students/assets/rodo-round.svg" width="640" height="800" alt="">
          <div class="hero-in">
            <p class="hero-k">Onboarding · ${total} of ${total}</p>
            <h2 class="hero-t">You finished every video</h2>
            <p class="hero-s">Well done. You can watch any of them again below.</p>
          </div>
        </section>`;
      const status = v => v.locked ? '🔒 Locked' : isDone(v) ? '✓ Done' : v.progress?.done_at ? 'BaseLattice check-in' : (v.progress?.seconds || 0) > 5 ? `${Math.max(1, Math.ceil((v.seconds - v.progress.seconds) / 60))} min left` : `${Math.ceil(v.seconds / 60)} min`;
      return `${hero}
        <div class="row-h"><h2>All videos</h2><span class="sub">${done} of ${total} done · watch each one, then tell BaseLattice what you understood</span></div>
        <div class="rail-wrap">
          <button class="rail-btn prev" type="button" aria-label="Previous videos" hidden><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg></button>
          <div class="rail" id="vrail">${D.videos.map((v, k) => `<button class="vt${v.locked ? ' locked' : ''}${v === cur ? ' now' : ''}" type="button" data-video="${esc(v.id)}" data-i="${k}">
            ${thumb(v)}<span class="vt-t">${esc(v.title)}</span><span class="vt-s${isDone(v) ? ' ok' : v.progress?.done_at && !v.check?.done_at ? ' warn' : ''}">${status(v)}</span></button>`).join('')}</div>
          <button class="rail-btn next" type="button" aria-label="More videos"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg></button>
        </div>`;
    },
    reading() {
      const list = D.readings || [];
      if (readingOpen) {
        const r = readingOpen;
        return `<div class="head"><div><p class="eyebrow">Reading · ${esc(r.minutes)} min read · ${esc(fmtDate(r.published, { day: 'numeric', month: 'long', year: 'numeric' }))}</p><h1>${esc(r.title)}</h1></div><button class="btn ghost sm" type="button" id="reading-back">← All readings</button></div>
          <article class="article">${r.html}</article>
          <p style="margin-top:28px"><button class="btn ghost sm" type="button" id="reading-back-2">← All readings</button></p>`;
      }
      const card = r => `<button class="reading-card" type="button" data-reading="${esc(r.id)}"><span class="sub">${esc(r.short || 'Reading')} · ${esc(r.minutes)} min</span><b>${esc(r.title)}</b><span>${esc(r.summary)}</span></button>`;
      const own = list.filter(r => r.own), other = list.filter(r => !r.own);
      return `${header('Reading', course() ? 'The course’s cheat sheet of every term, and example reports with how a business uses them. Read them at your own pace.' : 'Documents from the BaseLattice team. Read them at your own pace.')}
        ${own.length ? `<div class="readings">${own.map(card).join('')}</div>` : `<p class="sub">No reading for your area yet.${other.length ? ' The one below is written for another area: read it if you are curious.' : ''}</p>`}
        ${other.length ? `<div class="row-h" style="margin-top:24px"><h2>From other areas</h2><span class="sub">Optional</span></div><div class="readings">${other.map(card).join('')}</div>` : ''}`;
    },
    workday() { return courseWorkday(); },
    /* The free course's assignments: real work for the job, each open once the test of its video is
       passed. The list, then one open at a time (workPage). Rodo's marks come from the server. */
    work() {
      if (workOpen) return workPage(workOpen);
      const list = D.work || [], C = D.course.work, done = list.filter(w => w.done_at).length;
      const state = w => w.locked ? `🔒 Opens after the test on video ${w.after.n}` : w.done_at ? `✓ Done · ${w.best} of ${C.total}`
        : w.last?.status === 'pending' ? 'Waiting for BaseLattice’s marks' : w.last ? `${w.last.marks} of ${C.total} · send a new version` : `Open · about ${w.minutes} min`;
      const card = (w, k) => `<button class="reading-card work-card${w.locked ? ' locked' : ''}" type="button" data-work="${esc(w.id)}">
        <span class="sub">Assignment ${k + 1} · after video ${w.after.n}</span><b>${esc(w.title)}</b>
        <span class="work-state${w.done_at ? ' ok' : w.last && !w.locked ? ' warn' : ''}">${esc(state(w))}</span></button>`;
      return `${header('Assignments', `Real work for your job, such as the weekly report. Each one opens after the test on its video. BaseLattice marks it out of ${C.total}, and ${C.pass} marks it done.`)}
        <div class="readings">${list.map(card).join('')}</div>
        <section class="card" style="margin-top:22px"><div class="card-h"><h2>Your assignments</h2><span class="sub">${done} of ${list.length} done</span></div>
          <div class="meter" role="meter" aria-valuemin="0" aria-valuemax="${list.length}" aria-valuenow="${done}" aria-label="Assignments done"><i style="width:${list.length ? Math.round(done / list.length * 100) : 0}%"></i></div>
          <p class="sub" style="margin:12px 0 0">Use the numbers each assignment gives you: they are training examples. The two about your own work ask for no real figures, customer details or passwords. The assignments are practice for your job: your certificate needs the tests only.</p></section>`;
    },
    log() {
      const L = D.track.log;
      return `${header(L.label, esc(D.track.purpose))}
        <div class="cols"><div class="stack"><section class="card"><div class="card-h"><h2>${esc(L.add)}</h2></div>${logForm(L, {}, { shots: true })}</section></div>
        <div class="stack"><section class="card"><div class="card-h"><h2>Your ${esc(L.label.toLowerCase())}</h2><span class="sub">${D.logs.length}</span></div>
          <div class="log-list">${D.logs.map(e => logEntry(L, e)).join('') || `<p class="sub">Nothing yet. Your first ${esc(L.one)} goes on the left.</p>`}</div></section></div></div>`;
    },
    ask() {
      const A = D.ask, msgs = askChat?.messages || [];
      const money = n => `$${Number(n).toFixed(2)}`, used = A.budget_usd ? Math.min(100, Math.round(A.spent_usd / A.budget_usd * 100)) : 100;
      const starters = ASK_STARTERS[D.track.key] || [];
      return `${header('Ask BaseLattice', 'Ask anything about your work, the company or what you are learning. Type it, or speak in Malayalam or English.')}
        <div class="cols ask-cols"><div class="stack"><section class="card ask-card"><div class="card-h"><h2>${askChat ? esc(askChat.title) : 'New question'}</h2>${askChat ? '<button class="btn ghost sm" type="button" id="ask-new">New question</button>' : ''}</div>
          <div class="chat ask-chat" id="ask-chat">${msgs.length ? msgs.map(m => m.role === 'user' ? `<div class="msg me">${esc(m.content)}</div>` : `<div class="msg rodo">${rich(m.content)}</div>`).join('')
            : `<div class="msg rodo">Hi ${esc(firstName(D.student.name) || 'there')}! What would you like to know? No question is too small.</div>${starters.length ? `<div class="ask-starters">${starters.map(q => `<button class="chip-btn" type="button" data-starter="${esc(q)}">${esc(q)}</button>`).join('')}</div>` : ''}`}</div>
          ${A.open ? `<form class="chat-form ask-form" id="ask-form"><textarea id="ask-m" name="m" rows="1" maxlength="1500" placeholder="Ask BaseLattice…" required></textarea><button class="btn wine" type="submit">Send</button></form>${micRow('ask-m')}`
            : `<p class="note">You have used your BaseLattice budget for this internship. If you need more, ask Meshal. Your standup, end-of-day note and video check-ins with BaseLattice still work.</p>`}
        </section></div>
        <div class="stack"><section class="card"><div class="card-h"><h2>Your BaseLattice budget</h2></div>
          <div class="ask-meter" role="meter" aria-valuemin="0" aria-valuemax="${A.budget_usd}" aria-valuenow="${A.spent_usd}" aria-label="BaseLattice budget used"><i style="width:${used}%"></i></div>
          <p class="sub"><b>${money(A.left_usd)}</b> left of ${money(A.budget_usd)}. Every answer costs a little; long chats cost more, so start a new question for a new topic.</p></section>
          <section class="card"><div class="card-h"><h2>Your chats</h2><span class="sub">${A.chats.length}</span></div>
          <div class="ask-list">${A.chats.map(c => `<div class="ask-item${askChat?.id === c.id ? ' on' : ''}"><button type="button" data-ask="${esc(c.id)}"><b>${esc(c.title)}</b><span class="sub">${esc(fmtDate(c.updated_at.slice(0, 10)))} · ${c.questions} question${c.questions === 1 ? '' : 's'}</span></button><button class="ask-rm" type="button" data-ask-rm="${esc(c.id)}" aria-label="Delete this chat" title="Delete">×</button></div>`).join('') || '<p class="sub">Your questions will show here.</p>'}</div></section></div></div>`;
    },
    suggestions() {
      const L = D.suggest, list = D.suggestions || [];
      return `${header(L.label, 'An idea to make BaseLattice or this programme better? Write it, or speak it in Malayalam or English. The team reads every one.')}
        <div class="cols"><div class="stack"><section class="card"><div class="card-h"><h2>${esc(L.add)}</h2></div>${logForm(L)}</section></div>
        <div class="stack"><section class="card"><div class="card-h"><h2>Your suggestions</h2><span class="sub">${list.length}</span></div>
          <div class="log-list">${list.map(e => logEntry(L, e)).join('') || '<p class="sub">Nothing yet. Your first suggestion will show here.</p>'}</div></section></div></div>`;
    },
    history() {
      const rows = D.days;
      // A finished day's stipend, from the server; today (still clocked in) counts at clock-out.
      const earnedOn = d => D.stipend?.days.find(x => x.date === d.date)?.label || (d.clock_in && !d.clock_out ? 'at clock-out' : '—');
      const worked = rows.reduce((a, d) => a + (d.worked_minutes || 0), 0);
      return `${header('Attendance', `Your last ${rows.length} day${rows.length === 1 ? '' : 's'} at work.`)}
        <div class="stats"><div class="stat"><span>Days</span><b>${rows.filter(d => d.clock_in).length}</b></div><div class="stat"><span>Hours worked</span><b>${hm(worked)}</b></div>${D.stipend ? `<div class="stat"><span>Stipend earned</span><b>${esc(D.stipend.money.earned)}</b></div>` : ''}
        <div class="stat"><span>Standups sent</span><b>${rows.filter(d => d.standup).length}</b></div><div class="stat"><span>End-of-day notes</span><b>${rows.filter(d => d.eod).length}<span class="sub"> · ${rows.filter(d => d.eod_late).length} late</span></b></div></div>
        <section class="card"><table class="tbl"><thead><tr><th>Date</th><th>In</th><th>Lunch</th><th>Out</th><th>Worked</th>${D.stipend ? '<th>Earned</th>' : ''}<th>Standup</th><th>End-of-day</th></tr></thead><tbody>
        ${rows.map(d => `<tr><td>${esc(fmtDate(d.date))}</td><td class="mono">${fmtTime(d.clock_in)}</td><td class="mono">${d.lunch_out ? `${fmtTime(d.lunch_out)}–${fmtTime(d.lunch_in)}` : '—'}${d.lunch_minutes > D.rhythm.lunchMinutes ? ` <span class="chip warn">${d.lunch_minutes} min</span>` : ''}</td><td class="mono">${fmtTime(d.clock_out)}</td><td class="mono">${hm(d.worked_minutes || 0)}</td>${D.stipend ? `<td class="mono">${esc(earnedOn(d))}</td>` : ''}
          <td>${d.standup ? '<span class="chip ok">Sent</span>' : '<span class="chip">—</span>'}</td><td>${d.eod ? `<span class="chip ${d.eod_late ? 'warn' : 'ok'}">${d.eod_late ? 'Late' : 'Sent'}</span>` : '<span class="chip">—</span>'}</td></tr>`).join('') || `<tr><td colspan="${D.stipend ? 8 : 7}" class="sub">No days yet. Clock in on the Today page.</td></tr>`}
        </tbody></table></section>`;
    },
    profile() {
      if (course()) return courseProfile();
      const s = D.student;
      return `${header('Profile', esc(s.email))}
        <div class="cols"><section class="card"><div class="card-h"><h2>You and your week</h2></div>
          <form id="profile"><div class="field"><label for="p-name">Name</label><input id="p-name" type="text" maxlength="80" value="${esc(s.name)}" required></div>
          <button class="btn sm" type="submit">Save name</button></form>
          <div style="margin-top:16px">${weekBox(s.join_date, s.end_date, D.zone)}</div>
          <p class="note" style="margin:10px 0 0">End-of-day note due by ${esc(D.rhythm.eodDue)} (${esc(D.zone || 'your time')}).</p></section>
          <section class="card"><div class="card-h"><h2>Your area</h2></div><p><b>${esc(D.track.name)}</b></p><p class="sub">${esc(D.track.purpose)}</p><p class="sub">Your area is set by the BaseLattice team.</p>
          <p class="sub track-note"><b>What the team can see:</b> while the portal is open, the team sees which page you are on and, in a video, where you are and whether it is playing. Nothing else: no screen recording, and nothing you type until you send it.</p>
          <hr style="border:0;border-top:1px solid var(--line);margin:18px 0"><button class="btn ghost" type="button" id="logout">Sign out on every device</button></section></div>
        ${stipendCard()}
        ${(D.documents || []).length ? `<section class="card" style="margin-top:18px"><div class="card-h"><h2>Your documents</h2></div>
          <p class="sub">Open, print or save as a PDF.</p><div class="doc-links">${D.documents.map(d => `<a class="btn ghost" href="${esc(d.link)}" target="_blank" rel="noopener">${esc(d.label)}</a>`).join('')}</div></section>` : ''}`;
    },
  };


  /* ---------- the free course ---------- */
  /* The course page: the video to watch now (or its test) as a banner, every video in a row with its
     test result, then how the course works. The figures (passed, best, tries) come from the server. */
  const PLAY_ICON = '<svg viewBox="0 0 24 24" width="30" height="30" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" fill="currentColor"/></svg>';
  const TEST_ICON = '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 4h6a1 1 0 0 1 1 1v1H8V5a1 1 0 0 1 1-1zM8 6H6v15h12V6h-2"/><path d="M9 14l2 2 4-4.5"/></svg>';
  /* The first chat with Rodo (24 Dec 2026): before video 1, Rodo asks about the learner's work and
     what feels hard; the team reads it. Each answer gets Rodo's reply (or the next set question). */
  const ivFoot = I => I.can_finish ? `${I.answers} answers. Said what you wanted to say? <button class="linkbtn" type="button" id="iv-finish">That’s all for now: open video 1</button>`
    : `${I.answers ? `${I.answers} of at least ${I.min} answers. ` : ''}Video 1 opens after this chat.`;
  function interviewCard(I) {
    return `<section class="card now iv-card" id="iv-card"><div class="card-h"><div class="rodo-h"><img src="/students/assets/rodo-round-small.svg" alt=""><div><h2>Before the videos: a chat with BaseLattice</h2><span class="sub">About 10 minutes · your work, what goes well and what feels hard</span></div></div></div>
      <div class="chat iv-chat" id="iv-chat">${I.messages.map(m => `<div class="msg ${m.role === 'user' ? 'me' : 'rodo'}">${esc(m.content)}</div>`).join('')}</div>
      <form class="chat-form" id="iv-form"><textarea id="iv-m" name="m" rows="2" maxlength="2000" placeholder="Your answer…" required></textarea><button class="btn wine" type="submit">Send</button></form>
      ${micRow('iv-m')}<p class="sub iv-foot" id="iv-foot">${ivFoot(I)}</p></section>`;
  }
  function wireInterview() {
    const card = $('iv-card'), form = $('iv-form');
    if (!form) return;
    const box = $('iv-chat'), ta = form.elements.m, btn = form.querySelector('button');
    box.scrollTop = box.scrollHeight;
    ta.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !touch && !e.isComposing) { e.preventDefault(); form.requestSubmit(); } });
    wireMic(card);
    const foot = I => { $('iv-foot').innerHTML = ivFoot(I); $('iv-finish')?.addEventListener('click', e => act('interview-finish', e.currentTarget, async () => afterInterview((await api('/api/student/interview/finish', {})).interview)).catch(() => {})); };
    foot(D.interview);
    async function afterInterview(I) {
      D.interview = I;
      if (I.status === 'done') {
        quiet(api('/api/student/interview/summary', {})); // BaseLattice writes the summary for the team; nobody waits for it
        D = await api('/api/student/me'); TZ = D.time_zone;
        render(); scrollTo(0, 0);
        return toast('Thank you! Video 1 is open now.');
      }
      box.querySelector('.typing')?.remove();
      box.insertAdjacentHTML('beforeend', `<div class="msg rodo">${esc(I.messages.at(-1).content)}</div>`); box.scrollTop = box.scrollHeight;
      foot(I); ta.disabled = false; ta.focus({ preventScroll: true });
    }
    form.addEventListener('submit', e => {
      e.preventDefault();
      const message = ta.value.trim();
      if (!message) return;
      if (micRec) micRec.stop();
      box.insertAdjacentHTML('beforeend', `<div class="msg me">${esc(message)}</div><div class="msg rodo typing">BaseLattice is reading…</div>`); box.scrollTop = box.scrollHeight;
      ta.value = ''; ta.disabled = true;
      act('interview', btn, async () => {
        try { await afterInterview((await api('/api/student/interview', { message })).interview); }
        catch (err) { box.querySelector('.typing')?.remove(); box.lastElementChild?.remove(); ta.disabled = false; ta.value = message; throw err; }
      }).catch(() => {});
    });
  }
  function courseHome() {
    const C = D.course, total = D.videos.length, done = D.videos.filter(vDone).length, first = firstName(D.student.name);
    const chatFirst = !!D.interview?.required && D.interview.status !== 'done';
    // Videos marked first (2A, 2B, 2C) come before an earlier test that is still to pass.
    const open = v => !v.locked && !vDone(v), cur = D.videos.find(v => v.first && open(v)) || D.videos.find(open), i = cur ? D.videos.indexOf(cur) : -1;
    const mains = D.videos.filter(v => /^\d+$/.test(vn(v))).length, no = cur ? vn(cur) : '';
    const due = !!cur?.progress?.done_at, last = cur?.quiz?.last || null, waiting = last?.status === 'pending';
    const started = cur && !due && (cur.progress?.seconds || 0) > 5;
    const left = cur ? Math.max(1, Math.ceil((cur.seconds - (cur.progress?.seconds || 0)) / 60)) : 0;
    const mode = due ? 'quiz' : 'play';
    const cap = !cur ? '' : due ? (waiting ? 'See your test' : last ? 'Try the test again' : 'Take the test') : started ? `Continue · ${left} min left` : `Play · ${Math.ceil(cur.seconds / 60)} min`;
    const sub = !cur ? '' : !due ? cur.summary : waiting ? 'BaseLattice has not marked your written answer yet. Open the test and press “Mark it again”.'
      : last ? `Your last try: ${last.total} of ${C.total}. You need ${C.pass}. Watch the video again or let BaseLattice explain in Malayalam, then try again.`
        : `You watched it. Now the test: 5 questions and 1 short written answer. ${C.pass} of ${C.total} passes and opens the next video.`;
    const art = '<img class="hero-logo" src="/students/assets/bl-logo-orbitron.png" alt="BaseLattice"><img class="hero-rodo" src="/students/assets/rodo-round.svg" width="640" height="800" alt="">';
    const hero = chatFirst ? interviewCard(D.interview) : cur ? `<section class="hero screen" data-open="${esc(cur.id)}" data-mode="${mode}">${art}
        <button class="hero-c" type="button" data-open="${esc(cur.id)}" data-mode="${mode}" aria-label="${esc(cap)}: ${esc(cur.title)}">${due ? TEST_ICON : PLAY_ICON}</button>
        <span class="hero-cap">${esc(cap)}</span>
        <div class="hero-in">
          <p class="hero-k">${due ? 'Your test' : started ? 'Continue watching' : i === 0 ? 'Start here' : 'Up next'} · Video ${esc(no)}${/^\d+$/.test(no) ? ` of ${mains}` : ''} · ${esc(cur.short || '')}</p>
          <h2 class="hero-t">${esc(cur.title)}</h2>
          <p class="hero-s">${esc(sub)}</p>
          ${due ? `<button class="linkbtn hero-again" type="button" data-open="${esc(cur.id)}" data-mode="play">Watch it again</button>` : ''}
        </div>
        ${started ? `<div class="hero-bar"><i style="width:${Math.round(cur.progress.seconds / cur.seconds * 100)}%"></i></div>` : ''}
      </section>`
      : `<section class="hero screen">${art}
        <div class="hero-in">
          <p class="hero-k">The course · ${done} of ${total} passed</p>
          <h2 class="hero-t">You passed every test</h2>
          <p class="hero-s">Well done${first ? `, ${esc(first)}` : ''}. ${C.done ? 'Your course certificate is on your Profile.' : 'Your certificate will be on your Profile.'} You can watch any video again below.</p>
          ${C.done ? '<a class="btn wine sm" style="justify-self:start" href="#profile">Open my certificate</a>' : ''}
        </div>
      </section>`;
    const status = v => v.locked ? (chatFirst && v === D.videos[0] ? '🔒 After the chat' : '🔒 Locked') : v.quiz?.passed_at ? `✓ Passed · ${v.quiz.best} of ${C.total}`
      : v.progress?.done_at ? (v.quiz?.last?.status === 'pending' ? 'Test: waiting for marks' : v.quiz?.last ? `Test: ${v.quiz.last.total} of ${C.total} · try again` : 'Take the test')
        : (v.progress?.seconds || 0) > 5 ? `${Math.max(1, Math.ceil((v.seconds - v.progress.seconds) / 60))} min left` : `${Math.ceil(v.seconds / 60)} min`;
    return `${planWaits() && !chatFirst ? `${workdayNudge(chatFirst)}${hero}` : `${hero}${workdayNudge(chatFirst)}`}
      <div class="row-h"><h2>All videos</h2><span class="sub">${chatFirst ? 'Video 1 opens after your chat with BaseLattice' : `${done} of ${total} passed · watch each video, then pass its test (${C.pass} of ${C.total})`}</span></div>
      <div class="rail-wrap">
        <button class="rail-btn prev" type="button" aria-label="Previous videos" hidden><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg></button>
        <div class="rail" id="vrail">${D.videos.map((v, k) => `<button class="vt${v.locked ? ' locked' : ''}${v === cur ? ' now' : ''}" type="button" data-video="${esc(v.id)}" data-i="${k}">
          ${thumb(v)}<span class="vt-t">${esc(v.title)}</span><span class="vt-s${v.quiz?.passed_at ? ' ok' : v.progress?.done_at ? ' warn' : ''}">${esc(status(v))}</span></button>`).join('')}</div>
        <button class="rail-btn next" type="button" aria-label="More videos"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg></button>
      </div>
      <div class="cols course-info">
        <section class="card"><div class="card-h"><h2>How the course works</h2></div><ol class="course-notes">${(C.notes || []).map(t => `<li>${esc(t)}</li>`).join('')}</ol></section>
        <section class="card"><div class="card-h"><h2>Your progress</h2><span class="sub">${done} of ${total} passed</span></div>
          <div class="meter" role="meter" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${done}" aria-label="Tests passed"><i style="width:${total ? Math.round(done / total * 100) : 0}%"></i></div>
          <p class="sub" style="margin:12px 0 0">${C.done ? 'You passed every test. <a href="#profile">Your certificate</a> is on your Profile.' : `Pass all ${total} tests and your course certificate appears on your Profile, with a number anyone can check.`}</p>
          ${workLine()}
          ${(D.readings || []).length ? '<p class="sub" style="margin:10px 0 0"><a href="#reading">Reading</a>: a cheat sheet of every term, and example reports with how a business uses them.</p>' : ''}</section>
      </div>`;
  }
  /* A course that is only watched: the video to watch now, then every video, all open, in any order. */
  function watchHome() {
    const C = D.course, total = D.videos.length, done = D.videos.filter(vDone).length;
    const cur = D.videos.find(v => !vDone(v) && (v.progress?.seconds || 0) > 5) || D.videos.find(v => !vDone(v)) || D.videos[0], i = D.videos.indexOf(cur);
    const started = !vDone(cur) && (cur.progress?.seconds || 0) > 5, left = Math.max(1, Math.ceil((cur.seconds - (cur.progress?.seconds || 0)) / 60));
    const cap = started ? `Continue · ${left} min left` : `Play · ${Math.ceil(cur.seconds / 60)} min`;
    const art = '<img class="hero-logo" src="/students/assets/bl-logo-orbitron.png" alt="BaseLattice"><img class="hero-rodo" src="/students/assets/rodo-round.svg" width="640" height="800" alt="">';
    const status = v => vDone(v) ? '✓ Watched' : (v.progress?.seconds || 0) > 5 ? `${Math.max(1, Math.ceil((v.seconds - v.progress.seconds) / 60))} min left` : `${Math.ceil(v.seconds / 60)} min`;
    return `<section class="hero screen" data-open="${esc(cur.id)}" data-mode="play">${art}
        <button class="hero-c" type="button" data-open="${esc(cur.id)}" data-mode="play" aria-label="${esc(cap)}: ${esc(cur.title)}">${PLAY_ICON}</button>
        <span class="hero-cap">${esc(cap)}</span>
        <div class="hero-in">
          <p class="hero-k">${started ? 'Continue watching' : done === total ? 'Watch again' : i === 0 ? 'Start here' : 'Up next'} · Video ${i + 1} of ${total} · ${esc(cur.short || '')}</p>
          <h2 class="hero-t">${esc(cur.title)}</h2>
          <p class="hero-s">${esc(cur.summary)}</p>
        </div>
        ${started ? `<div class="hero-bar"><i style="width:${Math.round(cur.progress.seconds / cur.seconds * 100)}%"></i></div>` : ''}
      </section>
      <div class="row-h"><h2>All videos</h2><span class="sub">${done} of ${total} watched · in any order</span></div>
      <div class="rail-wrap">
        <button class="rail-btn prev" type="button" aria-label="Previous videos" hidden><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 5l-7 7 7 7"/></svg></button>
        <div class="rail" id="vrail">${D.videos.map((v, k) => `<button class="vt${v === cur ? ' now' : ''}" type="button" data-video="${esc(v.id)}" data-i="${k}">
          ${thumb(v)}<span class="vt-t">${esc(v.title)}</span><span class="vt-s${vDone(v) ? ' ok' : ''}">${esc(status(v))}</span></button>`).join('')}</div>
        <button class="rail-btn next" type="button" aria-label="More videos"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5l7 7-7 7"/></svg></button>
      </div>
      <div class="cols course-info">
        <section class="card"><div class="card-h"><h2>How it works</h2></div><ol class="course-notes">${(C.notes || []).map(t => `<li>${esc(t)}</li>`).join('')}</ol></section>
        <section class="card"><div class="card-h"><h2>Your progress</h2><span class="sub">${done} of ${total} watched</span></div>
          <div class="meter" role="meter" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${done}" aria-label="Videos watched"><i style="width:${total ? Math.round(done / total * 100) : 0}%"></i></div>
          <p class="sub" style="margin:12px 0 0">A video counts as watched when you reach its end.</p></section>
      </div>`;
  }
  /* ---------- Today at work (25 Dec 2026) ----------
     Every day the learner tells Rodo the tasks they got at work; Rodo helps with each one (what it really
     asks, the questions to ask back, the first steps, a message to send) and keeps their plan: one task list
     across the days (now, this week, next week, the manager's questions), each task with "Help me understand".
     When the team made a plan and asked, Rodo goes through it with them first. The team reads it. Earlier
     days can be read again. Server: students-workday.js and students-coach.js. */
  const WD_STATE = { new: 'New', doing: 'Doing', done: 'Done', stuck: 'Stuck' };
  const wdFoot = T => T.status === 'done' ? 'Done for today. Write again any time today to add more.'
    : T.can_finish ? `${T.answers} message${T.answers === 1 ? '' : 's'} today. <button class="linkbtn" type="button" id="wd-finish">Done for today</button>`
      : 'Meshal and the BaseLattice team read this chat, to make the next videos from your real work.';
  // A task: its number (the same in every chat), who asked and by when, and on today's plan "Help me understand".
  const wdTask = (t, help) => `<li><span class="wd-n">${t.n ?? '·'}</span><div class="wd-t"><b>${esc(t.title)}</b>${t.from || t.due ? `<span class="sub">${[t.from && `from ${esc(t.from)}`, t.due && esc(t.due)].filter(Boolean).join(' · ')}</span>` : ''}${help && t.status !== 'done' ? `<button class="linkbtn wd-help" type="button" data-wd-help="${t.n}">${t.from ? 'Help me understand' : 'Help me with this'}</button>` : ''}</div><span class="chip${t.status === 'done' ? ' ok' : t.status === 'stuck' ? ' warn' : ''}">${esc(WD_STATE[t.status] || t.status)}</span></li>`;
  const wdTasks = T => `<div class="card-h"><h2>That day’s tasks</h2><span class="sub">${T.tasks.length}</span></div>
    ${T.tasks.length ? `<ul class="wd-tasks">${T.tasks.map(t => wdTask(t, false)).join('')}</ul>` : '<p class="sub">No tasks that day.</p>'}`;
  /* Today: the plan, one list across the days: the tasks now, this week, next week, and the questions their
     manager asks them (each one a task). The team may have made it; Rodo keeps it from the chat. */
  const planWaits = () => ['pending', 'open'].includes(D.workday?.plan?.review);
  const wdPlan = P => `<div class="card-h"><h2>${P.made ? 'Your plan' : 'Your tasks'}</h2><span class="sub">${P.open} open</span></div>
    ${['pending', 'open'].includes(P.review) ? '<p class="sub wd-plan-note">BaseLattice is going through it with you in the chat. Tell it what is missing or wrong.</p>' : ''}
    ${P.places.length ? P.places.map(g => `<p class="wd-place">${esc(g.label)}</p><ul class="wd-tasks">${g.tasks.map(t => wdTask(t, !D.viewing)).join('')}</ul>`).join('') : '<p class="sub">BaseLattice writes your tasks here as you tell it about them.</p>'}
    ${P.done.length ? `<details class="wd-done"><summary>Done lately (${P.done.length})</summary><ul class="wd-tasks">${P.done.map(t => wdTask(t, false)).join('')}</ul></details>` : ''}`;
  // On the Course page: today's day at work, under the video banner; above it while the team's plan waits.
  function workdayNudge(chatFirst) {
    const B = D.workday;
    if (!B?.open || chatFirst) return '';
    if (planWaits()) return `<section class="card wd-nudge wd-plan-first"><div class="rodo-h"><img src="/students/assets/rodo-round-small.svg" alt=""><div><h2>BaseLattice has a plan for you</h2>
      <span class="sub">${B.plan.review === 'open' ? 'Let’s finish it together: a few more questions from BaseLattice.' : 'We looked at your situation at work and made a plan for you. To make it better, BaseLattice has a few questions.'}</span></div></div>
      <a class="btn wine sm" href="#workday">Open my plan</a></section>`;
    return `<section class="card wd-nudge"><div class="rodo-h"><img src="/students/assets/rodo-round-small.svg" alt=""><div><h2>Today at work · Day ${B.day} of ${B.of}</h2>
      <span class="sub">${B.answers ? `You told BaseLattice about ${B.tasks} task${B.tasks === 1 ? '' : 's'} today. Add more, or tell it how one went.` : B.working_day ? 'Tell BaseLattice the tasks you got today: it helps you understand each one, plan it and write your reply.' : 'It’s your weekend. On your next working day, tell BaseLattice the tasks you get: it helps with each one.'}</span></div></div>
      <a class="btn wine sm" href="#workday">${B.answers ? 'Open today' : 'Tell BaseLattice'}</a></section>`;
  }
  function courseWorkday() {
    const W = WD, B = D.workday;
    const head = header('Today at work', 'Every working day, tell BaseLattice the tasks you got at work: it helps you understand each one, plan it and write your reply.');
    if (!W) return `${head}<section class="card"><p class="sub">Opening your day…</p></section>`;
    const T = wdShown || W.workday, past = !T.today, S = W.settings, review = ['pending', 'open'].includes(W.plan?.review);
    return `${head}
      <div class="cols"><div class="stack"><section class="card now iv-card wd-card" id="wd-card"><div class="card-h"><div class="rodo-h"><img src="/students/assets/rodo-round-small.svg" alt=""><div><h2>${past ? `Day ${T.day} · ${esc(fmtDate(T.date))}` : `Today · Day ${T.day} of ${T.of}`}</h2><span class="sub">${past ? 'An earlier day, to read again' : review ? 'Your plan: a few questions from BaseLattice' : W.working_day ? 'Your tasks from work, one by one' : 'Your weekend: plan the week ahead, if you like'}</span></div></div>${past ? '<button class="btn ghost sm" type="button" id="wd-back">Back to today</button>' : ''}</div>
        <div class="chat iv-chat" id="wd-chat">${T.messages.map(m => m.role === 'user' ? `<div class="msg me">${esc(m.content)}</div>` : `<div class="msg rodo">${rich(m.content)}</div>`).join('')}</div>
        ${past ? '' : `<form class="chat-form" id="wd-form"><textarea id="wd-m" name="m" rows="2" maxlength="2000" placeholder="${review ? 'Your answer…' : 'A task from today…'}" required></textarea><button class="btn wine" type="submit">Send</button></form>${micRow('wd-m')}<p class="sub iv-foot" id="wd-foot">${wdFoot(T)}</p>`}</section></div>
      <div class="stack"><section class="card" id="wd-tasks">${past ? wdTasks(T) : wdPlan(W.plan)}</section>
        <section class="card"><div class="card-h"><h2>Your days</h2><span class="sub">${W.days.length}</span></div>
          ${W.days.length ? `<div class="wd-days">${W.days.map(d => `<button type="button" data-wd-day="${esc(d.date)}"${wdShown?.date === d.date ? ' class="on"' : ''}><b>Day ${d.day} · ${esc(fmtDate(d.date))}</b><span class="sub">${d.tasks} task${d.tasks === 1 ? '' : 's'} · ${d.answers} message${d.answers === 1 ? '' : 's'}</span></button>`).join('')}</div>` : '<p class="sub">Your earlier days show here, to read again.</p>'}</section>
        <section class="card"><div class="card-h"><h2>Reminder</h2></div>
          <form class="wd-remind" id="wd-remind"><label class="terms-ok"><input type="checkbox" name="remind"${S.remind ? ' checked' : ''}> <span>Remind me by email at</span></label>
          <select name="remind_at" aria-label="Reminder time">${S.times.map(t => `<option${t === S.remind_at ? ' selected' : ''}>${t}</option>`).join('')}</select></form>
          <p class="sub" style="margin:8px 0 0">On working days, only when you haven’t told BaseLattice anything yet. Times are in ${esc(S.zone)} time.</p></section></div></div>`;
  }
  async function loadWorkday() {
    if (wdLoading) return;
    wdLoading = true;
    try {
      WD = await api('/api/student/workday'); wdAt = Date.now();
      const T = WD.workday;
      D.workday = { ...D.workday, date: T.date, day: T.day, answers: T.answers, tasks: T.tasks.length, working_day: WD.working_day, plan: { made: WD.plan.made, review: WD.plan.review, open: WD.plan.open } };
      if (page() === 'workday') render();
      // Earlier days left open: Rodo sums them up for the team (nobody waits for it).
      if (!D.viewing) for (const date of WD.summarize || []) quiet(api('/api/student/workday/summary', { date }));
    } catch (e) { if (e.status === 401) showLogin('Your session ended. Sign in again.'); else toast(e.message, true); }
    finally { wdLoading = false; }
  }
  function mountWorkday() {
    if (!WD || Date.now() - wdAt > 300e3) { loadWorkday(); if (!WD) return; }
    $('wd-back')?.addEventListener('click', () => { wdShown = null; render(); });
    document.querySelectorAll('[data-wd-day]').forEach(b => b.addEventListener('click', () => act(`wd-day-${b.dataset.wdDay}`, b, async () => {
      wdShown = (await api(`/api/student/workday/${encodeURIComponent(b.dataset.wdDay)}`)).day; render(); $('wd-card')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    }).catch(() => {})));
    $('wd-remind')?.addEventListener('change', e => {
      const f = e.currentTarget, body = { remind: f.remind.checked, remind_at: f.remind_at.value };
      act('wd-remind', null, async () => { WD.settings = (await api('/api/student/workday/settings', body)).settings; }, body.remind ? `Reminder on: ${body.remind_at} on working days.` : 'Reminder off.').catch(() => {});
    });
    wireWorkdayChat();
  }
  function wireWorkdayChat() {
    const card = $('wd-card'), form = $('wd-form'), box = $('wd-chat');
    if (!box) return;
    // Rodo's latest words from their start: a long message (the plan) would else open at its end.
    const reveal = m => {
      if (!m) { box.scrollTop = box.scrollHeight; return; }
      const top = box.scrollTop + m.getBoundingClientRect().top - box.getBoundingClientRect().top - 8;
      box.scrollTop = box.scrollHeight - top > box.clientHeight ? top : box.scrollHeight;
    };
    reveal([...box.querySelectorAll('.msg.rodo')].at(-1));
    if (!form) return;
    const ta = form.elements.m, btn = form.querySelector('button');
    ta.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !touch && !e.isComposing) { e.preventDefault(); form.requestSubmit(); } });
    wireMic(card);
    const foot = T => { $('wd-foot').innerHTML = wdFoot(T); $('wd-finish')?.addEventListener('click', e => act('wd-finish', e.currentTarget, async () => after((await api('/api/student/workday/finish', {})).workday)).catch(() => {})); };
    foot(WD.workday);
    // "Help me understand" on a task of the plan: the question goes to Rodo as the learner's message.
    const helpButtons = () => $('wd-tasks').querySelectorAll('[data-wd-help]').forEach(b => b.addEventListener('click', () => {
      const t = WD.plan.places.flatMap(g => g.tasks).find(x => String(x.n) === b.dataset.wdHelp);
      if (!t || ta.disabled) return;
      ta.value = t.from ? `Help me understand task ${t.n}: ${t.title}. What exactly is ${t.from} asking for?` : `Help me with task ${t.n}: ${t.title}. How do I do it?`;
      card.scrollIntoView({ block: 'start', behavior: 'smooth' }); form.requestSubmit();
    }));
    helpButtons();
    function after(T, P) {
      const was = WD.workday.status;
      WD.workday = T; if (P) WD.plan = P;
      D.workday = { ...D.workday, answers: T.answers, tasks: T.tasks.length, ...(P && { plan: { made: P.made, review: P.review, open: P.open } }) };
      if (T.status === 'done' && was !== 'done') {
        quiet(api('/api/student/workday/summary', { date: T.date })); // BaseLattice sums up the day for the team; nobody waits for it
        render(); return toast('Done for today. Thank you!');
      }
      box.querySelector('.typing')?.remove();
      // Rodo's reply, and his next words when he goes on (the plan, when the team asked for it).
      const mine = T.messages.map(m => m.role).lastIndexOf('user'), shown = box.querySelectorAll('.msg').length;
      box.insertAdjacentHTML('beforeend', T.messages.slice(mine + 1).map(m => `<div class="msg rodo">${rich(m.content)}</div>`).join(''));
      reveal(box.querySelectorAll('.msg')[shown]);
      $('wd-tasks').innerHTML = wdPlan(WD.plan); helpButtons();
      ta.placeholder = ['pending', 'open'].includes(WD.plan.review) ? 'Your answer…' : 'A task from today…';
      foot(T); nav(); ta.disabled = false; ta.focus({ preventScroll: true });
    }
    form.addEventListener('submit', e => {
      e.preventDefault();
      const message = ta.value.trim();
      if (!message) return;
      if (micRec) micRec.stop();
      box.insertAdjacentHTML('beforeend', `<div class="msg me">${esc(message)}</div><div class="msg rodo typing">BaseLattice is reading…</div>`); box.scrollTop = box.scrollHeight;
      ta.value = ''; ta.disabled = true;
      act('workday', btn, async () => {
        try { const r = await api('/api/student/workday', { message }); after(r.workday, r.plan); }
        catch (err) { box.querySelector('.typing')?.remove(); box.lastElementChild?.remove(); ta.disabled = false; ta.value = message; throw err; }
      }).catch(() => {});
    });
  }
  // The course page's line on the assignments: how many are done and the one to do now.
  function workLine() {
    const list = D.work || [];
    if (!list.length) return '';
    const done = list.filter(w => w.done_at).length, now = list.find(w => !w.locked && !w.done_at);
    return `<p class="sub" style="margin:10px 0 0"><a href="#work">Assignments</a>: ${done} of ${list.length} done.${now ? ` Open now: <a href="#work" data-work-go="${esc(now.id)}">${esc(now.title)}</a>.` : list.every(w => w.locked) ? ' The first opens after the test on video ' + list[0].after.n + '.' : ''}</p>`;
  }
  /* The course learner's Profile: their name (as the certificate prints it), the course and the certificate. */
  function courseProfile() {
    const s = D.student, C = D.course, cert = (D.documents || []).find(d => d.kind === 'course');
    return `${header('Profile', esc(s.email))}
      <div class="cols"><section class="card"><div class="card-h"><h2>You</h2></div>
        <form id="profile"><div class="field"><label for="p-name">Name</label><input id="p-name" type="text" maxlength="80" value="${esc(s.name)}" required><span class="hint">${watch() ? 'The name the BaseLattice team sees.' : 'Your certificate shows this name. Write it as you want it printed.'}</span></div>
        <button class="btn sm" type="submit">Save name</button></form></section>
        <section class="card"><div class="card-h"><h2>Your course</h2></div><p><b>${esc(D.track.name)}</b></p><p class="sub">${watch() ? `Private · ${C.videos} videos · ${C.watched || 0} of ${C.videos} watched` : `Free · ${C.videos} videos · ${C.passed} of ${C.videos} tests passed`}</p>
        <p class="sub track-note"><b>What the team can see:</b> while the portal is open, the team sees which page you are on and, in a video, where you are and whether it is playing. ${watch() ? 'They also see which videos you watched. Nothing else: no screen recording.' : 'They also see your chat with BaseLattice, your test answers, your assignments and their marks. Nothing else: no screen recording, and nothing you type until you send it.'}</p>
        <hr style="border:0;border-top:1px solid var(--line);margin:18px 0"><button class="btn ghost" type="button" id="logout">Sign out on every device</button></section></div>
      ${watch() ? '' : `<section class="card" style="margin-top:18px"><div class="card-h"><h2>Your certificate</h2></div>
        ${cert ? `<p class="sub">You passed every test. Open, print or save it as a PDF.</p><div class="doc-links"><a class="btn wine" href="${esc(cert.link)}" target="_blank" rel="noopener">${esc(cert.label)}</a></div>`
          : `<p class="sub">Pass all ${C.videos} tests and your course certificate appears here, with a number anyone can check. ${C.passed} of ${C.videos} passed so far.</p>
            <div class="meter"><i style="width:${C.videos ? Math.round(C.passed / C.videos * 100) : 0}%"></i></div>`}</section>`}`;
  }

  /* One assignment, open: the brief, the practice numbers, what to hand in, then Rodo's marks on the
     last version or the box to write it in. A draft stays in this browser until it is sent. */
  let workForm = null; // the assignment whose "Send a new version" box is open
  const workDraftKey = id => `bl-st-work-${D.student.id}-${id}`;
  const workDraft = id => { try { return localStorage.getItem(workDraftKey(id)); } catch { return null; } };
  const keepWorkDraft = (id, t) => { try { if (t.trim()) localStorage.setItem(workDraftKey(id), t); else localStorage.removeItem(workDraftKey(id)); } catch { /* private mode */ } };
  function workResult(a, w) {
    const pend = a.status === 'pending', title = a.done ? 'Done' : pend ? 'Waiting for BaseLattice’s marks' : `Not yet: you need ${w.pass}`;
    const note = x => `<li class="${x.marks >= x.of ? 'ok-i' : x.marks > 0 ? 'part-i' : 'no-i'}">${esc(x.note)} <span class="sub">(${x.marks} of ${x.of})</span></li>`;
    const marked = a.status === 'marked' ? `${a.by === 'team' ? `<p class="note"><b>Marked by the BaseLattice team: ${a.marks} of ${w.total}.</b>${a.team_note ? ` ${esc(a.team_note)}` : ''}</p>` : ''}
        ${a.notes.length ? `${a.by === 'team' ? '<p class="sub">BaseLattice’s notes:</p>' : ''}<ul class="quiz-list">${a.notes.map(note).join('')}</ul>` : ''}
        ${a.feedback ? `<p class="quiz-fb">${esc(a.feedback)}</p>` : ''}${a.feedback_ml ? `<p class="quiz-ml" lang="ml">${esc(a.feedback_ml)}</p>` : ''}`
      : '<p class="note">BaseLattice could not mark this yet. Press “Mark it again”. If it still does not work, the team will mark it for you.</p>';
    return {
      head: `<div class="quiz-res ${a.done ? 'ok' : pend ? '' : 'no'}"><div class="quiz-score"><b class="mono">${pend ? '…' : a.marks}</b><span>of ${w.total}</span></div>
        <div><b>${title}</b><span class="sub">Version ${a.n} · ${esc(fmtDate(a.at.slice(0, 10)))}</span></div></div>`,
      body: `<h3 class="quiz-h">BaseLattice’s notes</h3>${marked}<details class="quiz-old"><summary>What you sent</summary><p class="quiz-text">${nl(a.text)}</p></details>`,
    };
  }
  function workPage(w) {
    const list = D.work || [], k = list.findIndex(x => x.id === w.id), last = w.attempts.at(-1) || null;
    const done = !!w.done_at, waiting = last?.status === 'pending';
    const form = !w.locked && !done && !waiting && w.tries_left > 0 && (!last || workForm === w.id);
    const ml = !form && !!last?.feedback_ml;
    const after = list[k]?.after;
    const acts = [];
    if (waiting) acts.push('<button class="btn wine" type="button" id="wk-mark">Mark it again</button>');
    if (last && !done && !waiting && !form && w.tries_left > 0) acts.push('<button class="btn wine" type="button" id="wk-again">Send a new version</button>');
    if (ml) acts.push('<button class="btn ghost" type="button" id="wk-ml" aria-pressed="false">Explain in Malayalam</button>');
    if (done) acts.push(`<button class="btn ${k + 1 < list.length && !list[k + 1].locked ? 'ghost' : 'wine'}" type="button" data-work-back>All assignments</button>`);
    if (done && k + 1 < list.length && !list[k + 1].locked) acts.push(`<button class="btn wine" type="button" data-work="${esc(list[k + 1].id)}">Next: ${esc(list[k + 1].title)}</button>`);
    const res = !form && last ? workResult(last, w) : null;
    const limit = !done && !waiting && !w.locked && w.tries_left <= 0 ? `<p class="note">You have sent this assignment ${w.tries_per_day} times today. Read BaseLattice’s notes and send it again tomorrow.</p>` : '';
    const d = w.data;
    const table = d ? `<section class="card"><div class="card-h"><h2>The numbers</h2><span class="sub">${esc(d.caption)}</span></div>
        <table class="tbl"><thead><tr>${d.head.map(h => `<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${d.rows.map(r => `<tr>${r.map((c, i) => i ? `<td class="mono">${esc(c)}</td>` : `<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>
        ${(d.notes || []).length ? `<ul class="work-notes">${d.notes.map(n => `<li>${esc(n)}</li>`).join('')}</ul>` : ''}</section>` : '';
    const old = w.attempts.length > (form ? 0 : 1) ? `<details class="quiz-old"><summary>Earlier versions (${w.attempts.length - (form ? 0 : 1)})</summary><ul>${w.attempts.slice(0, form ? undefined : -1).reverse().map(a => `<li>Version ${a.n} · ${esc(fmtDate(a.at.slice(0, 10)))} · ${a.marks ?? '…'} of ${w.total}${a.done ? ' · done' : ''}</li>`).join('')}</ul></details>` : '';
    const text = workDraft(w.id) ?? (last && !done ? last.text : '');
    const box = form ? `<form class="quiz-form" id="work-form" novalidate>
        <div class="field quiz-w">
          <textarea id="work-text" name="text" rows="14" maxlength="8000" aria-label="Your work" placeholder="Write in English. You can explain in Malayalam too, but keep the terms and the numbers in English.">${esc(text)}</textarea>
          ${micRow('work-text')}<span class="sub" id="work-count"></span></div>
        <p class="sub">${w.tries_left} of ${w.tries_per_day} tries left today. Your draft stays in this browser until you send it. BaseLattice marks it in a few seconds.</p>
        <p class="err" id="work-err" hidden></p>
        <div class="quiz-acts"><button class="btn wine" type="submit">Send to BaseLattice</button>${last ? '<button class="btn ghost" type="button" id="wk-cancel">Back to BaseLattice’s notes</button>' : ''}</div></form>` : '';
    return `<div class="head"><div><p class="eyebrow">Assignment ${k + 1} of ${list.length} · about ${esc(w.minutes)} min${done ? ' · ✓ done' : ''}</p><h1>${esc(w.title)}</h1></div><button class="btn ghost sm" type="button" data-work-back>← All assignments</button></div>
      <div class="stack work-page">
        <section class="card"><div class="card-h"><h2>The task</h2>${done ? `<span class="chip ok">✓ Done · ${w.best} of ${w.total}</span>` : ''}</div><p class="work-brief">${esc(w.brief)}</p>
          <h3 class="quiz-h">What to hand in</h3><ol class="course-notes">${w.hand_in.map(h => `<li>${esc(h)}</li>`).join('')}</ol></section>
        ${table}
        <section class="card"><div class="card-h"><h2>${form ? (last ? `Version ${w.attempts.length + 1}` : 'Your work') : 'BaseLattice’s marks'}</h2><span class="sub">${w.pass} of ${w.total} marks it done</span></div>
          <div class="quiz" id="work">${w.locked ? `<p class="note">This assignment opens after you pass the test on video ${after?.n || ''}${after?.title ? `, “${esc(after.title)}”` : ''}. You can read it now.</p>` : ''}
            ${res ? res.head : ''}${limit}${acts.length ? `<div class="quiz-acts">${acts.join('')}</div>` : ''}${res ? res.body : ''}${box}${old}</div></section>
      </div>`;
  }
  /* The Assignments page's buttons: open one, back to the list, send, mark again, the Malayalam. */
  async function openWorkPage(id, b) {
    await act(`work-${id}`, b, async () => { const r = await api(`/api/student/work/${encodeURIComponent(id)}`); workOpen = r.work; workForm = null; render(); scrollTo(0, 0); }).catch(() => {});
  }
  function afterWork(r) {
    const a = r.work.attempts.at(-1);
    workOpen = r.work; D.work = r.list; workForm = null;
    render(); $('work')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    if (a?.done) toast(`Done: ${a.marks} of ${r.work.total}. Well done!`);
    else if (a?.status === 'pending') toast('BaseLattice could not mark it yet. Press “Mark it again”.');
    else if (a) toast(`${a.marks} of ${r.work.total}. You need ${r.work.pass}. Read BaseLattice’s notes, then send a new version.`);
  }
  function wireWork() {
    document.querySelectorAll('[data-work]').forEach(b => b.addEventListener('click', () => openWorkPage(b.dataset.work, b)));
    document.querySelectorAll('[data-work-back]').forEach(b => b.addEventListener('click', () => { workOpen = null; workForm = null; render(); scrollTo(0, 0); }));
    if (!workOpen) return;
    const w = workOpen;
    $('wk-again')?.addEventListener('click', () => { workForm = w.id; render(); $('work-text')?.focus(); });
    $('wk-cancel')?.addEventListener('click', () => { workForm = null; render(); });
    $('wk-ml')?.addEventListener('click', e => {
      const on = $('work').classList.toggle('ml-on');
      e.currentTarget.setAttribute('aria-pressed', String(on)); e.currentTarget.textContent = on ? 'Hide the Malayalam' : 'Explain in Malayalam';
      if (on) $('work').querySelector('.quiz-ml')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    });
    $('wk-mark')?.addEventListener('click', e => act('work-mark', e.currentTarget, async () => afterWork(await api(`/api/student/work/${encodeURIComponent(w.id)}/mark`, {}))).catch(() => {}));
    const f = $('work-form');
    if (!f) return;
    const ta = f.elements.text, count = $('work-count');
    const words = () => ta.value.trim().split(/\s+/).filter(Boolean).length;
    const keep = () => { keepWorkDraft(w.id, ta.value); const n = words(); count.textContent = `${n} word${n === 1 ? '' : 's'} · at least ${w.min_words}`; };
    f.addEventListener('input', keep); keep();
    wireMic(f);
    f.addEventListener('submit', async e => {
      e.preventDefault();
      const err = m => { $('work-err').textContent = m; $('work-err').hidden = false; };
      $('work-err').hidden = true;
      if (words() < w.min_words) { ta.focus(); return err(`Write a little more first: at least ${w.min_words} words. You have ${words()}.`); }
      if (micRec) micRec.stop();
      const btn = f.querySelector('button[type=submit]'); btn.disabled = true; btn.textContent = 'BaseLattice is marking your work…';
      try {
        const r = await api(`/api/student/work/${encodeURIComponent(w.id)}`, { text: ta.value.trim() });
        keepWorkDraft(w.id, ''); afterWork(r);
      } catch (x) {
        if (x.status === 401) return showLogin('Your session ended. Sign in again.');
        btn.disabled = false; btn.textContent = 'Send to BaseLattice';
        // Done, waiting or out of tries in another window: show it as it is now (the draft is kept).
        if (x.status === 409 || x.status === 429) { toast(x.message, true); return openWorkPage(w.id); }
        err(x.message);
      }
    });
  }

  /* ---------- stipend: earned, paid and each payment's receipt ----------
     The server works every figure out (stipendFor); the portal only shows them. */
  // How far along the letter's estimate (every working day clocked in full) the student is.
  const estimateBar = st => st.estimate > 0 ? `<div class="meter pay-meter" role="meter" aria-valuemin="0" aria-valuemax="${st.estimate}" aria-valuenow="${st.earned}" aria-label="Stipend earned of the estimate"><i style="width:${Math.min(100, Math.round(st.earned / st.estimate * 100))}%"></i></div>
    <p class="sub">${esc(st.money.earned)} of up to ${esc(st.money.estimate)} in your letter, if every working day is clocked in full.</p>` : '';
  function earnCard() {
    const st = D.stipend;
    if (!st) return '';
    const today = st.today ? `<p class="pay-today"><b>Today so far: ${hm(st.today.minutes)}</b>, about ${esc(st.today.label)}. It counts when you clock out.</p>` : '';
    return `<section class="card"><div class="card-h"><h2>Your stipend so far</h2><a class="sub" href="#profile">Details</a></div>
      <p class="pay-big"><b>${esc(st.money.earned)}</b><span class="sub">for ${hm(st.worked_minutes)} clocked${st.days_worked ? ` over ${st.days_worked} day${st.days_worked === 1 ? '' : 's'}` : ''}, at ${esc(st.money.hourly_rate)} an hour</span></p>
      ${today}${estimateBar(st)}${st.paid > 0 ? `<p class="sub">Paid ${esc(st.money.paid)} · still to pay ${esc(st.money.due)}.</p>` : ''}</section>`;
  }
  function stipendCard() {
    const st = D.stipend, list = D.payments || [];
    if (!st) return '';
    const item = p => `<div class="pay-item${p.cancelled_at ? ' off' : ''}"><div class="pay-what"><b>${esc(p.money.amount)}</b><span class="sub">${esc(fmtDate(p.paid_on, { day: 'numeric', month: 'short', year: 'numeric' }))} · ${esc(p.method_label)}${p.reference ? ` · <span class="mono">${esc(p.reference)}</span>` : ''}</span></div>
      <div class="pay-acts">${p.cancelled_at ? '<span class="chip">Cancelled</span>' : p.received_at ? '<span class="chip ok">Received</span>' : `<button class="btn wine sm" type="button" data-received="${esc(p.id)}">I received this</button>`}<a class="btn ghost sm" href="${esc(p.receipt)}" target="_blank" rel="noopener">Receipt</a></div></div>`;
    return `<section class="card" style="margin-top:18px"><div class="card-h"><h2>Your stipend</h2></div>
      <div class="stats pay-stats"><div class="stat"><span>Hours clocked</span><b>${hm(st.worked_minutes)}</b></div><div class="stat"><span>Earned</span><b>${esc(st.money.earned)}</b></div>
      <div class="stat"><span>Paid</span><b>${esc(st.money.paid)}</b></div><div class="stat"><span>Still to pay</span><b>${esc(st.money.due)}</b></div></div>
      ${estimateBar(st)}${st.today ? `<p class="sub">Today so far: ${hm(st.today.minutes)}, about ${esc(st.today.label)}. It counts when you clock out.</p>` : ''}
      <p class="sub">${esc(st.money.hourly_rate)} an hour, for the hours you clock (finished days only).${st.pay_by ? ` Paid within a week after your last day, by ${esc(fmtDate(st.pay_by, { day: 'numeric', month: 'long', year: 'numeric' }))}.` : ''} Questions about pay: hello@baselattice.com.</p>
      ${list.length ? `<div class="pay-list">${list.map(item).join('')}</div><p class="sub" style="margin:10px 0 0">When a payment reaches you, press “I received this”. It shows on your receipt.</p>` : ''}</section>`;
  }

  /* ---------- Ask Rodo ---------- */
  const ASK_STARTERS = {
    qa: ['How do I write a bug report a developer can repeat?', 'What should I test first in BaseLattice?', 'How do I check if BaseLattice’s answer is right?'],
    content: ['How do I compare two AI video tools fairly?', 'What makes the first second of a reel work?', 'How do I write a prompt that keeps BaseLattice looking the same?'],
    tech: ['Explain a request from the button to the database', 'What is the difference between a branch and a deploy?', 'How do I start debugging a failed save?'],
  };
  /* Rodo's answers: plain text with **bold**, `code` and ``` blocks. Escaped first, so nothing else becomes HTML. */
  const rich = s => esc(s).replace(/```[a-z]*\n?([\s\S]*?)```/g, (_, c) => `<pre>${c.trim()}</pre>`).replace(/`([^`\n]+)`/g, '<code>$1</code>').replace(/\*\*([^*\n]+)\*\*/g, '<b>$1</b>');

  /* ---------- log ---------- */
  function logForm(L, values = {}, { shots = false } = {}) {
    return `<form id="log-form">${L.fields.map(f => {
      const id = `lf-${f.key}`, req = f.required ? ' required' : '', v = values[f.key] || '';
      const input = f.kind === 'long' ? `<textarea id="${id}" name="${f.key}" rows="3" maxlength="${f.max || 2000}"${req}>${esc(v)}</textarea>`
        : f.kind === 'choice' ? `<select id="${id}" name="${f.key}"${req}><option value="">Choose…</option>${Object.entries(f.choices).map(([k, l]) => `<option value="${esc(k)}"${v === k ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`
        : `<input id="${id}" name="${f.key}" type="text" maxlength="${f.max || 300}" value="${esc(v)}"${req}>`;
      return `<div class="field"><label for="${id}">${esc(f.label)}${f.required ? '' : ' <span class="sub">(optional)</span>'}</label>${input}${f.voice ? micRow(id) : ''}</div>`;
    }).join('')}${shots ? `<div class="field"><span class="label">Screenshots <span class="sub">(optional, up to ${SHOTS_MAX})</span></span>
      <div class="shot-pick"><label class="btn ghost sm"><input type="file" accept="image/*" multiple id="shot-file" hidden>Add screenshot</label>${touch ? '' : '<span class="sub">or paste one here (Ctrl+V or ⌘V)</span>'}</div>
      <div class="shots" id="shot-prev"></div></div>` : ''}<button class="btn wine" type="submit">${esc(L.add)}</button></form>`;
  }

  /* Voice typing for a description: the browser turns speech into text (English or Malayalam),
     written into the box so the student can read and fix it before sending. Nothing is recorded or
     kept; Malayalam is translated into English for the team when the suggestion is saved. */
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  const VOICE_LANGS = [['ml-IN', 'മലയാളം Malayalam'], ['en-IN', 'English']];
  const vlang = () => { try { return localStorage.getItem('bl-st-voice') || 'ml-IN'; } catch { return 'ml-IN'; } };
  function micRow(id) {
    if (!SR) return '<p class="sub mic-none">To speak instead of typing, tap the microphone on your keyboard.</p>';
    return `<div class="mic-row"><button class="btn ghost sm mic-btn" type="button" data-mic="${id}"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg><span>Speak</span></button>
      <select class="mic-lang" data-mic-lang="${id}" aria-label="Language you speak in">${VOICE_LANGS.map(([k, l]) => `<option value="${k}"${vlang() === k ? ' selected' : ''}>${l}</option>`).join('')}</select>
      <span class="sub mic-state" data-mic-state="${id}" aria-live="polite"></span></div>`;
  }
  let micRec = null;
  function wireMic(form) {
    form.querySelectorAll('[data-mic-lang]').forEach(sel => sel.addEventListener('change', () => { try { localStorage.setItem('bl-st-voice', sel.value); } catch { /* private mode */ } }));
    form.querySelectorAll('[data-mic]').forEach(btn => btn.addEventListener('click', () => {
      const id = btn.dataset.mic, box = $(id), state = form.querySelector(`[data-mic-state="${id}"]`), label = btn.querySelector('span');
      if (micRec) { micRec.stop(); return; }
      const r = new SR(), lang = form.querySelector(`[data-mic-lang="${id}"]`).value, before = box.value.trim();
      r.lang = lang; r.interimResults = true; r.continuous = true;
      let heard = '';
      const show = interim => { box.value = [before, heard, interim].filter(Boolean).join(' '); box.dispatchEvent(new Event('input')); };
      r.onresult = e => { let interim = ''; for (let i = e.resultIndex; i < e.results.length; i++) { const t = e.results[i][0].transcript.trim(); if (e.results[i].isFinal) heard = [heard, t].filter(Boolean).join(' '); else interim += ` ${t}`; } show(interim.trim()); };
      r.onerror = e => { state.textContent = e.error === 'not-allowed' ? 'Allow the microphone to speak.' : e.error === 'no-speech' ? 'I couldn’t hear anything. Tap Speak to try again.' : e.error === 'language-not-supported' ? 'This browser can’t type Malayalam. Try Chrome, or the microphone on your keyboard.' : 'Voice typing stopped. Tap Speak to try again.'; };
      r.onend = () => { micRec = null; btn.classList.remove('on'); label.textContent = 'Speak'; show(''); if (state.textContent === 'Listening… tap Stop when you finish.') state.textContent = heard ? 'Done. Read it and fix anything before you send.' : ''; };
      try { r.start(); } catch { state.textContent = 'Voice typing could not start. Type instead.'; return; }
      micRec = r; btn.classList.add('on'); label.textContent = 'Stop'; state.textContent = 'Listening… tap Stop when you finish.';
      form.dataset.spoken = lang.startsWith('ml') ? 'ml' : 'en';
    }));
  }
  /* Screenshots: shrunk in the browser to a JPEG at most 1600px wide or high and under the server's
     size, then sent one by one after the entry is saved. */
  const SHOTS_MAX = 3, SHOT_CHARS = 280000;
  let pendingShots = [];
  async function shrink(file) {
    if (!/^image\//.test(file.type)) throw new Error('Choose a picture (a screenshot).');
    const img = await createImageBitmap(file).catch(() => { throw new Error('This picture could not be read. Try another one.'); });
    let scale = Math.min(1, 1600 / Math.max(img.width, img.height));
    for (let i = 0; i < 6; i++) {
      const c = document.createElement('canvas'); c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
      const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
      for (const q of [0.85, 0.7, 0.55]) { const url = c.toDataURL('image/jpeg', q); if (url.length - 23 <= SHOT_CHARS) return url; }
      scale *= 0.75;
    }
    throw new Error('This picture is too large. Try a smaller screenshot.');
  }
  /* The time a shot was added is in its link: a removed shot's number is used again, and the browser keeps
     pictures for a day, so without it a new screenshot showed as the old one (Hanan, 24 Dec 2026). */
  const shotUrl = (id, n, at) => `/api/student/logs/${encodeURIComponent(id)}/shots/${n}${at ? `?v=${encodeURIComponent(at)}` : ''}`;
  function showPending() {
    const box = $('shot-prev'); if (!box) return;
    box.innerHTML = pendingShots.map((u, i) => `<span class="shot"><img src="${u}" alt="Screenshot ${i + 1}"><button type="button" class="shot-rm" data-pend-rm="${i}" aria-label="Remove screenshot ${i + 1}">×</button></span>`).join('');
    box.querySelectorAll('[data-pend-rm]').forEach(b => b.addEventListener('click', () => { pendingShots.splice(Number(b.dataset.pendRm), 1); showPending(); }));
  }
  async function takeShots(files) {
    for (const f of files) {
      if (pendingShots.length >= SHOTS_MAX) { toast(`${SHOTS_MAX} screenshots at most.`, true); break; }
      try { pendingShots.push(await shrink(f)); } catch (e) { toast(e.message, true); }
    }
    showPending();
  }
  function logEntry(L, e) {
    const [first, ...rest] = L.fields, st = e.status || 'new', f = e.fields || {};
    const tone = { new: '', confirmed: 'wine', fixed: 'ok', used: 'ok', done: 'ok', reviewed: 'ok', shortlisted: 'wine', wont_fix: 'bad', duplicate: 'bad', skip: 'bad' }[st] || '';
    const val = (fd, v) => fd.kind === 'choice' ? (fd.choices[v] || v) : v;
    const link = v => /^https?:\/\//.test(v) ? `<a href="${esc(v)}" target="_blank" rel="noopener noreferrer">${esc(v)}</a>` : esc(v);
    return `<article class="entry"><div class="entry-h"><b>${first.key === 'link' ? link(f.link) : esc(f[first.key])}</b><span class="chip ${tone}">${esc(L.statuses[st] || st)}</span></div>
      <span class="sub">${esc(fmtDate(e.date))}${e.spoken ? ' · spoken' : ''}</span>
      <dl>${rest.filter(fd => f[fd.key]).map(fd => `<dt>${esc(fd.label)}</dt><dd>${fd.key === 'link' ? link(f[fd.key]) : esc(val(fd, f[fd.key]))}</dd>`).join('')}
      ${e.english ? `<dt>In English</dt><dd><b>${esc(e.english.title)}</b>\n${esc(e.english.detail)}</dd>` : ''}</dl>
      ${L.kind === 'suggestion' ? '' : `<div class="shots">${(e.shots || []).map(x => `<span class="shot"><a href="${shotUrl(e.id, x.n, x.at)}" target="_blank" rel="noopener"><img src="${shotUrl(e.id, x.n, x.at)}" alt="Screenshot ${x.n}" loading="lazy"></a><button type="button" class="shot-rm" data-shot-rm="${esc(e.id)}:${x.n}" aria-label="Remove screenshot ${x.n}">×</button></span>`).join('')}
        ${(e.shots || []).length < SHOTS_MAX ? `<label class="linkbtn shot-more"><input type="file" accept="image/*" data-shot-add="${esc(e.id)}" hidden>Add screenshot</label>` : ''}</div>`}
      ${e.admin_note ? `<p class="note admin-note"><b>From the team:</b> ${nl(e.admin_note)}</p>` : ''}</article>`;
  }

  // A video's card picture: the BaseLattice logo, its number and what it is about (no frame from the video).
  function thumb(v, small, lock = v.locked) {
    const pct = v.progress?.done_at ? 100 : Math.round(((v.progress?.seconds || 0) / v.seconds) * 100);
    return `<span class="vth${small ? ' sm' : ''}"><img class="vth-logo" src="/students/assets/bl-logo-orbitron.png" alt="">
      <span class="vth-n">${esc(vn(v).padStart(2, '0'))}</span><span class="vth-k">${esc(v.short || '')}</span>
      ${small ? '' : `<span class="vth-d">${clock(v.seconds)}</span>`}${lock ? '<span class="vth-lock" aria-hidden="true"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg></span>' : ''}
      ${vDone(v) ? '<span class="vth-ok">✓</span>' : ''}${pct && !small ? `<span class="vth-bar"><i style="width:${pct}%"></i></span>` : ''}</span>`;
  }

  /* ---------- videos ----------
     One player for the whole sitting: the next video loads into the same <video>, so full screen and
     sound carry over. In the last UP_NEXT seconds (or at the end) an "Up next" card counts down and
     plays the next video by itself, like a streaming service; Cancel keeps the student where they are.
     Full screen is the player box, not the bare <video>, so the card shows in full screen too.
     Check-in: when a video ends, Rodo asks what the student understood, says what is right and
     corrects the rest. The next video opens only after that (the server enforces it too). */
  const UP_NEXT = 10;
  let stopVideo = null;
  const quizDrafts = {}; // the free course: a test's answers while typing, kept if the player is closed
  const quizHelps = {}; // and BaseLattice's explanations of its questions ("<video>:<question>"), kept the same way
  const clock = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  function openVideo(id, mode) {
    $('dialog').innerHTML = `<div class="dialog-h"><div><p class="eyebrow" id="v-eyebrow"></p><h2 id="dialog-title"></h2></div><button class="x-btn" type="button" id="close" aria-label="Close" title="Close (Esc)"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>
      <div class="player" id="stage"><video id="player" controls controlslist="nofullscreen" disablepictureinpicture playsinline preload="metadata"></video>
        <button class="pl-fs" type="button" id="fs" title="Full screen (F)" aria-label="Full screen"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg></button>
        <div class="upnext" id="upnext" hidden role="status" aria-live="polite"></div>
        <div class="still" id="still" hidden role="dialog" aria-label="Still with us?"><b>Still with us?</b><span>Tap to carry on watching.</span><button class="btn wine" type="button" id="still-go">Yes, carry on</button></div></div>
      <section class="vcheck" id="vcheck" hidden aria-live="polite"></section>
      <p class="sub v-sum" id="v-summary"></p><ul class="chapters" id="v-chapters"></ul>
      <p class="v-acts"><span class="sub" id="vid-msg"></span><button class="btn ghost sm" type="button" id="next-btn"></button></p>`;
    $('overlay').hidden = false; $('dialog').focus();
    const el = $('player'), stage = $('stage'), card = $('upnext');
    let v = null, cancelled = false, timer = null, left = 0, saving = Promise.resolve();
    /* Real watching: seconds played with the tab in view (sent as a change since the last save), the
       furthest point reached by playing (no skipping ahead until the video is watched), times the
       tab was left, skips stopped, and one "Still with us?" at a random point. */
    let furthest = 0, watchedAdd = 0, awayAdd = 0, skipsAdd = 0, lastT = null, lastSaveAt = 0, askAt = null, askedFlag = false, askedAt = 0, answeredMs = null;
    const isDone = () => !!v?.progress?.done_at;
    // The course: the next video if it is open, else the first open video still to pass (2C passed
    // while video 2's test is still to pass: video 2).
    const nextOf = cur => { const n = D.videos[D.videos.indexOf(cur) + 1] || null; return !course() || !n || !n.locked ? n : D.videos.find(x => x !== cur && !x.locked && !vDone(x)) || null; };
    const checked = x => !!x && (course() ? watch() || !!x.quiz?.passed_at : !!x.check?.done_at);

    const save = (force = false) => {
      if (!v || (!force && Date.now() - lastSaveAt < 10e3)) return Promise.resolve();
      lastSaveAt = Date.now();
      const cur = v, body = { seconds: Math.floor(el.currentTime || 0), furthest: Math.floor(furthest), watched: Math.round(watchedAdd), away: awayAdd, skips: skipsAdd, ...(askedFlag && { asked: true }), ...(answeredMs != null && { answered_ms: answeredMs }) };
      watchedAdd = 0; awayAdd = 0; skipsAdd = 0;
      return quiet(api(`/api/student/videos/${encodeURIComponent(cur.id)}`, body).then(r => { cur.progress = r.progress; if (course() && r.progress?.done_at) unlockCourse(); }));
    };
    const askStill = () => {
      el.pause(); askedFlag = true; askedAt = Date.now();
      $('still').hidden = false; $('still-go').focus({ preventScroll: true });
    };
    $('still-go').addEventListener('click', () => { answeredMs = Date.now() - askedAt; $('still').hidden = true; save(true); el.play().catch(() => {}); });
    liveVideo = () => (v ? { id: v.id, t: Math.floor(el.currentTime || 0), playing: !el.paused && !el.ended } : null);
    el.addEventListener('play', () => setTimeout(report, 500));
    el.addEventListener('pause', () => { if (!document.hidden) report(); });
    const onHide = () => { if (document.hidden && v && !el.paused) { el.pause(); awayAdd++; save(true); } };
    document.addEventListener('visibilitychange', onHide);
    const hideCard = () => { clearInterval(timer); timer = null; card.hidden = true; card.innerHTML = ''; };
    const go = (n, done) => { if (done) save(true); hideCard(); load(n, true); };
    const showCard = () => {
      if (!card.hidden) return;
      const n = nextOf(v);
      if (!checked(v)) {
        const T = course();
        card.innerHTML = `${n ? `<span class="un-thumb">${thumb(n, true, true)}</span>` : ''}
          <div class="un-b"><span class="un-k">${n ? 'Before the next video' : 'One last step'}</span><b>${T ? 'Take the test on this video: 5 questions and 1 short answer' : 'Tell BaseLattice what you understood from this video'}</b>
            <div class="un-acts"><button class="btn sm un-play" type="button" id="un-talk"><span>${T ? 'Take the test' : 'Talk to BaseLattice'}</span></button><button class="btn sm un-ghost" type="button" id="un-x">Not now</button></div></div>`;
        card.hidden = false;
        $('un-talk').addEventListener('click', () => openCheck());
        $('un-x').addEventListener('click', () => { cancelled = true; hideCard(); });
        return;
      }
      if (!n) {
        card.innerHTML = course() ? `<div class="un-b"><span class="un-k">All done</span><b>That was the last video</b><span class="un-s">${D.videos.filter(vDone).length} of ${D.videos.length} tests passed</span>
          <div class="un-acts"><button class="btn wine sm" type="button" id="un-back">Back to the course</button><button class="btn sm un-ghost" type="button" id="un-x">Stay here</button></div></div>`
          : `<div class="un-b"><span class="un-k">All done</span><b>That was the last onboarding video</b><span class="un-s">${D.videos.filter(x => x.progress?.done_at || x === v).length} of ${D.videos.length} watched</span>
          <div class="un-acts"><button class="btn wine sm" type="button" id="un-back">Back to onboarding</button><button class="btn sm un-ghost" type="button" id="un-x">Stay here</button></div></div>`;
        card.hidden = false;
        $('un-back').addEventListener('click', () => { save(true); closeDialog(); });
        $('un-x').addEventListener('click', () => { cancelled = true; hideCard(); });
        return;
      }
      left = UP_NEXT;
      card.innerHTML = `<span class="un-thumb">${thumb(n, true)}</span>
        <div class="un-b"><span class="un-k">Up next · ${course() ? `video ${esc(vn(n))}` : `${D.videos.indexOf(n) + 1} of ${D.videos.length}`}</span><b>${esc(n.title)}</b>
          <div class="un-acts"><button class="btn sm un-play" type="button" id="un-play"><i id="un-fill"></i><span>▶ Play next in <b id="un-n">${left}</b></span></button><button class="btn sm un-ghost" type="button" id="un-x">Cancel</button></div></div>`;
      card.hidden = false;
      requestAnimationFrame(() => { const f = $('un-fill'); if (f) f.style.width = `${100 / UP_NEXT}%`; });
      $('un-play').addEventListener('click', () => go(n, true));
      $('un-x').addEventListener('click', () => { cancelled = true; hideCard(); });
      timer = setInterval(() => {
        if (el.paused && !el.ended) return;              // the countdown waits while the student pauses
        left -= 1;
        const f = $('un-fill'), c = $('un-n');
        if (f) f.style.width = `${(UP_NEXT - left + 1) / UP_NEXT * 100}%`;
        if (c) c.textContent = Math.max(left, 0);
        if (left <= 0) go(n, true);
      }, 1000);
    };

    function nextLabel() {
      const n = nextOf(v);
      $('next-btn').hidden = !n || !checked(v);
      $('next-btn').textContent = 'Next video →';
    }
    // The check-in with Rodo, under the player.
    function drawCheck(open) {
      if (course()) return drawQuiz(open);
      const box = $('vcheck'), c = v.check;
      if (!open && !c && !v.progress?.done_at) { box.hidden = true; box.innerHTML = ''; return; }
      const msgs = c?.messages || [{ role: 'assistant', content: v.check_opener }];
      const n = nextOf(v), done = checked(v);
      box.hidden = false;
      box.innerHTML = `<div class="vcheck-h"><img src="/students/assets/rodo-round-small.svg" alt="BaseLattice" width="48" height="48"><div><b>BaseLattice check-in</b><span class="sub">${done ? 'Done' : 'Unlocks the next video'}</span></div>${done ? '<span class="chip ok">✓</span>' : ''}</div>
        <div class="chat" id="vcheck-chat">${msgs.map(m => `<div class="msg ${m.role === 'user' ? 'me' : 'rodo'}">${esc(m.content)}</div>`).join('')}</div>
        ${done ? `<div class="vcheck-next">${n ? `<button class="btn wine" type="button" id="vc-next">▶ Play next: ${esc(n.title)}</button>` : '<button class="btn wine" type="button" id="vc-back">All videos done · Back to onboarding</button>'}</div>`
          : `<form class="chat-form" id="vcheck-form"><textarea name="m" rows="2" maxlength="1500" placeholder="Your answer…" required></textarea><button class="btn wine" type="submit">Send</button></form>`}`;
      const chat = $('vcheck-chat'); chat.scrollTop = chat.scrollHeight;
      $('vc-next')?.addEventListener('click', () => go(n, false));
      $('vc-back')?.addEventListener('click', closeDialog);
      const form = $('vcheck-form');
      if (!form) return;
      const ta = form.elements.m;
      ta.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !touch) { e.preventDefault(); form.requestSubmit(); } });
      form.addEventListener('submit', async e => {
        e.preventDefault();
        const message = ta.value.trim(), cur = v;
        if (!message) return;
        const btn = form.querySelector('button'); btn.disabled = true; ta.disabled = true;
        chat.insertAdjacentHTML('beforeend', `<div class="msg me">${esc(message)}</div><div class="msg rodo typing">BaseLattice is reading…</div>`); chat.scrollTop = chat.scrollHeight;
        try {
          await saving;
          const r = await api(`/api/student/videos/${encodeURIComponent(cur.id)}/check`, { message });
          cur.check = r.check;
          if (checked(cur) && nextOf(cur)) nextOf(cur).locked = false;
        } catch (err) {
          // Say why (never leave "Rodo is reading…" with no answer); the answer goes back in the box.
          if (err.status === 401) { showLogin('Your session ended. Sign in again.'); return; }
          if (cur === v) { btn.disabled = false; ta.disabled = false; chat.querySelector('.typing')?.remove(); chat.lastElementChild?.remove(); ta.value = message; $('vid-msg').textContent = `${err.message} Your answer is still in the box.`; }
          toast(err.message, true); return;
        }
        if (cur !== v) return;
        drawCheck(true); nextLabel();
        if (checked(v)) $('vcheck').querySelector('#vc-next, #vc-back')?.focus(); else $('vcheck-form')?.elements.m.focus();
      });
      if (open) ta.focus({ preventScroll: true });
    }
    /* The free course: the test under the player. 5 questions (1 mark each) and one written answer
       (5 marks, by Rodo); pass of total opens the next video. The server keeps the right answers: a
       result shows the right one only for a question answered wrong, with why in Malayalam. */
    const quizzes = {}, fetching = {}, drafts = quizDrafts;
    let quizForm = null; // the video whose "Try the test again" form is open
    async function drawQuiz(open) {
      const box = $('vcheck'), cur = v;
      if (!open && !cur.quiz && !cur.progress?.done_at) { box.hidden = true; box.innerHTML = ''; return; }
      box.hidden = false;
      if (!quizzes[cur.id]) {
        if (!box.querySelector('.quiz')) box.innerHTML = '<p class="sub">Opening the test…</p>';
        try { quizzes[cur.id] = await (fetching[cur.id] ||= api(`/api/student/videos/${encodeURIComponent(cur.id)}/quiz`).then(r => r.quiz).finally(() => { delete fetching[cur.id]; })); }
        catch (e) { if (e.status === 401) return showLogin('Your session ended. Sign in again.'); if (cur === v) box.innerHTML = `<p class="err">${esc(e.message)}</p>`; return; }
        if (cur !== v) return;
      }
      paintQuiz();
    }
    const quizResult = (a, q) => {
      const w = a.written, pend = w.status === 'pending', skip = w.status === 'skipped', cover = q.written.cover || [];
      const title = a.passed ? 'Passed' : pend ? 'Waiting for BaseLattice’s marks' : `Not yet: you need ${q.pass}`;
      const marks = w.status === 'marked' ? `${w.marks} of ${q.written.marks}` : skip ? 'not marked' : 'waiting';
      const qs = a.mcq.map((m, i) => {
        const Q = q.questions[i], head = `<b>${i + 1}.</b> <span class="quiz-qt">${esc(Q.q)}</span>`;
        return m.right ? `<li class="ok-i">${head}</li>` : `<li class="no-i">${head}<span class="ans">Your answer: ${esc(Q.choices[m.chosen])}</span><span class="ans"><b>The right answer:</b> ${esc(Q.choices[m.answer])}</span>${m.why_ml ? `<span class="quiz-ml" lang="ml">${esc(m.why_ml)}</span>` : ''}</li>`;
      }).join('');
      const written = w.status === 'marked' ? `${w.by === 'team' ? `<p class="note"><b>Marked by the BaseLattice team: ${w.marks} of ${q.written.marks}.</b>${w.team_note ? ` ${esc(w.team_note)}` : ''}</p>` : ''}
          ${w.notes.length ? `${w.by === 'team' ? '<p class="sub">BaseLattice’s notes:</p>' : ''}<ul class="quiz-list">${w.notes.map((x, i) => `<li class="${x.met ? 'ok-i' : 'no-i'}">${cover[i] ? `<b>${esc(cover[i])}</b><br>` : ''}${esc(x.note)}</li>`).join('')}</ul>` : ''}
          ${w.feedback ? `<p class="quiz-fb">${esc(w.feedback)}</p>` : ''}${w.feedback_ml ? `<p class="quiz-ml" lang="ml">${esc(w.feedback_ml)}</p>` : ''}`
        : skip ? `<p class="note">BaseLattice did not mark the written answer this time: with fewer than 3 questions right, ${q.pass} of ${q.total} is not possible. Watch the video again, then try again.</p>`
          : '<p class="note">BaseLattice could not mark your written answer yet. Press “Mark it again”. If it still does not work, the team will mark it for you.</p>';
      return {
        head: `<div class="quiz-res ${a.passed ? 'ok' : pend ? '' : 'no'}"><div class="quiz-score"><b class="mono">${pend ? '…' : a.total}</b><span>of ${q.total}</span></div>
          <div><b>${title}</b><span class="sub">Questions ${a.mcq_marks} of ${q.questions.length} · Written ${marks} · Try ${a.n}</span></div></div>`,
        body: `<h3 class="quiz-h">The questions</h3><ul class="quiz-list">${qs}</ul>
          <h3 class="quiz-h">Your written answer</h3><p class="quiz-text">${nl(w.text)}</p>${written}`,
      };
    };
    /* "Explain this question": under each question and the written task, Rodo explains what it asks, in
       simple English and in Malayalam, never the answer (students-quizzes.js helpQuiz); "Still not clear?"
       asks Rodo more about it. */
    const helpBody = h => {
      if (!h.text) return h.err ? `<p class="err">${esc(h.err)}</p><button class="btn ghost sm qh-retry" type="button">Try again</button>` : '<p class="sub">BaseLattice is reading the question…</p>';
      return `<p class="qh-who"><img src="/students/assets/rodo-round-small.svg" alt="" width="22" height="22"><b>BaseLattice</b></p>
        <p class="qh-t">${esc(h.text)}</p>${h.text_ml ? `<p class="qh-ml" lang="ml">${esc(h.text_ml)}</p>` : ''}
        ${h.asks.map(a => `<p class="qh-you">${esc(a.ask)}</p><p class="qh-t">${esc(a.answer)}</p>`).join('')}
        ${h.err ? `<p class="err">${esc(h.err)}</p>` : ''}
        <div class="qh-ask"><input type="text" class="qh-in" maxlength="500" placeholder="Still not clear? Ask BaseLattice" aria-label="Ask BaseLattice about this question" value="${esc(h.draft || '')}"${h.busy ? ' disabled' : ''}><button class="btn ghost qh-send" type="button"${h.busy ? ' disabled' : ''}>${h.busy ? 'Asking…' : 'Ask'}</button></div>
        <p class="sub">BaseLattice explains the question, not the answer. Ask in English or Malayalam.</p>`;
    };
    const helpSlot = (key, label) => {
      const h = quizHelps[`${v.id}:${key}`];
      return `<button class="quiz-help" type="button" data-help="${key}" aria-expanded="${h?.open ? 'true' : 'false'}" aria-controls="qh-${key}"><img src="/students/assets/rodo-round-small.svg" alt="" width="22" height="22">${label}</button>
          <div class="quiz-exp" id="qh-${key}" data-help-box="${key}"${h?.open ? '' : ' hidden'}>${h?.open ? helpBody(h) : ''}</div>`;
    };
    const quizFormHtml = q => {
      const d = drafts[v.id] || {}, cover = q.written.cover || [];
      return `<form class="quiz-form" id="quiz-form" novalidate>
        ${q.questions.map((x, i) => `<fieldset class="quiz-q"><legend><span class="quiz-n">${i + 1}</span>${esc(x.q)}</legend>
          ${helpSlot(String(i), 'Explain this question')}
          ${x.choices.map((c, k) => `<label class="quiz-c"><input type="radio" name="q${i}" value="${k}"${d.answers?.[i] === k ? ' checked' : ''}><span>${esc(c)}</span></label>`).join('')}</fieldset>`).join('')}
        <div class="field quiz-w"><label for="quiz-text"><span class="quiz-n">${q.questions.length + 1}</span>${esc(q.written.q)} <span class="sub">(${q.written.marks} marks)</span></label>
          ${cover.length ? `<div class="quiz-cover" id="quiz-cover"><span class="sub">Cover these points, 1 mark each:</span><ol>${cover.map(c => `<li>${esc(c)}</li>`).join('')}</ol></div>` : ''}
          ${helpSlot('w', 'Explain this task')}
          <textarea id="quiz-text" name="text" rows="6" maxlength="4000"${cover.length ? ' aria-describedby="quiz-cover"' : ''} placeholder="Write in English, Malayalam or both. Use the English terms from the video.">${esc(d.text || '')}</textarea>
          ${micRow('quiz-text')}<span class="sub" id="quiz-count"></span></div>
        <p class="sub">${q.tries_left} of ${q.tries_per_day} tries left today. BaseLattice marks the written answer; it takes a few seconds.</p>
        <p class="err" id="quiz-err" hidden></p>
        <button class="btn wine" type="submit">Send my answers</button></form>`;
    };
    function paintQuiz() {
      const box = $('vcheck'), cur = v, q = quizzes[cur.id], n = nextOf(cur);
      const last = q.attempts.at(-1) || null, passed = !!q.passed_at, waiting = last?.written.status === 'pending';
      const form = !passed && !waiting && q.tries_left > 0 && (!last || quizForm === cur.id);
      const ml = !form && last && (last.mcq.some(m => !m.right && m.why_ml) || !!last.written.feedback_ml);
      const acts = [];
      if (passed) acts.push(n ? `<button class="btn wine" type="button" id="qz-next">▶ Play next: ${esc(n.title)}</button>` : D.course.done ? '<button class="btn wine" type="button" id="qz-cert">Open my certificate</button>' : '<button class="btn wine" type="button" id="qz-back">Back to the course</button>');
      if (waiting) acts.push('<button class="btn wine" type="button" id="qz-mark">Mark it again</button>');
      if (last && !passed && !waiting && !form && q.tries_left > 0) acts.push('<button class="btn wine" type="button" id="qz-again">Try the test again</button>');
      if (last && !passed && !form) acts.push('<button class="btn ghost" type="button" id="qz-watch">Watch the video again</button>');
      if (ml) acts.push('<button class="btn ghost" type="button" id="qz-ml" aria-pressed="false">Explain in Malayalam</button>');
      const res = !form && last ? quizResult(last, q) : null;
      const limit = !passed && !waiting && q.tries_left <= 0 ? `<p class="note">You have taken this test ${q.tries_per_day} times today. Watch the video again, read the explanations, and try again tomorrow.</p>` : '';
      const old = q.attempts.length > (form ? 0 : 1) ? `<details class="quiz-old"><summary>Earlier tries (${q.attempts.length - (form ? 0 : 1)})</summary><ul>${q.attempts.slice(0, form ? undefined : -1).reverse().map(a => `<li>Try ${a.n} · ${esc(fmtDate(a.at.slice(0, 10)))} · ${a.total ?? '…'} of ${q.total}${a.passed ? ' · passed' : ''}</li>`).join('')}</ul></details>` : '';
      box.innerHTML = `<div class="vcheck-h"><img src="/students/assets/rodo-round-small.svg" alt="" width="48" height="48"><div><b>The test · video ${esc(vn(cur))}</b><span class="sub">${q.questions.length} questions and 1 written answer · ${q.pass} of ${q.total} passes</span></div>${passed ? '<span class="chip ok">✓ Passed</span>' : ''}</div>
        <div class="quiz" id="quiz">${form ? (last ? `<p class="sub">Try ${q.attempts.length + 1}. Your last try: ${last.total ?? '…'} of ${q.total}.</p>` : '') : res ? res.head : ''}${limit}
          ${acts.length ? `<div class="quiz-acts">${acts.join('')}</div>` : ''}${res ? res.body : ''}${form ? quizFormHtml(q) : ''}${old}</div>`;
      $('qz-next')?.addEventListener('click', () => go(n, false));
      $('qz-back')?.addEventListener('click', closeDialog);
      $('qz-cert')?.addEventListener('click', () => { closeDialog(); location.hash = 'profile'; });
      $('qz-again')?.addEventListener('click', () => { quizForm = cur.id; paintQuiz(); $('quiz-form')?.scrollIntoView({ block: 'start', behavior: 'smooth' }); });
      $('qz-watch')?.addEventListener('click', () => { el.currentTime = 0; el.play().catch(() => {}); stage.scrollIntoView({ block: 'start', behavior: 'smooth' }); });
      $('qz-ml')?.addEventListener('click', e => {
        const on = $('quiz').classList.toggle('ml-on');
        e.currentTarget.setAttribute('aria-pressed', String(on)); e.currentTarget.textContent = on ? 'Hide the Malayalam' : 'Explain in Malayalam';
        if (on) $('quiz').querySelector('.quiz-ml')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      });
      $('qz-mark')?.addEventListener('click', e => act('quiz-mark', e.currentTarget, async () => {
        afterQuiz(cur, await api(`/api/student/videos/${encodeURIComponent(cur.id)}/quiz/mark`, {}));
      }).catch(() => {}));
      const f = $('quiz-form');
      if (!f) return;
      const ta = f.elements.text, count = $('quiz-count');
      const words = () => ta.value.trim().split(/\s+/).filter(Boolean).length;
      const keep = () => {
        drafts[cur.id] = { answers: q.questions.map((_, i) => { const c = f.querySelector(`input[name="q${i}"]:checked`); return c ? Number(c.value) : null; }), text: ta.value };
        const w = words(); count.textContent = `${w} word${w === 1 ? '' : 's'} · at least ${q.min_words}`;
      };
      f.addEventListener('input', keep); f.addEventListener('change', keep); keep();
      wireMic(f);
      // "Explain this question": paint one help box (into the form shown now: an answer may come after a repaint).
      const helpOf = key => quizHelps[`${cur.id}:${key}`] ||= { open: false, asks: [] };
      const paintHelp = key => {
        const form = cur === v && $('quiz-form'), box = form?.querySelector(`[data-help-box="${key}"]`), h = helpOf(key);
        if (!box) return;
        box.hidden = !h.open; form.querySelector(`.quiz-help[data-help="${key}"]`).setAttribute('aria-expanded', String(h.open)); box.innerHTML = h.open ? helpBody(h) : '';
      };
      const askHelp = async (key, ask) => {
        const h = helpOf(key);
        if (h.busy) return;
        Object.assign(h, { busy: true, err: '' }, ask && { draft: ask }); paintHelp(key);
        try {
          const r = await api(`/api/student/videos/${encodeURIComponent(cur.id)}/quiz/help`, ask ? { q: key, ask } : { q: key });
          Object.assign(h, { text: r.help.text, text_ml: r.help.text_ml, asks: r.help.asks }, ask && { draft: '' });
        } catch (x) {
          if (x.status === 401) { h.busy = false; return showLogin('Your session ended. Sign in again.'); }
          h.err = x.message;
        }
        h.busy = false; paintHelp(key);
        if (ask) $('quiz-form')?.querySelector(`[data-help-box="${key}"] .qh-in`)?.focus({ preventScroll: true });
      };
      f.addEventListener('click', e => {
        const b = e.target.closest('.quiz-help'), box = e.target.closest('[data-help-box]');
        if (b) { const h = helpOf(b.dataset.help); h.open = !h.open; paintHelp(b.dataset.help); if (h.open && !h.text) askHelp(b.dataset.help); return; }
        if (!box) return;
        if (e.target.closest('.qh-retry')) askHelp(box.dataset.helpBox);
        if (e.target.closest('.qh-send')) { const inp = box.querySelector('.qh-in'), ask = inp.value.trim(); if (ask) askHelp(box.dataset.helpBox, ask); else inp.focus(); }
      });
      f.addEventListener('keydown', e => {
        if (e.key !== 'Enter' || e.isComposing || !e.target.matches('.qh-in')) return;
        e.preventDefault(); // Enter asks BaseLattice; it does not send the test
        e.target.closest('[data-help-box]').querySelector('.qh-send').click();
      });
      f.addEventListener('input', e => { if (e.target.matches('.qh-in')) helpOf(e.target.closest('[data-help-box]').dataset.helpBox).draft = e.target.value; });
      f.addEventListener('submit', async e => {
        e.preventDefault(); keep();
        const d = drafts[cur.id], err = m => { $('quiz-err').textContent = m; $('quiz-err').hidden = false; };
        $('quiz-err').hidden = true;
        const missing = d.answers.findIndex(a => a == null);
        if (missing >= 0) { f.querySelectorAll('.quiz-q')[missing].scrollIntoView({ block: 'center', behavior: 'smooth' }); return err(`Answer question ${missing + 1} first. Every question needs an answer.`); }
        if (words() < q.min_words) { ta.focus(); return err(`Write a little more first: at least ${q.min_words} words. You have ${words()}.`); }
        if (micRec) micRec.stop();
        const btn = f.querySelector('button[type=submit]'); btn.disabled = true; btn.textContent = 'BaseLattice is marking your answer…';
        try {
          await saving;
          const r = await api(`/api/student/videos/${encodeURIComponent(cur.id)}/quiz`, { answers: d.answers, text: d.text.trim() });
          drafts[cur.id] = null; quizForm = null;
          afterQuiz(cur, r);
        } catch (x) {
          if (x.status === 401) return showLogin('Your session ended. Sign in again.');
          btn.disabled = false; btn.textContent = 'Send my answers';
          // Passed, waiting or out of tries in another window: show the test as it is now.
          if (x.status === 409 || x.status === 429) { delete quizzes[cur.id]; quizForm = null; toast(x.message, true); return drawQuiz(true); }
          err(x.message);
        }
      });
    }
    function afterQuiz(cur, r) {
      const q = r.quiz, a = q.attempts.at(-1), wasDone = D.course.done;
      quizzes[cur.id] = q;
      cur.quiz = { passed_at: q.passed_at, best: q.best, tries: q.attempts.length, tries_today: q.tries_per_day - q.tries_left, last: a ? { total: a.total, passed: a.passed, status: a.written.status } : null };
      if (r.course) { Object.assign(D.course, { passed: r.course.passed, done: r.course.done }); D.documents = r.course.documents; }
      if (q.passed_at) unlockCourse();
      const k = D.videos.indexOf(cur), after = D.videos[k + 1], n = nextOf(cur);
      // A passed test opens the assignments that follow its video.
      const opened = q.passed_at ? (D.work || []).filter(w => w.after.id === cur.id && w.locked) : [];
      opened.forEach(w => { w.locked = false; });
      if (cur === v) { paintQuiz(); nextLabel(); $('vcheck').scrollIntoView({ block: 'start', behavior: 'smooth' }); }
      const first = firstName(D.student.name), more = opened.length ? ` New ${opened.length === 1 ? 'assignment' : 'assignments'} on the Assignments page: ${opened.map(w => `“${w.title}”`).join(' and ')}.` : '';
      if (D.course.done && !wasDone) toast(`You passed every test${first ? `, ${first}` : ''}! Your course certificate is on your Profile.${more}`);
      else if (a?.passed) toast(`Passed: ${a.total} of ${q.total}.${after?.locked ? ` To open video ${vn(after)}, ${lockNeed(after, k + 1)}.` : n ? ' The next video is open.' : ''}${more}`);
      else if (a?.written.status === 'pending') toast('BaseLattice could not mark your written answer yet. Press “Mark it again”.');
      else if (a) toast(`${a.total} of ${q.total}. You need ${q.pass}. Read the explanations, then try again.`);
    }
    // Opens on the spot: the "watched" save runs in the background and sending waits for it.
    function openCheck() {
      const nearEnd = el.ended || ((el.duration || v.seconds) - el.currentTime) <= UP_NEXT + 1;
      if (!v.progress?.done_at && !nearEnd) { $('vid-msg').textContent = course() ? 'Watch this video to the end first, then take the test.' : 'Watch this video to the end first, then tell BaseLattice what you understood.'; return; }
      const seen = (v.progress?.watched || 0) + watchedAdd;
      if (!v.progress?.done_at && seen < v.seconds * 0.9) { hideCard(); $('vid-msg').textContent = `You have watched ${clock(seen)} of ${clock(v.seconds)}. Go back and watch the parts you missed; then ${course() ? 'the test' : 'BaseLattice’s check-in'} opens.`; return; }
      hideCard(); el.pause();
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
      stage.classList.remove('pl-max');
      if (!v.progress?.done_at) { v.progress = { ...(v.progress || {}), done_at: new Date().toISOString() }; saving = save(true); }
      drawCheck(true);
      requestAnimationFrame(() => $('vcheck')?.scrollIntoView({ block: 'start' }));
    }

    function load(next, autoplay) {
      if (v) save(true);
      v = next; cancelled = false; hideCard(); $('still').hidden = true;
      const src = D.media + v.id, i = D.videos.indexOf(v), n = nextOf(v);
      furthest = v.progress?.furthest ?? v.progress?.seconds ?? 0; watchedAdd = 0; awayAdd = 0; skipsAdd = 0; lastT = null; lastSaveAt = Date.now();
      askedFlag = !!v.progress?.asked; answeredMs = null;
      askAt = !watch() && !isDone() && !askedFlag && v.seconds > 60 ? Math.max(furthest + 20, v.seconds * (0.35 + Math.random() * 0.4)) : null;
      const resume = Math.min(v.progress?.seconds || 0, furthest);
      $('v-eyebrow').textContent = `${course() ? `Course · video ${vn(v)}` : `${v.track ? 'Your area' : 'Onboarding'} · ${i + 1} of ${D.videos.length}`} · ${Math.ceil(v.seconds / 60)} min`;
      $('dialog-title').textContent = v.title;
      $('v-summary').textContent = v.summary;
      $('v-chapters').innerHTML = (v.chapters || []).map(c => `<li><button type="button" data-at="${c.start}">${clock(c.start)} ${esc(c.title)}</button></li>`).join('');
      $('v-chapters').querySelectorAll('[data-at]').forEach(b => b.addEventListener('click', () => { el.currentTime = Number(b.dataset.at); el.play(); }));
      nextLabel();
      $('vid-msg').textContent = '';
      drawCheck();
      el.querySelectorAll('track').forEach(t => t.remove());
      el.removeAttribute('poster');
      // A private video plays from its one-hour link (a new one comes with the page when it runs out).
      if (v.private && !v.src) el.removeAttribute('src'); // not on this computer (no private bucket here)
      else el.src = v.src || `${src}/${v.id}.mp4`;
      if (v.poster) el.poster = v.poster;
      // The course's captions are in the picture already (burned in): no second set on top.
      if (v.captions !== 'burned') el.appendChild(Object.assign(document.createElement('track'), { kind: 'captions', src: `${src}/captions.vtt`, srclang: 'en', label: 'English', default: true }));
      el.addEventListener('loadedmetadata', () => {
        if (resume > 5 && !isDone() && resume < v.seconds - 10) el.currentTime = resume;
        if (el.textTracks[0]) el.textTracks[0].mode = 'showing';
      }, { once: true });
      el.load();
      if (autoplay) el.play().catch(() => {});
      if (!isBig()) $('dialog').scrollTop = 0;
    }

    el.addEventListener('error', () => {
      // A private video's link works for an hour: get new links once, and carry on where it was.
      if (v?.src && !(Date.now() - (v.relinkAt || 0) < 300e3)) {
        const cur = v, at = el.currentTime || cur.progress?.seconds || 0;
        cur.relinkAt = Date.now();
        return quiet(api('/api/student/me').then(r => {
          const fresh = (r.videos || []).find(x => x.id === cur.id);
          if (!fresh?.src || v !== cur) throw new Error('no link');
          Object.assign(cur, { src: fresh.src, poster: fresh.poster });
          el.src = fresh.src; el.addEventListener('loadedmetadata', () => { el.currentTime = at; }, { once: true }); el.load(); el.play().catch(() => {});
        }).catch(() => { $('vid-msg').textContent = 'The video could not load. Tell the BaseLattice team.'; }));
      }
      $('vid-msg').textContent = v?.private && !v.src ? 'This video is private and is not on this computer.' : 'The video could not load. Tell the BaseLattice team.';
    }, true);
    el.addEventListener('timeupdate', () => {
      const t = el.currentTime;
      if (lastT != null && !el.paused && !el.seeking && !document.hidden) {
        const d = t - lastT;
        if (d > 0 && d <= 1.5 * Math.max(1, el.playbackRate) + 0.5) { watchedAdd += d; if (t > furthest) furthest = t; }
      }
      lastT = t;
      if (askAt != null && !askedFlag && !isDone() && !el.paused && t >= askAt && (el.duration || v.seconds) - t > UP_NEXT + 5) askStill();
      save();
      const rest = (el.duration || 0) - el.currentTime;
      if (!cancelled && el.duration && rest <= UP_NEXT) showCard();   // shows when paused too; the countdown waits
    });
    el.addEventListener('seeked', () => { const rest = (el.duration || 0) - el.currentTime; if (!cancelled && el.duration && rest <= UP_NEXT) showCard(); });
    el.addEventListener('seeked', () => { if (!card.hidden && (el.duration || 0) - el.currentTime > UP_NEXT + 1) hideCard(); if ((el.duration || 0) - el.currentTime > UP_NEXT + 1) cancelled = false; });
    el.addEventListener('pause', () => save());
    // No skipping ahead until the video is watched; going back is always fine.
    el.addEventListener('seeking', () => {
      lastT = null;
      if (!watch() && !isDone() && el.currentTime > furthest + 2) { el.currentTime = furthest; skipsAdd++; const m = $('vid-msg'); m.textContent = 'You can skip ahead once you have watched this video. Going back is fine.'; clearTimeout(m.t); m.t = setTimeout(() => { if (m.textContent.startsWith('You can skip ahead')) m.textContent = ''; }, 6000); }
    });
    el.addEventListener('seeked', () => { lastT = el.currentTime; });
    el.addEventListener('ratechange', () => { if (el.playbackRate > 2) el.playbackRate = 2; });
    el.addEventListener('ended', () => {
      if (!checked(v)) return openCheck();
      save(true);
      if (!cancelled) showCard();
    });
    el.addEventListener('dblclick', e => { e.preventDefault(); toggleFs(); });

    // Real full screen when the browser allows it; otherwise the player fills the browser window.
    const isBig = () => !!document.fullscreenElement || stage.classList.contains('pl-max');
    const toggleFs = () => {
      if (document.fullscreenElement) return document.exitFullscreen().catch(() => {});
      if (stage.classList.contains('pl-max')) return stage.classList.remove('pl-max');
      const max = () => stage.classList.add('pl-max');
      stage.requestFullscreen ? stage.requestFullscreen().catch(max) : max();
    };
    $('fs').addEventListener('click', toggleFs);
    const onKey = e => { if ((e.key === 'f' || e.key === 'F') && !/input|textarea|select/i.test(e.target.tagName)) { e.preventDefault(); toggleFs(); } };
    addEventListener('keydown', onKey);
    $('next-btn').addEventListener('click', () => {
      const n = nextOf(v);
      if (!n) return;
      if (checked(v)) return go(n, false);
      if (v.progress?.done_at) return openCheck();
      $('vid-msg').textContent = course() ? 'Watch this video to the end, then pass its test. The next video opens after that.' : 'Watch this video to the end, then tell BaseLattice what you understood. The next video opens after that.';
    });
    $('close').addEventListener('click', closeDialog);
    stopVideo = () => { save(true); liveVideo = () => null; setTimeout(report, 100); hideCard(); document.removeEventListener('visibilitychange', onHide); removeEventListener('keydown', onKey); if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); };

    load(D.videos.find(x => x.id === id), mode === 'play');
    if (mode === 'check' || mode === 'quiz') openCheck();
  }
  function closeDialog() { const el = $('player'); if (el) el.pause(); if (stopVideo) { stopVideo(); stopVideo = null; } $('overlay').hidden = true; $('dialog').innerHTML = ''; render(); }
  // The menu: opens from the top bar, closes on a choice, the scrim, ✕ or Esc.
  const menu = open => { $('side').classList.toggle('open', open); $('scrim').hidden = !open; $('menu-btn').setAttribute('aria-expanded', String(open)); if (open) $('nav').querySelector('a.on, a')?.focus(); };
  $('menu-btn').addEventListener('click', () => menu(!$('side').classList.contains('open')));
  $('side-x').addEventListener('click', () => menu(false));
  $('scrim').addEventListener('click', () => menu(false));
  // A choice closes the menu. The page already shown, with one reading or assignment open, goes back to its list.
  $('nav').addEventListener('click', e => {
    const a = e.target.closest('a');
    if (!a) return;
    menu(false);
    if (a.getAttribute('href') === location.hash && (readingOpen || workOpen)) { readingOpen = null; workOpen = null; workForm = null; render(); scrollTo(0, 0); }
  });
  addEventListener('keydown', e => { if (e.key === 'Escape' && $('side').classList.contains('open')) menu(false); });
  $('overlay').addEventListener('click', e => { if (e.target === $('overlay')) closeDialog(); });
  addEventListener('keydown', e => {
    if (e.key !== 'Escape' || $('overlay').hidden || document.fullscreenElement) return;
    const st = $('stage');
    if (st?.classList.contains('pl-max')) st.classList.remove('pl-max'); else closeDialog();
  });

  /* ---------- wiring per page ---------- */
  function wireTasks() {
    document.querySelectorAll('[data-task]').forEach(cb => cb.addEventListener('change', () => act(`task-${cb.dataset.task}`, cb, async () => {
      const r = await api(`/api/student/tasks/${cb.dataset.task}`, { done: cb.checked });
      Object.assign(D.tasks.find(t => t.id === r.task.id), r.task, r.task.done_at ? {} : { done_at: undefined });
      render();
    }).catch(() => { cb.checked = !cb.checked; })));
    document.querySelectorAll('[data-task-rm]').forEach(b => b.addEventListener('click', () => act(`task-${b.dataset.taskRm}`, b, async () => {
      await api(`/api/student/tasks/${b.dataset.taskRm}`, { remove: true });
      D.tasks = D.tasks.filter(t => t.id !== b.dataset.taskRm); render();
    }, 'Task removed.')));
  }
  function wireChat(mode) {
    const box = $(`chat-${mode}`); if (box) box.scrollTop = box.scrollHeight;
    const form = document.querySelector(`[data-chat-form="${mode}"]`);
    if (form) {
      const ta = form.querySelector('textarea');
      ta.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !touch && !e.isComposing) { e.preventDefault(); form.requestSubmit(); } });
      ta.addEventListener('input', () => { ta.style.height = 'auto'; ta.style.height = `${Math.min(140, ta.scrollHeight)}px`; });
      form.addEventListener('submit', e => {
        e.preventDefault();
        const message = ta.value.trim(); if (!message) return;
        const btn = form.querySelector('button');
        box.insertAdjacentHTML('beforeend', `<div class="msg me">${esc(message)}</div><div class="msg rodo typing">BaseLattice is writing…</div>`); box.scrollTop = box.scrollHeight;
        ta.value = ''; ta.disabled = true;
        act(`chat-${mode}`, btn, async () => {
          try { const r = await api('/api/student/chat', { mode, message }); D.today[mode] = r.chat; }
          catch (err) {
            if (err.body?.manual) D.today[mode] = { ...(D.today[mode] || { messages: [{ role: 'assistant', content: D.openers[mode] }, { role: 'user', content: message }] }), manual: true };
            else ta.value = message;
            throw err;
          } finally { render(); }
        }).catch(() => {});
      });
      if (mode === 'standup' && D.today.clock_in || mode === 'eod' && D.today.standup?.submitted_at) { if (!document.activeElement || document.activeElement === document.body) ta.focus({ preventScroll: true }); }
    }
    document.querySelector(`[data-manual="${mode}"]`)?.addEventListener('click', () => { D.today[mode] = { ...(D.today[mode] || { messages: [{ role: 'assistant', content: D.openers[mode] }] }), manual: true }; render(); });
    document.querySelector(`[data-summary="${mode}"]`)?.addEventListener('submit', e => {
      e.preventDefault();
      const summary = Object.fromEntries(new FormData(e.target));
      act(`sum-${mode}`, e.submitter, async () => { const r = await api('/api/student/chat/submit', { mode, summary }); D.today[mode] = r.chat; render(); }, mode === 'standup' ? 'Standup sent. Have a good day!' : 'End-of-day note sent. Thank you!');
    });
  }
  const MOUNT = {
    start() {
      if (!D.viewing && !D.student.welcome_seen_at) quiet(api('/api/student/welcome-seen', {}).then(r => { D.student = r.student; }));
    },
    today() {
      document.querySelectorAll('[data-clock]').forEach(b => b.addEventListener('click', () => act(`clock`, b, async () => {
        const r = await api('/api/student/clock', { action: b.dataset.clock }); D.today = { ...D.today, ...r.today }; render();
      }, { in: 'Clocked in. Now your standup with BaseLattice.', lunch_out: 'Enjoy your lunch. Back in an hour.', lunch_in: 'Welcome back.', out: 'Clocked out. See you tomorrow!' }[b.dataset.clock])));
      wireChat('standup'); wireChat('eod'); wireTasks();
      $('next-task')?.addEventListener('click', e => act('next-task', e.currentTarget, async () => {
        const r = await api('/api/student/tasks/next', {}); D.tasks.push(r.task); D.next_tasks_left = Math.max(0, (D.next_tasks_left || 1) - 1); render();
      }, 'BaseLattice added your next task.'));
      $('took-break')?.addEventListener('click', () => { localStorage.setItem(breakKey(), new Date().toISOString()); toast('Good. Back to it when you’re ready.'); render(); });
      $('biz-form')?.addEventListener('submit', e => {
        e.preventDefault();
        const name = e.target.name.value;
        act('biz', e.submitter, async () => { const r = await api('/api/student/businesses', { name }); D.businesses = [{ ...r.business, started: false, expired: false }, ...(D.businesses || [])]; render(); }, 'Your onboarding link is ready. Press Open to start.');
      });
      document.querySelectorAll('[data-copy]').forEach(b => b.addEventListener('click', async () => { try { await navigator.clipboard.writeText(b.dataset.copy); toast('Link copied.'); } catch { toast('Could not copy. Use Open instead.', true); } }));
      restToast();
      $('add-task')?.addEventListener('submit', e => {
        e.preventDefault();
        const title = e.target.title.value;
        act('add-task', e.submitter, async () => { const r = await api('/api/student/tasks', { title }); D.tasks.push(r.task); render(); }, 'Task added.');
      });
    },
    week() {
      wireTasks();
      document.querySelectorAll('[data-week]').forEach(b => b.addEventListener('click', () => { weekShown = Number(b.dataset.week); render(); }));
      $('intention').addEventListener('submit', e => {
        e.preventDefault();
        const w = weekShown || Math.max(1, D.programme.week || 1);
        act('intention', e.submitter, async () => { const r = await api('/api/student/profile', { week: w, intention: $('int-text').value }); D.student = r.student; }, 'Intention saved.');
      });
    },
    onboarding() {
      document.querySelectorAll('[data-video]').forEach(b => b.addEventListener('click', () => {
        const i = Number(b.dataset.i), v = D.videos[i];
        if (v.locked) return toast(course() ? (i === 0 ? 'First, the chat with BaseLattice above. Video 1 opens after it.' : `First ${lockNeed(v, i)}.`) : `Finish video ${i} first: watch it and tell BaseLattice what you understood.`, true);
        openVideo(b.dataset.video, 'play');
      }));
      document.querySelectorAll('[data-open]').forEach(b => b.addEventListener('click', e => { e.stopPropagation(); openVideo(b.dataset.open, b.dataset.mode); }));
      document.querySelectorAll('[data-work-go]').forEach(a => a.addEventListener('click', e => { e.preventDefault(); location.hash = 'work'; openWorkPage(a.dataset.workGo); }));
      if (course()) wireInterview();
      // The row scrolls a page at a time with ‹ ›, like a streaming service.
      const rail = $('vrail'), prev = document.querySelector('.rail-btn.prev'), next = document.querySelector('.rail-btn.next');
      const sync = () => { prev.hidden = rail.scrollLeft < 8; next.hidden = rail.scrollLeft + rail.clientWidth >= rail.scrollWidth - 8; };
      prev.addEventListener('click', () => rail.scrollBy({ left: -rail.clientWidth, behavior: 'smooth' }));
      next.addEventListener('click', () => rail.scrollBy({ left: rail.clientWidth, behavior: 'smooth' }));
      rail.addEventListener('scroll', sync, { passive: true });
      const now = rail.querySelector('.vt.now');
      if (now && now.offsetLeft + now.offsetWidth > rail.clientWidth) rail.scrollLeft = now.offsetLeft - 8;
      sync();
    },
    reading() {
      document.querySelectorAll('[data-reading]').forEach(b => b.addEventListener('click', () => act(`reading-${b.dataset.reading}`, b, async () => {
        const r = await api(`/api/student/readings/${encodeURIComponent(b.dataset.reading)}`); readingOpen = r.reading; render(); scrollTo(0, 0);
      })));
      ['reading-back', 'reading-back-2'].forEach(id => $(id)?.addEventListener('click', () => { readingOpen = null; render(); scrollTo(0, 0); }));
    },
    work() { wireWork(); },
    workday() { mountWorkday(); },
    log() {
      const form = $('log-form');
      showPending();
      $('shot-file').addEventListener('change', e => { takeShots([...e.target.files]); e.target.value = ''; });
      form.addEventListener('paste', e => { const files = [...(e.clipboardData?.files || [])].filter(f => f.type.startsWith('image/')); if (files.length) { e.preventDefault(); takeShots(files); } });
      form.addEventListener('submit', e => {
        e.preventDefault();
        const body = Object.fromEntries(new FormData(e.target));
        act('log', e.submitter, async () => {
          let { entry } = await api('/api/student/logs', body), failed = 0;
          for (const image of pendingShots) { try { entry = (await api(`/api/student/logs/${entry.id}/shots`, { image })).entry; } catch { failed++; } }
          pendingShots = []; D.logs.unshift(entry); render();
          if (failed) toast(`Saved, but ${failed} screenshot${failed === 1 ? '' : 's'} could not be sent. Add ${failed === 1 ? 'it' : 'them'} again below.`, true);
        }, 'Saved. Thank you!');
      });
      const put = entry => { const i = D.logs.findIndex(x => x.id === entry.id); if (i >= 0) D.logs[i] = entry; render(); };
      document.querySelectorAll('[data-shot-add]').forEach(inp => inp.addEventListener('change', () => {
        const f = inp.files[0]; if (!f) return;
        act(`shot-${inp.dataset.shotAdd}`, null, async () => put((await api(`/api/student/logs/${inp.dataset.shotAdd}/shots`, { image: await shrink(f) })).entry), 'Screenshot added.');
      }));
      document.querySelectorAll('[data-shot-rm]').forEach(b => b.addEventListener('click', () => {
        if (!confirm('Remove this screenshot?')) return;
        const [id, n] = b.dataset.shotRm.split(':');
        act(`shot-${id}`, b, async () => put((await api(`/api/student/logs/${id}/shots/${n}/delete`, {})).entry), 'Screenshot removed.');
      }));
    },
    ask() {
      const box = $('ask-chat'); if (box) box.scrollTop = box.scrollHeight;
      const form = $('ask-form'), ta = $('ask-m');
      $('ask-new')?.addEventListener('click', () => { askChat = null; render(); $('ask-m')?.focus(); });
      document.querySelectorAll('[data-ask]').forEach(b => b.addEventListener('click', () => act('ask-open', b, async () => {
        askChat = (await api(`/api/student/ask/${encodeURIComponent(b.dataset.ask)}`)).chat; render(); if (innerWidth < 820) $('ask-chat')?.scrollIntoView({ block: 'start' });
      })));
      document.querySelectorAll('[data-ask-rm]').forEach(b => b.addEventListener('click', () => {
        if (!confirm('Delete this chat?')) return;
        act('ask-rm', b, async () => {
          await api(`/api/student/ask/${encodeURIComponent(b.dataset.askRm)}/delete`, {});
          D.ask.chats = D.ask.chats.filter(c => c.id !== b.dataset.askRm); if (askChat?.id === b.dataset.askRm) askChat = null; render();
        }, 'Chat deleted.');
      }));
      if (!form) return;
      wireMic(form.parentElement);
      document.querySelectorAll('[data-starter]').forEach(b => b.addEventListener('click', () => { ta.value = b.dataset.starter; form.requestSubmit(); }));
      ta.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !touch && !e.isComposing) { e.preventDefault(); form.requestSubmit(); } });
      ta.addEventListener('input', () => { ta.style.height = 'auto'; ta.style.height = `${Math.min(160, ta.scrollHeight)}px`; });
      form.addEventListener('submit', e => {
        e.preventDefault();
        micRec?.stop();
        const message = ta.value.trim(); if (!message) return;
        box.querySelector('.ask-starters')?.remove();
        box.insertAdjacentHTML('beforeend', `<div class="msg me">${esc(message)}</div><div class="msg rodo typing">BaseLattice is thinking…</div>`); box.scrollTop = box.scrollHeight;
        ta.value = ''; ta.disabled = true;
        act('ask', form.querySelector('button'), async () => {
          try {
            const r = await api('/api/student/ask', { chat_id: askChat?.id, message });
            askChat = r.chat; Object.assign(D.ask, r.budget);
            const i = D.ask.chats.findIndex(c => c.id === r.chat.id), row = { id: r.chat.id, title: r.chat.title, updated_at: r.chat.updated_at, questions: r.chat.messages.filter(m => m.role === 'user').length };
            if (i >= 0) D.ask.chats.splice(i, 1); D.ask.chats.unshift(row);
          } catch (err) { if (err.body?.budget) Object.assign(D.ask, err.body.budget); else { render(); $('ask-m').value = message; } throw err; }
          render(); $('ask-m')?.focus({ preventScroll: true });
        }).catch(() => { if (!D.ask.open) render(); });
      });
      if (!document.activeElement || document.activeElement === document.body) ta.focus({ preventScroll: true });
    },
    suggestions() {
      wireMic($('log-form'));
      $('log-form').addEventListener('submit', e => {
        e.preventDefault();
        micRec?.stop();
        const body = { ...Object.fromEntries(new FormData(e.target)), ...(e.target.dataset.spoken && { spoken: e.target.dataset.spoken }) };
        act('suggest', e.submitter, async () => { const r = await api('/api/student/suggestions', body); (D.suggestions ||= []).unshift(r.entry); render(); }, 'Thank you for your suggestion!');
      });
    },
    profile() {
      $('profile').addEventListener('submit', e => {
        e.preventDefault();
        act('profile', e.submitter, async () => {
          const r = await api('/api/student/profile', { name: $('p-name').value });
          D.student = r.student; await reload();
        }, 'Saved.');
      });
      document.querySelectorAll('[data-received]').forEach(b => b.addEventListener('click', () => act('received', b, async () => {
        const r = await api(`/api/student/payments/${encodeURIComponent(b.dataset.received)}/received`, {});
        D.payments = D.payments.map(p => p.id === r.payment.id ? r.payment : p); render();
      }, 'Thank you. The receipt now says you received it.').catch(() => {})));
      $('logout').addEventListener('click', e => act('logout', e.target, async () => { await api('/api/student/logout', {}); D = null; showLogin('You are signed out.'); }));
    },
  };

  /* ---------- start ---------- */
  async function boot() {
    const view = new URLSearchParams(location.search).get('view');
    if (view) {
      history.replaceState(null, '', location.pathname + location.hash);
      try { await api('/api/student/view', { token: view }); } catch (e) { return showLogin(e.message); }
    }
    const token = new URLSearchParams(location.search).get('invite');
    if (token) return showSetup(token);
    const reset = new URLSearchParams(location.search).get('reset');
    if (reset) return showReset(reset);
    try {
      await reload();
      // Start here opens by itself until the student has seen it (not when the team is viewing).
      if (!D.viewing && !course() && !D.student.welcome_seen_at && !location.hash) { history.replaceState(null, '', `${location.pathname}${location.search}#start`); render(); }
      $('auth').hidden = true; $('app').hidden = false;
    }
    catch (e) { if (e.status === 401) return showLogin(); showLogin(e.message); }
  }
  boot();
})();
