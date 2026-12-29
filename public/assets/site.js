/* Every public page: one Start button in view at a time, and a link that opens the question it points to. */
(() => {
  const $ = id => document.getElementById(id), root = document.documentElement;

  /* One Start button in view at a time: the header's (computer) or the one at the bottom (phone) shows only while the
     page's own are out of sight, under the cookie choice, or not there at all. */
  const own = [...document.querySelectorAll('[data-start]')], cta = document.querySelector('.header-cta'), header = document.querySelector('.site-header'), bar = $('mobile-start');
  let asked = false;
  function look() {
    asked = false;
    const box = $('bl-consent')?.getBoundingClientRect(), top = header.offsetHeight;
    const seen = own.some(b => {
      const r = b.getBoundingClientRect(), middle = (r.top + r.bottom) / 2;
      if (middle < top || middle > innerHeight) return false;
      return !(box && box.top < r.bottom && box.left < r.right && box.right > r.left);
    });
    root.classList.toggle('start-away', !seen);
    // The cookie choice sits above the bottom button (consent.js reads this).
    root.style.setProperty('--bl-start-bar', !seen && bar && getComputedStyle(bar).display !== 'none' ? `${bar.offsetHeight}px` : '0px');
    // On the first screen, "Learn more" stands above the cookie choice instead of under it.
    const more = document.querySelector('.learn')?.getBoundingClientRect();
    root.style.setProperty('--choice', more && box && box.left < more.right && box.right > more.left ? `${Math.round(box.height) + 28}px` : '0px');
  }
  const later = () => { if (!asked) { asked = true; requestAnimationFrame(look); } };
  if (cta) {
    addEventListener('scroll', later, { passive: true });
    addEventListener('resize', later);
    document.addEventListener('bl-consent', later);
    if ('ResizeObserver' in window) new ResizeObserver(() => root.style.setProperty('--cta', `${cta.getBoundingClientRect().width}px`)).observe(cta);
    look();
  }

  /* Fluid glass: the light inside a button goes to the pointer, or to the finger. */
  const light = e => {
    const b = e.target.closest?.('.btn,.sign-in,.learn'); if (!b) return;
    const r = b.getBoundingClientRect();
    b.style.setProperty('--x', `${Math.round(e.clientX - r.left)}px`); b.style.setProperty('--y', `${Math.round(e.clientY - r.top)}px`);
  };
  for (const e of ['pointermove', 'pointerdown']) addEventListener(e, light, { passive: true });
  document.addEventListener('touchstart', () => {}, { passive: true }); // iPhone shows the squeeze only when a page listens for touch

  /* A link to a question opens it, also one under "More questions". */
  const show = () => {
    let at = null;
    try { at = location.hash.length > 1 ? $(decodeURIComponent(location.hash.slice(1))) : null; } catch { /* not one of ours */ }
    if (!at?.closest('details')) return;
    for (let d = at.closest('details'); d; d = d.parentElement.closest('details')) d.open = true;
    at.scrollIntoView({ block: 'center' });
  };
  addEventListener('hashchange', show);
  show();
})();
