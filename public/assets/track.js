/* BaseLattice's own usage log. Sends anonymous events (page, button label, section, step number)
   to our server only. No cookies, no third parties, and never anything typed into a form or the chat.
   A random visit id lives in this tab's sessionStorage and ends when the tab closes. */
(() => {
  // Automated browsers (our own tests) are skipped unless a test opts in, so reports show real visitors.
  const optIn = (() => { try { return localStorage.getItem('bl_track_test') === '1'; } catch { return false; } })();
  if (window.blLog || /^\/admin/.test(location.pathname) || (navigator.webdriver && !optIn)) return;
  let vid;
  try { vid = sessionStorage.getItem('bl_v') || Math.random().toString(36).slice(2, 12); sessionStorage.setItem('bl_v', vid); } catch { vid = Math.random().toString(36).slice(2, 12); }
  const page = (location.pathname.replace(/\.html$/, '').replace(/\/+$/, '') || '/home').replace(/^\//, '').split('/')[0] || 'home';
  const dev = matchMedia('(min-width: 900px)').matches ? 'd' : 'm';
  const q = [];
  const clip = (s, n = 60) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
  let timer = null;
  function flush(beacon) {
    clearTimeout(timer); timer = null;
    if (!q.length) return;
    const body = JSON.stringify({ v: vid, d: dev, events: q.splice(0, 30) });
    if (beacon && navigator.sendBeacon) navigator.sendBeacon('/api/t', new Blob([body], { type: 'application/json' }));
    else fetch('/api/t', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true, credentials: 'omit' }).catch(() => {});
    if (q.length) flush(beacon);
  }
  /* e: event name. Optional: l label, s section or step, n a number (such as the chat turn). */
  window.blLog = (e, o = {}) => {
    if (!/^[a-z][a-z0-9_]{1,39}$/.test(e)) return;
    q.push({ e, p: page, t: Date.now(), ...(o.l != null && { l: clip(o.l) }), ...(o.s != null && { s: clip(o.s, 40) }), ...(Number.isFinite(o.n) && { n: Math.round(o.n) }) });
    if (q.length >= 20) flush(); else if (!timer) timer = setTimeout(flush, 4000);
  };
  if (!window.blTrack) window.blTrack = (e, p = {}) => { window.blLog(e, p); return Promise.resolve(); };

  const ref = (() => { try { const h = new URL(document.referrer).host; return h && h !== location.host ? h : ''; } catch { return ''; } })();
  const utm = new URLSearchParams(location.search).get('utm_source');
  window.blLog('page_view', { l: clip(utm || ref || 'direct', 60) });

  // Clicks on links, buttons and folding sections. The label is the visible button text, never form input.
  document.addEventListener('click', ev => {
    const el = ev.target.closest('a, button, summary, [data-track]');
    if (!el || el.closest('[data-no-track]')) return;
    const label = el.dataset.track || el.getAttribute('aria-label') || el.textContent;
    const where = el.closest('section[id], header, footer, nav, [data-area]');
    window.blLog('click', { l: label, s: where ? (where.dataset.area || where.id || where.tagName.toLowerCase()) : '' });
  }, { capture: true });

  // Which parts of a page people actually reach.
  if ('IntersectionObserver' in window) {
    const seen = new Set();
    const io = new IntersectionObserver(es => es.forEach(x => { if (x.isIntersecting && !seen.has(x.target.id)) { seen.add(x.target.id); window.blLog('section_view', { s: x.target.id }); io.unobserve(x.target); } }), { threshold: 0.35 });
    const watch = () => document.querySelectorAll('main section[id]').forEach(s => io.observe(s));
    document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', watch) : watch();
  }
  let depth = 0;
  addEventListener('scroll', () => {
    const h = document.documentElement.scrollHeight - innerHeight;
    if (h < 200) return;
    const pct = Math.min(100, Math.floor(scrollY / h * 4) * 25);
    if (pct > depth) { depth = pct; window.blLog('scroll', { n: pct }); }
  }, { passive: true });
  addEventListener('error', ev => window.blLog('js_error', { l: clip(ev.message, 80) }));
  const t0 = Date.now();
  addEventListener('pagehide', () => { window.blLog('page_leave', { n: Math.round((Date.now() - t0) / 1000) }); flush(true); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(true); });
})();
