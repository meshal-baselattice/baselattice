/* Modules Rodo designs for the business (made.js): the design is checked, switched on, and records are
   saved against it. Mock AI, in-memory store. */
import { test } from 'node:test';
import assert from 'node:assert/strict';

Object.assign(process.env, {
  AWS_LAMBDA_FUNCTION_NAME: 'baselattice-made-test', AI_MODE: 'mock', TABLE_NAME: '', WORKER_FUNCTION: '', MAIL_FROM: '',
  ADMIN_PASSWORD: 'assistant-test-admin-password', SESSION_SECRET: 'a'.repeat(40), PUBLIC_URL: 'http://localhost', GTM_ID: '', META_PIXEL_ID: '',
  ASSISTANT_CREDITS: '3',
});
const { app } = await import('../server/app.js');
// A workspace made before 21 Dec 2026 (plan review, setup form, requirements interview); open-workspace.test.js covers the new way.
(await import('../server/open-workspace.js')).straight.on = false;
const store = await import('../server/store.js');
const { setJourneyStage, journeyOf } = await import('../server/journey.js');
const server = app.listen(0, '127.0.0.1');
server.keepAliveTimeout = 60000; // a busy machine can take over 5 s to build a big file: the idle connection must not close meanwhile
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
  req.jar = jar;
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

test('a design is checked strictly: unknown types, broken links and bad blocks never get through', () => {
  const d = designSpec({ intro: 'x', cannot: [{ need: 'E-signatures', why: 'needs a signing step' }], modules: [
    { key: 'Clients!', name: 'Clients', purpose: 'p', icon: 'rocket', why: '', entities: [
      { key: 'client', base: 'party', role: 'vendorish', name: 'Client', plural: 'Clients', intro: '', empty: '', add: '', title: 'nope', fields: [
        { key: 'name', label: '<b>Name</b>', type: 'text', required: true, list: true, options: [], ref: '', help: '' },
        { key: 'run', label: 'Script', type: 'javascript', required: false, list: false, options: [], ref: '', help: '' },
        { key: 'tier', label: 'Tier', type: 'select', required: false, list: false, options: ['Only one'], ref: '', help: '' },
        { key: 'owner', label: 'Owner', type: 'ref', required: false, list: false, options: [], ref: 'ghost.thing', help: '' },
        { key: 'starts', label: 'Starts', type: 'date', required: false, list: false, options: [], ref: '', help: '' }],
        period: { on: true, start: 'starts', end: 'starts', soon_days: 900, active: '', soon: '', ended: '' }, due: { on: true, field: 'name', done: '', label: '' }, document: { on: true, name: '', template: '' } }] }] });
  assert.equal(d.modules.length, 1);
  const m = d.modules[0], e = m.entities[0];
  assert.equal(m.key, 'clients');
  assert.equal(m.icon, 'box', 'unknown icon falls back');
  assert.equal(e.base, 'party');
  assert.equal(e.role, 'customer', 'unknown role falls back to the base default');
  assert.deepEqual(e.fields.map(f => f.key), ['name', 'owner', 'starts'], 'unknown type and a one-option choice are dropped');
  assert.equal(e.fields[0].label, '<b>Name</b>', 'kept as text; the page escapes it');
  assert.equal(e.fields.find(f => f.key === 'owner').type, 'text', 'a link to nothing becomes text');
  assert.equal(e.title, 'name');
  assert.equal(e.period, null, 'start and end must be two date fields');
  assert.equal(e.due, null, 'due needs a date field');
  assert.equal(e.document, null, 'a document needs a template');
  assert.equal(d.cannot[0].need, 'E-signatures');
});

const mod = (o = {}) => designSpec({ intro: '', cannot: [], modules: [{ key: 'notes', name: 'Notes', purpose: 'p', icon: 'note', why: '', needs: [], level_hint: 1, entities: [
  { key: 'note', base: 'note', role: 'note', name: 'Note', plural: 'Notes', intro: '', empty: '', add: '', title: 'title', fields: [{ key: 'title', label: 'Title', type: 'text', required: true, list: true, options: [], ref: '', help: '' }],
    period: { on: false }, due: { on: false }, document: { on: false } }], ...o }] }).modules[0];

test('the policy decides, not the AI: unknown or unpriced capabilities always need review', () => {
  const plain = mod();
  assert.equal(decide(plain, { smoke: smokeTest(plain) }).level, 'instant');
  assert.equal(decide(mod({ level_hint: 1, needs: [{ capability: 'ai_generation', what: 'videos', essential: true }] }), { smoke: { ok: true } }).level, 'review', 'a hint of 1 cannot lower it');
  assert.equal(decide(mod({ level_hint: 3 }), { smoke: { ok: true } }).level, 'instant', 'a hint of 3 is recorded, not used');
  assert.equal(decide(mod({ needs: [{ capability: 'teleport', what: 'x', essential: true }] }), { smoke: { ok: true } }).level, 'review', 'unknown capability');
  assert.equal(judgeCapability('teleport').state, 'unsupported');
  assert.equal(decide(mod({ needs: [{ capability: 'reminders', what: 'x', essential: true }] }), { smoke: { ok: true } }).level, 'review', 'reminders are not wired yet, so they cannot be promised');
  assert.equal(decide(mod(), { smoke: { ok: true }, conflict: 'Another module is already called Notes.' }).level, 'review', 'a clash is a hard stop');
  assert.equal(decide(plain, { smoke: { ok: false, why: 'x' } }).level, 'test', 'a failed smoke test never goes live by itself');
  assert.equal(decide(plain, {}).level, 'test', 'untested is not instant');
  const held = decide(mod({ needs: [{ capability: 'social_publish', what: 'publish', essential: false }] }), { smoke: { ok: true } });
  assert.equal(held.level, 'instant', 'a non-essential feature does not hold the module back');
  assert.deepEqual(held.features.map(f => [f.capability, f.active, f.level]), [['social_publish', false, 'review']]);
  const d = decide(mod({ needs: [{ capability: 'payments', what: 'x', essential: true }] }), { smoke: { ok: true } });
  assert.ok(d.checks.find(c => c.id === 'cost' && !c.ok), 'metered cost fails the cost check');
  assert.equal(decide(mod(), { smoke: { ok: true } }).registry, decide(mod(), { smoke: { ok: true } }).registry);
});

test('the smoke test catches a document that mentions fields that do not exist', () => {
  const m = mod();
  m.entities[0].document = { name: 'Letter', template: 'Hello {{title}} {{missing}}' };
  const r = smokeTest(m);
  assert.equal(r.ok, false);
  assert.match(r.why, /missing/);
  assert.ok(!TRANSITIONS.RETIRED.length, 'retired is final');
});

test('BaseLattice designs the modules; the policy switches on the simple ones and holds the rest', async () => {
  const { p, id } = await pilotClient();
  ok(await setup(p));
  assert.equal((await p('/api/ws/made/design', {})).status, 409, 'requirements first');
  await store.wsCreate(id, { type: 'requirement', kind: 'module', title: 'Clients with KYC', details: 'x', module: '', status: 'agreed', source: 'interview' });

  let v = ok(await p('/api/ws/made/design', {}));
  const by = k => v.modules.find(m => m.key === k);
  assert.equal(by('clients').status, 'ACTIVE', 'level 1 switches on by itself');
  assert.deepEqual(by('clients').history.map(h => h.to), ['READY', 'ACTIVE']);
  assert.equal(by('subscriptions').status, 'ACTIVE', 'dates and ending soon are tested blocks');
  assert.deepEqual(by('subscriptions').features.map(f => [f.capability, f.active]), [['reminders', false]], 'reminders are held back, not promised');
  assert.equal(by('contracts').status, 'ACTIVE');
  assert.deepEqual(by('contracts').features.map(f => [f.capability, f.active]), [['esign', false]], 'e-signing is held back on its own');
  assert.ok(v.cannot.length);
  assert.deepEqual(ok(await p('/api/ws')).profile.modules, [], 'built-in modules without records are switched off');
  // New modules ask how their existing data comes in before live use (ROD-038).
  assert.deepEqual(by('clients').gate, ['Choose how your existing data comes in.']);
  assert.equal((await p('/api/ws/made/r', { app: 'clients', entity: 'client', values: { name: 'Early' } })).status, 404, 'not live before the data setup');
  for (const k of ['clients', 'subscriptions', 'contracts', 'notes']) ok(await p(`/api/ws/data/setup/${k}`, { mode: 'fresh' }));

  const acme = ok(await p('/api/ws/made/r', { app: 'clients', entity: 'client', values: { name: 'Acme', email: 'ops@acme.test', kyc_done: true } })).record;
  assert.equal(acme.type, 'made');
  assert.equal(acme.base, 'party');
  assert.equal(acme.role, 'customer');
  assert.equal(acme.sandbox, undefined);
  assert.equal((await p('/api/ws/made/r', { app: 'clients', entity: 'client', values: { email: 'x@y.test' } })).status, 400, 'name is needed');
  assert.equal((await p('/api/ws/made/r', { app: 'clients', entity: 'client', values: { name: 'B', email: 'not-an-email' } })).status, 400);
  assert.equal((await p('/api/ws/made/r', { app: 'clients', entity: 'client', values: { name: 'B', secret: 1 } })).status, 400, 'unknown field');

  // A preview keeps only sample (sandbox) records, which go when it is approved. (Fixture: put Subscriptions in test mode.)
  const subRec = (await store.wsList(id)).find(r => r.type === 'made_module' && r.key === 'subscriptions');
  await store.wsUpdate(id, 'made_module', subRec.id, { status: 'TEST_MODE' }, subRec.revision);
  const trial = ok(await p('/api/ws/made/r', { app: 'subscriptions', entity: 'subscription', values: { client: acme.id, plan: 'Starter', starts: '2027-01-01', ends: '2027-04-01' } })).record;
  assert.equal(trial.sandbox, true, 'records in a preview are sandbox records');
  v = ok(await p('/api/ws/made/m/subscriptions/sample', {}));
  assert.equal(by('subscriptions').status, 'TESTING');
  assert.ok((await store.wsList(id)).filter(r => r.type === 'made' && r.sandbox).length >= 3);
  assert.equal((await p('/api/ws/made/m/clients/approve', {})).status, 409, 'only a preview is approved');
  v = ok(await p('/api/ws/made/m/subscriptions/approve', {}));
  assert.equal(by('subscriptions').status, 'ACTIVE');
  assert.equal((await store.wsList(id)).filter(r => r.type === 'made' && r.sandbox && !r.locked).length, 0, 'sample records are locked on activation');
  assert.ok((await store.wsList(id)).filter(r => r.type === 'made' && r.locked).length >= 3, 'and kept read-only (ROD-049)');

  const bad = await p('/api/ws/made/r', { app: 'subscriptions', entity: 'subscription', values: { client: 'nope', plan: 'Starter', starts: '2027-01-01', ends: '2027-04-01' } });
  assert.equal(bad.status, 400, 'a link must point at a real client');
  const sub = ok(await p('/api/ws/made/r', { app: 'subscriptions', entity: 'subscription', values: { client: acme.id, plan: 'Starter', starts: '2027-01-01', ends: '2027-04-01' } })).record;
  assert.equal(sub.sandbox, undefined);
  const moved = ok(await p(`/api/ws/made/r/${sub.id}`, { values: { ends: '2027-05-01' }, revision: sub.revision })).record;
  assert.equal(moved.values.plan, 'Starter', 'other values stay');
  assert.equal((await p(`/api/ws/made/r/${sub.id}`, { values: { ends: '2027-06-01' }, revision: sub.revision })).status, 409, 'stale revision');
  assert.equal((await p(`/api/ws/made/r/${acme.id}/delete`, { revision: acme.revision })).status, 409, 'a client with a subscription cannot go');

  // Switch off and on; records stay. Retire is final.
  v = ok(await p('/api/ws/made/m/subscriptions/disable', {}));
  assert.equal(by('subscriptions').status, 'DISABLED');
  assert.equal((await p('/api/ws/made/r', { app: 'subscriptions', entity: 'subscription', values: { client: acme.id, plan: 'Starter', starts: '2027-01-01', ends: '2027-04-01' } })).status, 404, 'off means no new records');
  assert.equal((await p('/api/ws/made/m/subscriptions/rollback', {})).status, 409, 'nothing to roll back to');
  v = ok(await p('/api/ws/made/m/subscriptions/enable', {}));
  assert.equal(by('subscriptions').status, 'ACTIVE');
  assert.equal((await p('/api/ws/made/m/subscriptions/sample', {})).status, 409, 'no sample data in a live module');
  ok(await p(`/api/ws/made/r/${sub.id}/delete`, { revision: moved.revision }));
  ok(await p(`/api/ws/made/r/${acme.id}/delete`, { revision: acme.revision }));
  assert.ok(!(ok(await p('/api/ws'))).records.some(r => r.type === 'made' && !r.locked), 'only read-only trial records remain');
});

test('a redesign of a live module becomes a new version, and the owner can go back', async () => {
  const { p, id } = await pilotClient();
  ok(await setup(p));
  await store.wsCreate(id, { type: 'requirement', kind: 'module', title: 'Notes', details: 'x', module: '', status: 'agreed', source: 'interview' });
  ok(await p('/api/ws/made/design', {}));
  let v = ok(await p('/api/ws/made/design', { change: 'tidy my notes' }));
  const notes = v.modules.find(m => m.key === 'notes');
  assert.equal(notes.version, 2);
  assert.equal(notes.previous.version, 1);
  v = ok(await p('/api/ws/made/m/notes/rollback', {}));
  assert.equal(v.modules.find(m => m.key === 'notes').version, 1);
  // Optimistic locking: a stale write to the module record is refused.
  const rec = (await store.wsList(id)).find(r => r.type === 'made_module' && r.key === 'notes');
  await assert.rejects(store.wsUpdate(id, 'made_module', rec.id, { status: 'DISABLED' }, rec.revision - 1), store.WorkspaceConflict);
});

test('a module that needs review creates a request for the team, and nothing switches on', async () => {
  const { p, id } = await pilotClient();
  ok(await setup(p));
  await store.wsCreate(id, { type: 'requirement', kind: 'module', title: 'Product photos', details: 'x', module: '', status: 'agreed', source: 'interview' });
  let v = ok(await p('/api/ws/made/design', { change: 'Clean product image backgrounds for my shop' }));
  const studio = () => v.modules.find(m => m.key === 'image_studio');
  assert.equal(studio().status, 'REVIEW_REQUIRED');
  assert.ok(studio().decision.reasons.some(r => /not available|cost/i.test(r)));
  assert.equal((await p('/api/ws/made/r', { app: 'image_studio', entity: 'image', values: { product: 'Mug' } })).status, 404, 'no records while under review');
  assert.equal((await p('/api/ws/made/m/image_studio/sample', {})).status, 409);
  assert.equal((await store.wsList(id)).filter(r => r.type === 'change_request').length, 0, 'nothing is sent until the owner asks');
  v = ok(await p('/api/ws/made/m/image_studio/request', {}));
  assert.equal(studio().status, 'AWAITING_INTERNAL_REVIEW');
  const cr = (await store.wsList(id)).filter(r => r.type === 'change_request');
  assert.equal(cr.length, 1);
  assert.equal(studio().request.id, cr[0].id);
  assert.match(cr[0].details, /Editing images/);
  assert.equal((await p('/api/ws/made/m/image_studio/request', {})).status, 409, 'asked once');
  // The team approves in Admin; the module still waits until the platform supports what it needs.
  await store.wsUpdate(id, 'change_request', cr[0].id, { status: 'accepted' }, cr[0].revision);
  v = ok(await p('/api/ws/made'));
  assert.equal(studio().status, 'APPROVED');
  assert.equal((await p('/api/ws/made/m/image_studio/activate', {})).status, 409, 'approval cannot switch on what the platform cannot do');

  // A held feature (publishing) is asked for on its own; the planner itself is live.
  v = ok(await p('/api/ws/made/design', { change: 'schedule my instagram and youtube posts' }));
  const planner = v.modules.find(m => m.key === 'content_planner');
  assert.equal(planner.status, 'ACTIVE');
  v = ok(await p('/api/ws/made/m/content_planner/request', { capability: 'social_publish' }));
  assert.ok(v.modules.find(m => m.key === 'content_planner').features[0].requested);
  assert.equal((await store.wsList(id)).filter(r => r.type === 'change_request').length, 2);

  // Another workspace sees none of it.
  const other = await pilotClient();
  ok(await setup(other.p));
  assert.deepEqual(ok(await other.p('/api/ws/made')).modules, []);
  assert.equal((await other.p('/api/ws/made/m/content_planner/disable', {})).status, 404);
  assert.equal((await other.p('/api/ws/made/r', { app: 'content_planner', entity: 'post', values: { title: 'x', channel: 'Instagram', publish_on: '2027-01-01' } })).status, 404);
});

test('one module at a time: the owner’s request alone is enough to design, and BaseLattice fills a form without saving it', async () => {
  const { p, id } = await pilotClient();
  ok(await setup(p));
  const v = ok(await p('/api/ws/made'));
  assert.equal(v.steps.agreed, false);
  assert.equal((await p('/api/ws/made/design', {})).status, 409, 'nothing asked, nothing to design');
  const d = ok(await p('/api/ws/made/design', { change: 'clients with their KYC check' }));
  assert.ok(d.modules.length, 'designed from the request, with no interview first');
  for (const m of d.modules) ok(await p(`/api/ws/data/setup/${m.key}`, { mode: 'fresh' }));
  const before = (await store.wsList(id)).filter(r => r.type === 'made').length;
  const f = ok(await p('/api/ws/made/fill', { app: 'clients', entity: 'client', text: 'Acme Trading' }));
  assert.equal(f.values.name, 'Acme Trading');
  assert.ok(f.say);
  assert.equal((await store.wsList(id)).filter(r => r.type === 'made').length, before, 'filling never saves a record');
  assert.equal(f.change, undefined, 'a plain fill offers no change');
  // Asking the form for something it lacks: Rodo offers to change the module, never "ask someone else".
  const ch = ok(await p('/api/ws/made/fill', { app: 'clients', entity: 'client', text: 'I need a field for order count and a weight-based price' }));
  assert.match(ch.change, /^Change .+: I need a field for order count/);
  assert.deepEqual(ch.values, {});
  assert.equal((await p('/api/ws/made/fill', { app: 'clients', entity: 'client', text: '' })).status, 400);
  assert.equal((await p('/api/ws/made/fill', { app: 'nope', entity: 'x', text: 'hi' })).status, 404);
});

/* A tiny .xlsx (a zip of XML parts) built here, so the Excel reader is tested without a sample file. */
async function xlsx(rows) {
  const zlib = await import('node:zlib');
  const strings = [...new Set(rows.flat())];
  const parts = {
    'xl/sharedStrings.xml': `<?xml version="1.0"?><sst>${strings.map(v => `<si><t>${v.replace(/&/g, '&amp;')}</t></si>`).join('')}</sst>`,
    'xl/worksheets/sheet1.xml': `<?xml version="1.0"?><worksheet><sheetData>${rows.map((r, i) => `<row r="${i + 1}">${r.map((v, j) => `<c r="${String.fromCharCode(65 + j)}${i + 1}" t="s"><v>${strings.indexOf(v)}</v></c>`).join('')}</row>`).join('')}</sheetData></worksheet>`,
  };
  const locals = [], centrals = [];
  let off = 0;
  for (const [name, xml] of Object.entries(parts)) {
    const n = Buffer.from(name), data = zlib.deflateRawSync(Buffer.from(xml));
    const lh = Buffer.alloc(30); lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(8, 8); lh.writeUInt32LE(data.length, 18); lh.writeUInt16LE(n.length, 26);
    const ch = Buffer.alloc(46); ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(8, 10); ch.writeUInt32LE(data.length, 20); ch.writeUInt16LE(n.length, 28); ch.writeUInt32LE(off, 42);
    locals.push(lh, n, data); centrals.push(ch, n); off += 30 + n.length + data.length;
  }
  const cd = Buffer.concat(centrals), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(Object.keys(parts).length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...locals, cd, end]).toString('base64');
}

test('any file goes into a list: Excel without AI, a photo read by BaseLattice, and BaseLattice answers a list with Import', async () => {
  const { p, id } = await pilotClient();
  ok(await setup(p));
  const d = ok(await p('/api/ws/made/design', { change: 'clients with their KYC check' }));
  for (const m of d.modules) ok(await p(`/api/ws/data/setup/${m.key}`, { mode: 'fresh' }));
  // Excel, as it is: becomes a table file, then the usual preview and import.
  const x = ok(await p('/api/ws/data/convert', { app: 'clients', entity: 'client', kind: 'xlsx', name: 'Clients.xlsx', data: await xlsx([['Name', 'City'], ['Al Noor Cafe', 'Dubai'], ['Sara & Co', 'Doha']]) }));
  assert.equal(x.rows, 2);
  const pv = ok(await p('/api/ws/data/preview', { app: 'clients', entity: 'client', file: x.file.id }));
  assert.equal(pv.counts.new, 2, 'both rows are new');
  const im = ok(await p('/api/ws/data/import', { app: 'clients', entity: 'client', file: x.file.id, mapping: pv.mapping }));
  assert.equal(im.import.counts.saved, 2);
  // A photo: Rodo reads it into the list's own columns (canned here).
  const ph = ok(await p('/api/ws/data/convert', { app: 'clients', entity: 'client', kind: 'image', name: 'book.jpg', mediaType: 'image/jpeg', data: Buffer.from('jpeg').toString('base64') }));
  assert.equal(ph.rows, 1);
  assert.equal((await p('/api/ws/data/convert', { app: 'clients', entity: 'client', kind: 'xlsx', name: 'x.xlsx', data: Buffer.from('not a zip').toString('base64') })).status, 400);
  assert.equal((await p('/api/ws/data/convert', { app: 'nope', entity: 'x', kind: 'image', data: 'AAAA' })).status, 404);
  // In the chat: a list for a module comes back with Import, not one card per row. Excel works there too.
  await store.grantAssistantCredits(id, 20, 3);
  const chat = ok(await p('/api/assistant', { text: 'Add these clients please', file: { kind: 'xlsx', name: 'Clients.xlsx', data: await xlsx([['Name'], ['Blue Bay']]) } }));
  const last = chat.messages.at(-1);
  assert.deepEqual({ app: last.importTo?.app, entity: last.importTo?.entity }, { app: 'clients', entity: 'client' });
  assert.equal(last.actions.length, 0);
});

test('a long Excel file comes in parts, said plainly, and a file over 64 KB is accepted (B05, B33)', async () => {
  const { p } = await pilotClient();
  ok(await setup(p));
  const d = ok(await p('/api/ws/made/design', { change: 'clients with their KYC check' }));
  for (const m of d.modules) ok(await p(`/api/ws/data/setup/${m.key}`, { mode: 'fresh' }));
  const crypto = await import('node:crypto');
  const rows = [['Name', 'City'], ...Array.from({ length: 6200 }, (_, i) => [`Client ${i + 1} ${crypto.randomBytes(6).toString('hex')}`, crypto.randomBytes(5).toString('hex')])];
  const data = await xlsx(rows);
  assert.ok(data.length > 64000, `bigger than the old 64 KB request limit (${data.length})`);
  const one = ok(await p('/api/ws/data/convert', { app: 'clients', entity: 'client', kind: 'xlsx', name: 'Clients.xlsx', data }));
  assert.deepEqual(one.part, { from: 0, to: 5000, total: 6200 });
  assert.equal(one.rows, 5000);
  assert.match(one.say, /This file has 6,200 rows\. These are rows 1 to 5,000/);
  const two = ok(await p('/api/ws/data/convert', { app: 'clients', entity: 'client', kind: 'xlsx', name: 'Clients.xlsx', data, from: 5000 }));
  assert.deepEqual(two.part, { from: 5000, to: 6200, total: 6200 });
  assert.equal(two.rows, 1200);
  assert.match(two.file.name, /rows 5001-6200/);
  assert.match(two.say, /last rows of the file, 5,001 to 6,200/);
  assert.equal((await p('/api/ws/data/convert', { app: 'clients', entity: 'client', kind: 'xlsx', name: 'Clients.xlsx', data, from: 6200 })).status, 400, 'nothing left: said, not an empty import');
});

test('a review request is recorded once, however many times it is sent', async () => {
  const { p, id } = await pilotClient();
  ok(await setup(p));
  await store.wsCreate(id, { type: 'requirement', kind: 'module', title: 'Photos', details: 'x', module: '', status: 'agreed', source: 'interview' });
  ok(await p('/api/ws/made/design', { change: 'product photo backgrounds' }));
  const sent = await Promise.all([p('/api/ws/made/m/image_studio/request', {}), p('/api/ws/made/m/image_studio/request', {}), p('/api/ws/made/m/image_studio/request', {})]);
  assert.ok(sent.some(r => r.status === 200));
  assert.equal((await store.wsList(id)).filter(r => r.type === 'change_request').length, 1, 'no duplicate requests from a double click');
});

test('tiles, document colour and the spreadsheet export are tested blocks', () => {
  const d = designSpec({ intro: '', cannot: [], modules: [{ key: 'sales', name: 'Sales', purpose: 'p', icon: 'money', why: '', needs: [], level_hint: 1, entities: [
    { key: 'sale', base: 'order', role: 'sale', name: 'Sale', plural: 'Sales', intro: '', empty: '', add: '', title: 'ref', fields: [
      { key: 'ref', label: 'Ref', type: 'text', required: true, list: true, options: [], ref: '', help: '' },
      { key: 'amount', label: 'Amount', type: 'money', required: true, list: true, options: [], ref: '', help: '' },
      { key: 'paid', label: 'Paid', type: 'yesno', required: false, list: true, options: [], ref: '', help: '' }],
      period: { on: false }, due: { on: false }, document: { on: true, name: 'Receipt', template: '# {{ref}}\n\n{{amount}}', color: '#C0392B' },
      tiles: [{ label: 'Unpaid', kind: 'sum', field: 'amount', where_field: 'paid', where_value: 'no' }, { label: 'Bad', kind: 'sum', field: 'ref', where_field: '', where_value: '' }, { label: 'All', kind: 'count', field: '', where_field: '', where_value: '' }] }] }] }).modules[0];
  const e = d.entities[0];
  assert.deepEqual(e.tiles, [{ label: 'Unpaid', kind: 'sum', field: 'amount', where_field: 'paid', where_value: 'no' }, { label: 'All', kind: 'count' }], 'a sum of a text field is dropped');
  assert.equal(e.document.color, '#c0392b');
  const r = decide(d, { smoke: smokeTest(d) });
  assert.equal(r.level, 'instant', 'red headings and totals switch on by themselves');
});

test('the design runs as a job: the page can follow it, a second click joins it, and a dead job can be retried', async () => {
  const { p, id } = await pilotClient();
  ok(await setup(p));
  await store.wsCreate(id, { type: 'requirement', kind: 'module', title: 'Notes', details: 'x', module: '', status: 'agreed', source: 'interview' });
  // As the worker would see it: the job is recorded first, then run.
  await store.wsSaveProfile(id, { madeJob: { id: 'job1', status: 'running', change: '', started_at: new Date().toISOString() } });
  let v = ok(await p('/api/ws/made'));
  assert.equal(v.job.status, 'running');
  v = ok(await p('/api/ws/made/design', {}));
  assert.equal(v.job.id, 'job1', 'a second click joins the running job');
  await runMadeDesign(id, 'job1');
  v = ok(await p('/api/ws/made'));
  assert.equal(v.job.status, 'done');
  assert.ok(v.modules.length >= 3);
  await runMadeDesign(id, 'job1'); // a retried worker event does nothing twice
  assert.equal(ok(await p('/api/ws/made')).modules.length, v.modules.length);
  await store.wsSaveProfile(id, { madeJob: { id: 'job2', status: 'running', change: '', started_at: new Date(Date.now() - 7 * 60e3).toISOString() } });
  v = ok(await p('/api/ws/made'));
  assert.equal(v.job.status, 'done', 'the dead job started once more by itself (28 Dec 2026)');
  // Dead a second time, or right after another restart: it has failed, and the owner can try again.
  await store.wsSaveProfile(id, { madeJob: { id: 'job2', status: 'running', revived: true, change: '', started_at: new Date(Date.now() - 7 * 60e3).toISOString() } });
  v = ok(await p('/api/ws/made'));
  assert.equal(v.job.status, 'failed');
  assert.match(v.job.error, /too long/);
  v = ok(await p('/api/ws/made/design', { change: 'tidy my notes' }));
  assert.notEqual(v.job.id, 'job2', 'a dead job does not block a new one');
  assert.equal(v.job.status, 'done');
});

test('asking for a feature that is not set up: BaseLattice asks, then notes it once for the team', async () => {
  const { p, id } = await pilotClient();
  ok(await setup(p));
  const base = { key: 'products', label: 'Products', conv: 'abc12345' };
  let r = ok(await p('/api/ws/made/ask', { ...base, messages: [] }));
  assert.match(r.reply, /Products/);
  assert.equal(r.done, false);
  const msgs = [{ role: 'rodo', text: r.reply }, { role: 'me', text: 'To list the plans I sell' }];
  r = ok(await p('/api/ws/made/ask', { ...base, messages: msgs }));
  assert.equal(r.done, false, 'one more question first');
  msgs.push({ role: 'rodo', text: r.reply }, { role: 'me', text: 'Just me, monthly' });
  r = ok(await p('/api/ws/made/ask', { ...base, messages: msgs }));
  assert.equal(r.done, true);
  const crs = (await store.wsList(id)).filter(x => x.type === 'change_request');
  assert.equal(crs.length, 1);
  assert.equal(crs[0].module, 'products');
  assert.match(crs[0].details, /list the plans I sell/);
  r = ok(await p('/api/ws/made/ask', { ...base, messages: msgs }));
  assert.equal(r.note.id, crs[0].id, 'sending the last answer again finds the same note');
  assert.equal((await store.wsList(id)).filter(x => x.type === 'change_request').length, 1);
  assert.equal(ok(await p('/api/ws/made')).asked.products.title, crs[0].title);
  assert.equal((await p('/api/ws/made/ask', { key: 'products', conv: 'bad!', messages: [] })).status, 400);
});

test('a record’s number is given by the server, and photos are saved apart and read back by id', async () => {
  const { numberField, nextNumber, recordValues } = await import('../server/made.js');
  const inv = { name: 'Invoice', fields: [{ key: 'customer', label: 'Customer', type: 'text' }, { key: 'invoice_number', label: 'Invoice number', type: 'text' }, { key: 'phone', label: 'Phone number', type: 'text' }] };
  assert.equal(numberField(inv).key, 'invoice_number', 'named by its label, never a phone number');
  assert.equal(numberField({ name: 'Client', fields: [{ key: 'name', label: 'Name', type: 'text' }] }), null);
  assert.equal(nextNumber(inv, [], 'Google', new Date('2026-12-19')), 'G-INV2612-01', 'the first number comes from the business and list names');
  assert.equal(nextNumber(inv, [], 'Sara Bakes', new Date('2027-03-02')), 'SB-INV2703-01');
  const po = { name: 'Purchase order', fields: [{ key: 'number', label: 'Order number', type: 'text' }] }, sale = { name: 'Sale', fields: [{ key: 'number', label: 'Order number', type: 'text' }] };
  assert.equal(nextNumber(po, [], 'Sara Bakes', new Date('2026-12-20')), 'SB-PO2612-01');
  assert.equal(nextNumber(sale, [], 'Sara Bakes', new Date('2026-12-20')), 'SB-SAL2612-01', 'two lists never start on the same number');
  assert.equal(nextNumber(inv, ['G2612-09'], 'Google'), 'G2612-10', 'then it counts on in that style, old numbers included');
  assert.equal(nextNumber(sale, ['SB-SAL2612-01'], 'Sara Bakes'), 'SB-SAL2612-02');
  assert.equal(nextNumber(inv, []).slice(0, 3), 'INV', 'no business name: from the list name');
  assert.equal(nextNumber(inv, ['INV-001', 'INV-009', null, 'odd']), 'INV-010');
  assert.equal(nextNumber(inv, ['2026/99']), '2026/100');

  // The owner's own pattern, kept in the design: SB/2026/0001, starting again each year (or never).
  const { numberFormat } = await import('../server/made.js');
  assert.equal(numberFormat('{brand}/{yyyy}/{seq:4}'), '{brand}/{yyyy}/{seq:4}');
  assert.equal(numberFormat('{brand}-{seq}{seq}'), '', 'one count only');
  assert.equal(numberFormat('{client}-{seq}'), '', 'only known parts');
  const own = { name: 'Invoice', fields: [{ key: 'n', label: 'Invoice number', type: 'text', number_format: '{brand}/{yyyy}/{seq:4}', number_reset: 'period' }] };
  assert.equal(nextNumber(own, ['SB/2026/0041', 'SB/2025/0300', 'G2612-01'], 'Sara Bakes', new Date('2026-12-19')), 'SB/2026/0042');
  assert.equal(nextNumber(own, ['SB/2026/0041'], 'Sara Bakes', new Date('2027-01-02')), 'SB/2027/0001', 'a new year starts again');
  own.fields[0].number_reset = 'never';
  assert.equal(nextNumber(own, ['SB/2026/0041'], 'Sara Bakes', new Date('2027-01-02')), 'SB/2027/0042', 'or keeps counting');
  const photo = { fields: [{ key: 'photo', label: 'Photo', type: 'image', required: false }] };
  assert.deepEqual(recordValues(photo, { photo: 'img-0123456789abcdef' }), { photo: 'img-0123456789abcdef' });
  assert.throws(() => recordValues(photo, { photo: 'https://elsewhere.test/a.jpg' }));

  const { p } = await pilotClient();
  ok(await setup(p));
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
  assert.equal((await p('/api/ws/made/image', { data: 'not an image' })).status, 400);
  const { id } = ok(await p('/api/ws/made/image', { data: `data:image/png;base64,${png}` }));
  assert.match(id, /^img-/);
  // A real product photo, as the page sends it (about 1024 px, JPEG): well over the 64 KB most requests may carry.
  ok(await p('/api/ws/made/image', { data: `data:image/jpeg;base64,${'A'.repeat(200000)}` }));
  const big = await p('/api/ws/made/image', { data: `data:image/jpeg;base64,${'A'.repeat(330000)}` });
  assert.equal(big.status, 413, 'over the photo limit');
  assert.match(big.body.error, /too large/);
  const huge = await p('/api/ws/made/image', { data: `data:image/jpeg;base64,${'A'.repeat(1700000)}` });
  assert.equal(huge.status, 413, 'a body over any limit says so too');
  assert.match(huge.body.error, /too large/);
  // Photos are kept beside the data files: a file still saves and lists once a record has one (every import failed on them).
  const table = ok(await p('/api/ws/data/files', { name: 'stock.csv', kind: 'table', text: 'Item,Qty\nA,1\n' })).file;
  assert.equal(table.name, 'stock.csv');
  const listed = ok(await p('/api/ws/data/files')).files;
  assert.ok(listed.length && listed.every(f => f.name), 'no photo among the data files');
  const r = await fetch(`${base}/api/ws/made/image/${id}`, { headers: { Cookie: '' } });
  assert.equal(r.status, 401, 'a photo is only for the workspace');
});

test('a document field keeps any file up to 3 MB, in parts, and BaseLattice says what changed', async () => {
  const { recordValues, modulesText } = await import('../server/made.js');
  const doc = { fields: [{ key: 'cert', label: 'Certificate', type: 'file', required: false }] };
  assert.deepEqual(recordValues(doc, { cert: { id: 'doc-0123456789abcdef', name: 'India.pdf', size: 1200, type: 'application/pdf', extra: 1 } }), { cert: { id: 'doc-0123456789abcdef', name: 'India.pdf', size: 1200, type: 'application/pdf' } });
  assert.throws(() => recordValues(doc, { cert: 'doc-0123456789abcdef' }));
  assert.throws(() => recordValues(doc, { cert: { id: 'img-0123456789abcdef' } }));

  const { p, id } = await pilotClient();
  ok(await setup(p));
  const cookie = Object.entries(p.jar).map(([k, v]) => `${k}=${v}`).join('; ');
  const up = (body, name, type) => fetch(`${base}/api/ws/made/file`, { method: 'POST', headers: { Cookie: cookie, 'Content-Type': 'application/octet-stream', ...(name && { 'X-File-Name': encodeURIComponent(name) }), ...(type && { 'X-File-Type': type }) }, body });
  const pdf = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.alloc(700e3, 7)]); // several parts
  assert.equal((await up(pdf)).status, 400, 'a name is needed');
  assert.equal((await up(Buffer.alloc(3e6 + 10), 'big.pdf', 'application/pdf')).status, 413);
  const { file } = await (await up(pdf, 'Sales certificate – India.pdf', 'application/pdf')).json();
  assert.match(file.id, /^doc-/);
  assert.equal(file.name, 'Sales certificate – India.pdf');
  assert.equal(file.size, pdf.length);
  const back = await fetch(`${base}/api/ws/made/file/${file.id}`, { headers: { Cookie: cookie } });
  assert.equal(back.headers.get('content-type'), 'application/pdf');
  assert.match(back.headers.get('content-disposition'), /^inline/);
  assert.ok(Buffer.from(await back.arrayBuffer()).equals(pdf), 'the same bytes come back');
  const odd = await (await up(Buffer.from('<script>alert(1)</script>'), 'page.html', 'text/html')).json();
  const oddBack = await fetch(`${base}/api/ws/made/file/${odd.file.id}`, { headers: { Cookie: cookie } });
  assert.equal(oddBack.headers.get('content-type'), 'application/octet-stream');
  assert.match(oddBack.headers.get('content-disposition'), /^attachment/, 'anything else is downloaded, never shown');
  assert.equal((await fetch(`${base}/api/ws/made/file/${file.id}`)).status, 401);
  assert.ok(!ok(await p('/api/ws/data/files')).files.some(f => f.id === file.id), 'a record’s document is not among the data files');

  // "Add a PDF certificate to Products": the module gets a file field, and Rodo's chat says so.
  ok(await p('/api/ws/made/design', { change: 'Sales invoices for my products' }));
  ok(await p('/api/ws/made/design', { change: 'Change Products: add a PDF certificate to sell in India' }));
  const made = ok(await p('/api/ws/made'));
  const products = made.modules.find(m => m.key === 'sales').spec.entities.find(e => e.key === 'product');
  assert.equal(products.fields.find(f => f.key === 'certificate')?.type, 'file');
  const said = (await store.assistantMessages(id)).map(m => m.content).join('\n');
  assert.match(said, /Products: new field “Certificate”/, 'BaseLattice says what changed');
  const knows = modulesText(await store.wsProfile(id), await store.wsList(id));
  assert.match(knows, /Certificate: file/, 'and knows it when asked later');
  assert.match(knows, /Last module change asked for: "Change Products: add a PDF certificate to sell in India".*done/);
});

test('many items on one record: lines with their own copies and formulas, added up by the record', async () => {
  const { designSpec, deriveValues, recordValues, formulaOk } = await import('../server/made.js');
  const raw = { intro: '', cannot: [], modules: [{ key: 'sales', name: 'Sales', purpose: '', icon: 'money', why: '', needs: [], level_hint: 1, entities: [
    { key: 'product', base: 'item', role: 'product', name: 'Product', plural: 'Products', title: 'name', fields: [{ key: 'name', label: 'Name', type: 'text' }, { key: 'price', label: 'Price', type: 'money' }] },
    { key: 'invoice', base: 'invoice', role: 'out', name: 'Invoice', plural: 'Invoices', title: 'customer', fields: [
      { key: 'customer', label: 'Customer', type: 'text' },
      { key: 'items', label: 'Items', type: 'lines', columns: [
        { key: 'product', label: 'Product', type: 'ref', ref: 'product' }, { key: 'qty', label: 'Qty', type: 'number' },
        { key: 'price', label: 'Price', type: 'money', fill_from: 'product.price' }, { key: 'amount', label: 'Amount', type: 'money', formula: 'qty * price' },
        { key: 'bad', label: 'Bad', type: 'money', formula: 'process.exit()' }, { key: 'pic', label: 'Pic', type: 'image' }] },
      { key: 'discount', label: 'Discount', type: 'money' },
      { key: 'total', label: 'Total', type: 'money', formula: 'sum(items.amount) - discount' },
      { key: 'odd', label: 'Odd', type: 'money', formula: 'sum(items.product)' }] }] }] };
  const inv = designSpec(raw).modules[0].entities[1];
  const items = inv.fields.find(f => f.key === 'items');
  assert.deepEqual(items.columns.map(c => c.key), ['product', 'qty', 'price', 'amount', 'bad'], 'only row kinds');
  assert.equal(items.columns.find(c => c.key === 'product').ref, 'sales.product');
  assert.equal(items.columns.find(c => c.key === 'bad').formula, undefined, 'no code in a formula');
  assert.equal(inv.fields.find(f => f.key === 'total').formula, 'sum(items.amount) - discount');
  assert.equal(inv.fields.find(f => f.key === 'odd').formula, undefined, 'only number columns are added up');
  assert.equal(formulaOk('sum(items.amount', 'total', inv.fields), false);
  const records = [{ type: 'made', id: 'p1', values: { name: 'Loafers', price: 900 } }, { type: 'made', id: 'p2', values: { name: 'Sandals', price: 700 } }];
  const out = deriveValues(inv, { customer: 'Meshal', items: [{ product: 'p1', qty: 2 }, { product: 'p2', qty: 1, price: 650 }], discount: 50 }, records);
  assert.deepEqual(out.items.map(r => [r.price, r.amount]), [[900, 1800], [650, 650]], 'price from the product unless typed; each row worked out');
  assert.equal(out.total, 2400);
  assert.equal(deriveValues(inv, { customer: 'x', items: [] }, records).total, null, 'nothing to add up: empty');
  const refs = new Map([['p1', 'sales.product'], ['p2', 'sales.product']]);
  const saved = recordValues(inv, { customer: 'Meshal', items: [{ product: 'p1', qty: 2, price: 900, amount: 1800 }, { qty: '' }] }, { refs });
  assert.equal(saved.items.length, 1, 'an empty row is dropped');
  assert.throws(() => recordValues(inv, { items: [{ product: 'nope' }] }, { refs }), /Product/);
  assert.throws(() => recordValues(inv, { items: Array.from({ length: 101 }, () => ({ qty: 1 })) }, { refs }));

  // End to end (offline Rodo): "several products on one invoice" gives the invoice item lines and a total.
  const { p } = await pilotClient();
  ok(await setup(p));
  ok(await p('/api/ws/made/design', { change: 'Sales invoices for my products' }));
  ok(await p('/api/ws/made/design', { change: 'Change Invoices: several products on one invoice' }));
  ok(await p('/api/ws/data/setup/sales', { mode: 'fresh' }));
  const made = ok(await p('/api/ws/made'));
  const spec = made.modules.find(m => m.key === 'sales').spec;
  assert.equal(spec.entities.find(e => e.key === 'invoice').fields.find(f => f.key === 'items')?.type, 'lines');
  const a = ok(await p('/api/ws/made/r', { app: 'sales', entity: 'product', values: { name: 'Loafers', price: 900 } })).record;
  const b = ok(await p('/api/ws/made/r', { app: 'sales', entity: 'product', values: { name: 'Sandals', price: 700 } })).record;
  const preview = ok(await p('/api/ws/made/compute', { app: 'sales', entity: 'invoice', values: { items: [{ product: a.id, qty: 2 }, { product: b.id, qty: 3 }], discount: 100 } }));
  assert.deepEqual(preview.values.items.map(r => r.amount), [1800, 2100]);
  assert.equal(preview.values.total, 3800);
  const rec = ok(await p('/api/ws/made/r', { app: 'sales', entity: 'invoice', values: { customer: 'Meshal', issued: '2026-12-19', items: [{ product: a.id, qty: 2 }, { product: b.id, qty: 3 }], discount: 100 } })).record;
  assert.equal(rec.values.total, 3800, 'the server adds it up on save');
  assert.equal(rec.values.items[1].price, 700);
});

test('an empty value is not known yet: never shown as 0 in a worked-out figure', async () => {
  const { deriveValues } = await import('../server/made.js');
  const day = { fields: [
    { key: 'people', type: 'number' },
    { key: 'items', type: 'lines', columns: [{ key: 'to_buy', type: 'number', formula: 'per_person * people' }, { key: 'per_person', type: 'number' }, { key: 'rate', type: 'money' }, { key: 'paid', type: 'money' },
      { key: 'quoted', type: 'money', formula: 'to_buy * rate' }, { key: 'real', type: 'money', formula: 'to_buy * paid' }] },
    { key: 'quoted_total', type: 'money', formula: 'sum(items.quoted)' }, { key: 'real_total', type: 'money', formula: 'sum(items.real)' },
    { key: 'gap', type: 'money', formula: 'real_total - quoted_total' }] };
  const rows = [{ per_person: 0.15, rate: 9 }, { per_person: 0.25, rate: 22 }];
  let v = deriveValues(day, { people: 200, items: rows }, []);
  assert.equal(v.items[0].quoted, 270); assert.equal(v.items[0].real, null, 'rate paid not typed: no real cost yet');
  assert.equal(v.quoted_total, 1370); assert.equal(v.real_total, null); assert.equal(v.gap, null, 'no real cost yet: no gap');
  v = deriveValues(day, { people: 200, items: [{ ...rows[0], paid: 10 }, rows[1]] }, []);
  assert.equal(v.real_total, 300, 'only the rows with a value are added up'); assert.equal(v.gap, -1070);
  const inv = { fields: [{ key: 'subtotal', type: 'money' }, { key: 'pct', type: 'number' }, { key: 'off', type: 'money', formula: 'subtotal * pct / 100' }, { key: 'adults', type: 'number' }, { key: 'kids', type: 'number' },
    { key: 'total', type: 'money', formula: 'subtotal - off' }, { key: 'heads', type: 'number', formula: 'adults + kids' }, { key: 'owed', type: 'money', formula: 'total - paid' }, { key: 'paid', type: 'money' }] };
  v = deriveValues(inv, { subtotal: 500, kids: 3 }, []);
  assert.equal(v.off, null); assert.equal(v.total, 500, 'no discount takes nothing away'); assert.equal(v.heads, 3, 'an empty part adds nothing'); assert.equal(v.owed, 500);
});

test('files go back to API Gateway as bytes', async () => {
  process.env.SKIP_SSM = '1';
  const { binaryReply } = await import('../server/lambda.js');
  for (const t of ['image/jpeg', 'application/pdf', 'application/octet-stream', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']) assert.ok(binaryReply({ 'content-type': t }), t);
  for (const t of ['application/json; charset=utf-8', 'text/html', 'image/svg+xml', '']) assert.equal(binaryReply({ 'content-type': t }), false, t);
});

test('a price comes from the chosen product and the total is worked out by the server', async () => {
  const { formulaOk, deriveValues, designSpec } = await import('../server/made.js');
  const fields = [{ key: 'pairs', type: 'number' }, { key: 'price', type: 'money' }, { key: 'discount', type: 'money' }];
  assert.ok(formulaOk('pairs * price - discount', 'total', fields));
  assert.ok(formulaOk('(pairs * price) * 0.95', 'total', fields));
  for (const bad of ['pairs * total', 'process.exit()', 'pairs **', 'pairs; price', 'constructor', '1 / 0']) assert.equal(formulaOk(bad, 'total', fields), false, bad);
  const inv = { fields: [{ key: 'product', type: 'ref' }, ...fields.map(f => ({ ...f })), { key: 'total', type: 'money', formula: 'pairs * price - discount' }] };
  inv.fields[2].fill_from = 'product.price';
  const products = [{ type: 'made', id: 'p1', values: { price: 1000 } }];
  assert.deepEqual(deriveValues(inv, { product: 'p1', pairs: 2, discount: 150 }, products), { product: 'p1', pairs: 2, discount: 150, price: 1000, total: 1850 });
  assert.equal(deriveValues(inv, { product: 'p1', pairs: 2, price: 900 }, products).total, 1800, 'a price typed in is kept');
  assert.equal(deriveValues(inv, {}, products).total, null, 'nothing to work from: empty, not 0');
  const d = designSpec({ intro: '', cannot: [], modules: [{ key: 'sales', name: 'Sales', purpose: 'x', icon: 'money', why: 'x', needs: [], level_hint: 1, entities: [{ key: 'invoice', base: 'invoice', role: 'out', name: 'Invoice', plural: 'Invoices', intro: '', empty: '', add: '', title: 'pairs', tiles: [], period: { on: false }, due: { on: false }, document: { on: false },
    fields: [{ key: 'pairs', label: 'Pairs', type: 'number', fill_from: 'nope.price' }, { key: 'total', label: 'Total', type: 'money', formula: 'pairs * 2' }, { key: 'odd', label: 'Odd', type: 'money', formula: 'secret + 1' }] }] }] });
  const got = d.modules[0].entities[0].fields;
  assert.equal(got[0].fill_from, undefined, 'a copy needs a link field');
  assert.equal(got[1].formula, 'pairs * 2');
  assert.equal(got[2].formula, undefined, 'unknown fields are refused');
});

test('period, due, document and tiles come from BaseLattice as JSON text, and from older designs as objects (24 Dec 2026)', async () => {
  const { designSpec } = await import('../server/made.js');
  const f = (key, label, type, extra = {}) => ({ key, label, type, required: false, list: true, options: [], ref: '', help: '', ...extra });
  const ent = extra => ({ key: 'sub', base: 'record', role: 'main', name: 'Subscription', plural: 'Subscriptions', intro: '', empty: '', add: '', title: 'name',
    fields: JSON.stringify([f('name', 'Name', 'text', { required: true }), f('start', 'Start', 'date'), f('end', 'End', 'date'), f('amount', 'Amount', 'money'), f('paid', 'Paid', 'yesno')]),
    contact: '[]', copy_to: '', open: '', lock: '', steps: '', alerts: '', ...extra });
  const one = extra => designSpec({ intro: '', modules: [{ key: 'subs', name: 'Subscriptions', purpose: 'x', icon: 'box', why: '', level_hint: 1, needs: [], books: '[]', rules: '[]', moves: '[]', roles: [], reports: '[]', entities: [ent(extra)] }] }).modules[0].entities[0];
  const asText = one({
    period: JSON.stringify({ on: true, start: 'start', end: 'end', soon_days: 10, active: 'Active', soon: 'Ending soon', ended: 'Ended' }),
    due: JSON.stringify({ on: true, field: 'end', done: 'paid', label: 'Overdue' }),
    document: JSON.stringify({ on: true, name: 'Receipt', template: '# Receipt\n\n{{name}}: {{amount}}', color: '' }),
    tiles: JSON.stringify([{ label: 'Unpaid', kind: 'sum', field: 'amount', where_field: 'paid', where_op: 'is', where_value: 'no' }]),
  });
  assert.deepEqual(asText.period, { start: 'start', end: 'end', soon_days: 10, active: 'Active', soon: 'Ending soon', ended: 'Ended' });
  assert.deepEqual(asText.due, { field: 'end', done: 'paid', label: 'Overdue' });
  assert.equal(asText.document.name, 'Receipt'); assert.match(asText.document.template, /\{\{amount\}\}/);
  assert.deepEqual(asText.tiles, [{ label: 'Unpaid', kind: 'sum', field: 'amount', where_field: 'paid', where_value: 'no' }]);
  const asObjects = one({ period: { on: true, start: 'start', end: 'end', soon_days: 10, active: 'Active', soon: 'Ending soon', ended: 'Ended' }, due: { on: false, field: '', done: '', label: '' }, document: { on: false, name: '', template: '', color: '' }, tiles: [] });
  assert.deepEqual(asObjects.period, asText.period, 'older designs and the mock still read');
  assert.equal(asObjects.due, null); assert.equal(asObjects.document, null);
  const off = one({ period: '', due: '', document: '', tiles: '[]' });
  assert.deepEqual([off.period, off.due, off.document, off.tiles], [null, null, null, []]);
  assert.equal(one({ period: '{"on": "false", "start": "start", "end": "end"}' }).period, null, 'a written "false" is off');
  assert.equal(one({ period: '{not json' }).period, null, 'text that is not JSON is off');
});

test('the design format stays small enough for the AI service to compile', async () => {
  // Nested field and column objects inside every entity made the live AI refuse the format (400 "The compiled
  // grammar is too large", Dec 2026). Fields and columns now travel as JSON text; keep the rest this small.
  const { DESIGN_SCHEMA } = await import('../server/made.js');
  let objects = 0, depth = 0, enums = 0;
  const walk = (s, d) => { if (!s || typeof s !== 'object') return; depth = Math.max(depth, d); if (s.type === 'object') objects++; if (s.enum) enums += s.enum.length;
    for (const v of Object.values(s.properties || {})) walk(v, d + 1); if (s.items) walk(s.items, d + 1); };
  walk(DESIGN_SCHEMA, 0);
  // 24 Dec 2026: at 9 objects and 64 properties, adding reports made the live AI refuse it again, although these
  // checks passed. Period, due, document and tiles went to JSON text; keep well under where it broke, and check a new
  // property against the live AI before shipping it.
  let props = 0;
  const count = s => { if (!s || typeof s !== 'object') return; props += Object.keys(s.properties || {}).length; for (const v of Object.values(s.properties || {})) count(v); if (s.items) count(s.items); };
  count(DESIGN_SCHEMA);
  assert.ok(depth <= 7, `design format is ${depth} levels deep (at most 7)`);
  assert.ok(objects <= 5, `design format has ${objects} objects (at most 5)`);
  assert.ok(enums <= 15, `design format has ${enums} fixed choices (at most 15)`);
  assert.ok(props <= 50, `design format has ${props} properties (at most 50)`);
  const { designSpec } = await import('../server/made.js');
  const cols = '[{"key":"qty","label":"Quantity","type":"number","options":[],"ref":"","fill_from":"","formula":""},{"key":"price","label":"Price","type":"money","options":[],"ref":"","fill_from":"","formula":""},{"key":"amount","label":"Amount","type":"money","options":[],"ref":"","fill_from":"","formula":"qty * price"}]';
  const f = (key, label, type, extra = {}) => ({ key, label, type, required: false, list: false, options: [], ref: '', help: '', number_format: '', number_reset: 'never', fill_from: '', formula: '', columns: '', ...extra });
  const spec = designSpec({ intro: '', modules: [{ key: 'buying', name: 'Purchase orders', purpose: 'Orders to suppliers', icon: 'box', why: '', level_hint: 1, needs: [],
    entities: [{ key: 'po', base: 'record', role: 'main', name: 'Purchase order', plural: 'Purchase orders', intro: '', empty: '', add: 'Add an order', title: 'number',
      fields: JSON.stringify([f('number', 'Number', 'text', { required: true }), f('items', 'Items', 'lines', { columns: JSON.parse(cols) }), f('total', 'Total', 'money', { formula: 'sum(items.amount)' })]),
      period: { on: false, start: '', end: '', soon_days: 0, active: '', soon: '', ended: '' }, due: { on: false, field: '', done: '', label: '' },
      document: { on: false, name: '', template: '', color: '' }, tiles: [] }] }] });
  const items = spec.modules[0].entities[0].fields.find(x => x.key === 'items');
  assert.deepEqual(items.columns.map(c => c.key), ['qty', 'price', 'amount'], 'fields and columns read from the JSON text');
  assert.equal(items.columns.find(c => c.key === 'amount').formula, 'qty * price');
  assert.equal(spec.modules[0].entities[0].fields.find(x => x.key === 'total').formula, 'sum(items.amount)');
  assert.equal(spec.modules[0].icon, 'box');
  // Broken JSON text reads as no fields, never a crash.
  const raw = m => ({ intro: '', modules: [m] });
  const good = { key: 'buying', name: 'Purchase orders', purpose: '', icon: 'rocket', why: '', level_hint: 1, needs: [{ capability: 'teleport', what: 'Beam it over', essential: false }],
    entities: [{ key: 'po', base: 'record', role: 'main', name: 'Order', plural: 'Orders', intro: '', empty: '', add: '', title: 'number', fields: JSON.stringify([f('number', 'Number', 'text')]),
      period: { on: false, start: '', end: '', soon_days: 0, active: '', soon: '', ended: '' }, due: { on: false, field: '', done: '', label: '' }, document: { on: false, name: '', template: '', color: '' }, tiles: [] }] };
  const fixed = designSpec(raw(good));
  assert.equal(fixed.modules[0].icon, 'box', 'an unknown icon falls back');
  assert.equal(fixed.modules[0].needs[0].capability, 'other', 'an unknown capability reads as other');
  const broken = designSpec(raw({ ...good, entities: [{ ...good.entities[0], fields: '[{"key": "x"' }] }));
  assert.equal(broken.modules.length, 0, 'a list whose fields are broken JSON is left out, never a crash');
});

test('stock moves by rules: a purchase order received adds it, a sale holds it back and shipping takes it out', async () => {
  const { designSpec } = await import('../server/made.js');
  const { movements, withBooks, parseBookField } = await import('../server/books.js');
  assert.deepEqual(parseBookField('inventory.stock:available'), { module: 'inventory', book: 'stock', kind: 'available' });
  assert.equal(parseBookField('stock:everything'), null);
  // Rules are checked like any other part: a wrong field, a non-number quantity or an unknown state is dropped.
  const raw = { intro: '', cannot: [], modules: [{ key: 'inv', name: 'Inventory', purpose: '', icon: 'box', why: '', needs: [], level_hint: 1, entities: [
    { key: 'item', base: 'item', role: 'product', name: 'Item', plural: 'Items', title: 'name', fields: JSON.stringify([
      { key: 'name', label: 'Name', type: 'text' }, { key: 'on_hand', label: 'On hand', type: 'number', book: 'stock:on_hand', required: true, formula: '1 + 1' },
      { key: 'avail', label: 'Available', type: 'number', book: 'stock:available' }, { key: 'odd', label: 'Odd', type: 'number', book: 'nope:on_hand' }]) },
    { key: 'order', base: 'order', role: 'sale', name: 'Order', plural: 'Orders', title: 'customer', fields: [
      { key: 'customer', label: 'Customer', type: 'text', book: 'stock:on_hand' }, { key: 'status', label: 'Status', type: 'select', options: ['Draft', 'Shipped'] },
      { key: 'items', label: 'Items', type: 'lines', columns: [{ key: 'item', label: 'Item', type: 'ref', ref: 'item' }, { key: 'qty', label: 'Qty', type: 'number' }, { key: 'note', label: 'Note', type: 'text' }] }] }],
    books: '[{"key":"stock","label":"Stock","item":"item","place":""}]',
    rules: JSON.stringify([
      { entity: 'order', book: 'stock', kind: 'on_hand', sign: 'remove', item: 'items.item', qty: 'items.qty', place: '', when_field: 'status', when_values: ['Shipped'], label: 'Shipped' },
      { entity: 'order', book: 'stock', kind: 'on_hand', sign: 'remove', item: 'items.item', qty: 'items.note', place: '' },
      { entity: 'order', book: 'stock', kind: 'on_hand', sign: 'remove', item: 'items.item', qty: 'items.qty', when_field: 'status', when_values: ['Lost'] },
      { entity: 'order', book: 'other', kind: 'on_hand', sign: 'add', item: 'items.item', qty: 'items.qty' },
      { entity: 'order', book: 'stock', kind: 'all', sign: 'add', item: 'items.item', qty: 'items.qty' }]) }] };
  const m = designSpec(raw).modules[0];
  assert.deepEqual(m.books, [{ key: 'stock', label: 'Stock', item: 'inv.item', place: '' }]);
  assert.equal(m.rules.length, 1, 'only the sound rule is kept');
  assert.deepEqual(m.rules[0].when, { field: 'status', values: ['Shipped'] });
  const item = m.entities[0];
  assert.equal(item.fields.find(f => f.key === 'on_hand').book, 'inv.stock:on_hand');
  assert.equal(item.fields.find(f => f.key === 'on_hand').required, false, 'never typed');
  assert.equal(item.fields.find(f => f.key === 'on_hand').formula, undefined);
  assert.equal(item.fields.find(f => f.key === 'odd').book, undefined, 'an unknown book is a plain number');
  assert.equal(m.entities[1].fields.find(f => f.key === 'customer').book, undefined, 'only numbers on the item list');
  assert.equal(designSpec({ ...raw, modules: [{ ...raw.modules[0], books: 'not json', rules: '[]' }] }).modules[0].books, undefined, 'broken books: none');

  // End to end (offline Rodo): stock in several warehouses.
  const { p } = await pilotClient();
  ok(await setup(p));
  ok(await p('/api/ws/made/design', { change: 'Track stock of my products in several warehouses' }));
  ok(await p('/api/ws/data/setup/inventory', { mode: 'fresh' }));
  let made = ok(await p('/api/ws/made'));
  const inv = made.modules.find(x => x.key === 'inventory');
  assert.equal(inv.status, 'ACTIVE', JSON.stringify(inv.gate));
  assert.equal(inv.spec.rules.length, 4);
  const add = async (entity, values) => ok(await p('/api/ws/made/r', { app: 'inventory', entity, values })).record;
  const dubai = await add('warehouse', { name: 'Dubai' }), doha = await add('warehouse', { name: 'Doha' });
  const shoe = await add('item', { name: 'Loafers', on_hand: 999 });
  assert.equal(shoe.values.on_hand, undefined, 'a stock figure is never typed in');
  const po = await add('receipt', { warehouse: dubai.id, status: 'Ordered', items: [{ item: shoe.id, qty: 50 }] });
  await add('receipt', { warehouse: doha.id, status: 'Received', items: [{ item: shoe.id, qty: 10 }] });
  const stockOf = async () => ok(await p('/api/ws/made')).records.find(r => r.id === shoe.id);
  let s = await stockOf();
  assert.equal(s.values.on_hand, 10, 'an order not received yet adds nothing');
  ok(await p(`/api/ws/made/r/${po.id}`, { values: { status: 'Received' }, revision: po.revision }));
  const sale = await add('sale', { customer: 'Meshal', warehouse: dubai.id, status: 'Confirmed', items: [{ item: shoe.id, qty: 2 }] });
  s = await stockOf();
  assert.deepEqual([s.values.on_hand, s.values.reserved, s.values.available], [60, 2, 58]);
  const shipped = ok(await p(`/api/ws/made/r/${sale.id}`, { values: { status: 'Shipped' }, revision: sale.revision })).record;
  await add('adjustment', { reason: 'Damaged', item: shoe.id, warehouse: doha.id, qty: -1 });
  s = await stockOf();
  assert.deepEqual([s.values.on_hand, s.values.reserved, s.values.available], [57, 0, 57]);
  const book = s.books[0];
  assert.equal(book.label, 'Stock');
  assert.deepEqual(book.by_place.map(x => [x.name, x.on_hand]), [['Doha', 9], ['Dubai', 48]]);
  assert.equal(book.moves.length, 4);
  assert.ok(book.moves.some(x => x.label === 'Shipped' && x.qty === -2 && x.source.id === sale.id && x.place === 'Dubai'), JSON.stringify(book.moves));
  // Deleting the shipped sale gives the stock back by itself.
  ok(await p(`/api/ws/made/r/${sale.id}/delete`, { revision: shipped.revision }));
  s = await stockOf();
  assert.equal(s.values.on_hand, 59);
  // The pure parts agree, and nothing else gets figures.
  assert.equal(movements([], made.modules.map(x => x.spec)).length, 0);
  const other = { type: 'made', id: 'z', app: 'inventory', entity: 'warehouse', values: {} };
  assert.equal(withBooks([other], [inv.spec], [])[0].books, undefined);
});

test('reaching leads (SPEC 5c): contact buttons are checked, and a lead that buys is handed over once', async () => {
  const { designSpec, cleanContact } = await import('../server/made.js');
  const fields = [{ key: 'name', type: 'text' }, { key: 'phone', type: 'phone' }, { key: 'email', type: 'email' }, { key: 'note', type: 'text' }];
  assert.deepEqual(cleanContact(JSON.stringify([
    { kind: 'whatsapp', to: 'phone', text: 'Hi {{name}}' }, { kind: 'call', to: 'phone', text: 'ignored' }, { kind: 'email', to: 'email', subject: 'Hello', text: 'Hi' },
    { kind: 'whatsapp', to: 'phone' }, { kind: 'fax', to: 'phone' }]), fields),
  [{ kind: 'whatsapp', to: 'phone', text: 'Hi {{name}}' }, { kind: 'call', to: 'phone' }, { kind: 'email', to: 'email', subject: 'Hello', text: 'Hi' }], 'one of each kind, known kinds only');
  assert.deepEqual(cleanContact([{ kind: 'call', to: 'email' }, { kind: 'email', to: 'note' }, { kind: 'whatsapp', to: 'nope' }], fields), [], 'a button needs a phone or email field of the list');
  assert.deepEqual(cleanContact('not json', fields), []);

  // copy_to: the state, the target and the pairs are all checked.
  const lead = (copy_to, contact = '[]') => ({ key: 'lead', base: 'party', role: 'customer', name: 'Lead', plural: 'Leads', title: 'name', contact, copy_to, fields: JSON.stringify([
    { key: 'name', label: 'Business', type: 'text', required: true }, { key: 'stage', label: 'Stage', type: 'select', options: ['Found', 'Active customer'] },
    { key: 'phone', label: 'Phone', type: 'phone' }, { key: 'won', label: 'Won', type: 'yesno' }, { key: 'budget', label: 'Budget', type: 'money' }]) });
  const customers = { key: 'customer', base: 'party', role: 'customer', name: 'Customer', plural: 'Customers', title: 'name', fields: [
    { key: 'name', label: 'Name', type: 'text', required: true }, { key: 'phone', label: 'Phone', type: 'phone' }, { key: 'notes', label: 'Notes', type: 'text' }, { key: 'spend', label: 'Spend', type: 'number' }] };
  const design = (copy_to, contact) => designSpec({ intro: '', cannot: [], modules: [{ key: 'finder', name: 'Finder', purpose: '', icon: 'people', why: '', needs: [], level_hint: 1, entities: [lead(copy_to, contact), customers] }] }).modules[0].entities[0];
  const good = { when: { field: 'stage', value: 'Active customer' }, to: 'customer', fields: [{ to: 'name', from: 'name' }, { to: 'phone', from: 'phone' }, { to: 'notes', from: 'stage' }, { to: 'spend', from: 'budget' }, { to: 'nope', from: 'name' }] };
  assert.deepEqual(design(JSON.stringify(good)).copy_to, { when: { field: 'stage', value: 'Active customer' }, to: 'finder.customer', fields: [{ to: 'name', from: 'name' }, { to: 'phone', from: 'phone' }, { to: 'notes', from: 'stage' }] }, 'a money value never lands in a number field; unknown fields are left out');
  assert.equal(design({ ...good, when: { field: 'won', value: 'yes' } }).copy_to.when.value, 'yes', 'or yes on a yes/no field');
  assert.equal(design({ ...good, when: { field: 'stage', value: 'Signed' } }).copy_to, undefined, 'a state that is not an option');
  assert.equal(design({ ...good, to: 'lead' }).copy_to, undefined, 'never into the same list');
  assert.equal(design({ ...good, to: 'elsewhere.client' }).copy_to, undefined, 'a target that does not exist');
  assert.equal(design({ ...good, fields: [{ to: 'spend', from: 'budget' }] }).copy_to, undefined, 'nothing that fits: no copy');
  assert.equal(design('').copy_to, undefined);
  assert.equal(design(JSON.stringify(good), JSON.stringify([{ kind: 'call', to: 'phone' }])).contact[0].kind, 'call');
  // Into a list of another module that already exists.
  const clients = { key: 'clients', name: 'Clients', entities: [{ key: 'client', name: 'Client', plural: 'Clients', fields: [{ key: 'name', label: 'Name', type: 'text', required: true }] }] };
  const across = designSpec({ intro: '', cannot: [], modules: [{ key: 'finder', name: 'Finder', purpose: '', icon: 'people', why: '', needs: [], level_hint: 1, entities: [lead({ ...good, to: 'clients.client' })] }] }, [clients]);
  assert.deepEqual(across.modules[0].entities[0].copy_to.fields, [{ to: 'name', from: 'name' }]);

  // End to end (offline Rodo): "find customers" designs a Customer finder; a lead that buys lands in Customers once.
  const { p } = await pilotClient();
  ok(await setup(p));
  const v = ok(await p('/api/ws/made/design', { change: 'Find new customers for me and help me reach them' }));
  const finder = v.modules.find(x => x.key === 'customer_finder');
  assert.ok(finder, JSON.stringify(v.modules.map(x => x.key)));
  assert.deepEqual(finder.spec.entities[0].contact.map(c => c.kind), ['whatsapp', 'call', 'email']);
  assert.equal(finder.spec.entities[0].copy_to.to, 'customer_finder.customer');
  assert.ok(v.cannot.some(c => /calling by itself/.test(c.need)), 'sending and calling by itself are not built');
  ok(await p('/api/ws/data/setup/customer_finder', { mode: 'fresh' }));
  const add = async values => ok(await p('/api/ws/made/r', { app: 'customer_finder', entity: 'lead', values }));
  const found = await add({ name: 'Musk Corner Boutique', stage: 'Found', phone: '+971 50 123 4567', message: 'Hello from Amroud' });
  assert.equal(found.note, undefined, 'not handed over before it buys');
  assert.equal(found.record.copied, undefined);
  const won = ok(await p(`/api/ws/made/r/${found.record.id}`, { values: { stage: 'Active customer' }, revision: found.record.revision }));
  assert.equal(won.note, 'Added to Customers.');
  assert.equal(won.record.copied.to, 'customer_finder.customer');
  assert.equal(won.copy.id, won.record.copied.id, 'the save answers with the new record');
  assert.equal(won.copy.values.name, 'Musk Corner Boutique');
  let made = ok(await p('/api/ws/made'));
  const copies = () => made.records.filter(r => r.app === 'customer_finder' && r.entity === 'customer');
  assert.equal(copies().length, 1);
  assert.deepEqual([copies()[0].values.name, copies()[0].values.phone], ['Musk Corner Boutique', '+971 50 123 4567']);
  assert.deepEqual(copies()[0].from, { app: 'customer_finder', entity: 'lead', id: found.record.id });
  // Back and forth never makes a second copy.
  const back = ok(await p(`/api/ws/made/r/${found.record.id}`, { values: { stage: 'Found' }, revision: won.record.revision }));
  const again = ok(await p(`/api/ws/made/r/${found.record.id}`, { values: { stage: 'Active customer' }, revision: back.record.revision }));
  assert.equal(again.note, undefined);
  assert.equal(again.copy, undefined);
  made = ok(await p('/api/ws/made'));
  assert.equal(copies().length, 1, 'once only');
  // Added straight in that state: copied on the first save.
  const direct = await add({ name: 'Scent House', stage: 'Active customer' });
  assert.equal(direct.note, 'Added to Customers.');
});

test('the same items on every record: a new one starts with them all, and a row works from a number typed once', async () => {
  // 22 Dec 2026, a biriyani business: every ingredient on each new shopping list, the people typed once on the list,
  // each row's quantity and cost worked out. Any list can do this (a checklist of steps, a stock count of every product).
  const { designSpec, deriveValues, startRows, specChanges } = await import('../server/made.js');
  const F = (key, label, type, extra = {}) => ({ key, label, type, required: false, list: true, options: [], ref: '', help: '', fill_from: '', formula: '', columns: [], rows_from: '', book: '', ...extra });
  const raw = { intro: '', cannot: [], modules: [{ key: 'kitchen', name: 'Kitchen', purpose: '', icon: 'box', why: '', needs: [], level_hint: 1, entities: [
    { key: 'ingredient', base: 'item', role: 'product', name: 'Ingredient', plural: 'Ingredients', title: 'name', open: 'sheet', fields: JSON.stringify([F('name', 'Name', 'text'), F('per_person', 'Per person', 'number'), F('price', 'Price', 'money')]) },
    { key: 'list', base: 'order', role: 'purchase', name: 'Shopping list', plural: 'Shopping lists', title: 'people', open: 'page', fields: JSON.stringify([
      F('people', 'People', 'number'),
      F('items', 'Items', 'lines', { rows_from: 'ingredient', columns: [
        { key: 'ingredient', label: 'Ingredient', type: 'ref', ref: 'ingredient' }, { key: 'per_person', label: 'Per person', type: 'number', fill_from: 'ingredient.per_person' },
        { key: 'qty', label: 'To buy', type: 'number', formula: 'per_person * people' }, { key: 'price', label: 'Price', type: 'money', fill_from: 'ingredient.price' },
        { key: 'cost', label: 'Cost', type: 'money', formula: 'qty * price' }, { key: 'share', label: 'Share', type: 'number', formula: 'cost / total' },
        { key: 'early', label: 'Early', type: 'number', formula: 'loop * 2' }, { key: 'loop', label: 'Loop', type: 'number', formula: 'cost * looped' }] }),
      F('total', 'Total', 'money', { formula: 'sum(items.cost)' }), F('looped', 'Looped', 'number', { formula: 'sum(items.loop)' })]) },
    { key: 'other', base: 'other', role: 'other', name: 'Other', plural: 'Others', title: 'name', open: 'popup', fields: JSON.stringify([F('name', 'Name', 'text'), F('rows', 'Rows', 'lines', { rows_from: 'name', columns: [{ key: 'name', label: 'Name', type: 'text' }] })]) }] }] };
  const mod = designSpec(raw).modules[0];
  const [ing, list, other] = mod.entities;
  const items = list.fields.find(f => f.key === 'items');
  assert.equal(items.rows_from, 'ingredient');
  assert.equal(items.columns.find(c => c.key === 'qty').formula, 'per_person * people', 'a row may use the record’s own number');
  assert.equal(items.columns.find(c => c.key === 'cost').formula, 'qty * price', 'and a figure worked out before it in the row');
  assert.equal(items.columns.find(c => c.key === 'share').formula, 'cost / total', 'and the record’s total, when the total does not add it up (B34)');
  assert.equal(items.columns.find(c => c.key === 'early').formula, undefined, 'never one worked out after it');
  assert.equal(items.columns.find(c => c.key === 'loop').formula, undefined, 'nor a record figure that adds the row up: a circle');
  assert.deepEqual([list.open, ing.open, other.open], ['page', 'sheet', undefined], 'a record opens as a page or a panel, nothing else');
  assert.equal(other.fields.find(f => f.key === 'rows').rows_from, undefined, 'rows start only from a link column');

  const records = [
    ...[['Rice', 0.25, 9], ['Chicken', 0.3, 22]].map(([name, per_person, price], i) => ({ type: 'made', app: 'kitchen', entity: 'ingredient', id: `i${i}`, values: { name, per_person, price } })),
    { type: 'made', app: 'kitchen', entity: 'ingredient', id: 'trial', sandbox: true, values: { name: 'Trial' } },
    { type: 'made', app: 'kitchen', entity: 'ingredient', id: 'gone', deleting: true, values: { name: 'Gone' } }];
  const start = startRows(list, { people: 40 }, records);
  assert.deepEqual(start.items, [{ ingredient: 'i0' }, { ingredient: 'i1' }], 'every ingredient, never a trial or deleted one');
  const out = deriveValues(list, start, records);
  assert.deepEqual(out.items.map(r => [r.per_person, r.qty, r.price, r.cost]), [[0.25, 10, 9, 90], [0.3, 12, 22, 264]]);
  assert.equal(out.total, 354);
  assert.deepEqual(out.items.map(r => Math.round(r.share * 1000) / 1000), [0.254, 0.746], 'worked out again once the total is known');
  assert.deepEqual(startRows(list, { items: [{ ingredient: 'i1' }] }, records).items, [{ ingredient: 'i1' }], 'rows the owner kept stay as they are');
  const changed = specChanges(mod, { ...mod, entities: mod.entities.map(e => (e.key !== 'list' ? e : { ...e, open: 'sheet', fields: e.fields.map(f => (f.key === 'items' ? { ...f, rows_from: undefined } : f)) })) });
  assert.ok(changed.some(c => /opens in a panel/.test(c)) && changed.some(c => /starts empty/.test(c)), JSON.stringify(changed));

  // End to end (offline Rodo): the new form asks for its rows and number; a list saved with no rows gets them all.
  const { p } = await pilotClient();
  ok(await setup(p));
  ok(await p('/api/ws/made/design', { change: 'A shopping list of my ingredients with their market rates' }));
  ok(await p('/api/ws/data/setup/shopping', { mode: 'fresh' }));
  const spec = ok(await p('/api/ws/made')).modules.find(m => m.key === 'shopping').spec;
  assert.equal(spec.entities.find(e => e.key === 'list').open, 'page');
  for (const [name, per_person, price] of [['Basmati rice', 0.25, 9], ['Chicken', 0.3, 22]]) ok(await p('/api/ws/made/r', { app: 'shopping', entity: 'ingredient', values: { name, per_person, price } }));
  const fresh = ok(await p('/api/ws/made/compute', { app: 'shopping', entity: 'list', values: { people: 40 }, fresh: true })).values;
  assert.deepEqual(fresh.items.map(r => [r.qty, r.cost]), [[10, 90], [12, 264]]);
  assert.equal(fresh.total, 354);
  assert.ok(typeof fresh.number === 'string' && fresh.number.length > 3, 'the number it will be given');
  const again = ok(await p('/api/ws/made/compute', { app: 'shopping', entity: 'list', values: { people: 10, items: [{ ingredient: fresh.items[1].ingredient }] } })).values;
  assert.deepEqual([again.items.length, again.total, again.number], [1, 66, undefined], 'not fresh: the rows as sent');
  const rec = ok(await p('/api/ws/made/r', { app: 'shopping', entity: 'list', values: { people: 40, items: [] } })).record;
  assert.equal(rec.values.items.length, 2, 'saved with no rows (an older app): every ingredient');
  assert.equal(rec.values.total, 354);
});

test('a card the owner just agreed in chat is what BaseLattice builds: its details, not only its title', async () => {
  const { justAgreed } = await import('../server/made.js');
  const t = new Date('2026-12-22T10:00:00Z').getTime(), at = m => new Date(t - m * 60e3).toISOString();
  const agreed = [
    { id: 'r1', kind: 'module', title: 'Customers', details: 'Everyone who orders.', created_at: at(300) },
    { id: 'r2', kind: 'module', title: 'Shopping list', details: 'A list of all items bought, with quantity and price.', created_at: at(2) },
    { id: 'r3', kind: 'module', title: 'Shopping list', details: 'An older card with the same name.', created_at: at(900) },
  ];
  assert.equal(justAgreed(agreed, 'Build what I just agreed: Make Shopping list module', t)?.id, 'r2', 'the newest card the summary names');
  assert.equal(justAgreed(agreed, 'Build what I just agreed: Make customers module', t)?.id, 'r1', 'named, even when older');
  assert.equal(justAgreed(agreed, 'Build what I just agreed: Everything I buy for each cooking day', t)?.id, 'r2', 'not named: the one agreed in the last minutes');
  assert.equal(justAgreed(agreed.slice(0, 1), 'Build what I just agreed: Everything I buy', t), null, 'nothing new and nothing named: no card');
  assert.equal(justAgreed(agreed, 'add a delivery date to orders', t), null, 'a request typed in Modules is not a card');
  assert.equal(justAgreed(agreed, '', t), null);
});

test('case 02: a short name in chat finds the record already there, never a second one', async () => {
  const { findByName } = await import('../server/made.js');
  const target = { title: 'name', fields: [{ key: 'name', type: 'text' }, { key: 'client', type: 'text' }] };
  const r = (id, name, client) => ({ id, values: { name, client } });
  const list = [r('a', 'Dubai Hills Villa 14', 'Mr Rashid'), r('b', 'Al Barari Garden', 'Al Barari Residences'), r('c', 'Jumeirah Park', 'Sara')];
  assert.equal(findByName(list, target, 'Dubai Hills')?.id, 'a', 'a short name finds the project');
  assert.equal(findByName(list, target, 'dubai hills villa 14')?.id, 'a', 'the exact name, any case');
  assert.equal(findByName(list, target, 'Mr Rashid')?.id, 'a', 'a client name finds the record');
  assert.equal(findByName(list, target, 'Springs'), null, 'a name not there is no match');
  assert.equal(findByName([...list, r('d', 'Dubai Hills Villa 9', 'Omar')], target, 'Dubai Hills'), null, 'two possible records is no match');
});

test('case 02: a merged module card replaces the waiting one for the same module only', async () => {
  const { sameCard } = await import('../server/assistant.js');
  const card = title => ({ type: 'requirement', op: 'add', summary: title, fields: { kind: 'module', title } });
  assert.ok(sameCard(card('Crew time and salaries'), card('Crew time, day rates and salaries')));
  assert.ok(!sameCard(card('Crew time and salaries'), card('Vehicles and fuel')));
});

test('case 02: a changed module keeps every field and column that holds saved values', async () => {
  const { keepSavedFields } = await import('../server/made.js');
  const before = { key: 'buy', entities: [{ key: 'po', fields: [{ key: 'no', type: 'text' }, { key: 'note', type: 'text' }, { key: 'empty', type: 'text' }, { key: 'items', type: 'lines', columns: [{ key: 'item', type: 'text' }, { key: 'category', type: 'select' }] }] }] };
  const design = { modules: [{ key: 'buy', entities: [{ key: 'po', fields: [{ key: 'no', type: 'text' }, { key: 'items', type: 'lines', columns: [{ key: 'item', type: 'text' }] }] }] }] };
  const records = [{ type: 'made', app: 'buy', entity: 'po', values: { no: '1', note: 'keep me', items: [{ item: 'Palm', category: 'Plants' }] } }];
  keepSavedFields(design, [before], records);
  const f = design.modules[0].entities[0].fields;
  assert.ok(f.some(x => x.key === 'note'), 'a field with a saved value is kept');
  assert.ok(!f.some(x => x.key === 'empty'), 'an empty field may go');
  assert.deepEqual(f.find(x => x.key === 'items').columns.map(c => c.key), ['item', 'category'], 'a column with saved values is kept');
});

test('case 02: teammate BaseLattice is never given what people earn', async () => {
  const { withoutPay } = await import('../server/team-rodo.js');
  const fields = [{ key: 'person', label: 'Person', type: 'text' }, { key: 'rate', label: 'Day rate', type: 'money' }, { key: 'pay', label: 'Pay', type: 'money' }, { key: 'hours', label: 'Hours', type: 'number' }, { key: 'paid', label: 'Paid', type: 'yesno' }];
  assert.deepEqual(withoutPay({ person: 'Raju', rate: 120, pay: 1240, hours: 9, paid: true }, fields), { person: 'Raju', hours: 9, paid: true });
});
