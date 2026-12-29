/* The look of the setup chat and Sign in (29 Dec 2026), the first part of public/app/assets/app-brand.css: white fluid
   glass, as on the website. It must never reach the workspace, and a field must never make an iPhone zoom in.
   Run: npm test */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { access, readFile } from 'node:fs/promises';

const at = path => new URL(`../public/${path}`, import.meta.url), read = path => readFile(at(path), 'utf8');
/* Every rule of a style sheet as [selector, declarations], in whatever @media it sits. */
const rules = css => [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, selector, body]) => [selector.trim(), body]);
/* A list of selectors, cut at the commas that are not inside brackets. */
const parts = selector => { const out = ['']; let depth = 0; for (const c of selector) { if (c === '(') depth++; if (c === ')') depth--; if (c === ',' && !depth) out.push(''); else out[out.length - 1] += c; } return out.map(s => s.trim()); };
const setup = async () => { const css = await read('app/assets/app-brand.css'), from = css.indexOf('@media screen{'), to = css.indexOf('/* ---------- The workspace ---------- */'); assert.ok(from > 0 && to > from, 'the two parts of the file are marked'); return rules(css.slice(from, to)); };

test('setup look: no rule reaches the workspace', async () => {
  const all = await setup();
  assert.ok(all.length > 200, `${all.length} rules read`);
  for (const [selector] of all) for (const one of parts(selector)) assert.match(one, /^body:not\(\.ws-mode,#_\)/, one);
});

test('setup look: the words in a field are never under 16px, or an iPhone zooms the page in', async () => {
  const site = rules(await read('assets/site.css')).filter(([s]) => /\.(form|ask)\b/.test(s));
  for (const [selector, body] of [...await setup(), ...site]) {
    if (!parts(selector).some(one => /(?:^|[\s>+~(,])(?:input|textarea|select)\b[^\s>+~]*$/.test(one.replace(/\)+$/, '')))) continue;
    const size = body.match(/font-size:(\d+)px/)?.[1] ?? body.match(/font:[^;]*?(\d+)px/)?.[1];
    if (size) assert.ok(Number(size) >= 16, `${selector}: ${size}px`);
  }
});

test('setup look: both pages have the black logo and the light in the buttons', async () => {
  for (const page of ['onboard.html', 'pilot.html']) {
    const html = await read(page);
    for (const file of ['bl-logo-black.webp', 'glass.js', 'app-brand.css']) assert.ok(html.includes(`/app/assets/${file}`), `${page} uses ${file}`);
  }
  await Promise.all(['app/assets/bl-logo-black.webp', 'app/assets/glass.js'].map(path => access(at(path))));
});
