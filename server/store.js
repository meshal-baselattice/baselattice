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
   CALLS#<yyyy-mm> / <time>   all AI calls in a month (kept after a session is deleted)
   SPEND / D#<day> M#<month> ALL   running spend counters in US dollars
   SETTING / <key>            admin settings
   RL#<key> / <window>        rate-limit counters (expire through TTL) */

const kv = config.tableName ? await dynamoKV(config.tableName) : memoryKV();
export const storeKind = kv.kind;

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
export const listInvites = async () => (await kv.query('INVITE')).map(strip).sort((a, b) => (a.created_at < b.created_at ? 1 : -1)).slice(0, 200);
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
export const getSession = async id => { const it = await kv.get('SESSION', id); return it && strip(it); };
export const listSessions = async () => (await kv.query('SESSION')).map(strip).sort((a, b) => (a.updated_at < b.updated_at ? 1 : -1)).slice(0, 200);
/* Updates fields of a session that still exists. extraCond lets a caller require a state. */
export async function updateSession(id, set, extraCond = [], remove = []) {
  try { return strip(await kv.update('SESSION', id, { set: { ...set, updated_at: now() }, remove }, [{ exists: true }, ...extraCond])); }
  catch (e) { if (e instanceof ConditionFailed) return null; throw e; }
}
/* Messages, plan drafts and call records of one session, in order. */
export async function sessionData(id) {
  const items = await kv.query(`S#${id}`);
  return {
    messages: items.filter(i => i.sk.startsWith('M#')).map(({ role, content, section, sk }) => ({ key: sk, role, content, section: section ?? null })),
    frameworks: items.filter(i => i.sk.startsWith('F#')).map(strip),
    calls: items.filter(i => i.sk.startsWith('C#')).map(strip),
  };
}
export async function addMessage(id, role, content, section = null) {
  const sk = `M#${seq()}`;
  await kv.put({ pk: `S#${id}`, sk, role, content, section, created_at: now() });
  return sk;
}
export const deleteMessage = (id, key) => kv.del(`S#${id}`, key);
export async function addFramework(id, version, json) {
  await kv.put({ pk: `S#${id}`, sk: `F#${String(version).padStart(4, '0')}`, version, json, created_at: now() }, { ifNotExists: true });
  await kv.update('SESSION', id, { add: { versions: 1 } }, [{ exists: true }]).catch(() => {});
}
export const updateFramework = (id, version, set) => kv.update(`S#${id}`, `F#${String(version).padStart(4, '0')}`, { set }, [{ exists: true }]);
export async function deleteSession(id) {
  const pilot = await getPilot(id);
  if (pilot?.ownerEmail) await kv.del('PILOT_EMAIL', sha256(pilot.ownerEmail.toLowerCase()), [{ attr: 'session_id', eq: id }]).catch(e => { if (!(e instanceof ConditionFailed)) throw e; });
  const login = await getPilotLogin(id);
  if (login?.slug) await kv.del('PILOT_SLUG', login.slug, [{ attr: 'session_id', eq: id }]).catch(e => { if (!(e instanceof ConditionFailed)) throw e; });
  for (const it of await kv.query(`S#${id}`)) await kv.del(it.pk, it.sk);
  await kv.del('SESSION', id);
}

/* ---------- owner pilot: approved plan, real project progress and short-lived access ---------- */
export async function getPilot(id) {
  const it = await kv.get(`S#${id}`, 'P#STATE', { consistent: true });
  return it ? JSON.parse(it.json) : null;
}
export async function createPilot(id, pilot) {
  try {
    await kv.put({ pk: `S#${id}`, sk: 'P#STATE', revision: pilot.revision, json: JSON.stringify(pilot) }, { ifNotExists: true });
    return { pilot, created: true };
  } catch (e) {
    if (!(e instanceof ConditionFailed)) throw e;
    return { pilot: await getPilot(id), created: false };
  }
}
export async function updatePilot(id, pilot, expectedRevision) {
  try {
    await kv.update(`S#${id}`, 'P#STATE', { set: { revision: pilot.revision, json: JSON.stringify(pilot) } }, [{ exists: true }, { attr: 'revision', eq: expectedRevision }]);
    return pilot;
  } catch (e) { if (e instanceof ConditionFailed) return null; throw e; }
}
export const getPilotAccess = async id => { const it = await kv.get(`S#${id}`, 'P#ACCESS', { consistent: true }); return it && strip(it); };
export const putPilotAccess = (id, hash, expiresAt) => kv.put({ pk: `S#${id}`, sk: 'P#ACCESS', hash, expiresAt, used: false, ttl: Math.ceil(expiresAt / 1000) });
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
  await kv.update('PILOT_EMAIL', sha256(pilot.ownerEmail.toLowerCase()), { set: { session_id: pilot.id, order } }, [{ attr: 'order', missingOrLte: order }]).catch(e => { if (!(e instanceof ConditionFailed)) throw e; });
}
export async function pilotForEmail(email) {
  const it = await kv.get('PILOT_EMAIL', sha256(email.toLowerCase()), { consistent: true });
  return it?.session_id && await getSession(it.session_id) ? getPilot(it.session_id) : null;
}
/* Pilot sign-in: a readable address and an optional owner-chosen password (hash only). */
export const getPilotLogin = async id => { const it = await kv.get(`S#${id}`, 'P#LOGIN', { consistent: true }); return it && strip(it); };
export async function claimPilotSlug(slug, id) {
  try { await kv.put({ pk: 'PILOT_SLUG', sk: slug, session_id: id, created_at: now() }, { ifNotExists: true }); }
  catch (e) { if (!(e instanceof ConditionFailed)) throw e; const it = await kv.get('PILOT_SLUG', slug, { consistent: true }); return it?.session_id === id; }
  await kv.update(`S#${id}`, 'P#LOGIN', { set: { slug } }, []);
  return true;
}
export const pilotIdForSlug = async slug => (await kv.get('PILOT_SLUG', slug, { consistent: true }))?.session_id || null;
export const updatePilotLogin = (id, set, remove = []) => kv.update(`S#${id}`, 'P#LOGIN', { set, remove }, []);

/* Pilot assistant: message credits, the chat thread and workspace alerts. All under S#<id>, so
   exporting or deleting an onboarding covers them. */
export async function assistantCredits(id) { const it = await kv.get(`S#${id}`, 'A#CREDITS', { consistent: true }); return it ? strip(it) : null; }
export async function ensureAssistantCredits(id, n) {
  try { await kv.put({ pk: `S#${id}`, sk: 'A#CREDITS', left: n, granted: n, used: 0, created_at: now() }, { ifNotExists: true }); }
  catch (e) { if (!(e instanceof ConditionFailed)) throw e; }
  return assistantCredits(id);
}
export async function takeAssistantCredit(id) {
  try { return strip(await kv.update(`S#${id}`, 'A#CREDITS', { add: { left: -1, used: 1 } }, [{ exists: true }, { attr: 'left', gt: 0 }])); }
  catch (e) { if (e instanceof ConditionFailed) return null; throw e; }
}
export const refundAssistantCredit = id => kv.update(`S#${id}`, 'A#CREDITS', { add: { left: 1, used: -1 } }, [{ exists: true }]).catch(() => {});
export async function grantAssistantCredits(id, n, base) {
  await ensureAssistantCredits(id, base);
  return strip(await kv.update(`S#${id}`, 'A#CREDITS', { add: { left: n, granted: n }, remove: ['requested_at'] }, [{ exists: true }]));
}
export const requestAssistantCredits = id => kv.update(`S#${id}`, 'A#CREDITS', { set: { requested_at: now() } }, [{ exists: true }]);
export async function assistantMessages(id, limit = 60) {
  const items = await kv.query(`S#${id}`, { begins: 'A#M#', desc: true, limit });
  return items.reverse().map(({ pk, ...rest }) => ({ ...rest, key: rest.sk }));
}
export async function addAssistantMessage(id, m) { const sk = `A#M#${seq()}`; await kv.put({ pk: `S#${id}`, sk, ...m, created_at: now() }); return sk; }
export async function markAssistantAction(id, key, index, state) {
  const it = await kv.get(`S#${id}`, key, { consistent: true });
  if (!it || !Array.isArray(it.actions) || !it.actions[index]) return false;
  it.actions[index] = { ...it.actions[index], state };
  await kv.put(it);
  return true;
}
export async function getAlerts(id) { const it = await kv.get(`S#${id}`, 'A#ALERTS', { consistent: true }); return it ? strip(it) : null; }
export const putAlerts = (id, data) => kv.put({ pk: `S#${id}`, sk: 'A#ALERTS', ...data });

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
export async function reserveSpend({ worst, sessionId, limits }) {
  const r = { worst, day: `D#${day()}`, month: `M#${month()}`, sessionId };
  const list = [
    { pk: 'SPEND', sk: r.month, add: { usd: worst }, cond: [{ attr: 'usd', missingOrLte: limits.monthlyUsd - worst }] },
    { pk: 'SPEND', sk: r.day, add: { usd: worst }, cond: [{ attr: 'usd', missingOrLte: limits.dailyUsd - worst }] },
  ];
  if (sessionId) list.push({ pk: 'SESSION', sk: sessionId, add: { spent_usd: worst }, cond: [{ exists: true }, { attr: 'spent_usd', missingOrLte: limits.sessionUsd - worst }] });
  try { await kv.transact(list); }
  catch (e) {
    if (!(e instanceof ConditionFailed)) throw e;
    if (e.index === 0) throw new LimitError('monthly', 'Monthly AI budget reached.');
    if (e.index === 1) throw new LimitError('daily', 'Daily AI budget reached.');
    throw new LimitError('onboarding', 'This onboarding has reached its AI budget.');
  }
  return r;
}

/* After a call: record it and swap the reserved worst case for the real cost. */
export async function logCall(row, reservation) {
  const t = now();
  const item = { ...row, created_at: t };
  const sk = `${t}#${crypto.randomBytes(3).toString('hex')}`;
  await kv.put({ pk: `CALLS#${t.slice(0, 7)}`, sk, ...item });
  const fix = row.cost_usd - (reservation?.worst || 0);
  const counts = { calls: 1, ...(row.mock && { mock_calls: 1 }) };
  const dayKey = reservation?.day || `D#${day()}`, monthKey = reservation?.month || `M#${month()}`;
  await Promise.all([
    kv.update('SPEND', dayKey, { add: { usd: fix, ...counts } }),
    kv.update('SPEND', monthKey, { add: { usd: fix, ...counts } }),
    kv.update('SPEND', 'ALL', { add: { usd: row.cost_usd, ...counts } }),
    row.session_id && kv.put({ pk: `S#${row.session_id}`, sk: `C#${sk}`, ...item }).then(() => kv.update('SESSION', row.session_id, {
      add: { spent_usd: fix, calls: 1, tin: row.input_tokens + row.cache_write_tokens + row.cache_read_tokens, tout: row.output_tokens },
    }, [{ exists: true }])).catch(() => {}),
  ]);
}

export async function spend() {
  const get = async sk => { const it = await kv.get('SPEND', sk); return { usd: Math.max(0, it?.usd || 0), calls: it?.calls || 0, mock: it?.mock_calls || 0 }; };
  const [today, m, all] = await Promise.all([get(`D#${day()}`), get(`M#${month()}`), get('ALL')]);
  return { today, month: m, all };
}
export const callsThisMonth = (limit) => kv.query(`CALLS#${month()}`, { desc: true, limit }).then(x => x.map(strip));

/* ---------- workspace: the owner's own records (tasks, projects, team, money, risks) ----------
   Kept under S#<id> so the onboarding export and delete cover them. W#PROFILE holds company
   details and the logo; W#R#<type>#<id> holds one record each. */
export const wsProfile = async id => { const it = await kv.get(`S#${id}`, 'W#PROFILE'); return it && strip(it); };
export const wsSaveProfile = (id, profile) => kv.put({ pk: `S#${id}`, sk: 'W#PROFILE', ...profile, updated_at: now() });
export const wsList = async id => (await kv.query(`S#${id}`, { begins: 'W#R#' })).map(strip);
export const wsGet = async (id, type, rid) => { const it = await kv.get(`S#${id}`, `W#R#${type}#${rid}`); return it && strip(it); };
export async function wsPut(id, rec) { await kv.put({ pk: `S#${id}`, sk: `W#R#${rec.type}#${rec.id}`, ...rec }); return rec; }
export const wsDel = (id, type, rid) => kv.del(`S#${id}`, `W#R#${type}#${rid}`);
export const wsNewId = () => seq().slice(-10) + crypto.randomBytes(3).toString('hex');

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
