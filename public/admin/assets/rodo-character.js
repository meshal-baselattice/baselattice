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
      // The new Rodo (Dec 2026 HD bunny), 373×520; his eyes are printed tilted ovals.
      w: 373, h: 520, k: 1, feetX: .6, eyeY: .42, head: 1, look: 1,
      src: { old: A('rodo-bunny.webp'), clean: A('rodo-bunny.webp') },
      wave: { old: A('rodo-bunny-wave.webp'), clean: A('rodo-bunny-wave.webp') },
      eyes: [
        { x: 179.3, y: 235.6, rx: 21, ry: 26.5, top: '#b59d85', bottom: '#e5d7c7' },
        { x: 289.2, y: 205.3, rx: 17, ry: 25, top: '#e9ddd2', bottom: '#f0e6dc' },
      ],
      // Christmas outfit: where the hat, the bell and the tip of his nose sit in this picture.
      xmas: { hat: { x: 200, y: 117, r: -6, s: .36 }, bell: { x: 213, y: 369, s: .42 }, nose: { x: 250, y: 239 } },
    },
    hd: {
      // The new Rodo (Dec 2026 HD bunny, rodo-bunny-live.webp 960×1200) drawn in the 1122×1402 frame.
      w: 1122, h: 1402, k: 2.45, feetX: .593, eyeY: .421, head: .5, look: .62, cut: [62, 66, 67, 71],
      src: { old: A('rodo-bunny-live.webp'), clean: A('rodo-bunny-live.webp') },
      detail: { none: A('rodo-bunny-live.webp'), light: A('rodo-bunny-live.webp'), medium: A('rodo-bunny-live.webp'), strong: A('rodo-bunny-live.webp') },
      wave: null,
      eyes: [
        { x: 541.8, y: 633.3, rx: 58, ry: 74, top: '#b59d85', bottom: '#e5d7c7' },
        { x: 847.4, y: 549.2, rx: 47, ry: 70, top: '#e9ddd2', bottom: '#f0e6dc' },
      ],
      xmas: { hat: { x: 599, y: 303, r: -7, s: .96 }, bell: { x: 636, y: 1004, s: 1.05 }, nose: { x: 740, y: 642 } },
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

  /* ---------- Christmas outfit ----------
     Drawn in SVG with felt and faux-fur textures so it sits with his plush look.
     Hat space: origin = middle of the brim's lower edge, brim about 600 units wide.
     The floppy tip bends around the crest; `bend` is in degrees (+ = droops down). */
  const CREST = [40, -430];
  const bendPt = (x, y, deg) => { const a = deg * Math.PI / 180, dx = x - CREST[0], dy = y - CREST[1];
    return [CREST[0] + dx * Math.cos(a) - dy * Math.sin(a), CREST[1] + dx * Math.sin(a) + dy * Math.cos(a)]; };
  const bp = (x, y, deg) => bendPt(x, y, deg).map(v => v.toFixed(1)).join(' ');
  const hatCone = b => `M-262 -95 C-252 -262 -132 -422 40 -440 C${bp(196, -456, b * .5)} ${bp(306, -380, b * .85)} ${bp(372, -252, b)} L${bp(336, -236, b)} C${bp(292, -318, b * .85)} ${bp(234, -350, b * .6)} ${bp(182, -330, b * .3)} C208 -250 240 -170 262 -95Z`;
  const hatFold = b => `M${bp(182, -330, b * .3)} C${bp(232, -300, b * .6)} ${bp(290, -276, b * .85)} ${bp(336, -236, b)}`;
  const hatTip = b => bendPt(356, -238, b);
  const xmasDefs = id => `
    <linearGradient id="${id}-felt" x1="0" y1="0" x2="1" y2=".35"><stop offset="0" stop-color="#e2474c"/><stop offset=".45" stop-color="#c92a33"/><stop offset="1" stop-color="#8f1622"/></linearGradient>
    <radialGradient id="${id}-felt-hi" cx=".3" cy=".35" r=".6"><stop offset="0" stop-color="#ff8a86" stop-opacity=".45"/><stop offset="1" stop-color="#ff8a86" stop-opacity="0"/></radialGradient>
    <linearGradient id="${id}-trim" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff"/><stop offset=".55" stop-color="#f4f2ee"/><stop offset="1" stop-color="#cfd6da"/></linearGradient>
    <radialGradient id="${id}-pom" cx=".38" cy=".32" r=".75"><stop offset="0" stop-color="#fff"/><stop offset=".6" stop-color="#f1efea"/><stop offset="1" stop-color="#c3cbd0"/></radialGradient>
    <radialGradient id="${id}-gold" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#fff6c8"/><stop offset=".25" stop-color="#f4cf5a"/><stop offset=".7" stop-color="#c8901e"/><stop offset="1" stop-color="#7a520c"/></radialGradient>
    <radialGradient id="${id}-berry" cx=".35" cy=".3" r=".75"><stop offset="0" stop-color="#ff7b7b"/><stop offset=".5" stop-color="#d0202a"/><stop offset="1" stop-color="#7d0c14"/></radialGradient>
    <linearGradient id="${id}-leaf" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#4f9a5c"/><stop offset="1" stop-color="#1f5a32"/></linearGradient>
    <radialGradient id="${id}-shade"><stop offset="0" stop-color="#1d2a27" stop-opacity=".55"/><stop offset="1" stop-color="#1d2a27" stop-opacity="0"/></radialGradient>
    <filter id="${id}-feltf" x="-10%" y="-10%" width="120%" height="120%" color-interpolation-filters="sRGB">
      <feTurbulence type="fractalNoise" baseFrequency=".55" numOctaves="3" seed="3" result="n"/>
      <feDisplacementMap in="SourceGraphic" in2="n" scale="7" xChannelSelector="R" yChannelSelector="G" result="d"/>
      <feDiffuseLighting in="n" surfaceScale="1.6" lighting-color="#fff" result="lit"><feDistantLight azimuth="235" elevation="55"/></feDiffuseLighting>
      <feComposite in="lit" in2="d" operator="in" result="litc"/>
      <feBlend in="d" in2="litc" mode="multiply" result="m"/>
      <feComponentTransfer in="m"><feFuncR type="linear" slope="1.35"/><feFuncG type="linear" slope="1.35"/><feFuncB type="linear" slope="1.35"/></feComponentTransfer>
    </filter>
    <filter id="${id}-furf" x="-20%" y="-30%" width="140%" height="160%" color-interpolation-filters="sRGB">
      <feTurbulence type="fractalNoise" baseFrequency=".09 .16" numOctaves="4" seed="9" result="n"/>
      <feDisplacementMap in="SourceGraphic" in2="n" scale="34" xChannelSelector="R" yChannelSelector="G" result="d"/>
      <feTurbulence type="fractalNoise" baseFrequency=".7" numOctaves="2" seed="2" result="f"/>
      <feDiffuseLighting in="f" surfaceScale="1.6" lighting-color="#fff" result="lit"><feDistantLight azimuth="240" elevation="50"/></feDiffuseLighting>
      <feComposite in="lit" in2="d" operator="in" result="litc"/>
      <feBlend in="d" in2="litc" mode="multiply" result="m"/>
      <feComponentTransfer in="m"><feFuncR type="linear" slope="1.2"/><feFuncG type="linear" slope="1.2"/><feFuncB type="linear" slope="1.2"/></feComponentTransfer>
    </filter>
    <filter id="${id}-soft" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="14"/></filter>`;
  const hatMarkup = id => { const [tx, ty] = hatTip(0); return `
    <ellipse cx="0" cy="16" rx="310" ry="40" fill="url(#${id}-shade)" filter="url(#${id}-soft)" opacity=".9"/>
    <g filter="url(#${id}-feltf)">
      <path data-cone d="${hatCone(0)}" fill="url(#${id}-felt)"/>
      <path data-cone d="${hatCone(0)}" fill="url(#${id}-felt-hi)"/>
    </g>
    <path data-fold d="${hatFold(0)}" fill="none" stroke="#5e0b15" stroke-width="16" stroke-linecap="round" opacity=".35" filter="url(#${id}-soft)"/>
    <g filter="url(#${id}-furf)">
      <path d="M-306 -22 C-200 26 200 26 306 -22 C318 -60 312 -100 298 -122 C200 -84 -200 -84 -298 -122 C-314 -100 -318 -60 -306 -22Z" fill="url(#${id}-trim)"/>
      <circle data-pom cx="${tx.toFixed(1)}" cy="${ty.toFixed(1)}" r="64" fill="url(#${id}-pom)"/>
    </g>
    <g transform="translate(-170 -64) rotate(-12)">
      <path d="M0 0 C-30 -40 -70 -40 -104 -20 C-86 -16 -84 -2 -92 8 C-74 4 -64 14 -66 28 C-50 16 -36 22 -32 34 C-22 14 -8 8 0 0Z" fill="url(#${id}-leaf)"/>
      <path d="M0 0 C-40 -12 -66 -20 -96 -14" fill="none" stroke="#a7d6a0" stroke-width="3" opacity=".7"/>
      <path d="M0 0 C22 -44 64 -56 100 -44 C84 -34 86 -20 96 -10 C76 -10 68 2 72 16 C54 6 40 12 34 24 C26 4 12 0 0 0Z" fill="url(#${id}-leaf)"/>
      <path d="M0 0 C34 -24 60 -38 92 -40" fill="none" stroke="#a7d6a0" stroke-width="3" opacity=".7"/>
      <circle cx="-8" cy="-14" r="17" fill="url(#${id}-berry)"/><circle cx="14" cy="-6" r="16" fill="url(#${id}-berry)"/><circle cx="2" cy="10" r="15" fill="url(#${id}-berry)"/>
      <circle cx="-13" cy="-19" r="4.5" fill="#fff" opacity=".85"/><circle cx="9" cy="-11" r="4" fill="#fff" opacity=".85"/><circle cx="-3" cy="5" r="3.6" fill="#fff" opacity=".85"/>
    </g>`; };
  // Bell space: origin = the ribbon knot under his badge; the bell swings from there.
  const bellMarkup = id => `
    <g data-swing>
      <path d="M0 4 L0 22" stroke="#8f1622" stroke-width="5"/>
      <circle cx="0" cy="58" r="36" fill="url(#${id}-gold)"/>
      <path d="M-26 64 Q0 72 26 64" stroke="#6b4508" stroke-width="5" fill="none" stroke-linecap="round"/>
      <circle cx="0" cy="76" r="6" fill="#4a3006"/>
      <ellipse cx="-12" cy="42" rx="9" ry="6" fill="#fff" opacity=".8" transform="rotate(-30 -12 42)"/>
    </g>
    <path d="M-8 0 C-30 -18 -34 8 -8 6 M8 0 C30 -18 34 8 8 6" fill="#c92a33" stroke="#8f1622" stroke-width="3"/>
    <circle r="7" fill="#b01d28"/>`;

  /* Particle pictures for the snow and the sparkles, drawn once. */
  const sprites = {};
  function sprite(kind) {
    if (sprites[kind]) return sprites[kind];
    const c = document.createElement('canvas'), s = 64; c.width = c.height = s; const x = c.getContext('2d');
    if (kind === 'flake-dark' || kind === 'flake-light') {
      // A soft round flake; on light floors it gets a faint blue-grey edge so it still shows.
      if (kind === 'flake-light') { const g0 = x.createRadialGradient(32, 33, 4, 32, 33, 30); g0.addColorStop(0, 'rgba(90,120,140,.45)'); g0.addColorStop(1, 'rgba(90,120,140,0)'); x.fillStyle = g0; x.fillRect(0, 0, s, s); }
      const g = x.createRadialGradient(32, 32, 0, 32, 32, 26); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(.45, 'rgba(255,255,255,.9)'); g.addColorStop(1, 'rgba(255,255,255,0)');
      x.fillStyle = g; x.fillRect(0, 0, s, s);
    } else if (kind === 'crystal-dark' || kind === 'crystal-light') {
      x.translate(32, 32); x.lineCap = 'round';
      x.strokeStyle = kind === 'crystal-light' ? 'rgba(120,160,185,.95)' : 'rgba(255,255,255,.95)'; x.lineWidth = 3;
      for (let i = 0; i < 6; i++) { x.rotate(Math.PI / 3); x.beginPath(); x.moveTo(0, 0); x.lineTo(0, -26); x.moveTo(0, -14); x.lineTo(-7, -21); x.moveTo(0, -14); x.lineTo(7, -21); x.stroke(); }
    } else {
      // A four-point twinkle star in the given colour.
      const col = kind.slice(5); x.translate(32, 32);
      const g = x.createRadialGradient(0, 0, 0, 0, 0, 30); g.addColorStop(0, '#fff'); g.addColorStop(.25, col); g.addColorStop(1, 'rgba(0,0,0,0)');
      x.fillStyle = g; x.beginPath();
      for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, r = i % 2 ? 6 : 30; x.lineTo(Math.sin(a) * r, -Math.cos(a) * r); }
      x.closePath(); x.fill();
    }
    return (sprites[kind] = c);
  }
  const STAR_COLORS = ['#ffd75e', '#ffd75e', '#ff6b6b', '#7fd88f', '#ffffff'];
  const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
  const ease = t => { const x = clamp(t); return x * x * (3 - 2 * x); };
  const blinkAt = t => t < 0 ? 0 : t < 80 ? ease(t / 80) : t < 120 ? 1 : 1 - ease((t - 120) / 140);
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const rand = (a, b) => a + Math.random() * (b - a);
  let uid = 0;

  const DEFAULTS = { art: 'standard', detail: 'medium', gloss: true, width: 240, floor: true, rim: true, clean: true, breathe: true, follow: true,
    blink: true, idle: true, sleepAfter: 0, calm: false, reduced: null, xmas: false, snow: true, squish: null, color: null, picture: null };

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
        <linearGradient id="${id}-skin${i}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${e.top}" data-skin="top"/><stop offset="1" stop-color="${e.bottom}" data-skin="bottom"/></linearGradient>
        <linearGradient id="${id}-lid${i}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${e.top}" data-skin="top"/><stop offset=".78" stop-color="${e.bottom}" data-skin="bottom"/><stop offset="1" stop-color="${e.top}" data-skin="top"/></linearGradient>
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
          <filter id="${id}-rim" x="-10%" y="-30%" width="120%" height="140%" color-interpolation-filters="sRGB">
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
        <canvas class="rodo-snow back" aria-hidden="true"></canvas>
        <div class="rodo-floor"><div class="rodo-floor-inner"><span class="glow"></span><span class="soft"></span><span class="contact"></span></div></div>
        <div class="rodo-actor"><div class="rodo-squish"><div class="rodo-breath"><div class="rodo-art">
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
          <svg class="rodo-deco" viewBox="0 0 ${S.w} ${S.h}" aria-hidden="true"><defs>${xmasDefs(id + 'x')}</defs>
            ${S.xmas && S.xmas.bell ? `<g transform="translate(${S.xmas.bell.x} ${S.xmas.bell.y}) scale(${S.xmas.bell.s})">${bellMarkup(id + 'x')}</g>` : ''}</svg>
          <div class="rodo-hat"><svg viewBox="0 0 ${S.w} ${S.h}" aria-hidden="true">
            ${S.xmas && S.xmas.hat ? `<g transform="translate(${S.xmas.hat.x} ${S.xmas.hat.y}) rotate(${S.xmas.hat.r}) scale(${S.xmas.hat.s})">${hatMarkup(id + 'x')}</g>` : ''}</svg></div>
          <img class="rodo-wave" alt="" draggable="false">
        </div></div></div></div>
        <div class="rodo-bubble rodo-z" aria-hidden="true"><span>z</span><span>z</span><span>z</span></div>
        <div class="rodo-bubble rodo-dots" aria-hidden="true"><span></span><span></span><span></span></div>
        <canvas class="rodo-snow front" aria-hidden="true"></canvas>`;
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
      if (S.cut) S.cut.forEach((v, i) => root.style.setProperty(`--rodo-cut${i}`, v + '%'));
      // Squish
      this.squishEl = root.querySelector('.rodo-squish'); this.floorOuter = root.querySelector('.rodo-floor');
      this.sq = { s: 0, v: 0, l: 0, lv: 0, ts: 0, tl: 0, down: null, manual: 0 }; this.squeeze = 0;
      this.onDown = e => {
        if (root.dataset.squish !== 'on' || e.button > 0 || !this.hitTest(e.clientX, e.clientY)) return;
        e.preventDefault(); try { this.actor.setPointerCapture(e.pointerId); } catch (err) {}
        const r = this.actor.getBoundingClientRect();
        this.sq.down = { x: e.clientX, y: e.clientY, dx: 0, dy: 0, t: performance.now(), w: r.width, h: r.height, off: ((e.clientX - r.left) / r.width - S.feetX) * 2, moved: 0 };
        root.dataset.pressed = 'true'; if (this.state === 'sleep') this.wake(); this.poke();
      };
      this.onDrag = e => { const d = this.sq.down; if (!d) return; d.dx = e.clientX - d.x; d.dy = e.clientY - d.y; d.moved = Math.max(d.moved, Math.hypot(d.dx, d.dy)); };
      this.onUp = () => {
        const d = this.sq.down; if (!d) return; this.sq.down = null; root.dataset.pressed = 'false';
        const held = performance.now() - d.t;
        if (held < 220 && d.moved < 8) this.sq.v += 2.4;          // a quick poke: boing
        if (held > 700) this.giggle();
        root.dispatchEvent(new CustomEvent('rodo-squish', { bubbles: true, detail: { held } }));
      };
      this.actor.addEventListener('pointerdown', this.onDown);
      this.actor.addEventListener('pointermove', this.onDrag);
      this.actor.addEventListener('pointerup', this.onUp);
      this.actor.addEventListener('pointercancel', this.onUp);
      // Christmas parts
      this.hatEl = root.querySelector('.rodo-hat');
      this.cones = [...root.querySelectorAll('[data-cone]')]; this.fold = root.querySelector('[data-fold]'); this.pom = root.querySelector('[data-pom]');
      this.swing = root.querySelector('[data-swing]');
      this.snowBack = root.querySelector('.rodo-snow.back'); this.snowFront = root.querySelector('.rodo-snow.front');
      this.hat = { b: 0, v: 0, drawn: null }; this.bell = { a: 0, v: 0 }; this.track = null;
      this.flakes = []; this.sparks = []; this.catcher = null; this.nextXmasManner = 0;
    }

    /* Apply options to the DOM. Call after changing this.o. */
    apply() {
      const o = this.o, r = this.root, kind = o.clean ? 'clean' : 'old';
      r.style.setProperty('--rodo-w', `${o.width}px`);
      const S = this.S, src = S.detail ? (S.detail[o.detail] || S.detail.medium) : S.src[kind];
      // o.picture: a finished picture (e.g. baked by the Admin brand page) shown as is, never recoloured again.
      if (o.picture) this.usePicture(o.picture, null, true); else this.usePicture(src, S.wave ? S.wave[kind] : null);
      r.dataset.floor = o.floor ? 'on' : 'off'; r.dataset.rim = o.rim ? 'on' : 'off';
      // Browsers can't draw the edge-light filter on a huge Rodo (it gets cut off), so it is
      // only used up to about 2400 screen pixels wide; at that size it is barely visible anyway.
      r.dataset.rimFits = String(o.width * (devicePixelRatio || 1) <= 2400);
      r.dataset.breathe = o.breathe && this.alive ? 'on' : 'off';
      r.dataset.reduced = String(this.reduced);
      r.dataset.squish = (o.squish ?? !!this.S.squishy) && !this.reduced ? 'on' : 'off';
      r.dataset.xmas = String(!!((o.xmas || (this.S.xmas && this.S.xmas.always)) && this.S.xmas));
      if (r.dataset.xmas !== 'true' || !this.alive || !o.snow) { this.flakes.length = 0; this.sparks.length = 0; this.catcher = null; this.clearSnow(); }
      // The edge light scales with his size.
      const k = o.width / 260;
      r.querySelector('[data-rim-a]').setAttribute('dx', (-4 * k).toFixed(2));
      r.querySelector('[data-rim-b]').setAttribute('dx', (4 * k).toFixed(2));
      r.querySelectorAll('[data-rim-a],[data-rim-b]').forEach(n => n.setAttribute('dy', (3 * k).toFixed(2)));
      r.querySelector('[data-rim-blur]').setAttribute('stdDeviation', (1.6 * k).toFixed(2));
      if (!this.alive && this.state === 'sleep') this.wake();
      this.readSurface();
    }
    /** The chosen colour as #rrggbb, or null for the picture's own colour. */
    colorHex() {
      const c = this.o.color; if (!c) return null;
      if (/^#[0-9a-f]{6}$/i.test(c)) return c.toLowerCase();
      return COLORS[c] || null;
    }
    /* Shows the picture, recoloured when a colour is chosen. The current picture stays until
       the recoloured one has decoded, so Rodo is never missing; recolours are cached. */
    usePicture(src, wave, baked = false) {
      const glow = this.colorHex(), hex = baked ? null : glow, key = `${src}|${wave}|${hex}`;
      this.glowRGB = glow ? hexRGB(glow).map(v => Math.round(v * .65 + 255 * .35)) : MINT_GLOW;
      const flood = this.root.querySelector('[data-rim-a]')?.closest('filter').querySelector('feFlood');
      if (flood) flood.setAttribute('flood-color', glow ? `rgb(${hexRGB(glow).map(v => Math.round(v * .3 + 255 * .7)).join(',')})` : '#d9f6f0');
      this.surfaceKey = null;
      this.tintLids(glow);
      if (key === this.picKey) return; this.picKey = key;
      if (!hex || !this.shownSrc) this.showPicture(src, wave);
      if (!hex) return;
      this.root.dispatchEvent(new CustomEvent('rodo-color', { bubbles: true, detail: { color: hex, state: 'working' } }));
      const spec = tintSpec(this.S);
      Promise.all([tintURL(src, hex, spec), wave ? tintURL(wave, hex, spec) : null]).then(async ([u, w]) => {
        const im = new Image(); im.src = u; try { await im.decode(); } catch (err) {}
        if (this.picKey !== key || this.dead) return;
        this.showPicture(u, w);
        this.root.dispatchEvent(new CustomEvent('rodo-color', { bubbles: true, detail: { color: hex, state: 'done' } }));
      }).catch(err => {
        console.warn('Rodo: could not recolour (the page must be served over http/https).', err);
        this.root.dispatchEvent(new CustomEvent('rodo-color', { bubbles: true, detail: { color: hex, state: 'failed' } }));
      });
    }
    /* The eyelids are drawn in the colour of the skin around each eye. Where that skin is recoloured
       (the squishy jelly), the lids get the same recolour, so they never show the old colour. */
    tintLids(hex) {
      const eyes = this.S.eyes, px = new Uint8ClampedArray(eyes.length * 8);
      eyes.forEach((e, i) => { px.set([...hexRGB(e.top), 255], i * 8); px.set([...hexRGB(e.bottom), 255], i * 8 + 4); });
      if (hex) tintRodo(px, eyes.length * 2, 1, hex, { ...tintSpec(this.S), keep: [] });
      const css = j => `rgb(${px[j]},${px[j + 1]},${px[j + 2]})`;
      eyes.forEach((e, i) => this.root.querySelectorAll(`[id="${this.id}-skin${i}"] stop, [id="${this.id}-lid${i}"] stop`).forEach(st =>
        st.setAttribute('stop-color', css(i * 8 + (st.dataset.skin === 'bottom' ? 4 : 0)))));
    }
    showPicture(src, wave) {
      const r = this.root; this.shownSrc = src;
      r.querySelector('.rodo-body').src = src; r.querySelector('.rodo-head img').src = src;
      const w = r.querySelector('.rodo-wave'); if (wave) { w.hidden = false; w.src = wave; } else w.hidden = true;
      r.querySelectorAll('[data-src]').forEach(n => n.setAttribute('href', src));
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
        s.setProperty('--rodo-glow', `rgba(${(this.glowRGB || MINT_GLOW).join(',')},${(.08 + .1 * t).toFixed(3)})`);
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
      this.stepSquish(now);
      this.drawFace(now);
      this.drawXmas(now);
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
      blink = Math.max(blink, this.lidHold, this.squeeze * .85);
      const k = this.S.k, reach = (this.S.look || 1) * k, lx = this.look.x * 3.4 * reach, ly = this.look.y * 2.6 * reach, w = this.wide;
      const away = clamp(Math.hypot(lx, ly) / (1.2 * k)) * (this.root.dataset.pose === 'wave' ? 0 : 1);
      const shine = this.o.gloss ? 1 : 0, glint = shine * (this.alive ? .85 + .15 * Math.sin(now / 900) : 1) * (1 + (w - 1) * 2);
      const sq = Math.max(this.squint, this.squeeze * .9);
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
      this.head.style.transform = this.hatEl.style.transform = `translate(${((hp.x + this.look.x * 1.2 * follow) * px * hm).toFixed(2)}px, ${(hp.y * px * hm).toFixed(2)}px) rotate(${((hp.r + this.look.x * 1.1 * follow) * hm).toFixed(2)}deg)`;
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
        this.jiggle(1.4); await wait(120); this.blink();
      });
    }

    /** One small hop sideways by `dx` pixels (the caller moves him; this is the bounce). */
    hop(ms = 420) {
      if (this.reduced) return Promise.resolve();
      setTimeout(() => this.jiggle(.9), ms * .85);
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

    /* ---------- Squish ----------
       A soft-body spring on squash (s: + flatter, - taller) and lean (l, degrees).
       Pressing squashes him (deeper the longer you hold or the further you push down),
       pulling up stretches him, pulling sideways leans him, letting go wobbles like jelly. */
    stepSquish(now) {
      const q = this.sq, on = this.root.dataset.squish === 'on';
      const dt = Math.min(.033, Math.max(.001, (now - (q.last || now - 16)) / 1000)); q.last = now;
      const d = on ? q.down : null;
      if (d) {
        const held = (now - d.t) / 1000;
        q.ts = clamp(.08 + held * .35, 0, .2) + clamp(d.dy / d.h * .9, -.45, .15);
        q.tl = clamp(d.off * 6 - d.dx / d.w * 28, -14, 14);
      } else { q.ts = on ? q.manual : 0; q.tl = 0; }
      const K = d ? 160 : 230, D = d ? 22 : 6.5, KL = d ? 150 : 200, DL = d ? 20 : 7;
      q.v += (-K * (q.s - q.ts) - D * q.v) * dt; q.s = clamp(q.s + q.v * dt, -.35, .32);
      q.lv += (-KL * (q.l - q.tl) - DL * q.lv) * dt; q.l = clamp(q.l + q.lv * dt, -18, 18);
      const moving = Math.abs(q.s) > .0005 || Math.abs(q.v) > .002 || Math.abs(q.l) > .01 || Math.abs(q.lv) > .02;
      if (moving) {
        const s = q.s, sx = s > 0 ? 1 + s * .75 : 1 + s * .45, sy = 1 - s;
        this.squishEl.style.transform = `skewX(${q.l.toFixed(2)}deg) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`;
        this.floorOuter.style.transform = `scale(${(1 + Math.max(0, s) * .9).toFixed(3)}, 1)`;
        this.sqShown = true;
      } else if (this.sqShown) { q.s = q.v = q.l = q.lv = 0; this.squishEl.style.transform = this.floorOuter.style.transform = ''; this.sqShown = false; }
      this.squeeze = clamp((q.s - .06) / .1);
    }
    /** Is this screen point on Rodo himself (not the see-through space around him)? */
    hitTest(x, y) {
      const r = this.actor.getBoundingClientRect(), u = (x - r.left) / r.width, v = (y - r.top) / r.height;
      if (u < 0 || u > 1 || v < 0 || v > 1) return false;
      if (this.hit === undefined) {
        const img = this.root.querySelector('.rodo-body');
        if (!img.complete || !img.naturalWidth) return true;
        try {
          const w = 64, h = Math.round(64 * img.naturalHeight / img.naturalWidth), c = document.createElement('canvas'); c.width = w; c.height = h;
          const x2 = c.getContext('2d'); x2.drawImage(img, 0, 0, w, h);
          const px = x2.getImageData(0, 0, w, h).data, a = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) a[i] = px[i * 4 + 3];
          this.hit = { w, h, a };
        } catch (err) { this.hit = null; }
      }
      const m = this.hit; return !m || m.a[Math.min(m.h - 1, Math.floor(v * m.h)) * m.w + Math.min(m.w - 1, Math.floor(u * m.w))] > 60;
    }
    /** Give him a jelly wobble (used on landings and pokes). */
    jiggle(v = 1.6) { if (this.root.dataset.squish === 'on') this.sq.v += v; }
    /** A squeeze and release, for a button: squashes, wobbles back, giggles. */
    squish() {
      return this.run('squish', async () => {
        if (this.state === 'sleep') this.wake();
        if (this.root.dataset.squish !== 'on') { await this.animate(this.actor, [{ transform: 'scale(1,1)' }, { transform: 'scale(1.12,.84)', offset: .35 }, { transform: 'scale(.96,1.05)', offset: .65 }, { transform: 'scale(1,1)' }], { duration: 600 }); return; }
        this.sq.manual = .22; await wait(420); this.sq.manual = 0; await wait(250); await this.giggle();
      });
    }
    /** Happy squint and a little head wiggle. */
    giggle() {
      if (!this.alive) return Promise.resolve();
      this.tweenValue('squint', .75, 140);
      return (async () => {
        for (const r of [-2.4, 2.4, -1.8, 1.4, 0]) await this.tweenHead({ r }, 110);
        await wait(200); await this.tweenValue('squint', 0, 300);
      })();
    }

    /* ---------- Christmas ---------- */
    /** Runs every frame: floppy hat tip and bell (springs pushed by his movement), snow, sparkles. */
    drawXmas(now) {
      if (this.root.dataset.xmas !== 'true') { this.track = null; return; }
      const live = this.alive, dt = Math.min(.05, Math.max(.001, (now - (this.lastXmas || now - 16)) / 1000)); this.lastXmas = now;
      const W = this.o.width, h = this.hat, bl = this.bell;
      if (live) {
        // How fast the hat is speeding up on screen (normalised to a 260 px Rodo).
        const r = this.hatEl.getBoundingClientRect(), t = this.track;
        let ax = 0, ay = 0;
        if (t) { const vx = (r.left - t.x) / dt, vy = (r.top - t.y) / dt; ax = (vx - t.vx) / dt; ay = (vy - t.vy) / dt; t.vx = vx; t.vy = vy; t.x = r.left; t.y = r.top; }
        else this.track = { x: r.left, y: r.top, vx: 0, vy: 0 };
        const n = 260 / W; ax = clamp(ax * n, -6000, 6000); ay = clamp(ay * n, -6000, 6000);
        // The tip droops when he goes up, flicks up when he lands, sways in a light breeze.
        const breeze = 2 * Math.sin(now / 1400) + 1.1 * Math.sin(now / 610);
        h.v += (-60 * (h.b - breeze) - 4.5 * h.v - ay * .3 - ax * .15) * dt; h.b = clamp(h.b + h.v * dt, -30, 42);
        bl.v += (-50 * bl.a - 3 * bl.v - ax * .45) * dt; bl.a = clamp(bl.a + bl.v * dt, -45, 45);
      } else { h.b = h.v = bl.a = bl.v = 0; this.track = null; }
      if (this.cones.length && (h.drawn == null || Math.abs(h.b - h.drawn) > .05)) {
        h.drawn = h.b; const d = hatCone(h.b); this.cones.forEach(c => c.setAttribute('d', d)); this.fold.setAttribute('d', hatFold(h.b));
        const [tx, ty] = hatTip(h.b); this.pom.setAttribute('cx', tx.toFixed(1)); this.pom.setAttribute('cy', ty.toFixed(1));
      }
      if (this.swing) this.swing.setAttribute('transform', `rotate(${bl.a.toFixed(2)})`);
      if (live && this.state === 'idle' && !this.busy) {
        if (!this.nextXmasManner) this.nextXmasManner = now + rand(6000, 9000);
        else if (now > this.nextXmasManner) { this.nextXmasManner = now + rand(14000, 24000); Math.random() < .6 ? this.catchFlake() : this.shiver(); }
      }
      this.drawSnow(now, dt);
    }

    sizeSnow() {
      const W = this.o.width, H = W * this.S.h / this.S.w, dpr = Math.min(2, devicePixelRatio || 1);
      this.snowW = W * 1.9; this.snowH = H * 1.25;
      for (const c of [this.snowBack, this.snowFront]) {
        const w = Math.round(this.snowW * dpr), hh = Math.round(this.snowH * dpr);
        if (c.width !== w || c.height !== hh) { c.width = w; c.height = hh; }
        c.getContext('2d').setTransform(dpr, 0, 0, dpr, 0, 0);
      }
    }
    clearSnow() { for (const c of [this.snowBack, this.snowFront]) c && c.getContext('2d').clearRect(0, 0, c.width, c.height); }
    newFlake(anywhere) {
      const W = this.snowW, H = this.snowH, s = this.o.width / 260, crystal = Math.random() < .12;
      return { x: Math.random() * W, y: anywhere ? Math.random() * H : -10, r: (crystal ? rand(5, 8) : rand(1.6, 4.4)) * s, vy: rand(16, 34) * s,
        sway: rand(.6, 1.4), ph: rand(0, 6.3), front: Math.random() < .32, crystal, spin: rand(-1, 1) };
    }
    /** A point of the picture's head area, in snow-canvas pixels (follows hops and head tilts). */
    picturePoint(P) {
      const hr = this.head.getBoundingClientRect(), cr = this.snowFront.getBoundingClientRect();
      return { x: hr.left - cr.left + P.x / this.S.w * hr.width, y: hr.top - cr.top + P.y / this.S.h * hr.height };
    }
    nosePoint() { return this.picturePoint(this.S.xmas.nose); }
    drawSnow(now, dt) {
      const snowing = this.alive && this.o.snow;
      if (!snowing && !this.sparks.length && !this.catcher) { if (this.flakes.length) { this.flakes.length = 0; this.clearSnow(); } return; }
      this.sizeSnow();
      const W = this.snowW, H = this.snowH, s = this.o.width / 260, light = this.root.dataset.surface === 'light';
      const want = snowing ? Math.round(Math.max(14, 30 * s)) : 0;
      if (!this.flakes.length) for (let i = 0; i < want; i++) this.flakes.push(this.newFlake(true));
      while (this.flakes.length < want) this.flakes.push(this.newFlake(false));
      const back = this.snowBack.getContext('2d'), front = this.snowFront.getContext('2d');
      back.clearRect(0, 0, W, H); front.clearRect(0, 0, W, H);
      const dot = sprite(light ? 'flake-light' : 'flake-dark'), cry = sprite(light ? 'crystal-light' : 'crystal-dark');
      const t = now / 1000;
      for (let i = this.flakes.length - 1; i >= 0; i--) {
        const f = this.flakes[i];
        f.y += f.vy * dt * (f.gust ? 2.2 : 1); f.x += Math.sin(t * f.sway + f.ph) * 14 * s * dt;
        if (f.y > H * .985 || f.x < -20 || f.x > W + 20) { if (this.flakes.length > want) this.flakes.splice(i, 1); else Object.assign(f, this.newFlake(false)); continue; }
        const ctx = f.front ? front : back;
        ctx.globalAlpha = Math.min(1, (H - f.y) / (H * .12), (f.y + 10) / 30) * (f.front ? .95 : .7);
        if (f.crystal) { ctx.save(); ctx.translate(f.x, f.y); ctx.rotate(t * f.spin); ctx.drawImage(cry, -f.r, -f.r, f.r * 2, f.r * 2); ctx.restore(); }
        else ctx.drawImage(dot, f.x - f.r * 2, f.y - f.r * 2, f.r * 4, f.r * 4);
      }
      // The flake he catches on his nose.
      const c = this.catcher;
      if (c) {
        const n = this.nosePoint();
        if (c.state === 'fall') {
          c.y += 30 * s * dt; c.x = n.x + Math.sin(t * 1.6) * 16 * s * Math.min(1, (n.y - c.y) / (60 * s));
          if (c.y >= n.y) { c.state = 'rest'; c.until = now + 1100; c.done(); }
        } else { c.x = n.x; c.y = n.y; }
        const fade = c.state === 'rest' ? clamp((c.until - now) / 600) : 1;
        if (c.state === 'rest' && now > c.until) this.catcher = null;
        front.globalAlpha = fade; front.save(); front.translate(c.x, c.y); front.rotate(t * .4);
        front.drawImage(cry, -7 * s, -7 * s, 14 * s, 14 * s); front.restore();
        // His eyes follow it down (cross-eyed when it is close).
        if (c.state === 'fall') this.forcedLook = { x: clamp((c.x - n.x) / (60 * s), -1, 1), y: clamp((c.y - n.y) / (90 * s), -1, .2) };
      }
      // Sparkles
      for (let i = this.sparks.length - 1; i >= 0; i--) {
        const p = this.sparks[i]; p.life -= dt;
        if (p.life <= 0) { this.sparks.splice(i, 1); continue; }
        p.vy += 320 * s * dt; p.vx *= 1 - 1.2 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
        front.globalAlpha = clamp(p.life / p.max * 1.6) * (.65 + .35 * Math.sin(now / 70 + p.ph));
        front.save(); front.translate(p.x, p.y); front.rotate(p.rot); front.drawImage(sprite('star-' + p.col), -p.size, -p.size, p.size * 2, p.size * 2); front.restore();
      }
      back.globalAlpha = front.globalAlpha = 1;
    }
    /** Sparkles burst from the pom-pom. */
    burst(count = 26) {
      if (!this.alive || this.root.dataset.xmas !== 'true') return;
      this.sizeSnow();
      const cr = this.snowFront.getBoundingClientRect(), s = this.o.width / 260;
      let x, y;
      if (this.pom) { const pr = this.pom.getBoundingClientRect(); x = pr.left + pr.width / 2 - cr.left; y = pr.top + pr.height / 2 - cr.top; }
      else ({ x, y } = this.picturePoint(this.S.xmas.burst || this.S.xmas.nose));
      for (let i = 0; i < count; i++) {
        const a = rand(-Math.PI, 0), v = rand(90, 260) * s, max = rand(.8, 1.5);
        this.sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60 * s, life: max, max, size: rand(5, 11) * s,
          col: STAR_COLORS[i % STAR_COLORS.length], rot: rand(0, 3), vr: rand(-4, 4), ph: rand(0, 6) });
      }
    }

    /** "Merry Christmas": a big jolly hop, the hat flops, the bell rings, sparkles and a puff of snow. */
    jingle() {
      return this.run('jingle', async () => {
        if (this.state === 'sleep') { this.wake(); await wait(450); }
        this.forcedLook = { x: 0, y: .1 }; this.tweenValue('squint', .65, 200);
        this.bell.v += 380;
        const d = 1250;
        this.floor.animate([
          { transform: 'scale(1)' }, { transform: 'scale(1.08)', offset: .12 }, { transform: 'scale(.62)', opacity: .55, offset: .36 },
          { transform: 'scale(1.1)', opacity: 1, offset: .58 }, { transform: 'scale(.85)', offset: .72 }, { transform: 'scale(1.04)', offset: .86 }, { transform: 'scale(1)' }], { duration: d });
        const hop = this.animate(this.actor, [
          { transform: 'translateY(0) scale(1,1)' },
          { transform: 'translateY(0) scale(1.08,.9)', offset: .12, easing: 'cubic-bezier(.2,.7,.4,1)' },
          { transform: 'translateY(-17%) scale(.95,1.07)', offset: .32, easing: 'cubic-bezier(.4,0,.9,.6)' },
          { transform: 'translateY(-19%) scale(1,1)', offset: .38, easing: 'cubic-bezier(.6,0,.9,.5)' },
          { transform: 'translateY(0) scale(1.09,.9)', offset: .58, easing: 'ease-out' },
          { transform: 'translateY(-5%) scale(.98,1.03)', offset: .72, easing: 'ease-in' },
          { transform: 'translateY(0) scale(1.04,.96)', offset: .86 },
          { transform: 'translateY(0) scale(1,1)' }], { duration: d });
        setTimeout(() => { this.burst(28); for (let i = 0; i < 16; i++) { const f = this.newFlake(true); f.y *= .4; f.gust = true; this.flakes.push(f); } }, d * .34);
        setTimeout(() => { this.bell.v -= 300; }, d * .58);
        await this.tweenHead({ r: -4 }, 300); await this.tweenHead({ r: 4 }, 320);
        await this.tweenHead({ r: -2.5 }, 280); await this.tweenHead({ r: 0 }, 300);
        await hop;
        this.burst(10);
        this.forcedLook = null; await this.tweenValue('squint', 0, 350); this.blink();
      });
    }
    /** He spots a snowflake, watches it land on his nose, blinks, and shivers. */
    catchFlake() {
      if (!this.alive || this.root.dataset.xmas !== 'true' || this.catcher) return Promise.resolve();
      return this.run('catch', async () => {
        this.sizeSnow();
        const n = this.nosePoint(), s = this.o.width / 260;
        await new Promise(done => { this.catcher = { x: n.x, y: n.y - 150 * s, state: 'fall', done }; });
        this.forcedLook = { x: 0, y: .15 };
        this.blink(); await wait(180); this.tweenValue('squint', .7, 160); this.blink();
        await this.shake(5);
        this.forcedLook = null; await this.tweenValue('squint', 0, 400);
      });
    }
    /** Brrr: a quick little shiver. */
    shiver() {
      return this.run('shiver', async () => {
        this.tweenValue('squint', .4, 160); await this.shake(8); await this.tweenValue('squint', 0, 300);
      });
    }
    shake(times) {
      this.bell.v += 160;
      const f = []; for (let i = 0; i <= times; i++) f.push({ transform: `translateX(${i === times ? 0 : (i % 2 ? -1 : 1) * 1.1}%)` });
      return this.animate(this.art, f, { duration: times * 55, easing: 'linear' });
    }
  }

  Rodo.COLORS = COLORS;
  Rodo.tintURL = tintURL;
  // For pages that make finished pictures (the Admin brand page): the recolour rule of a set, and its size.
  Rodo.tintSpec = art => tintSpec(SETS[art]);
  Rodo.ARTS = Object.keys(SETS);
  window.Rodo = Rodo;
})();
