/* Optional conversion tags cannot receive arbitrary caller parameters. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import vm from 'node:vm';
const source = await fs.readFile(new URL('../public/assets/consent.js', import.meta.url), 'utf8');
async function consentAt(path) {
  const scripts = [], ownLog = [];
  const window = { dataLayer: [], blLog: (...args) => ownLog.push(args) };
  const context = { window, location: new URL(`https://example.test${path}`), URLSearchParams, localStorage: { getItem: () => 'yes', setItem() {} }, document: { head: { appendChild: el => scripts.push(el.src) }, createElement: () => ({}), addEventListener() {}, readyState: 'complete' }, fetch: async () => ({ ok: true, json: async () => ({ gtmId: 'GTM-SYNTHETIC', metaPixelId: '12345' }) }), setTimeout: fn => fn() };
  vm.runInNewContext(source, context);
  for (let i = 0; i < 5; i++) await Promise.resolve();
  return { window, scripts, ownLog };
}

test('accepted public tags receive only registered event names and no business parameters', async () => {
  const { window, scripts } = await consentAt('/start');
  assert.equal(scripts.length, 2, 'scripts are mocked, never fetched');
  await window.blTrack('lead_submitted', { email: 'owner@example.com', note: 'Private invoice', sector: 'Private business type', event: 'override' });
  await window.blTrack('private_event', { business: 'Cedar Fitouts' });
  const conversions = window.dataLayer.filter(x => x.event && x.event !== 'gtm.js');
  assert.equal(conversions.length, 1);
  assert.deepEqual(JSON.parse(JSON.stringify(conversions[0])), { event: 'lead_submitted' });
  assert.ok(!JSON.stringify(window.dataLayer).includes('Private'));
  assert.ok(!JSON.stringify(window.fbq.queue).includes('owner@example.com'));
  assert.ok(!JSON.stringify(window.fbq.queue).includes('Cedar'));
});

test('an invitation URL never loads optional tags even with an existing accepted choice', async () => {
  const { window, scripts } = await consentAt('/start?code=SYNTHETIC-PRIVATE');
  assert.equal(scripts.length, 0);
  await window.blTrack('code_redeemed', { code: 'SYNTHETIC-PRIVATE' });
  assert.equal(window.dataLayer.some(x => x.event === 'code_redeemed'), false);
});
