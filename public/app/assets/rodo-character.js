/* Rodo: the character component (Step 1 + Step 2).
   new Rodo(container, options) builds one Rodo inside `container`.

   Step 1 — fits any background
     • reads the colour under his feet and tints his floor shadow from it
     • on dark surfaces: a faint mint floor glow and a soft edge (rim) light
     • uses the cleaned images (no grey fringe from the old background)
   Step 2 — small life
     • breathing, natural blinking (sometimes double), eyes that follow the pointer
       or a focused field, glances around when left alone, falls asleep
     • reactions: popIn, wave, nod, think, perk, sleep, wake, hopTo
   Everything stops for "reduce motion", and calm mode turns off every loop. */
(() => {
  // Where the pictures live. A page can say so on the script tag: <script src=".../rodo.js" data-assets="/app/assets/">
  const BASE = (document.currentScript && document.currentScript.dataset.assets) || 'assets/';
  const A = name => BASE + name;

  /* Each picture of Rodo, with where his eyes and feet are in it.
     standard: today's website picture (373×520, soft when shown big).
     hd:       the sharp Instagram picture (1122×1402, real fur detail; waving pose). */
  const SETS = {
    standard: {
      w: 373, h: 520, k: 1, feetX: .48, eyeY: .33, head: 1, look: 1,
      src: { old: A('rodo.webp'), clean: A('rodo-clean.png') },
      wave: { old: A('rodo-wave.webp'), clean: A('rodo-wave-clean.png') },
      eyes: [
        { x: 113.6, y: 172.4, rx: 16.5, ry: 18.5, top: '#d6c4ab', bottom: '#e2d0bb' },
        { x: 245.5, y: 172.4, rx: 16.5, ry: 18.5, top: '#b29f86', bottom: '#c3b39d' },
      ],
    },
    hd: {
      w: 1122, h: 1402, k: 2.45, feetX: .479, eyeY: .32, head: .5, look: .62,
      src: { old: A('rodo-hd.webp'), clean: A('rodo-hd.webp') },
      // Same picture with the fabric brought out (tools/enhance_fur.js).
      detail: { none: A('rodo-hd.webp'), light: A('rodo-hd-light.webp'), medium: A('rodo-hd-medium.webp'), strong: A('rodo-hd-strong.webp') },
      wave: null,
      eyes: [
        { x: 401.5, y: 457.5, rx: 39, ry: 40.5, top: '#e2ccb6', bottom: '#f5e5d6' },
        { x: 726.5, y: 442.5, rx: 39, ry: 42, top: '#d6c1ab', bottom: '#e8d3c0' },
      ],
    },
  };
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const ease = t => { const x = clamp(t); return x * x * (3 - 2 * x); };
  const blinkAt = t => t < 0 ? 0 : t < 80 ? ease(t / 80) : t < 120 ? 1 : 1 - ease((t - 120) / 140);
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const rand = (a, b) => a + Math.random() * (b - a);
  let uid = 0;

  const DEFAULTS = { art: 'standard', detail: 'medium', gloss: true, width: 240, floor: true, rim: true, clean: true, breathe: true, follow: true,
    blink: true, idle: true, sleepAfter: 0, calm: false, reduced: null };

  class Rodo {
    constructor(container, options = {}) {
      this.o = { ...DEFAULTS, ...options };
      this.S = SETS[this.o.art] || SETS.standard;
      this.id = `rodo-${++uid}`;
      this.look = { x: 0, y: 0, tx: 0, ty: 0 };   // eyes: current and target, -1..1
      this.lid = 0; this.lidHold = 0; this.squint = 0; this.wide = 1; this.fix = { x: 0, y: 0 }; this.anchor = { x: 0, y: 0 }; this.nextMicro = 0; this.headPose = { x: 0, y: 0, r: 0 };
      this.lastInput = performance.now(); this.lookTarget = null; this.glanceUntil = 0;
      this.state = 'idle'; this.busy = null;
      this.mq = matchMedia('(prefers-reduced-motion: reduce)');
      this.build(container);
      this.apply();
      this.onPointer = e => { this.pointer = { x: e.clientX, y: e.clientY }; this.poke(); };
      this.onLeave = () => { this.pointer = null; };
      addEventListener('pointermove', this.onPointer, { passive: true });
      document.addEventListener('pointerleave', this.onLeave);
      this.mq.addEventListener('change', () => this.apply());
      this.loop = this.loop.bind(this); requestAnimationFrame(this.loop);
      this.scheduleBlink();
    }

    get reduced() { return this.o.reduced ?? this.mq.matches; }
    get alive() { return !this.reduced && !this.o.calm; }

    build(container) {
      const id = this.id, root = document.createElement('div'), S = this.S, k = S.k;
      root.className = 'rodo-char'; root.setAttribute('role', 'img'); root.setAttribute('aria-label', 'Rodo');
      const eyeDefs = S.eyes.map((e, i) => `
        <linearGradient id="${id}-skin${i}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${e.top}"/><stop offset="1" stop-color="${e.bottom}"/></linearGradient>
        <linearGradient id="${id}-lid${i}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${e.top}"/><stop offset=".78" stop-color="${e.bottom}"/><stop offset="1" stop-color="${e.top}"/></linearGradient>
        <mask id="${id}-socket${i}" maskContentUnits="userSpaceOnUse"><ellipse cx="${e.x}" cy="${e.y}" rx="${e.rx + 7 * k}" ry="${e.ry + 7 * k}" fill="url(#${id}-feather-wide)"/></mask>
        <mask id="${id}-pupil${i}" maskContentUnits="userSpaceOnUse"><ellipse cx="${e.x}" cy="${e.y}" rx="${e.rx + k}" ry="${e.ry + k}" fill="url(#${id}-feather)"/></mask>
        <mask id="${id}-glass${i}" maskContentUnits="userSpaceOnUse"><ellipse cx="${e.x}" cy="${e.y}" rx="${e.rx * .9}" ry="${e.ry * .9}" fill="url(#${id}-feather)"/></mask>`).join('');
      const eyes = S.eyes.map((e, i) => `
        <g data-eye="${i}">
          <!-- Behind the moving eye: his own fur from around the eye, shrunk toward the eye's centre,
               so the uncovered edge shows real fur texture instead of a flat colour. -->
          <g data-socket mask="url(#${id}-socket${i})" opacity="0"><image data-src width="${S.w}" height="${S.h}" transform="translate(${e.x} ${e.y}) scale(.6) translate(${-e.x} ${-e.y})"/></g>
          <g data-pupil><g mask="url(#${id}-pupil${i})"><image data-src width="${S.w}" height="${S.h}"/></g>
            <g data-gloss mask="url(#${id}-glass${i})">
              <ellipse cx="${e.x - e.rx * .05}" cy="${e.y - e.ry * .2}" rx="${e.rx * .95}" ry="${e.ry * .75}" fill="url(#${id}-sheen)" style="mix-blend-mode:screen"/>
              <ellipse cx="${e.x + e.rx * .1}" cy="${e.y + e.ry * .62}" rx="${e.rx * .62}" ry="${e.ry * .26}" fill="url(#${id}-bounce)" style="mix-blend-mode:screen"/>
              <!-- Light passing through the glass bead glows warm on the side opposite the highlight. -->
              <ellipse cx="${e.x + e.rx * .2}" cy="${e.y + e.ry * .42}" rx="${e.rx * .5}" ry="${e.ry * .34}" transform="rotate(-25 ${e.x + e.rx * .2} ${e.y + e.ry * .42})" fill="url(#${id}-caustic)" style="mix-blend-mode:screen"/>
            </g></g>
          <g data-sparkle>
            <ellipse cx="${e.x - e.rx * .3}" cy="${e.y - e.ry * .42}" rx="${e.rx * .22}" ry="${e.ry * .16}" transform="rotate(-28 ${e.x - e.rx * .3} ${e.y - e.ry * .42})" fill="url(#${id}-spark)"/>
            <circle cx="${e.x + e.rx * .34}" cy="${e.y + e.ry * .3}" r="${e.rx * .08}" fill="url(#${id}-spark)" opacity=".85"/>
            <path d="M${e.x + e.rx * .18} ${e.y - e.ry * .62} A${e.rx * .7} ${e.ry * .7} 0 0 1 ${e.x + e.rx * .6} ${e.y - e.ry * .18}" fill="none" stroke="#fff" stroke-width="${e.rx * .06}" stroke-linecap="round" opacity=".35"/>
          </g>
          <g mask="url(#${id}-socket${i})">
            <path data-lid fill="url(#${id}-lid${i})" filter="url(#${id}-fur)"/>
            <path data-lower fill="url(#${id}-skin${i})" filter="url(#${id}-fur)"/>
            <path data-crease fill="none" stroke="#6b4a36" stroke-width="${1.2 * k}" stroke-linecap="round" opacity="0" filter="url(#${id}-fur)"/>
            <path data-lid-edge fill="none" stroke="#3b2a22" stroke-width="${1.3 * k}" stroke-linecap="round" opacity="0" filter="url(#${id}-fur)"/>
            <path data-lash d="M${e.x - 14 * k} ${e.y + k} Q${e.x} ${e.y + 9 * k} ${e.x + 14 * k} ${e.y + k}" fill="none" stroke="#3b2a22" stroke-width="${2.6 * k}" stroke-linecap="round" opacity="0"/>
          </g>
        </g>`).join('');
      root.innerHTML = `
        <svg class="rodo-defs" aria-hidden="true"><defs>
          <filter id="${id}-rim" x="-10%" y="-10%" width="120%" height="120%" color-interpolation-filters="sRGB">
            <feOffset in="SourceAlpha" data-rim-a dx="-4" dy="3" result="oa"/>
            <feComposite in="SourceAlpha" in2="oa" operator="out" result="ea"/>
            <feOffset in="SourceAlpha" data-rim-b dx="4" dy="3" result="ob"/>
            <feComposite in="SourceAlpha" in2="ob" operator="out" result="eb"/>
            <feMerge result="e"><feMergeNode in="ea"/><feMergeNode in="eb"/></feMerge>
            <feGaussianBlur in="e" data-rim-blur stdDeviation="1.6" result="eblur"/>
            <feComposite in="eblur" in2="SourceAlpha" operator="in" result="emask"/>
            <feFlood flood-color="#d9f6f0" style="flood-opacity: var(--rodo-rim)"/>
            <feComposite in2="emask" operator="in" result="rim"/>
            <feBlend in="rim" in2="SourceGraphic" mode="screen"/>
          </filter>
        </defs></svg>
        <div class="rodo-floor"><div class="rodo-floor-inner"><span class="glow"></span><span class="soft"></span><span class="contact"></span></div></div>
        <div class="rodo-actor"><div class="rodo-breath"><div class="rodo-art">
          <img class="rodo-body" alt="" draggable="false">
          <div class="rodo-head">
            <img alt="" draggable="false">
            <svg class="rodo-face" viewBox="0 0 ${S.w} ${S.h}" aria-hidden="true">
              <defs>
                <radialGradient id="${id}-feather"><stop offset="0" stop-color="#fff"/><stop offset=".7" stop-color="#fff"/><stop offset="1" stop-color="#000"/></radialGradient>
                <radialGradient id="${id}-sheen" cx=".38" cy=".3" r=".7"><stop offset="0" stop-color="#fff" stop-opacity=".2"/><stop offset=".4" stop-color="#fff" stop-opacity=".05"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
                <radialGradient id="${id}-bounce" cx=".55" cy=".5" r=".5"><stop offset="0" style="stop-color: var(--rodo-eye-room, #cdeee7)" stop-opacity=".4"/><stop offset="1" style="stop-color: var(--rodo-eye-room, #cdeee7)" stop-opacity="0"/></radialGradient>
                <radialGradient id="${id}-caustic" cx=".5" cy=".55" r=".5"><stop offset="0" stop-color="#d49a62" stop-opacity=".5"/><stop offset=".55" stop-color="#8f532c" stop-opacity=".22"/><stop offset="1" stop-color="#5a2f18" stop-opacity="0"/></radialGradient>
                <radialGradient id="${id}-spark"><stop offset="0" stop-color="#fff"/><stop offset=".7" stop-color="#fff"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
                <radialGradient id="${id}-feather-wide"><stop offset="0" stop-color="#fff"/><stop offset=".82" stop-color="#fff"/><stop offset="1" stop-color="#000"/></radialGradient>
                <filter id="${id}-fur" x="-20%" y="-20%" width="140%" height="140%">
                  <feGaussianBlur in="SourceGraphic" stdDeviation=".5" result="b"/>
                  <feTurbulence type="fractalNoise" baseFrequency="1.1" numOctaves="2" seed="4" result="n"/>
                  <feColorMatrix in="n" type="matrix" values="0 0 0 0 .3  0 0 0 0 .24  0 0 0 0 .18  0 0 0 .35 -.05" result="g"/>
                  <feComposite in="g" in2="b" operator="in" result="g2"/>
                  <feMerge><feMergeNode in="b"/><feMergeNode in="g2"/></feMerge>
                </filter>
                <filter id="${id}-fur-soft" x="-20%" y="-20%" width="140%" height="140%">
                  <feGaussianBlur in="SourceGraphic" stdDeviation="${.6 * k}" result="b"/>
                  <feTurbulence type="fractalNoise" baseFrequency="${(1.1 / k).toFixed(3)}" numOctaves="2" seed="7" result="n"/>
                  <feColorMatrix in="n" type="matrix" values="0 0 0 0 .55  0 0 0 0 .48  0 0 0 0 .4  0 0 0 .14 -.02" result="g"/>
                  <feComposite in="g" in2="b" operator="in" result="g2"/>
                  <feMerge><feMergeNode in="b"/><feMergeNode in="g2"/></feMerge>
                </filter>
                ${eyeDefs}
              </defs>
              ${eyes}
            </svg>
          </div>
          <img class="rodo-wave" alt="" draggable="false">
        </div></div></div>
        <div class="rodo-bubble rodo-z" aria-hidden="true"><span>z</span><span>z</span><span>z</span></div>
        <div class="rodo-bubble rodo-dots" aria-hidden="true"><span></span><span></span><span></span></div>`;
      container.append(root);
      this.root = root;
      this.art = root.querySelector('.rodo-art'); this.actor = root.querySelector('.rodo-actor');
      this.head = root.querySelector('.rodo-head'); this.floor = root.querySelector('.rodo-floor-inner');
      this.eyes = [...root.querySelectorAll('[data-eye]')].map((g, i) => ({
        g, e: S.eyes[i], socket: g.querySelector('[data-socket]'), pupil: g.querySelector('[data-pupil]'),
        gloss: g.querySelector('[data-gloss]'), sparkle: g.querySelector('[data-sparkle]'),
        lid: g.querySelector('[data-lid]'), lower: g.querySelector('[data-lower]'), crease: g.querySelector('[data-crease]'), edge: g.querySelector('[data-lid-edge]'), lash: g.querySelector('[data-lash]'),
      }));
      root.style.setProperty('--rodo-rim-filter', `url(#${id}-rim)`);
      root.style.aspectRatio = `${S.w} / ${S.h}`;
      root.style.setProperty('--rodo-feet-x', `${S.feetX * 100}%`);
      root.dataset.art = this.o.art;
    }

    /* Apply options to the DOM. Call after changing this.o. */
    apply() {
      const o = this.o, r = this.root, kind = o.clean ? 'clean' : 'old';
      r.style.setProperty('--rodo-w', `${o.width}px`);
      const S = this.S, src = S.detail ? (S.detail[o.detail] || S.detail.medium) : S.src[kind];
      r.querySelector('.rodo-body').src = src; r.querySelector('.rodo-head img').src = src;
      const wave = r.querySelector('.rodo-wave');
      if (S.wave) wave.src = S.wave[kind]; else wave.hidden = true;
      r.querySelectorAll('[data-src]').forEach(n => n.setAttribute('href', src));
      r.dataset.floor = o.floor ? 'on' : 'off'; r.dataset.rim = o.rim ? 'on' : 'off';
      // Browsers can't draw the edge-light filter on a huge Rodo (it gets cut off), so it is
      // only used up to about 2400 screen pixels wide; at that size it is barely visible anyway.
      r.dataset.rimFits = String(o.width * (devicePixelRatio || 1) <= 2400);
      r.dataset.breathe = o.breathe && this.alive ? 'on' : 'off';
      r.dataset.reduced = String(this.reduced);
      // The edge light scales with his size.
      const k = o.width / 260;
      r.querySelector('[data-rim-a]').setAttribute('dx', (-4 * k).toFixed(2));
      r.querySelector('[data-rim-b]').setAttribute('dx', (4 * k).toFixed(2));
      r.querySelectorAll('[data-rim-a],[data-rim-b]').forEach(n => n.setAttribute('dy', (3 * k).toFixed(2)));
      r.querySelector('[data-rim-blur]').setAttribute('stdDeviation', (1.6 * k).toFixed(2));
      if (!this.alive && this.state === 'sleep') this.wake();
      this.readSurface();
    }
    destroy() {
      this.dead = true; clearTimeout(this.blinkTimer);
      removeEventListener('pointermove', this.onPointer); document.removeEventListener('pointerleave', this.onLeave);
      this.root.remove();
    }
    set(options) { Object.assign(this.o, options); this.apply(); }

    /* ---------- Step 1: read the surface under his feet ---------- */
    readSurface() {
      const rect = this.root.getBoundingClientRect();
      const x = rect.left + rect.width * this.S.feetX, y = rect.bottom - rect.height * .012 - 1;
      let el = null;
      for (const hit of document.elementsFromPoint(x, y)) { if (!hit.closest('.rodo-char')) { el = hit; break; } }
      if (!el) el = this.root.parentElement;   // off-screen: use the box he stands in
      let rgb = [255, 255, 255];
      for (let n = el; n; n = n.parentElement) {
        const m = getComputedStyle(n).backgroundColor.match(/[\d.]+/g);
        if (m && (m[3] === undefined || +m[3] > .5)) { rgb = m.slice(0, 3).map(Number); break; }
      }
      const key = rgb.join();
      if (key === this.surfaceKey) return;
      this.surfaceKey = key; this.paintSurface(rgb);
    }
    paintSurface([r, g, b]) {
      const lin = c => { c /= 255; return c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4; };
      const L = .2126 * lin(r) + .7152 * lin(g) + .0722 * lin(b);
      const s = this.root.style;
      if (L >= .18) {
        // Light surface: the shadow is the surface colour, darkened (how real shadows look).
        const d = (c, k) => Math.round(c * k);
        s.setProperty('--rodo-contact', `rgba(${d(r, .16)},${d(g, .2)},${d(b, .2)},.55)`);
        s.setProperty('--rodo-soft', `rgba(${d(r, .25)},${d(g, .3)},${d(b, .3)},.2)`);
        s.setProperty('--rodo-glow', 'rgba(160,214,204,0)');
        s.setProperty('--rodo-rim', '0');
        s.setProperty('--rodo-eye-room', `rgb(${Math.round(r * .8 + 40)},${Math.round(g * .8 + 40)},${Math.round(b * .8 + 40)})`);
        this.root.dataset.rimActive = 'false';
      } else {
        // Dark surface: a dark shadow is nearly invisible, so a faint mint floor glow
        // and an edge light do the work of placing him in the scene.
        const t = 1 - L / .18;
        s.setProperty('--rodo-contact', `rgba(0,0,0,${(.55 + .3 * (1 - t)).toFixed(2)})`);
        s.setProperty('--rodo-soft', 'rgba(0,0,0,.35)');
        s.setProperty('--rodo-glow', `rgba(160,214,204,${(.08 + .1 * t).toFixed(3)})`);
        s.setProperty('--rodo-rim', (.25 + .4 * t).toFixed(3));
        s.setProperty('--rodo-eye-room', '#86b3aa');
        this.root.dataset.rimActive = 'true';
      }
      this.root.dataset.surface = L >= .18 ? 'light' : 'dark';
    }

    /* ---------- Step 2: the frame loop (eyes, lids, head) ---------- */
    poke() { this.lastInput = performance.now(); if (this.state === 'sleep' && this.wakeOnInput) this.wake(); }
    lookAt(target) { this.lookTarget = target; this.poke(); }   // element, {x,y} in -1..1, or null

    loop(now) {
      if (this.dead) return;
      // When the page removes Rodo (a screen re-renders), he stops and cleans up by himself.
      if (this.root.isConnected) this.seen = true;
      else if (this.seen) { this.destroy(); return; }
      requestAnimationFrame(this.loop);
      const o = this.o, live = this.alive;
      // Where should the eyes go?
      let tx = 0, ty = 0;
      if (this.forcedLook) ({ x: tx, y: ty } = this.forcedLook);
      else if (live && o.follow && this.lookTarget instanceof Element) ({ x: tx, y: ty } = this.vectorTo(this.lookTarget));
      else if (live && o.follow && this.lookTarget) ({ x: tx, y: ty } = this.lookTarget);
      else if (live && o.idle && now < this.glanceUntil) ({ x: tx, y: ty } = this.glance);
      else if (live && o.follow && this.pointer && now - this.lastInput < 4000) ({ x: tx, y: ty } = this.vectorTo(this.pointer));
      if (live && o.idle && !this.forcedLook && now - this.lastInput > 3500 && now > this.glanceUntil + 1800 && Math.random() < .012) {
        this.glance = { x: rand(-1, 1) * .9, y: rand(-.3, .7) }; this.glanceUntil = now + rand(900, 1700);
      }
      if (this.state === 'sleep') tx = ty = 0;
      // Real eyes jump to a point and hold (fixation), make tiny shifts while holding,
      // and often blink when the jump is big.
      const f = this.fix, a = this.anchor, jump = Math.hypot(tx - a.x, ty - a.y);
      if (this.reduced || jump > .14) {
        if (live && jump > .65 && o.blink && this.state !== 'sleep' && Math.random() < .45) this.blink();
        a.x = f.x = tx; a.y = f.y = ty; this.nextMicro = now + rand(500, 1600);
      } else if (live && now > this.nextMicro && this.state !== 'sleep') {
        // A tiny shift around the same point, or back to it.
        const back = Math.random() < .4;
        f.x = a.x + (back ? 0 : rand(-.22, .22)); f.y = a.y + (back ? 0 : rand(-.15, .15));
        this.nextMicro = now + rand(450, 1700);
      }
      const k = this.reduced ? 1 : .42;
      this.look.x += (f.x - this.look.x) * k; this.look.y += (f.y - this.look.y) * k;
      if (live && o.sleepAfter && this.state === 'idle' && !this.busy && now - this.lastInput > o.sleepAfter) this.sleep();
      this.drawFace(now);
    }

    vectorTo(t) {
      const r = this.root.getBoundingClientRect();
      const ex = r.left + r.width * this.S.feetX, ey = r.top + r.height * this.S.eyeY;
      let px, py;
      if (t instanceof Element) { const b = t.getBoundingClientRect(); px = b.left + Math.min(b.width, 40 + (t.value?.length || 0) * 8); py = b.top + b.height / 2; }
      else { px = t.x; py = t.y; }
      const dx = px - ex, dy = py - ey, d = Math.hypot(dx, dy) || 1, reach = clamp(d / 260);
      return { x: dx / d * reach, y: dy / d * reach };
    }

    drawFace(now) {
      // Blink value: scheduled blinks plus any held closure (sleep, squint).
      let blink = this.blinkStart != null ? blinkAt(now - this.blinkStart) : 0;
      if (this.blinkStart != null && now - this.blinkStart > 270) this.blinkStart = null;
      blink = Math.max(blink, this.lidHold);
      const k = this.S.k, reach = (this.S.look || 1) * k, lx = this.look.x * 3.4 * reach, ly = this.look.y * 2.6 * reach, w = this.wide;
      const away = clamp(Math.hypot(lx, ly) / (1.2 * k)) * (this.root.dataset.pose === 'wave' ? 0 : 1);
      const shine = this.o.gloss ? 1 : 0, glint = shine * (this.alive ? .85 + .15 * Math.sin(now / 900) : 1) * (1 + (w - 1) * 2);
      const sq = this.squint;
      for (const { e, socket, pupil, gloss, sparkle, lid, lower, crease, edge, lash } of this.eyes) {
        socket.setAttribute('opacity', (Math.max(away, Math.abs(w - 1) * 8)).toFixed(3));
        pupil.setAttribute('transform', `translate(${(e.x + lx).toFixed(2)} ${(e.y + ly).toFixed(2)}) scale(${w.toFixed(3)}) translate(${-e.x} ${-e.y})`);
        gloss.setAttribute('opacity', shine);
        // Catchlights follow the eye only half way: they belong to the light, not the eye.
        sparkle.setAttribute('transform', `translate(${(e.x + lx * .5).toFixed(2)} ${(e.y + ly * .5).toFixed(2)}) scale(${(w * (1 + (w - 1))).toFixed(3)}) translate(${-e.x} ${-e.y})`);
        sparkle.setAttribute('opacity', Math.min(1, glint).toFixed(3));
        // Upper lid comes down with a gently curved lower edge.
        const top = e.y - e.ry - 5 * k, edgeY = top + (2 * e.ry + 8 * k) * blink, x0 = e.x - e.rx - 6 * k, x1 = e.x + e.rx + 6 * k, sag = 6 * k * blink;
        lid.setAttribute('d', blink < .02 ? '' : `M${x0} ${top - 2 * k}H${x1}V${edgeY}Q${e.x} ${edgeY + sag} ${x0} ${edgeY}Z`);
        edge.setAttribute('d', `M${x0 + 8 * k} ${edgeY + k}Q${e.x} ${edgeY + sag + k} ${x1 - 8 * k} ${edgeY + k}`);
        edge.setAttribute('opacity', (blink > .05 && blink < .9 ? .38 : 0).toString());
        lash.setAttribute('opacity', clamp((blink - .8) / .2).toFixed(2));
        // Smiling eyes: the cheek pushes the lower lid up in a soft arch.
        // The lid's corners stay low and its middle rises, like a cheek pushing up.
        const bottom = e.y + e.ry + 5 * k, lowY = bottom - (e.ry * .55 + 3 * k) * sq, arch = (e.ry * 1.3) * sq;
        const lx0 = e.x - e.rx - 3 * k, lx1 = e.x + e.rx + 3 * k;
        lower.setAttribute('d', sq < .02 ? '' : `M${lx0 - 6 * k} ${bottom + 4 * k}H${lx1 + 6 * k}V${lowY + 4 * k}L${lx1} ${lowY}Q${e.x} ${lowY - arch} ${lx0} ${lowY}L${lx0 - 6 * k} ${lowY + 4 * k}Z`);
        crease.setAttribute('d', `M${lx0 + 4 * k} ${lowY + 1.5 * k}Q${e.x} ${lowY - arch + 2.5 * k} ${lx1 - 4 * k} ${lowY + 1.5 * k}`);
        crease.setAttribute('opacity', (clamp(sq * 3) * .32).toFixed(3));
      }
      // The head follows the eyes a little.
      const hp = this.headPose, follow = this.reduced ? 0 : 1, px = this.o.width / 260, hm = this.S.head;
      this.head.style.transform = `translate(${((hp.x + this.look.x * 1.2 * follow) * px * hm).toFixed(2)}px, ${(hp.y * px * hm).toFixed(2)}px) rotate(${((hp.r + this.look.x * 1.1 * follow) * hm).toFixed(2)}deg)`;
    }

    scheduleBlink() {
      clearTimeout(this.blinkTimer);
      this.blinkTimer = setTimeout(() => {
        if (this.o.blink && this.alive && this.state !== 'sleep') {
          this.blink();
          if (Math.random() < .18) setTimeout(() => this.blink(), 330);   // sometimes a double blink
        }
        this.scheduleBlink();
      }, rand(2200, 6000));
    }
    blink() { this.blinkStart = performance.now(); }

    /* ---------- Reactions ---------- */
    async run(name, fn) {
      this.cancelled = false; this.busy = name; this.poke();
      try { await fn(); } finally { if (this.busy === name) this.busy = null; }
    }
    animate(el, frames, opts) {
      if (this.reduced) return Promise.resolve();
      return el.animate(frames, { fill: 'none', ...opts }).finished.catch(() => {});
    }
    tweenHead(to, ms) {
      const from = { ...this.headPose }, start = performance.now();
      if (this.reduced) { Object.assign(this.headPose, to); return Promise.resolve(); }
      return new Promise(res => {
        const step = now => {
          const t = ease((now - start) / ms);
          for (const k of Object.keys(to)) this.headPose[k] = from[k] + (to[k] - from[k]) * t;
          t < 1 ? requestAnimationFrame(step) : res();
        };
        requestAnimationFrame(step);
      });
    }
    tweenValue(key, to, ms) {
      const from = this[key], start = performance.now();
      if (this.reduced) { this[key] = to; return Promise.resolve(); }
      return new Promise(res => { const step = now => { const t = ease((now - start) / ms); this[key] = from + (to - from) * t; t < 1 ? requestAnimationFrame(step) : res(); }; requestAnimationFrame(step); });
    }
    tweenLid(to, ms) {
      const from = this.lidHold, start = performance.now();
      if (this.reduced) { this.lidHold = to; return Promise.resolve(); }
      return new Promise(res => {
        const step = now => { const t = ease((now - start) / ms); this.lidHold = from + (to - from) * t; t < 1 ? requestAnimationFrame(step) : res(); };
        requestAnimationFrame(step);
      });
    }

    /** Arrive: a little jump up from the floor, squash on landing. */
    popIn() {
      return this.run('popIn', async () => {
        if (this.state === 'sleep') this.wake();
        if (this.reduced) { await this.animate(this.actor, [{ opacity: 0 }, { opacity: 1 }], { duration: 1 }); this.root.animate([{ opacity: 0 }, { opacity: 1 }], 250); return; }
        const d = 950;
        this.floor.animate([
          { transform: 'scale(.15)', opacity: 0 }, { transform: 'scale(.55)', opacity: .5, offset: .3 },
          { transform: 'scale(.5)', opacity: .45, offset: .55 }, { transform: 'scale(1.1)', opacity: 1, offset: .74 },
          { transform: 'scale(1)', opacity: 1 }], { duration: d, easing: 'linear' });
        await this.animate(this.actor, [
          { transform: 'translateY(4%) scale(.3,.3)', opacity: 0 },
          { transform: 'translateY(-16%) scale(.9,1.12)', opacity: 1, offset: .3, easing: 'cubic-bezier(.2,.7,.4,1)' },
          { transform: 'translateY(-21%) scale(1,1)', offset: .52, easing: 'cubic-bezier(.6,0,.9,.5)' },
          { transform: 'translateY(0) scale(1.09,.9)', offset: .74, easing: 'ease-out' },
          { transform: 'translateY(0) scale(.98,1.03)', offset: .88 },
          { transform: 'translateY(0) scale(1,1)' }], { duration: d });
        await wait(120); this.blink();
      });
    }

    /** One small hop sideways by `dx` pixels (the caller moves him; this is the bounce). */
    hop(ms = 420) {
      if (this.reduced) return Promise.resolve();
      this.floor.animate([{ transform: 'scale(1)', opacity: 1 }, { transform: 'scale(.7)', opacity: .6, offset: .5 }, { transform: 'scale(1.06)', opacity: 1, offset: .85 }, { transform: 'scale(1)', opacity: 1 }], { duration: ms });
      return this.animate(this.actor, [
        { transform: 'translateY(0) scale(1.04,.95)' },
        { transform: 'translateY(-9%) scale(.97,1.05)', offset: .45, easing: 'ease-in' },
        { transform: 'translateY(0) scale(1.06,.93)', offset: .85 },
        { transform: 'translateY(0) scale(1,1)' }], { duration: ms, easing: 'ease-out' });
    }

    /** Wave hello: switch to the waving pose with a little sway. */
    wave() {
      return this.run('wave', async () => {
        if (this.state === 'sleep') { this.wake(); await wait(500); }
        this.forcedLook = { x: 0, y: 0 };
        if (this.S.wave) this.root.dataset.pose = 'wave';
        this.tweenValue('squint', .45, 220);
        await this.animate(this.art, [{ transform: 'rotate(0)' }, { transform: 'rotate(-1.6deg)' }, { transform: 'rotate(1.2deg)' }, { transform: 'rotate(-1.2deg)' }, { transform: 'rotate(.8deg)' }, { transform: 'rotate(0)' }], { duration: 1700, easing: 'ease-in-out' });
        if (this.reduced) await wait(1400);
        this.root.dataset.pose = ''; this.forcedLook = null; this.tweenValue('squint', 0, 300); this.blink();
      });
    }

    /** "Got it": two small nods with a happy squint. */
    nod() {
      return this.run('nod', async () => {
        if (this.state === 'sleep') this.wake();
        this.tweenValue('squint', .55, 160);
        await this.tweenHead({ y: 4.5, r: 0 }, 170); await this.tweenHead({ y: -.5 }, 170);
        await this.tweenHead({ y: 3 }, 150); await this.tweenHead({ y: 0 }, 200);
        await this.tweenValue('squint', 0, 320);
      });
    }

    /** Thinking: head tilts, eyes look up to the side, dots. */
    think(ms = 2600) {
      return this.run('think', async () => {
        if (this.state === 'sleep') this.wake();
        this.state = 'think'; this.root.dataset.state = 'think';
        this.forcedLook = { x: .85, y: -.9 };
        await this.tweenHead({ r: -3, y: -1 }, 380);
        await wait(ms); this.blink();
        this.forcedLook = null; this.state = 'idle'; this.root.dataset.state = '';
        await this.tweenHead({ r: 0, y: 0 }, 380);
      });
    }

    /** Something needs attention: a quick lift, eyes open wide, looks at you. */
    perk() {
      return this.run('perk', async () => {
        if (this.state === 'sleep') this.wake();
        this.forcedLook = { x: 0, y: .2 };
        const up = this.animate(this.actor, [{ transform: 'translateY(0) scale(1,1)' }, { transform: 'translateY(-4%) scale(.97,1.05)', offset: .35 }, { transform: 'translateY(0) scale(1.04,.96)', offset: .7 }, { transform: 'translateY(0) scale(1,1)' }], { duration: 480, easing: 'ease-out' });
        this.tweenHead({ y: -3 }, 160);
        await this.tweenWide(1.12, 140);
        await up; await wait(500);
        this.tweenHead({ y: 0 }, 300); await this.tweenWide(1, 300);
        this.forcedLook = null; this.blink();
      });
    }
    tweenWide(to, ms) {
      const from = this.wide, start = performance.now();
      if (this.reduced) { this.wide = to; return Promise.resolve(); }
      return new Promise(res => { const step = now => { const t = ease((now - start) / ms); this.wide = from + (to - from) * t; t < 1 ? requestAnimationFrame(step) : res(); }; requestAnimationFrame(step); });
    }

    /** Doze off: eyes close slowly, head droops, slower deeper breaths, z's. */
    sleep() {
      if (this.state === 'sleep') return Promise.resolve();
      return this.run('sleep', async () => {
        this.state = 'sleep'; this.root.dataset.state = 'sleep'; this.wakeOnInput = false;
        await this.tweenLid(.55, 700); await wait(400);
        await this.tweenLid(.4, 400); await wait(300);
        await Promise.all([this.tweenLid(1, 900), this.tweenHead({ r: 2.5, y: 4 }, 1300)]);
        setTimeout(() => { this.wakeOnInput = true; }, 1200);
      });
    }
    wake() {
      if (this.state !== 'sleep') return;
      this.state = 'idle'; this.root.dataset.state = ''; this.wakeOnInput = false; this.lastInput = performance.now();
      this.tweenHead({ r: 0, y: 0 }, 400);
      this.tweenLid(0, 260).then(() => { setTimeout(() => this.blink(), 250); setTimeout(() => this.blink(), 600); });
    }
  }

  window.Rodo = Rodo;
})();
