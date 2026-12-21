/* ADMIN module: Students (the students programme). The admin enters an email, picks the area
   (QA, Content or Tech) and presses Invite; the student gets an email with a single-use link to the
   students portal (server/students.js). Here the admin sees every student: today's clock times,
   standup and end-of-day note, the week's tasks (and can change them), the onboarding videos
   watched, and the student's log (bugs, reels, notes) with a status for each entry. The admin also
   sets each student's country and hourly rate (used for the offer letter) and can delete a student.
   Suggestions (any student, any area) are one list across students (GET /api/admin/suggestions),
   with the English version of Malayalam ones, a status and a note back to the student. */
import * as store from './store.js';
import { wrap } from './http.js';
import { ASK, SUGGESTIONS, TRACKS, TRACK_KEYS, DAY, TIME_ZONE, STUDENT_MEDIA, PAY_COUNTRIES } from './students-plan.js';
import { VIDEOS } from './students-videos.js';
import {
  fail, getStudent, listStudents, updateStudent, inviteStudent, newInviteLink, publicStudent, readProfile, localDate, tzOf, programmeDay, readPay, hasPay, deleteStudent, normEmail,
  NOTICE_HOURS, addNotice, listNotices, endNotice, getShot, sendShot, askState, listAsks, getDay, listDays, dayHours, listTasks, putTask, getTask, editTask, deleteTask, listLogs, getLog, editLog, withTeamUpdate, newResetLink, videoProgress, videoChecks, mediaBase, dateOfDay,
  listSuggestions, getSuggestion, editSuggestion,
} from './students.js';
import { issueOffer, completeInternship, offerFor, moneyLabels, money, docLink } from './students-docs.js';

const text = (v, max) => String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ').trim().slice(0, max);

/* One line per student for the list: where they are today, on the student's own clock (India time unless
   their pay country says otherwise), the same day their standup and end-of-day note are filed under. */
async function summary(s) {
  const date = localDate(new Date(), tzOf(s));
  const [today, tasks, logs, videos] = await Promise.all([getDay(s.id, date), listTasks(s.id), listLogs(s.id), videoProgress(s.id)]);
  const pday = programmeDay(s.join_date, date);
  const due = tasks.filter(t => t.day <= pday);
  return {
    ...publicStudent(s), track_label: TRACKS[s.track]?.label, programme_day: pday, week: pday ? Math.ceil(pday / 5) : 0,
    today: { clock_in: today.clock_in || null, clock_out: today.clock_out || null, on_lunch: !!today.lunch_out && !today.lunch_in, ...dayHours(today),
      standup: !!today.standup?.submitted_at, eod: !!today.eod?.submitted_at, eod_late: !!today.eod?.late, blockers: today.standup?.summary?.blockers || '' },
    tasks_done: due.filter(t => t.done_at).length, tasks_due: due.length, tasks_total: tasks.length,
    videos_done: Object.values(videos).filter(v => v.done_at).length, videos_total: VIDEOS.length,
    logs_total: logs.length, logs_new: logs.filter(l => l.status === 'new').length,
  };
}

export function installStudentAdminRoutes({ app, needAdmin }) {
  const send = fn => wrap(async (req, res) => {
    try { res.json(await fn(req, res)); }
    catch (e) { if (e.ownerMessage) return res.status(e.status).json({ error: e.message, ...(e.again && { again: true }) }); throw e; }
  });
  const student = async req => { const s = await getStudent(req.params.id); if (!s) fail(404, 'Student not found.'); return s; };
  const meta = () => ({
    tracks: Object.fromEntries(TRACK_KEYS.map(k => [k, { key: k, label: TRACKS[k].label, name: TRACKS[k].name, purpose: TRACKS[k].purpose, outcome: TRACKS[k].outcome, log: TRACKS[k].log, role: TRACKS[k].role, day_rate_inr: TRACKS[k].day_rate_inr }])),
    countries: Object.entries(PAY_COUNTRIES).map(([code, c]) => ({ code, name: c.name, currency: c.currency })),
    rhythm: DAY, time_zone: TIME_ZONE, today: localDate(),
  });

  app.get('/api/admin/students', needAdmin, send(async () => {
    const list = await listStudents();
    return { ...meta(), students: await Promise.all(list.map(summary)), media: await mediaBase(), media_default: STUDENT_MEDIA };
  }));

  app.post('/api/admin/students/invite', needAdmin, send(async req => {
    const b = req.body || {};
    // The admin picks the Monday; the dates run to Friday and the welcome email waits for 9:55 am that Monday.
    const { student, link, email, expires_at, scheduled_for } = await inviteStudent(req, { email: b.email, name: b.name, track: b.track, join_date: b.join_date, pay: hasPay(b) ? b : null });
    return { student: publicStudent(student), link, email, expires_at, scheduled_for: scheduled_for || null };
  }));

  app.get('/api/admin/students/:id', needAdmin, send(async req => {
    const s = await student(req);
    const [allDays, tasks, logs, videos, checks, asks] = await Promise.all([listDays(s.id, 400), listTasks(s.id), listLogs(s.id), videoProgress(s.id), videoChecks(s.id), listAsks(s.id)]);
    const days = allDays.slice(0, 60);
    // The pay shown is the offer that was sent (or, before that, what it would be). Earned so far: every finished day clocked, at its hourly rate.
    const worked = allDays.reduce((n, d) => n + (d.clock_out ? dayHours(d).worked_minutes : 0), 0);
    const payFor = o => ({ ...o, worked_minutes: worked, money: { ...moneyLabels(o), earned_so_far: money(Math.round(o.hourly_rate * worked / 60), o.currency || 'INR') } });
    return {
      ...meta(), student: await summary(s),
      pay: s.join_date && s.end_date ? payFor(s.offer || offerFor(s)) : null,
      documents: { offer: docLink(req, s.id, 'offer'), ...(s.completion && { certificate: docLink(req, s.id, 'certificate'), report: docLink(req, s.id, 'report') }) },
      days: days.map(d => ({ ...d, ...dayHours(d) })),
      tasks: tasks.map(t => ({ ...t, date: dateOfDay(s.join_date, t.day) })), logs,
      // Ask Rodo: the budget, what is spent, and each chat's first question (the chats stay the student's).
      ask: { ...askState(s), max_usd: ASK.maxBudgetUsd, chats: asks.map(c => ({ title: c.title, questions: c.messages.filter(m => m.role === 'user').length, updated_at: c.updated_at })) },
      videos: VIDEOS.map(v => ({ id: v.id, title: v.title, seconds: v.seconds, progress: videos[v.id] || null, check: checks[v.id] || null })),
    };
  }));

  // Area, name, dates and hours, a private note, or end / restore access.
  app.post('/api/admin/students/:id', needAdmin, send(async req => {
    const s = await student(req), b = req.body || {};
    const set = readProfile(b, { required: false, current: s, dates: true });
    if ('track' in b) { if (!TRACKS[b.track]) fail(400, 'Unknown area.'); set.track = b.track; }
    if ('admin_note' in b) set.admin_note = text(b.admin_note, 3000);
    if ('ask_budget_usd' in b) {
      const usd = Number(b.ask_budget_usd);
      if (!Number.isFinite(usd) || usd < 0 || usd > ASK.maxBudgetUsd) fail(400, `The Ask Rodo budget is between $0 and $${ASK.maxBudgetUsd}.`);
      set.ask_budget_usd = Math.round(usd * 100) / 100;
    }
    // Country and hourly rate (both, or both null to go back to the area's rupee rate). The offer changes when it is sent again.
    let unset = [];
    if ('country' in b || 'hourly_rate' in b) { const pay = readPay(b); if (pay) set.pay = pay; else unset = ['pay']; }
    if ('status' in b) {
      if (b.status === 'ended') Object.assign(set, { status: 'ended', ended_at: new Date().toISOString(), epoch: store.randomToken(9) }); // signs the student out everywhere
      else if (b.status === 'active') { if (!s.pass) fail(409, 'This student has not set up their account yet. Resend the invite instead.'); set.status = 'active'; }
      else fail(400, 'Unknown status.');
    }
    return { student: publicStudent(await updateStudent(s.id, set, unset)) };
  }));

  // Delete a student and everything stored for them. The admin types the student's email to confirm.
  app.delete('/api/admin/students/:id', needAdmin, send(async req => {
    const s = await getStudent(req.params.id);
    if (!s) fail(404, 'That student was already deleted.');
    if (normEmail(req.body?.confirm) !== normEmail(s.email)) fail(400, `Type ${s.email} to confirm.`);
    await deleteStudent(s);
    return { ok: true };
  }));

  // A fresh single-use link (the old one stops working), emailed again and shown to copy.
  app.post('/api/admin/students/:id/resend', needAdmin, send(async req => {
    const s = await student(req);
    if (s.status === 'active') return newResetLink(req, s); // set up already: a link to choose a new password
    if (s.status === 'ended') await updateStudent(s.id, { status: 'invited' });
    return newInviteLink(req, s);
  }));

  // The offer, worked out again from the current dates and hours, and emailed again.
  app.post('/api/admin/students/:id/offer', needAdmin, send(async req => {
    const s = await student(req);
    if (!s.pass || !s.join_date || !s.end_date) fail(409, 'The internship letter is ready once the student opens the invite and accepts the terms. Send it after that.');
    const offer = await issueOffer(req, s, { updateStudent });
    return { offer: { ...offer, money: moneyLabels(offer) }, link: docLink(req, s.id, 'offer'), student: publicStudent(await getStudent(s.id)) };
  }));
  // Complete the internship: Rodo writes the contribution report, the certificate is issued and a thank-you email goes out.
  app.post('/api/admin/students/:id/complete', needAdmin, send(async req => {
    const s = await student(req);
    if (!s.pass) fail(409, 'This student has not set up their account yet.');
    if (s.completion && !req.body?.again) fail(409, 'The certificate was already issued. Send it again?', { again: true });
    const completion = await completeInternship(req, s, { listDays, listTasks, listLogs, dayHours, updateStudent });
    return { completion, certificate: docLink(req, s.id, 'certificate'), report: docLink(req, s.id, 'report'), student: publicStudent(await getStudent(s.id)) };
  }));

  app.post('/api/admin/students/:id/tasks', needAdmin, send(async req => {
    const s = await student(req), b = req.body || {};
    return { task: await putTask(s.id, { title: b.title, detail: b.detail, day: b.day || Math.max(1, programmeDay(s.join_date, localDate(new Date(), tzOf(s)))), source: 'admin' }) };
  }));
  app.post('/api/admin/students/:id/tasks/:tid', needAdmin, send(async req => {
    const s = await student(req);
    if (!(await getTask(s.id, req.params.tid))) fail(404, 'Task not found.');
    if (req.body?.remove) { await deleteTask(s.id, req.params.tid); return { removed: true }; }
    return { task: await editTask(s.id, req.params.tid, req.body || {}) };
  }));

  app.get('/api/admin/students/:id/logs/:lid/shots/:n', needAdmin, wrap(async (req, res) => { const s = await student(req); sendShot(res, await getShot(s.id, req.params.lid, req.params.n)); }));
  // Messages to students: they pop up in every open portal within a minute, no refresh.
  app.get('/api/admin/student-notices', needAdmin, send(async () => {
    const [notices, students] = await Promise.all([listNotices(), listStudents()]);
    const active = students.filter(s => s.status === 'active');
    return { notices: notices.slice(0, 30).map(n => ({ ...n, live: !n.ended_at && Date.parse(n.expires_at) > Date.now(), of: n.to === 'all' ? active.length : 1 })), hours: Object.keys(NOTICE_HOURS), students: active.map(s => ({ id: s.id, name: s.name || s.email })) };
  }));
  app.post('/api/admin/student-notices', needAdmin, send(async req => ({ notice: await addNotice(req.body || {}) })));
  app.post('/api/admin/student-notices/:nid/end', needAdmin, send(async req => ({ notice: await endNotice(req.params.nid) })));
  app.post('/api/admin/students/:id/logs/:lid', needAdmin, send(async req => {
    const s = await student(req), l = await getLog(s.id, req.params.lid);
    if (!l) fail(404, 'Entry not found.');
    const b = req.body || {}, set = {};
    if ('status' in b) { if (!TRACKS[l.track].log.statuses[b.status]) fail(400, 'Unknown status.'); set.status = b.status; }
    if ('admin_note' in b) set.admin_note = text(b.admin_note, 2000);
    return { entry: await editLog(s.id, l.id, withTeamUpdate(l, set)) };
  }));

  // Every student's suggestions, newest first.
  app.get('/api/admin/suggestions', needAdmin, send(async () => {
    const list = await listStudents();
    const rows = (await Promise.all(list.map(async s => (await listSuggestions(s.id)).map(e => ({ ...e, student: { id: s.id, name: s.name || s.email, track_label: TRACKS[s.track]?.label || '' } }))))).flat();
    rows.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
    return { def: SUGGESTIONS, suggestions: rows };
  }));
  app.post('/api/admin/students/:id/suggestions/:sid', needAdmin, send(async req => {
    const s = await student(req), e = await getSuggestion(s.id, req.params.sid);
    if (!e) fail(404, 'Suggestion not found.');
    const b = req.body || {}, set = {};
    if ('status' in b) { if (!SUGGESTIONS.statuses[b.status]) fail(400, 'Unknown status.'); set.status = b.status; }
    if ('admin_note' in b) set.admin_note = text(b.admin_note, 2000);
    return { entry: await editSuggestion(s.id, e.id, withTeamUpdate(e, set)) };
  }));

  app.get('/api/admin/students/:id/day/:date', needAdmin, send(async req => {
    const s = await student(req);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(req.params.date)) fail(400, 'Unknown date.');
    const d = await getDay(s.id, req.params.date);
    return { day: { ...d, ...dayHours(d) } };
  }));

  // Where the onboarding video files are served from (default: the students media folder).
  app.post('/api/admin/students-media', needAdmin, send(async req => {
    const base = text(req.body?.base, 300);
    if (base && !/^(\/|https:\/\/)[^\s"'<>]*\/$/.test(base)) fail(400, 'Use a path or https address that ends with /.');
    await store.setSetting('students_media', { base: base || null, at: new Date().toISOString() });
    return { media: await mediaBase() };
  }));
}
