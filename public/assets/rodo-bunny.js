/* Rodo on the homepage: his picture, and a blink every few seconds (now and then twice).
   Nothing else moves. Usage: const r = new RodoBunny(el, { base: 'assets/rodo/' });
   say(text) still hands the text to opts.onSay (the page shows it in a bubble); express, act, set
   and the other old calls are kept so pages keep working, and do nothing. */
(function (root) {
  'use strict';
  const NS = 'http://www.w3.org/2000/svg';
  // The picture (rodo-heart.webp) is drawn in a 1054 × 1210 frame; his eyes in that frame,
  // with the colour of the fur just above and below each eye for the lids.
  const W = 1054, H = 1210;
  const EYES = [
    { x: 452, y: 432, rx: 17, ry: 32, top: '#9d274b', bottom: '#922143' },
    { x: 556, y: 432, rx: 17, ry: 32, top: '#912045', bottom: '#801637' },
  ];
  let UID = 0;

  class RodoBunny {
    constructor(host, opts = {}) {
      this.o = Object.assign({ base: 'assets/rodo/', blink: true }, opts);
      this.host = host;
      this.uid = 'rb' + (++UID);
      this.paused = false;
      this.reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
      this.build();
      this.schedule();
    }

    build() {
      const u = this.uid, svg = document.createElementNS(NS, 'svg');
      svg.setAttribute('viewBox', `-40 -40 ${W + 80} ${H + 80}`);
      svg.setAttribute('class', 'rodo-bunny'); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', 'BaseLattice');
      svg.style.cssText = 'width:100%;height:100%;display:block;overflow:visible;user-select:none';
      const FUR = 78; // lids wear the fur from just above each eye
      const lids = EYES.map((e, i) => {
        const rx = e.rx * 1.7, ry = e.ry * 1.45, h = ry * 2;
        return `<radialGradient id="${u}s${i}"><stop offset="0" stop-color="#fff"/><stop offset=".62" stop-color="#fff"/><stop offset="1" stop-color="#000"/></radialGradient>
          <mask id="${u}e${i}" maskContentUnits="userSpaceOnUse"><ellipse cx="${e.x}" cy="${e.y}" rx="${rx}" ry="${ry}" fill="url(#${u}s${i})"/></mask>
          <linearGradient id="${u}l${i}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${e.top}"/><stop offset="1" stop-color="${e.bottom}"/></linearGradient>
          <pattern id="${u}f${i}" patternUnits="userSpaceOnUse" x="0" y="${FUR}" width="${W}" height="${H}"><image href="${this.o.base}rodo-heart.webp" width="${W}" height="${H}"/></pattern>
          <g mask="url(#${u}e${i})"><g data-lid style="transform: translateY(${-h}px)">
            <rect x="${e.x - rx}" y="${e.y - ry}" width="${rx * 2}" height="${h}" fill="url(#${u}f${i})"/>
            <rect x="${e.x - rx}" y="${e.y - ry}" width="${rx * 2}" height="${h}" fill="url(#${u}l${i})" opacity=".35"/>
            <path d="M${e.x - e.rx * 1.05} ${e.y + e.ry * .15} Q${e.x} ${e.y + e.ry * .75} ${e.x + e.rx * 1.05} ${e.y + e.ry * .15}" fill="none" stroke="#141414" stroke-width="${e.rx * .32}" stroke-linecap="round"/>
          </g></g>`;
      }).join('');
      svg.innerHTML = `<defs><radialGradient id="${u}sh"><stop offset="0" stop-color="#000" stop-opacity=".2"/><stop offset="1" stop-color="#000" stop-opacity="0"/></radialGradient></defs>
        <ellipse cx="${W / 2}" cy="${H - 22}" rx="${W * .36}" ry="22" fill="url(#${u}sh)"/>
        <image href="${this.o.base}rodo-heart.webp" x="0" y="0" width="${W}" height="${H}"/>${lids}`;
      this.svg = svg;
      this.lids = [...svg.querySelectorAll('[data-lid]')];
      this.lidH = EYES.map(e => e.ry * 2.9);
      this.host.appendChild(svg);
    }

    schedule() {
      clearTimeout(this.timer);
      this.timer = setTimeout(() => {
        if (this.o.blink && !this.reduce && !this.paused) {
          this.doBlink();
          if (Math.random() < .18) setTimeout(() => this.doBlink(), 330);   // now and then a double blink
        }
        this.schedule();
      }, 2400 + Math.random() * 3200);
    }
    doBlink() {
      this.lids.forEach((lid, i) => {
        const up = `translateY(${-this.lidH[i]}px)`;
        lid.animate([{ transform: up }, { transform: 'translateY(0px)', offset: .35 }, { transform: 'translateY(0px)', offset: .5 }, { transform: up }],
          { duration: 230, easing: 'ease-in-out' });
      });
    }
    pause() { this.paused = true; return this; }
    resume() { this.paused = false; return this; }
    say(text, ms = 2400) { if (this.o.onSay) this.o.onSay(text, ms); return this; }
    express() { return this; }
    act() { return this; }
    set() { return this; }
    clear() { return this; }
  }
  RodoBunny.EXPRESSIONS = {};
  RodoBunny.ACTIONS = [];
  root.RodoBunny = RodoBunny;
})(window);
