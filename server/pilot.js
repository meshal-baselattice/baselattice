/* An owner pilot uses the approved plan; no additional AI calls or invented results. */
import crypto from 'node:crypto';
import { config } from './config.js';
import * as store from './store.js';
import { sendPilotAccess } from './mail.js';

export const PILOT_LINK_MS = 5 * 60e3;
export const PILOT_SESSION_MS = 12 * 3600e3;
const COOKIE = 'bl_p';
const clip = (value, max) => String(value ?? '').trim().slice(0, max);
const emailPattern = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
export class PilotError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const fail = (status, message) => { throw new PilotError(status, message); };

export function pilotView(pilot) {
  if (!pilot) return null;
  const total = pilot.actions.length;
  const completed = pilot.actions.filter(action => action.status === 'done').length;
  return { ...pilot, progress: { total, completed, percent: total ? Math.round(completed / total * 100) : 0 } };
}
async function registeredContact(owner) {
  const invitation = await store.getInvite(owner.invite_code);
  const request = invitation?.request_id ? await store.getRequest(invitation.request_id) : null;
  const email = clip(request?.email || invitation?.email, 200);
  return { email: emailPattern.test(email) ? email : '', name: clip(request?.name || invitation?.name, 120) };
}

/* The plan's workflow steps usually start with the role that does them ("Sales lead fills…").
   Pick the plan role named earliest in the step, so the owner does not have to assign each one. */
export function guessRole(step, roles) {
  const text = String(step || '').toLowerCase();
  let best = '', at = Infinity;
  for (const r of roles || []) {
    const name = String(r?.role || '').trim();
    if (!name) continue;
    const i = text.indexOf(name.toLowerCase());
    if (i >= 0 && (i < at || (i === at && name.length > best.length))) { best = name; at = i; }
  }
  return best;
}

export async function ensurePilot(owner, approvedFramework) {
  const existing = await store.getPilot(owner.id);
  if (existing) return { pilot: existing, created: false };
  const framework = approvedFramework || (await store.sessionData(owner.id)).frameworks.at(-1);
  if (!framework?.confirmed_at) fail(409, 'Confirm your plan before opening a pilot.');
  const plan = JSON.parse(framework.json);
  const steps = (plan.first_workflow?.steps || []).filter(step => typeof step === 'string' && step.trim()).slice(0, 12);
  if (!steps.length) fail(409, 'Your confirmed plan needs a first workflow before a pilot can be prepared.');
  const contact = await registeredContact(owner);
  const timestamp = new Date(Date.now()).toISOString();
  const pilot = {
    id: owner.id, businessName: clip(plan.business_name || owner.business_name || 'Your business', 160),
    ownerEmail: contact.email || null, status: 'ready', planVersion: framework.version,
    workflow: { name: clip(plan.first_workflow.name, 200), why: clip(plan.first_workflow.why_first, 1200) },
    roles: (plan.roles || []).slice(0, 30).map(role => ({ role: clip(role.role, 120), responsibilities: clip(role.responsibilities, 1500) })),
    actions: steps.map((step, index) => ({ id: `action-${index + 1}`, title: clip(step, 1200), ownerRole: clip(guessRole(step, plan.roles), 120), dueDate: null, status: 'pending', notes: '' })),
    signals: (plan.signals || []).slice(0, 20).map((signal, index) => ({
      id: `signal-${index + 1}`, ...signal,
      playbook: (plan.playbooks || []).find(play => clip(play.signal, 500).toLowerCase() === clip(signal.name, 500).toLowerCase()) || plan.playbooks?.[index] || null,
    })),
    measures: (plan.measures || []).slice(0, 20).map((measure, index) => ({ id: `measure-${index + 1}`, name: clip(measure.name, 200), kind: clip(measure.kind, 30), howToMeasure: clip(measure.how_to_measure, 1200), startingPoint: clip(measure.starting_point, 1200), baseline: null, actual: null, unit: '', notes: '' })),
    project: { name: '', startDate: null, endDate: null }, revision: 1, createdAt: timestamp, updatedAt: timestamp,
  };
  const result = await store.createPilot(owner.id, pilot);
  await store.indexPilotEmail(result.pilot);
  return result;
}

export async function issuePilotAccess(owner, pilot, site) {
  const secret = store.randomToken(32);
  const token = `${owner.id}.${secret}`;
  const expiresAt = Date.now() + PILOT_LINK_MS;
  await store.putPilotAccess(owner.id, store.sha256(token), expiresAt);
  const url = `${site}/pilot.html?token=${encodeURIComponent(token)}`;
  const contact = await registeredContact(owner);
  let email = { sent: false, reason: 'No email address is registered for this onboarding.' };
  if (contact.email) {
    try { email = await sendPilotAccess({ to: contact.email, name: contact.name, business: pilot.businessName, link: url, expiresAt: new Date(expiresAt).toISOString(), site }); }
    catch { email = { sent: false, reason: 'Email could not be sent. You can still open your pilot here.' }; }
    email.to = contact.email;
  }
  return { url, expiresAt: new Date(expiresAt).toISOString(), email };
}

const signature = value => crypto.createHmac('sha256', config.sessionSecret).update(`pilot:${value}`).digest('base64url');
function signedCookie(id, expiresAt) { const value = `${id}.${expiresAt}`; return `${value}.${signature(value)}`; }
function readCookie(value) {
  if (typeof value !== 'string' || !/^[a-f0-9]{32}\.\d{10,16}\.[A-Za-z0-9_-]{43}$/.test(value)) return null;
  const [id, expiry, mac] = value.split('.');
  const expected = signature(`${id}.${expiry}`);
  if (Number(expiry) <= Date.now() || !crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(expected))) return null;
  return { id, expiresAt: Number(expiry) };
}

function object(body, allowed) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) fail(400, 'Please provide the requested pilot details.');
  if (Object.keys(body).some(key => !allowed.includes(key))) fail(400, 'Some pilot details were not recognised. Please reload and try again.');
  return body;
}
function text(value, max, label, required = false) {
  if (typeof value !== 'string' || value.trim().length > max || (required && !value.trim())) fail(400, `${label} must ${required ? 'contain 1 to' : 'be no more than'} ${max} characters.`);
  return value.trim();
}
function date(value, required = true) {
  if (!required && (value === null || value === '')) return null;
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) fail(400, 'Choose a valid date.');
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (!Number.isFinite(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== value || parsed.getUTCFullYear() < 1900 || parsed.getUTCFullYear() > 2200) fail(400, 'Choose a valid date between 1900 and 2200.');
  return value;
}
export function threeMonthsAfter(value) {
  const start = new Date(`${value}T00:00:00.000Z`);
  const target = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 3, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(start.getUTCDate(), lastDay));
  return target.toISOString().slice(0, 10);
}
function revision(body, current) {
  if (body.revision !== undefined && (!Number.isInteger(body.revision) || body.revision < 1)) fail(400, 'The pilot revision is invalid. Please reload.');
  if (body.revision !== undefined && body.revision !== current) fail(409, 'Your pilot changed in another window. Reload to see the latest progress.');
}
function numeric(value) {
  if (value === null) return null;
  if (typeof value !== 'number' || !Number.isFinite(value) || Math.abs(value) > 1e12) fail(400, 'Enter a number between -1,000,000,000,000 and 1,000,000,000,000, or leave it blank.');
  return value;
}

export function installPilotRoutes({ app, wrap, needSession, baseUrl, limited, cookieOpts }) {
  const needPilot = wrap(async (req, res, next) => {
    const auth = readCookie(req.cookies[COOKIE]);
    const displayedPilot = req.get('x-pilot-id');
    if (auth && displayedPilot !== undefined && displayedPilot !== auth.id) fail(409, 'Your signed-in business changed. Reload your pilot before saving.');
    const owner = auth && await store.getSession(auth.id);
    const pilot = owner && await store.getPilot(auth.id);
    if (!owner || !pilot) return res.status(401).json({ error: 'Your pilot sign-in has expired. Ask for a new sign-in link.' });
    req.pilot = pilot; req.pilotOwner = owner; req.pilotExpiry = auth.expiresAt;
    next();
  });
  const save = async (req, res, pilot) => {
    pilot.revision = req.pilot.revision + 1;
    pilot.updatedAt = new Date(Date.now()).toISOString();
    const saved = await store.updatePilot(req.pilot.id, pilot, req.pilot.revision);
    if (!saved) fail(409, 'Your pilot changed in another window. Reload to see the latest progress.');
    res.json({ pilot: pilotView(saved) });
  };
  app.post('/api/session/pilot-link', needSession, wrap(async (req, res) => {
    if (await limited(req, `pilot-link:${req.s.id}`, 5, 600e3)) fail(429, 'Too many access links requested. Please wait a few minutes.');
    const { pilot } = await ensurePilot(req.s);
    res.json({ pilot: pilotView(pilot), access: await issuePilotAccess(req.s, pilot, baseUrl(req)) });
  }));
  app.post('/api/pilot/access/redeem', wrap(async (req, res) => {
    if (await limited(req, 'pilot-code', 20, 600e3)) fail(429, 'Too many attempts. Please wait a few minutes.');
    const token = typeof req.body?.token === 'string' ? req.body.token : '';
    const invalid = () => fail(400, 'This access link is invalid, expired or already used. Request a new link to open your pilot.');
    if (!/^[a-f0-9]{32}\.[A-Za-z0-9_-]{43}$/.test(token)) return invalid();
    const id = token.split('.')[0];
    if (!(await store.getSession(id)) || !(await store.getPilot(id))) return invalid();
    if (!(await store.consumePilotAccess(id, store.sha256(token)))) return invalid();
    const expiresAt = Date.now() + PILOT_SESSION_MS;
    res.cookie(COOKIE, signedCookie(id, expiresAt), { ...cookieOpts, maxAge: PILOT_SESSION_MS });
    res.json({ ok: true, url: '/pilot.html', sessionExpiresAt: new Date(expiresAt).toISOString() });
  }));
  app.post('/api/pilot/request-access', wrap(async (req, res) => {
    const response = { ok: true, message: 'If a pilot is registered to that email, a fresh link will arrive shortly.' };
    if (await limited(req, 'pilot-email', 5, 3600e3)) fail(429, 'Too many requests. Please try again later.');
    const email = clip(req.body?.email, 200).toLowerCase();
    if (!emailPattern.test(email)) return res.json(response);
    if (!(await store.rateLimit(`pilot-email:${store.sha256(email)}`, 1, 60e3))) return res.json(response);
    try {
      const pilot = await store.pilotForEmail(email);
      const owner = pilot && await store.getSession(pilot.id);
      if (owner) await issuePilotAccess(owner, pilot, baseUrl(req));
    } catch (err) { console.error('Pilot access email could not be prepared:', err.name); }
    res.json(response);
  }));
  app.post('/api/pilot/logout', (req, res) => { res.clearCookie(COOKIE, cookieOpts); res.json({ ok: true }); });
  app.get('/api/pilot', needPilot, (req, res) => res.json({ pilot: pilotView(req.pilot), sessionExpiresAt: new Date(req.pilotExpiry).toISOString() }));
  app.post('/api/pilot/setup', needPilot, wrap(async (req, res) => {
    const body = object(req.body, ['projectName', 'startDate', 'revision']);
    revision(body, req.pilot.revision);
    const name = text(body.projectName, 160, 'Project name', true);
    const startDate = date(body.startDate);
    await save(req, res, { ...req.pilot, status: 'active', project: { name, startDate, endDate: threeMonthsAfter(startDate) } });
  }));
  app.post('/api/pilot/actions/:id', needPilot, wrap(async (req, res) => {
    if (req.pilot.status !== 'active') fail(409, 'Set up your live project before updating pilot actions.');
    const body = object(req.body, ['status', 'ownerRole', 'dueDate', 'notes', 'revision']);
    revision(body, req.pilot.revision);
    const index = req.pilot.actions.findIndex(action => action.id === req.params.id);
    if (index < 0) fail(404, 'That action was not found in your pilot.');
    const next = { ...req.pilot.actions[index] };
    if ('status' in body) {
      if (!['pending', 'in_progress', 'done'].includes(body.status)) fail(400, 'Choose a valid action status.');
      next.status = body.status;
    }
    if ('ownerRole' in body) next.ownerRole = text(body.ownerRole, 120, 'Owner role');
    if ('dueDate' in body) next.dueDate = date(body.dueDate, false);
    if ('notes' in body) next.notes = text(body.notes, 2000, 'Notes');
    if (!Object.keys(body).some(key => key !== 'revision')) fail(400, 'Choose an action detail to update.');
    const actions = [...req.pilot.actions]; actions[index] = next;
    await save(req, res, { ...req.pilot, actions });
  }));
  app.post('/api/pilot/measures/:id', needPilot, wrap(async (req, res) => {
    if (req.pilot.status !== 'active') fail(409, 'Set up your live project before recording pilot results.');
    const body = object(req.body, ['baseline', 'actual', 'unit', 'notes', 'revision']);
    revision(body, req.pilot.revision);
    const index = req.pilot.measures.findIndex(measure => measure.id === req.params.id);
    if (index < 0) fail(404, 'That measure was not found in your pilot.');
    const next = { ...req.pilot.measures[index] };
    if ('baseline' in body) next.baseline = numeric(body.baseline);
    if ('actual' in body) next.actual = numeric(body.actual);
    if ('unit' in body) next.unit = text(body.unit, 40, 'Unit');
    if ('notes' in body) next.notes = text(body.notes, 2000, 'Notes');
    if (!Object.keys(body).some(key => key !== 'revision')) fail(400, 'Choose a measure to update.');
    const measures = [...req.pilot.measures]; measures[index] = next;
    await save(req, res, { ...req.pilot, measures });
  }));
  return { needPilot };
}
