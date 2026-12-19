/* Rodo, drawn as the magic round (the same as MagicRound in the iPhone app): a ring of dots in the
   magic colours, burgundy into rose into one AI violet, turning slowly, with a faint outer ring
   turning the other way. It is still with reduce motion on and pauses when off screen.
   Usage: <span class="magic-round" role="img" aria-label="Rodo"></span>; size it with CSS.
   data-busy on the element: a quicker turn and a soft pulse, for "working on it".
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
