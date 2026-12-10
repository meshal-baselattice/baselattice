import { test } from 'node:test';
import assert from 'node:assert/strict';

Object.assign(process.env, { AWS_LAMBDA_FUNCTION_NAME: 'synthetic-review-race', AI_MODE: 'mock', TABLE_NAME: '', MAIL_FROM: '', SESSION_SECRET: 'synthetic-review-secret'.repeat(3) });
const store = await import('../server/store.js');
let sequence = 0;
async function fixture() {
  const session = await store.createSession(`synthetic-review-owner-${++sequence}`, 'SYNTHETIC');
  await store.addFramework(session.id, 1, JSON.stringify({ assumptions: ['Owner approves all changes.'] }));
  await store.updateSession(session.id, { status: 'framework' });
  const fw = (await store.sessionData(session.id)).frameworks[0];
  return { id: session.id, fw };
}

test('a correction committed after the confirmation read prevents stale confirmation', async () => {
  const { id, fw } = await fixture();
  const reviewed = await store.updateFrameworkReview(id, fw, { 0: 'right' });
  assert.equal(reviewed.review_revision, 1);
  const [correction, confirmation] = await Promise.all([
    store.updateFrameworkReview(id, reviewed, { 0: 'change' }),
    store.confirmFrameworkReview(id, reviewed, '2026-12-10T00:00:00.000Z'),
  ]);
  assert.equal(correction.review_revision, 2);
  assert.equal(confirmation, null);
  const stored = (await store.sessionData(id)).frameworks[0];
  assert.deepEqual(stored.review_checks, { 0: 'change' });
  assert.equal(stored.confirmed_at, undefined);
  assert.equal((await store.getSession(id)).status, 'framework');
});

test('confirmation locks the checked framework and preserves its first confirmation time', async () => {
  const { id, fw } = await fixture();
  const reviewed = await store.updateFrameworkReview(id, fw, { 0: 'right' });
  const [confirmation, correction] = await Promise.all([
    store.confirmFrameworkReview(id, reviewed, '2026-12-10T01:00:00.000Z'),
    store.updateFrameworkReview(id, reviewed, { 0: 'change' }),
  ]);
  assert.equal(confirmation.confirmed_at, '2026-12-10T01:00:00.000Z');
  assert.equal(correction, null);
  assert.equal((await store.getSession(id)).status, 'confirmed');
  const again = await store.confirmFrameworkReview(id, confirmation, '2026-12-11T00:00:00.000Z');
  assert.equal(again.confirmed_at, confirmation.confirmed_at);
  assert.equal(await store.updateFrameworkReview(id, confirmation, { 0: 'change' }), null);
});

test('framework review and confirmation require the current version and a live idle session', async () => {
  const { id, fw } = await fixture();
  assert.equal(await store.confirmFrameworkReview(id, fw, new Date().toISOString()), null, 'unreviewed assumptions cannot be confirmed');
  const old = await store.updateFrameworkReview(id, fw, { 0: 'right' });
  await store.addFramework(id, 2, JSON.stringify({ assumptions: ['New version assumption.'] }));
  assert.equal(await store.confirmFrameworkReview(id, old, new Date().toISOString()), null);
  assert.equal(await store.updateFrameworkReview(id, old, { 0: 'right' }), null);
  const current = (await store.sessionData(id)).frameworks.at(-1);
  const reviewed = await store.updateFrameworkReview(id, current, { 0: 'right' });
  await store.updateSession(id, { status: 'generating' });
  assert.equal(await store.confirmFrameworkReview(id, reviewed, new Date().toISOString()), null);
  assert.equal(await store.updateFrameworkReview(id, reviewed, { 0: 'change' }), null);
  await store.deleteSession(id);
  assert.equal(await store.confirmFrameworkReview(id, reviewed, new Date().toISOString()), null);
  assert.equal(await store.updateFrameworkReview(id, reviewed, { 0: 'right' }), null);
  assert.deepEqual((await store.sessionData(id)).frameworks, []);
});
