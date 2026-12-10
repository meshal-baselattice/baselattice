import { test } from 'node:test';
import assert from 'node:assert/strict';

Object.assign(process.env, { AWS_LAMBDA_FUNCTION_NAME: 'synthetic-store-lists', AI_MODE: 'mock', TABLE_NAME: '', MAIL_FROM: '', SESSION_SECRET: 'synthetic-store-secret'.repeat(3) });
const store = await import('../server/store.js');

test('explicit complete-list mode retains records beyond the admin preview cap', async () => {
  for (let i = 0; i < 205; i++) {
    await store.createRequest({ name: `Synthetic ${i}`, email: `owner${i}@example.com`, business: `Business ${i}` });
    const invite = await store.createInvite({ label: `Invite ${i}`, max_sessions: 1 });
    await store.createSession(`synthetic-list-owner-${i}`, invite.code);
    await store.createImportRequest({ session_id: `synthetic-${i}`, systems: 'Excel' });
  }
  for (const list of [store.listRequests, store.listInvites, store.listSessions, store.listImportRequests]) {
    assert.equal((await list()).length, 200);
    assert.equal((await list(null)).length, 205);
  }
  const invitation = (await store.listInvites())[0];
  await store.updateInviteDelivery(invitation.code, { sent: false, to: 'synthetic@example.com', reason: 'Synthetic delivery unavailable.' });
  const stored = await store.getInvite(invitation.code);
  assert.equal(stored.delivery.sent, false); assert.equal(stored.delivery.to, 'synthetic@example.com');
  assert.ok(Number.isFinite(Date.parse(stored.delivery.at)));
});

test('complete assistant export does not truncate at the old one-thousand-message limit', async () => {
  const owner = await store.createSession('synthetic-export-owner', 'SYNTHETIC');
  for (let i = 0; i < 1005; i++) await store.addAssistantMessage(owner.id, { role: i % 2 ? 'assistant' : 'user', content: `Synthetic message ${i}` });
  assert.equal((await store.assistantMessages(owner.id)).length, 60);
  const all = await store.assistantMessages(owner.id, null);
  assert.equal(all.length, 1005);
  assert.equal(all[0].content, 'Synthetic message 0');
  assert.equal(all.at(-1).content, 'Synthetic message 1004');
});
