/* The home page (28 Dec 2026): say what BaseLattice does, describe the business there, carry the words into the chat, count each step. */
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

test('the first screen says what BaseLattice does and what it costs, in the page itself, and Start has the same words everywhere', async () => {
  const page = await read('index.html'), first = page.match(/<section class="hero wrap" id="top"[\s\S]*?<\/section>/)[0];
  assert.match(first, /<h1 id="hero-title">Describe your business\.<br> <span>We build the system it&nbsp;runs&nbsp;on\.<\/span><\/h1>/);
  assert.match(first, /Free during early access\. No card\./);
  assert.doesNotMatch(await read('assets/home-start.js'), /hero-title/); // it never waits for a script
  const starts = [...page.matchAll(/<(a|button)[^>]*(?:href="\/onboard\?start=1"|data-start)[^>]*>(.*?)<\/\1>/g)].map(m => m[2].replace(/<svg[\s\S]*<\/svg>|<\/?span>/g, ''));
  assert.deepEqual(starts, Array(4).fill('Start with BaseLattice')); // header, first screen, after the messages, phone bar
});

test('the ten messages are further down, each with two lines and a sentence', async () => {
  const page = await read('index.html'), list = (await read('assets/home-start.js')).match(/const MESSAGES = \[([\s\S]*?)\n  \];/)[1];
  // The first is in the page itself, so it is there without the script; the script comes back to it at the end.
  const first = page.match(/<h2 id="say-title"[^>]*><span>(.*?)<\/span> <span>(.*?)<\/span><\/h2>\s*<p class="lead" id="say-lead">(.*?)<\/p>/).slice(1);
  const others = [...list.matchAll(/^ {4}\['(.*)', '(.*)', '(.*)'\],$/gm)].map(m => m.slice(1));
  assert.equal(others.length, 9); assert.match(list, /\n    FIRST,$/);
  for (const words of [first, ...others]) assert.ok(words.length === 3 && words.every(w => w.trim()), words.join(' | '));
  assert.ok(page.indexOf('id="say"') > page.indexOf('id="examples"'));
});

test('the answers in the page and in its search data are the same', async () => {
  const page = await read('index.html');
  for (const q of ['How do I start?', 'How much does it cost?']) {
    const said = page.split(`<summary>${q}</summary><p>`)[1].split(/<\/p>| <a /)[0];
    assert.ok(said.length > 40 && page.includes(`"text": "${said}`), q);
  }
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

test('the website is black, white and grey: no colour in its styles, buttons, typing or ring', async () => {
  for (const file of ['site.css', 'site.js', 'home-start.js', 'magic-round.js']) {
    const text = (await read(`assets/${file}`)).replaceAll('#b3261e', ''); // the red of a mistake in a form
    for (const [, hex] of text.matchAll(/#([0-9a-f]{6}|[0-9a-f]{3,4})\b(?=[;,)}'\s])/g)) {
      const [r, g, b] = hex.length === 6 ? hex.match(/../g) : hex;
      assert.ok(r === g && g === b, `${file}: #${hex}`);
    }
    for (const [all, r, g, b] of text.matchAll(/rgba?\((\d+),\s*(\d+),\s*(\d+)/g)) assert.ok(r === g && g === b, `${file}: ${all}`);
  }
});
