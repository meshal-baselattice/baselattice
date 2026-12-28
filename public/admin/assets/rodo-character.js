/* Rodo, drawn as the magic round (19 Dec 2026), the same as the iPhone app and the website: no character.
   new Rodo(container, options) shows Rodo inside `container`: from 64 px, the orb of the app's opening
   screen (a round field of small dots in rippling rings, with a ring of 16 bigger dots turning inside);
   smaller, the simple ring of 12 dots. Colours: burgundy into rose into one AI violet.
   The box keeps the old character's shape (4 : 5, width from options.width), so no layout moves; the
   round sits in its middle. Still with reduce motion on, and paused while off screen.
   The old interface stays so every caller keeps working: set({ width }), destroy(), and the old
   animation calls (wave, nod, readSurface…) do nothing. Options about pictures and colours are ignored. */
(() => {
  const COLORS_MAGIC = ['#7a0f2e', '#b0305a', '#6d4ae8'];
  const reduceMq = matchMedia('(prefers-reduced-motion: reduce)');
  const live = new Set();

  function ringOf(ctx, cx, cy, s, t, busy) {
    const ring = (count, radius, dot, turn, wave) => {
      ctx.beginPath();
      for (let i = 0; i < count; i++) {
        const a = i / count * 2 * Math.PI + turn, d = dot * (1 + wave * Math.sin(a * 2 + t * 2.4));
        const x = cx + radius * Math.cos(a), y = cy + radius * Math.sin(a);
        ctx.moveTo(x + d / 2, y); ctx.arc(x, y, d / 2, 0, 2 * Math.PI);
      }
      ctx.fill();
    };
    const pulse = busy ? 1 + 0.06 * Math.sin(t * 4) : 1;
    if (s >= 30) { ctx.globalAlpha = 0.45; ring(s >= 80 ? 28 : 18, s * 0.46, Math.max(1, s * 0.035), -t * 0.35, 0.2); }
    ctx.globalAlpha = 1;
    ring(12, s * (s >= 30 ? 0.3 : 0.36) * pulse, Math.max(2, s * (s >= 30 ? 0.085 : 0.12)), t * (busy ? 1.4 : 0.6), 0.18);
  }

  // The app's Orb (Standup.swift), in its 180-point frame, scaled to the box: bigger boxes get more,
  // closer rings of small dots rather than bigger, sparser ones.
  function orbOf(ctx, cx, cy, s, t, busy) {
    const k = s / 180, grow = k < 1 ? 1 / Math.sqrt(k) : 1, dense = k > 1 ? Math.pow(k, 0.6) : 1, step = 7.5 / dense;
    const bold = 1.3, amp = busy ? 0.8 : 0.55, outer = 86;
    ctx.save(); ctx.translate(cx, cy); ctx.scale(k, k);
    const shade = ctx.createLinearGradient(-90, -90, 90, 90);
    COLORS_MAGIC.forEach((c, i) => shade.addColorStop(i / (COLORS_MAGIC.length - 1), c));
    ctx.fillStyle = shade;
    const dot = (x, y, d) => { ctx.moveTo(x + d / 2, y); ctx.arc(x, y, d / 2, 0, 2 * Math.PI); };
    ctx.beginPath();
    for (let r = 46, n = 0; r <= outer; r += step, n++) {
      const count = Math.floor(2 * Math.PI * r / step), ripple = 1 + amp * Math.sin(r * 0.16 - t * 3.2);
      const d = 1.7 * bold * grow / dense * ripple * (1.15 - r / outer * 0.5);
      const turn = t * (n % 2 === 0 ? 1 : -1) * (0.5 - r / outer * 0.25);
      for (let i = 0; i < count; i++) { const a = i / count * 2 * Math.PI + r * 0.05 + turn; dot(r * Math.cos(a), r * Math.sin(a), d); }
    }
    ctx.globalAlpha = Math.min(1, 0.55 * bold); ctx.fill();
    ctx.globalAlpha = 1; ctx.beginPath();
    const rr = 30 + (busy ? 4 : 0) + 3 * Math.sin(t * 4), spin = busy ? 1.2 : 0.6;
    for (let i = 0; i < 16; i++) {
      const a = i / 16 * 2 * Math.PI + t * spin, d = (4.2 + Math.sin(a * 2 + t * 2) * 0.8) * bold * Math.min(grow, 1.25) / Math.sqrt(dense);
      dot(rr * Math.cos(a), rr * Math.sin(a), d);
    }
    ctx.fill(); ctx.restore();
  }

  function draw(r, t) {
    const cv = r.canvas, w = cv.clientWidth, h = cv.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    const ctx = r.ctx; ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, w, h);
    const s = Math.min(w, h);
    const shade = ctx.createLinearGradient(0, 0, w, h);
    COLORS_MAGIC.forEach((c, i) => shade.addColorStop(i / (COLORS_MAGIC.length - 1), c));
    ctx.fillStyle = shade;
    (s >= 64 ? orbOf : ringOf)(ctx, w / 2, h / 2, s, t, r.busy);
  }

  let frame = 0, last = 0;
  const now = () => (reduceMq.matches ? 0 : performance.now() / 1000);
  function tick(ms) {
    frame = 0;
    if (ms - last >= 1000 / 30) { last = ms; live.forEach(r => { if (r.visible) draw(r, ms / 1000); }); }
    if (!reduceMq.matches && !document.hidden && [...live].some(r => r.visible)) frame = requestAnimationFrame(tick);
  }
  const wake = () => { if (!frame && !reduceMq.matches) frame = requestAnimationFrame(tick); };
  document.addEventListener('visibilitychange', wake);
  const seen = 'IntersectionObserver' in window ? new IntersectionObserver(entries => {
    entries.forEach(e => { const r = e.target._rodoRound; if (r) { r.visible = e.isIntersecting; if (r.visible) draw(r, now()); } });
    wake();
  }) : null;

  const DEFAULTS = { width: 240, busy: false };
  const QUIET = ['popIn', 'hop', 'hopTo', 'wave', 'nod', 'perk', 'sleep', 'wake', 'poke', 'lookAt', 'squish', 'giggle', 'jiggle',
    'jingle', 'burst', 'shiver', 'shake', 'catchFlake', 'pause', 'resume', 'readSurface', 'setState', 'select', 'think', 'blink', 'doBlink'];
  let uid = 0;

  class Rodo {
    constructor(container, options = {}) {
      this.o = { ...DEFAULTS, ...options };
      this.id = `rodo-${++uid}`;
      this.state = 'idle';
      const root = document.createElement('div');
      root.className = 'rodo-char rodo-round-live'; root.setAttribute('role', 'img'); root.setAttribute('aria-label', 'BaseLattice');
      root.style.cssText = 'position:relative;aspect-ratio:4/5;display:block';
      const canvas = document.createElement('canvas');
      canvas.setAttribute('aria-hidden', 'true');
      canvas.style.cssText = 'position:absolute;left:0;right:0;top:10%;margin:auto;width:100%;aspect-ratio:1;height:auto;display:block';
      root.append(canvas);
      container.append(root);
      this.root = root;
      this.r = { canvas, ctx: canvas.getContext('2d'), visible: !seen, busy: !!this.o.busy };
      root._rodoRound = this.r;
      live.add(this.r);
      this.apply();
      if (seen) seen.observe(root); else draw(this.r, now());
      wake();
    }
    get reduced() { return reduceMq.matches; }
    apply() {
      this.root.style.setProperty('--rodo-w', `${this.o.width}px`);
      this.root.style.width = `${this.o.width}px`;
      this.r.busy = !!this.o.busy;
      requestAnimationFrame(() => draw(this.r, now()));
    }
    set(options) { Object.assign(this.o, options); this.apply(); return this; }
    /** "Working on it": a stronger ripple and a quicker ring. */
    busy(on = true) { this.o.busy = !!on; this.r.busy = !!on; return this; }
    colorHex() { return null; }
    destroy() { this.dead = true; live.delete(this.r); seen?.unobserve(this.root); this.root.remove(); }
  }
  for (const name of QUIET) Rodo.prototype[name] = function () { return Promise.resolve(); };

  // Kept for older callers; there are no characters or colours to choose any more.
  Rodo.COLORS = {};
  Rodo.tintURL = () => Promise.reject(new Error('BaseLattice has no picture to recolour.'));
  Rodo.tintSpec = () => ({});
  Rodo.ARTS = ['round'];
  window.Rodo = Rodo;
})();
