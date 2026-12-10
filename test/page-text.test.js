/* Page text: pages read the published wording from /api/text; a preview token shows the draft. */
import { test } from 'node:test';
import assert from 'node:assert/strict';

Object.assign(process.env, {
  AI_MODE: 'mock', TABLE_NAME: '', WORKER_FUNCTION: '', MAIL_FROM: '', GTM_ID: '', META_PIXEL_ID: '',
  ADMIN_PASSWORD: 'page-text-admin-password', SESSION_SECRET: 'p'.repeat(40), PUBLIC_URL: 'http://localhost',
});
const { app } = await import('../server/app.js');
const store = await import('../server/store.js');
const server = app.listen(0);
const base = `http://127.0.0.1:${server.address().port}`;
test.after(() => server.close());
const get = async path => (await fetch(base + path)).json();

test('page text: published wording, and the draft only with its preview token', async () => {
  assert.deepEqual(await get('/api/text'), { v: 0, map: {} }, 'nothing published yet');
  await store.setSetting('page_text', { live: { v: 2, at: 'x', map: { 'Get my free plan': 'Start free' } }, draft: { token: 'secret-token-123', at: 'y', map: { 'Get my free plan': 'Begin' } }, history: [], next: 3 });
  assert.deepEqual(await get('/api/text'), { v: 2, map: { 'Get my free plan': 'Start free' } });
  assert.deepEqual(await get('/api/text?preview=secret-token-123'), { v: 'draft-y', map: { 'Get my free plan': 'Begin' }, preview: true });
  assert.deepEqual(await get('/api/text?preview=wrong'), { v: 2, map: { 'Get my free plan': 'Start free' } }, 'a wrong token gets the live wording');
});
