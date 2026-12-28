/* Private from AI (roundtable step 2): synthetic records marked private, and everything
   that would reveal them, never reach AI-bound context, tools, alerts or history. */
import { test } from 'node:test';
import assert from 'node:assert/strict';

Object.assign(process.env, {
  AWS_LAMBDA_FUNCTION_NAME: 'baselattice-ai-exclusion-test',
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
const { loadRodoContext, attentionFor } = await import('../server/rodo-agent.js');
const { contextText } = await import('../server/assistant.js');
const { validate } = await import('../server/workspace.js');
const { aiRecords, hiddenKeys } = await import('../server/ai-privacy.js');

const SECRET = /ZEBRA/i;
const ok = r => { assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body; };

async function seeded() {
  const f = await workspace();
  const p = f.pilot;
  const project = ok(await p('/api/ws/r/project', { name: 'Villa ZEBRA-P', ai_private: true })).record;
  ok(await p('/api/ws/r/task', { title: 'Paint hall ZEBRA-T', project: project.id }));
  const member = ok(await p('/api/ws/r/member', { name: 'Zed ZEBRA-M' })).record;
  ok(await p(`/api/ws/r/member/${member.id}`, { ai_private: true, revision: member.revision }));
  ok(await p('/api/ws/r/task', { title: 'Order paint', assignee: 'Zed ZEBRA-M', assigneeId: member.id }));
  const customer = ok(await p('/api/ws/r/customer', { name: 'Client ZEBRA-C', ai_private: true })).record;
  ok(await p('/api/ws/r/invoice', { customer: 'Client ZEBRA-C', amount: 4000, due: '2026-01-10', status: 'sent' }));
  const invoice = ok(await p('/api/ws/r/invoice', { customer: 'Secret buyer ZEBRA-I', amount: 9000, due: '2026-01-05', status: 'sent', ai_private: true })).record;
  ok(await p(F, { text: 'Invoice ZEBRA-F was disputed.', subject_type: 'invoice', subject_id: invoice.id, field: 'amount', value: 8000 }));
  ok(await p('/api/ws/r/task', { title: 'Public task is visible', due: '2026-01-01' }));
  const decision = ok(await p('/api/ws/decisions', { title: 'Sell ZEBRA-D', kind: 'other', changed: 'Offer ZEBRA-D arrived' })).record;
  ok(await p('/api/ws/ai-private', { type: 'decision', id: decision.id, private: true }));
  await store.addAssistantMessage(f.sessionId, { role: 'user', content: 'Please chase client zebra-c about the payment.' });
  await store.addAssistantMessage(f.sessionId, { role: 'user', content: 'Plain message about paint.' });
  await store.wsCaptureMemory(f.sessionId, 'Owner update about Client ZEBRA-C and the private payment.', 'private-memory-note');
  await store.wsCaptureMemory(f.sessionId, 'Public update about ordering paint.', 'public-memory-note');
  const pilot = await store.getPilot(f.sessionId);
  return { ...f, pilot: p, pilotRecord: pilot, project, member, customer, invoice, decision };
}

test('private items and what reveals them are removed from every AI-bound read', async () => {
  const s = await seeded();
  const data = await loadRodoContext(s.pilotRecord);
  assert.ok(data.records.some(r => SECRET.test(JSON.stringify(r))), 'the owner still sees their private records');
  assert.match(JSON.stringify((await s.pilot('/api/ws/memory')).body), SECRET, 'owner memory keeps original private evidence');
  assert.match(JSON.stringify((await s.pilot('/api/ws/export')).body.memory), SECRET, 'owner export retains private receipts');
  // Weekly check-up prompt.
  const prompt = contextText(s.pilotRecord, data.profile, data.records, '2026-12-10');
  assert.doesNotMatch(prompt, SECRET);
  assert.match(prompt, /Public task is visible/);
  assert.match(prompt, /Order paint/);
  // Rodo's tools, as the assistant and the hourly watch use them.
  const attention = await attentionFor(s.pilotRecord, { context: data });
  assert.ok(attention.alerts.some(a => SECRET.test(JSON.stringify(a))), 'rule checks on our own server still include private items');
  const tools = createRodoTools({ ...data, attention: attention.alerts });
  const reads = [
    await tools.execute('get_workspace_summary', {}),
    await tools.execute('search_workspace_records', { query: 'ZEBRA', limit: 20 }),
    await tools.execute('search_workspace_records', { limit: 20 }),
    await tools.execute('get_workspace_record', { type: 'invoice', id: s.invoice.id }),
    await tools.execute('get_workspace_record', { type: 'project', id: s.project.id }),
    await tools.execute('get_business_facts', { include_history: true, limit: 20 }),
    await tools.execute('get_business_attention', {}),
    await tools.execute('search_business_history', { query: 'ZEBRA' }),
    await tools.execute('search_business_history', { query: 'chase' }),
    await tools.execute('search_business_memory', { query: 'ZEBRA' }),
    await tools.execute('search_business_memory', { limit: 20 }),
  ];
  for (const read of reads) assert.doesNotMatch(JSON.stringify(read), SECRET);
  assert.match(JSON.stringify(reads[2]), /Public task is visible/);
  assert.match(JSON.stringify(await tools.execute('search_business_history', { query: 'paint' })), /Plain message about paint/);
  assert.match(JSON.stringify(await tools.execute('search_business_memory', { query: 'Public update' })), /Public update about ordering paint/);
  assert.ok(!tools.hasRead('invoice', s.invoice.id), 'BaseLattice cannot propose a change to a record it may not read');
});

test('decisions kept private are not sent for suggestions and no credit is used', async () => {
  const s = await seeded();
  const before = (await store.assistantCredits(s.sessionId))?.used ?? 0;
  const r = await s.pilot(`/api/ws/decisions/${s.decision.id}/suggest`, {});
  assert.equal(r.status, 409);
  assert.match(r.body.error, /private from AI/);
  assert.equal((await store.assistantCredits(s.sessionId))?.used ?? 0, before);
});

test('removing a private record does not expose its retained change receipts to AI', async () => {
  const s = await seeded();
  const current = await store.wsGet(s.sessionId, 'invoice', s.invoice.id);
  await store.wsDelete(s.sessionId, 'invoice', current.id, current.revision);
  const data = await loadRodoContext(s.pilotRecord);
  const tools = createRodoTools(data);
  assert.doesNotMatch(JSON.stringify(await tools.execute('search_business_memory', { query: 'ZEBRA-I' })), /ZEBRA-I/);
  assert.match(JSON.stringify((await s.pilot('/api/ws/export')).body.memory), /ZEBRA-I/, 'owner retains the deleted record evidence');
});

test('only the owner can set the flag: AI suggestions cannot, and allowing AI again restores access', async () => {
  assert.throws(() => validate('task', { title: 'x', ai_private: false }), /Unknown field/);
  const s = await seeded();
  const current = (await s.pilot('/api/ws')).body.records.find(r => r.id === s.invoice.id);
  ok(await s.pilot(`/api/ws/r/invoice/${s.invoice.id}`, { ai_private: false, revision: current.revision }));
  const data = await loadRodoContext(s.pilotRecord);
  assert.match(contextText(s.pilotRecord, data.profile, data.records, '2026-12-10'), /ZEBRA-I/);
  // An edit that leaves the flag out keeps it as it was.
  const project = (await s.pilot('/api/ws')).body.records.find(r => r.id === s.project.id);
  const saved = ok(await s.pilot(`/api/ws/r/project/${project.id}`, { notes: 'Renamed later', revision: project.revision })).record;
  assert.equal(saved.ai_private, true);
});

test('hidden keys cover facts, tasks in a private project and decision tasks; names are blanked', () => {
  const rows = [
    { type: 'project', id: 'p1', name: 'P', ai_private: true },
    { type: 'task', id: 't1', title: 'in project', project: 'p1' },
    { type: 'decision', id: 'd1', title: 'D', ai_private: true },
    { type: 'task', id: 't2', title: 'from decision', decisionId: 'd1' },
    { type: 'fact', id: 'f1', subject_type: 'project', subject_id: 'p1' },
    { type: 'member', id: 'm1', name: 'Mo', ai_private: true },
    { type: 'task', id: 't3', title: 'kept', assignee: 'Mo', assigneeId: 'm1' },
    { type: 'customer', id: 'c1', name: 'Acme', ai_private: true },
    { type: 'invoice', id: 'i1', customer: 'acme ', amount: 1 },
  ];
  assert.deepEqual([...hiddenKeys(rows)].sort(), ['customer:c1', 'decision:d1', 'fact:f1', 'member:m1', 'project:p1', 'task:t1', 'task:t2']);
  const visible = aiRecords(rows);
  assert.deepEqual(visible.map(r => r.id), ['t3', 'i1']);
  assert.equal(visible[0].assignee, ''); assert.equal(visible[0].assigneeId, '');
  assert.equal(visible[1].customer, '(private)');
  assert.equal(rows[6].assignee, 'Mo', 'the stored record is not changed');
  const nested = [
    { type: 'fact', id: 'f', subject_type: 'task', subject_id: 't', text: 'Private project detail' },
    { type: 'task', id: 't', project: 'p', title: 'Private task' },
    { type: 'project', id: 'p', ai_private: true, name: 'Private Project' },
  ];
  for (const ordered of [nested, [...nested].reverse()]) {
    assert.deepEqual([...hiddenKeys(ordered)].sort(), ['fact:f', 'project:p', 'task:t']);
    assert.deepEqual(aiRecords(ordered), [], 'dependent privacy is independent of DynamoDB row order');
  }
});
