/* Home page. First screen: the visitor says what the business does, and the words wait for them in the chat after the
   privacy step. They are kept in this tab only (sessionStorage), never put in the address and never sent from this page.
   When no new business can start today, or this device already has a chat, the first screen says so. */
(() => {
  const $ = id => document.getElementById(id);
  const form = $('hero-start'), say = $('hero-say');
  if (!form || !say) return;
  const go = form.querySelector('button'), KEY = 'bl_first_words';
  const busy = on => go.setAttribute('aria-busy', on);

  function grow() {
    say.style.height = 'auto';
    say.style.height = `${Math.min(say.scrollHeight + say.offsetHeight - say.clientHeight, 172)}px`;
  }
  say.addEventListener('input', grow);
  if (say.value) grow(); // the browser may bring the words back on a reload
  const keep = () => { try { const t = say.value.trim(); if (t && !say.hidden) sessionStorage.setItem(KEY, t); else sessionStorage.removeItem(KEY); } catch { /* the chat then opens empty */ } };
  form.addEventListener('submit', () => { keep(); busy(true); });
  addEventListener('pageshow', () => busy(false));
  const links = [...document.querySelectorAll('a[href="/onboard?start=1"]')];
  links.forEach(a => a.addEventListener('click', keep));
  // Enter starts, as in the chat; Shift+Enter makes a new line. A click, so the press is counted like any other.
  say.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); go.click(); } });

  /* The first screen says one message after another: two lines typed letter by letter, as the app's titles are (RevealText
     in Magic.swift), the second in the magic colours; then the sentence, word after word. The button's words change with
     them. Once through all ten, then it rests on the first, which is written in the page itself. It waits while nobody
     can see it and stops when the visitor turns to the box. When this script comes late the first message is already
     there and only takes its colours. The same for people who ask for less motion, and then nothing changes. */
  const hero = $('top'), title = $('hero-title'), [one, two] = title.children, lead = $('hero-lead'), press = go.firstElementChild;
  const FIRST = [one, two, lead, press].map(x => x.textContent);
  const MESSAGES = [
    ['Remember why', 'you started.', 'Spend more time doing what you\u00a0love. Let your business assistant help manage the everyday details.', 'Get started'],
    ['Too much to manage?', 'Let’s simplify it.', 'From daily tasks to team follow-ups, bring everything together in a way that works for you.', 'Simplify my business'],
    ['Less managing.', 'More growing.', 'Give your business the structure it needs to grow without adding more to your day.', 'Help me grow'],
    ['Every business deserves', 'a helping hand.', 'Meet an assistant that understands your business, organizes your work and grows with you.', 'Meet my assistant'],
    ['You built a business.', 'You deserve a life too.', 'Get help with the everyday responsibilities that take you away from what matters most.', 'Take back my time'],
    ['How much of your business', 'lives in your head?', 'Turn scattered ideas, pending tasks and daily reminders into a clear plan everyone can follow.', 'Get organized'],
    ['Your business.', 'Beautifully organized.', 'A personal assistant that adapts to your business and your way of working.', 'Get started'],
    ['Invest your energy', 'in what you love.', 'Let your assistant organize the day-to-day work while you build the business you imagined.', 'Find my assistant'],
    ['Dream bigger.', 'Run simpler.', 'Bring clarity to your everyday work and make room for your next big idea.', 'Let’s begin'],
    FIRST,
  ];
  const MAGIC = [[122, 15, 46], [176, 48, 90], [109, 74, 232]], LETTER = 34, WORD = 45, HOLD = 4600;
  const shade = at => { const i = at < .5 ? 0 : 1; return `rgb(${MAGIC[i].map((c, k) => Math.round(c + (MAGIC[i + 1][k] - c) * (at * 2 - i)))})`; };
  // Puts letters or words into a line, one after the other. Returns when the last one is there, in ms.
  function write(line, parts, pace, wait, magic) {
    line.replaceChildren(...parts.map((part, i) => {
      const at = document.createElement('i');
      at.textContent = part; at.style.animationDelay = `${wait + i * pace}ms`;
      if (magic) at.style.color = shade(i / (parts.length - 1));
      return at;
    }));
    return wait + parts.length * pace;
  }
  function show([first, second, sentence, start]) {
    const typed = write(two, [...second], LETTER, write(one, [...first], LETTER, 0) + 80, true);
    title.style.removeProperty('--wide');
    const wide = title.offsetWidth; // its longest line: when a phone has no room for it, this headline is set smaller
    if (wide > hero.clientWidth) title.style.setProperty('--wide', wide / parseFloat(getComputedStyle(title).fontSize) + .05);
    const done = write(lead, sentence.match(/\S+\s*/g), WORD, typed + 120);
    setTimeout(() => { lead.textContent = sentence; }, done + 250); // one text again, for reading aloud and translating
    press.firstChild.nodeValue = start;
    return done;
  }
  const there = getComputedStyle(title).opacity !== '0';
  hero.classList.add('live');
  title.classList.toggle('there', there);
  title.setAttribute('aria-label', FIRST.slice(0, 2).join(' '));
  let still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  form.addEventListener('focusin', () => { still = true; }, { once: true });
  function next() {
    if (still) return;
    if (document.hidden || title.getBoundingClientRect().bottom < 60) { setTimeout(next, 1000); return; }
    hero.classList.add('gone');
    setTimeout(() => {
      hero.classList.remove('gone'); title.classList.remove('there');
      const done = show(MESSAGES.shift());
      if (MESSAGES.length) setTimeout(next, done + HOLD);
    }, 260);
  }
  setTimeout(next, HOLD + (there ? write(two, [...FIRST[1]], 0, 0, true) : show(FIRST)));

  // The first screen without the box: one line above the button, one below it, and the same words on every Start button.
  function instead(note, button, below) {
    $('hs-note').textContent = note; $('hs-note').hidden = false;
    say.hidden = true; form.classList.add('only');
    go.textContent = button;
    links.forEach(a => { a.textContent = button; });
    $('hs-when').textContent = below;
  }
  fetch('/api/session/start').then(r => (r.ok ? r.json() : null)).then(s => {
    if (!s) return;
    // This device already has a chat (or its workspace): it goes on, also on a full day.
    if (s.started && s.started.status !== 'consent') return instead('Welcome back. Your answers are saved.', 'Carry on with BaseLattice', 'It goes on where you stopped.');
    if (s.open || s.started) return;
    if (s.reason !== 'day') return instead(s.title, 'Join early access', s.message);
    const next = new Date(); next.setUTCHours(24, 0, 0, 0); // the server counts days in UTC
    const time = next.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    const day = next.toDateString() === new Date().toDateString() ? 'today' : 'tomorrow';
    instead(`${s.title}. New places open ${day} at ${time}, your time.`, 'Leave your email', 'We’ll send you a code to start.');
  }).catch(() => { /* the chat page asks again */ });
})();
