/* Which Rodo the app shows: the character and colour chosen on the admin's "Rodo" tab, or the
   character the workspace picked in Settings → Choose your Rodo (the server decides which).
   Loaded first in <head>, before any Rodo picture, so he never appears in the wrong look:
     1. uses the theme remembered from the last visit (localStorage) straight away;
     2. swaps every Rodo picture as it is added to the page (the HD picture → the theme's live
        picture, the portrait → the theme's portrait), including the loader written into the HTML;
     3. asks the server for the current theme; if it changed, loads the new picture first, then
        swaps the pictures and tells rodo-live.js ('rodo-theme' event) to rebuild the live Rodo.
   window.RodoTheme.get() gives { character, art, color, live, portrait } for rodo-live.js.
   Server side: GET /api/pilot/rodo-theme in server/onboarding.js. */
(() => {
  const KEY = 'rodo-theme', AT = '/app/assets/';
  const DEFAULT = { v: 0, character: 'classic', art: 'hd', color: null, live: AT + 'rodo-satchel-live.webp', portrait: AT + 'rodo-satchel.webp' };
  const valid = t => t && typeof t.live === 'string' && typeof t.portrait === 'string' && typeof t.art === 'string' && /^\/(app\/assets|api\/pilot\/rodo-pic)\//.test(t.live) && /^\/(app\/assets|api\/pilot\/rodo-pic)\//.test(t.portrait);
  let theme = DEFAULT;
  try { const t = JSON.parse(localStorage.getItem(KEY)); if (valid(t)) theme = t; } catch (err) { /* private mode: use the default */ }

  // Which kind of Rodo picture an element shows: 'live' (the HD picture) or 'portrait' (the small one).
  const kindOf = el => el.dataset.rodoPic || (el.getAttribute('src') === DEFAULT.live || el.getAttribute('href') === DEFAULT.live ? 'live'
    : el.getAttribute('src') === DEFAULT.portrait ? 'portrait' : null);
  function fix(el) {
    if (el.closest('.rodo-char')) return;     // inside a live Rodo: rodo-live.js gives him his picture
    if (el.hasAttribute('data-rodo-fixed')) return;   // a picture of one particular Rodo (Settings → Choose your Rodo)
    const kind = kindOf(el); if (!kind) return;
    el.dataset.rodoPic = kind;
    const want = theme[kind], attr = el.tagName === 'LINK' ? 'href' : 'src';
    if (el.getAttribute(attr) !== want) el.setAttribute(attr, want);
  }
  const SEL = `img[data-rodo-pic], img[src="${DEFAULT.live}"], img[src="${DEFAULT.portrait}"], link[rel="preload"][href="${DEFAULT.live}"]`;
  const scan = root => { if (root.matches?.(SEL)) fix(root); root.querySelectorAll?.(SEL).forEach(fix); };
  new MutationObserver(list => { for (const m of list) m.addedNodes.forEach(n => n.nodeType === 1 && scan(n)); })
    .observe(document.documentElement, { childList: true, subtree: true });
  scan(document.documentElement);

  // A stored picture that is gone (replaced long ago): fall back to the plain Rodo.
  addEventListener('error', e => {
    const el = e.target;
    if (el?.tagName !== 'IMG' || !el.dataset?.rodoPic || theme === DEFAULT) return;
    try { localStorage.removeItem(KEY); } catch (err) {}
    use(DEFAULT);
  }, true);

  function use(next) {
    theme = next;
    document.querySelectorAll('img[data-rodo-pic], link[data-rodo-pic]').forEach(fix);
    dispatchEvent(new CustomEvent('rodo-theme', { detail: theme }));
  }

  // refresh(): ask again, e.g. after the owner picks a Rodo in Settings. Resolves once he has changed.
  const load = () => fetch('/api/pilot/rodo-theme', { credentials: 'same-origin', cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).then(async t => {
    if (!valid(t)) return;
    const next = { v: t.v, character: t.character, art: t.art, color: t.color || null, live: t.live, portrait: t.portrait };
    try { localStorage.setItem(KEY, JSON.stringify(next)); } catch (err) {}
    if (next.live === theme.live && next.portrait === theme.portrait && next.art === theme.art && next.color === theme.color) return;
    // Load the new picture before showing it, so Rodo is never blank while he changes.
    const im = new Image(); im.src = next.live;
    try { await im.decode(); } catch (err) { return; }
    use(next);
  }).catch(() => { /* offline: keep the remembered theme */ });
  window.RodoTheme = { get: () => theme, refresh: load };
  load();
})();
