import test from 'node:test';
import assert from 'node:assert/strict';
import { guessRole } from '../server/pilot.js';

const roles = [{ role: 'Owner' }, { role: 'Sales lead' }, { role: 'Accountant' }, { role: 'Head technician' }];

test('pilot actions get the role named first in each workflow step', () => {
  assert.equal(guessRole('Sales lead fills a one-page change note', roles), 'Sales lead');
  assert.equal(guessRole('Accountant updates the sheet, then tells the owner', roles), 'Accountant');
  assert.equal(guessRole('Each week the accountant flags gaps to the owner', roles), 'Accountant');
  assert.equal(guessRole('Customer signs and returns it within 48 hours', roles), '');
  assert.equal(guessRole('Owner approves', []), '');
});
