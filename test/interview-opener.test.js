/* Rodo's first question in the onboarding interview (onboarding.js, prompts.js). When he was told what the
   business does (the team's note on a New client invite, or the sector and note of an access request), he
   builds on it instead of asking, and keeps it in mind for the whole interview. Mock AI, in-memory store. */
import { test } from 'node:test';
import assert from 'node:assert/strict';

Object.assign(process.env, {
  AWS_LAMBDA_FUNCTION_NAME: 'baselattice-opener-test', AI_MODE: 'mock', TABLE_NAME: '', WORKER_FUNCTION: '', MAIL_FROM: '',
  ADMIN_PASSWORD: 'opener-test-admin-password', SESSION_SECRET: 'b'.repeat(40), PUBLIC_URL: 'http://localhost', GTM_ID: '', META_PIXEL_ID: '',
});
const { app } = await import('../server/app.js');
const store = await import('../server/store.js');
const { openerText, knownQuestion } = await import('../server/prompts.js');
const server = app.listen(0, '127.0.0.1');
await new Promise(resolve => server.once('listening', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
test.after(() => server.close());

let n = 0;
function client() {
  const jar = {}, ip = `198.51.100.${++n}`;
  const req = async (path, body) => {
    const r = await fetch(base + path, { method: body === undefined ? 'GET' : 'POST', headers: { 'Content-Type': 'application/json', 'CloudFront-Viewer-Address': `${ip}:1`, Cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ') }, body: body === undefined ? undefined : JSON.stringify(body) });
    for (const c of r.headers.getSetCookie()) { const f = c.split(';')[0]; const i = f.indexOf('='); jar[f.slice(0, i)] = f.slice(i + 1); }
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  req.jar = jar;
  return req;
}
const ok = r => { assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body; };
const invite = details => store.createInvite({ max_sessions: 1, budget_usd: null, expires_at: new Date(Date.now() + 864e5).toISOString(), ...details });
async function opened(inv) {
  const owner = client();
  ok(await owner('/api/invite/redeem', { code: inv.code }));
  const id = Object.values(owner.jar).map(t => store.sessionIdFor(decodeURIComponent(t))).find(Boolean);
  const before = await store.getSession(id);
  const s = ok(await owner('/api/session/consent', { agree: true }));
  return { owner, id, before, first: s.messages[0].content, s };
}

test('a New client with a note: BaseLattice knows the business and asks a first question built on it', async () => {
  const { owner, id, before, first } = await opened(await invite({ label: 'Meshal Biriyani', name: 'Meshal', about: 'Biryani cooked at home and delivered to homes' }));
  assert.equal(before.business_name, 'Meshal Biriyani', 'the invite names the business');
  assert.match(first, /^Hi Meshal, I'm BaseLattice\. /);
  assert.doesNotMatch(first, /what do you do/i, 'he does not ask what he was told');
  assert.match(first, /Meshal Biriyani/);
  assert.equal((first.match(/\?/g) || []).length, 1, 'one question');
  assert.equal((await store.getSession(id)).about, 'Biryani cooked at home and delivered to homes', 'kept for the whole interview');
  assert.equal(ok(await owner('/api/session/consent', { agree: true })).messages.length, 1, 'agreeing again adds nothing');
});

test('without a note, the usual opening question; a practice business and "Other" are named, not described', async () => {
  let o = await opened(await invite({ label: 'Invite' }));
  assert.equal(o.first, "Hi, I'm BaseLattice. Tell me a bit about your business: what do you do, and who is it for? A sentence or two is plenty.");
  assert.ok(!o.before.business_name, 'an unnamed invite names no business');
  o = await opened(await invite({ label: 'TEST – Sam Cafe', student_id: 'st-1' }));
  assert.equal(o.before.business_name, 'Sam Cafe');
  assert.match(o.first, /^Hi, I'm BaseLattice\. Tell me a bit about Sam Cafe: what do you do, and who is it for\?/);
  const visitor = client();
  ok(await visitor('/api/access-request', { name: 'Huda Saleh', email: 'huda@example.com', business: 'Huda Crafts', sector: 'Other', offer: 'pilot', consent: true }));
  const r = (await store.listRequests()).find(x => x.business === 'Huda Crafts');
  o = await opened(await invite({ label: 'Huda Crafts', request_id: r.id }));
  assert.match(o.first, /^Hi Huda, I'm BaseLattice\. Tell me a bit about Huda Crafts: what do you do, and who is it for\?/);
  assert.equal((await store.getSession(o.id)).about, undefined);
});

test('an access request with a note: the owner\'s own words count too', async () => {
  const visitor = client();
  ok(await visitor('/api/access-request', { name: 'Omar Aziz', email: 'omar@example.com', business: 'Aziz Tiles', sector: 'Retail', note: 'We sell imported tiles to builders.', offer: 'pilot', consent: true }));
  const r = (await store.listRequests()).find(x => x.business === 'Aziz Tiles');
  const o = await opened(await invite({ label: 'Aziz Tiles', request_id: r.id }));
  assert.match(o.first, /^Hi Omar, I'm BaseLattice\. /);
  assert.doesNotMatch(o.first, /what do you do/i);
  assert.equal((await store.getSession(o.id)).about, "Sector: Retail\nIn the owner's words: We sell imported tiles to builders.");
});

test('the opening words are tidied: no second greeting, one line, ending with the question', () => {
  const who = { name: 'Meshal Chalil', business: 'Meshal Biriyani' };
  assert.equal(openerText(who, "Hi Meshal, I'm BaseLattice. Biryani from your home kitchen, then.\nWho orders most: family, offices or parties?"),
    "Hi Meshal, I'm BaseLattice. Biryani from your home kitchen, then. Who orders most: family, offices or parties?");
  assert.equal(openerText(who, 'I’m BaseLattice. Who orders most?'), "Hi Meshal, I'm BaseLattice. Who orders most?");
  assert.equal(openerText(who, 'Tell me more about your biryani.'), `Hi Meshal, I'm BaseLattice. ${knownQuestion('Meshal Biriyani')}`, 'not a question: the customer question');
  assert.equal(openerText(who, `${'Very long. '.repeat(30)}Who orders?`), `Hi Meshal, I'm BaseLattice. ${knownQuestion('Meshal Biriyani')}`, 'too long');
  assert.equal(openerText({}, ''), "Hi, I'm BaseLattice. Let’s start with your customers: who buys from you, and how do they usually order?");
});
