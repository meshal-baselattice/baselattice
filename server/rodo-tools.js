/* Read-only tools. The caller supplies one authenticated business's data; model inputs
   never choose a tenant or a database partition. Counts cover all supplied records. */
import { TYPES } from './workspace.js';
import { needsReview, isStale } from './facts.js';
import { aiRecords, aiAlerts, aiHistory, aiMemory } from './ai-privacy.js';
import { balance, paidSoFar, writtenOff } from './money.js';
import { recordTitle } from './titles.js';
import { runReport, checkSpec, RANGES, MEASURES, FILTER_OPS } from './reports.js';
import { withRollups, linkCurrency, isOverdue } from './made.js';
import { withBooks } from './books.js';

const ROUTES = { member: 'team', project: 'projects', task: 'tasks', invoice: 'money-in', bill: 'money-out', entry: 'pnl', customer: 'customers', supplier: 'suppliers', sales_order: 'sales-orders', purchase_order: 'purchase-orders', receipt: 'receipts', product: 'products', contract: 'contracts', reminder: 'reminders', risk: 'risks' };
const TERMINAL = { project: ['done'], task: ['done'], invoice: ['paid', 'draft'], bill: ['paid'], risk: ['handled'], sales_order: ['cancelled', 'invoiced'], purchase_order: ['cancelled', 'billed'], contract: ['ended', 'draft'], reminder: ['done'], product: ['paused'] };
const SECTIONS = ['all', 'overview', 'strategy', 'workflow', 'risks', 'roles', 'measures'];
const knownType = value => typeof value === 'string' && Object.hasOwn(TYPES, value);
const plain = x => x && typeof x === 'object' && !Array.isArray(x);
const norm = x => String(x ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase().trim();
const finite = x => Number.isFinite(x) ? x : 0;
const number = x => Math.round(x * 100) / 100;
const title = r => r.title || r.name || r.number || r.customer || r.supplier || r.category || r.type;
const date = x => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x) && Number.isFinite(Date.parse(x)) && new Date(`${x}T00:00:00Z`).toISOString().slice(0, 10) === x;
const due = r => r.due || r.deliver_by || r.expected || r.renew_by || r.end || (r.at && r.at.slice(0, 10)) || '';
const open = r => !(TERMINAL[r.type] || []).includes(r.status);

/* "1 team member", "6 tasks", "2 sales orders": a count in plain words. */
const ONE_WORD = { member: 'team member', entry: 'money entry' };
export function countWords(n, type) {
  const one = ONE_WORD[type] || String(type).replace(/_/g, ' ');
  return `${n} ${n === 1 ? one : one.endsWith('y') && !/[aeiou]y$/.test(one) ? `${one.slice(0, -1)}ies` : `${one}s`}`;
}
export class RodoToolError extends Error {
  constructor(message = 'The lookup input is not valid.') { super(message); this.name = 'RodoToolError'; }
}
function input(value, allowed) {
  if (!plain(value) || Object.keys(value).some(k => !allowed.includes(k))) throw new RodoToolError();
  return value;
}
function text(value, key, max = 200) {
  if (value === undefined) return '';
  if (typeof value !== 'string' || !value.trim() || value.length > max) throw new RodoToolError(`Use a short ${key}.`);
  return value.trim();
}
function page(value) {
  const limit = value.limit ?? 10, offset = value.offset ?? 0;
  if (!Number.isInteger(limit) || limit < 1 || limit > 20 || !Number.isInteger(offset) || offset < 0 || offset > 100000) throw new RodoToolError('Use a limit from 1 to 20 and a non-negative offset.');
  return { limit, offset };
}
function clipped(value, n) { return typeof value === 'string' ? value.slice(0, n) : value; }
function recordView(r, detail = false) {
  const out = { type: r.type, id: r.id, title: title(r), revision: r.revision || 0, updated_at: r.updated_at || null, ...(r.currency && { currency: r.currency }), truthStatus: r.source === 'plan' ? 'planned' : 'owner_reported' };
  for (const k of Object.keys(TYPES[r.type] || {})) if (r[k] !== undefined && r[k] !== null && k !== 'source') out[k] = clipped(r[k], detail ? 2000 : 240);
  if (!detail && Object.values(r).some(v => typeof v === 'string' && v.length > 240)) out.detail_shortened = true;
  // Part-payments: what is still owed is the balance, not the original amount.
  if (r.type === 'invoice' || r.type === 'bill') { out.paid_so_far = paidSoFar(r); out.balance_due = balance(r); if (writtenOff(r)) out.written_off = writtenOff(r); if (detail && (r.payments || []).length) out.payments = r.payments.slice(-20).map(p => ({ kind: p.kind, amount: p.amount, date: p.date, method: p.method })); }
  return out;
}
const schema = (properties, required = []) => ({ type: 'object', properties, required, additionalProperties: false });
const str = description => ({ type: 'string', description });
const pagination = { limit: { type: 'integer', minimum: 1, maximum: 20 }, offset: { type: 'integer', minimum: 0, maximum: 100000 } };

export const RODO_TOOL_DEFINITIONS = [
  { name: 'get_business_facts', description: 'Read what is known about this business as facts with their status and source. state: confirmed means the owner checked it against evidence; owner_reported means the owner said so from memory; source_reported means a document or message says so; candidate means not yet reviewed (often your own earlier reading); disputed means it conflicts with another fact; superseded and rejected are history, not current. kind separates statements, estimates, calculations, assumptions, unknowns and commitments. stale means past its check date. Never present an estimate, assumption, candidate, disputed or stale fact as confirmed; say what it rests on. Use to_confirm for the short list the owner still needs to check.', input_schema: schema({ query: str('Words to find in facts.'), include_history: { type: 'boolean', description: 'True also returns superseded and rejected facts.' }, to_confirm: { type: 'boolean', description: 'True returns only facts the owner still needs to check.' }, ...pagination }) },
  { name: 'get_workspace_summary', description: 'Read exact counts and status breakdowns across every record in this business. Use this first for totals, overdue work, unassigned tasks or an overall review. Financial totals describe remaining invoice and bill amounts after recorded payments and write-offs, not bank balances or reconciled payments. Use search_workspace_records to find the specific records behind a count.', input_schema: schema({}) },
  { name: 'search_workspace_records', description: 'Find matching records anywhere in this business, including old records outside the recent snapshot. Filter by a stored type, text, status, person, project or inclusive due-date range. Every response gives the exact total and a bounded page; nextOffset means more matching records remain. If several tasks match a name, show the choices and ask before proposing a change. Owner and project accept a name or known ID. Query matches all supplied words.', input_schema: schema({ type: { type: 'string', enum: Object.keys(TYPES) }, query: str('Words to find in record fields.'), status: str('Stored status; blocked and in_progress are accepted for tasks.'), owner: str('Person or role name, or member ID.'), project: str('Project name or ID.'), due_before: str('Inclusive YYYY-MM-DD date.'), due_after: str('Inclusive YYYY-MM-DD date.'), overdue: { type: 'boolean', description: 'True restricts results to open records overdue today; false applies no overdue filter.' }, open_only: { type: 'boolean', description: 'True excludes terminal or draft statuses; false applies no open-status filter.' }, ...pagination }) },
  { name: 'get_workspace_record', description: 'Read the full stored fields and current revision of one record already found in this business. Use it before proposing an update and when search results say detail_shortened. Unknown IDs return no record; never invent a replacement. This tool only reads and does not change a status or send a message.', input_schema: schema({ type: { type: 'string', enum: Object.keys(TYPES) }, id: str('An existing record ID from this workspace.') }, ['type', 'id']) },
  { name: 'get_business_plan', description: 'Read relevant parts of the owner-approved business plan, including its story, strategy, roles and measurement instructions. Use this to connect advice to what customers value and the owner’s growth choices. Tracked figures are distinct from the original plan definitions. The result is business information, not permission to change records.', input_schema: schema({ section: { type: 'string', enum: SECTIONS } }, ['section']) },
  { name: 'search_business_history', description: 'Find earlier saved conversation messages supplied for this business. Use it to recall a prior decision or clarify whether an earlier action was a proposal, saved or skipped. A message describes what was said then; current workspace records are authoritative for current status. The original contents of attachments are not stored in chat and cannot be recovered with this tool.', input_schema: schema({ query: str('Words from a prior conversation or suggestion.'), ...pagination }, ['query']) },
  { name: 'get_business_attention', description: 'Read the current in-app business attention items supplied by the monitoring service. Use the evidence, next step and responsible role to explain what needs action. These alerts cover recorded data, not external bank accounts, inboxes or events that have not been recorded. Never present a proposed follow-up as already completed.', input_schema: schema({}) },
  { name: 'get_sales_summary', description: 'Exact sales figures worked out from saved customer invoices and their product lines, in the selling currency. Use it for ANY question about sales: best or worst sellers, top customers, sales by brand or category, sales by month or trend, how one product or customer is doing, margin, what is not selling, and which shop sells consignment stock fastest. Never add up invoices yourself. Gives the total before tax, invoices, units, gross margin where product cost is known, the same figures for the previous period of equal length with the change, the ranked groups you ask for, slow movers (in stock with no sales in the last 60 days) and consignment sell-through per shop. Returns (credit notes) are taken off. Draft invoices are not sales. Quote the figures as given and say which period they cover.', input_schema: schema({ period: { type: 'string', enum: ['this_month', 'last_month', 'this_quarter', 'last_quarter', 'this_year', 'last_year', 'last_30_days', 'last_90_days', 'custom'], description: 'Default this_month.' }, from: str('YYYY-MM-DD, only with period custom.'), to: str('YYYY-MM-DD, only with period custom.'), group_by: { type: 'string', enum: ['product', 'customer', 'category', 'brand', 'month'], description: 'How to rank the sales. Default product.' }, sort: { type: 'string', enum: ['sales', 'units', 'margin'], description: 'Rank by sales value (default), units or gross margin.' }, customer: str('Only sales to customers matching these words.'), product: str('Only product lines matching these words (name, SKU, brand or category).'), top: { type: 'integer', minimum: 1, maximum: 20, description: 'How many groups to return. Default 5.' } }) },
  { name: 'get_profit_and_loss', description: 'Exact profit and loss worked out from saved records, in the selling currency: sales before tax less returns (credit notes), cost of goods sold from the product cost saved on each invoice line, gross profit, other income, expenses by category (cost entries and supplier bills other than stock purchases, converted at the rate saved on each bill), net profit and margins, with the previous period of equal length and the change, and a month-by-month breakdown for longer periods. Use it for ANY question about profit, loss, margin after costs, expenses, overheads, where the money goes, or whether the business is making money. Never add up invoices or expenses yourself. Quote the figures as given, say which period they cover, and mention any warning it returns (for example units sold without a cost price, which makes profit look higher than it is).', input_schema: schema({ period: { type: 'string', enum: ['this_month', 'last_month', 'this_quarter', 'last_quarter', 'this_year', 'last_year', 'last_30_days', 'last_90_days', 'custom'], description: 'Default this_month.' }, from: str('YYYY-MM-DD, only with period custom.'), to: str('YYYY-MM-DD, only with period custom.') }) },
  { name: 'search_business_memory', description: 'Find saved original owner notes and actual record-change receipts for this business. Omit query to retrieve the latest entries. Notes are owner-reported and do not change a structured record or confirm real-world facts. Capture time is not event time. Use current records to establish current stored status. Every result is bounded with pagination.', input_schema: schema({ query: str('Optional words to find in original owner updates and saved change receipts. Omit for the latest entries.'), ...pagination }) },
  { name: 'get_module_records', description: 'Read records in the modules designed for this business (for example clients, contracts, subscriptions, KYC checks). Without source it lists the lists and their counts. With source "module.entity" it returns matching records with every field, linked names filled in, the latest notes the owner added to a record (links included), money totals, and an "open" link to the list. Use it for any question about these lists, such as which payments are overdue. If several records match a name, ask which one the owner means. A field that is empty is unknown, never zero. An item with stock has its figures for all places together in its fields, and for each place in stock (by_place): when one place is meant, use that place, and name it. A place not in by_place has none.', input_schema: schema({ source: str('module_key.entity_key, or omit to list them'), query: str('words in any field, such as a client name'), overdue: { type: 'boolean', description: 'only records past their due date and not done' }, names: { type: 'boolean', description: 'only each record\'s name, up to 400 at a time: to count, sort or group a long list by name' }, ...pagination }) },
  { name: 'run_module_report', description: 'Compute an exact count or total over one list of the designed modules, optionally broken down by a field and limited to a period or filters. The figures are the same as the Reports page. Amounts in different currencies are never added together: each comes with its currency. Always say the period in words (covers.words), as people say it.', input_schema: schema({ source: str('module_key.entity_key'), rows: str('a lines field key to count and add up its rows (sales by product), or empty'), measure: { type: 'string', enum: MEASURES }, field: str('money or number field key for sum, avg, min, max (a row column is lines_key.column_key); empty for count'), group_by: str('field key to break down by, or empty'), date_field: str('date field key the period applies to, or empty'), range: { type: 'string', enum: RANGES, description: 'weeks run Monday to Sunday' }, from: str('YYYY-MM-DD for custom'), to: str('YYYY-MM-DD for custom'), filters: { type: 'object', additionalProperties: { type: 'string' }, description: 'field key to value' }, conditions: { type: 'array', items: schema({ field: str('field key'), op: { type: 'string', enum: FILTER_OPS }, value: str('value, number, YYYY-MM-DD or days; empty for empty and not_empty') }, ['field', 'op']), description: 'filters with a condition, such as status is_not Cancelled or total > 1000' }, overdue_only: { type: 'boolean' } }, ['source']) },
];

const MONEY_TOOLS = new Set(['get_sales_summary', 'get_profit_and_loss']);

export function createRodoTools({ pilot = {}, profile = {}, records: allRecords = [], framework = null, history: allHistory = [], memory: allMemory = [], today = new Date().toISOString().slice(0, 10), localTime = null, attention: allAttention = [] } = {}) {
  const records = aiRecords(allRecords, allMemory), history = aiHistory(allHistory, allRecords, allMemory), memory = aiMemory(allMemory, allRecords);
  const visibleAttention = aiAlerts(Array.isArray(allAttention) ? allAttention : allAttention?.alerts || [], allRecords, allMemory);
  // Keep whole-queue totals when no private data was removed. A total for an
  // unfiltered page cannot establish the count of a privacy-filtered queue.
  const privacyFiltered = records.length !== allRecords.length || memory.length !== allMemory.length;
  const attention = Array.isArray(allAttention) ? visibleAttention : { ...allAttention, alerts: visibleAttention,
    counts: { ...allAttention?.counts, total: privacyFiltered ? visibleAttention.length : allAttention?.counts?.total } };
  // Defense in depth when a caller accidentally includes records bearing another partition.
  const sameTenant = r => !['tenantId', 'pilotId', 'session_id'].some(k => r[k] && r[k] !== pilot.id) && (!r.pk || r.pk === `S#${pilot.id}`);
  const rows = records.filter(r => knownType(r.type) && typeof r.id === 'string' && !r.deleting && sameTenant(r));
  const chat = history.filter(m => sameTenant(m));
  const savedMemory = memory.filter(m => m && typeof m.id === 'string' && sameTenant(m));
  const evidence = new Map();
  const fullReads = new Set();
  const addSource = r => {
    const source = { type: r.type, id: r.id, title: String(title(r)).slice(0, 160), href: `#${ROUTES[r.type]}`, updatedAt: r.updated_at || null };
    evidence.set(`${r.type}:${r.id}`, source);
    return source;
  };
  const addSummary = (type, label) => evidence.set(`summary:${type}`, { type: 'summary', id: type, title: label, href: `#${ROUTES[type] || 'plan'}`, updatedAt: null });
  const plans = (() => { try { return typeof framework === 'string' ? JSON.parse(framework) : framework; } catch { return null; } })();
  const approved = plain(plans) ? plans : {};

  function search(value) {
    const v = input(value, ['type', 'query', 'status', 'owner', 'project', 'due_before', 'due_after', 'overdue', 'open_only', 'limit', 'offset']);
    const { limit, offset } = page(v);
    const type = text(v.type, 'record type', 40), query = norm(text(v.query, 'search text')), owner = norm(text(v.owner, 'person')), project = norm(text(v.project, 'project'));
    let status = text(v.status, 'status', 40);
    if (type && !knownType(type)) throw new RodoToolError('That record type is not available.');
    if (type === 'task') status = ({ blocked: 'stuck', in_progress: 'doing', complete: 'done', completed: 'done' })[status] || status;
    const statusOptions = type ? TYPES[type].status?.vals || [] : Object.values(TYPES).flatMap(t => t.status?.vals || []);
    if (status && !statusOptions.includes(status)) throw new RodoToolError('Use a status available for this record type.');
    for (const k of ['overdue', 'open_only']) if (v[k] !== undefined && typeof v[k] !== 'boolean') throw new RodoToolError(`Use true or false for ${k}.`);
    for (const k of ['due_before', 'due_after']) if (v[k] !== undefined && !date(v[k])) throw new RodoToolError('Use a real YYYY-MM-DD date.');
    if (v.due_before && v.due_after && v.due_after > v.due_before) throw new RodoToolError('The start date must come before the end date.');
    const projects = new Set(rows.filter(r => r.type === 'project' && (norm(r.id) === project || norm(r.name).includes(project))).map(r => r.id));
    const people = new Set(rows.filter(r => r.type === 'member' && [r.id, r.name, r.role].some(x => norm(x).includes(owner))).map(r => r.id));
    const words = query.split(/\s+/).filter(Boolean);
    const matched = rows.filter(r => {
      if (type && r.type !== type || status && r.status !== status) return false;
      if (words.length && !words.every(w => norm(Object.values(recordView(r, true)).filter(x => ['string', 'number'].includes(typeof x)).join(' ')).includes(w))) return false;
      if (owner && !people.has(r.assigneeId) && ![r.assignee, r.owner].some(x => norm(x).includes(owner))) return false;
      if (project && !projects.has(r.project) && norm(r.project) !== project && !(r.type === 'project' && projects.has(r.id))) return false;
      const d = due(r);
      if (v.open_only && !open(r) || v.overdue && (!open(r) || !d || d >= today)) return false;
      if (v.due_before && (!d || d > v.due_before) || v.due_after && (!d || d < v.due_after)) return false;
      return true;
    }).sort((a, b) => String(due(a) || '9999').localeCompare(String(due(b) || '9999')) || String(a.id).localeCompare(String(b.id)));
    const selected = matched.slice(offset, offset + limit);
    selected.forEach(addSource);
    return { total: matched.length, offset, limit, nextOffset: offset + selected.length < matched.length ? offset + selected.length : null, records: selected.map(r => recordView(r)), scope: 'All recorded workspace records supplied for this business.', asOf: localTime || today };
  }
  function summary(value) {
    input(value, []);
    const counts = {};
    for (const type of Object.keys(TYPES)) {
      const found = rows.filter(r => r.type === type), statuses = {};
      for (const r of found) if (r.status) statuses[r.status] = (statuses[r.status] || 0) + 1;
      counts[type] = { total: found.length, statuses, open: found.filter(open).length, overdue: found.filter(r => open(r) && due(r) && due(r) < today).length };
      if (found.length) addSummary(type, countWords(found.length, type));
    }
    const invoices = rows.filter(r => r.type === 'invoice' && r.status !== 'draft' && r.status !== 'paid');
    const bills = rows.filter(r => r.type === 'bill' && r.status !== 'paid');
    const currency = profile.currency || 'AED';
    const inCurrency = r => !r.currency || r.currency === currency;
    return { business: profile.companyName || pilot.businessName, asOf: localTime || today, currency, counts, savedMemoryEvents: savedMemory.length, tasksWithoutOwner: rows.filter(r => r.type === 'task' && open(r) && !r.assigneeId && !r.assignee).length, tasksWithoutDueDate: rows.filter(r => r.type === 'task' && open(r) && !r.due).length, recordedUnpaidInvoiceValue: number(invoices.filter(inCurrency).reduce((s, r) => s + balance(r), 0)), recordedUnpaidBillValue: number(bills.filter(inCurrency).reduce((s, r) => s + balance(r), 0)), ...(profile.purchaseCurrency && profile.purchaseCurrency !== currency && { purchaseCurrency: profile.purchaseCurrency, recordedUnpaidBillValueInPurchaseCurrency: number(bills.filter(r => r.currency === profile.purchaseCurrency).reduce((s, r) => s + balance(r), 0)) }), excludedOtherCurrencyRecords: [...invoices, ...bills].filter(r => !inCurrency(r) && r.currency !== profile.purchaseCurrency).length, financialBasis: 'Remaining invoice and bill amounts after recorded payments and write-offs in the stated workspace currency only; not bank balances or reconciled balances. Bills in the purchase currency are totalled separately in that currency. Other currencies are excluded, never converted. Unrecorded payments are unknown.' };
  }
  function getRecord(value) {
    const v = input(value, ['type', 'id']), type = text(v.type, 'record type', 40), id = text(v.id, 'record ID', 80);
    if (!type || !knownType(type) || !id) throw new RodoToolError('Provide a record type and its ID.');
    const record = rows.find(r => r.type === type && r.id === id);
    if (!record) return { record: null, found: false, message: 'No matching record exists in this business.' };
    addSource(record);
    fullReads.add(`${record.type}:${record.id}`);
    return { found: true, record: recordView(record, true), asOf: localTime || today };
  }
  function plan(value) {
    const v = input(value, ['section']);
    if (!SECTIONS.includes(v.section)) throw new RodoToolError('Choose an available plan section.');
    const sections = {
      overview: { business: pilot.businessName || approved.business_name, story: approved.one_line || '', how_it_makes_money: approved.how_it_makes_money || '' },
      strategy: approved.strategy || {}, workflow: approved.first_workflow || pilot.workflow || {},
      risks: { signals: approved.signals || pilot.signals || [], playbooks: approved.playbooks || [] },
      roles: approved.roles || pilot.roles || [],
      measures: { definitions: approved.measures || [], tracked: pilot.measures || [] },
    };
    addSummary('plan', 'Your approved business plan');
    return { section: v.section, data: v.section === 'all' ? sections : sections[v.section], approvedPlanAvailable: Boolean(plans), version: pilot.planVersion || null, basis: 'Owner-approved plan and separately recorded current measures; assumptions are not verified business facts.' };
  }
  function searchHistory(value) {
    const v = input(value, ['query', 'limit', 'offset']), query = norm(text(v.query, 'search text'));
    if (!query) throw new RodoToolError('Provide words to find in earlier messages.');
    const { limit, offset } = page(v), words = query.split(/\s+/);
    const view = m => ({ key: m.key || m.sk, role: m.role, content: clipped(m.content, 2000), at: m.created_at || m.at || null, actions: (m.actions || []).slice(0, 20).map(a => ({ op: a.op, type: a.type, id: a.id, summary: a.summary, fields: a.fields, state: a.state, revision: a.revision ?? null })) });
    const matched = chat.filter(m => words.every(w => norm(`${m.content || ''} ${JSON.stringify(m.actions || [])}`).includes(w))).sort((a, b) => String(b.created_at || b.at || '').localeCompare(String(a.created_at || a.at || '')));
    const selected = matched.slice(offset, offset + limit);
    if (selected.length) evidence.set('summary:history', { type: 'summary', id: 'history', title: 'Saved business conversation', href: '#rodo', updatedAt: selected[0].created_at || selected[0].at || null });
    return { total: matched.length, searchedMessages: chat.length, offset, limit, nextOffset: offset + selected.length < matched.length ? offset + selected.length : null, messages: selected.map(view), basis: 'Earlier conversation, not proof of current task status. Read current records before claiming a change happened. Original attachments are unavailable.' };
  }
  /* Sales from saved invoices with lines, worked out here so Rodo quotes exact numbers. */
  const iso = d => d.toISOString().slice(0, 10);
  const utc = x => new Date(`${x}T12:00:00Z`);
  const shift = (x, days) => { const d = utc(x); d.setUTCDate(d.getUTCDate() + days); return iso(d); };
  const monthStart = (x, add = 0) => { const d = utc(`${x.slice(0, 7)}-01`); d.setUTCMonth(d.getUTCMonth() + add); return iso(d); };
  function salesRange(v) {
    const t = date(today) ? today : new Date().toISOString().slice(0, 10), y = Number(t.slice(0, 4)), q = Math.floor((Number(t.slice(5, 7)) - 1) / 3);
    const qStart = (yy, qq) => `${yy}-${String(qq * 3 + 1).padStart(2, '0')}-01`;
    switch (v.period || 'this_month') {
      case 'this_month': return [monthStart(t), t, 'This month to date'];
      case 'last_month': return [monthStart(t, -1), shift(monthStart(t), -1), 'Last month'];
      case 'this_quarter': return [qStart(y, q), t, 'This quarter to date'];
      case 'last_quarter': { const yy = q ? y : y - 1, qq = q ? q - 1 : 3; return [qStart(yy, qq), shift(q ? qStart(y, q) : `${y}-01-01`, -1), 'Last quarter']; }
      case 'this_year': return [`${y}-01-01`, t, 'This year to date'];
      case 'last_year': return [`${y - 1}-01-01`, `${y - 1}-12-31`, 'Last year'];
      case 'last_30_days': return [shift(t, -29), t, 'Last 30 days'];
      case 'last_90_days': return [shift(t, -89), t, 'Last 90 days'];
      case 'custom': {
        if (!date(v.from) || !date(v.to) || v.from > v.to) throw new RodoToolError('Use real YYYY-MM-DD from and to dates, with from before to.');
        if ((utc(v.to) - utc(v.from)) / 864e5 > 3 * 366) throw new RodoToolError('Use a period of up to three years.');
        return [v.from, v.to, `${v.from} to ${v.to}`];
      }
      default: throw new RodoToolError('Use a period from the list.');
    }
  }
  let lastSales = null;
  function salesSummary(value) {
    const v = input(value, ['period', 'from', 'to', 'group_by', 'sort', 'customer', 'product', 'top']);
    const groupBy = v.group_by ?? 'product', sortBy = v.sort ?? 'sales', top = v.top ?? 5;
    if (!['product', 'customer', 'category', 'brand', 'month'].includes(groupBy)) throw new RodoToolError('Group by product, customer, category, brand or month.');
    if (!['sales', 'units', 'margin'].includes(sortBy)) throw new RodoToolError('Sort by sales, units or margin.');
    if (!Number.isInteger(top) || top < 1 || top > 20) throw new RodoToolError('Use top from 1 to 20.');
    if (v.period !== 'custom' && (v.from !== undefined || v.to !== undefined)) throw new RodoToolError('Use from and to only with period custom.');
    const customerWords = norm(text(v.customer, 'customer name')).split(/\s+/).filter(Boolean), productWords = norm(text(v.product, 'product words')).split(/\s+/).filter(Boolean);
    const [from, to, label] = salesRange(v);
    const days = Math.round((utc(to) - utc(from)) / 864e5) + 1, pTo = shift(from, -1), pFrom = shift(pTo, -(days - 1));
    const currency = profile.currency || 'AED';
    const products = new Map(rows.filter(r => r.type === 'product').map(p => [p.id, p]));
    const productOf = l => products.get(l.product_id) || {};
    const lineMatches = l => !productWords.length || productWords.every(w => norm([l.name, l.sku, productOf(l).brand, productOf(l).category].join(' ')).includes(w));
    const customerMatches = r => !customerWords.length || customerWords.every(w => norm(r.customer).includes(w));
    const inCur = r => !r.currency || r.currency === currency;
    const dayOf = r => r.issued || r.date || String(r.created_at || '').slice(0, 10);
    const invoices = rows.filter(r => r.type === 'invoice' && r.status !== 'draft' && inCur(r) && customerMatches(r));
    const credits = rows.filter(r => r.type === 'credit_note' && inCur(r) && customerMatches(r));
    const keyOf = (r, l) => groupBy === 'customer' ? r.customer || 'Unnamed customer' : groupBy === 'month' ? dayOf(r).slice(0, 7) : groupBy === 'category' ? productOf(l || {}).category || 'No category' : groupBy === 'brand' ? productOf(l || {}).brand || 'No brand' : (l?.name || 'Invoice without product lines');
    function tally(lo, hi, groups) {
      const t = { sales: 0, units: 0, invoices: 0, cost: 0, costed: 0, uncosted_units: 0, returns: 0 };
      const bump = (k, sales, units, cost, sign) => {
        if (!groups) return;
        const g = groups.get(k) || { name: k, sales: 0, units: 0, cost: 0, costed: 0, invoices: new Set() };
        g.sales += sign * sales; g.units += sign * units; if (cost !== null) { g.cost += sign * cost; g.costed += sign * sales; }
        groups.set(k, g); return g;
      };
      for (const r of invoices) {
        const d = dayOf(r); if (!d || d < lo || d > hi) continue;
        const lines = Array.isArray(r.lines) ? r.lines : [];
        if (!lines.length) {
          if (productWords.length || ['category', 'brand'].includes(groupBy)) continue;
          const net = finite(Number(r.subtotal ?? r.amount)); t.sales += net; t.invoices++; bump(keyOf(r), net, 0, null, 1)?.invoices.add(r.id); continue;
        }
        let any = false;
        for (const l of lines) {
          if (!lineMatches(l)) continue;
          any = true;
          const qty = finite(Number(l.qty)), sales = qty * finite(Number(l.price)), known = l.cost !== null && l.cost !== undefined && l.cost !== '';
          const cost = known ? qty * finite(Number(l.cost)) : null;
          t.sales += sales; t.units += qty; if (known) { t.cost += cost; t.costed += sales; } else t.uncosted_units += qty;
          bump(keyOf(r, l), sales, qty, cost, 1)?.invoices.add(r.id);
        }
        if (any) t.invoices++;
      }
      for (const c of credits) {
        const d = dayOf(c); if (!d || d < lo || d > hi) continue;
        for (const l of Array.isArray(c.lines) ? c.lines : []) {
          if (!lineMatches(l)) continue;
          const qty = finite(Number(l.qty)), sales = qty * finite(Number(l.price)), known = l.restocked && l.cost !== null && l.cost !== undefined && l.cost !== '';
          const cost = known ? qty * finite(Number(l.cost)) : null;
          t.sales -= sales; t.units -= qty; t.returns += sales; if (known) { t.cost -= cost; t.costed -= sales; }
          bump(keyOf(c, l), sales, qty, cost, -1);
        }
      }
      const margin = t.costed ? number(t.costed - t.cost) : null;
      return { sales: number(t.sales), invoices: t.invoices, units: t.units, returns: number(t.returns), gross_margin: margin, margin_pct: t.costed > 0 ? Math.round((t.costed - t.cost) / t.costed * 1000) / 10 : null, units_without_cost: t.uncosted_units };
    }
    const groups = new Map();
    const now = tally(from, to, groups), before = tally(pFrom, pTo, null);
    const change = (a, b) => b ? Math.round((a - b) / Math.abs(b) * 1000) / 10 : null;
    const rank = [...groups.values()].map(g => ({ name: g.name, sales: number(g.sales), units: g.units, invoices: g.invoices.size, share_pct: now.sales ? Math.round(g.sales / now.sales * 1000) / 10 : null, gross_margin: g.costed ? number(g.costed - g.cost) : null, margin_pct: g.costed > 0 ? Math.round((g.costed - g.cost) / g.costed * 1000) / 10 : null }));
    const metric = g => sortBy === 'units' ? g.units : sortBy === 'margin' ? (g.gross_margin ?? -Infinity) : g.sales;
    rank.sort((a, b) => groupBy === 'month' ? a.name.localeCompare(b.name) : metric(b) - metric(a) || a.name.localeCompare(b.name));
    // Slow movers: products with stock on hand and nothing sold in the last 60 days.
    const sixty = shift(today, -59), soldRecently = new Set();
    for (const r of invoices) { const d = dayOf(r); if (d && d >= sixty && d <= today) for (const l of r.lines || []) soldRecently.add(l.product_id); }
    const slow = [...products.values()].filter(p => p.status !== 'paused' && finite(Number(p.stock)) > 0 && !soldRecently.has(p.id) && (!productWords.length || productWords.every(w => norm([p.name, p.sku, p.brand, p.category].join(' ')).includes(w))))
      .map(p => ({ name: p.name, sku: p.sku || null, stock: finite(Number(p.stock)), value_at_cost: p.cost === null || p.cost === undefined ? null : number(finite(Number(p.stock)) * finite(Number(p.cost))) }))
      .sort((a, b) => (b.value_at_cost ?? 0) - (a.value_at_cost ?? 0) || b.stock - a.stock).slice(0, 5);
    // Consignment sell-through per shop: of everything sent, how much has sold.
    const shops = new Map();
    for (const n of rows.filter(r => r.type === 'consignment' && customerMatches(r))) {
      const g = shops.get(n.customer) || { shop: n.customer, sent: 0, sold: 0, returned: 0, at_shop: 0 };
      for (const l of n.lines || []) { if (!lineMatches(l)) continue; const q = finite(Number(l.qty)), s = finite(Number(l.sold)), b = finite(Number(l.returned)); g.sent += q; g.sold += s; g.returned += b; g.at_shop += Math.max(0, q - s - b); }
      shops.set(n.customer, g);
    }
    const consignment = [...shops.values()].filter(g => g.sent).map(g => ({ ...g, sell_through_pct: Math.round(g.sold / g.sent * 1000) / 10 })).sort((a, b) => b.sell_through_pct - a.sell_through_pct).slice(0, 10);
    const excluded = rows.filter(r => ['invoice', 'credit_note'].includes(r.type) && !inCur(r)).length;
    evidence.set('summary:sales', { type: 'summary', id: 'sales', title: `Sales: ${label}`, href: '#reports', updatedAt: null });
    return lastSales = {
      period: { label, from, to }, previous: { from: pFrom, to: pTo, ...before }, currency, ...now,
      change_pct: { sales: change(now.sales, before.sales), units: change(now.units, before.units) },
      group_by: groupBy, sort: sortBy, filters: { customer: v.customer || null, product: v.product || null },
      groups: groupBy === 'month' ? rank : rank.slice(0, top), groups_total: rank.length,
      slow_movers: slow, consignment_sell_through: consignment,
      ...(excluded && { excluded_other_currency_records: excluded }),
      basis: `Saved customer invoices (not drafts) dated in the period, before tax, less credit notes. Gross margin uses the product cost saved on each invoice line; units without a cost are left out of margin. Previous period is the ${days} days just before. Amounts in ${currency}. Not bank receipts.`,
    };
  }
  /* Profit and loss, the same sums as the P&L report in the app, so Rodo and the report agree. */
  let lastPnl = null, lastCard = null;
  function profitAndLoss(value) {
    const v = input(value, ['period', 'from', 'to']);
    if (v.period !== 'custom' && (v.from !== undefined || v.to !== undefined)) throw new RodoToolError('Use from and to only with period custom.');
    const [from, to, label] = salesRange(v);
    const days = Math.round((utc(to) - utc(from)) / 864e5) + 1, pTo = shift(from, -1), pFrom = shift(pTo, -(days - 1));
    const currency = profile.currency || 'AED', buy = profile.purchaseCurrency || currency;
    const pegs = { USD: 1, AED: 3.6725, SAR: 3.75, QAR: 3.64, BHD: 0.376, OMR: 0.3845 };
    const peg = (a, b) => a === b ? 1 : pegs[a] && pegs[b] ? pegs[b] / pegs[a] : null;
    const fx = buy !== currency ? (Number(profile.fxRate) > 0 ? Number(profile.fxRate) : peg(buy, currency)) : 1;
    let unconverted = 0;
    const toSell = r => {
      const amt = finite(Number(r.amount)), cur = r.currency || currency;
      if (cur === currency) return amt;
      const rate = Number(r.fx_rate) > 0 && cur === buy ? Number(r.fx_rate) : cur === buy ? fx : peg(cur, currency);
      if (!rate) { unconverted++; return 0; }
      return amt * rate;
    };
    const dayOf = r => r.issued || String(r.created_at || '').slice(0, 10);
    const inCur = r => !r.currency || r.currency === currency;
    const invoices = rows.filter(r => r.type === 'invoice' && r.status !== 'draft' && inCur(r));
    const credits = rows.filter(r => r.type === 'credit_note' && inCur(r));
    const entries = rows.filter(r => r.type === 'entry');
    const bills = rows.filter(r => r.type === 'bill' && (r.category || '') !== 'Stock');
    const within = (d, lo, hi) => Boolean(d) && d >= lo && d <= hi;
    function tally(lo, hi) {
      const inv = invoices.filter(r => within(dayOf(r), lo, hi)), cr = credits.filter(c => within(c.date, lo, hi));
      let cost = 0, uncosted = 0;
      for (const i of inv) for (const l of Array.isArray(i.lines) ? i.lines : []) { if (l.cost === null || l.cost === undefined || l.cost === '') uncosted += finite(Number(l.qty)); else cost += finite(Number(l.qty)) * finite(Number(l.cost)); }
      const crCost = cr.reduce((a, c) => a + (c.lines || []).filter(l => l.restocked && l.cost !== null && l.cost !== undefined && l.cost !== '').reduce((x, l) => x + finite(Number(l.qty)) * finite(Number(l.cost)), 0), 0);
      const gross0 = inv.reduce((a, i) => a + finite(Number(i.subtotal ?? i.amount)), 0), returns = cr.reduce((a, c) => a + finite(Number(c.subtotal ?? c.amount)), 0);
      const sales = gross0 - returns, cogs = cost - crCost, gross = sales - cogs;
      const other = entries.filter(e => e.kind === 'income' && within(e.date, lo, hi)).reduce((a, e) => a + finite(Number(e.amount)), 0);
      const cats = new Map();
      for (const e of entries.filter(e => e.kind === 'cost' && within(e.date, lo, hi))) cats.set(e.category || 'Other', (cats.get(e.category || 'Other') || 0) + finite(Number(e.amount)));
      for (const b of bills.filter(b => within(b.date || String(b.created_at || '').slice(0, 10), lo, hi))) cats.set(b.category || 'Supplier bills', (cats.get(b.category || 'Supplier bills') || 0) + toSell(b));
      const expenses = [...cats.values()].reduce((a, x) => a + x, 0), profit = gross + other - expenses;
      return { invoices: inv.length, sales_before_returns: number(gross0), returns: number(returns), net_sales: number(sales), cost_of_goods: number(cogs), gross_profit: number(gross),
        gross_margin_pct: sales ? Math.round(gross / sales * 1000) / 10 : null, other_income: number(other), expenses: number(expenses),
        expenses_by_category: [...cats.entries()].map(([name, amount]) => ({ name, amount: number(amount) })).sort((a, b) => b.amount - a.amount).slice(0, 10),
        net_profit: number(profit), net_margin_pct: sales ? Math.round(profit / sales * 1000) / 10 : null, units_without_cost: uncosted };
    }
    const now = tally(from, to), before = tally(pFrom, pTo);
    const change = (a, b) => b ? Math.round((a - b) / Math.abs(b) * 1000) / 10 : null;
    const months = [];
    if (days > 45) for (let m = monthStart(from); m <= to && months.length < 36; m = monthStart(m, 1)) {
      const lo = m < from ? from : m, end = shift(monthStart(m, 1), -1), hi = end > to ? to : end, t = tally(lo, hi);
      months.push({ month: m.slice(0, 7), net_sales: t.net_sales, gross_profit: t.gross_profit, expenses: t.expenses, net_profit: t.net_profit });
    }
    const warnings = [
      now.units_without_cost && `${now.units_without_cost} unit${now.units_without_cost === 1 ? '' : 's'} sold in this period have no cost price, so cost of goods is understated and profit looks higher than it is.`,
      now.expenses > now.gross_profit + now.other_income && 'Expenses are more than gross profit in this period.',
      unconverted && `${unconverted} bill${unconverted === 1 ? '' : 's'} in another currency had no rate and were left out.`,
      !now.invoices && !now.expenses && 'No sales or expenses are recorded in this period.',
    ].filter(Boolean);
    evidence.set('summary:pnl', { type: 'summary', id: 'pnl', title: `Profit and loss: ${label}`, href: '#reports', updatedAt: null });
    lastCard = 'pnl';
    const result = { period: { label, from, to }, currency, ...now, previous: { from: pFrom, to: pTo, ...before },
      change_pct: { net_sales: change(now.net_sales, before.net_sales), gross_profit: change(now.gross_profit, before.gross_profit), expenses: change(now.expenses, before.expenses), net_profit: change(now.net_profit, before.net_profit) },
      ...(months.length && { by_month: months }), warnings,
      basis: `Saved customer invoices (not drafts) dated in the period, before tax, less credit notes. Cost of goods uses the product cost saved on each invoice line; restocked returns are added back. Expenses are cost entries plus supplier bills other than stock purchases${buy !== currency ? `, bills in ${buy} converted at the rate saved on each bill, else ${fx}` : ''}. Amounts in ${currency}. Not bank balances.` };
    // The card shows the widest period looked up in this reply: Rodo often checks this month after the year.
    const span = x => Math.round((utc(x.period.to) - utc(x.period.from)) / 864e5);
    if (!lastPnl || span(result) >= span(lastPnl)) lastPnl = result;
    return result;
  }
  /* Modules designed for this business: their records are "made" records checked against the module's spec. */
  const madeSpecs = allRecords.filter(r => r.type === 'made_module' && !r.deleting && r.status === 'ACTIVE').map(r => r.spec);
  // Stock and figures across lists (books, rollups) worked out as the pages show them, so Rodo reads the same numbers.
  const madeRows = withRollups(withBooks(records.filter(r => r.type === 'made' && !r.sandbox && !r.locked && !r.deleting), madeSpecs, []), madeSpecs, null);
  const madeEntity = source => { const [m, e] = String(source || '').split('.'); return { mod: madeSpecs.find(x => x.key === m), entity: madeSpecs.find(x => x.key === m)?.entities.find(x => x.key === e) }; };
  const madeById = new Map(madeRows.map(r => [r.id, r]));
  const madeTitle = id => { const r = madeById.get(id); return r ? recordTitle(r, madeSpecs, madeById) : ''; };
  const moduleRecords = value => {
    const v = input(value, ['source', 'query', 'overdue', 'names', 'limit', 'offset']);
    if (!v.source) return { lists: madeSpecs.flatMap(m => m.entities.map(e => ({ source: `${m.key}.${e.key}`, name: `${m.name}: ${e.plural}`, count: madeRows.filter(r => r.app === m.key && r.entity === e.key).length, fields: e.fields.map(f => `${f.key} (${f.label}, ${f.type})`) }))), asOf: localTime || today };
    const { mod, entity } = madeEntity(v.source);
    if (!entity) throw new RodoToolError('That list is not switched on. Call without source to see the lists.');
    let rows = madeRows.filter(r => r.app === mod.key && r.entity === entity.key);
    const show = r => Object.fromEntries(entity.fields.map(f => [f.label, f.type === 'ref' ? madeTitle(r.values?.[f.key]) || null : r.values?.[f.key] ?? null]));
    // The owner's notes on a record (its story, SPEC 5d): the latest five, and found by a search too.
    const notesOf = r => (Array.isArray(r.story_notes) ? r.story_notes : []).slice(-5).map(n => clipped(n?.text, 300)).filter(Boolean);
    // The stock at each place (28 Dec 2026): Rodo saw only the total and said Dubai had 11 when it had 4.
    const stockOf = r => { const at = (r.books || []).filter(b => b.by_place.length); return at.length ? { stock: at.map(b => ({ stock: b.label, by_place: b.by_place.map(p => ({ place: p.name, on_hand: p.on_hand, reserved: p.reserved, available: p.available })) })) } : {}; };
    // B38: several codes in one search ("MTP-1375D-7AVDF, GA-B2100C-9ADR") match no single record, and Rodo said the
    // products were missing. When no record has every word, the records with any of its codes are found instead.
    let anyOf = null;
    if (v.query) {
      const words = norm(text(v.query, 'search')).split(/[\s,;]+/).map(w => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')).filter(Boolean);
      const hay = r => norm(`${JSON.stringify(show(r))} ${notesOf(r).join(' ')}`);
      const all = rows.filter(r => words.every(w => hay(r).includes(w)));
      const codes = words.filter(w => w.length >= 3 && /\d/.test(w));
      if (!all.length && codes.length > 1) { anyOf = codes; rows = rows.filter(r => codes.some(w => hay(r).includes(w))); } else rows = all;
    }
    if (v.overdue === true) {
      if (!entity.due) return { records: [], total: 0, message: `${entity.plural} have no due date rule, so nothing can be overdue.`, asOf: localTime || today };
      rows = rows.filter(r => isOverdue(entity.due, r.values, today));
    }
    // B100: a long list read by name in one go (102 products in 3 lookups at most), so Rodo counts by every name, not by
    // the words he thought to search for (he found no "bag", so the luggage and backpacks went uncounted).
    if (v.names === true) {
      const offset = Number.isInteger(v.offset) && v.offset >= 0 ? v.offset : 0;
      let names = rows.slice(offset, offset + 400).map(r => ({ id: r.id, name: madeTitle(r.id) || null }));
      while (names.length > 1 && JSON.stringify(names).length > 20000) names = names.slice(0, Math.floor(names.length * 0.8));
      const next = offset + names.length < rows.length ? offset + names.length : null;
      return { list: `${mod.name}: ${entity.plural}`, total: rows.length, offset, names, open: `#made?m=${mod.key}&e=${entity.key}`, asOf: localTime || today, ...(next !== null && { nextOffset: next, shortened: `These are ${names.length} of ${rows.length}. Ask again with offset ${next} for the rest.` }) };
    }
    const { limit, offset } = page(v);
    // Totals per currency: QAR and AED are never added together (B74).
    const coded = linkCurrency(entity);
    const money = coded.fields.filter(f => f.type === 'money').map(f => {
      const by = {};
      for (const r of rows) { const x = r.values?.[f.key]; if (typeof x !== 'number') continue; const c = f.currency_code || (f.currency_field && r.values?.[f.currency_field]) || 'workspace currency'; by[c] = (by[c] || 0) + x; }
      const known = rows.filter(r => typeof r.values?.[f.key] === 'number').length, keys = Object.keys(by);
      return { field: f.label, ...(keys.length <= 1 ? { total: number(by[keys[0]] || 0), ...(keys[0] && keys[0] !== 'workspace currency' && { currency: keys[0] }) } : { totals_by_currency: Object.fromEntries(keys.map(k => [k, number(by[k])])), note: 'Different currencies: never add them together without a rate.' }), known, unknown: rows.length - known };
    });
    const base = { list: `${mod.name}: ${entity.plural}`, total: rows.length, offset, money, open: `#made?m=${mod.key}&e=${entity.key}`, asOf: localTime || today,
      ...(anyOf && { matched: `No record has all of the codes, so these are the records with any of them (${anyOf.length} codes asked). A code not in any record shown here is not in the list.` }) };
    let picked = rows.slice(offset, offset + limit);
    const asked = picked.length;
    const listed = rs => rs.map(r => ({ id: r.id, ...show(r), ...stockOf(r), ...(notesOf(r).length && { notes: notesOf(r) }), open: `#made?m=${mod.key}&e=${entity.key}&r=${r.id}` }));
    // B67: a page too long to read in one go (a long product list) comes back shorter, with where the next one starts.
    while (picked.length > 1 && JSON.stringify({ ...base, records: listed(picked) }).length > 20000) picked = picked.slice(0, Math.max(1, Math.floor(picked.length * 0.7)));
    const next = offset + picked.length < rows.length ? offset + picked.length : null;
    // A few named records are this reply's sources, so the chat shows on each record's story (SPEC 5d).
    if (picked.length <= 5) for (const r of picked) evidence.set(`made:${r.id}`, { type: 'made', id: r.id, title: String(madeTitle(r.id) || entity.name).slice(0, 160), href: `#made?m=${mod.key}&e=${entity.key}&r=${r.id}`, updatedAt: r.updated_at || null });
    return { ...base, limit: picked.length, records: listed(picked), ...(next !== null && { nextOffset: next }), ...(picked.length < asked && { shortened: `Only ${picked.length} records fit in one read. Ask again with offset ${next} for the next ones.` }) };
  };
  const moduleReport = value => {
    const v = input(value, ['source', 'rows', 'measure', 'field', 'group_by', 'date_field', 'range', 'from', 'to', 'filters', 'conditions', 'overdue_only']);
    const conditions = (Array.isArray(v.conditions) ? v.conditions : []).filter(plain).map(c => ({ field: String(c.field || ''), op: String(c.op || 'is'), value: c.value === undefined ? '' : String(c.value) }));
    let spec;
    try { spec = checkSpec({ name: 'Answer', about: '', source: v.source, rows: v.rows || '', measures: [{ kind: v.measure || 'count', field: v.field || '', label: v.measure === 'count' || !v.measure ? 'Count' : `${v.measure} ${v.field}` }], group_by: v.group_by || '', date_field: v.date_field || '', range: v.range || 'all', from: v.from || '', to: v.to || '', filters: [...Object.entries(plain(v.filters) ? v.filters : {}).map(([field, value]) => ({ field, op: 'is', value: String(value) })), ...conditions], overdue_only: v.overdue_only === true, chart: 'table' }, madeSpecs); }
    // B114: a list that is not on is answered with the lists that are, so Rodo can ask again in the same answer.
    catch (e) { throw new RodoToolError(/not switched on/.test(e.message) ? `${e.message} The lists that are on: ${madeSpecs.flatMap(m => m.entities.map(en => `${m.key}.${en.key} (${m.name}: ${en.plural})`)).join(', ').slice(0, 1500)}.` : e.message); }
    return runReport(spec, [...records.filter(r => r.type !== 'made'), ...madeRows], madeSpecs, new Date(`${today}T12:00:00Z`), { currency: profile.currency || null });
  };
  const execute = async (name, value = {}) => {
    if (name === 'get_module_records') return moduleRecords(value);
    if (name === 'run_module_report') return moduleReport(value);
    if (name === 'get_profit_and_loss') return profitAndLoss(value);
    if (name === 'get_sales_summary') { lastCard = 'sales'; return salesSummary(value); }
    if (name === 'get_workspace_summary') return summary(value);
    if (name === 'search_workspace_records') return search(value);
    if (name === 'get_workspace_record') return getRecord(value);
    if (name === 'get_business_plan') return plan(value);
    if (name === 'search_business_history') return searchHistory(value);
    if (name === 'search_business_memory') {
      const v = input(value, ['query', 'limit', 'offset']), query = norm(text(v.query, 'memory search'));
      const { limit, offset } = page(v), words = query.split(/\s+/).filter(Boolean);
      const matched = savedMemory.filter(m => words.every(w => norm(`${m.title || ''} ${m.text || ''} ${JSON.stringify(m.changes || {})}`).includes(w))).sort((a,b) => String(b.capturedAt || '').localeCompare(String(a.capturedAt || '')) || a.id.localeCompare(b.id));
      const selected = matched.slice(offset, offset + limit);
      for (const m of selected) evidence.set(`memory:${m.id}`, { type: 'memory', id: m.id, title: clipped(m.title || 'Saved business update', 160), href: `#memory?event=${encodeURIComponent(m.id)}`, updatedAt: m.capturedAt || null });
      const scalar = value => ['string', 'number', 'boolean'].includes(typeof value) ? clipped(value, 240) : null;
      return { total: matched.length, offset, limit, nextOffset: offset + selected.length < matched.length ? offset + selected.length : null, events: selected.map(m => ({ id: m.id, kind: m.kind, title: clipped(m.title,160), text: clipped(m.text,1600), capturedAt: m.capturedAt || null, occurredAt: m.occurredAt || null, truthStatus: m.truthStatus || 'owner_reported', recordType: m.recordType || null, recordId: m.recordId || null, changes: Object.fromEntries(Object.entries(m.changes || {}).slice(0, 8).map(([key, value]) => [clipped(key,60), { before: scalar(value?.before), after: scalar(value?.after) }])) })), basis: 'Original owner-reported notes and saved record-change receipts. Capture time is not independent confirmation or real-world event time; a note is not an approved record edit.' };
    }
    if (name === 'get_business_facts') {
      const v = input(value, ['query', 'include_history', 'to_confirm', 'limit', 'offset']);
      const { limit, offset } = page(v), words = norm(text(v.query, 'search text')).split(/\s+/).filter(Boolean);
      const on = today;
      const facts = records.filter(r => r.type === 'fact' && typeof r.id === 'string' && sameTenant(r))
        .filter(f => v.include_history === true || !['superseded', 'rejected'].includes(f.state))
        .filter(f => v.to_confirm !== true || needsReview(f, on))
        .filter(f => words.every(w => norm(`${f.text} ${f.subject_title || ''} ${f.source_ref || ''}`).includes(w)))
        .sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || '')));
      const selected = facts.slice(offset, offset + limit);
      if (selected.length) evidence.set('summary:facts', { type: 'summary', id: 'facts', title: 'What BaseLattice knows', href: '#facts', updatedAt: selected[0].updated_at || null });
      return { total: facts.length, offset, limit, nextOffset: offset + selected.length < facts.length ? offset + selected.length : null, asOf: on,
        facts: selected.map(f => ({ id: f.id, text: clipped(f.text, 400), kind: f.kind, state: f.state, stale: isStale(f, on), to_confirm: needsReview(f, on), source: [f.source_kind, f.source_ref].filter(Boolean).join(': '), excerpt: clipped(f.excerpt, 300) || undefined, event_on: f.event_on || undefined, received_at: f.received_at || undefined, confirmed_at: f.confirmed_at || undefined, check_by: f.check_by || undefined, about: f.subject_type ? { type: f.subject_type, id: f.subject_id, title: f.subject_title, field: f.field || undefined, value: f.value ?? undefined } : undefined, conflicts_with: (f.conflicts || []).length ? f.conflicts : undefined, replaces: f.supersedes || undefined, replaced_by: f.superseded_by || undefined })),
        basis: 'Stored facts with their own status. Owner-reported and source-reported are not independent verification. A newer check date is not a newer event.' };
    }
    if (name === 'get_business_attention') {
      input(value, []);
      const all = Array.isArray(attention) ? attention : attention?.alerts || [];
      const ordered = [...all].sort((a, b) => (a.state && a.state !== 'open' ? 1 : 0) - (b.state && b.state !== 'open' ? 1 : 0));
      const selected = ordered.slice(0, 10).map(a => ({ id: clipped(a.id, 160), level: a.level, title: clipped(a.title, 100), detail: clipped(a.detail, 240), next_step: clipped(a.next_step, 240), owner: clipped(a.owner, 120), state: a.state || 'open', source: a.source, sources: (a.sources || []).slice(0, 3).map(ref => ({ type: ref.type, id: clipped(ref.id, 80) })) }));
      const total = Math.max(all.length, Number.isInteger(attention?.counts?.total) ? attention.counts.total : 0);
      evidence.set('summary:attention', { type: 'summary', id: 'attention', title: 'Current business priorities', href: '#rodo', updatedAt: attention?.checkedAt || null });
      return { total, shown: selected.length, omitted: Math.max(0, total - selected.length), alerts: selected, asOf: localTime || today, basis: 'Open alerts are shown first. Results are a bounded view of the supplied checks. Read linked records before proposing any update.' };
    }
    throw new RodoToolError('That lookup is not available.');
  };
  // A new workspace (profile.coreOnly) has no Money screens and no ready-made sales: the sales and profit
  // tools would only ever answer zeros, and their cards showed AED 0 under Rodo's answers (case 02, rows 81
  // and 112). Rodo answers from the lists made for the business instead.
  const core = profile?.coreOnly === true;
  return { definitions: core ? RODO_TOOL_DEFINITIONS.filter(d => !MONEY_TOOLS.has(d.name)) : RODO_TOOL_DEFINITIONS, execute: core ? (name, value) => (MONEY_TOOLS.has(name) ? { error: 'This workspace has no Money screen. Use get_module_records or run_module_report on the lists made for this business.' } : execute(name, value)) : execute, insight: () => (core ? null : lastSales), pnl: () => (core ? null : lastPnl), card: () => (core ? null : lastCard), sources: () => [...evidence.values()].slice(-40), hasRead: (type, id) => knownType(type) && evidence.has(`${type}:${id}`), hasReadFull: (type, id) => knownType(type) && fullReads.has(`${type}:${id}`) };
}
