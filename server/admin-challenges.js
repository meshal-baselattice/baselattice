/* ADMIN module: Challengers (Challenging Module, 15 Dec 2026, CH-01 to CH-18, AC-02, AC-03, AC-05).
   QC Claude onboards a fake business, asks Rodo for modules it cannot build yet, and records what
   happened as one challenge. Here the admin reads, prioritises, downloads and tracks each challenge
   until a retest of the same request passes.

   Storage (settings, like the rest of admin):
     'challenge_index'   = { counters: { <year>: n }, ids: [ newest first ] }   IDs are never reused.
     'challenge_<id>'    = one challenge record (fields below).
   Challenge tenants: 'client_admin'[clientId].challenge = true (set on the client page, CH-05, CH-17).

   Status flow (section 8): new → triaged → research → strategy → implementing → implemented
   (awaiting retest) → closed. closed is reached only by a passing retest (AC-05); a failed retest goes
   back to implementing with the new stopping point. rejected needs a reason; it can be reopened to new.
   A challenge stays in new until it has a suggestion or an explicit "unknown, needs research" (CH-09). */
import * as store from './store.js';
import { wrap } from './http.js';

export const CATEGORIES = { research: 'Research', strategy: 'Strategy', business_case: 'Real business case', technical: 'Technical capability' };
export const STATUSES = { new: 'New', triaged: 'Triaged', research: 'Research needed', strategy: 'Strategy ready', implementing: 'Implementing', implemented: 'Implemented, awaiting retest', closed: 'Closed (retest passed)', rejected: 'Rejected' };
const PRIORITIES = ['high', 'medium', 'low'], EFFORTS = ['S', 'M', 'L'];
// Statuses the admin can pick directly; implemented, closed and rejected have their own actions.
const MOVABLE = ['new', 'triaged', 'research', 'strategy', 'implementing'];

const text = (v, max) => String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, max);
const fail = (status, message) => { const e = new Error(message); e.status = status; throw e; };
const ID = /^CH-\d{4}-\d{3,}$/;

/* The editable fields (section 5), with their size limits. */
const FIELDS = {
  business: 160, story: 4000, team: 2000, incident: 3000, request: 2000, rodo_did: 4000, stopped_at: 2000,
  missing: 3000, suggestion: 5000, exchange: 60000, effort_note: 300,
};

const index = async () => { const i = await store.getSetting('challenge_index', null); return i && typeof i === 'object' ? { counters: i.counters || {}, ids: Array.isArray(i.ids) ? i.ids : [] } : { counters: {}, ids: [] }; };
const getOne = async id => ID.test(id) ? await store.getSetting(`challenge_${id}`, null) : null;
const saveOne = c => store.setSetting(`challenge_${c.id}`, c);

const complete = c => !!(c.suggestion || c.suggestion_unknown);
function readFields(b, into = {}) {
  for (const [k, max] of Object.entries(FIELDS)) if (k in b) into[k] = text(b[k], max);
  if ('suggestion_unknown' in b) into.suggestion_unknown = b.suggestion_unknown === true;
  if ('tenant_id' in b) into.tenant_id = text(b.tenant_id, 40) || null;
  if ('date' in b) { if (b.date && !/^\d{4}-\d{2}-\d{2}$/.test(b.date)) fail(400, 'Give the date as YYYY-MM-DD.'); into.date = b.date || into.date; }
  if ('category' in b) { if (!CATEGORIES[b.category]) fail(400, 'Choose a category: research, strategy, business_case or technical.'); into.category = b.category; }
  if ('priority' in b) { if (b.priority !== null && !PRIORITIES.includes(b.priority)) fail(400, 'Priority is high, medium or low.'); into.priority = b.priority; }
  if ('effort' in b) { if (b.effort !== null && !EFFORTS.includes(b.effort)) fail(400, 'Effort guess is S, M or L.'); into.effort = b.effort; }
  return into;
}
const log = (c, what) => { c.history = [...(c.history || []), { at: new Date().toISOString(), what }].slice(-100); };

export async function createChallenge(b = {}) {
  const c = readFields(b, { date: new Date().toISOString().slice(0, 10), category: 'technical', priority: null, effort: null, suggestion_unknown: false, tenant_id: null });
  if (!c.request) fail(400, 'Write the module that was requested.');
  if (!c.business) fail(400, 'Name the fake business.');
  const i = await index(), year = c.date.slice(0, 4);
  const n = (i.counters[year] || 0) + 1;
  i.counters[year] = n;
  const now = new Date().toISOString();
  Object.assign(c, { id: `CH-${year}-${String(n).padStart(3, '0')}`, status: c.priority && complete(c) ? 'triaged' : 'new', created_at: now, updated_at: now, retests: [], implemented_note: '', reject_reason: '' });
  log(c, 'Recorded');
  // Counter first, so a failed write can only skip a number, never reuse one.
  i.ids = [c.id, ...i.ids];
  await store.setSetting('challenge_index', i);
  await saveOne(c);
  return c;
}

export async function updateChallenge(id, b = {}) {
  const c = await getOne(id);
  if (!c) fail(404, 'That challenge does not exist.');
  const before = { status: c.status, priority: c.priority };
  readFields(b, c);
  if ('status' in b) {
    if (!MOVABLE.includes(b.status)) fail(400, b.status === 'closed' ? 'A challenge closes only when its retest passes.' : b.status === 'implemented' ? 'Use Mark implemented, with a note of the change.' : 'Choose a status.');
    if (c.status === 'closed') fail(409, 'This challenge is closed by a passing retest.');
    if (b.status !== 'new' && !complete(c)) fail(409, 'Add BaseLattice’s suggested change, or mark it “unknown, needs research”, first.');
    if (b.status === 'triaged' && !c.priority) fail(409, 'Set a priority to triage it.');
    c.status = b.status;
  }
  if (c.status === 'new' && before.status === 'new' && c.priority && !before.priority && complete(c)) c.status = 'triaged';
  if (before.status !== c.status) log(c, `Status: ${STATUSES[c.status]}`);
  if (before.priority !== c.priority) log(c, `Priority: ${c.priority || 'none'}`);
  c.updated_at = new Date().toISOString();
  await saveOne(c);
  return c;
}

/* CH-15: implemented only with a note of what system change was made. */
export async function markImplemented(id, note) {
  const c = await getOne(id);
  if (!c) fail(404, 'That challenge does not exist.');
  const n = text(note, 3000);
  if (!n) fail(400, 'Write what system change was made.');
  if (['closed', 'rejected'].includes(c.status)) fail(409, 'Reopen it first.');
  if (!complete(c)) fail(409, 'Add BaseLattice’s suggested change, or mark it “unknown, needs research”, first.');
  Object.assign(c, { status: 'implemented', implemented_note: n, updated_at: new Date().toISOString() });
  log(c, 'Implemented, awaiting retest');
  await saveOne(c);
  return c;
}

/* CH-16 / AC-05: rerun of the same request. Pass closes it; fail sends it back with the new stopping point. */
export async function recordRetest(id, b = {}) {
  const c = await getOne(id);
  if (!c) fail(404, 'That challenge does not exist.');
  if (c.status !== 'implemented') fail(409, 'Retest after the change is marked implemented.');
  if (!['pass', 'fail'].includes(b.result)) fail(400, 'Record the retest as pass or fail.');
  const r = { at: new Date().toISOString(), result: b.result, note: text(b.note, 3000), stopped_at: b.result === 'fail' ? text(b.stopped_at, 2000) : '' };
  if (r.result === 'fail' && !r.stopped_at) fail(400, 'Write where BaseLattice stopped this time.');
  if (r.result === 'pass' && b.same_request !== true) fail(400, 'Confirm the retest used the same request, not an easier one.');
  c.retests = [...(c.retests || []), r];
  if (r.result === 'pass') { c.status = 'closed'; c.closed_at = r.at; log(c, 'Retest passed: closed'); }
  else { c.status = 'implementing'; c.stopped_at = r.stopped_at; log(c, 'Retest failed: back to implementing'); }
  c.updated_at = r.at;
  await saveOne(c);
  return c;
}

export async function rejectChallenge(id, b = {}) {
  const c = await getOne(id);
  if (!c) fail(404, 'That challenge does not exist.');
  if (b.reopen === true) {
    if (c.status !== 'rejected') fail(409, 'Only a rejected challenge can be reopened.');
    Object.assign(c, { status: 'new', reject_reason: '' }); log(c, 'Reopened');
  } else {
    const reason = text(b.reason, 1000);
    if (!reason) fail(400, 'Write why it is outside BaseLattice’s direction.');
    if (c.status === 'closed') fail(409, 'This challenge is closed by a passing retest.');
    Object.assign(c, { status: 'rejected', reject_reason: reason }); log(c, 'Rejected');
  }
  c.updated_at = new Date().toISOString();
  await saveOne(c);
  return c;
}

export async function listChallenges() {
  const i = await index();
  const all = (await Promise.all(i.ids.map(getOne))).filter(Boolean);
  const counts = {
    total: all.length,
    open: all.filter(c => !['closed', 'rejected'].includes(c.status)).length,
    incomplete: all.filter(c => !complete(c)).length,
    research: all.filter(c => c.status === 'research').length,
    retest: all.filter(c => c.status === 'implemented').length,
    closed: all.filter(c => c.status === 'closed').length,
  };
  return { challenges: all, counts, categories: CATEGORIES, statuses: STATUSES };
}

/* Challenge tenants (CH-05, CH-07, CH-17): which clients are fake businesses used for challenges. */
export async function challengeTenants() {
  const d = await store.getSetting('client_admin', {});
  return new Set(Object.entries(d && typeof d === 'object' ? d : {}).filter(([, v]) => v?.challenge === true).map(([k]) => k));
}

export function installChallengeRoutes({ app, needAdmin }) {
  const send = (res, fn) => fn.then(c => res.json({ challenge: c })).catch(e => res.status(e.status || 500).json({ error: e.status ? e.message : 'Could not save the challenge.' }));
  const id = req => String(req.params.id).slice(0, 20);
  app.get('/api/admin/challenges', needAdmin, wrap(async (req, res) => res.json(await listChallenges())));
  app.get('/api/admin/challenges/:id', needAdmin, wrap(async (req, res) => {
    const c = await getOne(id(req));
    if (!c) return res.status(404).json({ error: 'That challenge does not exist.' });
    // CH-21: the research points linked to it (loaded here to keep the two modules free of a cycle).
    const { pointsFor } = await import('./admin-research.js');
    res.json({ challenge: c, research: await pointsFor(c.id) });
  }));
  // One challenge, or { challenges: [...] } to import several at once (from a QC run).
  app.post('/api/admin/challenges', needAdmin, wrap(async (req, res) => {
    const b = req.body || {};
    if (!Array.isArray(b.challenges)) return send(res, createChallenge(b));
    if (!b.challenges.length || b.challenges.length > 50) return res.status(400).json({ error: 'Import between 1 and 50 challenges at a time.' });
    const made = [];
    try { for (const one of b.challenges) made.push(await createChallenge(one || {})); }
    catch (e) { return res.status(e.status || 500).json({ error: `${made.length ? `${made.length} saved, then: ` : ''}${e.status ? e.message : 'Could not save the challenge.'}`, saved: made.map(c => c.id) }); }
    res.json({ saved: made.map(c => c.id) });
  }));
  app.post('/api/admin/challenges/:id', needAdmin, (req, res) => send(res, updateChallenge(id(req), req.body || {})));
  app.post('/api/admin/challenges/:id/implemented', needAdmin, (req, res) => send(res, markImplemented(id(req), req.body?.note)));
  app.post('/api/admin/challenges/:id/retest', needAdmin, (req, res) => send(res, recordRetest(id(req), req.body || {})));
  app.post('/api/admin/challenges/:id/reject', needAdmin, (req, res) => send(res, rejectChallenge(id(req), req.body || {})));
}
