/* Decisions (PO-02): one record from what changed to the reviewed result. In-memory, mock AI. */
import { test } from 'node:test';
import assert from 'node:assert/strict';

Object.assign(process.env, {
  AWS_LAMBDA_FUNCTION_NAME: 'baselattice-decision-test',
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
const D = '/api/ws/decisions';

test('a late payment goes from what changed to a chosen action, Plan B and a reviewed result', async () => {
  const f = await workspace();
  assert.equal((await f.pilot(D, { kind: 'payment_delay' })).status, 400, 'a decision needs a name');
  assert.equal((await f.pilot(D, { title: 'x', kind: 'lawsuit' })).status, 400, 'unknown kind is refused');
  assert.equal((await f.pilot(D, { title: 'x', status: 'closed' })).status, 400, 'status cannot be set directly');
  const made = await f.pilot(D, { title: 'Al Noor is 45 days late', kind: 'payment_delay', changed: 'Customer says payment moves to next month.', changed_on: '2026-12-08' });
  assert.equal(made.status, 200);
  let d = made.body.record;
  assert.equal(d.type, 'decision');
  assert.equal(d.status, 'open');
  assert.equal(d.at_stake_state, 'unknown', 'money at stake starts as not confirmed');

  const edit = async body => { const r = await f.pilot(`${D}/${d.id}`, { ...body, revision: d.revision }); if (r.status === 200) d = r.body.record; return r; };
  assert.equal((await edit({ at_stake: '60,000', at_stake_state: 'confirmed', decide_by: '2026-12-12', goal: 'Keep the customer and protect cash.', limits: 'No more than AED 20,000 of new unpaid work.' })).status, 200);
  assert.equal(d.at_stake, 60000);
  assert.equal((await edit({ at_stake: -5 })).status, 400, 'negative money is refused');
  assert.equal((await edit({ evidence: [{ text: 'Invoice 104 was due on 24 Oct.', date: '2026-10-24', state: 'confirmed', source: 'Invoice' }, { text: 'Funding release next month.', state: 'unknown' }] })).status, 200);
  assert.deepEqual(d.evidence.map(e => e.state), ['confirmed', 'unknown'], 'confirmed facts and unknowns stay separate');
  assert.equal((await edit({ options: [{ title: 'Keep working' }, { title: 'Pause' }, { title: 'Payment plan' }, { title: 'Four' }, { title: 'Five' }] })).status, 400, 'at most four options');

  // Rodo's suggestions use one credit and save nothing until the owner adds them.
  const suggest = await f.pilot(`${D}/${d.id}/suggest`, {});
  assert.equal(suggest.status, 200);
  assert.ok(suggest.body.options.length >= 2 && suggest.body.options.length <= 3);
  assert.ok(suggest.body.options.every(o => o.from === 'rodo' && o.title && o.gains && o.costs));
  assert.equal(typeof suggest.body.creditsLeft, 'number');
  assert.equal((await f.pilot('/api/ws')).body.records.find(r => r.id === d.id).options.length, 0, 'suggestions are not saved by themselves');

  assert.equal((await edit({ options: [suggest.body.options[0], { title: 'Pause new work until a part-payment arrives', gains: 'Limits exposure.', costs: 'May strain the relationship.' }] })).status, 200);
  assert.equal(d.options.length, 2);
  assert.ok(d.options.every(o => /^[a-z0-9]{1,12}$/.test(o.id)), 'options get ids');

  assert.equal((await f.pilot(`${D}/${d.id}/review`, { result: 'resolved', revision: d.revision })).status, 409, 'cannot review before choosing');
  assert.equal((await f.pilot(`${D}/${d.id}/choose`, { option: 'nope', why: 'x', next_text: 'x', revision: d.revision })).status, 400, 'must choose a listed option');
  assert.equal((await f.pilot(`${D}/${d.id}/choose`, { option: d.options[1].id, next_text: 'Call', revision: d.revision })).status, 400, 'the reason is required');
  const chose = await f.pilot(`${D}/${d.id}/choose`, { option: d.options[1].id, why: 'Limits new unpaid work while keeping the customer.', next_text: 'Call the finance manager and agree a date in writing', next_owner: 'Project manager', next_due: '2026-12-11', add_task: true, revision: d.revision });
  assert.equal(chose.status, 200);
  d = chose.body.record;
  assert.equal(d.status, 'decided');
  assert.equal(d.chosen.title, 'Pause new work until a part-payment arrives');
  assert.ok(chose.body.task, 'the next action is added to Tasks');
  assert.equal(chose.body.task.source, 'decision');
  assert.equal(chose.body.task.decisionId, d.id);
  assert.equal(d.next_action.task, chose.body.task.id);

  assert.equal((await edit({ options: [d.options[0]] })).status, 409, 'the chosen option cannot be removed');
  assert.equal((await edit({ plan_b: { switch_when: 'No part-payment by 20 Dec', action: 'Stop work and move the team to the next job', owner: 'Owner', needs: 'Two weeks of salaries in reserve', review_on: '2026-12-20' } })).status, 200);
  assert.equal(d.plan_b.review_on, '2026-12-20');
  assert.equal((await edit({ plan_b: { switch_when: 'x', surprise: 1 } })).status, 400);
  assert.equal((await edit({ accepted_risks: [{ text: 'They may pay late again', reason: 'Long-term customer', limit: '30 days' }] })).status, 200);

  // Finishing the task does not close the decision.
  const t = chose.body.task;
  assert.equal((await f.pilot(`/api/ws/r/task/${t.id}`, { status: 'done', revision: t.revision })).status, 200);
  assert.equal((await f.pilot('/api/ws')).body.records.find(r => r.id === d.id).status, 'decided', 'task done is not the same as money recovered');

  const early = await f.pilot(`${D}/${d.id}/review`, { result: 'too_early', note: 'Promised by 20 Dec.', revision: d.revision });
  assert.equal(early.status, 200);
  d = early.body.record;
  assert.equal(d.status, 'decided', 'too early keeps it open');
  const done = await f.pilot(`${D}/${d.id}/review`, { result: 'partly', note: 'Paid 30,000 on 18 Dec.', confirmed_amount: 30000, revision: d.revision });
  d = done.body.record;
  assert.equal(d.status, 'closed');
  assert.equal(d.review.confirmed_amount, 30000);
  assert.equal(d.reviews.length, 2, 'earlier checks are kept');
  const reopened = await f.pilot(`${D}/${d.id}/reopen`, { revision: d.revision });
  assert.equal(reopened.body.record.status, 'decided');
  assert.equal(reopened.body.record.review, null);

  const exported = await f.pilot('/api/ws/export');
  assert.ok(exported.body.records.some(r => r.type === 'decision' && r.id === d.id), 'export includes decisions');
});

test('decisions are private to each business and use the guarded routes only', async () => {
  const f = await workspace();
  const d = (await f.pilot(D, { title: 'Extra wall for Villa 12', kind: 'extra_work' })).body.record;
  assert.equal((await f.pilot(`/api/ws/r/decision/${d.id}`, { title: 'x', revision: d.revision })).status, 404, 'the generic record route cannot change a decision');
  assert.equal((await f.pilot('/api/ws/r/decision', { title: 'x' })).status, 404);
  assert.equal((await f.pilot(`${D}/${d.id}`, { title: 'Renamed' })).status, 409, 'an edit needs the current revision');
  const other = await workspace();
  assert.ok(!(await other.pilot('/api/ws')).body.records.some(r => r.id === d.id), 'another business cannot see it');
  assert.equal((await other.pilot(`${D}/${d.id}`, { title: 'x', revision: d.revision })).status, 404);
  assert.equal((await other.pilot(`${D}/${d.id}/suggest`, {})).status, 404);
  assert.equal((await other.pilot(`${D}/${d.id}/delete`, { revision: d.revision })).status, 404);
  assert.equal((await client()(D, { title: 'x' })).status, 401, 'signed-out request is refused');
  assert.equal((await f.pilot(`${D}/${d.id}/delete`, { revision: d.revision })).status, 200);
  assert.ok(!(await f.pilot('/api/ws')).body.records.some(r => r.id === d.id));
});
