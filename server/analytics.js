/* Limited usage log and admin activity report. The browser and server share a
   closed schema: no text labels, URLs, referrer hosts, campaign values or errors. */
import * as store from './store.js';
import { sanitizeEvent, ACTION_LABELS } from '../public/shared/telemetry-schema.js';

export function cleanEvents(body) {
  const b = body && typeof body === 'object' ? body : {};
  const v = b.v;
  if (typeof v !== 'string' || !/^[a-f0-9]{32}$/.test(v)) return null;
  const list = Array.isArray(b.events) ? b.events.slice(0, 30) : [];
  const events = [];
  for (const e of list) {
    const out = sanitizeEvent(e);
    if (out) events.push(out);
  }
  return { v, d: b.d === 'd' ? 'd' : 'm', events };
}

const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
const top = (map, n) => [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, n);

export function buildReport(events, days) {
  // Apply the current policy to older rows too. Legacy text labels must never
  // reappear in reports merely because they were accepted by an older release.
  events = events.flatMap(row => {
    const safe = sanitizeEvent(row);
    return safe && typeof row.v === 'string' && /^(?:[a-f0-9]{32}|[a-z0-9]{4,16})$/.test(row.v)
      ? [{ ...safe, v: row.v, d: row.d === 'd' ? 'd' : 'm', day: /^\d{4}-\d{2}-\d{2}$/.test(row.day || '') ? row.day : 'unknown' }] : [];
  });
  const byVisit = new Map();
  for (const e of events) { if (!byVisit.has(e.v)) byVisit.set(e.v, []); byVisit.get(e.v).push(e); }
  const has = (list, f) => list.some(f);
  const visits = [...byVisit.values()];
  const count = f => visits.filter(l => has(l, f)).length;

  const step = (label, f) => ({ label, f });
  const funnel = steps => {
    let prev = null;
    return steps.map(({ label, f }, i) => {
      const n = count(f);
      const row = { label, visits: n, ofFirst: i ? pct(n, count(steps[0].f)) : 100, fromPrev: i ? (prev ? pct(n, prev) : null) : 100 };
      prev = n;
      return row;
    });
  };
  const website = funnel([
    step('Visited the home page', e => e.e === 'page_view' && e.p === 'home'),
    step('Clicked “Request free access”', e => e.e === 'click' && e.l === 'request_plan'),
    step('Opened the request page', e => e.e === 'page_view' && e.p === 'start'),
    step('Started filling in the form', e => e.e === 'form_start'),
    step('Sent a request', e => e.e === 'lead_submitted'),
  ]);
  // From the home page to a workspace, in visits that saw the home page (28 Dec 2026: Start opens the chat).
  const fromHome = f => l => has(l, e => e.e === 'page_view' && e.p === 'home') && has(l, f);
  const startSteps = [
    ['Visited the home page', e => e.e === 'page_view' && e.p === 'home'],
    ['Pressed Start', e => e.e === 'click' && e.p === 'home' && e.l === 'start_rodo'],
    ['Accepted the privacy step', e => e.e === 'privacy_accepted'],
    ['Sent a first answer', e => e.e === 'chat_message'],
    ['Workspace ready', e => e.e === 'workspace_ready'],
  ].map(([label, f]) => ({ label, visits: visits.filter(fromHome(f)).length }));
  const start = startSteps.map((r, i) => ({ ...r, ofFirst: i ? pct(r.visits, startSteps[0].visits) : 100, fromPrev: i ? (startSteps[i - 1].visits ? pct(r.visits, startSteps[i - 1].visits) : null) : 100 }));
  const startFull = count(e => e.e === 'start_full');
  const onboarding = funnel([
    step('Opened onboarding', e => e.e === 'page_view' && e.p === 'onboard'),
    step('Accepted the privacy step', e => e.e === 'privacy_accepted'),
    step('Sent a first answer', e => e.e === 'chat_message'),
    step('Sent 5 or more answers', e => e.e === 'chat_message' && e.n >= 5),
    step('Requested a plan', e => e.e === 'plan_requested'),
    step('Approved the plan', e => e.e === 'plan_confirmed'),
    step('Set up the workspace', e => e.e === 'workspace_setup'),
  ]);

  // Where people stopped in the chat: the last answer number of visits that never asked for a plan.
  const stops = new Map();
  for (const l of visits) {
    const msgs = l.filter(e => e.e === 'chat_message');
    if (!msgs.length || has(l, e => e.e === 'plan_requested')) continue;
    const last = Math.max(...msgs.map(e => e.n || 0));
    const key = last >= 8 ? '8+' : String(last);
    stops.set(key, (stops.get(key) || 0) + 1);
  }

  const pageStats = new Map();
  for (const e of events) {
    if (e.e === 'page_view') { const s = pageStats.get(e.p) || { page: e.p, views: 0, visits: new Set(), secs: [] }; s.views++; s.visits.add(e.v); pageStats.set(e.p, s); }
  }
  for (const e of events) if (e.e === 'page_leave' && pageStats.has(e.p) && e.n > 0 && e.n < 3600) pageStats.get(e.p).secs.push(e.n);
  const median = a => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
  const pages = [...pageStats.values()].map(s => ({ page: s.page, views: s.views, visits: s.visits.size, medianSeconds: median(s.secs) })).sort((a, b) => b.views - a.views);

  const clicks = new Map();
  for (const e of events) if (e.e === 'click' && e.l) { const k = `${e.p}\u0001${e.l}\u0001${e.s || ''}`; clicks.set(k, (clicks.get(k) || 0) + 1); }

  const homeVisits = visits.filter(l => has(l, e => e.e === 'page_view' && e.p === 'home'));
  const homeSeen = new Map();
  for (const l of homeVisits) for (const s of new Set(l.filter(e => e.e === 'section_view' && e.p === 'home').map(e => e.s))) homeSeen.set(s, (homeSeen.get(s) || 0) + 1);
  const scroll = [25, 50, 75, 100].map(d => ({ depth: d, visits: pct(homeVisits.filter(l => has(l, e => e.e === 'scroll' && e.p === 'home' && e.n >= d)).length, homeVisits.length) }));

  const sources = new Map();
  for (const l of visits) { const first = l.find(e => e.e === 'page_view'); if (first) sources.set(first.l || 'direct', (sources.get(first.l || 'direct') || 0) + 1); }
  const daily = new Map();
  for (const e of events) { if (!daily.has(e.day)) daily.set(e.day, new Set()); daily.get(e.day).add(e.v); }
  const errors = new Map();
  for (const e of events) if (e.e === 'js_error' || e.e === 'api_error') { const k = `${e.p}: ${e.l || e.e}`; errors.set(k, (errors.get(k) || 0) + 1); }

  return {
    days, events: events.length, visits: visits.length,
    phone: visits.filter(l => l[0]?.d === 'm').length,
    daily: [...daily.entries()].map(([day, s]) => ({ day, visits: s.size })).sort((a, b) => (a.day < b.day ? -1 : 1)),
    website, onboarding, start, startFull,
    chatStops: [...stops.entries()].sort((a, b) => (parseInt(a[0], 10) || 99) - (parseInt(b[0], 10) || 99)).map(([after, visits]) => ({ after, visits })),
    pages,
    clicks: top(clicks, 30).map(([k, n]) => { const [page, action, area] = k.split('\u0001'); return { page, action, label: ACTION_LABELS[action], area, clicks: n }; }),
    homeSections: top(homeSeen, 20).map(([section, n]) => ({ section, visits: pct(n, homeVisits.length) })),
    scroll,
    sources: top(sources, 12).map(([source, n]) => ({ source, visits: n })),
    errors: top(errors, 15).map(([what, n]) => ({ what, count: n })),
  };
}

// Website: visitors' anonymous page events.
export function installTrackingRoutes({ app, wrap, limited }) {
  app.post('/api/t', wrap(async (req, res) => {
    const data = cleanEvents(req.body);
    if (!data || !data.events.length) return res.status(204).end();
    if (await limited(req, 'track', 300, 600e3)) return res.status(204).end();
    await store.logEvents(data.v, data.d, data.events);
    res.status(204).end();
  }));
}

// Admin: the activity report built from those events.
export function installActivityRoutes({ app, wrap, needAdmin }) {
  app.get('/api/admin/activity', needAdmin, wrap(async (req, res) => {
    const days = [1, 7, 30, 90].includes(Number(req.query.days)) ? Number(req.query.days) : 7;
    res.json(buildReport(await store.listEvents(days), days));
  }));
}
