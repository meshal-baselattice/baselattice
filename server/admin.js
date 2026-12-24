/* ADMIN module: login, requests and invites, AI cost and limits, onboardings, pilots.
   See docs/MODULES.md for which files each module owns. */
import express from 'express';
import Anthropic from '@anthropic-ai/sdk';
import { config } from './config.js';
import { mailEnabled, INVITE_THEMES, sendInvite, IOS_APP_URL } from './mail.js';
import * as store from './store.js';
import { aiEnabled, effectiveLimits, PRICES, costOf } from './ai.js';
import { clean } from './generate.js';
import { ensurePilotLogin, issuePilotAccess, pilotView, loginView, fail } from './pilot.js';
import { installActivityRoutes } from './analytics.js';
import { sessionState } from './onboarding.js';
import { journeyOf, requirementSummary, changeRequests, setJourneyStage, STAGE_LABELS, crRef } from './journey.js';
import { validate } from './workspace.js';
import { installDeliveryAdminRoutes, notifyOwner } from './delivery.js';
import { wrap, baseUrl } from './http.js';

import { needAdmin, installAdminAuthRoutes } from './admin-auth.js';
import { installCostRoutes } from './admin-costs.js';
import { installClientRoutes, forgetClient } from './admin-clients.js';
import { installAdminRodoRoutes } from './admin-rodo.js';
import { installChallengeRoutes } from './admin-challenges.js';
import { installResearchRoutes } from './admin-research.js';
import { installStudentAdminRoutes } from './admin-students.js';
import { installFeedRoutes } from './admin-feed.js';
import { installPushRoutes } from './admin-push.js';
export { needAdmin };

/* ---------- AI cost per customer ----------
   Added up from the call log, where every AI call is kept with the customer it was for. (The
   running total on each onboarding undercounted Rodo's calls before the store fix, so it is not
   used here.) Onboarding calls carry the invite code; Rodo and workspace calls do not. */
const thisMonth = () => new Date().toISOString().slice(0, 7);
async function customerCosts(currentMonthCalls) {
  const now = thisMonth();
  const months = [...new Set(await store.spendMonths())].filter(m => m !== now).sort();
  const lists = [...await Promise.all(months.map(m => store.callsInMonth(m))), currentMonthCalls];
  const per = {};
  for (const c of lists.flat()) {
    if (c.mock || !c.cost_usd) continue;
    const id = c.session_id || '';
    const p = per[id] ||= { id, onboarding_usd: 0, rodo_usd: 0, month_usd: 0, rodo_month_usd: 0, calls: 0, month_calls: 0, last_at: '' };
    const rodo = !c.invite_code, cur = String(c.created_at).startsWith(now);
    p[rodo ? 'rodo_usd' : 'onboarding_usd'] += c.cost_usd;
    p.calls++;
    if (cur) { p.month_usd += c.cost_usd; p.month_calls++; if (rodo) p.rodo_month_usd += c.cost_usd; }
    if (c.created_at > p.last_at) p.last_at = c.created_at;
  }
  return per;
}

/* ---------- The real Anthropic bill ----------
   Read from Anthropic's Usage and Cost Analytics API with an Admin API key (sk-ant-admin…), kept in
   Parameter Store as anthropic_admin_key. It covers every use of the organization, not only this
   app, and lags by up to a day. Cached for ten minutes. */
const billCache = new Map();
const anthropicBill = fresh => anthropicCost(`${thisMonth()}-01T00:00:00Z`, null, fresh);
/* Any period (the cost dashboard asks for its own dates): start inclusive, end exclusive (null = now). */
async function anthropicCost(start, end, fresh) {
  const key = process.env.ANTHROPIC_ADMIN_KEY;
  if (!key) return { configured: false };
  const cacheKey = `${start}|${end || ''}`, hit = billCache.get(cacheKey);
  if (!fresh && hit && Date.now() - hit.at < 10 * 60e3) return hit.body;
  const client = new Anthropic({ apiKey: key, maxRetries: 1, timeout: 20e3 });
  let body;
  try {
    const rows = [];
    let page = await client.beta.organization.analytics.cost.list({ starting_at: start, ...(end && { ending_at: end }), group_by: ['api_key_id', 'model'], limit: 1000 });
    const refreshed = page.data_refreshed_at;
    for (;;) { rows.push(...page.data); if (!page.hasNextPage()) break; page = await page.getNextPage(); }
    const names = {};
    try { for await (const k of client.beta.organization.apiKeys.list({ limit: 100 })) names[k.id] = k.name; } catch { /* names are optional */ }
    const keys = {};
    for (const r of rows) {
      const id = r.group.api_key_id || '';
      const usd = Number(r.cost.amount) / 100;
      const k = keys[id] ||= { api_key_id: id || null, name: id ? (names[id] || null) : 'Not from an API key (Console, Workbench)', usd: 0, requests: 0, models: {} };
      k.usd += usd; k.requests += r.cost.requests || 0;
      if (r.group.model) k.models[r.group.model] = (k.models[r.group.model] || 0) + usd;
    }
    const list = Object.values(keys).sort((a, b) => b.usd - a.usd);
    body = { configured: true, from: start, refreshed_at: refreshed, total_usd: list.reduce((a, k) => a + k.usd, 0), keys: list };
  } catch (e) {
    const error = e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError
      ? 'Anthropic did not accept the admin key. Store a valid sk-ant-admin key with npm run setup:admin-key.'
      : 'Could not read the bill from Anthropic just now. Try again in a minute.';
    console.error('anthropic bill', e?.status, e?.message);
    return { configured: true, error };
  }
  if (billCache.size > 50) billCache.clear();
  billCache.set(cacheKey, { at: Date.now(), body });
  return body;
}

/* ---------- Page text: the wording on the website and onboarding pages ----------
   The admin page lists every piece of text, the admin edits a CSV and uploads it as a draft, previews
   it, then publishes. Stored as one setting: the live wording, an optional draft and the earlier
   versions. Only changed text is stored, as { original: new }. public/shared/text.js applies it. */
const TEXT_KEEP = 4;                    // earlier versions kept besides the live one
const TEXT_MAX_ENTRIES = 1500, TEXT_MAX_CHARS = 2000, TEXT_MAX_BYTES = 50e3;
const textClean = v => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim();
function textMap(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return [null, 'The upload is empty.'];
  const entries = Object.entries(input);
  if (entries.length > TEXT_MAX_ENTRIES) return [null, `Too many changes at once (${entries.length}). Keep it under ${TEXT_MAX_ENTRIES}.`];
  const map = {};
  for (const [k, v] of entries) {
    const from = textClean(k), to = textClean(v);
    if (!from || !to || from === to) continue;
    if (from.length > TEXT_MAX_CHARS || to.length > TEXT_MAX_CHARS) return [null, `One text is longer than ${TEXT_MAX_CHARS} characters: "${from.slice(0, 60)}…"`];
    map[from] = to;
  }
  if (JSON.stringify(map).length > TEXT_MAX_BYTES) return [null, 'The changes are too large to save in one version. Split them into two uploads.'];
  return [map, null];
}
const pageText = async () => ({ live: { v: 0, at: null, map: {} }, draft: null, history: [], next: 1, ...(await store.getSetting('page_text', {})) });
function installTextRoutes({ app }) {
  app.get('/api/admin/text', needAdmin, wrap(async (req, res) => res.json(await pageText())));
  app.post('/api/admin/text/draft', needAdmin, wrap(async (req, res) => {
    const [map, problem] = textMap(req.body?.map);
    if (!map) return res.status(400).json({ error: problem });
    const t = await pageText();
    t.draft = { token: store.randomToken(18), at: new Date().toISOString(), map, note: clean(req.body?.note, 120) };
    await store.setSetting('page_text', t);
    res.json(t);
  }));
  const publish = (t, map, note) => {
    t.history = [t.live, ...t.history].filter(h => h && (h.v > 0 || Object.keys(h.map || {}).length)).slice(0, TEXT_KEEP);
    t.live = { v: t.next, at: new Date().toISOString(), map, note };
    t.next += 1;
    return t;
  };
  app.post('/api/admin/text/publish', needAdmin, wrap(async (req, res) => {
    const t = await pageText();
    if (!t.draft) return res.status(409).json({ error: 'There is no uploaded wording to publish. Upload a CSV first.' });
    publish(t, t.draft.map, t.draft.note || 'Uploaded');
    t.draft = null;
    await store.setSetting('page_text', t);
    res.json(t);
  }));
  app.post('/api/admin/text/discard', needAdmin, wrap(async (req, res) => {
    const t = await pageText();
    t.draft = null;
    await store.setSetting('page_text', t);
    res.json(t);
  }));
  // Restoring makes a new version, so nothing is lost: v 0 is the original wording of the pages.
  app.post('/api/admin/text/restore', needAdmin, wrap(async (req, res) => {
    const v = Number(req.body?.v), t = await pageText();
    const from = v === 0 ? { map: {} } : t.history.find(h => h.v === v);
    if (!from) return res.status(404).json({ error: 'That version is no longer kept. Refresh and try again.' });
    publish(t, from.map || {}, v === 0 ? 'Back to the original wording' : `Restored version ${v}`);
    await store.setSetting('page_text', t);
    res.json(t);
  }));
}

/* ---------- Rodo: which character and colour the Pilot app shows ----------
   The admin picks a character (classic, Christmas, squishy, cupcake) and a colour on the "Rodo" tab.
   A new colour is baked in the admin's browser into two finished pictures (live 640 px, portrait 373 px),
   uploaded here one by one, then published with the choice. Stored as the setting 'rodo_theme'; each
   picture in setting chunks 'rodo_pic_<id>_<i>' (one DynamoDB item holds at most 400 KB).
   The Pilot app reads it with GET /api/pilot/rodo-theme and /api/pilot/rodo-pic/<id> (server/onboarding.js). */
export const RODO_CHARACTERS = ['classic', 'christmas', 'squishy', 'cupcake'];
const RODO_PIC_MAX = 1.5e6, RODO_CHUNK = 300e3;
const rodoTheme = async () => ({ character: 'classic', color: null, v: 0, at: null, live: null, portrait: null, previous: null, ...(await store.getSetting('rodo_theme', {})) });
const picKind = b => b.length > 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP' ? 'image/webp'
  : b.length > 8 && b[0] === 0x89 && b.toString('ascii', 1, 4) === 'PNG' ? 'image/png' : null;
async function dropRodoPic(meta) {
  if (!meta?.id) return;
  for (let i = 0; i < (meta.parts || 0); i++) await store.setSetting(`rodo_pic_${meta.id}_${i}`, null);
}
function installRodoRoutes({ app }) {
  app.get('/api/admin/rodo', needAdmin, wrap(async (req, res) => res.json(await rodoTheme())));
  // One finished picture as raw bytes (WebP, or PNG from browsers that cannot write WebP). Returns its id.
  app.post('/api/admin/rodo/picture', needAdmin, express.raw({ type: ['image/webp', 'image/png'], limit: RODO_PIC_MAX }), wrap(async (req, res) => {
    const b = Buffer.isBuffer(req.body) ? req.body : null, type = b && picKind(b);
    if (!type) return res.status(400).json({ error: 'That is not a WebP or PNG picture.' });
    const id = store.randomToken(12), data = b.toString('base64'), parts = Math.ceil(data.length / RODO_CHUNK);
    for (let i = 0; i < parts; i++) await store.setSetting(`rodo_pic_${id}_${i}`, data.slice(i * RODO_CHUNK, (i + 1) * RODO_CHUNK));
    res.json({ id, type, parts, bytes: b.length });
  }));
  // Publish: { character, color: '#rrggbb' | null, live, portrait } (the two picture answers above; only with a colour).
  app.post('/api/admin/rodo', needAdmin, wrap(async (req, res) => {
    const b = req.body || {}, character = String(b.character || '');
    if (!RODO_CHARACTERS.includes(character)) return res.status(400).json({ error: 'Pick one of the characters.' });
    const color = b.color == null || b.color === '' ? null : String(b.color).toLowerCase();
    if (color && !/^#[0-9a-f]{6}$/.test(color)) return res.status(400).json({ error: 'The colour must look like #8fc7bd.' });
    const pic = p => p && /^[A-Za-z0-9_-]{8,40}$/.test(p.id) && Number.isInteger(p.parts) && p.parts > 0 && p.parts < 10 && ['image/webp', 'image/png'].includes(p.type) ? { id: p.id, parts: p.parts, type: p.type } : null;
    const live = color ? pic(b.live) : null, portrait = color ? pic(b.portrait) : null;
    if (color && (!live || !portrait)) return res.status(400).json({ error: 'The coloured pictures are missing. Try saving again.' });
    if (live) for (let i = 0; i < live.parts; i++) if (!(await store.getSetting(`rodo_pic_${live.id}_${i}`, null))) return res.status(400).json({ error: 'The coloured pictures did not arrive. Try saving again.' });
    const t = await rodoTheme();
    // Keep the pictures of the theme before this one (pages still open may load them), drop the older ones.
    if (t.previous) { await dropRodoPic(t.previous.live); await dropRodoPic(t.previous.portrait); }
    const next = { character, color, v: (t.v || 0) + 1, at: new Date().toISOString(), live, portrait,
      previous: t.v ? { live: t.live, portrait: t.portrait } : null };
    await store.setSetting('rodo_theme', next);
    res.json(next);
  }));
}

export function installAdminRoutes({ app }) {
  installAdminAuthRoutes({ app });
  installCostRoutes({ app, needAdmin, anthropicCost });
  installClientRoutes({ app, needAdmin });
  installChallengeRoutes({ app, needAdmin });
  installResearchRoutes({ app, needAdmin });
  installStudentAdminRoutes({ app, needAdmin });
  installFeedRoutes({ app, needAdmin });
  installPushRoutes({ app, needAdmin });
  installAdminRodoRoutes({ app, needAdmin, anthropicCost });
  installActivityRoutes({ app, wrap, needAdmin });
  installTextRoutes({ app });
  installRodoRoutes({ app });
  installPilotAdminRoutes({ app });

  app.get('/api/admin/overview', needAdmin, wrap(async (req, res) => {
    const [L, sp, sessions, invites, requests, calls, enabled, imports] = await Promise.all([
      effectiveLimits(), store.spend(), store.listSessions(null), store.listInvites(null), store.listRequests(null), store.callsThisMonth(), aiEnabled(), store.listImportRequests(null),
    ]);
    const deleted = (await store.listDeletedSessions()).sort((a, b) => String(b.deleted_at).localeCompare(String(a.deleted_at)));
    const names = { ...Object.fromEntries(deleted.map(d => [d.id, `${d.business_name || d.invite_code || 'Onboarding'} (deleted)`])), ...Object.fromEntries(sessions.map(s => [s.id, s.business_name])) };
    const creditRequests = (await Promise.all(sessions.filter(s => s.status === 'confirmed').map(async s => {
      const c = await store.assistantCredits(s.id);
      return c?.requested_at ? { id: s.id, business: s.business_name, requested_at: c.requested_at, used: c.used } : null;
    }))).filter(Boolean);
    const byPurpose = Object.values(calls.filter(c => !c.mock).reduce((acc, c) => {
      const p = acc[c.purpose] ||= { purpose: c.purpose, calls: 0, usd: 0, tin: 0, tcache: 0, twrite: 0, tout: 0, failed: 0 };
      p.calls++; p.usd += c.cost_usd; p.tin += c.input_tokens; p.tcache += c.cache_read_tokens; p.twrite += c.cache_write_tokens; p.tout += c.output_tokens; p.failed += c.ok ? 0 : 1;
      return acc;
    }, {})).map(p => ({ ...p, avg_usd: p.usd / p.calls }));
    const cost = await customerCosts(calls);
    const none = { onboarding_usd: 0, rodo_usd: 0, month_usd: 0, rodo_month_usd: 0, calls: 0, month_calls: 0, last_at: '' };
    const costOfId = id => cost[id] || none;
    const rows = sessions.map(s => ({ ...s, usd: costOfId(s.id).onboarding_usd + costOfId(s.id).rodo_usd }));
    for (const d of deleted) d.spent_usd = costOfId(d.id).onboarding_usd + costOfId(d.id).rodo_usd;
    const done = sessions.filter(x => x.versions > 0);
    const avgPerOnboarding = done.length ? done.reduce((a, x) => a + costOfId(x.id).onboarding_usd, 0) / done.length : null;
    const known = new Set([...sessions.map(s => s.id), ...deleted.map(d => d.id)]);
    const customers = [
      ...sessions.map(s => ({ id: s.id, business_name: s.business_name || '', invite_code: s.invite_code, status: s.status, deleted: false })),
      ...deleted.map(d => ({ id: d.id, business_name: d.business_name || '', invite_code: d.invite_code || '', status: d.status || '', deleted: true })),
    ].map(c => { const k = costOfId(c.id); return { ...c, ...k, total_usd: k.onboarding_usd + k.rodo_usd }; })
      .filter(c => c.calls || !c.deleted)
      .sort((a, b) => b.month_usd - a.month_usd || b.total_usd - a.total_usd);
    const loose = Object.values(cost).filter(c => !known.has(c.id));
    const unlinked = loose.length ? loose.reduce((a, c) => ({ total_usd: a.total_usd + c.onboarding_usd + c.rodo_usd, month_usd: a.month_usd + c.month_usd, calls: a.calls + c.calls }), { total_usd: 0, month_usd: 0, calls: 0 }) : null;
    const rodoActive = customers.filter(c => c.rodo_month_usd > 0);
    const rodoPerCustomerMonth = rodoActive.length ? rodoActive.reduce((a, c) => a + c.rodo_month_usd, 0) / rodoActive.length : null;
    const remaining = Math.max(0, L.monthlyUsd - sp.month.usd);
    res.json({
      aiMode: config.aiMode, aiEnabled: enabled, models: config.models, effort: config.effort, prices: PRICES, limits: L,
      store: store.storeKind, email: mailEnabled, iosAppUrl: IOS_APP_URL || null, analytics: { gtm: !!config.analytics.gtmId, meta: !!config.analytics.metaPixelId },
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
      byPurpose, sessions: rows, deletedSessions: deleted,
      customers, unlinkedCost: unlinked, rodoPerCustomerMonthUsd: rodoPerCustomerMonth, rodoCustomersThisMonth: rodoActive.length,
      mockCalls: sp.all.mock,
      recordScope: 'All retained records. Counts show current stages, not a single conversion cohort; deleted onboardings are excluded.',
      invites, requests, imports, creditRequests,
      // What 100 assistant messages cost: a typical message, and the worst case the limits allow for.
      assistantUsd100: { typical: 100 * costOf(config.models.assistant, { input_tokens: 8000, output_tokens: 600 }), worst: 100 * costOf(config.models.assistant, { input_tokens: 20000, output_tokens: config.maxTokens.assistant }) },
      recentCalls: calls.slice(0, 50).map(c => ({ ...c, business_name: names[c.session_id] || '' })),
    });
  }));

  app.get('/api/admin/anthropic-bill', needAdmin, wrap(async (req, res) => res.json(await anthropicBill(req.query.fresh === '1'))));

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
      // Rodo greets them by name and starts the interview from what they do (onboarding.js), instead of asking it.
      ...(name && { name }), ...(clean(b.about, 200) && { about: clean(b.about, 200) }),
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
    await store.updateInviteDelivery(inv.code, email);
    res.json({ code: inv.code, link, email });
  }));
  app.post('/api/admin/invites/:code/resend', needAdmin, wrap(async (req, res) => {
    const code = clean(req.params.code, 20).toUpperCase();
    const inv = await store.getInvite(code);
    if (!inv) return res.status(404).json({ error: 'That invitation was not found.' });
    if (inv.revoked || inv.used_sessions >= inv.max_sessions || Date.parse(inv.expires_at) <= Date.now()) return res.status(409).json({ error: 'This invitation is no longer usable. Review the business request before issuing a new invitation.' });
    if (!inv.email) return res.status(409).json({ error: 'No recipient is registered for this invitation. Copy the link to send it yourself.' });
    if (!(await store.rateLimit(`invite-resend:${code}`, 1, 60000))) return res.status(429).json({ error: 'An invitation was just resent. Wait one minute before trying again.' });
    const request = inv.request_id ? await store.getRequest(inv.request_id) : null;
    const link = `${baseUrl(req)}/start?code=${encodeURIComponent(code)}`;
    const email = await sendInvite({ to: inv.email, name: request?.name || inv.name || '', business: request?.business || inv.label, code, link, expiresAt: inv.expires_at, theme: inv.theme || 'request' });
    email.to = inv.email;
    await store.updateInviteDelivery(code, email);
    res.json({ code, link, existing: true, email });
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
      for (const k of ['monthlyUsd', 'dailyUsd', 'perOnboardingUsd', 'maxInterviewTurns', 'maxFrameworkVersions', 'onboardingDailyUsd']) {
        const v = Number(b.limits[k]);
        if (b.limits[k] !== undefined && b.limits[k] !== '' && Number.isFinite(v) && v >= 0) cur[k] = v;
      }
      // When the daily onboarding cap is reached: 1 = chats already going stop too, 0 = they can finish.
      if (typeof b.limits.onboardingCapStopsChats === 'boolean') cur.onboardingCapStopsChats = b.limits.onboardingCapStopsChats ? 1 : 0;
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
  /* Delete a test onboarding and its workspace. The admin types the invite code to confirm, so a
     real client is never removed by a stray click. Its AI cost is kept (see store.deleteSession). */
  app.delete('/api/admin/sessions/:id', needAdmin, wrap(async (req, res) => {
    const s = await store.getSession(clean(req.params.id, 40));
    if (!s) return res.status(404).json({ error: 'That onboarding was already deleted.' });
    if (String(req.body?.confirm || '').trim().toUpperCase() !== String(s.invite_code || '').toUpperCase()) return res.status(400).json({ error: `Type the code ${s.invite_code} to confirm.` });
    await store.deleteSession(s.id, { keepName: true });
    await forgetClient(s.id);
    res.json({ ok: true });
  }));
}

/* Who is running a pilot, their sign-in address, and help when they are locked out. */
function installPilotAdminRoutes({ app }) {
  const pilotFor = async raw => {
    const id = String(raw);
    const owner = /^[a-f0-9]{32}$/.test(id) ? await store.getSession(id) : null;
    const pilot = owner ? await store.getPilot(id) : null;
    if (!pilot) fail(404, 'That pilot no longer exists.');
    return { owner, pilot };
  };
  app.get('/api/admin/pilots', needAdmin, wrap(async (req, res) => {
    const rows = [];
    for (const s of (await store.listSessions(null)).filter(x => x.status === 'confirmed')) {
      const pilot = await store.getPilot(s.id);
      if (!pilot) continue;
      const login = await ensurePilotLogin(pilot);
      rows.push({
        id: pilot.id, businessName: pilot.businessName, ownerEmail: pilot.ownerEmail, status: pilot.status, inviteCode: s.invite_code || '',
        project: pilot.project?.name || '', startDate: pilot.project?.startDate || null, endDate: pilot.project?.endDate || null,
        createdAt: pilot.createdAt, updatedAt: pilot.updatedAt, progress: pilotView(pilot).progress, login: loginView(login, baseUrl(req)),
        credits: await store.assistantCredits(pilot.id).then(c => c && { left: Math.max(0, c.left), granted: c.granted, used: c.used, requestedAt: c.requested_at || null }),
        ...(await setupOf(pilot.id)),
      });
    }
    res.json({ pilots: rows });
  }));
  app.post('/api/admin/pilots/:id/link', needAdmin, wrap(async (req, res) => {
    const { owner, pilot } = await pilotFor(req.params.id);
    res.json({ access: await issuePilotAccess(owner, pilot, baseUrl(req)) });
  }));
  /* View as owner: a quiet one-use link (no email to the owner) that the admin page opens there and then,
     so the admin sees exactly what the owner sees. Lasts two minutes; logged so every look is on record. */
  app.post('/api/admin/pilots/:id/view', needAdmin, wrap(async (req, res) => {
    const { owner, pilot } = await pilotFor(req.params.id);
    const access = await issuePilotAccess(owner, pilot, baseUrl(req), 120e3, { quiet: true });
    console.log(JSON.stringify({ event: 'admin_view_as_owner', pilot: pilot.id, at: new Date().toISOString() }));
    res.json({ url: access.url, expiresAt: access.expiresAt });
  }));
  app.post('/api/admin/pilots/:id/credits', needAdmin, wrap(async (req, res) => {
    const { pilot } = await pilotFor(req.params.id);
    const n = Number(req.body?.add ?? 100);
    if (!Number.isInteger(n) || n < 1 || n > 1000) fail(400, 'Add between 1 and 1,000 messages.');
    const c = await store.grantAssistantCredits(pilot.id, n, config.assistantCredits);
    res.json({ credits: { left: Math.max(0, c.left), granted: c.granted, used: c.used, requestedAt: null } });
  }));
  /* Module journey: send an estimate (preparing), mark modules ready, answer change requests.
     Each step also leaves a Rodo message in the owner's chat, so they hear it where they work. */
  const setupOf = async id => {
    const [profile, records] = await Promise.all([store.wsProfile(id), store.wsList(id)]);
    return { journey: journeyOf(profile), requirements: requirementSummary(records), changeRequests: changeRequests(records) };
  };
  const tellOwner = (id, content) => store.addAssistantMessage(id, { role: 'assistant', content, kind: 'setup' }).catch(e => console.error('setup message failed', e?.message));
  const day = d => new Date(`${d}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  app.post('/api/admin/pilots/:id/journey', needAdmin, wrap(async (req, res) => {
    const { pilot } = await pilotFor(req.params.id);
    const b = req.body || {};
    if (Object.keys(b).some(k => !['stage', 'estimateReadyBy', 'note'].includes(k))) fail(400, 'Send a stage, an estimate date and an optional note.');
    const before = journeyOf(await store.wsProfile(pilot.id));
    const estimate = b.estimateReadyBy || undefined;
    if (b.stage === 'preparing' && !estimate) fail(400, 'Give the estimated ready date with the estimate.');
    const j = await setJourneyStage(pilot.id, { stage: b.stage, ...(estimate && { estimateReadyBy: estimate }), ...(typeof b.note === 'string' && { note: b.note }) });
    const note = j.teamNote ? ` ${j.teamNote}` : '';
    if (j.stage === 'preparing') await tellOwner(pilot.id, `We’ve reviewed your setup. Your modules should be ready by ${day(j.estimateReadyBy)}.${note} We’ll keep you posted if that changes. In the meantime, keep talking with me about your day-to-day work.`);
    if (j.stage === 'ready') await tellOwner(pilot.id, `Good news: your modules are ready.${note} Open Setup and tap “Start using my modules”. Your three free months start then. Next we’ll bring in your full business files and check the figures together.`);
    res.json({ before: before.stage, ...(await setupOf(pilot.id)) });
  }));
  app.post('/api/admin/pilots/:id/estimate', needAdmin, wrap(async (req, res) => {
    const { pilot } = await pilotFor(req.params.id);
    const date = req.body?.estimateReadyBy;
    if (typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(date)) fail(400, 'Give the new estimated date.');
    const profile = await store.wsProfile(pilot.id), j = journeyOf(profile);
    if (j.stage !== 'preparing') fail(409, `The estimate can change only while modules are being prepared (now: ${STAGE_LABELS[j.stage]}).`);
    if (j.estimateReadyBy === date) fail(400, 'That is already the estimate.');
    await store.wsSaveProfile(pilot.id, { journey: { ...profile.journey, estimateReadyBy: date, estimateChangedAt: new Date().toISOString().slice(0, 10) } });
    await tellOwner(pilot.id, `An update on your modules: the new estimated ready date is ${day(date)} (before: ${day(j.estimateReadyBy)}).`);
    res.json(await setupOf(pilot.id));
  }));
  app.post('/api/admin/pilots/:id/change-requests/:rid', needAdmin, wrap(async (req, res) => {
    const { pilot } = await pilotFor(req.params.id);
    const b = req.body || {};
    if (Object.keys(b).some(k => !['status', 'estimate', 'credit_impact'].includes(k))) fail(400, 'Send a status, estimate and credit impact.');
    const current = await store.wsGet(pilot.id, 'change_request', String(req.params.rid).slice(0, 40));
    if (!current) fail(404, 'That change request was not found.');
    const data = validate('change_request', b, { partial: true });
    if (!Object.keys(data).length) fail(400, 'Nothing to update.');
    const rec = await store.wsUpdate(pilot.id, 'change_request', current.id, data, current.revision);
    if (data.status && data.status !== current.status) {
      const extra = [rec.estimate && `Estimate: ${rec.estimate}.`, rec.credit_impact && `Effect on your credits: ${rec.credit_impact}.`].filter(Boolean).join(' ');
      const msg = { reviewing: `We’re reviewing your request “${rec.title}”.`, accepted: `We can do “${rec.title}”. ${extra} Reply here if you want to go ahead.`, declined: `We won’t add “${rec.title}” for now. Ask me if you’d like to talk through another way to do it.`, live: `“${rec.title}” is now live in your workspace.` }[data.status];
      if (msg) await tellOwner(pilot.id, msg.trim());
      // The owner also gets it in their notification inbox and by email, with the request's reference.
      if (['accepted', 'live', 'declined'].includes(data.status)) await notifyOwner(pilot.id, { title: data.status === 'live' ? `Ready: ${rec.title}` : `Update on ${crRef(rec.id)}`, text: (msg || `Your request “${rec.title}” is now ${data.status}.`).trim(), link: (await store.wsProfile(pilot.id))?.coreOnly === true ? '#modules?requests' : '#setup', chat: false });
    }
    res.json(await setupOf(pilot.id));
  }));
  installDeliveryAdminRoutes({ app, wrap, pilotFor, needAdmin });
  app.post('/api/admin/pilots/:id/reset-password', needAdmin, wrap(async (req, res) => {
    const { pilot } = await pilotFor(req.params.id);
    await store.updatePilotLogin(pilot.id, {}, ['hash', 'passwordSetAt']);
    res.json({ ok: true });
  }));
}
