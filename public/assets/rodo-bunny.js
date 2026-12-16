/* Website copy of the brand kit's rig (onboard/mascot/rodo-fluffy), with pause() and resume() added.
   Rodo Bunny — the white bunny Rodo with maroon ears, alive.
   The body comes from the picture, cut into five layers (torso, hand, head, two ears) so each can move.
   The face was erased from the picture and is drawn here in SVG, so every part of it can change:
   eyes (open, lids, squint, size, highlights, look), brows (height, angle, arch, weight),
   mouth (smile, open, round, skew, teeth, tongue), cheeks, plus effects (tears, sweat, hearts, Zzz…).
   Every value eases with a spring, so moving between expressions is smooth.

   Usage:  const r = new RodoBunny(el, { base: 'assets/' });
           Fluffy bunny: new RodoBunny(el, { prefix: 'rodo-fluffy-', piv: { earL: [405, 250], earR: [515, 250] }, earMax: 9 })
           r.express('love');  r.act('wave');  r.say('Hello!');  r.set('smile', .4);  r.clear();  */
(function (root) {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  const el = (tag, attrs, parent) => {
    const e = document.createElementNS(NS, tag);
    if (attrs) for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const rnd = (a, b) => a + Math.random() * (b - a);
  const r1 = n => Math.round(n * 10) / 10;
  const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  let UID = 0;

  // Where things are in the 770×986 picture.
  const PIV = { feet: [465, 978], neck: [440, 665], earL: [340, 250], earR: [520, 250], arm: [585, 690] };
  const FACE_ROT = -14;
  const EYES = [
    { side: -1, c: [373, 448], rot: -12, sx: 1.1, sy: 1.077, k: 1 },
    { side: 1, c: [592, 389], rot: -16, sx: .825, sy: .98, k: .8 },
  ];
  const BROWS = [{ side: -1, c: [326, 355], sx: 1.03 }, { side: 1, c: [558, 297], sx: .83 }];
  const MOUTH = { c: [514, 476], sx: .95 };
  const RX = 40, RY = 52;
  const C = { iris0: '#3b0511', iris1: '#4f0917', iris2: '#76192d', line: '#560a1b', mouth0: '#3a0410', mouth1: '#5e0c1f',
    tongue0: '#f07a93', tongue1: '#d94a68', blush: '#ff6d8c', ear: '#c8164a', tear: '#a9dcff' };

  // Neutral = the face in the original picture.
  const DEF = {
    open: 1, openL: 1, openR: 1, squint: 0, lidTilt: 0, bend: 10, bendL: 0, bendR: 0, eyeSize: 1, hl: 1,
    browY: 0, browLY: 0, browRY: 0, browTilt: 28, browArch: 1, browTh: 7,
    smile: .75, mOpen: 0, mWidth: 1, mRound: 0, skew: 0, teeth: 0, tongue: 0, tongueOut: 0,
    blush: 0, blushLines: 0, perk: 0, earL: 0, earR: 0, headTilt: 0, bodyTilt: 0, arm: 0, lookX: 0, lookY: 0,
    sweat: 0, anger: 0, gloom: 0, tear: 0, stream: 0, question: 0, exclaim: 0, dots: 0, bulb: 0,
  };
  const SPEED = { mOpen: 18, smile: 14, open: 16, openL: 16, openR: 16, browY: 13, browLY: 13, browRY: 13, lookX: 9, lookY: 9 };

  // Each expression: target values + effects (fx: particles) + a body loop.
  const EXPRESSIONS = {
    neutral: { label: 'Calm', group: 'Happy' },
    happy: { label: 'Happy', group: 'Happy', p: { smile: 1, squint: .3, browY: 3, perk: 2 } },
    joy: { label: 'Joyful', group: 'Happy', p: { smile: 1, mOpen: .55, teeth: .6, squint: .45, browY: 6, perk: 5, blush: .3 }, loop: 'sway' },
    laugh: { label: 'Laughing', group: 'Happy', p: { open: 0, bend: -24, smile: 1, mOpen: .85, mWidth: 1.1, tongue: 1, teeth: .55, browY: 9, blush: .45, perk: 6 }, loop: 'bounce' },
    giggle: { label: 'Giggle', group: 'Happy', p: { open: 0, bend: -20, smile: .9, mOpen: .28, mRound: .35, blush: .55, browY: 5, browTilt: 34, perk: 3 }, loop: 'giggle' },
    excited: { label: 'Excited', group: 'Happy', eye: 'star', p: { smile: 1, mOpen: .7, teeth: .4, tongue: .8, browY: 12, perk: 8, arm: -10 }, fx: ['sparkles'], loop: 'bounce' },
    proud: { label: 'Proud', group: 'Happy', p: { open: 0, bend: -16, smile: .95, skew: .2, headTilt: -3, browY: 7, perk: 6, arm: -6 }, fx: ['sparkles'] },
    love: { label: 'In love', group: 'Love', eye: 'heart', p: { smile: .9, mOpen: .22, blush: 1, perk: 3 }, fx: ['hearts'], loop: 'sway' },
    shy: { label: 'Shy', group: 'Love', p: { lookX: -.55, lookY: .65, smile: .4, mWidth: .75, blush: 1, blushLines: 1, squint: .2, headTilt: -4, perk: -6, browTilt: 40, browY: 3, arm: 4 } },
    kiss: { label: 'Kiss', group: 'Love', mouth: 'kiss', p: { open: 0, bend: -12, blush: .75, headTilt: 4, browY: 4, perk: 4 }, fx: ['hearts'] },
    wink: { label: 'Wink', group: 'Love', p: { openR: 0, bendR: -28, smile: 1, skew: .45, browRY: -4, browLY: 4, squint: .2, perk: 3 }, fx: ['twinkle'] },
    cheeky: { label: 'Cheeky', group: 'Silly', p: { openR: 0, bendR: -28, smile: .95, mOpen: .12, tongueOut: 1, skew: .3, blush: .25, perk: 4 } },
    cat: { label: 'Cat face', group: 'Silly', mouth: 'cat', p: { squint: .35, smile: .6, blush: .35, perk: 6, headTilt: 3 } },
    smug: { label: 'Smug', group: 'Silly', p: { open: .55, squint: .3, smile: .75, skew: .75, browLY: 7, browTilt: 14, headTilt: 3, blush: .12 } },
    cool: { label: 'Cool', group: 'Silly', p: { open: .45, lidTilt: 6, smile: .55, skew: .5, browY: -2, perk: 2 }, fx: ['twinkle'] },
    dizzy: { label: 'Dizzy', group: 'Silly', eye: 'spiral', mouth: 'wave', p: { perk: -4, browTilt: 36 }, fx: ['stars'], loop: 'wobble' },
    ko: { label: 'Knocked out', group: 'Silly', eye: 'x', p: { mOpen: .3, mRound: .25, smile: -.2, tongueOut: .7, perk: -9, headTilt: -5 }, fx: ['stars'] },
    curious: { label: 'Curious', group: 'Thinking', p: { headTilt: 5, browRY: 9, browLY: -1, eyeSize: 1.08, mOpen: .3, mRound: .9, smile: 0, mWidth: .8, earR: -6, perk: 4 } },
    thinking: { label: 'Thinking', group: 'Thinking', p: { lookX: .6, lookY: -.75, skew: -.7, smile: .1, mWidth: .8, browLY: 7, browRY: -2, browTilt: 20, dots: 1, headTilt: 2 } },
    confused: { label: 'Confused', group: 'Thinking', mouth: 'wave', p: { browLY: 9, browRY: -5, browTilt: 18, headTilt: -5, question: 1, earL: 6, earR: 4 } },
    idea: { label: 'Got an idea', group: 'Thinking', p: { eyeSize: 1.1, browY: 13, mOpen: .5, mRound: .35, smile: .7, bulb: 1, perk: 8, arm: -12 }, fx: ['sparkles'] },
    determined: { label: 'Determined', group: 'Thinking', p: { browArch: .3, browTilt: -10, browY: -4, browTh: 8.5, lidTilt: 10, open: .9, smile: .35, mWidth: .8, perk: 5, arm: -8 } },
    surprised: { label: 'Surprised', group: 'Surprise', p: { eyeSize: 1.18, hl: 1.1, browY: 15, browTilt: 22, mOpen: .7, mRound: 1, smile: 0, perk: 8, exclaim: 1 }, loop: 'jolt' },
    shocked: { label: 'Shocked', group: 'Surprise', eye: 'dot', p: { browY: 19, browTilt: 30, mOpen: 1, mRound: .55, smile: -.3, perk: 9, exclaim: 1, gloom: .6 }, loop: 'jolt' },
    scared: { label: 'Scared', group: 'Surprise', p: { eyeSize: 1.04, hl: .55, browY: 10, browTilt: 46, lidTilt: -10, smile: -.6, mOpen: .42, mWidth: 1, teeth: 1, sweat: 1, perk: -8, arm: 5 }, loop: 'shiver' },
    nervous: { label: 'Nervous', group: 'Surprise', mouth: 'wave', p: { browTilt: 40, browY: 3, sweat: 1, blush: .2, smile: .2 }, loop: 'glance' },
    embarrassed: { label: 'Embarrassed', group: 'Surprise', eye: 'squeeze', p: { smile: .55, mOpen: .32, mWidth: 1.1, teeth: .9, blush: 1, blushLines: 1, sweat: 1, perk: -5, browTilt: 38 } },
    sad: { label: 'Sad', group: 'Sad', p: { open: .78, lidTilt: -14, browTilt: 50, browY: 2, smile: -.7, mWidth: .85, lookY: .45, perk: -8, headTilt: -3, tear: 1 } },
    crying: { label: 'Crying', group: 'Sad', eye: 'squeeze', p: { mOpen: .62, smile: -1, mRound: .2, browTilt: 52, browY: 4, stream: 1, perk: -9, blush: .35 }, loop: 'sob' },
    bored: { label: 'Bored', group: 'Sad', p: { open: .5, lookX: -.75, lookY: -.2, smile: 0, mWidth: .7, skew: .3, headTilt: 4, perk: -6, browTilt: 22, browY: -2 } },
    unimpressed: { label: 'Unimpressed', group: 'Sad', eye: 'line', p: { smile: 0, mWidth: .75, browY: -2, browTilt: 12, sweat: .6 } },
    angry: { label: 'Angry', group: 'Angry', p: { lidTilt: 30, open: .92, browTilt: -30, browArch: -.2, browY: -10, browTh: 9, smile: -.65, mOpen: .16, teeth: .8, mWidth: .95, anger: 1, perk: -3 }, fx: ['steam'], loop: 'vibrate' },
    grumpy: { label: 'Grumpy', group: 'Angry', p: { open: .55, lidTilt: 10, browTilt: -8, browY: -5, smile: -.3, skew: -.45, lookX: .55, perk: -3, mWidth: .8 } },
    sleepy: { label: 'Sleepy', group: 'Sleepy', p: { open: .32, lidTilt: -4, browY: -2, browTilt: 30, smile: 0, perk: -7, headTilt: -3 }, loop: 'nodoff' },
    asleep: { label: 'Asleep', group: 'Sleepy', p: { open: 0, bend: 12, smile: .2, mOpen: .14, mRound: .9, mWidth: .55, perk: -9, headTilt: -5, browTilt: 26 }, fx: ['zzz'], loop: 'breathe' },
    relieved: { label: 'Relieved', group: 'Sleepy', p: { open: 0, bend: 12, smile: .5, mOpen: .14, mRound: .5, browTilt: 36, sweat: .5 }, fx: ['puff'] },
  };

  const ACTIONS = ['wave', 'nod', 'shake', 'hop', 'yawn', 'sneeze', 'look around', 'ear wiggle', 'spin'];

  class RodoBunny {
    constructor(host, opts = {}) {
      this.o = Object.assign({ base: 'assets/', prefix: 'rodo-bunny-', earMax: 14, follow: true, idle: true, size: null }, opts);
      this.piv = Object.assign({}, PIV, opts.piv);   // another picture in the same pose can move its own joints (e.g. the fluffy bunny's floppy ears)
      this.host = host;
      this.uid = 'rb' + (++UID);
      this.cur = Object.assign({}, DEF);
      this.tgt = Object.assign({}, DEF);
      this.man = {};
      this.exp = 'neutral';
      this.eyeAlt = {}; this.eyeAltT = '';
      this.mAlt = {}; this.mAltT = '';
      this.anims = []; this.parts = []; this.emit = {};
      this.blink = 0; this.nextBlink = 1.2; this.blinkT = -1; this.blinkDouble = false;
      this.look = { x: 0, y: 0, t: 0 }; this.sacc = { x: 0, y: 0, next: 1 };
      this.ears = { L: { a: 0, v: 0 }, R: { a: 0, v: 0 } };
      this.talk = { until: 0, next: 0, open: 0, round: 0 };
      this.pokes = [];
      this.t = 0; this.prevHead = 0;
      this.build();
      this.express('neutral');
      this.loop = this.loop.bind(this);
      this.last = performance.now();
      requestAnimationFrame(this.loop);
    }

    /* ---------- building the SVG ---------- */
    build() {
      const u = this.uid, B = this.o.base;
      const svg = this.svg = el('svg', { viewBox: '-90 -130 950 1150', class: 'rodo-bunny', role: 'img', 'aria-label': 'Rodo' });
      svg.style.cssText = 'width:100%;height:100%;display:block;overflow:visible;touch-action:manipulation;user-select:none';
      const defs = el('defs', null, svg);
      const lg = (id, stops, x2 = 0, y2 = 1) => { const g = el('linearGradient', { id: u + id, x1: 0, y1: 0, x2, y2 }, defs); stops.forEach(([o, c, a]) => el('stop', { offset: o, 'stop-color': c, 'stop-opacity': a ?? 1 }, g)); };
      lg('iris', [[0, C.iris0], [.45, C.iris1], [1, C.iris2]]);
      lg('mouth', [[0, C.mouth0], [1, C.mouth1]]);
      lg('tongue', [[0, C.tongue0], [1, C.tongue1]]);
      lg('heart', [[0, '#e8295a'], [1, '#9e0d33']]);
      lg('tear', [[0, '#d8f0ff'], [1, '#8ccfff']]);
      lg('gloom', [[0, '#7b74c9', .55], [1, '#7b74c9', 0]]);
      const rg = el('radialGradient', { id: u + 'shadow' }, defs);
      el('stop', { offset: 0, 'stop-color': '#000', 'stop-opacity': .22 }, rg); el('stop', { offset: 1, 'stop-color': '#000', 'stop-opacity': 0 }, rg);
      const bl = el('filter', { id: u + 'blur', x: '-50%', y: '-50%', width: '200%', height: '200%' }, defs);
      el('feGaussianBlur', { stdDeviation: 7 }, bl);
      const soft = el('filter', { id: u + 'soft', x: '-20%', y: '-20%', width: '140%', height: '140%' }, defs);
      el('feGaussianBlur', { stdDeviation: .6 }, soft);

      this.shadow = el('ellipse', { cx: this.piv.feet[0], cy: this.piv.feet[1] - 2, rx: 175, ry: 17, fill: `url(#${u}shadow)` }, svg);
      this.rootG = el('g', null, svg);
      this.torsoG = el('g', null, this.rootG);
      const img = (name, parent) => el('image', { href: B + this.o.prefix + name + '.webp', x: 0, y: 0, width: 770, height: 986 }, parent);
      img('torso', this.torsoG);
      this.armG = el('g', null, this.torsoG); img('arm', this.armG);
      this.headG = el('g', null, this.rootG);
      this.earLG = el('g', null, this.headG); img('ear-l', this.earLG);
      this.earRG = el('g', null, this.headG); img('ear-r', this.earRG);
      this.headImg = img('head', this.headG);
      this.faceG = el('g', null, this.headG);
      this.buildFace(defs);
      this.buildHeadFx();
      this.fxG = el('g', { 'pointer-events': 'none' }, svg);
      this.host.appendChild(svg);

      svg.addEventListener('pointerdown', e => this.onPoke(e));
      window.addEventListener('pointermove', e => { this.look.cx = e.clientX; this.look.cy = e.clientY; this.look.t = this.t; });
    }

    buildFace(defs) {
      const u = this.uid, F = this.faceG;
      // cheeks
      this.blushG = el('g', { filter: `url(#${u}blur)` }, F);
      this.blushEls = [
        el('ellipse', { cx: 338, cy: 530, rx: 36, ry: 17, fill: C.blush, transform: 'rotate(-14 338 530)' }, this.blushG),
        el('ellipse', { cx: 622, cy: 462, rx: 24, ry: 14, fill: C.blush, transform: 'rotate(-18 622 462)' }, this.blushG),
      ];
      this.blushLinesG = el('g', { stroke: '#f0587b', 'stroke-width': 3.2, 'stroke-linecap': 'round', fill: 'none' }, F);
      [[312, 528], [330, 524], [348, 520], [606, 462], [620, 458]].forEach(([x, y]) => el('path', { d: `M${x} ${y} l7 -13` }, this.blushLinesG));

      // eyes
      this.eyes = EYES.map((E, i) => {
        const g = el('g', { transform: `translate(${E.c[0]} ${E.c[1]}) rotate(${E.rot}) scale(${E.sx} ${E.sy})` }, F);
        const move = el('g', null, g);
        const base = el('g', null, move);
        const cp = el('clipPath', { id: `${u}eye${i}` }, defs);
        const clip = el('path', { d: '' }, cp);
        const inner = el('g', { 'clip-path': `url(#${u}eye${i})` }, base);
        el('ellipse', { rx: RX + 1.6, ry: RY + 1.6, fill: '#efe7e8' }, inner);
        el('ellipse', { rx: RX, ry: RY, fill: `url(#${u}iris)` }, inner);
        el('ellipse', { cx: 0, cy: RY * .55, rx: RX * .7, ry: RY * .32, fill: '#8a2238', opacity: .35, filter: `url(#${u}blur)` }, inner);
        const hl = el('g', null, inner);
        const hl1 = el('ellipse', { cx: 7, cy: -24, rx: 9.5, ry: 11.5, fill: '#fff', transform: 'rotate(-12 7 -24)' }, hl);
        const hl2 = el('ellipse', { cx: -15, cy: 22, rx: 4.2, ry: 5, fill: '#fff', opacity: .5 }, hl);
        const hl3 = el('circle', { cx: 18, cy: -6, r: 3, fill: '#fff', opacity: .0 }, hl);
        const lid = el('path', { d: '', fill: 'none', stroke: C.line, 'stroke-width': 6, 'stroke-linecap': 'round' }, move);
        // alternative eye shapes
        const alt = {};
        const s = E.side;
        alt.heart = el('g', null, move);
        el('path', { d: 'M0 30 C-44 2 -40 -38 -14 -38 C-5 -38 0 -31 0 -24 C0 -31 5 -38 14 -38 C40 -38 44 2 0 30Z', fill: `url(#${u}heart)` }, alt.heart);
        el('ellipse', { cx: -17, cy: -20, rx: 6, ry: 8.5, fill: '#fff', opacity: .85, transform: 'rotate(-30 -17 -20)' }, alt.heart);
        alt.star = el('g', null, move);
        el('path', { d: star(0, 0, 40, 17, 5), fill: `url(#${u}iris)`, 'stroke-linejoin': 'round', stroke: C.iris1, 'stroke-width': 4 }, alt.star);
        el('path', { d: star(8, -12, 11, 4.5, 4), fill: '#fff' }, alt.star);
        el('circle', { cx: -12, cy: 14, r: 4, fill: '#fff', opacity: .7 }, alt.star);
        alt.spiral = el('path', { d: spiral(), fill: 'none', stroke: C.iris1, 'stroke-width': 6, 'stroke-linecap': 'round' }, move);
        alt.x = el('path', { d: 'M-24 -24 L24 24 M24 -24 L-24 24', stroke: C.iris1, 'stroke-width': 9, 'stroke-linecap': 'round' }, move);
        alt.squeeze = el('path', { d: s < 0 ? 'M-20 -24 L18 0 L-20 24' : 'M20 -24 L-18 0 L20 24', fill: 'none', stroke: C.iris1, 'stroke-width': 9, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, move);
        alt.dot = el('g', null, move);
        el('ellipse', { rx: 11, ry: 14, fill: `url(#${u}iris)` }, alt.dot);
        el('circle', { cx: 3, cy: -5, r: 3.2, fill: '#fff' }, alt.dot);
        alt.line = el('path', { d: 'M-34 6 L34 6', stroke: C.iris1, 'stroke-width': 8, 'stroke-linecap': 'round' }, move);
        for (const k in alt) alt[k].setAttribute('opacity', 0);
        // tears live with the eye
        const tear = el('g', { opacity: 0 }, move);
        el('path', { d: 'M0 -11 C7 0 9 6 9 10 A9 9 0 0 1 -9 10 C-9 6 -7 0 0 -11Z', fill: `url(#${u}tear)`, stroke: '#7cc2f2', 'stroke-width': 1.2 }, tear);
        el('ellipse', { cx: -3, cy: 9, rx: 2.4, ry: 3.5, fill: '#fff', opacity: .9 }, tear);
        const stream = el('path', { d: '', fill: 'none', stroke: C.tear, 'stroke-width': 13, 'stroke-linecap': 'round', opacity: 0 }, move);
        return { E, g, move, base, clip, hl, hl1, hl2, hl3, lid, alt, tear, stream };
      });

      // brows
      this.brows = BROWS.map(B => {
        const g = el('g', { transform: `translate(${B.c[0]} ${B.c[1]}) rotate(${FACE_ROT}) scale(${B.sx} 1)` }, F);
        return { B, path: el('path', { fill: C.line }, g) };
      });

      // mouth
      const mg = el('g', { transform: `translate(${MOUTH.c[0]} ${MOUTH.c[1]}) rotate(${FACE_ROT}) scale(${MOUTH.sx})` }, F);
      this.mouthMove = el('g', null, mg);
      this.mBase = el('g', null, this.mouthMove);
      const mcp = el('clipPath', { id: u + 'mclip' }, defs);
      this.mClip = el('path', { d: '' }, mcp);
      this.mFill = el('path', { d: '', fill: `url(#${u}mouth)`, stroke: C.line, 'stroke-width': 1.6, 'stroke-linejoin': 'round' }, this.mBase);
      const mi = el('g', { 'clip-path': `url(#${u}mclip)` }, this.mBase);
      this.mTongue = el('ellipse', { fill: `url(#${u}tongue)` }, mi);
      this.mTeeth = el('path', { d: '', fill: '#fbf7f6' }, mi);
      this.mTongueOut = el('g', null, this.mBase);
      this.mTongueOutP = el('path', { d: '', fill: `url(#${u}tongue)`, stroke: '#c43c5c', 'stroke-width': 1.5 }, this.mTongueOut);
      this.mTongueLine = el('path', { d: '', stroke: '#c43c5c', 'stroke-width': 1.6, 'stroke-linecap': 'round', fill: 'none' }, this.mTongueOut);
      this.mAlts = {
        wave: el('path', { d: '', fill: 'none', stroke: C.line, 'stroke-width': 6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, this.mouthMove),
        cat: el('path', { d: 'M-24 -6 Q-12 12 0 -2 Q12 12 24 -6', fill: 'none', stroke: C.line, 'stroke-width': 6, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, this.mouthMove),
        kiss: el('path', { d: 'M-4 -16 Q14 -14 2 -3 Q14 6 -4 12', fill: 'none', stroke: C.line, 'stroke-width': 6.5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' }, this.mouthMove),
      };
      for (const k in this.mAlts) this.mAlts[k].setAttribute('opacity', 0);
    }

    buildHeadFx() {
      const u = this.uid, H = this.headG;
      const fx = this.hfx = {};
      // sweat drop on the side of the head
      fx.sweat = el('g', { opacity: 0 }, H);
      fx.sweatIn = el('g', null, fx.sweat);
      el('path', { d: 'M0 -26 C10 -8 16 2 16 10 A16 16 0 0 1 -16 10 C-16 2 -10 -8 0 -26Z', fill: `url(#${u}tear)`, stroke: '#78bfee', 'stroke-width': 1.5 }, fx.sweatIn);
      el('ellipse', { cx: -6, cy: 8, rx: 4, ry: 6.5, fill: '#fff', opacity: .9 }, fx.sweatIn);
      // anger vein mark
      fx.anger = el('g', { opacity: 0 }, H);
      fx.angerIn = el('g', { stroke: '#e5274f', 'stroke-width': 7, 'stroke-linecap': 'round', fill: 'none' }, fx.anger);
      ['M-6 -22 Q-6 -6 -22 -6', 'M6 -22 Q6 -6 22 -6', 'M-6 22 Q-6 6 -22 6', 'M6 22 Q6 6 22 6'].forEach(d => el('path', { d }, fx.angerIn));
      // gloom lines on the forehead
      fx.gloom = el('g', { opacity: 0 }, H);
      for (let i = 0; i < 6; i++) el('rect', { x: 345 + i * 22, y: 232 + (i % 2) * 8, width: 5, height: 95 - (i % 3) * 14, rx: 2.5, fill: `url(#${u}gloom)` }, fx.gloom);
      // question / exclamation / thinking dots / idea bulb (above head, right)
      const txt = (s, size, col) => { const g = el('g', { opacity: 0 }, H); const t = el('text', { x: 0, y: 0, 'font-size': size, 'font-weight': 800, 'text-anchor': 'middle', 'font-family': 'ui-rounded, "SF Pro Rounded", system-ui, sans-serif', fill: col, stroke: '#fff', 'stroke-width': 6, 'paint-order': 'stroke' }, g); t.textContent = s; return g; };
      fx.question = txt('?', 96, C.ear);
      fx.exclaim = txt('!', 104, C.ear);
      fx.dots = el('g', { opacity: 0 }, H);
      [0, 1, 2].forEach(i => el('circle', { cx: i * 26, cy: 0, r: 8, fill: C.ear }, fx.dots));
      fx.dotEls = [...fx.dots.children];
      fx.bulb = el('g', { opacity: 0 }, H);
      const bulbIn = el('g', null, fx.bulb);
      el('circle', { cx: 0, cy: 0, r: 46, fill: '#ffe680', opacity: .35, filter: `url(#${u}blur)` }, bulbIn);
      el('path', { d: 'M-17 18 C-17 4 -28 -2 -28 -18 A28 28 0 0 1 28 -18 C28 -2 17 4 17 18Z', fill: '#ffd54a', stroke: '#e0a800', 'stroke-width': 3 }, bulbIn);
      el('rect', { x: -14, y: 20, width: 28, height: 14, rx: 4, fill: '#b9b4ae' }, bulbIn);
      el('path', { d: 'M-8 -20 Q-14 -10 -10 0', stroke: '#fff', 'stroke-width': 5, fill: 'none', 'stroke-linecap': 'round', opacity: .8 }, bulbIn);
      fx.rays = el('g', { stroke: '#ffc928', 'stroke-width': 6, 'stroke-linecap': 'round' }, fx.bulb);
      for (let i = 0; i < 7; i++) { const a = (-180 + i * 30) * Math.PI / 180; el('line', { x1: Math.cos(a) * 44, y1: Math.sin(a) * 44 - 6, x2: Math.cos(a) * 60, y2: Math.sin(a) * 60 - 6 }, fx.rays); }
      fx.question.setAttribute('transform', 'translate(712 230)');
      fx.exclaim.setAttribute('transform', 'translate(705 222)');
      fx.dots.setAttribute('transform', 'translate(600 60)');
      fx.gloom.setAttribute('transform', '');
    }

    /* ---------- public API ---------- */
    express(name) {
      const X = EXPRESSIONS[name]; if (!X) return;
      const changed = name !== this.exp;
      this.exp = name; this.man = {};
      this.tgt = Object.assign({}, DEF, X.p || {});
      this.eyeAltT = X.eye || ''; this.mAltT = X.mouth || '';
      this.fx = new Set(X.fx || []); this.loopName = X.loop || '';
      this.loopT0 = this.t;
      if (changed && Math.random() < .6 && !X.eye && (X.p?.open ?? 1) > .3) this.doBlink();
      if (X.loop === 'jolt') this.play(.5, (p, o) => { const k = Math.sin(p * Math.PI) * (1 - p); o.y -= 22 * k; o.sqy *= 1 + .05 * k; o.sqx *= 1 - .03 * k; });
      if (changed) this.play(.35, (p, o) => { o.headY += Math.sin(p * Math.PI) * 3; });
      if (name === 'love' || name === 'kiss') this.burst('hearts', 3);
      if (name === 'excited' || name === 'idea' || name === 'proud') this.burst('sparkles', 5);
      return this;
    }
    set(k, v) { if (k in DEF) { this.man[k] = +v; } return this; }
    clear() { this.man = {}; return this; }
    get(k) { return this.cur[k]; }
    say(text, ms) {
      const dur = ms || clamp(String(text || '').length * 62, 600, 6000);
      this.talk.until = this.t + dur / 1000;
      if (this.o.onSay) this.o.onSay(text, dur);
      return dur;
    }
    act(name) {
      const A = {
        wave: () => this.play(1.9, (p, o) => { const e = smooth(0, .12, p) * (1 - smooth(.85, 1, p)); o.arm += e * (-9 + Math.sin(p * Math.PI * 7) * 5); o.headTilt += e * 2.5; o.perk += e * 3; o.smile += e * .2; }),
        nod: () => this.play(1.1, (p, o) => { const k = Math.sin(p * Math.PI * 3) * (1 - p); o.headY += k * 10; o.lookY += k * .35; o.earL -= k * 4; o.earR += k * 4; }),
        shake: () => this.play(1.2, (p, o) => { const k = Math.sin(p * Math.PI * 5) * (1 - p * .7); o.headTilt += k * 5; o.lookX += k * .7; o.bodyTilt += k * 1; }),
        hop: () => this.jump(70),
        spin: () => this.play(1.0, (p, o) => { const k = Math.sin(p * Math.PI); o.bodyTilt += Math.sin(p * Math.PI * 2) * 9; o.y -= k * 40; o.headTilt += Math.sin(p * Math.PI * 2) * 6; o.perk += k * 6; }),
        yawn: () => this.play(2.4, (p, o) => { const k = smooth(0, .3, p) * (1 - smooth(.7, 1, p)); o.mOpen += k * .95; o.mRound += k * .6; o.smile -= k * .9; o.open -= k * .95; o.bendAdd = (o.bendAdd || 0) + k * 4; o.browY += k * 6; o.headTilt -= k * 4; o.perk -= k * 4; o.arm += k * 4; o.sqy *= 1 + k * .02; }),
        sneeze: () => this.play(1.8, (p, o) => {
          const pre = smooth(0, .55, p) * (1 - smooth(.55, .6, p)), hit = smooth(.55, .6, p) * (1 - smooth(.62, 1, p));
          o.open -= pre * .6 + hit; o.browY += pre * 10 - hit * 6; o.mOpen += pre * .55 - hit * .2; o.mRound += pre * .6; o.headTilt += pre * -4 + hit * 7; o.headY += hit * 12; o.perk += pre * 5 - hit * 8; o.y += hit * 4; o.smile -= pre * .7;
          if (p > .56 && !o._sn) { o._sn = 1; this.burst('puff', 4, [600, 520]); }
        }),
        'look around': () => this.play(2.6, (p, o) => { const k = smooth(0, .1, p) * (1 - smooth(.9, 1, p)); o.lookX += k * (p < .45 ? -.9 : p < .55 ? lerp(-.9, .9, (p - .45) / .1) : .9); o.lookY += k * -.2; o.headTilt += k * (p < .5 ? -2 : 2); }),
        'ear wiggle': () => this.play(1.4, (p, o) => { const k = Math.sin(p * Math.PI); o.earL += Math.sin(p * Math.PI * 8) * 9 * k; o.earR += Math.sin(p * Math.PI * 8 + 1.6) * 9 * k; o.smile += k * .25; }),
      };
      (A[name] || (() => { }))();
      return this;
    }

    /* ---------- motion helpers ---------- */
    play(dur, fn) { this.anims.push({ t0: this.t, dur, fn }); }
    jump(h) {
      this.play(.85, (p, o) => {
        if (p < .18) { const k = Math.sin(p / .18 * Math.PI); o.sqy *= 1 - .07 * k; o.sqx *= 1 + .05 * k; }
        else if (p < .78) { const q = (p - .18) / .6, k = Math.sin(q * Math.PI); o.y -= h * k; o.sqy *= 1 + .04 * (1 - q); o.sqx *= 1 - .03 * (1 - q); o.earVy = Math.cos(q * Math.PI); }
        else { const k = Math.sin((p - .78) / .22 * Math.PI); o.sqy *= 1 - .06 * k; o.sqx *= 1 + .045 * k; }
      });
    }
    doBlink(double) { if (this.blinkT < 0) { this.blinkT = 0; this.blinkDouble = !!double; } }
    onPoke(e) {
      const pt = this.toSvg(e.clientX, e.clientY);
      if (pt.y < 330 && Math.hypot(pt.x - 417, pt.y - 470) > 255) { // an ear
        const side = pt.x < 450 ? 'L' : 'R';
        this.ears[side].v += side === 'L' ? 260 : -260;
        this.burst('sparkles', 2, [pt.x, pt.y]);
        return;
      }
      this.pokes = this.pokes.filter(t => this.t - t < 1.6); this.pokes.push(this.t);
      const prev = this.exp, n = this.pokes.length;
      this.play(.4, (p, o) => { const k = Math.sin(p * Math.PI) * (1 - p * .4); o.sqy *= 1 - .05 * k; o.sqx *= 1 + .04 * k; o.perk += 8 * k; });
      if (n >= 4) { this.express('laugh'); clearTimeout(this._pk); this._pk = setTimeout(() => this.express(prev === 'laugh' ? 'happy' : prev), 2200); }
      else {
        this.eyeAltT = 'squeeze'; const m = this.mAltT;
        this.tgt.mOpen = .3; this.tgt.blush = Math.max(this.tgt.blush, .5);
        clearTimeout(this._pk); this._pk = setTimeout(() => this.express(n >= 2 ? 'giggle' : prev), 380);
        if (n >= 2) setTimeout(() => this.exp === 'giggle' && this.express(prev === 'giggle' ? 'happy' : prev), 2000);
      }
    }
    toSvg(x, y) { const m = this.svg.getScreenCTM(); if (!m) return { x: 0, y: 0 }; const p = new DOMPoint(x, y).matrixTransform(m.inverse()); return { x: p.x, y: p.y }; }

    /* ---------- particles ---------- */
    burst(kind, n = 1, at) { for (let i = 0; i < n; i++) this.spawn(kind, at); }
    spawn(kind, at) {
      const g = el('g', null, this.fxG), u = this.uid;
      let P;
      const headPt = (x, y) => this.headPoint(x, y);
      if (kind === 'hearts') {
        const s = rnd(.6, 1.1), [x, y] = at || headPt(rnd(300, 640), rnd(230, 320));
        el('path', { d: 'M0 18 C-26 2 -24 -20 -9 -20 C-3 -20 0 -16 0 -12 C0 -16 3 -20 9 -20 C24 -20 26 2 0 18Z', fill: `url(#${u}heart)` }, g);
        P = { x, y, vx: rnd(-25, 25), vy: rnd(-90, -60), life: rnd(1.8, 2.6), s, wob: rnd(0, 6), rot: rnd(-15, 15) };
      } else if (kind === 'sparkles' || kind === 'twinkle') {
        const a = rnd(-Math.PI * .95, -Math.PI * .05), r = rnd(270, 360);
        const [x, y] = at || (kind === 'twinkle' ? headPt(640 + rnd(-20, 30), 330 + rnd(-30, 20)) : headPt(430 + Math.cos(a) * r, 400 + Math.sin(a) * r * .9));
        el('path', { d: star(0, 0, 20, 5, 4), fill: kind === 'twinkle' ? '#ffd34d' : (Math.random() < .5 ? '#ffd34d' : C.ear) }, g);
        P = { x, y, vx: 0, vy: -8, life: rnd(.7, 1.1), s: rnd(.6, 1.2), pop: 1, rot: rnd(0, 45), spin: rnd(-90, 90) };
      } else if (kind === 'zzz') {
        const [x, y] = headPt(650, 250);
        const t = el('text', { 'font-size': 52, 'font-weight': 800, fill: '#8c7fd8', 'font-family': 'ui-rounded, system-ui, sans-serif', stroke: '#fff', 'stroke-width': 5, 'paint-order': 'stroke' }, g); t.textContent = 'z';
        P = { x, y, vx: rnd(28, 45), vy: rnd(-55, -42), life: 2.6, s: .55, grow: .5, wob: rnd(0, 6), rot: rnd(-15, 5) };
      } else if (kind === 'steam' || kind === 'puff') {
        const side = Math.random() < .5;
        const [x, y] = at || (kind === 'steam' ? headPt(side ? 150 : 700, side ? 360 : 380) : headPt(560, 520));
        el('circle', { r: 16, fill: kind === 'steam' ? '#fff' : '#eef1f6', stroke: '#d7dce6', 'stroke-width': 2 }, g);
        P = { x, y, vx: kind === 'steam' ? (side ? -60 : 60) : rnd(40, 80), vy: kind === 'steam' ? -70 : rnd(-30, 10), life: 1.1, s: .5, grow: 1.4, drag: 1.5 };
      } else if (kind === 'stars') {
        el('path', { d: star(0, 0, 18, 7.5, 5), fill: '#ffd34d', stroke: '#e0a800', 'stroke-width': 2 }, g);
        P = { orbit: true, ph: rnd(0, Math.PI * 2), life: 1e9, s: .9 };
      }
      P.g = g; P.t0 = this.t; P.kind = kind;
      this.parts.push(P);
      return P;
    }
    headPoint(x, y) { // a point on the head layer → page coordinates (follows the head's movement)
      const m = this.headM; if (!m) return [x, y];
      return [m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f];
    }

    /* ---------- the frame ---------- */
    loop(now) {
      if (this.stopped) { this.running = false; return; }
      this.running = true;
      const dt = Math.min(.05, (now - this.last) / 1000); this.last = now; this.t += dt;
      try { this.step(dt); } catch (e) { console.error(e); }
      requestAnimationFrame(this.loop);
    }
    // Website: stop drawing while Rodo is off screen, start again when he is back.
    pause() { this.stopped = true; return this; }
    resume() { this.stopped = false; if (!this.running) { this.last = performance.now(); requestAnimationFrame(this.loop); } return this; }

    step(dt) {
      const t = this.t, cur = this.cur, tgt = Object.assign({}, this.tgt, this.man);

      // look: cursor, or small idle glances
      let lx = tgt.lookX, ly = tgt.lookY;
      const following = this.o.follow && this.look.cx != null && t - this.look.t < 2.5 && !('lookX' in (EXPRESSIONS[this.exp].p || {})) && !('lookX' in this.man) && !('lookY' in this.man);
      if (following) {
        const m = this.svg.getScreenCTM();
        if (m) {
          const fx = m.a * 480 + m.e, fy = m.d * 420 + m.f, reach = m.a * 520;
          lx = clamp((this.look.cx - fx) / reach, -1, 1); ly = clamp((this.look.cy - fy) / reach, -1, 1);
        }
      } else if (this.o.idle) {
        if (t > this.sacc.next) { this.sacc.x = rnd(-.35, .35); this.sacc.y = rnd(-.25, .2); this.sacc.next = t + rnd(1.2, 3.6); if (Math.random() < .3) { this.sacc.x = 0; this.sacc.y = 0; } }
        lx += this.sacc.x; ly += this.sacc.y;
      }
      if (this.loopName === 'glance') { const g = Math.sin(t * 2.2); lx = g > .3 ? .7 : g < -.3 ? -.7 : 0; }
      tgt.lookX = clamp(lx, -1, 1); tgt.lookY = clamp(ly, -1, 1);

      // talking
      if (t < this.talk.until) {
        if (t > this.talk.next) { this.talk.open = Math.random() < .18 ? .05 : rnd(.22, .7); this.talk.round = rnd(0, .7); this.talk.next = t + rnd(.07, .14); }
        tgt.mOpen = Math.max(tgt.mOpen, this.talk.open); tgt.mRound = lerp(tgt.mRound, this.talk.round, .6);
        if (tgt.smile < 0) tgt.smile *= .6;
      }

      // ease every value
      for (const k in DEF) { const rate = SPEED[k] || 10; cur[k] += (tgt[k] - cur[k]) * (1 - Math.exp(-dt * rate)); }
      const ease = (obj, target, rate) => { for (const k of new Set([...Object.keys(obj), target])) { if (!k) continue; obj[k] = (obj[k] || 0) + (((k === target) ? 1 : 0) - (obj[k] || 0)) * (1 - Math.exp(-dt * rate)); } };
      ease(this.eyeAlt, this.eyeAltT, 14); ease(this.mAlt, this.mAltT, 14);

      // blinking
      if (this.blinkAgain && t > this.blinkAgain) { this.blinkAgain = 0; this.doBlink(); }
      if (this.o.idle && t > this.nextBlink) { this.doBlink(Math.random() < .15); this.nextBlink = t + rnd(2.2, 5.5); }
      if (this.blinkT >= 0) {
        this.blinkT += dt; const T = this.blinkT, d = .16;
        this.blink = T < .06 ? T / .06 : T < d ? 1 - (T - .06) / (d - .06) : 0;
        if (T >= d) { this.blinkT = -1; this.blink = 0; if (this.blinkDouble) { this.blinkDouble = false; this.blinkAgain = t + .09; } }
      }

      // motion offsets: one-shot animations + the expression's loop
      const o = { y: 0, x: 0, sqx: 1, sqy: 1, headTilt: 0, headY: 0, bodyTilt: 0, arm: 0, perk: 0, earL: 0, earR: 0, lookX: 0, lookY: 0, mOpen: 0, mRound: 0, smile: 0, open: 0, browY: 0, earVy: 0 };
      this.anims = this.anims.filter(a => { const p = (t - a.t0) / a.dur; if (p >= 1) return false; a.fn(p, o); return true; });
      const lt = t - (this.loopT0 || 0);
      switch (this.loopName) {
        case 'sway': o.bodyTilt += Math.sin(lt * 1.7) * 1.6; o.headTilt += Math.sin(lt * 1.7 + .6) * 2.4; break;
        case 'bounce': { const b = Math.abs(Math.sin(lt * 6.5)); o.y -= b * 16; o.sqy *= 1 + (b - .5) * .03; o.sqx *= 1 - (b - .5) * .02; o.earVy = Math.cos(lt * 13); break; }
        case 'giggle': o.headY += Math.abs(Math.sin(lt * 17)) * 3; o.headTilt += Math.sin(lt * 3) * 2; break;
        case 'shiver': o.x += Math.sin(lt * 70) * 1.8; o.headTilt += Math.sin(lt * 53) * .5; break;
        case 'vibrate': o.x += Math.sin(lt * 80) * 1.1; o.y += Math.sin(lt * 61) * .6; break;
        case 'sob': { const s = Math.max(0, Math.sin(lt * 4.5)); o.headY += s * 5; o.sqy *= 1 - s * .01; o.mOpen += s * .15; break; }
        case 'wobble': o.headTilt += Math.sin(lt * 3.2) * 6; o.bodyTilt += Math.sin(lt * 3.2 + 1.2) * 2.2; o.x += Math.sin(lt * 3.2 + 2) * 6; break;
        case 'nodoff': { const c = (lt % 4.5) / 4.5; const d = c < .8 ? smooth(0, .8, c) : 1 - smooth(.8, .86, c); o.headTilt -= d * 6; o.headY += d * 8; o.open -= d * .3; break; }
        case 'breathe': o.headY += Math.sin(lt * 1.6) * 3; o.sqy *= 1 + Math.sin(lt * 1.6) * .006; break;
      }
      const v = k => (cur[k] || 0) + (o[k] || 0);

      // breathing
      const br = Math.sin(t * 2.1);
      const bsy = 1 + br * .006 * (this.o.idle ? 1 : 0);
      const fp = this.piv.feet;
      const tf = `translate(${r1(o.x)} ${r1(o.y)}) translate(${fp[0]} ${fp[1]}) rotate(${r1(v('bodyTilt') * 10) / 10}) scale(${o.sqx.toFixed(4)} ${o.sqy.toFixed(4)}) translate(${-fp[0]} ${-fp[1]})`;
      this.rootG.setAttribute('transform', tf);
      this.torsoG.setAttribute('transform', `translate(${fp[0]} ${fp[1]}) scale(1 ${bsy.toFixed(4)}) translate(${-fp[0]} ${-fp[1]})`);
      const lift = -(bsy - 1) * 313;
      this.armG.setAttribute('transform', `rotate(${r1(clamp(v('arm'), -14, 8))} ${this.piv.arm[0]} ${this.piv.arm[1]})`);
      const lookTilt = cur.lookX * 2.2;
      const headTilt = v('headTilt') + lookTilt;
      const hy = lift + v('headY') + cur.lookY * 2;
      this.headG.setAttribute('transform', `translate(0 ${r1(hy)}) rotate(${r1(headTilt * 10) / 10} ${this.piv.neck[0]} ${this.piv.neck[1]})`);
      { const a = headTilt * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), [px, py] = this.piv.neck;
        this.headM = { a: c, b: s, c: -s, d: c, e: px - c * px + s * py + o.x, f: py - s * px - c * py + hy + o.y }; }
      const sh = clamp(1 + o.y / 300, .55, 1);
      this.shadow.setAttribute('transform', `translate(${fp[0] + o.x} ${fp[1]}) scale(${(sh * o.sqx).toFixed(3)} ${sh.toFixed(3)}) translate(${-fp[0]} ${-fp[1]})`);
      this.shadow.setAttribute('opacity', (sh * sh).toFixed(2));

      // ears: springy, lag behind the head
      const headVel = (headTilt - this.prevHead) / Math.max(dt, 1e-3); this.prevHead = headTilt;
      const perk = v('perk');
      const earT = { L: perk + v('earL') - (o.earVy || 0) * 5, R: -perk + v('earR') + (o.earVy || 0) * 5 };
      for (const s of ['L', 'R']) {
        const E = this.ears[s];
        const twitch = this.o.idle && Math.random() < dt * .12 ? (s === 'L' ? 1 : -1) * rnd(40, 90) : 0;
        E.v += twitch;
        const acc = 140 * (earT[s] - E.a) - 9 * E.v - headVel * 1.6;
        E.v += acc * dt; E.a += E.v * dt; E.a = clamp(E.a, -this.o.earMax, this.o.earMax);
      }
      this.earLG.setAttribute('transform', `rotate(${r1(this.ears.L.a)} ${this.piv.earL[0]} ${this.piv.earL[1]})`);
      this.earRG.setAttribute('transform', `rotate(${r1(this.ears.R.a)} ${this.piv.earR[0]} ${this.piv.earR[1]})`);

      // face follows the look a little (head turning)
      const LX = clamp(v('lookX'), -1.2, 1.2), LY = clamp(v('lookY'), -1.2, 1.2);
      this.faceG.setAttribute('transform', `translate(${r1(LX * 9)} ${r1(LY * 7)})`);
      this.drawEyes(cur, o, LX, LY);
      this.drawBrows(cur, o);
      this.drawMouth(cur, o, LX);
      this.drawFx(cur, dt);
    }

    drawEyes(cur, o, LX, LY) {
      const blink = this.blink;
      const altSum = Object.values(this.eyeAlt).reduce((a, b) => a + b, 0);
      this.eyes.forEach((Y, i) => {
        const E = Y.E, s = E.side, inSign = -s; // inner corner direction (towards the nose)
        const own = i === 0 ? cur.openL : cur.openR;
        const openBase = clamp((cur.open + (o.open || 0)) * own, 0, 1.15);
        const op = clamp(openBase * (1 - blink), 0, 1.15);
        const size = cur.eyeSize;
        Y.move.setAttribute('transform', `translate(${r1(LX * 5 * E.k)} ${r1(LY * 5)}) scale(${size.toFixed(3)})`);
        // lids as a clip shape
        const sq = clamp(cur.squint, 0, 1);
        const yTopRest = -RY - 8, yClosed = RY * .35 - sq * RY * .5;
        const yTop = lerp(yClosed, yTopRest, clamp(op, 0, 1)) - Math.max(0, op - 1) * 20;
        const slope = Math.tan(cur.lidTilt * Math.PI / 180) * inSign;
        const yBotOpen = RY + 8 - sq * RY * .75, yBot = lerp(yClosed, yBotOpen, smooth(0, .35, clamp(op, 0, 1))), bulge = sq * 26 * smooth(0, .35, clamp(op, 0, 1));
        const W = RX + 10;
        const piv = (cur.lidTilt >= 0 ? -inSign : inSign) * RX * .6;
        const top = (x) => yTop + slope * (x - piv);
        const tl = top(-W), tr = top(W);
        const dTop = (1 - clamp(op, 0, 1)) * 10;
        const ok = Math.max(top(-W), top(W)) < yBot - 1;
        Y.clip.setAttribute('d', ok ? `M${-W} ${r1(tl)} Q0 ${r1(top(0) + dTop)} ${W} ${r1(tr)} L${W} ${r1(yBot)} Q0 ${r1(yBot - bulge * 2)} ${-W} ${r1(yBot)}Z` : 'M0 0Z');
        // highlights drift against the look, and shrink when scared
        const hs = cur.hl;
        Y.hl.setAttribute('transform', `translate(${r1(-LX * 3)} ${r1(-LY * 2)}) translate(7 -24) scale(${hs.toFixed(2)}) translate(-7 24)`);
        Y.hl3.setAttribute('opacity', clamp((hs - 1) * 6, 0, .9).toFixed(2));
        // closed-lid line
        const bend = cur.bend + (i === 0 ? cur.bendL : cur.bendR) + (o.bendAdd || 0);
        const lineA = (1 - smooth(.04, .2, op)) * (1 - altSum);
        const ly = yClosed + 4;
        Y.lid.setAttribute('d', `M${-RX * .95} ${r1(ly - bend * .25)} Q0 ${r1(ly + bend)} ${RX * .95} ${r1(ly - bend * .25)}`);
        Y.lid.setAttribute('opacity', clamp(lineA, 0, 1).toFixed(2));
        Y.base.setAttribute('opacity', clamp(1 - altSum, 0, 1).toFixed(2));
        // alternative shapes
        for (const k in Y.alt) {
          const a = clamp(this.eyeAlt[k] || 0, 0, 1);
          Y.alt[k].setAttribute('opacity', a.toFixed(2));
          if (a > .001) {
            let tr = `scale(${(.6 + .4 * a).toFixed(3)})`;
            if (k === 'heart') tr = `scale(${((.6 + .4 * a) * (1 + Math.sin(this.t * 9) * .06)).toFixed(3)})`;
            if (k === 'spiral') tr = `rotate(${(this.t * 360 * s) % 360}) scale(${(.6 + .4 * a).toFixed(3)})`;
            if (k === 'star') tr = `rotate(${Math.sin(this.t * 4) * 8}) scale(${((.6 + .4 * a) * (1 + Math.sin(this.t * 11) * .05)).toFixed(3)})`;
            if (k === 'squeeze' || k === 'line' || k === 'x') tr = `scale(${(.6 + .4 * a).toFixed(3)} ${((.6 + .4 * a) * (1 - blink * .5)).toFixed(3)})`;
            Y.alt[k].setAttribute('transform', tr);
          }
        }
        // tear (sad) and streams (crying)
        const tA = clamp(cur.tear, 0, 1);
        if (i === 0) {
          const c = (this.t % 2.6) / 2.6, ty = RY * .7 + smooth(.25, 1, c) * 110, sc = smooth(0, .25, c);
          Y.tear.setAttribute('transform', `translate(${-RX * .55} ${r1(ty)}) scale(${(sc * .9 + .1).toFixed(2)})`);
          Y.tear.setAttribute('opacity', (tA * (1 - smooth(.85, 1, c))).toFixed(2));
        }
        const sA = clamp(cur.stream, 0, 1);
        Y.stream.setAttribute('opacity', (sA * .9).toFixed(2));
        if (sA > .01) {
          const wob = Math.sin(this.t * 7 + i) * 4, len = 120 + Math.sin(this.t * 3 + i) * 10;
          const x0 = s * -RX * .35;
          Y.stream.setAttribute('d', `M${x0} ${RY * .3} Q${x0 + s * -6 + wob} ${RY + len * .4} ${x0 + s * -2} ${RY + len}`);
          Y.stream.setAttribute('stroke-dasharray', '26 10'); Y.stream.setAttribute('stroke-dashoffset', r1(-this.t * 90));
        }
      });
    }

    drawBrows(cur, o) {
      this.brows.forEach((Br, i) => {
        const s = Br.B.side, n = 15;
        const tilt = cur.browTilt * Math.PI / 180, arch = cur.browArch, th = cur.browTh;
        const raise = cur.browY + (o.browY || 0) + (i === 0 ? cur.browLY : cur.browRY);
        const L = 33, top = [], bot = [];
        for (let j = 0; j <= n; j++) {
          const uu = -1 + 2 * j / n; // -1 inner … +1 outer
          const x0 = uu * L, y0 = -arch * (1 - uu * uu) * 7;
          const x = x0 * Math.cos(tilt) - y0 * Math.sin(tilt), y = x0 * Math.sin(tilt) + y0 * Math.cos(tilt);
          const t = th * Math.pow(Math.max(0, 1 - uu * uu), .62) * (1 + .3 * -uu) * .5;
          // normal of the curve
          const dx0 = L, dy0 = 2 * arch * uu * 7;
          const dx = dx0 * Math.cos(tilt) - dy0 * Math.sin(tilt), dy = dx0 * Math.sin(tilt) + dy0 * Math.cos(tilt);
          const ln = Math.hypot(dx, dy), nx = -dy / ln, ny = dx / ln;
          top.push([s * (x + nx * t), y + ny * t - raise]); bot.push([s * (x - nx * t), y - ny * t - raise]);
        }
        const pts = top.concat(bot.reverse());
        Br.path.setAttribute('d', 'M' + pts.map(p => r1(p[0]) + ' ' + r1(p[1])).join('L') + 'Z');
      });
    }

    drawMouth(cur, o, LX) {
      const altSum = clamp(Object.values(this.mAlt).reduce((a, b) => a + b, 0), 0, 1);
      const open = clamp(cur.mOpen + (o.mOpen || 0), 0, 1.1), round = clamp(cur.mRound + (o.mRound || 0), 0, 1);
      const smile = clamp(cur.smile + (o.smile || 0), -1.2, 1.2), skew = cur.skew;
      const w = 37 * cur.mWidth * (1 - round * open * .45) * (1 + Math.max(0, smile) * open * .12);
      const eL = -smile * 11 - skew * 8, eR = -smile * 11 + skew * 8, ym = (eL + eR) / 2;
      const d = smile * 15;
      const up = ym + d * (1 - open * .8) - round * open * 18 - open * 5;
      const lo = up + 6 + open * (40 + round * 6) + Math.max(0, smile) * open * 8;
      const a = .5 + round * .48;
      const cU = ym + (up - ym) / .75, cL = ym + (lo - ym) / .75;
      const P = `M${r1(-w)} ${r1(eL)}C${r1(-w * a)} ${r1(cU)} ${r1(w * a)} ${r1(cU)} ${r1(w)} ${r1(eR)}C${r1(w * a)} ${r1(cL)} ${r1(-w * a)} ${r1(cL)} ${r1(-w)} ${r1(eL)}Z`;
      this.mouthMove.setAttribute('transform', `translate(${r1(LX * 3)} 0)`);
      this.mFill.setAttribute('d', P); this.mClip.setAttribute('d', P);
      this.mBase.setAttribute('opacity', (1 - altSum).toFixed(2));
      const ton = clamp(cur.tongue, 0, 1) * smooth(.12, .4, open);
      const tongueY = ym + (lo - ym) * .98;
      this.mTongue.setAttribute('cx', r1(w * .12)); this.mTongue.setAttribute('cy', r1(tongueY));
      this.mTongue.setAttribute('rx', r1(w * .62)); this.mTongue.setAttribute('ry', r1((6 + open * 16) * ton + .01));
      const tt = 10 * clamp(cur.teeth, 0, 1) * smooth(.05, .25, open);
      this.mTeeth.setAttribute('d', `M${r1(-w - 5)} ${r1(eL - 40)}L${r1(w + 5)} ${r1(eR - 40)}L${r1(w + 5)} ${r1(eR + tt)}C${r1(w * a)} ${r1(cU + tt)} ${r1(-w * a)} ${r1(cU + tt)} ${r1(-w - 5)} ${r1(eL + tt)}Z`);
      // tongue out
      const to = clamp(cur.tongueOut, 0, 1);
      if (to > .01) {
        const bx = w * .28, by = ym + (lo - ym) * .75 - 1, h = 22 * to, ww = 13;
        this.mTongueOutP.setAttribute('d', `M${r1(bx - ww)} ${r1(by)}L${r1(bx - ww)} ${r1(by + h)}A${ww} ${ww} 0 0 0 ${r1(bx + ww)} ${r1(by + h)}L${r1(bx + ww)} ${r1(by)}Z`);
        this.mTongueLine.setAttribute('d', `M${r1(bx)} ${r1(by + 3)}L${r1(bx)} ${r1(by + h * .8)}`);
      }
      this.mTongueOut.setAttribute('opacity', to.toFixed(2));
      // alt mouths
      for (const k in this.mAlts) {
        const v = clamp(this.mAlt[k] || 0, 0, 1);
        this.mAlts[k].setAttribute('opacity', v.toFixed(2));
        if (k === 'wave' && v > .01) {
          let dd = ''; const ww = 32, ph = this.t * 6;
          for (let j = 0; j <= 24; j++) { const x = -ww + 2 * ww * j / 24; dd += (j ? 'L' : 'M') + r1(x) + ' ' + r1(Math.sin(x / ww * Math.PI * 2 + ph) * 4.5 - smile * 3); }
          this.mAlts[k].setAttribute('d', dd);
        }
        if (k === 'kiss' && v > .01) this.mAlts[k].setAttribute('transform', `scale(${(1 + Math.sin(this.t * 5) * .05).toFixed(3)})`);
      }
    }

    drawFx(cur, dt) {
      const t = this.t, H = this.hfx;
      const pop = (g, a, tr) => { g.setAttribute('opacity', clamp(a, 0, 1).toFixed(2)); if (a > .01) g.setAttribute('transform', tr); };
      const ps = a => (.4 + .6 * a + Math.sin(Math.min(a, 1) * Math.PI) * .25);
      this.blushG.setAttribute('opacity', (clamp(cur.blush, 0, 1) * .62).toFixed(2));
      this.blushLinesG.setAttribute('opacity', clamp(cur.blushLines, 0, 1).toFixed(2));
      // sweat slides slowly down
      { const c = (t % 3.2) / 3.2, y = 318 + smooth(0, 1, c) * 40; pop(H.sweat, cur.sweat * (1 - smooth(.85, 1, c)), `translate(626 ${r1(y)}) scale(.9)`); }
      pop(H.anger, cur.anger, `translate(262 318) scale(${(ps(cur.anger) * (1 + Math.abs(Math.sin(t * 6)) * .14)).toFixed(3)})`);
      H.gloom.setAttribute('opacity', (clamp(cur.gloom, 0, 1) * .9).toFixed(2));
      pop(H.question, cur.question, `translate(655 ${r1(62 + Math.sin(t * 3) * 6)}) rotate(${r1(Math.sin(t * 2) * 10)}) scale(${ps(cur.question).toFixed(3)})`);
      pop(H.exclaim, cur.exclaim, `translate(650 58) rotate(10) scale(${(ps(cur.exclaim) * (1 + Math.max(0, Math.sin(t * 10)) * .05)).toFixed(3)})`);
      H.dots.setAttribute('opacity', clamp(cur.dots, 0, 1).toFixed(2));
      if (cur.dots > .01) H.dotEls.forEach((d, i) => { const k = Math.max(0, Math.sin(t * 4 - i * .7)); d.setAttribute('cy', r1(-k * 12)); d.setAttribute('opacity', (.45 + k * .55).toFixed(2)); });
      pop(H.bulb, cur.bulb, `translate(455 70) scale(${ps(cur.bulb).toFixed(3)})`);
      if (cur.bulb > .01) { H.rays.setAttribute('opacity', (.6 + Math.sin(t * 8) * .4).toFixed(2)); }

      // emitters
      const rate = { hearts: .55, sparkles: .35, twinkle: 1.4, zzz: 1.1, steam: .3, puff: 2.5 };
      for (const k of (this.fx || [])) {
        if (k === 'stars') continue;
        this.emit[k] = (this.emit[k] || 0) - dt;
        if (this.emit[k] <= 0) { this.spawn(k); this.emit[k] = rate[k] * rnd(.7, 1.3); }
      }
      const wantStars = this.fx && this.fx.has('stars');
      const stars = this.parts.filter(p => p.kind === 'stars');
      if (wantStars && stars.length < 4) for (let i = stars.length; i < 4; i++) { const s = this.spawn('stars'); s.ph = i / 4 * Math.PI * 2; }
      // update particles
      this.parts = this.parts.filter(P => {
        const age = t - P.t0;
        if (P.kind === 'stars') {
          if (!wantStars) { P.fade = (P.fade ?? 1) - dt * 4; if (P.fade <= 0) { P.g.remove(); return false; } }
          const a = P.ph + t * 3.2, [cx, cy] = this.headPoint(430, 215);
          const x = cx + Math.cos(a) * 210, y = cy + Math.sin(a) * 40, front = Math.sin(a) > 0;
          P.g.setAttribute('transform', `translate(${r1(x)} ${r1(y)}) rotate(${r1(t * 200 % 360)}) scale(${(front ? 1 : .75).toFixed(2)})`);
          P.g.setAttribute('opacity', ((front ? 1 : .55) * (P.fade ?? 1)).toFixed(2));
          return true;
        }
        if (age > P.life) { P.g.remove(); return false; }
        const q = age / P.life;
        const drag = P.drag ? Math.exp(-P.drag * age) : 1;
        P.x += P.vx * dt * drag; P.y += P.vy * dt * drag;
        let sc = P.s * (P.grow ? 1 + P.grow * q : 1);
        if (P.pop) sc *= Math.sin(q * Math.PI);
        const wob = P.wob != null ? Math.sin(age * 4 + P.wob) * 10 : 0;
        const rot = (P.rot || 0) + (P.spin || 0) * age;
        P.g.setAttribute('transform', `translate(${r1(P.x + wob)} ${r1(P.y)}) rotate(${r1(rot)}) scale(${sc.toFixed(3)})`);
        P.g.setAttribute('opacity', (P.pop ? 1 : Math.min(1, q * 6) * (1 - smooth(.6, 1, q))).toFixed(2));
        return true;
      });
    }
  }

  function star(cx, cy, R, r, n) {
    let d = '';
    for (let i = 0; i < n * 2; i++) { const a = -Math.PI / 2 + i * Math.PI / n, rr = i % 2 ? r : R; d += (i ? 'L' : 'M') + r1(cx + Math.cos(a) * rr) + ' ' + r1(cy + Math.sin(a) * rr); }
    return d + 'Z';
  }
  function spiral() {
    let d = '';
    for (let i = 0; i <= 90; i++) { const a = i / 90 * Math.PI * 6, r = 3 + i / 90 * 33; d += (i ? 'L' : 'M') + r1(Math.cos(a) * r) + ' ' + r1(Math.sin(a) * r * 1.15); }
    return d;
  }

  RodoBunny.EXPRESSIONS = EXPRESSIONS;
  RodoBunny.ACTIONS = ACTIONS;
  RodoBunny.PARAMS = DEF;
  root.RodoBunny = RodoBunny;
})(window);
