import test from 'node:test';
import assert from 'node:assert/strict';
import { validProfile } from '../server/workspace.js';

test('Settings → Choose your BaseLattice: a known character or null (follow BaseLattice)', () => {
  for (const c of ['classic', 'christmas', 'squishy', 'cupcake']) assert.equal(validProfile({ rodoCharacter: c }, true).rodoCharacter, c);
  assert.equal(validProfile({ rodoCharacter: null }, true).rodoCharacter, null);
  for (const bad of ['pirate', '', 3, true]) assert.throws(() => validProfile({ rodoCharacter: bad }, true));
});
