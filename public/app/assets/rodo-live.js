/* Live Rodo for the big onboarding moments (welcome, writing your plan, waiting, workspace ready).
   Screens write <span class="rodo-live"><img src="/app/assets/rodo-wave.webp" …></span>; this swaps the
   picture for the live character from rodo-character.js (HD artwork, floor shadow that matches the
   surface, blinking, glossy eyes that follow the pointer). If anything fails, the picture stays.
   Calm by design (docs/future-uiux/roundtable-2026-12-10/07_rodo_interaction_states.csv):
   no breathing loop and no idle glances; reduced motion is respected by the character itself. */
(() => {
  if (typeof window.Rodo !== 'function') return;
  const CALM = { art: 'hd', detail: 'medium', gloss: true, breathe: false, idle: false, blink: true, follow: true, floor: true, rim: true };

  function mount(slot) {
    if (slot.dataset.rodoMounted) return;
    // Layout width, not on-screen width: a sheet's zoom (transform: scale) applies on top anyway.
    const width = slot.clientWidth;
    if (!width) return;                       // not laid out yet; the resize watcher retries
    slot.dataset.rodoMounted = 'true';
    try {
      const rodo = new window.Rodo(slot, { ...CALM, width, floor: slot.dataset.floor !== 'off' });
      slot.querySelector(':scope > img')?.remove();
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

  const start = () => {
    scan(document.body);
    new MutationObserver(list => {
      for (const change of list) change.addedNodes.forEach(node => node.nodeType === 1 && scan(node));
    }).observe(document.body, { childList: true, subtree: true });
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
})();
