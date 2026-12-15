/* Admin space: Clients (requirements ADM-3). A list, and one screen per client that answers:
   who is this, what do they have, what do they want, and what needs my attention?
   Server: server/admin-clients.js. */
(() => {
  const S = { list: null, loading: false, error: null, q: '' };
  const VERDICT = { good: ['Looks good', 'v-good'], watch: ['Keep an eye on it', 'v-watch'], act: ['Needs you', 'v-act'] };
  const ICON = { people: '👥', doc: '📄', money: '💵', calendar: '📅', note: '📝', shield: '🛡️', box: '📦', chart: '📈', clock: '⏱️', chat: '💬' };
  const MOD_STATUS = { ACTIVE: 'In use', READY: 'Ready', TEST_MODE: 'Trying out', TESTING: 'Testing', AWAITING_CUSTOMER: 'Waiting for client', REVIEW_REQUIRED: 'Needs review', AWAITING_INTERNAL_REVIEW: 'Needs your review', APPROVED: 'Approved', BLOCKED: 'Blocked', VALIDATION_FAILED: 'Failed checks', DISABLED: 'Turned off', RETIRED: 'Retired' };
  const FIELD = { text: 'Text', longtext: 'Long text', number: 'Number', money: 'Money', date: 'Date', email: 'Email', phone: 'Phone', url: 'Link', select: 'Choice', yesno: 'Yes/No', ref: 'Link to' };
  const REQ = { recorded: 'Recorded', reviewing: 'Reviewing', accepted: 'Accepted', declined: 'Not planned', live: 'Live' };

  async function loadList(c) {
    S.loading = true; S.error = null;
    try { S.list = (await c.api('/api/admin/clients')).clients; }
    catch (e) { S.error = e.status === 401 ? 'Your session ended. Refresh the page to sign in again.' : e.message; }
    finally { S.loading = false; }
    if (c.tab() === 'clients') c.render();
  }
  const steps = (c, list) => `<ol class="cl-steps">${list.map(s => `<li class="${s.done ? 'done' : ''}"><i></i><span>${c.esc(s.label)}</span></li>`).join('')}</ol>`;

  /* ---------- documents as plain text, to download ---------- */
  const chatText = d => [`${d.business || 'Client'}: conversation with Rodo`, '',
    '== Onboarding ==', ...d.chat.onboarding.map(m => `${m.role === 'user' ? 'Owner' : 'Rodo'}: ${m.content}`), '',
    ...(d.chat.notes.length ? ['== What Rodo noted ==', ...d.chat.notes.map(n => `- ${n.text}`), ''] : []),
    ...(d.chat.rodo.length ? ['== In the workspace ==', ...d.chat.rodo.map(m => `${m.at ? `[${String(m.at).slice(0, 16).replace('T', ' ')}] ` : ''}${m.role === 'user' ? 'Owner' : 'Rodo'}: ${m.content}`)] : [])].join('\n');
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
    ['review', 'AI review', 'Rodo reads their records and plan and flags up to 3 things the checks miss. Uses AI.'],
    ['modules', 'Module suggestions', 'Rodo suggests new modules from what the business records. Uses AI.'],
  ];
  function backgroundHtml(c, d) {
    const b = d.background, ow = d.owner_watch;
    return `<section class="cl-box"><h3>Rodo behind the scenes</h3>
      <p class="sub">What Rodo may do for this client when nobody is chatting. It only reads; nothing is changed or sent until the owner says yes.</p>
      ${BACKGROUND.map(([k, name, help]) => `<label class="adm-check cl-bg"><input type="checkbox" data-cl-bg="${k}" ${b[k] ? 'checked' : ''}><span><b>${name}</b><br><span class="sub">${help}</span></span></label>`).join('')}
      <p class="sub">${ow ? `The owner has ${ow.enabled ? `turned Rodo watch on (${ow.cadence})` : 'not turned Rodo watch on yet, so checks and reviews wait for them'}.` : d.workspace ? 'The owner has not finished setting up their workspace, so nothing runs yet.' : 'No workspace yet, so nothing runs yet.'}${b.updated_at ? ` Changed ${c.esc(c.when(b.updated_at))}.` : ''}</p></section>`;
  }

  const challengeHtml = (c, d) => `<section class="cl-box"><h3>Challenge business</h3>
      <label class="adm-check"><input type="checkbox" id="cl-challenge" ${d.challenge ? 'checked' : ''}><span>This is a made-up business QC uses to challenge Rodo, not a real client</span></label>
      <p class="sub">Marked “Fake” everywhere in admin and left out of client counts and cost totals here. Its challenges are under <a href="#challengers">Challengers</a>.</p></section>`;

  function detailHtml(c, d) {
    const cm = d.comment, v = cm && VERDICT[cm.verdict];
    const w = d.workspace, req = d.wanted.requirements, open = d.wanted.requests.filter(r => !['live', 'declined'].includes(r.status));
    const ct = d.contract;
    return `<div class="adm-dialog-head"><h2 id="dialog-title">${c.esc(d.business || '(no name yet)')}</h2><button class="btn sm ghost" id="close" type="button">Close</button></div>
      <p class="sub">${c.esc(d.email || 'No email yet')} · code <span class="mono">${c.esc(d.code)}</span> · started ${c.esc(c.when(d.created_at).slice(0, 10))} · last activity ${c.esc(c.when(d.updated_at))}</p>
      ${steps(c, d.steps)}

      <section class="cl-box cl-comment ${v ? v[1] : ''}"><div class="cl-box-top"><h3>AI comment</h3>${v ? `<span class="tag">${v[0]}</span>` : ''}</div>
        ${cm ? `<p><b>${c.esc(cm.headline)}</b></p><p><span class="sub">Looking for:</span> ${c.esc(cm.looking_for)}</p><p><span class="sub">Why:</span> ${c.esc(cm.why)}</p>
          ${cm.todo.length ? `<p class="sub">For you to take care of</p><ul>${cm.todo.map(t => `<li>${c.esc(t)}</li>`).join('')}</ul>` : '<p class="sub">Nothing for you to do.</p>'}
          <p class="sub">Written ${c.esc(c.when(cm.at))} UTC from what is below.</p>` : '<p class="sub">No comment yet. Rodo reads everything below and writes what this client is looking for, whether it looks good, and what you should test or fix.</p>'}
        <button class="btn sm" type="button" id="cl-comment">${cm ? 'Write a new comment' : 'Write AI comment'}</button></section>

      <div class="cl-grid">
        <section class="cl-box"><h3>Workspace</h3>${w ? `<p><b>${c.esc(w.name)}</b>${w.project ? ` · ${c.esc(w.project)}` : ''}</p>
          ${w.url ? `<div class="pil-url"><a class="mono" href="${c.esc(w.url)}" target="_blank" rel="noopener">${c.esc(w.url.replace(/^https?:\/\//, ''))}</a><button class="linkbtn" type="button" data-cl-copy="${c.esc(w.url)}">Copy</button></div>` : ''}
          <dl class="pil-facts"><div><dt>Module setup</dt><dd>${c.esc(w.stage || 'Pilot')}</dd></div><div><dt>Actions done</dt><dd>${w.progress.completed} of ${w.progress.total}</dd></div><div><dt>Last sign-in</dt><dd>${w.last_sign_in ? c.esc(c.when(w.last_sign_in)) : 'Never with a password'}</dd></div><div><dt>Team members</dt><dd>${c.int(w.team)}</dd></div><div><dt>Created</dt><dd>${c.esc(c.when(w.created_at).slice(0, 10))}</dd></div></dl>`
          : '<p class="sub">No workspace yet. It is created when the owner confirms their plan.</p>'}</section>
        <section class="cl-box"><h3>Credits and cost</h3>
          <dl class="pil-facts"><div><dt>Rodo credits used</dt><dd>${d.credits ? c.int(d.credits.used) : '0'}</dd></div><div><dt>Credits left</dt><dd>${d.credits ? `${c.int(d.credits.left)} of ${c.int(d.credits.granted)}` : 'Not started'}${d.credits?.requested_at ? ' · <span class="price">asked for more</span>' : ''}</dd></div>
          <div><dt>Rodo this month</dt><dd>${c.int(d.cost.rodo_month_calls)} AI calls · ${c.price(d.cost.rodo_month_usd)}</dd></div><div><dt>AI cost this month</dt><dd>${c.price(d.cost.month_usd)}</dd></div><div><dt>AI cost all time</dt><dd>${c.price(d.cost.total_usd)}</dd></div></dl></section>
      </div>

      ${backgroundHtml(c, d)}
      ${challengeHtml(c, d)}

      <section class="cl-box"><h3>Modules they have · ${d.modules.length}</h3>
        ${d.modules.length ? `<div class="cl-mods">${d.modules.map(m => `<article class="cl-mod"><div class="cl-mod-top"><span class="cl-ico" aria-hidden="true">${ICON[m.icon] || '📄'}</span><b>${c.esc(m.name)}</b><span class="tag">${c.esc(MOD_STATUS[m.status] || m.status)}</span></div>
          ${m.purpose ? `<p class="sub">${c.esc(m.purpose)}</p>` : ''}
          ${m.entities.map(e => `<div class="cl-ent"><p><b>${c.esc(e.name)}</b>${e.document ? ' <span class="sub">· prints as PDF</span>' : ''}</p><div class="cl-fields">${e.fields.map(f => `<span class="cl-field${f.list ? ' on' : ''}" title="${c.esc(FIELD[f.type] || f.type)}${f.required ? ', required' : ''}${f.list ? ', shown in the list' : ''}">${c.esc(f.label)}<small>${c.esc(FIELD[f.type] || f.type)}</small></span>`).join('')}</div></div>`).join('')}</article>`).join('')}</div>
          <p class="sub">Bold fields show in the list; the rest when a record is opened.</p>` : '<p class="sub">No modules made for them yet.</p>'}</section>

      <section class="cl-box"><h3>What they are looking for</h3>
        ${req?.total ? req.groups.filter(g => g.items.length).map(g => `<p class="pil-sh">${c.esc(g.label)}</p><ul>${g.items.map(i => `<li>${c.esc(i.title)}${i.details ? ` <span class="sub">· ${c.esc(i.details)}</span>` : ''}</li>`).join('')}</ul>`).join('') : ''}
        ${d.wanted.requests.length ? `<p class="pil-sh">Features and modules they asked for</p><ul>${d.wanted.requests.map(r => `<li>${c.esc(r.title)} <span class="tag">${c.esc(REQ[r.status] || r.status)}</span>${r.details ? `<br><span class="sub">${c.esc(r.details)}</span>` : ''}</li>`).join('')}</ul>` : ''}
        ${d.wanted.notes.length ? `<p class="pil-sh">From the onboarding notes</p><ul>${d.wanted.notes.map(n => `<li>${c.esc(n)}</li>`).join('')}</ul>` : ''}
        ${!req?.total && !d.wanted.requests.length && !d.wanted.notes.length ? '<p class="sub">Nothing noted yet.</p>' : ''}
        ${open.length ? `<p class="sub">${open.length} open. Answer them on <a href="#pilots?record=${encodeURIComponent(d.id)}">Workspaces</a>.</p>` : ''}</section>

      <section class="cl-box"><h3>Documents</h3>
        <div class="cl-docs">
          <div class="cl-doc"><b>Chat doc</b><span class="sub">What they told Rodo: ${c.int(d.chat.onboarding.filter(m => m.role === 'user').length)} onboarding answers, ${c.int(d.chat.rodo.filter(m => m.role === 'user').length)} workspace messages</span><span class="adm-actions"><button class="linkbtn" type="button" data-cl-show="chat">Read</button><button class="linkbtn" type="button" id="cl-dl-chat">Download</button></span></div>
          <div class="cl-doc"><b>Business doc</b><span class="sub">${d.business_doc ? `Plan version ${d.business_doc.version}${d.business_doc.confirmed ? ', confirmed' : ', not confirmed yet'}` : 'No plan yet'}</span>${d.business_doc ? '<span class="adm-actions"><button class="linkbtn" type="button" data-cl-show="plan">Read</button><button class="linkbtn" type="button" id="cl-dl-plan">Download</button></span>' : ''}</div>
        </div>
        <div id="cl-doc-view"></div></section>

      <section class="cl-box"><h3>Contract</h3>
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
        </form></section>`;
  }

  async function openClient(c, id, trigger) {
    const d = await c.api(`/api/admin/clients/${encodeURIComponent(id)}`);
    c.openDialog(detailHtml(c, d), trigger);
    const box = document.getElementById('dialog');
    const reopen = async () => { c.closeDialog(); await openClient(c, id, trigger); };
    box.querySelectorAll('[data-cl-copy]').forEach(b => b.addEventListener('click', async () => { try { await navigator.clipboard.writeText(b.dataset.clCopy); c.notice('Link copied.'); } catch { prompt('Copy this address', b.dataset.clCopy); } }));
    document.getElementById('cl-comment').addEventListener('click', e => c.action(`cl-comment-${id}`, e.target, async () => { await c.api(`/api/admin/clients/${encodeURIComponent(id)}/comment`, {}); S.list = null; await reopen(); }, 'Comment written.', 'Rodo is reading this client…'));
    document.getElementById('cl-dl-chat').addEventListener('click', () => c.download(fileName(d, 'chat'), chatText(d)));
    document.getElementById('cl-dl-plan')?.addEventListener('click', () => c.download(fileName(d, 'business-plan'), planText(d)));
    box.querySelectorAll('[data-cl-show]').forEach(b => b.addEventListener('click', () => {
      const view = document.getElementById('cl-doc-view');
      view.innerHTML = b.dataset.clShow === 'plan' ? c.planSummary(d.business_doc.plan)
        : `${d.chat.notes.length ? `<details class="adm-detail"><summary>What Rodo noted · ${d.chat.notes.length}</summary><ul>${d.chat.notes.map(n => `<li>${c.esc(n.text)}</li>`).join('')}</ul></details>` : ''}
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
      }, on ? 'Marked as a challenge business.' : 'Marked as a real client.');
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

  (window.ADMIN_SPACES ||= []).push({
    key: 'clients', label: 'Clients', order: 10,
    badge: () => (S.list || []).filter(x => x.comment?.verdict === 'act').length,
    render(c) {
      const head = `<h1 class="adm-h1">Clients</h1><p class="sub">Everyone who started onboarding. Open a client to see their workspace, modules, what they want, their documents, contract, credits and an AI comment.</p>`;
      if (S.error) return `${head}<p class="msg err">Could not load clients: ${c.esc(S.error)} <button class="linkbtn" type="button" data-cl-retry>Try again</button></p>`;
      if (!S.list) return `${head}<p class="sub">Loading…</p>`;
      const L = S.list.filter(x => !x.challenge), fakes = S.list.length - L.length, q = S.q.toLowerCase();
      const shown = S.list.filter(x => !q || `${x.business} ${x.email || ''} ${x.code}`.toLowerCase().includes(q));
      const attention = L.filter(x => ['act', 'watch'].includes(x.comment?.verdict) || x.wanted > 0).length;
      return `${head}
        <div class="stats">${c.stat('Clients', c.int(L.length), fakes ? `plus ${fakes} challenge business${fakes === 1 ? '' : 'es'}` : '')}${c.stat('With a workspace', c.int(L.filter(x => x.has_pilot).length))}${c.stat('Need a look', c.int(attention), 'open requests or AI flags')}${c.stat('AI cost this month', c.price(L.reduce((a, x) => a + x.month_usd, 0)), 'all clients')}</div>
        <form class="adm-queue" id="cl-find"><div class="field"><label for="cl-q">Find a client</label><input id="cl-q" type="search" value="${c.esc(S.q)}" placeholder="Business, email or code"></div><button class="btn sm" type="submit">Search</button></form>
        <div class="cl-list">${shown.map(x => { const v = x.comment && VERDICT[x.comment.verdict]; return `<button type="button" class="cl-card" data-client="${c.esc(x.id)}">
          <span class="cl-card-top"><b>${c.esc(x.business || '(no name yet)')}</b>${v ? `<span class="cl-dot ${v[1]}" title="${v[0]}"></span>` : ''}</span>
          <span class="sub">${c.esc(x.email || x.code)}</span>
          <span class="cl-chips">${x.challenge ? '<span class="tag ch-fake">Fake · challenge</span>' : ''}<span class="tag">${c.esc(x.stage)}</span>${x.modules ? `<span class="tag">${x.modules} module${x.modules === 1 ? '' : 's'}</span>` : ''}${x.wanted ? `<span class="tag">${x.wanted} open request${x.wanted === 1 ? '' : 's'}</span>` : ''}${x.contract ? '<span class="tag">Contract</span>' : ''}</span>
          ${x.comment ? `<span class="sub cl-head">${c.esc(x.comment.headline)}</span>` : ''}
          <span class="cl-card-foot"><span>${x.credits ? `${c.int(x.credits.used)} credits used` : 'No credits used'}</span><span>${c.price(x.month_usd)} this month</span></span></button>`; }).join('') || '<p class="sub">No clients match.</p>'}</div>`;
    },
    mount(c) {
      if (!S.list && !S.loading && !S.error) loadList(c);
      document.querySelector('[data-cl-retry]')?.addEventListener('click', () => { S.error = null; c.render(); });
      document.getElementById('cl-find')?.addEventListener('submit', e => { e.preventDefault(); S.q = document.getElementById('cl-q').value.trim(); c.render(); document.getElementById('cl-q')?.focus(); });
      document.querySelectorAll('[data-client]').forEach(b => b.addEventListener('click', () => c.action(`client-${b.dataset.client}`, b, () => openClient(c, b.dataset.client, b), '', 'Opening…')));
      // A link like #clients?record=<id> opens that client.
      const record = new URLSearchParams(location.hash.split('?')[1] || '').get('record');
      if (record && S.list && document.getElementById('overlay').hidden) { history.replaceState(null, '', '#clients'); c.action(`client-${record}`, null, () => openClient(c, record), '', 'Opening…'); }
    },
    leave() { S.list = null; },
  });
})();
