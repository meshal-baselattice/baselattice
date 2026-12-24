import { test } from 'node:test';
import assert from 'node:assert/strict';

Object.assign(process.env, {
  AWS_LAMBDA_FUNCTION_NAME: 'baselattice-invite-retry-test',
  AI_MODE: 'mock', TABLE_NAME: '', WORKER_FUNCTION: '', MAIL_FROM: '',
  ADMIN_PASSWORD: 'invite-test-password', SESSION_SECRET: 'i'.repeat(40),
  PUBLIC_URL: 'http://localhost', GTM_ID: '', META_PIXEL_ID: '',
});
const { app } = await import('../server/app.js');
const store = await import('../server/store.js');
const server = app.listen(0, '127.0.0.1');
await new Promise(resolve => server.once('listening', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
test.after(() => server.close());

test('concurrent approvals and retries keep one request, code and delivery attempt', async () => {
  const login = await fetch(base + '/api/admin/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ password: 'invite-test-password' }) });
  const cookie = login.headers.getSetCookie()[0].split(';')[0];
  const requestId = await store.createRequest({ business: 'QA Retry Business', name: 'QA Owner', email: 'qa@example.com' });
  const approve = async id => {
    const response = await fetch(base + '/api/admin/invites', { method: 'POST', headers: { Cookie: cookie, 'Content-Type': 'application/json' }, body: JSON.stringify({ label: 'QA Retry Business', request_id: id }) });
    return { status: response.status, body: await response.json() };
  };
  const responses = await Promise.all(Array.from({ length: 8 }, () => approve(requestId)));
  assert.ok(responses.every(r => r.status === 200));
  assert.equal(new Set(responses.map(r => r.body.code)).size, 1);
  assert.equal(responses.filter(r => !r.body.existing).length, 1, 'only the winning approval attempts email delivery');
  assert.equal((await store.listInvites()).filter(i => i.request_id === requestId).length, 1);
  const retry = await approve(requestId);
  assert.equal(retry.body.existing, true);
  assert.equal(retry.body.code, responses[0].body.code);
  assert.equal((await store.getRequest(requestId)).invite_code, retry.body.code);
  assert.equal((await approve('missing-request')).status, 404);
  const declined = await store.createRequest({ business: 'Declined', name: 'QA', email: 'qa@example.com' });
  await store.updateRequest(declined, { status: 'declined' });
  assert.equal((await approve(declined)).status, 409);
});
