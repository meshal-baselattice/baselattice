/* Admin space: Research (Challenging Module CH-19 to CH-25).
   Research points: what to learn before Rodo can do more. Each has a category, a status
   (New → Researching → Strategy ready → Implementing → Done), the challenges it came from, and the
   outcome (what was learned, the strategy, the system change). Done needs a linked challenge that
   passed its retest, or a reason. Server: /api/admin/research in server/admin-research.js.
   window.ADMIN_RESEARCH_NEW(c, challengeId) opens a new point linked to a challenge (Challengers). */
(() => {
  const S = { data: null, error: null, loading: false, q: '', status: 'open', category: 'all', challenges: null };
  const label = (k, map) => (S.data?.[map] || {})[k] || k;
  const OUTCOME = [['learned', 'What was learned'], ['strategy', 'Strategy chosen'], ['system_change', 'System change it produced']];

  async function load(c) {
    S.loading = true;
    try { S.data = await c.api('/api/admin/research'); S.error = null; }
    catch (e) { S.error = e.message; }
    S.loading = false; c.render();
  }
  async function challenges(c) { try { S.challenges = (await c.api('/api/admin/challenges')).challenges; } catch { S.challenges = S.challenges || []; } return S.challenges; }
  const meta = async c => { if (!S.data) S.data = await c.api('/api/admin/research'); };

  function shown() {
    const q = S.q.toLowerCase();
    return (S.data?.points || []).filter(p =>
      (S.status === 'all' || (S.status === 'open' ? p.status !== 'done' : p.status === S.status)) &&
      (S.category === 'all' || p.category === S.category) &&
      (!q || [p.id, p.title, p.description, p.why, p.learned, p.strategy, p.system_change, ...(p.challenge_ids || [])].join(' ').toLowerCase().includes(q)));
  }

  function formHtml(c, p = {}) {
    const linked = new Set(p.challenge_ids || []);
    const sel = (id, map, cur) => `<select id="${id}">${Object.entries(map).map(([k, v]) => `<option value="${k}"${cur === k ? ' selected' : ''}>${c.esc(v)}</option>`).join('')}</select>`;
    return `<form id="rpf" class="ch-form">
      <div class="field"><label for="rpf-title">Title</label><input id="rpf-title" maxlength="160" required value="${c.esc(p.title || '')}" placeholder="What needs to be found out"></div>
      <div class="field"><label for="rpf-description">Description</label><textarea id="rpf-description" rows="3">${c.esc(p.description || '')}</textarea></div>
      <div class="field"><label for="rpf-why">Why it matters</label><textarea id="rpf-why" rows="2">${c.esc(p.why || '')}</textarea></div>
      <div class="field"><label for="rpf-category">Category</label>${sel('rpf-category', S.data.categories, p.category || 'research')}</div>
      <fieldset class="rp-links"><legend>Linked challenges</legend>${(S.challenges || []).map(x => `<label class="adm-check"><input type="checkbox" name="rpf-ch" value="${c.esc(x.id)}"${linked.has(x.id) ? ' checked' : ''}><span><b>${c.esc(x.id)}</b> ${c.esc(x.business)} <span class="sub">· ${c.esc(x.request.slice(0, 90))}</span></span></label>`).join('') || '<p class="sub">No challenges yet.</p>'}</fieldset>
      ${p.id ? OUTCOME.map(([k, l]) => `<div class="field"><label for="rpf-${k}">${l}</label><textarea id="rpf-${k}" rows="3">${c.esc(p[k] || '')}</textarea></div>`).join('') : ''}
      <button class="btn" type="submit">${p.id ? 'Save changes' : 'Add research point'}</button></form>`;
  }
  function formValues(withOutcome) {
    const v = id => document.getElementById(`rpf-${id}`).value;
    return { title: v('title'), description: v('description'), why: v('why'), category: v('category'),
      challenge_ids: [...document.querySelectorAll('input[name="rpf-ch"]:checked')].map(x => x.value),
      ...(withOutcome && Object.fromEntries(OUTCOME.map(([k]) => [k, v(k)]))) };
  }

  async function openNew(c, trigger, challengeId) {
    await Promise.all([meta(c), challenges(c)]);
    const from = S.challenges.find(x => x.id === challengeId);
    c.openDialog(`<div class="adm-dialog-head"><h2 id="dialog-title">New research point</h2><button class="btn sm ghost" id="close" type="button">Close</button></div>
      <p class="sub">Something to learn before BaseLattice can do more: from a challenge, or a business problem or technical limit you spotted.</p>
      ${formHtml(c, from ? { challenge_ids: [from.id], category: from.category, title: from.missing ? from.missing.slice(0, 160) : '', description: from.suggestion_unknown ? `BaseLattice could not name what is missing for: ${from.request}` : from.suggestion } : {})}`, trigger);
    document.getElementById('rpf').addEventListener('submit', e => {
      e.preventDefault();
      c.action('rp-new', e.target, async () => { const r = await c.api('/api/admin/research', formValues(false)); await load(c); await openPoint(c, r.point.id); }, 'Research point added.', 'Saving…');
    });
  }
  window.ADMIN_RESEARCH_NEW = (c, challengeId, trigger) => openNew(c, trigger, challengeId);

  function detailHtml(c, p, linked) {
    const block = (h, v) => `<div class="ch-block"><p class="pil-sh">${h}</p><p>${v ? c.esc(v).replace(/\n/g, '<br>') : '<span class="sub">—</span>'}</p></div>`;
    const passed = linked.some(x => x.status === 'closed');
    return `<div class="adm-dialog-head"><h2 id="dialog-title">${c.esc(p.id)} · ${c.esc(p.title)}</h2><button class="btn sm ghost" id="close" type="button">Close</button></div>
      <p class="cl-chips"><span class="tag">${c.esc(label(p.status, 'statuses'))}${p.done_by === 'retest' ? ' · retested' : p.done_by === 'manual' ? ' · closed by hand' : ''}</span><span class="tag">${c.esc(label(p.category, 'categories'))}</span></p>
      <p class="sub">Added ${c.esc(c.when(p.created_at))} · last change ${c.esc(c.when(p.updated_at))}</p>
      <section class="cl-box">${block('Description', p.description)}${block('Why it matters', p.why)}</section>
      <section class="cl-box"><h3>Linked challenges · ${linked.length}</h3>${linked.length ? `<ul>${linked.map(x => `<li><a href="#challengers" data-rp-ch="${c.esc(x.id)}">${c.esc(x.id)}</a> ${c.esc(x.business)} <span class="tag">${c.esc(x.status === 'closed' ? 'Retest passed' : x.status)}</span><br><span class="sub">${c.esc(x.request)}</span></li>`).join('')}</ul>` : '<p class="sub">Not linked to a challenge.</p>'}</section>
      <section class="cl-box"><h3>Outcome</h3>${OUTCOME.map(([k, l]) => block(l, p[k])).join('')}</section>
      ${p.done_reason ? `<section class="cl-box">${block('Closed by hand because', p.done_reason)}</section>` : ''}
      <section class="cl-box"><h3>Status</h3>
        <form class="formrow" id="rp-move"><div class="field"><label for="rp-status">Status</label><select id="rp-status">${Object.entries(S.data.statuses).map(([k, v]) => `<option value="${k}"${p.status === k ? ' selected' : ''}>${c.esc(v)}</option>`).join('')}</select></div>
          <div class="field" id="rp-reason-f" hidden><label for="rp-reason">Reason for closing by hand</label><input id="rp-reason" maxlength="500"></div>
          <button class="btn sm" type="submit">Save</button></form>
        <p class="sub">${passed ? 'A linked challenge passed its retest, so this can be marked Done.' : 'Done needs a linked challenge that passed its retest, or a reason.'}</p></section>
      <details class="adm-detail"><summary>Edit, link challenges and write the outcome</summary>${formHtml(c, p)}</details>
      <details class="adm-detail"><summary>History · ${(p.history || []).length}</summary><ul>${(p.history || []).slice().reverse().map(h => `<li>${c.esc(c.when(h.at))} · ${c.esc(h.what)}</li>`).join('')}</ul></details>`;
  }
  async function openPoint(c, id, trigger) {
    await Promise.all([meta(c), challenges(c)]);
    const r = await c.api(`/api/admin/research/${encodeURIComponent(id)}`);
    c.openDialog(detailHtml(c, r.point, r.challenges), trigger);
    const url = `/api/admin/research/${encodeURIComponent(id)}`;
    const after = async () => { await load(c); c.closeDialog(); await openPoint(c, id, trigger); };
    const passed = r.challenges.some(x => x.status === 'closed');
    const status = document.getElementById('rp-status');
    const showReason = () => { document.getElementById('rp-reason-f').hidden = !(status.value === 'done' && !passed); };
    status.addEventListener('change', showReason); showReason();
    document.getElementById('rp-move').addEventListener('submit', e => {
      e.preventDefault();
      c.action(`rp-${id}`, e.target, async () => { await c.api(url, { status: status.value, done_reason: document.getElementById('rp-reason').value }); await after(); }, 'Saved.');
    });
    document.getElementById('rpf').addEventListener('submit', e => { e.preventDefault(); c.action(`rp-${id}`, e.target, async () => { await c.api(url, formValues(true)); await after(); }, 'Changes saved.'); });
    document.querySelectorAll('[data-rp-ch]').forEach(a => a.addEventListener('click', e => { e.preventDefault(); c.closeDialog(); location.hash = `#challengers?record=${encodeURIComponent(a.dataset.rpCh)}`; }));
  }
  window.ADMIN_RESEARCH_OPEN = (c, id, trigger) => openPoint(c, id, trigger);

  (window.ADMIN_SPACES ||= []).push({
    key: 'research', label: 'Research', order: 26,
    render(c) {
      const head = `<h1 class="adm-h1">Research</h1><p class="sub">What needs to be learned before BaseLattice can do more: from challenges BaseLattice could not solve, or problems you spotted. Each point ends with what was learned, the strategy and the system change it produced.</p>`;
      if (S.error) return `${head}<p class="msg err">Could not load research: ${c.esc(S.error)} <button class="linkbtn" type="button" data-rp-retry>Try again</button></p>`;
      if (!S.data) return `${head}<p class="sub">Loading…</p>`;
      const n = S.data.counts, list = shown();
      const opt = (map, cur, extra) => extra + Object.entries(map).map(([k, v]) => `<option value="${k}"${cur === k ? ' selected' : ''}>${c.esc(v)}</option>`).join('');
      return `${head}
        <div class="stats">${c.stat('Open', c.int(n.open))}${c.stat('Researching', c.int(n.researching))}${c.stat('Strategy ready', c.int(n.strategy))}${c.stat('Done', c.int(n.done))}</div>
        <p class="adm-actions"><button class="btn sm" type="button" id="rp-add">New research point</button></p>
        <form class="adm-queue" id="rp-find">
          <div class="field"><label for="rp-q">Search</label><input id="rp-q" type="search" value="${c.esc(S.q)}" placeholder="Title, notes or challenge ID"></div>
          <div class="field"><label for="rp-fs">Status</label><select id="rp-fs">${opt(S.data.statuses, S.status, `<option value="open"${S.status === 'open' ? ' selected' : ''}>All open</option><option value="all"${S.status === 'all' ? ' selected' : ''}>Everything</option>`)}</select></div>
          <div class="field"><label for="rp-fc">Category</label><select id="rp-fc">${opt(S.data.categories, S.category, `<option value="all"${S.category === 'all' ? ' selected' : ''}>All categories</option>`)}</select></div>
          <button class="btn sm" type="submit">Search</button></form>
        <p class="sub">${list.length} shown of ${n.total}.</p>
        <div class="cl-list">${list.map(p => `<button type="button" class="cl-card" data-rp="${c.esc(p.id)}">
          <span class="cl-card-top"><b>${c.esc(p.id)}</b><span class="sub">${c.esc(c.when(p.updated_at).slice(0, 10))}</span></span>
          <span>${c.esc(p.title)}</span>
          ${p.why ? `<span class="sub cl-head">${c.esc(p.why.length > 140 ? `${p.why.slice(0, 140)}…` : p.why)}</span>` : ''}
          <span class="cl-chips"><span class="tag">${c.esc(label(p.status, 'statuses'))}</span><span class="tag">${c.esc(label(p.category, 'categories'))}</span>${(p.challenge_ids || []).length ? `<span class="tag">${p.challenge_ids.length} challenge${p.challenge_ids.length === 1 ? '' : 's'}</span>` : ''}</span></button>`).join('')
          || `<p class="sub">${n.total ? 'No research points match.' : 'No research points yet. Add one, or start one from a challenge.'}</p>`}</div>`;
    },
    mount(c) {
      if (!S.data && !S.loading && !S.error) load(c);
      document.querySelector('[data-rp-retry]')?.addEventListener('click', () => { S.error = null; c.render(); });
      document.getElementById('rp-find')?.addEventListener('submit', e => {
        e.preventDefault();
        S.q = document.getElementById('rp-q').value.trim(); S.status = document.getElementById('rp-fs').value; S.category = document.getElementById('rp-fc').value;
        c.render();
      });
      ['rp-fs', 'rp-fc'].forEach(id => document.getElementById(id)?.addEventListener('change', () => document.getElementById('rp-find').requestSubmit()));
      document.getElementById('rp-add')?.addEventListener('click', e => c.action('rp-add', e.target, () => openNew(c, e.target), '', 'Opening…'));
      document.querySelectorAll('[data-rp]').forEach(b => b.addEventListener('click', () => c.action(`rp-open-${b.dataset.rp}`, b, () => openPoint(c, b.dataset.rp, b), '', 'Opening…')));
      const record = new URLSearchParams(location.hash.split('?')[1] || '').get('record');
      if (record && S.data && document.getElementById('overlay').hidden) { history.replaceState(null, '', '#research'); c.action(`rp-open-${record}`, null, () => openPoint(c, record), '', 'Opening…'); }
    },
  });
})();
