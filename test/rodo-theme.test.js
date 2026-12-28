/* Which Rodo the app shows: GET /api/pilot/rodo-theme gives the character and the finished pictures
   chosen on the admin's Rodo tab; a recoloured picture is served from its stored chunks.
   The admin side (uploading and publishing) is tested in the Admin app. Run: npm test */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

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
const get = async path => { const r = await fetch(base + path); return { status: r.status, headers: r.headers, bytes: Buffer.from(await r.arrayBuffer()) }; };
const json = async path => JSON.parse((await get(path)).bytes);

test('rodo theme: plain BaseLattice until Admin chooses; own pictures or stored recoloured ones', async () => {
  assert.deepEqual(await json('/api/pilot/rodo-theme'), { v: 0, character: 'classic', art: 'hd', color: null, live: '/app/assets/rodo-satchel-live.webp', portrait: '/app/assets/rodo-satchel.webp' });

  await store.setSetting('rodo_theme', { character: 'cupcake', color: null, v: 1, live: null, portrait: null });
  let t = await json('/api/pilot/rodo-theme');
  assert.deepEqual([t.art, t.live, t.portrait], ['cupcake', '/app/assets/rodo-cupcake-640.webp', '/app/assets/rodo-cupcake-373.webp']);
  // Every character's own pictures are in the app.
  for (const c of ['classic', 'christmas', 'squishy', 'cupcake']) {
    await store.setSetting('rodo_theme', { character: c, v: 1 });
    t = await json('/api/pilot/rodo-theme');
    for (const u of [t.live, t.portrait]) assert.ok(fs.existsSync(new URL(`../public${u}`, import.meta.url)), u);
  }

  // A recoloured picture in two chunks.
  const pic = Buffer.alloc(1000, 3); pic.write('RIFF', 0, 'ascii'); pic.write('WEBP', 8, 'ascii');
  const b64 = pic.toString('base64');
  await store.setSetting('rodo_pic_abcdefghij_0', b64.slice(0, 600));
  await store.setSetting('rodo_pic_abcdefghij_1', b64.slice(600));
  await store.setSetting('rodo_pic_portrait01_0', b64);
  await store.setSetting('rodo_theme', { character: 'squishy', color: '#aabbcc', v: 2, live: { id: 'abcdefghij', parts: 2, type: 'image/webp' }, portrait: { id: 'portrait01', parts: 1, type: 'image/webp' } });
  t = await json('/api/pilot/rodo-theme');
  assert.deepEqual([t.art, t.color, t.live, t.portrait], ['squishy', '#aabbcc', '/api/pilot/rodo-pic/abcdefghij', '/api/pilot/rodo-pic/portrait01']);
  const r = await get(t.live);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('content-type'), 'image/webp');
  assert.match(r.headers.get('cache-control'), /immutable/);
  assert.deepEqual(r.bytes, pic);
  // The classic Rodo (the new bunny) has no recolour: pictures stored for him earlier are of the old mint bear.
  await store.setSetting('rodo_theme', { character: 'classic', color: '#aabbcc', v: 3, live: { id: 'abcdefghij', parts: 2, type: 'image/webp' }, portrait: { id: 'portrait01', parts: 1, type: 'image/webp' } });
  t = await json('/api/pilot/rodo-theme');
  assert.deepEqual([t.color, t.live, t.portrait], [null, '/app/assets/rodo-satchel-live.webp', '/app/assets/rodo-satchel.webp']);
  // Only pictures named by the theme are served.
  await store.setSetting('rodo_pic_strangerid_0', b64);
  assert.equal((await get('/api/pilot/rodo-pic/strangerid')).status, 404);
  assert.equal((await get('/api/pilot/rodo-pic/..%2Fsecret')).status, 404);
});
