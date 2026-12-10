/* Retained AI metadata must never preserve exception or prompt text. Mock only. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
Object.assign(process.env, { AWS_LAMBDA_FUNCTION_NAME: 'baselattice-ai-privacy-test', AI_MODE: 'mock', TABLE_NAME: '', WORKER_FUNCTION: '', MAIL_FROM: '', ADMIN_PASSWORD: 'privacy-test-admin-password', SESSION_SECRET: 'a'.repeat(40), PUBLIC_URL: 'http://localhost' });
const { aiErrorMetadata, assistantCall } = await import('../server/ai.js');
const store = await import('../server/store.js');

test('error metadata uses a fixed classification and bounded status, never message or name', () => {
  const err = Object.assign(new Error('Layla at Cedar Fitouts says her private invoice is disputed'), { name: 'Private business details', status: 503 });
  assert.deepEqual(aiErrorMetadata(err), { error: 'ai_request_failed', http_status: 503 });
  assert.deepEqual(aiErrorMetadata({ message: 'private', status: 971501234567 }), { error: 'ai_request_failed' });
});

test('a failed mock AI request persists metadata without its private prompt or exception text', async () => {
  const secret = 'Cedar Fitouts confidential cash balance and owner Layla';
  await assert.rejects(assistantCall({ pilotId: 'privacy-synthetic', purpose: 'assistant', system: 'Test assistant', schema: {}, messages: [{ role: 'user', content: secret }], mock() { throw new Error(secret); } }), /Cedar Fitouts/);
  const row = (await store.callsThisMonth()).find(r => r.session_id === 'privacy-synthetic');
  assert.ok(row);
  assert.equal(row.ok, 0);
  assert.equal(row.error, 'ai_request_failed');
  assert.ok(!JSON.stringify(row).includes('Cedar'));
  assert.ok(!JSON.stringify(row).includes('Layla'));
});
