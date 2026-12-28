/* STUDENTS module: the students portal (students.baselattice.com) and the data behind it.
   The admin invites a student by email (server/admin-students.js). The single-use link opens the
   portal (phone, tablet or computer), where the student fills in their joining and end dates and daily hours and
   chooses a password. The programme is one week at most (DAY.maxDays), Monday to Friday plus the
   joining day if it falls on a weekend. Every day (10:00–17:00): clock in, standup with Rodo, lunch
   13:00–14:00, end-of-day note by 16:30, clock out. Worked time counts inside 10:00–13:00 and
   14:00–17:00 only (3 + 3 hours; dayHours). A QA student makes test businesses on their own with
   "Get my onboarding link" (makeTestBusiness: a real one-use invite to /start, capped per day). The portal also shows the week's plan and tasks, the onboarding videos, the reading
   documents (students-readings.js) and the student's log (bugs for QA, reels for Content, notes for Tech).

   Mobile first (20 Dec 2026): the portal works on any phone, tablet or computer.

   The free course (24 Dec 2026): a student invited to a course area (Paid marketing) is a course
   learner (mode 'course'). They get one email with their link at once, choose a password and watch
   the course videos, with a test after each one (students-quizzes.js), and do the course's assignments,
   real work marked by Rodo (students-assignments.js). Learners invited from 24 Dec 2026 first have a
   chat with Rodo about their work (students-interview.js); video 1 opens after it. Every day they can tell
   Rodo the tasks they got at work, and he helps with each one (Today at work, students-workday.js). No dates, internship letter,
   terms, tasks, log, suggestions, Ask Rodo, clock or stipend: those routes refuse them (COURSE_ONLY).

   Storage (one table, see store.js):
     STUDENT / <id>                    profile, password hash, session epoch, pay (country, currency, hourly rate)
     STUDENT_EMAIL / <sha256 email>    which student an email belongs to
     STUDENT_LINK / <sha256 token>     single-use invite link (expires through TTL)
     STUDENT_RESET / <sha256 token>    single-use link to choose a new password (1 hour, TTL)
     ST#<id> / DAY#<yyyy-mm-dd>        that day: clock times, standup chat and summary, end-of-day note
     ST#<id> / TASK#<task id>          a task on a programme day (1 = joining day, working days only);
                                       plan_key when Rodo gave it from NEXT_TASKS
     ST#<id> / LOG#<entry id>          a bug, reel or tech note
     ST#<id> / SUG#<entry id>          a suggestion (any area)
     ST#<id> / NOTICE#<notice id>      when the student saw a message from the team
     STUDENT_NOTICE / <notice id>      a message from the team (everyone or one student; live until expires_at)
     ST#<id> / SHOT#<entry id>#<n>     a screenshot on a log entry (1–3; the entry lists them in shots)
     ST#<id> / ASK#<chat id>           an Ask Rodo chat (the spend is ask_spent_usd on the STUDENT row)
     ST#<id> / VIDEO#<video id>        onboarding video progress
     ST#<id> / VCHECK#<video id>       Rodo's check-in after each video
     ST#<id> / QUIZ#<video id>         a course learner's tests on a video (students-quizzes.js)
     ST#<id> / QUIZHELP#<video id>     what they asked Rodo about that test's questions ("Explain this question")
     QUIZHELP / <video>#<question>#<hash>  Rodo's explanation of a test question, the same for every learner
     ST#<id> / WORK#<assignment id>    a course learner's assignment, every version and its marks (students-assignments.js)
     ST#<id> / INTERVIEW               a course learner's first chat with Rodo and its summary for the team (students-interview.js)
     ST#<id> / ATWORK#<yyyy-mm-dd>     a course learner's day at work told to Rodo: the chat, the tasks and the team's summary (students-workday.js)
     ST#<id> / PLAN                    a course learner's plan: their work tasks across the days, and the team's plan and notes for Rodo (students-coach.js)
     ST#<id> / BIZ#<invite code>       a test business the student made (name, link, when)
     ST#<id> / PAY#<payment id>        a stipend payment and its receipt (cancelled, never deleted)
   Deleting a student (deleteStudent) removes all of these; AI cost records (CALLS#<month>) stay. */
import crypto from 'node:crypto';
import { config } from './config.js';
import * as store from './store.js';
import { ConditionFailed } from './kv.js';
import { assistantCall } from './ai.js';
import { LimitError } from './errors.js';
import { sendStudentInvite, sendStudentCourseInvite, sendStudentScheduled, sendStudentReset, sendStudentMessage } from './mail.js';
import { wrap, baseUrl, limited, cookieOpts } from './http.js';
import { ISSUER, ASK, AI_PER_DAY, COURSE, SUGGESTIONS, TERMS_VERSION, termsFor, TRACKS, TRACK_KEYS, DAY, WEEK_ONE, NEXT_TASKS, TIME_ZONE, DEFAULT_STUDENT_TZ, INVITE_SEND_AT, STUDENT_MEDIA, PAY_COUNTRIES, PAY_METHODS } from './students-plan.js';
import { videosFor, videoNo } from './students-videos.js';
import { privateLinks } from './students-media.js';
import { VIDEO_SCRIPTS } from './students-video-scripts.js';
import { readingList, readingById, readingFor } from './students-readings.js';
import { issueOffer, sendDayThanks, sendReceipt, readDocToken, documentFor, docLink, offerFor, money } from './students-docs.js';
import { hasQuiz, quizGates, quizRows, quizBrief, openQuiz, takeQuiz, remarkQuiz, helpQuiz } from './students-quizzes.js';
import { assignmentsFor, workRows, workList, openWork, sendWork, remarkWork } from './students-assignments.js';
import { interviewPending, openInterview, interviewTurn, finishInterview, summarizeInterview } from './students-interview.js';
import { workdayBrief, openWorkday, openPastDay, workdayTurn, finishWorkday, summarizeWorkday, saveWorkdaySettings, sendDueWorkdayReminders, zoneOf, zoneName, validZone } from './students-workday.js';

const kv = store.studentsKV;
export const STUDENT_COOKIE = 'bl_student';
const SESSION_DAYS = 14, INVITE_DAYS = 7;
const CHAT_TURNS = 12, MSG_CHARS = 1500;

/* ---------- small helpers ---------- */
export const fail = (status, message, extra = {}) => { throw Object.assign(new Error(message), { status, ownerMessage: true, ...extra }); };
const text = (v, max) => String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, max);
const nowIso = () => new Date().toISOString();
const strip = it => { if (!it) return null; const { pk, sk, ttl, ...rest } = it; return rest; };
const newId = () => Date.now().toString(36) + crypto.randomBytes(4).toString('hex');
export const normEmail = e => String(e || '').trim().toLowerCase();
export const validEmail = e => /^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,}$/i.test(e);
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const validDate = d => DATE.test(d) && !Number.isNaN(Date.parse(`${d}T00:00:00Z`)) && new Date(`${d}T00:00:00Z`).toISOString().startsWith(d);

/* Dates and times in a time zone: the student's own (tzOf), or the programme's (UAE) by default. */
// A course learner's own zone comes from their browser (students-workday.js); everyone else's from their pay country.
export const tzOf = s => zoneOf(s);
const parts = (d = new Date(), tz = TIME_ZONE) => Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', weekday: 'short' }).formatToParts(d).map(p => [p.type, p.value]));
export const localDate = (d = new Date(), tz) => { const p = parts(d, tz); return `${p.year}-${p.month}-${p.day}`; };
export const localTime = (d = new Date(), tz) => { const p = parts(d, tz); return `${p.hour}:${p.minute}`; };
const weekday = date => new Date(`${date}T12:00:00Z`).getUTCDay(); // 0 Sunday … 6 Saturday
const isWorkday = date => ![0, 6].includes(weekday(date));
/* A working day for one student: Monday to Friday, and the joining day even on a weekend. */
const works = (date, joinDate) => date === joinDate || isWorkday(date);
const addDays = (date, n) => new Date(Date.parse(`${date}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
/* Programme day: 1 on the joining date (or the first working day after it), counting working days only. */
export function programmeDay(joinDate, date = localDate()) {
  if (!joinDate || !validDate(joinDate) || date < joinDate) return 0;
  let n = 0;
  for (let d = joinDate; d <= date; d = addDays(d, 1)) if (works(d, joinDate)) n++;
  return n;
}
export function dateOfDay(joinDate, n) {
  if (!joinDate || n < 1) return null;
  let d = joinDate, k = 0;
  for (let i = 0; i < 400; i++, d = addDays(d, 1)) if (works(d, joinDate) && ++k === n) return d;
  return null;
}
/* Clocking in, the standup and the end-of-day note work only on the student's programme days: from
   the joining date to the end date, Monday to Friday (and the joining day). Says why not, or null. */
export function offDay(s, date, what = 'clock') {
  if (!s?.join_date) return null;
  const then = what === 'clock' ? `You can clock in from ${s.start_time || DAY.start} that day.` : what === 'standup' ? 'Your first standup is that morning.' : 'Your first end-of-day note is that afternoon.';
  if (date < s.join_date) return `Your internship starts on ${dayLabel(s.join_date)}. ${then}`;
  if (s.end_date && date > s.end_date) return `Your internship ended on ${dayLabel(s.end_date)}. Thank you for your work.`;
  if (works(date, s.join_date)) return null;
  let next = addDays(date, 1);
  while (!works(next, s.join_date)) next = addDays(next, 1);
  return s.end_date && next > s.end_date ? `Your internship ended on ${dayLabel(s.end_date)}. Thank you for your work.` : `Today is not a working day. See you on ${dayLabel(next)}.`;
}
const minutesBetween = (a, b) => Math.max(0, Math.round((Date.parse(b) - Date.parse(a)) / 60e3));
const hhmm = t => { const [h, m] = String(t).split(':').map(Number); return h * 60 + m; };
const asHhmm = n => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;
/* A local (UAE) date and time as epoch milliseconds. */
export function localMs(date, time, tz = TIME_ZONE) {
  const noon = Date.parse(`${date}T12:00:00Z`), p = parts(new Date(noon), tz);
  const offset = Date.parse(`${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}:00Z`) - noon;
  return Date.parse(`${date}T${time}:00Z`) - offset;
}
/* The programme is one week, Monday to Friday. The admin picks the Monday; the Friday follows. */
const mondayOf = date => addDays(date, -((weekday(date) + 6) % 7));
export const endOf = join => addDays(join, 4);
export const nextMonday = tz => { const t = localDate(new Date(), tz); return weekday(t) === 1 ? t : addDays(t, (8 - weekday(t)) % 7); };
export const dayLabel = d => new Date(`${d}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
function checkStart(join, tz) {
  if (!validDate(String(join || ''))) fail(400, 'Choose the Monday the internship starts.');
  if (weekday(join) !== 1) fail(400, `The internship runs Monday to Friday, so it starts on a Monday. ${dayLabel(join)} is not a Monday.`, { code: 'monday' });
  if (join < mondayOf(localDate(new Date(), tz))) fail(400, 'Choose this week’s Monday or a later one.');
}
/* The paid blocks of a day: from the starting time to lunch, and from the end of lunch to the
   finishing time (10:00–13:00 and 14:00–17:00 by default: 3 + 3 hours). */
export function workBlocks(start = DAY.start, end = DAY.end) {
  const lunchAt = hhmm(DAY.lunchAt), back = lunchAt + DAY.lunchMinutes, s = hhmm(start), e = hhmm(end);
  return [[s, Math.min(e, lunchAt)], [Math.max(s, back), e]].filter(([a, b]) => b > a).map(([a, b]) => [asHhmm(a), asHhmm(b)]);
}

/* ---------- passwords and sessions ---------- */
const scrypt = (password, salt) => new Promise((ok, no) => crypto.scrypt(password, salt, 64, { N: 16384, r: 8, p: 1 }, (e, k) => (e ? no(e) : ok(k))));
async function hashPassword(password) { const salt = crypto.randomBytes(16); return `s1$${salt.toString('base64url')}$${(await scrypt(password, salt)).toString('base64url')}`; }
async function checkPassword(password, stored) {
  const [kind, salt, hash] = String(stored || '').split('$');
  if (kind !== 's1' || !salt || !hash) { await scrypt(password || 'x', 'no-password-set'); return false; }
  const key = await scrypt(password, Buffer.from(salt, 'base64url')), want = Buffer.from(hash, 'base64url');
  return key.length === want.length && crypto.timingSafeEqual(key, want);
}
const sign = v => crypto.createHmac('sha256', config.sessionSecret).update(`student:${v}`).digest('base64url');
const same = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
function setSession(res, s) {
  const exp = String(Date.now() + SESSION_DAYS * 864e5), v = `${s.id}.${exp}.${s.epoch}`;
  res.cookie(STUDENT_COOKIE, `${v}.${sign(v)}`, { ...cookieOpts, maxAge: SESSION_DAYS * 864e5 });
}
async function sessionStudent(req) {
  const [id, exp, epoch, mac] = String(req.cookies?.[STUDENT_COOKIE] || '').split('.');
  if (!id || !exp || !epoch || !mac || !(Number(exp) > Date.now()) || !same(mac, sign(`${id}.${exp}.${epoch}`))) return null;
  const s = await getStudent(id);
  return s && s.status === 'active' && s.epoch === epoch ? s : null;
}
/* View as the student: the admin presses "Open their portal" and gets a link that works for 2
   minutes. Opening it sets a separate view cookie (an hour), so the admin sees the portal exactly as
   the student does, read only: every change is refused, and nothing counts as the student's
   activity. The student's own sign-in is never touched. */
const VIEW_COOKIE = 'bl_student_view', VIEW_LINK_MS = 2 * 60e3, VIEW_MS = 60 * 60e3;
const viewSign = (kind, v) => crypto.createHmac('sha256', config.sessionSecret).update(`student-${kind}:${v}`).digest('base64url');
export function viewLink(req, student) {
  const v = `${student.id}.${Date.now() + VIEW_LINK_MS}`;
  return `${studentsUrl(req)}?view=${encodeURIComponent(`${v}.${viewSign('view-link', v)}`)}`;
}
function readView(raw, kind) {
  const [id, exp, mac] = String(raw || '').split('.');
  return id && exp && mac && Number(exp) > Date.now() && same(mac, viewSign(kind, `${id}.${exp}`)) ? id : null;
}
async function viewStudent(req) {
  const id = readView(req.cookies?.[VIEW_COOKIE], 'view');
  const s = id && await getStudent(id);
  return s && s.status !== 'invited' ? s : null;
}

/* ---------- students ---------- */
export async function getStudent(id) { return typeof id === 'string' && /^[a-z0-9]{8,40}$/.test(id) ? strip(await kv.get('STUDENT', id, { consistent: true })) : null; }
export const listStudents = async () => (await kv.query('STUDENT')).map(strip).sort((a, b) => (b.invited_at || '').localeCompare(a.invited_at || ''));
const studentForEmail = async email => (await kv.get('STUDENT_EMAIL', store.sha256(normEmail(email)), { consistent: true }))?.id || null;
export async function updateStudent(id, set, remove = []) { return strip(await kv.update('STUDENT', id, { set: { ...set, updated_at: nowIso() }, remove }, [{ exists: true }])); }
const studentsUrl = req => (config.studentsUrl || `${baseUrl(req)}/students`).replace(/\/$/, '');
/* What a student sees of themself (never the password hash or the session epoch). */
export const publicStudent = s => s && (({ pass, epoch, reset_hash, ...rest }) => ({ ...rest, has_password: !!pass }))(s);
/* A learner on the free course (no internship): see the note at the top. */
export const isCourse = s => s?.mode === 'course';
/* A course that is only watched (TRACKS[track].watch, Under the hood): every video open, no tests. */
export const isWatch = s => isCourse(s) && !!TRACKS[s.track]?.watch;

/* Create (or re-invite) a student and make a fresh single-use link. Returns { student, link, email }. */
export async function inviteStudent(req, { email, name, track, join_date, pay }) {
  email = normEmail(email);
  if (!validEmail(email)) fail(400, 'Enter a valid email address.');
  if (!TRACKS[track]) fail(400, `Choose an area: ${TRACK_KEYS.join(', ')}.`);
  if (TRACKS[track].course) return inviteCourse(req, { email, name, track });
  pay = pay ? readPay(pay) : null;
  // Monday to Friday, in the student's own time zone. With no date given: the next Monday (today if it is one).
  const tz = tzOf({ pay });
  if (join_date) checkStart(join_date, tz);
  join_date = join_date || nextMonday(tz);
  const end_date = endOf(join_date);
  let student = await getStudent(await studentForEmail(email));
  if (student && student.status === 'active') fail(409, `${email} already has an active student account. Open it to resend a link or change the area.`);
  if (isCourse(student)) fail(409, `${email} is on the free course. Use another email for the internship, or delete that student first.`);
  const at = nowIso();
  if (!student) {
    student = {
      id: newId(), email, name: text(name, 80), track, status: 'invited', invited_at: at, updated_at: at,
      join_date, end_date, start_time: DAY.start, end_time: DAY.end, lunch_minutes: DAY.lunchMinutes,
      intentions: {}, epoch: store.randomToken(9), ...(pay && { pay }),
    };
    try { await kv.put({ pk: 'STUDENT_EMAIL', sk: store.sha256(email), id: student.id }, { ifNotExists: true }); }
    catch (e) { if (e instanceof ConditionFailed) fail(409, 'This email was just invited. Reload the list.'); throw e; }
    await kv.put({ pk: 'STUDENT', sk: student.id, ...student });
    // The first week's plan for their area, copied in so the admin can change it per student.
    for (const t of WEEK_ONE[track]) await putTask(student.id, { ...t, source: 'plan' });
  } else {
    student = await updateStudent(student.id, { name: text(name, 80) || student.name, track, status: 'invited', invited_at: at, start_time: DAY.start, end_time: DAY.end, lunch_minutes: DAY.lunchMinutes, join_date, end_date, ...(pay && { pay }) });
  }
  // The welcome email waits for 9:55 on the first Monday, in the student's time. Until then they get
  // a short "your account is ready" email saying when it comes. Past that moment it goes at once.
  const due = inviteDueAt(student);
  if (due <= Date.now()) return { student, ...(await newInviteLink(req, student)) };
  const out = await newInviteLink(req, student, { send: false });
  const notice = await sendStudentScheduled({ to: student.email, name: student.name, track: TRACKS[student.track]?.name, start: dayLabel(join_date), end: dayLabel(end_date), at: '9:55 am', zone: zoneLabel(student), site: config.publicUrl || baseUrl(req) });
  student = await updateStudent(student.id, { delivery: { sent: false, scheduled_for: new Date(due).toISOString(), notice_sent: notice.sent === true, ...(notice.reason && { reason: String(notice.reason).slice(0, 300) }), at: nowIso() } });
  return { student, ...out, scheduled_for: new Date(due).toISOString() };
}
/* A course learner: no dates, pay or tasks, and the email with their link goes at once. */
async function inviteCourse(req, { email, name, track }) {
  let student = await getStudent(await studentForEmail(email));
  if (student && student.status === 'active') fail(409, `${email} already has an active student account. Open it to resend a link.`);
  if (student && !isCourse(student)) fail(409, `${email} is an intern. Use another email for the free course, or delete that student first.`);
  const at = nowIso();
  if (!student) {
    student = { id: newId(), email, name: text(name, 80), track, mode: 'course', status: 'invited', invited_at: at, updated_at: at, intentions: {}, epoch: store.randomToken(9), interview_first: !TRACKS[track].watch };
    try { await kv.put({ pk: 'STUDENT_EMAIL', sk: store.sha256(email), id: student.id }, { ifNotExists: true }); }
    catch (e) { if (e instanceof ConditionFailed) fail(409, 'This email was just invited. Reload the list.'); throw e; }
    await kv.put({ pk: 'STUDENT', sk: student.id, ...student });
  } else {
    // Not set up yet: they start with the chat with Rodo too.
    student = await updateStudent(student.id, { name: text(name, 80) || student.name, track, status: 'invited', invited_at: at, ...(!student.setup_at && { interview_first: !TRACKS[track].watch }) });
  }
  return { student, ...(await newInviteLink(req, student)) };
}
/* When the welcome email goes: 9:55 on the first day, in the student's own time. */
export const inviteDueAt = s => s.join_date ? localMs(s.join_date, INVITE_SEND_AT, tzOf(s)) : 0;
export const zoneLabel = s => `${isCourse(s) && validZone(s.time_zone) ? zoneName(s.time_zone) : PAY_COUNTRIES[s?.pay?.country]?.name || 'India'} time`;
/* Create the single-use link, and email it now (send) or keep it for the 9:55 email. */
export async function newInviteLink(req, student, { send = true } = {}) {
  const token = store.randomToken(24), expires = Math.max(Date.now(), inviteDueAt(student)) + INVITE_DAYS * 864e5;
  // Only the newest link works: the student row names its hash.
  const hash = store.sha256(token);
  await kv.put({ pk: 'STUDENT_LINK', sk: hash, id: student.id, expires_at: new Date(expires).toISOString(), ttl: Math.ceil(expires / 1000) + 86400 });
  await updateStudent(student.id, { link_hash: hash, link_expires_at: new Date(expires).toISOString() });
  const link = `${studentsUrl(req)}?invite=${encodeURIComponent(token)}`, site = config.publicUrl || baseUrl(req);
  if (!send) {
    // Kept on the row only until the 9:55 email goes (sendDueStudentMail); a new link replaces it.
    await updateStudent(student.id, { invite_pending: { link, site }, invite_claim: 0 });
    return { link, email: { sent: false, scheduled: true }, expires_at: new Date(expires).toISOString() };
  }
  const email = isCourse(student)
    ? await sendStudentCourseInvite({ to: student.email, name: student.name, link, expiresAt: expires, course: TRACKS[student.track]?.name, videos: videosFor(student.track).length, assignments: assignmentsFor(student).length, chatFirst: !!student.interview_first, watch: !!TRACKS[student.track]?.watch, site })
    : await sendStudentInvite({ to: student.email, name: student.name, link, expiresAt: expires, track: TRACKS[student.track]?.name, site, firstDay: dayLabel(student.join_date || localDate()) });
  await updateStudent(student.id, { delivery: { sent: email.sent === true, ...(email.reason && { reason: String(email.reason).slice(0, 300) }), at: nowIso() } }, ['invite_pending']);
  return { link, email, expires_at: new Date(expires).toISOString() };
}
/* Every few minutes (the students app's timer, server/lambda.js): send the welcome emails that are
   due. invite_claim stops two runs sending the same email. */
export async function sendDueStudentMail(now = Date.now()) {
  let sent = 0;
  const students = await listStudents();
  for (const s of students) {
    if (s.status !== 'invited' || !s.invite_pending?.link || inviteDueAt(s) > now) continue;
    try { await kv.update('STUDENT', s.id, { set: { invite_claim: 1 } }, [{ attr: 'invite_claim', missingOrLte: 0 }]); }
    catch (e) { if (e instanceof ConditionFailed) continue; throw e; }
    const r = await sendStudentInvite({ to: s.email, name: s.name, link: s.invite_pending.link, expiresAt: Date.parse(s.link_expires_at), track: TRACKS[s.track]?.name, site: s.invite_pending.site, firstDay: dayLabel(s.join_date) });
    await updateStudent(s.id, { delivery: { sent: r.sent === true, ...(r.reason && { reason: String(r.reason).slice(0, 300) }), at: nowIso() } }, ['invite_pending']);
    sent++;
  }
  // and, for the free course, the evening reminder to tell Rodo about the day at work (students-workday.js).
  const portal = config.studentsUrl || (config.publicUrl ? `${config.publicUrl.replace(/\/$/, '')}/students` : '');
  const { sent: reminders } = await sendDueWorkdayReminders({ students, send: sendStudentMessage, portal, now });
  return { sent, reminders };
}
/* Delete a student and everything stored for them. First the row gets a new session epoch and
   loses its invite link, so open portal sessions and unused invite links stop working at once even
   if a later step fails (the delete can then be run again). AI cost records are kept. */
export async function deleteStudent(s) {
  await updateStudent(s.id, { epoch: store.randomToken(9) }, ['link_hash', 'link_expires_at']);
  if (s.link_hash) await kv.del('STUDENT_LINK', s.link_hash);
  if (s.reset_hash) await kv.del('STUDENT_RESET', s.reset_hash);
  for (const it of await kv.query(`ST#${s.id}`, { consistent: true })) await kv.del(it.pk, it.sk);
  await kv.del('STUDENT_EMAIL', store.sha256(normEmail(s.email)), [{ attr: 'id', eq: s.id }]).catch(e => { if (!(e instanceof ConditionFailed)) throw e; });
  await kv.del('STUDENT', s.id);
}

/* Forgot password: a one-use link, for an hour, to choose a new one. Only the newest works (reset_hash
   on the row). Asked for by the student (POST /api/student/forgot) or sent by the team (admin Resend). */
const RESET_MINUTES = 60;
export async function newResetLink(req, student, { send = true } = {}) {
  const token = store.randomToken(24), hash = store.sha256(token), expires = Date.now() + RESET_MINUTES * 60e3;
  await kv.put({ pk: 'STUDENT_RESET', sk: hash, id: student.id, expires_at: new Date(expires).toISOString(), ttl: Math.ceil(expires / 1000) + 86400 });
  await updateStudent(student.id, { reset_hash: hash });
  const link = `${studentsUrl(req)}?reset=${encodeURIComponent(token)}`;
  const email = send ? await sendStudentReset({ to: student.email, name: student.name, link, expiresAt: expires, site: config.publicUrl || baseUrl(req) }) : { sent: false };
  return { link, email, expires_at: new Date(expires).toISOString(), reset: true };
}
async function resetFor(token) {
  const hash = store.sha256(String(token || ''));
  const row = await kv.get('STUDENT_RESET', hash, { consistent: true });
  if (!row || Date.parse(row.expires_at) <= Date.now()) return null;
  const s = await getStudent(row.id);
  return s && s.reset_hash === hash && s.status === 'active' ? s : null;
}
const RESET_GONE = 'This link has expired or was already used. Ask for a new one from the sign-in page.';

async function inviteFor(token) {
  const hash = store.sha256(String(token || ''));
  const row = await kv.get('STUDENT_LINK', hash, { consistent: true });
  if (!row || Date.parse(row.expires_at) <= Date.now()) return null;
  const s = await getStudent(row.id);
  return s && s.link_hash === hash && s.status !== 'ended' ? s : null;
}

/* ---------- days: clock times, standup and end-of-day note ---------- */
const dayKey = date => `DAY#${date}`;
export const getDay = async (id, date) => strip(await kv.get(`ST#${id}`, dayKey(date), { consistent: true })) || { date };
export const listDays = async (id, limit = 60) => (await kv.query(`ST#${id}`, { begins: 'DAY#', desc: true, limit, consistent: true })).map(strip);
/* Save a day only if nobody changed it since it was read (two tabs, a double click). */
async function saveDay(id, day, set) {
  const rev = (day.rev || 0) + 1;
  try { return strip(await kv.update(`ST#${id}`, dayKey(day.date), { set: { ...set, date: day.date, rev, updated_at: nowIso() } }, day.rev ? [{ attr: 'rev', eq: day.rev }] : [{ attr: 'rev', missingOrLte: 0 }])); }
  catch (e) { if (e instanceof ConditionFailed) fail(409, 'This day was changed in another window. Reload and try again.'); throw e; }
}
/* Worked time: the clocked time, less lunch. A day that stored its blocks at clock-in (from 20 Dec
   2026) counts only the time inside them, so 10:00–13:00 and 14:00–17:00 make 6 hours at most.
   Older days keep the plain count they were paid on. */
export function dayHours(d) {
  if (!d?.clock_in) return { worked_minutes: 0, lunch_minutes: 0 };
  const end = d.clock_out || nowIso();
  const lunch = d.lunch_out ? minutesBetween(d.lunch_out, d.lunch_in || (d.clock_out ? d.clock_out : nowIso())) : 0;
  if (!Array.isArray(d.blocks)) return { worked_minutes: Math.max(0, minutesBetween(d.clock_in, end) - lunch), lunch_minutes: lunch };
  const overlap = (a, b, c, e) => Math.max(0, Math.min(b, e) - Math.max(a, c));
  const inAt = Date.parse(d.clock_in), outAt = Date.parse(end);
  const lo = d.lunch_out ? Date.parse(d.lunch_out) : 0, li = d.lunch_out ? Date.parse(d.lunch_in || end) : 0;
  let ms = 0;
  for (const [a, b] of d.blocks) {
    const from = localMs(d.date, a, d.tz || TIME_ZONE), to = localMs(d.date, b, d.tz || TIME_ZONE);
    ms += overlap(inAt, outAt, from, to) - (d.lunch_out ? overlap(Math.max(lo, inAt), Math.min(li, outAt), from, to) : 0);
  }
  return { worked_minutes: Math.max(0, Math.round(ms / 60e3)), lunch_minutes: lunch };
}
const CLOCK = {
  in: { need: d => !d.clock_in, field: 'clock_in', no: 'You already clocked in today.' },
  lunch_out: { need: d => d.clock_in && !d.lunch_out && !d.clock_out, field: 'lunch_out', no: 'Clock in first (lunch can be taken once a day).' },
  lunch_in: { need: d => d.lunch_out && !d.lunch_in, field: 'lunch_in', no: 'You are not on lunch.' },
  out: { need: d => d.clock_in && !d.clock_out && (!d.lunch_out || d.lunch_in), field: 'clock_out', no: 'Clock in first, and end lunch before clocking out.' },
};
export async function clock(id, action, s = {}) {
  const c = CLOCK[action];
  if (!c) fail(400, 'Unknown clock action.');
  const tz = tzOf(s), date = localDate(new Date(), tz);
  // A day starts only on a programme day (lunch and clocking out finish a day already started).
  const off = action === 'in' && offDay(s, date);
  if (off) fail(409, off);
  const day = await getDay(id, date);
  if (!c.need(day)) fail(409, c.no);
  // Clocking in keeps the day's paid blocks with the day, so later changes to the hours don't rewrite it.
  return saveDay(id, day, { [c.field]: nowIso(), ...(action === 'in' && { blocks: workBlocks(DAY.start, DAY.end), tz }) });
}

/* ---------- tasks ---------- */
const TASK_FIELDS = { title: 200, detail: 2000, at: 20 };
export async function putTask(id, t) {
  const task = { id: t.id || newId(), day: Math.max(1, Math.min(400, Math.floor(Number(t.day) || 1))), title: text(t.title, 200), detail: text(t.detail, 2000), ...(t.at && { at: text(t.at, 20) }), source: t.source || 'admin', created_at: t.created_at || nowIso(), ...(t.done_at && { done_at: t.done_at }), ...(t.plan_key && { plan_key: text(t.plan_key, 60) }) };
  if (!task.title) fail(400, 'Give the task a title.');
  await kv.put({ pk: `ST#${id}`, sk: `TASK#${task.id}`, ...task });
  return task;
}
export const listTasks = async id => (await kv.query(`ST#${id}`, { begins: 'TASK#', consistent: true })).map(strip).sort((a, b) => a.day - b.day || (a.at || '99').localeCompare(b.at || '99') || a.created_at.localeCompare(b.created_at));
export async function getTask(id, tid) { return /^[a-z0-9]{8,40}$/.test(tid) ? strip(await kv.get(`ST#${id}`, `TASK#${tid}`, { consistent: true })) : null; }
export async function editTask(id, tid, b) {
  const t = await getTask(id, tid);
  if (!t) fail(404, 'Task not found.');
  const set = {};
  for (const [k, max] of Object.entries(TASK_FIELDS)) if (k in b) set[k] = text(b[k], max);
  if ('day' in b) set.day = Math.max(1, Math.min(400, Math.floor(Number(b.day) || 1)));
  if ('done' in b) set.done_at = b.done ? (t.done_at || nowIso()) : undefined;
  if (set.title === '') fail(400, 'Give the task a title.');
  return strip(await kv.update(`ST#${id}`, `TASK#${tid}`, { set, remove: 'done' in b && !b.done ? ['done_at'] : [] }, [{ exists: true }]));
}
export const deleteTask = (id, tid) => kv.del(`ST#${id}`, `TASK#${tid}`);
/* Rodo gives the next task: once every task planned up to today is ticked, the first task from the
   area's NEXT_TASKS list the student has not had yet goes on today. No AI call, so no AI cost. */
export async function nextTask(s) {
  const pday = Math.max(1, programmeDay(s.join_date, localDate(new Date(), tzOf(s)))), tasks = await listTasks(s.id);
  const open = tasks.filter(t => t.day <= pday && !t.done_at);
  if (open.length) fail(409, `Finish today’s tasks first. Still open: ${open.map(t => `“${t.title}”`).slice(0, 3).join(', ')}${open.length > 3 ? ` and ${open.length - 3} more` : ''}.`);
  const had = new Set(tasks.map(t => t.plan_key).filter(Boolean));
  const next = (NEXT_TASKS[s.track] || []).find(t => !had.has(t.key));
  if (!next) fail(404, 'BaseLattice has no more tasks in the list. Say what you would like to work on in your end-of-day note, and the team will add more.');
  return putTask(s.id, { title: next.title, detail: next.detail, day: pday, source: 'rodo', plan_key: next.key });
}

/* ---------- test businesses: "Get my onboarding link" ----------
   A student makes a real one-use invite to the owner sign-up (/start?code=…), the same kind the
   admin makes, without waiting for the team. The name always starts with "TEST – " so the team can
   tell test businesses apart, and each invite carries an AI budget, so testing cannot run up cost.
   Two a day (20 Dec 2026): enough for QA's plan (a new business on days 1, 3 and 4), and cost stays capped.
   No email: the link shows in the portal. */
export const BIZ_PER_DAY = 2, BIZ_BUDGET_USD = 3, BIZ_DAYS = 14;
export const listBusinesses = async id => (await kv.query(`ST#${id}`, { begins: 'BIZ#', consistent: true })).map(strip).sort((a, b) => b.created_at.localeCompare(a.created_at));
const ownerSite = req => (config.publicUrl || baseUrl(req)).replace(/\/$/, '');
export async function makeTestBusiness(req, s, name) {
  name = text(name, 100).replace(/^\s*test\s*[–—-]\s*/i, '');
  if (!name) fail(400, 'Type the business name first.');
  const today = localDate(new Date(), tzOf(s)), mine = await listBusinesses(s.id);
  if (mine.filter(b => b.date === today).length >= BIZ_PER_DAY) fail(429, `You have made ${BIZ_PER_DAY} test businesses today. Keep testing the ones you have; you can make more tomorrow.`);
  const business = `TEST – ${name}`;
  const inv = await store.createInvite({
    label: business, budget_usd: BIZ_BUDGET_USD, max_sessions: 1, expires_at: new Date(Date.now() + BIZ_DAYS * 864e5).toISOString(),
    request_id: null, email: null, theme: 'request', student_id: s.id, student_name: s.name || s.email,
  });
  const row = { code: inv.code, business, link: `${ownerSite(req)}/start?code=${encodeURIComponent(inv.code)}`, date: today, created_at: nowIso(), expires_at: inv.expires_at };
  await kv.put({ pk: `ST#${s.id}`, sk: `BIZ#${inv.code}`, ...row });
  return row;
}
/* Has the owner sign-up been started with each link? Read from the invite itself. */
async function businessesWithState(id) {
  return Promise.all((await listBusinesses(id)).map(async b => {
    const inv = await store.getInvite(b.code).catch(() => null);
    return { ...b, started: !!inv && inv.used_sessions > 0, expired: !inv || inv.revoked || Date.parse(inv.expires_at) <= Date.now() };
  }));
}

/* ---------- log: bugs, reels, tech notes ---------- */
export function readLogFields(track, b, { partial = false, def = TRACKS[track].log } = {}) {
  const out = {};
  for (const f of def.fields) {
    if (partial && !(f.key in b)) continue;
    let v = text(b[f.key], f.max || 2000);
    if (f.kind === 'choice' && v && !f.choices[v]) fail(400, `${f.label}: choose one of the options.`);
    if (f.required && !v) fail(400, `${f.label} is needed.`);
    out[f.key] = v;
  }
  return out;
}
/* Screenshots on a log entry (20 Dec 2026): the portal shrinks each picture (JPEG, at most 1600px)
   and sends it on its own; each is one row, SHOT#<entry id>#<n>, up to SHOTS_MAX per entry. Only
   JPEG, PNG and WebP, checked by their first bytes, and served back only to the student and admins. */
export const SHOTS_MAX = 3, SHOT_CHARS = 280000;
const SHOT_TYPES = { 'image/jpeg': b => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff, 'image/png': b => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), 'image/webp': b => b.subarray(0, 4).toString('latin1') === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WEBP' };
export async function addShot(id, lid, image) {
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+={0,2})$/.exec(String(image || ''));
  if (!m) fail(400, 'Attach a picture (JPEG, PNG or WebP).');
  if (m[2].length > SHOT_CHARS) fail(413, 'This picture is too large. Try a smaller screenshot.');
  const bytes = Buffer.from(m[2], 'base64');
  if (!SHOT_TYPES[m[1]](bytes)) fail(400, 'This file is not a picture.');
  const log = await getLog(id, lid);
  if (!log) fail(404, 'Not found.');
  const taken = new Set((log.shots || []).map(x => x.n));
  if (taken.size >= SHOTS_MAX) fail(409, `${SHOTS_MAX} screenshots at most.`);
  const n = [1, 2, 3].find(i => !taken.has(i)), at = nowIso();
  await kv.put({ pk: `ST#${id}`, sk: `SHOT#${lid}#${n}`, type: m[1], data: m[2], created_at: at });
  return editLog(id, lid, { shots: [...(log.shots || []), { n, type: m[1], at }].sort((a, b) => a.n - b.n) });
}
export async function getShot(id, lid, n) {
  if (!/^[a-z0-9]{8,40}$/.test(String(lid)) || !/^[1-3]$/.test(String(n))) return null;
  const r = await kv.get(`ST#${id}`, `SHOT#${lid}#${n}`);
  return r && SHOT_TYPES[r.type] ? { type: r.type, bytes: Buffer.from(r.data, 'base64') } : null;
}
export async function removeShot(id, lid, n) {
  const log = await getLog(id, lid);
  if (!log) fail(404, 'Not found.');
  await kv.del(`ST#${id}`, `SHOT#${lid}#${Number(n)}`);
  return editLog(id, lid, { shots: (log.shots || []).filter(x => x.n !== Number(n)) });
}
/* Sends a stored screenshot as a picture (never as a page). */
export function sendShot(res, shot) {
  if (!shot) return res.status(404).json({ error: 'Not found.' });
  res.set({ 'Content-Type': shot.type, 'Cache-Control': 'private, max-age=86400', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'", 'Content-Disposition': 'inline' });
  res.send(shot.bytes);
}
export async function addLog(s, b) {
  const kind = TRACKS[s.track].log.kind, at = nowIso();
  const entry = { id: `${Date.now().toString(36).padStart(9, '0')}${crypto.randomBytes(3).toString('hex')}`, kind, track: s.track, fields: readLogFields(s.track, b), status: 'new', created_at: at, updated_at: at, date: localDate(new Date(), tzOf(s)) };
  await kv.put({ pk: `ST#${s.id}`, sk: `LOG#${entry.id}`, ...entry });
  return entry;
}
/* Suggestions: a title and, if they like, more detail. */
const entryId = () => `${Date.now().toString(36).padStart(9, '0')}${crypto.randomBytes(3).toString('hex')}`;
const MALAYALAM = /[\u0D00-\u0D7F]/;
const translateSchema = { type: 'object', properties: { title: { type: 'string' }, detail: { type: 'string' } }, required: ['title', 'detail'], additionalProperties: false };
/* Malayalam (typed or spoken) is translated into plain English for the team. If the AI is not
   available the suggestion is still saved, in the student's own words. */
async function inEnglish(s, fields) {
  if (!MALAYALAM.test(`${fields.title} ${fields.detail}`)) return null;
  try {
    if (!(await store.rateLimit(`student-ai:${s.id}`, AI_PER_DAY, 864e5))) return null;
    const out = await assistantCall({
      pilotId: `student:${s.id}`, purpose: 'assistant', schema: translateSchema,
      system: 'Translate a student intern\'s suggestion for a software product into plain, natural English. Keep the meaning, names and numbers exactly; do not add or remove ideas. If a part is already English, keep it. The description may come from voice typing, so fix obvious speech-to-text slips. Return the title and the description.',
      messages: [{ role: 'user', content: `Title: ${fields.title}\n\nDescription: ${fields.detail}` }],
      mock: async () => ({ title: `(English) ${fields.title}`, detail: `(English) ${fields.detail}` }),
    });
    return { title: text(out.title, 300), detail: text(out.detail, 4000) };
  } catch (e) { console.error('suggestion translation', e.message); return null; }
}
export async function addSuggestion(s, b) {
  const at = nowIso(), fields = readLogFields(s.track, b, { def: SUGGESTIONS });
  const spoken = ['ml', 'en'].includes(b.spoken) ? b.spoken : null, english = await inEnglish(s, fields);
  const entry = { id: entryId(), kind: SUGGESTIONS.kind, track: s.track, fields, ...(spoken && { spoken }), ...(english && { english }), status: 'new', created_at: at, updated_at: at, date: localDate(new Date(), tzOf(s)) };
  await kv.put({ pk: `ST#${s.id}`, sk: `SUG#${entry.id}`, ...entry });
  return entry;
}
export const listSuggestions = async id => (await kv.query(`ST#${id}`, { begins: 'SUG#', desc: true, consistent: true })).map(strip);
export async function getSuggestion(id, sid) { return /^[a-z0-9]{8,40}$/.test(sid) ? strip(await kv.get(`ST#${id}`, `SUG#${sid}`, { consistent: true })) : null; }
export async function editSuggestion(id, sid, set) { return strip(await kv.update(`ST#${id}`, `SUG#${sid}`, { set: { ...set, updated_at: nowIso() } }, [{ exists: true }])); }
export const listLogs = async id => (await kv.query(`ST#${id}`, { begins: 'LOG#', desc: true, consistent: true })).map(strip);
export async function getLog(id, lid) { return /^[a-z0-9]{8,40}$/.test(lid) ? strip(await kv.get(`ST#${id}`, `LOG#${lid}`, { consistent: true })) : null; }
/* A reply from the team: when the admin changes an entry's status or note, it is stamped
   team_update_at, and the portal shows the student a notice once (until team_seen_at catches up). */
export function withTeamUpdate(before, set) {
  const changed = ('status' in set && set.status !== (before.status || 'new')) || ('admin_note' in set && set.admin_note && set.admin_note !== (before.admin_note || ''));
  return changed ? { ...set, team_update_at: nowIso() } : set;
}
const SEEN_PREFIX = { log: 'LOG#', suggestion: 'SUG#' };
export async function markTeamSeen(id, items) {
  const at = nowIso();
  for (const { kind, id: eid } of (Array.isArray(items) ? items : []).slice(0, 50)) {
    if (!SEEN_PREFIX[kind] || !/^[a-z0-9]{8,40}$/.test(String(eid))) continue;
    try { await kv.update(`ST#${id}`, `${SEEN_PREFIX[kind]}${eid}`, { set: { team_seen_at: at } }, [{ exists: true }]); }
    catch (e) { if (!(e instanceof ConditionFailed)) throw e; }
  }
  return { seen_at: at };
}
export async function editLog(id, lid, set) { return strip(await kv.update(`ST#${id}`, `LOG#${lid}`, { set: { ...set, updated_at: nowIso() } }, [{ exists: true }])); }

/* ---------- onboarding videos ---------- */
export const videoProgress = async id => Object.fromEntries((await kv.query(`ST#${id}`, { begins: 'VIDEO#', consistent: true })).map(strip).map(v => [v.video, v]));
export const mediaBase = async () => (await store.getSetting('students_media', null))?.base || STUDENT_MEDIA;

/* ---------- Rodo check-in after each video ----------
   When a video is watched, Rodo asks what the student understood, says what they got right and
   corrects or adds what they missed. The next video opens only when that check-in is done.
   A thin answer ("ok", "nice video") gets one more ask; on the third answer Rodo always closes it
   with the main points, and if the AI is down the check-in closes with the video's summary, so a
   student is never stuck. Stored at ST#<id>/VCHECK#<video>. */
const CHECK_TRIES = 3;
export const videoChecks = async id => Object.fromEntries((await kv.query(`ST#${id}`, { begins: 'VCHECK#', consistent: true })).map(strip).map(c => [c.video, c]));
/* A video opens when Rodo's check-in on the one before it is done. One already talked through stays
   open even if a video is put in before it later (a new area video), so nobody is locked out of their past.
   A course video can say what opens it instead (needs, 25 Dec 2026): passed, the tests of those videos
   passed; watched, those videos watched to the end (or their tests passed). Paid marketing: 2A opens once
   video 2 is watched, and video 3 needs the tests of video 2 and 2C. watched: videoProgress. */
export const videoLocked = (i, checks, list, watched = {}) => {
  const v = list[i];
  if (checks[v.id]?.done_at) return false;
  if (v.needs) return !(v.needs.passed || []).every(id => checks[id]?.done_at) || !(v.needs.watched || []).every(id => watched[id]?.done_at || checks[id]?.done_at);
  return i > 0 && !checks[list[i - 1].id]?.done_at;
};
/* What a course learner does first to open a locked video, in their words. */
export function lockedWhy(i, checks, list, watched = {}) {
  const v = list[i], no = id => { const k = list.findIndex(x => x.id === id); return videoNo(list[k], k); };
  const see = (v.needs?.watched || []).filter(id => !watched[id]?.done_at && !checks[id]?.done_at);
  if (see.length) return `First watch video ${see.map(no).join(' and ')}.`;
  const pass = v.needs ? (v.needs.passed || []).filter(id => !checks[id]?.done_at) : [list[i - 1].id], more = pass.length > 1 ? 's' : '';
  return `First pass the test${more} on video${more} ${pass.map(no).join(' and ')}.`;
}
/* What opens the next video: Rodo's check-in, or on the free course the video's test passed. */
export const videoGates = s => (isCourse(s) ? quizGates(s.id) : videoChecks(s.id));
export const checkOpener = (s, v) => `Nice, you finished “${v.title}”. In your own words, what did you take from it? Two or three sentences is plenty.`;
const checkSchema = {
  type: 'object',
  properties: { message: { type: 'string' }, done: { type: 'boolean' }, verdict: { type: 'string', enum: ['correct', 'partly', 'off', 'thin'] } },
  required: ['message', 'done', 'verdict'],
  additionalProperties: false,
};
function checkSystem(s, v, tries) {
  return `You are BaseLattice, the AI teammate of the BaseLattice team. ${s.name || 'A student'} has just watched an onboarding video and is telling you what they understood from it. Check their understanding against what the video says.

Video: ${v.title}
In one line: ${v.summary}
What the video says, by chapter:
${VIDEO_SCRIPTS[v.id] || v.summary}
(The video may say "Rodo": that is the earlier name of BaseLattice's own AI, now simply called BaseLattice. Always say BaseLattice.)

How to answer (plain, warm, short: two to five sentences, no headings, no lists unless correcting several points):
- If they got it right, say so clearly ("You're right…") and name the specific point they got right. verdict "correct", done true.
- If part is right, say which part is right, then correct what is wrong or add the one or two main points they missed, in plain words from the video. verdict "partly", done true.
- If it is mostly wrong, say so kindly, then give the main point of the video in two sentences. verdict "off", done true.
- If the answer is too thin to judge (a few words, "good video", off topic), ask them for one thing they learned, with a small hint. verdict "thin", done false.${tries >= CHECK_TRIES ? '\n- This is their last try: whatever they wrote, set done true and give the main points of the video in two or three sentences.' : ''}
When done is true, end with one short line that they can go on to the next video.
Only judge against the video above. Never invent facts that are not in it. If they also say something true that this video does not cover (they may know it from another video or from BaseLattice), do not count it against them or call it wrong; at most say it comes up elsewhere.`;
}
function mockCheck(v, answer, tries) {
  if (answer.split(/\s+/).filter(Boolean).length < 6 && tries < CHECK_TRIES) return { message: 'Tell me a bit more: what is one thing you learned from the video?', done: false, verdict: 'thin' };
  return { message: `You're on the right track. The main point: ${v.summary} You can go on to the next video.`, done: true, verdict: 'partly' };
}
export async function checkTurn(s, vid, message) {
  const v = videosFor(s.track).find(x => x.id === vid);
  if (!v) fail(404, 'Unknown video.');
  if (hasQuiz(v.id)) fail(400, 'This video has a test instead of a check-in.');
  const watched = strip(await kv.get(`ST#${s.id}`, `VIDEO#${v.id}`, { consistent: true }));
  if (!watched?.done_at) fail(400, 'Watch the video to the end first.');
  const cur = strip(await kv.get(`ST#${s.id}`, `VCHECK#${v.id}`, { consistent: true })) || { video: v.id, messages: [{ role: 'assistant', content: checkOpener(s, v), at: nowIso() }], started_at: nowIso() };
  if (cur.done_at) fail(409, 'You already talked this video through with BaseLattice.');
  message = text(message, MSG_CHARS);
  if (!message) fail(400, 'Write what you understood first.');
  const messages = [...cur.messages, { role: 'user', content: message, at: nowIso() }];
  const tries = messages.filter(x => x.role === 'user').length;
  let out;
  try {
    if (!(await store.rateLimit(`student-ai:${s.id}`, AI_PER_DAY, 864e5))) throw new LimitError('daily');
    out = await assistantCall({
      pilotId: `student:${s.id}`, purpose: 'assistant', system: checkSystem(s, v, tries), schema: checkSchema,
      messages: messages.map(x => ({ role: x.role, content: x.content })), mock: async () => mockCheck(v, message, tries),
    });
  } catch (e) {
    console.error('student video check', e.message);
    out = { message: `Thanks. BaseLattice can't reply in detail right now, so here is the main point: ${v.summary} You can go on to the next video.`, done: true, verdict: null };
  }
  const done = !!out.done || tries >= CHECK_TRIES;
  const row = { ...cur, messages: [...messages, { role: 'assistant', content: text(out.message, 1500) || 'Thanks.', at: nowIso() }], tries, ...(out.verdict && { verdict: out.verdict }), ...(done && { done_at: nowIso() }) };
  await kv.put({ pk: `ST#${s.id}`, sk: `VCHECK#${v.id}`, ...row });
  return row;
}

/* ---------- Rodo: standup and end-of-day note ---------- */
const MODES = {
  standup: {
    label: 'standup', fields: { yesterday: 'Yesterday', today: 'Today', blockers: 'Blockers' },
    ask: ['What did you get done yesterday?', 'What will you work on today?', 'Is anything blocking you or slowing you down?'],
    firstDayAsk: 'It’s your first day, so there’s no yesterday yet. What do you want to get out of this first week?',
  },
  eod: {
    label: 'end-of-day note', fields: { did: 'What I did today', learned: 'What I learned', blockers: 'Blockers', tomorrow: 'Plan for tomorrow' },
    ask: ['Let’s write your end-of-day note. What did you get done today?', 'What did you learn today? One or two things is fine.', 'Anything that blocked you or that you need help with?', 'What will you start with tomorrow?'],
  },
};
const chatSchema = mode => ({
  type: 'object',
  properties: {
    message: { type: 'string' },
    done: { type: 'boolean' },
    summary: { type: 'object', properties: Object.fromEntries(Object.keys(MODES[mode].fields).map(k => [k, { type: 'string' }])), required: Object.keys(MODES[mode].fields), additionalProperties: false },
  },
  required: ['message', 'done', 'summary'],
  additionalProperties: false,
});
export function chatSystem(mode, s, ctx) {
  const t = TRACKS[s.track], m = MODES[mode];
  return `You are BaseLattice, the AI teammate of the BaseLattice team. You run a short ${m.label} with ${s.name || 'a student'}, a student in the BaseLattice students programme.
Their area: ${t.name}. What the area is for: ${t.purpose}
This week's goal: ${t.outcome}

${mode === 'standup' ? 'In the standup, help them pick today’s most important task first and say what “done” looks like for it. If they say they will finish early, tell them to press “Next task from BaseLattice” on the Today page when every task is ticked.\n' : ''}How to talk: warm, plain and short (one to three sentences). Ask one question at a time. If an answer is vague, ask once for something specific (which task, which page, what exactly). Never lecture. If they mention a blocker, acknowledge it and say the team will see it in their note.
${mode === 'standup' && ctx.first ? `This is their first day, so there is no yesterday: never ask what they did yesterday. You opened by asking what they want to get out of this first week.
Cover these, in order: what they want from this week; today; blockers.
When you have all of them, set done to true, thank them in one sentence, and fill summary with short first-person notes in their words: "yesterday" starts with "First day. This week I want to" and gives their goal for the week; an empty blocker becomes "None". Until then done is false and every summary field is an empty string.` : `Cover these, in order: ${Object.values(m.fields).join('; ')}.
When you have all of them, set done to true, thank them in one sentence, and fill summary with short first-person notes in their words (an empty blocker becomes "None"). Until then done is false and every summary field is an empty string.`}
${mode === 'eod' ? `The end-of-day note is due by ${DAY.eodDue}. Encourage them to name what they learned, not only what they did.` : ''}

Their tasks today (programme day ${ctx.day || '—'}):
${ctx.tasks || '(none planned)'}
${ctx.previous ? `Their last end-of-day note:\n${ctx.previous}` : ''}
${ctx.standup ? `This morning's standup:\n${ctx.standup}` : ''}`;
}
function mockChat(mode, s, messages, first) {
  const m = MODES[mode], keys = Object.keys(m.fields), answers = messages.filter(x => x.role === 'user').map(x => x.content);
  const ask = mode === 'standup' && first ? [m.firstDayAsk, ...m.ask.slice(1)] : m.ask;
  if (answers.length < keys.length) return { message: `Thanks. ${ask[answers.length]}`, done: false, summary: Object.fromEntries(keys.map(k => [k, ''])) };
  return { message: 'Thank you, that’s everything. Check your note below and send it.', done: true, summary: Object.fromEntries(keys.map((k, i) => [k, answers[i] || 'None'])) };
}
const summaryText = (mode, sum) => sum ? Object.entries(MODES[mode].fields).map(([k, l]) => `- ${l}: ${sum[k] || '—'}`).join('\n') : '';

export function openChat(mode, s) {
  const first = programmeDay(s.join_date, localDate(new Date(), tzOf(s))) <= 1;
  // The first name with a capital, however it was typed ("chalil" → "Chalil").
  const f = String(s.name || '').trim().split(/\s+/)[0], hi = `Hi ${f ? f[0].toUpperCase() + f.slice(1) : 'there'}!`;
  const opener = mode === 'standup' ? `${hi} Standup time. ${first ? MODES.standup.firstDayAsk : MODES.standup.ask[0]}` : `${hi} ${MODES.eod.ask[0]}`;
  return { status: 'open', messages: [{ role: 'assistant', content: opener, at: nowIso() }], summary: null, started_at: nowIso() };
}

export async function chatTurn(s, mode, message) {
  if (!MODES[mode]) fail(400, 'Unknown chat.');
  message = text(message, MSG_CHARS);
  if (!message) fail(400, 'Write a message first.');
  const date = localDate(new Date(), tzOf(s)), off = offDay(s, date, mode);
  if (off) fail(409, off);
  const day = await getDay(s.id, date);
  const chat = day[mode] || openChat(mode, s);
  if (chat.submitted_at) fail(409, `Today’s ${MODES[mode].label} is already sent.`);
  if (chat.messages.filter(x => x.role === 'user').length >= CHAT_TURNS) fail(409, 'This chat is long enough. Fill in the note below and send it.', { manual: true });
  if (!(await store.rateLimit(`student-ai:${s.id}`, AI_PER_DAY, 864e5))) fail(429, 'You have reached today’s BaseLattice messages. Fill in the note below and send it.', { manual: true });
  const messages = [...chat.messages, { role: 'user', content: message, at: nowIso() }];
  const tasks = await listTasks(s.id), pday = programmeDay(s.join_date, date);
  const lastEod = (await listDays(s.id, 6)).find(d => d.date < date && d.eod?.submitted_at);
  const ctx = {
    day: pday, first: pday <= 1, tasks: tasks.filter(t => t.day === pday || (t.day < pday && !t.done_at)).map(t => `- ${t.title}${t.day < pday ? ' (carried over)' : ''}${t.done_at ? ' (done)' : ''}`).join('\n'),
    previous: summaryText('eod', lastEod?.eod?.summary), standup: mode === 'eod' ? summaryText('standup', day.standup?.summary) : '',
  };
  let out;
  try {
    out = await assistantCall({
      pilotId: `student:${s.id}`, purpose: 'assistant', system: chatSystem(mode, s, ctx), schema: chatSchema(mode),
      messages: messages.map(x => ({ role: x.role, content: x.content })), mock: async () => mockChat(mode, s, messages, pday <= 1),
    });
  } catch (e) {
    console.error('student chat', e.message);
    fail(503, e instanceof LimitError ? 'BaseLattice is not available right now. Fill in the note below and send it.' : 'BaseLattice could not answer just now. Try again, or fill in the note below and send it.', { manual: true });
  }
  const reply = { role: 'assistant', content: text(out.message, 1200) || 'Thanks.', at: nowIso() };
  const next = { ...chat, messages: [...messages, reply], ...(out.done && { status: 'ready', summary: Object.fromEntries(Object.keys(MODES[mode].fields).map(k => [k, text(out.summary?.[k], 1500)])) }) };
  const saved = await saveDay(s.id, day, { [mode]: next });
  return saved[mode];
}
/* The student checks (and may edit) the note, then sends it. Works with or without the chat. */
export async function submitChat(s, mode, summary = {}) {
  if (!MODES[mode]) fail(400, 'Unknown note.');
  const date = localDate(new Date(), tzOf(s)), off = offDay(s, date, mode);
  if (off) fail(409, off);
  const day = await getDay(s.id, date);
  const chat = day[mode] || { status: 'open', messages: [], started_at: nowIso() };
  if (chat.submitted_at) fail(409, `Today’s ${MODES[mode].label} is already sent.`);
  const fields = Object.fromEntries(Object.keys(MODES[mode].fields).map(k => [k, text(summary[k], 1500)]));
  const need = mode === 'standup' ? ['today'] : ['did', 'learned'];
  for (const k of need) if (!fields[k]) fail(400, `Fill in “${MODES[mode].fields[k]}”.`);
  const late = mode === 'eod' && localTime(new Date(), tzOf(s)) > DAY.eodDue;
  const saved = await saveDay(s.id, day, { [mode]: { ...chat, status: 'submitted', summary: fields, submitted_at: nowIso(), ...(mode === 'eod' && { late }) } });
  return saved[mode];
}

/* ---------- Ask Rodo: the student's own questions, within an AI budget ---------- */
const cents = n => Math.round((Number(n) || 0) * 100) / 100;
export function askState(s) {
  const budget = cents(s.ask_budget_usd ?? ASK.budgetUsd), spent = cents(s.ask_spent_usd);
  return { budget_usd: budget, spent_usd: spent, left_usd: Math.max(0, cents(budget - spent)), open: spent < budget };
}
export async function listAsks(id) {
  return (await kv.query(`ST#${id}`, { begins: 'ASK#' })).map(strip).sort((a, b) => (b.updated_at || '').localeCompare(a.updated_at || ''));
}
const askSchema = { type: 'object', properties: { message: { type: 'string' } }, required: ['message'], additionalProperties: false };
function askSystem(s, ctx) {
  const t = TRACKS[s.track];
  return `You are BaseLattice, the AI teammate of the BaseLattice team. ${s.name || 'A student'} is an intern in the BaseLattice students programme, and is asking you a question of their own: about their work, BaseLattice, or something they are learning.
Their area: ${t.name}. What the area is for: ${t.purpose}
This week's goal: ${t.outcome}
Their day: ${DAY.start} to ${DAY.end} their time, lunch at ${DAY.lunchAt}, end-of-day note by ${DAY.eodDue}, Monday to Friday.
The onboarding videos they watch:
${videosFor(s.track).map(v => `- ${v.title}: ${v.summary}`).join('\n')}

How to answer:
- Like a patient senior teammate: plain, warm and short. Start with the answer, then explain only as much as they need. Use small examples. Lists only when there are steps.
- Teach, don't just do their work for them: for a bug report, a test plan, a reel or code, show how and help them improve their own draft. A short code example is fine.
- If they write in Malayalam or another language, answer in the same language.
- If you are not sure, say so and suggest how they can check. Never make up facts about BaseLattice; if it is not in what you know here, say you don't know and that the team can answer.
- Pay, the stipend, the internship terms, a job offer, a complaint or anything personal or legal: say kindly that Meshal handles that, at hello@baselattice.com. Never promise anything on BaseLattice's behalf.
- Never ask for or repeat passwords, bank details or other private information.

Today is programme day ${ctx.day || '—'}. Their tasks:
${ctx.tasks || '(none planned)'}`;
}
const mockAsk = q => ({ message: `Good question. Here is a short answer to “${q.slice(0, 80)}”: start with the main idea, then try it on one small example. Ask me again if any part is unclear.` });

export async function askTurn(s, chatId, message) {
  message = text(message, MSG_CHARS);
  if (!message) fail(400, 'Write your question first.');
  const st = askState(s);
  if (!st.open) fail(402, `You have used your BaseLattice budget for this internship ($${st.budget_usd.toFixed(2)}). If you need more, ask Meshal.`, { budget: st });
  const cid = chatId ? String(chatId) : '';
  let chat = /^[a-z0-9]{8,40}$/.test(cid) ? strip(await kv.get(`ST#${s.id}`, `ASK#${cid}`, { consistent: true })) : null;
  if (cid && !chat) fail(404, 'This chat is not here any more. Start a new question.');
  if (!chat) {
    if ((await listAsks(s.id)).length >= ASK.chats) fail(409, `You have ${ASK.chats} chats. Carry on in one of them.`);
    chat = { id: newId(), title: text(message.split('\n')[0], 80), messages: [], started_at: nowIso() };
  }
  if (chat.messages.filter(m => m.role === 'user').length >= ASK.turns) fail(409, 'This chat is long. Start a new question.');
  if (!(await store.rateLimit(`student-ai:${s.id}`, AI_PER_DAY, 864e5))) fail(429, 'You have reached today’s BaseLattice messages. Ask again tomorrow.');
  const messages = [...chat.messages, { role: 'user', content: message, at: nowIso() }];
  const date = localDate(new Date(), tzOf(s)), pday = programmeDay(s.join_date, date), tasks = await listTasks(s.id);
  const ctx = { day: pday, tasks: tasks.filter(t => t.day === pday || (t.day < pday && !t.done_at)).map(t => `- ${t.title}${t.done_at ? ' (done)' : ''}`).join('\n') };
  const meter = {};
  let out;
  try {
    out = await assistantCall({
      pilotId: `student:${s.id}`, purpose: 'assistant', system: askSystem(s, ctx), schema: askSchema, meter,
      // The last turns only (an odd number, so it starts with the student), to keep long chats cheap.
      messages: messages.slice(-ASK.history).map(x => ({ role: x.role, content: x.content })), mock: async () => mockAsk(message),
    });
  } catch (e) {
    console.error('student ask', e.message);
    fail(503, e instanceof LimitError ? 'BaseLattice is not available right now. Try again later.' : 'BaseLattice could not answer just now. Try again.');
  } finally {
    // The real cost of the answer counts against the student's budget.
    if (meter.usd > 0) await kv.update('STUDENT', s.id, { add: { ask_spent_usd: meter.usd } }).catch(e => console.error('ask spend', e.message));
  }
  const row = { ...chat, messages: [...messages, { role: 'assistant', content: text(out.message, 6000) || 'Sorry, I have no answer to that.', at: nowIso() }], updated_at: nowIso() };
  await kv.put({ pk: `ST#${s.id}`, sk: `ASK#${row.id}`, ...row });
  return { chat: row, budget: askState(await getStudent(s.id) || s) };
}
export async function getAsk(id, chatId) { return /^[a-z0-9]{8,40}$/.test(String(chatId)) ? strip(await kv.get(`ST#${id}`, `ASK#${chatId}`, { consistent: true })) : null; }
export async function deleteAsk(id, chatId) { if (/^[a-z0-9]{8,40}$/.test(String(chatId))) await kv.del(`ST#${id}`, `ASK#${chatId}`); }
/* The list of chats without their messages (the portal opens one at a time). */
const askList = list => list.map(c => ({ id: c.id, title: c.title, updated_at: c.updated_at, questions: c.messages.filter(m => m.role === 'user').length }));

/* ---------- watching a video, for real (20 Dec 2026) ----------
   The player sends, every few seconds: where it is (seconds), the furthest point reached by playing
   (furthest; the portal stops skipping ahead), and what happened since the last save: seconds really
   played with the tab in view (watched), times the student left the tab (away), skips stopped
   (skips), and the "Still with us?" check (asked / answered_ms). The server adds them up, with a
   cap: one save adds at most WATCH_STEP seconds and no more than twice the real time since the last
   save (2× speed). A video counts as watched (done_at) when the end is reached and at least
   WATCH_SHARE of it was really played. Rows from before this keep the done_at they have. */
export const WATCH_SHARE = 0.9, WATCH_STEP = 30, WATCH_END = 15; // the end: the last 15 seconds (the up-next card shows in the last 10)
const num = (x, max) => Math.max(0, Math.min(max, Math.floor(Number(x) || 0)));
export function watchStep(v, cur, b, now = Date.now()) {
  const since = cur.saved_at ? (now - Date.parse(cur.saved_at)) / 1000 : WATCH_STEP;
  const add = Math.min(num(b.watched, WATCH_STEP), Math.ceil(Math.max(0, since) * 2) + 2);
  const watched = Math.min(v.seconds * 3, (cur.watched || 0) + add);
  const furthest = Math.max(cur.furthest || 0, Math.min(v.seconds, num(b.furthest, v.seconds)));
  const row = {
    video: v.id, seconds: Math.min(v.seconds, num(b.seconds, v.seconds)), furthest, watched,
    away: (cur.away || 0) + num(b.away, 20), skips: (cur.skips || 0) + num(b.skips, 20),
    ...(cur.asked || b.asked ? { asked: true } : {}), ...(cur.answered_ms != null ? { answered_ms: cur.answered_ms } : b.answered_ms != null ? { answered_ms: num(b.answered_ms, 36e5) } : {}),
    updated_at: new Date(now).toISOString(), saved_at: new Date(now).toISOString(),
  };
  const done = cur.done_at || (furthest >= v.seconds - WATCH_END && watched >= v.seconds * WATCH_SHARE);
  return { ...row, ...(done && { done_at: cur.done_at || row.updated_at }) };
}

/* ---------- certificate check (public, 20 Dec 2026) ----------
   Anyone (an employer, a college) can check a certificate by its number at /students?verify=<no>.
   It shows only what the certificate itself says: name, role, dates, days and hours, issue date and
   who issued it; never the email. A deleted student's certificate is no longer found. */
export const CERT_NO = /^BL-(INT|CRS)-\d{4}-[A-Z0-9]{6}$/;
export const normCert = v => String(v || '').toUpperCase().replace(/[\u2010-\u2015]/g, '-').replace(/\s+/g, '');
export async function verifyCertificate(no) {
  no = normCert(no);
  if (!CERT_NO.test(no)) return { valid: false, certificate_no: no, reason: 'format' };
  const s = (await listStudents()).find(x => x.completion?.certificate_no === no || x.course_completion?.certificate_no === no);
  if (!s) return { valid: false, certificate_no: no };
  // A course certificate (BL-CRS): the course, the tests passed and the average score.
  if (s.course_completion?.certificate_no === no) {
    const k = s.course_completion;
    return { valid: true, kind: 'course', certificate_no: no, name: s.name || 'Learner', course: k.course, videos: k.videos, average: k.average, total: k.total, issued_at: k.issued_at, issuer: { name: ISSUER.name, title: ISSUER.title }, issuer_status: ISSUER.status };
  }
  const c = s.completion;
  return {
    valid: true, certificate_no: no, name: s.name || 'Student', role: c.role, track: c.track, from: c.from, to: c.to, issued_at: c.issued_at,
    days: c.stats?.days_present ?? null, hours: c.stats?.hours ?? null, issuer: { name: ISSUER.name, title: ISSUER.title }, issuer_status: ISSUER.status,
  };
}

/* ---------- stipend payments and receipts (20 Dec 2026) ----------
   The admin records each payment made to a student: the amount (in the letter's currency), the day
   it was paid, how (PAY_METHODS) and the bank or UPI reference. Each payment gets a receipt number
   (BL-PAY-<year>-<6>), a private receipt link and an email to the student. The payment keeps the
   hours and stipend earned up to then and what was paid before it, so a receipt never changes
   later. A mistake is cancelled (kept and marked cancelled), never deleted. The student confirms
   "I received this" in the portal. Paid by the founder personally (ISSUER).
     ST#<id> / PAY#<payment id> */
const round2 = n => Math.round(n * 100) / 100;
export const listPayments = async id => (await kv.query(`ST#${id}`, { begins: 'PAY#', consistent: true })).map(strip).sort((a, b) => a.created_at.localeCompare(b.created_at));
export async function getPayment(id, pid) { return /^[a-z0-9]{8,40}$/.test(pid || '') ? strip(await kv.get(`ST#${id}`, `PAY#${pid}`, { consistent: true })) : null; }
/* Earned (every finished day clocked, at the letter's hourly rate), paid (payments not cancelled)
   and still to pay. Also each finished day's hours and stipend, today's hours so far (counted when
   the student clocks out) and the letter's estimate for the whole internship, so the portal shows
   the student where they are. Null before the student has dates (no letter yet). */
export async function stipendFor(s, { days, payments } = {}) {
  const o = s.offer || (s.join_date && s.end_date ? offerFor(s) : null);
  if (!o) return null;
  [days, payments] = await Promise.all([days || listDays(s.id, 400), payments || listPayments(s.id)]);
  const currency = o.currency || 'INR', rate = o.hourly_rate, m = n => money(n, currency);
  const done = days.filter(d => d.clock_out).map(d => ({ date: d.date, minutes: dayHours(d).worked_minutes }));
  const minutes = done.reduce((n, d) => n + d.minutes, 0), earned = round2(rate * minutes / 60); // to the paisa, so the days add up
  const paid = round2(payments.filter(p => !p.cancelled_at).reduce((n, p) => n + p.amount, 0)), due = Math.max(0, round2(earned - paid));
  // Paid within ISSUER.payWithinDays days after the last day.
  const pay_by = s.end_date ? new Date(Date.parse(`${s.end_date}T12:00:00Z`) + ISSUER.payWithinDays * 864e5).toISOString().slice(0, 10) : null;
  const open = days.find(d => d.date === localDate(new Date(), tzOf(s)) && d.clock_in && !d.clock_out);
  const todayMin = open ? dayHours(open).worked_minutes : 0, todayEarned = round2(rate * todayMin / 60);
  const estimate = o.estimated_total ?? null;
  return { currency, hourly_rate: rate, worked_minutes: minutes, hours: round2(minutes / 60), days_worked: done.filter(d => d.minutes > 0).length, earned, paid, due, pay_by,
    estimate, estimate_hours: o.total_hours ?? null,
    days: done.map(d => { const e = round2(rate * d.minutes / 60); return { ...d, earned: e, label: m(e) }; }),
    today: open ? { minutes: todayMin, earned: todayEarned, label: m(todayEarned) } : null,
    money: { hourly_rate: m(rate), earned: m(earned), paid: m(paid), due: m(due), ...(estimate != null && { estimate: m(estimate) }) } };
}
/* A payment as the portal and the admin show it, with its receipt link. */
export const publicPayment = (req, s, p) => ({ ...p, method_label: PAY_METHODS[p.method] || p.method, money: { amount: money(p.amount, p.currency) }, receipt: docLink(req, s.id, 'receipt', p.id) });
export async function addPayment(req, s, b = {}) {
  const st = s.pass && await stipendFor(s);
  if (!st) fail(409, 'This student has not set up their account yet, so there is nothing to pay.');
  const amount = Number(b.amount), paid_on = String(b.paid_on || ''), method = String(b.method || '');
  if (!(Number.isFinite(amount) && amount > 0 && amount <= 1e7)) fail(400, 'Enter the amount paid, above 0.');
  if (!validDate(paid_on)) fail(400, 'Enter the day it was paid.');
  if (paid_on > localDate(new Date(Date.now() + 864e5), tzOf(s)) || paid_on < '2026-01-01') fail(400, 'The day paid cannot be in the future.');
  if (!PAY_METHODS[method]) fail(400, `Choose how it was paid: ${Object.values(PAY_METHODS).join(', ')}.`);
  const id = newId(), at = nowIso();
  const p = {
    id, no: `BL-PAY-${paid_on.slice(0, 4)}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`, amount: round2(amount), currency: st.currency, paid_on, method,
    reference: text(b.reference, 80), note: text(b.note, 300),
    // Fixed with the payment: what was earned and paid before it, so the receipt never changes.
    earned_then: { hours: st.hours, amount: st.earned, hourly_rate: st.hourly_rate }, paid_before: st.paid, created_at: at,
  };
  await kv.put({ pk: `ST#${s.id}`, sk: `PAY#${id}`, ...p });
  const r = await sendReceipt(req, s, publicPayment(req, s, p)).catch(e => ({ sent: false, reason: e.message }));
  const delivery = { sent: r.sent === true, ...(r.reason && { reason: String(r.reason).slice(0, 300) }), at: nowIso() };
  return strip(await kv.update(`ST#${s.id}`, `PAY#${id}`, { set: { delivery } }));
}
export async function cancelPayment(s, pid, reason) {
  const p = await getPayment(s.id, pid);
  if (!p) fail(404, 'Payment not found.');
  if (p.cancelled_at) return p;
  return strip(await kv.update(`ST#${s.id}`, `PAY#${pid}`, { set: { cancelled_at: nowIso(), cancel_reason: text(reason, 200) } }));
}
export async function confirmPayment(s, pid) {
  const p = await getPayment(s.id, pid);
  if (!p) fail(404, 'Payment not found.');
  if (p.cancelled_at) fail(409, 'This payment was cancelled by the team.');
  if (p.received_at) return p;
  return strip(await kv.update(`ST#${s.id}`, `PAY#${pid}`, { set: { received_at: nowIso() } }));
}

/* ---------- messages from the team: shown live, without a refresh ----------
   The admin writes a short message ("Please check your WhatsApp") for every active student or one
   student, for a while (NOTICE_HOURS). Each open portal asks GET /api/student/pulse every minute and
   shows a new message in a pop-up once; the student's seen receipt is ST#<id> / NOTICE#<notice id>,
   counted once on the message (seen). */
export const NOTICE_HOURS = { '1h': 1, '4h': 4, '1d': 24, '3d': 72 };
const noticeId = () => `${Date.now().toString(36).padStart(9, '0')}${crypto.randomBytes(3).toString('hex')}`;
export async function addNotice(b) {
  const title = text(b.title, 80), body = text(b.body, 600), to = String(b.to || 'all'), hours = NOTICE_HOURS[b.hours] || NOTICE_HOURS['4h'];
  if (!title) fail(400, 'Write a short title.');
  let student = null;
  if (to !== 'all') { student = await getStudent(to); if (!student) fail(400, 'Choose a student, or everyone.'); }
  const now = Date.now(), n = { id: noticeId(), title, body, to: student ? student.id : 'all', to_name: student ? (student.name || student.email) : null, seen: 0, created_at: new Date(now).toISOString(), expires_at: new Date(now + hours * 3600e3).toISOString() };
  await kv.put({ pk: 'STUDENT_NOTICE', sk: n.id, ...n, ttl: Math.ceil((now + 30 * 864e5) / 1000) });
  return n;
}
/* "Also email it": the message, by email too, to each student it is for (every active one, or one).
   The notice keeps how many it reached (emailed). */
export async function emailNotice(n, req) {
  const list = n.to === 'all' ? (await listStudents()).filter(s => s.status === 'active' && !isCourse(s)) : [await getStudent(n.to)].filter(Boolean);
  const link = studentsUrl(req), site = config.publicUrl || baseUrl(req);
  let sent = 0, reason = null; const failed = [];
  for (const s of list) {
    const r = s.email ? await sendStudentMessage({ to: s.email, name: s.name, title: n.title, body: n.body, link, site }) : { sent: false, reason: 'No email address.' };
    if (r.sent) sent++; else { failed.push(s.name || s.email || 'A student'); reason ||= r.reason; }
  }
  await kv.update('STUDENT_NOTICE', n.id, { set: { emailed: sent } }, [{ exists: true }]).catch(e => { if (!(e instanceof ConditionFailed)) throw e; });
  return { sent, failed, reason };
}
export const listNotices = async () => (await kv.query('STUDENT_NOTICE', { desc: true, consistent: true })).map(strip);
const liveNotice = (n, now = Date.now()) => !n.ended_at && Date.parse(n.expires_at) > now;
export async function endNotice(nid) {
  if (!/^[a-z0-9]{8,40}$/.test(String(nid))) fail(404, 'Message not found.');
  try { return strip(await kv.update('STUDENT_NOTICE', nid, { set: { ended_at: nowIso() } }, [{ exists: true }])); }
  catch (e) { if (e instanceof ConditionFailed) fail(404, 'Message not found.'); throw e; }
}
/* What the student is doing now (20 Dec 2026), for the admin's "Live now": each check-in (POST
   /api/student/pulse) says which page is open and, with a video open, which one, where and whether it
   plays. Kept on the student's row as now {page, video, t, playing, at}; nothing else is recorded. */
const PAGES = ['start', 'today', 'ask', 'week', 'onboarding', 'reading', 'log', 'suggestions', 'history', 'profile', 'work', 'workday']; // the free course's Assignments and Today at work too
export async function noteActivity(s, b = {}) {
  const page = PAGES.includes(b.page) ? b.page : null;
  const v = b.video && videosFor(s.track).find(x => x.id === b.video.id);
  const now = { page, ...(v && { video: v.id, t: Math.max(0, Math.min(v.seconds, Math.floor(Number(b.video.t) || 0))), playing: b.video.playing === true }), hidden: b.hidden === true, at: nowIso() };
  await updateStudent(s.id, { now, last_seen_at: now.at }).catch(() => {});
  return now;
}
/* The live messages for one student that they have not seen yet. */
/* Each check-in also carries today's worked time while the student is clocked in, so the Today
   page's Worked box keeps up without reloading everything (it froze at the last load before). */
export async function pulseFor(s) {
  const [all, day] = await Promise.all([listNotices(), getDay(s.id, localDate(new Date(), tzOf(s)))]);
  const today = day?.clock_in && !day.clock_out ? { date: day.date, ...dayHours(day) } : undefined;
  // A message to everyone is for the interns; a course learner gets only one sent to them.
  const live = all.filter(n => liveNotice(n) && ((n.to === 'all' && !isCourse(s)) || n.to === s.id) && Date.parse(n.created_at) >= Date.parse(s.setup_at || s.invited_at || 0) - 3600e3);
  if (!live.length) return { notices: [], today };
  const seen = new Set((await kv.query(`ST#${s.id}`, { begins: 'NOTICE#' })).map(r => r.sk.slice(7)));
  return { notices: live.filter(n => !seen.has(n.id)).map(({ id, title, body, created_at }) => ({ id, title, body, created_at })), today };
}
export async function seeNotice(s, nid) {
  if (!/^[a-z0-9]{8,40}$/.test(String(nid))) fail(404, 'Message not found.');
  try { await kv.put({ pk: `ST#${s.id}`, sk: `NOTICE#${nid}`, seen_at: nowIso() }, { ifNotExists: true }); }
  catch (e) { if (e instanceof ConditionFailed) return { ok: true }; throw e; }
  await kv.update('STUDENT_NOTICE', nid, { add: { seen: 1 } }, [{ exists: true }]).catch(e => { if (!(e instanceof ConditionFailed)) throw e; });
  return { ok: true };
}

/* ---------- everything the portal shows ---------- */
export async function studentOverview(s) {
  if (isCourse(s)) return courseOverview(s);
  const tz = tzOf(s), date = localDate(new Date(), tz);
  const [today, days, tasks, logs, progress, media, checks, businesses, suggestions, asks] = await Promise.all([getDay(s.id, date), listDays(s.id, 30), listTasks(s.id), listLogs(s.id), videoProgress(s.id), mediaBase(), videoChecks(s.id), businessesWithState(s.id), listSuggestions(s.id), listAsks(s.id)]);
  const pday = programmeDay(s.join_date, date);
  // A one-week programme (Sunday to Friday is 6 working days) is a single week on the Week plan.
  const totalDays = s.end_date ? programmeDay(s.join_date, s.end_date) : 0, oneWeek = totalDays > 0 && totalDays <= DAY.maxDays;
  return {
    student: publicStudent(s), track: TRACKS[s.track], tracks: Object.fromEntries(TRACK_KEYS.map(k => [k, { key: k, label: TRACKS[k].label, name: TRACKS[k].name }])),
    rhythm: DAY, time_zone: tz, zone: zoneLabel(s), now: { date, time: localTime(new Date(), tz), workday: works(date, s.join_date) },
    programme: { day: pday, total_days: totalDays, week: !pday ? 0 : oneWeek ? 1 : Math.ceil(pday / 5), started: !!s.join_date && date >= s.join_date, ended: !!s.end_date && date > s.end_date,
      // Today is a programme day (clock in, standup, note); off says why not.
      open: !offDay(s, date), off: offDay(s, date) || null,
      // Every programme day with its date, for the week at a glance on the Start here page.
      all: Array.from({ length: totalDays }, (_, i) => ({ day: i + 1, date: dateOfDay(s.join_date, i + 1) })),
      dates: Object.fromEntries([...new Set(tasks.map(t => t.day))].map(n => [n, dateOfDay(s.join_date, n)])) },
    today: { ...today, ...dayHours(today) }, days: days.map(d => ({ date: d.date, clock_in: d.clock_in, clock_out: d.clock_out, lunch_out: d.lunch_out, lunch_in: d.lunch_in, ...dayHours(d), standup: !!d.standup?.submitted_at, eod: !!d.eod?.submitted_at, eod_late: !!d.eod?.late })),
    openers: { standup: openChat('standup', s).messages[0].content, eod: openChat('eod', s).messages[0].content },
    tasks, logs, suggestions, suggest: SUGGESTIONS, ask: { ...askState(s), chats: askList(asks), max_chats: ASK.chats }, terms: termsFor(), videos: videosFor(s.track).map((v, i, list) => ({ ...v, progress: progress[v.id] || null, check: checks[v.id] || null, check_opener: checkOpener(s, v), locked: videoLocked(i, checks, list) })), next_tasks_left: (NEXT_TASKS[s.track] || []).filter(t => !tasks.some(x => x.plan_key === t.key)).length, readings: readingList(s.track), businesses, business_limit: BIZ_PER_DAY, media, modes: Object.fromEntries(Object.entries(MODES).map(([k, m]) => [k, m.fields])),
  };
}

/* What a course learner reads on how the course works: the chat with Rodo first, if they start with it. */
const courseNotes = s => TRACKS[s.track]?.notes || [...(s.interview_first ? [COURSE.chatNote] : []), ...COURSE.notes];
/* A course learner's portal: the course videos with their tests, the assignments, the area's own
   readings and the profile. The internship fields are there, empty, so the portal's shared code can
   read them. */
async function courseOverview(s) {
  const tz = tzOf(s), date = localDate(new Date(), tz);
  // A course to watch has no chat with Rodo (openInterview refuses it) and no Today at work.
  const [progress, media, rows, works, interview, workday] = await Promise.all([videoProgress(s.id), mediaBase(), quizRows(s.id), workRows(s.id), isWatch(s) ? null : openInterview(s), workdayBrief(s)]);
  const gates = Object.fromEntries(Object.values(rows).filter(r => r.passed_at).map(r => [r.video, { done_at: r.passed_at }]));
  const list = videosFor(s.track), passed = list.filter(v => rows[v.id]?.passed_at).length, work = workList(s, works, rows), watch = isWatch(s);
  return {
    mode: 'course', student: publicStudent(s), track: TRACKS[s.track], tracks: { [s.track]: { key: s.track, label: TRACKS[s.track].label, name: TRACKS[s.track].name } },
    course: { pass: COURSE.pass, total: COURSE.total, tries_per_day: COURSE.triesPerDay, videos: list.length, passed, done: !!s.course_completion, notes: courseNotes(s), ...(watch && { watch: true, watched: list.filter(v => progress[v.id]?.done_at).length }),
      assignments: work.length, assignments_done: work.filter(w => w.done_at).length, work: { pass: COURSE.work.pass, total: COURSE.work.total, tries_per_day: COURSE.work.triesPerDay } },
    work, interview, workday,
    rhythm: DAY, time_zone: tz, zone: zoneLabel(s), now: { date, time: localTime(new Date(), tz), workday: false },
    programme: { day: 0, total_days: 0, week: 0, started: true, ended: false, open: false, off: null, all: [], dates: {} },
    today: { date }, days: [], openers: { standup: '', eod: '' }, tasks: [], logs: [], suggestions: [], suggest: SUGGESTIONS, terms: [],
    ask: { open: false, budget_usd: 0, spent_usd: 0, left_usd: 0, chats: [], max_chats: 0 }, next_tasks_left: 0, businesses: [], business_limit: 0, modes: {},
    // Video 1 waits for the chat with Rodo, when they start with it.
    // A course to watch: every video open, and a private video comes with its links for the next hour.
    videos: list.map((v, i) => ({ ...v, ...(v.private && privateLinks(s.track, v)), progress: progress[v.id] || null, check: null, quiz: watch ? null : quizBrief(rows[v.id]) || null, locked: !watch && (interviewPending(s) || videoLocked(i, gates, list, progress)) })),
    readings: readingList(s.track).filter(r => r.tracks?.includes(s.track)), media,
  };
}

/* ---------- routes: /api/student/* ---------- */
/* What a course learner does not have: the internship's clock, chats, tasks, test businesses, Ask
   Rodo, suggestions, log, terms, stipend and video check-ins. */
const INTERNS_ONLY = /^\/api\/student\/(clock|chat|tasks|businesses|ask|suggestions|logs|terms|payments)(\/|$)|^\/api\/student\/videos\/[^/]+\/check$/;
export function installStudentRoutes({ app }) {
  const needStudent = wrap(async (req, res, next) => {
    const v = await viewStudent(req);
    if (v) {
      // Read only: the only POST that goes through is the check-in, which records nothing.
      if (req.method !== 'GET' && req.path !== '/api/student/pulse') return res.status(403).json({ error: 'You are viewing this portal as the team. Nothing can be changed here.', viewing: true });
      req.student = v; req.viewing = true;
      if (isCourse(v) && INTERNS_ONLY.test(req.path)) return res.status(403).json({ error: 'This is part of the internship, not the free course.' });
      return next();
    }
    const s = await sessionStudent(req);
    if (!s) return res.status(401).json({ error: 'Sign in to the students portal.' });
    req.student = s;
    if (!s.last_seen_at || Date.now() - Date.parse(s.last_seen_at) > 10 * 60e3) updateStudent(s.id, { last_seen_at: nowIso() }).catch(() => {});
    if (isCourse(s) && INTERNS_ONLY.test(req.path)) return res.status(403).json({ error: 'This is part of the internship, not the free course.' });
    next();
  });
  const send = fn => wrap(async (req, res) => {
    try { res.json(await fn(req, res)); }
    catch (e) { if (e.ownerMessage) return res.status(e.status).json({ error: e.message, ...(e.manual && { manual: true }), ...(e.budget && { budget: e.budget }) }); throw e; }
  });

  // The invite link: who it is for (shown on the setup form). It is used up only by setup.
  app.get('/api/student/invite', send(async req => {
    if (await limited(req, 'student-invite', 30, 900e3)) fail(429, 'Too many tries. Wait 15 minutes.');
    const s = await inviteFor(req.query.token);
    if (!s) fail(404, 'This invite link has expired or was already used. If you already set up your account, sign in below. Forgot your password? Ask for a new one below.');
    if (isCourse(s)) return { email: s.email, name: s.name, track: TRACKS[s.track].name, course: { videos: videosFor(s.track).length, pass: COURSE.pass, total: COURSE.total, notes: courseNotes(s), chat_first: !!s.interview_first }, terms: [] };
    return { email: s.email, name: s.name, track: TRACKS[s.track].name, join_date: s.join_date, end_date: s.end_date, start_time: DAY.start, end_time: DAY.end, lunch_minutes: DAY.lunchMinutes, zone: zoneLabel(s), terms: termsFor() };
  }));
  app.post('/api/student/setup', send(async (req, res) => {
    if (await limited(req, 'student-invite', 30, 900e3)) fail(429, 'Too many tries. Wait 15 minutes.');
    const b = req.body || {}, s = await inviteFor(b.token);
    if (!s) fail(404, 'This invite link has expired or was already used. If you already set up your account, sign in below. Forgot your password? Ask for a new one below.');
    const p = readProfile(b, { required: true }), course = isCourse(s);
    // The dates and hours are the ones the admin set (locked). An invite from before 20 Dec 2026 without dates gets the next Monday.
    // A course learner has none: only a name and a password.
    if (!course) {
      if (!s.join_date) Object.assign(p, { join_date: nextMonday(tzOf(s)), end_date: endOf(nextMonday(tzOf(s))) });
      Object.assign(p, { start_time: DAY.start, end_time: DAY.end, lunch_minutes: DAY.lunchMinutes });
    }
    const password = String(b.password || '');
    if (password.length < 10 || password.length > 200) fail(400, 'Choose a password of at least 10 characters.');
    if (!course && b.accept_terms !== true) fail(400, 'Read the internship terms and tick the box to accept them.');
    try { await kv.del('STUDENT_LINK', store.sha256(String(b.token)), [{ exists: true }]); }
    catch (e) { if (e instanceof ConditionFailed) fail(404, 'This invite link was already used.'); throw e; }
    const epoch = store.randomToken(9);
    const saved = await updateStudent(s.id, { ...p, pass: await hashPassword(password), epoch, status: 'active', setup_at: nowIso(), ...(!course && { terms_accepted_at: nowIso(), terms_version: TERMS_VERSION }) }, ['link_hash', 'link_expires_at']);
    setSession(res, saved);
    // Welcome on board: the offer letter with their pay, from their own dates and hours (interns only).
    if (!course) await issueOffer(req, saved, { updateStudent }).catch(e => console.error('student offer', e.message));
    return { ok: true };
  }));
  app.post('/api/student/login', send(async (req, res) => {
    if (await limited(req, 'student-login', 10, 900e3)) fail(429, 'Too many attempts. Wait 15 minutes.');
    const s = await getStudent(await studentForEmail(req.body?.email));
    const ok = await checkPassword(String(req.body?.password || ''), s?.pass);
    if (!s || !ok) fail(401, 'Wrong email or password.');
    if (s.status !== 'active') fail(400, s.status === 'ended' ? 'Your access to the students portal has ended.' : 'Open the invite link in your email first.');
    setSession(res, s);
    return { ok: true };
  }));
  // Forgot password: the same answer whether or not the email has an account, so it reveals nothing.
  app.post('/api/student/forgot', send(async req => {
    if (await limited(req, 'student-forgot', 5, 900e3)) fail(429, 'Too many tries. Wait 15 minutes.');
    const email = normEmail(req.body?.email);
    if (!validEmail(email)) fail(400, 'Enter the email you were invited with.');
    const s = await getStudent(await studentForEmail(email));
    if (s?.status === 'active') await newResetLink(req, s).catch(e => console.error('student reset', e.message));
    return { ok: true, message: 'If that email has a student account, we have sent it a link to choose a new password. It works for one hour. Check your spam folder too.' };
  }));
  app.get('/api/student/reset', send(async req => {
    if (await limited(req, 'student-invite', 30, 900e3)) fail(429, 'Too many tries. Wait 15 minutes.');
    const s = await resetFor(req.query.token);
    if (!s) fail(404, RESET_GONE);
    return { email: s.email, name: s.name };
  }));
  app.post('/api/student/reset', send(async (req, res) => {
    if (await limited(req, 'student-invite', 30, 900e3)) fail(429, 'Too many tries. Wait 15 minutes.');
    const b = req.body || {}, s = await resetFor(b.token);
    if (!s) fail(404, RESET_GONE);
    const password = String(b.password || '');
    if (password.length < 10 || password.length > 200) fail(400, 'Choose a password of at least 10 characters.');
    try { await kv.del('STUDENT_RESET', store.sha256(String(b.token)), [{ exists: true }]); }
    catch (e) { if (e instanceof ConditionFailed) fail(404, RESET_GONE); throw e; }
    // A new epoch signs the student out on every other device.
    const saved = await updateStudent(s.id, { pass: await hashPassword(password), epoch: store.randomToken(9), password_reset_at: nowIso() }, ['reset_hash']);
    setSession(res, saved);
    return { ok: true };
  }));
  app.post('/api/student/view', send(async (req, res) => {
    const id = readView(req.body?.token, 'view-link'), s = id && await getStudent(id);
    if (!s || s.status === 'invited') fail(400, 'This link has run out. Press “Open their portal” in the admin again.');
    const v = `${s.id}.${Date.now() + VIEW_MS}`;
    res.cookie(VIEW_COOKIE, `${v}.${viewSign('view', v)}`, { ...cookieOpts, maxAge: VIEW_MS });
    return { ok: true };
  }));
  app.post('/api/student/view/end', send(async (req, res) => { res.clearCookie(VIEW_COOKIE, cookieOpts); return { ok: true }; }));
  app.post('/api/student/logout', send(async (req, res) => {
    const s = await sessionStudent(req);
    if (s) await updateStudent(s.id, { epoch: store.randomToken(9) }); // signs out every device
    res.clearCookie(STUDENT_COOKIE, cookieOpts);
    return { ok: true };
  }));

  app.get('/api/student/me', needStudent, send(async req => {
    const s = req.student;
    if (isCourse(s)) return { ...(await studentOverview(s)), ...(req.viewing && { viewing: true }), documents: studentDocuments(req, s), stipend: null, payments: [] };
    const payments = await listPayments(s.id);
    return { ...(await studentOverview(s)), ...(req.viewing && { viewing: true }), documents: studentDocuments(req, s), stipend: await stipendFor(s, { payments }), payments: payments.map(p => publicPayment(req, s, p)).reverse() };
  }));
  // "I received this": the student confirms a stipend payment reached them.
  app.post('/api/student/payments/:pid/received', needStudent, send(async req => ({ payment: publicPayment(req, req.student, await confirmPayment(req.student, req.params.pid)) })));
  // Students set up before the terms existed (20 Dec 2026) read and accept them once in the portal.
  app.post('/api/student/terms', needStudent, send(async req => {
    if (req.body?.accept !== true) fail(400, 'Tick the box to accept the internship terms.');
    const s = req.student.terms_accepted_at ? req.student : await updateStudent(req.student.id, { terms_accepted_at: nowIso(), terms_version: TERMS_VERSION });
    return { student: publicStudent(s) };
  }));
  // The Start here page opens by itself until the student has seen it once.
  app.post('/api/student/welcome-seen', needStudent, send(async req => {
    const s = req.student.welcome_seen_at ? req.student : await updateStudent(req.student.id, { welcome_seen_at: nowIso() });
    return { student: publicStudent(s) };
  }));
  app.post('/api/student/profile', needStudent, send(async req => {
    const b = req.body || {}, set = readProfile(b, { required: false, current: req.student });
    if ('week' in b) {
      const w = Math.floor(Number(b.week));
      if (!(w >= 1 && w <= 80)) fail(400, 'Unknown week.');
      set.intentions = { ...(req.student.intentions || {}), [w]: text(b.intention, 3000) };
    }
    return { student: publicStudent(await updateStudent(req.student.id, set)) };
  }));
  app.post('/api/student/clock', needStudent, send(async req => { const d = await clock(req.student.id, String(req.body?.action || ''), req.student); return { today: { ...d, ...dayHours(d) } }; }));
  app.post('/api/student/chat', needStudent, send(async req => ({ chat: await chatTurn(req.student, String(req.body?.mode || ''), req.body?.message) })));
  app.post('/api/student/chat/submit', needStudent, send(async req => {
    const mode = String(req.body?.mode || ''), chat = await submitChat(req.student, mode, req.body?.summary || {});
    // End of day: a short thank-you email with the day's hours (never holds up the note).
    if (mode === 'eod') { const day = await getDay(req.student.id, localDate(new Date(), tzOf(req.student))); await sendDayThanks(req, req.student, day, chat, dayHours(day).worked_minutes); }
    return { chat };
  }));

  app.post('/api/student/tasks', needStudent, send(async req => {
    const pday = Math.max(1, programmeDay(req.student.join_date, localDate(new Date(), tzOf(req.student))));
    return { task: await putTask(req.student.id, { title: req.body?.title, detail: req.body?.detail, day: req.body?.day || pday, source: 'self' }) };
  }));
  app.post('/api/student/tasks/next', needStudent, send(async req => ({ task: await nextTask(req.student) })));
  app.post('/api/student/tasks/:tid', needStudent, send(async req => {
    const t = await getTask(req.student.id, req.params.tid);
    if (!t) fail(404, 'Task not found.');
    // Students tick tasks; they edit or remove only the ones they added themselves.
    const b = req.body || {};
    if (b.remove) { if (t.source !== 'self') fail(400, 'Only tasks you added can be removed.'); await deleteTask(req.student.id, t.id); return { removed: true }; }
    const allowed = t.source === 'self' ? b : ('done' in b ? { done: b.done } : {});
    return { task: await editTask(req.student.id, t.id, allowed) };
  }));

  app.post('/api/student/businesses', needStudent, send(async req => ({ business: await makeTestBusiness(req, req.student, req.body?.name) })));

  app.get('/api/student/ask/:cid', needStudent, send(async req => {
    const chat = await getAsk(req.student.id, req.params.cid);
    if (!chat) fail(404, 'This chat is not here any more.');
    return { chat };
  }));
  app.post('/api/student/ask', needStudent, send(async req => askTurn(req.student, req.body?.chat_id, req.body?.message)));
  app.post('/api/student/ask/:cid/delete', needStudent, send(async req => { await deleteAsk(req.student.id, req.params.cid); return { ok: true }; }));
  app.post('/api/student/suggestions', needStudent, send(async req => ({ entry: await addSuggestion(req.student, req.body || {}) })));
  app.post('/api/student/logs', needStudent, send(async req => ({ entry: await addLog(req.student, req.body || {}) })));
  app.get('/api/student/pulse', needStudent, send(async req => pulseFor(req.student)));
  app.post('/api/student/pulse', needStudent, send(async req => { if (!req.viewing) await noteActivity(req.student, req.body || {}); return pulseFor(req.student); }));
  app.post('/api/student/notices/:nid/seen', needStudent, send(async req => seeNotice(req.student, req.params.nid)));
  app.post('/api/student/team-seen', needStudent, send(async req => markTeamSeen(req.student.id, req.body?.items)));
  app.post('/api/student/logs/:lid/shots', needStudent, send(async req => ({ entry: await addShot(req.student.id, req.params.lid, req.body?.image) })));
  app.post('/api/student/logs/:lid/shots/:n/delete', needStudent, send(async req => ({ entry: await removeShot(req.student.id, req.params.lid, req.params.n) })));
  app.get('/api/student/logs/:lid/shots/:n', needStudent, wrap(async (req, res) => sendShot(res, await getShot(req.student.id, req.params.lid, req.params.n))));
  app.post('/api/student/logs/:lid', needStudent, send(async req => {
    const l = await getLog(req.student.id, req.params.lid);
    if (!l) fail(404, 'Not found.');
    return { entry: await editLog(req.student.id, l.id, { fields: { ...l.fields, ...readLogFields(l.track, req.body || {}, { partial: true }) } }) };
  }));

  // A private document link from an email (offer letter, certificate, contribution report).
  app.get('/api/student/verify/:no', send(async req => {
    if (await limited(req, 'student-verify', 40, 900e3)) fail(429, 'Too many checks. Wait 15 minutes and try again.');
    return { certificate: await verifyCertificate(req.params.no) };
  }));
  app.get('/api/student/doc/:token', send(async req => {
    if (await limited(req, 'student-doc', 60, 900e3)) fail(429, 'Too many tries. Wait 15 minutes.');
    const t = readDocToken(req.params.token), s = t && await getStudent(t.id);
    const payment = s && t.kind === 'receipt' ? await getPayment(s.id, t.item) : null;
    const doc = s && (t.kind !== 'receipt' || payment) && documentFor(s, t.kind, { payment });
    if (!doc && s && t.kind === 'offer') fail(404, 'The internship letter is ready once the invite is opened and the terms are accepted. Open the invite link from your email first.');
    if (!doc) fail(404, 'This document link is not valid. Ask the BaseLattice team for a new one.');
    return { document: doc };
  }));

  app.get('/api/student/readings/:rid', needStudent, send(async req => {
    const r = readingById(req.params.rid);
    if (!r || !readingFor(r, req.student.track) || (isCourse(req.student) && !r.tracks?.includes(req.student.track))) fail(404, 'Unknown reading.');
    return { reading: r };
  }));

  app.post('/api/student/videos/:vid/check', needStudent, send(async req => ({ check: await checkTurn(req.student, req.params.vid, req.body?.message) })));
  // The free course: the test after a video (students-quizzes.js). Each answer comes back with the
  // course's state, so the portal can say when the certificate is ready.
  const courseState = async req => {
    const s = await getStudent(req.student.id), rows = await quizRows(s.id), list = videosFor(s.track);
    return { passed: list.filter(v => rows[v.id]?.passed_at).length, videos: list.length, done: !!s.course_completion, documents: studentDocuments(req, s) };
  };
  app.get('/api/student/videos/:vid/quiz', needStudent, send(async req => ({ quiz: await openQuiz(req.student, req.params.vid) })));
  app.post('/api/student/videos/:vid/quiz', needStudent, send(async req => { const quiz = await takeQuiz(req, req.student, req.params.vid, req.body || {}); return { quiz, course: await courseState(req) }; }));
  app.post('/api/student/videos/:vid/quiz/mark', needStudent, send(async req => { const quiz = await remarkQuiz(req, req.student, req.params.vid); return { quiz, course: await courseState(req) }; }));
  // "Explain this question": Rodo explains a question or the written task, and answers the learner's follow-ups.
  app.post('/api/student/videos/:vid/quiz/help', needStudent, send(async req => ({ help: await helpQuiz(req.student, req.params.vid, req.body || {}) })));
  // The free course's assignments (students-assignments.js): real work, marked by Rodo out of 10.
  // Each answer comes back with the list, so the portal can show what is done and what opens next.
  const workState = async req => { const [works, rows] = await Promise.all([workRows(req.student.id), quizRows(req.student.id)]); return workList(req.student, works, rows); };
  app.get('/api/student/work/:aid', needStudent, send(async req => ({ work: await openWork(req.student, req.params.aid) })));
  app.post('/api/student/work/:aid', needStudent, send(async req => { const work = await sendWork(req.student, req.params.aid, req.body || {}); return { work, list: await workState(req) }; }));
  app.post('/api/student/work/:aid/mark', needStudent, send(async req => { const work = await remarkWork(req.student, req.params.aid); return { work, list: await workState(req) }; }));
  // The free course's first chat with Rodo (students-interview.js). Finished, it opens video 1; the
  // portal then asks for the summary for the team (once; the team can ask again in the admin).
  app.get('/api/student/interview', needStudent, send(async req => ({ interview: await openInterview(req.student) })));
  app.post('/api/student/interview', needStudent, send(async req => ({ interview: await interviewTurn(req.student, req.body?.message, { updateStudent }) })));
  app.post('/api/student/interview/finish', needStudent, send(async req => ({ interview: await finishInterview(req.student, { updateStudent }) })));
  app.post('/api/student/interview/summary', needStudent, send(async req => { await summarizeInterview(await getStudent(req.student.id)); return { ok: true }; }));
  // Today at work (students-workday.js): each day the learner tells Rodo the tasks they got at work and
  // he helps with each one; the team reads it. When a day is done the portal asks for the summary.
  app.get('/api/student/workday', needStudent, send(async req => openWorkday(req.student, Date.now(), { viewing: !!req.viewing })));
  app.get('/api/student/workday/:date', needStudent, send(async req => ({ day: await openPastDay(req.student, req.params.date) })));
  app.post('/api/student/workday', needStudent, send(async req => workdayTurn(req.student, req.body?.message, { updateStudent })));
  app.post('/api/student/workday/finish', needStudent, send(async req => ({ workday: await finishWorkday(req.student, { updateStudent }) })));
  app.post('/api/student/workday/summary', needStudent, send(async req => { await summarizeWorkday(await getStudent(req.student.id), String(req.body?.date || ''), { updateStudent }); return { ok: true }; }));
  app.post('/api/student/workday/settings', needStudent, send(async req => ({ settings: await saveWorkdaySettings(req.student, req.body || {}, { updateStudent }) })));

  app.post('/api/student/videos/:vid', needStudent, send(async req => {
    const list = videosFor(req.student.track), i = list.findIndex(x => x.id === req.params.vid), v = list[i];
    if (!v) fail(404, 'Unknown video.');
    // A course to watch: every video open, in any order.
    if (!isWatch(req.student)) {
      if (interviewPending(req.student)) fail(400, 'First, the chat with BaseLattice on the Course page. Video 1 opens after it.');
      const gates = await videoGates(req.student), watched = isCourse(req.student) ? await videoProgress(req.student.id) : {};
      if (videoLocked(i, gates, list, watched)) fail(400, isCourse(req.student) ? lockedWhy(i, gates, list, watched) : `First tell BaseLattice what you understood from “${list[i - 1].title}”.`);
    }
    const cur = strip(await kv.get(`ST#${req.student.id}`, `VIDEO#${v.id}`, { consistent: true })) || {};
    const row = watchStep(v, cur, req.body || {});
    await kv.put({ pk: `ST#${req.student.id}`, sk: `VIDEO#${v.id}`, ...row });
    return { progress: row };
  }));
}

/* The student's documents, as private links (shown in the portal's Profile page). */
export const studentDocuments = (req, s) => isCourse(s) ? (s.course_completion ? [{ kind: 'course', label: 'Course certificate', link: docLink(req, s.id, 'course') }] : []) : [
  { kind: 'offer', label: 'Internship letter', link: docLink(req, s.id, 'offer') },
  ...(s.completion ? [{ kind: 'certificate', label: 'Experience certificate', link: docLink(req, s.id, 'certificate') }, { kind: 'report', label: 'Contribution report', link: docLink(req, s.id, 'report') }] : []),
];

/* The student's own pay, set by the admin: { country, hourly_rate } (both or neither). Returns
   the pay to store, or null when neither is given. */
export function hasPay(b) { return b && ((b.country ?? '') !== '' || (b.hourly_rate ?? '') !== ''); }
export function readPay(b) {
  if (!hasPay(b)) return null;
  const code = String(b.country ?? '').trim().toUpperCase(), rate = Number(b.hourly_rate);
  if (!code || (b.hourly_rate ?? '') === '') fail(400, 'Give both the country and the hourly rate, or neither.');
  const c = PAY_COUNTRIES[code];
  if (!c) fail(400, `Unknown country. Choose one of: ${Object.keys(PAY_COUNTRIES).join(', ')}.`);
  if (!(Number.isFinite(rate) && rate > 0 && rate <= 1e6)) fail(400, 'The hourly rate must be a number above 0.');
  return { country: code, currency: c.currency, hourly_rate: Math.round(rate * 100) / 100, set_at: nowIso() };
}

/* Joining date, end date and daily hours, from the setup form, the portal or the admin. */
/* Name (the student or the admin), and the start Monday (the admin only: dates=true). The dates
   are Monday to Friday and the hours 10:00–17:00, locked: a student cannot change them. */
export function readProfile(b, { required, current = {}, dates = false }) {
  const set = {};
  if ('name' in b) { set.name = text(b.name, 80); if (required && !set.name) fail(400, 'Enter your name.'); }
  if (dates && 'join_date' in b && b.join_date !== current.join_date) {
    checkStart(b.join_date, tzOf(current));
    Object.assign(set, { join_date: b.join_date, end_date: endOf(b.join_date), start_time: DAY.start, end_time: DAY.end, lunch_minutes: DAY.lunchMinutes });
  }
  return set;
}
