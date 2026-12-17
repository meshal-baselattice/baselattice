/* ADMIN module: sign-in with the admin password (ADMIN_PASSWORD, kept in Parameter Store).
   - A session lasts 5 hours (requirements ADM-1.3). After that, sign in again.
   - Signing out ends every admin session on every device.
   (Email + one-time code sign-in from the requirements sheet is on hold, at the owner's request.) */
import crypto from 'node:crypto';
import { config } from './config.js';
import * as store from './store.js';
import { wrap, limited, cookieOpts, ADMIN_COOKIE } from './http.js';

export const SESSION_HOURS = 5;

const sign = v => crypto.createHmac('sha256', config.sessionSecret).update(v).digest('base64url');
const same = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

/* Sessions: cookie "<expires>.<epoch>.<signature>". The epoch is stored; signing out replaces it,
   which ends every cookie issued before. */
async function epoch() {
  const s = await store.getSetting('admin_epoch', null);
  if (s?.id) return s.id;
  const id = store.randomToken(9);
  await store.setSetting('admin_epoch', { id, at: new Date().toISOString() });
  return id;
}
export async function adminSession(req) {
  const c = req.cookies?.[ADMIN_COOKIE];
  if (!c) return null;
  const [exp, ep, mac] = String(c).split('.');
  if (!exp || !ep || !mac || !(Number(exp) > Date.now())) return null;
  if (!same(mac, sign(`${exp}.${ep}`))) return null;
  if (ep !== await epoch()) return null;
  return { expiresAt: new Date(Number(exp)).toISOString() };
}
export const needAdmin = wrap(async (req, res, next) => ((await adminSession(req)) ? next() : res.status(401).json({ error: 'Admin login required.' })));

export function installAdminAuthRoutes({ app }) {
  app.post('/api/admin/login', wrap(async (req, res) => {
    if (await limited(req, 'admin', 8, 900e3)) return res.status(429).json({ error: 'Too many attempts. Wait 15 minutes.' });
    const pw = String(req.body?.password || '');
    if (!same(store.sha256(pw), store.sha256(config.adminPassword))) return res.status(401).json({ error: 'Wrong password.' });
    const exp = String(Date.now() + SESSION_HOURS * 3600e3), ep = await epoch();
    res.cookie(ADMIN_COOKIE, `${exp}.${ep}.${sign(`${exp}.${ep}`)}`, { ...cookieOpts, maxAge: SESSION_HOURS * 3600e3 });
    res.json({ ok: true, expiresAt: new Date(Number(exp)).toISOString() });
  }));

  app.get('/api/admin/me', needAdmin, wrap(async (req, res) => res.json({ ...(await adminSession(req)), hours: SESSION_HOURS })));

  // Signing out ends this session and every other admin session.
  app.post('/api/admin/logout', wrap(async (req, res) => {
    if (await adminSession(req)) await store.setSetting('admin_epoch', { id: store.randomToken(9), at: new Date().toISOString() });
    res.clearCookie(ADMIN_COOKIE, cookieOpts);
    res.json({ ok: true });
  }));
}
