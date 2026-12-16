/* PILOT module: Sign in with Apple (the iPhone app, baselattice-app `Core/API/AppleSignIn.swift`).

   BaseLattice is by invitation, so an Apple ID never creates an account: it only opens a business
   that already exists, when
   1. its Apple user id (`sub`) was linked in the workspace (More → Sign in with Apple), or
   2. Apple shares a verified, non-relay email that is the business's sign-in email. That first match
      links the `sub` too, so it keeps working if the owner later hides their email.

   The app sends { identityToken, nonce, authorizationCode? }. The token is a JWT signed by Apple
   (RS256, keys at appleid.apple.com/auth/keys); its `nonce` claim is the SHA-256 (hex) of the nonce
   the app sends, and each token is used once. Only Node's crypto and fetch, no packages.
   authorizationCode is not used yet (it would be needed to revoke the link with Apple on deletion,
   which needs a Sign in with Apple key from the paid developer account). */
import crypto from 'node:crypto';
import * as store from './store.js';
import { pilotSignedIn } from './pilot.js';

const ISSUER = 'https://appleid.apple.com';
const KEYS_URL = `${ISSUER}/auth/keys`;
// The iPhone app's bundle id; a web Services ID can be added through APPLE_CLIENT_IDS later.
const audiences = () => (process.env.APPLE_CLIENT_IDS || 'com.baselattice.app').split(',').map(s => s.trim()).filter(Boolean);
const MAX_AGE_S = 10 * 60, SKEW_S = 60;

/* ---------- Apple's keys, cached for an hour; fetched again for a key id we haven't seen ---------- */
let keyCache = { at: 0, keys: [] };
let fetchKeys = async () => {
  const r = await fetch(KEYS_URL, { signal: AbortSignal.timeout(5000) });
  if (!r.ok) throw new Error(`apple keys: ${r.status}`);
  return (await r.json()).keys || [];
};
/* Tests sign their own tokens. */
export function setAppleKeysForTest(keys) { fetchKeys = async () => keys; keyCache = { at: 0, keys: [] }; }

async function appleKey(kid) {
  const fresh = Date.now() - keyCache.at < 3600e3;
  let key = fresh && keyCache.keys.find(k => k.kid === kid);
  // An unknown key id refetches at most once a minute (Apple rotates keys now and then).
  if (!key && (!fresh || Date.now() - keyCache.at > 60e3)) {
    keyCache = { at: Date.now(), keys: await fetchKeys() };
    key = keyCache.keys.find(k => k.kid === kid);
  }
  return key || null;
}

const part = (v, max) => (typeof v === 'string' && v.length <= max && /^[A-Za-z0-9_-]+$/.test(v) ? v : null);
const json = v => { try { return JSON.parse(Buffer.from(v, 'base64url').toString('utf8')); } catch { return null; } };
const truthy = v => v === true || v === 'true';

/* The token's claims when it is Apple's, for this app, fresh, and made with this nonce; else null. */
export async function verifyAppleToken(token, nonce) {
  if (typeof token !== 'string' || token.length > 4096 || typeof nonce !== 'string' || nonce.length < 16 || nonce.length > 200) return null;
  const [h, p, s, extra] = token.split('.');
  if (extra !== undefined || !part(h, 1000) || !part(p, 3000) || !part(s, 1000)) return null;
  const head = json(h), claims = json(p);
  if (head?.alg !== 'RS256' || typeof head.kid !== 'string' || !claims) return null;
  const jwk = await appleKey(head.kid).catch(() => null);
  if (!jwk) return null;
  let ok = false;
  try { ok = crypto.verify('RSA-SHA256', Buffer.from(`${h}.${p}`), crypto.createPublicKey({ key: jwk, format: 'jwk' }), Buffer.from(s, 'base64url')); }
  catch { ok = false; }
  if (!ok) return null;
  const now = Math.floor(Date.now() / 1000);
  if (claims.iss !== ISSUER || !audiences().includes(claims.aud)) return null;
  if (typeof claims.sub !== 'string' || !claims.sub || claims.sub.length > 200) return null;
  if (!(claims.exp > now - SKEW_S) || !(claims.iat > now - MAX_AGE_S) || claims.iat > now + SKEW_S) return null;
  const want = crypto.createHash('sha256').update(nonce).digest('hex');
  if (typeof claims.nonce !== 'string' || claims.nonce.length !== want.length || !crypto.timingSafeEqual(Buffer.from(claims.nonce), Buffer.from(want))) return null;
  // Each token works once.
  if (!(await store.rateLimit(`apple-token:${store.sha256(s)}`, 1, (MAX_AGE_S + SKEW_S) * 1000))) return null;
  const email = typeof claims.email === 'string' ? claims.email.toLowerCase().slice(0, 200) : null;
  return { sub: claims.sub, email, emailVerified: truthy(claims.email_verified), privateEmail: truthy(claims.is_private_email) || /@privaterelay\.appleid\.com$/.test(email || '') };
}

/* Routes. finishSignIn(req, res, id) answers like the emailed-code sign-in. */
export function installAppleRoutes({ app, wrap, limited, finishSignIn }) {
  const needPilot = wrap(async (req, res, next) => {
    const id = pilotSignedIn(req);
    const pilot = id && await store.getPilot(id).catch(() => null);
    if (!pilot) return res.status(401).json({ error: 'Your sign-in has expired. Please sign in again.' });
    req.pilot = pilot;
    next();
  });
  const bad = (res, status, error) => res.status(status).json({ error });
  const failed = res => bad(res, 400, 'Sign in with Apple didn’t work. Try again, or email yourself a code.');
  const view = login => ({ linked: !!login?.apple_sub, email: login?.apple_sub ? login.apple_email || null : null });
  const linkSet = apple => ({ apple_email: apple.email || null, apple_linked_at: new Date().toISOString() });

  // Links this Apple ID to business `id`, moving the business off any Apple ID it had before.
  async function link(id, login, apple) {
    const other = await store.sessionIdForAppleId(apple.sub);
    if (other && other !== id) return false;
    if (login?.apple_sub && login.apple_sub !== apple.sub) await store.unlinkAppleId(id, login.apple_sub);
    return store.linkAppleId(id, apple.sub, linkSet(apple));
  }

  app.post('/api/session/apple', wrap(async (req, res) => {
    if (await limited(req, 'apple-signin', 20, 600e3)) return bad(res, 429, 'Too many attempts. Please wait a few minutes.');
    const apple = await verifyAppleToken(req.body?.identityToken, req.body?.nonce);
    if (!apple) return failed(res);
    // 1. Linked before.
    let id = await store.sessionIdForAppleId(apple.sub);
    if (id && (await store.getPilotLogin(id).catch(() => null))?.apple_sub === apple.sub) return finishSignIn(req, res, id);
    // 2. Apple vouches for the business's sign-in email (as the emailed code does).
    id = null;
    if (apple.email && apple.emailVerified && !apple.privateEmail) {
      const found = await store.sessionIdForEmail(apple.email).catch(() => null);
      const login = found ? await store.getPilotLogin(found).catch(() => null) : null;
      if (login?.email === apple.email) {
        id = found;
        // Keep a link the business already has to another Apple ID; otherwise remember this one.
        if (!login.apple_sub) await store.linkAppleId(id, apple.sub, linkSet(apple));
        if (!login.emailVerifiedAt) await store.updatePilotLogin(id, { emailVerifiedAt: new Date().toISOString() });
      }
    }
    if (!id) return bad(res, 400, 'No business uses this Apple ID yet. Sign in with a code sent to your work email, then link Apple in More → Sign in with Apple.');
    return finishSignIn(req, res, id);
  }));

  app.get('/api/pilot/apple', needPilot, wrap(async (req, res) => {
    res.json(view(await store.getPilotLogin(req.pilot.id)));
  }));

  app.post('/api/pilot/apple', needPilot, wrap(async (req, res) => {
    if (await limited(req, `apple-link:${req.pilot.id}`, 20, 3600e3)) return bad(res, 429, 'Too many attempts. Please try again later.');
    const apple = await verifyAppleToken(req.body?.identityToken, req.body?.nonce);
    if (!apple) return bad(res, 400, 'Sign in with Apple didn’t work. Please try again.');
    const login = await store.getPilotLogin(req.pilot.id);
    if (!(await link(req.pilot.id, login, apple))) return bad(res, 409, 'This Apple ID already signs in to another BaseLattice business.');
    res.json(view(await store.getPilotLogin(req.pilot.id)));
  }));

  app.post('/api/pilot/apple/delete', needPilot, wrap(async (req, res) => {
    const login = await store.getPilotLogin(req.pilot.id);
    if (login?.apple_sub) await store.unlinkAppleId(req.pilot.id, login.apple_sub);
    res.json({ linked: false, email: null });
  }));
}
