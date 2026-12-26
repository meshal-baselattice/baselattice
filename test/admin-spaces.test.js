/* Admin requirements sheet (December 2026): password sign-in with a 5-hour session,
   the cost dashboard, the Clients space, live onboarding and the daily onboarding cap.
   Mock AI, in-memory store, email off. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adminLogin } from './admin-login.js';

Object.assign(process.env, {
  AI_MODE: 'mock', TABLE_NAME: '', WORKER_FUNCTION: '', MAIL_FROM: '', MAIL_ADMIN_TO: '', ANTHROPIC_ADMIN_KEY: '',
  ADMIN_PASSWORD: 'spaces-test-admin-password', SESSION_SECRET: 's'.repeat(40), PUBLIC_URL: 'http://localhost', GTM_ID: '', META_PIXEL_ID: '',
});
const { app } = await import('../server/app.js');
const store = await import('../server/store.js');
const server = app.listen(0, '127.0.0.1');
await new Promise(resolve => server.once('listening', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
test.after(() => server.close());

let n = 0;
function client() {
  const jar = {}, ip = `198.51.100.${++n}`;
  const call = async (path, body, method) => {
    const r = await fetch(base + path, { method: method || (body === undefined ? 'GET' : 'POST'), headers: { 'Content-Type': 'application/json', 'CloudFront-Viewer-Address': `${ip}:1`, Cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ') }, body: body === undefined ? undefined : JSON.stringify(body) });
    const cookies = r.headers.getSetCookie();
    for (const c of cookies) { const f = c.split(';')[0]; const i = f.indexOf('='); jar[f.slice(0, i)] = f.slice(i + 1); }
    return { status: r.status, body: await r.json().catch(() => null), cookies, raw: r };
  };
  call.jar = jar; call.ip = ip;
  return call;
}
const today = () => new Date().toISOString().slice(0, 10);

test('sign-in with the admin password; the session lasts 5 hours and signing out ends every session', async () => {
  const a = client();
  assert.equal((await a('/api/admin/costs')).status, 401, 'logged out: nothing but the sign-in page');
  assert.equal((await a('/api/admin/login', { password: 'wrong' })).status, 401);
  const ok = await adminLogin(a);
  assert.equal(ok.status, 200);
  const maxAge = Number(ok.cookies.join(';').match(/Max-Age=(\d+)/)[1]);
  assert.equal(maxAge, 5 * 3600, 'the session lasts 5 hours');
  assert.ok(Math.abs(Date.parse(ok.body.expiresAt) - Date.now() - 5 * 3600e3) < 60e3);
  assert.equal((await a('/api/admin/me')).status, 200);

  const b = client();
  assert.equal((await adminLogin(b)).status, 200);
  assert.equal((await b('/api/admin/logout', {})).status, 200);
  assert.equal((await b('/api/admin/me')).status, 401, 'signed out');
  assert.equal((await a('/api/admin/me')).status, 401, 'signing out ends the other sessions too');

  // A forged cookie is refused.
  const d = client();
  d.jar.bl_admin = `${Date.now() + 3600e3}.x.y`;
  assert.equal((await d('/api/admin/me')).status, 401);
});

test('cost dashboard: AI and total cost by source for any period; new sources and bill amounts', async () => {
  const a = client(); await adminLogin(a);
  // One live AI call logged today (Anthropic is added up by itself).
  await store.logCall({ session_id: null, invite_code: null, purpose: 'assistant', model: 'm', input_tokens: 1, output_tokens: 1, cache_write_tokens: 0, cache_read_tokens: 0, cost_usd: 0.25, ok: 1, mock: 0 }, null);

  let r = (await a('/api/admin/costs')).body;
  assert.deepEqual(r.sources.map(s => s.key), ['anthropic', 'google', 'aws']);
  assert.equal(r.to, today());
  assert.equal(r.from, `${today().slice(0, 7)}-01`, 'monthly by default');
  const anth = r.sources.find(s => s.key === 'anthropic');
  assert.equal(anth.method, 'log');
  assert.ok(Math.abs(anth.usd - 0.25) < 1e-9);

  assert.equal((await a('/api/admin/costs/entries', { source: 'anthropic', date: today(), usd: 1 })).status, 400, 'Anthropic is automatic');
  assert.equal((await a('/api/admin/costs/entries', { source: 'aws', date: '2999-01-01', usd: 1 })).status, 400, 'no future bills');
  assert.equal((await a('/api/admin/costs/entries', { source: 'aws', date: today(), usd: -1 })).status, 400);
  const aws = (await a('/api/admin/costs/entries', { source: 'aws', date: today(), usd: 12.5, note: 'December' })).body.entry;
  await a('/api/admin/costs/entries', { source: 'google', date: '2020-01-15', usd: 3 });

  r = (await a('/api/admin/costs')).body;
  assert.ok(Math.abs(r.ai_usd - 0.25) < 1e-9, 'AI cost: only sources marked AI');
  assert.ok(Math.abs(r.total_usd - 12.75) < 1e-9, 'total cost: every source');
  assert.equal(r.sources.find(s => s.key === 'google').usd, 0, 'an old bill is outside this period');

  // Custom period: every figure follows it.
  r = (await a('/api/admin/costs?from=2020-01-01&to=2020-01-31')).body;
  assert.equal(r.total_usd, 3);
  assert.equal(r.sources.find(s => s.key === 'anthropic').usd, 0);
  assert.equal((await a('/api/admin/costs?from=2020-02-01&to=2020-01-01')).status, 400);

  // A new service, counted as AI, gets its own card.
  const src = (await a('/api/admin/costs/sources', { name: 'Voice AI', ai: true })).body.sources.at(-1);
  assert.equal(src.key, 'voice-ai');
  await a('/api/admin/costs/entries', { source: 'voice-ai', date: today(), usd: 2 });
  r = (await a('/api/admin/costs')).body;
  assert.ok(Math.abs(r.ai_usd - 2.25) < 1e-9);
  assert.ok(Math.abs(r.total_usd - 14.75) < 1e-9);
  // Google can be marked as AI later.
  await a('/api/admin/costs/sources', { key: 'google', ai: true });
  assert.equal((await a('/api/admin/costs')).body.sources.find(s => s.key === 'google').ai, true);

  assert.equal((await a(`/api/admin/costs/entries/${aws.id}`, {}, 'DELETE')).status, 200);
  assert.ok(Math.abs((await a('/api/admin/costs')).body.total_usd - 2.25) < 1e-9);
});

test('clients: list, one screen per client, AI comment, contract; live onboarding and the daily cap', async () => {
  const a = client(); await adminLogin(a);
  const inv = await store.createInvite({ label: 'Mira Tiles', max_sessions: 1, budget_usd: null, expires_at: new Date(Date.now() + 864e5).toISOString() });
  const s = await store.createSession(store.randomToken(), inv.code, 'Mira Tiles');
  await store.updateSession(s.id, { status: 'interview', turns: 2, notes_json: JSON.stringify([{ id: 'n1', group: 'goals', kind: 'want', text: 'Wants to track tile orders' }]) });
  await store.addMessage(s.id, 'assistant', 'What do you sell?');
  await store.addMessage(s.id, 'user', 'Ceramic tiles for builders.');
  // Today's onboarding chat cost (calls for an onboarding carry its invite code).
  await store.logCall({ session_id: s.id, invite_code: inv.code, purpose: 'interview', model: 'm', input_tokens: 1, output_tokens: 1, cache_write_tokens: 0, cache_read_tokens: 0, cost_usd: 0.4, ok: 1, mock: 0 }, null);

  const list = (await a('/api/admin/clients')).body.clients;
  const row = list.find(x => x.id === s.id);
  assert.equal(row.business, 'Mira Tiles');
  assert.equal(row.stage, 'Notes taken');
  assert.equal(row.has_pilot, false);

  let d = (await a(`/api/admin/clients/${s.id}`)).body;
  assert.equal(d.workspace, null);
  assert.deepEqual(d.chat.onboarding.map(m => m.role), ['assistant', 'user']);
  assert.equal(d.chat.notes[0].text, 'Wants to track tile orders');
  assert.deepEqual(d.wanted.notes, ['Wants to track tile orders']);
  assert.equal(d.steps.find(x => x.key === 'notes').done, true);
  assert.equal(d.steps.find(x => x.key === 'pilot').done, false);
  assert.equal((await a('/api/admin/clients/nope')).status, 404);

  const comment = (await a(`/api/admin/clients/${s.id}/comment`, {})).body.comment;
  assert.ok(['good', 'watch', 'act'].includes(comment.verdict));
  assert.ok(comment.looking_for && comment.headline);
  assert.equal((await a('/api/admin/clients')).body.clients.find(x => x.id === s.id).comment.verdict, comment.verdict);

  // Rodo behind the scenes: defaults keep today's behaviour; the admin turns each one on or off.
  assert.deepEqual(d.background, { jobs: true, review: true, modules: false, updated_at: null });
  assert.equal((await a(`/api/admin/clients/${s.id}/background`, { review: 'yes' })).status, 400);
  assert.equal((await a(`/api/admin/clients/${s.id}/background`, { other: true })).status, 400);
  assert.equal((await a('/api/admin/clients/nope/background', { jobs: false })).status, 404);
  await a(`/api/admin/clients/${s.id}/background`, { review: false, modules: true });
  d = (await a(`/api/admin/clients/${s.id}`)).body;
  assert.deepEqual({ ...d.background, updated_at: null }, { jobs: true, review: false, modules: true, updated_at: null });
  assert.deepEqual((await a('/api/admin/clients')).body.clients.find(x => x.id === s.id).background, { jobs: true, review: false, modules: true });

  // Contract: details, then the PDF, then download it.
  assert.equal((await a(`/api/admin/clients/${s.id}/contract`, { link: 'http://insecure' })).status, 400);
  await a(`/api/admin/clients/${s.id}/contract`, { title: 'Pilot agreement', sent_at: '2026-12-01', note: 'Sent by email' });
  const pdf = Buffer.from('%PDF-1.4\n% test contract\n');
  const up = await fetch(`${base}/api/admin/clients/${s.id}/contract/file?name=mira.pdf`, { method: 'POST', headers: { 'Content-Type': 'application/pdf', 'CloudFront-Viewer-Address': `${a.ip}:1`, Cookie: `bl_admin=${a.jar.bl_admin}` }, body: pdf });
  assert.equal(up.status, 200);
  const bad = await fetch(`${base}/api/admin/clients/${s.id}/contract/file`, { method: 'POST', headers: { 'Content-Type': 'application/pdf', Cookie: `bl_admin=${a.jar.bl_admin}` }, body: Buffer.from('not a pdf') });
  assert.equal(bad.status, 400);
  d = (await a(`/api/admin/clients/${s.id}`)).body;
  assert.equal(d.contract.title, 'Pilot agreement');
  assert.equal(d.contract.sent_at, '2026-12-01');
  assert.equal(d.contract.file.name, 'mira.pdf');
  const dl = await fetch(`${base}/api/admin/clients/${s.id}/contract/file`, { headers: { Cookie: `bl_admin=${a.jar.bl_admin}` } });
  assert.equal(dl.headers.get('content-type'), 'application/pdf');
  assert.deepEqual(Buffer.from(await dl.arrayBuffer()), pdf);
  assert.equal((await fetch(`${base}/api/admin/clients/${s.id}/contract/file`)).status, 401, 'downloads are for the admin only');

  // Live: the new customer and their chat show up, with today's onboarding cost against the cap.
  let live = (await a('/api/admin/live')).body;
  const lv = live.sessions.find(x => x.id === s.id);
  assert.equal(lv.live, true);
  assert.equal(lv.answers, 2);
  assert.equal(live.onboarding.cap, 5, 'US$5 a day unless the admin changes it');
  assert.ok(Math.abs(live.onboarding.usd - 0.4) < 1e-9);
  assert.equal(live.onboarding.reached, false);
  // A conversation begun from Start has no invite code; its calls carry onboarding: 1 and count too.
  await store.logCall({ session_id: 'a'.repeat(32), invite_code: null, onboarding: 1, purpose: 'interview', model: 'm', input_tokens: 1, output_tokens: 1, cache_write_tokens: 0, cache_read_tokens: 0, cost_usd: 0.1, ok: 1, mock: 0 }, null);
  live = (await a('/api/admin/live')).body;
  assert.ok(Math.abs(live.onboarding.usd - 0.5) < 1e-9, 'Start conversations count towards the cap');
  assert.equal(live.onboarding.stopsChats, false, 'chats already going can finish unless the admin says otherwise');
  await a('/api/admin/settings', { limits: { onboardingDailyUsd: 0.3, onboardingCapStopsChats: true } });
  live = (await a('/api/admin/live')).body;
  assert.equal(live.onboarding.cap, 0.3);
  assert.equal(live.onboarding.reached, true);
  assert.equal(live.onboarding.stopsChats, true);
  assert.equal((await store.getSetting('limits', {})).onboardingCapStopsChats, 1, 'stored as 1 or 0, as the onboarding app reads it');
  await a('/api/admin/settings', { limits: { onboardingCapStopsChats: 'yes' } });
  assert.equal((await store.getSetting('limits', {})).onboardingCapStopsChats, 1, 'only true or false changes it');
  assert.equal((await a('/api/admin/costs')).body.onboarding.reached, true);
  const watch = (await a(`/api/admin/sessions/${s.id}`)).body;
  assert.equal(watch.messages.length, 2);

  // Deleting the client removes what the admin kept for it.
  assert.equal((await a(`/api/admin/sessions/${s.id}`, { confirm: inv.code }, 'DELETE')).status, 200);
  assert.equal((await store.getSetting('client_admin', {}))[s.id], undefined);
  assert.equal((await a(`/api/admin/clients/${s.id}`)).status, 404);
});

test('case 02 row 17: the Cost page says which AI cap is full right now and what each refused today', async () => {
  const a = client(); await adminLogin(a);
  const limits = await store.getSetting('limits', {});
  try {
    await store.logCall({ session_id: null, invite_code: null, purpose: 'assistant', model: 'm', input_tokens: 1, output_tokens: 1, cache_write_tokens: 0, cache_read_tokens: 0, cost_usd: 0.5, ok: 1, mock: 0 }, null);
    const spent = (await store.spend()).today.usd;
    // A workspace's Rodo spent US$2 today: its own cap is US$2.
    await store.reserveSpend({ worst: 2, workspaceId: 'ws-row17', limits: { monthlyUsd: 1e6, dailyUsd: 1e6, workspaceDailyUsd: 5 } });
    await store.setSetting('limits', { ...limits, dailyUsd: 1e3, monthlyUsd: 1e4, workspaceDailyUsd: 2, interviewReserveUsd: 1 });
    let caps = (await a('/api/admin/costs')).body.limits.caps;
    const k = key => caps.find(c => c.key === key);
    assert.deepEqual(caps.map(c => c.key), ['daily', 'monthly', 'onboarding_day', 'workspace', 'onboarding']);
    assert.equal(k('daily').full, false);
    assert.equal(k('daily').reserve, 1);
    assert.equal(k('workspace').full, true, 'the workspace reached its own cap');
    assert.deepEqual(k('workspace').workspaces.map(w => w.id), ['ws-row17']);

    // The day is used up except the reserve: only interviews already going can go on.
    await store.setSetting('limits', { ...limits, dailyUsd: spent + 2.5, monthlyUsd: 1e4, interviewReserveUsd: 1 });
    caps = (await a('/api/admin/costs')).body.limits.caps;
    assert.equal(k('daily').full, false);
    assert.equal(k('daily').reserved, true);

    // A refused call is counted under its cap and makes that cap full for a while.
    await store.noteRefusal('daily'); await store.noteRefusal('daily');
    const r = (await a('/api/admin/costs')).body.limits;
    caps = r.caps;
    assert.equal(k('daily').full, true);
    assert.equal(k('daily').refused, 2);
    assert.equal(r.last_code, 'daily');
    assert.equal(k('monthly').refused, 0);
  } finally { await store.setSetting('limits', limits); }
});
