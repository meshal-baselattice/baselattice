// Homepage: Rodo is the magic round (magic-round.js), as in the iPhone app. Here: the hero's thought
// bubble, and the "How it works" steps, each with a short line from Rodo. The round turns quicker
// while Rodo drafts the plan (step 2). Nothing auto-advances with reduce motion on.
(() => {
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Hero: everyday business questions take turns in Rodo's thought bubble.
  const thought = document.getElementById('hero-thought');
  const THOUGHTS = [
    'Which invoices are still unpaid?',
    'Who is doing what this week?',
    'What’s the next step for the launch?',
    'Is there a risk we haven’t planned for?',
    'Which customer needs a reply today?',
    'Are we on track for this month’s goal?',
  ];
  let tIdx = 0;
  if (thought) setInterval(() => {
    thought.classList.add('out');
    setTimeout(() => {
      tIdx = (tIdx + 1) % THOUGHTS.length;
      thought.textContent = THOUGHTS[tIdx];
      thought.classList.remove('out');
    }, 350);
  }, 4200);

  // How it works: each step shows a short line from Rodo in the bubble.
  (() => {
    const bubble = document.getElementById('how-bubble');
    const steps = [...document.querySelectorAll('.bz-step')];
    const round = document.getElementById('how-round');
    if (!bubble || !steps.length) return;
    let idx = 0, auto = 0, visible = false, touched = false;
    const show = i => {
      idx = i;
      steps.forEach((b, j) => b.setAttribute('aria-pressed', String(j === i)));
      bubble.textContent = steps[i].dataset.say || '';
      if (window.MagicRound) MagicRound.busy(round, steps[i].dataset.mood === 'thinking');
      bubble.classList.add('on');
    };
    steps.forEach((b, i) => b.addEventListener('click', () => { touched = true; clearInterval(auto); show(i); }));
    const run = () => { clearInterval(auto); if (!touched && !reduce) auto = setInterval(() => show((idx + 1) % steps.length), 6000); };
    new IntersectionObserver(([e]) => {
      if (e.isIntersecting && !visible) { visible = true; show(idx); run(); }
      else if (!e.isIntersecting && visible) { visible = false; clearInterval(auto); }
    }, { threshold: .35 }).observe(document.querySelector('.bz-how'));
  })();
})();
