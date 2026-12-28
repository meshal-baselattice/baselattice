import test from 'node:test';
import assert from 'node:assert/strict';
import { waNumber, draftsOf } from '../server/assistant.js';

test('WhatsApp numbers: local numbers get the country of the workspace currency', () => {
  assert.equal(waNumber('5555 1234', 'QAR'), '97455551234');
  assert.equal(waNumber('050 123 4567', 'AED'), '971501234567');
  assert.equal(waNumber('+974 5555-1234', 'AED'), '97455551234');
  assert.equal(waNumber('00971501234567', 'QAR'), '971501234567');
  assert.equal(waNumber('97455551234', 'QAR'), '97455551234');
  assert.equal(waNumber('', 'QAR'), null);
  assert.equal(waNumber('123', 'QAR'), null);
});

test('BaseLattice drafts take the phone from the saved record, never from the model', () => {
  const records = [
    { type: 'customer', id: 'c1', name: 'Lulu Hypermarket Qatar', phone: '5555 1234', email: 'buyer@lulu.example' },
    { type: 'customer', id: 'c2', name: 'Virgin Megastore Doha', phone: null },
  ];
  const out = draftsOf([
    { channel: 'whatsapp', to: 'lulu hypermarket qatar', text: 'Hello, call me on +1 555 0000' },
    { channel: 'whatsapp', to: 'Virgin', text: 'Hi Virgin' },
    { channel: 'whatsapp', to: 'Unknown Shop', text: 'Hi' },
    { channel: 'whatsapp', to: 'Lulu', text: '' },
  ], records, { currency: 'QAR' });
  assert.equal(out.length, 3);
  assert.deepEqual(out[0], { channel: 'whatsapp', to: 'Lulu Hypermarket Qatar', type: 'customer', id: 'c1', phone: '97455551234', email: 'buyer@lulu.example', text: 'Hello, call me on +1 555 0000' });
  assert.equal(out[1].to, 'Virgin Megastore Doha');
  assert.equal(out[1].phone, null);
  assert.equal(out[2].id, null);
  assert.equal(out[2].phone, null);
  assert.deepEqual(draftsOf(undefined, records), []);
});
