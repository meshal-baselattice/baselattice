/* Business facts (roundtable step 1): a small lifecycle for what Rodo knows.
   Each fact keeps where it came from, when it happened, when it was received, who checked it,
   when to check it again, what it replaced and what it conflicts with. New, conflicting and
   overdue-for-a-check facts appear in a short "To confirm" list; the owner can confirm, correct,
   defer or reject, and undo the last change. A correction never overwrites: it creates a new fact
   and keeps the old one as superseded. Applying a fact to a record is a separate, explicit choice.
   Stored as workspace records of type 'fact' (export and deletion already cover them). No AI here. */
import * as store from './store.js';
import { PilotError } from './pilot.js';

const fail = (status, message) => { throw new PilotError(status, message); };

export const FACT_KINDS = ['statement', 'estimate', 'calculation', 'assumption', 'unknown', 'commitment'];
/* candidate: not yet reviewed. owner_reported: the owner says so (from memory). source_reported: a
   document or message says so. confirmed: the owner checked it against evidence. disputed: conflicting
   or questioned. superseded: replaced by a correction. rejected: the owner said it is not right. */
export const FACT_STATES = ['candidate', 'owner_reported', 'source_reported', 'confirmed', 'disputed', 'superseded', 'rejected'];
export const SOURCE_KINDS = ['owner', 'message', 'document', 'record', 'interview', 'rodo', 'other'];
const ACTIVE = s => !['superseded', 'rejected'].includes(s);
const REVIEW = ['candidate', 'source_reported', 'disputed'];
const MAX_FACTS = 1000, HISTORY = 20;

const stamp = () => new Date().toISOString();
const today = () => new Date().toISOString().slice(0, 10);
const addDays = (d, n) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
function validDate(v) {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === v;
}
const text = (v, max, label, req = false) => {
  if (v === undefined || v === null || v === '') { if (req) fail(400, `Please fill in ${label}.`); return null; }
  if (typeof v !== 'string' || v.trim().length > max) fail(400, `${label[0].toUpperCase()}${label.slice(1)} must be text of up to ${max} characters.`);
  return v.trim() || (req ? fail(400, `Please fill in ${label}.`) : null);
};
const date = (v, label) => { if (v === undefined || v === null || v === '') return null; if (!validDate(v)) fail(400, `Choose a valid date for ${label}.`); return v; };
const oneOf = (v, vals, label, def) => { if (v === undefined || v === null || v === '') return def; if (!vals.includes(v)) fail(400, `Choose a valid ${label}.`); return v; };

/* How long a fact stays current before Rodo asks again. Owners can choose another date. */
export const defaultCheckBy = (kind, from = today()) => addDays(from, ['estimate', 'assumption', 'unknown'].includes(kind) ? 30 : kind === 'commitment' ? 14 : 90);
export const isStale = (f, on = today()) => ACTIVE(f.state) && !!f.check_by && f.check_by < on;
export const isDeferred = (f, on = today()) => !!f.defer_until && f.defer_until > on;
/* Shared by the server, Rodo's tools and the browser: what belongs in "To confirm". */
export const needsReview = (f, on = today()) => ACTIVE(f.state) && !isDeferred(f, on) && (REVIEW.includes(f.state) || (f.conflicts || []).length > 0 || isStale(f, on) || (f.kind === 'unknown' && f.state !== 'confirmed'));

const comparable = v => (typeof v === 'number' ? String(v) : String(v ?? '').trim().toLowerCase().replace(/,/g, ''));

/* Bring the interview's business notes in once, as facts with their kind and source.
   Rodo's own readings and assumptions start as candidates for the owner to check.
   Runs when a set-up workspace is first opened; a deleted fact is not brought back. */
export async function syncInterviewFacts(pilotId) {
  const profile = await store.wsProfile(pilotId);
  if (!profile?.setupDone || profile.factsFromInterviewAt) return 0;
  const s = await store.getSession(pilotId);
  let notes = [];
  try { notes = JSON.parse(s?.notes_json || '[]'); } catch { notes = []; }
  const map = { fact: ['statement', 'owner_reported'], estimate: ['estimate', 'owner_reported'], calculation: ['calculation', 'candidate'], interpretation: ['assumption', 'candidate'], assumption: ['assumption', 'candidate'], unknown: ['unknown', 'owner_reported'] };
  let added = 0;
  for (const n of Array.isArray(notes) ? notes.slice(0, 16) : []) {
    if (!n || typeof n.text !== 'string' || !n.text.trim() || !/^[A-Za-z0-9_-]{1,40}$/.test(String(n.id || ''))) continue;
    const [kind, base] = map[n.kind] || ['statement', 'owner_reported'];
    const state = n.edited ? 'owner_reported' : base;
    const rec = { type: 'fact', id: `note-${n.id}`.slice(0, 40), text: n.text.trim().slice(0, 400), kind, state, source_kind: 'interview', source_ref: `Your interview${n.turn ? `, answer ${n.turn}` : ''}`, excerpt: null, event_on: null, check_by: defaultCheckBy(kind), received_at: stamp(), confirmed_by: null, confirmed_at: null, subject_type: null, subject_id: null, subject_title: null, field: null, value: null, conflicts: [], supersedes: null, superseded_by: null, defer_until: null, applied: null, history: [{ at: stamp(), action: 'added', state, from: 'interview' }], created_at: stamp(), updated_at: stamp() };
    if (!(await store.wsGet(pilotId, 'fact', rec.id))) { await store.wsPutIfMissing(pilotId, rec); added++; }
  }
  await store.wsSaveProfile(pilotId, { factsFromInterviewAt: stamp() });
  return added;
}

export function installFactRoutes({ app, wrap, needPilot, TYPES, validate }) {
  const fields = (type) => TYPES[type] ? Object.keys(TYPES[type]) : type === 'decision' ? [] : null;
  const write = async p => { try { return await p; } catch (err) { if (err instanceof store.WorkspaceConflict) fail(409, err.message); throw err; } };
  const get = async (req, id = req.params.id) => {
    const f = await store.wsGet(req.pilot.id, 'fact', String(id).slice(0, 40));
    if (!f) fail(404, 'That fact was not found. It may have been deleted in another window.');
    return f;
  };
  const log = (f, entry) => [...(f.history || []), { at: stamp(), ...entry }].slice(-HISTORY);

  /* Checks a new fact's link to a record and finds active facts about the same field with a different value. */
  async function prepare(pilotId, body, records) {
    const kind = oneOf(body.kind, FACT_KINDS, 'kind of fact', 'statement');
    const out = {
      text: text(body.text, 400, 'the fact', true), kind,
      source_kind: oneOf(body.source_kind, SOURCE_KINDS, 'source', 'owner'),
      source_ref: text(body.source_ref, 200, 'where it came from'),
      excerpt: text(body.excerpt, 600, 'the exact words'),
      event_on: date(body.event_on, 'when it happened'),
      check_by: date(body.check_by, 'when to check again'),
      subject_type: null, subject_id: null, subject_title: null, field: null, value: null,
    };
    if (body.subject_type || body.subject_id) {
      const allowed = fields(body.subject_type);
      if (!allowed) fail(400, 'Choose a record type from your workspace.');
      const rec = records.find(r => r.type === body.subject_type && r.id === body.subject_id && !r.deleting);
      if (!rec) fail(400, 'That record was not found in your workspace.');
      out.subject_type = rec.type; out.subject_id = rec.id;
      out.subject_title = String(rec.title || rec.name || rec.customer || rec.supplier || rec.number || rec.type).slice(0, 160);
      if (body.field !== undefined && body.field !== null && body.field !== '') {
        if (!allowed.includes(body.field)) fail(400, 'Choose a field of that record.');
        out.field = body.field;
        if (body.value === undefined || body.value === null || body.value === '') fail(400, 'Give the value for that field.');
        if (!['string', 'number'].includes(typeof body.value) || String(body.value).length > 200) fail(400, 'The value must be short text or a number.');
        validate(rec.type, { [body.field]: body.value }, { partial: true, refs: { project: new Set(records.filter(r => r.type === 'project').map(r => r.id)), member: new Set(records.filter(r => r.type === 'member').map(r => r.id)) } });
        out.value = body.value;
      }
    }
    out.check_by ||= defaultCheckBy(kind, out.event_on && out.event_on > today() ? out.event_on : today());
    const conflicts = out.field ? records.filter(r => r.type === 'fact' && ACTIVE(r.state) && r.subject_type === out.subject_type && r.subject_id === out.subject_id && r.field === out.field && comparable(r.value) !== comparable(out.value)) : [];
    return { out, conflicts };
  }
  async function linkConflicts(pilotId, fact, others) {
    for (const o of others) {
      const fresh = await store.wsGet(pilotId, 'fact', o.id);
      if (!fresh || (fresh.conflicts || []).includes(fact.id)) continue;
      await write(store.wsUpdate(pilotId, 'fact', o.id, { conflicts: [...(fresh.conflicts || []), fact.id].slice(-10), history: log(fresh, { action: 'conflict', with: fact.id }) }, fresh.revision));
    }
  }
  /* Clears this fact from the conflict lists of the facts it conflicted with. */
  async function releaseConflicts(pilotId, fact) {
    for (const id of fact.conflicts || []) {
      const o = await store.wsGet(pilotId, 'fact', id);
      if (o && (o.conflicts || []).includes(fact.id)) await write(store.wsUpdate(pilotId, 'fact', o.id, { conflicts: o.conflicts.filter(x => x !== fact.id) }, o.revision));
    }
  }

  app.post('/api/ws/facts', needPilot, wrap(async (req, res) => {
    const records = await store.wsList(req.pilot.id);
    if (records.filter(r => r.type === 'fact').length >= MAX_FACTS) fail(409, `You have reached ${MAX_FACTS} facts. Delete old ones first.`);
    const b = req.body || {};
    const extra = Object.keys(b).filter(k => !['text', 'kind', 'source_kind', 'source_ref', 'excerpt', 'event_on', 'check_by', 'subject_type', 'subject_id', 'field', 'value', 'checked'].includes(k));
    if (extra.length) fail(400, `Unknown field: ${extra[0]}.`);
    const { out, conflicts } = await prepare(req.pilot.id, b, records);
    const checked = b.checked === true;
    const state = conflicts.length ? 'disputed' : checked ? 'confirmed' : out.source_kind === 'owner' ? 'owner_reported' : out.source_kind === 'rodo' ? 'candidate' : 'source_reported';
    const fact = await write(store.wsCreate(req.pilot.id, { type: 'fact', ...out, state, received_at: stamp(), confirmed_by: checked ? 'owner' : null, confirmed_at: checked ? stamp() : null, conflicts: conflicts.map(c => c.id).slice(0, 10), supersedes: null, superseded_by: null, defer_until: null, applied: null, history: [{ at: stamp(), action: 'added', state }] }));
    await linkConflicts(req.pilot.id, fact, conflicts);
    res.json({ record: fact, records: await store.wsList(req.pilot.id) });
  }));

  /* Confirm: checked (against evidence) or from memory. Optionally apply its value to the linked record. */
  app.post('/api/ws/facts/:id/confirm', needPilot, wrap(async (req, res) => {
    const f = await get(req), b = req.body || {};
    if (!ACTIVE(f.state)) fail(409, 'This fact was replaced or rejected. Undo that first.');
    const how = oneOf(b.how, ['checked', 'memory'], 'how you know', 'checked');
    const state = how === 'checked' ? 'confirmed' : 'owner_reported';
    const check_by = date(b.check_by, 'when to check again') || defaultCheckBy(f.kind);
    let applied = null;
    if (b.apply === true) {
      if (!f.field || !TYPES[f.subject_type]) fail(400, 'This fact is not linked to a record field.');
      const rec = await store.wsGet(req.pilot.id, f.subject_type, f.subject_id);
      if (!rec) fail(409, 'The linked record no longer exists.');
      const data = validate(rec.type, { [f.field]: f.value }, { partial: true, refs: { project: new Set((await store.wsList(req.pilot.id)).filter(r => r.type === 'project').map(r => r.id)), member: new Set((await store.wsList(req.pilot.id)).filter(r => r.type === 'member').map(r => r.id)) } });
      const updated = await write(store.wsUpdate(req.pilot.id, rec.type, rec.id, data, rec.revision));
      applied = { type: rec.type, id: rec.id, field: f.field, prev: rec[f.field] ?? null, revision: updated.revision, at: stamp() };
    }
    // Confirming one side of a conflict settles it: the others are marked disputed for review.
    for (const id of f.conflicts || []) {
      const o = await store.wsGet(req.pilot.id, 'fact', id);
      if (o && ACTIVE(o.state) && o.state !== 'disputed') await write(store.wsUpdate(req.pilot.id, 'fact', o.id, { state: 'disputed', history: log(o, { action: 'disputed', by: f.id, prev: { state: o.state } }) }, o.revision));
    }
    const record = await write(store.wsUpdate(req.pilot.id, 'fact', f.id, {
      state, confirmed_by: 'owner', confirmed_at: stamp(), check_by, defer_until: null, conflicts: [], ...(applied && { applied }),
      history: log(f, { action: how === 'checked' ? 'confirmed' : 'kept', prev: { state: f.state, check_by: f.check_by, defer_until: f.defer_until || null, conflicts: f.conflicts || [], confirmed_by: f.confirmed_by || null, confirmed_at: f.confirmed_at || null }, ...(applied && { applied }) }),
    }, b.revision));
    await releaseConflicts(req.pilot.id, f);
    res.json({ record, records: await store.wsList(req.pilot.id) });
  }));

  /* Correct: a new fact replaces this one; the old one is kept as superseded. */
  app.post('/api/ws/facts/:id/correct', needPilot, wrap(async (req, res) => {
    const f = await get(req), b = req.body || {};
    if (!ACTIVE(f.state)) fail(409, 'This fact was already replaced or rejected.');
    const records = await store.wsList(req.pilot.id);
    const { out, conflicts } = await prepare(req.pilot.id, { text: b.text, kind: b.kind || f.kind, source_kind: 'owner', source_ref: b.source_ref ?? 'Owner correction', event_on: b.event_on ?? f.event_on, check_by: b.check_by, subject_type: f.subject_type, subject_id: f.subject_id, field: f.field, value: f.field ? b.value : undefined }, records);
    const others = conflicts.filter(c => c.id !== f.id);
    const checked = b.checked === true;
    const fresh = await write(store.wsCreate(req.pilot.id, { type: 'fact', ...out, state: others.length ? 'disputed' : checked ? 'confirmed' : 'owner_reported', received_at: stamp(), confirmed_by: checked ? 'owner' : null, confirmed_at: checked ? stamp() : null, conflicts: others.map(c => c.id), supersedes: f.id, superseded_by: null, defer_until: null, applied: null, history: [{ at: stamp(), action: 'corrected', replaces: f.id }] }));
    const old = await write(store.wsUpdate(req.pilot.id, 'fact', f.id, { state: 'superseded', superseded_by: fresh.id, conflicts: [], history: log(f, { action: 'superseded', by: fresh.id, prev: { state: f.state, conflicts: f.conflicts || [] } }) }, b.revision));
    await releaseConflicts(req.pilot.id, f);
    await linkConflicts(req.pilot.id, fresh, others);
    res.json({ record: fresh, old, records: await store.wsList(req.pilot.id) });
  }));

  app.post('/api/ws/facts/:id/defer', needPilot, wrap(async (req, res) => {
    const f = await get(req), b = req.body || {};
    const days = b.days === undefined ? 7 : b.days;
    if (!Number.isInteger(days) || days < 1 || days > 90) fail(400, 'Choose between 1 and 90 days.');
    const until = addDays(today(), days);
    const record = await write(store.wsUpdate(req.pilot.id, 'fact', f.id, { defer_until: until, history: log(f, { action: 'deferred', until, prev: { defer_until: f.defer_until || null } }) }, b.revision));
    res.json({ record, records: await store.wsList(req.pilot.id) });
  }));

  app.post('/api/ws/facts/:id/reject', needPilot, wrap(async (req, res) => {
    const f = await get(req), b = req.body || {};
    if (!ACTIVE(f.state)) fail(409, 'This fact was already replaced or rejected.');
    const record = await write(store.wsUpdate(req.pilot.id, 'fact', f.id, { state: 'rejected', conflicts: [], history: log(f, { action: 'rejected', note: text(b.note, 300, 'the reason'), prev: { state: f.state, conflicts: f.conflicts || [] } }) }, b.revision));
    await releaseConflicts(req.pilot.id, f);
    res.json({ record, records: await store.wsList(req.pilot.id) });
  }));

  /* Undo the last change to this fact. A correction is undone from the old fact; a value applied to a
     record is restored only if nobody has changed that record since. */
  app.post('/api/ws/facts/:id/undo', needPilot, wrap(async (req, res) => {
    const f = await get(req), b = req.body || {};
    const last = [...(f.history || [])].reverse().find(h => h.prev && !h.undone);
    if (!last) fail(409, 'There is nothing to undo for this fact.');
    let note = null;
    if (last.action === 'superseded' && last.by) {
      const n = await store.wsGet(req.pilot.id, 'fact', last.by);
      if (n && ACTIVE(n.state)) { await write(store.wsUpdate(req.pilot.id, 'fact', n.id, { state: 'rejected', history: log(n, { action: 'rejected', note: 'Correction undone' }) }, n.revision)); await releaseConflicts(req.pilot.id, n); }
    }
    if (last.applied) {
      const rec = await store.wsGet(req.pilot.id, last.applied.type, last.applied.id);
      if (rec && rec.revision === last.applied.revision) await write(store.wsUpdate(req.pilot.id, rec.type, rec.id, { [last.applied.field]: last.applied.prev }, rec.revision));
      else note = 'The record has changed since, so it was not reverted. Check it yourself.';
    }
    const history = (f.history || []).map(h => (h.at === last.at && h.action === last.action ? { ...h, undone: true } : h));
    const restore = { ...last.prev, ...(last.action === 'superseded' && { superseded_by: null }), ...(last.applied && { applied: null }) };
    const record = await write(store.wsUpdate(req.pilot.id, 'fact', f.id, { ...restore, history: [...history, { at: stamp(), action: 'undo', of: last.action }].slice(-HISTORY) }, b.revision));
    res.json({ record, note, records: await store.wsList(req.pilot.id) });
  }));

  app.post('/api/ws/facts/:id/delete', needPilot, wrap(async (req, res) => {
    const f = await get(req);
    await write(store.wsDelete(req.pilot.id, 'fact', f.id, req.body?.revision));
    await releaseConflicts(req.pilot.id, f);
    res.json({ ok: true, records: await store.wsList(req.pilot.id) });
  }));

}
