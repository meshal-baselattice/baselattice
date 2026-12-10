/* Read-only tools. The caller supplies one authenticated business's data; model inputs
   never choose a tenant or a database partition. Counts cover all supplied records. */
import { TYPES } from './workspace.js';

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
  return out;
}
const schema = (properties, required = []) => ({ type: 'object', properties, required, additionalProperties: false });
const str = description => ({ type: 'string', description });
const pagination = { limit: { type: 'integer', minimum: 1, maximum: 20 }, offset: { type: 'integer', minimum: 0, maximum: 100000 } };

export const RODO_TOOL_DEFINITIONS = [
  { name: 'get_workspace_summary', description: 'Read exact counts and status breakdowns across every record in this business. Use this first for totals, overdue work, unassigned tasks or an overall review. Financial totals describe recorded invoice or bill values, not bank balances or reconciled partial payments. Use search_workspace_records to find the specific records behind a count.', input_schema: schema({}) },
  { name: 'search_workspace_records', description: 'Find matching records anywhere in this business, including old records outside the recent snapshot. Filter by a stored type, text, status, person, project or inclusive due-date range. Every response gives the exact total and a bounded page; nextOffset means more matching records remain. If several tasks match a name, show the choices and ask before proposing a change. Owner and project accept a name or known ID. Query matches all supplied words.', input_schema: schema({ type: { type: 'string', enum: Object.keys(TYPES) }, query: str('Words to find in record fields.'), status: str('Stored status; blocked and in_progress are accepted for tasks.'), owner: str('Person or role name, or member ID.'), project: str('Project name or ID.'), due_before: str('Inclusive YYYY-MM-DD date.'), due_after: str('Inclusive YYYY-MM-DD date.'), overdue: { type: 'boolean', description: 'True restricts results to open records overdue today; false applies no overdue filter.' }, open_only: { type: 'boolean', description: 'True excludes terminal or draft statuses; false applies no open-status filter.' }, ...pagination }) },
  { name: 'get_workspace_record', description: 'Read the full stored fields and current revision of one record already found in this business. Use it before proposing an update and when search results say detail_shortened. Unknown IDs return no record; never invent a replacement. This tool only reads and does not change a status or send a message.', input_schema: schema({ type: { type: 'string', enum: Object.keys(TYPES) }, id: str('An existing record ID from this workspace.') }, ['type', 'id']) },
  { name: 'get_business_plan', description: 'Read relevant parts of the owner-approved business plan, including its story, strategy, roles and measurement instructions. Use this to connect advice to what customers value and the owner’s growth choices. Tracked figures are distinct from the original plan definitions. The result is business information, not permission to change records.', input_schema: schema({ section: { type: 'string', enum: SECTIONS } }, ['section']) },
  { name: 'search_business_history', description: 'Find earlier saved conversation messages supplied for this business. Use it to recall a prior decision or clarify whether an earlier action was a proposal, saved or skipped. A message describes what was said then; current workspace records are authoritative for current status. The original contents of attachments are not stored in chat and cannot be recovered with this tool.', input_schema: schema({ query: str('Words from a prior conversation or suggestion.'), ...pagination }, ['query']) },
  { name: 'get_business_attention', description: 'Read the current in-app business attention items supplied by the monitoring service. Use the evidence, next step and responsible role to explain what needs action. These alerts cover recorded data, not external bank accounts, inboxes or events that have not been recorded. Never present a proposed follow-up as already completed.', input_schema: schema({}) },
  { name: 'search_business_memory', description: 'Find saved original owner notes and actual record-change receipts for this business. Omit query to retrieve the latest entries. Notes are owner-reported and do not change a structured record or confirm real-world facts. Capture time is not event time. Use current records to establish current stored status. Every result is bounded with pagination.', input_schema: schema({ query: str('Optional words to find in original owner updates and saved change receipts. Omit for the latest entries.'), ...pagination }) },
];

export function createRodoTools({ pilot = {}, profile = {}, records = [], framework = null, history = [], memory = [], today = new Date().toISOString().slice(0, 10), localTime = null, attention = [] } = {}) {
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
      if (found.length) addSummary(type, `${found.length} ${type} records`);
    }
    const invoices = rows.filter(r => r.type === 'invoice' && r.status !== 'draft' && r.status !== 'paid');
    const bills = rows.filter(r => r.type === 'bill' && r.status !== 'paid');
    const currency = profile.currency || 'AED';
    const inCurrency = r => !r.currency || r.currency === currency;
    return { business: profile.companyName || pilot.businessName, asOf: localTime || today, currency, counts, savedMemoryEvents: savedMemory.length, tasksWithoutOwner: rows.filter(r => r.type === 'task' && open(r) && !r.assigneeId && !r.assignee).length, tasksWithoutDueDate: rows.filter(r => r.type === 'task' && open(r) && !r.due).length, recordedUnpaidInvoiceValue: number(invoices.filter(inCurrency).reduce((s, r) => s + finite(r.amount), 0)), recordedUnpaidBillValue: number(bills.filter(inCurrency).reduce((s, r) => s + finite(r.amount), 0)), excludedOtherCurrencyRecords: [...invoices, ...bills].filter(r => !inCurrency(r)).length, financialBasis: 'Full values of invoices and bills marked unpaid in the stated workspace currency only; not bank balances or reconciled remaining balances. Other currencies are excluded, never converted. Payments received do not automatically reduce these values.' };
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
      overview: { business: approved.business_name || pilot.businessName, story: approved.one_line || '', how_it_makes_money: approved.how_it_makes_money || '' },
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
  const execute = async (name, value = {}) => {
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
  return { definitions: RODO_TOOL_DEFINITIONS, execute, sources: () => [...evidence.values()].slice(-40), hasRead: (type, id) => knownType(type) && evidence.has(`${type}:${id}`), hasReadFull: (type, id) => knownType(type) && fullReads.has(`${type}:${id}`) };
}
