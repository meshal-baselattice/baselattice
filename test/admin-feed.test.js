/* The admin Home feed: what happened, as cards that can be closed and brought back.
   Mock AI, in-memory store, email off. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adminLogin } from './admin-login.js';

Object.assign(process.env, {
  AI_MODE: 'mock', TABLE_NAME: '', WORKER_FUNCTION: '', MAIL_FROM: '', MAIL_ADMIN_TO: '', ANTHROPIC_ADMIN_KEY: '',
  ADMIN_PASSWORD: 'feed-test-admin-password', SESSION_SECRET: 'f'.repeat(40), PUBLIC_URL: 'http://localhost', GTM_ID: '', META_PIXEL_ID: '',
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
    const r = await fetch(base + path, { method: body === undefined ? 'GET' : 'POST', headers: { 'Content-Type': 'application/json', 'CloudFront-Viewer-Address': '198.51.100.78:1', Cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ') }, body: body === undefined ? undefined : JSON.stringify(body) });
    for (const c of r.headers.getSetCookie()) { const f = c.split(';')[0]; const i = f.indexOf('='); jar[f.slice(0, i)] = f.slice(i + 1); }
    return { status: r.status, body: await r.json().catch(() => null) };
  };
}

test('Home feed shows new requests and clients, and closing a card sticks', async () => {
  const a = client();
  assert.equal((await a('/api/admin/feed')).status, 401);
  await adminLogin(a);
  const reqId = await store.createRequest({ name: 'Feed Person', email: 'feed@example.com', business: 'Feed Bakery', sector: 'Food' });
  await store.createSession('feed-test-token-123456789', 'FEED-0001', 'Feed Shop');

  const feed = await a('/api/admin/feed');
  assert.equal(feed.status, 200);
  const request = feed.body.cards.find(c => c.id === `req-${reqId}`);
  assert.ok(request, 'the website request is a card');
  assert.equal(request.kind, 'request');
  assert.match(request.title, /Feed Bakery/);
  assert.equal(request.closed_at, null);
  assert.ok(feed.body.cards.some(c => c.kind === 'client' && /Feed Shop/.test(c.title)), 'the new client is a card');

  assert.equal((await a('/api/admin/feed/close', { id: request.id })).status, 200);
  assert.ok((await a('/api/admin/feed')).body.cards.find(c => c.id === request.id).closed_at, 'closed after closing');

  assert.equal((await a('/api/admin/feed/close', { ids: [request.id], open: true })).status, 200);
  assert.equal((await a('/api/admin/feed')).body.cards.find(c => c.id === request.id).closed_at, null, 'back after bringing it back');

  assert.equal((await a('/api/admin/feed/close', { id: '<script>' })).status, 400);
});
