/* Admin space: Challengers (Challenging Module, CH-10 to CH-18).
   Every challenge QC Claude ran against Rodo: the fake business, the incident, the module asked for,
   where Rodo stopped, what is missing and Rodo's suggested system change. Filter, open, download
   (Markdown, CSV, PDF), set priority and status, mark implemented with a note, record a retest.
   A challenge closes only when a retest of the same request passes.
   Server: /api/admin/challenges in server/admin-challenges.js. */
(() => {
  const S = { data: null, error: null, loading: false, q: '', status: 'open', category: 'all', clients: null };
  const PRI = { high: 'High', medium: 'Medium', low: 'Low' };
  const FIELDS = [
    ['business', 'Fake business', 'input', 'Name of the made-up business'],
    ['story', 'Story', 'area', 'What it does, its customers, how it makes money, its risks'],
    ['team', 'Team', 'area', 'Made-up people and their roles'],
    ['incident', 'Incident', 'area', 'The event that created the need'],
    ['request', 'Module requested', 'area', 'QC’s exact words, as a customer would say it'],
    ['rodo_did', 'What BaseLattice did', 'area', 'What it tried and produced, if anything'],
    ['stopped_at', 'Where it stopped', 'area', 'The precise stopping point'],
    ['missing', 'Missing capability', 'area', 'What the system cannot do today, in plain words'],
    ['suggestion', 'BaseLattice’s suggested system change', 'area', 'Infrastructure, backend, frontend, data or integration change that makes this automatic next time'],
    ['exchange', 'Original exchange', 'area', 'Paste the chat with BaseLattice (optional)'],
  ];
  const label = (k, map) => (S.data?.[map] || {})[k] || k;
  const isOpen = x => !['closed', 'rejected'].includes(x.status);

  async function load(c) {
    S.loading = true;
    try { S.data = await c.api('/api/admin/challenges'); S.error = null; }
    catch (e) { S.error = e.message; }
    S.loading = false; c.render();
  }
  function shown() {
    const q = S.q.toLowerCase();
    return (S.data?.challenges || []).filter(x =>
      (S.status === 'all' || (S.status === 'open' ? isOpen(x) : x.status === S.status)) &&
      (S.category === 'all' || x.category === S.category) &&
      (!q || FIELDS.map(([k]) => x[k]).concat(x.id, x.implemented_note).join(' ').toLowerCase().includes(q)));
  }

  /* ---------- downloads (CH-13): one, the filtered set or all, as Markdown, CSV or PDF ---------- */
  const suggestionOf = x => x.suggestion || (x.suggestion_unknown ? 'Unknown, needs research.' : '(none yet)');
  function md(list) {
    return list.map(x => [
      `# ${x.id} · ${x.business}`, '',
      `- Date: ${x.date}`, `- Category: ${label(x.category, 'categories')}`, `- Priority: ${PRI[x.priority] || 'Not set'}`,
      `- Effort guess: ${x.effort ? `${x.effort} (a guess)` : 'Not set'}`, `- Status: ${label(x.status, 'statuses')}`, '',
      ...[['Story', x.story], ['Team', x.team], ['Incident', x.incident], ['Module requested', x.request], ['What BaseLattice did', x.rodo_did], ['Where it stopped', x.stopped_at], ['Missing capability', x.missing], ['BaseLattice’s suggested system change', suggestionOf(x)]]
        .flatMap(([h, v]) => [`## ${h}`, '', v || '—', '']),
      ...(x.implemented_note ? ['## What was implemented', '', x.implemented_note, ''] : []),
      ...(x.retests?.length ? ['## Retests', '', ...x.retests.map(r => `- ${r.at.slice(0, 10)}: ${r.result.toUpperCase()}${r.stopped_at ? ` · stopped at: ${r.stopped_at}` : ''}${r.note ? ` · ${r.note}` : ''}`), ''] : []),
      ...(x.reject_reason ? ['## Rejected because', '', x.reject_reason, ''] : []),
      ...(x.exchange ? ['## Original exchange', '', x.exchange, ''] : []),
    ].join('\n')).join('\n---\n\n');
  }
  function csv(list) {
    const cols = ['id', 'date', 'business', 'story', 'team', 'incident', 'request', 'rodo_did', 'stopped_at', 'missing', 'suggestion', 'category', 'priority', 'effort', 'status', 'implemented_note', 'last_retest'];
    const cell = v => `"${String(v ?? '').replace(/"/g, '""')}"`;
    return [cols.join(','), ...list.map(x => cols.map(k => cell(
      k === 'suggestion' ? suggestionOf(x) : k === 'category' ? label(x.category, 'categories') : k === 'status' ? label(x.status, 'statuses')
        : k === 'last_retest' ? (x.retests?.length ? `${x.retests.at(-1).at.slice(0, 10)} ${x.retests.at(-1).result}` : '') : x[k])).join(','))].join('\r\n');
  }
  function pdf(c, list, title) {
    const w = window.open('', '_blank');
    if (!w) { c.notice('Allow pop-ups for this site to make the PDF.', 'error'); return; }
    const block = (h, v) => `<h3>${c.esc(h)}</h3><p>${c.esc(v || '—').replace(/\n/g, '<br>')}</p>`;
    const body = list.map(x => `<section><h2>${c.esc(x.id)} · ${c.esc(x.business)}</h2>
      <p class="meta">${c.esc(x.date)} · ${c.esc(label(x.category, 'categories'))} · Priority ${c.esc(PRI[x.priority] || 'not set')} · Effort guess ${c.esc(x.effort || 'not set')} · ${c.esc(label(x.status, 'statuses'))}</p>
      ${block('Story', x.story)}${block('Team', x.team)}${block('Incident', x.incident)}${block('Module requested', x.request)}${block('What BaseLattice did', x.rodo_did)}${block('Where it stopped', x.stopped_at)}${block('Missing capability', x.missing)}${block('BaseLattice’s suggested system change', suggestionOf(x))}
      ${x.implemented_note ? block('What was implemented', x.implemented_note) : ''}${x.retests?.length ? block('Retests', x.retests.map(r => `${r.at.slice(0, 10)}: ${r.result}${r.stopped_at ? ` (stopped at: ${r.stopped_at})` : ''}${r.note ? ` ${r.note}` : ''}`).join('\n')) : ''}
      ${x.reject_reason ? block('Rejected because', x.reject_reason) : ''}</section>`).join('');
    w.document.write(`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${c.esc(title)}</title>
      <style>@page{margin:16mm}body{font:14px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Helvetica,Arial,sans-serif;color:#111;max-width:760px;margin:28px auto;padding:0 20px}
      .logo{height:40px;margin-bottom:20px}h1{font-size:24px;margin:0 0 4px}h2{font-size:18px;margin:0 0 4px}h3{font-size:13px;margin:14px 0 2px;text-transform:uppercase;letter-spacing:.04em;color:#444}p{margin:0 0 8px}.meta{color:#555}
      section{border-top:2px solid #111;padding-top:14px;margin-top:22px;break-inside:avoid-page}section+section{break-before:page}
      .bar{position:sticky;top:0;display:flex;justify-content:flex-end;padding:10px 0;background:#fff}.bar button{font:inherit;padding:8px 16px;border-radius:999px;border:1px solid #111;background:#111;color:#fff;cursor:pointer}
      @media print{.bar{display:none}body{margin:0}}</style></head>
      <body><div class="bar"><button onclick="print()">Save as PDF</button></div><img class="logo" src="${location.origin}/admin/assets/bl-logo-orbitron.png" alt="BaseLattice"><h1>${c.esc(title)}</h1><p class="meta">Challenging Module · ${list.length} challenge${list.length === 1 ? '' : 's'} · ${new Date().toISOString().slice(0, 10)}</p>${body}</body></html>`);
    w.document.close();
  }
  function download(c, list, format, name) {
    if (!list.length) { c.notice('No challenges to download.', 'error'); return; }
    const day = new Date().toISOString().slice(0, 10);
    if (format === 'pdf') return pdf(c, list, name);
    if (format === 'csv') return c.download(`baselattice-challenges-${day}.csv`, '﻿' + csv(list), 'text/csv;charset=utf-8');
    c.download(list.length === 1 ? `${list[0].id}.md` : `baselattice-challenges-${day}.md`, md(list), 'text/markdown;charset=utf-8');
  }

  /* ---------- the form (add and edit) ---------- */
  function formHtml(c, x = {}) {
    const tenants = (S.clients || []).filter(t => t.challenge || t.id === x.tenant_id);
    const sel = (id, map, cur, none) => `<select id="${id}">${none ? `<option value="">${none}</option>` : ''}${Object.entries(map).map(([k, v]) => `<option value="${c.esc(k)}"${cur === k ? ' selected' : ''}>${c.esc(v)}</option>`).join('')}</select>`;
    return `<form id="chf" class="ch-form">
      ${FIELDS.map(([k, name, kind, hint]) => `<div class="field"><label for="chf-${k}">${name}</label>${kind === 'input'
        ? `<input id="chf-${k}" maxlength="160" value="${c.esc(x[k] || '')}" placeholder="${c.esc(hint)}"${k === 'business' ? ' required' : ''}>`
        : `<textarea id="chf-${k}" rows="${k === 'exchange' ? 6 : 3}" placeholder="${c.esc(hint)}"${k === 'request' ? ' required' : ''}>${c.esc(x[k] || '')}</textarea>`}</div>`).join('')}
      <label class="adm-check"><input type="checkbox" id="chf-unknown"${x.suggestion_unknown ? ' checked' : ''}> BaseLattice could not name the missing technology: unknown, needs research</label>
      <div class="ch-row">
        <div class="field"><label for="chf-date">Date run</label><input id="chf-date" type="date" value="${c.esc(x.date || new Date().toISOString().slice(0, 10))}"${x.id ? ' disabled' : ''}></div>
        <div class="field"><label for="chf-category">Category</label>${sel('chf-category', S.data.categories, x.category || 'technical')}</div>
        <div class="field"><label for="chf-priority">Priority</label>${sel('chf-priority', PRI, x.priority, 'Not set')}</div>
        <div class="field"><label for="chf-effort">Effort guess</label>${sel('chf-effort', { S: 'S (small)', M: 'M (medium)', L: 'L (large)' }, x.effort, 'Not set')}</div>
      </div>
      <div class="field"><label for="chf-tenant">Test business in Clients</label><select id="chf-tenant"><option value="">None</option>${tenants.map(t => `<option value="${c.esc(t.id)}"${x.tenant_id === t.id ? ' selected' : ''}>${c.esc(t.business || t.code)}</option>`).join('')}</select>
        <p class="sub">Only clients marked as a test business in their Clients sheet are listed.</p></div>
      <button class="btn" type="submit">${x.id ? 'Save changes' : 'Save challenge'}</button></form>`;
  }
  function formValues() {
    const v = id => document.getElementById(`chf-${id}`).value;
    const out = Object.fromEntries(FIELDS.map(([k]) => [k, v(k)]));
    Object.assign(out, { suggestion_unknown: document.getElementById('chf-unknown').checked, category: v('category'), priority: v('priority') || null, effort: v('effort') || null, tenant_id: v('tenant') || null });
    if (!document.getElementById('chf-date').disabled) out.date = v('date');
    return out;
  }
  async function clientsFor(c) { if (!S.clients) { try { S.clients = (await c.api('/api/admin/clients')).clients; } catch { S.clients = []; } } }

  async function openNew(c, trigger) {
    await clientsFor(c);
    c.openDialog(`<div class="adm-dialog-head"><h2 id="dialog-title">New challenge</h2><button class="btn sm ghost" id="close" type="button">Close</button></div>
      <p class="sub">Write it so it makes sense without the chat. A challenge stays New until it has BaseLattice’s suggestion or “unknown, needs research”.</p>
      ${formHtml(c)}
      <details class="adm-detail"><summary>Or import from a QC run (JSON)</summary>
        <p class="sub">Paste one challenge, a list, or { "challenges": [...] }. Fields: business, story, team, incident, request, rodo_did, stopped_at, missing, suggestion, suggestion_unknown, category, priority, effort, date, exchange.</p>
        <form id="chi"><div class="field"><label for="chi-json">JSON</label><textarea id="chi-json" rows="6" required></textarea></div><button class="btn sm" type="submit">Import</button></form></details>`, trigger);
    document.getElementById('chf').addEventListener('submit', e => { e.preventDefault(); c.action('ch-new', e.target, async () => { const r = await c.api('/api/admin/challenges', formValues()); await load(c); openChallenge(c, r.challenge.id); }, 'Challenge saved.', 'Saving…'); });
    document.getElementById('chi').addEventListener('submit', e => {
      e.preventDefault();
      c.action('ch-import', e.target, async () => {
        let j; try { j = JSON.parse(document.getElementById('chi-json').value); } catch { throw new Error('That is not valid JSON.'); }
        const challenges = Array.isArray(j) ? j : Array.isArray(j.challenges) ? j.challenges : [j];
        const r = await c.api('/api/admin/challenges', { challenges });
        c.closeDialog(); await load(c); c.notice(`Imported ${r.saved.length}: ${r.saved.join(', ')}.`);
      }, '', 'Importing…');
    });
  }

  /* ---------- one challenge (CH-12, CH-14 to CH-16) ---------- */
  function detailHtml(c, x, research = []) {
    const tenant = (S.clients || []).find(t => t.id === x.tenant_id);
    const block = (h, v, cls = '') => `<div class="ch-block ${cls}"><p class="pil-sh">${h}</p><p>${v ? c.esc(v).replace(/\n/g, '<br>') : '<span class="sub">—</span>'}</p></div>`;
    const done = ['closed', 'rejected'].includes(x.status);
    return `<div class="adm-dialog-head"><h2 id="dialog-title">${c.esc(x.id)} · ${c.esc(x.business)}</h2><button class="btn sm ghost" id="close" type="button">Close</button></div>
      <p class="cl-chips"><span class="tag">${c.esc(label(x.status, 'statuses'))}</span><span class="tag">${c.esc(label(x.category, 'categories'))}</span><span class="tag">Priority: ${c.esc(PRI[x.priority] || 'not set')}</span><span class="tag">Effort guess: ${c.esc(x.effort || 'not set')}</span><span class="tag ch-fake">Fake business</span></p>
      <p class="sub">Run ${c.esc(x.date)} · last change ${c.esc(c.when(x.updated_at))}${tenant ? ` · <a href="#clients?record=${encodeURIComponent(tenant.id)}">${c.esc(tenant.business || tenant.code)} in Clients</a>` : ''}</p>
      ${!x.suggestion && !x.suggestion_unknown ? '<p class="msg err">No suggestion yet. Add BaseLattice’s suggested change, or mark it “unknown, needs research”, so it can move on from New.</p>' : ''}

      <section class="cl-box ch-key">${block('Module requested', x.request)}${block('Where it stopped', x.stopped_at)}${block('Missing capability', x.missing)}${block('BaseLattice’s suggested system change', x.suggestion || (x.suggestion_unknown ? 'Unknown, needs research.' : ''), 'ch-suggest')}</section>
      <section class="cl-box">${block('Story', x.story)}${block('Team', x.team)}${block('Incident', x.incident)}${block('What BaseLattice did', x.rodo_did)}</section>
      ${x.implemented_note ? `<section class="cl-box">${block('What was implemented', x.implemented_note)}</section>` : ''}
      ${x.retests?.length ? `<section class="cl-box"><h3>Retests</h3><ul>${x.retests.map(r => `<li><b>${r.result === 'pass' ? 'Passed' : 'Failed'}</b> ${c.esc(c.when(r.at))}${r.stopped_at ? `<br><span class="sub">Stopped at: ${c.esc(r.stopped_at)}</span>` : ''}${r.note ? `<br><span class="sub">${c.esc(r.note)}</span>` : ''}</li>`).join('')}</ul></section>` : ''}
      ${x.reject_reason ? `<section class="cl-box">${block('Rejected because', x.reject_reason)}</section>` : ''}

      <section class="cl-box"><h3>Next step</h3>
        ${x.status === 'closed' ? '<p class="sub">Closed: a retest of the same request passed.</p>' : ''}
        ${!done ? `<form class="formrow" id="ch-move"><div class="field"><label for="ch-status">Status</label><select id="ch-status">${['new', 'triaged', 'research', 'strategy', 'implementing'].map(k => `<option value="${k}"${x.status === k ? ' selected' : ''}>${c.esc(label(k, 'statuses'))}</option>`).join('')}${x.status === 'implemented' ? `<option value="" selected>${c.esc(label('implemented', 'statuses'))}</option>` : ''}</select></div>
          <div class="field"><label for="ch-pri">Priority</label><select id="ch-pri"><option value="">Not set</option>${Object.entries(PRI).map(([k, v]) => `<option value="${k}"${x.priority === k ? ' selected' : ''}>${v}</option>`).join('')}</select></div>
          <button class="btn sm" type="submit">Save</button></form>` : ''}
        ${!done && x.status !== 'implemented' ? `<form id="ch-impl"><div class="field"><label for="ch-impl-note">Mark implemented: what system change was made</label><textarea id="ch-impl-note" rows="2" required></textarea></div><button class="btn sm" type="submit">Mark implemented</button></form>` : ''}
        ${x.status === 'implemented' ? `<form id="ch-retest"><p class="sub">Rerun the identical request against the updated system, then record what happened.</p>
          <div class="field"><label for="ch-rt-result">Result</label><select id="ch-rt-result"><option value="pass">Passed: BaseLattice built the module by itself</option><option value="fail">Failed</option></select></div>
          <div class="field" id="ch-rt-stop-f" hidden><label for="ch-rt-stop">Where BaseLattice stopped this time</label><textarea id="ch-rt-stop" rows="2"></textarea></div>
          <div class="field"><label for="ch-rt-note">Note (optional)</label><input id="ch-rt-note" maxlength="500"></div>
          <label class="adm-check"><input type="checkbox" id="ch-rt-same"> The retest used the same request, not an easier one</label>
          <button class="btn sm" type="submit">Record retest</button></form>` : ''}
        ${x.status === 'rejected' ? '<button class="btn sm ghost" type="button" id="ch-reopen">Reopen</button>' : ''}
        ${!done ? `<details class="adm-detail"><summary>Reject (outside BaseLattice’s direction)</summary><form id="ch-reject"><div class="field"><label for="ch-reject-why">Why</label><input id="ch-reject-why" maxlength="500" required></div><button class="btn sm ghost" type="submit">Reject</button></form></details>` : ''}
      </section>

      <section class="cl-box"><h3>Research points · ${research.length}</h3>
        ${research.length ? `<ul>${research.map(p => `<li><a href="#research?record=${encodeURIComponent(p.id)}" data-ch-rp="${c.esc(p.id)}">${c.esc(p.id)}</a> ${c.esc(p.title)} <span class="tag">${c.esc(p.status)}</span></li>`).join('')}</ul>` : '<p class="sub">None linked yet.</p>'}
        <button class="btn sm ghost" type="button" id="ch-rp-new">New research point from this challenge</button></section>

      <section class="cl-box"><h3>Download this challenge</h3><p class="adm-actions"><button class="linkbtn" type="button" data-ch-one="md">Markdown</button><button class="linkbtn" type="button" data-ch-one="csv">CSV</button><button class="linkbtn" type="button" data-ch-one="pdf">PDF</button></p></section>
      ${x.exchange ? `<details class="adm-detail"><summary>Original exchange</summary><pre class="ch-pre">${c.esc(x.exchange)}</pre></details>` : ''}
      <details class="adm-detail"><summary>Edit the record</summary>${formHtml(c, x)}</details>
      <details class="adm-detail"><summary>History · ${(x.history || []).length}</summary><ul>${(x.history || []).slice().reverse().map(h => `<li>${c.esc(c.when(h.at))} · ${c.esc(h.what)}</li>`).join('')}</ul></details>`;
  }
  async function openChallenge(c, id, trigger) {
    await clientsFor(c);
    const r = await c.api(`/api/admin/challenges/${encodeURIComponent(id)}`), x = r.challenge;
    c.openDialog(detailHtml(c, x, r.research || []), trigger);
    const url = `/api/admin/challenges/${encodeURIComponent(id)}`;
    const after = async () => { await load(c); c.closeDialog(); await openChallenge(c, id, trigger); };
    const on = (sel, ev, f) => document.getElementById(sel)?.addEventListener(ev, f);
    document.querySelectorAll('[data-ch-one]').forEach(b => b.addEventListener('click', () => download(c, [x], b.dataset.chOne, `${x.id} · ${x.business}`)));
    on('ch-rp-new', 'click', e => c.action(`ch-rp-${id}`, e.target, () => window.ADMIN_RESEARCH_NEW(c, id, trigger), '', 'Opening…'));
    document.querySelectorAll('[data-ch-rp]').forEach(a => a.addEventListener('click', e => { e.preventDefault(); c.closeDialog(); location.hash = `#research?record=${encodeURIComponent(a.dataset.chRp)}`; }));
    on('ch-move', 'submit', e => {
      e.preventDefault();
      const status = document.getElementById('ch-status').value, priority = document.getElementById('ch-pri').value || null;
      c.action(`ch-${id}`, e.target, async () => { await c.api(url, { priority, ...(status && { status }) }); await after(); }, 'Saved.');
    });
    on('ch-impl', 'submit', e => { e.preventDefault(); c.action(`ch-${id}`, e.target, async () => { await c.api(`${url}/implemented`, { note: document.getElementById('ch-impl-note').value }); await after(); }, 'Marked implemented. Now retest it.'); });
    on('ch-rt-result', 'change', e => { document.getElementById('ch-rt-stop-f').hidden = e.target.value !== 'fail'; });
    on('ch-retest', 'submit', e => {
      e.preventDefault();
      const result = document.getElementById('ch-rt-result').value;
      c.action(`ch-${id}`, e.target, async () => {
        await c.api(`${url}/retest`, { result, note: document.getElementById('ch-rt-note').value, stopped_at: document.getElementById('ch-rt-stop').value, same_request: document.getElementById('ch-rt-same').checked });
        await after();
      }, result === 'pass' ? 'Retest passed. Challenge closed.' : 'Retest failed. Back to implementing.');
    });
    on('ch-reject', 'submit', e => { e.preventDefault(); c.action(`ch-${id}`, e.target, async () => { await c.api(`${url}/reject`, { reason: document.getElementById('ch-reject-why').value }); await after(); }, 'Rejected.'); });
    on('ch-reopen', 'click', e => c.action(`ch-${id}`, e.target, async () => { await c.api(`${url}/reject`, { reopen: true }); await after(); }, 'Reopened.'));
    on('chf', 'submit', e => { e.preventDefault(); c.action(`ch-${id}`, e.target, async () => { await c.api(url, formValues()); await after(); }, 'Changes saved.'); });
  }

  (window.ADMIN_SPACES ||= []).push({
    key: 'challengers', label: 'Challengers', order: 25,
    badge: () => S.data?.counts?.retest || 0,
    render(c) {
      const head = `<div class="cl-head"><h1 class="adm-h1">Challengers</h1><button class="btn" type="button" id="ch-add">New challenge</button></div>
        <p class="sub ch-intro">Modules BaseLattice could not build for a made-up business. Each closes only when a retest of the same request passes.</p>`;
      if (S.error) return `<div class="cl">${head}<p class="msg err">Could not load challenges: ${c.esc(S.error)} <button class="linkbtn" type="button" data-ch-retry>Try again</button></p></div>`;
      if (!S.data) return `<div class="cl">${head}<p class="sub">Loading…</p></div>`;
      const n = S.data.counts, list = shown();
      const opt = (map, cur, extra) => extra + Object.entries(map).map(([k, v]) => `<option value="${k}"${cur === k ? ' selected' : ''}>${c.esc(v)}</option>`).join('');
      const tabs = [['open', 'Open', n.open], ['implemented', 'Waiting for retest', n.retest], ['closed', 'Closed', n.closed], ['all', 'All', n.total]];
      const isTab = tabs.some(t => t[0] === S.status);
      return `<div class="cl">${head}
        <div class="adm-seg cl-tabs" role="tablist">${tabs.map(([k, l, num]) => `<button type="button" role="tab" data-ch-tab="${k}" aria-selected="${S.status === k}" class="${S.status === k ? 'on' : ''}">${l}${num ? ` · ${c.int(num)}` : ''}</button>`).join('')}</div>
        <form id="ch-find" role="search"><label class="sr" for="ch-q">Search challenges</label><input class="cl-search" id="ch-q" type="search" value="${c.esc(S.q)}" placeholder="Search business, request or ID"></form>
        <p class="cl-count">${list.length} shown${S.category !== 'all' ? ` · ${c.esc(label(S.category, 'categories'))} only` : ''}${n.incomplete ? ` · <b class="cl-flag">${n.incomplete} without a suggestion</b>` : ''}</p>
        ${list.length ? `<ul class="cs-list">${list.map(x => `<li><button type="button" data-ch="${c.esc(x.id)}">
          <span><b>${c.esc(x.business)}</b><small>${c.esc(x.request.length > 110 ? `${x.request.slice(0, 110)}…` : x.request)}</small>
            <small class="ch-meta">${c.esc(x.id)} · ${c.esc(label(x.status, 'statuses'))}${x.priority ? ` · ${PRI[x.priority]} priority` : ''}${!x.suggestion && !x.suggestion_unknown ? ' · <b class="cl-flag">No suggestion</b>' : ''}</small></span>
          <span class="sub ch-date">${c.esc(x.date)}</span><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button></li>`).join('')}</ul>`
          : `<p class="md-empty sub">${n.total ? 'No challenges match.' : 'No challenges yet. Record the first one from a QC run.'}</p>`}
        <details class="cl-fold"><summary>Filter by category and download</summary><div class="cl-fold-body ch-tools">
          <div class="field"><label for="ch-fc">Category</label><select id="ch-fc">${opt(S.data.categories, S.category, `<option value="all"${S.category === 'all' ? ' selected' : ''}>All categories</option>`)}</select></div>
          <div class="field"><label for="ch-fs">Exact status</label><select id="ch-fs">${opt(S.data.statuses, isTab ? '' : S.status, `<option value=""${isTab ? ' selected' : ''}>Use the tabs above</option>`)}</select></div>
          <p class="ch-dl"><label class="sr" for="ch-fmt">Format</label><select id="ch-fmt"><option value="md">Markdown</option><option value="csv">CSV</option><option value="pdf">PDF</option></select>
          <button class="btn sm ghost" type="button" id="ch-dl-shown">Download shown</button><button class="btn sm ghost" type="button" id="ch-dl-all">Download all</button></p>
        </div></details></div>`;
    },
    mount(c) {
      if (!S.data && !S.loading && !S.error) load(c);
      document.querySelector('[data-ch-retry]')?.addEventListener('click', () => { S.error = null; c.render(); });
      // Search filters as you type; the list is redrawn without re-rendering the box, so typing never loses focus.
      document.getElementById('ch-find')?.addEventListener('submit', e => e.preventDefault());
      document.getElementById('ch-q')?.addEventListener('input', e => {
        S.q = e.target.value.trim();
        const at = e.target.selectionStart; c.render();
        const box = document.getElementById('ch-q'); box.focus(); box.setSelectionRange(at, at);
      });
      document.querySelectorAll('[data-ch-tab]').forEach(b => b.addEventListener('click', () => { S.status = b.dataset.chTab; c.render(); }));
      document.getElementById('ch-fs')?.addEventListener('change', e => { S.status = e.target.value || 'open'; c.render(); });
      document.getElementById('ch-fc')?.addEventListener('change', e => { S.category = e.target.value; c.render(); document.querySelector('.ch-tools')?.closest('details')?.setAttribute('open', ''); });
      document.getElementById('ch-add')?.addEventListener('click', e => c.action('ch-add', e.target, () => openNew(c, e.target), '', 'Opening…'));
      const fmt = () => document.getElementById('ch-fmt').value;
      document.getElementById('ch-dl-shown')?.addEventListener('click', () => download(c, shown(), fmt(), 'Challenges (filtered)'));
      document.getElementById('ch-dl-all')?.addEventListener('click', () => download(c, S.data.challenges, fmt(), 'All challenges'));
      const record = new URLSearchParams(location.hash.split('?')[1] || '').get('record');
      if (record && S.data && document.getElementById('overlay').hidden) { history.replaceState(null, '', '#challengers'); c.action(`ch-open-${record}`, null, () => openChallenge(c, record), '', 'Opening…'); }
      document.querySelectorAll('[data-ch]').forEach(b => b.addEventListener('click', () => c.action(`ch-open-${b.dataset.ch}`, b, () => openChallenge(c, b.dataset.ch, b), '', 'Opening…')));
    },
  });
})();
