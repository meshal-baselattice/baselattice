/* Rodo, the workspace assistant. Chat history is stored. Suggested record changes require owner
   confirmation through the server's atomic action endpoint. Weekly AI checks are opt-in.
   Owners can type, dictate, talk (voice conversation) or attach a spreadsheet or picture.
   Spreadsheets are turned into CSV text in the browser; pictures are shrunk before sending. */
(() => {
  const R = window.Voice;
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ICON = {
    ask: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/><path d="M9 10h6M9 14h4"/></svg>',
    bell: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/></svg>',
    send: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7"/></svg>',
    close: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  };
  const TYPE_LABEL = { member: 'Team member', project: 'Project', task: 'Task', invoice: 'Money in', bill: 'Money out', entry: 'Income or cost', risk: 'Risk', customer: 'Customer', supplier: 'Supplier', sales_order: 'Sales order', purchase_order: 'Purchase order', receipt: 'Payment received', product: 'Product', contract: 'Contract', reminder: 'Reminder' };
  const NAME = R?.NAME || 'Assistant';
  const SPEAKER = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9h3l5-4v14l-5-4H4zM16 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11"/></svg>';

  let api = null;          // { app, call, records, saved, toast, pilotId }
  let st = { messages: null, credits: null, enabled: true, sending: false, draft: '', open: null, alerts: [], checkedAt: null, loadingAlerts: false, thread: false, local: [], from: 0 };
  let checkupAsked = false;
  let focusScope = null;
  const pending = () => st.sending || st.pendingAction || st.requestingCredits || st.reading;
  let file = null;          // { name, kind: 'table'|'image', text?, mediaType?, data?, label }
  let dictating = false, talk = null;
  // Rodo lives in the main area on the Rodo page ("docked"). The pop-up panel is only used for alerts.
  let dockEl = null;
  const docked = () => Boolean(dockEl?.isConnected);
  const host = () => (docked() ? dockEl : panel());
  const CHIPS = [
    ['brief', 'Brief me on today', 'M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10M12 1.5v2M12 20.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M1.5 12h2M20.5 12h2'],
    ['cash', 'How’s my cash flow?', 'M3 7h15a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3zM3 7l11-4v4M17 14h.01'],
    ['projects', 'What’s happening with projects?', 'M3 7h7l2 2h9v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z'],
    ['track', 'Are we on track?', 'M4 20V10M10 20V4M16 20v-7M22 20H2'],
  ];
  const svg = d => `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
  // Questions that one of the record cards can answer, so typed questions get real figures too.
  const guessKind = q => /cash|money|revenue|profit|expens|income|invoice|owe|bill|paid/i.test(q) ? 'cash' : /project|job|site/i.test(q) ? 'projects' : /on track|progress|plan|risk/i.test(q) ? 'track' : /today|brief|due|this week/i.test(q) ? 'brief' : '';

  function attach(a) {
    api = a;
    const app = a.app;
    if (!app) return;
    app.querySelector('.ws-ai-fab')?.remove();
    app.querySelector('.ws-ai-panel')?.remove();
    app.insertAdjacentHTML('beforeend', `<button type="button" class="ws-ai-fab${R ? ' rodo-fab' : ''}" data-ai="open" aria-haspopup="dialog" title="Ask ${NAME}">${R ? `<span class="rodo-say"><b class="say-short">Ask ${NAME}</b><span class="say-long" aria-hidden="true">Hi, I’m ${NAME}. I can add tasks, set reminders and answer your questions.</span></span>${R.avatar(120, 'wave')}` : `${ICON.ask}<span>Ask ${NAME}</span>`}</button>
      <div class="ws-ai-panel" id="ws-ai-panel" role="dialog" aria-modal="true" aria-labelledby="ws-ai-title" hidden></div>`);
    // On a first visit Rodo says what he can do for a few seconds, then the bubble settles to "Ask Rodo".
    const fab = app.querySelector('.rodo-fab');
    if (fab) {
      let seen = true; try { seen = localStorage.getItem('bl-rodo-hello') === '1'; localStorage.setItem('bl-rodo-hello', '1'); } catch { /* storage blocked */ }
      if (!seen) { fab.classList.add('is-hello'); setTimeout(() => fab.classList.remove('is-hello'), 8000); }
    }
    // A bell in the top bar, next to New.
    const top = app.querySelector('.ws-top');
    if (top && !top.querySelector('.ws-bell')) top.querySelector('.ws-new')?.insertAdjacentHTML('beforebegin', `<button type="button" class="ws-bell" data-ai="alerts" aria-label="Alerts">${ICON.bell}<span class="ws-bell-n" hidden></span></button>`);
    if (!app.dataset.aiWired) {
      app.dataset.aiWired = '1';
      app.addEventListener('click', onClick);
    }
    paintBadge();
    loadAlerts();
    if (st.open) paint();
    // The ask bar on Home introduces the assistant; no separate welcome message.
  }

  async function loadAlerts() {
    if (st.loadingAlerts || !api) return;
    st.loadingAlerts = true;
    try {
      const r = await api.call('/api/assistant/alerts');
      st.alerts = r.alerts || []; st.checkedAt = r.checkedAt; st.checkupEnabled = r.checkupEnabled === true;
      paintBadge(); paint();
      if (r.checkupEnabled === true && r.checkupDue && !checkupAsked) {
        checkupAsked = true;
        api.call('/api/assistant/checkup', {}).then(c => { if (c.ran) { st.alerts = c.alerts || st.alerts; st.checkedAt = new Date().toISOString(); paintBadge(); if (st.open === 'alerts') paint(); } }).catch(() => {});
      }
    } catch { /* alerts are optional */ } finally { st.loadingAlerts = false; }
  }
  function paintBadge() {
    const n = api?.app?.querySelector('.ws-bell-n');
    if (!n) return;
    const count = st.alerts.length;
    n.hidden = !count; n.textContent = count > 9 ? '9+' : String(count);
    n.closest('.ws-bell').setAttribute('aria-label', count ? `Alerts: ${count}` : 'Alerts: none');
    n.closest('.ws-bell').classList.toggle('has-bad', st.alerts.some(a => a.level === 'bad'));
  }

  async function loadChat() {
    if (st.messages || st.loadingChat) return;
    st.loadingChat = true; st.loadError = false;
    try { const r = await api.call('/api/assistant'); st.messages = r.messages; st.credits = r.credits; st.enabled = r.enabled; }
    catch (e) { st.loadError = true; if (!e.quiet) api.toast(e.message); }
    finally { st.loadingChat = false; paint(); }
  }
  function dock(el) {
    dockEl = el;
    paint();
    loadChat().then(() => { if (st.talkOnDock && docked()) { st.talkOnDock = false; startTalk(); } });
  }
  async function open(which) {
    if (which === 'chat') {
      if (!docked()) { if (st.open === 'alerts') close(); location.hash = '#rodo'; return; }
      host()?.querySelector('#ws-ai-text')?.focus();
      return;
    }
    if (pending()) return;
    st.open = which;
    paint();
    trap();
    loadAlerts();
    if (st.open === which) focusScope?.focus();
  }
  function trap() {
    focusScope = window.BLWorkspace.modal(panel(), {
      initial: () => panel()?.querySelector('.ws-ai-x'),
      dismiss: close, fallback: () => api?.app?.querySelector('.ws-bell'),
    });
  }
  function close() {
    st.open = null;
    const p = panel(); if (p) p.hidden = true;
    focusScope?.release(); focusScope = null;
  }
  const panel = () => api?.app?.querySelector('#ws-ai-panel');

  // Re-render a container, keeping focus, caret and scroll where the owner left them.
  function render(el, html) {
    const active = el.contains(document.activeElement) ? document.activeElement : null;
    const identity = active ? { id: active.id, action: active.dataset.ai, key: active.dataset.k, index: active.dataset.i,
      statusKey: active.closest('[data-action-key]')?.dataset.actionKey, statusIndex: active.closest('[data-action-key]')?.dataset.actionIndex,
      start: active.selectionStart, end: active.selectionEnd } : null;
    const oldThread = el.querySelector('.ws-ai-thread');
    const scroll = oldThread?.scrollTop || 0, atBottom = !oldThread || oldThread.scrollHeight - oldThread.clientHeight - scroll < 60;
    el.innerHTML = html;
    el.setAttribute('aria-busy', String(Boolean(pending())));
    const th = el.querySelector('.ws-ai-thread'); if (th) th.scrollTop = atBottom ? th.scrollHeight : scroll;
    const ta = el.querySelector('#ws-ai-text'); if (ta) { ta.value = st.draft; grow(ta); }
    el.querySelectorAll('.rc-body').forEach(b => window.BLWorkspace?.wireChart?.(b));
    if (identity) {
      let target = identity.id ? el.querySelector(`#${CSS.escape(identity.id)}`) : null;
      if (!target && identity.action) target = [...el.querySelectorAll('[data-ai]')].find(x => x.dataset.ai === identity.action && x.dataset.k === identity.key && x.dataset.i === identity.index);
      if (!target && identity.statusKey) target = [...el.querySelectorAll('[data-action-key]')].find(x => x.dataset.actionKey === identity.statusKey && x.dataset.actionIndex === identity.statusIndex)?.querySelector('.s');
      if (!target || target.disabled) target = el.querySelector('#ws-ai-title') || el.querySelector('#ws-ai-text');
      target?.focus({ preventScroll: true });
      if (target?.id === 'ws-ai-text' && identity.start != null) target.setSelectionRange(identity.start, identity.end);
    }
  }
  function paint() {
    if (docked()) render(dockEl, dockView());
    const p = panel();
    if (!p) return;
    p.hidden = st.open !== 'alerts';
    if (!p.hidden) render(p, alertsView());
  }

  function alertsView() {
    const list = st.alerts;
    return `<div class="ws-ai-box">
      <header class="ws-ai-head"><div><h2 id="ws-ai-title" tabindex="-1">Alerts</h2><p>${st.checkupEnabled ? st.checkedAt ? `Weekly AI check-up: ${esc(new Date(st.checkedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }))}` : 'Weekly AI check-ups enabled' : 'Rule checks only · weekly AI check-ups are off'}</p></div><button type="button" class="ws-ai-x" data-ai="close" aria-label="Close" ${pending() ? 'disabled' : ''}>${ICON.close}</button></header>
      <div class="ws-ai-thread"><p class="ws-ai-note">Rule checks use your recorded dates and statuses without AI. <a href="#settings" data-ai="go">Manage optional AI check-ups in Settings</a>.</p>${list.length ? `<ul class="ws-ai-alerts">${list.map((a, i) => `<li class="lvl-${a.level}"><span class="ws-chip ${a.level === 'bad' ? 'bad' : 'warn'}">${a.source === 'ai' ? 'AI check-up' : a.level === 'bad' ? 'Act now' : 'Watch'}</span>
          <b>${esc(a.title)}</b>${a.detail ? `<p>${esc(a.detail)}</p>` : ''}${a.next_step ? `<p class="ns"><span>Next step:</span> ${esc(a.next_step)}</p>` : ''}
          <div class="ws-ai-row">${a.link ? `<a class="ws-btn ghost small" href="${esc(a.link)}" data-ai="go">Open</a>` : ''}<button type="button" class="ws-btn ghost small" data-ai="ask-about" data-i="${i}">Ask about this</button></div></li>`).join('')}</ul>`
        : '<p class="ws-ai-empty">Nothing needs your attention right now. We check late payments, late or stuck tasks, risks that are happening, and bills due before money comes in.</p>'}</div>
    </div>`;
  }

  // A fresh opening line on each visit, so the page never feels the same. No AI, no cost.
  const LINES = [
    'What are we moving forward today?', 'Small steps add up. What’s next?', 'Let’s make today count.', 'What can I take off your plate?',
    'Ready when you are.', 'One thing at a time. Where do we start?', 'Good businesses are built on days like this.', 'What would make today a win?',
    'Let’s keep the money coming in.', 'Your plan is waiting. Shall we?', 'Got a minute? Let’s tidy something up.', 'What’s on your mind?',
    'Let’s turn today’s to-dos into done.', 'Every finished task is profit protected.', 'Tell me what you need. I’m listening.', 'Let’s keep your projects on track.',
  ];
  let lineIx = null;
  const greet = () => { if (lineIx == null) { let last = -1; try { last = Number(sessionStorage.getItem('bl-rodo-line') ?? -1); } catch { /* fine */ } lineIx = Math.floor(Math.random() * LINES.length); if (lineIx === last) lineIx = (lineIx + 1) % LINES.length; try { sessionStorage.setItem('bl-rodo-line', String(lineIx)); } catch { /* fine */ } } return LINES[lineIx]; };
  // The second line says what Rodo noticed, so it is useful as well as friendly.
  function subLine() {
    const n = st.alerts.filter(a => !snoozed(a)).length;
    if (n) return `${n === 1 ? 'One thing needs' : `${n} things need`} your attention. Let’s sort ${n === 1 ? 'it' : 'them'} out.`;
    const track = window.BLWorkspace?.insight?.('track')?.text;
    return track ? `Everything looks calm. ${track.split('.')[0]}.` : 'I’ve been keeping an eye on your tasks, money and risks.';
  }
  const laterKey = a => `bl-later-${a.id || a.title}`;
  const snoozed = a => { try { return Number(localStorage.getItem(laterKey(a))) > Date.now(); } catch { return false; } };
  // Dates in alert text read as "30 Nov", not "2026-11-30".
  const nice = t => String(t || '').replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, (m, y, mo, d) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' }).format(new Date(+y, +mo - 1, +d)));
  const creditLine = () => (st.credits ? `${st.credits.left} of ${st.credits.granted} credits left` : '');

  function composer(big) {
    const c = st.credits, out = c && c.left <= 0, msgs = st.messages, off = pending() || msgs === null;
    if (out) return `<div class="ws-ai-out">${R ? R.avatar(80, 'wave') : ''}<p><b>You have used your ${c.granted} credits.</b> ${c.requestedAt ? 'Thanks, we have your request. Our team will email you to arrange onboarding support.' : 'We would be glad to help you get set up properly. Get in touch and our team will arrange onboarding support with you.'}</p>${c.requestedAt ? '' : '<button type="button" class="ws-btn primary" data-ai="more">Get in touch for onboarding</button>'}</div>`;
    if (!st.enabled) return `<p class="ws-ai-note">${NAME} is paused just now. Your workspace still works as usual.</p>`;
    return `<form class="ws-ai-form${big ? ' rd-big' : ''}${st.draft.trim() || file ? ' has-text' : ''}" data-ai-form>
        ${file ? `<div class="rz-file">${ICON_FILE}<b>${esc(file.name)}</b><small>${esc(file.label)} · ${c?.fileCost || 5} credits</small><button type="button" data-ai="unattach" aria-label="Remove the attached file">${ICON.close}</button></div>` : ''}
        <div class="rz"><label for="ws-ai-text" class="vh">Message ${NAME}</label><textarea id="ws-ai-text" rows="${big ? 2 : 1}" maxlength="2000" placeholder="${file ? 'Add a note about the file, or just send' : `Ask ${NAME} anything about your business…`}" ${off ? 'disabled' : ''}></textarea>
        <div class="rz-row"><button type="button" class="rz-btn" data-ai="attach" aria-label="Attach a spreadsheet or picture" ${off ? 'disabled' : ''}>${R ? R.ICONS.ATTACH : '+'}</button><input type="file" id="ws-ai-file" class="vh" accept=".csv,.tsv,.txt,.xlsx,image/png,image/jpeg,image/webp,image/gif,image/heic" tabindex="-1"><span class="sp"></span>
        ${R?.canListen ? `<button type="button" class="rz-btn${dictating ? ' on' : ''}" data-ai="dictate" aria-pressed="${dictating}" aria-label="${dictating ? 'Stop dictation' : 'Dictate a message'}" ${off ? 'disabled' : ''}>${R.ICONS.MIC}</button>` : ''}
        ${R ? `<button type="button" class="rz-btn rz-talk" data-ai="talk" aria-label="Talk with ${NAME}" ${off ? 'disabled' : ''}>${R.ICONS.TALK}</button>` : ''}
        <button type="submit" class="rz-btn rz-go" aria-label="Send" ${off ? 'disabled' : ''}>${R ? R.ICONS.SEND : ICON.send}</button></div></div>
        ${dictating ? `<p class="rz-note" role="status">${R.PRIVACY}</p>` : ''}
      </form>`;
  }
  const NOTE = () => `<p class="ws-ai-note">Quick questions use your workspace records and cost nothing. A message to ${NAME} uses 1 credit; a file uses ${st.credits?.fileCost || 5}. Messages, files, recent chat, your plan and a snapshot of records go to our AI provider. Nothing changes until you choose Add. <a href="/privacy">Privacy notice</a>.</p>`;

  function nudgeCard(a, i) {
    const time = new Intl.DateTimeFormat('en-GB', { hour: 'numeric', minute: '2-digit' }).format(new Date());
    return `<section class="rd-nudge" aria-label="${NAME} noticed something">${R ? R.avatar(72, 'idle') : ''}<div>
      <p class="rd-meta">${NAME} · ${time}</p><b>Hey, there’s something you should know.</b>
      <p>${esc(nice(a.title))}${a.detail ? `. ${esc(nice(a.detail))}` : ''}</p>
      <div class="rd-row">${a.link ? `<a class="rc-pill on" href="${esc(a.link)}" data-ai="nudge-show" data-i="${i}">Show me</a>` : `<button type="button" class="rc-pill on" data-ai="ask-about" data-i="${i}">Show me</button>`}<button type="button" class="rc-pill" data-ai="later" data-i="${i}">Later</button></div></div></section>`;
  }
  function homeView() {
    const list = st.alerts.map((a, i) => [a, i]).filter(([a]) => !snoozed(a));
    const [first, ...rest] = list;
    const track = window.BLWorkspace?.insight?.('track');
    const hasHistory = (st.messages || []).some(m => m.role === 'user');
    const date = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date());
    return `<div class="rd-home">
      <p class="rd-date">${date}</p>
      <div class="rd-face">${R ? R.avatar(120, 'wave') : ''}</div>
      <h2 class="rd-hi" id="ws-ai-title" tabindex="-1">${esc(greet())}</h2>
      <p class="rd-sub">${esc(subLine())}</p>
      ${composer(true)}
      <div class="rd-chips">${CHIPS.map(([k, l, d]) => `<button type="button" class="rd-chip" data-ai="quick" data-k="${k}" ${st.messages === null ? 'disabled' : ''}>${svg(d)}<span>${l}</span></button>`).join('')}</div>
      ${first ? nudgeCard(first[0], first[1]) : ''}
      <section class="rd-away"><div class="rd-away-head"><h3>While you were away</h3><span>${rest.length + (track ? 1 : 0)} update${rest.length + (track ? 1 : 0) === 1 ? '' : 's'}</span></div>
        <ul>${rest.slice(0, 4).map(([a, i]) => `<li><span class="rd-ic ${a.level === 'bad' ? 'bad' : ''}">${svg('M12 9v4M12 17h.01M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0')}</span><div><b>${esc(nice(a.title))}</b>${a.detail ? `<p>${esc(nice(a.detail))}</p>` : ''}<button type="button" class="ws-link" data-ai="ask-about" data-i="${i}">Review with ${NAME}</button></div></li>`).join('')}
        ${track ? `<li><span class="rd-ic">${svg('M9 4h6l1 2h3v15H5V6h3zM9 11h6M9 15h4')}</span><div><b>Your plan: ${esc(track.text.split('.')[0])}.</b><p>${esc(track.text.split('.').slice(1).join('.').trim())}</p><button type="button" class="ws-link" data-ai="quick" data-k="track">Review with ${NAME}</button></div></li>` : ''}</ul>
      </section>
      ${hasHistory ? `<button type="button" class="ws-link rd-history" data-ai="thread">See our earlier conversation</button>` : ''}
      <p class="rd-foot">${NAME} · Your business companion${creditLine() ? ` · ${creditLine()}` : ''}</p>
      ${NOTE()}
    </div>`;
  }
  function msgHtml(m, mi) {
    const who = m.role === 'user' ? '' : `<div class="rd-who">${R ? R.avatar(30, 'idle') : ''}<b>${NAME}</b></div>`;
    return `<div class="ws-ai-say ${m.role === 'user' ? 'me' : 'ai'}">${who}<span class="vh">${m.role === 'user' ? 'You' : NAME}:</span>${m.role === 'user' && /^Attached: /.test(m.content) ? `<span class="ws-ai-file">${esc(m.content.split('\n')[0].slice(10))}</span>${esc(m.content.split('\n').slice(1).join('\n')).replace(/\n/g, '<br>')}` : esc(m.content).replace(/\n/g, '<br>')}
      ${m.role !== 'user' && R?.canSpeak ? `<button type="button" class="ws-ai-listen" data-ai="speak" data-i="${mi}" aria-label="Read this aloud">${SPEAKER}</button>` : ''}
      ${(m.actions || []).filter(a => a.state === 'new').length > 1 ? `<button type="button" class="ws-btn small ws-ai-all" data-ai="apply-all" data-k="${esc(m.key)}" ${pending() ? 'disabled' : ''}>Add all ${(m.actions || []).filter(a => a.state === 'new').length}</button>` : ''}
      ${(m.actions || []).length ? `<div class="ws-ai-acts">${m.actions.map((a, i) => `<div class="ws-ai-act ${a.state}" data-action-key="${esc(m.key)}" data-action-index="${i}"><span class="k">${esc(TYPE_LABEL[a.type] || a.type)}${a.op === 'update' ? ' · change' : ''}</span><span class="t">${esc(a.summary)}</span>
        ${a.state === 'new' ? `<span class="b"><button type="button" class="ws-btn primary small" data-ai="apply" data-k="${esc(m.key)}" data-i="${i}" ${pending() ? 'disabled' : ''}>${st.pendingAction === `${m.key}:${i}` ? 'Saving…' : a.op === 'update' ? 'Save change' : 'Add'}</button><button type="button" class="ws-link" data-ai="dismiss" data-k="${esc(m.key)}" data-i="${i}" ${pending() ? 'disabled' : ''}>Skip</button></span>${a.error ? `<p class="ws-small" role="alert">${esc(a.error)}</p>` : ''}` : `<span class="s" role="status" tabindex="-1">${a.state === 'done' ? 'Saved' : 'Skipped'}</span>`}</div>`).join('')}</div>` : ''}</div>`;
  }
  function localHtml(l, li) {
    if (l.role === 'user') return `<div class="ws-ai-say me"><span class="vh">You:</span>${esc(l.content)}</div>`;
    return `<div class="ws-ai-say ai rc-msg">${l.attached ? '' : `<div class="rd-who">${R ? R.avatar(30, 'idle') : ''}<b>${NAME}</b></div>`}${l.content ? `<p>${esc(l.content)}</p>` : ''}<div class="rc-body">${l.html}</div>
      <p class="rc-src">From your workspace records · no credits used${l.ask ? ` · <button type="button" class="ws-link" data-ai="ask-ai" data-i="${li}">Ask ${NAME} for advice (1 credit)</button>` : ''}</p></div>`;
  }
  function threadView() {
    const msgs = st.messages || [];
    let body = '';
    for (let i = 0; i <= msgs.length; i++) {
      body += st.local.map((l, li) => [l, li]).filter(([l]) => l.at === i).map(([l, li]) => localHtml(l, li)).join('');
      if (i < msgs.length && (st.showAll || i >= st.from)) body += msgHtml(msgs[i], i);
    }
    return `<div class="rd-chat">
      <div class="rd-bar"><button type="button" class="ws-link" data-ai="home">← New question</button><span class="sp"></span><span class="ws-small">${creditLine()}</span></div>
      <div class="ws-ai-thread" aria-live="polite">${st.from > 0 && !st.showAll ? `<button type="button" class="ws-link rd-more" data-ai="all">Show earlier messages</button>` : ''}${body}
        ${st.sending ? `<div class="ws-ai-say ai typing" role="status">${R ? R.avatar(32, 'thinking') : ''}<span class="ws-muted">${file || st.sendingFile ? 'Reading your file…' : 'Thinking…'}</span></div>` : ''}</div>
      <div class="ws-ai-foot">${composer(false)}<p class="ws-ai-note">Quick questions are free. Messages use 1 credit. Nothing changes until you choose Add. <a href="/privacy">Privacy</a></p></div>
    </div>`;
  }
  function dockView() {
    if (st.messages === null && st.loadError) return '<div class="ws-ai-empty"><p>We could not open Rodo just now. Your workspace is still available.</p><button type="button" class="ws-btn" data-ai="retry">Try again</button></div>';
    return st.thread ? threadView() : homeView();
  }
  // The page scrolls, not the thread: bring the newest message into view.
  function toLatest() { if (!docked()) return; const all = dockEl.querySelectorAll('.ws-ai-thread > .ws-ai-say.me'); const last = all[all.length - 1]; const el = last || dockEl, top = el.getBoundingClientRect().top + window.scrollY - (document.querySelector('.ws-top')?.offsetHeight || 0) - 16; window.scrollTo({ top: Math.max(0, top), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); }
  function startThread() { if (!st.thread) { st.thread = true; st.from = (st.messages || []).length; st.showAll = false; } }
  function quick(kind) {
    const card = window.BLWorkspace?.insight?.(kind); if (!card) return;
    startThread();
    const at = (st.messages || []).length, q = (CHIPS.find(c => c[0] === kind) || [])[1] || '';
    st.local.push({ at, role: 'user', content: q }, { at, role: 'ai', content: card.text, html: card.html, ask: q });
    window.blLog?.('rodo_quick', { l: kind });
    paint(); toLatest();
  }

  const ICON_FILE = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5"/></svg>';
  const grow = ta => { ta.style.height = 'auto'; ta.style.height = `${Math.min(ta.scrollHeight, 140)}px`; };

  const pad = n => String(n).padStart(2, '0');
  const nowLocal = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`; };
  async function send(text, { voice = false } = {}) {
    const attached = file;
    if ((!text && !attached) || pending() || st.messages === null || !st.enabled || st.credits?.left <= 0) return;
    if (dictating) { R?.abort(); dictating = false; }
    startThread();
    st.sending = true; st.sendingFile = Boolean(attached); st.draft = '';
    st.messages = [...(st.messages || []), { role: 'user', content: attached ? `Attached: ${attached.name}\n${text}` : text, actions: [] }];
    file = null;
    paint(); toLatest();
    window.blLog?.(attached ? 'assistant_file' : voice ? 'assistant_voice' : 'assistant_message', { n: (st.credits?.used || 0) + 1, l: attached?.kind });
    try {
      const body = { text, now: nowLocal() };
      if (attached) body.file = attached.kind === 'table' ? { name: attached.name, kind: 'table', text: attached.text } : { name: attached.name, kind: 'image', mediaType: attached.mediaType, data: attached.data };
      const r = await api.call('/api/assistant', body);
      st.messages = r.messages; st.credits = r.credits;
      const kind = !attached && guessKind(text), card = kind && window.BLWorkspace?.insight?.(kind);
      if (card) st.local.push({ at: st.messages.length, role: 'ai', content: '', html: card.html, attached: true });
      return st.messages.at(-1)?.content || '';
    } catch (e) {
      st.messages = st.messages.slice(0, -1); st.draft = text; file = attached;
      if (e.status === 402) st.credits = { ...(st.credits || {}), left: e.message.includes('file') ? st.credits?.left : 0 };
      if (!e.quiet) api.toast(e.message);
      if (voice) throw e;
    } finally { st.sending = false; st.sendingFile = false; paint(); toLatest(); if (!talk) host()?.querySelector('#ws-ai-text')?.focus({ preventScroll: true }); }
  }

  /* ---------- files: spreadsheets become CSV text here; pictures are shrunk ---------- */
  const csvCell = v => (/[",\n\r]/.test(v) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
  const colIndex = ref => [...ref.toUpperCase()].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
  async function unzip(buf) {
    const u8 = new Uint8Array(buf), dv = new DataView(buf), files = {};
    let end = -1;
    for (let i = u8.length - 22; i >= Math.max(0, u8.length - 65557); i--) if (dv.getUint32(i, true) === 0x06054b50) { end = i; break; }
    if (end < 0) throw new Error('bad zip');
    let off = dv.getUint32(end + 16, true);
    for (let n = dv.getUint16(end + 10, true); n > 0 && dv.getUint32(off, true) === 0x02014b50; n--) {
      const nlen = dv.getUint16(off + 28, true), name = new TextDecoder().decode(u8.subarray(off + 46, off + 46 + nlen));
      files[name] = { method: dv.getUint16(off + 10, true), size: dv.getUint32(off + 20, true), at: dv.getUint32(off + 42, true) };
      off += 46 + nlen + dv.getUint16(off + 30, true) + dv.getUint16(off + 32, true);
    }
    return async name => {
      const f = files[name]; if (!f) return null;
      const start = f.at + 30 + dv.getUint16(f.at + 26, true) + dv.getUint16(f.at + 28, true), data = u8.subarray(start, start + f.size);
      if (f.method === 0) return new TextDecoder().decode(data);
      const out = await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer();
      return new TextDecoder().decode(out);
    };
  }
  async function xlsxToCsv(buf) {
    if (typeof DecompressionStream !== 'function') throw new Error('This browser cannot open Excel files. Save the sheet as CSV and attach that.');
    const read = await unzip(buf), xml = s => new DOMParser().parseFromString(s, 'application/xml');
    const shared = [];
    const ss = await read('xl/sharedStrings.xml');
    if (ss) for (const si of xml(ss).getElementsByTagName('si')) shared.push([...si.getElementsByTagName('t')].map(t => t.textContent).join(''));
    let sheet = null;
    for (let i = 1; i <= 30 && !sheet; i++) sheet = await read(`xl/worksheets/sheet${i}.xml`);
    if (!sheet) throw new Error('We could not find a sheet in that file.');
    const rows = [];
    for (const row of xml(sheet).getElementsByTagName('row')) {
      const cells = [];
      for (const c of row.getElementsByTagName('c')) {
        const t = c.getAttribute('t'), v = c.getElementsByTagName('v')[0]?.textContent ?? '';
        const val = t === 's' ? shared[+v] ?? '' : t === 'inlineStr' ? [...c.getElementsByTagName('t')].map(x => x.textContent).join('') : v;
        const col = colIndex((c.getAttribute('r') || '').replace(/\d+/g, ''));
        cells[col >= 0 ? col : cells.length] = val;
      }
      if (cells.some(v => String(v ?? '').trim())) rows.push(Array.from(cells, v => csvCell(v ?? '')).join(','));
      if (rows.length >= 2000) break;
    }
    return rows.join('\n');
  }
  function shrinkPicture(f) {
    return new Promise((resolve, reject) => {
      const img = new Image(), u = URL.createObjectURL(f);
      img.onload = () => {
        URL.revokeObjectURL(u);
        for (const [max, q] of [[1600, 0.85], [1280, 0.8], [1024, 0.75]]) {
          const k = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement('canvas');
          c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
          const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
          const data = c.toDataURL('image/jpeg', q).split(',')[1];
          if (data.length < 1400000) return resolve(data);
        }
        reject(new Error('That picture is too large. Try a screenshot instead.'));
      };
      img.onerror = () => { URL.revokeObjectURL(u); reject(new Error('We could not open that picture. Try a JPG or PNG.')); };
      img.src = u;
    });
  }
  async function attachFile(f) {
    if (!f) return;
    if (f.size > 15e6) { api.toast('That file is too large. Attach one under 15 MB.'); return; }
    st.reading = true; paint();
    try {
      const name = f.name.slice(0, 120);
      if (/^image\//.test(f.type) || /\.(png|jpe?g|webp|gif|heic)$/i.test(name)) file = { name, kind: 'image', mediaType: 'image/jpeg', data: await shrinkPicture(f), label: 'Picture' };
      else if (/\.xlsx$/i.test(name)) { const text = await xlsxToCsv(await f.arrayBuffer()); if (!text.trim()) throw new Error('That spreadsheet looks empty.'); file = { name, kind: 'table', text, label: `Spreadsheet · ${text.split('\n').length} rows` }; }
      else if (/\.(csv|tsv|txt)$/i.test(name) || /^text\//.test(f.type)) { let text = await f.text(); if (/\.tsv$/i.test(name)) text = text.split(/\r?\n/).map(l => l.split('\t').map(csvCell).join(',')).join('\n'); if (!text.trim()) throw new Error('That file looks empty.'); file = { name, kind: 'table', text: text.slice(0, 40000), label: `Spreadsheet · ${text.split(/\r?\n/).length} rows` }; }
      else if (/\.xls$/i.test(name)) throw new Error('Older .xls files cannot be read here. Save it as .xlsx or CSV and attach that.');
      else throw new Error('Attach a CSV or Excel (.xlsx) file, or a picture.');
      window.blLog?.('assistant_attach', { l: file.kind });
    } catch (e) { api.toast(e.message === 'bad zip' ? 'We could not open that Excel file. Try saving it as CSV.' : e.message); }
    finally { st.reading = false; paint(); host()?.querySelector('#ws-ai-text')?.focus(); }
  }

  function toggleDictation() {
    if (dictating) { R.stop(); return; }
    const ta = host()?.querySelector('#ws-ai-text'), base = st.draft.trim() ? `${st.draft.trim()} ` : '';
    const ok = R.listen({
      onText: (f, i) => { st.draft = base + f + (i ? ` ${i}` : ''); const t = host()?.querySelector('#ws-ai-text'); if (t) { t.value = st.draft; grow(t); } },
      onEnd: () => { dictating = false; paint(); host()?.querySelector('#ws-ai-text')?.focus(); },
      onError: code => { dictating = false; paint(); api.toast(code === 'not-allowed' || code === 'service-not-allowed' ? 'Allow the microphone for this site to dictate.' : 'Dictation stopped. Please try again.'); },
    });
    if (ok) { dictating = true; paint(); ta?.blur(); }
  }
  function startTalk() {
    if (!R || pending() || st.messages === null || st.credits?.left <= 0) return;
    if (dictating) { R.abort(); dictating = false; }
    window.blLog?.('assistant_talk');
    talk = R.conversation({
      intro: () => (st.messages.length ? `Hi, it's ${NAME}. What can I do for you?` : ''),
      send: async text => {
        const reply = await send(text, { voice: true });
        if (reply === undefined && st.credits?.left <= 0) return 'You have used all your credits. Close this and choose Get in touch, and we will help with onboarding.';
        const n = (st.messages?.at(-1)?.actions || []).filter(a => a.state === 'new').length;
        return n ? { text: reply, note: `${NAME} suggested ${n} change${n === 1 ? '' : 's'} for your workspace.`, button: 'Review in chat' } : reply;
      },
      onClose: ({ draft }) => { talk = null; if (draft) st.draft = draft; paint(); host()?.querySelector('#ws-ai-text')?.focus(); },
    });
  }
  async function applyAll(key) {
    const m = st.messages?.find(x => x.key === key);
    if (!m) return;
    for (let i = 0; i < (m.actions || []).length; i++) if (m.actions[i].state === 'new') { await act(key, i, true); if (m.actions[i].state === 'new') break; }
  }

  async function act(key, i, apply) {
    if (pending()) return;
    const m = st.messages.find(x => x.key === key); const a = m?.actions?.[i];
    if (!a || a.state !== 'new') return;
    st.pendingAction = `${key}:${i}`;
    delete a.error;
    paint();
    let saved = false;
    try {
      const result = await api.call('/api/assistant/action', { key, index: i, action: apply ? 'apply' : 'dismiss' });
      if (apply) {
        if (result.record) api.saved(result.record);
        else if (result.existing) api.toast('This suggestion was already saved. Its record has since been deleted.');
        window.blLog?.('assistant_action_saved', { l: a.type });
      }
      a.state = result.action.state; saved = true;
      if (apply) loadAlerts();
    } catch (e) {
      if (!e.quiet) { a.error = e.status ? e.message : 'We could not confirm the save. Try again; retrying this suggestion will not create a duplicate.'; api.toast(a.error); }
    } finally {
      st.pendingAction = null;
      paint();
      const action = [...(host()?.querySelectorAll('[data-action-key]') || [])].find(el => el.dataset.actionKey === key && el.dataset.actionIndex === String(i));
      (saved ? action?.querySelector('.s') : action?.querySelector('[data-ai=apply]'))?.focus({ preventScroll: true });
    }
  }

  async function onClick(e) {
    const t = e.target.closest('[data-ai]');
    if (!t) { if (e.target.classList?.contains('ws-ai-panel')) close(); return; }
    const k = t.dataset.ai;
    if (k === 'open') open('chat');
    else if (k === 'retry') { st.loadError = false; loadChat(); }
    else if (k === 'quick') quick(t.dataset.k);
    else if (k === 'home') { st.thread = false; paint(); window.scrollTo(0, 0); }
    else if (k === 'thread') { st.thread = true; st.from = 0; st.showAll = true; paint(); }
    else if (k === 'all') { st.showAll = true; paint(); }
    else if (k === 'ask-ai') { const l = st.local[+t.dataset.i]; if (l?.ask) send(`${l.ask} Please give me your advice, based on my workspace.`); }
    else if (k === 'later') { const a = st.alerts[+t.dataset.i]; if (a) { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(8, 0, 0, 0); try { localStorage.setItem(laterKey(a), String(d.getTime())); } catch { /* fine */ } api.toast('Okay. I’ll bring it up again tomorrow.'); paint(); } }
    else if (k === 'nudge-show') { /* the link navigates */ }
    else if (k === 'alerts') open('alerts');
    else if (k === 'close') close();
    else if (k === 'go') close();
    else if (k === 'talk') { if (docked() && st.messages) startTalk(); else { st.talkOnDock = true; open('chat'); } }
    else if (k === 'dictate') toggleDictation();
    else if (k === 'attach') host()?.querySelector('#ws-ai-file')?.click();
    else if (k === 'unattach') { file = null; paint(); }
    else if (k === 'speak') { const m = st.messages?.[+t.dataset.i]; if (m) R?.speak(m.content); }
    else if (k === 'apply-all') applyAll(t.dataset.k);
    else if (k === 'ask-about') { const a = st.alerts[+t.dataset.i]; st.draft = a ? `About “${a.title}”: what should we do?` : ''; if (st.open === 'alerts') close(); if (docked()) { paint(); host()?.querySelector('#ws-ai-text')?.focus(); } else open('chat'); }
    else if (k === 'apply') act(t.dataset.k, +t.dataset.i, true);
    else if (k === 'dismiss') act(t.dataset.k, +t.dataset.i, false);
    else if (k === 'more') {
      if (pending()) return;
      st.requestingCredits = true; t.disabled = true; paint();
      try { const r = await api.call('/api/assistant/credits/request', {}); st.credits = r.credits; api.toast('Thanks. Our team will email you to arrange onboarding support.'); window.blLog?.('assistant_credits_requested'); } catch (err) { if (!err.quiet) api.toast(err.message); }
      finally { st.requestingCredits = false; paint(); }
    }
  }
  document.addEventListener('submit', e => {
    if (!e.target.matches?.('[data-ai-form]')) return;
    e.preventDefault();
    send(e.target.querySelector('textarea').value.trim());
  });
  window.addEventListener('beforeunload', () => { R?.abort(); R?.hush(); });
  document.addEventListener('input', e => { if (e.target.id === 'ws-ai-text') { st.draft = e.target.value; grow(e.target); e.target.closest('form')?.classList.toggle('has-text', Boolean(st.draft.trim() || file)); } });
  document.addEventListener('change', e => { if (e.target.id === 'ws-ai-file') { const f = e.target.files?.[0]; e.target.value = ''; attachFile(f); } });
  document.addEventListener('keydown', e => {
    if (e.target.id !== 'ws-ai-text' || e.key !== 'Enter' || e.isComposing) return;
    if (matchMedia('(hover: hover) and (pointer: fine)').matches && !e.shiftKey) { e.preventDefault(); send(e.target.value.trim()); }
  });
  window.addEventListener('beforeunload', e => { if (st.draft.trim() || pending()) { e.preventDefault(); e.returnValue = ''; } });

  // A new sign-in (another business) must not show the previous thread.
  function reset() { talk?.close(); talk = null; file = null; dictating = false; R?.abort(); focusScope?.release(false); window.BLWorkspace?.releaseModal(); focusScope = null; st = { messages: null, credits: null, enabled: true, sending: false, draft: '', open: null, alerts: [], checkedAt: null, loadingAlerts: false, thread: false, local: [], from: 0 }; checkupAsked = false; dockEl = null; document.body.classList.remove('ws-locked'); }
  window.BLAssistant = { attach, open, close, reset, dock };
})();
