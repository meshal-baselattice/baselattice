/* Cookie consent, Google Tag Manager and Meta Pixel for the public pages only
   (never on the onboarding or admin pages, where business answers are typed).
   Nothing loads until the visitor chooses "Accept". IDs come from /api/public-config,
   so they can change without editing pages. */
(() => {
  const KEY = 'bl_consent';
  // Invitation codes grant access. Keep their URLs away from optional third-party page tracking,
  // even when this browser accepted analytics on an earlier public page.
  const privateInvite = /^\/start(?:\.html)?\/?$/.test(location.pathname) && new URLSearchParams(location.search).has('code');
  let cfg = null, loaded = false;
  window.dataLayer = window.dataLayer || [];
  function gtag() { window.dataLayer.push(arguments); }
  gtag('consent', 'default', { ad_storage: 'denied', analytics_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied' });

  const choice = () => { try { return localStorage.getItem(KEY); } catch { return null; } };
  const remember = v => { try { localStorage.setItem(KEY, v); } catch { /* private mode */ } };

  function load() {
    if (loaded || !cfg || privateInvite) return;
    loaded = true;
    gtag('consent', 'update', { ad_storage: 'granted', analytics_storage: 'granted', ad_user_data: 'granted', ad_personalization: 'granted' });
    if (cfg.gtmId) {
      window.dataLayer.push({ 'gtm.start': Date.now(), event: 'gtm.js' });
      const s = document.createElement('script');
      s.async = true;
      s.src = 'https://www.googletagmanager.com/gtm.js?id=' + encodeURIComponent(cfg.gtmId);
      document.head.appendChild(s);
    }
    if (cfg.metaPixelId) {
      const f = window.fbq = function () { f.callMethod ? f.callMethod.apply(f, arguments) : f.queue.push(arguments); };
      if (!window._fbq) window._fbq = f;
      f.push = f; f.loaded = true; f.version = '2.0'; f.queue = [];
      const s = document.createElement('script');
      s.async = true;
      s.src = 'https://connect.facebook.net/en_US/fbevents.js';
      document.head.appendChild(s);
      window.fbq('init', cfg.metaPixelId);
      window.fbq('track', 'PageView');
    }
  }

  const META_EVENTS = { lead_submitted: ['track', 'Lead'], code_redeemed: ['track', 'CompleteRegistration'] };
  /* Start opens the setup chat, where these tags never load. So for ads the press on Start is the result to count
     (29 Dec 2026): only its name goes out, only after "Accept", and never what was typed in the box. */
  const started = e => {
    if (!loaded || privateInvite || !(e.type === 'submit' ? e.target.id === 'hero-start' : e.target.closest?.('a[href^="/onboard"]'))) return;
    gtag('event', 'start_chat', { transport_type: 'beacon' });
    window.fbq?.('track', 'Lead');
  };
  for (const type of ['submit', 'click']) document.addEventListener(type, started, true);
  /* Conversion tags get only registered event names and no arbitrary caller
     parameters. Our own log independently applies its shared strict schema. */
  window.blTrack = (event, params = {}) => {
    window.blLog?.(event, params);
    if (loaded && !privateInvite && typeof event === 'string' && Object.hasOwn(META_EVENTS, event)) {
      window.dataLayer.push({ event });
      if (window.fbq) window.fbq(META_EVENTS[event][0], META_EVENTS[event][1]);
    }
    return new Promise(r => setTimeout(r, loaded ? 300 : 0));
  };

  function banner() {
    if (document.getElementById('bl-consent')) return;
    const css = document.createElement('style');
    css.textContent = `#bl-consent{position:fixed;left:20px;bottom:20px;z-index:1000;display:flex;align-items:center;gap:20px;max-width:560px;box-sizing:border-box;padding:12px 12px 12px 22px;border-radius:27px;background:rgba(255,255,255,.8);-webkit-backdrop-filter:blur(20px) saturate(1.8);backdrop-filter:blur(20px) saturate(1.8);color:#565656;font:400 14px/1.45 Geist,system-ui,-apple-system,sans-serif;box-shadow:inset 0 1px 0 #fff,inset 0 0 0 1px rgba(255,255,255,.75),0 0 0 .75px rgba(28,28,60,.14),0 14px 40px -14px rgba(28,28,60,.32)}
#bl-consent p{margin:0}#bl-consent a{color:inherit;white-space:nowrap;text-underline-offset:3px}#bl-consent .r{display:flex;flex:none;gap:4px}
#bl-consent button{min-height:44px;padding:0 14px;border:0;border-radius:999px;background:rgba(28,28,60,.065);color:#181818;font:500 14px/1.2 Geist,system-ui,-apple-system,sans-serif;white-space:nowrap;cursor:pointer}
#bl-consent button:hover{background:rgba(28,28,60,.11)}
@media(prefers-reduced-transparency:reduce){#bl-consent{background:#fff}}
/* Phones: a low box, both choices side by side, above the page's own Start bar when that shows (28 Dec 2026: it hid the
   first screen's main button). */
@media(max-width:759px){#bl-consent{display:grid;gap:8px;left:12px;right:12px;bottom:calc(12px + var(--bl-start-bar,0px));max-width:none;padding:12px;font-size:13px;line-height:1.4}#bl-consent p{padding:0 6px}#bl-consent .r{gap:8px}#bl-consent button{flex:1;min-height:40px}}
/* Access forms stay usable before a visitor makes an optional cookie choice. */
.access-page #bl-consent{position:static;width:calc(100% - 40px);max-width:560px;margin:16px auto 24px;box-shadow:none}`;
    document.head.appendChild(css);
    const el = document.createElement('div');
    el.id = 'bl-consent';
    el.setAttribute('role', 'region');
    el.setAttribute('aria-label', 'Cookie choice');
    el.innerHTML = `<p>Optional cookies help us understand visits and measure ads with Google and Meta. They never get your answers. <a href="/privacy#cookies">Cookie details</a></p>
      <div class="r"><button type="button" data-c="yes" aria-label="Accept optional cookies">Accept</button><button type="button" data-c="no" aria-label="No thanks, no optional cookies">No thanks</button></div>`;
    el.addEventListener('click', e => {
      const v = e.target.closest('button')?.dataset.c;
      if (!v) return;
      remember(v);
      window.blLog?.('cookie_choice', { l: v });
      el.remove();
      document.dispatchEvent(new Event('bl-consent'));
      if (v === 'yes') load(); else if (loaded) location.reload(); // tags already running stop on reload
    });
    document.body.appendChild(el);
    document.dispatchEvent(new Event('bl-consent'));
  }

  // Any element with data-cookie-settings reopens the choice.
  document.addEventListener('click', e => {
    if (!e.target.closest('[data-cookie-settings]') || !cfg) return;
    e.preventDefault();
    banner();
  });

  fetch('/api/public-config').then(r => (r.ok ? r.json() : null)).then(c => {
    if (!c || (!c.gtmId && !c.metaPixelId)) return;
    cfg = c;
    const v = choice();
    if (v === 'yes') load();
    else if (v !== 'no') (document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', banner) : banner());
  }).catch(() => {});
})();
