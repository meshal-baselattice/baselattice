/* ADMIN module: Students (the students programme). The admin enters an email, picks the area
   (QA, Content or Tech) and presses Invite; the student gets an email with a single-use link to the
   students portal (server/students.js). Here the admin sees every student: today's clock times,
   standup and end-of-day note, the week's tasks (and can change them), the onboarding videos
   watched, and the student's log (bugs, reels, notes) with a status for each entry. The admin also
   sets each student's country and hourly rate (used for the offer letter) and can delete a student.
   Suggestions (any student, any area) are one list across students (GET /api/admin/suggestions),
   with the English version of Malayalam ones, a status and a note back to the student.
   Stipend: the admin records each payment made (amount, day, how, reference); the student gets a
   receipt by email and in the portal, and the list shows what is still to pay and by when.
   The free course (24 Dec 2026, Paid marketing): the admin invites a course learner by email only;
   here they see each test (the answers, the written text, Rodo's marks), the trainer's key, and can
   mark a written answer themselves (one Rodo could not mark, or to change Rodo's mark).
   Today at work (25 Dec 2026): each day the learner tells Rodo the tasks they got at work; here the team
   reads every day's chat, the tasks and Rodo's summary, with ideas for training videos (students-workday.js),
   and makes the learner's plan with Rodo: their tasks, the people they work with and notes for Rodo, and
   asks Rodo to go through it with them (students-coach.js). */
import * as store from './store.js';
import { wrap } from './http.js';
import { ASK, SUGGESTIONS, TRACKS, TRACK_KEYS, DAY, TIME_ZONE, STUDENT_MEDIA, PAY_COUNTRIES, PAY_METHODS, COURSE } from './students-plan.js';
import { videosFor } from './students-videos.js';
import { quizRows, quizzesForAdmin, quizKey, teamMarkQuiz } from './students-quizzes.js';
import { assignmentsFor, workRows, workForAdmin, workKey, teamMarkWork } from './students-assignments.js';
import { interviewForAdmin, summarizeInterview } from './students-interview.js';
import { workdaysForAdmin, summarizeWorkday, savePlanForStudent } from './students-workday.js';
import {
  fail, getStudent, listStudents, updateStudent, inviteStudent, newInviteLink, publicStudent, readProfile, localDate, programmeDay, readPay, hasPay, deleteStudent, normEmail,
  tzOf, viewLink, NOTICE_HOURS, addNotice, emailNotice, listNotices, endNotice, getShot, sendShot, askState, listAsks, getDay, listDays, dayHours, listTasks, putTask, getTask, editTask, deleteTask, listLogs, getLog, editLog, withTeamUpdate, newResetLink, videoProgress, videoChecks, mediaBase, dateOfDay,
  listSuggestions, getSuggestion, editSuggestion, listPayments, stipendFor, publicPayment, addPayment, cancelPayment, isCourse,
} from './students.js';
import { issueOffer, completeInternship, offerFor, moneyLabels, money, docLink } from './students-docs.js';

const text = (v, max) => String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ').trim().slice(0, max);

/* Live now: online = a check-in in the last 2 minutes (the portal checks in every minute, every 20
   seconds while a video plays). Latest actions come from the student's own rows. */
const PAGE_NAMES = { start: 'Start here', today: 'Today', ask: 'Ask BaseLattice', week: 'Week plan', onboarding: 'Onboarding', reading: 'Reading', log: 'their log', suggestions: 'Suggestions', history: 'Attendance', profile: 'Profile', work: 'Assignments', workday: 'Today at work' };
async function liveStudents() {
  const now = Date.now(), list = (await listStudents()).filter(s => s.status === 'active');
  const students = await Promise.all(list.map(async s => {
    const n = s.now, at = Date.parse(n?.at || s.last_seen_at || 0), online = now - at < 120e3 && !n?.hidden;
    const videos = videosFor(s.track), v = n?.video && videos.find(x => x.id === n.video);
    const L = TRACKS[s.track].log;
    const course = isCourse(s);
    const [day, logs, progress, checks, asks, tests, works] = await Promise.all([getDay(s.id, localDate(new Date(), tzOf(s))), listLogs(s.id), videoProgress(s.id), videoChecks(s.id), listAsks(s.id), course ? quizRows(s.id) : {}, course ? workRows(s.id) : {}]);
    const tasks = assignmentsFor(s);
    const recent = [
      ...logs.map(l => ({ at: l.created_at, text: `${L.one[0].toUpperCase()}${L.one.slice(1)}: ${l.fields?.[L.fields[0].key] || ''}` })),
      ...Object.values(progress).filter(p => p.done_at).map(p => ({ at: p.done_at, text: `Watched “${videos.find(x => x.id === p.video)?.title || p.video}”` })),
      ...Object.entries(checks).filter(([, c]) => c.done_at).map(([id, c]) => ({ at: c.done_at, text: `BaseLattice check-in on “${videos.find(x => x.id === id)?.title || id}”` })),
      ...asks.map(a => ({ at: a.updated_at, text: `Asked BaseLattice: ${a.title}` })),
      ...(s.interview_done_at ? [{ at: s.interview_done_at, text: 'Finished the first chat with BaseLattice' }] : []),
      // The free course: the latest day at work told to Rodo.
      ...(s.workday_last?.answers ? [{ at: s.workday_last.at, text: `Told BaseLattice about day ${s.workday_last.day} at work: ${s.workday_last.tasks} task${s.workday_last.tasks === 1 ? '' : 's'}` }] : []),
      // The free course: each test taken, with its mark.
      ...Object.values(tests).flatMap(r => r.attempts.map(a => ({ at: a.at, text: `Test on “${videos.find(x => x.id === r.video)?.title || r.video}”: ${a.total == null ? 'waiting for marks' : `${a.total}/10${a.passed ? ', passed' : ''}`}` }))),
      // and each assignment sent, with its mark.
      ...Object.values(works).flatMap(r => r.attempts.map(a => ({ at: a.at, text: `Assignment “${tasks.find(x => x.id === r.assignment)?.title || r.assignment}”: ${a.marks == null ? 'waiting for marks' : `${a.marks}/${COURSE.work.total}${a.marks >= COURSE.work.pass ? ', done' : ''}`}` }))),
      ...['clock_in', 'lunch_out', 'lunch_in', 'clock_out'].filter(k => day[k]).map(k => ({ at: day[k], text: { clock_in: 'Clocked in', lunch_out: 'Went to lunch', lunch_in: 'Back from lunch', clock_out: 'Clocked out' }[k] })),
      ...['standup', 'eod'].filter(k => day[k]?.submitted_at).map(k => ({ at: day[k].submitted_at, text: k === 'standup' ? 'Sent the standup' : 'Sent the end-of-day note' })),
    ].filter(x => x.at).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 6);
    const doing = !n ? null : n.hidden ? (v ? `Left the portal while watching “${v.title}” at ${Math.floor(n.t / 60)}:${String(n.t % 60).padStart(2, '0')}` : n.page ? `Left the portal from ${PAGE_NAMES[n.page] === 'their log' ? L.label : PAGE_NAMES[n.page]}` : null) : v ? `${n.playing ? 'Watching' : 'Paused on'} “${v.title}” at ${Math.floor(n.t / 60)}:${String(n.t % 60).padStart(2, '0')} of ${Math.floor(v.seconds / 60)}:${String(v.seconds % 60).padStart(2, '0')}` : n.page ? `On ${PAGE_NAMES[n.page] === 'their log' ? L.label : PAGE_NAMES[n.page]}` : null;
    return {
      id: s.id, name: s.name || s.email, track_label: TRACKS[s.track]?.label, online, seen_at: n?.at || s.last_seen_at || null, doing, away: !!n?.hidden,
      day: { clock_in: day.clock_in || null, lunch_out: day.lunch_out || null, lunch_in: day.lunch_in || null, clock_out: day.clock_out || null, standup: !!day.standup?.submitted_at, eod: !!day.eod?.submitted_at },
      videos: { done: Object.values(progress).filter(p => p.done_at).length, total: videos.length }, logs: logs.length, recent, zone: tzOf(s),
      ...(course && { course: true, tests: { passed: Object.values(tests).filter(r => r.passed_at).length, total: videos.length }, assignments: { done: tasks.filter(t => works[t.id]?.done_at).length, total: tasks.length } }),
    };
  }));
  return { at: new Date(now).toISOString(), students: students.sort((a, b) => (b.online - a.online) || (b.seen_at || '').localeCompare(a.seen_at || '')) };
}

/* One line per student for the list: where they are today, on the student's own clock (India time unless
   their pay country says otherwise), the same day their standup and end-of-day note are filed under. */
async function summary(s) {
  if (isCourse(s)) return courseSummary(s);
  const date = localDate(new Date(), tzOf(s));
  const [today, tasks, logs, videos, stipend] = await Promise.all([getDay(s.id, date), listTasks(s.id), listLogs(s.id), videoProgress(s.id), stipendFor(s)]);
  const pday = programmeDay(s.join_date, date);
  const due = tasks.filter(t => t.day <= pday);
  return {
    ...publicStudent(s), track_label: TRACKS[s.track]?.label, programme_day: pday, week: pday ? Math.ceil(pday / 5) : 0,
    today: { clock_in: today.clock_in || null, clock_out: today.clock_out || null, on_lunch: !!today.lunch_out && !today.lunch_in, ...dayHours(today),
      standup: !!today.standup?.submitted_at, eod: !!today.eod?.submitted_at, eod_late: !!today.eod?.late, blockers: today.standup?.summary?.blockers || '' },
    tasks_done: due.filter(t => t.done_at).length, tasks_due: due.length, tasks_total: tasks.length,
    videos_done: Object.values(videos).filter(v => v.done_at).length, videos_total: videosFor(s.track).length,
    logs_total: logs.length, logs_new: logs.filter(l => l.status === 'new').length,
    // Still to pay once the last day is over (the letter promises payment by pay_by).
    stipend: stipend && { due: stipend.due, due_label: stipend.money.due, paid_label: stipend.money.paid, pay_by: stipend.pay_by, ended: !!s.end_date && date > s.end_date },
  };
}

/* A course learner: videos watched, tests passed and assignments done (no days, tasks, log or stipend). */
async function courseSummary(s) {
  const [videos, rows, works] = await Promise.all([videoProgress(s.id), quizRows(s.id), workRows(s.id)]), list = videosFor(s.track), tasks = assignmentsFor(s);
  return {
    ...publicStudent(s), track_label: TRACKS[s.track]?.label, course: true, programme_day: 0, week: 0,
    today: { clock_in: null, clock_out: null, on_lunch: false, worked_minutes: 0, lunch_minutes: 0, standup: false, eod: false, eod_late: false, blockers: '' },
    tasks_done: 0, tasks_due: 0, tasks_total: 0, logs_total: 0, logs_new: 0, stipend: null,
    videos_done: list.filter(v => videos[v.id]?.done_at).length, videos_total: list.length,
    tests_passed: list.filter(v => rows[v.id]?.passed_at).length, tests_pending: Object.values(rows).filter(r => r.attempts.at(-1)?.written.status === 'pending').length,
    assignments_done: tasks.filter(t => works[t.id]?.done_at).length, assignments_total: tasks.length, assignments_pending: tasks.filter(t => works[t.id]?.attempts.at(-1)?.status === 'pending').length,
  };
}

/* ---------- for the admin's Rodo (admin-rodo.js, 21 Dec 2026) ----------
   Rodo reads the students programme from the same facts the Students page shows. Students are interns,
   not clients. Times are on each student's own clock (time_zone); emails are never sent to the AI. */
const clockAt = (iso, tz) => (iso ? new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: tz }).format(new Date(iso)) : null);
const dayAt = (iso, tz) => (iso ? new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: tz }).format(new Date(iso)) : null);
/* A student by id, email or name (the whole name, the first name or part of it); active students first. */
export function findStudentIn(list, q) {
  const s = String(q || '').trim().toLowerCase();
  if (!s) return null;
  const all = [...list].sort((a, b) => (b.status === 'active') - (a.status === 'active')), name = x => String(x.name || '').toLowerCase();
  return all.find(x => x.id === s || String(x.email || '').toLowerCase() === s) || all.find(x => name(x) === s)
    || all.find(x => name(x).split(/\s+/)[0] === s.split(/\s+/)[0]) || all.find(x => name(x).includes(s)) || null;
}
export const findStudent = async q => findStudentIn(await listStudents(), q);
async function rodoLine(s, live) {
  const line = { id: s.id, name: s.name || 'No name yet', area: TRACKS[s.track]?.label, status: s.status, first_day: s.join_date || null, last_day: s.end_date || null };
  if (s.status !== 'active') return line;
  const r = await summary(s), tz = tzOf(s), l = live.get(s.id), t = r.today;
  return {
    ...line, time_zone: tz, programme_day: r.programme_day,
    today: { clocked_in: clockAt(t.clock_in, tz), clocked_out: clockAt(t.clock_out, tz), on_lunch: t.on_lunch, standup_sent: t.standup, end_of_day_note_sent: t.eod, blockers: t.blockers || null },
    tasks_done: r.tasks_done, tasks_due: r.tasks_due, videos_watched: r.videos_done, videos_total: r.videos_total,
    log_label: TRACKS[s.track]?.log.label, log_entries: r.logs_total, log_new: r.logs_new,
    online_now: !!l?.online, doing: l?.doing || null, last_seen: dayAt(l?.seen_at || s.last_seen_at, tz),
    latest: (l?.recent || []).map(x => ({ at: dayAt(x.at, tz), what: x.text })),
  };
}
const liveMap = async () => new Map((await liveStudents()).students.map(x => [x.id, x]));
/* Every student, one line each. */
export async function studentsForRodo() {
  const [list, live] = await Promise.all([listStudents(), liveMap()]);
  return Promise.all(list.map(s => rodoLine(s, live)));
}
/* One student in detail: today's standup and end-of-day note, today's tasks, the videos with Rodo's
   check-ins, and their log (bugs, reels or notes) with the team's answers. */
export async function studentForRodo(q) {
  const s = await findStudent(q);
  if (!s) return null;
  const line = await rodoLine(s, await liveMap());
  if (s.status !== 'active') return line;
  const tz = tzOf(s), date = localDate(new Date(), tz), pday = programmeDay(s.join_date, date), L = TRACKS[s.track].log;
  const [day, tasks, logs, progress, checks] = await Promise.all([getDay(s.id, date), listTasks(s.id), listLogs(s.id), videoProgress(s.id), videoChecks(s.id)]);
  const chat = c => (c ? { state: c.submitted_at ? `sent at ${clockAt(c.submitted_at, tz)}` : c.status === 'ready' ? 'written with BaseLattice, not sent yet' : 'started, not finished', ...(c.summary && { summary: c.summary }) } : 'not started');
  return {
    ...line, standup: chat(day.standup), end_of_day_note: chat(day.eod),
    today_tasks: tasks.filter(t => t.day === pday).map(t => ({ title: t.title, done: !!t.done_at })),
    videos: videosFor(s.track).map(v => ({ title: v.title, watched: !!progress[v.id]?.done_at, rodo_check: checks[v.id]?.done_at ? checks[v.id].verdict || 'done' : null })),
    log: logs.slice(0, 20).map(e => ({ title: e.fields?.[L.fields[0].key] || '', severity: e.fields?.severity || null, status: L.statuses?.[e.status] || e.status, reported: e.date, team_note: e.admin_note ? String(e.admin_note).slice(0, 240) : null })),
  };
}

export function installStudentAdminRoutes({ app, needAdmin }) {
  const send = fn => wrap(async (req, res) => {
    try { res.json(await fn(req, res)); }
    catch (e) { if (e.ownerMessage) return res.status(e.status).json({ error: e.message, ...(e.again && { again: true }) }); throw e; }
  });
  const student = async req => { const s = await getStudent(req.params.id); if (!s) fail(404, 'Student not found.'); return s; };
  const meta = () => ({
    tracks: Object.fromEntries(TRACK_KEYS.map(k => [k, { key: k, label: TRACKS[k].label, name: TRACKS[k].name, purpose: TRACKS[k].purpose, outcome: TRACKS[k].outcome, log: TRACKS[k].log, role: TRACKS[k].role, day_rate_inr: TRACKS[k].day_rate_inr, course: !!TRACKS[k].course, ...(TRACKS[k].course && { videos: videosFor(k).length }) }])),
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
    if (isCourse(s)) {
      const videos = await videoProgress(s.id);
      return {
        ...meta(), student: await summary(s), pay: null, stipend: null, payments: [], pay_methods: PAY_METHODS, days: [], tasks: [], logs: [],
        ask: { ...askState(s), max_usd: ASK.maxBudgetUsd, chats: [] },
        documents: s.course_completion ? { course: docLink(req, s.id, 'course') } : {},
        videos: videosFor(s.track).map(v => ({ id: v.id, title: v.title, seconds: v.seconds, progress: videos[v.id] || null, check: null })),
        // Each test with every attempt, and the trainer's key (right answers, criteria, model answers).
        quizzes: await quizzesForAdmin(s), quiz_key: quizKey(s),
        // Each assignment with every version, and the trainer's key (criteria and model answers).
        assignments: await workForAdmin(s), assignment_key: workKey(s),
        // The first chat with Rodo: every message, and Rodo's summary for planning the training.
        interview: await interviewForAdmin(s),
        // Today at work: every day's chat, its tasks and Rodo's summary, with ideas for training videos.
        workdays: await workdaysForAdmin(s),
      };
    }
    const [allDays, tasks, logs, videos, checks, asks, payments] = await Promise.all([listDays(s.id, 400), listTasks(s.id), listLogs(s.id), videoProgress(s.id), videoChecks(s.id), listAsks(s.id), listPayments(s.id)]);
    const days = allDays.slice(0, 60);
    // The pay shown is the offer that was sent (or, before that, what it would be). Earned so far: every finished day clocked, at its hourly rate.
    const worked = allDays.reduce((n, d) => n + (d.clock_out ? dayHours(d).worked_minutes : 0), 0);
    const payFor = o => ({ ...o, worked_minutes: worked, money: { ...moneyLabels(o), earned_so_far: money(Math.round(o.hourly_rate * worked / 60), o.currency || 'INR') } });
    return {
      ...meta(), student: await summary(s),
      pay: s.join_date && s.end_date ? payFor(s.offer || offerFor(s)) : null,
      // Stipend: earned, paid and still to pay, each payment with its receipt (newest first).
      stipend: await stipendFor(s, { days: allDays, payments }), payments: payments.map(p => publicPayment(req, s, p)).reverse(), pay_methods: PAY_METHODS,
      documents: { offer: docLink(req, s.id, 'offer'), ...(s.completion && { certificate: docLink(req, s.id, 'certificate'), report: docLink(req, s.id, 'report') }) },
      days: days.map(d => ({ ...d, ...dayHours(d) })),
      tasks: tasks.map(t => ({ ...t, date: dateOfDay(s.join_date, t.day) })), logs,
      // Ask Rodo: the budget, what is spent, and each chat's first question (the chats stay the student's).
      ask: { ...askState(s), max_usd: ASK.maxBudgetUsd, chats: asks.map(c => ({ title: c.title, questions: c.messages.filter(m => m.role === 'user').length, updated_at: c.updated_at })) },
      videos: videosFor(s.track).map(v => ({ id: v.id, title: v.title, seconds: v.seconds, progress: videos[v.id] || null, check: checks[v.id] || null })),
    };
  }));

  // Area, name, dates and hours, a private note, or end / restore access.
  app.post('/api/admin/students/:id', needAdmin, send(async req => {
    const s = await student(req), b = req.body || {};
    const set = readProfile(b, { required: false, current: s, dates: true });
    if ('track' in b) {
      if (!TRACKS[b.track]) fail(400, 'Unknown area.');
      if (!!TRACKS[b.track].course !== isCourse(s)) fail(400, isCourse(s) ? 'A learner on the free course stays on it. Invite them with another email for the internship.' : 'The free course is not an internship area. Invite the student with another email for it.');
      set.track = b.track;
    }
    if ('admin_note' in b) set.admin_note = text(b.admin_note, 3000);
    if ('ask_budget_usd' in b) {
      const usd = Number(b.ask_budget_usd);
      if (!Number.isFinite(usd) || usd < 0 || usd > ASK.maxBudgetUsd) fail(400, `The Ask BaseLattice budget is between $0 and $${ASK.maxBudgetUsd}.`);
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
  // Open their portal: a 2-minute link to the students portal as this student, read only.
  app.post('/api/admin/students/:id/view', needAdmin, send(async req => {
    const s = await student(req);
    if (s.status === 'invited') fail(400, 'The student has not set up their portal yet.');
    return { url: viewLink(req, s) };
  }));
  app.post('/api/admin/students/:id/resend', needAdmin, send(async req => {
    const s = await student(req);
    if (s.status === 'active') return newResetLink(req, s); // set up already: a link to choose a new password
    if (s.status === 'ended') await updateStudent(s.id, { status: 'invited' });
    return newInviteLink(req, s);
  }));

  // The offer, worked out again from the current dates and hours, and emailed again.
  app.post('/api/admin/students/:id/offer', needAdmin, send(async req => {
    const s = await student(req);
    if (isCourse(s)) fail(409, 'A learner on the free course has no internship letter.');
    if (!s.pass || !s.join_date || !s.end_date) fail(409, 'The internship letter is ready once the student opens the invite and accepts the terms. Send it after that.');
    const offer = await issueOffer(req, s, { updateStudent });
    return { offer: { ...offer, money: moneyLabels(offer) }, link: docLink(req, s.id, 'offer'), student: publicStudent(await getStudent(s.id)) };
  }));
  // Record a stipend payment: the student gets an email with the receipt. A mistake is cancelled, never deleted.
  app.post('/api/admin/students/:id/payments', needAdmin, send(async req => {
    if (isCourse(await student(req))) fail(409, 'There is no stipend on the free course.');
    const s = await student(req), p = await addPayment(req, s, req.body || {});
    return { payment: publicPayment(req, s, p), stipend: await stipendFor(s) };
  }));
  app.post('/api/admin/students/:id/payments/:pid/cancel', needAdmin, send(async req => {
    const s = await student(req), p = await cancelPayment(s, req.params.pid, req.body?.reason);
    return { payment: publicPayment(req, s, p), stipend: await stipendFor(s) };
  }));
  // Complete the internship: Rodo writes the contribution report, the certificate is issued and a thank-you email goes out.
  app.post('/api/admin/students/:id/complete', needAdmin, send(async req => {
    const s = await student(req);
    if (isCourse(s)) fail(409, 'The course certificate is issued by itself when every test is passed.');
    if (!s.pass) fail(409, 'This student has not set up their account yet.');
    if (s.completion && !req.body?.again) fail(409, 'The certificate was already issued. Send it again?', { again: true });
    const completion = await completeInternship(req, s, { listDays, listTasks, listLogs, dayHours, updateStudent });
    return { completion, certificate: docLink(req, s.id, 'certificate'), report: docLink(req, s.id, 'report'), student: publicStudent(await getStudent(s.id)) };
  }));

  // The free course: the team marks a written answer (0 to 5): one Rodo could not mark, or to change Rodo's mark.
  app.post('/api/admin/students/:id/quiz/:vid/:n', needAdmin, send(async req => {
    const s = await student(req);
    if (!isCourse(s)) fail(400, 'Only a learner on the free course takes tests.');
    await teamMarkQuiz(req, s, req.params.vid, req.params.n, req.body?.marks, req.body?.note);
    return { quizzes: await quizzesForAdmin(s), student: await summary(await getStudent(s.id)) };
  }));
  // Rodo writes the summary of the first chat again (one AI call), for instance when it could not at first.
  app.post('/api/admin/students/:id/interview/summary', needAdmin, send(async req => {
    const s = await student(req);
    if (!isCourse(s)) fail(400, 'Only a learner on the free course has the first chat.');
    await summarizeInterview(s, { again: true });
    return { interview: await interviewForAdmin(s) };
  }));
  // Rodo writes the summary of a day at work again (one AI call), for a day left open or one he could not sum up.
  app.post('/api/admin/students/:id/workday/:date/summary', needAdmin, send(async req => {
    const s = await student(req);
    if (!isCourse(s)) fail(400, 'Only a learner on the free course tells BaseLattice about their day at work.');
    await summarizeWorkday(s, req.params.date, { again: true, updateStudent });
    return { workdays: await workdaysForAdmin(await getStudent(s.id)) };
  }));
  // The learner's plan (students-coach.js): the people they work with, about their work, notes for Rodo
  // (never shown to them) and the tasks; with review, Rodo goes through it with them when they next open the portal.
  app.post('/api/admin/students/:id/plan', needAdmin, send(async req => {
    const s = await student(req);
    if (!isCourse(s)) fail(400, 'Only a learner on the free course has a plan with BaseLattice.');
    return { plan: await savePlanForStudent(s, req.body || {}) };
  }));
  // and an assignment (0 to 10): one Rodo could not mark, or to change Rodo's mark.
  app.post('/api/admin/students/:id/work/:aid/:n', needAdmin, send(async req => {
    const s = await student(req);
    if (!isCourse(s)) fail(400, 'Only a learner on the free course has assignments.');
    await teamMarkWork(s, req.params.aid, req.params.n, req.body?.marks, req.body?.note);
    return { assignments: await workForAdmin(s), student: await summary(await getStudent(s.id)) };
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
  // Live now: every active student, what they are doing (from the portal's check-ins), their day, and
  // their latest actions. The admin page asks again every 15 seconds.
  app.get('/api/admin/students-live', needAdmin, send(async () => liveStudents()));
  // Messages to students: they pop up in every open portal within a minute, no refresh.
  app.get('/api/admin/student-notices', needAdmin, send(async () => {
    const [notices, students] = await Promise.all([listNotices(), listStudents()]);
    const active = students.filter(s => s.status === 'active');
    return { notices: notices.slice(0, 30).map(n => ({ ...n, live: !n.ended_at && Date.parse(n.expires_at) > Date.now(), of: n.to === 'all' ? active.length : 1 })), hours: Object.keys(NOTICE_HOURS), students: active.map(s => ({ id: s.id, name: s.name || s.email })) };
  }));
  // "email": true sends it by email too (admin → Message students, "Also email it").
  app.post('/api/admin/student-notices', needAdmin, send(async req => {
    const notice = await addNotice(req.body || {});
    return req.body?.email === true ? { notice, email: await emailNotice(notice, req) } : { notice };
  }));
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
