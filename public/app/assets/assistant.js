/* Rodo, the workspace assistant. Chat history is stored. Suggested record changes require owner
   confirmation through the server's atomic action endpoint. Scheduled AI reviews are opt-in.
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
  const TYPE_LABEL = { member: 'Person or role', project: 'Project', task: 'Task', invoice: 'Customer invoice', bill: 'Supplier bill', entry: 'Income or cost', risk: 'Risk', customer: 'Customer', supplier: 'Supplier', sales_order: 'Sales order', purchase_order: 'Purchase order', receipt: 'Payment received', product: 'Product', contract: 'Contract', reminder: 'Reminder', requirement: 'Add to your setup', change_request: 'Set-up request', report: 'Report' };
  /* SPEC 7a: the browser's time zone, for a report card sent by itself; and a time as people say it. */
  const ZONE = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { return ''; } })();
  const atWords = at => { const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(String(at || '')); if (!m) return String(at || ''); const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])); return `${d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', ...(d.getUTCFullYear() !== new Date().getFullYear() && { year: 'numeric' }), timeZone: 'UTC' }).replace(',', '')}, ${Number(m[4])}:${m[5]}`; };
  /* Suggestions for a ready-made list that is off: the records save either way; one tap shows the list. */
  const TYPE_MODULE = { customer: 'sales', sales_order: 'sales', receipt: 'sales', supplier: 'purchasing', purchase_order: 'purchasing', product: 'catalog', contract: 'contracts' };
  const offModules = m => { const on = api?.profile?.()?.modules || []; return [...new Set((m.actions || []).map(a => TYPE_MODULE[a.type]).filter(x => x && api?.switchLabel?.[x] && !on.includes(x)))]; };
  function switchHtml(m, mi) {
    if (m.role === 'user' || !api?.switchOn) return '';
    const off = offModules(m);
    if (!off.length || (st.messages || []).some((x, j) => j > mi && offModules(x).length)) return '';
    return `<div class="ws-ai-switch"><p>${off.length === 1 ? `${esc(api.switchLabel[off[0]])} isn’t switched on yet.` : 'These lists aren’t switched on yet.'} Records are saved either way. Switch on to see them as a list.</p>${off.map(x => `<button type="button" class="ws-btn small" data-ai="switch-on" data-m="${esc(x)}" ${pending() ? 'disabled' : ''}>Switch on ${esc(api.switchLabel[x])}</button>`).join(' ')}</div>`;
  }
  const NAME = R?.NAME || 'Assistant';
  const SPEAKER = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9h3l5-4v14l-5-4H4zM16 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11"/></svg>';

  let api = null;          // { app, call, records, saved, toast, pilotId }
  const initialState = () => ({ waEdits: {}, messages: null, credits: null, enabled: true, sending: false, draft: '', open: null, alerts: [], attention: null, legacyAlerts: [], checkedAt: null, loadingAlerts: false, thread: false, local: [], from: 0, alertFilter: 'open' });
  let st = initialState();
  let attentionTimer = null, sessionEpoch = 0, speakingIndex = null, slowTimer = null;
  // Any stop (Stop speaking, the voice view, leaving the tab) returns Read aloud to its ready state.
  R?.onSpeaking?.(on => { if (!on && speakingIndex !== null) { speakingIndex = null; paint(); } });
  let checkupAsked = false;
  let focusScope = null;
  const pending = () => st.sending || st.pendingAction || st.pendingAttention || st.reviewing || st.requestingCredits || st.reading;
  let lastFile = null;      // the last file sent to BaseLattice, whole, so "Import into …" can put it into a module as it is
  let file = null;          // { name, kind: 'table'|'image', text?, mediaType?, data?, url?, label }
  // Pictures sent while this page is open, by message key: the server keeps only the picture's name.
  const seen = new Map();
  let dictating = false, talk = null;
  // Rodo lives in the main area on the Rodo page ("docked"). The pop-up panel is only used for alerts.
  let dockEl = null;
  let rodoTeamPreview = null;
  let rodoCorner = null;
  const docked = () => Boolean(dockEl?.isConnected);
  const host = () => (docked() ? dockEl : panel());
  const CHIPS = [
    ['brief', 'Show today’s priorities', 'M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10M12 1.5v2M12 20.5v2M4.6 4.6l1.4 1.4M18 18l1.4 1.4M1.5 12h2M20.5 12h2'],
    ['pnl', 'Show profit & loss', 'M4 20V10M10 20V4M16 20v-7M22 20H2M3 4l5 4 4-3 8 6'],
    ['cash', 'Review invoices and costs', 'M3 7h15a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3zM3 7l11-4v4M17 14h.01'],
    ['projects', 'Review my projects', 'M3 7h7l2 2h9v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1z'],
    ['track', 'Review plan progress', 'M4 20V10M10 20V4M16 20v-7M22 20H2'],
  ];
  const svg = d => `<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
  // Questions that one of the record cards can answer, so typed questions get real figures too.
  // A new workspace (profile.coreOnly) has no money or project screens: no chips or cards about them.
  const coreOnly = () => api?.profile?.()?.coreOnly === true;
  const MONEY_KINDS = ['pnl', 'cash', 'projects', 'track']; // track: plan tasks and risks, which a new workspace doesn't have
  const chipsFor = () => (coreOnly() ? CHIPS.filter(c => !MONEY_KINDS.includes(c[0])) : CHIPS);
  const guessKind = q => { const k = guessAny(q); return coreOnly() && MONEY_KINDS.includes(k) ? '' : k; };
  const guessAny = q => /profit|p\s*&\s*l|\bpnl\b|margin|\bloss\b|how (is|was|did) (the|this|last) month/i.test(q) ? 'pnl' : /cash|money|revenue|profit|expens|income|invoice|owe|bill|paid/i.test(q) ? 'cash' : /project|job|site/i.test(q) ? 'projects' : /on track|progress|plan|risk/i.test(q) ? 'track' : /today|brief|due|this week/i.test(q) ? 'brief' : '';
  const safeHref = value => typeof value === 'string' && /^#(?:now|memory|rodo|home|workspace|insights|strategy|tasks|reminders|projects|team|customers|sales-orders|money-in|receipts|suppliers|purchase-orders|money-out|products|contracts|pnl|risks|facts|decisions|plan|settings|more|made|modules|setup)(?:\?[a-zA-Z0-9_=&%.-]{0,240})?$/.test(value) ? value : '';
  const sourceRoute = { member: '#team', project: '#projects', task: '#tasks', invoice: '#money-in', bill: '#money-out', entry: '#pnl', risk: '#risks', reminder: '#reminders', customer: '#customers', supplier: '#suppliers', sales_order: '#sales-orders', purchase_order: '#purchase-orders', receipt: '#receipts', product: '#products', contract: '#contracts', plan: '#plan' };
  const safeRecordId = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(value);
  const partialAttention = () => Number(st.attention?.counts?.total ?? st.attention?.total ?? 0) > (st.attention?.alerts || []).length;
  const coverageText = () => { const shown = (st.attention?.alerts || []).length; return `Showing ${shown} highest-priority alert${shown === 1 ? '' : 's'} of ${Number(st.attention?.counts?.total ?? st.attention?.total ?? 0)}. Your record pages show all saved records.`; };
  const timeLabel = value => { const d = new Date(value); return value && Number.isFinite(d.getTime()) ? new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }).format(d) : ''; };
  const notifyAttention = () => api?.app?.dispatchEvent(new CustomEvent('bl-attention'));
  function sourcesHtml(sources, { closePanel = false } = {}) {
    const rows = (Array.isArray(sources) ? sources : []).slice(0, 20).flatMap(s => {
      if (!s || typeof s !== 'object') return [];
      let href = safeHref(s.href || sourceRoute[s.type]); if (!href) return [];
      if (sourceRoute[s.type]) href = sourceRoute[s.type] + (s.type !== 'plan' && safeRecordId(s.id) ? `?record=${encodeURIComponent(s.id)}` : '');
      const at = timeLabel(s.updatedAt);
      return [`<li><a href="${esc(href)}"${closePanel ? ' data-ai="go"' : ''}>${esc(s.title || s.label || TYPE_LABEL[s.type] || 'Open record')}</a>${at ? `<small>Record updated ${esc(at)}</small>` : ''}</li>`];
    });
    return rows.length ? `<div class="ws-ai-sources"><span>Based on your records</span><ul>${rows.join('')}</ul></div>` : '';
  }

  /* The + menu, as in ChatGPT (23 Dec 2026): what kind of file, then the picker for it. */
  const ATTACH_KINDS = [
    ['pdf', 'PDF', 'Invoices, statements, contracts', '.pdf,application/pdf', 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M9 13h6M9 17h4'],
    ['sheet', 'Excel or CSV', 'Price lists, stock, customers', '.xlsx,.xls,.csv,.tsv,.txt', 'M4 4h16v16H4zM4 10h16M4 15h16M10 4v16'],
    ['photo', 'Photo or picture', 'Receipts, notes, screenshots', 'image/png,image/jpeg,image/webp,image/gif,image/heic', 'M4 6h16v12H4zM8 13l3-3 5 5M15 10h.01'],
  ];
  const attachMenu = (menuId, inputId, camId) => `<div class="rz-menu" id="${menuId}" role="menu" hidden>${ATTACH_KINDS.map(([k, l, d, acc, ic]) => `<button type="button" role="menuitem" data-ai="pick" data-for="${inputId}" data-accept="${acc}"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ic}"/></svg><span><b>${l}</b><small>${d}</small></span></button>`).join('')}${camId && matchMedia('(pointer: coarse)').matches ? `<button type="button" role="menuitem" data-ai="pick" data-for="${camId}"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg><span><b>Take a photo</b><small>Of a receipt, a page or a shelf</small></span></button>` : ''}</div>`;
  function attach(a) {
    api = a;
    const app = a.app;
    if (!app) return;
    rodoCorner?.destroy(); rodoCorner = null;
    app.querySelector('[data-rodo-corner]')?.remove();
    app.querySelector('.ws-ai-fab')?.remove();
    app.querySelector('.ws-ai-panel')?.remove();
    app.querySelector('.ws-rodo-fab')?.remove(); app.querySelector('.ws-rodo-overlay')?.remove(); app.querySelector('.ws-rodoside')?.remove();
    app.querySelector('[data-chatbar]')?.remove();
    // One message bar at the bottom of every screen (22 Dec 2026): no corner button and no pop-up. Sending, or
    // adding a file, carries on in the chat on the Rodo screen, where there is room to read and decide.
    app.insertAdjacentHTML('beforeend', `
      <div class="ws-ai-panel" id="ws-ai-panel" role="dialog" aria-modal="true" aria-labelledby="ws-ai-title" hidden></div>
      <form class="ws-chatbar" data-chatbar aria-label="Message ${NAME}"><div class="ws-chatbar-in">
        <button type="button" class="ws-chatbar-plus" data-ai="bar-attach" aria-haspopup="menu" aria-expanded="false" aria-label="Add a file or photo for ${NAME}"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button>
        ${attachMenu('ws-bar-menu', 'ws-bar-file', '')}<input type="file" id="ws-bar-file" class="vh" accept=".pdf,.csv,.tsv,.txt,.xlsx,.xls,image/png,image/jpeg,image/webp,image/gif,image/heic" tabindex="-1">
        <label for="ws-bar-text" class="vh">Message ${NAME}</label>
        <textarea id="ws-bar-text" rows="1" maxlength="2000" placeholder="Ask ${NAME} anything…" enterkeyhint="send"></textarea>
        <button type="submit" class="ws-chatbar-go rz-go" aria-label="Send to ${NAME}"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button>
      </div></form>`);
    const onRodo = () => app.classList.toggle('on-rodo', /^#rodo\b/.test(location.hash));
    onRodo(); if (!app.dataset.rodoHash) { app.dataset.rodoHash = '1'; window.addEventListener('hashchange', onRodo); }
    /* S02 (UX review, 25 Dec 2026): no Messages button any more (the round Rodo button on a phone, the
       Messages pill on a computer). Rodo is the chat: what he has to say is his first message there (homeView). */
    if (!app.dataset.aiWired) {
      app.dataset.aiWired = '1';
      app.addEventListener('click', onClick);
    }
    paintBadge();
    loadAlerts();
    loadChat();
    clearInterval(attentionTimer);
    attentionTimer = setInterval(() => { if (!document.hidden && st.open !== 'alerts' && api?.app?.isConnected) loadAlerts(); }, 60000);
    if (st.open) paint();
    // The ask bar on Home introduces the assistant; no separate welcome message.
  }

  /* The first page is enough for the badge. Once the owner has opened Attention every check is read, before anything
     is drawn, so the list never shrinks and grows again at each refresh. */
  async function readAttention(activeApi) {
    let page = await activeApi.call('/api/assistant/attention');
    if (!st.allAttention) return page;
    const alerts = [...(page.alerts || [])], version = page.queueVersion;
    for (let i = 0; i < 20 && page.nextOffset != null; i++) {
      const next = await activeApi.call(`/api/assistant/attention?offset=${page.nextOffset}&limit=200`);
      if (next.queueVersion !== version) break; // it changed while reading: the next refresh has the rest
      alerts.push(...(next.alerts || [])); page = next;
    }
    return { ...page, alerts, counts: { ...page.counts, shown: alerts.length, omitted: Math.max(0, page.counts.total - alerts.length) } };
  }
  async function loadAlerts() {
    if (!api?.app?.isConnected) return;
    if (st.loadingAlerts) { st.alertRefreshQueued = true; return; }
    const epoch = sessionEpoch, activeApi = api;
    st.loadingAlerts = true;
    try {
      const [attention, legacy] = await Promise.allSettled([readAttention(activeApi), activeApi.call('/api/assistant/alerts'), window.BLHelp?.load()]);
      if (epoch !== sessionEpoch) return;
      st.attentionError = attention.status === 'rejected';
      if (attention.status === 'fulfilled') st.attention = attention.value;
      if (legacy.status === 'fulfilled') {
        const r = legacy.value;
        st.legacyAlerts = r.alerts || []; st.checkedAt = r.checkedAt; st.checkupEnabled = r.checkupEnabled === true;
      }
      syncAlerts();
      paintBadge(); paint(); notifyAttention();
      const r = legacy.status === 'fulfilled' ? legacy.value : null;
      if (r?.checkupEnabled === true && r.checkupDue && !checkupAsked) {
        checkupAsked = true;
        activeApi.call('/api/assistant/checkup', {}).then(c => { if (epoch === sessionEpoch && c.ran) { st.legacyAlerts = c.alerts || st.legacyAlerts; st.checkedAt = new Date().toISOString(); syncAlerts(); paintBadge(); paint(); } }).catch(() => {});
      }
    } finally {
      if (epoch === sessionEpoch) { st.loadingAlerts = false; if (st.alertRefreshQueued) { st.alertRefreshQueued = false; loadAlerts(); } }
    }
  }
  async function loadMoreAlerts() {
    const offset = st.attention?.nextOffset;
    if (offset === null || offset === undefined || st.loadingMoreAlerts || st.loadingAlerts) return;
    const epoch = sessionEpoch, activeApi = api, version = st.attention.queueVersion;
    st.loadingMoreAlerts = true; paint();
    try {
      const page = await activeApi.call(`/api/assistant/attention?offset=${offset}&limit=100`);
      if (epoch !== sessionEpoch) return;
      if (version && page.queueVersion !== version) {
        st.reviewNotice = 'The queue changed while you were reading it. Showing the latest first page; load more again to continue.';
        await loadAlerts(); return;
      }
      const seen = new Set((st.attention.alerts || []).map(a => a.id));
      const alerts = [...(st.attention.alerts || []), ...(page.alerts || []).filter(a => !seen.has(a.id))];
      st.attention = { ...page, alerts, counts: { ...page.counts, shown: alerts.length, omitted: Math.max(0, page.counts.total - alerts.length) } };
      syncAlerts(); paintBadge(); notifyAttention();
    } catch (error) { if (epoch === sessionEpoch && !error.quiet) st.reviewNotice = 'More checks could not load. Your loaded checks are still available; try again when connected.'; }
    finally { if (epoch === sessionEpoch) { st.loadingMoreAlerts = false; paint(); } }
  }
  async function checkConversation() {
    if (st.checkingConversation) return;
    const epoch = sessionEpoch, activeApi = api;
    st.checkingConversation = true;
    try {
      const result = await activeApi.call(st.retryOperationId ? `/api/assistant/requests/${encodeURIComponent(st.retryOperationId)}` : '/api/assistant');
      if (epoch !== sessionEpoch) return;
      st.messages = result.messages || []; st.credits = result.credits; st.enabled = result.enabled;
      if (result.chat != null) { st.chat = result.chat; st.nextChat = null; } if (result.chats) st.chats = result.chats;
      if (result.job?.status === 'failed') { st.retryOperationId = null; st.retryText = null; }
      const saved = result.job?.status === 'done';
      const activeJob = result.activeJob || (['queued','running'].includes(result.job?.status) ? result.job : null);
      if (saved) { st.draft = ''; st.retryOperationId = null; st.retryText = null; }
      st.jobError = result.job?.status === 'failed' ? result.job.error || 'The earlier request failed. Your credit was returned; you can send a new request.' : activeJob ? 'Your earlier request is still active. Waiting for its saved result.' : saved ? 'Your earlier message was saved. Review the conversation before sending another update.' : 'Saved conversation checked. Your draft is still available; you can retry when connected.';
      if (activeJob) resumeJob(activeJob, activeApi, epoch);
      st.thread = true; st.showAll = true; st.from = 0; notifyAttention();
    } catch (error) { if (epoch === sessionEpoch && !error.quiet) st.jobError = 'The saved conversation could not be checked. Your draft is retained in this tab. Try checking again when connected.'; }
    finally { if (epoch === sessionEpoch) { st.checkingConversation = false; paint(); } }
  }
  function syncAlerts() {
    const managed = (st.attention?.alerts || []).map(a => ({ ...a, managed: true }));
    const legacy = (st.legacyAlerts || []).filter(a => !st.attention || a.source === 'ai').map(a => ({ ...a, state: 'open' }));
    st.alerts = [...managed, ...legacy];
  }
  /* The count shows on every Messages button: Rodo in the side menu on a computer, the top bar's on the phone. */
  function paintBadge() {
    const all = [...(api?.app?.querySelectorAll('.ws-bell-n') || [])];
    if (!all.length) return;
    const alerts = st.alerts.filter(a => !snoozed(a)), count = Number(st.attention?.counts?.open ?? alerts.filter(a => a.managed).length) + alerts.filter(a => !a.managed).length + (window.BLHelp?.count() || 0);
    for (const n of all) {
      n.hidden = !count; n.textContent = count > 9 ? '9+' : String(count);
      const b = n.closest('[data-ai="alerts"]'); if (!b) continue;
      b.setAttribute('aria-label', count ? `Messages from ${NAME}: ${count}` : `Messages from ${NAME}: none`);
      b.classList.toggle('has-bad', alerts.some(a => a.level === 'bad'));
    }
  }
  // The Messages button you can see (the side menu's on a computer), for focus to come back to.
  const shownBell = () => [...(api?.app?.querySelectorAll('[data-ai="alerts"]') || [])].find(b => b.offsetParent !== null) || api?.app?.querySelector('.ws-bell');

  async function loadChat() {
    if (st.messages || st.loadingChat) return;
    const epoch = sessionEpoch, activeApi = api;
    st.loadingChat = true; st.loadError = false;
    try {
      const r = await activeApi.call('/api/assistant');
      if (epoch !== sessionEpoch) return;
      st.messages = r.messages || []; st.credits = r.credits; st.enabled = r.enabled; st.chat = r.chat ?? ''; st.chats = r.chats || [];
      if (r.activeJob?.id) resumeJob(r.activeJob, activeApi, epoch);
    }
    catch (e) { if (epoch === sessionEpoch) { st.loadError = true; if (!e.quiet) activeApi.toast(e.message); } }
    finally { if (epoch === sessionEpoch) { st.loadingChat = false; paint(); notifyAttention(); } }
  }
  async function waitForJob(job, activeApi, epoch) {
    if (!job?.id || !/^[a-zA-Z0-9_-]{1,100}$/.test(job.id)) throw new Error('BaseLattice couldn’t start this review. Try again.');
    st.jobId = job.id;
    paint();
    for (let attempt = 0; attempt < 180; attempt++) {
      if (epoch !== sessionEpoch) throw Object.assign(new Error('Sign-in changed.'), { quiet: true });
      const result = await activeApi.call(`/api/assistant/jobs/${encodeURIComponent(job.id)}`);
      if (epoch !== sessionEpoch) throw Object.assign(new Error('Sign-in changed.'), { quiet: true });
      if (result.job?.status === 'done') return result;
      if (result.job?.status === 'failed') throw Object.assign(new Error(result.error || result.job.error || 'BaseLattice couldn’t finish that request. Please try again.'), { status: 502 });
      if (!['queued', 'running'].includes(result.job?.status)) throw new Error('BaseLattice couldn’t confirm this request. Reload to check the latest conversation.');
      await new Promise(resolve => setTimeout(resolve, 2000));
    }
    throw new Error('BaseLattice is still working. Reload to return to this request.');
  }
  async function resumeJob(job, activeApi, epoch) {
    if (st.jobId === job.id) return;
    st.sending = true; st.thread = true; st.from = Math.max(0, (st.messages || []).length - 1); st.fromKey = (st.messages || [])[st.from - 1]?.key || '';
    try {
      const result = await waitForJob(job, activeApi, epoch);
      if (epoch !== sessionEpoch) return;
      st.messages = result.messages || st.messages; st.credits = result.credits || st.credits; st.retryOperationId = null; st.retryText = null; st.replyNotice = 'BaseLattice replied.'; notifyAttention();
      if (result.chat != null) { st.chat = result.chat; st.nextChat = null; } if (result.chats) st.chats = result.chats;
      window.BLMade?.refresh?.(); // every reply: a card made into a module, or records BaseLattice saved (B39)
      loadAlerts();
    } catch (error) { if (epoch === sessionEpoch && !error.quiet) { st.jobError = error.message; activeApi.toast(error.message); } }
    finally { if (epoch === sessionEpoch) { st.sending = false; st.jobId = null; paint(); } }
  }
  /* B43: the chat as the server has it now. Called when a module Rodo was making is ready, so his "Done"
     and the chat's name show without a reload. Never while a message is on its way. */
  async function reloadChat() {
    if (!st.messages || pending()) return;
    const epoch = sessionEpoch, activeApi = api, fresh = Boolean(st.nextChat);
    try {
      const r = await activeApi.call(`/api/assistant${!fresh && st.chat != null ? `?chat=${encodeURIComponent(st.chat)}` : ''}`);
      if (epoch !== sessionEpoch || pending()) return;
      if (r.chats) st.chats = r.chats;
      if (r.credits) st.credits = r.credits;
      if (!fresh && r.messages && (r.chat ?? '') === (st.chat ?? '')) st.messages = r.messages;
      paint();
    } catch { /* the next visit loads it */ }
  }
  /* The chat lives on the Rodo screen only: anything that asks for it goes there. */
  function toRodo() {
    if (st.open === 'alerts') close();
    if (/^#rodo\b/.test(location.hash) && docked()) { host()?.querySelector('#ws-ai-text')?.focus(); return; }
    st.focusDraft = true; location.hash = '#rodo';
  }
  function dock(el) {
    dockEl = el;
    paint();
    // A record's "Ask Rodo about …" left a draft: the box shows it, ready to finish and send.
    if (st.focusDraft && docked()) { st.focusDraft = false; requestAnimationFrame(() => { const ta = host()?.querySelector('#ws-ai-text'); if (ta) { ta.focus({ preventScroll: true }); ta.setSelectionRange(ta.value.length, ta.value.length); } }); }
    loadChat().then(() => {
      if (st.talkOnDock && docked()) { st.talkOnDock = false; startTalk(); }
      // A message sent from the bar on another screen: it goes now, here, where Rodo answers it.
      if (st.sendOnDock != null && docked()) { const t = st.sendOnDock; st.sendOnDock = null; st.draft = t; paint(); if (t || file) send(t); }
    });
  }
  async function open(which) {
    if (which === 'chat') { toRodo(); return; }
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
      dismiss: close, fallback: shownBell,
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
    const oldTeam = el.querySelector('[data-rodo-team]');
    const teamState = oldTeam ? { open: oldTeam.open, selected: oldTeam.dataset.selectedRole } : null;
    if (el === dockEl) { rodoTeamPreview?.destroy(); rodoTeamPreview = null; }
    const active = el.contains(document.activeElement) ? document.activeElement : null;
    const identity = active ? { id: active.id, action: active.dataset.ai, key: active.dataset.k, index: active.dataset.i,
      rodoRole: active.dataset.rodoRole, rodoSummary: active.matches('.rodo-team > summary'),
      statusKey: active.closest('[data-action-key]')?.dataset.actionKey, statusIndex: active.closest('[data-action-key]')?.dataset.actionIndex,
      start: active.selectionStart, end: active.selectionEnd } : null;
    const oldThread = el.querySelector('.ws-ai-thread');
    const scroll = oldThread?.scrollTop || 0, atBottom = !oldThread || oldThread.scrollHeight - oldThread.clientHeight - scroll < 60;
    el.innerHTML = html;
    el.setAttribute('aria-busy', String(Boolean(pending())));
    const th = el.querySelector('.ws-ai-thread'); if (th) th.scrollTop = th.querySelector('.ws-ai-filters') ? (oldThread?.querySelector('.ws-ai-filters') ? scroll : 0) : atBottom ? th.scrollHeight : scroll; // Messages read from the top
    const ta = el.querySelector('#ws-ai-text'); if (ta) { ta.value = st.draft; grow(ta); }
    el.querySelectorAll('.rc-body').forEach(b => window.BLWorkspace?.wireChart?.(b));
    if (el === dockEl) window.BLMade?.fillChat?.(el);
    if (el === dockEl && el.querySelector('[data-rodo-team]')) {
      const team = el.querySelector('[data-rodo-team]');
      rodoTeamPreview = window.RodoTeam?.bind(el) || null;
      if (teamState) {
        team.open = teamState.open;
        rodoTeamPreview?.select(teamState.selected);
        rodoTeamPreview?.setState('idle');
      }
    }
    if (identity) {
      let target = identity.id ? el.querySelector(`#${CSS.escape(identity.id)}`) : null;
      if (!target && identity.rodoRole) target = el.querySelector(`[data-rodo-role="${CSS.escape(identity.rodoRole)}"]`);
      if (!target && identity.rodoSummary) target = el.querySelector('.rodo-team > summary');
      if (!target && identity.action) target = [...el.querySelectorAll('[data-ai]')].find(x => x.dataset.ai === identity.action && x.dataset.k === identity.key && x.dataset.i === identity.index);
      if (!target && identity.statusKey) target = [...el.querySelectorAll('[data-action-key]')].find(x => x.dataset.actionKey === identity.statusKey && x.dataset.actionIndex === identity.statusIndex)?.querySelector('.s');
      if (!target || target.disabled) target = el.querySelector('#ws-ai-title') || el.querySelector('#ws-ai-text');
      target?.focus({ preventScroll: true });
      if (target?.id === 'ws-ai-text' && identity.start != null) target.setSelectionRange(identity.start, identity.end);
    }
  }
  function paint() {
    window.BLWorkspace?.usage?.(st.credits);
    sideChats();
    if (docked()) render(dockEl, dockView());
    const p = panel();
    if (!p) return;
    p.hidden = st.open !== 'alerts';
    if (!p.hidden) render(p, alertsView());
  }

  function alertsView() {
    // B133 (QC 25 Dec): the same empty words as Now ("Nothing needs you right now."); the Open / Snoozed / Dismissed
    // filters show only once something was snoozed or dismissed.
    const filter = st.alertFilter || 'open';
    const list = st.alerts.map((a, i) => [a, i]).filter(([a]) => (a.managed ? a.state || 'open' : 'open') === filter);
    const counts = name => Number(st.attention?.counts?.[name] ?? st.alerts.filter(a => a.managed && (a.state || 'open') === name).length) + st.alerts.filter(a => !a.managed && name === 'open').length;
    const checked = timeLabel(st.attention?.checkedAt);
    const watch = st.attention?.watch;
    return `<div class="ws-ai-box">
      <header class="ws-ai-head"><div><h2 id="ws-ai-title" tabindex="-1">Messages from ${NAME}</h2><p>${checked ? `Records checked ${esc(checked)}` : st.loadingAlerts ? 'Checking your records…' : 'From your saved business records'}</p></div><button type="button" class="ws-ai-x" data-ai="close" aria-label="Close" ${pending() ? 'disabled' : ''}>${ICON.close}</button></header>
      <div class="ws-ai-thread">
        ${window.BLHelp?.messagesHtml() || ''}
        <div class="ws-ai-watch"><p class="ws-ai-note">${watch?.enabled ? `Scheduled reviews are on${watch.lastRunAt ? `. Last review ${esc(timeLabel(watch.lastRunAt))}` : '. Your first scheduled review is pending'}.` : 'Scheduled reviews are off. Your saved dates and statuses are checked when you use the app.'} <a href="#settings" data-ai="go">Review settings</a>.</p><button type="button" class="ws-btn ghost small" data-ai="review-now" ${pending() ? 'disabled' : ''}>${st.reviewing ? 'Reviewing…' : 'Review now'}</button></div>
        <p class="ws-ai-note">Review now sends your plan and relevant records for an AI review. Suggested changes still need your approval.</p>
        ${st.reviewNotice ? `<p class="ws-small" role="status">${esc(st.reviewNotice)}</p>` : ''}
        ${watch?.reviewUnavailable ? '<p class="ws-ai-error" role="status">The latest AI review couldn’t finish. Recorded-date and status checks remain available.</p>' : ''}
        ${st.attentionError ? `<p class="ws-ai-error" role="alert">The latest action checks couldn’t load.${st.attention ? ' Showing the last available checks.' : ''} <button type="button" class="ws-link" data-ai="refresh-alerts">Try again</button></p>` : ''}
        ${partialAttention() ? `<p class="ws-small">${esc(coverageText())}</p><button type="button" class="ws-btn" data-ai="load-more-alerts" ${st.loadingMoreAlerts ? 'disabled' : ''}>${st.loadingMoreAlerts ? 'Loading…' : 'Load more from the complete queue'}</button>` : ''}
        ${filter !== 'open' || counts('snoozed') + counts('dismissed') > 0 ? `<div class="ws-ai-filters" role="group" aria-label="Filter alerts">${[['open', 'Open'], ['snoozed', 'Snoozed'], ['dismissed', 'Dismissed']].map(([key, label]) => `<button type="button" class="ws-btn ghost small" data-ai="alert-filter" data-k="${key}" aria-pressed="${filter === key}" ${pending() ? 'disabled' : ''}>${label} (${counts(key)})</button>`).join('')}</div>` : ''}
        ${list.length ? `<ul class="ws-ai-alerts">${list.map(([a, i]) => `<li class="lvl-${a.level === 'bad' ? 'bad' : 'warn'}" data-alert-id="${esc(a.id)}"><span class="ws-chip ${a.level === 'bad' ? 'bad' : 'warn'}">${a.source === 'ai' ? 'AI review' : a.level === 'bad' ? 'Act now' : 'To review'}</span>
          <b>${esc(a.title)}</b>${a.detail ? `<p>${esc(a.detail)}</p>` : ''}${a.next_step ? `<p class="ns"><span>Next step:</span> ${esc(a.next_step)}</p>` : ''}
          ${a.owner ? `<p class="ws-small">Responsible: ${esc(a.owner)}</p>` : ''}${sourcesHtml(a.sources, { closePanel: true })}
          ${a.reminder && filter === 'open' ? `<div class="ws-ai-row"><button type="button" class="ws-btn ghost small" data-ai="reminder-done" data-k="${esc(a.reminder.id)}" ${pending() ? 'disabled' : ''}>${st.pendingAttention === `${a.reminder.id}:done` ? 'Saving…' : 'Done'}</button>${a.reminder.repeat ? `<button type="button" class="ws-link" data-ai="reminder-stop" data-k="${esc(a.reminder.id)}" ${pending() ? 'disabled' : ''}>Stop repeating</button>` : ''}</div>` : ''}
          <div class="ws-ai-row">${safeHref(a.link) ? `<a class="ws-btn ghost small" href="${esc(safeHref(a.link))}" data-ai="go">Open records</a>` : ''}${a.managed && a.proposalAvailable && filter === 'open' ? `<button type="button" class="ws-btn primary small" data-ai="attention-prepare" data-k="${esc(a.id)}" ${pending() ? 'disabled' : ''}>${st.pendingAttention === `${a.id}:prepare` ? 'Preparing…' : 'Prepare next step'}</button>` : ''}<button type="button" class="ws-btn ghost small" data-ai="ask-about" data-i="${i}" ${pending() ? 'disabled' : ''}>Review with ${NAME}</button></div>
          ${a.managed ? `<div class="ws-ai-row">${filter === 'open' ? `<button type="button" class="ws-link" data-ai="attention-snooze" data-k="${esc(a.id)}" ${pending() ? 'disabled' : ''}>Snooze for a day</button><button type="button" class="ws-link" data-ai="attention-dismiss" data-k="${esc(a.id)}" ${pending() ? 'disabled' : ''}>Dismiss</button>` : `<button type="button" class="ws-link" data-ai="attention-reopen" data-k="${esc(a.id)}" ${pending() ? 'disabled' : ''}>Bring back</button>`}</div>` : ''}
          ${a.error ? `<p class="ws-small" role="alert">${esc(a.error)}</p>` : ''}</li>`).join('')}</ul>`
        : `<p class="ws-ai-empty">${st.loadingAlerts && !st.attention ? 'Checking your records…' : filter === 'snoozed' ? 'Nothing snoozed.' : filter === 'dismissed' ? 'Nothing dismissed.' : st.attentionError ? 'Your task and record pages remain available.' : 'Nothing needs you right now.'}</p>`}</div>
    </div>`;
  }

  // A fresh opening line on each visit, so the page never feels the same. No AI, no cost.
  const LINES = [
    'Keep your next steps clear.', 'Make room for what comes next.', 'Focus on what matters today.', 'A clearer way to move forward.',
    'Ready when you are.', 'One clear next step.', 'Give your priorities a clear direction.', 'Start with what matters.',
    'Keep work and payments in view.', 'Your plan, ready for action.', 'Make space for your next priority.', 'Your next step starts here.',
    'Keep today’s work moving.', 'Clear priorities. A clear way forward.', 'Bring your next step into focus.', 'Keep your projects in view.',
  ];
  let lineIx = null;
  const greet = () => { if (lineIx == null) { let last = -1; try { last = Number(sessionStorage.getItem('bl-rodo-line') ?? -1); } catch { /* fine */ } lineIx = Math.floor(Math.random() * LINES.length); if (lineIx === last) lineIx = (lineIx + 1) % LINES.length; try { sessionStorage.setItem('bl-rodo-line', String(lineIx)); } catch { /* fine */ } } return LINES[lineIx]; };
  // The second line says what Rodo noticed, so it is useful as well as friendly.
  function subLine() {
    const n = st.alerts.filter(a => !snoozed(a)).length;
    if (n) return `${n === 1 ? 'One item needs' : `${n} items need`} your attention. Review ${n === 1 ? 'it' : 'them'} here.`;
    const track = window.BLWorkspace?.insight?.('track')?.text;
    return track ? `Your latest plan summary. ${track.split('.')[0]}.` : 'Review your priorities or add a next step.';
  }
  const laterKey = a => `bl-later-${api?.pilotId || 'workspace'}-${a.id || a.title}`;
  const snoozed = a => { if (a.managed) return a.state && a.state !== 'open'; try { return Number(localStorage.getItem(laterKey(a))) > Date.now(); } catch { return false; } };
  // Dates in alert text read as "30 Nov", not "2026-11-30".
  const nice = t => String(t || '').replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, (m, y, mo, d) => new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short' }).format(new Date(+y, +mo - 1, +d)));
  // One figure everywhere (28 Dec 2026: "6% used" beside "98 of 100 left"): the ring's percentage (workspace.js usage).
  const creditLine = () => { const c = st.credits; if (!c?.granted) return ''; const p = c.ai?.out || c.left <= 0 ? 100 : Math.max(c.ai?.pct || 0, Math.round(100 - Math.min(100, c.left / c.granted * 100))); return p >= 100 ? 'AI used up' : `${p}% of your AI used`; };

  /* The attached file, inside the message box as a tile (as ChatGPT shows it, 22 Dec 2026). */
  const rowsOf = (text, rows, cols, width) => String(text || '').split(/\r?\n/).filter(l => l.trim()).slice(0, rows)
    .map(l => (l.match(/("(?:[^"]|"")*"|[^,]*)(?:,|$)/g) || []).slice(0, cols).map(x => x.replace(/,$/, '').replace(/^"|"$/g, '').replace(/""/g, '"').trim().slice(0, width)));
  const sheetHtml = rows => rows.length ? `<table>${rows.map((r, i) => `<tr>${r.map(x => i ? `<td>${esc(x)}</td>` : `<th>${esc(x)}</th>`).join('')}</tr>`).join('')}</table>` : '';
  const kindWord = n => /\.(csv|tsv|xlsx)$/i.test(n) ? 'Spreadsheet' : /\.(png|jpe?g|webp|gif|heic)$/i.test(n) ? 'Picture' : /\.pdf$/i.test(n) ? 'PDF' : 'Document';
  const sentFiles = new Map(); // name → the file as sent from this tab, so its card opens a preview (the server keeps only its name)
  function viewFile(name) {
    const f = sentFiles.get(name), box = api?.app;
    if (!f || !box) return;
    box.querySelector('dialog.ws-ai-preview')?.remove();
    const rows = f.text ? rowsOf(f.text, 41, 8, 40) : [], more = f.text ? String(f.text).split(/\r?\n/).filter(l => l.trim()).length - rows.length : 0;
    box.insertAdjacentHTML('beforeend', `<dialog class="ws-ai-preview" aria-label="${esc(f.name)}"><header><span class="ws-ai-att-ic k-${kindWord(f.name).toLowerCase()}">${ICON_FILE}</span><span class="ws-ai-att-t"><b>${esc(f.name)}</b><small>${esc(f.label || kindWord(f.name))}</small></span><form method="dialog"><button class="ws-btn ghost small">Close</button></form></header>
      <div class="ws-ai-preview-b">${f.url ? `<img src="${esc(f.url)}" alt="">` : `<div class="ws-table-wrap">${sheetHtml(rows).replace('<table>', '<table class="ws-table">')}</div>${more > 0 ? `<p class="ws-small">${more} more row${more === 1 ? '' : 's'} not shown.</p>` : ''}`}</div></dialog>`);
    const d = box.querySelector('dialog.ws-ai-preview');
    d.addEventListener('close', () => d.remove());
    d.addEventListener('click', e => { if (e.target === d) d.close(); });
    d.showModal();
  }
  /* The attached file in the message box, like its card in the chat (24 Dec 2026): an icon (or the picture), the
     name, its size and cost in full (B25), a light remove button, and how much of a long sheet Rodo reads (B13). */
  function fileTile(f, c) {
    const part = f.cut ? (Number.isInteger(f.rows) && Number.isInteger(f.kept) && f.kept < f.rows ? `${NAME} reads the first ${f.kept.toLocaleString('en-GB')} rows. Import brings in all ${f.rows.toLocaleString('en-GB')}.` : `${NAME} reads the first part. Import brings in every row.`) : '';
    return `<div class="rz-files"><div class="rz-file${f.url ? ' is-pic' : ''}" role="group" aria-label="Attached file: ${esc(f.name)}">
      <span class="ws-ai-att-ic k-${kindWord(f.name).toLowerCase()}" aria-hidden="true">${f.url ? `<img src="${esc(f.url)}" alt="">` : ICON_FILE}</span>
      <span class="ws-ai-att-t"><b>${esc(f.name)}</b><small>${esc(String(f.label || '').replace(/^Spreadsheet · /, ''))} · uses as much AI as ${c?.fileCost || 5} messages</small></span>
      <button type="button" class="rz-x" data-ai="unattach" aria-label="Remove the attached file">${ICON.close}</button></div>${part ? `<p class="rz-part">${esc(part)}</p>` : ''}</div>`;
  }
  function composer(big) {
    const c = st.credits, out = c && c.left <= 0, msgs = st.messages, off = pending() || msgs === null;
    // All the AI included for this client is used (28 Dec 2026): the chat closes and the way on is to contact us.
    if (c?.ai?.out) return `<div class="ws-ai-out ws-ai-done"><p><b>You’ve used all the AI in your workspace.</b> ${c.requestedAt ? 'We have your message and will email you. Your lists and records keep working.' : 'BaseLattice’s chat, files and new modules have stopped. Your lists, orders, stock, reports and team keep working. Ask for a top-up to keep using BaseLattice.'}</p>${c.requestedAt ? '' : '<button type="button" class="ws-btn primary" data-ai="more">Ask for a top-up</button>'}<p class="ws-small">Or write to <a href="mailto:hello@baselattice.com">hello@baselattice.com</a></p></div>`;
    if (out) return `<div class="ws-ai-out">${R ? R.portrait() : ''}<p><b>You’ve used this month’s AI.</b> ${c.requestedAt ? 'Request received. Your lists, orders, stock, reports and team keep working.' : 'Your lists, orders, stock, reports and team keep working. Ask for a top-up to go on with BaseLattice now.'}</p>${c.requestedAt ? '' : '<button type="button" class="ws-btn primary" data-ai="more">Ask for a top-up</button>'}</div>`;
    if (!st.enabled) return `<p class="ws-ai-note">${NAME} is paused just now. Your workspace still works as usual.</p>`;
    return `<form class="ws-ai-form${big ? ' rd-big' : ''}${st.draft.trim() || file ? ' has-text' : ''}" data-ai-form>
        <div class="rz${file ? ' has-file' : ''}">${file ? fileTile(file, c) : ''}<label for="ws-ai-text" class="vh">Message ${NAME}</label><textarea id="ws-ai-text" rows="1" maxlength="2000" placeholder="${file ? 'Tell BaseLattice what to look for, or send the file' : `Ask ${NAME} anything…`}" ${off ? 'disabled' : ''}></textarea>
        <div class="rz-row"><button type="button" class="rz-btn" data-ai="attach" aria-haspopup="menu" aria-expanded="false" aria-label="Add a file or photo for BaseLattice" ${off ? 'disabled' : ''}>${R ? R.ICONS.ATTACH : '+'}</button><input type="file" id="ws-ai-file" class="vh" accept=".pdf,.csv,.tsv,.txt,.xlsx,.xls,image/png,image/jpeg,image/webp,image/gif,image/heic" tabindex="-1"><input type="file" id="ws-ai-cam" class="vh" accept="image/*" capture="environment" tabindex="-1">${attachMenu('ws-ai-menu', 'ws-ai-file', 'ws-ai-cam')}<span class="sp"></span>
        ${dictating && R?.canListen && R.langChip ? R.langChip() : ''}${R?.canListen ? `<button type="button" class="rz-btn${dictating ? ' on' : ''}" data-ai="dictate" aria-pressed="${dictating}" aria-label="${dictating ? 'Stop dictation' : 'Dictate a message'}" ${off ? 'disabled' : ''}>${R.ICONS.MIC}</button>` : ''}
        ${R ? `<button type="button" class="rz-btn rz-talk" data-ai="talk" aria-label="Talk with ${NAME}" ${off ? 'disabled' : ''}>${R.ICONS.TALK}</button>` : ''}
        <button type="submit" class="rz-btn rz-go" aria-label="Send" ${off ? 'disabled' : ''}>${R ? R.ICONS.SEND : ICON.send}</button></div></div>
        ${dictating ? `<p class="rz-note" role="status">${R.PRIVACY}</p>` : ''}
      </form>`;
  }
  // How Rodo uses your data: in Settings › Rodo and your data (28 Dec 2026), so the start page stays empty.
  const NOTE = () => `<p class="ws-ai-note">Quick reviews use your records and no AI. A file uses as much AI as ${st.credits?.fileCost || 5} messages. Messages, selected files, recent chat and relevant saved notes, plan or workspace records go to our AI provider. Chat is saved. Records marked private from BaseLattice stay out of AI context; messages you type are sent as written. Review suggested record changes before choosing Add or Save change. <a href="/privacy">Privacy notice</a>.</p>`;

  function nudgeCard(a, i) {
    const time = new Intl.DateTimeFormat('en-GB', { hour: 'numeric', minute: '2-digit' }).format(new Date());
    return `<section class="rd-nudge" aria-label="${NAME} noticed something">${R ? R.avatar(72, 'idle') : ''}<div>
      <p class="rd-meta">${NAME} · ${time}</p><b>Needs your attention</b>
      <p>${esc(nice(a.title))}${a.detail ? `. ${esc(nice(a.detail))}` : ''}</p>
      ${a.next_step ? `<p class="rd-next"><b>Next step</b> ${esc(a.next_step)}</p>` : ''}
      <div class="rd-row">${a.managed && a.proposalAvailable ? `<button type="button" class="rc-pill on" data-ai="attention-prepare" data-k="${esc(a.id)}" ${pending() ? 'disabled' : ''}>${st.pendingAttention === `${a.id}:prepare` ? 'Preparing…' : 'Prepare next step'}</button>` : safeHref(a.link) ? `<a class="rc-pill on" href="${esc(safeHref(a.link))}" data-ai="nudge-show" data-i="${i}">Show me</a>` : `<button type="button" class="rc-pill on" data-ai="ask-about" data-i="${i}">Show me</button>`}<button type="button" class="rc-pill" data-ai="later" data-i="${i}" ${pending() ? 'disabled' : ''}>Later</button></div></div></section>`;
  }
  /* "Rodo ▾": new chat and earlier chats, as in ChatGPT (23 Dec 2026). */
  // B17: Rodo's welcome is a fresh start, so it says "New chat" and no chat in the list is marked; inside a chat, that chat.
  const freshChat = () => Boolean(st.nextChat) || !st.thread || !(st.messages || []).some(m => m.role === 'user');
  // The open chat's name over the conversation. S01 (25 Dec 2026): no "New chat ⌄" switcher; chats live under Recents.
  const chatTitle = () => (freshChat() ? 'New chat' : (st.chats || []).find(c => c.id === (st.chat ?? ''))?.title || NAME);
  /* The chats in the side menu, under Recents, as in ChatGPT (23 and 24 Dec 2026). S04 (UX review, 25 Dec
     2026): Recents is one row, "Recents · 46", closed until the owner opens it, and the browser remembers the choice.
     Open, it shows the last 5 and "All chats", which lists them all with a search. Two chats with one name each show
     their day (and the time, when the day is the same too). */
  const RECENTS = 'bl-ws-recents';
  const recentsOpen = () => { try { return localStorage.getItem(RECENTS) === 'open'; } catch { return false; } };
  const dayOnly = value => {
    const d = new Date(value); if (!value || !Number.isFinite(d.getTime())) return '';
    const day = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime(), now = new Date(), diff = Math.round((day(now) - day(d)) / 864e5);
    if (diff === 0) return 'Today';
    if (diff === 1) return 'Yesterday';
    return new Intl.DateTimeFormat('en-GB', d.getFullYear() === now.getFullYear() ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' }).format(d);
  };
  const timeOnly = value => { const d = new Date(value); return value && Number.isFinite(d.getTime()) ? new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit' }).format(d) : ''; };
  function sideChats() {
    const box = api?.app?.querySelector('#ws-side-chats');
    if (!box) return;
    if (st.chats == null && !st.loadingChat && st.messages == null) loadChat();
    const onRodo = (/^#rodo\b/.test(location.hash) || !location.hash) && !api?.searching?.();
    // The empty new chat is a page too: the menu marks New chat until the first message is sent (28 Dec 2026).
    const fresh = api.app.querySelector('.ws-nav-new'), isNew = onRodo && !st.thread;
    if (fresh) { fresh.classList.toggle('on', isNew); if (isNew) fresh.setAttribute('aria-current', 'page'); else fresh.removeAttribute('aria-current'); }
    const chats = st.chats || [], open = recentsOpen(), all = open && st.allChats;
    // Two chats with one name show their day, and the time too when that day is the same.
    const times = new Map(), days = new Map();
    for (const c of chats) times.set(c.title, (times.get(c.title) || 0) + 1);
    for (const c of chats) if (times.get(c.title) > 1) { const k = `${c.title}\n${dayOnly(c.at)}`; days.set(k, (days.get(k) || 0) + 1); }
    const when = c => { if (!(times.get(c.title) > 1)) return ''; const d = dayOnly(c.at); return d && days.get(`${c.title}\n${d}`) > 1 ? `${d} ${timeOnly(c.at)}`.trim() : d; };
    const q = all ? String(st.chatsQ || '').trim().toLowerCase() : '';
    const list = !open ? [] : all ? chats.filter(c => !q || String(c.title || '').toLowerCase().includes(q)) : chats.slice(0, 5);
    const on = c => onRodo && !freshChat() && c.id === (st.chat ?? '');
    const html = list.map(c => { const day = when(c); return `<button type="button" class="ws-sc-item${on(c) ? ' on' : ''}" data-ai="chat-open" data-id="${esc(c.id)}" title="${esc(day ? `${c.title} · ${day}` : c.title)}"${on(c) ? ' aria-current="page"' : ''}><span>${esc(c.title)}</span>${day ? `<small>${esc(day)}</small>` : ''}</button>`; }).join('')
      + (all && q && !list.length ? '<p class="ws-sc-none">No chat matches.</p>' : '');
    if (box.innerHTML !== html) box.innerHTML = html;
    const sec = box.closest('.ws-side-sec'), toggle = sec?.querySelector('.ws-recents-t'), n = sec?.querySelector('.ws-recents-n'), more = sec?.querySelector('#ws-side-more');
    if (sec) { sec.dataset.n = String(chats.length); sec.classList.toggle('open', open); sec.classList.toggle('all', !!all); }
    if (toggle) toggle.setAttribute('aria-expanded', String(open));
    if (n) { const t = chats.length ? `· ${chats.length}` : ''; if (n.textContent !== t) n.textContent = t; }
    // The search and "All chats" are drawn only when that state changes, so typing in the search keeps its place.
    if (more) {
      const want = !open || chats.length <= 5 ? '' : all ? 'all' : 'some';
      if (more.dataset.state !== want) {
        more.dataset.state = want;
        more.innerHTML = want === 'all' ? `<label class="ws-sc-q"><span class="vh">Search chats</span><input type="search" id="ws-chats-q" placeholder="Search chats" autocomplete="off" value="${esc(st.chatsQ || '')}"></label><button type="button" class="ws-sc-more" data-ai="recents-all" aria-expanded="true">Show fewer</button>`
          : want === 'some' ? `<button type="button" class="ws-sc-more" data-ai="recents-all" aria-expanded="false">All chats</button>` : '';
      }
    }
  }
  // What Rodo made for a new workspace, read once for the first welcome; names only, nothing worked out here.
  function firstWelcome() {
    if (st.firstMade === undefined) {
      st.firstMade = null;
      api.call('/api/ws/made').then(v => { st.firstMade = { names: (v.modules || []).filter(m => m.status === 'ACTIVE').map(m => m.name).filter(Boolean), making: v.job?.status === 'running' }; paint(); }).catch(() => { st.firstMade = { names: [], making: false }; });
    }
    // One short line (28 Dec 2026): the start page stays as empty as any new chat.
    const m = st.firstMade, n = m?.names || [], shown = n.slice(0, n.length > 3 ? 2 : 3), more = n.length - shown.length;
    const list = more ? `${shown.join(', ')} and ${more} more` : shown.length > 1 ? `${shown.slice(0, -1).join(', ')} and ${shown.at(-1)}` : shown[0];
    return !m ? [] : [n.length ? `I made ${list} for you.${m.making ? ' The rest are on their way.' : ' Open them from Modules.'}` : m.making ? 'I’m making your first modules now. It takes 1 to 3 minutes.' : 'Your Team and Tasks are ready in Modules.'];
  }
  function homeView() {
    const hasHistory = (st.messages || []).some(m => m.role === 'user');
    // While modules are being agreed or prepared, Rodo leads the setup conversation instead of daily priorities.
    const journey = window.BLWorkspace?.journey?.() || {}, setupStage = ['pilot', 'submitted', 'preparing', 'ready'].includes(journey.stage) ? journey.stage : '';
    const readyBy = journey.estimateReadyBy ? new Date(`${journey.estimateReadyBy}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long' }) : '';
    const setupLines = {
      pilot: ['Your workspace is ready. Let’s work out the tools and reports that fit your business.', 'Send me a sample invoice, stock list or a report you use today, and I’ll tell you what it shows. Or tell me how a normal day goes.', 'I’ll suggest modules, reports and daily questions. You add the ones that fit, then send them from Setup.'],
      submitted: ['Thanks for sending your setup. The team is reviewing it and will send you an estimated timeline.', 'In the meantime, keep talking with me about your day-to-day work, ideas and plans. Get it out of your head and make room to focus on growth.'],
      preparing: [`Your modules are being prepared${readyBy ? `, estimated ready by ${readyBy}` : ''}.`, 'Keep talking with me about your day-to-day work while you wait. Anything new you think of, I can note as a change request.'],
      ready: ['Your modules are ready. Open Setup and tap “Start using my modules” to begin your three free months.'],
    }[setupStage];
    const SETUP_CHIPS = [['ask', 'Help me work out what I need', 'M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z'], ['file', 'Send a sample file', 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5'], ['setup', 'See my setup', 'M9 11l3 3 8-8M20 12v7a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h11']];
    const chips = setupStage === 'pilot' ? SETUP_CHIPS : setupStage ? SETUP_CHIPS.filter(c => c[0] === 'setup') : null;
    // A new workspace, first visit: welcome by the business name with what Rodo set up (case 02, row 26).
    // Only before the first chat: a new chat later is just the greeting (24 Dec 2026).
    const welcome = st.messages !== null && !setupLines && !hasHistory && !(st.chats || []).length && coreOnly() ? firstWelcome() : null;
    // As in ChatGPT (24 Dec 2026): a greeting by first name, the message box under it, and a few things to start
    // with as rows. A first visit and an older workspace's setup say their lines under the greeting.
    const first = api?.person?.()?.first || '';
    const sub = welcome || setupLines || [];
    // Two quiet suggestions, as in ChatGPT (28 Dec 2026): a new owner starts with a file or a module, later it is the
    // day's priorities or a report. A file can always be added with + in the message box.
    const used = (st.chats || []).length > 0 || hasHistory || Number(st.attention?.counts?.rows) > 0;
    const rows = st.credits?.ai?.out ? [] : !setupStage && coreOnly() ? (used ? [['quick', CHIPS[0][0], CHIPS[0][1], CHIPS[0][2]], ['suggest', ...SUGGEST[1]]] : [['setup-quick', 'file', 'Send a file you use today', FILE_ICON], ['suggest', ...SUGGEST[0]]]) : [
      ...(chips ? chips.map(([k, l, d]) => ['setup-quick', k, l, d]) : []),
      ...(chips && setupStage === 'pilot' ? [] : chipsFor()).map(([k, l, d]) => ['quick', k, l, d]),
    ];
    // Always an empty new chat, as in ChatGPT (28 Dec 2026): what needs the owner is in Modules › Attention (workspace.js).
    return `<div class="rd-home rd-talk rd-start">
      <h2 class="vh" id="ws-ai-title" tabindex="-1">Chat with ${NAME}</h2>
      <div class="rd-hello"><p class="rd-greet">${esc(first ? `Good to see you, ${first}.` : 'Good to see you.')}</p>${sub.length ? `<div class="rd-greet-sub">${sub.map(l => `<p>${esc(l)}</p>`).join('')}</div>` : ''}</div>
      <div class="ws-ai-foot">${composer(true)}</div>
      ${rows.length ? `<ul class="rd-suggest" aria-label="Things to start with">${rows.map(([a, k, l, d]) => `<li><button type="button" class="rd-sg" data-ai="${a}" ${a === 'suggest' ? `data-text="${esc(k)}"` : `data-k="${esc(k)}"`} ${st.messages === null ? 'disabled' : ''}>${svg(d)}<span>${esc(l)}</span></button></li>`).join('')}</ul>` : ''}
      ${st.jobError ? `<div class="ws-ai-recovery" role="alert"><p>${esc(st.jobError)}</p><button type="button" class="ws-btn" data-ai="check-conversation">Check saved conversation</button></div>` : ''}
    </div>`;
  }
  // Rows on Rodo's home that start a message for the owner to finish: nothing is sent until they send it.
  const FILE_ICON = 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5';
  const SUGGEST = [
    ['Make me a module for ', 'Make a module for what you track', 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM17 14v6M14 17h6'],
    ['Make me a report: ', 'Make a report from your records', 'M7 3h7l5 5v13H7zM14 3v5h5M10 17v-3M13 17v-5M16 17v-2'],
  ];
  const FIELD_NAMES = { title: 'Title', name: 'Name', customer: 'Customer', supplier: 'Supplier', amount: 'Amount', value: 'Agreed value', cost: 'Unit cost', price: 'Unit price', status: 'Status', due: 'Due date', issued: 'Issued date', date: 'Date', at: 'Reminder time', assignee: 'Responsible person', assigneeId: 'Responsible person', project: 'Project', notes: 'Notes', note: 'Note', priority: 'Priority', owner: 'Responsible person', start: 'Start date', end: 'End date' };
  function proposalValue(value, key, action) {
    if (value === null || value === undefined || value === '') return 'Not set';
    if (action.type === 'made') return String(value); // already in the owner's words (labels and values) from the server
    if (['project', 'assigneeId'].includes(key)) {
      const record = api?.records?.().find(r => r.id === value);
      if (record) return record.name || record.title || String(value);
    }
    if (['amount', 'value', 'cost', 'price'].includes(key)) return `${action.currency || api?.profile?.().currency || 'AED'} ${value}`;
    return ({ todo: 'To do', doing: 'In progress', stuck: 'Blocked', done: 'Done', sent: 'Waiting for payment', unpaid: 'Unpaid', paid: 'Paid' }[value] || String(value).replace(/_/g, ' '));
  }
  /* The saved record by its own number, else by what it is ("the saved order"). */
  const savedName = a => { const no = Object.values(a.result?.values || {}).find(v => typeof v === 'string' && /^[A-Z]{2,6}[-\/ ]?[\w-]*\d+$/.test(v)); return no || `the saved ${String(a.label || 'record').replace(/^New /, '')}`; };
  /* Two people it could be (28 Dec 2026): one tap says who, or that it is someone new. */
  function whichHtml(a, m, i) {
    const b = (id, text, small = '') => `<button type="button" class="ws-btn small" data-ai="who" data-k="${esc(m.key)}" data-i="${i}" data-field="${esc(a.which.field)}" data-pick="${esc(id)}" ${pending() ? 'disabled' : ''}>${esc(text)}${small ? ` <span class="ws-small">${esc(small)}</span>` : ''}</button>`;
    return `<div class="ws-ai-which" role="group" aria-label="Which ${esc(a.which.said)}?">${a.which.options.map(o => b(o.id, o.name, o.detail)).join('')}${b('new', `New: ${a.which.said}`)}<button type="button" class="ws-link" data-ai="dismiss" data-k="${esc(m.key)}" data-i="${i}" ${pending() ? 'disabled' : ''}>Skip</button></div>${a.error ? `<p class="ws-small" role="alert">${esc(a.error)}</p>` : ''}`;
  }
  function proposalReview(action) {
    if (action.state !== 'new') return '';
    // A module request (22 Dec 2026, "it's hard to read"): what it keeps, in Rodo's words, not kind, status and title rows.
    if (action.type === 'requirement' || action.type === 'change_request') return action.fields?.details ? `<p class="ws-ai-req-d">${esc(action.fields.details)}</p>` : '';
    // A request for the team (case 02, row 111) reads the same way: a sentence, not details, kind, module and Status rows.
    // A report card (SPEC 7a) shows what the report will add up, in words from the server, never its definition.
    if (action.type === 'report') {
      const rows = Array.isArray(action.review) ? action.review.filter(r => Array.isArray(r) && r[1]) : [];
      return rows.length ? `<details class="ws-ai-review" open><summary>What the report shows</summary><dl>${rows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl></details>` : '';
    }
    // Values a person can't read (a list or a group of settings) are not shown as rows.
    const fields = Object.entries(action.fields || {}).filter(([, v]) => v === null || typeof v !== 'object' || (Array.isArray(v) && v.every(x => x === null || typeof x !== 'object')));
    const wl = action.wholesale?.lines || [];
    const linesHtml = wl.length ? `<div class="ws-ai-lines"><p class="ws-small"><b>Wholesale invoice · ${wl.length} line${wl.length === 1 ? '' : 's'} · stock goes down when you tap Add</b></p><table class="ws-table"><thead><tr><th>Item</th><th class="num">Qty</th><th class="num">Price</th><th class="num">Total</th></tr></thead><tbody>${wl.map(l => `<tr><td>${esc(l.name)}${l.sku ? `<br><span class="ws-small">${esc(l.sku)}</span>` : ''}</td><td class="num">${esc(l.qty)}</td><td class="num">${esc(l.price)}</td><td class="num">${esc(Math.round(l.qty * l.price * 100) / 100)}</td></tr>`).join('')}</tbody></table></div>` : '';
    return `<details class="ws-ai-review" open><summary>Review ${fields.length} field${fields.length === 1 ? '' : 's'} before saving</summary>${linesHtml}<dl>${fields.map(([key, value]) => `<div><dt>${esc(FIELD_NAMES[key] || key.replace(/_/g, ' '))}</dt><dd>${action.op === 'update' && action.before && key in action.before ? `<del>${esc(proposalValue(action.before[key], key, action))}</del> → ` : ''}${esc(proposalValue(value, key, action))}</dd></div>`).join('')}</dl><p class="ws-small">${action.op === 'update' ? `Current stored revision ${Number(action.revision) || 0}. ` : ''}This proposal has not changed a business record.${action.expiresAt ? ` Review by ${esc(timeLabel(action.expiresAt))}.` : ''}</p></details>`;
  }
  /* Chart card under a sales answer. Figures come from the sales lookup on the server, never from
     the model's own sums. Bars are plain HTML so they read well on a phone and to a screen reader. */
  const CARD_BY = { product: 'Top products', customer: 'Top customers', category: 'By category', brand: 'By brand', month: 'By month' };
  /* P&L card under a profit answer, from get_profit_and_loss on the server. */
  function pnlHtml(c) {
    const cur = c.currency || 'QAR', p = c.previous || {}, ch = c.change_pct || {};
    const fmt = v => { try { return new Intl.NumberFormat('en-GB', { style: 'currency', currency: cur, currencyDisplay: 'code', maximumFractionDigits: 0 }).format(Number(v) || 0).replace(/\u00a0/g, ' '); } catch { return `${cur} ${Math.round(Number(v) || 0)}`; } };
    const delta = (x, prev) => x === null || x === undefined ? '<em>no figure for the period before</em>' : `<em class="${x >= 0 ? 'up' : 'down'}">${x >= 0 ? '↑' : '↓'} ${Math.abs(x)}% vs ${esc(fmt(prev))}</em>`;
    const before = Boolean(p.net_sales || p.expenses || p.other_income);
    const row = (label, a, b, cls = '') => `<tr class="${cls}"><td>${label}</td><td class="num${a < 0 ? ' bad' : ''}">${esc(fmt(a))}</td>${before ? `<td class="num${b < 0 ? ' bad' : ''}">${esc(fmt(b))}</td>` : ''}</tr>`;
    const cats = (c.expenses_by_category || []).map(x => `<tr class="sub"><td>${esc(x.name)}</td><td class="num">${esc(fmt(-x.amount))}</td>${before ? '<td></td>' : ''}</tr>`).join('');
    const months = c.by_month || [], max = Math.max(...months.map(m => Math.abs(Number(m.net_profit) || 0)), 1);
    const bars = months.map(m => `<li><span class="n">${esc(new Intl.DateTimeFormat('en-GB', { month: 'short', year: '2-digit' }).format(new Date(`${m.month}-15T12:00:00`)))}</span><span class="bar${m.net_profit < 0 ? ' neg' : ''}" aria-hidden="true"><i style="width:${Math.max(2, Math.round(Math.abs(m.net_profit) / max * 100))}%"></i></span><span class="v">${esc(fmt(m.net_profit))}</span></li>`).join('');
    return `<section class="rd-card" aria-label="Profit and loss ${esc(c.label)}">
      <div class="rd-card-head"><span>Profit &amp; loss · ${esc(c.label)}</span><a href="#reports">Open report</a></div>
      <div class="rd-kpis"><div><small>Net sales</small><b>${esc(fmt(c.net_sales))}</b>${delta(ch.net_sales, p.net_sales)}</div><div><small>Gross profit</small><b>${esc(fmt(c.gross_profit))}</b><em>${c.gross_margin_pct === null ? '–' : `${c.gross_margin_pct}% margin`}</em></div><div><small>Net profit</small><b class="${c.net_profit < 0 ? 'bad' : ''}">${esc(fmt(c.net_profit))}</b>${delta(ch.net_profit, p.net_profit)}</div></div>
      <div class="ws-table-wrap"><table class="ws-table rd-pnl"><thead><tr><th></th><th class="num">This period</th>${before ? '<th class="num">Period before</th>' : ''}</tr></thead><tbody>
        ${c.returns ? row('Returns &amp; credits', -c.returns, -(p.returns || 0)) : ''}
        ${row('Net sales', c.net_sales, p.net_sales, 'b')}
        ${row('Cost of goods sold', -c.cost_of_goods, -(p.cost_of_goods || 0))}
        ${row('Gross profit', c.gross_profit, p.gross_profit, 'b')}
        ${c.other_income || p.other_income ? row('Other income', c.other_income, p.other_income || 0) : ''}
        ${cats}
        ${row('Total expenses', -c.expenses, -(p.expenses || 0))}
        ${row('Net profit', c.net_profit, p.net_profit, 'b rd-total')}
      </tbody></table></div>
      ${bars ? `<p class="rd-cap">Net profit by month</p><ol class="rd-bars">${bars}</ol>` : ''}
      ${(c.warnings || []).map(w => `<p class="rd-note"><b>Check</b> ${esc(w)}</p>`).join('')}
    </section>`;
  }
  function insightHtml(c) {
    if (c?.kind === 'pnl') return pnlHtml(c);
    if (!c || c.kind !== 'sales') return '';
    const cur = c.currency || 'QAR';
    const fmt = v => { try { return new Intl.NumberFormat('en-GB', { style: 'currency', currency: cur, currencyDisplay: 'code', maximumFractionDigits: 0 }).format(Number(v) || 0).replace(/\u00a0/g, ' '); } catch { return `${cur} ${Math.round(Number(v) || 0)}`; } };
    const ch = c.change_pct;
    const change = ch === null || ch === undefined ? '<em>no sales in the period before</em>' : `<em class="${ch >= 0 ? 'up' : 'down'}">${ch >= 0 ? '↑' : '↓'} ${Math.abs(ch)}% vs ${esc(fmt(c.previous))}</em>`;
    const key = c.sort === 'units' ? 'units' : 'sales';
    const max = Math.max(...(c.groups || []).map(g => Math.abs(Number(g[key]) || 0)), 1);
    const bars = (c.groups || []).map(g => `<li><span class="n">${esc(c.group_by === 'month' ? new Intl.DateTimeFormat('en-GB', { month: 'short', year: '2-digit' }).format(new Date(`${g.name}-15T12:00:00`)) : g.name)}</span><span class="bar" aria-hidden="true"><i style="width:${Math.max(2, Math.round(Math.abs(Number(g[key]) || 0) / max * 100))}%"></i></span><span class="v">${key === 'units' ? `${g.units} units` : esc(fmt(g.sales))}${g.share_pct !== null && c.group_by !== 'month' ? `<small>${g.share_pct}%</small>` : ''}</span></li>`).join('');
    const filter = [c.filters?.customer, c.filters?.product].filter(Boolean).map(esc).join(' · ');
    return `<section class="rd-card" aria-label="Sales ${esc(c.label)}">
      <div class="rd-card-head"><span>Sales · ${esc(c.label)}${filter ? ` · ${filter}` : ''}</span><a href="#reports">Open report</a></div>
      <div class="rd-kpis"><div><small>Sales</small><b>${esc(fmt(c.sales))}</b>${change}</div><div><small>Units</small><b>${esc(String(c.units))}</b><em>${esc(String(c.invoices))} invoice${c.invoices === 1 ? '' : 's'}</em></div><div><small>Gross margin</small><b>${c.margin_pct === null ? '–' : `${c.margin_pct}%`}</b><em>${c.margin_pct === null ? 'add product costs' : 'on items with a cost'}</em></div></div>
      ${bars ? `<p class="rd-cap">${CARD_BY[c.group_by] || 'Top'}${c.sort === 'margin' ? ' by margin' : c.sort === 'units' ? ' by units' : ''}</p><ol class="rd-bars">${bars}</ol>` : '<p class="ws-small">No sales in this period yet.</p>'}
      ${(c.slow_movers || []).length ? `<p class="rd-note"><b>Not selling</b> (no sales in 60 days): ${c.slow_movers.map(p => `${esc(p.name)} (${p.stock} in stock)`).join(', ')}</p>` : ''}
      ${(c.consignment || []).length ? `<p class="rd-note"><b>Consignment sell-through</b>: ${c.consignment.map(x => `${esc(x.shop)} ${x.sell_through_pct}%${x.at_shop ? ` (${x.at_shop} still at shop)` : ''}`).join(' · ')}</p>` : ''}
    </section>`;
  }
  /* A message Rodo wrote for the owner to send. Send on WhatsApp opens WhatsApp with the text ready;
     nothing is sent until the owner presses send there. The number is the one saved on the record. */
  const WA_ICON = '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1-.7.8-.8 1-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.3-.4.7-1.4.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.8 11.8 0 0 0 4.5 4c1.7.7 2.3.8 3.2.6a2.7 2.7 0 0 0 1.8-1.2 2.2 2.2 0 0 0 .1-1.3c0-.1-.2-.2-.5-.3z"/></svg>';
  const MAIL_ICON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>';
  /* An example number in the workspace's own country, guessed from its currency. */
  const PHONE_EXAMPLE = { AED: '+971 50 123 4567', QAR: '+974 5555 1234', SAR: '+966 50 123 4567', KWD: '+965 5000 1234', BHD: '+973 3600 1234', OMR: '+968 9123 4567', INR: '+91 98765 43210', GBP: '+44 7700 900123', USD: '+1 202 555 0123', EUR: '+49 151 2345 6789' };
  const waDigits = v => { const d = String(v || '').replace(/[^\d]/g, '').replace(/^00/, ''); return d.length >= 8 && d.length <= 15 ? d : null; };
  function draftHtml(d, mi, di) {
    const key = `${mi}:${di}`, ed = st.waEdits[key] || {};
    const phone = d.phone || waDigits(ed.phone);
    const kind = { customer: 'Customer', supplier: 'Supplier', member: 'Team' }[d.type] || '';
    return `<section class="rd-wa" aria-label="WhatsApp message to ${esc(d.to)}">
      <div class="rd-wa-head"><span class="rd-wa-ic">${WA_ICON}</span><div><b>${esc(d.to)}</b><small>${kind ? `${kind} · ` : ''}${d.phone ? `+${esc(d.phone)}` : 'No phone number saved'}</small></div></div>
      <label class="vh" for="wa-text-${mi}-${di}">Message to ${esc(d.to)}</label>
      <textarea id="wa-text-${mi}-${di}" class="rd-wa-text" data-wa="text" data-k="${key}" rows="5" maxlength="1000">${esc(ed.text ?? d.text)}</textarea>
      ${d.phone ? '' : `<label class="rd-wa-phone"><span>WhatsApp number with country code</span><input id="wa-phone-${mi}-${di}" type="tel" inputmode="tel" data-wa="phone" data-k="${key}" placeholder="${esc(PHONE_EXAMPLE[api?.profile?.().currency] || '+971 50 123 4567')}" value="${esc(ed.phone || '')}"></label>`}
      <div class="rd-wa-row">
        <button type="button" class="ws-btn primary small rd-wa-go" data-ai="wa-send" data-k="${key}" ${phone ? '' : 'disabled'}>${WA_ICON}<span>Send on WhatsApp</span></button>
        <button type="button" class="ws-btn ghost small" disabled title="Email is coming soon">${MAIL_ICON}<span>Email · coming soon</span></button>
      </div>
      <p class="ws-small">Opens WhatsApp with this message. Nothing is sent until you press send there.${d.phone || !d.id ? '' : ' Save the number on the record to skip this next time.'}</p>
    </section>`;
  }
  function waSend(key) {
    const [mi, di] = key.split(':').map(Number), d = st.messages?.[mi]?.drafts?.[di];
    if (!d) return;
    const ed = st.waEdits[key] || {}, phone = d.phone || waDigits(ed.phone), text = String(ed.text ?? d.text).trim();
    if (!phone || !text) return;
    window.open(`https://wa.me/${phone}?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
    window.blLog?.('rodo_whatsapp_open');
  }
  /* Setup requirements are checked one at a time, like the plan check: one card, a progress bar,
     and a short line from Rodo as the owner goes. The lines are fixed text, so they use no credits. */
  const REQ_KIND = { module: 'Module', workflow: 'Workflow', report: 'Report', question: `Question you will ask ${NAME}`, file: 'File or data needed', access: 'Team and access', open_question: 'Still to clarify' };
  const isDeck = m => (m.actions || []).filter(a => a.type === 'requirement').length > 1;
  function cheer(done, total) {
    if (done === 0) return `Let’s check these together, one at a time. ${total} to go, it only takes a minute.`;
    if (total - done === 1) return 'Last one. Nearly there.';
    if (done === Math.ceil(total / 2)) return 'Halfway there. Thank you for your patience. This is what makes the setup fit your business.';
    if (done === 1) return 'Good start. We’ll get this right together.';
    if (total >= 10 && done % 5 === 0) return `${done} checked. You’re doing great, keep going.`;
    return '';
  }
  function deckHtml(m) {
    const reqs = m.actions.map((a, i) => [a, i]).filter(([a]) => a.type === 'requirement');
    const total = reqs.length, done = reqs.filter(([a]) => a.state !== 'new').length, added = reqs.filter(([a]) => a.state === 'done').length;
    const cur = reqs.find(([a]) => a.state === 'new');
    // While checking, only the last 3 decisions stay in view, so a long setup never becomes a long list.
    const decided = reqs.filter(([a]) => a.state !== 'new'), shown = cur ? decided.slice(-3) : decided, earlier = decided.length - shown.length;
    const past = (earlier ? `<li class="more">+${earlier} earlier</li>` : '') + shown.map(([a]) => `<li class="${a.state === 'done' ? 'rq-ok' : 'rq-skip'}"><span aria-hidden="true">${a.state === 'done' ? '✓' : '–'}</span><b>${esc(a.fields?.title || a.summary)}</b><em>${a.state === 'done' ? 'Added' : 'Skipped'}</em></li>`).join('');
    const bar = `<div class="rq-prog" role="progressbar" aria-label="Setup items checked" aria-valuemin="0" aria-valuemax="${total}" aria-valuenow="${done}"><i style="width:${Math.round(done / total * 100)}%"></i></div>`;
    if (!cur) return `<section class="rq-deck done">${bar}<ul class="rq-past">${past}</ul>
      <p class="rq-cheer">All ${total} checked: ${added} added${total - added ? `, ${total - added} skipped` : ''}. Thank you for your patience. We worked this out together, and that’s what makes the setup right for you.</p>
      <div class="ws-row"><a class="ws-btn primary small" href="#setup">Review and send from Setup</a></div></section>`;
    const [a, i] = cur, f = a.fields || {}, line = cheer(done, total), saving = st.pendingAction === `${m.key}:${i}`;
    return `<section class="rq-deck" aria-label="Check your setup, ${done + 1} of ${total}">${bar}${past ? `<ul class="rq-past">${past}</ul>` : ''}
      ${line ? `<p class="rq-cheer">${esc(line)}</p>` : ''}
      <div class="rq-card" data-action-key="${esc(m.key)}" data-action-index="${i}">
        <p class="rq-k"><span>${esc(REQ_KIND[f.kind] || 'Add to your setup')}</span><span>${done + 1} of ${total}</span></p>
        <h4>${esc(f.title || a.summary)}</h4>${f.details ? `<p class="rq-d">${esc(f.details)}</p>` : ''}
        <p class="rq-q">Does this fit your business?</p>
        <div class="rq-btns"><button type="button" class="ws-btn ghost" data-ai="dismiss" data-k="${esc(m.key)}" data-i="${i}" ${pending() ? 'disabled' : ''}>Skip</button><button type="button" class="ws-btn primary" data-ai="apply" data-k="${esc(m.key)}" data-i="${i}" ${pending() ? 'disabled' : ''}>${saving ? 'Saving…' : 'Yes, add it'}</button></div>
        <button type="button" class="ws-link rq-change" data-ai="rq-change" data-t="${esc(f.title || a.summary)}" ${pending() ? 'disabled' : ''}>Change it</button>
        ${a.error ? `<p class="ws-small" role="alert">${esc(a.error)}</p>` : ''}</div></section>`;
  }
  /* Many records at once (a pasted list of costs, rows from a sheet): one table and one "Add all" button,
     not a card and an Add button for each (23 Dec 2026, "nobody has time to click add, add, add"). */
  const batchRows = m => (m.actions || []).map((a, i) => [a, i]).filter(([a]) => a.type !== 'requirement' && !a.auto);
  function isBatch(m) {
    const rows = batchRows(m);
    return rows.length >= 3 && !rows.some(([a]) => a.wholesale?.lines?.length || a.which || a.op === 'update') && new Set(rows.map(([a]) => `${a.type}:${a.label || ''}`)).size === 1;
  }
  function batchHtml(m) {
    const rows = batchRows(m), first = rows[0][0], left = rows.filter(([a]) => a.state === 'new'), added = rows.filter(([a]) => a.state === 'done').length;
    const word = first.type === 'made' ? String(first.label || 'New record').replace(/^new\s+/i, '') : (TYPE_LABEL[first.type] || 'record');
    const many = n => `${n} ${word.toLowerCase()}${n === 1 || /s$/i.test(word) ? '' : 's'}`;
    const cols = [...new Set(rows.flatMap(([a]) => Object.keys(a.fields || {})))];
    const busy = st.bulk?.key === m.key;
    const cell = (a, c) => a.fields && c in a.fields ? esc(proposalValue(a.fields[c], c, a)) : '';
    return `<section class="ws-ai-batch" aria-label="${esc(many(rows.length))} to add">
      <p class="bt-h"><b>${esc(many(rows.length))}</b><span class="ws-small">${left.length ? `Nothing is saved until you tap Add all.` : `${added} added${rows.length - added ? `, ${rows.length - added} skipped` : ''}.`}</span></p>
      <div class="ws-table-wrap"><table class="ws-table"><thead><tr>${cols.map(c => `<th>${esc(FIELD_NAMES[c] || c.replace(/_/g, ' '))}</th>`).join('')}<th><span class="vh">Status</span></th></tr></thead><tbody>
      ${rows.map(([a, i]) => `<tr class="${a.state}" data-action-key="${esc(m.key)}" data-action-index="${i}">${cols.map(c => `<td>${cell(a, c)}</td>`).join('')}<td class="bt-s">${a.state === 'new' ? (st.pendingAction === `${m.key}:${i}` ? 'Saving…' : `<button type="button" class="ws-link" data-ai="dismiss" data-k="${esc(m.key)}" data-i="${i}" aria-label="Skip ${esc(a.summary || 'this row')}" ${pending() ? 'disabled' : ''}>Skip</button>`) : `<span class="s" role="status">${a.state === 'done' ? '✓ Added' : 'Skipped'}</span>`}${a.error ? `<p class="ws-small" role="alert">${esc(a.error)}</p>` : ''}</td></tr>`).join('')}
      </tbody></table></div>
      ${left.length ? `<div class="ws-row"><button type="button" class="ws-btn primary" data-ai="apply-all" data-k="${esc(m.key)}" ${pending() ? 'disabled' : ''}>${busy ? `Adding ${st.bulk.done + 1} of ${st.bulk.total}…` : `Add all ${left.length}`}</button></div>` : ''}</section>`;
  }
  // B155 (QC 25 Dec): Rodo's lines that start with "- " or "• " show as a short list (a change Rodo made, each
  // change a line); other lines as before. Everything is escaped.
  function rdBody(t) {
    const lines = String(t || '').split('\n');
    if (!lines.some(l => /^\s*[-•]\s+\S/.test(l))) return `<p class="rd-b">${esc(t).replace(/\n/g, '<br>')}</p>`;
    let html = '', list = [], text = [];
    const flushText = () => { if (text.length) { html += `<p>${text.map(esc).join('<br>')}</p>`; text = []; } };
    const flushList = () => { if (list.length) { html += `<ul>${list.map(l => `<li>${esc(l)}</li>`).join('')}</ul>`; list = []; } };
    for (const l of lines) { const b = l.match(/^\s*[-•]\s+(.*)$/); if (b) { flushText(); list.push(b[1]); } else if (l.trim()) { flushList(); text.push(l); } else { flushText(); flushList(); } }
    flushText(); flushList();
    return `<div class="rd-b rd-rich">${html}</div>`;
  }
  function msgHtml(m, mi) {
    if (m.role === 'user' && /^Attached: /.test(m.content)) {
      const name = m.content.split('\n')[0].slice(10), text = m.content.split('\n').slice(1).join('\n').trim(), pic = m.pic || seen.get(m.key), can = sentFiles.has(name);
      const inner = pic ? `<img class="ws-ai-pic" src="${esc(pic)}" alt="${esc(name)}">` : `<span class="ws-ai-att-ic k-${kindWord(name).toLowerCase()}">${ICON_FILE}</span><span class="ws-ai-att-t"><b>${esc(name)}</b><small>${kindWord(name)}</small></span>`;
      const card = can ? `<button type="button" class="ws-ai-att${pic ? ' is-pic' : ''}" data-ai="file-view" data-name="${esc(name)}" aria-label="Open ${esc(name)}">${inner}</button>` : `<div class="ws-ai-att${pic ? ' is-pic' : ''}">${inner}</div>`;
      return `<div class="ws-ai-me-file"><span class="vh">You attached:</span>${card}</div>${text ? `<div class="ws-ai-say me"><span class="vh">You:</span>${esc(text).replace(/\n/g, '<br>')}</div>` : ''}`;
    }
    const deck = m.role !== 'user' && isDeck(m), batch = m.role !== 'user' && !deck && isBatch(m), rest = deck ? (m.actions || []).filter(a => a.type !== 'requirement') : batch ? (m.actions || []).filter(a => a.type === 'requirement') : (m.actions || []).filter(a => !a.auto);
    const who = m.role === 'user' ? '' : `<div class="rd-who"><b>${NAME}</b></div>`;
    return `<div class="ws-ai-say ${m.role === 'user' ? 'me' : 'ai'}">${who}<span class="vh">${m.role === 'user' ? 'You' : NAME}:</span>${m.role === 'user' && /^Attached: /.test(m.content) ? `${m.pic || seen.get(m.key) ? `<img class="ws-ai-pic" src="${esc(m.pic || seen.get(m.key))}" alt="${esc(m.content.split('\n')[0].slice(10))}">` : `<span class="ws-ai-file">${esc(m.content.split('\n')[0].slice(10))}</span>`}${esc(m.content.split('\n').slice(1).join('\n')).replace(/\n/g, '<br>')}` : m.role === 'user' ? esc(m.content).replace(/\n/g, '<br>') : rdBody(m.content)}
      ${m.role !== 'user' && R?.canSpeak ? (speakingIndex === mi ? `<button type="button" class="ws-ai-listen on" data-ai="speak-stop" data-i="${mi}">Stop speaking</button>` : `<button type="button" class="ws-ai-listen" data-ai="speak" data-i="${mi}" aria-label="Read this aloud">${SPEAKER}</button>`) : ''}
      ${m.role !== 'user' && m.insight ? insightHtml(m.insight) : ''}
      ${m.role !== 'user' && m.importTo ? (window.BLMade?.chatImportKey?.() === m.key ? '<div class="ws-ai-imp" data-mf-imp-slot></div>' : `<div class="ws-ai-import"><button type="button" class="ws-magic" data-ai="import" data-k="${esc(m.key)}" data-app="${esc(m.importTo.app)}" data-entity="${esc(m.importTo.entity)}"><span class="mg-ico" aria-hidden="true"></span>Import into ${esc(m.importTo.name || m.importTo.plural || 'the module')}</button></div>`) : ''}
      ${m.role !== 'user' ? (m.drafts || []).map((d, di) => draftHtml(d, mi, di)).join('') : ''}
      ${m.role !== 'user' ? sourcesHtml(m.sources) : ''}
      ${m.role !== 'user' && (m.choices || []).length && mi === (st.messages || []).length - 1 ? `<div class="ws-ai-choices" role="group" aria-label="Quick answers">${m.choices.map(c => `<button type="button" class="ws-ai-choice" data-ai="choice" data-text="${esc(c)}" ${pending() ? 'disabled' : ''}>${esc(c)}</button>`).join('')}</div>` : ''}
      ${deck ? deckHtml(m) : ''}
      ${switchHtml(m, mi)}
      ${m.role !== 'user' && m.added ? `<div class="ws-ai-added">${Object.entries(m.added).map(([l, n]) => `<span>✓ ${/[\u0600-\u06ff\u0d00-\u0d7f]/.test(m.content) ? `${n} · ${esc(l)}` : `${n} added to ${esc(l)}`}</span>`).join('')}</div>` : ''}
      ${batch ? batchHtml(m) : ''}
      ${!deck && !batch && (m.actions || []).filter(a => a.state === 'new').length > 1 ? `<button type="button" class="ws-btn small ws-ai-all" data-ai="apply-all" data-k="${esc(m.key)}" ${pending() ? 'disabled' : ''}>Save these ${(m.actions || []).filter(a => a.state === 'new').length} suggestions</button>` : ''}
      ${rest.length ? `<div class="ws-ai-acts">${(m.actions || []).map((a, i) => a.auto || (deck && a.type === 'requirement') || (batch && a.type !== 'requirement') ? '' : `<div class="ws-ai-act ${a.state}" data-action-key="${esc(m.key)}" data-action-index="${i}"><span class="k">${esc(a.type === 'requirement' ? (/^change\b/i.test(a.fields?.title || a.summary || '') ? 'Change to a module' : (a.fields?.kind || 'module') === 'module' ? 'New module' : (REQ_KIND[a.fields?.kind] || TYPE_LABEL.requirement)) : a.type === 'made' ? (a.label || 'New record') : (TYPE_LABEL[a.type] || a.type))}${a.op === 'update' ? ' · change' : ''}</span><span class="t">${esc(a.summary)}</span>${proposalReview(a)}
        ${a.state === 'new' && a.which ? whichHtml(a, m, i) : a.state === 'new' ? `<span class="b"><button type="button" class="ws-btn primary small" data-ai="apply" data-k="${esc(m.key)}" data-i="${i}" ${pending() ? 'disabled' : ''}>${st.pendingAction === `${m.key}:${i}` ? 'Saving…' : a.op === 'update' ? 'Save change' : a.type === 'change_request' ? 'Set it up' : 'Add'}</button><button type="button" class="ws-link" data-ai="dismiss" data-k="${esc(m.key)}" data-i="${i}" ${pending() ? 'disabled' : ''}>Skip</button></span>${a.error ? `<p class="ws-small" role="alert">${esc(a.error)}</p>` : ''}` : `<span class="s" role="status" tabindex="-1">${a.state === 'done' ? (a.type === 'requirement' ? `${NAME} is making it` : a.type === 'change_request' ? (coreOnly() ? 'Setting up. It’s in Modules, under Being set up. BaseLattice tells you in the chat when it’s ready.' : 'Setting up. It’s in Setup & requests. BaseLattice tells you in the chat when it’s ready.') : a.type === 'report' ? 'Saved. It’s on your Reports page.' : 'Saved after your approval') : 'Skipped; no record change'}</span>${a.state === 'done' && a.type === 'report' && a.result?.id ? `<a class="ws-ai-receipt" href="#reports?r=${encodeURIComponent(a.result.id)}">See it in Reports</a>` : ''}${a.state === 'done' && a.type === 'made' && a.result?.id && a.list ? `<a class="ws-ai-receipt" href="#made?m=${encodeURIComponent(a.list.split('.')[0])}&e=${encodeURIComponent(a.list.split('.')[1])}&r=${encodeURIComponent(a.result.id)}">Open ${esc(savedName(a))}</a>` : ''}${a.state === 'done' && a.type === 'change_request' ? `<a class="ws-ai-receipt" href="${coreOnly() ? '#modules?requests' : '#setup'}">${coreOnly() ? 'See it in Modules' : 'See it in Setup & requests'}</a>` : ''}${a.state === 'done' && a.type === 'requirement' ? `<div class="ws-ai-paint" data-mf-card="${esc(a.summary)}"></div>` : ''}${a.state === 'done' && a.result?.id && safeRecordId(a.result.id) && sourceRoute[a.type] ? `<a class="ws-ai-receipt" href="${sourceRoute[a.type]}?record=${encodeURIComponent(a.result.id)}">Inspect saved record or make a correction</a>` : ''}`}</div>`).join('')}</div>` : ''}</div>`;
  }
  function localHtml(l, li) {
    if (l.role === 'user') return `<div class="ws-ai-say me"><span class="vh">You:</span>${esc(l.content)}</div>`;
    return `<div class="ws-ai-say ai rc-msg">${l.attached ? '' : `<div class="rd-who"><b>${NAME}</b></div>`}${l.content ? `<p class="rd-b">${esc(l.content)}</p>` : ''}<div class="rc-body">${l.html}</div>
      <p class="rc-src">From your workspace records · no AI used${l.ask ? ` · <button type="button" class="ws-link" data-ai="ask-ai" data-i="${li}">Ask ${NAME} for advice</button>` : ''}</p></div>`;
  }
  function threadView() {
    const msgs = st.messages || [];
    /* What this conversation added: messages newer than st.fromKey (keys sort by time; one being sent has none yet).
       Not by position: the server sends only the newest 60, so a long chat's new reply sat at an old position and
       the thread showed nothing but "Show earlier messages" (Hanan, 23 Dec 2026). */
    const isNew = (m, i) => st.fromKey ? !m.key || m.key > st.fromKey : i >= st.from;
    let body = '';
    for (let i = 0; i <= msgs.length; i++) {
      body += st.local.map((l, li) => [l, li]).filter(([l]) => l.at === i).map(([l, li]) => localHtml(l, li)).join('');
      if (i < msgs.length && (st.showAll || isNew(msgs[i], i))) body += msgHtml(msgs[i], i);
    }
    return `<div class="rd-chat">
      <h2 class="vh" id="ws-ai-title" tabindex="-1">Chat with ${NAME}</h2>
      <div class="rd-bar"><p class="rd-chat-t">${esc(chatTitle())}</p><span class="sp"></span><span class="ws-small rd-credits">${creditLine()}</span></div>
      <div class="rd-head">${R ? R.portrait(null, st.sending ? 'thinking' : 'idle') : ''}<div><b>${NAME}</b><span class="ws-small">${st.sending ? (st.slow ? 'Still waiting for a reply.' : 'Preparing a reply…') : 'Ready'}</span></div></div>
      <p class="ws-ai-new-status" role="status" aria-live="polite" aria-atomic="true">${esc(st.replyNotice || '')}</p>
      <div class="ws-ai-thread">${!st.showAll && msgs.some((m, i) => !isNew(m, i)) ? `<button type="button" class="ws-link rd-more" data-ai="all">Show earlier messages</button>` : ''}${body}
        ${st.sending ? `<div class="ws-ai-say ai typing" role="status"><span class="ws-ai-dots" aria-hidden="true"><i></i><i></i><i></i></span><span class="ws-muted">${st.jobId ? 'Your request is active. You can return to this conversation later.' : st.slow ? 'Still waiting for a reply.' : 'Waiting for BaseLattice’s reply…'}</span></div>` : ''}
        ${st.jobError ? `<div class="ws-ai-recovery" role="alert"><p>${esc(st.jobError)}</p><button type="button" class="ws-btn" data-ai="check-conversation">Check saved conversation</button></div>` : ''}</div>
      <div class="ws-ai-foot">${composer(true)}<p class="ws-ai-note">BaseLattice saves records for you and can make mistakes. <a href="/privacy">Privacy</a></p></div>
    </div>`;
  }
  function dockView() {
    if (st.messages === null && st.loadError) return '<div class="ws-ai-empty"><p>BaseLattice couldn’t load. Your workspace is still available.</p><button type="button" class="ws-btn" data-ai="retry">Try again</button></div>';
    return st.thread ? threadView() : homeView();
  }
  // The page scrolls, not the thread: bring the newest message into view.
  function toLatest() {
    if (!docked()) return;
    const all = dockEl.querySelectorAll('.ws-ai-thread > .ws-ai-say.me'); const last = all[all.length - 1];
    const el = last || dockEl;
    let top = el.getBoundingClientRect().top + window.scrollY - (document.querySelector('.ws-top')?.offsetHeight || 0) - 16;
    // Something to tap at the end of the answer (Add, Import, Skip) comes up above the message box, so it is never
    // hidden behind it on a phone, even when the question then scrolls out of view.
    const acts = last ? [...dockEl.querySelectorAll('.ws-ai-thread button, .ws-ai-thread a.ws-btn')].filter(b => last.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING && b.offsetParent) : [];
    const act = acts[acts.length - 1];
    // The message box sticks to the bottom of the screen: where it will be once scrolled, not where it is now.
    if (act) { const foot = dockEl.querySelector('.ws-ai-foot'), limit = (foot ? window.innerHeight - (parseFloat(getComputedStyle(foot).bottom) || 0) - foot.offsetHeight : window.innerHeight) - 16; top = Math.max(top, act.getBoundingClientRect().bottom + window.scrollY - limit); }
    window.scrollTo({ top: Math.max(0, top), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }
  function startThread() { if (!st.thread) { st.thread = true; st.from = (st.messages || []).length; st.fromKey = (st.messages || []).at(-1)?.key || ''; st.showAll = false; } }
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
    const epoch = sessionEpoch, activeApi = api;
    if (!attached && (st.retryText !== text || !st.retryOperationId)) { st.retryOperationId = window.crypto?.randomUUID?.() || `request-${Date.now()}-${Math.random().toString(36).slice(2)}`; st.retryText = text; }
    if (dictating) { R?.abort(); dictating = false; }
    // B17: a message from Rodo's welcome opens a new chat, as the title there says, unless the chat on hand is new and empty.
    if (!st.nextChat && !st.thread && (st.chat === '' || (st.messages || []).some(m => m.role === 'user'))) { st.nextChat = { page: null }; st.messages = []; st.local = []; }
    startThread();
    st.sending = true; st.sendingFile = Boolean(attached); st.draft = ''; st.jobError = ''; st.replyNotice = ''; st.slow = false;
    clearTimeout(slowTimer); slowTimer = setTimeout(() => { if (epoch === sessionEpoch && st.sending && !st.slow) { st.slow = true; paint(); } }, 4000);
    const sent = attached ? `Attached: ${attached.name}\n${text}` : text, before = new Set((st.messages || []).map(m => m.key));
    st.messages = [...(st.messages || []), { role: 'user', content: sent, actions: [], ...(attached?.url && { pic: attached.url }) }];
    lastFile = attached ? attached.blob || attached : lastFile;
    if (attached) sentFiles.set(attached.name, attached);
    file = null;
    paint(); toLatest();
    window.blLog?.(attached ? 'assistant_file' : voice ? 'assistant_voice' : 'assistant_message', { n: (st.credits?.used || 0) + 1, l: attached?.kind });
    try {
      const nc = st.nextChat, body = { text, now: nowLocal(), ...(!attached && { operationId: st.retryOperationId }), ...(nc ? { chat: 'new', ...(nc.page && { page: nc.page }) } : st.chat != null ? { chat: st.chat } : {}) };
      if (attached) body.file = attached.kind === 'table' ? { name: attached.name, kind: 'table', text: attached.text, cut: attached.cut === true, ...(Number.isInteger(attached.rows) && { rows: attached.rows }) } : { name: attached.name, kind: 'image', mediaType: attached.mediaType, data: attached.data };
      let r = await activeApi.call('/api/assistant', body);
      if (epoch !== sessionEpoch) return;
      // B70: the chat this went to, as soon as Rodo takes it, so a follow-up never starts another chat.
      if (r.chat != null) { st.chat = r.chat; st.nextChat = null; }
      if (r.job?.id && ['queued', 'running'].includes(r.job.status)) r = await waitForJob(r.job, activeApi, epoch);
      if (epoch !== sessionEpoch) return;
      if (attached?.url) { const mine = [...r.messages].reverse().find(m => m.role === 'user' && m.content === sent && m.key && !before.has(m.key)); if (mine) seen.set(mine.key, attached.url); }
      st.messages = r.messages; st.credits = r.credits; if (r.chat != null) { st.chat = r.chat; st.nextChat = null; } if (r.chats) st.chats = r.chats; st.retryOperationId = null; st.retryText = null; st.replyNotice = 'BaseLattice replied.'; notifyAttention();
      // B39: records Rodo saved by himself show in their list at once.
      window.BLMade?.refresh?.();
      // In a new workspace a card guessed from a word in the message only added "See my plan · Tasks" (case 02).
      const kind = !attached && !coreOnly() && guessKind(text), card = kind && window.BLWorkspace?.insight?.(kind);
      if (card) st.local.push({ at: st.messages.length, role: 'ai', content: '', html: card.html, attached: true });
      return st.messages.at(-1)?.content || '';
    } catch (e) {
      if (epoch !== sessionEpoch) return;
      st.messages = st.messages.slice(0, -1); st.draft = text; file = attached;
      if (e.status === 402) st.credits = { ...(st.credits || {}), left: e.message.includes('file') ? st.credits?.left : 0 };
      if (e.status && e.status !== 409) { st.retryOperationId = null; st.retryText = null; }
      if (!e.quiet) { st.jobError = e.status || e.code !== 'network' ? e.message : attached ? 'The connection was interrupted. Your file and draft are retained in this tab. Check the saved conversation before choosing to resend a file.' : 'The connection was interrupted. Your draft is retained in this tab. Check the saved conversation, or retry this text message without creating a duplicate request.'; activeApi.toast(st.jobError); }
      if (voice) throw e;
    } finally { clearTimeout(slowTimer); if (epoch === sessionEpoch) { st.sending = false; st.slow = false; st.sendingFile = false; st.jobId = null; paint(); toLatest(); if (!talk) host()?.querySelector('#ws-ai-text')?.focus({ preventScroll: true }); } }
  }

  /* ---------- files: spreadsheets become CSV text here; pictures are shrunk ---------- */
  const { csvCell, xlsxToCsv, fitRows } = window.BLSheet; // sheet-read.js, shared with the onboarding interview
  // B13: a spreadsheet's true size on its chip ("Excel · 401 rows"), and how much of it Rodo reads.
  const sizeLabel = (kind, t) => `${kind} · ${t.rows.toLocaleString('en-GB')} ${t.rows === 1 ? 'row' : 'rows'}`;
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
  /* Turn a chosen file into what the server reads: a spreadsheet as CSV text, a picture, or (where the
     caller allows it, as the requirements interview does) a PDF. Throws a message for the owner. */
  async function readAttachment(f, { pdf = false } = {}) {
    if (f.size > 15e6) throw new Error('That file is too large. Attach one under 15 MB.');
    const name = f.name.slice(0, 120);
    try {
      if (/^image\//.test(f.type) || /\.(png|jpe?g|webp|gif|heic)$/i.test(name)) { const data = await shrinkPicture(f); return { name, kind: 'image', mediaType: 'image/jpeg', data, url: `data:image/jpeg;base64,${data}`, label: 'Picture' }; }
      if (/\.xlsx$/i.test(name)) { const table = await xlsxToCsv(await f.arrayBuffer()); if (!table.text.trim()) throw new Error('No readable rows found. Check the file, or upload a CSV.'); return { name, kind: 'table', text: table.text, cut: table.cut, rows: table.rows, kept: table.kept, label: sizeLabel('Excel', table) }; }
      if (/\.(csv|tsv|txt)$/i.test(name) || /^text\//.test(f.type)) { let text = await f.text(); if (/\.tsv$/i.test(name)) text = text.split(/\r?\n/).map(l => l.split('\t').map(csvCell).join(',')).join('\n'); if (!text.trim()) throw new Error('That file looks empty.'); const table = { ...fitRows(text), rows: Math.max(0, text.split(/\r?\n/).filter(l => l.trim()).length - 1) }; return { name, kind: 'table', text: table.text, cut: table.cut, rows: table.rows, kept: table.kept, label: sizeLabel('Spreadsheet', table) }; }
      if (pdf && (/\.pdf$/i.test(name) || f.type === 'application/pdf')) {
        if (f.size > 1.1e6) throw new Error('That PDF is too large. Attach one under 1 MB, or a photo of the page.');
        const bytes = new Uint8Array(await f.arrayBuffer()); let bin = '';
        for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
        return { name, kind: 'pdf', mediaType: 'application/pdf', data: btoa(bin), label: 'PDF' };
      }
      if (/\.xls$/i.test(name)) throw new Error('Older .xls files cannot be read here. Save it as .xlsx or CSV and attach that.');
      throw new Error(pdf ? 'Attach a CSV, Excel (.xlsx) or PDF file, or a picture.' : 'Attach a CSV or Excel (.xlsx) file, or a picture.');
    } catch (e) { throw new Error(e.message === 'bad zip' ? 'We could not open that Excel file. Try saving it as CSV.' : e.message); }
  }
  async function attachFile(f) {
    if (!f) return;
    st.reading = true; paint();
    try { file = await readAttachment(f, { pdf: true }); file.blob = f; window.blLog?.('assistant_attach', { l: file.kind }); }
    catch (e) { api.toast(e.message); }
    finally { st.reading = false; paint(); host()?.querySelector('#ws-ai-text')?.focus(); }
  }

  function toggleDictation() {
    if (dictating) { R.stop(); return; }
    const ta = host()?.querySelector('#ws-ai-text'), base = st.draft.trim() ? `${st.draft.trim()} ` : '';
    const ok = R.listen({
      onText: (f, i) => { st.draft = base + f + (i ? ` ${i}` : ''); const t = host()?.querySelector('#ws-ai-text'); if (t) { t.value = st.draft; grow(t); } },
      onEnd: () => { dictating = false; paint(); host()?.querySelector('#ws-ai-text')?.focus(); },
      onError: code => { dictating = false; paint(); api.toast(code === 'not-allowed' || code === 'service-not-allowed' ? 'Allow the microphone for this site to dictate.' : 'Dictation stopped. Try the microphone again, or type your message.'); },
    });
    if (ok) { dictating = true; paint(); ta?.blur(); }
  }
  // The voice language shows while the microphone is on (28 Dec 2026): a change starts it again in the new language,
  // and what was heard so far stays in the message box.
  document.addEventListener('change', e => {
    if (!dictating || !e.target.matches?.('.ws-ai-form [data-voice-lang]')) return;
    setTimeout(() => { if (!dictating) return; R.abort(); dictating = false; toggleDictation(); if (!dictating) paint(); }, 0);
  });
  function startTalk() {
    if (!R || pending() || st.messages === null || st.credits?.left <= 0) return;
    if (dictating) { R.abort(); dictating = false; }
    window.blLog?.('assistant_talk');
    talk = R.conversation({
      intro: () => (st.messages.length ? `Hi, it's ${NAME}. What can I do for you?` : ''),
      send: async text => {
        const reply = await send(text, { voice: true });
        if (reply === undefined && st.credits?.left <= 0) return 'You have used all your AI for now. Close this and choose Ask for a top-up. Your lists keep working.';
        const n = (st.messages?.at(-1)?.actions || []).filter(a => a.state === 'new').length;
        return n ? { text: reply, note: `${NAME} suggested ${n} change${n === 1 ? '' : 's'} for your workspace.`, button: 'Review in chat' } : reply;
      },
      onClose: ({ draft }) => { talk = null; if (draft) st.draft = draft; paint(); host()?.querySelector('#ws-ai-text')?.focus(); },
    });
  }
  async function applyAll(key) {
    const m = st.messages?.find(x => x.key === key);
    if (!m) return;
    const todo = (m.actions || []).map((a, i) => [a, i]).filter(([a]) => a.state === 'new' && !(isBatch(m) && a.type === 'requirement'));
    if (!todo.length || pending()) return;
    st.bulk = { key, done: 0, total: todo.length };
    let added = 0;
    try {
      for (const [a, i] of todo) { await act(key, i, true, true); if (a.state !== 'done') break; added++; st.bulk.done = added; }
    } finally {
      st.bulk = null;
      if (added) { if (todo.some(([a]) => a.type === 'made')) window.BLMade?.refresh?.(); loadAlerts(); api.toast(added === todo.length ? `Added all ${added}.` : `Added ${added} of ${todo.length}. The rest are still here.`); }
      paint();
    }
  }

  /* SPEC 7a: Done on a due reminder closes it, or moves a repeating one on to its next time; Stop repeating closes it. */
  async function reminderDone(id, stop = false) {
    if (pending()) return;
    const activeApi = api;
    st.pendingAttention = `${id}:done`; paint();
    try {
      const r = await activeApi.call(`/api/ws/r/reminder/${encodeURIComponent(id)}`, { status: 'done', ...(stop && { repeat: '' }) });
      if (r.record) activeApi.saved?.(r.record);
      activeApi.toast(r.record?.status === 'open' ? `Done. Next time: ${atWords(r.record.at)}.` : 'Done.');
      await loadAlerts();
    } catch (error) { if (!error.quiet) activeApi.toast(error.message); }
    finally { st.pendingAttention = null; paint(); }
  }

  async function attentionAction(id, action) {
    if (pending()) return;
    const alert = st.alerts.find(a => a.managed && a.id === id);
    if (!alert) return;
    const epoch = sessionEpoch, activeApi = api;
    st.pendingAttention = `${id}:${action}`; delete alert.error; paint();
    let prepared = false;
    try {
      const result = await activeApi.call('/api/assistant/attention/action', { id, action, fingerprint: alert.fingerprint });
      if (epoch !== sessionEpoch) return;
      if (action === 'prepare') {
        if (!result.message?.key) throw new Error('The next step couldn’t be prepared. Try again.');
        if (st.messages === null) {
          const chat = await activeApi.call('/api/assistant');
          if (epoch !== sessionEpoch) return;
          st.messages = chat.messages || []; st.credits = chat.credits; st.enabled = chat.enabled;
        }
        const at = st.messages.findIndex(m => m.key === result.message.key);
        if (at >= 0) st.messages[at] = result.message; else st.messages.push(result.message);
        if (result.credits) st.credits = result.credits;
        st.thread = true; st.showAll = false; st.from = Math.max(0, st.messages.findIndex(m => m.key === result.message.key)); st.fromKey = st.messages[st.from - 1]?.key || '';
        close();
        prepared = true;
        if (!docked()) location.hash = '#rodo';
        activeApi.toast('Review the suggestion before saving it.');
      } else activeApi.toast(action === 'snooze' ? 'Snoozed for a day.' : action === 'dismiss' ? 'Dismissed. A changed situation may bring it back.' : 'Alert brought back.');
      await loadAlerts();
    } catch (error) {
      if (epoch === sessionEpoch && !error.quiet) { alert.error = error.message; activeApi.toast(error.message); if (error.status === 409) loadAlerts(); }
    } finally {
      if (epoch === sessionEpoch) {
        st.pendingAttention = null; paint();
        if (prepared) { toLatest(); host()?.querySelector('#ws-ai-text')?.focus({ preventScroll: true }); }
        else if (st.open === 'alerts') panel()?.querySelector('#ws-ai-title')?.focus({ preventScroll: true });
      }
    }
  }

  async function reviewNow() {
    if (pending()) return;
    const epoch = sessionEpoch, activeApi = api;
    st.reviewing = true; st.reviewNotice = ''; paint();
    try {
      const result = await activeApi.call('/api/assistant/watch/run', {});
      if (epoch !== sessionEpoch) return;
      st.reviewNotice = result.queued ? 'Review started. Your next actions will update when it finishes.' : result.reason === 'disabled' ? 'Enable scheduled reviews in Settings to request this AI review.' : result.watch?.reviewUnavailable ? 'Your recorded-date and status checks are updated. The AI review couldn’t finish; try again later.' : result.ran === false ? 'A recent review is available. Showing the latest checks.' : result.aiRan === false ? 'Your recorded-date and status checks are updated. No new AI review was needed.' : 'Review complete. Your next actions are up to date.';
      await loadAlerts();
    } catch (error) { if (epoch === sessionEpoch && !error.quiet) { st.reviewNotice = error.message; activeApi.toast(error.message); } }
    finally { if (epoch === sessionEpoch) { st.reviewing = false; paint(); } }
  }

  async function act(key, i, apply, bulk = false, pick = null) {
    if (pending()) return;
    const m = st.messages.find(x => x.key === key); const a = m?.actions?.[i];
    if (!a || a.state !== 'new') return;
    st.pendingAction = `${key}:${i}`;
    delete a.error;
    paint();
    let saved = false;
    try {
      // A report sent by itself goes out at the hour the owner means, where they are (SPEC 7a).
      const send = extra => api.call('/api/assistant/action', { key, index: i, action: apply ? 'apply' : 'dismiss', ...(apply && a.type === 'report' && ZONE && { tz: ZONE }), ...(pick && { pick }), ...extra });
      let result;
      // As on the form: more than the stock, or the same order again, is asked first and saved on a yes.
      try { result = await send({}); } catch (x) {
        if (apply && x.body?.ask === 'which' && x.body.which) { a.which = x.body.which; a.error = x.message; return; }
        if (!apply || !['below_zero', 'reason'].includes(x.body?.ask)) throw x;
        const more = {};
        if (x.body.ask === 'reason') {
          more.reason = (prompt(`${x.message}\n\nYour reason is kept in the history.`) || '').trim().slice(0, 200);
          if (!more.reason) return;
          try { result = await send(more); } catch (y) { if (y.body?.ask !== 'below_zero' || !confirm(y.message)) throw y; }
        } else if (!confirm(x.message)) return;
        result ||= await send({ ...more, below_zero: 'ok' });
      }
      if (apply) {
        // A record of a list made for this business: the module screens read their own data, so they load it again.
        if (a.type === 'made') { if (!bulk) { window.BLMade?.refresh?.(); api.toast(result.note ? `Saved. ${result.note}` : 'Saved.'); } }
        else if (a.type === 'report') { window.BLReports?.refresh?.(); if (!bulk) api.toast('Saved. It’s on your Reports page.'); }
        else if (result.record) api.saved(result.record);
        else if (result.existing) api.toast('This suggestion was already saved. Its record has since been deleted.');
        window.blLog?.('assistant_action_saved', { l: a.type });
      }
      a.state = result.action.state; if (result.record) a.result = result.record; saved = true; notifyAttention();
      if (apply && !bulk) loadAlerts();
      if (apply && a.type === 'requirement' && !isDeck(m)) setTimeout(() => window.BLMade?.build?.(a.summary), 0);
    } catch (e) {
      // A known rejection is different from an unknown result: say which, and keep the suggestion.
      if (!e.quiet) { a.error = e.status ? `That change wasn’t saved. Your draft is still here.${e.message ? ` ${e.message}` : ''}` : 'I couldn’t confirm the save. Let’s check the record. Trying again won’t create a duplicate.'; api.toast(a.error); }
    } finally {
      st.pendingAction = null;
      paint();
      const action = [...(host()?.querySelectorAll('[data-action-key]') || [])].find(el => el.dataset.actionKey === key && el.dataset.actionIndex === String(i));
      (saved ? (action?.querySelector('.s') || host()?.querySelector('.rq-card [data-ai=apply], .rq-deck.done a')) : action?.querySelector('[data-ai=apply]'))?.focus({ preventScroll: true });
    }
  }

  async function onClick(e) {
    const t = e.target.closest('[data-ai]');
    if (!e.target.closest('#ws-ai-menu, [data-ai="attach"]')) host()?.querySelector('#ws-ai-menu')?.setAttribute('hidden', '');
    if (!e.target.closest('#ws-bar-menu, [data-ai="bar-attach"]')) api?.app?.querySelector('#ws-bar-menu')?.setAttribute('hidden', '');
    if (st.chatsOpen && !e.target.closest('.rd-chats')) { st.chatsOpen = false; paint(); if (!t) return; }
    if (!t) { if (e.target.classList?.contains('ws-ai-panel')) close(); return; }
    const k = t.dataset.ai;
    if (k === 'open') open('chat');
    else if (k === 'retry') { st.loadError = false; loadChat(); }
    else if (k === 'quick') quick(t.dataset.k);
    else if (k === 'suggest') { if (pending()) return; st.draft = t.dataset.text || ''; paint(); const ta = host()?.querySelector('#ws-ai-text'); if (ta) { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); } }
    else if (k === 'setup-quick') {
      if (t.dataset.k === 'ask') send('Help me work out which modules, reports and daily questions my business needs.');
      else if (t.dataset.k === 'file') host()?.querySelector('#ws-ai-file')?.click();
      else { if (!docked()) close(); location.hash = '#setup'; }
    }
    else if (k === 'clear-chat') {
      if (pending() || !confirm(`Clear this chat with ${NAME}? Earlier messages are hidden from the chat and ${NAME} starts fresh. Records you saved are not changed.`)) return;
      try { await api.call('/api/assistant/clear', {}); st.messages = []; st.local = []; st.thread = false; st.from = 0; st.draft = ''; paint(); api.toast('Chat cleared.'); }
      catch (err) { if (!err.quiet) api.toast(err.message); }
    }
    else if (k === 'bar-file') api.app.querySelector('#ws-bar-file')?.click();
    else if (k === 'wa-send') waSend(t.dataset.k);
    else if (k === 'choice') send(t.dataset.text);
    else if (k === 'home') { st.thread = false; paint(); window.scrollTo(0, 0); }
    else if (k === 'chats') { st.chatsOpen = !st.chatsOpen; paint(); }
    else if (k === 'recents') { const open = !recentsOpen(); try { if (open) localStorage.setItem(RECENTS, 'open'); else localStorage.removeItem(RECENTS); } catch { /* this visit only */ } if (!open) { st.allChats = false; st.chatsQ = ''; } sideChats(); }
    else if (k === 'recents-all') { st.allChats = !st.allChats; st.chatsQ = ''; sideChats(); if (st.allChats) api.app.querySelector('#ws-chats-q')?.focus(); else api.app.querySelector('.ws-recents-t')?.focus(); }
    else if (k === 'chat-new') { if (pending()) return; st.chatsOpen = false; st.nextChat = { page: null }; st.messages = []; st.local = []; st.thread = false; st.from = 0; st.draft = ''; if (!/^#rodo\b/.test(location.hash)) { st.focusDraft = true; location.hash = '#rodo'; } paint(); window.scrollTo(0, 0); host()?.querySelector('#ws-ai-text')?.focus(); }
    else if (k === 'chat-open') {
      if (pending()) return; st.chatsOpen = false;
      try { const r = await api.call('/api/assistant/chats/open', { chat: t.dataset.id }); st.chat = r.chat; st.messages = r.messages || []; st.local = []; st.nextChat = null; st.thread = true; st.from = 0; st.showAll = true; if (!/^#rodo\b/.test(location.hash)) location.hash = '#rodo'; paint(); toLatest(); }
      catch (err) { if (!err.quiet) api.toast(err.message); }
    }
    else if (k === 'thread') { st.thread = true; st.from = 0; st.showAll = true; if (!/^#rodo\b/.test(location.hash)) location.hash = '#rodo'; paint(); }
    else if (k === 'all') { st.showAll = true; paint(); }
    else if (k === 'ask-ai') { const l = st.local[+t.dataset.i]; if (l?.ask) send(`${l.ask} Please give me your advice, based on my workspace.`); }
    else if (k === 'later') { const a = st.alerts[+t.dataset.i]; if (a?.managed) attentionAction(a.id, 'snooze'); else if (a) { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(8, 0, 0, 0); try { localStorage.setItem(laterKey(a), String(d.getTime())); } catch { /* fine */ } api.toast('Hidden until tomorrow morning on this browser.'); paintBadge(); paint(); } }
    else if (k === 'reminder-done' || k === 'reminder-stop') reminderDone(t.dataset.k, k === 'reminder-stop');
    else if (k.startsWith('attention-')) attentionAction(t.dataset.k, k.slice(10));
    else if (k === 'alert-filter') { st.alertFilter = t.dataset.k; paint(); }
    else if (k === 'refresh-alerts') loadAlerts();
    else if (k === 'load-more-alerts') loadMoreAlerts();
    else if (k === 'check-conversation') checkConversation();
    else if (k === 'review-now') reviewNow();
    else if (k === 'nudge-show') { /* the link navigates */ }
    else if (k === 'alerts') open('alerts');
    else if (k === 'close') close();
    else if (k === 'go') close();
    else if (k === 'talk') { if (docked() && st.messages) startTalk(); else { st.talkOnDock = true; open('chat'); } }
    else if (k === 'dictate') toggleDictation();
    // + opens a small menu (like a chat app's): add a file or picture, or take a photo on a phone.
    else if (k === 'attach') { const m = host()?.querySelector('#ws-ai-menu'); if (m) { m.hidden = !m.hidden; t.setAttribute('aria-expanded', String(!m.hidden)); if (!m.hidden) m.querySelector('button')?.focus(); } }
    else if (k === 'bar-attach') { const m = api.app.querySelector('#ws-bar-menu'); if (m) { m.hidden = !m.hidden; t.setAttribute('aria-expanded', String(!m.hidden)); if (!m.hidden) m.querySelector('button')?.focus(); } }
    else if (k === 'pick') {
      t.closest('.rz-menu')?.setAttribute('hidden', '');
      const input = document.getElementById(t.dataset.for);
      if (input) { if (t.dataset.accept) input.accept = t.dataset.accept; input.click(); }
    }
    else if (k === 'pick-file' || k === 'pick-cam') { host()?.querySelector('#ws-ai-menu')?.setAttribute('hidden', ''); host()?.querySelector(k === 'pick-cam' ? '#ws-ai-cam' : '#ws-ai-file')?.click(); }
    else if (k === 'unattach') { file = null; paint(); }
    else if (k === 'file-view') viewFile(t.dataset.name);
    // Rodo saw a list one of the owner's modules keeps: open that list's import with the file, as on the iPhone.
    // The import runs here in the chat, under Rodo's message, with the file the owner sent (22 Dec 2026).
    else if (k === 'import') { if (!window.BLMade) return; if (docked() && window.BLMade.chatImport) { window.BLMade.chatImport(t.dataset.app, t.dataset.entity, lastFile, t.dataset.k); paint(); } else { close(); window.BLMade.importFile(t.dataset.app, t.dataset.entity, lastFile); } }
    else if (k === 'speak') {
      const i = +t.dataset.i, m = st.messages?.[i];
      if (!m || !R) return;
      if (R.isVoiceMuted?.()) R.setVoiceMuted(false);   // choosing Read aloud is a deliberate request for voice
      speakingIndex = null;
      R.speak(m.content, { onEnd: () => { if (speakingIndex === i) { speakingIndex = null; paint(); host()?.querySelector(`[data-ai=speak][data-i="${i}"]`)?.focus({ preventScroll: true }); } } });
      if (R.isSpeaking?.()) { speakingIndex = i; paint(); host()?.querySelector('[data-ai=speak-stop]')?.focus({ preventScroll: true }); }
    }
    else if (k === 'speak-stop') { const i = speakingIndex; speakingIndex = null; R?.hush(); paint(); host()?.querySelector(`[data-ai=speak][data-i="${i}"]`)?.focus({ preventScroll: true }); }
    else if (k === 'apply-all') applyAll(t.dataset.k);
    else if (k === 'switch-on') { t.disabled = true; api.switchOn(t.dataset.m).then(() => paint(), e => { t.disabled = false; api.toast(e.message); }); }
    else if (k === 'ask-about') { const a = st.alerts[+t.dataset.i]; st.draft = a ? `About “${a.title}”: what should we do?` : ''; if (st.open === 'alerts') close(); if (docked()) { paint(); host()?.querySelector('#ws-ai-text')?.focus(); } else open('chat'); }
    else if (k === 'rq-change') { st.draft = `Change “${t.dataset.t}”: `; if (docked()) { paint(); host()?.querySelector('#ws-ai-text')?.focus(); } else open('chat'); }
    else if (k === 'apply') act(t.dataset.k, +t.dataset.i, true);
    else if (k === 'who') act(t.dataset.k, +t.dataset.i, true, false, { [t.dataset.field]: t.dataset.pick });
    else if (k === 'dismiss') act(t.dataset.k, +t.dataset.i, false);
    else if (k === 'more') {
      if (pending()) return;
      st.requestingCredits = true; t.disabled = true; paint();
      try { const r = await api.call('/api/assistant/credits/request', {}); st.credits = r.credits; api.toast(r.credits?.ai?.out ? 'Thank you. We’ll email you.' : 'Request received. You can keep using your workspace.'); window.blLog?.('assistant_credits_requested'); } catch (err) { if (!err.quiet) api.toast(err.message); }
      finally { st.requestingCredits = false; paint(); }
    }
  }
  /* The message bar on every screen: what is typed, or a file, goes on in the chat on the Rodo screen. */
  function fromBar(text) {
    const ta = api?.app?.querySelector('#ws-bar-text');
    if (!text && !file) { ta?.focus(); return; }
    if (ta) { ta.value = ''; grow(ta); ta.closest('form')?.classList.remove('has-text'); }
    // A question from another page starts a new chat, and Rodo is told which page and module it came from.
    const hash = location.hash.slice(1), title = api?.app?.querySelector('#ws-title')?.textContent?.trim() || '';
    // On a module page a typed question is answered over the page, so the owner keeps their place (case 02, row 50).
    if (/^made\?m=/.test(hash) && text && !file && st.enabled && st.messages !== null && !(st.credits?.left <= 0) && !pending()) {
      const rec = api?.app?.querySelector('#mf-form-h')?.textContent?.trim() || '';
      askOver(text, { route: hash.slice(0, 120), label: (rec ? `${title} · ${rec}` : title).slice(0, 120), module: title.slice(0, 120) });
      return;
    }
    if (!/^rodo\b/.test(hash)) { st.nextChat = { page: { route: hash.slice(0, 120), label: title.slice(0, 120), ...(/^made\?m=/.test(hash) && { module: title.slice(0, 120) }) } }; st.messages = []; st.local = []; st.thread = true; st.from = 0; st.showAll = true; }
    st.sendOnDock = text; location.hash = '#rodo';
  }
  /* The answer sheet over a module page: the question, Rodo's answer, and "Open in chat" for follow-ups or anything
     to review. The chat is saved like any other, and a question about one record shows in its story. */
  async function askOver(text, page) {
    document.querySelector('.rz-over')?.remove();
    const box = document.createElement('div');
    box.className = 'rz-over'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', `${NAME}’s answer`);
    const close = () => { box.remove(); document.removeEventListener('keydown', onKey); };
    const onKey = e => { if (e.key === 'Escape') close(); };
    const draw = (answer, { busy = false, review = false, error = '' } = {}) => {
      box.innerHTML = `<div class="rz-over-scrim" data-over-close></div><section class="rz-over-sheet">
        <button type="button" class="rz-over-x" data-over-close aria-label="Close"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M18 6 6 18M6 6l12 12"/></svg></button>
        <h2 class="rz-over-h">${esc(NAME)}</h2>
        <p class="rz-over-q">${esc(text)}</p>
        <div class="rz-over-a" aria-live="polite">${busy ? `<p class="rz-over-wait"><span class="rz-over-dot" aria-hidden="true"></span>${NAME} is looking at your records…</p>` : error ? `<p class="mf-err">${esc(error)}</p>` : `<p>${esc(answer).replace(/\n/g, '<br>')}</p>`}</div>
        ${review ? `<p class="rz-over-note">${NAME} has something for you to review in the chat.</p>` : ''}
        <div class="rz-over-acts">${busy ? '' : `<button type="button" class="ws-btn${review ? ' primary' : ''}" data-over-chat>${error ? 'Try in the chat' : 'Open in chat'}</button><button type="button" class="ws-btn ghost" data-over-close>Close</button>`}</div></section>`;
      box.querySelectorAll('[data-over-close]').forEach(b => b.addEventListener('click', close));
      box.querySelector('[data-over-chat]')?.addEventListener('click', () => { close(); if (error) { st.nextChat = { page }; st.messages = []; st.local = []; st.thread = true; st.from = 0; st.showAll = true; st.sendOnDock = text; } location.hash = '#rodo'; });
    };
    document.addEventListener('keydown', onKey);
    (api?.app || document.body).appendChild(box); draw('', { busy: true });
    const epoch = sessionEpoch, activeApi = api;
    st.sending = true;
    try {
      let r = await activeApi.call('/api/assistant', { text, now: nowLocal(), chat: 'new', page });
      if (r.chat != null) st.chat = r.chat;
      if (r.job?.id && ['queued', 'running'].includes(r.job.status)) r = await waitForJob(r.job, activeApi, epoch);
      if (epoch !== sessionEpoch) return;
      st.messages = r.messages; st.credits = r.credits; st.local = []; st.thread = true; st.from = 0; st.showAll = true; st.nextChat = null;
      if (r.chat != null) st.chat = r.chat; if (r.chats) st.chats = r.chats;
      window.BLMade?.refresh?.();
      const last = [...(r.messages || [])].reverse().find(m => m.role !== 'user') || {};
      const review = (last.actions || []).some(a => a.state === 'new') || (last.drafts || []).length > 0 || (last.choices || []).length > 0 || Boolean(last.import || last.insight);
      if (box.isConnected) draw(last.content || '', { review });
    } catch (e) {
      if (box.isConnected && !e.quiet) draw('', { error: e.message || 'BaseLattice couldn’t answer just now.' });
    } finally { st.sending = false; st.jobId = null; }
  }
  const bar = text => {
    const ta = api?.app?.querySelector('#ws-bar-text'); if (!ta) { if (text) draft(text); toRodo(); return; }
    if (text && !ta.value.trim()) ta.value = text;
    grow(ta); ta.closest('form')?.classList.toggle('has-text', Boolean(ta.value.trim()));
    ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length);
    ta.closest('form')?.classList.add('glow'); setTimeout(() => ta.closest('form')?.classList.remove('glow'), 1600);
  };
  document.addEventListener('submit', e => {
    if (e.target.matches?.('[data-chatbar]')) { e.preventDefault(); fromBar(e.target.querySelector('textarea').value.trim()); return; }
    if (!e.target.matches?.('[data-ai-form]')) return;
    e.preventDefault();
    send(e.target.querySelector('textarea').value.trim());
  });
  window.addEventListener('beforeunload', () => { R?.abort(); R?.hush(); });
  document.addEventListener('input', e => {
    const w = e.target.dataset?.wa; if (!w) return;
    const ed = st.waEdits[e.target.dataset.k] ||= {}; ed[w] = e.target.value;
    if (w === 'phone') { const b = e.target.closest('.rd-wa')?.querySelector('.rd-wa-go'); if (b) b.disabled = !waDigits(e.target.value); }
  });
  document.addEventListener('input', e => { if (e.target.id === 'ws-chats-q') { st.chatsQ = e.target.value; sideChats(); } });
  document.addEventListener('input', e => { if (e.target.id === 'ws-bar-text') { grow(e.target); e.target.closest('form')?.classList.toggle('has-text', Boolean(e.target.value.trim())); } });
  document.addEventListener('input', e => { if (e.target.id === 'ws-ai-text') { st.draft = e.target.value; grow(e.target); e.target.closest('form')?.classList.toggle('has-text', Boolean(st.draft.trim() || file)); } });
  // A picture can also be pasted into the message box, or a file dropped on the form, as on the admin's Rodo.
  const canAttach = () => !pending() && st.messages !== null && st.enabled && !(st.credits?.left <= 0);
  document.addEventListener('paste', e => {
    if (e.target.id !== 'ws-ai-text' || !canAttach()) return;
    const f = [...(e.clipboardData?.files || [])].find(x => /^image\//.test(x.type));
    if (f) { e.preventDefault(); attachFile(f); }
  });
  document.addEventListener('dragover', e => { if (e.target.closest?.('[data-ai-form]') && [...(e.dataTransfer?.types || [])].includes('Files')) e.preventDefault(); });
  document.addEventListener('drop', e => {
    if (!e.target.closest?.('[data-ai-form]')) return;
    const f = e.dataTransfer?.files?.[0]; if (!f) return;
    e.preventDefault(); if (canAttach()) attachFile(f);
  });
  document.addEventListener('change', e => { if (e.target.id === 'ws-ai-file' || e.target.id === 'ws-ai-cam') { const f = e.target.files?.[0]; e.target.value = ''; attachFile(f); } });
  // A file from the bar: read here, then on to the Rodo screen with it attached and the words typed so far.
  document.addEventListener('change', async e => {
    if (e.target.id !== 'ws-bar-file') return;
    const f = e.target.files?.[0]; e.target.value = ''; if (!f || !canAttach()) { if (f) api?.toast(`${NAME} can’t take a file just now. Open the BaseLattice screen to see why.`); return; }
    await attachFile(f);
    if (!file) return;
    const ta = api?.app?.querySelector('#ws-bar-text'), words = ta?.value.trim() || '';
    if (ta) { ta.value = ''; grow(ta); }
    if (words) st.draft = words;
    toRodo();
  });
  document.addEventListener('keydown', e => {
    // The chat bar's key says "send" on a phone keyboard too (enterkeyhint), so it sends there as well.
    if (e.target.id === 'ws-bar-text' && e.key === 'Enter' && !e.isComposing && !e.shiftKey) { e.preventDefault(); e.target.closest('form')?.requestSubmit(); return; }
    if (e.target.id !== 'ws-ai-text' || e.key !== 'Enter' || e.isComposing) return;
    if (matchMedia('(hover: hover) and (pointer: fine)').matches && !e.shiftKey) { e.preventDefault(); send(e.target.value.trim()); }
  });
  window.addEventListener('beforeunload', e => { if (st.draft.trim() || (pending() && !st.jobId)) { e.preventDefault(); e.returnValue = ''; } });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) loadAlerts(); });

  // A new sign-in (another business) must not show the previous thread.
  function reset() { sessionEpoch++; clearInterval(attentionTimer); attentionTimer = null; rodoTeamPreview?.destroy(); rodoTeamPreview = null; rodoCorner?.destroy(); rodoCorner = null; api?.app?.querySelector('[data-rodo-corner]')?.remove(); talk?.close(); talk = null; file = null; seen.clear(); dictating = false; R?.abort(); focusScope?.release(false); window.BLWorkspace?.releaseModal(); focusScope = null; st = initialState(); api = null; checkupAsked = false; dockEl = null; document.body.classList.remove('ws-locked'); }
  // A draft for the chat box, from elsewhere in the workspace (a record's story). Kept if one is already being written.
  const draft = text => { const t = String(text || '').slice(0, 2000); if (!t || pending()) return; st.draft = st.draft.trim() ? `${st.draft.trim()} ${t}` : t; st.focusDraft = true; };
  // In the chat, words go into its own message box (the bar at the bottom is hidden there); elsewhere into the bar.
  const compose = text => { if (!docked()) { bar(text); return; } const t = String(text || '').slice(0, 2000); if (t && !st.draft.trim()) st.draft = t; paint(); const ta = host()?.querySelector('#ws-ai-text'); if (ta) { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); } };
  window.BLAssistant = { dataNote: NOTE, sideChats, chats: () => st.chats || [], readAttachment, attach, open, close, reset, dock, draft, bar, compose, ask: text => fromBar(text), repaint: () => { paint(); notifyAttention(); }, allAttention: () => { if (st.allAttention) return; st.allAttention = true; if (st.attention?.nextOffset != null) loadAlerts(); }, reloadChat, chat: () => (st.nextChat ? null : st.chat ?? null), refresh: loadAlerts, refreshAttention: loadAlerts, attention: () => st.attention ? { ...st.attention, pendingReviews: (st.messages || []).reduce((n,m) => n + (m.actions || []).filter(a => a.state === 'new').length,0), pendingReviewScope: 'Recent 60 conversation messages', loading: st.loadingAlerts, error: st.attentionError } : null };
})();
