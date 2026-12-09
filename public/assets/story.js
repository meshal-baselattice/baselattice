/* "BaseLattice in one minute": a short animated story told in 7 scenes, simple enough for a school
   student. Plays when it scrolls into view (unless the visitor prefers reduced motion), and can be
   paused, skipped or replayed. Captions carry the whole story, so it works without the pictures. */
(() => {
  const root = document.getElementById('story-player');
  if (!root) return;
  const G = '#30D158', R = '#FF453A', W = '#f5f5f5', M = '#8a8a8a';
  const line = `stroke="${W}" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"`;

  const SCENES = [
    {
      tag: 'Meet Sara',
      text: 'Meet Sara. She runs a small bakery and makes cakes for offices nearby.',
      art: `<g class="s-in d1">
          <path d="M100 70h120v80H100z" ${line}/>
          <path d="M92 70l12-26h112l12 26z" ${line}/>
          <path d="M104 44v26M124 44v26M144 44v26M164 44v26M184 44v26M204 44v26" stroke="${M}" stroke-width="1.5"/>
          <path d="M146 150v-42h28v42" ${line}/>
          <rect x="112" y="88" width="26" height="22" rx="2" ${line}/><rect x="182" y="88" width="26" height="22" rx="2" ${line}/>
        </g>
        <g class="s-in d2"><path d="M120 104c0-6 4-9 5-9s5 3 5 9z" fill="${G}"/><path d="M190 104h12v-6h-12z" fill="${W}"/><path d="M196 98v-4" stroke="${R}" stroke-width="2"/></g>
        <text class="s-in d3" x="160" y="36" text-anchor="middle" fill="${W}" font-size="12" font-weight="600">Sara's Bakery</text>`,
    },
    {
      tag: 'Her strategy',
      text: 'To win more orders, Sara lets offices pay 30 days after delivery. That is her strategy: a risk she takes on purpose, because customers love it.',
      art: `<g class="s-in d1"><rect x="70" y="40" width="96" height="112" rx="6" ${line}/>
          <path d="M86 64h64M86 80h64M86 96h40" stroke="${M}" stroke-width="2" stroke-linecap="round"/>
          <rect x="86" y="114" width="64" height="22" rx="11" fill="${W}"/><text x="118" y="129" text-anchor="middle" font-size="10" font-weight="700" fill="#0a0a0a">Pay in 30 days</text></g>
        <g class="s-in d2"><circle cx="226" cy="92" r="34" ${line}/><path d="M210 92l11 11 20-22" stroke="${G}" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round"/></g>
        <text class="s-in d3" x="226" y="146" text-anchor="middle" fill="${G}" font-size="11" font-weight="600">More orders</text>`,
    },
    {
      tag: 'Then this happens',
      text: 'It works. Orders grow. But some offices pay late, and some change their order the night before.',
      art: `<g class="s-in d1"><path d="M60 150h120" ${line}/>
          <rect x="70" y="120" width="18" height="30" fill="${G}" class="grow"/><rect x="100" y="100" width="18" height="50" fill="${G}" class="grow"/>
          <rect x="130" y="76" width="18" height="74" fill="${G}" class="grow"/><rect x="160" y="52" width="18" height="98" fill="${G}" class="grow"/></g>
        <g class="s-in d2"><rect x="200" y="40" width="74" height="50" rx="6" ${line}/><path d="M200 56h74" ${line}/>
          <text x="237" y="78" text-anchor="middle" font-size="11" font-weight="700" fill="${R}">Day 45</text><circle cx="270" cy="40" r="8" fill="${R}"/><text x="270" y="44" text-anchor="middle" font-size="11" font-weight="700" fill="#fff">!</text></g>
        <g class="s-in d3"><rect x="200" y="102" width="74" height="44" rx="10" fill="#1d1d1d" stroke="${M}"/>
          <text x="237" y="120" text-anchor="middle" font-size="9" fill="${W}">“Can we change</text><text x="237" y="133" text-anchor="middle" font-size="9" fill="${W}">it to chocolate?”</text>
          <text x="237" y="158" text-anchor="middle" font-size="9" fill="${R}">9:40 pm</text></g>`,
    },
    {
      tag: 'Without a plan',
      text: 'Without a plan, everyone guesses. Changes get done for free. Nobody chases late payments. Profit quietly leaks away.',
      art: `<g class="s-in d1"><path d="M126 52h68M122 52c-8 14-12 30-12 48 0 30 22 48 50 48s50-18 50-48c0-18-4-34-12-48" ${line}/>
          <path d="M116 108c10 4 26 6 44 6s34-2 44-6v12c-6 16-24 26-44 26s-38-10-44-26z" fill="${G}" opacity=".85"/>
          <text x="160" y="92" text-anchor="middle" font-size="11" fill="${M}">profit</text></g>
        <g class="drips"><circle cx="146" cy="156" r="3" fill="${R}"/><circle cx="160" cy="156" r="3" fill="${R}"/><circle cx="174" cy="156" r="3" fill="${R}"/></g>
        <g class="s-in d2"><text x="62" y="72" font-size="18" fill="${M}">?</text><text x="250" y="66" font-size="22" fill="${M}">?</text><text x="262" y="122" font-size="16" fill="${M}">?</text><text x="52" y="126" font-size="20" fill="${M}">?</text></g>`,
    },
    {
      tag: 'What a plan is',
      text: 'A plan, which business people call a framework, is like a football team’s game plan. It says what to watch, when to act, who does it, and what to say.',
      art: `<g class="s-in d1"><rect x="56" y="34" width="208" height="120" rx="8" ${line}/><path d="M160 34v120" stroke="${M}" stroke-width="1.5"/><circle cx="160" cy="94" r="16" stroke="${M}" stroke-width="1.5" fill="none"/></g>
        <g class="s-in d2"><text x="92" y="76" font-size="18" font-weight="700" fill="${W}">O</text><text x="98" y="124" font-size="18" font-weight="700" fill="${W}">O</text>
          <text x="206" y="80" font-size="18" font-weight="700" fill="${R}">X</text><text x="220" y="124" font-size="18" font-weight="700" fill="${R}">X</text></g>
        <path class="s-draw d3" d="M110 72c30-20 60-22 88-6" stroke="${G}" stroke-width="2.5" fill="none" stroke-dasharray="5 5"/><path class="s-in d3" d="M196 60l6 7-9 2" stroke="${G}" stroke-width="2.5" fill="none" stroke-linecap="round"/>`,
    },
    {
      tag: 'Sara’s plan',
      text: 'Sara’s plan: when a payment is 5 days late, the front desk sends a friendly reminder. Every change gets a price before baking starts.',
      art: `<g class="s-in d1"><rect x="30" y="52" width="80" height="92" rx="8" fill="#141414" stroke="#333"/><circle cx="46" cy="70" r="5" fill="${R}"/>
          <text x="56" y="74" font-size="9" font-weight="700" fill="${M}">WATCH</text><text x="40" y="98" font-size="10" fill="${W}">Payment</text><text x="40" y="112" font-size="10" fill="${W}">5 days late</text></g>
        <g class="s-in d2"><rect x="120" y="52" width="80" height="92" rx="8" fill="#141414" stroke="#333"/><circle cx="136" cy="70" r="5" fill="${W}"/>
          <text x="146" y="74" font-size="9" font-weight="700" fill="${M}">ACT</text><text x="130" y="98" font-size="10" fill="${W}">Front desk</text><text x="130" y="112" font-size="10" fill="${W}">sends a kind</text><text x="130" y="126" font-size="10" fill="${W}">reminder</text></g>
        <g class="s-in d3"><rect x="210" y="52" width="80" height="92" rx="8" fill="#0c1a10" stroke="#1f3d27"/><circle cx="226" cy="70" r="5" fill="${G}"/>
          <text x="236" y="74" font-size="9" font-weight="700" fill="${G}">CHECK</text><text x="220" y="98" font-size="10" fill="${W}">Money</text><text x="220" y="112" font-size="10" fill="${W}">comes in</text></g>`,
    },
    {
      tag: 'The result',
      text: 'Same strategy, no surprises. BaseLattice helps you build your own plan in about 20 minutes, then run it every day with your team.',
      art: `<g class="s-in d1"><path d="M126 52h68M122 52c-8 14-12 30-12 48 0 30 22 48 50 48s50-18 50-48c0-18-4-34-12-48" ${line}/>
          <path class="fill-up" d="M112 76h96c2 8 2 16 2 24 0 30-22 48-50 48s-50-18-50-48c0-8 0-16 2-24z" fill="${G}" opacity=".9"/></g>
        <g class="s-in d2"><circle cx="64" cy="84" r="12" ${line}/><path d="M46 124c2-14 10-22 18-22s16 8 18 22" ${line}/>
          <circle cx="256" cy="84" r="12" ${line}/><path d="M238 124c2-14 10-22 18-22s16 8 18 22" ${line}/></g>
        <g class="s-in d3"><circle cx="78" cy="70" r="8" fill="${G}"/><path d="M74 70l3 3 5-6" stroke="#04210c" stroke-width="2" fill="none"/>
          <circle cx="270" cy="70" r="8" fill="${G}"/><path d="M266 70l3 3 5-6" stroke="#04210c" stroke-width="2" fill="none"/></g>`,
    },
  ];
  const STEP_MS = 7500;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

  root.innerHTML = `
    <div class="story-bars" aria-hidden="true">${SCENES.map(() => '<span><i></i></span>').join('')}</div>
    <div class="story-stage"><svg viewBox="0 0 320 180" role="img" aria-labelledby="story-cap" id="story-art"></svg></div>
    <div class="story-cap"><p class="story-tag" id="story-tag"></p><p id="story-cap" aria-live="polite"></p></div>
    <div class="story-ctrl">
      <button type="button" class="story-btn" id="story-prev" aria-label="Previous scene"><svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true"><path d="M11 4 6 9l5 5" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
      <button type="button" class="story-btn play" id="story-play" aria-label="Play the story"></button>
      <button type="button" class="story-btn" id="story-next" aria-label="Next scene"><svg width="18" height="18" viewBox="0 0 18 18" fill="none" aria-hidden="true"><path d="m7 4 5 5-5 5" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
      <span class="story-count" id="story-count"></span>
    </div>`;

  const $ = id => document.getElementById(id);
  const bars = [...root.querySelectorAll('.story-bars i')];
  let i = 0, playing = false, started = 0, elapsed = 0, raf = 0, seen = false;
  const PLAY = '<svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="M6 4l10 6-10 6z" fill="currentColor"/></svg>';
  const PAUSE = '<svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="M5 4h3.5v12H5zM11.5 4H15v12h-3.5z" fill="currentColor"/></svg>';
  const REPLAY = '<svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M4 10a6 6 0 1 0 2-4.5M4 3v3.5h3.5" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  function show(n) {
    i = Math.max(0, Math.min(SCENES.length - 1, n));
    const s = SCENES[i];
    const art = $('story-art');
    art.innerHTML = s.art;
    art.classList.remove('go'); void art.getBoundingClientRect(); art.classList.add('go');
    $('story-tag').textContent = s.tag;
    $('story-cap').textContent = s.text;
    $('story-count').textContent = `${i + 1} / ${SCENES.length}`;
    $('story-prev').disabled = i === 0;
    bars.forEach((b, k) => { b.style.width = k < i ? '100%' : '0%'; });
    elapsed = 0; started = performance.now();
    root.classList.toggle('last', i === SCENES.length - 1);
  }
  function tick(now) {
    if (!playing) return;
    const t = elapsed + (now - started);
    bars[i].style.width = `${Math.min(100, (t / STEP_MS) * 100)}%`;
    if (t >= STEP_MS) {
      if (i === SCENES.length - 1) { setPlaying(false, true); return; }
      show(i + 1);
    }
    raf = requestAnimationFrame(tick);
  }
  function setPlaying(on, ended = false) {
    playing = on;
    cancelAnimationFrame(raf);
    const b = $('story-play');
    if (on) { started = performance.now(); raf = requestAnimationFrame(tick); }
    else if (!ended) elapsed += performance.now() - started;
    b.innerHTML = on ? PAUSE : ended ? REPLAY : PLAY;
    b.setAttribute('aria-label', on ? 'Pause the story' : ended ? 'Replay the story' : 'Play the story');
    b.dataset.ended = ended ? '1' : '';
    root.classList.toggle('playing', on);
  }
  $('story-play').addEventListener('click', e => {
    if (e.currentTarget.dataset.ended) { show(0); setPlaying(true); return; }
    setPlaying(!playing);
  });
  $('story-next').addEventListener('click', () => { const was = playing; if (i < SCENES.length - 1) { show(i + 1); if (was) setPlaying(true); } else setPlaying(false, true); });
  $('story-prev').addEventListener('click', () => { const was = playing; show(i - 1); if (was) setPlaying(true); });
  root.querySelector('.story-stage').addEventListener('click', () => $('story-play').click());
  document.addEventListener('visibilitychange', () => { if (document.hidden && playing) setPlaying(false); });

  show(0);
  setPlaying(false);
  // Start once the story is on screen, the first time only.
  if (!calm && 'IntersectionObserver' in window) {
    new IntersectionObserver((entries, obs) => {
      if (entries[0].isIntersecting && !seen) { seen = true; setPlaying(true); obs.disconnect(); }
    }, { threshold: 0.6 }).observe(root);
  }
  window.blTrack?.('story_view');
})();
