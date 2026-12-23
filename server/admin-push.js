/* ADMIN module: push alerts to the BL Admin iPhone app (baselattice-app `Core/AdminPush.swift`).

   The app sends its Apple push token here when alerts are on, with the Home feed card kinds the
   admin wants to hear about. Every 5 minutes the admin app's timer (lambda.js `timer`, kind
   'admin-push') reads the Home feed (admin-feed.js) and sends each new, open card to each device
   that wants its kind, through Apple's push service (APNs). Only Node's http2 and crypto.

   Off until set up: it needs Apple's push key (a .p8 file from the paid Apple Developer account)
   in Parameter Store as apns_key, with apns_key_id and apns_team_id. Without them, or without a
   saved device, a sweep stops before reading anything.

   Storage (settings):
   - 'admin_push'      = { devices: { <token>: { env, kinds, name, added_at } } }, the newest 10.
   - 'admin_push_sent' = { at, ids: { <card id>: <sent at> } }, the newest 1000: cards already
     sent (or there before push started), so each card is sent once. */
import crypto from 'node:crypto';
import http2 from 'node:http2';
import * as store from './store.js';
import { wrap } from './http.js';
import { feedCards, closedOf } from './admin-feed.js';

const MAX_DEVICES = 10, KEEP_SENT = 1000, PER_SWEEP = 4;
const TOPIC = () => process.env.APNS_TOPIC || 'com.baselattice.admin';
const HOSTS = { production: 'https://api.push.apple.com', sandbox: 'https://api.sandbox.push.apple.com' };
const KINDS = new Set(['request', 'client', 'plan', 'cannot', 'change', 'import', 'credits', 'incident', 'challenge', 'student']);
const short = (v, max) => { const t = String(v ?? '').replace(/\s+/g, ' ').trim(); return t.length > max ? `${t.slice(0, max - 1)}…` : t; };

/** Whether Apple's push key is set (Parameter Store apns_key, apns_key_id, apns_team_id). */
export const pushReady = () => Boolean(process.env.APNS_KEY && process.env.APNS_KEY_ID && process.env.APNS_TEAM_ID);

const devicesOf = async () => { const d = await store.getSetting('admin_push', null); return d && typeof d.devices === 'object' && d.devices ? d.devices : {}; };
const saveDevices = devices => {
  const kept = Object.fromEntries(Object.entries(devices).sort((a, b) => String(b[1].added_at).localeCompare(String(a[1].added_at))).slice(0, MAX_DEVICES));
  return store.setSetting('admin_push', { devices: kept });
};
const sentOf = async () => store.getSetting('admin_push_sent', null);
const saveSent = (ids, at) => store.setSetting('admin_push_sent', {
  at, ids: Object.fromEntries(Object.entries(ids).sort((a, b) => b[1].localeCompare(a[1])).slice(0, KEEP_SENT)),
});

/* ---------- Apple's push service ---------- */

/* The provider token: a JWT signed with the .p8 key (ES256), kept 50 minutes (Apple wants a new
   one between 20 and 60). */
let jwtCache = { at: 0, token: '' };
export function apnsJwt({ key = process.env.APNS_KEY, keyId = process.env.APNS_KEY_ID, teamId = process.env.APNS_TEAM_ID, now = Date.now() } = {}) {
  if (jwtCache.token && now - jwtCache.at < 50 * 60e3 && jwtCache.keyId === keyId) return jwtCache.token;
  const b64 = v => Buffer.from(JSON.stringify(v)).toString('base64url');
  const body = `${b64({ alg: 'ES256', kid: keyId })}.${b64({ iss: teamId, iat: Math.floor(now / 1000) })}`;
  // Parameter Store may keep the key's line breaks as "\n".
  const pem = String(key).replace(/\\n/g, '\n');
  const sig = crypto.sign('sha256', Buffer.from(body), { key: pem, dsaEncoding: 'ieee-p1363' }).toString('base64url');
  jwtCache = { at: now, keyId, token: `${body}.${sig}` };
  return jwtCache.token;
}

/* One notification to one device. Resolves { status, reason }. */
let sendToApple = ({ token, env, payload, collapseId }) => new Promise(resolve => {
  const client = http2.connect(HOSTS[env] || HOSTS.production);
  const done = r => { client.close(); resolve(r); };
  client.on('error', e => done({ status: 0, reason: e.message }));
  client.setTimeout(10e3, () => done({ status: 0, reason: 'Timed out' }));
  const req = client.request({
    ':method': 'POST', ':path': `/3/device/${token}`,
    authorization: `bearer ${apnsJwt()}`, 'apns-topic': TOPIC(), 'apns-push-type': 'alert', 'apns-priority': '10',
    ...(collapseId && { 'apns-collapse-id': collapseId.slice(0, 64) }),
  });
  let status = 0, text = '';
  req.on('response', h => { status = h[':status']; });
  req.on('data', d => { text += d; });
  req.on('end', () => { let reason = ''; try { reason = JSON.parse(text).reason || ''; } catch {} done({ status, reason }); });
  req.on('error', e => done({ status: 0, reason: e.message }));
  req.end(JSON.stringify(payload));
});
/* Tests send nowhere. */
export function setPushSenderForTest(fn) { sendToApple = fn; jwtCache = { at: 0, token: '' }; }

/* Sends, and forgets a device Apple says is gone (app deleted, or a token from another build). */
async function deliver(token, device, payload, collapseId) {
  const r = await sendToApple({ token, env: device.env, payload, collapseId });
  if (r.status === 410 || ['BadDeviceToken', 'Unregistered', 'DeviceTokenNotForTopic'].includes(r.reason)) {
    const devices = await devicesOf();
    delete devices[token];
    await saveDevices(devices);
  } else if (r.status !== 200) console.error('[push]', r.status, r.reason);
  return r;
}

const cardPayload = c => ({ aps: { alert: { title: short(c.title, 120), body: short(c.text, 180) }, sound: 'default', 'thread-id': c.kind }, href: c.href || '', id: c.id });

/* ---------- The sweep (every 5 minutes) ---------- */

/* What is on the feed now is not news: take it as sent. */
async function startFromNow(now = Date.now()) {
  const at = new Date(now).toISOString();
  const cards = await feedCards({ days: 2, now });
  await saveSent(Object.fromEntries(cards.map(c => [c.id, at])), at);
  return cards.length;
}

export async function sendDuePush({ now = Date.now() } = {}) {
  if (!pushReady()) return { skipped: 'not set up' };
  const devices = await devicesOf();
  if (!Object.keys(devices).length) return { skipped: 'no devices' };
  const state = await sentOf();
  if (!state?.ids) return { started: await startFromNow(now) };

  const at = new Date(now).toISOString();
  const [cards, closed] = await Promise.all([feedCards({ days: 2, now }), closedOf()]);
  const fresh = cards.filter(c => !state.ids[c.id] && !closed[c.id]).reverse(); // oldest first
  // Taken as sent before sending, so a failure never sends the same card twice.
  for (const c of fresh) state.ids[c.id] = at;
  await saveSent(state.ids, at);

  let sent = 0;
  for (const [token, d] of Object.entries(devices)) {
    const mine = fresh.filter(c => (d.kinds || []).includes(c.kind));
    for (const c of mine.slice(0, PER_SWEEP)) if ((await deliver(token, d, cardPayload(c), c.id)).status === 200) sent++;
    if (mine.length > PER_SWEEP) await deliver(token, d, { aps: { alert: { title: `${mine.length - PER_SWEEP} more on Home`, body: 'Open BL Admin to see everything that is new.' }, sound: 'default' }, href: '#home' });
  }
  return { fresh: fresh.length, sent };
}

/* ---------- Routes for the app ---------- */

const tokenOf = v => { const t = String(v ?? '').trim().toLowerCase(); return /^[0-9a-f]{32,200}$/.test(t) ? t : null; };

export function installPushRoutes({ app, needAdmin }) {
  // Is push set up on the server, and is this device saved?
  app.get('/api/admin/push', needAdmin, wrap(async (req, res) => {
    const [devices, state] = await Promise.all([devicesOf(), sentOf()]);
    const token = tokenOf(req.query.token);
    res.json({ ready: pushReady(), devices: Object.keys(devices).length, saved: Boolean(token && devices[token]), last_sweep_at: state?.at || null });
  }));

  // Save this device (or change what it wants to hear about).
  app.post('/api/admin/push/device', needAdmin, wrap(async (req, res) => {
    const b = req.body || {};
    const token = tokenOf(b.token);
    if (!token) return res.status(400).json({ error: 'That is not a push token.' });
    const kinds = (Array.isArray(b.kinds) ? b.kinds : []).map(String).filter(k => KINDS.has(k));
    const devices = await devicesOf();
    const first = !Object.keys(devices).length;
    devices[token] = { env: b.env === 'sandbox' ? 'sandbox' : 'production', kinds, name: short(b.name, 60), added_at: devices[token]?.added_at || new Date().toISOString() };
    await saveDevices(devices);
    // The first device: what is on Home now is not news.
    if (first && pushReady()) await startFromNow();
    res.json({ ok: true, ready: pushReady() });
  }));

  app.post('/api/admin/push/device/remove', needAdmin, wrap(async (req, res) => {
    const token = tokenOf(req.body?.token);
    const devices = await devicesOf();
    if (token && devices[token]) { delete devices[token]; await saveDevices(devices); }
    res.json({ ok: true });
  }));

  // A test notification to this device.
  app.post('/api/admin/push/test', needAdmin, wrap(async (req, res) => {
    if (!pushReady()) return res.status(409).json({ error: 'Push is not set up on the server yet.' });
    const token = tokenOf(req.body?.token);
    const device = token && (await devicesOf())[token];
    if (!device) return res.status(404).json({ error: 'This device is not saved for push. Turn alerts off and on again.' });
    const r = await deliver(token, device, { aps: { alert: { title: 'Push works', body: 'BL Admin alerts will come straight away.' }, sound: 'default' }, href: '#home' });
    if (r.status !== 200) return res.status(502).json({ error: `Apple did not take it (${r.reason || r.status}).` });
    res.json({ ok: true });
  }));
}
