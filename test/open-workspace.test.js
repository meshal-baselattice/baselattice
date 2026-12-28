/* Interview done → workspace (the owner's strict rule, 21 Dec 2026): when Rodo has written the plan, the
   workspace opens by itself with no review, setup form or second interview; only Team and Tasks are built in,
   and Rodo's modules from the interview are already on. Mock AI, in-memory store. Run: npm test */
import { test } from 'node:test';
import assert from 'node:assert/strict';

Object.assign(process.env, {
  AI_MODE: 'mock', TABLE_NAME: '', WORKER_FUNCTION: '', MAIL_FROM: '', GTM_ID: '', META_PIXEL_ID: '',
  ADMIN_PASSWORD: 'open-test-admin-pass', SESSION_SECRET: 'o'.repeat(40), PUBLIC_URL: 'http://localhost',
});
const { app } = await import('../server/app.js');
const store = await import('../server/store.js');
const server = app.listen(0, '127.0.0.1');
await new Promise(resolve => server.once('listening', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
test.after(() => server.close());

let n = 0;
function client() {
  const jar = {}, ip = `198.51.100.${++n}`;
  const call = async (path, body) => {
    const r = await fetch(base + path, { method: body === undefined ? 'GET' : 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/json', 'CloudFront-Viewer-Address': `${ip}:1`, Cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ') }, body: body === undefined ? undefined : JSON.stringify(body) });
    for (const c of r.headers.getSetCookie()) { const [kv] = c.split(';'); const i = kv.indexOf('='); const v = kv.slice(i + 1); if (v) jar[kv.slice(0, i)] = v; else delete jar[kv.slice(0, i)]; }
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  return call;
}
const ok = r => { assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body; };

/* Start → interview → email → plan. Returns the owner's onboarding client and the session as it ends. */
async function interviewed(email) {
  const owner = client();
  await owner('/api/session/start', {});
  await owner('/api/session/consent', { agree: true });
  for (let i = 0; i < 5; i++) await owner('/api/session/answer', { text: `We run a bakery that supplies cafes in AED, answer ${i + 1}.` });
  const { devCode } = (await owner('/api/session/details', { name: 'Huda Saleh', email })).body;
  await owner('/api/session/details/verify', { email, code: devCode });
  await owner('/api/session/generate', {});
  let s;
  // The plan is written ("framework" for a moment), then the workspace opens ("confirmed").
  for (let i = 0; i < 100; i++) { s = (await owner('/api/session')).body; if (!['generating', 'framework'].includes(s.status)) break; await new Promise(r => setTimeout(r, 50)); }
  return { owner, s };
}
async function workspace(owner) {
  const link = ok(await owner('/api/session/pilot-link', {}));
  const p = client();
  ok(await p('/api/pilot/access/redeem', { token: new URL(link.access.url).searchParams.get('token') }));
  return p;
}

test('the plan is agreed and the workspace opens by itself: nothing to review, approve or fill in', async () => {
  const { owner, s } = await interviewed('huda.open@example.com');
  assert.equal(s.status, 'confirmed', 'no plan review step');
  assert.equal(s.framework.confirmed, true);
  assert.equal((await owner('/api/session/confirm', {})).status, 200, 'opening again is harmless');
  const p = await workspace(owner);
  const ws = ok(await p('/api/ws'));
  assert.equal(ws.profile.setupDone, true, 'no setup form');
  assert.equal(ws.profile.coreOnly, true);
  assert.equal(ws.profile.currency, 'AED');
  assert.deepEqual(ws.profile.modules, [], 'no ready-made lists switched on');
  assert.equal(ws.profile.journey.stage, 'live', 'no requirements to send or wait for');
  const types = new Set(ws.records.filter(r => !['made', 'made_module', 'fact', 'notice'].includes(r.type)).map(r => r.type));
  assert.ok([...types].every(t => ['member', 'task'].includes(t)), `only Team and Tasks are built in, got ${[...types]}`);
  assert.ok(types.has('task'), 'the plan’s first steps are tasks');
});

test('BaseLattice’s modules from the interview are on at once, and no ready-made list is offered', async () => {
  const { owner } = await interviewed('huda.modules@example.com');
  const p = await workspace(owner);
  const made = ok(await p('/api/ws/made'));
  assert.ok(made.modules.length > 0, 'BaseLattice designed from the interview');
  const statuses = made.modules.map(m => m.status);
  assert.ok(statuses.every(st => ['ACTIVE', 'AWAITING_INTERNAL_REVIEW'].includes(st)), `nothing waits for the owner, got ${statuses}`);
  assert.ok(statuses.includes('ACTIVE'));
  assert.deepEqual(ok(await p('/api/ws/manifest')).modules, [], 'no Products, Orders, Suppliers, Contracts or Wholesale');
  assert.ok(ok(await p('/api/ws/notices')).notices.some(x => /switched (it|them) on/.test(x.text || '')), 'BaseLattice says what it made');
  assert.equal((await p('/api/ws/interview/start', {})).status, 409, 'no second interview');
});

test('the owner can ask BaseLattice to design again from the interview with no requirement list', async () => {
  const { owner } = await interviewed('huda.again@example.com');
  const p = await workspace(owner);
  assert.equal((await p('/api/ws/made/design', {})).status, 200);
});
