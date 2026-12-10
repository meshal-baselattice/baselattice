/* The three Rodo characters. This introduction previews their roles and poses;
   it does not start another conversation, call AI or change workspace records. */
(() => {
  const ROLES = [
    { id: 'analyst', name: 'Rodo', label: 'Business Analyst', description: 'Understand the numbers and risks.' },
    { id: 'researcher', name: 'Rodo', label: 'Strategic Researcher', description: 'Compare options and prepare Plan B.' },
    { id: 'assistant', name: 'Rodo', label: 'Executive Assistant', description: 'Keep the next steps moving.' },
  ];
  const STATES = [
    ['idle', 'At rest'], ['wave', 'Hello'], ['thinking', 'Thinking'],
    ['listening', 'Listening'], ['speaking', 'Talking'],
  ];
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  const role = value => ROLES.find(item => item.id === value) || ROLES[2];
  const bindings = new WeakMap();
  let count = 0;

  const avatar = (id, size, state = 'idle') => window.Voice?.avatar(size, state, id)
    || '<span class="rodo-team-fallback" aria-hidden="true">R</span>';

  function html({ compact = false, selected = 'assistant', showStates = false, open = false } = {}) {
    const current = role(selected), titleId = `rodo-team-title-${++count}`;
    const cards = `<div class="rodo-team-grid" role="group" aria-label="Explore Rodo’s roles">${ROLES.map(item => `
      <button class="rodo-team-card" type="button" data-rodo-role="${item.id}" aria-pressed="${item.id === current.id}">
        <span class="rodo-team-art" data-rodo-visual>${avatar(item.id, 120)}</span>
        <span class="rodo-team-copy"><span class="rodo-team-name">Rodo <span aria-hidden="true">—</span> ${esc(item.label)}</span><span class="rodo-team-description">${esc(item.description)}</span></span>
      </button>`).join('')}</div>`;
    const content = `<div class="rodo-team-content">${cards}
      <p class="rodo-team-status" data-rodo-team-status role="status" aria-live="polite">${esc(current.label)}: ${esc(current.description)}</p>
      ${showStates ? `<div class="rodo-team-expressions" role="group" aria-label="Preview the selected character’s expressions"><span>Character preview</span>${STATES.map(([state, label]) => `<button type="button" data-rodo-state="${state}" aria-pressed="${state === 'idle'}">${label}</button>`).join('')}</div>` : ''}
      </div>`;
    if (compact) return `<details class="rodo-team rodo-team-compact" data-rodo-team data-selected-role="${current.id}"${open ? ' open' : ''}>
      <summary><span class="rodo-team-thumbs" aria-hidden="true">${ROLES.map(item => avatar(item.id, 28)).join('')}</span><span id="${titleId}">Meet your Rodo team</span><span class="rodo-team-toggle" aria-hidden="true">+</span></summary>${content}</details>`;
    return `<section class="rodo-team" data-rodo-team data-selected-role="${current.id}" aria-labelledby="${titleId}">
      <header class="rodo-team-heading"><h2 id="${titleId}">Meet your Rodo team</h2><p>Three roles. One clear next step.</p></header>${content}</section>`;
  }

  function roots(container) {
    if (!container?.querySelectorAll) return [];
    return container.matches?.('[data-rodo-team]') ? [container] : [...container.querySelectorAll('[data-rodo-team]')];
  }

  function bind(container, { onSelect } = {}) {
    const teams = roots(container);
    const handles = teams.map(team => {
      bindings.get(team)?.destroy();
      const controller = new AbortController(), timers = new Map();
      const cards = [...team.querySelectorAll('[data-rodo-role]')];
      let preview = 'idle';
      const pose = (card, state) => window.Voice?.setState(card?.querySelector('[data-rodo-visual]'), state);
      const clear = card => { clearTimeout(timers.get(card)); timers.delete(card); };
      const settle = card => {
        clear(card);
        pose(card, card?.dataset.rodoRole === team.dataset.selectedRole ? preview : 'idle');
      };
      const hello = card => {
        clear(card);
        pose(card, 'wave');
        timers.set(card, setTimeout(() => { timers.delete(card); settle(card); }, 1700));
      };
      const setPreview = state => {
        if (!STATES.some(([id]) => id === state)) return;
        preview = state;
        cards.forEach(settle);
        team.querySelectorAll('[data-rodo-state]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.rodoState === state)));
      };
      const select = value => {
        const current = role(value);
        team.dataset.selectedRole = current.id;
        cards.forEach(card => { clear(card); card.setAttribute('aria-pressed', String(card.dataset.rodoRole === current.id)); pose(card, 'idle'); });
        setPreview('idle');
        const status = team.querySelector('[data-rodo-team-status]');
        if (status) status.textContent = `${current.label}: ${current.description}`;
        hello(cards.find(card => card.dataset.rodoRole === current.id));
        onSelect?.(current.id, { ...current });
      };
      team.addEventListener('click', event => {
        const card = event.target.closest('[data-rodo-role]');
        if (card && team.contains(card)) { select(card.dataset.rodoRole); return; }
        const expression = event.target.closest('[data-rodo-state]');
        if (expression && team.contains(expression)) setPreview(expression.dataset.rodoState);
      }, { signal: controller.signal });
      team.addEventListener('pointerover', event => {
        const card = event.target.closest('[data-rodo-role]');
        if (card && team.contains(card) && !card.contains(event.relatedTarget)) hello(card);
      }, { signal: controller.signal });
      team.addEventListener('pointerout', event => {
        const card = event.target.closest('[data-rodo-role]');
        if (card && team.contains(card) && !card.contains(event.relatedTarget) && !card.contains(document.activeElement)) settle(card);
      }, { signal: controller.signal });
      team.addEventListener('focusin', event => {
        const card = event.target.closest('[data-rodo-role]');
        if (card && team.contains(card)) hello(card);
      }, { signal: controller.signal });
      team.addEventListener('focusout', event => {
        const card = event.target.closest('[data-rodo-role]');
        if (card && team.contains(card) && !card.contains(event.relatedTarget)) settle(card);
      }, { signal: controller.signal });
      team.addEventListener('keydown', event => {
        const card = event.target.closest('[data-rodo-role]');
        if (!card || !team.contains(card)) return;
        const index = cards.indexOf(card);
        const next = event.key === 'Home' ? 0 : event.key === 'End' ? cards.length - 1
          : ['ArrowRight', 'ArrowDown'].includes(event.key) ? (index + 1) % cards.length
          : ['ArrowLeft', 'ArrowUp'].includes(event.key) ? (index - 1 + cards.length) % cards.length : null;
        if (next !== null) { event.preventDefault(); cards[next].focus(); }
      }, { signal: controller.signal });
      const handle = { select, setState: setPreview, destroy() {
        controller.abort();
        cards.forEach(clear);
        cards.forEach(card => pose(card, 'idle'));
        bindings.delete(team);
      } };
      bindings.set(team, handle);
      return handle;
    });
    return {
      select: id => handles.forEach(handle => handle.select(id)),
      setState: state => handles.forEach(handle => handle.setState(state)),
      destroy: () => handles.forEach(handle => handle.destroy()),
    };
  }

  window.RodoTeam = { html, bind, roles: ROLES.map(item => ({ ...item })) };
})();
