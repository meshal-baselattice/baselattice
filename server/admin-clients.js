/* ADMIN module: the Clients space (requirements ADM-3) and live onboarding (ADM-4.1, ADM-4.2).
   A client is one onboarding (invite code → interview → plan → pilot workspace), keyed by its session id.
   What only the admin adds to a client (the AI comment and the contract that was sent) is kept in one
   setting, 'client_admin' = { <id>: { comment, contract } }; the contract PDF itself in setting chunks
   'client_file_<fileId>_<i>'. Both are removed when the client is deleted, and dropped on the next
   list load if the owner deleted their own data.
   Rodo behind the scenes, per client: 'client_admin'[id].background = { jobs, review, modules, updated_at }
   (booleans; missing = BACKGROUND_DEFAULTS, which keep today's behaviour). The pilot app reads it:
     jobs     the hourly checks without AI (overdue invoices, unpaid bills, late tasks);
     review   Rodo's AI review of the records (daily or weekly), still only if the owner opted in;
     modules  Rodo suggesting new modules by itself from what the business records.
   These are the admin's permission on top of the owner's own choice, never instead of it. */
import express from 'express';
import * as store from './store.js';
import { assistantCall, effectiveLimits, aiAllowance } from './ai.js';
import { ensurePilotLogin, loginView, pilotView } from './pilot.js';
import { journeyOf, requirementSummary, changeRequests, STAGE_LABELS } from './journey.js';
import { wrap, baseUrl } from './http.js';
import { onboardingToday } from './admin-costs.js';
import { accessNow, accessSetting, MAX_PLACES } from './access.js';

const FILE_MAX = 3e6, CHUNK = 300e3;
const LIVE_MINUTES = 10;
const text = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const month = () => new Date().toISOString().slice(0, 7);
const notesOf = s => { try { const n = JSON.parse(s.notes_json || '[]'); return Array.isArray(n) ? n : []; } catch { return []; } };
const mapOf = s => { try { return JSON.parse(s.map_json || '{}') || {}; } catch { return {}; } };

export const BACKGROUND_DEFAULTS = Object.freeze({ jobs: true, review: true, modules: false });
export const backgroundOf = saved => {
  const b = saved && typeof saved === 'object' ? saved : {};
  return Object.fromEntries(Object.entries(BACKGROUND_DEFAULTS).map(([k, v]) => [k, typeof b[k] === 'boolean' ? b[k] : v]));
};

const adminData = async () => { const d = await store.getSetting('client_admin', {}); return d && typeof d === 'object' ? d : {}; };
async function saveClient(id, patch) {
  const all = await adminData();
  all[id] = { ...(all[id] || {}), ...patch };
  if (patch.contract === null) delete all[id].contract;
  await store.setSetting('client_admin', all);
  return all[id];
}
async function dropFile(file) { if (file?.id) for (let i = 0; i < (file.parts || 0); i++) await store.setSetting(`client_file_${file.id}_${i}`, null); }
export async function forgetClient(id) {
  const all = await adminData();
  if (!all[id]) return;
  await dropFile(all[id].contract?.file);
  delete all[id];
  await store.setSetting('client_admin', all);
}

/* Where an onboarding is, in the order the admin watches it happen (ADM-4). */
const STEPS = [['started', 'Started'], ['chat', 'Chatting with BaseLattice'], ['notes', 'Notes taken'], ['plan', 'Plan made'], ['details', 'Details given'], ['pilot', 'Pilot created']];
function stepsOf(s, { hasLogin, hasPilot }) {
  const done = {
    started: true, chat: (s.turns || 0) > 0, notes: notesOf(s).length > 0,
    plan: ['framework', 'confirmed'].includes(s.status) || (s.versions || 0) > 0, details: hasLogin, pilot: hasPilot,
  };
  const reached = STEPS.filter(([k]) => done[k]).map(([k]) => k);
  return { steps: STEPS.map(([key, label]) => ({ key, label, done: !!done[key] })), stage: STEPS.find(([k]) => k === reached.at(-1))?.[1] || 'Started' };
}

async function monthCostBySession() {
  const per = {};
  for (const c of await store.callsThisMonth()) {
    if (c.mock || !c.cost_usd || !c.session_id) continue;
    const p = per[c.session_id] ||= { usd: 0, rodo_usd: 0, onboarding_usd: 0, rodo_calls: 0 };
    p.usd += c.cost_usd;
    if (c.invite_code) p.onboarding_usd += c.cost_usd; else { p.rodo_usd += c.cost_usd; p.rodo_calls++; }
  }
  return per;
}

async function clientRow(s, req, cost, notes) {
  const [pilot, login, records, credits, profile, data] = await Promise.all([store.getPilot(s.id), store.getPilotLogin(s.id).catch(() => null), store.wsList(s.id).catch(() => []), store.assistantCredits(s.id),
    store.wsProfile(s.id).catch(() => null), store.sessionData(s.id).catch(() => ({ frameworks: [] }))]);
  // The card on Home and Clients: the owner's logo, one line about the business (from the latest plan) and what they cost us.
  let line = '';
  try { const f = data.frameworks.at(-1); line = f ? String(JSON.parse(f.json).one_line || '') : ''; } catch { /* no plan text */ }
  const url = pilot ? loginView(await ensurePilotLogin(pilot), baseUrl(req)).url : null;
  const modules = records.filter(r => r.type === 'made_module' && !r.deleting);
  const c = cost[s.id] || { usd: 0 };
  const note = notes[s.id]?.comment;
  return {
    id: s.id, business: s.business_name || '', code: s.invite_code, status: s.status, created_at: s.created_at, updated_at: s.updated_at,
    email: pilot?.ownerEmail || login?.email || null, workspace_url: url, has_pilot: !!pilot,
    modules: modules.length, live_modules: modules.filter(m => m.status === 'ACTIVE').length,
    wanted: changeRequests(records).filter(r => !['live', 'declined'].includes(r.status)).length,
    month_usd: c.usd, total_usd: Math.max(0, s.spent_usd || 0) + Math.max(0, s.rodo_usd || 0),
    has_logo: typeof profile?.logo === 'string' && /^data:image\/(png|jpeg|webp);base64,/.test(profile.logo), description: line.slice(0, 200),
    credits: credits ? { left: Math.max(0, credits.left), granted: credits.granted, used: credits.used } : null,
    background: backgroundOf(notes[s.id]?.background),
    challenge: notes[s.id]?.challenge === true,
    comment: note ? { verdict: note.verdict, headline: note.headline, at: note.at } : null,
    contract: !!notes[s.id]?.contract,
    ...stepsOf(s, { hasLogin: !!login?.email, hasPilot: !!pilot }),
  };
}

/* Modules as the owner sees them: name, purpose, and each list with its fields (ADM-3.3). */
const moduleView = m => ({
  key: m.key, name: m.spec?.name || m.key, purpose: m.spec?.purpose || '', icon: m.spec?.icon || 'doc', status: m.status, level: m.decision?.level || null, version: m.version || 1,
  entities: (m.spec?.entities || []).map(e => ({ name: e.plural || e.name, intro: e.intro || '', document: !!e.document?.on, fields: (e.fields || []).map(f => ({ label: f.label, type: f.type, list: !!f.list, required: !!f.required })) })),
});

export async function clientDetail(id, req) {
  const s = await store.getSession(id);
  if (!s) return null;
  const [{ messages, frameworks }, pilot, login, records, profile, credits, rodoChat, notes, cost] = await Promise.all([
    store.sessionData(id), store.getPilot(id), store.getPilotLogin(id).catch(() => null), store.wsList(id).catch(() => []), store.wsProfile(id).catch(() => null),
    store.assistantCredits(id), store.assistantMessages(id, 200, { includeCleared: true }).catch(() => []), adminData(), monthCostBySession(),
  ]);
  const fw = frameworks.at(-1);
  const journey = journeyOf(profile);
  const loginInfo = pilot ? loginView(await ensurePilotLogin(pilot), baseUrl(req)) : null;
  const team = records.filter(r => r.type === 'member' && !r.deleting);
  const mine = notes[id] || {};
  return {
    id, business: s.business_name || '', code: s.invite_code, status: s.status, created_at: s.created_at, updated_at: s.updated_at,
    email: pilot?.ownerEmail || login?.email || null,
    ...stepsOf(s, { hasLogin: !!login?.email, hasPilot: !!pilot }),
    workspace: pilot ? {
      name: pilot.businessName, url: loginInfo?.url || null, status: pilot.status, created_at: pilot.createdAt, progress: pilotView(pilot).progress,
      project: pilot.project?.name || '', stage: journey ? STAGE_LABELS[journey.stage] || journey.stage : null, last_sign_in: loginInfo?.lastSignInAt || null, team: team.length,
    } : null,
    modules: records.filter(r => r.type === 'made_module' && !r.deleting).map(moduleView),
    wanted: {
      requirements: requirementSummary(records),
      requests: changeRequests(records).map(r => ({ title: r.title, details: r.details || '', kind: r.kind || 'feature', status: r.status || 'recorded', module: r.module || null, created_at: r.created_at })),
      notes: notesOf(s).filter(n => /want|need|goal|wish|problem|pain/i.test(`${n.group} ${n.kind}`)).map(n => n.text).slice(0, 30),
    },
    chat: {
      onboarding: messages.map(m => ({ role: m.role, content: m.content })),
      rodo: rodoChat.filter(m => typeof m.content === 'string' && m.content).map(m => ({ role: m.role, content: m.content, at: m.created_at })),
      notes: notesOf(s).map(n => ({ group: n.group, kind: n.kind, text: n.text })),
      map: Object.entries(mapOf(s)).map(([section, v]) => ({ section, status: v?.status || 'empty', summary: v?.summary || '' })),
    },
    business_doc: fw ? { version: fw.version, confirmed: !!fw.confirmed_at, plan: JSON.parse(fw.json) } : null,
    contract: mine.contract ? { ...mine.contract, file: mine.contract.file ? { name: mine.contract.file.name, bytes: mine.contract.file.bytes } : null } : null,
    credits: credits ? { left: Math.max(0, credits.left), granted: credits.granted, used: credits.used, period: credits.period || null, requested_at: credits.requested_at || null } : null,
    cost: { month_usd: cost[id]?.usd || 0, rodo_month_usd: cost[id]?.rodo_usd || 0, rodo_month_calls: cost[id]?.rodo_calls || 0, total_usd: Math.max(0, s.spent_usd || 0) + Math.max(0, s.rodo_usd || 0) },
    allowance: await aiAllowance(id),
    comment: mine.comment || null,
    background: { ...backgroundOf(mine.background), updated_at: mine.background?.updated_at || null },
    challenge: mine.challenge === true,
    owner_watch: profile ? { enabled: profile.rodoWatchEnabled === true, cadence: profile.watchCadence === 'weekly' ? 'weekly' : 'daily' } : null,
  };
}

/* ---------- the AI comment (ADM-3.8) ---------- */
const COMMENT_SCHEMA = { type: 'object', additionalProperties: false, required: ['headline', 'looking_for', 'verdict', 'why', 'todo'], properties: {
  headline: { type: 'string', description: 'one short line, at most 90 characters' },
  looking_for: { type: 'string', description: 'what this client is looking for, 1 to 3 plain sentences' },
  verdict: { type: 'string', enum: ['good', 'watch', 'act'] },
  why: { type: 'string', description: 'why that verdict, 1 or 2 plain sentences' },
  todo: { type: 'array', items: { type: 'string' }, description: 'up to 5 things the admin must test, fix or follow up, most urgent first; empty if none' },
} };
const COMMENT_SYSTEM = `You help the one person who runs BaseLattice, a service where small business owners describe their business to an assistant called BaseLattice and get a plan and a workspace with modules made for them.
Read what is known about one client and write a short note for the admin. Use plain, calm English. No jargon, no hype, no emojis.
- looking_for: what the client wants from BaseLattice, in their terms.
- verdict: "good" when things are on track, "watch" when something may go wrong soon, "act" when the admin must do something now (a waiting request, a stuck onboarding, credits running out, an error).
- todo: concrete things the admin must test, fix or follow up. Name the module or request. Leave it empty if there is nothing.
Only use the facts given. Do not invent numbers, dates or features.`;
function commentInput(d) {
  const cut = (s, n) => String(s || '').slice(0, n);
  const lines = [
    `Business: ${d.business || '(no name yet)'}; onboarding status: ${d.status}; stage: ${d.stage}; started ${cut(d.created_at, 10)}, last activity ${cut(d.updated_at, 16)}.`,
    d.workspace ? `Workspace: created ${cut(d.workspace.created_at, 10)}; module setup stage: ${d.workspace.stage || 'none'}; actions done ${d.workspace.progress?.completed}/${d.workspace.progress?.total}; last password sign-in: ${d.workspace.last_sign_in || 'never'}; team members: ${d.workspace.team}.` : 'No workspace yet.',
    `Modules: ${d.modules.map(m => `${m.name} (${m.status})`).join(', ') || 'none'}.`,
    `Agreed requirements: ${(d.wanted.requirements?.groups || []).flatMap(g => g.items.map(i => `${g.label}: ${i.title}`)).slice(0, 25).join('; ') || 'none'}.`,
    `Open requests: ${d.wanted.requests.map(r => `${r.title} [${r.status}]${r.details ? ` – ${cut(r.details, 160)}` : ''}`).slice(0, 15).join('; ') || 'none'}.`,
    `BaseLattice credits: ${d.credits ? `${d.credits.used} used, ${d.credits.left} left${d.credits.requested_at ? ', asked for more' : ''}` : 'not used yet'}. AI cost this month US$${d.cost.month_usd.toFixed(2)}.`,
    d.business_doc ? `Plan: ${cut(d.business_doc.plan?.one_line, 300)}` : '',
    `What BaseLattice noted in onboarding: ${d.chat.notes.map(n => n.text).slice(0, 25).join(' | ') || 'nothing yet'}.`,
    `Last things the owner said to BaseLattice: ${[...d.chat.onboarding, ...d.chat.rodo].filter(m => m.role === 'user').slice(-12).map(m => cut(m.content, 240)).join(' | ') || 'nothing yet'}.`,
  ];
  return lines.filter(Boolean).join('\n').slice(0, 14000);
}
function mockComment(d) {
  const open = d.wanted.requests.filter(r => !['live', 'declined'].includes(r.status));
  const todo = [
    ...open.slice(0, 3).map(r => `Answer the request “${r.title}”.`),
    ...(d.credits?.requested_at ? ['They asked for more BaseLattice credits.'] : []),
    ...(!d.workspace && d.status !== 'confirmed' ? ['Check the onboarding finishes and the plan is confirmed.'] : []),
  ];
  return {
    headline: `${d.business || 'This client'}: ${d.stage.toLowerCase()}`,
    looking_for: d.business_doc?.plan?.one_line || `A workspace for ${d.business || 'their business'}. (Test note: written without AI.)`,
    verdict: todo.length ? 'watch' : 'good',
    why: todo.length ? 'There are open items to follow up.' : 'Nothing is waiting.',
    todo,
  };
}

/* Every client, newest activity first (the Clients list and Rodo both use it). */
export async function listClients(req) {
  const [sessions, notes, cost] = await Promise.all([store.listSessions(null), adminData(), monthCostBySession()]);
  // Drop what the admin kept for clients that no longer exist (owners can delete their own data).
  const ids = new Set(sessions.map(s => s.id));
  for (const id of Object.keys(notes)) if (!ids.has(id)) await forgetClient(id);
  const clients = await Promise.all(sessions.map(s => clientRow(s, req, cost, notes)));
  return clients.sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)));
}

/* Who is onboarding now and in the last two days, today's onboarding cost against the cap, leads waiting. */
export async function liveReport() {
  const since = Date.now() - 48 * 3600e3, now = Date.now();
  const sessions = (await store.listSessions(null)).filter(s => Date.parse(s.updated_at || s.created_at) >= since);
  const rows = await Promise.all(sessions.map(async s => {
    const [login, pilot] = await Promise.all([store.getPilotLogin(s.id).catch(() => null), store.getPilot(s.id)]);
    const last = Date.parse(s.updated_at || s.created_at);
    return { id: s.id, business: s.business_name || '', code: s.invite_code, status: s.status, created_at: s.created_at, updated_at: s.updated_at,
      live: now - last < LIVE_MINUTES * 60e3 && !pilot, answers: s.turns || 0, notes: notesOf(s).length, usd: Math.max(0, s.spent_usd || 0),
      ...stepsOf(s, { hasLogin: !!login?.email, hasPilot: !!pilot }) };
  }));
  rows.sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)));
  const requests = await store.listRequests(null);
  return { now: new Date(now).toISOString(), liveMinutes: LIVE_MINUTES, sessions: rows, onboarding: await onboardingToday(), leadsWaiting: requests.filter(r => r.status === 'new').length };
}

/* The AI comment for one client (Clients screen and Rodo's "write a comment" action). */
export async function writeComment(id, req) {
  const d = await clientDetail(id, req);
  if (!d) return null;
  // Logged under "admin", so it is not counted as the client's own AI use.
  const out = await assistantCall({ pilotId: 'admin', purpose: 'checkup', system: COMMENT_SYSTEM, schema: COMMENT_SCHEMA, messages: [{ role: 'user', content: commentInput(d) }], mock: () => mockComment(d) });
  const comment = { headline: text(out.headline, 120), looking_for: text(out.looking_for, 600), verdict: ['good', 'watch', 'act'].includes(out.verdict) ? out.verdict : 'watch', why: text(out.why, 400), todo: (out.todo || []).slice(0, 5).map(t => text(t, 200)).filter(Boolean), at: new Date().toISOString() };
  await saveClient(d.id, { comment });
  return comment;
}

export function installClientRoutes({ app, needAdmin }) {
  app.get('/api/admin/clients', needAdmin, wrap(async (req, res) => res.json({ clients: await listClients(req), month: month() })));

  /* Who can start (access.js): test or production, and how many clients production takes in before Start
     becomes early access. Also today's AI use against the limits that hold back heavy use. */
  const accessView = async () => {
    const [access, L, sp, onboarding] = await Promise.all([accessNow(), effectiveLimits(), store.spend(), onboardingToday()]);
    return { ...access, usage: { today_usd: sp.today.usd, daily_usd: L.dailyUsd, month_usd: sp.month.usd, monthly_usd: L.monthlyUsd, onboarding_today_usd: onboarding.usd, onboarding_daily_usd: onboarding.cap, client_daily_usd: L.workspaceDailyUsd, client_total_usd: L.clientTotalUsd } };
  };
  app.get('/api/admin/access', needAdmin, wrap(async (req, res) => res.json(await accessView())));
  app.post('/api/admin/access', needAdmin, wrap(async (req, res) => {
    const b = req.body || {}, next = await accessSetting();
    if (b.mode !== undefined) { if (!['test', 'prod'].includes(b.mode)) return res.status(400).json({ error: 'Choose test or production.' }); next.mode = b.mode; }
    if (b.max !== undefined) {
      if (!Number.isInteger(b.max) || b.max < 1 || b.max > MAX_PLACES) return res.status(400).json({ error: `Choose from 1 to ${MAX_PLACES} clients.` });
      next.max = b.max;
    }
    if (b.per_day !== undefined) {
      if (!Number.isInteger(b.per_day) || b.per_day < 0 || b.per_day > MAX_PLACES) return res.status(400).json({ error: 'Give the number of new clients per day, or 0 for no daily number.' });
      next.per_day = b.per_day;
    }
    if (b.client_daily_usd !== undefined && !(typeof b.client_daily_usd === 'number' && b.client_daily_usd >= 0 && b.client_daily_usd <= 1000)) return res.status(400).json({ error: 'Give the daily amount per client in US dollars.' });
    if (b.client_total_usd !== undefined && !(typeof b.client_total_usd === 'number' && b.client_total_usd >= 0 && b.client_total_usd <= 1000)) return res.status(400).json({ error: 'Give the total amount per client in US dollars, or 0 for no limit.' });
    await store.setSetting('access', { ...next, updated_at: new Date().toISOString() });
    const caps = { ...(b.client_daily_usd !== undefined && { workspaceDailyUsd: b.client_daily_usd }), ...(b.client_total_usd !== undefined && { clientTotalUsd: b.client_total_usd }) };
    if (Object.keys(caps).length) await store.setSetting('limits', { ...(await store.getSetting('limits', {})), ...caps });
    res.json(await accessView());
  }));

  // The owner's logo as an image, for the client cards (stored as a data URL in the workspace profile).
  app.get('/api/admin/clients/:id/logo', needAdmin, wrap(async (req, res) => {
    const id = String(req.params.id).slice(0, 40);
    const logo = /^[a-f0-9]{32}$/.test(id) ? (await store.wsProfile(id).catch(() => null))?.logo : null;
    const m = typeof logo === 'string' && logo.match(/^data:(image\/(?:png|jpeg|webp));base64,([A-Za-z0-9+/=]+)$/);
    if (!m) return res.status(404).json({ error: 'No logo.' });
    res.set({ 'Content-Type': m[1], 'Cache-Control': 'private, max-age=300' }).send(Buffer.from(m[2], 'base64'));
  }));

  app.get('/api/admin/clients/:id', needAdmin, wrap(async (req, res) => {
    const d = await clientDetail(String(req.params.id).slice(0, 40), req);
    if (!d) return res.status(404).json({ error: 'That client no longer exists.' });
    res.json(d);
  }));

  app.post('/api/admin/clients/:id/comment', needAdmin, wrap(async (req, res) => {
    const comment = await writeComment(String(req.params.id).slice(0, 40), req);
    if (!comment) return res.status(404).json({ error: 'That client no longer exists.' });
    res.json({ comment });
  }));

  /* Rodo behind the scenes for this client: send any of jobs, review, modules as true or false. */
  app.post('/api/admin/clients/:id/background', needAdmin, wrap(async (req, res) => {
    const id = String(req.params.id).slice(0, 40);
    if (!(await store.getSession(id))) return res.status(404).json({ error: 'That client no longer exists.' });
    const b = req.body || {}, keys = Object.keys(BACKGROUND_DEFAULTS);
    if (Object.keys(b).some(k => !keys.includes(k)) || !Object.values(b).length || Object.values(b).some(v => typeof v !== 'boolean')) return res.status(400).json({ error: 'Choose on or off for each setting.' });
    const background = { ...backgroundOf((await adminData())[id]?.background), ...b, updated_at: new Date().toISOString() };
    await saveClient(id, { background });
    res.json({ background });
  }));

  /* More AI for one client who used all of theirs: { add_usd }. Their request to be contacted counts as answered. */
  app.post('/api/admin/clients/:id/allowance', needAdmin, wrap(async (req, res) => {
    const id = String(req.params.id).slice(0, 40), s = await store.getSession(id), add = req.body?.add_usd;
    if (!s) return res.status(404).json({ error: 'That client no longer exists.' });
    if (typeof add !== 'number' || !(add >= 1 && add <= 500)) return res.status(400).json({ error: 'Add between $1 and $500.' });
    await store.updateSession(id, { ai_extra_usd: Math.max(0, Number(s.ai_extra_usd) || 0) + add });
    await store.clearCreditRequest(id);
    res.json({ allowance: await aiAllowance(id) });
  }));

  /* A fake business used by QC for the Challenging Module (CH-05, CH-17): marked, and left out of client figures. */
  app.post('/api/admin/clients/:id/challenge', needAdmin, wrap(async (req, res) => {
    const id = String(req.params.id).slice(0, 40);
    if (!(await store.getSession(id))) return res.status(404).json({ error: 'That client no longer exists.' });
    if (typeof req.body?.challenge !== 'boolean') return res.status(400).json({ error: 'Choose whether this is a challenge business.' });
    await saveClient(id, { challenge: req.body.challenge });
    res.json({ challenge: req.body.challenge });
  }));

  /* The contract sent to the client (ADM-3.6): sent date, a note or link, and optionally the PDF. */
  app.post('/api/admin/clients/:id/contract', needAdmin, wrap(async (req, res) => {
    const id = String(req.params.id).slice(0, 40);
    if (!(await store.getSession(id))) return res.status(404).json({ error: 'That client no longer exists.' });
    const b = req.body || {};
    if (b.remove === true) { await dropFile((await adminData())[id]?.contract?.file); await saveClient(id, { contract: null }); return res.json({ contract: null }); }
    const sent = /^\d{4}-\d{2}-\d{2}$/.test(b.sent_at || '') ? b.sent_at : null;
    const link = text(b.link, 500);
    if (link && !/^https:\/\//.test(link)) return res.status(400).json({ error: 'The link must start with https://' });
    const prev = (await adminData())[id]?.contract || {};
    const contract = { title: text(b.title, 120) || prev.title || 'Contract', sent_at: sent || prev.sent_at || null, link: link || null, note: text(b.note, 500), file: prev.file || null, updated_at: new Date().toISOString() };
    await saveClient(id, { contract });
    res.json({ contract });
  }));
  app.post('/api/admin/clients/:id/contract/file', needAdmin, express.raw({ type: 'application/pdf', limit: FILE_MAX }), wrap(async (req, res) => {
    const id = String(req.params.id).slice(0, 40);
    if (!(await store.getSession(id))) return res.status(404).json({ error: 'That client no longer exists.' });
    const b = Buffer.isBuffer(req.body) ? req.body : null;
    if (!b || b.length < 5 || b.toString('ascii', 0, 5) !== '%PDF-') return res.status(400).json({ error: 'Upload the contract as a PDF.' });
    const fid = store.randomToken(12), data = b.toString('base64'), parts = Math.ceil(data.length / CHUNK);
    for (let i = 0; i < parts; i++) await store.setSetting(`client_file_${fid}_${i}`, data.slice(i * CHUNK, (i + 1) * CHUNK));
    const prev = (await adminData())[id]?.contract || {};
    await dropFile(prev.file);
    const name = text(req.query.name, 120).replace(/[^\w .()-]/g, '') || 'contract.pdf';
    const contract = { title: 'Contract', sent_at: null, link: null, note: '', ...prev, file: { id: fid, parts, bytes: b.length, name }, updated_at: new Date().toISOString() };
    await saveClient(id, { contract });
    res.json({ contract: { ...contract, file: { name, bytes: b.length } } });
  }));
  app.get('/api/admin/clients/:id/contract/file', needAdmin, wrap(async (req, res) => {
    const file = (await adminData())[String(req.params.id).slice(0, 40)]?.contract?.file;
    if (!file) return res.status(404).json({ error: 'No contract file is stored.' });
    let data = '';
    for (let i = 0; i < file.parts; i++) data += (await store.getSetting(`client_file_${file.id}_${i}`, '')) || '';
    res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${file.name.replace(/"/g, '')}"`, 'Cache-Control': 'no-store' });
    res.send(Buffer.from(data, 'base64'));
  }));

  /* Live onboarding: who is talking to Rodo now and in the last two days, and today's cost against the cap. */
  app.get('/api/admin/live', needAdmin, wrap(async (req, res) => res.json(await liveReport())));
}
