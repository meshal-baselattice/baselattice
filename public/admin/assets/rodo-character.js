/* Rodo: the character component. new Rodo(container, options) shows Rodo inside `container`:
   his picture (recoloured when a colour is chosen) and a blink every few seconds. Nothing else moves.
   The reduce-motion setting turns the blink off too. */
(() => {
  // Where the pictures live. A page can say so on the script tag: <script src=".../rodo.js" data-assets="/app/assets/">
  const BASE = (document.currentScript && document.currentScript.dataset.assets) || 'assets/';
  const A = name => BASE + name;

  /* Each picture of Rodo, with where his eyes and feet are in it.
     standard: today's website picture (373×520, soft when shown big).
     hd:       the sharp Instagram picture (1122×1402, real fur detail; waving pose). */
  const SETS = {
    standard: {
      // Rodo (the fluffy pink heart, Dec 2026), 373×520. The picture fills the width, feet on the old
      // line. His eyes are printed glossy black ovals; the lids are drawn over them in his fur colours.
      w: 373, h: 520, k: 1, feetX: .5, eyeY: .445, head: 1, look: 1, cut: [57, 60, 60, 63],
      src: { old: A('rodo.webp'), clean: A('rodo.webp') },
      wave: { old: A('rodo-wave.webp'), clean: A('rodo-wave.webp') },
      eyes: [
        { x: 161.5, y: 231.2, rx: 5.7, ry: 10.7, top: '#9d274b', bottom: '#922143' },
        { x: 196.2, y: 231.2, rx: 5.7, ry: 10.7, top: '#912045', bottom: '#801637' },
      ],
      // Christmas outfit: where the hat (on his middle bump), the bell (at the heart's point) and the snowflake spot (between his eyes) sit.
      xmas: { hat: { x: 186.5, y: 140.3, r: -6, s: .26 }, bell: { x: 186.5, y: 360.5, s: .38 }, nose: { x: 178.9, y: 250.3 } },
    },
    hd: {
      // Rodo (Dec 2026, rodo-hd-medium.webp 640×800) drawn in the 1122×1402 frame.
      w: 1122, h: 1402, k: 2.45, feetX: .5, eyeY: .4, head: .5, look: .62, cut: [54, 57, 57, 60],
      src: { old: A('rodo-hd-medium.webp'), clean: A('rodo-hd-medium.webp') },
      detail: { none: A('rodo-hd-medium.webp'), light: A('rodo-hd-medium.webp'), medium: A('rodo-hd-medium.webp'), strong: A('rodo-hd-medium.webp') },
      wave: null,
      eyes: [
        { x: 485.7, y: 560.2, rx: 17.1, ry: 32.1, top: '#9d274b', bottom: '#922143' },
        { x: 590.1, y: 560.2, rx: 17.1, ry: 32.1, top: '#912045', bottom: '#801637' },
      ],
      xmas: { hat: { x: 561.0, y: 286.5, r: -6, s: .78 }, bell: { x: 561.0, y: 949.0, s: 1.1 }, nose: { x: 537.9, y: 617.4 } },
    },
    /* Sitting (640×905, the client's picture): Classic Rodo sitting and waving, used on the
       admin's phone sign-in, where his lower legs are drawn as separate swinging pieces. */
    sit: {
      w: 640, h: 905, k: 1.4, feetX: .5, eyeY: .29, head: .5, look: .62,
      src: { old: A('rodo-sit.webp'), clean: A('rodo-sit.webp') },
      detail: { none: A('rodo-sit.webp'), light: A('rodo-sit.webp'), medium: A('rodo-sit.webp'), strong: A('rodo-sit.webp') },
      wave: null,
      eyes: [
        { x: 248.7, y: 267.4, rx: 23, ry: 25, top: '#dfcbb5', bottom: '#f8e7d7' },
        { x: 429.4, y: 257.9, rx: 23, ry: 25, top: '#c1a98f', bottom: '#e7d4c2' },
      ],
    },
    /* Christmas edition (1818×2272, the client's picture): Santa hat and suit are part of the
       picture, so nothing is drawn on top. Same pose and rig as the HD picture, 1.62× larger. */
    xmas: {
      w: 1818, h: 2272, k: 3.97, feetX: .48, eyeY: .323, head: .5, look: .62,
      src: { old: A('rodo-xmas.webp'), clean: A('rodo-xmas.webp') },
      detail: { none: A('rodo-xmas.webp'), light: A('rodo-xmas-light.webp'), medium: A('rodo-xmas-medium.webp'), strong: A('rodo-xmas-strong.webp') },
      wave: null,
      eyes: [
        { x: 652.3, y: 748.2, rx: 66.5, ry: 71.5, top: '#d9c3ac', bottom: '#f9eada' },
        { x: 1178.8, y: 719.4, rx: 67, ry: 71.5, top: '#baa48a', bottom: '#e6d5c2' },
      ],
      // Snowflakes land on his nose; sparkles burst from the pom-pom in the picture.
      xmas: { nose: { x: 915, y: 820 }, burst: { x: 1670, y: 410 }, always: true },
    },
    /* Squishy edition (1721×2400, the client's picture): glittery red jelly, arms up, open smile.
       Squish is on by default: press him and he squashes, let go and he wobbles like jelly.
       cut: where the body layer starts and the head layer ends (% of height); his paws start
       right under his chin, so the head layer stops higher than on the plush pictures. */
    squishy: {
      w: 1721, h: 2400, k: 4.42, feetX: .465, eyeY: .329, head: .5, look: .62, squishy: true, cut: [46, 49, 50, 53],
      // Colour changes the red jelly; cheeks and mouth are kept by position (their red is too close to the jelly's).
      // keepHue: inside those areas only the coral cheek / tongue colours (hue ≥ ~21°) are kept; the jelly around them (12–19°) still changes.
      tint: { hue: [350, 48], fade: [10, 12], L0: .42, C0: .12, minC: .04, keepHue: 22.5, keep: [[424, 933, 115, 88], [1261, 922, 115, 88], [837, 1040, 140, 100]] },
      src: { old: A('rodo-squishy.webp'), clean: A('rodo-squishy.webp') },
      detail: { none: A('rodo-squishy.webp'), light: A('rodo-squishy-light.webp'), medium: A('rodo-squishy-medium.webp'), strong: A('rodo-squishy-strong.webp') },
      wave: null,
      eyes: [
        { x: 521.5, y: 790, rx: 73.5, ry: 82, top: '#7d3436', bottom: '#8e4446' },
        { x: 1135.5, y: 789, rx: 72.5, ry: 81, top: '#6a2a2c', bottom: '#6f2b30' },
      ],
    },
    /* Cupcake edition (1721×2400, the client's picture): a cream face in a mint-frosting hood on a cupcake.
       Colour changes the frosting, ears, glasses, headset, bag and paper cup; face, cheeks, cake, sprinkles and badge stay. */
    cupcake: {
      w: 1721, h: 2400, k: 4.6, feetX: .488, eyeY: .33, head: .5, look: .62, cut: [52, 56, 57, 61],
      tint: { hue: [125, 212], fade: [20, 10], L0: .74, C0: .045, minC: .015, keep: [] },
      src: { old: A('rodo-cupcake.webp'), clean: A('rodo-cupcake.webp') },
      detail: { none: A('rodo-cupcake.webp'), light: A('rodo-cupcake-light.webp'), medium: A('rodo-cupcake-medium.webp'), strong: A('rodo-cupcake-strong.webp') },
      wave: null,
      eyes: [
        { x: 527, y: 791.5, rx: 75, ry: 80.5, top: '#c1b69e', bottom: '#e8e4d8' },
        { x: 1132.5, y: 792, rx: 77.5, ry: 81, top: '#a1967f', bottom: '#ccc7b6' },
      ],
    },
  };

  /* ---------- Colour ----------
     Ready-made colours. Each value is the colour of his mid fur; null keeps today's mint.
     Any other #rrggbb works too. Only the mint parts change (fur, ears, bag, strap,
     glasses frame, headset); the cream face and belly, cheeks, eyes and badge stay. */
  const COLORS = { original: null, mint: '#8fc7bd', sky: '#9cc4e8', lavender: '#bba8e0', blush: '#f2b2c6', peach: '#f6c09a',
    butter: '#f1dd8a', pine: '#5f9a78', berry: '#d24a4a', cocoa: '#8a6650', charcoal: '#55595e' };
  const MINT_GLOW = [160, 214, 204];
  // Default recolour rule: today's mint parts (hue 125–200°; the cream sits at 60–90°), mid fur L .74 C .028.
  const MINT_TINT = { hue: [125, 200], fade: [25, 15], L0: .74, C0: .028, minC: .012, keep: [] };
  const hexRGB = hex => { const n = parseInt(hex.slice(1), 16); return [n >> 16, n >> 8 & 255, n & 255]; };

  /* Recolours Rodo's mint parts in an RGBA pixel array, in place, keeping the fur texture.
     Works in OKLCH: the hue is swapped, the chroma scaled and the lightness moved toward
     the target's. Stand-alone on purpose: it also runs inside a worker. */
  function tintRodo(px, w, h, hex, spec) {
    const lin = c => (c /= 255) <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
    const out = c => { c = c <= .0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - .055; return c <= 0 ? 0 : c >= 1 ? 255 : Math.round(c * 255); };
    const lab = (r, g, b) => { r = lin(r); g = lin(g); b = lin(b);
      const l = Math.cbrt(.4122214708 * r + .5363325363 * g + .0514459929 * b), m = Math.cbrt(.2119034982 * r + .6806995451 * g + .1073969566 * b), s = Math.cbrt(.0883024619 * r + .2817188376 * g + .6299787005 * b);
      return [.2104542553 * l + .793617785 * m - .0040720468 * s, 1.9779984951 * l - 2.428592205 * m + .4505937099 * s, .0259040371 * l + .7827717662 * m - .808675766 * s]; };
    const rgb = (L, a, b) => { const l = (L + .3963377774 * a + .2158037573 * b) ** 3, m = (L - .1055613458 * a - .0638541728 * b) ** 3, s = (L - .0894841775 * a - 1.291485548 * b) ** 3;
      return [4.0767416621 * l - 3.3077115913 * m + .2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - .3413193965 * s, -.0041960863 * l - .7034186147 * m + 1.707614701 * s]; };
    const n = parseInt(hex.slice(1), 16), [Lt, at, bt] = lab(n >> 16, n >> 8 & 255, n & 255);
    const { hue: [h0, h1], fade: [fl, fh], L0, C0, minC, keep, keepHue } = spec;
    const span = (h1 - h0 + 360) % 360, half = span / 2, mid = h0 + half;
    const cs = Math.hypot(at, bt) / C0, Ht = Math.atan2(bt, at), ca = Math.cos(Ht), sa = Math.sin(Ht);
    // 1. How mint each pixel is: a hue window, faded at its edges and for near-grey pixels.
    const N = w * h, wt = new Float32Array(N), Lv = new Float32Array(N), Cv = new Float32Array(N), Hv = keepHue ? new Float32Array(N) : null;
    for (let i = 0, j = 0; i < N; i++, j += 4) {
      if (px[j + 3] === 0) continue;
      const [L, a, b] = lab(px[j], px[j + 1], px[j + 2]), C = Math.hypot(a, b);
      let hd = Math.atan2(b, a) * 57.29578; if (hd < 0) hd += 360;
      const d = ((hd - mid + 540) % 360) - 180;
      const gate = d < -half ? Math.max(0, 1 - (-half - d) / fl) : d > half ? Math.max(0, 1 - (d - half) / fh) : 1;
      wt[i] = gate * Math.min(1, C / minC); Lv[i] = L; Cv[i] = C; if (Hv) Hv[i] = hd;
    }
    // A box blur (radius r) of a per-pixel array; used twice below.
    const blur = (src, r) => {
      const tmp = new Float32Array(N), out = new Float32Array(N), area = (2 * r + 1) ** 2;
      for (let y = 0; y < h; y++) { let s = 0; const o = y * w;
        for (let x = -r; x < w; x++) { if (x + r < w) s += src[o + x + r]; if (x - r - 1 >= 0) s -= src[o + x - r - 1]; if (x >= 0) tmp[o + x] = s; } }
      for (let x = 0; x < w; x++) { let s = 0;
        for (let y = -r; y < h; y++) { if (y + r < h) s += tmp[(y + r) * w + x]; if (y - r - 1 >= 0) s -= tmp[(y - r - 1) * w + x]; if (y >= 0) out[y * w + x] = s / area; } }
      return out;
    };
    // Parts kept by position (soft-edged ellipses in picture pixels). With keepHue, only the part's
    // own colour is kept, judged over a small neighbourhood so stray jelly speckles don't count.
    let allow = null;
    if (keep && keep.length) {
      const part = new Float32Array(N), zone = new Float32Array(N);
      for (const [ex, ey, rx, ry] of keep) {
        for (let y = Math.max(0, Math.floor(ey - ry * 1.3)); y < Math.min(h, ey + ry * 1.3); y++)
          for (let x = Math.max(0, Math.floor(ex - rx * 1.3)); x < Math.min(w, ex + rx * 1.3); x++) {
            const q = Math.hypot((x - ex) / rx, (y - ey) / ry), i = y * w + x; if (q >= 1.25) continue;
            zone[i] = Math.max(zone[i], 1 - Math.min(1, Math.max(0, (q - 1) / .25)));
            part[i] = Hv ? (Hv[i] < 90 && Cv[i] > .04 && Hv[i] >= (Lv[i] > .42 ? keepHue - 3 : keepHue) ? 1 : 0) : 1;   // bright jelly is never this coral, so bright pixels get a looser test
          }
      }
      const pb = Hv ? blur(part, Math.max(3, Math.round(w / 90))) : part;
      allow = new Float32Array(N);
      for (let i = 0; i < N; i++) { const k = zone[i] * (Hv ? Math.min(1, Math.max(0, (pb[i] - .55) / .25)) : 1); allow[i] = 1 - k; wt[i] *= 1 - k; }
    }
    // 2. Grey speckles inside the fur count as fur when mint surrounds them.
    const fill = blur(wt, Math.max(2, Math.round(w / 360)));
    // 3. Recolour, pulling chroma back in until the colour fits in sRGB.
    for (let i = 0, j = 0; i < N; i++, j += 4) {
      if (px[j + 3] === 0) continue;
      const k = Math.max(wt[i], Cv[i] < .02 ? Math.min(1, fill[i] * 1.6) : 0) * (allow ? allow[i] : 1);
      if (k < .01) continue;
      const L = Lv[i], L2 = Lt < L0 ? L * Lt / L0 : L + (1 - L) * (Lt - L0) / (1 - L0);
      let C2 = Math.max(Cv[i], .006) * cs, c = rgb(L2, C2 * ca, C2 * sa);
      for (let t = 0; t < 6 && (c[0] < -.002 || c[1] < -.002 || c[2] < -.002 || c[0] > 1.002 || c[1] > 1.002 || c[2] > 1.002); t++) { C2 *= .8; c = rgb(L2, C2 * ca, C2 * sa); }
      px[j] = Math.round(px[j] * (1 - k) + out(c[0]) * k);
      px[j + 1] = Math.round(px[j + 1] * (1 - k) + out(c[1]) * k);
      px[j + 2] = Math.round(px[j + 2] * (1 - k) + out(c[2]) * k);
    }
    return px;
  }

  /* Recoloured pictures are made once per picture and colour, off the main thread when the
     browser allows, and kept for the page's life. Needs the page served over http(s). */
  const TINTS = new Map(), TINT_MAX_W = 1200;   // he is never shown wider than this, so recolour no bigger
  let tintWorker = null, tintJobs = new Map(), tintSeq = 0;
  function workerTint(src, hex, spec) {
    if (!tintWorker) {
      if (typeof Worker === 'undefined' || typeof OffscreenCanvas === 'undefined') return Promise.reject(new Error('no worker'));
      const code = `const tintRodo = ${tintRodo.toString()};
        onmessage = async e => { const { id, src, hex, spec } = e.data;
          try { const bmp = await createImageBitmap(await (await fetch(src)).blob());
            const sc = Math.min(1, ${TINT_MAX_W} / bmp.width), W = Math.round(bmp.width * sc), H = Math.round(bmp.height * sc);
            const c = new OffscreenCanvas(W, H), x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(bmp, 0, 0, W, H);
            const kk = W / (spec.w || bmp.width), sp = { ...spec, keep: (spec.keep || []).map(k => k.map(v => v * kk)) };
            const d = x.getImageData(0, 0, W, H); tintRodo(d.data, W, H, hex, sp); x.putImageData(d, 0, 0);
            postMessage({ id, blob: await c.convertToBlob({ type: 'image/webp', quality: .94 }) });
          } catch (err) { postMessage({ id, error: String(err) }); } };`;
      tintWorker = new Worker(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })));
      tintWorker.onmessage = e => { const job = tintJobs.get(e.data.id); tintJobs.delete(e.data.id);
        if (job) e.data.error ? job.no(new Error(e.data.error)) : job.ok(URL.createObjectURL(e.data.blob)); };
    }
    return new Promise((ok, no) => { const id = ++tintSeq; tintJobs.set(id, { ok, no }); tintWorker.postMessage({ id, src: new URL(src, location.href).href, hex, spec }); });
  }
  function mainTint(src, hex, spec) {
    return new Promise((ok, no) => {
      const img = new Image(); img.crossOrigin = 'anonymous';
      img.onload = () => { try {
        const sc = Math.min(1, TINT_MAX_W / img.naturalWidth), c = document.createElement('canvas');
        c.width = Math.round(img.naturalWidth * sc); c.height = Math.round(img.naturalHeight * sc);
        const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, c.width, c.height);
        const kk = c.width / (spec.w || img.naturalWidth), sp = { ...spec, keep: (spec.keep || []).map(k => k.map(v => v * kk)) };
        const d = x.getImageData(0, 0, c.width, c.height); tintRodo(d.data, c.width, c.height, hex, sp); x.putImageData(d, 0, 0);
        c.toBlob(b => b ? ok(URL.createObjectURL(b)) : no(new Error('toBlob')), 'image/webp', .94);
      } catch (err) { no(err); } };
      img.onerror = () => no(new Error('load ' + src)); img.src = src;
    });
  }
  /** The recolour rule for a picture set (its keep zones are in that set's full-size pixels). */
  function tintSpec(S) { return { ...(S.tint || MINT_TINT), w: S.w }; }
  function tintURL(src, hex, spec = MINT_TINT) {
    const key = src + '|' + hex;
    if (!TINTS.has(key)) {
      const p = workerTint(src, hex, spec).catch(() => mainTint(src, hex, spec));
      p.catch(() => TINTS.delete(key)); TINTS.set(key, p);
    }
    return TINTS.get(key);
  }

  /* ---------- Rodo: his picture, and a blink ----------
     He stands still and blinks every few seconds (now and then twice). Nothing else moves.
     Older callers may still ask for reactions (wave, nod, think, sleep, hop…): those names are kept
     so nothing breaks, and they do nothing. think(ms) only waits, so loops that wait on it keep their pace. */
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const rand = (a, b) => a + Math.random() * (b - a);
  let uid = 0;
  const DEFAULTS = { art: 'standard', detail: 'medium', width: 240, floor: true, clean: true, blink: true, reduced: null, color: null, picture: null };
  const QUIET = ['popIn', 'hop', 'hopTo', 'wave', 'nod', 'perk', 'sleep', 'wake', 'poke', 'lookAt', 'squish', 'giggle', 'jiggle',
    'jingle', 'burst', 'shiver', 'shake', 'catchFlake', 'pause', 'resume', 'readSurface', 'setState', 'select'];

  class Rodo {
    constructor(container, options = {}) {
      this.o = { ...DEFAULTS, ...options };
      this.S = SETS[this.o.art] || SETS.hd || SETS.standard;
      this.id = `rodo-${++uid}`;
      this.state = 'idle';
      this.mq = matchMedia('(prefers-reduced-motion: reduce)');
      this.build(container);
      this.apply();
      this.scheduleBlink();
    }

    get reduced() { return this.o.reduced ?? this.mq.matches; }

    build(container) {
      const S = this.S, id = this.id, root = document.createElement('div');
      root.className = 'rodo-char'; root.setAttribute('role', 'img'); root.setAttribute('aria-label', 'Rodo');
      // One lid per eye: fur-coloured, it slides down over the printed eye and back up. A thin dark line
      // on it is the closed eye.
      const lids = S.eyes.map((e, i) => {
        const rx = e.rx * 1.35, ry = e.ry * 1.25, top = e.y - ry, h = ry * 2;
        return `<clipPath id="${id}-eye${i}"><ellipse cx="${e.x}" cy="${e.y}" rx="${rx}" ry="${ry}"/></clipPath>
          <linearGradient id="${id}-lid${i}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${e.top}" data-skin="top"/><stop offset="1" stop-color="${e.bottom}" data-skin="bottom"/></linearGradient>
          <g clip-path="url(#${id}-eye${i})"><g data-lid style="transform: translateY(${-h}px)">
            <rect x="${e.x - rx}" y="${top}" width="${rx * 2}" height="${h}" fill="url(#${id}-lid${i})"/>
            <path d="M${e.x - e.rx * 1.05} ${e.y + e.ry * .15} Q${e.x} ${e.y + e.ry * .75} ${e.x + e.rx * 1.05} ${e.y + e.ry * .15}" fill="none" stroke="#141414" stroke-width="${Math.max(1.2, e.rx * .32)}" stroke-linecap="round"/>
          </g></g>`;
      }).join('');
      root.innerHTML = `
        <div class="rodo-floor"><div class="rodo-floor-inner"><span class="soft"></span><span class="contact"></span></div></div>
        <div class="rodo-actor"><div class="rodo-breath"><div class="rodo-art">
          <img class="rodo-body" alt="" draggable="false">
          <svg class="rodo-face" viewBox="0 0 ${S.w} ${S.h}" aria-hidden="true">${lids}</svg>
        </div></div></div>`;
      container.append(root);
      this.root = root;
      this.art = root.querySelector('.rodo-art');
      this.lids = [...root.querySelectorAll('[data-lid]')];
      this.lidH = S.eyes.map(e => e.ry * 2.5);
      root.style.aspectRatio = `${S.w} / ${S.h}`;
      root.style.setProperty('--rodo-feet-x', `${S.feetX * 100}%`);
      // the whole picture shows (no head and body layers any more)
      root.style.setProperty('--rodo-cut0', '0%'); root.style.setProperty('--rodo-cut1', '0%');
      // a quiet, fixed floor shadow
      root.style.setProperty('--rodo-soft', 'rgba(0,0,0,.10)'); root.style.setProperty('--rodo-contact', 'rgba(0,0,0,.16)');
      root.dataset.art = this.o.art;
    }

    apply() {
      const o = this.o, r = this.root, kind = o.clean ? 'clean' : 'old', S = this.S;
      r.style.setProperty('--rodo-w', `${o.width}px`);
      r.dataset.floor = o.floor ? 'on' : 'off';
      const src = S.detail ? (S.detail[o.detail] || S.detail.medium) : S.src[kind];
      // o.picture: a finished picture (e.g. made on the Admin brand page) shown as is, never recoloured again.
      if (o.picture) this.usePicture(o.picture, true); else this.usePicture(src);
    }
    /** The chosen colour as #rrggbb, or null for the picture's own colour. */
    colorHex() {
      const c = this.o.color; if (!c) return null;
      if (/^#[0-9a-f]{6}$/i.test(c)) return c.toLowerCase();
      return COLORS[c] || null;
    }
    /* Shows the picture, recoloured when a colour is chosen. The current picture stays until the
       recoloured one has decoded, so Rodo is never missing; recolours are cached. */
    usePicture(src, baked = false) {
      const hex = baked ? null : this.colorHex(), key = `${src}|${hex}`;
      this.tintLids(hex);
      if (key === this.picKey) return; this.picKey = key;
      if (!hex || !this.shownSrc) this.showPicture(src);
      if (!hex) return;
      this.root.dispatchEvent(new CustomEvent('rodo-color', { bubbles: true, detail: { color: hex, state: 'working' } }));
      tintURL(src, hex, tintSpec(this.S)).then(async u => {
        const im = new Image(); im.src = u; try { await im.decode(); } catch (err) {}
        if (this.picKey !== key || this.dead) return;
        this.showPicture(u);
        this.root.dispatchEvent(new CustomEvent('rodo-color', { bubbles: true, detail: { color: hex, state: 'done' } }));
      }).catch(err => {
        console.warn('Rodo: could not recolour (the page must be served over http/https).', err);
        this.root.dispatchEvent(new CustomEvent('rodo-color', { bubbles: true, detail: { color: hex, state: 'failed' } }));
      });
    }
    /* The lids are drawn in the colour of the fur around each eye; with a chosen colour they get the same recolour. */
    tintLids(hex) {
      const eyes = this.S.eyes, px = new Uint8ClampedArray(eyes.length * 8);
      eyes.forEach((e, i) => { px.set([...hexRGB(e.top), 255], i * 8); px.set([...hexRGB(e.bottom), 255], i * 8 + 4); });
      if (hex) tintRodo(px, eyes.length * 2, 1, hex, { ...tintSpec(this.S), keep: [] });
      const css = j => `rgb(${px[j]},${px[j + 1]},${px[j + 2]})`;
      eyes.forEach((e, i) => this.root.querySelectorAll(`[id="${this.id}-lid${i}"] stop`).forEach(st =>
        st.setAttribute('stop-color', css(i * 8 + (st.dataset.skin === 'bottom' ? 4 : 0)))));
    }
    showPicture(src) { this.shownSrc = src; this.root.querySelector('.rodo-body').src = src; }

    /* ---------- The blink ---------- */
    scheduleBlink() {
      clearTimeout(this.blinkTimer);
      this.blinkTimer = setTimeout(() => {
        if (this.o.blink && !this.reduced && !this.dead && this.root.isConnected) {
          this.blink();
          if (Math.random() < .18) setTimeout(() => this.blink(), 330);   // now and then a double blink
        }
        if (!this.dead) this.scheduleBlink();
      }, rand(2400, 5600));
    }
    blink() {
      this.lids.forEach((lid, i) => {
        const up = `translateY(${-this.lidH[i]}px)`;
        lid.animate([{ transform: up }, { transform: 'translateY(0px)', offset: .35 }, { transform: 'translateY(0px)', offset: .5 }, { transform: up }],
          { duration: 230, easing: 'ease-in-out' });
      });
    }
    doBlink() { this.blink(); }

    think(ms = 2600) { return wait(ms); }
    set(options) { Object.assign(this.o, options); this.apply(); return this; }
    destroy() { this.dead = true; clearTimeout(this.blinkTimer); this.root.remove(); }
  }
  for (const name of QUIET) Rodo.prototype[name] = function () { return Promise.resolve(); };

  Rodo.COLORS = COLORS;
  Rodo.tintURL = tintURL;
  // For pages that make finished pictures (the Admin brand page): the recolour rule of a set, and its size.
  Rodo.tintSpec = art => tintSpec(SETS[art]);
  Rodo.ARTS = Object.keys(SETS);
  window.Rodo = Rodo;
})();
