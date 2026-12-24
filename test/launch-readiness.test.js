import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adminLogin } from './admin-login.js';

Object.assign(process.env, {
  AWS_LAMBDA_FUNCTION_NAME: 'baselattice-readiness-test', AI_MODE: 'mock', TABLE_NAME: '', WORKER_FUNCTION: '', MAIL_FROM: '',
  ADMIN_PASSWORD: 'readiness-test-password', SESSION_SECRET: 'r'.repeat(40), PUBLIC_URL: 'http://localhost', GTM_ID: '', META_PIXEL_ID: '',
});
const { app } = await import('../server/app.js');
// A workspace made before 21 Dec 2026 (plan review, setup form, requirements interview); open-workspace.test.js covers the new way.
(await import('../server/open-workspace.js')).straight.on = false;
const store = await import('../server/store.js');
const server = app.listen(0, '127.0.0.1');
await new Promise(resolve => server.once('listening', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
test.after(() => server.close());
let sequence = 0;
function client(cookies = {}) {
  const jar = { ...cookies }, ip = `192.0.2.${++sequence}`;
  return async (path, body, method) => {
    const response = await fetch(base + path, { method: method || (body === undefined ? 'GET' : 'POST'), headers: { Cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; '), 'Content-Type': 'application/json', 'CloudFront-Viewer-Address': `${ip}:1000` }, body: body === undefined ? undefined : JSON.stringify(body) });
    for (const value of response.headers.getSetCookie()) { const first = value.split(';')[0], at = first.indexOf('='); jar[first.slice(0, at)] = first.slice(at + 1); }
    return { status: response.status, body: await response.json().catch(() => null) };
  };
}

test('assumption review is saved and version-specific (it no longer holds the workspace back)', async () => {
  const invitation = await store.createInvite({ label: 'QA Review', max_sessions: 1 });
  const token = store.randomToken(), session = await store.createSession(token, invitation.code);
  const plan = { business_name: 'QA Review', assumptions: ['The owner agrees the baseline.', 'Scope changes require approval.'], first_workflow: { name: 'Agree changes', steps: ['Owner approves the change.'] }, roles: [], signals: [], measures: [], playbooks: [] };
  await store.addFramework(session.id, 1, JSON.stringify(plan));
  await store.updateSession(session.id, { status: 'framework' });
  const owner = client({ bl_s: token });
  assert.equal((await owner('/api/session/review', { version: 1, checks: { 0: 'right', 1: 'change' } })).status, 200);
  assert.deepEqual((await owner('/api/session')).body.review.checks, { 0: 'right', 1: 'change' });
  assert.equal((await owner('/api/session/review', { version: 1, checks: { 4: 'right' } })).status, 400);
  assert.equal((await owner('/api/session/review', { version: 1, checks: { 0: 'anything' } })).status, 400);
  await store.addFramework(session.id, 2, JSON.stringify(plan));
  assert.equal((await owner('/api/session/review', { version: 1, checks: { 0: 'right', 1: 'right' } })).status, 409);
  assert.deepEqual((await owner('/api/session')).body.review, { version: 2, checks: { 0: 'right' } }, 'an unchanged guess already marked right stays confirmed; the one to change is asked again (ROD-010)');
  assert.ok((await owner('/api/session')).body.changes, 'the page can show what changed since draft 1');
  await owner('/api/session/review', { version: 2, checks: { 0: 'right', 1: 'right' } });
  assert.equal((await owner('/api/session/confirm', {})).status, 200);
  assert.equal((await owner('/api/session/review', { version: 2, checks: {} })).status, 409, 'confirmed review is not silently changed');
  assert.equal((await owner('/api/session/confirm', {})).status, 200, 'existing confirmation stays idempotent');
  assert.equal((await owner('/api/session/revise', { feedback: 'Change an already approved plan.' })).status, 409);
  assert.equal((await owner('/api/session')).body.status, 'confirmed', 'a confirmed plan cannot be silently returned to generation');
});

test('full data export includes assistant history beyond the previous 1000-message cap', async () => {
  const token = store.randomToken(), session = await store.createSession(token, 'QA-EXPORT');
  for (let n = 0; n < 1002; n++) await store.addAssistantMessage(session.id, { role: n % 2 ? 'assistant' : 'user', content: `Synthetic message ${n}` });
  const result = await client({ bl_s: token })('/api/session/export');
  assert.equal(result.status, 200);
  assert.equal(result.body.assistant.length, 1002);
  assert.ok(result.body.assistant.some(m => m.content === 'Synthetic message 0'));
  assert.ok(result.body.assistant.some(m => m.content === 'Synthetic message 1001'));
});

test('admin retained-record counts and queues include records older than the 200-row limit', async () => {
  let oldestRequest, oldestInvite, oldestSession;
  for (let n = 0; n < 205; n++) {
    const id = await store.createRequest({ business: `QA Queue ${n}`, name: 'QA Owner', email: 'qa@example.com' });
    const inv = await store.createInvite({ label: `QA Queue ${n}`, max_sessions: 1 });
    const session = await store.createSession(store.randomToken(), inv.code);
    if (n === 0) { oldestRequest = id; oldestInvite = inv.code; oldestSession = session.id; }
  }
  const admin = client(); await adminLogin(admin);
  const result = await admin('/api/admin/overview');
  assert.equal(result.status, 200);
  assert.ok(result.body.requests.some(r => r.id === oldestRequest));
  assert.ok(result.body.invites.some(r => r.code === oldestInvite));
  assert.ok(result.body.sessions.some(r => r.id === oldestSession));
  assert.equal(result.body.funnel.requests, result.body.requests.length);
  assert.ok(result.body.funnel.requests >= 205);
  assert.match(result.body.recordScope, /retained/);
});

test('invitation resend reuses the code and recipient, records the outcome and guards repeated sends', async () => {
  const requestId = await store.createRequest({ business: 'QA Resend', name: 'QA Owner', email: 'qa-resend@example.com' });
  const admin = client(); await adminLogin(admin);
  const created = await admin('/api/admin/invites', { label: 'QA Resend', request_id: requestId });
  const code = created.body.code;
  const initial = await store.getInvite(code);
  assert.equal(initial.delivery.sent, false, 'email is disabled in isolated tests');
  assert.ok(initial.delivery.at);
  const resent = await admin(`/api/admin/invites/${code}/resend`, { email: 'arbitrary@example.com' });
  assert.equal(resent.status, 200);
  assert.equal(resent.body.code, code);
  assert.equal(resent.body.email.to, 'qa-resend@example.com', 'cannot choose a different recipient');
  assert.equal((await store.listInvites(null)).filter(i => i.request_id === requestId).length, 1);
  assert.equal((await admin(`/api/admin/invites/${code}/resend`, {})).status, 429);
  await store.revokeInvite(code);
  assert.equal((await admin(`/api/admin/invites/${code}/resend`, {})).status, 409);
  assert.equal((await client()(`/api/admin/invites/${code}/resend`, {})).status, 401);
});

test('any kind of business can ask for hands-on help', async () => {
  const visitor = client();
  const details = { name: 'QA Owner', email: 'qa-interest@example.com', business: 'QA Retail', sector: 'Retail', offer: 'pilot', consent: true };
  assert.equal((await visitor('/api/access-request', details)).status, 200);
});
