/* ADMIN module: the Home feed. What happened across the platform in the last days, as cards the
   admin reads and closes: website requests, new clients, plans confirmed, things a client asked for
   that Rodo cannot build, change requests, data imports, AI credit requests, import incidents,
   challenges and students. Each card has a stable id, so closing it sticks.

   Storage: the setting 'home_closed' = { ids: { <card id>: <closed at> } }, the newest 500 kept.
   Nothing here changes a client's data; it only reads. */
import crypto from 'node:crypto';
import * as store from './store.js';
import { wrap } from './http.js';
import { changeRequests } from './journey.js';
import { listChallenges } from './admin-challenges.js';
import { listStudents } from './students.js';

const DAYS = 7, KEEP = 500;
const short = (v, max = 160) => { const t = String(v ?? '').replace(/\s+/g, ' ').trim(); return t.length > max ? `${t.slice(0, max - 1)}…` : t; };
const hash = v => crypto.createHash('sha1').update(String(v)).digest('hex').slice(0, 12);
export const closedOf = async () => { const c = await store.getSetting('home_closed', null); return c && typeof c.ids === 'object' && c.ids ? c.ids : {}; };

/* Every card: { id, kind, at, title, text, href }. Kinds the page knows: request, client, plan,
   cannot, change, import, credits, incident, challenge, student. */
export async function feedCards({ days = DAYS, now = Date.now() } = {}) {
  const since = new Date(now - days * 864e5).toISOString();
  const recent = at => typeof at === 'string' && at >= since;
  const cards = [];
  const add = c => { if (recent(c.at)) cards.push(c); };
  const safe = async (fn, fallback) => { try { return await fn(); } catch (e) { console.error('[feed]', e?.message); return fallback; } };

  const [requests, sessions, imports, incidents, challenges, students] = await Promise.all([
    safe(() => store.listRequests(200), []), safe(() => store.listSessions(null), []), safe(() => store.listImportRequests(200), []),
    safe(() => store.listIncidents(100), []), safe(async () => (await listChallenges()).challenges, []), safe(() => listStudents(), []),
  ]);

  for (const r of requests) add({ id: `req-${r.id}`, kind: 'request', at: r.created_at, title: `New request from the website: ${short(r.business || r.name, 80)}`,
    text: short([r.name, r.sector, r.note].filter(Boolean).join(' · ')), href: `#requests?record=${encodeURIComponent(r.id)}`, open: r.status === 'new' });
  for (const s of sessions) {
    add({ id: `client-${s.id}`, kind: 'client', at: s.created_at, title: `New client started onboarding${s.business_name ? `: ${short(s.business_name, 80)}` : ''}`,
      text: `Invite ${s.invite_code || ''}`.trim(), href: '#onboardings' });
    if (s.status === 'confirmed') add({ id: `plan-${s.id}`, kind: 'plan', at: s.confirmed_at || s.updated_at, title: `Plan confirmed: ${short(s.business_name || 'a client', 80)}`,
      text: 'Their workspace is ready.', href: `#pilots?record=${encodeURIComponent(s.id)}` });
  }
  for (const r of imports) add({ id: `import-${r.id}`, kind: 'import', at: r.created_at, title: `Data import asked: ${short(r.business || r.email, 80)}`,
    text: short([r.systems, r.what, r.size].filter(Boolean).join(' · ')), href: `#imports?record=${encodeURIComponent(r.id)}` });
  for (const i of incidents) add({ id: `incident-${i.id}`, kind: 'incident', at: i.created_at, title: `Import problem: ${short(i.business || 'a workspace', 80)}`,
    text: short(i.error), href: '#incidents' });
  for (const c of challenges) add({ id: `challenge-${c.id}`, kind: 'challenge', at: c.created_at, title: `Challenge ${c.id}: ${short(c.request, 90)}`,
    text: short(c.stopped_at || c.business), href: '#challengers' });
  for (const s of students) {
    if (!s.setup_at) add({ id: `student-in-${s.id}`, kind: 'student', at: s.invited_at, title: `Student invited: ${short(s.name || s.email, 80)}`, text: 'Waiting for them to open the link.', href: '#students' });
    if (s.setup_at) add({ id: `student-up-${s.id}`, kind: 'student', at: s.setup_at, title: `Student joined: ${short(s.name || s.email, 80)}`, text: s.mode === 'course' ? 'They set up their account and started the free course.' : 'They set up their account. The offer letter went out.', href: '#students' });
    // A course learner finished the first chat with Rodo (students-interview.js): time to read it.
    if (s.interview_done_at) add({ id: `student-chat-${s.id}`, kind: 'student', at: s.interview_done_at, title: `First chat with BaseLattice done: ${short(s.name || s.email, 80)}`, text: 'Read what they said and BaseLattice’s summary, to plan their training.', href: '#students' });
    // and, each day, told Rodo the tasks they got at work (students-workday.js): ideas for the next videos.
    const w = s.workday_last;
    if (w?.answers) add({ id: `student-day-${s.id}-${w.date}`, kind: 'student', at: w.at, title: `Today at work, day ${w.day}: ${short(s.name || s.email, 80)}`, text: `Told BaseLattice about ${w.tasks} task${w.tasks === 1 ? '' : 's'}. Read the chat and BaseLattice’s summary, with ideas for training videos.`, href: '#students' });
  }

  // Each workspace: what the client asked for, what Rodo cannot build, and AI credit requests.
  const confirmed = sessions.filter(s => s.status === 'confirmed').slice(0, 100);
  await Promise.all(confirmed.map(async s => {
    const [profile, records, credits] = await Promise.all([safe(() => store.wsProfile(s.id), null), safe(() => store.wsList(s.id), []), safe(() => store.assistantCredits(s.id), null)]);
    const name = short(s.business_name || 'A client', 80);
    for (const r of changeRequests(records)) add({ id: `change-${s.id}-${r.id}`, kind: 'change', at: r.created_at, title: r.kind === 'help' ? `${name} needs help: ${short(r.title, 90)}` : `${name} asked for: ${short(r.title, 90)}`,
      text: short(r.details || (r.kind === 'limit' ? 'A higher usage limit.' : 'Something new in their workspace.')), href: `#pilots?record=${encodeURIComponent(s.id)}` });
    for (const c of profile?.madeCannot || []) add({ id: `cannot-${s.id}-${hash(c.need)}`, kind: 'cannot', at: profile.madeDesignedAt, title: `BaseLattice can’t build this yet for ${name}: ${short(c.need, 90)}`,
      text: short(c.why), href: `#pilots?record=${encodeURIComponent(s.id)}` });
    if (credits?.requested_at) add({ id: `credits-${s.id}-${credits.requested_at}`, kind: 'credits', at: credits.requested_at, title: `${name} asked for more AI messages`,
      text: `Used ${credits.used ?? 0} so far.`, href: `#pilots?record=${encodeURIComponent(s.id)}` });
  }));

  return cards.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 200);
}

export function installFeedRoutes({ app, needAdmin }) {
  app.get('/api/admin/feed', needAdmin, wrap(async (req, res) => {
    const days = Math.min(30, Math.max(1, Number(req.query.days) || DAYS));
    const [cards, closed] = await Promise.all([feedCards({ days }), closedOf()]);
    res.json({ days, cards: cards.map(c => ({ ...c, closed_at: closed[c.id] || null })) });
  }));
  // Close a card, or bring it back (open: true). Several at once with ids.
  app.post('/api/admin/feed/close', needAdmin, wrap(async (req, res) => {
    const b = req.body || {};
    const ids = (Array.isArray(b.ids) ? b.ids : [b.id]).map(x => String(x ?? '').slice(0, 120)).filter(x => /^[a-z]+-[\w#:.-]+$/i.test(x)).slice(0, 200);
    if (!ids.length) return res.status(400).json({ error: 'Which card?' });
    const closed = await closedOf(), at = new Date().toISOString();
    for (const id of ids) { if (b.open) delete closed[id]; else closed[id] = at; }
    const kept = Object.fromEntries(Object.entries(closed).sort((x, y) => y[1].localeCompare(x[1])).slice(0, KEEP));
    await store.setSetting('home_closed', { ids: kept });
    res.json({ ok: true, closed: ids.length });
  }));
}
