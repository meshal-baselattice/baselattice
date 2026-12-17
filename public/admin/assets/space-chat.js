/* Admin space: Rodo (the home page). The admin is BaseLattice's first client, so it opens like a
   client's workspace: a chat with Rodo. It starts with cost (ADM-2) and what needs attention, built
   without AI. Rodo answers with cards made from real data. When he suggests a change it shows as an
   Allow / Deny card: nothing changes until Allow, and then the page calls the same admin endpoint a
   button would. He can also set up a new module of the admin's own (space-modules.js draws it).
   Server: server/admin-rodo.js. */
(() => {
  const S = { brief: null, messages: null, error: null, sending: false, draft: '', pic: null, seen: {} };
  const money = n => `$${Number(n || 0).toFixed(2)}`;
  const KIND = { text: 'Text', longtext: 'Long text', number: 'Number', money: 'Money', date: 'Date', email: 'Email', phone: 'Phone', url: 'Link', select: 'Choice', yesno: 'Yes / no' };
  const SUGGEST = ['What did we spend this month?', 'Who is onboarding now?', 'Any leads waiting?', 'How are my clients doing?', 'Add a module for suppliers'];
  // Under his name: "typing…" while he answers; otherwise the long line on wide screens, a short one on phones.
  const state = () => S.sending ? 'typing…' : '<span class="rc-long">your assistant · asks before changing anything</span><span class="rc-short">your assistant</span>';
  const greeting = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; };

  /* ---------- cards ---------- */
  const day = iso => { const d = new Date(iso); return Number.isNaN(+d) ? '' : d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }); };
  const STATE = { added: 'Added', preview: 'In preview', needs_team: 'Needs the team', yours: 'Waiting for you', approved: 'Approved', declined: 'Declined' };
  const card = (c, x) => {
    switch (x.type) {
      case 'cost': return `<a class="rc-card" href="#costs"><div class="rc-k">Cost this month</div>
        <div class="rc-big"><b class="mono">${money(x.total_usd)}</b><span class="sub">total</span><b class="mono">${money(x.ai_usd)}</b><span class="sub">AI</span></div>
        <div class="rc-rows">${x.sources.map(s => `<span>${c.esc(s.name)}</span><span class="mono">${money(s.usd)}</span>`).join('')}</div>
        <div class="sub">Onboarding today ${money(x.onboarding.usd)} of the ${money(x.onboarding.cap)} cap${x.onboarding.reached ? ' · <b>cap reached</b>' : ''}</div></a>`;
      case 'attention': return `<div class="rc-card"><div class="rc-k">Needs you</div>${x.items.length ? `<ul class="rc-list">${x.items.map(i => `<li>${i.say ? `<button type="button" class="rc-linkish" data-say="${c.esc(i.say)}">${c.esc(i.label)}</button>` : `<a href="${c.esc(i.href)}">${c.esc(i.label)}</a>`}</li>`).join('')}</ul>` : '<p class="sub">Nothing waiting. All calm.</p>'}</div>`;
      // What clients asked for in their workspaces: requests waiting for Meshal's answer first, then
      // modules added for them, with anything that is not possible yet and why.
      case 'client_requests': {
        const go = id => `#clients?record=${encodeURIComponent(id)}`;
        const groups = [];
        for (const m of x.modules) { let g = groups.find(k => k.id === m.client_id); if (!g) groups.push(g = { id: m.client_id, business: m.business, items: [] }); g.items.push(m); }
        const wait = x.waiting.map(r => `<li><a href="${go(r.client_id)}"><span class="rc-cl-main"><span class="rc-cl-name"><b>${c.esc(r.title)}</b><i class="rc-chip wait">${r.status === 'reviewing' ? 'Reviewing' : 'New'}</i></span><span class="sub">${c.esc(r.business)}${r.details ? ` · ${c.esc(r.details.slice(0, 120))}` : ''}</span></span><time>${day(r.at)}</time></a></li>`).join('');
        const mods = groups.map(g => `<div class="rc-cl"><a class="rc-cl-who" href="${go(g.id)}">${c.esc(g.business)}</a><ul class="rc-list">${g.items.map(m => `<li><a href="${go(g.id)}"><span class="rc-cl-main"><span class="rc-cl-name">${c.esc(m.name)}<i class="rc-chip${m.state === 'yours' ? ' wait' : ''}">${c.esc(STATE[m.state] || m.label)}</i></span>${m.not_possible.length ? `<span class="sub">Not built yet: ${m.not_possible.map(n => c.esc(n.what)).join(' · ')}</span>` : ''}</span><time>${day(m.at)}</time></a></li>`).join('')}</ul></div>`).join('');
        return `<div class="rc-card rc-wide"><div class="rc-k">From clients</div>
          ${wait ? `<p class="rc-sub-k">Waiting for your answer</p><ul class="rc-list">${wait}</ul>` : ''}
          ${mods ? `<p class="rc-sub-k">Modules they asked for</p>${mods}` : ''}
          ${!wait && !mods ? '<p class="sub">Nothing from clients in the last 30 days.</p>' : ''}</div>`;
      }
      // What is waiting for the team; "ready now" once every part of it can be added without a developer.
      case 'builds': return `<div class="rc-card rc-wide"><div class="rc-k">Waiting to be built</div><ul class="rc-list">${x.builds.map(b => `<li><span><b>${c.esc(b.title)}</b>${b.ready_now ? ' <span class="rc-tag">ready now</span>' : ''}<br><span class="sub">${b.needs.map(n => `${c.esc(n.what || n.name)} (${c.esc(n.readiness === 'ready' ? 'ready now' : n.readiness === 'setup' ? 'needs setting up' : n.readiness === 'admin' ? 'built for clients' : 'not built yet')})`).join(' · ')}</span></span><time>${day(b.at)}</time></li>`).join('') || '<li class="sub">Nothing waiting.</li>'}</ul></div>`;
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
  const STATUS = { done: 'Done', denied: 'Not done', failed: 'Did not work', skipped: 'Not chosen' };
  // Options (a.group) come in a set of up to three: one Choose each, picking one sets the others aside.
  // The fields and the PDF show on the first option only, so the set stays short.
  const actionCard = (c, a) => `<div class="rc-ask${a.status === 'pending' ? '' : ' decided'}${a.group ? ' rc-opt' : ''}" data-action="${c.esc(a.id)}">
      <div class="rc-k">${a.status === 'pending' ? (a.group ? `Option ${a.option}` : 'Rodo asks to') : c.esc(STATUS[a.status] || a.status)}</div>
      <b>${c.esc(a.title)}</b><p class="sub">${c.esc(a.summary)}</p>
      ${a.module && (a.option || 1) === 1 ? `<div class="rc-fields">${a.module.item.fields.map(f => `<span>${c.esc(f.label)}<small>${c.esc(KIND[f.type] || f.type)}${f.options?.length ? `: ${c.esc(f.options.join(', '))}` : ''}</small></span>`).join('')}${a.module.item.document ? `<span>${c.esc(a.module.item.document.name)}<small>PDF</small></span>` : ''}</div>` : ''}
      ${a.status === 'pending' ? `<div class="rc-ask-btns"><button class="rc-allow" type="button" data-allow="${c.esc(a.id)}">${a.group ? 'Choose this' : 'Allow'}</button>${a.group ? '' : `<button class="rc-deny" type="button" data-deny="${c.esc(a.id)}">Deny</button>`}</div>` : ''}
      ${a.status === 'failed' && a.error ? `<p class="sub">${c.esc(a.error)}</p>` : ''}
      ${a.status === 'done' && a.kind === 'create_module' ? `<a class="linkbtn" href="#m-${encodeURIComponent(a.module.key)}">Open ${c.esc(a.module.name)}</a>` : ''}
      ${a.status === 'done' && a.build_id ? '<p class="sub">Sent to the team as a build request.</p>' : ''}
    </div>`;
  const text = (c, t) => c.esc(t).split(/\n{2,}/).map(p => `<p>${p.replace(/\n/g, '<br>')}</p>`).join('');
  // ChatGPT-style replies (full width, no picture); WhatsApp-style bubbles for Meshal, with the time.
  const time = iso => iso ? `<time class="rc-time">${new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time>` : '';
  const rodoSays = (c, body, at) => `<div class="rc-msg rodo"><div class="rc-body">${body}${time(at)}</div></div>`;
  // A picture Meshal sent: shown while this page is open; after that only its name (the server keeps no copy).
  const picture = (c, m) => !m.picture ? '' : S.seen[m.id] ? `<img class="rc-shot" src="${S.seen[m.id]}" alt="${c.esc(m.picture.name)}">` : `<div class="rc-shot-name">Picture: ${c.esc(m.picture.name)}</div>`;
  const message = (c, m) => m.role === 'me'
    ? `<div class="rc-msg me"><div class="rc-bubble">${picture(c, m)}${text(c, m.text)}${time(m.at)}</div></div>`
    : rodoSays(c, `${text(c, m.text)}${m.cards?.length ? `<div class="rc-cards">${m.cards.map(x => card(c, x)).join('')}</div>` : ''}${(m.actions || []).map(a => actionCard(c, a)).join('')}`, m.at);

  function threadHtml(c) {
    // Home: a clean start like ChatGPT. A greeting, "What can I help with?", the What's new card, ideas.
    if (c.home && S.messages && !S.messages.length && !S.sending) {
      const err = S.error ? `<p class="msg err">${c.esc(S.error)}</p>` : '';
      return `<div class="rc-hello"><h1>${greeting()}, Meshal</h1><p>What can I help with?</p></div>${err}`;
    }
    if (c.home && !S.messages) return '<p class="sub rc-wait">Loading…</p>';
    const brief = S.brief ? `<div class="rc-cards">${S.brief.cards.map(x => card(c, x)).join('')}</div>` : '<p class="sub">Loading…</p>';
    const intro = c.home ? '' : rodoSays(c, `<p>${greeting()}, Meshal. Here is where things stand.</p>${brief}`);
    const list = (S.messages || []).map(m => message(c, m)).join('');
    const thinking = S.sending ? rodoSays(c, '<p class="rc-dots" aria-label="Rodo is thinking"><i></i><i></i><i></i></p>') : '';
    const err = S.error ? `<p class="msg err">${c.esc(S.error)}</p>` : '';
    const chips = S.messages && !S.messages.length && !S.sending ? `<div class="rc-chips">${SUGGEST.map(t => `<button type="button" data-say="${c.esc(t)}">${c.esc(t)}</button>`).join('')}</div>` : '';
    return intro + list + thinking + err + chips;
  }
  function paint(c, { scroll = true } = {}) {
    const n = c.$('rc-thread');
    if (!n) return;
    if (c.$('rc-state')) c.$('rc-state').innerHTML = state();
    if (c.$('rc-clear')) c.$('rc-clear').hidden = !S.messages?.length;
    const keep = n.scrollTop;
    n.innerHTML = threadHtml(c);
    if (!scroll) n.scrollTop = keep;   // a decision repaints in place, it does not jump to the top
    bindThread(c);
    paintBelow(c);
    if (c.$('rc-title')) c.$('rc-title').textContent = title();
    c.onPaint?.();
    // Only the messages scroll; the header and the message box stay put.
    if (scroll) requestAnimationFrame(() => n.scrollTo({ top: n.scrollHeight, behavior: 'smooth' }));
  }
  // Home, first screen: the box sits in the middle, with ideas (each with its own icon) and What's new under it.
  const IDEAS = [['costs', '#16a34a'], ['people', '#2563eb'], ['requests', '#0891b2'], ['clients', '#7c3aed'], ['box', '#d97706']];
  const homeEmpty = c => c.home && S.messages && !S.messages.length && !S.sending;
  const belowHtml = c => !homeEmpty(c) ? '' : `<ul class="rc-ideas">${SUGGEST.map((t, i) => `<li><button type="button" data-say="${c.esc(t)}" style="--ic:${IDEAS[i % IDEAS.length][1]}">${c.icon(IDEAS[i % IDEAS.length][0])}<span>${c.esc(t)}</span></button></li>`).join('')}</ul>${c.homeExtra?.() || ''}`;
  function paintBelow(c) {
    const b = c.$('rc-below'); if (!b) return;
    b.innerHTML = belowHtml(c);
    b.closest('.rc').classList.toggle('rc-empty', homeEmpty(c));
    b.querySelectorAll('[data-say]').forEach(x => x.addEventListener('click', () => send(c, x.dataset.say)));
  }
  // Home repaints only the start screen's What's new card (the chat itself is left alone).
  // The chat's name: its first message, like ChatGPT. Rodo's state for his card: Thinking, Listening, Ready.
  const title = () => { const t = (S.messages || []).find(m => m.role === 'me' && m.text)?.text || ''; return t ? (t.length > 48 ? `${t.slice(0, 46).trim()}…` : t) : 'New conversation'; };
  const status = () => S.sending ? 'Thinking' : rec ? 'Listening' : 'Ready';
  async function openChat(c, id) { stopTalk(); S.messages = (await c.api(`/api/admin/rodo/chats/${encodeURIComponent(id)}/open`, {})).messages; S.error = null; paint(c); }
  async function newChat(c) { stopTalk(); S.messages = (await c.api('/api/admin/rodo/clear', {})).messages; S.error = null; paint(c); }
  const repaintHome = c => { if (c.home && S.messages && !S.messages.length && !S.sending) paint(c, { scroll: false }); };

  async function load(c) {
    try {
      const [brief, chat] = await Promise.all([c.api('/api/admin/rodo/brief'), c.api('/api/admin/rodo/chat')]);
      S.brief = brief; S.messages = chat.messages; S.error = null;
    } catch (e) { S.error = `Could not load: ${e.message}`; S.messages ||= []; }
    paint(c);
  }
  async function send(c, raw) {
    const t = String(raw || '').trim(), pic = S.pic;
    if ((!t && !pic) || S.sending) return;
    S.sending = true; S.error = null;
    (async () => { while (S.sending && S.rodo?.think) await S.rodo.think(1500); })();   // thinks until the answer comes
    if (pic) S.seen.tmp = pic.url;
    S.messages.push({ id: 'tmp', role: 'me', text: t, ...(pic ? { picture: { name: pic.name } } : {}) });
    S.draft = ''; const box = c.$('rc-input'); if (box) { box.value = ''; grow(box); }
    setPic(c, null);
    paint(c);
    try {
      const r = await c.api('/api/admin/rodo/chat', { text: t, ...(pic ? { picture: { name: pic.name, mediaType: pic.mediaType, data: pic.data } } : {}) });
      if (pic && r.messages[0]) S.seen[r.messages[0].id] = pic.url;
      S.messages = S.messages.filter(m => m.id !== 'tmp').concat(r.messages);
      setTimeout(() => S.rodo?.nod?.(), 900);
    } catch (e) {
      S.messages = S.messages.filter(m => m.id !== 'tmp');
      if (pic) setPic(c, pic);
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
          const body = ['create_module', 'build_request'].includes(a.kind) ? { proposal: a.id } : a.request.body;
          const result = await c.api(a.request.url, body, a.request.method);
          status = 'done';
          // An invite made from the chat: show its code and ways to send it, as the New client button does.
          if (['invite_lead', 'invite_email'].includes(a.kind)) { c.inviteSheet?.(result, a.request.body.label, ''); c.reload?.(); }
        } catch (e) { if (e.status === 401) throw e; status = 'failed'; error = e.message; }
      }
      const r = await c.api(`/api/admin/rodo/actions/${encodeURIComponent(id)}`, { status, error });
      Object.assign(a, r.action);
      // A chosen option sets the others aside on the server; show that too.
      if (a.group && status === 'done') S.messages = (await c.api('/api/admin/rodo/chat')).messages;
      if (a.kind === 'create_module' && status === 'done') await c.refreshModules();
      paint(c, { scroll: false });
      if (status === 'failed') throw new Error(error);
    }, allow ? (a.kind === 'build_request' ? 'Sent to the team.' : 'Done.') : 'Left as it is.', allow ? 'Working…' : 'Saving…');
  }
  function bindThread(c) {
    const n = c.$('rc-thread');
    n.querySelectorAll('[data-allow]').forEach(b => b.addEventListener('click', () => decide(c, b.dataset.allow, true, b)));
    n.querySelectorAll('[data-deny]').forEach(b => b.addEventListener('click', () => decide(c, b.dataset.deny, false, b)));
    n.querySelectorAll('[data-say]').forEach(b => b.addEventListener('click', () => send(c, b.dataset.say)));
  }
  async function character(c) {
    S.rodo?.destroy(); S.rodo = null;
    // The new Rodo (the plush bunny, as in the iPhone app) is a still picture: no animated character here.
    return;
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

  /* Past chats (the clock at the top right): a sheet listing earlier chats, newest first. Opening one
     brings it back as the current chat; the chat you were in is kept in the list. */
  async function pastChats(c, trigger) {
    const sheet = list => `<div class="adm-dialog-head"><h2 id="dialog-title">Past chats</h2><button class="btn sm ghost" id="close" type="button">Close</button></div>
      ${list.length ? `<ul class="rc-past">${list.map(p => `<li><button type="button" class="rc-past-open" data-open="${c.esc(p.id)}"><b>${c.esc(p.title)}</b><span class="sub">${c.esc(c.when(p.at))} · ${p.count} ${p.count === 1 ? 'message' : 'messages'}</span></button>
        <button type="button" class="rc-past-del" data-del="${c.esc(p.id)}" aria-label="Delete this chat"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg></button></li>`).join('')}</ul>`
        : '<p class="sub">No past chats yet. When you start a new chat, the one you were in is kept here.</p>'}`;
    let list;
    try { list = (await c.api('/api/admin/rodo/chats')).chats; } catch (e) { c.notice(e.message, 'error'); return; }
    const dlg = c.openDialog(sheet(list), trigger);
    const bind = () => {
      dlg.querySelectorAll('[data-open]').forEach(b => b.addEventListener('click', () => c.action('rodo-open', b, async () => {
        stopTalk();
        S.messages = (await c.api(`/api/admin/rodo/chats/${encodeURIComponent(b.dataset.open)}/open`, {})).messages;
        S.error = null; c.closeDialog(); paint(c);
      }, '', 'Opening…')));
      dlg.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', () => c.action('rodo-del', b, async () => {
        list = (await c.api(`/api/admin/rodo/chats/${encodeURIComponent(b.dataset.del)}`, undefined, 'DELETE')).chats;
        dlg.innerHTML = sheet(list); c.$('close')?.addEventListener('click', c.closeDialog); bind();
      }, 'Chat deleted.', 'Deleting…')));
    };
    bind();
  }

  /* Talk instead of typing: the browser's own speech-to-text (Safari and Chrome) fills the message box
     as you speak; nothing is sent until you tap send. No AI cost. Where the browser can't do it (or the
     page is not https), the mic says why instead. */
  /* ---------- pictures: paste (Ctrl/Cmd+V), drop, or the picture button ----------
     The browser shrinks the picture to at most 1600 px on its long side as a JPEG, so a screenshot
     stays well under the server's limit and costs fewer AI tokens. One picture per message. */
  const PIC_SIDE = 1600, PIC_MAX = 1400000;
  async function shrink(file) {
    const img = await createImageBitmap(file);
    const k = Math.min(1, PIC_SIDE / Math.max(img.width, img.height)), w = Math.round(img.width * k), h = Math.round(img.height * k);
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, w, h); g.drawImage(img, 0, 0, w, h); img.close?.();
    for (const q of [.88, .75, .6]) { const url = cv.toDataURL('image/jpeg', q); const data = url.slice(url.indexOf(',') + 1); if (data.length <= PIC_MAX) return { url, data, mediaType: 'image/jpeg' }; }
    throw new Error('That picture is too large. Try a smaller screenshot.');
  }
  async function takePic(c, file) {
    if (!file || !/^image\//.test(file.type)) { c.notice('Rodo can read pictures only: paste a screenshot or a photo.', 'error'); return; }
    try { const p = await shrink(file); setPic(c, { ...p, name: file.name && file.name !== 'image.png' ? file.name : `screenshot-${new Date().toTimeString().slice(0, 5).replace(':', '')}.jpg` }); }
    catch (e) { c.notice(e.message || 'That picture could not be read.', 'error'); }
  }
  function setPic(c, pic) {
    S.pic = pic;
    const box = c.$('rc-pic'); if (!box) return;
    box.hidden = !pic;
    box.innerHTML = pic ? `<img src="${pic.url}" alt=""><span>${c.esc(pic.name)}</span><button type="button" id="rc-pic-x" aria-label="Remove the picture" title="Remove">×</button>` : '';
    c.$('rc-pic-x')?.addEventListener('click', () => { setPic(c, null); c.$('rc-input')?.focus(); });
  }
  const firstPic = list => [...(list || [])].map(i => i.getAsFile ? (i.kind === 'file' ? i.getAsFile() : null) : i).find(f => f && /^image\//.test(f.type));

  const SR = window.isSecureContext !== false && (window.SpeechRecognition || window.webkitSpeechRecognition) || null;
  let rec = null;
  // Stopping drops any words still on their way, so a sent message never comes back into the box.
  function stopTalk() { const r = rec; rec = null; if (!r) return; r.off?.(); try { r.stop(); } catch { /* already stopped */ } }
  function talk(c) {
    if (rec) { stopTalk(); return; }
    const box = c.$('rc-input'), mic = c.$('rc-mic');
    if (!box || !mic) return;
    if (!SR) {
      c.notice(window.isSecureContext === false ? 'Voice works only on a secure (https) link, like admin-test.baselattice.com. Type here for now.' : 'This browser can’t turn speech into text. Use Safari or Chrome, or type.', 'error');
      return;
    }
    const r = new SR(); rec = r;
    r.lang = navigator.language || 'en-GB'; r.interimResults = true; r.continuous = true;
    const before = box.value.trim() ? `${box.value.trim()} ` : '';
    const hint = box.placeholder;
    const on = yes => { setTimeout(() => c.onPaint?.()); mic.classList.toggle('on', yes); mic.setAttribute('aria-pressed', String(yes)); mic.setAttribute('aria-label', yes ? 'Stop talking' : 'Talk'); box.placeholder = yes ? 'Listening… tap the mic to stop' : hint; };
    r.off = () => on(false);
    r.onresult = e => {
      if (rec !== r) return;
      let said = '';
      for (const x of e.results) said += x[0].transcript;
      box.value = before + said.trim(); S.draft = box.value; grow(box);
    };
    r.onerror = e => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') c.notice('Allow the microphone for this site to talk to Rodo.', 'error');
      else if (e.error !== 'no-speech' && e.error !== 'aborted') c.notice('Could not hear that. Try again, or type.', 'error');
    };
    r.onend = () => { if (rec === r) { rec = null; on(false); } };
    try { r.start(); on(true); } catch { rec = null; on(false); }
  }

  (window.ADMIN_SPACES ||= []).push({
    key: 'chat', label: 'Rodo', order: -10, repaintHome, title, status, openChat, newChat, suggestions: SUGGEST, say: (c, t) => send(c, t),
    leave: () => { S.rodo?.destroy(); S.rodo = null; stopTalk(); },
    render: c => `<div class="rc${c.home ? ' rc-home' : ''}">
      <div class="rc-top">${c.panel || c.home ? '' : `<button class="rc-menu" type="button" id="rc-menu" aria-label="Menu"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M4 7h16M4 12h16M4 17h16"/></svg>${c.menuDot() ? '<i class="menu-dot"></i>' : ''}</button>`}<div class="rc-char" id="rc-char" aria-hidden="true">${c.home ? '<img class="rc-body-pic" src="/admin/assets/rodo-bunny.webp" alt="Rodo" width="373" height="520">' : '<img class="rc-av" src="/admin/assets/rodo-bunny-fab.png" alt="" width="192" height="192">'}</div>
        <div class="rc-who"><b>Rodo</b><span id="rc-state">${state()}</span></div>
        <div class="rc-acts"><button class="rc-ico" type="button" id="rc-past" aria-label="Past chats" title="Past chats"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg></button>
        <button class="rc-ico" type="button" id="rc-clear" aria-label="New chat" title="New chat"${S.messages?.length ? '' : ' hidden'}><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3a9 9 0 0 0-7.8 13.5L3 21l4.6-1.2A9 9 0 1 0 12 3zM12 8.5v7M8.5 12h7"/></svg></button>${c.panel ? '<button class="rc-ico" type="button" id="rc-close" aria-label="Close Rodo" title="Close"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button>' : ''}</div></div>
      ${c.home ? `<div class="rc-head"><h1 id="rc-title">${c.esc(title())}</h1><p>Talking with Rodo · he asks before changing anything</p></div>` : ''}
      <div class="rc-thread" id="rc-thread" aria-live="polite">${threadHtml(c)}</div>
      <div class="rc-dock"><div class="rc-pic" id="rc-pic" hidden></div><form class="rc-compose" id="rc-form"><label class="sr" for="rc-input">Message Rodo</label>
        <textarea id="rc-input" rows="1" maxlength="2000" placeholder="Ask Rodo anything">${c.esc(S.draft)}</textarea>
        <button class="rc-mic rc-attach" type="button" id="rc-attach" aria-label="Add a picture" title="Add a picture (or paste one with Ctrl+V)"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M21 16l-5-5-8 8"/></svg></button><input type="file" id="rc-file" accept="image/*" hidden>
        ${`<button class="rc-mic" type="button" id="rc-mic" aria-label="Talk" aria-pressed="false" title="Talk: your browser turns what you say into text"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/></svg></button>`}
        <button type="submit" aria-label="Send"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7"/></svg></button>
      </form>
      <p class="rc-fine">Rodo can read everything here and can make mistakes. Check numbers that matter.</p></div>${c.home ? '<div class="rc-below" id="rc-below"></div>' : ''}</div>`,
    mount: c => {
      const box = c.$('rc-input');
      if (c.panel) c.$('rc-close').addEventListener('click', () => c.closePanel());
      else if (!c.home) {
        c.$('rc-menu').addEventListener('click', e => c.openMenu(e.currentTarget));
        if (c.menuDot() && !c.$('rc-menu').querySelector('.menu-dot')) c.$('rc-menu').insertAdjacentHTML('beforeend', '<i class="menu-dot"></i>');
      }
      c.$('rc-form').addEventListener('submit', e => { e.preventDefault(); send(c, box.value); });
      box.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(c, box.value); } });
      box.addEventListener('input', () => { S.draft = box.value; grow(box); });
      c.$('rc-clear').addEventListener('click', () => c.action('rodo-clear', c.$('rc-clear'), async () => { stopTalk(); S.messages = (await c.api('/api/admin/rodo/clear', {})).messages; paint(c); c.$('rc-clear').hidden = true; }, 'New chat started. The last one is in past chats.'));
      c.$('rc-past').addEventListener('click', e => pastChats(c, e.currentTarget));
      c.$('rc-mic')?.addEventListener('click', () => talk(c));
      // Pictures: paste anywhere in the chat, drop one on it, or pick one with the picture button.
      const root = box.closest('.rc');
      root.addEventListener('paste', e => { const f = firstPic(e.clipboardData?.items) || firstPic(e.clipboardData?.files); if (f) { e.preventDefault(); takePic(c, f); } });
      root.addEventListener('dragover', e => { if ([...(e.dataTransfer?.types || [])].includes('Files')) { e.preventDefault(); root.classList.add('rc-drop'); } });
      root.addEventListener('dragleave', e => { if (!root.contains(e.relatedTarget)) root.classList.remove('rc-drop'); });
      root.addEventListener('drop', e => { root.classList.remove('rc-drop'); const f = firstPic(e.dataTransfer?.files); if (f) { e.preventDefault(); takePic(c, f); } });
      c.$('rc-attach').addEventListener('click', () => c.$('rc-file').click());
      c.$('rc-file').addEventListener('change', e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) takePic(c, f); });
      if (S.pic) setPic(c, S.pic);
      c.$('rc-form').addEventListener('submit', stopTalk, true);
      bindThread(c);
      paintBelow(c);
      // His character in the header: the live Rodo clients see now (Rodo's look). He blinks, follows
      // the pointer, waves hello, thinks while answering and nods when he replies.
      character(c);
      // c.ask: a question to send as soon as the chat is ready ("Ask Rodo how it went" on a client).
      if (!S.messages) load(c).then(() => { if (c.ask) send(c, c.ask); });
      else if (c.ask) send(c, c.ask);
      if (S.messages) c.api('/api/admin/rodo/brief').then(b => { S.brief = b; paint(c, { scroll: false }); }).catch(() => {});
    },
  });
})();
