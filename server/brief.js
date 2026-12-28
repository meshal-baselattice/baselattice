/* The daily brief (roundtable step 3). Rules only: no AI, no cost.
   - One question a day: the single unknown most likely to change a near-term decision.
     Any answer (including "Not now") ends today's questions; silence changes nothing.
   - Catch-up: after a gap, a short dated recap of what passed its date while away.
     Nothing is marked done or paid because the owner was away.
   Answers that change records go through the ordinary record routes from the browser;
   this file only keeps the question log and visit dates in the workspace profile. */
import * as store from './store.js';
import { PilotError } from './pilot.js';
import { needsReview, isStale } from './facts.js';
import { balance, paidSoFar } from './money.js';

const fail = (status, message) => { throw new PilotError(status, message); };
const DAY = 864e5;
export const AWAY_DAYS = 3;            // a gap this long brings the catch-up
const LOG_MAX = 40;
const REST_DAYS = { not_now: 7, dont_know: 7, not_yet: 3 };   // before the same question returns

const isoDay = d => new Date(d).toISOString().slice(0, 10);
const addDays = (day, n) => isoDay(Date.parse(`${day}T00:00:00Z`) + n * DAY);
const daysBetween = (a, b) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / DAY);
const validDay = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && isoDay(Date.parse(`${v}T00:00:00Z`)) === v;
const label = r => r.title || r.name || r.text || r.customer || r.supplier || r.number || r.type;
const updatedDay = r => (r.updated_at || r.created_at || '').slice(0, 10) || null;

/* The owner's local day, as their browser reports it, kept within a day of the server's. */
export function ownerToday(value, now = Date.now()) {
  const server = isoDay(now);
  return validDay(value) && Math.abs(daysBetween(server, value)) <= 1 ? value : server;
}

/* Candidate questions, most material first. Each has stable id, the record it is about and
   the quick answers the browser offers. Hidden from the owner's own view: nothing. */
export function questions(records = [], today) {
  const out = [];
  const active = records.filter(r => !r.deleting);
  for (const d of active.filter(r => r.type === 'decision' && r.status === 'open' && r.decide_by)) {
    const left = daysBetween(today, d.decide_by);
    if (left <= 2) out.push({ id: `decide:${d.id}:${d.decide_by}`, kind: 'decision', type: 'decision', rid: d.id, weight: 100 - left * 5,
      text: left < 0 ? `You planned to decide “${label(d)}” by ${d.decide_by}. Is it still open?` : `You planned to decide “${label(d)}” by ${d.decide_by}. Ready to choose?`,
      why: 'A decision date is close.', answers: ['open', 'later', 'not_now'] });
  }
  for (const i of active.filter(r => r.type === 'invoice' && r.status === 'sent' && r.due && balance(r) > 0)) {
    const left = daysBetween(today, i.due);
    if (left > 3) continue;
    const owed = balance(i), part = paidSoFar(i) > 0;
    out.push({ id: `paid:${i.id}:${i.due}:${owed}`, kind: 'invoice', type: 'invoice', rid: i.id, amount: Number(i.amount) || 0, balance: owed, weight: (left < 0 ? 80 : 60) + Math.min(15, Math.log10(owed + 1) * 3),
      text: part ? `Has ${i.customer || 'the customer'} paid the rest of${i.number ? ` invoice ${i.number}` : ' this invoice'}?` : `Has ${i.customer || 'the customer'} paid${i.number ? ` invoice ${i.number}` : ' this invoice'}?`,
      why: left < 0 ? `It was due ${-left} day${left === -1 ? '' : 's'} ago.` : left === 0 ? 'It is due today.' : `It is due in ${left} day${left === 1 ? '' : 's'}.`,
      answers: ['paid', 'part', 'not_yet', 'dont_know'] });
  }
  for (const t of active.filter(r => r.type === 'task' && r.status !== 'done' && r.due && r.due < today && r.priority === 'high')) {
    out.push({ id: `done:${t.id}:${t.due}`, kind: 'task', type: 'task', rid: t.id, weight: 50 + Math.min(10, daysBetween(t.due, today)),
      text: `Is “${label(t)}” done?`, why: `It was due ${t.due}.`, answers: ['done', 'not_yet', 'not_now'] });
  }
  for (const f of active.filter(r => r.type === 'fact' && needsReview(r, today))) {
    out.push({ id: `fact:${f.id}:${f.revision || 0}`, kind: 'fact', type: 'fact', rid: f.id, weight: (f.conflicts || []).length ? 45 : isStale(f, today) ? 35 : 30,
      text: `Is this still right? “${label(f)}”`, why: (f.conflicts || []).length ? 'Two facts disagree.' : isStale(f, today) ? `It was due for a check on ${f.check_by}.` : 'BaseLattice has not confirmed it with you yet.',
      answers: ['right', 'changed', 'dont_know'] });
  }
  for (const q of out) {
    const r = active.find(x => x.type === q.type && x.id === q.rid);
    q.last_updated = r ? (r.confirmed_at || r.updated_at || r.created_at || '').slice(0, 10) || null : null;
  }
  return out.sort((a, b) => b.weight - a.weight);
}

/* Today's one question, or why there is none. */
export function todaysQuestion(records, profile = {}, today) {
  const log = Array.isArray(profile.briefLog) ? profile.briefLog : [];
  const answeredToday = log.find(e => e.on === today);
  if (answeredToday) return { question: null, answeredToday };
  const resting = id => log.some(e => e.id === id && REST_DAYS[e.answer] && daysBetween(e.on, today) < REST_DAYS[e.answer]);
  const list = questions(records, today).filter(q => !resting(q.id));
  return { question: list[0] || null, waiting: Math.max(0, list.length - 1) };
}

/* What passed its date while the owner was away. Dates only; no status is assumed. */
export function catchUp(records = [], from, to) {
  if (!validDay(from) || !validDay(to) || daysBetween(from, to) < AWAY_DAYS) return null;
  const within = d => typeof d === 'string' && d > from && d <= to;
  const active = records.filter(r => !r.deleting);
  const items = [
    ...active.filter(r => r.type === 'task' && r.status !== 'done' && within(r.due)).map(r => ({ kind: 'task', id: r.id, text: label(r), on: r.due, what: 'Task due' })),
    ...active.filter(r => r.type === 'invoice' && r.status === 'sent' && within(r.due)).map(r => ({ kind: 'invoice', id: r.id, text: `${r.customer || 'Customer'}${r.number ? ` · ${r.number}` : ''}`, on: r.due, what: 'Payment due', amount: r.amount })),
    ...active.filter(r => r.type === 'bill' && r.status === 'unpaid' && within(r.due)).map(r => ({ kind: 'bill', id: r.id, text: r.supplier || 'Bill', on: r.due, what: 'Bill due', amount: r.amount })),
    ...active.filter(r => r.type === 'decision' && r.status === 'open' && within(r.decide_by)).map(r => ({ kind: 'decision', id: r.id, text: label(r), on: r.decide_by, what: 'Decision date' })),
    ...active.filter(r => r.type === 'fact' && within(r.check_by) && isStale(r, to)).map(r => ({ kind: 'fact', id: r.id, text: label(r), on: r.check_by, what: 'Fact to recheck' })),
    ...active.filter(r => r.type === 'reminder' && r.status === 'open' && within(String(r.at || '').slice(0, 10))).map(r => ({ kind: 'reminder', id: r.id, text: label(r), on: String(r.at).slice(0, 10), what: 'Reminder' })),
  ].sort((a, b) => a.on.localeCompare(b.on));
  return { from, to, days: daysBetween(from, to), items: items.slice(0, 12), more: Math.max(0, items.length - 12) };
}

/* Visit dates: lastSeen moves at most hourly; a gap of AWAY_DAYS or more opens a catch-up. */
export async function noteVisit(pilotId, profile, now = Date.now()) {
  if (!profile?.setupDone) return profile;
  const last = profile.lastSeenAt ? Date.parse(profile.lastSeenAt) : 0;
  if (last && now - last < 3600e3) return profile;
  const stamp = new Date(now).toISOString();
  const away = last && now - last >= AWAY_DAYS * DAY ? { awayFrom: profile.lastSeenAt, returnedAt: stamp } : {};
  await store.wsSaveProfile(pilotId, { lastSeenAt: stamp, ...away });
  return { ...profile, lastSeenAt: stamp, ...away };
}

const ANSWERS = new Set(['open', 'later', 'not_now', 'paid', 'part', 'not_yet', 'dont_know', 'done', 'right', 'changed']);

export function installBriefRoutes({ app, wrap, needPilot }) {
  const brief = async (req, profile) => {
    const today = ownerToday(req.query?.today || req.body?.today);
    const records = await store.wsList(req.pilot.id);
    const { question, answeredToday, waiting = 0 } = todaysQuestion(records, profile, today);
    const showCatchUp = profile?.awayFrom && profile?.returnedAt && profile.catchUpSeen !== profile.returnedAt && Date.now() - Date.parse(profile.returnedAt) < 2 * DAY;
    return { today, question, answeredToday: answeredToday || null, waiting, catchUp: showCatchUp ? catchUp(records, profile.awayFrom.slice(0, 10), today) : null, lastSeenAt: profile?.lastSeenAt || null };
  };
  app.get('/api/ws/brief', needPilot, wrap(async (req, res) => {
    const profile = await store.wsProfile(req.pilot.id);
    if (!profile?.setupDone) return res.json({ question: null, catchUp: null });
    res.json(await brief(req, profile));
  }));
  // Only records that the owner chose an answer. Any record change is a separate, ordinary request.
  app.post('/api/ws/brief/answer', needPilot, wrap(async (req, res) => {
    const { id, answer } = req.body || {};
    if (typeof id !== 'string' || !id || id.length > 120) fail(400, 'That question was not recognised.');
    if (!ANSWERS.has(answer)) fail(400, 'Choose one of the answers.');
    const profile = await store.wsProfile(req.pilot.id);
    if (!profile?.setupDone) fail(409, 'Finish setting up your workspace first.');
    const today = ownerToday(req.body?.today);
    const log = [...(Array.isArray(profile.briefLog) ? profile.briefLog : []).filter(e => !(e.id === id && e.on === today)), { id, answer, on: today, at: new Date().toISOString() }].slice(-LOG_MAX);
    await store.wsSaveProfile(req.pilot.id, { briefLog: log });
    res.json(await brief(req, { ...profile, briefLog: log }));
  }));
  app.post('/api/ws/brief/catch-up-seen', needPilot, wrap(async (req, res) => {
    const profile = await store.wsProfile(req.pilot.id);
    if (profile?.returnedAt) await store.wsSaveProfile(req.pilot.id, { catchUpSeen: profile.returnedAt });
    res.json({ ok: true });
  }));
}
