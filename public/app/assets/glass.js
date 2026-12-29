/* White fluid glass on the setup chat and Sign in (app-brand.css), as on the website (site.js): the light in a button
   moves to the pointer or the finger. The workspace has its own (workspace.js). */
(() => {
  const light = e => {
    const b = e.target.closest?.('.btn,.dk-go,.sp-go,.rz-go'); if (!b || document.body.classList.contains('ws-mode')) return;
    const r = b.getBoundingClientRect();
    b.style.setProperty('--x', `${Math.round(e.clientX - r.left)}px`); b.style.setProperty('--y', `${Math.round(e.clientY - r.top)}px`);
  };
  for (const e of ['pointermove', 'pointerdown']) addEventListener(e, light, { passive: true });
  document.addEventListener('touchstart', () => {}, { passive: true }); // iPhone shows the squeeze only when a page listens for touch
})();
