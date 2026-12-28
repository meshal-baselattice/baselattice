/* What Rodo knows (roundtable step 1). Facts with their source, dates and status, and a short
   "To confirm" list: confirm (checked or from memory), correct, later, not right, and undo.
   Used by workspace.js: window.BLFacts.page(api) / after(main, api) / today(api). No AI here. */
(() => {
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pad = n => String(n).padStart(2, '0');
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const fmtDate = v => { if (!v) return ''; const d = new Date(`${String(v).slice(0, 10)}T12:00:00`); return Number.isNaN(d.getTime()) ? '' : new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: String(v).slice(0, 4) === today().slice(0, 4) ? undefined : 'numeric' }).format(d); };

  const KIND = { statement: 'Statement', estimate: 'Estimate', calculation: 'Calculation', assumption: 'Assumption', unknown: 'Unknown', commitment: 'Commitment' };
  const STATE = { candidate: 'Not checked yet', owner_reported: 'You said', source_reported: 'From a source', confirmed: 'Checked', disputed: 'Conflicting', superseded: 'Replaced', rejected: 'Not right' };
  const SOURCE = { owner: 'You', message: 'A message', document: 'A document', record: 'A workspace record', interview: 'Your interview', rodo: 'BaseLattice', other: 'Other' };
  // Record fields a fact can be about. Kept small: the ones decisions usually depend on.
  const LINKS = {
    invoice: { label: r => `Invoice: ${r.customer}${r.number ? ` #${r.number}` : ''}`, fields: { amount: 'Amount', due: 'Payment due by', status: 'Status', paid_on: 'Paid on' } },
    bill: { label: r => `Bill: ${r.supplier}${r.number ? ` #${r.number}` : ''}`, fields: { amount: 'Amount', due: 'Pay by', status: 'Status', paid_on: 'Paid on' } },
    project: { label: r => `Project: ${r.name}`, fields: { value: 'Agreed value', end: 'End date', status: 'Status' } },
    contract: { label: r => `Contract: ${r.title}`, fields: { value: 'Contract value', end: 'Ends', renew_by: 'Decide on renewal by', payment_terms: 'Payment terms' } },
    customer: { label: r => `Customer: ${r.name}`, fields: { payment_terms: 'Payment terms' } },
    supplier: { label: r => `Supplier: ${r.name}`, fields: { payment_terms: 'Payment terms' } },
    task: { label: r => `Task: ${r.title}`, fields: { due: 'Due date', status: 'Status' } },
  };
  const ACTIVE = f => !['superseded', 'rejected'].includes(f.state);
  const stale = (f, on = today()) => ACTIVE(f) && !!f.check_by && f.check_by < on;
  const deferred = (f, on = today()) => !!f.defer_until && f.defer_until > on;
  const needsReview = (f, on = today()) => ACTIVE(f) && !deferred(f, on) && (['candidate', 'source_reported', 'disputed'].includes(f.state) || (f.conflicts || []).length > 0 || stale(f, on) || (f.kind === 'unknown' && f.state !== 'confirmed'));
  const rank = f => ((f.conflicts || []).length || f.state === 'disputed' ? 0 : f.subject_type && stale(f) ? 1 : f.state === 'candidate' ? 2 : f.kind === 'unknown' ? 3 : stale(f) ? 4 : 5);

  let A;
  const ui = { adding: false, correcting: null, open: null, filter: 'current', err: '', busy: false };
  const facts = () => A.S.records.filter(r => r.type === 'fact');
  const byId = id => facts().find(f => f.id === id);
  const requestedFact = () => { const id = new URLSearchParams(location.hash.split('?')[1] || '').get('fact'); return typeof id === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(id) ? id : null; };
  let linkedFact = null, pendingSourceFocus = null;
  window.addEventListener('hashchange', () => { if (location.hash.split('?')[0] !== '#facts') { linkedFact = null; pendingSourceFocus = null; } });
  const inbox = () => facts().filter(f => needsReview(f)).sort((a, b) => rank(a) - rank(b) || String(b.updated_at || '').localeCompare(String(a.updated_at || '')));
  const chip = (t, tone = '') => `<span class="ws-chip ${tone}">${esc(t)}</span>`;
  const stateChip = f => `<span class="fx-state s-${esc(f.state)}">${STATE[f.state] || f.state}</span>`;
  const about = f => f.subject_type ? `${esc(f.subject_title || f.subject_type)}${f.field ? ` · ${esc(LINKS[f.subject_type]?.fields[f.field] || f.field)}: <b>${esc(fieldValue(f))}</b>` : ''}` : '';
  const fieldValue = f => (['amount', 'value'].includes(f.field) && f.value !== null && f.value !== '' && !Number.isNaN(Number(String(f.value).replace(/,/g, '')))) ? A.money(Number(String(f.value).replace(/,/g, '')), f.currency || A.S.records.find(r => r.type === f.subject_type && r.id === f.subject_id)?.currency) : (['due', 'end', 'renew_by', 'paid_on'].includes(f.field) ? fmtDate(f.value) : f.value);
  /* Freshness: when the owner last confirmed it, kept apart from when it was added or changed. */
  const freshness = f => [f.confirmed_at ? `Last confirmed ${esc(fmtDate(f.confirmed_at))}` : 'Not confirmed yet',
    f.check_by ? (stale(f) ? `<b class="fx-old">Out of date since ${esc(fmtDate(f.check_by))}</b>` : `Current until ${esc(fmtDate(f.check_by))}`) : ''].filter(Boolean).join(' · ');
  const sourceLine = f => [SOURCE[f.source_kind] && f.source_ref ? f.source_ref : SOURCE[f.source_kind] || f.source_ref, f.event_on && `happened ${fmtDate(f.event_on)}`, f.received_at && `added ${fmtDate(f.received_at)}`, f.confirmed_at && `${f.state === 'confirmed' ? 'checked' : 'kept'} ${fmtDate(f.confirmed_at)}`].filter(Boolean).map(esc).join(' · ');
  function reason(f) {
    const other = (f.conflicts || []).map(byId).find(Boolean);
    if (other) return `Disagrees with: “${esc(other.text)}”. Which is right?`;
    if (f.state === 'disputed') return 'Another fact was checked instead. Is this one still right?';
    if (stale(f)) return `Due for a check since ${esc(fmtDate(f.check_by))}. Is it still right?`;
    if (f.state === 'candidate') return f.source_kind === 'interview' ? 'BaseLattice’s reading of your interview. Please check it.' : 'Not checked yet.';
    if (f.kind === 'unknown') return 'Not known yet. Do you know it now?';
    if (f.state === 'source_reported') return 'From a source. Check it before relying on it.';
    return '';
  }

  /* ---------- pieces ---------- */
  function actions(f) {
    const apply = f.field && f.subject_type ? `<label class="fx-apply"><input type="checkbox" data-fx-apply="${esc(f.id)}"><span>Also update ${esc(f.subject_title || 'the record')}</span></label>` : '';
    return `${apply}<div class="fx-acts"><button type="button" class="ws-btn small primary" data-fx="confirm" data-id="${esc(f.id)}" title="You checked it against an invoice, message or your records">Checked, it’s right</button><button type="button" class="ws-btn small" data-fx="memory" data-id="${esc(f.id)}">Right, from memory</button><button type="button" class="ws-btn small" data-fx="correct" data-id="${esc(f.id)}">Correct it</button><button type="button" class="ws-link" data-fx="later" data-id="${esc(f.id)}">Later</button><button type="button" class="ws-link" data-fx="reject" data-id="${esc(f.id)}">Not right</button></div>`;
  }
  function correctForm(f) {
    return `<form class="ws-form fx-form" data-fx-correct="${esc(f.id)}" novalidate>
      <div class="ws-f wide"><label for="fx-c-text">What is right</label><input id="fx-c-text" name="text" maxlength="400" value="${esc(f.text)}"></div>
      ${f.field ? `<div class="ws-f"><label for="fx-c-value">${esc(LINKS[f.subject_type]?.fields[f.field] || f.field)}</label>${valueInput('fx-c-value', f.field, f.value)}</div>` : ''}
      <div class="ws-f"><label for="fx-c-event">When it happened</label><input id="fx-c-event" name="event_on" type="date" value="${esc(f.event_on || '')}"></div>
      <label class="fx-apply"><input type="checkbox" name="checked"><span>I checked this against a document or record</span></label>
      <p class="ws-small">The old version is kept as replaced, and you can undo this.</p>
      <p class="ws-err" role="alert" ${ui.err ? '' : 'hidden'}>${esc(ui.err)}</p>
      <div class="ws-row"><button type="submit" class="ws-btn primary small">Save correction</button><button type="button" class="ws-btn ghost small" data-fx="cancel">Cancel</button></div></form>`;
  }
  const valueInput = (id, field, v) => ['due', 'end', 'renew_by', 'paid_on'].includes(field) ? `<input id="${id}" name="value" type="date" value="${esc(v || '')}">`
    : field === 'status' ? `<input id="${id}" name="value" maxlength="40" value="${esc(v || '')}" placeholder="For example paid">`
    : `<input id="${id}" name="value" maxlength="200" value="${esc(v ?? '')}" ${['amount', 'value'].includes(field) ? 'inputmode="decimal"' : ''}>`;

  function card(f, { review = false } = {}) {
    const open = ui.open === f.id, history = (f.history || []).filter(h => h.action !== 'conflict');
    const undoable = (f.history || []).some(h => h.prev && !h.undone);
    return `<article class="ws-card fx-card ${review ? 'review' : ''}" id="fx-${esc(f.id)}">
      <div class="fx-top">${stateChip(f)}${f.kind !== 'statement' ? chip(KIND[f.kind] || f.kind) : ''}${stale(f) ? chip('Out of date', 'warn') : ''}${deferred(f) ? chip(`Later: ${fmtDate(f.defer_until)}`) : ''}</div>
      <p class="fx-text">${esc(f.text)}</p>
      ${about(f) ? `<p class="fx-about">${about(f)}</p>` : ''}
      ${f.excerpt ? `<blockquote class="fx-quote">${esc(f.excerpt)}</blockquote>` : ''}
      <p class="ws-small fx-src">${sourceLine(f)}</p>
      ${ACTIVE(f) ? `<p class="ws-small fx-fresh">${freshness(f)}</p>` : ''}
      ${review && reason(f) ? `<p class="fx-why">${reason(f)}</p>` : ''}
      ${ui.correcting === f.id ? correctForm(f) : review ? actions(f) : ''}
      <div class="fx-foot"><button type="button" class="ws-link" data-fx="details" data-id="${esc(f.id)}" aria-expanded="${open}">${open ? 'Hide details' : 'Details'}</button>${!review && ACTIVE(f) && ui.correcting !== f.id ? `<button type="button" class="ws-link" data-fx="correct" data-id="${esc(f.id)}">Correct it</button>` : ''}${undoable ? `<button type="button" class="ws-link" data-fx="undo" data-id="${esc(f.id)}">Undo last change</button>` : ''}</div>
      ${open ? `<div class="fx-details"><dl><div><dt>Check again by</dt><dd>${esc(fmtDate(f.check_by)) || '–'}</dd></div>${f.supersedes ? `<div><dt>Replaces</dt><dd>${esc(byId(f.supersedes)?.text || 'an older fact')}</dd></div>` : ''}${f.superseded_by ? `<div><dt>Replaced by</dt><dd>${esc(byId(f.superseded_by)?.text || 'a newer fact')}</dd></div>` : ''}${f.applied ? `<div><dt>Applied to</dt><dd>${esc(f.subject_title || f.applied.type)} on ${esc(fmtDate(f.applied.at))}</dd></div>` : ''}</dl>
        <ol class="fx-history">${history.map(h => `<li>${esc(fmtDate(h.at))} · ${esc({ added: 'Added', confirmed: 'Checked', kept: 'Kept from memory', corrected: 'Added as a correction', superseded: 'Replaced', deferred: `Moved to later (${fmtDate(h.until)})`, rejected: 'Marked not right', disputed: 'Marked conflicting', undo: 'Undone' }[h.action] || h.action)}${h.undone ? ' (undone)' : ''}</li>`).join('')}</ol>
        <p class="ws-small fx-priv">${f.ai_private === true ? 'Private from AI: BaseLattice does not see this fact.' : 'BaseLattice can use this fact.'} <button type="button" class="ws-link" data-fx="ai-private" data-id="${esc(f.id)}">${f.ai_private === true ? 'Allow AI' : 'Keep private from BaseLattice'}</button></p>
        <button type="button" class="ws-btn ghost danger small" data-fx="delete" data-id="${esc(f.id)}">Delete this fact</button></div>` : ''}
    </article>`;
  }

  function addForm() {
    const recs = A.S.records.filter(r => LINKS[r.type] && !r.deleting);
    return `<section class="ws-card fx-add" aria-labelledby="fx-add-h"><h3 id="fx-add-h">Add a fact</h3><form class="ws-form fx-form" data-fx-add novalidate>
      <div class="ws-f wide"><label for="fx-text">The fact</label><input id="fx-text" name="text" maxlength="400" placeholder="For example: Café Rio promised to pay 9,000 by 20 Dec"></div>
      <div class="ws-f"><label for="fx-kind">What kind</label><select id="fx-kind" name="kind">${Object.entries(KIND).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></div>
      <div class="ws-f"><label for="fx-event">When it happened</label><input id="fx-event" name="event_on" type="date"></div>
      <div class="ws-f"><label for="fx-skind">Where it came from</label><select id="fx-skind" name="source_kind">${['owner', 'message', 'document', 'other'].map(k => `<option value="${k}">${SOURCE[k]}</option>`).join('')}</select></div>
      <div class="ws-f"><label for="fx-sref">Which one</label><input id="fx-sref" name="source_ref" maxlength="200" placeholder="For example: WhatsApp from their accountant, 8 Dec"></div>
      <div class="ws-f wide"><label for="fx-excerpt">Exact words (optional)</label><textarea id="fx-excerpt" name="excerpt" maxlength="600" rows="2" placeholder="Paste only the part that matters. Leave out personal details."></textarea></div>
      <div class="ws-f"><label for="fx-subject">About a record (optional)</label><select id="fx-subject" name="subject"><option value="">Nothing specific</option>${recs.map(r => `<option value="${esc(r.type)}:${esc(r.id)}">${esc(LINKS[r.type].label(r))}</option>`).join('')}</select></div>
      <div class="ws-f" data-fx-field-wrap hidden><label for="fx-field">Which detail</label><select id="fx-field" name="field"><option value="">Not a specific detail</option></select></div>
      <div class="ws-f" data-fx-value-wrap hidden><label for="fx-value">New value</label><input id="fx-value" name="value" maxlength="200"></div>
      <label class="fx-apply"><input type="checkbox" name="checked"><span>I checked this against a document or record</span></label>
      <p class="ws-err" role="alert" ${ui.err ? '' : 'hidden'}>${esc(ui.err)}</p>
      <div class="ws-row"><button type="submit" class="ws-btn primary">Save fact</button><button type="button" class="ws-btn ghost" data-fx="cancel-add">Cancel</button></div></form></section>`;
  }

  function page() {
    const box = inbox(), all = facts(), on = all.filter(ACTIVE), old = all.filter(f => !ACTIVE(f));
    const requested = requestedFact(), selected = requested && byId(requested);
    const shownBox = box.slice(0, ui.allBox ? 50 : 3);
    if (selected && box.includes(selected) && !shownBox.includes(selected)) shownBox.unshift(selected);
    const list = (ui.filter === 'history' ? old : on.filter(f => !box.includes(f))).sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || '')));
    const counts = { confirmed: on.filter(f => f.state === 'confirmed').length, said: on.filter(f => ['owner_reported', 'source_reported'].includes(f.state)).length };
    return `${requested && !selected ? '<p class="ws-err" role="alert">That fact was not found in this business. Your other facts remain available.</p>' : ''}<p class="ws-lede">What BaseLattice knows about your business, where each fact came from, and how sure it is. BaseLattice treats “you said” differently from “checked”, and asks again when a fact gets old.</p>
      <div class="ws-tiles three fx-tiles"><div class="ws-tile ${box.length ? 'warn' : ''}"><span>To confirm</span><strong>${box.length}</strong></div><div class="ws-tile"><span>Checked</span><strong>${counts.confirmed}</strong></div><div class="ws-tile"><span>You said or from a source</span><strong>${counts.said}</strong></div></div>
      ${ui.adding ? addForm() : '<div class="ws-tools"><span class="sp"></span><button type="button" class="ws-btn primary" data-fx="add">Add a fact</button></div>'}
      <section class="fx-sec" aria-labelledby="fx-box-h"><h3 id="fx-box-h">To confirm${box.length ? ` (${box.length})` : ''}</h3>
        ${box.length ? `<div class="fx-list">${shownBox.map(f => card(f, { review: true })).join('')}</div>${box.length > 3 && !ui.allBox ? `<button type="button" class="ws-link" data-fx="all-box">Show all ${box.length}</button>` : ''}` : '<p class="ws-muted">Nothing to confirm right now.</p>'}</section>
      <section class="fx-sec" aria-labelledby="fx-all-h"><div class="fx-sec-head"><h3 id="fx-all-h">${ui.filter === 'history' ? 'Replaced and rejected' : 'Known facts'}</h3><div class="ws-seg" role="tablist">${[['current', 'Current'], ['history', 'History']].map(([k, l]) => `<button type="button" role="tab" aria-selected="${ui.filter === k}" class="${ui.filter === k ? 'on' : ''}" data-fx="filter" data-k="${k}">${l}</button>`).join('')}</div></div>
        ${list.length ? `<div class="fx-list">${list.map(f => card(f)).join('')}</div>` : `<p class="ws-muted">${ui.filter === 'history' ? 'No replaced or rejected facts.' : all.length ? 'Everything current is in “To confirm”.' : 'No facts yet. Add one, or they will come from your interview.'}</p>`}</section>`;
  }

  /* ---------- actions ---------- */
  async function send(path, body, f) {
    if (ui.busy) return null;
    ui.busy = true; ui.err = '';
    try {
      const out = await A.call(path, f ? { ...body, revision: f.revision } : body);
      if (out.records) A.S.records = out.records;
      return out;
    } catch (e) { if (!e.quiet) ui.err = e.message; return null; }
    finally { ui.busy = false; }
  }
  const keepFocus = id => { A.draw(); const el = document.querySelector(`#fx-${CSS.escape(id)}`) || document.querySelector('#ws-main .fx-sec h3'); if (el) { el.tabIndex = -1; el.focus({ preventScroll: true }); } };

  async function onClick(e, main) {
    const t = e.target.closest('[data-fx]');
    if (!t || !main.contains(t)) return;
    const act = t.dataset.fx, f = t.dataset.id && byId(t.dataset.id), base = f && `/api/ws/facts/${encodeURIComponent(f.id)}`;
    if (act === 'add') { ui.adding = true; ui.err = ''; A.draw(); main.querySelector('#fx-text')?.focus(); return; }
    if (act === 'cancel-add') { ui.adding = false; ui.err = ''; A.draw(); return; }
    if (act === 'cancel') { ui.correcting = null; ui.err = ''; A.draw(); return; }
    if (act === 'filter') { ui.filter = t.dataset.k; A.draw(); return; }
    if (act === 'all-box') { ui.allBox = true; A.draw(); return; }
    if (!f) return;
    if (act === 'details') { ui.open = ui.open === f.id ? null : f.id; keepFocus(f.id); return; }
    if (act === 'correct') { ui.correcting = f.id; ui.err = ''; A.draw(); main.querySelector('#fx-c-text')?.focus(); return; }
    if (act === 'confirm' || act === 'memory') {
      const apply = !!main.querySelector(`[data-fx-apply="${CSS.escape(f.id)}"]`)?.checked;
      const out = await send(`${base}/confirm`, { how: act === 'confirm' ? 'checked' : 'memory', apply }, f);
      A.toast(out ? (apply ? 'Saved, and the record was updated.' : act === 'confirm' ? 'Marked as checked.' : 'Kept as what you said.') : ui.err);
    } else if (act === 'later') { const out = await send(`${base}/defer`, { days: 7 }, f); A.toast(out ? 'BaseLattice will ask again in a week.' : ui.err); }
    else if (act === 'reject') { const out = await send(`${base}/reject`, {}, f); A.toast(out ? 'Marked not right. You can undo this.' : ui.err); }
    else if (act === 'undo') { const out = await send(`${base}/undo`, {}, f); A.toast(out ? out.note || 'Undone.' : ui.err); }
    else if (act === 'ai-private') {
      const on = f.ai_private !== true;
      const out = await send('/api/ws/ai-private', { type: 'fact', id: f.id, private: on }, f);
      A.toast(out ? (on ? 'Kept private from BaseLattice.' : 'AI can use this fact again.') : ui.err);
    }
    else if (act === 'delete') {
      if (!confirm('Delete this fact for good? To keep its history, use “Not right” instead.')) return;
      const out = await send(`${base}/delete`, {}, f); if (out) { ui.open = null; A.toast('Fact deleted.'); } else A.toast(ui.err);
    }
    keepFocus(f.id);
  }

  async function onSubmit(e, main) {
    const form = e.target.closest('form');
    if (!form || !main.contains(form)) return;
    e.preventDefault();
    const F = form.elements;
    if ('fxAdd' in form.dataset) {
      if (!F.text.value.trim()) { ui.err = 'Write the fact first.'; A.draw(); return; }
      const [subject_type, subject_id] = (F.subject.value || ':').split(':');
      const body = { text: F.text.value, kind: F.kind.value, event_on: F.event_on.value, source_kind: F.source_kind.value, source_ref: F.source_ref.value, excerpt: F.excerpt.value, checked: F.checked.checked };
      if (subject_type) Object.assign(body, { subject_type, subject_id }, F.field.value ? { field: F.field.value, value: F.value.value } : {});
      const out = await send('/api/ws/facts', body);
      if (out) { ui.adding = false; A.toast(out.record.state === 'disputed' ? 'Saved. It disagrees with another fact, so it is in To confirm.' : 'Fact saved.'); }
      A.draw(); return;
    }
    const id = form.dataset.fxCorrect, f = id && byId(id);
    if (!f) return;
    const out = await send(`/api/ws/facts/${encodeURIComponent(f.id)}/correct`, { text: F.text.value, event_on: F.event_on.value, checked: F.checked.checked, ...(F.value ? { value: F.value.value } : {}) }, f);
    if (out) { ui.correcting = null; A.toast('Corrected. The old version is kept in History.'); }
    A.draw();
  }

  window.BLFacts = {
    page(api) {
      A = api;
      const id = requestedFact();
      if (id && id !== linkedFact) {
        const f = byId(id);
        ui.open = id; ui.filter = f && !ACTIVE(f) ? 'history' : 'current';
        pendingSourceFocus = id;
      }
      linkedFact = id;
      return page();
    },
    after(main, api) {
      A = api;
      const sourceId = pendingSourceFocus; pendingSourceFocus = null;
      if (sourceId) requestAnimationFrame(() => {
        if (requestedFact() !== sourceId || !main.isConnected) return;
        const target = main.querySelector(`#fx-${CSS.escape(sourceId)}`);
        if (target) { target.tabIndex = -1; target.scrollIntoView({ block: 'start', behavior: 'auto' }); target.focus({ preventScroll: true }); }
      });
      if (!main.dataset.fxWired) {
        main.dataset.fxWired = '1';
        main.addEventListener('click', e => { if (location.hash.startsWith('#facts')) onClick(e, main); });
        main.addEventListener('submit', e => { if (location.hash.startsWith('#facts')) onSubmit(e, main); });
        main.addEventListener('change', e => {
          if (!location.hash.startsWith('#facts')) return;
          if (e.target.name === 'subject') {
            const [type] = e.target.value.split(':'), wrap = main.querySelector('[data-fx-field-wrap]'), sel = main.querySelector('#fx-field');
            wrap.hidden = !type; sel.innerHTML = `<option value="">Not a specific detail</option>${type ? Object.entries(LINKS[type].fields).map(([k, l]) => `<option value="${k}">${l}</option>`).join('') : ''}`;
            main.querySelector('[data-fx-value-wrap]').hidden = true;
          }
          if (e.target.name === 'field') {
            const w = main.querySelector('[data-fx-value-wrap]'); w.hidden = !e.target.value;
            if (e.target.value) w.querySelector('input').outerHTML = valueInput('fx-value', e.target.value, '');
          }
        });
      }
    },
    /* Today: the first fact to confirm, so the check takes seconds. */
    /* How many facts wait to be checked (the Now page shows it as a link). */
    count(api) { A = api; return inbox().length; },
    today(api) {
      A = api;
      const box = inbox();
      if (!box.length) return '';
      const f = box[0];
      return `<section class="ws-card fx-today"><div class="ws-card-head"><h3>To confirm</h3><a class="ws-link" href="#facts">${box.length > 1 ? `All ${box.length}` : 'Open'}</a></div>
        <p class="fx-text">${esc(f.text)}</p><p class="ws-small">${reason(f) || sourceLine(f)}</p><a class="ws-btn small" href="#facts">Check it</a></section>`;
    },
  };
})();
