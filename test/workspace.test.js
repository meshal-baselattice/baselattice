/* Workspace checks: setup, records, isolation, import requests, export and delete. In-memory, no AI. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adminLogin } from './admin-login.js';

Object.assign(process.env, {
  AWS_LAMBDA_FUNCTION_NAME: 'baselattice-ws-test',
  AI_MODE: 'mock', TABLE_NAME: '', WORKER_FUNCTION: '', MAIL_FROM: '',
  ADMIN_PASSWORD: 'ws-test-admin-password', SESSION_SECRET: 'p'.repeat(40),
  PUBLIC_URL: 'http://localhost', GTM_ID: '', META_PIXEL_ID: '',
});
const { app } = await import('../server/app.js');
// A workspace made before 21 Dec 2026 (plan review, setup form, requirements interview); open-workspace.test.js covers the new way.
(await import('../server/open-workspace.js')).straight.on = false;
const store = await import('../server/store.js');
const server = app.listen(0, '127.0.0.1');
await new Promise(resolve => server.once('listening', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
test.after(() => server.close());

let sequence = 0;
function client(cookies = {}) {
  const jar = { ...cookies };
  const ip = `198.51.100.${++sequence}`;
  const request = async (path, body, method, extraHeaders = {}) => {
    const response = await fetch(base + path, {
      method: method || (body === undefined ? 'GET' : 'POST'), redirect: 'manual',
      headers: {
        'Content-Type': 'application/json', 'CloudFront-Viewer-Address': `${ip}:1234`,
        Cookie: Object.entries(jar).map(([key, value]) => `${key}=${value}`).join('; '),
        ...extraHeaders,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const setCookies = response.headers.getSetCookie();
    for (const cookie of setCookies) {
      const first = cookie.split(';')[0];
      const equal = first.indexOf('=');
      jar[first.slice(0, equal)] = first.slice(equal + 1);
    }
    return {
      status: response.status, body: await response.json().catch(() => null),
      headers: response.headers, cookies: setCookies,
    };
  };
  request.jar = jar;
  return request;
}

const plan = name => ({
  business_name: name,
  one_line: 'Agree client changes before beginning extra work.',
  how_it_makes_money: 'Project fees and agreed additions.',
  strategy: { name: 'Low deposit', what_you_offer: 'Ten percent upfront.', why_it_wins: 'Easy commitment.', where_it_can_cost: 'Changes need agreement.' },
  stages: [{ name: 'Deliver', what_happens: 'Complete the project.', value_created: 'Finished work.', risk: 'Unpriced additions.' }],
  signals: [{ name: 'Client change', watch_for: 'Extra scope.', act_when: 'Before work.', why_it_matters: 'Paid additions.', where_to_see_it: 'Project messages.' }],
  playbooks: [{ signal: 'Client change', next_move: 'Price the addition.', owner_role: 'Project manager', due: 'Before work starts', customer_message: 'Please approve this addition.', approved_by: 'Owner', guardrail: 'No unapproved extra work.', check_again: 'On approval.', if_it_works: 'Schedule the change.', if_not: 'Keep original scope.' }],
  measures: [
    { name: 'Changes agreed before work', kind: 'profit', how_to_measure: 'Agreed changes divided by all changes.', starting_point: 'Owner must enter baseline.' },
    { name: 'Days to final payment', kind: 'cash', how_to_measure: 'Payment date minus handover date.', starting_point: 'Owner must enter baseline.' },
  ],
  roles: [{ role: 'Project manager', responsibilities: 'Agree changes.' }, { role: 'Owner', responsibilities: 'Approve limits.' }],
  first_workflow: { name: 'Client changes', why_first: 'Protect project revenue.', steps: ['Record the change.', 'Agree the price before work.'] },
  assumptions: ['Owner confirms project dates and starting measures.'],
});

async function fixture({ confirmed = false, withPlan = true, email = true } = {}) {
  const unique = ++sequence;
  const name = `Pilot Business ${unique}`;
  const address = `owner${unique}@example.com`;
  const invite = await store.createInvite({
    label: name, max_sessions: 1, budget_usd: null,
    expires_at: new Date(Date.now() + 864e5).toISOString(),
    ...(email && { email: address, name: 'Pilot Owner' }),
  });
  const token = store.randomToken();
  const session = await store.createSession(token, invite.code);
  if (withPlan) {
    await store.addFramework(session.id, 1, JSON.stringify(plan(name)));
    if (confirmed) await store.updateFramework(session.id, 1, { confirmed_at: new Date().toISOString() });
  }
  await store.updateSession(session.id, { status: confirmed ? 'confirmed' : withPlan ? 'framework' : 'interview', business_name: name });
  const owner = client({ bl_s: token });
  if (withPlan && !confirmed) assert.equal((await owner('/api/session/review', { version: 1, checks: { 0: 'right' } })).status, 200);
  return { owner, sessionId: session.id, name, email: address, token };
}

const accessToken = result => new URL(result.access.url).searchParams.get('token');
async function confirmAndOpen(f) {
  f ||= await fixture();
  const result = await f.owner('/api/session/confirm', {});
  assert.equal(result.status, 200);
  const pilot = client();
  const redemption = await pilot('/api/pilot/access/redeem', { token: accessToken(result.body) });
  assert.equal(redemption.status, 200);
  assert.ok(redemption.cookies.some(cookie => cookie.startsWith('bl_p=') && /HttpOnly/i.test(cookie) && /SameSite=Lax/i.test(cookie)), 'pilot authentication uses an HttpOnly SameSite cookie');
  return { ...f, pilot, access: result.body.access, confirmation: result.body, redemption };
}


const LOGO = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

test('setup fills the workspace from the confirmed plan', async () => {
  const f = await confirmAndOpen();
  const first = await f.pilot('/api/ws');
  assert.equal(first.status, 200);
  assert.equal(first.body.profile, null, 'no profile before setup');
  assert.equal((await f.pilot('/api/ws/setup', { teamSize: '2-5' })).status, 400, 'company name is required');
  assert.equal((await f.pilot('/api/ws/setup', { companyName: 'Acme', logo: 'data:text/html;base64,PGI+' })).status, 400, 'only images are accepted as logo');
  const setup = await f.pilot('/api/ws/setup', { companyName: 'Acme Interiors', logo: LOGO, teamSize: '6-10', currency: 'AED', theme: 'light', accent: 'blue' });
  assert.equal(setup.status, 200);
  assert.equal(setup.body.profile.companyName, 'Acme Interiors');
  assert.equal(setup.body.profile.theme, 'light');
  const count = t => setup.body.records.filter(r => r.type === t).length;
  assert.equal(count('member'), 1, 'one team member per plan role, not the owner (the person using the workspace)');
  assert.ok(!setup.body.records.some(r => r.type === 'member' && r.role === 'Owner'));
  assert.equal(count('task'), 2, 'one task per workflow step');
  assert.equal(count('risk'), 1, 'one risk per plan signal');
  assert.ok(setup.body.records.filter(r => r.type === 'task').every(t => t.source === 'plan'));
  const again = await f.pilot('/api/ws/setup', { companyName: 'Acme Interiors' });
  assert.equal(again.body.records.length, setup.body.records.length, 'setting up again does not duplicate records');
});

test('records validate fields and project links, and stay private to each business', async () => {
  const f = await confirmAndOpen();
  await f.pilot('/api/ws/setup', { companyName: 'Biz One' });
  const project = await f.pilot('/api/ws/r/project', { name: 'Villa, Jumeirah', value: '250,000', status: 'active' });
  assert.equal(project.status, 200);
  assert.equal(project.body.record.value, 250000, 'numbers accept thousands separators');
  assert.equal((await f.pilot('/api/ws/r/task', { title: 'Price the change', project: 'nope' })).status, 400, 'unknown project is refused');
  assert.equal((await f.pilot('/api/ws/r/task', { title: 'x', status: 'later' })).status, 400, 'unknown status is refused');
  assert.equal((await f.pilot('/api/ws/r/invoice', { customer: 'Client A' })).status, 400, 'invoice needs an amount');
  assert.equal((await f.pilot('/api/ws/r/secret', { a: 1 })).status, 404);
  const task = await f.pilot('/api/ws/r/task', { title: 'Price the change', project: project.body.record.id, due: '2026-12-20', priority: 'high' });
  assert.equal(task.status, 200);
  assert.equal(task.body.record.status, 'todo', 'default status');
  const moved = await f.pilot(`/api/ws/r/task/${task.body.record.id}`, { status: 'stuck', revision: task.body.record.revision });
  assert.equal(moved.body.record.status, 'stuck');
  assert.equal(moved.body.record.title, 'Price the change', 'partial update keeps other fields');
  const inv = await f.pilot('/api/ws/r/invoice', { customer: 'Client A', amount: 25000, issued: '2026-12-01', due: '2026-12-31', project: project.body.record.id });
  assert.equal(inv.status, 200);

  const other = await confirmAndOpen();
  await other.pilot('/api/ws/setup', { companyName: 'Biz Two' });
  const theirs = await other.pilot('/api/ws');
  assert.ok(!theirs.body.records.some(r => r.id === task.body.record.id), 'another business cannot see these records');
  assert.equal((await other.pilot(`/api/ws/r/task/${task.body.record.id}`, { status: 'done' })).status, 404, 'another business cannot edit these records');
  assert.equal((await client()('/api/ws')).status, 401, 'signed-out request is refused');

  assert.equal((await f.pilot(`/api/ws/r/project/${project.body.record.id}/delete`, { revision: project.body.record.revision })).status, 200);
  const after = await f.pilot('/api/ws');
  assert.equal(after.body.records.find(r => r.id === task.body.record.id).project, null, 'deleting a project unlinks its tasks');
});

test('import requests reach the admin, and export and delete cover the workspace', async () => {
  const f = await confirmAndOpen();
  await f.pilot('/api/ws/setup', { companyName: 'Import Co' });
  assert.equal((await f.pilot('/api/ws/import-request', {})).status, 400);
  const sent = await f.pilot('/api/ws/import-request', { systems: 'Excel and Zoho Books', what: 'Invoices, customers', size: 'About 300 rows', details: 'Last 12 months' });
  assert.equal(sent.status, 200);
  const admin = client();
  assert.equal((await adminLogin(admin)).status, 200);
  const ov = await admin('/api/admin/overview');
  const req = ov.body.imports.find(x => x.id === sent.body.id);
  assert.ok(req, 'admin sees the import request');
  assert.equal(req.systems, 'Excel and Zoho Books');
  assert.equal((await admin(`/api/admin/imports/${sent.body.id}`, { status: 'in_progress' })).status, 200);

  await f.pilot('/api/ws/r/bill', { supplier: 'Timber LLC', amount: 4000, date: '2026-12-02', due: '2026-12-16' });
  const exp = await f.owner('/api/session/export');
  assert.ok(exp.body.workspace.records.some(r => r.type === 'bill'), 'onboarding export includes the workspace');
  assert.equal((await f.owner('/api/session/delete', {})).status, 200);
  assert.equal((await store.wsList(f.sessionId)).length, 0, 'deleting the onboarding removes workspace records');
  assert.equal(await store.wsProfile(f.sessionId), null, 'and the workspace profile');
});

test('setup drafts survive another device without seeding records or enabling AI', async () => {
  const f = await confirmAndOpen();
  assert.deepEqual((await f.pilot('/api/ws')).body.records, []);
  assert.equal((await f.pilot('/api/ws/setup-draft', { companyName: '', projectName: '', startDate: '', step: 0 })).status, 200);
  await f.pilot('/api/ws/setup-draft', { companyName: 'Draft Business', teamSize: '6-10', currency: 'USD', step: 1 });
  await f.pilot('/api/ws/setup-draft', { projectName: 'First live project', startDate: '2027-01-31' });
  const anotherDevice = client(f.pilot.jar), resumed = (await anotherDevice('/api/ws')).body;
  assert.equal(resumed.setupDraft.companyName, 'Draft Business');
  assert.equal(resumed.setupDraft.projectName, 'First live project');
  assert.equal(resumed.setupDraft.step, 1);
  assert.equal(resumed.profile, null);
  assert.deepEqual(resumed.records, [], 'draft saves do not start the workspace or seed business records');
  assert.equal((await anotherDevice('/api/ws/setup-draft', { startDate: '2027-02-31' })).status, 400);
  assert.equal((await anotherDevice('/api/ws/setup-draft', { setupDone: true })).status, 400);
  assert.equal((await anotherDevice('/api/ws/setup', { companyName: '' })).status, 400);
  const setup = await anotherDevice('/api/ws/setup', { companyName: 'Draft Business', currency: 'USD' });
  assert.equal(setup.body.profile.aiCheckupEnabled, false);
  assert.equal((await anotherDevice('/api/ws/profile', { aiCheckupEnabled: true })).body.profile.aiCheckupEnabled, true);
  assert.equal((await anotherDevice('/api/ws/profile', { aiCheckupEnabled: false })).body.profile.aiCheckupEnabled, false);
  assert.equal((await anotherDevice('/api/ws/profile', { aiCheckupEnabled: 'false' })).status, 400);
});

test('concurrent final setup uses stable IDs and never duplicates plan records', async () => {
  const f = await confirmAndOpen();
  const p = (await f.pilot('/api/pilot')).body.pilot;
  await f.pilot('/api/pilot/setup', { projectName: 'One project', startDate: '2027-01-01', revision: p.revision });
  const results = await Promise.all(Array.from({ length: 8 }, () => f.pilot('/api/ws/setup', { companyName: 'One Business' })));
  assert.ok(results.every(r => r.status === 200), JSON.stringify(results.map(r => r.body)));
  const rows = (await f.pilot('/api/ws')).body.records;
  assert.equal(rows.length, 5, 'one project, one role (the owner is not a person to add), two tasks, one risk');
  assert.equal(new Set(rows.map(r => r.id)).size, rows.length);
  const pilot = (await f.pilot('/api/pilot')).body.pilot;
  assert.ok(pilot.actions.every(a => rows.some(r => r.id === a.taskId && r.planActionId === a.id)));
});

test('plan tasks and pilot results share status, owner, date and notes in both directions', async () => {
  const f = await confirmAndOpen();
  let pilot = (await f.pilot('/api/pilot')).body.pilot;
  pilot = (await f.pilot('/api/pilot/setup', { projectName: 'Live project', startDate: '2027-01-01', revision: pilot.revision })).body.pilot;
  const setup = await f.pilot('/api/ws/setup', { companyName: 'Canonical Business' });
  pilot = setup.body.pilot;
  const member = (await f.pilot('/api/ws/r/member', { name: 'Aisha', role: 'Site lead' })).body.record;
  let task = setup.body.records.find(r => r.id === pilot.actions[0].taskId);
  const saved = await f.pilot(`/api/ws/r/task/${task.id}`, { revision: task.revision, status: 'done', assigneeId: member.id, due: '2027-01-12', notes: 'Change agreed before work.' });
  assert.equal(saved.status, 200);
  pilot = (await f.pilot('/api/pilot')).body.pilot;
  assert.equal(pilot.progress.completed, 1);
  assert.equal(pilot.actions[0].ownerRole, 'Aisha');
  assert.equal(pilot.actions[0].assigneeId, member.id);
  assert.equal(pilot.actions[0].dueDate, '2027-01-12');
  assert.equal(pilot.actions[0].notes, 'Change agreed before work.');
  assert.deepEqual((await f.owner('/api/session/export')).body.pilot, pilot);
  const admin = client(); await adminLogin(admin);
  assert.equal((await admin('/api/admin/pilots')).body.pilots.find(r => r.id === f.sessionId).progress.completed, 1);
  const edited = await f.pilot(`/api/pilot/actions/${pilot.actions[0].id}`, { revision: pilot.revision, status: 'in_progress', ownerRole: 'Project manager', dueDate: '2027-01-15', notes: 'Waiting for the updated quote.' });
  assert.equal(edited.status, 200);
  task = (await f.pilot('/api/ws')).body.records.find(r => r.id === task.id);
  assert.equal(task.status, 'doing');
  assert.equal(task.assignee, 'Project manager');
  assert.ok(task.assigneeId);
  assert.equal(task.due, '2027-01-15');
  assert.equal(task.notes, 'Waiting for the updated quote.');
  const stuck = await f.pilot(`/api/ws/r/task/${task.id}`, { revision: task.revision, status: 'stuck' });
  const p = stuck.body.pilot;
  assert.equal((await f.pilot(`/api/pilot/actions/${p.actions[0].id}`, { revision: p.revision, notes: 'Still blocked; owner is checking.' })).status, 200);
  task = (await f.pilot('/api/ws')).body.records.find(r => r.id === task.id);
  assert.equal(task.status, 'stuck', 'editing pilot notes does not silently clear the canonical stuck status');
  assert.equal((await f.pilot(`/api/ws/r/task/${task.id}/delete`, { revision: task.revision })).status, 200);
  assert.equal((await f.pilot('/api/pilot')).body.pilot.actions.length, 1);
  await f.pilot('/api/ws/setup', { companyName: 'Canonical Business' });
  assert.ok(!(await f.pilot('/api/ws')).body.records.some(r => r.id === task.id), 'retrying finished setup never recreates a deliberately deleted task');
});

test('concurrent record edits use compare-and-swap and stale deletes cannot remove new work', async () => {
  const f = await confirmAndOpen(); await f.pilot('/api/ws/setup', { companyName: 'Concurrent Records' });
  const record = (await f.pilot('/api/ws/r/invoice', { customer: 'Client', amount: 1000 })).body.record;
  assert.equal(record.revision, 1);
  const updates = await Promise.all(['First editor', 'Second editor'].map(notes => f.pilot(`/api/ws/r/invoice/${record.id}`, { revision: record.revision, notes })));
  assert.deepEqual(updates.map(r => r.status).sort(), [200, 409]);
  const latest = (await f.pilot('/api/ws')).body.records.find(r => r.id === record.id);
  assert.equal(latest.revision, 2);
  assert.ok(['First editor', 'Second editor'].includes(latest.notes));
  assert.equal((await f.pilot(`/api/ws/r/invoice/${record.id}`, { notes: 'Missing revision' })).status, 409);
  assert.equal((await f.pilot(`/api/ws/r/invoice/${record.id}/delete`, { revision: 1 })).status, 409);
  assert.equal((await f.pilot(`/api/ws/r/invoice/${record.id}/delete`, { revision: latest.revision })).status, 200);
  assert.equal((await f.pilot(`/api/ws/r/invoice/${record.id}`, { revision: latest.revision, notes: 'Do not resurrect' })).status, 404);
});

test('stable assignee IDs survive renames and cannot reference another business', async () => {
  const f = await confirmAndOpen(); await f.pilot('/api/ws/setup', { companyName: 'Stable People' });
  const member = (await f.pilot('/api/ws/r/member', { name: 'Ali', role: 'Accounts' })).body.record;
  const task = (await f.pilot('/api/ws/r/task', { title: 'Send invoice', assigneeId: member.id })).body.record;
  assert.equal(task.assignee, 'Ali');
  assert.equal((await f.pilot(`/api/ws/r/member/${member.id}`, { revision: member.revision, name: 'Ali Ahmed' })).status, 200);
  let rows = (await f.pilot('/api/ws')).body.records;
  assert.equal(rows.find(r => r.id === task.id).assignee, 'Ali Ahmed');
  assert.equal(rows.find(r => r.id === task.id).assigneeId, member.id);
  const other = await confirmAndOpen();
  assert.equal((await other.pilot('/api/ws/r/task', { title: 'Foreign assignee', assigneeId: member.id })).status, 400);
  const currentMember = rows.find(r => r.id === member.id);
  assert.equal((await f.pilot(`/api/ws/r/member/${member.id}/delete`, { revision: currentMember.revision })).status, 409, 'assigned people must be reassigned first');
  assert.equal((await f.pilot(`/api/ws/r/task/${task.id}`, { revision: task.revision, assigneeId: null })).status, 200);
  rows = (await f.pilot('/api/ws')).body.records;
  assert.equal(rows.find(r => r.id === task.id).assignee, null, 'clearing an assignee ID also clears the old display name');
  assert.equal((await f.pilot(`/api/ws/r/member/${member.id}/delete`, { revision: rows.find(r => r.id === member.id).revision })).status, 200);
});

test('legacy records accept one compatible write and then require a revision', async () => {
  const f = await confirmAndOpen();
  await store.wsPut(f.sessionId, { type: 'invoice', id: 'legacy-invoice', customer: 'Legacy client', amount: 500, status: 'sent' });
  const first = await f.pilot('/api/ws/r/invoice/legacy-invoice', { notes: 'Safely upgraded' });
  assert.equal(first.status, 200); assert.equal(first.body.record.revision, 1);
  assert.equal((await f.pilot('/api/ws/r/invoice/legacy-invoice', { notes: 'Old editor' })).status, 409);
});

test('concurrent legacy migration preserves edited task fields and conflicting pilot history', async () => {
  const f = await confirmAndOpen();
  const before = await store.getPilot(f.sessionId);
  before.actions[0].notes = 'Previous pilot-side note'; before.revision++;
  await store.updatePilot(f.sessionId, before, before.revision - 1);
  const at = '2026-01-01T00:00:00.000Z', updated = '2026-01-02T00:00:00.000Z';
  await store.wsPut(f.sessionId, { type: 'task', id: 'legacy-task-a', source: 'plan', title: before.actions[0].title, status: 'done', assignee: 'Site lead', due: '2027-02-01', notes: 'Latest task-side note', created_at: at, updated_at: updated });
  await store.wsPut(f.sessionId, { type: 'task', id: 'legacy-task-b', source: 'plan', title: 'Edited second workflow title', status: 'stuck', assignee: 'Owner', notes: 'Waiting for approval', created_at: at, updated_at: updated });
  const migrated = await Promise.all(Array.from({ length: 8 }, () => store.getPilot(f.sessionId)));
  assert.ok(migrated.every(p => p.taskModelVersion === 1 && p.revision === before.revision + 1));
  const pilot = migrated[0], records = await store.wsList(f.sessionId);
  assert.equal(pilot.actions[0].taskId, 'legacy-task-a');
  assert.equal(pilot.actions[0].status, 'done');
  assert.equal(pilot.actions[0].ownerRole, 'Site lead');
  assert.equal(pilot.actions[0].dueDate, '2027-02-01');
  assert.equal(pilot.actions[0].notes, 'Latest task-side note');
  assert.equal(pilot.actions[1].taskId, 'legacy-task-b');
  assert.equal(pilot.actions[1].taskStatus, 'stuck');
  assert.equal(pilot.actions[1].title, 'Edited second workflow title');
  assert.equal(records.length, 2);
  assert.equal(records.find(r => r.id === 'legacy-task-a').migrationPreviousPilotAction.notes, 'Previous pilot-side note');
});

test('simultaneous task and pilot editors cannot overwrite each other', async () => {
  const f = await confirmAndOpen();
  let p = (await f.pilot('/api/pilot')).body.pilot;
  await f.pilot('/api/pilot/setup', { revision: p.revision, projectName: 'Concurrent project', startDate: '2027-01-01' });
  const setup = (await f.pilot('/api/ws/setup', { companyName: 'Two Editors' })).body;
  p = setup.pilot; const action = p.actions[0], task = setup.records.find(r => r.id === action.taskId);
  const results = await Promise.all([
    f.pilot(`/api/ws/r/task/${task.id}`, { revision: task.revision, status: 'done', notes: 'Task editor' }),
    f.pilot(`/api/pilot/actions/${action.id}`, { revision: p.revision, status: 'in_progress', notes: 'Pilot editor' }),
  ]);
  assert.deepEqual(results.map(r => r.status).sort(), [200, 409]);
  const latestP = (await f.pilot('/api/pilot')).body.pilot, latestT = (await f.pilot('/api/ws')).body.records.find(r => r.id === task.id);
  assert.equal(latestP.actions[0].notes, latestT.notes);
  assert.equal(latestP.actions[0].status, latestT.status === 'done' ? 'done' : 'in_progress');
});

test('project deletion unlinks records without losing a concurrent task edit', async () => {
  const f = await confirmAndOpen(); await f.pilot('/api/ws/setup', { companyName: 'Safe Project Delete' });
  const project = (await f.pilot('/api/ws/r/project', { name: 'Delete this project' })).body.record;
  const task = (await f.pilot('/api/ws/r/task', { title: 'Keep this work', project: project.id })).body.record;
  const [deletion, edit] = await Promise.all([
    f.pilot(`/api/ws/r/project/${project.id}/delete`, { revision: project.revision }),
    f.pilot(`/api/ws/r/task/${task.id}`, { revision: task.revision, notes: 'New work must be preserved' }),
  ]);
  assert.equal(deletion.status, 200);
  assert.ok([200, 409].includes(edit.status));
  const latest = (await f.pilot('/api/ws')).body.records.find(r => r.id === task.id);
  assert.equal(latest.project, null);
  if (edit.status === 200) assert.equal(latest.notes, 'New work must be preserved');
});

test('owners see only their import requests and never internal admin notes', async () => {
  const f = await confirmAndOpen(), other = await confirmAndOpen();
  const request = (await f.pilot('/api/ws/import-request', { systems: 'Excel', what: 'Open invoices' })).body;
  await store.updateImportRequest(request.id, { status: 'done', admin_note: 'Internal discussion only' });
  const imports = (await f.pilot('/api/ws')).body.imports;
  assert.equal(imports.length, 1); assert.equal(imports[0].status, 'done');
  assert.equal(imports[0].systems, 'Excel');
  assert.ok(!JSON.stringify(imports).includes('Internal discussion'));
  assert.equal(imports[0].session_id, undefined); assert.equal(imports[0].email, undefined);
  assert.deepEqual((await other.pilot('/api/ws')).body.imports, []);
});

test('independent profile edits cannot undo a concurrent AI opt-out', async () => {
  const f = await confirmAndOpen(); await f.pilot('/api/ws/setup', { companyName: 'Before', aiCheckupEnabled: true });
  const responses = await Promise.all([
    f.pilot('/api/ws/profile', { companyName: 'After' }),
    f.pilot('/api/ws/profile', { aiCheckupEnabled: false }),
  ]);
  assert.ok(responses.every(r => r.status === 200));
  const profile = (await f.pilot('/api/ws')).body.profile;
  assert.equal(profile.companyName, 'After'); assert.equal(profile.aiCheckupEnabled, false);
});

test('deleting a workspace fences concurrent and delayed writes instead of leaving orphan data', async () => {
  const f = await confirmAndOpen(); await f.pilot('/api/ws/setup', { companyName: 'Delete Safely' });
  const pending = Array.from({ length: 12 }, (_, i) => store.wsCreate(f.sessionId, { type: 'task', title: `Concurrent task ${i}` }));
  pending.push(store.addAssistantMessage(f.sessionId, { role: 'user', content: 'Concurrent synthetic message' }));
  const deleting = store.deleteSession(f.sessionId);
  await Promise.allSettled([...pending, deleting]);
  const late = [
    () => store.wsCreate(f.sessionId, { type: 'task', title: 'Do not recreate' }),
    () => store.wsSaveProfile(f.sessionId, { companyName: 'Do not recreate' }),
    () => store.wsSaveSetupDraft(f.sessionId, { companyName: 'Do not recreate' }),
    () => store.addMessage(f.sessionId, 'user', 'Do not recreate'),
    () => store.addAssistantMessage(f.sessionId, { role: 'assistant', content: 'Do not recreate' }),
    () => store.putAlerts(f.sessionId, { checked_at: new Date().toISOString(), alerts: [] }),
    () => store.putPilotAccess(f.sessionId, 'synthetic', Date.now() + 300000),
    () => store.ensureAssistantCredits(f.sessionId, 100),
  ];
  for (const save of late) await assert.rejects(save(), store.WorkspaceConflict);
  await store.logCall({ session_id: f.sessionId, purpose: 'assistant', model: 'mock', mock: 1, ok: 1, cost_usd: 0, input_tokens: 0, output_tokens: 0, cache_read_tokens: 0, cache_write_tokens: 0, ms: 0 });
  assert.equal(await store.getSession(f.sessionId), null);
  assert.equal(await store.getPilot(f.sessionId), null);
  assert.deepEqual(await store.wsList(f.sessionId), []);
  assert.equal(await store.wsProfile(f.sessionId), null);
  assert.equal(await store.wsSetupDraft(f.sessionId), null);
  assert.equal(await store.getPilotAccess(f.sessionId), null);
  assert.equal(await store.assistantCredits(f.sessionId), null);
  assert.deepEqual(await store.assistantMessages(f.sessionId, null), []);
  assert.deepEqual(await store.sessionData(f.sessionId), { messages: [], frameworks: [], calls: [] });
});

test('migration prefers edited legacy duplicates and retains unlinked history', async () => {
  const f = await confirmAndOpen(), original = await store.getPilot(f.sessionId);
  const at = '2026-01-01T00:00:00.000Z';
  await store.wsPut(f.sessionId, { type: 'task', id: 'old-duplicate', source: 'plan', title: original.actions[0].title, status: 'todo', notes: 'Original seed', created_at: at, updated_at: at });
  await store.wsPut(f.sessionId, { type: 'task', id: 'edited-duplicate', source: 'plan', title: original.actions[0].title, status: 'done', notes: 'Completed by the owner', created_at: at, updated_at: '2026-01-02T00:00:00.000Z' });
  await store.wsPut(f.sessionId, { type: 'task', id: 'second-task', source: 'plan', title: original.actions[1].title, status: 'todo', created_at: at, updated_at: at });
  const pilot = await store.getPilot(f.sessionId);
  assert.equal(pilot.actions[0].taskId, 'edited-duplicate');
  assert.equal(pilot.actions[0].status, 'done');
  assert.deepEqual(pilot.unlinkedLegacyTaskIds, ['old-duplicate']);
  assert.equal((await store.wsList(f.sessionId)).find(r => r.id === 'old-duplicate').notes, 'Original seed');
});
