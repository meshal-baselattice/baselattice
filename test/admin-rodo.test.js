/* The admin home: Rodo chat with cards, Allow / Deny proposals, and the admin's own modules.
   Mock AI, in-memory store, email off. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adminLogin } from './admin-login.js';

Object.assign(process.env, {
  AI_MODE: 'mock', TABLE_NAME: '', WORKER_FUNCTION: '', MAIL_FROM: '', MAIL_ADMIN_TO: '', ANTHROPIC_ADMIN_KEY: '',
  ADMIN_PASSWORD: 'rodo-test-admin-password', SESSION_SECRET: 's'.repeat(40), PUBLIC_URL: 'http://localhost', GTM_ID: '', META_PIXEL_ID: '',
});
const { app } = await import('../server/app.js');
const store = await import('../server/store.js');
const server = app.listen(0);
const base = `http://127.0.0.1:${server.address().port}`;
test.after(() => server.close());

function client() {
  const jar = {};
  return async (path, body, method) => {
    const r = await fetch(base + path, { method: method || (body === undefined ? 'GET' : 'POST'), headers: { 'Content-Type': 'application/json', 'CloudFront-Viewer-Address': '198.51.100.77:1', Cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ') }, body: body === undefined ? undefined : JSON.stringify(body) });
    for (const c of r.headers.getSetCookie()) { const f = c.split(';')[0]; const i = f.indexOf('='); jar[f.slice(0, i)] = f.slice(i + 1); }
    return { status: r.status, body: await r.json().catch(() => null) };
  };
}

test('Rodo answers with cards built from real data, and changes wait for Allow', async () => {
  const a = client();
  assert.equal((await a('/api/admin/rodo/brief')).status, 401);
  await adminLogin(a);
  const brief = await a('/api/admin/rodo/brief');
  assert.deepEqual(brief.body.cards.map(c => c.type), ['cost', 'attention'], 'cost first, then what needs attention');
  assert.equal(typeof brief.body.cards[0].total_usd, 'number');

  const cost = await a('/api/admin/rodo/chat', { text: 'What did we spend this month?' });
  assert.equal(cost.status, 200);
  const reply = cost.body.messages[1];
  assert.equal(reply.role, 'rodo');
  assert.equal(reply.cards[0].type, 'cost');

  const leadId = await store.createRequest({ business: 'Rodo Test Bakery', name: 'Ana', email: 'ana@example.com' });
  const invite = (await a('/api/admin/rodo/chat', { text: 'invite the new lead' })).body.messages[1];
  const p = invite.actions[0];
  assert.equal(p.kind, 'invite_lead');
  assert.equal(p.status, 'pending');
  assert.deepEqual(p.request.body.request_id, leadId);
  assert.equal((await store.getRequest(leadId)).status, 'new', 'nothing changes until Allow');

  // Allow: the page runs the request, then reports it.
  assert.equal((await a(p.request.url, p.request.body, p.request.method)).status, 200);
  assert.equal((await a(`/api/admin/rodo/actions/${p.id}`, { status: 'done' })).body.action.status, 'done');
  assert.equal((await a(`/api/admin/rodo/actions/${p.id}`, { status: 'denied' })).status, 409, 'one answer per suggestion');
  assert.equal((await store.getRequest(leadId)).status, 'invited');

  const pause = (await a('/api/admin/rodo/chat', { text: 'pause the AI please' })).body.messages[1].actions[0];
  assert.equal(pause.kind, 'pause_ai');
  assert.equal((await a(`/api/admin/rodo/actions/${pause.id}`, { status: 'denied' })).body.action.status, 'denied');

  const home = (await a('/api/admin/rodo/chat', { text: 'add a module to update content in homepage' })).body.messages[1];
  assert.equal(home.cards[0].type, 'page', 'a job that already has a page goes there');
  assert.equal(home.cards[0].href, '#text');
  assert.equal(home.actions.length, 0, 'no module for it');
  const vague = (await a('/api/admin/rodo/chat', { text: 'add a module to send newsletters' })).body.messages[1];
  assert.equal(vague.actions.length, 0, 'test mode does not guess a module from a sentence');

  const look = (await a('/api/admin/rodo/chat', { text: 'i need white background with black text' })).body.messages[1].actions[0];
  assert.equal(look.kind, 'set_theme');
  assert.deepEqual(look.request.body, { theme: 'light' });
  assert.equal((await a('/api/admin/theme')).body.theme, 'dark', 'unchanged before Allow');
  assert.equal((await a(look.request.url, look.request.body)).body.theme, 'light');
  assert.equal((await a('/api/admin/theme', { theme: 'pink' })).status, 400, 'dark or light only');

  const chat = await a('/api/admin/rodo/chat');
  assert.equal(chat.body.messages.length, 12);
  assert.equal((await a('/api/admin/rodo/clear', {})).body.messages.length, 0);
});

test('the admin adds its own module through Rodo, then keeps records in it', async () => {
  const a = client();
  await adminLogin(a);
  const answer = (await a('/api/admin/rodo/chat', { text: 'Add a module for suppliers' })).body.messages[1];
  const p = answer.actions.find(x => x.kind === 'create_module');
  assert.ok(p, 'Rodo proposes the module on an Allow card');
  assert.equal(p.module.name, 'Suppliers');
  assert.ok(p.module.item.fields.every(f => ['text', 'longtext', 'number', 'money', 'date', 'email', 'phone', 'url', 'select', 'yesno'].includes(f.type)), 'fixed field kinds only');
  assert.equal((await a('/api/admin/modules')).body.modules.length, 0, 'not made before Allow');

  const made = await a(p.request.url, { proposal: p.id }, p.request.method);
  assert.equal(made.status, 200);
  assert.equal((await a(p.request.url, { proposal: p.id })).status, 409, 'made once');
  const key = made.body.module.key;
  assert.equal(key, 'suppliers');

  assert.equal((await a('/api/admin/modules', { module: { name: 'Clients', fields: [{ label: 'Name', type: 'text' }] } })).status, 409, 'cannot take a built-in name');
  assert.equal((await a('/api/admin/modules', { module: { name: 'Bad', fields: [{ label: 'Script', type: 'html' }] } })).status, 400, 'unknown field kinds are refused');

  const rec = await a(`/api/admin/modules/${key}/records`, { values: { name: 'Flour Co', email: 'hi@flour.example', status: 'Active' } });
  assert.equal(rec.status, 200);
  assert.equal((await a(`/api/admin/modules/${key}/records`, { values: { email: 'no name' } })).status, 400, 'checked against the fields');
  assert.equal((await a(`/api/admin/modules/${key}/records`, { values: { name: 'X', status: 'Unknown' } })).status, 400);
  const upd = await a(`/api/admin/modules/${key}/records/${rec.body.record.id}`, { values: { status: 'Paused' } });
  assert.equal(upd.body.record.values.status, 'Paused');
  assert.equal(upd.body.record.values.name, 'Flour Co');
  assert.equal((await a(`/api/admin/modules/${key}/records`)).body.records.length, 1);

  const asked = (await a('/api/admin/rodo/chat', { text: 'show my modules' })).body.messages[1];
  assert.equal(asked.cards[0].modules[0].records, 1);

  assert.equal((await a(`/api/admin/modules/${key}/hide`, { hidden: true })).body.module.hidden, true);
  assert.equal((await a(`/api/admin/modules/${key}/records/${rec.body.record.id}`, undefined, 'DELETE')).status, 200);
});

test('New chat keeps the old one in past chats, and a past chat can be opened again or deleted', async () => {
  const a = client();
  await adminLogin(a);
  await a('/api/admin/rodo/clear', {});
  const before = (await a('/api/admin/rodo/chats')).body.chats.length;
  await a('/api/admin/rodo/clear', {});
  assert.equal((await a('/api/admin/rodo/chats')).body.chats.length, before, 'an empty chat is not kept');

  await a('/api/admin/rodo/chat', { text: 'Any leads waiting?' });
  await a('/api/admin/rodo/clear', {});
  let chats = (await a('/api/admin/rodo/chats')).body.chats;
  assert.equal(chats.length, before + 1);
  assert.equal(chats[0].title, 'Any leads waiting?');
  assert.equal(chats[0].count, 2);

  await a('/api/admin/rodo/chat', { text: 'What did we spend this month?' });
  const opened = await a(`/api/admin/rodo/chats/${chats[0].id}/open`, {});
  assert.equal(opened.status, 200);
  assert.equal(opened.body.messages[0].text, 'Any leads waiting?');
  assert.equal((await a('/api/admin/rodo/chat')).body.messages[0].text, 'Any leads waiting?', 'it is the current chat now');
  chats = (await a('/api/admin/rodo/chats')).body.chats;
  assert.equal(chats[0].title, 'What did we spend this month?', 'the chat you were in is kept');
  assert.ok(!chats.some(c => c.title === 'Any leads waiting?'));

  assert.equal((await a(`/api/admin/rodo/chats/${chats[0].id}`, undefined, 'DELETE')).status, 200);
  assert.equal((await a(`/api/admin/rodo/chats/${chats[0].id}/open`, {})).status, 404);
  assert.equal((await a('/api/admin/rodo/chats')).body.chats.length, chats.length - 1);
});
