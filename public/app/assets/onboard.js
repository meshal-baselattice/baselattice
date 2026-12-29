{
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const view = $('view');
let S = null;            // latest session state from the server
let mapOpen = matchMedia('(min-width: 900px)').matches;
let editing = null;      // section id being edited
let sending = false;
let generating = false;
let answerDraft = '';
let uncertainAnswer = null, checkingAnswer = false, answerNotice = '';
let dialogTrigger = null;
let pilotLinkBusy = false;
let pilotAccessTimer = null;
let rodoTeamIntro = null;

/* Anonymous step events for our own usage report. Only the step and counts, never what was typed. */
const STEP_EVENTS = { consent: 'privacy_accepted', answer: 'chat_message', map: 'map_edited', generate: 'plan_requested', revise: 'plan_revised', confirm: 'plan_confirmed', 'pilot-link': 'pilot_link', delete: 'data_deleted' };
const logStep = (e, o) => window.blLog?.(e, o);
let lastStatus = null, lastApiStatus = null;
// The owner's own clock ("2026-12-24T20:10"), so a pause says when Rodo can go on in their time (row 13).
const localNow = () => { const d = new Date(), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`; };
  async function api(url, body) {
  let r;
  try { r = await fetch(url, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); }
  catch {
    const error = new Error('We could not confirm the connection. Keep this tab open. If you sent an answer, check your saved conversation before sending it again.');
    error.network = true; throw error;
  }
  lastApiStatus = r.status;
  const j = await r.json().catch(() => null);
  const step = url.split('/').pop();
  if (!r.ok) { logStep('api_error', { l: `${step} ${r.status}` }); const e = new Error(r.status === 401 ? 'Your planning session is not available. Keep this tab open and use your private planning link or invitation code to return.' : j?.error || 'We could not finish that request. Please try again.'); e.status = r.status; throw e; }
  if (!j || typeof j !== 'object' || Array.isArray(j)) throw new Error('We could not read the response. Check your saved conversation before trying again.');
  if (body !== undefined && STEP_EVENTS[step]) logStep(STEP_EVENTS[step], { n: step === 'answer' ? j.answers : step === 'revise' ? j.framework?.version : undefined });
  if (j.status && j.status !== lastStatus) { if (lastStatus === 'generating' && j.framework) logStep('plan_ready', { n: j.framework.version }); lastStatus = j.status; }
  return j;
}

// The founder, 28 Dec 2026: privacy first, then the business, then the workspace is ready, and only then the sign-in.
const STEPS = ['Privacy', 'Your business', 'Your workspace', 'Sign-in'];
function stepper(now) {
  $('stepper').hidden = now < 0; // before the first step there is nothing to count
  $('stepper').innerHTML = STEPS.map((t, i) => `<li class="${i < now ? 'done' : i === now ? 'now' : ''}"${i === now ? ' aria-current="step"' : ''}>${t}</li>`).join('');
  $('where').textContent = now < 0 ? '' : `Step ${now + 1} of 4: ${STEPS[now]}`;
  document.body.classList.toggle('chat-mode', now === 1);
  $('nav-tools')?.toggleAttribute('hidden', now !== 1);
  if (typeof syncCompact === 'function') syncCompact();
}

/* What the owner wrote on the website's first screen waits here as their first answer, not sent: they read the
   privacy step first, then send or change it. Kept in this tab only. */
const FIRST_WORDS = 'bl_first_words';
const firstWords = () => { try { return (sessionStorage.getItem(FIRST_WORDS) || '').trim().slice(0, 600); } catch { return ''; } };
function takeFirstWords() {
  const words = firstWords();
  if (!words) return;
  try { sessionStorage.removeItem(FIRST_WORDS); } catch { /* storage can be unavailable */ }
  if (!S.answers && !answerDraft.trim()) answerDraft = words;
}

let readyLogged = false;
function render() {
  if (!S) return;
  if (S.status === 'interview') takeFirstWords();
  if (['framework', 'confirmed'].includes(S.status) && !readyLogged) { readyLogged = true; logStep('workspace_ready'); }
  rodoTeamIntro?.destroy(); rodoTeamIntro = null;
  releaseMapFocus(false);
  planObserver?.disconnect(); planChipObserver?.disconnect();
  view.setAttribute('aria-busy', 'false');
  $('save-exit').hidden = false;
  document.body.classList.remove('deck-mode');
  view.onclick = view.onchange = null; clearInterval(genTick);
  if (S.status === 'consent') return renderConsent();
  if (S.status === 'generating') return renderGenerating();
  if ((S.status === 'framework' || S.status === 'confirmed') && needsDetails()) return renderDetailsStep();
  // Interview done → workspace (21 Dec 2026): no plan to review or approve; the workspace opens by itself.
  if (S.status === 'framework' || S.status === 'confirmed') return fullPlan ? renderFramework() : renderOpening();
  renderInterview();
  if (S.generationError && S.generationError !== shownGenError) { shownGenError = S.generationError; showErr(S.generationError); }
}

/* Plan drafting runs in the background. Check back every few seconds until it is done. */
let pollTimer = null, shownGenError = null;
/* Compact conversation: when typing on a touch screen or the visible height is 480px or less,
   decorative space gives way so the question, the answer and Send stay on screen. */
const coarse = matchMedia('(pointer: coarse)');
let compactBlur = 0;
function syncCompact() {
  const h = window.visualViewport ? visualViewport.height : innerHeight;
  const typing = coarse.matches && !!document.activeElement?.closest?.('#composer');
  const on = document.body.classList.contains('chat-mode') && (h <= 480 || typing);
  if (document.body.classList.contains('iv-compact') === on) return;
  document.body.classList.toggle('iv-compact', on);
  if (on) pinThread();
  const a = $('answer'); if (a) { a.style.height = 'auto'; a.style.height = `${Math.min(a.scrollHeight, on ? 80 : 168)}px`; }
}
/* While typing, keep Rodo's latest question in view as the keyboard opens and the visible area shrinks. */
function pinThread() {
  if (!document.activeElement?.closest?.('#composer')) return;
  const t = $('thread'); if (!t) return;
  t.scrollTop = t.scrollHeight;
  requestAnimationFrame(() => { t.scrollTop = t.scrollHeight; });
}
// A tap on Send or the mic must not move the box under the finger, or the tap is lost (first words already in the box).
document.addEventListener('focusin', e => { clearTimeout(compactBlur); if (e.target.closest?.('#composer button')) return; syncCompact(); });
// Wait a moment after blur, so a tap on Send lands before the layout grows back.
document.addEventListener('focusout', () => { clearTimeout(compactBlur); compactBlur = setTimeout(syncCompact, 300); });
if (window.visualViewport) {
  // iPhone keyboards scroll the page under the visible area; pin the chat to what is actually visible.
  const fit = () => { const r = document.documentElement.style; r.setProperty('--vvh', `${visualViewport.height}px`); r.setProperty('--vvt', `${Math.max(0, visualViewport.offsetTop)}px`); if (document.body.classList.contains('chat-mode') && scrollY) scrollTo(0, 0); syncCompact(); pinThread(); };
  visualViewport.addEventListener('resize', fit); visualViewport.addEventListener('scroll', fit); fit();
} else addEventListener('resize', syncCompact);
/* The server reports one active draft request. It does not report internal phases. */
let genStarted = 0, generationCheckBusy = false;
function generationWaitTime() {
  const seconds = Math.max(0, Math.floor((Date.now() - genStarted) / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}
async function checkGeneration() {
  if (generationCheckBusy || S?.status !== 'generating') return;
  generationCheckBusy = true;
  clearTimeout(pollTimer);
  try {
    S = { ...S, ...(await api('/api/session')) };
    if (S.status !== 'generating') {
      genStarted = 0;
      if (!$('overlay').hidden) closeDialog();
      window.scrollTo(0, 0); render(); return;
    }
    if ($('gen-status')) $('gen-status').textContent = genWaitText();
    if ($('gen-elapsed')) $('gen-elapsed').textContent = generationWaitTime();
    if ($('gen-connection')) $('gen-connection').hidden = true;
  } catch (error) {
    if ($('gen-status')) $('gen-status').textContent = error.status === 401 ? 'Sign-in is needed to check this request.' : 'We could not check whether your draft is ready.';
    if ($('gen-connection')) { $('gen-connection').textContent = error.status === 401 ? 'Use your private planning link to return. This page cannot confirm the latest status.' : 'Check your connection, then choose Check status. This does not start another draft.'; $('gen-connection').hidden = false; }
  } finally {
    generationCheckBusy = false;
    if (S?.status === 'generating' && lastApiStatus !== 401) pollTimer = setTimeout(checkGeneration, 4000);
  }
}
// While the plan is written: point the owner at setting their sign-in, so they can leave and come back.
const genWaitText = () => S?.login?.hasPassword ? 'Usually about a minute. We’ll email you when it’s ready.' : 'Usually about a minute.';
function genLoginHtml() {
  const L = S.login || {};
  // Begun from Start (no invitation): nothing is asked while they wait; the sign-in comes once the workspace is ready.
  if (needsDetails()) return '';
  if (L.verified && !L.hasPassword) return `<div class="gw-login is-set" id="gen-login"><p>I’ll email <b>${esc(L.email)}</b> when your workspace is ready. Sign in any time with a code sent there.</p></div>`;
  if (L.hasPassword) return `<div class="gw-login is-set" id="gen-login"><p><b>Your sign-in is set.</b> We’ll email ${esc(L.email)} when your workspace is ready. Come back any time and sign in with your email and password. You can close this page.</p></div>`;
  return `<form class="gw-login" id="gen-login" novalidate>
      <p class="gw-login-t"><b>Set your sign-in while you wait.</b> We’ll email you when your workspace is ready, and you can come back any time with this email and password.</p>
      <label class="vh" for="gl-email">Email</label>
      <input id="gl-email" type="email" autocomplete="username" placeholder="Your email" value="${esc(L.email || '')}" ${L.emailLocked ? 'readonly aria-describedby="gl-email-note"' : 'required'}>
      ${L.emailLocked ? '<span class="vh" id="gl-email-note">This is the email you registered with.</span>' : ''}
      <label class="vh" for="gl-pass">Password</label>
      <input id="gl-pass" type="password" autocomplete="new-password" minlength="10" placeholder="Choose a password (10+ characters)" required>
      <button class="btn" id="gl-save" type="submit">Save my sign-in</button>
      <p class="msg err" id="gl-err" role="alert" hidden></p>
    </form>`;
}
function bindGenLogin() {
  if ($('od-box')) return bindDetails();
  const form = $('gen-login'); if (!form || form.tagName !== 'FORM') return;
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const err = $('gl-err'); err.hidden = true;
    const btn = $('gl-save'); btn.disabled = true; btn.textContent = 'Saving…';
    try {
      const r = await api('/api/session/login-setup', { email: $('gl-email').value.trim(), password: $('gl-pass').value });
      S = { ...S, login: r.login };
      form.outerHTML = genLoginHtml();
      if ($('gen-status')) $('gen-status').textContent = genWaitText();
    } catch (error) { err.textContent = error.message; err.hidden = false; btn.disabled = false; btn.textContent = 'Save my sign-in'; }
  });
}
/* ---------- your details (a conversation begun from Start) ----------
   Name, email and phone once the workspace is ready; the email is confirmed with a 6-digit code and
   becomes the sign-in. The same step as the iPhone app (OwnerDetailsCard). Kept here while typing, so
   nothing is lost when the plan finishes and the page changes. */
const needsDetails = () => !!S?.login && S.login.verified !== true && !S.login.emailLocked;
const details = { business: null, email: '', name: '', phone: '', sentTo: null, code: '' };
const businessTyped = () => details.business ?? (S?.nameGiven ? S.businessName || '' : '');
function detailsHtml() {
  if (details.sentTo) return `<form class="gw-login od-box" id="od-box" novalidate>
      <p class="gw-login-t"><b>Enter the code I sent to ${esc(details.sentTo)}</b></p>
      <label class="vh" for="od-code">6-digit code</label>
      <input id="od-code" class="ob-code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]*" maxlength="6" placeholder="6-digit code" value="${esc(details.code)}">
      <p class="msg err" id="od-err" role="alert" hidden></p>
      <button class="btn" id="od-go" type="submit">Confirm my email</button>
      <p class="od-links"><button class="linkbtn" id="od-resend" type="button">Send a new code</button><button class="linkbtn" id="od-change" type="button">Change email</button></p>
    </form>`;
  // Each field says its own problem, right under it.
  const field = (id, label, attrs, value) => `<div class="od-f"><label class="vh" for="${id}">${label}</label>
      <input id="${id}" placeholder="${label}" value="${esc(value)}" ${attrs} aria-describedby="${id}-err">
      <p class="od-err" id="${id}-err" hidden></p></div>`;
  return `<form class="gw-login od-box" id="od-box" novalidate>
      <p class="gw-login-t"><b>What is your business called?</b> It goes on your workspace and your order numbers.</p>
      ${field('od-business', 'Business name', 'autocomplete="organization" maxlength="120" required', businessTyped())}
      <p class="gw-login-t"><b>Where should I send your sign-in?</b> Your email is how you sign in.</p>
      ${field('od-email', 'Email', 'type="email" autocomplete="email" inputmode="email" required', details.email)}
      ${field('od-name', 'Your name', 'autocomplete="name" required', details.name)}
      ${field('od-phone', 'Phone (optional)', 'type="tel" autocomplete="tel"', details.phone)}
      <p class="sub od-note">No password. I’ll send a 6-digit code to check it.</p>
      <p class="msg err" id="od-err" role="alert" hidden></p>
      <button class="btn" id="od-go" type="submit">Send me a code</button>
    </form>`;
}
function bindDetails() {
  const box = $('od-box'); if (!box) return;
  const err = m => { const o = $('od-err'); o.textContent = m; o.hidden = !m; };
  const fieldError = (id, problem) => { const o = $(`${id}-err`); o.textContent = problem || ''; o.hidden = !problem; $(id).toggleAttribute('aria-invalid', !!problem); if (problem) $(id).setAttribute('aria-invalid', 'true'); };
  const redraw = () => { box.outerHTML = detailsHtml(); bindDetails(); ($('od-code') || $('od-email'))?.focus(); };
  const send = async () => {
    const email = details.sentTo || $('od-email').value.trim(), name = details.sentTo ? details.name : $('od-name').value.trim(), business = details.sentTo ? businessTyped() : $('od-business').value.trim();
    if (!details.sentTo) {
      const phone = $('od-phone').value.trim();
      const wrong = [['od-business', !business && 'Add your business name'], ['od-email', !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) && 'Enter your email, like name@company.com'],
        ['od-name', !name && 'Add your name, so I know who to send it to'], ['od-phone', phone && !/^\+?[0-9 ()-]{6,20}$/.test(phone) && 'Check the phone number, or leave it empty']];
      for (const [id, problem] of wrong) fieldError(id, problem);
      const first = wrong.find(([, problem]) => problem);
      if (first) { err(''); $(first[0]).focus(); return; }
    }
    err(''); $('od-go').disabled = true; $('od-go').textContent = 'Sending…';
    try {
      const r = await api('/api/session/details', { business, email, name, phone: details.sentTo ? details.phone : $('od-phone').value.trim() });
      Object.assign(details, { business, email, name, sentTo: email, code: r.devCode || '' }); redraw();
    } catch (error) { err(error.message); $('od-go').disabled = false; $('od-go').textContent = details.sentTo ? 'Confirm my email' : 'Send me a code'; }
  };
  if (!details.sentTo) {
    box.addEventListener('input', e => { if ($(`${e.target.id}-err`)?.hidden === false) fieldError(e.target.id, ''); details.business = $('od-business').value; details.email = $('od-email').value; details.name = $('od-name').value; details.phone = $('od-phone').value; });
    box.addEventListener('submit', e => { e.preventDefault(); send(); });
    return;
  }
  const num = $('od-code');
  num.addEventListener('input', () => { num.value = num.value.replace(/\D/g, '').slice(0, 6); details.code = num.value; if (num.value.length === 6) box.requestSubmit(); });
  $('od-resend').addEventListener('click', send);
  $('od-change').addEventListener('click', () => { details.sentTo = null; details.code = ''; redraw(); });
  box.addEventListener('submit', async e => {
    e.preventDefault();
    if (num.value.length !== 6) return err('Enter the 6-digit code from the email.');
    err(''); $('od-go').disabled = true; $('od-go').textContent = 'Checking…';
    try {
      const r = await api('/api/session/details/verify', { email: details.sentTo, code: num.value });
      S = { ...S, ...r }; details.sentTo = null; details.code = '';
      logStep('details_confirmed');
      if (S.status === 'generating') { box.outerHTML = genLoginHtml(); if ($('gen-status')) $('gen-status').textContent = genWaitText(); }
      else render();
    } catch (error) { err(error.message); num.value = ''; details.code = ''; num.focus(); $('od-go').disabled = false; $('od-go').textContent = 'Confirm my email'; }
  });
}
// What will be in it, before an email is asked (28 Dec 2026): the lists Rodo named in the plan, one per line.
function listsHtml() {
  const rows = String(S.framework?.data?.lists || '').split('\n').map(l => l.replace(/^[-•*\d.\s]+/, '').match(/^([^:]{2,40}):\s*(.{3,120})$/)).filter(Boolean).slice(0, 6);
  if (!rows.length) return '';
  return `<div class="ob-lists"><p>What goes in it</p><ul>${rows.map(([, name, what]) => `<li><b>${esc(name.trim())}</b><span>${esc(what.trim())}</span></li>`).join('')}<li><b>Team and Tasks</b><span>Who does what, and by when</span></li></ul></div>`;
}
// The workspace is ready: now the sign-in, then it opens.
function renderDetailsStep() {
  stepper(3);
  view.innerHTML = `<div class="narrow card ob-start ob-details">
    <span class="ob-rodo" aria-hidden="true"><img src="/app/assets/rodo-round.svg" width="640" height="800" alt=""></span>
    <h2>Your workspace is ready</h2>
    ${listsHtml()}
    <p class="sub">Last step: set up your sign-in, then I’ll open it. You can come back to it from any device.</p>
    ${detailsHtml()}</div>`;
  bindDetails();
}

// A few short reads Rodo picks for businesses like this one, so the wait is worth something.
let readTick = 0;
const READ_KIND = { idea: 'Idea', pattern: 'Common pattern', watch: 'Worth watching' };
async function loadWaitReads() {
  try {
    const { reads } = await api('/api/session/wait-reads');
    const box = $('gen-reads'); if (!box || !reads?.length) return;
    // One read at a time, changing every 9 seconds (or with the dots); still under reduced motion.
    let at = 0;
    const show = i => {
      at = (i + reads.length) % reads.length; const r = reads[at];
      box.querySelector('.gw-read').innerHTML = `<span class="gw-read-k">${esc(READ_KIND[r.kind] || 'Idea')}</span><h3>${esc(r.title)}</h3><p>${esc(r.text)}</p>`;
      box.querySelectorAll('[data-read]').forEach(d => d.setAttribute('aria-current', String(Number(d.dataset.read) === at)));
    };
    box.innerHTML = `<p class="gw-reads-h">While you wait · ${Voice.NAME}’s picks for businesses like yours</p><article class="gw-read" aria-live="polite"></article>${reads.length > 1 ? `<div class="gw-dots">${reads.map((_, i) => `<button type="button" data-read="${i}" aria-label="Read ${i + 1} of ${reads.length}"></button>`).join('')}</div>` : ''}`;
    box.querySelectorAll('[data-read]').forEach(d => d.addEventListener('click', () => { show(Number(d.dataset.read)); clearInterval(readTick); }));
    show(0); box.hidden = false;
    clearInterval(readTick);
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) readTick = setInterval(() => { if (!$('gen-reads')) return clearInterval(readTick); show(at + 1); }, 9000);
  } catch { /* the wait still works without them */ }
}
function renderGenerating() {
  stepper(2);
  document.body.classList.add('deck-mode');
  view.setAttribute('aria-busy', 'false');
  const redraft = !!S.framework;
  const startedAt = Date.parse(S.generation?.startedAt);
  if (!genStarted) genStarted = Number.isFinite(startedAt) ? startedAt : Date.now();
  // Rodo's last message stays in the chat; the wait itself is a bottom sheet: Rodo with one thin arc turning around him.
  view.innerHTML = `<div class="deck dk-chat iv">
    ${deckHead(redraft ? 'writing your plan…' : 'setting up your workspace…')}
    <div class="dk-thread"><div class="say ai tail"><p>${redraft ? 'Thanks. I’m updating your plan with your changes now.' : 'Thanks, that’s everything I need. I’m setting up your workspace now.'}</p></div></div>
    <section class="dk-sheet dk-in gw-sheet" aria-labelledby="gen-h">
      <div class="dk-sheet-in">
        <span class="wait-ring gw-ring" aria-hidden="true"><svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="56"/></svg><span class="rodo-live"><img src="/app/assets/rodo-round.svg" width="640" height="800" alt=""></span></span>
        <h2 class="gw-title" id="gen-h">${redraft ? 'Updating your plan' : 'Setting up your workspace'}</h2>
        <p class="gw-sub" id="gen-status" role="status" aria-live="polite">${genWaitText()}</p>
        <p class="gw-time"><span class="gw-dot" aria-hidden="true"></span><span id="gen-elapsed" aria-label="Time so far">${generationWaitTime()}</span></p>
        <p class="msg" id="gen-connection" hidden></p>
        <div class="gw-reads" id="gen-reads" hidden></div>
        ${genLoginHtml()}
      </div>
      <div class="gw-acts"><button class="linkbtn" id="gen-check" type="button">Check now</button><button class="linkbtn" id="gen-later" type="button" hidden>Continue later</button></div>
    </section></div>`;
  bindDeckHead();
  $('gen-check').addEventListener('click', checkGeneration);
  bindGenLogin();
  loadWaitReads();
  $('gen-later').addEventListener('click', () => $('save-exit').click());
  clearTimeout(pollTimer);
  pollTimer = setTimeout(checkGeneration, 4000);
  clearInterval(genTick); genTick = setInterval(() => { const el = $('gen-elapsed'); if (el) el.textContent = generationWaitTime(); else clearInterval(genTick); }, 1000);
}
let genTick = 0;

/* Interview done → workspace (the owner's rule, 21 Dec 2026). Once the plan is written the server opens the
   workspace by itself: no plan to review, nothing to approve, no setup form. This screen waits for it (or opens
   it, for a plan written before), gets a one-use sign-in link and goes straight in. */
let openingBusy = false;
function renderOpening() {
  stepper(2);
  document.body.classList.add('deck-mode');
  view.innerHTML = `<div class="deck dk-chat iv">
    ${deckHead('setting up your workspace…')}
    <div class="dk-thread"><div class="say ai tail"><p>Thanks, that’s everything I need. I’m setting up your workspace and making your modules from what you told me.</p></div></div>
    <section class="dk-sheet dk-in gw-sheet" aria-labelledby="open-h">
      <div class="dk-sheet-in">
        <span class="wait-ring gw-ring" aria-hidden="true"><svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="56"/></svg><span class="rodo-live"><img src="/app/assets/rodo-round.svg" width="640" height="800" alt=""></span></span>
        <h2 class="gw-title" id="open-h">Opening your workspace</h2>
        <p class="gw-sub" id="open-status" role="status" aria-live="polite">A few seconds.</p>
        <div class="msg err" id="open-error" role="alert" hidden></div>
      </div>
      <div class="gw-acts"><button class="linkbtn" id="open-retry" type="button" hidden>Try again</button></div>
    </section></div>`;
  bindDeckHead();
  $('open-retry').addEventListener('click', openWorkspace);
  openWorkspace();
}
async function openWorkspace() {
  if (openingBusy) return;
  openingBusy = true;
  const fail = message => { const e = $('open-error'); if (e) { e.textContent = message; e.hidden = false; } $('open-retry')?.removeAttribute('hidden'); };
  $('open-error')?.setAttribute('hidden', ''); $('open-retry')?.setAttribute('hidden', '');
  try {
    // The server opens it a moment after the plan is written; open it here only if that has not happened.
    for (let i = 0; i < 5 && !S.framework?.confirmed; i++) {
      await new Promise(r => setTimeout(r, i ? 2000 : 800));
      S = { ...S, ...(await api('/api/session')) };
    }
    if (!S.framework?.confirmed) S = { ...S, ...(await api('/api/session/confirm', {})) };
    S = { ...S, ...(await api('/api/session/pilot-link', { quiet: true })) };
    const token = S.access?.url ? new URL(S.access.url).searchParams.get('token') : '';
    if (!token) throw new Error('We could not get your sign-in link. Please try again.');
    // The owner is here already, so the link is used here (no "Open my workspace" tap), then straight in.
    await api('/api/pilot/access/redeem', { token });
    location.assign('/pilot');
  } catch (err) { fail(err.message); }
  finally { openingBusy = false; }
}

/* ---------- step 2: privacy ---------- */
function renderConsent() {
  stepper(0);
  document.body.classList.add('deck-mode');
  // Rodo says hello in the middle; the privacy points and the agreement sit in a bottom sheet.
  view.innerHTML = `<div class="deck sp-page">
    <button class="sp-x" id="sp-close" type="button" aria-label="Save and exit"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg></button>
    <div class="sp-hero"><span class="rodo-live sp-rodo" aria-hidden="true"><img src="/app/assets/rodo-round.svg" width="640" height="800" alt=""></span><p class="sp-hi">Hi, I’m ${Voice.NAME}.</p><p class="sp-sub">${firstWords() ? 'I’ve kept what you wrote. First, here’s how I keep your answers safe.' : 'Before we talk, here’s how I keep your answers safe.'}</p></div>
    <section class="dk-sheet dk-in sp-sheet" aria-labelledby="consent-title">
      <div class="dk-sheet-in">
        <h1 class="dk-title" id="consent-title">Your answers stay yours</h1>
        <ul class="sp-list">
          <li><b>AI helps, you decide.</b> An AI service reads your answers so I can ask questions and set up your workspace. It does not learn from them.</li>
          <li><b>Never sold.</b> We don’t sell your business information.</li>
          <li><b>No names, please.</b> Say “a customer” or “my manager”. Leave out names, phone numbers and emails.</li>
          <li><b>Delete any time.</b> Download or delete your workspace whenever you like.</li>
          <li><b>Who can see it.</b> The <a href="/privacy" target="_blank" rel="noopener">privacy notice</a> explains who at BaseLattice and which services can see it, and what we keep.</li>
        </ul>
      </div>
      <div class="sp-foot">
        <label class="check sp-agree"><input type="checkbox" id="agree" aria-describedby="err"><span>I’ve read this and the privacy notice, and I agree.</span></label>
        <p class="sp-read"><a href="/privacy" target="_blank" rel="noopener">Read the privacy notice</a></p>
        <div id="err" class="msg err" role="alert" hidden></div>
        <button class="dk-go sp-go" id="go" type="button">Start the chat</button>
      </div>
    </section>
  </div>`;
  $('sp-close').addEventListener('click', () => $('save-exit')?.click());
  rodoTeamIntro = window.RodoTeam?.bind(view) || null;
  $('go').addEventListener('click', async () => {
    if ($('go').disabled) return;
    if (!$('agree').checked) { $('err').textContent = 'Please tick the box to agree first.'; $('err').hidden = false; $('agree').setAttribute('aria-invalid', 'true'); $('agree').focus(); return; }
    $('agree').setAttribute('aria-invalid', 'false');
    $('err').hidden = true;
    $('go').disabled = true;
    $('go').textContent = 'Opening your conversation…';
    view.setAttribute('aria-busy', 'true');
    try { S = { ...S, ...(await api('/api/session/consent', { agree: true })) }; render(); window.scrollTo(0, 0); }
    catch (e) { view.setAttribute('aria-busy', 'false'); $('err').textContent = e.message; $('err').hidden = false; $('go').disabled = false; $('go').textContent = 'Start the chat'; }
  });
}

/* ---------- step 3: interview ---------- */
function mapHtml() {
  const done = S.sections.filter(s => s.status === 'done').length;
  const part = S.sections.filter(s => s.status === 'partial').length;
  const captured = done + part;
  const items = S.sections.map(s => `<li>
    <div class="sec-t"><span class="st ${s.status}" aria-hidden="true"></span><span>${esc(s.label)}</span>
      ${s.summary ? `<button class="edit" type="button" data-edit="${s.id}" aria-label="Correct ${esc(s.label)}" ${sending ? 'disabled' : ''}>Correct</button>` : ''}</div>
    ${editing === s.id ? `<form data-save="${s.id}"><label class="sub" for="ed-${s.id}">Correct this in your own words</label><textarea id="ed-${s.id}" maxlength="800">${esc(s.summary)}</textarea><p class="msg err" data-map-error role="alert" hidden></p><div class="row"><button class="btn sm" type="submit">Save</button><button class="btn sm ghost" type="button" data-cancel>Cancel</button></div></form>`
      : `<p>${s.summary ? esc(s.summary) : esc(s.hint)}</p>`}
  </li>`).join('');
  return `<details class="mapbox" id="mapbox" ${mapOpen ? 'open' : ''}>
    <summary><div class="maphead"><span>Your business summary</span></div>
      <span class="sub">Based on what you shared. A captured topic may still contain assumptions or unknowns.</span>
      <span class="sub">${mapOpen ? 'Hide summary' : 'See what we have so far'}</span></summary>
    <ul class="secs">${items}</ul>
  </details>`;
}

// No chat sounds: sending, replies and every other event are silent; their result is shown as text.
let shownMsgs = -1;
let mapPanel = false;   // phone: business map panel open over the chat
// Business notes sit beside the conversation from 1200px wide; below that they open as a drawer
// (laptops) or a bottom sheet (phones) over the conversation, and take the focus while open.
const mobileMap = matchMedia('(max-width: 1199px)');
let mapFocusCleanup = null;
function releaseMapFocus(restore = true) { mapFocusCleanup?.(restore); mapFocusCleanup = null; }
function syncMapFocus(focus = true) {
  releaseMapFocus(false);
  const app = $('chat-app'), side = $('chat-side'), button = $('map-open');
  if (!app || !side) return;
  const open = mapPanel;
  app.classList.toggle('show-map', open);
  button?.setAttribute('aria-expanded', String(open));
  if (!open || !mobileMap.matches) { side.removeAttribute('role'); side.removeAttribute('aria-modal'); side.removeAttribute('aria-labelledby'); return; }
  side.setAttribute('role', 'dialog'); side.setAttribute('aria-modal', 'true'); side.setAttribute('aria-labelledby', 'map-heading');
  const changed = [];
  for (let node = side; node?.parentElement && node !== document.body; node = node.parentElement) {
    for (const sibling of node.parentElement.children) if (sibling !== node && !sibling.inert) { changed.push(sibling); sibling.inert = true; }
  }
  const controls = () => [...side.querySelectorAll('a[href],button,textarea,input,select,summary,[tabindex]')]
    .filter(el => !el.disabled && el.tabIndex >= 0 && el.getClientRects().length);
  const first = () => (controls()[0] || side).focus({ preventScroll: true });
  const close = () => { mapPanel = false; releaseMapFocus(); syncMapFocus(false); };
  const key = e => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); return; }
    if (e.key !== 'Tab') return;
    const list = controls(), a = list[0], z = list[list.length - 1];
    if (!list.length) { e.preventDefault(); first(); }
    else if (e.shiftKey && (document.activeElement === a || !side.contains(document.activeElement))) { e.preventDefault(); z.focus(); }
    else if (!e.shiftKey && (document.activeElement === z || !side.contains(document.activeElement))) { e.preventDefault(); a.focus(); }
  };
  const guard = e => { if (!side.contains(e.target)) first(); };
  document.addEventListener('keydown', key, true); document.addEventListener('focusin', guard, true);
  mapFocusCleanup = restore => {
    document.removeEventListener('keydown', key, true); document.removeEventListener('focusin', guard, true);
    changed.forEach(el => { el.inert = false; });
    if (restore) $('map-open')?.focus({ preventScroll: true });
  };
  if (focus) first();
}
mobileMap.addEventListener('change', () => syncMapFocus(false));
const SPARK = '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2.5l1.9 5.6 5.6 1.9-5.6 1.9L12 17.5l-1.9-5.6L4.5 10l5.6-1.9zM19 15l.9 2.1 2.1.9-2.1.9L19 21l-.9-2.1-2.1-.9 2.1-.9z"/></svg>';
const SEND_ICON = '<svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M7.5 4.5 13 10l-5.5 5.5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

/* Business notes: what Rodo has understood, grouped, and marked by where each point comes from. */
const NOTE_GROUPS = [['understanding', 'Business understanding'], ['advantage', 'Why customers choose you'], ['decision', 'Commercial decisions'], ['figure', 'Figures'], ['risk', 'Potential risks'], ['operations', 'How the work gets done'], ['opportunity', 'Opportunities']];
// Confirmed facts, estimates and unknowns are kept apart, so nothing looks more certain than it is.
const NOTE_KIND = { fact: 'You said', estimate: 'Your estimate', calculation: 'Calculated', interpretation: 'BaseLattice’s read', assumption: 'To confirm', unknown: 'Not confirmed' };
let noteEditing = null;      // note id being corrected
let freshTurn = -1;          // notes from this turn are new
let freshSeen = true;        // the owner has seen the newest notes
let notesClosedByOwner = false;
let wasWelcome = null;
let savedAt = 0;
let helpOpen = false;
let entryMode = 'story';   // welcome: the business story first (the server's opening question)
const ENTRY = {
  story: { q: 'Tell me about your business.', sub: 'What do you do, and who is it for? A sentence or two is plenty.', starter: '', tip: '', switch: '' },
  change: { q: 'What has changed or needs a decision in your business right now?', sub: 'A rough detail is enough. “I don’t know yet” is a useful answer too.', starter: 'What changed: ', tip: 'What happened, how much is at stake, and when you need to decide.', switch: 'Start with the story of my business instead' },
};
/* The welcome's question. When Rodo already knew what the business does (the team noted it on the invite, or
   the owner's request said so), his opening question is his own, not the usual "what do you do": show that. */
function entry() {
  if (entryMode !== 'story') return ENTRY[entryMode];
  const asked = (S.messages[0]?.content || '').match(/^Hi[^.]*?, I(?:’|')m (?:Rodo|BaseLattice)\.\s*([\s\S]+)$/)?.[1]?.trim() || '';
  return asked && !/what do you do, and who is it for\?/i.test(asked) ? { ...ENTRY.story, q: asked, sub: 'A sentence or two is plenty.', own: true } : ENTRY.story;
}
const LOCK = '<svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true"><rect x="2" y="5.5" width="8" height="5.5" rx="1.2" stroke="currentColor"/><path d="M4 5.5V4a2 2 0 0 1 4 0v1.5" stroke="currentColor"/></svg>';
const CHECK = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
const CLOSE_ICON = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
// Rodo on the welcome screen: the live character (rodo-live.js) over the waving picture.
const WELCOME_RODO = `<div class="iv-rodo" aria-hidden="true"><span class="iv-glow"></span><span class="iv-fig"><span class="rodo-live"><img src="/app/assets/rodo-round.svg" width="640" height="800" alt=""></span></span></div>`;
// Sent answers are saved on the server; an unsent draft lives only in this tab until Send succeeds.
const savedHtml = () => (savedAt && Date.now() - savedAt < 3500 ? `<span class="iv-saved" id="iv-status" role="status">${CHECK}Saved</span>`
  : answerDraft.trim() ? `<span class="iv-priv iv-draft" id="iv-status">${LOCK}Not sent yet</span>`
  : `<span class="iv-priv" id="iv-status">${LOCK}Sent answers saved</span>`);

function notesHtml() {
  const notes = S.notes || [];
  const groups = NOTE_GROUPS.map(([g, label]) => {
    const list = notes.filter(n => n.group === g);
    if (!list.length) return '';
    return `<section class="ng"><h3>${label}</h3><ul>${list.map(n => `<li class="note k-${n.kind}${n.turn === freshTurn ? ' fresh' : ''}">${noteEditing === n.id
      ? `<form data-note-save="${esc(n.id)}"><label class="vh" for="ned">Correct this note</label><textarea id="ned" maxlength="240">${esc(n.text)}</textarea><p class="msg err" data-note-error role="alert" hidden></p><div class="row"><button class="btn sm" type="submit">Save</button><button class="btn sm ghost" type="button" data-note-cancel>Cancel</button><button class="btn sm ghost" type="button" data-note-remove="${esc(n.id)}">Remove</button></div></form>`
      : `<span class="tag">${NOTE_KIND[n.kind] || ''}${n.edited ? ' · corrected by you' : ''}</span><p>${esc(n.text)}</p><div class="note-acts">${S.messages[n.source]?.role === 'user' ? `<button type="button" data-src="${n.source}">See where</button>` : ''}<button type="button" data-note-edit="${esc(n.id)}" ${sending ? 'disabled' : ''}>Correct</button></div>`}</li>`).join('')}</ul></section>`;
  }).join('');
  const insight = S.insight ? `<section class="ng"><h3>Early read</h3><ul><li class="note k-interpretation"><span class="tag">BaseLattice’s read</span><p>${esc(S.insight)}</p></li></ul></section>` : '';
  return insight || groups ? insight + groups : `<p class="notes-empty">Notes appear here as ${Voice.NAME} learns about your business. You can correct anything.</p>`;
}

// Reading position: an earlier message stays put while the owner focuses, edits or opens Notes.
// The thread follows new content only when already within 60px of the end, or after a send.
const FOLLOW_PX = 60;
let threadKeep = null;
const nearEnd = t => t.scrollHeight - t.scrollTop - t.clientHeight <= FOLLOW_PX;
function renderInterview() {
  const oldThread = $('thread');
  threadKeep = oldThread && !oldThread.classList.contains('iv-opening') ? { top: oldThread.scrollTop, follow: nearEnd(oldThread), count: shownMsgs, sending } : null;
  releaseMapFocus(false);
  stepper(1);
  // Welcome until the first answer; then the conversation.
  const welcome = !S.messages.some(m => m.role === 'user');
  const entering = wasWelcome === true && !welcome;
  wasWelcome = welcome;
  if (shownMsgs < 0) shownMsgs = S.messages.length;
  // Messenger-style thread: Rodo on the left with a small round face on the last message of each
  // group, the owner on the right. Every message reads the same, old or new.
  const canType = !sending && S.turnsLeft !== 0;
  const done = S.sections.filter(x => x.status === 'done').length;
  const started = S.sections.filter(x => x.status === 'partial').length;
  const finished = S.ready || S.turnsLeft === 0;
  const lastAi = S.messages.length - 1;
  // Quick replies sit inside Rodo's latest question, like suggested replies. Hidden once the plan is ready.
  const chips = canType && !finished && S.messages[lastAi]?.role === 'assistant' && S.messages.some(m => m.role === 'user')
    ? `<button class="skip-q" id="skip-q" type="button">Skip</button><button class="skip-q" id="unknown-q" type="button"${answerDraft.trim() ? ' disabled' : ''}>I don’t know yet</button>` : '';
  const lastMe = S.messages.map(m => m.role).lastIndexOf('user');
  // WhatsApp-style thread: Rodo on the left, the owner on the right, a tail on the first bubble of each group.
  const msgs = S.messages.map((m, i) => {
    const pop = i >= shownMsgs ? ' pop' : '';
    const tail = S.messages[i - 1]?.role !== m.role ? ' tail' : '';
    const ticks = `<span class="say-meta">${sending && i === lastMe ? `<span class="tick" aria-label="Sent">${TICK1}</span>` : `<span class="tick read" aria-label="Read by ${Voice.NAME}">${TICK2}</span>`}</span>`;
    if (m.role === 'user' && vnMem.get(m.content)) return vnHtml(vnMem.get(m.content), m.content, i, pop + tail, ticks);
    if (m.role === 'user') return `<div class="say me${pop}${tail}${spokenSet().has(m.content) ? ' spoken' : ''}" id="m-${i}"><span class="who vh">You</span>${spokenSet().has(m.content) ? `<span class="say-mic" aria-label="Spoken">${Voice.ICONS.MIC}</span>` : ''}${esc(m.content)}${ticks}</div>`;
    const who = `<span class="who vh">${Voice.NAME}</span>`;
    // Only Rodo's latest message carries the quick replies and a clear Listen button.
    const play = canPlay && i === lastAi ? `<button class="say-play" type="button" data-play="${i}" aria-label="Listen to ${Voice.NAME}">${PLAY_ICON}</button>` : '';
    const extra = i === lastAi && (chips || play) ? `<span class="say-chips${chips ? '' : ' only-play'}">${chips}${play}</span>` : '';
    // The opening "Hi, I'm Rodo." arrives as its own short message, like a new chat.
    const hi = i === 0 && m.content.match(/^(Hi[^.!?]{0,60}?I[’']m (?:Rodo|BaseLattice)[.!])\s+([\s\S]+)$/);
    if (hi) return `<div class="say ai${pop} tail"><p>${who}${esc(hi[1])}</p></div><div class="say ai${pop}" id="m-${i}"><p>${esc(hi[2])}${extra}</p></div>`;
    return `<div class="say ai${pop}${tail}" id="m-${i}"><p>${who}${esc(m.content)}${extra}</p></div>`;
  }).join('');
  shownMsgs = S.messages.length;
  // One slim bar in the flow above the message box, so it never covers the conversation.
  // Before Rodo has the full picture the owner may still create the plan, but the bar says plainly that
  // more answers let him set up more and names what is still open. One tap makes it: no second question
  // (28 Dec 2026: "thin on…" was followed by "that's everything I need").
  // A topic counts as covered once its notes hold a real summary, even before Rodo marks it done (case 02, rows 10, 16).
  const open = S.sections.filter(x => x.status !== 'done' && String(x.summary || '').length < 140).map(x => x.label.charAt(0).toLowerCase() + x.label.slice(1));
  const openList = open.length > 3 ? `${open.slice(0, 3).join(', ')} and ${open.length - 3} more` : open.length > 1 ? `${open.slice(0, -1).join(', ')} and ${open.at(-1)}` : open[0] || '';
  // Back in the chat after "Go back and add more detail": the draft stays, and the new detail goes
  // to Rodo as a revision (the server makes a first plan only once).
  const redo = !!S.framework;
  const early = S.canGenerate && !finished && !redo ? (`<div class="iv-ready is-early">
        <p class="iv-ready-t"><b>Keep going.</b> The more ${Voice.NAME} knows about your business, the more it can set up for you.${openList ? ` It would like to hear more about ${esc(openList)}.` : ''}</p>
        <button class="iv-create iv-magic" id="generate" type="button" ${sending ? 'disabled' : ''}><span class="mg-ico" aria-hidden="true"></span><i class="mg-bar" aria-hidden="true"></i><span class="mg-t">Create my workspace now</span><svg class="mg-chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg></button>
      </div>`) : '';
  const gen = redo ? (S.revisionsLeft ? `<div class="iv-ready">
      <p class="iv-ready-t">Add what was missing, then update your plan. ${Voice.NAME} keeps your draft until then.</p>
      <button class="iv-create iv-magic" id="generate" type="button" ${sending ? 'disabled' : ''}><span class="mg-ico" aria-hidden="true"></span><i class="mg-bar" aria-hidden="true"></i><span class="mg-t">Update my plan (${S.revisionsLeft} left)</span><svg class="mg-chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg></button>
    </div>` : `<p class="msg">No automatic updates remain. Email <a href="mailto:hello@baselattice.com">hello@baselattice.com</a> to discuss the change.</p>`)
    : early || (S.canGenerate ? `<div class="iv-ready${finished ? ' is-done' : ''}">
      <p class="iv-ready-t">${finished ? 'All set. Your workspace is ready to create.' : 'You can create your workspace now, or keep chatting to add detail.'}</p>
      <button class="iv-create iv-magic" id="generate" type="button" ${sending ? 'disabled' : ''}><span class="mg-ico" aria-hidden="true"></span><i class="mg-bar" aria-hidden="true"></i><span class="mg-t">Create my workspace</span><svg class="mg-chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg></button>
    </div>` : S.turnsLeft === 0 ? `<p class="msg">Your sent answers are saved. More business context is needed for a useful workspace, and the question limit has been reached. Keep your link and <a href="mailto:hello@baselattice.com">contact BaseLattice for help</a>.</p>` : '');
  const canVoice = Voice.canListen && canType;
  const name = (S.messages[0]?.content.match(/^(?:Hi|Welcome) ([^,.]+)[,.]/) || [])[1] || '';
  const hello = `<div class="iv-hello">
      ${WELCOME_RODO}
      <p class="iv-hi">Hi${name ? ` ${esc(name)}` : ''}, I’m ${Voice.NAME}.</p>
      <h1 class="iv-q${entry().own ? ' iv-q-own' : ''}">${esc(entry().q)}</h1>
      <p class="iv-sub">${esc(entry().sub)}</p>
    </div>`;
  const placeholder = S.turnsLeft === 0 ? 'Your questions are complete' : 'Message BaseLattice';
  // Quick replies sit above the message box, like suggestion chips. Hidden once the plan is ready.
  // Progress: how much of the business picture Rodo has, so the conversation has a visible end.
  const answered = S.messages.filter(m => m.role === 'user').length;
  const pct = finished ? 100 : Math.min(S.canGenerate ? 95 : 85, Math.max(2, Math.round((done + started * 0.5) / (S.sections.length || 1) * 100)));
  const idleLine = finished ? 'ready to set up' : S.canGenerate ? 'still learning' : welcome ? 'here to set you up' : 'learning your business';
  const newNotes = (S.notes || []).filter(n => n.turn === freshTurn).length;
  // One chat header, like a messenger: Rodo and his status on the left; progress, notes and close on the right.
  const ring = welcome ? '' : `<span class="iv-ring${finished ? ' is-done' : ''}" role="progressbar" aria-label="Interview progress" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}" title="How much ${Voice.NAME} knows about your business"><svg viewBox="0 0 36 36" aria-hidden="true"><circle cx="18" cy="18" r="15.5"/><circle class="on" cx="18" cy="18" r="15.5" stroke-dasharray="${(pct / 100 * 97.4).toFixed(1)} 97.4"/></svg>${finished ? `<span class="vh">100%</span>${CHECK}` : `<span>${pct}%</span>`}</span>`;
  const progress = `<header class="iv-head"><span class="iv-head-ava">${Voice.portrait(40)}</span><div class="iv-head-t"><b>${Voice.NAME}</b><span id="iv-line" data-idle="${idleLine}">${sending ? 'typing…' : idleLine}</span></div>
    <div class="iv-acts">${ring}<button class="iv-act" id="map-open" type="button" aria-controls="chat-side" aria-expanded="${mapPanel}" aria-label="${welcome ? 'Topics' : 'Business notes'}">${NOTES_ICON}${!mapPanel && !freshSeen && newNotes ? `<span class="nb" aria-label="${newNotes} new">+${newNotes}</span>` : ''}</button><button class="iv-act" id="iv-close" type="button" aria-label="Save and exit">${CLOSE_ICON}</button></div></header>`;
  $('nav-tools')?.remove();

  view.innerHTML = `<div class="chat-app iv iv-chat${entering ? ' iv-enter' : ''}${mapPanel ? ' show-map' : ''}" id="chat-app">
    <section class="chat-pane" aria-label="Interview">
      ${progress}
      ${`<div class="thread" id="thread" aria-label="Your conversation"><p class="iv-sys">${LOCK}Private chat with ${Voice.NAME}. Your answers save as you go. Just for this setup chat, leave out customers’ and staff names. You’ll add them in your workspace.</p>${msgs}${sending ? `<div class="say ai pop typing-say${S.messages[S.messages.length - 1]?.role !== 'assistant' ? ' tail' : ''}" role="status" aria-label="${Voice.NAME} is typing"><span class="typing-dots" aria-hidden="true"><i></i><i></i><i></i></span><span class="wait-note" id="wait-note"></span></div>` : ''}</div>`}
      <div class="chat-foot">
        ${gen}
        ${answerNotice ? `<p class="msg discovery-notice" role="status">${esc(answerNotice)}</p>` : ''}
        ${uncertainAnswer ? `<button class="btn sm ghost" id="check-answer" type="button"${checkingAnswer ? ' disabled' : ''}>${checkingAnswer ? 'Checking saved conversation…' : 'Check saved conversation'}</button>` : ''}
        <div id="err" class="msg err" role="alert" hidden></div>
        <form class="composer" id="composer">
          <label for="answer" class="vh">Your answer</label>
          <span class="vh" id="answer-hint">${S.turnsLeft === 0 ? 'Create your workspace from your saved answers.' : 'Leave out names of customers or staff.'}</span>
          <div class="rz">
            <button class="rz-btn rz-plus" id="attach" type="button" aria-label="Add a file: Excel, CSV or text" ${canType ? '' : 'disabled'}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button>
            <input type="file" id="attach-file" accept=".xlsx,.txt,.csv,.tsv,.md,text/plain,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden>
            <textarea id="answer" rows="1" maxlength="3000" placeholder="${placeholder}" aria-describedby="answer-hint" ${canType ? '' : 'disabled'}>${esc(answerDraft)}</textarea>
            <button class="rz-btn rz-go rz-send" type="submit" aria-label="${sending ? 'Sending' : 'Send answer'}" ${canType && answerDraft.trim() ? '' : 'disabled'} ${canVoice && !answerDraft.trim() ? 'hidden' : ''}>${Voice.ICONS.SEND}</button>
            ${canVoice && Voice.langChip ? Voice.langChip() : ''}${canVoice ? `<button class="rz-btn rz-go rz-hold" id="talk" type="button" aria-label="Hold to talk. Release to send. Or tap to start and tap again to send." ${answerDraft.trim() ? 'hidden' : ''}>${Voice.ICONS.MIC}</button>
            <div class="rec" id="rec" hidden><span class="rec-dot" aria-hidden="true"></span><span class="rec-time" id="rec-time">0:00</span><span class="rec-text" id="rec-text" aria-live="polite">Listening…</span><button class="rec-cancel" id="rec-cancel" type="button">‹ Slide to cancel</button></div>
            <span class="rec-lock" id="rec-lock" aria-hidden="true">${LOCK_OPEN}<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 15l6-6 6 6"/></svg></span>` : ''}
          </div>
          ${canVoice && !answered ? `<p class="rz-note">Hold the mic to talk. Your phone’s speech service (Apple or Google) turns it into text; only the text is sent.</p>` : ''}
          ${helpOpen && welcome ? `<p class="iv-tip">${entry().tip}</p>` : ''}
        </form>
      </div>
    </section>
    <aside class="chat-side" id="chat-side" tabindex="-1" aria-label="Business notes">
      <header class="side-head">
        <div><b id="map-heading">Business notes</b><span>What ${Voice.NAME} has understood so far</span></div>
        <button class="icon-btn side-back" id="map-close" type="button" aria-label="Close business notes">${CLOSE_ICON}</button>
      </header>
      <div class="side-body">
        ${notesHtml()}
        <details class="topics" id="topics"${welcome ? ' open' : ''}><summary><span>View all ${S.sections.length} topics</span><span class="tc">${S.sections.filter(s => s.status !== 'empty').length} of ${S.sections.length} have notes</span></summary>${mapHtml()}</details>
      </div>
    </aside>
  </div>`;
  if (mapPanel) freshSeen = true;
  bindInterview();
}

function bindInterview() {
  const box = $('mapbox');
  box.addEventListener('toggle', () => { mapOpen = box.open; box.querySelector('summary .sub:last-child').textContent = mapOpen ? 'Hide summary' : 'See what we have so far'; });
  box.addEventListener('click', e => {
    const ed = e.target.closest('[data-edit]');
    if (ed) { editing = ed.dataset.edit; renderInterview(); $(`ed-${editing}`)?.focus(); }
    if (e.target.closest('[data-cancel]') && e.target.closest('form')?.getAttribute('aria-busy') !== 'true') { editing = null; renderInterview(); }
  });
  box.addEventListener('submit', async e => {
    e.preventDefault();
    if (e.target.getAttribute('aria-busy') === 'true') return;
    const id = e.target.dataset.save;
    const form = e.target, error = form.querySelector('[data-map-error]');
    form.setAttribute('aria-busy', 'true'); form.querySelectorAll('button').forEach(button => { button.disabled = true; }); error.hidden = true;
    try { S = { ...S, ...(await api('/api/session/map', { section: id, summary: $(`ed-${id}`).value })) }; editing = null; renderInterview(); }
    catch (err) { error.textContent = err.message; error.hidden = false; form.setAttribute('aria-busy', 'false'); form.querySelectorAll('button').forEach(button => { button.disabled = false; }); $(`ed-${id}`)?.focus(); }
  });
  $('composer').addEventListener('submit', async e => { e.preventDefault(); send(); });
  $('skip-q')?.addEventListener('click', () => { window.blLog?.('chat_skip', { n: S.answers }); send(true); });
  $('unknown-q')?.addEventListener('click', () => send(false, 'I don’t know yet. Please keep this unknown and help me with the next useful detail.'));
  $('check-answer')?.addEventListener('click', () => checkSavedAnswer());
  // + : a text or CSV file. Its words go into the message box (as on the iPhone), to read and send as the answer.
  $('attach')?.addEventListener('click', () => $('attach-file').click());
  $('attach-file')?.addEventListener('change', async e => {
    const f = e.target.files?.[0]; e.target.value = '';
    if (!f) return;
    const before = answerDraft.trim(), room = 3000 - (before ? before.length + 2 : 0);
    try {
      const got = await fileText(f, room);
      const a = $('answer'); a.value = [before, got.text].filter(Boolean).join('\n\n');
      a.dispatchEvent(new Event('input')); a.focus();
      if (got.note) showErr(got.note);
    } catch (err) { showErr(err.message); }
  });
  const answer = $('answer'), sendBtn = $('composer').querySelector('.rz-send'), talkBtn = $('talk');
  // Past one line the text takes the full width and the buttons move to a row underneath (like ChatGPT).
  const rz = answer.closest('.rz');
  const grow = () => {
    const v = answer.value;
    answer.style.height = 'auto';
    if (!rz.classList.contains('rz-multi') && (answer.scrollHeight > 48 || v.includes('\n'))) rz.classList.add('rz-multi');
    else if (rz.classList.contains('rz-multi') && !v.includes('\n') && v.length < 20) rz.classList.remove('rz-multi');
    answer.style.height = 'auto'; answer.style.height = `${Math.min(answer.scrollHeight, document.body.classList.contains('iv-compact') ? 120 : 168)}px`;
  };
  grow();
  answer.addEventListener('input', e => {
    answerDraft = e.target.value;
    if ($('unknown-q')) $('unknown-q').disabled = Boolean(answerDraft.trim());
    sendBtn.disabled = sending || S.turnsLeft === 0 || !answerDraft.trim();
    if (talkBtn) { talkBtn.hidden = Boolean(answerDraft.trim()); sendBtn.hidden = !answerDraft.trim(); }
    const st = $('iv-status'); if (st && !st.classList.contains('iv-saved') && st.classList.contains('iv-draft') !== Boolean(answerDraft.trim())) st.outerHTML = savedHtml();
    grow();
  });
  // Enter sends on a computer (Shift+Enter for a new line). On a phone Enter adds a line; tap the arrow to send.
  const desktop = matchMedia('(hover: hover) and (pointer: fine)').matches;
  answer.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || e.isComposing) return;
    if (e.metaKey || e.ctrlKey || (desktop && !e.shiftKey)) { e.preventDefault(); send(); }
  });
  $('iv-close').addEventListener('click', () => $('save-exit').click());
  $('map-open').addEventListener('click', () => {
    if (mapPanel) { notesClosedByOwner = true; mapPanel = false; releaseMapFocus(false); renderInterview(); return; }
    mapPanel = true; mapOpen = true; freshSeen = true;
    renderInterview();
    if (mobileMap.matches) syncMapFocus();
  });
  $('map-close').addEventListener('click', () => { notesClosedByOwner = true; mapPanel = false; releaseMapFocus(); syncMapFocus(false); renderInterview(); });
  $('help-start')?.addEventListener('click', () => {
    helpOpen = true;
    if (!answerDraft.trim()) answerDraft = entry().starter;
    renderInterview();
    const a = $('answer'); a.focus(); a.setSelectionRange(a.value.length, a.value.length);
  });
  $('entry-switch')?.addEventListener('click', () => {
    const starter = entry().starter;
    entryMode = entryMode === 'story' ? 'change' : 'story';
    if (answerDraft === starter) answerDraft = helpOpen ? entry().starter : '';
    renderInterview();
    $('answer')?.focus();
  });
  bindNotes();
  $('generate')?.addEventListener('click', e => {
    generate();
  });
  $('dictate')?.addEventListener('click', toggleDictation);
  bindHold(talkBtn);
  vnLoadMissing();
  $('thread')?.addEventListener('click', playReply);
  $('mapbox').open = true;   // the map pane always shows every part
  const t = $('thread');
  if (t) {
    const keep = threadKeep, grew = !keep || keep.count !== S.messages.length || keep.sending !== sending;
    t.scrollTop = !keep || keep.follow || grew ? t.scrollHeight : keep.top;
    answer.addEventListener('focus', () => { [80, 300, 600].forEach(ms => setTimeout(pinThread, ms)); });
  }
  syncMapFocus(mapPanel);
}

/* Notes: see the answer a note came from, correct a note, or remove it. No AI call. */
function bindNotes() {
  const side = $('chat-side');
  side.addEventListener('click', e => {
    const src = e.target.closest('[data-src]'), ed = e.target.closest('[data-note-edit]'), rm = e.target.closest('[data-note-remove]');
    if (src) {
      if (mobileMap.matches) { mapPanel = false; releaseMapFocus(false); syncMapFocus(false); renderInterview(); }
      const el = $(`m-${src.dataset.src}`);
      if (!el) return;
      el.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      el.classList.remove('flash'); void el.offsetWidth; el.classList.add('flash');
    } else if (ed) { noteEditing = ed.dataset.noteEdit; renderInterview(); $('ned')?.focus(); }
    else if (e.target.closest('[data-note-cancel]')) { noteEditing = null; renderInterview(); }
    else if (rm) saveNote(rm.closest('form'), rm.dataset.noteRemove, '');
  });
  side.addEventListener('submit', e => {
    const form = e.target.closest('[data-note-save]');
    if (!form) return;
    e.preventDefault();
    saveNote(form, form.dataset.noteSave, $('ned').value.trim());
  });
}
async function saveNote(form, id, text) {
  if (form.getAttribute('aria-busy') === 'true') return;
  const error = form.querySelector('[data-note-error]');
  form.setAttribute('aria-busy', 'true'); form.querySelectorAll('button').forEach(b => { b.disabled = true; }); error.hidden = true;
  try { S = { ...S, ...(await api('/api/session/note', { id, text })) }; noteEditing = null; renderInterview(); }
  catch (err) { error.textContent = err.message; error.hidden = false; form.setAttribute('aria-busy', 'false'); form.querySelectorAll('button').forEach(b => { b.disabled = false; }); }
}

/* A longer wait reports elapsed time without inventing AI work phases. */
let waitTimer = null;
function startWaitNotes() {
  clearInterval(waitTimer);
  const t0 = Date.now();
  waitTimer = setInterval(() => {
    const el = $('wait-note');
    if (!sending || !el) { clearInterval(waitTimer); return; }
    const s = Date.now() - t0, text = s >= 20000 ? 'Taking a little longer than usual…' : s >= 7000 ? `${Voice.NAME} is thinking…` : '';
    if (el.textContent !== text) el.textContent = text;
  }, 500);
}

function showErr(msg) {
  const el = $('err');
  if (!el) return;
  el.textContent = msg; el.hidden = false;
  if (lastApiStatus === 401) {
    const link = document.createElement('a'); link.href = '/start?invite=1'; link.target = '_blank'; link.rel = 'noopener';
    link.textContent = 'Open invitation access in a new tab'; el.append(document.createElement('br'), link);
  }
}

/* Dictation: speech fills the answer box; the owner reads it and sends as usual. */
let dictating = false;
function toggleDictation() {
  if (dictating) { Voice.stop(); return; }
  const base = answerDraft.trim() ? `${answerDraft.trim()} ` : '';
  const ok = Voice.listen({
    onText: (f, i) => { answerDraft = base + f + (i ? ` ${i}` : ''); const a = $('answer'); if (a) { a.value = answerDraft; a.dispatchEvent(new Event('input')); } },
    onEnd: () => { dictating = false; renderInterview(); $('answer')?.focus(); },
    onError: code => { dictating = false; renderInterview(); showErr(code === 'no-input' ? Voice.HEARD_NOTHING.replace('below', 'your answer') : code === 'not-allowed' || code === 'service-not-allowed' ? 'Allow the microphone for this site to dictate, or type your answer.' : 'Dictation stopped. Please try again or type your answer.'); },
  });
  if (ok) { dictating = true; window.blLog?.('voice_dictate'); renderInterview(); }
}

/* Voice conversation: Rodo reads the question, listens, sends the answer and reads the next question. */
function startTalk() {
  if (sending || S.turnsLeft === 0) return;
  if (dictating) Voice.abort();
  dictating = false;
  window.blLog?.('voice_talk');
  const lastAi = () => [...S.messages].reverse().find(m => m.role === 'assistant')?.content || '';
  Voice.conversation({
    role: 'assistant', title: Voice.NAME,
    intro: lastAi,
    send: async text => {
      if (S.canGenerate && WANTS_PLAN.test(text)) return S.framework ? { text: 'Great. Tap Update my plan and I’ll add this to your draft.', note: 'Your answers are saved.', button: 'Update my plan' } : { text: 'Great. Tap Create my workspace and I’ll set it up.', note: 'Your answers are saved.', button: 'Create my workspace' };
      await send(false, text);
      if (S.turnsLeft === 0 || S.ready) return { text: lastAi(), note: 'Your workspace is ready to create.', button: 'Create my workspace' };
      return lastAi();
    },
    onClose: ({ draft, toType }) => { if (draft) answerDraft = draft; renderInterview(); if (toType && S.canGenerate) generate(); else $('answer')?.focus(); },
  });
}

const SKIP_TEXT = 'I’d rather skip this one.';
const PLAY_ICON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z"/><path d="M15.5 9a4 4 0 0 1 0 6"/><path d="M18 6.5a7.5 7.5 0 0 1 0 11"/></svg><span>Listen</span>';
const LOCK_OPEN = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="11" width="14" height="10" rx="2.2"/><path d="M8 11V7.5a4 4 0 0 1 8 0V11"/></svg>';
const VN_PLAY = '<svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4.5v15l12.5-7.5z"/></svg>';
const VN_PAUSE = '<svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1"/><rect x="14" y="5" width="4" height="14" rx="1"/></svg>';
const TICK1 = '<svg width="16" height="11" viewBox="0 0 16 11" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6l3 3 6.5-7"/></svg>';
const TICK2 = '<svg width="16" height="11" viewBox="0 0 16 11" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 6l3 3 6.5-7M7.5 8.6l.4.4 6.5-7"/></svg>';
const NOTES_ICON = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="3.5" width="14" height="17" rx="2.5"/><path d="M9 8.5h6M9 12h6M9 15.5h3.5"/></svg>';
const STOP_ICON = '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6.5" y="6.5" width="11" height="11" rx="2"/></svg><span>Stop</span>';
const canPlay = Voice.canSpeak || typeof Audio === 'function';
/* Which answers were spoken (shown with a small mic). Kept on this device only. */
const spokenKey = () => `bl-spoken-${S?.id || ''}`;
let spokenCache = null;
function spokenSet() { if (!spokenCache) { try { spokenCache = new Set(JSON.parse(localStorage.getItem(spokenKey()) || '[]')); } catch { spokenCache = new Set(); } } return spokenCache; }
function markSpoken(text) { const set = spokenSet(); set.add(text); try { localStorage.setItem(spokenKey(), JSON.stringify([...set].slice(-60))); } catch { /* private mode */ } }

/* Rodo's status line in the chat header, like a messenger: typing…, listening…, speaking… */
function setLine(text) { const el = $('iv-line'); if (el) el.textContent = text || el.dataset.idle || ''; }

/* Voice messages stay as audio on this device (never uploaded). Rodo receives the words as text. */
const vnMem = new Map();   // message text -> { url, bars, dur } or null when this device has no recording
const canRecord = !!(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);
let vnDb = null;
const vnOpen = () => vnDb ||= new Promise((res, rej) => { const r = indexedDB.open('bl-voice-notes', 1); r.onupgradeneeded = () => r.result.createObjectStore('n'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
async function vnPut(key, val) { try { const db = await vnOpen(); db.transaction('n', 'readwrite').objectStore('n').put(val, key); } catch { /* private mode: kept for this visit only */ } }
async function vnGet(key) { try { const db = await vnOpen(); return await new Promise(res => { const q = db.transaction('n').objectStore('n').get(key); q.onsuccess = () => res(q.result || null); q.onerror = () => res(null); }); } catch { return null; } }
const vnKey = text => `${S?.id || ''}:${text}`;
let vnLoading = false;
async function vnLoadMissing() {
  if (vnLoading || !window.indexedDB) return;
  const need = S.messages.filter(m => m.role === 'user' && spokenSet().has(m.content) && !vnMem.has(m.content));
  if (!need.length) return;
  vnLoading = true; let got = false;
  for (const m of need) { const v = await vnGet(vnKey(m.content)); vnMem.set(m.content, v ? { url: URL.createObjectURL(v.blob), bars: v.bars, dur: v.dur } : null); if (v) got = true; }
  vnLoading = false;
  if (got && !document.querySelector('.rz.recording') && S.status === 'interview') renderInterview();
}
const fmtDur = sec => `${Math.floor(sec / 60)}:${String(Math.round(sec) % 60).padStart(2, '0')}`;
function vnHtml(vn, text, i, pop, ticks = '') {
  return `<div class="say me vn${pop}" id="m-${i}"><span class="who vh">You, voice message</span>
    <span class="vn-ava" aria-hidden="true">${Voice.ICONS.MIC}</span>
    <button class="vn-play" type="button" data-vn="${i}" aria-label="Play your voice message">${VN_PLAY}</button>
    <span class="vn-wave" aria-hidden="true"><b class="vn-dot"></b>${vn.bars.map(h => `<i style="height:${Math.round(16 + h * 84)}%"></i>`).join('')}</span>
    <span class="vn-dur">${fmtDur(vn.dur)}</span>
    <details class="vn-tx"><summary>Show text</summary><p>${esc(text)}</p></details>${ticks}</div>`;
}
const vnAudio = typeof Audio === 'function' ? new Audio() : null;
let vnPlaying = null;
function playVoiceNote(b) {
  const i = Number(b.dataset.vn), vn = vnMem.get(S.messages[i]?.content); if (!vn || !vnAudio) return;
  const stop = () => { vnPlaying = null; document.querySelectorAll('.vn-play.on').forEach(x => { x.classList.remove('on'); x.innerHTML = VN_PLAY; }); document.querySelectorAll('.vn-dot').forEach(x => { x.style.left = ''; }); document.querySelectorAll('.vn-wave i.on').forEach(x => x.classList.remove('on')); };
  if (vnPlaying === i) { vnAudio.pause(); stop(); return; }
  Voice.hush(); stop(); vnPlaying = i; b.classList.add('on'); b.innerHTML = VN_PAUSE;
  const dot = b.parentElement.querySelector('.vn-dot');
  const bars = [...b.parentElement.querySelectorAll('.vn-wave i')];
  vnAudio.ontimeupdate = () => { const d = vnAudio.duration && isFinite(vnAudio.duration) ? vnAudio.duration : vn.dur; const k = Math.floor((vnAudio.currentTime / d) * bars.length); bars.forEach((x, j) => x.classList.toggle('on', j <= k)); if (dot) dot.style.left = `${Math.min(100, vnAudio.currentTime / d * 100)}%`; };
  vnAudio.onended = vnAudio.onerror = stop;
  vnAudio.src = vn.url; vnAudio.play().catch(stop);
}
function resample(levels, n) {
  if (!levels.length) return Array(n).fill(0.15);
  const out = Array.from({ length: n }, (_, k) => { const a = Math.floor(k * levels.length / n), z = Math.max(a + 1, Math.floor((k + 1) * levels.length / n)); return Math.max(...levels.slice(a, z)); });
  const top = Math.max(...out, 0.05); return out.map(v => Math.max(0.08, Math.min(1, v / top)));
}

/* Listen to one of Rodo's replies (nothing plays by itself). */
let playing = null;
function playReply(e) {
  const v = e.target.closest('[data-vn]'); if (v) { playVoiceNote(v); return; }
  const b = e.target.closest('[data-play]'); if (!b) return;
  const i = Number(b.dataset.play), text = S.messages[i]?.content || '';
  const reset = () => { document.querySelectorAll('.say-play.on').forEach(x => { x.classList.remove('on'); x.innerHTML = PLAY_ICON; x.setAttribute('aria-label', `Listen to ${Voice.NAME}`); }); };
  if (playing === i) { playing = null; Voice.hush(); reset(); setLine(); return; }
  Voice.unlock(); reset(); playing = i; setLine('speaking…');
  b.classList.add('on'); b.innerHTML = STOP_ICON; b.setAttribute('aria-label', 'Stop');
  if (Voice.isVoiceMuted()) Voice.setVoiceMuted(false);
  Voice.speak(text, { onEnd: () => { if (playing === i) { playing = null; reset(); setLine(); } } });
}

/* Hold to talk, like a WhatsApp voice note: hold the mic, speak, release to send; slide left to cancel.
   A quick tap starts it instead; tap again to send. The browser's speech service turns speech into text
   and only that text is sent, as an ordinary answer. */
function bindHold(btn) {
  if (!btn) return;
  const rz = btn.closest('.rz'), rec = $('rec'), recText = $('rec-text'), recTime = $('rec-time'), cancelBtn = $('rec-cancel');
  const lockEl = $('rec-lock');
  let cur = null, downAt = 0, x0 = 0, y0 = 0;
  const show = on => { rz.classList.toggle('recording', on); rec.hidden = !on; btn.classList.toggle('on', on); if (!on) { rz.classList.remove('rec-tap', 'rec-locked'); cancelBtn.style.transform = ''; lockEl.style.transform = ''; cancelBtn.textContent = '‹ Slide to cancel'; btn.innerHTML = Voice.ICONS.MIC; btn.setAttribute('aria-label', 'Hold to talk. Release to send. Or tap to start and tap again to send.'); } };
  // Hands free, like WhatsApp: slide up to the lock (or tap once) and the recording keeps going; tap send when done.
  const lockIt = locked => { rz.classList.add('rec-tap'); if (locked) rz.classList.add('rec-locked'); lockEl.style.transform = ''; cancelBtn.style.transform = ''; cancelBtn.textContent = 'Delete'; btn.innerHTML = Voice.ICONS.SEND; btn.setAttribute('aria-label', 'Send voice message'); };
  const tick = () => { if (!cur) return; const sec = Math.floor((Date.now() - cur.t0) / 1000); recTime.textContent = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`; };
  const start = () => {
    if (sending || cur) return false;
    const r = { t0: Date.now(), final: '', interim: '', ended: null, timer: 0 };
    const ok = Voice.listen({
      silenceMs: 0,
      onText: (f, i) => { r.final = f; r.interim = i; const t = `${f} ${i}`.trim(); recText.textContent = !t ? Voice.listeningText() : t.length > 42 ? `…${t.slice(-42)}` : t; },
      onEnd: f => { if (f) r.final = f; r.ended?.(); },
      onError: code => { if (cur === r) cur = null; clearInterval(r.timer); show(false); stopRec(r, false); setLine();
        if (code === 'audio-capture' && r.rec) { try { localStorage.setItem('bl-vn-off', '1'); } catch { /* private mode */ } showErr('Please hold the mic and try again.'); return; } if (code !== 'aborted') showErr(code === 'not-allowed' || code === 'service-not-allowed' ? `Allow the microphone for this site to talk${Voice.iosOther ? ', or open this page in Safari' : ''}. You can also type your message.` : 'The microphone stopped. Try again, or type your message.'); },
    });
    if (!ok) { showErr('Voice is not available in this browser. Please type your message.'); return false; }
    cur = r; r.timer = setInterval(tick, 250); tick(); recText.textContent = Voice.listeningText(); show(true); setLine('listening…');
    startRec(r);
    window.blLog?.('voice_hold');
    return true;
  };
  const finish = sendIt => {
    const r = cur; if (!r) return; cur = null; clearInterval(r.timer);
    setLine();
    if (!sendIt) { Voice.abort(); show(false); stopRec(r, false); return; }
    const recP = stopRec(r, true);
    const said = `${r.final} ${r.interim}`.trim();
    recText.textContent = 'Sending…';
    let done = false;
    const go = () => {
      if (done) return; done = true; show(false);
      const text = (r.final.trim().length >= said.length ? r.final : said).trim();
      if (!text) { showErr(Voice.HEARD_NOTHING.replace('Tap the microphone to try again, or type below.', 'Hold the mic and speak, or type your message.')); return; }
      recP.then(v => {
        if (v) { vnMem.set(text, { url: URL.createObjectURL(v.blob), bars: v.bars, dur: v.dur }); vnPut(vnKey(text), v); }
        markSpoken(text); send(false, text).catch(() => {});
      });
    };
    r.ended = go; Voice.stop(); setTimeout(() => { if (!done) { Voice.abort(); go(); } }, 1500);
  };
  // The recording itself: the microphone stream, a recorder and the loudness for the waveform.
  function startRec(r) {
    let off = false; try { off = localStorage.getItem('bl-vn-off') === '1'; } catch { /* private mode */ }
    if (!canRecord || off) return;
    navigator.mediaDevices.getUserMedia({ audio: true }).then(stream => {
      if (cur !== r) { stream.getTracks().forEach(t => t.stop()); return; }
      const mime = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].find(t => MediaRecorder.isTypeSupported?.(t)) || '';
      const mr = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined), chunks = [];
      mr.ondataavailable = e => { if (e.data.size) chunks.push(e.data); };
      mr.start(250);
      const AC = window.AudioContext || window.webkitAudioContext, levels = [];
      let ac = null, lv = 0;
      try { ac = new AC(); const an = ac.createAnalyser(); an.fftSize = 256; ac.createMediaStreamSource(stream).connect(an); const buf = new Uint8Array(an.fftSize);
        lv = setInterval(() => { an.getByteTimeDomainData(buf); let m = 0; for (const x of buf) m = Math.max(m, Math.abs(x - 128)); levels.push(m / 128); }, 80); } catch { /* waveform optional */ }
      r.rec = { stream, mr, chunks, ac, lv, levels, mime, t0: Date.now() };
    }).catch(() => { /* no recording: the words still go as text */ });
  }
  function stopRec(r, keep) {
    const x = r.rec; r.rec = null; if (!x) return Promise.resolve(null);
    clearInterval(x.lv);
    return new Promise(res => {
      const done = () => { x.stream.getTracks().forEach(t => t.stop()); x.ac?.close?.().catch?.(() => {});
        if (!keep || !x.chunks.length) return res(null);
        res({ blob: new Blob(x.chunks, { type: x.mr.mimeType || x.mime || 'audio/webm' }), bars: resample(x.levels, 34), dur: Math.max(1, (Date.now() - r.t0) / 1000) }); };
      x.mr.onstop = done;
      try { x.mr.stop(); } catch { done(); }
      setTimeout(() => res(null), 2000);
    });
  }
  btn.addEventListener('contextmenu', e => e.preventDefault());
  btn.addEventListener('pointerdown', e => {
    e.preventDefault();
    if (cur && rz.classList.contains('rec-tap')) { finish(true); return; }
    if (!start()) return;
    downAt = Date.now(); x0 = e.clientX; y0 = e.clientY;
    try { btn.setPointerCapture(e.pointerId); } catch { /* not supported */ }
  });
  btn.addEventListener('pointermove', e => {
    if (!cur || rz.classList.contains('rec-tap')) return;
    const dx = Math.min(0, e.clientX - x0), dy = Math.min(0, e.clientY - y0);
    if (-dy > -dx) { cancelBtn.style.transform = ''; lockEl.style.transform = `translateY(${Math.max(dy, -60) * 0.7}px)`; if (dy < -70) { lockIt(true); window.blLog?.('voice_lock'); } return; }
    lockEl.style.transform = '';
    cancelBtn.style.transform = `translateX(${dx * 0.6}px)`;
    if (dx < -90) finish(false);
  });
  btn.addEventListener('pointerup', () => {
    if (!cur || rz.classList.contains('rec-tap')) return;
    if (Date.now() - downAt < 350) { lockIt(false); return; }
    finish(true);
  });
  btn.addEventListener('pointercancel', () => finish(false));
  // Keyboard: Enter or Space starts; pressing again sends.
  btn.addEventListener('click', e => { if (e.detail !== 0) return; if (cur) finish(true); else if (start()) lockIt(false); });
  cancelBtn.addEventListener('click', () => finish(false));
}
const WANTS_PLAN = /^\s*(please\s+)?(create|make|build|generate|draft)\s+(my|the)\s+plan\b|^\s*(i'?m|i am)\s+(done|finished|ready)\b|^\s*(that'?s|thats)\s+(all|it)\b/i;
/* After a lost connection the page checks by itself: when the phone says it is online, when the owner comes back to the
   page, and every few seconds (phones do not always say it). It only reads; an answer is never sent again by itself. */
let recheck = 0;
function recheckSoon(ms = 3000) {
  clearTimeout(recheck);
  if (uncertainAnswer) recheck = setTimeout(async () => { if (!document.hidden && navigator.onLine !== false) await checkSavedAnswer(true); recheckSoon(Math.min(ms * 1.5, 20000)); }, ms);
}
addEventListener('online', () => { if (uncertainAnswer) recheckSoon(300); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && uncertainAnswer) recheckSoon(300); });
async function checkSavedAnswer(quiet = false) {
  if (!uncertainAnswer || checkingAnswer) return;
  checkingAnswer = true;
  const box = $('answer'), typing = document.activeElement === box, caret = [box?.selectionStart, box?.selectionEnd];
  const pending = uncertainAnswer;
  try {
    const latest = await api('/api/session');
    // Phone numbers and emails are hidden when an answer is saved, so the saved words may differ from the typed ones.
    const at = latest.messages.findIndex((message, i) => i >= pending.beforeCount && message.role === 'user' && (message.content === pending.text || /\[(phone|email) hidden\]/.test(message.content)));
    S = { ...S, ...latest };
    if (at >= 0 && latest.messages.slice(at + 1).some(message => message.role === 'assistant')) {
      uncertainAnswer = null;
      if (answerDraft === pending.text) answerDraft = '';
      answerNotice = 'Your answer and reply were already saved. No second request was sent.';
    } else if (at >= 0) {
      answerNotice = 'Your answer was received, but a saved reply is not available yet. Check again before sending another answer.';
    } else {
      uncertainAnswer = null;
      answerNotice = 'You’re back online. Your last answer was not sent: it is still in the box, so press Send.';
    }
    if (S.status === 'interview' && !S.framework) renderInterview(); else render();
    if (typing && $('answer')) { $('answer').focus(); $('answer').setSelectionRange(...caret); }
  } catch (error) { if (!quiet) showErr(error.message); }
  finally {
    checkingAnswer = false;
    if ($('check-answer')) { $('check-answer').disabled = false; $('check-answer').textContent = 'Check saved conversation'; }
  }
}
async function send(skip = false, spoken = null) {
  if (uncertainAnswer) { await checkSavedAnswer(); return; }
  const typed = spoken ?? $('answer').value.trim();
  const text = skip ? SKIP_TEXT : typed;
  // Typing or saying "create my plan" when the plan can be made does what the owner means.
  if (!skip && S.canGenerate && WANTS_PLAN.test(text)) { if (!spoken) { answerDraft = ''; $('answer').value = ''; } generate(); return; }
  if (!text || sending || generating || S.turnsLeft === 0) return;
  if (dictating) { Voice.abort(); dictating = false; }
  const beforeCount = S.messages.length;
  answerNotice = '';
  sending = true;
  if (!skip) answerDraft = '';
  S.messages = [...S.messages, { role: 'user', content: text }];
  renderInterview();
  startWaitNotes();
  try {
    const first = !S.messages.slice(0, -1).some(m => m.role === 'user');
    const route = first && entryMode === 'change' ? { route: 'change' } : {};
    S = { ...S, ...(await api('/api/session/answer', skip ? { skip: true, ...route, now: localNow() } : { text, ...route, now: localNow() })) };
    sending = false; helpOpen = false;
    savedAt = Date.now();
    if (S.turn !== freshTurn) { freshTurn = S.turn; freshSeen = false; }
    if (!mobileMap.matches && !notesClosedByOwner && (S.notes || []).length) mapPanel = true;
    renderInterview();
    if (!spoken) $('answer').focus();   // after a voice message, keep the keyboard closed
    setTimeout(() => { const el = $('iv-status'); if (el && Date.now() - savedAt >= 3400) el.outerHTML = savedHtml(); }, 3600);
  } catch (err) {
    sending = false;
    S.messages = S.messages.slice(0, -1);
    if (!skip) answerDraft = text;
    if (err.network) { uncertainAnswer = { text, beforeCount }; recheckSoon(); }
    renderInterview();
    showErr(err.network ? err.message : skip || spoken ? err.message : `${err.message} Your answer is still in the box, so you can send it again.`);
    $('answer').focus();
    if (spoken) throw err;
  }
}

async function generate() {
  if (sending || generating || !(S.canGenerate || S.framework)) return;
  generating = true;
  $('generate').disabled = true;
  // With a draft already made, the detail added in the chat goes to Rodo as a revision.
  const call = S.framework ? api('/api/session/revise', { feedback: 'Include the details I added in the chat since the last draft.' }) : api('/api/session/generate', {});
  try { S = { ...S, ...(await call) }; generating = false; window.scrollTo(0, 0); render(); }
  catch (err) { generating = false; render(); showErr(err.message); }
}

/* ---------- step 4: the plan ----------
   Read as 7 short parts. A bar at the top fills as each part is read; the watch list opens one
   item at a time; the first workflow is a checklist; each assumption gets a quick yes or no. */
const KINDS = { profit: 'Margin and profit', cash: 'Cash collection', customer: 'Customer', team: 'Team' };
const PARTS = [['glance', 'At a glance'], ['strategy', 'Your strategy'], ['journey', 'Your journey'], ['watch', 'Watch list'], ['numbers', 'Your numbers'], ['start', 'Start here'], ['check', 'Check and confirm']];
let planObserver = null;
let planChipObserver = null;

function currentPilotAccess() {
  const access = S?.access;
  if (!access?.url || !Number.isFinite(Date.parse(access.expiresAt))) return null;
  try {
    const url = new URL(access.url, location.origin);
    if (!['https:', 'http:'].includes(url.protocol) || url.pathname !== '/pilot' || url.username || url.password) return null;
    return { ...access, url: url.href, expires: Date.parse(access.expiresAt) };
  } catch { return null; }
}

function pilotReadyHtml(sheet = false) {
  const access = currentPilotAccess();
  const valid = access && access.expires > Date.now();
  const prepared = !!S.pilot;
  const active = S.pilot?.status === 'active';
  const until = valid ? new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Dubai' }).format(new Date(access.expires)) + ' UAE time' : '';
  const delivery = valid && access.email?.sent
    ? `Check ${access.email.to ? esc(access.email.to) : 'your email'} for your sign-in link.`
    : valid ? 'Email could not be sent. Use your private link below.' : '';
  const steps = S.pilot?.actions?.length || 0, roles = S.pilot?.roles?.length || 0;
  // Bottom-sheet version for the chat: Rodo, one line, one button. Everything else waits under "Details".
  if (sheet) {
    const made = prepared ? `I set up ${steps} first step${steps === 1 ? '' : 's'}${roles ? ` and ${roles} role${roles === 1 ? '' : 's'}` : ''} from your plan.` : 'Set up your workspace to start on the first steps.';
    const sentTo = valid && access.email?.sent ? `Also sent to ${access.email.to ? esc(access.email.to) : 'your email'}. ` : '';
    const note = valid ? `<p class="pr-note">${sentTo}This link works once, until ${esc(until)}. <button class="linkbtn" id="pilot-copy" type="button">Copy link</button></p>`
      : access ? '<p class="pr-note">Your last link has expired. Get a new one to open your workspace.</p>' : '';
    return `<section class="pilot-ready pr-sheet" aria-labelledby="pilot-ready-heading">
    <div class="dk-sheet-in">
      <div class="pr-burst" aria-hidden="true"><span class="pr-hero"><span class="rodo-live"><img src="/app/assets/rodo-round.svg" width="640" height="800" alt=""></span><span class="pr-check"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span></span></div>
      <h2 class="pr-title" id="pilot-ready-heading">${prepared ? 'Your workspace is ready' : 'Your plan is approved'}</h2>
      <p class="pr-sub">${made}</p>
    </div>
    <div class="dk-acts">${valid ? `<a class="dk-go" id="pilot-open" href="${esc(access.url)}">Open my workspace</a>` : `<button class="dk-go" id="pilot-new" type="button">${prepared ? 'Get my sign-in link' : 'Set up my workspace'}</button>`}
      ${note}
      <p class="sub pr-note" id="pilot-copy-status" role="status" hidden></p>
      <div class="msg err" id="pilot-access-error" role="alert" hidden></div>
      <div class="pr-links"><button class="linkbtn" id="dk-see" type="button">See your plan</button><span aria-hidden="true">·</span><button class="linkbtn" id="pr-more-btn" type="button" aria-expanded="false" aria-controls="pr-more">Details</button></div>
      <div class="pr-more" id="pr-more" hidden>
        <dl class="discovery-receipt">
          <div><dt>Agreed</dt><dd>Your business plan, version ${Number(S.framework?.version) || 1}</dd></div>
          <div><dt>Still to check</dt><dd>Dates, who does what, and real results. The plan is based on what you told me, not checked by anyone else.</dd></div>
        </dl>
        ${valid ? '<p><button class="linkbtn" id="pilot-new" type="button">Get a new sign-in link</button></p>' : ''}
        <p>Need help? Email <a href="mailto:hello@baselattice.com">hello@baselattice.com</a>. Advisor support needs a separate yes from us.</p>
      </div>
    </div>
  </section>`;
  }
  return `<section class="pilot-ready card" aria-labelledby="pilot-ready-heading">
    <p class="onboarding-eyebrow">Step 3 · Your workspace</p>
    <h2 id="pilot-ready-heading">${prepared ? 'Your workspace is ready.' : 'Your plan is approved.'}</h2>
    <p>${active ? 'Your approved plan and saved workspace are available.' : 'Your approved plan is saved. Your workspace starts with proposed steps and responsibilities from that plan.'}</p>
    <dl class="discovery-receipt">
      <div><dt>Agreed</dt><dd>Business action plan · version ${Number(S.framework?.version) || 1}</dd></div>
      <div><dt>Prepared</dt><dd>${S.pilot?.actions?.length || 0} proposed workflow steps${S.pilot?.roles?.length ? ` and ${S.pilot.roles.length} role${S.pilot.roles.length === 1 ? '' : 's'}` : ''}</dd></div>
      <div><dt>Still to check</dt><dd>Current dates, named responsibility and real-world results. Plan assumptions come from your review, not independent verification.</dd></div>
    </dl>
    <p class="sub">Open your workspace to review the next step or share what has changed. A prepared step is an intention; its completion is recorded separately.</p>
    ${delivery ? `<p class="pilot-delivery" role="status">${delivery}</p>` : ''}
    ${valid ? `<div class="pilot-ready-actions"><a class="btn" id="pilot-open" href="${esc(access.url)}">Open my workspace</a><button class="btn ghost" id="pilot-copy" type="button">Copy sign-in link</button></div>
      <p class="pilot-access-note">Sign-in links work once and expire after five minutes. This one expires at ${esc(until)}. Your workspace stays saved.</p>
      <button class="linkbtn" id="pilot-new" type="button">Get a new sign-in link</button>`
      : `<div class="pilot-ready-actions"><button class="btn" id="pilot-new" type="button">${prepared ? 'Get sign-in link' : 'Set up my workspace'}</button></div>
      <p class="pilot-access-note">${access ? 'This link has expired. Get a new one to open your saved workspace.' : 'Get a private sign-in link to open your workspace.'}</p>`}
    <p class="pilot-access-note">Advisor support requires separate confirmation. For help, email <a href="mailto:hello@baselattice.com">hello@baselattice.com</a>.</p>
    <p class="sub" id="pilot-copy-status" role="status" hidden></p>
    <div class="msg err" id="pilot-access-error" role="alert" hidden></div>
  </section>`;
}

function refreshPilotCard() {
  const card = document.querySelector('.pilot-ready');
  if (!card) return;
  card.outerHTML = pilotReadyHtml(card.classList.contains('pr-sheet'));
  bindPilotAccess();
}

function bindPilotAccess() {
  clearTimeout(pilotAccessTimer);
  const access = currentPilotAccess();
  if (access && access.expires > Date.now()) {
    pilotAccessTimer = setTimeout(() => {
      if (S?.framework?.confirmed) refreshPilotCard();
    }, access.expires - Date.now() + 50);
  }
  $('dk-see')?.addEventListener('click', () => { fullPlan = true; window.scrollTo(0, 0); render(); });
  $('pr-more-btn')?.addEventListener('click', e => {
    const box = $('pr-more'), open = box.hidden;
    box.hidden = !open; e.currentTarget.setAttribute('aria-expanded', String(open));
    if (open) box.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  });
  $('pilot-new')?.addEventListener('click', async e => {
    if (pilotLinkBusy) return;
    pilotLinkBusy = true;
    const button = e.currentTarget;
    const original = button.textContent;
    button.disabled = true;
    button.textContent = 'Preparing your sign-in link…';
    $('pilot-access-error').hidden = true;
    document.querySelector('.pilot-ready').setAttribute('aria-busy', 'true');
    try {
      S = { ...S, ...(await api('/api/session/pilot-link', {})) };
      refreshPilotCard();
      $('pilot-open')?.focus();
    } catch (err) {
      $('pilot-access-error').textContent = err.message;
      $('pilot-access-error').hidden = false;
      button.disabled = false;
      button.textContent = original;
      document.querySelector('.pilot-ready').setAttribute('aria-busy', 'false');
    } finally { pilotLinkBusy = false; }
  });
  $('pilot-copy')?.addEventListener('click', async () => {
    const current = currentPilotAccess();
    if (!current || current.expires <= Date.now()) { refreshPilotCard(); return; }
    try {
      await navigator.clipboard.writeText(current.url);
      $('pilot-copy-status').textContent = 'Link copied. Keep it private; use it before its expiry.';
      $('pilot-copy-status').hidden = false;
    } catch {
      openDialog(`<h2 id="dlg-h">Copy your sign-in link</h2><p>Keep this link private. It works once; the five-minute expiry still applies.</p><input class="pilot-link-fallback" id="pilot-copy-url" readonly aria-label="Private workspace sign-in link" value="${esc(current.url)}"><div class="row"><button class="btn ghost" type="button" data-close>Done</button></div>`);
      $('pilot-copy-url').select();
    }
  });
}

function renderFullPlan() {
  clearTimeout(pilotAccessTimer);
  stepper(2);
  const f = S.framework?.data;
  if (!f) { S.status = 'interview'; return renderInterview(); }
  const confirmed = S.framework.confirmed;
  const version = S.framework.version;
  const key = S.id ? `bl-plan-read-${S.id}-v${version}` : null;
  let saved = {};
  try { saved = key ? JSON.parse(localStorage.getItem(key) || '{}') : {}; } catch { /* private mode */ }
  saved.read = Array.isArray(saved.read) ? saved.read.filter(id => PARTS.some(([part]) => part === id)) : [];
  saved.steps = Array.isArray(saved.steps) ? saved.steps : [];
  const save = () => { try { if (key) localStorage.setItem(key, JSON.stringify({ read: saved.read, steps: saved.steps })); } catch { /* private mode */ } };
  let reviewChecks = S.review?.version === version ? { ...S.review.checks } : {};
  let reviewPending = false, reviewQueued = false, reviewError = '';

  const findPlay = (sig, i) => f.playbooks.find(p => p.signal.toLowerCase().trim() === sig.name.toLowerCase().trim()) || f.playbooks[i];
  const num = i => String(i + 1).padStart(2, '0');
  const head = (id, i, title, intro) => `<header class="part-h"><span class="part-n">${num(i)}</span><div><h2 id="h-${id}">${title}</h2>${intro ? `<p class="part-intro">${intro}</p>` : ''}</div></header>`;

  const watch = f.signals.map((sig, i) => {
    const p = findPlay(sig, i);
    const hasMsg = p && p.customer_message && !/^no (customer )?message/i.test(p.customer_message.trim());
    return `<details class="watch"${i === 0 ? ' open' : ''}>
      <summary><span class="watch-dot" aria-hidden="true"></span><span class="watch-t"><b>${esc(sig.name)}</b><span>Act when: ${esc(sig.act_when)}</span></span><span class="watch-x" aria-hidden="true"></span></summary>
      <div class="watch-b">
        ${p ? `<div class="do"><p class="k">What to do</p><p class="do-t">${esc(p.next_move)}</p>
          <p class="chips"><span>Who: <b>${esc(p.owner_role)}</b></span><span>By when: <b>${esc(p.due)}</b></span></p></div>` : ''}
        ${hasMsg ? `<div><p class="k">Draft customer message</p><p class="bubble">${esc(p.customer_message)}</p>${p.approved_by ? `<p class="approve">For review by: <b>${esc(p.approved_by.replace(/[()]/g, ' ').replace(/\s+/g, ' ').trim())}</b></p>` : ''}
          <button class="linkbtn copy" type="button" data-copy="${esc(p.customer_message)}">Copy message</button></div>` : ''}
        <details class="play-more"><summary>Why it matters and your limits</summary>
          <ul class="facts">
            <li><span>Watch for</span>${esc(sig.watch_for)}</li>
            <li><span>Why it matters</span>${esc(sig.why_it_matters)}</li>
            ${p ? `<li><span>Your limit</span>${esc(p.guardrail)}</li>
            <li><span>Check again</span>${esc(p.check_again)}</li>
            <li class="good"><span>If it works</span>${esc(p.if_it_works)}</li>
            <li class="bad"><span>If not</span>${esc(p.if_not)}</li>` : ''}
            <li><span>Where you see it</span>${esc(sig.where_to_see_it)}</li>
          </ul>
        </details>
      </div></details>`;
  }).join('');

  const numbers = Object.keys(KINDS).map(k => {
    const m = f.measures.find(x => x.kind === k);
    return m ? `<div class="tile"><p class="k">${KINDS[k]}</p><p class="tile-t">${esc(m.name)}</p><p class="sub">${esc(m.how_to_measure)}</p><p class="tile-s">Starting point: ${esc(m.starting_point)}</p></div>` : '';
  }).join('');

  const checks = f.assumptions.map((a, i) => {
    const v = reviewChecks[i];
    const q = /\?\s*$/.test(a);
    return `<li class="chk ${v === 'right' ? 'ok' : v || ''}"><p>${esc(a)}</p>${confirmed ? '' : `<div class="chk-b" role="group" aria-label="Review assumption ${i + 1}">
      <button type="button" class="ck ${v === 'right' ? 'on' : ''}" data-check="${i}" data-v="right" aria-pressed="${v === 'right'}">${q ? 'Yes' : "That's right"}</button>
      <button type="button" class="ck ${v === 'change' ? 'on' : ''}" data-check="${i}" data-v="change" aria-pressed="${v === 'change'}">${q ? 'No, or not sure' : 'Needs a change'}</button></div>`}</li>`;
  }).join('');

  view.innerHTML = `<div class="fw plan">
    <p class="full-back"><button class="btn sm ghost" id="full-back" type="button">‹ Back to the cards</button></p>
    <nav class="plan-nav" aria-label="Parts of your plan"><div class="plan-nav-in">
      <p class="plan-prog"><span id="read-n">0</span> of ${PARTS.length} parts read</p>
      <div class="plan-bar" aria-hidden="true"><i id="read-bar"></i></div>
      <ol class="plan-chips">${PARTS.map(([id, t], i) => `<li><a href="#p-${id}" data-part="${id}"><span>${num(i)}</span>${t}</a></li>`).join('')}</ol>
    </div></nav>

    <ol class="flow-strip" aria-label="Where you are">
      <li class="done"><span>1</span>Your business story</li>
      <li class="${confirmed ? 'done' : 'now'}"${confirmed ? '' : ' aria-current="step"'}><span>2</span>${confirmed ? 'Action plan approved' : 'Review your action plan'}</li>
      <li class="${confirmed ? 'now' : ''}"${confirmed ? ' aria-current="step"' : ''}><span>3</span>Your workspace</li>
    </ol>

    ${confirmed ? pilotReadyHtml() : `<div class="flow-note">${Voice.portrait(52)}<p><b>${Voice.NAME}</b><br>Prepared from your answers. Review it, make corrections, then approve your plan.</p></div>`}

    <section class="part" id="p-glance" aria-labelledby="h-glance">
      <p class="onboarding-eyebrow">Your business action plan${confirmed ? '' : ` · Draft ${S.framework.version}`}</p>
      <h1 id="h-glance">${esc(f.business_name || S.businessName || 'Your plan')}</h1>
      <p class="lead">${esc(f.one_line)}</p>
      <div class="glance">
        <a class="g-tile" href="#p-strategy"><span class="k">Your edge</span><b>${esc(f.strategy.name)}</b></a>
        <a class="g-tile warn" href="#p-watch"><span class="k">Watch first</span><b>${esc(f.signals[0]?.name || '')}</b></a>
        <a class="g-tile go" href="#p-start"><span class="k">Start with</span><b>${esc(f.first_workflow.name)}</b></a>
      </div>
      <p class="g-money"><span class="k">How you make money</span>${esc(f.how_it_makes_money)}</p>
      ${confirmed ? '' : `<p class="sub">Check that the decisions and assumptions reflect your business. Request changes before approving.${S.status === 'interview' ? ' Use Request changes to include details added since this draft.' : ''}</p>`}
    </section>

    <section class="part" id="p-strategy" aria-labelledby="h-strategy">
      ${head('strategy', 1, 'What makes your business work', 'The choices behind your customer offer, and the risks to review.')}
      <blockquote class="quote">${esc(f.strategy.name)}</blockquote>
      <div class="rows">
        <div class="row"><p class="k">What you offer</p><p>${esc(f.strategy.what_you_offer)}</p></div>
        <div class="row good"><p class="k">Why it wins</p><p>${esc(f.strategy.why_it_wins)}</p></div>
        <div class="row bad"><p class="k">Where it can cost you</p><p>${esc(f.strategy.where_it_can_cost)}</p></div>
      </div>
    </section>

    <section class="part" id="p-journey" aria-labelledby="h-journey">
      ${head('journey', 2, 'See how work moves', 'What each step delivers, and what needs attention.')}
      <ol class="journey">${f.stages.map((st, i) => `<li><span class="j-n">${i + 1}</span><div><b>${esc(st.name)}</b><p class="sub">${esc(st.what_happens)}</p>
        <p class="vr good"><i aria-hidden="true"></i><span class="vh">Value: </span>${esc(st.value_created)}</p><p class="vr bad"><i aria-hidden="true"></i><span class="vh">Watch: </span>${esc(st.risk)}</p></div></li>`).join('')}</ol>
    </section>

    <section class="part" id="p-watch" aria-labelledby="h-watch">
      ${head('watch', 3, 'Be ready when things change', `${f.signals.length} warning signs to review. Open each one for the proposed next step.`)}
      <div class="watches">${watch}</div>
    </section>

    <section class="part" id="p-numbers" aria-labelledby="h-numbers">
      ${head('numbers', 4, 'See what is changing', 'Check each measure and its calculation. Completed actions show progress; they do not prove a financial result.')}
      <div class="tiles">${numbers}</div>
    </section>

    <section class="part" id="p-start" aria-labelledby="h-start">
      ${head('start', 5, 'Start here', esc(f.first_workflow.why_first))}
      <p class="start-name">${esc(f.first_workflow.name)}</p>
      <p class="sub">Review the proposed steps here. Track completed work in your workspace.</p>
      <ol class="todo">${f.first_workflow.steps.map((st, i) => `<li><label><input type="checkbox" data-step="${i}" aria-label="Reviewed step ${i + 1}: ${esc(st)}" ${saved.steps.includes(i) ? 'checked' : ''}><span>${esc(st)}</span></label></li>`).join('')}</ol>
      <h3 class="roles-h">Who does what</h3>
      <ul class="roles">${f.roles.map(r => `<li><b>${esc(r.role)}</b><span>${esc(r.responsibilities)}</span></li>`).join('')}</ul>
    </section>

    <section class="part" id="p-check" aria-labelledby="h-check">
      ${head('check', 6, confirmed ? 'Your assumptions are reviewed' : 'Make the plan yours', confirmed ? '' : 'Check every assumption. Mark anything inaccurate or uncertain as Needs a change, then request the corrections before approving.')}
      ${checks ? `<ul class="checks">${checks}</ul>` : ''}
      <div class="actions">
        ${confirmed ? '' : `<p class="ready" id="ready" aria-live="polite"></p>
        <div class="msg err" id="review-error" role="alert" hidden></div>
        <button class="btn ghost" id="review-retry" type="button" hidden>Retry saving review</button>
        <p class="sub" id="review-support" hidden>No automatic revisions remain. Keep this plan as a draft and email <a href="mailto:hello@baselattice.com">hello@baselattice.com</a> to discuss the correction. Sending an enquiry does not confirm advisor support.</p>
        <button class="btn" id="confirm" type="button">${SPARK}Approve my plan</button>
        <button class="btn ghost" id="revise" type="button" ${S.revisionsLeft ? '' : 'disabled'}>Request changes (${S.revisionsLeft} left)</button>
        <p class="sub next-note">Next, your plan becomes tasks, roles and measures in your workspace. You can edit those records.</p>`}
        <button class="btn ghost" id="print" type="button">Print or save as PDF</button>
      </div>
      <div id="err" class="msg err" role="alert" hidden style="margin-top:14px"></div>
      <div class="danger-zone"><a class="linkbtn" href="/api/session/export">Download my data</a><button class="linkbtn" id="del" type="button">Delete onboarding and workspace</button></div>
    </section>
  </div>`;

  const planEl = view.querySelector('.plan');
  const current = () => planEl.isConnected && S.framework?.version === version;
  let reviewReload = false;
  const canConfirm = () => !reviewPending && !reviewError && f.assumptions.every((_, i) => reviewChecks[i] === 'right');

  /* Reading is local to this device; assumption choices are saved with the plan version. */
  const ready = () => {
    const el = $('ready');
    if (!el) return;
    const change = f.assumptions.filter((_, i) => reviewChecks[i] === 'change').length;
    const open = f.assumptions.filter((_, i) => !['right', 'change'].includes(reviewChecks[i])).length;
    el.textContent = reviewPending ? 'Saving your assumption review…'
      : reviewError ? 'Your latest review has not been saved. Resolve this before approving.'
      : change ? `${change} assumption${change === 1 ? ' needs' : 's need'} a correction. Request the changes together before approving.`
      : open ? `Review ${open} remaining assumption${open === 1 ? '' : 's'} before approving.`
      : 'Your assumptions are reviewed and saved. Approve when the plan accurately reflects your business.';
    $('confirm').disabled = !canConfirm();
    $('revise').disabled = !S.revisionsLeft || reviewPending;
    $('review-error').textContent = reviewError;
    $('review-error').hidden = !reviewError;
    $('review-retry').hidden = !reviewError;
    $('review-retry').disabled = reviewPending;
    $('review-retry').textContent = reviewReload ? 'Reload the latest plan' : 'Retry saving review';
    $('review-support').hidden = !change || Boolean(S.revisionsLeft);
  };
  const flushReview = async () => {
    if (confirmed || reviewPending) return;
    reviewPending = true; ready();
    try {
      while (reviewQueued && current()) {
        reviewQueued = false;
        const checks = { ...reviewChecks };
        try {
          const result = await api('/api/session/review', { version, checks });
          if (!current()) return;
          S.review = result.review;
          reviewError = ''; reviewReload = false;
        } catch (error) {
          if (!current()) return;
          reviewError = error.message; reviewReload = error.status === 409; reviewQueued = false;
          break;
        }
      }
    } finally { if (current()) { reviewPending = false; ready(); } }
  };
  const markRead = id => {
    if (!current()) return;
    if (!saved.read.includes(id)) { saved.read.push(id); save(); }
    $('read-n').textContent = saved.read.length;
    $('read-bar').style.width = `${(saved.read.length / PARTS.length) * 100}%`;
    view.querySelector(`[data-part="${id}"]`)?.classList.add('done');
    ready();
  };
  saved.read.slice().forEach(markRead);
  markRead('glance');
  planObserver?.disconnect();
  planObserver = new IntersectionObserver(entries => entries.forEach(e => {
    if (e.isIntersecting) markRead(e.target.dataset.end);
  }), { rootMargin: '0px 0px -10% 0px' });
  PARTS.forEach(([id]) => {
    const end = document.createElement('span');
    end.className = 'part-end'; end.dataset.end = id;
    const sec = $(`p-${id}`), actions = sec.querySelector('.actions');
    if (actions) sec.insertBefore(end, actions); else sec.appendChild(end);
    planObserver.observe(end);
  });
  planChipObserver?.disconnect();
  planChipObserver = new IntersectionObserver(entries => entries.forEach(e => {
    if (!current() || !e.isIntersecting) return;
    view.querySelectorAll('.plan-chips a').forEach(a => a.classList.toggle('now', a.dataset.part === e.target.id.slice(2)));
    const now = view.querySelector('.plan-chips a.now'), row = view.querySelector('.plan-chips');
    if (now && row) row.scrollTo({ left: now.parentElement.offsetLeft - 8, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }), { rootMargin: '-30% 0px -60% 0px' });
  PARTS.forEach(([id]) => planChipObserver.observe($(`p-${id}`)));

  /* interactions */
  planEl.addEventListener('change', e => {
    const i = e.target.dataset?.step;
    if (i === undefined) return;
    const n = Number(i);
    saved.steps = e.target.checked ? [...new Set([...saved.steps, n])] : saved.steps.filter(x => x !== n);
    save();
  });
  planEl.addEventListener('click', async e => {
    const c = e.target.closest('[data-check]');
    if (c) {
      const i = c.dataset.check, v = c.dataset.v;
      reviewChecks[i] = v; reviewError = ''; reviewReload = false; reviewQueued = true;
      const li = c.closest('.chk');
      li.className = `chk ${v === 'right' ? 'ok' : 'change'}`;
      li.querySelectorAll(".ck").forEach(b => { const on = b.dataset.v === v; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
      ready();
      flushReview();
      return;
    }
    const cp = e.target.closest('.copy');
    if (cp) {
      try { await navigator.clipboard.writeText(cp.dataset.copy); cp.textContent = 'Copied'; setTimeout(() => { cp.textContent = 'Copy message'; }, 2000); } catch { /* no clipboard */ }
    }
  });

  $('confirm')?.addEventListener('click', async e => {
    const button = e.currentTarget;
    if (button.disabled || !canConfirm()) { ready(); return; }
    button.disabled = true;
    const building = showBuilding();
    try { S = { ...S, ...(await api('/api/session/confirm', {})) }; }
    catch (err) { building.remove(); showErr(err.message); button.disabled = false; ready(); return; }
    building.status('Your plan is approved. Preparing your workspace sign-in…');
    // Prepare the workspace straight away, so the next step is one tap.
    let linkError = '';
    try { S = { ...S, ...(await api('/api/session/pilot-link', {})) }; } catch (err) { linkError = err.message; }
    await building.done();
    window.scrollTo(0, 0); render();
    if (linkError) { const el = $('pilot-access-error'); if (el) { el.textContent = linkError; el.hidden = false; } }
  });
  $('review-retry')?.addEventListener('click', async () => {
    if (reviewPending) return;
    if (reviewReload) {
      reviewPending = true; ready();
      try { S = { ...S, ...(await api('/api/session')) }; render(); }
      catch (error) { reviewError = error.message; }
      finally { if (current()) { reviewPending = false; ready(); } }
    } else { reviewError = ''; reviewQueued = true; flushReview(); }
  });
  $('revise')?.addEventListener('click', () => {
    if (reviewPending) return;
    const changes = f.assumptions.flatMap((text, i) => reviewChecks[i] === 'change' ? [`Assumption ${i + 1}: ${text.slice(0, 240)}\nCorrection: `] : []);
    reviseDialog(changes.join('\n\n'));
  });
  $('print').addEventListener('click', () => window.print());
  $('del').addEventListener('click', deleteDialog);
  $('full-back').addEventListener('click', () => { fullPlan = false; window.scrollTo(0, 0); render(); });
  ready();
  if (confirmed) bindPilotAccess();
}

/* ---------- the plan, one card at a time ----------
   Rodo shows one thing, the owner answers, then the next. Every assumption is its own quick check.
   The last card approves the plan or sends the corrections. The full page stays one tap away. */
let fullPlan = false, deckAt = null, deckKeyFor = '';
const LOOK_ICON = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
const PEN_ICON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>';
const DK_ICONS = {
  look: '<path d="M4 20V9l8-5 8 5v11"/><path d="M9 20v-6h6v6"/>',
  win: '<path d="M8 4h8v5a4 4 0 0 1-8 0z"/><path d="M8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8.5 20h7"/>',
  flow: '<circle cx="5" cy="12" r="2"/><circle cx="19" cy="12" r="2"/><circle cx="12" cy="5" r="2"/><path d="M6.5 10.5L10.5 6.5M13.5 6.5l4 4"/>',
  watch: '<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17v.5"/>',
  numbers: '<path d="M4 20V10M10 20V4M16 20v-7M21 20H3"/>',
  start: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
  check: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.7.3-1 .9-1 1.7M12 17v.5"/>',
  final: '<path d="M12 3l2.5 5.5L20 9l-4 4 1 6-5-3-5 3 1-6-4-4 5.5-.5z"/>',
};
const dkIcon = k => `<span class="dk-ico" aria-hidden="true"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${DK_ICONS[k]}</svg></span>`;
const MORE_ICON = '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.9"/><circle cx="12" cy="12" r="1.9"/><circle cx="19" cy="12" r="1.9"/></svg>';
function deckHead(line) {
  return `<header class="iv-head dk-head"><span class="iv-head-ava">${Voice.portrait(40)}</span><div class="iv-head-t"><b>${Voice.NAME}</b><span>${esc(line)}</span></div>
    <div class="iv-acts"><button class="iv-act" id="dk-more" type="button" aria-haspopup="true" aria-expanded="false" aria-label="More options">${MORE_ICON}</button><button class="iv-act" id="dk-close" type="button" aria-label="Save and exit">${CLOSE_ICON}</button></div>
    <div class="dk-menu" id="dk-menu" role="menu" hidden>
      ${S.framework ? '<button type="button" role="menuitem" data-menu="full">See the full plan</button><button type="button" role="menuitem" data-menu="print">Print or save as PDF</button>' : ''}
      <a role="menuitem" href="/api/session/export">Download my data</a>
      <button type="button" role="menuitem" data-menu="delete" class="dk-danger">Delete my plan and workspace</button>
    </div></header>`;
}
function bindDeckHead() {
  const menu = $('dk-menu'), more = $('dk-more');
  const close = () => { menu.hidden = true; more.setAttribute('aria-expanded', 'false'); };
  more.addEventListener('click', e => { e.stopPropagation(); menu.hidden = !menu.hidden; more.setAttribute('aria-expanded', String(!menu.hidden)); });
  document.addEventListener('click', e => { if (!e.target.closest?.('#dk-menu')) close(); }, { once: true, capture: false });
  menu.addEventListener('click', e => {
    const m = e.target.closest('[data-menu]')?.dataset.menu; if (!m) return; close();
    if (m === 'full' || m === 'print') { fullPlan = true; window.scrollTo(0, 0); render(); if (m === 'print') setTimeout(() => window.print(), 300); }
    if (m === 'delete') deleteDialog();
  });
  $('dk-close').addEventListener('click', () => $('save-exit').click());
}

function renderFramework() {
  if (fullPlan) return renderFullPlan();
  clearTimeout(pilotAccessTimer);
  stepper(2);
  const f = S.framework?.data;
  if (!f) { S.status = 'interview'; return renderInterview(); }
  document.body.classList.add('deck-mode');
  const confirmed = S.framework.confirmed;
  const version = S.framework.version;
  const deckKey = `bl-deck-${S.id}-v${version}`;
  let steps = [];
  try { steps = JSON.parse(localStorage.getItem(`bl-plan-read-${S.id}-v${version}`) || '{}').steps || []; } catch { /* private mode */ }
  if (deckKeyFor !== deckKey) { deckKeyFor = deckKey; try { deckAt = Number(localStorage.getItem(deckKey)) || 0; } catch { deckAt = 0; } }
  let checks = S.review?.version === version ? { ...S.review.checks } : {};
  let pending = false, queued = false, reviewError = '';

  if (confirmed) {
    view.innerHTML = `<div class="deck dk-chat iv">${deckHead('plan approved')}<div class="dk-thread" id="dk-thread"><div class="say ai tail dk-say"><div class="dk-b"><span class="dk-t">Done. Your plan is approved, and I’ve set up your workspace with the first steps.</span></div></div>
</div>
      <section class="dk-sheet dk-in dk-ready" aria-label="Your workspace">${pilotReadyHtml(true)}</section></div>`;
    bindDeckHead(); bindPilotAccess();
    return;
  }

  const findPlay = (sig, i) => f.playbooks.find(p => p.signal.toLowerCase().trim() === sig.name.toLowerCase().trim()) || f.playbooks[i];
  const more = (label, html) => html ? `<details class="dk-more"><summary>${label}</summary>${html}</details>` : '';
  const list = items => `<ul class="dk-list">${items.join('')}</ul>`;
  const item = (title, sub, extra = '') => `<li><b>${esc(title)}</b>${sub ? `<span>${esc(sub)}</span>` : ''}${extra}</li>`;
  const cards = [
    { kind: 'look', ico: 'look', label: 'Your business', say: 'First, your business in one line.', title: f.business_name || S.businessName || 'Your business',
      body: `<p class="dk-lead">${esc(f.one_line)}</p>${list([item('How you make money', f.how_it_makes_money)])}` },
    ...(S.changes && !confirmed ? [{ kind: 'look', ico: 'check', label: `What changed since draft ${S.changes.from}`, say: 'Here is what I changed after your corrections.', title: S.changes.parts.length ? `${S.changes.parts.length} part${S.changes.parts.length === 1 ? '' : 's'} changed` : 'Only my guesses changed',
      body: list([...S.changes.parts.map(p => item(p, 'Updated from your corrections')), ...S.changes.newGuesses.map(g => item('New guess to check', g)), ...(S.changes.dropped ? [item(`${S.changes.dropped} earlier guess${S.changes.dropped === 1 ? '' : 'es'} removed`, '')] : [])]) + '<p class="dk-meta">Guesses you already confirmed, and that did not change, stay confirmed.</p>' }] : []),
    ...(f.priorities && (f.priorities.now.length || f.priorities.outcomes.length || f.priorities.long_term.length) ? [{ kind: 'look', ico: 'start', label: 'Your priorities', say: 'This is what you told me matters most, now and later.', title: 'What matters most',
      body: list([...f.priorities.now.map(x => item('Fix first', x)), ...f.priorities.outcomes.map(x => item('Success looks like', x)), ...f.priorities.long_term.map(x => item('Longer term', x))]) }] : []),
    { kind: 'look', ico: 'win', label: 'Why customers pick you', say: 'This is why I think customers pick you.', title: f.strategy.name,
      body: `<p class="dk-lead">${esc(f.strategy.what_you_offer)}</p>${more('Why it works, and where it can cost you', list([item('Why it works', f.strategy.why_it_wins), item('Where it can cost you', f.strategy.where_it_can_cost)]))}` },
    { kind: 'look', ico: 'flow', label: 'How a job runs', say: 'This is how a job runs, from start to finish.', title: `${f.stages.length} steps, start to finish`,
      body: `<ol class="dk-list dk-num">${f.stages.map(st => `<li><b>${esc(st.name)}</b><span>${esc(st.what_happens)}</span></li>`).join('')}</ol>` },
    { kind: 'look', ico: 'watch', label: 'Warning signs', say: 'These are the warning signs I’ll help you watch.', title: f.signals.length === 1 ? 'One thing to watch' : `${f.signals.length} things to watch`,
      body: list(f.signals.map((sig, i) => { const p = findPlay(sig, i); return item(sig.name, `Act if: ${sig.act_when}`, p ? more('What to do', `<p>${esc(p.next_move)}</p><p class="dk-meta">${esc(p.owner_role)} · ${esc(p.due)}</p>`) : ''); })) },
    { kind: 'look', ico: 'numbers', label: 'Your numbers', say: 'These are the numbers worth checking.', title: 'Numbers to keep an eye on',
      body: list(f.measures.map(m => item(m.name, m.how_to_measure))) },
    { kind: 'look', ico: 'start', label: 'Where to start', say: 'This is where I’d start. Tick each step when it’s done.', title: f.first_workflow.name,
      body: `<p class="dk-lead">${esc(f.first_workflow.why_first)}</p><ul class="dk-list dk-todo">${f.first_workflow.steps.map((st, i) => `<li><label><input type="checkbox" data-step="${i}" ${steps.includes(i) ? 'checked' : ''}><span>${esc(st)}</span></label></li>`).join('')}</ul>${more('Who does what', list(f.roles.map(r => item(r.role, r.responsibilities))))}` },
    ...f.assumptions.map((a, i) => ({ kind: 'check', ico: 'check', i, label: `My guess ${i + 1} of ${f.assumptions.length}`, title: /\?\s*$/.test(a) ? a : 'Is this right?', body: /\?\s*$/.test(a) ? '' : `<p class="dk-quote">${esc(a)}</p>` })),
    { kind: 'final', ico: 'final', label: 'Last step', title: 'Approve your plan' },
  ];
  const last = cards.length - 1;
  // Notes the owner types or says stay on this device until they send them to Rodo.
  const notesKey = `${deckKey}-notes`, seenKey = `${deckKey}-seen`;
  let notes = {}, seen = [];
  try { notes = JSON.parse(localStorage.getItem(notesKey) || '{}'); seen = JSON.parse(localStorage.getItem(seenKey) || '[]'); } catch { /* private mode */ }
  const saveNotes = () => { try { localStorage.setItem(notesKey, JSON.stringify(notes)); localStorage.setItem(seenKey, JSON.stringify(seen)); } catch { /* private mode */ } };
  let draft = '', thinking = false, sheetOpen = true, menuOpen = false, sheetShown = -1;
  const answered = k => { const x = cards[k]; return x.kind === 'check' ? ['right', 'change'].includes(checks[x.i]) : x.kind === 'look' ? seen.includes(k) || !!notes[k] : false; };
  const nextOpen = k => { for (let j = k + 1; j < last; j++) if (!answered(j)) return j; return last; };
  deckAt = Math.max(0, Math.min(deckAt, last));
  const feedback = () => cards.flatMap((x, k) => {
    if (x.kind === 'look' && notes[k]) return [`About “${x.title}”: ${notes[k]}`];
    if (x.kind === 'final' && notes[k]) return [`Also: ${notes[k]}`];
    if (x.kind === 'check' && checks[x.i] === 'change') return [`${f.assumptions[x.i].slice(0, 240)}\nCorrection: ${notes[k] || ''}`];
    return [];
  }).join('\n\n');
  const TICKS = '<span class="say-meta"><span class="tick read" aria-label="Sent">' + TICK2 + '</span></span>';

  const rodo = (text, attach = '', extra = '', id = '') => `<div class="say ai tail dk-say"${id ? ` id="${id}"` : ''}><div class="dk-b"><span class="who vh">${Voice.NAME}</span><span class="dk-t">${text}</span>${attach}${extra}</div></div>`;
  const me = (text, k) => `<div class="say me tail${k === undefined ? '' : ' dk-reply'}">${text}${k === undefined ? '' : `<button class="dk-edit" type="button" data-goto="${k}">Change</button>`}${TICKS}</div>`;
  const mini = (c, k) => `<button class="dk-mini${k === deckAt ? ' is-now' : ''}" type="button" ${k === deckAt ? 'data-open' : `data-goto="${k}"`}>${dkIcon(c.ico)}<span><small>${esc(c.label)}</small><b>${esc(c.kind === 'check' ? f.assumptions[c.i] : c.title)}</b></span><i aria-hidden="true">›</i></button>`;
  const cardHtml = (c, k) => `<div class="dk-attach dk-${c.kind}"><div class="dk-top">${dkIcon(c.ico)}<p class="dk-label">${esc(c.label)}</p><span class="dk-count">${k + 1}/${cards.length}</span></div>
    <h2 class="dk-title">${esc(c.title)}</h2>${c.body || ''}</div>`;

  const draw = () => {
    try { localStorage.setItem(deckKey, String(deckAt)); } catch { /* private mode */ }
    const open = f.assumptions.map((_, i) => i).filter(i => !['right', 'change'].includes(checks[i]));
    const cardNotes = cards.map((x, k) => (x.kind !== 'check' && notes[k] ? k : -1)).filter(k => k >= 0);
    const changes = f.assumptions.map((_, i) => i).filter(i => checks[i] === 'change');
    const nChanges = changes.length + cardNotes.length;
    const canApprove = !pending && !reviewError && !open.length && !nChanges;
    const earlier = S.messages?.length ? `<details class="dk-earlier"><summary>Show our earlier chat (${S.messages.length} messages)</summary>${S.messages.map(m => m.role === 'user' ? `<div class="say me">${esc(m.content)}</div>` : `<div class="say ai"><p>${esc(m.content)}</p></div>`).join('')}</details>` : '';
    let sheet = null;
    let thread = `${earlier}${rodo(`Your plan is ready. Let’s go through it together, one part at a time.`)}${rodo(`For each part, tap <b>Yes</b> if I got it right, or <b>No</b> and tell me what to change. Nothing is final until you approve it at the end.`)}`;
    for (let k = 0; k <= deckAt; k++) {
      const c = cards[k], now = k === deckAt;
      if (c.kind === 'final') {
        const rows = [
          ...cardNotes.map(j => `<li class="chg"><button type="button" data-goto="${j}"><i aria-hidden="true">${PEN_ICON}</i><span><b>${j === last ? 'Also' : esc(cards[j].label)}</b> ${esc(notes[j])}</span></button></li>`),
          ...f.assumptions.map((a, i) => { const j = cards.findIndex(x => x.i === i); return `<li class="${checks[i] === 'right' ? 'ok' : checks[i] === 'change' ? 'chg' : 'open'}"><button type="button" data-goto="${j}"><i aria-hidden="true">${checks[i] === 'right' ? LOOK_ICON : checks[i] === 'change' ? PEN_ICON : ''}</i><span>${esc(a)}${checks[i] === 'change' && notes[j] ? `<em>${esc(notes[j])}</em>` : ''}</span></button></li>`; }),
        ];
        const line = pending ? 'Saving your answers…' : reviewError ? esc(reviewError) : open.length ? `Nearly there. ${open.length === 1 ? 'One guess' : `${open.length} guesses`} still to check.` : nChanges ? `Thanks. I’ve noted ${nChanges} change${nChanges === 1 ? '' : 's'}. Send ${nChanges === 1 ? 'it' : 'them'} and I’ll update your plan, then you approve it.` : 'That’s everything. Happy with your plan? When you approve it, I’ll set up your workspace with your first steps.';
        const btn = open.length ? `<button class="dk-go" type="button" data-goto="${cards.findIndex(x => x.i === open[0])}">Check the next guess</button>`
          : nChanges ? (S.revisionsLeft ? `<button class="dk-go" type="button" id="revise">${PEN_ICON}Send changes to ${Voice.NAME}</button>` : `<span class="dk-note">No automatic updates remain. Email <a href="mailto:hello@baselattice.com">hello@baselattice.com</a> to discuss the change.</span>`)
          : `<button class="dk-go${canApprove ? ' dk-magic' : ''}" type="button" id="confirm" ${canApprove ? '' : 'disabled'}>${canApprove ? `<span class="mg-ico" aria-hidden="true">🎉</span><i class="mg-bar" aria-hidden="true"></i><span class="mg-t">Approve my plan</span><svg class="mg-chev" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>` : `${SPARK}Approve my plan`}</button>`;
        thread += rodo(line, '', '', 'dk-now');
        const back = S.status === 'framework' && S.revisionsLeft ? `<button class="linkbtn dk-back" id="add-detail" type="button">Go back and add more detail</button>` : '';
        sheet = { body: `<div class="dk-attach dk-final"><div class="dk-top">${dkIcon('final')}<p class="dk-label">Last step</p><span class="dk-count">${k + 1}/${cards.length}</span></div><h2 class="dk-title">${canApprove ? 'Approve your plan' : open.length ? 'A few guesses left to check' : 'Your changes'}</h2>${canApprove ? `<ol class="dk-next" aria-label="What happens next"><li><b>1</b><span>I turn your plan into first steps and who does them.</span></li><li><b>2</b><span>Your workspace opens, ready to use.</span></li></ol>` : ''}${rows.length ? `<p class="dk-sub">${canApprove ? 'You told me these are right' : 'Your answers'}</p><ul class="dk-list dk-ticks">${rows.join('')}</ul>` : ''}${back}</div>`, main: btn };
        continue;
      }
      const say = c.kind === 'check' ? (c.i === 0 ? 'Now a few things I had to guess. Are they right?' : 'Next guess. Is this right?') : c.say || '';
      const v = c.kind === 'check' ? checks[c.i] : null;
      thread += rodo(esc(say), mini(c, k), '', now ? 'dk-now' : '');
      if (now) {
        const body = c.kind === 'check' ? `<div class="dk-attach dk-check"><div class="dk-top">${dkIcon('check')}<p class="dk-label">${esc(c.label)}</p><span class="dk-count">${k + 1}/${cards.length}</span></div><h2 class="dk-title">${esc(f.assumptions[c.i])}</h2><p class="dk-lead">I guessed this. Is it true for your business?</p></div>` : cardHtml(c, k);
        const yours = notes[k] ? `<div class="dk-yours"><p><b>Your change</b>${esc(notes[k])}</p><button class="linkbtn" type="button" data-undo>Remove</button></div>` : '';
        const no = S.revisionsLeft ? `<button class="dk-no" type="button" data-change>No, change it</button>` : '';
        const main = notes[k] || v === 'change' ? `<button class="dk-go dk-yes" type="button" data-next>Next</button>`
          : c.kind === 'look' ? `${no}<button class="dk-go dk-yes" type="button" data-next>${LOOK_ICON}Yes, that’s right</button>`
          : `${no}<button class="dk-go dk-yes" type="button" data-check="${c.i}" data-v="right">${LOOK_ICON}Yes, that’s right</button>`;
        sheet = { body: body + yours, main };
      }
      if (notes[k]) thread += me(`${esc(notes[k])}`, now ? undefined : k);
      else if (!now && c.kind === 'look') thread += me(`${LOOK_ICON} Yes, that’s right`, k);
      else if (!now && v === 'right') thread += me(`${LOOK_ICON} Yes, that’s right`, k);
      else if (!now && v === 'change') thread += me('Needs a change', k);
    }
    if (thinking) thread += `<div class="say ai tail typing-say" role="status" aria-label="${Voice.NAME} is typing"><span class="typing-dots" aria-hidden="true"><i></i><i></i><i></i></span></div>`;
    const c = cards[deckAt];
    const canTalk = Voice.canListen && S.revisionsLeft;
    const composer = !S.revisionsLeft ? '' : `<form class="dk-comp" id="dk-comp">
        <label class="vh" for="dk-say">Message ${Voice.NAME}</label>
        <textarea id="dk-say" rows="1" maxlength="600" placeholder="${c.kind === 'final' ? `Anything else to change?` : `Or type what to change`}">${esc(draft)}</textarea>
        <button class="rz-btn rz-go dk-send" type="submit" aria-label="Send" ${draft.trim() || !canTalk ? '' : 'hidden'}>${Voice.ICONS.SEND}</button>
        ${canTalk && Voice.langChip ? Voice.langChip() : ''}${canTalk ? `<button class="rz-btn rz-go rz-hold dk-mic" id="dk-mic" type="button" aria-label="Hold to talk, release to send" ${draft.trim() ? 'hidden' : ''}>${Voice.ICONS.MIC}</button>` : ''}
        <div class="rec dk-rec" id="dk-rec" hidden><span class="rec-dot" aria-hidden="true"></span><span class="rec-text" id="dk-rec-text" aria-live="polite">Listening…</span></div>
      </form>`;
    const showSheet = sheet && sheetOpen && !thinking;
    const anim = showSheet && sheetShown !== deckAt; if (showSheet) sheetShown = deckAt;
    const sheetHtml = !showSheet ? '' : `<section class="dk-sheet${anim ? ' dk-in' : ''}" id="dk-sheet" aria-label="Part ${deckAt + 1} of your plan">
        <div class="dk-sheet-in">${sheet.body}</div>
        <div class="dk-acts">${sheet.main}</div>
      </section>`;
    const line = thinking ? 'typing…' : c.kind === 'final' ? (canApprove ? 'ready when you are' : 'checking your plan · last step') : `checking your plan · ${deckAt + 1} of ${cards.length}`;
    view.innerHTML = `<div class="deck dk-chat iv">
      ${deckHead(line)}
      <div class="dk-prog" role="progressbar" aria-label="Your plan" aria-valuemin="0" aria-valuemax="${cards.length}" aria-valuenow="${deckAt + 1}"><i style="width:${((deckAt + 1) / cards.length) * 100}%"></i></div>
      <div class="dk-thread" id="dk-thread">${thread}</div>
      ${sheetHtml}
      <div class="dk-foot">${composer}</div>
      <div id="err" class="msg err" role="alert" hidden></div>
    </div>`;
    bindDeckHead();
    bindComposer();
    const th = $('dk-thread');
    if (th) th.scrollTop = th.scrollHeight;
  };
  // Rodo "types" for a moment before the next part arrives, like a chat.
  const go = k => {
    deckAt = Math.max(0, Math.min(last, k)); draft = ''; sheetOpen = true; menuOpen = false;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return draw();
    thinking = true; const keep = deckAt; deckAt = Math.max(0, deckAt - 1); draw(); deckAt = keep;
    setTimeout(() => { thinking = false; draw(); }, 650);
  };
  const advance = () => { if (!seen.includes(deckAt) && cards[deckAt].kind === 'look') { seen.push(deckAt); saveNotes(); } go(nextOpen(deckAt)); };
  const addNote = text => {
    text = text.trim(); if (!text) return;
    const c = cards[deckAt];
    if (c.kind === 'final') { notes[last] = notes[last] ? `${notes[last]} ${text}` : text; saveNotes(); draft = ''; return draw(); }
    notes[deckAt] = notes[deckAt] ? `${notes[deckAt]} ${text}` : text; saveNotes(); draft = '';
    if (c.kind === 'check') { checks[c.i] = 'change'; queued = true; flush(); }
    draw();
  };
  function bindComposer() {
    const form = $('dk-comp'); if (!form) return;
    const ta = $('dk-say'), sendB = form.querySelector('.dk-send'), mic = $('dk-mic'), rec = $('dk-rec'), recText = $('dk-rec-text');
    const grow = () => { ta.style.height = 'auto'; ta.style.height = `${Math.min(ta.scrollHeight, 120)}px`; };
    grow();
    ta.addEventListener('input', () => { draft = ta.value; const has = !!draft.trim(); if (mic) { sendB.hidden = !has; mic.hidden = has; } sendB.disabled = !has; grow(); });
    ta.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && matchMedia('(hover: hover) and (pointer: fine)').matches) { e.preventDefault(); addNote(ta.value); } });
    form.addEventListener('submit', e => { e.preventDefault(); addNote(ta.value); });
    if (!mic) return;
    let r = null;
    const show = on => { rec.hidden = !on; form.classList.toggle('recording', on); mic.classList.toggle('on', on); const hl = view.querySelector('.dk-head .iv-head-t span'); if (hl) hl.textContent = on ? 'listening…' : `checking your plan · ${deckAt + 1} of ${cards.length}`; };
    const stop = sendIt => {
      if (!r) return; const x = r; r = null; show(false);
      if (!sendIt) { Voice.abort(); return; }
      let done = false; const fin = () => { if (done) return; done = true; addNote(`${x.final} ${x.interim}`); };
      x.end = fin; Voice.stop(); setTimeout(() => { if (!done) { Voice.abort(); fin(); } }, 1500);
    };
    mic.addEventListener('contextmenu', e => e.preventDefault());
    mic.addEventListener('pointerdown', e => {
      e.preventDefault(); if (r) { stop(true); return; }
      const x = { final: '', interim: '', end: null, t0: Date.now() };
      const ok = Voice.listen({ silenceMs: 0,
        onText: (fin, int) => { x.final = fin; x.interim = int; const t = `${fin} ${int}`.trim(); recText.textContent = t ? (t.length > 40 ? `…${t.slice(-40)}` : t) : Voice.listeningText(); },
        onEnd: fin => { if (fin) x.final = fin; x.end?.(); },
        onError: code => { r = null; show(false); if (code !== 'aborted') showErr('The microphone stopped. Try again, or type your change.'); } });
      if (!ok) { showErr('Voice is not available in this browser. Please type your change.'); return; }
      r = x; show(true); recText.textContent = Voice.listeningText();
      try { mic.setPointerCapture(e.pointerId); } catch { /* not supported */ }
    });
    mic.addEventListener('pointerup', () => { if (r && Date.now() - r.t0 > 350) stop(true); });
    mic.addEventListener('pointercancel', () => stop(false));
  }
  const flush = async () => {
    if (pending) return; pending = true;
    try {
      while (queued) { queued = false;
        try { const r = await api('/api/session/review', { version, checks: { ...checks } }); S.review = r.review; reviewError = ''; }
        catch (e) { reviewError = e.message; break; } }
    } finally { pending = false; if (cards[deckAt]?.kind === 'final' && !thinking) draw(); }
  };
  view.onclick = async e => {
    const t = e.target;
    if (t.closest('[data-next]')) return advance();
    if (t.closest('[data-more]')) { menuOpen = !menuOpen; return draw(); }
    if (t.closest('[data-hide]')) { sheetOpen = false; menuOpen = false; return draw(); }
    if (t.closest('[data-open]')) { sheetOpen = true; return draw(); }
    if (t.closest('[data-change]')) { menuOpen = false; draw(); const ta = $('dk-say'); if (ta) { ta.focus(); ta.placeholder = cards[deckAt].kind === 'check' ? 'What’s true instead?' : 'What should I change?'; view.querySelector('.dk-comp')?.classList.add('is-asking'); } return; }
    if (menuOpen && !t.closest('.dk-pop')) { menuOpen = false; draw(); }
    const g = t.closest('[data-goto]'); if (g) { deckAt = Number(g.dataset.goto); draft = ''; sheetOpen = true; menuOpen = false; return draw(); }
    if (t.closest('[data-undo]')) { const c = cards[deckAt]; delete notes[deckAt]; saveNotes(); if (c.kind === 'check') { delete checks[c.i]; queued = true; flush(); } return draw(); }
    const c = t.closest('[data-check]');
    if (c) { checks[c.dataset.check] = c.dataset.v; queued = true; flush(); return go(nextOpen(deckAt)); }
    if (t.closest('#revise')) return reviseDialog(feedback());
    const ok = t.closest('#confirm');
    if (ok && !ok.disabled) {
      ok.disabled = true;
      const building = showBuilding();
      try { S = { ...S, ...(await api('/api/session/confirm', {})) }; }
      catch (err) { building.remove(); showErr(err.message); ok.disabled = false; return; }
      building.status('Your plan is approved. Preparing your workspace sign-in…');
      let linkError = '';
      try { S = { ...S, ...(await api('/api/session/pilot-link', {})) }; } catch (err) { linkError = err.message; }
      await building.done(); window.scrollTo(0, 0); render();
      if (linkError) { const el = $('pilot-access-error'); if (el) { el.textContent = linkError; el.hidden = false; } }
    }
  };
  view.onchange = e => {
    const i = e.target.dataset?.step; if (i === undefined) return;
    const n = Number(i); steps = e.target.checked ? [...new Set([...steps, n])] : steps.filter(x => x !== n);
    try { const k = `bl-plan-read-${S.id}-v${version}`; const o = JSON.parse(localStorage.getItem(k) || '{}'); o.steps = steps; localStorage.setItem(k, JSON.stringify(o)); } catch { /* private mode */ }
  };
  draw();
}

/* Status follows completed requests. There are no timed or invented setup milestones. */
function showBuilding() {
  const el = document.createElement('div');
  el.className = 'build-layer';
  el.setAttribute('role', 'status');
  el.setAttribute('aria-live', 'polite');
  // Calm wait: Rodo in the middle, one thin arc circling him, one short line.
  el.innerHTML = `<div class="build-box wait-box"><span class="wait-ring" aria-hidden="true"><svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="56"/></svg><span class="rodo-live"><img src="/app/assets/rodo-round.svg" width="640" height="800" alt=""></span></span><h2 class="vh">Saving your approval</h2><p data-build-status>Saving your approval…</p></div>`;
  document.body.appendChild(el);
  return {
    status: text => { el.querySelector('[data-build-status]').textContent = text; },
    remove: () => el.remove(),
    done: async () => el.remove(),
  };
}

/* ---------- dialogs ---------- */
function openDialog(html) {
  dialogTrigger = document.activeElement;
  $('dialog').innerHTML = html;
  $('overlay').hidden = false;
  $('app').inert = true;
  document.querySelector('.onboarding-nav').inert = true;
  document.body.classList.add('dialog-open');
  const initial = $('dialog').querySelector('textarea,input') || $('dialog').querySelector('[data-close]') || $('dialog').querySelector('button');
  initial?.focus();
}
function closeDialog() {
  $('overlay').hidden = true;
  $('app').inert = false;
  document.querySelector('.onboarding-nav').inert = false;
  document.body.classList.remove('dialog-open');
  if (dialogTrigger?.isConnected) dialogTrigger.focus();
}
$('overlay').addEventListener('click', e => { if (e.target === $('overlay') || e.target.closest('[data-close]')) closeDialog(); });
document.addEventListener('keydown', e => {
  if ($('overlay').hidden) return;
  if (e.key === 'Escape') { e.preventDefault(); closeDialog(); }
  if (e.key === 'Tab') {
    const nodes = [...$('dialog').querySelectorAll('a[href],button:not([disabled]),textarea:not([disabled]),input:not([disabled]),[tabindex="0"]')];
    const first = nodes[0]; const last = nodes[nodes.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
  }
});

function reviseDialog(prefill = '') {
  openDialog(`<h2 id="dlg-h">Make your changes clear</h2>
    <p class="sub">Describe what is wrong or missing. BaseLattice will prepare a new draft. ${S.revisionsLeft} revision${S.revisionsLeft === 1 ? '' : 's'} left.</p>
    <label for="fb">Your changes</label><textarea id="fb" maxlength="2000" placeholder="For example: the final payment is due on handover, not 7 days after.">${esc(prefill)}</textarea>
    <div id="dlg-err" class="msg err" role="alert" hidden></div>
    <div class="row"><button class="btn" id="fb-go" type="button">Update my plan</button><button class="btn ghost" type="button" data-close>Cancel</button></div>`);
  $('fb-go').addEventListener('click', async () => {
    const feedback = $('fb').value.trim();
    if (!feedback) { $('dlg-err').textContent = 'Please describe the change.'; $('dlg-err').hidden = false; return; }
    $('fb-go').disabled = true; $('fb-go').textContent = 'Starting…';
    try { S = { ...S, ...(await api('/api/session/revise', { feedback })) }; closeDialog(); window.scrollTo(0, 0); render(); }
    catch (e) { $('dlg-err').textContent = e.message; $('dlg-err').hidden = false; $('fb-go').disabled = false; $('fb-go').textContent = 'Update my plan'; }
  });
}

function deleteDialog() {
  openDialog(`<h2 id="dlg-h">Delete your plan and workspace</h2>
    <p>This removes your answers, business summary, plans, workspace records and sign-in details. It cannot be undone. Download your data first if you need a copy. Separate requests, invitation and usage records are retained as explained in the <a href="/privacy">privacy notice</a>.</p>
    <div class="row"><button class="btn" id="del-go" type="button">Delete onboarding and workspace</button><button class="btn ghost" type="button" data-close>Keep my data</button></div>`);
  $('del-go').addEventListener('click', async () => {
    $('del-go').disabled = true; $('del-go').textContent = 'Deleting…';
    try { await api('/api/session/delete', {}); closeDialog(); S = null; $('save-exit').hidden = true; $('stepper').innerHTML = ''; $('where').textContent = '';
      view.innerHTML = `<div class="narrow card"><h2>Your plan and workspace are deleted.</h2><p>Separate request, invitation and usage records remain as explained in the <a href="/privacy">privacy notice</a>. For help, email <a href="mailto:hello@baselattice.com">hello@baselattice.com</a>.</p><a class="btn" href="/">Back to the website</a></div>`; }
    catch (e) { closeDialog(); showErr(e.message); }
  });
}

/* A file for the interview: its name, how many rows it has, and as many whole rows as fit in one answer. The owner is
   always told when it is not all of it; the whole file goes in with Import once the workspace is open. */
async function fileText(f, room) {
  const name = f.name.slice(0, 80);
  // Photos and PDFs are read in the workspace (assistant.js), not in this chat. Old .xls and Word files are read in neither.
  if (/^image\//.test(f.type) || /\.(png|jpe?g|heic|heif|webp|gif)$/i.test(name)) throw new Error('BaseLattice can’t read photos in this chat. Tell it in words what the photo shows. You can send it photos in your workspace once it opens.');
  if (/\.pdf$/i.test(name)) throw new Error('BaseLattice can’t read PDFs in this chat. Tell it what it says. You can send it PDFs in your workspace once it opens.');
  if (/\.xls$/i.test(name)) throw new Error('Older .xls files cannot be read. Save it as .xlsx or CSV and add that.');
  if (/\.docx?$/i.test(name)) throw new Error('Word files cannot be read. Copy the part that matters into your message.');
  if (f.size > 15e6) throw new Error('That file is too large. Copy the part that matters into the message instead.');
  const sheet = /\.xlsx$/i.test(name), table = sheet || /\.(csv|tsv)$/i.test(name);
  let read;
  try { read = sheet ? await BLSheet.xlsxToCsv(await f.arrayBuffer()) : { text: await f.text() }; }
  catch (e) { throw new Error(e.message === 'bad zip' ? 'We could not open that Excel file. Try saving it as CSV.' : e.message); }
  const all = read.text.replace(/\r/g, '').trim();
  if (!all) throw new Error('That file looks empty.');
  if (!table) {
    if (all.length <= room) return { text: all };
    return { text: all.slice(0, Math.max(0, room)), note: 'Your file is longer than one answer, so only the first part is in the message. Check it before you send.' };
  }
  const lines = all.split('\n').filter(l => l.trim()), rows = read.rows ?? lines.length - 1;
  const head = n => `${name} (${rows.toLocaleString('en-GB')} ${rows === 1 ? 'row' : 'rows'}${n < rows ? `, the first ${n} here` : ''}):`;
  let n = 0, size = head(0).length + 1 + lines[0].length;
  while (n + 1 < lines.length && size + 1 + lines[n + 1].length <= room - 12) size += 1 + lines[++n].length;
  if (size > room) throw new Error('That sheet is too wide for one answer. Tell BaseLattice its column names instead.');
  return { text: [head(n), ...lines.slice(0, n + 1)].join('\n'), note: n < rows ? `BaseLattice reads the first ${n} of ${rows.toLocaleString('en-GB')} rows here, enough to learn what you keep. You can import the whole file once your workspace opens.` : '' };
}

$('save-exit').addEventListener('click', () => {
  openDialog(`<h2 id="dlg-h">Pick up where you left off</h2>
    <p>Your sent answers are saved. Return to this page on this device${S?.resumeUrl ? ', or use your private planning link on another device:' : '.'}</p>
    ${S?.status === 'interview' && answerDraft.trim() ? '<p class="msg">Your unsent answer is kept only in this tab. Choose “Keep going” to send it or copy it before leaving. It will be lost if this tab is reloaded or closed.</p>' : ''}
    ${S?.resumeUrl ? `<div class="copyrow"><input id="rl" readonly value="${esc(S.resumeUrl)}" aria-label="Private planning link"><button class="btn sm" id="cp" type="button">Copy link</button></div>
    <p class="sub" style="margin-top:10px">Keep this link private. Anyone with it can open your saved planning conversation. It works for 30 days, until your workspace opens.</p>` : ''}
    <div class="row"><a class="btn ghost" href="/">Go to the website</a><button class="btn ghost" type="button" data-close>Keep going</button></div>`);
  $('cp')?.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText($('rl').value); $('cp').textContent = 'Copied'; } catch { $('rl').select(); }
  });
});

window.addEventListener('beforeunload', event => {
  if (S?.status === 'interview' && (answerDraft.trim() || sending)) {
    event.preventDefault(); event.returnValue = '';
  }
});

// "Go back and add more detail" (the plan's last step): back to the chat; the plan stays as the latest draft.
view.addEventListener('click', async e => {
  const b = e.target.closest('#add-detail'); if (!b) return;
  b.disabled = true;
  try { S = { ...S, ...(await api('/api/session/reopen', {})) }; window.scrollTo(0, 0); render(); }
  catch (error) { b.disabled = false; showErr(error.message); }
});

/* ---------- signed out: start with Rodo, or sign in ----------
   The same choices as the iPhone app's first screen: start a conversation with no invitation code
   (POST /api/session/start; when today's conversations are full, a short contact form), sign in with
   a 6-digit code sent to your email (or your password), or use an invitation code. */
const signinToken = new URLSearchParams(location.search).get('signin') || '';
function signedOut(focus = 'start') {
  stepper(-1);
  $('save-exit').hidden = true;
  view.setAttribute('aria-busy', 'false');
  view.innerHTML = `<div class="narrow card ob-start">
    <span class="ob-rodo" aria-hidden="true"><img src="/app/assets/rodo-round.svg" width="640" height="800" alt=""></span>
    <h2>Hi, I’m ${Voice.NAME}</h2>
    <p class="sub">I’ll ask about your business, one question at a time. Answer in your own words, typed or spoken. You can stop and come back any time.</p>
    <p class="msg err" id="st-err" role="alert" hidden></p>
    <div class="ob-acts">
      <button class="btn block" id="st-go" type="button">Start with ${Voice.NAME}</button>
      <button class="btn ghost block" id="st-signin" type="button">Sign in</button>
    </div>
    <p class="sub ob-more"><a href="/start?invite=1">I have an invitation code</a></p></div>`;
  $('st-go').addEventListener('click', startNew);
  $('st-signin').addEventListener('click', () => signIn());
  if (focus === 'signin' || signinToken) signIn(); else $('st-go').focus();
}

async function startNew() {
  const btn = $('st-go'), err = $('st-err');
  if (btn) { btn.disabled = true; btn.textContent = 'Opening…'; }
  if (err) err.hidden = true;
  try {
    const r = await api('/api/session/start', {});
    if (r.full) { logStep('start_full'); return startFull(r); }
    logStep('start_opened');
    S = await api('/api/session'); render();
  } catch (error) {
    if (err) { err.textContent = error.message; err.hidden = false; }
    if (btn) { btn.disabled = false; btn.textContent = `Start with ${Voice.NAME}`; }
  }
}

// When no new conversation can start (all places taken, by invitation only, or today's budget used): what to do, and a contact form.
function startFull({ title, message, steps, reason } = {}) {
  view.innerHTML = `<div class="narrow card ob-start"><h2>${esc(title || `${Voice.NAME} is busy today`)}</h2>
    <p class="sub">${esc(message || `${Voice.NAME} has met a lot of businesses today. Leave your details and we’ll get back to you.`)}</p>
    ${steps?.length ? `<ol class="ob-steps">${steps.map(x => `<li>${esc(x)}</li>`).join('')}</ol>` : ''}
    <form id="lead" novalidate>
      <div class="field"><label for="ld-name">Your name</label><input id="ld-name" autocomplete="name" required></div>
      <div class="field"><label for="ld-email">Email</label><input id="ld-email" type="email" autocomplete="email" required></div>
      <label class="check"><input type="checkbox" id="ld-ok"> <span>You can store these details and contact me.</span></label>
      <p class="msg err" id="ld-err" role="alert" hidden></p>
      <button class="btn block" id="ld-go" type="submit" disabled>Send my details</button>
    </form></div>`;
  const ready = () => { $('ld-go').disabled = !($('ld-name').value.trim() && /@/.test($('ld-email').value) && $('ld-ok').checked); };
  $('lead').addEventListener('input', ready); $('lead').addEventListener('change', ready);
  $('lead').addEventListener('submit', async e => {
    e.preventDefault(); ready(); if ($('ld-go').disabled) return;
    const name = $('ld-name').value.trim(), out = $('ld-err'); out.hidden = true; $('ld-go').disabled = true; $('ld-go').textContent = 'Sending…';
    try {
      await api('/api/session/start/lead', { name, email: $('ld-email').value.trim(), consent: true });
      view.innerHTML = `<div class="narrow card ob-start"><h2>Thanks, ${esc(name.split(/\s+/)[0])}</h2><p class="sub">${reason === 'places' || reason === 'test' ? 'You’re on the early access list. We’ll email you an invitation code when a place opens.' : 'We have your details and will get back to you, usually within a day.'}</p><a class="btn block" href="/">Done</a></div>`;
    } catch (error) { out.textContent = error.message; out.hidden = false; $('ld-go').disabled = false; $('ld-go').textContent = 'Send my details'; }
  });
  $('ld-name').focus();
}

/* Sign in: a 6-digit code sent to your email, or your password. To the workspace when it exists,
   else back to the conversation (the plan still being written or checked). */
function signIn(email = '', step = 'email') {
  let sentAt = 0, timer = 0;
  const html = step === 'password' ? `
      <form id="si-form" novalidate>
        <div class="field"><label for="si-email">Email</label><input id="si-email" type="email" autocomplete="username" value="${esc(email)}" required></div>
        <div class="field"><label for="si-pass">Password</label><input id="si-pass" type="password" autocomplete="current-password" required></div>
        <p class="msg err" id="si-err" role="alert" hidden></p>
        <button class="btn block" id="si-go" type="submit">Sign in</button>
      </form>
      <p class="sub ob-more"><button class="linkbtn" id="si-other" type="button">Email me a code instead</button></p>`
    : `
      <form id="si-form" novalidate>
        <div class="field"><label for="si-email">Email</label><input id="si-email" type="email" autocomplete="email" inputmode="email" value="${esc(email)}" required></div>
        <p class="msg err" id="si-err" role="alert" hidden></p>
        <button class="btn block" id="si-go" type="submit">Email me a code</button>
      </form>
      <p class="sub ob-more"><button class="linkbtn" id="si-other" type="button">Use my password instead</button></p>`;
  view.innerHTML = `<div class="narrow card ob-start ob-signin"><h2>Sign in</h2>
    <p class="sub">${step === 'password' ? 'Use the email and password you set.' : 'We’ll email you a 6-digit code. No password needed.'}</p>
    ${html}
    <p class="sub ob-more"><button class="linkbtn" id="si-back" type="button">‹ Back</button></p></div>`;
  $('si-back').addEventListener('click', () => { clearInterval(timer); signedOut(); });
  $('si-other').addEventListener('click', () => signIn($('si-email').value.trim(), step === 'password' ? 'email' : 'password'));
  const err = m => { const o = $('si-err'); o.textContent = m; o.hidden = !m; };
  if (step === 'password') {
    $('si-form').addEventListener('submit', async e => {
      e.preventDefault();
      const address = $('si-email').value.trim(), password = $('si-pass').value;
      if (!address) return err('Enter the email you sign in with.');
      if (!password) return err('Enter your password.');
      err(''); $('si-go').disabled = true;
      try {
        const r = await api('/api/session/login', { email: address, password, signin: signinToken });
        if (r.workspace) {
          // The plan was confirmed: the workspace has its own sign-in with the same email and password.
          await api('/api/pilot/login', { email: address, password, ...(r.slug ? { slug: r.slug } : {}) });
          location.href = r.slug ? `/pilot/${r.slug}` : '/pilot'; return;
        }
        location.href = '/onboard';
      } catch (error) { err(error.status === 401 ? 'That email and password don’t match.' : error.message); $('si-go').disabled = false; }
    });
    (email ? $('si-pass') : $('si-email')).focus();
    return;
  }
  const sendCode = async () => {
    const address = $('si-email')?.value.trim() || email;
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(address)) return err('Enter the email you sign in with.');
    err(''); const go = $('si-go'); if (go) go.disabled = true;
    try {
      const r = await api('/api/session/signin/code', { email: address });
      email = address; sentAt = Date.now(); codeStep(r.devCode || '');
    } catch (error) { err(error.message); if (go) go.disabled = false; }
  };
  function codeStep(prefill) {
    $('si-form').outerHTML = `<form id="si-code" novalidate>
        <p class="sub">Enter the code we sent to <b>${esc(email)}</b>. It works for 10 minutes.</p>
        <div class="field"><label for="si-num">6-digit code</label><input id="si-num" class="ob-code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]*" maxlength="6" value="${esc(prefill)}" required></div>
        <p class="msg err" id="si-err" role="alert" hidden></p>
        <button class="btn block" id="si-go" type="submit">Sign in</button>
        <button class="linkbtn ob-resend" id="si-resend" type="button" disabled></button>
        <p class="sub ob-more">No code? Check your spam folder.</p>
        <button class="linkbtn ob-resend" id="si-change" type="button">Use a different email</button>
      </form>`;
    $('si-other').closest('p').hidden = false;
    const num = $('si-num'), resend = $('si-resend');
    num.addEventListener('input', () => { num.value = num.value.replace(/\D/g, '').slice(0, 6); if (num.value.length === 6) $('si-code').requestSubmit(); });
    const tick = () => { const left = Math.max(0, 30 - Math.floor((Date.now() - sentAt) / 1000)); resend.disabled = left > 0; resend.textContent = left > 0 ? `Send a new code in ${left}s` : 'Send a new code'; if (!left) clearInterval(timer); };
    clearInterval(timer); timer = setInterval(tick, 1000); tick();
    resend.addEventListener('click', async () => { resend.disabled = true; try { const r = await api('/api/session/signin/code', { email }); sentAt = Date.now(); num.value = r.devCode || ''; clearInterval(timer); timer = setInterval(tick, 1000); tick(); err(''); } catch (error) { err(error.message); tick(); } });
    $('si-change').addEventListener('click', () => { clearInterval(timer); signIn(email); });
    $('si-code').addEventListener('submit', async e => {
      e.preventDefault();
      if (num.value.length !== 6) return err('Enter the 6-digit code from the email.');
      err(''); $('si-go').disabled = true; $('si-go').textContent = 'Signing in…';
      try {
        const r = await api('/api/session/signin/verify', { email, code: num.value });
        clearInterval(timer);
        location.href = r.workspace ? (r.slug ? `/pilot/${r.slug}` : '/pilot') : '/onboard';
      } catch (error) { err(error.message); num.value = ''; num.focus(); $('si-go').disabled = false; $('si-go').textContent = 'Sign in'; }
    });
    num.focus();
  }
  $('si-form').addEventListener('submit', e => { e.preventDefault(); sendCode(); });
  $('si-email').focus();
}

/* ---------- boot ---------- */
api('/api/session').then(s => { S = s; render(); }).catch(err => {
  view.setAttribute('aria-busy', 'false');
  $('where').textContent = '';
  if (err.status !== 401) { view.innerHTML = `<div class="narrow card"><h2>Open your saved planning conversation</h2><p>${esc(err.message)}</p><a class="btn" href="/start?invite=1">Enter invitation code</a></div>`; return; }
  // /onboard?start=1 (from the website) starts at once; ?signin=… (from an email) opens sign-in.
  const q = new URLSearchParams(location.search);
  signedOut(q.has('signin') ? 'signin' : 'start');
  if (q.get('start') === '1') { history.replaceState(null, '', '/onboard'); startNew(); }
});
}

// Printing shows every detail.
window.addEventListener('beforeprint', () => document.querySelectorAll('details').forEach(d => { d.open = true; }));
