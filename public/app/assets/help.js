/* A way out of every dead end (23 Dec 2026; server/help.js).
   - "Tell the team": a sheet the owner opens from a module page ("Not right?"), an error or Settings.
     The page, the module and the last chat messages go with it. A teammate asks the owner instead.
   - Errors from the server show "Ask Rodo" and "Tell the team" (or "Ask <owner>" for a teammate).
   - Rodo's first message in the chat (workspace.js today, S03 25 Dec 2026) has teammates' asks with a one-tap answer;
     the owner's requests are under Being set up in Modules (S05). Messages from Rodo is gone (S02).
   - After a module has records: "Does <module> work the way you need?" Yes / Not yet, on the module's page and, for
     one module at a time, in Rodo's first message (its card names the module in data-key and data-name). */
(() => {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const st = { data: null, loading: null, lastError: null };
  const ws = () => document.querySelector('#pilot-view.ws');
  const staff = () => !!document.querySelector('.ws-app[data-staff="1"], .ws[data-staff="1"]');
  const owner = () => st.data?.ownerFirst || 'the owner';
  const Owner = () => { const o = owner(); return o[0].toUpperCase() + o.slice(1); };
  const route = () => (location.hash.slice(1).split('?')[0] || 'now');
  const moduleKey = () => (location.hash.match(/[?&]m=([^&]+)/) || [])[1] || '';
  const pageNow = () => ({ route: location.hash.slice(1, 61) || 'now', label: (document.getElementById('ws-title')?.textContent || '').trim().slice(0, 80) });
  const ref = () => `E-${Date.now().toString(36).slice(-6).toUpperCase()}`;
  const ICON = {
    check: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
    life: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/><path d="M5.6 5.6l3.6 3.6M14.8 14.8l3.6 3.6M18.4 5.6l-3.6 3.6M9.2 14.8l-3.6 3.6"/></svg>',
    close: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
  };

  async function call(path, body) {
    const r = await fetch(path, { method: body === undefined ? 'GET' : 'POST', credentials: 'same-origin', cache: 'no-store', headers: body === undefined ? {} : { 'Content-Type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
    const data = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(data.error || 'That did not send. Please try again.'), { status: r.status });
    return data;
  }
  function load() {
    if (!ws()) return Promise.resolve(null);
    st.loading ||= call('/api/ws/help').then(d => { st.data = d; return d; }).catch(() => (st.data ||= { failed: true })).finally(() => { st.loading = null; decorate(); window.BLAssistant?.repaint?.(); });
    return st.loading;
  }

  /* ---------- the sheet ---------- */
  const ABOUTS = [['module', 'A module isn’t right'], ['error', 'Something went wrong'], ['access', 'I can’t open something'], ['other', 'Something else']];
  function open(opts = {}) {
    close();
    const mine = staff(), about = opts.about || (moduleKey() ? 'module' : 'other');
    const mod = opts.module ?? moduleKey(), page = opts.page || pageNow();
    const el = document.createElement('div');
    el.className = 'hp';
    el.innerHTML = `<div class="hp-scrim" data-hp-close></div>
      <form class="hp-sheet" role="dialog" aria-modal="true" aria-labelledby="hp-title" novalidate>
        <button type="button" class="hp-x" data-hp-close aria-label="Close">${ICON.close}</button>
        <h2 id="hp-title">${mine ? `Ask ${esc(owner())}` : 'Tell the team'}</h2>
        <p class="hp-lede">${mine ? `${esc(Owner())} sees it in their chat with BaseLattice.` : 'A person replies within one working day.'}</p>
        <input type="hidden" name="about" value="${esc(about)}">
        <label class="vh" for="hp-text">What do you need?</label>
        <textarea id="hp-text" rows="4" maxlength="800" placeholder="What isn’t right?">${esc(opts.text || '')}</textarea>
        <p class="hp-err" role="alert" hidden></p>
        <button type="submit" class="hp-send">${mine ? `Send to ${esc(owner())}` : 'Send to the team'}</button>
      </form>`;
    document.body.appendChild(el);
    const form = el.querySelector('form');
    form.addEventListener('submit', async ev => {
      ev.preventDefault();
      const btn = form.querySelector('.hp-send'), err = form.querySelector('.hp-err');
      btn.disabled = true; btn.textContent = 'Sending…'; err.hidden = true;
      try {
        const res = await call('/api/ws/help', { about: form.about.value, text: form.querySelector('#hp-text').value, module: mod, page, error: opts.error || '', ref: opts.ref || '' });
        st.data = { ...st.data, ...res };
        form.innerHTML = `<div class="hp-done"><span class="hp-tick">${ICON.check}</span><h2 id="hp-title">${res.sent === 'owner' ? `${esc(Owner())} has it` : 'The team has it'}</h2>
          <p>${res.sent === 'owner' ? `You’ll hear back here. If ${esc(owner())} can’t sort it within a day, the BaseLattice team takes over.` : `Someone looks at it within one working day. BaseLattice tells you in the chat when it’s fixed.`}</p>
          ${res.request?.ref ? `<p class="hp-ref">Reference ${esc(res.request.ref)}</p>` : ''}<button type="button" class="hp-send" data-hp-close>Done</button></div>`;
        window.BLAssistant?.refresh?.();
      } catch (e) { err.textContent = e.message; err.hidden = false; btn.disabled = false; btn.textContent = mine ? `Send to ${owner()}` : 'Send to the team'; }
    });
    el.addEventListener('click', ev => { if (ev.target.closest('[data-hp-close]')) close(); });
    el.addEventListener('keydown', ev => { if (ev.key === 'Escape') close(); });
    setTimeout(() => el.querySelector('#hp-text')?.focus(), 30);
  }
  function close() { document.querySelector('.hp')?.remove(); }

  /* ---------- errors: a way out on every one ---------- */
  function noteError(message, status, path) {
    if (!status || status === 401 || status === 409 || status === 429 || (status < 500 && status !== 403)) return;
    if (/^\/api\/ws\/help/.test(path || '')) return;
    st.lastError = { message: String(message || ''), status, at: Date.now(), ref: ref() };
  }
  function errorActions(message) {
    const e = st.lastError;
    if (!e || Date.now() - e.at > 4000 || e.message !== String(message)) return '';
    const mine = staff();
    return `<span class="hp-toast-acts">${mine ? '' : '<button type="button" data-hp-rodo>Ask BaseLattice</button>'}<button type="button" data-hp-err>${mine ? `Ask ${esc(owner())}` : 'Tell the team'}</button><small>Ref ${esc(e.ref)}</small></span>`;
  }

  /* ---------- Messages from Rodo ---------- */
  const TONE = { recorded: 'new', reviewing: 'work', accepted: 'work', live: 'ok', declined: 'muted' };
  const when = s => { const d = new Date(s); return isNaN(d) ? '' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }); };
  function messagesHtml() {
    const d = st.data;
    if (!d || staff()) return '';
    const asks = d.asks || [], reqs = (d.requests || []).filter(r => r.status !== 'live' || Date.now() - Date.parse(r.at) < 7 * 864e5);
    const ASK = { access: 'can’t open a page', signin: 'can’t sign in', module: 'says a module isn’t right', error: 'hit a problem', other: 'asks for help' };
    return `${asks.length ? `<section class="hp-msgs" aria-label="From your team"><h3>From your team</h3>${asks.map(a => `<article class="hp-msg">
        <p><b>${esc(a.name || 'A teammate')}</b> ${ASK[a.about] || ASK.other}${a.page?.label ? ` on ${esc(a.page.label)}` : ''}.</p>${a.text && a.about !== 'signin' ? `<p class="hp-q">“${esc(a.text)}”</p>` : ''}
        <div class="hp-acts">${a.about === 'signin' || a.about === 'access' ? `<a class="hp-btn" href="#team" data-hp-go>${a.about === 'signin' ? 'Send a new invitation' : 'Change their role'}</a>` : ''}<button type="button" class="hp-btn ghost" data-hp-ask="${esc(a.id)}" data-do="done">Done</button><button type="button" class="hp-link" data-hp-ask="${esc(a.id)}" data-do="team" title="If you leave it, it goes to the team after a day">Pass to the team</button></div></article>`).join('')}</section>` : ''}
      ${reqs.length ? `<section class="hp-msgs" aria-label="Your requests to the team"><h3>You asked the team</h3>${reqs.map(r => `<article class="hp-msg hp-req">
        <div class="hp-req-top"><span class="hp-state ${TONE[r.status] || 'new'}">${esc(r.label)}</span><small>${esc(r.ref)} · ${esc(when(r.at))}</small></div>
        <p>${esc(r.title)}</p>${r.reply ? `<p class="hp-q">The team: ${esc(r.reply)}</p>` : ''}
        <ol class="hp-steps" aria-label="Progress">${['Received', 'Looking at it', 'Fixed'].map((s, i) => `<li class="${i <= ({ recorded: 0, reviewing: 1, accepted: 1, live: 2, declined: 2 }[r.status] ?? 0) ? 'on' : ''}">${s}</li>`).join('')}</ol></article>`).join('')}</section>` : ''}`;
  }
  const count = () => (st.data && !staff() ? (st.data.asks || []).length : 0);

  /* ---------- module page: "Not right?" and "Does it work?" ---------- */
  function decorate() {
    const root = ws();
    if (!root) return;
    const e = st.lastError;
    if (e && Date.now() - e.at < 4000) root.querySelectorAll('[role="alert"]:not([hidden])').forEach(n => { if (!n.querySelector('.hp-toast-acts') && n.textContent.trim() === e.message) { n.insertAdjacentHTML('beforeend', errorActions(e.message)); n.classList.add('hp-inline-err'); } });
    const host = root.querySelector('.mf-more-menu');
    const key = moduleKey();
    if (host && key && route() === 'made' && !host.querySelector('[data-hp-open]')) {
      host.insertAdjacentHTML('beforeend', `<button type="button" class="mf-pill hp-pill" data-hp-open="module">${ICON.life}${staff() ? `Ask ${esc(owner())}` : 'Not right?'}</button>`);
    }
    const verdict = st.data?.verdicts?.[key];
    const used = root.querySelector('.mf-rows tbody tr, .mf-list .mf-row, .mf-cardlist > *');
    const name = (document.getElementById('ws-title')?.textContent || 'this module').trim();
    if (key && route() === 'made' && st.data && !staff() && used && (!verdict || verdict.good === null || (verdict.good === false && verdict.no < 2)) && !root.querySelector('.hp-verdict') && !sessionStorage.getItem(`hp-v-${key}`)) {
      const at = root.querySelector('.mf-cards-wrap') || root.querySelector('.mf-head');
      at?.insertAdjacentHTML('afterend', `<div class="hp-verdict" role="group" aria-label="Your verdict"><p class="hp-magic"><span class="mg-ico" aria-hidden="true"></span><span class="hp-magic-t">Does ${esc(name)} work the way you need?</span></p><div><button type="button" class="hp-btn" data-hp-verdict="yes">Yes</button><button type="button" class="hp-btn ghost" data-hp-verdict="no">Not yet</button><button type="button" class="hp-v-x" data-hp-verdict="later" aria-label="Ask me later">${ICON.close}</button></div></div>`);
    }
  }

  async function verdict(good, el) {
    const key = el?.dataset.key || moduleKey(), name = el?.dataset.name || (document.getElementById('ws-title')?.textContent || 'This module').trim();
    if (good === 'later') { sessionStorage.setItem(`hp-v-${key}`, '1'); el.remove(); return; }
    el.innerHTML = '<p>Saving…</p>';
    try {
      const r = await call(`/api/ws/help/verdict/${encodeURIComponent(key)}`, { good: good === 'yes' });
      st.data.verdicts = { ...(st.data.verdicts || {}), [key]: { good: r.good, no: r.no } };
      try { localStorage.setItem('hp-v-day', new Date().toDateString()); } catch { /* fine */ } // Attention asks about one module a day
      if (r.good) { el.innerHTML = `<p>${ICON.check} Thank you. BaseLattice keeps it as it is.</p>`; setTimeout(() => { el.remove(); window.BLAssistant?.repaint?.(); }, 2500); return; }
      if (r.toTeam) { el.innerHTML = `<p>Sorry it still isn’t right. It’s being set up (${esc(r.request?.ref || '')}), and BaseLattice tells you in the chat when it’s fixed.</p>`; window.BLAssistant?.refresh?.(); return; }
      el.remove();
      (window.BLAssistant?.compose || window.BLAssistant?.bar)?.(`${name} isn’t what I need yet: `);
    } catch (e) { el.innerHTML = `<p>${esc(e.message)}</p>`; }
  }

  document.addEventListener('click', async ev => {
    const t = ev.target.closest('[data-hp-open],[data-hp-err],[data-hp-rodo],[data-hp-ask],[data-hp-verdict],[data-hp-go]');
    if (!t) return;
    if (t.matches('[data-hp-open]')) { ev.preventDefault(); return open({ about: t.dataset.hpOpen || undefined }); }
    if (t.matches('[data-hp-err]')) { const e = st.lastError || {}; document.getElementById('pilot-toast')?.setAttribute('hidden', ''); return open({ about: staff() ? 'access' : 'error', error: e.message, ref: e.ref }); }
    if (t.matches('[data-hp-rodo]')) { const e = st.lastError || {}; document.getElementById('pilot-toast')?.setAttribute('hidden', ''); return window.BLAssistant?.bar?.(`This didn’t work: “${e.message || ''}”. What can I do?`); }
    if (t.matches('[data-hp-go]')) { window.BLAssistant?.close?.(); return; }
    if (t.matches('[data-hp-verdict]')) return verdict(t.dataset.hpVerdict, t.closest('.hp-verdict, .rd-tc-verdict'));
    if (t.matches('[data-hp-ask]')) {
      t.disabled = true;
      try { st.data = { ...st.data, ...(await call(`/api/ws/help/ask/${encodeURIComponent(t.dataset.hpAsk)}`, { do: t.dataset.do })) }; } catch (e) { t.disabled = false; t.textContent = e.message; }
      window.BLAssistant?.repaint?.(); window.BLAssistant?.refresh?.();
    }
  });
  window.addEventListener('hashchange', () => setTimeout(decorate, 60));
  let tick = 0;
  new MutationObserver(() => { if (tick) return; tick = requestAnimationFrame(() => { tick = 0; if (!ws()) { st.data = null; return; } if (!st.data && !st.loading) load(); else decorate(); }); }).observe(document.body, { childList: true, subtree: true });

  window.BLHelp = { open, close, load, noteError, errorActions, messagesHtml, count, decorate, state: () => st.data };
})();
