/* A private course that is only watched (25 Dec 2026, Under the hood): one email, every video open
   from the start, no tests, chat with Rodo, Today at work or certificate, and private videos that
   play from links that work for one hour. Mock AI, in-memory store, email off. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adminLogin } from './admin-login.js';

Object.assign(process.env, {
  AI_MODE: 'mock', TABLE_NAME: '', WORKER_FUNCTION: '', MAIL_FROM: '', MAIL_ADMIN_TO: '', ANTHROPIC_ADMIN_KEY: '', STUDENTS_URL: '',
  ADMIN_PASSWORD: 'students-watch-test-admin-password', SESSION_SECRET: 'w'.repeat(40), PUBLIC_URL: 'http://localhost', GTM_ID: '', META_PIXEL_ID: '',
  PRIVATE_MEDIA_BUCKET: '', AWS_ACCESS_KEY_ID: '', AWS_SECRET_ACCESS_KEY: '', AWS_SESSION_TOKEN: '',
});
const { app } = await import('../server/app.js');
const server = app.listen(0, '127.0.0.1');
await new Promise(resolve => server.once('listening', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
test.after(() => server.close());

const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
function client(ip) {
  const jar = {};
  return async (path, body) => {
    const r = await fetch(base + path, { method: body === undefined ? 'GET' : 'POST', headers: { 'Content-Type': 'application/json', 'User-Agent': IPHONE, 'CloudFront-Viewer-Address': `${ip}:1`, Cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ') }, body: body === undefined ? undefined : JSON.stringify(body) });
    for (const c of r.headers.getSetCookie()) { const f = c.split(';')[0]; const i = f.indexOf('='); jar[f.slice(0, i)] = f.slice(i + 1); }
    return { status: r.status, body: await r.json().catch(() => null) };
  };
}

test('students: Under the hood is a private course to watch: every video open, no tests, one-hour links', async () => {
  const { TRACKS } = await import('../server/students-plan.js');
  const { COURSES, COURSE_SRC } = await import('../server/students-videos.js');
  const { QUIZZES } = await import('../server/students-quiz-data.js');
  const { hasWorkday } = await import('../server/students-workday.js');
  const { hasInterview } = await import('../server/students-interview.js');
  const { renderStudentCourseInvite } = await import('../server/mail.js');
  const H = COURSES.hood;
  assert.deepEqual([TRACKS.hood.course, TRACKS.hood.watch], [true, true]);
  assert.ok(H.length >= 5, 'every part made so far');
  assert.ok(H.every(v => v.private && v.captions === 'burned' && v.chapters.length > 10 && v.seconds > 600 && !QUIZZES[v.id]), 'private, captions in the picture, chapters, no test');
  assert.ok(COURSE_SRC.hood, 'the upload script knows where the files are');
  assert.deepEqual([hasWorkday({ mode: 'course', track: 'hood' }), hasInterview({ mode: 'course', track: 'hood' })], [false, false], 'no Today at work, reminders or chat with BaseLattice');
  assert.deepEqual([hasWorkday({ mode: 'course', track: 'marketing' }), hasInterview({ mode: 'course', track: 'marketing' })], [true, true], 'the free course keeps them');
  const mail = renderStudentCourseInvite({ name: 'Lee Learner', email: 'lee@example.com', link: 'https://x/?invite=t', course: TRACKS.hood.name, videos: H.length, watch: true });
  assert.match(mail.subject, /^Lee, your course is ready: Under the hood$/);
  assert.match(mail.text, new RegExp(`It is ${H.length} videos\\. Watch them in any order.*There are no tests\\.`));
  assert.doesNotMatch(mail.text, /Malayalam|test:|free course|nothing to pay/, 'none of the free course\'s words');

  // The admin invites with the email and the area: the email goes at once, and there is no chat first.
  const a = client('198.51.100.230');
  await adminLogin(a);
  const inv = (await a('/api/admin/students/invite', { email: 'Lee@Example.com', name: 'Lee', track: 'hood' })).body;
  assert.deepEqual([inv.student.mode, inv.student.track, inv.student.interview_first], ['course', 'hood', false]);
  const id = inv.student.id, token = new URL(inv.link).searchParams.get('invite');

  const s = client('198.51.100.231');
  const look = (await s(`/api/student/invite?token=${token}`)).body;
  assert.deepEqual([look.course.videos, look.course.chat_first, look.course.notes], [H.length, false, TRACKS.hood.notes]);
  assert.equal((await s('/api/student/setup', { token, name: 'Lee Learner', password: 'a-long-password' })).status, 200);

  // On a laptop there is no private bucket: the videos are listed, with no links.
  let me = (await s('/api/student/me')).body;
  assert.deepEqual([me.mode, me.course.watch, me.course.watched, me.course.notes], ['course', true, 0, TRACKS.hood.notes]);
  assert.deepEqual(me.videos.map(v => v.id), H.map(v => v.id));
  assert.ok(me.videos.every(v => v.locked === false && v.quiz === null && v.src === null), 'every video open, no test, no link here');
  assert.deepEqual([me.interview, me.workday, me.work.length, me.readings.length, me.documents.length], [null, null, 0, 0, 0], 'only the videos');

  // With the bucket (the live students app): each video and its poster come with a one-hour link.
  Object.assign(process.env, { PRIVATE_MEDIA_BUCKET: 'private-media-test', AWS_ACCESS_KEY_ID: 'AKIDEXAMPLE', AWS_SECRET_ACCESS_KEY: 'secret-example', AWS_SESSION_TOKEN: 'token-example', AWS_REGION: 'us-east-1' });
  me = (await s('/api/student/me')).body;
  for (const v of me.videos) {
    assert.match(v.src, new RegExp(`^https://private-media-test\\.s3\\.us-east-1\\.amazonaws\\.com/hood/${v.id}/${v.id}\\.mp4\\?X-Amz-Algorithm=AWS4-HMAC-SHA256&`));
    assert.match(v.src, /X-Amz-Expires=3600&.*X-Amz-Security-Token=token-example&X-Amz-SignedHeaders=host&X-Amz-Signature=[0-9a-f]{64}$/);
    assert.match(v.poster, new RegExp(`/hood/${v.id}/thumbnail\\.jpg\\?`));
    assert.ok(Date.parse(v.links_until) > Date.now() + 3500e3, 'the links work for an hour');
  }

  // Any video, in any order: watching the last one first is fine, and it counts when watched to the end.
  const last = H.at(-1);
  let r = await s(`/api/student/videos/${last.id}`, { seconds: 30, furthest: 30, watched: 10 });
  assert.equal(r.status, 200, 'no lock');
  r = await s(`/api/student/videos/${last.id}`, { seconds: last.seconds, furthest: last.seconds, watched: 10 });
  assert.equal(r.body.progress.done_at, undefined, 'skipping to the end is not watching it');
  // No tests, no chat with Rodo, no Today at work, and none of the internship.
  assert.notEqual((await s(`/api/student/videos/${last.id}/quiz`)).status, 200);
  assert.equal((await s('/api/student/interview')).status, 404);
  assert.equal((await s('/api/student/workday')).status, 404);
  assert.equal((await s(`/api/student/videos/${last.id}/check`, { message: 'x' })).status, 403);
  assert.equal((await s('/api/student/clock', { action: 'in' })).status, 403);

  // The admin's lists and the learner's page in the admin work for this course too.
  const list = (await a('/api/admin/students')).body;
  const row = list.students.find(x => x.id === id);
  assert.deepEqual([row.track_label, row.course, row.videos_total], ['Under the hood', true, H.length]);
  assert.equal(list.tracks.hood.course, true);
  assert.equal((await a(`/api/admin/students/${id}`)).status, 200);
  assert.equal((await a('/api/admin/students-live')).status, 200, 'who is online works with this course too');
  Object.assign(process.env, { PRIVATE_MEDIA_BUCKET: '', AWS_ACCESS_KEY_ID: '', AWS_SECRET_ACCESS_KEY: '', AWS_SESSION_TOKEN: '' });
});

test('students: a private link is signed for one file and one hour, and any change breaks it', async () => {
  const { privateLink, privateKeys } = await import('../server/students-media.js');
  const env = { PRIVATE_MEDIA_BUCKET: 'b-test', AWS_ACCESS_KEY_ID: 'AKIDEXAMPLE', AWS_SECRET_ACCESS_KEY: 'secret-example', AWS_REGION: 'us-east-1' };
  const now = new Date('2026-12-25T10:00:00Z');
  assert.equal(privateLink('hood/x/x.mp4', { env: { ...env, PRIVATE_MEDIA_BUCKET: '' }, now }), null, 'no bucket, no link');
  const u = new URL(privateLink('hood/x/x.mp4', { env, now }));
  assert.equal(u.host, 'b-test.s3.us-east-1.amazonaws.com');
  assert.equal(u.pathname, '/hood/x/x.mp4');
  assert.deepEqual([u.searchParams.get('X-Amz-Date'), u.searchParams.get('X-Amz-Expires'), u.searchParams.get('X-Amz-Credential')], ['20261225T100000Z', '3600', 'AKIDEXAMPLE/20261225/us-east-1/s3/aws4_request']);
  const sig = u.searchParams.get('X-Amz-Signature');
  assert.equal(new URL(privateLink('hood/x/x.mp4', { env, now })).searchParams.get('X-Amz-Signature'), sig, 'the same request signs the same');
  assert.notEqual(new URL(privateLink('hood/y/y.mp4', { env, now })).searchParams.get('X-Amz-Signature'), sig, 'another file, another signature');
  assert.notEqual(new URL(privateLink('hood/x/x.mp4', { env, now, seconds: 7200 })).searchParams.get('X-Amz-Signature'), sig, 'a longer life, another signature');
  assert.notEqual(new URL(privateLink('hood/x/x.mp4', { env: { ...env, AWS_SECRET_ACCESS_KEY: 'other' }, now })).searchParams.get('X-Amz-Signature'), sig, 'another key, another signature');
  assert.deepEqual(privateKeys('hood', { id: 'hood-01-whole-system' }), { video: 'hood/hood-01-whole-system/hood-01-whole-system.mp4', poster: 'hood/hood-01-whole-system/thumbnail.jpg' });
});
