/* The start page: one message and one action at a time. An invitation (?code=, ?invite=1, a dead private link), a start
   for everyone while places are open, and otherwise a short form (also for ?offer=pilot, guided support). */
(() => {
  const $ = id => document.getElementById(id), params = new URLSearchParams(location.search);
  const urlCode = (params.get('code') || '').trim().toUpperCase().slice(0, 20), guided = params.get('offer') === 'pilot';
  const main = $('main'), codeForm = $('code-form'), reqForm = $('req-form'), go = $('go'), ring = $('ring');
  const SIGN_IN = ['Sign in', '/pilot'], NO_CODE = ['Start without a code', '/onboard?start=1'], HAVE_CODE = ['I have a code', '/start?invite=1'];

  /* What the page says now. show: the form or button under it; links: quiet ways on. */
  function say(title, lead, show, links = []) {
    $('title').textContent = title;
    $('lead').textContent = lead;
    codeForm.hidden = show !== codeForm; reqForm.hidden = show !== reqForm; go.hidden = show !== go;
    $('alt').replaceChildren(...links.map(([text, href]) => Object.assign(document.createElement('a'), { textContent: text, href })));
    $('alt').hidden = !links.length;
    main.classList.toggle('reading', show === reqForm);
    main.setAttribute('aria-busy', 'false');
  }
  const button = (text, href) => { go.textContent = text; go.href = href; return go; };
  const error = (id, text = '') => { const at = $(`${id}-error`); at.textContent = text; at.hidden = !text; $(id).setAttribute('aria-invalid', String(!!text)); };
  async function post(url, body) {
    const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(j.error || 'That didn’t work. Please try again.'), { state: j.state });
    return j;
  }
  const working = (form, on) => {
    const b = form.querySelector('button'); b.dataset.text ||= b.textContent;
    b.disabled = on; b.textContent = on ? 'One moment…' : b.dataset.text;
    form.setAttribute('aria-busy', String(on)); window.MagicRound?.busy(ring, on);
  };
  const welcomeBack = () => say('Welcome back', 'Your conversation is saved. Carry on where you left off.', button('Carry on with BaseLattice', '/onboard'));

  /* ---------- An invitation ---------- */
  const enter = (title, lead, links, value = '') => { $('code').value = value; say(title, lead, codeForm, links); };
  function problem(state) {
    if (state === 'expired') say('This invitation has expired', 'You can start without a code, or sign in if you already have a workspace.', button(...NO_CODE), [SIGN_IN]);
    else if (state === 'used') say('This invitation has already been used', 'Started on another device? Open your private link there. Finished the chat? Sign in to your workspace.', button(...SIGN_IN), [NO_CODE]);
    else enter('We couldn’t find that invitation', 'Check the code in your email and try again.', [NO_CODE], $('code').value || urlCode);
  }
  async function invitation() {
    document.title = 'Welcome | BaseLattice';
    if (params.get('resume') === 'invalid') enter('That link has expired', 'Use the code from your email, or sign in to your workspace.', [SIGN_IN], urlCode);
    else if (urlCode) enter('Your invitation is ready', 'BaseLattice asks about your business, then builds your workspace.', [], urlCode);
    else enter('Use your invitation', 'Enter the code from your email.', [NO_CODE]);
    // Looks at the code without using it, and says whether this browser already started a conversation.
    const r = await fetch(`/api/invite/check?code=${encodeURIComponent(urlCode)}`, { credentials: 'same-origin', cache: 'no-store' }).then(x => (x.ok ? x.json() : null)).catch(() => null);
    if (r?.state === 'ok') { if (r.name) $('title').textContent = `Hi ${r.name}, your invitation is ready`; return; }
    if (r?.started && r.started.status !== 'deleted' && r.started.mine !== false) return welcomeBack();
    if (r?.state && r.state !== 'none') problem(r.state);
  }
  codeForm.addEventListener('submit', async e => {
    e.preventDefault();
    if (codeForm.getAttribute('aria-busy') === 'true') return;
    const code = $('code').value.trim().toUpperCase();
    error('code', code ? '' : 'Enter the code from your email.');
    if (!code) return $('code').focus();
    working(codeForm, true);
    try { await post('/api/invite/redeem', { code }); await window.blTrack?.('code_redeemed'); location.href = '/onboard'; }
    catch (err) {
      window.blLog?.('code_error', { l: err.state || 'other' });
      working(codeForm, false);
      if (err.state) { problem(err.state); if (!codeForm.hidden) $('code').focus(); } else error('code', err.message);
    }
  });

  /* ---------- A short form ---------- */
  function ask(title, lead) {
    if (guided) $('note-q').textContent = 'What do you need help with? (optional)';
    // What they already wrote on the home page.
    try { $('r-note').value ||= sessionStorage.getItem('bl_first_words') || ''; } catch { /* empty then */ }
    say(title, lead, reqForm, guided ? [] : [HAVE_CODE]);
  }
  const FIELDS = ['r-name', 'r-business', 'r-email', 'r-consent'];
  FIELDS.forEach(id => $(id).addEventListener('input', () => error(id)));
  reqForm.addEventListener('input', () => window.blLog?.('form_start'), { once: true });
  reqForm.addEventListener('submit', async e => {
    e.preventDefault();
    if (reqForm.getAttribute('aria-busy') === 'true') return;
    $('req-err').hidden = true;
    const body = { name: $('r-name').value.trim(), business: $('r-business').value.trim(), email: $('r-email').value.trim(), note: $('r-note').value.trim(), offer: guided ? 'pilot' : 'plan', consent: $('r-consent').checked };
    const wrong = [
      ['r-name', !body.name && 'Enter your name.'], ['r-business', !body.business && 'Enter your business name.'],
      ['r-email', !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(body.email) && 'Enter a valid email, so we can write to you.'], ['r-consent', !body.consent && 'Tick this so we can write to you.'],
    ];
    wrong.forEach(([id, text]) => error(id, text || ''));
    const first = wrong.find(([, text]) => text);
    if (first) { window.blLog?.('form_error', { s: first[0] }); return $(first[0]).focus(); }
    working(reqForm, true);
    try {
      await post('/api/access-request', body);
      window.blTrack?.('lead_submitted');
      say('Thank you', guided ? `We’ll read this and write to you at ${body.email}. This is not a booking.` : `We’ll look at your request for ${body.business} and, if it’s approved, email a code to ${body.email}.`, null, [['Back to the homepage', '/']]);
      $('title').tabIndex = -1; $('title').focus(); scrollTo(0, 0);
    } catch (err) { $('req-err').textContent = err.message; $('req-err').hidden = false; }
    working(reqForm, false);
  });

  /* ---------- Which of them ---------- */
  if (!urlCode) $('app').remove(); // the app line only makes sense with a code to enter
  if (urlCode || params.get('invite') === '1' || params.get('resume') === 'invalid') invitation();
  else if (guided) ask('Ask about guided support', 'We’ll agree whether we can help, what’s included, timing and any cost before support begins.');
  else {
    // The admin's choice, the places left and today's AI budget decide (server/access.js).
    fetch('/api/session/start', { credentials: 'same-origin', cache: 'no-store' }).then(r => (r.ok ? r.json() : null)).catch(() => null).then(a => {
      if (a?.started) return welcomeBack();
      if (a?.open) return say('Start with BaseLattice', 'Tell it about your business in your own words. Your workspace is ready right after the chat.', go, [HAVE_CODE]);
      ask(a?.title || 'Request access', a?.message || 'Tell us a little about your business, and we’ll email you a code when a place opens.');
    });
  }
})();
