/* Closed telemetry schema and private-field rejection. In-memory only. */
import { test } from 'node:test';
import assert from 'node:assert/strict';

Object.assign(process.env, {
  AWS_LAMBDA_FUNCTION_NAME: 'baselattice-analytics-test',
  AI_MODE: 'mock', TABLE_NAME: '', WORKER_FUNCTION: '', MAIL_FROM: '',
  ADMIN_PASSWORD: 'analytics-test-admin-password', SESSION_SECRET: 'a'.repeat(40),
  PUBLIC_URL: 'http://localhost', GTM_ID: '', META_PIXEL_ID: '',
});
const { app } = await import('../server/app.js');
const { cleanEvents, buildReport } = await import('../server/analytics.js');
const store = await import('../server/store.js');
const server = app.listen(0, '127.0.0.1');
await new Promise(resolve => server.once('listening', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
test.after(() => server.close());
const visit = c => c.repeat(32);
const post = (path, body, cookie = '') => fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie, 'CloudFront-Viewer-Address': '203.0.113.9:1' }, body: JSON.stringify(body) });

test('closed schema accepts fixed identifiers, strips text, and rejects private DOM events', () => {
  const secret = 'Layla Haddad Cedar Fitouts private handover discussion';
  const out = cleanEvents({ v: visit('a'), d: 'm', events: [
    { e: 'click', p: 'home', l: 'request_plan', s: 'top', n: 3, extra: secret },
    { e: 'click', p: 'home', l: secret },
    { e: 'click', p: 'pilot', l: 'request_plan', s: secret },
    { e: 'section_view', p: 'onboard', s: secret },
    { e: 'ws_record_saved', p: 'pilot', s: 'invoice', l: secret },
    { e: 'js_error', p: 'pilot', l: secret, s: secret, n: 123 },
    { e: 'page_view', p: 'pilot', l: 'owner@example.com', url: secret },
    { e: 'owner_secret', p: 'home', l: secret },
    { e: 'page_view', p: `pilot/${secret}` },
  ] });
  assert.deepEqual(out.events, [
    { e: 'click', p: 'home', l: 'request_plan', s: 'top' },
    { e: 'ws_record_saved', p: 'pilot', s: 'invoice' },
    { e: 'js_error', p: 'pilot' },
    { e: 'page_view', p: 'pilot' },
  ]);
  assert.ok(!JSON.stringify(out).includes('Layla'));
  assert.equal(cleanEvents({ v: 'ownername', events: [] }), null, 'visit IDs must be opaque 32-character hex');
  assert.equal(cleanEvents({ v: '<script>', events: [] }), null);
});

test('error details, campaign values and arbitrary numbers cannot enter stored events', () => {
  const out = cleanEvents({ v: visit('b'), events: [
    { e: 'page_view', p: 'home', l: 'utm_private_client_name', utm_source: 'Cedar Fitouts', referrer: 'https://private.example/client' },
    { e: 'page_view', p: 'home', l: 'search' },
    { e: 'api_error', p: 'onboard', l: 'answer 503', message: 'private answer' },
    { e: 'api_error', p: 'onboard', l: 'answer Cedar Fitouts 503', s: 'Layla' },
    { e: 'form_error', p: 'start', s: 'r-email', l: 'owner@example.com' },
    { e: 'scroll', p: 'home', n: 42 },
    { e: 'scroll', p: 'home', n: 50 },
    { e: 'chat_message', p: 'onboard', n: 971501234567 },
    { e: 'chat_message', p: 'onboard', n: 2.5 },
    { e: 'chat_message', p: 'onboard', n: 5 },
    { e: ['page_view'], p: 'home' },
  ] });
  assert.deepEqual(out.events, [
    { e: 'page_view', p: 'home' }, { e: 'page_view', p: 'home', l: 'search' },
    { e: 'api_error', p: 'onboard', s: 'answer', n: 503 }, { e: 'api_error', p: 'onboard' },
    { e: 'form_error', p: 'start', s: 'r-email' }, { e: 'scroll', p: 'home', n: 50 },
    { e: 'chat_message', p: 'onboard' }, { e: 'chat_message', p: 'onboard' }, { e: 'chat_message', p: 'onboard', n: 5 },
  ]);
});

test('reports use fixed action names, preserve funnels, and never display legacy private labels', () => {
  const ev = (v, e, p, extra = {}) => ({ v, e, p, d: 'm', day: '2026-12-10', ...extra });
  const events = [
    ev(visit('a'), 'page_view', 'home', { l: 'direct' }), ev(visit('a'), 'click', 'home', { l: 'request_plan' }), ev(visit('a'), 'page_view', 'start'), ev(visit('a'), 'form_start', 'start'), ev(visit('a'), 'lead_submitted', 'start'),
    ev('legacyvisit', 'page_view', 'home', { l: 'private-customer.example' }), ev('legacyvisit', 'scroll', 'home', { n: 50 }),
    ev(visit('c'), 'page_view', 'onboard'), ev(visit('c'), 'privacy_accepted', 'onboard'), ev(visit('c'), 'chat_message', 'onboard', { n: 1 }), ev(visit('c'), 'chat_message', 'onboard', { n: 2 }),
    ev('legacyvisit', 'click', 'pilot', { l: 'Private customer and invoice detail', s: 'Private owner name' }),
    ev('legacyvisit', 'js_error', 'pilot', { l: 'Private customer and invoice detail' }),
  ];
  const r = buildReport(events, 7);
  assert.equal(r.visits, 3);
  assert.deepEqual(r.website.map(x => x.visits), [2, 1, 1, 1, 1]);
  assert.equal(r.website[1].fromPrev, 50);
  assert.deepEqual(r.chatStops, [{ after: '2', visits: 1 }]);
  assert.equal(r.scroll.find(s => s.depth === 50).visits, 50);
  assert.equal(r.clicks[0].label, 'Request free access');
  assert.ok(!JSON.stringify(r).includes('Private'));
  assert.ok(!JSON.stringify(r).includes('private-customer'));
});

test('32-character visit IDs survive storage and the admin report; unsafe payload fields do not', async () => {
  const secret = 'Layla Cedar Fitouts disputed invoice';
  const sent = await post('/api/t', { v: visit('d'), d: 'd', events: [
    { e: 'page_view', p: 'home', l: 'direct' },
    { e: 'click', p: 'home', l: 'view_sample', s: 'top', business: secret },
    { e: 'click', p: 'pilot', l: secret },
    { e: 'js_error', p: 'pilot', l: secret },
  ] });
  assert.equal(sent.status, 204);
  const rows = (await store.listEvents(1)).filter(e => e.v === visit('d'));
  assert.equal(rows.length, 3);
  assert.ok(!JSON.stringify(rows).includes(secret));
  assert.equal((await fetch(base + '/api/admin/activity')).status, 401);
  const login = await post('/api/admin/login', { password: 'analytics-test-admin-password' });
  const cookie = login.headers.getSetCookie().map(c => c.split(';')[0]).join('; ');
  const r = await (await fetch(base + '/api/admin/activity?days=1', { headers: { Cookie: cookie } })).json();
  assert.equal(r.days, 1);
  assert.ok(r.visits >= 1);
  assert.ok(r.pages.some(p => p.page === 'home' && p.views >= 1));
  assert.ok(r.clicks.some(c => c.action === 'view_sample' && c.label === 'See a sample plan'));
  assert.ok(!JSON.stringify(r).includes(secret));
});
