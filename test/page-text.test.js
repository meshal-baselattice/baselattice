/* Page text: the admin uploads new wording as a draft, previews, publishes, and can go back to any
   kept version; pages read the published wording from /api/text, and a preview token shows the draft.
   Run: npm test */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adminLogin } from './admin-login.js';

Object.assign(process.env, {
  AI_MODE: 'mock', TABLE_NAME: '', WORKER_FUNCTION: '', MAIL_FROM: '', GTM_ID: '', META_PIXEL_ID: '',
  ADMIN_PASSWORD: 'page-text-admin-password', SESSION_SECRET: 'p'.repeat(40), PUBLIC_URL: 'http://localhost',
});
const { app } = await import('../server/app.js');
const store = await import('../server/store.js');
const server = app.listen(0, '127.0.0.1');
await new Promise(resolve => server.once('listening', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
test.after(() => server.close());

function client() {
  const jar = {};
  return async (path, body) => {
    const r = await fetch(base + path, { method: body === undefined ? 'GET' : 'POST', headers: { 'Content-Type': 'application/json', Cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ') }, body: body === undefined ? undefined : JSON.stringify(body) });
    for (const c of r.headers.getSetCookie()) { const [kv] = c.split(';'); const i = kv.indexOf('='); jar[kv.slice(0, i)] = kv.slice(i + 1); }
    return { status: r.status, body: await r.json().catch(() => null) };
  };
}

test('page text: draft, publish, keep four earlier versions, restore', async () => {
  const visitor = client(), admin = client();
  assert.equal((await visitor('/api/admin/text')).status, 401, 'admin only');
  assert.equal((await visitor('/api/admin/text/draft', { map: { a: 'b' } })).status, 401);
  await adminLogin(admin);

  let t = (await admin('/api/admin/text')).body;
  assert.deepEqual(t.live, { v: 0, at: null, map: {} });
  assert.equal((await admin('/api/admin/text/publish', {})).status, 409, 'nothing to publish yet');
  assert.equal((await admin('/api/admin/text/draft', { map: 'nope' })).status, 400);

  // Whitespace is tidied; unchanged and empty rows are dropped.
  t = (await admin('/api/admin/text/draft', { map: { ' Get   my free plan ': 'Start free', Same: 'Same', Empty: '' }, note: 'first.csv' })).body;
  assert.deepEqual(t.draft.map, { 'Get my free plan': 'Start free' });
  assert.ok(t.draft.token.length >= 20);
  assert.equal(t.live.v, 0, 'a draft is not live');

  t = (await admin('/api/admin/text/publish', {})).body;
  assert.equal(t.draft, null);
  assert.deepEqual([t.live.v, t.live.map, t.live.note], [1, { 'Get my free plan': 'Start free' }, 'first.csv']);

  for (let i = 2; i <= 6; i++) { await admin('/api/admin/text/draft', { map: { 'Get my free plan': `Start ${i}` } }); t = (await admin('/api/admin/text/publish', {})).body; }
  assert.equal(t.live.v, 6);
  assert.deepEqual(t.history.map(h => h.v), [5, 4, 3, 2], 'the live wording plus the four before it');

  t = (await admin('/api/admin/text/restore', { v: 3 })).body;
  assert.deepEqual([t.live.v, t.live.map['Get my free plan'], t.live.note], [7, 'Start 3', 'Restored version 3']);
  assert.deepEqual(t.history.map(h => h.v), [6, 5, 4, 3]);
  assert.equal((await admin('/api/admin/text/restore', { v: 1 })).status, 404, 'no longer kept');
  t = (await admin('/api/admin/text/restore', { v: 0 })).body;
  assert.deepEqual(t.live.map, {}, 'back to the original wording');

  await admin('/api/admin/text/draft', { map: { Hello: 'Hi' } });
  t = (await admin('/api/admin/text/discard', {})).body;
  assert.equal(t.draft, null);
  assert.equal((await admin('/api/admin/text/draft', { map: { x: 'y'.repeat(2001) } })).status, 400, 'very long text refused');
});

const get = async path => (await fetch(base + path)).json();

test('page text: published wording, and the draft only with its preview token', async () => {
  assert.deepEqual((await get('/api/text')).map, {}, 'back to the original wording');
  await store.setSetting('page_text', { live: { v: 2, at: 'x', map: { 'Get my free plan': 'Start free' } }, draft: { token: 'secret-token-123', at: 'y', map: { 'Get my free plan': 'Begin' } }, history: [], next: 3 });
  assert.deepEqual(await get('/api/text'), { v: 2, map: { 'Get my free plan': 'Start free' } });
  assert.deepEqual(await get('/api/text?preview=secret-token-123'), { v: 'draft-y', map: { 'Get my free plan': 'Begin' }, preview: true });
  assert.deepEqual(await get('/api/text?preview=wrong'), { v: 2, map: { 'Get my free plan': 'Start free' } }, 'a wrong token gets the live wording');
});
