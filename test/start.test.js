/* Start with no invitation code: a conversation with Rodo, the daily limit for all onboardings
   (a contact form once it is reached), and the 6-digit email codes that confirm the owner's email
   at the end and sign them back in. Run: npm test */
import { test } from 'node:test';
import assert from 'node:assert/strict';

Object.assign(process.env, {
  AI_MODE: 'mock', TABLE_NAME: '', WORKER_FUNCTION: '', MAIL_FROM: '', GTM_ID: '', META_PIXEL_ID: '',
  ADMIN_PASSWORD: 'start-test-admin-pass', SESSION_SECRET: 's'.repeat(40), PUBLIC_URL: 'http://localhost',
});
const { app } = await import('../server/app.js');
// A workspace made before 21 Dec 2026 (plan review, setup form, requirements interview); open-workspace.test.js covers the new way.
(await import('../server/open-workspace.js')).straight.on = false;
const store = await import('../server/store.js');
const { renderSignInCode } = await import('../server/mail.js');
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

test('Start opens a conversation with no code; a second Start carries on with it', async () => {
  const owner = client();
  assert.equal((await owner('/api/session/start')).body.open, true);
  const r = await owner('/api/session/start', {});
  assert.equal(r.body.ok, true);
  assert.match(r.body.resumeUrl, /\/resume\//);
  let s = (await owner('/api/session')).body;
  assert.equal(s.status, 'consent');
  s = (await owner('/api/session/consent', { agree: true })).body;
  assert.equal(s.messages.length, 1, 'BaseLattice asks the first question');
  s = (await owner('/api/session/answer', { text: 'We sell office furniture to companies in Dubai.' })).body;
  assert.equal(s.answers, 1, 'the conversation runs with no invitation');
  const again = await owner('/api/session/start', {});
  assert.equal(again.body.resumed, true);
  assert.equal((await owner('/api/session/start')).body.started.status, 'interview');
});

test('the daily onboarding limit turns Start into a contact form', async () => {
  const limits = await store.getSetting('limits', {});
  await store.setSetting('limits', { ...limits, onboardingDailyUsd: 0 });
  try {
    const visitor = client();
    assert.equal((await visitor('/api/session/start')).body.open, false);
    const r = await visitor('/api/session/start', {});
    assert.equal(r.body.full, true);
    assert.match(r.body.message, /Leave your details/);
    assert.equal((await visitor('/api/session')).status, 401, 'no conversation was made');

    assert.equal((await visitor('/api/session/start/lead', { name: 'Omar', email: 'bad', consent: true })).status, 400);
    assert.equal((await visitor('/api/session/start/lead', { name: 'Omar', email: 'omar@example.com', phone: 'call me', consent: true })).status, 400);
    assert.equal((await visitor('/api/session/start/lead', { name: 'Omar', email: 'omar@example.com' })).status, 400, 'consent needed');
    assert.equal((await visitor('/api/session/start/lead', { name: 'Omar', email: 'Omar@Example.com', phone: '+971 50 123 4567', business: 'Omar Trading', consent: true })).body.ok, true);
    const saved = (await store.listRequests()).find(x => x.email === 'omar@example.com');
    assert.equal(saved.source, 'start-full');
    assert.equal(saved.phone, '+971 50 123 4567');
  } finally { await store.setSetting('limits', limits); }
});

test('onboarding spend is kept per day', async () => {
  const before = await store.onboardingSpend();
  await store.logCall({ session_id: 'f'.repeat(32), onboarding: 1, cost_usd: 0.25, input_tokens: 0, output_tokens: 0, cache_write_tokens: 0, cache_read_tokens: 0 }, null);
  await store.logCall({ session_id: null, onboarding: 0, cost_usd: 1, input_tokens: 0, output_tokens: 0, cache_write_tokens: 0, cache_read_tokens: 0 }, null);
  const after = await store.onboardingSpend();
  assert.equal(Math.round((after.usd - before.usd) * 100) / 100, 0.25, 'only onboarding calls count');
  assert.equal(after.calls - before.calls, 1);
});

test('the owner confirms their email with a code at the end, then signs back in with a code', async () => {
  const owner = client();
  await owner('/api/session/start', {});
  await owner('/api/session/consent', { agree: true });
  assert.equal((await owner('/api/session/details', { name: '', email: 'nadia@example.com' })).status, 400);
  assert.equal((await owner('/api/session/details', { name: 'Nadia', email: 'nope' })).status, 400);
  const sent = (await owner('/api/session/details', { name: 'Nadia Haddad', email: 'Nadia@Example.com', phone: '+971 4 555 0100' })).body;
  assert.equal(sent.sent, true);
  assert.match(sent.devCode, /^\d{6}$/, 'no email on the laptop: the code comes back');
  const wait = await owner('/api/session/details', { name: 'Nadia Haddad', email: 'nadia@example.com' });
  assert.equal(wait.status, 429, 'a new code at most every 30 seconds');

  const wrong = sent.devCode === '000000' ? '111111' : '000000';
  const bad = await owner('/api/session/details/verify', { email: 'nadia@example.com', code: wrong });
  assert.equal(bad.status, 400);
  assert.equal(bad.body.problem, 'wrong');
  assert.equal((await owner('/api/session/details/verify', { email: 'other@example.com', code: sent.devCode })).body.problem, 'expired', 'the code is for that email only');
  const ok = (await owner('/api/session/details/verify', { email: 'nadia@example.com', code: sent.devCode })).body;
  assert.deepEqual(ok.login, { email: 'nadia@example.com', emailLocked: true, hasPassword: false, verified: true, name: 'Nadia Haddad', phone: '+971 4 555 0100' });
  assert.equal((await owner('/api/session/details/verify', { email: 'nadia@example.com', code: sent.devCode })).body.problem, 'expired', 'a code works once');

  // Another phone: sign in with a code. Unknown emails get the same reply and no code.
  const phone = client();
  const unknown = (await phone('/api/session/signin/code', { email: 'nobody@example.com' })).body;
  assert.deepEqual(unknown, { sent: true });
  const code = (await phone('/api/session/signin/code', { email: 'nadia@example.com' })).body.devCode;
  assert.match(code, /^\d{6}$/);
  const done = (await phone('/api/session/signin/verify', { email: 'nadia@example.com', code })).body;
  assert.deepEqual(done, { ok: true, workspace: false });
  assert.equal((await phone('/api/session')).body.id, (await owner('/api/session')).body.id);

  // The email cannot be taken by another conversation.
  const someone = client();
  await someone('/api/session/start', {});
  assert.equal((await someone('/api/session/details', { name: 'X', email: 'nadia@example.com' })).status, 409);
});

test('five wrong codes use the code up', async () => {
  const owner = client();
  await owner('/api/session/start', {});
  const { devCode } = (await owner('/api/session/details', { name: 'Sam', email: 'sam@example.com' })).body;
  const wrong = devCode === '000000' ? '111111' : '000000';
  let last;
  for (let i = 0; i < 5; i++) last = (await owner('/api/session/details/verify', { email: 'sam@example.com', code: wrong })).body.problem;
  assert.equal(last, 'tries');
  assert.equal((await owner('/api/session/details/verify', { email: 'sam@example.com', code: devCode })).body.problem, 'tries');
});

test('the code email', () => {
  const m = renderSignInCode({ name: 'nadia', code: '482913' });
  assert.equal(m.subject, '482913 is your BaseLattice code');
  assert.match(m.text, /Hi Nadia,/);
  assert.match(m.html, /482913/);
});

test('when the admin chooses it, the daily onboarding limit also stops chats already going', async () => {
  const limits = { monthlyUsd: 100, dailyUsd: 100, sessionUsd: 100, onboardingDailyUsd: (await store.onboardingSpend()).usd + 0.5 };
  // Default: chats already going finish, so only Start checks the limit.
  await store.reserveSpend({ worst: 1, onboarding: true, limits: { ...limits, onboardingCapStopsChats: false } });
  await assert.rejects(store.reserveSpend({ worst: 1, onboarding: true, limits: { ...limits, onboardingCapStopsChats: true } }), e => e.code === 'onboarding_day');
  const r = await store.reserveSpend({ worst: 0.25, onboarding: true, limits: { ...limits, onboardingCapStopsChats: true } });
  assert.match(r.onboardingDay, /^OD#\d{4}-\d{2}-\d{2}$/);
});

/* Live bug (2026-12-14): a plan begun from Start has no invitation code, and approving it looked the
   invitation up with an empty key, which DynamoDB refuses: "Approve my plan" and "Open my workspace" failed. */
test('a plan begun from Start can be approved and opens the workspace', async () => {
  const owner = client();
  await owner('/api/session/start', {});
  await owner('/api/session/consent', { agree: true });
  for (let i = 0; i < 5; i++) await owner('/api/session/answer', { text: `We run a bakery that supplies cafes, answer ${i + 1}.` });
  const { devCode } = (await owner('/api/session/details', { name: 'Huda Saleh', email: 'huda.start@example.com' })).body;
  await owner('/api/session/details/verify', { email: 'huda.start@example.com', code: devCode });
  await owner('/api/session/generate', {});
  let s;
  for (let i = 0; i < 60; i++) { s = (await owner('/api/session')).body; if (s.status !== 'generating') break; await new Promise(r => setTimeout(r, 50)); }
  assert.equal(s.status, 'framework');
  await owner('/api/session/review', { version: s.framework.version, checks: Object.fromEntries(s.framework.data.assumptions.map((_, i) => [i, 'right'])) });
  const done = await owner('/api/session/confirm', {});
  assert.equal(done.status, 200, JSON.stringify(done.body));
  assert.equal(done.body.status, 'confirmed');
  assert.ok(done.body.access?.url, 'a one-use link to open the workspace');
  assert.equal(done.body.access.email.to, 'huda.start@example.com', 'the link also goes to the confirmed email');
  const link = await owner('/api/session/pilot-link', {});
  assert.equal(link.status, 200, 'Open my workspace asks for a fresh link');
  assert.equal(link.body.pilot.ownerEmail, 'huda.start@example.com');
});

test('an owner whose workspace came from an invitation, with no sign-in email saved, still gets a code', async () => {
  const { id } = await store.createSession(store.randomToken(), 'TEST-CODE', 'Invited Toys');
  await store.createPilot(id, { id, businessName: 'Invited Toys', ownerEmail: 'Omar@Example.com', actions: [], roles: [], signals: [], measures: [], revision: 1, taskModelVersion: 1 });
  await store.indexPilotEmail(await store.getPilot(id));
  assert.equal(await store.getPilotLogin(id), null);
  const other = client();
  const sent = (await other('/api/session/signin/code', { email: 'omar@example.com' })).body;
  assert.ok(sent.devCode, 'a code is made for the invitation email');
  const signed = (await other('/api/session/signin/verify', { email: 'omar@example.com', code: sent.devCode })).body;
  assert.equal(signed.workspace, true);
  assert.equal((await store.getPilotLogin(id)).email, 'omar@example.com');
  // Any other address still gets the same quiet answer and no code.
  assert.equal((await other('/api/session/signin/code', { email: 'someone-else@example.com' })).body.devCode, undefined);
});

test('case 02 row 13: the last part of the day is kept for interviews already going', async () => {
  const { interviewReserve } = await import('../server/ai.js');
  assert.equal(interviewReserve({ dailyUsd: 10 }), 2.5, 'a quarter of the day by default');
  assert.equal(interviewReserve({ dailyUsd: 40 }), 3, 'at most US$3');
  assert.equal(interviewReserve({ dailyUsd: 5, interviewReserveUsd: 1 }), 1, 'the admin’s own figure');
  assert.equal(interviewReserve({ dailyUsd: 5, interviewReserveUsd: 0 }), 0, 'no reserve when set to 0');
  // A new conversation needs room above the reserve, so it never starts only to stop at its first answer.
  const limits = await store.getSetting('limits', {}), spent = (await store.spend()).today.usd;
  try {
    await store.setSetting('limits', { ...limits, onboardingDailyUsd: 1000, dailyUsd: spent + 1, interviewReserveUsd: 2 });
    assert.equal((await client()('/api/session/start')).body.open, false, 'what is left of the day is the reserve');
    await store.setSetting('limits', { ...limits, onboardingDailyUsd: 1000, dailyUsd: spent + 1, interviewReserveUsd: 0 });
    assert.equal((await client()('/api/session/start')).body.open, true);
  } finally { await store.setSetting('limits', limits); }
});
