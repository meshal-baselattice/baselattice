{
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const view = $('view');
let S = null;            // latest session state from the server
let mapOpen = matchMedia('(min-width: 980px)').matches;
let editing = null;      // section id being edited
let sending = false;
let generating = false;
let answerDraft = '';
let dialogTrigger = null;
let pilotLinkBusy = false;
let pilotAccessTimer = null;

/* Anonymous step events for our own usage report. Only the step and counts, never what was typed. */
const STEP_EVENTS = { consent: 'privacy_accepted', answer: 'chat_message', map: 'map_edited', generate: 'plan_requested', revise: 'plan_revised', confirm: 'plan_confirmed', 'pilot-link': 'pilot_link', delete: 'data_deleted' };
const logStep = (e, o) => window.blLog?.(e, o);
let lastStatus = null;
async function api(url, body) {
  const r = await fetch(url, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  const step = url.split('/').pop();
  if (!r.ok) { logStep('api_error', { l: `${step} ${r.status}` }); const e = new Error(j.error || 'Something went wrong. Please try again.'); e.status = r.status; throw e; }
  if (body !== undefined && STEP_EVENTS[step]) logStep(STEP_EVENTS[step], { n: step === 'answer' ? j.answers : step === 'revise' ? j.framework?.version : undefined });
  if (j.status && j.status !== lastStatus) { if (lastStatus === 'generating' && j.framework) logStep('plan_ready', { n: j.framework.version }); lastStatus = j.status; }
  return j;
}

const STEPS = ['Access', 'Privacy', 'Your business', 'Your plan'];
function stepper(now) {
  $('stepper').innerHTML = STEPS.map((t, i) => `<li class="${i < now ? 'done' : i === now ? 'now' : ''}"${i === now ? ' aria-current="step"' : ''}>${t}</li>`).join('');
  $('where').textContent = `Step ${now + 1} of 4: ${STEPS[now]}`;
  document.body.classList.toggle('chat-mode', now === 2);
}

function render() {
  if (!S) return;
  view.setAttribute('aria-busy', 'false');
  $('save-exit').hidden = false;
  if (S.status === 'consent') return renderConsent();
  if (S.status === 'generating') return renderGenerating();
  if (S.status === 'interview' && !S.framework) renderInterview(); else renderFramework();
  if (S.generationError && S.generationError !== shownGenError) { shownGenError = S.generationError; showErr(S.generationError); }
}

/* Plan drafting runs in the background. Check back every few seconds until it is done. */
let pollTimer = null, shownGenError = null;
if (window.visualViewport) {
  const fit = () => document.documentElement.style.setProperty('--vvh', `${visualViewport.height}px`);
  visualViewport.addEventListener('resize', fit); fit();
}
function renderGenerating() {
  stepper(3);
  view.setAttribute('aria-busy', 'true');
  const redraft = !!S.framework;
  view.innerHTML = `<div class="narrow card strong" style="text-align:left">
    <p class="onboarding-eyebrow">Turning your answers into action</p><h2>${redraft ? 'Updating' : 'Building'} your one-page plan.</h2>
    <p class="sub">We are bringing together your priorities, the moments to watch and clear next steps for your team. This takes about a minute. You can keep this page open, or come back later with your resume link.</p>
    <span class="typing" role="status" aria-label="Creating your one-page plan"><i></i><i></i><i></i></span></div>`;
  clearTimeout(pollTimer);
  pollTimer = setTimeout(async () => {
    try { S = { ...S, ...(await api('/api/session')) }; } catch { /* network blip: try again */ }
    if (S.status === 'generating') return renderGenerating();
    window.scrollTo(0, 0);
    render();
  }, 4000);
}

/* ---------- step 2: privacy ---------- */
function renderConsent() {
  stepper(1);
  view.innerHTML = `<div class="consent-layout"><section class="consent-card" aria-labelledby="consent-title">
    <p class="onboarding-eyebrow">Your business. Your control.</p>
    <h1 id="consent-title">A private conversation about your business.</h1>
    <p class="lead">Your experience is the starting point. Before we ask about your business, here is how we protect what you share.</p>
    <ul class="ticks">
      <li><b>Private by default.</b> Only you and the BaseLattice team working with you can see your answers and plan.</li>
      <li><b>AI helps draft your plan.</b> Our AI provider processes your answers to ask follow-up questions and prepare your plan. They are not used to train AI models.</li>
      <li><b>Never sold.</b> We do not sell your business information.</li>
      <li>Please leave out names and contact details of customers or staff. Roles are enough.</li>
      <li><b>You stay in control.</b> Download or delete your information whenever you choose.</li>
    </ul>
    <label class="check"><input type="checkbox" id="agree" aria-describedby="err"><span>I have read this and the <a href="privacy.html" target="_blank" rel="noopener">privacy notice</a>, and I agree.</span></label>
    <div id="err" class="msg err" role="alert" hidden></div>
    <button class="btn block" id="go" type="button">Let's talk about your business</button>
    <p class="form-reassurance">About 20–30 minutes. Your answers save as you go.</p>
  </section></div>`;
  $('go').addEventListener('click', async () => {
    if ($('go').disabled) return;
    if (!$('agree').checked) { $('err').textContent = 'Please agree to the privacy notice to continue.'; $('err').hidden = false; $('agree').setAttribute('aria-invalid', 'true'); $('agree').focus(); return; }
    $('agree').setAttribute('aria-invalid', 'false');
    $('err').hidden = true;
    $('go').disabled = true;
    $('go').textContent = 'Opening your conversation…';
    view.setAttribute('aria-busy', 'true');
    try { S = { ...S, ...(await api('/api/session/consent', { agree: true })) }; render(); window.scrollTo(0, 0); }
    catch (e) { view.setAttribute('aria-busy', 'false'); $('err').textContent = e.message; $('err').hidden = false; $('go').disabled = false; $('go').textContent = "Let's talk about your business"; }
  });
}

/* ---------- step 3: interview ---------- */
function mapHtml() {
  const done = S.sections.filter(s => s.status === 'done').length;
  const part = S.sections.filter(s => s.status === 'partial').length;
  const pct = Math.round(((done + part * 0.5) / S.sections.length) * 100);
  const items = S.sections.map(s => `<li>
    <div class="sec-t"><span class="st ${s.status}" aria-hidden="true"></span><span>${esc(s.label)}</span>
      ${s.summary ? `<button class="edit" type="button" data-edit="${s.id}" aria-label="Correct ${esc(s.label)}" ${sending ? 'disabled' : ''}>Correct</button>` : ''}</div>
    ${editing === s.id ? `<form data-save="${s.id}"><label class="sub" for="ed-${s.id}">Correct this in your own words</label><textarea id="ed-${s.id}" maxlength="800">${esc(s.summary)}</textarea><div class="row"><button class="btn sm" type="submit">Save</button><button class="btn sm ghost" type="button" data-cancel>Cancel</button></div></form>`
      : `<p>${s.summary ? esc(s.summary) : esc(s.hint)}</p>`}
  </li>`).join('');
  return `<details class="mapbox" id="mapbox" ${mapOpen ? 'open' : ''}>
    <summary><div class="maphead"><span>Your business map</span><span>${done} of ${S.sections.length} parts complete</span></div>
      <div class="bar" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100" aria-label="Business map progress"><i style="width:${pct}%"></i></div>
      <span class="sub">${mapOpen ? 'Tap to hide' : 'Tap to see what we have captured so far'}</span></summary>
    <ul class="secs">${items}</ul>
  </details>`;
}

/* Short, quiet sounds for sending and receiving, made in the browser (no audio files).
   Off when the owner turns them off; the choice is remembered on this device. */
const chime = (() => {
  let ctx = null;
  const on = () => { try { return localStorage.getItem('bl-sound') !== 'off'; } catch { return true; } };
  function note(freq, to, start, dur, vol) {
    const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + start;
    o.type = 'sine';
    o.frequency.setValueAtTime(freq, t);
    o.frequency.exponentialRampToValueAtTime(to, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(ctx.destination);
    o.start(t); o.stop(t + dur + 0.02);
  }
  function play(notes) {
    if (!on()) return;
    try {
      ctx ||= new (window.AudioContext || window.webkitAudioContext)();
      if (ctx.state === 'suspended') ctx.resume();
      notes.forEach(n => note(...n));
    } catch { /* no audio */ }
  }
  return {
    on,
    send: () => { play([[520, 880, 0, 0.11, 0.05]]); try { navigator.vibrate?.(8); } catch { /* none */ } },
    receive: () => play([[660, 660, 0, 0.09, 0.035], [990, 990, 0.08, 0.14, 0.03]]),
    toggle: () => { try { localStorage.setItem('bl-sound', on() ? 'off' : 'on'); } catch { /* private mode */ } return on(); },
  };
})();
let shownMsgs = -1;
let mapPanel = false;   // phone: business map panel open over the chat
const SEND_ICON = '<svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M7.5 4.5 13 10l-5.5 5.5" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const soundIcon = on => `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M3 6h2l3-2.5v9L5 10H3z" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>${on ? '<path d="M10.5 5.5a3.5 3.5 0 0 1 0 5M12.3 3.8a6 6 0 0 1 0 8.4" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>' : '<path d="m10.5 6 3.5 4m0-4-3.5 4" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>'}</svg>`;

function renderInterview() {
  stepper(2);
  if (shownMsgs < 0) shownMsgs = S.messages.length;
  const msgs = S.messages.map((m, i) => `<div class="say ${m.role === 'user' ? 'me' : 'ai'}${i >= shownMsgs ? ' pop' : ''}">${m.role === 'user' ? '<span class="who vh">You</span>' : '<span class="who vh">BaseLattice AI</span>'}${esc(m.content)}</div>`).join('');
  shownMsgs = S.messages.length;
  const canType = !sending && S.turnsLeft !== 0;
  // Count every part with something captured; the ring also gives half credit to partial parts.
  const done = S.sections.filter(x => x.status === 'done').length;
  const captured = S.sections.filter(x => x.status === 'done' || x.status === 'partial').length;
  const mapPct = Math.round(((done + (captured - done) * 0.5) / S.sections.length) * 100);
  const status = sending ? 'typing…' : S.turnsLeft === 0 ? 'Questions complete' : S.canGenerate ? 'Plan ready to create' : 'Getting to know your business';
  const gen = S.canGenerate ? `<div class="gen">
      <p><b>${S.ready ? 'Your plan is ready to create.' : 'You can create your plan now.'}</b><span class="gen-more"> ${S.ready ? 'Or keep answering to add detail.' : 'More answers make it more specific.'}</span></p>
      <button class="btn sm ${S.ready ? '' : 'ghost'}" id="generate" type="button" ${sending ? 'disabled' : ''}>Create my one-page plan</button>
    </div>` : '';
  view.innerHTML = `<div class="chat-app${mapPanel ? ' show-map' : ''}" id="chat-app">
    <aside class="chat-side" id="chat-side" aria-label="Your business map">
      <header class="side-head">
        <button class="icon-btn side-back" id="map-close" type="button" aria-label="Back to the conversation"><svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true"><path d="M12.5 4.5 7 10l5.5 5.5" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
        <div><b>Your business map</b><span>${captured} of ${S.sections.length} parts captured${captured ? `, ${done} complete` : ''}</span><span class="side-bar" aria-hidden="true"><i style="width:${mapPct}%"></i></span></div>
      </header>
      <div class="side-body">
        ${S.insight ? `<div class="insight"><p class="k">Early insight</p><p>${esc(S.insight)}</p></div>` : ''}
        ${mapHtml()}
      </div>
    </aside>
    <section class="chat-pane" aria-label="Interview">
      <header class="chat-head">
        <span class="avatar" aria-hidden="true"><svg width="22" height="22" viewBox="0 0 22 22" fill="none"><path d="M4 7.5h14M4 11h14M4 14.5h14" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg></span>
        <div class="who-box"><b>BaseLattice AI</b><span class="${sending ? 'is-typing' : ''}" aria-live="polite">${status}</span></div>
        <button class="map-btn" id="map-open" type="button" aria-controls="chat-side"><span class="ring" style="--p:${mapPct}" aria-hidden="true"></span>Map ${captured}/${S.sections.length}</button>
        <button class="icon-btn sound" id="sound" type="button" aria-pressed="${chime.on()}" aria-label="Chat sounds ${chime.on() ? 'on' : 'off'}">${soundIcon(chime.on())}</button>
      </header>
      <div class="thread" id="thread" aria-label="Your conversation">
        <p class="sys"><svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true"><rect x="2" y="5.5" width="8" height="5.5" rx="1.2" stroke="currentColor"/><path d="M4 5.5V4a2 2 0 0 1 4 0v1.5" stroke="currentColor"/></svg> Private to your business. One question at a time, rough numbers are fine, and each answer is saved when you send it. Leave out names of customers or staff.</p>
        ${msgs}${sending ? '<div class="say ai pop typing-say" role="status"><span class="typing" aria-hidden="true"><i></i><i></i><i></i></span><span class="wait-note" id="wait-note">Reading your answer…</span></div>' : ''}
      </div>
      <div class="chat-foot">
        ${gen}
        <div id="err" class="msg err" role="alert" hidden></div>
        <form class="composer" id="composer">
          <label for="answer" class="vh">Your answer</label>
          <span class="vh" id="answer-hint">${S.turnsLeft === 0 ? 'Your questions are complete. Create your plan.' : 'Leave out names of customers or staff.'}</span>
          <div class="cbar">
            <textarea id="answer" rows="1" maxlength="3000" placeholder="${S.turnsLeft === 0 ? 'Your questions are complete' : 'Type your answer…'}" aria-describedby="answer-hint" ${canType ? '' : 'disabled'}>${esc(answerDraft)}</textarea>
            <button class="send${sending ? ' busy' : ''}" type="submit" aria-label="${sending ? 'Sending' : 'Send answer'}" ${canType && answerDraft.trim() ? '' : 'disabled'}>${SEND_ICON}</button>
          </div>
          ${canType && S.messages.length > 1 ? `<button class="skip-q" id="skip-q" type="button">${S.canGenerate ? 'Skip this question' : 'Skip this question, ask me something else'}</button>` : ''}
        </form>
      </div>
    </section>
  </div>`;
  bindInterview();
}

function bindInterview() {
  const box = $('mapbox');
  box.addEventListener('toggle', () => { mapOpen = box.open; box.querySelector('summary .sub').textContent = mapOpen ? 'Tap to hide' : 'Tap to see what we have captured so far'; });
  box.addEventListener('click', e => {
    const ed = e.target.closest('[data-edit]');
    if (ed) { editing = ed.dataset.edit; renderInterview(); $(`ed-${editing}`)?.focus(); }
    if (e.target.closest('[data-cancel]')) { editing = null; renderInterview(); }
  });
  box.addEventListener('submit', async e => {
    e.preventDefault();
    const id = e.target.dataset.save;
    try { S = { ...S, ...(await api('/api/session/map', { section: id, summary: $(`ed-${id}`).value })) }; editing = null; renderInterview(); }
    catch (err) { showErr(err.message); }
  });
  $('composer').addEventListener('submit', async e => { e.preventDefault(); send(); });
  $('skip-q')?.addEventListener('click', () => { window.blLog?.('chat_skip', { n: S.answers }); send(true); });
  const answer = $('answer'), sendBtn = $('composer').querySelector('.send');
  const grow = () => { answer.style.height = 'auto'; answer.style.height = `${Math.min(answer.scrollHeight, 168)}px`; };
  grow();
  answer.addEventListener('input', e => {
    answerDraft = e.target.value;
    sendBtn.disabled = sending || S.turnsLeft === 0 || !answerDraft.trim();
    grow();
  });
  // Enter sends on a computer (Shift+Enter for a new line). On a phone Enter adds a line; tap the arrow to send.
  const desktop = matchMedia('(hover: hover) and (pointer: fine)').matches;
  answer.addEventListener('keydown', e => {
    if (e.key !== 'Enter' || e.isComposing) return;
    if (e.metaKey || e.ctrlKey || (desktop && !e.shiftKey)) { e.preventDefault(); send(); }
  });
  $('sound').addEventListener('click', e => {
    const on = chime.toggle(), b = e.currentTarget;
    b.setAttribute('aria-pressed', on);
    b.setAttribute('aria-label', `Chat sounds ${on ? 'on' : 'off'}`);
    b.innerHTML = soundIcon(on);
    if (on) chime.receive();
  });
  $('map-open').addEventListener('click', () => {
    mapPanel = true; mapOpen = true;
    $('chat-app').classList.add('show-map');
    const d = $('mapbox'); if (!d.open) { d.open = true; d.dispatchEvent(new Event('toggle')); }
    $('map-close').focus();
  });
  $('map-close').addEventListener('click', () => { mapPanel = false; $('chat-app').classList.remove('show-map'); $('map-open').focus(); });
  $('generate')?.addEventListener('click', generate);
  $('mapbox').open = true;   // the map pane always shows every part
  const t = $('thread');
  t.scrollTop = t.scrollHeight;
  answer.addEventListener('focus', () => setTimeout(() => { t.scrollTop = t.scrollHeight; }, 250));
}

/* While the AI replies (often 10-15 seconds), say what is happening so the wait feels shorter. */
const WAIT_STEPS = [[0, 'Reading your answer…'], [4000, 'Updating your business map…'], [9000, 'Thinking about your next question…'], [16000, 'Almost there…']];
let waitTimer = null;
function startWaitNotes() {
  clearInterval(waitTimer);
  const t0 = Date.now();
  waitTimer = setInterval(() => {
    const el = $('wait-note');
    if (!sending || !el) { clearInterval(waitTimer); return; }
    const text = WAIT_STEPS.filter(([ms]) => Date.now() - t0 >= ms).pop()[1];
    if (el.textContent !== text) el.textContent = text;
  }, 500);
}

function showErr(msg) { const el = $('err'); if (el) { el.textContent = msg; el.hidden = false; } }

const SKIP_TEXT = 'I’d rather skip this one.';
async function send(skip = false) {
  const typed = $('answer').value.trim();
  const text = skip ? SKIP_TEXT : typed;
  if (!text || sending || generating || S.turnsLeft === 0) return;
  sending = true;
  if (!skip) answerDraft = '';
  S.messages = [...S.messages, { role: 'user', content: text }];
  chime.send();
  renderInterview();
  startWaitNotes();
  try {
    S = { ...S, ...(await api('/api/session/answer', skip ? { skip: true } : { text })) };
    sending = false;
    chime.receive();
    renderInterview();
    $('answer').focus();
  } catch (err) {
    sending = false;
    S.messages = S.messages.slice(0, -1);
    if (!skip) answerDraft = text;
    renderInterview();
    showErr(err.message);
    $('answer').focus();
  }
}

async function generate() {
  if (sending || generating || !S.canGenerate) return;
  generating = true;
  $('generate').disabled = true;
  try { S = { ...S, ...(await api('/api/session/generate', {})) }; generating = false; window.scrollTo(0, 0); render(); }
  catch (err) { generating = false; render(); showErr(err.message); }
}

/* ---------- step 4: the plan ----------
   Read as 7 short parts. A bar at the top fills as each part is read; the watch list opens one
   item at a time; the first workflow is a checklist; each assumption gets a quick yes or no. */
const KINDS = { profit: 'Profit', cash: 'Cash', customer: 'Customer', team: 'Team' };
const PARTS = [['glance', 'At a glance'], ['strategy', 'Your strategy'], ['journey', 'Your journey'], ['watch', 'Watch list'], ['numbers', 'Your numbers'], ['start', 'Start here'], ['check', 'Check and confirm']];
let planObserver = null;

function currentPilotAccess() {
  const access = S?.access;
  if (!access?.url || !Number.isFinite(Date.parse(access.expiresAt))) return null;
  try {
    const url = new URL(access.url, location.origin);
    if (!['https:', 'http:'].includes(url.protocol) || url.pathname !== '/pilot.html' || url.username || url.password) return null;
    return { ...access, url: url.href, expires: Date.parse(access.expiresAt) };
  } catch { return null; }
}

function pilotReadyHtml() {
  const access = currentPilotAccess();
  const valid = access && access.expires > Date.now();
  const prepared = !!S.pilot;
  const active = S.pilot?.status === 'active';
  const until = valid ? new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Dubai' }).format(new Date(access.expires)) + ' UAE time' : '';
  const delivery = valid && access.email?.sent
    ? `A sign-in link was sent${access.email.to ? ` to ${esc(access.email.to)}` : ' to your email'}.`
    : valid ? 'Email could not be sent. Use your private link below.' : '';
  return `<section class="pilot-ready card" aria-labelledby="pilot-ready-heading">
    <p class="onboarding-eyebrow">Your pilot</p>
    <h2 id="pilot-ready-heading">${prepared ? 'Your pilot is ready.' : 'Your plan is confirmed. Prepare your pilot.'}</h2>
    <p>${active ? 'Your project, team actions and progress are saved in your pilot workspace.' : 'Your confirmed workflow, team roles and measures are the starting point. Open your workspace and add one live project to begin.'}</p>
    ${delivery ? `<p class="pilot-delivery" role="status">${delivery}</p>` : ''}
    ${valid ? `<div class="pilot-ready-actions"><a class="btn" id="pilot-open" href="${esc(access.url)}">Open my pilot</a><button class="btn ghost" id="pilot-copy" type="button">Copy sign-in link</button></div>
      <p class="pilot-access-note">The sign-in link works once, until ${esc(until)}. Your pilot stays saved either way.</p>
      <button class="linkbtn" id="pilot-new" type="button">Get a new sign-in link</button>`
      : `<div class="pilot-ready-actions"><button class="btn" id="pilot-new" type="button">${prepared ? 'Get my sign-in link' : 'Prepare my pilot'}</button></div>
      <p class="pilot-access-note">${access ? 'That sign-in link has expired. Get a new one to open your saved pilot.' : 'We will make a private sign-in link for you. Your pilot stays saved.'}</p>`}
    <p class="sub" id="pilot-copy-status" role="status" hidden></p>
    <div class="msg err" id="pilot-access-error" role="alert" hidden></div>
  </section>`;
}

function refreshPilotCard() {
  const card = document.querySelector('.pilot-ready');
  if (!card) return;
  card.outerHTML = pilotReadyHtml();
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
  $('pilot-new')?.addEventListener('click', async e => {
    if (pilotLinkBusy) return;
    pilotLinkBusy = true;
    const button = e.currentTarget;
    const original = button.textContent;
    button.disabled = true;
    button.textContent = 'Preparing your secure link…';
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
      $('pilot-copy-status').textContent = 'Link copied. Keep it private; it lasts 5 minutes.';
      $('pilot-copy-status').hidden = false;
    } catch {
      openDialog(`<h2 id="dlg-h">Copy your pilot access link</h2><p>This private link signs you in once and lasts 5 minutes.</p><input class="pilot-link-fallback" id="pilot-copy-url" readonly aria-label="Private pilot access link" value="${esc(current.url)}"><div class="row"><button class="btn ghost" type="button" data-close>Done</button></div>`);
      $('pilot-copy-url').select();
    }
  });
}

function renderFramework() {
  clearTimeout(pilotAccessTimer);
  stepper(3);
  const f = S.framework?.data;
  if (!f) { S.status = 'interview'; return renderInterview(); }
  const confirmed = S.framework.confirmed;
  const key = `bl-plan-v${S.framework.version}-${(f.business_name || '').slice(0, 20)}`;
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(key) || '{}'); } catch { /* private mode */ }
  saved.read ||= []; saved.steps ||= []; saved.checks ||= {};
  const save = () => { try { localStorage.setItem(key, JSON.stringify(saved)); } catch { /* private mode */ } };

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
        ${hasMsg ? `<div><p class="k">Message to send</p><p class="bubble">${esc(p.customer_message)}</p>${p.approved_by ? `<p class="approve">Approved by: <b>${esc(p.approved_by.replace(/[()]/g, ' ').replace(/\s+/g, ' ').trim())}</b></p>` : ''}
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
    const v = saved.checks[i];
    const q = /\?\s*$/.test(a);
    return `<li class="chk ${v || ''}"><p>${esc(a)}</p>${confirmed ? '' : `<div class="chk-b" role="group" aria-label="Is this right?">
      <button type="button" class="ck ${v === 'ok' ? 'on' : ''}" data-check="${i}" data-v="ok" aria-pressed="${v === 'ok'}">${q ? 'Yes' : "That's right"}</button>
      <button type="button" class="ck ${v === 'change' ? 'on' : ''}" data-check="${i}" data-v="change" aria-pressed="${v === 'change'}">${q ? 'No, or not sure' : 'Not quite'}</button></div>`}</li>`;
  }).join('');

  view.innerHTML = `<div class="fw plan">
    <nav class="plan-nav" aria-label="Parts of your plan"><div class="plan-nav-in">
      <p class="plan-prog"><span id="read-n">0</span> of ${PARTS.length} parts read</p>
      <div class="plan-bar" aria-hidden="true"><i id="read-bar"></i></div>
      <ol class="plan-chips">${PARTS.map(([id, t], i) => `<li><a href="#p-${id}" data-part="${id}"><span>${num(i)}</span>${t}</a></li>`).join('')}</ol>
    </div></nav>

    ${confirmed ? pilotReadyHtml() : ''}

    <section class="part" id="p-glance" aria-labelledby="h-glance">
      <p class="onboarding-eyebrow">Your one-page plan${confirmed ? '' : ` · Draft ${S.framework.version}`}</p>
      <h1 id="h-glance">${esc(f.business_name || S.businessName || 'Your plan')}</h1>
      <p class="lead">${esc(f.one_line)}</p>
      <div class="glance">
        <a class="g-tile" href="#p-strategy"><span class="k">Your edge</span><b>${esc(f.strategy.name)}</b></a>
        <a class="g-tile warn" href="#p-watch"><span class="k">Watch first</span><b>${esc(f.signals[0]?.name || '')}</b></a>
        <a class="g-tile go" href="#p-start"><span class="k">Start with</span><b>${esc(f.first_workflow.name)}</b></a>
      </div>
      <p class="g-money"><span class="k">How you make money</span>${esc(f.how_it_makes_money)}</p>
      ${confirmed ? '' : `<p class="sub">About 5 minutes to read. Check each part, then confirm at the end.${S.status === 'interview' ? ' To include details you added since this draft, use Request changes at the end.' : ''}</p>`}
    </section>

    <section class="part" id="p-strategy" aria-labelledby="h-strategy">
      ${head('strategy', 1, 'Your strategy', 'The risk you take on purpose to win customers.')}
      <blockquote class="quote">${esc(f.strategy.name)}</blockquote>
      <div class="rows">
        <div class="row"><p class="k">What you offer</p><p>${esc(f.strategy.what_you_offer)}</p></div>
        <div class="row good"><p class="k">Why it wins</p><p>${esc(f.strategy.why_it_wins)}</p></div>
        <div class="row bad"><p class="k">Where it can cost you</p><p>${esc(f.strategy.where_it_can_cost)}</p></div>
      </div>
    </section>

    <section class="part" id="p-journey" aria-labelledby="h-journey">
      ${head('journey', 2, 'Your journey', 'Each step, the value it creates, and the moment to watch.')}
      <ol class="journey">${f.stages.map((st, i) => `<li><span class="j-n">${i + 1}</span><div><b>${esc(st.name)}</b><p class="sub">${esc(st.what_happens)}</p>
        <p class="vr good"><i aria-hidden="true"></i><span class="vh">Value: </span>${esc(st.value_created)}</p><p class="vr bad"><i aria-hidden="true"></i><span class="vh">Watch: </span>${esc(st.risk)}</p></div></li>`).join('')}</ol>
    </section>

    <section class="part" id="p-watch" aria-labelledby="h-watch">
      ${head('watch', 3, 'Watch list', `${f.signals.length} moments that protect your profit, cash and customers. Tap each one to see what to do.`)}
      <div class="watches">${watch}</div>
    </section>

    <section class="part" id="p-numbers" aria-labelledby="h-numbers">
      ${head('numbers', 4, 'Your numbers', 'Four numbers tell you if the plan is working: one each for profit, cash, customers and your team.')}
      <div class="tiles">${numbers}</div>
    </section>

    <section class="part" id="p-start" aria-labelledby="h-start">
      ${head('start', 5, 'Start here', esc(f.first_workflow.why_first))}
      <p class="start-name">${esc(f.first_workflow.name)}</p>
      <ol class="todo">${f.first_workflow.steps.map((st, i) => `<li><label><input type="checkbox" data-step="${i}" ${saved.steps.includes(i) ? 'checked' : ''}><span>${esc(st)}</span></label></li>`).join('')}</ol>
      <h3 class="roles-h">Who does what</h3>
      <ul class="roles">${f.roles.map(r => `<li><b>${esc(r.role)}</b><span>${esc(r.responsibilities)}</span></li>`).join('')}</ul>
    </section>

    <section class="part" id="p-check" aria-labelledby="h-check">
      ${head('check', 6, confirmed ? 'What we assumed' : 'Check and confirm', confirmed ? '' : 'We assumed these. Is each one right?')}
      ${checks ? `<ul class="checks">${checks}</ul>` : ''}
      <div class="actions">
        ${confirmed ? '' : `<p class="ready" id="ready" aria-live="polite"></p>
        <button class="btn" id="confirm" type="button">Confirm my one-page plan</button>
        <button class="btn ghost" id="revise" type="button" ${S.revisionsLeft ? '' : 'disabled'}>Request changes (${S.revisionsLeft} left)</button>`}
        <button class="btn ghost" id="print" type="button">Print or save as PDF</button>
      </div>
      <div id="err" class="msg err" role="alert" hidden style="margin-top:14px"></div>
      <div class="danger-zone"><a class="linkbtn" href="/api/session/export">Download my data</a><button class="linkbtn" id="del" type="button">Delete my data</button></div>
    </section>
  </div>`;

  /* reading progress */
  const ready = () => {
    const el = $('ready');
    if (!el) return;
    const left = PARTS.length - saved.read.length;
    const open = f.assumptions.length - Object.keys(saved.checks).length;
    const change = Object.values(saved.checks).filter(v => v === 'change').length;
    el.textContent = change ? `You marked ${change} item${change === 1 ? '' : 's'} as "Not quite". Use Request changes and we will redraft your plan.`
      : left > 0 ? `${left} part${left === 1 ? '' : 's'} left to read. You can still confirm now.`
      : open > 0 ? `${open} item${open === 1 ? '' : 's'} above still to check.` : 'Everything is read and checked. Confirm when it feels right.';
  };
  const markRead = id => {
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
  const chipObserver = new IntersectionObserver(entries => entries.forEach(e => {
    if (!e.isIntersecting) return;
    view.querySelectorAll('.plan-chips a').forEach(a => a.classList.toggle('now', a.dataset.part === e.target.id.slice(2)));
    const now = view.querySelector('.plan-chips a.now'), row = view.querySelector('.plan-chips');
    if (now && row) row.scrollTo({ left: now.parentElement.offsetLeft - 8, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }), { rootMargin: '-30% 0px -60% 0px' });
  PARTS.forEach(([id]) => chipObserver.observe($(`p-${id}`)));

  /* interactions */
  view.addEventListener('change', e => {
    const i = e.target.dataset?.step;
    if (i === undefined) return;
    const n = Number(i);
    saved.steps = e.target.checked ? [...new Set([...saved.steps, n])] : saved.steps.filter(x => x !== n);
    save();
  });
  view.addEventListener('click', async e => {
    const c = e.target.closest('[data-check]');
    if (c) {
      const i = c.dataset.check, v = c.dataset.v;
      saved.checks[i] = v; save();
      const li = c.closest('.chk');
      li.className = `chk ${v}`;
      li.querySelectorAll(".ck").forEach(b => { const on = b.dataset.v === v; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
      ready();
      if (v === 'change' && S.revisionsLeft) reviseDialog(/\?\s*$/.test(f.assumptions[i]) ? `About: ${f.assumptions[i]}\nThe answer is: ` : `Not quite right: ${f.assumptions[i]}\nWhat is actually true: `);
      return;
    }
    const cp = e.target.closest('.copy');
    if (cp) {
      try { await navigator.clipboard.writeText(cp.dataset.copy); cp.textContent = 'Copied'; setTimeout(() => { cp.textContent = 'Copy message'; }, 2000); } catch { /* no clipboard */ }
    }
  });

  $('confirm')?.addEventListener('click', async e => {
    const button = e.currentTarget;
    if (button.disabled) return;
    button.disabled = true; button.textContent = 'Confirming your plan…';
    try { S = { ...S, ...(await api('/api/session/confirm', {})) }; window.scrollTo(0, 0); render(); }
    catch (err) { showErr(err.message); button.disabled = false; button.textContent = 'Confirm my one-page plan'; }
  });
  $('revise')?.addEventListener('click', () => reviseDialog());
  $('print').addEventListener('click', () => window.print());
  $('del').addEventListener('click', deleteDialog);
  if (confirmed) bindPilotAccess();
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
  openDialog(`<h2 id="dlg-h">What should we change?</h2>
    <p class="sub">Describe what is wrong or missing. We will redraft your plan. ${S.revisionsLeft} revision${S.revisionsLeft === 1 ? '' : 's'} left.</p>
    <label for="fb">Your changes</label><textarea id="fb" maxlength="2000" placeholder="For example: the final payment is due on handover, not 7 days after.">${esc(prefill)}</textarea>
    <div id="dlg-err" class="msg err" role="alert" hidden></div>
    <div class="row"><button class="btn" id="fb-go" type="button">Update my one-page plan</button><button class="btn ghost" type="button" data-close>Cancel</button></div>`);
  $('fb-go').addEventListener('click', async () => {
    const feedback = $('fb').value.trim();
    if (!feedback) { $('dlg-err').textContent = 'Please describe the change.'; $('dlg-err').hidden = false; return; }
    $('fb-go').disabled = true; $('fb-go').textContent = 'Starting…';
    try { S = { ...S, ...(await api('/api/session/revise', { feedback })) }; closeDialog(); window.scrollTo(0, 0); render(); }
    catch (e) { $('dlg-err').textContent = e.message; $('dlg-err').hidden = false; $('fb-go').disabled = false; $('fb-go').textContent = 'Update my one-page plan'; }
  });
}

function deleteDialog() {
  openDialog(`<h2 id="dlg-h">Delete all your data?</h2>
    <p>This permanently deletes your answers, business map and plan. It cannot be undone. You may want to download your data first.</p>
    <div class="row"><button class="btn" id="del-go" type="button">Yes, delete everything</button><button class="btn ghost" type="button" data-close>Keep my data</button></div>`);
  $('del-go').addEventListener('click', async () => {
    try { await api('/api/session/delete', {}); closeDialog(); S = null; $('save-exit').hidden = true; $('stepper').innerHTML = ''; $('where').textContent = '';
      view.innerHTML = `<div class="narrow card"><h2>Your data has been deleted</h2><p>Thank you for trying BaseLattice.</p><a class="btn" href="/">Back to the website</a></div>`; }
    catch (e) { closeDialog(); showErr(e.message); }
  });
}

$('save-exit').addEventListener('click', () => {
  openDialog(`<h2 id="dlg-h">Continue later</h2>
    <p>Your sent answers are saved. On this device, just come back to this page. On another device, use your private resume link:</p>
    ${S?.status === 'interview' && answerDraft.trim() ? '<p class="msg">You have an unsent answer. Choose “Keep going” and send it before leaving to save it.</p>' : ''}
    <div class="copyrow"><input id="rl" readonly value="${esc(S?.resumeUrl || '')}" aria-label="Resume link"><button class="btn sm" id="cp" type="button">Copy</button></div>
    <p class="sub" style="margin-top:10px">Keep this link private. Anyone with it can open your onboarding.</p>
    <div class="row"><a class="btn ghost" href="/">Go to the website</a><button class="btn ghost" type="button" data-close>Keep going</button></div>`);
  $('cp').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText($('rl').value); $('cp').textContent = 'Copied'; } catch { $('rl').select(); }
  });
});

/* ---------- boot ---------- */
api('/api/session').then(s => { S = s; render(); }).catch(err => {
  view.setAttribute('aria-busy', 'false');
  $('where').textContent = '';
  view.innerHTML = `<div class="narrow card"><h2>We could not find your onboarding</h2><p>${esc(err.status === 401 ? 'Use your invite code to start, or open your resume link.' : err.message)}</p><a class="btn" href="start.html">Go to the start page</a></div>`;
});
}

// Printing shows every detail.
window.addEventListener('beforeprint', () => document.querySelectorAll('details').forEach(d => { d.open = true; }));
