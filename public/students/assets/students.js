/* Students portal (students.baselattice.com). Desktop only (decided in students.html before this
   runs; the server refuses phones too). Pages, by the address after #:
     today       clock in/out and lunch, the day's rhythm, standup and end-of-day note with Rodo, today's tasks
     week        the clear picture: the area's purpose and goal, this week's intention, tasks day by day
     onboarding  the onboarding videos, with progress
     reading     reading documents from the team (list, then one open at a time)
     log         bugs (QA), reels (Content) or tech notes (Tech)
     history     attendance: clock times, hours, standups and notes
     profile     joining and end dates, daily hours, sign out
   Server: /api/student/* in server/students.js. */
(() => {
  const $ = id => document.getElementById(id);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const nl = s => esc(s).replace(/\n/g, '<br>');
  let D = null, TZ = 'Asia/Dubai', weekShown = null, busy = new Set(), readingOpen = null;

  if (document.documentElement.dataset.doc) return; // students-doc.js draws the document
  if (document.documentElement.dataset.device === 'mobile') { $('gate').hidden = false; return; }

  async function api(url, body) {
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

  /* ---------- time ---------- */
  const fmtTime = iso => iso ? new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso)) : '—';
  const fmtDate = (d, opts = { weekday: 'short', day: 'numeric', month: 'short' }) => d ? new Intl.DateTimeFormat('en-GB', { ...opts, timeZone: 'UTC' }).format(new Date(`${d}T12:00:00Z`)) : '';
  const hm = mins => `${Math.floor(mins / 60)}h ${String(mins % 60).padStart(2, '0')}m`;
  const nowLocal = () => new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date());
  const minsUntil = hhmm => { const [h, m] = hhmm.split(':').map(Number), [nh, nm] = nowLocal().split(':').map(Number); return h * 60 + m - (nh * 60 + nm); };
  const elapsed = iso => Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60e3));

  /* ---------- sign-in and setup ---------- */
  function showAuth(html) { $('app').hidden = true; $('auth').hidden = false; $('auth-body').innerHTML = html; }
  function showLogin(message = '') {
    showAuth(`<h1>Sign in</h1><p class="sub">Use the email you were invited with and the password you chose.</p>
      ${message ? `<p class="err">${esc(message)}</p>` : ''}
      <form id="login"><div class="field"><label for="l-email">Email</label><input id="l-email" type="email" autocomplete="username" required></div>
      <div class="field"><label for="l-pw">Password</label><input id="l-pw" type="password" autocomplete="current-password" required></div>
      <p class="err" id="l-err" hidden></p><button class="btn wine block" type="submit">Sign in</button></form>
      <p class="sub" style="margin-top:16px">First time here? Open the invite link from your email. Lost it? Ask the BaseLattice team for a new one.</p>`);
    $('login').addEventListener('submit', async e => {
      e.preventDefault();
      const btn = e.submitter; btn.disabled = true; $('l-err').hidden = true;
      try { await api('/api/student/login', { email: $('l-email').value, password: $('l-pw').value }); await boot(); }
      catch (err) { $('l-err').textContent = err.message; $('l-err').hidden = false; }
      finally { btn.disabled = false; }
    });
  }
  async function showSetup(token) {
    let inv;
    try { inv = await api(`/api/student/invite?token=${encodeURIComponent(token)}`); }
    catch (e) { history.replaceState(null, '', location.pathname); return showLogin(e.message); }
    showAuth(`<h1>Welcome${inv.name ? `, ${esc(inv.name.split(' ')[0])}` : ''}</h1>
      <p class="sub">You are joining the students programme in <b>${esc(inv.track)}</b>. Fill in your dates and daily hours and choose a password.</p>
      <form id="setup">
        <div class="field"><label for="s-name">Your name</label><input id="s-name" type="text" maxlength="80" required value="${esc(inv.name)}"></div>
        <div class="field"><label for="s-email">Email</label><input id="s-email" type="email" readonly value="${esc(inv.email)}"></div>
        <div class="grid2">
          <div class="field"><label for="s-join">Joining date</label><input id="s-join" type="date" required value="${esc(inv.join_date)}"></div>
          <div class="field"><label for="s-end">End date</label><input id="s-end" type="date" required value="${esc(inv.end_date)}"></div>
          <div class="field"><label for="s-start">Starting time</label><input id="s-start" type="time" required value="${esc(inv.start_time)}"></div>
          <div class="field"><label for="s-finish">Finishing time</label><input id="s-finish" type="time" required value="${esc(inv.end_time)}"></div>
        </div>
        <p class="note" style="margin:0 0 14px">Lunch is ${esc(inv.lunch_minutes)} minutes. You clock out for lunch and back in when you return.</p>
        <div class="grid2">
          <div class="field"><label for="s-pw">Password</label><input id="s-pw" type="password" autocomplete="new-password" minlength="10" required></div>
          <div class="field"><label for="s-pw2">Password again</label><input id="s-pw2" type="password" autocomplete="new-password" minlength="10" required></div>
        </div>
        <p class="sub" style="margin:-6px 0 14px">At least 10 characters.</p>
        <p class="err" id="s-err" hidden></p>
        <button class="btn wine block" type="submit">Start the programme</button>
      </form>`);
    $('setup').addEventListener('submit', async e => {
      e.preventDefault();
      const err = m => { $('s-err').textContent = m; $('s-err').hidden = false; };
      $('s-err').hidden = true;
      if ($('s-pw').value !== $('s-pw2').value) return err('The two passwords are not the same.');
      const btn = e.submitter; btn.disabled = true;
      try {
        await api('/api/student/setup', { token, name: $('s-name').value, join_date: $('s-join').value, end_date: $('s-end').value, start_time: $('s-start').value, end_time: $('s-finish').value, password: $('s-pw').value });
        history.replaceState(null, '', `${location.pathname}#onboarding`);
        await boot();
        toast('You are all set. Start with the onboarding videos.');
      } catch (x) { err(x.message); } finally { btn.disabled = false; }
    });
  }

  /* ---------- shell ---------- */
  const ICON = {
    today: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', week: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
    onboarding: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M10 9l5 3-5 3z"/>', reading: '<path d="M3 5c3-1 6-1 9 1 3-2 6-2 9-1v14c-3-1-6-1-9 1-3-2-6-2-9-1zM12 6v14"/>', log: '<path d="M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6"/>',
    history: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>', profile: '<circle cx="12" cy="8" r="4"/><path d="M4 21c.8-4 4-6 8-6s7.2 2 8 6"/>',
  };
  const icon = k => `<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[k]}</svg>`;
  const PAGES = () => [['today', 'Today'], ['week', 'Week plan'], ['onboarding', 'Onboarding'], ['reading', 'Reading'], ['log', D.track.log.label], ['history', 'Attendance'], ['profile', 'Profile']];
  const page = () => { const h = location.hash.slice(1); return PAGES().some(p => p[0] === h) ? h : 'today'; };

  function nav() {
    const t = D.today, vids = D.videos.filter(v => v.progress?.done_at).length;
    const extra = {
      today: (!t.standup?.submitted_at && t.clock_in) || (!t.eod?.submitted_at && minsUntil(D.rhythm.eodDue) <= 60 && t.clock_in) ? '<i class="dot"></i>' : '',
      onboarding: `<span class="count">${vids}/${D.videos.length}</span>`, reading: `<span class="count">${(D.readings || []).length}</span>`, log: `<span class="count">${D.logs.length}</span>`,
    };
    $('nav').innerHTML = PAGES().map(([k, l]) => `<a href="#${k}" class="${page() === k ? 'on' : ''}">${icon(k === 'log' ? 'log' : k)}<span>${esc(l)}</span>${extra[k] || ''}</a>`).join('');
    const s = D.student;
    $('side-foot').innerHTML = `<b>${esc(s.name || s.email)}</b><span>${esc(D.track.name)}</span>${D.programme.day ? `<span>Day ${D.programme.day} · Week ${D.programme.week}</span>` : ''}`;
  }
  function render() {
    if (!D) return;
    nav();
    const p = page();
    $('view').innerHTML = VIEWS[p]();
    MOUNT[p]?.();
    document.title = `${PAGES().find(x => x[0] === p)[1]} | BaseLattice students`;
  }
  async function reload() { D = await api('/api/student/me'); TZ = D.time_zone; render(); }
  addEventListener('hashchange', () => { if (D) { readingOpen = null; render(); scrollTo(0, 0); } });
  // Keep the clock, lunch timer and 4:30 countdown fresh without reloading data.
  setInterval(() => { if (D && page() === 'today' && !document.querySelector('.chat-form textarea:focus, .summary textarea:focus, .summary input:focus') && $('overlay').hidden) render(); }, 60e3);

  /* ---------- Today ---------- */
  const STEP_DONE = t => ({ clock_in: !!t.clock_in, standup: !!t.standup?.submitted_at, lunch: !!t.lunch_in, eod: !!t.eod?.submitted_at, clock_out: !!t.clock_out });
  function nextStep(t) { const d = STEP_DONE(t); return D.rhythm.steps.find(s => !d[s.key])?.key || null; }
  function header(title, sub) { return `<div class="head"><div><p class="eyebrow">${esc(fmtDate(D.now.date, { weekday: 'long', day: 'numeric', month: 'long' }))}${D.programme.day ? ` · Day ${D.programme.day} · Week ${D.programme.week}` : ''}</p><h1>${esc(title)}</h1>${sub ? `<p class="sub">${sub}</p>` : ''}</div></div>`; }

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
  function rhythmCard(t) {
    const d = STEP_DONE(t), next = nextStep(t), due = minsUntil(D.rhythm.eodDue);
    return `<section class="card"><div class="card-h"><h2>Your day</h2>${!d.eod && t.clock_in ? `<span class="chip ${due < 0 ? 'bad' : due <= 60 ? 'warn' : ''}">${due < 0 ? `End-of-day note overdue (${esc(D.rhythm.eodDue)})` : `End-of-day note in ${hm(due)}`}</span>` : ''}</div>
      <ol class="rhythm">${D.rhythm.steps.map(s => `<li><span class="tick ${d[s.key] ? 'on' : s.key === next ? 'now' : ''}">${d[s.key] ? '✓' : ''}</span><span><b>${esc(s.label)}</b><small>${esc(s.detail)}</small></span><span class="sub mono">${s.key === 'eod' ? esc(D.rhythm.eodDue) : s.key === 'clock_in' ? esc(D.student.start_time) : s.key === 'clock_out' ? esc(D.student.end_time) : ''}</span></li>`).join('')}</ol></section>`;
  }
  function chatCard(mode) {
    const t = D.today, c = t[mode], fields = D.modes[mode], title = mode === 'standup' ? 'Standup with Rodo' : 'End-of-day note to Rodo';
    const sentChip = c?.submitted_at ? `<span class="chip ok">Sent ${fmtTime(c.submitted_at)}${c.late ? ' · late' : ''}</span>` : '';
    const head = `<div class="card-h"><div class="rodo-h"><img src="/students/assets/rodo-bunny-face.webp" alt=""><div><h2>${title}</h2><span class="sub">${mode === 'standup' ? 'Yesterday · today · blockers' : `Due by ${esc(D.rhythm.eodDue)} · what you did and what you learned`}</span></div></div>${sentChip}</div>`;
    if (c?.submitted_at) return `<section class="card">${head}<div class="summary done">${Object.entries(fields).map(([k, l]) => `<p><b>${esc(l)}</b>${nl(c.summary?.[k] || '—')}</p>`).join('')}</div></section>`;
    const msgs = c?.messages || [{ role: 'assistant', content: D.openers[mode] }];
    const userTurns = msgs.filter(m => m.role === 'user').length;
    const ready = c?.status === 'ready' || c?.manual;
    const isNow = (mode === 'standup' && t.clock_in) || (mode === 'eod' && t.standup?.submitted_at && minsUntil(D.rhythm.eodDue) <= 90);
    return `<section class="card ${isNow ? 'now' : ''}" data-chat="${mode}">${head}
      <div class="chat" id="chat-${mode}">${msgs.map(m => `<div class="msg ${m.role === 'user' ? 'me' : 'rodo'}">${esc(m.content)}</div>`).join('')}</div>
      ${ready ? '' : `<form class="chat-form" data-chat-form="${mode}"><textarea name="m" rows="1" maxlength="1500" placeholder="Answer Rodo…" required></textarea><button class="btn wine" type="submit">Send</button></form>
      <p class="sub" style="margin:8px 0 0">${userTurns ? '' : 'Press Enter to send, Shift+Enter for a new line. '}<button class="linkbtn" type="button" data-manual="${mode}">Write the note myself</button></p>`}
      ${ready ? summaryForm(mode, c?.summary || {}) : ''}</section>`;
  }
  function summaryForm(mode, sum) {
    const fields = D.modes[mode];
    return `<form class="summary" data-summary="${mode}"><p class="eyebrow">${mode === 'standup' ? 'Your standup' : 'Your end-of-day note'} · check it, then send</p>
      ${Object.entries(fields).map(([k, l]) => `<div class="field"><label for="sum-${mode}-${k}">${esc(l)}</label><textarea id="sum-${mode}-${k}" name="${k}" rows="2" maxlength="1500">${esc(sum[k] || '')}</textarea></div>`).join('')}
      <button class="btn wine" type="submit">Send to Rodo</button></form>`;
  }
  function taskItem(t, { compact = false } = {}) {
    const pday = D.programme.day, over = !t.done_at && t.day < pday;
    return `<li class="task ${t.done_at ? 'done' : ''}"><input type="checkbox" data-task="${esc(t.id)}" ${t.done_at ? 'checked' : ''} aria-label="Done: ${esc(t.title)}">
      <div><div class="t-title">${esc(t.title)}</div>${t.detail ? `<div class="t-detail">${nl(t.detail)}</div>` : ''}
      ${!compact && (over || t.source === 'self') ? `<div class="t-tags">${over ? `<span class="chip warn">From day ${t.day}</span>` : ''}${t.source === 'self' ? '<span class="chip">Added by you</span>' : ''}</div>` : ''}</div>
      ${!compact && t.source === 'self' ? `<button class="linkbtn" type="button" data-task-rm="${esc(t.id)}" aria-label="Remove">Remove</button>` : '<span></span>'}</li>`;
  }
  function todayTasks() {
    const pday = D.programme.day;
    const list = D.tasks.filter(t => t.day === pday || (t.day < pday && !t.done_at));
    const done = list.filter(t => t.done_at).length;
    return `<section class="card"><div class="card-h"><h2>Today’s tasks</h2><span class="sub">${done}/${list.length} done</span></div>
      ${list.length ? `<ul class="tasks">${list.map(t => taskItem(t)).join('')}</ul>` : `<p class="sub">${pday ? 'Nothing planned for today. Add what you are working on.' : 'Your programme has not started yet.'}</p>`}
      <form class="add-row" id="add-task"><input type="text" name="title" maxlength="200" placeholder="Add a task for today" required><button class="btn ghost sm" type="submit">Add</button></form></section>`;
  }
  function notStarted() {
    const p = D.programme;
    if (p.ended) return `<p class="err">Your programme ended on ${esc(fmtDate(D.student.end_date))}. Thank you!</p>`;
    if (!p.started) return `<p class="note" style="margin:0 0 18px">Your programme starts on <b>${esc(fmtDate(D.student.join_date, { weekday: 'long', day: 'numeric', month: 'long' }))}</b>. Until then, watch the onboarding videos and read your week plan.</p>`;
    if (!D.now.workday) return '<p class="note" style="margin:0 0 18px">It’s the weekend. Nothing is due today.</p>';
    return '';
  }

  const VIEWS = {
    today() {
      const t = D.today, first = (D.student.name || '').split(' ')[0];
      const hour = Number(nowLocal().slice(0, 2)), greet = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
      return `${header(`${greet}${first ? `, ${first}` : ''}`, esc(D.track.name))}${notStarted()}
        <div class="cols"><div class="stack">${clockCard(t)}${chatCard('standup')}${chatCard('eod')}</div>
        <div class="stack">${rhythmCard(t)}${todayTasks()}</div></div>`;
    },
    week() {
      const p = D.programme, maxDay = Math.max(5, ...D.tasks.map(t => t.day)), weeks = Math.ceil(maxDay / 5);
      const w = weekShown || Math.max(1, p.week || 1), days = [1, 2, 3, 4, 5].map(i => (w - 1) * 5 + i);
      const wt = D.tasks.filter(t => days.includes(t.day)), done = wt.filter(t => t.done_at).length;
      const intention = D.student.intentions?.[w] || '';
      return `${header('Week plan', 'The clear picture: what your area is for, what you aim for this week, and the tasks day by day.')}
        <div class="cols" style="margin-bottom:20px">
          <section class="card picture"><p class="eyebrow">Your area</p><h2>${esc(D.track.name)}</h2><p>${esc(D.track.purpose)}</p><div class="goal"><p class="eyebrow">This week’s goal</p>${esc(D.track.outcome)}</div></section>
          <section class="card"><div class="card-h"><h2>My intention for week ${w}</h2><span class="sub">${done}/${wt.length} tasks done</span></div>
            <form id="intention"><div class="field"><label class="sub" for="int-text">What you are going to do this week, and what “done” looks like by Friday.</label><textarea id="int-text" rows="5" maxlength="3000" placeholder="This week I will…">${esc(intention)}</textarea></div><button class="btn sm" type="submit">Save intention</button></form>
            <div class="meter" style="margin-top:14px"><i style="width:${wt.length ? Math.round(done / wt.length * 100) : 0}%"></i></div></section>
        </div>
        <div class="card-h"><h2>Week ${w}</h2><div class="week-nav"><button class="btn ghost sm" data-week="${w - 1}" ${w <= 1 ? 'disabled' : ''}>← Week ${w - 1}</button><button class="btn ghost sm" data-week="${w + 1}" ${w >= weeks && w >= (p.week || 1) ? 'disabled' : ''}>Week ${w + 1} →</button></div></div>
        <div class="weekdays">${days.map(n => {
          const list = D.tasks.filter(t => t.day === n), date = D.programme.dates?.[n];
          return `<div class="wd ${n === p.day ? 'today' : ''}"><div class="wd-h"><b>Day ${n}</b><span class="sub">${date ? esc(fmtDate(date)) : ''}</span></div>
            ${list.length ? `<ul class="tasks">${list.map(t => taskItem(t, { compact: true })).join('')}</ul>` : '<p class="sub">No tasks yet.</p>'}</div>`;
        }).join('')}</div>`;
    },
    onboarding() {
      const done = D.videos.filter(v => v.progress?.done_at).length, total = D.videos.length;
      return `${header('Onboarding', 'Watch every video before your first week ends. Your progress is saved as you watch.')}
        <section class="card" style="margin-bottom:20px"><div class="card-h"><h2>${done} of ${total} watched</h2><span class="sub">${Math.round(D.videos.reduce((a, v) => a + v.seconds, 0) / 60)} minutes in all</span></div><div class="meter"><i style="width:${Math.round(done / total * 100)}%"></i></div></section>
        <div class="videos">${D.videos.map((v, i) => {
          const pct = v.progress?.done_at ? 100 : Math.round(((v.progress?.seconds || 0) / v.seconds) * 100);
          return `<button class="vid" type="button" data-video="${esc(v.id)}"><span class="vid-thumb" style="background-image:url('${esc(D.media + v.id)}/thumbnail.jpg')"><span class="dur mono">${Math.floor(v.seconds / 60)}:${String(v.seconds % 60).padStart(2, '0')}</span><span class="bar"><i style="width:${pct}%"></i></span></span>
            <span class="vid-b"><span class="sub">${i + 1}. ${esc(v.short || '')}</span><b>${esc(v.title)}</b><span>${esc(v.summary)}</span>${v.progress?.done_at ? '<span class="chip ok" style="justify-self:start">Watched</span>' : ''}</span></button>`;
        }).join('')}</div>`;
    },
    reading() {
      const list = D.readings || [];
      if (readingOpen) {
        const r = readingOpen;
        return `<div class="head"><div><p class="eyebrow">Reading · ${esc(r.minutes)} min read · ${esc(fmtDate(r.published, { day: 'numeric', month: 'long', year: 'numeric' }))}</p><h1>${esc(r.title)}</h1></div><button class="btn ghost sm" type="button" id="reading-back">← All readings</button></div>
          <article class="article">${r.html}</article>
          <p style="margin-top:28px"><button class="btn ghost sm" type="button" id="reading-back-2">← All readings</button></p>`;
      }
      return `${header('Reading', 'Documents from the BaseLattice team. Read them at your own pace.')}
        ${list.length ? `<div class="readings">${list.map(r => `<button class="reading-card" type="button" data-reading="${esc(r.id)}"><span class="sub">${esc(r.short || 'Reading')} · ${esc(r.minutes)} min</span><b>${esc(r.title)}</b><span>${esc(r.summary)}</span></button>`).join('')}</div>` : '<p class="sub">No readings yet.</p>'}`;
    },
    log() {
      const L = D.track.log;
      return `${header(L.label, esc(D.track.purpose))}
        <div class="cols"><div class="stack"><section class="card"><div class="card-h"><h2>${esc(L.add)}</h2></div>${logForm(L)}</section></div>
        <div class="stack"><section class="card"><div class="card-h"><h2>Your ${esc(L.label.toLowerCase())}</h2><span class="sub">${D.logs.length}</span></div>
          <div class="log-list">${D.logs.map(e => logEntry(L, e)).join('') || `<p class="sub">Nothing yet. Your first ${esc(L.one)} goes on the left.</p>`}</div></section></div></div>`;
    },
    history() {
      const rows = D.days;
      const worked = rows.reduce((a, d) => a + (d.worked_minutes || 0), 0);
      return `${header('Attendance', `Your last ${rows.length} day${rows.length === 1 ? '' : 's'} at work.`)}
        <div class="stats"><div class="stat"><span>Days</span><b>${rows.filter(d => d.clock_in).length}</b></div><div class="stat"><span>Hours worked</span><b>${hm(worked)}</b></div>
        <div class="stat"><span>Standups sent</span><b>${rows.filter(d => d.standup).length}</b></div><div class="stat"><span>End-of-day notes</span><b>${rows.filter(d => d.eod).length}<span class="sub"> · ${rows.filter(d => d.eod_late).length} late</span></b></div></div>
        <section class="card"><table class="tbl"><thead><tr><th>Date</th><th>In</th><th>Lunch</th><th>Out</th><th>Worked</th><th>Standup</th><th>End-of-day</th></tr></thead><tbody>
        ${rows.map(d => `<tr><td>${esc(fmtDate(d.date))}</td><td class="mono">${fmtTime(d.clock_in)}</td><td class="mono">${d.lunch_out ? `${fmtTime(d.lunch_out)}–${fmtTime(d.lunch_in)}` : '—'}${d.lunch_minutes > D.rhythm.lunchMinutes ? ` <span class="chip warn">${d.lunch_minutes} min</span>` : ''}</td><td class="mono">${fmtTime(d.clock_out)}</td><td class="mono">${hm(d.worked_minutes || 0)}</td>
          <td>${d.standup ? '<span class="chip ok">Sent</span>' : '<span class="chip">—</span>'}</td><td>${d.eod ? `<span class="chip ${d.eod_late ? 'warn' : 'ok'}">${d.eod_late ? 'Late' : 'Sent'}</span>` : '<span class="chip">—</span>'}</td></tr>`).join('') || '<tr><td colspan="7" class="sub">No days yet. Clock in on the Today page.</td></tr>'}
        </tbody></table></section>`;
    },
    profile() {
      const s = D.student;
      return `${header('Profile', esc(s.email))}
        <div class="cols"><section class="card"><div class="card-h"><h2>Dates and hours</h2></div>
          <form id="profile"><div class="field"><label for="p-name">Name</label><input id="p-name" type="text" maxlength="80" value="${esc(s.name)}" required></div>
          <div class="grid2"><div class="field"><label for="p-join">Joining date</label><input id="p-join" type="date" value="${esc(s.join_date)}" required></div><div class="field"><label for="p-end">End date</label><input id="p-end" type="date" value="${esc(s.end_date)}" required></div>
          <div class="field"><label for="p-start">Starting time</label><input id="p-start" type="time" value="${esc(s.start_time)}" required></div><div class="field"><label for="p-finish">Finishing time</label><input id="p-finish" type="time" value="${esc(s.end_time)}" required></div></div>
          <p class="note" style="margin:0 0 14px">Lunch: ${D.rhythm.lunchMinutes} minutes. End-of-day note due by ${esc(D.rhythm.eodDue)} (UAE time).</p>
          <button class="btn" type="submit">Save</button></form></section>
          <section class="card"><div class="card-h"><h2>Your area</h2></div><p><b>${esc(D.track.name)}</b></p><p class="sub">${esc(D.track.purpose)}</p><p class="sub">Your area is set by the BaseLattice team.</p>
          <hr style="border:0;border-top:1px solid var(--line);margin:18px 0"><button class="btn ghost" type="button" id="logout">Sign out on every device</button></section></div>
        ${(D.documents || []).length ? `<section class="card" style="margin-top:18px"><div class="card-h"><h2>Your documents</h2></div>
          <p class="sub">Open, print or save as a PDF.</p><div class="doc-links">${D.documents.map(d => `<a class="btn ghost" href="${esc(d.link)}" target="_blank" rel="noopener">${esc(d.label)}</a>`).join('')}</div></section>` : ''}`;
    },
  };

  /* ---------- log ---------- */
  function logForm(L, values = {}) {
    return `<form id="log-form">${L.fields.map(f => {
      const id = `lf-${f.key}`, req = f.required ? ' required' : '', v = values[f.key] || '';
      const input = f.kind === 'long' ? `<textarea id="${id}" name="${f.key}" rows="3" maxlength="${f.max || 2000}"${req}>${esc(v)}</textarea>`
        : f.kind === 'choice' ? `<select id="${id}" name="${f.key}"${req}><option value="">Choose…</option>${Object.entries(f.choices).map(([k, l]) => `<option value="${esc(k)}"${v === k ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select>`
        : `<input id="${id}" name="${f.key}" type="text" maxlength="${f.max || 300}" value="${esc(v)}"${req}>`;
      return `<div class="field"><label for="${id}">${esc(f.label)}${f.required ? '' : ' <span class="sub">(optional)</span>'}</label>${input}</div>`;
    }).join('')}<button class="btn wine" type="submit">${esc(L.add)}</button></form>`;
  }
  function logEntry(L, e) {
    const [first, ...rest] = L.fields, st = e.status || 'new', f = e.fields || {};
    const tone = { new: '', confirmed: 'wine', fixed: 'ok', used: 'ok', done: 'ok', reviewed: 'ok', shortlisted: 'wine', wont_fix: 'bad', duplicate: 'bad', skip: 'bad' }[st] || '';
    const val = (fd, v) => fd.kind === 'choice' ? (fd.choices[v] || v) : v;
    const link = v => /^https?:\/\//.test(v) ? `<a href="${esc(v)}" target="_blank" rel="noopener noreferrer">${esc(v)}</a>` : esc(v);
    return `<article class="entry"><div class="entry-h"><b>${first.key === 'link' ? link(f.link) : esc(f[first.key])}</b><span class="chip ${tone}">${esc(L.statuses[st] || st)}</span></div>
      <span class="sub">${esc(fmtDate(e.date))}</span>
      <dl>${rest.filter(fd => f[fd.key]).map(fd => `<dt>${esc(fd.label)}</dt><dd>${fd.key === 'link' ? link(f[fd.key]) : esc(val(fd, f[fd.key]))}</dd>`).join('')}</dl>
      ${e.admin_note ? `<p class="note admin-note"><b>From the team:</b> ${nl(e.admin_note)}</p>` : ''}</article>`;
  }

  /* ---------- videos ---------- */
  function openVideo(id) {
    const v = D.videos.find(x => x.id === id), src = D.media + v.id;
    $('dialog').innerHTML = `<div class="dialog-h"><div><p class="eyebrow">Onboarding · ${Math.ceil(v.seconds / 60)} min</p><h2 id="dialog-title">${esc(v.title)}</h2></div><button class="btn ghost sm" type="button" id="close">Close</button></div>
      <div class="player"><video id="player" controls preload="metadata" poster="${esc(src)}/thumbnail.jpg"><source src="${esc(src)}/${esc(v.id)}.mp4" type="video/mp4"><track kind="captions" src="${esc(src)}/captions.vtt" srclang="en" label="English" default></video></div>
      <p class="sub" style="margin-top:12px">${esc(v.summary)}</p>
      ${v.chapters?.length ? `<ul class="chapters">${v.chapters.map(c => `<li><button type="button" data-at="${c.start}">${Math.floor(c.start / 60)}:${String(c.start % 60).padStart(2, '0')} ${esc(c.title)}</button></li>`).join('')}</ul>` : ''}
      <p style="margin-top:16px;display:flex;gap:10px;align-items:center"><button class="btn wine sm" type="button" id="mark">${v.progress?.done_at ? 'Watched ✓' : 'Mark as watched'}</button><span class="sub" id="vid-msg"></span></p>`;
    $('overlay').hidden = false; $('dialog').focus();
    const el = $('player');
    let lastSaved = v.progress?.seconds || 0;
    el.addEventListener('loadedmetadata', () => { if (lastSaved > 5 && !v.progress?.done_at && lastSaved < v.seconds - 10) el.currentTime = lastSaved; }, { once: true });
    el.addEventListener('error', () => { $('vid-msg').textContent = 'The video could not load. Tell the BaseLattice team.'; }, true);
    const save = (done = false) => {
      const s = Math.floor(el.currentTime || 0);
      if (!done && s < lastSaved + 10) return;
      lastSaved = Math.max(lastSaved, s);
      quiet(api(`/api/student/videos/${encodeURIComponent(v.id)}`, { seconds: s, ...(done && { done: true }) }).then(r => { v.progress = r.progress; if (r.progress.done_at) $('mark') && ($('mark').textContent = 'Watched ✓'); }));
    };
    el.addEventListener('timeupdate', () => save());
    el.addEventListener('pause', () => save());
    el.addEventListener('ended', () => save(true));
    document.querySelectorAll('[data-at]').forEach(b => b.addEventListener('click', () => { el.currentTime = Number(b.dataset.at); el.play(); }));
    $('mark').addEventListener('click', e => act('mark', e.target, async () => { const r = await api(`/api/student/videos/${encodeURIComponent(v.id)}`, { seconds: Math.floor(el.currentTime || 0), done: true }); v.progress = r.progress; e.target.textContent = 'Watched ✓'; }, 'Marked as watched.'));
    $('close').addEventListener('click', closeDialog);
  }
  function closeDialog() { const el = $('player'); if (el) { el.pause(); } $('overlay').hidden = true; $('dialog').innerHTML = ''; render(); }
  $('overlay').addEventListener('click', e => { if (e.target === $('overlay')) closeDialog(); });
  addEventListener('keydown', e => { if (e.key === 'Escape' && !$('overlay').hidden) closeDialog(); });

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
      ta.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); form.requestSubmit(); } });
      ta.addEventListener('input', () => { ta.style.height = 'auto'; ta.style.height = `${Math.min(140, ta.scrollHeight)}px`; });
      form.addEventListener('submit', e => {
        e.preventDefault();
        const message = ta.value.trim(); if (!message) return;
        const btn = form.querySelector('button');
        box.insertAdjacentHTML('beforeend', `<div class="msg me">${esc(message)}</div><div class="msg rodo typing">Rodo is writing…</div>`); box.scrollTop = box.scrollHeight;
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
    today() {
      document.querySelectorAll('[data-clock]').forEach(b => b.addEventListener('click', () => act(`clock`, b, async () => {
        const r = await api('/api/student/clock', { action: b.dataset.clock }); D.today = { ...D.today, ...r.today }; render();
      }, { in: 'Clocked in. Now your standup with Rodo.', lunch_out: 'Enjoy your lunch. Back in an hour.', lunch_in: 'Welcome back.', out: 'Clocked out. See you tomorrow!' }[b.dataset.clock])));
      wireChat('standup'); wireChat('eod'); wireTasks();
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
    onboarding() { document.querySelectorAll('[data-video]').forEach(b => b.addEventListener('click', () => openVideo(b.dataset.video))); },
    reading() {
      document.querySelectorAll('[data-reading]').forEach(b => b.addEventListener('click', () => act(`reading-${b.dataset.reading}`, b, async () => {
        const r = await api(`/api/student/readings/${encodeURIComponent(b.dataset.reading)}`); readingOpen = r.reading; render(); scrollTo(0, 0);
      })));
      ['reading-back', 'reading-back-2'].forEach(id => $(id)?.addEventListener('click', () => { readingOpen = null; render(); scrollTo(0, 0); }));
    },
    log() {
      $('log-form').addEventListener('submit', e => {
        e.preventDefault();
        const body = Object.fromEntries(new FormData(e.target));
        act('log', e.submitter, async () => { const r = await api('/api/student/logs', body); D.logs.unshift(r.entry); render(); }, 'Saved. Thank you!');
      });
    },
    profile() {
      $('profile').addEventListener('submit', e => {
        e.preventDefault();
        act('profile', e.submitter, async () => {
          const r = await api('/api/student/profile', { name: $('p-name').value, join_date: $('p-join').value, end_date: $('p-end').value, start_time: $('p-start').value, end_time: $('p-finish').value });
          D.student = r.student; await reload();
        }, 'Saved.');
      });
      $('logout').addEventListener('click', e => act('logout', e.target, async () => { await api('/api/student/logout', {}); D = null; showLogin('You are signed out.'); }));
    },
  };

  /* ---------- start ---------- */
  async function boot() {
    const token = new URLSearchParams(location.search).get('invite');
    if (token) return showSetup(token);
    try { await reload(); $('auth').hidden = true; $('app').hidden = false; }
    catch (e) { if (e.status === 401) return showLogin(); if (e.body?.code === 'desktop_only') { $('gate').hidden = false; return; } showLogin(e.message); }
  }
  boot();
})();
