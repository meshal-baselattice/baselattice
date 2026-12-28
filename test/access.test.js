/* Who can start with Rodo without a code (server/access.js): test or production, 10 places, then early access. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adminLogin } from './admin-login.js';

Object.assign(process.env, {
  AI_MODE: 'mock', TABLE_NAME: '', WORKER_FUNCTION: '', MAIL_FROM: '', MAIL_ADMIN_TO: '', ANTHROPIC_ADMIN_KEY: '',
  ADMIN_PASSWORD: 'access-test-admin-password', SESSION_SECRET: 's'.repeat(40), PUBLIC_URL: 'http://localhost', GTM_ID: '', META_PIXEL_ID: '',
});
const { app } = await import('../server/app.js');
const store = await import('../server/store.js');
const { accessNow } = await import('../server/access.js');
const server = app.listen(0, '127.0.0.1');
await new Promise(resolve => server.once('listening', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
test.after(() => server.close());

let n = 0;
function client() {
  const jar = {}, ip = `198.51.100.${++n}`;
  return async (path, body) => {
    const r = await fetch(base + path, { method: body === undefined ? 'GET' : 'POST', headers: { 'Content-Type': 'application/json', 'CloudFront-Viewer-Address': `${ip}:1`, Cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ') }, body: body === undefined ? undefined : JSON.stringify(body) });
    for (const c of r.headers.getSetCookie()) { const f = c.split(';')[0], i = f.indexOf('='); jar[f.slice(0, i)] = f.slice(i + 1); }
    return { status: r.status, body: await r.json().catch(() => null) };
  };
}
const ago = ms => new Date(Date.now() - ms).toISOString();
await store.setSetting('access', { mode: 'prod', max: 10, since: ago(30 * 864e5) });
const make = async (set, code = null) => { const s = await store.createSession(store.randomToken(), code, 'Shop'); await store.updateSession(s.id, set); return s; };

test('ten clients in: the next visitor joins early access; codes and people already started still work', async () => {
  const going = client();
  assert.equal((await going('/api/session/start', {})).body.ok, true);
  assert.equal((await accessNow()).used, 0, 'opening the page takes no place');
  await going('/api/session/consent', { agree: true });
  assert.equal((await accessNow()).used, 1);
  for (let i = 0; i < 8; i++) await make({ status: 'confirmed' });
  assert.equal((await client()('/api/session/start')).body.open, true, 'nine taken, one left');
  await make({ status: 'confirmed' });

  const late = client();
  const seen = (await late('/api/session/start')).body;
  assert.equal(seen.open, false);
  assert.equal(seen.reason, 'places');
  const r = (await late('/api/session/start', {})).body;
  assert.equal(r.full, true);
  assert.match(r.title, r.reason === 'day' ? /places are taken/ : /high traffic/);
  assert.equal(r.steps.length, 3);
  assert.equal((await late('/api/session')).status, 401, 'no conversation was made');
  assert.equal((await late('/api/session/start/lead', { name: 'Omar', email: 'omar@example.com', consent: true })).body.ok, true);

  assert.equal((await going('/api/session/start', {})).body.resumed, true);
  const inv = await store.createInvite({ label: 'Omar Trading', max_sessions: 1, budget_usd: null, expires_at: null });
  assert.equal((await client()('/api/invite/redeem', { code: inv.code })).body.ok, true);
});

test('left the page, test businesses and the team’s earlier trials take no place', async () => {
  const before = await accessNow();
  const trial = await make({ status: 'confirmed' });
  assert.equal((await accessNow()).used, before.used + 1);
  await store.setSetting('client_admin', { [trial.id]: { challenge: true } });
  const inv = await store.createInvite({ label: 'TEST – Practice', max_sessions: 1, budget_usd: null, expires_at: null });
  await make({ status: 'confirmed' }, inv.code);
  await make({ created_at: ago(3600e3) });
  await make({ status: 'confirmed', created_at: ago(60 * 864e5) });
  assert.equal((await accessNow()).used, before.used);
  await make({ status: 'interview', turns: 2, created_at: ago(3600e3) });
  assert.equal((await accessNow()).going, before.going + 1, 'an interview under way holds a place');
});

test('one new client a day: the next one comes tomorrow, codes still work, and stopping halfway frees the day', async () => {
  const was = await store.getSetting('access');
  await store.setSetting('access', { mode: 'prod', max: 500, per_day: 1, since: new Date().toISOString() });
  try {
    const first = client();
    assert.equal((await first('/api/session/start', {})).body.ok, true);
    assert.equal((await accessNow()).day_full, false, 'opening the page is not a client yet');
    await first('/api/session/consent', { agree: true });
    const r = (await client()('/api/session/start', {})).body;
    assert.equal(r.reason, 'day');
    assert.match(r.message, /tomorrow/);
    const inv = await store.createInvite({ label: 'Invited Shop', max_sessions: 1, budget_usd: null, expires_at: null });
    assert.equal((await client()('/api/invite/redeem', { code: inv.code })).body.ok, true);
    assert.equal((await first('/api/session/start', {})).body.resumed, true);
    const soon = Date.now();
    if (new Date(soon + 3 * 3600e3).getUTCDate() === new Date(soon).getUTCDate()) assert.equal((await accessNow(soon + 3 * 3600e3)).day_full, false, 'two quiet hours give the place back');
    assert.equal((await accessNow(soon + 864e5)).day_full, false, 'a new day opens again');
  } finally { await store.setSetting('access', was); }
});

test('the admin turns production off and on, and sets the places and the daily AI per client', async () => {
  assert.equal((await client()('/api/admin/access')).status, 401);
  const a = client();
  await adminLogin(a);
  assert.equal((await a('/api/admin/access', { mode: 'on' })).status, 400);
  assert.equal((await a('/api/admin/access', { max: 0 })).status, 400);
  assert.equal((await a('/api/admin/access', { client_daily_usd: null })).status, 400);
  assert.equal((await a('/api/admin/access', { per_day: -1 })).status, 400);
  const since = (await a('/api/admin/access')).body.since;
  let v = (await a('/api/admin/access', { max: 50, per_day: 0, client_daily_usd: 1.5 })).body;
  assert.equal(v.open, true);
  assert.equal(v.usage.client_daily_usd, 1.5);
  assert.equal((await client()('/api/session/start', {})).body.ok, true);
  v = (await a('/api/admin/access', { mode: 'test' })).body;
  assert.equal(v.open, false);
  const r = (await client()('/api/session/start', {})).body;
  assert.equal(r.reason, 'test');
  v = (await a('/api/admin/access', { mode: 'prod' })).body;
  assert.equal(v.open, true);
  assert.equal(v.since, since, 'switching never restarts the count');
  assert.equal(v.max, 50);
});
