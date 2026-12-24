/* Owner-authenticated memory/export API and truthful, searchable source labels. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
Object.assign(process.env, { AWS_LAMBDA_FUNCTION_NAME: 'business-memory-test', AI_MODE: 'mock', TABLE_NAME: '', WORKER_FUNCTION: '', MAIL_FROM: '', MAIL_ADMIN_TO: '', ADMIN_PASSWORD: 'synthetic-memory-test', SESSION_SECRET: 'e'.repeat(40), PUBLIC_URL: 'http://localhost', GTM_ID: '', META_PIXEL_ID: '' });
const { app } = await import('../server/app.js');
const store = await import('../server/store.js');
const { businessMemory } = await import('../server/business-memory.js');
const { cleanActions } = await import('../server/assistant.js');
const server = app.listen(0, '127.0.0.1');
await new Promise((resolve, reject) => { if (server.listening) resolve(); else { server.once('listening', resolve); server.once('error', reject); } });
const base = `http://127.0.0.1:${server.address().port}`;
test.after(() => server.close());
let sequence = 0;
function client() {
  let cookie = ''; const address = `198.19.0.${++sequence}:1000`;
  return async (path, body) => {
    const response = await fetch(base + path, { method: body === undefined ? 'GET' : 'POST', headers: { 'Content-Type': 'application/json', Cookie: cookie, 'CloudFront-Viewer-Address': address }, body: body === undefined ? undefined : JSON.stringify(body) });
    const cookies = response.headers.getSetCookie(); if (cookies.length) cookie = cookies.map(v => v.split(';')[0]).join('; ');
    return { status: response.status, body: await response.json() };
  };
}
async function fixture() {
  const session = await store.createSession(store.randomToken(), 'TEST-ONLY'), id = session.id;
  await store.createPilot(id, { id, businessName: 'Synthetic memory studio', actions: [], roles: [], signals: [], measures: [], revision: 1, taskModelVersion: 1 });
  await store.wsSaveProfile(id, { companyName: 'Synthetic memory studio', currency: 'AED', setupDone: true, modules: [] });
  const token = `${id}.${store.randomToken(32)}`;
  await store.putPilotAccess(id, store.sha256(token), Date.now() + 60000);
  const request = client(); assert.equal((await request('/api/pilot/access/redeem', { token })).status, 200);
  return { id, request };
}

test('memory requires owner access and cannot target another tenant through request data', async () => {
  const a = await fixture(), b = await fixture();
  assert.equal((await client()('/api/ws/memory')).status, 401);
  assert.equal((await a.request('/api/ws/memory', { text: 'Private update', operationId: 'operation-owner-a' })).status, 200);
  const result = await b.request('/api/ws/memory');
  assert.equal(result.status, 200); assert.ok(!JSON.stringify(result.body).includes('Private update'));
  assert.equal((await a.request('/api/ws/memory', { text: 'Bad target', operationId: 'operation-owner-a2', businessId: b.id })).status, 400);
  const entry = (await a.request('/api/ws/memory')).body.items.find(item => item.kind === 'note');
  assert.equal((await a.request(`/api/ws/memory/event/${entry.id}`)).body.item.text, 'Private update');
  assert.equal((await b.request(`/api/ws/memory/event/${entry.id}`)).status, 404);
  assert.equal((await client()(`/api/ws/memory/event/${entry.id}`)).status, 401);
});

test('capture survives retry, search and pagination without guessing a business fact', async () => {
  const { request, id } = await fixture();
  const first = await request('/api/ws/memory', { text: 'Supplier date is uncertain', operationId: 'operation-capture-one' });
  const second = await request('/api/ws/memory', { text: 'Supplier date is uncertain', operationId: 'operation-capture-one' });
  assert.equal(first.status, 200); assert.equal(second.body.existing, true);
  assert.equal(first.body.item.id, second.body.item.id); assert.match(first.body.receipt.message, /No business records changed/);
  assert.equal(first.body.item.truthStatus, 'owner_reported'); assert.equal(first.body.item.occurredAt, null);
  assert.equal((await store.wsList(id)).length, 0);
  await request('/api/ws/memory', { text: 'Customer date is uncertain', operationId: 'operation-capture-two' });
  const all = await request('/api/ws/memory?q=uncertain&limit=1');
  assert.equal(all.body.total, 2); assert.equal(all.body.items.length, 1); assert.equal(all.body.nextCursor, '1');
  const next = await request('/api/ws/memory?q=uncertain&limit=1&cursor=1');
  assert.notEqual(all.body.items[0].id, next.body.items[0].id); assert.equal(next.body.nextCursor, null);
  assert.deepEqual(all.body.coverage.connectedSources, []); assert.match(all.body.coverage.basis, /not independent confirmation/);
  for (const path of ['/api/ws/memory?limit=0', '/api/ws/memory?limit=101', '/api/ws/memory?cursor=-1']) assert.equal((await request(path)).status, 400);
  assert.equal((await request('/api/ws/memory', { text: 'x'.repeat(4001), operationId: 'operation-too-long' })).status, 400);
});

test('owner export contains original notes, versioned plan, changes and conversation within scope', async () => {
  const a = await fixture(), b = await fixture();
  await store.wsCaptureMemory(a.id, 'Original owner statement', 'operation-export-a');
  await store.wsCaptureMemory(b.id, 'Other business secret', 'operation-export-b');
  await store.addFramework(a.id, 1, JSON.stringify({ business_name: 'Synthetic memory studio', assumptions: ['Payment date is unknown'] }));
  await store.addAssistantMessage(a.id, { role: 'user', content: 'Do not assume payment', actions: [] });
  await store.wsCreate(a.id, { type: 'invoice', customer: 'Synthetic client', amount: 10000, status: 'sent' });
  const result = await a.request('/api/ws/export');
  assert.equal(result.status, 200); assert.ok(result.body.memory.some(v => v.text === 'Original owner statement'));
  assert.ok(result.body.memory.some(v => v.kind === 'record_change')); assert.equal(result.body.frameworks[0].version, 1);
  assert.equal(result.body.assistant[0].content, 'Do not assume payment'); assert.equal(result.body.records[0].currency, 'AED');
  assert.ok(!JSON.stringify(result.body).includes('Other business secret')); assert.ok(!JSON.stringify(result.body).includes('fingerprint'));
});

test('memory marks source dates as capture dates and planned values as intentions', () => {
  const result = businessMemory({ today: '2026-12-10', records: [{ id: 'p', type: 'task', title: 'Planned step', source: 'plan', updated_at: '2026-01-01T12:00:00Z', status: 'todo' }], messages: [{ key: 'a', role: 'assistant', content: 'An unverified idea', created_at: '2026-12-01T12:00:00Z' }] });
  assert.equal(result.items.find(v => v.kind === 'record').truthStatus, 'planned');
  assert.equal(result.items.find(v => v.kind === 'response').truthStatus, 'ai_generated');
  assert.ok(result.items.every(v => v.occurredAt === null)); assert.equal(result.coverage.lastRecordUpdate, '2026-01-01T12:00:00Z');
});

test('a monetary suggestion cannot change unit between preview and approval', async () => {
  const { id, request } = await fixture();
  const actions = cleanActions([{ op: 'add', type: 'invoice', summary: 'Review synthetic invoice', fields_json: JSON.stringify({ customer: 'Synthetic client', amount: 10000, status: 'sent' }) }], [], { currency: 'AED' });
  assert.equal(actions[0].currency, 'AED');
  const key = await store.addAssistantMessage(id, { role: 'assistant', content: 'Review AED 10,000', actions });
  assert.equal((await request('/api/ws/profile', { currency: 'USD' })).status, 200, 'empty workspace may change its unit');
  const approval = await request('/api/assistant/action', { key, index: 0, action: 'apply' });
  assert.equal(approval.status, 409); assert.match(approval.body.error, /currency changed/);
  assert.equal((await store.wsList(id)).length, 0);
  // The store also binds the unit, even if the profile changes after an API check.
  await assert.rejects(store.applyAssistantAction(id, key, 0, { type: 'invoice', data: { ...actions[0].fields, currency: actions[0].currency } }), /original currency/);
  assert.equal((await store.getAssistantMessage(id, key)).actions[0].state, 'new');
  assert.equal((await store.wsMemoryList(id)).filter(v => v.kind === 'record_change').length, 0);
});
