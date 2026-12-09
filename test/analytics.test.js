/* Usage log: cleaning incoming events, storing them and the admin activity report. In-memory, no AI. */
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
const server = app.listen(0);
const base = `http://127.0.0.1:${server.address().port}`;
test.after(() => server.close());

const post = (path, body, cookie = '') => fetch(base + path, { method: 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie, 'CloudFront-Viewer-Address': '203.0.113.9:1' }, body: JSON.stringify(body) });

test('cleanEvents keeps only safe fields and drops anything that looks personal', () => {
  const out = cleanEvents({ v: 'abc123', d: 'm', events: [
    { e: 'click', p: 'home', l: 'Request free access', s: 'top', n: 3, extra: 'dropped' },
    { e: 'click', p: 'home', l: 'mail me at owner@example.com' },
    { e: 'click', p: 'home', l: 'Call 0501234567' },
    { e: 'BAD EVENT', p: 'home' },
    { e: 'page_view', p: 'not-a-page' },
  ] });
  assert.equal(out.events.length, 3);
  assert.deepEqual(out.events[0], { e: 'click', p: 'home', l: 'Request free access', s: 'top', n: 3 });
  assert.equal(out.events[1].l, undefined, 'email-like label removed');
  assert.equal(out.events[2].l, undefined, 'long number removed');
  assert.equal(cleanEvents({ v: '<script>', events: [] }), null);
});

test('report builds funnels and chat drop-off', () => {
  const ev = (v, e, p, extra = {}) => ({ v, e, p, d: 'm', day: '2026-12-09', ...extra });
  const events = [
    ev('a', 'page_view', 'home', { l: 'direct' }), ev('a', 'click', 'home', { l: 'Request free access' }), ev('a', 'page_view', 'start'), ev('a', 'form_start', 'start'), ev('a', 'lead_submitted', 'start'),
    ev('b', 'page_view', 'home', { l: 'google.com' }), ev('b', 'scroll', 'home', { n: 50 }),
    ev('c', 'page_view', 'onboard'), ev('c', 'privacy_accepted', 'onboard'), ev('c', 'chat_message', 'onboard', { n: 1 }), ev('c', 'chat_message', 'onboard', { n: 2 }),
  ];
  const r = buildReport(events, 7);
  assert.equal(r.visits, 3);
  assert.deepEqual(r.website.map(x => x.visits), [2, 1, 1, 1, 1]);
  assert.equal(r.website[1].fromPrev, 50);
  assert.deepEqual(r.chatStops, [{ after: '2', visits: 1 }]);
  assert.equal(r.scroll.find(s => s.depth === 50).visits, 50);
  assert.ok(r.sources.some(s => s.source === 'google.com'));
});

test('events are stored and only admins can read the report', async () => {
  const sent = await post('/api/t', { v: 'visit01', d: 'd', events: [{ e: 'page_view', p: 'home', l: 'direct' }, { e: 'click', p: 'home', l: 'See a sample plan', s: 'top' }] });
  assert.equal(sent.status, 204);
  assert.equal((await fetch(base + '/api/admin/activity')).status, 401);
  const login = await post('/api/admin/login', { password: 'analytics-test-admin-password' });
  const cookie = login.headers.getSetCookie().map(c => c.split(';')[0]).join('; ');
  const r = await (await fetch(base + '/api/admin/activity?days=1', { headers: { Cookie: cookie } })).json();
  assert.equal(r.days, 1);
  assert.ok(r.visits >= 1);
  assert.ok(r.clicks.some(c => c.label === 'See a sample plan'));
});
