/* Limited first-party usage events. Shared allowlists permit only product action
   IDs, page names, fixed categories and bounded counters. No visible text or URLs. */
(() => {
  const optIn = (() => { try { return localStorage.getItem('bl_track_test') === '1'; } catch { return false; } })();
  if (window.blLog || /^\/admin/.test(location.pathname) || (navigator.webdriver && !optIn)) return;
  const scriptUrl = document.currentScript?.src || new URL('/assets/track.js', location.origin).href;
  // Fail closed while the shared schema loads; no unsanitized events are queued.
  window.blLog = () => {};
  if (!window.blTrack) window.blTrack = (e, p = {}) => { window.blLog(e, p); return Promise.resolve(); };
  window.blTelemetryReady = (async () => {
    const { sanitizeEvent, PAGES, SECTIONS } = await import(new URL('./telemetry-schema.js', scriptUrl).href);
    const first = location.pathname.replace(/\.html$/, '').split('/').filter(Boolean)[0] || 'home';
    const page = PAGES.includes(first) ? first : null;
    if (!page) return;
    const privatePage = ['onboard', 'pilot'].includes(page) || page === 'start' && new URLSearchParams(location.search).has('code');
    let vid;
    try { vid = sessionStorage.getItem('bl_v'); } catch { /* storage can be unavailable */ }
    if (!/^[a-f0-9]{32}$/.test(vid || '')) {
      // No tracking if secure randomness is unavailable; never reuse arbitrary
      // sessionStorage text as an identifier.
      if (!globalThis.crypto?.getRandomValues) return;
      vid = [...crypto.getRandomValues(new Uint8Array(16))].map(n => n.toString(16).padStart(2, '0')).join('');
    }
    try { sessionStorage.setItem('bl_v', vid); } catch { /* no persistent identifier needed */ }
    const dev = matchMedia('(min-width: 900px)').matches ? 'd' : 'm', q = [];
    let timer = null;
    function flush(beacon) {
      clearTimeout(timer); timer = null;
      if (!q.length) return;
      const body = JSON.stringify({ v: vid, d: dev, events: q.splice(0, 30) });
      if (beacon && navigator.sendBeacon) navigator.sendBeacon('/api/t', new Blob([body], { type: 'application/json' }));
      else fetch('/api/t', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, keepalive: true, credentials: 'omit' }).catch(() => {});
      if (q.length) flush(beacon);
    }
    window.blLog = (e, o = {}) => {
      const event = sanitizeEvent({ ...(o && typeof o === 'object' ? o : {}), e, p: page });
      if (!event) return;
      q.push(event);
      if (q.length >= 20) flush(); else if (!timer) timer = setTimeout(flush, 4000);
    };
    const source = () => {
      try {
        const host = new URL(document.referrer).hostname;
        if (!host || host === location.hostname) return 'direct';
        if (/(^|\.)(google\.[a-z.]+|bing\.com|duckduckgo\.com)$/.test(host)) return 'search';
        if (/(^|\.)(linkedin\.com|facebook\.com|instagram\.com|t\.co|x\.com)$/.test(host)) return 'social';
        return 'referral';
      } catch { return 'direct'; }
    };
    window.blLog('page_view', privatePage ? {} : { l: source() });

    function actionId(el) {
      if (el.matches('[data-cookie-settings]')) return 'cookie_settings';
      const byId = { 'story-play': 'story_play', 'story-prev': 'story_previous', 'story-next': 'story_next' };
      if (Object.hasOwn(byId, el.id)) return byId[el.id];
      if (el.matches('summary')) {
        if (el.closest('.offer-more')) return 'pilot_details';
        if (el.closest('.owner-faq')) return 'faq_expand';
      }
      if (el.matches('button[type=submit]')) {
        if (el.closest('#hero-start')) return 'start_rodo';
        if (el.closest('#req-form')) return 'request_submit';
        if (el.closest('#code-form')) return 'invitation_submit';
      }
      if (!el.matches('a[href]')) return null;
      let url; try { url = new URL(el.getAttribute('href'), location.href); } catch { return null; }
      if (url.hostname === 'ai.baselattice.com') return 'visit_studio';
      if (url.origin !== location.origin) return null;
      const path = url.pathname.replace(/\.html$/, '').replace(/\/$/, '') || '/';
      if (path === '/start') return url.searchParams.has('code') || url.searchParams.get('invite') === '1' ? 'invitation_entry' : url.searchParams.get('offer') === 'pilot' ? 'request_pilot' : 'request_plan';
      if (path === '/onboard') return 'start_rodo';
      if (path === '/sample') return 'view_sample';
      if (path === '/story') return 'view_story';
      if (path === '/privacy') return 'view_privacy';
      const anchors = { '#how': 'nav_how', '#examples': 'nav_examples', '#offers': 'nav_offers', '#about': 'nav_about', '#faq': 'nav_faq', '#top': 'nav_top', '#interiors': 'sample_interiors', '#retail': 'sample_retail', '#have-code': 'invitation_entry' };
      if (url.pathname === location.pathname && anchors[url.hash]) return anchors[url.hash];
      return path === '/' && !url.hash ? 'back_home' : null;
    }
    // Private UI often embeds record names in buttons. It has no automatic click
    // or section collection; application code emits registered step events only.
    if (!privatePage) {
      document.addEventListener('click', ev => {
        const el = ev.target.closest('a,button,summary');
        if (!el || el.closest('[data-no-track]')) return;
        const l = actionId(el); if (!l) return;
        const section = el.closest('section[id]')?.id;
        window.blLog('click', { l, ...((SECTIONS[page] || []).includes(section) ? { s: section } : {}) });
      }, { capture: true });
      if ('IntersectionObserver' in window) {
        const seen = new Set();
        const io = new IntersectionObserver(es => es.forEach(x => {
          if (x.isIntersecting && !seen.has(x.target.id)) { seen.add(x.target.id); window.blLog('section_view', { s: x.target.id }); io.unobserve(x.target); }
        }), { threshold: 0.35 });
        const watch = () => document.querySelectorAll('main section[id]').forEach(s => { if ((SECTIONS[page] || []).includes(s.id)) io.observe(s); });
        document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', watch) : watch();
      }
      let depth = 0;
      addEventListener('scroll', () => {
        const h = document.documentElement.scrollHeight - innerHeight;
        if (h < 200) return;
        const pct = Math.min(100, Math.floor(scrollY / h * 4) * 25);
        if (pct > depth) { depth = pct; window.blLog('scroll', { n: pct }); }
      }, { passive: true });
    }
    addEventListener('error', () => window.blLog('js_error'));
    const t0 = Date.now();
    addEventListener('pagehide', () => { window.blLog('page_leave', { n: Math.round((Date.now() - t0) / 1000) }); flush(true); });
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush(true); });
  })().catch(() => {});
})();
