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
  const STATUS = { off: ['Not connected', ''], requested: ['The team is connecting it', 'wait'], connected: ['Connected', 'good'] };
  const MODES = [['off', 'Off'], ['draft', 'Draft for me'], ['auto', 'Send by itself']];
  const DO = [['add', 'Make a record in'], ['reply', 'Reply to the customer'], ['notify', 'Tell someone']];
  const FIELDS = [['name', 'Name'], ['number', 'Number'], ['items', 'Items'], ['total', 'Total'], ['business', 'Business name']];
  const SAMPLE = { name: 'Fatima', number: 'KO-0142', items: 'chicken biriyani for 20', total: 'AED 0.00', business: '' };
  const STEPS = [['link', 'Link to modules'], ['flow', 'Automation flow'], ['reply', 'Auto reply']];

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
          ${m.asked ? '<span class="cn-asked">Asked. The team will tell you in the chat.</span>' : `<button type="button" class="ws-btn small" data-cn="more" data-k="${esc(m.kind)}" ${busy ? 'disabled' : ''}>${busy === `more:${m.kind}` ? 'Asking…' : 'Ask the team'}</button>`}</div>`).join('')}</div>
        <p class="cn-note">Something else? <button type="button" class="ws-link" data-cn="ask">Ask Rodo</button></p>
      </section>
    </div>`;
  }

  function header(c) {
    const connect = c.status === 'off' ? `<div class="cn-connect"><label><span class="vh">Your ${esc(c.name)} number or account</span><input type="text" data-cn="number" value="${esc(draft.number)}" placeholder="${c.kind === 'whatsapp' ? '+971 …' : '@youraccount'}" maxlength="40"></label><button type="button" class="ws-btn primary" data-cn="connect" ${busy ? 'disabled' : ''}>${busy === 'connect' ? 'Asking…' : 'Ask the team to connect'}</button></div>` : '';
    return `<div class="cn-head"><a class="cn-back" href="#connectors">‹ Connectors</a>
      <div class="cn-head-row"><span class="cn-icon ${esc(c.kind)}">${ICON[c.kind] || ''}</span><div class="cn-head-text"><h2>${esc(c.name)}</h2><span class="cn-about">${esc(c.needs)}</span></div>${chip(c.status)}</div>
      ${connect}
      ${c.status === 'requested' ? '<p class="cn-note">The team connects your number with Meta, then tells you in the chat. You can set everything up meanwhile.</p>' : ''}</div>`;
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
    if (draft.kind !== c.kind) resetDraft(c.kind);
    const step = STEPS.some(([k]) => k === q().get('s')) ? q().get('s') : c.modules.length ? 'flow' : 'link';
    return `<div class="cn">${header(c)}${stepsNav(c, step)}${step === 'link' ? linkStep(c) : step === 'flow' ? flowStep(c) : replyStep(c)}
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
    click('[data-cn=connect]', () => act('connect', async () => { V = await A.call(`/api/ws/connectors/${c.kind}/connect`, { number: draft.number }); A.toast('Sent to the team. They connect it and tell you in the chat.'); }));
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

  window.BLConnectors = { page, after, reset: () => { V = null; err = ''; busy = ''; resetDraft(''); } };
})();
