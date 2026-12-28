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
const server = app.listen(0, '127.0.0.1');
await new Promise(resolve => server.once('listening', resolve));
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

test('BaseLattice answers with cards built from real data, and changes wait for Allow', async () => {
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

  const leadId = await store.createRequest({ business: 'BaseLattice Test Bakery', name: 'Ana', email: 'ana@example.com' });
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

  // Someone new, by email: an Allow card that makes the invite and emails it.
  const fresh = (await a('/api/admin/rodo/chat', { text: 'we have to give access to sam@newco.com for a new access' })).body.messages[1].actions[0];
  assert.equal(fresh.kind, 'invite_email');
  assert.deepEqual(fresh.request.body, { label: 'Newco', email: 'sam@newco.com', theme: 'request', expires_days: 30 });
  const made = await a(fresh.request.url, fresh.request.body, fresh.request.method);
  assert.equal(made.status, 200);
  assert.ok(made.body.code && made.body.link, 'the invite exists, with a link to send');

  const pause = (await a('/api/admin/rodo/chat', { text: 'pause the AI please' })).body.messages[1].actions[0];
  assert.equal(pause.kind, 'pause_ai');
  assert.equal((await a(`/api/admin/rodo/actions/${pause.id}`, { status: 'denied' })).body.action.status, 'denied');

  const home = (await a('/api/admin/rodo/chat', { text: 'add a module to update content in homepage' })).body.messages[1];
  assert.equal(home.cards[0].type, 'page', 'a job that already has a page goes there');
  assert.equal(home.cards[0].href, '#text');
  assert.equal(home.actions.length, 0, 'no module for it');
  const vague = (await a('/api/admin/rodo/chat', { text: 'add a module to send newsletters' })).body.messages[1];
  assert.equal(vague.actions.length, 0, 'test mode does not guess a module from a sentence');

  // How did onboarding go: Rodo reads that client's own chat (read-only).
  const chatter = await store.createSession('rodo-chat-read-token', null, 'Chatty Cafe');
  await store.addMessage(chatter.id, 'assistant', 'What does a normal day look like?');
  await store.addMessage(chatter.id, 'user', 'I am not sure what you mean by stock levels.');
  const went = (await a('/api/admin/rodo/chat', { text: 'how did onboarding go for chatty cafe? any blockers?' })).body.messages[1];
  assert.match(went.text, /2 onboarding messages/);
  assert.match(went.text, /not sure what you mean by stock levels/);

  const chat = await a('/api/admin/rodo/chat');
  assert.equal(chat.body.messages.length, 14);
  assert.equal((await a('/api/admin/rodo/clear', {})).body.messages.length, 0);
});

test('the admin adds its own module through BaseLattice, then keeps records in it', async () => {
  const a = client();
  await adminLogin(a);
  const answer = (await a('/api/admin/rodo/chat', { text: 'Add a module for suppliers' })).body.messages[1];
  const p = answer.actions.find(x => x.kind === 'create_module');
  assert.ok(p, 'BaseLattice proposes the module on an Allow card');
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

test('BaseLattice asks first, then offers options: ready now, now plus a build request, or build it first', async () => {
  const a = client();
  await adminLogin(a);
  await a('/api/admin/rodo/clear', {});
  const asked = (await a('/api/admin/rodo/chat', { text: 'Create a module to send a proposal to customers' })).body.messages[1];
  assert.equal(asked.actions.length, 0, 'questions first, nothing proposed yet');
  assert.match(asked.text, /\?/);

  const plan = (await a('/api/admin/rodo/chat', { text: 'For the proposal: a PDF and send it by email please' })).body.messages[1];
  assert.deepEqual(plan.actions.map(x => [x.option, x.kind, x.plan || '']), [[1, 'create_module', 'now'], [2, 'create_module', 'now_later'], [3, 'build_request', '']]);
  assert.equal(new Set(plan.actions.map(x => x.group)).size, 1, 'one set of options');
  assert.equal(plan.actions[0].module.item.document.name, 'Proposal', 'the PDF is ready now');
  assert.match(plan.actions[0].summary, /Not included: send the proposal/);

  // Choose option 2: the module is made, the email part goes to the team, the other options are set aside.
  const two = plan.actions[1];
  const made = await a(two.request.url, { proposal: two.id });
  assert.equal(made.status, 200);
  assert.equal(made.body.module.item.document.name, 'Proposal');
  assert.equal((await a(`/api/admin/rodo/actions/${two.id}`, { status: 'done' })).status, 200);
  const after = (await a('/api/admin/rodo/chat')).body.messages.at(-1).actions;
  assert.deepEqual(after.map(x => x.status), ['skipped', 'done', 'skipped']);
  assert.equal((await a(plan.actions[2].request.url, { proposal: plan.actions[2].id })).status, 409, 'a set-aside option cannot run');

  const builds = (await a('/api/admin/rodo/builds')).body.builds;
  assert.equal(builds[0].title, 'Proposals');
  assert.equal(builds[0].module_key, 'proposals');
  assert.deepEqual(builds[0].needs.map(n => [n.capability, n.readiness]), [['email', 'setup']]);
  assert.equal(builds[0].ready_now, false);
  const brief = (await a('/api/admin/rodo/brief')).body.cards[1];
  assert.ok(brief.items.some(i => /build request/.test(i.label)), 'the team sees it under Needs you');
  assert.equal((await a(`/api/admin/rodo/builds/${builds[0].id}`, { status: 'done' })).body.build.status, 'done');
  assert.equal((await a(`/api/admin/rodo/builds/${builds[0].id}`, { status: 'maybe' })).status, 400);
});

test('BaseLattice tells Meshal what clients asked for: added for them, not possible yet, and requests waiting for it', async () => {
  const a = client();
  await adminLogin(a);
  await a('/api/admin/rodo/clear', {});
  const invite = await store.createInvite({ label: 'Ask Co', max_sessions: 1, budget_usd: null, expires_at: new Date(Date.now() + 864e5).toISOString(), email: 'ask@example.com', name: 'Owner' });
  const s = await store.createSession(store.randomToken(), invite.code, 'Ask Co');
  await store.createPilot(s.id, { revision: 1, id: s.id, businessName: 'Ask Co', status: 'active', createdAt: new Date().toISOString() });
  await store.wsCreate(s.id, { type: 'made_module', key: 'contracts', version: 1, status: 'ACTIVE', spec: { name: 'Contracts', purpose: 'Agreements with clients.', needs: [{ capability: 'esign', what: 'Clients sign online' }] } });
  const cr = await store.wsCreate(s.id, { type: 'change_request', title: 'Barcode scan', details: 'Scan items at the door.', status: 'recorded' });

  const brief = (await a('/api/admin/rodo/brief')).body.cards;
  assert.ok(brief[1].items.some(i => /1 client request waits/.test(i.label)), 'Needs you says a request waits');
  const card = brief.find(c => c.type === 'client_requests');
  assert.ok(card, 'the brief shows what clients asked for');
  assert.equal(card.waiting[0].title, 'Barcode scan');
  const mod = card.modules.find(m => m.name === 'Contracts');
  assert.equal(mod.state, 'added');
  assert.deepEqual(mod.not_possible.map(n => n.what), ['Clients sign online'], 'and what is not possible yet');

  const reply = (await a('/api/admin/rodo/chat', { text: 'What have clients asked for?' })).body.messages[1];
  assert.equal(reply.cards[0].type, 'client_requests');
  const p = reply.actions[0];
  assert.equal(p.kind, 'accept_request');
  assert.match(p.summary, /Ask Co gets this message/);
  assert.equal((await store.wsGet(s.id, 'change_request', cr.id)).status, 'recorded', 'nothing changes before Allow');
  assert.equal((await a(p.request.url, p.request.body, p.request.method)).status, 200);
  assert.equal((await store.wsGet(s.id, 'change_request', cr.id)).status, 'accepted');
});

test('the button actions BaseLattice can suggest become the same requests the buttons send', async () => {
  const { buildProposal } = await import('../server/admin-rodo.js');
  const ch = { id: 'CH-2026-001', business: 'Fake Florist', status: 'rejected', priority: null };
  const reader = {
    invites: async () => [{ code: 'ABCD-1234', label: 'Leem', email: 'meshal@leem.com', expires_at: '2999-01-01', used_sessions: 0, max_sessions: 1 },
      { code: 'OLD1-0000', label: 'Old', email: 'x@y.com', expires_at: '2000-01-01', used_sessions: 0, max_sessions: 1 }],
    findClient: async q => (/sara/i.test(q) ? { id: 'sid1', business: 'Sara Bakes' } : null),
    challenges: async () => [ch], points: async () => [{ id: 'RP-2026-001', title: 'Email sending', status: 'new', challenge_ids: [] }],
  };
  const p = (kind, target, amount = 0, note = '') => buildProposal({ kind, target, amount, note }, reader);
  assert.deepEqual((await p('resend_invite', 'meshal@leem.com')).request, { method: 'POST', url: '/api/admin/invites/ABCD-1234/resend', body: {} });
  assert.equal((await p('revoke_invite', 'ABCD-1234')).request.url, '/api/admin/invites/ABCD-1234/revoke');
  assert.equal(await p('revoke_invite', 'OLD1-0000'), null, 'an expired invite is left alone');
  assert.deepEqual((await p('set_monthly_cap', '', 80)).request.body, { limits: { monthlyUsd: 80 } });
  assert.deepEqual((await p('set_daily_cap', '', 5)).request.body, { limits: { dailyUsd: 5 } });
  assert.equal(await p('set_daily_cap', '', 0), null, 'a cap above zero');
  assert.deepEqual((await p('set_background', 'sara/review', 0)).request, { method: 'POST', url: '/api/admin/clients/sid1/background', body: { review: false } });
  assert.equal(await p('set_background', 'sara/everything', 1), null);
  assert.deepEqual((await p('set_challenge_business', 'sara bakes', 1)).request.body, { challenge: true });
  assert.deepEqual((await p('add_challenge', 'Fake Florist|Send flower orders to drivers', 0, 'Add a drivers list')).request.body, { business: 'Fake Florist', request: 'Send flower orders to drivers', suggestion: 'Add a drivers list' });
  assert.deepEqual((await p('reopen_challenge', 'ch-2026-001')).request.body, { reopen: true });
  assert.equal(await p('reject_challenge', 'CH-2026-001'), null, 'a reason is needed');
  assert.equal(await p('move_challenge', 'CH-2026-001/closed'), null, 'closing is only by retest');
  assert.deepEqual((await p('add_research', 'Email sending|CH-2026-001')).request.body, { title: 'Email sending', challenge_ids: ['CH-2026-001'] });
  assert.equal(await p('add_research', 'X|CH-2099-999'), null, 'linked challenges must exist');
  assert.deepEqual((await p('move_research', 'RP-2026-001/done', 0, 'Not needed now')).request.body, { status: 'done', done_reason: 'Not needed now' });
  assert.equal(await p('set_theme', 'dark'), null, 'the admin look is fixed now');
});

test('A pasted picture is read with its message; only its name is kept in the chat', async () => {
  const { readPicture, withPicture } = await import('../server/admin-rodo.js');
  const png = Buffer.from('89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8ffff3f0005fe02fea7d6a4d60000000049454e44ae426082', 'hex').toString('base64');
  assert.equal(readPicture(undefined), null);
  assert.throws(() => readPicture({ mediaType: 'application/pdf', data: png }), /PNG, JPG/);
  assert.throws(() => readPicture({ mediaType: 'image/png', data: 'not base64!' }), /PNG, JPG/);
  assert.throws(() => readPicture({ mediaType: 'image/png', data: 'A'.repeat(1500001) }), e => e.status === 413);
  const pic = readPicture({ name: 'sheet.png', mediaType: 'image/png', data: png });
  const sent = withPicture([{ role: 'user', content: 'hi' }, { role: 'assistant', content: 'hello' }, { role: 'user', content: 'what is this?' }], pic);
  assert.equal(sent[2].content[0].type, 'image', 'the picture goes first in the newest turn');
  assert.equal(sent[2].content[0].source.data, png);
  assert.equal(sent[2].content[1].text, 'what is this?');
  assert.equal(sent[0].content, 'hi', 'earlier turns stay text');

  const a = client();
  await adminLogin(a);
  const r = await a('/api/admin/rodo/chat', { text: '', picture: { name: 'sheet.png', mediaType: 'image/png', data: png } });
  assert.equal(r.status, 200, 'a picture alone is enough to send');
  assert.deepEqual(r.body.messages[0].picture, { name: 'sheet.png' });
  assert.match(r.body.messages[1].text, /picture/);
  const saved = (await a('/api/admin/rodo/chat')).body.messages.find(m => m.id === r.body.messages[0].id);
  assert.deepEqual(saved.picture, { name: 'sheet.png' }, 'the chat keeps the name, never the picture');
  assert.equal(JSON.stringify(saved).includes(png), false);
  assert.equal((await a('/api/admin/rodo/chat', { text: 'x', picture: { mediaType: 'text/html', data: png } })).status, 400);
});

test('BaseLattice sees the students programme and can message the students, after Allow', async () => {
  const a = client();
  await adminLogin(a);
  const inv = (await a('/api/admin/students/invite', { email: 'rodo-student@example.com', name: 'Hana Rafeeq', track: 'qa' })).body;
  const st = client();
  assert.equal((await st('/api/student/setup', { token: new URL(inv.link).searchParams.get('invite'), name: 'Hana Rafeeq', password: 'a-long-password', accept_terms: true })).status, 200);
  // Rodo reads them: every student in one line, and one of them in detail. Students are not clients.
  const who = (await a('/api/admin/rodo/chat', { text: 'how are the students doing?' })).body.messages.at(-1);
  assert.match(who.text, /1 active student: Hana Rafeeq \(QA, day /);
  const one = (await a('/api/admin/rodo/chat', { text: 'how is hana doing today?' })).body.messages.at(-1);
  assert.match(one.text, /Hana Rafeeq \(QA\): standup not started; 0 of 13 videos watched/);
  // A message to all of them: an Allow card with the same request as Send on the Students page.
  const reply = (await a('/api/admin/rodo/chat', { text: 'send a message to all students asking how it is going' })).body.messages.at(-1);
  const p = reply.actions[0];
  assert.equal(p.kind, 'message_students');
  assert.equal(p.title, 'Message all students (1)');
  assert.deepEqual(p.request, { method: 'POST', url: '/api/admin/student-notices', body: { to: 'all', title: 'How is it going?', body: 'Hi! How is your internship going so far? Tell us in your end-of-day note today: what is going well, and what is hard.', hours: '1d' } });
  assert.match(p.summary, /^Every active student sees “How is it going\?”: Hi! .* It pops up in the portal within a minute and stays up for 1 day\.$/);
  assert.deepEqual((await st('/api/student/pulse', {})).body.notices, [], 'nothing is sent before Allow');
  assert.equal((await a(p.request.url, p.request.body, p.request.method)).status, 200);
  assert.equal((await a(`/api/admin/rodo/actions/${p.id}`, { status: 'done' })).body.action.status, 'done');
  assert.deepEqual((await st('/api/student/pulse', {})).body.notices.map(n => n.title), ['How is it going?'], 'the student sees it in the portal');
});

test('a message to students needs a title, the text, and all students or one active student', async () => {
  const { buildProposal } = await import('../server/admin-rodo.js');
  const students = [{ id: 'st1', name: 'Hana Rafeeq', status: 'active' }, { id: 'st2', name: 'Old Intern', status: 'ended' }];
  const reader = { students: async () => students, findStudent: async q => students.find(s => s.id === q || s.name.toLowerCase().startsWith(String(q).toLowerCase())) || null };
  const p = (target, title, note, amount = 0) => buildProposal({ kind: 'message_students', target, amount, note, title }, reader);
  assert.deepEqual((await p('hana', 'Please send your standup', 'It is ready on the Today page.', 4)).request.body, { to: 'st1', title: 'Please send your standup', body: 'It is ready on the Today page.', hours: '4h' });
  assert.equal((await p('st1', 'Hi', 'Hello')).title, 'Message Hana Rafeeq');
  assert.match((await p('st1', 'Hi', 'Hello')).summary, /^Hana Rafeeq sees “Hi”: Hello\. It pops up/);
  assert.deepEqual((await p('All', 'Hi', 'Line one\r\n\n\n\nLine two', 72)).request.body, { to: 'all', title: 'Hi', body: 'Line one \n\nLine two', hours: '3d' });
  assert.equal(await p('old', 'Hi', 'Hello'), null, 'an ended student does not see messages');
  assert.equal(await p('nobody', 'Hi', 'Hello'), null);
  assert.equal(await p('all', '', 'Hello'), null, 'a title is needed');
  assert.equal(await p('all', 'Hi', '   '), null, 'and the text');
});
