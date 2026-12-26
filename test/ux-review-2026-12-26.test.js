/* UX review of 25 Dec 2026, B167 (seen on the live pilot on 26 Dec): Rodo's first message names a task in its heading
   ("Set a due date for “<task>”"), so the grey line under it must not name it again. The web reads the watch's
   detail with TASK_DETAIL and GENERIC_TITLE (public/app/assets/workspace.js); this checks both against the server's
   own words, so a change of wording on either side fails here instead of bringing the repeated name back. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

Object.assign(process.env, { AWS_LAMBDA_FUNCTION_NAME: 'ux-review-1226-test', AI_MODE: 'mock', TABLE_NAME: '', WORKER_FUNCTION: '', MAIL_FROM: '', ADMIN_PASSWORD: 'ux-review-1226-test-admin', SESSION_SECRET: 'u'.repeat(48) });
const { buildAttention } = await import('../server/rodo-watch.js');

const src = await readFile(new URL('../public/app/assets/workspace.js', import.meta.url), 'utf8');
const literal = name => {
  const m = new RegExp(`const ${name} = (.+);\\n`).exec(src);
  assert.ok(m, `${name} is in workspace.js`);
  return new Function(`return ${m[1]}`)();
};
const TASK_DETAIL = literal('TASK_DETAIL'), GENERIC_TITLE = literal('GENERIC_TITLE');

test('B167: every task heading the web names is a real watch heading, and its detail is read back to the task', () => {
  const old = '2026-12-01T09:00:00.000Z';
  const long = `Agree the opening float for every shop and write it down ${'with the reasons '.repeat(14)}`.trim();
  const records = [
    { type: 'project', id: 'p1', name: 'Shop opening.' },
    { type: 'member', id: 'm1', name: 'Sam' },
    { type: 'task', id: 't1', title: 'Enter each distributor’s credit limit and turn on the warning.', status: 'todo', assigneeId: 'm1', created_at: old },
    { type: 'task', id: 't2', title: 'Count the “Main Street” float', status: 'todo', due: '2026-12-30', project: 'p1', created_at: old },
    { type: 'task', id: 't3', title: long, status: 'todo', created_at: old },
    { type: 'task', id: 't4', title: 'Made today, so no nudge yet', status: 'todo', created_at: '2026-12-26T08:00:00.000Z' },
  ];
  const alerts = buildAttention({ records, today: '2026-12-26', limit: 50 }).alerts.filter(a => a.id.startsWith('task-details-'));
  const by = id => alerts.find(a => a.id === `task-details-${id}`);
  assert.equal(alerts.length, 3, 'a task made in the last 3 days gets no nudge');
  for (const a of alerts) assert.ok(GENERIC_TITLE[a.title], `the web names the task after "${a.title}"`);
  assert.deepEqual(alerts.map(a => a.title).sort(), ['Agree an owner and due date', 'Agree who owns this task', 'Set a due date for this task']);

  const read = a => TASK_DETAIL.exec(a.detail);
  const [, name1, project1] = read(by('t1'));
  assert.equal(name1, 'Enter each distributor’s credit limit and turn on the warning.');
  assert.equal(project1, undefined, 'no project, so the line under the heading is left out');

  const [, name2, project2] = read(by('t2'));
  assert.equal(name2, 'Count the “Main Street” float', 'quotes inside the name are kept');
  assert.equal(project2, 'Shop opening.', 'the project is what is left to say (the web drops the extra full stop)');

  const [, name3] = read(by('t3'));
  assert.ok(long.length > 200 && name3.length === 200 && long.startsWith(name3), 'a long name is cut at 200 characters, so the web compares the start');
});

test('B167: a detail in other words is not trimmed', () => {
  for (const other of ['The task is 3 days past its due date (2026-12-23).', '“Count the float” needs a signature.', 'needs a due date.'])
    assert.equal(TASK_DETAIL.exec(other), null, other);
});
