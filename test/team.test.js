/* Teammates in the app (team.js), deleting while signed in, app sessions and the sign-in email index.
   All fixtures are mock/in-memory; no AI, SES or AWS calls. */
import { test } from 'node:test';
import assert from 'node:assert/strict';

Object.assign(process.env, {
  AWS_LAMBDA_FUNCTION_NAME: 'baselattice-team-test',
  AI_MODE: 'mock', TABLE_NAME: '', WORKER_FUNCTION: '', MAIL_FROM: '',
  ADMIN_PASSWORD: 'team-test-admin-password', SESSION_SECRET: 't'.repeat(40),
  PUBLIC_URL: 'http://localhost', GTM_ID: '', META_PIXEL_ID: '',
});
const { app } = await import('../server/app.js');
const store = await import('../server/store.js');
const server = app.listen(0, '127.0.0.1');
await new Promise(resolve => server.once('listening', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
test.after(() => server.close());

let sequence = 0;
function client(cookies = {}, headers = {}) {
  const jar = { ...cookies };
  const ip = `203.0.113.${++sequence}`;
  const request = async (path, body, method) => {
    const response = await fetch(base + path, {
      method: method || (body === undefined ? 'GET' : 'POST'), redirect: 'manual',
      headers: { 'Content-Type': 'application/json', 'CloudFront-Viewer-Address': `${ip}:1234`, Cookie: Object.entries(jar).filter(([, v]) => v).map(([k, v]) => `${k}=${v}`).join('; '), ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const setCookies = response.headers.getSetCookie();
    for (const cookie of setCookies) { const first = cookie.split(';')[0], eq = first.indexOf('='); jar[first.slice(0, eq)] = first.slice(eq + 1); }
    return { status: response.status, body: await response.json().catch(() => null), cookies: setCookies };
  };
  request.jar = jar;
  return request;
}

const plan = name => ({
  business_name: name, one_line: 'Cakes for events.', how_it_makes_money: 'Orders with deposits.',
  strategy: { name: 'Custom cakes', what_you_offer: 'Designs.', why_it_wins: 'Quality.', where_it_can_cost: 'Late changes.' },
  stages: [{ name: 'Bake', what_happens: 'Make it.', value_created: 'Cake.', risk: 'Rework.' }],
  signals: [{ name: 'Late change', watch_for: 'Edits.', act_when: 'Within 3 days.', why_it_matters: 'Rework.', where_to_see_it: 'Messages.' }],
  playbooks: [{ signal: 'Late change', next_move: 'Price it.', owner_role: 'Owner', due: 'Same day', customer_message: 'Please approve.', approved_by: 'Owner', guardrail: 'No unpaid rework.', check_again: 'Next order.', if_it_works: 'Keep.', if_not: 'Review.' }],
  measures: [{ name: 'Rework', kind: 'profit', how_to_measure: 'Count.', starting_point: 'Unknown.' }],
  roles: [{ role: 'Baker', responsibilities: 'Bakes.' }, { role: 'Owner', responsibilities: 'Approves.' }],
  first_workflow: { name: 'Orders to delivery', why_first: 'Most rework.', steps: ['Baker confirms the design.', 'Owner confirms delivery time.'] },
  assumptions: ['Owner confirms dates.'],
});

/* An owner signed in to a set-up workspace with two people, tasks for each, and an invoice. */
async function workspace({ email = true } = {}) {
  const n = ++sequence, name = `Team Bakery ${n}`;
  const invite = await store.createInvite({ label: name, max_sessions: 1, budget_usd: null, expires_at: new Date(Date.now() + 864e5).toISOString(), ...(email && { email: `owner${n}@example.com`, name: 'Owner' }) });
  const token = store.randomToken();
  const session = await store.createSession(token, invite.code);
  await store.addFramework(session.id, 1, JSON.stringify(plan(name)));
  await store.updateSession(session.id, { status: 'framework', business_name: name });
  const planning = client({ bl_s: token });
  assert.equal((await planning('/api/session/review', { version: 1, checks: { 0: 'right' } })).status, 200);
  const confirmed = await planning('/api/session/confirm', {});
  const owner = client();
  assert.equal((await owner('/api/pilot/access/redeem', { token: new URL(confirmed.body.access.url).searchParams.get('token') })).status, 200);
  const pilot = (await owner('/api/pilot')).body.pilot;
  assert.equal((await owner('/api/pilot/setup', { projectName: 'Wedding orders', startDate: '2027-01-04', revision: pilot.revision })).status, 200);
  assert.equal((await owner('/api/ws/setup', { companyName: name, teamSize: '2-5', currency: 'AED' })).status, 200);
  const aisha = (await owner('/api/ws/r/member', { name: 'Aisha Khan', role: 'Baker' })).body.record;
  const omar = (await owner('/api/ws/r/member', { name: 'Omar Ali', role: 'Driver' })).body.record;
  const mine = (await owner('/api/ws/r/task', { title: 'Pipe the roses', assigneeId: aisha.id })).body.record;
  const theirs = (await owner('/api/ws/r/task', { title: 'Collect the van', assigneeId: omar.id })).body.record;
  assert.equal((await owner('/api/ws/r/invoice', { customer: 'Secret Hotel Group', amount: 98765 })).status, 200);
  return { owner, planning, sessionId: session.id, name, aisha, omar, mine, theirs };
}

async function joined(w, member = w.aisha) {
  const invite = await w.owner('/api/pilot/team/invites', { memberId: member.id });
  assert.equal(invite.status, 200);
  const mate = client();
  const join = await mate('/api/pilot/team/join', { code: invite.body.code, agree: true });
  assert.equal(join.status, 200, JSON.stringify(join.body));
  return { mate, code: invite.body.code, invite: invite.body, home: join.body };
}

test('the owner invites a teammate who joins and sees only their own tasks', async () => {
  const w = await workspace();
  const invite = await w.owner('/api/pilot/team/invites', { memberId: w.aisha.id });
  assert.equal(invite.status, 200);
  assert.match(invite.body.code, /^[A-Z0-9]{4}-[A-Z0-9]{4}$/);
  assert.equal(invite.body.url, `http://localhost/join?code=${invite.body.code}`);

  const team = (await w.owner('/api/pilot/team')).body;
  assert.equal(team.members.find(m => m.id === w.aisha.id).access, 'invited');
  assert.equal(team.members.find(m => m.id === w.omar.id).access, 'none');

  const mate = client();
  const check = await mate(`/api/pilot/team/join/check?code=${invite.body.code.toLowerCase()}`);
  assert.deepEqual(check.body, { state: 'ok', business: w.name, name: 'Aisha', role: 'Baker' });
  assert.equal((await mate('/api/pilot/team/join', { code: invite.body.code })).status, 400, 'joining needs consent');
  const join = await mate('/api/pilot/team/join', { code: invite.body.code, agree: true });
  assert.equal(join.status, 200);
  assert.ok(join.cookies.some(c => c.startsWith('bl_m=') && /HttpOnly/i.test(c) && /Max-Age=2592000/.test(c)));
  assert.deepEqual(join.body.tasks.map(t => t.title), ['Pipe the roses']);
  assert.equal(join.body.member.name, 'Aisha Khan');
  assert.equal(join.body.workflow.name, 'Orders to delivery');

  const home = await mate('/api/pilot/member');
  assert.equal(home.status, 200);
  const everything = JSON.stringify(home.body);
  for (const secret of ['Secret Hotel Group', '98765', 'Collect the van', 'Omar']) assert.ok(!everything.includes(secret), `teammate must not see ${secret}`);

  // Signed in as a teammate, the owner's pages refuse (403); Rodo's modules are open to them (staff.test.js).
  for (const path of ['/api/ws', '/api/pilot', '/api/assistant', '/api/pilot/team']) assert.ok([401, 403].includes((await mate(path)).status), `${path} is owner-only`);
  assert.equal((await mate('/api/session')).status, 401, '/api/session is owner-only');

  assert.equal((await client()(`/api/pilot/team/join/check?code=${invite.body.code}`)).body.state, 'used');
  assert.equal((await client()('/api/pilot/team/join', { code: invite.body.code, agree: true })).status, 400, 'codes are single use');
  assert.equal((await w.owner('/api/pilot/team')).body.members.find(m => m.id === w.aisha.id).access, 'joined');
});

test('a teammate changes only the status of their own tasks', async () => {
  const w = await workspace();
  const { mate } = await joined(w);
  assert.equal((await mate(`/api/pilot/member/tasks/${w.mine.id}`, { status: 'done' })).status, 200);
  const task = (await w.owner('/api/ws')).body.records.find(r => r.id === w.mine.id);
  assert.equal(task.status, 'done');
  assert.equal((await mate(`/api/pilot/member/tasks/${w.theirs.id}`, { status: 'done' })).status, 404, 'another person’s task');
  assert.equal((await mate(`/api/pilot/member/tasks/${w.mine.id}`, { title: 'Renamed' })).status, 400, 'only status');
  assert.equal((await mate(`/api/pilot/member/tasks/${w.mine.id}`, {})).status, 400, 'status is required');
  assert.equal((await mate(`/api/pilot/member/tasks/${w.mine.id}`, { status: 'finished' })).status, 400);
  assert.equal((await mate(`/api/pilot/member/tasks/${w.mine.id}`, { status: 'doing', revision: 1 })).status, 409, 'stale revision');
});

test('the daily stand-up: one a day per person, the owner sees everyone’s, a teammate only their own', async () => {
  const w = await workspace();
  const { mate } = await joined(w);
  const { mate: driver } = await joined(w, w.omar);
  const today = new Date().toISOString().slice(0, 10);
  const first = await mate('/api/pilot/member/standup', { date: today, done: 'Iced 40 cupcakes', today: 'Pipe the roses' });
  assert.equal(first.status, 200, JSON.stringify(first.body));
  assert.equal(first.body.standup.name, 'Aisha Khan');
  const again = await mate('/api/pilot/member/standup', { date: today, today: 'Pipe the roses', stuck: 'Out of piping bags' });
  assert.equal(again.status, 200);
  assert.equal(again.body.standup.id, first.body.standup.id, 'the same day updates, not a second stand-up');
  assert.equal(again.body.standup.stuck, 'Out of piping bags');
  assert.equal(again.body.standup.done, '', 'a line left out is cleared');
  assert.equal((await driver('/api/pilot/member/standup', { date: today, done: 'Delivered to the hotel' })).status, 200);

  assert.equal((await mate('/api/pilot/member/standup', { date: today })).status, 400, 'needs at least one line');
  assert.equal((await mate('/api/pilot/member/standup', { date: '2020-01-01', done: 'x' })).status, 400, 'only around today');
  assert.equal((await mate('/api/pilot/member/standup', { date: today, done: 'x', memberId: w.omar.id })).status, 400, 'cannot write for someone else');

  const home = (await mate('/api/pilot/member')).body;
  assert.deepEqual(home.standups.map(s => s.name), ['Aisha Khan'], 'a teammate sees only their own');
  assert.ok(!JSON.stringify(home).includes('Delivered to the hotel'));

  const owners = await w.owner('/api/ws/r/standup', { date: today, done: 'Quoted the wedding', today: 'Call the hotel', name: 'Owner' });
  assert.equal(owners.status, 200, JSON.stringify(owners.body));
  const all = (await w.owner('/api/ws')).body.records.filter(r => r.type === 'standup');
  assert.equal(all.length, 3);
  assert.deepEqual(all.map(r => r.memberId || 'owner').sort(), [w.aisha.id, w.omar.id, 'owner'].sort());
});

test('a note reaches the owner’s BaseLattice, and the teammate sees only its status', async () => {
  const w = await workspace();
  const { mate } = await joined(w);
  assert.equal((await mate('/api/pilot/member/notes', { text: '' })).status, 400);
  assert.equal((await mate('/api/pilot/member/notes', { text: 'Van is late', taskId: w.theirs.id })).status, 404, 'notes can only point at your own tasks');
  const sent = await mate('/api/pilot/member/notes', { text: 'Roses are done, the cake is boxed.', taskId: w.mine.id, now: '2027-01-05T10:00' });
  assert.equal(sent.status, 200, JSON.stringify(sent.body));
  assert.equal(sent.body.note.status, 'read', 'BaseLattice read it (mock AI)');

  const thread = (await w.owner('/api/assistant')).body.messages;
  const line = thread.find(m => m.role === 'user' && m.teamNote);
  assert.equal(line.content, 'Note from Aisha Khan (Baker) about “Pipe the roses”: Roses are done, the cake is boxed.');
  const answer = thread.find(m => m.role === 'assistant' && m.teamNote);
  assert.ok(answer, 'BaseLattice answers the owner');

  const home = (await mate('/api/pilot/member')).body;
  assert.equal(home.notes[0].status, 'read');
  assert.ok(!('reply' in home.notes[0]) && !JSON.stringify(home).includes(answer.content.slice(0, 40)), 'BaseLattice’s reply is for the owner only');
  assert.equal((await w.owner('/api/pilot/team')).body.notes[0].name, 'Aisha Khan');
  const exported = (await w.owner('/api/ws/export')).body.team;
  assert.equal(exported.notes[0].text, 'Roses are done, the cake is boxed.', 'the owner’s download includes teammates’ notes');
  assert.ok(exported.appAccess.some(a => a.member_id === w.aisha.id && a.status === 'joined'));

  const index = answer.actions.findIndex(a => a.state === 'new');
  if (index >= 0) {
    assert.equal((await w.owner('/api/assistant/action', { key: answer.key, index, action: 'apply' })).status, 200);
    assert.equal((await mate('/api/pilot/member')).body.notes[0].status, 'added');
  }
});

test('a note still reaches the owner when BaseLattice has no credits left', async () => {
  const w = await workspace();
  const { mate } = await joined(w);
  await w.owner('/api/assistant');
  const credits = await store.assistantCredits(w.sessionId);
  await store.takeAssistantCredit(w.sessionId, credits.left);
  const sent = await mate('/api/pilot/member/notes', { text: 'Need more boxes.' });
  assert.equal(sent.body.note.status, 'sent');
  const thread = (await w.owner('/api/assistant')).body.messages;
  assert.ok(thread.some(m => m.content === 'Note from Aisha Khan (Baker): Need more boxes.' && m.teamNote));
});

test('revoking, re-inviting, removing the person and leaving all end access', async () => {
  const w = await workspace();
  const first = await joined(w);
  assert.equal((await w.owner(`/api/pilot/team/members/${w.aisha.id}/revoke`, {})).status, 200);
  assert.equal((await first.mate('/api/pilot/member')).status, 401, 'revoked');
  assert.equal((await w.owner('/api/pilot/team')).body.members.find(m => m.id === w.aisha.id).access, 'none');

  // A new phone: joining again signs the old one out.
  const second = await joined(w);
  const third = await joined(w);
  assert.equal((await second.mate('/api/pilot/member')).status, 401, 'older device signed out');
  assert.equal((await third.mate('/api/pilot/member')).status, 200);

  // A newer invitation replaces an unused one.
  const a = (await w.owner('/api/pilot/team/invites', { memberId: w.omar.id })).body.code;
  const b = (await w.owner('/api/pilot/team/invites', { memberId: w.omar.id })).body.code;
  assert.equal((await client()(`/api/pilot/team/join/check?code=${a}`)).body.state, 'invalid');
  assert.equal((await client()(`/api/pilot/team/join/check?code=${b}`)).body.state, 'ok');

  // Expired codes.
  const expired = await store.createTeamInvite(w.sessionId, w.omar.id, -1000);
  assert.equal((await client()(`/api/pilot/team/join/check?code=${expired.code}`)).body.state, 'expired');

  // Leaving deletes the sign-in; the business keeps its records.
  assert.equal((await third.mate('/api/pilot/member/delete', {})).status, 200);
  assert.equal((await third.mate('/api/pilot/member')).status, 401);
  assert.equal(await store.teamAccess(w.sessionId, w.aisha.id), null);

  // Removing the person from the team ends their access.
  const helper = (await w.owner('/api/ws/r/member', { name: 'Sam Lee', role: 'Helper' })).body.record;
  const sam = await joined(w, helper);
  const current = (await w.owner('/api/ws')).body.records.find(r => r.id === helper.id);
  assert.equal((await w.owner(`/api/ws/r/member/${helper.id}/delete`, { revision: current.revision })).status, 200);
  assert.equal((await sam.mate('/api/pilot/member')).status, 401);
  assert.equal((await w.owner('/api/pilot/team/invites', { memberId: helper.id })).status, 404);
});

test('the owner can delete everything while signed in to the workspace', async () => {
  const w = await workspace();
  const { mate } = await joined(w);
  const pending = (await w.owner('/api/pilot/team/invites', { memberId: w.omar.id })).body.code;
  assert.equal((await w.owner('/api/pilot/delete', {})).status, 400, 'needs confirmation');
  const done = await w.owner('/api/pilot/delete', { confirm: 'DELETE' });
  assert.equal(done.status, 200);
  assert.ok(done.cookies.some(c => /^bl_p=;/.test(c)) && done.cookies.some(c => /^bl_s=;/.test(c)));
  assert.equal(await store.getSession(w.sessionId), null);
  assert.equal((await w.owner('/api/pilot')).status, 401);
  assert.equal((await w.planning('/api/session')).status, 401);
  assert.equal((await mate('/api/pilot/member')).status, 401, 'teammates lose access');
  assert.equal(await store.teamInviteByCode(pending), null, 'code lookups are removed');
});

test('the iPhone app stays signed in for 30 days; browsers keep 12 hours', async () => {
  const w = await workspace();
  const login = await w.owner('/api/pilot/login-details');
  await w.owner('/api/pilot/password', { password: 'a long cake phrase' });
  const email = login.body.login.email;
  const web = await client()('/api/pilot/login', { email, password: 'a long cake phrase' });
  assert.ok(web.cookies.some(c => c.startsWith('bl_p=') && /Max-Age=43200/.test(c)));
  const phone = await client({}, { 'X-BL-Client': 'BaseLattice-iOS/1.0.0' })('/api/pilot/login', { email, password: 'a long cake phrase' });
  assert.ok(phone.cookies.some(c => c.startsWith('bl_p=') && /Max-Age=2592000/.test(c)));
});

test('an owner without a registered email can sign in with the email they chose', async () => {
  const w = await workspace({ email: false });
  const email = `chosen${sequence}@example.com`;
  assert.equal((await w.owner('/api/pilot/password', { password: 'another long phrase', email })).status, 200);
  assert.equal((await client()('/api/pilot/login', { email, password: 'another long phrase' })).status, 200, 'no workspace address needed');
  const next = `changed${sequence}@example.com`;
  assert.equal((await w.owner('/api/pilot/password', { password: 'another long phrase', email: next })).status, 200);
  assert.equal(await store.pilotForEmail(email), null, 'the old email no longer points at this workspace');
  assert.equal((await client()('/api/pilot/login', { email: next, password: 'another long phrase' })).status, 200);
  assert.equal((await w.owner('/api/pilot/delete', { confirm: 'DELETE' })).status, 200);
  assert.equal(await store.pilotForEmail(next), null, 'deleting removes the index');
});
