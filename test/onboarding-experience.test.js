/* Public lifecycle contracts, synthetic data and mock AI only. */
import { test } from 'node:test';
import assert from 'node:assert/strict';

Object.assign(process.env, {
  AWS_LAMBDA_FUNCTION_NAME: 'onboarding-experience-tests', AI_MODE: 'mock', TABLE_NAME: '', WORKER_FUNCTION: '',
  MAIL_FROM: '', MAIL_ADMIN_TO: '', GTM_ID: '', META_PIXEL_ID: '',
  ADMIN_PASSWORD: 'onboarding-synthetic-test', SESSION_SECRET: 'onboarding-synthetic-secret-'.repeat(2), PUBLIC_URL: 'http://localhost',
});
const { app } = await import('../server/app.js');
// A workspace made before 21 Dec 2026 (plan review, setup form, requirements interview); open-workspace.test.js covers the new way.
(await import('../server/open-workspace.js')).straight.on = false;
const store = await import('../server/store.js');
const { sessionState } = await import('../server/onboarding.js');
const { firstQuestion } = await import('../server/prompts.js');
const server = app.listen(0, '127.0.0.1');
await new Promise(resolve => server.once('listening', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
test.after(() => server.close());

async function owner(label) {
  const token = `onboarding-test-${label}-${store.randomToken(8)}`;
  const invite = await store.createInvite({ label, max_sessions: 1, budget_usd: null });
  const session = await store.createSession(token, invite.code, 'Synthetic Studio');
  const call = async (path, body) => {
    const result = await fetch(base + path, {
      method: body === undefined ? 'GET' : 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: `bl_s=${token}` },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    return { status: result.status, body: await result.json() };
  };
  return { session, call };
}

test('opening is a friendly, easy question about the business, asked once', () => {
  const text = firstQuestion({ name: 'Maya Example', business: 'Synthetic Studio' });
  assert.match(text, /^Hi Maya, I'm BaseLattice\./);
  assert.match(text, /Synthetic Studio: what do you do, and who is it for\?/);
  assert.match(text, /A sentence or two is plenty\./);
  assert.equal((text.match(/\?/g) || []).length, 1);
  assert.ok(text.split(/\s+/).length <= 30, 'short enough to read at a glance');
  assert.match(firstQuestion({}), /^Hi, I'm BaseLattice\. Tell me a bit about your business:/);
});

test('generation state exposes the saved request time without invented work phases', async () => {
  const { session } = await owner('generation-contract');
  const initial = await sessionState(session);
  assert.deepEqual(initial.generation, { status: 'idle', startedAt: null });
  const start = Date.now() - 90000;
  const running = await store.updateSession(session.id, { status: 'generating', gen_started: start });
  const state = await sessionState(running);
  assert.deepEqual(state.generation, { status: 'in_progress', startedAt: new Date(start).toISOString() });
  assert.equal(state.generationError, null);
  const failed = await store.updateSession(session.id, { status: 'interview', gen_error: 'Draft unavailable.' }, [], ['gen_started']);
  assert.deepEqual((await sessionState(failed)).generation, { status: 'failed', startedAt: null });
});

test('skipping cannot unlock draft generation through a different server count', async () => {
  const { call } = await owner('skip-is-not-answer');
  await call('/api/session/consent', { agree: true });
  for (let i = 0; i < 30; i++) assert.equal((await call('/api/session/answer', { skip: true })).status, 200);
  const state = (await call('/api/session')).body;
  assert.equal(state.answers, 0);
  assert.equal(state.canGenerate, false);
  assert.equal(state.turnsLeft, 0, 'the limit does not make unanswered questions look ready');
  const generated = await call('/api/session/generate', {});
  assert.equal(generated.status, 409);
  assert.equal(generated.body.error, 'Please answer a few more questions first (at least 5).');
});

test('three substantive answers with sufficient context can request a first draft', async () => {
  const { session, call } = await owner('progressive-ready');
  await call('/api/session/consent', { agree: true });
  for (const text of ['We fit out clinics for fixed prices.', 'A customer payment moved while supplier bills stayed due.', 'The owner agrees scope and dates with the project lead.']) {
    assert.equal((await call('/api/session/answer', { text })).status, 200);
  }
  await store.updateSession(session.id, { ready: true });
  const before = (await call('/api/session')).body;
  assert.equal(before.canGenerate, true);
  const result = await call('/api/session/generate', {});
  assert.equal(result.status, 200);
  assert.equal(result.body.generation.status, 'in_progress');
  assert.ok(Number.isFinite(Date.parse(result.body.generation.startedAt)));
});

test('the workspace opens with no assumption to tick: the interview is the agreement (21 Dec 2026)', async () => {
  const { session, call } = await owner('approval-guard');
  await store.addFramework(session.id, 1, JSON.stringify({ assumptions: ['The owner approves scope changes.'] }));
  await store.updateSession(session.id, { status: 'framework' });
  const result = await call('/api/session/confirm', {});
  assert.equal(result.status, 200);
  assert.equal(result.body.status, 'confirmed');
  assert.equal((await call('/api/session')).body.framework.confirmed, true);
});

test('onboarding export includes only this business memory and deletion removes it', async () => {
  const a = await owner('memory-export-a'), b = await owner('memory-export-b');
  await store.wsCaptureMemory(a.session.id, 'Our delivery date is still unknown.', 'export-note-a');
  await store.wsCaptureMemory(b.session.id, 'Private note in another business.', 'export-note-b');
  const exported = await a.call('/api/session/export');
  assert.equal(exported.status, 200);
  assert.equal(exported.body.businessMemory.length, 1);
  assert.equal(exported.body.businessMemory[0].text, 'Our delivery date is still unknown.');
  assert.equal(exported.body.businessMemory[0].truthStatus, 'owner_reported');
  assert.equal(exported.body.businessMemory[0].occurredAt, null);
  assert.equal(exported.body.businessMemory[0].fingerprint, undefined);
  assert.equal((await a.call('/api/session/delete', {})).status, 200);
  assert.deepEqual(await store.wsMemoryList(a.session.id), []);
  assert.equal((await store.wsMemoryList(b.session.id)).length, 1);
});

test('phone numbers and emails typed in the setup chat are hidden before they are saved; amounts and dates stay', async () => {
  const { hideContacts } = await import('../server/onboarding.js');
  assert.equal(hideContacts('Call Sara on +971 50 123 4567, 0501234567 or sara@shop.ae'), 'Call Sara on [phone hidden], [phone hidden] or [email hidden]');
  for (const same of ['We made 1,250,000 in 2025 and 120000 in May', 'Since 2024-12-28, 40 orders a week at AED 350.00', 'Open 9-5, 7 days, 2 cities']) assert.equal(hideContacts(same), same);
  const { call } = await owner('hidden-contacts');
  await call('/api/session/consent', { agree: true });
  await call('/api/session/answer', { text: 'My best client is on 050 123 4567.' });
  const state = (await call('/api/session')).body;
  assert.doesNotMatch(JSON.stringify(state), /123 4567/);
  assert.match(state.messages.find(m => m.role === 'user').content, /\[phone hidden\]/);
});

test('the workspace can be made after one answer when BaseLattice is ready, and never from answers that said nothing', async () => {
  const asked = await owner('build-when-asked');
  await asked.call('/api/session/consent', { agree: true });
  await asked.call('/api/session/answer', { text: 'I sell perfume. Build me orders, stock and customers.' });
  await store.updateSession(asked.session.id, { ready: true });
  assert.equal((await asked.call('/api/session')).body.canGenerate, true);
  assert.equal((await asked.call('/api/session/generate', {})).status, 200);
  const noise = await owner('random-typing');
  await noise.call('/api/session/consent', { agree: true });
  for (let i = 0; i < 6; i++) await noise.call('/api/session/answer', { text: 'asdkj qwe' });
  await store.updateSession(noise.session.id, { ready: false, map_json: '{}' });
  assert.equal((await noise.call('/api/session')).body.canGenerate, false);
  assert.equal((await noise.call('/api/session/generate', {})).status, 409);
});

test('BaseLattice says what BaseLattice does not do, in setup and in the workspace, as the website does', async () => {
  const { INTERVIEW_SYSTEM, NOT_DONE, FRAMEWORK_SCHEMA } = await import('../server/prompts.js');
  assert.match(NOT_DONE, /card payments, run payroll, file tax returns/);
  assert.ok(INTERVIEW_SYSTEM.includes(NOT_DONE));
  assert.ok(FRAMEWORK_SCHEMA.required.includes('lists'));
});

test('the business name typed on the ready page names the workspace; a name nobody gave is never filled in', async () => {
  const { call, session } = await owner('business-name');
  await call('/api/session/consent', { agree: true });
  await call('/api/session/answer', { text: 'I sell perfume. Build me orders and stock.' });
  await store.updateSession(session.id, { ready: true, invite_code: null, business_name: 'Your perfume shop' });
  assert.equal((await call('/api/session')).body.nameGiven, false, 'made up by BaseLattice');
  await store.updateSession(session.id, { business_name: 'Perfume' });
  assert.equal((await call('/api/session')).body.nameGiven, true, 'the owner said it');
  assert.equal((await call('/api/session/generate', {})).status, 200);
  for (let i = 0; i < 50 && (await store.getSession(session.id)).status === 'generating'; i++) await new Promise(r => setTimeout(r, 50));
  await call('/api/session/confirm', {});
  // This file keeps the older way of opening a workspace, so it is set up here as the page does today.
  await (await import('../server/workspace.js')).setUpWorkspace(await store.getPilot(session.id));
  const sent = await call('/api/session/details', { business: 'Noor Perfumes', name: 'Noor', email: `noor-${session.id.slice(0, 6)}@example.com` });
  assert.equal(sent.status, 200, JSON.stringify(sent.body));
  assert.equal((await store.getSession(session.id)).business_name, 'Noor Perfumes');
  assert.equal((await store.getPilot(session.id)).businessName, 'Noor Perfumes');
  assert.equal((await store.wsProfile(session.id)).companyName, 'Noor Perfumes');
  const { ensurePilotLogin } = await import('../server/pilot.js');
  assert.match((await ensurePilotLogin(await store.getPilot(session.id))).slug, /^noor-perfumes/);
});
