/* Live Rodo for the big onboarding moments (welcome, writing your plan, waiting, workspace ready).
   Screens write <span class="rodo-live"><img src="/app/assets/rodo-round.svg" …></span>; this swaps the
   picture for the live character from rodo-character.js (HD artwork, floor shadow that matches the
   surface, blinking, glossy eyes that follow the pointer). If anything fails, the picture stays.
   Calm by design (docs/future-uiux/roundtable-2026-12-10/07_rodo_interaction_states.csv):
   no breathing loop and no idle glances; reduced motion is respected by the character itself. */
(() => {
  /* Rodo loader: Rodo inside one thin turning ring, with one short line. Use it only while something
     really loads (the "Working" state); the ring stands still under reduced motion.
     The same markup is written straight into onboard.html and pilot.html, so Rodo is there before
     any script runs. RodoLoader.html(text) gives it to scripts; add 'fill' to cover the whole screen. */
  const esc = t => String(t).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  window.RodoLoader = {
    html: (text, extra = '') => `<div class="rodo-loader${extra ? ' ' + extra : ''}" role="status" aria-live="polite"><span class="wait-ring" aria-hidden="true"><svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="56"/></svg><span class="rodo-live"><img src="/app/assets/rodo-round.svg" width="640" height="800" alt=""></span></span><p>${esc(text)}</p></div>`,
  };

  if (typeof window.Rodo !== 'function') return;
  const CALM = { art: 'hd', detail: 'medium', gloss: true, breathe: false, idle: false, blink: true, follow: true, floor: true, rim: true };
  // Rodo is the magic round (rodo-character.js); there is no character or colour to choose.
  const look = () => ({});

  function mount(slot) {
    if (slot.dataset.rodoMounted) return;
    // Layout width, not on-screen width: a sheet's zoom (transform: scale) applies on top anyway.
    const width = slot.clientWidth;
    if (!width) return;                       // not laid out yet; the resize watcher retries
    slot.dataset.rodoMounted = 'true';
    // The still picture is the same HD artwork. It stays put until the live Rodo has his fur
    // decoded, so there is never an empty frame while he takes over.
    const still = slot.querySelector(':scope > img');
    try {
      // In a page loader, and while the workspace is made, the round is the loader: it turns faster and pulses (busy).
      const rodo = new window.Rodo(slot, { ...CALM, ...look(), width, floor: slot.dataset.floor !== 'off', busy: !!slot.closest('.rodo-loader, .gw-ring') });
      const fur = rodo.root.querySelector('.rodo-body');
      const swap = () => still?.remove();
      if (fur?.decode) fur.decode().then(swap, swap); else swap();
      slot.rodo = rodo;
      requestAnimationFrame(() => rodo.readSurface());
      setTimeout(() => rodo.readSurface(), 700); // after sheets finish sliding in
    } catch (error) {
      delete slot.dataset.rodoMounted;          // keep the plain picture
    }
  }

  // Keep the character's size in step with its slot (sheets resize with the window).
  const sizes = new ResizeObserver(entries => {
    for (const { target } of entries) {
      const width = target.clientWidth;
      if (!width) continue;
      if (!target.rodo) mount(target);
      else if (Math.abs(target.rodo.o.width - width) > 1) target.rodo.set({ width });
    }
  });

  function scan(root) {
    if (!root.querySelectorAll) return;
    const slots = root.matches?.('.rodo-live') ? [root] : [...root.querySelectorAll('.rodo-live')];
    for (const slot of slots) {
      if (slot.dataset.rodoWatched) continue;
      slot.dataset.rodoWatched = 'true';
      sizes.observe(slot);
      mount(slot);
    }
  }

  // Admin chose another Rodo while this page was open: rodo-theme.js has loaded his picture; rebuild each one.
  addEventListener('rodo-theme', () => {
    document.querySelectorAll('.rodo-live[data-rodo-mounted]').forEach(slot => {
      const old = slot.rodo; if (!old) return;
      try {
        slot.rodo = new window.Rodo(slot, { ...CALM, ...look(), width: old.o.width, floor: slot.dataset.floor !== 'off' });
        old.destroy();
        requestAnimationFrame(() => slot.rodo.readSurface());
      } catch (error) { slot.rodo = old; }
    });
  });

  const start = () => {
    scan(document.body);
    new MutationObserver(list => {
      for (const change of list) change.addedNodes.forEach(node => node.nodeType === 1 && scan(node));
    }).observe(document.body, { childList: true, subtree: true });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
})();
