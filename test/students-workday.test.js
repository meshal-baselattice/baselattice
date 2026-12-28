/* Today at work (25 Dec 2026): each day a free-course learner tells Rodo the tasks they got at work and
   Rodo helps with each one; the team reads every day's chat and Rodo's summary. Also the learner's own
   time zone, the 30 days and the evening reminder. Mock AI, in-memory store, email off. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adminLogin } from './admin-login.js';

Object.assign(process.env, {
  AI_MODE: 'mock', TABLE_NAME: '', WORKER_FUNCTION: '', MAIL_FROM: '', MAIL_ADMIN_TO: '', ANTHROPIC_ADMIN_KEY: '', STUDENTS_URL: '',
  ADMIN_PASSWORD: 'students-test-admin-password', SESSION_SECRET: 's'.repeat(40), PUBLIC_URL: 'http://localhost', GTM_ID: '', META_PIXEL_ID: '',
});
const { app } = await import('../server/app.js');
const st = await import('../server/students.js');
const wd = await import('../server/students-workday.js');
const coach = await import('../server/students-coach.js');
const store = await import('../server/store.js');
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
async function learner(a, email, name, ip) {
  const inv = (await a('/api/admin/students/invite', { email, name, track: 'marketing' })).body;
  const token = new URL(inv.link).searchParams.get('invite'), s = client(IPHONE, ip);
  assert.equal((await s('/api/student/setup', { token, name, password: 'a-long-password' })).status, 200);
  return { s, id: inv.student.id };
}
const kv = store.studentsKV;
const dayBefore = d => new Date(Date.parse(`${d}T12:00:00Z`) - 864e5).toISOString().slice(0, 10);

test('Today at work: the time zone, the daily chat with BaseLattice, done for today, and the team\'s view', async () => {
  const a = client(MAC, '198.51.100.230');
  await adminLogin(a);
  const { s, id } = await learner(a, 'rafi@example.com', 'Rafi K', '198.51.100.231');

  // It opens once the first chat with Rodo is done.
  let me = (await s('/api/student/me')).body;
  assert.equal(me.workday.open, false, 'the first chat comes first');
  assert.equal((await s('/api/student/workday', { message: 'Hi' })).status, 400);
  await st.updateStudent(id, { interview_done_at: new Date().toISOString() });
  me = (await s('/api/student/me')).body;
  assert.deepEqual([me.workday.open, me.workday.day, me.workday.of, me.workday.answers, me.workday.zone_set, me.workday.zone], [true, 1, 30, 0, false, 'India']);

  // The browser sends its time zone once; the course page follows it too.
  assert.equal((await s('/api/student/workday/settings', { time_zone: 'Asia/Nowhere' })).status, 400);
  assert.equal((await s('/api/student/workday/settings', { remind_at: '03:00' })).status, 400);
  assert.equal((await s('/api/student/workday/settings', {})).status, 400);
  const set = (await s('/api/student/workday/settings', { time_zone: 'Asia/Qatar' })).body.settings;
  assert.deepEqual([set.zone, set.zone_set, set.remind, set.remind_at], ['Qatar', true, true, '19:00']);
  me = (await s('/api/student/me')).body;
  assert.deepEqual([me.time_zone, me.zone, me.workday.zone_set], ['Asia/Qatar', 'Qatar time', true]);

  // The page: today's chat starts with Rodo's opener (who reads it, on the first day).
  let W = (await s('/api/student/workday')).body;
  const hi = W.workday.messages[0].content;
  assert.match(hi, /^Hi Rafi! Day 1 of 30\./);
  assert.match(hi, /Meshal and the BaseLattice team read these chats and a short summary I write, to make the next training videos/);
  assert.match(hi, /don’t write passwords, customer details or your company’s real figures/);
  assert.match(hi, W.working_day ? /What tasks did you get today\? For each one, tell me who asked, what they asked for and by when\./ : /It’s your weekend, so rest well\./);
  assert.deepEqual([W.workday.answers, W.workday.can_finish, W.workday.today, W.days.length, W.summarize.length], [0, false, true, 0, 0]);
  assert.equal((await s('/api/student/workday/finish', {})).status, 400, 'something to finish first');
  assert.equal((await s('/api/student/workday', { message: '   ' })).status, 400);

  // Each message gets Rodo's reply (mock AI: a set reply).
  const said = 'Sara asked me for the cross-sell update for Puzzles by Thursday.';
  let T = (await s('/api/student/workday', { message: said })).body.workday;
  assert.deepEqual([T.answers, T.status, T.can_finish, T.today, T.messages.length], [1, 'open', true, true, 3]);
  assert.match(T.messages.at(-1).content, /who asked, what they want to decide with it, and by when/);
  me = (await s('/api/student/me')).body;
  assert.equal(me.workday.answers, 1);
  assert.equal((await s('/api/student/workday/summary', { date: T.date })).status, 409, 'today is not done yet');

  // Done for today: Rodo's closing words, then the portal asks for the team's summary.
  T = (await s('/api/student/workday/finish', {})).body.workday;
  assert.deepEqual([T.status, !!T.done_at, T.can_finish], ['done', true, false]);
  assert.match(T.messages.at(-1).content, /^Thank you, Rafi\. Good work today\. (Tomorrow|On \w+day), tell me how your day went\./);
  assert.equal((await s('/api/student/workday/summary', { date: T.date })).status, 200);
  assert.equal((await s('/api/student/workday/summary', { date: 'nope' })).status, 404);

  // The team reads the day: every message, the summary, the 30 days and the reminder.
  let A = (await a(`/api/admin/students/${id}`)).body.workdays;
  assert.deepEqual([A.day, A.of, A.zone, A.zone_set, A.remind, A.remind_at, A.days.length], [1, 30, 'Qatar', true, true, '19:00', 1]);
  assert.deepEqual([A.days[0].status, A.days[0].answers, A.days[0].summary_status, A.days[0].messages[1].content], ['done', 1, 'ready', said]);
  assert.ok(A.days[0].summary.headline);

  // Writing again the same day opens it again; the summary is written again (here by the team).
  T = (await s('/api/student/workday', { message: 'One more: Omar wants the weekly report on Sunday.' })).body.workday;
  assert.deepEqual([T.status, T.done_at, T.answers, T.can_finish], ['open', null, 2, true]);
  A = (await a(`/api/admin/students/${id}`)).body.workdays;
  assert.equal(A.days[0].summary_stale, true, 'the summary is from before the last messages');
  A = (await a(`/api/admin/students/${id}/workday/${T.date}/summary`, {})).body.workdays;
  assert.deepEqual([A.days[0].summary_status, A.days[0].summary_stale], ['ready', false]);
  assert.equal((await a(`/api/admin/students/${id}/workday/2000-01-01/summary`, {})).status, 409, 'nothing that day');

  // The admin's feed, list and live view hear about it.
  const card = (await a('/api/admin/feed')).body.cards.find(c => c.id === `student-day-${id}-${T.date}`);
  assert.match(card.title, /^Today at work, day 1: Rafi K/);
  const row = (await a('/api/admin/students')).body.students.find(x => x.id === id);
  assert.deepEqual([row.workday_last.day, row.workday_last.answers], [1, 2]);

  // The page shows the reminder setting; the learner turns it off and on again.
  let R = (await s('/api/student/workday/settings', { remind: false })).body.settings;
  assert.equal(R.remind, false);
  R = (await s('/api/student/workday/settings', { remind: true, remind_at: '21:00' })).body.settings;
  assert.deepEqual([R.remind, R.remind_at], [true, '21:00']);

  // Interns have no Today at work.
  await assert.rejects(wd.openWorkday({ id: 'x', track: 'qa' }), /Not found/);
});

test('Today at work: the tasks stay in the plan across the days; earlier days are read again and summed up', async () => {
  const a = client(MAC, '198.51.100.232');
  await adminLogin(a);
  const { s, id } = await learner(a, 'noor@example.com', 'Noor', '198.51.100.233');
  await st.updateStudent(id, { interview_done_at: new Date().toISOString(), time_zone: 'Asia/Qatar' });
  const today = (await s('/api/student/me')).body.workday.date, y = dayBefore(today), at = new Date(Date.parse(`${y}T10:00:00Z`)).toISOString();
  await st.updateStudent(id, { month_from: dayBefore(y) });
  // Yesterday (day 2), left open; the plan Rodo keeps: one task being done, one done.
  await kv.put({ pk: `ST#${id}`, sk: `ATWORK#${y}`, date: y, day: 2, status: 'open', started_at: at, rev: 1,
    messages: [{ role: 'assistant', content: 'Hi Noor! Day 2 of 30.', at }, { role: 'user', content: 'Omar wants the ROAS report.', at }, { role: 'assistant', content: 'Good. Which period?', at }],
    tasks: [{ n: 1, title: 'ROAS report for Omar', from: 'Omar', kind: 'report', due: 'Sunday', status: 'doing' }, { n: 2, title: 'Upload banners', from: '', kind: 'content', due: '', status: 'done' }] });
  await kv.put({ pk: `ST#${id}`, sk: 'PLAN', rev: 1, seq: 2, people: [], about: '', notes: '', tasks: [
    { n: 1, group: 'now', week: '', title: 'ROAS report for Omar', from: 'Omar', kind: 'report', due: 'Sunday', status: 'doing', help: '', by: 'rodo', at, updated_at: at },
    { n: 2, group: 'now', week: '', title: 'Upload banners', from: '', kind: 'content', due: '', status: 'done', help: '', by: 'rodo', at, updated_at: at }] });

  const W = (await s('/api/student/workday')).body, hi = W.workday.messages[0].content;
  assert.match(hi, /^Hi Noor! Day 3 of 30\./, 'the 30 days count from month_from');
  assert.doesNotMatch(hi, /read these chats/, 'the first-day words only on the first day');
  assert.match(hi, /Still open in your plan:\n1\. ROAS report for Omar \(due Sunday\)\nHow are they going\?/);
  assert.doesNotMatch(hi, /Upload banners/, 'a task done stays behind');
  assert.deepEqual([W.plan.made, W.plan.review, W.plan.open], [false, null, 1]);
  assert.deepEqual(W.plan.places.map(p => [p.place, p.label, p.tasks.map(t => t.title)]), [['now', 'Your tasks now', ['ROAS report for Omar']]]);
  assert.deepEqual(W.plan.done.map(t => t.title), ['Upload banners']);
  assert.deepEqual([W.workday.tasks, W.days.length, W.days[0].date, W.days[0].tasks, W.summarize], [[], 1, y, 2, [y]]);

  // An earlier day can be read again, not changed.
  const P = (await s(`/api/student/workday/${y}`)).body.day;
  assert.deepEqual([P.date, P.today, P.can_finish, P.answers, P.tasks.length], [y, false, false, 1, 2]);
  assert.equal((await s('/api/student/workday/2000-01-01')).status, 404);
  assert.equal((await s('/api/student/workday/nope')).status, 404);

  // The portal asks Rodo to sum it up: that also closes it.
  assert.equal((await s('/api/student/workday/summary', { date: y })).status, 200);
  const W2 = (await s('/api/student/workday')).body;
  assert.deepEqual(W2.summarize, []);
  const A = (await a(`/api/admin/students/${id}`)).body.workdays;
  assert.deepEqual([A.days[0].date, A.days[0].status, A.days[0].summary_status, A.days[0].done_at], [y, 'done', 'ready', at]);
  assert.deepEqual([A.days[0].summary.feedback, A.days[0].summary.progress], [[], []]);
  assert.deepEqual([A.plan.made_at, A.plan.tasks.length], [null, 2]);
  // On their weekend Rodo asks for no tasks (Friday 7 June 2030 in Qatar); on a working day he does (Sunday 9 June).
  const fri = (await wd.openWorkday(await st.getStudent(id), Date.parse('2030-06-07T08:00:00Z'))).workday.messages[0].content;
  assert.match(fri, /It’s your weekend, so rest well\. If you like, tell me what you want to plan for the week ahead, or how a task went\./);
  assert.doesNotMatch(fri, /What tasks did you get today/);
  const sun = (await wd.openWorkday(await st.getStudent(id), Date.parse('2030-06-09T08:00:00Z'))).workday.messages[0].content;
  assert.match(sun, /^Hi Noor! Day \d+ of 30\.\n\nWhat tasks did you get today\?/);
  // Today's first message: the plan keeps its task (mock AI: nothing changed).
  const R = (await s('/api/student/workday', { message: 'Still on the ROAS report, the dates are not clear.' })).body;
  assert.deepEqual(R.plan.places[0].tasks.map(t => [t.n, t.title, t.status]), [[1, 'ROAS report for Omar', 'doing']]);
  assert.equal(R.workday.answers, 1);
});

test('Today at work: the team makes a plan, and BaseLattice goes through it with the learner first, step by step', async () => {
  const a = client(MAC, '198.51.100.236');
  await adminLogin(a);
  const { s, id } = await learner(a, 'rami@example.com', 'Rami Q', '198.51.100.237');
  await st.updateStudent(id, { interview_done_at: new Date().toISOString(), time_zone: 'Asia/Qatar' });
  const url = `/api/admin/students/${id}/plan`;
  const body = {
    people: [{ name: 'Omar', role: 'team lead: sets the priorities' }, { name: 'Sara', role: 'team manager' }, { name: '', role: 'nobody' }],
    about: 'Updates the ads reports and writes ad copy.', notes: 'A private note for BaseLattice only.',
    tasks: [
      { place: 'now', title: 'Update the ads report sheet', from: 'Omar', kind: 'report', due: 'every day', status: 'doing' },
      { place: 'next_week', title: 'Ask Omar for 15 minutes', from: '', kind: 'meeting', due: 'Sunday', status: 'new' },
      { place: 'asked', title: 'Weekly cross-sell update', from: 'Sara', kind: 'analysis', due: 'every week', status: 'new' },
      { place: 'now', title: '   ' },
    ],
  };
  // The review needs tasks; a course learner only; the team's form saves the whole plan.
  assert.equal((await a(url, { ...body, tasks: [], review: true })).status, 400);
  let A = (await a(url, body)).body.plan;
  assert.deepEqual(A.tasks.map(t => [t.n, t.place, t.title, t.by]), [[1, 'now', 'Update the ads report sheet', 'team'], [2, 'next_week', 'Ask Omar for 15 minutes', 'team'], [3, 'asked', 'Weekly cross-sell update', 'team']]);
  assert.deepEqual([A.review, !!A.made_at, A.people.length, A.notes], [null, true, 2, 'A private note for BaseLattice only.']);
  // Saved without the review, Rodo coaches from the plan but does not go through it.
  let W = (await s('/api/student/workday')).body;
  assert.deepEqual([W.plan.made, W.plan.review], [true, null]);
  assert.doesNotMatch(W.workday.messages[0].content, /I have a plan for you/);
  // Now the team asks: the next time the learner opens the page, Rodo starts with the plan.
  A = (await a(url, { ...body, tasks: A.tasks, review: true })).body.plan;
  assert.deepEqual([A.review, A.tasks.length], ['pending', 3], 'the numbers stay');
  let me = (await s('/api/student/me')).body;
  assert.deepEqual(me.workday.plan, { made: true, review: 'pending', open: 3 });
  W = (await s('/api/student/workday')).body;
  const hi = W.workday.messages[0].content;
  assert.match(hi, /^Hi Rami! We looked at your situation at work, and I have a plan for you\. To make the plan better, I need your help with a few questions\./);
  assert.match(hi, /Meshal and the BaseLattice team read these chats/, 'the first day: who reads it');
  assert.match(hi, /First, the tasks you do now:\n1\. Update the ads report sheet \(from Omar, every day\)\n\nIs this right\? Is any task missing, or anything wrong\?/);
  assert.equal(JSON.stringify(W).includes('A private note'), false, 'the team’s notes never reach the learner');
  assert.equal(JSON.stringify(W).includes('Updates the ads reports'), false);
  assert.deepEqual(W.plan.places.map(p => [p.place, p.label]), [['now', 'Your tasks now'], ['next_week', 'Next week'], ['asked', 'Questions from Sara']]);
  // What Rodo is told: the coach, the people by name, the team's notes, the plan by number and the review steps.
  const sys = await wd.workdayPromptFor(await st.getStudent(id));
  assert.match(sys, /You are BaseLattice, Rami’s personal workplace coach and learning partner/);
  assert.match(sys, /- Omar: team lead: sets the priorities\n- Sara: team manager/);
  assert.match(sys, /A private note for BaseLattice only\.\nNever quote these notes/);
  assert.match(sys, /"Hi Omar, I want to improve the quality and consistency of my work/);
  assert.match(sys, /"Hi Sara, I’m working on improving my work and making my updates clearer\./);
  assert.match(sys, /1\. Update the ads report sheet \| from: Omar \| report \| due: every day \| doing/);
  assert.match(sys, /THE PLAN REVIEW/);
  assert.match(sys, /Your last message was on step "now"/);

  // Step by step (mock AI: the set words, as when Rodo's AI is off).
  const say = async m => (await s('/api/student/workday', { message: m })).body;
  let R = await say('Yes, that is right.');
  assert.match(R.workday.messages.at(-1).content, /Next week, these are in your plan:\n2\. Ask Omar for 15 minutes \(Sunday\)\n\nIs anything missing\? Did Omar or Sara already give you work for next week\?/);
  assert.equal(R.plan.review, 'open');
  R = await say('Nothing more.');
  assert.match(R.workday.messages.at(-1).content, /These are the questions Sara asks you\. Each one is a task in your plan now:\n3\. Weekly cross-sell update \(from Sara, every week\)\n\nDid I miss any question Sara asks you\?/);
  R = await say('No.');
  assert.match(R.workday.messages.at(-1).content, /For which tasks do you want my help to understand exactly what Omar or Sara is asking\? Tell me the numbers\./);
  R = await say('1 and 3');
  assert.match(R.workday.messages.at(-1).content, /Your plan is ready\. Rami, we’ll build this step by step\. I’ll help you clarify what is expected, practise the skills you need, and prepare how to speak with Omar and Sara\./);
  assert.match(R.workday.messages.at(-1).content, /What is the most urgent task you currently owe Omar or Sara, and when is it due\?$/);
  assert.equal(R.plan.review, 'done');
  R = await say('The cross-sell update, on Thursday.');
  assert.doesNotMatch(R.workday.messages.at(-1).content, /plan/, 'then BaseLattice coaches');
  A = (await a(`/api/admin/students/${id}`)).body.workdays.plan;
  assert.deepEqual([A.review, !!A.reviewed_at, A.review_date, A.notes], ['done', true, R.workday.date, 'A private note for BaseLattice only.']);
  assert.doesNotMatch(await wd.workdayPromptFor(await st.getStudent(id)), /THE PLAN REVIEW/);

  // Asked again while today's chat is going on: the page adds the opener to it (never while the team views it).
  await a(url, { ...body, tasks: A.tasks, review: true });
  const before = (await wd.openWorkday(await st.getStudent(id), Date.now(), { viewing: true })).workday.messages.length;
  assert.equal((await a(`/api/admin/students/${id}`)).body.workdays.plan.review, 'pending', 'viewing changes nothing');
  W = (await s('/api/student/workday')).body;
  assert.equal(W.workday.messages.length, before + 1);
  assert.match(W.workday.messages.at(-1).content, /^Hi Rami! We looked at your situation at work, and I have a plan for you\./);
  assert.doesNotMatch(W.workday.messages.at(-1).content, /read these chats/, 'said once, on the first day');
  assert.equal(W.plan.review, 'open');
  assert.equal(W.workday.status, 'open');
});

test('Today at work: BaseLattice changes the plan by task number; weeks where the learner lives', () => {
  assert.deepEqual(wd.weeksOf('2026-12-25', 'Asia/Qatar'), { thisWeek: '2026-12-20', nextWeek: '2026-12-27' }, 'Friday: the weekend ends the week');
  assert.deepEqual(wd.weeksOf('2026-12-27', 'Asia/Qatar'), { thisWeek: '2026-12-27', nextWeek: '2027-01-03' });
  assert.deepEqual(wd.weeksOf('2026-12-27', 'Asia/Kolkata'), { thisWeek: '2026-12-21', nextWeek: '2026-12-28' }, 'Sunday off in India');
  assert.deepEqual(wd.weeksOf('2026-12-26', 'Asia/Dubai'), { thisWeek: '2026-12-21', nextWeek: '2026-12-28' });
  const W = { thisWeek: '2026-12-27', nextWeek: '2027-01-03' }, at = '2026-12-27T08:00:00.000Z';
  const plan = { seq: 2, tasks: [
    { n: 1, group: 'now', week: '', title: 'Update the ads report sheet', from: 'Omar', kind: 'report', due: 'every day', status: 'doing', help: '', by: 'team', at, updated_at: at },
    { n: 2, group: 'week', week: '2027-01-03', title: 'Ask Omar for 15 minutes', from: '', kind: 'meeting', due: 'Sunday', status: 'new', help: '', by: 'team', at, updated_at: at }] };
  const A = coach.applyChanges(plan, [
    { n: 1, place: 'now', title: 'Update the ads report sheet', from: '', kind: 'report', due: '', status: 'stuck', help: 'yes' },
    { n: 0, place: 'asked', title: 'Outdoor campaign report', from: 'Sara', kind: 'report', due: 'Tuesday', status: 'new', help: '' },
    { n: 0, place: 'next_week', title: 'ask omar for 15 minutes', from: '', kind: 'meeting', due: 'Monday', status: 'new', help: 'no' },
    { n: 0, place: 'now', title: 'Not real', from: '', kind: 'other', due: '', status: 'dropped', help: '' },
    { n: 0, place: 'now', title: '', from: '', kind: 'other', due: '', status: 'new', help: '' },
  ], W);
  assert.deepEqual(A.tasks.map(t => [t.n, t.group, t.week, t.title, t.from, t.due, t.status, t.help]), [
    [1, 'now', '', 'Update the ads report sheet', 'Omar', 'every day', 'stuck', 'yes'],
    [2, 'week', '2027-01-03', 'ask omar for 15 minutes', '', 'Monday', 'new', 'no'],
    [3, 'asked', '', 'Outdoor campaign report', 'Sara', 'Tuesday', 'new', ''],
  ], 'kept what BaseLattice left empty; the same title changes that task; a dropped new task is not added');
  assert.deepEqual([A.seq, A.touched], [3, [1, 3, 2]]);
  // Drop by number; this week and next week by the learner's date.
  const B = coach.applyChanges({ ...plan, tasks: A.tasks, seq: A.seq }, [{ n: 3, place: 'asked', title: '', from: '', kind: 'report', due: '', status: 'dropped', help: '' }, { n: 2, place: 'this_week', title: '', from: '', kind: 'meeting', due: '', status: 'doing', help: '' }], W);
  assert.deepEqual(B.tasks.map(t => [t.n, t.status, t.week]), [[1, 'stuck', ''], [2, 'doing', '2026-12-27'], [3, 'dropped', '']]);
  const V = coach.planView({ ...plan, tasks: B.tasks }, W);
  assert.deepEqual(V.places.map(p => [p.place, p.tasks.map(t => t.n)]), [['now', [1]], ['this_week', [2]]], 'dropped never shows');
  assert.deepEqual(coach.planView({ ...plan, tasks: B.tasks }, { thisWeek: '2027-01-10', nextWeek: '2027-01-17' }).places.map(p => p.label), ['Your tasks now', 'This week'], 'last week’s open task is still this week');
  // At most 40 tasks: the oldest done ones go first.
  const many = Array.from({ length: 45 }, (_, i) => ({ n: 0, place: 'now', title: `Task ${i}`, from: '', kind: 'other', due: '', status: i < 10 ? 'done' : 'new', help: '' }));
  let P = { seq: 0, tasks: [] };
  for (let i = 0; i < many.length; i += 12) { const C = coach.applyChanges(P, many.slice(i, i + 12), W); P = { seq: C.seq, tasks: C.tasks }; }
  assert.equal(P.tasks.length, 40);
  assert.deepEqual([P.tasks[0].title, P.tasks.filter(t => t.status === 'done').length], ['Task 5', 5]);
});

test('Today at work: working days, the 30 days and the evening reminder', async () => {
  // Working days where the learner lives.
  assert.equal(wd.workingDay('2026-12-25', 'Asia/Qatar'), false, 'Friday is the weekend in Qatar');
  assert.equal(wd.workingDay('2026-12-26', 'Asia/Qatar'), false, 'and Saturday');
  assert.equal(wd.workingDay('2026-12-27', 'Asia/Qatar'), true, 'Sunday is a working day');
  assert.equal(wd.workingDay('2026-12-27', 'Asia/Kolkata'), false, 'Sunday is off in India');
  assert.equal(wd.workingDay('2026-12-26', 'Asia/Dubai'), false, 'the UAE: Saturday and Sunday');
  assert.equal(wd.dayOf({ month_from: '2026-12-24' }, '2026-12-27', 'Asia/Qatar'), 4);
  assert.equal(wd.dayOf({ setup_at: '2026-12-24T22:30:00Z' }, '2026-12-25', 'Asia/Qatar'), 1, 'set up after midnight in Qatar: that day is day 1');
  assert.deepEqual([wd.validZone('Asia/Qatar'), wd.validZone('America/Argentina/Buenos_Aires'), wd.validZone('Asia/Nowhere'), wd.validZone('x'), wd.validZone(5)], [true, true, false, false, false]);

  const a = client(MAC, '198.51.100.234');
  await adminLogin(a);
  const { id } = await learner(a, 'sana@example.com', 'Sana', '198.51.100.235');
  await st.updateStudent(id, { interview_done_at: new Date().toISOString(), time_zone: 'Asia/Qatar', month_from: '2030-05-30' });
  const mails = [], send = async m => { mails.push(m); return { sent: false }; }, portal = 'https://students.example.com';
  const run = async (iso, s) => (await wd.sendDueWorkdayReminders({ students: [s || await st.getStudent(id)], send, portal, now: Date.parse(iso) })).sent;
  // Sunday 2 June 2030 in Qatar (UTC+3): not before 19:00; at 19:05 one email; never twice that day.
  assert.equal(await run('2030-06-02T15:55:00Z'), 0, '18:55: not yet');
  assert.equal(await run('2030-06-02T16:05:00Z'), 1, '19:05: the reminder');
  assert.equal(await run('2030-06-02T17:05:00Z'), 0, 'once a day');
  const m = mails[0];
  assert.deepEqual([m.to, m.title, m.eyebrow, m.link], ['sana@example.com', 'How was work today?', 'Free course', 'https://students.example.com#workday']);
  assert.match(m.body, /^Day 4 of 30\. Tell BaseLattice the tasks you got today/);
  assert.match(m.body, /Turn it off on the Today at work page\./);
  assert.equal((await st.getStudent(id)).workday_reminded, '2030-06-02');
  // Friday is the weekend; after 23:00 is too late; a day already told to Rodo needs none.
  assert.equal(await run('2030-06-07T16:05:00Z'), 0, 'Friday');
  assert.equal(await run('2030-06-09T20:05:00Z'), 0, '23:05 is too late');
  await kv.put({ pk: `ST#${id}`, sk: 'ATWORK#2030-06-09', date: '2030-06-09', day: 11, status: 'open', rev: 1, tasks: [], messages: [{ role: 'assistant', content: 'Hi', at: '2030-06-09T08:00:00Z' }, { role: 'user', content: 'My tasks today…', at: '2030-06-09T08:01:00Z' }] });
  assert.equal(await run('2030-06-09T16:05:00Z'), 0, 'they already told BaseLattice');
  // Their own time, off, after the 30 days, and without a portal address.
  await st.updateStudent(id, { remind_at: '21:00' });
  assert.equal(await run('2030-06-16T16:05:00Z'), 0, 'before their 21:00');
  assert.equal(await run('2030-06-16T18:01:00Z'), 1, 'at their 21:00');
  await st.updateStudent(id, { remind: false });
  assert.equal(await run('2030-06-23T18:01:00Z'), 0, 'turned off');
  await st.updateStudent(id, { remind: true });
  assert.equal(await run('2030-06-30T18:01:00Z'), 0, 'day 32: the 30 days are over');
  assert.equal((await wd.sendDueWorkdayReminders({ students: [await st.getStudent(id)], send, portal: '', now: Date.parse('2030-06-23T18:01:00Z') })).sent, 0);
  // While the team's plan waits for them, the email says so.
  await a(`/api/admin/students/${id}/plan`, { tasks: [{ place: 'now', title: 'Update the ads report sheet' }], review: true });
  assert.equal(await run('2030-06-24T18:01:00Z'), 1);
  assert.equal(mails.at(-1).title, 'BaseLattice has a plan for you');
  assert.match(mails.at(-1).body, /^We looked at your situation at work and made a plan for your next weeks\./);
  // The first chat comes first; interns get none.
  await st.updateStudent(id, { interview_first: true }, ['interview_done_at']);
  assert.equal(await run('2030-06-23T18:01:00Z'), 0, 'first chat not done');
  assert.equal(await run('2030-06-23T18:01:00Z', { id: 'x', mode: 'intern', status: 'active', email: 'i@example.com' }), 0);
  assert.equal(mails.length, 3);
});
