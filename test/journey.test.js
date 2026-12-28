/* Module journey: Pilot → requirements agreed with Rodo → submitted → preparing → ready → live,
   change requests, and the monthly Rodo allowance. Mock AI, in-memory store. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adminLogin } from './admin-login.js';

Object.assign(process.env, {
  AWS_LAMBDA_FUNCTION_NAME: 'baselattice-journey-test', AI_MODE: 'mock', TABLE_NAME: '', WORKER_FUNCTION: '', MAIL_FROM: '',
  ADMIN_PASSWORD: 'assistant-test-admin-password', SESSION_SECRET: 'a'.repeat(40), PUBLIC_URL: 'http://localhost', GTM_ID: '', META_PIXEL_ID: '',
  ASSISTANT_CREDITS: '3',
});
const { app } = await import('../server/app.js');
// A workspace made before 21 Dec 2026 (plan review, setup form, requirements interview); open-workspace.test.js covers the new way.
(await import('../server/open-workspace.js')).straight.on = false;
const store = await import('../server/store.js');
const { creditPeriod } = await import('../server/assistant.js');
const { setJourneyStage, journeyOf } = await import('../server/journey.js');
const server = app.listen(0, '127.0.0.1');
await new Promise(resolve => server.once('listening', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
test.after(() => server.close());

let n = 0;
function client(jar = {}) {
  const ip = `203.0.113.${++n}`;
  const req = async (path, body) => {
    const r = await fetch(base + path, { method: body === undefined ? 'GET' : 'POST', headers: { 'Content-Type': 'application/json', 'CloudFront-Viewer-Address': `${ip}:1`, Cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ') }, body: body === undefined ? undefined : JSON.stringify(body) });
    for (const c of r.headers.getSetCookie()) { const f = c.split(';')[0]; const i = f.indexOf('='); jar[f.slice(0, i)] = f.slice(i + 1); }
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  return req;
}
const plan = {
  business_name: 'Assist Co', one_line: 'x', how_it_makes_money: 'x',
  strategy: { name: 'x', what_you_offer: 'x', why_it_wins: 'x', where_it_can_cost: 'x' },
  stages: [{ name: 'x', what_happens: 'x', value_created: 'x', risk: 'x' }],
  signals: [{ name: 'Late final payment', watch_for: 'Invoice unpaid after handover', act_when: 'Day 8', why_it_matters: 'Cash', where_to_see_it: 'Invoices' }],
  playbooks: [{ signal: 'Late final payment', next_move: 'Call the client', owner_role: 'Accounts', due: 'Day 8', customer_message: 'x', approved_by: 'Owner', guardrail: 'x', check_again: 'x', if_it_works: 'x', if_not: 'x' }],
  measures: [{ name: 'Days to final payment', kind: 'cash', how_to_measure: 'x', starting_point: 'x' }],
  roles: [{ role: 'Project lead', responsibilities: 'x' }],
  first_workflow: { name: 'Extras approved first', why_first: 'x', steps: ['Project lead prices the extra.', 'Owner approves.'] },
  assumptions: [],
};
async function pilotClient() {
  const invite = await store.createInvite({ label: 'Assist Co', max_sessions: 1, budget_usd: null, expires_at: new Date(Date.now() + 864e5).toISOString(), email: `o${++n}@example.com`, name: 'Owner' });
  const token = store.randomToken();
  const s = await store.createSession(token, invite.code);
  await store.addFramework(s.id, 1, JSON.stringify(plan));
  await store.updateSession(s.id, { status: 'framework', business_name: 'Assist Co' });
  const owner = client({ bl_s: token });
  assert.equal((await owner('/api/session/review', { version: 1, checks: {} })).status, 200);
  const conf = await owner('/api/session/confirm', {});
  const p = client();
  assert.equal((await p('/api/pilot/access/redeem', { token: new URL(conf.body.access.url).searchParams.get('token') })).status, 200);
  return { p, id: s.id, owner };
}


const setup = p => p('/api/ws/setup', { companyName: 'Assist Co', teamSize: '2-5', currency: 'QAR', theme: 'dark', accent: 'green' });

test('a new workspace opens in Pilot and only agreed requirements can be sent', async () => {
  const { p, id } = await pilotClient();
  assert.equal((await setup(p)).status, 200);
  let j = (await p('/api/ws/journey')).body;
  assert.equal(j.journey.stage, 'pilot');
  assert.equal(j.requirements.total, 0);
  assert.match((await p('/api/assistant')).body.messages[0].content, /Tell me the first thing you’d like to keep track of/);
  assert.equal((await p('/api/ws/journey/submit', {})).status, 400, 'nothing agreed yet');
  assert.equal((await p('/api/ws/r/change_request', { title: 'Barcode scan' })).status, 409, 'in Pilot, extras join the setup instead');
  assert.equal((await p('/api/ws/r/requirement', { kind: 'module', title: 'Inventory with low-stock alerts' })).status, 200);
  assert.equal((await p('/api/ws/r/requirement', { kind: 'question', title: 'Which customers have payments due?' })).status, 200);
  const gone = (await p('/api/ws/r/requirement', { kind: 'report', title: 'Old idea', status: 'removed' })).body.record;
  assert.ok(gone);
  j = (await p('/api/ws/journey')).body;
  assert.equal(j.requirements.total, 2, 'removed items are not in the agreed scope');
  assert.equal(j.requirements.groups.find(g => g.kind === 'question').items[0].title, 'Which customers have payments due?');
  assert.equal((await p('/api/ws/journey/start', {})).status, 409, 'cannot start before modules are ready');
  j = (await p('/api/ws/journey/submit', {})).body;
  assert.equal(j.journey.stage, 'submitted');
  assert.equal((await p('/api/ws/journey/submit', {})).status, 409, 'sent once');

  // The team reviews, sends an estimate, then marks modules ready.
  await setJourneyStage(id, { stage: 'preparing', estimateReadyBy: '2027-01-10' });
  await assert.rejects(setJourneyStage(id, { stage: 'preparing' }), /already/);
  await setJourneyStage(id, { stage: 'ready', estimateReadyBy: '2027-01-12' });
  j = (await p('/api/ws/journey')).body;
  assert.equal(j.journey.stage, 'ready');
  assert.equal(j.journey.estimateReadyBy, '2027-01-12');
  assert.ok(j.journey.estimateChangedAt, 'a moved estimate is marked so the owner is told');

  // The free three months start when the owner starts using the modules.
  j = (await p('/api/ws/journey/start', {})).body;
  assert.equal(j.journey.stage, 'live');
  const start = j.journey.activatedAt;
  const d = new Date(`${start}T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() + 3);
  assert.equal(j.journey.freeUntil.slice(0, 7), d.toISOString().slice(0, 7));

  // Once live, a missing feature is a change request: recorded, not promised.
  const cr = await p('/api/ws/r/change_request', { title: 'Barcode scan at the store', kind: 'feature' });
  assert.equal(cr.status, 200);
  assert.equal(cr.body.record.status, 'recorded');
  j = (await p('/api/ws/journey')).body;
  assert.equal(j.changeRequests.length, 1);
});

test('workspaces set up before the journey stay live', async () => {
  const { p, id } = await pilotClient();
  assert.equal((await setup(p)).status, 200);
  await store.wsSaveProfile(id, { journey: null });
  assert.equal(journeyOf(await store.wsProfile(id)).stage, 'live');
  assert.equal((await p('/api/ws/journey/submit', {})).status, 409);
  assert.equal((await p('/api/ws/r/change_request', { title: 'Email invoices' })).status, 200);
});

test('the BaseLattice allowance resets once a month and never below a top-up', async () => {
  const { p, id } = await pilotClient();
  assert.equal((await setup(p)).status, 200);
  let c = (await p('/api/assistant')).body.credits;
  assert.equal(c.left, 3);
  assert.equal(c.monthly, 3);
  await p('/api/assistant', { text: 'hello' });
  await p('/api/assistant', { text: 'hello again' });
  assert.equal((await store.assistantCredits(id)).left, 1);
  // Pretend last month: the next use resets the allowance to the monthly base.
  await store.refreshMonthlyCredits(id, 3, '2000-01');
  await store.takeAssistantCredit(id, 1);
  c = (await p('/api/assistant')).body.credits;
  assert.equal(c.left, 3, 'reset to the monthly base');
  assert.equal((await store.assistantCredits(id)).period, creditPeriod());
  await store.grantAssistantCredits(id, 10, 3);
  await store.refreshMonthlyCredits(id, 3, '2000-02');
  assert.equal((await store.assistantCredits(id)).left, 13, 'a top-up above the base is kept');
});

test('admin sends an estimate, marks ready and answers a change request; BaseLattice tells the owner', async () => {
  const { p, id } = await pilotClient();
  assert.equal((await setup(p)).status, 200);
  const admin = client();
  assert.equal((await adminLogin(admin)).status, 200);
  await p('/api/ws/r/requirement', { kind: 'module', title: 'Inventory' });
  assert.equal((await admin(`/api/admin/pilots/${id}/journey`, { stage: 'preparing', estimateReadyBy: '2027-01-10' })).status, 409, 'not sent yet');
  await p('/api/ws/journey/submit', {});
  const row = (await admin('/api/admin/pilots')).body.pilots.find(x => x.id === id);
  assert.equal(row.journey.stage, 'submitted');
  assert.equal(row.requirements.total, 1);
  assert.equal((await admin(`/api/admin/pilots/${id}/journey`, { stage: 'preparing' })).status, 400, 'an estimate needs a date');
  assert.equal((await admin(`/api/admin/pilots/${id}/journey`, { stage: 'preparing', estimateReadyBy: '2027-01-10', note: 'Two modules.' })).body.journey.stage, 'preparing');
  assert.equal((await admin(`/api/admin/pilots/${id}/estimate`, { estimateReadyBy: '2027-01-15' })).status, 200);
  assert.equal((await admin(`/api/admin/pilots/${id}/journey`, { stage: 'ready' })).body.journey.stage, 'ready');
  const chat = (await p('/api/assistant')).body.messages.map(m => m.content).join('\n');
  assert.match(chat, /ready by 10 January 2027\. Two modules\./);
  assert.match(chat, /new estimated ready date is 15 January 2027/);
  assert.match(chat, /your modules are ready/);
  await p('/api/ws/journey/start', {});
  const cr = (await p('/api/ws/r/change_request', { title: 'Barcode scan' })).body.record;
  const out = (await admin(`/api/admin/pilots/${id}/change-requests/${cr.id}`, { status: 'accepted', estimate: '2 weeks', credit_impact: 'None' })).body;
  assert.equal(out.changeRequests[0].status, 'accepted');
  assert.match((await p('/api/assistant')).body.messages.at(-1).content, /We can do “Barcode scan”\. Estimate: 2 weeks\./);
  assert.equal((await admin(`/api/admin/pilots/${id}/change-requests/${cr.id}`, { status: 'bogus' })).status, 400);
});
