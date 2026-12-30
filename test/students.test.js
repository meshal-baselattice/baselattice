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
const server = app.listen(0, '127.0.0.1');
await new Promise(resolve => server.once('listening', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
test.after(() => server.close());

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15';
function client(ua = MAC, ip = '198.51.100.20') {
  const jar = {};
  return async (path, body, method) => {
    const r = await fetch(base + path, { method: method || (body === undefined ? 'GET' : 'POST'), headers: { 'Content-Type': 'application/json', 'User-Agent': ua, 'CloudFront-Viewer-Address': `${ip}:1`, Cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ') }, body: body === undefined ? undefined : JSON.stringify(body) });
    for (const c of r.headers.getSetCookie()) { const f = c.split(';')[0]; const i = f.indexOf('='); jar[f.slice(0, i)] = f.slice(i + 1); }
    return { status: r.status, body: await r.json().catch(() => null) };
  };
}
const today = localDate(new Date(), 'Asia/Kolkata'); // students without a pay country work in India time
const later = new Date(Date.parse(`${today}T12:00:00Z`) + 4 * 864e5).toISOString().slice(0, 10); // one week at most

test('students: invite, set up on any device, daily rhythm with BaseLattice, tasks, bugs, videos, admin view', async () => {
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

  // Mobile first: a phone opens the portal too.
  const phone = client(IPHONE, '198.51.100.21');
  assert.equal((await phone(`/api/student/invite?token=${token2}`)).status, 200);

  const s = client(MAC, '198.51.100.22');
  assert.equal((await s(`/api/student/invite?token=${token}`)).status, 404, 'the replaced link no longer works');
  const look = (await s(`/api/student/invite?token=${token2}`)).body;
  assert.equal(look.email, 'sam@example.com');
  assert.equal(look.start_time, '10:00', 'the day runs 10:00–17:00');
  assert.equal(look.end_time, '17:00');
  assert.equal(look.zone, 'India time');

  assert.equal((await s('/api/student/setup', { token: token2, name: 'Sam', join_date: today, end_date: later, start_time: '09:00', end_time: '17:30', password: 'short', accept_terms: true })).status, 400);
  assert.equal((await s('/api/student/setup', { token: token2, name: 'Sam', join_date: today, end_date: later, start_time: '09:00', end_time: '17:30', password: 'a-long-password', accept_terms: true })).status, 200);
  assert.equal((await client(MAC, '198.51.100.23')(`/api/student/invite?token=${token2}`)).status, 404, 'single use');
  // Locked: the dates are the admin's (the next Monday to Friday) and the hours 10–5, whatever the student sends.
  const st = await import('../server/students.js');
  const me0 = (await s('/api/student/me')).body.student;
  assert.equal(me0.join_date, st.nextMonday('Asia/Kolkata'));
  assert.equal(me0.end_date, st.endOf(me0.join_date));
  assert.deepEqual([me0.start_time, me0.end_time], ['10:00', '17:00']);
  assert.equal((await s('/api/student/profile', { join_date: '2030-01-07', start_time: '08:00' })).body.student.join_date, me0.join_date, 'a student cannot change the dates');
  await st.updateStudent(id, { join_date: today, end_date: later }); // the rest runs as if the week started today

  let me = (await s('/api/student/me')).body;
  assert.equal(me.student.join_date, today);
  assert.equal(me.student.pass, undefined, 'never the password hash');
  assert.equal(me.track.key, 'qa');
  assert.equal(me.videos.length, 13, 'the 12 core videos and the QA training video');
  assert.equal(me.videos[1].id, 'role-qa-testing', 'the area video comes right after video 1');
  assert.ok(me.tasks.length >= 8, 'week one copied in for the area');
  assert.match(me.openers.standup, /Standup/);

  // Clock: in → lunch → back → out; out of order is refused.
  assert.equal((await s('/api/student/clock', { action: 'lunch_in' })).status, 409);
  assert.equal((await s('/api/student/clock', { action: 'in' })).status, 200);
  assert.equal((await s('/api/student/clock', { action: 'in' })).status, 409, 'once a day');
  // While clocked in, each check-in brings today's worked time, so the Worked box keeps up.
  const beat = (await s('/api/student/pulse', { page: 'today' })).body.today;
  assert.equal(typeof beat?.worked_minutes, 'number');
  assert.equal(typeof beat?.lunch_minutes, 'number');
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
  assert.equal((await s('/api/student/pulse', { page: 'today' })).body.today, undefined, 'clocked out: nothing left to keep up');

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
  assert.equal((await s('/api/student/videos/ai-01-what-is-baselattice', { seconds: 30 })).body.progress.seconds, 30);
  assert.ok(!(await s('/api/student/videos/ai-01-what-is-baselattice', { done: true, seconds: 91, furthest: 91 })).body.progress.done_at, 'saying "done" or jumping to the end is not watching');
  // Watched for real (the counting rules are tested on their own below).
  const store = await import('../server/store.js');
  await store.studentsKV.put({ pk: `ST#${inv.student.id}`, sk: 'VIDEO#ai-01-what-is-baselattice', video: 'ai-01-what-is-baselattice', seconds: 91, furthest: 91, watched: 91, done_at: new Date().toISOString() });
  assert.equal((await s('/api/student/videos/nope', { seconds: 1 })).status, 404);
  // The next video is locked until the student tells Rodo what they understood from this one.
  const locked = await s('/api/student/videos/ai-02-meet-rodo', { seconds: 10 });
  assert.equal(locked.status, 400);
  assert.match(locked.body.error, /tell BaseLattice/);
  assert.equal((await s('/api/student/videos/ai-02-meet-rodo/check', { message: 'I learned things' })).status, 400, 'no check-in before watching');
  const thin = await s('/api/student/videos/ai-01-what-is-baselattice/check', { message: 'nice video' });
  assert.equal(thin.status, 200);
  assert.ok(!thin.body.check.done_at, 'a thin answer gets asked again');
  assert.equal(thin.body.check.messages.length, 3);
  const good = await s('/api/student/videos/ai-01-what-is-baselattice/check', { message: 'BaseLattice researches AI and turns it into strategy, and BaseLattice is the AI employee the customer works with.' });
  assert.ok(good.body.check.done_at);
  assert.equal((await s('/api/student/videos/ai-01-what-is-baselattice/check', { message: 'again' })).status, 409);
  assert.equal((await s('/api/student/videos/role-qa-testing', { seconds: 10 })).status, 200, 'the area video opens after the check-in');
  assert.equal((await s('/api/student/videos/ai-02-meet-rodo', { seconds: 10 })).status, 400, 'video 2 waits for the area video');
  const meV = (await s('/api/student/me')).body.videos;
  assert.equal(meV[0].check.verdict, 'partly');
  assert.equal(meV[1].locked, false);
  assert.equal(meV[2].locked, true);
  assert.ok(!('script' in meV[0]), 'the narration stays on the server');

  // Readings: the list comes with /me (no body); the body only for a signed-in student.
  assert.ok(me.readings.length >= 1);
  assert.equal(me.readings[0].html, undefined, 'the list carries no body');
  const rd = (await s('/api/student/readings/ai-video-apis-case-study')).body.reading;
  assert.match(rd.html, /Tokens and cost/);
  assert.equal((await s('/api/student/readings/nope')).status, 404);
  assert.equal((await client(MAC, '198.51.100.99')(`/api/student/readings/${me.readings[0].id}`)).status, 401, 'signed-in students only');
  assert.ok(!me.readings.some(r => r.course), 'a course\'s readings are not in an intern\'s list');
  assert.equal((await s('/api/student/readings/pm-cheat-sheet')).status, 404, 'nor can an intern open them');

  // Week intention.
  assert.equal((await s('/api/student/profile', { week: 1, intention: 'Find 10 real bugs' })).body.student.intentions[1], 'Find 10 real bugs');
  assert.equal((await s('/api/student/profile', { end_date: '2000-01-01' })).body.student.end_date, later, 'a student cannot change the dates');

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
  // The student is told once: the entry carries team_update_at until they have seen it.
  let mine = (await s('/api/student/me')).body.logs.find(e => e.id === bug.id);
  assert.ok(mine.team_update_at && !mine.team_seen_at, 'a team update waits to be shown');
  assert.equal((await s('/api/student/team-seen', { items: [{ kind: 'log', id: bug.id }, { kind: 'log', id: 'nosuchentry1' }, { kind: 'task', id: bug.id }] })).status, 200);
  mine = (await s('/api/student/me')).body.logs.find(e => e.id === bug.id);
  assert.ok(mine.team_seen_at >= mine.team_update_at, 'seen');
  const stamp = mine.team_update_at;
  await new Promise(r => setTimeout(r, 5));
  await a(`/api/admin/students/${id}/logs/${bug.id}`, { status: 'confirmed', admin_note: 'Repro on Chrome' });
  assert.equal((await s('/api/student/me')).body.logs.find(e => e.id === bug.id).team_update_at, stamp, 'saving the same status and note again is not news');
  await a(`/api/admin/students/${id}/logs/${bug.id}`, { status: 'fixed', admin_note: 'Fixed. Reload and try again.' });
  mine = (await s('/api/student/me')).body.logs.find(e => e.id === bug.id);
  assert.ok(mine.team_update_at > mine.team_seen_at, 'a new status is news again');
  const t = (await a(`/api/admin/students/${id}/tasks`, { title: 'Test the invite email', day: 2 })).body.task;
  assert.equal(t.source, 'admin');
  assert.equal((await a(`/api/admin/students/${id}`, { track: 'tech' })).body.student.track, 'tech');
  // Set up already: Resend gives a link to choose a new password (forgot it, or set up on another device).
  const rs = (await a(`/api/admin/students/${id}/resend`, {})).body;
  assert.ok(rs.reset && rs.link.includes('?reset='));
  const resetToken = new URL(rs.link).searchParams.get('reset');
  const other = client(MAC, '198.51.100.30');
  assert.equal((await other('/api/student/reset?token=nope')).status, 404);
  assert.equal((await other(`/api/student/reset?token=${resetToken}`)).body.email, 'sam@example.com');
  assert.equal((await other('/api/student/reset', { token: resetToken, password: 'short' })).status, 400);
  assert.equal((await other('/api/student/reset', { token: resetToken, password: 'a-new-long-password' })).status, 200);
  assert.equal((await other('/api/student/me')).status, 200, 'signed in with the new password');
  assert.equal((await s('/api/student/me')).status, 401, 'signed out on the other device');
  assert.equal((await other('/api/student/reset', { token: resetToken, password: 'another-long-password' })).status, 404, 'the link works once');
  assert.equal((await s('/api/student/login', { email: 'sam@example.com', password: 'a-new-long-password' })).status, 200);
  assert.equal((await s('/api/student/me')).body.logs.length >= 1, true, 'the work is all still there');
  assert.equal((await s('/api/student/me')).body.student.reset_hash, undefined);
  // Forgot password from the sign-in page: the same answer for any email.
  const f1 = await other('/api/student/forgot', { email: 'sam@example.com' }), f2 = await other('/api/student/forgot', { email: 'nobody@example.com' });
  assert.deepEqual([f1.status, f2.status, f1.body.message], [200, 200, f2.body.message]);
  assert.equal((await other('/api/student/forgot', { email: 'nope' })).status, 400);

  // Sign out and back in; ending access signs the student out everywhere.
  await s('/api/student/logout', {});
  assert.equal((await s('/api/student/me')).status, 401);
  assert.equal((await s('/api/student/login', { email: 'sam@example.com', password: 'wrong-password' })).status, 401);
  assert.equal((await s('/api/student/login', { email: 'SAM@example.com', password: 'a-new-long-password', accept_terms: true })).status, 200);
  assert.equal((await s('/api/student/me')).status, 200);
  await a(`/api/admin/students/${id}`, { status: 'ended' });
  assert.equal((await s('/api/student/me')).status, 401);
  assert.equal((await s('/api/student/login', { email: 'sam@example.com', password: 'a-new-long-password', accept_terms: true })).status, 400);
});

test('students: BaseLattice gives the next task once every task up to today is ticked', async () => {
  const a = client(MAC, '198.51.100.60');
  await adminLogin(a);
  const inv = (await a('/api/admin/students/invite', { email: 'dev@example.com', name: 'Dev', track: 'tech' })).body;
  const s = client(MAC, '198.51.100.61');
  assert.equal((await s('/api/student/setup', { token: new URL(inv.link).searchParams.get('invite'), name: 'Dev', join_date: today, end_date: later, start_time: '09:00', end_time: '17:30', password: 'a-long-password', accept_terms: true })).status, 200);
  let me = (await s('/api/student/me')).body;
  assert.equal(me.track.role, 'Software Engineer Intern');
  assert.equal(me.videos.length, 23, 'core videos, the tech training video and the 10 tech lessons');
  assert.equal(me.videos.at(-1).id, 'tech-first-contribution');
  const left = me.next_tasks_left;
  assert.ok(left >= 5);
  const early = await s('/api/student/tasks/next', {});
  assert.equal(early.status, 409, 'not while today\'s tasks are open');
  assert.match(early.body.error, /Finish today/);
  for (const t of me.tasks.filter(t => t.day <= Math.max(1, me.programme.day))) await s(`/api/student/tasks/${t.id}`, { done: true });
  const first = (await s('/api/student/tasks/next', {})).body.task;
  assert.equal(first.source, 'rodo');
  assert.equal(first.plan_key, 'tc-bug2');
  assert.equal((await s('/api/student/tasks/next', {})).status, 409, 'one at a time');
  await s(`/api/student/tasks/${first.id}`, { done: true });
  const second = (await s('/api/student/tasks/next', {})).body.task;
  assert.notEqual(second.plan_key, first.plan_key, 'never the same task twice');
  me = (await s('/api/student/me')).body;
  assert.equal(me.next_tasks_left, left - 2);
  // Rodo's check-in after a tech lesson is judged against that lesson's narration.
  const { VIDEO_SCRIPTS } = await import('../server/students-video-scripts.js');
  for (const v of me.videos) assert.ok(VIDEO_SCRIPTS[v.id], `narration for ${v.id}`);
});

test('students: offer letter on setup, end-of-day thanks, completion with certificate and contribution report', async () => {
  const { offerFor, workingDays, readDocToken, docToken } = await import('../server/students-docs.js');
  // Pay: the area's rate for an 8-hour day, divided by 8, times the student's own hours and working days.
  assert.equal(workingDays('2027-01-04', '2027-01-15'), 10, 'two working weeks');
  assert.equal(workingDays('2027-01-03', '2027-01-08'), 6, 'joining on a Sunday: Sunday to Friday is 6 working days');
  assert.equal(workingDays('2027-01-04', '2027-01-08'), 5, 'Monday to Friday');
  const o = offerFor({ track: 'tech', join_date: '2027-01-04', end_date: '2027-01-15', start_time: '09:00', end_time: '17:30', lunch_minutes: 60 });
  assert.equal(o.role, 'Software Engineer Intern');
  assert.equal(o.hourly_rate, 250);
  assert.equal(o.daily_hours, 7.5);
  assert.equal(o.daily_pay, 1875);
  assert.equal(o.estimated_total, 18750);
  assert.equal(offerFor({ track: 'qa', join_date: '2027-01-04', end_date: '2027-01-04', start_time: '09:00', end_time: '17:00', lunch_minutes: 0 }).hourly_rate, 187.5);
  assert.equal(offerFor({ track: 'content', join_date: '2027-01-04', end_date: '2027-01-04', start_time: '09:00', end_time: '17:00', lunch_minutes: 0 }).estimated_total, 1200, 'a full 8-hour day is the day rate');
  assert.equal(readDocToken('offer.abcdefgh12.forged'), null);

  const a = client(MAC, '198.51.100.40');
  await adminLogin(a);
  const inv = (await a('/api/admin/students/invite', { email: 'lina@example.com', name: 'Lina Rao', track: 'content' })).body;
  const id = inv.student.id, token = new URL(inv.link).searchParams.get('invite');
  assert.equal((await a(`/api/admin/students/${id}/offer`, {})).status, 409, 'no offer before setup');
  const early = await client(MAC, '198.51.100.49')(`/api/student/doc/${encodeURIComponent(docToken(id, 'offer'))}`);
  assert.equal(early.status, 404, 'no offer letter page before setup');
  assert.match(early.body.error, /once the invite is opened/);

  const s = client(MAC, '198.51.100.41');
  assert.equal((await s('/api/student/setup', { token, name: 'Lina Rao', join_date: today, end_date: later, start_time: '09:00', end_time: '17:30', password: 'a-long-password', accept_terms: true })).status, 200);
  const me = (await s('/api/student/me')).body;
  assert.equal(me.student.offer.role, 'AI Content Creator Intern');
  assert.equal(me.student.offer.hourly_rate, 150);
  assert.equal(me.student.offer_delivery.sent, false, 'email off in tests');
  assert.deepEqual(me.documents.map(d => d.kind), ['offer']);

  // The offer letter opens from its private link on any device, without signing in.
  const phone = client(IPHONE, '198.51.100.42');
  const offerToken = new URL(me.documents[0].link).searchParams.get('doc');
  const doc = (await phone(`/api/student/doc/${encodeURIComponent(offerToken)}`)).body.document;
  assert.equal(doc.kind, 'offer');
  assert.equal(doc.name, 'Lina Rao');
  assert.equal(doc.offer.money.hourly_rate, '₹150');
  assert.equal(doc.email, undefined, 'never the email');
  assert.equal((await phone(`/api/student/doc/${encodeURIComponent(offerToken.replace(/.$/, c => c === 'a' ? 'b' : 'a'))}`)).status, 404);
  assert.equal((await phone(`/api/student/doc/${encodeURIComponent(offerToken.replace('offer.', 'certificate.'))}`)).status, 404, 'a link is for one document');

  // End of day: the note is sent, and the thank-you email never holds it up.
  await (await import('../server/students.js')).updateStudent(id, { join_date: today, end_date: later });
  await s('/api/student/clock', { action: 'in' });
  const eod = await s('/api/student/chat/submit', { mode: 'eod', summary: { did: 'Logged 6 reels', learned: 'Hooks in the first second', blockers: '', tomorrow: 'More reels' } });
  assert.equal(eod.status, 200);

  // Completion: report, certificate, links.
  const done = (await a(`/api/admin/students/${id}/complete`, {})).body;
  assert.equal(done.completion.role, 'AI Content Creator Intern');
  assert.match(done.completion.certificate_no, /^BL-INT-\d{4}-[A-Z0-9]{6}$/);
  assert.ok(done.completion.report.summary.length > 10);
  assert.ok(done.completion.report.skills.length >= 1);
  assert.equal(done.completion.stats.notes, 1);
  assert.equal((await a(`/api/admin/students/${id}/complete`, {})).status, 409, 'asks before issuing again');
  const cert = (await phone(`/api/student/doc/${encodeURIComponent(new URL(done.certificate).searchParams.get('doc'))}`)).body.document;
  assert.equal(cert.completion.certificate_no, done.completion.certificate_no);
  // Anyone can check the certificate by its number (no sign-in), and sees only what it says.
  const no = done.completion.certificate_no, anyone = client(MAC, '198.51.100.160');
  const ok = (await anyone(`/api/student/verify/${encodeURIComponent(` ${no.toLowerCase().replace(/-/g, '–')} `)}`)).body.certificate;
  assert.equal(ok.valid, true, 'lower case, spaces and long dashes are fine');
  assert.equal(ok.certificate_no, no);
  assert.equal(ok.role, 'AI Content Creator Intern');
  assert.ok(ok.name && ok.from && ok.to && ok.issued_at && ok.issuer.name);
  assert.ok(!JSON.stringify(ok).includes('@'), 'never the email');
  assert.deepEqual((await anyone('/api/student/verify/BL-INT-2026-ZZZZZZ')).body.certificate, { valid: false, certificate_no: 'BL-INT-2026-ZZZZZZ' });
  assert.equal((await anyone('/api/student/verify/hello')).body.certificate.reason, 'format');
  const rep = (await phone(`/api/student/doc/${encodeURIComponent(new URL(done.report).searchParams.get('doc'))}`)).body.document;
  assert.equal(rep.kind, 'report');
  assert.deepEqual((await s('/api/student/me')).body.documents.map(d => d.kind), ['offer', 'certificate', 'report']);
  const detail = (await a(`/api/admin/students/${id}`)).body;
  assert.equal(detail.pay.role, 'AI Content Creator Intern');
  assert.ok(detail.documents.certificate);
});

test('students: the new emails render in the white design', async () => {
  const m = await import('../server/mail.js');
  // A team message by email: first name, the text in paragraphs (escaped), and the portal button.
  const tm = m.renderStudentMessage({ name: 'lina khan', title: 'Your <3> videos', body: 'First line.\nSecond line.\n\nNext part.', link: 'https://s/students' });
  assert.equal(tm.subject, 'Your <3> videos');
  assert.match(tm.text, /^Hi Lina,\n\nYour <3> videos\n\nFirst line\.\nSecond line\.\n\nNext part\.\n\nOpen the students portal: https:\/\/s\/students/);
  assert.match(tm.html, /First line\.<br>Second line\.<\/p>/);
  assert.ok(tm.html.includes('Your &lt;3&gt; videos') && !tm.html.includes('<3>'));
  const offer = { role: 'Software Engineer Intern', track: 'Tech', join_date: '2027-01-04', end_date: '2027-01-15', working_days: 10, start_time: '09:00', end_time: '17:30', lunch_minutes: 60, daily_hours: 7.5, full_day_hours: 8, money: { day_rate: '₹2,000', hourly_rate: '₹250', daily_pay: '₹1,875', estimated_total: '₹18,750' } };
  const w = m.renderStudentWelcome({ name: 'lina', offer, link: 'https://s/?doc=x', portal: 'https://s' });
  assert.match(w.subject, /Welcome on board, Lina/);
  assert.match(w.html, /₹18,750/);
  assert.match(w.html, /https:\/\/baselattice\.com\/assets\/bl-email-orbitron\.png/);
  assert.match(w.html, /prefers-color-scheme:dark/);
  assert.match(m.renderStudentDayThanks({ name: 'lina', date: '2027-01-08', did: 'x', learned: 'y', worked_minutes: 450 }).html, /See you on Monday/);
  const c = m.renderStudentCompletion({ name: 'lina', role: 'Software Engineer Intern', from: '2027-01-04', to_date: '2027-01-15', stats: { days_present: 10, hours: 75, notes: 10, tasks_done: 8, log_entries: 5, log_label: 'Tech notes' }, report: { summary: 'S', highlights: ['Fixed a bug.'], skills: ['AI'], thanks: 'Thank you.' }, certificate: 'https://s/?doc=c', contribution: 'https://s/?doc=r' });
  assert.match(c.subject, /certificate/);
  assert.match(c.html, /View your certificate/);
});

test('students: pay in the student\'s own country and currency, set by the admin', async () => {
  const { offerFor, moneyLabels } = await import('../server/students-docs.js');
  const hours = { join_date: '2027-01-04', end_date: '2027-01-15', start_time: '09:00', end_time: '17:30', lunch_minutes: 60 };
  // No pay set: exactly the area's rupee rate, as before.
  const old = offerFor({ track: 'tech', ...hours });
  assert.deepEqual(old, { role: 'Software Engineer Intern', track: old.track, currency: 'INR', day_rate: 2000, full_day_hours: 8, hourly_rate: 250, start_time: '09:00', end_time: '17:30', lunch_minutes: 60, daily_hours: 7.5, join_date: '2027-01-04', end_date: '2027-01-15', working_days: 10, total_hours: 75, daily_pay: 1875, estimated_total: 18750 });
  assert.equal(moneyLabels(old).estimated_total, '₹18,750');
  const { currency, ...olderOffer } = old;
  assert.equal(moneyLabels(olderOffer).daily_pay, '₹1,875', 'offers saved before currency existed are rupees');
  // Their own rate: AED 50 an hour.
  const ae = offerFor({ track: 'tech', ...hours, pay: { country: 'AE', currency: 'AED', hourly_rate: 50 } });
  assert.equal(ae.currency, 'AED');
  assert.equal(ae.country, 'AE');
  assert.equal(ae.hourly_rate, 50);
  assert.equal(ae.day_rate, 400);
  assert.equal(ae.daily_pay, 375);
  assert.equal(ae.estimated_total, 3750);
  assert.match(moneyLabels(ae).estimated_total, /^AED\s3,750$/);
  assert.match(moneyLabels(ae).hourly_rate, /^AED\s50$/);

  const a = client(MAC, '198.51.100.60');
  await adminLogin(a);
  const list = (await a('/api/admin/students')).body;
  assert.deepEqual(list.countries.find(c => c.code === 'AE'), { code: 'AE', name: 'United Arab Emirates', currency: 'AED' });
  assert.equal((await a('/api/admin/students/invite', { email: 'omar@example.com', track: 'qa', country: 'AE' })).status, 400, 'both or neither');
  assert.equal((await a('/api/admin/students/invite', { email: 'omar@example.com', track: 'qa', hourly_rate: 50 })).status, 400, 'both or neither');
  assert.equal((await a('/api/admin/students/invite', { email: 'omar@example.com', track: 'qa', country: 'XX', hourly_rate: 50 })).status, 400, 'unknown country');
  assert.equal((await a('/api/admin/students/invite', { email: 'omar@example.com', track: 'qa', country: 'AE', hourly_rate: -5 })).status, 400, 'positive rate');
  const inv = (await a('/api/admin/students/invite', { email: 'omar@example.com', name: 'Omar', track: 'qa', country: 'ae', hourly_rate: 50 })).body;
  assert.equal(inv.student.pay.country, 'AE');
  assert.equal(inv.student.pay.currency, 'AED');
  assert.equal(inv.student.pay.hourly_rate, 50);
  assert.ok(inv.student.pay.set_at);

  const s = client(MAC, '198.51.100.61');
  const token = new URL(inv.link).searchParams.get('invite');
  assert.equal((await s('/api/student/setup', { token, name: 'Omar', join_date: '2027-01-04', end_date: '2027-01-08', start_time: '09:00', end_time: '17:30', password: 'a-long-password', accept_terms: true })).status, 200);
  const me = (await s('/api/student/me')).body;
  const o = me.student.offer, lunch = o.lunch_minutes;
  assert.equal(o.currency, 'AED');
  assert.equal(o.hourly_rate, 50);
  assert.equal(o.day_rate, 400);
  assert.equal(o.estimated_total, 50 * 6 * 5, '₹/AED 50 an hour × 6 hours × Monday to Friday');
  assert.equal(lunch, 60);
  const doc = (await s(`/api/student/doc/${encodeURIComponent(new URL(me.documents[0].link).searchParams.get('doc'))}`)).body.document;
  assert.match(doc.offer.money.hourly_rate, /^AED\s50$/);
  assert.match(doc.offer.money.day_rate, /^AED\s400$/);

  const detail = (await a(`/api/admin/students/${inv.student.id}`)).body;
  assert.equal(detail.student.pay.currency, 'AED');
  assert.equal(detail.pay.currency, 'AED');
  assert.match(detail.pay.money.earned_so_far, /^AED\s0$/);
  assert.equal(detail.pay.worked_minutes, 0);

  // A changed rate reaches the offer when it is worked out again.
  assert.equal((await a(`/api/admin/students/${inv.student.id}`, { country: 'GB' })).status, 400, 'both or neither');
  assert.equal((await a(`/api/admin/students/${inv.student.id}`, { country: 'GB', hourly_rate: '12.5' })).body.student.pay.currency, 'GBP');
  const again = (await a(`/api/admin/students/${inv.student.id}/offer`, {})).body;
  assert.equal(again.offer.currency, 'GBP');
  assert.equal(again.offer.hourly_rate, 12.5);
  assert.equal(again.offer.money.hourly_rate, '£12.50');
  assert.equal(again.offer.money.day_rate, '£100');
  // Both null: back to the area's rupee rate.
  const back = (await a(`/api/admin/students/${inv.student.id}`, { country: null, hourly_rate: null })).body.student;
  assert.equal(back.pay, undefined);
  assert.equal((await a(`/api/admin/students/${inv.student.id}/offer`, {})).body.offer.currency, 'INR');
});

test('students: the admin deletes a student and everything stored for them', async () => {
  const store = await import('../server/store.js');
  const a = client(MAC, '198.51.100.70');
  await adminLogin(a);
  const inv = (await a('/api/admin/students/invite', { email: 'Del@Example.com', name: 'Del', track: 'tech' })).body;
  const id = inv.student.id;
  const s = client(MAC, '198.51.100.71');
  await (await import('../server/students.js')).updateStudent(id, { join_date: today, end_date: later });
  await s('/api/student/setup', { token: new URL(inv.link).searchParams.get('invite'), name: 'Del', join_date: today, end_date: later, start_time: '09:00', end_time: '17:30', password: 'a-long-password', accept_terms: true });
  await s('/api/student/clock', { action: 'in' });
  assert.equal((await s('/api/student/logs', { title: 'A note', details: 'Something learned' })).status, 200);
  assert.equal((await s('/api/student/me')).status, 200);
  const kinds = new Set((await store.studentsKV.query(`ST#${id}`)).map(it => it.sk.split('#')[0]));
  for (const k of ['DAY', 'TASK', 'LOG']) assert.ok(kinds.has(k), `has ${k} before the delete`);
  const offerLink = (await s('/api/student/me')).body.documents[0].link;
  assert.ok((await store.studentsKV.query(`ST#${id}`)).length > 0);

  // A second student who has not opened their invite yet.
  const inv2 = (await a('/api/admin/students/invite', { email: 'unused@example.com', track: 'qa' })).body;
  const token2 = new URL(inv2.link).searchParams.get('invite');
  assert.equal((await s(`/api/student/invite?token=${encodeURIComponent(token2)}`)).status, 200);

  assert.equal((await a(`/api/admin/students/${id}`, { confirm: 'someone@example.com' }, 'DELETE')).status, 400, 'wrong email refused');
  assert.equal((await a(`/api/admin/students/${id}`, {}, 'DELETE')).status, 400, 'no email refused');
  assert.equal((await s('/api/student/me')).status, 200, 'nothing deleted yet');
  assert.deepEqual((await a(`/api/admin/students/${id}`, { confirm: ' del@EXAMPLE.com ' }, 'DELETE')).body, { ok: true });

  assert.equal((await s('/api/student/me')).status, 401, 'the open session stops working');
  assert.equal((await s('/api/student/login', { email: 'del@example.com', password: 'a-long-password', accept_terms: true })).status, 401);
  assert.equal((await s(`/api/student/doc/${encodeURIComponent(new URL(offerLink).searchParams.get('doc'))}`)).status, 404, 'documents are gone');
  assert.equal((await a(`/api/admin/students/${id}`)).status, 404);
  assert.equal((await a(`/api/admin/students/${id}`, { confirm: 'del@example.com' }, 'DELETE')).status, 404, 'already deleted');
  assert.deepEqual(await store.studentsKV.query(`ST#${id}`), [], 'days, tasks, logs and videos are gone');
  assert.equal(await store.studentsKV.get('STUDENT', id), null);
  assert.equal(await store.studentsKV.get('STUDENT_EMAIL', store.sha256('del@example.com')), null);
  assert.ok(!(await a('/api/admin/students')).body.students.some(x => x.id === id));

  // The email is free again; deleting an invited student makes their unused link stop opening.
  assert.equal((await a('/api/admin/students/invite', { email: 'del@example.com', track: 'qa' })).status, 200);
  assert.deepEqual((await a(`/api/admin/students/${inv2.student.id}`, { confirm: 'unused@example.com' }, 'DELETE')).body, { ok: true });
  assert.equal((await s(`/api/student/invite?token=${encodeURIComponent(token2)}`)).status, 404, 'the invite link no longer opens');
  assert.equal(await store.studentsKV.get('STUDENT_LINK', store.sha256(token2)), null);
});

test('students: "Get my onboarding link" makes a one-use owner sign-up, named TEST, capped per day', async () => {
  const a = client(MAC, '198.51.100.60');
  await adminLogin(a);
  const inv = (await a('/api/admin/students/invite', { email: 'biz@example.com', name: 'Bea', track: 'qa' })).body;
  const s = client(MAC, '198.51.100.61');
  assert.equal((await s('/api/student/setup', { token: new URL(inv.link).searchParams.get('invite'), name: 'Bea', join_date: today, end_date: later, start_time: '10:00', end_time: '18:00', password: 'a-long-password', accept_terms: true })).status, 200);

  let me = (await s('/api/student/me')).body;
  assert.deepEqual(me.businesses, []);
  assert.ok(me.tasks.some(t => t.day === 3 && /Al Noor Fresh Produce/.test(t.title) && t.at), 'day 3 is a business brief with a time block');
  assert.ok(me.tasks.some(t => t.day === 4 && /Sparkle Home Cleaning/.test(t.title)), 'day 4 is another business');
  assert.equal(me.rhythm.start, '10:00');
  assert.equal(me.rhythm.lunchAt, '13:00');

  assert.equal((await s('/api/student/businesses', { name: '  ' })).status, 400);
  const r = (await s('/api/student/businesses', { name: 'test - Al Noor Fresh Produce' })).body.business;
  assert.equal(r.business, 'TEST – Al Noor Fresh Produce', 'one TEST prefix, never two');
  assert.match(r.link, /\/start\?code=/);
  const code = new URL(r.link).searchParams.get('code');
  const check = await fetch(`${base}/api/invite/check?code=${code}`, { headers: { 'User-Agent': MAC } });
  assert.equal(check.status, 200, 'the code works on the owner sign-up');

  me = (await s('/api/student/me')).body;
  assert.equal(me.businesses.length, 1);
  assert.equal(me.businesses[0].started, false);
  await s('/api/student/businesses', { name: 'Two' });
  const third = await s('/api/student/businesses', { name: 'Three' });
  assert.equal(third.status, 429, 'at most 2 a day');
  assert.match(third.body.error, /2 test businesses today/);
  assert.equal((await s('/api/student/me')).body.business_limit, 2);
  assert.equal((await client(MAC, '198.51.100.62')('/api/student/businesses', { name: 'X' })).status, 401, 'signed-in students only');
});

test('students: Monday to Friday, locked; the joining day counts; hours count 10:00–13:00 and 14:00–17:00', async () => {
  const st = await import('../server/students.js');
  const mon = st.nextMonday('Asia/Kolkata');
  assert.equal(new Date(`${mon}T12:00:00Z`).getUTCDay(), 1);
  assert.equal(st.endOf('2027-01-04'), '2027-01-08', 'Monday to Friday');
  assert.throws(() => st.readProfile({ join_date: '2030-01-08' }, { required: false, dates: true }), /starts on a Monday/, 'a Tuesday is refused');
  assert.throws(() => st.readProfile({ join_date: '2020-01-06' }, { required: false, dates: true }), /this week/, 'a past Monday is refused');
  assert.deepEqual(st.readProfile({ join_date: '2030-01-07' }, { required: false, dates: true }), { join_date: '2030-01-07', end_date: '2030-01-11', start_time: '10:00', end_time: '17:00', lunch_minutes: 60 });
  assert.deepEqual(st.readProfile({ join_date: '2030-01-07', end_date: '2030-02-01', start_time: '08:00', name: 'X' }, { required: false }), { name: 'X' }, 'only the admin sets dates; nobody sets hours');
  // Hanan's Sunday-to-Friday week (set up before) stays as it is.
  const old = { join_date: '2026-12-20', end_date: '2026-12-25' };
  assert.deepEqual(st.readProfile({ ...old, name: 'H' }, { required: false, current: old, dates: true }), { name: 'H' });
  assert.equal(st.programmeDay('2026-12-20', '2026-12-25'), 6, 'Sunday to Friday is 6 working days');
  // Joining on Sunday 3 Jan 2027: Sunday is day 1, Monday day 2.
  assert.equal(st.programmeDay('2027-01-03', '2027-01-03'), 1);
  assert.equal(st.programmeDay('2027-01-03', '2027-01-04'), 2);
  assert.equal(st.dateOfDay('2027-01-03', 6), '2027-01-08');
  // Blocks: 10–13 and 14–17 by default.
  assert.deepEqual(st.workBlocks(), [['10:00', '13:00'], ['14:00', '17:00']]);
  assert.deepEqual(st.workBlocks('09:00', '12:00'), [['09:00', '12:00']]);
  const at = t => new Date(Date.parse(`2027-01-04T${t}:00+04:00`)).toISOString(); // UAE time
  const blocks = st.workBlocks();
  const day = (o) => st.dayHours({ date: '2027-01-04', blocks, ...o }).worked_minutes;
  assert.equal(day({ clock_in: at('10:00'), lunch_out: at('13:00'), lunch_in: at('14:00'), clock_out: at('17:00') }), 360, '3 + 3 hours');
  assert.equal(day({ clock_in: at('09:00'), clock_out: at('18:30') }), 360, 'time outside the blocks and the lunch hour does not count');
  assert.equal(day({ clock_in: at('10:30'), lunch_out: at('12:30'), lunch_in: at('14:15'), clock_out: at('16:00') }), 120 + 105, 'late in, long lunch, early out');
  assert.equal(st.dayHours({ date: '2027-01-04', clock_in: at('09:00'), clock_out: at('18:00') }).worked_minutes, 540, 'older days without blocks keep the plain count');
});

test('students: any student adds a suggestion with a title', async () => {
  const a = client(MAC, '198.51.100.80');
  await adminLogin(a);
  const inv = (await a('/api/admin/students/invite', { email: 'sug@example.com', name: 'Sug', track: 'tech' })).body;
  const s = client(MAC, '198.51.100.81');
  assert.equal((await s('/api/student/setup', { token: new URL(inv.link).searchParams.get('invite'), name: 'Sug', join_date: today, end_date: later, start_time: '10:00', end_time: '17:00', password: 'a-long-password', accept_terms: true })).status, 200);
  assert.equal((await s('/api/student/suggestions', { part: 'students', detail: 'no title' })).status, 400, 'a title is needed');
  assert.equal((await s('/api/student/suggestions', { title: 'x', detail: 'y' })).status, 400, 'which part is needed');
  assert.equal((await s('/api/student/suggestions', { title: 'x', part: 'nowhere', detail: 'y' })).status, 400, 'a known part');
  const e = (await s('/api/student/suggestions', { title: 'A dark mode for the portal', part: 'students', detail: 'Easier on the eyes at night.', spoken: 'en' })).body.entry;
  assert.equal(e.fields.part, 'students');
  assert.equal(e.spoken, 'en');
  assert.equal(e.english, undefined, 'English needs no translation');
  const ml = (await s('/api/student/suggestions', { title: 'ഡാർക്ക് മോഡ്', part: 'mobile', detail: 'രാത്രിയിൽ കണ്ണിന് എളുപ്പം', spoken: 'ml' })).body.entry;
  assert.equal(ml.fields.title, 'ഡാർക്ക് മോഡ്', 'the student\'s own words are kept');
  assert.match(ml.english.title, /ഡാർക്ക്/, 'and an English version is added (canned AI here)');
  assert.equal(e.kind, 'suggestion');
  assert.equal(e.status, 'new');
  const me = (await s('/api/student/me')).body;
  assert.equal(me.suggestions.length, 2);
  assert.equal(me.suggestions[1].fields.title, 'A dark mode for the portal');
  assert.equal(me.logs.length, 0, 'suggestions are apart from the area log');
  assert.equal(me.suggest.label, 'Suggestions');
});

test('students: the internship letter is from the founder personally, and the terms are accepted at setup', async () => {
  const a = client(MAC, '198.51.100.95');
  await adminLogin(a);
  const inv = (await a('/api/admin/students/invite', { email: 'terms@example.com', name: 'Tara', track: 'qa' })).body;
  const token = new URL(inv.link).searchParams.get('invite'), s = client(MAC, '198.51.100.96');
  const look = (await s(`/api/student/invite?token=${token}`)).body;
  assert.ok(look.terms.some(t => /not a job/.test(t)), 'the setup page shows the terms');
  const body = { token, name: 'Tara', join_date: today, end_date: later, start_time: '10:00', end_time: '17:00', password: 'a-long-password' };
  const no = await s('/api/student/setup', body);
  assert.equal(no.status, 400, 'no setup without accepting the terms');
  assert.match(no.body.error, /internship terms/);
  assert.equal((await s('/api/student/setup', { ...body, accept_terms: true })).status, 200);
  const me = (await s('/api/student/me')).body;
  assert.equal(me.documents[0].label, 'Internship letter');
  const { docToken } = await import('../server/students-docs.js');
  const doc = (await s(`/api/student/doc/${encodeURIComponent(docToken(inv.student.id, 'offer'))}`)).body.document;
  assert.equal(doc.signer.title, 'Founder, BaseLattice');
  assert.match(doc.issuer_status, /not yet a registered company/);
  assert.ok(doc.accepted.at && doc.accepted.version, 'when the terms were accepted, and which version');
  assert.ok(doc.terms.some(t => /not a job/.test(t)) && doc.terms.some(t => /within 7 days/.test(t)));
  assert.ok(!doc.terms.some(t => /court|sue|legal action/i.test(t)), 'the terms take away no one\'s rights');
  assert.equal((await s('/api/student/terms', {})).status, 400, 'accepting needs a tick');
  const again = (await s('/api/student/terms', { accept: true })).body.student;
  assert.ok(again.terms_accepted_at, 'accepting again keeps the first time');
  assert.ok((await s('/api/student/me')).body.terms.length >= 10);
});

test('students: the welcome email waits for 9:55 am on the first Monday, in the student\'s time, and goes once', async () => {
  const st = await import('../server/students.js');
  const a = client(MAC, '198.51.100.97');
  await adminLogin(a);
  const mon = '2030-01-07'; // a Monday, far ahead
  assert.equal((await a('/api/admin/students/invite', { email: 'tue@example.com', track: 'qa', join_date: '2030-01-08' })).status, 400, 'a Tuesday is refused');
  const inv = (await a('/api/admin/students/invite', { email: 'mon@example.com', name: 'Mona', track: 'qa', join_date: mon })).body;
  assert.equal(inv.student.join_date, mon);
  assert.equal(inv.student.end_date, '2030-01-11', 'to Friday');
  assert.equal(inv.scheduled_for, '2030-01-07T04:25:00.000Z', '9:55 am India time');
  assert.equal(inv.student.delivery.sent, false);
  assert.ok(inv.link, 'the admin can still copy the link');
  await st.sendDueStudentMail(Date.parse('2030-01-07T04:20:00Z'));
  assert.ok((await st.getStudent(inv.student.id)).invite_pending, 'not before 9:55');
  const due = Date.parse('2030-01-07T04:26:00Z');
  await st.sendDueStudentMail(due);
  const row = await st.getStudent(inv.student.id);
  assert.equal(row.invite_pending, undefined, 'sent at 9:55, and the stored link is dropped');
  assert.equal(row.invite_claim, 1);
  assert.equal((await st.sendDueStudentMail(due)).sent, 0, 'never twice');
  // The UAE: 9:55 am Dubai time.
  const ae = (await a('/api/admin/students/invite', { email: 'dxb@example.com', track: 'qa', join_date: mon, country: 'AE', hourly_rate: 40 })).body;
  assert.equal(ae.scheduled_for, '2030-01-07T05:55:00.000Z');
});

test('admin: one Suggestions list across students, with status and a note back', async () => {
  const a = client(MAC, '198.51.100.90');
  await adminLogin(a);
  const inv = (await a('/api/admin/students/invite', { email: 'idea@example.com', name: 'Idea Person', track: 'content' })).body;
  const s = client(MAC, '198.51.100.91');
  await s('/api/student/setup', { token: new URL(inv.link).searchParams.get('invite'), name: 'Idea Person', password: 'a-long-password', accept_terms: true });
  const e = (await s('/api/student/suggestions', { title: 'ഡാർക്ക് മോഡ്', part: 'website', detail: 'രാത്രിയിൽ', spoken: 'ml' })).body.entry;
  assert.equal((await client(MAC, '198.51.100.92')('/api/admin/suggestions')).status, 401, 'admins only');
  const list = (await a('/api/admin/suggestions')).body;
  const row = list.suggestions.find(x => x.id === e.id);
  assert.equal(row.student.name, 'Idea Person');
  assert.equal(row.fields.part, 'website');
  assert.ok(row.english, 'the English version comes with it');
  assert.equal(list.def.statuses.planned, 'Planned');
  const url = `/api/admin/students/${inv.student.id}/suggestions/${e.id}`;
  assert.equal((await a(url, { status: 'nope' })).status, 400);
  assert.equal((await a(url, { status: 'planned', admin_note: 'Good idea, next month.' })).body.entry.status, 'planned');
  const mine = (await s('/api/student/me')).body.suggestions[0];
  assert.equal(mine.status, 'planned');
  assert.equal(mine.admin_note, 'Good idea, next month.', 'the student sees the note');
  // A reply from the team pops up once for the student.
  assert.ok(mine.team_update_at && !mine.team_seen_at);
});

test('students: Ask BaseLattice answers in chats, within a budget the admin sets', async () => {
  const st = await import('../server/students.js');
  const a = client(MAC, '198.51.100.120');
  await adminLogin(a);
  const inv = (await a('/api/admin/students/invite', { email: 'ask@example.com', name: 'Asha', track: 'qa' })).body;
  const s = client(MAC, '198.51.100.121');
  assert.equal((await s('/api/student/ask', { message: 'hi' })).status, 401, 'students only');
  await s('/api/student/setup', { token: new URL(inv.link).searchParams.get('invite'), name: 'Asha', password: 'a-long-password', accept_terms: true });
  const me = (await s('/api/student/me')).body;
  assert.deepEqual([me.ask.budget_usd, me.ask.spent_usd, me.ask.open, me.ask.chats.length], [5, 0, true, 0], '$5 by default');
  assert.equal((await s('/api/student/ask', { message: '  ' })).status, 400);
  const r1 = (await s('/api/student/ask', { message: 'How do I write a good bug report?' })).body;
  assert.equal(r1.chat.title, 'How do I write a good bug report?');
  assert.equal(r1.chat.messages.length, 2);
  assert.equal(r1.chat.messages[1].role, 'assistant');
  const r2 = (await s('/api/student/ask', { chat_id: r1.chat.id, message: 'And what is severity?' })).body;
  assert.equal(r2.chat.id, r1.chat.id, 'the same chat goes on');
  assert.equal(r2.chat.messages.length, 4);
  assert.equal((await s('/api/student/ask', { chat_id: 'nosuchchat1', message: 'x' })).status, 404);
  assert.equal((await s(`/api/student/ask/${r1.chat.id}`)).body.chat.messages.length, 4);
  assert.equal((await s('/api/student/me')).body.ask.chats[0].questions, 2);
  // Spent: Ask Rodo stops, and says why.
  await st.updateStudent(inv.student.id, { ask_spent_usd: 5.01 });
  const over = await s('/api/student/ask', { message: 'one more?' });
  assert.equal(over.status, 402);
  assert.match(over.body.error, /used your BaseLattice budget/);
  assert.equal(over.body.budget.open, false);
  // The admin sees the spend and gives more.
  const url = `/api/admin/students/${inv.student.id}`;
  const d = (await a(url)).body;
  assert.equal(d.ask.spent_usd, 5.01);
  assert.equal(d.ask.chats[0].questions, 2);
  assert.equal(d.ask.chats[0].messages, undefined, 'the admin sees titles, not the chats');
  assert.equal((await a(url, { ask_budget_usd: 51 })).status, 400);
  assert.equal((await a(url, { ask_budget_usd: 'x' })).status, 400);
  assert.equal((await a(url, { ask_budget_usd: 10 })).body.student.ask_budget_usd, 10);
  assert.equal((await s('/api/student/ask', { message: 'one more?' })).status, 200);
  assert.equal((await s('/api/student/me')).body.ask.left_usd, 4.99);
  // A chat can be deleted.
  await s(`/api/student/ask/${r1.chat.id}/delete`, {});
  assert.equal((await s(`/api/student/ask/${r1.chat.id}`)).status, 404);
});

test('students: Ask BaseLattice counts the real cost of each answer', async () => {
  const st = await import('../server/students.js');
  const ai = await import('../server/ai.js');
  assert.equal(typeof st.askState, 'function');
  assert.deepEqual(st.askState({ ask_spent_usd: 1.234 }), { budget_usd: 5, spent_usd: 1.23, left_usd: 3.77, open: true });
  assert.deepEqual(st.askState({ ask_budget_usd: 0 }), { budget_usd: 0, spent_usd: 0, left_usd: 0, open: false }, 'a $0 budget turns Ask BaseLattice off');
  assert.ok(ai.assistantCall);
});

test('students: screenshots on a bug: pictures only, 3 at most, seen only by the student and admins', async () => {
  const a = client(MAC, '198.51.100.130');
  await adminLogin(a);
  const inv = (await a('/api/admin/students/invite', { email: 'shots@example.com', name: 'Shabna', track: 'qa' })).body;
  const s = client(MAC, '198.51.100.131');
  await s('/api/student/setup', { token: new URL(inv.link).searchParams.get('invite'), name: 'Shabna', password: 'a-long-password', accept_terms: true });
  const bug = (await s('/api/student/logs', { title: 'Save does nothing', where: 'Workspace', steps: '1. Press Save', expected: 'Saved', actual: 'Nothing', severity: 'high' })).body.entry;
  assert.ok(bug?.id, 'the bug is saved');
  const jpeg = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]).toString('base64')}`;
  const png = `data:image/png;base64,${Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0]).toString('base64')}`;
  const url = `/api/student/logs/${bug.id}/shots`;
  assert.equal((await s(url, { image: 'data:text/html;base64,PGgxPg==' })).status, 400, 'not a picture type');
  assert.equal((await s(url, { image: `data:image/png;base64,${Buffer.from('<script>alert(1)</script>').toString('base64')}` })).status, 400, 'checked by its first bytes');
  assert.equal((await s(url, { image: `data:image/jpeg;base64,${'A'.repeat(280004)}` })).status, 413);
  let e = (await s(url, { image: jpeg })).body.entry;
  assert.deepEqual(e.shots.map(x => x.n), [1]);
  await s(url, { image: png });
  e = (await s(url, { image: jpeg })).body.entry;
  assert.deepEqual(e.shots.map(x => x.type), ['image/jpeg', 'image/png', 'image/jpeg']);
  assert.equal((await s(url, { image: jpeg })).status, 409, '3 at most');
  // The picture itself, as a picture.
  assert.equal((await fetch(`${base}/api/student/logs/${bug.id}/shots/2`)).status, 401, 'signed in only');
  const me = (await s('/api/student/me')).body;
  assert.deepEqual(me.logs.find(x => x.id === bug.id).shots.map(x => x.n), [1, 2, 3]);
  // Another student cannot see it, the admin can.
  const other = client(MAC, '198.51.100.132');
  const inv2 = (await a('/api/admin/students/invite', { email: 'shots2@example.com', track: 'qa' })).body;
  await other('/api/student/setup', { token: new URL(inv2.link).searchParams.get('invite'), name: 'Other', password: 'a-long-password', accept_terms: true });
  assert.equal((await other(`/api/student/logs/${bug.id}/shots/1`)).status, 404);
  assert.equal((await other(url, { image: jpeg })).status, 404, 'nor add to it');
  const adminShot = await a(`/api/admin/students/${inv.student.id}/logs/${bug.id}/shots/2`);
  assert.equal(adminShot.status, 200);
  // Removing one frees its place.
  e = (await s(`/api/student/logs/${bug.id}/shots/2/delete`, {})).body.entry;
  assert.deepEqual(e.shots.map(x => x.n), [1, 3]);
  assert.equal((await s(`/api/student/logs/${bug.id}/shots/2`)).status, 404);
  assert.deepEqual((await s(url, { image: png })).body.entry.shots.map(x => x.n), [1, 2, 3]);
});

test('students: a message from the team reaches every open portal without a refresh, once', async () => {
  const a = client(MAC, '198.51.100.140');
  await adminLogin(a);
  const mk = async (email, name, ip) => {
    const inv = (await a('/api/admin/students/invite', { email, name, track: 'qa' })).body, s = client(MAC, ip);
    await s('/api/student/setup', { token: new URL(inv.link).searchParams.get('invite'), name, password: 'a-long-password', accept_terms: true });
    return { s, id: inv.student.id };
  };
  const one = await mk('live1@example.com', 'Lina', '198.51.100.141'), two = await mk('live2@example.com', 'Tariq', '198.51.100.142');
  assert.equal((await client(MAC, '198.51.100.143')('/api/admin/student-notices', { title: 'x' })).status, 401, 'admins only');
  assert.equal((await a('/api/admin/student-notices', { title: ' ' })).status, 400);
  assert.equal((await a('/api/admin/student-notices', { title: 'x', to: 'nosuchstudent1' })).status, 400);
  const all = (await a('/api/admin/student-notices', { title: 'Oh oh, please wait', body: 'Could you please check your WhatsApp?', hours: '1h' })).body.notice;
  assert.equal(all.to, 'all');
  assert.ok(Date.parse(all.expires_at) - Date.parse(all.created_at) === 3600e3, 'live for an hour');
  const only = (await a('/api/admin/student-notices', { title: 'Lina, a quick call?', to: one.id })).body.notice;
  // "Also email it": email is off in tests, so it says who was not emailed, and why; the pop-up still goes.
  const mailed = (await a('/api/admin/student-notices', { title: 'Videos updated', body: 'Please watch.', to: two.id, email: true })).body;
  assert.deepEqual(mailed.email, { sent: 0, failed: ['Tariq'], reason: 'Email is not set up.' });
  assert.ok((await two.s('/api/student/pulse')).body.notices.some(n => n.id === mailed.notice.id));
  assert.equal((await a('/api/admin/student-notices', { title: 'No email', to: two.id })).body.email, undefined, 'only when asked');
  await a(`/api/admin/student-notices/${mailed.notice.id}/end`, {});
  // Each portal's next check gets what is new for that student.
  const p1 = (await one.s('/api/student/pulse')).body.notices.map(n => n.title);
  assert.ok(p1.includes('Oh oh, please wait') && p1.includes('Lina, a quick call?'));
  const p2 = (await two.s('/api/student/pulse')).body.notices.map(n => n.title);
  assert.ok(p2.includes('Oh oh, please wait') && !p2.includes('Lina, a quick call?'), 'a message for one student goes only to them');
  // Seen once: it does not come back, and it is counted once.
  await one.s(`/api/student/notices/${all.id}/seen`, {});
  await one.s(`/api/student/notices/${all.id}/seen`, {});
  assert.ok(!(await one.s('/api/student/pulse')).body.notices.some(n => n.id === all.id));
  const list = (await a('/api/admin/student-notices')).body;
  const row = list.notices.find(n => n.id === all.id);
  assert.equal(row.seen, 1);
  assert.equal(row.live, true);
  assert.ok(row.of >= 2);
  assert.ok(list.students.some(s => s.id === one.id));
  // Stopped: no one gets it any more.
  await a(`/api/admin/student-notices/${only.id}/end`, {});
  assert.ok(!(await one.s('/api/student/pulse')).body.notices.some(n => n.id === only.id));
  await a(`/api/admin/student-notices/${all.id}/end`, {});
  assert.ok(!(await two.s('/api/student/pulse')).body.notices.some(n => n.id === all.id));
  assert.equal((await a('/api/admin/student-notices/nosuchnotice1/end', {})).status, 404);
  assert.equal((await client(MAC, '198.51.100.144')('/api/student/pulse')).status, 401);
});

test('students: a video counts as watched only when it was really played to the end', async () => {
  const { watchStep, WATCH_STEP } = await import('../server/students.js');
  const v = { id: 'v1', seconds: 120 }, t0 = Date.parse('2030-01-07T05:00:00Z');
  let row = {}, now = t0;
  const step = (b, secs) => { now += secs * 1000; row = watchStep(v, row, b, now); return row; };
  // Jumping to the end, or claiming a long watch at once, does not count.
  step({ seconds: 120, furthest: 120, watched: 500 }, 1);
  assert.ok(row.watched <= WATCH_STEP, 'one save adds at most WATCH_STEP seconds');
  assert.ok(!row.done_at);
  row = {}; now = t0;
  step({ seconds: 10, furthest: 10, watched: 10 }, 10);
  assert.equal(step({ seconds: 30, furthest: 30, watched: 25 }, 2).watched, 10 + 6, 'no more than twice the real time since the last save');
  // Played through at normal speed, saving every 10 seconds: watched.
  row = {}; now = t0;
  for (let s = 10; s <= 120; s += 10) step({ seconds: s, furthest: s, watched: 10 }, 10);
  assert.equal(row.watched, 120);
  assert.ok(row.done_at, 'played to the end: watched');
  // At 2x speed it still counts; at the end but with too little played, it does not.
  row = {}; now = t0;
  for (let s = 20; s <= 120; s += 20) step({ seconds: s, furthest: s, watched: 20 }, 10);
  assert.ok(row.done_at, '2x speed is fine');
  row = {}; now = t0;
  for (let s = 10; s <= 60; s += 10) step({ seconds: s, furthest: s, watched: 10 }, 10);
  step({ seconds: 120, furthest: 120, watched: 0 }, 10);
  assert.ok(!row.done_at, 'half watched, then the end: not yet');
  // What the admin sees adds up; the first answer to "Still with us?" stays.
  row = {}; now = t0;
  step({ seconds: 10, furthest: 10, watched: 10, away: 1, skips: 2, asked: true, answered_ms: 4200 }, 10);
  step({ seconds: 20, furthest: 20, watched: 10, away: 1, answered_ms: 9999 }, 10);
  assert.deepEqual([row.away, row.skips, row.asked, row.answered_ms], [2, 2, true, 4200]);
  // A video watched before these rules keeps its done_at.
  assert.ok(watchStep(v, { seconds: 120, done_at: '2026-12-19T10:00:00.000Z' }, { seconds: 5 }, t0).done_at);
});

test('owners: a used-up AI budget is not called "paused"', async () => {
  const { ownerError, LimitError } = await import('../server/errors.js');
  assert.match(ownerError(new LimitError('daily', 'AI budget reached.'))[1], /reached its limit/);
  assert.match(ownerError(new LimitError('paused', 'x'))[1], /paused/);
  assert.equal(ownerError(new LimitError('daily', 'x'))[0], 503);
});

test('admin: Live now shows what each student is doing, from the portal\'s check-ins', async () => {
  const a = client(MAC, '198.51.100.150');
  await adminLogin(a);
  const inv = (await a('/api/admin/students/invite', { email: 'live-now@example.com', name: 'Hana', track: 'qa' })).body;
  const s = client(MAC, '198.51.100.151');
  await s('/api/student/setup', { token: new URL(inv.link).searchParams.get('invite'), name: 'Hana', password: 'a-long-password', accept_terms: true });
  assert.equal((await client(MAC, '198.51.100.152')('/api/admin/students-live')).status, 401, 'admins only');
  // Watching a video.
  const r = await s('/api/student/pulse', { page: 'onboarding', video: { id: 'ai-02-meet-rodo', t: 80, playing: true } });
  assert.ok(Array.isArray(r.body.notices), 'the check-in still brings new messages');
  let me = (await a('/api/admin/students-live')).body.students.find(x => x.id === inv.student.id);
  assert.equal(me.online, true);
  assert.match(me.doing, /^Watching “2\. Meet our AI” at 1:20 of 3:11$/);
  assert.equal(me.videos.total, 13);
  // On Start here, the first page of the portal.
  await s('/api/student/pulse', { page: 'start' });
  me = (await a('/api/admin/students-live')).body.students.find(x => x.id === inv.student.id);
  assert.equal(me.doing, 'On Start here');
  // The free course's pages have their names too.
  await s('/api/student/pulse', { page: 'workday' });
  me = (await a('/api/admin/students-live')).body.students.find(x => x.id === inv.student.id);
  assert.equal(me.doing, 'On Today at work');
  // On the bug page; then a bug shows in the latest actions.
  await s('/api/student/pulse', { page: 'log' });
  await s('/api/student/logs', { title: 'Save does nothing', steps: '1. Press Save', actual: 'Nothing', severity: 'high' });
  me = (await a('/api/admin/students-live')).body.students.find(x => x.id === inv.student.id);
  assert.equal(me.doing, 'On Bugs');
  assert.equal(me.recent[0].text, 'Bug: Save does nothing');
  // Anything unknown is left out; a hidden tab is not "online".
  await s('/api/student/pulse', { page: '<script>', video: { id: 'nope', t: 5 }, hidden: true });
  me = (await a('/api/admin/students-live')).body.students.find(x => x.id === inv.student.id);
  assert.equal(me.doing, null);
  assert.equal(me.online, false);
  assert.equal(me.away, true);
});

test('students: checking certificates is rate-limited', async () => {
  const c = client(MAC, '198.51.100.161');
  let last;
  for (let i = 0; i < 41; i++) last = await c(`/api/student/verify/BL-INT-2026-AAAAA${i % 10}`);
  assert.equal(last.status, 429);
});

test('students: stipend payments, receipts, "I received this" and cancelling', async () => {
  const store = await import('../server/store.js');
  const { readDocToken, docToken } = await import('../server/students-docs.js');
  const m = await import('../server/mail.js');
  const a = client(MAC, '198.51.100.170');
  await adminLogin(a);
  const inv = (await a('/api/admin/students/invite', { email: 'ravi@example.com', name: 'Ravi Nair', track: 'content' })).body;
  const id = inv.student.id, token = new URL(inv.link).searchParams.get('invite');
  assert.equal((await a(`/api/admin/students/${id}/payments`, { amount: 100, paid_on: today, method: 'upi' })).status, 409, 'nothing to pay before the letter');

  const s = client(MAC, '198.51.100.171');
  assert.equal((await s('/api/student/setup', { token, name: 'Ravi Nair', join_date: today, end_date: later, start_time: '10:00', end_time: '17:00', password: 'a-long-password', accept_terms: true })).status, 200);
  // A finished 6-hour day (an older day without blocks counts clock in to out): 6 × ₹150 = ₹900 earned.
  await store.studentsKV.put({ pk: `ST#${id}`, sk: 'DAY#2026-12-14', date: '2026-12-14', clock_in: '2026-12-14T04:30:00.000Z', clock_out: '2026-12-14T10:30:00.000Z' });
  let me = (await s('/api/student/me')).body;
  assert.equal(me.stipend.earned, 900);
  assert.equal(me.stipend.money.due, '₹900');
  assert.deepEqual(me.payments, []);
  // What the portal shows: each finished day, today so far (counts at clock-out) and the letter's estimate.
  assert.deepEqual(me.stipend.days, [{ date: '2026-12-14', minutes: 360, earned: 900, label: '₹900' }]);
  assert.equal(me.stipend.days_worked, 1);
  assert.equal(me.stipend.estimate, me.student.offer.estimated_total);
  assert.equal(me.stipend.money.estimate, `₹${me.student.offer.estimated_total.toLocaleString('en-IN')}`);
  assert.equal(me.stipend.today, null, 'not clocked in today');
  await store.studentsKV.put({ pk: `ST#${id}`, sk: `DAY#${today}`, date: today, clock_in: new Date(Date.now() - 60 * 60e3).toISOString() });
  const open = (await s('/api/student/me')).body.stipend;
  assert.ok(open.today.minutes >= 59 && open.today.minutes <= 61);
  assert.equal(open.earned, 900, 'today counts only at clock-out');
  await store.studentsKV.del(`ST#${id}`, `DAY#${today}`);

  // The admin's checks.
  for (const [b, why] of [[{ amount: 0, paid_on: today, method: 'upi' }, 'amount'], [{ amount: 500, paid_on: '2099-01-01', method: 'upi' }, 'future'], [{ amount: 500, paid_on: 'soon', method: 'upi' }, 'date'], [{ amount: 500, paid_on: today, method: 'cheque' }, 'method']]) {
    assert.equal((await a(`/api/admin/students/${id}/payments`, b)).status, 400, why);
  }
  assert.equal((await s(`/api/admin/students/${id}/payments`, { amount: 500, paid_on: today, method: 'upi' })).status, 401, 'admin only');
  const p1 = (await a(`/api/admin/students/${id}/payments`, { amount: 500, paid_on: today, method: 'upi', reference: 'UPI 4512 7781', note: 'First part' })).body;
  assert.match(p1.payment.no, /^BL-PAY-\d{4}-[0-9A-F]{6}$/);
  assert.equal(p1.payment.currency, 'INR');
  assert.equal(p1.payment.money.amount, '₹500');
  assert.equal(p1.payment.delivery.sent, false, 'email off in tests');
  assert.equal(p1.stipend.paid, 500);
  assert.equal(p1.stipend.due, 400);
  const p2 = (await a(`/api/admin/students/${id}/payments`, { amount: 400, paid_on: today, method: 'bank' })).body;
  assert.equal(p2.stipend.due, 0);
  const detail = (await a(`/api/admin/students/${id}`)).body;
  assert.deepEqual(detail.payments.map(p => p.id), [p2.payment.id, p1.payment.id], 'newest first');
  assert.equal(detail.pay_methods.upi, 'UPI');
  assert.equal((await a('/api/admin/students')).body.students.find(x => x.id === id).stipend.due, 0);

  // The receipt opens from its private link, without signing in, and never changes later.
  const phone = client(IPHONE, '198.51.100.172');
  const rt = new URL(p2.payment.receipt).searchParams.get('doc');
  assert.deepEqual(readDocToken(rt), { kind: 'receipt', id, item: p2.payment.id });
  const r2 = (await phone(`/api/student/doc/${encodeURIComponent(rt)}`)).body.document;
  assert.equal(r2.kind, 'receipt');
  assert.equal(r2.name, 'Ravi Nair');
  assert.equal(r2.email, undefined, 'never the email');
  assert.equal(r2.receipt.method, 'Bank transfer');
  assert.deepEqual(r2.receipt.money, { amount: '₹400', hourly_rate: '₹150', earned: '₹900', paid_before: '₹500', paid_total: '₹900', due: '₹0' });
  assert.equal(r2.receipt.received_at, null);
  assert.equal(readDocToken(`receipt.${id}.${rt.split('.')[2]}`), null, 'a receipt link names its payment');
  assert.equal(readDocToken(docToken(id, 'offer', p2.payment.id)), null, 'only receipts name a payment');
  assert.equal((await phone(`/api/student/doc/${encodeURIComponent(rt.replace(p2.payment.id, p1.payment.id))}`)).status, 404, 'a link is for one payment');
  assert.equal((await phone(`/api/student/doc/${encodeURIComponent(docToken(id, 'receipt', 'zzzzzzzzzzzz'))}`)).status, 404, 'unknown payment');

  // The student confirms; the receipt says so.
  me = (await s('/api/student/me')).body;
  assert.equal(me.stipend.money.paid, '₹900');
  assert.deepEqual(me.payments.map(p => p.no), [p2.payment.no, p1.payment.no]);
  const got = (await s(`/api/student/payments/${p2.payment.id}/received`, {})).body.payment;
  assert.ok(got.received_at);
  assert.equal((await s(`/api/student/payments/${p2.payment.id}/received`, {})).body.payment.received_at, got.received_at, 'once');
  assert.ok((await phone(`/api/student/doc/${encodeURIComponent(rt)}`)).body.document.receipt.received_at);
  assert.equal((await client(MAC, '198.51.100.173')(`/api/student/payments/${p2.payment.id}/received`, {})).status, 401);

  // A mistake is cancelled, never deleted: it stops counting and its receipt says cancelled.
  const c = (await a(`/api/admin/students/${id}/payments/${p1.payment.id}/cancel`, { reason: 'Wrong amount' })).body;
  assert.ok(c.payment.cancelled_at);
  assert.equal(c.stipend.paid, 400);
  assert.equal(c.stipend.due, 500);
  assert.equal((await s(`/api/student/payments/${p1.payment.id}/received`, {})).status, 409);
  const r1 = (await phone(`/api/student/doc/${encodeURIComponent(new URL(p1.payment.receipt).searchParams.get('doc'))}`)).body.document.receipt;
  assert.ok(r1.cancelled_at);
  assert.equal(r1.cancel_reason, 'Wrong amount');
  assert.equal((await a(`/api/admin/students/${id}/payments/nope1234/cancel`, {})).status, 404);

  // The email.
  const e = m.renderStudentReceipt({ name: 'ravi nair', amount: '₹400', paid_on: '2026-12-26', method: 'UPI', reference: 'UPI 1', no: 'BL-PAY-2026-ABC123', link: 'https://s/?doc=r' });
  assert.equal(e.subject, 'Your BaseLattice stipend: ₹400 sent');
  assert.match(e.text, /Hi Ravi,/);
  assert.match(e.text, /26 December 2026 by UPI/);
  assert.match(e.html, /I received this/);
});

test('students: the admin opens a student\'s portal to see it as they do, read only', async () => {
  const a = client(MAC, '198.51.100.90');
  await adminLogin(a);
  const inv = (await a('/api/admin/students/invite', { email: 'view@example.com', name: 'Vee', track: 'qa' })).body;
  const id = inv.student.id;
  assert.equal((await a(`/api/admin/students/${id}/view`, {})).status, 400, 'not set up yet: nothing to see');
  const s = client(MAC, '198.51.100.91');
  await (await import('../server/students.js')).updateStudent(id, { join_date: today, end_date: later });
  await s('/api/student/setup', { token: new URL(inv.link).searchParams.get('invite'), name: 'Vee', join_date: today, end_date: later, start_time: '09:00', end_time: '17:30', password: 'a-long-password', accept_terms: true });
  await s('/api/student/clock', { action: 'in' });
  const before = (await s('/api/student/me')).body;

  assert.equal((await client()(`/api/admin/students/${id}/view`, {})).status, 401, 'admin only');
  const { url } = (await a(`/api/admin/students/${id}/view`, {})).body;
  assert.match(url, /\/students\?view=/);
  const token = new URL(url).searchParams.get('view');

  const v = client(MAC, '198.51.100.92');
  assert.equal((await v('/api/student/me')).status, 401);
  assert.equal((await v('/api/student/view', { token: token.slice(0, -2) + 'xx' })).status, 400, 'a changed link is refused');
  assert.equal((await v('/api/student/view', { token })).status, 200);
  const me = (await v('/api/student/me')).body;
  assert.equal(me.viewing, true);
  assert.equal(me.student.id, id);
  assert.equal(me.today.clock_in, before.today.clock_in, 'the same portal the student sees');
  assert.equal(before.viewing, undefined, 'the student is not marked as viewing');

  for (const [path, body] of [['/api/student/clock', { action: 'out' }], ['/api/student/logs', { title: 'x' }], ['/api/student/profile', { name: 'Hacked' }], ['/api/student/terms', { accept: true }]]) {
    const r = await v(path, body);
    assert.equal(r.status, 403, `${path} is refused while viewing`);
    assert.match(r.body.error, /viewing this portal as the team/);
  }
  assert.equal((await v('/api/student/pulse', { page: 'log' })).status, 200, 'the check-in works but records nothing');
  const live = (await a('/api/admin/students-live')).body.students.find(x => x.id === id);
  assert.ok(!/QA log|Bugs|log/i.test(live.doing || ''), 'the admin\'s view is not the student\'s activity');
  assert.equal((await s('/api/student/me')).body.today.clock_out, before.today.clock_out, 'nothing changed');
  assert.equal((await s('/api/student/me')).body.student.name, 'Vee');

  assert.equal((await v('/api/student/logout', {})).status, 200);
  assert.equal((await s('/api/student/me')).status, 200, 'the student stays signed in');
  assert.equal((await v('/api/student/view/end', {})).status, 200);
  assert.equal((await v('/api/student/me')).status, 401, 'stop viewing ends it');
});

test('students: Start here, and clock-in, standup and note only on programme days', async () => {
  const st = await import('../server/students.js');
  const plan = await import('../server/students-plan.js');
  const { readingList } = await import('../server/students-readings.js');
  const addDays = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 864e5).toISOString().slice(0, 10);

  // Why a day is not a programme day: before the start, after the end, a weekend. Null on a programme day.
  const week = { join_date: '2027-01-04', end_date: '2027-01-08', start_time: '10:00' };
  assert.equal(st.offDay(week, '2027-01-03'), 'Your internship starts on Monday 4 January. You can clock in from 10:00 that day.');
  assert.match(st.offDay(week, '2027-01-03', 'standup'), /Your first standup is that morning/);
  assert.match(st.offDay(week, '2027-01-03', 'eod'), /Your first end-of-day note is that afternoon/);
  assert.equal(st.offDay(week, '2027-01-04'), null, 'day 1');
  assert.equal(st.offDay(week, '2027-01-08'), null, 'the last day');
  assert.equal(st.offDay(week, '2027-01-09'), 'Your internship ended on Friday 8 January. Thank you for your work.');
  assert.equal(st.offDay({ join_date: '2027-01-04', end_date: '2027-01-15' }, '2027-01-09'), 'Today is not a working day. See you on Monday 11 January.');
  assert.equal(st.offDay({ join_date: '2027-01-03', end_date: '2027-01-08' }, '2027-01-03'), null, 'a Sunday joining day counts');
  assert.equal(st.offDay({}, '2027-01-03'), null, 'no dates yet: nothing to refuse');

  // Day 1 has no yesterday: Rodo asks about the week instead, and the note says so.
  const qa = { name: 'Asha', track: 'qa' };
  const first = st.chatSystem('standup', qa, { day: 1, first: true, tasks: '' });
  assert.match(first, /never ask what they did yesterday/);
  assert.match(first, /Cover these, in order: what they want from this week; today; blockers\./);
  assert.doesNotMatch(st.chatSystem('standup', qa, { day: 2, first: false, tasks: '' }), /first day/);
  assert.match(st.chatSystem('eod', qa, { day: 2, tasks: '' }), /due by 16:30\./, 'the due time, not the code that makes it');

  // QA Friday has its own tasks: re-test, a last full run, the test report, suggestions.
  const fri = plan.WEEK_ONE.qa.filter(t => t.day === 5);
  assert.equal(fri.length, 4);
  assert.ok(fri.every(t => t.at && t.title && t.detail));
  assert.match(plan.TRACKS.qa.outcome, /By Friday/);

  // Readings say whether they are written for the area; the text is never in the list.
  assert.ok(readingList('qa').every(r => r.html === undefined && typeof r.own === 'boolean'));
  assert.ok(readingList('content').some(r => r.own));
  assert.ok(readingList('qa').some(r => !r.own), 'the content reading is optional for QA');
  for (const t of ['qa', 'content', 'tech']) assert.ok(readingList(t).find(r => r.id === 'modules-for-beginners')?.own, `modules guide is for ${t}`);

  // Through the portal: before the first day nothing is clocked or sent.
  const a = client(MAC, '198.51.100.180');
  await adminLogin(a);
  const inv = (await a('/api/admin/students/invite', { email: 'asha@example.com', name: 'asha menon', track: 'qa' })).body;
  const id = inv.student.id, s = client(MAC, '198.51.100.181');
  assert.equal((await s('/api/student/setup', { token: new URL(inv.link).searchParams.get('invite'), name: 'asha menon', password: 'a-long-password', accept_terms: true })).status, 200);
  const mon = (m => m === today ? addDays(m, 7) : m)(st.nextMonday('Asia/Kolkata'));
  await st.updateStudent(id, { join_date: mon, end_date: st.endOf(mon) });
  let me = (await s('/api/student/me')).body;
  assert.equal(me.programme.open, false);
  assert.match(me.programme.off, /^Your internship starts on /);
  assert.deepEqual(me.programme.all.map(d => d.day), [1, 2, 3, 4, 5]);
  assert.deepEqual([me.programme.all[0].date, me.programme.all[4].date], [mon, st.endOf(mon)]);
  assert.equal(me.tasks.filter(t => t.day === 5).length, 4, 'a QA invite gets the Friday tasks');
  assert.equal(me.student.welcome_seen_at, undefined, 'Start here opens by itself');
  const early = await s('/api/student/clock', { action: 'in' });
  assert.equal(early.status, 409);
  assert.match(early.body.error, /starts on .* You can clock in from 10:00 that day\./);
  assert.equal((await s('/api/student/chat', { mode: 'standup', message: 'Hello' })).status, 409);
  assert.equal((await s('/api/student/chat/submit', { mode: 'eod', summary: { did: 'x', learned: 'y', blockers: '', tomorrow: 'z' } })).status, 409);
  assert.equal((await s('/api/student/me')).body.today.clock_in, undefined, 'nothing was stored');

  // Seen once, and only once.
  const seen = await s('/api/student/welcome-seen', {});
  assert.equal(seen.status, 200);
  assert.ok(seen.body.student.welcome_seen_at);
  assert.equal((await s('/api/student/welcome-seen', {})).body.student.welcome_seen_at, seen.body.student.welcome_seen_at);
  assert.equal((await client(MAC, '198.51.100.182')('/api/student/welcome-seen', {})).status, 401);

  // On day 1 it all works; after the last day clocking in is refused again.
  await st.updateStudent(id, { join_date: today, end_date: later });
  me = (await s('/api/student/me')).body;
  assert.equal(me.programme.open, true);
  assert.equal(me.programme.off, null);
  assert.equal((await s('/api/student/chat', { mode: 'standup', message: 'Find my first 5 bugs' })).status, 200);
  assert.equal((await s('/api/student/clock', { action: 'in' })).status, 200);
  await st.updateStudent(id, { join_date: addDays(today, -14), end_date: addDays(today, -10) });
  const after = await s('/api/student/clock', { action: 'in' });
  assert.equal(after.status, 409);
  assert.match(after.body.error, /^Your internship ended on /, 'refused for the dates, before "once a day"');
  assert.equal((await s('/api/student/clock', { action: 'lunch_out' })).status, 200, 'a day already started can still be finished');
  assert.match((await s('/api/student/me')).body.programme.off, /^Your internship ended on /);
});

test('students: the free Paid marketing course: one email, the videos, a test after each, the certificate', async () => {
  const a = client(MAC, '198.51.100.200');
  await adminLogin(a);
  const st = await import('../server/students.js'), store = await import('../server/store.js');
  const { QUIZZES } = await import('../server/students-quiz-data.js'), { HELP } = await import('../server/students-quizzes.js');
  const PM = (await import('../server/students-videos.js')).COURSES.marketing;
  assert.equal(PM.length, 13, 'the course has 13 videos: 1, 2, 2A, 2B, 2C, 3 to 10');
  assert.ok(PM.every(v => QUIZZES[v.id]?.mcq.length === 5), 'each with its test');
  const watched = (id, video, seconds) => store.studentsKV.put({ pk: `ST#${id}`, sk: `VIDEO#${video}`, video, seconds, furthest: seconds, watched: seconds, done_at: new Date().toISOString() });

  // The admin gives the email and the area only: no dates, pay or tasks, and the email goes at once.
  const inv = (await a('/api/admin/students/invite', { email: 'Anil@Example.com', name: 'Anil', track: 'marketing', join_date: '2030-01-07', country: 'AE', hourly_rate: 25 })).body;
  assert.equal(inv.student.mode, 'course');
  assert.deepEqual([inv.student.join_date, inv.student.pay, inv.scheduled_for], [undefined, undefined, null], 'no dates or pay; the email is not kept for a Monday');
  assert.equal(inv.email.sent, false, 'email off in tests: the link is shown to copy');
  const id = inv.student.id, token = new URL(inv.link).searchParams.get('invite');
  assert.equal((await a('/api/admin/students/invite', { email: 'anil@example.com', track: 'qa' })).status, 409, 'a course learner is not also an intern');

  // Set up with a name and a password only: no terms to accept and no internship letter.
  const s = client(IPHONE, '198.51.100.201');
  const look = (await s(`/api/student/invite?token=${token}`)).body;
  assert.deepEqual([look.course.videos, look.course.pass, look.terms.length], [PM.length, 8, 0]);
  assert.equal((await s('/api/student/setup', { token, name: 'Anil Kumar', password: 'a-long-password' })).status, 200);
  const me = (await s('/api/student/me')).body;
  assert.equal(me.mode, 'course');
  assert.deepEqual([me.interview.required, me.interview.status, me.videos[0].locked], [true, 'open', true], 'first a chat with BaseLattice (its own test below)');
  await st.updateStudent(id, { interview_done_at: new Date().toISOString() });
  assert.equal(me.videos.length, PM.length, 'the course videos only');
  assert.equal(me.videos[0].id, 'pm-01-reach-frequency');
  assert.deepEqual([me.tasks.length, me.terms.length, me.documents.length, me.stipend, me.student.offer], [0, 0, 0, null, undefined], 'no tasks, terms, letter or stipend');
  assert.deepEqual(me.readings.map(r => r.id), ['pm-cheat-sheet', 'pm-example-reports'], 'only the course readings');
  assert.match((await s('/api/student/readings/pm-cheat-sheet')).body.reading.html, /Where the definitions come from/);
  assert.equal((await s('/api/student/readings/modules-for-beginners')).status, 404, 'not the internship readings');
  assert.equal(me.videos[1].locked, true);
  for (const [path, body] of [['/api/student/clock', { action: 'in' }], ['/api/student/chat', { mode: 'standup', message: 'hi' }], ['/api/student/tasks', { title: 'x' }], ['/api/student/ask', { message: 'hi' }],
    ['/api/student/logs', { title: 'x' }], ['/api/student/suggestions', { title: 'x' }], ['/api/student/videos/pm-01-reach-frequency/check', { message: 'x' }]])
    assert.equal((await s(path, body)).status, 403, `${path} is the internship's`);
  assert.equal((await a(`/api/admin/students/${id}/offer`, {})).status, 409);
  assert.equal((await a(`/api/admin/students/${id}/complete`, {})).status, 409, 'the certificate comes by itself');
  assert.equal((await a(`/api/admin/students/${id}`, { track: 'qa' })).status, 400, 'a course learner stays on the course');

  // The test opens once the video is watched; the questions come without the answers.
  const V1 = 'pm-01-reach-frequency', Q1 = QUIZZES[V1];
  const open = JSON.stringify((await s(`/api/student/videos/${V1}/quiz`)).body.quiz);
  assert.ok(open.includes(Q1.mcq[0].q) && !open.includes('"answer"') && !open.includes(Q1.written.criteria[0]) && !open.includes(Q1.trainer_answer.slice(0, 40)), 'answers, criteria and model answer stay on the server');
  assert.ok(PM.every(v => QUIZZES[v.id].written.cover?.length === QUIZZES[v.id].written.criteria.length), 'each written task names the points it is marked on, one for each criterion');
  assert.deepEqual(JSON.parse(open).written.cover, Q1.written.cover, 'the learner sees them with the task');
  assert.ok(PM.every(v => QUIZZES[v.id].mcq.filter(m => /[\u0D00-\u0D7F]/.test(m.why_ml)).length >= 3), 'the explanations are in Malayalam (a formula alone may stay as it is)');
  const right = Q1.mcq.map(m => m.answer), wrong = right.map(x => (x + 1) % 4);
  const long = 'In the last 7 days the ad was shown 36,000 times to about 12,000 people, so the average frequency is 3. It got 540 link clicks, a CTR of 1.5 percent. We cannot add the Google reach to the Meta reach, because people overlap. These numbers do not show sales; next I will check the visits and orders.';
  assert.equal((await s(`/api/student/videos/${V1}/quiz`, { answers: right, text: long })).status, 400, 'watch the video first');
  const help = body => s(`/api/student/videos/${V1}/quiz/help`, body);
  assert.equal((await help({ q: 1 })).status, 400, 'BaseLattice explains the questions once the test is open');
  await watched(id, V1, 388);

  // "Explain this question": Rodo explains a question (in English and in Malayalam), made once for everyone and kept.
  for (const bad of [{}, { q: 5 }, { q: 'x' }, { q: -1 }]) assert.equal((await help(bad)).status, 400, `no question: ${JSON.stringify(bad)}`);
  let h = (await help({ q: 1 })).body.help;
  assert.ok(h.text && /[\u0D00-\u0D7F]/.test(h.text_ml) && h.asks.length === 0, 'an explanation in English and in Malayalam');
  const kept = await store.studentsKV.query('QUIZHELP', { begins: `${V1}#1#` });
  assert.equal(kept.length, 1, 'kept for the next learner');
  await store.studentsKV.put({ ...kept[0], text: 'The kept explanation.' });
  assert.equal((await help({ q: '1' })).body.help.text, 'The kept explanation.', 'the kept one is shown: no new AI call');
  assert.ok((await help({ q: 'w' })).body.help.text, 'the written task too');
  // "Still not clear?": the learner's own questions about it, a few a day for a test.
  h = (await help({ q: 1, ask: 'What does reach mean here?' })).body.help;
  assert.deepEqual([h.asks.length, h.asks[0].ask, h.asks_left], [1, 'What does reach mean here?', HELP.asksPerDay - 1]);
  assert.ok(h.asks[0].answer && h.text === 'The kept explanation.');
  assert.equal((await help({ q: 2 })).body.help.asks.length, 0, 'each question has its own');
  for (let i = 1; i < HELP.asksPerDay; i++) assert.equal((await help({ q: 2, ask: `Question number ${i}?` })).status, 200);
  assert.equal((await help({ q: 3, ask: 'One more?' })).status, 429, 'enough for one day');
  assert.equal((await help({ q: 3 })).status, 200, 'the explanation still opens');
  assert.equal((await s(`/api/student/videos/${V1}/quiz`, { answers: [0, 1], text: long })).status, 400, 'every question answered');
  assert.equal((await s(`/api/student/videos/${V1}/quiz`, { answers: right, text: 'Too short.' })).status, 400, 'a few sentences');
  // Fewer than 3 right cannot pass: Rodo does not mark the written answer (no AI cost).
  let r = (await s(`/api/student/videos/${V1}/quiz`, { answers: wrong, text: long })).body, at = r.quiz.attempts.at(-1);
  assert.deepEqual([at.total, at.passed, at.written.status, r.quiz.tries_left], [0, false, 'skipped', 2]);
  assert.ok(at.mcq.every(x => !x.right && x.answer != null && x.why_ml), 'each wrong answer shows the right one and why, in Malayalam');
  // All 5 right and a short written answer: 5 + 1 = 6, not passed, with Rodo's feedback in English and Malayalam.
  const short = 'Frequency is impressions divided by reach, so it is 2.5 here. Reach cannot be added across Meta and Google, and clicks are not sales.';
  r = (await s(`/api/student/videos/${V1}/quiz`, { answers: right, text: short })).body; at = r.quiz.attempts.at(-1);
  assert.deepEqual([at.mcq_marks, at.written.marks, at.total, at.passed], [5, 1, 6, false]);
  assert.ok(at.written.feedback && at.written.feedback_ml && at.written.notes.length === 5 && !('criteria' in at.written));
  assert.equal((await s('/api/student/videos/pm-02-clicks-conversion', { seconds: 10 })).status, 400, 'the next video waits for a pass');
  // 5 + 4 = 9: passed, and the next video opens.
  r = (await s(`/api/student/videos/${V1}/quiz`, { answers: right, text: long })).body;
  assert.deepEqual([r.quiz.attempts.at(-1).total, !!r.quiz.passed_at, r.course.passed, r.course.done], [9, true, 1, false]);
  assert.equal((await s(`/api/student/videos/${V1}/quiz`, { answers: right, text: long })).status, 409, 'passed once is enough');
  assert.equal((await s('/api/student/videos/pm-02-clicks-conversion', { seconds: 10 })).status, 200);
  assert.equal((await s('/api/student/me')).body.videos[1].locked, false);

  // Three tries a day for each test.
  const V2 = 'pm-02-clicks-conversion', wrong2 = QUIZZES[V2].mcq.map(m => (m.answer + 1) % 4);
  await watched(id, V2, 404);
  for (let i = 0; i < 3; i++) assert.equal((await s(`/api/student/videos/${V2}/quiz`, { answers: wrong2, text: long })).status, 200);
  assert.equal((await s(`/api/student/videos/${V2}/quiz`, { answers: wrong2, text: long })).status, 429);

  // Rodo could not mark it (the AI was down): it waits; "Mark it again" marks it without a new try.
  const V3 = 'pm-03-aov-economics', right3 = QUIZZES[V3].mcq.map(m => m.answer);
  await watched(id, V3, 413);
  await store.studentsKV.put({ pk: `ST#${id}`, sk: `QUIZ#${V3}`, video: V3, rev: 1, best: null, attempts: [{ n: 1, at: new Date().toISOString(), answers: right3, mcq_marks: 5, written: { text: long, status: 'pending' }, total: null, passed: false }] });
  assert.equal((await s(`/api/student/videos/${V3}/quiz`, { answers: right3, text: long })).status, 409, 'the waiting one first');
  r = (await s(`/api/student/videos/${V3}/quiz/mark`, {})).body;
  assert.deepEqual([r.quiz.attempts[0].written.status, r.quiz.attempts[0].total, r.quiz.tries_left], ['marked', 9, 2]);
  assert.equal((await s(`/api/student/videos/${V3}/quiz/mark`, {})).status, 409, 'nothing waits now');

  // The team sees every attempt and the trainer's key, and can mark a written answer.
  const detail = (await a(`/api/admin/students/${id}`)).body;
  assert.equal(detail.quizzes.length, PM.length);
  assert.equal(detail.quizzes[0].attempts.length, 3);
  assert.equal(detail.quizzes[0].attempts[1].written.text, short);
  assert.equal(detail.quiz_key[V1].mcq[0].answer, Q1.mcq[0].answer);
  assert.ok(detail.quiz_key[V1].trainer_answer && detail.quiz_key[V1].written.criteria.length === 5);
  assert.deepEqual([detail.quizzes[0].help.opened, detail.quizzes[0].help.asks.length], [{ 1: 2, w: 1, 2: 1, 3: 1 }, HELP.asksPerDay], 'the team sees what they asked BaseLattice');
  assert.equal((await a(`/api/admin/students/${id}/quiz/${V1}/2`, { marks: 6 })).status, 400, '0 to 5');
  assert.equal((await a(`/api/admin/students/${id}/quiz/${V1}/1`, { marks: 4 })).status, 400, 'a skipped one was never marked');
  const marked = (await a(`/api/admin/students/${id}/quiz/${V1}/2`, { marks: 3, note: 'Clear enough' })).body;
  assert.deepEqual([marked.quizzes[0].attempts[1].total, marked.quizzes[0].attempts[1].written.by, marked.student.tests_passed], [8, 'team', 2]);
  const row = (await a('/api/admin/students')).body.students.find(x => x.id === id);
  assert.deepEqual([row.course, row.tests_passed, row.videos_total], [true, 2, PM.length]);

  // A message to everyone is for the interns; one sent to the learner reaches them.
  const all = (await a('/api/admin/student-notices', { title: 'Standup moves to 11', hours: '1h' })).body.notice;
  const one = (await a('/api/admin/student-notices', { title: 'Well done, Anil', to: id, hours: '1h' })).body.notice;
  const notes = (await s('/api/student/pulse')).body.notices.map(n => n.id);
  assert.ok(!notes.includes(all.id) && notes.includes(one.id));

  // The last test passed: the course certificate, once, with a number anyone can check.
  for (const v of ['pm-02-clicks-conversion', 'pm-02a-cross-upsell', 'pm-02b-sells-together', 'pm-02c-shopify-meta-ga4', 'pm-04-business-terms', 'pm-05-wasted-spend', 'pm-06-toy-frameworks', 'pm-07-competitors', 'pm-08-weekly-report', 'pm-09-discovery'])
    await store.studentsKV.put({ pk: `ST#${id}`, sk: `QUIZ#${v}`, video: v, rev: 9, best: 8, passed_at: new Date().toISOString(), attempts: [{ n: 1, at: '2026-12-01T10:00:00.000Z', answers: [0, 0, 0, 0, 0], mcq_marks: 4, written: { text: long, status: 'marked', marks: 4, by: 'rodo' }, total: 8, passed: true, passed_at: new Date().toISOString() }] });
  const before = (await s('/api/student/me')).body.course;
  assert.deepEqual([before.passed, before.done], [PM.length - 1, false], 'one test still to pass: no certificate yet');
  const last = PM.at(-1);
  assert.equal(last.id, 'pm-10-request-to-report');
  await watched(id, last.id, last.seconds);
  r = (await s(`/api/student/videos/${last.id}/quiz`, { answers: QUIZZES[last.id].mcq.map(m => m.answer), text: long })).body;
  assert.deepEqual([r.course.passed, r.course.done, r.course.documents.map(d => d.kind)], [PM.length, true, ['course']]);
  const cert = (await client(MAC, '198.51.100.202')(`/api/student/doc/${encodeURIComponent(new URL(r.course.documents[0].link).searchParams.get('doc'))}`)).body.document;
  assert.deepEqual([cert.kind, cert.name, cert.course.videos, cert.course.average], ['course', 'Anil Kumar', PM.length, 8.2]);
  assert.match(cert.course.certificate_no, /^BL-CRS-\d{4}-[A-Z0-9]{6}$/);
  assert.ok(!JSON.stringify(cert).includes('@'), 'never the email');
  const ok = (await client(MAC, '198.51.100.203')(`/api/student/verify/${cert.course.certificate_no}`)).body.certificate;
  assert.deepEqual([ok.valid, ok.kind, ok.name, ok.videos], [true, 'course', 'Anil Kumar', PM.length]);
  const { completeCourse } = await import('../server/students-docs.js');
  assert.equal(await completeCourse(null, await st.getStudent(id), { scores: [9] }), null, 'issued once');
  assert.equal((await st.getStudent(id)).course_completion.delivery.sent, false, 'email off in tests');
  assert.deepEqual((await s('/api/student/me')).body.documents.map(d => d.kind), ['course']);
});

test('students: the free course starts with a chat with BaseLattice; the team reads it and BaseLattice\'s summary', async () => {
  const a = client(MAC, '198.51.100.220');
  await adminLogin(a);
  const st = await import('../server/students.js'), iv = await import('../server/students-interview.js');
  const inv = (await a('/api/admin/students/invite', { email: 'chandra@example.com', name: 'chandra', track: 'marketing' })).body;
  assert.equal(inv.student.interview_first, true, 'a new learner starts with the chat');
  const id = inv.student.id, token = new URL(inv.link).searchParams.get('invite');
  const s = client(IPHONE, '198.51.100.221');
  const look = (await s(`/api/student/invite?token=${token}`)).body;
  assert.equal(look.course.chat_first, true);
  assert.match(look.course.notes[0], /^First, a short chat with BaseLattice/);
  assert.equal((await s('/api/student/setup', { token, name: 'Chandra Das', password: 'a-long-password' })).status, 200);
  let me = (await s('/api/student/me')).body;
  assert.deepEqual([me.interview.required, me.interview.status, me.interview.answers, me.interview.can_finish], [true, 'open', 0, false]);
  const hi = me.interview.messages[0].content;
  assert.match(hi, /^Hi Chandra! I’m BaseLattice/);
  assert.match(hi, /Meshal and the BaseLattice team read this chat and a short summary/, 'told who reads it');
  assert.match(hi, /don’t write passwords, customer details or your company’s real figures/);
  assert.ok(me.videos.every(v => v.locked), 'video 1 waits for the chat');
  assert.equal((await s('/api/student/videos/pm-01-reach-frequency', { seconds: 10 })).status, 400);
  assert.equal((await s('/api/student/interview', { message: '   ' })).status, 400);
  assert.equal((await s('/api/student/interview/finish', {})).status, 400, 'a few answers first');

  // Each answer gets Rodo's reply (mock AI: the next set question).
  const said = ['I run the Meta and Google ads for an online toy shop.', 'Meta Ads Manager and the store admin; no GA4 access yet.', 'Weekly sales, and which ads work.',
    'Last week my manager asked why sales fell. I sent screenshots and he was not happy.', 'He said my reports are hard to follow.'];
  let r;
  for (const m of said) r = (await s('/api/student/interview', { message: m })).body.interview;
  assert.deepEqual([r.answers, r.status, r.can_finish], [5, 'open', true]);
  assert.match(r.messages.at(-1).content, /Which of these feels hardest for you/);
  // "That's all for now": done; video 1 opens; the portal asks Rodo for the summary.
  r = (await s('/api/student/interview/finish', {})).body.interview;
  assert.deepEqual([r.status, !!r.done_at], ['done', true]);
  assert.match(r.messages.at(-1).content, /Your first video is open now/);
  assert.equal((await s('/api/student/interview', { message: 'One more thing' })).status, 409);
  me = (await s('/api/student/me')).body;
  assert.deepEqual([me.videos[0].locked, me.videos[1].locked, me.interview.status], [false, true, 'done']);
  assert.equal((await s('/api/student/videos/pm-01-reach-frequency', { seconds: 10 })).status, 200);
  assert.equal((await s('/api/student/interview/summary', {})).status, 200);

  // The team reads every message and Rodo's summary, and can ask for the summary again.
  const detail = (await a(`/api/admin/students/${id}`)).body, I = detail.interview;
  assert.deepEqual([I.status, I.answers, I.messages[1].content, I.summary_status], ['done', 5, said[0], 'ready']);
  assert.ok(I.summary.headline && I.summary.focus.length && I.summary.focus.every(f => f.videos.every(v => v >= 1 && v <= 10)));
  assert.equal(detail.student.interview_done_at, r.done_at);
  assert.equal((await a(`/api/admin/students/${id}/interview/summary`, {})).body.interview.summary_status, 'ready');
  const card = (await a('/api/admin/feed')).body.cards.find(c => c.id === `student-chat-${id}`);
  assert.match(card.title, /First chat with BaseLattice done: Chandra Das/, 'the team hears about it');

  // Rodo closes the chat once every topic is covered; older learners keep their videos as they were.
  const inv2 = (await a('/api/admin/students/invite', { email: 'devi@example.com', name: 'Devi', track: 'marketing' })).body;
  const s2 = client(MAC, '198.51.100.222'), t2 = new URL(inv2.link).searchParams.get('invite');
  assert.equal((await s2('/api/student/setup', { token: t2, name: 'Devi', password: 'a-long-password' })).status, 200);
  for (let i = 0; i < 9; i++) r = (await s2('/api/student/interview', { message: `Answer ${i + 1}: about my work.` })).body.interview;
  assert.deepEqual([r.status, r.answers], ['done', 9]);
  await st.updateStudent(inv2.student.id, {}, ['interview_first', 'interview_done_at']);
  me = (await s2('/api/student/me')).body;
  assert.deepEqual([me.interview.required, me.videos[0].locked], [false, false]);
  await assert.rejects(iv.openInterview({ id: 'x', track: 'qa' }), /Not found/, 'interns have no first chat');
});

test('students: the free course\'s videos 2A, 2B and 2C: 2A opens once video 2 is watched, then one by one; video 3 needs the tests of video 2 and 2C', async () => {
  const a = client(MAC, '198.51.100.230');
  await adminLogin(a);
  const st = await import('../server/students.js'), store = await import('../server/store.js');
  const PM = (await import('../server/students-videos.js')).COURSES.marketing;
  const V2 = 'pm-02-clicks-conversion', A = 'pm-02a-cross-upsell', B = 'pm-02b-sells-together', C = 'pm-02c-shopify-meta-ga4', V3 = 'pm-03-aov-economics';
  assert.deepEqual(PM.map(v => v.n), ['1', '2', '2A', '2B', '2C', '3', '4', '5', '6', '7', '8', '9', '10'], 'each with its label');
  assert.deepEqual(PM.filter(v => v.first).map(v => v.id), [A, B, C], 'the new ones come first on the course page');
  assert.deepEqual(PM.map(v => v.title.split('.')[0]), PM.map(v => v.n), 'the titles start with the label');
  const watched = (id, video) => store.studentsKV.put({ pk: `ST#${id}`, sk: `VIDEO#${video}`, video, seconds: 300, furthest: 300, watched: 300, done_at: new Date().toISOString() });
  const passTest = (id, video) => store.studentsKV.put({ pk: `ST#${id}`, sk: `QUIZ#${video}`, video, rev: 9, best: 9, passed_at: new Date().toISOString(), attempts: [{ n: 1, at: new Date().toISOString(), answers: [0, 0, 0, 0, 0], mcq_marks: 5, written: { text: 'x', status: 'marked', marks: 4, by: 'rodo' }, total: 9, passed: true, passed_at: new Date().toISOString() }] });
  const inv = (await a('/api/admin/students/invite', { email: 'gates-2abc@example.com', name: 'Dev', track: 'marketing' })).body;
  const id = inv.student.id, token = new URL(inv.link).searchParams.get('invite'), s = client(IPHONE, '198.51.100.231');
  assert.equal((await s('/api/student/setup', { token, name: 'Dev Raj', password: 'a-long-password' })).status, 200);
  await st.updateStudent(id, { interview_done_at: new Date().toISOString() });
  const locks = async () => Object.fromEntries((await s('/api/student/me')).body.videos.map(v => [v.id, v.locked]));
  const play = video => s(`/api/student/videos/${video}`, { seconds: 10 });

  // Test 1 passed: video 2 opens; 2A waits until video 2 is watched, not for test 2.
  await watched(id, 'pm-01-reach-frequency'); await passTest(id, 'pm-01-reach-frequency');
  let L = await locks();
  assert.deepEqual([L[V2], L[A], L[B], L[C], L[V3]], [false, true, true, true, true]);
  let r = await play(A);
  assert.deepEqual([r.status, r.body.error], [400, 'First watch video 2.']);
  await watched(id, V2);
  L = await locks();
  assert.deepEqual([L[A], L[B], L[C], L[V3]], [false, true, true, true], 'video 2 watched: 2A opens, test 2 not passed yet');
  assert.equal((await play(A)).status, 200);
  assert.deepEqual([(await play(B)).body.error, (await play(V3)).body.error], ['First pass the test on video 2A.', 'First pass the tests on videos 2 and 2C.']);
  // Each test opens the next; 2C passed, video 3 still waits for test 2.
  await passTest(id, A);
  assert.deepEqual(Object.values(await locks()).slice(2, 6), [false, false, true, true]);
  await passTest(id, B); await passTest(id, C);
  L = await locks();
  assert.deepEqual([L[C], L[V3]], [false, true]);
  assert.equal((await play(V3)).body.error, 'First pass the test on video 2.');
  await passTest(id, V2);
  assert.equal((await locks())[V3], false, 'tests 2 and 2C passed: video 3 opens');
  assert.equal((await play(V3)).status, 200);
  // The assignments say the video's label, not its place in the list.
  const me = (await s('/api/student/me')).body;
  assert.deepEqual(me.work.map(w => w.after.n), ['4', '8', '9', '10', '10']);
  assert.match(me.course.notes.join(' '), /Videos 2A, 2B and 2C are about cross-selling/);
});

test('students: the free course\'s assignments: real work, open after the test, marked by BaseLattice out of 10', async () => {
  const a = client(MAC, '198.51.100.210');
  await adminLogin(a);
  const store = await import('../server/store.js'), mail = await import('../server/mail.js');
  const { ASSIGNMENTS } = await import('../server/students-assignment-data.js');
  const { assignmentsFor } = await import('../server/students-assignments.js');
  const AS = ASSIGNMENTS.marketing, passTest = (id, video) => store.studentsKV.put({ pk: `ST#${id}`, sk: `QUIZ#${video}`, video, rev: 9, best: 9, passed_at: new Date().toISOString(), attempts: [{ n: 1, at: new Date().toISOString(), answers: [0, 0, 0, 0, 0], mcq_marks: 5, written: { text: 'x', status: 'marked', marks: 4, by: 'rodo' }, total: 9, passed: true, passed_at: new Date().toISOString() }] });
  assert.equal(AS.length, 5);
  assert.ok(AS.every(x => x.criteria.length === 5 && x.hand_in.length && x.model && x.min_words >= 60), 'each with 5 parts, what to hand in and a model answer');
  assert.deepEqual(assignmentsFor({ track: 'marketing' }), [], 'interns have none');
  const videos = (await import('../server/students-videos.js')).COURSES.marketing.map(v => v.id);
  assert.ok(AS.every(x => videos.includes(x.after)), 'each opens after a course video');

  // The invite email: the link to the students portal, the username, a password, and all the best.
  const e = mail.renderStudentCourseInvite({ name: 'bina', email: 'bina@example.com', link: 'https://s/?invite=t', expiresAt: Date.now() + 864e5, course: 'Paid marketing · performance marketing for e-commerce', videos: 10, assignments: 5, chatFirst: true });
  assert.match(e.text, /your own link to the BaseLattice students portal/);
  assert.match(e.text, /Your username is your email address: bina@example\.com/);
  assert.match(e.text, /choose a password/);
  assert.match(e.text, /There are also 5 assignments: real work for your job, such as making a report/);
  assert.match(e.text, /All the best, Bina!/);
  assert.match(e.html, /Open the students portal/);
  assert.match(e.text, /Have a short chat with BaseLattice about your work/, 'the first chat, then video 1');

  const inv = (await a('/api/admin/students/invite', { email: 'bina@example.com', name: 'Bina', track: 'marketing' })).body;
  const id = inv.student.id, token = new URL(inv.link).searchParams.get('invite');
  const s = client(MAC, '198.51.100.211');
  assert.equal((await s('/api/student/setup', { token, name: 'Bina Joseph', password: 'a-long-password' })).status, 200);
  let me = (await s('/api/student/me')).body;
  assert.deepEqual([me.work.length, me.course.assignments, me.course.assignments_done, me.course.work.pass], [5, 5, 0, 8]);
  assert.ok(me.work.every(w => w.locked), 'all wait for their video\'s test');
  assert.ok(me.course.notes.some(n => /5 assignments/.test(n)), 'how the course works says so');

  // The brief and the practice numbers come without the criteria or the model answer.
  const A1 = AS[0], open = (await s(`/api/student/work/${A1.id}`)).body.work;
  assert.deepEqual([open.locked, open.title, open.data.rows.length, open.min_words], [true, A1.title, A1.data.rows.length, A1.min_words]);
  const json = JSON.stringify(open);
  assert.ok(!json.includes(A1.criteria[0]) && !json.includes(A1.model.slice(0, 40)) && !('criteria' in open), 'the criteria and the model answer stay on the server');
  assert.equal((await s('/api/student/work/pm-a9-none')).status, 404);
  const words = n => Array.from({ length: n }, (_, i) => (i % 10 ? 'reach' : 'CTR')).join(' ');
  assert.equal((await s(`/api/student/work/${A1.id}`, { text: words(120) })).status, 400, 'opens after the test on its video');

  // The test passed: it opens. Too short is refused; a short version gets 4 of 10, with notes and feedback.
  await passTest(id, A1.after);
  me = (await s('/api/student/me')).body;
  assert.deepEqual(me.work.map(w => w.locked), [false, true, true, true, true]);
  assert.equal((await s(`/api/student/work/${A1.id}`, { text: words(20) })).status, 400, 'at least the minimum words');
  let r = (await s(`/api/student/work/${A1.id}`, { text: words(70) })).body, at = r.work.attempts.at(-1);
  assert.deepEqual([at.marks, at.done, at.status, r.work.tries_left, r.work.done_at], [4, false, 'marked', 2, null]);
  assert.ok(at.notes.length === 5 && at.notes.every(x => x.of === 2 && typeof x.note === 'string') && at.feedback && at.feedback_ml);
  // A fuller version: 8 of 10, done; sending it again is refused.
  r = (await s(`/api/student/work/${A1.id}`, { text: words(130) })).body; at = r.work.attempts.at(-1);
  assert.deepEqual([at.marks, at.done, !!r.work.done_at, r.work.best, r.list[0].done_at != null], [8, true, true, 8, true]);
  assert.equal((await s(`/api/student/work/${A1.id}`, { text: words(130) })).status, 409, 'done once is enough');

  // Three versions a day.
  const A2 = AS[1];
  await passTest(id, A2.after);
  for (let i = 0; i < 3; i++) assert.equal((await s(`/api/student/work/${A2.id}`, { text: words(130) })).status, 200);
  assert.equal((await s(`/api/student/work/${A2.id}`, { text: words(200) })).status, 429);

  // Rodo could not mark it: it waits; "Mark it again" marks it without a new try.
  const A4 = AS[3];
  await passTest(id, A4.after);
  await store.studentsKV.put({ pk: `ST#${id}`, sk: `WORK#${A4.id}`, assignment: A4.id, rev: 1, best: null, attempts: [{ n: 1, at: new Date().toISOString(), text: words(160), status: 'pending', marks: null }] });
  assert.equal((await s(`/api/student/work/${A4.id}`, { text: words(160) })).status, 409, 'the waiting one first');
  r = (await s(`/api/student/work/${A4.id}/mark`, {})).body;
  assert.deepEqual([r.work.attempts[0].status, r.work.attempts[0].marks, r.work.tries_left], ['marked', 8, 2]);
  assert.equal((await s(`/api/student/work/${A4.id}/mark`, {})).status, 409, 'nothing waits now');

  // The team sees every version and the key, and can mark one (0 to 10).
  const detail = (await a(`/api/admin/students/${id}`)).body;
  assert.equal(detail.assignments.length, 5);
  assert.equal(detail.assignments[0].attempts.length, 2);
  assert.ok(detail.assignment_key[A1.id].criteria.length === 5 && detail.assignment_key[A1.id].model);
  assert.equal((await a(`/api/admin/students/${id}/work/${A2.id}/1`, { marks: 11 })).status, 400, '0 to 10');
  assert.equal((await a(`/api/admin/students/${id}/work/${A2.id}/9`, { marks: 8 })).status, 404);
  const marked = (await a(`/api/admin/students/${id}/work/${A2.id}/3`, { marks: 9, note: 'Clear and complete' })).body;
  const v3 = marked.assignments[1].attempts[2];
  assert.deepEqual([v3.marks, v3.by, v3.team_note, !!marked.assignments[1].done_at, marked.student.assignments_done], [9, 'team', 'Clear and complete', true, 3]);
  const row = (await a('/api/admin/students')).body.students.find(x => x.id === id);
  assert.deepEqual([row.assignments_done, row.assignments_total], [3, 5]);
  assert.equal((await s(`/api/student/work/${A2.id}`)).body.work.attempts[2].team_note, 'Clear and complete', 'the learner sees the team\'s mark and note');
  // The assignments are practice: the certificate needs the tests only.
  assert.equal((await s('/api/student/me')).body.course.done, false);
});
