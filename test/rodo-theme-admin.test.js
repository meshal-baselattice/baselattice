/* Rodo tab: the admin picks a character and colour for the Pilot app. A colour comes with two
   finished pictures uploaded as raw bytes and stored in chunks; publishing keeps one earlier theme.
   Run: npm test */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adminLogin } from './admin-login.js';

Object.assign(process.env, {
  AI_MODE: 'mock', TABLE_NAME: '', WORKER_FUNCTION: '', MAIL_FROM: '', GTM_ID: '', META_PIXEL_ID: '',
  ADMIN_PASSWORD: 'rodo-theme-admin-password', SESSION_SECRET: 'r'.repeat(40), PUBLIC_URL: 'http://localhost',
});
const { app } = await import('../server/app.js');
const store = await import('../server/store.js');
const server = app.listen(0, '127.0.0.1');
await new Promise(resolve => server.once('listening', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
test.after(() => server.close());

function client() {
  const jar = {};
  const cookie = () => Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ');
  const keep = r => { for (const c of r.headers.getSetCookie()) { const [kv] = c.split(';'); const i = kv.indexOf('='); jar[kv.slice(0, i)] = kv.slice(i + 1); } };
  const call = async (path, body) => {
    const r = await fetch(base + path, { method: body === undefined ? 'GET' : 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie() }, body: body === undefined ? undefined : JSON.stringify(body) });
    keep(r); return { status: r.status, body: await r.json().catch(() => null) };
  };
  call.raw = async (path, bytes, type) => {
    const r = await fetch(base + path, { method: 'POST', headers: { 'Content-Type': type, Cookie: cookie() }, body: bytes });
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  return call;
}
// A fake WebP: the right header, then any bytes (the server checks only the header).
const webp = n => { const b = Buffer.alloc(n, 7); b.write('RIFF', 0, 'ascii'); b.write('WEBP', 8, 'ascii'); return b; };

test('rodo theme: admin only, validates, stores pictures in chunks, keeps one earlier theme', async () => {
  const visitor = client(), admin = client();
  assert.equal((await visitor('/api/admin/rodo')).status, 401);
  assert.equal((await visitor.raw('/api/admin/rodo/picture', webp(100), 'image/webp')).status, 401);
  await adminLogin(admin);

  let t = (await admin('/api/admin/rodo')).body;
  assert.deepEqual([t.character, t.color, t.v], ['classic', null, 0]);

  assert.equal((await admin('/api/admin/rodo', { character: 'dragon' })).status, 400);
  assert.equal((await admin('/api/admin/rodo', { character: 'cupcake', color: 'red' })).status, 400);
  assert.equal((await admin('/api/admin/rodo', { character: 'cupcake', color: '#aabbcc' })).status, 400, 'a colour needs its pictures');
  assert.equal((await admin.raw('/api/admin/rodo/picture', Buffer.from('not a picture'), 'image/webp')).status, 400);

  // Own colour: no pictures needed.
  t = (await admin('/api/admin/rodo', { character: 'christmas', color: null })).body;
  assert.deepEqual([t.character, t.color, t.v, t.live], ['christmas', null, 1, null]);

  // A big picture is split into several settings.
  const live = (await admin.raw('/api/admin/rodo/picture', webp(500e3), 'image/webp')).body;
  const portrait = (await admin.raw('/api/admin/rodo/picture', webp(80e3), 'image/webp')).body;
  assert.equal(live.type, 'image/webp'); assert.ok(live.parts >= 2, 'chunked'); assert.equal(portrait.parts, 1);
  const joined = [];
  for (let i = 0; i < live.parts; i++) joined.push(await store.getSetting(`rodo_pic_${live.id}_${i}`, ''));
  assert.deepEqual(Buffer.from(joined.join(''), 'base64'), webp(500e3));

  assert.equal((await admin('/api/admin/rodo', { character: 'cupcake', color: '#AABBCC', live: { ...live, id: 'missing-picture-id' }, portrait })).status, 400, 'pictures must exist');
  t = (await admin('/api/admin/rodo', { character: 'cupcake', color: '#AABBCC', live, portrait })).body;
  assert.deepEqual([t.character, t.color, t.v, t.live.id, t.portrait.id], ['cupcake', '#aabbcc', 2, live.id, portrait.id]);

  // Two more themes: the pictures of the cupcake theme are kept while it is the previous one, then dropped.
  t = (await admin('/api/admin/rodo', { character: 'squishy' })).body;
  assert.equal(t.previous.live.id, live.id);
  assert.ok(await store.getSetting(`rodo_pic_${live.id}_0`, null));
  t = (await admin('/api/admin/rodo', { character: 'classic' })).body;
  assert.equal(await store.getSetting(`rodo_pic_${live.id}_0`, null), null);
  assert.equal(await store.getSetting(`rodo_pic_${portrait.id}_0`, null), null);
  assert.equal(t.v, 4);
});
