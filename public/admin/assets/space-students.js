/* Admin space: Students (the students programme, students.baselattice.com).
   Enter an email, choose the area (QA, Content or Tech) and press Invite: the student gets an email
   with a single-use link (shown here to copy as well). Below: every student and where they are
   today (clocked in, standup, end-of-day note by 4:30), their tasks, onboarding videos and log.
   Open a student to change their area, dates, hours and tasks, set the status of their bugs, reels
   or notes, read each day's standup and note, resend the invite or end access.
   The free course (24 Dec 2026, Paid marketing): choose the course as the area and only the email
   goes (no first day or pay). Its learners show their first chat with Rodo and its summary, their
   tests (every try, Rodo's marks, a form to mark a written answer or change Rodo's mark, the trainer's
   key), their assignments (every version, the same marking) and the certificate.
   Server: /api/admin/students in server/admin-students.js. */
(() => {
  const S = { data: null, error: null, loading: false, q: '', show: 'current', last: null };
  const hm = m => `${Math.floor((m || 0) / 60)}h ${String((m || 0) % 60).padStart(2, '0')}m`;
  const timeOf = (iso, tz) => iso ? new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(iso)) : '—';
  const dateOf = d => d ? new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${d}T12:00:00Z`)) : '';
  const STATUS = { invited: 'Invited', active: 'Active', ended: 'Ended' };

  async function load(c) {
    S.loading = true;
    try { S.data = await c.api('/api/admin/students'); S.error = null; }
    catch (e) { S.error = e.message; }
    S.loading = false; if (['students', 'home'].includes(c.tab())) c.render();
  }
  const shown = () => {
    const q = S.q.toLowerCase();
    return (S.data?.students || []).filter(s => (S.show === 'all' || (S.show === 'current' ? s.status !== 'ended' : s.status === S.show))
      && (!q || [s.name, s.email, s.track_label].join(' ').toLowerCase().includes(q)));
  };
  // courses: false for an intern's area (an intern cannot be moved onto the free course).
  const trackOpts = (c, cur, { courses = true } = {}) => Object.values(S.data.tracks).filter(t => courses || !t.course).map(t => `<option value="${t.key}"${cur === t.key ? ' selected' : ''}>${c.esc(t.course ? `${t.label} · free course` : t.name)}</option>`).join('');

  /* ---------- a learner on the free course ---------- */
  const mmss = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
  // One try: the 5 answers against the key, the written answer with Rodo's notes, and the marking form.
  function attemptHtml(c, qz, a, k) {
    const w = a.written, id = `${qz.id}-${a.n}`;
    const mcq = a.answers.map((ch, i) => {
      const m = k?.mcq?.[i], right = !!m && ch === m.answer;
      return `<li>${right ? '✓' : '✗'} ${c.esc(m?.q || `Question ${i + 1}`).replace(/\n/g, '<br>')}<br><span class="sub">Chose: ${c.esc(m?.choices?.[ch] ?? ch)}${right || !m ? '' : ` · right: ${c.esc(m.choices[m.answer])}`}</span></li>`;
    }).join('');
    const crit = (w.criteria || []).map((x, i) => `<li>${x.met ? '✓' : '✗'} ${c.esc(k?.written?.criteria?.[i] || `Point ${i + 1}`)}${x.note ? `<br><span class="sub">BaseLattice: ${c.esc(x.note)}</span>` : ''}</li>`).join('');
    const marks = w.status === 'marked' ? `${w.marks}/5 by ${w.by === 'team' ? 'the team' : 'BaseLattice'}` : w.status === 'pending' ? 'waiting: BaseLattice could not mark it' : 'not marked (too few questions right to pass)';
    return `<section class="cl-box"><div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap"><b>Try ${a.n} · ${a.total ?? '…'}/10${a.passed ? ' · passed' : ''}</b><span class="sub">${c.esc(c.when(a.at))}</span></div>
      <p class="sub">Questions ${a.mcq_marks}/5 · written ${c.esc(marks)}</p>
      <details><summary class="sub">The 5 questions</summary><ul>${mcq}</ul></details>
      <p><b class="sub" style="display:block;font-weight:500">Written answer</b>${c.esc(w.text).replace(/\n/g, '<br>')}</p>
      ${crit ? `<ul>${crit}</ul>` : ''}${w.feedback ? `<p class="sub">BaseLattice’s feedback: ${c.esc(w.feedback)}</p>` : ''}${w.team_note ? `<p class="sub">Your note: ${c.esc(w.team_note)}</p>` : ''}
      ${w.status === 'skipped' ? '' : `<form class="formrow" data-st-quiz="${c.esc(qz.id)}" data-n="${a.n}"><div class="field"><label for="stq-m-${c.esc(id)}">Written marks (0 to 5)</label><input id="stq-m-${c.esc(id)}" name="marks" type="number" min="0" max="5" step="1" inputmode="numeric" required value="${w.marks ?? ''}" style="width:96px"></div>
        <div class="field" style="flex:1"><label for="stq-n-${c.esc(id)}">Note to the learner (optional)</label><input id="stq-n-${c.esc(id)}" name="note" maxlength="1000" value="${c.esc(w.team_note || '')}"></div><button class="btn sm" type="submit">${w.status === 'pending' ? 'Mark it' : 'Change the mark'}</button></form>`}</section>`;
  }
  // The trainer's key: the right answers, the 5 points of the written answer and a model answer.
  const keyHtml = (c, k) => `<details><summary class="sub">The trainer’s key</summary>
    <ol>${k.mcq.map(m => `<li>${c.esc(m.q).replace(/\n/g, '<br>')}<br><span class="sub">Right: ${c.esc(m.choices[m.answer])}</span></li>`).join('')}</ol>
    <p><b>Written task.</b> ${c.esc(k.written.q).replace(/\n/g, '<br>')}</p><p class="sub">One mark for each point:</p><ol>${k.written.criteria.map(x => `<li>${c.esc(x)}</li>`).join('')}</ol>
    ${k.trainer_answer ? `<p class="sub"><b>A model answer:</b> ${c.esc(k.trainer_answer)}</p>` : ''}</details>`;
  // What they asked Rodo about a test's questions ("Explain this question" in the portal, students-quizzes.js helpQuiz).
  function quizHelpHtml(c, H) {
    const name = k => (k === 'w' ? 'The written task' : `Question ${Number(k) + 1}`);
    const opened = Object.entries(H?.opened || {}).sort(([a], [b]) => a.localeCompare(b)).map(([k, n]) => `${name(k)} ${n}×`);
    if (!opened.length && !H?.asks?.length) return '';
    return `<section class="cl-box"><p><b>Asked BaseLattice to explain</b></p><p class="sub">Opened: ${c.esc(opened.join(' · ') || 'none')}. BaseLattice explains a question, never its answer.</p>
      ${H.asks.length ? `<ul>${H.asks.slice().reverse().map(a => `<li><b>${c.esc(name(a.q))}</b> <span class="sub">· ${c.esc(c.when(a.at))}</span><br>“${c.esc(a.ask)}”<br><span class="sub">BaseLattice: ${c.esc(a.answer).replace(/\n/g, '<br>')}</span></li>`).join('')}</ul>` : ''}</section>`;
  }
  // One version of an assignment: the work, Rodo's marks on each part against the key, and the marking form (0 to 10).
  function workHtml(c, wk, a, k) {
    const id = `${wk.id}-${a.n}`;
    const crit = (a.criteria || []).map((x, i) => `<li>${x.marks}/2 ${c.esc(k?.criteria?.[i] || `Part ${i + 1}`)}${x.note ? `<br><span class="sub">BaseLattice: ${c.esc(x.note)}</span>` : ''}</li>`).join('');
    const marks = a.status === 'marked' ? `${a.marks}/10 by ${a.by === 'team' ? 'the team' : 'BaseLattice'}${a.marks >= 8 ? ' · done' : ''}` : 'waiting: BaseLattice could not mark it';
    return `<section class="cl-box"><div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap"><b>Version ${a.n} · ${c.esc(marks)}</b><span class="sub">${c.esc(c.when(a.at))}</span></div>
      <p>${c.esc(a.text).replace(/\n/g, '<br>')}</p>
      ${crit ? `<ul>${crit}</ul>` : ''}${a.feedback ? `<p class="sub">BaseLattice’s feedback: ${c.esc(a.feedback)}</p>` : ''}${a.team_note ? `<p class="sub">Your note: ${c.esc(a.team_note)}</p>` : ''}
      <form class="formrow" data-st-work="${c.esc(wk.id)}" data-n="${a.n}"><div class="field"><label for="stw-m-${c.esc(id)}">Marks (0 to 10)</label><input id="stw-m-${c.esc(id)}" name="marks" type="number" min="0" max="10" step="1" inputmode="numeric" required value="${a.marks ?? ''}" style="width:96px"></div>
        <div class="field" style="flex:1"><label for="stw-n-${c.esc(id)}">Note to the learner (optional)</label><input id="stw-n-${c.esc(id)}" name="note" maxlength="1000" value="${c.esc(a.team_note || '')}"></div><button class="btn sm" type="submit">${a.status === 'pending' ? 'Mark it' : 'Change the mark'}</button></form></section>`;
  }
  // The trainer's key of an assignment: its 5 parts (2 marks each) and a model answer.
  const workKeyHtml = (c, k) => `<details><summary class="sub">The trainer’s key</summary>
    <p class="sub">Two marks for each part:</p><ol>${k.criteria.map(x => `<li>${c.esc(x)}</li>`).join('')}</ol>
    ${k.model ? `<p class="sub"><b>${c.esc(k.model)}</b></p>` : ''}</details>`;
  // The first chat with Rodo (24 Dec 2026): Rodo's summary for planning the training, then every message.
  const AREA = { terms: 'Business terms', requests: 'Understanding requests', questions: 'Asking the right questions', access: 'Access to tools', data: 'Data', maths: 'Maths and percentages', reports: 'Making reports', tools: 'Using the tools', presenting: 'Explaining the numbers', time: 'Time and deadlines', communication: 'Communication', confidence: 'Confidence', english: 'English', other: 'Other' };
  function interviewHtml(c, I, s) {
    if (!I) return '';
    const S = I.summary, list = xs => (xs.length ? `<ul>${xs.map(x => `<li>${x}</li>`).join('')}</ul>` : '<p class="sub">—</p>');
    const state = I.status === 'done' ? `Done ${c.when(I.done_at)} · ${I.answers} answers` : I.status === 'open' ? `In progress · ${I.answers} answers so far` : I.required ? 'Not started: video 1 waits for it' : 'Not started';
    const block = (label, v) => `<p class="sub" style="margin:10px 0 2px">${c.esc(label)}</p><p style="margin:0">${c.esc(v || '—')}</p>`;
    const sum = S ? `<section class="cl-box"><p><b>${c.esc(S.headline)}</b></p>${block('Work', S.work)}${block('Tools and access', S.tools)}${block('What the business asks for', S.requests)}
        <p class="sub" style="margin:10px 0 2px">Where they struggle</p>${list(S.struggles.map(x => `<b>${c.esc(AREA[x.area] || x.area)}:</b> ${c.esc(x.what)}${x.quote ? `<br><span class="sub">“${c.esc(x.quote)}”</span>` : ''}`))}
        <p class="sub" style="margin:10px 0 2px">Strengths</p>${list(S.strengths.map(x => c.esc(x)))}
        <p class="sub" style="margin:10px 0 2px">Train first</p>${list(S.focus.map(x => `<b>${c.esc(x.what)}</b>${x.videos.length ? ` · video${x.videos.length > 1 ? 's' : ''} ${x.videos.join(', ')}` : ''}<br><span class="sub">${c.esc(x.why)}</span>`))}
        ${block('Goal for the next 30 days', S.goal)}${block('Time each day', S.time)}${S.care ? block('Handle with care', S.care) : ''}
        <p class="sub" style="margin-top:10px">Written by BaseLattice from the chat ${c.esc(c.when(S.written_at))}. Check it against the chat below.</p></section>`
      : I.status === 'done' ? `<p class="sub">${I.summary_status === 'failed' ? 'BaseLattice could not write the summary (the AI was not available).' : 'BaseLattice has not written the summary yet.'}</p>` : '';
    const msgs = I.messages.map(m => `<p><b>${m.role === 'user' ? c.esc(s.name || 'Learner') : 'BaseLattice'}:</b> ${c.esc(m.content).replace(/\n/g, '<br>')}${m.set ? ' <span class="sub">(a set question: BaseLattice’s AI was not answering)</span>' : ''}</p>`).join('');
    return `<h3 class="pil-sh" style="margin-top:18px">First chat with BaseLattice</h3>
      <p class="sub">${c.esc(state)}. Before video 1, BaseLattice asks about their work, tools, requests, a hard task, feedback, weak points, strengths, time and goal. They were told that you read it.</p>
      ${sum}${I.status === 'done' ? `<p class="adm-actions"><button class="btn sm" type="button" id="st-iv-sum">${S ? 'Write the summary again' : 'Write the summary'}</button> <span class="sub">One AI call.</span></p>` : ''}
      ${I.messages.length ? `<details class="adm-detail"${S ? '' : ' open'}><summary>The whole chat (${I.messages.length} messages)</summary>${msgs}</details>` : ''}`;
  }
  // Today at work (25 Dec 2026): each day the learner tells Rodo the tasks they got at work. First every
  // idea for a training video, then each day: Rodo's summary (tasks, where it was hard), then the chat.
  const KIND = { report: 'Report', analysis: 'Analysis', campaign: 'Campaign', content: 'Content', data: 'Data', meeting: 'Meeting', access: 'Access', other: 'Other' };
  const TSTATE = { new: 'new', doing: 'doing', done: 'done', stuck: 'stuck' };
  function workdaysHtml(c, W, s) {
    if (!W) return '';
    const who = c.esc(s.name || 'Learner'), list = xs => (xs.length ? `<ul>${xs.map(x => `<li>${x}</li>`).join('')}</ul>` : '<p class="sub">—</p>');
    const task = t => `<b>${c.esc(t.title)}</b> · ${c.esc(KIND[t.kind] || t.kind)} · ${c.esc(TSTATE[t.status] || t.status)}${t.from ? ` · from ${c.esc(t.from)}` : ''}${t.due ? ` · due ${c.esc(t.due)}` : ''}${t.hard ? `<br><span class="sub">Hard: ${c.esc(t.hard)}</span>` : ''}${t.help ? `<br><span class="sub">BaseLattice: ${c.esc(t.help)}${t.videos?.length ? ` (video${t.videos.length > 1 ? 's' : ''} ${t.videos.join(', ')})` : ''}</span>` : ''}`;
    const day = d => {
      const S = d.summary, state = `${d.status === 'done' ? 'done' : d.date === W.today ? 'going on' : 'left open'} · ${d.answers} message${d.answers === 1 ? '' : 's'} · ${d.tasks.length} task${d.tasks.length === 1 ? '' : 's'}`;
      const sum = S ? `<section class="cl-box"><p><b>${c.esc(S.headline)}</b></p>
          <p class="sub" style="margin:10px 0 2px">Tasks</p>${list(S.tasks.map(task))}
          ${S.struggles.length ? `<p class="sub" style="margin:10px 0 2px">Where it was hard</p>${list(S.struggles.map(x => `<b>${c.esc(AREA[x.area] || x.area)}:</b> ${c.esc(x.what)}${x.quote ? `<br><span class="sub">“${c.esc(x.quote)}”</span>` : ''}`))}` : ''}
          ${S.feedback?.length ? `<p class="sub" style="margin:10px 0 2px">Feedback they got</p>${list(S.feedback.map(x => `<b>${c.esc(x.from || 'Someone')}:</b> ${c.esc(x.said)}${x.expected ? `<br><span class="sub">Expected: ${c.esc(x.expected)}</span>` : ''}${x.change ? `<br><span class="sub">To change: ${c.esc(x.change)}</span>` : ''}${x.next ? `<br><span class="sub">Next: ${c.esc(x.next)}</span>` : ''}`))}` : ''}
          ${S.progress?.length ? `<p class="sub" style="margin:10px 0 2px">Progress</p>${list(S.progress.map(x => c.esc(x)))}` : ''}
          ${S.video_ideas.length ? `<p class="sub" style="margin:10px 0 2px">Ideas for training videos</p>${list(S.video_ideas.map(x => `<b>${c.esc(x.title)}</b><br><span class="sub">${c.esc(x.why)}${x.task ? ` · from “${c.esc(x.task)}”` : ''}</span>`))}` : ''}
          ${S.mood ? `<p class="sub" style="margin:10px 0 2px">How they seemed</p><p style="margin:0">${c.esc(S.mood)}</p>` : ''}${S.care ? `<p class="sub" style="margin:10px 0 2px">Handle with care</p><p style="margin:0">${c.esc(S.care)}</p>` : ''}
          <p class="sub" style="margin-top:10px">Written by BaseLattice from the chat ${c.esc(c.when(S.written_at))}${d.summary_stale ? ', before their last messages' : ''}. Check it against the chat.</p></section>`
        : `${d.tasks.length ? `<p class="sub" style="margin:10px 0 2px">Tasks so far</p>${list(d.tasks.map(task))}` : ''}<p class="sub">${d.summary_status === 'failed' ? 'BaseLattice could not write the summary (the AI was not available).' : 'No summary yet: it is written when the day is done.'}</p>`;
      const msgs = d.messages.map(m => `<p><b>${m.role === 'user' ? who : 'BaseLattice'}:</b> ${c.esc(m.content).replace(/\n/g, '<br>')}${m.set ? ' <span class="sub">(a set reply: BaseLattice’s AI was not answering)</span>' : ''}</p>`).join('');
      return `<details class="adm-detail"${d === W.days[0] ? ' open' : ''}><summary>Day ${d.day} · ${c.esc(dateOf(d.date))} · ${c.esc(state)}</summary>${sum}
        <p class="adm-actions"><button class="btn sm" type="button" data-st-wd-sum="${c.esc(d.date)}">${S ? 'Write the summary again' : 'Write the summary'}</button> <span class="sub">One AI call.</span></p>
        <details class="adm-detail"><summary>The whole chat (${d.messages.length} messages)</summary>${msgs}</details></details>`;
    };
    const ideas = W.ideas.length ? `<section class="cl-box"><p><b>Ideas for training videos, from their real tasks</b></p>${list(W.ideas.map(x => `<b>${c.esc(x.title)}</b> <span class="sub">· day ${x.day}</span><br><span class="sub">${c.esc(x.why)}${x.task ? ` · from “${c.esc(x.task)}”` : ''}</span>`))}</section>` : '';
    return `<h3 class="pil-sh" style="margin-top:18px">Today at work</h3>
      <p class="sub">Day ${W.day} of ${W.of} (from ${c.esc(dateOf(W.month_from))}, ${c.esc(W.zone)} time${W.zone_set ? '' : ': not sent by their browser yet'}). Each day they tell BaseLattice the tasks they got at work and BaseLattice helps with each one; they were told that you read it. ${W.days.length} day${W.days.length === 1 ? '' : 's'} so far. Reminder email ${W.remind ? `on, at ${c.esc(W.remind_at)} on working days` : 'off (they turned it off)'}${W.reminded ? `, last sent for ${c.esc(dateOf(W.reminded))}` : ''}.</p>
      ${ideas}${W.days.map(day).join('') || '<p class="sub">Nothing yet.</p>'}`;
  }
  /* The learner's plan with Rodo (students-coach.js): one list of their work tasks across the days (now,
     this week, next week, the manager's questions), kept by Rodo from the chat by task number. A plan the team
     makes turns Rodo into their workplace coach; "Save, and ask them…" has Rodo go through it with them first
     (the tasks now, the week's tasks, the manager's questions, what they want help with) when they next open
     the portal. People, about their work and the notes are for Rodo only: the learner never sees them. */
  const PLACE = { now: 'Now', this_week: 'This week', next_week: 'Next week', asked: 'Question asked' };
  const PSTATE = { new: 'New', doing: 'Doing', done: 'Done', stuck: 'Stuck', dropped: 'Dropped' };
  function planHtml(c, W) {
    const P = W?.plan;
    if (!P) return '';
    const state = P.review === 'pending' ? `Waiting: BaseLattice goes through it with them the next time they open the portal (asked ${c.when(P.review_asked_at)}).`
      : P.review === 'open' ? `BaseLattice is going through it with them (since ${dateOf(P.review_date)}).`
        : P.review === 'done' ? `Gone through with them ${c.when(P.reviewed_at)}.` : P.made_at ? `Made ${c.when(P.made_at)}; not gone through with them.` : 'Not made yet: BaseLattice keeps their tasks from the chat.';
    const opt = (map, v) => Object.entries(map).map(([k, l]) => `<option value="${k}"${k === v ? ' selected' : ''}>${l}</option>`).join('');
    const row = (t = {}) => `<div class="st-plan-row${t.status === 'dropped' ? ' off' : ''}" data-plan-task="${t.n || 0}" data-kind="${c.esc(t.kind || 'other')}">
        <span class="st-plan-n">${t.n || '+'}</span>
        <select name="place" aria-label="Where">${opt(PLACE, t.place || 'now')}</select>
        <input name="title" maxlength="160" placeholder="Task" aria-label="Task" value="${c.esc(t.title || '')}">
        <input name="from" maxlength="80" placeholder="From (who asks)" aria-label="From" value="${c.esc(t.from || '')}">
        <input name="due" maxlength="60" placeholder="When" aria-label="When" value="${c.esc(t.due || '')}">
        <select name="status" aria-label="Status">${opt(PSTATE, t.status || 'new')}</select>
        <span class="sub">${t.help === 'yes' ? 'wants help' : t.help === 'no' ? 'clear' : ''}${t.by === 'rodo' ? `${t.help ? ' · ' : ''}by BaseLattice` : ''}</span></div>`;
    const people = (P.people || []).map(p => `${p.name}${p.role ? `: ${p.role}` : ''}`).join('\n');
    return `<h3 class="pil-sh" style="margin-top:18px">Plan with BaseLattice</h3>
      <p class="sub">${c.esc(state)} One list of their work tasks across the days: the tasks now, this week, next week, and the questions their manager asks (each one a task). BaseLattice keeps it from the chat, by task number; they see it on Today at work, each task with “Help me understand”. A plan you make turns BaseLattice into their workplace coach.</p>
      <form id="st-plan" class="st-plan">
        <div class="field"><label for="st-p-people">The people they work with (one per line, “Name: role”; BaseLattice finds the team lead and the manager by their role)</label><textarea id="st-p-people" name="people" rows="3" maxlength="2000">${c.esc(people)}</textarea></div>
        <div class="field"><label for="st-p-about">About their work (for BaseLattice; they don’t see it)</label><textarea id="st-p-about" name="about" rows="4" maxlength="3000">${c.esc(P.about)}</textarea></div>
        <div class="field"><label for="st-p-notes">Notes for BaseLattice only (never shown to them; BaseLattice never quotes them)</label><textarea id="st-p-notes" name="notes" rows="3" maxlength="3000">${c.esc(P.notes)}</textarea></div>
        <p class="sub" style="margin:12px 0 6px">Tasks (this week starts ${c.esc(dateOf(P.this_week))}, next week ${c.esc(dateOf(P.next_week))}; a task left empty is removed)</p>
        <div class="st-plan-tasks">${P.tasks.map(row).join('')}${[0, 1, 2].map(() => row()).join('')}</div>
        <p class="adm-actions"><button class="btn sm ghost" type="submit" value="save">Save the plan</button> <button class="btn sm" type="submit" value="review">Save, and ask them to go through it with BaseLattice</button></p>
      </form>`;
  }
  function courseDetailHtml(c, r) {
    const s = r.student, tr = r.tracks[s.track], K = r.quiz_key || {}, WK = r.assignment_key || {}, done = s.course_completion;
    const how = (p, secs) => p?.watched == null ? '' : [` · played ${mmss(p.watched)} of ${mmss(secs)}`, p.skips ? `${p.skips} skip${p.skips === 1 ? '' : 's'} stopped` : '', p.away ? `left the tab ${p.away}×` : ''].filter(Boolean).join(' · ');
    const tests = r.quizzes.map(qz => {
      const v = r.videos.find(x => x.id === qz.id), p = v?.progress, n = qz.attempts.length;
      const pend = qz.attempts.some(a => a.written.status === 'pending');
      const state = qz.passed_at ? `✓ passed · best ${qz.best}/10` : n ? `${n} ${n === 1 ? 'try' : 'tries'} · best ${qz.best ?? '—'}/10` : p?.done_at ? 'watched · no test yet' : p?.furthest || p?.seconds ? `reached ${Math.round((p.furthest ?? p.seconds) / v.seconds * 100)}%` : 'not started';
      return `<details class="adm-detail"${pend ? ' open' : ''}><summary>${c.esc(qz.title)} · ${c.esc(state)}${pend ? ' · <b>to mark</b>' : ''}</summary>
        <p class="sub">${p?.done_at ? `Watched ${c.esc(c.when(p.done_at))}` : 'Not watched to the end yet'}${c.esc(how(p, v?.seconds || 0))}</p>
        ${qz.attempts.slice().reverse().map(a => attemptHtml(c, qz, a, K[qz.id])).join('') || '<p class="sub">No tries yet.</p>'}
        ${quizHelpHtml(c, qz.help)}
        ${K[qz.id] ? keyHtml(c, K[qz.id]) : ''}</details>`;
    }).join('');
    // The assignments: each with every version, newest first.
    const works = (r.assignments || []).map(wk => {
      const n = wk.attempts.length, pend = wk.attempts.some(a => a.status === 'pending'), open = r.quizzes.find(q => q.id === wk.after)?.passed_at;
      const state = wk.done_at ? `✓ done · best ${wk.best}/10` : n ? `${n} version${n === 1 ? '' : 's'} · best ${wk.best ?? '—'}/10` : open ? 'open · not sent yet' : 'opens after its video’s test';
      return `<details class="adm-detail"${pend ? ' open' : ''}><summary>${c.esc(wk.title)} · ${c.esc(state)}${pend ? ' · <b>to mark</b>' : ''}</summary>
        ${wk.attempts.slice().reverse().map(a => workHtml(c, wk, a, WK[wk.id])).join('') || '<p class="sub">Nothing sent yet.</p>'}
        ${WK[wk.id] ? workKeyHtml(c, WK[wk.id]) : ''}</details>`;
    }).join('');
    return `<div class="adm-dialog-head"><h2 id="dialog-title">${c.esc(s.name || s.email)}</h2><button class="btn sm ghost" id="close" type="button">Close</button></div>
      <p class="cl-chips"><span class="tag">${c.esc(STATUS[s.status] || s.status)}</span><span class="tag">${c.esc(tr.name)}</span><span class="tag">Free course</span><span class="tag">${c.esc(s.email)}</span></p>
      ${s.status !== 'invited' ? '<p class="adm-actions"><button class="btn sm" type="button" id="st-view">Open their portal</button> <span class="sub">See it exactly as they do, read only.</span></p>' : ''}
      <p class="sub">Invited ${c.esc(c.when(s.invited_at))}${s.setup_at ? ` · set up ${c.esc(c.when(s.setup_at))}` : ''}${s.last_seen_at ? ` · last seen ${c.esc(c.when(s.last_seen_at))}` : ''}${s.delivery ? ` · invite email ${s.delivery.sent ? 'sent' : `not sent (${c.esc(s.delivery.reason || 'email off')})`}` : ''}</p>
      <div class="stats">${c.stat('Tests passed', `${s.tests_passed}/${s.videos_total}`, s.tests_pending ? `${s.tests_pending} to mark` : '')}${c.stat('Videos watched', `${s.videos_done}/${s.videos_total}`)}${s.interview_first ? c.stat('First chat', s.interview_done_at ? 'Done' : 'Not yet', s.interview_done_at ? '' : 'video 1 waits') : ''}${s.assignments_total ? c.stat('Assignments done', `${s.assignments_done}/${s.assignments_total}`, s.assignments_pending ? `${s.assignments_pending} to mark` : '') : ''}${c.stat('Certificate', done ? 'Issued' : 'Not yet', done ? `average ${done.average}/10` : '')}</div>
      ${r.documents?.course ? `<p class="adm-actions"><a class="btn sm" href="${c.esc(r.documents.course)}" target="_blank" rel="noopener">Open the certificate</a> <span class="sub">${done ? `${c.esc(done.certificate_no)} · issued ${c.esc(c.when(done.issued_at))}${done.delivery ? ` · email ${done.delivery.sent ? 'sent' : 'not sent'}` : ''}` : ''}</span></p>` : ''}
      ${interviewHtml(c, r.interview, s)}
      ${planHtml(c, r.workdays)}
      ${workdaysHtml(c, r.workdays, s)}
      <h3 class="pil-sh" style="margin-top:18px">Tests</h3>
      <p class="sub">BaseLattice marks each written answer out of 5. You can mark one it could not, or change its mark; the learner sees your mark and note. The certificate goes by itself when every test is passed.</p>
      ${tests}
      ${works ? `<h3 class="pil-sh" style="margin-top:18px">Assignments</h3><p class="sub">Real work, marked by BaseLattice out of 10 (5 parts, 2 marks each); 8 marks it done. Each opens when the test on its video is passed. They are practice: the certificate does not wait for them. You can mark one BaseLattice could not, or change its mark.</p>${works}` : ''}
      <details class="adm-detail"><summary>Name and note</summary>
        <form id="st-edit"><div class="field"><label for="st-e-name">Name (as the certificate prints it)</label><input id="st-e-name" maxlength="80" value="${c.esc(s.name || '')}"></div>
          <div class="field"><label for="st-e-note">Private note (only admins see it)</label><textarea id="st-e-note" rows="2" maxlength="3000">${c.esc(s.admin_note || '')}</textarea></div>
          <button class="btn sm" type="submit">Save</button></form></details>
      <details class="adm-detail"><summary>Access</summary><p class="adm-actions">
        <button class="btn sm" type="button" id="st-resend">${s.status === 'active' ? 'Send a link to choose a new password' : 'Send a new invite link'}</button>
        ${s.status === 'active' ? '<button class="btn sm ghost" type="button" id="st-end">End access</button>' : ''}
        ${s.status === 'ended' && s.has_password ? '<button class="btn sm ghost" type="button" id="st-restore">Restore access</button>' : ''}</p>
        <p class="sub">Ending access signs the learner out everywhere; their videos, chat with BaseLattice, tests, assignments and certificate are kept.</p><div id="st-link"></div>
        <p class="adm-actions" style="margin-top:14px"><button class="btn sm adm-del" type="button" id="st-delete">Delete learner</button></p>
        <p class="sub">Deleting removes the learner and everything stored for them: videos, the chat with BaseLattice, tests, assignments and the certificate. It cannot be undone. You type their email to confirm.</p></details>`;
  }

  /* ---------- one student ---------- */
  function detailHtml(c, r) {
    if (r.student.course) return courseDetailHtml(c, r);
    const s = r.student, tz = r.time_zone, tr = r.tracks[s.track], L = tr.log;
    const block = (label, v) => `<p><b class="sub" style="display:block;font-weight:500">${c.esc(label)}</b>${v ? c.esc(v).replace(/\n/g, '<br>') : '<span class="sub">—</span>'}</p>`;
    const days = r.days.map(d => `<details class="adm-detail"><summary>${c.esc(dateOf(d.date))} · ${d.clock_in ? `${timeOf(d.clock_in, tz)}–${timeOf(d.clock_out, tz)}` : 'no clock-in'} · ${hm(d.worked_minutes)}${d.lunch_minutes ? ` · lunch ${d.lunch_minutes} min` : ''} · ${d.standup?.submitted_at ? 'standup ✓' : 'no standup'} · ${d.eod?.submitted_at ? `note ✓${d.eod.late ? ' (late)' : ''}` : 'no note'}</summary>
        <div class="adm-grid"><section class="cl-box"><h3>Standup</h3>${d.standup?.summary ? [['yesterday', 'Yesterday'], ['today', 'Today'], ['blockers', 'Blockers']].map(([k, l]) => block(l, d.standup.summary[k])).join('') : '<p class="sub">Not sent.</p>'}</section>
        <section class="cl-box"><h3>End-of-day note</h3>${d.eod?.summary ? [['did', 'What I did'], ['learned', 'What I learned'], ['blockers', 'Blockers'], ['tomorrow', 'Tomorrow']].map(([k, l]) => block(l, d.eod.summary[k])).join('') : '<p class="sub">Not sent.</p>'}</section></div>
        ${[d.standup, d.eod].some(x => x?.messages?.length > 1) ? `<details><summary class="sub">Chat with BaseLattice</summary>${['standup', 'eod'].filter(m => d[m]?.messages?.length).map(m => `<p class="pil-sh">${m === 'standup' ? 'Standup' : 'End of day'}</p>${d[m].messages.map(x => `<p><b>${x.role === 'user' ? c.esc(s.name || 'Student') : 'BaseLattice'}:</b> ${c.esc(x.content)}</p>`).join('')}`).join('')}</details>` : ''}</details>`).join('') || '<p class="sub">No days yet.</p>';
    const byDay = {};
    for (const t of r.tasks) (byDay[t.day] ||= []).push(t);
    const tasks = Object.keys(byDay).sort((a, b) => a - b).map(n => `<p class="pil-sh">Day ${n}${byDay[n][0].date ? ` · ${c.esc(dateOf(byDay[n][0].date))}` : ''}${Number(n) === s.programme_day ? ' · today' : ''}</p>
      <ul class="st-tasks">${byDay[n].map(t => `<li><span>${t.done_at ? '✓' : '○'}</span><span><b>${c.esc(t.title)}</b>${t.source === 'self' ? ' <span class="tag">added by student</span>' : ''}${t.detail ? `<br><span class="sub">${c.esc(t.detail)}</span>` : ''}</span><span><button class="linkbtn" type="button" data-st-task-edit="${c.esc(t.id)}">Edit</button> <button class="linkbtn" type="button" data-st-task-rm="${c.esc(t.id)}">Remove</button></span></li>`).join('')}</ul>`).join('') || '<p class="sub">No tasks.</p>';
    const logs = r.logs.map(e => {
      const f = e.fields || {}, [first, ...rest] = L.fields;
      return `<section class="cl-box"><div class="cl-card-top" style="display:flex;justify-content:space-between;gap:10px"><b>${c.esc(f[first.key])}</b><span class="sub">${c.esc(dateOf(e.date))}</span></div>
        ${rest.filter(x => f[x.key]).map(x => block(x.label, x.kind === 'choice' ? x.choices[f[x.key]] || f[x.key] : f[x.key])).join('')}
        ${(e.shots || []).length ? `<div class="st-shots">${e.shots.map(x => { const u = `/api/admin/students/${encodeURIComponent(s.id)}/logs/${encodeURIComponent(e.id)}/shots/${x.n}${x.at ? `?v=${encodeURIComponent(x.at)}` : ''}`; return `<a href="${u}" target="_blank" rel="noopener" title="Open screenshot ${x.n}"><img src="${u}" alt="Screenshot ${x.n}" loading="lazy"></a>`; }).join('')}</div>` : ''}
        <form class="formrow" data-st-log="${c.esc(e.id)}"><div class="field"><label for="stl-s-${c.esc(e.id)}">Status</label><select id="stl-s-${c.esc(e.id)}" name="status">${Object.entries(L.statuses).map(([k, l]) => `<option value="${k}"${e.status === k ? ' selected' : ''}>${c.esc(l)}</option>`).join('')}</select></div>
        <div class="field" style="flex:1"><label for="stl-n-${c.esc(e.id)}">Note to the student</label><input id="stl-n-${c.esc(e.id)}" name="admin_note" maxlength="2000" value="${c.esc(e.admin_note || '')}"></div><button class="btn sm" type="submit">Save</button></form></section>`;
    }).join('') || `<p class="sub">No ${c.esc(L.label.toLowerCase())} yet.</p>`;
    const VERDICT = { correct: 'understood', partly: 'partly understood, BaseLattice corrected', off: 'missed it, BaseLattice explained', thin: 'answer too short' };
    // How it was watched (from 20 Dec 2026): time really played, skips stopped, tab left, "Still with us?".
    const mmss = s => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
    const how = (p, secs) => p?.watched == null ? '' : [` · played ${mmss(p.watched)} of ${mmss(secs)}`, p.skips ? `${p.skips} skip${p.skips === 1 ? '' : 's'} stopped` : '', p.away ? `left the tab ${p.away}×` : '',
      p.asked ? (p.answered_ms != null ? `“still with us?” answered in ${Math.max(1, Math.round(p.answered_ms / 1000))} s` : '“still with us?” not answered yet') : ''].filter(Boolean).join(' · ');
    const vids = r.videos.map(v => `<li>${v.progress?.done_at ? '✓' : v.progress?.seconds ? '◐' : '○'} ${c.esc(v.title)} <span class="sub">${v.progress?.done_at ? `watched ${c.esc(c.when(v.progress.done_at).slice(0, 10))}` : v.progress?.furthest || v.progress?.seconds ? `reached ${Math.round((v.progress.furthest ?? v.progress.seconds) / v.seconds * 100)}%` : ''}${c.esc(how(v.progress, v.seconds))}${v.check?.done_at ? ` · BaseLattice check-in: ${c.esc(VERDICT[v.check.verdict] || 'done')}` : v.progress?.done_at ? ' · BaseLattice check-in not done' : ''}</span>
      ${v.check?.messages?.length > 1 ? `<details class="adm-detail"><summary>Check-in with BaseLattice</summary>${v.check.messages.map(m => `<p class="sub"><b>${m.role === 'user' ? 'Student' : 'BaseLattice'}:</b> ${c.esc(m.content)}</p>`).join('')}</details>` : ''}</li>`).join('');
    return `<div class="adm-dialog-head"><h2 id="dialog-title">${c.esc(s.name || s.email)}</h2><button class="btn sm ghost" id="close" type="button">Close</button></div>
      <p class="cl-chips"><span class="tag">${c.esc(STATUS[s.status] || s.status)}</span><span class="tag">${c.esc(tr.name)}</span>${s.programme_day ? `<span class="tag">Day ${s.programme_day} · week ${s.week}</span>` : ''}<span class="tag">${c.esc(s.email)}</span></p>
      ${s.status !== 'invited' ? '<p class="adm-actions"><button class="btn sm" type="button" id="st-view">Open their portal</button> <span class="sub">See it exactly as they do, read only.</span></p>' : ''}
      <p class="sub">Invited ${c.esc(c.when(s.invited_at))}${s.setup_at ? ` · set up ${c.esc(c.when(s.setup_at))}` : ''}${s.last_seen_at ? ` · last seen ${c.esc(c.when(s.last_seen_at))}` : ''}${s.delivery ? ` · invite email ${s.delivery.sent ? 'sent' : `not sent (${c.esc(s.delivery.reason || 'email off')})`}` : ''}</p>
      <div class="stats">${c.stat('Tasks done', `${s.tasks_done}/${s.tasks_due}`, `${s.tasks_total} planned`)}${c.stat('Videos', `${s.videos_done}/${s.videos_total}`)}${c.stat(L.label, c.int(s.logs_total), `${s.logs_new} new`)}${c.stat('Days logged', c.int(r.days.filter(d => d.clock_in).length))}</div>
      ${Object.values(s.intentions || {}).length ? `<section class="cl-box"><h3>Week intentions</h3>${Object.entries(s.intentions).map(([w, v]) => block(`Week ${w}`, v)).join('')}</section>` : ''}
      <details class="adm-detail" open><summary>Days · ${r.days.length}</summary>${days}</details>
      <details class="adm-detail"><summary>Tasks · ${r.tasks.length}</summary>${tasks}
        <form class="formrow" id="st-task-add"><div class="field"><label for="st-ta-day">Day</label><input id="st-ta-day" type="number" min="1" max="400" value="${Math.max(1, s.programme_day || 1)}" style="width:80px"></div>
        <div class="field" style="flex:1"><label for="st-ta-title">New task</label><input id="st-ta-title" maxlength="200" required></div>
        <div class="field" style="flex:1"><label for="st-ta-detail">Detail</label><input id="st-ta-detail" maxlength="2000"></div><button class="btn sm" type="submit">Add task</button></form></details>
      <details class="adm-detail"><summary>${c.esc(L.label)} · ${r.logs.length}</summary>${logs}</details>
      <details class="adm-detail"><summary>Onboarding videos · ${s.videos_done}/${s.videos_total}</summary><ul>${vids}</ul></details>
      ${payHtml(c, r)}
      ${stipendHtml(c, r)}
      ${askHtml(c, r)}
      <details class="adm-detail"><summary>Area, dates and hours</summary>
        <form id="st-edit"><div class="adm-grid">
          <div class="field"><label for="st-e-name">Name</label><input id="st-e-name" maxlength="80" value="${c.esc(s.name || '')}"></div>
          <div class="field"><label for="st-e-track">Area</label><select id="st-e-track">${trackOpts(c, s.track, { courses: false })}</select></div>
          <div class="field"><label for="st-e-join">First day (a Monday)</label><input id="st-e-join" type="date" value="${c.esc(s.join_date || '')}"></div></div>
          <p class="sub" style="margin:-4px 0 12px">${s.join_date ? `Runs ${c.esc(dateOf(s.join_date))} to ${c.esc(dateOf(s.end_date))}, ${c.esc(s.start_time || '10:00')} to ${c.esc(s.end_time || '17:00')} their time. ` : ''}The end date and hours follow from the first day: the week runs Monday to Friday, 10:00 to 17:00, with an hour for lunch at 1.</p>
          <div class="field"><label for="st-e-note">Private note (only admins see it)</label><textarea id="st-e-note" rows="2" maxlength="3000">${c.esc(s.admin_note || '')}</textarea></div>
          <button class="btn sm" type="submit">Save</button></form></details>
      <details class="adm-detail"><summary>Access</summary><p class="adm-actions">
        <button class="btn sm" type="button" id="st-resend">${s.status === 'active' ? 'Send a link to choose a new password' : 'Send a new invite link'}</button>
        ${s.status === 'active' ? '<button class="btn sm ghost" type="button" id="st-end">End access</button>' : ''}
        ${s.status === 'ended' && s.has_password ? '<button class="btn sm ghost" type="button" id="st-restore">Restore access</button>' : ''}</p>
        <p class="sub">Ending access signs the student out everywhere; their days, tasks and log are kept.</p><div id="st-link"></div>
        <p class="adm-actions" style="margin-top:14px"><button class="btn sm adm-del" type="button" id="st-delete">Delete student</button></p>
        <p class="sub">Deleting removes the student and everything stored for them: days, tasks, log and videos. It cannot be undone. You type their email to confirm.</p></details>`;
  }
  /* Country and hourly rate. Empty country = the area's rupee rate. */
  function payFields(c, countries = [], pay = null, id = 'p') {
    const cur = code => (countries.find(x => x.code === code) || {}).currency || '';
    return `<div class="field" style="flex:1.4"><label for="${id}-country">Country</label><select id="${id}-country" data-pay-country>
        <option value="">Area's rupee rate</option>${countries.map(x => `<option value="${c.esc(x.code)}"${pay?.country === x.code ? ' selected' : ''}>${c.esc(x.name)} (${c.esc(x.currency)})</option>`).join('')}</select></div>
      <div class="field" style="flex:1"><label for="${id}-rate">Hourly rate${pay?.country ? ` (${c.esc(cur(pay.country))})` : ''}</label><input id="${id}-rate" type="number" min="0.01" step="0.01" inputmode="decimal" value="${pay?.hourly_rate ?? ''}" placeholder="For example 25"${pay?.country ? '' : ' disabled'}></div>`;
  }
  // Keep the rate box in step with the country: no country, no rate; the label shows the currency.
  function wirePay(c, countries, id) {
    const sel = document.getElementById(`${id}-country`), rate = document.getElementById(`${id}-rate`);
    if (!sel) return () => ({});
    const sync = () => { const x = countries.find(k => k.code === sel.value); rate.disabled = !x; rate.required = !!x; if (!x) rate.value = ''; rate.labels[0].textContent = `Hourly rate${x ? ` (${x.currency})` : ''}`; };
    sel.addEventListener('change', sync); sync();
    return () => sel.value ? { country: sel.value, hourly_rate: Number(rate.value) } : { country: null, hourly_rate: null };
  }
  /* New student: one sheet with email, name, area, country and hourly rate. */
  function newStudentSheet(c, trigger) {
    const d = S.data;
    c.openDialog(`<form class="nc" id="ns-form">
      <div class="inv-head"><h2 id="dialog-title">New student</h2><button class="inv-x" id="close" type="button" aria-label="Close">×</button></div>
      <p class="nc-sub" id="ns-sub">They get an email now saying their account is ready. The welcome email with their link goes on their first Monday at 9:55 am, their time. The week is Monday to Friday, 10:00 to 17:00.</p>
      <label class="nc-f"><span>Email</span><input id="ns-email" type="email" required maxlength="254" placeholder="student@example.com" autocomplete="off"></label>
      <label class="nc-f"><span>Name</span><input id="ns-name" maxlength="80" placeholder="Optional" autocomplete="off"></label>
      <label class="nc-f" id="ns-join-f"><span>First day</span><select id="ns-join">${mondays().map(m => `<option value="${m}">${c.esc(dayName(m))} to ${c.esc(dayName(plusDays(m, 4)))}</option>`).join('')}</select></label>
      <label class="nc-f"><span>Area</span><select id="ns-track">${trackOpts(c, 'qa')}</select></label>
      <p class="sub" id="ns-purpose" style="margin:-4px 0 12px">${c.esc(d.tracks.qa.purpose)}</p>
      <div class="formrow ns-pay" id="ns-pay">${payFields(c, d.countries, null, 'ns')}</div>
      <button class="hm-btn nc-go" type="submit" id="ns-go">Invite student</button>
    </form>`, trigger);
    document.getElementById('ns-email').focus();
    const track = document.getElementById('ns-track'), intern = document.getElementById('ns-sub').textContent;
    const pay = wirePay(c, d.countries || [], 'ns');
    // The free course: only the email goes now. No first day, pay, letter, tasks or stipend.
    const isCourse = () => !!d.tracks[track.value].course;
    const sync = () => {
      const t = d.tracks[track.value], crs = isCourse();
      document.getElementById('ns-purpose').textContent = t.purpose;
      for (const k of ['ns-join-f', 'ns-pay']) document.getElementById(k).style.display = crs ? 'none' : '';
      if (crs) { const sel = document.getElementById('ns-country'); if (sel?.value) { sel.value = ''; sel.dispatchEvent(new Event('change')); } }
      document.getElementById('ns-sub').textContent = crs ? `A free course: they get an email now with their link. First a short chat with BaseLattice about their work (you read it here, with BaseLattice’s summary), then the ${t.videos} videos with a test after each one, and the assignments. No dates, letter, tasks or stipend. BaseLattice marks the tests and the assignments; the certificate goes by itself when every test is passed.` : intern;
      document.getElementById('ns-go').textContent = crs ? 'Send the course link' : 'Invite student';
    };
    track.addEventListener('change', sync); sync();
    document.getElementById('ns-form').addEventListener('submit', e => {
      e.preventDefault();
      const p = pay(), body = { email: document.getElementById('ns-email').value.trim(), name: document.getElementById('ns-name').value.trim(), track: track.value, ...(!isCourse() && { join_date: document.getElementById('ns-join').value, ...(p.country && p) }) };
      c.action('st-invite', e.target, async () => {
        const r = await c.api('/api/admin/students/invite', body);
        S.last = r;
        document.getElementById('dialog').innerHTML = `<div class="inv-head"><h2 id="dialog-title">Invite ready</h2><button class="inv-x" id="close" type="button" aria-label="Close">×</button></div>${linkBox(c, r)}`;
        document.getElementById('close').addEventListener('click', () => c.closeDialog());
        wireCopy(); load(c);
      }, () => S.last?.scheduled_for ? `Welcome email set for ${dayName(body.join_date)}, 9:55 am their time.` : S.last?.email?.sent ? `Invite sent to ${body.email}.` : 'Invite made. Copy the link.', 'Inviting…');
    });
  }
  /* Pay, the offer letter, and completing the internship (certificate, contribution report, thank-you email). */
  /* Stipend: earned, paid and still to pay; record a payment (the student gets the receipt by
     email and in the portal), and cancel one made by mistake (it is kept, marked cancelled). */
  function stipendHtml(c, r) {
    const st = r.stipend, s = r.student; if (!st) return '';
    const now = new Date(), today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const list = r.payments || [], methods = r.pay_methods || {};
    const late = st.due > 0 && st.pay_by && today > st.pay_by;
    const item = p => `<li class="sp-item${p.cancelled_at ? ' off' : ''}"><div><b>${c.esc(p.money.amount)}</b> <span class="sub">${c.esc(dateOf(p.paid_on))} · ${c.esc(p.method_label)}${p.reference ? ` · ${c.esc(p.reference)}` : ''} · ${c.esc(p.no)}</span>
        ${p.note ? `<br><span class="sub">${c.esc(p.note)}</span>` : ''}<br>
        ${p.cancelled_at ? `<span class="tag">Cancelled ${c.esc(c.when(p.cancelled_at))}${p.cancel_reason ? `: ${c.esc(p.cancel_reason)}` : ''}</span>` : p.received_at ? `<span class="tag ok">Received ✓ ${c.esc(c.when(p.received_at))}</span>` : '<span class="tag">Not yet confirmed by the student</span>'}
        <span class="sub">· receipt email ${p.delivery?.sent ? 'sent' : `not sent (${c.esc(p.delivery?.reason || 'email off')})`}</span></div>
      <div class="adm-actions"><a class="btn sm ghost" href="${c.esc(p.receipt)}" target="_blank" rel="noopener">Receipt</a>${p.cancelled_at ? '' : `<button class="btn sm ghost" type="button" data-st-pay-cancel="${c.esc(p.id)}">Cancel</button>`}</div></li>`;
    return `<details class="adm-detail"><summary>Stipend · ${c.esc(st.money.paid)} paid${st.due > 0 ? ` · ${c.esc(st.money.due)} to pay${st.pay_by ? ` by ${c.esc(dateOf(st.pay_by))}` : ''}` : ''}${late ? ' · late' : ''}</summary>
      <div class="stats">${c.stat('Hours clocked', hm(st.worked_minutes), `${st.money.hourly_rate} an hour`)}${c.stat('Earned', st.money.earned)}${c.stat('Paid', st.money.paid)}${c.stat('Still to pay', st.money.due, st.pay_by ? `by ${dateOf(st.pay_by)}` : '')}</div>
      ${late ? `<p class="sp-late">The letter promises payment by ${c.esc(dateOf(st.pay_by))}. ${c.esc(st.money.due)} is still to pay.</p>` : ''}
      ${s.has_password ? `<form id="st-paid"><div class="formrow">
        <div class="field"><label for="sp-amount">Amount (${c.esc(st.currency)})</label><input id="sp-amount" type="number" min="0.01" step="0.01" inputmode="decimal" required value="${st.due > 0 ? st.due : ''}" style="width:130px"></div>
        <div class="field"><label for="sp-on">Paid on</label><input id="sp-on" type="date" required max="${today}" value="${today}"></div>
        <div class="field"><label for="sp-method">How</label><select id="sp-method" required>${Object.entries(methods).map(([k, l]) => `<option value="${c.esc(k)}"${k === 'upi' ? ' selected' : ''}>${c.esc(l)}</option>`).join('')}</select></div>
        <div class="field" style="flex:1"><label for="sp-ref">Reference <span class="sub">(UPI or bank)</span></label><input id="sp-ref" maxlength="80"></div></div>
        <div class="field"><label for="sp-note">Note on the receipt <span class="sub">(optional)</span></label><input id="sp-note" maxlength="300"></div>
        <button class="btn sm" type="submit">Record payment and email the receipt</button></form>
        <p class="sub">Record a payment after you have sent the money. ${c.esc(s.name || 'The student')} gets an email with the receipt and confirms in the portal when it arrives. Paid by you personally; the receipt says BaseLattice is not yet registered.</p>` : '<p class="sub">Payments can be recorded once the student has set up their account.</p>'}
      ${list.length ? `<ul class="sp-list">${list.map(item).join('')}</ul>` : '<p class="sub">No payments yet.</p>'}</details>`;
  }
  /* Ask Rodo: the student's AI budget, what is spent, and each chat's first question. */
  function askHtml(c, r) {
    const A = r.ask; if (!A) return '';
    const usd = n => `$${Number(n).toFixed(2)}`;
    return `<details class="adm-detail"><summary>Ask BaseLattice · ${usd(A.spent_usd)} of ${usd(A.budget_usd)} used${A.open ? '' : ' · used up'}</summary>
      <p class="sub">The student's own questions to BaseLattice. Every answer's real cost counts against this budget; when it is used up, Ask BaseLattice stops (standups, notes and video check-ins go on).</p>
      <form class="formrow" id="st-ask"><div class="field"><label for="st-ask-usd">Budget (US$, 0 to ${A.max_usd})</label><input id="st-ask-usd" type="number" min="0" max="${A.max_usd}" step="0.5" inputmode="decimal" value="${A.budget_usd}" style="width:140px"></div><button class="btn sm" type="submit">Save budget</button></form>
      ${A.chats.length ? `<p class="sub" style="margin-top:12px">${A.chats.length} chat${A.chats.length === 1 ? '' : 's'} (first question only; the chats stay the student's):</p><ul>${A.chats.map(x => `<li>${c.esc(x.title)} <span class="sub">· ${x.questions} question${x.questions === 1 ? '' : 's'} · ${c.esc(c.when(x.updated_at))}</span></li>`).join('')}</ul>` : '<p class="sub">No questions yet.</p>'}</details>`;
  }
  function payHtml(c, r) {
    const s = r.student, p = r.pay, done = s.completion;
    const worked = p?.worked_minutes ?? r.days.reduce((n, d) => n + (d.clock_out ? d.worked_minutes || 0 : 0), 0);
    const country = s.pay ? (r.countries || []).find(x => x.code === s.pay.country) : null;
    const rows = p ? [['Rate', `${p.money.day_rate} for 8 hours · ${p.money.hourly_rate} an hour`], ['Daily hours', `${p.start_time}–${p.end_time}, less ${p.lunch_minutes} min lunch: ${p.daily_hours} h`],
      ['Working days', `${p.working_days} (${dateOf(p.join_date)} to ${dateOf(p.end_date)})`], ['Daily pay', p.money.daily_pay], ['Estimated total', p.money.estimated_total],
      ['Earned so far', `${p.money.earned_so_far || '—'} for ${hm(worked)} clocked`]] : [];
    const link = (href, l) => `<a class="btn sm ghost" href="${c.esc(href)}" target="_blank" rel="noopener">${c.esc(l)}</a>`;
    return `<details class="adm-detail"><summary>Pay and documents${done ? ' · certificate issued' : s.offer ? ' · offer sent' : ''}</summary>
      <form class="formrow" id="st-pay">
        ${payFields(c, r.countries, s.pay, 'st-p')}
        <button class="btn sm" type="submit">Save pay</button></form>
      <p class="sub">${country ? `Paid in ${c.esc(country.name)} (${c.esc(country.currency)}).` : `No country set: the ${c.esc(r.tracks[s.track].name)} rupee rate is used.`}${s.offer ? ' After a change, resend the offer below so the student gets the new letter.' : ' The offer letter uses this when the student finishes setting up.'}</p>
      ${p ? `<table class="adm-table"><tbody>${rows.map(([k, v]) => `<tr><th style="text-align:left;font-weight:500">${c.esc(k)}</th><td>${c.esc(v)}</td></tr>`).join('')}</tbody></table>` : '<p class="sub">The pay is worked out once the student sets their dates and hours.</p>'}
      <p class="sub">${s.offer ? `Offer letter sent ${c.esc(c.when(s.offer.issued_at))}${s.offer_delivery ? ` · email ${s.offer_delivery.sent ? 'sent' : `not sent (${c.esc(s.offer_delivery.reason || 'email off')})`}` : ''}.` : 'No offer letter yet. It is sent when the student finishes setting up.'}
        ${done ? ` Certificate ${c.esc(done.certificate_no)} issued ${c.esc(c.when(done.issued_at))}${done.delivery ? ` · email ${done.delivery.sent ? 'sent' : 'not sent'}` : ''}.` : ''}</p>
      <p class="adm-actions">${link(r.documents.offer, 'Offer letter')}${r.documents.certificate ? link(r.documents.certificate, 'Certificate') + link(r.documents.report, 'Contribution report') : ''}</p>
      ${s.has_password ? `<p class="adm-actions"><button class="btn sm ghost" type="button" id="st-offer">Work out the pay again and resend the offer</button>
        <button class="btn sm" type="button" id="st-complete">${done ? 'Write the report again and resend the certificate' : 'Complete the internship and send the certificate'}</button></p>
        <p class="sub">Completing: BaseLattice writes a contribution report from the student's standups, notes, tasks and log, the experience certificate is issued as ${c.esc(r.tracks[s.track].role || '')}, and a thank-you email links to both. Their portal access stays until you end it.</p>` : ''}
    </details>`;
  }
  /* The next Mondays a student can start on (today too, if today is a Monday). */
  const plusDays = (d, n) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const dayName = d => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
  function mondays() {
    const now = new Date(), today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
    const first = plusDays(today, (8 - new Date(`${today}T12:00:00Z`).getUTCDay()) % 7);
    return Array.from({ length: 8 }, (_, i) => plusDays(first, i * 7));
  }
  const linkBox = (c, r) => `<div class="cl-box"><p><b>${r.reset ? (r.email?.sent ? 'Password link sent. It works once, for one hour.' : 'Email is off here, so nothing was sent. Copy the link and send it yourself. It works once, for one hour.') : r.scheduled_for ? `Account email sent. The welcome email with this link goes on ${c.esc(dayName(r.student.join_date))} at 9:55 am, their time.` : r.email?.sent ? 'Invite email sent.' : 'Email is off here, so nothing was sent. Copy the link and send it yourself.'}</b></p>
    <div class="formrow"><input readonly value="${c.esc(r.link)}" id="st-link-input" style="flex:1"><button class="btn sm" type="button" id="st-copy">Copy link</button></div>
    <p class="sub">Works once, until ${c.esc(c.when(r.expires_at))}. It opens on a phone or a computer.</p></div>`;
  function wireCopy() {
    document.getElementById('st-copy')?.addEventListener('click', e => { const i = document.getElementById('st-link-input'); i.select(); navigator.clipboard?.writeText(i.value); e.target.textContent = 'Copied'; });
  }

  async function openStudent(c, id, trigger, keepOpen = []) {
    const r = await c.api(`/api/admin/students/${encodeURIComponent(id)}`);
    const url = `/api/admin/students/${encodeURIComponent(id)}`;
    c.openDialog(detailHtml(c, r), trigger);
    document.getElementById('dialog').querySelectorAll('details.adm-detail').forEach((d, i) => { if (keepOpen.includes(i)) d.open = true; });
    const opened = () => [...document.getElementById('dialog').querySelectorAll('details.adm-detail')].map((d, i) => d.open ? i : -1).filter(i => i >= 0);
    const again = async () => { const k = opened(); await load(c); await openStudent(c, id, trigger, k); };
    document.getElementById('close').addEventListener('click', () => c.closeDialog());
    document.getElementById('st-edit').addEventListener('submit', e => {
      e.preventDefault();
      const v = k => document.getElementById(`st-e-${k}`)?.value;
      // A course learner's page has only the name and the note.
      const body = { name: v('name'), admin_note: v('note'), ...(v('track') && { track: v('track') }), ...(v('join') && { join_date: v('join') }) };
      c.action(`st-edit-${id}`, e.target, async () => { await c.api(url, body); await again(); }, 'Saved.');
    });
    document.getElementById('st-task-add')?.addEventListener('submit', e => {
      e.preventDefault();
      c.action(`st-task-${id}`, e.target, async () => { await c.api(`${url}/tasks`, { day: Number(document.getElementById('st-ta-day').value), title: document.getElementById('st-ta-title').value, detail: document.getElementById('st-ta-detail').value }); await again(); }, 'Task added.');
    });
    document.querySelectorAll('[data-st-task-rm]').forEach(b => b.addEventListener('click', () => c.action(`st-trm-${b.dataset.stTaskRm}`, b, async () => { await c.api(`${url}/tasks/${b.dataset.stTaskRm}`, { remove: true }); await again(); }, 'Task removed.')));
    document.querySelectorAll('[data-st-task-edit]').forEach(b => b.addEventListener('click', () => {
      const t = r.tasks.find(x => x.id === b.dataset.stTaskEdit), li = b.closest('li');
      li.innerHTML = `<form class="formrow" style="grid-column:1/-1"><div class="field"><label>Day</label><input name="day" type="number" min="1" max="400" value="${t.day}" style="width:80px"></div><div class="field" style="flex:1"><label>Title</label><input name="title" maxlength="200" value="${c.esc(t.title)}" required></div><div class="field" style="flex:1"><label>Detail</label><input name="detail" maxlength="2000" value="${c.esc(t.detail || '')}"></div><button class="btn sm" type="submit">Save</button></form>`;
      li.querySelector('form').addEventListener('submit', e => { e.preventDefault(); const f = Object.fromEntries(new FormData(e.target)); c.action(`st-tedit-${t.id}`, e.target, async () => { await c.api(`${url}/tasks/${t.id}`, { ...f, day: Number(f.day) }); await again(); }, 'Task saved.'); });
    }));
    // The free course: Rodo writes the summary of the first chat (again).
    document.getElementById('st-iv-sum')?.addEventListener('click', e => c.action(`st-iv-${id}`, e.target, async () => { await c.api(`${url}/interview/summary`, {}); await again(); }, 'Summary written.', 'Writing…'));
    // The plan with Rodo: saved as the form shows it; with review, Rodo goes through it with them first.
    document.getElementById('st-plan')?.addEventListener('submit', e => {
      e.preventDefault();
      const f = e.target, review = e.submitter?.value === 'review', v = (r, k) => r.querySelector(`[name=${k}]`).value;
      const people = f.people.value.split('\n').map(l => l.trim()).filter(Boolean).map(l => { const i = l.indexOf(':'); return i < 0 ? { name: l, role: '' } : { name: l.slice(0, i).trim(), role: l.slice(i + 1).trim() }; });
      const tasks = [...f.querySelectorAll('[data-plan-task]')].map(r => ({ n: Number(r.dataset.planTask) || 0, kind: r.dataset.kind, place: v(r, 'place'), title: v(r, 'title').trim(), from: v(r, 'from'), due: v(r, 'due'), status: v(r, 'status') })).filter(t => t.title);
      c.action(`st-plan-${id}`, e.submitter || f, async () => { await c.api(`${url}/plan`, { people, about: f.about.value, notes: f.notes.value, tasks, review }); await again(); }, review ? 'Saved. BaseLattice goes through it with them the next time they open the portal.' : 'Plan saved.');
    });
    // Today at work: Rodo sums up a day (again).
    document.querySelectorAll('[data-st-wd-sum]').forEach(b => b.addEventListener('click', () => c.action(`st-wd-${id}-${b.dataset.stWdSum}`, b, async () => { await c.api(`${url}/workday/${encodeURIComponent(b.dataset.stWdSum)}/summary`, {}); await again(); }, 'Summary written.', 'Writing…')));
    // The free course: mark an assignment, or change Rodo's mark (0 to 10).
    document.querySelectorAll('[data-st-work]').forEach(f => f.addEventListener('submit', e => {
      e.preventDefault();
      const fd = new FormData(f), marks = Number(fd.get('marks'));
      c.action(`st-work-${f.dataset.stWork}-${f.dataset.n}`, f, async () => { await c.api(`${url}/work/${encodeURIComponent(f.dataset.stWork)}/${f.dataset.n}`, { marks, note: fd.get('note') }); await again(); }, 'Mark saved. The learner sees it.');
    }));
    // The free course: mark a written answer, or change Rodo's mark (0 to 5).
    document.querySelectorAll('[data-st-quiz]').forEach(f => f.addEventListener('submit', e => {
      e.preventDefault();
      const fd = new FormData(f), marks = Number(fd.get('marks'));
      c.action(`st-quiz-${f.dataset.stQuiz}-${f.dataset.n}`, f, async () => { await c.api(`${url}/quiz/${encodeURIComponent(f.dataset.stQuiz)}/${f.dataset.n}`, { marks, note: fd.get('note') }); await again(); }, 'Mark saved. The learner sees it.');
    }));
    document.querySelectorAll('[data-st-log]').forEach(f => f.addEventListener('submit', e => {
      e.preventDefault();
      c.action(`st-log-${f.dataset.stLog}`, f, async () => { await c.api(`${url}/logs/${f.dataset.stLog}`, Object.fromEntries(new FormData(f))); await again(); }, 'Saved.');
    }));
    // A new tab first (a tab opened after the wait would be blocked), then the 2-minute link.
    document.getElementById('st-view')?.addEventListener('click', e => {
      const tab = window.open('', '_blank');
      c.action(`st-view-${id}`, e.target, async () => {
        try { const res = await c.api(`${url}/view`, {}); if (tab) tab.location.href = res.url; else location.href = res.url; }
        catch (x) { tab?.close(); throw x; }
      }, 'Their portal is open in a new tab.', 'Opening…');
    });
    document.getElementById('st-resend')?.addEventListener('click', e => c.action(`st-resend-${id}`, e.target, async () => {
      const res = await c.api(`${url}/resend`, {}); document.getElementById('st-link').innerHTML = linkBox(c, res); wireCopy(); await load(c);
    }, '', 'Sending…'));
    document.getElementById('st-ask')?.addEventListener('submit', e => {
      e.preventDefault();
      c.action(`st-ask-${id}`, e.target, async () => { await c.api(url, { ask_budget_usd: Number(document.getElementById('st-ask-usd').value) }); await again(); }, 'Ask BaseLattice budget saved.');
    });
    document.getElementById('st-paid')?.addEventListener('submit', e => {
      e.preventDefault();
      const v = k => document.getElementById(`sp-${k}`).value;
      const body = { amount: Number(v('amount')), paid_on: v('on'), method: v('method'), reference: v('ref'), note: v('note') };
      const over = body.amount > r.stipend.due ? `\n\nThis is more than the ${r.stipend.money.due} still to pay for the hours clocked so far.` : '';
      if (!confirm(`Record ${body.amount} ${r.stipend.currency} paid to ${s(r)} on ${dateOf(body.paid_on)}? A receipt is emailed to ${r.student.email}.${over}`)) return;
      c.action(`st-paid-${id}`, e.target, async () => { await c.api(`${url}/payments`, body); await again(); }, 'Payment recorded. The receipt was sent.', 'Recording…');
    });
    document.querySelectorAll('[data-st-pay-cancel]').forEach(b => b.addEventListener('click', () => {
      const reason = prompt('Cancel this payment? It stays on record, marked cancelled, and stops counting as paid. The student sees it cancelled.\n\nWhy (shown on the receipt):');
      if (reason === null) return;
      c.action(`st-pay-cancel-${b.dataset.stPayCancel}`, b, async () => { await c.api(`${url}/payments/${b.dataset.stPayCancel}/cancel`, { reason }); await again(); }, 'Payment cancelled.');
    }));
    const payNow = wirePay(c, r.countries || [], 'st-p');
    document.getElementById('st-pay')?.addEventListener('submit', e => {
      e.preventDefault();
      c.action(`st-pay-${id}`, e.target, async () => { await c.api(url, payNow()); await again(); }, r.student.offer ? 'Pay saved. Resend the offer to send the new letter.' : 'Pay saved.');
    });
    document.getElementById('st-delete')?.addEventListener('click', e => deleteStudentFlow(c, id, s(r), r.student.email, e.target, () => c.closeDialog()));
    document.getElementById('st-offer')?.addEventListener('click', e => c.action(`st-offer-${id}`, e.target, async () => { await c.api(`${url}/offer`, {}); await again(); }, 'Offer letter sent again.'));
    document.getElementById('st-complete')?.addEventListener('click', e => {
      if (!confirm(`${r.student.completion ? 'Write the report again and resend' : 'Complete'} ${s(r)}’s internship? BaseLattice writes the contribution report and the certificate is emailed to ${r.student.email}.`)) return;
      c.action(`st-complete-${id}`, e.target, async () => { await c.api(`${url}/complete`, { again: !!r.student.completion }); await again(); }, 'Certificate issued and emailed.', 'BaseLattice is writing the report…');
    });
    document.getElementById('st-end')?.addEventListener('click', e => { if (!confirm(`End ${s(r)}’s access to the students portal?`)) return; c.action(`st-end-${id}`, e.target, async () => { await c.api(url, { status: 'ended' }); await again(); }, 'Access ended.'); });
    document.getElementById('st-restore')?.addEventListener('click', e => c.action(`st-restore-${id}`, e.target, async () => { await c.api(url, { status: 'active' }); await again(); }, 'Access restored.'));
  }
  const s = r => r.student.name || r.student.email;
  function deleteStudentFlow(c, id, name, email, trigger, after) {
    const typed = prompt(`Permanently delete ${name} and everything stored for them (days, tasks, log, videos). This cannot be undone.\n\nType their email (${email}) to delete:`);
    if (typed === null) return;
    if (typed.trim().toLowerCase() !== String(email).toLowerCase()) { alert('The email did not match. Nothing was deleted.'); return; }
    return c.action(`st-del-${id}`, trigger, async () => { await c.api(`/api/admin/students/${encodeURIComponent(id)}`, { confirm: typed.trim() }, 'DELETE'); after?.(); await load(c); }, `${name} deleted.`, 'Deleting…');
  }
  /* Cards: initials, name, area and where they are, the offer in burgundy (in the student's currency). */
  const fmt = (n, cur) => { try { return new Intl.NumberFormat('en', { style: 'currency', currency: cur || 'INR', maximumFractionDigits: 0 }).format(n); } catch { return `${cur || ''} ${n}`; } };
  const order = list => [...list].sort((a, b) => ({ active: 0, invited: 1, ended: 2 }[a.status] ?? 3) - ({ active: 0, invited: 1, ended: 2 }[b.status] ?? 3) || String(b.invited_at || '').localeCompare(String(a.invited_at || '')));
  const card = (c, x) => c.entityCard({
    kind: 'student', id: x.id, title: x.name || x.email,
    text: [x.track_label, STATUS[x.status] || x.status, x.course && x.status !== 'invited' ? `${x.interview_first && !x.interview_done_at ? 'first chat not done · ' : ''}${x.workday_last?.answers ? `day ${x.workday_last.day} at work: ${x.workday_last.tasks} task${x.workday_last.tasks === 1 ? '' : 's'} · ` : ''}${x.tests_passed} of ${x.videos_total} tests passed${x.assignments_total ? ` · ${x.assignments_done} of ${x.assignments_total} assignments done` : ''}${x.tests_pending + (x.assignments_pending || 0) ? ` · ${x.tests_pending + (x.assignments_pending || 0)} to mark` : ''}` : x.programme_day ? `day ${x.programme_day}` : x.status === 'invited' ? (x.delivery?.sent ? 'email sent' : 'link not emailed') : '',
      x.stipend?.ended && x.stipend.due > 0 ? `${x.stipend.due_label} stipend to pay by ${dateOf(x.stipend.pay_by)}` : ''].filter(Boolean).join(' · '),
    cost: x.course ? 'Free course' : x.offer ? fmt(x.offer.estimated_total, x.offer.currency) : x.pay ? `${fmt(x.pay.hourly_rate, x.pay.currency).replace(/\.00$/, '')} an hour` : 'No offer yet',
    note: x.offer ? 'offer' : '',
  });
  const grid = (c, list) => `<div class="ec-grid">${list.map(x => card(c, x)).join('')}</div>`;

  (window.ADMIN_SPACES ||= []).push({
    ensure(c) { if (!S.data && !S.loading && !S.error) load(c); },
    newStudent(c, trigger) { if (S.data) newStudentSheet(c, trigger); },
    homeHtml(c, n) {
      const head = `<div class="ec-head"><h2>Students</h2>${S.data ? '<button class="btn sm" type="button" data-home-new="student">New student</button>' : ''}</div>`;
      if (S.error) return `<section class="ec-sec">${head}<p class="sub">Could not load students: ${c.esc(S.error)}</p></section>`;
      if (!S.data) return `<section class="ec-sec">${head}<p class="sub">Loading…</p></section>`;
      const list = order(S.data.students.filter(x => x.status !== 'ended'));
      return `<section class="ec-sec">${head}
        ${list.length ? grid(c, list.slice(0, n)) : '<p class="sub">No students yet.</p>'}
        ${list.length > n ? `<button class="btn ghost ec-load" type="button" data-home-more="students">Load more (${list.length - n} more)</button>` : ''}</section>`;
    },
    cardAction(c, act, id, trigger) {
      const x = (S.data?.students || []).find(k => k.id === id);
      if (act === 'open') return c.action(`st-open-${id}`, trigger, () => openStudent(c, id, trigger), '', 'Opening…');
      if (act === 'delete' && x) return deleteStudentFlow(c, id, x.name || x.email, x.email, trigger);
    },
    key: 'students', label: 'Students', order: 24,
    badge() { return (S.data?.students || []).filter(x => x.status === 'active' && (x.logs_new || x.tests_pending)).length || 0; },
    render(c) {
      const head = `<div class="st-head"><h1 class="adm-h1">Students</h1>${S.data ? '<button class="pg-add" type="button" id="st-new" aria-label="New student" title="New student"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button>' : ''}</div><p class="sub">The students programme at baselattice.com/students, on a phone or a computer. You pick the Monday they start; the week runs Monday to Friday, 10:00 to 17:00 their time. Each day they clock in, do standup with BaseLattice, take a 1-hour lunch at 1 and send an end-of-day note by 4:30.</p>`;
      if (S.error) return `${head}<p class="msg err">Could not load students: ${c.esc(S.error)} <button class="linkbtn" type="button" data-st-retry>Try again</button></p>`;
      if (!S.data) return `${head}<p class="sub">Loading…</p>`;
      const all = S.data.students, active = all.filter(x => x.status === 'active'), list = shown();
      // The day's figures are for interns; learners on the free course have no days.
      const interns = active.filter(x => !x.course), learners = all.filter(x => x.course && x.status !== 'ended');
      return `${head}
        <div class="stats">${c.stat('Active', c.int(active.length), `${all.filter(x => x.status === 'invited').length} invited`)}${c.stat('Clocked in today', c.int(interns.filter(x => x.today.clock_in).length))}${c.stat('Standups today', `${interns.filter(x => x.today.standup).length}/${interns.length}`)}${c.stat('Notes today', `${interns.filter(x => x.today.eod).length}/${interns.length}`, `due ${c.esc(S.data.rhythm.eodDue)} UAE`)}${learners.length ? c.stat('Free course', c.int(learners.length), `${learners.reduce((n, x) => n + (x.tests_pending || 0), 0)} answers to mark`) : ''}</div>

        ${liveHtml(c)}
        ${noticesHtml(c)}
        <form class="adm-queue" id="st-find"><div class="field"><label for="st-q">Search</label><input id="st-q" type="search" value="${c.esc(S.q)}" placeholder="Name, email or area"></div>
          <div class="field"><label for="st-show">Show</label><select id="st-show">${[['current', 'Active and invited'], ['active', 'Active'], ['invited', 'Invited'], ['ended', 'Ended'], ['all', 'Everyone']].map(([k, l]) => `<option value="${k}"${S.show === k ? ' selected' : ''}>${l}</option>`).join('')}</select></div>
          <button class="btn sm" type="submit">Search</button></form>
        ${list.length ? grid(c, order(list)) : `<p class="sub">${all.length ? 'No students match.' : 'No students yet. Use + to invite the first one.'}</p>`}
        <details class="adm-detail"><summary>Onboarding video files</summary><p class="sub">Where the portal plays the onboarding videos from. Upload them once with <code>npm run upload:student-videos</code>.</p>
          <form class="formrow" id="st-media"><div class="field" style="flex:1"><label for="st-media-base">Address</label><input id="st-media-base" value="${c.esc(S.data.media)}" placeholder="${c.esc(S.data.media_default)}"></div><button class="btn sm" type="submit">Save</button></form></details>`;
    },
    mount(c) {
      if (!S.data && !S.loading && !S.error) load(c);
      document.querySelector('[data-st-retry]')?.addEventListener('click', () => { S.error = null; c.render(); });
      document.getElementById('st-new')?.addEventListener('click', e => newStudentSheet(c, e.currentTarget));
      document.getElementById('st-find')?.addEventListener('submit', e => { e.preventDefault(); S.q = document.getElementById('st-q').value.trim(); S.show = document.getElementById('st-show').value; c.render(); });
      document.getElementById('st-show')?.addEventListener('change', () => document.getElementById('st-find').requestSubmit());
      wireNotices(c); wireLive(c);
      document.getElementById('st-media')?.addEventListener('submit', e => { e.preventDefault(); c.action('st-media', e.target, async () => { await c.api('/api/admin/students-media', { base: document.getElementById('st-media-base').value }); await load(c); }, 'Saved.'); });
    },
    leave() { S.last = null; clearInterval(LV.timer); LV.timer = null; },
  });

  /* ---------- Live now: what each student is doing, refreshed every 15 seconds ---------- */
  const LV = { data: null, error: null, timer: null, loading: false };
  async function loadLive(c) {
    if (LV.loading) return; LV.loading = true;
    try { LV.data = await c.api('/api/admin/students-live'); LV.error = null; } catch (e) { LV.error = e.message; }
    LV.loading = false;
    const box = document.getElementById('lv-box');
    if (c.tab() === 'students' && box) box.outerHTML = liveHtml(c);
  }
  const ago = iso => { if (!iso) return 'never'; const m = Math.round((Date.now() - Date.parse(iso)) / 60e3); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} d ago`; };
  function liveHtml(c) {
    if (LV.error) return `<section class="cl-box lv-box" id="lv-box"><p class="msg err">Could not load Live now: ${c.esc(LV.error)}</p></section>`;
    if (!LV.data) return '<section class="cl-box lv-box" id="lv-box"><h2 class="nt-h">Live now</h2><p class="sub">Loading…</p></section>';
    const list = LV.data.students, on = list.filter(s => s.online);
    const t = (iso, zone) => iso ? new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: zone }).format(new Date(iso)) : '';
    const dayLine = s => { const d = s.day; return !d.clock_in ? 'Not clocked in today' : [`In ${t(d.clock_in, s.zone)}`, d.standup ? 'standup ✓' : 'no standup yet', d.lunch_out ? (d.lunch_in ? `lunch ${t(d.lunch_out, s.zone)}–${t(d.lunch_in, s.zone)}` : `at lunch since ${t(d.lunch_out, s.zone)}`) : '', d.eod ? 'note ✓' : '', d.clock_out ? `out ${t(d.clock_out, s.zone)}` : ''].filter(Boolean).join(' · '); };
    return `<section class="cl-box lv-box" id="lv-box"><div class="lv-top"><h2 class="nt-h"><i class="lv-dot${on.length ? ' on' : ''}"></i>Live now</h2><span class="sub">${c.int(on.length)} online · updates every 15 s · their own time</span></div>
      ${list.length ? `<ul class="lv-list">${list.map(s => `<li class="${s.online ? 'on' : ''}"><div class="lv-h"><b><i class="lv-dot${s.online ? ' on' : ''}"></i>${c.esc(s.name)}</b><span class="sub">${c.esc(s.track_label || '')} · ${s.online ? 'online' : s.away ? `left the portal ${ago(s.seen_at)}` : `last seen ${ago(s.seen_at)}`}</span></div>
        <p class="lv-doing">${s.doing ? c.esc(s.doing) : '<span class="sub">Nothing reported yet</span>'}</p>
        <p class="sub">${s.course ? `Free course · videos ${s.videos.done}/${s.videos.total} · tests passed ${s.tests.passed}/${s.tests.total}${s.assignments?.total ? ` · assignments done ${s.assignments.done}/${s.assignments.total}` : ''}` : `${c.esc(dayLine(s))} · videos ${s.videos.done}/${s.videos.total} · ${c.int(s.logs)} logged`}</p>
        ${s.recent.length ? `<details class="lv-recent"><summary>Latest actions</summary><ul>${s.recent.map(x => `<li><span class="sub">${c.esc(t(x.at, s.zone))}</span> ${c.esc(x.text)}</li>`).join('')}</ul></details>` : ''}</li>`).join('')}</ul>` : '<p class="sub">No active students.</p>'}</section>`;
  }
  function wireLive(c) {
    if (!LV.data && !LV.loading && !LV.error) loadLive(c);
    if (!LV.timer) LV.timer = setInterval(() => { if (c.tab() === 'students' && !document.hidden) loadLive(c); else if (c.tab() !== 'students') { clearInterval(LV.timer); LV.timer = null; } }, 15e3);
  }

  /* ---------- Messages to students: they pop up in every open portal within a minute ---------- */
  const N = { data: null, loading: false, error: null };
  async function loadNotices(c) {
    N.loading = true;
    try { N.data = await c.api('/api/admin/student-notices'); N.error = null; } catch (e) { N.error = e.message; }
    N.loading = false; if (c.tab() === 'students') c.render();
  }
  const HOURS = { '1h': 'For 1 hour', '4h': 'For 4 hours', '1d': 'For a day', '3d': 'For 3 days' };
  function noticesHtml(c) {
    if (N.error) return `<p class="msg err">Could not load messages: ${c.esc(N.error)}</p>`;
    if (!N.data) return '';
    const D = N.data, live = D.notices.filter(n => n.live), past = D.notices.filter(n => !n.live).slice(0, 5);
    const row = n => `<li><div><b>${c.esc(n.title)}</b>${n.body ? `<br><span class="sub">${c.esc(n.body)}</span>` : ''}<br><span class="sub">${n.to === 'all' ? 'Everyone' : c.esc(n.to_name || 'One student')}${n.emailed ? ` · emailed to ${c.int(n.emailed)}` : ''} · seen by ${c.int(n.seen || 0)} of ${c.int(n.of)} · ${n.live ? `until ${c.esc(c.when(n.expires_at))}` : n.ended_at ? 'stopped' : 'ended'}</span></div>
      ${n.live ? `<button class="btn sm ghost" type="button" data-nt-end="${c.esc(n.id)}">Stop showing</button>` : ''}</li>`;
    return `<section class="cl-box nt-box"><h2 class="nt-h">Message students</h2>
      <p class="sub">It pops up on their portal within a minute, without a refresh, and shows once. For example: “Oh oh, please wait. Could you please check your WhatsApp?”</p>
      <form id="nt-form" class="nt-form">
        <div class="formrow"><div class="field" style="flex:1"><label for="nt-to">To</label><select id="nt-to"><option value="all">Every active student (${c.int(D.students.length)})</option>${D.students.map(s => `<option value="${c.esc(s.id)}">${c.esc(s.name)}</option>`).join('')}</select></div>
        <div class="field"><label for="nt-hours">Show it</label><select id="nt-hours">${D.hours.map(h => `<option value="${h}"${h === '4h' ? ' selected' : ''}>${HOURS[h] || h}</option>`).join('')}</select></div></div>
        <div class="field"><label for="nt-title">Title</label><input id="nt-title" maxlength="80" required placeholder="Oh oh, please wait"></div>
        <div class="field"><label for="nt-body">Message <span class="sub">(optional)</span></label><textarea id="nt-body" rows="2" maxlength="600" placeholder="Could you please check your WhatsApp?"></textarea></div>
        <label class="adm-check"><input type="checkbox" id="nt-email"> Also email it, for students who are not in the portal now</label>
        <button class="btn sm" type="submit">Send now</button></form>
      ${live.length ? `<p class="pil-sh">Showing now</p><ul class="nt-list">${live.map(row).join('')}</ul>` : ''}
      ${past.length ? `<details class="adm-detail"><summary>Earlier messages</summary><ul class="nt-list">${past.map(row).join('')}</ul></details>` : ''}</section>`;
  }
  function wireNotices(c) {
    if (!N.data && !N.loading && !N.error) loadNotices(c);
    document.getElementById('nt-form')?.addEventListener('submit', e => {
      e.preventDefault();
      const v = id => document.getElementById(id).value;
      const email = document.getElementById('nt-email').checked;
      c.action('nt-send', e.target, async () => { const r = await c.api('/api/admin/student-notices', { to: v('nt-to'), hours: v('nt-hours'), title: v('nt-title'), body: v('nt-body'), email }); await loadNotices(c); return r; },
        r => { const m = r?.email; if (!m) return 'Sent. Open portals show it within a minute.';
          const miss = m.failed.length ? ` Not emailed: ${m.failed.join(', ')}${m.reason ? ` (${m.reason})` : ''}.` : '';
          return `Sent. Open portals show it within a minute, and it was emailed to ${m.sent} student${m.sent === 1 ? '' : 's'}.${miss}`; });
    });
    document.querySelectorAll('[data-nt-end]').forEach(b => b.addEventListener('click', () => c.action(`nt-end-${b.dataset.ntEnd}`, b, async () => { await c.api(`/api/admin/student-notices/${encodeURIComponent(b.dataset.ntEnd)}/end`, {}); await loadNotices(c); }, 'Stopped.')));
  }

  /* ---------- Suggestions: every student's ideas, in one list ---------- */
  const G = { data: null, error: null, loading: false, status: 'new', part: '' };
  async function loadSuggestions(c) {
    G.loading = true;
    try { G.data = await c.api('/api/admin/suggestions'); G.error = null; }
    catch (e) { G.error = e.message; }
    G.loading = false; if (c.tab() === 'suggestions') c.render();
  }
  const SG_TONE = { new: 'wine', planned: '', done: 'ok', not_now: 'bad' };
  function suggestionHtml(c, e) {
    const D = G.data.def, f = e.fields || {}, en = e.english, part = D.fields.find(x => x.key === 'part')?.choices[f.part] || f.part;
    const id = `${e.student.id}-${e.id}`;
    return `<section class="cl-box sg-item"><div class="sg-top"><b>${c.esc(en?.title || f.title)}</b><span class="tag">${c.esc(D.statuses[e.status] || e.status)}</span></div>
      <p class="sub">${c.esc(part)} · ${c.esc(e.student.name)}${e.student.track_label ? ` (${c.esc(e.student.track_label)})` : ''} · ${c.esc(dateOf(e.date))}${e.spoken ? ` · spoken${e.spoken === 'ml' ? ' in Malayalam' : ''}` : ''}</p>
      <p class="sg-desc">${c.esc(en?.detail || f.detail)}</p>
      ${en ? `<details class="adm-detail"><summary>The student's own words</summary><p><b>${c.esc(f.title)}</b></p><p class="sg-desc">${c.esc(f.detail)}</p></details>` : ''}
      <form class="formrow" data-sg="${c.esc(e.student.id)}" data-sg-id="${c.esc(e.id)}"><div class="field"><label for="sg-s-${c.esc(id)}">Status</label><select id="sg-s-${c.esc(id)}" name="status">${Object.entries(D.statuses).map(([k, l]) => `<option value="${k}"${e.status === k ? ' selected' : ''}>${c.esc(l)}</option>`).join('')}</select></div>
        <div class="field" style="flex:1"><label for="sg-n-${c.esc(id)}">Note to the student</label><input id="sg-n-${c.esc(id)}" name="admin_note" maxlength="2000" value="${c.esc(e.admin_note || '')}"></div><button class="btn sm" type="submit">Save</button></form></section>`;
  }
  window.ADMIN_SPACES.push({
    key: 'suggestions', label: 'Suggestions', order: 25,
    badge() { return (G.data?.suggestions || []).filter(x => x.status === 'new').length || 0; },
    render(c) {
      const head = '<h1 class="adm-h1">Suggestions</h1><p class="sub">Ideas from the students, for any part of BaseLattice. Malayalam ones show in English, with the student\'s own words below.</p>';
      if (G.error) return `${head}<p class="msg err">Could not load suggestions: ${c.esc(G.error)} <button class="linkbtn" type="button" data-sg-retry>Try again</button></p>`;
      if (!G.data) return `${head}<p class="sub">Loading…</p>`;
      const D = G.data.def, parts = D.fields.find(x => x.key === 'part')?.choices || {}, all = G.data.suggestions;
      const list = all.filter(e => (!G.status || e.status === G.status) && (!G.part || e.fields?.part === G.part));
      return `${head}
        <div class="stats">${c.stat('New', c.int(all.filter(e => e.status === 'new').length))}${c.stat('Planned', c.int(all.filter(e => e.status === 'planned').length))}${c.stat('Done', c.int(all.filter(e => e.status === 'done').length))}${c.stat('All', c.int(all.length))}</div>
        <form class="adm-queue" id="sg-find"><div class="field"><label for="sg-status">Status</label><select id="sg-status"><option value="">All</option>${Object.entries(D.statuses).map(([k, l]) => `<option value="${k}"${G.status === k ? ' selected' : ''}>${c.esc(l)}</option>`).join('')}</select></div>
          <div class="field"><label for="sg-part">Which part</label><select id="sg-part"><option value="">Every part</option>${Object.entries(parts).map(([k, l]) => `<option value="${k}"${G.part === k ? ' selected' : ''}>${c.esc(l)}</option>`).join('')}</select></div></form>
        ${list.map(e => suggestionHtml(c, e)).join('') || `<p class="sub">${all.length ? 'No suggestions match.' : 'No suggestions yet.'}</p>`}
        <p class="sub"><button class="linkbtn" type="button" data-sg-refresh>Refresh</button></p>`;
    },
    mount(c) {
      if (!G.data && !G.loading && !G.error) loadSuggestions(c);
      document.querySelector('[data-sg-retry]')?.addEventListener('click', () => { G.error = null; c.render(); });
      document.querySelector('[data-sg-refresh]')?.addEventListener('click', e => c.action('sg-refresh', e.target, () => loadSuggestions(c), '', 'Refreshing…'));
      ['sg-status', 'sg-part'].forEach(id => document.getElementById(id)?.addEventListener('change', () => { G.status = document.getElementById('sg-status').value; G.part = document.getElementById('sg-part').value; c.render(); }));
      document.querySelectorAll('[data-sg]').forEach(f => f.addEventListener('submit', e => {
        e.preventDefault();
        c.action(`sg-${f.dataset.sgId}`, f, async () => { await c.api(`/api/admin/students/${encodeURIComponent(f.dataset.sg)}/suggestions/${encodeURIComponent(f.dataset.sgId)}`, Object.fromEntries(new FormData(f))); await loadSuggestions(c); }, 'Saved.');
      }));
    },
  });
})();
