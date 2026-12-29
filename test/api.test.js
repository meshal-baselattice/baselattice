/* End-to-end API test with the in-memory store and mock AI (no cost, no AWS).
   Run: npm test */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adminLogin } from './admin-login.js';

/* With TEST_DYNAMODB_ENDPOINT (e.g. DynamoDB Local) the same tests run against a real DynamoDB table. */
let TABLE = '';
if (process.env.TEST_DYNAMODB_ENDPOINT) {
  Object.assign(process.env, { AWS_ENDPOINT_URL_DYNAMODB: process.env.TEST_DYNAMODB_ENDPOINT, AWS_REGION: 'us-east-1', AWS_ACCESS_KEY_ID: 'local', AWS_SECRET_ACCESS_KEY: 'local' });
  const { DynamoDBClient, CreateTableCommand } = await import('@aws-sdk/client-dynamodb');
  TABLE = `test-${Date.now()}`;
  await new DynamoDBClient({}).send(new CreateTableCommand({ TableName: TABLE, BillingMode: 'PAY_PER_REQUEST',
    AttributeDefinitions: [{ AttributeName: 'pk', AttributeType: 'S' }, { AttributeName: 'sk', AttributeType: 'S' }],
    KeySchema: [{ AttributeName: 'pk', KeyType: 'HASH' }, { AttributeName: 'sk', KeyType: 'RANGE' }] }));
}
Object.assign(process.env, {
  AI_MODE: 'mock', TABLE_NAME: TABLE, WORKER_FUNCTION: '', MAIL_FROM: '', GTM_ID: 'GTM-TEST', META_PIXEL_ID: '',
  ADMIN_PASSWORD: 'test-admin-password', SESSION_SECRET: 'x'.repeat(40), PUBLIC_URL: 'http://localhost',
});
const { app } = await import('../server/app.js');
// A workspace made before 21 Dec 2026 (plan review, setup form, requirements interview); open-workspace.test.js covers the new way.
(await import('../server/open-workspace.js')).straight.on = false;
const server = app.listen(0, '127.0.0.1');
await new Promise(resolve => server.once('listening', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
test.after(() => server.close());

function client() {
  const jar = {};
  return async (path, body, method) => {
    const r = await fetch(base + path, {
      method: method || (body === undefined ? 'GET' : 'POST'), redirect: 'manual',
      headers: { 'Content-Type': 'application/json', Cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ') },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    for (const c of r.headers.getSetCookie()) { const [kv] = c.split(';'); const i = kv.indexOf('='); jar[kv.slice(0, i)] = kv.slice(i + 1); }
    return { status: r.status, body: await r.json().catch(() => null), location: r.headers.get('location') };
  };
}
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function waitForPlan(owner) {
  for (let i = 0; i < 50; i++) { const r = await owner('/api/session'); if (r.body.status !== 'generating') return r.body; await sleep(50); }
  throw new Error('plan never finished');
}

test('public config and health', async () => {
  const c = client();
  assert.deepEqual((await c('/api/public-config')).body, { gtmId: 'GTM-TEST', metaPixelId: '' });
  assert.equal((await c('/api/health')).body.store, TABLE ? 'dynamodb' : 'memory');
});

test('full onboarding: request, invite, interview, plan, revise, confirm, export, delete', async () => {
  const visitor = client(), admin = client(), owner = client();

  assert.equal((await visitor('/api/access-request', { name: 'A', email: 'a@example.com', business: 'Biz', consent: false })).status, 400);
  assert.equal((await visitor('/api/access-request', { name: 'A', email: 'a@example.com', business: 'Biz', sector: 'Retail', consent: true })).status, 200);

  assert.equal((await admin('/api/admin/overview')).status, 401);
  assert.equal((await admin('/api/admin/login', { password: 'wrong' })).status, 401);
  assert.equal((await adminLogin(admin)).status, 200);
  let ov = (await admin('/api/admin/overview')).body;
  assert.equal(ov.requests.length, 1);
  const inv = (await admin('/api/admin/invites', { label: 'Biz', request_id: ov.requests[0].id })).body;
  assert.match(inv.code, /^[A-Z2-9]{4}-[A-Z2-9]{4}$/);
  assert.equal(inv.email.sent, false);

  assert.equal((await owner('/api/session')).status, 401);
  assert.equal((await owner('/api/invite/redeem', { code: 'NOPE-NOPE' })).status, 400);
  assert.deepEqual((await owner('/api/invite/check?code=NOPE-NOPE')).body, { state: 'invalid' });
  assert.equal((await owner(`/api/invite/check?code=${inv.code.toLowerCase()}`)).body.state, 'ok', 'checking does not use the code');
  const red = await owner('/api/invite/redeem', { code: inv.code.toLowerCase() });
  assert.equal(red.status, 200);
  const again = await client()('/api/invite/redeem', { code: inv.code });
  assert.equal(again.status, 400, 'single-use code');
  assert.equal(again.body.state, 'used');
  assert.deepEqual((await owner(`/api/invite/check?code=${inv.code}`)).body, { state: 'used', started: { status: 'consent', mine: true } }, 'this browser can carry on');
  assert.equal((await owner('/api/invite/check?code=NOPE-NOPE')).body.started.mine, false, 'a different code is not this conversation');
  assert.deepEqual((await client()(`/api/invite/check?code=${inv.code}`)).body, { state: 'used' }, 'another browser cannot');
  assert.deepEqual((await client()('/api/invite/check')).body, { state: 'none' });

  let s = (await owner('/api/session')).body;
  assert.equal(s.status, 'consent');
  s = (await owner('/api/session/consent', { agree: true })).body;
  assert.equal(s.status, 'interview');
  assert.equal(s.messages.length, 1);
  assert.equal((await owner('/api/session/generate', {})).status, 409, 'needs 5 answers');
  for (let i = 0; i < 6; i++) s = (await owner('/api/session/answer', { text: `Answer number ${i + 1}` })).body;
  assert.equal(s.answers, 6);
  assert.equal(s.messages.length, 13);
  assert.equal(s.messages.at(-1).role, 'assistant');
  // Business notes: each links back to the answer it came from; the owner's correction sticks.
  const first = s.notes.find(n => n.id === 'answer-1');
  assert.equal(s.messages[first.source].content, 'Answer number 1');
  assert.equal(first.kind, 'fact');
  assert.ok(s.notes.some(n => n.kind === 'interpretation') && s.notes.some(n => n.kind === 'assumption'));
  assert.equal(s.turn, 6);
  s = (await owner('/api/session/note', { id: 'early-read', text: 'Same-week delivery wins the work.' })).body;
  assert.deepEqual(s.notes.find(n => n.id === 'early-read'), { id: 'early-read', group: 'advantage', kind: 'fact', text: 'Same-week delivery wins the work.', source: first.source + 2, turn: 6, edited: true });
  assert.equal((await owner('/api/session/note', { id: 'nope', text: 'x' })).status, 404);

  s = (await owner('/api/session/map', { section: 'people', summary: 'Owner approves extras.' })).body;
  assert.equal(s.sections.find(x => x.id === 'people').summary, 'Owner approves extras.');

  s = (await owner('/api/session/generate', {})).body;
  assert.equal(s.status, 'generating');
  assert.equal((await owner('/api/session/answer', { text: 'more' })).status, 409);
  s = await waitForPlan(owner);
  assert.equal(s.status, 'framework');
  assert.equal(s.framework.version, 1);

  s = (await owner('/api/session/revise', { feedback: 'Final payment is on handover.' })).body;
  assert.equal(s.status, 'generating');
  s = await waitForPlan(owner);
  assert.equal(s.framework.version, 2);
  assert.match(s.framework.data.assumptions[0], /Final payment is on handover/);
  assert.equal(s.revisionsLeft, 1);

  // Resume link restores the session in another browser.
  const other = client();
  const res = await other(new URL(red.body.resumeUrl).pathname);
  assert.equal(res.location, '/onboard');
  assert.equal((await other('/api/session')).body.framework.version, 2);

  await owner('/api/session/review', { version: s.framework.version, checks: Object.fromEntries(s.framework.data.assumptions.map((_, index) => [index, 'right'])) });
  s = (await owner('/api/session/confirm', {})).body;
  assert.equal(s.status, 'confirmed');
  assert.equal(s.framework.confirmed, true);

  const exp = (await owner('/api/session/export')).body;
  assert.equal(exp.frameworks.length, 2);
  assert.equal(exp.frameworks[0].feedback, 'Final payment is on handover.');

  ov = (await admin('/api/admin/overview')).body;
  assert.deepEqual(ov.funnel, { requests: 1, invites: 1, started: 1, interviewing: 1, plans: 1, confirmed: 1 });
  assert.equal(ov.requests[0].status, 'invited');
  assert.equal(ov.sessions[0].versions, 2);
  assert.ok(ov.sessions[0].calls >= 8);
  assert.ok(ov.recentCalls.length >= 8);
  assert.ok(ov.spend.all.calls >= 8);
  const detail = (await admin(`/api/admin/sessions/${ov.sessions[0].id}`)).body;
  assert.equal(detail.framework.version, 2);

  assert.equal((await owner('/api/session/delete', {})).status, 200);
  assert.equal((await other('/api/session')).status, 401);
  ov = (await admin('/api/admin/overview')).body;
  assert.equal(ov.sessions.length, 0);
  assert.ok(ov.spend.all.calls >= 8, 'cost history kept after delete');
});

test('admin pause stops AI calls and settings apply', async () => {
  const admin = client(), owner = client();
  await adminLogin(admin);
  const { code } = (await admin('/api/admin/invites', { label: 'Pause test' })).body;
  await owner('/api/invite/redeem', { code });
  await owner('/api/session/consent', { agree: true });
  await admin('/api/admin/settings', { ai_enabled: false, limits: { maxInterviewTurns: 12 } });
  const r = await owner('/api/session/answer', { text: 'hello' });
  assert.equal(r.status, 503);
  assert.equal(r.body.keepText, true);
  assert.equal((await owner('/api/session')).body.messages.length, 1, 'unsent answer removed');
  const st = (await admin('/api/admin/settings', { ai_enabled: true })).body;
  assert.equal(st.limits.maxInterviewTurns, 12);
  assert.equal((await owner('/api/session/answer', { text: 'hello' })).status, 200);
});

test('admin can invite by email with a chosen message', async () => {
  const admin = client();
  await adminLogin(admin);
  assert.equal((await admin('/api/admin/invites', { label: 'Friend', email: 'not-an-email' })).status, 400);
  const r = (await admin('/api/admin/invites', { label: 'Friend Co', name: 'Sam', email: 'sam@example.com', theme: 'friends', about: 'Cakes for birthdays, ordered on WhatsApp' })).body;
  assert.equal(r.email.to, 'sam@example.com');
  assert.equal(r.email.sent, false); // email is off in tests
  const inv = (await admin('/api/admin/overview')).body.invites.find(i => i.code === r.code);
  assert.equal(inv.theme, 'friends');
  assert.equal(inv.email, 'sam@example.com');
  // Rodo greets them by name and starts the interview from what they do.
  assert.equal(inv.name, 'Sam');
  assert.equal(inv.about, 'Cakes for birthdays, ordered on WhatsApp');
});


test('rate limit on admin login', async () => {
  const c = client();
  let last;
  for (let i = 0; i < 9; i++) last = await c('/api/admin/login', { password: 'nope' });
  assert.equal(last.status, 429);
});

test('admin shows each customer: onboarding and BaseLattice cost, never lowered by BaseLattice calls', async () => {
  const store = await import('../server/store.js');
  const s = await store.createSession('customer-cost-token', 'CUST1');
  const limits = { monthlyUsd: 1000, dailyUsd: 1000, sessionUsd: 5 };
  const call = (cost, extra) => ({ session_id: s.id, purpose: 'interview', model: 'm', input_tokens: 1, output_tokens: 1, cache_write_tokens: 0, cache_read_tokens: 0, cost_usd: cost, ok: 1, mock: 0, ...extra });
  // Onboarding call: reserved against the session, carries the invite code.
  await store.logCall(call(0.2, { invite_code: 'CUST1' }), await store.reserveSpend({ worst: 1, sessionId: s.id, limits }));
  // Rodo calls: name the session but reserve only against the day and month (as assistantCall does).
  for (let i = 0; i < 3; i++) await store.logCall(call(0.05, { purpose: 'assistant', invite_code: null }), await store.reserveSpend({ worst: 1, sessionId: null, limits }));
  const saved = await store.getSession(s.id);
  assert.ok(Math.abs(saved.spent_usd - 0.2) < 1e-9, 'BaseLattice calls leave the onboarding budget alone');
  assert.ok(Math.abs(saved.rodo_usd - 0.15) < 1e-9, 'BaseLattice cost is kept on the session');

  // Signed like a real admin login (the login itself is rate limited and other tests use it up).
  const { ADMIN_COOKIE } = await import('../server/http.js');
  const crypto = await import('node:crypto');
  // Cookie: <expires>.<epoch>.<signature> (server/admin-auth.js); signing out changes the stored epoch.
  let ep = (await store.getSetting('admin_epoch', null))?.id;
  if (!ep) { ep = 'test-epoch'; await store.setSetting('admin_epoch', { id: ep }); }
  const exp = String(Date.now() + 60e3), cookie = `${ADMIN_COOKIE}=${exp}.${ep}.${crypto.createHmac('sha256', process.env.SESSION_SECRET).update(`${exp}.${ep}`).digest('base64url')}`;
  const admin = async path => (await fetch(base + path, { headers: { Cookie: cookie } })).json();
  const ov = await admin('/api/admin/overview');
  const c = ov.customers.find(x => x.id === s.id);
  assert.ok(Math.abs(c.onboarding_usd - 0.2) < 1e-9);
  assert.ok(Math.abs(c.rodo_usd - 0.15) < 1e-9);
  assert.ok(Math.abs(c.rodo_month_usd - 0.15) < 1e-9);
  assert.ok(Math.abs(c.total_usd - 0.35) < 1e-9);
  assert.equal(c.calls, 4);
  assert.ok(Math.abs(ov.sessions.find(x => x.id === s.id).usd - 0.35) < 1e-9, 'Onboardings tab shows the full cost');
  assert.ok(ov.rodoPerCustomerMonthUsd > 0);
  assert.deepEqual(await admin('/api/admin/anthropic-bill'), { configured: false }, 'no admin key: says so instead of failing');
});

test('spend reservation never goes over a limit, and settles to the real cost', async () => {
  const store = await import('../server/store.js');
  const s = await store.createSession('budget-test-token', 'X');
  const limits = { monthlyUsd: 1000, dailyUsd: 1000, sessionUsd: 1 };
  const r1 = await store.reserveSpend({ worst: 0.6, sessionId: s.id, limits });
  await assert.rejects(store.reserveSpend({ worst: 0.6, sessionId: s.id, limits }), e => e.code === 'onboarding');
  await store.logCall({ session_id: s.id, purpose: 'interview', model: 'm', input_tokens: 1, output_tokens: 1, cache_write_tokens: 0, cache_read_tokens: 0, cost_usd: 0.1, ok: 1, mock: 0 }, r1);
  assert.ok(Math.abs((await store.getSession(s.id)).spent_usd - 0.1) < 1e-9);
  await store.reserveSpend({ worst: 0.6, sessionId: s.id, limits }); // fits again after settling
  const before = (await store.spend()).today.usd;
  await assert.rejects(store.reserveSpend({ worst: 5, sessionId: null, limits: { monthlyUsd: 1000, dailyUsd: before + 4, sessionUsd: 1 } }), e => e.code === 'daily');
  assert.equal(await store.lockSession(s.id, 60e3), true);
  assert.equal(await store.lockSession(s.id, 60e3), false);
  await store.unlockSession(s.id);
  assert.equal(await store.lockSession(s.id, 60e3), true);
});

test('opening question uses the request; skipped questions are not counted as answers', async () => {
  const visitor = client(), owner = client();
  await visitor('/api/access-request', { name: 'Layla Haddad', email: 'layla@example.com', business: 'Cedar Fitouts', sector: 'Construction or interiors', offer: 'pilot', consent: true });
  // The admin-login rate limit test above uses up logins from this address, so read the store directly.
  const store = await import('../server/store.js');
  const req = (await store.listRequests()).find(r => r.business === 'Cedar Fitouts');
  assert.equal(req.offer, 'pilot', 'requested offer is stored');
  const inv = await store.createInvite({ label: 'Cedar Fitouts', request_id: req.id, max_sessions: 1, budget_usd: null, expires_at: new Date(Date.now() + 864e5).toISOString() });
  await owner('/api/invite/redeem', { code: inv.code });
  let s = (await owner('/api/session/consent', { agree: true })).body;
  assert.match(s.messages[0].content, /^Hi Layla, I'm BaseLattice\. /);
  // The request said what kind of business it is, so Rodo builds on that instead of asking (mock AI: the customer question).
  assert.doesNotMatch(s.messages[0].content, /what do you do/);
  assert.match(s.messages[0].content, /Cedar Fitouts/);
  assert.equal((s.messages[0].content.match(/\?/g) || []).length, 1, 'one clear opening question');
  assert.doesNotMatch(s.messages[0].content, /Question|\d+ of \d+/);
  s = (await owner('/api/session/answer', { text: 'We fitted out a clinic.' })).body;
  s = (await owner('/api/session/answer', { skip: true })).body;
  assert.equal(s.answers, 1, 'a skip is not an answer');
  assert.equal(s.messages.at(-2).content, 'I’d rather skip this one.');
  assert.equal((await owner('/api/session/answer', { skip: 'yes', text: '' })).status, 400, 'only a real skip flag skips');
});

test('clean addresses: old .html links move to the same page without .html, keeping the query', async () => {
  const v = client();
  const a = await v('/start.html?code=ABCD-1234');
  assert.equal(a.status, 301);
  assert.equal(a.location, '/start?code=ABCD-1234');
  assert.equal((await v('/index.html')).location, '/');
  const page = await fetch(`${base}/start`);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /<h1[^>]*>Start with BaseLattice<\/h1>/);
});

test('invite check: expired codes and the first name of the invited person', async () => {
  const owner = client();
  const store = await import('../server/store.js');
  const old = await store.createInvite({ label: 'Old', name: 'Ola Old', max_sessions: 1, budget_usd: null, expires_at: new Date(Date.now() - 1000).toISOString() });
  assert.deepEqual((await owner(`/api/invite/check?code=${old.code}`)).body, { state: 'expired' });
  const named = await store.createInvite({ label: 'Named', name: 'Mona Saleh', max_sessions: 1, budget_usd: null, expires_at: new Date(Date.now() + 864e5).toISOString() });
  assert.deepEqual((await owner(`/api/invite/check?code=${named.code}`)).body, { state: 'ok', name: 'Mona' }, 'first name only');
});

test('"Something has changed": the first answer can start from what changed instead of the story', async () => {
  const owner = client(), other = client();
  const store = await import('../server/store.js');
  const mk = name => store.createInvite({ label: 'Change route', name, max_sessions: 1, budget_usd: null, expires_at: new Date(Date.now() + 864e5).toISOString() });
  const a = await mk('Ravi Kumar'), b = await mk('Mona');
  await owner('/api/invite/redeem', { code: a.code });
  let s = (await owner('/api/session/consent', { agree: true })).body;
  assert.equal(s.entry, 'story');
  s = (await owner('/api/session/answer', { text: 'A customer owes AED 60,000 and is 45 days late. I must decide by Friday.', route: 'change' })).body;
  assert.equal(s.entry, 'change');
  assert.equal(s.messages[0].content, "Hi Ravi, I'm BaseLattice. What has changed, and when do you need to decide?", 'the question they answered is the one saved');
  assert.equal(s.messages[1].role, 'user');
  assert.equal(s.messages.length, 3);
  s = (await owner('/api/session/answer', { text: 'Second answer.', route: 'change' })).body;
  assert.equal(s.messages.filter(m => m.role === 'assistant' && /What has changed/.test(m.content)).length, 1, 'only the opening changes');
  // Without the route the story question stays.
  await other('/api/invite/redeem', { code: b.code });
  await other('/api/session/consent', { agree: true });
  s = (await other('/api/session/answer', { text: 'Speed.' })).body;
  assert.equal(s.entry, 'story');
  assert.match(s.messages[0].content, /what do you do, and who is it for\?/);
  // Estimates and unknowns are kept apart from facts.
  s = (await other('/api/session/answer', { text: 'About 20 a week.' })).body;
  assert.deepEqual(['estimate', 'unknown'].map(k => s.notes.some(n => n.kind === k)), [true, true]);
});
