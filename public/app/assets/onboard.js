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

const STEPS = ['Access', 'Privacy', 'Your business', 'Your plan'];
function stepper(now) {
  $('stepper').innerHTML = STEPS.map((t, i) => `<li class="${i < now ? 'done' : i === now ? 'now' : ''}"${i === now ? ' aria-current="step"' : ''}>${t}</li>`).join('');
  $('where').textContent = `Step ${now + 1} of 4: ${STEPS[now]}`;
  document.body.classList.toggle('chat-mode', now === 2);
  $('nav-tools')?.toggleAttribute('hidden', now !== 2);
  if (typeof syncCompact === 'function') syncCompact();
}

function render() {
  if (!S) return;
  rodoTeamIntro?.destroy(); rodoTeamIntro = null;
  releaseMapFocus(false);
  planObserver?.disconnect(); planChipObserver?.disconnect();
  view.setAttribute('aria-busy', 'false');
  $('save-exit').hidden = false;
  if (S.status === 'consent') return renderConsent();
  if (S.status === 'generating') return renderGenerating();
  if (S.status === 'interview' && !S.framework) renderInterview(); else renderFramework();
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
  const a = $('answer'); if (a) { a.style.height = 'auto'; a.style.height = `${Math.min(a.scrollHeight, on ? 80 : 168)}px`; }
}
document.addEventListener('focusin', () => { clearTimeout(compactBlur); syncCompact(); });
// Wait a moment after blur, so a tap on Send lands before the layout grows back.
document.addEventListener('focusout', () => { clearTimeout(compactBlur); compactBlur = setTimeout(syncCompact, 300); });
if (window.visualViewport) {
  const fit = () => { document.documentElement.style.setProperty('--vvh', `${visualViewport.height}px`); syncCompact(); };
  visualViewport.addEventListener('resize', fit); fit();
} else addEventListener('resize', syncCompact);
/* The server reports one active draft request. It does not report internal phases. */
let genStarted = 0, generationCheckBusy = false;
function generationWaitTime() {
  const seconds = Math.max(0, Math.floor((Date.now() - genStarted) / 1000));
  return seconds < 60 ? `${seconds} seconds since this request started.` : `${Math.floor(seconds / 60)} minute${seconds < 120 ? '' : 's'} since this request started.`;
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
    if ($('gen-status')) $('gen-status').textContent = 'Request accepted. Your draft is not ready yet.';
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
function renderGenerating() {
  stepper(3);
  view.setAttribute('aria-busy', 'false');
  const redraft = !!S.framework;
  const startedAt = Date.parse(S.generation?.startedAt);
  if (!genStarted) genStarted = Number.isFinite(startedAt) ? startedAt : Date.now();
  view.innerHTML = `<section class="gen-screen" aria-labelledby="gen-h">
    ${Voice.avatar(120, 'idle', 'researcher')}
    <p class="onboarding-eyebrow">Rodo · draft requested</p>
    <h1 id="gen-h">${redraft ? 'Your updated plan is requested' : 'Your first plan is requested'}</h1>
    <p class="lead" id="gen-status" role="status" aria-live="polite">Request accepted. Your draft is not ready yet.</p>
    <p class="sub" id="gen-elapsed">${generationWaitTime()}</p>
    <p class="sub">The status changes when your draft is ready. You can keep your private planning link and return later.</p>
    <p class="msg" id="gen-connection" hidden></p>
    <div class="row"><button class="btn ghost" id="gen-check" type="button">Check status</button><button class="btn ghost" id="gen-later" type="button">Continue later</button></div>
  </section>`;
  $('gen-check').addEventListener('click', checkGeneration);
  $('gen-later').addEventListener('click', () => $('save-exit').click());
  clearTimeout(pollTimer);
  pollTimer = setTimeout(checkGeneration, 4000);
}

/* ---------- step 2: privacy ---------- */
function renderConsent() {
  stepper(1);
  view.innerHTML = `<div class="consent-layout"><section class="consent-card" aria-labelledby="consent-title">
    <p class="onboarding-eyebrow">Your business. Your control.</p>
    <h1 id="consent-title">Before we get started.</h1>
    <p class="lead">Start with a change or decision in your business. Rodo learns the wider picture as you talk. Read how your information is used before you begin.</p>
    ${window.RodoTeam?.html({ compact: true, selected: 'analyst' }) || ''}
    <ul class="ticks">
      <li><b>How your information is used.</b> The privacy notice explains access by the BaseLattice operator and service providers.</li>
      <li><b>Rodo drafts. You decide.</b> Our AI provider processes your answers to ask questions and prepare your plan. They are not used to train AI models.</li>
      <li><b>Never sold.</b> We do not sell your business information.</li>
      <li>Please leave out names and contact details of customers or staff. Roles are enough.</li>
      <li><b>Your data controls.</b> Download or delete your planning and workspace records. The privacy notice explains which separate records remain.</li>
    </ul>
    <p class="consent-more">Go at your own pace. Your sent answers save as you go.</p>
    <div class="consent-bar">
      <label class="check"><input type="checkbox" id="agree" aria-describedby="err"><span>I have read this and the <a href="/privacy" target="_blank" rel="noopener">privacy notice</a>, and I agree.</span></label>
      <div id="err" class="msg err" role="alert" hidden></div>
      <button class="btn block" id="go" type="button">Start with what matters</button>
    </div>
  </section></div>`;
  rodoTeamIntro = window.RodoTeam?.bind(view) || null;
  $('go').addEventListener('click', async () => {
    if ($('go').disabled) return;
    if (!$('agree').checked) { $('err').textContent = 'Please agree to the privacy notice to continue.'; $('err').hidden = false; $('agree').setAttribute('aria-invalid', 'true'); $('agree').focus(); return; }
    $('agree').setAttribute('aria-invalid', 'false');
    $('err').hidden = true;
    $('go').disabled = true;
    $('go').textContent = 'Opening your conversation…';
    view.setAttribute('aria-busy', 'true');
    try { S = { ...S, ...(await api('/api/session/consent', { agree: true })) }; render(); window.scrollTo(0, 0); }
    catch (e) { view.setAttribute('aria-busy', 'false'); $('err').textContent = e.message; $('err').hidden = false; $('go').disabled = false; $('go').textContent = 'Start with what matters'; }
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
    <summary><div class="maphead"><span>Your business summary</span><span>${captured} of ${S.sections.length} topics have notes</span></div>
      <span class="sub">Based on what you shared. A captured topic may still contain assumptions or unknowns.</span>
      <span class="sub">${mapOpen ? 'Hide summary' : 'See what we have so far'}</span></summary>
    <ul class="secs">${items}</ul>
  </details>`;
}

/* Short, quiet sounds for sending and receiving, made in the browser (no audio files).
   Off when the owner turns them off; the choice is remembered on this device. */
const chime = (() => {
  let ctx = null;
  const on = () => { try { return localStorage.getItem('bl-sound') === 'on'; } catch { return false; } };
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
const soundIcon = on => `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M3 6h2l3-2.5v9L5 10H3z" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/>${on ? '<path d="M10.5 5.5a3.5 3.5 0 0 1 0 5M12.3 3.8a6 6 0 0 1 0 8.4" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>' : '<path d="m10.5 6 3.5 4m0-4-3.5 4" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>'}</svg>`;

/* Business notes: what Rodo has understood, grouped, and marked by where each point comes from. */
const NOTE_GROUPS = [['understanding', 'Business understanding'], ['advantage', 'Why customers choose you'], ['decision', 'Commercial decisions'], ['figure', 'Figures'], ['risk', 'Potential risks'], ['operations', 'How the work gets done'], ['opportunity', 'Opportunities']];
// Confirmed facts, estimates and unknowns are kept apart, so nothing looks more certain than it is.
const NOTE_KIND = { fact: 'You said', estimate: 'Your estimate', calculation: 'Calculated', interpretation: 'Rodo’s read', assumption: 'To confirm', unknown: 'Not confirmed' };
let noteEditing = null;      // note id being corrected
let freshTurn = -1;          // notes from this turn are new
let freshSeen = true;        // the owner has seen the newest notes
let notesClosedByOwner = false;
let wasWelcome = null;
let savedAt = 0;
let helpOpen = false;
let entryMode = 'change';  // welcome: start from the business story, or from what has changed
const ENTRY = {
  story: { q: 'What made your last customer say yes?', sub: 'One detail is enough.', starter: 'My last customer said yes because ', tip: 'Who they were, what they needed, and why they picked you.', switch: 'Something has changed? Start there' },
  change: { q: 'What has changed or needs a decision in your business right now?', sub: 'A rough detail is enough. “I don’t know yet” is a useful answer too.', starter: 'What changed: ', tip: 'What happened, how much is at stake, and when you need to decide.', switch: 'Start with the story of my business instead' },
};
const LOCK = '<svg width="12" height="12" viewBox="0 0 12 12" fill="none" aria-hidden="true"><rect x="2" y="5.5" width="8" height="5.5" rx="1.2" stroke="currentColor"/><path d="M4 5.5V4a2 2 0 0 1 4 0v1.5" stroke="currentColor"/></svg>';
const CHECK = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
const CLOSE_ICON = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>';
// Rodo on the welcome screen: the waving picture with eyelids that blink now and then.
const WELCOME_RODO = `<div class="iv-rodo" aria-hidden="true"><span class="iv-glow"></span><span class="iv-fig"><img src="/app/assets/rodo-wave.webp" width="436" height="520" alt="" decoding="async"><svg class="iv-lids" viewBox="0 0 436 520" focusable="false"><defs><filter id="ivsoft" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation=".7"/></filter></defs><g filter="url(#ivsoft)"><g class="lid"><ellipse cx="147" cy="174.5" rx="18" ry="19.5" fill="#dacab5"/><path d="M132 177.5 Q147 186.59 162 177.5" fill="none" stroke="#2b211d" stroke-width="2.6" stroke-linecap="round"/></g><g class="lid"><ellipse cx="279.7" cy="175.4" rx="18.5" ry="20" fill="#c7b39b"/><path d="M264.2 178.4 Q279.7 187.8 295.2 178.4" fill="none" stroke="#2b211d" stroke-width="2.6" stroke-linecap="round"/></g></g></svg></span></div>`;
// Sent answers are saved on the server; an unsent draft lives only in this tab until Send succeeds.
const savedHtml = () => (savedAt && Date.now() - savedAt < 3500 ? `<span class="iv-saved" id="iv-status" role="status">${CHECK}Saved</span>`
  : answerDraft.trim() ? `<span class="iv-priv iv-draft" id="iv-status">${LOCK}Unsent draft · this tab only</span>`
  : `<span class="iv-priv" id="iv-status">${LOCK}Sent answers saved</span>`);

function notesHtml() {
  const notes = S.notes || [];
  const groups = NOTE_GROUPS.map(([g, label]) => {
    const list = notes.filter(n => n.group === g);
    if (!list.length) return '';
    return `<section class="ng"><h3>${label}</h3><ul>${list.map(n => `<li class="note k-${n.kind}${n.turn === freshTurn && !freshSeen ? ' fresh' : ''}">${noteEditing === n.id
      ? `<form data-note-save="${esc(n.id)}"><label class="vh" for="ned">Correct this note</label><textarea id="ned" maxlength="240">${esc(n.text)}</textarea><p class="msg err" data-note-error role="alert" hidden></p><div class="row"><button class="btn sm" type="submit">Save</button><button class="btn sm ghost" type="button" data-note-cancel>Cancel</button><button class="btn sm ghost" type="button" data-note-remove="${esc(n.id)}">Remove</button></div></form>`
      : `<span class="tag">${NOTE_KIND[n.kind] || ''}${n.edited ? ' · corrected by you' : ''}</span><p>${esc(n.text)}</p><div class="note-acts">${S.messages[n.source]?.role === 'user' ? `<button type="button" data-src="${n.source}">See where</button>` : ''}<button type="button" data-note-edit="${esc(n.id)}" ${sending ? 'disabled' : ''}>Correct</button></div>`}</li>`).join('')}</ul></section>`;
  }).join('');
  const insight = S.insight ? `<section class="ng"><h3>Early read</h3><ul><li class="note k-interpretation"><span class="tag">Rodo’s read</span><p>${esc(S.insight)}</p></li></ul></section>` : '';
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
  stepper(2);
  // Welcome until the first answer; then the conversation.
  const welcome = !S.messages.some(m => m.role === 'user');
  const entering = wasWelcome === true && !welcome;
  wasWelcome = welcome;
  if (shownMsgs < 0) shownMsgs = S.messages.length;
  const lastAi = S.messages.map(m => m.role).lastIndexOf('assistant');
  const msgs = S.messages.map((m, i) => {
    const pop = i >= shownMsgs ? ' pop' : '';
    if (m.role === 'user') return `<div class="say me${pop}" id="m-${i}"><span class="who vh">You</span>${esc(m.content)}</div>`;
    const who = `<span class="who vh">${Voice.NAME}</span>`;
    return i === lastAi && !sending
      ? `<div class="say ai now${pop}" id="m-${i}">${Voice.avatar(40, 'idle')}<p>${who}${esc(m.content)}</p></div>`
      : `<div class="say ai${pop}" id="m-${i}">${who}${esc(m.content)}</div>`;
  }).join('');
  shownMsgs = S.messages.length;
  const canType = !sending && S.turnsLeft !== 0;
  const done = S.sections.filter(x => x.status === 'done').length;
  const started = S.sections.filter(x => x.status === 'partial').length;
  const gen = S.canGenerate ? `<div class="gen gen-ai">
      ${Voice.avatar(54, 'idle')}
      <p><b>${S.ready || S.turnsLeft === 0 ? 'Your answers are ready for a draft.' : 'You can create your first draft now.'}</b><span class="gen-more"> ${S.ready || S.turnsLeft === 0 ? 'Review it and make it yours.' : 'Add more detail, or review a draft first.'}</span></p>
      <button class="btn sm gen-btn" id="generate" type="button" ${sending ? 'disabled' : ''}>${SPARK}Create my plan</button>
    </div>` : S.turnsLeft === 0 ? `<p class="msg">Your sent answers are saved. More business context is needed for a useful plan, and the question limit has been reached. Keep your planning link and <a href="mailto:hello@baselattice.com">contact BaseLattice for help</a>.</p>` : '';
  const canVoice = Voice.canListen && canType;
  const name = (S.messages[0]?.content.match(/^(?:Hi|Welcome) ([^,.]+)[,.]/) || [])[1] || '';
  const hello = `<div class="iv-hello">
      ${WELCOME_RODO}
      <p class="iv-hi">Hi${name ? ` ${esc(name)}` : ''}, I’m ${Voice.NAME}.</p>
      <h1 class="iv-q">${ENTRY[entryMode].q}</h1>
      <p class="iv-sub">${ENTRY[entryMode].sub}</p>
      <button class="iv-switch" id="entry-switch" type="button" ${canType ? '' : 'disabled'}>${ENTRY[entryMode].switch}</button>
    </div>`;
  const placeholder = S.turnsLeft === 0 ? 'Your questions are complete' : welcome ? 'A quick example is perfect…' : Voice.canListen ? 'Type or talk your answer…' : 'Type your answer…';
  const left = `<div class="discovery-choices">${welcome ? `<button class="iv-help" id="help-start" type="button" ${canType ? '' : 'disabled'}>${SPARK}Help me start</button>` : ''}${canType ? `<button class="skip-q" id="skip-q" type="button">${S.canGenerate ? 'Skip this question' : 'Skip for now'}</button><button class="skip-q" id="unknown-q" type="button"${answerDraft.trim() ? ' disabled' : ''}>I don’t know yet</button>` : ''}</div>`;
  const newNotes = (S.notes || []).filter(n => n.turn === freshTurn).length;

  // One header: the logo on the left; notes, sound and "Continue later" on the right.
  let tools = $('nav-tools');
  if (!tools) { tools = document.createElement('div'); tools.id = 'nav-tools'; tools.className = 'nav-tools'; $('save-exit').before(tools); }
  tools.hidden = false;
  tools.innerHTML = `<button class="icon-btn sound" id="sound" type="button" aria-pressed="${chime.on()}" aria-label="Chat sounds ${chime.on() ? 'on' : 'off'}">${soundIcon(chime.on())}</button>
    <button class="map-btn" id="map-open" type="button" aria-controls="chat-side" aria-expanded="${mapPanel}">${welcome ? 'Topics' : 'Notes'}${!mapPanel && !freshSeen && newNotes ? `<span class="nb" aria-label="${newNotes} new">+${newNotes}</span>` : ''}</button>`;

  view.innerHTML = `<div class="chat-app iv ${welcome ? 'iv-welcome' : 'iv-chat'}${entering ? ' iv-enter' : ''}${mapPanel ? ' show-map' : ''}" id="chat-app">
    <section class="chat-pane" aria-label="Interview">
      ${welcome ? `<div class="thread iv-opening" id="thread" aria-label="Your conversation">${hello}</div>` : `<div class="thread" id="thread" aria-label="Your conversation">${msgs}${sending ? `<div class="say ai pop typing-say" role="status">${Voice.avatar(34, 'thinking')}<span class="wait-note" id="wait-note">Reading your answer…</span></div>` : ''}</div>`}
      <div class="chat-foot">
        ${gen}
        ${answerNotice ? `<p class="msg discovery-notice" role="status">${esc(answerNotice)}</p>` : ''}
        ${uncertainAnswer ? `<button class="btn sm ghost" id="check-answer" type="button"${checkingAnswer ? ' disabled' : ''}>${checkingAnswer ? 'Checking saved conversation…' : 'Check saved conversation'}</button>` : ''}
        <div id="err" class="msg err" role="alert" hidden></div>
        <form class="composer" id="composer">
          <label for="answer" class="vh">Your answer</label>
          <span class="vh" id="answer-hint">${S.turnsLeft === 0 ? 'Create your plan from your saved answers.' : 'Leave out names of customers or staff.'}</span>
          <div class="rz">
            <textarea id="answer" rows="1" maxlength="3000" placeholder="${placeholder}" aria-describedby="answer-hint" ${canType ? '' : 'disabled'}>${esc(answerDraft)}</textarea>
            ${canVoice ? `<button class="rz-btn${dictating ? ' on' : ''}" id="dictate" type="button" aria-pressed="${dictating}" aria-label="${dictating ? 'Stop dictation' : 'Dictate your answer'}">${Voice.ICONS.MIC}</button>` : ''}
            <button class="rz-btn rz-go rz-send" type="submit" aria-label="${sending ? 'Sending' : 'Send answer'}" ${canType && answerDraft.trim() ? '' : 'disabled'} ${canVoice && !answerDraft.trim() ? 'hidden' : ''}>${Voice.ICONS.SEND}</button>
            ${canVoice ? `<button class="rz-btn rz-go" id="talk" type="button" aria-label="Talk with ${Voice.NAME} by voice" ${answerDraft.trim() ? 'hidden' : ''}>${Voice.ICONS.TALK}</button>` : ''}
          </div>
          ${dictating ? `<p class="rz-note" role="status">${Voice.PRIVACY}</p>` : ''}
          ${helpOpen && welcome ? `<p class="iv-tip">${ENTRY[entryMode].tip}</p>` : ''}
          <div class="iv-under">${left}${savedHtml()}</div>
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
        <details class="topics" id="topics"${welcome ? ' open' : ''}><summary><span>View all ${S.sections.length} topics</span><span class="tc">${done} covered${started ? ` · ${started} started` : ''}</span></summary>${mapHtml()}</details>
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
  $('check-answer')?.addEventListener('click', checkSavedAnswer);
  const answer = $('answer'), sendBtn = $('composer').querySelector('.rz-send'), talkBtn = $('talk');
  const grow = () => { answer.style.height = 'auto'; answer.style.height = `${Math.min(answer.scrollHeight, document.body.classList.contains('iv-compact') ? 80 : 168)}px`; };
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
  $('sound').addEventListener('click', e => {
    const on = chime.toggle(), b = e.currentTarget;
    b.setAttribute('aria-pressed', on);
    b.setAttribute('aria-label', `Chat sounds ${on ? 'on' : 'off'}`);
    b.innerHTML = soundIcon(on);
    if (on) chime.receive();
  });
  $('map-open').addEventListener('click', () => {
    if (mapPanel) { notesClosedByOwner = true; mapPanel = false; releaseMapFocus(false); renderInterview(); return; }
    mapPanel = true; mapOpen = true; freshSeen = true;
    renderInterview();
    if (mobileMap.matches) syncMapFocus();
  });
  $('map-close').addEventListener('click', () => { notesClosedByOwner = true; mapPanel = false; releaseMapFocus(); syncMapFocus(false); renderInterview(); });
  $('help-start')?.addEventListener('click', () => {
    helpOpen = true;
    if (!answerDraft.trim()) answerDraft = ENTRY[entryMode].starter;
    renderInterview();
    const a = $('answer'); a.focus(); a.setSelectionRange(a.value.length, a.value.length);
  });
  $('entry-switch')?.addEventListener('click', () => {
    const starter = ENTRY[entryMode].starter;
    entryMode = entryMode === 'story' ? 'change' : 'story';
    if (answerDraft === starter) answerDraft = helpOpen ? ENTRY[entryMode].starter : '';
    renderInterview();
    $('answer')?.focus();
  });
  bindNotes();
  $('generate')?.addEventListener('click', generate);
  $('dictate')?.addEventListener('click', toggleDictation);
  talkBtn?.addEventListener('click', startTalk);
  $('mapbox').open = true;   // the map pane always shows every part
  const t = $('thread');
  if (t) {
    const keep = threadKeep, grew = !keep || keep.count !== S.messages.length || keep.sending !== sending;
    t.scrollTop = !keep || keep.follow || grew ? t.scrollHeight : keep.top;
    answer.addEventListener('focus', () => { const follow = nearEnd(t); setTimeout(() => { if (follow) t.scrollTop = t.scrollHeight; }, 250); });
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
    const text = Date.now() - t0 >= 16000 ? 'Still waiting for a reply. Your question has not changed.' : 'Waiting for a reply…';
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
    onError: code => { dictating = false; renderInterview(); showErr(code === 'not-allowed' || code === 'service-not-allowed' ? 'Allow the microphone for this site to dictate, or type your answer.' : 'Dictation stopped. Please try again or type your answer.'); },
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
    send: async text => { await send(false, text); if (S.turnsLeft === 0 || S.ready) return `${lastAi()} When you are ready, choose Create my plan.`; return lastAi(); },
    onClose: ({ draft }) => { if (draft) answerDraft = draft; renderInterview(); $('answer')?.focus(); },
  });
}

const SKIP_TEXT = 'I’d rather skip this one.';
async function checkSavedAnswer() {
  if (!uncertainAnswer || checkingAnswer) return;
  checkingAnswer = true;
  const pending = uncertainAnswer;
  try {
    const latest = await api('/api/session');
    const at = latest.messages.findIndex((message, i) => i >= pending.beforeCount && message.role === 'user' && message.content === pending.text);
    S = { ...S, ...latest };
    if (at >= 0 && latest.messages.slice(at + 1).some(message => message.role === 'assistant')) {
      uncertainAnswer = null;
      if (answerDraft === pending.text) answerDraft = '';
      answerNotice = 'Your answer and reply were already saved. No second request was sent.';
    } else if (at >= 0) {
      answerNotice = 'Your answer was received, but a saved reply is not available yet. Check again before sending another answer.';
    } else {
      uncertainAnswer = null;
      answerNotice = 'This answer was not found in your saved conversation. Your text is still here; choose Send when you want to try again.';
    }
    if (S.status === 'interview' && !S.framework) renderInterview(); else render();
  } catch (error) { showErr(error.message); }
  finally {
    checkingAnswer = false;
    if ($('check-answer')) { $('check-answer').disabled = false; $('check-answer').textContent = 'Check saved conversation'; }
  }
}
async function send(skip = false, spoken = null) {
  if (uncertainAnswer) { await checkSavedAnswer(); return; }
  const typed = spoken ?? $('answer').value.trim();
  const text = skip ? SKIP_TEXT : typed;
  if (!text || sending || generating || S.turnsLeft === 0) return;
  if (dictating) { Voice.abort(); dictating = false; }
  const beforeCount = S.messages.length;
  answerNotice = '';
  sending = true;
  if (!skip) answerDraft = '';
  S.messages = [...S.messages, { role: 'user', content: text }];
  chime.send();
  renderInterview();
  startWaitNotes();
  try {
    const first = !S.messages.slice(0, -1).some(m => m.role === 'user');
    const route = first && entryMode === 'change' ? { route: 'change' } : {};
    S = { ...S, ...(await api('/api/session/answer', skip ? { skip: true, ...route } : { text, ...route })) };
    sending = false; helpOpen = false;
    savedAt = Date.now();
    if (S.turn !== freshTurn) { freshTurn = S.turn; freshSeen = false; }
    if (!mobileMap.matches && !notesClosedByOwner && (S.notes || []).length) mapPanel = true;
    chime.receive();
    renderInterview();
    $('answer').focus();
    setTimeout(() => { const el = $('iv-status'); if (el && Date.now() - savedAt >= 3400) el.outerHTML = savedHtml(); }, 3600);
  } catch (err) {
    sending = false;
    S.messages = S.messages.slice(0, -1);
    if (!skip) answerDraft = text;
    if (err.network) uncertainAnswer = { text, beforeCount };
    renderInterview();
    showErr(err.network ? err.message : skip || spoken ? err.message : `${err.message} Your answer is still in the box, so you can send it again.`);
    $('answer').focus();
    if (spoken) throw err;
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

function pilotReadyHtml() {
  const access = currentPilotAccess();
  const valid = access && access.expires > Date.now();
  const prepared = !!S.pilot;
  const active = S.pilot?.status === 'active';
  const until = valid ? new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Dubai' }).format(new Date(access.expires)) + ' UAE time' : '';
  const delivery = valid && access.email?.sent
    ? `Check ${access.email.to ? esc(access.email.to) : 'your email'} for your sign-in link.`
    : valid ? 'Email could not be sent. Use your private link below.' : '';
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

function renderFramework() {
  clearTimeout(pilotAccessTimer);
  stepper(3);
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

    ${confirmed ? pilotReadyHtml() : `<div class="flow-note">${Voice.avatar(52, 'wave', 'researcher')}<p><b>${Voice.getRoleMeta('researcher').fullLabel}</b><br>Prepared from your answers. Review it, make corrections, then approve your plan.</p></div>`}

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
  ready();
  if (confirmed) bindPilotAccess();
}

/* Status follows completed requests. There are no timed or invented setup milestones. */
function showBuilding() {
  const el = document.createElement('div');
  el.className = 'build-layer';
  el.setAttribute('role', 'status');
  el.setAttribute('aria-live', 'polite');
  el.innerHTML = `<div class="build-box">${Voice.avatar(120, 'idle')}<h2>Saving your approval</h2><p data-build-status>Waiting for confirmation that your plan is approved.</p></div>`;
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
    <p class="sub">Describe what is wrong or missing. Rodo will prepare a new draft. ${S.revisionsLeft} revision${S.revisionsLeft === 1 ? '' : 's'} left.</p>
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

$('save-exit').addEventListener('click', () => {
  openDialog(`<h2 id="dlg-h">Pick up where you left off</h2>
    <p>Your sent answers are saved. Return to this page on this device, or use your private planning link on another device:</p>
    ${S?.status === 'interview' && answerDraft.trim() ? '<p class="msg">Your unsent answer is kept only in this tab. Choose “Keep going” to send it or copy it before leaving. It will be lost if this tab is reloaded or closed.</p>' : ''}
    <div class="copyrow"><input id="rl" readonly value="${esc(S?.resumeUrl || '')}" aria-label="Private planning link"><button class="btn sm" id="cp" type="button">Copy link</button></div>
    <p class="sub" style="margin-top:10px">Keep this link private. Anyone with it can open your saved planning conversation.</p>
    <div class="row"><a class="btn ghost" href="/">Go to the website</a><button class="btn ghost" type="button" data-close>Keep going</button></div>`);
  $('cp').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText($('rl').value); $('cp').textContent = 'Copied'; } catch { $('rl').select(); }
  });
});

window.addEventListener('beforeunload', event => {
  if (S?.status === 'interview' && (answerDraft.trim() || sending)) {
    event.preventDefault(); event.returnValue = '';
  }
});

/* ---------- boot ---------- */
api('/api/session').then(s => { S = s; render(); }).catch(err => {
  view.setAttribute('aria-busy', 'false');
  $('where').textContent = '';
  view.innerHTML = `<div class="narrow card"><h2>Open your saved planning conversation</h2><p>${esc(err.status === 401 ? 'Use your invitation code, or open your private planning link.' : err.message)}</p><a class="btn" href="/start?invite=1">Enter invitation code</a></div>`;
});
}

// Printing shows every detail.
window.addEventListener('beforeprint', () => document.querySelectorAll('details').forEach(d => { d.open = true; }));
