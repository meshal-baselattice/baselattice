/* Connectors (SPEC 5h, 24 Dec 2026): where customers reach the business, in the menu between Rodo and Modules.
   #connectors lists WhatsApp and Instagram, then more connectors; each row ends in a + that opens the connect window
   (like ChatGPT's apps, 25 Dec 2026). #connectors?c=<kind> is one connector: 1 link it to Rodo's modules, 2 the
   automation flow of each linked module (Rodo checks a message, then steps from a closed list), 3 the auto replies
   (off, a draft for the owner, or sent by itself), 4 its messages. Owner only. Everything is saved by the server,
   which checks it against the live modules; nothing is sent until the connector is connected. The owner is never
   asked to contact anyone: while a connector is set up for them, Rodo tells them in the chat when it is ready.
   Loaded before workspace.js, which calls window.BLConnectors.page(api) and after(main, api). Everything is escaped. */
(() => {
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const q = () => new URLSearchParams(location.hash.split('?')[1] || '');
  // The brands’ own logos (Simple Icons, CC0), white on the brand’s colour like an app icon (25 Dec 2026); the others
  // are plain icons on a quiet tile.
  const brand = d => `<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" focusable="false"><path d="${d}"/></svg>`;
  const LOGO = {
    whatsapp: brand('M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z'),
    instagram: brand('M7.0301.084c-1.2768.0602-2.1487.264-2.911.5634-.7888.3075-1.4575.72-2.1228 1.3877-.6652.6677-1.075 1.3368-1.3802 2.127-.2954.7638-.4956 1.6365-.552 2.914-.0564 1.2775-.0689 1.6882-.0626 4.947.0062 3.2586.0206 3.6671.0825 4.9473.061 1.2765.264 2.1482.5635 2.9107.308.7889.72 1.4573 1.388 2.1228.6679.6655 1.3365 1.0743 2.1285 1.38.7632.295 1.6361.4961 2.9134.552 1.2773.056 1.6884.069 4.9462.0627 3.2578-.0062 3.668-.0207 4.9478-.0814 1.28-.0607 2.147-.2652 2.9098-.5633.7889-.3086 1.4578-.72 2.1228-1.3881.665-.6682 1.0745-1.3378 1.3795-2.1284.2957-.7632.4966-1.636.552-2.9124.056-1.2809.0692-1.6898.063-4.948-.0063-3.2583-.021-3.6668-.0817-4.9465-.0607-1.2797-.264-2.1487-.5633-2.9117-.3084-.7889-.72-1.4568-1.3876-2.1228C21.2982 1.33 20.628.9208 19.8378.6165 19.074.321 18.2017.1197 16.9244.0645 15.6471.0093 15.236-.005 11.977.0014 8.718.0076 8.31.0215 7.0301.0839m.1402 21.6932c-1.17-.0509-1.8053-.2453-2.2287-.408-.5606-.216-.96-.4771-1.3819-.895-.422-.4178-.6811-.8186-.9-1.378-.1644-.4234-.3624-1.058-.4171-2.228-.0595-1.2645-.072-1.6442-.079-4.848-.007-3.2037.0053-3.583.0607-4.848.05-1.169.2456-1.805.408-2.2282.216-.5613.4762-.96.895-1.3816.4188-.4217.8184-.6814 1.3783-.9003.423-.1651 1.0575-.3614 2.227-.4171 1.2655-.06 1.6447-.072 4.848-.079 3.2033-.007 3.5835.005 4.8495.0608 1.169.0508 1.8053.2445 2.228.408.5608.216.96.4754 1.3816.895.4217.4194.6816.8176.9005 1.3787.1653.4217.3617 1.056.4169 2.2263.0602 1.2655.0739 1.645.0796 4.848.0058 3.203-.0055 3.5834-.061 4.848-.051 1.17-.245 1.8055-.408 2.2294-.216.5604-.4763.96-.8954 1.3814-.419.4215-.8181.6811-1.3783.9-.4224.1649-1.0577.3617-2.2262.4174-1.2656.0595-1.6448.072-4.8493.079-3.2045.007-3.5825-.006-4.848-.0608M16.953 5.5864A1.44 1.44 0 1 0 18.39 4.144a1.44 1.44 0 0 0-1.437 1.4424M5.8385 12.012c.0067 3.4032 2.7706 6.1557 6.173 6.1493 3.4026-.0065 6.157-2.7701 6.1506-6.1733-.0065-3.4032-2.771-6.1565-6.174-6.1498-3.403.0067-6.156 2.771-6.1496 6.1738M8 12.0077a4 4 0 1 1 4.008 3.9921A3.9996 3.9996 0 0 1 8 12.0077'),
    messenger: brand('M.001 11.639C.001 4.949 5.241 0 12.001 0S24 4.95 24 11.639c0 6.689-5.24 11.638-12 11.638-1.21 0-2.38-.16-3.47-.46a.96.96 0 00-.64.05l-2.39 1.05a.96.96 0 01-1.35-.85l-.07-2.14a.97.97 0 00-.32-.68A11.39 11.389 0 01.002 11.64zm8.32-2.19l-3.52 5.6c-.35.53.32 1.139.82.75l3.79-2.87c.26-.2.6-.2.87 0l2.8 2.1c.84.63 2.04.4 2.6-.48l3.52-5.6c.35-.53-.32-1.13-.82-.75l-3.79 2.87c-.25.2-.6.2-.86 0l-2.8-2.1a1.8 1.8 0 00-2.61.48z'),
  };
  const ICON = {
    email: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>',
    website_form: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M7 13h6M7 16h10"/></svg>',
    online_shop: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 7h12l-1 13H7L6 7z"/><path d="M9 7a3 3 0 0 1 6 0"/></svg>',
  };
  const MORE_ICON = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
  // A connector says nothing until something happens: Setting up (Rodo tells the owner in the chat), then Connected.
  const STATUS = { off: ['', ''], requested: ['Setting up', 'wait'], connected: ['Connected', 'good'] };
  const PLUS = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>';
  const TICK = '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>';
  const CLOSE = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';
  const MODES = [['off', 'Off'], ['draft', 'Draft for me'], ['auto', 'Send by itself']];
  const DO = [['add', 'Make a record in'], ['reply', 'Reply to the customer'], ['notify', 'Tell someone']];
  const FIELDS = [['name', 'Name'], ['number', 'Number'], ['items', 'Items'], ['total', 'Total'], ['business', 'Business name']];
  const SAMPLE = { name: 'Fatima', number: 'KO-0142', items: 'chicken biriyani for 20', total: 'AED 0.00', business: '' };
  // The connector's parts: [key, name, the short name a phone shows so all four fit in one row].
  const STEPS = [['link', 'Link to modules', 'Modules'], ['flow', 'Automation flow', 'Flow'], ['reply', 'Auto reply', 'Auto reply'], ['messages', 'Messages', 'Messages']];

  let A = null, V = null, loading = false, err = '', busy = '';
  // What the owner is changing, kept until Save: per connector and step.
  const draft = { kind: '', modules: null, flows: {}, replies: null, replyKind: 'order' };

  async function load() {
    loading = true;
    try { V = await A.call('/api/ws/connectors'); err = ''; } catch (e) { err = e.message; }
    loading = false; A.draw();
  }
  const act = async (label, fn) => { busy = label; A.draw(); try { await fn(); } catch (e) { if (!e.quiet) A.toast(e.message); } busy = ''; A.draw(); };
  const conn = kind => V?.connectors.find(c => c.kind === kind);
  const modName = key => V?.modules.find(m => m.key === key)?.name || key;
  const chip = status => { const [label, tone] = STATUS[status] || STATUS.off; return label ? `<span class="cn-chip ${tone}">${esc(label)}</span>` : ''; };
  const resetDraft = kind => { Object.assign(draft, { kind, modules: null, flows: {}, replies: null }); };
  const logo = (kind, size = '') => `<span class="cn-logo ${esc(kind)}${size ? ` ${size}` : ''}" aria-hidden="true">${LOGO[kind] || ICON[kind] || MORE_ICON}</span>`;
  const moreOf = kind => V?.more.find(m => m.kind === kind);

  /* ---------- Connect by themselves: a short guide first, then Meta's own window (25 Dec 2026) ---------- */
  const G = { whatsapp: { app: '' }, instagram: { type: '', allowed: false } };
  const steps = list => `<ol class="cn-howto">${list.map(t => `<li>${t}</li>`).join('')}</ol>`;
  const choice = (name, value, label, hint, on) => `<label class="cn-choice${on ? ' on' : ''}"><input type="radio" name="${name}" data-cn="g-${name}" value="${value}" ${on ? 'checked' : ''}><span><b>${esc(label)}</b>${hint ? `<small>${esc(hint)}</small>` : ''}</span></label>`;

  function fallback(c) {
    // Until connecting it yourself opens (Meta's keys saved), Connect sets it up for the owner: no number to type and no
    // one to ask. Rodo tells them in the chat when it is ready.
    return c.status === 'requested'
      ? '<p class="cn-note">Setting it up. BaseLattice tells you in the chat when it’s ready. You can set up the flow meanwhile.</p>'
      : `<button type="button" class="ws-btn primary" data-cn="open" data-k="${esc(c.kind)}">Connect ${esc(c.name)}</button>`;
  }

  function whatsappGuide(c) {
    const g = G.whatsapp, ready = V.meta?.whatsapp?.ready;
    const ask = `<p class="cn-note">You don’t type your number here. You choose it in Meta’s window when you connect.</p>
      <fieldset class="cn-choices"><legend>Which WhatsApp do you use for your business?</legend>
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
      ${ready ? `${steps(['Update WhatsApp Business to the latest version (App Store or Google Play › WhatsApp Business › Update).',
        'Keep your phone close: you approve the connection inside the app.',
        'Tap <b>Connect WhatsApp</b>. In Meta’s window, sign in with Facebook (or make a free business account there), choose your business, then <b>Connect your existing WhatsApp Business app</b>. <b>Enter your WhatsApp Business number there</b> and approve it on your phone.'])}
        <button type="button" class="ws-btn primary" data-cn="open" data-k="whatsapp">Connect WhatsApp</button>
        <p class="cn-note">You keep using WhatsApp Business on your phone as before. BaseLattice reads and replies beside you.</p>` : fallback(c)}</div>`;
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
      ${ready ? `<label class="cn-check"><input type="checkbox" data-cn="g-ig-allowed" ${g.allowed ? 'checked' : ''}> I turned it on</label>
        <button type="button" class="ws-btn primary" data-cn="ig-connect" ${busy || !g.allowed ? 'disabled' : ''}>${busy === 'ig' ? 'Opening Instagram…' : 'Connect Instagram'}</button>
        <p class="cn-note">Instagram asks you to sign in and tap Allow, then brings you back here.</p>` : fallback(c)}</div>`;
    return `<div class="cn-guide">${ask}${next}</div>`;
  }

  /* Connected (28 Dec 2026): which number it is, said plainly, and how to use another one. A practice connection never
     shows its made-up number as if it were the owner's. */
  function connected(c) {
    const wa = c.kind === 'whatsapp', off = busy ? 'disabled' : '';
    return `<div class="cn-linked"><p class="cn-label">${c.practice ? 'Practice only' : wa ? 'Your business number' : 'Your account'}</p>
      <p class="cn-acct">${c.practice ? `No real ${wa ? 'number' : 'account'} is connected` : `${esc(c.account || c.name)}${c.account_name && c.account_name !== c.account ? ` <span>${esc(c.account_name)}</span>` : ''}`}</p>
      <p class="cn-note">${c.practice ? `This is a test copy, so nothing reaches ${esc(c.name)}. You can try a customer message under Messages.` : `To check it works, send a message to ${wa ? 'this number from another phone' : 'your Instagram from another account'}. It shows under Messages.`}</p>
      <div class="cn-actions">${c.practice ? '' : `<button type="button" class="ws-btn" data-cn="change" ${off}>${wa ? 'Use another number' : 'Use another account'}</button>`}<button type="button" class="ws-link" data-cn="disconnect" ${off}>${busy === 'disconnect' ? 'Disconnecting…' : 'Disconnect'}</button></div></div>`;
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
    if (m.practice) { V = await A.call('/api/ws/connectors/whatsapp/signup', { code: 'practice', coexist: true }); return; }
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
  }

  /* ---------- The connect window, like ChatGPT's (25 Dec 2026) ----------
     + on a connector opens it: the logo, one line, the modules Rodo puts the messages in (all on, like ChatGPT's
     switches) and one big button. Then "Setting up WhatsApp" (Rodo tells the owner in the chat when it is ready) or,
     once Meta has connected it, "WhatsApp is ready for use" with Maybe later and Set up WhatsApp. A native <dialog>
     beside the page, not in it, so a redraw of the page behind leaves it open. */
  let D = null; // { kind, step: 'connect' | 'sent' | 'ready', mods: the module keys left on, busy, err }
  const dlg = () => document.querySelector('dialog.cn-dlg');

  function dlgHtml() {
    const k = D.kind, c = conn(k), m = moreOf(k), name = esc((c || m).name);
    const x = `<button type="button" class="cn-dlg-x" data-dlg="x" aria-label="Close">${CLOSE}</button>`;
    const pair = `<div class="cn-dlg-art" aria-hidden="true">${window.Voice?.portrait ? Voice.portrait(64) : ''}<span class="cn-dots"><i></i><i></i><i></i></span>${logo(k, 'big')}</div>`;
    const later = label => `<button type="button" class="ws-btn ghost" data-dlg="later">${label}</button>`;
    const setup = `<button type="button" class="ws-btn primary" data-dlg="setup">Set up ${name}</button>`;
    if (D.step === 'ready') return `${x}${pair}<h2 id="cn-dlg-h">${name} is ready for use</h2>
      <p class="cn-dlg-sub">${c?.practice ? 'A practice connection on this computer: nothing reaches Meta. Try a customer message under Messages.' : `BaseLattice reads your ${name} messages now. Set up how BaseLattice replies to your customers.`}</p>
      <div class="cn-dlg-acts">${later('Maybe later')}${setup}</div>`;
    if (D.step === 'sent') return `${x}${pair}<h2 id="cn-dlg-h">Setting up ${name}</h2>
      <p class="cn-dlg-sub">BaseLattice tells you in the chat when it’s ready.${c ? ' Meanwhile you can set up how BaseLattice replies.' : ''}</p>
      <div class="cn-dlg-acts">${c ? `${later('Maybe later')}${setup}` : later('Done')}</div>`;
    const mods = c && V.modules.length ? `<ul class="cn-dlg-mods" aria-label="Modules that get ${name} messages">${V.modules.map(md => `<li><label class="cn-sw"><span>${esc(md.name)}</span><input type="checkbox" role="switch" data-dlg="mod:${esc(md.key)}" value="${esc(md.key)}" ${D.mods.has(md.key) ? 'checked' : ''}><i aria-hidden="true"></i></label></li>`).join('')}</ul>` : '';
    const hint = k === 'whatsapp' ? 'You choose your number in Meta’s window, not here. It must be on the free WhatsApp Business app. <a href="#connectors?c=whatsapp" data-dlg="guide">Using normal WhatsApp?</a>'
      : k === 'instagram' ? 'Needs an Instagram Business or Creator account. <a href="#connectors?c=instagram" data-dlg="guide">How to switch</a>' : '';
    return `${x}${logo(k, 'big')}<h2 id="cn-dlg-h">Connect ${name}</h2>
      <p class="cn-dlg-sub">${c ? (V.modules.length ? 'BaseLattice reads each customer message and puts it in the right module.' : 'BaseLattice reads each customer message and keeps it for you.') : esc(m.about)}</p>
      ${mods}${hint ? `<p class="cn-dlg-hint">${hint}</p>` : ''}${D.err ? `<p class="cn-dlg-err" role="alert">${esc(D.err)}</p>` : ''}
      <div class="cn-dlg-acts"><button type="button" class="ws-btn primary" data-dlg="go"${D.busy ? ' aria-disabled="true"' : ''}>${D.busy ? 'Connecting…' : `Connect ${name}`}</button></div>`;
  }

  // Draw the window again; the focus goes to the heading when the step changed, else to the button named.
  function paint(focus = 'go') {
    const d = dlg();
    if (!d || !D) return;
    d.innerHTML = `<div class="cn-dlg-in">${dlgHtml()}</div>`;
    const el = focus === 'head' ? d.querySelector('#cn-dlg-h') : d.querySelector(`[data-dlg="${focus}"]`) || d.querySelector('[data-dlg=go], [data-dlg=setup], [data-dlg=later]');
    if (focus === 'head') el?.setAttribute('tabindex', '-1');
    el?.focus({ preventScroll: true });
  }

  function openDlg(kind, step = 'connect') {
    const c = conn(kind);
    if (!V || (!c && !moreOf(kind))) return;
    D = { kind, step, busy: false, err: '', mods: new Set(c ? (c.modules.length ? c.modules : V.modules.map(m => m.key)) : []) };
    let d = dlg();
    if (!d) {
      d = document.createElement('dialog');
      d.className = 'cn-dlg';
      d.setAttribute('aria-labelledby', 'cn-dlg-h');
      (document.querySelector('.ws-app') || document.body).append(d);
      d.addEventListener('click', dlgClick);
      d.addEventListener('change', e => { const t = e.target; if (D && t.matches('input[data-dlg^="mod:"]')) { if (t.checked) D.mods.add(t.value); else D.mods.delete(t.value); } });
      d.addEventListener('close', dlgClosed);
    }
    if (!d.open) d.showModal();
    paint(step === 'connect' ? 'go' : 'setup');
  }

  function dlgClick(e) {
    const d = e.currentTarget;
    if (e.target === d) { d.close(); return; } // a tap on the dim area around the window
    const t = e.target.closest('[data-dlg]'), k = D?.kind;
    if (!t || !k) return;
    const a = t.dataset.dlg;
    if (a === 'x' || a === 'later') d.close();
    else if (a === 'go') { if (!D.busy) dlgGo(); }
    else if (a === 'setup' || a === 'guide') {
      e.preventDefault();
      // "Using normal WhatsApp?" opens the page at the guide's switching steps.
      if (a === 'guide') { if (k === 'whatsapp') G.whatsapp.app = 'normal'; else G.instagram.type = 'personal'; }
      d.close();
      const to = `#connectors?c=${k}`;
      if (location.hash === to) A.draw(); else location.hash = to;
    }
  }

  function dlgClosed(e) {
    const k = D?.kind;
    D = null; e.currentTarget.remove();
    // The + that opened it may be gone (the row says Setting up now): the focus goes back to the row, else the page.
    setTimeout(() => {
      const a = document.activeElement;
      if (a && a !== document.body && a.isConnected) return;
      const main = document.querySelector('#ws-main');
      (main?.querySelector(`[data-cn="open"][data-k="${k}"], a[href="#connectors?c=${k}"]`) || main)?.focus({ preventScroll: true });
    });
  }

  // The modules left on in the window, saved before connecting (after it, for Meta's own WhatsApp window).
  async function saveLinks(kind, on) {
    const c = conn(kind);
    if (!c || (on.length === c.modules.length && on.every(key => c.modules.includes(key)))) return;
    V = await A.call(`/api/ws/connectors/${kind}`, { modules: on });
  }

  async function dlgGo() {
    const k = D.kind, c = conn(k), on = [...D.mods], self = Boolean(c && V.meta?.[k]?.ready);
    D.busy = true; D.err = ''; paint('go');
    let step = 'sent';
    try {
      if (!c) V = await A.call(`/api/ws/connectors-more/${encodeURIComponent(k)}`, {});
      else if (self && k === 'whatsapp') { await connectWhatsApp(); await saveLinks(k, on); step = 'ready'; }
      else if (self) { await saveLinks(k, on); location.href = (await A.call('/api/ws/connectors/instagram/start')).url; return; }
      else { await saveLinks(k, on); V = await A.call(`/api/ws/connectors/${k}/connect`, {}); }
      if (D?.kind === k) { Object.assign(D, { step, busy: false }); paint('head'); }
      else if (step === 'sent') A.toast('Setting it up. BaseLattice tells you in the chat when it’s ready.');
    } catch (e) {
      if (D?.kind === k) { Object.assign(D, { busy: false, err: e.quiet ? '' : e.message }); paint('go'); }
      else if (!e.quiet) A.toast(e.message);
    }
    A.draw();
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
      ${m.status !== 'done' ? '<p class="cn-note">BaseLattice is reading it…</p>' : `<div class="cn-msg-rodo">${m.module ? `<span class="cn-chip good">${esc(m.module.name)}</span>` : ''}${m.lines.map(l => `<p>${esc(l)}</p>`).join('')}</div>`}
      ${m.replies.map((r, i) => r.sent ? `<p class="cn-bubble out">${esc(r.text)}<small>Sent</small></p>` : `<div class="cn-draft"><label class="cn-label" for="cn-d-${esc(m.key)}-${i}">Reply drafted for you${r.error ? `: ${esc(r.error)}` : ''}</label>
        <textarea id="cn-d-${esc(m.key)}-${i}" class="cn-box" rows="2" maxlength="1000" data-cn="draft-text" data-k="${esc(m.key)}" data-i="${i}">${esc(M.edits[`${m.key}:${i}`] ?? r.text)}</textarea>
        <div class="cn-actions"><button type="button" class="ws-btn primary small" data-cn="draft-send" data-k="${esc(m.key)}" data-i="${i}" ${busy ? 'disabled' : ''}>${busy === `send:${m.key}:${i}` ? 'Sending…' : 'Send'}</button><button type="button" class="ws-link" data-cn="draft-drop" data-k="${esc(m.key)}" data-i="${i}">Discard</button></div></div>`).join('')}
    </li>`).join('');
    return `<section class="cn-panel"><div class="cn-flow-head"><h3>Messages</h3><button type="button" class="ws-link" data-cn="msgs-reload">${M.loading ? 'Loading…' : 'Refresh'}</button></div>
      ${practice}
      ${M.err ? `<p class="cn-note" role="alert">${esc(M.err)}</p>` : ''}
      ${M.list && !mine.length ? `<p class="cn-note">${c.status === 'connected' ? 'No messages yet. When a customer writes, it shows here with what BaseLattice did.' : `Messages show here once ${esc(c.name)} is connected.`}</p>` : ''}
      <ul class="cn-msgs">${rows}</ul></section>`;
  }

  /* Try a message in the flow step: what Rodo would do, nothing saved or sent. */
  function tryBox(c) {
    const t = M.tried;
    return `<div class="cn-try"><label for="cn-try" class="cn-label">Try a message</label>
      <div class="cn-try-row"><input id="cn-try" type="text" data-cn="try" maxlength="500" value="${esc(M.tryText)}" placeholder="What a customer might write"><button type="button" class="ws-btn" data-cn="try-go" ${busy ? 'disabled' : ''}>${busy === 'try' ? 'Checking…' : 'Try'}</button></div>
      ${t ? `<div class="cn-msg-rodo">${t.lines.length ? t.lines.map(l => `<p>${esc(l)}</p>`).join('') : '<p>BaseLattice would only keep the message.</p>'}${t.replies.map(r => `<p class="cn-bubble out">${esc(r.text)}</p>`).join('')}<p class="cn-note">Only a try: nothing was saved or sent.</p></div>` : ''}</div>`;
  }

  // One row, like an app in ChatGPT's list: the logo, the name and one line; at the end a plain + that opens the
  // connect window, "Setting up" while it is set up, or a green tick once connected. WhatsApp and Instagram open their
  // page from the row; a row of more connectors opens the window from anywhere on it.
  function row(kind, name, about, status, href) {
    const side = status === 'connected' ? `<span class="cn-done" title="Connected">${TICK}<span class="vh">Connected</span></span>`
      : status === 'requested' ? '<span class="cn-side">Setting up</span>'
      : `<button type="button" class="cn-plus${href ? '' : ' cn-stretch'}" data-cn="open" data-k="${esc(kind)}" aria-label="Connect ${esc(name)}">${PLUS}</button>`;
    const body = `${logo(kind)}<span class="cn-item-text"><span class="cn-name">${esc(name)}</span><span class="cn-about">${esc(about)}</span></span>`;
    return `<li class="cn-item${href || status === 'off' ? ' tap' : ''}">${href ? `<a class="cn-item-main" href="${esc(href)}">${body}</a>` : `<div class="cn-item-main">${body}</div>`}${side}</li>`;
  }

  function list() {
    const waiting = V.connectors.filter(c => c.status === 'requested').length + V.more.filter(m => m.asked).length;
    return `<div class="cn cn-home">
      <p class="ws-lede" data-head-sub>Where your customers reach you. Connect one and BaseLattice puts each message in the right module.</p>
      <ul class="cn-list">${V.connectors.map(c => row(c.kind, c.name, c.modules.length ? `Linked to ${c.modules.map(modName).join(', ')}` : c.about, c.status, `#connectors?c=${c.kind}`)).join('')}</ul>
      <section class="cn-more" aria-labelledby="cn-more-h"><h2 id="cn-more-h">More connectors</h2>
        <ul class="cn-list">${V.more.map(m => row(m.kind, m.name, m.about, m.asked ? 'requested' : 'off', '')).join('')}</ul></section>
      ${waiting ? `<p class="cn-note">BaseLattice tells you in the chat when ${waiting === 1 ? 'it’s' : 'they’re'} ready.</p>` : ''}
      <p class="cn-note">Something else? <button type="button" class="ws-link" data-cn="ask">Ask BaseLattice</button></p>
    </div>`;
  }

  function header(c) {
    const back = q().get('error'), self = V.meta?.[c.kind]?.ready;
    return `<div class="cn-head"><a class="cn-back" href="#connectors">‹ Connectors</a>
      <div class="cn-head-row">${logo(c.kind)}<div class="cn-head-text"><h2>${esc(c.name)}</h2><span class="cn-about">${esc(c.needs)}</span></div>${chip(c.status)}</div>
      ${back ? `<p class="cn-note" role="alert">${esc(back)}</p>` : ''}
      ${c.status === 'connected' ? connected(c) : c.status === 'requested' && !self ? fallback(c) : c.kind === 'whatsapp' ? whatsappGuide(c) : instagramGuide(c)}</div>`;
  }

  function stepsNav(c, step) {
    return `<nav class="cn-steps" aria-label="Set up ${esc(c.name)}">${STEPS.map(([k, label, short]) => `<a href="#connectors?c=${esc(c.kind)}&s=${k}" class="cn-step${k === step ? ' on' : ''}"${k === step ? ' aria-current="step"' : ''}${short === label ? '' : ` aria-label="${esc(label)}"`}>${short === label ? esc(label) : `<span class="ws-wide-only">${esc(label)}</span><span class="ws-narrow-only">${esc(short)}</span>`}</a>`).join('')}</nav>`;
  }

  function linkStep(c) {
    const on = new Set(draft.modules || c.modules);
    if (!V.modules.length) return '<section class="cn-panel"><p class="cn-note">No modules yet. Ask BaseLattice for one, then link it here.</p></section>';
    return `<section class="cn-panel"><h3>Which modules get ${esc(c.name)} messages?</h3><p class="cn-about">BaseLattice reads each message and sends it to the module it belongs to.</p>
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
      <p class="cn-label">When</p><div class="cn-box">${logo(c.kind, 'small')}<b>A ${esc(c.name)} message comes</b></div>
      <p class="cn-label"><label for="cn-check">BaseLattice checks</label></p><textarea id="cn-check" class="cn-box" data-cn="fl-check" rows="2" maxlength="300">${esc(f.check)}</textarea>
      <p class="cn-label">Then</p>
      <ol class="cn-flow">${f.steps.map((s, i) => stepRow(mod, f.steps, s, i)).join('')}</ol>
      <div class="cn-actions">${f.steps.length < 8 ? '<button type="button" class="ws-btn ghost" data-cn="st-add">+ Add a step</button>' : ''}<button type="button" class="ws-btn primary" data-cn="save-flow" data-m="${esc(key)}" ${busy ? 'disabled' : ''}>${busy === 'flow' ? 'Saving…' : 'Save flow'}</button><button type="button" class="ws-link" data-cn="ask-flow" data-m="${esc(key)}">Tell BaseLattice what to change</button></div>
      ${tryBox(c)}
    </section>`;
  }

  const fill = text => esc(String(text || '').replace(/\{\{(\w+)\}\}/g, (m, k) => (k === 'business' ? A.business?.() || '' : SAMPLE[k] ?? m)));
  function replyStep(c) {
    const r = draft.replies || (draft.replies = JSON.parse(JSON.stringify(c.replies)));
    const k = draft.replyKind, x = r[k];
    return `<section class="cn-panel">
      <div class="cn-pills" role="tablist" aria-label="Kind of reply">${V.replyKinds.map(t => `<button type="button" role="tab" class="cn-pill${t.key === k ? ' on' : ''}" aria-selected="${t.key === k}" data-cn="rp-kind" data-k="${esc(t.key)}">${esc(t.label)}</button>`).join('')}</div>
      <fieldset class="cn-modes"><legend>How BaseLattice replies</legend>${MODES.map(([v, l]) => `<label class="${x.mode === v ? 'on' : ''}"><input type="radio" name="cn-mode" data-cn="rp-mode" value="${v}" ${x.mode === v ? 'checked' : ''}><span>${esc(l)}</span></label>`).join('')}</fieldset>
      ${k === 'after_hours' ? `<div class="cn-hours"><label>Open from <input type="time" data-cn="rp-from" value="${esc(x.from || '09:00')}"></label><label>to <input type="time" data-cn="rp-to" value="${esc(x.to || '21:00')}"></label></div>` : ''}
      <p class="cn-label"><label for="cn-text">Message</label></p>
      <textarea id="cn-text" class="cn-box" data-cn="rp-text" rows="3" maxlength="600">${esc(x.text)}</textarea>
      <div class="cn-chips"><span>Add:</span>${FIELDS.map(([f, l]) => `<button type="button" class="cn-add" data-cn="rp-field" data-f="${f}">${esc(l)}</button>`).join('')}</div>
      <div class="cn-preview"><span class="cn-label">The customer sees</span><p class="cn-bubble" id="cn-bubble">${fill(x.text)}</p></div>
      <p class="cn-note">BaseLattice uses your own prices only, never promises what is out of stock, and stops when a customer says stop.</p>
      <div class="cn-actions"><button type="button" class="ws-btn primary" data-cn="save-replies" ${busy ? 'disabled' : ''}>${busy === 'replies' ? 'Saving…' : 'Save replies'}</button></div>
    </section>`;
  }

  function one(c) {
    if (draft.kind !== c.kind) { resetDraft(c.kind); M.tried = null; M.tryText = ''; }
    if (q().get('connected') === '1') { setTimeout(() => openDlg(c.kind, 'ready')); history.replaceState(null, '', `#connectors?c=${c.kind}`); }
    const step = STEPS.some(([k]) => k === q().get('s')) ? q().get('s') : c.modules.length ? 'flow' : 'link';
    if (!['connected', 'requested'].includes(c.status)) return `<div class="cn">${header(c)}<p class="cn-note">After connecting, you choose what BaseLattice does with each message and how it replies.</p></div>`;
    return `<div class="cn">${header(c)}${stepsNav(c, step)}${step === 'link' ? linkStep(c) : step === 'flow' ? flowStep(c) : step === 'messages' ? messagesStep(c) : replyStep(c)}
      ${c.status !== 'connected' ? `<p class="cn-note">Nothing is sent yet: the flow and the replies start once ${esc(c.name)} is connected.</p>` : ''}</div>`;
  }

  function page(api) {
    A = api;
    if (!V && !loading && !err) setTimeout(load);
    if (!V) return err ? `<p class="cn-note" role="alert">${esc(err)} <button type="button" class="ws-link" data-cn="reload">Try again</button></p>` : '<p class="ws-muted" role="status">Loading your connectors…</p>';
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
    click('[data-cn=open]', el => openDlg(el.dataset.k));
    if (!c) return;
    // The guide
    on('[data-cn=g-wa]', 'change', el => { G.whatsapp.app = el.value; A.draw(); });
    click('[data-cn=g-wa-done]', () => { G.whatsapp.app = 'business'; A.draw(); });
    on('[data-cn=g-ig]', 'change', el => { G.instagram.type = el.value; A.draw(); });
    click('[data-cn=g-ig-done]', () => { G.instagram.type = 'business'; A.draw(); });
    on('[data-cn=g-ig-allowed]', 'change', el => { G.instagram.allowed = el.checked; A.draw(); });
    click('[data-cn=ig-connect]', () => act('ig', async () => { const r = await A.call('/api/ws/connectors/instagram/start'); location.href = r.url; }));
    click('[data-cn=disconnect]', () => { if (confirm(`Disconnect ${c.name}? BaseLattice stops reading and replying until you connect it again.`)) act('disconnect', async () => { V = await A.call(`/api/ws/connectors/${c.kind}/disconnect`, {}); A.toast('Disconnected.'); }); });
    click('[data-cn=change]', () => { if (confirm(`Use another ${c.kind === 'whatsapp' ? 'number' : 'account'}? ${c.account || c.name} is disconnected first. Your modules, flow and replies stay.`)) act('disconnect', async () => { V = await A.call(`/api/ws/connectors/${c.kind}/disconnect`, {}); if (c.kind === 'whatsapp') { G.whatsapp.app = 'business'; openDlg('whatsapp'); } }); });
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

  window.BLConnectors = { page, after, reset: () => { dlg()?.close(); V = null; err = ''; busy = ''; resetDraft(''); M.list = null; M.err = ''; M.edits = {}; M.tried = null; G.whatsapp.app = ''; G.instagram.type = ''; G.instagram.allowed = false; } };
})();
