/* PILOT & INTERVIEW module: invite code → conversation → plan → confirm (which starts the pilot).
   Pilot sign-in, workspace and assistant routes live in pilot.js, workspace.js and assistant.js.
   See docs/MODULES.md for which files each module owns. */
import crypto from 'node:crypto';
import { config } from './config.js';
import * as store from './store.js';
import { sessionIdFor, randomToken } from './store.js';
import { interviewTurn, effectiveLimits, assistantCall, aiEnabled, interviewReserve, LimitError, correctTexts } from './ai.js';
import { applyTexts, listTexts, mayBeStale } from './corrections.js';
import { ownerError, reopensAt } from './errors.js';
import { dispatchGeneration, clean } from './generate.js';
import { SECTIONS, SECTION_IDS, FIRST_QUESTION, SKIP_TEXT, firstQuestion, openerText, knownQuestion, OPENER_SYSTEM, OPENER_SCHEMA, NOTE_GROUPS, NOTE_KINDS, CHANGE_QUESTION, firstNameOf } from './prompts.js';
import { pilotView, hashPassword, checkPassword, ensurePilotLogin, signedInPilotId, signInToPilot } from './pilot.js';
import { accessNow, CLOSED } from './access.js';
import { mailEnabled, sendSignInCode, sendRequestReceived, notifyAdminOfRequest, notifyAdminOfLimit } from './mail.js';
import { wrap, baseUrl, limited, cookieOpts, SESSION_COOKIE } from './http.js';
import { installPasskeyRoutes } from './passkeys.js';
import { installAppleRoutes } from './apple.js';

const GENERATION_TIMEOUT_MS = 6 * 60e3;
const WAIT_READS_SYSTEM = `You are BaseLattice, a calm business assistant. The owner is waiting about a minute while their business plan is written.
Pick 3 short reads worth their minute, each about businesses like theirs: one practical idea (kind "idea"), one common pattern in their kind of business (kind "pattern"), and one thing to keep an eye on (kind "watch").
Use general, well-established business knowledge only. Never invent news, events, dates, statistics, prices, studies or company names, and never say something happened recently.
Plain, warm, specific to what they told you. Title up to 8 words; text one or two short sentences. No names of people.`;
const WAIT_READS_SCHEMA = { type: 'object', additionalProperties: false, required: ['reads'], properties: { reads: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['kind', 'title', 'text'], properties: { kind: { type: 'string', enum: ['idea', 'pattern', 'watch'] }, title: { type: 'string' }, text: { type: 'string' } } } } } };

/* Owner sign-in before the workspace exists: while the plan is written the owner sets an email and
   password (stored on the same login record the workspace uses later), gets an email when the plan
   is ready, and signs in with them. That sign-in is this signed cookie: <session id>.<expiry>.<mac>. */
const OWNER_COOKIE = 'bl_o', OWNER_MS = 30 * 864e5;
const ownerMac = v => crypto.createHmac('sha256', config.sessionSecret).update(`onboard:${v}`).digest('base64url');
const ownerCookie = (id, exp) => `${id}.${exp}.${ownerMac(`${id}.${exp}`)}`;
function ownerCookieId(value) {
  const m = typeof value === 'string' && value.match(/^([a-f0-9]{32})\.(\d{10,16})\.([A-Za-z0-9_-]{43})$/);
  if (!m || Number(m[2]) < Date.now()) return null;
  const want = ownerMac(`${m[1]}.${m[2]}`);
  return crypto.timingSafeEqual(Buffer.from(m[3]), Buffer.from(want)) ? m[1] : null;
}
/* The private planning link opens the conversation on another device, for 30 days and only until the workspace opens;
   from then on it leads to the sign-in page. It is signed for this one use and never holds the browser's own key
   (28 Dec 2026: the old link was that key, so it opened the whole business for good). */
const RESUME_MS = 30 * 864e5;
const resumeMac = v => crypto.createHmac('sha256', config.sessionSecret).update(`resume:${v}`).digest('base64url');
const resumeUrl = (req, id) => { const v = `${id}.${Date.now() + RESUME_MS}`; return `${baseUrl(req)}/resume/${v}.${resumeMac(v)}`; };
function resumeId(value) {
  const m = value.match(/^([a-f0-9]{32})\.(\d{10,16})\.([A-Za-z0-9_-]{43})$/);
  if (!m) return value ? sessionIdFor(value) : null; // a link from before 28 Dec 2026
  if (Number(m[2]) < Date.now()) return null;
  return crypto.timingSafeEqual(Buffer.from(m[3]), Buffer.from(resumeMac(`${m[1]}.${m[2]}`))) ? m[1] : null;
}
const emailPattern = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
// The email the owner gave when asking for access (or the one on the invitation): sign-in uses it.
async function registeredEmail(s) {
  const inv = s.invite_code ? await store.getInvite(s.invite_code).catch(() => null) : null;
  const request = inv?.request_id ? await store.getRequest(inv.request_id).catch(() => null) : null;
  const email = clean(request?.email || inv?.email, 200).toLowerCase();
  return emailPattern.test(email) ? email : '';
}

async function loadSession(req) {
  const token = req.cookies[SESSION_COOKIE];
  const signedIn = token ? null : ownerCookieId(req.cookies[OWNER_COOKIE]);
  if (!token && !signedIn) return null;
  let s = await store.getSession(token ? sessionIdFor(token) : signedIn);
  // A plan draft that never finished (for example the server stopped) must not block the owner.
  if (s?.status === 'generating' && Date.now() - (s.gen_started || 0) > GENERATION_TIMEOUT_MS) {
    s = await store.updateSession(s.id, { status: s.gen_prev_status || 'interview', gen_error: 'Creating your plan took too long. Please try again.' }, [{ attr: 'status', ne: 'x' }], ['gen_started', 'gen_feedback', 'gen_prev_status']);
  }
  return s;
}
export const needSession = wrap(async (req, res, next) => {
  const s = await loadSession(req);
  if (!s) return res.status(401).json({ error: 'No saved plan found. Use your invitation code or private planning link.' });
  req.s = s;
  next();
});
const getMap = s => JSON.parse(s.map_json || '{}');
const getNotes = s => { try { const n = JSON.parse(s.notes_json || '[]'); return Array.isArray(n) ? n : []; } catch { return []; } };
/* Business notes from this turn. A note keeps the answer it first came from until its text changes;
   notes the owner corrected stay exactly as the owner wrote them. */
function mergeNotes(prev, incoming, turn, source) {
  const byId = new Map(prev.map(n => [n.id, n])), seen = new Set(), out = [];
  for (const n of Array.isArray(incoming) ? incoming : []) {
    const id = clean(n?.id, 40).toLowerCase().replace(/[^a-z0-9-]+/g, '-').replace(/^-+|-+$/g, '');
    const text = clean(n?.text, 240);
    if (!id || !text || seen.has(id) || !NOTE_GROUPS.includes(n.group) || !NOTE_KINDS.includes(n.kind)) continue;
    seen.add(id);
    const old = byId.get(id);
    if (old?.edited) { out.push(old); continue; }
    const same = old && old.text === text && old.kind === n.kind && old.group === n.group;
    out.push({ id, group: n.group, kind: n.kind, text, source: same ? old.source : source, turn: same ? old.turn : turn });
  }
  for (const o of prev) if (o.edited && !seen.has(o.id)) out.push(o);
  return out.slice(0, 16);
}

async function loginState(s) {
  const login = (await store.getPilotLogin(s.id).catch(() => null)) || {};
  const registered = login.email ? '' : await registeredEmail(s);
  return {
    email: login.email || registered || null, emailLocked: !!(login.email || registered), hasPassword: !!login.hash,
    // Details collected at the end of a conversation begun from Start (no invitation): the email is confirmed with a code.
    verified: !!login.emailVerifiedAt, name: s.owner_name || null, phone: s.owner_phone || null,
  };
}

/* Signed in (with an emailed code or a passkey): to the workspace when it exists, else back to the conversation. */
async function finishSignIn(req, res, id) {
  const pilot = await store.getPilot(id);
  if (pilot) {
    const slug = (await ensurePilotLogin(pilot)).slug;
    return res.json({ ok: true, workspace: true, slug, sessionExpiresAt: await signInToPilot(req, res, id) });
  }
  const exp = Date.now() + OWNER_MS;
  res.cookie(OWNER_COOKIE, ownerCookie(id, exp), { ...cookieOpts, maxAge: OWNER_MS });
  res.json({ ok: true, workspace: false });
}

/* ---------- Start with no invitation code ----------
   Anyone can start a conversation with Rodo. All onboarding conversations together may spend
   limits.onboardingDailyUsd a day (admin setting); once reached, Start shows a short contact form
   instead. Whether chats already going may finish is limits.onboardingCapStopsChats.
   The admin also decides who may start, and how many clients are taken in, on Clients (access.js).
   Returns null when a conversation can start, else why not: places | test | day | limit. */
async function startClosed() {
  const access = await accessNow();
  if (!access.open) return access.mode === 'test' ? 'test' : access.full ? 'places' : 'day';
  return (await budgetOpen()) ? null : 'limit';
}
async function budgetOpen() {
  if (!(await aiEnabled())) return false;
  const L = await effectiveLimits();
  const [{ usd }, all] = await Promise.all([store.onboardingSpend(), store.spend()]);
  // A new conversation also needs room above the part of the day kept for interviews already going (row 13),
  // so it never starts only to stop at its first answer.
  const reserve = interviewReserve(L);
  return Number.isFinite(L.onboardingDailyUsd) && usd < L.onboardingDailyUsd && all.today.usd < L.dailyUsd - reserve && all.month.usd < L.monthlyUsd - reserve;
}
/* Case 02, row 13: an interview already going that an AI limit stops says when Rodo can go on, and the team is
   told by email (at most once an hour, so a busy day sends one note, not one per answer). */
async function interviewStopped(s, err, localNow) {
  const code = err?.code, when = code === 'monthly' ? '' : reopensAt(localNow);
  const answers = (s.turns || 0);
  try {
    const last = Number(await store.getSetting('limit_alert_at', 0)) || 0;
    if (Date.now() - last > 3600e3) { await store.setSetting('limit_alert_at', Date.now()); await notifyAdminOfLimit({ business: s.business_name || '', code, answers, when: when || 'when the team raises the monthly limit' }); }
  } catch (e) { console.error('limit alert', e?.message); }
  return code === 'monthly'
    ? 'BaseLattice needs a break. Your answers are saved, and our team has been told: we’ll email you as soon as BaseLattice can go on, right where you left off.'
    : `BaseLattice needs a short break. Your answers are saved, and our team has been told. BaseLattice can go on ${when}, right where you left off.`;
}
// The Start page asks on every visit, so its answer is kept for a few seconds; starting a conversation always checks again.
let startSeen = { at: 0, closed: null };
async function startClosedSoon() {
  if (Date.now() - startSeen.at > (config.tableName ? 10e3 : 0)) startSeen = { closed: await startClosed(), at: Date.now() };
  return startSeen.closed;
}

/* ---------- 6-digit email codes ----------
   One code at a time per purpose, kept (as a MAC, never the code) on the onboarding record. 10 minutes,
   5 tries, a new code at most every 30 seconds. With no email set up and canned AI (laptop and test
   site) the reply carries the code, so the flow can be tried without email. */
const CODE_MS = 10 * 60e3, CODE_TRIES = 5, CODE_GAP_MS = 30e3;
const codeMac = (purpose, id, code) => crypto.createHmac('sha256', config.sessionSecret).update(`code:${purpose}:${id}:${code}`).digest('base64url');
const showCodeInReply = () => !mailEnabled && config.aiMode === 'mock';
const readJson = v => { try { return JSON.parse(v || 'null'); } catch { return null; } };
async function sendCode(req, { s, purpose, email, name }) {
  const field = `${purpose}_code_json`, prev = readJson(s[field]);
  const wait = prev?.sent_at ? CODE_GAP_MS - (Date.now() - prev.sent_at) : 0;
  if (wait > 0) return { status: 429, body: { error: `Please wait ${Math.ceil(wait / 1000)} seconds before asking for a new code.`, wait: Math.ceil(wait / 1000) } };
  const code = String(crypto.randomInt(0, 1e6)).padStart(6, '0');
  await store.updateSession(s.id, { [field]: JSON.stringify({ email, mac: codeMac(purpose, s.id, code), exp: Date.now() + CODE_MS, tries: 0, sent_at: Date.now() }) });
  if (showCodeInReply()) { console.log(`[code] ${purpose} code for ${email}: ${code}`); return { body: { sent: true, devCode: code } }; }
  const sent = await sendSignInCode({ to: email, name, code, site: baseUrl(req) });
  if (!sent.sent) {
    console.error('[code] email not sent:', sent.reason);
    return { status: 502, body: { error: 'We couldn’t send the email just now. Check the address and try again in a minute.' } };
  }
  return { body: { sent: true } };
}
// ok | wrong | expired | tries
async function checkCode(s, purpose, email, code) {
  const field = `${purpose}_code_json`, c = readJson(s[field]);
  if (!c || c.email !== email) return 'expired';
  if (c.exp < Date.now()) return 'expired';
  if (c.tries >= CODE_TRIES) return 'tries';
  const want = codeMac(purpose, s.id, String(code || '').replace(/\D/g, '').slice(0, 6));
  if (!crypto.timingSafeEqual(Buffer.from(want), Buffer.from(c.mac))) {
    await store.updateSession(s.id, { [field]: JSON.stringify({ ...c, tries: c.tries + 1 }) });
    return c.tries + 1 >= CODE_TRIES ? 'tries' : 'wrong';
  }
  await store.updateSession(s.id, {}, [], [field]);
  return 'ok';
}
const CODE_PROBLEM = {
  wrong: 'That code isn’t right. Check the email and try again.',
  expired: 'That code has expired. Ask for a new one.',
  tries: 'Too many wrong codes. Ask for a new one.',
};
// The owner confirmed this email with a code: it becomes their sign-in.
async function confirmEmail(s, email) {
  const login = (await store.getPilotLogin(s.id).catch(() => null)) || {};
  await store.updatePilotLogin(s.id, { email, emailVerifiedAt: new Date().toISOString() });
  if (login.email !== email) await store.indexPilotLoginEmail({ id: s.id, createdAt: s.created_at || new Date().toISOString() }, email, login.email);
}

/* Phone numbers and emails typed in the setup chat are hidden before they are saved or read by the AI (28 Dec 2026: Rodo
   said it would not keep a customer's details, and the saved chat still showed them). Amounts and dates stay. */
export const hideContacts = text => String(text ?? '')
  .replace(/[^\s@<>()]+@[^\s@<>()]+\.[a-z]{2,}/gi, '[email hidden]')
  .replace(/(?<![\d.,])(?:(?:\+|00)\d(?:[\s()-]*\d){7,14}|0\d{1,3}[\s-]?\d{3}[\s-]?\d{3,4}|\d{10,14})(?![\d]|[.,]\d)/g, '[phone hidden]');
// Enough to make the workspace: Rodo says so (also when the owner asks for it early), or five answers of which at least
// one told him something about the business. Random typing never counts.
const canMake = (s, map, answers) => (!!s.ready && answers >= 1) || (answers >= 5 && Object.values(map).some(x => x?.summary));
// Letters and numbers only, so "Noor Perfumes." is the same name as "noor perfumes".
const plainName = v => String(v || '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
const nameGiven = (s, messages) => { const n = plainName(s.business_name); return !!n && (!!s.invite_code || s.name_confirmed === true || messages.some(m => m.role === 'user' && plainName(m.content).includes(n))); };
/* The name the owner typed on the ready page (28 Dec 2026: asked to build at once, Rodo never heard it, and the
   workspace was called "Your perfume shop"). The workspace takes it before its address and order numbers are made. */
async function nameBusiness(s, name) {
  if (s.business_name === name && s.name_confirmed) return;
  await store.updateSession(s.id, { business_name: name, name_confirmed: true });
  for (let i = 0; i < 3; i++) {
    const pilot = await store.getPilot(s.id);
    if (!pilot || pilot.businessName === name) break;
    if (await store.updatePilot(s.id, { ...pilot, businessName: name, revision: pilot.revision + 1, updatedAt: new Date().toISOString() }, pilot.revision)) break;
  }
  if (await store.wsProfile(s.id)) await store.wsSaveProfile(s.id, { companyName: name });
}
// What the owner's page shows. Admin uses it too, to view an onboarding.
export async function sessionState(s) {
  const map = getMap(s);
  const L = await effectiveLimits();
  const { messages, frameworks } = await store.sessionData(s.id);
  const fw = frameworks.at(-1);
  // A skipped question is not an answer.
  const answers = messages.filter(m => m.role === 'user' && m.content !== SKIP_TEXT).length;
  return {
    id: s.id,
    status: s.status,
    businessName: s.business_name || null,
    // Only a name the owner gave (typed, said in the chat, or on their invitation) is filled in for them at the end.
    nameGiven: nameGiven(s, messages),
    sections: SECTIONS.map(x => ({ ...x, summary: map[x.id]?.summary || '', status: map[x.id]?.status || 'empty' })),
    messages: messages.map(({ role, content, section }) => ({ role, content, section })),
    insight: s.insight || '',
    // What Rodo has understood so far; turn tells the page which notes changed with the latest answer.
    notes: getNotes(s),
    entry: s.entry || 'story',
    turn: s.turns || 0,
    ready: !!s.ready,
    answers,
    // The AI may say the map is ready before 5 answers when the owner gives a lot of detail.
    canGenerate: canMake(s, map, answers),
    turnsLeft: Math.max(0, L.maxInterviewTurns - s.turns),
    login: await loginState(s),
    revisionsLeft: Math.max(0, L.maxFrameworkVersions - frameworks.length),
    framework: fw ? { version: fw.version, data: JSON.parse(fw.json), confirmed: !!fw.confirmed_at } : null,
    review: fw ? { version: fw.version, checks: fw.review_checks || carriedChecks(fw, frameworks.at(-2)) } : null,
    // What changed since the previous draft (ROD-010): the parts that differ, and the guesses that are new.
    changes: fw && frameworks.length > 1 ? planChanges(JSON.parse(frameworks.at(-2).json), JSON.parse(fw.json), frameworks.at(-2).version) : null,
    generationError: s.gen_error || null,
    // Only expose actual persisted lifecycle state. No inferred research/verification phases.
    generation: {
      status: s.status === 'generating' ? 'in_progress' : s.gen_error ? 'failed' : fw ? 'ready' : 'idle',
      startedAt: s.status === 'generating' && Number.isFinite(s.gen_started) ? new Date(s.gen_started).toISOString() : null,
    },
    pilot: pilotView(await store.getPilot(s.id)),
  };
}
const stateOf = async id => sessionState(await store.getSession(id));
// ok | used | expired | invalid (unknown or withdrawn codes look the same).
export function inviteState(inv) {
  if (!inv || inv.revoked) return 'invalid';
  if (inv.expires_at && inv.expires_at < new Date().toISOString()) return 'expired';
  if ((inv.used_sessions || 0) >= (inv.max_sessions || 1)) return 'used';
  return 'ok';
}
const INVITE_PROBLEM = {
  invalid: 'We could not find that invitation. Check the code in your email.',
  expired: 'This invitation has expired.',
  used: 'This invitation has already been used.',
};

/* Which Rodo the app shows: the character and colour chosen on the admin's "Rodo" tab (server/admin.js
   writes the setting 'rodo_theme'; a recoloured picture is stored in chunks 'rodo_pic_<id>_<i>').
   public/app/assets/rodo-theme.js reads this on every page and remembers it, so Rodo shows with no delay.
   A signed-in workspace may pick its own character in Settings (profile.rodoCharacter); that wins over
   the admin's choice, and shows him in his own colours. No choice there: the admin's Rodo. */
export const RODO_STILLS = {
  classic: { art: 'hd', live: 'rodo-satchel-live.webp', portrait: 'rodo-satchel.webp' },
  christmas: { art: 'xmas', live: 'rodo-xmas-640.webp', portrait: 'rodo-xmas-373.webp' },
  squishy: { art: 'squishy', live: 'rodo-squishy-640.webp', portrait: 'rodo-squishy-373.webp' },
  cupcake: { art: 'cupcake', live: 'rodo-cupcake-640.webp', portrait: 'rodo-cupcake-373.webp' },
};
function installRodoThemeRoutes({ app }) {
  app.get('/api/pilot/rodo-theme', wrap(async (req, res) => {
    res.set('Cache-Control', 'private, no-store');
    const t = await store.getSetting('rodo_theme', null);
    // This workspace's own Rodo wins inside it (owner or staff); everyone else sees the team's choice.
    // rodoLook (character and colour, ROD-017) first; rodoCharacter is the earlier Settings pick, still read.
    const wsId = await signedInPilotId(req).catch(() => null);
    const prof = wsId ? await store.wsProfile(wsId).catch(() => null) : null;
    const own = prof?.rodoLook || (prof?.rodoCharacter ? { character: prof.rodoCharacter, color: null } : null);
    if (own && RODO_STILLS[own.character]) {
      const c = RODO_STILLS[own.character];
      return res.json({ v: `own-${own.character}-${own.color || ''}`, character: own.character, art: c.art, color: own.color || null, live: `/app/assets/${c.live}`, portrait: `/app/assets/${c.portrait}`, mine: true });
    }
    const character = RODO_STILLS[t?.character] ? t.character : 'classic', c = RODO_STILLS[character];
    // The classic Rodo is now Rodo with his satchel (Dec 2026): he has no recolour, and pictures stored for him earlier show older looks.
    const coloured = character !== 'classic' && !!(t?.color && t.live?.id && t.portrait?.id);
    const pic = (meta, own) => coloured ? `/api/pilot/rodo-pic/${meta.id}` : `/app/assets/${own}`;
    res.json({ v: t?.v || 0, character, art: c.art, color: coloured ? t.color : null, live: pic(t?.live, c.live), portrait: pic(t?.portrait, c.portrait) });
  }));
  // A picture never changes once stored (a new colour gets a new id), so browsers may keep it for a year.
  app.get('/api/pilot/rodo-pic/:id', wrap(async (req, res) => {
    const id = String(req.params.id || '');
    const t = /^[A-Za-z0-9_-]{8,40}$/.test(id) ? await store.getSetting('rodo_theme', null) : null;
    const metas = [t?.live, t?.portrait, t?.previous?.live, t?.previous?.portrait];
    const meta = metas.find(m => m?.id === id);
    if (!meta) return res.status(404).json({ error: 'Not found' });
    const parts = [];
    for (let i = 0; i < meta.parts; i++) {
      const part = await store.getSetting(`rodo_pic_${id}_${i}`, null);
      if (typeof part !== 'string') return res.status(404).json({ error: 'Not found' });
      parts.push(part);
    }
    res.set({ 'Content-Type': meta.type === 'image/png' ? 'image/png' : 'image/webp', 'Cache-Control': 'public, max-age=31536000, immutable' });
    res.send(Buffer.from(parts.join(''), 'base64'));
  }));
}

/* A guess the owner already marked right keeps that mark in the next draft when its words are unchanged. */
function carriedChecks(fw, prev) {
  if (!prev?.review_checks) return {};
  const before = JSON.parse(prev.json).assumptions || [], now = JSON.parse(fw.json).assumptions || [], out = {};
  now.forEach((a, i) => { const j = before.indexOf(a); if (j >= 0 && prev.review_checks[j] === 'right') out[i] = 'right'; });
  return out;
}
const PLAN_PARTS = [['one_line', 'Your business in one line'], ['how_it_makes_money', 'How you make money'], ['strategy', 'Why customers pick you'], ['priorities', 'Your priorities'], ['stages', 'How a job runs'], ['signals', 'Warning signs'], ['measures', 'Your numbers'], ['first_workflow', 'Where to start']];
function planChanges(a, b, fromVersion) {
  const same = k => JSON.stringify(a?.[k] ?? null) === JSON.stringify(b?.[k] ?? null);
  const before = new Set(a?.assumptions || []);
  return { from: fromVersion, parts: PLAN_PARTS.filter(([k]) => !same(k)).map(([, label]) => label), newGuesses: (b?.assumptions || []).filter(x => !before.has(x)), dropped: (a?.assumptions || []).filter(x => !(b?.assumptions || []).includes(x)).length };
}

/* The first question when Rodo already knows what the business does: the AI writes it, in a few seconds at
   most; otherwise (or when it cannot) Rodo asks about the customers. Always "Hi …, I'm Rodo." first. */
const OPENER_MS = 8000;
async function openerFor(s, { name, business, about }) {
  let timer;
  try {
    const out = await Promise.race([
      assistantCall({ pilotId: s.id, purpose: 'interview_opener', system: OPENER_SYSTEM, schema: OPENER_SCHEMA,
        messages: [{ role: 'user', content: `Business name: ${clean(business, 120) || '(not given)'}\nWhat BaseLattice was told about the business:\n${about}` }],
        mock: () => ({ question: knownQuestion(business) }) }),
      new Promise((_, fail) => { timer = setTimeout(() => fail(new Error('The opening question took too long.')), OPENER_MS); }),
    ]);
    return openerText({ name, business }, out?.question);
  } catch (err) { console.error('Interview opener failed:', err?.message || err); return openerText({ name, business }); }
  finally { clearTimeout(timer); }
}

export function installOnboardingRoutes({ app }) {
  installRodoThemeRoutes({ app });
  /* Look at an invitation without using it, so the start page can greet the owner or explain a problem.
     Gives only the state and the invited person's first name; rate limited like redeeming. */
  app.get('/api/invite/check', wrap(async (req, res) => {
    if (await limited(req, 'code-check', 20, 600e3)) return res.status(429).json({ error: 'Too many attempts. Please wait a few minutes.' });
    const code = clean(req.query?.code, 20).toUpperCase();
    const inv = code ? await store.getInvite(code) : null;
    const state = code ? inviteState(inv) : 'none';
    // started: this browser already has a conversation (its own private cookie), so it can carry on.
    const s = await loadSession(req).catch(() => null);
    res.set('cache-control', 'no-store').json({ state, ...(state === 'ok' && firstNameOf(clean(inv.name, 60)) ? { name: firstNameOf(clean(inv.name, 60)) } : {}), ...(s ? { started: { status: s.status, mine: !code || s.invite_code === code } } : {}) });
  }));

  app.post('/api/invite/redeem', wrap(async (req, res) => {
    if (await limited(req, 'code', 10, 600e3)) return res.status(429).json({ error: 'Too many attempts. Please wait a few minutes.' });
    const code = clean(req.body?.code, 20).toUpperCase();
    const inv = code ? await store.getInvite(code) : null;
    const bad = (state = inviteState(inv)) => res.status(400).json({ error: INVITE_PROBLEM[state] || INVITE_PROBLEM.invalid, state: state === 'ok' ? 'used' : state });
    if (inviteState(inv) !== 'ok') return bad();
    if (!(await store.useInvite(code))) return bad('used');
    const token = randomToken();
    // An invite made from an access request carries the business name the owner gave us; one the team made
    // (New client) is named after the business ("TEST – " marks a student's practice business).
    const known = inv.request_id ? clean((await store.getRequest(inv.request_id))?.business, 120)
      : clean(String(inv.label || '').replace(/^TEST\s*[–-]\s*/, ''), 120).replace(/^Invite$/, '');
    const s = await store.createSession(token, code, known || null);
    res.cookie(SESSION_COOKIE, token, { ...cookieOpts, maxAge: 90 * 864e5 });
    res.json({ ok: true, resumeUrl: resumeUrl(req, s.id) });
  }));

  /* Start: is there room for a new conversation today? started: this device already has one. */
  app.get('/api/session/start', wrap(async (req, res) => {
    const [s, closed] = await Promise.all([loadSession(req).catch(() => null), startClosedSoon()]);
    res.set('cache-control', 'no-store').json({ open: !closed, ...(s ? { started: { status: s.status } } : {}), ...(closed ? { reason: closed } : {}), ...CLOSED[closed || 'limit'] });
  }));

  /* Start a conversation with Rodo with no invitation code. A device that already has one carries on with it. */
  app.post('/api/session/start', wrap(async (req, res) => {
    const mine = await loadSession(req).catch(() => null);
    if (mine && req.cookies[SESSION_COOKIE]) return res.json({ ok: true, resumed: true, resumeUrl: resumeUrl(req, mine.id) });
    if (await limited(req, 'start', 6, 3600e3)) return res.status(429).json({ error: 'Too many new conversations from here. Please try again later.' });
    const closed = await startClosed();
    if (closed) return res.json({ ok: false, full: true, reason: closed, ...CLOSED[closed] });
    const token = randomToken();
    const s = await store.createSession(token, null, null);
    await store.updateSession(s.id, { source: 'start' });
    res.cookie(SESSION_COOKIE, token, { ...cookieOpts, maxAge: 90 * 864e5 });
    res.json({ ok: true, resumeUrl: resumeUrl(req, s.id) });
  }));

  /* When today's conversations are full: name and contact details, saved as an access request. */
  app.post('/api/session/start/lead', wrap(async (req, res) => {
    if (await limited(req, 'start-lead', 5, 3600e3)) return res.status(429).json({ error: 'Too many requests. Please try again later.' });
    const b = req.body || {};
    const r = { name: clean(b.name, 120), email: clean(b.email, 200).toLowerCase(), phone: clean(b.phone, 40), business: clean(b.business, 160), note: clean(b.note, 1500), offer: 'plan', source: 'start-full' };
    if (!r.name || !emailPattern.test(r.email)) return res.status(400).json({ error: 'Please add your name and a valid email.' });
    if (r.phone && !/^\+?[0-9 ()-]{6,20}$/.test(r.phone)) return res.status(400).json({ error: 'Check the phone number.' });
    if (b.consent !== true) return res.status(400).json({ error: 'Confirm that we can store your details and contact you.' });
    await store.createRequest(r);
    await Promise.all([sendRequestReceived({ to: r.email, name: r.name, business: r.business, site: baseUrl(req) }), notifyAdminOfRequest({ ...r, business: r.business || '(not given)' }, baseUrl(req))]);
    res.json({ ok: true });
  }));

  /* End of a conversation begun from Start: name, phone and email; the email is confirmed with a code
     and becomes the owner's sign-in (no password needed). */
  app.post('/api/session/details', needSession, wrap(async (req, res) => {
    if (await limited(req, `details:${req.s.id}`, 8, 3600e3)) return res.status(429).json({ error: 'Too many codes. Please try again later.' });
    const name = clean(req.body?.name, 120), phone = clean(req.body?.phone, 40);
    const email = clean(req.body?.email, 200).toLowerCase();
    // The iPhone app does not ask for the business name yet, so it is saved when given and never required here.
    const business = clean(req.body?.business, 120);
    if (!name) return res.status(400).json({ error: 'Please add your name.' });
    if (!emailPattern.test(email)) return res.status(400).json({ error: 'Enter a valid email.' });
    if (phone && !/^\+?[0-9 ()-]{6,20}$/.test(phone)) return res.status(400).json({ error: 'Check the phone number.' });
    const other = await store.sessionIdForEmail(email).catch(() => null);
    if (other && other !== req.s.id) return res.status(409).json({ error: 'This email already signs in to another BaseLattice workspace. Sign in with it, or use a different email.' });
    const s = await store.updateSession(req.s.id, { owner_name: name, ...(phone ? { owner_phone: phone } : {}) }) || req.s;
    if (business) await nameBusiness(s, business);
    const out = await sendCode(req, { s, purpose: 'email', email, name });
    res.status(out.status || 200).json(out.body);
  }));

  app.post('/api/session/details/verify', needSession, wrap(async (req, res) => {
    const email = clean(req.body?.email, 200).toLowerCase();
    const result = await checkCode(req.s, 'email', email, req.body?.code);
    if (result !== 'ok') return res.status(400).json({ error: CODE_PROBLEM[result], problem: result });
    await confirmEmail(req.s, email);
    res.json(await stateOf(req.s.id));
  }));

  /* Sign in with a code sent to the email: to the workspace when it exists, else back to the conversation.
     The reply never says whether the email is known. */
  app.post('/api/session/signin/code', wrap(async (req, res) => {
    if (await limited(req, 'signin-code', 10, 600e3)) return res.status(429).json({ error: 'Too many attempts. Please wait a few minutes.' });
    const email = clean(req.body?.email, 200).toLowerCase();
    if (!emailPattern.test(email)) return res.status(400).json({ error: 'Enter a valid email.' });
    if (!(await store.rateLimit(`signin-code:${store.sha256(email)}`, 5, 900e3))) return res.status(429).json({ error: 'Too many codes for this email. Please wait 15 minutes.' });
    const id = await store.sessionIdForEmail(email).catch(() => null);
    const s = id ? await store.getSession(id) : null;
    const login = s ? await store.getPilotLogin(id).catch(() => null) : null;
    // The sign-in email, or the owner email the invitation registered (a workspace opened from its
    // invitation link has no sign-in email saved yet, and its owner could not get a code).
    const pilot = s && !login?.email ? await store.getPilot(id).catch(() => null) : null;
    if (!s || (login?.email !== email && pilot?.ownerEmail?.toLowerCase() !== email)) return res.json({ sent: true });
    const out = await sendCode(req, { s, purpose: 'signin', email, name: s.owner_name });
    res.status(out.status || 200).json(out.body);
  }));

  app.post('/api/session/signin/verify', wrap(async (req, res) => {
    if (await limited(req, 'signin-verify', 20, 600e3)) return res.status(429).json({ error: 'Too many attempts. Please wait a few minutes.' });
    const email = clean(req.body?.email, 200).toLowerCase();
    const id = emailPattern.test(email) ? await store.sessionIdForEmail(email).catch(() => null) : null;
    const s = id ? await store.getSession(id) : null;
    const result = s ? await checkCode(s, 'signin', email, req.body?.code) : 'expired';
    if (result !== 'ok') return res.status(400).json({ error: CODE_PROBLEM[result], problem: result });
    const login = (await store.getPilotLogin(id).catch(() => null)) || {};
    // The code proved the email: keep it as the sign-in email when none was saved (invitation owners).
    if (!login.emailVerifiedAt || !login.email) await store.updatePilotLogin(id, { ...(!login.email && { email }), ...(!login.emailVerifiedAt && { emailVerifiedAt: new Date().toISOString() }) });
    return finishSignIn(req, res, id);
  }));

  // Face ID or Touch ID instead of a code (server/passkeys.js); the same answer as a code.
  installPasskeyRoutes({ app, wrap, baseUrl, limited, finishSignIn });
  // Sign in with Apple, for a business that already exists (server/apple.js); the same answer as a code.
  installAppleRoutes({ app, wrap, limited, finishSignIn });

  app.get('/resume/:token', wrap(async (req, res) => {
    const id = resumeId(clean(req.params.token, 200));
    const s = id ? await store.getSession(id) : null;
    if (!s) return res.redirect('/start?resume=invalid');
    if (await store.getPilot(id)) return res.redirect('/pilot');
    const exp = Date.now() + OWNER_MS;
    res.clearCookie(SESSION_COOKIE, cookieOpts); // another conversation on this device must not win over the link's
    res.cookie(OWNER_COOKIE, ownerCookie(id, exp), { ...cookieOpts, maxAge: OWNER_MS });
    res.redirect('/onboard');
  }));

  app.get('/api/session', needSession, wrap(async (req, res) => res.json({ ...(await sessionState(req.s)), resumeUrl: req.cookies[SESSION_COOKIE] && !(await store.getPilot(req.s.id)) ? resumeUrl(req, req.s.id) : null })));

  /* Set the email and password the owner signs in with (also their workspace sign-in later). */
  app.post('/api/session/login-setup', needSession, wrap(async (req, res) => {
    if (await limited(req, `login-setup:${req.s.id}`, 10, 3600e3)) return res.status(429).json({ error: 'Too many changes. Please try again later.' });
    const password = req.body?.password;
    if (typeof password !== 'string' || password.length < 10 || password.length > 200) return res.status(400).json({ error: 'Use a password of at least 10 characters.' });
    if (/^(.)\1+$/.test(password) || /^(?:0123456789|1234567890|password\d*|qwertyuiop)$/i.test(password)) return res.status(400).json({ error: 'That password is too easy to guess. Try a short phrase you will remember.' });
    const login = (await store.getPilotLogin(req.s.id)) || {};
    const email = (login.email || await registeredEmail(req.s) || clean(req.body?.email, 200)).toLowerCase();
    if (!emailPattern.test(email)) return res.status(400).json({ error: 'Enter the email you will sign in with.' });
    // Signing in looks the owner up by email; never take over another business's sign-in.
    const other = await store.sessionIdForEmail(email).catch(() => null);
    if (other && other !== req.s.id) return res.status(409).json({ error: 'This email already signs in to another BaseLattice workspace. Use a different email.' });
    await store.updatePilotLogin(req.s.id, { email, hash: await hashPassword(password), passwordSetAt: new Date().toISOString() });
    await store.indexPilotLoginEmail({ id: req.s.id, createdAt: req.s.created_at || new Date().toISOString() }, email, login.email);
    res.json({ login: await loginState(req.s) });
  }));

  /* Sign in with email and password before the workspace exists. ?signin=<id> from the plan-ready email
     names the onboarding; without it the email is looked up. Once the workspace exists, the page signs
     in there instead (workspace: true). */
  app.post('/api/session/login', wrap(async (req, res) => {
    const wrong = () => res.status(401).json({ error: 'That email and password don’t match.' });
    if (await limited(req, 'owner-login', 10, 600e3)) return res.status(429).json({ error: 'Too many attempts. Please wait a few minutes.' });
    const email = clean(req.body?.email, 200).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password.slice(0, 200) : '';
    if (!emailPattern.test(email) || !password) return wrong();
    if (!(await store.rateLimit(`owner-login:${store.sha256(email)}`, 8, 900e3))) return res.status(429).json({ error: 'Too many attempts for this email. Please wait 15 minutes.' });
    const hint = typeof req.body?.signin === 'string' && /^[a-f0-9]{32}$/.test(req.body.signin) ? req.body.signin : '';
    const id = hint || (await store.sessionIdForEmail(email).catch(() => null)) || '';
    const login = id ? await store.getPilotLogin(id) : null;
    const ok = await checkPassword(password, login?.hash);
    if (!ok || login.email !== email || !(await store.getSession(id))) return wrong();
    const pilot = await store.getPilot(id);
    if (pilot) return res.json({ ok: true, workspace: true, slug: (await ensurePilotLogin(pilot)).slug });
    const exp = Date.now() + OWNER_MS;
    res.cookie(OWNER_COOKIE, ownerCookie(id, exp), { ...cookieOpts, maxAge: OWNER_MS });
    res.json({ ok: true });
  }));

  /* While the plan is written: a few short reads Rodo picks for businesses like this one. General
     knowledge only (no live news), made once per draft and kept on the onboarding. */
  app.get('/api/session/wait-reads', needSession, wrap(async (req, res) => {
    const s = req.s, { frameworks } = await store.sessionData(s.id), round = frameworks.length;
    let kept = null; try { kept = JSON.parse(s.wait_reads_json || 'null'); } catch { /* none */ }
    if (kept?.round === round) return res.json({ reads: kept.reads });
    if (!['generating', 'framework'].includes(s.status) || await limited(req, `wait-reads:${s.id}`, 3, 3600e3)) return res.json({ reads: [] });
    let reads = [];
    try {
      const out = await assistantCall({ pilotId: s.id, purpose: 'wait_reads', system: WAIT_READS_SYSTEM, schema: WAIT_READS_SCHEMA,
        messages: [{ role: 'user', content: `Business: ${s.business_name || 'unnamed'}\nWhat the owner told BaseLattice:\n${(getNotes(s) || []).map(n => `- ${n.text}`).join('\n') || '(little so far)'}` }],
        mock: () => ({ reads: [
          { kind: 'idea', title: 'Ask for a deposit up front', text: 'Many businesses like yours take part of the price when the order is agreed. It protects cash and shows the customer is committed.' },
          { kind: 'pattern', title: 'Repeat customers carry the year', text: 'For most small businesses a handful of regular customers bring most of the profit. Knowing who they are is worth an afternoon.' },
          { kind: 'watch', title: 'Late payments add up quietly', text: 'Slow payers rarely feel urgent on their own. A weekly look at who owes what keeps them from becoming a cash problem.' },
        ] }) });
      reads = (out?.reads || []).slice(0, 4).map(r => ({ kind: ['idea', 'pattern', 'watch'].includes(r.kind) ? r.kind : 'idea', title: clean(r.title, 70), text: clean(r.text, 260) })).filter(r => r.title && r.text);
    } catch (err) { return res.json({ reads: [] }); }
    await store.updateSession(s.id, { wait_reads_json: JSON.stringify({ round, reads }) }).catch(() => {});
    res.json({ reads });
  }));

  app.post('/api/session/consent', needSession, wrap(async (req, res) => {
    if (req.body?.agree !== true) return res.status(400).json({ error: 'Please agree to continue.' });
    if (req.s.status === 'consent') {
      // What Rodo knows before his first question: the owner's name and business, and what the business does
      // (the team's note on the invite, or the sector and note of the owner's access request). He keeps it in
      // mind for the whole interview (session.about), and does not ask what the business does.
      const inv = req.s.invite_code ? await store.getInvite(req.s.invite_code).catch(() => null) : null;
      const r = inv?.request_id ? await store.getRequest(inv.request_id).catch(() => null) : null;
      const sector = /^other$/i.test(String(r?.sector || '').trim()) ? '' : r?.sector;
      const about = clean([inv?.about, sector && `Sector: ${sector}`, r?.note && `In the owner's words: ${r.note}`].filter(Boolean).join('\n'), 1200);
      const moved = await store.updateSession(req.s.id, { status: 'interview', consent_at: new Date().toISOString(), ...(about && { about }) }, [{ attr: 'status', ne: 'interview' }]);
      if (moved) {
        const who = { name: r?.name || inv?.name, business: r?.business || req.s.business_name || '' };
        const opener = about ? await openerFor(req.s, { ...who, about }) : firstQuestion(who);
        await store.addMessage(req.s.id, 'assistant', opener || FIRST_QUESTION, 'offer');
      }
    }
    res.json(await stateOf(req.s.id));
  }));

  app.post('/api/session/answer', needSession, wrap(async (req, res) => {
    const s = req.s;
    const L = await effectiveLimits();
    if (s.status !== 'interview') return res.status(409).json({ error: 'The interview is finished for this onboarding.' });
    const text = req.body?.skip === true ? SKIP_TEXT : hideContacts(clean(req.body?.text, L.maxAnswerChars));
    if (!text) return res.status(400).json({ error: 'Please write an answer first.' });
    if (s.turns >= L.maxInterviewTurns) return res.status(429).json({ error: 'You have answered the maximum number of questions. Please create your plan.' });

    // "Something has changed": before the first answer, the opening question becomes the change question.
    if (req.body?.route === 'change' && !s.entry && !s.turns) {
      const { messages: before } = await store.sessionData(s.id);
      if (before.length === 1 && before[0].role === 'assistant') {
        const hi = before[0].content.match(/^Hi[^.]*?, I[’']m (?:Rodo|BaseLattice)\./)?.[0] || '';
        await store.deleteMessage(s.id, before[0].key);
        await store.addMessage(s.id, 'assistant', `${hi ? `${hi} ` : ''}${CHANGE_QUESTION}`);
        await store.updateSession(s.id, { entry: 'change' });
        s.entry = 'change';
      }
    }
    const key = await store.addMessage(s.id, 'user', text);
    let out, source = 0;
    try {
      const { messages } = await store.sessionData(s.id);
      source = messages.length - 1; // the answer just added: notes from this turn link back to it
      out = await interviewTurn(s, messages, getMap(s));
    } catch (err) {
      await store.deleteMessage(s.id, key); // keep history alternating; the owner can resend
      if (err instanceof LimitError && ['daily', 'monthly', 'onboarding_day'].includes(err.code)) return res.status(503).json({ error: await interviewStopped(s, err, req.body?.now), keepText: true });
      const [code, msg] = ownerError(err);
      return res.status(code).json({ error: msg, keepText: true });
    }
    const map = getMap(s);
    for (const u of out.updates || []) if (SECTION_IDS.includes(u.section)) map[u.section] = { summary: clean(u.summary, 800), status: u.status === 'done' ? 'done' : 'partial' };
    await store.addMessage(s.id, 'assistant', clean(out.message, 1200), SECTION_IDS.includes(out.section) ? out.section : null);
    // A corrected fact changes everywhere it was written down, before the owner sees the notes or builds from them.
    let kept = { map, notes: mergeNotes(getNotes(s), out.notes, s.turns + 1, source), insight: clean(out.insight, 600) || s.insight || '' };
    const stale = s.turns && text !== SKIP_TEXT ? mayBeStale(text, listTexts(kept)) : [];
    if (stale.length) {
      try { kept = applyTexts(kept, (await correctTexts(s, text, stale)).changes, { turn: s.turns + 1, source }); }
      catch (err) { console.error('notes not checked after a correction', err?.message); }
    }
    await store.updateSession(s.id, { map_json: JSON.stringify(kept.map), turns: s.turns + 1, insight: kept.insight, ready: !!out.ready, business_name: clean(out.business_name, 120) || s.business_name || null, notes_json: JSON.stringify(kept.notes) });
    res.json(await stateOf(s.id));
  }));

  // Owner corrects (or removes) one business note. No AI call, no cost. Rodo keeps the owner's words.
  app.post('/api/session/note', needSession, wrap(async (req, res) => {
    const id = clean(req.body?.id, 40), text = clean(req.body?.text, 240);
    const notes = getNotes(req.s), i = notes.findIndex(n => n.id === id);
    if (i < 0) return res.status(404).json({ error: 'That note has changed. Please try again.' });
    if (text) notes[i] = { ...notes[i], text, kind: 'fact', edited: true, turn: req.s.turns || 0 }; else notes.splice(i, 1);
    await store.updateSession(req.s.id, { notes_json: JSON.stringify(notes) });
    res.json(await stateOf(req.s.id));
  }));

  // Owner corrects a map section directly. No AI call, no cost.
  app.post('/api/session/map', needSession, wrap(async (req, res) => {
    const section = clean(req.body?.section, 20);
    if (!SECTION_IDS.includes(section)) return res.status(400).json({ error: 'Unknown section.' });
    const map = getMap(req.s);
    const summary = clean(req.body?.summary, 800);
    if (summary) map[section] = { summary, status: 'done' }; else delete map[section];
    await store.updateSession(req.s.id, { map_json: JSON.stringify(map) });
    res.json(await stateOf(req.s.id));
  }));

  /* Plan drafting takes about a minute, longer than a web request may run on AWS. The request
     marks the session as "generating" and starts the work in the background; the page checks
     back every few seconds until the draft is ready. */
  async function startGeneration(req, res, feedback) {
    const s = req.s;
    if (s.status === 'confirmed') return res.status(409).json({ error: 'This plan is already approved. Email hello@baselattice.com before changing it.' });
    const L = await effectiveLimits();
    const { frameworks } = await store.sessionData(s.id);
    if (frameworks.length >= L.maxFrameworkVersions) return res.status(429).json({ error: 'You have used the available plan revisions. Contact hello@baselattice.com to discuss further corrections.' });
    if (feedback && !frameworks.length) return res.status(409).json({ error: 'Create your plan first.' });
    if (s.status === 'generating') return res.json(await sessionState(s));
    const started = await store.updateSession(s.id, { status: 'generating', gen_prev_status: s.status, gen_started: Date.now(), gen_feedback: feedback || null }, [{ attr: 'status', eq: s.status }], ['gen_error']);
    if (started) {
      try { await dispatchGeneration(s.id); }
      catch (err) {
        console.error('could not start generation', err);
        await store.updateSession(s.id, { status: s.status }, [], ['gen_started', 'gen_feedback', 'gen_prev_status']);
        return res.status(502).json({ error: 'We could not start creating your plan. Please try again.' });
      }
    }
    res.json(await stateOf(s.id));
  }

  app.post('/api/session/generate', needSession, wrap(async (req, res) => {
    const { messages, frameworks } = await store.sessionData(req.s.id);
    const answered = messages.filter(m => m.role === 'user' && m.content !== SKIP_TEXT).length;
    if (!canMake(req.s, getMap(req.s), answered)) return res.status(409).json({ error: 'Please answer a few more questions first (at least 5).' });
    if (frameworks.length) return res.json(await sessionState(req.s));
    return startGeneration(req, res, null);
  }));

  app.post('/api/session/revise', needSession, wrap(async (req, res) => {
    const feedback = clean(req.body?.feedback, 2000);
    if (!feedback) return res.status(400).json({ error: 'Tell us what to change.' });
    return startGeneration(req, res, feedback);
  }));

  app.post('/api/session/review', needSession, wrap(async (req, res) => {
    const { frameworks } = await store.sessionData(req.s.id);
    const fw = frameworks.at(-1);
    if (!fw || req.s.status === 'generating' || fw.confirmed_at || req.body?.version !== fw.version) return res.status(409).json({ error: 'This plan has changed. Reload the latest draft before reviewing it.' });
    const checks = req.body?.checks;
    const assumptions = JSON.parse(fw.json).assumptions || [];
    if (!checks || typeof checks !== 'object' || Array.isArray(checks) || Object.entries(checks).some(([key, value]) => !/^(0|[1-9]\d*)$/.test(key) || Number(key) >= assumptions.length || !['right', 'change'].includes(value))) return res.status(400).json({ error: 'Choose whether each assumption is right or needs a change.' });
    if (!(await store.updateFrameworkReview(req.s.id, fw, checks))) return res.status(409).json({ error: 'The plan or its review changed in another window. Reload before reviewing it again.' });
    res.json({ review: { version: fw.version, checks } });
  }));

  /* Opens the workspace. Since 21 Dec 2026 the workspace opens by itself when the plan is written (generate.js);
     the page calls this only when that step did not finish, or for a plan written before. Nothing needs
     ticking or approving first: the interview is the agreement (open-workspace.js). */
  app.post('/api/session/confirm', needSession, wrap(async (req, res) => {
    const { frameworks } = await store.sessionData(req.s.id);
    if (!frameworks.at(-1) || req.s.status === 'generating') return res.status(409).json({ error: 'Your workspace is still being prepared. Please wait a moment.' });
    const opened = await (await import('./open-workspace.js')).openWorkspace(req.s.id, { site: baseUrl(req) });
    if (!opened) return res.status(409).json({ error: 'Your plan changed in another window. Please reload.' });
    const response = await stateOf(req.s.id);
    response.pilot = pilotView(opened.pilot);
    if (opened.access) response.access = opened.access;
    res.json(response);
  }));

  // Back to the interview to add detail (the plan stays as the latest draft).
  app.post('/api/session/reopen', needSession, wrap(async (req, res) => {
    if (req.s.status === 'framework') await store.updateSession(req.s.id, { status: 'interview' });
    res.json(await stateOf(req.s.id));
  }));

  app.get('/api/session/export', needSession, wrap(async (req, res) => {
    const st = await sessionState(req.s);
    const { frameworks } = await store.sessionData(req.s.id);
    res.set('Content-Disposition', 'attachment; filename="baselattice-my-data.json"');
    const [wsProfile, wsRecords, assistant, watch, attention, businessMemory, teamAccess, teamNotes] = await Promise.all([store.wsProfile(req.s.id), store.wsList(req.s.id), store.assistantMessages(req.s.id, null, { includeCleared: true }), store.rodoWatchState(req.s.id), store.attentionStates(req.s.id), store.wsMemoryList(req.s.id), store.teamAccessList(req.s.id), store.teamNotes(req.s.id, { limit: 100000 })]);
    res.json({ exported_at: new Date().toISOString(), business: st.businessName, map: st.sections, conversation: st.messages, frameworks: frameworks.map(f => ({ version: f.version, json: JSON.parse(f.json), feedback: f.feedback || null, confirmed_at: f.confirmed_at || null, created_at: f.created_at })), pilot: st.pilot, workspace: wsProfile || wsRecords.length ? { profile: wsProfile, records: wsRecords } : null, businessMemory: businessMemory.map(({ fingerprint, ...event }) => event), assistant: assistant.length ? assistant.map(m => ({ role: m.role, content: m.content, suggestions: m.actions || [], sources: m.sources || [], at: m.created_at })) : null, rodo: { watch, alertChoices: attention }, team: teamAccess.length || teamNotes.length ? { appAccess: teamAccess.map(({ gen, ...a }) => a), notes: teamNotes } : null });
  }));

  app.post('/api/session/delete', needSession, wrap(async (req, res) => {
    await store.deleteSession(req.s.id); // the monthly cost log keeps numbers only
    res.clearCookie(SESSION_COOKIE, cookieOpts);
    res.clearCookie('bl_p', cookieOpts);
    res.clearCookie(OWNER_COOKIE, cookieOpts);
    res.json({ ok: true });
  }));
}
