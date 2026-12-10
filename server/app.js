import { installAnalyticsRoutes } from './analytics.js';
import path from 'node:path';
import crypto from 'node:crypto';
import express from 'express';
import cookieParser from 'cookie-parser';
import { config, checkConfig, ROOT } from './config.js';
import { mailEnabled, INVITE_THEMES, sendInvite, sendRequestReceived, notifyAdminOfRequest } from './mail.js';
import * as store from './store.js';
import { sha256, randomToken, sessionIdFor } from './store.js';
import { interviewTurn, aiEnabled, effectiveLimits, PRICES, costOf } from './ai.js';
import { ownerError } from './errors.js';
import { dispatchGeneration, clean } from './generate.js';
import { SECTIONS, SECTION_IDS, FIRST_QUESTION, SKIP_TEXT, firstQuestion } from './prompts.js';
import { ensurePilot, issuePilotAccess, installPilotRoutes, installPilotAdminRoutes, pilotView, PilotError } from './pilot.js';
import { installWorkspaceRoutes } from './workspace.js';
import { installAssistantRoutes } from './assistant.js';

const problems = checkConfig();
if (problems.length) throw new Error('Configuration problems:\n- ' + problems.join('\n- '));

export const app = express();
app.disable('x-powered-by');
app.set('trust proxy', true);
// Workspace setup and profile carry a small logo image; every other request stays small.
const jsonSmall = express.json({ limit: '64kb' }), jsonLogo = express.json({ limit: '300kb' });
app.use((req, res, next) => (/^\/api\/ws\/(setup|profile)$/.test(req.path) ? jsonLogo : jsonSmall)(req, res, next));
app.use(cookieParser());
app.use((req, res, next) => {
  res.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', 'X-Frame-Options': 'DENY' });
  if (req.path.startsWith('/api/')) res.set('Cache-Control', 'no-store');
  next();
});

// Secure cookies everywhere except a plain-http local run.
const secure = !config.publicUrl.startsWith('http://');
const cookieOpts = { httpOnly: true, sameSite: 'lax', secure, path: '/' };
const SESSION_COOKIE = 'bl_s';
const ADMIN_COOKIE = 'bl_admin';
const GENERATION_TIMEOUT_MS = 6 * 60e3;

/* ---------- small helpers ---------- */
// The site's own address: PUBLIC_URL, or the host CloudFront reports (set by the edge function).
const baseUrl = req => config.publicUrl || `https://${req.get('x-public-host') || req.get('host')}`;
const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
// Behind CloudFront the visitor's address arrives in CloudFront-Viewer-Address ("ip:port").
function clientIp(req) {
  const v = req.get('cloudfront-viewer-address');
  return v ? v.slice(0, v.lastIndexOf(':')) : req.ip;
}
const limited = (req, name, max, windowMs) => store.rateLimit(`${name}:${clientIp(req)}`, max, windowMs).then(ok => !ok);

/* ---------- owner session ---------- */
async function loadSession(req) {
  const token = req.cookies[SESSION_COOKIE];
  if (!token) return null;
  let s = await store.getSession(sessionIdFor(token));
  // A plan draft that never finished (for example the server stopped) must not block the owner.
  if (s?.status === 'generating' && Date.now() - (s.gen_started || 0) > GENERATION_TIMEOUT_MS) {
    s = await store.updateSession(s.id, { status: s.gen_prev_status || 'interview', gen_error: 'Creating your plan took too long. Please try again.' }, [{ attr: 'status', ne: 'x' }], ['gen_started', 'gen_feedback', 'gen_prev_status']);
  }
  return s;
}
const needSession = wrap(async (req, res, next) => {
  const s = await loadSession(req);
  if (!s) return res.status(401).json({ error: 'No onboarding found. Use your invite code or resume link.' });
  req.s = s;
  next();
});
const getMap = s => JSON.parse(s.map_json || '{}');

async function sessionState(s) {
  const map = getMap(s);
  const L = await effectiveLimits();
  const { messages, frameworks } = await store.sessionData(s.id);
  const fw = frameworks.at(-1);
  // A skipped question is not an answer.
  const answers = messages.filter(m => m.role === 'user' && m.content !== SKIP_TEXT).length;
  return {
    status: s.status,
    businessName: s.business_name || null,
    sections: SECTIONS.map(x => ({ ...x, summary: map[x.id]?.summary || '', status: map[x.id]?.status || 'empty' })),
    messages: messages.map(({ role, content, section }) => ({ role, content, section })),
    insight: s.insight || '',
    ready: !!s.ready,
    answers,
    // The AI may say the map is ready before 5 answers when the owner gives a lot of detail.
    canGenerate: answers >= 5 || (!!s.ready && answers >= 3),
    turnsLeft: Math.max(0, L.maxInterviewTurns - s.turns),
    revisionsLeft: Math.max(0, L.maxFrameworkVersions - frameworks.length),
    framework: fw ? { version: fw.version, data: JSON.parse(fw.json), confirmed: !!fw.confirmed_at } : null,
    generationError: s.gen_error || null,
    pilot: pilotView(await store.getPilot(s.id)),
  };
}
const stateOf = async id => sessionState(await store.getSession(id));

/* ---------- public: access requests and invites ---------- */
app.get('/api/health', (req, res) => res.json({ ok: true, store: store.storeKind, ai: config.aiMode }));
app.get('/api/public-config', (req, res) => {
  res.set('Cache-Control', 'public, max-age=300');
  res.json(config.analytics);
});

app.post('/api/access-request', wrap(async (req, res) => {
  if (await limited(req, 'req', 5, 3600e3)) return res.status(429).json({ error: 'Too many requests. Please try again later.' });
  const b = req.body || {};
  const r = { name: clean(b.name, 120), email: clean(b.email, 200), business: clean(b.business, 160), sector: clean(b.sector, 80), note: clean(b.note, 1500), offer: b.offer === 'pilot' ? 'pilot' : 'plan' };
  if (!r.name || !r.business || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(r.email)) return res.status(400).json({ error: 'Please add your name, business and a valid email.' });
  if (b.consent !== true) return res.status(400).json({ error: 'Please agree to the privacy notice.' });
  await store.createRequest(r);
  // On Lambda the function may freeze after the reply, so the emails are sent first.
  await Promise.all([sendRequestReceived({ to: r.email, name: r.name, business: r.business, site: baseUrl(req) }), notifyAdminOfRequest(r, baseUrl(req))]);
  res.json({ ok: true });
}));

app.post('/api/invite/redeem', wrap(async (req, res) => {
  if (await limited(req, 'code', 10, 600e3)) return res.status(429).json({ error: 'Too many attempts. Please wait a few minutes.' });
  const code = clean(req.body?.code, 20).toUpperCase();
  const inv = code ? await store.getInvite(code) : null;
  const expired = inv?.expires_at && inv.expires_at < new Date().toISOString();
  const bad = () => res.status(400).json({ error: 'That invite code is not valid or has already been used.' });
  if (!inv || inv.revoked || expired) return bad();
  if (!(await store.useInvite(code))) return bad();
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

/* ---------- owner onboarding ---------- */
app.get('/api/session', needSession, wrap(async (req, res) => res.json({ ...(await sessionState(req.s)), resumeUrl: `${baseUrl(req)}/resume/${req.cookies[SESSION_COOKIE]}` })));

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

  const key = await store.addMessage(s.id, 'user', text);
  let out;
  try {
    const { messages } = await store.sessionData(s.id);
    out = await interviewTurn(s, messages, getMap(s));
  } catch (err) {
    await store.deleteMessage(s.id, key); // keep history alternating; the owner can resend
    const [code, msg] = ownerError(err);
    return res.status(code).json({ error: msg, keepText: true });
  }
  const map = getMap(s);
  for (const u of out.updates || []) if (SECTION_IDS.includes(u.section)) map[u.section] = { summary: clean(u.summary, 800), status: u.status === 'done' ? 'done' : 'partial' };
  await store.addMessage(s.id, 'assistant', clean(out.message, 1200), SECTION_IDS.includes(out.section) ? out.section : null);
  await store.updateSession(s.id, { map_json: JSON.stringify(map), turns: s.turns + 1, insight: clean(out.insight, 600) || s.insight || '', ready: !!out.ready, business_name: clean(out.business_name, 120) || s.business_name || null });
  res.json(await stateOf(s.id));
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
  const L = await effectiveLimits();
  const { frameworks } = await store.sessionData(s.id);
  if (frameworks.length >= L.maxFrameworkVersions) return res.status(429).json({ error: 'You have used all plan revisions. Our team will help with further changes.' });
  if (feedback && !frameworks.length) return res.status(409).json({ error: 'Create your plan first.' });
  if (s.status === 'generating') return res.json(await sessionState(s));
  const started = await store.updateSession(s.id, { status: 'generating', gen_prev_status: s.status, gen_started: Date.now(), gen_feedback: feedback || null }, [{ attr: 'status', ne: 'generating' }], ['gen_error']);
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
  const answered = messages.filter(m => m.role === 'user').length;
  if (answered < 5 && !(req.s.ready && answered >= 3)) return res.status(409).json({ error: 'Please answer a few more questions first (at least 5).' });
  if (frameworks.length) return res.json(await sessionState(req.s));
  return startGeneration(req, res, null);
}));

app.post('/api/session/revise', needSession, wrap(async (req, res) => {
  const feedback = clean(req.body?.feedback, 2000);
  if (!feedback) return res.status(400).json({ error: 'Tell us what to change.' });
  return startGeneration(req, res, feedback);
}));

app.post('/api/session/confirm', needSession, wrap(async (req, res) => {
  const { frameworks } = await store.sessionData(req.s.id);
  const fw = frameworks.at(-1);
  if (!fw || req.s.status === 'generating') return res.status(409).json({ error: 'No plan to confirm yet.' });
  const confirmedAt = fw.confirmed_at || new Date().toISOString();
  await store.updateFramework(req.s.id, fw.version, { confirmed_at: confirmedAt });
  await store.updateSession(req.s.id, { status: 'confirmed' });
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
  const [wsProfile, wsRecords, assistant] = await Promise.all([store.wsProfile(req.s.id), store.wsList(req.s.id), store.assistantMessages(req.s.id, 1000)]);
  res.json({ exported_at: new Date().toISOString(), business: st.businessName, map: st.sections, conversation: st.messages, frameworks: frameworks.map(f => ({ version: f.version, json: JSON.parse(f.json), feedback: f.feedback || null, confirmed_at: f.confirmed_at || null, created_at: f.created_at })), pilot: st.pilot, workspace: wsProfile || wsRecords.length ? { profile: wsProfile, records: wsRecords } : null, assistant: assistant.length ? assistant.map(m => ({ role: m.role, content: m.content, suggestions: m.actions || [], at: m.created_at })) : null });
}));

app.post('/api/session/delete', needSession, wrap(async (req, res) => {
  await store.deleteSession(req.s.id); // the monthly cost log keeps numbers only
  res.clearCookie(SESSION_COOKIE, cookieOpts);
  res.clearCookie('bl_p', cookieOpts);
  res.json({ ok: true });
}));

const { needPilot } = installPilotRoutes({ app, wrap, needSession, baseUrl, limited, cookieOpts });
installWorkspaceRoutes({ app, wrap, needPilot, limited });
installAssistantRoutes({ app, wrap, needPilot, limited });

/* ---------- admin ---------- */
const sign = v => crypto.createHmac('sha256', config.sessionSecret).update(v).digest('base64url');
function isAdmin(req) {
  const c = req.cookies[ADMIN_COOKIE];
  if (!c) return false;
  const [exp, mac] = c.split('.');
  if (!exp || !mac || Number(exp) < Date.now()) return false;
  const good = sign(exp);
  return mac.length === good.length && crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(good));
}
const needAdmin = (req, res, next) => (isAdmin(req) ? next() : res.status(401).json({ error: 'Admin login required.' }));
installAnalyticsRoutes({ app, wrap, limited, needAdmin });
installPilotAdminRoutes({ app, wrap, needAdmin, baseUrl });

app.post('/api/admin/login', wrap(async (req, res) => {
  if (await limited(req, 'admin', 8, 900e3)) return res.status(429).json({ error: 'Too many attempts. Wait 15 minutes.' });
  const pw = String(req.body?.password || '');
  const a = Buffer.from(sha256(pw)), b = Buffer.from(sha256(config.adminPassword));
  if (!crypto.timingSafeEqual(a, b)) return res.status(401).json({ error: 'Wrong password.' });
  const exp = String(Date.now() + 12 * 3600e3);
  res.cookie(ADMIN_COOKIE, `${exp}.${sign(exp)}`, { ...cookieOpts, maxAge: 12 * 3600e3 });
  res.json({ ok: true });
}));
app.post('/api/admin/logout', (req, res) => { res.clearCookie(ADMIN_COOKIE, cookieOpts); res.json({ ok: true }); });

app.get('/api/admin/overview', needAdmin, wrap(async (req, res) => {
  const [L, sp, sessions, invites, requests, calls, enabled, imports] = await Promise.all([
    effectiveLimits(), store.spend(), store.listSessions(), store.listInvites(), store.listRequests(), store.callsThisMonth(), aiEnabled(), store.listImportRequests(),
  ]);
  const names = Object.fromEntries(sessions.map(s => [s.id, s.business_name]));
  const creditRequests = (await Promise.all(sessions.filter(s => s.status === 'confirmed').map(async s => {
    const c = await store.assistantCredits(s.id);
    return c?.requested_at ? { id: s.id, business: s.business_name, requested_at: c.requested_at, used: c.used } : null;
  }))).filter(Boolean);
  const byPurpose = Object.values(calls.filter(c => !c.mock).reduce((acc, c) => {
    const p = acc[c.purpose] ||= { purpose: c.purpose, calls: 0, usd: 0, tin: 0, tcache: 0, twrite: 0, tout: 0, failed: 0 };
    p.calls++; p.usd += c.cost_usd; p.tin += c.input_tokens; p.tcache += c.cache_read_tokens; p.twrite += c.cache_write_tokens; p.tout += c.output_tokens; p.failed += c.ok ? 0 : 1;
    return acc;
  }, {})).map(p => ({ ...p, avg_usd: p.usd / p.calls }));
  const rows = sessions.map(s => ({ ...s, usd: Math.max(0, s.spent_usd || 0) }));
  const done = rows.filter(x => x.versions > 0);
  const avgPerOnboarding = done.length ? done.reduce((a, x) => a + x.usd, 0) / done.length : null;
  const remaining = Math.max(0, L.monthlyUsd - sp.month.usd);
  res.json({
    aiMode: config.aiMode, aiEnabled: enabled, models: config.models, effort: config.effort, prices: PRICES, limits: L,
    store: store.storeKind, email: mailEnabled, analytics: { gtm: !!config.analytics.gtmId, meta: !!config.analytics.metaPixelId },
    spend: sp, remainingMonthUsd: remaining,
    avgPerOnboardingUsd: avgPerOnboarding,
    onboardingsLeftThisMonth: avgPerOnboarding ? Math.floor(remaining / avgPerOnboarding) : null,
    funnel: {
      requests: requests.length,
      invites: invites.length,
      started: sessions.length,
      interviewing: sessions.filter(s => s.status !== 'consent').length,
      plans: sessions.filter(s => s.versions > 0).length,
      confirmed: sessions.filter(s => s.status === 'confirmed').length,
    },
    byPurpose, sessions: rows,
    mockCalls: sp.all.mock,
    invites, requests, imports, creditRequests,
    // What 100 assistant messages cost: a typical message, and the worst case the limits allow for.
    assistantUsd100: { typical: 100 * costOf(config.models.assistant, { input_tokens: 8000, output_tokens: 600 }), worst: 100 * costOf(config.models.assistant, { input_tokens: 20000, output_tokens: config.maxTokens.assistant }) },
    recentCalls: calls.slice(0, 50).map(c => ({ ...c, business_name: names[c.session_id] || '' })),
  });
}));

app.post('/api/admin/imports/:id', needAdmin, wrap(async (req, res) => {
  const status = clean(req.body?.status, 20);
  if (!['new', 'in_progress', 'done', 'declined'].includes(status)) return res.status(400).json({ error: 'Choose a valid status.' });
  await store.updateImportRequest(clean(req.params.id, 40), { status, admin_note: clean(req.body?.note, 500) || null });
  res.json({ ok: true });
}));

app.post('/api/admin/invites', needAdmin, wrap(async (req, res) => {
  const b = req.body || {};
  const label = clean(b.label, 160) || 'Invite';
  const budget = b.budget_usd === '' || b.budget_usd == null ? null : Math.max(0, Number(b.budget_usd));
  const days = Math.min(365, Math.max(1, Number(b.expires_days) || 30));
  const requestId = b.request_id ? clean(b.request_id, 40) : null;
  const theme = INVITE_THEMES.includes(b.theme) ? b.theme : 'request';
  let to = clean(b.email, 200), name = clean(b.name, 120), business = label;
  if (to && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) return res.status(400).json({ error: 'That email address does not look right.' });
  const r = requestId ? await store.getRequest(requestId) : null;
  if (requestId && !r) return res.status(404).json({ error: 'That access request was not found. Refresh the requests list.' });
  if (r) { to = r.email; name = r.name; business = r.business; }
  const details = {
    label, budget_usd: Number.isFinite(budget) ? budget : null,
    max_sessions: Math.min(20, Math.max(1, Number(b.max_sessions) || 1)),
    expires_at: new Date(Date.now() + days * 864e5).toISOString(), request_id: requestId,
    email: to || null, theme,
  };
  const result = r ? await store.inviteRequest(requestId, details) : { invite: await store.createInvite(details), created: true };
  if (!result.invite) return res.status(409).json({ error: 'That request has changed. Refresh the requests list before inviting.' });
  const inv = result.invite;
  const link = `${baseUrl(req)}/start?code=${inv.code}`;
  if (!result.created) return res.json({ code: inv.code, link, existing: true, email: { sent: false, reason: 'This request already has an invite. No additional email was sent.', ...(to ? { to } : {}) } });
  let email = { sent: false, reason: 'No email address given.' };
  if (to) {
    email = await sendInvite({ to, name, business, code: inv.code, link, expiresAt: inv.expires_at, theme });
    email.to = to;
  }
  res.json({ code: inv.code, link, email });
}));
app.post('/api/admin/invites/:code/revoke', needAdmin, wrap(async (req, res) => {
  await store.revokeInvite(clean(req.params.code, 20));
  res.json({ ok: true });
}));
app.post('/api/admin/requests/:id/decline', needAdmin, wrap(async (req, res) => {
  await store.updateRequest(clean(req.params.id, 40), { status: 'declined' });
  res.json({ ok: true });
}));
app.post('/api/admin/settings', needAdmin, wrap(async (req, res) => {
  const b = req.body || {};
  if (typeof b.ai_enabled === 'boolean') await store.setSetting('ai_enabled', b.ai_enabled);
  if (b.limits && typeof b.limits === 'object') {
    const cur = await store.getSetting('limits', {});
    for (const k of ['monthlyUsd', 'dailyUsd', 'perOnboardingUsd', 'maxInterviewTurns', 'maxFrameworkVersions']) {
      const v = Number(b.limits[k]);
      if (b.limits[k] !== undefined && b.limits[k] !== '' && Number.isFinite(v) && v >= 0) cur[k] = v;
    }
    await store.setSetting('limits', cur);
  }
  res.json({ ok: true, aiEnabled: await aiEnabled(), limits: await effectiveLimits() });
}));
app.get('/api/admin/sessions/:id', needAdmin, wrap(async (req, res) => {
  const s = await store.getSession(clean(req.params.id, 40));
  if (!s) return res.status(404).json({ error: 'Not found' });
  const { calls } = await store.sessionData(s.id);
  res.json({ ...(await sessionState(s)), id: s.id, invite: s.invite_code, spentUsd: Math.max(0, s.spent_usd || 0), calls });
}));
app.delete('/api/admin/sessions/:id', needAdmin, wrap(async (req, res) => {
  await store.deleteSession(clean(req.params.id, 40));
  res.json({ ok: true });
}));

/* ---------- static site ---------- */
// On AWS the pages come from S3 through CloudFront; this serves them for local runs.
// Old addresses (/start.html) move to clean ones (/start), the same as CloudFront's edge function.
app.get(/^\/([a-z0-9-]+)\.html$/, (req, res) => {
  const q = req.originalUrl.indexOf('?');
  res.redirect(301, (req.params[0] === 'index' ? '/' : `/${req.params[0]}`) + (q >= 0 ? req.originalUrl.slice(q) : ''));
});
// baselattice.com/pilot/<business> is the pilot page (CloudFront's edge function does the same).
app.get(/^\/pilot\/[a-z0-9-]{3,44}\/?$/, (req, res) => { res.set('Cache-Control', 'no-cache'); res.sendFile(path.join(ROOT, 'public', 'pilot.html')); });
app.use(express.static(path.join(ROOT, 'public'), {
  extensions: ['html'],
  setHeaders: (res, file) => res.set('Cache-Control', /\.(png|jpe?g|webp|svg|ico)$/.test(file) ? 'public, max-age=86400' : 'no-cache'),
}));
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

app.use((err, req, res, next) => {
  if (err instanceof PilotError && !res.headersSent) return res.status(err.status).json({ error: err.message });
  console.error(err);
  if (res.headersSent) return next(err);
  res.status(500).json({ error: 'Something went wrong. Please try again.' });
});

export const describe = () => `AI mode: ${config.aiMode}, data: ${store.storeKind}, email: ${mailEnabled ? 'on' : 'off'}`;
