/* Admin space: Rodo (the home page). The admin is BaseLattice's first client, so it opens like a
   client's workspace: a chat with Rodo. It starts with cost (ADM-2) and what needs attention, built
   without AI. Rodo answers with cards made from real data. When he suggests a change it shows as an
   Allow / Deny card: nothing changes until Allow, and then the page calls the same admin endpoint a
   button would. He can also set up a new module of the admin's own (space-modules.js draws it).
   Server: server/admin-rodo.js. */
(() => {
  const S = { brief: null, messages: null, error: null, sending: false, draft: '' };
  const money = n => `$${Number(n || 0).toFixed(2)}`;
  const KIND = { text: 'Text', longtext: 'Long text', number: 'Number', money: 'Money', date: 'Date', email: 'Email', phone: 'Phone', url: 'Link', select: 'Choice', yesno: 'Yes / no' };
  const SUGGEST = ['What did we spend this month?', 'Who is onboarding now?', 'Any leads waiting?', 'How are my clients doing?', 'Add a module for suppliers'];
  const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; };

  /* ---------- cards ---------- */
  const card = (c, x) => {
    switch (x.type) {
      case 'cost': return `<a class="rc-card" href="#costs"><div class="rc-k">Cost this month</div>
        <div class="rc-big"><b class="mono">${money(x.total_usd)}</b><span class="sub">total</span><b class="mono">${money(x.ai_usd)}</b><span class="sub">AI</span></div>
        <div class="rc-rows">${x.sources.map(s => `<span>${c.esc(s.name)}</span><span class="mono">${money(s.usd)}</span>`).join('')}</div>
        <div class="sub">Onboarding today ${money(x.onboarding.usd)} of the ${money(x.onboarding.cap)} cap${x.onboarding.reached ? ' · <b>cap reached</b>' : ''}</div></a>`;
      case 'attention': return `<div class="rc-card"><div class="rc-k">Needs you</div>${x.items.length ? `<ul class="rc-list">${x.items.map(i => `<li><a href="${c.esc(i.href)}">${c.esc(i.label)}</a></li>`).join('')}</ul>` : '<p class="sub">Nothing waiting. All calm.</p>'}</div>`;
      case 'clients': return `<div class="rc-card"><div class="rc-k">Clients</div><ul class="rc-list">${x.clients.map(k => `<li><a href="#clients?record=${encodeURIComponent(k.id)}"><span>${c.esc(k.business)}</span><span class="sub">${c.esc(k.step)} · ${money(k.month_usd)}</span></a></li>`).join('') || '<li class="sub">No clients yet.</li>'}</ul></div>`;
      case 'client': return `<a class="rc-card" href="#clients?record=${encodeURIComponent(x.id)}"><div class="rc-k">Client</div><b>${c.esc(x.business)}</b>
        <div class="rc-steps">${x.steps.map(s => `<i class="${s.done ? 'on' : ''}" title="${c.esc(s.label)}"></i>`).join('')}<span class="sub">${c.esc(x.step)}</span></div>
        <div class="rc-rows"><span>Modules</span><span class="mono">${x.modules}</span><span>AI this month</span><span class="mono">${money(x.month_usd)}</span>${x.credits ? `<span>Messages left</span><span class="mono">${x.credits.left}</span>` : ''}</div>
        ${x.comment ? `<p class="sub">${c.esc(x.comment.headline)}</p>` : ''}</a>`;
      case 'live': return `<a class="rc-card" href="#live"><div class="rc-k">Onboarding</div>
        <div class="rc-big"><b class="mono">${x.now.length}</b><span class="sub">talking now</span><b class="mono">${x.started_today}</b><span class="sub">started today</span></div>
        ${x.now.length ? `<ul class="rc-list">${x.now.map(s => `<li><span>${c.esc(s.business || 'New business')}</span><span class="sub">${c.esc(s.step)}</span></li>`).join('')}</ul>` : ''}
        <div class="sub">Today ${money(x.onboarding.usd)} of the ${money(x.onboarding.cap)} cap</div></a>`;
      case 'leads': return `<div class="rc-card"><div class="rc-k">Leads waiting</div><ul class="rc-list">${x.leads.map(l => `<li><a href="#requests?record=${encodeURIComponent(l.id)}"><span>${c.esc(l.business || l.name)}</span><span class="sub">${c.esc(c.when(l.created_at))}</span></a></li>`).join('') || '<li class="sub">None waiting.</li>'}</ul></div>`;
      case 'modules': return `<div class="rc-card"><div class="rc-k">Your modules</div><ul class="rc-list">${x.modules.map(m => `<li><a href="#m-${encodeURIComponent(m.key)}"><span>${c.esc(m.name)}</span><span class="sub">${m.records} ${m.records === 1 ? 'record' : 'records'}</span></a></li>`).join('') || '<li class="sub">None yet.</li>'}</ul></div>`;
      case 'page': return `<a class="rc-card rc-go" href="${c.esc(x.href)}"><div class="rc-k">Go to</div><b>${c.esc(x.name)} →</b><span class="sub">${c.esc(x.note)}</span></a>`;
      default: return '';
    }
  };
  const STATUS = { done: 'Done', denied: 'Not done', failed: 'Did not work' };
  const actionCard = (c, a) => `<div class="rc-ask${a.status === 'pending' ? '' : ' decided'}" data-action="${c.esc(a.id)}">
      <div class="rc-k">${a.status === 'pending' ? 'Rodo asks to' : c.esc(STATUS[a.status] || a.status)}</div>
      <b>${c.esc(a.title)}</b><p class="sub">${c.esc(a.summary)}</p>
      ${a.module ? `<div class="rc-fields">${a.module.item.fields.map(f => `<span>${c.esc(f.label)}<small>${c.esc(KIND[f.type] || f.type)}${f.options?.length ? `: ${c.esc(f.options.join(', '))}` : ''}</small></span>`).join('')}</div>` : ''}
      ${a.status === 'pending' ? `<div class="rc-ask-btns"><button class="rc-allow" type="button" data-allow="${c.esc(a.id)}">Allow</button><button class="rc-deny" type="button" data-deny="${c.esc(a.id)}">Deny</button></div>` : ''}
      ${a.status === 'failed' && a.error ? `<p class="sub">${c.esc(a.error)}</p>` : ''}
      ${a.status === 'done' && a.kind === 'create_module' ? `<a class="linkbtn" href="#m-${encodeURIComponent(a.module.key)}">Open ${c.esc(a.module.name)}</a>` : ''}
    </div>`;
  const text = (c, t) => c.esc(t).split(/\n{2,}/).map(p => `<p>${p.replace(/\n/g, '<br>')}</p>`).join('');
  // ChatGPT-style replies (full width, no picture); WhatsApp-style bubbles for Meshal, with the time.
  const time = iso => iso ? `<time class="rc-time">${new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time>` : '';
  const rodoSays = (c, body, at) => `<div class="rc-msg rodo"><div class="rc-body">${body}${time(at)}</div></div>`;
  const message = (c, m) => m.role === 'me'
    ? `<div class="rc-msg me"><div class="rc-bubble">${text(c, m.text)}${time(m.at)}</div></div>`
    : rodoSays(c, `${text(c, m.text)}${m.cards?.length ? `<div class="rc-cards">${m.cards.map(x => card(c, x)).join('')}</div>` : ''}${(m.actions || []).map(a => actionCard(c, a)).join('')}`, m.at);

  function threadHtml(c) {
    const brief = S.brief ? `<div class="rc-cards">${S.brief.cards.map(x => card(c, x)).join('')}</div>` : '<p class="sub">Loading…</p>';
    const intro = rodoSays(c, `<p>${greeting()}, Meshal. Here is where things stand.</p>${brief}`);
    const list = (S.messages || []).map(m => message(c, m)).join('');
    const thinking = S.sending ? rodoSays(c, '<p class="rc-dots" aria-label="Rodo is thinking"><i></i><i></i><i></i></p>') : '';
    const err = S.error ? `<p class="msg err">${c.esc(S.error)}</p>` : '';
    const chips = S.messages && !S.messages.length && !S.sending ? `<div class="rc-chips">${SUGGEST.map(t => `<button type="button" data-say="${c.esc(t)}">${c.esc(t)}</button>`).join('')}</div>` : '';
    return intro + list + thinking + err + chips;
  }
  function paint(c, { scroll = true } = {}) {
    const n = c.$('rc-thread');
    if (!n) return;
    if (c.$('rc-state')) c.$('rc-state').textContent = S.sending ? 'typing…' : 'your assistant · asks before changing anything';
    if (c.$('rc-clear')) c.$('rc-clear').hidden = !S.messages?.length;
    n.innerHTML = threadHtml(c);
    bindThread(c);
    // Only the messages scroll; the header and the message box stay put.
    if (scroll) requestAnimationFrame(() => n.scrollTo({ top: n.scrollHeight, behavior: 'smooth' }));
  }

  async function load(c) {
    try {
      const [brief, chat] = await Promise.all([c.api('/api/admin/rodo/brief'), c.api('/api/admin/rodo/chat')]);
      S.brief = brief; S.messages = chat.messages; S.error = null;
    } catch (e) { S.error = `Could not load: ${e.message}`; S.messages ||= []; }
    paint(c);
  }
  async function send(c, raw) {
    const t = String(raw || '').trim();
    if (!t || S.sending) return;
    S.sending = true; S.error = null;
    (async () => { while (S.sending && S.rodo?.think) await S.rodo.think(1500); })();   // thinks until the answer comes
    S.messages.push({ id: 'tmp', role: 'me', text: t });
    S.draft = ''; const box = c.$('rc-input'); if (box) { box.value = ''; grow(box); }
    paint(c);
    try {
      const r = await c.api('/api/admin/rodo/chat', { text: t });
      S.messages = S.messages.filter(m => m.id !== 'tmp').concat(r.messages);
      setTimeout(() => S.rodo?.nod?.(), 900);
    } catch (e) {
      S.messages = S.messages.filter(m => m.id !== 'tmp');
      S.draft = t; if (c.$('rc-input')) c.$('rc-input').value = t;
      S.error = e.status === 401 ? 'Your session ended. Refresh the page to sign in again.' : e.message;
    }
    S.sending = false;
    paint(c);
    c.$('rc-input')?.focus();
  }
  const findAction = id => (S.messages || []).flatMap(m => m.actions || []).find(a => a.id === id);
  async function decide(c, id, allow, button) {
    const a = findAction(id);
    if (!a || a.status !== 'pending') return;
    await c.action(`rodo-${id}`, button.closest('.rc-ask'), async () => {
      let status = 'denied', error = '';
      if (allow) {
        try {
          const body = a.kind === 'create_module' ? { proposal: a.id } : a.request.body;
          await c.api(a.request.url, body, a.request.method);
          status = 'done';
        } catch (e) { if (e.status === 401) throw e; status = 'failed'; error = e.message; }
      }
      const r = await c.api(`/api/admin/rodo/actions/${encodeURIComponent(id)}`, { status, error });
      Object.assign(a, r.action);
      if (a.kind === 'create_module' && status === 'done') await c.refreshModules();
      if (a.kind === 'set_theme' && status === 'done') c.setTheme(a.request.body.theme);
      paint(c, { scroll: false });
      if (status === 'failed') throw new Error(error);
    }, allow ? 'Done.' : 'Left as it is.', allow ? 'Working…' : 'Saving…');
  }
  function bindThread(c) {
    const n = c.$('rc-thread');
    n.querySelectorAll('[data-allow]').forEach(b => b.addEventListener('click', () => decide(c, b.dataset.allow, true, b)));
    n.querySelectorAll('[data-deny]').forEach(b => b.addEventListener('click', () => decide(c, b.dataset.deny, false, b)));
    n.querySelectorAll('[data-say]').forEach(b => b.addEventListener('click', () => send(c, b.dataset.say)));
  }
  async function character(c) {
    S.rodo?.destroy(); S.rodo = null;
    if (typeof window.Rodo !== 'function') return;
    try {
      const o = S.live || (S.live = await c.rodoLive());
      const box = c.$('rc-char');
      if (!box || S.rodo) return;
      // Classic Rodo sits on the header's bottom line, legs hanging over the chat; the other characters stand.
      if (o.art === 'hd' && c.rodoSeat) S.rodo = c.rodoSeat(box, { color: o.color });
      else { box.innerHTML = ''; S.rodo = new window.Rodo(box, { art: o.art, picture: o.picture, color: o.color, width: 50, floor: false, rim: false, snow: false }); }
      S.rodo.popIn?.();
      if (!S.waved) { S.waved = true; setTimeout(() => S.rodo?.wave?.(), 700); }
    } catch { /* the still picture stays */ }
  }
  const grow = box => { box.style.height = 'auto'; box.style.height = `${Math.min(200, box.scrollHeight)}px`; };

  (window.ADMIN_SPACES ||= []).push({
    key: 'chat', label: 'Rodo', order: -10,
    leave: () => { S.rodo?.destroy(); S.rodo = null; },
    render: c => `<div class="rc">
      <div class="rc-top"><button class="rc-menu" type="button" id="rc-menu" aria-label="Menu"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>${c.menuDot() ? '<i class="menu-dot"></i>' : ''}</button><div class="rc-char" id="rc-char" aria-hidden="true"><img class="rc-av" src="${c.esc(S.avatar || '/admin/assets/rodo.webp')}" alt="" width="373" height="520"></div>
        <div class="rc-who"><b>Rodo</b><span id="rc-state">${S.sending ? 'typing…' : 'your assistant · asks before changing anything'}</span></div>
        <button class="rc-new" type="button" id="rc-clear"${S.messages?.length ? '' : ' hidden'}><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg><span>New chat</span></button></div>
      <div class="rc-thread" id="rc-thread" aria-live="polite">${threadHtml(c)}</div>
      <div class="rc-dock"><form class="rc-compose" id="rc-form"><label class="sr" for="rc-input">Message Rodo</label>
        <textarea id="rc-input" rows="1" maxlength="2000" placeholder="Ask Rodo, or tell him what to do">${c.esc(S.draft)}</textarea>
        <button type="submit" aria-label="Send"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7"/></svg></button>
      </form>
      <p class="rc-fine">Rodo can read everything here and can make mistakes. Check numbers that matter.</p></div></div>`,
    mount: c => {
      const box = c.$('rc-input');
      c.$('rc-menu').addEventListener('click', e => c.openMenu(e.currentTarget));
      if (c.menuDot() && !c.$('rc-menu').querySelector('.menu-dot')) c.$('rc-menu').insertAdjacentHTML('beforeend', '<i class="menu-dot"></i>');
      c.$('rc-form').addEventListener('submit', e => { e.preventDefault(); send(c, box.value); });
      box.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(c, box.value); } });
      box.addEventListener('input', () => { S.draft = box.value; grow(box); });
      c.$('rc-clear').addEventListener('click', () => c.action('rodo-clear', c.$('rc-clear'), async () => { S.messages = (await c.api('/api/admin/rodo/clear', {})).messages; paint(c); c.$('rc-clear').hidden = true; }, 'New chat started.'));
      bindThread(c);
      // His character in the header: the live Rodo clients see now (Rodo's look). He blinks, follows
      // the pointer, waves hello, thinks while answering and nods when he replies.
      character(c);
      if (!S.messages) load(c); else c.api('/api/admin/rodo/brief').then(b => { S.brief = b; paint(c, { scroll: false }); }).catch(() => {});
    },
  });
})();
