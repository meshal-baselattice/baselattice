/* Sign in with Apple: an Apple ID opens a business that already exists (by its sign-in email, or by a
   link made in the workspace), never a new one. The tests sign their own tokens with a test key in
   place of Apple's. Run: npm test */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

Object.assign(process.env, {
  AI_MODE: 'mock', TABLE_NAME: '', WORKER_FUNCTION: '', MAIL_FROM: '', GTM_ID: '', META_PIXEL_ID: '',
  ADMIN_PASSWORD: 'apple-admin-pass', SESSION_SECRET: 'a'.repeat(40), PUBLIC_URL: 'https://example.com',
});
const { app } = await import('../server/app.js');
const store = await import('../server/store.js');
const { setAppleKeysForTest } = await import('../server/apple.js');
const server = app.listen(0, '127.0.0.1');
await new Promise(resolve => server.once('listening', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
test.after(() => server.close());

// Apple's signing key, played by a test key.
const apple = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const stranger = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
setAppleKeysForTest([{ ...apple.publicKey.export({ format: 'jwk' }), kid: 'test-kid', alg: 'RS256', use: 'sig' }]);

const b64u = v => Buffer.from(typeof v === 'string' ? v : JSON.stringify(v)).toString('base64url');
function appleToken({ sub, email, verified = true, relay = false, aud = 'com.baselattice.app', iss = 'https://appleid.apple.com', key = apple.privateKey, ageS = 0, nonce = crypto.randomBytes(16).toString('base64url'), claimNonce } = {}) {
  const now = Math.floor(Date.now() / 1000) - ageS;
  const head = b64u({ alg: 'RS256', kid: 'test-kid' });
  const body = b64u({ iss, aud, sub, iat: now, exp: now + 600, nonce: claimNonce ?? crypto.createHash('sha256').update(nonce).digest('hex'),
    ...(email && { email, email_verified: verified ? 'true' : 'false', is_private_email: relay ? 'true' : 'false' }) });
  const sig = crypto.sign('RSA-SHA256', Buffer.from(`${head}.${body}`), key).toString('base64url');
  return { identityToken: `${head}.${body}.${sig}`, nonce };
}

function client() {
  const jar = {};
  return async (path, body) => {
    const r = await fetch(base + path, { method: body === undefined ? 'GET' : 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/json', Cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ') }, body: body === undefined ? undefined : JSON.stringify(body) });
    for (const c of r.headers.getSetCookie()) { const [kv] = c.split(';'); const i = kv.indexOf('='); const v = kv.slice(i + 1); if (v) jar[kv.slice(0, i)] = v; else delete jar[kv.slice(0, i)]; }
    return { status: r.status, body: await r.json().catch(() => null) };
  };
}

// An owner with a confirmed email and a workspace, signed in to it.
async function ownerWithWorkspace(email, name = 'Huda Tiles') {
  const owner = client();
  await owner('/api/session/start', {});
  const { devCode } = (await owner('/api/session/details', { name: 'Huda Saleh', email })).body;
  await owner('/api/session/details/verify', { email, code: devCode });
  const id = (await owner('/api/session')).body.id;
  await store.createPilot(id, { id, businessName: name, actions: [], roles: [], signals: [], measures: [], revision: 1, taskModelVersion: 1 });
  const code = (await owner('/api/session/signin/code', { email })).body.devCode;
  const signed = (await owner('/api/session/signin/verify', { email, code })).body;
  assert.equal(signed.workspace, true);
  return { owner, id, slug: signed.slug };
}

test('a verified Apple email that is the sign-in email opens the workspace, and links the Apple ID', async () => {
  const { id, slug } = await ownerWithWorkspace('mona@example.com');
  const phone = client();
  const signed = await phone('/api/session/apple', appleToken({ sub: 'apple-mona', email: 'Mona@Example.com' }));
  assert.equal(signed.status, 200);
  assert.equal(signed.body.workspace, true);
  assert.equal(signed.body.slug, slug);
  assert.equal((await phone('/api/pilot/apple')).body.linked, true);
  assert.equal((await store.getPilotLogin(id)).apple_sub, 'apple-mona');
  // Later the owner hides their email: the link still opens it.
  const hidden = await client()('/api/session/apple', appleToken({ sub: 'apple-mona', email: 'x1@privaterelay.appleid.com', relay: true }));
  assert.equal(hidden.status, 200);
  assert.equal(hidden.body.slug, slug);
});

test('never a new account: unknown, unverified or relay emails are refused', async () => {
  await ownerWithWorkspace('omar@example.com');
  const no = 'No business uses this Apple ID yet. Sign in with a code sent to your work email, then link Apple in More → Sign in with Apple.';
  for (const t of [
    appleToken({ sub: 'apple-new', email: 'someone@example.com' }),
    appleToken({ sub: 'apple-omar', email: 'omar@example.com', verified: false }),
    appleToken({ sub: 'apple-omar', email: 'omar@example.com', relay: true }),
    appleToken({ sub: 'apple-omar' }),
  ]) {
    const r = await client()('/api/session/apple', t);
    assert.equal(r.status, 400);
    assert.equal(r.body.error, no);
  }
});

test('forged, stale, replayed or foreign tokens are refused', async () => {
  await ownerWithWorkspace('lina@example.com');
  const good = { sub: 'apple-lina', email: 'lina@example.com' };
  const failed = 'Sign in with Apple didn’t work. Try again, or email yourself a code.';
  const cases = [
    appleToken({ ...good, key: stranger.privateKey }),
    appleToken({ ...good, aud: 'com.someone.else' }),
    appleToken({ ...good, iss: 'https://evil.example' }),
    appleToken({ ...good, ageS: 3600 }),
    appleToken({ ...good, claimNonce: 'f'.repeat(64) }),
    { ...appleToken(good), nonce: 'a-different-nonce-value' },
    { identityToken: 'not.a.jwt', nonce: 'x'.repeat(20) },
    {},
  ];
  for (const t of cases) {
    const r = await client()('/api/session/apple', t);
    assert.equal(r.status, 400);
    assert.equal(r.body.error, failed);
  }
  const once = appleToken(good);
  assert.equal((await client()('/api/session/apple', once)).status, 200);
  assert.equal((await client()('/api/session/apple', once)).status, 400, 'a token works once');
});

test('link an Apple ID with a different email in the workspace, then remove it', async () => {
  const { owner, slug } = await ownerWithWorkspace('sami@example.com');
  assert.equal((await client()('/api/pilot/apple')).status, 401, 'only when signed in');
  assert.deepEqual((await owner('/api/pilot/apple')).body, { linked: false, email: null });
  const linked = await owner('/api/pilot/apple', appleToken({ sub: 'apple-sami', email: 'x2@privaterelay.appleid.com', relay: true }));
  assert.deepEqual(linked.body, { linked: true, email: 'x2@privaterelay.appleid.com' });
  const signed = await client()('/api/session/apple', appleToken({ sub: 'apple-sami' }));
  assert.equal(signed.body.slug, slug);

  // One Apple ID, one business.
  const other = await ownerWithWorkspace('rana@example.com', 'Rana Cakes');
  const taken = await other.owner('/api/pilot/apple', appleToken({ sub: 'apple-sami' }));
  assert.equal(taken.status, 409);
  assert.equal((await other.owner('/api/pilot/apple')).body.linked, false);

  assert.deepEqual((await owner('/api/pilot/apple/delete', {})).body, { linked: false, email: null });
  assert.equal((await client()('/api/session/apple', appleToken({ sub: 'apple-sami' }))).status, 400);
  // Free again, so the other business can take it.
  assert.equal((await other.owner('/api/pilot/apple', appleToken({ sub: 'apple-sami' }))).body.linked, true);
});

test('deleting the business frees its Apple ID', async () => {
  const { owner, id } = await ownerWithWorkspace('dana@example.com');
  await owner('/api/pilot/apple', appleToken({ sub: 'apple-dana' }));
  assert.equal(await store.sessionIdForAppleId('apple-dana'), id);
  assert.equal((await owner('/api/pilot/delete', { confirm: 'DELETE' })).status, 200);
  assert.equal(await store.sessionIdForAppleId('apple-dana'), null);
  assert.equal((await client()('/api/session/apple', appleToken({ sub: 'apple-dana' }))).status, 400);
});
