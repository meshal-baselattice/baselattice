/* Passkeys: the owner adds one while signed in to the workspace, then signs in with it on another
   device (no email, no code). A software authenticator stands in for the phone. Run: npm test */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

Object.assign(process.env, {
  AI_MODE: 'mock', TABLE_NAME: '', WORKER_FUNCTION: '', MAIL_FROM: '', GTM_ID: '', META_PIXEL_ID: '',
  ADMIN_PASSWORD: 'passkeys-admin-pass', SESSION_SECRET: 'k'.repeat(40), PUBLIC_URL: 'https://example.com',
});
const { app } = await import('../server/app.js');
const store = await import('../server/store.js');
const { cborDecode } = await import('../server/passkeys.js');
const server = app.listen(0, '127.0.0.1');
await new Promise(resolve => server.once('listening', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
test.after(() => server.close());
const RP = { id: 'example.com', origin: 'https://example.com' };

function client() {
  const jar = {};
  const call = async (path, body) => {
    const r = await fetch(base + path, { method: body === undefined ? 'GET' : 'POST', redirect: 'manual', headers: { 'Content-Type': 'application/json', Cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ') }, body: body === undefined ? undefined : JSON.stringify(body) });
    for (const c of r.headers.getSetCookie()) { const [kv] = c.split(';'); const i = kv.indexOf('='); const v = kv.slice(i + 1); if (v) jar[kv.slice(0, i)] = v; else delete jar[kv.slice(0, i)]; }
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  call.jar = jar;
  return call;
}

/* ---------- A software authenticator ---------- */
function cbor(v) {
  const head = (major, n) => {
    if (n < 24) return Buffer.from([(major << 5) | n]);
    if (n < 256) return Buffer.from([(major << 5) | 24, n]);
    if (n < 65536) { const b = Buffer.alloc(3); b[0] = (major << 5) | 25; b.writeUInt16BE(n, 1); return b; }
    const b = Buffer.alloc(5); b[0] = (major << 5) | 26; b.writeUInt32BE(n, 1); return b;
  };
  if (typeof v === 'number') return v >= 0 ? head(0, v) : head(1, -1 - v);
  if (Buffer.isBuffer(v)) return Buffer.concat([head(2, v.length), v]);
  if (typeof v === 'string') { const b = Buffer.from(v); return Buffer.concat([head(3, b.length), b]); }
  if (v instanceof Map) return Buffer.concat([head(5, v.size), ...[...v].flatMap(([k, x]) => [cbor(k), cbor(x)])]);
  if (Array.isArray(v)) return Buffer.concat([head(4, v.length), ...v.map(cbor)]);
  throw new Error('cbor: ' + typeof v);
}
const b64u = b => Buffer.from(b).toString('base64url');
const sha = b => crypto.createHash('sha256').update(b).digest();

function authenticator({ rpId = RP.id, origin = RP.origin, counter = false } = {}) {
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const jwk = publicKey.export({ format: 'jwk' });
  const credId = crypto.randomBytes(20);
  let count = 0, userHandle = null;
  const authData = (flags, extra = Buffer.alloc(0)) => {
    const c = Buffer.alloc(4); c.writeUInt32BE(counter ? ++count : 0);
    return Buffer.concat([sha(Buffer.from(rpId)), Buffer.from([flags]), c, extra]);
  };
  return {
    id: b64u(credId),
    create(options) {
      userHandle = Buffer.from(options.user.id, 'base64url');
      const cose = cbor(new Map([[1, 2], [3, -7], [-1, 1], [-2, Buffer.from(jwk.x, 'base64url')], [-3, Buffer.from(jwk.y, 'base64url')]]));
      const len = Buffer.alloc(2); len.writeUInt16BE(credId.length);
      const data = authData(0x01 | 0x04 | 0x08 | 0x10 | 0x40, Buffer.concat([Buffer.alloc(16), len, credId, cose]));
      const clientDataJSON = Buffer.from(JSON.stringify({ type: 'webauthn.create', challenge: options.challenge, origin }));
      return { id: b64u(credId), response: { clientDataJSON: b64u(clientDataJSON), attestationObject: b64u(cbor(new Map([['fmt', 'none'], ['attStmt', new Map()], ['authData', data]]))) } };
    },
    get(options, { flags = 0x01 | 0x04 | 0x08 | 0x10 } = {}) {
      const data = authData(flags);
      const clientDataJSON = Buffer.from(JSON.stringify({ type: 'webauthn.get', challenge: options.challenge, origin }));
      const signature = crypto.sign('sha256', Buffer.concat([data, sha(clientDataJSON)]), privateKey);
      return { id: b64u(credId), response: { clientDataJSON: b64u(clientDataJSON), authenticatorData: b64u(data), signature: b64u(signature), userHandle: b64u(userHandle) } };
    },
  };
}

// An owner with a confirmed email and a workspace, signed in to it.
async function ownerWithWorkspace(email) {
  const owner = client();
  await owner('/api/session/start', {});
  const { devCode } = (await owner('/api/session/details', { name: 'Huda Saleh', email })).body;
  await owner('/api/session/details/verify', { email, code: devCode });
  const id = (await owner('/api/session')).body.id;
  await store.createPilot(id, { id, businessName: 'Huda Tiles', actions: [], roles: [], signals: [], measures: [], revision: 1, taskModelVersion: 1 });
  const code = (await owner('/api/session/signin/code', { email })).body.devCode;
  const signed = (await owner('/api/session/signin/verify', { email, code })).body;
  assert.equal(signed.workspace, true);
  return { owner, id, slug: signed.slug };
}

test('add a passkey in the workspace, then sign in with it on another device', async () => {
  const { owner, id, slug } = await ownerWithWorkspace('huda@example.com');
  assert.equal((await client()('/api/pilot/passkeys/options', {})).status, 401, 'only when signed in');
  assert.deepEqual((await owner('/api/pilot/passkeys')).body.passkeys, []);

  const phone = authenticator();
  const { publicKey } = (await owner('/api/pilot/passkeys/options', {})).body;
  assert.equal(publicKey.rp.id, 'example.com');
  assert.equal(publicKey.user.name, 'huda@example.com');
  assert.equal(publicKey.user.displayName, 'Huda Saleh');
  assert.equal(Buffer.from(publicKey.user.id, 'base64url').toString('hex'), id);
  assert.equal(publicKey.authenticatorSelection.residentKey, 'required');
  const made = phone.create(publicKey);
  const added = (await owner('/api/pilot/passkeys', { name: 'iPhone', ...made })).body;
  assert.equal(added.passkey.name, 'iPhone');
  assert.equal(added.passkey.synced, true);
  assert.equal((await owner('/api/pilot/passkeys', made)).status, 400, 'a challenge works once');
  const again = (await owner('/api/pilot/passkeys/options', {})).body.publicKey;
  assert.deepEqual(again.excludeCredentials, [{ type: 'public-key', id: phone.id }]);
  assert.equal((await owner('/api/pilot/passkeys', phone.create(again))).status, 409, 'the same passkey twice');

  // Another device: no email, no code.
  const other = client();
  const ask = (await other('/api/session/passkey/options', {})).body.publicKey;
  assert.equal(ask.rpId, 'example.com');
  assert.deepEqual(ask.allowCredentials, []);
  const done = await other('/api/session/passkey/verify', phone.get(ask));
  assert.deepEqual({ ...done.body, sessionExpiresAt: undefined }, { ok: true, workspace: true, slug, sessionExpiresAt: undefined });
  assert.equal((await other('/api/pilot')).status, 200, 'signed in to the workspace');
  assert.ok((await other('/api/pilot/passkeys')).body.passkeys[0].lastUsedAt);
  assert.equal((await client()('/api/session/passkey/verify', phone.get(ask))).status, 400, 'a sign-in challenge works once');
});

test('passkeys that must not sign in', async () => {
  const { owner } = await ownerWithWorkspace('rami@example.com');
  const phone = authenticator();
  await owner('/api/pilot/passkeys', phone.create((await owner('/api/pilot/passkeys/options', {})).body.publicKey));
  const options = async () => (await client()('/api/session/passkey/options', {})).body.publicKey;
  const refused = async body => (await client()('/api/session/passkey/verify', body)).status;

  // A forged signature.
  const forged = phone.get(await options());
  const sig = Buffer.from(forged.response.signature, 'base64url'); sig[sig.length - 1] ^= 1;
  forged.response.signature = b64u(sig);
  assert.equal(await refused(forged), 400);
  // A made-up challenge.
  assert.equal(await refused(phone.get({ challenge: b64u(Buffer.from('signin.-.9999999999999.' + 'a'.repeat(22) + '.' + 'b'.repeat(43))) })), 400);
  // No Face ID or Touch ID (user not verified).
  assert.equal(await refused(phone.get(await options(), { flags: 0x01 })), 400);
  // Another website.
  const elsewhere = authenticator({ origin: 'https://evil.example' });
  await owner('/api/pilot/passkeys', elsewhere.create((await owner('/api/pilot/passkeys/options', {})).body.publicKey)).then(r => assert.equal(r.status, 400));
  // Another business's user handle with this passkey.
  const swapped = phone.get(await options());
  swapped.response.userHandle = b64u(crypto.randomBytes(16));
  assert.equal(await refused(swapped), 400);
  // Removed: no longer signs in.
  const list = (await owner('/api/pilot/passkeys')).body.passkeys;
  assert.equal(list.length, 1);
  assert.deepEqual((await owner(`/api/pilot/passkeys/${list[0].id}/delete`, {})).body.passkeys, []);
  assert.equal(await refused(phone.get(await options())), 400);
});

test('a counter that goes backwards is refused', async () => {
  const { owner } = await ownerWithWorkspace('noor@example.com');
  const key = authenticator({ counter: true });
  await owner('/api/pilot/passkeys', key.create((await owner('/api/pilot/passkeys/options', {})).body.publicKey));
  const options = async () => (await client()('/api/session/passkey/options', {})).body.publicKey;
  const first = key.get(await options());
  assert.equal((await client()('/api/session/passkey/verify', first)).status, 200);
  // Replaying older authenticator data with a fresh challenge cannot be signed without the key, so
  // fake it with a stored counter ahead of the authenticator.
  const login = await store.getPilotLogin((await owner('/api/pilot')).body.pilot.id);
  const list = JSON.parse(login.passkeys_json); list[0].signCount = 100;
  await store.updatePilotLogin((await owner('/api/pilot')).body.pilot.id, { passkeys_json: JSON.stringify(list) });
  assert.equal((await client()('/api/session/passkey/verify', key.get(await options()))).status, 400);
});

test('CBOR reader refuses what WebAuthn never sends', () => {
  assert.deepEqual(cborDecode(Buffer.from([0x83, 0x01, 0x20, 0x41, 0xff])).value, [1, -1, Buffer.from([0xff])]);
  assert.throws(() => cborDecode(Buffer.from([0x5a, 0xff, 0xff, 0xff, 0xff])), /short/);
  assert.throws(() => cborDecode(Buffer.from([0xf9, 0x00, 0x00])), /unsupported/);
  assert.throws(() => cborDecode(Buffer.from(Array(20).fill(0x81))), /deep/);
});

/* The web page's passkeys.js, run against the server with the software authenticator as the browser's. */
test('the web page adds a passkey and signs in with it', async () => {
  const fs = await import('node:fs');
  const vm = await import('node:vm');
  const { owner } = await ownerWithWorkspace('web@example.com');
  const key = authenticator();
  const page = jar => {
    const call = client(); Object.assign(call.jar, jar);
    const fetchFor = async (path, init = {}) => {
      const r = await call(path, init.body === undefined ? undefined : JSON.parse(init.body));
      return { ok: r.status < 300, status: r.status, json: async () => r.body };
    };
    const toB64u = u => b64u(Buffer.from(u));
    const bytes = s => new Uint8Array(Buffer.from(s, 'base64url')).buffer;
    const credentials = {
      create: async ({ publicKey }) => {
        const made = key.create({ ...publicKey, challenge: toB64u(publicKey.challenge), user: { ...publicKey.user, id: toB64u(publicKey.user.id) } });
        return { rawId: bytes(made.id), response: { clientDataJSON: bytes(made.response.clientDataJSON), attestationObject: bytes(made.response.attestationObject) } };
      },
      get: async ({ publicKey }) => {
        const used = key.get({ challenge: toB64u(publicKey.challenge) });
        return { rawId: bytes(used.id), response: { clientDataJSON: bytes(used.response.clientDataJSON), authenticatorData: bytes(used.response.authenticatorData), signature: bytes(used.response.signature), userHandle: bytes(used.response.userHandle) } };
      },
    };
    const window = { PublicKeyCredential: function () {}, isSecureContext: true };
    const sandbox = { window, navigator: { credentials, userAgent: 'Mozilla/5.0 (iPhone) AppleWebKit Safari/605.1.15' }, fetch: fetchFor, btoa, atob, Intl, Uint8Array, String, Date };
    vm.runInNewContext(fs.readFileSync(new URL('../public/app/assets/passkeys.js', import.meta.url), 'utf8'), sandbox);
    return { api: window.BLPasskeys, call };
  };
  const signedIn = page(owner.jar);
  assert.equal(signedIn.api.supported(), true);
  const added = await signedIn.api.add();
  assert.equal(added.passkey.name, 'iPhone · Safari');
  assert.equal((await signedIn.api.list()).passkeys.length, 1);

  const fresh = page({});
  const answer = await fresh.api.signIn();
  assert.equal(answer.workspace, true);
  assert.equal((await fresh.call('/api/pilot')).status, 200, 'the new browser is signed in');
  assert.deepEqual((await signedIn.api.remove(added.passkey.id)).passkeys, []);
  await assert.rejects(fresh.api.signIn(), /didn’t work|passkey/);
});
