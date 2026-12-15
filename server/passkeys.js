/* PILOT module: passkeys (WebAuthn). The owner adds a passkey while signed in to the workspace (web
   or iPhone) and later signs in with Face ID or Touch ID instead of a code or password.

   Only Node's crypto, no packages. Passkeys are discoverable: the sign-in asks for no email, the
   phone offers the passkeys it has for this site, and the passkey's user handle names the business.
   Each passkey is kept on the owner's login record (passkeys_json: id, public key as JWK, counter,
   name, dates). No attestation is asked for or kept.

   Challenges are not stored: each is a random value, an expiry and a MAC, signed with the session
   secret, and used once (a one-shot rate-limit key). */
import crypto from 'node:crypto';
import { config } from './config.js';
import * as store from './store.js';
import { pilotSignedIn } from './pilot.js';

const CHALLENGE_MS = 5 * 60e3, MAX_PASSKEYS = 10;
const b64u = buf => Buffer.from(buf).toString('base64url');
const fromB64u = (v, max = 4096) => (typeof v === 'string' && v.length <= max && /^[A-Za-z0-9_-]*={0,2}$/.test(v) ? Buffer.from(v, 'base64url') : null);
const sha256 = buf => crypto.createHash('sha256').update(buf).digest();
const readJson = v => { try { return JSON.parse(v || 'null'); } catch { return null; } };

/* The site the passkey belongs to: the host of the public address. Browsers and the iPhone app both
   report its origin (https://baselattice.com in production). */
export function relyingParty(site) {
  const u = new URL(site);
  return { id: u.hostname, origin: u.origin };
}

/* ---------- Challenges ---------- */
const challengeMac = v => crypto.createHmac('sha256', config.sessionSecret).update(`passkey:${v}`).digest('base64url');
function newChallenge(purpose, id = '-') {
  const value = `${purpose}.${id}.${Date.now() + CHALLENGE_MS}.${crypto.randomBytes(16).toString('base64url')}`;
  return b64u(Buffer.from(`${value}.${challengeMac(value)}`));
}
// The id the challenge was made for ('-' for sign-in), or null if it is forged, expired or used.
async function useChallenge(challenge, purpose) {
  const raw = fromB64u(challenge, 400)?.toString('utf8') || '';
  const m = raw.match(/^([a-z]+)\.([a-f0-9]{32}|-)\.(\d{13})\.([A-Za-z0-9_-]{22})\.([A-Za-z0-9_-]{43})$/);
  if (!m || m[1] !== purpose || Number(m[3]) < Date.now()) return null;
  const want = challengeMac(`${m[1]}.${m[2]}.${m[3]}.${m[4]}`);
  if (!crypto.timingSafeEqual(Buffer.from(m[5]), Buffer.from(want))) return null;
  if (!(await store.rateLimit(`passkey-challenge:${store.sha256(raw)}`, 1, CHALLENGE_MS + 60e3))) return null;
  return m[2];
}

/* ---------- CBOR (only what WebAuthn uses) ---------- */
export function cborDecode(buf, start = 0) {
  let at = start;
  const need = n => { if (at + n > buf.length) throw new Error('cbor: short'); };
  const length = info => {
    if (info < 24) return info;
    const size = { 24: 1, 25: 2, 26: 4, 27: 8 }[info];
    if (!size) throw new Error('cbor: unsupported length');
    need(size);
    const n = size === 8 ? Number(buf.readBigUInt64BE(at)) : buf.readUIntBE(at, size);
    at += size;
    return n;
  };
  const item = depth => {
    if (depth > 8) throw new Error('cbor: too deep');
    need(1);
    const first = buf[at++], major = first >> 5, info = first & 31;
    if (major === 7) {
      if (info === 20) return false;
      if (info === 21) return true;
      if (info === 22) return null;
      throw new Error('cbor: unsupported simple value');
    }
    const n = length(info);
    switch (major) {
      case 0: return n;
      case 1: return -1 - n;
      case 2: need(n); at += n; return buf.subarray(at - n, at);
      case 3: need(n); at += n; return buf.toString('utf8', at - n, at);
      case 4: { if (n > 64) throw new Error('cbor: long array'); const a = []; for (let i = 0; i < n; i++) a.push(item(depth + 1)); return a; }
      case 5: { if (n > 64) throw new Error('cbor: long map'); const m = new Map(); for (let i = 0; i < n; i++) { const k = item(depth + 1); m.set(k, item(depth + 1)); } return m; }
      default: throw new Error('cbor: unsupported type');
    }
  };
  const value = item(0);
  return { value, end: at };
}

/* ---------- Authenticator data ---------- */
const FLAG_UP = 0x01, FLAG_UV = 0x04, FLAG_BE = 0x08, FLAG_BS = 0x10, FLAG_AT = 0x40;
function parseAuthData(buf) {
  if (!Buffer.isBuffer(buf) || buf.length < 37) throw new Error('authData: short');
  const out = { rpIdHash: buf.subarray(0, 32), flags: buf[32], signCount: buf.readUInt32BE(33) };
  if (out.flags & FLAG_AT) {
    if (buf.length < 55) throw new Error('authData: short');
    const len = buf.readUInt16BE(53);
    out.credentialId = buf.subarray(55, 55 + len);
    if (out.credentialId.length !== len) throw new Error('authData: short');
    out.coseKey = cborDecode(buf, 55 + len).value;
  }
  return out;
}

// A COSE public key (ES256 or RS256) as a JWK that crypto.createPublicKey reads.
function coseToJwk(cose) {
  if (!(cose instanceof Map)) throw new Error('cose: not a map');
  const kty = cose.get(1), alg = cose.get(3);
  if (kty === 2 && alg === -7 && cose.get(-1) === 1) return { alg, jwk: { kty: 'EC', crv: 'P-256', x: b64u(cose.get(-2)), y: b64u(cose.get(-3)) } };
  if (kty === 3 && alg === -257) return { alg, jwk: { kty: 'RSA', n: b64u(cose.get(-1)), e: b64u(cose.get(-2)) } };
  throw new Error('cose: unsupported key');
}

function checkClientData(raw, type, rp) {
  const data = readJson(raw?.toString('utf8'));
  if (!data || data.type !== type || typeof data.challenge !== 'string') return null;
  if (data.origin !== rp.origin) return null;
  return data;
}

/* ---------- Owner's passkeys ---------- */
const passkeysOf = login => { const list = readJson(login?.passkeys_json); return Array.isArray(list) ? list : []; };
const passkeyView = p => ({ id: p.id, name: p.name, createdAt: p.createdAt, lastUsedAt: p.lastUsedAt || null, synced: !!p.backedUp });
const nameFrom = (value, count) => String(value ?? '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 60) || `Passkey ${count + 1}`;

/* Routes. finishSignIn(req, res, id) answers like the emailed-code sign-in: the workspace when it
   exists, else back to the conversation. */
export function installPasskeyRoutes({ app, wrap, baseUrl, limited, finishSignIn }) {
  const needPilot = wrap(async (req, res, next) => {
    const id = pilotSignedIn(req);
    const pilot = id && await store.getPilot(id).catch(() => null);
    if (!pilot) return res.status(401).json({ error: 'Your sign-in has expired. Please sign in again.' });
    req.pilot = pilot;
    next();
  });
  const bad = (res, status, error) => res.status(status).json({ error });

  app.get('/api/pilot/passkeys', needPilot, wrap(async (req, res) => {
    res.json({ passkeys: passkeysOf(await store.getPilotLogin(req.pilot.id)).map(passkeyView) });
  }));

  // What the browser or phone needs to make a passkey for this business.
  app.post('/api/pilot/passkeys/options', needPilot, wrap(async (req, res) => {
    if (await limited(req, `passkey-add:${req.pilot.id}`, 20, 3600e3)) return bad(res, 429, 'Too many attempts. Please try again later.');
    const login = (await store.getPilotLogin(req.pilot.id)) || {};
    const owner = await store.getSession(req.pilot.id);
    const list = passkeysOf(login);
    if (list.length >= MAX_PASSKEYS) return bad(res, 400, `You can keep up to ${MAX_PASSKEYS} passkeys. Remove one first.`);
    const rp = relyingParty(baseUrl(req));
    const email = login.email || req.pilot.ownerEmail || '';
    res.set('cache-control', 'no-store').json({ publicKey: {
      challenge: newChallenge('add', req.pilot.id),
      rp: { id: rp.id, name: 'BaseLattice' },
      user: { id: b64u(Buffer.from(req.pilot.id, 'hex')), name: email || req.pilot.businessName || 'BaseLattice', displayName: owner?.owner_name || email || req.pilot.businessName || 'BaseLattice' },
      pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
      timeout: CHALLENGE_MS,
      attestation: 'none',
      authenticatorSelection: { residentKey: 'required', requireResidentKey: true, userVerification: 'required' },
      excludeCredentials: list.map(p => ({ type: 'public-key', id: p.id })),
    } });
  }));

  // Keep the new passkey: { name?, response: { clientDataJSON, attestationObject } } (base64url).
  app.post('/api/pilot/passkeys', needPilot, wrap(async (req, res) => {
    if (await limited(req, `passkey-add:${req.pilot.id}`, 20, 3600e3)) return bad(res, 429, 'Too many attempts. Please try again later.');
    const failed = () => bad(res, 400, 'That passkey could not be added. Please try again.');
    const rp = relyingParty(baseUrl(req));
    const clientRaw = fromB64u(req.body?.response?.clientDataJSON), attRaw = fromB64u(req.body?.response?.attestationObject, 16384);
    const client = clientRaw && checkClientData(clientRaw, 'webauthn.create', rp);
    if (!client || !attRaw) return failed();
    if ((await useChallenge(client.challenge, 'add')) !== req.pilot.id) return failed();
    let auth, key;
    try {
      const att = cborDecode(attRaw).value;
      auth = parseAuthData(att instanceof Map ? att.get('authData') : null);
      key = coseToJwk(auth.coseKey);
      crypto.createPublicKey({ key: key.jwk, format: 'jwk' });
    } catch { return failed(); }
    if (!auth.credentialId?.length || auth.credentialId.length > 1023) return failed();
    if (!auth.rpIdHash.equals(sha256(Buffer.from(rp.id)))) return failed();
    if (!(auth.flags & FLAG_UP) || !(auth.flags & FLAG_UV)) return failed();
    const login = (await store.getPilotLogin(req.pilot.id)) || {};
    const list = passkeysOf(login), id = b64u(auth.credentialId);
    if (list.some(p => p.id === id)) return bad(res, 409, 'This passkey is already added.');
    if (list.length >= MAX_PASSKEYS) return bad(res, 400, `You can keep up to ${MAX_PASSKEYS} passkeys. Remove one first.`);
    const passkey = { id, jwk: key.jwk, alg: key.alg, signCount: auth.signCount, backedUp: !!(auth.flags & FLAG_BS), backupEligible: !!(auth.flags & FLAG_BE),
      name: nameFrom(req.body?.name, list.length), createdAt: new Date().toISOString() };
    await store.updatePilotLogin(req.pilot.id, { passkeys_json: JSON.stringify([...list, passkey]) });
    res.json({ passkey: passkeyView(passkey), passkeys: [...list, passkey].map(passkeyView) });
  }));

  app.post('/api/pilot/passkeys/:id/delete', needPilot, wrap(async (req, res) => {
    const list = passkeysOf(await store.getPilotLogin(req.pilot.id));
    const left = list.filter(p => p.id !== req.params.id);
    if (left.length === list.length) return bad(res, 404, 'That passkey is already removed.');
    await store.updatePilotLogin(req.pilot.id, { passkeys_json: JSON.stringify(left) });
    res.json({ passkeys: left.map(passkeyView) });
  }));

  /* Sign in. No email: the phone or browser offers the passkeys it holds for this site. */
  app.post('/api/session/passkey/options', wrap(async (req, res) => {
    if (await limited(req, 'passkey-signin', 30, 600e3)) return bad(res, 429, 'Too many attempts. Please wait a few minutes.');
    const rp = relyingParty(baseUrl(req));
    res.set('cache-control', 'no-store').json({ publicKey: { challenge: newChallenge('signin'), rpId: rp.id, timeout: CHALLENGE_MS, userVerification: 'required', allowCredentials: [] } });
  }));

  // { id, response: { clientDataJSON, authenticatorData, signature, userHandle } } (base64url).
  app.post('/api/session/passkey/verify', wrap(async (req, res) => {
    if (await limited(req, 'passkey-verify', 30, 600e3)) return bad(res, 429, 'Too many attempts. Please wait a few minutes.');
    const failed = () => bad(res, 400, 'That passkey didn’t work. Try again, or email yourself a code.');
    const r = req.body?.response || {};
    const rp = relyingParty(baseUrl(req));
    const clientRaw = fromB64u(r.clientDataJSON), authRaw = fromB64u(r.authenticatorData), sig = fromB64u(r.signature, 2048), handle = fromB64u(r.userHandle, 200);
    const client = clientRaw && checkClientData(clientRaw, 'webauthn.get', rp);
    if (!client || !authRaw || !sig || !handle) return failed();
    if ((await useChallenge(client.challenge, 'signin')) !== '-') return failed();
    const id = handle.toString('hex');
    if (!/^[a-f0-9]{32}$/.test(id)) return failed();
    const login = await store.getPilotLogin(id).catch(() => null);
    const list = passkeysOf(login), passkey = list.find(p => p.id === req.body?.id);
    if (!passkey || !(await store.getSession(id))) return failed();
    let auth;
    try { auth = parseAuthData(authRaw); } catch { return failed(); }
    if (!auth.rpIdHash.equals(sha256(Buffer.from(rp.id))) || !(auth.flags & FLAG_UP) || !(auth.flags & FLAG_UV)) return failed();
    let ok = false;
    try {
      const key = crypto.createPublicKey({ key: passkey.jwk, format: 'jwk' });
      ok = crypto.verify('sha256', Buffer.concat([authRaw, sha256(clientRaw)]), passkey.alg === -7 ? { key, dsaEncoding: 'der' } : key, sig);
    } catch { ok = false; }
    if (!ok) return failed();
    // A counter that goes backwards means a copied key. Synced passkeys (Apple, Google) always send 0.
    if (auth.signCount > 0 || passkey.signCount > 0) {
      if (auth.signCount <= passkey.signCount) return failed();
    }
    const now = new Date().toISOString();
    await store.updatePilotLogin(id, { passkeys_json: JSON.stringify(list.map(p => (p.id === passkey.id ? { ...p, signCount: auth.signCount, backedUp: !!(auth.flags & FLAG_BS), lastUsedAt: now } : p))) });
    return finishSignIn(req, res, id);
  }));
}
