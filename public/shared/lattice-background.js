/* Decorative only. Pointer tracking never intercepts clicks, typing, or scrolling. */
(() => {
  const mount = () => {
    if (document.querySelector('.lattice-background')) return;

    const layer = document.createElement('div');
    layer.className = 'lattice-background';
    layer.setAttribute('aria-hidden', 'true');
    layer.dataset.active = 'false';
    const cell = document.createElement('span');
    cell.className = 'lattice-background__cell';
    layer.append(cell);
    document.body.classList.add('has-lattice-background');
    document.body.prepend(layer);

    const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0;
    let fadeTimer = 0;
    let x = -500;
    let y = -500;

    const hide = () => {
      clearTimeout(fadeTimer);
      if (frame) cancelAnimationFrame(frame);
      frame = 0;
      layer.dataset.active = 'false';
    };

    const reveal = event => {
      if (reducedMotion.matches || layer.dataset.rodoField === 'true') return;
      if (!Number.isFinite(event.clientX) || !Number.isFinite(event.clientY)) return;
      clearTimeout(fadeTimer);
      x = event.clientX;
      y = event.clientY;
      if (frame) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        if (reducedMotion.matches) return;
        const gridSize = parseFloat(getComputedStyle(layer).getPropertyValue('--lattice-size')) || 64;
        layer.style.setProperty('--lattice-x', `${x}px`);
        layer.style.setProperty('--lattice-y', `${y}px`);
        layer.style.setProperty('--lattice-cell-x', `${Math.floor(x / gridSize) * gridSize}px`);
        layer.style.setProperty('--lattice-cell-y', `${Math.floor(y / gridSize) * gridSize}px`);
        layer.dataset.active = 'true';
      });
    };

    const release = event => {
      if (reducedMotion.matches) return;
      if (event.pointerType === 'mouse') return;
      clearTimeout(fadeTimer);
      fadeTimer = setTimeout(hide, 800);
    };

    document.addEventListener('pointermove', reveal, { passive: true });
    document.addEventListener('pointerdown', reveal, { passive: true });
    document.addEventListener('pointerup', release, { passive: true });
    document.addEventListener('pointercancel', release, { passive: true });
    document.documentElement.addEventListener('pointerleave', event => {
      if (event.pointerType !== 'touch') hide();
    }, { passive: true });
    window.addEventListener('blur', hide);
    reducedMotion.addEventListener('change', hide);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) hide();
    });
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount, { once: true });
  else mount();
})();
