/* Owner workspace: a small-business admin built around the confirmed plan.
   Records (team, projects, tasks, money in, money out, other income and costs, risks) belong to the
   signed-in pilot and are stored under its onboarding, so export and delete cover them.
   These routes use no AI. The optional assistant (assistant.js) is capped by message credits. */
import * as store from './store.js';
import { PilotError } from './pilot.js';
import { notifyAdminOfImport } from './mail.js';

const fail = (status, message) => { throw new PilotError(status, message); };

const T = (max, req = false) => ({ k: 'text', max, req });
const N = (req = false) => ({ k: 'num', req });
const D = (req = false) => ({ k: 'date', req });
const E = (vals, def) => ({ k: 'enum', vals, def });
const REF = type => ({ k: 'ref', type });
const LEVEL = ['low', 'medium', 'high'];

export const TYPES = {
  member: { name: T(120, true), role: T(120), email: T(200), phone: T(40), notes: T(1000) },
  project: { name: T(160, true), customer: T(160), value: N(), start: D(), end: D(), status: E(['planned', 'active', 'on_hold', 'done'], 'active'), notes: T(2000) },
  task: { title: T(300, true), project: REF('project'), assignee: T(120), assigneeId: REF('member'), due: D(), status: E(['todo', 'doing', 'stuck', 'done'], 'todo'), priority: E(LEVEL, 'medium'), notes: T(2000), source: T(20) },
  invoice: { customer: T(160, true), number: T(60), project: REF('project'), amount: N(true), issued: D(), due: D(), status: E(['draft', 'sent', 'paid'], 'sent'), paid_on: D(), notes: T(1000) },
  bill: { supplier: T(160, true), number: T(60), project: REF('project'), category: T(80), amount: N(true), date: D(), due: D(), status: E(['unpaid', 'paid'], 'unpaid'), paid_on: D(), notes: T(1000) },
  entry: { kind: E(['income', 'cost'], 'cost'), category: T(80, true), amount: N(true), date: D(true), project: REF('project'), note: T(300) },
  risk: { title: T(200, true), watch_for: T(600), act_when: T(300), owner: T(120), likelihood: E(LEVEL, 'medium'), impact: E(LEVEL, 'medium'), status: E(['watching', 'triggered', 'handled'], 'watching'), last_seen: D(), next_step: T(600), notes: T(1000), source: T(20) },
};
export const MAX_PER_TYPE = 2000;
const CURRENCIES = ['AED', 'SAR', 'USD', 'EUR', 'GBP', 'INR', 'QAR', 'KWD', 'BHD', 'OMR'];
const TEAM_SIZES = ['1', '2-5', '6-10', '11-25', '26-50', '51-200', '200+'];
const ACCENTS = ['green', 'blue', 'orange', 'purple', 'mono'];

function validDate(v) {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === v && d.getUTCFullYear() >= 1900 && d.getUTCFullYear() <= 2200;
}

/* Check one record against its type. Partial updates only check the fields sent. */
export function validate(type, body, { partial = false, refs = {} } = {}) {
  const schema = TYPES[type];
  if (!schema) fail(404, 'That kind of record does not exist.');
  if (!body || typeof body !== 'object' || Array.isArray(body)) fail(400, 'Send the record details.');
  const unknown = Object.keys(body).filter(k => !(k in schema));
  if (unknown.length) fail(400, `Unknown field: ${unknown[0]}.`);
  const out = {};
  for (const [key, f] of Object.entries(schema)) {
    if (!(key in body)) {
      if (!partial && f.req) fail(400, `Please fill in ${key.replace('_', ' ')}.`);
      if (!partial && f.k === 'enum') out[key] = f.def;
      continue;
    }
    let v = body[key];
    if (v === '' || v === null || v === undefined) {
      if (f.req) fail(400, `Please fill in ${key.replace('_', ' ')}.`);
      out[key] = f.k === 'enum' ? f.def : null;
      continue;
    }
    if (f.k === 'text') { if (typeof v !== 'string' || v.trim().length > f.max) fail(400, `${key} must be text of up to ${f.max} characters.`); v = v.trim(); }
    if (f.k === 'num') { v = typeof v === 'string' ? Number(v.replace(/,/g, '')) : v; if (typeof v !== 'number' || !Number.isFinite(v) || Math.abs(v) > 1e12) fail(400, `${key} must be a number.`); }
    if (f.k === 'date' && !validDate(v)) fail(400, `Choose a valid date for ${key.replace('_', ' ')}.`);
    if (f.k === 'enum' && !f.vals.includes(v)) fail(400, `Choose a valid ${key}.`);
    if (f.k === 'ref') { if (typeof v !== 'string' || !refs[f.type]?.has(v)) fail(400, `Choose a ${f.type} from your list.`); }
    out[key] = v;
  }
  return out;
}

function validProfile(body, partial) {
  const out = {};
  const has = k => k in body;
  if (!partial || has('companyName')) {
    const v = typeof body.companyName === 'string' ? body.companyName.trim() : '';
    if (!v || v.length > 120) fail(400, 'Add your company name (up to 120 characters).');
    out.companyName = v;
  }
  if (has('logo')) {
    const v = body.logo;
    if (v !== null && v !== '' && (typeof v !== 'string' || !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(v) || v.length > 200000)) fail(400, 'The logo must be a PNG, JPG or WebP image under about 150 KB.');
    out.logo = v || null;
  }
  if (has('teamSize')) { if (!TEAM_SIZES.includes(body.teamSize)) fail(400, 'Choose your team size.'); out.teamSize = body.teamSize; }
  if (has('currency')) { if (!CURRENCIES.includes(body.currency)) fail(400, 'Choose a currency.'); out.currency = body.currency; }
  if (has('theme')) { if (!['dark', 'light'].includes(body.theme)) fail(400, 'Choose dark or light.'); out.theme = body.theme; }
  if (has('accent')) { if (!ACCENTS.includes(body.accent)) fail(400, 'Choose a colour.'); out.accent = body.accent; }
  if (has('aiCheckupEnabled')) { if (typeof body.aiCheckupEnabled !== 'boolean') fail(400, 'Choose whether to enable AI check-ups.'); out.aiCheckupEnabled = body.aiCheckupEnabled; }
  const extra = Object.keys(body).filter(k => !['companyName', 'logo', 'teamSize', 'currency', 'theme', 'accent', 'aiCheckupEnabled'].includes(k));
  if (extra.length) fail(400, `Unknown field: ${extra[0]}.`);
  return out;
}

export const refsOf = records => ({ project: new Set(records.filter(r => r.type === 'project' && !r.deleting).map(r => r.id)), member: new Set(records.filter(r => r.type === 'member' && !r.deleting).map(r => r.id)) });
const stamp = () => new Date().toISOString();
const write = async promise => { try { return await promise; } catch (err) { if (err instanceof store.WorkspaceConflict) fail(409, err.message); throw err; } };

export function resolveAssignee(data, records, current = null) {
  if (data.assigneeId) return { ...data, assignee: records.find(r => r.type === 'member' && r.id === data.assigneeId)?.name || data.assignee || null };
  if (Object.hasOwn(data, 'assigneeId')) return { ...data, assignee: data.assignee || null };
  if (!Object.hasOwn(data, 'assignee')) return data;
  if (current?.assigneeId && data.assignee !== current.assignee) fail(409, 'The team list changed. Reload and choose the assignee again.');
  const matches = records.filter(r => r.type === 'member' && !r.deleting && (r.name === data.assignee || r.role === data.assignee));
  return { ...data, assigneeId: matches.length === 1 ? matches[0].id : current?.assigneeId || null };
}

/* First setup: fill the workspace from the confirmed plan, so the owner starts with real work. */
export function seedFromPilot(pilot, existing = []) {
  const at = stamp();
  const rec = (type, data, id) => ({ type, id, ...data, created_at: at, updated_at: at });
  const out = [];
  let project = null;
  if (pilot.project?.name) {
    const old = existing.find(r => r.type === 'project' && r.name === pilot.project.name && r.notes === 'Your pilot project.');
    project = rec('project', { name: pilot.project.name, customer: null, value: null, start: pilot.project.startDate || null, end: pilot.project.endDate || null, status: 'active', notes: 'Your pilot project.' }, old?.id || 'plan-project');
    out.push(project);
  }
  const seen = new Set();
  for (const r of pilot.roles || []) {
    const role = String(r.role || '').trim();
    if (!role || seen.has(role.toLowerCase())) continue;
    seen.add(role.toLowerCase());
    const old = existing.find(m => m.type === 'member' && (m.name === role || m.role === role));
    out.push(rec('member', { name: role, role, email: null, phone: null, notes: (r.responsibilities || '').slice(0, 1000) || null }, old?.id || `plan-role-${store.sha256(role.toLowerCase()).slice(0, 16)}`));
  }
  const status = { pending: 'todo', in_progress: 'doing', done: 'done' };
  for (const a of pilot.actions || []) {
    const member = out.find(r => r.type === 'member' && (r.name === a.ownerRole || r.role === a.ownerRole));
    out.push(rec('task', { title: String(a.title || '').slice(0, 300), project: project?.id || null, assignee: a.ownerRole || null, assigneeId: a.assigneeId || member?.id || null, due: a.dueDate || null, status: a.taskStatus || status[a.status] || 'todo', priority: 'high', notes: a.notes || null, source: 'plan', planActionId: a.id }, a.taskId || `plan-${a.id}`));
  }
  for (const s of pilot.signals || []) {
    const p = s.playbook || {};
    const title = String(s.name || 'A moment to watch').slice(0, 200), old = existing.find(r => r.type === 'risk' && r.source === 'plan' && r.title === title);
    out.push(rec('risk', { title, watch_for: (s.watch_for || '').slice(0, 600) || null, act_when: (s.act_when || '').slice(0, 300) || null, owner: (p.owner_role || '').slice(0, 120) || null, likelihood: 'medium', impact: 'high', status: 'watching', last_seen: null, next_step: (p.next_move || '').slice(0, 600) || null, notes: null, source: 'plan' }, old?.id || `plan-risk-${s.id || store.sha256(title).slice(0, 16)}`));
  }
  return out;
}

const planSummary = pilot => ({
  businessName: pilot.businessName, planVersion: pilot.planVersion, workflow: pilot.workflow,
  measures: pilot.measures, signals: pilot.signals, roles: pilot.roles, status: pilot.status, project: pilot.project, revision: pilot.revision,
});

export function installWorkspaceRoutes({ app, wrap, needPilot, limited }) {
  app.get('/api/ws', needPilot, wrap(async (req, res) => {
    const [profile, records, draft, requests] = await Promise.all([store.wsProfile(req.pilot.id), store.wsList(req.pilot.id), store.wsSetupDraft(req.pilot.id), store.listImportRequests(null)]);
    const imports = requests.filter(r => r.session_id === req.pilot.id).map(({ id, systems, what, status, created_at, updated_at }) => ({ id, systems, what, status, created_at, updated_at }));
    res.json({ profile: profile || null, setupDraft: draft || { step: 0 }, records, imports, plan: planSummary(req.pilot), options: { currencies: CURRENCIES, teamSizes: TEAM_SIZES, accents: ACCENTS } });
  }));

  app.post('/api/ws/setup-draft', needPilot, wrap(async (req, res) => {
    const body = req.body;
    if (!body || typeof body !== 'object' || Array.isArray(body)) fail(400, 'Send the setup details.');
    const allowed = ['companyName', 'teamSize', 'currency', 'projectName', 'startDate', 'step'];
    if (Object.keys(body).some(k => !allowed.includes(k))) fail(400, 'Some setup details were not recognised.');
    const data = {};
    for (const [key, max] of [['companyName', 120], ['projectName', 160]]) if (key in body) {
      if (typeof body[key] !== 'string' || body[key].trim().length > max) fail(400, `Check ${key === 'companyName' ? 'your business name' : 'your project name'}.`);
      data[key] = body[key].trim();
    }
    if ('teamSize' in body) { if (body.teamSize !== '' && !TEAM_SIZES.includes(body.teamSize)) fail(400, 'Choose a valid team size.'); data.teamSize = body.teamSize; }
    if ('currency' in body) { if (body.currency !== '' && !CURRENCIES.includes(body.currency)) fail(400, 'Choose a valid currency.'); data.currency = body.currency; }
    if ('startDate' in body) { if (body.startDate !== '' && !validDate(body.startDate)) fail(400, 'Choose a valid start date.'); data.startDate = body.startDate; }
    if ('step' in body) { if (![0, 1].includes(body.step)) fail(400, 'Choose a valid setup step.'); data.step = body.step; }
    res.json({ setupDraft: await store.wsSaveSetupDraft(req.pilot.id, data) });
  }));

  app.post('/api/ws/setup', needPilot, wrap(async (req, res) => {
    const data = validProfile(req.body || {}, false);
    const existing = await store.wsProfile(req.pilot.id);
    const profile = { theme: 'dark', accent: 'mono', currency: 'AED', teamSize: '2-5', logo: null, aiCheckupEnabled: false, ...(existing || {}), ...data, setupDone: true };
    const records = await store.wsList(req.pilot.id);
    if (!existing?.setupDone) for (const r of seedFromPilot(req.pilot, records)) await store.wsPutIfMissing(req.pilot.id, r);
    const pilot = await write(store.migratePilotTasks(req.pilot.id));
    await store.wsSaveProfile(req.pilot.id, existing?.setupDone ? { ...data, setupDone: true } : profile);
    res.json({ profile: await store.wsProfile(req.pilot.id), records: await store.wsList(req.pilot.id), pilot });
  }));

  app.post('/api/ws/profile', needPilot, wrap(async (req, res) => {
    const existing = await store.wsProfile(req.pilot.id);
    if (!existing) fail(409, 'Finish setting up your workspace first.');
    await store.wsSaveProfile(req.pilot.id, validProfile(req.body || {}, true));
    res.json({ profile: await store.wsProfile(req.pilot.id) });
  }));

  app.post('/api/ws/r/:type', needPilot, wrap(async (req, res) => {
    const { type } = req.params;
    if (!TYPES[type]) fail(404, 'That kind of record does not exist.');
    const records = await store.wsList(req.pilot.id);
    if (records.filter(r => r.type === type).length >= MAX_PER_TYPE) fail(409, `You have reached ${MAX_PER_TYPE} ${type} records. Ask us about moving to a larger plan.`);
    let data = validate(type, req.body, { refs: refsOf(records) });
    if (type === 'task') data = resolveAssignee(data, records);
    const rec = await write(store.wsCreate(req.pilot.id, { type, ...data }));
    res.json({ record: rec, pilot: await store.getPilot(req.pilot.id) });
  }));

  app.post('/api/ws/r/:type/:rid', needPilot, wrap(async (req, res) => {
    const { type, rid } = req.params;
    const current = await store.wsGet(req.pilot.id, type, String(rid).slice(0, 40));
    if (!current) fail(404, 'That record was not found. It may have been deleted in another window.');
    const records = await store.wsList(req.pilot.id);
    const { revision, ...body } = req.body || {};
    let data = validate(type, body, { partial: true, refs: refsOf(records) });
    if (type === 'task') data = resolveAssignee(data, records, current);
    if (!Object.keys(data).length) fail(400, 'Nothing to update.');
    const rec = await write(store.wsUpdate(req.pilot.id, type, current.id, data, revision));
    res.json({ record: rec, pilot: await store.getPilot(req.pilot.id) });
  }));

  app.post('/api/ws/r/:type/:rid/delete', needPilot, wrap(async (req, res) => {
    const { type, rid } = req.params;
    if (!TYPES[type]) fail(404, 'That kind of record does not exist.');
    await write(store.wsDelete(req.pilot.id, type, String(rid).slice(0, 40), req.body?.revision));
    res.json({ ok: true, pilot: await store.getPilot(req.pilot.id) });
  }));

  app.get('/api/ws/export', needPilot, wrap(async (req, res) => {
    const [profile, records] = await Promise.all([store.wsProfile(req.pilot.id), store.wsList(req.pilot.id)]);
    res.setHeader('Content-Disposition', 'attachment; filename="baselattice-workspace.json"');
    res.json({ exported_at: stamp(), profile: profile && { ...profile, logo: profile.logo ? '(included as an image)' : null }, logo: profile?.logo || null, records });
  }));

  app.post('/api/ws/import-request', needPilot, wrap(async (req, res) => {
    if (await limited(req, 'import', 5, 24 * 3600e3)) fail(429, 'You have sent several requests today. We will be in touch soon.');
    const b = req.body || {};
    const pick = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
    const r = { session_id: req.pilot.id, business: req.pilot.businessName, email: req.pilot.ownerEmail || null, systems: pick(b.systems, 300), what: pick(b.what, 300), size: pick(b.size, 80), details: pick(b.details, 2000) };
    if (!r.systems && !r.details) fail(400, 'Tell us where your data is today, for example Excel, Zoho or QuickBooks.');
    const id = await store.createImportRequest(r);
    await notifyAdminOfImport({ ...r, id }).catch(e => console.error('import notify failed', e));
    res.json({ ok: true, id });
  }));
}
