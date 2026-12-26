/* Today's one question and the catch-up after time away (roundtable step 3). Rules only, no AI.
   window.BLBrief.today(api) returns a slot that fills itself from /api/ws/brief.
   An answer that changes a record uses the ordinary record route, so the owner sees and
   can undo it like any other edit. Silence never marks anything done or paid. */
(() => {
  const pad = n => String(n).padStart(2, '0');
  const localDay = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const addDays = (day, n) => { const d = new Date(`${day}T12:00:00`); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmt = day => { if (!day) return ''; const d = new Date(`${day}T12:00:00`); return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }); };
  const ago = day => { if (!day) return ''; const n = Math.round((new Date(`${localDay()}T12:00:00`) - new Date(`${day}T12:00:00`)) / 864e5); return n <= 0 ? 'today' : n === 1 ? 'yesterday' : `${n} days ago`; };
  const LABELS = { open: 'Open the decision', later: 'Move the date a week', not_now: 'Not now', paid: 'Yes, paid', part: 'Part of it', not_yet: 'Not yet', dont_know: 'Don’t know', done: 'Yes, done', right: 'Still right', changed: 'It changed' };
  const DONE_TEXT = { paid: 'Marked paid.', done: 'Marked done.', right: 'Kept as right.', later: 'Decision date moved a week.', dont_know: 'Noted. Rodo will ask again later.', not_yet: 'Noted. Rodo will check again in a few days.', not_now: 'No problem. It can wait.', changed: 'Correct it below.', open: '', part: 'Record what arrived.' };
  const KIND_LINK = { task: '#tasks', invoice: '#money-in', bill: '#money-out', decision: '#decisions', fact: '#facts', reminder: '#reminders' };

  const link = i => i.kind === 'decision' ? `#decisions?id=${encodeURIComponent(i.id)}` : i.kind === 'fact' ? '#facts' : `${KIND_LINK[i.kind] || '#home'}?record=${encodeURIComponent(i.id)}`;
  let A = null, data = null, loading = false, busy = false, failed = false, loadedAt = 0, epoch = 0;

  async function load() {
    if (loading || !A) return;
    loading = true;
    const activeApi = A, activeEpoch = epoch;
    let fresh = false;
    try { const result = await activeApi.call(`/api/ws/brief?today=${localDay()}`); if (epoch !== activeEpoch) return; data = result; failed = false; loadedAt = Date.now(); fresh = true; }
    catch { if (epoch === activeEpoch) failed = true; }
    // In Rodo's first message (S03, 25 Dec 2026) the line above the cards counts today's question too: draw it again.
    finally { if (epoch === activeEpoch) { loading = false; paint(); if (fresh && slot()?.closest('.rd-today')) window.BLAssistant?.repaint?.(); } }
  }
  const slot = () => document.getElementById('bl-brief');
  function paint() { const el = slot(); if (el) el.innerHTML = html(); }

  function catchUpHtml(c) {
    if (!c) return '';
    return `<section class="ws-card br-catch" aria-labelledby="br-catch-h"><div class="ws-card-head"><h3 id="br-catch-h">While you were away</h3><span class="ws-small">${esc(fmt(c.from))} – ${esc(fmt(c.to))}</span></div>
      <p class="ws-small">Your last visit was ${c.days} days ago. ${c.items.length ? 'These dates passed since then. Their latest status is not confirmed: nothing was marked done or paid while you were away.' : 'No recorded dates passed while you were away.'}</p>
      ${c.items.length ? `<ul class="br-list">${c.items.map(i => `<li><a href="${link(i)}"><span class="br-on">${esc(fmt(i.on))}</span><span><small>${esc(i.what)}</small>${esc(i.text)}${i.amount ? ` · ${esc(A.money(i.amount, A.S.records.find(r => r.type === i.kind && r.id === i.id)?.currency))}` : ''}</span></a></li>`).join('')}</ul>${c.more ? `<p class="ws-small">and ${c.more} more.</p>` : ''}` : ''}
      <div class="ws-row"><button type="button" class="ws-btn small" data-brief="catch-seen">Got it</button></div></section>`;
  }

  function questionHtml(d) {
    const q = d.question;
    if (!q) {
      if (!d.answeredToday) return '';
      return `<section class="ws-card br-q done" aria-live="polite"><div class="ws-card-head"><h3>Today’s question</h3></div><p>${esc(DONE_TEXT[d.answeredToday.answer] || 'Thanks.')} That’s today’s question. Rodo will ask the next one tomorrow.</p>${d.waiting ? `<p class="ws-small">${d.waiting} more can wait. Find them in the review queue and business records.</p>` : ''}</section>`;
    }
    return `<section class="ws-card br-q" aria-labelledby="br-q-h"><div class="ws-card-head"><h3 id="br-q-h">Today’s question</h3><span class="ws-small">1 a day</span></div>
      <p class="br-text">${esc(q.text)}</p>
      <p class="ws-small">${esc(q.why)}${q.balance != null && q.balance !== q.amount ? ` ${esc(A.money(q.balance, A.S.records.find(r => r.type === q.type && r.id === q.rid)?.currency))} left of ${esc(A.money(q.amount, A.S.records.find(r => r.type === q.type && r.id === q.rid)?.currency))}.` : ''}${q.last_updated ? ` Last updated ${esc(ago(q.last_updated))}.` : ''}</p>
      <div class="ws-row br-answers">${q.answers.map((a, i) => `<button type="button" class="ws-btn small ${i === 0 ? 'primary' : 'ghost'}" data-brief="answer" data-answer="${a}" ${busy ? 'disabled' : ''}>${LABELS[a]}</button>`).join('')}</div></section>`;
  }

  function html() {
    if (!data) return '';
    return catchUpHtml(data.catchUp) + questionHtml(data);
  }

  /* The record change for an answer, through the record's normal route. */
  async function apply(q, answer, activeApi, activeEpoch) {
    const r = activeApi.S.records.find(record => record.type === q.type && record.id === q.rid);
    const remember = rec => { if (epoch === activeEpoch && rec) { const i = activeApi.S.records.findIndex(record => record.type === rec.type && record.id === rec.id); if (i >= 0) activeApi.S.records[i] = rec; else activeApi.S.records.push(rec); } };
    if (!r) return true;
    // A full payment is recorded as a payment of what is left, so the history shows it.
    if (q.type === 'invoice' && answer === 'paid') remember((await activeApi.call(`/api/ws/payments/invoice/${encodeURIComponent(r.id)}`, { amount: q.balance ?? r.amount, date: localDay(), method: 'bank', note: 'Confirmed in today’s question', revision: r.revision })).record);
    else if (q.type === 'task' && answer === 'done') remember((await activeApi.call(`/api/ws/r/task/${encodeURIComponent(r.id)}`, { status: 'done', revision: r.revision })).record);
    else if (q.type === 'fact' && answer === 'right') { const out = await activeApi.call(`/api/ws/facts/${encodeURIComponent(r.id)}/confirm`, { how: 'memory', revision: r.revision }); if (out.records && epoch === activeEpoch) activeApi.S.records = out.records; }
    else if (q.type === 'fact' && answer === 'dont_know') { const out = await activeApi.call(`/api/ws/facts/${encodeURIComponent(r.id)}/defer`, { days: 7, revision: r.revision }); if (out.records && epoch === activeEpoch) activeApi.S.records = out.records; }
    else if (q.type === 'decision' && answer === 'later') remember((await activeApi.call(`/api/ws/decisions/${encodeURIComponent(r.id)}`, { decide_by: addDays(r.decide_by && r.decide_by > localDay() ? r.decide_by : localDay(), 7), revision: r.revision })).record);
    return true;
  }

  document.addEventListener('click', async e => {
    const b = e.target.closest('[data-brief]');
    if (!b || !A || !data || busy) return;
    const activeApi = A, activeEpoch = epoch;
    if (b.dataset.brief === 'catch-seen') {
      data.catchUp = null; paint();
      try { await activeApi.call('/api/ws/brief/catch-up-seen', {}); } catch { /* shows again next visit */ }
      return;
    }
    const q = data.question, answer = b.dataset.answer;
    if (!q || !answer) return;
    busy = true; paint();
    try {
      await apply(q, answer, activeApi, activeEpoch);
      if (epoch !== activeEpoch) return;
      const result = await activeApi.call('/api/ws/brief/answer', { id: q.id, answer, today: localDay() });
      if (epoch !== activeEpoch) return;
      data = result;
      window.blLog?.('brief_answered', { s: `${q.kind}:${answer}` });
      if (answer === 'open') location.hash = `#decisions?id=${encodeURIComponent(q.rid)}`;
      else if (answer === 'changed') location.hash = '#facts';
      else if (answer === 'part') location.hash = `#money-in?record=${encodeURIComponent(q.rid)}`;
      else A.draw();
      if (DONE_TEXT[answer]) A.toast(DONE_TEXT[answer]);
    } catch (x) {
      if (epoch === activeEpoch && !x.quiet) activeApi.toast(x.status === 409 ? 'That record changed. Reload and try again.' : x.message || 'That did not save. Try again.');
    } finally { if (epoch === activeEpoch) { busy = false; paint(); } }
  });

  window.BLBrief = {
    reset() { epoch++; A = null; data = null; loading = false; busy = false; failed = false; loadedAt = 0; },
    /* A slot for the Today page; filled from the server, refreshed on each visit. */
    today(api) {
      A = api;
      // Fetch on the first visit and then at most once a minute; answers refresh it directly.
      if (!loading && Date.now() - loadedAt > 60000) setTimeout(load, 0);
      return `<div id="bl-brief" class="br-slot">${html()}</div>`;
    },
    // The record today's question is about, so Rodo's first message doesn't list it twice (S03).
    question: () => (data?.question?.rid ? { type: data.question.type, id: data.question.rid } : null),
  };
})();
