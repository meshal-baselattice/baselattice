/* Rodo's requirements interview ("Your system"): tiny core on day one, Rodo's expert read, the kind of
   system, topic-by-topic questions with sample files, proposed requirements checked one by one, then sent.
   Mock AI, in-memory store. */
import { test } from 'node:test';
import assert from 'node:assert/strict';

Object.assign(process.env, {
  AWS_LAMBDA_FUNCTION_NAME: 'baselattice-requirements-test', AI_MODE: 'mock', TABLE_NAME: '', WORKER_FUNCTION: '', MAIL_FROM: '',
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

test('day one opens with no modules assumed; BaseLattice reads the business, the owner picks the system, and the interview notes proposed requirements', async () => {
  const { p, id } = await pilotClient();
  const s = ok(await setup(p));
  assert.deepEqual(s.profile.modules, [], 'no business modules are assumed; BaseLattice works them out');
  assert.match((await p('/api/assistant')).body.messages[0].content, /One at a time/);

  let v = ok(await p('/api/ws/interview'));
  assert.equal(v.status, 'new');
  assert.equal((await p('/api/ws/interview/kind', { kinds: ['erp'] })).status, 409, 'the read comes first');
  v = ok(await p('/api/ws/interview/start', {}));
  assert.equal(v.status, 'kind');
  assert.ok(v.read.text.startsWith('From our first talk'));
  assert.ok(v.systems.erp && v.systems.pa);
  assert.equal(ok(await p('/api/ws/interview/start', {})).status, 'kind', 'read once');
  assert.equal((await p('/api/ws/interview/kind', { kinds: [] })).status, 400);

  v = ok(await p('/api/ws/interview/kind', { kinds: ['erp'] }));
  assert.equal(v.status, 'asking');
  assert.deepEqual(v.topics.map(t => t.label), ['Products and stock', 'How you sell', 'Buying from suppliers', 'Invoices and getting paid', 'Reports and daily numbers', 'Team and access', 'Where your records live today', 'When something goes wrong', 'What you will ask BaseLattice', 'Sample files and data to bring in'], 'every business also gets data, risks and everyday questions (ROD-022/027/028)');
  assert.equal(v.topics[0].current, true);
  assert.equal(v.turns.at(-2).role, 'owner');
  assert.equal(v.turns.at(-1).role, 'rodo');
  assert.ok(v.turns.at(-1).options.length, 'tap answers');

  v = ok(await p('/api/ws/interview/answer', { text: 'About 210 toys in one warehouse' }));
  assert.equal(v.requirements.length, 1);
  assert.equal(v.requirements[0].status, 'proposed');
  assert.equal(v.requirements[0].module, 'catalog');
  let j = ok(await p('/api/ws/journey'));
  assert.equal(j.requirements.total, 0, 'proposed items are not agreed yet');
  assert.equal(j.requirements.proposed, 1);
  assert.equal(j.interview.status, 'asking');

  v = ok(await p('/api/ws/interview/answer', { text: 'Joseph counts every Thursday' }));
  assert.equal(v.topics[0].done, true, 'enough on this topic');
  assert.equal(v.topics[1].current, true);
  v = ok(await p('/api/ws/interview/answer', { skip: true }));
  assert.equal(v.topics[1].done, true);
  assert.equal(v.requirements.length, 2, 'skipping notes nothing');

  // A sample file: a PDF is read as it is; a spreadsheet as CSV text.
  assert.equal((await p('/api/ws/interview/answer', { text: 'x', file: { name: 'a.pdf', kind: 'pdf', data: 'bm90IGEgcGRm' } })).status, 400, 'not a PDF');
  v = ok(await p('/api/ws/interview/answer', { text: 'Our price list', file: { name: 'Price list.csv', kind: 'table', text: 'code,name,cost\nT1,Truck,12\nT2,Doll,9' } }));
  assert.equal(v.turns.at(-2).file.name, 'Price list.csv');
  assert.match(v.turns.at(-1).text, /2 rows/);
  assert.ok(v.requirements.some(r => r.kind === 'file' && /Price list/.test(r.title)));
  v = ok(await p('/api/ws/interview/answer', { text: 'Invoice PDF', file: { name: 'INV-0412.pdf', kind: 'pdf', data: 'JVBERi0xLjQK' } }));
  assert.ok(v.requirements.some(r => r.title === 'Bulk import from INV-0412.pdf'));

  // The owner checks each one; then sends.
  assert.equal((await p('/api/ws/journey/submit', {})).status, 400, 'nothing agreed yet');
  v = ok(await p('/api/ws/interview/review', {}));
  assert.equal(v.status, 'review');
  const [first, second, ...rest] = v.requirements;
  ok(await p(`/api/ws/r/requirement/${first.id}`, { status: 'agreed', revision: first.revision }));
  ok(await p(`/api/ws/r/requirement/${second.id}`, { status: 'removed', revision: second.revision }));
  for (const r of rest) ok(await p(`/api/ws/r/requirement/${r.id}`, { status: 'agreed', revision: r.revision }));
  j = ok(await p('/api/ws/journey'));
  assert.equal(j.requirements.total, v.requirements.length - 1);
  assert.equal(j.requirements.proposed, 0);
  v = ok(await p('/api/ws/interview/resume', {}));
  assert.equal(v.status, 'asking', 'add something else');
  ok(await p('/api/ws/interview/review', {}));
  j = ok(await p('/api/ws/journey/submit', {}));
  assert.equal(j.journey.stage, 'submitted');
  assert.equal(j.interview.status, 'sent');
  assert.equal((await p('/api/ws/interview/resume', {})).status, 409, 'sent');

  // When the team marks it ready and the owner starts, the agreed modules switch on.
  await setJourneyStage(id, { stage: 'preparing', estimateReadyBy: '2027-01-10' });
  await setJourneyStage(id, { stage: 'ready' });
  ok(await p('/api/ws/journey/start', {}));
  const profile = await store.wsProfile(id);
  const agreedModules = (await store.wsList(id)).filter(r => r.type === 'requirement' && r.status === 'agreed' && r.module).map(r => r.module);
  assert.ok(agreedModules.length && agreedModules.every(m => profile.modules.includes(m)), 'the modules the owner agreed switch on');
});

test('the interview walks every topic to the review, and "not sure" takes BaseLattice’s pick', async () => {
  const { p } = await pilotClient();
  ok(await setup(p));
  ok(await p('/api/ws/interview/start', {}));
  let v = ok(await p('/api/ws/interview/kind', { kinds: ['unsure'] }));
  assert.equal(v.kinds.length, 1);
  assert.match(v.turns[0].text, /^Not sure/);
  for (let i = 0; i < 30 && v.status === 'asking'; i++) v = ok(await p('/api/ws/interview/answer', { skip: true }));
  assert.equal(v.status, 'review', 'all topics covered');
  assert.equal((await p('/api/ws/interview/answer', { text: 'more' })).status, 409);
});

test('several systems share the reports, team and files topics once', async () => {
  const { topicsFor } = await import('../server/requirements.js');
  const keys = topicsFor(['erp', 'crm']).map(t => t.key);
  assert.equal(keys.filter(k => k === 'reports').length, 1);
  assert.deepEqual(keys.slice(-3), ['reports', 'team', 'files']);
  assert.ok(keys.includes('crm-leads') && keys.includes('erp-products'));
});

test('BaseLattice only picks a kind of system when one clearly fits; otherwise no pick and an open interview', async () => {
  const { pickByRules } = await import('../server/requirements.js');
  assert.equal(pickByRules('We hold stock in a warehouse and sell to shops'), 'erp');
  assert.equal(pickByRules('We build software for startups and bill them monthly by usage'), null);
  const { p } = await pilotClient();
  ok(await setup(p));
  let v = ok(await p('/api/ws/interview/start', {}));
  if (!v.read.pick) {
    v = ok(await p('/api/ws/interview/kind', { kinds: ['unsure'] }));
    assert.deepEqual(v.kinds, []);
    assert.equal(v.topics[0].key, 'needs');
  }
});

test('the owner can start the interview again: unchecked notes are set aside, agreed ones stay', async () => {
  const { p, id } = await pilotClient();
  ok(await setup(p));
  ok(await p('/api/ws/interview/start', {}));
  let v = ok(await p('/api/ws/interview/kind', { kinds: ['erp'] }));
  v = ok(await p('/api/ws/interview/answer', { text: 'About 210 toys in one warehouse' }));
  v = ok(await p('/api/ws/interview/answer', { text: 'Joseph counts every Thursday' }));
  assert.ok(v.requirements.length >= 2);
  const keep = v.requirements[0];
  ok(await p(`/api/ws/r/requirement/${encodeURIComponent(keep.id)}`, { status: 'agreed', revision: keep.revision }));

  v = ok(await p('/api/ws/interview/restart', {}));
  assert.equal(v.status, 'new');
  assert.deepEqual(v.topics, []);
  assert.deepEqual(v.turns, []);
  const left = v.requirements.filter(r => r.status !== 'removed');
  assert.deepEqual(left.map(r => r.id), [keep.id], 'only the agreed one stays');
  const all = (await store.wsList(id)).filter(r => r.type === 'requirement');
  assert.ok(all.length >= 2, 'set-aside notes are kept as history, not deleted');
  assert.equal(ok(await p('/api/ws/interview/start', {})).status, 'kind', 'BaseLattice reads the business again');
});

test('notes BaseLattice sets aside before the check show their reason and can be put back', async () => {
  const { p, id } = await pilotClient();
  ok(await setup(p));
  ok(await p('/api/ws/interview/start', {}));
  ok(await p('/api/ws/interview/kind', { kinds: ['erp'] }));
  ok(await p('/api/ws/interview/answer', { text: 'About 210 toys in one warehouse' }));
  let v = ok(await p('/api/ws/interview/answer', { text: 'Joseph counts every Thursday' }));
  const r = v.requirements[0];
  await store.wsUpdate(id, 'requirement', r.id, { status: 'removed', aside: 'This is about your client’s shop, not your business.' }, r.revision);
  v = ok(await p('/api/ws/interview/review', {}));
  assert.equal(v.status, 'review');
  const a = v.requirements.find(x => x.id === r.id);
  assert.equal(a.status, 'removed');
  assert.match(a.aside, /client/);
  assert.ok(v.requirements.filter(x => x.status === 'proposed').every(x => x.why), 'BaseLattice gives its view on every note it keeps');
  const back = ok(await p(`/api/ws/r/requirement/${encodeURIComponent(r.id)}`, { status: 'proposed', aside: '', revision: a.revision })).record;
  assert.equal(back.status, 'proposed');
  assert.equal(back.aside || '', '');
});

test('with many notes, BaseLattice checks them in batches and every kept note gets its view (15 Dec 2026: 74 notes timed out)', async () => {
  const { p, id } = await pilotClient();
  ok(await setup(p));
  ok(await p('/api/ws/interview/start', {}));
  ok(await p('/api/ws/interview/kind', { kinds: ['erp'] }));
  ok(await p('/api/ws/interview/answer', { text: 'About 210 toys in one warehouse' }));
  for (let i = 0; i < 40; i++) await store.wsCreate(id, { type: 'requirement', kind: 'module', title: `Extra note ${i}`, details: 'x', module: '', status: 'proposed', source: 'interview' });
  const v = ok(await p('/api/ws/interview/review', {}));
  assert.equal(v.status, 'review');
  const kept = v.requirements.filter(x => x.status === 'proposed');
  assert.ok(kept.length > 30);
  assert.ok(kept.every(x => x.why), 'every batch was checked');
});

test('long replies are cut at a sentence or a word, never mid-word', async () => {
  const { clipWhole } = await import('../server/requirements.js');
  assert.equal(clipWhole('Short.', 50), 'Short.');
  assert.equal(clipWhole('One sentence here. Two sentence here that runs on and on.', 30), 'One sentence here.');
  const cut = clipWhole('(4) Recipe-based stock use when a hamper is built and more words', 30);
  assert.ok(cut.endsWith('…') && !/stock u…$/.test(cut), cut);
});

/* 17 Dec 2026: the check page listed 7 kinds while the interview notes 11, so rules, data sources and
   integrations were never shown for checking and stayed unchecked. Every kind must be shown. */
test('the check page shows every kind of requirement the interview notes', async () => {
  const fs = await import('node:fs');
  const server = fs.readFileSync(new URL('../server/requirements.js', import.meta.url), 'utf8');
  const page = fs.readFileSync(new URL('../public/app/assets/requirements.js', import.meta.url), 'utf8');
  const list = src => JSON.parse(src.replace(/'/g, '"'));
  const kinds = list(server.match(/const REQ_KINDS = (\[[^\]]+\])/)[1]);
  const order = list(page.match(/const KIND_ORDER = (\[[^\]]+\])/)[1]);
  for (const k of kinds) {
    assert.ok(order.includes(k), `${k} is not shown for checking`);
    assert.match(page.match(/const KIND_LABEL = \{[^}]+\}/)[0], new RegExp(`\\b${k}:`), `${k} has no group name`);
    assert.match(page.match(/const KIND_ONE = \{[^}]+\}/)[0], new RegExp(`\\b${k}:`), `${k} has no card name`);
  }
});
