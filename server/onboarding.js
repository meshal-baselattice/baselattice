/* PILOT & INTERVIEW module: invite code → conversation → plan → confirm (which starts the pilot).
   Pilot sign-in, workspace and assistant routes live in pilot.js, workspace.js and assistant.js.
   See docs/MODULES.md for which files each module owns. */
import crypto from 'node:crypto';
import { config } from './config.js';
import * as store from './store.js';
import { sessionIdFor, randomToken } from './store.js';
import { interviewTurn, effectiveLimits, assistantCall } from './ai.js';
import { ownerError } from './errors.js';
import { dispatchGeneration, clean } from './generate.js';
import { SECTIONS, SECTION_IDS, FIRST_QUESTION, SKIP_TEXT, firstQuestion, NOTE_GROUPS, NOTE_KINDS, CHANGE_QUESTION } from './prompts.js';
import { ensurePilot, issuePilotAccess, pilotView, hashPassword, checkPassword, ensurePilotLogin } from './pilot.js';
import { wrap, baseUrl, limited, cookieOpts, SESSION_COOKIE } from './http.js';

const GENERATION_TIMEOUT_MS = 6 * 60e3;
const WAIT_READS_SYSTEM = `You are Rodo, a calm business assistant. The owner is waiting about a minute while their business plan is written.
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
  return { email: login.email || registered || null, emailLocked: !!(login.email || registered), hasPassword: !!login.hash };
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
    canGenerate: answers >= 5 || (!!s.ready && answers >= 3),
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
   public/app/assets/rodo-theme.js reads this on every page and remembers it, so Rodo shows with no delay. */
const RODO_STILLS = {
  classic: { art: 'hd', live: 'rodo-hd-medium.webp', portrait: 'rodo.webp' },
  christmas: { art: 'xmas', live: 'rodo-xmas-640.webp', portrait: 'rodo-xmas-373.webp' },
  squishy: { art: 'squishy', live: 'rodo-squishy-640.webp', portrait: 'rodo-squishy-373.webp' },
  cupcake: { art: 'cupcake', live: 'rodo-cupcake-640.webp', portrait: 'rodo-cupcake-373.webp' },
};
function installRodoThemeRoutes({ app }) {
  app.get('/api/pilot/rodo-theme', wrap(async (req, res) => {
    const t = await store.getSetting('rodo_theme', null);
    // A workspace owner's own pick (ROD-017) wins inside their workspace; everyone else sees the team's choice.
    const { pilotIdFromCookie } = await import('./pilot.js');
    const pid = pilotIdFromCookie(req);
    const own = pid ? (await store.wsProfile(pid).catch(() => null))?.rodoLook : null;
    if (own && RODO_STILLS[own.character]) { const c = RODO_STILLS[own.character]; return res.json({ v: `own-${own.character}-${own.color || ''}`, character: own.character, art: c.art, color: own.color || null, live: `/app/assets/${c.live}`, portrait: `/app/assets/${c.portrait}` }); }
    const character = RODO_STILLS[t?.character] ? t.character : 'classic', c = RODO_STILLS[character];
    const coloured = !!(t?.color && t.live?.id && t.portrait?.id);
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
    res.set('cache-control', 'no-store').json({ state, ...(state === 'ok' && inv.name ? { name: clean(inv.name, 60).split(/\s+/)[0] } : {}), ...(s ? { started: { status: s.status, mine: !code || s.invite_code === code } } : {}) });
  }));

  app.post('/api/invite/redeem', wrap(async (req, res) => {
    if (await limited(req, 'code', 10, 600e3)) return res.status(429).json({ error: 'Too many attempts. Please wait a few minutes.' });
    const code = clean(req.body?.code, 20).toUpperCase();
    const inv = code ? await store.getInvite(code) : null;
    const bad = (state = inviteState(inv)) => res.status(400).json({ error: INVITE_PROBLEM[state] || INVITE_PROBLEM.invalid, state: state === 'ok' ? 'used' : state });
    if (inviteState(inv) !== 'ok') return bad();
    if (!(await store.useInvite(code))) return bad('used');
    const token = randomToken();
    // An invite made from an access request carries the business name the owner gave us.
    const known = inv.request_id ? clean((await store.getRequest(inv.request_id))?.business, 120) : '';
    await store.createSession(token, code, known || null);
    res.cookie(SESSION_COOKIE, token, { ...cookieOpts, maxAge: 90 * 864e5 });
    res.json({ ok: true, resumeUrl: `${baseUrl(req)}/resume/${token}` });
  }));

  app.get('/resume/:token', wrap(async (req, res) => {
    const token = clean(req.params.token, 64);
    const s = token ? await store.getSession(sessionIdFor(token)) : null;
    if (!s) return res.redirect('/start?resume=invalid');
    res.cookie(SESSION_COOKIE, token, { ...cookieOpts, maxAge: 90 * 864e5 });
    res.redirect('/onboard');
  }));

  app.get('/api/session', needSession, wrap(async (req, res) => res.json({ ...(await sessionState(req.s)), resumeUrl: req.cookies[SESSION_COOKIE] ? `${baseUrl(req)}/resume/${req.cookies[SESSION_COOKIE]}` : null })));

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
        messages: [{ role: 'user', content: `Business: ${s.business_name || 'unnamed'}\nWhat the owner told Rodo:\n${(getNotes(s) || []).map(n => `- ${n.text}`).join('\n') || '(little so far)'}` }],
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
      const moved = await store.updateSession(req.s.id, { status: 'interview', consent_at: new Date().toISOString() }, [{ attr: 'status', ne: 'interview' }]);
      if (moved) {
        const inv = req.s.invite_code ? await store.getInvite(req.s.invite_code).catch(() => null) : null;
        const r = inv?.request_id ? await store.getRequest(inv.request_id).catch(() => null) : null;
        const opener = firstQuestion({ name: r?.name || inv?.name, sector: r?.sector, business: r?.business || req.s.business_name || '' });
        await store.addMessage(req.s.id, 'assistant', opener || FIRST_QUESTION, 'offer');
      }
    }
    res.json(await stateOf(req.s.id));
  }));

  app.post('/api/session/answer', needSession, wrap(async (req, res) => {
    const s = req.s;
    const L = await effectiveLimits();
    if (s.status !== 'interview') return res.status(409).json({ error: 'The interview is finished for this onboarding.' });
    const text = req.body?.skip === true ? SKIP_TEXT : clean(req.body?.text, L.maxAnswerChars);
    if (!text) return res.status(400).json({ error: 'Please write an answer first.' });
    if (s.turns >= L.maxInterviewTurns) return res.status(429).json({ error: 'You have answered the maximum number of questions. Please create your plan.' });

    // "Something has changed": before the first answer, the opening question becomes the change question.
    if (req.body?.route === 'change' && !s.entry && !s.turns) {
      const { messages: before } = await store.sessionData(s.id);
      if (before.length === 1 && before[0].role === 'assistant') {
        const hi = before[0].content.match(/^Hi[^.]*?, I’m Rodo\.|^Hi[^.]*?, I'm Rodo\./)?.[0] || '';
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
      const [code, msg] = ownerError(err);
      return res.status(code).json({ error: msg, keepText: true });
    }
    const map = getMap(s);
    for (const u of out.updates || []) if (SECTION_IDS.includes(u.section)) map[u.section] = { summary: clean(u.summary, 800), status: u.status === 'done' ? 'done' : 'partial' };
    await store.addMessage(s.id, 'assistant', clean(out.message, 1200), SECTION_IDS.includes(out.section) ? out.section : null);
    await store.updateSession(s.id, { map_json: JSON.stringify(map), turns: s.turns + 1, insight: clean(out.insight, 600) || s.insight || '', ready: !!out.ready, business_name: clean(out.business_name, 120) || s.business_name || null, notes_json: JSON.stringify(mergeNotes(getNotes(s), out.notes, s.turns + 1, source)) });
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
    if (answered < 5 && !(req.s.ready && answered >= 3)) return res.status(409).json({ error: 'Please answer a few more questions first (at least 5).' });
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

  app.post('/api/session/confirm', needSession, wrap(async (req, res) => {
    const { frameworks } = await store.sessionData(req.s.id);
    const fw = frameworks.at(-1);
    if (!fw || req.s.status === 'generating') return res.status(409).json({ error: 'There is no draft ready to approve yet.' });
    const assumptions = JSON.parse(fw.json).assumptions || [];
    if (!fw.confirmed_at && assumptions.some((_, index) => fw.review_checks?.[index] !== 'right')) return res.status(409).json({ error: 'Check every assumption and resolve any corrections before approving your plan.' });
    const confirmedAt = fw.confirmed_at || new Date().toISOString();
    if (!fw.confirmed_at && !(await store.confirmFrameworkReview(req.s.id, fw, confirmedAt))) return res.status(409).json({ error: 'The plan or its assumptions changed in another window. Reload and review the latest draft before approving.' });
    const { pilot, created } = await ensurePilot(req.s, { ...fw, confirmed_at: confirmedAt });
    const response = await stateOf(req.s.id);
    response.pilot = pilotView(pilot);
    if (created) response.access = await issuePilotAccess(req.s, pilot, baseUrl(req));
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
