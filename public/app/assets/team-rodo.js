/* Rodo for teammates (23 Dec 2026; server/team-rodo.js). Their own chats under "▾", Rodo's
   suggestions as cards with Add (saved through /api/ws/made/r, as by hand) and "Add all". */
(() => {
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const st = { el: null, call: null, refresh: null, data: null, chat: '', menu: false, busy: false, err: '', draft: '' };
  const CHEV = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';
  const SEND = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>';
  const TICK = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>';
  const avatar = n => window.Voice ? Voice.avatar(n, 'idle') : '';

  async function load(chat) {
    st.data = await st.call(`/api/ws/team-rodo${chat !== undefined ? `?chat=${encodeURIComponent(chat)}` : ''}`);
    st.chat = st.data.chat || '';
    paint();
  }
  const values = r => Object.values(r.values || {}).filter(v => v !== '' && v !== null && v !== undefined).map(v => v === true ? 'Yes' : v === false ? 'No' : String(v)).slice(0, 4).join(' · ');
  // Rodo saves what he finds at once; this is the receipt: what went where, a few names, the rest counted.
  function recordsHtml(m) {
    const ok = m.records.filter(r => r.state === 'added'), bad = m.records.filter(r => r.state === 'failed' || r.state === 'open');
    const names = ok.slice(0, 3).map(r => esc(String(r.summary).split(': ').pop()));
    return ok.length || bad.length ? `<div class="tr-done">${ok.length ? `<p><span class="tr-state ok">${TICK}</span><b>${ok.length} added</b> <span>${names.join(', ')}${ok.length > 3 ? ` and ${ok.length - 3} more` : ''}</span></p>` : ''}${bad.length ? `<p class="tr-bad">${bad.length} couldn’t be saved.</p>` : ''}</div>` : '';
  }
  function paint() {
    if (!st.el?.isConnected) return;
    const d = st.data || {}, chats = d.chats || [], cur = chats.find(c => c.id === st.chat);
    const msgs = d.messages || [];
    st.el.innerHTML = `<div class="tr-bar"><div class="tr-chats"><button type="button" class="tr-chats-btn" data-tr="menu" aria-haspopup="menu" aria-expanded="${st.menu}"><span>${esc(cur?.title || 'New chat')}</span>${CHEV}</button>
        ${st.menu ? `<div class="tr-menu" role="menu"><button type="button" role="menuitem" data-tr="new">+ New chat</button>${chats.length ? `<p>Chats</p>${chats.map(c => `<button type="button" role="menuitem" data-tr="open" data-c="${esc(c.id)}"${c.id === st.chat ? ' aria-current="true"' : ''}>${esc(c.title || 'Chat')}</button>`).join('')}` : ''}</div>` : ''}</div></div>
      <div class="tr-thread" aria-live="polite">${msgs.length ? msgs.map(m => m.role === 'user' ? `<div class="tr-me"><p>${esc(m.content)}</p></div>` : `<div class="tr-rodo">${avatar(28)}<div><p>${esc(m.content)}</p>${m.records?.length ? recordsHtml(m) : ''}</div></div>`).join('')
        : `<div class="tr-hello">${avatar(56)}<h2>Hi ${esc(d.name || '')}, I’m BaseLattice.</h2><p>Ask me about your lists, or tell me what to add.</p>
          <div class="tr-chips"><button type="button" class="tr-chip" data-tr="ask" data-t="What’s in my lists?">What’s in my lists?</button><button type="button" class="tr-chip" data-tr="ask" data-t="What are my tasks today?">My tasks today</button><button type="button" class="tr-chip" data-hp-open="other">Ask ${esc(d.owner || 'the owner')}</button></div></div>`}
        ${st.busy ? `<div class="tr-rodo">${avatar(28)}<div><p class="tr-typing"><i></i><i></i><i></i></p></div></div>` : ''}
        ${st.err ? `<p class="tr-err" role="alert">${esc(st.err)} <button type="button" class="tr-link" data-hp-open="other">Ask ${esc(d.owner || 'the owner')}</button></p>` : ''}</div>
      <form class="tr-compose" data-tr-form><label class="vh" for="tr-text">Message BaseLattice</label><textarea id="tr-text" rows="1" maxlength="2000" placeholder="Ask BaseLattice, or say what to add…">${esc(st.draft)}</textarea><button type="submit" class="tr-send" aria-label="Send" ${st.busy ? 'disabled' : ''}>${SEND}</button></form>`;
    const th = st.el.querySelector('.tr-thread'); th.scrollTop = th.scrollHeight;
  }
  async function send(text) {
    text = String(text || '').trim();
    if (!text || st.busy) return;
    st.busy = true; st.err = ''; st.draft = '';
    st.data.messages = [...(st.data.messages || []), { role: 'user', content: text, records: [] }];
    paint();
    try { const r = await st.call('/api/ws/team-rodo', { text, chat: st.chat || 'new' }); st.data = { ...st.data, ...r }; st.chat = r.chat; }
    catch (e) { st.err = e.message; st.draft = text; }
    st.busy = false; paint();
    st.el.querySelector('#tr-text')?.focus();
  }
  async function add(key, list) {
    const m = st.data.messages.find(x => x.key === key);
    if (!m) return;
    let done = 0;
    for (const i of list) {
      const r = m.records[i];
      const save = () => st.call('/api/ws/made/r', { app: r.app, entity: r.entity, values: r.values });
      // A new module starts empty on its first record, as the Add button does (made.js).
      try { await save().catch(async e => { if (e.status !== 404) throw e; await st.call(`/api/ws/data/setup/${encodeURIComponent(r.app)}`, { mode: 'fresh' }); return save(); }); r.state = 'added'; done++; paint(); }
      catch (e) { st.err = e.message; break; }
    }
    const added = list.filter(i => m.records[i].state === 'added');
    if (added.length) await st.call('/api/ws/team-rodo/mark', { key, chat: st.chat, indices: added, state: 'added' }).catch(() => {});
    st.refresh?.(); paint();
    return done;
  }
  document.addEventListener('click', async ev => {
    const t = ev.target.closest('[data-tr]');
    if (!t || !st.el?.contains(t)) { if (st.menu && !ev.target.closest('.tr-chats')) { st.menu = false; paint(); } return; }
    const a = t.dataset.tr;
    if (a === 'menu') { st.menu = !st.menu; return paint(); }
    if (a === 'new') { st.menu = false; st.chat = ''; st.data.messages = []; st.err = ''; return paint(); }
    if (a === 'open') { st.menu = false; return load(t.dataset.c); }
    if (a === 'ask') return send(t.dataset.t);
    if (a === 'add') { t.disabled = true; return add(t.dataset.k, [Number(t.dataset.i)]); }
    if (a === 'all') { const m = st.data.messages.find(x => x.key === t.dataset.k); t.disabled = true; t.textContent = 'Adding…'; return add(t.dataset.k, m.records.map((r, i) => r.state === 'open' ? i : -1).filter(i => i >= 0)); }
    if (a === 'skip') { const m = st.data.messages.find(x => x.key === t.dataset.k); m.records[Number(t.dataset.i)].state = 'skipped'; paint(); st.call('/api/ws/team-rodo/mark', { key: m.key, chat: st.chat, index: Number(t.dataset.i), state: 'skipped' }).catch(() => {}); }
  });
  document.addEventListener('submit', ev => { if (!ev.target.matches?.('[data-tr-form]')) return; ev.preventDefault(); send(ev.target.querySelector('textarea').value); });
  document.addEventListener('keydown', ev => { if (ev.target.id === 'tr-text' && ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); send(ev.target.value); } });
  document.addEventListener('input', ev => { if (ev.target.id === 'tr-text') { st.draft = ev.target.value; ev.target.style.height = 'auto'; ev.target.style.height = `${Math.min(ev.target.scrollHeight, 160)}px`; } });

  window.BLTeamRodo = {
    mount(el, { call, refresh }) {
      if (!el) return;
      st.el = el; st.call = call; st.refresh = refresh; st.menu = false; st.err = '';
      el.innerHTML = '<p class="tr-loading">Opening BaseLattice…</p>';
      load(st.chat || undefined).catch(e => { el.innerHTML = `<p class="tr-err" role="alert">${esc(e.message)}</p>`; });
    },
  };
})();
