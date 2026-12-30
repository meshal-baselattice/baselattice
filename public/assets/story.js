/* A practical, illustrative business example told in 7 scenes.
   Plays when it scrolls into view (unless the visitor prefers reduced motion), and can be
   paused, skipped or replayed. Captions carry the whole story, so it works without the pictures. */
(() => {
  const root = document.getElementById('story-player');
  if (!root) return;
  // Black lines on the white card (they were white, from when the card was black). R is red: money that is late or lost.
  const G = '#111', R = '#b3261e', W = '#111', M = '#8a8a8a';
  const line = `stroke="${W}" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round"`;

  const SCENES = [
    {
      tag: 'Business story',
      text: 'Sara wants to grow her bakery through repeat office orders. Convenient ordering and reliable delivery are central to her customer promise.',
      art: `<g class="s-in d1">
          <path d="M100 70h120v80H100z" ${line}/>
          <path d="M92 70l12-26h112l12 26z" ${line}/>
          <path d="M104 44v26M124 44v26M144 44v26M164 44v26M184 44v26M204 44v26" stroke="${M}" stroke-width="1.5"/>
          <path d="M146 150v-42h28v42" ${line}/>
          <rect x="112" y="88" width="26" height="22" rx="2" ${line}/><rect x="182" y="88" width="26" height="22" rx="2" ${line}/>
        </g>
        <g class="s-in d2"><path d="M120 104c0-6 4-9 5-9s5 3 5 9z" fill="${G}"/><path d="M190 104h12v-6h-12z" fill="${W}"/><path d="M196 98v-4" stroke="${W}" stroke-width="2"/></g>
        <text class="s-in d3" x="160" y="36" text-anchor="middle" fill="${W}" font-size="12" font-weight="600">Sara's Bakery</text>`,
    },
    {
      tag: 'Strategic choice',
      text: 'She offers payment 30 days after delivery to win office accounts. That choice supports her growth strategy, while the business funds production before collecting payment.',
      art: `<g class="s-in d1"><rect x="70" y="40" width="96" height="112" rx="6" ${line}/>
          <path d="M86 64h64M86 80h64M86 96h40" stroke="${M}" stroke-width="2" stroke-linecap="round"/>
          <rect x="75" y="114" width="86" height="22" rx="11" fill="${W}"/><text x="118" y="129" text-anchor="middle" font-size="10" font-weight="700" fill="#fff">Pay in 30 days</text></g>
        <g class="s-in d2"><circle cx="226" cy="92" r="34" ${line}/><path d="M210 92l11 11 20-22" stroke="${G}" stroke-width="4" fill="none" stroke-linecap="round" stroke-linejoin="round"/></g>
        <text class="s-in d3" x="226" y="146" text-anchor="middle" fill="${G}" font-size="11" font-weight="600">More orders</text>`,
    },
    {
      tag: 'Commercial risks',
      text: 'Some invoices are paid after the agreed date. Last-minute changes also create additional production costs.',
      art: `<g class="s-in d1"><path d="M60 150h120" ${line}/>
          <rect x="70" y="120" width="18" height="30" fill="${G}" class="grow"/><rect x="100" y="100" width="18" height="50" fill="${G}" class="grow"/>
          <rect x="130" y="76" width="18" height="74" fill="${G}" class="grow"/><rect x="160" y="52" width="18" height="98" fill="${G}" class="grow"/></g>
        <g class="s-in d2"><rect x="200" y="40" width="74" height="50" rx="6" ${line}/><path d="M200 56h74" ${line}/>
          <text x="237" y="78" text-anchor="middle" font-size="11" font-weight="700" fill="${R}">Day 45</text><circle cx="270" cy="40" r="8" fill="${R}"/><text x="270" y="44" text-anchor="middle" font-size="11" font-weight="700" fill="#fff">!</text></g>
        <g class="s-in d3"><rect x="200" y="102" width="74" height="44" rx="10" fill="#f4f4f4" stroke="${M}"/>
          <text x="237" y="120" text-anchor="middle" font-size="9" fill="${W}">“Can we change</text><text x="237" y="133" text-anchor="middle" font-size="9" fill="${W}">the quantity?”</text>
          <text x="237" y="158" text-anchor="middle" font-size="9" fill="${R}">9:40 pm</text></g>`,
    },
    {
      tag: 'Responsibilities to agree',
      text: 'Without agreed approval and follow-up responsibilities, the cost of changes and overdue invoices can be harder to control.',
      art: `<g class="s-in d1"><path d="M126 52h68M122 52c-8 14-12 30-12 48 0 30 22 48 50 48s50-18 50-48c0-18-4-34-12-48" ${line}/>
          <path d="M116 108c10 4 26 6 44 6s34-2 44-6v12c-6 16-24 26-44 26s-38-10-44-26z" fill="${G}" opacity=".85"/>
          <text x="160" y="92" text-anchor="middle" font-size="11" fill="${M}">profit</text></g>
        <g class="drips"><circle cx="146" cy="156" r="3" fill="${R}"/><circle cx="160" cy="156" r="3" fill="${R}"/><circle cx="174" cy="156" r="3" fill="${R}"/></g>
        <g class="s-in d2"><text x="62" y="72" font-size="18" fill="${M}">?</text><text x="250" y="66" font-size="22" fill="${M}">?</text><text x="262" y="122" font-size="16" fill="${M}">?</text><text x="52" y="126" font-size="20" fill="${M}">?</text></g>`,
    },
    {
      tag: 'Business action plan',
      text: 'Her action plan sets out the trigger to act, the person responsible, the agreed response and the measure to review.',
      art: `<g class="s-in d1"><rect x="44" y="24" width="232" height="136" rx="8" ${line}/><path d="M44 54h232" stroke="${M}" stroke-width="1.5"/>
          <text x="60" y="44" fill="${W}" font-size="12" font-weight="600">Business action plan</text></g>
        <g class="s-in d2" fill="${W}" font-size="10"><text x="60" y="78">Trigger</text><text x="60" y="100">Responsibility</text><text x="60" y="122">Action</text><text x="60" y="144">Measure</text></g>
        <g class="s-in d3" stroke="${M}" stroke-width="3" stroke-linecap="round"><path d="M154 74h100M154 96h78M154 118h96M154 140h85"/></g>`,
    },
    {
      tag: 'Example workflow',
      text: 'In this example, an invoice five days overdue triggers an accounts reminder. Additional work is priced and approved before production begins.',
      art: `<g class="s-in d1"><rect x="30" y="52" width="80" height="92" rx="8" fill="#fff" stroke="#c6c6c6"/><circle cx="46" cy="70" r="5" fill="${R}"/>
          <text x="56" y="74" font-size="9" font-weight="700" fill="${M}">WATCH</text><text x="40" y="98" font-size="10" fill="${W}">Payment</text><text x="40" y="112" font-size="10" fill="${W}">5 days late</text></g>
        <g class="s-in d2"><rect x="120" y="52" width="80" height="92" rx="8" fill="#fff" stroke="#c6c6c6"/><circle cx="136" cy="70" r="5" fill="${W}"/>
          <text x="146" y="74" font-size="9" font-weight="700" fill="${M}">ACT</text><text x="130" y="98" font-size="10" fill="${W}">Accounts</text><text x="130" y="112" font-size="10" fill="${W}">sends a</text><text x="130" y="126" font-size="10" fill="${W}">reminder</text></g>
        <g class="s-in d3"><rect x="210" y="52" width="80" height="92" rx="8" fill="#fff" stroke="#c6c6c6"/><circle cx="226" cy="70" r="5" fill="${G}"/>
          <text x="236" y="74" font-size="9" font-weight="700" fill="${G}">REVIEW</text><text x="220" y="98" font-size="10" fill="${W}">Days</text><text x="220" y="112" font-size="10" fill="${W}">overdue</text></g>`,
    },
    {
      tag: 'Review progress',
      text: 'Sara keeps the 30-day terms and reviews payment delays and change approvals. BaseLattice helps draft the plan; the owner checks it and decides what to put into practice.',
      art: `<g class="s-in d1"><rect x="42" y="28" width="236" height="124" rx="8" ${line}/><text x="58" y="51" fill="${W}" font-size="12" font-weight="600">Owner review</text><path d="M42 62h236" stroke="${M}"/></g>
        <g class="s-in d2" fill="${W}" font-size="11"><text x="60" y="88">Payment delays</text><text x="60" y="113">Changes approved</text><text x="60" y="138">Next action and owner</text></g>
        <g class="s-in d3" stroke="${M}" stroke-width="2" stroke-linecap="round"><path d="M208 84h48M208 109h48M208 134h48"/></g>`,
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
