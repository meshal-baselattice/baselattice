/* Page text from the admin's "Page text" tab.
   The admin downloads every piece of text on the pages as a CSV, rewrites what they like, uploads it and
   publishes. This script swaps the published wording in as the page loads (and when scripts add text
   later), matching on the original text. Only text changes: no markup, links or layout.
   Loaded early in <head>. Shared file: copied into each app's asset folder when that app deploys. */
(() => {
  const CACHE = 'bl-text', PREVIEW = 'bl-text-preview';
  const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEXTAREA', 'TEMPLATE', 'svg']);
  const ATTRS = ['placeholder', 'aria-label', 'title', 'alt'];
  const norm = s => String(s || '').replace(/\s+/g, ' ').trim();
  let map = {};
  let seenAny = false;  // nothing to swap until some wording has been published
  const seen = new WeakMap();   // node -> { text: original, applied: what we wrote }
  const BRAND_RUN = '[data-rodo-word-run]';
  // Font decoration keeps complete copy keys, even when the character name is styled.
  document.addEventListener('rodo:word-run', event => {
    const { source, run } = event.detail || {};
    if (source && run) seen.set(run, seen.get(source) || { text: source.nodeValue, applied: null });
  });

  // A preview link (?text-preview=…) shows the uploaded, unpublished wording for this browser tab only.
  let preview = null;
  try {
    const q = new URLSearchParams(location.search).get('text-preview');
    if (q === 'off') sessionStorage.removeItem(PREVIEW);
    else if (q) sessionStorage.setItem(PREVIEW, q);
    preview = sessionStorage.getItem(PREVIEW);
  } catch { /* storage blocked */ }

  function swap(current, store) {
    // Text set by the page itself since our last change is the new original.
    let s = store();
    if (!s || current !== (s.applied ?? s.text)) s = { text: current, applied: null };
    const key = norm(s.text), want = key && Object.prototype.hasOwnProperty.call(map, key) ? map[key] : null;
    let next = s.text;
    if (want !== null) { const lead = s.text.match(/^\s*/)[0], trail = s.text.match(/\s*$/)[0]; next = lead + want + trail; s.applied = next; }
    else s.applied = null;
    return [s, next];
  }
  function text(node) {
    const p = node.parentNode;
    if (!p || SKIP.has(p.nodeName) || p.closest?.(`svg,[contenteditable],[data-text-keep],${BRAND_RUN}`)) return;
    const [s, next] = swap(node.nodeValue, () => seen.get(node));
    seen.set(node, s);
    if (node.nodeValue !== next) node.nodeValue = next;
  }
  function brandRun(el) {
    if (el.closest('svg,[contenteditable],[data-text-keep]')) return;
    const [s, next] = swap(el.textContent, () => seen.get(el));
    seen.set(el, s);
    if (el.textContent !== next) el.textContent = next;
    window.RodoBrand?.decorateRun(el);
  }
  function attrs(el) {
    if (!el.getAttribute || el.closest?.('[data-text-keep]')) return;
    for (const a of ATTRS) {
      const v = el.getAttribute(a);
      if (v === null) continue;
      const all = seen.get(el) || {};
      const [s, next] = swap(v, () => all[a]);
      all[a] = s; seen.set(el, all);
      if (v !== next) el.setAttribute(a, next);
    }
  }
  function walk(root) {
    if (root.nodeType === 3) return text(root);
    if (root.nodeType !== 1 && root.nodeType !== 9) return;
    if (root.matches?.(BRAND_RUN)) return brandRun(root);
    if (root.nodeType === 1) { if (SKIP.has(root.nodeName)) return; attrs(root); }
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    for (let n = w.nextNode(); n; n = w.nextNode()) n.nodeType === 3 ? text(n) : n.matches?.(BRAND_RUN) ? brandRun(n) : attrs(n);
  }
  const all = () => walk(document.documentElement);

  new MutationObserver(list => {
    if (!Object.keys(map).length && !seenAny) return;
    for (const m of list) {
      const parent = m.target.nodeType === 3 ? m.target.parentElement : m.target;
      const run = parent?.closest?.(BRAND_RUN);
      if (run && m.type !== 'attributes') { brandRun(run); continue; }
      if (m.type === 'characterData') text(m.target);
      else if (m.type === 'attributes') attrs(m.target);
      else m.addedNodes.forEach(walk);
    }
  }).observe(document.documentElement, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });

  function use(next) {
    map = next && typeof next === 'object' ? next : {};
    seenAny = seenAny || Object.keys(map).length > 0;
    all();
  }

  // Published wording from the last visit applies at once; the latest arrives a moment later.
  let cached = null;
  if (!preview) { try { cached = JSON.parse(localStorage.getItem(CACHE) || 'null'); } catch { /* none */ } }
  if (cached?.map) use(cached.map);
  // First visit: hold the page back briefly so changed wording does not flash.
  const hold = !cached && !preview ? document.createElement('style') : null;
  if (hold) { hold.textContent = 'body{visibility:hidden}'; document.head.appendChild(hold); setTimeout(() => hold.remove(), 450); }

  fetch(`/api/text${preview ? `?preview=${encodeURIComponent(preview)}` : ''}`, { cache: 'no-store', credentials: 'same-origin' })
    .then(r => (r.ok ? r.json() : null))
    .then(r => {
      if (!r) return;
      if (preview && !r.preview) { try { sessionStorage.removeItem(PREVIEW); } catch { /* none */ } preview = null; }
      use(r.map);
      if (!preview) { try { localStorage.setItem(CACHE, JSON.stringify({ v: r.v, map: r.map || {} })); } catch { /* full */ } }
      if (preview) badge();
    })
    .catch(() => {})
    .finally(() => hold?.remove());

  function badge() {
    const show = () => {
      if (document.getElementById('bl-text-badge')) return;
      const b = document.createElement('a');
      b.id = 'bl-text-badge'; b.href = '?text-preview=off'; b.dataset.textKeep = '';
      b.textContent = 'Preview of new wording · tap to leave';
      b.style.cssText = 'position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:2147483647;padding:9px 16px;border-radius:999px;background:#9ed8cc;color:#062520;font:600 13px/1.2 system-ui,sans-serif;text-decoration:none;box-shadow:0 8px 30px rgba(0,0,0,.5)';
      document.body.appendChild(b);
    };
    document.body ? show() : addEventListener('DOMContentLoaded', show);
  }
})();
