/* Rodo chat after the Time House test (23 Dec 2026, group 2). A file message runs in the background like any other
   (B26) and its spreadsheet stays for the chat (B27), with its true size (B13) and its figures kept in Memory (B77).
   Every reply says which chat it went to (B70). A spent AI budget says so and when it opens again (B22), and each
   workspace has its own daily budget (B24). A module change over the hourly limit says when it can start and is
   kept that way (B80); Rodo's "Done" goes into the chat it was asked from (B43). Mock AI, in-memory store. */
import { test } from 'node:test';
import assert from 'node:assert/strict';

Object.assign(process.env, {
  AWS_LAMBDA_FUNCTION_NAME: 'baselattice-chat-jobs-test', AI_MODE: 'mock', TABLE_NAME: '', WORKER_FUNCTION: '', MAIL_FROM: '',
  ADMIN_PASSWORD: 'chat-jobs-test-admin-password', SESSION_SECRET: 'j'.repeat(40), PUBLIC_URL: 'http://localhost', GTM_ID: '', META_PIXEL_ID: '',
  ASSISTANT_CREDITS: '40',
});
const { app } = await import('../server/app.js');
(await import('../server/open-workspace.js')).straight.on = false;
const store = await import('../server/store.js');
const { readFile, turnContent, ASSISTANT_SYSTEM } = await import('../server/assistant.js');
const { limitWords, reopensAt, localClock, LimitError } = await import('../server/errors.js');
const server = app.listen(0, '127.0.0.1');
await new Promise(resolve => server.once('listening', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
test.after(() => server.close());

let n = 0;
function client(jar = {}, ip = `203.0.113.${100 + ++n}`) {
  const call = async (path, body) => {
    const r = await fetch(base + path, { method: body === undefined ? 'GET' : 'POST', headers: { 'Content-Type': 'application/json', 'CloudFront-Viewer-Address': `${ip}:1`, Cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ') }, body: body === undefined ? undefined : JSON.stringify(body) });
    for (const c of r.headers.getSetCookie()) { const f = c.split(';')[0]; const i = f.indexOf('='); jar[f.slice(0, i)] = f.slice(i + 1); }
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  call.ip = ip;
  return call;
}
const plan = {
  business_name: 'Watch Co', one_line: 'x', how_it_makes_money: 'x', strategy: { name: 'x', what_you_offer: 'x', why_it_wins: 'x', where_it_can_cost: 'x' },
  stages: [{ name: 'x', what_happens: 'x', value_created: 'x', risk: 'x' }], signals: [], playbooks: [], measures: [], roles: [],
  first_workflow: { name: 'x', why_first: 'x', steps: ['x'] }, assumptions: [],
};
const ok = r => { assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body; };
async function workspace() {
  const invite = await store.createInvite({ label: 'Watch Co', max_sessions: 1, budget_usd: null, expires_at: new Date(Date.now() + 864e5).toISOString(), email: `j${++n}@example.com`, name: 'Owner' });
  const token = store.randomToken();
  const s = await store.createSession(token, invite.code);
  await store.addFramework(s.id, 1, JSON.stringify(plan));
  await store.updateSession(s.id, { status: 'framework', business_name: 'Watch Co' });
  const owner = client({ bl_s: token });
  assert.equal((await owner('/api/session/review', { version: 1, checks: {} })).status, 200);
  const conf = await owner('/api/session/confirm', {});
  const p = client();
  assert.equal((await p('/api/pilot/access/redeem', { token: new URL(conf.body.access.url).searchParams.get('token') })).status, 200);
  ok(await p('/api/ws/setup', { companyName: 'Watch Co', teamSize: '2-5', currency: 'AED', theme: 'light', accent: 'green' }));
  ok(await p('/api/assistant'));
  return { p, id: s.id };
}
const sheet = rows => ['Name,Qty', ...Array.from({ length: rows }, (_, i) => `Watch ${i + 1},${i + 1}`)].join('\n');

test('a file message is a background job like any other: the reply comes from the job, and the chat is named at once (B26, B70)', async () => {
  const { p, id } = await workspace();
  const before = ok(await p('/api/assistant')).credits.left;
  const r = ok(await p('/api/assistant', { text: 'What is in this file?', chat: 'new', now: '2026-12-24T09:30', file: { name: 'stock.csv', kind: 'table', text: sheet(3), rows: 3 } }));
  assert.equal(r.job.status, 'done');
  assert.ok(r.chat && r.chats.some(c => c.id === r.chat), 'the reply says which chat it went to');
  assert.equal(r.credits.left, before - 5, 'a file uses 5 credits');
  assert.ok(r.messages.some(m => m.role === 'user' && m.content.startsWith('Attached: stock.csv')));
  // The job's own reply, as the page reads it while it waits, carries the chat and the chat list too (B70).
  const j = ok(await p(`/api/assistant/jobs/${r.job.id}`));
  assert.equal(j.chat, r.chat); assert.ok(Array.isArray(j.chats));
  // The spreadsheet stays beside the chat, so a follow-up can read it again (B27).
  const mine = (await store.chatMessages(id, r.chat)).find(m => m.role === 'user');
  assert.equal(mine.file_ref.kind, 'table'); assert.equal(mine.file_ref.rows, 3);
  assert.equal(await store.wsFileParts(id, mine.file_ref.fid, mine.file_ref.parts), sheet(3));
});

test('a picture is read once and not kept; a follow-up in the same chat stays in that chat (B26, B70)', async () => {
  const { p, id } = await workspace();
  const pic = { name: 'receipt.jpg', kind: 'image', mediaType: 'image/jpeg', data: Buffer.from('not really a jpeg').toString('base64') };
  const r = ok(await p('/api/assistant', { text: 'Read this', chat: 'new', file: pic }));
  const mine = (await store.chatMessages(id, r.chat)).find(m => m.role === 'user');
  assert.deepEqual(mine.file_ref, { name: 'receipt.jpg', kind: 'image' }, 'only the name is kept');
  const job = await store.getAssistantJob(id, r.job.id);
  assert.equal(job.status, 'done');
  const next = ok(await p('/api/assistant', { text: 'And the total?', chat: r.chat, operationId: 'follow-up-0001' }));
  assert.equal(next.chat, r.chat);
  assert.equal((await store.chatMessages(id, r.chat)).filter(m => m.role === 'user').length, 2);
});

test('a spreadsheet says its true size, and a follow-up still has it (B13, B27)', () => {
  // 401 wide rows (about 48,000 characters): a page from before 24 Dec 2026 sent the first 40,000, cut inside a row.
  const big = ['Name,Qty,Description', ...Array.from({ length: 401 }, (_, i) => `Watch ${i + 1},${i + 1},${'Steel case, sapphire glass, leather strap. '.repeat(2).replace(/,/g, ';')}`)].join('\n');
  const f = readFile({ name: 'stock.csv', kind: 'table', text: big.slice(0, 40000), cut: true, rows: 401 });
  assert.equal(f.rows, 401); assert.ok(f.kept < 401 && f.kept > 100, String(f.kept)); assert.ok(f.cut);
  assert.ok(f.text.split('\n').at(-1).endsWith('strap. '), 'never half a row');
  const said = turnContent('How many watches?', f, '2026-12-24T09:30');
  assert.match(said, new RegExp(`Attached spreadsheet "stock.csv" as CSV with 401 rows; only the first ${f.kept} fit here`));
  const later = turnContent('Which has the most?', null, '2026-12-24T09:35', { name: 'stock.csv', kind: 'table', text: sheet(3), rows: 3 });
  assert.match(later, /Earlier in this chat the owner attached the spreadsheet "stock\.csv" with 3 rows\. It still applies to this message:\nName,Qty/);
  const pic = turnContent('And the date?', null, null, { name: 'receipt.jpg', kind: 'image', gone: true });
  assert.match(pic, /attached "receipt\.jpg" \(a picture\)\. It is not attached again/);
});

test('times reach BaseLattice with the owner’s clock, and its rules ask for local times and amounts as the lists show them (B107, B73, B44)', () => {
  const now = new Date(Date.now() + 4 * 3600e3), pad = x => String(x).padStart(2, '0');
  const dubai = `${now.getUTCFullYear()}-${pad(now.getUTCMonth() + 1)}-${pad(now.getUTCDate())}T${pad(now.getUTCHours())}:${pad(now.getUTCMinutes())}`;
  assert.match(turnContent('When did it go live?', null, dubai), /\(UTC\+04:00\)\. Times saved in records and history are UTC: say every time in the owner's local time\]/);
  assert.match(ASSISTANT_SYSTEM, /thousands separators, two decimals for money, and the currency code/);
  assert.doesNotMatch(ASSISTANT_SYSTEM, /Go back to version N/);
});

test('figures from a report are kept in Memory with the file’s name and day, and the owner is told (B77)', async () => {
  const { p, id } = await workspace();
  const r = ok(await p('/api/assistant', { text: 'Here is last month', chat: 'new', now: '2026-12-24T09:30', file: { name: 'November report.csv', kind: 'table', text: sheet(5), rows: 5 } }));
  assert.match(r.messages.at(-1).content, /I’ve kept one figure from this file in Memory, so I can use it in later chats\./);
  const notes = await store.wsMemoryList(id);
  assert.ok(notes.some(m => m.text === 'From the file "November report.csv" (shared 24 Dec 2026):\n- (Test mode) Rows in this report: 5'), JSON.stringify(notes.map(m => m.text)));
});

test('when the AI is off or a budget is spent, BaseLattice says which and when, and the credit comes back (B22)', async () => {
  const { p } = await workspace();
  const before = ok(await p('/api/assistant')).credits.left;
  await store.setSetting('ai_enabled', false);
  try {
    const r = await p('/api/assistant', { text: 'Who owes me money?', chat: 'new', operationId: 'paused-0001' });
    assert.equal(r.status, 503);
    assert.equal(r.body.error, 'BaseLattice is paused just now. Your credit was returned, and everything that needs no AI keeps working.');
    assert.equal(ok(await p('/api/assistant')).credits.left, before);
  } finally { await store.setSetting('ai_enabled', true); }
  // A Dubai owner reads when it opens in their own time; a file's five credits are said as credits.
  const at = Date.parse('2026-12-24T16:10:00Z');
  assert.equal(reopensAt('2026-12-24T20:10', at), 'from 04:00 tomorrow');
  assert.equal(reopensAt('2026-12-25T02:10', Date.parse('2026-12-24T22:10:00Z')), 'from 04:00 today');
  assert.equal(reopensAt(null, at), 'from 00:00 UTC tomorrow');
  assert.match(limitWords(new LimitError('workspace', 'x'), null, { credits: 5 }), /^BaseLattice has used today’s AI allowance for this workspace\. It can answer again from 00:00 UTC (today|tomorrow)\. Your credits were returned, and everything that needs no AI keeps working\.$/);
  assert.match(limitWords(new LimitError('daily', 'x'), null), /^BaseLattice has reached today’s AI limit\. It can answer again/);
});

test('each workspace has its own daily AI budget, and the real cost replaces the reserved worst case (B24)', async () => {
  const limits = { monthlyUsd: 1000, dailyUsd: 1000, workspaceDailyUsd: 2 };
  const first = await store.reserveSpend({ worst: 1.5, workspaceId: 'ws-a', limits });
  assert.match(first.workspaceDay, /^WD#ws-a#\d{4}-\d{2}-\d{2}$/);
  await assert.rejects(store.reserveSpend({ worst: 1, workspaceId: 'ws-a', limits }), e => e instanceof LimitError && e.code === 'workspace');
  // Another workspace is not held back by the busy one.
  await store.reserveSpend({ worst: 1.5, workspaceId: 'ws-b', limits });
  // The call cost 0.20 in the end: the workspace has room again.
  await store.logCall({ session_id: 'ws-a', invite_code: null, onboarding: 0, purpose: 'assistant', model: 'm', input_tokens: 0, output_tokens: 0, cache_write_tokens: 0, cache_read_tokens: 0, cost_usd: 0.2, ok: 1, mock: 0 }, first);
  assert.ok(Math.abs((await store.workspaceSpend('ws-a')).usd - 0.2) < 1e-9);
  await store.reserveSpend({ worst: 1.5, workspaceId: 'ws-a', limits });
  // The admin's and students' calls are not a workspace's: nothing is held per workspace for them.
  const admin = await store.reserveSpend({ worst: 1.5, workspaceId: null, limits });
  assert.equal(admin.workspaceDay, undefined);
});

test('a module change over the hourly limit says when it can start, keeps a Try again, and says so after a reload (B80)', async () => {
  const { p, id } = await workspace();
  for (let i = 0; i < 20; i++) await store.rateLimit(`made-design:${id}:${p.ip}`, 20, 3600e3);
  const t = new Date(Date.now() + 4 * 3600e3), pad = x => String(x).padStart(2, '0');
  const dubai = `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}T${pad(t.getUTCHours())}:${pad(t.getUTCMinutes())}`;
  const r = await p('/api/ws/made/design', { change: 'Add a Colour field to Products', now: dubai });
  assert.equal(r.status, 429);
  // The next clock hour, in the owner's time (Dubai is 4 hours ahead of UTC).
  const next = pad((new Date(Date.now()).getUTCHours() + 5) % 24);
  assert.match(r.body.error, new RegExp(`^BaseLattice has made 20 changes this hour, so it can start this one from ${next}:00 (today|tomorrow)\\. Tap Try again then\\.$`));
  const v = ok(await p('/api/ws/made'));
  assert.equal(v.job.status, 'failed'); assert.equal(v.job.error, r.body.error); assert.equal(v.job.change, 'Add a Colour field to Products');
  assert.equal(localClock(Date.parse('2026-12-24T18:00:00Z'), '2026-12-24T21:37', Date.parse('2026-12-24T17:37:00Z')), 'from 22:00 today');
});

test('BaseLattice’s “Done” goes into the chat the change was asked from, not the chat open by then (B43)', async () => {
  const { p, id } = await workspace();
  const asked = await store.startAssistantChat(id);
  const other = await store.startAssistantChat(id);
  assert.equal(await store.currentAssistantChat(id), other);
  ok(await p('/api/ws/made/design', { change: 'Keep my suppliers and what they quote', now: '2026-12-24T10:00', chat: asked }));
  const said = (await store.chatMessages(id, asked)).filter(m => m.kind === 'setup');
  assert.equal(said.length, 1, 'BaseLattice’s message is in the chat it was asked from');
  assert.equal((await store.chatMessages(id, other)).filter(m => m.kind === 'setup').length, 0);
});

test('a long list comes back as a page that fits, with where the next one starts, so the lookup never fails (B67)', async () => {
  const made = await import('../server/made.js');
  const { createRodoTools } = await import('../server/rodo-tools.js');
  const F = (key, label, type, extra = {}) => ({ key, label, type, required: false, list: true, options: [], ref: '', help: '', number_format: '', number_reset: 'period', fill_from: '', formula: '', columns: [], rows_from: '', book: '', ...extra });
  const E = (key, name, plural, title, fields) => ({ key, base: 'item', role: 'product', name, plural, intro: '', empty: '', add: `Add ${name.toLowerCase()}`, title, contact: '[]', copy_to: '', open: 'page', fields: JSON.stringify(fields),
    period: { on: false, start: '', end: '', soon_days: 14, active: '', soon: '', ended: '' }, due: { on: false, field: '', done: '', label: '' }, document: { on: false, name: '', template: '', color: '' }, tiles: [] });
  const spec = made.designSpec({ intro: '', cannot: [], modules: [{ key: 'catalogue', name: 'Catalogue', purpose: 'Products.', icon: 'box', why: 'x', level_hint: 1, needs: [], books: '[]', rules: '[]', moves: '[]',
    entities: [E('product', 'Product', 'Products', 'name', [F('name', 'Name', 'text', { required: true }), F('about', 'About', 'text')])] }] }).modules[0];
  const records = [{ type: 'made_module', id: 'mod-1', key: 'catalogue', status: 'ACTIVE', spec },
    ...Array.from({ length: 20 }, (_, i) => ({ type: 'made', id: `prod-${i}`, app: 'catalogue', entity: 'product', values: { name: `Watch ${i + 1}`, about: 'Steel case. '.repeat(220) } }))];
  const out = await createRodoTools({ pilot: { id: 'ws-tools' }, records }).execute('get_module_records', { source: 'catalogue.product', limit: 20 });
  assert.ok(JSON.stringify(out).length <= 24000, 'it fits in one lookup');
  assert.ok(out.records.length >= 1 && out.records.length < 20, String(out.records.length));
  assert.equal(out.total, 20); assert.equal(out.nextOffset, out.records.length);
  assert.equal(out.shortened, `Only ${out.records.length} records fit in one read. Ask again with offset ${out.records.length} for the next ones.`);
});

test('Recents: BaseLattice\'s first welcome alone is no earlier chat; what the owner wrote before chats still is (24 Dec 2026)', async () => {
  const { p, id } = await workspace();
  assert.ok((await store.chatMessages(id, '')).some(m => m.kind === 'welcome'), 'the welcome came before any chat');
  const r = ok(await p('/api/assistant', { text: 'Hello', chat: 'new', now: '2026-12-24T09:30' }));
  assert.equal(r.job.status, 'done');
  assert.deepEqual(r.chats.map(c => c.id), [r.chat], 'Recents hold the new chat only, no "Earlier chat" with just the welcome in it');
  // An older workspace, where the owner wrote to Rodo before chats existed, keeps that conversation in Recents.
  await store.addAssistantMessage(id, { role: 'user', content: 'An old question', chat: '' });
  const later = ok(await p('/api/assistant'));
  assert.deepEqual(later.chats.map(c => [c.id, c.title]).at(-1), ['', 'Earlier chat']);
});
