/* SPEC 5h (25 Dec 2026): the owner connects WhatsApp and Instagram by themselves (meta.js), and each customer
   message runs the flow: a record, a reply (sent or drafted) and a task. Meta is faked by replacing meta.http.fetch;
   mock AI, in-memory store. */
import crypto from 'node:crypto';
import { test } from 'node:test';
import assert from 'node:assert/strict';

Object.assign(process.env, {
  AWS_LAMBDA_FUNCTION_NAME: 'baselattice-connectors-test', AI_MODE: 'mock', TABLE_NAME: '', WORKER_FUNCTION: '', MAIL_FROM: '',
  ADMIN_PASSWORD: 'connectors-test-admin-password', SESSION_SECRET: 'c'.repeat(40), PUBLIC_URL: 'http://localhost', GTM_ID: '', META_PIXEL_ID: '',
  ASSISTANT_CREDITS: '20',
  META_APP_ID: '1234567890', META_APP_SECRET: 'a'.repeat(32), META_WA_CONFIG_ID: '9876543210', META_VERIFY_TOKEN: 'verify-me',
  IG_APP_ID: '5555555555', IG_APP_SECRET: 'b'.repeat(32),
});
const { app } = await import('../server/app.js');
(await import('../server/open-workspace.js')).straight.on = false;
const store = await import('../server/store.js');
const made = await import('../server/made.js');
const meta = await import('../server/meta.js');
const server = app.listen(0, '127.0.0.1');
await new Promise(resolve => server.once('listening', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
test.after(() => server.close());

let n = 0;
function client(jar = {}) {
  const ip = `203.0.113.${120 + ++n}`;
  return async (path, body) => {
    const r = await fetch(base + path, { method: body === undefined ? 'GET' : 'POST', headers: { 'Content-Type': 'application/json', 'CloudFront-Viewer-Address': `${ip}:1`, Cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ') }, body: body === undefined ? undefined : JSON.stringify(body) });
    for (const c of r.headers.getSetCookie()) { const f = c.split(';')[0]; const i = f.indexOf('='); jar[f.slice(0, i)] = f.slice(i + 1); }
    return { status: r.status, body: await r.json().catch(() => null) };
  };
}
const plan = {
  business_name: 'Kitchen Co', one_line: 'x', how_it_makes_money: 'x', strategy: { name: 'x', what_you_offer: 'x', why_it_wins: 'x', where_it_can_cost: 'x' },
  stages: [{ name: 'x', what_happens: 'x', value_created: 'x', risk: 'x' }], signals: [], playbooks: [], measures: [], roles: [],
  first_workflow: { name: 'x', why_first: 'x', steps: ['x'] }, assumptions: [],
};
const ok = r => { assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body; };
const F = (key, label, type, extra = {}) => ({ key, label, type, required: false, list: true, options: [], ref: '', help: '', number_format: '', number_reset: 'period', fill_from: '', fill_by: '', formula: '', columns: [], rows_from: '', book: '', rollup: '', private: '', ...extra });
const E = (key, name, plural, title, fields) => ({ key, base: 'other', role: 'other', name, plural, intro: '', empty: '', add: `Add ${name.toLowerCase()}`, title, contact: '[]', copy_to: '', open: 'page', lock: '', fields: JSON.stringify(fields),
  period: { on: false, start: '', end: '', soon_days: 14, active: '', soon: '', ended: '' }, due: { on: false, field: '', done: '', label: '' }, document: { on: false, name: '', template: '', color: '' }, tiles: [] });
const M = (key, name, entities) => ({ key, name, purpose: 'x', icon: 'box', why: 'x', level_hint: 1, needs: [], books: '[]', rules: '[]', moves: '[]', reports: '[]', roles: ['sales', 'store'], entities });

async function workspace() {
  const invite = await store.createInvite({ label: 'Kitchen Co', max_sessions: 1, budget_usd: null, expires_at: new Date(Date.now() + 864e5).toISOString(), email: `c${++n}@example.com`, name: 'Owner' });
  const token = store.randomToken();
  const s = await store.createSession(token, invite.code);
  await store.addFramework(s.id, 1, JSON.stringify(plan));
  await store.updateSession(s.id, { status: 'framework', business_name: 'Kitchen Co' });
  const owner = client({ bl_s: token });
  assert.equal((await owner('/api/session/review', { version: 1, checks: {} })).status, 200);
  const conf = await owner('/api/session/confirm', {});
  const p = client();
  assert.equal((await p('/api/pilot/access/redeem', { token: new URL(conf.body.access.url).searchParams.get('token') })).status, 200);
  ok(await p('/api/ws/setup', { companyName: 'Kitchen Co', teamSize: '2-5', currency: 'AED', theme: 'light', accent: 'green' }));
  const design = made.designSpec({ intro: '', cannot: [], modules: [
    M('kitchen', 'Kitchen orders', [E('order', 'Order', 'Orders', 'customer', [F('customer', 'Customer', 'text', { required: true }), F('status', 'Status', 'select', { options: ['New', 'Confirmed', 'Ready'] })])]),
    M('menu', 'Menu', [E('dish', 'Dish', 'Dishes', 'name', [F('name', 'Name', 'text', { required: true })])]),
  ] });
  for (const spec of design.modules) await store.wsCreate(s.id, { type: 'made_module', key: spec.key, version: 1, spec, decision: { level: 'instant', reasons: [] }, status: 'ACTIVE', data: { status: 'done' }, history: [] });
  return { p, id: s.id };
}


/* Meta, faked: every call is logged, and answers by its address. */
const calls = [];
let phone = 1000;
meta.http.fetch = async (url, opts = {}) => {
  const u = new URL(url); calls.push({ url: u.origin + u.pathname, method: opts.method || 'GET', body: opts.body || '', query: Object.fromEntries(u.searchParams) });
  const json = (o, status = 200) => ({ ok: status < 400, status, json: async () => o });
  const p = u.pathname;
  if (p.endsWith('/oauth/access_token') && u.hostname === 'graph.facebook.com') return u.searchParams.get('code') === 'bad' ? json({ error: { code: 100, message: 'Invalid code' } }, 400) : json({ access_token: 'wa-business-token' });
  if (p.endsWith('/subscribed_apps')) return json({ success: true });
  if (p.endsWith('/register')) return json({ success: true });
  if (p.endsWith('/messages')) return json({ messages: [{ id: 'wamid.out' }], message_id: 'mid.out' });
  if (u.hostname === 'graph.facebook.com' && /\/\d+$/.test(p)) return json({ display_phone_number: '+971 50 123 4567', verified_name: 'Kitchen Co' });
  if (u.hostname === 'api.instagram.com') return json({ access_token: 'ig-short', user_id: 778899 });
  if (p === '/access_token') return json({ access_token: 'ig-long', expires_in: 5184000 });
  if (p.endsWith('/me')) return json({ user_id: '17841400000000001', username: 'kitchenco', account_type: 'BUSINESS' });
  return json({ error: { message: `unexpected ${p}` } }, 404);
};
const sign = raw => `sha256=${crypto.createHmac('sha256', 'a'.repeat(32)).update(raw).digest('hex')}`;
const hook = async (payload, signature) => {
  const raw = JSON.stringify(payload);
  const r = await fetch(`${base}/api/pilot/meta/webhook`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Hub-Signature-256': signature ?? sign(raw) }, body: raw });
  return r.status;
};
const waText = (phoneId, from, text, id) => ({ object: 'whatsapp_business_account', entry: [{ id: 'waba1', changes: [{ field: 'messages', value: { messaging_product: 'whatsapp', metadata: { phone_number_id: phoneId, display_phone_number: '971501234567' }, contacts: [{ wa_id: from, profile: { name: 'Fatima' } }], messages: [{ from, id, timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body: text } }] } }] }] });
async function settled(p, n = 1) {
  for (let i = 0; i < 50; i++) {
    const list = ok(await p('/api/ws/connectors/messages')).messages;
    if (list.length >= n && list.every(m => m.status === 'done')) return list;
    await new Promise(r => setTimeout(r, 40));
  }
  throw new Error('the message was not worked on');
}
async function connectWhatsApp(p) {
  const phoneId = String(++phone * 1000);
  return { phoneId, view: ok(await p('/api/ws/connectors/whatsapp/signup', { code: 'good-code', waba_id: '55500011', phone_number_id: phoneId, coexist: true })) };
}

test('the owner connects WhatsApp by themselves; the key stays on the server', async () => {
  const { p } = await workspace();
  const v0 = ok(await p('/api/ws/connectors'));
  assert.equal(v0.meta.whatsapp.ready, true);
  assert.equal(v0.meta.whatsapp.configId, '9876543210');
  assert.equal(JSON.stringify(v0).includes('a'.repeat(32)), false, 'no secret on the page');
  assert.equal((await p('/api/ws/connectors/whatsapp/signup', { code: 'bad', waba_id: '55500011', phone_number_id: '12345678', coexist: true })).status, 400);
  assert.equal((await p('/api/ws/connectors/whatsapp/signup', { code: '', waba_id: 'x', phone_number_id: 'y' })).status, 400);
  calls.length = 0;
  const { phoneId, view } = await connectWhatsApp(p);
  const wa = view.connectors.find(c => c.kind === 'whatsapp');
  assert.equal(wa.status, 'connected');
  assert.equal(wa.account, '+971 50 123 4567');
  assert.ok(calls.some(c => c.url.endsWith('/55500011/subscribed_apps') && c.method === 'POST'));
  assert.equal(calls.some(c => c.url.endsWith('/register')), false, 'coexistence: the Business app keeps the number');
  const all = ok(await p('/api/ws'));
  assert.equal(JSON.stringify(all).includes('wa-business-token'), false, 'the key is not in the workspace data');
  // The same number in another workspace is refused.
  const other = await workspace();
  assert.equal((await other.p('/api/ws/connectors/whatsapp/signup', { code: 'good-code', waba_id: '55500011', phone_number_id: phoneId, coexist: true })).status, 409);
});

test('a customer message runs the flow: a record, the reply sent, a task; then a draft is sent by the owner', async () => {
  const { p, id } = await workspace();
  const { phoneId } = await connectWhatsApp(p);
  ok(await p('/api/ws/connectors/whatsapp', { modules: ['kitchen'] }));
  ok(await p('/api/ws/connectors/whatsapp', { flow: { module: 'kitchen', on: true, check: 'Is it a food order?', steps: [{ do: 'add', entity: 'order' }, { do: 'reply', reply: 'order' }, { do: 'notify', who: 'store', text: 'Cook {{items}}' }, { do: 'notify', who: 'owner', text: 'Confirmed one', when: { field: 'status', value: 'Confirmed' } }] } }));
  ok(await p('/api/ws/connectors/whatsapp', { replies: { order: { mode: 'auto', text: 'Thanks {{name}}! We have your order: {{items}}.' }, after_hours: { mode: 'off', text: '', from: '09:00', to: '21:00' } } }));
  // Meta's checks: the verify handshake, a wrong signature.
  const v = await fetch(`${base}/api/pilot/meta/webhook?hub.mode=subscribe&hub.verify_token=verify-me&hub.challenge=4242`);
  assert.equal(await v.text(), '4242');
  assert.equal((await fetch(`${base}/api/pilot/meta/webhook?hub.mode=subscribe&hub.verify_token=nope&hub.challenge=1`)).status, 403);
  assert.equal(await hook(waText(phoneId, '971500000001', 'I want biriyani for 20', 'wamid.a1'), 'sha256=' + '0'.repeat(64)), 401);
  calls.length = 0;
  assert.equal(await hook(waText(phoneId, '971500000001', 'I want biriyani for 20', 'wamid.a1')), 200);
  assert.equal(await hook(waText(phoneId, '971500000001', 'I want biriyani for 20', 'wamid.a1')), 200, 'Meta sends again: kept once');
  const [m] = await settled(p);
  assert.equal(m.name, 'Fatima');
  assert.equal(m.module.key, 'kitchen');
  assert.ok(m.record?.id, JSON.stringify(m));
  assert.equal(m.replies[0].sent, true);
  assert.match(m.replies[0].text, /^Thanks Fatima! We have your order: I want biriyani for 20\.$/);
  const sent = calls.find(c => c.url.endsWith(`/${phoneId}/messages`));
  assert.equal(JSON.parse(sent.body).to, '971500000001');
  assert.deepEqual(m.tasks, ['Cook I want biriyani for 20'], 'the "when Confirmed" step did not run');
  const records = await store.wsList(id);
  assert.equal(records.filter(r => r.type === 'made' && r.app === 'kitchen').length, 1);
  const task = records.find(r => r.type === 'task' && r.source === 'connector');
  assert.equal(task.assignee, 'Store');
  assert.equal(ok(await p('/api/ws/connectors/messages')).messages.length, 1);
  assert.equal(JSON.stringify(ok(await p('/api/ws')).records).includes('biriyani for 20"'), true, 'the record is in the workspace');
  assert.equal(JSON.stringify(ok(await p('/api/ws'))).includes('wamid.a1'), false, 'messages stay out of the workspace data');

  // Drafts: the owner sends one, changed.
  ok(await p('/api/ws/connectors/whatsapp', { replies: { order: { mode: 'draft', text: 'Thanks {{name}}!' } } }));
  await hook(waText(phoneId, '971500000002', 'Please send 5 trays', 'wamid.a2'));
  const list = await settled(p, 2);
  const d = list.find(x => x.text === 'Please send 5 trays');
  assert.equal(d.replies[0].sent, false);
  calls.length = 0;
  const after = ok(await p(`/api/ws/connectors/messages/${d.key}/send`, { index: 0, text: 'Thanks Fatima, 5 trays on the way.' })).message;
  assert.equal(after.replies[0].sent, true);
  assert.equal(JSON.parse(calls.find(c => c.url.endsWith('/messages')).body).text.body, 'Thanks Fatima, 5 trays on the way.');
  assert.equal((await p(`/api/ws/connectors/messages/${d.key}/send`, { index: 0 })).status, 409);

  // STOP: no more replies to that customer.
  await hook(waText(phoneId, '971500000003', 'STOP', 'wamid.a3'));
  ok(await p('/api/ws/connectors/whatsapp', { replies: { order: { mode: 'auto', text: 'Thanks!' } } }));
  await hook(waText(phoneId, '971500000003', 'I want 3 trays', 'wamid.a4'));
  const l2 = await settled(p, 4);
  assert.equal(l2.find(x => x.text === 'I want 3 trays').replies[0].sent, false, 'a customer who said stop gets no reply');

  // Try a message: nothing saved or sent.
  const before = (await store.wsList(id)).length;
  calls.length = 0;
  const t = ok(await p('/api/ws/connectors/whatsapp/try', { text: 'Can I order 10 plates?' })).result;
  assert.equal(t.module, 'kitchen');
  assert.ok(t.lines.some(l => /would be added/.test(l)));
  assert.equal((await store.wsList(id)).length, before);
  assert.equal(calls.length, 0);
  assert.equal((await p('/api/ws/connectors/whatsapp/try', { text: 'x', real: true })).status, 400, 'real tries only in practice mode');
});

test('the owner connects Instagram through its sign-in window', async () => {
  const { p } = await workspace();
  const start = ok(await p('/api/ws/connectors/instagram/start'));
  const u = new URL(start.url);
  assert.equal(u.hostname, 'www.instagram.com');
  assert.match(u.searchParams.get('scope'), /instagram_business_manage_messages/);
  const state = u.searchParams.get('state');
  const back = await fetch(`${base}/api/pilot/meta/instagram/callback?code=abc%23_&state=${state}`, { redirect: 'manual' });
  assert.equal(back.status, 302);
  assert.match(back.headers.get('location'), /^\/pilot\/.+#connectors\?c=instagram&connected=1$/);
  const ig = ok(await p('/api/ws/connectors')).connectors.find(c => c.kind === 'instagram');
  assert.equal(ig.status, 'connected');
  assert.equal(ig.account, '@kitchenco');
  // The state works once.
  const again = await fetch(`${base}/api/pilot/meta/instagram/callback?code=abc&state=${state}`, { redirect: 'manual' });
  assert.doesNotMatch(again.headers.get('location'), /connected=1/);
  // A closed window says so.
  const s2 = new URL(ok(await p('/api/ws/connectors/instagram/start')).url).searchParams.get('state');
  const denied = await fetch(`${base}/api/pilot/meta/instagram/callback?error=access_denied&error_reason=user_denied&state=${s2}`, { redirect: 'manual' });
  assert.match(new URLSearchParams(denied.headers.get('location').split('?')[1]).get('error'), /tap Allow/);
  // Disconnect.
  const off = ok(await p('/api/ws/connectors/instagram/disconnect', {})).connectors.find(c => c.kind === 'instagram');
  assert.equal(off.status, 'off');
});

test('a teammate cannot connect, read messages or try', async () => {
  const { p } = await workspace();
  const member = ok(await p('/api/ws/r/member', { name: 'Anu', role: 'store' })).record;
  const inv = ok(await p('/api/pilot/team/invites', { memberId: member.id, role: 'store' }));
  const s = client();
  ok(await s('/api/pilot/staff/join', { code: inv.code, email: `anu${++n}@example.com`, password: 'a long staff phrase', agree: true }));
  assert.equal((await s('/api/ws/connectors/whatsapp/signup', { code: 'good-code', waba_id: '55500011', phone_number_id: '7777777' })).status, 403);
  assert.equal((await s('/api/ws/connectors/messages')).status, 403);
  assert.equal((await s('/api/ws/connectors/whatsapp/try', { text: 'hi' })).status, 403);
  assert.equal((await s('/api/ws/connectors/instagram/start')).status, 403);
});

test('without the Meta keys, Connect falls back to asking BaseLattice', async () => {
  const keep = process.env.META_APP_ID;
  delete process.env.META_APP_ID;
  try {
    const { p } = await workspace();
    const v = ok(await p('/api/ws/connectors'));
    assert.equal(v.meta.whatsapp.ready, false);
    assert.equal((await p('/api/ws/connectors/whatsapp/signup', { code: 'x' })).status, 409);
    assert.equal(ok(await p('/api/ws/connectors/whatsapp/connect', {})).connectors.find(c => c.kind === 'whatsapp').status, 'requested');
  } finally { process.env.META_APP_ID = keep; }
});

test('after hours: open-hours maths, overnight too', async () => {
  const { openNow, fillText } = await import('../server/connectors.js');
  const at = h => new Date(`2026-12-25T${h}:00Z`); // Dubai is UTC+4
  assert.equal(openNow('09:00', '21:00', 'Asia/Dubai', at('06:00')), true);  // 10:00 in Dubai
  assert.equal(openNow('09:00', '21:00', 'Asia/Dubai', at('18:30')), false); // 22:30
  assert.equal(openNow('18:00', '02:00', 'Asia/Dubai', at('20:00')), true);  // 00:00, overnight
  assert.equal(fillText('Thanks {{name}}! Order {{number}}.', { name: '', number: 'KO-1' }), 'Thanks! Order KO-1.');
});
