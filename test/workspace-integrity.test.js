/* Monetary unit integrity and note/receipt persistence, using synthetic tenants. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
Object.assign(process.env, { AWS_LAMBDA_FUNCTION_NAME: 'workspace-integrity-test', AI_MODE: 'mock', TABLE_NAME: '', WORKER_FUNCTION: '', MAIL_FROM: '', ADMIN_PASSWORD: 'synthetic-workspace-test', SESSION_SECRET: 'm'.repeat(40), PUBLIC_URL: 'http://localhost' });
const store = await import('../server/store.js');
async function tenant(currency = 'AED') {
  const session = await store.createSession(store.randomToken(), 'TEST-ONLY');
  await store.wsSaveProfile(session.id, { companyName: 'Synthetic studio', currency, setupDone: true });
  return session.id;
}

test('changing a default cannot reinterpret existing original monetary units', async () => {
  const id = await tenant();
  const invoice = await store.wsCreate(id, { type: 'invoice', customer: 'Synthetic clinic', amount: 10000, status: 'sent' });
  assert.equal(invoice.currency, 'AED');
  await assert.rejects(store.wsSaveProfile(id, { currency: 'INR' }), /recorded amounts use AED/);
  assert.equal((await store.wsProfile(id)).currency, 'AED');
  const stored = await store.wsGet(id, 'invoice', invoice.id);
  assert.equal(stored.amount, 10000); assert.equal(stored.currency, 'AED');
  await assert.rejects(store.wsUpdate(id, 'invoice', invoice.id, { currency: 'INR' }, invoice.revision), /original currency/);
});

test('legacy monetary records keep their pre-change workspace unit', async () => {
  const id = await tenant('INR');
  await store.wsPut(id, { id: 'legacy', type: 'bill', supplier: 'Synthetic supplier', amount: 0, status: 'unpaid' });
  await assert.rejects(store.wsSaveProfile(id, { currency: 'USD' }), /recorded amounts use INR/);
  const legacy = (await store.wsList(id)).find(r => r.id === 'legacy');
  assert.equal(legacy.currency, 'INR'); assert.equal(legacy.amount, 0);
});

test('decision amounts and reviewed results keep their original currency', async () => {
  for (const amount of [{ at_stake: 100 }, { review: { confirmed_amount: 100 }, reviews: [{ confirmed_amount: 100 }] }]) {
    const id = await tenant();
    const decision = await store.wsCreate(id, { type: 'decision', title: 'Synthetic payment decision', ...amount });
    assert.equal(decision.currency, 'AED');
    await assert.rejects(store.wsSaveProfile(id, { currency: 'USD' }), /recorded amounts use AED/);
    assert.equal((await store.wsGet(id, 'decision', decision.id)).currency, 'AED');
  }
});

test('first-money creation and default-currency changes cannot race into a relabelled amount', async () => {
  const id = await tenant();
  const result = await Promise.allSettled([
    store.wsCreate(id, { type: 'invoice', customer: 'C', amount: 10000, status: 'sent' }),
    store.wsSaveProfile(id, { currency: 'USD' }),
  ]);
  assert.ok(result.some(r => r.status === 'fulfilled'));
  const profile = await store.wsProfile(id), records = await store.wsList(id);
  for (const r of records) assert.equal(r.currency, profile.currency);
});

test('assistant record writes retain original currency and one atomic receipt on repeat approval', async () => {
  const id = await tenant();
  const action = { op: 'add', type: 'bill', fields: { supplier: 'Synthetic supplier', amount: 6000, status: 'unpaid' }, state: 'new' };
  const key = await store.addAssistantMessage(id, { role: 'assistant', content: 'Review this bill', actions: [action] });
  const a = await store.applyAssistantAction(id, key, 0, { type: 'bill', data: action.fields });
  const b = await store.applyAssistantAction(id, key, 0, { type: 'bill', data: action.fields });
  assert.equal(a.record.currency, 'AED'); assert.equal(b.existing, true); assert.equal(a.record.id, b.record.id);
  const changes = (await store.wsMemoryList(id)).filter(e => e.recordId === a.record.id);
  assert.equal(changes.length, 1); assert.equal(changes[0].truthStatus, 'recorded_action');
});

test('note retries have one durable effect and operation IDs cannot replace original notes', async () => {
  const id = await tenant();
  const results = await Promise.all([store.wsCaptureMemory(id, 'Customer timing is unknown', 'note-operation-123'), store.wsCaptureMemory(id, 'Customer timing is unknown', 'note-operation-123')]);
  assert.equal(results[0].item.id, results[1].item.id);
  const notes = (await store.wsMemoryList(id)).filter(e => e.kind === 'note');
  assert.equal(notes.length, 1); assert.equal(notes[0].occurredAt, null); assert.equal(notes[0].truthStatus, 'owner_reported');
  await assert.rejects(store.wsCaptureMemory(id, 'Customer paid', 'note-operation-123'), /already used/);
  assert.equal((await store.wsList(id)).length, 0, 'capturing evidence cannot create structured business records');
});

test('memory remains tenant-scoped and closure removes it without recreation', async () => {
  const a = await tenant(), b = await tenant();
  await store.wsCaptureMemory(a, 'Private synthetic note', 'same-operation-123');
  await store.wsCaptureMemory(b, 'Other tenant note', 'same-operation-123');
  assert.deepEqual((await store.wsMemoryList(a)).map(v => v.text), ['Private synthetic note']);
  await store.deleteSession(a);
  assert.equal((await store.wsMemoryList(a)).length, 0);
  await assert.rejects(store.wsCaptureMemory(a, 'Do not recreate deleted tenant', 'another-operation-123'), /deleted/);
  assert.equal((await store.wsMemoryList(a)).length, 0);
  assert.equal((await store.wsMemoryList(b)).length, 1);
});
