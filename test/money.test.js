/* Part-payments (roundtable step 4): balances, overpayment, duplicates, write-offs and removal. No AI. */
import { test } from 'node:test';
import assert from 'node:assert/strict';

Object.assign(process.env, {
  AWS_LAMBDA_FUNCTION_NAME: 'baselattice-money-test',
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
const { balance, paidSoFar } = await import('../server/money.js');
const { buildAttention } = await import('../server/rodo-watch.js');
const { createRodoTools } = await import('../server/rodo-tools.js');
const { questions } = await import('../server/brief.js');
const ok = r => { assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body; };
const day = n => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);

test('part-payments reduce the balance; paid only when nothing is left; removal reopens it', async () => {
  const f = await workspace();
  const inv = ok(await f.pilot('/api/ws/r/invoice', { customer: 'Rio', amount: 18500, due: day(-5), number: '212' })).record;
  const P = `/api/ws/payments/invoice/${inv.id}`;
  let out = ok(await f.pilot(P, { amount: 5000, date: day(-2), method: 'bank', revision: inv.revision }));
  assert.equal(out.balance, 13500);
  assert.equal(out.record.status, 'sent', 'still waiting for the rest');
  assert.equal((await f.pilot(P, { amount: 20000, revision: out.record.revision })).status, 400, 'no overpayment');
  const dup = await f.pilot(P, { amount: 5000, date: day(-2), revision: out.record.revision });
  assert.equal(dup.status, 409); assert.equal(dup.body.duplicate, true);
  out = ok(await f.pilot(P, { amount: '13,000', date: day(0), revision: out.record.revision, write_off_rest: true }));
  assert.equal(out.balance, 0);
  assert.equal(out.record.status, 'paid'); assert.equal(out.record.paid_on, day(0));
  assert.equal(out.record.payments.filter(p => p.kind === 'write_off')[0].amount, 500);
  const second = out.record.payments.find(p => p.kind === 'payment' && p.amount === 13000);
  out = ok(await f.pilot(`${P}/remove`, { payment_id: second.id, revision: out.record.revision }));
  assert.equal(out.balance, 13500, 'the write-off made with it goes too');
  assert.equal(out.record.status, 'sent'); assert.equal(out.record.paid_on, null);
  assert.equal((await f.pilot(P, { amount: 1, revision: 0 })).status, 409, 'stale revision is refused');
  assert.equal((await f.pilot(P, { amount: 1, date: day(5), revision: out.record.revision })).status, 400, 'no future dates');
  assert.equal((await f.pilot('/api/ws/payments/task/x', { amount: 1 })).status, 404);
  // An ordinary edit keeps the payments.
  const edited = ok(await f.pilot(`/api/ws/r/invoice/${inv.id}`, { notes: 'Call on Sunday', revision: out.record.revision })).record;
  assert.equal(edited.payments.length, 1);
});

test('bills work the same way', async () => {
  const f = await workspace();
  const bill = ok(await f.pilot('/api/ws/r/bill', { supplier: 'Tiles LLC', amount: 1000, due: day(2) })).record;
  const out = ok(await f.pilot(`/api/ws/payments/bill/${bill.id}`, { amount: 1000, revision: bill.revision }));
  assert.equal(out.record.status, 'paid');
});

test('alerts, BaseLattice and today’s question use the amount left, not the original total', () => {
  const t = day(0);
  const inv = { type: 'invoice', id: 'i1', customer: 'Rio', number: '212', amount: 18500, due: day(-5), status: 'sent', payments: [{ id: 'p', kind: 'payment', amount: 5000, date: day(-2) }] };
  assert.equal(paidSoFar(inv), 5000); assert.equal(balance(inv), 13500);
  assert.equal(balance({ ...inv, status: 'paid' }), 0);
  const att = buildAttention({ pilot: { id: 'x' }, profile: { currency: 'AED' }, records: [inv], now: `${t}T09:00`, limit: 20 });
  const alert = att.alerts.find(a => a.sources?.some(s => s.id === 'i1'));
  assert.match(alert.detail, /13,500.*left to pay of.*18,500/);
  const tools = createRodoTools({ pilot: { id: 'x' }, records: [inv], today: t });
  return tools.execute('get_workspace_record', { type: 'invoice', id: 'i1' }).then(r => {
    assert.equal(r.record?.balance_due ?? r.balance_due, 13500);
    const q = questions([inv], t)[0];
    assert.match(q.text, /paid the rest of invoice 212/);
    assert.equal(q.balance, 13500);
    assert.ok(q.answers.includes('part'));
  });
});
