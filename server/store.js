import { tidySpec } from './spec-tidy.js';
import crypto from 'node:crypto';
import { config } from './config.js';
import { memoryKV, dynamoKV, ConditionFailed } from './kv.js';
import { LimitError } from './errors.js';

/* All BaseLattice data, on top of kv.js. One DynamoDB table, keys:
   REQ / <id>                 access requests (ids sort by time)
   INVITE / <code>            invite codes
   SESSION / <id>             onboarding sessions (id = part of sha256 of the owner's secret token)
   S#<id> / M#<seq>           interview messages        S#<id> / F#<version>   plan drafts
   S#<id> / C#<time>          AI calls for that session (numbers only)
   S#<id> / P#STATE, P#ACCESS approved pilot/progress and current hashed 5-minute link
   PILOT_EMAIL / <email hash> latest pilot for a registered owner email (no bearer secret)
   S#<id> / P#LOGIN           pilot address slug, sign-in email and scrypt password hash
   PILOT_SLUG / <slug>        which pilot owns baselattice.com/pilot/<slug>
   APPLE_ID / <Apple user id hash>  which business a linked Apple ID signs in to (server/apple.js)
   S#<id> / T#ACCESS#<member>, T#INVITE#<code>, T#NOTE#<seq>   teammates' app access, invitations and notes
   TEAM_INVITE / <code>       which workspace and team member a teammate invitation code belongs to
   CALLS#<yyyy-mm> / <time>   all AI calls in a month (kept after a session is deleted)
   SPEND / D#<day> M#<month> ALL   running spend counters in US dollars
   SETTING / <key>            admin settings
   RL#<key> / <window>        rate-limit counters (expire through TTL)
   STUDENT… / ST#<id>          the students programme (server/students.js) */

const kv = config.tableName ? await dynamoKV(config.tableName) : memoryKV();
// The laptop store, for tests that make it slow or make it fail; never the live table.
export const localKv = kv.kind === 'memory' ? kv : null;
export const storeKind = kv.kind;
/* The students programme keeps its own rows (STUDENT…, ST#<id>/…) through this handle: see server/students.js. */
export const studentsKV = kv;

export const sha256 = s => crypto.createHash('sha256').update(s).digest('hex');
export const randomToken = (bytes = 24) => crypto.randomBytes(bytes).toString('base64url');
export const sessionIdFor = token => sha256(token).slice(0, 32);
export function inviteCode() {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const b = crypto.randomBytes(8);
  return Array.from(b, x => abc[x % abc.length]).join('').replace(/^(.{4})/, '$1-');
}
const now = () => new Date().toISOString();
let lastMs = 0;
const seq = () => { lastMs = Math.max(Date.now(), lastMs + 1); return String(lastMs).padStart(15, '0'); };
const strip = ({ pk, sk, ...rest }) => rest;
const day = (d = new Date()) => d.toISOString().slice(0, 10);
const month = (d = new Date()) => d.toISOString().slice(0, 7);
const ttlIn = sec => Math.floor(Date.now() / 1000) + sec;
const tenantOperation = id => ({ pk: 'SESSION', sk: id, set: { id }, cond: [{ exists: true }, { attr: 'deleting', ne: true }] });
async function tenantTransact(id, operations) {
  try { await kv.transact([...operations, tenantOperation(id)]); }
  catch (err) { if (err instanceof ConditionFailed && err.index === operations.length) throw new WorkspaceConflict('This workspace was deleted or is being deleted. Reload before continuing.'); throw err; }
}

/* ---------- settings ---------- */
export async function getSetting(key, fallback) {
  const it = await kv.get('SETTING', key);
  return it ? it.value : fallback;
}
export const setSetting = (key, value) => kv.put({ pk: 'SETTING', sk: key, value });

/* ---------- rate limits (fixed window) ---------- */
export async function rateLimit(key, max, windowMs) {
  const w = Math.floor(Date.now() / windowMs);
  const it = await kv.update(`RL#${key}`, String(w), { add: { n: 1 }, set: { ttl: ttlIn(Math.ceil(windowMs / 1000) + 60) } });
  return it.n <= max;
}

/* ---------- access requests ---------- */
export async function createRequest(r) {
  const id = seq() + crypto.randomBytes(2).toString('hex');
  await kv.put({ pk: 'REQ', sk: id, id, ...r, status: 'new', created_at: now() });
  return id;
}
export const getRequest = async id => { const it = await kv.get('REQ', String(id)); return it && strip(it); };
export const listRequests = async (limit = 200) => (await kv.query('REQ', { desc: true, limit })).map(strip);
export const updateRequest = (id, set) => kv.update('REQ', String(id), { set }, [{ exists: true }]).catch(e => { if (!(e instanceof ConditionFailed)) throw e; });

/* ---------- invites ---------- */
export async function createInvite(inv) {
  const it = { code: inviteCode(), used_sessions: 0, revoked: false, created_at: now(), ...inv };
  await kv.put({ pk: 'INVITE', sk: it.code, ...it }, { ifNotExists: true });
  return it;
}
/* Approving one request creates one code, including simultaneous clicks or retries. */
export async function inviteRequest(requestId, details) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const request = await kv.get('REQ', String(requestId), { consistent: true });
    if (!request) return { state: 'missing' };
    if (request.invite_code) {
      const invite = await kv.get('INVITE', request.invite_code, { consistent: true });
      return invite ? { invite: strip(invite), created: false } : { state: 'unavailable' };
    }
    if (request.status !== 'new') return { state: request.status };
    const invite = { code: inviteCode(), used_sessions: 0, revoked: false, created_at: now(), ...details, request_id: requestId };
    try {
      await kv.transact([
        { pk: 'REQ', sk: String(requestId), set: { status: 'invited', invite_code: invite.code }, cond: [{ exists: true }, { attr: 'status', eq: 'new' }] },
        { pk: 'INVITE', sk: invite.code, set: invite, cond: [{ attr: 'code', ne: invite.code }] },
      ]);
      return { invite, created: true };
    } catch (err) { if (!(err instanceof ConditionFailed)) throw err; }
  }
  return { state: 'busy' };
}
export const getInvite = async code => { const it = await kv.get('INVITE', code); return it && strip(it); };
export const listInvites = async (limit = 200) => {
  const rows = (await kv.query('INVITE')).map(strip).sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
  return limit == null ? rows : rows.slice(0, limit);
};
export const updateInviteDelivery = (code, email) => kv.update('INVITE', code, { set: { delivery: { sent: email.sent === true, ...(email.to ? { to: String(email.to).slice(0, 200) } : {}), ...(email.reason ? { reason: String(email.reason).slice(0, 500) } : {}), at: now() } } }, [{ exists: true }]);
export const revokeInvite = code => kv.update('INVITE', code, { set: { revoked: true } }, [{ exists: true }]).catch(e => { if (!(e instanceof ConditionFailed)) throw e; });
/* Counts one use if the code still has uses left. Returns false if it has none. */
export async function useInvite(code) {
  try { await kv.update('INVITE', code, { add: { used_sessions: 1 } }, [{ exists: true }, { attr: 'used_sessions', ltAttr: 'max_sessions' }]); return true; }
  catch (e) { if (e instanceof ConditionFailed) return false; throw e; }
}

/* ---------- sessions ---------- */
export async function createSession(token, inviteCode, businessName = null) {
  const id = sessionIdFor(token);
  const t = now();
  const s = { id, invite_code: inviteCode, status: 'consent', turns: 0, map_json: '{}', ready: false, spent_usd: 0, calls: 0, tin: 0, tout: 0, versions: 0, ...(businessName ? { business_name: businessName } : {}), created_at: t, updated_at: t };
  await kv.put({ pk: 'SESSION', sk: id, ...s }, { ifNotExists: true });
  return s;
}
export const getSession = async id => { const it = await kv.get('SESSION', id, { consistent: true }); return it && strip(it); };
export const listSessions = async (limit = 200) => {
  const rows = (await kv.query('SESSION')).map(strip).sort((a, b) => (a.updated_at < b.updated_at ? 1 : -1));
  return limit == null ? rows : rows.slice(0, limit);
};
/* Updates fields of a session that still exists. extraCond lets a caller require a state. */
export async function updateSession(id, set, extraCond = [], remove = []) {
  try { return strip(await kv.update('SESSION', id, { set: { ...set, updated_at: now() }, remove }, [{ exists: true }, { attr: 'deleting', ne: true }, ...extraCond])); }
  catch (e) { if (e instanceof ConditionFailed) return null; throw e; }
}
/* Messages, plan drafts and call records of one session, in order. */
export async function sessionData(id) {
  // Consent, answer and generation routes immediately read their own writes.
  const items = await kv.query(`S#${id}`, { consistent: true });
  return {
    messages: items.filter(i => i.sk.startsWith('M#')).map(({ role, content, section, sk }) => ({ key: sk, role, content, section: section ?? null })),
    frameworks: items.filter(i => i.sk.startsWith('F#')).map(strip),
    calls: items.filter(i => i.sk.startsWith('C#')).map(strip),
  };
}
export async function addMessage(id, role, content, section = null) {
  const sk = `M#${seq()}`;
  await tenantTransact(id, [{ pk: `S#${id}`, sk, set: { role, content, section, created_at: now() } }]);
  return sk;
}
export const deleteMessage = (id, key) => kv.del(`S#${id}`, key);
export async function addFramework(id, version, json) {
  await kv.transact([
    { pk: `S#${id}`, sk: `F#${String(version).padStart(4, '0')}`, set: { version, json, created_at: now() }, cond: [{ attr: 'version', ne: version }] },
    { pk: 'SESSION', sk: id, add: { versions: 1 }, cond: [{ exists: true }, { attr: 'deleting', ne: true }] },
  ]);
}
export const updateFramework = (id, version, set) => kv.update(`S#${id}`, `F#${String(version).padStart(4, '0')}`, { set }, [{ exists: true }]);
const frameworkReviewCondition = fw => [
  { exists: true }, { attr: 'version', eq: fw.version },
  ...(fw.review_revision ? [{ attr: 'review_revision', eq: fw.review_revision }] : [{ attr: 'review_revision', missingOrLte: 0 }]),
  { attr: 'confirmed_at', missingOrLte: '' },
];
const frameworkSessionCondition = fw => [{ exists: true }, { attr: 'versions', eq: fw.version }, { attr: 'status', ne: 'generating' }, { attr: 'deleting', ne: true }];
export async function updateFrameworkReview(id, fw, checks) {
  if (fw.confirmed_at) return null;
  const updated = { ...fw, review_checks: checks, review_revision: (fw.review_revision || 0) + 1 };
  try {
    await kv.transact([
      { pk: `S#${id}`, sk: `F#${String(fw.version).padStart(4, '0')}`, set: { review_checks: checks, review_revision: updated.review_revision }, cond: frameworkReviewCondition(fw) },
      { pk: 'SESSION', sk: id, set: { id }, cond: frameworkSessionCondition(fw) },
    ]);
    return updated;
  } catch (err) { if (err instanceof ConditionFailed) return null; throw err; }
}
export async function confirmFrameworkReview(id, fw, confirmedAt) {
  if (fw.confirmed_at) return fw;
  const assumptions = JSON.parse(fw.json).assumptions || [];
  if (assumptions.some((_, index) => fw.review_checks?.[index] !== 'right')) return null;
  try {
    await kv.transact([
      { pk: `S#${id}`, sk: `F#${String(fw.version).padStart(4, '0')}`, set: { confirmed_at: confirmedAt }, cond: frameworkReviewCondition(fw) },
      { pk: 'SESSION', sk: id, set: { status: 'confirmed', updated_at: now() }, cond: frameworkSessionCondition(fw) },
    ]);
    return { ...fw, confirmed_at: confirmedAt };
  } catch (err) { if (err instanceof ConditionFailed) return null; throw err; }
}
/* Deleting an onboarding keeps its AI cost: a small record with the code, cost and call count
   (and the business name only when an admin deletes a test). Monthly totals are never touched. */
export async function deleteSession(id, { keepName = false } = {}) {
  const before = await kv.get('SESSION', id, { consistent: true });
  if (before && !before.deleting) await kv.put({ pk: 'DELETED_SESSION', sk: id, invite_code: before.invite_code || null, business_name: keepName ? before.business_name || null : null, status: before.status || null, spent_usd: Math.max(0, before.spent_usd || 0), calls: before.calls || 0, deleted_at: now() });
  try { await kv.update('SESSION', id, { set: { deleting: true } }, [{ exists: true }]); }
  catch (err) { if (!(err instanceof ConditionFailed)) throw err; }
  const pilot = await rawPilot(id);
  if (pilot?.ownerEmail) await kv.del('PILOT_EMAIL', sha256(pilot.ownerEmail.toLowerCase()), [{ attr: 'session_id', eq: id }]).catch(e => { if (!(e instanceof ConditionFailed)) throw e; });
  const login = await getPilotLogin(id);
  if (login?.slug) await kv.del('PILOT_SLUG', login.slug, [{ attr: 'session_id', eq: id }]).catch(e => { if (!(e instanceof ConditionFailed)) throw e; });
  if (login?.email) await kv.del('PILOT_EMAIL', sha256(login.email.toLowerCase()), [{ attr: 'session_id', eq: id }]).catch(e => { if (!(e instanceof ConditionFailed)) throw e; });
  if (login?.apple_sub) await kv.del('APPLE_ID', sha256(login.apple_sub), [{ attr: 'session_id', eq: id }]).catch(e => { if (!(e instanceof ConditionFailed)) throw e; });
  for (const inv of await kv.query(`S#${id}`, { begins: 'T#INVITE#', consistent: true })) await kv.del('TEAM_INVITE', inv.code, [{ attr: 'session_id', eq: id }]).catch(e => { if (!(e instanceof ConditionFailed)) throw e; });
  await kv.del('RODO_WATCH', id);
  await kv.del('MADE_RUNS', id);
  for (const it of await kv.query(`S#${id}`, { consistent: true })) await kv.del(it.pk, it.sk);
  await kv.del('SESSION', id);
}

/* ---------- owner pilot: approved plan, real project progress and short-lived access ---------- */
export async function getPilot(id) {
  const it = await kv.get(`S#${id}`, 'P#STATE', { consistent: true });
  if (!it) return null;
  const pilot = JSON.parse(it.json);
  if (pilot.taskModelVersion === 1) return pilot;
  const records = await wsRawList(id);
  if (!(await wsProfile(id))?.setupDone && !records.some(r => r.type === 'task' && r.source === 'plan')) return pilot;
  return migratePilotTasks(id);
}
export async function createPilot(id, pilot) {
  try {
    await tenantTransact(id, [{ pk: `S#${id}`, sk: 'P#STATE', set: { revision: pilot.revision, json: JSON.stringify(pilot) }, cond: [{ attr: 'revision', missingOrLte: 0 }] }]);
    return { pilot, created: true };
  } catch (e) {
    if (!(e instanceof ConditionFailed)) throw e;
    return { pilot: await getPilot(id), created: false };
  }
}
export async function updatePilot(id, pilot, expectedRevision) {
  try {
    const current = await rawPilot(id);
    if (!current || current.revision !== expectedRevision) return null;
    const operations = [], assignedMembers = new Set();
    if (current.taskModelVersion === 1) {
      for (const action of pilot.actions) {
        const previous = current.actions.find(a => a.id === action.id);
        if (!previous?.taskId) continue;
        const task = await wsRawGet(id, 'task', previous.taskId);
        if (!task) throw new WorkspaceConflict('A plan task changed. Reload the workspace before saving.');
        const changed = ['status', 'ownerRole', 'dueDate', 'notes', 'title'].some(k => action[k] !== previous[k]);
        if (!changed) continue;
        const members = (await wsRawList(id)).filter(r => r.type === 'member' && !r.deleting);
        const assigned = members.filter(r => r.name === action.ownerRole || r.role === action.ownerRole);
        const next = {
          ...task,
          ...(action.title !== previous.title && { title: action.title.slice(0, 300) }),
          ...(action.status !== previous.status && { status: action.status === 'done' ? 'done' : action.status === 'in_progress' ? 'doing' : 'todo' }),
          ...(action.ownerRole !== previous.ownerRole && { assignee: action.ownerRole || null, assigneeId: assigned.length === 1 ? assigned[0].id : null }),
          ...(action.dueDate !== previous.dueDate && { due: action.dueDate || null }),
          ...(action.notes !== previous.notes && { notes: action.notes || '' }),
          revision: recordRevision(task) + 1, updated_at: now(),
        };
        operations.push(recordOperation(id, next, task));
        if (action.ownerRole !== previous.ownerRole && next.assigneeId) assignedMembers.add(next.assigneeId);
        Object.assign(action, projectAction(action, next, members));
      }
    }
    for (const memberId of assignedMembers) operations.push({ pk: `S#${id}`, sk: `W#R#member#${memberId}`, set: { id: memberId }, cond: [{ exists: true }, { attr: 'deleting', ne: true }] });
    operations.push(pilotOperation(id, pilot, expectedRevision));
    await tenantTransact(id, operations);
    return pilot;
  } catch (e) { if (e instanceof ConditionFailed || e instanceof WorkspaceConflict) return null; throw e; }
}
export const getPilotAccess = async id => { const it = await kv.get(`S#${id}`, 'P#ACCESS', { consistent: true }); return it && strip(it); };
export const putPilotAccess = (id, hash, expiresAt) => tenantTransact(id, [{ pk: `S#${id}`, sk: 'P#ACCESS', set: { hash, expiresAt, used: false, ttl: Math.ceil(expiresAt / 1000) } }]);
export async function consumePilotAccess(id, hash, at = Date.now()) {
  try {
    return strip(await kv.update(`S#${id}`, 'P#ACCESS', { set: { used: true } }, [
      { exists: true }, { attr: 'hash', eq: hash }, { attr: 'used', eq: false }, { attr: 'expiresAt', gt: at },
    ]));
  } catch (e) { if (e instanceof ConditionFailed) return null; throw e; }
}
export async function indexPilotEmail(pilot) {
  if (!pilot.ownerEmail) return;
  const order = `${pilot.createdAt}#${pilot.id}`;
  await tenantTransact(pilot.id, [{ pk: 'PILOT_EMAIL', sk: sha256(pilot.ownerEmail.toLowerCase()), set: { session_id: pilot.id, order }, cond: [{ attr: 'order', missingOrLte: order }] }]).catch(e => { if (!(e instanceof ConditionFailed)) throw e; });
}
/* The email an owner chose when setting a password (only when no email was registered with the invitation).
   Never takes over another workspace's index entry; such owners sign in with their workspace address. */
export async function indexPilotLoginEmail(pilot, email, previousEmail) {
  const key = sha256(email.toLowerCase());
  const existing = await kv.get('PILOT_EMAIL', key, { consistent: true });
  if (!existing) await kv.put({ pk: 'PILOT_EMAIL', sk: key, session_id: pilot.id, order: `${pilot.createdAt}#${pilot.id}` }, { ifNotExists: true }).catch(e => { if (!(e instanceof ConditionFailed)) throw e; });
  if (previousEmail && previousEmail.toLowerCase() !== email.toLowerCase()) await kv.del('PILOT_EMAIL', sha256(previousEmail.toLowerCase()), [{ attr: 'session_id', eq: pilot.id }]).catch(e => { if (!(e instanceof ConditionFailed)) throw e; });
}
export async function pilotForEmail(email) {
  const it = await kv.get('PILOT_EMAIL', sha256(email.toLowerCase()), { consistent: true });
  return it?.session_id && await getSession(it.session_id) ? getPilot(it.session_id) : null;
}
/* The onboarding an email signs in to, also before its workspace exists (owner sign-in while the plan is written). */
export async function sessionIdForEmail(email) {
  const it = await kv.get('PILOT_EMAIL', sha256(email.toLowerCase()), { consistent: true });
  return it?.session_id && await getSession(it.session_id) ? it.session_id : null;
}
/* Pilot sign-in: a readable address and an optional owner-chosen password (hash only). */
export const getPilotLogin = async id => { const it = await kv.get(`S#${id}`, 'P#LOGIN', { consistent: true }); return it && strip(it); };
export async function claimPilotSlug(slug, id) {
  const existing = await kv.get('PILOT_SLUG', slug, { consistent: true });
  if (existing && existing.session_id !== id) return false;
  try {
    await tenantTransact(id, [
      { pk: 'PILOT_SLUG', sk: slug, set: { session_id: id, created_at: existing?.created_at || now() }, cond: [existing ? { attr: 'session_id', eq: id } : { attr: 'session_id', missingOrLte: '' }] },
      { pk: `S#${id}`, sk: 'P#LOGIN', set: { slug } },
    ]);
    return true;
  } catch (err) { if (err instanceof ConditionFailed) return false; throw err; }
}
export const pilotIdForSlug = async slug => (await kv.get('PILOT_SLUG', slug, { consistent: true }))?.session_id || null;
/* Sign in with Apple: one Apple ID signs in to one business. False when it already belongs to another. */
export async function linkAppleId(id, sub, set) {
  const key = sha256(sub);
  const existing = await kv.get('APPLE_ID', key, { consistent: true });
  if (existing && existing.session_id !== id && await getSession(existing.session_id)) return false;
  try {
    await tenantTransact(id, [
      { pk: 'APPLE_ID', sk: key, set: { session_id: id, created_at: now() }, cond: [existing ? { attr: 'session_id', eq: existing.session_id } : { attr: 'session_id', missingOrLte: '' }] },
      { pk: `S#${id}`, sk: 'P#LOGIN', set: { ...set, apple_sub: sub } },
    ]);
    return true;
  } catch (err) { if (err instanceof ConditionFailed) return false; throw err; }
}
export async function unlinkAppleId(id, sub) {
  await kv.del('APPLE_ID', sha256(sub), [{ attr: 'session_id', eq: id }]).catch(e => { if (!(e instanceof ConditionFailed)) throw e; });
  await updatePilotLogin(id, {}, ['apple_sub', 'apple_email', 'apple_linked_at']);
}
export async function sessionIdForAppleId(sub) {
  const it = await kv.get('APPLE_ID', sha256(sub), { consistent: true });
  return it?.session_id && await getSession(it.session_id) ? it.session_id : null;
}
export const updatePilotLogin = (id, set, remove = []) => tenantTransact(id, [{ pk: `S#${id}`, sk: 'P#LOGIN', set, remove }]);

/* Pilot assistant: message credits, the chat thread and workspace alerts. All under S#<id>, so
   exporting or deleting an onboarding covers them. */
export async function assistantCredits(id) { const it = await kv.get(`S#${id}`, 'A#CREDITS', { consistent: true }); return it ? strip(it) : null; }
export async function ensureAssistantCredits(id, n) {
  try { await tenantTransact(id, [{ pk: `S#${id}`, sk: 'A#CREDITS', set: { left: n, granted: n, used: 0, created_at: now() }, cond: [{ attr: 'created_at', missingOrLte: '' }] }]); }
  catch (e) { if (!(e instanceof ConditionFailed)) throw e; }
  return assistantCredits(id);
}
// n credits at once: a message costs 1, reading a file costs more (assistant.js sets the prices).
export async function takeAssistantCredit(id, n = 1) {
  try { return strip(await kv.update(`S#${id}`, 'A#CREDITS', { add: { left: -n, used: n } }, [{ exists: true }, { attr: 'left', gt: n - 1 }])); }
  catch (e) { if (e instanceof ConditionFailed) return null; throw e; }
}
export const refundAssistantCredit = (id, n = 1) => kv.update(`S#${id}`, 'A#CREDITS', { add: { left: n, used: -n } }, [{ exists: true }]).catch(() => {});
export async function grantAssistantCredits(id, n, base) {
  await ensureAssistantCredits(id, base);
  return strip(await kv.update(`S#${id}`, 'A#CREDITS', { add: { left: n, granted: n }, remove: ['requested_at'] }, [{ exists: true }]));
}
/* Rodo's allowance resets each month: on the first use in a new month, credits left are raised to the
   monthly base (an admin top-up above the base is kept). Only one reset per month can succeed. */
export async function refreshMonthlyCredits(id, base, period) {
  for (let i = 0; i < 3; i++) {
    const c = await assistantCredits(id);
    if (!c || c.period === period) return c;
    try { return strip(await kv.update(`S#${id}`, 'A#CREDITS', { set: { period, left: Math.max(c.left ?? 0, base), period_started_at: now() } }, [{ exists: true }, { attr: 'period', ne: period }, { attr: 'left', eq: c.left }])); }
    catch (e) { if (!(e instanceof ConditionFailed)) throw e; }
  }
  return assistantCredits(id);
}
export const clearCreditRequest = id => kv.update(`S#${id}`, 'A#CREDITS', { remove: ['requested_at'] }, [{ exists: true }]).catch(e => { if (!(e instanceof ConditionFailed)) throw e; });
export const requestAssistantCredits = id => kv.update(`S#${id}`, 'A#CREDITS', { set: { requested_at: now() } }, [{ exists: true }]);
/* Clear chat hides earlier messages from the chat and from Rodo; they stay stored (and in data
   exports, which pass includeCleared) and can be brought back by removing the marker. */
export async function assistantMessages(id, limit = 60, { includeCleared = false } = {}) {
  const [items, cleared] = await Promise.all([kv.query(`S#${id}`, { begins: 'A#M#', desc: true, limit }), includeCleared ? null : kv.get(`S#${id}`, 'A#CLEARED', { consistent: true })]);
  return items.reverse().filter(m => !cleared?.before || m.sk > cleared.before).map(({ pk, ...rest }) => ({ ...rest, key: rest.sk }));
}
export const clearAssistantChat = id => tenantTransact(id, [{ pk: `S#${id}`, sk: 'A#CLEARED', set: { before: `A#M#${seq()}`, cleared_at: now() } }]);
/* Chats (23 Dec 2026), as in ChatGPT: "New chat" starts one, and earlier chats stay in a list with a name Rodo
   gives them. Each message keeps its chat's id; A#CUR is the chat new messages go to. Messages from before
   chats existed have no id and read as one earlier chat (id ""). */
export async function assistantChats(id) {
  const rows = await kv.query(`S#${id}`, { begins: 'A#C#', desc: true, limit: 100 });
  return rows.map(r => ({ id: r.sk.slice(4), title: r.title || '', page: r.page || null, created_at: r.created_at }));
}
export async function currentAssistantChat(id) { return (await kv.get(`S#${id}`, 'A#CUR', { consistent: true }))?.chat || ''; }
export async function startAssistantChat(id, { page } = {}) {
  const chat = seq();
  await tenantTransact(id, [{ pk: `S#${id}`, sk: `A#C#${chat}`, set: { title: '', ...(page && { page }), created_at: now() } }, { pk: `S#${id}`, sk: 'A#CUR', set: { chat } }]);
  return chat;
}
export const openAssistantChat = (id, chat) => tenantTransact(id, [{ pk: `S#${id}`, sk: 'A#CUR', set: { chat: String(chat || '') } }]);
export async function titleAssistantChat(id, chat, title) {
  if (!chat || !title) return;
  const row = await kv.get(`S#${id}`, `A#C#${chat}`, { consistent: true });
  if (row && !row.title) await tenantTransact(id, [{ pk: `S#${id}`, sk: `A#C#${chat}`, set: { title: String(title).slice(0, 80) } }]);
}
/* Help (help.js): a teammate's ask to the owner, and the owner's verdict on a module Rodo made. */
export async function teamAsks(id) { return (await kv.query(`S#${id}`, { begins: 'A#ASK#', desc: true, limit: 100, consistent: true })).map(r => ({ id: r.sk.slice(6), ...strip(r) })); }
export async function addTeamAsk(id, ask) { const askId = seq(); await tenantTransact(id, [{ pk: `S#${id}`, sk: `A#ASK#${askId}`, set: { ...ask, state: 'open', created_at: now() } }]); return askId; }
export async function setTeamAsk(id, askId, set) { await tenantTransact(id, [{ pk: `S#${id}`, sk: `A#ASK#${askId}`, set: { ...set, updated_at: now() } }]); }
export async function moduleVerdicts(id) { return (await kv.query(`S#${id}`, { begins: 'A#RATE#', consistent: true })).map(r => ({ key: r.sk.slice(7), ...strip(r) })); }
export async function setModuleVerdict(id, key, set) { await tenantTransact(id, [{ pk: `S#${id}`, sk: `A#RATE#${key}`, set: { ...set, updated_at: now() } }]); }
/* Teammate Rodo (team-rodo.js): each teammate's own chats, kept apart from the owner's. */
export async function teamRodoChats(id, member) { return (await kv.query(`S#${id}`, { begins: `A#TC#${member}#`, desc: true, limit: 50, consistent: true })).map(r => ({ id: r.sk.split('#').pop(), title: r.title || '', created_at: r.created_at })); }
export async function startTeamRodoChat(id, member) { const chat = seq(); await tenantTransact(id, [{ pk: `S#${id}`, sk: `A#TC#${member}#${chat}`, set: { title: '', created_at: now() } }]); return chat; }
export async function titleTeamRodoChat(id, member, chat, title) { await tenantTransact(id, [{ pk: `S#${id}`, sk: `A#TC#${member}#${chat}`, set: { title: String(title).slice(0, 80) } }]); }
export async function teamRodoMessages(id, member, chat, limit = 60) { return (await kv.query(`S#${id}`, { begins: `A#TM#${member}#`, desc: true, limit: 300, consistent: true })).filter(m => m.chat === chat).slice(0, limit).reverse().map(({ pk, ...m }) => ({ ...m, key: m.sk.split('#').pop() })); }
export async function addTeamRodoMessage(id, member, m) { const key = seq(); await tenantTransact(id, [{ pk: `S#${id}`, sk: `A#TM#${member}#${key}`, set: { ...m, at: now() } }]); return key; }
export async function setTeamRodoMessage(id, member, key, set) { await tenantTransact(id, [{ pk: `S#${id}`, sk: `A#TM#${member}#${key}`, set }]); }
export async function chatMessages(id, chat, limit = 60) {
  return (await assistantMessages(id, 400)).filter(m => (m.chat || '') === (chat || '')).slice(-limit);
}
export async function addAssistantMessage(id, m) {
  const chat = m.chat ?? await currentAssistantChat(id);
  for (let attempt = 0; attempt < 8; attempt++) {
    const sk = `A#M#${seq()}`;
    try { await tenantTransact(id, [{ pk: `S#${id}`, sk, set: { ...m, ...(chat ? { chat } : {}), created_at: now() }, cond: [{ attr: 'pk', missingOrLte: '' }] }]); return sk; }
    catch (error) { if (!(error instanceof ConditionFailed)) throw error; }
  }
  throw new WorkspaceConflict('Another message is arriving. Please try again.');
}
export async function getAlerts(id) { const it = await kv.get(`S#${id}`, 'A#ALERTS', { consistent: true }); return it ? strip(it) : null; }
export const putAlerts = (id, data) => tenantTransact(id, [{ pk: `S#${id}`, sk: 'A#ALERTS', set: data }]);

/* Read-only agent tools see only this business's approved framework and history. */
export async function approvedBusinessFramework(id, version) {
  const row = await kv.get(`S#${id}`, `F#${String(version).padStart(4, '0')}`, { consistent: true });
  if (!row?.confirmed_at) return null;
  try { return JSON.parse(row.json); } catch { return null; }
}
export const planningHistory = async id => (await kv.query(`S#${id}`, { begins: 'M#' })).map(({ role, content, created_at, sk }) => ({ role, content, created_at, key: sk, kind: 'planning' }));

/* Watch records and alert choices remain in the tenant partition, covered by deletion.
   The global registry contains only ids and is changed atomically with explicit opt-in. */
export const rodoWatchIds = async () => (await kv.query('RODO_WATCH')).map(r => r.sk);
/* Workspaces with a module's daily Rodo run switched on (SPEC 10a), for the hourly sweep. */
export const madeRunIds = async () => (await kv.query('MADE_RUNS')).map(r => r.sk);
export const setMadeRunIndex = (id, on) => on ? kv.put({ pk: 'MADE_RUNS', sk: id, session_id: id, at: now() }) : kv.del('MADE_RUNS', id);
export async function rodoWatchState(id) { const row = await kv.get(`S#${id}`, 'A#WATCH', { consistent: true }); return row && strip(row); }
export const saveRodoWatchState = (id, data) => tenantTransact(id, [{ pk: `S#${id}`, sk: 'A#WATCH', set: data }]);
export async function claimRodoWatch(id, field, before, at) {
  if (!['last_run_at', 'last_ai_attempt_at'].includes(field)) throw new Error('Invalid watch claim');
  try {
    await tenantTransact(id, [{ pk: `S#${id}`, sk: 'A#WATCH', set: { [field]: at }, cond: [{ attr: field, missingOrLte: before }] }]);
    return true;
  } catch (error) { if (error instanceof ConditionFailed) return false; throw error; }
}
export async function attentionStates(id) {
  return (await kv.query(`S#${id}`, { begins: 'A#ATTN#', consistent: true })).map(strip);
}
export const setAttentionState = (id, alertId, data) => tenantTransact(id, [{ pk: `S#${id}`, sk: `A#ATTN#${sha256(alertId)}`, set: { alert_id: alertId, ...data, updated_at: now() } }]);
export async function preparedAttentionMessage(id, alert) {
  const marker = await kv.get(`S#${id}`, `A#PREP#${sha256(`${alert.id}:${alert.fingerprint}`)}`, { consistent: true });
  return marker?.message_key ? getAssistantMessage(id, marker.message_key) : null;
}
export async function prepareAttentionMessage(id, alert, message) {
  const marker = `A#PREP#${sha256(`${alert.id}:${alert.fingerprint}`)}`;
  const existing = await kv.get(`S#${id}`, marker, { consistent: true });
  if (existing?.message_key) return getAssistantMessage(id, existing.message_key);
  for (let attempt = 0; attempt < 8; attempt++) {
    const key = `A#M#${seq()}`;
    try {
      await tenantTransact(id, [
        { pk: `S#${id}`, sk: marker, set: { message_key: key, alert_id: alert.id, fingerprint: alert.fingerprint }, cond: [{ attr: 'message_key', missingOrLte: '' }] },
        { pk: `S#${id}`, sk: key, set: { ...message, created_at: now() }, cond: [{ attr: 'pk', missingOrLte: '' }] },
      ]);
      return getAssistantMessage(id, key);
    } catch (error) {
      if (!(error instanceof ConditionFailed)) throw error;
      const winner = await kv.get(`S#${id}`, marker, { consistent: true });
      if (winner?.message_key) return getAssistantMessage(id, winner.message_key);
    }
  }
  throw new WorkspaceConflict('Another message is arriving. Please prepare the step again.');
}

/* Text agent runs are queued on AWS so read-tool rounds outlive the HTTP timeout.
   Claims and completion are atomic; replayed worker events cannot duplicate actions. */
const assistantOperationKey = operationId => {
  if (typeof operationId !== 'string' || !/^[a-zA-Z0-9_-]{8,100}$/.test(operationId)) throw new WorkspaceConflict('This message needs a valid request identifier. Start a new message.');
  return `A#REQUEST#${sha256(operationId)}`;
};
export async function assistantRequestJob(id, operationId) {
  if (operationId === undefined || operationId === null) return null;
  const marker = await kv.get(`S#${id}`, assistantOperationKey(operationId), { consistent: true });
  if (!marker) return null;
  const job = await getAssistantJob(id, marker.job_id);
  if (!job) throw new WorkspaceConflict('This request was already received, but its result is unavailable. Reload your conversation before starting a new message.');
  return { ...job, requestFingerprint: marker.fingerprint };
}
export async function createAssistantJob(id, request, cost) {
  const operationId = request?.operationId;
  const operationKey = operationId === undefined || operationId === null ? null : assistantOperationKey(operationId);
  // The first request owns its local clock. A later transport retry may arrive in
  // another minute but cannot reinterpret the original message or charge again.
  const fingerprint = operationKey ? sha256(JSON.stringify({ text: request.text, cost })) : null;
  const existingRequest = async () => {
    const job = operationKey ? await assistantRequestJob(id, operationId) : null;
    if (!job) return null;
    if (job.requestFingerprint !== fingerprint) throw new WorkspaceConflict('This request identifier was already used for another message. Start a new message.');
    return { id: job.id, status: job.status, existing: true };
  };
  const existing = await existingRequest();
  if (existing) return existing;
  const jobId = seq();
  try {
    await tenantTransact(id, [
      { pk: `S#${id}`, sk: 'A#CREDITS', add: { left: -cost, used: cost }, cond: [{ exists: true }, { attr: 'left', gt: cost - 1 }] },
      { pk: `S#${id}`, sk: 'A#JOB_LOCK', set: { job_id: jobId, until: Date.now() + 6 * 60000 }, cond: [{ attr: 'until', missingOrLte: Date.now() }] },
      { pk: `S#${id}`, sk: `A#JOB#${jobId}`, set: { id: jobId, status: 'queued', request, cost, created_at: now() }, cond: [{ attr: 'id', ne: jobId }] },
      ...(operationKey ? [{ pk: `S#${id}`, sk: operationKey, set: { job_id: jobId, fingerprint, created_at: now() }, cond: [{ attr: 'job_id', missingOrLte: '' }] }] : []),
    ]);
  } catch (error) {
    if (!(error instanceof ConditionFailed)) throw error;
    return await existingRequest();
  }
  return { id: jobId, status: 'queued' };
}
export async function getAssistantJob(id, jobId) { const row = await kv.get(`S#${id}`, `A#JOB#${jobId}`, { consistent: true }); return row && strip(row); }
export async function activeAssistantJob(id) { return (await kv.query(`S#${id}`, { begins: 'A#JOB#', desc: true, limit: 5 })).map(strip).find(j => ['queued', 'running'].includes(j.status)) || null; }
export async function claimAssistantJob(id, jobId) {
  try {
    await tenantTransact(id, [{ pk: `S#${id}`, sk: `A#JOB#${jobId}`, set: { status: 'running', started_at: now() }, cond: [{ attr: 'status', eq: 'queued' }] }]);
    return getAssistantJob(id, jobId);
  } catch (error) { if (error instanceof ConditionFailed) return null; throw error; }
}
export async function finishAssistantJob(id, jobId, messages) {
  for (let attempt = 0; attempt < 8; attempt++) {
    try {
      await tenantTransact(id, [
        ...messages.map(message => ({ pk: `S#${id}`, sk: `A#M#${seq()}`, set: { ...message, created_at: now() }, cond: [{ attr: 'pk', missingOrLte: '' }] })),
        { pk: `S#${id}`, sk: `A#JOB#${jobId}`, set: { status: 'done', finished_at: now() }, remove: ['request'], cond: [{ attr: 'status', eq: 'running' }] },
        { pk: `S#${id}`, sk: 'A#JOB_LOCK', delete: true, cond: [{ attr: 'job_id', eq: jobId }] },
      ]);
      return;
    } catch (error) {
      if (!(error instanceof ConditionFailed)) throw error;
      const job = await getAssistantJob(id, jobId);
      if (job?.status === 'done') return;
      if (job?.status !== 'running') throw new WorkspaceConflict('This request is no longer running.');
    }
  }
  throw new WorkspaceConflict('Messages changed while BaseLattice was replying. Please try again.');
}
export async function failAssistantJob(id, jobId, message) {
  const job = await getAssistantJob(id, jobId);
  if (!job || !['queued', 'running'].includes(job.status)) return false;
  try {
    await tenantTransact(id, [
      { pk: `S#${id}`, sk: `A#JOB#${jobId}`, set: { status: 'failed', error: message, finished_at: now() }, remove: ['request'], cond: [{ attr: 'status', eq: job.status }] },
      { pk: `S#${id}`, sk: 'A#CREDITS', add: { left: job.cost, used: -job.cost }, cond: [{ exists: true }] },
      { pk: `S#${id}`, sk: 'A#JOB_LOCK', delete: true, cond: [{ attr: 'job_id', eq: jobId }] },
    ]);
    return true;
  } catch (error) { if (error instanceof ConditionFailed) return false; throw error; }
}
export async function claimAssistantCheckup(id, beforeMs, checkedAt) {
  try {
    await tenantTransact(id, [{ pk: `S#${id}`, sk: 'A#ALERTS', set: { checked_at: checkedAt }, cond: [{ attr: 'checked_at', missingOrLte: new Date(beforeMs).toISOString() }] }]);
    return getAlerts(id);
  } catch (err) { if (err instanceof ConditionFailed) return null; throw err; }
}

/* One AI call at a time per session. Returns false if another call holds the lock. */
export async function lockSession(id, ms) {
  try { await kv.update('SESSION', id, { set: { busy_until: Date.now() + ms } }, [{ exists: true }, { attr: 'busy_until', missingOrLt: Date.now() }]); return true; }
  catch (e) { if (e instanceof ConditionFailed) return false; throw e; }
}
export const unlockSession = id => kv.update('SESSION', id, { remove: ['busy_until'] }, [{ exists: true }]).catch(() => {});

/* ---------- AI spend ---------- */
/* Before a call: add its worst-case cost to today's, this month's and the session's spend,
   but only if none of them would go over its limit. All three change together or not at all,
   so parallel calls on different servers can never overspend. */
export async function reserveSpend({ worst, sessionId, onboarding = false, workspaceId = null, limits }) {
  const r = { worst, day: `D#${day()}`, month: `M#${month()}`, sessionId };
  const list = [
    { pk: 'SPEND', sk: r.month, add: { usd: worst }, cond: [{ attr: 'usd', missingOrLte: limits.monthlyUsd - worst }] },
    { pk: 'SPEND', sk: r.day, add: { usd: worst }, cond: [{ attr: 'usd', missingOrLte: limits.dailyUsd - worst }] },
  ];
  const codes = ['monthly', 'daily'];
  // All onboardings together per day: held only when the admin chose that the limit stops chats already going.
  if (onboarding && limits.onboardingCapStopsChats && Number.isFinite(limits.onboardingDailyUsd)) {
    r.onboardingDay = `OD#${day()}`;
    list.push({ pk: 'SPEND', sk: r.onboardingDay, add: { usd: worst }, cond: [{ attr: 'usd', missingOrLte: limits.onboardingDailyUsd - worst }] });
    codes.push('onboarding_day');
  }
  // One workspace's Rodo per day (UTC), so a busy workspace can't use up everyone's budget.
  if (workspaceId && Number.isFinite(limits.workspaceDailyUsd)) {
    r.workspaceDay = `WD#${workspaceId}#${day()}`;
    list.push({ pk: 'SPEND', sk: r.workspaceDay, add: { usd: worst }, set: { ttl: ttlIn(40 * 86400) }, cond: [{ attr: 'usd', missingOrLte: limits.workspaceDailyUsd - worst }] });
    codes.push('workspace');
  }
  if (sessionId) { list.push({ pk: 'SESSION', sk: sessionId, add: { spent_usd: worst }, cond: [{ exists: true }, { attr: 'spent_usd', missingOrLte: limits.sessionUsd - worst }] }); codes.push('onboarding'); }
  try { await kv.transact(list); }
  catch (e) {
    if (!(e instanceof ConditionFailed)) throw e;
    const code = codes[e.index] || 'onboarding';
    throw new LimitError(code, { monthly: 'Monthly AI budget reached.', daily: 'Daily AI budget reached.', onboarding_day: 'Today’s onboarding AI budget reached.', workspace: 'This workspace has reached today’s AI budget.' }[code] || 'This onboarding has reached its AI budget.');
  }
  return r;
}

/* What onboarding conversations cost today (UTC), all together: the daily onboarding limit and the admin read it. */
export async function onboardingSpend(d = day()) {
  const it = await kv.get('SPEND', `OD#${d}`, { consistent: true });
  return { day: d, usd: Math.max(0, it?.usd || 0), calls: it?.calls || 0 };
}

/* What one workspace's Rodo spent today (UTC): its daily budget is held against it. */
export async function workspaceSpend(id, d = day()) {
  const it = await kv.get('SPEND', `WD#${id}#${d}`, { consistent: true });
  return { day: d, usd: Math.max(0, it?.usd || 0), calls: it?.calls || 0 };
}

/* Case 02, row 17: an AI call a cap refused, counted per cap per day (UTC), so the admin's Cost page can say
   which cap is stopping chats. Refused calls cost nothing and are not in the call log. */
export const noteRefusal = code => { const t = now(); return kv.update('SPEND', `R#${day()}`, { add: { [code]: 1 }, set: { [`${code}_at`]: t, last_code: code, last_at: t, ttl: ttlIn(40 * 86400) } }); };
export const refusalsToday = async () => { const it = await kv.get('SPEND', `R#${day()}`, { consistent: true }); if (!it) return null; const { pk, sk, ttl, ...r } = it; return r; };
/* Every workspace's Rodo spend today (UTC), for the per-workspace cap. */
export const workspacesSpendToday = () => { const d = `#${day()}`; return kv.query('SPEND', { begins: 'WD#' }).then(x => x.filter(i => i.sk.endsWith(d)).map(i => ({ id: i.sk.slice(3, -d.length), usd: Math.max(0, i.usd || 0) }))); };

/* After a call: record it and swap the reserved worst case for the real cost. */
export async function logCall(row, reservation) {
  const t = now();
  const item = { ...row, created_at: t };
  const sk = `${t}#${crypto.randomBytes(3).toString('hex')}`;
  await kv.put({ pk: `CALLS#${t.slice(0, 7)}`, sk, ...item });
  const fix = row.cost_usd - (reservation?.worst || 0);
  const counts = { calls: 1, ...(row.mock && { mock_calls: 1 }) };
  // Only an onboarding call reserved against the session; Rodo and workspace calls name the
  // session but reserved nothing there, so they add their real cost to rodo_usd instead.
  const reservedHere = !!reservation?.sessionId && reservation.sessionId === row.session_id;
  const sessionCost = reservedHere ? { spent_usd: fix } : { rodo_usd: row.cost_usd };
  const dayKey = reservation?.day || `D#${day()}`, monthKey = reservation?.month || `M#${month()}`;
  await Promise.all([
    kv.update('SPEND', dayKey, { add: { usd: fix, ...counts } }),
    kv.update('SPEND', monthKey, { add: { usd: fix, ...counts } }),
    kv.update('SPEND', 'ALL', { add: { usd: row.cost_usd, ...counts } }),
    // Onboarding spend per day, kept whether or not the daily onboarding limit holds chats.
    row.onboarding && kv.update('SPEND', reservation?.onboardingDay || `OD#${dayKey.slice(2)}`, { add: { usd: reservation?.onboardingDay ? fix : row.cost_usd, ...counts } }),
    reservation?.workspaceDay && kv.update('SPEND', reservation.workspaceDay, { add: { usd: fix, ...counts } }),
    row.session_id && kv.transact([
      { pk: `S#${row.session_id}`, sk: `C#${sk}`, set: item },
      { pk: 'SESSION', sk: row.session_id, add: { ...sessionCost, calls: 1, tin: row.input_tokens + row.cache_write_tokens + row.cache_read_tokens, tout: row.output_tokens }, cond: [{ exists: true }, { attr: 'deleting', ne: true }] },
    ]).catch(() => {}),
  ]);
}

export const listDeletedSessions = () => kv.query('DELETED_SESSION').then(x => x.map(({ pk, sk, ...r }) => ({ id: sk, ...r })));
export async function spend() {
  const get = async sk => { const it = await kv.get('SPEND', sk); return { usd: Math.max(0, it?.usd || 0), calls: it?.calls || 0, mock: it?.mock_calls || 0 }; };
  const [today, m, all] = await Promise.all([get(`D#${day()}`), get(`M#${month()}`), get('ALL')]);
  return { today, month: m, all };
}
export const callsThisMonth = (limit) => kv.query(`CALLS#${month()}`, { desc: true, limit }).then(x => x.map(strip));
export const callsInMonth = m => kv.query(`CALLS#${m}`).then(x => x.map(strip));
/* Months (YYYY-MM) that have any AI spend recorded. */
export const spendMonths = () => kv.query('SPEND', { begins: 'M#' }).then(x => x.map(i => i.sk.slice(2)));

/* ---------- workspace: the owner's own records (tasks, projects, team, money, risks) ----------
   Kept under S#<id> so the onboarding export and delete cover them. W#PROFILE holds company
   details and the logo; W#R#<type>#<id> holds one record each. */
export const wsProfile = async id => { const it = await kv.get(`S#${id}`, 'W#PROFILE', { consistent: true }); return it && { aiCheckupEnabled: false, rodoWatchEnabled: false, watchCadence: 'daily', watchTimeZone: null, ...strip(it) }; };
const MONEY_FIELDS = { decision: ['at_stake'], invoice: ['amount'], bill: ['amount'], entry: ['amount'], receipt: ['amount'], sales_order: ['amount'], purchase_order: ['amount'], project: ['value'], contract: ['value'], product: ['price', 'cost'] };
const recordedAmount = value => value !== undefined && value !== null && value !== '' && Number.isFinite(Number(value));
export const hasMonetaryAmount = record => (MONEY_FIELDS[record.type] || []).some(k => recordedAmount(record[k])) ||
  (record.type === 'decision' && [record.review, ...(record.reviews || [])].some(review => recordedAmount(review?.confirmed_amount)));
const currencyRevision = profile => Number.isInteger(profile?.currency_revision) ? profile.currency_revision : 0;
const currencyCondition = profile => currencyRevision(profile) ? [{ attr: 'currency_revision', eq: profile.currency_revision }] : [{ attr: 'currency_revision', missingOrLte: 0 }];
export async function wsSaveProfile(id, profile) {
  const current = await wsProfile(id);
  const changing = Object.hasOwn(profile, 'currency') && profile.currency !== (current?.currency || 'AED');
  if (changing && (await wsRawList(id)).some(hasMonetaryAmount)) throw new WorkspaceConflict(`Your recorded amounts use ${current?.currency || 'AED'}. Keep this currency while those amounts are recorded. No amounts were converted.`);
  const fields = { ...profile, updated_at: now(), ...(Object.hasOwn(profile, 'currency') && { currency_revision: currencyRevision(current) + 1 }) };
  try {
    await tenantTransact(id, [
      { pk: `S#${id}`, sk: 'W#PROFILE', set: fields, ...(Object.hasOwn(profile, 'currency') && { cond: currencyCondition(current) }) },
      ...(Object.hasOwn(profile, 'rodoWatchEnabled') ? [profile.rodoWatchEnabled === true
        ? { pk: 'RODO_WATCH', sk: id, set: { session_id: id, enabled_at: now() } }
        : { pk: 'RODO_WATCH', sk: id, delete: true }] : []),
    ]);
  } catch (err) { if (err instanceof ConditionFailed) throw new WorkspaceConflict('The currency or recorded amounts changed in another window. Reload before saving.'); throw err; }
}
const wsRawList = async id => (await kv.query(`S#${id}`, { begins: 'W#R#', consistent: true })).map(strip);
const wsRawGet = async (id, type, rid) => { const it = await kv.get(`S#${id}`, `W#R#${type}#${rid}`, { consistent: true }); return it && strip(it); };
const recordRevision = record => Number.isInteger(record?.revision) ? record.revision : 0;
const revisionCondition = record => recordRevision(record) ? [{ exists: true }, { attr: 'revision', eq: record.revision }] : [{ exists: true }, { attr: 'revision', missingOrLte: 0 }];
const recordOperation = (id, record, previous) => ({ pk: `S#${id}`, sk: `W#R#${record.type}#${record.id}`, set: record, cond: previous ? revisionCondition(previous) : [{ attr: 'id', ne: record.id }] });
const pilotOperation = (id, pilot, revision) => ({ pk: `S#${id}`, sk: 'P#STATE', set: { revision: pilot.revision, json: JSON.stringify(pilot) }, cond: [{ exists: true }, { attr: 'revision', eq: revision }] });
async function rawPilot(id) { const row = await kv.get(`S#${id}`, 'P#STATE', { consistent: true }); return row ? JSON.parse(row.json) : null; }

export class WorkspaceConflict extends Error {
  constructor(message = 'This record changed in another window. Reload to see the latest version before saving.') { super(message); this.status = 409; }
}
/* The stock lock (28 Dec 2026: two orders for the last piece, saved at the same moment, both went in). Every save that
   can move stock or hold a one-of-a-kind piece raises this workspace's number and needs it to be what it was when the
   records were read. Whoever comes second reads the records again and is checked again (made.js withStock). */
export class StockMoved extends Error { constructor() { super('The stock changed at the same moment. Nothing was saved. Please try again.'); this.status = 409; } }
export const stockRev = async id => (await kv.get(`S#${id}`, 'W#STOCK', { consistent: true }))?.rev || 0;
const withGuard = (id, operations, guard) => (guard === undefined ? operations : [...operations, { pk: `S#${id}`, sk: 'W#STOCK', set: { rev: guard + 1 }, cond: guard ? [{ attr: 'rev', eq: guard }] : [{ attr: 'rev', missingOrLte: 0 }] }]);
const movedMeanwhile = (err, operations) => err instanceof ConditionFailed && (operations[err.index]?.sk === 'W#STOCK' || (err.index === -1 && operations.some(o => o.sk === 'W#STOCK')));
/* Records saved with this one, all or nothing (a new customer and their order). */
async function together(id, mutation, also, guard) {
  const operations = [...mutation.operations];
  for (const data of also || []) for (const op of (await workspaceMutation(id, { type: data.type, rid: data.id, data, create: true })).operations) if (!operations.some(o => o.pk === op.pk && o.sk === op.sk)) operations.push(op);
  return withGuard(id, operations, guard);
}
function assertRecordRevision(record, expected) {
  if (!record) throw new WorkspaceConflict('That record no longer exists. Reload the workspace.');
  if (recordRevision(record) && expected === undefined) throw new WorkspaceConflict('Reload this record before saving; its revision is required.');
  if (expected !== undefined && (!Number.isInteger(expected) || expected < 0 || expected !== recordRevision(record))) throw new WorkspaceConflict();
}
function withAssignee(record, members) {
  if (record.type !== 'task') return record;
  const member = record.assigneeId && members.find(m => m.id === record.assigneeId);
  return member ? { ...record, assignee: member.name } : record;
}
// A module's design as it is used: with the server's own corrections (spec-tidy.js).
const tidyModule = r => { if (r?.type !== 'made_module' || !r.spec) return r; const spec = tidySpec(r.spec); return spec === r.spec ? r : { ...r, spec }; };
export async function wsList(id) {
  // Read the legacy unit before records: a simultaneous deletion followed by a
  // default change must not relabel a record from the earlier snapshot.
  const profile = await wsProfile(id), rows = await wsRawList(id), members = rows.filter(r => r.type === 'member');
  return rows.map(tidyModule).map(r => withAssignee(hasMonetaryAmount(r) && !r.currency ? { ...r, currency: profile?.currency || 'AED', currencyBasis: 'Workspace currency of legacy record; no conversion performed' } : r, members));
}
export async function wsGet(id, type, rid) {
  const profile = MONEY_FIELDS[type] ? await wsProfile(id) : null;
  let record = tidyModule(await wsRawGet(id, type, rid));
  if (record && hasMonetaryAmount(record) && !record.currency) record = { ...record, currency: profile?.currency || 'AED', currencyBasis: 'Workspace currency of legacy record; no conversion performed' };
  return record?.type === 'task' ? withAssignee(record, (await wsRawList(id)).filter(r => r.type === 'member')) : record;
}
/* Raw put is for fixtures and explicit seeding only. User edits use the revisioned helpers. */
export async function wsPut(id, rec) { await kv.put({ pk: `S#${id}`, sk: `W#R#${rec.type}#${rec.id}`, ...rec }); return rec; }
export const wsDel = (id, type, rid) => kv.del(`S#${id}`, `W#R#${type}#${rid}`);
export const wsNewId = () => seq().slice(-10) + crypto.randomBytes(3).toString('hex');
export async function wsPutIfMissing(id, rec) {
  try { await tenantTransact(id, [{ pk: `S#${id}`, sk: `W#R#${rec.type}#${rec.id}`, set: { revision: 1, ...rec }, cond: [{ attr: 'id', ne: rec.id }] }]); }
  catch (err) { if (!(err instanceof ConditionFailed)) throw err; }
  return wsRawGet(id, rec.type, rec.id);
}
export const wsSetupDraft = async id => { const row = await kv.get(`S#${id}`, 'W#SETUP', { consistent: true }); return row && strip(row); };
export const wsSaveSetupDraft = async (id, data) => { await tenantTransact(id, [{ pk: `S#${id}`, sk: 'W#SETUP', set: { ...data, updated_at: now() } }]); return wsSetupDraft(id); };

/* Original owner notes and atomic record-change receipts. The session partition is
   the authority boundary; complete session deletion also removes this memory. */
export const wsMemoryList = async (id, limit = null) => (await kv.query(`S#${id}`, { begins: 'W#MEM#E#', desc: true, ...(limit && { limit }), consistent: true })).map(strip);
export async function wsCaptureMemory(id, text, operationId) {
  if (typeof text !== 'string' || !text.trim() || text.trim().length > 4000) throw new WorkspaceConflict('Share an update of 1 to 4,000 characters.');
  if (typeof operationId !== 'string' || !/^[a-zA-Z0-9_-]{8,100}$/.test(operationId)) throw new WorkspaceConflict('This update needs a valid request identifier. Reload and try again.');
  const content = text.trim(), fingerprint = sha256(content), memoryId = `note-${sha256(operationId).slice(0, 32)}`, sk = `W#MEM#E#${memoryId}`;
  const existing = await kv.get(`S#${id}`, sk, { consistent: true });
  if (existing) {
    if (existing.fingerprint !== fingerprint) throw new WorkspaceConflict('This request was already used for another update. Start a new update.');
    return { item: strip(existing), existing: true };
  }
  const item = { id: memoryId, kind: 'note', title: 'Business update', text: content, capturedAt: now(), occurredAt: null, source: 'owner', truthStatus: 'owner_reported', fingerprint };
  try {
    await tenantTransact(id, [
      { pk: `S#${id}`, sk, set: item, cond: [{ attr: 'id', ne: memoryId }] },
      { pk: `S#${id}`, sk: 'W#MEM#COUNT', add: { notes: 1 }, cond: [{ attr: 'notes', missingOrLt: 2000 }] },
    ]);
    return { item, existing: false };
  } catch (err) {
    if (!(err instanceof ConditionFailed)) throw err;
    const saved = await kv.get(`S#${id}`, sk, { consistent: true });
    if (saved?.fingerprint === fingerprint) return { item: strip(saved), existing: true };
    if (saved) throw new WorkspaceConflict('This request was already used for another update. Start a new update.');
    throw new WorkspaceConflict('Your memory has reached its 2,000-note limit. Export your memory or contact us for help.');
  }
}

function projectAction(action, task, members = []) {
  const resolved = withAssignee(task, members);
  return { ...action, taskId: task.id, taskRevision: recordRevision(task), title: task.title, status: task.status === 'done' ? 'done' : task.status === 'todo' ? 'pending' : 'in_progress', taskStatus: task.status, ownerRole: resolved.assignee || '', assigneeId: task.assigneeId || null, dueDate: task.due || null, notes: task.notes || '' };
}

/* One-time, lossless association of old random seed IDs with stable plan action IDs.
   An edited workspace record wins over the old pilot snapshot. Conflicting pilot values
   stay on the record for export/review. Unmatched extra records are never discarded. */
export async function migratePilotTasks(id) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const pilot = await rawPilot(id);
    if (!pilot || pilot.taskModelVersion === 1) return pilot;
    const rows = await wsRawList(id), members = rows.filter(r => r.type === 'member');
    const legacy = rows.filter(r => r.type === 'task' && r.source === 'plan').sort((a, b) => String(a.created_at || '').localeCompare(String(b.created_at || '')) || a.id.localeCompare(b.id));
    const edited = record => !record.created_at || record.created_at !== record.updated_at || recordRevision(record) > 1;
    const used = new Set(), operations = [];
    const actions = pilot.actions.map((action, index) => {
      let record = legacy.find(r => !used.has(r.id) && (r.planActionId === action.id || r.id === action.taskId));
      record ||= legacy.filter(r => !used.has(r.id) && r.title === action.title.slice(0, 300)).sort((a, b) => Number(edited(b)) - Number(edited(a)) || String(b.updated_at || '').localeCompare(String(a.updated_at || '')) || a.id.localeCompare(b.id))[0];
      if (!record && legacy.length === pilot.actions.length && legacy[index] && !used.has(legacy[index].id)) record = legacy[index];
      if (record) used.add(record.id);
      const wasEdited = record && edited(record);
      const assigned = members.filter(m => m.name === action.ownerRole || m.role === action.ownerRole);
      const fromPilot = { title: action.title.slice(0, 300), assignee: action.ownerRole || null, assigneeId: assigned.length === 1 ? assigned[0].id : null, due: action.dueDate || null, status: action.status === 'done' ? 'done' : action.status === 'in_progress' ? 'doing' : 'todo', notes: action.notes || '' };
      const next = { type: 'task', id: record?.id || `plan-${action.id}`, project: null, priority: 'high', source: 'plan', created_at: record?.created_at || now(), ...fromPilot, ...(record || {}), ...(!wasEdited && fromPilot), planActionId: action.id, revision: recordRevision(record) + 1, updated_at: now() };
      if (['status', 'ownerRole', 'dueDate', 'notes', 'title'].some(k => projectAction(action, next, members)[k] !== action[k])) next.migrationPreviousPilotAction = { ...action };
      operations.push(recordOperation(id, next, record));
      return projectAction(action, next, members);
    });
    const migrated = { ...pilot, actions, taskModelVersion: 1, unlinkedLegacyTaskIds: legacy.filter(r => !used.has(r.id)).map(r => r.id), revision: pilot.revision + 1, updatedAt: now() };
    operations.push(pilotOperation(id, migrated, pilot.revision));
    try { await tenantTransact(id, operations); return migrated; }
    catch (err) { if (!(err instanceof ConditionFailed)) throw err; }
  }
  throw new WorkspaceConflict('The plan is being updated in another window. Reload to finish linking its tasks.');
}

/* Builds the same transaction for ordinary record edits and assistant suggestions. */
async function workspaceMutation(id, { type, rid, data = {}, revision, create = false, remove = false }) {
  const pilot = await getPilot(id);
  const previous = await wsRawGet(id, type, rid);
  if (create && previous) throw new WorkspaceConflict('That record already exists. Reload the workspace.');
  if (!create) assertRecordRevision(previous, revision);
  const record = remove ? null : { ...(previous || {}), ...data, type, id: rid, revision: recordRevision(previous) + 1, created_at: previous?.created_at || now(), updated_at: now() };
  const operations = [remove ? { pk: `S#${id}`, sk: `W#R#${type}#${rid}`, delete: true, cond: revisionCondition(previous) } : recordOperation(id, record, previous)];
  if (record && hasMonetaryAmount(record)) {
    const profile = await wsProfile(id);
    // A new record may be saved in the workspace currency or, when one is set, the purchase currency.
    const chosen = !previous && data.currency && [profile?.currency || 'AED', profile?.purchaseCurrency].includes(data.currency) ? data.currency : null;
    const currency = previous?.currency || chosen || profile?.currency || 'AED';
    if (data.currency && data.currency !== currency) throw new WorkspaceConflict('A recorded amount’s original currency cannot be changed. No conversion was performed.');
    record.currency = currency;
    // Shares a revision lock with profile currency updates, including the first amount.
    operations.push({ pk: `S#${id}`, sk: 'W#PROFILE', set: { currency_revision: currencyRevision(profile) + 1 }, cond: currencyCondition(profile) });
  }
  if (record?.project && (create || data.project !== undefined)) {
    const project = await wsRawGet(id, 'project', record.project);
    if (!project || project.deleting) throw new WorkspaceConflict('That project is being deleted. Choose another project.');
    operations.push({ pk: `S#${id}`, sk: `W#R#project#${project.id}`, set: { id: project.id }, cond: [{ exists: true }, { attr: 'deleting', ne: true }] });
  }
  if (record?.assigneeId && (create || data.assigneeId !== undefined)) {
    const member = await wsRawGet(id, 'member', record.assigneeId);
    if (!member || member.deleting) throw new WorkspaceConflict('That team member is being removed. Choose another person.');
    record.assignee = member.name;
    operations.push({ pk: `S#${id}`, sk: `W#R#member#${member.id}`, set: { id: member.id }, cond: [{ exists: true }, { attr: 'deleting', ne: true }] });
  }
  const action = pilot?.taskModelVersion === 1 && type === 'task' && pilot.actions.find(a => a.taskId === rid);
  if (action) {
    const members = (await wsRawList(id)).filter(r => r.type === 'member');
    const next = { ...pilot, actions: remove ? pilot.actions.filter(a => a.id !== action.id) : pilot.actions.map(a => a.id === action.id ? projectAction(a, record, members) : a), revision: pilot.revision + 1, updatedAt: now() };
    operations.push(pilotOperation(id, next, pilot.revision));
  } else if (type === 'member' && previous && record && previous.name !== record.name && pilot?.taskModelVersion === 1) {
    const rows = await wsRawList(id), members = rows.filter(r => r.type === 'member').map(m => m.id === rid ? record : m);
    const next = { ...pilot, actions: pilot.actions.map(a => {
      const task = rows.find(r => r.type === 'task' && r.id === a.taskId);
      return task?.assigneeId === rid ? projectAction(a, task, members) : a;
    }), revision: pilot.revision + 1, updatedAt: now() };
    operations.push(pilotOperation(id, next, pilot.revision));
  }
  const capturedAt = now(), memoryId = `change-${seq()}-${crypto.randomBytes(3).toString('hex')}`;
  const label = (record || previous)?.title || (record || previous)?.name || (record || previous)?.number || (record || previous)?.customer || (record || previous)?.supplier || type;
  const fields = remove ? [] : Object.keys(data).filter(k => !['id', 'type', 'currency', 'revision'].includes(k));
  const recordRefs = [...new Map([previous, record].filter(Boolean).flatMap(row => [
    row.project && { type: 'project', id: row.project }, row.assigneeId && { type: 'member', id: row.assigneeId },
    row.decisionId && { type: 'decision', id: row.decisionId }, row.subject_type && row.subject_id && { type: row.subject_type, id: row.subject_id },
  ].filter(Boolean)).map(ref => [`${ref.type}:${ref.id}`, ref])).values()];
  operations.push({ pk: `S#${id}`, sk: `W#MEM#E#${memoryId}`, set: { id: memoryId, kind: 'record_change', title: `${remove ? 'Removed' : create ? 'Added' : 'Updated'} ${type.replaceAll('_', ' ')}`, text: String(label).slice(0, 300), capturedAt, occurredAt: null, source: 'workspace', truthStatus: 'recorded_action', recordType: type, recordId: rid, ...((record?.ai_private === true || previous?.ai_private === true) && { ai_private: true }), recordRefs, revision: record?.revision || recordRevision(previous), changes: Object.fromEntries(fields.map(k => [k, { before: previous?.[k] ?? null, after: record?.[k] ?? null }])) }, cond: [{ attr: 'id', ne: memoryId }] });
  operations.push(tenantOperation(id));
  return { record, operations };
}
export async function wsCreate(id, data, { guard, also } = {}) {
  const mutation = await workspaceMutation(id, { type: data.type, rid: data.id || wsNewId(), data, create: true });
  const operations = await together(id, mutation, also, guard);
  try { await kv.transact(operations); return mutation.record; }
  catch (err) { if (movedMeanwhile(err, operations)) throw new StockMoved(); if (err instanceof ConditionFailed) throw new WorkspaceConflict(); throw err; }
}
export async function wsUpdate(id, type, rid, data, revision, { guard } = {}) {
  const mutation = await workspaceMutation(id, { type, rid, data, revision });
  const operations = withGuard(id, mutation.operations, guard);
  try { await kv.transact(operations); return mutation.record; }
  catch (err) { if (movedMeanwhile(err, operations)) throw new StockMoved(); if (err instanceof ConditionFailed) throw new WorkspaceConflict(); throw err; }
}
export async function wsDelete(id, type, rid, revision, { guard } = {}) {
  if (type === 'project' || type === 'member') {
    let current = await wsRawGet(id, type, rid);
    assertRecordRevision(current, revision);
    if (!current.deleting) current = await wsUpdate(id, type, rid, { deleting: true }, revision);
    const linked = (await wsRawList(id)).filter(r => type === 'project' ? r.project === rid : r.type === 'task' && r.assigneeId === rid);
    if (type === 'member' && linked.length) {
      await wsUpdate(id, type, rid, { deleting: false }, current.revision);
      throw new WorkspaceConflict('Reassign this person’s tasks before deleting the team member. Reload to see the latest assignments.');
    }
    for (const related of linked) {
      let updated = false;
      for (let attempt = 0; attempt < 5 && !updated; attempt++) {
        const latest = await wsRawGet(id, related.type, related.id);
        if (!latest || latest.project !== rid) break;
        try { await wsUpdate(id, latest.type, latest.id, { project: null }, recordRevision(latest)); updated = true; }
        catch (err) { if (!(err instanceof WorkspaceConflict)) throw err; }
      }
      if (!updated && (await wsRawGet(id, related.type, related.id))?.project === rid) throw new WorkspaceConflict('A linked record is being edited. Reload and retry deleting the project.');
    }
    revision = current.revision;
  }
  const mutation = await workspaceMutation(id, { type, rid, revision, remove: true }), operations = withGuard(id, mutation.operations, guard);
  try { await kv.transact(operations); }
  catch (err) { if (movedMeanwhile(err, operations)) throw new StockMoved(); if (err instanceof ConditionFailed) throw new WorkspaceConflict(); throw err; }
}

export const getAssistantMessage = async (id, key) => { const row = await kv.get(`S#${id}`, key, { consistent: true }); return row && { ...strip(row), key }; };
export async function applyAssistantAction(id, key, index, { type, id: rid, data, revision, guard, also }) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const message = await getAssistantMessage(id, key), proposed = message?.actions?.[index];
    if (!proposed) throw new WorkspaceConflict('That suggestion no longer exists. Reload the assistant.');
    if (proposed.state === 'done') return { record: proposed.result || null, existing: true };
    if (proposed.state !== 'new') throw new WorkspaceConflict('That suggestion has already been dismissed.');
    const target = rid || `ai-${sha256(`${key}:${index}`).slice(0, 24)}`;
    let mutation;
    try { mutation = await workspaceMutation(id, { type, rid: target, data, revision, create: !rid }); mutation.operations = await together(id, mutation, also, guard); }
    catch (err) {
      const latest = (await getAssistantMessage(id, key))?.actions?.[index];
      if (latest?.state === 'done') return { record: latest.result || null, existing: true };
      throw err;
    }
    const actions = message.actions.map((a, i) => i === index ? { ...a, state: 'done', result: mutation.record } : a);
    mutation.operations.push({ pk: `S#${id}`, sk: key, set: { actions, actionRevision: (message.actionRevision || 0) + 1 }, cond: [{ exists: true }, ...(message.actionRevision ? [{ attr: 'actionRevision', eq: message.actionRevision }] : [{ attr: 'actionRevision', missingOrLte: 0 }])] });
    try { await kv.transact(mutation.operations); return { record: mutation.record, existing: false }; }
    catch (err) { if (movedMeanwhile(err, mutation.operations)) throw new StockMoved(); if (!(err instanceof ConditionFailed)) throw err; }
  }
  throw new WorkspaceConflict('That suggestion or record changed. Reload before trying again.');
}
export async function dismissAssistantAction(id, key, index) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const message = await getAssistantMessage(id, key), proposed = message?.actions?.[index];
    if (!proposed) throw new WorkspaceConflict('That suggestion no longer exists.');
    if (proposed.state === 'done') throw new WorkspaceConflict('That suggestion is already saved. Reload to see the record.');
    if (proposed.state === 'dismissed') return { action: proposed, existing: true };
    const actions = message.actions.map((a, i) => i === index ? { ...a, state: 'dismissed' } : a);
    try { await kv.update(`S#${id}`, key, { set: { actions, actionRevision: (message.actionRevision || 0) + 1 } }, [{ exists: true }, ...(message.actionRevision ? [{ attr: 'actionRevision', eq: message.actionRevision }] : [{ attr: 'actionRevision', missingOrLte: 0 }])]); return { action: actions[index], existing: false }; }
    catch (err) { if (!(err instanceof ConditionFailed)) throw err; }
  }
  throw new WorkspaceConflict();
}

/* ---------- data import requests from workspace owners ---------- */
export async function createImportRequest(r) {
  const id = seq() + crypto.randomBytes(2).toString('hex');
  await kv.put({ pk: 'IMPORT', sk: id, id, ...r, status: 'new', created_at: now() });
  return id;
}
export const listImportRequests = async (limit = 200) => (await kv.query('IMPORT', { desc: true, limit })).map(strip);
export const updateImportRequest = (id, set) => kv.update('IMPORT', String(id), { set: { ...set, updated_at: now() } }, [{ exists: true }]);

/* ---------- usage events (anonymous, our own log, kept 90 days) ----------
   EV#<yyyy-mm-dd> / <time><rand>   one website or app event: page, label, section, number, visit id */
export async function logEvents(visit, device, events) {
  const d = day();
  await Promise.all(events.map(e => kv.put({ pk: `EV#${d}`, sk: seq() + crypto.randomBytes(2).toString('hex'), v: visit, d: device, ...e, ttl: ttlIn(90 * 86400) })));
}
export async function listEvents(days) {
  const out = [];
  for (let i = 0; i < days; i++) {
    const dd = day(new Date(Date.now() - i * 864e5));
    for (const it of await kv.query(`EV#${dd}`)) out.push({ ...strip(it), day: dd });
  }
  return out;
}

/* ---------- teammates: app access for people in the owner's team (pilot module, team.js) ----------
   A teammate is a member record the owner invited. Everything lives under the owner's S#<id>, so the
   owner's export and delete cover it; TEAM_INVITE/<code> only points a code at its workspace.
   gen goes up on every join and every revoke, so older teammate cookies stop working. */
const memberLock = (id, memberId) => ({ pk: `S#${id}`, sk: `W#R#member#${memberId}`, set: { id: memberId }, cond: [{ exists: true }, { attr: 'deleting', ne: true }] });
export async function teamAccess(id, memberId) { const it = await kv.get(`S#${id}`, `T#ACCESS#${memberId}`, { consistent: true }); return it && strip(it); }
export async function teamAccessList(id) { return (await kv.query(`S#${id}`, { begins: 'T#ACCESS#', consistent: true })).map(strip); }
export async function teamInvites(id) { return (await kv.query(`S#${id}`, { begins: 'T#INVITE#', consistent: true })).map(strip); }
export async function teamInviteByCode(code) { const it = await kv.get('TEAM_INVITE', code, { consistent: true }); return it && strip(it); }
export async function teamInviteRow(id, code) { const it = await kv.get(`S#${id}`, `T#INVITE#${code}`, { consistent: true }); return it && strip(it); }

async function dropUnusedInvites(id, memberId) {
  for (const inv of await teamInvites(id)) {
    if (inv.member_id !== memberId || inv.used_at) continue;
    await kv.del('TEAM_INVITE', inv.code, [{ attr: 'session_id', eq: id }]).catch(e => { if (!(e instanceof ConditionFailed)) throw e; });
    await kv.del(`S#${id}`, `T#INVITE#${inv.code}`);
  }
}

/* A new single-use code for one team member. An earlier unused code for the same person stops working. */
export async function createTeamInvite(id, memberId, ttlMs) {
  await dropUnusedInvites(id, memberId);
  const access = await teamAccess(id, memberId);
  for (let attempt = 0; attempt < 6; attempt++) {
    const code = inviteCode(), t = now(), expiresAt = new Date(Date.now() + ttlMs).toISOString();
    try {
      await tenantTransact(id, [
        { pk: 'TEAM_INVITE', sk: code, set: { session_id: id, member_id: memberId, expires_at: expiresAt }, cond: [{ attr: 'session_id', missingOrLte: '' }] },
        { pk: `S#${id}`, sk: `T#INVITE#${code}`, set: { code, member_id: memberId, expires_at: expiresAt, created_at: t } },
        { pk: `S#${id}`, sk: `T#ACCESS#${memberId}`, set: access?.status === 'joined' ? { invite_code: code } : { member_id: memberId, status: 'invited', invite_code: code, gen: access?.gen || 0, invited_at: t } },
        memberLock(id, memberId),
      ]);
      return { code, expiresAt };
    } catch (err) {
      if (!(err instanceof ConditionFailed)) throw err;
      if (err.index === 3) throw new WorkspaceConflict('That person was removed from your team. Reload and try again.');
    }
  }
  throw new WorkspaceConflict('We could not create an invitation code. Please try again.');
}

/* Uses the code once and signs the person in. Returns the new generation for their cookie, or null if the code was already used. */
export async function joinTeam(id, memberId, code) {
  const access = await teamAccess(id, memberId), gen = (access?.gen || 0) + 1, t = now();
  try {
    await tenantTransact(id, [
      { pk: `S#${id}`, sk: `T#INVITE#${code}`, set: { used_at: t }, cond: [{ exists: true }, { attr: 'used_at', missingOrLte: '' }] },
      { pk: 'TEAM_INVITE', sk: code, set: { used_at: t }, cond: [{ exists: true }, { attr: 'used_at', missingOrLte: '' }] },
      { pk: `S#${id}`, sk: `T#ACCESS#${memberId}`, set: { member_id: memberId, status: 'joined', gen, joined_at: t, consent_at: t, last_seen_at: t }, remove: ['invite_code'] },
      memberLock(id, memberId),
    ]);
    return gen;
  } catch (err) {
    if (!(err instanceof ConditionFailed)) throw err;
    if (err.index === 3) throw new WorkspaceConflict('This invitation is no longer valid. Ask your manager for a new one.');
    return null;
  }
}

/* Ends a teammate's app access (the owner revokes it, or the teammate leaves). Their notes stay with the business. */
export async function endTeamAccess(id, memberId) {
  await dropUnusedInvites(id, memberId);
  await kv.del(`S#${id}`, `T#ACCESS#${memberId}`);
}
/* Staff role and sign-in on a teammate's access row (staff.js). Fails quietly if access was removed. */
export async function setTeamAccessFields(id, memberId, set, remove = []) {
  try { return strip(await kv.update(`S#${id}`, `T#ACCESS#${memberId}`, { set, ...(remove.length && { remove }) }, [{ exists: true }])); }
  catch (e) { if (e instanceof ConditionFailed) return null; throw e; }
}
export const touchTeamAccess = (id, memberId) => kv.update(`S#${id}`, `T#ACCESS#${memberId}`, { set: { last_seen_at: now() } }, [{ exists: true }]).catch(() => {});

export async function addTeamNote(id, note) {
  const sk = `T#NOTE#${seq()}`, row = { ...note, id: sk.slice(7), status: 'sent', created_at: now() };
  await tenantTransact(id, [{ pk: `S#${id}`, sk, set: row, cond: [{ attr: 'pk', missingOrLte: '' }] }]);
  return row;
}
export async function teamNotes(id, { memberId, limit = 50 } = {}) {
  const rows = (await kv.query(`S#${id}`, { begins: 'T#NOTE#', desc: true, consistent: true })).map(strip);
  return (memberId ? rows.filter(n => n.member_id === memberId) : rows).slice(0, limit);
}
export async function teamNote(id, noteId) { const it = await kv.get(`S#${id}`, `T#NOTE#${noteId}`, { consistent: true }); return it && strip(it); }
export const updateTeamNote = (id, noteId, set) => kv.update(`S#${id}`, `T#NOTE#${noteId}`, { set }, [{ exists: true }]).catch(e => { if (!(e instanceof ConditionFailed)) throw e; });

/* ---------- delivery (13 Dec 2026): original files, the incident queue, owner notices ----------
   Files sit outside the workspace records (W#FILE#) so the workspace list stays small; deleting the
   business deletes them with everything else under S#<id>. Incidents are also indexed under INCIDENT
   so the admin can see every open one without reading each workspace. */
export async function wsFilePut(id, file) {
  const row = { pk: `S#${id}`, sk: `W#FILE#${file.id}`, ...file, created_at: file.created_at || now() };
  await kv.put(row); return strip(row);
}
/* A larger file (a document field) is kept in parts of at most 300 KB beside its W#FILE# entry, so each item stays small. */
export async function wsFilePartPut(id, fid, i, data) { await kv.put({ pk: `S#${id}`, sk: `W#FPART#${fid}#${String(i).padStart(3, '0')}`, data }); }
export async function wsFileParts(id, fid, n) {
  let out = '';
  for (let i = 0; i < n; i++) out += (await kv.get(`S#${id}`, `W#FPART#${fid}#${String(i).padStart(3, '0')}`, { consistent: true }))?.data || '';
  return out;
}
export async function wsFilePartsDrop(id, fid, n) { for (let i = 0; i < n; i++) await kv.del(`S#${id}`, `W#FPART#${fid}#${String(i).padStart(3, '0')}`); }
export const wsFileGet = async (id, fid) => { const it = await kv.get(`S#${id}`, `W#FILE#${fid}`, { consistent: true }); return it && strip(it); };
export const wsFileList = async id => (await kv.query(`S#${id}`, { begins: 'W#FILE#', consistent: true })).map(strip).map(({ text, data, ...meta }) => meta);
/* Only the owner's data files (f-…, since 13 Dec 2026), never the photos (img-…) or documents (doc-…) kept beside them:
   listing the files for an import read every photo's bytes only to drop them (Time House B15). */
export const wsDataFileList = async id => (await kv.query(`S#${id}`, { begins: 'W#FILE#f-', consistent: true })).map(strip).map(({ text, data, ...meta }) => meta);
export async function putIncident(id, inc) {
  await kv.put({ pk: 'INCIDENT', sk: `${inc.created_at}#${inc.id}`, session_id: id, ...inc });
  return inc;
}
export const listIncidents = async (limit = 200) => (await kv.query('INCIDENT', { desc: true, limit })).map(strip);
export async function updateIncident(key, set) { await kv.update('INCIDENT', key, { set: { ...set, updated_at: now() } }, [{ exists: true }]); return strip(await kv.get('INCIDENT', key, { consistent: true })); }
export const getIncident = async key => { const it = await kv.get('INCIDENT', key, { consistent: true }); return it && strip(it); };

/* ---------- connectors (SPEC 5h): Meta keys and customer messages, never in the workspace's records ----------
   The keys (X#KEY#<kind>) are read by the server only. Customer messages (X#MSG#) stay out of GET /api/ws, which
   teammates read too. CONNECTOR routes Meta's webhook (an account id) to its workspace. */
export async function connectorSecret(id, kind) { const it = await kv.get(`S#${id}`, `X#KEY#${kind}`, { consistent: true }); return it && strip(it); }
export const putConnectorSecret = (id, kind, data) => tenantTransact(id, [{ pk: `S#${id}`, sk: `X#KEY#${kind}`, set: { ...data, updated_at: now() } }]);
export const dropConnectorSecret = (id, kind) => kv.del(`S#${id}`, `X#KEY#${kind}`);
export const indexConnectorAccount = (kind, account, id) => kv.put({ pk: 'CONNECTOR', sk: `${kind}#${account}`, session_id: id, at: now() });
export const dropConnectorAccount = (kind, account) => kv.del('CONNECTOR', `${kind}#${account}`);
export const pilotForConnectorAccount = async (kind, account) => (await kv.get('CONNECTOR', `${kind}#${account}`, { consistent: true }))?.session_id || null;
/* A sign-in started on the web (Instagram): its one-time state, for 15 minutes. */
export const putConnectorState = (state, data) => kv.put({ pk: 'CONNECTOR_STATE', sk: state, ...data, expires: Date.now() + 15 * 60e3, ttl: ttlIn(15 * 60) });
export async function takeConnectorState(state) {
  const it = await kv.get('CONNECTOR_STATE', String(state), { consistent: true });
  if (!it) return null;
  await kv.del('CONNECTOR_STATE', String(state));
  return it.expires > Date.now() ? strip(it) : null;
}
/* A customer message, once per Meta message id (Meta sends again when it is unsure). Null when seen before. */
export async function addConnectorMessage(id, metaId, data) {
  try { await kv.put({ pk: `S#${id}`, sk: `X#SEEN#${sha256(String(metaId)).slice(0, 32)}`, at: now(), ttl: ttlIn(7 * 86400) }, { ifNotExists: true }); }
  catch (err) { if (err instanceof ConditionFailed) return null; throw err; }
  const key = `X#MSG#${seq()}`;
  await tenantTransact(id, [{ pk: `S#${id}`, sk: key, set: { ...data, key: key.slice(6), at: now() } }]);
  return { ...data, key: key.slice(6) };
}
export async function connectorMessage(id, key) { const it = await kv.get(`S#${id}`, `X#MSG#${key}`, { consistent: true }); return it && strip(it); }
export const updateConnectorMessage = (id, key, set) => kv.update(`S#${id}`, `X#MSG#${key}`, { set }, [{ exists: true }]);
export async function connectorMessages(id, limit = 50) { return (await kv.query(`S#${id}`, { begins: 'X#MSG#', desc: true, limit, consistent: true })).map(strip); }
