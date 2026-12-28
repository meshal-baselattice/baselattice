/* Business facts (roundtable step 1): source, status, conflicts, corrections and undo. In-memory, no AI. */
import { test } from 'node:test';
import assert from 'node:assert/strict';

Object.assign(process.env, {
  AWS_LAMBDA_FUNCTION_NAME: 'baselattice-facts-test',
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
const F = '/api/ws/facts';
const { createRodoTools } = await import('../server/rodo-tools.js');

test('interview notes arrive once as facts, and BaseLattice’s own readings wait to be checked', async () => {
  const f = await confirmAndOpen();
  await store.updateSession(f.sessionId, { notes_json: JSON.stringify([
    { id: 'n1', group: 'figure', kind: 'estimate', text: 'About 20 orders a week.', turn: 2 },
    { id: 'n2', group: 'advantage', kind: 'interpretation', text: 'Speed wins the work.', turn: 1 },
    { id: 'n3', group: 'risk', kind: 'unknown', text: 'When the next payment arrives is not confirmed.', turn: 3 },
    { id: 'n4', group: 'understanding', kind: 'fact', text: 'We bake for cafés.', turn: 1, edited: true },
  ]) });
  assert.equal((await f.pilot('/api/ws/setup', { companyName: 'Fact Bakery' })).status, 200);
  const ws = await f.pilot('/api/ws');
  const facts = ws.body.records.filter(r => r.type === 'fact');
  assert.equal(facts.length, 4);
  const by = id => facts.find(x => x.id === `note-${id}`);
  assert.deepEqual([by('n1').kind, by('n1').state], ['estimate', 'owner_reported']);
  assert.deepEqual([by('n2').kind, by('n2').state], ['assumption', 'candidate'], 'BaseLattice’s reading is not a fact the owner gave');
  assert.equal(by('n3').kind, 'unknown');
  assert.equal(by('n4').source_kind, 'interview');
  assert.match(by('n1').source_ref, /answer 2/);
  assert.ok(by('n1').check_by, 'every fact has a check date');
  assert.equal((await f.pilot(`${F}/note-n2/delete`, { revision: by('n2').revision })).status, 200);
  const again = await f.pilot('/api/ws');
  assert.equal(again.body.records.filter(r => r.type === 'fact').length, 3, 'a deleted interview fact does not come back');
});

test('a conflicting value goes to review; confirming applies it to the record only when asked, and undo restores it', async () => {
  const f = await workspace();
  const inv = (await f.pilot('/api/ws/r/invoice', { customer: 'Café Rio', amount: 18500, due: '2026-12-01' })).body.record;
  assert.equal((await f.pilot(F, { text: 'x', subject_type: 'invoice', subject_id: 'nope' })).status, 400, 'unknown record');
  assert.equal((await f.pilot(F, { text: 'x', subject_type: 'invoice', subject_id: inv.id, field: 'secret', value: 1 })).status, 400, 'unknown field');
  assert.equal((await f.pilot(F, { text: 'x', subject_type: 'invoice', subject_id: inv.id, field: 'amount', value: 'lots' })).status, 400, 'value must suit the field');
  assert.equal((await f.pilot(F, { text: 'x', state: 'confirmed' })).status, 400, 'state cannot be set directly');
  const a = await f.pilot(F, { text: 'Invoice is for 18,500.', subject_type: 'invoice', subject_id: inv.id, field: 'amount', value: 18500, source_kind: 'document', source_ref: 'Invoice 212', event_on: '2026-10-26' });
  assert.equal(a.status, 200);
  assert.equal(a.body.record.state, 'source_reported', 'a document says so, but nobody checked yet');
  assert.ok(a.body.record.received_at && a.body.record.event_on === '2026-10-26', 'event date and received time are separate');
  const b = await f.pilot(F, { text: 'Customer says the invoice was 15,000 after a discount.', subject_type: 'invoice', subject_id: inv.id, field: 'amount', value: '15,000', source_kind: 'message', source_ref: 'WhatsApp 8 Dec' });
  assert.equal(b.body.record.state, 'disputed', 'a different value for the same detail is a conflict');
  assert.deepEqual(b.body.record.conflicts, [a.body.record.id]);
  assert.deepEqual(b.body.records.find(r => r.id === a.body.record.id).conflicts, [b.body.record.id], 'both sides know about the conflict');

  const fb = b.body.record;
  const ok = await f.pilot(`${F}/${fb.id}/confirm`, { how: 'checked', apply: true, revision: fb.revision });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.record.state, 'confirmed');
  assert.deepEqual(ok.body.record.conflicts, []);
  assert.equal(ok.body.records.find(r => r.id === inv.id).amount, 15000, 'the record changes only because the owner chose apply');
  const other = ok.body.records.find(r => r.id === a.body.record.id);
  assert.equal(other.state, 'disputed', 'the other side stays visible for review');
  assert.deepEqual(other.conflicts, []);

  const undone = await f.pilot(`${F}/${fb.id}/undo`, { revision: ok.body.record.revision });
  assert.equal(undone.status, 200);
  assert.equal(undone.body.record.state, 'disputed');
  assert.equal(undone.body.records.find(r => r.id === inv.id).amount, 18500, 'undo restores the record when nobody changed it since');
  assert.equal((await f.pilot(`${F}/${fb.id}/undo`, { revision: undone.body.record.revision })).status, 409, 'nothing left to undo');
});

test('a correction keeps the old fact as replaced; undo brings it back. Later and not-right are reversible', async () => {
  const f = await workspace();
  const made = await f.pilot(F, { text: 'Rent is 12,000 a month.', kind: 'estimate' });
  assert.equal(made.body.record.state, 'owner_reported');
  const fact = made.body.record;
  const fixed = await f.pilot(`${F}/${fact.id}/correct`, { text: 'Rent is 13,500 a month from January.', checked: true, revision: fact.revision });
  assert.equal(fixed.status, 200);
  assert.equal(fixed.body.record.supersedes, fact.id);
  assert.equal(fixed.body.record.state, 'confirmed');
  assert.equal(fixed.body.old.state, 'superseded');
  assert.equal(fixed.body.old.superseded_by, fixed.body.record.id);
  assert.equal((await f.pilot(`${F}/${fact.id}/confirm`, { revision: fixed.body.old.revision })).status, 409, 'a replaced fact cannot be confirmed');
  const back = await f.pilot(`${F}/${fact.id}/undo`, { revision: fixed.body.old.revision });
  assert.equal(back.body.record.state, 'owner_reported');
  assert.equal(back.body.records.find(r => r.id === fixed.body.record.id).state, 'rejected', 'the undone correction is kept as history');

  const later = await f.pilot(`${F}/${fact.id}/defer`, { days: 7, revision: back.body.record.revision });
  assert.ok(later.body.record.defer_until > new Date().toISOString().slice(0, 10));
  assert.equal((await f.pilot(`${F}/${fact.id}/defer`, { days: 400, revision: later.body.record.revision })).status, 400);
  const no = await f.pilot(`${F}/${fact.id}/reject`, { revision: later.body.record.revision });
  assert.equal(no.body.record.state, 'rejected');
  const yes = await f.pilot(`${F}/${fact.id}/undo`, { revision: no.body.record.revision });
  assert.equal(yes.body.record.state, 'owner_reported');
});

test('facts are private to each business, and BaseLattice’s lookup keeps their status', async () => {
  const f = await workspace();
  const fact = (await f.pilot(F, { text: 'Funding release of 120,000 is not confirmed.', kind: 'unknown' })).body.record;
  const other = await workspace();
  assert.ok(!(await other.pilot('/api/ws')).body.records.some(r => r.id === fact.id));
  for (const action of ['confirm', 'correct', 'defer', 'reject', 'undo', 'delete']) assert.equal((await other.pilot(`${F}/${fact.id}/${action}`, { text: 'x', revision: fact.revision })).status, 404, action);
  assert.equal((await client()(F, { text: 'x' })).status, 401);
  assert.equal((await f.pilot(`/api/ws/r/fact/${fact.id}`, { text: 'x', revision: fact.revision })).status, 404, 'the generic record route cannot change a fact');
  assert.ok((await f.pilot('/api/ws/export')).body.records.some(r => r.id === fact.id), 'export includes facts');

  const records = (await f.pilot('/api/ws')).body.records;
  const tools = createRodoTools({ pilot: { id: f.sessionId }, records: [...records, { ...fact, id: 'leak', pk: 'S#someone-else' }] });
  const out = await tools.execute('get_business_facts', { to_confirm: true });
  assert.equal(out.total, 1, 'another business’s fact is never returned');
  assert.equal(out.facts[0].kind, 'unknown');
  assert.equal(out.facts[0].state, 'owner_reported');
  assert.equal(out.facts[0].to_confirm, true);
  await assert.rejects(tools.execute('get_business_facts', { surprise: 1 }));
});
