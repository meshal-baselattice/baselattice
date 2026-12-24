/* Daily brief (roundtable step 3): one question a day, rest periods, catch-up after time away. Rules only. */
import { test } from 'node:test';
import assert from 'node:assert/strict';

Object.assign(process.env, {
  AWS_LAMBDA_FUNCTION_NAME: 'baselattice-brief-test',
  AI_MODE: 'mock', TABLE_NAME: '', WORKER_FUNCTION: '', MAIL_FROM: '',
  ADMIN_PASSWORD: 'ws-test-admin-password', SESSION_SECRET: 'p'.repeat(40),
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

async function workspace() {
  const f = await confirmAndOpen();
  assert.equal((await f.pilot('/api/ws/setup', { companyName: 'Late Pay Interiors', currency: 'AED' })).status, 200);
  return f;
}
const { questions, todaysQuestion, catchUp, ownerToday, noteVisit, AWAY_DAYS } = await import('../server/brief.js');
const ok = r => { assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body; };
const T = '2026-12-10';

test('questions are ranked by how soon and how much: decision date, overdue payment, late task, then facts', () => {
  const recs = [
    { type: 'fact', id: 'f1', text: 'Rent is 5,000.', state: 'confirmed', kind: 'statement', check_by: '2026-12-01' },
    { type: 'task', id: 't1', title: 'Send quote', status: 'todo', priority: 'high', due: '2026-12-05' },
    { type: 'task', id: 't2', title: 'Low task', status: 'todo', priority: 'low', due: '2026-12-01' },
    { type: 'invoice', id: 'i1', customer: 'Small Co', amount: 500, due: '2026-12-01', status: 'sent' },
    { type: 'invoice', id: 'i2', customer: 'Big Co', amount: 60000, due: '2026-12-02', status: 'sent', number: '77' },
    { type: 'invoice', id: 'i3', customer: 'Paid Co', amount: 9000, due: '2026-12-01', status: 'paid' },
    { type: 'invoice', id: 'i4', customer: 'Later Co', amount: 9000, due: '2027-01-30', status: 'sent' },
    { type: 'decision', id: 'd1', title: 'Pause work?', status: 'open', decide_by: '2026-12-11' },
  ];
  const q = questions(recs, T);
  assert.deepEqual(q.map(x => x.rid), ['d1', 'i2', 'i1', 't1', 'f1']);
  assert.equal(q[1].text, 'Has Big Co paid invoice 77?');
  assert.match(q[1].why, /due 8 days ago/);
});

test('one question a day; any answer ends the day; rest periods stop repeats; silence changes nothing', () => {
  const recs = [{ type: 'invoice', id: 'i1', customer: 'A', amount: 100, due: '2026-12-01', status: 'sent' }, { type: 'task', id: 't1', title: 'X', status: 'todo', priority: 'high', due: '2026-12-01' }];
  const first = todaysQuestion(recs, {}, T);
  assert.equal(first.question.rid, 'i1'); assert.equal(first.waiting, 1);
  // Not answering: the same question waits, nothing is assumed.
  assert.equal(todaysQuestion(recs, {}, T).question.id, first.question.id);
  const log = [{ id: first.question.id, answer: 'not_yet', on: T }];
  assert.equal(todaysQuestion(recs, { briefLog: log }, T).question, null, 'one a day');
  assert.equal(todaysQuestion(recs, { briefLog: log }, '2026-12-11').question.rid, 't1', 'a "not yet" rests for three days');
  assert.equal(todaysQuestion(recs, { briefLog: log }, '2026-12-13').question.rid, 'i1', 'then it comes back');
});

test('catch-up lists dates that passed while away, and never assumes anything was done', () => {
  const recs = [
    { type: 'task', id: 't1', title: 'Order tiles', status: 'todo', due: '2026-12-04' },
    { type: 'task', id: 't2', title: 'Done task', status: 'done', due: '2026-12-04' },
    { type: 'invoice', id: 'i1', customer: 'Rio', amount: 900, due: '2026-12-06', status: 'sent' },
    { type: 'bill', id: 'b1', supplier: 'Tiles LLC', amount: 300, due: '2026-12-08', status: 'unpaid' },
    { type: 'task', id: 't3', title: 'Before leaving', status: 'todo', due: '2026-11-20' },
  ];
  const c = catchUp(recs, '2026-12-01', T);
  assert.equal(c.days, 9);
  assert.deepEqual(c.items.map(i => i.id), ['t1', 'i1', 'b1']);
  assert.equal(catchUp(recs, '2026-12-09', T), null, 'a short gap needs no catch-up');
  assert.ok(AWAY_DAYS >= 3);
});

test('owner day comes from the browser within a day of the server', () => {
  const now = Date.parse('2026-12-10T22:00:00Z');
  assert.equal(ownerToday('2026-12-11', now), '2026-12-11');
  assert.equal(ownerToday('2027-05-01', now), '2026-12-10');
  assert.equal(ownerToday('nonsense', now), '2026-12-10');
});

test('visits: a gap opens the catch-up once; answers are logged; the card can be dismissed', async () => {
  const f = await workspace();
  const id = f.sessionId;
  let profile = await store.wsProfile(id);
  const t0 = Date.parse('2026-12-01T09:00:00Z');
  profile = await noteVisit(id, profile, t0);
  assert.equal(profile.awayFrom, undefined);
  profile = await noteVisit(id, profile, t0 + 30 * 60e3);
  assert.equal(profile.lastSeenAt, new Date(t0).toISOString(), 'moves at most hourly');
  profile = await noteVisit(id, profile, t0 + 9 * 864e5);
  assert.equal(profile.awayFrom, new Date(t0).toISOString());
  ok(await f.pilot('/api/ws/r/invoice', { customer: 'Rio', amount: 900, due: '2026-12-01', status: 'sent' }));
  const today = new Date().toISOString().slice(0, 10);
  const brief = ok(await f.pilot(`/api/ws/brief?today=${today}`));
  assert.ok(brief.question, 'a question is offered');
  const after = ok(await f.pilot('/api/ws/brief/answer', { id: brief.question.id, answer: 'not_yet', today }));
  assert.equal(after.question, null);
  assert.equal(after.answeredToday.answer, 'not_yet');
  assert.equal((await f.pilot('/api/ws/brief/answer', { id: 'x', answer: 'pay everyone' })).status, 400);
  const inv = (await store.wsList(id)).find(r => r.type === 'invoice');
  assert.equal(inv.status, 'sent', 'answering "not yet" never changes the record');
  ok(await f.pilot('/api/ws/brief/catch-up-seen', {}));
  assert.equal((await store.wsProfile(id)).catchUpSeen, (await store.wsProfile(id)).returnedAt);
});
