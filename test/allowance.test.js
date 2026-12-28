/* All the AI one client may use (ai.js: aiAllowance): at the limit every AI feature stops, the owner is asked to
   contact us, their records keep working, and the admin can add more. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adminLogin } from './admin-login.js';

Object.assign(process.env, {
  AI_MODE: 'mock', TABLE_NAME: '', WORKER_FUNCTION: '', MAIL_FROM: '', MAIL_ADMIN_TO: '', ANTHROPIC_ADMIN_KEY: '',
  ADMIN_PASSWORD: 'allowance-test-admin-password', SESSION_SECRET: 's'.repeat(40), PUBLIC_URL: 'http://localhost', GTM_ID: '', META_PIXEL_ID: '',
});
const { app } = await import('../server/app.js');
const store = await import('../server/store.js');
const { aiAllowance, assistantCall } = await import('../server/ai.js');
await store.setSetting('access', { mode: 'prod', max: 100, since: '2026-01-01T00:00:00.000Z' });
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
const ok = r => { assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body; };

test('US$10 per client: BaseLattice stops, records go on, contact us reaches the team, and the admin adds more', async () => {
  const owner = client(), email = 'noor@example.com';
  await owner('/api/session/start', {});
  await owner('/api/session/consent', { agree: true });
  for (let i = 0; i < 5; i++) await owner('/api/session/answer', { text: `We sell lamps to hotels in Dubai, answer ${i + 1}.` });
  const { devCode } = (await owner('/api/session/details', { name: 'Noor Ali', email })).body;
  await owner('/api/session/details/verify', { email, code: devCode });
  await owner('/api/session/generate', {});
  let s;
  for (let i = 0; i < 100; i++) { s = (await owner('/api/session')).body; if (!['generating', 'framework'].includes(s.status)) break; await new Promise(r => setTimeout(r, 50)); }
  const link = ok(await owner('/api/session/pilot-link', {})), p = client();
  ok(await p('/api/pilot/access/redeem', { token: new URL(link.access.url).searchParams.get('token') }));

  // The interview and the workspace count together.
  await store.updateSession(s.id, { spent_usd: 2, rodo_usd: 7.99 });
  let c = ok(await p('/api/assistant')).credits;
  assert.deepEqual(c.ai, { pct: 99, out: false }, 'the page reads a share, never dollars');
  assert.ok(c.left > 0);
  await store.updateSession(s.id, { rodo_usd: 8 });
  c = ok(await p('/api/assistant')).credits;
  assert.deepEqual(c.ai, { pct: 100, out: true });
  assert.equal(c.left, 0, 'pages and the iPhone app close the chat');

  const before = await store.assistantCredits(s.id);
  const r = await p('/api/assistant', { text: 'What is late?', operationId: 'allowance-0001' });
  assert.equal(r.status, 402, JSON.stringify(r.body));
  assert.match(r.body.error, /Contact us at hello@baselattice\.com/);
  assert.equal((await store.assistantCredits(s.id)).left, before.left, 'no message is taken');
  await assert.rejects(assistantCall({ pilotId: s.id, system: 'x', schema: {}, messages: [], mock: () => ({}) }), e => e.code === 'client_total', 'every AI call for this client stops');
  ok(await p('/api/ws/r/task', { title: 'Call the hotel' }));

  assert.ok(ok(await p('/api/assistant/credits/request', {})).credits.requestedAt);
  const a = client();
  await adminLogin(a);
  let d = ok(await a(`/api/admin/clients/${s.id}`));
  assert.equal(d.allowance.out, true);
  assert.ok(d.credits.requested_at);
  assert.equal((await a(`/api/admin/clients/${s.id}/allowance`, { add_usd: -5 })).status, 400);
  assert.equal((await p(`/api/admin/clients/${s.id}/allowance`, { add_usd: 10 })).status, 401);
  assert.equal(ok(await a(`/api/admin/clients/${s.id}/allowance`, { add_usd: 10 })).allowance.total, 20);
  d = ok(await a(`/api/admin/clients/${s.id}`));
  assert.equal(d.credits.requested_at, null);
  c = ok(await p('/api/assistant')).credits;
  assert.deepEqual(c.ai, { pct: 50, out: false });
  assert.equal((await p('/api/assistant', { text: 'What is late?', operationId: 'allowance-0002' })).status, 200, 'BaseLattice answers again');

  assert.equal((await a('/api/admin/access', { client_total_usd: -1 })).status, 400);
  assert.equal(ok(await a('/api/admin/access', { client_total_usd: 0 })).usage.client_total_usd, 0);
  assert.equal(await aiAllowance(s.id), null, '0 = no limit');
  ok(await a('/api/admin/access', { client_total_usd: 10 }));
  await store.updateSession(s.id, { created_at: '2025-12-01T00:00:00.000Z' });
  assert.equal(await aiAllowance(s.id), null, 'clients from before the opening are not held to it');
});
