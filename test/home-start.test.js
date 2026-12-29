/* The home page's first screen (28 Dec 2026): describe the business there, carry the words into the chat, count each step. */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { buildReport } from '../server/analytics.js';
import { sanitizeEvent } from '../public/shared/telemetry-schema.js';

const read = f => fs.readFile(new URL(`../public/${f}`, import.meta.url), 'utf8');

test('the words typed on the home page never go into the address', async () => {
  const form = (await read('index.html')).match(/<form class="ask" id="hero-start"[\s\S]*?<\/form>/)[0];
  assert.doesNotMatch(form.match(/<textarea[^>]*>/)[0], /\sname=/);
  assert.match(form, /action="\/onboard"/);
});

test('home page and chat agree on where the words wait, and the chat never sends them by itself', async () => {
  const home = await read('assets/home-start.js'), chat = await read('app/assets/onboard.js');
  assert.match(home, /'bl_first_words'/); assert.match(chat, /'bl_first_words'/);
  const take = chat.match(/function takeFirstWords\(\) \{[\s\S]*?\n\}/)[0];
  assert.match(take, /answerDraft = words/); assert.doesNotMatch(take, /send\(|api\(/);
});

test('the first screen has ten messages, each with two lines, a sentence and a button, and none says free', async () => {
  const page = await read('index.html'), list = (await read('assets/home-start.js')).match(/const MESSAGES = \[([\s\S]*?)\n  \];/)[1];
  // The first is in the page itself, so it is there before the script and without it; the script comes back to it at the end.
  const first = page.match(/<h1 id="hero-title"[^>]*><span>(.*?)<\/span> <span>(.*?)<\/span><\/h1>\s*<p class="lead" id="hero-lead">(.*?)<\/p>[\s\S]*?<button[^>]*data-start><span>(.*?)<svg/).slice(1);
  const others = [...list.matchAll(/^ {4}\['(.*)', '(.*)', '(.*)', '(.*)'\],$/gm)].map(m => m.slice(1));
  assert.equal(others.length, 9); assert.match(list, /\n    FIRST,$/);
  for (const words of [first, ...others]) { assert.ok(words.every(w => w.trim()), words.join(' | ')); assert.doesNotMatch(words.join(' '), /\bfree\b/i); }
});

test('the answers in the page and in its search data are the same', async () => {
  const page = await read('index.html');
  const said = page.match(/<summary>How do I start\?<\/summary><p>(.*?)<\/p>/)[1];
  assert.ok(page.includes(`"text": "${said}"`));
});

test('the report counts from the home page to a ready workspace', () => {
  assert.deepEqual(sanitizeEvent({ e: 'click', p: 'home', l: 'start_rodo', s: 'top' }), { e: 'click', p: 'home', l: 'start_rodo', s: 'top' });
  assert.deepEqual(sanitizeEvent({ e: 'workspace_ready', p: 'onboard', words: 'private' }), { e: 'workspace_ready', p: 'onboard' });
  const v = n => String(n).repeat(32), ev = (n, e, p, x = {}) => ({ v: v(n), e, p, d: 'm', day: '2026-12-28', ...x });
  const go = n => [ev(n, 'page_view', 'home'), ev(n, 'click', 'home', { l: 'start_rodo' })];
  const r = buildReport([...go(1), ev(1, 'privacy_accepted', 'onboard'), ev(1, 'chat_message', 'onboard', { n: 1 }), ev(1, 'workspace_ready', 'onboard'),
    ...go(2), ev(2, 'start_full', 'onboard'), ev(3, 'page_view', 'home'), ev(4, 'privacy_accepted', 'onboard')], 7);
  assert.deepEqual(r.start.map(s => s.visits), [3, 2, 1, 1, 1]);
  assert.equal(r.startFull, 1);
});
