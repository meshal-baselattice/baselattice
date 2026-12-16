// Homepage: the live Rodo (rodo-bunny.js). Rodo keeps still when reduce motion is on.
(() => {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const RIG = { base: 'assets/rodo/', prefix: 'rodo-hd-', piv: { earL: [360, 245], earR: [486, 214], neck: [438, 650], arm: [601, 681] }, earMax: 9, follow: !reduce, idle: !reduce };

  // Rodo draws only while he is on screen.
  const makeRodo = (host, extra) => {
    if (!host || !window.RodoBunny) return null;
    const rodo = new RodoBunny(host, Object.assign({}, RIG, extra));
    if ('IntersectionObserver' in window) new IntersectionObserver(([e]) => e.isIntersecting ? rodo.resume() : rodo.pause()).observe(host);
    return rodo;
  };

  const heroHost = document.getElementById('hero-rig');
  const hero = makeRodo(heroHost);

  // Hero: Rodo keeps thinking about everyday business questions, shown in his thought bubble.
  // He looks towards the bubble (up-right on wide screens, left on phones) and smiles when the visitor
  // reaches for a button.
  const thought = document.getElementById('hero-thought');
  const THOUGHTS = [
    'Which invoices are still unpaid?',
    'Who is doing what this week?',
    'What’s the next step for the launch?',
    'Is there a risk we haven’t planned for?',
    'Which customer needs a reply today?',
    'Are we on track for this month’s goal?',
  ];
  const wide = matchMedia('(min-width: 960px)');
  let tIdx = 0, thinking = false, hovering = false;
  const lookAtBubble = jitter => {
    if (!hero) return;
    if (wide.matches) { hero.set('lookX', .6 + jitter); hero.set('lookY', -.7); }
    else { hero.set('lookX', -.75 + jitter); hero.set('lookY', -.45); }
  };
  const think = () => { thinking = true; if (hero && !hovering) { hero.express('thinking'); lookAtBubble(0); } };
  const nextThought = () => {
    if (!thinking || !thought) return;
    thought.classList.add('out');
    setTimeout(() => {
      tIdx = (tIdx + 1) % THOUGHTS.length;
      thought.textContent = THOUGHTS[tIdx];
      thought.classList.remove('out');
      if (hero && !hovering) { lookAtBubble((tIdx % 2 ? -1 : 1) * .15); hero.doBlink(); }
    }, 350);
  };
  setInterval(nextThought, 4200);
  wide.addEventListener('change', () => { if (thinking && !hovering) lookAtBubble(0); });
  if (hero) document.querySelectorAll('.bz-actions a').forEach(a => {
    a.addEventListener('pointerenter', () => { hovering = true; hero.express('happy'); });
    a.addEventListener('pointerleave', () => { hovering = false; if (thinking) think(); else hero.express('neutral'); });
  });

  // How it works: each step has its own expression and a short line from Rodo.
  (() => {
    const bubble = document.getElementById('how-bubble');
    let bt = 0;
    const how = makeRodo(document.getElementById('how-rig'), {
      onSay(text, ms) { bubble.textContent = text; bubble.classList.add('on'); clearTimeout(bt); bt = setTimeout(() => bubble.classList.remove('on'), ms + 2600); },
    });
    const steps = [...document.querySelectorAll('.bz-step')];
    if (!how || !steps.length) return;
    let idx = 0, auto = 0, later = 0, visible = false, touched = false;
    const show = i => {
      idx = i; clearTimeout(later);
      steps.forEach((b, j) => b.setAttribute('aria-pressed', String(j === i)));
      const d = steps[i].dataset;
      how.express(d.mood);
      const speak = () => { if (d.act && !reduce) how.act(d.act); how.say(d.say); };
      if (d.then) later = setTimeout(() => { how.express(d.then); speak(); }, 1300); else speak();
    };
    steps.forEach((b, i) => b.addEventListener('click', () => { touched = true; clearInterval(auto); show(i); }));
    const run = () => { clearInterval(auto); if (!touched && !reduce) auto = setInterval(() => show((idx + 1) % steps.length), 6000); };
    new IntersectionObserver(([e]) => {
      if (e.isIntersecting && !visible) { visible = true; show(idx); run(); }
      else if (!e.isIntersecting && visible) { visible = false; clearInterval(auto); clearTimeout(later); }
    }, { threshold: .35 }).observe(document.querySelector('.bz-how'));
  })();

  think();
})();
