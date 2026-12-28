/* Case 02 (landscaping test, Dec 2026): rows 95 and 102. Mock AI, in-memory store. */
import { test } from 'node:test';
import assert from 'node:assert/strict';

Object.assign(process.env, {
  AWS_LAMBDA_FUNCTION_NAME: 'baselattice-case02-rows-test', AI_MODE: 'mock', TABLE_NAME: '', WORKER_FUNCTION: '', MAIL_FROM: '',
  ADMIN_PASSWORD: 'access-test-admin-password', SESSION_SECRET: 'w'.repeat(40), PUBLIC_URL: 'http://localhost', GTM_ID: '', META_PIXEL_ID: '',
  ASSISTANT_CREDITS: '20',
});
const { app } = await import('../server/app.js');
(await import('../server/open-workspace.js')).straight.on = false;
const store = await import('../server/store.js');
const made = await import('../server/made.js');
const server = app.listen(0, '127.0.0.1');
await new Promise(resolve => server.once('listening', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
test.after(() => server.close());

let n = 0;
function client(jar = {}) {
  const ip = `203.0.113.${40 + ++n}`;
  return async (path, body) => {
    const r = await fetch(base + path, { method: body === undefined ? 'GET' : 'POST', headers: { 'Content-Type': 'application/json', 'CloudFront-Viewer-Address': `${ip}:1`, Cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ') }, body: body === undefined ? undefined : JSON.stringify(body) });
    for (const c of r.headers.getSetCookie()) { const f = c.split(';')[0]; const i = f.indexOf('='); jar[f.slice(0, i)] = f.slice(i + 1); }
    return { status: r.status, body: await r.json().catch(() => null) };
  };
}
const plan = {
  business_name: 'Garden Co', one_line: 'x', how_it_makes_money: 'x', strategy: { name: 'x', what_you_offer: 'x', why_it_wins: 'x', where_it_can_cost: 'x' },
  stages: [{ name: 'x', what_happens: 'x', value_created: 'x', risk: 'x' }], signals: [], playbooks: [], measures: [], roles: [],
  first_workflow: { name: 'x', why_first: 'x', steps: ['x'] }, assumptions: [],
};
const ok = r => { assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body; };
const F = (key, label, type, extra = {}) => ({ key, label, type, required: false, list: true, options: [], ref: '', help: '', number_format: '', number_reset: 'period', fill_from: '', fill_by: '', formula: '', columns: [], rows_from: '', book: '', rollup: '', private: '', ...extra });
const C = (key, label, type, extra = {}) => ({ key, label, type, options: [], ref: '', fill_from: '', fill_by: '', formula: '', private: '', ...extra });
const E = (key, base, role, name, plural, title, fields, extra = {}) => ({ key, base, role, name, plural, intro: '', empty: '', add: `Add ${name.toLowerCase()}`, title, contact: '[]', copy_to: '', open: 'page', lock: '', fields: JSON.stringify(fields),
  period: { on: false, start: '', end: '', soon_days: 14, active: '', soon: '', ended: '' }, due: { on: false, field: '', done: '', label: '' }, document: { on: false, name: '', template: '', color: '' }, tiles: [], ...extra });
const M = (key, name, roles, entities, extra = {}) => ({ key, name, purpose: 'x', icon: 'box', why: 'x', level_hint: 1, needs: [], books: '[]', rules: '[]', moves: '[]', roles, entities, ...extra });


/* A landscaper's warranties (case 02 row 102): the card promised the handover date from the project, the warranty
   months, the end worked out, and "Under warranty / Expired" worked out. */
function design() {
  return made.designSpec({ intro: '', cannot: [], modules: [
    M('jobs', 'Projects', ['sales', 'accounts'], [
      E('project', 'project', 'project', 'Project', 'Projects', 'name', [F('name', 'Name', 'text', { required: true }), F('client', 'Client', 'text'), F('handover', 'Handover date', 'date')]),
      E('claim', 'other', 'other', 'Warranty claim', 'Warranty claims', 'note', [F('note', 'What happened', 'text'), F('project', 'Project', 'ref', { ref: 'project' }),
        F('handover', 'Handover date', 'date', { fill_from: 'project.handover' }), F('kind', 'Claim type', 'select', { options: ['Plants', 'Irrigation'] }),
        F('months', 'Warranty months', 'number', { formula: 'pick(kind, "Plants", 6, "Irrigation", 12, 12)' }),
        F('warranty_end', 'Warranty end', 'date', { formula: 'add_months(handover, months)' }),
        F('visit', 'Follow-up visit', 'date', { formula: 'add_days(warranty_end, 7)' }),
        F('bad_end', 'Not a date formula', 'date', { formula: 'months * 2' }),
        F('bad_num', 'Number from a date', 'number', { formula: 'add_days(handover, 3)' })],
      { period: JSON.stringify({ on: true, start: 'handover', end: 'warranty_end', soon_days: 30, active: 'Under warranty', soon: 'Ends soon', ended: 'Expired' }) }),
    ]),
  ] });
}

test('case 02 row 102: a date worked out from another date, and its status from the period', async () => {
  const spec = design().modules[0], claim = spec.entities.find(e => e.key === 'claim'), f = k => claim.fields.find(x => x.key === k);
  assert.equal(f('warranty_end').formula, 'add_months(handover, months)');
  assert.equal(f('visit').formula, 'add_days(warranty_end, 7)', 'a worked-out date may start from one worked out before it');
  assert.equal(f('bad_end').formula, undefined, 'a date field takes only a date formula');
  assert.equal(f('bad_num').formula, undefined, 'a number field never takes a date formula');
  assert.deepEqual([claim.period.start, claim.period.end, claim.period.active, claim.period.ended], ['handover', 'warranty_end', 'Under warranty', 'Expired']);
  assert.equal(made.addToDate('2026-01-31', 'add_months', 1), '2026-02-28', 'the 31st plus a month ends on the month\'s last day');
  assert.equal(made.addToDate('2024-02-29', 'add_years', 1), '2025-02-28');
  assert.equal(made.addToDate('2026-12-28', 'add_days', 10), '2027-01-07');

  const invite = await store.createInvite({ label: 'Garden Co', max_sessions: 1, budget_usd: null, expires_at: new Date(Date.now() + 864e5).toISOString(), email: `w${++n}@example.com`, name: 'Owner' });
  const token = store.randomToken();
  const s = await store.createSession(token, invite.code);
  await store.addFramework(s.id, 1, JSON.stringify(plan));
  await store.updateSession(s.id, { status: 'framework', business_name: 'Garden Co' });
  const owner = client({ bl_s: token });
  assert.equal((await owner('/api/session/review', { version: 1, checks: {} })).status, 200);
  const conf = await owner('/api/session/confirm', {});
  const p = client();
  assert.equal((await p('/api/pilot/access/redeem', { token: new URL(conf.body.access.url).searchParams.get('token') })).status, 200);
  ok(await p('/api/ws/setup', { companyName: 'Garden Co', teamSize: '2-5', currency: 'AED', theme: 'light', accent: 'green' }));
  await store.wsCreate(s.id, { type: 'made_module', key: spec.key, version: 1, spec, decision: { level: 'instant', reasons: [] }, status: 'ACTIVE', data: { status: 'done' }, history: [] });
  const proj = ok(await p('/api/ws/made/r', { app: 'jobs', entity: 'project', values: { name: 'Villa garden', client: 'A client', handover: '2026-06-30' } })).record;
  // A typed end is replaced by the worked-out one; the handover comes from the project.
  const rec = ok(await p('/api/ws/made/r', { app: 'jobs', entity: 'claim', values: { note: 'Dry palms', project: proj.id, kind: 'Irrigation', warranty_end: '2030-01-01' } })).record;
  assert.equal(rec.values.handover, '2026-06-30');
  assert.equal(rec.values.months, 12);
  assert.equal(rec.values.warranty_end, '2027-06-30');
  assert.equal(rec.values.visit, '2027-07-07');
  const changed = ok(await p(`/api/ws/made/r/${rec.id}`, { values: { ...rec.values, kind: "Plants" }, revision: rec.revision })).record;
  assert.equal(changed.values.warranty_end, '2026-12-30', 'six months for plants');
  // As the owner types: the form shows the date before the save.
  const c = ok(await p('/api/ws/made/compute', { app: 'jobs', entity: 'claim', values: { handover: '2026-01-31', kind: 'Plants' } }));
  assert.equal(c.values.warranty_end, '2026-07-31');
  const none = ok(await p('/api/ws/made/compute', { app: 'jobs', entity: 'claim', values: { kind: 'Plants' } }));
  assert.equal(none.values.warranty_end ?? null, null, 'no handover date yet: no end');
});
