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
import { assistantCall, aiEnabled } from './ai.js';
import { designSpec, recordValues, FIELD_TYPES, ICONS, PREVIEW } from './made.js';
import { CAPABILITIES, capability } from './capabilities.js';
import { wrap } from './http.js';
import { costReport, onboardingToday } from './admin-costs.js';
import { listClients, clientDetail, liveReport } from './admin-clients.js';
import { listChallenges } from './admin-challenges.js';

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
  { name: 'list_module_records', description: 'Records in one of the admin’s own modules (by module key).', input_schema: { type: 'object', properties: { module: { type: 'string' } }, required: ['module'], additionalProperties: false } },
];

function makeReader({ req, anthropicCost }) {
  const cache = new Map();
  const once = (k, f) => { if (!cache.has(k)) cache.set(k, f()); return cache.get(k); };
  const clients = () => once('clients', () => listClients(req));
  const leads = () => once('leads', () => store.listRequests(null));
  const asks = () => once('asks', async () => clientAsks(await clients()));
  const findClient = async q => {
    const s = String(q || '').toLowerCase().trim();
    if (!s) return null;
    const list = await clients();
    return list.find(c => c.id === s) || list.find(c => c.business.toLowerCase() === s) || list.find(c => c.business && (c.business.toLowerCase().includes(s) || s.includes(c.business.toLowerCase()))) || null;
  };
  const summary = () => once('summary', async () => {
    const [cost, live, list, requests, enabled, modules] = await Promise.all([
      costReport({ from: monthStart(), to: today(), anthropicCost }), liveReport(), clients(), leads(), aiEnabled(), adminModules()]);
    const creditAsks = (await Promise.all(list.filter(c => c.has_pilot).map(async c => ((await store.assistantCredits(c.id))?.requested_at ? c : null)))).filter(Boolean);
    return {
      today: today(), ai_enabled: enabled, admin_look: (await store.getSetting('admin_theme', 'dark')) || 'dark',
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
      case 'list_module_records': {
        const m = (await adminModules()).find(x => x.key === keyOf(input.module));
        if (!m) return { found: false };
        return { found: true, module: m.name, fields: m.item.fields.map(f => f.label), records: (await recordsOf(m.key)).slice(0, 50).map(r => r.values) };
      }
      default: throw new Error('Unknown lookup');
    }
  }
  return { executeTool, summary, clients, leads, findClient, asks };
}

/* Pages that already do a job. Rodo points to one of these instead of making a module for it. */
const PAGES = {
  text: ['Page text', 'Change the wording on the website pages (homepage, start, sample, story, privacy) and the onboarding pages. Save a draft, then publish.'],
  rodo: ['Rodo’s look', 'Choose Rodo’s character and colour in the Pilot app.'],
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
      if (s.onboarding_today.reached) items.push({ label: `Onboarding reached today’s $${s.onboarding_today.cap} cap`, href: '#live' });
      if (s.leads_waiting.length) items.push({ label: `${s.leads_waiting.length} ${s.leads_waiting.length === 1 ? 'lead is' : 'leads are'} waiting for a reply`, href: '#requests' });
      if (s.credit_requests.length) items.push({ label: `${s.credit_requests.length} ${s.credit_requests.length === 1 ? 'client asks' : 'clients ask'} for more messages`, href: '#pilots' });
      if (s.onboarding_now.length) items.push({ label: `${s.onboarding_now.length} talking to Rodo now`, href: '#live' });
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
const ACTION_KINDS = ['invite_lead', 'decline_lead', 'add_credits', 'set_onboarding_cap', 'pause_ai', 'resume_ai', 'write_client_comment', 'set_theme', 'review_request', 'accept_request', 'decline_request', 'request_live'];
/* Answering a client's change request: the same admin endpoint the Clients page uses; the client gets this message. */
const REQUEST_ANSWERS = { review_request: ['reviewing', 'Mark as reviewing', t => `We’re reviewing your request “${t}”.`], accept_request: ['accepted', 'Accept', t => `We can do “${t}”. Reply here if you want to go ahead.`], decline_request: ['declined', 'Decline', t => `We won’t add “${t}” for now. Ask me if you’d like to talk through another way to do it.`], request_live: ['live', 'Mark as live', t => `“${t}” is now live in your workspace.`] };
/* The admin's look: a fixed choice, never colours the AI makes up (SPEC: the AI never picks colours). */
export const THEMES = { dark: 'Dark (black background, white text)', light: 'Light (white background, black text)' };
async function proposal(a, reader) {
  const base = { id: newId(), kind: a.kind, status: 'pending' };
  switch (a.kind) {
    case 'invite_lead': case 'decline_lead': {
      const r = (await reader.leads()).find(x => x.id === a.target || (a.target && x.business?.toLowerCase().includes(String(a.target).toLowerCase())));
      if (!r || r.status !== 'new') return null;
      return a.kind === 'invite_lead'
        ? { ...base, title: `Invite ${r.business || r.name}`, summary: `Send ${r.name || 'them'} an invite to start with Rodo${r.email ? ` (${r.email})` : ''}. The link works for 30 days.`, request: { method: 'POST', url: '/api/admin/invites', body: { label: r.business || r.name || 'Invite', request_id: r.id, expires_days: 30 } } }
        : { ...base, title: `Decline ${r.business || r.name}`, summary: 'Mark this request as declined. No email is sent.', request: { method: 'POST', url: `/api/admin/requests/${encodeURIComponent(r.id)}/decline`, body: {} } };
    }
    case 'add_credits': case 'write_client_comment': {
      const c = await reader.findClient(a.target);
      if (!c) return null;
      if (a.kind === 'write_client_comment') return { ...base, title: `Write an AI comment on ${c.business}`, summary: 'Rodo reads their chat, modules and costs and writes a short verdict. Costs a few cents.', request: { method: 'POST', url: `/api/admin/clients/${c.id}/comment`, body: {} } };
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
    case 'set_theme': {
      const theme = String(a.target || '').toLowerCase();
      if (!THEMES[theme]) return null;
      return { ...base, title: `Switch the admin to ${THEMES[theme].split(' (')[0].toLowerCase()}`, summary: `${THEMES[theme]}. Only this admin changes; clients see no difference.`, request: { method: 'POST', url: '/api/admin/theme', body: { theme } } };
    }
    case 'review_request': case 'accept_request': case 'decline_request': case 'request_live': {
      const [cid, rid] = String(a.target || '').split('/');
      const r = (await reader.asks()).find(x => x.kind === 'request' && x.client_id === cid && x.id === rid);
      if (!r) return null;
      const [status, verb, say] = REQUEST_ANSWERS[a.kind];
      if (r.status === status) return null;
      return { ...base, title: `${verb} “${r.title}” for ${r.business}`, summary: `${r.business} gets this message from Rodo: ${say(r.title)}`, request: { method: 'POST', url: `/api/admin/pilots/${encodeURIComponent(cid)}/change-requests/${encodeURIComponent(rid)}`, body: { status } } };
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
  label: { type: 'string' }, type: { type: 'string', enum: FIELD_TYPES.filter(t => t !== 'ref') }, required: { type: 'boolean' }, options: { type: 'array', items: { type: 'string' } }, help: { type: 'string' },
}, required: ['label', 'type', 'required', 'options', 'help'], additionalProperties: false };
const SCHEMA = { type: 'object', properties: {
  message: { type: 'string', description: 'Your answer: short, plain, calm. No markdown tables.' },
  show: { type: 'array', items: { type: 'string', enum: CARD_KEYS }, description: 'Cards to show under your answer, built from real data.' },
  client: { type: 'string', description: 'Id of one client whose card to show, or empty.' },
  open: { type: 'string', enum: ['', ...Object.keys(PAGES)], description: 'A page that already does what Meshal asks, shown as a button. Empty if none.' },
  actions: { type: 'array', items: { type: 'object', properties: {
    kind: { type: 'string', enum: ACTION_KINDS }, target: { type: 'string', description: 'lead id or client id; dark or light for set_theme; client id/request id for a client request; or empty' }, amount: { type: 'number', description: 'messages to add, or dollars for the cap; 0 otherwise' },
  }, required: ['kind', 'target', 'amount'], additionalProperties: false } },
  new_module: { type: 'object', properties: {
    on: { type: 'boolean', description: 'true only when the admin asks for a new module' },
    name: { type: 'string', description: 'plural, e.g. Suppliers' }, item_name: { type: 'string', description: 'singular, e.g. Supplier' }, purpose: { type: 'string' },
    icon: { type: 'string', enum: ICONS }, fields: { type: 'array', items: FIELD_SCHEMA },
    document: { type: 'object', description: 'A printable page made from one record (saved as PDF). on false unless he needs one.', properties: { on: { type: 'boolean' }, name: { type: 'string' }, template: { type: 'string' } }, required: ['on', 'name', 'template'], additionalProperties: false },
    needs: { type: 'array', description: 'Every part he wants that is not ready now in the admin.', items: { type: 'object', properties: { capability: { type: 'string', enum: [...CAPABILITIES.map(c => c.id), 'other'] }, what: { type: 'string', description: 'what exactly, in his words' } }, required: ['capability', 'what'], additionalProperties: false } },
  }, required: ['on', 'name', 'item_name', 'purpose', 'icon', 'fields', 'document', 'needs'], additionalProperties: false },
}, required: ['message', 'show', 'client', 'open', 'actions', 'new_module'], additionalProperties: false };

const SYSTEM = `You are Rodo, the assistant inside the BaseLattice admin. You help Meshal, who runs BaseLattice, see how the business is doing: costs, clients, live onboarding and leads. BaseLattice is the first client of its own product, so the admin also has its own modules (simple lists Meshal keeps).

How to answer:
- Look things up with the tools before you answer. Never guess a number. The summary tool shows the current state (including admin_look); trust it over your memory of the chat.
- Lines in square brackets after your earlier messages record what happened to your suggestions. "he allowed it and it ran" means the change is made: never say it was not.
- Only say there is a card below if you put an action in actions or a page in open.
- Write short, plain, calm sentences. Use dollars with two decimals. No markdown tables or headings.
- Pick cards to show under your answer (show): cost, attention, clients, live, leads, modules. Put a client id in client to show that client's card. The cards carry the numbers, so do not repeat every figure.
- You cannot change anything yourself. When Meshal asks for a change, propose it in actions (invite_lead, decline_lead, add_credits, set_onboarding_cap, pause_ai, resume_ai, write_client_comment) with the lead or client id as target. He sees an Allow / Deny card; it runs only if he allows it. Say "I can do that once you allow it", never that it is done.
- The admin's look can be dark or light only (set_theme with target dark or light). If he asks for other colours or fonts, say only dark and light are available.
- Some jobs already have a page. If Meshal asks for one of these, put its key in open and tell him where it is; do not make a module for it: ${Object.entries(PAGES).map(([k, [n, d]]) => `${k} (${n}: ${d})`).join('; ')}.
- New modules and features: think like a product designer, not an order taker. First understand the job: interview Meshal with 1 to 3 short questions per message, with simple choices where you can. Cover who uses it, what one record is, which details matter, and what should happen with it (a PDF to send, sending by email, reminders, payments, anything automatic). One or two rounds are usually enough. Stop asking when you can describe the solution in two sentences, or when he says to just make it. While you are asking, new_module.on is false.
- Then propose it: set new_module.on to true with a plural name, a singular item name, one sentence of purpose, an icon and 3 to 8 fields (kinds: ${FIELD_TYPES.filter(t => t !== 'ref').join(', ')}; select needs 2 to 12 options; the field that names a record first). If he needs a printable page or a PDF, turn document on and write its template: "# " a title, "## " a heading, blank lines between paragraphs, {{field_key}} for a field (the key is the label in lower case with underscores, e.g. {{customer_email}}), {{business}} for BaseLattice, {{today}} for the date. Put every part he wants that is not ready now in needs (capability id and what exactly).
- The page turns your proposal into options he picks from: add the ready part now; add it now and send the rest to the team as a build request; or send the whole idea to the team first. In message, explain in a sentence or two what he gets today and what waits for the team. Never promise a part that is not ready now.
- What the platform can do, and what is ready in the admin today: ${CAPABILITIES.map(c => `${c.id} = ${c.name} (${READINESS[readiness(c.id)]})`).join('; ')}. When the team builds something it shows here as ready now, and you can add it yourself from then on.
- A module is a list of records Meshal keeps himself, with an optional PDF document. It cannot change the website, the apps or other pages. If he asks for that and no page above does it, say it needs the team to build, and offer to note it as a build request by proposing it with the missing part in needs.
- Clients ask for modules in their own workspaces too, and the same rules apply there: what the platform can do is added for them (or put in a preview they try), anything it cannot do becomes a request for the team. Use list_client_requests and tell Meshal plainly: who asked for what, what was added for them, what is not possible yet and why, and which requests wait for his answer. Show the client_requests card. For a request waiting for him you can propose review_request, accept_request, decline_request or request_live with target "client id/request id"; the client gets a short message when he allows it.
- If something is not possible, say so plainly.`;

const NO_DOC = { on: false, name: '', template: '' };
const EMPTY_MODULE = { on: false, name: '', item_name: '', purpose: '', icon: 'box', fields: [], document: NO_DOC, needs: [] };
async function mockAnswer(text, ctx) {
  const t = text.toLowerCase(), out = { message: '', show: [], client: '', open: '', actions: [], new_module: EMPTY_MODULE };
  if (/background|theme|mode|look|colou?r|switch|make|change/.test(t) && /white|light|black|dark/.test(t) && !/rodo/.test(t)) {
    const theme = /white background|light/.test(t) ? 'light' : 'dark';
    return { ...out, message: `(Test mode) I can switch the admin to ${theme} once you allow it.`, actions: [{ kind: 'set_theme', target: theme, amount: 0 }] };
  }
  if (/home ?page|website|page text|wording|copy on|headline/.test(t)) return { ...out, message: '(Test mode) You can change the homepage and the other pages under Page text. Edit the wording, save a draft, then publish.', open: 'text' };
  if (/rodo/.test(t) && /look|colou?r|character|picture|change/.test(t)) return { ...out, message: '(Test mode) You can change how Rodo looks under Rodo’s look.', open: 'rodo' };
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
  if (/\b(pause|stop)\b.*\bai\b/.test(t)) return { ...out, message: '(Test mode) I can pause the AI once you allow it.', actions: [{ kind: 'pause_ai', target: '', amount: 0 }] };
  if (/\b(resume|turn on|switch on|start)\b.*\bai\b/.test(t)) return { ...out, message: '(Test mode) I can turn the AI back on once you allow it.', actions: [{ kind: 'resume_ai', target: '', amount: 0 }] };
  if (/\bcap\b/.test(t) && Number.isFinite(num)) return { ...out, message: `(Test mode) Today’s onboarding spend is $${s.onboarding_today.usd.toFixed(2)}. I can set the cap to $${num} a day once you allow it.`, show: ['live'], actions: [{ kind: 'set_onboarding_cap', target: '', amount: num }] };
  const client = ctx.clients.find(c => c.business && t.includes(c.business.toLowerCase()));
  if (client) {
    const actions = /credit|message/.test(t) ? [{ kind: 'add_credits', target: client.id, amount: Number.isFinite(num) ? num : 100 }] : /comment|verdict|review/.test(t) ? [{ kind: 'write_client_comment', target: client.id, amount: 0 }] : [];
    return { ...out, message: `(Test mode) Here is ${client.business}.${actions.length ? ' I can do that once you allow it.' : ''}`, client: client.id, actions };
  }
  if (/\b(lead|request)/.test(t)) {
    const first = s.leads_waiting[0];
    const kind = /invite/.test(t) ? 'invite_lead' : /decline|reject/.test(t) ? 'decline_lead' : null;
    return { ...out, message: s.leads_waiting.length ? `(Test mode) ${s.leads_waiting.length} waiting.${kind && first ? ` I can ${kind === 'invite_lead' ? 'invite' : 'decline'} ${first.business || first.name} once you allow it.` : ''}` : '(Test mode) No leads are waiting.', show: ['leads'], actions: kind && first ? [{ kind, target: first.id, amount: 0 }] : [] };
  }
  if (/\b(live|onboard|now|today)\b/.test(t)) return { ...out, message: `(Test mode) ${s.onboarding_now.length} talking to Rodo now, ${s.started_today} started today.`, show: ['live'] };
  if (/\bclient/.test(t)) return { ...out, message: `(Test mode) You have ${s.clients} clients.`, show: ['clients'] };
  if (/\bmodule/.test(t)) return { ...out, message: s.modules.length ? `(Test mode) You have ${s.modules.length} of your own modules.` : '(Test mode) No modules of your own yet. Ask me for one, for example “add a module for suppliers”.', show: ['modules'] };
  if (/cost|spend|bill|money|paid/.test(t)) return { ...out, message: `(Test mode) This month so far: $${s.cost_this_month.total_usd.toFixed(2)} in total, $${s.cost_this_month.ai_usd.toFixed(2)} of it AI.`, show: ['cost'] };
  return { ...out, message: '(Test mode) Here is what needs you today.', show: ['attention'] };
}

/* The thread as the model reads it: text only, alternating, starting with Meshal. */
function historyFor(messages) {
  const out = [];
  for (const m of messages.slice(-HISTORY)) {
    const role = m.role === 'me' ? 'user' : 'assistant';
    let content = m.text || '';
    if (role === 'assistant' && m.actions?.length) content += `\n[Your suggestions and Meshal's answers: ${m.actions.map(a => `${a.title}: ${{ pending: 'waiting for his answer', done: 'he allowed it and it ran', denied: 'he denied it', skipped: 'he picked another option', failed: `he allowed it but it failed${a.error ? ` (${a.error})` : ''}` }[a.status] || a.status}`).join('; ')}]`;
    if (!content) continue;
    if (out.at(-1)?.role === role) out.at(-1).content += `\n\n${content}`; else out.push({ role, content });
  }
  while (out[0]?.role === 'assistant') out.shift();
  return out;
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
    const text = String(req.body?.text ?? '').replace(/\r/g, '').trim().slice(0, 2000);
    if (!text) return res.status(400).json({ error: 'Type a message first.' });
    if (!(await store.rateLimit('admin-rodo', 30, 60e3))) return res.status(429).json({ error: 'That is a lot of messages. Wait a minute.' });
    const messages = await chatOf();
    const mine = { id: newId(), role: 'me', text, at: new Date().toISOString() };
    const reader = makeReader({ req, anthropicCost });
    let out;
    try {
      out = await assistantCall({ pilotId: 'admin', purpose: 'checkup', system: SYSTEM, schema: SCHEMA, tools: toolDefs, executeTool: reader.executeTool,
        messages: historyFor([...messages, mine]),
        mock: async () => mockAnswer(text, { summary: await reader.summary(), clients: await reader.clients(), asks: reader.asks }) });
    } catch (e) {
      return res.status(e.status || 502).json({ error: e.message || 'Rodo could not answer. Try again.' });
    }
    const cards = [];
    for (const k of [...new Set((out.show || []).filter(k => CARD_KEYS.includes(k)))].slice(0, 3)) { const c = await buildCard(k, reader); if (c) cards.push(c); }
    if (out.client) { const c = await reader.findClient(out.client); if (c) cards.push(await clientCard(c, req)); }
    if (out.open && pageCard(out.open)) cards.unshift(pageCard(out.open));
    const actions = [];
    let message = clip(out.message, 4000) || 'Done looking.';
    for (const a of (out.actions || []).slice(0, 4)) { const p = ACTION_KINDS.includes(a?.kind) ? await proposal(a, reader) : null; if (p) actions.push(p); }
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
