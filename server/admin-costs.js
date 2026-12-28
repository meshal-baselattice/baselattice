/* ADMIN module: the cost dashboard, the first page after sign-in (requirements ADM-2, ADM-5, ADM-6.2).
   Cost comes from "sources". Each source is a row in the setting 'cost_sources', so a new service is
   added from the admin page without a code change:
   - Anthropic is automatic: Anthropic's own bill when the admin key is set (npm run setup:admin-key),
     otherwise the cost this app logged for every AI call.
   - Every other source (Google APIs, AWS, and any added later) is filled in by the admin from the
     provider's bill, as dated amounts in the setting 'cost_entries'.
   A source marked "AI" counts towards AI cost; every source counts towards total cost.
   The onboarding cap: today's onboarding chat cost against limits.onboardingDailyUsd (default US$5). */
import * as store from './store.js';
import { effectiveLimits, interviewReserve } from './ai.js';
import { wrap } from './http.js';

export const ONBOARDING_CAP_DEFAULT_USD = 5;
const DEFAULT_SOURCES = [
  { key: 'anthropic', name: 'Anthropic', ai: true, auto: true, note: 'Claude: onboarding chat, plans, BaseLattice in workspaces.' },
  { key: 'google', name: 'Google APIs', ai: false, auto: false, note: 'Text-to-Speech for BaseLattice’s voice. Copy the amount from Google Cloud Billing.' },
  { key: 'aws', name: 'AWS', ai: false, auto: false, note: 'Hosting, database, email. Copy the amount from AWS Billing.' },
];
const MAX_ENTRIES = 3000, MAX_SOURCES = 30, MAX_DAYS = 800;
const isDay = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s) && new Date(`${s}T00:00:00Z`).toISOString().startsWith(s);
const today = () => new Date().toISOString().slice(0, 10);
const nextDay = d => new Date(Date.parse(`${d}T00:00:00Z`) + 864e5).toISOString().slice(0, 10);
const text = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const round = n => Math.round(n * 1e6) / 1e6;

export const costSources = async () => {
  const saved = await store.getSetting('cost_sources', null);
  return Array.isArray(saved) && saved.length ? saved : DEFAULT_SOURCES;
};
const costEntries = async () => { const e = await store.getSetting('cost_entries', []); return Array.isArray(e) ? e : []; };

function months(from, to) {
  const out = [];
  for (let m = from.slice(0, 7); m <= to.slice(0, 7);) {
    out.push(m);
    const [y, mo] = m.split('-').map(Number);
    m = mo === 12 ? `${y + 1}-01` : `${y}-${String(mo + 1).padStart(2, '0')}`;
  }
  return out;
}
/* What this app logged for AI calls between two days (inclusive). */
async function loggedAi(from, to) {
  const lists = await Promise.all(months(from, to).map(m => store.callsInMonth(m)));
  let usd = 0, calls = 0;
  for (const c of lists.flat()) {
    if (c.mock || !c.cost_usd) continue;
    const d = String(c.created_at).slice(0, 10);
    if (d >= from && d <= to) { usd += c.cost_usd; calls++; }
  }
  return { usd, calls };
}

/* Today's onboarding chat cost. Onboarding calls carry onboarding: 1 (conversations begun from Start have
   no invite code); older ones only their invite code. Rodo's workspace calls carry neither. */
export async function onboardingToday() {
  const day = today();
  const calls = await store.callsThisMonth();
  const usd = calls.filter(c => !c.mock && (c.onboarding || c.invite_code) && String(c.created_at).startsWith(day)).reduce((a, c) => a + (c.cost_usd || 0), 0);
  const L = await effectiveLimits();
  const cap = Number.isFinite(Number(L.onboardingDailyUsd)) && L.onboardingDailyUsd !== '' && L.onboardingDailyUsd != null ? Number(L.onboardingDailyUsd) : ONBOARDING_CAP_DEFAULT_USD;
  return { day, usd: round(usd), cap, reached: usd >= cap, stopsChats: !!Number(L.onboardingCapStopsChats) };
}

/* Case 02, row 17: each AI cap as it stands right now, and how many AI calls it refused today (UTC), so the admin
   sees which cap is stopping chats. A cap counts as full when today's spend has reached it, or it refused a call in
   the last 15 minutes (a call is refused when its worst case would go over, so a cap can stop chats a little early). */
const RECENT_MS = 15 * 60e3;
export async function capsNow() {
  const [L, sp, ob, refusals, wsToday] = await Promise.all([effectiveLimits(), store.spend(), onboardingToday(), store.refusalsToday(), store.workspacesSpendToday()]);
  const R = refusals || {};
  const recent = code => !!R[`${code}_at`] && Date.now() - Date.parse(R[`${code}_at`]) < RECENT_MS;
  const num = v => (Number.isFinite(Number(v)) && v !== '' && v != null ? Number(v) : null);
  const reserve = round(interviewReserve(L)), daily = num(L.dailyUsd) ?? 0, monthly = num(L.monthlyUsd) ?? 0;
  const cap = (key, extra) => ({ key, refused: Number(R[key]) || 0, refused_at: R[`${key}_at`] || null, ...extra });
  const dayUsd = round(sp.today.usd), monthUsd = round(sp.month.usd);
  const caps = [
    cap('daily', { usd: dayUsd, cap: daily, reserve, full: dayUsd >= daily || recent('daily'), reserved: dayUsd < daily && dayUsd >= daily - reserve }),
    cap('monthly', { usd: monthUsd, cap: monthly, reserve, full: monthUsd >= monthly || recent('monthly'), reserved: monthUsd < monthly && monthUsd >= monthly - reserve }),
    cap('onboarding_day', { usd: ob.usd, cap: ob.cap, stops_chats: ob.stopsChats, full: ob.reached || recent('onboarding_day') }),
  ];
  const wsCap = num(L.workspaceDailyUsd);
  if (wsCap != null) {
    const full = wsToday.filter(w => w.usd >= wsCap * 0.9).sort((a, b) => b.usd - a.usd).slice(0, 10);
    const named = await Promise.all(full.map(async w => ({ id: w.id, usd: round(w.usd), name: (await store.getPilot(w.id).catch(() => null))?.businessName || '', full: w.usd >= wsCap })));
    caps.push(cap('workspace', { cap: wsCap, workspaces: named, full: named.some(w => w.full) || recent('workspace') }));
  }
  caps.push(cap('onboarding', { full: recent('onboarding') }));
  return { day: today(), caps, last_code: R.last_code || null, last_at: R.last_at || null };
}

export async function costReport({ from, to, anthropicCost, fresh = false }) {
  const [sources, entries] = await Promise.all([costSources(), costEntries()]);
  const inRange = entries.filter(e => e.date >= from && e.date <= to);
  const rows = [];
  for (const s of sources) {
    const mine = inRange.filter(e => e.source === s.key);
    const manual = mine.reduce((a, e) => a + e.usd, 0);
    if (s.key === 'anthropic' && s.auto) {
      const logged = await loggedAi(from, to);
      // Anthropic's API takes an end that is not in the future.
      const end = nextDay(to) > today() ? null : `${nextDay(to)}T00:00:00Z`;
      const bill = anthropicCost ? await anthropicCost(`${from}T00:00:00Z`, end, fresh) : { configured: false };
      const billed = bill.configured && !bill.error ? bill.total_usd : null;
      rows.push({ ...s, usd: round((billed ?? logged.usd) + manual), method: billed != null ? 'bill' : 'log', logged_usd: round(logged.usd), logged_calls: logged.calls,
        bill: { configured: !!bill.configured, error: bill.error || null, usd: billed, refreshed_at: bill.refreshed_at || null }, entries: mine.length });
    } else rows.push({ ...s, usd: round(manual), method: 'manual', entries: mine.length, last_entry: entries.filter(e => e.source === s.key).map(e => e.date).sort().at(-1) || null });
  }
  return {
    from, to, sources: rows,
    ai_usd: round(rows.filter(r => r.ai).reduce((a, r) => a + r.usd, 0)),
    total_usd: round(rows.reduce((a, r) => a + r.usd, 0)),
    entries: inRange.sort((a, b) => (a.date < b.date ? 1 : -1)),
    onboarding: await onboardingToday(),
    limits: await capsNow(),
  };
}

export function installCostRoutes({ app, needAdmin, anthropicCost }) {
  app.get('/api/admin/costs', needAdmin, wrap(async (req, res) => {
    const to = isDay(req.query.to) ? req.query.to : today();
    const from = isDay(req.query.from) ? req.query.from : `${to.slice(0, 7)}-01`;
    if (from > to) return res.status(400).json({ error: 'The start date is after the end date.' });
    if ((Date.parse(to) - Date.parse(from)) / 864e5 > MAX_DAYS) return res.status(400).json({ error: 'Choose a period of two years or less.' });
    res.json(await costReport({ from, to, anthropicCost, fresh: req.query.fresh === '1' }));
  }));

  // An amount from a provider's bill: { source, date, usd, note }.
  app.post('/api/admin/costs/entries', needAdmin, wrap(async (req, res) => {
    const b = req.body || {}, sources = await costSources();
    const src = sources.find(s => s.key === b.source);
    if (!src) return res.status(400).json({ error: 'Choose where the cost comes from.' });
    if (src.auto) return res.status(400).json({ error: `${src.name} is added up automatically.` });
    if (!isDay(b.date) || b.date > today()) return res.status(400).json({ error: 'Give the date of the bill (not in the future).' });
    const usd = Number(b.usd);
    if (!Number.isFinite(usd) || usd < 0 || usd > 1e6) return res.status(400).json({ error: 'Give the amount in US dollars.' });
    const list = await costEntries();
    if (list.length >= MAX_ENTRIES) return res.status(409).json({ error: 'Too many cost entries are stored. Remove old ones first.' });
    const entry = { id: store.randomToken(8), source: src.key, date: b.date, usd: round(usd), note: text(b.note, 160), at: new Date().toISOString() };
    await store.setSetting('cost_entries', [...list, entry]);
    res.json({ entry });
  }));
  app.delete('/api/admin/costs/entries/:id', needAdmin, wrap(async (req, res) => {
    const list = await costEntries(), id = String(req.params.id);
    if (!list.some(e => e.id === id)) return res.status(404).json({ error: 'That entry was already removed.' });
    await store.setSetting('cost_entries', list.filter(e => e.id !== id));
    res.json({ ok: true });
  }));

  // Add a source ({ name, ai, note }) or change one (with key). Anthropic stays automatic.
  app.post('/api/admin/costs/sources', needAdmin, wrap(async (req, res) => {
    const b = req.body || {}, sources = [...await costSources()];
    const name = text(b.name, 40), note = text(b.note, 200);
    if (b.key) {
      const i = sources.findIndex(s => s.key === b.key);
      if (i < 0) return res.status(404).json({ error: 'That source was not found.' });
      sources[i] = { ...sources[i], ...(name && { name }), ...(typeof b.ai === 'boolean' && { ai: b.ai }), ...(b.note !== undefined && { note }) };
    } else {
      if (!name) return res.status(400).json({ error: 'Give the service a name, for example “OpenAI” or “Twilio”.' });
      if (sources.length >= MAX_SOURCES) return res.status(409).json({ error: 'Too many sources.' });
      let key = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24) || 'source';
      if (sources.some(s => s.key === key)) key = `${key}-${store.randomToken(3).toLowerCase().replace(/[^a-z0-9]/g, '')}`;
      sources.push({ key, name, ai: b.ai === true, auto: false, note });
    }
    await store.setSetting('cost_sources', sources);
    res.json({ sources });
  }));
}
