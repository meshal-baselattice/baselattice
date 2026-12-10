/* Read model only. No model-generated claim becomes a confirmed business fact.
   Dates name capture/update times; absent real-world event dates remain null. */
const ROUTES = { member: 'team', project: 'projects', task: 'tasks', invoice: 'money-in', bill: 'money-out', entry: 'pnl', customer: 'customers', supplier: 'suppliers', sales_order: 'sales-orders', purchase_order: 'purchase-orders', receipt: 'receipts', product: 'products', contract: 'contracts', reminder: 'reminders', risk: 'risks' };
const title = r => r.title || r.name || r.number || r.customer || r.supplier || r.category || (r.type === 'fact' && r.text) || r.type;
const recordHref = (type, id) => type === 'fact' ? `#facts?fact=${encodeURIComponent(id)}` : type === 'decision' ? `#decisions?id=${encodeURIComponent(id)}` : `#${ROUTES[type] || 'workspace'}?record=${encodeURIComponent(id)}`;
const FACT_LABELS = { candidate: 'Not checked', owner_reported: 'Owner reported', source_reported: 'Source reported', confirmed: 'Owner checked', disputed: 'Conflicting', superseded: 'Replaced', rejected: 'Rejected' };
function factDetails(record, today) {
  const factState = record.state || 'candidate';
  const stale = !['superseded', 'rejected'].includes(factState) && Boolean(record.check_by && record.check_by < today);
  return {
    factKind: record.kind || 'statement', factState, sourceKind: record.source_kind || null, sourceRef: record.source_ref || null,
    receivedAt: record.received_at || null, confirmedAt: record.confirmed_at || null, checkBy: record.check_by || null, stale,
    truthStatus: factState, occurredAt: record.event_on || null,
    text: [record.text, `Kind: ${record.kind || 'statement'}`, `Status: ${FACT_LABELS[factState] || factState}`,
      record.source_kind && `Source: ${record.source_kind}${record.source_ref ? ` (${record.source_ref})` : ''}`,
      !record.source_kind && record.source_ref && `Source: ${record.source_ref}`,
      record.event_on && `Reported event date ${record.event_on}`, record.received_at && `Received ${record.received_at}`,
      record.confirmed_at && `Owner reviewed ${record.confirmed_at}`,
      record.check_by && `Check again by ${record.check_by}${stale ? ' (due for a check)' : ''}`,
      'Stored status and owner review are not independent verification.',
    ].filter(Boolean).join(' · ').slice(0, 2400),
  };
}
const norm = x => String(x ?? '').normalize('NFKC').toLocaleLowerCase();
export function businessMemory({ events = [], records = [], messages = [], query = '', cursor = 0, limit = 30, today = new Date().toISOString().slice(0, 10) } = {}) {
  const notes = events.map(({ fingerprint, ...item }) => ({ ...item, ...(item.recordType && (ROUTES[item.recordType] || ['fact', 'decision'].includes(item.recordType)) && { href: recordHref(item.recordType, item.recordId) }) }));
  const facts = records.filter(r => !r.deleting).map(r => ({
    id: `record-${r.type}-${r.id}`, kind: 'record', title: String(title(r)),
    text: [r.type.replaceAll('_', ' '), r.status, r.amount !== undefined && r.amount !== null ? `${r.currency || ''} ${r.amount}`.trim() : null, r.due ? `Due ${r.due}` : null, r.notes || r.note].filter(Boolean).join(' · ').slice(0, 2400),
    capturedAt: r.updated_at || r.created_at || null, occurredAt: null, source: 'workspace', truthStatus: r.source === 'plan' ? 'planned' : 'owner_reported',
    href: recordHref(r.type, r.id), recordType: r.type, recordId: r.id, revision: r.revision || 0,
    ...(r.type === 'fact' && factDetails(r, today)),
  }));
  const conversations = messages.filter(m => m.content && m.kind !== 'planning').map(m => ({ id: `chat-${m.key || m.sk}`, kind: m.role === 'user' ? 'conversation' : 'response', title: m.role === 'user' ? 'Your message to Rodo' : 'Rodo response', text: String(m.content).slice(0, 4000), capturedAt: m.created_at || null, occurredAt: null, source: 'rodo', truthStatus: m.role === 'user' ? 'owner_reported' : 'ai_generated', href: '#rodo' }));
  const words = norm(query).split(/\s+/).filter(Boolean);
  const all = [...notes, ...facts, ...conversations].filter(v => words.every(w => norm([v.title, v.text, v.kind, v.source].join(' ')).includes(w))).sort((a, b) => String(b.capturedAt || '').localeCompare(String(a.capturedAt || '')) || a.id.localeCompare(b.id));
  const items = all.slice(cursor, cursor + limit);
  const lastRecord = records.reduce((last, r) => String(r.updated_at || r.created_at || '') > last ? String(r.updated_at || r.created_at || '') : last, '');
  return { items, total: all.length, nextCursor: cursor + items.length < all.length ? String(cursor + items.length) : null,
    coverage: { checkedOn: today, recordCount: records.filter(r => !r.deleting).length, savedEventCount: events.length, recentConversationCount: messages.length, lastRecordUpdate: lastRecord || null, connectedSources: [], basis: 'Saved notes, current workspace records and the latest 300 Rodo messages. Record update dates are not independent confirmation of business events. No bank, inbox or external system is connected by this view.' } };
}
