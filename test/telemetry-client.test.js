/* Execute the real browser logger with local DOM/transport doubles. No network. */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';

let run = 0;
async function browserLogger(path, exercise) {
  const keys = ['window', 'document', 'location', 'navigator', 'localStorage', 'sessionStorage', 'matchMedia', 'addEventListener', 'fetch', 'crypto'];
  const original = new Map(keys.map(k => [k, Object.getOwnPropertyDescriptor(globalThis, k)]));
  const listeners = new Map(), clicks = new Map(), sent = [], storage = new Map();
  const listen = (where, name, fn) => { const key = `${where}:${name}`; if (!listeners.has(key)) listeners.set(key, []); listeners.get(key).push(fn); };
  const emit = (where, name, event = {}) => (listeners.get(`${where}:${name}`) || []).forEach(fn => fn(event));
  const win = {};
  const doc = { currentScript: { src: new URL('../public/shared/track.js', import.meta.url).href }, referrer: 'https://customer-private.example/secret-owner', readyState: 'complete', visibilityState: 'visible', documentElement: { scrollHeight: 1000 }, addEventListener: (name, fn) => listen('document', name, fn), querySelectorAll: () => [] };
  const globals = { window: win, document: doc, location: new URL(`https://example.test${path}`), navigator: { webdriver: false, sendBeacon: (url, blob) => { sent.push(blob); return true; } }, localStorage: { getItem: () => null }, sessionStorage: { getItem: k => storage.get(k), setItem: (k, v) => storage.set(k, v) }, matchMedia: () => ({ matches: false }), addEventListener: (name, fn) => listen('window', name, fn), fetch: async (url, options) => { sent.push(new Blob([options.body])); return { ok: true }; }, crypto: webcrypto };
  for (const [key, value] of Object.entries(globals)) Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  try {
    await import(`../public/shared/track.js?telemetry-case=${++run}`);
    await win.blTelemetryReady;
    await exercise({ window: win, emit, listeners, doc });
    emit('window', 'pagehide');
    const payload = (await Promise.all(sent.map(b => b.text()))).map(s => JSON.parse(s));
    return { payload, listeners };
  } finally { for (const key of keys) { const descriptor = original.get(key); if (descriptor) Object.defineProperty(globalThis, key, descriptor); else delete globalThis[key]; } }
}

test('private page never collects DOM labels, errors, query values or business fields', async () => {
  const secret = 'Layla Cedar Fitouts disputed project';
  const { payload, listeners } = await browserLogger('/pilot/secret-business?utm_source=private-customer', async ({ window, emit }) => {
    assert.equal(typeof window.blLog, 'function');
    window.blLog('ws_view', { s: 'tasks', l: secret, business: secret });
    window.blLog('ws_record_saved', { s: secret, l: secret, n: 971501234567 });
    window.blLog('click', { l: secret, s: secret });
    window.blLog('api_error', { l: secret, s: secret });
    emit('window', 'error', { message: secret });
  });
  const events = payload.flatMap(p => p.events);
  assert.equal(listeners.has('document:click'), false);
  assert.ok(events.some(e => e.e === 'ws_view' && e.s === 'tasks'));
  assert.ok(events.some(e => e.e === 'js_error'));
  assert.ok(events.every(e => e.p === 'pilot'));
  assert.ok(payload.every(p => /^[a-f0-9]{32}$/.test(p.v)));
  assert.ok(!JSON.stringify(payload).includes('Layla'));
  assert.ok(!JSON.stringify(payload).includes('secret-business'));
  assert.ok(!JSON.stringify(payload).includes('private-customer'));
  assert.ok(!JSON.stringify(payload).includes('customer-private'));
});

test('public clicks use a fixed action ID and never the displayed text or aria label', async () => {
  const secret = 'Owner Layla confidential project';
  const { payload } = await browserLogger('/?utm_source=private-campaign-name', async ({ emit }) => {
    const el = { id: '', textContent: secret, dataset: { track: secret }, getAttribute: key => key === 'href' ? '/start' : secret,
      matches: selector => selector === 'a[href]', closest: selector => selector === 'section[id]' ? { id: 'top' } : null };
    emit('document', 'click', { target: { closest: () => el } });
  });
  const events = payload.flatMap(p => p.events);
  assert.deepEqual(events.find(e => e.e === 'click'), { e: 'click', p: 'home', l: 'request_plan', s: 'top' });
  assert.deepEqual(events.find(e => e.e === 'page_view'), { e: 'page_view', p: 'home', l: 'referral' });
  assert.ok(!JSON.stringify(payload).includes(secret));
  assert.ok(!JSON.stringify(payload).includes('private-campaign'));
});

test('invitation start pages disable automatic click and referral collection', async () => {
  const { payload, listeners } = await browserLogger('/start?code=PRIVATE-CODE', async ({ window }) => window.blLog('code_redeemed'));
  assert.equal(listeners.has('document:click'), false);
  const view = payload.flatMap(p => p.events).find(e => e.e === 'page_view');
  assert.deepEqual(view, { e: 'page_view', p: 'start' });
  assert.ok(!JSON.stringify(payload).includes('PRIVATE-CODE'));
});
