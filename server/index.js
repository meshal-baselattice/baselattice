import path from 'node:path';
import crypto from 'node:crypto';
import express from 'express';
import cookieParser from 'cookie-parser';
import { config, checkConfig, ROOT } from './config.js';
import { mailEnabled, sendInvite, sendRequestReceived, notifyAdminOfRequest } from './mail.js';
import { db, sha256, randomToken, inviteCode, spend, sessionSpend, getSetting, setSetting } from './db.js';
import { interviewTurn, generateFramework, LimitError, aiEnabled, effectiveLimits, PRICES } from './ai.js';
import { SECTIONS, SECTION_IDS, FIRST_QUESTION } from './prompts.js';

const problems = checkConfig();
if (problems.length) {
  console.error('Configuration problems:\n- ' + problems.join('\n- ') + '\nCopy .env.example to .env and fill it in.');
  process.exit(1);
}

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '64kb' }));
app.use(cookieParser());
app.use((req, res, next) => {
  res.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', 'X-Frame-Options': 'DENY' });
  next();
});

const secure = config.publicUrl.startsWith('https');
const cookieOpts = { httpOnly: true, sameSite: 'lax', secure, path: '/' };
const SESSION_COOKIE = 'bl_s';
const ADMIN_COOKIE = 'bl_admin';

/* ---------- small helpers ---------- */
const clean = (v, max) => String(v ?? '').trim().slice(0, max);
const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const hits = new Map(); // naive per-IP rate limit for unauthenticated forms
function rateLimit(key, max, windowMs) {
  const now = Date.now();
  const h = (hits.get(key) || []).filter(t => now - t < windowMs);
  if (h.length >= max) return false;
  h.push(now); hits.set(key, h);
  return true;
}

/* ---------- owner session ---------- */
function loadSession(req) {
  const token = req.cookies[SESSION_COOKIE];
  if (!token) return null;
  return db.prepare('SELECT * FROM sessions WHERE token_hash = ?').get(sha256(token)) || null;
}
function needSession(req, res, next) {
  const s = loadSession(req);
  if (!s) return res.status(401).json({ error: 'No onboarding found. Use your invite code or resume link.' });
  req.s = s;
  next();
}
const getMap = s => JSON.parse(s.map_json || '{}');
const history = id => db.prepare('SELECT role, content, section FROM messages WHERE session_id = ? ORDER BY id').all(id);
const latestFramework = id => db.prepare('SELECT * FROM frameworks WHERE session_id = ? ORDER BY version DESC LIMIT 1').get(id);

function sessionState(s) {
  const map = getMap(s);
  const L = effectiveLimits();
  const fw = latestFramework(s.id);
  const answers = db.prepare("SELECT COUNT(*) n FROM messages WHERE session_id = ? AND role = 'user'").get(s.id).n;
  const versions = db.prepare('SELECT COUNT(*) n FROM frameworks WHERE session_id = ?').get(s.id).n;
  return {
    status: s.status,
    businessName: s.business_name,
    sections: SECTIONS.map(x => ({ ...x, summary: map[x.id]?.summary || '', status: map[x.id]?.status || 'empty' })),
    messages: history(s.id),
    insight: s.insight || '',
    ready: !!s.ready,
    answers,
    canGenerate: answers >= 5,
    turnsLeft: Math.max(0, L.maxInterviewTurns - s.turns),
    revisionsLeft: Math.max(0, L.maxFrameworkVersions - versions),
    framework: fw ? { version: fw.version, data: JSON.parse(fw.json), confirmed: !!fw.confirmed_at } : null,
  };
}
const touch = (id, fields) => {
  const keys = Object.keys(fields);
  db.prepare(`UPDATE sessions SET ${keys.map(k => `${k} = @${k}`).join(', ')}, updated_at = datetime('now') WHERE id = @id`).run({ ...fields, id });
};

/* Owner-facing wording for limit errors: never expose budget details. */
function ownerError(err) {
  if (err instanceof LimitError) {
    if (err.code === 'busy') return [429, err.message];
    if (err.code === 'onboarding') return [429, 'You have reached the AI limit for this onboarding. Your answers are saved and our team will follow up.'];
    return [503, 'Our AI assistant is paused right now. Your answers are saved; please come back later or we will contact you.'];
  }
  return [502, err.message || 'Something went wrong. Please try again.'];
}

/* ---------- public: access requests and invites ---------- */
app.post('/api/access-request', (req, res) => {
  if (!rateLimit('req:' + req.ip, 5, 3600e3)) return res.status(429).json({ error: 'Too many requests. Please try again later.' });
  const b = req.body || {};
  const r = { name: clean(b.name, 120), email: clean(b.email, 200), business: clean(b.business, 160), sector: clean(b.sector, 80), note: clean(b.note, 1500) };
  if (!r.name || !r.business || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(r.email)) return res.status(400).json({ error: 'Please add your name, business and a valid email.' });
  if (b.consent !== true) return res.status(400).json({ error: 'Please agree to the privacy notice.' });
  db.prepare('INSERT INTO access_requests (name, email, business, sector, note) VALUES (@name, @email, @business, @sector, @note)').run(r);
  res.json({ ok: true });
  // Emails go out after the reply, so a slow mail service never delays the visitor.
  sendRequestReceived(r);
  notifyAdminOfRequest(r);
});

app.post('/api/invite/redeem', (req, res) => {
  if (!rateLimit('code:' + req.ip, 10, 600e3)) return res.status(429).json({ error: 'Too many attempts. Please wait a few minutes.' });
  const code = clean(req.body?.code, 20).toUpperCase();
  const inv = db.prepare('SELECT * FROM invites WHERE code = ?').get(code);
  const expired = inv?.expires_at && inv.expires_at < new Date().toISOString();
  if (!inv || inv.revoked || expired || inv.used_sessions >= inv.max_sessions) return res.status(400).json({ error: 'That invite code is not valid or has already been used.' });
  const token = randomToken();
  const id = randomToken(9);
  db.transaction(() => {
    db.prepare('INSERT INTO sessions (id, token_hash, invite_code) VALUES (?, ?, ?)').run(id, sha256(token), code);
    db.prepare('UPDATE invites SET used_sessions = used_sessions + 1 WHERE code = ?').run(code);
  })();
  res.cookie(SESSION_COOKIE, token, { ...cookieOpts, maxAge: 90 * 864e5 });
  res.json({ ok: true, resumeUrl: `${config.publicUrl}/resume/${token}` });
});

app.get('/resume/:token', (req, res) => {
  const token = clean(req.params.token, 64);
  const s = db.prepare('SELECT id FROM sessions WHERE token_hash = ?').get(sha256(token));
  if (!s) return res.redirect('/start.html?resume=invalid');
  res.cookie(SESSION_COOKIE, token, { ...cookieOpts, maxAge: 90 * 864e5 });
  res.redirect('/onboard.html');
});

/* ---------- owner onboarding ---------- */
app.get('/api/session', needSession, (req, res) => res.json({ ...sessionState(req.s), resumeUrl: `${config.publicUrl}/resume/${req.cookies[SESSION_COOKIE]}` }));

app.post('/api/session/consent', needSession, (req, res) => {
  if (req.body?.agree !== true) return res.status(400).json({ error: 'Please agree to continue.' });
  if (req.s.status === 'consent') {
    db.transaction(() => {
      touch(req.s.id, { status: 'interview', consent_at: new Date().toISOString() });
      db.prepare("INSERT INTO messages (session_id, role, content, section) VALUES (?, 'assistant', ?, 'offer')").run(req.s.id, FIRST_QUESTION);
    })();
  }
  res.json(sessionState(loadSession(req)));
});

app.post('/api/session/answer', needSession, wrap(async (req, res) => {
  const s = req.s;
  const L = effectiveLimits();
  if (s.status !== 'interview') return res.status(409).json({ error: 'The interview is finished for this onboarding.' });
  const text = clean(req.body?.text, L.maxAnswerChars);
  if (!text) return res.status(400).json({ error: 'Please write an answer first.' });
  if (s.turns >= L.maxInterviewTurns) return res.status(429).json({ error: 'You have answered the maximum number of questions. Please generate your framework.' });

  const msgId = db.prepare("INSERT INTO messages (session_id, role, content) VALUES (?, 'user', ?)").run(s.id, text).lastInsertRowid;
  let out;
  try {
    out = await interviewTurn(s, history(s.id), getMap(s));
  } catch (err) {
    db.prepare('DELETE FROM messages WHERE id = ?').run(msgId); // keep history alternating; owner can resend
    const [code, msg] = ownerError(err);
    return res.status(code).json({ error: msg, keepText: true });
  }
  const map = getMap(s);
  for (const u of out.updates || []) if (SECTION_IDS.includes(u.section)) map[u.section] = { summary: clean(u.summary, 800), status: u.status === 'done' ? 'done' : 'partial' };
  db.transaction(() => {
    db.prepare("INSERT INTO messages (session_id, role, content, section) VALUES (?, 'assistant', ?, ?)").run(s.id, clean(out.message, 1200), SECTION_IDS.includes(out.section) ? out.section : null);
    touch(s.id, { map_json: JSON.stringify(map), turns: s.turns + 1, insight: clean(out.insight, 600) || s.insight, ready: out.ready ? 1 : 0, business_name: clean(out.business_name, 120) || s.business_name });
  })();
  res.json(sessionState(loadSession(req)));
}));

// Owner corrects a map section directly. No AI call, no cost.
app.post('/api/session/map', needSession, (req, res) => {
  const section = clean(req.body?.section, 20);
  if (!SECTION_IDS.includes(section)) return res.status(400).json({ error: 'Unknown section.' });
  const map = getMap(req.s);
  const summary = clean(req.body?.summary, 800);
  if (summary) map[section] = { summary, status: 'done' }; else delete map[section];
  touch(req.s.id, { map_json: JSON.stringify(map) });
  res.json(sessionState(loadSession(req)));
});

async function makeFramework(req, res, feedback) {
  const s = req.s;
  const L = effectiveLimits();
  const versions = db.prepare('SELECT COUNT(*) n FROM frameworks WHERE session_id = ?').get(s.id).n;
  if (versions >= L.maxFrameworkVersions) return res.status(429).json({ error: 'You have used all framework revisions. Our team will help with further changes.' });
  const prev = latestFramework(s.id);
  if (feedback && !prev) return res.status(409).json({ error: 'Generate your framework first.' });
  let data;
  try {
    data = await generateFramework(s, history(s.id), getMap(s), prev ? JSON.parse(prev.json) : null, feedback);
  } catch (err) {
    const [code, msg] = ownerError(err);
    return res.status(code).json({ error: msg });
  }
  db.transaction(() => {
    if (prev && feedback) db.prepare('UPDATE frameworks SET feedback = ? WHERE id = ?').run(feedback, prev.id);
    db.prepare('INSERT INTO frameworks (session_id, version, json) VALUES (?, ?, ?)').run(s.id, versions + 1, JSON.stringify(data));
    touch(s.id, { status: 'framework', business_name: clean(data.business_name, 120) || s.business_name });
  })();
  res.json(sessionState(loadSession(req)));
}

app.post('/api/session/generate', needSession, wrap(async (req, res) => {
  const answers = db.prepare("SELECT COUNT(*) n FROM messages WHERE session_id = ? AND role = 'user'").get(req.s.id).n;
  if (answers < 5) return res.status(409).json({ error: 'Please answer a few more questions first (at least 5).' });
  if (latestFramework(req.s.id)) return res.json(sessionState(req.s));
  return makeFramework(req, res, null);
}));

app.post('/api/session/revise', needSession, wrap(async (req, res) => {
  const feedback = clean(req.body?.feedback, 2000);
  if (!feedback) return res.status(400).json({ error: 'Tell us what to change.' });
  return makeFramework(req, res, feedback);
}));

app.post('/api/session/confirm', needSession, (req, res) => {
  const fw = latestFramework(req.s.id);
  if (!fw) return res.status(409).json({ error: 'No framework to confirm yet.' });
  db.prepare("UPDATE frameworks SET confirmed_at = datetime('now') WHERE id = ?").run(fw.id);
  touch(req.s.id, { status: 'confirmed' });
  res.json(sessionState(loadSession(req)));
});

// Back to the interview to add detail (framework stays as the latest draft).
app.post('/api/session/reopen', needSession, (req, res) => {
  if (req.s.status === 'framework') touch(req.s.id, { status: 'interview' });
  res.json(sessionState(loadSession(req)));
});

app.get('/api/session/export', needSession, (req, res) => {
  const st = sessionState(req.s);
  res.set('Content-Disposition', 'attachment; filename="baselattice-my-data.json"');
  res.json({ exported_at: new Date().toISOString(), business: st.businessName, map: st.sections, conversation: st.messages, frameworks: db.prepare('SELECT version, json, feedback, confirmed_at, created_at FROM frameworks WHERE session_id = ?').all(req.s.id).map(f => ({ ...f, json: JSON.parse(f.json) })) });
});

app.post('/api/session/delete', needSession, (req, res) => {
  db.prepare('DELETE FROM sessions WHERE id = ?').run(req.s.id); // cascades to messages and frameworks; cost log keeps numbers only
  res.clearCookie(SESSION_COOKIE, cookieOpts);
  res.json({ ok: true });
});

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

app.post('/api/admin/login', (req, res) => {
  if (!rateLimit('admin:' + req.ip, 8, 900e3)) return res.status(429).json({ error: 'Too many attempts. Wait 15 minutes.' });
  const pw = String(req.body?.password || '');
  const a = Buffer.from(sha256(pw)), b = Buffer.from(sha256(config.adminPassword));
  if (!crypto.timingSafeEqual(a, b)) return res.status(401).json({ error: 'Wrong password.' });
  const exp = String(Date.now() + 12 * 3600e3);
  res.cookie(ADMIN_COOKIE, `${exp}.${sign(exp)}`, { ...cookieOpts, maxAge: 12 * 3600e3 });
  res.json({ ok: true });
});
app.post('/api/admin/logout', (req, res) => { res.clearCookie(ADMIN_COOKIE, cookieOpts); res.json({ ok: true }); });

app.get('/api/admin/overview', needAdmin, (req, res) => {
  const L = effectiveLimits();
  const sp = spend();
  const sessions = db.prepare(`SELECT s.id, s.business_name, s.status, s.turns, s.invite_code, s.created_at, s.updated_at,
      COALESCE(SUM(c.cost_usd),0) usd, COALESCE(SUM(c.input_tokens + c.cache_write_tokens + c.cache_read_tokens),0) tin, COALESCE(SUM(c.output_tokens),0) tout, COUNT(c.id) calls,
      (SELECT COUNT(*) FROM frameworks f WHERE f.session_id = s.id) versions
    FROM sessions s LEFT JOIN ai_calls c ON c.session_id = s.id GROUP BY s.id ORDER BY s.updated_at DESC LIMIT 200`).all();
  const byPurpose = db.prepare(`SELECT purpose, COUNT(*) calls, SUM(cost_usd) usd, SUM(input_tokens) tin, SUM(cache_read_tokens) tcache, SUM(cache_write_tokens) twrite, SUM(output_tokens) tout, AVG(cost_usd) avg_usd, SUM(1-ok) failed
    FROM ai_calls WHERE created_at >= date('now','start of month') AND mock = 0 GROUP BY purpose`).all();
  const done = sessions.filter(x => x.versions > 0);
  const avgPerOnboarding = done.length ? done.reduce((a, x) => a + x.usd, 0) / done.length : null;
  const remaining = Math.max(0, L.monthlyUsd - sp.month.usd);
  res.json({
    aiMode: config.aiMode, aiEnabled: aiEnabled(), models: config.models, effort: config.effort, prices: PRICES, limits: L,
    spend: sp, remainingMonthUsd: remaining,
    avgPerOnboardingUsd: avgPerOnboarding,
    onboardingsLeftThisMonth: avgPerOnboarding ? Math.floor(remaining / avgPerOnboarding) : null,
    byPurpose, sessions,
    mockCalls: db.prepare('SELECT COUNT(*) n FROM ai_calls WHERE mock = 1').get().n,
    invites: db.prepare('SELECT * FROM invites ORDER BY created_at DESC LIMIT 200').all(),
    requests: db.prepare('SELECT * FROM access_requests ORDER BY created_at DESC LIMIT 200').all(),
    recentCalls: db.prepare('SELECT c.*, s.business_name FROM ai_calls c LEFT JOIN sessions s ON s.id = c.session_id ORDER BY c.id DESC LIMIT 50').all(),
  });
});

app.post('/api/admin/invites', needAdmin, async (req, res) => {
  const b = req.body || {};
  const code = inviteCode();
  const label = clean(b.label, 160) || 'Invite';
  const budget = b.budget_usd === '' || b.budget_usd == null ? null : Math.max(0, Number(b.budget_usd));
  const maxSessions = Math.min(20, Math.max(1, Number(b.max_sessions) || 1));
  const days = Math.min(365, Math.max(1, Number(b.expires_days) || 30));
  const expires = new Date(Date.now() + days * 864e5).toISOString();
  db.transaction(() => {
    db.prepare('INSERT INTO invites (code, label, budget_usd, max_sessions, expires_at) VALUES (?, ?, ?, ?, ?)').run(code, label, Number.isFinite(budget) ? budget : null, maxSessions, expires);
    if (b.request_id) db.prepare("UPDATE access_requests SET status = 'invited', invite_code = ? WHERE id = ?").run(code, Number(b.request_id));
  })();
  const link = `${config.publicUrl}/start.html?code=${code}`;
  let email = { sent: false, reason: 'No request linked to this code.' };
  if (b.request_id) {
    const r = db.prepare('SELECT name, email, business FROM access_requests WHERE id = ?').get(Number(b.request_id));
    if (r) {
      email = await sendInvite({ to: r.email, name: r.name, business: r.business, code, link, expiresAt: expires });
      email.to = r.email;
    }
  }
  res.json({ code, link, email });
});
app.post('/api/admin/invites/:code/revoke', needAdmin, (req, res) => {
  db.prepare('UPDATE invites SET revoked = 1 WHERE code = ?').run(clean(req.params.code, 20));
  res.json({ ok: true });
});
app.post('/api/admin/requests/:id/decline', needAdmin, (req, res) => {
  db.prepare("UPDATE access_requests SET status = 'declined' WHERE id = ?").run(Number(req.params.id));
  res.json({ ok: true });
});
app.post('/api/admin/settings', needAdmin, (req, res) => {
  const b = req.body || {};
  if (typeof b.ai_enabled === 'boolean') setSetting('ai_enabled', b.ai_enabled);
  if (b.limits && typeof b.limits === 'object') {
    const cur = getSetting('limits', {});
    for (const k of ['monthlyUsd', 'dailyUsd', 'perOnboardingUsd', 'maxInterviewTurns', 'maxFrameworkVersions']) {
      const v = Number(b.limits[k]);
      if (b.limits[k] !== undefined && Number.isFinite(v) && v >= 0) cur[k] = v;
    }
    setSetting('limits', cur);
  }
  res.json({ ok: true, aiEnabled: aiEnabled(), limits: effectiveLimits() });
});
app.get('/api/admin/sessions/:id', needAdmin, (req, res) => {
  const s = db.prepare('SELECT * FROM sessions WHERE id = ?').get(clean(req.params.id, 40));
  if (!s) return res.status(404).json({ error: 'Not found' });
  res.json({ ...sessionState(s), id: s.id, invite: s.invite_code, spentUsd: sessionSpend(s.id), calls: db.prepare('SELECT * FROM ai_calls WHERE session_id = ? ORDER BY id').all(s.id) });
});
app.delete('/api/admin/sessions/:id', needAdmin, (req, res) => {
  db.prepare('DELETE FROM sessions WHERE id = ?').run(clean(req.params.id, 40));
  res.json({ ok: true });
});

/* ---------- static site ---------- */
// Pages, styles and scripts are revalidated on every load so updates show at once; images cache for a day.
app.use(express.static(path.join(ROOT, 'public'), {
  extensions: ['html'],
  setHeaders: (res, file) => res.set('Cache-Control', /\.(png|jpe?g|webp|svg|ico)$/.test(file) ? 'public, max-age=86400' : 'no-cache'),
}));
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

app.use((err, req, res, next) => {
  console.error(err);
  if (res.headersSent) return next(err);
  res.status(500).json({ error: 'Something went wrong. Please try again.' });
});

app.listen(config.port, () => {
  console.log(`BaseLattice running on http://localhost:${config.port}  (AI mode: ${config.aiMode}, email: ${mailEnabled ? "on" : "off"})`);
});
