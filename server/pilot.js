/* An owner pilot uses the approved plan; no additional AI calls or invented results. */
import crypto from 'node:crypto';
import { config } from './config.js';
import * as store from './store.js';
import { sendPilotAccess } from './mail.js';
import { SESSION_COOKIE, cookieOpts as httpCookieOpts } from './http.js';
import { STAFF_COOKIE, STAFF_SESSION_MS, staffFromCookie, staffRouteCheck, staffRecordCheck, staffReply, staffCookie } from './staff.js';
import { firstNameOf } from './prompts.js';

export const PILOT_LINK_MS = 5 * 60e3;
export const PILOT_SESSION_MS = 12 * 3600e3;
/* The iPhone app keeps its owner signed in for 30 days (signing out, changing the password or deleting
   ends it sooner). The app says who it is with the X-BL-Client header, which a web page on another
   site cannot add to a request. */
export const APP_SESSION_MS = 30 * 864e5;
const sessionLength = req => (/^BaseLattice-iOS\//.test(req.get('x-bl-client') || '') ? APP_SESSION_MS : PILOT_SESSION_MS);
const COOKIE = 'bl_p';
const clip = (value, max) => String(value ?? '').trim().slice(0, max);
const emailPattern = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
export class PilotError extends Error {
  constructor(status, message) { super(message); this.status = status; this.ownerMessage = true; }
}
export const fail = (status, message) => { throw new PilotError(status, message); };

export function pilotView(pilot) {
  if (!pilot) return null;
  const total = pilot.actions.length;
  const completed = pilot.actions.filter(action => action.status === 'done').length;
  return { ...pilot, progress: { total, completed, percent: total ? Math.round(completed / total * 100) : 0 } };
}
/* Who the pilot belongs to: the email and name on the invitation (or its access request), or for a
   conversation begun from Start (no invitation) the email the owner confirmed with a code. */
async function registeredContact(owner) {
  // No invitation code: DynamoDB refuses a lookup with an empty key, so never ask.
  const invitation = owner.invite_code ? await store.getInvite(owner.invite_code) : null;
  const request = invitation?.request_id ? await store.getRequest(invitation.request_id) : null;
  // The email the owner confirmed with a code, also when an invitation exists but holds no email (a
  // student's test business): without it a requested sign-in link went nowhere.
  const login = await store.getPilotLogin(owner.id).catch(() => null);
  const confirmed = login?.emailVerifiedAt ? login.email : '';
  const email = clip(request?.email || invitation?.email || confirmed, 200);
  return { email: emailPattern.test(email) ? email : '', name: clip(request?.name || invitation?.name || owner.owner_name, 120) };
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
  // A plan with no first steps still opens a workspace (with no tasks yet): the interview is enough.
  plan.first_workflow ||= { name: '', why_first: '' };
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

export async function issuePilotAccess(owner, pilot, site, ms = PILOT_LINK_MS, { quiet = false } = {}) {
  const secret = store.randomToken(32);
  const token = `${owner.id}.${secret}`;
  const expiresAt = Date.now() + ms;
  await store.putPilotAccess(owner.id, store.sha256(token), expiresAt);
  const url = `${site}/pilot?token=${encodeURIComponent(token)}`;
  const contact = await registeredContact(owner);
  let email = { sent: false, reason: 'No email address is registered for this onboarding.' };
  // quiet: the page is opening the workspace there and then, so no email is needed.
  if (quiet) email = { sent: false, reason: 'Opened on this device.' };
  else if (contact.email) {
    try { email = await sendPilotAccess({ to: contact.email, name: contact.name, business: pilot.businessName, link: url, expiresAt: new Date(expiresAt).toISOString(), site }); }
    catch { email = { sent: false, reason: 'Email could not be sent. You can still open your pilot here.' }; }
    email.to = contact.email;
  }
  return { url, expiresAt: new Date(expiresAt).toISOString(), email };
}

/* ---------- sign-in address and password ---------- */
const scrypt = (password, salt) => new Promise((ok, no) => crypto.scrypt(password, salt, 64, { N: 16384, r: 8, p: 1 }, (e, k) => (e ? no(e) : ok(k))));
export async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  return `s1$${salt.toString('base64url')}$${(await scrypt(password, salt)).toString('base64url')}`;
}
export async function checkPassword(password, stored) {
  const [kind, salt, hash] = String(stored || '').split('$');
  if (kind !== 's1' || !salt || !hash) { await scrypt(password || 'x', 'no-password-set'); return false; }
  const key = await scrypt(password, Buffer.from(salt, 'base64url'));
  const want = Buffer.from(hash, 'base64url');
  return want.length === key.length && crypto.timingSafeEqual(key, want);
}
export function slugify(name) {
  const s = String(name || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/&/g, ' and ').replace(/\b(llc|ltd|fze|fzco|fz|inc|co|company|est|trading)\b\.?/g, ' ')
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '');
  return s.length >= 3 ? s : `pilot-${s || 'business'}`.slice(0, 40);
}
/* Gives a pilot its readable address the first time it is needed; later calls return the same one. */
export async function ensurePilotLogin(pilot) {
  const login = (await store.getPilotLogin(pilot.id)) || {};
  if (login.slug) return login;
  const base = slugify(pilot.businessName);
  for (let i = 1; i <= 50; i++) {
    const slug = i === 1 ? base : `${base.slice(0, 36)}-${i}`;
    if (await store.claimPilotSlug(slug, pilot.id)) return { ...login, slug };
  }
  // Very common names: add a short random tag instead (for example acme-k7q2).
  for (let i = 0; i < 8; i++) {
    const slug = `${base.slice(0, 36)}-${crypto.randomBytes(3).toString('base64url').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 4).padEnd(4, 'x')}`;
    if (await store.claimPilotSlug(slug, pilot.id)) return { ...login, slug };
  }
  fail(500, 'We could not prepare a sign-in address. Please try again.');
}
const hasPasskeys = login => { try { const list = JSON.parse(login.passkeys_json || '[]'); return Array.isArray(list) && list.length > 0; } catch { return false; } };
export const loginView = (login, site) => ({ slug: login.slug, url: `${site}/pilot/${login.slug}`, email: login.email || null, hasPassword: !!login.hash, hasPasskey: hasPasskeys(login), passwordSetAt: login.passwordSetAt || null, lastSignInAt: login.lastSignInAt || null });

const signature = value => crypto.createHmac('sha256', config.sessionSecret).update(`pilot:${value}`).digest('base64url');
/* Signs the owner in to their workspace (the password sign-in and the emailed-code sign-in). */
export async function signInToPilot(req, res, id) {
  await store.updatePilotLogin(id, { lastSignInAt: new Date(Date.now()).toISOString() });
  const ms = sessionLength(req), expiresAt = Date.now() + ms;
  res.clearCookie(STAFF_COOKIE, httpCookieOpts);
  res.cookie(COOKIE, signedCookie(id, expiresAt), { ...httpCookieOpts, maxAge: ms });
  return new Date(expiresAt).toISOString();
}
// The business whose workspace this request is signed in to (the bl_p cookie), or null.
export const pilotSignedIn = req => readCookie(req.cookies?.[COOKIE])?.id || null;
function signedCookie(id, expiresAt) { const value = `${id}.${expiresAt}`; return `${value}.${signature(value)}`; }
function readCookie(value) {
  if (typeof value !== 'string' || !/^[a-f0-9]{32}\.\d{10,16}\.[A-Za-z0-9_-]{43}$/.test(value)) return null;
  const [id, expiry, mac] = value.split('.');
  const expected = signature(`${id}.${expiry}`);
  if (Number(expiry) <= Date.now() || !crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(expected))) return null;
  return { id, expiresAt: Number(expiry) };
}

// Which workspace this browser is signed in to (owner or staff cookie), or null. For reads that work
// signed out too, such as which Rodo to show (GET /api/pilot/rodo-theme in onboarding.js).
export async function signedInPilotId(req) {
  const auth = readCookie(req.cookies?.[COOKIE]);
  if (auth) return auth.id;
  if (!req.cookies?.[STAFF_COOKIE]) return null;
  const staff = await staffFromCookie(req.cookies[STAFF_COOKIE]).catch(() => null);
  return staff?.ownerId || null;
}
/* The signed-in workspace on this request, if any (for public reads such as which Rodo to show). */
export const pilotIdFromCookie = req => readCookie(req.cookies?.[COOKIE])?.id || null;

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
    // Staff (staff.js): no owner cookie, a valid staff cookie, and a route their role allows.
    // The app's teammate (team.js, cookie bl_m) reaches Rodo's modules the same way, as the role "member".
    const appMember = !readCookie(req.cookies[COOKIE]) && !req.cookies[STAFF_COOKIE] && req.cookies.bl_m;
    if (!readCookie(req.cookies[COOKIE]) && (req.cookies[STAFF_COOKIE] || appMember)) {
      const staff = appMember ? await (await import('./team.js')).memberFromCookie(req.cookies.bl_m) : await staffFromCookie(req.cookies[STAFF_COOKIE]);
      const pilot = staff && await store.getPilot(staff.ownerId).catch(() => null);
      const owner = pilot && await store.getSession(staff.ownerId);
      if (!staff || !pilot || !owner || owner.deleting) { if (!appMember) res.clearCookie(STAFF_COOKIE, cookieOpts); return res.status(401).json({ error: 'Your sign-in has ended. Sign in again, or ask the owner for a new invitation.' }); }
      const displayed = req.get('x-pilot-id');
      if (displayed !== undefined && displayed !== pilot.id) fail(409, 'Your signed-in business changed. Reload before saving.');
      const denied = staffRouteCheck(staff.role, req.method, req.path) || await staffRecordCheck(staff, pilot.id, req.method, req.path, req.body);
      if (denied) return res.status(403).json({ error: denied });
      if (!staff.lastSeenAt || Date.now() - Date.parse(staff.lastSeenAt) > 3600e3) store.touchTeamAccess(pilot.id, staff.memberId);
      req.pilot = pilot; req.pilotOwner = owner; req.pilotExpiry = staff.expiresAt; req.staff = staff;
      const json = res.json.bind(res);
      res.json = body => json(staffReply(staff, body));
      return next();
    }
    const auth = readCookie(req.cookies[COOKIE]);
    const displayedPilot = req.get('x-pilot-id');
    if (auth && displayedPilot !== undefined && displayedPilot !== auth.id) fail(409, 'Your signed-in business changed. Reload your pilot before saving.');
    const owner = auth && await store.getSession(auth.id);
    let pilot;
    try { pilot = owner && await store.getPilot(auth.id); }
    catch (err) { if (err instanceof store.WorkspaceConflict) fail(409, err.message); throw err; }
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
    res.json({ pilot: pilotView(pilot), access: await issuePilotAccess(req.s, pilot, baseUrl(req), undefined, { quiet: req.body?.quiet === true }) });
  }));
  app.post('/api/pilot/access/redeem', wrap(async (req, res) => {
    if (await limited(req, 'pilot-code', 20, 600e3)) fail(429, 'Too many attempts. Please wait a few minutes.');
    const token = typeof req.body?.token === 'string' ? req.body.token : '';
    const invalid = () => fail(400, 'This access link is invalid, expired or already used. Request a new link to open your pilot.');
    if (!/^[a-f0-9]{32}\.[A-Za-z0-9_-]{43}$/.test(token)) return invalid();
    const id = token.split('.')[0];
    if (!(await store.getSession(id)) || !(await store.getPilot(id))) return invalid();
    if (!(await store.consumePilotAccess(id, store.sha256(token)))) return invalid();
    const ms = sessionLength(req), expiresAt = Date.now() + ms;
    res.cookie(COOKIE, signedCookie(id, expiresAt), { ...cookieOpts, maxAge: ms });
    res.json({ ok: true, url: '/pilot', sessionExpiresAt: new Date(expiresAt).toISOString() });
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
  /* The sign-in page of one workspace shows that business's name and logo. Public on purpose: it gives
     only what the address already implies (the name) and the logo the owner chose for their documents. */
  app.get('/api/pilot/brand', wrap(async (req, res) => {
    const slug = typeof req.query?.slug === 'string' && /^[a-z0-9-]{3,44}$/.test(req.query.slug) ? req.query.slug : '';
    if (!slug || await limited(req, 'pilot-brand', 60, 600e3)) return res.json({ brand: null });
    const id = await store.pilotIdForSlug(slug);
    const [pilot, profile] = id ? await Promise.all([store.getPilot(id), store.wsProfile(id)]) : [null, null];
    if (!pilot) return res.json({ brand: null });
    const logo = typeof profile?.logo === 'string' && /^data:image\/(png|jpeg|webp);base64,/.test(profile.logo) && profile.logo.length <= 200000 ? profile.logo : null;
    res.set('Cache-Control', 'public, max-age=300');
    res.json({ brand: { name: String(profile?.companyName || pilot.businessName || '').slice(0, 80) || null, logo } });
  }));
  app.post('/api/pilot/login', wrap(async (req, res) => {
    const wrong = () => fail(401, 'That email and password don’t match. Check them, or email yourself a sign-in link.');
    if (await limited(req, 'pilot-login', 10, 600e3)) fail(429, 'Too many attempts. Please wait a few minutes.');
    const email = clip(req.body?.email, 200).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password.slice(0, 200) : '';
    const slug = typeof req.body?.slug === 'string' && /^[a-z0-9-]{3,44}$/.test(req.body.slug) ? req.body.slug : '';
    if (!emailPattern.test(email) || !password) return wrong();
    if (!(await store.rateLimit(`pilot-login:${store.sha256(email)}`, 8, 900e3))) fail(429, 'Too many attempts for this email. Please wait 15 minutes, or email yourself a sign-in link.');
    const id = slug ? await store.pilotIdForSlug(slug) : (await store.pilotForEmail(email))?.id;
    const login = id ? await store.getPilotLogin(id) : null;
    const ok = await checkPassword(password, login?.hash);
    if ((!ok || login.email !== email) && slug && id) {
      // Staff sign in at the business address with the email and password they chose when joining.
      const access = (await store.teamAccessList(id)).find(a => a.status === 'joined' && a.staff_role && a.email === email);
      if (access && await checkPassword(password, access.hash) && await store.getSession(id) && await store.getPilot(id)) {
        await store.setTeamAccessFields(id, access.member_id, { last_signed_in_at: new Date(Date.now()).toISOString() });
        const expiresAt = Date.now() + STAFF_SESSION_MS;
        res.clearCookie(COOKIE, cookieOpts);
        res.cookie(STAFF_COOKIE, staffCookie(id, access.member_id, access.gen, expiresAt), { ...cookieOpts, maxAge: STAFF_SESSION_MS });
        return res.json({ ok: true, staff: true, sessionExpiresAt: new Date(expiresAt).toISOString() });
      }
    }
    if (!ok || login.email !== email || !(await store.getSession(id)) || !(await store.getPilot(id))) return wrong();
    res.json({ ok: true, sessionExpiresAt: await signInToPilot(req, res, id) });
  }));
  const detailsFor = (req, login) => ({ ...loginView(login, baseUrl(req)), email: login.email || req.pilot.ownerEmail || null, emailLocked: !!req.pilot.ownerEmail, emailVerified: !!login.emailVerifiedAt });
  app.get('/api/pilot/login-details', needPilot, wrap(async (req, res) => {
    res.json({ login: detailsFor(req, await ensurePilotLogin(req.pilot)) });
  }));
  app.post('/api/pilot/password', needPilot, wrap(async (req, res) => {
    if (await limited(req, `pilot-password:${req.pilot.id}`, 10, 3600e3)) fail(429, 'Too many changes. Please try again later.');
    const password = req.body?.password;
    if (typeof password !== 'string' || password.length < 10 || password.length > 200) fail(400, 'Use a password of at least 10 characters.');
    if (/^(.)\1+$/.test(password) || /^(?:0123456789|1234567890|password\d*|qwertyuiop)$/i.test(password)) fail(400, 'That password is too easy to guess. Try a short phrase you will remember.');
    const email = (req.pilot.ownerEmail || clip(req.body?.email, 200)).toLowerCase();
    if (!emailPattern.test(email)) fail(400, 'Enter the email you will sign in with.');
    const login = await ensurePilotLogin(req.pilot);
    const set = { email, hash: await hashPassword(password), passwordSetAt: new Date(Date.now()).toISOString() };
    await store.updatePilotLogin(req.pilot.id, set);
    // Without a registered email, signing in by email alone needs this index (with one, email is that address).
    if (!req.pilot.ownerEmail) await store.indexPilotLoginEmail(req.pilot, email, login.email);
    res.json({ login: detailsFor(req, { ...login, ...set }) });
  }));
  app.post('/api/pilot/logout', (req, res) => { res.clearCookie(COOKIE, cookieOpts); res.clearCookie(STAFF_COOKIE, cookieOpts); res.json({ ok: true }); });
  /* Delete the whole business while signed in to the workspace (for example on a phone signed in with a
     password, which has no planning cookie). The same deletion as /api/session/delete; teammates lose access. */
  app.post('/api/pilot/delete', needPilot, wrap(async (req, res) => {
    if (req.body?.confirm !== 'DELETE') fail(400, 'Confirm that you want to delete everything.');
    if (await limited(req, `pilot-delete:${req.pilot.id}`, 5, 600e3)) fail(429, 'Please wait a few minutes and try again.');
    await store.deleteSession(req.pilot.id);
    res.clearCookie(COOKIE, cookieOpts);
    res.clearCookie(SESSION_COOKIE, cookieOpts);
    res.json({ ok: true });
  }));
  /* Who is signed in, for the workspace's greeting and its account row: the owner, or a teammate. */
  const personOf = req => {
    const name = String((req.staff ? req.staff.name : req.pilotOwner?.owner_name) || '').trim().slice(0, 80);
    return { name, first: firstNameOf(name), owner: !req.staff };
  };
  app.get('/api/pilot', needPilot, (req, res) => res.json({ pilot: pilotView(req.pilot), person: personOf(req), sessionExpiresAt: new Date(req.pilotExpiry).toISOString() }));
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
