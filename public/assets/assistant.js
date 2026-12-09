/* Workspace assistant and alerts. The workspace calls BLAssistant.attach(api) each time it draws its
   frame. Suggestions are saved only when the owner taps Add, through the normal workspace routes. */
(() => {
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ICON = {
    ask: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/><path d="M9 10h6M9 14h4"/></svg>',
    bell: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/></svg>',
    send: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7"/></svg>',
    close: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  };
  const TYPE_LABEL = { member: 'Team member', project: 'Project', task: 'Task', invoice: 'Money in', bill: 'Money out', entry: 'Income or cost', risk: 'Risk' };

  let api = null;          // { app, call, records, saved, toast, pilotId }
  let st = { messages: null, credits: null, enabled: true, sending: false, draft: '', open: null, alerts: [], checkedAt: null, loadingAlerts: false };
  let checkupAsked = false;

  function attach(a) {
    api = a;
    const app = a.app;
    if (!app) return;
    app.querySelector('.ws-ai-fab')?.remove();
    app.querySelector('.ws-ai-panel')?.remove();
    app.insertAdjacentHTML('beforeend', `<button type="button" class="ws-ai-fab" data-ai="open" aria-haspopup="dialog">${ICON.ask}<span>Ask</span></button>
      <div class="ws-ai-panel" id="ws-ai-panel" role="dialog" aria-modal="true" aria-labelledby="ws-ai-title" hidden></div>`);
    // A bell in the top bar, next to New.
    const top = app.querySelector('.ws-top');
    if (top && !top.querySelector('.ws-bell')) top.querySelector('.ws-new')?.insertAdjacentHTML('beforebegin', `<button type="button" class="ws-bell" data-ai="alerts" aria-label="Alerts">${ICON.bell}<span class="ws-bell-n" hidden></span></button>`);
    if (!app.dataset.aiWired) {
      app.dataset.aiWired = '1';
      app.addEventListener('click', onClick);
      app.addEventListener('keydown', e => { if (e.key === 'Escape' && st.open) close(); });
    }
    paintBadge();
    loadAlerts();
    if (st.open) paint();
    // Welcome the owner once, right after their workspace is ready.
    const k = `bl_ws_welcomed_${a.pilotId}`;
    try { if (!localStorage.getItem(k)) { localStorage.setItem(k, '1'); setTimeout(() => open('chat'), 400); } } catch { /* private mode */ }
  }

  async function loadAlerts() {
    if (st.loadingAlerts || !api) return;
    st.loadingAlerts = true;
    try {
      const r = await api.call('/api/assistant/alerts');
      st.alerts = r.alerts || []; st.checkedAt = r.checkedAt;
      paintBadge(); if (st.open === 'alerts') paint();
      if (r.checkupDue && !checkupAsked) {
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

  async function open(which) {
    st.open = which;
    paint();
    document.body.classList.add('ws-locked');
    if (which === 'chat' && !st.messages) {
      try { const r = await api.call('/api/assistant'); st.messages = r.messages; st.credits = r.credits; st.enabled = r.enabled; } catch (e) { if (!e.quiet) api.toast(e.message); }
      paint();
    }
    if (which === 'alerts') loadAlerts();
    setTimeout(() => (st.open === 'chat' ? panel()?.querySelector('#ws-ai-text') : panel()?.querySelector('.ws-ai-x'))?.focus(), 60);
  }
  function close() {
    st.open = null;
    const p = panel(); if (p) p.hidden = true;
    document.body.classList.remove('ws-locked');
    api?.app?.querySelector('.ws-ai-fab')?.focus();
  }
  const panel = () => api?.app?.querySelector('#ws-ai-panel');

  function paint() {
    const p = panel();
    if (!p) return;
    p.hidden = !st.open;
    if (!st.open) return;
    p.innerHTML = st.open === 'alerts' ? alertsView() : chatView();
    if (st.open === 'chat') {
      const th = p.querySelector('.ws-ai-thread'); if (th) th.scrollTop = th.scrollHeight;
      const ta = p.querySelector('#ws-ai-text');
      if (ta) { ta.value = st.draft; grow(ta); }
    }
  }

  function alertsView() {
    const list = st.alerts;
    return `<div class="ws-ai-box">
      <header class="ws-ai-head"><div><h2 id="ws-ai-title">Alerts</h2><p>${st.checkedAt ? `Weekly AI check-up: ${esc(new Date(st.checkedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }))}` : 'Checked every time you open your workspace'}</p></div><button type="button" class="ws-ai-x" data-ai="close" aria-label="Close">${ICON.close}</button></header>
      <div class="ws-ai-thread">${list.length ? `<ul class="ws-ai-alerts">${list.map((a, i) => `<li class="lvl-${a.level}"><span class="ws-chip ${a.level === 'bad' ? 'bad' : 'warn'}">${a.source === 'ai' ? 'AI check-up' : a.level === 'bad' ? 'Act now' : 'Watch'}</span>
          <b>${esc(a.title)}</b>${a.detail ? `<p>${esc(a.detail)}</p>` : ''}${a.next_step ? `<p class="ns"><span>Next step:</span> ${esc(a.next_step)}</p>` : ''}
          <div class="ws-ai-row">${a.link ? `<a class="ws-btn ghost small" href="${esc(a.link)}" data-ai="go">Open</a>` : ''}<button type="button" class="ws-btn ghost small" data-ai="ask-about" data-i="${i}">Ask about this</button></div></li>`).join('')}</ul>`
        : '<p class="ws-ai-empty">Nothing needs your attention right now. We check late payments, late or stuck tasks, risks that are happening, and bills due before money comes in.</p>'}</div>
    </div>`;
  }

  function chatView() {
    const c = st.credits;
    const out = c && c.left <= 0;
    const msgs = st.messages;
    return `<div class="ws-ai-box">
      <header class="ws-ai-head"><div><h2 id="ws-ai-title">Assistant</h2><p>${c ? `${c.left} of ${c.granted} messages left` : 'Loading…'}</p></div><button type="button" class="ws-ai-x" data-ai="close" aria-label="Close">${ICON.close}</button></header>
      <div class="ws-ai-thread" aria-live="polite">${msgs === null ? '<p class="ws-ai-empty">Opening…</p>' : msgs.map(m => `<div class="ws-ai-say ${m.role === 'user' ? 'me' : 'ai'}"><span class="vh">${m.role === 'user' ? 'You' : 'Assistant'}:</span>${esc(m.content).replace(/\n/g, '<br>')}
        ${(m.actions || []).length ? `<div class="ws-ai-acts">${m.actions.map((a, i) => `<div class="ws-ai-act ${a.state}"><span class="k">${esc(TYPE_LABEL[a.type] || a.type)}${a.op === 'update' ? ' · change' : ''}</span><span class="t">${esc(a.summary)}</span>
          ${a.state === 'new' ? `<span class="b"><button type="button" class="ws-btn primary small" data-ai="apply" data-k="${esc(m.key)}" data-i="${i}">${a.op === 'update' ? 'Save change' : 'Add'}</button><button type="button" class="ws-link" data-ai="dismiss" data-k="${esc(m.key)}" data-i="${i}">Skip</button></span>` : `<span class="s">${a.state === 'done' ? 'Saved' : 'Skipped'}</span>`}</div>`).join('')}</div>` : ''}</div>`).join('')}
        ${st.sending ? '<div class="ws-ai-say ai typing" role="status"><i></i><i></i><i></i><span class="vh">Thinking</span></div>' : ''}</div>
      <div class="ws-ai-foot">
        ${out ? `<div class="ws-ai-out"><p>You have used all ${c.granted} assistant messages.${c.requestedAt ? ' We have your request and will top you up soon.' : ''}</p>${c.requestedAt ? '' : '<button type="button" class="ws-btn primary" data-ai="more">Ask for more messages</button>'}</div>`
        : !st.enabled ? '<p class="ws-ai-note">The assistant is paused just now. Your workspace still works as usual.</p>'
        : `<form class="ws-ai-form" data-ai-form><label for="ws-ai-text" class="vh">Message the assistant</label><textarea id="ws-ai-text" rows="1" maxlength="2000" placeholder="Ask, or tell me what to add…" ${st.sending ? 'disabled' : ''}></textarea><button type="submit" class="ws-ai-send" aria-label="Send" ${st.sending ? 'disabled' : ''}>${ICON.send}</button></form>`}
        <p class="ws-ai-note">Each message uses one credit. To answer, your message and workspace records go to our AI provider. Nothing is saved until you tap Add.</p>
      </div>
    </div>`;
  }

  const grow = ta => { ta.style.height = 'auto'; ta.style.height = `${Math.min(ta.scrollHeight, 140)}px`; };

  async function send(text) {
    if (!text || st.sending) return;
    st.sending = true; st.draft = '';
    st.messages = [...(st.messages || []), { role: 'user', content: text, actions: [] }];
    paint();
    window.blLog?.('assistant_message', { n: (st.credits?.used || 0) + 1 });
    try {
      const r = await api.call('/api/assistant', { text });
      st.messages = r.messages; st.credits = r.credits;
    } catch (e) {
      st.messages = st.messages.slice(0, -1); st.draft = text;
      if (e.status === 402) st.credits = { ...(st.credits || {}), left: 0 };
      if (!e.quiet) api.toast(e.message);
    } finally { st.sending = false; paint(); panel()?.querySelector('#ws-ai-text')?.focus(); }
  }

  async function act(key, i, apply) {
    const m = st.messages.find(x => x.key === key); const a = m?.actions?.[i];
    if (!a || a.state !== 'new') return;
    if (apply) {
      try {
        const path = a.op === 'update' ? `/api/ws/r/${a.type}/${encodeURIComponent(a.id)}` : `/api/ws/r/${a.type}`;
        const { record } = await api.call(path, a.fields);
        api.saved(record);
        window.blLog?.('assistant_action_saved', { l: a.type });
      } catch (e) { if (!e.quiet) api.toast(e.message); return; }
    }
    a.state = apply ? 'done' : 'dismissed';
    paint();
    api.call('/api/assistant/action', { key, index: i, state: a.state }).catch(() => {});
    if (apply) loadAlerts();
  }

  async function onClick(e) {
    const t = e.target.closest('[data-ai]');
    if (!t) { if (e.target.classList?.contains('ws-ai-panel')) close(); return; }
    const k = t.dataset.ai;
    if (k === 'open') open('chat');
    else if (k === 'alerts') open('alerts');
    else if (k === 'close') close();
    else if (k === 'go') close();
    else if (k === 'ask-about') { const a = st.alerts[+t.dataset.i]; st.draft = a ? `About this alert: “${a.title}”. What should we do?` : ''; await open('chat'); }
    else if (k === 'apply') act(t.dataset.k, +t.dataset.i, true);
    else if (k === 'dismiss') act(t.dataset.k, +t.dataset.i, false);
    else if (k === 'more') {
      t.disabled = true;
      try { const r = await api.call('/api/assistant/credits/request', {}); st.credits = r.credits; api.toast('Request sent. We will top you up soon.'); window.blLog?.('assistant_credits_requested'); } catch (err) { if (!err.quiet) api.toast(err.message); }
      paint();
    }
  }
  document.addEventListener('submit', e => {
    if (!e.target.matches?.('[data-ai-form]')) return;
    e.preventDefault();
    send(e.target.querySelector('textarea').value.trim());
  });
  document.addEventListener('input', e => { if (e.target.id === 'ws-ai-text') { st.draft = e.target.value; grow(e.target); } });
  document.addEventListener('keydown', e => {
    if (e.target.id !== 'ws-ai-text' || e.key !== 'Enter' || e.isComposing) return;
    if (matchMedia('(hover: hover) and (pointer: fine)').matches && !e.shiftKey) { e.preventDefault(); send(e.target.value.trim()); }
  });

  // A new sign-in (another business) must not show the previous thread.
  function reset() { st = { messages: null, credits: null, enabled: true, sending: false, draft: '', open: null, alerts: [], checkedAt: null, loadingAlerts: false }; checkupAsked = false; document.body.classList.remove('ws-locked'); }
  window.BLAssistant = { attach, open, close, reset };
})();
