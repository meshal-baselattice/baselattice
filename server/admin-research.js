/* ADMIN module: Research (Challenging Module CH-19 to CH-25, AC-04). Kept in admin, not on the
   onboarding website, so challenges and research sit in one place (decided 15 Dec 2026).
   A research point is something to learn before Rodo can do more: from a challenge Rodo could not
   solve, or added directly. One challenge may need several points; one point may unblock several.

   Storage (settings, like the rest of admin):
     'research_index'  = { counters: { <year>: n }, ids: [ newest first ] }   IDs RP-YYYY-NNN, never reused.
     'research_<id>'   = one point: title, description, why, category, status, challenge_ids,
                         learned, strategy, system_change, done_reason, done_by ('retest' | 'manual').
   Status flow: new → researching → strategy → implementing → done.
   done only when a linked challenge is closed by a passing retest, or with a reason (CH-24). */
import * as store from './store.js';
import { wrap } from './http.js';
import { CATEGORIES } from './admin-challenges.js';

export const RESEARCH_STATUSES = { new: 'New', researching: 'Researching', strategy: 'Strategy ready', implementing: 'Implementing', done: 'Done' };
const text = (v, max) => String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, max);
const fail = (status, message) => { const e = new Error(message); e.status = status; throw e; };
const RP = /^RP-\d{4}-\d{3,}$/, CH = /^CH-\d{4}-\d{3,}$/;
const FIELDS = { title: 160, description: 5000, why: 2000, learned: 5000, strategy: 5000, system_change: 3000 };

const index = async () => { const i = await store.getSetting('research_index', null); return i && typeof i === 'object' ? { counters: i.counters || {}, ids: Array.isArray(i.ids) ? i.ids : [] } : { counters: {}, ids: [] }; };
const getOne = async id => RP.test(id) ? await store.getSetting(`research_${id}`, null) : null;
const saveOne = p => store.setSetting(`research_${p.id}`, p);
const challenge = id => CH.test(id) ? store.getSetting(`challenge_${id}`, null) : null;
const log = (p, what) => { p.history = [...(p.history || []), { at: new Date().toISOString(), what }].slice(-100); };

async function readFields(b, into) {
  for (const [k, max] of Object.entries(FIELDS)) if (k in b) into[k] = text(b[k], max);
  if ('category' in b) { if (!CATEGORIES[b.category]) fail(400, 'Choose a category: research, strategy, business_case or technical.'); into.category = b.category; }
  if ('challenge_ids' in b) {
    if (!Array.isArray(b.challenge_ids) || b.challenge_ids.length > 30) fail(400, 'Link up to 30 challenges.');
    const ids = [...new Set(b.challenge_ids.map(String))];
    for (const id of ids) if (!(await challenge(id))) fail(400, `Challenge ${text(id, 20)} does not exist.`);
    into.challenge_ids = ids;
  }
  return into;
}

export async function createPoint(b = {}) {
  const p = await readFields(b, { category: 'research', challenge_ids: [], learned: '', strategy: '', system_change: '' });
  if (!p.title) fail(400, 'Give the research point a title.');
  const i = await index(), year = new Date().toISOString().slice(0, 4);
  i.counters[year] = (i.counters[year] || 0) + 1;
  const now = new Date().toISOString();
  Object.assign(p, { id: `RP-${year}-${String(i.counters[year]).padStart(3, '0')}`, status: 'new', created_at: now, updated_at: now, done_reason: '', done_by: null });
  log(p, 'Added');
  i.ids = [p.id, ...i.ids];
  await store.setSetting('research_index', i);
  await saveOne(p);
  return p;
}

export async function updatePoint(id, b = {}) {
  const p = await getOne(id);
  if (!p) fail(404, 'That research point does not exist.');
  const before = p.status;
  await readFields(b, p);
  if ('status' in b) {
    if (!RESEARCH_STATUSES[b.status]) fail(400, 'Choose a status.');
    if (b.status === 'done') {
      const reason = text(b.done_reason, 1000);
      const passed = (await Promise.all((p.challenge_ids || []).map(challenge))).some(c => c?.status === 'closed');
      if (!passed && !reason) fail(409, 'Done needs a linked challenge that passed its retest, or a reason for closing it by hand.');
      Object.assign(p, { done_by: passed ? 'retest' : 'manual', done_reason: passed ? '' : reason });
    } else Object.assign(p, { done_by: null, done_reason: '' });
    p.status = b.status;
  }
  if (before !== p.status) log(p, `Status: ${RESEARCH_STATUSES[p.status]}${p.done_by === 'manual' ? ' (closed by hand)' : p.done_by === 'retest' ? ' (retested)' : ''}`);
  p.updated_at = new Date().toISOString();
  await saveOne(p);
  return p;
}

export async function listPoints() {
  const all = (await Promise.all((await index()).ids.map(getOne))).filter(Boolean);
  const counts = Object.fromEntries(Object.keys(RESEARCH_STATUSES).map(k => [k, all.filter(p => p.status === k).length]));
  return { points: all, counts: { total: all.length, open: all.length - counts.done, ...counts }, categories: CATEGORIES, statuses: RESEARCH_STATUSES };
}
/* CH-21: the points linked to one challenge, for its record. */
export async function pointsFor(challengeId) {
  return (await listPoints()).points.filter(p => (p.challenge_ids || []).includes(challengeId)).map(p => ({ id: p.id, title: p.title, status: p.status, category: p.category }));
}

export function installResearchRoutes({ app, needAdmin }) {
  const send = (res, fn) => fn.then(p => res.json({ point: p })).catch(e => res.status(e.status || 500).json({ error: e.status ? e.message : 'Could not save the research point.' }));
  const id = req => String(req.params.id).slice(0, 20);
  app.get('/api/admin/research', needAdmin, wrap(async (req, res) => res.json(await listPoints())));
  app.get('/api/admin/research/:id', needAdmin, wrap(async (req, res) => {
    const p = await getOne(id(req));
    if (!p) return res.status(404).json({ error: 'That research point does not exist.' });
    const challenges = (await Promise.all((p.challenge_ids || []).map(challenge))).filter(Boolean).map(c => ({ id: c.id, business: c.business, request: c.request, status: c.status }));
    res.json({ point: p, challenges });
  }));
  app.post('/api/admin/research', needAdmin, (req, res) => send(res, createPoint(req.body || {})));
  app.post('/api/admin/research/:id', needAdmin, (req, res) => send(res, updatePoint(id(req), req.body || {})));
}
