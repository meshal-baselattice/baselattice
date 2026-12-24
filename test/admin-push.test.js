/* BL Admin push alerts (server/admin-push.js): devices, the 5-minute sweep and Apple's token.
   Mock AI, in-memory store, email off, and nothing is sent to Apple. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { adminLogin } from './admin-login.js';

Object.assign(process.env, {
  AI_MODE: 'mock', TABLE_NAME: '', WORKER_FUNCTION: '', MAIL_FROM: '', MAIL_ADMIN_TO: '', ANTHROPIC_ADMIN_KEY: '',
  ADMIN_PASSWORD: 'push-test-admin-password-long', SESSION_SECRET: 's'.repeat(40), PUBLIC_URL: 'http://localhost', GTM_ID: '', META_PIXEL_ID: '',
  APNS_KEY: '', APNS_KEY_ID: '', APNS_TEAM_ID: '',
});
const { app } = await import('../server/app.js');
const push = await import('../server/admin-push.js');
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

const phone = 'ab'.repeat(32), ipad = 'cd'.repeat(32);
const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
const sent = [];
let reply = () => ({ status: 200, reason: '' });
push.setPushSenderForTest(async m => { sent.push(m); return reply(m); });

test('push: off until set up, then each new card goes once to the devices that want its kind', async () => {
  const a = client();
  assert.equal((await a('/api/admin/push')).status, 401, 'admin only');
  await adminLogin(a);

  // Not set up: the app is told, and a sweep reads nothing.
  assert.equal((await a('/api/admin/push')).body.ready, false);
  assert.deepEqual(await push.sendDuePush(), { skipped: 'not set up' });
  assert.equal((await a('/api/admin/push/test', { token: phone })).status, 409);

  Object.assign(process.env, { APNS_KEY: privateKey.export({ type: 'pkcs8', format: 'pem' }).replace(/\n/g, '\\n'), APNS_KEY_ID: 'KEY1234567', APNS_TEAM_ID: 'TEAM123456' });
  assert.deepEqual(await push.sendDuePush(), { skipped: 'no devices' });

  // Something on Home before push started is not news.
  const visitor = client();
  await visitor('/api/access-request', { name: 'Old Lead', email: 'old@example.com', business: 'Before Push Ltd', sector: 'Retail', consent: true });

  assert.equal((await a('/api/admin/push/device', { token: 'not-a-token', kinds: ['request'] })).status, 400);
  const saved = await a('/api/admin/push/device', { token: phone.toUpperCase(), env: 'sandbox', kinds: ['request', 'nonsense'], name: 'iPhone' });
  assert.equal(saved.status, 200);
  assert.equal(saved.body.ready, true);
  await a('/api/admin/push/device', { token: ipad, kinds: ['student'], name: 'iPad' });
  const status = (await a(`/api/admin/push?token=${phone}`)).body;
  assert.equal(status.saved, true);
  assert.equal(status.devices, 2);

  assert.equal((await push.sendDuePush()).sent, 0, 'the request from before is not sent');
  assert.equal(sent.length, 0);

  // A new request: to the phone (it wants requests), not the iPad (students only), and only once.
  await visitor('/api/access-request', { name: 'Sara', email: 'sara@example.com', business: 'Amroud Perfume Souk', sector: 'Retail', consent: true });
  assert.equal((await push.sendDuePush()).sent, 1);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].token, phone);
  assert.equal(sent[0].env, 'sandbox');
  assert.match(sent[0].payload.aps.alert.title, /Amroud Perfume Souk/);
  assert.match(sent[0].payload.href, /^#requests\?record=/);
  assert.equal((await push.sendDuePush()).sent, 0, 'never twice');

  // A closed card is not sent.
  await visitor('/api/access-request', { name: 'Closed', email: 'closed@example.com', business: 'Closed Already', sector: 'Retail', consent: true });
  const card = (await a('/api/admin/feed')).body.cards.find(c => c.title.includes('Closed Already'));
  await a('/api/admin/feed/close', { id: card.id });
  await push.sendDuePush();
  assert.equal(sent.length, 1);

  // The test button, then Apple saying the app is gone: the device is forgotten.
  assert.equal((await a('/api/admin/push/test', { token: phone })).status, 200);
  reply = () => ({ status: 410, reason: 'Unregistered' });
  assert.equal((await a('/api/admin/push/test', { token: phone })).status, 502);
  assert.equal((await a(`/api/admin/push?token=${phone}`)).body.saved, false);

  // Turning alerts off on the iPad removes it.
  await a('/api/admin/push/device/remove', { token: ipad });
  assert.equal((await a('/api/admin/push')).body.devices, 0);
});

test('push: the provider token is an ES256 JWT Apple can check', () => {
  const pem = privateKey.export({ type: 'pkcs8', format: 'pem' });
  push.setPushSenderForTest(async () => ({ status: 200 })); // also clears the cached token
  const jwt = push.apnsJwt({ key: pem, keyId: 'KEY1234567', teamId: 'TEAM123456', now: Date.UTC(2026, 11, 21) });
  const [h, c, s] = jwt.split('.');
  assert.deepEqual(JSON.parse(Buffer.from(h, 'base64url')), { alg: 'ES256', kid: 'KEY1234567' });
  assert.deepEqual(JSON.parse(Buffer.from(c, 'base64url')), { iss: 'TEAM123456', iat: Date.UTC(2026, 11, 21) / 1000 });
  assert.ok(crypto.verify('sha256', Buffer.from(`${h}.${c}`), { key: publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(s, 'base64url')));
});
