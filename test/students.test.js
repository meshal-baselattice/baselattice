/* Students programme (16 Dec 2026): admin invites by email, the student sets up on a computer,
   clocks in and out, does standup and the end-of-day note with Rodo, ticks tasks, logs bugs and
   watches onboarding videos. Mock AI, in-memory store, email off. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adminLogin } from './admin-login.js';

Object.assign(process.env, {
  AI_MODE: 'mock', TABLE_NAME: '', WORKER_FUNCTION: '', MAIL_FROM: '', MAIL_ADMIN_TO: '', ANTHROPIC_ADMIN_KEY: '', STUDENTS_URL: '',
  ADMIN_PASSWORD: 'students-test-admin-password', SESSION_SECRET: 's'.repeat(40), PUBLIC_URL: 'http://localhost', GTM_ID: '', META_PIXEL_ID: '',
});
const { app } = await import('../server/app.js');
const { localDate } = await import('../server/students.js');
const server = app.listen(0);
const base = `http://127.0.0.1:${server.address().port}`;
test.after(() => server.close());

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';
function client(ua = MAC, ip = '198.51.100.20') {
  const jar = {};
  return async (path, body) => {
    const r = await fetch(base + path, { method: body === undefined ? 'GET' : 'POST', headers: { 'Content-Type': 'application/json', 'User-Agent': ua, 'CloudFront-Viewer-Address': `${ip}:1`, Cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ') }, body: body === undefined ? undefined : JSON.stringify(body) });
    for (const c of r.headers.getSetCookie()) { const f = c.split(';')[0]; const i = f.indexOf('='); jar[f.slice(0, i)] = f.slice(i + 1); }
    return { status: r.status, body: await r.json().catch(() => null) };
  };
}
const today = localDate();
const later = new Date(Date.now() + 60 * 864e5).toISOString().slice(0, 10);

test('students: invite, set up on a computer, daily rhythm with Rodo, tasks, bugs, videos, admin view', async () => {
  const a = client();
  assert.equal((await a('/api/admin/students')).status, 401, 'admin only');
  await adminLogin(a);

  assert.equal((await a('/api/admin/students/invite', { email: 'nope', track: 'qa' })).status, 400);
  assert.equal((await a('/api/admin/students/invite', { email: 'sam@example.com', track: 'sales' })).status, 400);
  const inv = (await a('/api/admin/students/invite', { email: 'Sam@Example.com', name: 'Sam', track: 'qa' })).body;
  assert.equal(inv.student.email, 'sam@example.com');
  assert.equal(inv.student.status, 'invited');
  assert.equal(inv.email.sent, false, 'email off in tests: the link is shown to copy');
  assert.match(inv.link, /\/students\?invite=/);
  const token = new URL(inv.link).searchParams.get('invite');
  const id = inv.student.id;

  // A second invite to the same email while invited refreshes the link; the old one stops working.
  const again = (await a('/api/admin/students/invite', { email: 'sam@example.com', name: 'Sam', track: 'qa' })).body;
  assert.equal(again.student.id, id);
  const token2 = new URL(again.link).searchParams.get('invite');

  // Desktop only: a phone is refused before anything else.
  const phone = client(IPHONE, '198.51.100.21');
  const refused = await phone(`/api/student/invite?token=${token2}`);
  assert.equal(refused.status, 400);
  assert.equal(refused.body.code, 'desktop_only');

  const s = client(MAC, '198.51.100.22');
  assert.equal((await s(`/api/student/invite?token=${token}`)).status, 404, 'the replaced link no longer works');
  const look = (await s(`/api/student/invite?token=${token2}`)).body;
  assert.equal(look.email, 'sam@example.com');
  assert.equal(look.start_time, '09:00');

  assert.equal((await s('/api/student/setup', { token: token2, name: 'Sam', join_date: today, end_date: later, start_time: '09:00', end_time: '17:30', password: 'short' })).status, 400);
  assert.equal((await s('/api/student/setup', { token: token2, name: 'Sam', join_date: later, end_date: today, start_time: '09:00', end_time: '17:30', password: 'a-long-password' })).status, 400, 'end before join');
  assert.equal((await s('/api/student/setup', { token: token2, name: 'Sam', join_date: today, end_date: later, start_time: '09:00', end_time: '17:30', password: 'a-long-password' })).status, 200);
  assert.equal((await client(MAC, '198.51.100.23')(`/api/student/invite?token=${token2}`)).status, 404, 'single use');

  let me = (await s('/api/student/me')).body;
  assert.equal(me.student.join_date, today);
  assert.equal(me.student.pass, undefined, 'never the password hash');
  assert.equal(me.track.key, 'qa');
  assert.equal(me.videos.length, 10);
  assert.ok(me.tasks.length >= 8, 'week one copied in for the area');
  assert.match(me.openers.standup, /Standup/);

  // Clock: in → lunch → back → out; out of order is refused.
  assert.equal((await s('/api/student/clock', { action: 'lunch_in' })).status, 409);
  assert.equal((await s('/api/student/clock', { action: 'in' })).status, 200);
  assert.equal((await s('/api/student/clock', { action: 'in' })).status, 409, 'once a day');
  assert.equal((await s('/api/student/clock', { action: 'lunch_out' })).status, 200);
  assert.equal((await s('/api/student/clock', { action: 'out' })).status, 409, 'end lunch first');
  assert.equal((await s('/api/student/clock', { action: 'lunch_in' })).status, 200);

  // Standup with Rodo (canned AI walks the three questions, then writes the note).
  let chat;
  for (const m of ['Set up my laptop', 'Test the start page as a café owner', 'None']) chat = (await s('/api/student/chat', { mode: 'standup', message: m })).body.chat;
  assert.equal(chat.status, 'ready');
  assert.equal(chat.summary.today, 'Test the start page as a café owner');
  chat = (await s('/api/student/chat/submit', { mode: 'standup', summary: chat.summary })).body.chat;
  assert.ok(chat.submitted_at);
  assert.equal((await s('/api/student/chat', { mode: 'standup', message: 'more' })).status, 409, 'sent once');

  // End-of-day note can also be written straight into the form (e.g. when Rodo is unavailable).
  assert.equal((await s('/api/student/chat/submit', { mode: 'eod', summary: { did: 'Tested start' } })).status, 400, 'learned is needed');
  const eod = (await s('/api/student/chat/submit', { mode: 'eod', summary: { did: 'Tested start', learned: 'How invites work', blockers: 'None', tomorrow: 'Interview' } })).body.chat;
  assert.equal(typeof eod.late, 'boolean');
  assert.equal((await s('/api/student/clock', { action: 'out' })).status, 200);

  // Tasks: tick an assigned one; add, edit and remove one's own; cannot remove an assigned one.
  const assigned = me.tasks[0];
  assert.ok((await s(`/api/student/tasks/${assigned.id}`, { done: true })).body.task.done_at);
  const renamed = (await s(`/api/student/tasks/${assigned.id}`, { title: 'renamed' })).body.task;
  assert.equal(renamed.title, assigned.title, 'assigned tasks keep their title');
  assert.ok(renamed.done_at, 'and stay ticked');
  assert.equal((await s(`/api/student/tasks/${assigned.id}`, { remove: true })).status, 400);
  const own = (await s('/api/student/tasks', { title: 'Try Safari' })).body.task;
  assert.equal(own.source, 'self');
  assert.equal((await s(`/api/student/tasks/${own.id}`, { remove: true })).body.removed, true);

  // Bugs (QA's log).
  assert.equal((await s('/api/student/logs', { title: 'x' })).status, 400, 'steps, actual and severity are needed');
  const bug = (await s('/api/student/logs', { title: 'Start button does nothing', steps: '1. Open /start\n2. Press Start', actual: 'Nothing happens', severity: 'high' })).body.entry;
  assert.equal(bug.kind, 'bug');
  assert.equal((await s('/api/student/logs', { title: 'x', steps: 'y', actual: 'z', severity: 'huge' })).status, 400);

  // Videos.
  assert.equal((await s('/api/student/videos/core-01-baselattice', { seconds: 30 })).body.progress.seconds, 30);
  assert.ok((await s('/api/student/videos/core-01-baselattice', { done: true })).body.progress.done_at);
  assert.equal((await s('/api/student/videos/nope', { seconds: 1 })).status, 404);

  // Week intention.
  assert.equal((await s('/api/student/profile', { week: 1, intention: 'Find 10 real bugs' })).body.student.intentions[1], 'Find 10 real bugs');
  assert.equal((await s('/api/student/profile', { end_date: '2000-01-01' })).status, 400, 'checked against the stored joining date');

  // Admin sees it all and can steer.
  const list = (await a('/api/admin/students')).body;
  const row = list.students.find(x => x.id === id);
  assert.equal(row.status, 'active');
  assert.equal(row.today.standup, true);
  assert.equal(row.today.eod, true);
  assert.equal(row.videos_done, 1);
  assert.equal(row.logs_new, 1);
  const detail = (await a(`/api/admin/students/${id}`)).body;
  assert.equal(detail.logs[0].fields.title, 'Start button does nothing');
  assert.equal(detail.days[0].standup.summary.blockers, 'None');
  assert.equal((await a(`/api/admin/students/${id}/logs/${bug.id}`, { status: 'confirmed', admin_note: 'Repro on Chrome' })).body.entry.status, 'confirmed');
  const t = (await a(`/api/admin/students/${id}/tasks`, { title: 'Test the invite email', day: 2 })).body.task;
  assert.equal(t.source, 'admin');
  assert.equal((await a(`/api/admin/students/${id}`, { track: 'tech' })).body.student.track, 'tech');
  assert.equal((await a(`/api/admin/students/${id}/resend`, {})).status, 409, 'already set up');

  // Sign out and back in; ending access signs the student out everywhere.
  await s('/api/student/logout', {});
  assert.equal((await s('/api/student/me')).status, 401);
  assert.equal((await s('/api/student/login', { email: 'sam@example.com', password: 'wrong-password' })).status, 401);
  assert.equal((await s('/api/student/login', { email: 'SAM@example.com', password: 'a-long-password' })).status, 200);
  assert.equal((await s('/api/student/me')).status, 200);
  await a(`/api/admin/students/${id}`, { status: 'ended' });
  assert.equal((await s('/api/student/me')).status, 401);
  assert.equal((await s('/api/student/login', { email: 'sam@example.com', password: 'a-long-password' })).status, 400);
});
