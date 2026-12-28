/* The daily Rodo run of a made module (made-runs.js, SPEC 10a): switched on by the team, set by the owner,
   records checked like hand-made ones, a daily limit, and the hourly sweep. Mock AI, in-memory store. */
import { test } from 'node:test';
import assert from 'node:assert/strict';

Object.assign(process.env, {
  AWS_LAMBDA_FUNCTION_NAME: 'baselattice-made-runs-test', AI_MODE: 'mock', TABLE_NAME: '', WORKER_FUNCTION: '', MAIL_FROM: '',
  ADMIN_PASSWORD: 'assistant-test-admin-password', SESSION_SECRET: 'a'.repeat(40), PUBLIC_URL: 'http://localhost', GTM_ID: '', META_PIXEL_ID: '',
  ASSISTANT_CREDITS: '3',
});
const { app } = await import('../server/app.js');
const store = await import('../server/store.js');
const { designSpec, smokeTest } = await import('../server/made.js');
const { decide } = await import('../server/policy.js');
const runs = await import('../server/made-runs.js');
const server = app.listen(0, '127.0.0.1');
await new Promise(resolve => server.once('listening', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
test.after(() => server.close());

let n = 0;
function client(jar = {}) {
  const ip = `203.0.113.${++n}`;
  return async (path, body) => {
    const r = await fetch(base + path, { method: body === undefined ? 'GET' : 'POST', headers: { 'Content-Type': 'application/json', 'CloudFront-Viewer-Address': `${ip}:1`, Cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ') }, body: body === undefined ? undefined : JSON.stringify(body) });
    for (const c of r.headers.getSetCookie()) { const f = c.split(';')[0]; const i = f.indexOf('='); jar[f.slice(0, i)] = f.slice(i + 1); }
    return { status: r.status, body: await r.json().catch(() => null) };
  };
}
const plan = {
  business_name: 'Assist Co', one_line: 'x', how_it_makes_money: 'x',
  strategy: { name: 'x', what_you_offer: 'x', why_it_wins: 'x', where_it_can_cost: 'x' },
  stages: [{ name: 'x', what_happens: 'x', value_created: 'x', risk: 'x' }],
  signals: [{ name: 'Late final payment', watch_for: 'x', act_when: 'x', why_it_matters: 'x', where_to_see_it: 'x' }],
  playbooks: [{ signal: 'Late final payment', next_move: 'x', owner_role: 'x', due: 'x', customer_message: 'x', approved_by: 'x', guardrail: 'x', check_again: 'x', if_it_works: 'x', if_not: 'x' }],
  measures: [{ name: 'x', kind: 'cash', how_to_measure: 'x', starting_point: 'x' }],
  roles: [{ role: 'x', responsibilities: 'x' }],
  first_workflow: { name: 'x', why_first: 'x', steps: ['x'] },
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
  assert.equal((await p('/api/ws/setup', { companyName: 'BaseLattice', teamSize: '2-5', currency: 'QAR', theme: 'dark', accent: 'green' })).status, 200);
  return { p, id: s.id };
}
const ok = r => { assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body; };

const f = (key, label, type, o = {}) => ({ key, label, type, required: false, list: true, options: [], ref: '', help: '', ...o });
const content = () => designSpec({ intro: '', cannot: [], modules: [{ key: 'content', name: 'Content', purpose: 'Daily post ideas', icon: 'note', why: '', level_hint: 1,
  needs: [{ capability: 'ai_recurring', what: 'Daily drafts from trends', essential: false }],
  entities: [
    { key: 'draft', base: 'note', role: 'note', name: 'Draft', plural: 'Drafts', intro: '', empty: '', add: '', title: 'hook', fields: [
      f('date', 'Date', 'date', { required: true }), f('platform', 'Platform', 'select', { options: ['Instagram', 'YouTube'] }), f('hook', 'Hook', 'text', { required: true }),
      f('caption', 'Caption', 'longtext'), f('link', 'Link', 'url'), f('status', 'Status', 'select', { options: ['Draft', 'Approved', 'Rejected', 'Posted'] }), f('views', 'Views', 'number')],
      period: { on: false }, due: { on: false }, document: { on: false } },
    { key: 'result', base: 'note', role: 'note', name: 'Result', plural: 'Results', intro: '', empty: '', add: '', title: 'post', fields: [f('post', 'Post', 'text', { required: true }), f('views', 'Views', 'number')],
      period: { on: false }, due: { on: false }, document: { on: false } }] }] }).modules[0];

async function liveContent(id) {
  const spec = content();
  const decision = decide(spec, { smoke: smokeTest(spec) });
  return store.wsCreate(id, { type: 'made_module', key: spec.key, version: 1, spec, decision, status: 'ACTIVE', data: { status: 'fresh' }, history: [] });
}
const drafts = async id => (await store.wsList(id)).filter(r => r.type === 'made' && r.app === 'content' && r.entity === 'draft' && !r.deleting);

test('the run is paid, so it is held for the team and the owner cannot switch it on alone', async () => {
  const { p, id } = await pilotClient();
  await liveContent(id);
  const v = ok(await p('/api/ws/made'));
  const m = v.modules.find(x => x.key === 'content');
  assert.equal(m.status, 'ACTIVE', 'the module itself works');
  assert.ok(m.features.some(f => f.capability === 'ai_recurring' && !f.active), 'the daily run is held as an extra');
  assert.equal(m.run.granted, false);
  assert.equal(m.run.entity, 'draft');
  assert.equal((await p('/api/ws/made/m/content/run', { on: true, brief: 'Hooks' })).status, 409);
  assert.equal((await p('/api/ws/made/m/content/run/now', {})).status, 409);
  ok(await p('/api/ws/made/m/content/request', { capability: 'ai_recurring' }));
  const cr = await store.wsGet(id, 'change_request', runs.runRequestId('content'));
  assert.ok(cr, 'the request uses the id the run looks for');
  assert.equal(ok(await p('/api/ws/made')).modules.find(x => x.key === 'content').run.requested, true);
});

test('once the team accepts, the owner sets it and BaseLattice adds checked drafts: no numbers, status starts at Draft', async () => {
  const { p, id } = await pilotClient();
  await liveContent(id);
  ok(await p('/api/ws/made/m/content/request', { capability: 'ai_recurring' }));
  const cr = await store.wsGet(id, 'change_request', runs.runRequestId('content'));
  await store.wsUpdate(id, 'change_request', cr.id, { status: 'accepted' }, cr.revision);

  assert.equal((await p('/api/ws/made/m/content/run', { on: true, brief: '' })).status, 400, 'a brief comes first');
  assert.equal((await p('/api/ws/made/m/content/run', { count: 50 })).status, 400);
  assert.equal((await p('/api/ws/made/m/content/run', { daily_usd: 100 })).status, 400);
  assert.equal((await p('/api/ws/made/m/content/run', { entity: 'ghost' })).status, 400);
  assert.equal((await p('/api/ws/made/m/content/run', { tz: 'Mars/Base' })).status, 400);
  const v = ok(await p('/api/ws/made/m/content/run', { on: true, brief: 'Three reel hooks a day about an AI intern.', count: 3, hour: 7, daily_usd: 1, web: true, tz: 'Asia/Qatar' }));
  const r = v.modules.find(x => x.key === 'content').run;
  assert.equal(r.on, true); assert.equal(r.count, 3); assert.equal(r.tz, 'Asia/Qatar');
  assert.ok((await store.madeRunIds()).includes(id), 'the hourly sweep knows this workspace');

  const after = ok(await p('/api/ws/made/m/content/run/now', {}));
  const list = await drafts(id);
  assert.equal(list.length, 3);
  for (const d of list) {
    assert.equal(d.made_by, 'rodo');
    assert.equal(d.values.status, 'Draft', 'a person reviews every record');
    assert.equal(d.values.views, undefined, 'BaseLattice never writes numbers');
    assert.ok(d.values.hook && /^\d{4}-\d{2}-\d{2}$/.test(d.values.date));
  }
  const run = after.modules.find(x => x.key === 'content').run;
  assert.equal(run.job, null);
  assert.equal(run.runs[0].made, 3); assert.equal(run.runs[0].by, 'owner'); assert.equal(run.runs[0].ok, true);
  const notice = (await store.wsList(id)).find(x => x.type === 'notice' && /BaseLattice added 3 drafts/.test(x.title));
  assert.ok(notice, 'the owner is told');
  assert.equal(notice.link, '#made?m=content&e=draft');

  // Switching it off takes the workspace out of the sweep.
  ok(await p('/api/ws/made/m/content/run', { on: false }));
  assert.ok(!(await store.madeRunIds()).includes(id));
});

test('the sweep runs a module once a day after its hour, and the daily limit is never passed', async () => {
  const { p, id } = await pilotClient();
  const rec = await liveContent(id);
  await store.wsCreate(id, { id: runs.runRequestId('content'), type: 'change_request', title: 'x', status: 'live', kind: 'feature' });
  ok(await p('/api/ws/made/m/content/run', { on: true, brief: 'Hooks', count: 2, hour: 0, daily_usd: 1, tz: 'UTC' }));
  assert.equal((await runs.runDueModules(id)).ran, 1);
  assert.equal((await drafts(id)).length, 2);
  assert.equal((await runs.runDueModules(id)).ran, 0, 'once a day');
  const now = (await store.wsList(id)).find(r => r.id === rec.id);
  assert.equal(now.run.last_day, runs.localNow('UTC').today);
  assert.equal(now.run.runs.at(-1).by, 'schedule');

  // A limit below the worst case of one call: the run is skipped and says why; nothing is spent.
  ok(await p('/api/ws/made/m/content/run', { daily_usd: 0.1 }));
  const v = ok(await p('/api/ws/made/m/content/run/now', {}));
  const last = v.modules.find(x => x.key === 'content').run.runs[0];
  assert.equal(last.made, 0); assert.equal(last.usd, 0);
  assert.match(last.note, /limit/);
  assert.equal((await drafts(id)).length, 2);
});

test('B121: a module made again is the one set and run, never the removed copy with the same key', async () => {
  const { p, id } = await pilotClient();
  const spec = content();
  // The removed copy is older, so it comes first, and it still says it runs.
  await store.wsCreate(id, { id: '0000removed', type: 'made_module', key: 'content', version: 1, spec, decision: decide(spec, { smoke: smokeTest(spec) }), status: 'RETIRED', data: { status: 'fresh' }, run: { on: true, brief: 'Old hooks', count: 1, hour: 0, daily_usd: 1, tz: 'UTC' }, history: [] });
  const rec = await liveContent(id);
  await store.wsCreate(id, { id: runs.runRequestId('content'), type: 'change_request', title: 'x', status: 'live', kind: 'feature' });
  assert.equal((await runs.runDueModules(id)).ran, 0, 'the removed copy\'s settings never run the module in use');
  ok(await p('/api/ws/made/m/content/run', { on: true, brief: 'Hooks', count: 2, hour: 0, daily_usd: 1, tz: 'UTC' }));
  const both = (await store.wsList(id)).filter(r => r.type === 'made_module' && r.key === 'content');
  assert.deepEqual(both.map(r => [r.status, r.run?.brief]), [['RETIRED', 'Old hooks'], ['ACTIVE', 'Hooks']]);
  assert.equal((await runs.runDueModules(id)).ran, 1);
  assert.equal((await drafts(id)).length, 2);
  assert.equal((await store.wsList(id)).find(r => r.id === rec.id).run.runs.at(-1).by, 'schedule');
});

test('a module that is off or whose data is not set up does not run', async () => {
  const { p, id } = await pilotClient();
  const rec = await liveContent(id);
  await store.wsCreate(id, { id: runs.runRequestId('content'), type: 'change_request', title: 'x', status: 'accepted', kind: 'feature' });
  ok(await p('/api/ws/made/m/content/run', { on: true, brief: 'Hooks', hour: 0 }));
  const cur = (await store.wsList(id)).find(r => r.id === rec.id);
  await store.wsUpdate(id, 'made_module', rec.id, { data: { status: 'needed' } }, cur.revision);
  assert.equal((await p('/api/ws/made/m/content/run/now', {})).status, 409);
  assert.equal((await runs.runDueModules(id)).ran, 0);
  assert.equal((await drafts(id)).length, 0);
});

test('what BaseLattice returns is cleaned before the usual checks: choices by name, bad links dropped, status forced', () => {
  const e = content().entities[0];
  const v = runs.valuesFrom(e, { platform: 'youtube', hook: '  A hook  ', link: 'javascript:alert(1)', status: 'Posted', views: 999, caption: '', date: 'tomorrow' }, '2026-12-17');
  assert.deepEqual(v, { platform: 'YouTube', hook: 'A hook', status: 'Draft', date: '2026-12-17' });
  const schema = runs.runSchema(e);
  const props = schema.properties.records.items.properties;
  assert.ok(!('views' in props) && !('status' in props), 'no numbers and no status in what the AI may write');
  assert.deepEqual(props.platform.enum, ['Instagram', 'YouTube']);
  assert.deepEqual(schema.properties.records.items.required.sort(), Object.keys(props).sort());
});

test('a daily run never adds a lead that is already in the list (SPEC 10a)', async () => {
  const { sameAs } = await import('../server/made-runs.js');
  const entity = { title: 'name', fields: [{ key: 'name', type: 'text' }, { key: 'phone', type: 'phone' }, { key: 'email', type: 'email' }, { key: 'note', type: 'text' }] };
  const seen = sameAs(entity, [{ values: { name: 'Musk Corner', phone: '+971 50 123 4567', email: 'Hi@Musk.ae' } }, { values: { name: 'Not interested Co', note: 'x' } }]);
  assert.equal(seen({ name: 'musk  corner' }), true, 'same name, any case or spacing');
  assert.equal(seen({ name: 'Other', phone: '00971501234567' }), true, 'same phone, written another way');
  assert.equal(seen({ name: 'Other 2', email: 'hi@musk.ae' }), true, 'same email');
  assert.equal(seen({ name: 'Not Interested Co' }), true, 'someone marked not interested is never added again');
  assert.equal(seen({ name: 'Scent House', phone: '123' }), false, 'a new business');
  assert.equal(seen({ name: 'Scent House' }), true, 'and not twice in one run');
  assert.equal(seen({ note: 'Sample note 1' }), false, 'other text fields do not count');
  // A list that is not of people can repeat a title on purpose.
  const brief = sameAs({ title: 'title', fields: [{ key: 'title', type: 'text' }, { key: 'body', type: 'longtext' }] }, [{ values: { title: 'Morning brief' } }]);
  assert.equal(brief({ title: 'Morning brief', body: 'Today' }), false, 'a daily brief keeps its usual title');
});
