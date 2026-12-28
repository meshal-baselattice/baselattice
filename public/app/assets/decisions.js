/* Decisions (PO-02): when something changes, the owner records it, compares two or three options,
   chooses one with a reason, sets the next action and a Plan B, and later reviews the real result.
   One question at a time, then everything in one view. Rodo can suggest options (1 credit); the owner
   adds only the ones they want. Used by workspace.js: window.BLDecisions.page(api) / after(main, api) / today(api). */
(() => {
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const pad = n => String(n).padStart(2, '0');
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
  const fmtDate = v => { if (!v) return ''; const d = new Date(`${v}T12:00:00`); return Number.isNaN(d.getTime()) ? '' : new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: v.slice(0, 4) === today().slice(0, 4) ? undefined : 'numeric' }).format(d); };
  const daysTo = v => Math.round((Date.parse(`${v}T12:00:00`) - Date.parse(`${today()}T12:00:00`)) / 864e5);
  const when = v => { if (!v) return ''; const n = daysTo(v); return n < 0 ? `${fmtDate(v)} (${-n} day${n === -1 ? '' : 's'} ago)` : n === 0 ? 'today' : n === 1 ? 'tomorrow' : fmtDate(v); };

  const KIND = { payment_delay: 'A customer is paying late', extra_work: 'A customer wants extra work', contract_cost: 'A contract is costing more than planned', other: 'Something else' };
  const KIND_SHORT = { payment_delay: 'Late payment', extra_work: 'Extra work', contract_cost: 'Contract cost', other: 'Change' };
  const TITLE_PH = { payment_delay: 'For example: Al Noor is 45 days late', extra_work: 'For example: Extra partition wall for Villa 12', contract_cost: 'For example: Steel prices up on the mall job', other: 'In a few words' };
  const STATE = { confirmed: 'Confirmed', estimate: 'Estimate', unknown: 'Not confirmed' };
  const STATUS = { open: 'Deciding', decided: 'Action chosen', closed: 'Reviewed' };
  const RESULT = { resolved: 'Resolved', partly: 'Partly resolved', not_resolved: 'Not resolved', too_early: 'Too early to say' };

  let A; // workspace api: { S, call, draw, money, toast }
  const ui = { creating: false, kind: 'payment_delay', step: null, suggest: null, err: '', busy: false };
  const decisions = () => A.S.records.filter(r => r.type === 'decision');
  const query = () => new URLSearchParams(location.hash.split('?')[1] || '');
  const current = () => { const id = query().get('id'); return id ? decisions().find(d => d.id === id) : null; };
  const people = () => [...new Set(A.S.records.flatMap(r => r.type === 'member' ? [r.name, r.role] : r.type === 'task' ? [r.assignee] : []).filter(Boolean))];
  const task = d => d.next_action?.task && A.S.records.find(r => r.type === 'task' && r.id === d.next_action.task);
  const chip = (t, tone = '') => `<span class="ws-chip ${tone}">${esc(t)}</span>`;
  const statusChip = d => chip(STATUS[d.status] || STATUS.open, d.status === 'closed' ? 'good' : d.status === 'decided' ? '' : 'warn');
  const stateChip = s => `<span class="dc-state s-${esc(s || 'unknown')}">${STATE[s] || STATE.unknown}</span>`;
  const amount = d => d.at_stake == null ? '' : `${A.money(d.at_stake, d.currency)} ${stateChip(d.at_stake_state)}`;

  /* ---------- questions, one at a time ---------- */
  const field = (name, label, input, hint = '') => `<div class="ws-f ${input.startsWith('<textarea') ? 'wide' : ''}"><label for="dc-${name}">${label}</label>${input}${hint ? `<small>${hint}</small>` : ''}</div>`;
  const textIn = (name, v, max, ph = '', extra = '') => `<input id="dc-${name}" name="${name}" maxlength="${max}" value="${esc(v || '')}" placeholder="${esc(ph)}" autocomplete="off" ${extra}>`;
  const areaIn = (name, v, max, ph = '', rows = 3) => `<textarea id="dc-${name}" name="${name}" maxlength="${max}" rows="${rows}" placeholder="${esc(ph)}">${esc(v || '')}</textarea>`;
  const dateIn = (name, v) => `<input id="dc-${name}" name="${name}" type="date" value="${esc(v || '')}">`;
  const stateIn = (name, v) => `<div class="dc-seg" role="radiogroup" aria-label="How sure is this?">${Object.entries(STATE).map(([k, l]) => `<label><input type="radio" name="${name}" value="${k}" ${(v || 'confirmed') === k ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div>`;
  const listItems = (items, render, kind) => items.length ? `<ul class="dc-items">${items.map(x => `<li>${render(x)}<button type="button" class="ws-link" data-dc-remove="${kind}" data-id="${esc(x.id)}" aria-label="Remove">Remove</button></li>`).join('')}</ul>` : '';
  const factLine = e => `<span>${stateChip(e.state)} ${esc(e.text)}<small>${[e.date && fmtDate(e.date), e.source].filter(Boolean).map(esc).join(' · ')}</small></span>`;
  const optionLine = o => `<span><b>${esc(o.title)}</b>${o.gains ? `<small>Gains: ${esc(o.gains)}</small>` : ''}${o.costs ? `<small>Costs or risks: ${esc(o.costs)}</small>` : ''}</span>`;
  const riskLine = r => `<span><b>${esc(r.text)}</b><small>${[r.reason && `Why: ${r.reason}`, r.limit && `Limit: ${r.limit}`].filter(Boolean).map(esc).join(' · ')}</small></span>`;

  const STEPS = [
    { key: 'changed', q: 'What changed?', done: d => !!d.changed,
      form: d => field('changed', 'What happened', areaIn('changed', d.changed, 1000, 'For example: The customer said payment will come next month instead of this week.')) + field('changed_on', 'When did it change?', dateIn('changed_on', d.changed_on || today())),
      read: f => ({ changed: f.changed.value, changed_on: f.changed_on.value }) },
    { key: 'decide_by', q: 'When do you need to decide?', done: d => !!d.decide_by,
      form: d => field('decide_by', 'Decide by', dateIn('decide_by', d.decide_by), 'A date keeps this from drifting.'),
      read: f => ({ decide_by: f.decide_by.value }) },
    { key: 'at_stake', q: 'How much money is at stake?', done: d => d.at_stake != null,
      form: d => field('at_stake', `Amount (${esc(d.currency || A.S.profile?.currency || 'AED')})`, textIn('at_stake', d.at_stake ?? '', 20, '', 'inputmode="decimal"'), 'Only what this decision affects, counted once.') + `<div class="ws-f"><span class="dc-label">How sure is this?</span>${stateIn('at_stake_state', d.at_stake_state === 'unknown' && d.at_stake == null ? 'estimate' : d.at_stake_state)}<small>Confirmed means you can see it in an invoice, contract or message.</small></div>`,
      read: f => ({ at_stake: f.at_stake.value, at_stake_state: f.at_stake_state.value }) },
    { key: 'goal', q: 'What matters most to you here?', done: d => !!d.goal,
      form: d => field('goal', 'What matters most', areaIn('goal', d.goal, 600, 'For example: keep this customer, and protect cash this month.', 2)) + field('effect', 'What could this do to the business?', areaIn('effect', d.effect, 600, 'For example: we cannot pay salaries on time if it slips past the 25th.', 2), 'Optional.'),
      read: f => ({ goal: f.goal.value, effect: f.effect.value }) },
    { key: 'limits', q: 'What are you not willing to do?', done: d => !!d.limits,
      form: d => field('limits', 'Your limits', areaIn('limits', d.limits, 600, 'For example: no more than 20,000 of unpaid work, and no legal action this quarter.', 2), 'BaseLattice keeps options inside these limits.'),
      read: f => ({ limits: f.limits.value }) },
    { key: 'evidence', q: 'What do you know, and when did you learn it?', done: d => (d.evidence || []).length > 0, list: true,
      form: d => listItems(d.evidence || [], factLine, 'evidence') + field('ev_text', (d.evidence || []).length ? 'Add another fact' : 'A fact', textIn('ev_text', '', 400, 'For example: Invoice 104 for 60,000 was due on 15 Oct.')) + field('ev_date', 'Date', dateIn('ev_date', '')) + field('ev_source', 'Where it came from', textIn('ev_source', '', 200, 'For example: email from the customer')) + `<div class="ws-f wide"><span class="dc-label">How sure is this?</span>${stateIn('ev_state', 'confirmed')}</div>`,
      read: (f, d) => f.ev_text.value.trim() ? { evidence: [...(d.evidence || []), { text: f.ev_text.value, date: f.ev_date.value, source: f.ev_source.value, state: f.ev_state.value }] } : null },
    { key: 'options', q: 'What could you do?', done: d => (d.options || []).length >= 2, list: true,
      form: d => listItems(d.options || [], optionLine, 'options') + suggestHtml(d) + ((d.options || []).length < 4 ? field('op_title', (d.options || []).length ? 'Add another option' : 'An option', textIn('op_title', '', 160, 'For example: Pause new work until a part-payment arrives')) + field('op_gains', 'What it gains', textIn('op_gains', '', 400)) + field('op_costs', 'What it costs or risks', textIn('op_costs', '', 400)) : '<p class="ws-small">Four options is the most. Remove one to add another.</p>'),
      read: (f, d) => f.op_title?.value.trim() ? { options: [...(d.options || []), { title: f.op_title.value, gains: f.op_gains.value, costs: f.op_costs.value, from: 'owner' }] } : null },
    { key: 'choose', q: 'Which option will you take?', done: d => !!d.chosen, special: 'choose',
      form: d => (d.options || []).length ? `<fieldset class="dc-choose"><legend class="vh">Options</legend>${d.options.map(o => `<label class="dc-opt"><input type="radio" name="option" value="${esc(o.id)}" ${d.chosen?.option === o.id ? 'checked' : ''} data-title="${esc(o.title)}">${optionLine(o)}</label>`).join('')}</fieldset>`
        + field('why', 'Why this one?', areaIn('why', d.chosen?.why, 600, 'For example: keeps the customer while limiting new unpaid work.', 2), 'Saved so you can look back later.')
        + field('next_text', 'Next action', textIn('next_text', d.next_action?.text, 300, 'For example: Call the finance manager and agree a date in writing'))
        + field('next_owner', 'Who does it', textIn('next_owner', d.next_action?.owner, 120, '', 'list="dc-people"')) + field('next_due', 'By when', dateIn('next_due', d.next_action?.due))
        + (d.next_action?.task ? '' : '<label class="dc-check dc-wide"><input type="checkbox" name="add_task" checked><span>Also add the next action to Tasks</span></label>')
        + `<datalist id="dc-people">${people().map(p => `<option value="${esc(p)}">`).join('')}</datalist>`
        : '<p class="ws-muted">Add at least one option first.</p>' },
    { key: 'plan_b', q: 'What is your Plan B?', done: d => !!(d.plan_b?.switch_when && d.plan_b?.action),
      form: d => { const b = d.plan_b || {}; return field('switch_when', 'Switch to Plan B when', textIn('switch_when', b.switch_when, 400, 'For example: no payment by 30 Nov, or they ask for more work first'), 'A clear sign, not a feeling.') + field('pb_action', 'Plan B', textIn('pb_action', b.action, 400, 'For example: stop work and move the team to the next job')) + field('pb_owner', 'Who decides to switch', textIn('pb_owner', b.owner, 120, '', 'list="dc-people"')) + field('pb_needs', 'What Plan B needs', textIn('pb_needs', b.needs, 400, 'Money, people or time')) + field('review_on', 'Review date', dateIn('review_on', b.review_on)) + `<datalist id="dc-people">${people().map(p => `<option value="${esc(p)}">`).join('')}</datalist>`; },
      read: f => ({ plan_b: { switch_when: f.switch_when.value, action: f.pb_action.value, owner: f.pb_owner.value, needs: f.pb_needs.value, review_on: f.review_on.value } }) },
    { key: 'accepted_risks', q: 'Is there a risk you are choosing to accept?', done: d => (d.accepted_risks || []).length > 0, list: true,
      form: d => listItems(d.accepted_risks || [], riskLine, 'accepted_risks') + field('rk_text', 'The risk', textIn('rk_text', '', 300, 'For example: the customer may still pay late next time')) + field('rk_reason', 'Why you accept it', textIn('rk_reason', '', 300)) + field('rk_limit', 'Up to what limit', textIn('rk_limit', '', 200, 'For example: no more than 30 days late')),
      read: (f, d) => f.rk_text.value.trim() ? { accepted_risks: [...(d.accepted_risks || []), { text: f.rk_text.value, reason: f.rk_reason.value, limit: f.rk_limit.value }] } : null },
  ];
  const nextStep = d => STEPS.find(s => !s.done(d) && !(d.skipped || []).includes(s.key));

  function suggestHtml(d) {
    const s = ui.suggest?.id === d.id ? ui.suggest : null;
    const have = new Set((d.options || []).map(o => o.title.toLowerCase()));
    const list = s?.options?.filter(o => !have.has(o.title.toLowerCase())) || [];
    return `<div class="dc-suggest">${s?.loading ? '<p class="ws-small" role="status">BaseLattice is thinking…</p>'
      : s ? `${list.length ? `<p class="ws-small">BaseLattice’s suggestions. Add the ones that fit.</p><ul class="dc-items">${list.map((o, i) => `<li>${optionLine(o)}<button type="button" class="ws-btn small" data-dc-add-suggest="${i}">Add</button></li>`).join('')}</ul>` : '<p class="ws-small">You have added all of BaseLattice’s suggestions.</p>'}${s.unknowns?.length ? `<p class="ws-small">Worth finding out: ${s.unknowns.map(esc).join(' · ')}</p>` : ''}`
      : d.ai_private === true ? '<p class="ws-small">This decision is private from AI, so BaseLattice cannot suggest options. You can still add your own.</p>'
      : `<button type="button" class="ws-btn ghost small" data-dc-suggest>Ask BaseLattice for options</button><small class="ws-small"> Uses 1 credit. Nothing is saved until you add it.</small>`}</div>`;
  }

  function stepCard(d) {
    const s = ui.step ? STEPS.find(x => x.key === ui.step) : nextStep(d);
    if (!s) return reviewCard(d);
    const i = STEPS.indexOf(s), editing = ui.step && s.done(d) && !s.list;
    return `<section class="ws-card dc-step" aria-labelledby="dc-q"><p class="dc-count">Question ${i + 1} of ${STEPS.length}</p><h3 id="dc-q">${s.q}</h3>
      <form class="ws-form dc-form" data-dc-step="${s.key}" novalidate>${s.form(d)}<p class="ws-err" role="alert" ${ui.err ? '' : 'hidden'}>${esc(ui.err)}</p>
      <div class="ws-row">${s.list && s.done(d) ? `<button type="submit" class="ws-btn" name="more">Add</button><button type="button" class="ws-btn primary" data-dc-next>Next question</button>` : `<button type="submit" class="ws-btn primary">${editing ? 'Save' : s.special === 'choose' ? 'Choose this action' : 'Save and continue'}</button>`}
      ${ui.step && !(s.list && s.done(d)) ? '<button type="button" class="ws-btn ghost" data-dc-cancel>Cancel</button>' : s.list && s.done(d) ? '' : '<button type="button" class="ws-link" data-dc-skip>Skip for now</button>'}</div></form></section>`;
  }

  function reviewCard(d) {
    if (d.status === 'closed') {
      const r = d.review || {};
      return `<section class="ws-card dc-step"><h3>Result reviewed</h3><p>${chip(RESULT[r.result] || 'Reviewed', r.result === 'resolved' ? 'good' : r.result === 'not_resolved' ? 'bad' : '')} ${r.at ? `on ${esc(fmtDate(r.at.slice(0, 10)))}` : ''}</p>${r.note ? `<p class="ws-muted">${esc(r.note)}</p>` : ''}${r.confirmed_amount != null ? `<p class="ws-small">Confirmed: ${A.money(r.confirmed_amount, d.currency)}</p>` : ''}<div class="ws-row"><button type="button" class="ws-btn ghost" data-dc-reopen>Reopen</button></div></section>`;
    }
    if (!d.chosen) return `<section class="ws-card dc-step"><h3>Choose an action when you are ready</h3><p class="ws-muted">You skipped some questions. Answer them any time from the sections below.</p><div class="ws-row"><button type="button" class="ws-btn primary" data-dc-goto="choose">Choose an action</button><button type="button" class="ws-btn ghost" data-dc-unskip>Show skipped questions</button></div></section>`;
    return `<section class="ws-card dc-step" aria-labelledby="dc-rq"><h3 id="dc-rq">How did it turn out?</h3><p class="ws-muted">This decision stays open until you review the real result. Finishing the task alone does not close it.</p>
      <form class="ws-form dc-form" data-dc-review novalidate><div class="dc-seg wrap" role="radiogroup" aria-label="Result">${Object.entries(RESULT).map(([k, l]) => `<label><input type="radio" name="result" value="${k}"><span>${l}</span></label>`).join('')}</div>
      ${field('note', 'What happened', areaIn('note', '', 600, 'For example: they paid 30,000 on 2 Dec and promised the rest by 20 Dec.', 2))}
      ${field('confirmed_amount', `Money confirmed (${esc(d.currency || A.S.profile?.currency || 'AED')})`, textIn('confirmed_amount', '', 20, '', 'inputmode="decimal"'), 'Only money you can see in your account or records. Leave empty if none.')}
      <p class="ws-err" role="alert" ${ui.err ? '' : 'hidden'}>${esc(ui.err)}</p><div class="ws-row"><button type="submit" class="ws-btn primary">Save the result</button></div></form>
      ${d.reviews?.length ? `<p class="ws-small">Earlier checks: ${d.reviews.map(r => `${RESULT[r.result]} (${fmtDate(r.at.slice(0, 10))})`).map(esc).join(' · ')}</p>` : ''}</section>`;
  }

  /* ---------- the one view ---------- */
  function nowCard(d) {
    const t = task(d), b = d.plan_b || {};
    const chosen = d.chosen ? `<b>${esc(d.chosen.title)}</b><small>${esc(d.chosen.why)}</small>` : '<span class="ws-muted">Not chosen yet</span>';
    const next = d.next_action ? `<b>${esc(d.next_action.text)}</b><small>${[d.next_action.owner, d.next_action.due && `by ${when(d.next_action.due)}`, t && (t.status === 'done' ? 'task done' : 'in Tasks')].filter(Boolean).map(esc).join(' · ')}</small>` : '<span class="ws-muted">Set when you choose</span>';
    const planB = b.action ? `<b>${esc(b.action)}</b><small>${[b.switch_when && `Switch when: ${b.switch_when}`, b.owner, b.review_on && `review ${when(b.review_on)}`].filter(Boolean).map(esc).join(' · ')}</small>` : '<span class="ws-muted">No Plan B yet</span>';
    return `<section class="dc-now" aria-label="Where this decision stands"><div><span class="k">Chosen action</span>${chosen}</div><div><span class="k">Next action</span>${next}</div><div><span class="k">Plan B</span>${planB}</div>
      ${d.status === 'decided' ? `<p class="dc-open">${t?.status === 'done' ? 'The task is done. ' : ''}Still open until you review the result.</p>` : ''}</section>`;
  }

  function section(title, step, body) {
    return `<section class="dc-sec"><div class="dc-sec-head"><h4>${title}</h4>${step ? `<button type="button" class="ws-link" data-dc-goto="${step}">Edit</button>` : ''}</div>${body}</section>`;
  }
  function detail(d) {
    const ev = d.evidence || [], ops = d.options || [], rk = d.accepted_risks || [];
    return `<a class="ws-link dc-back" href="#decisions">← All decisions</a>
      <header class="dc-head"><h2>${esc(d.title)}</h2><div class="ws-row">${chip(KIND_SHORT[d.kind] || 'Change')}${statusChip(d)}${d.decide_by && d.status === 'open' ? `<span class="ws-small ${daysTo(d.decide_by) < 0 ? 'bad' : ''}">Decide by ${esc(when(d.decide_by))}</span>` : ''}</div>
        <p class="ws-small dc-priv">${d.ai_private === true ? 'Private from AI: BaseLattice does not see this decision.' : 'BaseLattice can use this decision.'} <button type="button" class="ws-link" data-dc-private="${d.ai_private === true ? 'off' : 'on'}">${d.ai_private === true ? 'Allow AI' : 'Keep private from BaseLattice'}</button></p></header>
      ${nowCard(d)}${stepCard(d)}
      <details class="dc-all" ${ui.openAll ? 'open' : ''}><summary>Everything in this decision</summary>
        ${section('What changed', 'changed', d.changed ? `<p>${esc(d.changed)}</p><p class="ws-small">${d.changed_on ? `On ${esc(fmtDate(d.changed_on))}` : ''}${d.decide_by ? ` · decide by ${esc(fmtDate(d.decide_by))}` : ''}</p>` : '<p class="ws-muted">Not added</p>')}
        ${section('Money at stake', 'at_stake', d.at_stake != null ? `<p>${amount(d)}</p>${d.effect ? `<p class="ws-small">${esc(d.effect)}</p>` : ''}` : '<p class="ws-muted">Not added</p>')}
        ${section('What matters and your limits', 'goal', `${d.goal ? `<p>${esc(d.goal)}</p>` : '<p class="ws-muted">What matters: not added</p>'}${d.limits ? `<p class="ws-small">Limits: ${esc(d.limits)}</p>` : `<p class="ws-small"><button type="button" class="ws-link" data-dc-goto="limits">Add your limits</button></p>`}`)}
        ${section('Facts', 'evidence', ev.length ? `<ul class="dc-facts">${ev.map(e => `<li>${factLine(e)}</li>`).join('')}</ul>` : '<p class="ws-muted">No facts yet</p>')}
        ${section('Options', 'options', ops.length ? `<ul class="dc-facts">${ops.map(o => `<li class="${d.chosen?.option === o.id ? 'chosen' : ''}">${d.chosen?.option === o.id ? '<span class="dc-pick">Chosen</span>' : ''}${optionLine(o)}</li>`).join('')}</ul>` : '<p class="ws-muted">No options yet</p>')}
        ${section('Accepted risks', 'accepted_risks', rk.length ? `<ul class="dc-facts">${rk.map(r => `<li>${riskLine(r)}</li>`).join('')}</ul>` : '<p class="ws-muted">None recorded</p>')}
      </details>
      <div class="ws-row dc-foot"><span class="sp"></span><button type="button" class="ws-btn ghost danger small" data-dc-delete>Delete this decision</button></div>`;
  }

  /* ---------- list ---------- */
  function createForm() {
    return `<section class="ws-card dc-step" aria-labelledby="dc-new-h"><h3 id="dc-new-h">What has changed?</h3><form class="ws-form dc-form" data-dc-create novalidate>
      <div class="dc-kinds" role="radiogroup" aria-label="Kind of change">${Object.entries(KIND).map(([k, l]) => `<label><input type="radio" name="kind" value="${k}" ${ui.kind === k ? 'checked' : ''}><span>${l}</span></label>`).join('')}</div>
      ${field('title', 'Name it in a few words', textIn('title', '', 160, TITLE_PH[ui.kind]))}
      ${field('changed', 'What happened', areaIn('changed', '', 1000, 'Rough is fine. You can add facts and numbers next.', 2))}
      <p class="ws-err" role="alert" ${ui.err ? '' : 'hidden'}>${esc(ui.err)}</p>
      <div class="ws-row"><button type="submit" class="ws-btn primary">Continue</button><button type="button" class="ws-btn ghost" data-dc-cancel-new>Cancel</button></div></form></section>`;
  }
  function card(d) {
    const n = d.status === 'open' ? nextStep(d) : null, b = d.plan_b || {};
    const line = d.next_action ? `Next: ${d.next_action.text}${d.next_action.due ? ` · ${when(d.next_action.due)}` : ''}` : n ? `Next question: ${n.q}` : 'Choose an action';
    return `<a class="ws-card dc-card" href="#decisions?id=${encodeURIComponent(d.id)}"><div class="ws-card-head"><h3>${esc(d.title)}</h3>${statusChip(d)}</div>
      <p class="dc-line">${esc(line)}</p>${b.action ? `<p class="ws-small">Plan B: ${esc(b.action)}${b.review_on ? ` · review ${esc(when(b.review_on))}` : ''}</p>` : ''}
      <p class="ws-small">${esc(KIND_SHORT[d.kind] || '')}${d.at_stake != null ? ` · ${A.money(d.at_stake, d.currency)} at stake` : ''}${d.decide_by && d.status === 'open' ? ` · decide by ${esc(when(d.decide_by))}` : ''}</p></a>`;
  }
  const sortKey = d => d.next_action?.due || d.decide_by || d.plan_b?.review_on || '9999';
  function list() {
    const ds = decisions(), live = ds.filter(d => d.status !== 'closed').sort((a, b) => sortKey(a).localeCompare(sortKey(b))), done = ds.filter(d => d.status === 'closed');
    const showNew = ui.creating || query().get('new') === '1';
    return `<p class="ws-lede">When something changes, record it here. Compare two or three options, choose one, and keep a Plan B. It stays open until you review the result.</p>
      ${showNew ? createForm() : `<div class="ws-tools"><span class="sp"></span><button type="button" class="ws-btn primary" data-dc-new>Something has changed</button></div>`}
      ${live.length ? `<div class="dc-list">${live.map(card).join('')}</div>` : showNew ? '' : '<div class="ws-empty"><p>No open decisions. When a customer pays late, asks for extra work or a contract costs more than planned, start here.</p></div>'}
      ${done.length ? `<details class="dc-all"><summary>Reviewed (${done.length})</summary><div class="dc-list">${done.map(card).join('')}</div></details>` : ''}`;
  }

  /* ---------- actions ---------- */
  const upsert = rec => { const i = A.S.records.findIndex(r => r.type === rec.type && r.id === rec.id); if (i >= 0) A.S.records[i] = rec; else A.S.records.push(rec); };
  async function send(path, body, d) {
    if (ui.busy) return null;
    ui.busy = true; ui.err = '';
    try {
      const out = await A.call(path, d ? { ...body, revision: d.revision } : body);
      if (out.record) upsert(out.record);
      if (out.task) upsert(out.task);
      return out;
    } catch (e) { if (!e.quiet) ui.err = e.message; return null; }
    finally { ui.busy = false; }
  }
  const redraw = (focus = '.dc-step h3') => { A.draw(); const el = document.querySelector(`#ws-main ${focus}`); if (el) { el.tabIndex = -1; el.focus({ preventScroll: true }); el.closest('section')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } };

  async function onSubmit(e, main) {
    const f = e.target.closest('form');
    if (!f || !main.contains(f)) return;
    e.preventDefault();
    const F = f.elements;
    if ('dcCreate' in f.dataset) {
      if (!F.title.value.trim()) { ui.err = 'Name it in a few words.'; A.draw(); return; }
      const out = await send('/api/ws/decisions', { title: F.title.value, kind: F.kind.value, changed: F.changed.value, changed_on: F.changed.value.trim() ? today() : '' });
      if (out) { ui.creating = false; ui.step = null; location.hash = `#decisions?id=${encodeURIComponent(out.record.id)}`; } else A.draw();
      return;
    }
    const d = current(); if (!d) return;
    if ('dcReview' in f.dataset) {
      const r = f.querySelector('[name=result]:checked');
      if (!r) { ui.err = 'Choose how it turned out.'; A.draw(); return; }
      const out = await send(`/api/ws/decisions/${encodeURIComponent(d.id)}/review`, { result: r.value, note: F.note.value, confirmed_amount: F.confirmed_amount.value }, d);
      if (out) A.toast(r.value === 'too_early' ? 'Saved. The decision stays open.' : 'Result saved.');
      redraw(); return;
    }
    const s = STEPS.find(x => x.key === f.dataset.dcStep); if (!s) return;
    if (s.special === 'choose') {
      const o = f.querySelector('[name=option]:checked');
      if (!o) { ui.err = 'Choose one option.'; A.draw(); return; }
      const out = await send(`/api/ws/decisions/${encodeURIComponent(d.id)}/choose`, { option: o.value, why: F.why.value, next_text: F.next_text.value, next_owner: F.next_owner.value, next_due: F.next_due.value, add_task: !!F.add_task?.checked }, d);
      if (out) { ui.step = null; A.toast(out.task ? 'Action chosen and added to Tasks.' : 'Action chosen.'); }
      redraw(); return;
    }
    const body = s.read(F, d);
    if (!body) { if (s.list && s.done(d)) { ui.step = null; redraw(); } else { ui.err = 'Add something, or skip for now.'; A.draw(); } return; }
    const skipped = (d.skipped || []).filter(k => k !== s.key);
    const out = await send(`/api/ws/decisions/${encodeURIComponent(d.id)}`, { ...body, ...(skipped.length !== (d.skipped || []).length ? { skipped } : {}) }, d);
    if (out) ui.step = s.list ? s.key : null;
    redraw(s.list && out ? `[data-dc-step="${s.key}"] input` : '.dc-step h3');
  }

  async function onClick(e, main) {
    const t = e.target.closest('button,a');
    if (!t || !main.contains(t)) return;
    const d = current(), ds = t.dataset;
    if ('dcNew' in ds) { ui.creating = true; ui.err = ''; redraw('#dc-title'); return; }
    if ('dcCancelNew' in ds) { ui.creating = false; ui.err = ''; if (query().get('new')) location.hash = '#decisions'; else A.draw(); return; }
    if (!d) return;
    const base = `/api/ws/decisions/${encodeURIComponent(d.id)}`;
    if ('dcSkip' in ds) { const s = nextStep(d); if (s) { await send(base, { skipped: [...(d.skipped || []), s.key] }, d); } redraw(); }
    else if ('dcNext' in ds) { ui.step = null; ui.err = ''; redraw(); }
    else if ('dcCancel' in ds) { ui.step = null; ui.err = ''; redraw(); }
    else if ('dcGoto' in ds) { ui.step = ds.dcGoto; ui.err = ''; redraw(); document.querySelector('#ws-main .dc-step')?.scrollIntoView({ block: 'start', behavior: 'smooth' }); }
    else if ('dcUnskip' in ds) { await send(base, { skipped: [] }, d); redraw(); }
    else if ('dcReopen' in ds) { await send(`${base}/reopen`, {}, d); redraw(); }
    else if ('dcRemove' in ds) {
      const k = ds.dcRemove, items = (d[k] || []).filter(x => x.id !== ds.id);
      if (k === 'options' && d.chosen?.option === ds.id) { A.toast('That is your chosen action. Choose another option first.'); return; }
      await send(base, { [k]: items }, d); if (ui.err) A.toast(ui.err); A.draw();
    }
    else if ('dcPrivate' in ds) {
      const on = ds.dcPrivate === 'on';
      const out = await send('/api/ws/ai-private', { type: 'decision', id: d.id, private: on }, d);
      A.toast(out ? (on ? 'Kept private from BaseLattice.' : 'BaseLattice can suggest options again.') : ui.err); A.draw();
    }
    else if ('dcSuggest' in ds) {
      ui.suggest = { id: d.id, loading: true }; A.draw();
      try { const out = await A.call(`${base}/suggest`, {}); ui.suggest = { id: d.id, options: out.options, unknowns: out.unknowns }; }
      catch (x) { ui.suggest = null; if (!x.quiet) A.toast(x.message); }
      A.draw();
    }
    else if (ds.dcAddSuggest !== undefined) {
      const have = new Set((d.options || []).map(o => o.title.toLowerCase()));
      const o = (ui.suggest?.options || []).filter(x => !have.has(x.title.toLowerCase()))[Number(ds.dcAddSuggest)];
      if (!o) return;
      if ((d.options || []).length >= 4) { A.toast('Four options is the most. Remove one first.'); return; }
      const out = await send(base, { options: [...(d.options || []), o] }, d); if (out) ui.step = 'options'; if (ui.err) A.toast(ui.err); A.draw();
    }
    else if ('dcDelete' in ds) {
      if (!confirm(`Delete “${d.title}”? This cannot be undone. Any task it added stays in Tasks.`)) return;
      const out = await send(`${base}/delete`, {}, d);
      if (out) { A.S.records = A.S.records.filter(r => !(r.type === 'decision' && r.id === d.id)); A.toast('Decision deleted.'); location.hash = '#decisions'; } else A.toast(ui.err);
    }
  }

  let lastId = null;
  window.BLDecisions = {
    page(api) {
      A = api;
      const id = query().get('id');
      if (id !== lastId) { ui.step = null; ui.err = ''; lastId = id; }
      if (!id) return list();
      const d = current();
      return d ? detail(d) : '<div class="ws-empty"><p>That decision was not found. It may have been deleted.</p><a class="ws-btn" href="#decisions">All decisions</a></div>';
    },
    after(main, api) {
      A = api;
      if (main.dataset.dcWired) return;
      main.dataset.dcWired = '1';
      main.addEventListener('submit', e => { if (location.hash.startsWith('#decisions')) onSubmit(e, main); });
      main.addEventListener('click', e => { if (location.hash.startsWith('#decisions')) onClick(e, main); });
      main.addEventListener('change', e => {
        if (!location.hash.startsWith('#decisions')) return;
        if (e.target.name === 'kind' && e.target.closest('[data-dc-create]')) { ui.kind = e.target.value; const t = main.querySelector('#dc-title'); if (t) t.placeholder = TITLE_PH[ui.kind]; }
        if (e.target.name === 'option') { const n = main.querySelector('#dc-next_text'); if (n && !n.value) n.placeholder = `For example: start on “${e.target.dataset.title}”`; }
      });
    },
    /* Today: open decisions first, with the next action and Plan B. */
    today(api) {
      A = api;
      const live = decisions().filter(d => d.status !== 'closed').sort((a, b) => sortKey(a).localeCompare(sortKey(b)));
      if (!live.length) return `<section class="ws-card dc-today empty"><div><h3>Something has changed?</h3><p class="ws-small">A late payment, extra work, or a contract costing more. Compare your options and keep a Plan B.</p></div><a class="ws-btn" href="#decisions?new=1">Start a decision</a></section>`;
      return `<section class="ws-card dc-today"><div class="ws-card-head"><h3>Decisions</h3><a class="ws-link" href="#decisions">All</a></div><ul class="dc-today-list">${live.slice(0, 3).map(d => {
        const n = d.status === 'open' ? nextStep(d) : null, b = d.plan_b || {};
        return `<li><a href="#decisions?id=${encodeURIComponent(d.id)}"><b>${esc(d.title)}</b><span>${esc(d.next_action ? `Next: ${d.next_action.text}${d.next_action.due ? ` · ${when(d.next_action.due)}` : ''}` : n ? `Next question: ${n.q}` : 'Choose an action')}</span>${b.action ? `<small>Plan B: ${esc(b.action)}${b.review_on ? ` · review ${esc(when(b.review_on))}` : ''}</small>` : ''}</a></li>`;
      }).join('')}</ul></section>`;
    },
  };
})();
