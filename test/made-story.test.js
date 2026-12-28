/* A record's story (SPEC 5d, made.js): what links to a record, the Rodo chats that used or named it, the notes
   and links the owner adds, and when it was added, imported or changed. Mock AI, in-memory store. */
import { test } from 'node:test';
import assert from 'node:assert/strict';

Object.assign(process.env, {
  AWS_LAMBDA_FUNCTION_NAME: 'baselattice-made-story-test', AI_MODE: 'mock', TABLE_NAME: '', WORKER_FUNCTION: '', MAIL_FROM: '',
  ADMIN_PASSWORD: 'assistant-test-admin-password', SESSION_SECRET: 'a'.repeat(40), PUBLIC_URL: 'http://localhost', GTM_ID: '', META_PIXEL_ID: '',
  ASSISTANT_CREDITS: '3',
});
const { app } = await import('../server/app.js');
// The same older workspace as made.test.js (plan review first), so Rodo's mock design gives clients and subscriptions.
(await import('../server/open-workspace.js')).straight.on = false;
const store = await import('../server/store.js');
const { storyOf, NOTE_MAX, changeOf, changeText } = await import('../server/made.js');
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
  business_name: 'Story Co', one_line: 'x', how_it_makes_money: 'x',
  strategy: { name: 'x', what_you_offer: 'x', why_it_wins: 'x', where_it_can_cost: 'x' },
  stages: [{ name: 'x', what_happens: 'x', value_created: 'x', risk: 'x' }],
  signals: [{ name: 'Late payment', watch_for: 'x', act_when: 'x', why_it_matters: 'x', where_to_see_it: 'x' }],
  playbooks: [{ signal: 'Late payment', next_move: 'x', owner_role: 'Owner', due: 'x', customer_message: 'x', approved_by: 'Owner', guardrail: 'x', check_again: 'x', if_it_works: 'x', if_not: 'x' }],
  measures: [{ name: 'x', kind: 'cash', how_to_measure: 'x', starting_point: 'x' }],
  roles: [{ role: 'Owner', responsibilities: 'x' }],
  first_workflow: { name: 'x', why_first: 'x', steps: ['x'] },
  assumptions: [],
};
async function pilotClient() {
  const invite = await store.createInvite({ label: 'Story Co', max_sessions: 1, budget_usd: null, expires_at: new Date(Date.now() + 864e5).toISOString(), email: `story${++n}@example.com`, name: 'Owner' });
  const token = store.randomToken();
  const s = await store.createSession(token, invite.code);
  await store.addFramework(s.id, 1, JSON.stringify(plan));
  await store.updateSession(s.id, { status: 'framework', business_name: 'Story Co' });
  const owner = client({ bl_s: token });
  assert.equal((await owner('/api/session/review', { version: 1, checks: {} })).status, 200);
  const conf = await owner('/api/session/confirm', {});
  const p = client();
  assert.equal((await p('/api/pilot/access/redeem', { token: new URL(conf.body.access.url).searchParams.get('token') })).status, 200);
  return { p, id: s.id };
}
const ok = r => { assert.equal(r.status, 200, JSON.stringify(r.body)); return r.body; };

test('a story is worked out from links, chats, notes, imports and changes, newest first', () => {
  const specs = [
    { key: 'clients', entities: [{ key: 'client', name: 'Client', title: 'name', fields: [{ key: 'name', label: 'Name', type: 'text' }] }] },
    { key: 'orders', entities: [{ key: 'order', name: 'Order', title: 'ref', fields: [{ key: 'ref', label: 'Ref', type: 'text' }, { key: 'items', label: 'Items', type: 'lines', columns: [{ key: 'for', label: 'For', type: 'ref' }] }] }] },
  ];
  const noor = { type: 'made', id: 'c1', app: 'clients', entity: 'client', values: { name: 'Noor' }, created_at: '2026-12-01T10:00:00Z', values_at: '2026-12-04T10:00:00Z',
    story_notes: [{ id: 'n-1', at: '2026-12-03T10:00:00Z', text: 'Tagged us https://www.instagram.com/p/abc/' }] };
  const order = { type: 'made', id: 'o1', app: 'orders', entity: 'order', values: { ref: 'A-1', items: [{ for: 'c1' }] }, created_at: '2026-12-02T10:00:00Z' };
  const records = [noor, order,
    { ...order, id: 'o2', sandbox: true },                                   // a preview sample never links to a real record
    { ...order, id: 'o4', locked: true },                                     // nor does a read-only trial record
    { type: 'made', id: 'o3', app: 'orders', entity: 'order', values: { ref: 'A-2' }, from: { app: 'clients', entity: 'client', id: 'c1' }, created_at: '2026-12-05T10:00:00Z' },
    { type: 'data_import', id: 'i1', file: { name: 'clients.csv' }, created: [{ id: 'c1' }], updated: [], status: 'accepted', created_at: '2026-12-01T10:00:00Z' },
    { type: 'data_import', id: 'i2', file: { name: 'old.csv' }, created: [], updated: [{ id: 'c1' }], status: 'reversed', created_at: '2026-12-01T11:00:00Z' }];
  const messages = [
    { role: 'user', content: 'How is noor doing?', created_at: '2026-12-06T10:00:00Z' },
    { role: 'assistant', content: 'All paid up.', sources: [{ type: 'made', id: 'c1' }], created_at: '2026-12-06T10:00:01Z' },
    { role: 'user', content: 'Noorah paid today', created_at: '2026-12-07T10:00:00Z' },
  ];
  const s = storyOf(noor, { records, specs, messages });
  assert.equal(s.title, 'Noor');
  assert.deepEqual(s.items.map(i => [i.kind, i.text || i.title]), [
    ['chat', 'All paid up.'], ['chat', 'How is noor doing?'], ['link', 'A-2'], ['event', 'Changed'],
    ['note', 'Tagged us https://www.instagram.com/p/abc/'], ['link', 'A-1'], ['event', 'Imported from clients.csv']]);
  assert.deepEqual(s.items[0].who, 'BaseLattice');
  assert.deepEqual(s.items[1].who, 'You');
  assert.deepEqual(s.items[2].open, { app: 'orders', entity: 'order', id: 'o3' }, 'a copy made from it links back');
  assert.equal(s.items[2].field, 'Copied to');
  assert.equal(s.items[5].field, 'Items', 'a link in a table of lines counts');
  assert.equal(s.items[5].list, 'Order');
  assert.ok(!s.items.some(i => i.text === 'Updated from old.csv'), 'an undone import is not in the story');
  // The copy's own story says what it was made from.
  const copy = storyOf(records[4], { records, specs, messages: [] });
  assert.deepEqual(copy.items.map(i => [i.kind, i.field || i.text, i.title]), [['link', 'Made from', 'Noor'], ['event', 'Added', undefined]]);
});

test('a change says what it touched, by field and rows, never the values; a teammate sees only their fields (B41)', () => {
  const entity = { key: 'shipment', name: 'Shipment', title: 'ref', fields: [
    { key: 'ref', label: 'Shipment', type: 'text' }, { key: 'freight', label: 'Freight', type: 'money' }, { key: 'cost', label: 'Cost', type: 'money' },
    { key: 'items', label: 'Watches', type: 'lines', columns: [{ key: 'qty', label: 'Quantity', type: 'number' }] },
    { key: 'total', label: 'Total', type: 'money', formula: 'freight + cost' }] };
  const before = { ref: 'LC-1', freight: 100, cost: 5, items: [{ qty: 1 }], total: 105 };
  const after = { ref: 'LC-1', freight: 250, cost: 9, items: [{ qty: 1 }, { qty: 2 }, { qty: 3 }], total: 259 };
  const what = changeOf(entity, before, after);
  assert.deepEqual(what, { fields: ['freight', 'cost'], rows: [{ key: 'items', added: 2, removed: 0 }] });
  assert.equal(changeOf(entity, before, { ...before }), null, 'nothing changed, nothing kept');
  assert.equal(changeText(entity, what), 'Watches: 2 rows added · Freight and Cost');
  assert.equal(changeText(entity, what, k => k !== 'cost'), 'Watches: 2 rows added · Freight', 'a hidden field is not named');
  const rec = { type: 'made', id: 'r1', app: 'ship', entity: 'shipment', values: after, created_at: '2026-12-01T10:00:00Z', values_at: '2026-12-03T10:00:00Z',
    change_log: [{ at: '2026-12-02T10:00:00Z', by: '', what: { fields: ['freight'], rows: [] } }, { at: '2026-12-03T10:00:00Z', by: 'Rashid Test', what }] };
  const texts = storyOf(rec, { records: [rec], specs: [{ key: 'ship', entities: [entity] }] }).items.filter(i => i.kind === 'event').map(i => i.text);
  assert.deepEqual(texts, ['Changed by Rashid Test · Watches: 2 rows added · Freight and Cost', 'Changed · Freight', 'Added']);
  assert.ok(!texts.join(' ').includes('250'), 'no values in the story');
});

test('a chat from before a record was added is not in its story, even when it names it (B95)', () => {
  const specs = [{ key: 'sales', entities: [{ key: 'invoice', name: 'Invoice', title: 'number', fields: [{ key: 'number', label: 'Number', type: 'text' }] }] }];
  const inv = { type: 'made', id: 'v1', app: 'sales', entity: 'invoice', values: { number: 'TH-INV-2612-0001' }, created_at: '2026-12-23T18:00:00Z' };
  const messages = [
    { role: 'user', content: 'Number invoices TH-INV-2612-0001 and start again each month', created_at: '2026-12-23T17:40:00Z' },
    { role: 'user', content: 'Al Noor paid TH-INV-2612-0001 today', created_at: '2026-12-23T19:00:00Z' },
  ];
  const s = storyOf(inv, { records: [inv], specs, messages });
  assert.deepEqual(s.items.filter(i => i.kind === 'chat').map(i => i.text), ['Al Noor paid TH-INV-2612-0001 today']);
});

test('a record shows its story in the workspace; notes and links are added and removed', async () => {
  const { p, id } = await pilotClient();
  ok(await p('/api/ws/setup', { companyName: 'Story Co', teamSize: '2-5', currency: 'QAR', theme: 'light', accent: 'mono' }));
  await store.wsCreate(id, { type: 'requirement', kind: 'module', title: 'Clients and subscriptions', details: 'x', module: '', status: 'agreed', source: 'interview' });
  ok(await p('/api/ws/made/design', {}));
  for (const k of ['clients', 'subscriptions']) ok(await p(`/api/ws/data/setup/${k}`, { mode: 'fresh' }));
  const faisal = ok(await p('/api/ws/made/r', { app: 'clients', entity: 'client', values: { name: 'Faisal Al Kindi', email: 'faisal@example.test' } })).record;
  const other = ok(await p('/api/ws/made/r', { app: 'clients', entity: 'client', values: { name: 'Mona' } })).record;
  const sub = ok(await p('/api/ws/made/r', { app: 'subscriptions', entity: 'subscription', values: { client: faisal.id, plan: 'Starter', starts: '2027-01-01', ends: '2027-04-01' } })).record;
  await store.addAssistantMessage(id, { role: 'user', content: 'Did faisal al kindi renew?' });
  await store.addAssistantMessage(id, { role: 'assistant', content: 'Yes, his Starter plan runs to April.', sources: [{ type: 'made', id: faisal.id, title: 'Faisal Al Kindi' }] });
  await store.addAssistantMessage(id, { role: 'user', content: 'Mona called' });

  let s = ok(await p(`/api/ws/made/r/${faisal.id}/story`)).story;
  assert.equal(s.title, 'Faisal Al Kindi');
  assert.deepEqual(s.items.filter(i => i.kind === 'link').map(i => [i.open.id, i.open.app, i.field]), [[sub.id, 'subscriptions', 'Client']]);
  assert.deepEqual(s.items.filter(i => i.kind === 'chat').map(i => i.who), ['BaseLattice', 'You'], 'the chats that used or named it, not the others');
  assert.equal(s.items.at(-1).text, 'Added');
  assert.deepEqual(ok(await p(`/api/ws/made/r/${other.id}/story`)).story.items.map(i => i.kind), ['chat', 'event']);

  assert.equal((await p(`/api/ws/made/r/${faisal.id}/note`, { text: '   ' })).status, 400);
  assert.equal((await p(`/api/ws/made/r/${faisal.id}/note`, { text: 'x'.repeat(2001) })).status, 400);
  assert.equal((await p('/api/ws/made/r/nope/note', { text: 'Hello' })).status, 404);
  assert.equal((await p('/api/ws/made/r/nope/story')).status, 404);
  const noted = ok(await p(`/api/ws/made/r/${faisal.id}/note`, { text: 'He posted about us: https://www.instagram.com/p/xyz/' })).record;
  assert.equal(noted.story_notes.length, 1);
  assert.match(noted.story_notes[0].id, /^n-[0-9a-f]{12}$/);
  assert.deepEqual(noted.values, faisal.values, 'a note leaves the fields alone');
  s = ok(await p(`/api/ws/made/r/${faisal.id}/story`)).story;
  assert.equal(s.items.find(i => i.kind === 'note').text, 'He posted about us: https://www.instagram.com/p/xyz/');
  assert.ok(!s.items.some(i => i.text === 'Changed'), 'a note is not a change to the record');
  // The list sends the notes with the record, and saving with the revision from before the note is refused.
  assert.equal(ok(await p('/api/ws/made')).records.find(r => r.id === faisal.id).story_notes.length, 1);
  assert.equal((await p(`/api/ws/made/r/${faisal.id}`, { values: { email: 'f@example.test' }, revision: faisal.revision })).status, 409);
  const saved = ok(await p(`/api/ws/made/r/${faisal.id}`, { values: { email: 'f@example.test' }, revision: noted.revision })).record;
  // Saving again with nothing changed adds nothing to the story.
  ok(await p(`/api/ws/made/r/${faisal.id}`, { values: { email: 'f@example.test' }, revision: saved.revision }));
  s = ok(await p(`/api/ws/made/r/${faisal.id}/story`)).story;
  // B41: the change says what it touched.
  assert.deepEqual(s.items.filter(i => i.kind === 'event' && i.text.startsWith('Changed')).map(i => i.text), ['Changed by the owner · Email: faisal@example.test → f@example.test'], 'a saved change is in the story, a save with nothing changed is not');
  assert.equal(s.items.find(i => i.kind === 'note').id, noted.story_notes[0].id, 'saving keeps the notes');

  const gone = ok(await p(`/api/ws/made/r/${faisal.id}/note/${noted.story_notes[0].id}/delete`, {})).record;
  assert.deepEqual(gone.story_notes, []);
  assert.equal((await p(`/api/ws/made/r/${faisal.id}/note/${noted.story_notes[0].id}/delete`, {})).status, 404);
  assert.ok(!ok(await p(`/api/ws/made/r/${faisal.id}/story`)).story.items.some(i => i.kind === 'note'));
  assert.equal(NOTE_MAX, 100);
});
