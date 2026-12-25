/* Connectors (SPEC 5h, 24 Dec 2026): where customers reach the business, in the menu between Rodo and Modules.
   #connectors lists WhatsApp and Instagram, and more connectors to ask the team for. #connectors?c=<kind> is one
   connector in three steps: 1 link it to Rodo's modules, 2 the automation flow of each linked module (Rodo checks a
   message, then steps from a closed list), 3 the auto replies (off, a draft for the owner, or sent by itself).
   Owner only. Everything is saved by the server, which checks it against the live modules; nothing is sent until the
   team has connected the number. Loaded before workspace.js, which calls window.BLConnectors.page(api) and
   after(main, api). Everything is escaped. */
(() => {
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const q = () => new URLSearchParams(location.hash.split('?')[1] || '');
  const ICON = {
    whatsapp: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 0 1-13.5 7.8L3 21l1.2-4.5A9 9 0 1 1 21 12z"/></svg>',
    instagram: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><path d="M17.5 6.5h.01"/></svg>',
  };
  const STATUS = { off: ['Not connected', ''], requested: ['BaseLattice is connecting it', 'wait'], connected: ['Connected', 'good'] };
  const MODES = [['off', 'Off'], ['draft', 'Draft for me'], ['auto', 'Send by itself']];
  const DO = [['add', 'Make a record in'], ['reply', 'Reply to the customer'], ['notify', 'Tell someone']];
  const FIELDS = [['name', 'Name'], ['number', 'Number'], ['items', 'Items'], ['total', 'Total'], ['business', 'Business name']];
  const SAMPLE = { name: 'Fatima', number: 'KO-0142', items: 'chicken biriyani for 20', total: 'AED 0.00', business: '' };
  const STEPS = [['link', 'Link to modules'], ['flow', 'Automation flow'], ['reply', 'Auto reply'], ['messages', 'Messages']];

  let A = null, V = null, loading = false, err = '', busy = '';
  // What the owner is changing, kept until Save: per connector and step.
  const draft = { kind: '', modules: null, flows: {}, replies: null, replyKind: 'order', number: '' };

  async function load() {
    loading = true;
    try { V = await A.call('/api/ws/connectors'); err = ''; } catch (e) { err = e.message; }
    loading = false; A.draw();
  }
  const act = async (label, fn) => { busy = label; A.draw(); try { await fn(); } catch (e) { if (!e.quiet) A.toast(e.message); } busy = ''; A.draw(); };
  const conn = kind => V?.connectors.find(c => c.kind === kind);
  const modName = key => V?.modules.find(m => m.key === key)?.name || key;
  const chip = status => { const [label, tone] = STATUS[status] || STATUS.off; return `<span class="cn-chip ${tone}">${esc(label)}</span>`; };
  const resetDraft = kind => { Object.assign(draft, { kind, modules: null, flows: {}, replies: null, number: '' }); };

  /* ---------- Connect by themselves: a short guide first, then Meta's own window (25 Dec 2026) ---------- */
  const G = { whatsapp: { app: '' }, instagram: { type: '', allowed: false } };
  const steps = list => `<ol class="cn-howto">${list.map(t => `<li>${t}</li>`).join('')}</ol>`;
  const choice = (name, value, label, hint, on) => `<label class="cn-choice${on ? ' on' : ''}"><input type="radio" name="${name}" data-cn="g-${name}" value="${value}" ${on ? 'checked' : ''}><span><b>${esc(label)}</b>${hint ? `<small>${esc(hint)}</small>` : ''}</span></label>`;

  function fallback(c) {
    // BaseLattice's Meta app is not set up yet: the request flow, in plain words.
    return c.status === 'requested'
      ? '<p class="cn-note">BaseLattice is connecting it for you and tells you in the chat. You can set up the flow meanwhile.</p>'
      : `<p class="cn-note">Connecting it here yourself opens soon. Meanwhile BaseLattice can connect it for you.</p>
        <div class="cn-connect"><label><span class="vh">Your ${esc(c.name)} number or account</span><input type="text" data-cn="number" value="${esc(draft.number)}" placeholder="${c.kind === 'whatsapp' ? '+971 …' : '@youraccount'}" maxlength="40"></label><button type="button" class="ws-btn" data-cn="connect" ${busy ? 'disabled' : ''}>${busy === 'connect' ? 'Asking…' : 'Ask BaseLattice to connect'}</button></div>`;
  }

  function whatsappGuide(c) {
    const g = G.whatsapp, ready = V.meta?.whatsapp?.ready;
    const ask = `<fieldset class="cn-choices"><legend>Which WhatsApp do you use for your business?</legend>
      ${choice('wa', 'business', 'WhatsApp Business', 'The icon has a “B”', g.app === 'business')}
      ${choice('wa', 'normal', 'Normal WhatsApp', 'The green app most people use', g.app === 'normal')}
      ${choice('wa', 'unsure', 'I’m not sure', '', g.app === 'unsure')}</fieldset>`;
    let next = '';
    if (g.app === 'unsure') next = `<div class="cn-guide-box"><p>Open WhatsApp on your business phone. If its icon has a <b>“B”</b> and Settings shows <b>Business tools</b>, it is WhatsApp Business. If not, it is normal WhatsApp.</p></div>`;
    if (g.app === 'normal') next = `<div class="cn-guide-box"><h4>Move to WhatsApp Business: free, and you keep your number and chats</h4>
      ${steps(['In WhatsApp, back up your chats: <b>Settings › Chats › Chat backup › Back up</b>.',
        'Install the free <b>WhatsApp Business</b> app: <a href="https://apps.apple.com/app/whatsapp-business/id1386412706" target="_blank" rel="noopener">App Store</a> or <a href="https://play.google.com/store/apps/details?id=com.whatsapp.w4b" target="_blank" rel="noopener">Google Play</a>.',
        'Open it and tap <b>Agree and continue</b>. It finds your number: choose <b>Use this number</b>, and your chats move across.',
        'Add your business name and opening hours. That’s it.'])}
      <button type="button" class="ws-btn" data-cn="g-wa-done">Done, I’m on WhatsApp Business</button></div>`;
    if (g.app === 'business') next = `<div class="cn-guide-box"><h4>Ready to connect</h4>
      ${steps(['Update WhatsApp Business to the latest version (App Store or Google Play › WhatsApp Business › Update).',
        'Keep your phone close: you approve the connection inside the app.',
        'Tap <b>Connect WhatsApp</b>. In Meta’s window, sign in with Facebook (or make a free business account there), choose your business, then choose <b>Connect your existing WhatsApp Business app</b> and follow the steps on your phone.'])}
      ${ready ? `<button type="button" class="ws-btn primary" data-cn="wa-connect" ${busy ? 'disabled' : ''}>${busy === 'wa' ? 'Connecting…' : 'Connect WhatsApp'}</button>
        <p class="cn-note">You keep using WhatsApp Business on your phone as before. Rodo reads and replies beside you.</p>` : fallback(c)}</div>`;
    return `<div class="cn-guide">${ask}${next}</div>`;
  }

  function instagramGuide(c) {
    const g = G.instagram, ready = V.meta?.instagram?.ready;
    const ask = `<fieldset class="cn-choices"><legend>What type is your Instagram account?</legend>
      ${choice('ig', 'business', 'Business', '', g.type === 'business')}
      ${choice('ig', 'creator', 'Creator', '', g.type === 'creator')}
      ${choice('ig', 'personal', 'Personal', '', g.type === 'personal')}
      ${choice('ig', 'unsure', 'I’m not sure', '', g.type === 'unsure')}</fieldset>`;
    let next = '';
    if (g.type === 'unsure') next = `<div class="cn-guide-box"><p>In Instagram, open your profile, tap <b>☰</b>, then <b>Account type and tools</b>. If you see <b>Switch to professional account</b>, your account is personal. Otherwise it says Business or Creator.</p></div>`;
    if (g.type === 'personal') next = `<div class="cn-guide-box"><h4>Switch to a Business account: free, and you keep your followers and posts</h4>
      ${steps(['In Instagram, open your profile and tap <b>☰</b>.', 'Tap <b>Account type and tools › Switch to professional account</b>.', 'Choose the category that fits your business, then choose <b>Business</b>.', 'Nothing is lost: your followers, posts and messages stay.'])}
      <button type="button" class="ws-btn" data-cn="g-ig-done">Done, it’s a Business account</button></div>`;
    if (g.type === 'business' || g.type === 'creator') next = `<div class="cn-guide-box"><h4>One setting, then connect</h4>
      ${steps(['In Instagram: <b>☰ › Messages and story replies › Message controls</b>.', 'Under <b>Connected tools</b>, turn on <b>Allow access to messages</b>.'])}
      <label class="cn-check"><input type="checkbox" data-cn="g-ig-allowed" ${g.allowed ? 'checked' : ''}> I turned it on</label>
      ${ready ? `<button type="button" class="ws-btn primary" data-cn="ig-connect" ${busy || !g.allowed ? 'disabled' : ''}>${busy === 'ig' ? 'Opening Instagram…' : 'Connect Instagram'}</button>
        <p class="cn-note">Instagram asks you to sign in and tap Allow, then brings you back here.</p>` : fallback(c)}</div>`;
    return `<div class="cn-guide">${ask}${next}</div>`;
  }

  function connected(c) {
    return `<div class="cn-linked"><p><b>${esc(c.account || c.name)}</b>${c.account_name && c.account_name !== c.account ? ` · ${esc(c.account_name)}` : ''}</p>
      ${c.practice ? '<p class="cn-note">Practice connection on this computer: nothing reaches Meta. Try a customer message under Messages.</p>' : `<p class="cn-note">To check it works, send a message to ${c.kind === 'whatsapp' ? 'your WhatsApp Business number from another phone' : 'your Instagram from another account'}. It shows under Messages.</p>`}
      <button type="button" class="ws-link" data-cn="disconnect" ${busy ? 'disabled' : ''}>${busy === 'disconnect' ? 'Disconnecting…' : 'Disconnect'}</button></div>`;
  }

  /* Facebook's JS SDK, loaded only when the owner taps Connect WhatsApp. */
  function loadFb(appId, version) {
    return new Promise((ok, no) => {
      if (window.FB) return ok(window.FB);
      window.fbAsyncInit = () => { window.FB.init({ appId, autoLogAppEvents: true, xfbml: false, version }); ok(window.FB); };
      const s = document.createElement('script');
      s.src = 'https://connect.facebook.net/en_US/sdk.js'; s.async = true; s.defer = true; s.crossOrigin = 'anonymous';
      s.onerror = () => no(new Error('Meta’s window could not open. Check your connection, or allow facebook.com if a blocker is on.'));
      document.head.appendChild(s);
    });
  }

  async function connectWhatsApp() {
    const m = V.meta;
    if (m.practice) { V = await A.call('/api/ws/connectors/whatsapp/signup', { code: 'practice', coexist: true }); A.toast('Connected for practice. Nothing reaches Meta from this computer.'); return; }
    const FB = await loadFb(m.whatsapp.appId, m.whatsapp.version);
    let session = null;
    const onMsg = e => {
      try { if (!/(^|\.)facebook\.com$/.test(new URL(e.origin).hostname)) return; } catch { return; }
      try { const d = typeof e.data === 'string' ? JSON.parse(e.data) : e.data; if (d?.type === 'WA_EMBEDDED_SIGNUP') session = d; } catch { /* not ours */ }
    };
    window.addEventListener('message', onMsg);
    const code = await new Promise(resolve => FB.login(r => resolve(r?.authResponse?.code || ''), {
      config_id: m.whatsapp.configId, response_type: 'code', override_default_response_type: true,
      extras: { setup: {}, featureType: 'whatsapp_business_app_onboarding', sessionInfoVersion: '3' } }));
    if (!session) await new Promise(r => setTimeout(r, 800));
    window.removeEventListener('message', onMsg);
    if (session?.event === 'ERROR') throw new Error(`Meta stopped it: ${session.data?.error_message || 'please try again'}.`);
    if (!code || session?.event === 'CANCEL') throw new Error('The Meta window closed before the end. Tap Connect WhatsApp again and go through every step.');
    V = await A.call('/api/ws/connectors/whatsapp/signup', { code, waba_id: session?.data?.waba_id || '', phone_number_id: session?.data?.phone_number_id || '', coexist: session?.event !== 'FINISH' });
    A.toast('WhatsApp is connected. Send it a message from another phone to see Rodo at work.');
  }

  /* ---------- Messages: what came in and what Rodo did ---------- */
  const M = { list: null, loading: false, err: '', edits: {}, tryText: '', tried: null };
  async function loadMessages() {
    M.loading = true;
    try { M.list = (await A.call('/api/ws/connectors/messages')).messages; M.err = ''; } catch (e) { M.err = e.message; }
    M.loading = false; A.draw();
  }
  const when = iso => { try { return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(iso)); } catch { return ''; } };

  function messagesStep(c) {
    if (!M.list && !M.loading && !M.err) setTimeout(loadMessages);
    const mine = (M.list || []).filter(m => m.kind === c.kind);
    const practice = V.meta?.practice && c.status === 'connected' ? `<div class="cn-try"><label for="cn-pretend" class="cn-label">Pretend a customer wrote (practice)</label>
      <div class="cn-try-row"><input id="cn-pretend" type="text" data-cn="pretend" maxlength="500" placeholder="Hi, I want chicken biriyani for 20 people on Friday"><button type="button" class="ws-btn" data-cn="pretend-go" ${busy ? 'disabled' : ''}>${busy === 'pretend' ? 'Sending…' : 'Send'}</button></div></div>` : '';
    const rows = mine.map(m => `<li class="cn-msg">
      <div class="cn-msg-top"><b>${esc(m.name || m.from)}</b>${m.practice ? ' <span class="cn-chip">Practice</span>' : ''}<span class="cn-msg-when">${esc(when(m.at))}</span></div>
      <p class="cn-bubble in">${esc(m.text)}</p>
      ${m.status !== 'done' ? '<p class="cn-note">Rodo is reading it…</p>' : `<div class="cn-msg-rodo">${m.module ? `<span class="cn-chip good">${esc(m.module.name)}</span>` : ''}${m.lines.map(l => `<p>${esc(l)}</p>`).join('')}</div>`}
      ${m.replies.map((r, i) => r.sent ? `<p class="cn-bubble out">${esc(r.text)}<small>Sent</small></p>` : `<div class="cn-draft"><label class="cn-label" for="cn-d-${esc(m.key)}-${i}">Reply drafted for you${r.error ? `: ${esc(r.error)}` : ''}</label>
        <textarea id="cn-d-${esc(m.key)}-${i}" class="cn-box" rows="2" maxlength="1000" data-cn="draft-text" data-k="${esc(m.key)}" data-i="${i}">${esc(M.edits[`${m.key}:${i}`] ?? r.text)}</textarea>
        <div class="cn-actions"><button type="button" class="ws-btn primary small" data-cn="draft-send" data-k="${esc(m.key)}" data-i="${i}" ${busy ? 'disabled' : ''}>${busy === `send:${m.key}:${i}` ? 'Sending…' : 'Send'}</button><button type="button" class="ws-link" data-cn="draft-drop" data-k="${esc(m.key)}" data-i="${i}">Discard</button></div></div>`).join('')}
    </li>`).join('');
    return `<section class="cn-panel"><div class="cn-flow-head"><h3>Messages</h3><button type="button" class="ws-link" data-cn="msgs-reload">${M.loading ? 'Loading…' : 'Refresh'}</button></div>
      ${practice}
      ${M.err ? `<p class="cn-note" role="alert">${esc(M.err)}</p>` : ''}
      ${M.list && !mine.length ? `<p class="cn-note">${c.status === 'connected' ? 'No messages yet. When a customer writes, it shows here with what Rodo did.' : `Messages show here once ${esc(c.name)} is connected.`}</p>` : ''}
      <ul class="cn-msgs">${rows}</ul></section>`;
  }

  /* Try a message in the flow step: what Rodo would do, nothing saved or sent. */
  function tryBox(c) {
    const t = M.tried;
    return `<div class="cn-try"><label for="cn-try" class="cn-label">Try a message</label>
      <div class="cn-try-row"><input id="cn-try" type="text" data-cn="try" maxlength="500" value="${esc(M.tryText)}" placeholder="What a customer might write"><button type="button" class="ws-btn" data-cn="try-go" ${busy ? 'disabled' : ''}>${busy === 'try' ? 'Checking…' : 'Try'}</button></div>
      ${t ? `<div class="cn-msg-rodo">${t.lines.length ? t.lines.map(l => `<p>${esc(l)}</p>`).join('') : '<p>Rodo would only keep the message.</p>'}${t.replies.map(r => `<p class="cn-bubble out">${esc(r.text)}</p>`).join('')}<p class="cn-note">Only a try: nothing was saved or sent.</p></div>` : ''}</div>`;
  }

  function list() {
    return `<div class="cn">
      <p class="ws-lede">Where your customers reach you. Connect once, then link it to your Rodo modules.</p>
      <div class="cn-grid">${V.connectors.map(c => `<a class="cn-card" href="#connectors?c=${esc(c.kind)}">
        <span class="cn-card-top"><span class="cn-icon ${esc(c.kind)}">${ICON[c.kind] || ''}</span>${chip(c.status)}</span>
        <span class="cn-name">${esc(c.name)}</span>
        <span class="cn-about">${c.modules.length ? `Linked to ${esc(c.modules.map(modName).join(', '))}` : esc(c.about)}</span>
        <span class="cn-open">${c.modules.length ? 'Open' : 'Set up'} ›</span></a>`).join('')}</div>
      <section class="cn-more"><h2>+ Add more connectors</h2>
        <div class="cn-more-grid">${V.more.map(m => `<div class="cn-more-card"><span class="cn-name">${esc(m.name)}</span><span class="cn-about">${esc(m.about)}</span>
          ${m.asked ? '<span class="cn-asked">Asked. BaseLattice will tell you in the chat.</span>' : `<button type="button" class="ws-btn small" data-cn="more" data-k="${esc(m.kind)}" ${busy ? 'disabled' : ''}>${busy === `more:${m.kind}` ? 'Asking…' : 'Ask BaseLattice'}</button>`}</div>`).join('')}</div>
        <p class="cn-note">Something else? <button type="button" class="ws-link" data-cn="ask">Ask Rodo</button></p>
      </section>
    </div>`;
  }

  function header(c) {
    const back = q().get('error');
    return `<div class="cn-head"><a class="cn-back" href="#connectors">‹ Connectors</a>
      <div class="cn-head-row"><span class="cn-icon ${esc(c.kind)}">${ICON[c.kind] || ''}</span><div class="cn-head-text"><h2>${esc(c.name)}</h2><span class="cn-about">${esc(c.needs)}</span></div>${chip(c.status)}</div>
      ${back ? `<p class="cn-note" role="alert">${esc(back)}</p>` : ''}
      ${c.status === 'connected' ? connected(c) : c.kind === 'whatsapp' ? whatsappGuide(c) : instagramGuide(c)}</div>`;
  }

  function stepsNav(c, step) {
    return `<nav class="cn-steps" aria-label="Set up ${esc(c.name)}">${STEPS.map(([k, label], i) => `<a href="#connectors?c=${esc(c.kind)}&s=${k}" class="cn-step${k === step ? ' on' : ''}"${k === step ? ' aria-current="step"' : ''}><span class="cn-num">${i + 1}</span><span>${esc(label)}</span></a>`).join('')}</nav>`;
  }

  function linkStep(c) {
    const on = new Set(draft.modules || c.modules);
    if (!V.modules.length) return '<section class="cn-panel"><p class="cn-note">No Rodo modules yet. Ask Rodo for one, then link it here.</p></section>';
    return `<section class="cn-panel"><h3>Which modules get ${esc(c.name)} messages?</h3><p class="cn-about">Rodo reads each message and sends it to the module it belongs to.</p>
      <div class="cn-rows">${V.modules.map(m => `<label class="cn-row"><input type="checkbox" data-cn="mod" value="${esc(m.key)}" ${on.has(m.key) ? 'checked' : ''}><span class="cn-row-text"><b>${esc(m.name)}</b>${m.purpose ? `<span>${esc(m.purpose)}</span>` : ''}</span>${c.modules.includes(m.key) ? '<span class="cn-chip good">Linked</span>' : ''}</label>`).join('')}</div>
      <div class="cn-actions"><button type="button" class="ws-btn primary" data-cn="save-mods" ${busy ? 'disabled' : ''}>${busy === 'mods' ? 'Saving…' : 'Save'}</button>${c.modules.length ? `<a class="ws-btn ghost" href="#connectors?c=${esc(c.kind)}&s=flow">Next: automation flow ›</a>` : ''}</div></section>`;
  }

  // The choices of the record an earlier step makes: "When the order is Confirmed".
  function whenOptions(mod, steps, i) {
    const made = steps.slice(0, i).filter(s => s.do === 'add').map(s => mod.entities.find(e => e.key === s.entity)).filter(Boolean).at(-1);
    return made ? made.choices.flatMap(f => f.options.map(o => ({ v: `${f.key}=${o}`, label: `When the ${made.name.toLowerCase()} ${f.label.toLowerCase()} is ${o}` }))) : [];
  }
  function stepRow(mod, steps, s, i) {
    const opts = whenOptions(mod, steps, i), when = s.when ? `${s.when.field}=${s.when.value}` : '';
    const sel = (name, options, value, label) => `<label class="cn-field"><span class="vh">${esc(label)}</span><select data-cn="${name}" data-i="${i}">${options.map(([v, l]) => `<option value="${esc(v)}" ${v === value ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
    const detail = s.do === 'add' ? sel('st-entity', mod.entities.map(e => [e.key, e.plural]), s.entity, 'Which list')
      : s.do === 'reply' ? sel('st-reply', V.replyKinds.map(r => [r.key, r.label]), s.reply, 'Which reply')
      : `${sel('st-who', V.who.map(w => [w.key, w.label]), s.who, 'Who')}<label class="cn-field grow"><span class="vh">What they are told</span><input type="text" data-cn="st-text" data-i="${i}" value="${esc(s.text || '')}" maxlength="300" placeholder="What to tell them"></label>`;
    return `<li class="cn-flow-step"><span class="cn-num">${i + 1}</span><div class="cn-flow-body">
      <div class="cn-flow-line">${sel('st-do', DO, s.do, 'What this step does')}${detail}</div>
      ${s.do !== 'add' && opts.length ? `<div class="cn-flow-line">${sel('st-when', [['', 'Straight away'], ...opts.map(o => [o.v, o.label])], when, 'When')}</div>` : ''}
      </div><button type="button" class="ws-link cn-remove" data-cn="st-remove" data-i="${i}" aria-label="Remove step ${i + 1}">Remove</button></li>`;
  }
  function flowStep(c) {
    if (!c.modules.length) return `<section class="cn-panel"><p class="cn-note">Link a module first. <a href="#connectors?c=${esc(c.kind)}&s=link">Link to modules</a></p></section>`;
    const key = c.modules.includes(q().get('m')) ? q().get('m') : c.modules[0];
    const mod = V.modules.find(m => m.key === key);
    const f = draft.flows[key] || (draft.flows[key] = JSON.parse(JSON.stringify(c.flows[key])));
    return `<section class="cn-panel">
      ${c.modules.length > 1 ? `<div class="cn-pills" role="tablist" aria-label="Module">${c.modules.map(k => `<a role="tab" href="#connectors?c=${esc(c.kind)}&s=flow&m=${esc(k)}" class="cn-pill${k === key ? ' on' : ''}" aria-selected="${k === key}">${esc(modName(k))}</a>`).join('')}</div>` : ''}
      <div class="cn-flow-head"><h3>${esc(c.name)} → ${esc(mod.name)}</h3><label class="cn-switch"><input type="checkbox" data-cn="fl-on" ${f.on ? 'checked' : ''}><span>Flow on</span></label></div>
      <p class="cn-label">When</p><div class="cn-box"><span class="cn-icon small ${esc(c.kind)}">${ICON[c.kind] || ''}</span><b>A ${esc(c.name)} message comes</b></div>
      <p class="cn-label"><label for="cn-check">Rodo checks</label></p><textarea id="cn-check" class="cn-box" data-cn="fl-check" rows="2" maxlength="300">${esc(f.check)}</textarea>
      <p class="cn-label">Then</p>
      <ol class="cn-flow">${f.steps.map((s, i) => stepRow(mod, f.steps, s, i)).join('')}</ol>
      <div class="cn-actions">${f.steps.length < 8 ? '<button type="button" class="ws-btn ghost" data-cn="st-add">+ Add a step</button>' : ''}<button type="button" class="ws-btn primary" data-cn="save-flow" data-m="${esc(key)}" ${busy ? 'disabled' : ''}>${busy === 'flow' ? 'Saving…' : 'Save flow'}</button><button type="button" class="ws-link" data-cn="ask-flow" data-m="${esc(key)}">Tell Rodo what to change</button></div>
      ${tryBox(c)}
    </section>`;
  }

  const fill = text => esc(String(text || '').replace(/\{\{(\w+)\}\}/g, (m, k) => (k === 'business' ? A.business?.() || '' : SAMPLE[k] ?? m)));
  function replyStep(c) {
    const r = draft.replies || (draft.replies = JSON.parse(JSON.stringify(c.replies)));
    const k = draft.replyKind, x = r[k];
    return `<section class="cn-panel">
      <div class="cn-pills" role="tablist" aria-label="Kind of reply">${V.replyKinds.map(t => `<button type="button" role="tab" class="cn-pill${t.key === k ? ' on' : ''}" aria-selected="${t.key === k}" data-cn="rp-kind" data-k="${esc(t.key)}">${esc(t.label)}</button>`).join('')}</div>
      <fieldset class="cn-modes"><legend>How Rodo replies</legend>${MODES.map(([v, l]) => `<label class="${x.mode === v ? 'on' : ''}"><input type="radio" name="cn-mode" data-cn="rp-mode" value="${v}" ${x.mode === v ? 'checked' : ''}><span>${esc(l)}</span></label>`).join('')}</fieldset>
      ${k === 'after_hours' ? `<div class="cn-hours"><label>Open from <input type="time" data-cn="rp-from" value="${esc(x.from || '09:00')}"></label><label>to <input type="time" data-cn="rp-to" value="${esc(x.to || '21:00')}"></label></div>` : ''}
      <p class="cn-label"><label for="cn-text">Message</label></p>
      <textarea id="cn-text" class="cn-box" data-cn="rp-text" rows="3" maxlength="600">${esc(x.text)}</textarea>
      <div class="cn-chips"><span>Add:</span>${FIELDS.map(([f, l]) => `<button type="button" class="cn-add" data-cn="rp-field" data-f="${f}">${esc(l)}</button>`).join('')}</div>
      <div class="cn-preview"><span class="cn-label">The customer sees</span><p class="cn-bubble" id="cn-bubble">${fill(x.text)}</p></div>
      <p class="cn-note">Rodo uses your own prices only, never promises what is out of stock, and stops when a customer says stop.</p>
      <div class="cn-actions"><button type="button" class="ws-btn primary" data-cn="save-replies" ${busy ? 'disabled' : ''}>${busy === 'replies' ? 'Saving…' : 'Save replies'}</button></div>
    </section>`;
  }

  function one(c) {
    if (draft.kind !== c.kind) { resetDraft(c.kind); M.tried = null; M.tryText = ''; }
    if (q().get('connected') === '1') { setTimeout(() => A.toast(`${c.name} is connected. Send it a message from another account to see Rodo at work.`)); history.replaceState(null, '', `#connectors?c=${c.kind}`); }
    const step = STEPS.some(([k]) => k === q().get('s')) ? q().get('s') : c.modules.length ? 'flow' : 'link';
    return `<div class="cn">${header(c)}${stepsNav(c, step)}${step === 'link' ? linkStep(c) : step === 'flow' ? flowStep(c) : step === 'messages' ? messagesStep(c) : replyStep(c)}
      ${c.status !== 'connected' ? `<p class="cn-note">Nothing is sent yet: the flow and the replies start once ${esc(c.name)} is connected.</p>` : ''}</div>`;
  }

  function page(api) {
    A = api;
    if (!V && !loading && !err) setTimeout(load);
    if (!V) return err ? `<p class="cn-note" role="alert">${esc(err)} <button type="button" class="ws-link" data-cn="reload">Try again</button></p>` : '<p class="ws-lede">Loading your connectors…</p>';
    const c = conn(q().get('c'));
    return c ? one(c) : list();
  }

  function after(main, api) {
    A = api;
    const on = (sel, ev, fn) => main.querySelectorAll(sel).forEach(el => el.addEventListener(ev, e => fn(el, e)));
    const click = (sel, fn) => on(sel, 'click', (el, e) => { e.preventDefault(); fn(el); });
    const c = conn(q().get('c'));
    const flowKey = () => main.querySelector('[data-cn=save-flow]')?.dataset.m;
    const flow = () => draft.flows[flowKey()];
    const ask = text => { window.BLAssistant?.draft?.(text); location.hash = '#rodo'; };
    click('[data-cn=reload]', () => { err = ''; V = null; A.draw(); });
    click('[data-cn=ask]', () => ask('Connect my business to '));
    click('[data-cn=more]', el => act(`more:${el.dataset.k}`, async () => { V = await A.call(`/api/ws/connectors-more/${encodeURIComponent(el.dataset.k)}`, {}); A.toast('Sent to the team. Rodo will tell you in the chat when they answer.'); }));
    if (!c) return;
    on('[data-cn=number]', 'input', el => { draft.number = el.value; });
    click('[data-cn=connect]', () => act('connect', async () => { V = await A.call(`/api/ws/connectors/${c.kind}/connect`, { number: draft.number }); A.toast('Sent to BaseLattice. We connect it and tell you in the chat.'); }));
    // The guide
    on('[data-cn=g-wa]', 'change', el => { G.whatsapp.app = el.value; A.draw(); });
    click('[data-cn=g-wa-done]', () => { G.whatsapp.app = 'business'; A.draw(); });
    on('[data-cn=g-ig]', 'change', el => { G.instagram.type = el.value; A.draw(); });
    click('[data-cn=g-ig-done]', () => { G.instagram.type = 'business'; A.draw(); });
    on('[data-cn=g-ig-allowed]', 'change', el => { G.instagram.allowed = el.checked; A.draw(); });
    click('[data-cn=wa-connect]', () => act('wa', connectWhatsApp));
    click('[data-cn=ig-connect]', () => act('ig', async () => { const r = await A.call('/api/ws/connectors/instagram/start'); location.href = r.url; }));
    click('[data-cn=disconnect]', () => { if (confirm(`Disconnect ${c.name}? Rodo stops reading and replying until you connect it again.`)) act('disconnect', async () => { V = await A.call(`/api/ws/connectors/${c.kind}/disconnect`, {}); A.toast('Disconnected.'); }); });
    // Messages
    click('[data-cn=msgs-reload]', () => loadMessages());
    on('[data-cn=draft-text]', 'input', el => { M.edits[`${el.dataset.k}:${el.dataset.i}`] = el.value; });
    const swap = m => { M.list = (M.list || []).map(x => (x.key === m.key ? m : x)); };
    click('[data-cn=draft-send]', el => act(`send:${el.dataset.k}:${el.dataset.i}`, async () => { const k = `${el.dataset.k}:${el.dataset.i}`; swap((await A.call(`/api/ws/connectors/messages/${encodeURIComponent(el.dataset.k)}/send`, { index: +el.dataset.i, text: M.edits[k] ?? undefined })).message); delete M.edits[k]; A.toast('Sent.'); }));
    click('[data-cn=draft-drop]', el => act('drop', async () => { swap((await A.call(`/api/ws/connectors/messages/${encodeURIComponent(el.dataset.k)}/discard`, { index: +el.dataset.i })).message); }));
    click('[data-cn=pretend-go]', () => act('pretend', async () => { const box = main.querySelector('[data-cn=pretend]'); if (!box?.value.trim()) return; const m = (await A.call(`/api/ws/connectors/${c.kind}/try`, { text: box.value, real: true })).message; M.list = [m, ...(M.list || [])]; }));
    on('[data-cn=try]', 'input', el => { M.tryText = el.value; });
    click('[data-cn=try-go]', () => act('try', async () => { if (!M.tryText.trim()) return; M.tried = (await A.call(`/api/ws/connectors/${c.kind}/try`, { text: M.tryText })).result; }));
    // 1 · Link to modules
    on('[data-cn=mod]', 'change', () => { draft.modules = [...main.querySelectorAll('[data-cn=mod]:checked')].map(x => x.value); });
    click('[data-cn=save-mods]', () => act('mods', async () => { V = await A.call(`/api/ws/connectors/${c.kind}`, { modules: draft.modules || c.modules }); draft.modules = null; A.toast('Saved.'); }));
    // 2 · Automation flow
    on('[data-cn=fl-on]', 'change', el => { flow().on = el.checked; });
    on('[data-cn=fl-check]', 'input', el => { flow().check = el.value; });
    const mod = () => V.modules.find(m => m.key === flowKey());
    const setStep = (i, s) => { flow().steps[i] = s; A.draw(); };
    on('[data-cn=st-do]', 'change', el => { const i = +el.dataset.i, m = mod(); setStep(i, el.value === 'add' ? { do: 'add', entity: m.entities[0]?.key } : el.value === 'reply' ? { do: 'reply', reply: 'order' } : { do: 'notify', who: 'owner', text: '' }); });
    on('[data-cn=st-entity]', 'change', el => setStep(+el.dataset.i, { ...flow().steps[+el.dataset.i], entity: el.value }));
    on('[data-cn=st-reply]', 'change', el => { flow().steps[+el.dataset.i].reply = el.value; });
    on('[data-cn=st-who]', 'change', el => { flow().steps[+el.dataset.i].who = el.value; });
    on('[data-cn=st-text]', 'input', el => { flow().steps[+el.dataset.i].text = el.value; });
    on('[data-cn=st-when]', 'change', el => { const s = flow().steps[+el.dataset.i]; const [field, ...rest] = el.value.split('='); if (el.value) s.when = { field, value: rest.join('=') }; else delete s.when; });
    click('[data-cn=st-remove]', el => { flow().steps.splice(+el.dataset.i, 1); A.draw(); });
    click('[data-cn=st-add]', () => { flow().steps.push({ do: 'notify', who: 'owner', text: '' }); A.draw(); });
    click('[data-cn=save-flow]', el => act('flow', async () => { V = await A.call(`/api/ws/connectors/${c.kind}`, { flow: { module: el.dataset.m, ...flow() } }); delete draft.flows[el.dataset.m]; A.toast('Flow saved.'); }));
    click('[data-cn=ask-flow]', el => ask(`Change the ${c.name} flow of ${modName(el.dataset.m)}: `));
    // 3 · Auto reply
    const reply = () => draft.replies?.[draft.replyKind];
    click('[data-cn=rp-kind]', el => { draft.replyKind = el.dataset.k; A.draw(); });
    on('[data-cn=rp-mode]', 'change', el => { reply().mode = el.value; A.draw(); });
    on('[data-cn=rp-from]', 'change', el => { reply().from = el.value; });
    on('[data-cn=rp-to]', 'change', el => { reply().to = el.value; });
    const text = main.querySelector('[data-cn=rp-text]'), bubble = main.querySelector('#cn-bubble');
    text?.addEventListener('input', () => { reply().text = text.value; bubble.innerHTML = fill(text.value); });
    click('[data-cn=rp-field]', el => {
      if (!text) return;
      const at = text.selectionStart ?? text.value.length, tag = `{{${el.dataset.f}}}`;
      text.value = text.value.slice(0, at) + tag + text.value.slice(text.selectionEnd ?? at);
      reply().text = text.value; bubble.innerHTML = fill(text.value); text.focus(); text.setSelectionRange(at + tag.length, at + tag.length);
    });
    click('[data-cn=save-replies]', () => act('replies', async () => { V = await A.call(`/api/ws/connectors/${c.kind}`, { replies: draft.replies }); draft.replies = null; A.toast('Replies saved.'); }));
  }

  window.BLConnectors = { page, after, reset: () => { V = null; err = ''; busy = ''; resetDraft(''); M.list = null; M.err = ''; M.edits = {}; M.tried = null; G.whatsapp.app = ''; G.instagram.type = ''; G.instagram.allowed = false; } };
})();
