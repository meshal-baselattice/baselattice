/* "Private from AI" (roundtable step 2, PO-06).
   The owner can mark any workspace record, fact or decision as private from AI.
   Private items, and what would reveal them, are removed before anything is sent
   to an AI provider: Rodo's read tools, the weekly check-up, the hourly watch and
   decision suggestions. Rule-based checks that run on our own server still see them.
   Only the owner sets this flag; AI actions cannot (validate() rejects the field). */
import * as store from './store.js';
import { PilotError } from './pilot.js';

export const isAiPrivate = record => record?.ai_private === true;

function privacyRecords(records, events = []) {
  const current = new Set(records.map(r => `${r.type}:${r.id}`));
  return [...records, ...events.filter(event => event.recordType && event.recordId && !current.has(`${event.recordType}:${event.recordId}`) &&
    (event.ai_private === true || event.changes?.ai_private?.before === true || event.changes?.ai_private?.after === true))
    .map(event => ({ type: event.recordType, id: event.recordId, title: event.text, ai_private: true }))];
}

/* Keys of hidden items: private ones, plus items that only exist because of a private
   one (facts about it, tasks inside a private project or from a private decision). */
export function hiddenKeys(records = []) {
  const hidden = new Set(records.filter(isAiPrivate).map(r => `${r.type}:${r.id}`));
  // Dependencies may appear before their parent in the stored record order.
  let previousSize;
  do {
    previousSize = hidden.size;
    for (const r of records) {
      if (hidden.has(`${r.type}:${r.id}`)) continue;
      if (r.type === 'fact' && r.subject_type && hidden.has(`${r.subject_type}:${r.subject_id}`)) hidden.add(`${r.type}:${r.id}`);
      else if (r.project && hidden.has(`project:${r.project}`)) hidden.add(`${r.type}:${r.id}`);
      else if (r.decisionId && hidden.has(`decision:${r.decisionId}`)) hidden.add(`${r.type}:${r.id}`);
    }
  } while (hidden.size !== previousSize);
  return hidden;
}

/* The records an AI provider may see. References to hidden items are blanked, so a task
   assigned to a private team member does not reveal that person's name. */
export function aiRecords(records = [], events = []) {
  const privacy = privacyRecords(records, events), hidden = hiddenKeys(privacy);
  if (!hidden.size) return records;
  const hiddenIds = new Set([...hidden].map(key => key.slice(key.indexOf(':') + 1)));
  // Invoices and bills name a customer or supplier as text, so a private customer's name is blanked too.
  const names = new Set(privacy.filter(r => isAiPrivate(r) && ['customer', 'supplier', 'member'].includes(r.type) && (r.name || r.title)).map(r => (r.name || r.title).trim().toLowerCase()));
  return records.filter(r => !hidden.has(`${r.type}:${r.id}`)).map(r => {
    let out = r;
    const blank = (key, value) => { out = out === r ? { ...r } : out; out[key] = value; };
    for (const [key, value] of Object.entries(r)) {
      if (key === 'id' || typeof value !== 'string') continue;
      if (hiddenIds.has(value)) { blank(key, ''); if (key === 'assigneeId') blank('assignee', ''); }
      else if (['customer', 'supplier', 'party', 'assignee'].includes(key) && names.has(value.trim().toLowerCase())) blank(key, '(private)');
    }
    return out;
  });
}

/* Alerts that point at a hidden item are not passed to AI (their titles name it). */
export function aiAlerts(alerts = [], records = [], events = []) {
  const privacy = privacyRecords(records, events), hidden = hiddenKeys(privacy);
  if (!hidden.size) return alerts;
  const labels = hiddenLabels(privacy, hidden);
  const refs = alert => [...(alert.sources || []), ...(alert.evidence || []), ...(alert.refs || [])];
  return alerts.filter(alert => !refs(alert).some(ref => ref && hidden.has(`${ref.type}:${ref.id}`)) && !mentions(JSON.stringify(alert), labels));
}

/* Names and titles of hidden items. Alerts and messages about visible records can still
   quote them (an invoice names a private customer), so any mention keeps them from AI. */
function hiddenLabels(records, hidden) {
  const out = new Set();
  for (const r of records) if (hidden.has(`${r.type}:${r.id}`)) for (const k of ['name', 'title', 'customer', 'supplier', 'party', 'number']) {
    const v = typeof r[k] === 'string' ? r[k].trim().toLowerCase() : '';
    if (v.length >= 3) out.add(v);
  }
  return [...out];
}
const mentions = (text, labels) => { const t = String(text).toLowerCase(); return labels.some(l => t.includes(l)); };

/* Saved conversation messages that point at a hidden item (prepared alerts, suggested
   changes, cited sources) are left out of what AI reads back. */
export function aiHistory(history = [], records = [], events = []) {
  const privacy = privacyRecords(records, events), hidden = hiddenKeys(privacy);
  if (!hidden.size) return history;
  const labels = hiddenLabels(privacy, hidden);
  const refs = m => [...(m.sources || []), ...(m.actions || []), ...(m.attention?.sources || [])];
  return history.filter(m => !refs(m).some(ref => ref && ref.id && hidden.has(`${ref.type}:${ref.id}`)) && !mentions(`${m.content || ''} ${JSON.stringify(m.actions || [])}`, labels));
}

/* Memory is an owner archive, but its provider-facing view follows the same
   privacy boundary. Receipts retain privacy and references when a record is
   removed, so deletion cannot make its old fields visible to AI again. */
export function aiMemory(events = [], records = []) {
  const privacy = privacyRecords(records, events), hidden = hiddenKeys(privacy);
  const key = event => `${event.recordType}:${event.recordId}`;
  const labels = hiddenLabels(privacy, hidden);
  for (const event of events) if (hidden.has(key(event)) && typeof event.text === 'string' && event.text.trim().length >= 3) labels.push(event.text.trim().toLowerCase());
  const hiddenIds = [...hidden].map(value => value.slice(value.indexOf(':') + 1)).filter(value => value.length >= 3);
  const privateText = [...labels, ...hiddenIds];
  return events.filter(event => event.ai_private !== true && !hidden.has(key(event)) &&
    !(event.recordRefs || []).some(ref => hidden.has(`${ref.type}:${ref.id}`)) &&
    !mentions(JSON.stringify(event), privateText));
}

const fail = (status, message) => { throw new PilotError(status, message); };
const AI_TYPES = new Set(['fact', 'decision']);

/* Owner-only switch for facts and decisions (ordinary records use their own form). */
export function installAiPrivacyRoutes({ app, wrap, needPilot, TYPES }) {
  app.post('/api/ws/ai-private', needPilot, wrap(async (req, res) => {
    const { type, id, revision } = req.body || {};
    const on = req.body?.private;
    if (typeof on !== 'boolean') fail(400, 'Say whether to keep it private from AI.');
    if (!TYPES[type] && !AI_TYPES.has(type)) fail(404, 'That kind of record does not exist.');
    const current = await store.wsGet(req.pilot.id, type, String(id || '').slice(0, 40));
    if (!current) fail(404, 'That record was not found. It may have been deleted in another window.');
    let record;
    try { record = await store.wsUpdate(req.pilot.id, type, current.id, privacyFields(on), revision ?? current.revision); }
    catch (err) { if (err instanceof store.WorkspaceConflict) fail(409, err.message); throw err; }
    res.json({ record, records: await store.wsList(req.pilot.id) });
  }));
}

export const privacyFields = on => ({ ai_private: on === true, ai_private_at: on === true ? new Date().toISOString() : null });
