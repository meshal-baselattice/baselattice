/* Owner pilot integration checks. All fixtures are mock/in-memory; no AI, SES or AWS calls. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adminLogin } from './admin-login.js';

Object.assign(process.env, {
  AWS_LAMBDA_FUNCTION_NAME: 'baselattice-pilot-test',
  AI_MODE: 'mock', TABLE_NAME: '', WORKER_FUNCTION: '', MAIL_FROM: '',
  ADMIN_PASSWORD: 'pilot-test-admin-password', SESSION_SECRET: 'p'.repeat(40),
  PUBLIC_URL: 'http://localhost', GTM_ID: '', META_PIXEL_ID: '',
});
const { app } = await import('../server/app.js');
const store = await import('../server/store.js');
const server = app.listen(0, '127.0.0.1');
await new Promise(resolve => server.once('listening', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
test.after(() => server.close());

let sequence = 0;
function client(cookies = {}) {
  const jar = { ...cookies };
  const ip = `198.51.100.${++sequence}`;
  const request = async (path, body, method, extraHeaders = {}) => {
    const response = await fetch(base + path, {
      method: method || (body === undefined ? 'GET' : 'POST'), redirect: 'manual',
      headers: {
        'Content-Type': 'application/json', 'CloudFront-Viewer-Address': `${ip}:1234`,
        Cookie: Object.entries(jar).map(([key, value]) => `${key}=${value}`).join('; '),
        ...extraHeaders,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const setCookies = response.headers.getSetCookie();
    for (const cookie of setCookies) {
      const first = cookie.split(';')[0];
      const equal = first.indexOf('=');
      jar[first.slice(0, equal)] = first.slice(equal + 1);
    }
    return {
      status: response.status, body: await response.json().catch(() => null),
      headers: response.headers, cookies: setCookies,
    };
  };
  request.jar = jar;
  return request;
}

const plan = name => ({
  business_name: name,
  one_line: 'Agree client changes before beginning extra work.',
  how_it_makes_money: 'Project fees and agreed additions.',
  strategy: { name: 'Low deposit', what_you_offer: 'Ten percent upfront.', why_it_wins: 'Easy commitment.', where_it_can_cost: 'Changes need agreement.' },
  stages: [{ name: 'Deliver', what_happens: 'Complete the project.', value_created: 'Finished work.', risk: 'Unpriced additions.' }],
  signals: [{ name: 'Client change', watch_for: 'Extra scope.', act_when: 'Before work.', why_it_matters: 'Paid additions.', where_to_see_it: 'Project messages.' }],
  playbooks: [{ signal: 'Client change', next_move: 'Price the addition.', owner_role: 'Project manager', due: 'Before work starts', customer_message: 'Please approve this addition.', approved_by: 'Owner', guardrail: 'No unapproved extra work.', check_again: 'On approval.', if_it_works: 'Schedule the change.', if_not: 'Keep original scope.' }],
  measures: [
    { name: 'Changes agreed before work', kind: 'profit', how_to_measure: 'Agreed changes divided by all changes.', starting_point: 'Owner must enter baseline.' },
    { name: 'Days to final payment', kind: 'cash', how_to_measure: 'Payment date minus handover date.', starting_point: 'Owner must enter baseline.' },
  ],
  roles: [{ role: 'Project manager', responsibilities: 'Agree changes.' }, { role: 'Owner', responsibilities: 'Approve limits.' }],
  first_workflow: { name: 'Client changes', why_first: 'Protect project revenue.', steps: ['Record the change.', 'Agree the price before work.'] },
  assumptions: ['Owner confirms project dates and starting measures.'],
});

async function fixture({ confirmed = false, withPlan = true, email = true } = {}) {
  const unique = ++sequence;
  const name = `Pilot Business ${unique}`;
  const address = `owner${unique}@example.com`;
  const invite = await store.createInvite({
    label: name, max_sessions: 1, budget_usd: null,
    expires_at: new Date(Date.now() + 864e5).toISOString(),
    ...(email && { email: address, name: 'Pilot Owner' }),
  });
  const token = store.randomToken();
  const session = await store.createSession(token, invite.code);
  if (withPlan) {
    await store.addFramework(session.id, 1, JSON.stringify(plan(name)));
    if (confirmed) await store.updateFramework(session.id, 1, { confirmed_at: new Date().toISOString() });
  }
  await store.updateSession(session.id, { status: confirmed ? 'confirmed' : withPlan ? 'framework' : 'interview', business_name: name });
  const owner = client({ bl_s: token });
  if (withPlan && !confirmed) assert.equal((await owner('/api/session/review', { version: 1, checks: { 0: 'right' } })).status, 200);
  return { owner, sessionId: session.id, name, email: address, token };
}

const accessToken = result => new URL(result.access.url).searchParams.get('token');
async function confirmAndOpen(f) {
  f ||= await fixture();
  const result = await f.owner('/api/session/confirm', {});
  assert.equal(result.status, 200);
  const pilot = client();
  const redemption = await pilot('/api/pilot/access/redeem', { token: accessToken(result.body) });
  assert.equal(redemption.status, 200);
  assert.ok(redemption.cookies.some(cookie => cookie.startsWith('bl_p=') && /HttpOnly/i.test(cookie) && /SameSite=Lax/i.test(cookie)), 'pilot authentication uses an HttpOnly SameSite cookie');
  return { ...f, pilot, access: result.body.access, confirmation: result.body, redemption };
}

test('confirmation prepares the real workflow without fabricating project results', async () => {
  const f = await fixture();
  assert.equal((await f.owner('/api/session/pilot-link', {})).status, 409, 'unconfirmed plan cannot issue pilot access');
  assert.equal((await f.owner('/api/pilot')).status, 401, 'onboarding cookie alone cannot open pilot');

  const result = await f.owner('/api/session/confirm', {});
  assert.equal(result.status, 200);
  assert.equal(result.body.status, 'confirmed');
  assert.equal(result.body.pilot.status, 'ready');
  assert.equal(result.body.pilot.workflow.name, 'Client changes');
  assert.equal(result.body.pilot.actions.length, 2);
  assert.ok(result.body.pilot.actions.every(action => action.status === 'pending'));
  assert.ok(result.body.pilot.measures.every(measure => measure.baseline == null && measure.actual == null));
  assert.equal(result.body.access.email.sent, false, 'disabled email is never reported sent');
  assert.equal(result.body.access.email.to, f.email);
  assert.equal(new URL(result.body.access.url).pathname, '/pilot');
  assert.ok(Date.parse(result.body.access.expiresAt) - Date.now() <= 300000);
  assert.ok(Date.parse(result.body.access.expiresAt) - Date.now() > 299000);
  const state = (await f.owner('/api/session')).body;
  assert.ok(state.pilot);
  assert.ok(!JSON.stringify(state).includes(accessToken(result.body)), 'ordinary state does not expose access secret');
  const repeat = (await f.owner('/api/session/confirm', {})).body;
  assert.equal(repeat.pilot.createdAt, result.body.pilot.createdAt);
  // The workspace opens with the first workflow as one task to agree with the team, its steps in the notes (case 02, row 27).
  assert.equal(repeat.pilot.actions.length, 1);
  assert.match(repeat.pilot.actions[0].title, /^Agree “Client changes” with the team$/);
  assert.equal(repeat.pilot.actions[0].notes.split('\n').length, result.body.pilot.actions.length);
  assert.ok(!repeat.access, 'repeat confirmation does not resend or replace an existing access link');
});

test('magic links are hashed, one-use, renewed safely, and cannot select an arbitrary recipient', async () => {
  const f = await fixture({ confirmed: true });
  const first = await f.owner('/api/session/pilot-link', { email: 'attacker@example.com' });
  assert.equal(first.status, 200);
  assert.equal(first.body.access.email.to, f.email);
  const token = accessToken(first.body);
  const stored = await store.getPilotAccess(f.sessionId);
  assert.ok(!JSON.stringify(stored).includes(token), 'raw bearer token is not persisted');
  assert.ok(JSON.stringify(stored).includes(store.sha256(token.split('.').at(-1))) || JSON.stringify(stored).includes(store.sha256(token)), 'access secret is represented by its hash');
  assert.equal((await client()(`/pilot?token=${encodeURIComponent(token)}`)).status, 200);
  assert.deepEqual(await store.getPilotAccess(f.sessionId), stored, 'email link prefetch GET does not consume access');

  const second = (await f.owner('/api/session/pilot-link', {})).body;
  const pilot = client();
  assert.equal((await pilot('/api/pilot/access/redeem', { token })).status, 400, 'renewing invalidates previous link');
  const results = await Promise.all([
    client()('/api/pilot/access/redeem', { token: accessToken(second) }),
    client()('/api/pilot/access/redeem', { token: accessToken(second) }),
  ]);
  assert.deepEqual(results.map(result => result.status).sort(), [200, 400], 'atomic single-use consumption');
  assert.equal((await client()('/api/pilot/access/redeem', { token: 'not-a-valid-token' })).status, 400);
});

test('five-minute expiry is enforced at the deadline while an opened pilot persists', async () => {
  const f = await fixture({ confirmed: true });
  const first = (await f.owner('/api/session/pilot-link', {})).body;
  const originalNow = Date.now;
  try {
    Date.now = () => Date.parse(first.access.expiresAt) - 1;
    const opened = client();
    assert.equal((await opened('/api/pilot/access/redeem', { token: accessToken(first) })).status, 200, 'one millisecond before expiry');
    Date.now = originalNow;
    const second = (await f.owner('/api/session/pilot-link', {})).body;
    Date.now = () => Date.parse(second.access.expiresAt);
    assert.equal((await client()('/api/pilot/access/redeem', { token: accessToken(second) })).status, 400, 'deadline itself is expired');
    assert.equal((await opened('/api/pilot')).status, 200, 'five-minute link expiry is not pilot-session expiry');
    assert.ok(await store.getPilot(f.sessionId), 'expiry does not delete pilot data');
  } finally { Date.now = originalNow; }
});

test('project setup, team actions and numeric measures persist with optimistic concurrency', async () => {
  const f = await confirmAndOpen();
  let state = (await f.pilot('/api/pilot')).body;
  let pilot = state.pilot;
  assert.equal((await f.pilot(`/api/pilot/actions/${pilot.actions[0].id}`, { status: 'done', revision: pilot.revision })).status, 409, 'set up a real project first');
  assert.equal((await f.pilot('/api/pilot/setup', { projectName: '', startDate: '2027-01-31', revision: pilot.revision })).status, 400);
  let result = await f.pilot('/api/pilot/setup', { projectName: 'Office fit-out', startDate: '2027-01-31', revision: pilot.revision });
  assert.equal(result.status, 200);
  pilot = result.body.pilot;
  assert.equal(pilot.status, 'active');
  assert.equal(pilot.project.name, 'Office fit-out');
  assert.equal(pilot.project.endDate, '2027-04-30', 'three calendar months with end-of-month clamping');
  const previousRevision = pilot.revision;

  result = await f.pilot(`/api/pilot/actions/${pilot.actions[0].id}`, { status: 'done', ownerRole: 'Site lead', dueDate: '2027-02-02', notes: 'Scope recorded and approved.', revision: pilot.revision });
  assert.equal(result.status, 200);
  pilot = result.body.pilot;
  assert.equal(pilot.actions[0].status, 'done');
  assert.equal(pilot.actions[0].ownerRole, 'Site lead');
  assert.equal(pilot.actions[0].notes, 'Scope recorded and approved.');
  assert.equal((await f.pilot(`/api/pilot/actions/${pilot.actions[0].id}`, { status: 'pending', revision: previousRevision })).status, 409, 'stale editor cannot overwrite newer work');
  assert.equal((await f.pilot(`/api/pilot/actions/${pilot.actions[0].id}`, { status: 'invalid-status', revision: pilot.revision })).status, 400);

  result = await f.pilot(`/api/pilot/measures/${pilot.measures[0].id}`, { baseline: 50, actual: 85, unit: '%', notes: 'Approved changes reviewed.', revision: pilot.revision });
  assert.equal(result.status, 200);
  pilot = result.body.pilot;
  assert.equal(pilot.measures[0].baseline, 50);
  assert.equal(pilot.measures[0].actual, 85);
  assert.equal(pilot.measures[0].unit, '%');
  assert.equal((await f.pilot(`/api/pilot/measures/${pilot.measures[0].id}`, { actual: 'not-a-number', revision: pilot.revision })).status, 400);
  assert.equal((await f.pilot(`/api/pilot/measures/${pilot.measures[0].id}`, { actual: 1e13, revision: pilot.revision })).status, 400);
  assert.deepEqual((await f.pilot('/api/pilot')).body.pilot, pilot, 'reload uses persisted owner data');
  assert.deepEqual((await f.owner('/api/session/export')).body.pilot, pilot, 'owner export includes pilot progress');
  const again = (await f.owner('/api/session/confirm', {})).body.pilot;
  assert.equal(again.project.name, 'Office fit-out');
  assert.equal(again.actions[0].status, 'done', 'reconfirming does not reset work');
});

test('pilot cookies isolate businesses and owner deletion revokes access and progress', async () => {
  const a = await confirmAndOpen();
  const b = await confirmAndOpen();
  const pa = (await a.pilot('/api/pilot')).body.pilot;
  const pb = (await b.pilot('/api/pilot')).body.pilot;
  assert.notEqual(pa.businessName, pb.businessName);
  const attempted = (await b.pilot(`/api/pilot?sessionId=${a.sessionId}`)).body.pilot;
  assert.equal(attempted.businessName, pb.businessName, 'query parameters cannot retarget another business');
  const wrongContext = await b.pilot('/api/pilot/setup', { projectName: 'Must not replace another business', startDate: '2027-01-01', revision: pb.revision }, undefined, { 'X-Pilot-Id': a.sessionId });
  assert.equal(wrongContext.status, 409, 'an old tab cannot write through a cookie switched to another business');
  assert.deepEqual((await b.pilot('/api/pilot')).body.pilot, pb, 'wrong-context update does not change the authenticated business');
  const forgedCookie = `${a.sessionId}.${b.pilot.jar.bl_p.split('.').slice(1).join('.')}`;
  assert.equal((await client({ bl_p: forgedCookie })('/api/pilot')).status, 401, 'changing the owner ID invalidates the signed pilot cookie');
  const issued = (await a.owner('/api/session/pilot-link', {})).body;
  assert.equal((await a.owner('/api/session/delete', {})).status, 200);
  assert.equal((await a.pilot('/api/pilot')).status, 401, 'previously valid pilot cookie revoked by owner deletion');
  assert.equal((await client()('/api/pilot/access/redeem', { token: accessToken(issued) })).status, 400);
  assert.equal(await store.getPilot(a.sessionId), null);
  assert.equal(await store.getPilotAccess(a.sessionId), null);
  assert.equal((await b.pilot('/api/pilot')).status, 200, 'another business is unaffected');
});

test('older confirmed plans can obtain a pilot without AI or an email address', async () => {
  const f = await fixture({ confirmed: true, email: false });
  const before = (await store.spend()).all.calls;
  const result = await f.owner('/api/session/pilot-link', {});
  assert.equal(result.status, 200);
  assert.equal(result.body.pilot.status, 'ready');
  assert.equal(result.body.access.email.sent, false);
  assert.ok(result.body.access.email.reason);
  assert.equal((await store.spend()).all.calls, before, 'pilot uses approved plan without another AI call');
  const invalid = await fixture({ withPlan: false });
  assert.equal((await invalid.owner('/api/session/confirm', {})).status, 409);
  assert.equal((await invalid.owner('/api/session/pilot-link', {})).status, 409);
});

test('signed-out access requests do not expose a pilot or bearer token', async () => {
  const f = await fixture({ confirmed: true });
  await f.owner('/api/session/pilot-link', {});
  const existing = await store.getPilotAccess(f.sessionId);
  const known = await client()('/api/pilot/request-access', { email: f.email });
  const unknown = await client()('/api/pilot/request-access', { email: 'no-pilot@example.com' });
  assert.equal(known.status, 200);
  assert.equal(unknown.status, 200);
  assert.deepEqual(known.body, unknown.body, 'email lookup does not enumerate registered businesses');
  assert.equal(known.body.ok, true);
  assert.ok(!JSON.stringify(known.body).includes('token='));
  assert.ok(!known.body.access && !known.body.pilot && !known.body.url);
  const renewed = await store.getPilotAccess(f.sessionId);
  assert.notEqual(renewed.hash, existing.hash, 'a requested new link invalidates the earlier access secret');
  assert.equal((await client()('/api/pilot')).status, 401);
});

test('a requested sign-in link goes to the email the owner confirmed, also when their invitation had none', async () => {
  // A student's test business: a one-use invitation with no email, and the email confirmed with a code at sign-up.
  const { issuePilotAccess } = await import('../server/pilot.js');
  const inv = await store.createInvite({ label: 'TEST – Corner shop', max_sessions: 1, budget_usd: null, expires_at: new Date(Date.now() + 864e5).toISOString(), request_id: null, email: null });
  const s = await store.createSession(store.randomToken(), inv.code, 'Corner shop');
  assert.equal((await issuePilotAccess(s, { businessName: 'Corner shop' }, 'http://localhost')).email.to, undefined, 'no email to send to before one is confirmed');
  await store.updatePilotLogin(s.id, { email: 'owner@corner.example', emailVerifiedAt: new Date().toISOString() });
  assert.equal((await issuePilotAccess(s, { businessName: 'Corner shop' }, 'http://localhost')).email.to, 'owner@corner.example');
});

test('pilot sign-in has its own twelve-hour limit and logout keeps stored progress', async () => {
  const f = await confirmAndOpen();
  const originalNow = Date.now;
  try {
    Date.now = () => Date.parse(f.redemption.body.sessionExpiresAt);
    assert.equal((await f.pilot('/api/pilot')).status, 401, 'absolute pilot sign-in expiry is enforced');
    assert.ok(await store.getPilot(f.sessionId));
  } finally { Date.now = originalNow; }
  const second = await confirmAndOpen();
  assert.equal((await second.pilot('/api/pilot/logout', {})).status, 200);
  assert.equal((await second.pilot('/api/pilot')).status, 401);
  assert.ok(await store.getPilot(second.sessionId), 'logout does not delete business progress');
});

test('pilot address and owner-chosen password: hashed, email-bound, admin can list, link and reset', async () => {
  const f = await confirmAndOpen();
  const details = (await f.pilot('/api/pilot/login-details')).body.login;
  assert.match(details.slug, /^pilot-business-\d+$/);
  assert.equal(details.url, `http://localhost/pilot/${details.slug}`);
  assert.equal(details.hasPassword, false);
  assert.equal(details.email, f.email);
  assert.equal(details.emailLocked, true);
  assert.equal((await f.pilot('/api/pilot/login-details')).body.login.slug, details.slug, 'address is stable');
  assert.equal((await f.pilot('/api/pilot/password', { password: 'short' })).status, 400);
  assert.equal((await f.pilot('/api/pilot/password', { password: 'aaaaaaaaaaaa' })).status, 400);
  const set = await f.pilot('/api/pilot/password', { password: 'green tiles on site', email: 'attacker@example.com' });
  assert.equal(set.status, 200);
  assert.equal(set.body.login.email, f.email, 'registered email cannot be swapped');
  const stored = await store.getPilotLogin(f.sessionId);
  assert.ok(stored.hash.startsWith('s1$') && !stored.hash.includes('green'), 'only a scrypt hash is stored');

  const page = await fetch(`${base}/pilot/${details.slug}`);
  assert.equal(page.status, 200);
  assert.match(await page.text(), /pilot\.js/);

  assert.equal((await client()('/api/pilot/login', { slug: details.slug, email: f.email, password: 'wrong password here' })).status, 401);
  assert.equal((await client()('/api/pilot/login', { slug: details.slug, email: 'someone@example.com', password: 'green tiles on site' })).status, 401, 'password alone is not enough');
  const other = await confirmAndOpen();
  assert.equal((await client()('/api/pilot/login', { slug: (await other.pilot('/api/pilot/login-details')).body.login.slug, email: f.email, password: 'green tiles on site' })).status, 401, 'cannot sign in through another business address');
  const owner = client();
  const ok = await owner('/api/pilot/login', { slug: details.slug, email: f.email.toUpperCase(), password: 'green tiles on site' });
  assert.equal(ok.status, 200);
  assert.equal((await owner('/api/pilot')).body.pilot.id, f.sessionId);
  const noSlug = client();
  assert.equal((await noSlug('/api/pilot/login', { email: f.email, password: 'green tiles on site' })).status, 200, 'pilot.html without an address finds the pilot by email');

  const admin = client();
  assert.equal((await admin('/api/admin/pilots')).status, 401, 'admin only');
  assert.equal((await adminLogin(admin)).status, 200);
  const row = (await admin('/api/admin/pilots')).body.pilots.find(x => x.id === f.sessionId);
  assert.equal(row.login.url, details.url);
  assert.equal(row.login.hasPassword, true);
  assert.ok(row.login.lastSignInAt);
  assert.equal(JSON.stringify(row).includes('s1$'), false, 'admin never receives the hash');
  const link = (await admin(`/api/admin/pilots/${f.sessionId}/link`, {})).body.access;
  assert.ok(new Date(link.expiresAt) - Date.now() > 299000, 'admin recovery link lasts five minutes');
  assert.ok(new Date(link.expiresAt) - Date.now() <= 300000, 'admin recovery follows the owner link expiry policy');
  assert.equal((await client()('/api/pilot/access/redeem', { token: accessToken({ access: link }) })).status, 200);
  assert.equal((await admin(`/api/admin/pilots/${f.sessionId}/reset-password`, {})).status, 200);
  assert.equal((await client()('/api/pilot/login', { slug: details.slug, email: f.email, password: 'green tiles on site' })).status, 401, 'reset password stops working');
  assert.equal((await admin('/api/admin/pilots/not-an-id/link', {})).status, 404);
  const view = (await admin(`/api/admin/pilots/${f.sessionId}/view`, {})).body;
  assert.equal(view.email, undefined, 'view as owner returns no email details');
  assert.ok(new Date(view.expiresAt) - Date.now() <= 120000, 'view as owner link lasts two minutes');
  assert.equal((await client()('/api/pilot/access/redeem', { token: accessToken({ access: view }) })).status, 200, 'view as owner signs in as the owner');
  assert.equal((await client()('/api/pilot/access/redeem', { token: accessToken({ access: view }) })).status, 400, 'view as owner link works once');
  assert.equal((await admin('/api/admin/pilots/not-an-id/view', {})).status, 404);
  assert.equal((await client()('/api/admin/pilots/' + f.sessionId + '/view', {})).status, 401, 'only admins can view as owner');

  assert.equal((await f.owner('/api/session/delete', {})).status, 200);
  assert.equal(await store.pilotIdForSlug(details.slug), null, 'deleting the owner frees the address');
});
