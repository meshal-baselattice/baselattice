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

async function api(url, body) {
  const r = await fetch(url, body === undefined ? {} : { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(j.error || 'Something went wrong. Please try again.'); e.status = r.status; throw e; }
  return j;
}

const STEPS = ['Access', 'Privacy', 'Your business', 'Your plan'];
function stepper(now) {
  $('stepper').innerHTML = STEPS.map((t, i) => `<li class="${i < now ? 'done' : i === now ? 'now' : ''}"${i === now ? ' aria-current="step"' : ''}>${t}</li>`).join('');
  $('where').textContent = `Step ${now + 1} of 4: ${STEPS[now]}`;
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

function renderInterview() {
  stepper(2);
  const msgs = S.messages.map(m => `<div class="say ${m.role === 'user' ? 'me' : 'ai'}"><span class="who">${m.role === 'user' ? 'You' : 'BaseLattice AI'}</span>${esc(m.content)}</div>`).join('');
  const gen = S.canGenerate ? `<div class="gen">
      <p><b>${S.ready ? 'Your business map is ready.' : 'Your first plan is ready to draft.'}</b> ${S.ready ? 'Create your plan now, or keep answering to add detail.' : 'More detail helps us make it more specific to your business.'}</p>
      <button class="btn ${S.ready ? '' : 'ghost'}" id="generate" type="button" ${sending ? 'disabled' : ''}>Create my one-page plan</button>
    </div>` : `<p class="sub">${Math.max(0, 5 - S.answers)} more answer${5 - S.answers === 1 ? '' : 's'} until you can create your first plan.</p>`;
  view.innerHTML = `<div class="interview-intro"><h1>Let's map how your business works.</h1><p>One question at a time. Rough numbers are fine. Each answer is saved when you send it.</p></div><div class="iv">
    <aside class="iv-side">
      ${mapHtml()}
      ${S.insight ? `<div class="insight"><p class="k">Early insight</p><p>${esc(S.insight)}</p></div>` : ''}
    </aside>
    <section class="iv-main" aria-label="Interview">
      <div class="thread" id="thread" aria-label="Your conversation">${msgs}${sending ? '<div class="say ai" role="status"><span class="typing" aria-label="Preparing your next question"><i></i><i></i><i></i></span></div>' : ''}</div>
      ${gen}
      <div id="err" class="msg err" role="alert" hidden></div>
      <form class="composer" id="composer">
        <label for="answer" class="sub">Your answer</label>
        <textarea id="answer" maxlength="3000" placeholder="Tell us in your own words…" aria-describedby="answer-hint" ${sending || S.turnsLeft === 0 ? 'disabled' : ''}>${esc(answerDraft)}</textarea>
        <div class="row"><span class="hint" id="answer-hint">${S.turnsLeft === 0 ? 'Your questions are complete. Create your plan above.' : 'Leave out names of customers or staff.'}</span><button class="btn sm" type="submit" ${sending || S.turnsLeft === 0 ? 'disabled' : ''}>${sending ? 'Sending…' : 'Send answer'}</button></div>
      </form>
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
  $('answer').addEventListener('input', e => { answerDraft = e.target.value; });
  $('answer').addEventListener('keydown', e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) { e.preventDefault(); send(); } });
  $('generate')?.addEventListener('click', generate);
  const t = $('thread');
  const last = t.lastElementChild;
  if (last && document.activeElement !== $('answer')) last.scrollIntoView({ block: 'nearest', behavior: 'instant' });
}

function showErr(msg) { const el = $('err'); if (el) { el.textContent = msg; el.hidden = false; } }

async function send() {
  const text = $('answer').value.trim();
  if (!text || sending || generating || S.turnsLeft === 0) return;
  sending = true;
  answerDraft = '';
  S.messages = [...S.messages, { role: 'user', content: text }];
  renderInterview();
  try {
    S = { ...S, ...(await api('/api/session/answer', { text })) };
    sending = false;
    renderInterview();
    $('answer').focus();
  } catch (err) {
    sending = false;
    S.messages = S.messages.slice(0, -1);
    answerDraft = text;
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

/* ---------- step 4: framework ---------- */
const KINDS = { profit: 'Profit', cash: 'Cash', customer: 'Customer', team: 'Team' };
function renderFramework() {
  stepper(3);
  const f = S.framework?.data;
  if (!f) { S.status = 'interview'; return renderInterview(); }
  const confirmed = S.framework.confirmed;
  const findPlay = (sig, i) => f.playbooks.find(p => p.signal.toLowerCase().trim() === sig.name.toLowerCase().trim()) || f.playbooks[i];
  const plays = f.signals.map((sig, i) => {
    const p = findPlay(sig, i);
    const hasMsg = p && p.customer_message && !/^no (customer )?message/i.test(p.customer_message.trim());
    return `<article class="play">
      <div class="play-h"><p class="k" style="color:inherit;opacity:.75">When this happens</p><p><b>${esc(sig.name)}</b></p></div>
      <div class="play-b">
        <div><p class="k">Act when</p><p>${esc(sig.act_when)}</p></div>
        ${p ? `<div><p class="k">What to do</p><p><b>${esc(p.next_move)}</b></p>
          <dl class="meta"><div><dt>Who</dt><dd>${esc(p.owner_role)}</dd></div><div><dt>By when</dt><dd>${esc(p.due)}</dd></div></dl></div>
        ${hasMsg ? `<div><p class="k">Message to the customer (approved by ${esc(p.approved_by)})</p><p class="bubble">${esc(p.customer_message)}</p></div>` : ''}` : ''}
        <details class="play-more"><summary>More detail</summary>
          <div><p class="k">Watch for</p><p>${esc(sig.watch_for)}</p></div>
          <div><p class="k">Why it matters</p><p>${esc(sig.why_it_matters)}</p></div>
          ${p ? `<div><p class="k">Your limit</p><p class="rule">${esc(p.guardrail)}</p></div>
          <div><p class="k">Check again</p><p>${esc(p.check_again)}</p></div>
          <ul class="impact"><li><b>If it works</b><span>${esc(p.if_it_works)}</span></li><li><b>If not</b><span>${esc(p.if_not)}</span></li></ul>` : ''}
          <p class="sub">Where you will see it: ${esc(sig.where_to_see_it)}</p>
        </details>
      </div></article>`;
  }).join('');
  const measures = Object.keys(KINDS).map(k => {
    const list = f.measures.filter(m => m.kind === k);
    return list.length ? `<div class="mcol"><h3>${KINDS[k]}</h3><ul>${list.map(m => `<li><b>${esc(m.name)}</b><br><span class="sub">${esc(m.how_to_measure)}. Starting point: ${esc(m.starting_point)}</span></li>`).join('')}</ul></div>` : '';
  }).join('');
  view.innerHTML = `<div class="fw">
    ${confirmed ? `<div class="confirmed" role="status"><p><b>Your plan is confirmed.</b> Your team now has clear next steps. We will be in touch to discuss your pilot.</p></div>` : `<p class="msg">Your one-page plan · Draft ${S.framework.version}. Check the details, request any changes, then confirm when it feels right.${S.status === 'interview' ? ' To include details added since this draft, use Request changes below.' : ''}</p>`}
    <h1>${esc(f.business_name || S.businessName || 'Your framework')}</h1>
    <p class="lead">${esc(f.one_line)}</p>

    <section class="fw-sec"><h2>How your business makes money</h2><p>${esc(f.how_it_makes_money)}</p></section>

    <section class="fw-sec"><h2>Your strategy</h2>
      <div class="fwk"><div class="fwk-strat"><p class="k">The risk you take on purpose</p><p><b>${esc(f.strategy.name)}</b></p></div>
        <div class="fwk-flow wide">
          <div><p class="k">What you offer</p><p>${esc(f.strategy.what_you_offer)}</p></div>
          <div><p class="k">Why it wins customers</p><p>${esc(f.strategy.why_it_wins)}</p></div>
          <div><p class="k">Where it can cost you</p><p>${esc(f.strategy.where_it_can_cost)}</p></div>
        </div></div></section>

    <section class="fw-sec wide"><h2>Where value and risk sit</h2><p class="sub">The steps of your business. <b>+</b> is the value each step creates, <b>!</b> is the moment to watch.</p>
      <div class="fwk"><ol class="stages">${f.stages.map(s => `<li><b>${esc(s.name)}</b><p class="sub" style="margin:0 0 6px">${esc(s.what_happens)}</p><div class="vr"><span><i>+</i>${esc(s.value_created)}</span><span class="r"><i>!</i>${esc(s.risk)}</span></div></li>`).join('')}</ol></div></section>

    <section class="fw-sec"><h2>What to watch and what to do</h2><div class="plays">${plays}</div></section>

    <section class="fw-sec"><h2>How you will know it is working</h2><p class="sub">Profit and cash are tracked separately: extra unpaid work cuts profit, a late payment ties up cash.</p><div class="mgrid">${measures}</div></section>

    <section class="fw-sec"><h2>Who does what</h2><div class="tbl"><table><tbody>${f.roles.map(r => `<tr><th scope="row" style="color:var(--ink)">${esc(r.role)}</th><td>${esc(r.responsibilities)}</td></tr>`).join('')}</tbody></table></div></section>

    <section class="fw-sec"><h2>Your first workflow to pilot: ${esc(f.first_workflow.name)}</h2><p>${esc(f.first_workflow.why_first)}</p><ol class="steps-list">${f.first_workflow.steps.map(s => `<li>${esc(s)}</li>`).join('')}</ol></section>

    ${f.assumptions.length ? `<section class="fw-sec"><h2>Please check these</h2><p class="sub">We assumed these. Tell us if any are wrong.</p><ul class="ticks">${f.assumptions.map(a => `<li>${esc(a)}</li>`).join('')}</ul></section>` : ''}

    <div class="actions">
      ${confirmed ? '' : `<button class="btn" id="confirm" type="button">Confirm my one-page plan</button>`}
      ${confirmed ? '' : `<button class="btn ghost" id="revise" type="button" ${S.revisionsLeft ? '' : 'disabled'}>Request changes (${S.revisionsLeft} left)</button>`}
      <button class="btn ghost" id="print" type="button">Print or save as PDF</button>
    </div>
    <div id="err" class="msg err" role="alert" hidden style="margin-top:14px"></div>
    <div class="danger-zone"><a class="linkbtn" href="/api/session/export">Download my data</a><button class="linkbtn" id="del" type="button">Delete my data</button></div>
  </div>`;
  $('confirm')?.addEventListener('click', async e => {
    const button = e.currentTarget;
    if (button.disabled) return;
    button.disabled = true; button.textContent = 'Confirming your plan…';
    try { S = { ...S, ...(await api('/api/session/confirm', {})) }; window.scrollTo(0, 0); render(); }
    catch (err) { showErr(err.message); button.disabled = false; button.textContent = 'Confirm my one-page plan'; }
  });
  $('revise')?.addEventListener('click', reviseDialog);
  $('print').addEventListener('click', () => window.print());
  $('del').addEventListener('click', deleteDialog);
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

function reviseDialog() {
  openDialog(`<h2 id="dlg-h">What should we change?</h2>
    <p class="sub">Describe what is wrong or missing. We will redraft your plan. ${S.revisionsLeft} revision${S.revisionsLeft === 1 ? '' : 's'} left.</p>
    <label for="fb">Your changes</label><textarea id="fb" maxlength="2000" placeholder="For example: the final payment is due on handover, not 7 days after."></textarea>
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
