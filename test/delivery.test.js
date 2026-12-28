/* Delivery (delivery.js, reports.js): scope versions and PDF, data setup, imports with preview, reconciliation,
   undo and incidents, the QA review, notices, reports and downloads. Mock AI, in-memory store. */
import { test } from 'node:test';
import assert from 'node:assert/strict';

Object.assign(process.env, {
  AWS_LAMBDA_FUNCTION_NAME: 'baselattice-delivery-test', AI_MODE: 'mock', TABLE_NAME: '', WORKER_FUNCTION: '', MAIL_FROM: '',
  ADMIN_PASSWORD: 'assistant-test-admin-password', SESSION_SECRET: 'a'.repeat(40), PUBLIC_URL: 'http://localhost', GTM_ID: '', META_PIXEL_ID: '',
  ASSISTANT_CREDITS: '3',
});
const { app } = await import('../server/app.js');
// A workspace made before 21 Dec 2026 (plan review, setup form, requirements interview); open-workspace.test.js covers the new way.
(await import('../server/open-workspace.js')).straight.on = false;
const store = await import('../server/store.js');
const { setJourneyStage, journeyOf } = await import('../server/journey.js');
const server = app.listen(0, '127.0.0.1');
await new Promise(resolve => server.once('listening', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
test.after(() => server.close());

let n = 0;
function client(jar = {}) {
  const ip = `203.0.113.${++n}`;
  const req = async (path, body) => {
    const r = await fetch(base + path, { method: body === undefined ? 'GET' : 'POST', headers: { 'Content-Type': 'application/json', 'CloudFront-Viewer-Address': `${ip}:1`, Cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ') }, body: body === undefined ? undefined : JSON.stringify(body) });
    for (const c of r.headers.getSetCookie()) { const f = c.split(';')[0]; const i = f.indexOf('='); jar[f.slice(0, i)] = f.slice(i + 1); }
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  return req;
}
const plan = {
  business_name: 'Assist Co', one_line: 'x', how_it_makes_money: 'x',
  strategy: { name: 'x', what_you_offer: 'x', why_it_wins: 'x', where_it_can_cost: 'x' },
  stages: [{ name: 'x', what_happens: 'x', value_created: 'x', risk: 'x' }],
  signals: [{ name: 'Late final payment', watch_for: 'Invoice unpaid after handover', act_when: 'Day 8', why_it_matters: 'Cash', where_to_see_it: 'Invoices' }],
  playbooks: [{ signal: 'Late final payment', next_move: 'Call the client', owner_role: 'Accounts', due: 'Day 8', customer_message: 'x', approved_by: 'Owner', guardrail: 'x', check_again: 'x', if_it_works: 'x', if_not: 'x' }],
  measures: [{ name: 'Days to final payment', kind: 'cash', how_to_measure: 'x', starting_point: 'x' }],
  roles: [{ role: 'Project lead', responsibilities: 'x' }],
  first_workflow: { name: 'Extras approved first', why_first: 'x', steps: ['Project lead prices the extra.', 'Owner approves.'] },
  assumptions: [],
};
async function pilotClient() {
  const invite = await store.createInvite({ label: 'Assist Co', max_sessions: 1, budget_usd: null, expires_at: new Date(Date.now() + 864e5).toISOString(), email: `o${++n}@example.com`, name: 'Owner' });
  const token = store.randomToken();
  const s = await store.createSession(token, invite.code);
  await store.addFramework(s.id, 1, JSON.stringify(plan));
  await store.updateSession(s.id, { status: 'framework', business_name: 'Assist Co' });
  const owner = client({ bl_s: token });
  assert.equal((await owner('/api/session/review', { version: 1, checks: {} })).status, 200);
  const conf = await owner('/api/session/confirm', {});
  const p = client();
  assert.equal((await p('/api/pilot/access/redeem', { token: new URL(conf.body.access.url).searchParams.get('token') })).status, 200);
  return { p, id: s.id, owner };
}


const setup = p => p('/api/ws/setup', { companyName: 'Dana Toys', teamSize: '2-5', currency: 'QAR', theme: 'dark', accent: 'green' });
const ok = r => { assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body; };


const { designSpec, smokeTest, TRANSITIONS, runMadeDesign } = await import('../server/made.js');
const { decide, judgeCapability } = await import('../server/policy.js');
const admin = async () => { const a = client(); ok(await a('/api/admin/login', { password: 'assistant-test-admin-password' })); return a; };
async function ready() {
  const { p, id } = await pilotClient();
  ok(await setup(p));
  await store.wsCreate(id, { type: 'requirement', kind: 'module', title: 'Clients with KYC', details: 'x', module: '', status: 'agreed', source: 'interview' });
  ok(await p('/api/ws/made/design', {}));
  return { p, id };
}

test('ROD-030..032 scope: waiting points block approval, deferral is explicit, versions print as a PDF page', async () => {
  const { p, id } = await pilotClient();
  ok(await setup(p));
  const a = await store.wsCreate(id, { type: 'requirement', kind: 'workflow', title: 'Order to invoice', details: 'Trigger: order. Who: sales. Outcome: invoice.', module: '', status: 'agreed', source: 'interview' });
  const w = await store.wsCreate(id, { type: 'requirement', kind: 'integration', title: 'Connect QuickBooks', details: 'x', module: '', status: 'proposed', source: 'interview' });
  assert.equal((await p('/api/ws/scope/approve', {})).status, 409, 'a point still waiting blocks approval');
  ok(await p(`/api/ws/r/requirement/${w.id}`, { status: 'deferred', revision: w.revision }));
  let s = ok(await p('/api/ws/scope/approve', {}));
  assert.equal(s.version, 1);
  assert.equal(s.approved, true);
  assert.equal(s.deferred[0].items[0].title, 'Connect QuickBooks');
  s = ok(await p('/api/ws/scope/approve', {}));
  assert.equal(s.versions.length, 1, 'approving the same scope twice keeps one version');
  await store.wsUpdate(id, 'requirement', a.id, { details: 'Changed' }, a.revision);
  assert.equal(ok(await p('/api/ws/scope')).approved, false, 'a change needs a new approval');
  const html = await fetch(`${base}/api/ws/scope/print?v=1`, { headers: { Cookie: '' } });
  assert.equal(html.status, 401, 'the PDF is private');
});

test('ROD-038/040..046 data setup and imports: preview, duplicates, accept, retry without duplicates, undo, incidents', async () => {
  const { p, id } = await ready();
  const csv = 'Client name,E-mail,Joined,ID checked\nAcme,ops@acme.test,05/01/2026,yes\nBeta,not-an-email,2026-02-01,no\nAcme,ops@acme.test,05/01/2026,yes\nGamma,g@gamma.test,2026-03-01,maybe\n';
  const file = ok(await p('/api/ws/data/files', { name: 'clients.xlsx', kind: 'table', text: csv })).file;
  assert.equal(file.version, 1);
  assert.equal(file.rows, 4);
  // B15: the file list reads only data files, never a photo's bytes.
  await store.wsFilePut(id, { id: 'img-b15photo', kind: 'image', media_type: 'image/jpeg', data: 'AAAA', bytes: 3 });
  assert.deepEqual((await store.wsDataFileList(id)).map(f => f.id), [file.id]);
  assert.deepEqual(ok(await p('/api/ws/data/files')).files.map(f => f.id), [file.id]);
  ok(await p('/api/ws/data/setup/clients', { mode: 'import' }));
  assert.equal((await p('/api/ws/made/r', { app: 'clients', entity: 'client', values: { name: 'Early' } })).status, 404, 'pending until the import is accepted');
  const pv = ok(await p('/api/ws/data/preview', { file: file.id, app: 'clients', entity: 'client' }));
  assert.deepEqual(pv.mapping, { name: 0, email: 1, joined: 2, kyc_done: 3 }, 'columns map by label');
  assert.deepEqual([pv.counts.new, pv.counts.invalid, pv.counts.duplicate], [2, 1, 1], 'a bad value in an optional field is left empty; the row still comes in');
  assert.deepEqual(pv.leftEmpty.map(l => [l.field, l.rows]), [['kyc_done', 1]], '“maybe” is not yes or no: ID checked is left empty for Gamma');
  assert.equal(pv.sample[0].values.joined, '2026-01-05', 'day/month/year dates are read');
  const imp = ok(await p('/api/ws/data/import', { file: file.id, app: 'clients', entity: 'client' }));
  assert.equal(imp.import.counts.saved, 2);
  assert.ok(imp.incident, 'rejected rows go to the incident queue');
  assert.match(imp.say, /haven’t imported any records from those rows/);
  assert.equal((await p('/api/ws/data/import', { file: file.id, app: 'clients', entity: 'client' })).status, 409, 'the same file needs a confirmation');
  assert.equal((await p('/api/ws/data/import', { file: file.id, app: 'clients', entity: 'client', again: true })).status, 409, 'and a retry never saves a row twice');
  ok(await p(`/api/ws/data/import/${imp.import.id}/accept`, {}));
  const d = ok(await p('/api/ws/data'));
  assert.equal(d.modules.find(m => m.key === 'clients').data.status, 'done');
  assert.deepEqual(d.modules.find(m => m.key === 'clients').gate, []);
  ok(await p('/api/ws/made/r', { app: 'clients', entity: 'client', values: { name: 'Delta' } }));
  // A second file updates Acme: new vs update is shown, and undo puts it back.
  const f2 = ok(await p('/api/ws/data/files', { name: 'clients.xlsx', kind: 'table', text: 'Name,Email\nAcme,new@acme.test\nZeta,z@z.test\n' })).file;
  assert.equal(f2.version, 2, 'same name is a new version');
  const pv2 = ok(await p('/api/ws/data/preview', { file: f2.id, app: 'clients', entity: 'client' }));
  assert.deepEqual([pv2.counts.new, pv2.counts.update], [1, 1]);
  const imp2 = ok(await p('/api/ws/data/import', { file: f2.id, app: 'clients', entity: 'client' })).import;
  const undo = ok(await p(`/api/ws/data/import/${imp2.id}/undo`, {}));
  assert.deepEqual([undo.removed, undo.restored], [1, 1]);
  const acme = (await store.wsList(id)).find(r => r.type === 'made' && r.values?.name === 'Acme');
  assert.equal(acme.values.email, 'ops@acme.test', 'the update was reversed');
  // An unreadable file: recorded for review before Rodo says so; the admin sees it in the queue.
  const bad = ok(await p('/api/ws/data/files', { name: 'empty.csv', kind: 'table', text: 'only a heading\n' })).file;
  const r = ok(await p('/api/ws/data/preview', { file: bad.id, app: 'clients', entity: 'client' }));
  assert.match(r.say, /I’ve sent it for review/);
  const a = await admin();
  const q = ok(await a('/api/admin/incidents')).incidents.filter(i => i.session_id === id);
  assert.equal(q.length, 2);
  const upd = ok(await a(`/api/admin/incidents/${encodeURIComponent(q[0].key)}`, { status: 'waiting_customer', reviewer: 'Sam', resolution: 'Please send the sheet with headings in row 1.' }));
  assert.equal(upd.incident.status, 'waiting_customer');
  assert.ok(ok(await p('/api/ws/notices')).notices.some(n => /corrected file/.test(n.title)), 'the owner is told');
  const dl = await fetch(`${base}/api/ws/data/files/${file.id}`, { headers: { Cookie: '' } });
  assert.equal(dl.status, 401);
});

test('ROD-036/037 the QA review: a critical issue keeps a module from live use; a missed need becomes a follow-up', async () => {
  const { p, id } = await ready();
  ok(await p('/api/ws/data/setup/clients', { mode: 'fresh' }));
  const a = await admin();
  const qa = ok(await a(`/api/admin/pilots/${id}/qa`));
  const req = qa.requirements[0];
  assert.equal((await a(`/api/admin/pilots/${id}/qa/${req.id}`, { state: 'issue', module: 'clients' })).status, 400, 'the cause is required');
  ok(await a(`/api/admin/pilots/${id}/qa/${req.id}`, { state: 'issue', module: 'clients', critical: true, cause: 'defect', note: 'KYC field missing' }));
  assert.equal((await p('/api/ws/made/r', { app: 'clients', entity: 'client', values: { name: 'X' } })).status, 404, 'not live while a critical issue is open');
  assert.match(ok(await p('/api/ws/made')).modules.find(m => m.key === 'clients').gate[0], /quality check/);
  ok(await a(`/api/admin/pilots/${id}/qa/${req.id}`, { state: 'issue', module: 'clients', critical: false, cause: 'missed_need', note: 'Which ID types do you accept?' }));
  ok(await p('/api/ws/made/r', { app: 'clients', entity: 'client', values: { name: 'X' } }));
  assert.ok((await store.wsList(id)).some(r => r.type === 'requirement' && r.source === 'qa' && r.status === 'proposed'), 'BaseLattice asks a targeted follow-up');
  assert.equal((await a(`/api/admin/pilots/${id}/qa/${req.id}`, { state: 'deferred' })).status, 409, 'a deferral needs the owner');
});

test('ROD-053/054/056 reports: clarified, computed from real records only, or tracked as a request', async () => {
  const { p } = await ready();
  for (const k of ['clients', 'subscriptions', 'contracts', 'notes']) ok(await p(`/api/ws/data/setup/${k}`, { mode: 'fresh' }));
  const acme = ok(await p('/api/ws/made/r', { app: 'clients', entity: 'client', values: { name: 'Acme' } })).record;
  ok(await p('/api/ws/made/r', { app: 'contracts', entity: 'contract', values: { title: 'A', client: acme.id, fee: 100 } }));
  ok(await p('/api/ws/made/r', { app: 'contracts', entity: 'contract', values: { title: 'B', client: acme.id } }));
  let r = ok(await p('/api/ws/reports/ask', { conv: 'abc123', messages: [{ role: 'me', text: 'something useful' }] }));
  assert.equal(r.done, false, 'BaseLattice asks first');
  r = ok(await p('/api/ws/reports/ask', { conv: 'abc124', messages: [{ role: 'me', text: 'Contracts by client with total fee' }] }));
  assert.equal(r.done, true);
  const list = ok(await p('/api/ws/reports'));
  const res = list.reports[0].result;
  assert.equal(res.count, 2);
  assert.deepEqual(res.rows[0].group, 'Acme');
  assert.deepEqual(res.totals, [2, 100], 'a missing fee is not counted as zero');
  r = ok(await p('/api/ws/reports/ask', { conv: 'abc125', messages: [{ role: 'me', text: 'A sales forecast from QuickBooks' }] }));
  assert.equal(r.pending, true);
  assert.match(r.ref, /^CR-[A-Z0-9]{6}$/);
  assert.equal(ok(await p('/api/ws/reports')).reports.find(x => x.status === 'pending').ref, r.ref);
});

test('ROD-017/034/055 the owner picks BaseLattice, gets notices, and downloads everything without chat', async () => {
  const { p } = await ready();
  ok(await p('/api/ws/rodo-look', { character: 'cupcake', color: '#aa3366' }));
  assert.deepEqual(ok(await p('/api/ws')).profile.rodoLook, { character: 'cupcake', color: '#aa3366' });
  assert.equal((await p('/api/ws/rodo-look', { character: 'robot' })).status, 400);
  // The app shows this workspace's own Rodo: rodoLook wins, then the earlier Settings pick (rodoCharacter).
  let look = ok(await p('/api/pilot/rodo-theme'));
  assert.equal(look.character, 'cupcake'); assert.equal(look.color, '#aa3366'); assert.equal(look.mine, true);
  ok(await p('/api/ws/profile', { rodoCharacter: 'christmas' }));
  assert.equal(ok(await p('/api/pilot/rodo-theme')).character, 'cupcake', 'rodoLook wins');
  ok(await p('/api/ws/rodo-look', { character: null }));
  look = ok(await p('/api/pilot/rodo-theme'));
  assert.equal(look.character, 'christmas'); assert.equal(look.color, null);
  ok(await p('/api/ws/profile', { rodoCharacter: null }));
  assert.equal(ok(await p('/api/pilot/rodo-theme')).mine, undefined, 'no own pick: the team default');
  const n = ok(await p('/api/ws/notices'));
  assert.ok(n.notices.some(x => /designed/.test(x.title)), 'design finished is a notice');
  ok(await p('/api/ws/notices/read', {}));
  assert.equal(ok(await p('/api/ws/notices')).unread, 0);
  ok(await p('/api/ws/data/setup/clients', { mode: 'fresh' }));
  ok(await p('/api/ws/made/r', { app: 'clients', entity: 'client', values: { name: 'Acme, Ltd', kyc_done: true } }));
  const dls = ok(await p('/api/ws/downloads'));
  assert.ok(dls.lists.find(l => l.app === 'clients').count === 1);
  assert.ok(dls.documents.some(d => d.app === 'contracts'));
  ok(await p('/api/ws/notices/settings', { news: false }));
  assert.equal(ok(await p('/api/ws/news')).off, true, 'news can be turned off');
  const integ = ok(await p('/api/ws/data/setup/notes', { mode: 'integration', system: 'Notion' }));
  assert.equal(integ.data.status, 'integration');
  assert.match(integ.gate[0], /connection/);
});

test('changing a live module: instant goes live, test needs the owner’s preview approval, review goes to the team, discard keeps the current version', async () => {
  const { p, id } = await ready();
  let mods = ok(await p('/api/ws/made')).modules;
  const live = mods.find(m => m.status === 'ACTIVE');
  assert.ok(live, 'a live module');
  const recOf = async () => (await store.wsList(id)).find(r => r.type === 'made_module' && r.key === live.key);
  const withField = (hint, needs = []) => {
    const s = JSON.parse(JSON.stringify(live.spec));
    s.entities[0].fields.push({ key: 'passport_expiry', label: 'Passport expiry', type: 'date', required: false, list: false, options: [], ref: '', help: '' });
    return { ...s, level_hint: hint, needs };
  };
  const wait = async (spec, level, status) => { const rec = await recOf(); await store.wsUpdate(id, 'made_module', rec.id, { next: { version: (rec.version || 1) + 1, spec, decision: { level, reasons: ['x'] }, status } }, rec.revision); };

  // test level: the owner sees what changes, a direct apply is refused, approving after the preview switches it on
  await wait(withField(2), 'test', 'TEST_MODE');
  const seen = ok(await p('/api/ws/made')).modules.find(m => m.key === live.key);
  assert.ok(seen.next.changes.some(c => /Passport expiry/.test(c)), JSON.stringify(seen.next.changes));
  const v1 = (await recOf()).version || 1;
  ok(await p(`/api/ws/made/m/${live.key}/approve-update`, {}));
  let rec = await recOf();
  assert.equal(rec.version, v1 + 1);
  assert.equal(rec.next, null);
  assert.ok(rec.previous, 'the owner can go back');

  // review level: sent to the team; the live version keeps running; approval comes back, then it can be switched on
  await wait(withField(3, [{ capability: 'teleport', what: 'x', essential: true }]), 'review', 'REVIEW_REQUIRED');
  assert.equal((await p(`/api/ws/made/m/${live.key}/approve-update`, {})).status, 409);
  ok(await p(`/api/ws/made/m/${live.key}/request-update`, {}));
  rec = await recOf();
  assert.equal(rec.next.status, 'AWAITING_INTERNAL_REVIEW');
  assert.equal(rec.status, 'ACTIVE', 'the current version keeps working');
  const cr = await store.wsGet(id, 'change_request', rec.next.request.id);
  assert.match(cr.title, /^Change to /);
  await store.wsUpdate(id, 'change_request', cr.id, { status: 'accepted' }, cr.revision);
  const after = ok(await p('/api/ws/made')).modules.find(m => m.key === live.key);
  assert.equal(after.next.status, 'APPROVED');
  ok(await p(`/api/ws/made/m/${live.key}/apply-update`, {}));
  assert.equal((await recOf()).next, null);

  // discard
  await wait(withField(2), 'test', 'TEST_MODE');
  const before = (await recOf()).version;
  ok(await p(`/api/ws/made/m/${live.key}/discard-update`, {}));
  rec = await recOf();
  assert.equal(rec.next, null);
  assert.equal(rec.version, before);
});
