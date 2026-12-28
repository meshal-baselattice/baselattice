/* Rodo attention, consent, reviewed follow-ups and scheduled work.
   Synthetic tenants, in-memory storage, mock AI, no outgoing email. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { SAMPLE_PLAN } from '../scripts/dev-data.mjs';

Object.assign(process.env, {
  AWS_LAMBDA_FUNCTION_NAME: 'baselattice-rodo-agent-test', AI_MODE: 'mock', TABLE_NAME: '', WORKER_FUNCTION: '', MAIL_FROM: '', MAIL_ADMIN_TO: '',
  ADMIN_PASSWORD: 'rodo-agent-test-admin-password', SESSION_SECRET: 'r'.repeat(40), PUBLIC_URL: 'http://localhost', GTM_ID: '', META_PIXEL_ID: '', ASSISTANT_CREDITS: '100',
});
const { app } = await import('../server/app.js');
// A workspace made before 21 Dec 2026 (plan review, setup form, requirements interview); open-workspace.test.js covers the new way.
(await import('../server/open-workspace.js')).straight.on = false;
const store = await import('../server/store.js');
const agent = await import('../server/rodo-agent.js');
const assistant = await import('../server/assistant.js');
const server = app.listen(0, '127.0.0.1');
await new Promise(resolve => server.once('listening', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
test.after(() => server.close());
let sequence = 0;

function client(initial = {}) {
  const jar = { ...initial };
  const ip = `198.18.0.${++sequence}`;
  return async (path, body) => {
    const response = await fetch(base + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'Content-Type': 'application/json', 'CloudFront-Viewer-Address': `${ip}:1234`, Cookie: Object.entries(jar).map(([key, value]) => `${key}=${value}`).join('; ') },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    for (const cookie of response.headers.getSetCookie()) {
      const first = cookie.split(';')[0], equal = first.indexOf('=');
      jar[first.slice(0, equal)] = first.slice(equal + 1);
    }
    return { status: response.status, body: await response.json().catch(() => null) };
  };
}

async function fixture() {
  const business = `BaseLattice Test ${++sequence}`;
  const invite = await store.createInvite({ label: business, max_sessions: 1, budget_usd: null, expires_at: new Date(Date.now() + 864e5).toISOString(), email: `rodo${sequence}@example.com`, name: 'Owner' });
  const token = store.randomToken(), session = await store.createSession(token, invite.code);
  await store.addFramework(session.id, 1, JSON.stringify({ ...SAMPLE_PLAN, business_name: business }));
  await store.updateSession(session.id, { status: 'framework', business_name: business });
  const owner = client({ bl_s: token });
  const checks = Object.fromEntries(SAMPLE_PLAN.assumptions.map((_, index) => [index, 'right']));
  assert.equal((await owner('/api/session/review', { version: 1, checks })).status, 200);
  const confirmed = await owner('/api/session/confirm', {});
  assert.equal(confirmed.status, 200);
  const p = client();
  assert.equal((await p('/api/pilot/access/redeem', { token: new URL(confirmed.body.access.url).searchParams.get('token') })).status, 200);
  assert.equal((await p('/api/ws/setup', { companyName: business, teamSize: '2-5', currency: 'AED', theme: 'dark', accent: 'mono' })).status, 200);
  const invoice = await p('/api/ws/r/invoice', { customer: `${business} Customer`, number: `INV-${sequence}`, amount: 9000, due: '2020-01-01', status: 'sent' });
  assert.equal(invoice.status, 200);
  return { id: session.id, business, p, owner, invoice: invoice.body.record };
}

const invoiceAlert = (response, record) => response.alerts.find(alert => alert.id === `invoice-overdue-${record.id}` && alert.state === 'open');
const choose = (p, alert, action) => p('/api/assistant/attention/action', { id: alert.id, fingerprint: alert.fingerprint, action });
const at = new Date('2026-12-10T08:00:00.000Z');

test('watch is off by default and requires valid explicit consent and timezone', async () => {
  const f = await fixture();
  const profile = await store.wsProfile(f.id);
  assert.equal(profile.rodoWatchEnabled, false);
  assert.ok(!(await store.rodoWatchIds()).includes(f.id));
  assert.equal((await f.p('/api/ws/profile', { rodoWatchEnabled: 'true' })).status, 400);
  assert.equal((await f.p('/api/ws/profile', { rodoWatchEnabled: true, watchTimeZone: 'Mars/Olympus' })).status, 400);
  assert.equal((await store.wsProfile(f.id)).rodoWatchEnabled, false);
  const enabled = await f.p('/api/ws/profile', { rodoWatchEnabled: true, watchTimeZone: 'Asia/Dubai' });
  assert.equal(enabled.status, 200);
  assert.equal(enabled.body.profile.rodoWatchEnabled, true);
  assert.equal(enabled.body.profile.watchTimeZone, 'Asia/Dubai');
  assert.ok((await store.rodoWatchIds()).includes(f.id));
  assert.equal((await f.p('/api/ws/profile', { rodoWatchEnabled: false })).status, 200);
  assert.ok(!(await store.rodoWatchIds()).includes(f.id));
});

test('attention and its actions are owner scoped', async () => {
  const a = await fixture(), b = await fixture();
  assert.equal((await client()('/api/assistant/attention')).status, 401);
  const response = await a.p('/api/assistant/attention');
  assert.equal(response.status, 200);
  const alert = invoiceAlert(response.body, a.invoice);
  assert.ok(alert);
  assert.ok(!JSON.stringify(response.body).includes(b.invoice.id));
  assert.equal((await choose(client(), alert, 'dismiss')).status, 401);
  assert.equal((await choose(b.p, alert, 'dismiss')).status, 404);
  assert.equal((await choose(b.p, alert, 'prepare')).status, 404);
  assert.equal((await a.p('/api/assistant/attention/action', { id: alert.id, fingerprint: alert.fingerprint, action: 'apply' })).status, 400);
});

test('snooze persists between reads and a material change reopens the alert', async () => {
  const f = await fixture();
  const alert = invoiceAlert((await f.p('/api/assistant/attention')).body, f.invoice);
  assert.equal((await choose(f.p, alert, 'snooze')).status, 200);
  assert.ok((await store.attentionStates(f.id)).some(state => state.alert_id === alert.id));
  const after = await f.p('/api/assistant/attention');
  assert.equal(after.status, 200);
  assert.ok(!invoiceAlert(after.body, f.invoice), 'snoozed issues leave the active list');
  const again = await f.p('/api/assistant/attention');
  assert.ok(!invoiceAlert(again.body, f.invoice), 'a separate request does not reset snooze');
  const changed = await f.p(`/api/ws/r/invoice/${f.invoice.id}`, { revision: f.invoice.revision, amount: 12000 });
  assert.equal(changed.status, 200);
  const reopened = invoiceAlert((await f.p('/api/assistant/attention')).body, f.invoice);
  assert.ok(reopened);
  assert.notEqual(reopened.fingerprint, alert.fingerprint);
  assert.equal((await choose(f.p, reopened, 'dismiss')).status, 200);
  assert.ok(!invoiceAlert((await f.p('/api/assistant/attention')).body, f.invoice));
  assert.equal((await choose(f.p, reopened, 'reopen')).status, 200);
  assert.ok(invoiceAlert((await f.p('/api/assistant/attention')).body, f.invoice));
});

test('concurrent prepare creates one review card and approval creates one follow-up task', async () => {
  const f = await fixture();
  const alert = invoiceAlert((await f.p('/api/assistant/attention')).body, f.invoice);
  assert.equal(alert.proposalAvailable, true);
  const before = (await store.wsList(f.id)).filter(record => record.type === 'task').length;
  const prepared = await Promise.all([choose(f.p, alert, 'prepare'), choose(f.p, alert, 'prepare')]);
  assert.ok(prepared.every(response => response.status === 200));
  const card = prepared[0].body.message;
  assert.ok(card?.key && card.actions.length === 1);
  assert.equal(card.key, prepared[1].body.message.key);
  assert.equal((await store.wsList(f.id)).filter(record => record.type === 'task').length, before, 'preparation does not save records');
  const saved = await Promise.all([f.p('/api/assistant/action', { key: card.key, index: 0, action: 'apply' }), f.p('/api/assistant/action', { key: card.key, index: 0, action: 'apply' })]);
  assert.ok(saved.every(response => response.status === 200));
  assert.equal(saved[0].body.record.id, saved[1].body.record.id);
  assert.equal((await store.wsList(f.id)).filter(record => record.type === 'task').length, before + 1);
  const repeated = await choose(f.p, alert, 'prepare');
  assert.equal(repeated.status, 200);
  assert.equal(repeated.body.message.key, card.key);
  assert.equal(repeated.body.message.actions[0].state, 'done');
});

test('changed or resolved evidence rejects an obsolete follow-up', async () => {
  const f = await fixture();
  const alert = invoiceAlert((await f.p('/api/assistant/attention')).body, f.invoice);
  const changed = await f.p(`/api/ws/r/invoice/${f.invoice.id}`, { revision: f.invoice.revision, amount: 12000 });
  assert.equal(changed.status, 200);
  assert.equal((await choose(f.p, alert, 'prepare')).status, 409, 'a material change requires a fresh review');
  const current = invoiceAlert((await f.p('/api/assistant/attention')).body, f.invoice);
  assert.ok(current);
  assert.equal((await f.p(`/api/ws/r/invoice/${f.invoice.id}`, { revision: changed.body.record.revision, status: 'paid' })).status, 200);
  assert.equal((await choose(f.p, current, 'prepare')).status, 404, 'a resolved condition is no longer an active resource');
  assert.ok(!invoiceAlert((await f.p('/api/assistant/attention')).body, f.invoice));
  assert.equal((await store.assistantMessages(f.id)).filter(message => message.attention_id === alert.id).length, 0);
});

test('an invoice paid after preparation cannot create an obsolete follow-up on approval', async () => {
  const f = await fixture();
  const alert = invoiceAlert((await f.p('/api/assistant/attention')).body, f.invoice);
  const prepared = await choose(f.p, alert, 'prepare');
  assert.equal(prepared.status, 200);
  const card = prepared.body.message;
  const before = (await store.wsList(f.id)).filter(record => record.type === 'task').length;
  assert.equal((await f.p(`/api/ws/r/invoice/${f.invoice.id}`, { revision: f.invoice.revision, status: 'paid' })).status, 200);
  assert.equal((await f.p('/api/assistant/action', { key: card.key, index: 0, action: 'apply' })).status, 409);
  assert.equal((await f.p('/api/assistant/action', { key: card.key, index: 0, action: 'apply' })).status, 409, 'retry still checks the latest source evidence');
  assert.equal((await store.wsList(f.id)).filter(record => record.type === 'task').length, before);
  assert.equal((await store.getAssistantMessage(f.id, card.key)).actions[0].state, 'new');
});

test('planning export includes watch and snooze choices; deletion removes the watch registry', async () => {
  const f = await fixture();
  assert.equal((await f.p('/api/ws/profile', { rodoWatchEnabled: true, watchTimeZone: 'Asia/Dubai' })).status, 200);
  await agent.runRodoWatch(f.id, { at });
  const alert = invoiceAlert((await f.p('/api/assistant/attention')).body, f.invoice);
  assert.equal((await choose(f.p, alert, 'snooze')).status, 200);
  const exported = await f.owner('/api/session/export');
  assert.equal(exported.status, 200);
  assert.equal(exported.body.workspace.profile.rodoWatchEnabled, true);
  assert.equal(exported.body.rodo.watch.last_run_at, at.toISOString());
  const choice = exported.body.rodo.alertChoices.find(state => state.alert_id === alert.id);
  assert.ok(choice);
  assert.equal(choice.fingerprint, alert.fingerprint);
  assert.equal(choice.state, 'snoozed');
  assert.ok(choice.until);
  assert.ok((await store.rodoWatchIds()).includes(f.id));
  assert.equal((await f.owner('/api/session/delete', {})).status, 200);
  assert.ok(!(await store.rodoWatchIds()).includes(f.id));
  assert.equal(await store.rodoWatchState(f.id), null);
  assert.deepEqual(await store.attentionStates(f.id), []);
  assert.equal((await f.owner('/api/session/export')).status, 401);
});

test('a different record changing invalidates weekly and daily cached AI insights', async () => {
  const f = await fixture();
  assert.equal((await f.p('/api/ws/profile', { aiCheckupEnabled: true, rodoWatchEnabled: true, watchTimeZone: 'Asia/Dubai' })).status, 200);
  const bill = await f.p('/api/ws/r/bill', { supplier: 'Synthetic supplier', amount: 1000, status: 'unpaid', due: '2026-12-15' });
  assert.equal(bill.status, 200);
  const pilot = await store.getPilot(f.id), profile = await store.wsProfile(f.id), records = await store.wsList(f.id);
  const fingerprint = agent.workspaceFingerprint(pilot, profile, records);
  const checked = new Date().toISOString();
  const invoice = records.find(record => record.type === 'invoice' && record.id === f.invoice.id);
  const evidence = [{ type: invoice.type, id: invoice.id, revision: invoice.revision || 0, updated_at: invoice.updated_at || '' }];
  const weekly = { id: 'ai-weekly-cross-record', source: 'ai', level: 'warn', title: 'Review payment timing', detail: 'Compare the supplier due date with customer payment dates.', next_step: 'Review the recorded dates.', link: '#money-out' };
  const daily = { ...weekly, id: 'ai-daily-cross-record', fingerprint: 'synthetic-insight-fingerprint', owner: 'Owner', evidence, sources: [{ type: invoice.type, id: invoice.id, label: invoice.customer }] };
  await store.putAlerts(f.id, { checked_at: checked, workspace_fingerprint: fingerprint, alerts: [weekly] });
  await store.saveRodoWatchState(f.id, { last_ai_at: checked, workspace_fingerprint: fingerprint, ai_alerts: [daily] });
  const initialWeekly = await f.p('/api/assistant/alerts'), initialDaily = await f.p('/api/assistant/attention');
  assert.equal(initialWeekly.status, 200); assert.equal(initialDaily.status, 200);
  assert.ok(initialWeekly.body.alerts.some(alert => alert.id === weekly.id));
  assert.ok(initialDaily.body.alerts.some(alert => alert.id === daily.id));
  assert.equal((await f.p(`/api/ws/r/bill/${bill.body.record.id}`, { revision: bill.body.record.revision, amount: 12000 })).status, 200);
  assert.deepEqual(await store.wsGet(f.id, 'invoice', invoice.id), invoice, 'the cited invoice itself did not change');
  const latestWeekly = await f.p('/api/assistant/alerts'), latestDaily = await f.p('/api/assistant/attention');
  assert.equal(latestWeekly.status, 200); assert.equal(latestDaily.status, 200);
  assert.ok(!latestWeekly.body.alerts.some(alert => alert.id === weekly.id), 'weekly analysis must be suppressed after another record changes');
  assert.ok(!latestDaily.body.alerts.some(alert => alert.id === daily.id), 'daily analysis must be suppressed even while its cited invoice remains unchanged');
  assert.ok(latestWeekly.body.alerts.some(alert => alert.source === 'rule'), 'current rule checks remain available');
  assert.ok(invoiceAlert(latestDaily.body, f.invoice), 'the current invoice issue is still visible');
});

test('scheduled watch selects opted-in owners and limits AI review to once daily', async () => {
  const enabled = await fixture(), disabled = await fixture();
  assert.equal((await enabled.p('/api/ws/profile', { rodoWatchEnabled: true, watchTimeZone: 'Asia/Dubai' })).status, 200);
  const ids = [];
  await agent.runScheduledRodoWatch({ invoke: async id => { ids.push(id); } });
  assert.ok(ids.includes(enabled.id));
  assert.ok(!ids.includes(disabled.id));
  const callsBefore = (await store.callsThisMonth()).filter(call => call.purpose === 'checkup' && call.session_id === enabled.id).length;
  const first = await agent.runRodoWatch(enabled.id, { at });
  assert.ok(first);
  const afterFirst = (await store.callsThisMonth()).filter(call => call.purpose === 'checkup' && call.session_id === enabled.id).length;
  assert.equal(afterFirst, callsBefore + 1);
  await agent.runRodoWatch(enabled.id, { at: new Date(at.getTime() + 2 * 3600e3) });
  assert.equal((await store.callsThisMonth()).filter(call => call.purpose === 'checkup' && call.session_id === enabled.id).length, afterFirst);
  await agent.runRodoWatch(enabled.id, { at: new Date(at.getTime() + 25 * 3600e3) });
  assert.equal((await store.callsThisMonth()).filter(call => call.purpose === 'checkup' && call.session_id === enabled.id).length, afterFirst + 1);
});

test('disabled and deleted businesses cannot receive late watch writes', async () => {
  const disabled = await fixture();
  const callsBefore = (await store.callsThisMonth()).length;
  await agent.runRodoWatch(disabled.id, { at });
  assert.equal((await store.callsThisMonth()).length, callsBefore);
  assert.equal(await store.rodoWatchState(disabled.id), null);
  assert.equal((await disabled.p('/api/ws/profile', { rodoWatchEnabled: true, watchTimeZone: 'Asia/Dubai' })).status, 200);
  await store.deleteSession(disabled.id);
  assert.ok(!(await store.rodoWatchIds()).includes(disabled.id));
  await agent.runRodoWatch(disabled.id, { at });
  assert.equal(await store.rodoWatchState(disabled.id), null);
  assert.deepEqual(await store.attentionStates(disabled.id), []);
  assert.deepEqual(await store.assistantMessages(disabled.id), []);
  assert.equal((await store.callsThisMonth()).length, callsBefore);
});

test('queued assistant jobs are claimed once and worker retries cannot duplicate messages', async () => {
  const f = await fixture();
  await store.ensureAssistantCredits(f.id, 100);
  const job = await store.createAssistantJob(f.id, { text: 'add task: Review the supplier delivery', now: '2026-12-10T12:00' }, 1);
  assert.ok(job?.id);
  assert.equal((await store.assistantCredits(f.id)).left, 99);
  assert.equal(typeof assistant.runAssistantJob, 'function');
  await Promise.all([assistant.runAssistantJob(f.id, job.id), assistant.runAssistantJob(f.id, job.id)]);
  assert.equal((await store.getAssistantJob(f.id, job.id)).status, 'done');
  const messages = await store.assistantMessages(f.id);
  assert.equal(messages.filter(message => message.role === 'user' && message.content.includes('Review the supplier delivery')).length, 1);
  assert.equal(messages.filter(message => message.role === 'assistant' && message.actions?.some(action => action.fields?.title === 'Review the supplier delivery')).length, 1);
  assert.equal((await store.wsList(f.id)).filter(record => record.type === 'task' && record.title === 'Review the supplier delivery').length, 0, 'background completion still requires record approval');
  await assistant.runAssistantJob(f.id, job.id);
  assert.equal((await store.assistantMessages(f.id)).length, messages.length);
});

test('concurrent job creation reserves one credit and failed retries refund it once', async () => {
  const f = await fixture();
  await store.ensureAssistantCredits(f.id, 100);
  const requests = await Promise.all([
    store.createAssistantJob(f.id, { text: 'First queued request' }, 1),
    store.createAssistantJob(f.id, { text: 'Parallel queued request' }, 1),
  ]);
  const jobs = requests.filter(Boolean);
  assert.equal(jobs.length, 1, 'only one active job can be reserved for this business');
  const job = jobs[0];
  assert.equal((await store.activeAssistantJob(f.id)).id, job.id);
  let credits = await store.assistantCredits(f.id);
  assert.deepEqual([credits.left, credits.used], [99, 1]);
  const failures = await Promise.all([
    store.failAssistantJob(f.id, job.id, 'Synthetic worker failure.'),
    store.failAssistantJob(f.id, job.id, 'Synthetic retry failure.'),
  ]);
  assert.equal(failures.filter(Boolean).length, 1);
  credits = await store.assistantCredits(f.id);
  assert.deepEqual([credits.left, credits.used], [100, 0]);
  assert.equal((await store.getAssistantJob(f.id, job.id)).status, 'failed');
  assert.equal((await store.getAssistantJob(f.id, job.id)).request, undefined);
  assert.equal(await store.failAssistantJob(f.id, job.id, 'Repeated failure.'), false);
  await assistant.runAssistantJob(f.id, job.id);
  credits = await store.assistantCredits(f.id);
  assert.deepEqual([credits.left, credits.used], [100, 0]);
  assert.deepEqual(await store.assistantMessages(f.id), []);
  const next = await store.createAssistantJob(f.id, { text: 'A new request after failure' }, 1);
  assert.ok(next?.id && next.id !== job.id, 'failure releases the active-job reservation');
  assert.equal(await store.failAssistantJob(f.id, next.id, 'Synthetic cleanup.'), true);
});

test('deletion fences writes from a watch or assistant worker already in flight', async () => {
  const f = await fixture();
  assert.equal((await f.p('/api/ws/profile', { rodoWatchEnabled: true, watchTimeZone: 'Asia/Dubai' })).status, 200);
  await store.ensureAssistantCredits(f.id, 100);
  const job = await store.createAssistantJob(f.id, { text: 'add task: Old worker request' }, 1);
  assert.ok(await store.claimAssistantJob(f.id, job.id));
  assert.equal(await store.claimRodoWatch(f.id, 'last_run_at', '2020-01-01T00:00:00.000Z', at.toISOString()), true);
  await store.deleteSession(f.id);
  const results = await Promise.allSettled([
    store.saveRodoWatchState(f.id, { completed_at: at.toISOString(), ai_alerts: [] }),
    store.setAttentionState(f.id, 'old-alert', { state: 'dismissed', fingerprint: 'old' }),
    store.finishAssistantJob(f.id, job.id, [{ role: 'assistant', content: 'This must never return after deletion.', actions: [] }]),
  ]);
  assert.ok(results.every(result => result.status === 'rejected'), 'all late tenant writes must fail atomically');
  assert.equal(await store.rodoWatchState(f.id), null);
  assert.equal(await store.getAssistantJob(f.id, job.id), null);
  assert.deepEqual(await store.attentionStates(f.id), []);
  assert.deepEqual(await store.assistantMessages(f.id), []);
  assert.ok(!(await store.rodoWatchIds()).includes(f.id));
});
