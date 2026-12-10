/* Transport retries must not duplicate paid AI jobs or cross owner boundaries. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
Object.assign(process.env, { AWS_LAMBDA_FUNCTION_NAME: 'assistant-request-test', AI_MODE: 'mock', TABLE_NAME: '', WORKER_FUNCTION: '', MAIL_FROM: '', ADMIN_PASSWORD: 'synthetic-request-test', SESSION_SECRET: 'i'.repeat(40), PUBLIC_URL: 'http://localhost' });
const store = await import('../server/store.js');
async function tenant(credits = 10) {
  const session = await store.createSession(store.randomToken(), 'TEST-ONLY');
  await store.ensureAssistantCredits(session.id, credits);
  return session.id;
}

test('concurrent retries reserve one job and one credit for one operation', async () => {
  const id = await tenant();
  const jobs = await Promise.all(Array.from({ length: 12 }, () => store.createAssistantJob(id, { text: 'Review the payment date', operationId: 'operation-retry-123', now: '2026-12-10T12:00' }, 1)));
  assert.equal(new Set(jobs.map(v => v.id)).size, 1);
  assert.equal(jobs.filter(v => !v.existing).length, 1);
  assert.deepEqual([(await store.assistantCredits(id)).left, (await store.assistantCredits(id)).used], [9, 1]);
  assert.equal((await store.assistantRequestJob(id, 'operation-retry-123')).id, jobs[0].id);
});

test('completed operations can be recovered with zero credits and cannot rerun', async () => {
  const id = await tenant(1), request = { text: 'One original message', operationId: 'operation-completed-123' };
  const first = await store.createAssistantJob(id, request, 1);
  assert.ok(await store.claimAssistantJob(id, first.id));
  await store.finishAssistantJob(id, first.id, [{ role: 'user', content: request.text }, { role: 'assistant', content: 'One completed answer', actions: [] }]);
  const retry = await store.createAssistantJob(id, request, 1);
  assert.equal(retry.id, first.id); assert.equal(retry.status, 'done'); assert.equal(retry.existing, true);
  assert.equal(await store.claimAssistantJob(id, retry.id), null);
  assert.equal((await store.assistantMessages(id)).length, 2);
  assert.deepEqual([(await store.assistantCredits(id)).left, (await store.assistantCredits(id)).used], [0, 1]);
  assert.equal((await store.getAssistantJob(id, first.id)).request, undefined, 'full request need not remain after completion');
});

test('an operation binds text and cost but keeps the first request clock across retries', async () => {
  const id = await tenant(), operationId = 'operation-original-clock';
  const first = await store.createAssistantJob(id, { text: 'Remind me tomorrow', now: '2026-12-10T23:59', operationId }, 1);
  const retry = await store.createAssistantJob(id, { text: 'Remind me tomorrow', now: '2026-12-11T00:01', operationId }, 1);
  assert.equal(retry.id, first.id);
  assert.equal((await store.getAssistantJob(id, first.id)).request.now, '2026-12-10T23:59');
  await assert.rejects(store.createAssistantJob(id, { text: 'Changed message', operationId }, 1), /already used for another message/);
  await assert.rejects(store.createAssistantJob(id, { text: 'Remind me tomorrow', operationId }, 2), /already used for another message/);
  assert.equal((await store.assistantCredits(id)).used, 1);
});

test('operation IDs are scoped by owner and cannot retrieve another business job', async () => {
  const a = await tenant(), b = await tenant(), operationId = 'same-operation-two-owners';
  const first = await store.createAssistantJob(a, { text: 'Private business message', operationId }, 1);
  assert.equal(await store.assistantRequestJob(b, operationId), null);
  const second = await store.createAssistantJob(b, { text: 'Other business message', operationId }, 1);
  assert.notEqual(first.id, second.id);
  assert.equal((await store.assistantRequestJob(b, operationId)).request.text, 'Other business message');
});

test('failed operations refund once and replay returns failure without taking another credit', async () => {
  const id = await tenant(1), request = { text: 'Synthetic failed request', operationId: 'operation-failed-123' };
  const job = await store.createAssistantJob(id, request, 1);
  const failure = await Promise.all([store.failAssistantJob(id, job.id, 'Synthetic failure'), store.failAssistantJob(id, job.id, 'Synthetic failure retry')]);
  assert.equal(failure.filter(Boolean).length, 1);
  const retry = await store.createAssistantJob(id, request, 1);
  assert.equal(retry.status, 'failed'); assert.equal(retry.id, job.id); assert.equal(retry.existing, true);
  assert.equal((await store.assistantCredits(id)).left, 1);
  const fresh = await store.createAssistantJob(id, { text: request.text, operationId: 'new-operation-after-failure' }, 1);
  assert.notEqual(fresh.id, job.id); assert.equal((await store.assistantCredits(id)).left, 0);
});

test('a rejected busy operation reserves no marker and deleted owners cannot recreate jobs', async () => {
  const id = await tenant(2);
  const first = await store.createAssistantJob(id, { text: 'First request', operationId: 'operation-busy-first' }, 1);
  const busy = await store.createAssistantJob(id, { text: 'Second request', operationId: 'operation-busy-second' }, 1);
  assert.equal(busy, null); assert.equal(await store.assistantRequestJob(id, 'operation-busy-second'), null);
  assert.equal((await store.assistantCredits(id)).left, 1);
  await store.deleteSession(id);
  assert.equal(await store.assistantRequestJob(id, 'operation-busy-first'), null);
  assert.equal(await store.createAssistantJob(id, { text: 'Late request', operationId: 'operation-deleted-owner' }, 1), null);
  assert.equal(await store.getAssistantJob(id, first.id), null);
  assert.equal(await store.activeAssistantJob(id), null);
});
