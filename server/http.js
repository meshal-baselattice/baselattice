/* Small helpers shared by every module's routes: site address, cookies, rate limits.
   Shared file: website, admin and pilot all use it, so change it with care. */
import { config } from './config.js';
import * as store from './store.js';

// Secure cookies everywhere except a plain-http local run.
const secure = !config.publicUrl.startsWith('http://');
export const cookieOpts = { httpOnly: true, sameSite: 'lax', secure, path: '/' };
export const SESSION_COOKIE = 'bl_s';
export const ADMIN_COOKIE = 'bl_admin';

// The site's own address: PUBLIC_URL, or the host CloudFront reports (set by the edge function).
export const baseUrl = req => config.publicUrl || `https://${req.get('x-public-host') || req.get('host')}`;
export const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
// Behind CloudFront the visitor's address arrives in CloudFront-Viewer-Address ("ip:port").
export function clientIp(req) {
  const v = req.get('cloudfront-viewer-address');
  return v ? v.slice(0, v.lastIndexOf(':')) : req.ip;
}
export const limited = (req, name, max, windowMs) => store.rateLimit(`${name}:${clientIp(req)}`, max, windowMs).then(ok => !ok);
