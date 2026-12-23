/* Rodo's look (19 Dec 2026): Rodo is the magic round everywhere, the same as the iPhone app and the
   website, so there is no character or colour to choose any more (the pickers in Settings, Delivery &
   data and Admin are gone). Loaded first in <head>, this only makes sure no old character picture
   shows: any img or preload of /app/assets/rodo-*.webp becomes the round (rodo-round.svg, or the
   small ring for small places). The server's GET /api/pilot/rodo-theme is no longer asked.
   window.RodoTheme keeps its shape for older callers: get() and refresh(). */
(() => {
  const AT = '/app/assets/', ROUND = AT + 'rodo-round.svg', SMALL = AT + 'rodo-round-small.svg';
  const THEME = Object.freeze({ v: 0, character: 'round', art: 'round', color: null, live: ROUND, portrait: SMALL });
  try { localStorage.removeItem('rodo-theme'); } catch (err) { /* private mode */ }

  const OLD = /\/app\/assets\/rodo-(?!round)[a-z0-9-]*\.webp(\?.*)?$|\/api\/pilot\/rodo-pic\//;
  function fix(el) {
    const attr = el.tagName === 'LINK' ? 'href' : 'src', v = el.getAttribute(attr);
    if (!v || !OLD.test(v)) return;
    const small = el.tagName === 'IMG' && Number(el.getAttribute('height') || 0) > 0 && Number(el.getAttribute('height')) < 64;
    el.setAttribute(attr, small ? SMALL : ROUND);
  }
  const SEL = 'img[src*="/rodo-"], link[rel="preload"][href*="/rodo-"]';
  const scan = root => { if (root.matches?.(SEL)) fix(root); root.querySelectorAll?.(SEL).forEach(fix); };
  new MutationObserver(list => { for (const m of list) m.addedNodes.forEach(n => n.nodeType === 1 && scan(n)); })
    .observe(document.documentElement, { childList: true, subtree: true });
  scan(document.documentElement);

  // A workspace page opens with the business's own logo when this browser has seen it (workspace.js keeps it).
  try {
    const slug = /^\/pilot\/([^/]+)/.exec(location.pathname)?.[1], own = slug && JSON.parse(localStorage.getItem(`bl-ws-logo:${slug}`) || 'null');
    if (own?.src && /^data:image\/(png|jpeg|webp);base64,/.test(own.src)) {
      const swap = () => { const img = document.querySelector('.pilot-nav .logo'); if (!img || img.dataset.own) return !!img; img.dataset.own = '1'; img.src = own.src; img.alt = own.name || ''; img.removeAttribute('width'); img.removeAttribute('height'); img.classList.add('logo-own'); return true; };
      if (!swap()) { const mo = new MutationObserver(() => { if (swap()) mo.disconnect(); }); mo.observe(document.documentElement, { childList: true, subtree: true }); }
    }
  } catch (err) { /* private mode: BaseLattice's logo stays */ }

  window.RodoTheme = { get: () => THEME, refresh: () => Promise.resolve() };
})();
