/* Retrieval and the actual tool_use/tool_result protocol, without provider calls. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
Object.assign(process.env, { AWS_LAMBDA_FUNCTION_NAME: 'rodo-tools-test', AI_MODE: 'mock', TABLE_NAME: '', WORKER_FUNCTION: '', MAIL_FROM: '', ADMIN_PASSWORD: 'rodo-tools-test-admin', SESSION_SECRET: 't'.repeat(40) });
const { createRodoTools, RodoToolError } = await import('../server/rodo-tools.js');
const { runToolConversation, assistantCall } = await import('../server/ai.js');
const { replySources } = await import('../server/assistant.js');
const old = { type: 'task', id: 'old-blocked', title: 'Confirm the old handover', status: 'stuck', due: '2026-01-01', project: 'project-a', assigneeId: 'member-a', assignee: 'Site lead', notes: 'Waiting for the customer approval.', updated_at: '2026-01-01T10:00:00Z', revision: 4 };
const data = [old, ...Array.from({ length: 120 }, (_, i) => ({ type: 'task', id: `task-${i}`, title: `New task ${i}`, status: i < 90 ? 'done' : 'doing', due: '2026-12-20', updated_at: '2026-12-09T10:00:00Z' })), { type: 'member', id: 'member-a', name: 'Site lead', role: 'Project lead' }, { type: 'project', id: 'project-a', name: 'Palm Office', status: 'active' }];
const tools = extra => createRodoTools({ pilot: { id: 'business-a', businessName: 'Maple Studio' }, profile: { currency: 'AED' }, records: data, today: '2026-12-10', ...extra });

test('retrieval finds old tasks outside recent snapshots and counts every stored status exactly', async () => {
  const t = tools();
  const result = await t.execute('search_workspace_records', { type: 'task', status: 'blocked' });
  assert.equal(result.total, 1);
  assert.equal(result.records[0].id, 'old-blocked');
  const summary = await t.execute('get_workspace_summary', {});
  assert.deepEqual(summary.counts.task, { total: 121, statuses: { stuck: 1, done: 90, doing: 30 }, open: 31, overdue: 1 });
  assert.ok(t.sources().some(s => s.id === 'old-blocked' && s.href === '#tasks'));
});

test('mixed record advice retains inspectable original-note and fact citations', async () => {
  const t = tools({ records: [...data, { type: 'fact', id: 'source-fact', text: 'Owner says customer approval is pending', kind: 'statement', state: 'owner_reported' }], memory: [{ id: 'source-note', kind: 'note', text: 'Original update about customer approval', capturedAt: '2026-12-10T09:00:00Z' }] });
  await t.execute('get_workspace_record', { type: 'task', id: old.id });
  await t.execute('get_business_facts', { query: 'approval' });
  await t.execute('search_business_memory', { query: 'Original update' });
  const sources = replySources(t.sources());
  assert.ok(sources.some(source => source.type === 'task' && source.id === old.id));
  assert.ok(sources.some(source => source.type === 'summary' && source.id === 'facts' && source.href === '#facts'));
  assert.ok(sources.some(source => source.type === 'memory' && source.id === 'source-note' && source.href === '#memory?event=source-note'));
  assert.ok(replySources([...t.sources(), ...Array.from({ length: 30 }, (_, i) => ({ type: 'memory', id: 'note-'+i }))]).length <= 20);
});

test('record queries combine person, project, open status and inclusive date filters', async () => {
  const t = tools();
  const found = await t.execute('search_workspace_records', { type: 'task', owner: 'Project lead', project: 'Palm', due_after: '2026-01-01', due_before: '2026-01-01', open_only: true, overdue: true });
  assert.equal(found.total, 1);
  assert.equal(found.records[0].id, old.id);
  assert.equal((await t.execute('search_workspace_records', { query: 'old handover' })).total, 1);
  assert.equal((await t.execute('search_workspace_records', { type: 'task', status: 'in_progress' })).total, 30);
});

test('updates can require a full current record read rather than a shortened search result', async () => {
  const t = tools();
  await t.execute('search_workspace_records', { type: 'task', query: 'old handover' });
  assert.equal(t.hasRead('task', old.id), true); assert.equal(t.hasReadFull('task', old.id), false);
  await t.execute('get_workspace_record', { type: 'task', id: old.id });
  assert.equal(t.hasReadFull('task', old.id), true);
  await t.execute('get_workspace_record', { type: 'task', id: 'missing' });
  assert.equal(t.hasReadFull('task', 'missing'), false);
  assert.equal(t.hasReadFull('summary', 'task'), false);
});

test('pages preserve exact totals and communicate when more matches remain', async () => {
  const t = tools();
  const one = await t.execute('search_workspace_records', { type: 'task', status: 'doing', limit: 20 });
  assert.equal(one.total, 30); assert.equal(one.records.length, 20); assert.equal(one.nextOffset, 20);
  const two = await t.execute('search_workspace_records', { type: 'task', status: 'doing', limit: 20, offset: one.nextOffset });
  assert.equal(two.total, 30); assert.equal(two.records.length, 10); assert.equal(two.nextOffset, null);
  assert.equal(new Set([...one.records, ...two.records].map(r => r.id)).size, 30);
});

test('lookups reject arbitrary tenant identifiers, invalid dates, unknown keys and unsafe filters', async () => {
  const t = tools();
  for (const v of [{ type: 'task', tenantId: 'other' }, { type: '__proto__' }, { type: 'task', status: 'invented' }, { due_before: '2026-02-30' }, { overdue: 'true' }, { limit: 100 }, { offset: -1 }, { query: '' }, { due_after: '2026-12-20', due_before: '2026-12-10' }]) await assert.rejects(t.execute('search_workspace_records', v), RodoToolError);
  await assert.rejects(t.execute('run_sql', {}), RodoToolError);
  await assert.rejects(t.execute('get_workspace_record', { type: 'task' }), RodoToolError);
});

test('the supplied business boundary cannot be changed and internal fields are not exposed', async () => {
  const t = tools({ records: [...data, { type: 'task', id: 'foreign', title: 'Other owner secret', tenantId: 'business-b' }, { type: 'task', id: 'foreign-pk', title: 'Other partition', pk: 'S#business-b' }, { type: 'task', id: 'mine', title: 'My task', pk: 'S#business-a', sk: 'W#task#mine', internalSecret: 'not-a-field', revision: 2 }] });
  assert.deepEqual(await t.execute('get_workspace_record', { type: 'task', id: 'foreign' }), { record: null, found: false, message: 'No matching record exists in this business.' });
  assert.equal((await t.execute('get_workspace_record', { type: 'task', id: 'foreign-pk' })).found, false);
  const mine = (await t.execute('get_workspace_record', { type: 'task', id: 'mine' })).record;
  assert.equal(mine.revision, 2); assert.ok(!('pk' in mine)); assert.ok(!('internalSecret' in mine));
  assert.equal((await t.execute('search_workspace_records', { query: 'Other' })).total, 0);
});

test('history preserves proposed, saved and skipped states; plan retrieval includes strategy and responsibilities', async () => {
  const t = tools({ framework: { business_name: 'Maple Studio', one_line: 'Fast office fit-outs.', how_it_makes_money: 'Agreed project prices.', strategy: { name: 'Fast delivery' }, roles: [{ role: 'Site lead', responsibilities: 'Approve site readiness.' }], measures: [{ name: 'Changes agreed', how_to_measure: 'Compare approval times.', starting_point: 'Record first week.' }] }, history: ['new', 'done', 'dismissed'].map((state, i) => ({ key: `message-${i}`, role: 'assistant', content: 'Suggested handover task', created_at: `2026-12-0${i + 1}`, actions: [{ op: 'add', type: 'task', summary: 'Handover', fields: { title: 'Handover' }, state, revision: i }] })) });
  const history = await t.execute('search_business_history', { query: 'handover' });
  assert.deepEqual(history.messages.map(m => m.actions[0].state), ['dismissed', 'done', 'new']);
  assert.equal(history.messages[0].actions[0].revision, 2);
  const plan = (await t.execute('get_business_plan', { section: 'all' })).data;
  assert.equal(plan.overview.story, 'Fast office fit-outs.'); assert.equal(plan.strategy.name, 'Fast delivery');
  assert.equal(plan.roles[0].responsibilities, 'Approve site readiness.'); assert.match(plan.measures.definitions[0].how_to_measure, /approval/);
});

test('financial summaries state their unreconciled basis and do not invent bank balances', async () => {
  const t = tools({ records: [{ type: 'invoice', id: 'i1', customer: 'C', amount: 100, status: 'sent' }, { type: 'invoice', id: 'i2', customer: 'C', amount: 999, status: 'draft' }, { type: 'receipt', id: 'r1', customer: 'C', amount: 40 }, { type: 'bill', id: 'b1', supplier: 'S', amount: 70.2, status: 'unpaid' }] });
  const s = await t.execute('get_workspace_summary', {});
  assert.equal(s.recordedUnpaidInvoiceValue, 100); assert.equal(s.recordedUnpaidBillValue, 70.2);
  assert.match(s.financialBasis, /not bank balances/); assert.ok(!('bankBalance' in s));
});

test('attention retrieval keeps busy workspaces bounded and leaves record updates unverified', async () => {
  const t = tools({ attention: { counts: { total: 130 }, alerts: Array.from({ length: 100 }, (_, i) => ({ id: `alert-${i}`, level: 'bad', title: `Review ${i}`, detail: 'Long detail '.repeat(200), next_step: 'Long step '.repeat(200), state: i < 20 ? 'dismissed' : 'open', proposal: { fields_json: 'x'.repeat(2000) }, evidence: 'x'.repeat(2000), sources: Array.from({ length: 8 }, () => ({ type: 'task', id: old.id, label: 'x'.repeat(200) })) })) } });
  const a = await t.execute('get_business_attention', {});
  assert.equal(a.total, 130); assert.equal(a.shown, 10); assert.equal(a.omitted, 120);
  assert.equal(a.alerts[0].state, 'open'); assert.ok(JSON.stringify(a).length < 24000);
  assert.ok(a.alerts.every(alert => !('proposal' in alert) && !('evidence' in alert)));
  assert.equal(t.hasRead('task', old.id), false, 'an alert reference does not replace reading a record');
});

const use = (name, input = {}, id = 'tool-1') => ({ role: 'assistant', stop_reason: 'tool_use', content: [{ type: 'text', text: 'I’ll check the recorded tasks.' }, { type: 'tool_use', id, name, input }] });
const answer = (message = 'The recorded task is blocked.', actions = []) => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify({ message, actions }) }] });

test('the provider loop executes read tools and sends correctly paired tool_result blocks', async () => {
  const t = tools(); let n = 0;
  const out = await runToolConversation({ tools: t.definitions, executeTool: t.execute, messages: [{ role: 'user', content: 'Check my old handover task.' }], request: async ({ messages, toolChoice }) => {
    n++;
    if (n === 1) { assert.equal(toolChoice.type, 'auto'); return use('search_workspace_records', { type: 'task', query: 'old handover' }); }
    assert.equal(toolChoice.type, 'auto'); assert.equal(messages.at(-2).content[1].type, 'tool_use');
    const result = messages.at(-1).content[0]; assert.equal(result.type, 'tool_result'); assert.equal(result.tool_use_id, 'tool-1');
    assert.equal(JSON.parse(result.content).records[0].id, old.id);
    return answer();
  } });
  assert.equal(n, 2); assert.equal(out.message, 'The recorded task is blocked.');
});

test('a failed or unknown tool cannot produce a record-changing suggestion', async () => {
  const t = tools(); let n = 0;
  const out = await runToolConversation({ tools: t.definitions, executeTool: t.execute, messages: [], request: async ({ messages }) => {
    if (!n++) return use('delete_everything', {});
    assert.equal(messages.at(-1).content[0].is_error, true);
    return answer('I made the change.', [{ op: 'update', type: 'task', id: old.id }]);
  } });
  assert.deepEqual(out.actions, []); assert.match(out.message, /couldn’t verify/);
});

test('a failed lookup keeps an answer without suggestions, and says so', async () => {
  const t = tools(); let n = 0;
  const out = await runToolConversation({ tools: t.definitions, executeTool: t.execute, messages: [], request: async () => {
    if (!n++) return use('not_a_lookup', {});
    return answer('Cooking days are in the Cooking module.');
  } });
  // B67: it says what could not be read, not a vague "couldn't check everything".
  assert.match(out.message, /^Cooking days are in the Cooking module\./); assert.match(out.message, /I couldn’t read all of part of your workspace, so this may leave something out\./);
  assert.doesNotMatch(out.message, /couldn’t check everything/);
  assert.deepEqual(out.actions, []);
});

test('a lookup too long to read says which and why, and BaseLattice is told to read it in smaller pages (B67)', async () => {
  const t = tools(); let n = 0, told = '';
  const big = async (name, input) => (name === 'get_sales_summary' ? { rows: 'x'.repeat(30000) } : t.execute(name, input));
  const out = await runToolConversation({ tools: t.definitions, executeTool: big, messages: [], request: async ({ messages }) => {
    if (!n++) return use('get_sales_summary', {});
    told = messages.at(-1).content[0].content;
    return answer('Sales are steady.');
  } });
  assert.match(told, /too long to read in one go: ask again with a smaller limit/);
  assert.match(out.message, /I couldn’t read all of your sales figures: it was too long to read in one go, so this may leave something out\./);
});

test('a lookup that fails tells BaseLattice why, and a successful retry lets the answer through', async () => {
  const t = tools(); let n = 0;
  const out = await runToolConversation({ tools: t.definitions, executeTool: t.execute, messages: [], request: async ({ messages }) => {
    if (!n++) return use('search_workspace_records', { type: 'task', limit: 99 });
    if (n === 2) { assert.match(messages.at(-1).content[0].content, /^Use a limit from 1 to 20/); return use('search_workspace_records', { type: 'task' }, 'tool-2'); }
    return answer('Add a task to buy rice.', [{ op: 'add', type: 'task' }]);
  } });
  assert.equal(out.message, 'Add a task to buy rice.'); assert.equal(out.actions.length, 1);
});

test('a failed lookup also suppresses proactive alerts in the final watch output', async () => {
  const t = tools(); let n = 0;
  const out = await runToolConversation({ tools: t.definitions, executeTool: t.execute, messages: [], request: async () => {
    if (!n++) return use('get_workspace_record', { type: 'task', id: old.id });
    if (n === 2) return use('not_a_lookup', {}, 'tool-2');
    return { stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify({ message: 'Review needed.', actions: [], alerts: [{ title: 'Unverified cross-record claim', refs: [{ type: 'task', id: old.id }] }] }) }] };
  } });
  assert.ok(t.hasRead('task', old.id)); assert.deepEqual(out.actions, []); assert.deepEqual(out.alerts, []);
});

test('tool round and payload limits stop loops without returning actions', async () => {
  const t = tools(); let n = 0;
  await assert.rejects(runToolConversation({ tools: t.definitions, executeTool: t.execute, messages: [], maxToolRounds: 2, request: async () => use('get_workspace_summary', {}, `tool-${++n}`) }), /lookup limit/);
  assert.equal(n, 3);
  await assert.rejects(runToolConversation({ tools: t.definitions, executeTool: t.execute, messages: [], request: async () => answer('Done', [{ op: 'add' }]) }), /did not finish a verified lookup/);
  let round = 0;
  const tooLarge = await runToolConversation({ tools: t.definitions, executeTool: async () => ({ secret: 'x'.repeat(30000) }), messages: [], request: async () => !round++ ? use('get_workspace_summary') : answer('Saved', [{ op: 'add' }]) });
  assert.equal(tooLarge.actions.length, 0);
});

test('the final bounded request uses verified evidence and disables additional lookups', async () => {
  const t = tools(); let calls = 0, reads = 0;
  const out = await runToolConversation({ tools: t.definitions, executeTool: async (name, value) => { reads++; return t.execute(name, value); }, messages: [], maxToolRounds: 1, request: async ({ messages, toolChoice }) => {
    if (++calls === 1) {
      assert.equal(toolChoice.type, 'auto');
      return use('get_workspace_record', { type: 'task', id: old.id });
    }
    assert.equal(toolChoice.type, 'none', 'a repeated lookup cannot consume another tool round');
    assert.equal(JSON.parse(messages.at(-1).content[0].content).record.id, old.id);
    return answer('The saved task is blocked.');
  } });
  assert.equal(calls, 2); assert.equal(reads, 1);
  assert.equal(out.message, 'The saved task is blocked.');
  assert.ok(t.hasReadFull('task', old.id));
});

test('mock assistant exercises read tools without a provider request', async () => {
  const t = tools(); let read = false;
  const out = await assistantCall({ pilotId: 'business-a', system: 'Read-only test', schema: {}, messages: [], tools: t.definitions, executeTool: async (name, value) => { read = true; return t.execute(name, value); }, mock: async ({ executeTool }) => { const r = await executeTool('search_workspace_records', { type: 'task', status: 'stuck' }); return { message: `${r.total} blocked task`, actions: [] }; } });
  assert.ok(read); assert.equal(out.message, '1 blocked task');
});

test('server-selected preflight grounds auto tool choice without forcing an unsupported provider mode', async () => {
  const t = tools(); let reads = 0, calls = 0;
  const out = await runToolConversation({ tools: t.definitions, executeTool: async (name, value) => { reads++; return t.execute(name, value); }, initialLookup: { name: 'get_workspace_summary', input: {} }, messages: [{ role: 'user', content: 'Summarise my recorded tasks.' }], request: async ({ messages, toolChoice }) => {
    calls++;
    assert.equal(toolChoice.type, 'auto');
    const use = messages.at(-2).content[0], result = messages.at(-1).content[0];
    assert.equal(use.type, 'tool_use'); assert.equal(use.name, 'get_workspace_summary');
    assert.equal(result.type, 'tool_result'); assert.equal(result.tool_use_id, use.id);
    assert.equal(JSON.parse(result.content).counts.task.total, 121);
    return answer('Your saved records contain 121 tasks.');
  } });
  assert.equal(reads, 1); assert.equal(calls, 1); assert.equal(out.actions.length, 0);
  assert.equal(t.hasReadFull('task', old.id), false, 'summary grounding never authorises an exact-record update');
});

test('preflight failure cannot reach the provider or accept a caller-supplied evidence assertion', async () => {
  const t = tools(); let calls = 0;
  const args = { tools: t.definitions, messages: [], request: async () => { calls++; return answer('Done', [{ op: 'add' }]); }, initialLookup: { name: 'get_workspace_summary', input: {} } };
  await assert.rejects(runToolConversation({ ...args, executeTool: async () => { throw new Error('Synthetic unavailable store'); } }), /could not verify the initial business context/);
  await assert.rejects(runToolConversation({ ...args, executeTool: t.execute, initialLookup: { name: 'get_workspace_summary', input: { tenantId: 'other' } } }), /initial lookup is not valid/);
  await assert.rejects(runToolConversation({ ...args, executeTool: async () => ({ text: 'x'.repeat(25000) }) }), /initial lookup exceeds/);
  assert.equal(calls, 0);
});

test('sales summary ranks products, customers, brands and months from invoice lines, less returns', async () => {
  const product = (id, brand, cost, stock) => ({ type: 'product', id, name: id, brand, category: 'Toys', cost, stock, status: 'active' });
  const invoice = (id, customer, issued, lines, extra = {}) => ({ type: 'invoice', id, customer, issued, status: 'sent', currency: 'QAR', lines, amount: lines.reduce((a, l) => a + l.qty * l.price, 0), ...extra });
  const records = [
    product('scooter', 'Xootz', 600, 3), product('car', 'BlastOff', 40, 20), product('kite', 'Sky', 12, 40),
    invoice('a', 'Kids Corner', '2026-12-03', [{ product_id: 'scooter', name: 'scooter', qty: 2, price: 800, cost: 600 }, { product_id: 'car', name: 'car', qty: 5, price: 80, cost: 40 }]),
    invoice('b', 'Toy Town', '2026-12-08', [{ product_id: 'car', name: 'car', qty: 10, price: 80, cost: 40 }]),
    invoice('c', 'Toy Town', '2026-11-05', [{ product_id: 'car', name: 'car', qty: 4, price: 80, cost: 40 }]),
    invoice('d', 'Toy Town', '2026-12-09', [{ product_id: 'car', name: 'car', qty: 99, price: 80, cost: 40 }], { status: 'draft' }),
    invoice('e', 'Other', '2026-12-09', [{ product_id: 'car', name: 'car', qty: 1, price: 80 }], { currency: 'AED' }),
    { type: 'credit_note', id: 'r', customer: 'Toy Town', date: '2026-12-10', currency: 'QAR', lines: [{ product_id: 'car', name: 'car', qty: 1, price: 80, cost: 40, restocked: true }] },
    { type: 'consignment', id: 'n', customer: 'Play Planet', status: 'open', date: '2026-11-01', lines: [{ product_id: 'car', name: 'car', qty: 20, sold: 5, returned: 0, price: 80 }] },
  ];
  const t = createRodoTools({ pilot: { id: 'm' }, profile: { currency: 'QAR' }, records, today: '2026-12-12' });
  const s = await t.execute('get_sales_summary', {});
  assert.equal(s.period.from, '2026-12-01'); assert.equal(s.period.to, '2026-12-12');
  assert.equal(s.sales, 1600 + 400 + 800 - 80, 'drafts and other currencies left out, the return taken off');
  assert.equal(s.units, 16); assert.equal(s.invoices, 2); assert.equal(s.excluded_other_currency_records, 1);
  assert.equal(s.previous.from, '2026-11-19'); assert.equal(s.previous.sales, 0);
  assert.deepEqual(s.groups.map(g => [g.name, g.sales, g.units]), [['scooter', 1600, 2], ['car', 1120, 14]]);
  assert.equal(s.gross_margin, 2720 - (1200 + 560)); assert.equal(s.margin_pct, Math.round((960 / 2720) * 1000) / 10);
  assert.deepEqual(s.slow_movers.map(p => p.name), ['kite']);
  assert.deepEqual(s.consignment_sell_through, [{ shop: 'Play Planet', sent: 20, sold: 5, returned: 0, at_shop: 15, sell_through_pct: 25 }]);
  assert.deepEqual((await t.execute('get_sales_summary', { group_by: 'customer' })).groups.map(g => g.name), ['Kids Corner', 'Toy Town']);
  assert.deepEqual((await t.execute('get_sales_summary', { group_by: 'brand', sort: 'units' })).groups.map(g => g.name), ['BlastOff', 'Xootz']);
  const months = await t.execute('get_sales_summary', { period: 'last_90_days', group_by: 'month' });
  assert.deepEqual(months.groups.map(g => [g.name, g.sales]), [['2026-11', 320], ['2026-12', 2720]]);
  const one = await t.execute('get_sales_summary', { period: 'this_quarter', customer: 'toy town', product: 'car' });
  assert.equal(one.sales, 320 + 800 - 80);
  assert.equal(t.insight().sales, one.sales, 'the last lookup is kept for the chart card');
  assert.ok(t.sources().some(s => s.id === 'sales' && s.href === '#reports'));
  await assert.rejects(t.execute('get_sales_summary', { period: 'custom', from: '2026-12-10', to: '2026-12-01' }), RodoToolError);
  await assert.rejects(t.execute('get_sales_summary', { from: '2026-12-01' }), RodoToolError);
  await assert.rejects(t.execute('get_sales_summary', { group_by: 'colour' }), RodoToolError);
  const { salesCard } = await import('../server/assistant.js');
  const card = salesCard(s);
  assert.equal(card.kind, 'sales'); assert.equal(card.sales, s.sales); assert.equal(card.groups.length, 2);
  assert.equal(salesCard(null), null);
});

test('profit and loss matches the app report: net sales, cost of goods, expenses with AED bills converted', async () => {
  const invoice = (id, issued, lines, extra = {}) => ({ type: 'invoice', id, customer: 'Toy Town', issued, status: 'sent', currency: 'QAR', lines, amount: lines.reduce((a, l) => a + l.qty * l.price, 0), ...extra });
  const records = [
    invoice('a', '2026-12-03', [{ product_id: 'car', name: 'car', qty: 10, price: 100, cost: 60 }, { product_id: 'kite', name: 'kite', qty: 2, price: 50 }]),
    invoice('b', '2026-11-10', [{ product_id: 'car', name: 'car', qty: 5, price: 100, cost: 60 }]),
    invoice('d', '2026-12-04', [{ product_id: 'car', name: 'car', qty: 50, price: 100, cost: 60 }], { status: 'draft' }),
    { type: 'credit_note', id: 'r', customer: 'Toy Town', date: '2026-12-05', currency: 'QAR', amount: 100, lines: [{ product_id: 'car', name: 'car', qty: 1, price: 100, cost: 60, restocked: true }] },
    { type: 'entry', id: 'e1', kind: 'cost', category: 'Rent', amount: 300, date: '2026-12-01' },
    { type: 'entry', id: 'e2', kind: 'income', category: 'Rebate', amount: 50, date: '2026-12-02' },
    { type: 'entry', id: 'e3', kind: 'cost', category: 'Rent', amount: 300, date: '2026-11-01' },
    { type: 'bill', id: 'b1', supplier: 'Dubai Freight', category: 'Shipping', amount: 100, currency: 'AED', fx_rate: 0.99, date: '2026-12-06' },
    { type: 'bill', id: 'b2', supplier: 'Dubai Toys', category: 'Stock', amount: 5000, currency: 'AED', date: '2026-12-06' },
  ];
  const t = createRodoTools({ pilot: { id: 'm' }, profile: { currency: 'QAR', purchaseCurrency: 'AED' }, records, today: '2026-12-12' });
  const p = await t.execute('get_profit_and_loss', {});
  assert.equal(p.sales_before_returns, 1100); assert.equal(p.returns, 100); assert.equal(p.net_sales, 1000);
  assert.equal(p.cost_of_goods, 600 - 60, 'restocked return puts its cost back');
  assert.equal(p.gross_profit, 460); assert.equal(p.other_income, 50);
  assert.deepEqual(p.expenses_by_category, [{ name: 'Rent', amount: 300 }, { name: 'Shipping', amount: 99 }], 'stock bills are not expenses; AED bill at its own rate');
  assert.equal(p.net_profit, 460 + 50 - 399);
  assert.equal(p.units_without_cost, 2); assert.match(p.warnings[0], /2 units/);
  assert.equal(t.card(), 'pnl');
  const year = await t.execute('get_profit_and_loss', { period: 'custom', from: '2026-10-01', to: '2026-12-12' });
  assert.deepEqual(year.by_month.map(m => [m.month, m.net_profit]), [['2026-10', 0], ['2026-11', -100], ['2026-12', 111]]);
  await assert.rejects(t.execute('get_profit_and_loss', { from: '2026-01-01' }), /only with period custom/);
  await t.execute('get_profit_and_loss', { period: 'this_month' });
  assert.equal(t.pnl().period.from, '2026-10-01', 'the card keeps the widest period looked up');
});

test('a failed lookup keeps only what the caller says rests on no record, and says what could not be read (B114)', async () => {
  const t = tools();
  const run = keepIfUnread => { let n = 0; return runToolConversation({ tools: t.definitions, executeTool: t.execute, messages: [], keepIfUnread, request: async () => {
    if (!n++) return use('not_a_lookup', {});
    return answer('I’ll add a Condition choice. Tap Add.', [{ op: 'add', type: 'requirement' }, { op: 'add', type: 'task' }]);
  } }); };
  const kept = await run(a => a.type === 'requirement');
  assert.deepEqual(kept.actions.map(a => a.type), ['requirement'], 'the module card stays; the task that may rest on what was not read goes');
  assert.match(kept.message, /^I’ll add a Condition choice\. Tap Add\.\n\n/);
  const strict = await run(null);
  assert.deepEqual(strict.actions, []);
  assert.match(strict.message, /^I couldn’t verify all the records needed for that/);
  const thrown = await run(() => { throw new Error('x'); });
  assert.deepEqual(thrown.actions, [], 'a predicate that fails keeps nothing');
});
