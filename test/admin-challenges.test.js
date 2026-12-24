/* Challenging Module (15 Dec 2026): the admin Challengers space and challenge businesses.
   Mock AI, in-memory store, email off. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adminLogin } from './admin-login.js';

Object.assign(process.env, {
  AI_MODE: 'mock', TABLE_NAME: '', WORKER_FUNCTION: '', MAIL_FROM: '', MAIL_ADMIN_TO: '', ANTHROPIC_ADMIN_KEY: '',
  ADMIN_PASSWORD: 'challenges-test-admin-password', SESSION_SECRET: 's'.repeat(40), PUBLIC_URL: 'http://localhost', GTM_ID: '', META_PIXEL_ID: '',
});
const { app } = await import('../server/app.js');
const store = await import('../server/store.js');
const server = app.listen(0, '127.0.0.1');
await new Promise(resolve => server.once('listening', resolve));
const base = `http://127.0.0.1:${server.address().port}`;
test.after(() => server.close());

function client() {
  const jar = {};
  const call = async (path, body) => {
    const r = await fetch(base + path, { method: body === undefined ? 'GET' : 'POST', headers: { 'Content-Type': 'application/json', 'CloudFront-Viewer-Address': '198.51.100.77:1', Cookie: Object.entries(jar).map(([k, v]) => `${k}=${v}`).join('; ') }, body: body === undefined ? undefined : JSON.stringify(body) });
    for (const c of r.headers.getSetCookie()) { const f = c.split(';')[0]; const i = f.indexOf('='); jar[f.slice(0, i)] = f.slice(i + 1); }
    return { status: r.status, body: await r.json().catch(() => null) };
  };
  return call;
}

const supplier = {
  business: 'Fig & Thyme Catering (fake)', story: 'A 6-person catering business.', team: 'Lina (owner), Omar (chef)',
  incident: 'A supplier misses the delivery for a 200-person event.', request: 'When a supplier misses a delivery, find backup suppliers, compare prices and prepare the order for my approval.',
  rodo_did: 'Recorded the incident and drafted a checklist.', stopped_at: 'Could not look up outside suppliers.', missing: 'No outside data lookup; no approve-then-order action.',
  category: 'technical', date: '2026-12-15',
};

test('challenges: record, triage, implement with a note, retest; close only on a passing retest of the same request', async () => {
  const a = client();
  assert.equal((await a('/api/admin/challenges')).status, 401, 'admin only');
  await adminLogin(a);

  assert.equal((await a('/api/admin/challenges', { business: 'X' })).status, 400, 'the request is required');
  assert.equal((await a('/api/admin/challenges', { ...supplier, category: 'other' })).status, 400);
  const one = (await a('/api/admin/challenges', supplier)).body.challenge;
  assert.equal(one.id, 'CH-2026-001');
  assert.equal(one.status, 'new');

  // CH-09: without a suggestion (or "unknown") it cannot leave New.
  assert.equal((await a(`/api/admin/challenges/${one.id}`, { status: 'research' })).status, 409);
  assert.equal((await a(`/api/admin/challenges/${one.id}/implemented`, { note: 'x' })).status, 409);
  let c = (await a(`/api/admin/challenges/${one.id}`, { suggestion: 'Add approved outside data sources and a propose → approve → execute action.' })).body.challenge;
  assert.equal(c.status, 'new');
  assert.equal((await a(`/api/admin/challenges/${one.id}`, { status: 'triaged' })).status, 409, 'triage needs a priority');
  c = (await a(`/api/admin/challenges/${one.id}`, { priority: 'high' })).body.challenge;
  assert.equal(c.status, 'triaged', 'setting a priority triages a complete challenge');

  // Closed and implemented are not picked directly.
  assert.equal((await a(`/api/admin/challenges/${one.id}`, { status: 'closed' })).status, 400);
  assert.equal((await a(`/api/admin/challenges/${one.id}`, { status: 'implemented' })).status, 400);
  assert.equal((await a(`/api/admin/challenges/${one.id}/retest`, { result: 'pass', same_request: true })).status, 409, 'no retest before it is implemented');
  // CH-15: implemented only with a note.
  assert.equal((await a(`/api/admin/challenges/${one.id}/implemented`, { note: ' ' })).status, 400);
  c = (await a(`/api/admin/challenges/${one.id}/implemented`, { note: 'Added the integration capability and approval action.' })).body.challenge;
  assert.equal(c.status, 'implemented');

  // A failed retest goes back to implementing with the new stopping point.
  assert.equal((await a(`/api/admin/challenges/${one.id}/retest`, { result: 'fail' })).status, 400, 'say where it stopped');
  c = (await a(`/api/admin/challenges/${one.id}/retest`, { result: 'fail', stopped_at: 'Found suppliers but could not compare prices.' })).body.challenge;
  assert.equal(c.status, 'implementing');
  assert.equal(c.stopped_at, 'Found suppliers but could not compare prices.');
  await a(`/api/admin/challenges/${one.id}/implemented`, { note: 'Added price comparison.' });
  // AC-05: a pass must be of the same request.
  assert.equal((await a(`/api/admin/challenges/${one.id}/retest`, { result: 'pass' })).status, 400);
  c = (await a(`/api/admin/challenges/${one.id}/retest`, { result: 'pass', same_request: true })).body.challenge;
  assert.equal(c.status, 'closed');
  assert.equal(c.retests.length, 2);
  assert.equal((await a(`/api/admin/challenges/${one.id}`, { status: 'research' })).status, 409, 'closed stays closed');

  // Import several from a QC run; "unknown" counts as complete; IDs are never reused.
  const imp = (await a('/api/admin/challenges', { challenges: [{ ...supplier, request: 'Book staff from an agency', suggestion_unknown: true }, { ...supplier, request: 'Read the supplier’s emails' }] })).body;
  assert.deepEqual(imp.saved, ['CH-2026-002', 'CH-2026-003']);
  assert.equal((await a('/api/admin/challenges/CH-2026-002', { status: 'research' })).body.challenge.status, 'research');

  // Reject needs a reason; reopen goes back to New.
  assert.equal((await a('/api/admin/challenges/CH-2026-003/reject', {})).status, 400);
  assert.equal((await a('/api/admin/challenges/CH-2026-003/reject', { reason: 'Outside our direction.' })).body.challenge.status, 'rejected');
  assert.equal((await a('/api/admin/challenges/CH-2026-003/reject', { reopen: true })).body.challenge.status, 'new');

  const quick = (await a('/api/admin/challenges', { ...supplier, suggestion: 'x', priority: 'low' })).body.challenge;
  assert.equal(quick.status, 'triaged', 'saved complete with a priority: already triaged');
  await a(`/api/admin/challenges/${quick.id}/reject`, { reason: 'Test only.' });
  const all = (await a('/api/admin/challenges')).body;
  assert.deepEqual(all.challenges.map(x => x.id), ['CH-2026-004', 'CH-2026-003', 'CH-2026-002', 'CH-2026-001'], 'newest first');
  assert.deepEqual(all.counts, { total: 4, open: 2, incomplete: 1, research: 1, retest: 0, closed: 1 });
  assert.equal((await a('/api/admin/challenges/CH-2026-999')).status, 404);
});

test('a client marked as a challenge business is flagged and left out of client figures', async () => {
  const a = client(); await adminLogin(a);
  const inv = await store.createInvite({ label: 'QC', max_sessions: 1, budget_usd: null, expires_at: new Date(Date.now() + 864e5).toISOString() });
  const s = await store.createSession(store.randomToken(), inv.code, 'Fig & Thyme Catering');
  assert.equal((await a(`/api/admin/clients/${s.id}/challenge`, { challenge: 'yes' })).status, 400);
  assert.equal((await a('/api/admin/clients/nope/challenge', { challenge: true })).status, 404);
  await a(`/api/admin/clients/${s.id}/challenge`, { challenge: true });
  assert.equal((await a(`/api/admin/clients/${s.id}`)).body.challenge, true);
  assert.equal((await a('/api/admin/clients')).body.clients.find(x => x.id === s.id).challenge, true);
  const { challengeTenants } = await import('../server/admin-challenges.js');
  assert.ok((await challengeTenants()).has(s.id));
});

test('research points: add, categorise, link to challenges, move through statuses; Done needs a passed retest or a reason', async () => {
  const a = client(); await adminLogin(a);
  const open = (await a('/api/admin/challenges', { ...supplier, request: 'Plan staff rotas from standups', suggestion_unknown: true })).body.challenge;
  const closed = (await a('/api/admin/challenges', { ...supplier, request: 'Chase late invoices by email', suggestion: 'Email sending action', priority: 'medium' })).body.challenge;
  await a(`/api/admin/challenges/${closed.id}/implemented`, { note: 'Added the email action.' });
  await a(`/api/admin/challenges/${closed.id}/retest`, { result: 'pass', same_request: true });

  assert.equal((await a('/api/admin/research', { why: 'x' })).status, 400, 'a title is required');
  assert.equal((await a('/api/admin/research', { title: 'X', challenge_ids: ['CH-2026-999'] })).status, 400, 'links must be real challenges');
  assert.equal((await a('/api/admin/research', { title: 'X', category: 'other' })).status, 400);
  const p = (await a('/api/admin/research', { title: 'How to plan rotas from free text', why: 'Staffing is a top pain', category: 'technical', challenge_ids: [open.id] })).body.point;
  assert.match(p.id, /^RP-\d{4}-001$/);
  assert.equal(p.status, 'new');

  // CH-21: the challenge shows its points.
  assert.deepEqual((await a(`/api/admin/challenges/${open.id}`)).body.research.map(x => x.id), [p.id]);

  let r = (await a(`/api/admin/research/${p.id}`, { status: 'researching', learned: 'Rotas need a calendar block.' })).body.point;
  assert.equal(r.status, 'researching');
  // CH-24: no passed retest and no reason: not Done.
  assert.equal((await a(`/api/admin/research/${p.id}`, { status: 'done' })).status, 409);
  r = (await a(`/api/admin/research/${p.id}`, { status: 'done', done_reason: 'Covered by another point.' })).body.point;
  assert.deepEqual([r.status, r.done_by], ['done', 'manual']);

  // Linked to a challenge that passed its retest: Done, retested.
  const q = (await a('/api/admin/research', { title: 'Email deliverability', challenge_ids: [closed.id] })).body.point;
  r = (await a(`/api/admin/research/${q.id}`, { status: 'done' })).body.point;
  assert.deepEqual([r.status, r.done_by], ['done', 'retest']);

  const list = (await a('/api/admin/research')).body;
  assert.equal(list.counts.total, 2);
  assert.equal(list.counts.done, 2);
  const one = (await a(`/api/admin/research/${q.id}`)).body;
  assert.deepEqual(one.challenges.map(x => [x.id, x.status]), [[closed.id, 'closed']]);
  assert.equal((await a('/api/admin/research/RP-2026-999')).status, 404);
});
