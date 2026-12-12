/* The BaseLattice iPhone app on the App Store. Leave URL empty until Apple approves the app; then set it
   (App Store Connect → App Information → "View on App Store"), and also uncomment the
   apple-itunes-app meta tag in start.html and join.html with the same app ID.
   Elements marked data-ios-app show only on iPhone once the URL is set; data-ios-app-soon shows until then. */
(() => {
  const URL = '';
  const iphone = /iPhone|iPod/.test(navigator.userAgent);
  const ready = () => {
    for (const el of document.querySelectorAll('[data-ios-app]')) {
      if (!URL || !iphone) continue;
      if (el.tagName === 'A') el.href = URL;
      el.querySelectorAll('a[data-ios-app-link]').forEach(a => { a.href = URL; });
      el.hidden = false;
    }
    for (const el of document.querySelectorAll('[data-ios-app-soon]')) el.hidden = !!URL;
  };
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', ready) : ready();
})();
