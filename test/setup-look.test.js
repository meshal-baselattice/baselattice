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

test('setup look: both pages have the logo and the light in the buttons', async () => {
  for (const page of ['onboard.html', 'pilot.html']) {
    const html = await read(page);
    for (const file of ['bl-logo-orbitron.png', 'glass.js', 'app-brand.css']) assert.ok(html.includes(`/app/assets/${file}`), `${page} uses ${file}`);
  }
  await Promise.all(['app/assets/bl-logo-orbitron.png', 'app/assets/glass.js'].map(path => access(at(path))));
});

test('setup look: black, white and grey only, and red for a mistake', async () => {
  for (const [selector, body] of await setup()) {
    for (const [, hex] of body.replaceAll('#b3261e', '').matchAll(/#([0-9a-f]{6}|[0-9a-f]{3})\b/g)) { const [r, g, b] = hex.length === 6 ? hex.match(/../g) : hex; assert.ok(r === g && g === b, `${selector}: #${hex}`); }
    for (const [all, r, g, b] of body.matchAll(/rgba?\((\d+),\s*(\d+),\s*(\d+)/g)) assert.ok(r === g && g === b, `${selector}: ${all}`);
  }
});

test('setup look: a message of the page sits in the middle, and a failed passkey is said on both sign-in forms', async () => {
  const message = (await setup()).find(([s]) => s.endsWith('.narrow.card>.msg'));
  assert.match(message?.[1] || '', /margin:\d+px auto 0!important/);
  const pilot = await read('app/assets/pilot.js'), passkey = pilot.slice(pilot.indexOf('async function passkeySignIn'));
  assert.match(passkey.slice(0, 300), /\$\('login-error'\) \|\| \$\('email-error'\)/); // /pilot opens on the email form, which has no login-error
});

const sheets = ['workspace', 'made', 'wholesale', 'ws-shell'].map(name => `app/assets/${name}.css`);
test('workspace look: the old burgundy and violet are gone, and an owner who chose Green keeps it', async () => {
  const brand = await read('app/assets/app-brand.css');
  const all = [...await Promise.all(sheets.map(read)), brand.slice(brand.indexOf('/* ---------- The workspace ---------- */'))].join('\n');
  for (const old of ['#7a0f2e', '#b0305a', '#6d4ae8', '#8b3fd0']) assert.ok(!all.toLowerCase().includes(old), old);
  for (const accent of ['green', 'blue', 'orange', 'purple']) assert.ok(all.includes(`.ws[data-theme="light"][data-accent="${accent}"]`), accent);
});

test('workspace look: the menu\'s dimming never lies over a form', async () => {
  for (const [selector] of rules(await read('app/assets/ws-shell.css'))) for (const one of parts(selector)) if (one.includes('.ws-scrim')) assert.match(one, /\.ws-app > \.ws-scrim/, one);
});

test('email look: black, white and grey only, and both logos exist on the main site', async () => {
  const mail = await readFile(new URL('../server/mail.js', import.meta.url), 'utf8');
  for (const [, hex] of mail.matchAll(/#([0-9a-f]{6})\b/gi)) { const n = hex.match(/../g).map(x => parseInt(x, 16)); assert.ok(Math.max(...n) - Math.min(...n) <= 6, `#${hex}`); }
  const logo = mail.match(/const LOGO = 'https:\/\/baselattice\.com\/([^']+)'/)[1];
  await Promise.all([`${logo}.png`, `${logo}-dark.png`].map(path => access(at(path))));
});

test('admin and students look: black, white and grey only, red for a problem, and every logo file is there', async () => {
  const REDS = new Set(['b3261e', 'fbe9e7', 'e3b9b5', 'c0392b', 'fbecea', '8e2418']);
  for (const app of ['admin', 'students']) {
    const css = await read(`${app}/assets/${app}.css`);
    for (const [, hex] of css.matchAll(/#([0-9a-f]{6})\b/gi)) {
      const c = [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16));
      assert.ok(REDS.has(hex.toLowerCase()) || Math.max(...c) === Math.min(...c), `${app}.css has the colour #${hex}`);
    }
    const page = await read(`${app}.html`) + await read(`${app}/assets/${app}.js`);
    assert.doesNotMatch(page, /bl-wordmark|bl-b-/, `${app}: the old logo`);
    for (const [, file] of (page + css.replace(/url\((orbitron[^)]+)\)/g, `/${app}/assets/$1"`)).matchAll(new RegExp(`/${app}/assets/([\\w-]+\\.(?:png|svg|woff2))`, 'g')))
      assert.ok((await read(`${app}/assets/${file}`)).length, `${app}/assets/${file}`);
  }
});

test('team, sample and story look: black, white and grey only, red for a problem, and the logo in Orbitron', async () => {
  const pages = { 'team.html': ['app/assets/team.css', 'app/assets/team.js'], 'sample.html': ['assets/sample.css', 'assets/business-case.css'], 'story.html': ['assets/sample.css', 'assets/story.css', 'assets/story.js'] };
  for (const [page, files] of Object.entries(pages)) {
    const html = await read(page);
    assert.doesNotMatch(html, /bl-wordmark/, `${page}: the old logo`);
    assert.match(html, /bl-logo-orbitron\.png|<span class="logo">BaseLattice<\/span>/, `${page}: the logo`);
    for (const file of files) for (const [, hex] of (await read(file)).replaceAll('#b3261e', '').matchAll(/#([0-9a-f]{6}|[0-9a-f]{3})\b/gi)) {
      const [r, g, b] = hex.length === 6 ? hex.match(/../g) : hex;
      assert.ok(r === g && g === b, `${file} has the colour #${hex}`);
    }
  }
});

test('story look: the drawings are dark on their white card', async () => {
  const js = await read('assets/story.js');
  for (const name of ['G', 'W']) assert.match(js, new RegExp(`\\b${name} = '#111'`));
  assert.doesNotMatch(js, /#f5f5f5/);
});
