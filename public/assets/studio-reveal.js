/* Rodo Studio, making a picture (23 Dec 2026). On the white card, like the Rodo round: a small square
   of fine dots with soft edges. A light travels round it and the dots shimmer in Rodo's magic colours
   (thinking); a wave crosses it and the dots take the picture's shape and colours as a halftone
   (making); it holds (ready), then dissolves back. The photo itself is never shown, only its dots.
   A pill names each step, as the studio does. Paused when off screen; with reduce motion on it shows
   the finished dots.
   Usage: <div class="studio-reveal" data-src="assets/picture.webp" role="img" aria-label="…"></div> */
(function () {
  'use strict';
  const MAGIC = [[122, 15, 46], [176, 48, 90], [109, 74, 232]];
  const THINK = 2.4, MAKE = 7.4, HOLD = 9.8, UNDO = 11.2, LOOP = 11.6;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const smooth = (a, b, x) => { const k = Math.max(0, Math.min(1, (x - a) / (b - a))); return k * k * (3 - 2 * k); };

  function mount(el) {
    const img = new Image();
    img.decoding = 'async';
    img.src = el.dataset.src;
    const cv = document.createElement('canvas');
    cv.setAttribute('aria-hidden', 'true');
    const pill = document.createElement('span');
    pill.className = 'studio-reveal-pill';
    pill.setAttribute('aria-hidden', 'true');
    const words = document.createElement('span');
    words.className = 'studio-reveal-t';
    pill.append(words);
    el.append(cv, pill);
    const ctx = cv.getContext('2d');
    const st = { grid: null, w: 0, h: 0, step: 6, visible: false, start: performance.now(), label: '' };

    function sample() {
      const w = el.clientWidth, h = el.clientHeight;
      if (!w || !h || !img.complete || !img.naturalWidth) return false;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      st.w = w; st.h = h;
      // The frame: a small square in the middle, about the size of the Rodo round.
      const size = Math.min(w * 0.48, h * 0.6, 280);
      const n = 58, step = size / n, x0 = (w - size) / 2, y0 = (h - size) / 2 - h * 0.07;
      st.step = step;
      const off = document.createElement('canvas'); off.width = n; off.height = n;
      const o = off.getContext('2d', { willReadFrequently: true });
      const s = Math.max(n / img.naturalWidth, n / img.naturalHeight);
      const dw = img.naturalWidth * s, dh = img.naturalHeight * s;
      o.drawImage(img, (n - dw) / 2, (n - dh) / 2, dw, dh);
      const px = o.getImageData(0, 0, n, n).data;
      const grid = [];
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
        const i = (y * n + x) * 4, r = px[i], g = px[i + 1], b = px[i + 2];
        const fx = x / (n - 1), fy = y / (n - 1);
        const l = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
        const sat = (Math.max(r, g, b) - Math.min(r, g, b)) / 255;
        grid.push({
          x: x0 + (x + 0.5) * step, y: y0 + (y + 0.5) * step, r, g, b, l,
          paper: l > 0.84 && sat < 0.12, // the white studio background: left as paper
          d: (fx + fy) / 2,
          e: Math.min(fx, 1 - fx, fy, 1 - fy) * 2, // 0 at the frame's edge, 1 in the middle
          th: Math.atan2(fy - 0.5, fx - 0.5),
          m: MAGIC[(x + y) % 3],
        });
      }
      st.grid = grid;
      return true;
    }

    function say(text) { if (st.label !== text) { st.label = text; words.textContent = text; } }

    function draw(t) {
      if (!st.grid && !sample()) return;
      const { w, h, step } = st;
      ctx.clearRect(0, 0, w, h);
      let p;
      if (reduce) { p = 1; say('Ready to review'); }
      else if (t < THINK) { p = 0; say('BaseLattice is thinking'); }
      else if (t < MAKE) {
        p = (t - THINK) / (MAKE - THINK);
        say(p < 0.22 ? 'Storyboard · 3 scenes' : `Making scene ${Math.min(3, 1 + Math.floor((p - 0.22) / 0.26))} of 3 · ${Math.round(p * 100)}%`);
      } else if (t < HOLD) { p = 1; say('Ready to review'); }
      else if (t < UNDO) { p = 1 - (t - HOLD) / (UNDO - HOLD); say('BaseLattice is thinking'); }
      else { p = 0; say('BaseLattice is thinking'); }
      const front = p * 1.2 - 0.1;
      const orbit = t * 1.5;
      for (const c of st.grid) {
        const fade = smooth(0, 0.28, c.e); // soft edges, no border
        let rad, col, a;
        const pass = Math.pow(Math.max(0, Math.cos(c.th - orbit)), 3);
        const ring = Math.exp(-Math.abs(c.e - 0.32) * 7);
        const shimmer = ring * (0.2 + 0.8 * pass);
        if (c.d < front) {
          // Made: a halftone of the picture; darker places get bigger dots, the white background stays paper.
          if (c.paper) { rad = step * 0.09; col = c.m; a = 0.18; }
          else { rad = step * (0.12 + 0.36 * Math.pow(1 - c.l, 0.9)); col = [c.r, c.g, c.b]; a = 1; }
          const edge = front - c.d;
          if (edge < 0.1) { const k = Math.pow(1 - edge / 0.1, 2); col = col.map((v, j) => Math.round(v + (MAGIC[2][j] - v) * k * 0.5)); a = Math.max(a, 0.6 * k); }
        } else {
          // Waiting: fine dots, quiet in the middle; a light travels round and they shimmer in Rodo's colours.
          rad = step * (0.1 + 0.16 * shimmer);
          col = c.m; a = 0.12 + 0.88 * Math.min(1, shimmer * 1.4);
          if (p > 0 && c.d - front < 0.08) a = Math.min(1, a + 0.4 * (1 - (c.d - front) / 0.08));
        }
        ctx.globalAlpha = a * fade;
        if (ctx.globalAlpha < 0.02) continue;
        ctx.fillStyle = `rgb(${col[0]},${col[1]},${col[2]})`;
        ctx.beginPath(); ctx.arc(c.x, c.y, Math.max(0.5, rad), 0, Math.PI * 2); ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    let frame = 0, last = 0;
    function tick(now) {
      frame = 0;
      if (now - last >= 1000 / 30) { last = now; draw(((now - st.start) / 1000) % LOOP); }
      if (!reduce && st.visible && !document.hidden) frame = requestAnimationFrame(tick);
    }
    const wake = () => { if (!frame && !reduce && st.visible) frame = requestAnimationFrame(tick); };
    img.addEventListener('load', () => { st.grid = null; draw(0); wake(); });
    addEventListener('resize', () => { st.grid = null; draw(((performance.now() - st.start) / 1000) % LOOP); });
    document.addEventListener('visibilitychange', wake);
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(es => es.forEach(e => { st.visible = e.isIntersecting; wake(); })).observe(el);
    } else { st.visible = true; wake(); }
    el.classList.add('is-live');
  }

  function init() { document.querySelectorAll('.studio-reveal').forEach(mount); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
