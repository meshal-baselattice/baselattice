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
    css.textContent = `#bl-consent{position:fixed;left:12px;right:12px;bottom:12px;z-index:1000;max-width:560px;margin:0 auto;background:#0a0a0a;color:#f2f2f2;border:1px solid #2a2a2a;border-radius:12px;padding:16px 18px;font:14px/1.5 system-ui,-apple-system,sans-serif;box-shadow:0 10px 40px rgba(0,0,0,.5)}
#bl-consent p{margin:0 0 12px}#bl-consent a{color:#fff}#bl-consent .r{display:flex;gap:8px;flex-wrap:wrap}
#bl-consent button{font:inherit;font-weight:600;border-radius:8px;padding:9px 16px;cursor:pointer;border:1px solid #444;background:transparent;color:#fff;min-height:44px}
#bl-consent button.y{background:#fff;color:#000;border-color:#fff}
/* Phones: a low box with both choices side by side, above the page's own Start bar when that shows (28 Dec 2026: it hid
   the first screen's main button). */
@media(max-width:639px){#bl-consent{padding:12px 14px;font-size:13px;line-height:1.45;bottom:calc(12px + var(--bl-start-bar,0px))}#bl-consent p{margin:0 0 10px}#bl-consent .r{flex-wrap:nowrap}#bl-consent button{flex:1 1 0;min-width:0;padding:6px 8px;line-height:1.25}}
/* Access forms stay usable before a visitor makes an optional cookie choice. */
.access-page #bl-consent{position:static;max-width:560px;width:calc(100% - 40px);margin:16px auto 24px;box-sizing:border-box;box-shadow:none}
@media(max-width:359px){.access-page #bl-consent{width:calc(100% - 32px)}}`;
    document.head.appendChild(css);
    const el = document.createElement('div');
    el.id = 'bl-consent';
    el.setAttribute('role', 'region');
    el.setAttribute('aria-label', 'Cookie choice');
    el.innerHTML = `<p>We use optional cookies to understand visits and measure ads with Google and Meta. We don’t send them your onboarding answers. <a href="/privacy#cookies">Cookie details</a></p>
      <div class="r"><button class="y" type="button" data-c="yes">Accept optional cookies</button><button type="button" data-c="no">Reject optional cookies</button></div>`;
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
