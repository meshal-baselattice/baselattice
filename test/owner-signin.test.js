/* Signing in before the workspace exists: while the plan is written the owner sets an email and
   password, gets a plan-ready email, and signs back in with them; after confirming, the same
   email and password open the workspace. Also the short reads Rodo picks while the owner waits.
   Run: npm test */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adminLogin } from './admin-login.js';

Object.assign(process.env, {
  AI_MODE: 'mock', TABLE_NAME: '', WORKER_FUNCTION: '', MAIL_FROM: '', GTM_ID: '', META_PIXEL_ID: '',
  ADMIN_PASSWORD: 'owner-signin-admin-pass', SESSION_SECRET: 'o'.repeat(40), PUBLIC_URL: 'http://localhost',
});
const { app } = await import('../server/app.js');
// A workspace made before 21 Dec 2026 (plan review, setup form, requirements interview); open-workspace.test.js covers the new way.
(await import('../server/open-workspace.js')).straight.on = false;
const { renderPlanReady } = await import('../server/mail.js');
const server = app.listen(0, '127.0.0.1');
await new Promise(resolve => server.once('listening', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
test.after(() => server.close());

function client() {
  const jar = {};
  const call = async (path, body) => {
    const r = await fetch(base + path, { method: body === undefined ? 'GET' : 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/json', Cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ') }, body: body === undefined ? undefined : JSON.stringify(body) });
    for (const c of r.headers.getSetCookie()) { const [kv] = c.split(';'); const i = kv.indexOf('='); const v = kv.slice(i + 1); if (v) jar[kv.slice(0, i)] = v; else delete jar[kv.slice(0, i)]; }
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  call.jar = jar;
  return call;
}
const sleep = ms => new Promise(r => setTimeout(r, ms));

test('owner sets a sign-in while the plan is written, then signs back in with it', async () => {
  const admin = client(), owner = client();
  await adminLogin(admin);
  const inv = (await admin('/api/admin/invites', { label: 'Lina Florals', max_sessions: 1 })).body;
  await owner('/api/invite/redeem', { code: inv.code });
  await owner('/api/session/consent', { agree: true });
  for (let i = 0; i < 5; i++) await owner('/api/session/answer', { text: `We arrange flowers for events, answer ${i + 1}.` });

  let s = (await owner('/api/session')).body;
  assert.deepEqual(s.login, { email: null, emailLocked: false, hasPassword: false, verified: false, name: null, phone: null });
  assert.equal((await owner('/api/session/login-setup', { email: 'lina@example.com', password: 'short' })).status, 400);
  assert.equal((await owner('/api/session/login-setup', { email: 'not-an-email', password: 'roses in the morning' })).status, 400);

  s = (await owner('/api/session/generate', {})).body;
  assert.equal(s.status, 'generating');
  // Rodo's reads for the wait: made once per draft, then kept.
  const reads = (await owner('/api/session/wait-reads')).body.reads;
  assert.equal(reads.length, 3);
  assert.deepEqual(reads.map(r => r.kind), ['idea', 'pattern', 'watch']);
  assert.deepEqual((await owner('/api/session/wait-reads')).body.reads, reads);

  const set = (await owner('/api/session/login-setup', { email: 'Lina@Example.com', password: 'roses in the morning' })).body;
  assert.deepEqual(set.login, { email: 'lina@example.com', emailLocked: true, hasPassword: true, verified: false, name: null, phone: null });
  for (let i = 0; i < 50 && (await owner('/api/session')).body.status === 'generating'; i++) await sleep(50);
  s = (await owner('/api/session')).body;
  assert.equal(s.status, 'framework');

  // Another browser: no session until signing in.
  const back = client();
  assert.equal((await back('/api/session')).status, 401);
  assert.equal((await back('/api/session/login', { email: 'lina@example.com', password: 'wrong password!!' })).status, 401);
  assert.equal((await back('/api/session/login', { email: 'lina@example.com', password: 'roses in the morning', signin: 'f'.repeat(32) })).status, 401, 'another onboarding');
  const ok = await back('/api/session/login', { email: 'LINA@example.com', password: 'roses in the morning', signin: s.id });
  assert.deepEqual(ok.body, { ok: true });
  const again = (await back('/api/session')).body;
  assert.equal(again.id, s.id);
  assert.equal(again.resumeUrl, null, 'no private link to show without the planning cookie');
  // Without the email's link the email is looked up.
  assert.equal((await client()('/api/session/login', { email: 'lina@example.com', password: 'roses in the morning' })).status, 200);
  // A forged sign-in cookie is refused.
  const forged = client(); forged.jar.bl_o = `${s.id}.${Date.now() + 1e6}.${'A'.repeat(43)}`;
  assert.equal((await forged('/api/session')).status, 401);

  // The email cannot be taken for a second business's sign-in.
  const owner2 = client();
  const inv2 = (await admin('/api/admin/invites', { label: 'Other', max_sessions: 1 })).body;
  await owner2('/api/invite/redeem', { code: inv2.code });
  await owner2('/api/session/consent', { agree: true });

  // Confirming opens the workspace; the same email and password then sign in there.
  await back('/api/session/review', { version: again.framework.version, checks: Object.fromEntries(again.framework.data.assumptions.map((_, i) => [i, 'right'])) });
  assert.equal((await back('/api/session/confirm', {})).body.status, 'confirmed');
  const ws = (await client()('/api/session/login', { email: 'lina@example.com', password: 'roses in the morning', signin: s.id })).body;
  assert.equal(ws.workspace, true, JSON.stringify(ws));
  assert.ok(ws.slug);
  const pilot = client();
  assert.equal((await pilot('/api/pilot/login', { email: 'lina@example.com', password: 'roses in the morning', slug: ws.slug })).status, 200);
  assert.equal((await owner2('/api/session/login-setup', { email: 'lina@example.com', password: 'tulips at noon!!' })).status, 409);
});

test('plan-ready email links back to sign-in', () => {
  const m = renderPlanReady({ name: 'lina ahmed', business: 'Lina Florals', link: 'https://example.com/onboard?signin=abc', site: 'https://example.com' });
  assert.equal(m.subject, 'Your BaseLattice plan is ready');
  assert.match(m.text, /^Hi Lina,/);
  assert.match(m.text, /https:\/\/example\.com\/onboard\?signin=abc/);
  assert.match(m.html, /Review my plan/);
});
