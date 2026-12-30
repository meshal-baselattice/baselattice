/* Private owner workspace. All project data is saved to the authenticated pilot API. */
(() => {
  const $ = id => document.getElementById(id);
  const view = $('pilot-view');
  const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const params = new URLSearchParams(location.search);
  let accessToken = params.get('token') || '';
  // Staff invitation: /pilot/<business>?join=CODE. Used once to choose an email and password.
  let joinCode = /^[A-Z0-9-]{4,20}$/i.test(params.get('join') || '') ? params.get('join').toUpperCase() : '';
  // Keep bearer links out of page history/referrers after opening. Only an explicit button redeems them.
  if (location.search) history.replaceState(null, '', location.pathname);
  const slug = (location.pathname.match(/^\/pilot\/([a-z0-9-]{3,44})\/?$/) || [])[1] || '';
  // The owner signed up with a code by email and has no password yet, so the email link comes first (28 Dec 2026). A
  // business's own address is where its team signs in, with the password they chose.
  let gateMode = slug ? 'password' : 'link';
  let pilot = null;
  let person = null; // who is signed in (the owner or a teammate), for the workspace's greeting and account row
  let draftOwnerId = null;
  let saving = false;
  let toastTimer;
  const drafts = { project: null, actions: {}, measures: {} };
  const statuses = { pending: 'Not started', in_progress: 'In progress', done: 'Complete' };
  const kinds = { profit: 'Profit', cash: 'Cash flow', customer: 'Customer', team: 'Team' };
  const number = new Intl.NumberFormat('en-AE', { maximumFractionDigits: 2 });
  const today = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
  };
  const date = value => {
    if (!value) return 'Not set';
    const d = new Date(`${value}T12:00:00`);
    return Number.isNaN(d.getTime()) ? 'Not set' : new Intl.DateTimeFormat('en-GB', {day:'numeric',month:'short',year:'numeric'}).format(d);
  };
  async function api(path, body) {
    const r = await fetch(path, { method: body === undefined ? 'GET' : 'POST', credentials: 'same-origin', cache: 'no-store', headers: { ...(body === undefined ? {} : {'Content-Type':'application/json'}), ...(body !== undefined && draftOwnerId && /^\/api\/pilot\/(setup|actions\/|measures\/)/.test(path) ? {'X-Pilot-Id':draftOwnerId} : {}) }, ...(body === undefined ? {} : {body:JSON.stringify(body)}) });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) { const error = new Error(data.error || 'We could not save that change. Please try again.'); error.status=r.status; throw error; }
    return data;
  }
  function toast(message) {
    clearTimeout(toastTimer);
    const acts = window.BLHelp?.errorActions(message) || '';
    $('pilot-toast').textContent = message;
    if (acts) $('pilot-toast').insertAdjacentHTML('beforeend', acts);
    $('pilot-toast').classList.toggle('has-acts', !!acts);
    $('pilot-toast').hidden = false;
    toastTimer = setTimeout(() => { $('pilot-toast').hidden=true; }, acts ? 9000 : 3500);
  }
  let legacyMode = false;
  function leaveWorkspace() {
    document.body.classList.remove('ws-mode','ws-locked');
    window.BLAssistant?.reset();
    view.classList.remove('ws'); delete view.dataset.theme; delete view.dataset.accent;
  }
  function startWorkspace() {
    legacyMode=false;
    let theme = 'light'; try { theme = localStorage.getItem('bl-ws-theme') || 'light'; } catch {}
    document.body.dataset.wsTheme = theme;
    if (!view.dataset.theme) view.dataset.theme = theme;
    document.body.classList.add('ws-mode');
    $('pilot-logout').hidden=true; $('pilot-ws-back').hidden=true;
    view.setAttribute('aria-busy','false');
    window.BLWorkspace.start({
      pilot, person, mount: view, toast,
      adopt: next => { adoptPilot(next); },
      reload: () => loadPilot(),
      signedOut: () => { leaveWorkspace(); showGate({error:'Your sign-in session has ended. Ask for a new sign-in link to return to your workspace.'}); },
      signOut: () => signOut(),
      openLegacy: () => { legacyMode=true; leaveWorkspace(); render(); $('pilot-logout').hidden=false; $('pilot-ws-back').hidden=false; window.scrollTo(0,0); },
    });
  }
  /* A workspace's own sign-in page carries that business's name and logo; BaseLattice moves to a
     small "Powered by" line. Without a saved logo the business initials stand in. */
  let brand = null;
  if (slug) fetch(`/api/pilot/brand?slug=${encodeURIComponent(slug)}`, { credentials: 'same-origin' }).then(r => r.ok ? r.json() : null).then(r => { brand = r?.brand?.name ? r.brand : null; applyBrand(); }).catch(() => {});
  const initials = name => String(name).split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0]).join('').toUpperCase();
  const brandMark = (size) => brand.logo ? `<img src="${esc(brand.logo)}" alt="" width="${size}" height="${size}">` : `<span class="gate-initials" aria-hidden="true">${esc(initials(brand.name))}</span>`;
  function applyBrand() {
    const gate = view.querySelector('.access-gate');
    if (!brand || !gate) return;
    gate.classList.add('branded');
    const top = gate.querySelector('.gate-brand');
    if (top) { top.innerHTML = `${brandMark(56)}<b>${esc(brand.name)}</b>`; top.hidden = false; }
    const title = $('gate-title');
    if (title?.dataset.signin) title.textContent = `Sign in to ${brand.name}`;
    const foot = gate.querySelector('.gate-powered'); if (foot) foot.hidden = false;
    const home = document.querySelector('.pilot-nav .brand');
    if (home && !home.dataset.branded) { home.dataset.branded = '1'; home.href = location.pathname; home.setAttribute('aria-label', `${brand.name} workspace`); home.innerHTML = `<span class="pilot-brand">${brandMark(36)}<b>${esc(brand.name)}</b></span>`; }
    document.title = `${brand.name} · Sign in`;
  }
  function showGate({ error = '', token = accessToken, signedOut = false, retry = false } = {}) {
    pilot = null;
    leaveWorkspace();
    $('pilot-ws-back').hidden = true;
    $('pilot-logout').hidden = true;
    view.setAttribute('aria-busy','false');
    view.innerHTML = `<section class="access-gate" aria-labelledby="gate-title">
      <div class="gate-brand" hidden></div>
      <div class="gate-rodo" aria-hidden="true"><span class="rodo-live"><img src="/app/assets/rodo-round.svg" width="640" height="800" alt=""></span></div>
      <h1 id="gate-title"${!token && gateMode !== 'link' ? ' data-signin="1"' : ''}>${token ? 'Your workspace is ready' : 'Sign in to your workspace'}</h1>
      <p>${token ? 'Open your saved workspace.' : signedOut ? 'You’re signed out. Sign in again below.' : gateMode === 'link' ? 'Type the email you signed up with and we’ll send you a link. No password needed.' : 'Sign in with your email and password.'}</p>
      ${error ? `<p class="gate-error" role="alert">${esc(error)}</p>` : ''}
      ${token ? `<button class="btn block" type="button" id="redeem-pilot">Open my workspace</button><div class="gate-secondary"><button type="button" id="request-instead">Get a new sign-in link</button><button type="button" id="continue-session">Continue signed-in session</button></div>` : gateMode !== 'link' ? `${retry ? '<button class="btn ghost block" id="retry-pilot" type="button">Try opening workspace again</button>' : ''}<form id="pilot-login" novalidate><div class="field"><label for="login-email">Email</label><input id="login-email" name="email" type="email" maxlength="200" autocomplete="username" inputmode="email" placeholder="you@yourbusiness.com" required></div><div class="field"><label for="login-password">Password</label><input id="login-password" name="password" type="password" maxlength="200" autocomplete="current-password" required><button class="linkbtn" type="button" id="show-password" aria-controls="login-password" aria-pressed="false">Show password</button></div><div class="inline-error" id="login-error" role="alert" hidden></div><button class="btn block" type="submit">Sign in</button></form><div class="gate-secondary">${window.BLPasskeys?.supported() ? '<button type="button" id="use-passkey">Sign in with a passkey</button>' : ''}<button type="button" id="use-link">Sign in with an email link</button>${slug ? '<button type="button" id="team-cant">On the team and can’t sign in?</button>' : ''}</div><div id="team-cant-box" hidden></div>` : `${retry ? '<button class="btn ghost block" id="retry-pilot" type="button">Try opening workspace again</button>' : ''}<form id="request-access" novalidate><div class="field"><label for="pilot-email">Email</label><input id="pilot-email" name="email" type="email" maxlength="200" autocomplete="email" inputmode="email" placeholder="you@yourbusiness.com" required aria-describedby="email-error"></div><div class="inline-error" id="email-error" role="alert" hidden></div><button class="btn block" type="submit">Email me a sign-in link</button></form><div id="request-result" class="gate-success" role="status" hidden></div><div class="gate-secondary">${window.BLPasskeys?.supported() ? '<button type="button" id="use-passkey">Sign in with a passkey</button>' : ''}<button type="button" id="use-password">Sign in with a password</button></div><p class="access-facts">Each sign-in link works once and expires after five minutes. Your workspace stays saved.</p>`}
      <p class="gate-powered" hidden>Powered by <b>BaseLattice</b>, your business companion</p>
    </section>`;
    applyBrand();
    $('redeem-pilot')?.addEventListener('click', redeem);
    $('pilot-login')?.addEventListener('submit', signIn);
    const useLink = () => { gateMode='link'; const email=$('login-email')?.value; showGate(); if(email) $('pilot-email').value=email; $('pilot-email')?.focus(); };
    $('use-link')?.addEventListener('click', useLink);
    $('use-passkey')?.addEventListener('click', passkeySignIn);
    $('forgot-password')?.addEventListener('click', useLink);
    $('team-cant')?.addEventListener('click', () => {
      const box = $('team-cant-box'); box.hidden = false; $('team-cant').hidden = true;
      box.innerHTML = `<form id="team-cant-form" class="gate-team" novalidate><p>Type the email you joined with. We tell the owner, and they can send you a new invitation.</p><div class="field"><label for="team-cant-email">Your email</label><input id="team-cant-email" type="email" maxlength="200" autocomplete="email" inputmode="email" required value="${esc($('login-email')?.value || '')}"></div><button class="btn ghost block" type="submit">Ask the owner</button><p class="gate-success" role="status" hidden></p></form>`;
      $('team-cant-email').focus();
      $('team-cant-form').addEventListener('submit', async ev => {
        ev.preventDefault(); const b = ev.target.querySelector('button'), out = ev.target.querySelector('.gate-success');
        b.disabled = true; b.textContent = 'Sending…';
        try { const r = await api('/api/pilot/help/signin', { slug, email: $('team-cant-email').value }); out.textContent = r.message; out.hidden = false; b.hidden = true; }
        catch (e) { out.textContent = e.message; out.hidden = false; b.disabled = false; b.textContent = 'Ask the owner'; }
      });
    });
    $('show-password')?.addEventListener('click', e => { const input=$('login-password'), show=input.type==='password'; input.type=show?'text':'password'; e.currentTarget.textContent=show?'Hide password':'Show password'; e.currentTarget.setAttribute('aria-pressed', String(show)); });
    $('use-password')?.addEventListener('click', () => { gateMode='password'; showGate(); $('login-email')?.focus(); });
    $('request-instead')?.addEventListener('click', () => { accessToken=''; gateMode='link'; showGate(); $('pilot-email')?.focus(); });
    $('continue-session')?.addEventListener('click', () => loadPilot());
    $('retry-pilot')?.addEventListener('click', () => loadPilot());
    $('request-access')?.addEventListener('submit', requestAccess);
    $('pilot-email')?.addEventListener('input', () => {
      if (saving) return;
      const button=$('request-access').querySelector('button');
      button.disabled=false;button.textContent='Email me a sign-in link';
      $('request-result').hidden=true;
    });
  }
  async function signIn(event) {
    event.preventDefault();
    if (saving) return;
    const email=$('login-email').value.trim(), password=$('login-password').value;
    const error=$('login-error');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || !password) { error.textContent='Enter your email and password.'; error.hidden=false; (email ? $('login-password') : $('login-email')).focus(); return; }
    error.hidden=true;
    const button=event.target.querySelector('button[type=submit]');
    saving=true; button.disabled=true; button.textContent='Signing in…';
    try {
      await api('/api/pilot/login', { email, password, ...(slug ? { slug } : {}) });
      window.blLog?.('pilot_sign_in', { l: 'password' });
      saving=false; showLoader();
      await loadPilot();
    } catch (err) {
      saving=false; button.disabled=false; button.textContent='Sign in';
      window.blLog?.('pilot_sign_in_error', { l: String(err.status || '') });
      error.textContent=err.message; error.hidden=false; $('login-password').value=''; $('login-password').focus();
    }
  }
  // Face ID, Touch ID or the screen lock with a passkey added in the workspace's Sign-in settings (passkeys.js).
  async function passkeySignIn(event) {
    if (saving) return;
    const button = event.currentTarget, error = $('login-error') || $('email-error'); // the password form, or the email link form
    saving = true; button.disabled = true; error.hidden = true;
    try {
      const answer = await window.BLPasskeys.signIn();
      saving = false; button.disabled = false;
      if (!answer) return;
      window.blLog?.('pilot_sign_in', { l: 'passkey' });
      if (!answer.workspace) { location.href = '/onboard'; return; }
      showLoader();
      await loadPilot();
    } catch (err) {
      saving = false; button.disabled = false;
      error.textContent = err.message; error.hidden = false;
    }
  }
  // Signed in: Rodo holds the screen until the workspace is open (rodo-live.js).
  function showLoader() { if (window.RodoLoader) view.innerHTML = window.RodoLoader.html('Opening your workspace…'); }
  async function redeem() {
    if (saving || !accessToken) return;
    const button=$('redeem-pilot');
    saving=true; button.disabled=true; button.textContent='Opening your workspace…';
    try {
      await api('/api/pilot/access/redeem', { token:accessToken });
      accessToken=''; saving=false; showLoader();
      await loadPilot();
    } catch (error) {
      saving=false;
      if ([400,401,403,409,410].includes(error.status)) { accessToken=''; showGate({error:'This link has expired or been used. Get a new link to sign in.'}); }
      else showGate({error:error.message});
    }
  }
  async function requestAccess(event) {
    event.preventDefault();
    if (saving) return;
    const email=$('pilot-email').value.trim();
    const error=$('email-error');
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) { error.textContent='Enter the email linked to your workspace.'; error.hidden=false; $('pilot-email').setAttribute('aria-invalid','true'); $('pilot-email').focus(); return; }
    error.hidden=true; $('pilot-email').setAttribute('aria-invalid','false');
    const button=event.target.querySelector('button');
    saving=true;button.disabled=true;button.textContent='Requesting your link…';
    try {
      await api('/api/pilot/request-access',{email});
      $('request-result').textContent='If this email is linked to a workspace, we’ll send a sign-in link. Check your inbox and spam folder. You can also get a link from your approved plan.';
      $('request-result').hidden=false;
      button.textContent='Link requested';
    } catch (err) { error.textContent=err.message;error.hidden=false;button.disabled=false;button.textContent='Email me a sign-in link'; }
    finally { saving=false; }
  }
  function adoptPilot(next) {
    const changed = Boolean(draftOwnerId && draftOwnerId !== next.id);
    if (changed) { drafts.project=null; drafts.actions={}; drafts.measures={}; }
    pilot=next; draftOwnerId=next.id;
    return changed;
  }
  async function loadPilot() {
    view.setAttribute('aria-busy','true');
    try {
      const data=await api('/api/pilot');
      adoptPilot(data.pilot); person=data.person||null;
      if(window.BLWorkspace && !legacyMode){ startWorkspace(); return; }
      render();
      $('pilot-logout').hidden=false;
      $('pilot-ws-back').hidden=!window.BLWorkspace;
    } catch (err) {
      showGate({error:err.status===401 ? '' : 'Your workspace couldn’t load. Your progress is saved. Try again.',retry:err.status!==401});
    }
  }
  function projectPanel() {
    const active=pilot.status==='active';
    const d=drafts.project || {projectName:pilot.project.name,startDate:pilot.project.startDate || today()};
    return `<section class="project-panel pilot-section" id="project" aria-labelledby="project-title">
      <p class="onboarding-eyebrow">${active?'Your project':'Start with a live project'}</p>
      <h2 id="project-title">${active?'Keep your next steps clear.':'Put your plan to work.'}</h2>
      <p>${active?'Review what is changing on this project. Updating its name or dates keeps your saved actions.':'Choose a current project and start date for your three-month review period. Add your own starting figures.'}</p>
      <form id="project-form" data-kind="project" novalidate>
        <div class="project-fields"><div class="field"><label for="project-name">Project name</label><input id="project-name" name="projectName" value="${esc(d.projectName)}" maxlength="160" required placeholder="${esc(pilot.workflow?.name ? `A live job for: ${pilot.workflow.name}` : 'Name of one live project or order')}"></div><div class="field"><label for="project-start">Project start date</label><input id="project-start" name="startDate" type="date" value="${esc(d.startDate)}" required></div></div>
        <div class="inline-error" id="project-error" role="alert" hidden></div>
        <div class="project-actions"><button class="btn" id="save-project" type="submit">${active?'Save project details':'Start my project'}</button><p>Review one project over three calendar months, using the roles and steps from your approved plan.</p></div>
      </form>
      ${active?`<div class="project-dates"><span>Starts <strong>${date(pilot.project.startDate)}</strong></span><span>Review by <strong>${date(pilot.project.endDate)}</strong></span></div>`:''}
    </section>`;
  }
  let firstOpen=null;
  function guessRole(step) {
    const text=String(step||'').toLowerCase(); let best='', at=Infinity;
    for (const r of pilot?.roles || []) { const n=String(r.role||'').trim(); const i=n?text.indexOf(n.toLowerCase()):-1; if (i>=0 && (i<at || (i===at && n.length>best.length))) { best=n; at=i; } }
    return best;
  }
  function actionCard(action,index) {
    const d=drafts.actions[action.id] || action;
    const active=pilot.status==='active';
    const overdue=d.dueDate && d.dueDate<today() && d.status!=='done';
    const role=d.ownerRole || guessRole(action.title);
    const openIt=active && action.id===firstOpen;
    return `<form class="action-card ${action.status==='done'?'is-complete':''}" data-kind="action" data-id="${esc(action.id)}" id="form-${esc(action.id)}" novalidate>
      <div class="action-top"><span class="action-index">${String(index+1).padStart(2,'0')}</span><h3>${esc(action.title)}</h3><span class="action-pill ${action.status==='done'?'done':''}">${statuses[action.status] || 'Not started'}</span></div>
      <p class="action-meta">${role?`<span>${esc(role)}</span>`:'<span>No role yet</span>'}${d.dueDate?`<span class="${overdue?'overdue':''}">${overdue?'Past due · ':'Due '}${date(d.dueDate)}</span>`:''}</p>
      <details class="action-edit" ${openIt?'open':''}><summary>${active?'Update this step':'See details'}</summary>
      <fieldset ${active?'':'disabled'} style="border:0;padding:0;margin:0">
        <div class="action-fields"><div class="field"><label for="role-${esc(action.id)}">Role responsible</label><input id="role-${esc(action.id)}" name="ownerRole" list="pilot-role-options" value="${esc(role)}" maxlength="120" placeholder="Choose a role or enter one"></div><div class="field"><label for="due-${esc(action.id)}">Due date</label><input id="due-${esc(action.id)}" name="dueDate" type="date" value="${esc(d.dueDate || '')}"></div><div class="field"><label for="status-${esc(action.id)}">Progress</label><select id="status-${esc(action.id)}" name="status">${Object.entries(statuses).map(([key,label])=>`<option value="${key}" ${d.status===key?'selected':''}>${label}</option>`).join('')}</select></div></div>
        <details class="action-notes" ${d.notes?'open':''}><summary>Add a progress note</summary><label class="visually-hidden" for="note-${esc(action.id)}">Progress note for ${esc(action.title)}</label><textarea id="note-${esc(action.id)}" name="notes" maxlength="2000" placeholder="Record changes and decisions needed. Use roles rather than personal names.">${esc(d.notes)}</textarea></details>
        <div class="inline-error" id="error-${esc(action.id)}" role="alert" hidden></div>
        <div class="action-footer"><button class="btn sm ghost" id="save-${esc(action.id)}" type="submit">Save action</button><span class="action-context ${overdue?'overdue':''}">${overdue?'Past the due date':d.dueDate?`Due ${date(d.dueDate)}`:'Set a role and due date so the next step is clear.'}</span></div>
      </fieldset></details>
    </form>`;
  }
  function measureCard(measure) {
    const d=drafts.measures[measure.id] || measure;
    const hasBaseline=measure.baseline!==null && measure.baseline!==undefined;
    const hasActual=measure.actual!==null && measure.actual!==undefined;
    const delta=hasBaseline && hasActual ? measure.actual-measure.baseline : null;
    const unit=(measure.unit || '').trim();
    const suffix=['%','percent','percentage'].includes(unit.toLowerCase()) ? ' percentage points' : unit ? ` ${esc(unit)}` : '';
    return `<form class="measure-card" data-kind="measure" data-id="${esc(measure.id)}" id="form-${esc(measure.id)}" novalidate>
      <p class="measure-kind">${kinds[measure.kind] || 'Your measure'}</p><h3>${esc(measure.name)}</h3><p>${esc(measure.howToMeasure)}</p>${measure.startingPoint?`<div class="measure-start">Starting point suggested in your plan: ${esc(measure.startingPoint)}</div>`:''}
      <details class="action-edit"><summary>${hasActual?'Update figures':'Record figures'}</summary>
      <fieldset ${pilot.status==='active'?'':'disabled'} style="border:0;padding:0;margin:0">
        <div class="metric-inputs"><div class="field"><label for="base-${esc(measure.id)}">Starting figure</label><input id="base-${esc(measure.id)}" name="baseline" type="number" inputmode="decimal" step="any" min="-1000000000000" max="1000000000000" value="${esc(d.baseline ?? '')}" placeholder="Not recorded"></div><div class="field"><label for="actual-${esc(measure.id)}">Current figure</label><input id="actual-${esc(measure.id)}" name="actual" type="number" inputmode="decimal" step="any" min="-1000000000000" max="1000000000000" value="${esc(d.actual ?? '')}" placeholder="Not recorded"></div><div class="field"><label for="unit-${esc(measure.id)}">Unit</label><input id="unit-${esc(measure.id)}" name="unit" maxlength="40" value="${esc(d.unit)}" placeholder="%, days, AED…"></div></div>
        <div class="metric-summary">${delta===null?'Record both figures to compare your progress.':`Recorded change: <strong>${delta>0?'+':''}${number.format(delta)}${suffix}</strong>`}</div>
        <details class="action-notes" ${d.notes?'open':''}><summary>Add a measurement note</summary><label class="visually-hidden" for="measure-note-${esc(measure.id)}">Measurement note for ${esc(measure.name)}</label><textarea id="measure-note-${esc(measure.id)}" name="notes" maxlength="2000" placeholder="Record the source and period for this figure.">${esc(d.notes)}</textarea></details>
        <div class="inline-error" id="error-${esc(measure.id)}" role="alert" hidden></div><div class="action-footer"><button class="btn sm ghost" id="save-${esc(measure.id)}" type="submit">Save figures</button><span class="action-context">Your recorded figures, not a forecast.</span></div>
      </fieldset></details>
    </form>`;
  }
  function signalCard(signal) {
    // Signals include their approved playbook fields where available.
    const play=signal.playbook || signal;
    return `<details class="context-card"><summary><h3>${esc(signal.name || signal.signal || 'A moment to watch')}</h3>${signal.act_when?`<span>Act when: ${esc(signal.act_when)}</span>`:''}</summary><dl>
      ${signal.watch_for?`<dt>Watch for</dt><dd>${esc(signal.watch_for)}</dd>`:''}
      ${signal.act_when?`<dt>Act when</dt><dd>${esc(signal.act_when)}</dd>`:''}
      ${play.next_move?`<dt>Next step</dt><dd>${esc(play.next_move)}</dd>`:''}
      ${play.owner_role?`<dt>Role responsible</dt><dd>${esc(play.owner_role)}</dd>`:''}
      ${play.guardrail?`<dt>Your agreed limit</dt><dd>${esc(play.guardrail)}</dd>`:''}
      ${play.customer_message?`<dt>Draft client message · review before sending</dt><dd class="client-copy">${esc(play.customer_message)}</dd>`:''}
    </dl></details>`;
  }
  function render() {
    if (!pilot) return;
    const active=pilot.status==='active';
    const actions=pilot.actions || [];
    firstOpen=(actions.find(a=>a.status!=='done')||{}).id || null;
    const measures=pilot.measures || [];
    const done=actions.filter(a=>a.status==='done').length;
    const assigned=actions.filter(a=>a.ownerRole).length;
    const recorded=measures.filter(m=>m.actual!==null && m.actual!==undefined).length;
    const days=pilot.project.endDate ? Math.max(0,Math.ceil((Date.parse(`${pilot.project.endDate}T23:59:59`)-Date.now())/86400000)) : null;
    view.setAttribute('aria-busy','false');
    view.innerHTML=`<div class="pilot-heading"><div><p class="onboarding-eyebrow">Your plan, put into practice</p><h1>${esc(pilot.businessName || 'Your business workspace')}</h1><p>${esc(pilot.workflow.name)}${pilot.workflow.why?` · ${esc(pilot.workflow.why)}`:''}</p></div><span class="pilot-state ${active?'active':''}">${active?(pilot.project.startDate>today()?'Project scheduled':pilot.project.endDate<today()?'Review due':'Project in progress'):'Ready to start'}</span></div>
      <nav class="pilot-local-nav" aria-label="Workspace sections"><a href="#project">Your project</a><a href="#actions">Team actions</a><a href="#measures">Results</a><a href="#plan-context">Plan &amp; signals</a></nav>
      <div class="pilot-stats" aria-label="Workflow progress"><div class="pilot-stat"><span>Actions completed</span><strong>${done} / ${actions.length}</strong><small>${actions.length?Math.round(done/actions.length*100):0}% of the workflow complete</small></div><div class="pilot-stat"><span>Roles assigned</span><strong>${assigned} / ${actions.length}</strong><small>Actions with a responsible role</small></div><div class="pilot-stat"><span>Measures updated</span><strong>${recorded} / ${measures.length}</strong><small>Current figures you have recorded</small></div><div class="pilot-stat"><span>${active?'Days to review':'Review period'}</span><strong>${active?days:'3 months'}</strong><small>${active?`Review by ${date(pilot.project.endDate)}`:'Starts when you add your project'}</small></div></div>
      <div id="workspace-error" class="pilot-notice" role="alert" hidden></div>
      ${projectPanel()}
      <section class="pilot-section" id="actions" aria-labelledby="actions-title"><div class="pilot-section-head"><div><p class="onboarding-eyebrow">A next step for every role</p><h2 id="actions-title">Give everyone a clear next step.</h2><p>Set a responsible role and due date for each action. Update progress as work gets done.</p></div><span class="section-count">${done} of ${actions.length} complete</span></div>
      ${active?'':'<div class="pilot-notice"><p>Start your project above to assign roles and save progress.</p></div>'}
      <datalist id="pilot-role-options">${(pilot.roles || []).map(r=>`<option value="${esc(r.role)}"></option>`).join('')}</datalist>
      <div class="action-list">${actions.map(actionCard).join('') || '<p>Your confirmed plan has no workflow steps. Return to BaseLattice for help preparing your first workflow.</p>'}</div></section>
      <section class="pilot-section" id="measures" aria-labelledby="measures-title"><div class="pilot-section-head"><div><p class="onboarding-eyebrow">Progress you can review</p><h2 id="measures-title">See what is changing.</h2><p>Use the same method for starting and current figures. Review what the change means for your business.</p></div><span class="section-count">${recorded} figure${recorded===1?'':'s'} updated</span></div><div class="measure-grid">${measures.map(measureCard).join('') || '<p>No measures were included in your approved plan.</p>'}</div></section>
      <section class="pilot-section" id="plan-context" aria-labelledby="context-title"><div class="pilot-section-head"><div><p class="onboarding-eyebrow">Your approved plan · Version ${esc(pilot.planVersion)}</p><h2 id="context-title">Be ready when things change.</h2><p>Review your plan’s warning signs and next steps. Customer messages are drafts for your team to review and send.</p></div></div><div class="context-grid">${(pilot.signals || []).map(signalCard).join('') || '<p>No signals were included in your approved plan.</p>'}</div>${pilot.roles?.length?`<dl class="pilot-roles">${pilot.roles.map(role=>`<div><dt>${esc(role.role)}</dt><dd>${esc(role.responsibilities)}</dd></div>`).join('')}</dl>`:''}</section>`;
  }
  function retainDraft(form) {
    const values=Object.fromEntries(new FormData(form));
    const kind=form.dataset.kind;
    if (kind==='project') drafts.project=values;
    else if (kind==='action') drafts.actions[form.dataset.id]={...(pilot?.actions.find(a=>a.id===form.dataset.id)||{}),...values};
    else if (kind==='measure') drafts.measures[form.dataset.id]={...(pilot?.measures.find(m=>m.id===form.dataset.id)||{}),...values};
  }
  view.addEventListener('input',event=>{const form=event.target.closest('form[data-kind]');if(form)retainDraft(form);});
  view.addEventListener('change',event=>{const form=event.target.closest('form[data-kind]');if(form)retainDraft(form);});
  view.addEventListener('submit',async event=>{
    const form=event.target.closest('form[data-kind]');
    if(!form)return;
    event.preventDefault();
    if(saving){toast('Please wait for the current change to finish saving.');return;}
    const kind=form.dataset.kind,id=form.dataset.id;
    retainDraft(form);
    const values=Object.fromEntries(new FormData(form));
    const errorNode=$(kind==='project'?'project-error':`error-${id}`);
    errorNode.hidden=true;
    if(!form.checkValidity()){
      errorNode.textContent='Please check the highlighted fields and use valid dates and numbers.';errorNode.hidden=false;form.reportValidity();return;
    }
    if(kind==='project' && (!values.projectName.trim() || !values.startDate)){
      errorNode.textContent='Add your project name and a start date.';errorNode.hidden=false;$(values.projectName.trim()?'project-start':'project-name').focus();return;
    }
    const body={...values,revision:pilot.revision};
    let path;
    if(kind==='project')path='/api/pilot/setup';
    if(kind==='action'){path=`/api/pilot/actions/${encodeURIComponent(id)}`;body.ownerRole=values.ownerRole.trim();body.dueDate=values.dueDate||null;}
    if(kind==='measure'){
      path=`/api/pilot/measures/${encodeURIComponent(id)}`;
      body.baseline=values.baseline.trim()===''?null:Number(values.baseline);
      body.actual=values.actual.trim()===''?null:Number(values.actual);
      if([body.baseline,body.actual].some(v=>v!==null&&!Number.isFinite(v))){errorNode.textContent='Enter a valid starting and current figure, or leave them blank.';errorNode.hidden=false;return;}
    }
    saving=true;
    const button=form.querySelector('button[type=submit]');
    const focusedId=document.activeElement?.id;
    const controls=[...form.querySelectorAll('input,textarea,select,button')].map(node=>({node,disabled:node.disabled}));
    controls.forEach(({node})=>{node.disabled=true;});
    const label=button.textContent;button.textContent='Saving…';form.setAttribute('aria-busy','true');
    try{
      const result=await api(path,body);
      adoptPilot(result.pilot);
      if(kind==='project')drafts.project=null;
      else delete drafts[kind==='action'?'actions':'measures'][id];
      const focus=document.activeElement;
      const restoreId=focus?.id || focusedId;
      const selection=focus && 'selectionStart' in focus ? [focus.selectionStart,focus.selectionEnd] : null;
      render();
      toast(kind==='project'?'Your project is saved.':kind==='action'?'Action saved.':'Your figures are saved.');
      if(restoreId){const control=$(restoreId);control?.focus({preventScroll:true});if(selection&&selection[0]!==null)try{control.setSelectionRange(...selection);}catch{}}
    }catch(error){
      if(error.status===401){showGate({error:'Your sign-in session has ended. Ask for a new sign-in link to return to your saved workspace.'});}
      else if(error.status===409){
        try{const changed=adoptPilot((await api('/api/pilot')).pilot);render();const n=$('workspace-error');n.textContent=changed?'The signed-in business changed in another tab. This workspace now shows that business; previous unsaved entries have not been applied.':'This workspace was updated in another tab. Your unsaved entries are kept. Review them and save again.';n.hidden=false;}catch{errorNode.textContent=error.message;errorNode.hidden=false;}
      }else{errorNode.textContent=error.message;errorNode.hidden=false;}
    }finally{
      saving=false;
      if(form.isConnected){controls.forEach(({node,disabled})=>{node.disabled=disabled;});button.textContent=label;form.setAttribute('aria-busy','false');}
    }
  });
  $('pilot-ws-back').addEventListener('click',()=>{
    const hasDraft=!!drafts.project||Object.keys(drafts.actions).length||Object.keys(drafts.measures).length;
    if(hasDraft && !confirm('You have unsaved changes. Leave without saving them?'))return;
    drafts.project=null;drafts.actions={};drafts.measures={};
    legacyMode=false; loadPilot();
  });
  async function signOut(){
    if(saving)return;
    const hasDraft=!!drafts.project||Object.keys(drafts.actions).length||Object.keys(drafts.measures).length;
    if(hasDraft && !confirm('You have unsaved changes. Sign out without saving them?'))return;
    try{await api('/api/pilot/logout',{});drafts.project=null;drafts.actions={};drafts.measures={};draftOwnerId=null;showGate({signedOut:true});}catch{toast('We couldn’t sign you out just now. Please try again.');}
  }
  $('pilot-logout').addEventListener('click',signOut);
  window.addEventListener('beforeunload',event=>{
    if(!drafts.project&&!Object.keys(drafts.actions).length&&!Object.keys(drafts.measures).length)return;
    event.preventDefault();event.returnValue='';
  });
  /* Staff join: check the code, then choose email and password. Afterwards they sign in like the owner. */
  async function showJoin() {
    leaveWorkspace();
    view.setAttribute('aria-busy','false');
    let info = { state: 'invalid' };
    try { info = await api(`/api/pilot/staff/join/check?code=${encodeURIComponent(joinCode)}`); } catch {}
    const bad = { invalid: 'We couldn’t find this invitation. Check the link with the owner.', used: 'This invitation has already been used. Sign in below, or ask the owner for a new link.', expired: 'This invitation has expired. Ask the owner for a new link.' };
    if (info.state !== 'ok') { joinCode=''; showGate({ error: bad[info.state] || bad.invalid }); return; }
    view.innerHTML = `<section class="access-gate" aria-labelledby="gate-title">
      <div class="gate-brand" hidden></div>
      <div class="gate-rodo" aria-hidden="true"><span class="rodo-live"><img src="/app/assets/rodo-round.svg" width="640" height="800" alt=""></span></div>
      <h1 id="gate-title">Join ${esc(info.business)}</h1>
      <p>Hi ${esc(info.name)}, you’re invited as <b>${esc(info.roleLabel)}</b>. ${esc(info.roleSummary)}</p>
      <form id="staff-join" novalidate>
        <div class="field"><label for="join-email">Your email</label><input id="join-email" type="email" maxlength="200" autocomplete="username" inputmode="email" placeholder="you@example.com" required></div>
        <div class="field"><label for="join-password">Choose a password</label><input id="join-password" type="password" maxlength="200" autocomplete="new-password" required><small class="join-hint">At least 10 characters. You’ll sign in with these at this address.</small></div>
        <label class="join-agree"><input type="checkbox" id="join-agree"> <span>The owner can see the records I add or change, and when I last used the workspace. <a href="/privacy" target="_blank" rel="noopener">Privacy notice</a></span></label>
        <div class="inline-error" id="join-error" role="alert" hidden></div>
        <button class="btn block" type="submit">Join and open the workspace</button>
      </form>
      <p class="gate-powered" hidden>Powered by <b>BaseLattice</b>, your business companion</p>
    </section>`;
    applyBrand();
    $('staff-join').addEventListener('submit', async e => {
      e.preventDefault();
      if (saving) return;
      const err=$('join-error'), button=e.target.querySelector('button');
      const email=$('join-email').value.trim(), password=$('join-password').value;
      const say = m => { err.textContent=m; err.hidden=false; };
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return say('Enter your email.');
      if (password.length < 10) return say('Use a password of at least 10 characters.');
      if (!$('join-agree').checked) return say('Please tick the box to agree.');
      err.hidden=true; saving=true; button.disabled=true; button.textContent='Joining…';
      try {
        await api('/api/pilot/staff/join', { code: joinCode, email, password, agree: true });
        joinCode=''; saving=false; window.blLog?.('staff_join', {}); showLoader(); await loadPilot();
      } catch (x) { saving=false; button.disabled=false; button.textContent='Join and open the workspace'; say(x.message); }
    });
    $('join-email').focus();
  }
  if(joinCode)showJoin();else if(accessToken)showGate();else loadPilot();
})();
window.addEventListener('beforeprint', () => document.querySelectorAll('details').forEach(d => { d.open = true; }));
