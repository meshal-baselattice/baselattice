/* The phone list of 28 Dec 2026: a corrected fact changes everywhere, and what the pages say matches the server. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';

Object.assign(process.env, {
  AWS_LAMBDA_FUNCTION_NAME: 'baselattice-phone-signup-test', AI_MODE: 'mock', TABLE_NAME: '', WORKER_FUNCTION: '', MAIL_FROM: '',
  ADMIN_PASSWORD: 'phone-signup-test-password', SESSION_SECRET: 'p'.repeat(40), PUBLIC_URL: 'http://localhost', GTM_ID: '', META_PIXEL_ID: '',
});
const { app } = await import('../server/app.js');
const store = await import('../server/store.js');
const { config } = await import('../server/config.js');
const { mayBeStale, applyTexts, withNewAmounts } = await import('../server/corrections.js');
const server = app.listen(0, '127.0.0.1');
await new Promise(r => server.once('listening', r));
const base = `http://127.0.0.1:${server.address().port}`;
test.after(() => server.close());
const read = p => fs.readFile(new URL(`../public/${p}`, import.meta.url), 'utf8');
function owner() {
  const jar = {};
  return async (path, body) => {
    const r = await fetch(base + path, { method: body ? 'POST' : 'GET', headers: { 'Content-Type': 'application/json', Cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ') }, body: body && JSON.stringify(body) });
    for (const c of r.headers.getSetCookie()) { const f = c.split(';')[0], i = f.indexOf('='); jar[f.slice(0, i)] = f.slice(i + 1); }
    return r.json();
  };
}

test('a corrected fact changes in every note and summary, and the plan is made from the corrected one', async () => {
  const call = owner();
  await call('/api/session/start', {}); await call('/api/session/consent', { agree: true });
  for (const text of ['We sell used furniture in Dubai.', 'Me and 2 guys with 1 van.', 'You collect in one van each morning.']) await call('/api/session/answer', { text });
  let s = await call('/api/session');
  assert.match(JSON.stringify([s.notes, s.sections]), /1 van\b/);
  const note = s.notes.find(n => /1 van/.test(n.text));
  await call('/api/session/note', { id: note.id, text: 'You have 1 van and 2 guys.' }); // corrected by hand before
  s = await call('/api/session/answer', { text: 'actually i have 3 vans and 6 guys' });
  const written = JSON.stringify([s.notes, s.sections.map(x => x.summary)]);
  assert.doesNotMatch(written, /\b(1|one) van\b|\b2 guys\b/i, written);
  assert.match(s.notes.find(n => n.id === note.id).text, /3 vans and 6 guys/);
  assert.match(JSON.parse((await store.getSession(s.id)).map_json).strategy.summary, /3 vans/, 'the plan reads the map');
});

test('notes are read again only when something may be out of date, and only known texts change', () => {
  const texts = [{ id: 'note:a', text: 'You collect with your one van.' }, { id: 'summary:people', text: 'You and 2 helpers.' }];
  assert.equal(mayBeStale('We open at 9 and sell sofas.', texts).length, 0);
  assert.equal(mayBeStale('We have one van.', texts).length, 0);
  assert.equal(mayBeStale('i have 3 vans', texts).length, 2);
  assert.equal(mayBeStale('and 6 guys', texts).length, 2, 'guys and helpers are both people');
  assert.equal(mayBeStale('Actually we don’t deliver', texts).length, 2);
  assert.equal(withNewAmounts('You collect with your one van.', 'i have 3 vans'), 'You collect with your 3 vans.');
  const at = { map: { people: { summary: 'You and 2 helpers.', status: 'done' } }, notes: [{ id: 'a', text: 'x' }], insight: '' };
  assert.deepEqual(applyTexts(at, [{ id: 'note:zz', text: 'new' }, { id: 'summary:money', text: 'new' }, { id: 'note:a', text: ' ' }], { turn: 3, source: 5 }), at);
});

test('the pricing page tells the server’s own monthly limit; the home page says free during early access, as pricing does, but not the limit', async () => {
  const n = config.assistantCredits, home = await read('index.html'), pricing = await read('pricing.html');
  assert.doesNotMatch(home, /messages a month/i);
  for (const page of [home, pricing]) assert.match(page, /free during early access/i);
  for (const [page, name] of [[home, 'home'], [pricing, 'pricing']]) for (const [, found] of page.matchAll(/up to (\d+) (?:message credits|messages)/gi)) assert.equal(Number(found), n, name);
  assert.match(home.match(/<main[\s\S]*<\/main>/)[0], /href="\/pricing"/, 'the price is one tap away on the page, not only in the footer');
});

test('signup page: the agree row holds no link, fields name their own error, photos are answered plainly', async () => {
  const js = await read('app/assets/onboard.js');
  const row = js.match(/<label class="check sp-agree">[\s\S]*?<\/label>/)[0];
  assert.doesNotMatch(row, /<a |checked/);
  assert.match(js, /aria-describedby="\$\{id\}-err"/);
  assert.match(js, /can’t read photos in this chat/);
  assert.match(await read('app/assets/assistant.js'), /'image\/png,image\/jpeg/, 'the workspace does take photos, as the message says');
  assert.doesNotMatch(await read('app/assets/app-brand.css'), /:has\([^{]*:has\(/, 'browsers drop a :has inside a :has');
});
