/* Rodo, drawn as the iPhone app draws it, in the magic colours (burgundy into rose into one AI violet).
   64 px and up: the orb of the app's opening screen (Orb in Standup.swift): a round field of many small
   dots in rings that ripple, each ring turning the other way from the next, with a ring of 16 bigger
   dots turning inside. Smaller: the simple ring of 12 dots (MagicRound in Magic.swift), as the fine
   field would blur at that size. Still with reduce motion on; paused when off screen.
   Usage: <span class="magic-round" role="img" aria-label="Rodo"></span>; size it with CSS.
   data-busy on the element: a stronger ripple and a quicker, pulsing ring, for "working on it".
   window.MagicRound.busy(el, true|false) switches that from a script. */
(function () {
  'use strict';
  const COLORS = ['#7a0f2e', '#b0305a', '#6d4ae8'];
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const rounds = new Set();

  function draw(r, t) {
    const { el, cv, ctx } = r;
    const w = el.clientWidth, h = el.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    const cx = w / 2, cy = h / 2, s = Math.min(w, h);
    const busy = el.hasAttribute('data-busy');
    const shade = ctx.createLinearGradient(0, 0, w, h);
    COLORS.forEach((c, i) => shade.addColorStop(i / (COLORS.length - 1), c));
    ctx.fillStyle = shade;
    if (s >= 64) { orb(ctx, cx, cy, s, t, busy); return; }
    const ring = (count, radius, dot, turn, wave) => {
      ctx.beginPath();
      for (let i = 0; i < count; i++) {
        const a = i / count * 2 * Math.PI + turn;
        const d = dot * (1 + wave * Math.sin(a * 2 + t * 2.4));
        const x = cx + radius * Math.cos(a), y = cy + radius * Math.sin(a);
        ctx.moveTo(x + d / 2, y);
        ctx.arc(x, y, d / 2, 0, 2 * Math.PI);
      }
      ctx.fill();
    };
    const pulse = busy ? 1 + 0.06 * Math.sin(t * 4) : 1;
    if (s >= 30) {
      ctx.globalAlpha = 0.45;
      ring(s >= 80 ? 28 : 18, s * 0.46, Math.max(1, s * 0.035), -t * 0.35, 0.2);
    }
    ctx.globalAlpha = 1;
    ring(12, s * (s >= 30 ? 0.3 : 0.36) * pulse, Math.max(2, s * (s >= 30 ? 0.085 : 0.12)), t * (busy ? 1.4 : 0.6), 0.18);
  }

  // The app's Orb, drawn in its own 180-point frame and scaled to the element. Below full size the
  // dots shrink a little less than the spacing, so the field stays visible on smaller rounds; above
  // it the field gets more, closer rings of small dots instead of bigger, sparser ones.
  function orb(ctx, cx, cy, s, t, busy) {
    const k = s / 180, grow = k < 1 ? 1 / Math.sqrt(k) : 1;
    const dense = k > 1 ? Math.pow(k, 0.6) : 1, step = 7.5 / dense;
    const bold = 1.3;
    const amp = busy ? 0.8 : 0.55;
    ctx.save();
    ctx.translate(cx, cy); ctx.scale(k, k);
    // the colours run corner to corner of the orb's own frame (gradients follow the transform)
    const shade = ctx.createLinearGradient(-90, -90, 90, 90);
    COLORS.forEach((c, i) => shade.addColorStop(i / (COLORS.length - 1), c));
    ctx.fillStyle = shade;
    const dot = (x, y, d) => { ctx.moveTo(x + d / 2, y); ctx.arc(x, y, d / 2, 0, 2 * Math.PI); };
    // The field: rings of fine dots, fading towards the edge.
    const outer = 86;
    ctx.beginPath();
    for (let r = 46, ring = 0; r <= outer; r += step, ring++) {
      const count = Math.floor(2 * Math.PI * r / step);
      const ripple = 1 + amp * Math.sin(r * 0.16 - t * 3.2);
      const d = 1.7 * bold * grow / dense * ripple * (1.15 - r / outer * 0.5);
      // Every ring turns, the next one the other way, slower further out.
      const turn = t * (ring % 2 === 0 ? 1 : -1) * (0.5 - r / outer * 0.25);
      for (let i = 0; i < count; i++) {
        const a = i / count * 2 * Math.PI + r * 0.05 + turn;
        dot(r * Math.cos(a), r * Math.sin(a), d);
      }
    }
    ctx.globalAlpha = Math.min(1, 0.55 * bold);
    ctx.fill();
    // The ring: bigger dots that turn.
    ctx.globalAlpha = 1;
    ctx.beginPath();
    const rr = 30 + (busy ? 4 : 0) + 3 * Math.sin(t * 4);
    const spin = busy ? 1.2 : 0.6;
    for (let i = 0; i < 16; i++) {
      const a = i / 16 * 2 * Math.PI + t * spin;
      const d = (4.2 + Math.sin(a * 2 + t * 2) * 0.8) * bold * Math.min(grow, 1.25) / Math.sqrt(dense);
      dot(rr * Math.cos(a), rr * Math.sin(a), d);
    }
    ctx.fill();
    ctx.restore();
  }

  let frame = 0, last = 0;
  function tick(now) {
    frame = 0;
    if (now - last >= 1000 / 30) {
      last = now;
      const t = now / 1000;
      rounds.forEach(r => { if (r.visible) draw(r, t); });
    }
    if (!reduce && !document.hidden && [...rounds].some(r => r.visible)) frame = requestAnimationFrame(tick);
  }
  const wake = () => { if (!frame && !reduce) frame = requestAnimationFrame(tick); };

  const io = 'IntersectionObserver' in window ? new IntersectionObserver(entries => {
    entries.forEach(e => { const r = e.target._magicRound; if (r) { r.visible = e.isIntersecting; if (r.visible) draw(r, reduce ? 0 : performance.now() / 1000); } });
    wake();
  }) : null;

  function mount(el) {
    if (el._magicRound) return;
    const cv = document.createElement('canvas');
    cv.setAttribute('aria-hidden', 'true');
    cv.style.cssText = 'display:block;width:100%;height:100%';
    el.appendChild(cv);
    const r = { el, cv, ctx: cv.getContext('2d'), visible: !io };
    el._magicRound = r;
    rounds.add(r);
    if (io) io.observe(el); else draw(r, 0);
    wake();
  }

  function init() { document.querySelectorAll('.magic-round').forEach(mount); }
  document.addEventListener('visibilitychange', wake);
  addEventListener('resize', () => rounds.forEach(r => draw(r, reduce ? 0 : performance.now() / 1000)));
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();

  window.MagicRound = {
    mount,
    busy(el, on) { if (!el) return; el.toggleAttribute('data-busy', !!on); },
  };
})();
