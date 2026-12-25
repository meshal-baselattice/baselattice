/* Meta (SPEC 5h, 25 Dec 2026): the owner connects WhatsApp and Instagram by themselves, in Meta's own windows.
   - WhatsApp: Embedded Signup (Facebook's JS SDK on the page, with coexistence: the owner keeps using the WhatsApp
     Business app on their phone). The page gets a one-time code; the server swaps it for the business's key.
   - Instagram: Instagram Login (an Instagram Business or Creator account, no Facebook Page needed). The server
     sends the owner to Instagram and gets a one-time code back on its callback.
   BaseLattice's Meta app is set up once (docs/connectors-meta-setup.md): its keys come from AWS Parameter Store
   (npm run setup:meta). Without them, Connect falls back to a request for the BaseLattice team.
   Locally and in tests (no keys, not on AWS) it runs "fake": no call leaves this computer, so the whole path can be
   tried with canned AI. Every call goes through http.fetch, which tests replace. */
import crypto from 'node:crypto';

export const http = { fetch: (...args) => globalThis.fetch(...args) };

const env = () => process.env;
export function metaConfig() {
  const e = env();
  const fake = e.META_FAKE === '1' || (!e.AWS_LAMBDA_FUNCTION_NAME && !e.META_APP_ID && e.META_FAKE !== '0');
  return {
    fake,
    version: e.META_GRAPH_VERSION || 'v23.0',
    appId: e.META_APP_ID || '', appSecret: e.META_APP_SECRET || '', configId: e.META_WA_CONFIG_ID || '',
    igAppId: e.IG_APP_ID || '', igAppSecret: e.IG_APP_SECRET || '', verifyToken: e.META_VERIFY_TOKEN || '',
    whatsapp: fake || !!(e.META_APP_ID && e.META_APP_SECRET && e.META_WA_CONFIG_ID),
    instagram: fake || !!(e.IG_APP_ID && e.IG_APP_SECRET),
  };
}

/* Meta's refusals, said for the owner. */
export class MetaError extends Error {
  constructor(err = {}, status = 0) {
    const code = Number(err.code) || 0, sub = Number(err.error_subcode) || 0;
    super(plain(code, sub, String(err.error_user_msg || err.message || '')));
    this.status = status >= 400 && status < 500 ? 400 : 502; this.code = code; this.ownerMessage = true;
  }
}
function plain(code, sub, raw) {
  if (code === 190) return 'The connection has expired or was removed. Connect again.';
  if (code === 131030) return 'BaseLattice’s Meta app is still in test, so replies go only to the numbers added there.';
  if (code === 131047) return 'More than 24 hours have passed since the customer wrote, so WhatsApp does not allow a free reply now.';
  if (code === 131051) return 'That kind of message cannot be sent. Send text.';
  if (code === 10 || code === 200) return 'Meta did not give permission for this. Connect again and allow every step.';
  if (code === 4 || code === 80007 || code === 130429) return 'Meta is limiting messages for a moment. It is tried again later.';
  if (sub === 2388093 || /already registered|already in use/i.test(raw)) return 'This number is already connected to another WhatsApp service. Remove it there first.';
  return raw ? `Meta said: ${raw.slice(0, 200)}` : 'Meta did not answer. Please try again.';
}

async function call(url, { method = 'GET', token, body, form } = {}) {
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload;
  if (form) { payload = new URLSearchParams(form).toString(); headers['Content-Type'] = 'application/x-www-form-urlencoded'; }
  else if (body) { payload = JSON.stringify(body); headers['Content-Type'] = 'application/json'; }
  let res;
  try { res = await http.fetch(url, { method, headers, body: payload, signal: AbortSignal.timeout(15000) }); }
  catch { throw new MetaError({ message: '' }, 0); }
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.error) throw new MetaError(data.error || {}, res.status);
  return data;
}
const fb = path => `https://graph.facebook.com/${metaConfig().version}/${path}`;
const ig = path => `https://graph.instagram.com/${metaConfig().version}/${path}`;
const fakeId = prefix => `${prefix}${crypto.randomBytes(5).toString('hex')}`;

/* ---------- WhatsApp ---------- */

/* After Embedded Signup: the business's key, its WhatsApp account subscribed to our webhook, the number read back.
   coexist: the owner kept the WhatsApp Business app (no registering, the app keeps working). */
export async function whatsappSignup({ code, wabaId, phoneId, coexist }) {
  const c = metaConfig();
  if (c.fake) return { token: 'fake-token', wabaId: wabaId || fakeId('waba'), phoneId: phoneId || fakeId('phone'), number: '+971 50 000 0000', name: 'Your business (practice)', fake: true };
  const { access_token: token } = await call(`${fb('oauth/access_token')}?${new URLSearchParams({ client_id: c.appId, client_secret: c.appSecret, code })}`);
  if (!token) throw new MetaError({ message: 'No key came back.' });
  await call(fb(`${wabaId}/subscribed_apps`), { method: 'POST', token });
  let pin = '';
  if (!coexist) {
    pin = String(crypto.randomInt(100000, 1000000));
    await call(fb(`${phoneId}/register`), { method: 'POST', token, body: { messaging_product: 'whatsapp', pin } });
  }
  const info = await call(`${fb(phoneId)}?fields=display_phone_number,verified_name`, { token });
  return { token, wabaId, phoneId, pin, number: info.display_phone_number || '', name: info.verified_name || '' };
}

export async function whatsappSend(secret, to, text) {
  if (metaConfig().fake || secret.fake) return { id: fakeId('wamid.practice-') };
  const r = await call(fb(`${secret.phoneId}/messages`), { method: 'POST', token: secret.token, body: { messaging_product: 'whatsapp', recipient_type: 'individual', to, type: 'text', text: { preview_url: false, body: text } } });
  return { id: r.messages?.[0]?.id || '' };
}

export async function whatsappLeave(secret) {
  if (metaConfig().fake || secret.fake) return;
  await call(fb(`${secret.wabaId}/subscribed_apps`), { method: 'DELETE', token: secret.token }).catch(() => {});
}

/* ---------- Instagram ---------- */

export function instagramAuthorizeUrl(state, redirectUri) {
  const c = metaConfig();
  // Practice: straight back to the callback, on the same site (no Instagram window).
  if (c.fake) return `${new URL(redirectUri).pathname}?${new URLSearchParams({ code: 'practice', state })}`;
  return `https://www.instagram.com/oauth/authorize?${new URLSearchParams({ client_id: c.igAppId, redirect_uri: redirectUri, response_type: 'code', scope: 'instagram_business_basic,instagram_business_manage_messages', state, enable_fb_login: '0', force_authentication: '1' })}`;
}

/* The one-time code for a long-lived key (60 days, renewed when used), the account read back and subscribed. */
export async function instagramSignup({ code, redirectUri }) {
  const c = metaConfig();
  if (c.fake) return { token: 'fake-token', userId: fakeId('ig'), username: 'yourbusiness', accountType: 'BUSINESS', expiresAt: Date.now() + 60 * 864e5, fake: true };
  const short = await call('https://api.instagram.com/oauth/access_token', { method: 'POST', form: { client_id: c.igAppId, client_secret: c.igAppSecret, grant_type: 'authorization_code', redirect_uri: redirectUri, code: String(code).replace(/#_$/, '') } });
  const long = await call(`https://graph.instagram.com/access_token?${new URLSearchParams({ grant_type: 'ig_exchange_token', client_secret: c.igAppSecret, access_token: short.access_token })}`);
  const token = long.access_token;
  const me = await call(`${ig('me')}?fields=user_id,username,account_type`, { token });
  if (!['BUSINESS', 'MEDIA_CREATOR'].includes(String(me.account_type || '').toUpperCase())) throw new MetaError({ message: 'This Instagram account is personal. Switch it to a Business or Creator account first.' });
  await call(`${ig('me/subscribed_apps')}?subscribed_fields=messages`, { method: 'POST', token });
  return { token, userId: String(me.user_id || short.user_id), username: me.username || '', accountType: me.account_type, expiresAt: Date.now() + (Number(long.expires_in) || 60 * 86400) * 1000 };
}

/* A key with less than 10 days left is renewed before use; the new one is saved by the caller. */
export async function instagramFresh(secret) {
  if (metaConfig().fake || secret.fake || !secret.expiresAt || secret.expiresAt - Date.now() > 10 * 864e5) return null;
  const r = await call(`https://graph.instagram.com/refresh_access_token?${new URLSearchParams({ grant_type: 'ig_refresh_token', access_token: secret.token })}`);
  return { ...secret, token: r.access_token, expiresAt: Date.now() + (Number(r.expires_in) || 60 * 86400) * 1000 };
}

export async function instagramSend(secret, to, text) {
  if (metaConfig().fake || secret.fake) return { id: fakeId('mid.practice-') };
  const r = await call(ig('me/messages'), { method: 'POST', token: secret.token, body: { recipient: { id: to }, message: { text } } });
  return { id: r.message_id || '' };
}

/* ---------- the webhook ---------- */

/* Meta signs each delivery with the app's secret (X-Hub-Signature-256). Instagram Login apps have their own secret. */
export function signatureOk(raw, header) {
  const c = metaConfig();
  if (c.fake && !c.appSecret && !c.igAppSecret) return true;
  const given = String(header || '').replace(/^sha256=/, '');
  if (!/^[a-f0-9]{64}$/.test(given)) return false;
  return [c.appSecret, c.igAppSecret].filter(Boolean).some(secret => {
    const want = crypto.createHmac('sha256', secret).update(raw).digest('hex');
    return crypto.timingSafeEqual(Buffer.from(want), Buffer.from(given));
  });
}

const KIND_TEXT = { image: 'a photo', audio: 'a voice note', video: 'a video', document: 'a document', sticker: 'a sticker', location: 'a location', contacts: 'a contact' };

/* The customer messages in one delivery: [{ kind, account, from, name, text, metaId, at }]. Status updates, the
   owner's own messages (echoes) and reactions are left out. */
export function webhookMessages(body) {
  const out = [];
  if (body?.object === 'whatsapp_business_account') {
    for (const entry of body.entry || []) for (const ch of entry.changes || []) {
      if (ch.field !== 'messages') continue;
      const v = ch.value || {}, account = String(v.metadata?.phone_number_id || '');
      const names = new Map((v.contacts || []).map(c => [String(c.wa_id), c.profile?.name || '']));
      for (const m of v.messages || []) {
        if (m.type === 'reaction') continue;
        const text = m.type === 'text' ? m.text?.body : m.type === 'interactive' ? (m.interactive?.button_reply?.title || m.interactive?.list_reply?.title) : m.type === 'button' ? m.button?.text : (m[m.type]?.caption || `(${KIND_TEXT[m.type] || 'a message'})`);
        out.push({ kind: 'whatsapp', account, from: String(m.from || ''), name: names.get(String(m.from)) || '', text: String(text || '').slice(0, 2000), metaId: String(m.id || ''), at: m.timestamp ? new Date(Number(m.timestamp) * 1000).toISOString() : new Date().toISOString() });
      }
    }
  }
  if (body?.object === 'instagram') {
    for (const entry of body.entry || []) for (const ev of entry.messaging || []) {
      const m = ev.message;
      if (!m || m.is_echo || m.is_deleted || !ev.sender?.id || String(ev.sender.id) === String(entry.id)) continue;
      const text = m.text || (m.attachments?.length ? `(${KIND_TEXT[m.attachments[0].type] || 'an attachment'})` : '');
      out.push({ kind: 'instagram', account: String(entry.id || ''), from: String(ev.sender.id), name: '', text: String(text).slice(0, 2000), metaId: String(m.mid || ''), at: ev.timestamp ? new Date(Number(ev.timestamp)).toISOString() : new Date().toISOString() });
    }
  }
  return out.filter(m => m.account && m.from && m.metaId);
}
