/* Admin space: Clients (requirements ADM-3). A list, and one screen per client that answers:
   who is this, what do they have, what do they want, and what needs my attention?
   Server: server/admin-clients.js. */
(() => {
  const S = { list: null, loading: false, error: null, q: '', access: null };
  const VERDICT = { good: ['Looks good', 'v-good'], watch: ['Keep an eye on it', 'v-watch'], act: ['Needs you', 'v-act'] };
  const ICON = { people: '👥', doc: '📄', money: '💵', calendar: '📅', note: '📝', shield: '🛡️', box: '📦', chart: '📈', clock: '⏱️', chat: '💬' };
  const MOD_STATUS = { ACTIVE: 'In use', READY: 'Ready', TEST_MODE: 'Trying out', TESTING: 'Testing', AWAITING_CUSTOMER: 'Waiting for client', REVIEW_REQUIRED: 'Needs review', AWAITING_INTERNAL_REVIEW: 'Needs your review', APPROVED: 'Approved', BLOCKED: 'Blocked', VALIDATION_FAILED: 'Failed checks', DISABLED: 'Turned off', RETIRED: 'Retired' };
  const FIELD = { text: 'Text', longtext: 'Long text', number: 'Number', money: 'Money', date: 'Date', email: 'Email', phone: 'Phone', url: 'Link', select: 'Choice', yesno: 'Yes/No', ref: 'Link to' };
  const REQ = { recorded: 'Recorded', reviewing: 'Reviewing', accepted: 'Accepted', declined: 'Not planned', live: 'Live' };

  async function loadList(c) {
    S.loading = true; S.error = null;
    try { [S.list, S.access] = await Promise.all([c.api('/api/admin/clients').then(r => r.clients), c.api('/api/admin/access').catch(() => null)]); }
    catch (e) { S.error = e.status === 401 ? 'Your session ended. Refresh the page to sign in again.' : e.message; }
    finally { S.loading = false; }
    if (['clients', 'home'].includes(c.tab())) c.render();
  }
  const steps = (c, list) => `<ol class="cl-steps">${list.map(s => `<li class="${s.done ? 'done' : ''}"><i></i><span>${c.esc(s.label)}</span></li>`).join('')}</ol>`;

  /* ---------- documents as plain text, to download ---------- */
  const chatText = d => [`${d.business || 'Client'}: conversation with BaseLattice`, '',
    '== Onboarding ==', ...d.chat.onboarding.map(m => `${m.role === 'user' ? 'Owner' : 'BaseLattice'}: ${m.content}`), '',
    ...(d.chat.notes.length ? ['== What BaseLattice noted ==', ...d.chat.notes.map(n => `- ${n.text}`), ''] : []),
    ...(d.chat.rodo.length ? ['== In the workspace ==', ...d.chat.rodo.map(m => `${m.at ? `[${String(m.at).slice(0, 16).replace('T', ' ')}] ` : ''}${m.role === 'user' ? 'Owner' : 'BaseLattice'}: ${m.content}`)] : [])].join('\n');
  function planText(d) {
    const p = d.business_doc?.plan || {}, out = [`${p.business_name || d.business || 'Business'}: business plan (version ${d.business_doc?.version}${d.business_doc?.confirmed ? ', confirmed' : ''})`, ''];
    const walk = (v, depth = 0) => {
      const pad = '  '.repeat(depth);
      if (Array.isArray(v)) v.forEach(x => (x && typeof x === 'object' ? (out.push(`${pad}-`), walk(x, depth + 1)) : out.push(`${pad}- ${x}`)));
      else if (v && typeof v === 'object') Object.entries(v).forEach(([k, x]) => { const label = k.replace(/_/g, ' '); if (x && typeof x === 'object') { out.push(`${pad}${label}:`); walk(x, depth + 1); } else out.push(`${pad}${label}: ${x}`); });
    };
    walk(p);
    return out.join('\n');
  }
  const fileName = (d, what) => `${(d.business || 'client').replace(/[^\w-]+/g, '-').toLowerCase()}-${what}.txt`;

  const BACKGROUND = [
    ['jobs', 'Business checks', 'Every hour, without AI: overdue invoices, unpaid bills, late tasks. No AI cost.'],
    ['review', 'AI review', 'BaseLattice reads their records and plan and flags up to 3 things the checks miss. Uses AI.'],
    ['modules', 'Module suggestions', 'BaseLattice suggests new modules from what the business records. Uses AI.'],
  ];
  function backgroundHtml(c, d) {
    const b = d.background, ow = d.owner_watch;
    return `<section class="cl-box"><h3>BaseLattice behind the scenes</h3>
      <p class="sub">What BaseLattice may do for this client when nobody is chatting. It only reads; nothing is changed or sent until the owner says yes.</p>
      ${BACKGROUND.map(([k, name, help]) => `<label class="adm-check cl-bg"><input type="checkbox" data-cl-bg="${k}" ${b[k] ? 'checked' : ''}><span><b>${name}</b><br><span class="sub">${help}</span></span></label>`).join('')}
      <p class="sub">${ow ? `The owner has ${ow.enabled ? `turned BaseLattice watch on (${ow.cadence})` : 'not turned BaseLattice watch on yet, so checks and reviews wait for them'}.` : d.workspace ? 'The owner has not finished setting up their workspace, so nothing runs yet.' : 'No workspace yet, so nothing runs yet.'}${b.updated_at ? ` Changed ${c.esc(c.when(b.updated_at))}.` : ''}</p></section>`;
  }

  const challengeHtml = (c, d) => `<section class="cl-box"><h3>Test business</h3>
      <label class="adm-check"><input type="checkbox" id="cl-challenge" ${d.challenge ? 'checked' : ''}><span>This is a test business, not a real client</span></label>
      <p class="sub">Marked “Fake” in admin, left out of client counts and cost totals here, and takes no place. Its challenges are under <a href="#challengers">Challengers</a>.</p></section>`;

  function detailHtml(c, d) {
    const cm = d.comment, v = cm && VERDICT[cm.verdict];
    const w = d.workspace, req = d.wanted.requirements, open = d.wanted.requests.filter(r => !['live', 'declined'].includes(r.status));
    const ct = d.contract;
    const fold = (title, body, open = false) => `<details class="cl-fold"${open ? ' open' : ''}><summary>${title}</summary><div class="cl-fold-body">${body}</div></details>`;
    return `<div class="inv-head"><h2 id="dialog-title">${c.esc(d.business || '(no name yet)')}</h2><button class="inv-x" id="close" type="button" aria-label="Close">×</button></div>
      <p class="cl-who">${c.esc(d.email || 'No email yet')} · last active ${c.esc(c.when(d.updated_at))}</p>
      ${steps(c, d.steps)}
      <div class="cl-facts"><div><span>This month</span><b>$${Number(d.cost.month_usd || 0).toFixed(2)}</b></div><div><span>Credits left</span><b>${d.credits ? c.int(d.credits.left) : '–'}</b></div><div><span>Modules</span><b>${d.modules.length}</b></div><div><span>Open requests</span><b>${open.length}</b></div></div>
      <div class="cl-acts">
        <button class="btn" type="button" id="cl-ask">Ask BaseLattice how it went</button>
        ${w ? `<button class="btn ghost" type="button" id="cl-view" title="Opens their workspace in a new tab, signed in as the owner. No email is sent to them.">View as owner</button>` : ''}
      </div>
      ${w ? '<p class="sub cl-view-note">View as owner signs you in as them in a new tab. They get no email. What you add or change there is real, and messages to BaseLattice use their credits.</p>' : ''}

      ${d.allowance ? `<section class="cl-box"><div class="cl-box-top"><h3>AI included</h3>${d.allowance.out ? '<span class="tag">Used up: BaseLattice has stopped</span>' : ''}</div>
        <p><b>$${d.allowance.used.toFixed(2)}</b> of $${d.allowance.total.toFixed(2)} used${d.credits?.requested_at ? ' · <span class="price">asked you to contact them</span>' : ''}</p>
        <div class="ac-bar"><i style="width:${d.allowance.pct}%"></i></div>
        <button class="btn sm ghost" type="button" id="cl-more-ai">Add $10</button></section>` : ''}
      <section class="cl-box cl-comment ${v ? v[1] : ''}"><div class="cl-box-top"><h3>AI comment</h3>${v ? `<span class="tag">${v[0]}</span>` : ''}</div>
        ${cm ? `<p><b>${c.esc(cm.headline)}</b></p><p><span class="sub">Looking for:</span> ${c.esc(cm.looking_for)}</p><p><span class="sub">Why:</span> ${c.esc(cm.why)}</p>
          ${cm.todo.length ? `<p class="sub">For you to take care of</p><ul>${cm.todo.map(t => `<li>${c.esc(t)}</li>`).join('')}</ul>` : '<p class="sub">Nothing for you to do.</p>'}
          <p class="sub">Written ${c.esc(c.when(cm.at))} UTC.</p>` : '<p class="sub">No comment yet. BaseLattice reads this client and writes what they want, whether it looks good, and what to fix.</p>'}
        <button class="btn sm ghost" type="button" id="cl-comment">${cm ? 'Write a new comment' : 'Write AI comment'}</button></section>

      ${fold('Workspace and credits', `<div class="cl-grid">
        <section class="cl-box"><h3>Workspace</h3>${w ? `<p><b>${c.esc(w.name)}</b>${w.project ? ` · ${c.esc(w.project)}` : ''}</p>
          ${w.url ? `<div class="pil-url"><a class="mono" href="${c.esc(w.url)}" target="_blank" rel="noopener">${c.esc(w.url.replace(/^https?:\/\//, ''))}</a><button class="linkbtn" type="button" data-cl-copy="${c.esc(w.url)}">Copy</button></div>` : ''}
          <dl class="pil-facts"><div><dt>Module setup</dt><dd>${c.esc(w.stage || 'Pilot')}</dd></div><div><dt>Actions done</dt><dd>${w.progress.completed} of ${w.progress.total}</dd></div><div><dt>Last sign-in</dt><dd>${w.last_sign_in ? c.esc(c.when(w.last_sign_in)) : 'Never with a password'}</dd></div><div><dt>Team members</dt><dd>${c.int(w.team)}</dd></div><div><dt>Created</dt><dd>${c.esc(c.when(w.created_at).slice(0, 10))}</dd></div></dl>`
          : '<p class="sub">No workspace yet. It is created when the owner confirms their plan.</p>'}</section>
        <section class="cl-box"><h3>Credits and cost</h3>
          <dl class="pil-facts"><div><dt>BaseLattice credits used</dt><dd>${d.credits ? c.int(d.credits.used) : '0'}</dd></div><div><dt>Credits left</dt><dd>${d.credits ? `${c.int(d.credits.left)} of ${c.int(d.credits.granted)}` : 'Not started'}${d.credits?.requested_at ? ' · <span class="price">asked for more</span>' : ''}</dd></div>
          <div><dt>BaseLattice this month</dt><dd>${c.int(d.cost.rodo_month_calls)} AI calls · ${c.price(d.cost.rodo_month_usd)}</dd></div><div><dt>AI cost this month</dt><dd>${c.price(d.cost.month_usd)}</dd></div><div><dt>AI cost all time</dt><dd>${c.price(d.cost.total_usd)}</dd></div></dl></section>
      </div>`)}

      ${fold(`What they want${open.length ? ` · ${open.length} open` : ''}`, `<section class="cl-box"><h3>What they are looking for</h3>
        ${req?.total ? req.groups.filter(g => g.items.length).map(g => `<p class="pil-sh">${c.esc(g.label)}</p><ul>${g.items.map(i => `<li>${c.esc(i.title)}${i.details ? ` <span class="sub">· ${c.esc(i.details)}</span>` : ''}</li>`).join('')}</ul>`).join('') : ''}
        ${d.wanted.requests.length ? `<p class="pil-sh">Features and modules they asked for</p><ul>${d.wanted.requests.map(r => `<li>${c.esc(r.title)} <span class="tag">${c.esc(REQ[r.status] || r.status)}</span>${r.details ? `<br><span class="sub">${c.esc(r.details)}</span>` : ''}</li>`).join('')}</ul>` : ''}
        ${d.wanted.notes.length ? `<p class="pil-sh">From the onboarding notes</p><ul>${d.wanted.notes.map(n => `<li>${c.esc(n)}</li>`).join('')}</ul>` : ''}
        ${!req?.total && !d.wanted.requests.length && !d.wanted.notes.length ? '<p class="sub">Nothing noted yet.</p>' : ''}
        ${open.length ? `<p class="sub">Answer them on <a href="#pilots?record=${encodeURIComponent(d.id)}">Workspaces</a>, or ask BaseLattice.</p>` : ''}</section>`)}

      ${fold(`Modules · ${d.modules.length}`, `<section class="cl-box"><h3>Modules they have</h3>
        ${d.modules.length ? `<div class="cl-mods">${d.modules.map(m => `<article class="cl-mod"><div class="cl-mod-top"><span class="cl-ico" aria-hidden="true">${ICON[m.icon] || '📄'}</span><b>${c.esc(m.name)}</b><span class="tag">${c.esc(MOD_STATUS[m.status] || m.status)}</span></div>
          ${m.purpose ? `<p class="sub">${c.esc(m.purpose)}</p>` : ''}
          ${m.entities.map(e => `<div class="cl-ent"><p><b>${c.esc(e.name)}</b>${e.document ? ' <span class="sub">· prints as PDF</span>' : ''}</p><div class="cl-fields">${e.fields.map(f => `<span class="cl-field${f.list ? ' on' : ''}" title="${c.esc(FIELD[f.type] || f.type)}${f.required ? ', required' : ''}${f.list ? ', shown in the list' : ''}">${c.esc(f.label)}<small>${c.esc(FIELD[f.type] || f.type)}</small></span>`).join('')}</div></div>`).join('')}</article>`).join('')}</div>
          <p class="sub">Bold fields show in the list; the rest when a record is opened.</p>` : '<p class="sub">No modules made for them yet.</p>'}</section>`)}

      ${fold('Chat and plan', `<section class="cl-box"><h3>Documents</h3>
        <div class="cl-docs">
          <div class="cl-doc"><b>Chat doc</b><span class="sub">What they told BaseLattice: ${c.int(d.chat.onboarding.filter(m => m.role === 'user').length)} onboarding answers, ${c.int(d.chat.rodo.filter(m => m.role === 'user').length)} workspace messages</span><span class="adm-actions"><button class="linkbtn" type="button" data-cl-show="chat">Read</button><button class="linkbtn" type="button" id="cl-dl-chat">Download</button></span></div>
          <div class="cl-doc"><b>Business doc</b><span class="sub">${d.business_doc ? `Plan version ${d.business_doc.version}${d.business_doc.confirmed ? ', confirmed' : ', not confirmed yet'}` : 'No plan yet'}</span>${d.business_doc ? '<span class="adm-actions"><button class="linkbtn" type="button" data-cl-show="plan">Read</button><button class="linkbtn" type="button" id="cl-dl-plan">Download</button></span>' : ''}</div>
        </div>
        <div id="cl-doc-view"></div></section>`)}

      ${fold('BaseLattice behind the scenes', backgroundHtml(c, d))}

      ${fold(`Contract${ct ? (ct.sent_at ? ' · sent' : ' · not sent') : ''}`, `<section class="cl-box"><h3>Contract</h3>
        ${ct ? `<p><b>${c.esc(ct.title)}</b>${ct.sent_at ? ` · sent ${c.esc(ct.sent_at)}` : ' · <span class="price">not marked as sent</span>'}</p>${ct.note ? `<p class="sub">${c.esc(ct.note)}</p>` : ''}
          <p class="adm-actions">${ct.file ? `<a href="/api/admin/clients/${encodeURIComponent(d.id)}/contract/file">Download ${c.esc(ct.file.name)}</a>` : ''}${ct.link ? `<a href="${c.esc(ct.link)}" target="_blank" rel="noopener">Open link</a>` : ''}<button class="linkbtn" type="button" id="ct-remove">Remove</button></p>`
          : '<p class="sub">No contract recorded. Add the one you sent them.</p>'}
        <form class="formrow" id="ct-form">
          <div class="field"><label for="ct-title">Title</label><input id="ct-title" maxlength="120" value="${c.esc(ct?.title || 'Pilot agreement')}"></div>
          <div class="field"><label for="ct-sent">Sent on</label><input id="ct-sent" type="date" value="${c.esc(ct?.sent_at || '')}"></div>
          <div class="field"><label for="ct-link">Link (optional)</label><input id="ct-link" type="url" placeholder="https://…" value="${c.esc(ct?.link || '')}"></div>
          <div class="field"><label for="ct-note">Note (optional)</label><input id="ct-note" maxlength="500" value="${c.esc(ct?.note || '')}"></div>
          <div class="field"><label for="ct-file">PDF (optional, up to 3 MB)</label><input id="ct-file" type="file" accept="application/pdf"></div>
          <button class="btn sm" type="submit">Save contract</button>
        </form></section>`)}

      ${fold(d.challenge ? 'Test business · yes' : 'Test business', challengeHtml(c, d))}`;
  }

  async function openClient(c, id, trigger) {
    const d = await c.api(`/api/admin/clients/${encodeURIComponent(id)}`);
    c.openDialog(detailHtml(c, d), trigger);
    const box = document.getElementById('dialog');
    const reopen = async () => { c.closeDialog(); await openClient(c, id, trigger); };
    box.querySelectorAll('[data-cl-copy]').forEach(b => b.addEventListener('click', async () => { try { await navigator.clipboard.writeText(b.dataset.clCopy); c.notice('Link copied.'); } catch { prompt('Copy this address', b.dataset.clCopy); } }));
    document.getElementById('cl-comment').addEventListener('click', e => c.action(`cl-comment-${id}`, e.target, async () => { await c.api(`/api/admin/clients/${encodeURIComponent(id)}/comment`, {}); S.list = null; await reopen(); }, 'Comment written.', 'BaseLattice is reading this client…'));
    document.getElementById('cl-more-ai')?.addEventListener('click', e => c.action(`cl-ai-${id}`, e.target, async () => { await c.api(`/api/admin/clients/${encodeURIComponent(id)}/allowance`, { add_usd: 10 }); S.list = null; await reopen(); }, 'Added $10 of AI.', 'Adding…'));
    document.getElementById('cl-view')?.addEventListener('click', e => {
      const tab = window.open('about:blank', '_blank'); // open now, so the browser does not block it as a pop-up
      c.action(`cl-view-${id}`, e.target, async () => {
        try {
          const { url } = await c.api(`/api/admin/pilots/${encodeURIComponent(id)}/view`, {});
          if (tab) { tab.opener = null; tab.location.href = url; } else window.location.href = url;
        } catch (err) { tab?.close(); throw err; }
      }, 'Opened their workspace in a new tab.', 'Opening their workspace…');
    });
    document.getElementById('cl-ask').addEventListener('click', () => c.askRodo(`How did onboarding go for ${d.business || d.code}? Any blockers?`));
    document.getElementById('cl-dl-chat').addEventListener('click', () => c.download(fileName(d, 'chat'), chatText(d)));
    document.getElementById('cl-dl-plan')?.addEventListener('click', () => c.download(fileName(d, 'business-plan'), planText(d)));
    box.querySelectorAll('[data-cl-show]').forEach(b => b.addEventListener('click', () => {
      const view = document.getElementById('cl-doc-view');
      view.innerHTML = b.dataset.clShow === 'plan' ? c.planSummary(d.business_doc.plan)
        : `${d.chat.notes.length ? `<details class="adm-detail"><summary>What BaseLattice noted · ${d.chat.notes.length}</summary><ul>${d.chat.notes.map(n => `<li>${c.esc(n.text)}</li>`).join('')}</ul></details>` : ''}
           <details class="adm-detail" open><summary>Onboarding conversation</summary><div class="thread">${d.chat.onboarding.map(m => `<div class="say ${m.role === 'user' ? 'me' : 'ai'}">${c.esc(m.content)}</div>`).join('') || '<p class="sub">No messages.</p>'}</div></details>
           ${d.chat.rodo.length ? `<details class="adm-detail"><summary>In the workspace · ${d.chat.rodo.length} messages</summary><div class="thread">${d.chat.rodo.map(m => `<div class="say ${m.role === 'user' ? 'me' : 'ai'}">${c.esc(m.content)}</div>`).join('')}</div></details>` : ''}`;
      view.scrollIntoView({ block: 'start', behavior: 'smooth' });
    }));
    box.querySelectorAll('[data-cl-bg]').forEach(x => x.addEventListener('change', () => {
      const on = x.checked, name = BACKGROUND.find(([k]) => k === x.dataset.clBg)[1];
      c.action(`cl-bg-${id}-${x.dataset.clBg}`, x, async () => {
        try { await c.api(`/api/admin/clients/${encodeURIComponent(id)}/background`, { [x.dataset.clBg]: on }); }
        catch (err) { x.checked = !on; throw err; }
      }, `${name} ${on ? 'on' : 'off'}.`);
    }));
    document.getElementById('cl-challenge').addEventListener('change', e => {
      const on = e.target.checked;
      c.action(`cl-ch-${id}`, e.target, async () => {
        try { await c.api(`/api/admin/clients/${encodeURIComponent(id)}/challenge`, { challenge: on }); }
        catch (err) { e.target.checked = !on; throw err; }
        S.list = null;
      }, on ? 'Marked as a test business.' : 'Marked as a real client.');
    });
    document.getElementById('ct-remove')?.addEventListener('click', e => { if (confirm('Remove the contract record and its file?')) c.action(`ct-${id}`, e.target, async () => { await c.api(`/api/admin/clients/${encodeURIComponent(id)}/contract`, { remove: true }); S.list = null; await reopen(); }, 'Contract removed.'); });
    document.getElementById('ct-form').addEventListener('submit', e => {
      e.preventDefault();
      const file = document.getElementById('ct-file').files[0];
      const body = { title: document.getElementById('ct-title').value, sent_at: document.getElementById('ct-sent').value, link: document.getElementById('ct-link').value.trim(), note: document.getElementById('ct-note').value };
      c.action(`ct-${id}`, e.target, async () => {
        if (file) {
          if (file.size > 3e6) throw new Error('The PDF is larger than 3 MB.');
          const r = await fetch(`/api/admin/clients/${encodeURIComponent(id)}/contract/file?name=${encodeURIComponent(file.name)}`, { method: 'POST', headers: { 'Content-Type': 'application/pdf' }, body: file });
          const j = await r.json().catch(() => ({}));
          if (!r.ok) { const err = new Error(j.error || 'Could not upload the PDF.'); err.status = r.status; throw err; }
        }
        await c.api(`/api/admin/clients/${encodeURIComponent(id)}/contract`, body);
        S.list = null; await reopen();
      }, 'Contract saved.', 'Saving contract…');
    });
  }

  /* Who can start: test or production, places taken, and what holds back heavy use (server/access.js). */
  function accessHtml(c) {
    const a = S.access;
    if (!a) return '';
    const prod = a.mode === 'prod', u = a.usage, usd = n => `$${Number(n || 0).toFixed(2)}`;
    const state = !prod ? ['Test', 'Only people with an invitation code can start. Everyone else can ask for early access.']
      : a.full ? ['Early access', `All ${a.max} places are taken. New visitors read that traffic is high and leave their details. Send a code to those you take.`]
        : a.day_full ? ['Full for today', `${a.today} new client${a.today === 1 ? '' : 's'} today, the most you allow. Visitors read that traffic is high and can leave their details or come back tomorrow. It opens again at 00:00 UTC.`]
        : ['Open', `Anyone can start on the website. After ${a.max} clients it moves to early access by itself.`];
    return `<section class="ac" aria-label="Who can start">
      <div class="ac-top"><div><h2>New clients <span class="tag">${state[0]}</span></h2><p class="sub">${state[1]}</p></div>
        <div class="ac-seg" role="group" aria-label="Test or production">${[['test', 'Test'], ['prod', 'Production']].map(([k, l]) => `<button type="button" data-ac-mode="${k}" aria-pressed="${a.mode === k}">${l}</button>`).join('')}</div></div>
      <div class="ac-bar" role="img" aria-label="${a.used} of ${a.max} places taken"><i style="width:${Math.min(100, Math.round(a.used / a.max * 100))}%"></i></div>
      <p class="ac-count"><b>${a.used} of ${a.max}</b> places taken · ${a.onboarded} onboarded · ${a.going} in the interview now · ${a.today}${a.per_day ? ` of ${a.per_day}` : ''} new today</p>
      <details class="ac-more"><summary>Places and heavy use</summary>
        <form id="ac-form" class="ac-form">
          <div class="field"><label for="ac-max">Clients before early access</label><input id="ac-max" type="number" inputmode="numeric" min="1" max="1000" step="1" value="${a.max}" required></div>
          <div class="field"><label for="ac-day">New clients per day (0 = any)</label><input id="ac-day" type="number" inputmode="numeric" min="0" max="1000" step="1" value="${a.per_day}" required></div>
          <div class="field"><label for="ac-total">AI per client in total (US$, 0 = no limit)</label><input id="ac-total" type="number" inputmode="decimal" min="0" max="1000" step="0.5" value="${Number(u.client_total_usd)}" required></div>
          <div class="field"><label for="ac-usd">AI per client per day (US$)</label><input id="ac-usd" type="number" inputmode="decimal" min="0" max="1000" step="0.5" value="${Number(u.client_daily_usd)}" required></div>
          <button class="btn sm" type="submit">Save</button>
        </form>
        <p class="sub">A client who uses all of their total sees “Contact us” and BaseLattice stops for them until you add more in their sheet. A client who reaches the daily amount is told when BaseLattice can answer again. Their lists and records keep working.</p>
        <p class="sub">AI today: ${usd(u.today_usd)} of ${usd(u.daily_usd)} for everyone, ${usd(u.onboarding_today_usd)} of ${usd(u.onboarding_daily_usd)} for onboarding. This month: ${usd(u.month_usd)} of ${usd(u.monthly_usd)}. When a limit is reached, new visitors see the high traffic page. Change these on <a href="#cost">AI cost</a>.</p>
        <p class="sub">Counted from ${c.esc(c.when(a.since))} UTC. Businesses marked as test, in the client’s sheet, take no place.</p>
      </details></section>`;
  }
  function mountAccess(c) {
    const save = (el, body, done) => c.action('access', el, async () => { S.access = await c.api('/api/admin/access', body); c.render(); }, done);
    document.querySelectorAll('[data-ac-mode]').forEach(b => b.addEventListener('click', () => {
      if (b.dataset.acMode === S.access.mode) return;
      save(b, { mode: b.dataset.acMode }, b.dataset.acMode === 'prod' ? 'Production: anyone can start.' : 'Test: only people with a code can start.');
    }));
    document.getElementById('ac-form')?.addEventListener('submit', e => {
      e.preventDefault();
      save(e.target, { max: Number(document.getElementById('ac-max').value), per_day: Number(document.getElementById('ac-day').value), client_total_usd: Number(document.getElementById('ac-total').value), client_daily_usd: Number(document.getElementById('ac-usd').value) }, 'Saved.');
    });
  }

  /* Cards: logo, name, one line, total AI cost in burgundy; the biggest spenders first. */
  const money = n => `$${Number(n || 0).toFixed(2)}`;
  const bySpend = list => [...list].sort((a, b) => (b.total_usd || 0) - (a.total_usd || 0) || String(b.updated_at).localeCompare(String(a.updated_at)));
  const card = (c, x) => c.entityCard({
    kind: 'client', id: x.id, title: x.business || '(no name yet)',
    text: x.description || [x.stage, x.modules ? `${x.modules} module${x.modules === 1 ? '' : 's'}` : ''].filter(Boolean).join(' · '),
    logo: x.has_logo ? `/api/admin/clients/${encodeURIComponent(x.id)}/logo` : '',
    cost: money(x.total_usd), note: `${money(x.month_usd)} this month`,
  });
  const grid = (c, list) => `<div class="ec-grid">${list.map(x => card(c, x)).join('')}</div>`;

  (window.ADMIN_SPACES ||= []).push({
    ensure(c) { if (!S.list && !S.loading && !S.error) loadList(c); },
    homeHtml(c, n) {
      const head = `<div class="ec-head"><h2>Clients</h2><button class="btn sm" type="button" data-home-new="client">New client</button></div>`;
      if (S.error) return `<section class="ec-sec">${head}<p class="sub">Could not load clients: ${c.esc(S.error)}</p></section>`;
      if (!S.list) return `<section class="ec-sec">${head}<p class="sub">Loading…</p></section>`;
      const real = bySpend(S.list.filter(x => !x.challenge));
      return `<section class="ec-sec">${head}
        ${real.length ? grid(c, real.slice(0, n)) : '<p class="sub">No clients yet.</p>'}
        ${real.length > n ? `<button class="btn ghost ec-load" type="button" data-home-more="clients">Load more (${real.length - n} more)</button>` : ''}</section>`;
    },
    cardAction(c, act, id, trigger) {
      const x = (S.list || []).find(k => k.id === id);
      if (act === 'open') return c.action(`client-${id}`, trigger, () => openClient(c, id, trigger), '', 'Opening…');
      if (act === 'delete' && x) return Promise.resolve(c.deleteOnboarding(id, x.code, x.business || '(no name yet)', trigger)).then(() => { S.list = null; c.render(); });
    },
    key: 'clients', label: 'Clients', order: 10,
    badge: () => (S.list || []).filter(x => x.comment?.verdict === 'act').length,
    render(c) {
      // Simple on purpose (Dec 2026): a search box and one list; everything else is in the client's sheet.
      const head = `<div class="cl"><div class="cl-head"><h1 class="adm-h1">Clients</h1><button class="pg-add" type="button" id="cl-new" aria-label="New client" title="New client"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg></button></div>`;
      if (S.error) return `${head}<p class="msg err">Could not load clients: ${c.esc(S.error)} <button class="linkbtn" type="button" data-cl-retry>Try again</button></p></div>`;
      if (!S.list) return `${head}<p class="sub">Loading…</p></div>`;
      const q = S.q.trim().toLowerCase(), match = x => !q || `${x.business} ${x.email || ''} ${x.code}`.toLowerCase().includes(q);
      const real = bySpend(S.list.filter(x => !x.challenge && match(x))), fake = bySpend(S.list.filter(x => x.challenge && match(x)));
      const needs = x => x.comment?.verdict === 'act' || x.wanted > 0;
      return `${head}
        ${accessHtml(c)}
        <input class="cl-search" id="cl-q" type="search" value="${c.esc(S.q)}" placeholder="Search business, email or code" aria-label="Search clients">
        <p class="cl-count">${real.length} client${real.length === 1 ? '' : 's'}${real.filter(needs).length ? ` · ${real.filter(needs).length} need you` : ''} · biggest AI cost first</p>
        ${real.length ? grid(c, real) : `<p class="sub">${q ? 'No clients match.' : 'No clients yet. Use + to invite one.'}</p>`}
        ${fake.length ? `<details class="cl-fold cl-fakes"><summary>Test businesses · ${fake.length}</summary>${grid(c, fake)}</details>` : ''}</div>`;
    },
    mount(c) {
      if (!S.list && !S.loading && !S.error) loadList(c);
      mountAccess(c);
      document.querySelector('[data-cl-retry]')?.addEventListener('click', () => { S.error = null; c.render(); });
      // Search as you type; the box keeps focus and the cursor stays where it was.
      document.getElementById('cl-q')?.addEventListener('input', e => { const at = e.target.selectionStart; S.q = e.target.value; c.render(); const box = document.getElementById('cl-q'); box.focus(); box.setSelectionRange(at, at); });
      document.getElementById('cl-new')?.addEventListener('click', e => c.newClient(e.currentTarget));
      document.querySelectorAll('[data-client]').forEach(b => b.addEventListener('click', () => c.action(`client-${b.dataset.client}`, b, () => openClient(c, b.dataset.client, b), '', 'Opening…')));
      // A link like #clients?record=<id> opens that client.
      const record = new URLSearchParams(location.hash.split('?')[1] || '').get('record');
      if (record && S.list && document.getElementById('overlay').hidden) { history.replaceState(null, '', '#clients'); c.action(`client-${record}`, null, () => openClient(c, record), '', 'Opening…'); }
    },
    leave() { S.list = null; },
  });
})();
