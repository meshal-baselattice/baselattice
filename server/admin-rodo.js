/* Admin home: a chat with Rodo, and the admin's own modules.
   The admin is BaseLattice's first client: it opens on Rodo, and the left rail holds its modules.
   Rodo READS freely (tools below) and answers with cards built here from real data. Anything that
   changes something comes back as a proposal; it runs only when the admin taps Allow, and then
   through the same admin endpoint a button on the page would use. Deny drops it.

   The admin's own modules are DATA, never code (docs/module-config/SPEC.md): a name, an icon from a
   fixed list and one list of records whose fields use the fixed field kinds of made.js. Rodo proposes
   a new module on an Allow card; designSpec checks it the same way it checks a client's design.
   Settings: admin_chat (the thread), admin_chats (past chats: id, title, time, count) with each past
   chat's messages in admin_chat_<id>, admin_modules (the modules), admin_records_<key> (their records),
   admin_builds (build requests: what Meshal wanted that the platform cannot do yet, for the team). */
import * as store from './store.js';
import { assistantCall, aiEnabled, effectiveLimits } from './ai.js';
import { designSpec, recordValues, FIELD_TYPES, ICONS, PREVIEW } from './made.js';
import { CAPABILITIES, capability } from './capabilities.js';
import { wrap } from './http.js';
import { costReport, onboardingToday } from './admin-costs.js';
import { listClients, clientDetail, liveReport } from './admin-clients.js';
import { listChallenges } from './admin-challenges.js';
import { listPoints } from './admin-research.js';
import { studentsForRodo, studentForRodo, findStudent } from './admin-students.js';

const MAX_MESSAGES = 60, HISTORY = 12, MAX_MODULES = 12, MAX_RECORDS = 500, MAX_PAST = 30;
const BUILT_IN = new Set(['chat', 'costs', 'clients', 'live', 'requests', 'overview', 'onboardings', 'pilots', 'activity', 'cost', 'imports', 'invites', 'text', 'rodo', 'more']);
const clip = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const keyOf = v => String(v ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 30);
const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
const err = (status, message) => Object.assign(new Error(message), { status, ownerMessage: true });
const monthStart = () => `${new Date().toISOString().slice(0, 7)}-01`;
const today = () => new Date().toISOString().slice(0, 10);

/* ---------- storage ---------- */
const chatOf = async () => (await store.getSetting('admin_chat', null))?.messages || [];
const saveChat = messages => store.setSetting('admin_chat', { messages: messages.slice(-MAX_MESSAGES) });
/* Past chats. New chat keeps the old one here (only if Meshal said something in it); opening a past chat
   puts the current one here and brings that one back, so its Allow cards still work. Newest first. */
const pastChats = async () => (await store.getSetting('admin_chats', null)) || [];
async function keepChat(messages) {
  const mine = messages.filter(m => m.role === 'me');
  if (!mine.length) return;
  const id = newId(), list = await pastChats();
  await store.setSetting(`admin_chat_${id}`, { messages });
  list.unshift({ id, title: clip(mine[0].text, 70), at: messages.at(-1)?.at || new Date().toISOString(), count: messages.length });
  for (const old of list.splice(MAX_PAST)) await store.setSetting(`admin_chat_${old.id}`, null);
  await store.setSetting('admin_chats', list);
}
async function takePast(id) {
  const list = await pastChats(), i = list.findIndex(c => c.id === id);
  if (i < 0) return null;
  const messages = (await store.getSetting(`admin_chat_${id}`, null))?.messages || [];
  list.splice(i, 1);
  await store.setSetting('admin_chats', list);
  await store.setSetting(`admin_chat_${id}`, null);
  return messages;
}
/* What the admin's own modules can do today, without a developer. Everything else in the capability
   registry (capabilities.js) is either built for client workspaces but not wired into the admin yet,
   needs setting up, or is not built. When the team wires one in, add its id here and Rodo offers it
   himself from then on (it moves from a build request to "add it now"). */
export const ADMIN_READY = new Set(['records', 'document']);
const readiness = id => {
  const c = capability(id);
  if (ADMIN_READY.has(id)) return 'ready';
  if (!c) return 'new';
  return c.availability === 'approved' ? 'admin' : c.availability === 'setup' ? 'setup' : 'new';
};
const READINESS = { ready: 'ready now', admin: 'built for clients, not in the admin yet', setup: 'exists, needs setting up', new: 'not built yet' };
const needName = n => capability(n.capability)?.name || 'Something new';
const buildsOf = async () => (await store.getSetting('admin_builds', null)) || [];
const saveBuilds = list => store.setSetting('admin_builds', list.slice(0, 100));
async function addBuild({ title, what, needs, module_key = '', chat_action = '' }) {
  const list = await buildsOf();
  const b = { id: newId(), title: clip(title, 80), what: clip(what, 400), needs: (needs || []).map(n => ({ capability: n.capability, what: clip(n.what, 160) })), module_key, chat_action, status: 'open', at: new Date().toISOString() };
  await saveBuilds([b, ...list]);
  return b;
}
const buildView = b => ({ ...b, needs: b.needs.map(n => ({ ...n, name: needName(n), readiness: readiness(n.capability) })), ready_now: b.status === 'open' && b.needs.length > 0 && b.needs.every(n => readiness(n.capability) === 'ready') });
export const adminModules = async () => (await store.getSetting('admin_modules', null)) || [];
const saveModules = list => store.setSetting('admin_modules', list);
const recordsOf = async key => (await store.getSetting(`admin_records_${key}`, null)) || [];
const saveRecords = (key, list) => store.setSetting(`admin_records_${key}`, list);

/* A module the admin asked for, checked like any design: fixed field kinds, safe keys, short labels.
   One list per module keeps it simple; more lists can come later as data. */
export function checkModule(raw, existing = []) {
  const name = clip(raw?.name, 40), key = keyOf(raw?.key || name);
  if (!name || !key) throw err(400, 'Give the module a name.');
  if (BUILT_IN.has(key) || existing.some(m => m.key === key)) throw err(409, `There is already a module called ${name}.`);
  const item = clip(raw.item_name, 30) || name.replace(/s$/i, '');
  const design = designSpec({ modules: [{ key, name, purpose: raw.purpose, icon: raw.icon, entities: [{
    key: 'item', base: 'other', name: item, plural: clip(raw.item_plural, 30) || name, intro: raw.purpose, empty: raw.empty, add: raw.add || `Add ${item.toLowerCase()}`,
    fields: (raw.fields || []).map(f => ({ ...f, list: f.list !== false && f.type !== 'longtext' })),
    document: raw.document,
  }] }] });
  const m = design.modules[0];
  if (!m) throw err(400, 'That module needs at least one field with a name and a kind.');
  const e = m.entities[0];
  return { key: m.key, name: m.name, purpose: m.purpose, icon: m.icon, item: { name: e.name, plural: e.plural, add: e.add, empty: e.empty, title: e.title, fields: e.fields, ...(e.document && { document: e.document }) }, created_at: new Date().toISOString(), hidden: false };
}
const moduleSummary = async m => ({ key: m.key, name: m.name, purpose: m.purpose, icon: m.icon, hidden: !!m.hidden, item: m.item.name, fields: m.item.fields.map(f => ({ key: f.key, label: f.label, type: f.type, options: f.options })), records: (await recordsOf(m.key)).length });

/* ---------- what clients asked for in their own workspaces ----------
   The pilot decides there (made.js): a module the platform can already do switches on (or goes to a
   preview the owner tries); anything it cannot do becomes a change request for the team. Here Rodo
   reads both so he can tell Meshal who asked for what, what was added, what is not possible yet and
   why, and which requests wait for his answer (accept, decline, reviewing, live). */
const CLIENT_DAYS = 30;
const moduleState = s => ['READY', 'ACTIVE'].includes(s) ? ['added', 'Added for them, ready now'] : PREVIEW.includes(s) ? ['preview', 'In preview, waiting for them to try it'] : s === 'REVIEW_REQUIRED' ? ['needs_team', 'Needs the team; they have not sent it yet'] : s === 'AWAITING_INTERNAL_REVIEW' ? ['yours', 'Needs the team; waiting for you'] : s === 'APPROVED' ? ['approved', 'You approved it; to be built'] : s === 'BLOCKED' ? ['declined', 'Declined'] : ['other', String(s || '').toLowerCase()];
const REQUEST_OPEN = ['recorded', 'reviewing', 'accepted'];
async function clientAsks(clients) {
  const since = Date.now() - CLIENT_DAYS * 864e5, out = [];
  await Promise.all(clients.filter(c => c.has_pilot).map(async c => {
    const records = await store.wsList(c.id).catch(() => []);
    for (const r of records) {
      if (r.deleting) continue;
      if (r.type === 'made_module' && Date.parse(r.created_at || 0) >= since) {
        const [state, label] = moduleState(r.status);
        const notYet = (r.spec?.needs || []).filter(n => capability(n.capability)?.availability !== 'approved');
        out.push({ kind: 'module', client_id: c.id, business: c.business || c.code, id: r.id, name: r.spec?.name || r.key, purpose: r.spec?.purpose || '', state, label,
          not_possible: notYet.map(n => ({ what: n.what || needName(n), capability: n.capability, why: capability(n.capability)?.availability === 'setup' ? 'exists, needs setting up' : 'not built yet' })), at: r.created_at });
      }
      if (r.type === 'change_request' && (REQUEST_OPEN.includes(r.status || 'recorded') || Date.parse(r.updated_at || 0) >= since)) {
        out.push({ kind: 'request', client_id: c.id, business: c.business || c.code, id: r.id, title: r.title, details: clip(r.details, 400), module: r.module || '', status: r.status || 'recorded', at: r.updated_at || r.created_at });
      }
    }
  }));
  return out.sort((a, b) => String(b.at).localeCompare(String(a.at)));
}
const waitingForYou = asks => asks.filter(a => a.kind === 'request' && ['recorded', 'reviewing'].includes(a.status));

/* ---------- what Rodo can read ---------- */
const toolDefs = [
  { name: 'get_workspace_summary', description: 'Start here. This month’s cost, today’s onboarding spend against the cap, leads waiting, who is onboarding now, credit requests, whether AI is on, and the admin’s own modules.', input_schema: { type: 'object', properties: {}, additionalProperties: false } },
  { name: 'get_costs', description: 'Cost for a period, by source (Anthropic, Google APIs, AWS and any added). Dates YYYY-MM-DD.', input_schema: { type: 'object', properties: { from: { type: 'string' }, to: { type: 'string' } }, required: ['from', 'to'], additionalProperties: false } },
  { name: 'list_clients', description: 'Every client: business, step, cost this month, credits, AI verdict.', input_schema: { type: 'object', properties: {}, additionalProperties: false } },
  { name: 'get_client', description: 'One client in detail. Give the id or part of the business name.', input_schema: { type: 'object', properties: { client: { type: 'string' } }, required: ['client'], additionalProperties: false } },
  { name: 'live_onboarding', description: 'Who is onboarding now and in the last two days.', input_schema: { type: 'object', properties: {}, additionalProperties: false } },
  { name: 'list_leads', description: 'Access requests (leads). status: new, invited, declined or all.', input_schema: { type: 'object', properties: { status: { type: 'string', enum: ['new', 'invited', 'declined', 'all'] } }, required: ['status'], additionalProperties: false } },
  { name: 'list_client_requests', description: 'What clients asked for in their workspaces in the last 30 days: modules (added for them, in preview, or needing the team, with what is not possible yet and why) and change requests (status recorded, reviewing, accepted, declined, live). Each has client_id and id.', input_schema: { type: 'object', properties: {}, additionalProperties: false } },
  { name: 'list_build_requests', description: 'What Meshal asked for that the platform could not do yet (for the team), with whether each part is ready now.', input_schema: { type: 'object', properties: {}, additionalProperties: false } },
  { name: 'read_client_chat', description: 'Read one client’s conversations to judge how onboarding went: the onboarding interview, their chat with BaseLattice in the workspace, and the notes BaseLattice kept. Use it when Meshal asks how a client’s onboarding went, where they got stuck, what confused or annoyed them, or to compare clients. Read-only. Give the id or part of the business name.', input_schema: { type: 'object', properties: { client: { type: 'string' } }, required: ['client'], additionalProperties: false } },
  { name: 'list_invites', description: 'Invite codes, newest first: code, who it is for, email, state (ready, used, expired, revoked), whether the email went out.', input_schema: { type: 'object', properties: {}, additionalProperties: false } },
  { name: 'list_challenges', description: 'Challenges from the Challenging Module (fake businesses testing what BaseLattice cannot do yet): id, business, request, status, priority, whether a suggestion exists. Also research points: id, title, status, linked challenges.', input_schema: { type: 'object', properties: {}, additionalProperties: false } },
  { name: 'list_module_records', description: 'Records in one of the admin’s own modules (by module key).', input_schema: { type: 'object', properties: { module: { type: 'string' } }, required: ['module'], additionalProperties: false } },
  { name: 'list_students', description: 'The students programme: interns (QA, Content or Tech) who work for a week in the students portal. They are not clients. One line each: area, status, programme day, today (clock-in, standup, end-of-day note), tasks, videos, their log (bugs), last seen and what they are doing now. Times are on the student’s own clock (time_zone).', input_schema: { type: 'object', properties: {}, additionalProperties: false } },
  { name: 'get_student', description: 'One student in detail, by name or id: today’s standup and end-of-day note, today’s tasks, the onboarding videos with BaseLattice’s check-ins, and their log (bugs) with the team’s answers.', input_schema: { type: 'object', properties: { student: { type: 'string' } }, required: ['student'], additionalProperties: false } },
];

function makeReader({ req, anthropicCost }) {
  const cache = new Map();
  const once = (k, f) => { if (!cache.has(k)) cache.set(k, f()); return cache.get(k); };
  const clients = () => once('clients', () => listClients(req));
  const leads = () => once('leads', () => store.listRequests(null));
  const asks = () => once('asks', async () => clientAsks(await clients()));
  const invites = () => once('invites', () => store.listInvites());
  const challenges = () => once('challenges', async () => (await listChallenges()).challenges);
  const points = () => once('points', async () => (await listPoints()).points || []);
  const students = () => once('students', () => studentsForRodo());
  const studentBy = q => once(`student:${String(q || '').trim().toLowerCase()}`, () => findStudent(q));
  const findClient = async q => {
    const s = String(q || '').toLowerCase().trim();
    if (!s) return null;
    const list = await clients();
    return list.find(c => c.id === s) || list.find(c => c.business.toLowerCase() === s) || list.find(c => c.business && (c.business.toLowerCase().includes(s) || s.includes(c.business.toLowerCase()))) || null;
  };
  const summary = () => once('summary', async () => {
    const [cost, live, list, requests, enabled, modules, spent, limits] = await Promise.all([
      costReport({ from: monthStart(), to: today(), anthropicCost }), liveReport(), clients(), leads(), aiEnabled(), adminModules(), store.spend(), effectiveLimits()]);
    const creditAsks = (await Promise.all(list.filter(c => c.has_pilot).map(async c => ((await store.assistantCredits(c.id))?.requested_at ? c : null)))).filter(Boolean);
    return {
      today: today(), ai_enabled: enabled,
      // What counts against the AI spending limits (UTC day and month); Rodo stops for everyone when one is used up.
      ai_budget: { month_usd: spent.month.usd, monthly_usd: limits.monthlyUsd, day_usd: spent.today.usd, daily_usd: limits.dailyUsd }, admin_look: (await store.getSetting('admin_theme', 'dark')) || 'dark',
      cost_this_month: { from: cost.from, to: cost.to, ai_usd: cost.ai_usd, total_usd: cost.total_usd, sources: cost.sources.map(s => ({ name: s.name, usd: s.usd, ai: s.ai })) },
      onboarding_today: cost.onboarding,
      leads_waiting: requests.filter(r => r.status === 'new').slice(0, 10).map(r => ({ id: r.id, business: r.business, name: r.name, created_at: r.created_at })),
      onboarding_now: live.sessions.filter(s => s.live).map(s => ({ id: s.id, business: s.business, step: s.stage })),
      started_today: live.sessions.filter(s => String(s.created_at).startsWith(today())).length,
      // Challenge businesses are fake (QC): never counted as clients (CH-07, CH-17).
      clients: list.filter(c => !c.challenge).length, challenge_businesses: list.filter(c => c.challenge).length,
      challenges: (({ open, research, retest, closed, incomplete }) => ({ open, awaiting_research: research, awaiting_retest: retest, closed_by_retest: closed, missing_suggestion: incomplete }))((await listChallenges()).counts),
      credit_requests: creditAsks.map(c => ({ id: c.id, business: c.business })),
      wanted_features: list.filter(c => !c.challenge).reduce((a, c) => a + (c.wanted || 0), 0),
      modules: await Promise.all(modules.filter(m => !m.hidden).map(moduleSummary)),
      build_requests_open: (await buildsOf()).filter(b => b.status === 'open').length,
      client_requests_waiting: waitingForYou(await asks()).length,
      client_modules_this_week: (await asks()).filter(a => a.kind === 'module' && Date.parse(a.at) >= Date.now() - 7 * 864e5).length,
    };
  });
  async function executeTool(name, input = {}) {
    switch (name) {
      case 'get_workspace_summary': return summary();
      case 'list_students': return students();
      case 'get_student': { const d = await studentForRodo(input.student); return d ? { found: true, ...d } : { found: false }; }
      case 'list_build_requests': return (await buildsOf()).slice(0, 20).map(buildView);
      case 'list_client_requests': return (await asks()).slice(0, 30);
      case 'get_costs': {
        const ok = d => /^\d{4}-\d{2}-\d{2}$/.test(d || '');
        if (!ok(input.from) || !ok(input.to) || input.from > input.to) throw new Error('Bad dates');
        const r = await costReport({ from: input.from, to: input.to, anthropicCost });
        return { from: r.from, to: r.to, ai_usd: r.ai_usd, total_usd: r.total_usd, sources: r.sources.map(s => ({ name: s.name, usd: s.usd, ai: s.ai, method: s.method })) };
      }
      case 'list_clients': return (await clients()).map(c => ({ id: c.id, business: c.business, ...(c.challenge && { challenge_business: true }), step: c.stage, month_usd: c.month_usd, credits: c.credits, modules: c.modules, wanted: c.wanted, verdict: c.comment?.verdict || null }));
      case 'get_client': {
        const c = await findClient(input.client);
        if (!c) return { found: false };
        const d = await clientDetail(c.id, req);
        return { found: true, id: d.id, business: d.business, steps: d.steps, workspace: d.workspace, modules: d.modules.map(m => ({ name: m.name, status: m.status })), wanted: d.wanted, credits: d.credits, cost: d.cost, comment: d.comment };
      }
      case 'live_onboarding': { const r = await liveReport(); return { onboarding: r.onboarding, leads_waiting: r.leadsWaiting, sessions: r.sessions.slice(0, 20).map(s => ({ id: s.id, business: s.business, step: s.stage, live: s.live, answers: s.answers, updated_at: s.updated_at })) }; }
      case 'list_leads': return (await leads()).filter(r => input.status === 'all' || r.status === (input.status || 'new')).slice(0, 25).map(r => ({ id: r.id, business: r.business, name: r.name, status: r.status, created_at: r.created_at, note: clip(r.message || r.note, 200) }));
      case 'read_client_chat': {
        // Only the latest part of each conversation, clipped: enough to judge how it went at a small, known cost.
        const c = await findClient(input.client);
        if (!c) return { found: false };
        const d = await clientDetail(c.id, req);
        const last = (list, n) => list.slice(-n).map(m => ({ who: m.role === 'user' ? 'client' : 'rodo', text: clip(m.content, 600), ...(m.at && { at: m.at }) }));
        return { found: true, id: d.id, business: d.business, steps: d.steps, status: d.status, started: d.created_at, last_activity: d.updated_at,
          onboarding_messages: d.chat.onboarding.length, onboarding: last(d.chat.onboarding, 40),
          workspace_messages: d.chat.rodo.length, workspace_chat: last(d.chat.rodo, 30),
          notes: d.chat.notes.slice(0, 30).map(n => clip(`${n.group}: ${n.text}`, 300)), plan_sections: d.chat.map };
      }
      case 'list_invites': return (await invites()).slice(0, 30).map(i => ({ code: i.code, for: i.label, email: i.email || null, state: inviteStateOf(i), email_sent: i.delivery ? i.delivery.sent : null, expires_at: i.expires_at }));
      case 'list_challenges': return {
        challenges: (await challenges()).slice(0, 30).map(c => ({ id: c.id, business: c.business, request: clip(c.request, 200), status: c.status, priority: c.priority, has_suggestion: !!(c.suggestion || c.suggestion_unknown) })),
        research: (await points()).slice(0, 30).map(p => ({ id: p.id, title: p.title, status: p.status, challenges: p.challenge_ids })),
      };
      case 'list_module_records': {
        const m = (await adminModules()).find(x => x.key === keyOf(input.module));
        if (!m) return { found: false };
        return { found: true, module: m.name, fields: m.item.fields.map(f => f.label), records: (await recordsOf(m.key)).slice(0, 50).map(r => r.values) };
      }
      default: throw new Error('Unknown lookup');
    }
  }
  return { executeTool, summary, clients, leads, findClient, asks, invites, challenges, points, students, findStudent: studentBy };
}

/* Pages that already do a job. Rodo points to one of these instead of making a module for it. */
const PAGES = {
  text: ['Page text', 'Change the wording on the website pages (homepage, start, sample, story, privacy) and the onboarding pages. Save a draft, then publish.'],
  rodo: ['BaseLattice’s look', 'Choose BaseLattice’s character and colour in the Pilot app.'],
  invites: ['Invites', 'Make, resend or cancel invite links.'],
  requests: ['Leads & requests', 'Everyone who asked for access, to invite or decline.'],
  pilots: ['Workspaces', 'Each client’s workspace: sign-in links, messages left, module setup and change requests.'],
  onboardings: ['Onboardings', 'Every onboarding chat and plan.'],
  imports: ['Data imports', 'Clients’ requests to bring in their data.'],
  activity: ['Activity', 'Website visitors and what they did.'],
  cost: ['AI calls', 'Every AI call, its tokens and cost, and the spending limits.'],
  costs: ['Cost', 'Cost by source and period, and bills you add.'],
};

/* ---------- cards: built here from real data, never written by the AI ---------- */
const CARD_KEYS = ['cost', 'attention', 'clients', 'live', 'leads', 'modules', 'builds', 'client_requests'];
const pageCard = key => (PAGES[key] ? { type: 'page', href: `#${key}`, name: PAGES[key][0], note: PAGES[key][1] } : null);
async function buildCard(type, reader) {
  const s = await reader.summary();
  switch (type) {
    case 'cost': return { type, ...s.cost_this_month, onboarding: s.onboarding_today };
    case 'attention': {
      const items = [];
      if (!s.ai_enabled) items.push({ label: 'AI is paused for everyone', href: '#overview' });
      // Warn at 80% of a spending limit; when one is used up, Rodo stops for every client and student.
      for (const [used, cap, what] of [[s.ai_budget.month_usd, s.ai_budget.monthly_usd, 'this month'], [s.ai_budget.day_usd, s.ai_budget.daily_usd, 'today']]) {
        if (!(cap > 0) || used < cap * 0.8) continue;
        items.push({ label: used >= cap - 0.05 ? `AI limit for ${what} is used up ($${used.toFixed(2)} of $${cap}): BaseLattice has stopped for everyone` : `AI spend ${what} is at ${Math.round(used / cap * 100)}% of the limit ($${used.toFixed(2)} of $${cap})`, href: '#cost' });
      }
      if (s.onboarding_today.reached) items.push({ label: `Onboarding reached today’s $${s.onboarding_today.cap} cap`, href: '#live' });
      if (s.leads_waiting.length) items.push({ label: `${s.leads_waiting.length} ${s.leads_waiting.length === 1 ? 'lead is' : 'leads are'} waiting for a reply`, href: '#requests' });
      if (s.credit_requests.length) items.push({ label: `${s.credit_requests.length} ${s.credit_requests.length === 1 ? 'client asks' : 'clients ask'} for more messages`, href: '#pilots' });
      if (s.onboarding_now.length) items.push({ label: `${s.onboarding_now.length} talking to BaseLattice now`, href: '#live' });
      if (s.client_requests_waiting) items.push({ label: `${s.client_requests_waiting} client ${s.client_requests_waiting === 1 ? 'request waits' : 'requests wait'} for your answer`, say: 'What have clients asked for?' });
      if (s.build_requests_open) items.push({ label: `${s.build_requests_open} build ${s.build_requests_open === 1 ? 'request' : 'requests'} for the team`, say: 'What is waiting to be built?' });
      if (s.challenges.awaiting_retest) items.push({ label: `${s.challenges.awaiting_retest} ${s.challenges.awaiting_retest === 1 ? 'challenge waits' : 'challenges wait'} for a retest`, href: '#challengers' });
      if (s.challenges.missing_suggestion) items.push({ label: `${s.challenges.missing_suggestion} ${s.challenges.missing_suggestion === 1 ? 'challenge has' : 'challenges have'} no suggestion yet`, href: '#challengers' });
      if (s.wanted_features) items.push({ label: `${s.wanted_features} feature ${s.wanted_features === 1 ? 'request' : 'requests'} from clients`, href: '#clients' });
      return { type, items };
    }
    case 'clients': return { type, clients: (await reader.clients()).filter(c => !c.challenge).slice(0, 6).map(c => ({ id: c.id, business: c.business || c.code, step: c.stage, month_usd: c.month_usd, verdict: c.comment?.verdict || null })) };
    case 'live': return { type, now: s.onboarding_now, started_today: s.started_today, onboarding: s.onboarding_today };
    case 'leads': return { type, leads: s.leads_waiting.slice(0, 6) };
    case 'client_requests': {
      const asks = await reader.asks();
      return { type, waiting: waitingForYou(asks).slice(0, 6), modules: asks.filter(a => a.kind === 'module').slice(0, 6) };
    }
    case 'builds': return { type, builds: (await buildsOf()).filter(b => b.status === 'open').slice(0, 8).map(buildView) };
    case 'modules': return { type, modules: s.modules.map(m => ({ key: m.key, name: m.name, icon: m.icon, records: m.records })) };
    default: return null;
  }
}
async function clientCard(c, req) {
  const d = await clientDetail(c.id, req);
  return { type: 'client', id: d.id, business: d.business || c.business, step: c.stage, steps: d.steps, workspace_url: d.workspace?.url || null, modules: d.modules.length, credits: d.credits, month_usd: c.month_usd, comment: d.comment ? { verdict: d.comment.verdict, headline: d.comment.headline } : null };
}

/* ---------- proposals: Rodo suggests, the admin allows ---------- */
const ACTION_KINDS = ['invite_lead', 'invite_email', 'decline_lead', 'resend_invite', 'revoke_invite', 'add_credits', 'set_onboarding_cap', 'set_monthly_cap', 'set_daily_cap', 'pause_ai', 'resume_ai', 'write_client_comment',
  'set_background', 'set_challenge_business', 'review_request', 'accept_request', 'decline_request', 'request_live',
  'add_challenge', 'move_challenge', 'set_challenge_priority', 'challenge_implemented', 'reject_challenge', 'reopen_challenge', 'add_research', 'move_research', 'message_students'];
/* How long a message to students stays up (the Students page's choices), from the hours Rodo gives. */
const STUDENT_HOURS = { 1: '1h', 4: '4h', 24: '1d', 72: '3d' }, HOURS_LABEL = { '1h': '1 hour', '4h': '4 hours', '1d': '1 day', '3d': '3 days' };
const inviteStateOf = i => i.revoked ? 'revoked' : Date.parse(i.expires_at) <= Date.now() ? 'expired' : i.used_sessions >= i.max_sessions ? 'used' : 'ready';
const BACKGROUND_NAMES = { jobs: 'Business checks', review: 'AI review', modules: 'Module suggestions' };
const CHALLENGE_MOVES = { new: 'New', triaged: 'Triaged', research: 'Research needed', strategy: 'Strategy ready', implementing: 'Implementing' };
const RESEARCH_MOVES = { new: 'New', researching: 'Researching', strategy: 'Strategy ready', implementing: 'Implementing', done: 'Done' };
const onOff = n => Number(n) === 1;
/* Answering a client's change request: the same admin endpoint the Clients page uses; the client gets this message. */
const REQUEST_ANSWERS = { review_request: ['reviewing', 'Mark as reviewing', t => `We’re reviewing your request “${t}”.`], accept_request: ['accepted', 'Accept', t => `We can do “${t}”. Reply here if you want to go ahead.`], decline_request: ['declined', 'Decline', t => `We won’t add “${t}” for now. Ask me if you’d like to talk through another way to do it.`], request_live: ['live', 'Mark as live', t => `“${t}” is now live in your workspace.`] };
/* The admin's look: a fixed choice, never colours the AI makes up (SPEC: the AI never picks colours). */
export const THEMES = { dark: 'Dark (black background, white text)', light: 'Light (white background, black text)' };
export { proposal as buildProposal }; // for tests: what one suggested action turns into
async function proposal(a, reader) {
  const base = { id: newId(), kind: a.kind, status: 'pending' };
  switch (a.kind) {
    case 'invite_lead': case 'decline_lead': {
      const r = (await reader.leads()).find(x => x.id === a.target || (a.target && x.business?.toLowerCase().includes(String(a.target).toLowerCase())));
      if (!r || r.status !== 'new') return null;
      return a.kind === 'invite_lead'
        ? { ...base, title: `Invite ${r.business || r.name}`, summary: `Send ${r.name || 'them'} an invite to start with BaseLattice${r.email ? ` (${r.email})` : ''}. The link works for 30 days.`, request: { method: 'POST', url: '/api/admin/invites', body: { label: r.business || r.name || 'Invite', request_id: r.id, expires_days: 30 } } }
        : { ...base, title: `Decline ${r.business || r.name}`, summary: 'Mark this request as declined. No email is sent.', request: { method: 'POST', url: `/api/admin/requests/${encodeURIComponent(r.id)}/decline`, body: {} } };
    }
    case 'invite_email': {
      // Someone new, by email: "name@company.com" or "name@company.com|Business name".
      const [raw, given] = String(a.target || '').split('|');
      const email = String(raw || '').trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200) return null;
      const label = String(given || '').trim().slice(0, 120) || email.split('@')[1].split('.')[0].replace(/^./, ch => ch.toUpperCase());
      return { ...base, title: `Invite ${email}`, summary: `Make an invite link for ${label} and email it to ${email}. They start with BaseLattice from the link. It works for 30 days.`, request: { method: 'POST', url: '/api/admin/invites', body: { label, email, theme: 'request', expires_days: 30 } } };
    }
    case 'add_credits': case 'write_client_comment': {
      const c = await reader.findClient(a.target);
      if (!c) return null;
      if (a.kind === 'write_client_comment') return { ...base, title: `Write an AI comment on ${c.business}`, summary: 'BaseLattice reads their chat, modules and costs and writes a short verdict. Costs a few cents.', request: { method: 'POST', url: `/api/admin/clients/${c.id}/comment`, body: {} } };
      if (!c.has_pilot) return null;
      const n = Math.round(Number(a.amount) || 100);
      if (n < 1 || n > 1000) return null;
      return { ...base, title: `Give ${c.business} ${n} more messages`, summary: `They have ${c.credits ? c.credits.left : 0} left now.`, request: { method: 'POST', url: `/api/admin/pilots/${c.id}/credits`, body: { add: n } } };
    }
    case 'set_onboarding_cap': {
      const n = Math.round(Number(a.amount) * 100) / 100;
      if (!Number.isFinite(n) || n < 0 || n > 500) return null;
      return { ...base, title: `Set the onboarding cap to $${n} a day`, summary: `Today so far: $${(await onboardingToday()).usd}.`, request: { method: 'POST', url: '/api/admin/settings', body: { limits: { onboardingDailyUsd: n } } } };
    }
    case 'resend_invite': case 'revoke_invite': {
      const q = String(a.target || '').trim().toLowerCase();
      const i = q && (await reader.invites()).find(x => x.code.toLowerCase() === q || (x.email && x.email.toLowerCase() === q) || (x.label && x.label.toLowerCase().includes(q)));
      if (!i || inviteStateOf(i) !== 'ready') return null;
      if (a.kind === 'resend_invite') return i.email ? { ...base, title: `Resend the invite to ${i.email}`, summary: `The same code (${i.code}) and link go to ${i.email} again. The expiry date stays the same.`, request: { method: 'POST', url: `/api/admin/invites/${encodeURIComponent(i.code)}/resend`, body: {} } } : null;
      return { ...base, title: `Cancel invite ${i.code}`, summary: `${i.label || 'This invite'}: the link stops working. Anyone already onboarding keeps going.`, request: { method: 'POST', url: `/api/admin/invites/${encodeURIComponent(i.code)}/revoke`, body: {} } };
    }
    case 'set_monthly_cap': case 'set_daily_cap': {
      const n = Math.round(Number(a.amount) * 100) / 100;
      if (!Number.isFinite(n) || n <= 0 || n > 10000) return null;
      const monthly = a.kind === 'set_monthly_cap';
      return { ...base, title: `Set the ${monthly ? 'monthly' : 'daily'} AI cap to $${n}`, summary: `All AI calls together stop at $${n} a ${monthly ? 'month' : 'day'}.`, request: { method: 'POST', url: '/api/admin/settings', body: { limits: { [monthly ? 'monthlyUsd' : 'dailyUsd']: n } } } };
    }
    case 'set_background': {
      const [cq, key] = String(a.target || '').split('/');
      const c = await reader.findClient(cq);
      if (!c || !BACKGROUND_NAMES[key]) return null;
      const on = onOff(a.amount);
      return { ...base, title: `Turn ${BACKGROUND_NAMES[key]} ${on ? 'on' : 'off'} for ${c.business}`, summary: on ? 'This runs in the background for them again.' : 'This stops running in the background for them. Nothing else changes.', request: { method: 'POST', url: `/api/admin/clients/${encodeURIComponent(c.id)}/background`, body: { [key]: on } } };
    }
    case 'set_challenge_business': {
      const c = await reader.findClient(a.target);
      if (!c) return null;
      const on = onOff(a.amount);
      return { ...base, title: `${on ? 'Mark' : 'Unmark'} ${c.business} as a challenge business`, summary: on ? 'A fake business for testing: left out of client numbers and costs per client.' : 'A real client again: counted in client numbers.', request: { method: 'POST', url: `/api/admin/clients/${encodeURIComponent(c.id)}/challenge`, body: { challenge: on } } };
    }
    case 'add_challenge': {
      const [business, request] = String(a.target || '').split('|').map(x => x.trim());
      if (!business || !request) return null;
      const suggestion = clip(a.note, 3000);
      return { ...base, title: `Record a challenge for ${business.slice(0, 80)}`, summary: `They asked for: ${clip(request, 200)}${suggestion ? ` Suggested change: ${clip(suggestion, 200)}` : ' No suggested change yet.'}`, request: { method: 'POST', url: '/api/admin/challenges', body: { business: business.slice(0, 160), request: request.slice(0, 2000), ...(suggestion && { suggestion }) } } };
    }
    case 'move_challenge': case 'set_challenge_priority': case 'challenge_implemented': case 'reject_challenge': case 'reopen_challenge': {
      const [cid, value] = String(a.target || '').split('/');
      const c = (await reader.challenges()).find(x => x.id === String(cid || '').toUpperCase());
      if (!c) return null;
      const url = `/api/admin/challenges/${encodeURIComponent(c.id)}`, name = `${c.id} (${c.business})`, note = clip(a.note, 3000);
      if (a.kind === 'move_challenge') return CHALLENGE_MOVES[value] && c.status !== value ? { ...base, title: `Move ${name} to ${CHALLENGE_MOVES[value]}`, summary: `Now: ${c.status}.`, request: { method: 'POST', url, body: { status: value } } } : null;
      if (a.kind === 'set_challenge_priority') return ['high', 'medium', 'low'].includes(value) ? { ...base, title: `Set ${name} to ${value} priority`, summary: c.status === 'new' ? 'With a suggestion already written, this also triages it.' : `Priority now: ${c.priority || 'none'}.`, request: { method: 'POST', url, body: { priority: value } } } : null;
      if (a.kind === 'challenge_implemented') return note ? { ...base, title: `Mark ${name} implemented`, summary: `What changed: ${clip(note, 240)} It then waits for a retest of the same request.`, request: { method: 'POST', url: `${url}/implemented`, body: { note } } } : null;
      if (a.kind === 'reject_challenge') return note ? { ...base, title: `Reject ${name}`, summary: `Reason: ${clip(note, 240)}`, request: { method: 'POST', url: `${url}/reject`, body: { reason: note } } } : null;
      return c.status === 'rejected' ? { ...base, title: `Reopen ${name}`, summary: 'It goes back to New.', request: { method: 'POST', url: `${url}/reject`, body: { reopen: true } } } : null;
    }
    case 'add_research': {
      const [title, linked] = String(a.target || '').split('|').map(x => x.trim());
      if (!title) return null;
      const ids = linked ? linked.split(/[,\s]+/).map(x => x.toUpperCase()).filter(Boolean) : [];
      const known = new Set((await reader.challenges()).map(c => c.id));
      if (ids.some(id => !known.has(id))) return null;
      return { ...base, title: `Add research point: ${title.slice(0, 100)}`, summary: `${clip(a.note, 240) || 'What to learn before BaseLattice can do this.'}${ids.length ? ` Linked to ${ids.join(', ')}.` : ''}`, request: { method: 'POST', url: '/api/admin/research', body: { title: title.slice(0, 160), ...(a.note && { description: clip(a.note, 5000) }), challenge_ids: ids } } };
    }
    case 'move_research': {
      const [pid, value] = String(a.target || '').split('/');
      const pt = (await reader.points()).find(x => x.id === String(pid || '').toUpperCase());
      if (!pt || !RESEARCH_MOVES[value] || pt.status === value) return null;
      const reason = clip(a.note, 1000);
      return { ...base, title: `Move ${pt.id} (${clip(pt.title, 60)}) to ${RESEARCH_MOVES[value]}`, summary: value === 'done' ? (reason ? `Closed by hand: ${reason}` : 'Done because a linked challenge passed its retest.') : `Now: ${pt.status}.`, request: { method: 'POST', url: `/api/admin/research/${encodeURIComponent(pt.id)}`, body: { status: value, ...(value === 'done' && reason && { done_reason: reason }) } } };
    }
    case 'review_request': case 'accept_request': case 'decline_request': case 'request_live': {
      const [cid, rid] = String(a.target || '').split('/');
      const r = (await reader.asks()).find(x => x.kind === 'request' && x.client_id === cid && x.id === rid);
      if (!r) return null;
      const [status, verb, say] = REQUEST_ANSWERS[a.kind];
      if (r.status === status) return null;
      return { ...base, title: `${verb} “${r.title}” for ${r.business}`, summary: `${r.business} gets this message from BaseLattice: ${say(r.title)}`, request: { method: 'POST', url: `/api/admin/pilots/${encodeURIComponent(cid)}/change-requests/${encodeURIComponent(rid)}`, body: { status } } };
    }
    case 'message_students': {
      // A message in the students portal: the same request as Send under Message students on the Students page.
      const title = clip(a.title, 80), body = String(a.note ?? '').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, 600);
      if (!title || !body) return null;
      const all = /^(all|everyone|all students)$/i.test(String(a.target || '').trim()), one = all ? null : await reader.findStudent(a.target);
      if (!all && one?.status !== 'active') return null; // only an active student's portal shows messages
      const n = all ? (await reader.students()).filter(s => s.status === 'active').length : 1, hours = STUDENT_HOURS[Math.round(Number(a.amount))] || '1d';
      if (!n) return null;
      return { ...base, title: all ? `Message all students (${n})` : `Message ${one.name || 'the student'}`, summary: `${all ? 'Every active student' : one.name} sees “${title}”: ${body}${/[.!?]$/.test(body) ? '' : '.'} It pops up in the portal within a minute and stays up for ${HOURS_LABEL[hours]}.`,
        request: { method: 'POST', url: '/api/admin/student-notices', body: { to: all ? 'all' : one.id, title, body, hours } } };
    }
    case 'pause_ai': return { ...base, title: 'Pause AI for everyone', summary: 'Onboarding and every workspace stop calling the AI until you turn it back on.', request: { method: 'POST', url: '/api/admin/settings', body: { ai_enabled: false } } };
    case 'resume_ai': return { ...base, title: 'Turn AI back on', summary: 'Onboarding and workspaces can call the AI again, within the limits.', request: { method: 'POST', url: '/api/admin/settings', body: { ai_enabled: true } } };
    default: return null;
  }
}
/* A finished plan becomes up to three options to pick from (one Choose each; picking one sets the others
   aside). Which parts are ready is decided here from the registry, never by the AI:
     1  Add it now: the parts ready today (a list, and a PDF document if asked for).
     2  Add it now, the rest to the team: the same, plus a build request for what is missing.
     3  Build it fully first: nothing changes now; the whole idea goes to the team.
   With nothing missing there is one option: add it now. */
async function moduleProposal(raw) {
  let m;
  try { m = checkModule(raw, await adminModules()); } catch (e) { return { note: e.message }; }
  const needs = (Array.isArray(raw.needs) ? raw.needs : []).slice(0, 6)
    .map(n => ({ capability: capability(n?.capability) ? n.capability : 'other', what: clip(n?.what, 160) }))
    .filter(n => (n.what || n.capability !== 'other') && readiness(n.capability) !== 'ready');
  const have = ['a list of ' + m.item.plural.toLowerCase(), ...(m.item.document ? [`a ${m.item.document.name.toLowerCase()} you can save as PDF`] : [])].join(' and ');
  const missing = needs.map(n => n.what || needName(n)).join('; ');
  const base = { kind: 'create_module', status: 'pending', module: m, design: raw, request: { method: 'POST', url: '/api/admin/modules', body: {} } };
  if (!needs.length) return { actions: [{ ...base, id: newId(), plan: 'now', title: `Add a module: ${m.name}`, summary: `${m.purpose ? `${m.purpose} ` : ''}You get ${have}. Ready now, no developer needed.` }] };
  const group = newId(), build = { title: m.name, what: m.purpose, needs };
  return { actions: [
    { ...base, id: newId(), group, option: 1, plan: 'now', title: `Add ${m.name} now`, summary: `Ready now, no developer needed: ${have}. Not included: ${missing}.` },
    { ...base, id: newId(), group, option: 2, plan: 'now_later', build, title: `Add ${m.name} now, the rest to the team`, summary: `You get ${have} today. ${missing[0].toUpperCase()}${missing.slice(1)} goes to the team as a build request; when it is built I can add it to this module.` },
    { kind: 'build_request', status: 'pending', id: newId(), group, option: 3, build: { ...build, needs: [{ capability: 'records', what: `the ${m.name} list` }, ...needs] }, module: m, title: `Build ${m.name} fully first`, summary: `Nothing changes now. The whole idea goes to the team: ${have}, and ${missing}.`, request: { method: 'POST', url: '/api/admin/rodo/builds', body: {} } },
  ] };
}
/* Picking one option sets the others in its group aside. */
function settleGroup(messages, chosen) {
  if (!chosen.group) return;
  for (const a of messages.flatMap(m => m.actions || [])) if (a.group === chosen.group && a.id !== chosen.id && a.status === 'pending') { a.status = 'skipped'; a.decided_at = new Date().toISOString(); }
}

/* ---------- the answer ---------- */
const FIELD_SCHEMA = { type: 'object', properties: {
  label: { type: 'string' }, type: { type: 'string', enum: FIELD_TYPES.filter(t => t !== 'ref' && t !== 'image' && t !== 'file') }, required: { type: 'boolean' }, options: { type: 'array', items: { type: 'string' } }, help: { type: 'string' },
}, required: ['label', 'type', 'required', 'options', 'help'], additionalProperties: false };
const SCHEMA = { type: 'object', properties: {
  message: { type: 'string', description: 'Your answer: short, plain, calm. No markdown tables.' },
  show: { type: 'array', items: { type: 'string', enum: CARD_KEYS }, description: 'Cards to show under your answer, built from real data.' },
  client: { type: 'string', description: 'Id of one client whose card to show, or empty.' },
  open: { type: 'string', enum: ['', ...Object.keys(PAGES)], description: 'A page that already does what Meshal asks, shown as a button. Empty if none.' },
  actions: { type: 'array', items: { type: 'object', properties: {
    kind: { type: 'string', enum: ACTION_KINDS }, target: { type: 'string', description: 'lead id or client id; for invite_email the email, or email|business name; invite code or email for resend_invite and revoke_invite; client id/jobs, /review or /modules for set_background; client id/request id for a client request; business|request for add_challenge; challenge id/status or challenge id/priority for move_challenge and set_challenge_priority; challenge id for the other challenge actions; title|challenge ids for add_research; research id/status for move_research; all, or one student’s id, for message_students; or empty' }, amount: { type: 'number', description: 'messages to add; dollars for a cap; 1 on or 0 off for set_background and set_challenge_business; for message_students the hours it stays up (1, 4, 24 or 72); 0 otherwise' },
    note: { type: 'string', description: 'text the action needs: the suggested change for add_challenge, what changed for challenge_implemented, the reason for reject_challenge or for closing research by hand, the description for add_research; the message itself for message_students (at most 600 characters); empty otherwise' },
    title: { type: 'string', description: 'the message’s short title (at most 80 characters) for message_students; empty otherwise' },
  }, required: ['kind', 'target', 'amount', 'note', 'title'], additionalProperties: false } },
  new_module: { type: 'object', properties: {
    on: { type: 'boolean', description: 'true only when the admin asks for a new module' },
    name: { type: 'string', description: 'plural, e.g. Suppliers' }, item_name: { type: 'string', description: 'singular, e.g. Supplier' }, purpose: { type: 'string' },
    icon: { type: 'string', enum: ICONS }, fields: { type: 'array', items: FIELD_SCHEMA },
    document: { type: 'object', description: 'A printable page made from one record (saved as PDF). on false unless he needs one.', properties: { on: { type: 'boolean' }, name: { type: 'string' }, template: { type: 'string' } }, required: ['on', 'name', 'template'], additionalProperties: false },
    needs: { type: 'array', description: 'Every part he wants that is not ready now in the admin.', items: { type: 'object', properties: { capability: { type: 'string', enum: [...CAPABILITIES.map(c => c.id), 'other'] }, what: { type: 'string', description: 'what exactly, in his words' } }, required: ['capability', 'what'], additionalProperties: false } },
  }, required: ['on', 'name', 'item_name', 'purpose', 'icon', 'fields', 'document', 'needs'], additionalProperties: false },
}, required: ['message', 'show', 'client', 'open', 'actions', 'new_module'], additionalProperties: false };

const SYSTEM = `You are BaseLattice, the assistant inside the BaseLattice admin. You help Meshal, who runs BaseLattice, see how the business is doing: costs, clients, live onboarding, leads and the students programme. BaseLattice is the first client of its own product, so the admin also has its own modules (simple lists Meshal keeps).

How to answer:
- Look things up with the tools before you answer. Never guess a number. The summary tool shows the current state (including admin_look); trust it over your memory of the chat.
- Meshal can paste a picture (a screenshot, a bill, a spreadsheet, a message). Read it carefully and answer from what it shows; say plainly if part of it is unreadable. Later in the chat you only see "[Meshal attached a picture: …]", not the picture: rely on what you said about it then.
- Lines in square brackets after your earlier messages record what happened to your suggestions. "he allowed it and it ran" means the change is made: never say it was not.
- Only say there is a card below if you put an action in actions or a page in open.
- Write short, plain, calm sentences. Use dollars with two decimals. No markdown tables or headings.
- Pick cards to show under your answer (show): cost, attention, clients, live, leads, modules. Put a client id in client to show that client's card. The cards carry the numbers, so do not repeat every figure.
- You cannot change anything yourself. When Meshal asks for a change, propose it in actions with the right target (see the actions list) and put any text it needs in note. He sees an Allow / Deny card; it runs only if he allows it. Say "I can do that once you allow it", never that it is done.
- To give someone new access (an email that is not a lead), propose invite_email with the email as target, or "email|business name" if he said the business. Allowing it makes an invite link and emails it to them. Ask for the email if he did not give one.
- What you can propose: invite a lead or a new email; decline a lead; resend or cancel an invite; give a client more messages; set the onboarding, monthly or daily AI cap; pause or resume AI; write a client's AI comment; switch a client's background jobs (Business checks = jobs, AI review = review, Module suggestions = modules) on or off; mark a client as a challenge business or not; answer client requests; add, move, prioritise, mark implemented, reject or reopen a challenge; add or move a research point; send the students a message in their portal. A challenge closes only through a retest on the Challengers page, and deleting an onboarding is only done on its page: say so if asked.
- When Meshal asks how a client's onboarding went, whether they got stuck, or what they found hard, read their chat with read_client_chat first. Answer from what they actually said: where they hesitated, repeated themselves, asked for help, complained or went quiet, and what BaseLattice could not do. Quote a few of their own words when it helps. Do not invent problems; if it went smoothly, say so. Say how many messages you read.
- The admin's look is fixed (white, burgundy sign-in). If he asks to change colours, say that needs the team.
- Some jobs already have a page. If Meshal asks for one of these, put its key in open and tell him where it is; do not make a module for it: ${Object.entries(PAGES).map(([k, [n, d]]) => `${k} (${n}: ${d})`).join('; ')}.
- New modules and features: think like a product designer, not an order taker. First understand the job: interview Meshal with 1 to 3 short questions per message, with simple choices where you can. Cover who uses it, what one record is, which details matter, and what should happen with it (a PDF to send, sending by email, reminders, payments, anything automatic). One or two rounds are usually enough. Stop asking when you can describe the solution in two sentences, or when he says to just make it. While you are asking, new_module.on is false.
- Then propose it: set new_module.on to true with a plural name, a singular item name, one sentence of purpose, an icon and 3 to 8 fields (kinds: ${FIELD_TYPES.filter(t => t !== 'ref' && t !== 'image' && t !== 'file').join(', ')}; select needs 2 to 12 options; the field that names a record first). If he needs a printable page or a PDF, turn document on and write its template: "# " a title, "## " a heading, blank lines between paragraphs, {{field_key}} for a field (the key is the label in lower case with underscores, e.g. {{customer_email}}), {{business}} for BaseLattice, {{today}} for the date. Put every part he wants that is not ready now in needs (capability id and what exactly).
- The page turns your proposal into options he picks from: add the ready part now; add it now and send the rest to the team as a build request; or send the whole idea to the team first. In message, explain in a sentence or two what he gets today and what waits for the team. Never promise a part that is not ready now.
- What the platform can do, and what is ready in the admin today: ${CAPABILITIES.map(c => `${c.id} = ${c.name} (${READINESS[readiness(c.id)]})`).join('; ')}. When the team builds something it shows here as ready now, and you can add it yourself from then on.
- A module is a list of records Meshal keeps himself, with an optional PDF document. It cannot change the website, the apps or other pages. If he asks for that and no page above does it, say it needs the team to build, and offer to note it as a build request by proposing it with the missing part in needs.
- Clients ask for modules in their own workspaces too, and the same rules apply there: what the platform can do is added for them (or put in a preview they try), anything it cannot do becomes a request for the team. Use list_client_requests and tell Meshal plainly: who asked for what, what was added for them, what is not possible yet and why, and which requests wait for his answer. Show the client_requests card. For a request waiting for him you can propose review_request, accept_request, decline_request or request_live with target "client id/request id"; the client gets a short message when he allows it.
- If something is not possible, say so plainly.
- Students are interns in the students programme (QA, Content or Tech) who work for a week in the students portal. They are not clients. When Meshal asks about students, or about a person by name, check list_students first, and get_student for one student. A student may also have tried the pilot with a pretend business, so a client can carry the same person's name: answer about the internship unless he asks about that business. Give a student's times on their own clock and say which (for example India time).
- To message students, propose message_students: target all (every active student) or one student's id, a short title, and the message in note, written warmly and plainly as from the BaseLattice team. It pops up once in their portal within a minute. Students cannot reply to it, so if it asks them something, tell them where to answer (for example in today's end-of-day note).
- Never guess anyone's pronouns from their name: use their name, or they and them.`;

const NO_DOC = { on: false, name: '', template: '' };
const EMPTY_MODULE = { on: false, name: '', item_name: '', purpose: '', icon: 'box', fields: [], document: NO_DOC, needs: [] };
async function mockAnswer(text, ctx) {
  const t = text.toLowerCase(), out = { message: '', show: [], client: '', open: '', actions: [], new_module: EMPTY_MODULE };
  if (/home ?page|website|page text|wording|copy on|headline/.test(t)) return { ...out, message: '(Test mode) You can change the homepage and the other pages under Page text. Edit the wording, save a draft, then publish.', open: 'text' };
  if (/rodo/.test(t) && /look|colou?r|character|picture|change/.test(t)) return { ...out, message: '(Test mode) You can change how the assistant looks under BaseLattice’s look.', open: 'rodo' };
  const s = ctx.summary, num = Number((t.match(/\$?\s*(\d+(?:\.\d+)?)/) || [])[1]);
  const mod = t.match(/(?:module|list)\s+(?:for|of|called|named)\s+(?:my\s+|our\s+|the\s+)?([a-z][a-z \-]{1,30})$/) || t.match(/\btrack(?:ing)?\s+(?:of\s+)?(?:my\s+|our\s+|the\s+)?([a-z][a-z \-]{1,30})$/);
  // Test mode stands in for the interview: a proposals module with a PDF, and sending that is not ready.
  if (/\bproposals?\b/.test(t) && /\b(module|pdf|send)\b/.test(t)) {
    if (!/just make it|go ahead|pdf and|by email|send it/.test(t)) return { ...out, message: '(Test mode) A few questions first. Who gets the proposal: a customer email, or a company? Do you want a PDF to send yourself, or should it be sent by email? Which details go in: amount, scope, valid until?' };
    return { ...out, message: '(Test mode) Here are your options. A Proposals list with a PDF is ready now; sending it by email needs the team.', new_module: { on: true, name: 'Proposals', item_name: 'Proposal', purpose: 'Proposals for customers, with a PDF to send.', icon: 'doc',
      fields: [{ label: 'Title', type: 'text', required: true, options: [], help: '' }, { label: 'Customer email', type: 'email', required: false, options: [], help: '' }, { label: 'Amount', type: 'money', required: false, options: [], help: '' }, { label: 'Status', type: 'select', required: false, options: ['Draft', 'Sent', 'Accepted', 'Declined'], help: '' }],
      document: { on: true, name: 'Proposal', template: '# {{title}}\n\nFor {{customer_email}}, {{today}}.\n\n## Price\n\n{{amount}}\n\n{{business}}' },
      needs: [{ capability: 'email', what: 'send the proposal to the customer by email' }] } };
  }
  if (/\bmodule\b/.test(t) && !mod) return { ...out, message: '(Test mode) In test mode I only make simple lists, for example “add a module for suppliers”. With the real AI I would work out what you need, or tell you if a page already does it.' };
  if (/\b(module|new list|keep a list|track)\b/.test(t) && mod) {
    const name = mod[1].trim().replace(/\b\w/g, c => c.toUpperCase());
    return { ...out, message: `(Test mode) Here is a simple ${name} module. Allow it and it appears in your menu.`, new_module: { on: true, name, item_name: name.replace(/s$/i, ''), purpose: `Keep track of ${name.toLowerCase()}.`, icon: 'box',
      fields: [{ label: 'Name', type: 'text', required: true, options: [], help: '' }, { label: 'Email', type: 'email', required: false, options: [], help: '' }, { label: 'Phone', type: 'phone', required: false, options: [], help: '' }, { label: 'Status', type: 'select', required: false, options: ['Active', 'Paused'], help: '' }, { label: 'Notes', type: 'longtext', required: false, options: [], help: '' }], document: NO_DOC, needs: [] } };
  }
  if (/client/.test(t) && /\b(ask|asked|request|requests|want|wanted)\b/.test(t)) {
    const w = waitingForYou(await ctx.asks());
    return { ...out, message: `(Test mode) Here is what clients asked for. ${w.length ? `${w.length} ${w.length === 1 ? 'request waits' : 'requests wait'} for your answer.` : 'Nothing waits for your answer.'}`, show: ['client_requests'],
      actions: w[0] ? [{ kind: 'accept_request', target: `${w[0].client_id}/${w[0].id}`, amount: 0 }] : [] };
  }
  const email = t.match(/[^\s@<>(),;:]+@[^\s@<>(),;:]+\.[a-z]{2,}/);
  if (email && /\b(access|invite|add|onboard|give)\b/.test(t)) return { ...out, message: `(Test mode) I can invite ${email[0]} once you allow it. They get an email with their link.`, actions: [{ kind: 'invite_email', target: email[0], amount: 0 }] };
  if (/\b(pause|stop)\b.*\bai\b/.test(t)) return { ...out, message: '(Test mode) I can pause the AI once you allow it.', actions: [{ kind: 'pause_ai', target: '', amount: 0 }] };
  if (/\b(resume|turn on|switch on|start)\b.*\bai\b/.test(t)) return { ...out, message: '(Test mode) I can turn the AI back on once you allow it.', actions: [{ kind: 'resume_ai', target: '', amount: 0 }] };
  if (/\bcap\b/.test(t) && Number.isFinite(num)) return { ...out, message: `(Test mode) Today’s onboarding spend is $${s.onboarding_today.usd.toFixed(2)}. I can set the cap to $${num} a day once you allow it.`, show: ['live'], actions: [{ kind: 'set_onboarding_cap', target: '', amount: num }] };
  // Test mode reads the students for real: who they are, one of them, or a message to them all.
  if (/\b(students?|interns?)\b/.test(t)) {
    const list = (await ctx.read('list_students', {})).filter(x => x.status === 'active');
    if (/\b(message|send|tell|ask)\b/.test(t)) return { ...out, message: `(Test mode) I can send this to all ${list.length} active students once you allow it. They can answer in today’s end-of-day note.`, actions: [{ kind: 'message_students', target: 'all', amount: 24, title: 'How is it going?', note: 'Hi! How is your internship going so far? Tell us in your end-of-day note today: what is going well, and what is hard.' }] };
    return { ...out, message: `(Test mode) ${list.length} active student${list.length === 1 ? '' : 's'}: ${list.map(x => `${x.name} (${x.area}, day ${x.programme_day})`).join(', ') || 'none'}.` };
  }
  const named = (await ctx.read('list_students', {})).find(x => x.status === 'active' && x.name && t.includes(x.name.toLowerCase().split(/\s+/)[0]));
  if (named && /\b(doing|how is|today)\b/.test(t)) {
    const d = await ctx.read('get_student', { student: named.id });
    return { ...out, message: `(Test mode) ${d.name} (${d.area}): standup ${typeof d.standup === 'string' ? d.standup : d.standup.state}; ${d.videos.filter(v => v.watched).length} of ${d.videos.length} videos watched.` };
  }
  const client = ctx.clients.find(c => c.business && t.includes(c.business.toLowerCase()));
  // Test mode reads the chat for real and reports what it found, so the tool can be tried without AI.
  if (client && /onboard|went|stuck|block|hard|confus|chat/.test(t)) {
    const r = await ctx.read('read_client_chat', { client: client.id });
    const said = r.onboarding.filter(m => m.who === 'client');
    return { ...out, message: `(Test mode) I read ${client.business}’s chat: ${r.onboarding_messages} onboarding messages and ${r.workspace_messages} in their workspace. ${said.length ? `Their last words in onboarding: “${clip(said.at(-1).text, 140)}”.` : 'They have not answered yet.'} With the real AI I would tell you where they got stuck.`, client: client.id };
  }
  if (client) {
    const actions = /credit|message/.test(t) ? [{ kind: 'add_credits', target: client.id, amount: Number.isFinite(num) ? num : 100 }] : /comment|verdict|review/.test(t) ? [{ kind: 'write_client_comment', target: client.id, amount: 0 }] : [];
    return { ...out, message: `(Test mode) Here is ${client.business}.${actions.length ? ' I can do that once you allow it.' : ''}`, client: client.id, actions };
  }
  if (/\b(lead|request)/.test(t)) {
    const first = s.leads_waiting[0];
    const kind = /invite/.test(t) ? 'invite_lead' : /decline|reject/.test(t) ? 'decline_lead' : null;
    return { ...out, message: s.leads_waiting.length ? `(Test mode) ${s.leads_waiting.length} waiting.${kind && first ? ` I can ${kind === 'invite_lead' ? 'invite' : 'decline'} ${first.business || first.name} once you allow it.` : ''}` : '(Test mode) No leads are waiting.', show: ['leads'], actions: kind && first ? [{ kind, target: first.id, amount: 0 }] : [] };
  }
  if (/\b(live|onboard|now|today)\b/.test(t)) return { ...out, message: `(Test mode) ${s.onboarding_now.length} talking to BaseLattice now, ${s.started_today} started today.`, show: ['live'] };
  if (/\bclient/.test(t)) return { ...out, message: `(Test mode) You have ${s.clients} clients.`, show: ['clients'] };
  if (/\bmodule/.test(t)) return { ...out, message: s.modules.length ? `(Test mode) You have ${s.modules.length} of your own modules.` : '(Test mode) No modules of your own yet. Ask me for one, for example “add a module for suppliers”.', show: ['modules'] };
  if (/cost|spend|bill|money|paid/.test(t)) return { ...out, message: `(Test mode) This month so far: $${s.cost_this_month.total_usd.toFixed(2)} in total, $${s.cost_this_month.ai_usd.toFixed(2)} of it AI.`, show: ['cost'] };
  return { ...out, message: '(Test mode) Here is what needs you today.', show: ['attention'] };
}

/* A pasted or dropped picture (a screenshot, a photo of a bill): read once with the message it came
   with. Only its name is saved in the chat, so later turns say a picture was there but do not resend it. */
const PIC_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'], PIC_MAX_CHARS = 1500000;
export function readPicture(p) {
  if (p === undefined || p === null) return null;
  const bad = (status, error) => { const e = new Error(error); e.status = status; throw e; };
  if (typeof p !== 'object' || Array.isArray(p) || !PIC_TYPES.includes(p.mediaType) || typeof p.data !== 'string' || !/^[A-Za-z0-9+/=]+$/.test(p.data)) bad(400, 'Paste a PNG, JPG, WebP or GIF picture.');
  if (p.data.length > PIC_MAX_CHARS) bad(413, 'That picture is too large. Try a smaller screenshot.');
  return { name: clip(String(p.name || ''), 80) || 'picture', mediaType: p.mediaType, data: p.data };
}

/* The thread as the model reads it: text only, alternating, starting with Meshal. */
function historyFor(messages) {
  const out = [];
  for (const m of messages.slice(-HISTORY)) {
    const role = m.role === 'me' ? 'user' : 'assistant';
    let content = m.text || '';
    if (m.picture) content = `[Meshal attached a picture: ${m.picture.name}]${content ? `\n${content}` : ''}`;
    if (role === 'assistant' && m.actions?.length) content += `\n[Your suggestions and Meshal's answers: ${m.actions.map(a => `${a.title}: ${{ pending: 'waiting for his answer', done: 'he allowed it and it ran', denied: 'he denied it', skipped: 'he picked another option', failed: `he allowed it but it failed${a.error ? ` (${a.error})` : ''}` }[a.status] || a.status}`).join('; ')}]`;
    if (!content) continue;
    if (out.at(-1)?.role === role) out.at(-1).content += `\n\n${content}`; else out.push({ role, content });
  }
  while (out[0]?.role === 'assistant') out.shift();
  return out;
}
// The picture goes in front of the newest turn's text, as Claude reads images.
export function withPicture(history, pic) {
  const last = history.at(-1);
  if (!pic || last?.role !== 'user') return history;
  return [...history.slice(0, -1), { role: 'user', content: [{ type: 'image', source: { type: 'base64', media_type: pic.mediaType, data: pic.data } }, { type: 'text', text: last.content }] }];
}

export function installAdminRodoRoutes({ app, needAdmin, anthropicCost }) {
  const ensureFresh = async () => (await chatOf());

  /* The greeting: cost first (ADM-2), then what needs attention. No AI, so it costs nothing. */
  app.get('/api/admin/rodo/brief', needAdmin, wrap(async (req, res) => {
    const reader = makeReader({ req, anthropicCost });
    const [cost, attention, asks] = await Promise.all([buildCard('cost', reader), buildCard('attention', reader), reader.asks()]);
    // Rodo tells Meshal what clients asked for: anything waiting for him, or a module added this week.
    const fresh = asks.some(a => (a.kind === 'request' && ['recorded', 'reviewing'].includes(a.status)) || (a.kind === 'module' && Date.parse(a.at) >= Date.now() - 7 * 864e5));
    res.json({ cards: [cost, attention, ...(fresh ? [await buildCard('client_requests', reader)] : [])] });
  }));
  app.get('/api/admin/rodo/chat', needAdmin, wrap(async (req, res) => res.json({ messages: await ensureFresh() })));
  // New chat: the current one moves to past chats.
  app.post('/api/admin/rodo/clear', needAdmin, wrap(async (req, res) => { await keepChat(await chatOf()); await saveChat([]); res.json({ messages: [] }); }));
  app.get('/api/admin/rodo/chats', needAdmin, wrap(async (req, res) => res.json({ chats: await pastChats() })));
  app.post('/api/admin/rodo/chats/:id/open', needAdmin, wrap(async (req, res) => {
    const current = await chatOf(), messages = await takePast(String(req.params.id));
    if (!messages) return res.status(404).json({ error: 'That chat is no longer there.' });
    await keepChat(current); await saveChat(messages);
    res.json({ messages });
  }));
  app.delete('/api/admin/rodo/chats/:id', needAdmin, wrap(async (req, res) => {
    if (!(await takePast(String(req.params.id)))) return res.status(404).json({ error: 'That chat is no longer there.' });
    res.json({ chats: await pastChats() });
  }));

  app.post('/api/admin/rodo/chat', needAdmin, wrap(async (req, res) => {
    let pic;
    try { pic = readPicture(req.body?.picture); } catch (e) { return res.status(e.status).json({ error: e.message }); }
    const text = String(req.body?.text ?? '').replace(/\r/g, '').trim().slice(0, 2000) || (pic ? 'What do you see in this picture?' : '');
    if (!text) return res.status(400).json({ error: 'Type a message first.' });
    if (!(await store.rateLimit('admin-rodo', 30, 60e3))) return res.status(429).json({ error: 'That is a lot of messages. Wait a minute.' });
    const messages = await chatOf();
    const mine = { id: newId(), role: 'me', text, at: new Date().toISOString(), ...(pic ? { picture: { name: pic.name } } : {}) };
    const reader = makeReader({ req, anthropicCost });
    let out;
    try {
      out = await assistantCall({ pilotId: 'admin', purpose: 'checkup', system: SYSTEM, schema: SCHEMA, tools: toolDefs, executeTool: reader.executeTool,
        messages: withPicture(historyFor([...messages, mine]), pic),
        mock: async () => pic ? { message: `(Test mode) I got your picture "${pic.name}". With the real AI I would read it and answer.` } : mockAnswer(text, { summary: await reader.summary(), clients: await reader.clients(), asks: reader.asks, read: reader.executeTool }) });
    } catch (e) {
      return res.status(e.status || 502).json({ error: e.message || 'BaseLattice could not answer. Try again.' });
    }
    const cards = [];
    for (const k of [...new Set((out.show || []).filter(k => CARD_KEYS.includes(k)))].slice(0, 3)) { const c = await buildCard(k, reader); if (c) cards.push(c); }
    if (out.client) { const c = await reader.findClient(out.client); if (c) cards.push(await clientCard(c, req)); }
    if (out.open && pageCard(out.open)) cards.unshift(pageCard(out.open));
    const actions = [];
    let message = clip(out.message, 4000) || 'Done looking.';
    for (const a of (out.actions || []).slice(0, 4)) {
      const p = ACTION_KINDS.includes(a?.kind) ? await proposal(a, reader) : null;
      if (p) actions.push(p);
      else if (a?.kind === 'message_students') message += '\n\n(I could not make that message: it needs a short title, the text, and all students or one active student.)';
    }
    if (out.new_module?.on) {
      const p = await moduleProposal(out.new_module);
      if (p.actions) actions.push(...p.actions); else message += `\n\n(I could not set up that module: ${p.note})`;
    }
    const reply = { id: newId(), role: 'rodo', text: message, cards, actions, at: new Date().toISOString() };
    await saveChat([...messages, mine, reply]);
    res.json({ messages: [mine, reply] });
  }));

  /* After Allow, the page runs the proposal's request, then reports here; Deny reports "denied". */
  app.post('/api/admin/rodo/actions/:id', needAdmin, wrap(async (req, res) => {
    const status = req.body?.status;
    if (!['done', 'failed', 'denied'].includes(status)) return res.status(400).json({ error: 'Unknown answer.' });
    const messages = await chatOf();
    const a = messages.flatMap(m => m.actions || []).find(x => x.id === String(req.params.id));
    if (!a) return res.status(404).json({ error: 'That suggestion is no longer in the chat.' });
    if (a.status !== 'pending' && a.status !== status) return res.status(409).json({ error: `That suggestion was already ${a.status}.` });
    a.status = status;
    if (status === 'failed') a.error = clip(req.body?.error, 300);
    a.decided_at = new Date().toISOString();
    if (status === 'done') settleGroup(messages, a);
    await saveChat(messages);
    res.json({ action: a });
  }));

  app.get('/api/admin/theme', needAdmin, wrap(async (req, res) => res.json({ theme: (await store.getSetting('admin_theme', 'dark')) || 'dark' })));
  app.post('/api/admin/theme', needAdmin, wrap(async (req, res) => {
    const theme = String(req.body?.theme || '');
    if (!THEMES[theme]) return res.status(400).json({ error: 'Choose dark or light.' });
    await store.setSetting('admin_theme', theme);
    res.json({ theme });
  }));

  /* ---------- build requests: what the platform cannot do yet, for the team ---------- */
  app.get('/api/admin/rodo/builds', needAdmin, wrap(async (req, res) => res.json({ builds: (await buildsOf()).map(buildView) })));
  // From option 3 (build it fully first) that Meshal chose in the chat.
  app.post('/api/admin/rodo/builds', needAdmin, wrap(async (req, res) => {
    const messages = await chatOf();
    const action = messages.flatMap(m => m.actions || []).find(x => x.id === String(req.body?.proposal) && x.kind === 'build_request');
    if (!action) return res.status(404).json({ error: 'That suggestion is no longer in the chat.' });
    if (action.status !== 'pending') return res.status(409).json({ error: `That suggestion was already ${action.status}.` });
    const b = await addBuild({ ...action.build, chat_action: action.id });
    action.status = 'done'; action.build_id = b.id; action.decided_at = new Date().toISOString(); settleGroup(messages, action); await saveChat(messages);
    res.json({ build: buildView(b) });
  }));
  // The team marks one built (done), dropped, or open again.
  app.post('/api/admin/rodo/builds/:id', needAdmin, wrap(async (req, res) => {
    const status = String(req.body?.status || '');
    if (!['open', 'done', 'dropped'].includes(status)) return res.status(400).json({ error: 'Choose open, done or dropped.' });
    const list = await buildsOf(), b = list.find(x => x.id === String(req.params.id));
    if (!b) return res.status(404).json({ error: 'That build request was not found.' });
    b.status = status; b.updated_at = new Date().toISOString();
    await saveBuilds(list);
    res.json({ build: buildView(b) });
  }));

  /* ---------- the admin's own modules ---------- */
  const findModule = async key => {
    const list = await adminModules(), m = list.find(x => x.key === keyOf(key));
    if (!m) throw err(404, 'That module was not found.');
    return { list, m };
  };
  app.get('/api/admin/modules', needAdmin, wrap(async (req, res) => res.json({ modules: await adminModules() })));
  // Made from a proposal Rodo wrote and the admin allowed (proposal id), or from a design sent here directly.
  app.post('/api/admin/modules', needAdmin, wrap(async (req, res) => {
    const list = await adminModules();
    if (list.length >= MAX_MODULES) return res.status(400).json({ error: `You can have up to ${MAX_MODULES} modules. Hide one you no longer use.` });
    let module, messages, action;
    if (req.body?.proposal) {
      messages = await chatOf();
      action = messages.flatMap(m => m.actions || []).find(x => x.id === String(req.body.proposal) && x.kind === 'create_module');
      if (!action) return res.status(404).json({ error: 'That suggestion is no longer in the chat.' });
      if (action.status !== 'pending') return res.status(409).json({ error: `That suggestion was already ${action.status}.` });
      module = checkModule(action.design, list);
    } else module = checkModule(req.body?.module, list);
    await saveModules([...list, module]);
    if (action) {
      if (action.plan === 'now_later' && action.build) action.build_id = (await addBuild({ ...action.build, module_key: module.key, chat_action: action.id })).id;
      action.status = 'done'; action.decided_at = new Date().toISOString(); settleGroup(messages, action); await saveChat(messages);
    }
    res.json({ module });
  }));
  // Hide or show again. A module is never deleted outright, so its records are never lost by a tap.
  app.post('/api/admin/modules/:key/hide', needAdmin, wrap(async (req, res) => {
    const { list, m } = await findModule(req.params.key);
    m.hidden = req.body?.hidden !== false;
    await saveModules(list);
    res.json({ module: m });
  }));
  app.get('/api/admin/modules/:key/records', needAdmin, wrap(async (req, res) => {
    const { m } = await findModule(req.params.key);
    res.json({ module: m, records: await recordsOf(m.key) });
  }));
  app.post('/api/admin/modules/:key/records', needAdmin, wrap(async (req, res) => {
    const { m } = await findModule(req.params.key);
    const records = await recordsOf(m.key);
    if (records.length >= MAX_RECORDS) return res.status(400).json({ error: `This module is full (${MAX_RECORDS} records).` });
    const now = new Date().toISOString();
    const record = { id: newId(), values: recordValues(m.item, req.body?.values), created_at: now, updated_at: now };
    await saveRecords(m.key, [record, ...records]);
    res.json({ record });
  }));
  app.post('/api/admin/modules/:key/records/:id', needAdmin, wrap(async (req, res) => {
    const { m } = await findModule(req.params.key);
    const records = await recordsOf(m.key), r = records.find(x => x.id === String(req.params.id));
    if (!r) return res.status(404).json({ error: 'That record was not found.' });
    r.values = { ...r.values, ...recordValues(m.item, req.body?.values, { partial: true }) };
    r.updated_at = new Date().toISOString();
    await saveRecords(m.key, records);
    res.json({ record: r });
  }));
  app.delete('/api/admin/modules/:key/records/:id', needAdmin, wrap(async (req, res) => {
    const { m } = await findModule(req.params.key);
    const records = await recordsOf(m.key);
    if (!records.some(x => x.id === String(req.params.id))) return res.status(404).json({ error: 'That record was already deleted.' });
    await saveRecords(m.key, records.filter(x => x.id !== String(req.params.id)));
    res.json({ ok: true });
  }));
}
