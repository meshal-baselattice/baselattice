/* STUDENTS module: the internship documents and the emails around them.
   - Offer: when a student finishes setup, their pay is worked out from their own hourly rate and
     currency if the admin set one (student.pay), otherwise from their area's day rate in rupees
     (students-plan.js TRACKS[*].day_rate_inr for 8 hours), and their own dates and daily hours, kept
     on the student row (offer) and sent in a "Welcome on board" email with the offer letter.
   - End of day: when the end-of-day note is sent, a short thank-you email with the day's hours.
   - Completion: the admin completes the internship. Rodo writes a contribution report from the
     student's standups, notes, tasks and log (one AI call), the experience certificate is issued
     (completion on the student row) and a thank-you email links to both.
   Each document opens from a private link, /?doc=<token> on the students portal, on any device
   (phones too): the token is signed with the session secret, so it needs no sign-in and cannot be
   guessed. GET /api/student/doc/:token returns what the page draws.
   - Receipt: one for each stipend payment the admin records (students.js addPayment). Its link
     names the payment too: receipt.<student id>_<payment id>.<signature>.
   - Course certificate (24 Dec 2026): a learner on the free course gets it by themselves when they
     pass the last test (students-quizzes.js): completeCourse, kind 'course'. */
import crypto from 'node:crypto';
import { config } from './config.js';
import { assistantCall } from './ai.js';
import * as store from './store.js';
import { ConditionFailed } from './kv.js';
import { sendStudentWelcome, sendStudentDayThanks, sendStudentCompletion, sendStudentReceipt, sendStudentCourseDone } from './mail.js';
import { baseUrl } from './http.js';
import { TRACKS, PAY, CURRENCY_LOCALE, ISSUER, termsFor, TERMS_VERSION, PAY_COUNTRIES, PAY_METHODS, DEFAULT_STUDENT_TZ, COURSE } from './students-plan.js';

const DOC_KINDS = ['offer', 'certificate', 'report', 'receipt', 'course'];
const text = (v, max) => String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const nowIso = () => new Date().toISOString();
const mins = t => { const [h, m] = String(t || '').split(':').map(Number); return h * 60 + m; };
const isWorkday = date => ![0, 6].includes(new Date(`${date}T12:00:00Z`).getUTCDay());
const addDays = (date, n) => new Date(Date.parse(`${date}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);
const round2 = n => Math.round(n * 100) / 100;
/* An amount in a currency, written the local way (₹1,875 · AED 400 · £62.50). Whole amounts show no decimals. */
export const money = (n, currency = PAY.currency) => new Intl.NumberFormat(CURRENCY_LOCALE[currency] || 'en-US', { style: 'currency', currency, maximumFractionDigits: Number.isInteger(n) ? 0 : 2 }).format(n);
export const inr = n => money(n, 'INR');
const portalUrl = req => (config.studentsUrl || `${baseUrl(req)}/students`).replace(/\/$/, '');
const siteUrl = req => config.publicUrl || baseUrl(req);

/* Working days (Monday to Friday, and the joining day even on a weekend) from the joining date to
   the end date, both included. */
export function workingDays(join, end) {
  if (!join || !end || end < join) return 0;
  let n = 0;
  for (let d = join, guard = 0; d <= end && guard < 800; d = addDays(d, 1), guard++) if (d === join || isWorkday(d)) n++;
  return n;
}

/* The offer, from the student's own rate (or else the area's day rate) and their own dates and hours. */
export function offerFor(s) {
  const t = TRACKS[s.track];
  const own = s.pay?.hourly_rate > 0 && CURRENCY_LOCALE[s.pay.currency] ? s.pay : null;
  const hourly = own ? round2(own.hourly_rate) : round2(t.day_rate_inr / PAY.fullDayHours);
  const dayRate = own ? round2(hourly * PAY.fullDayHours) : t.day_rate_inr;
  const dailyMinutes = Math.max(0, mins(s.end_time) - mins(s.start_time) - (s.lunch_minutes || 0));
  const dailyHours = round2(dailyMinutes / 60), days = workingDays(s.join_date, s.end_date);
  return {
    role: t.role, track: t.name, currency: own ? own.currency : PAY.currency, ...(own && { country: own.country }), day_rate: dayRate, full_day_hours: PAY.fullDayHours, hourly_rate: hourly,
    start_time: s.start_time, end_time: s.end_time, lunch_minutes: s.lunch_minutes || 0, daily_hours: dailyHours,
    join_date: s.join_date, end_date: s.end_date, working_days: days, total_hours: round2(dailyHours * days),
    daily_pay: round2(hourly * dailyHours), estimated_total: Math.round(hourly * dailyHours * days),
  };
}

/* ---------- private document links ---------- */
const sig = (id, kind) => crypto.createHmac('sha256', config.sessionSecret).update(`student-doc:${id}:${kind}`).digest('base64url').slice(0, 32);
// item: the payment a receipt is for (receipts only).
export const docToken = (id, kind, item) => { const key = item ? `${id}_${item}` : id; return `${kind}.${key}.${sig(key, kind)}`; };
export function readDocToken(token) {
  const [kind, key, mac] = String(token || '').split('.');
  const m = /^([a-z0-9]{8,40})(?:_([a-z0-9]{8,40}))?$/.exec(key || '');
  if (!DOC_KINDS.includes(kind) || !m || typeof mac !== 'string' || !!m[2] !== (kind === 'receipt')) return null;
  const want = sig(key, kind);
  return mac.length === want.length && crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(want)) ? { kind, id: m[1], ...(m[2] && { item: m[2] }) } : null;
}
export const docLink = (req, id, kind, item) => `${portalUrl(req)}?doc=${encodeURIComponent(docToken(id, kind, item))}`;

/* ---------- emails ---------- */
export async function issueOffer(req, s, { updateStudent }) {
  const offer = { ...offerFor(s), ref: `BL-OFFER-${s.id.slice(-6).toUpperCase()}`, issued_at: nowIso() };
  await updateStudent(s.id, { offer });
  const r = await sendStudentWelcome({ to: s.email, name: s.name, offer: { ...offer, money: moneyLabels(offer), issuer: ISSUER.name }, link: docLink(req, s.id, 'offer'), portal: portalUrl(req), site: siteUrl(req) });
  await updateStudent(s.id, { offer_delivery: { sent: r.sent === true, ...(r.reason && { reason: String(r.reason).slice(0, 300) }), at: nowIso() } });
  return offer;
}
/* The offer's amounts written out, in the offer's currency (older offers have none: rupees). */
export const moneyLabels = o => {
  const c = o.currency || PAY.currency;
  return { day_rate: money(o.day_rate, c), hourly_rate: money(o.hourly_rate, c), daily_pay: money(o.daily_pay, c), estimated_total: money(o.estimated_total, c) };
};

/* The receipt email for a payment (p as publicPayment gives it). */
export const sendReceipt = (req, s, p) => sendStudentReceipt({ to: s.email, name: s.name, amount: p.money.amount, paid_on: p.paid_on, method: p.method_label, reference: p.reference, no: p.no, link: p.receipt, portal: portalUrl(req), site: siteUrl(req) });

export function sendDayThanks(req, s, day, eod, worked) {
  return sendStudentDayThanks({ to: s.email, name: s.name, date: day.date, did: eod.summary?.did, learned: eod.summary?.learned, worked_minutes: worked, late: !!eod.late, portal: portalUrl(req), site: siteUrl(req) })
    .catch(e => ({ sent: false, reason: e.message }));
}

/* ---------- completion: the contribution report and the certificate ---------- */
const REPORT_SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    highlights: { type: 'array', items: { type: 'string' } },
    skills: { type: 'array', items: { type: 'string' } },
    thanks: { type: 'string' },
  },
  required: ['summary', 'highlights', 'skills', 'thanks'],
  additionalProperties: false,
};
function reportSystem(s, t) {
  return `You are BaseLattice, the AI teammate of the BaseLattice team, an AI business assistant for small businesses. ${s.name || 'A student'} has finished an internship as ${t.role} (${t.name}).
Write their contribution report from the record below: their daily standups and end-of-day notes, the tasks they finished and their work log.
- summary: 2 or 3 sentences in the third person, by first name, on what they worked on and what it added to BaseLattice.
- highlights: 3 to 6 specific contributions, each one short sentence starting with a verb, taken only from the record (name real things: bugs found, reels researched, code they changed).
- skills: 4 to 6 short skills they built, framed around working with AI (for example "Testing AI answers for accuracy").
- thanks: one warm sentence of thanks from the BaseLattice team.
Plain, calm and specific. Never invent work that is not in the record. If the record is thin, keep it short and honest.`;
}
function recordFor(s, { days, tasks, logs }) {
  const t = TRACKS[s.track], lines = [];
  for (const d of [...days].sort((a, b) => a.date.localeCompare(b.date))) {
    const st = d.standup?.summary, eod = d.eod?.summary;
    if (!st && !eod) continue;
    lines.push(`${d.date}: ${eod ? `did: ${eod.did}; learned: ${eod.learned}` : `planned: ${st.today}`}`);
  }
  const done = tasks.filter(x => x.done_at).map(x => `- ${x.title}`);
  const log = logs.map(l => `- ${l.fields?.title || l.fields?.what || l.fields?.link || t.log.one} (${t.log.statuses[l.status] || l.status})`);
  return `Daily notes:\n${lines.join('\n') || '(none)'}\n\nTasks finished:\n${done.join('\n') || '(none)'}\n\n${t.log.label} logged:\n${log.join('\n') || '(none)'}`.slice(0, 14000);
}
function mockReport(s, t, { tasks, logs }) {
  const first = (s.name || 'The intern').split(' ')[0];
  return {
    summary: `${first} worked as ${t.role} at BaseLattice, finishing ${tasks.filter(x => x.done_at).length} planned tasks and logging ${logs.length} ${t.log.label.toLowerCase()}.`,
    highlights: tasks.filter(x => x.done_at).slice(0, 4).map(x => `Completed: ${x.title}.`),
    skills: t.skills,
    thanks: `Thank you, ${first}, for your time and care with BaseLattice.`,
  };
}

export async function completeInternship(req, s, { listDays, listTasks, listLogs, dayHours, updateStudent }) {
  const t = TRACKS[s.track];
  const [days, tasks, logs] = await Promise.all([listDays(s.id, 400), listTasks(s.id), listLogs(s.id)]);
  const present = days.filter(d => d.clock_in);
  const minutes = present.reduce((n, d) => n + (d.clock_out ? dayHours(d).worked_minutes : 0), 0);
  const stats = {
    days_present: present.length, hours: round2(minutes / 60), notes: days.filter(d => d.eod?.submitted_at).length,
    standups: days.filter(d => d.standup?.submitted_at).length, tasks_done: tasks.filter(x => x.done_at).length, log_entries: logs.length, log_label: t.log.label,
  };
  let out;
  try {
    out = await assistantCall({
      pilotId: `student:${s.id}`, purpose: 'assistant', system: reportSystem(s, t), schema: REPORT_SCHEMA,
      messages: [{ role: 'user', content: recordFor(s, { days, tasks, logs }) }], mock: async () => mockReport(s, t, { tasks, logs }),
    });
  } catch (e) {
    console.error('student report', e.message);
    out = mockReport(s, t, { tasks, logs }); // the certificate never waits on the AI
  }
  const report = {
    summary: text(out.summary, 900), highlights: (out.highlights || []).map(h => text(h, 240)).filter(Boolean).slice(0, 6),
    skills: (out.skills || []).map(h => text(h, 120)).filter(Boolean).slice(0, 6), thanks: text(out.thanks, 300),
  };
  if (!report.skills.length) report.skills = t.skills;
  const at = nowIso(), year = at.slice(0, 4);
  const completion = {
    role: t.role, track: t.name, from: s.join_date || '', to: s.end_date || at.slice(0, 10), issued_at: at,
    certificate_no: s.completion?.certificate_no || `BL-INT-${year}-${s.id.slice(-6).toUpperCase()}`, stats, report,
    ...(s.offer && { pay: { hourly_rate: s.offer.hourly_rate, currency: s.offer.currency, earned: Math.round(s.offer.hourly_rate * stats.hours) } }),
  };
  await updateStudent(s.id, { completion });
  const r = await sendStudentCompletion({
    to: s.email, name: s.name, role: t.role, from: completion.from, to_date: completion.to, stats, report,
    certificate: docLink(req, s.id, 'certificate'), contribution: docLink(req, s.id, 'report'), site: siteUrl(req),
  });
  const saved = await updateStudent(s.id, { completion: { ...completion, delivery: { sent: r.sent === true, ...(r.reason && { reason: String(r.reason).slice(0, 300) }), at: nowIso() } } });
  return saved.completion;
}

/* ---------- the free course: the certificate (24 Dec 2026) ----------
   Issued by itself when the learner passes the last test: a certificate number (BL-CRS-<year>-<6>)
   and the average score, kept on the student row (course_completion), and an email with the link.
   The claim (course_claim) makes sure it is issued and emailed once, even if two tests finish at
   the same moment. Returns the completion, or null when it was issued already. */
export async function completeCourse(req, s, { scores }) {
  const kv = store.studentsKV, t = TRACKS[s.track], at = nowIso(), got = scores.filter(x => x != null);
  const completion = {
    course: t.name, label: t.label, videos: scores.length, average: Math.round(got.reduce((a, b) => a + b, 0) / (got.length || 1) * 10) / 10,
    pass: COURSE.pass, total: COURSE.total, issued_at: at, certificate_no: `BL-CRS-${at.slice(0, 4)}-${s.id.slice(-6).toUpperCase()}`,
  };
  try { await kv.update('STUDENT', s.id, { set: { course_completion: completion, course_claim: 1, updated_at: at } }, [{ exists: true }, { attr: 'course_claim', missingOrLte: 0 }]); }
  catch (e) { if (e instanceof ConditionFailed) return null; throw e; }
  const r = await sendStudentCourseDone({ to: s.email, name: s.name, course: t.name, videos: completion.videos, average: completion.average, total: COURSE.total, no: completion.certificate_no, certificate: docLink(req, s.id, 'course'), portal: portalUrl(req), site: siteUrl(req) })
    .catch(e => ({ sent: false, reason: e.message }));
  const delivery = { sent: r.sent === true, ...(r.reason && { reason: String(r.reason).slice(0, 300) }), at: nowIso() };
  await kv.update('STUDENT', s.id, { set: { course_completion: { ...completion, delivery } } }, [{ exists: true }]).catch(() => {});
  return { ...completion, delivery };
}

/* What a document page draws. Only the student's name, role and dates, never the email. */
export function documentFor(s, kind, { payment } = {}) {
  // Signed by the founder personally: BaseLattice is not yet a registered company (ISSUER).
  const base = { kind, name: s.name || 'Student', company: 'BaseLattice', site: 'baselattice.com', issuer_status: ISSUER.status, signer: { name: ISSUER.name, title: ISSUER.title },
    time_zone: PAY_COUNTRIES[s.pay?.country]?.tz || DEFAULT_STUDENT_TZ, zone: `${PAY_COUNTRIES[s.pay?.country]?.name || 'India'} time` };
  if (kind === 'offer') {
    // No offer before the student has set their dates and hours (opening the invite).
    if (!s.offer && !(s.join_date && s.end_date && s.pass)) return null;
    const offer = s.offer || { ...offerFor(s), ref: `BL-OFFER-${s.id.slice(-6).toUpperCase()}`, issued_at: s.setup_at || nowIso() };
    const money = moneyLabels(offer);
    return { ...base, offer: { ...offer, money }, skills: TRACKS[s.track]?.skills || [], terms: termsFor(`${money.hourly_rate} an hour`), contact: ISSUER.contact,
      accepted: s.terms_accepted_at ? { at: s.terms_accepted_at, version: s.terms_version || TERMS_VERSION } : null };
  }
  if (kind === 'receipt') {
    if (!payment) return null;
    const p = payment, c = p.currency, o = s.offer || offerFor(s), total = round2(p.paid_before + p.amount);
    return { ...base, contact: ISSUER.contact, receipt: {
      no: p.no, paid_on: p.paid_on, method: PAY_METHODS[p.method] || p.method, reference: p.reference, note: p.note,
      created_at: p.created_at, received_at: p.received_at || null, cancelled_at: p.cancelled_at || null, cancel_reason: p.cancel_reason || '',
      role: o.role, track: o.track, from: s.join_date, to: s.end_date, hours: p.earned_then.hours,
      money: { amount: money(p.amount, c), hourly_rate: money(p.earned_then.hourly_rate, c), earned: money(p.earned_then.amount, c), paid_before: money(p.paid_before, c), paid_total: money(total, c),
        due: money(Math.max(0, round2(p.earned_then.amount - total)), c) },
      due: Math.max(0, round2(p.earned_then.amount - total)), first: !p.paid_before,
    } };
  }
  if (kind === 'course') {
    if (!s.course_completion) return null;
    const c = s.course_completion;
    return { ...base, course: { course: c.course, videos: c.videos, average: c.average, pass: c.pass, total: c.total, issued_at: c.issued_at, certificate_no: c.certificate_no, skills: TRACKS[s.track]?.skills || [] } };
  }
  if (!s.completion) return null;
  const c = s.completion;
  return { ...base, completion: { role: c.role, track: c.track, from: c.from, to: c.to, issued_at: c.issued_at, certificate_no: c.certificate_no, stats: c.stats, report: c.report } };
}
