/* Pure Memory read-model coverage for fact provenance and native source links. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { businessMemory } from '../server/business-memory.js';

test('Memory searches actual fact text and keeps status, kind and event dates distinct', () => {
  const fact = { type: 'fact', id: 'payment-check', text: 'Clinic payment release date remains uncertain', kind: 'estimate', state: 'confirmed', source_kind: 'document', source_ref: 'Owner supplied schedule', event_on: '2026-11-15', received_at: '2026-11-20T12:00:00Z', confirmed_at: '2026-12-01T10:00:00Z', check_by: '2026-12-05', updated_at: '2026-12-10T09:00:00Z', revision: 3 };
  const result = businessMemory({ today: '2026-12-10', query: 'clinic uncertain', records: [fact] });
  assert.equal(result.total, 1);
  const item = result.items[0];
  assert.equal(item.title, fact.text); assert.match(item.text, /Clinic payment release date remains uncertain/);
  assert.equal(item.factKind, 'estimate'); assert.equal(item.factState, 'confirmed'); assert.equal(item.truthStatus, 'confirmed');
  assert.equal(item.source, 'workspace'); assert.equal(item.sourceKind, 'document'); assert.equal(item.sourceRef, fact.source_ref);
  assert.equal(item.capturedAt, fact.updated_at); assert.equal(item.occurredAt, fact.event_on);
  assert.equal(item.receivedAt, fact.received_at); assert.equal(item.confirmedAt, fact.confirmed_at); assert.equal(item.checkBy, fact.check_by);
  assert.equal(item.stale, true); assert.match(item.text, /Kind: estimate/); assert.match(item.text, /Status: Owner checked/);
  assert.match(item.text, /due for a check/); assert.match(item.text, /not independent verification/);
  assert.equal(item.href, '#facts?fact=payment-check');
  assert.match(result.coverage.basis, /not independent confirmation/);
});

test('unreviewed and replaced facts retain their states and never acquire an event date from review time', () => {
  const records = [
    { type: 'fact', id: 'assumption', text: 'BaseLattice suspects a recurring delay', kind: 'assumption', state: 'candidate', source_kind: 'rodo', received_at: '2026-12-09T09:00:00Z', updated_at: '2026-12-10T09:00:00Z' },
    { type: 'fact', id: 'replaced', text: 'An earlier owner estimate', kind: 'estimate', state: 'superseded', check_by: '2026-01-01', confirmed_at: '2026-12-01T09:00:00Z' },
  ];
  const items = businessMemory({ today: '2026-12-10', records }).items;
  const candidate = items.find(item => item.recordId === 'assumption');
  assert.equal(candidate.factKind, 'assumption'); assert.equal(candidate.truthStatus, 'candidate');
  assert.equal(candidate.sourceKind, 'rodo'); assert.equal(candidate.occurredAt, null); assert.equal(candidate.confirmedAt, null);
  assert.match(candidate.text, /Status: Not checked/);
  const replaced = items.find(item => item.recordId === 'replaced');
  assert.equal(replaced.truthStatus, 'superseded'); assert.equal(replaced.stale, false); assert.equal(replaced.occurredAt, null);
});

test('fact and decision records and change receipts link to their native detail routes', () => {
  const records = [{ type: 'fact', id: 'fact 1', text: 'Owner statement', state: 'owner_reported' }, { type: 'decision', id: 'decision 1', title: 'Review supplier timing', status: 'open' }];
  const events = records.map((record, i) => ({ id: `receipt-${i}`, kind: 'record_change', title: 'Saved change', text: 'Original change', recordType: record.type, recordId: record.id, truthStatus: 'recorded_action', capturedAt: '2026-12-10T10:00:00Z', occurredAt: null }));
  const items = businessMemory({ records, events }).items;
  for (const item of items) assert.equal(item.href, item.recordType === 'fact' ? '#facts?fact=fact%201' : '#decisions?id=decision%201');
  assert.ok(items.filter(item => item.kind === 'record_change').every(item => item.truthStatus === 'recorded_action' && item.occurredAt === null));
});
