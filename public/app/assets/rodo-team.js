/* Three visual Rodo roles share the existing assistant. Selecting a character
   greets the owner on click; only the explicit Ask Rodo action opens the conversation. */
(() => {
  const ROLES = [
    { id: 'analyst', name: 'BaseLattice', label: 'Business Analyst', short: 'Analyst', description: 'Understand the numbers and risks.' },
    { id: 'researcher', name: 'BaseLattice', label: 'Strategic Researcher', short: 'Researcher', description: 'Compare options and prepare Plan B.' },
    { id: 'assistant', name: 'BaseLattice', label: 'Executive Assistant', short: 'Assistant', description: 'Keep the next steps moving.' },
  ];
  const STATES = [['idle', 'At rest'], ['wave', 'Hello'], ['thinking', 'Thinking'], ['listening', 'Listening'], ['speaking', 'Talking']];
  const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
  const role = value => ROLES.find(item => item.id === value) || ROLES[2];
  const bindings = new WeakMap();
  let count = 0;
  const avatar = (id, size, state = 'idle', gentle = false) => window.Voice?.avatar(size, state, id, { gentle })
    || '<span class="rodo-team-fallback" aria-hidden="true">B</span>';

  function html({ compact = false, floating = false, selected = 'assistant', showStates = false, open = false } = {}) {
    const current = role(selected), titleId = `rodo-team-title-${++count}`;
    if (floating) return `<aside class="rodo-team rodo-corner" data-rodo-team data-rodo-corner data-selected-role="${current.id}" aria-label="Your BaseLattice team">
      <div class="rodo-corner-group" role="group" aria-label="Meet your BaseLattice team">${ROLES.map(item => `
        <button class="rodo-corner-character" type="button" data-rodo-role="${item.id}" aria-label="Ask BaseLattice — ${esc(item.label)}" aria-pressed="${item.id === current.id}">
          <span class="rodo-corner-art" data-rodo-visual>${avatar(item.id, 64, 'idle', true)}</span>
          <span class="rodo-corner-label">${esc(item.short)}</span>
        </button>`).join('')}</div>
      </aside>`;
    const cards = `<div class="rodo-team-grid" role="group" aria-label="Explore BaseLattice’s roles">${ROLES.map(item => `
      <button class="rodo-team-card" type="button" data-rodo-role="${item.id}" aria-pressed="${item.id === current.id}">
        <span class="rodo-team-art" data-rodo-visual>${avatar(item.id, 120, 'idle', true)}</span>
        <span class="rodo-team-copy"><span class="rodo-team-name">BaseLattice <span aria-hidden="true">—</span> ${esc(item.label)}</span><span class="rodo-team-description">${esc(item.description)}</span></span>
      </button>`).join('')}</div>`;
    const content = `<div class="rodo-team-content">${cards}
      <p class="rodo-team-status" data-rodo-team-status role="status" aria-live="polite">${esc(current.label)}: ${esc(current.description)}</p>
      ${showStates ? `<div class="rodo-team-expressions" role="group" aria-label="Preview the selected character’s expressions"><span>Character preview</span>${STATES.map(([state, label]) => `<button type="button" data-rodo-state="${state}" aria-pressed="${state === 'idle'}">${label}</button>`).join('')}</div>` : ''}</div>`;
    if (compact) return `<details class="rodo-team rodo-team-compact" data-rodo-team data-selected-role="${current.id}"${open ? ' open' : ''}>
      <summary><span class="rodo-team-thumbs" aria-hidden="true">${ROLES.map(item => avatar(item.id, 28)).join('')}</span><span id="${titleId}">Meet your BaseLattice team</span><span class="rodo-team-toggle" aria-hidden="true">+</span></summary>${content}</details>`;
    return `<section class="rodo-team" data-rodo-team data-selected-role="${current.id}" aria-labelledby="${titleId}">
      <header class="rodo-team-heading"><h2 id="${titleId}">Meet your BaseLattice team</h2><p>Three roles. One clear next step.</p></header>${content}</section>`;
  }

  function roots(container) {
    if (!container?.querySelectorAll) return [];
    return container.matches?.('[data-rodo-team]') ? [container] : [...container.querySelectorAll('[data-rodo-team]')];
  }

  function bind(container, { onSelect, onAsk } = {}) {
    const handles = roots(container).map(team => {
      bindings.get(team)?.destroy();
      const controller = new AbortController(), timers = new Map(), floating = team.hasAttribute('data-rodo-corner');
      const cards = [...team.querySelectorAll('[data-rodo-role]')], greeting = team.querySelector('[data-rodo-greeting]');
      let preview = 'idle', greetingTimer = null, restoringFocus = false;
      const pose = (card, state) => window.Voice?.setState(card?.querySelector('[data-rodo-visual]'), state);
      const clear = card => { clearTimeout(timers.get(card)); timers.delete(card); };
      const settle = card => { clear(card); pose(card, card?.dataset.rodoRole === team.dataset.selectedRole ? preview : 'idle'); };
      const closeGreeting = (restoreFocus = false) => {
        clearTimeout(greetingTimer); greetingTimer = null;
        if (!greeting) return;
        const hadFocus = greeting.contains(document.activeElement);
        greeting.hidden = true;
        cards.forEach(card => card.setAttribute('aria-expanded', 'false'));
        if (restoreFocus && hadFocus) {
          restoringFocus = true;
          cards.find(card => card.dataset.rodoRole === (greeting.dataset.role || team.dataset.selectedRole))?.focus({ preventScroll: true });
          restoringFocus = false;
        }
      };
      const showGreeting = current => {
        if (!greeting) return;
        clearTimeout(greetingTimer);
        greeting.dataset.role = current.id;
        greeting.hidden = false;
        cards.forEach(card => card.setAttribute('aria-expanded', String(card.dataset.rodoRole === current.id)));
        greetingTimer = setTimeout(() => { if (!greeting.contains(document.activeElement) && !greeting.matches(':hover')) closeGreeting(); }, 5000);
      };
      const hello = card => {
        clear(card); pose(card, 'wave');
        timers.set(card, setTimeout(() => { timers.delete(card); settle(card); }, 1700));
      };
      const setPreview = state => {
        if (!STATES.some(([id]) => id === state)) return;
        preview = state; cards.forEach(settle);
        team.querySelectorAll('[data-rodo-state]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.rodoState === state)));
      };
      const select = value => {
        const current = role(value); team.dataset.selectedRole = current.id;
        cards.forEach(card => { clear(card); card.setAttribute('aria-pressed', String(card.dataset.rodoRole === current.id)); pose(card, 'idle'); });
        setPreview('idle');
        const status = team.querySelector('[data-rodo-team-status]');
        if (status) status.textContent = `${current.label}: ${current.description}`;
        hello(cards.find(card => card.dataset.rodoRole === current.id));
        if (floating) { onSelect?.(current.id, { ...current }); onAsk?.(current.id); return; }
        onSelect?.(current.id, { ...current });
      };
      team.addEventListener('click', event => {
        const card = event.target.closest('[data-rodo-role]');
        if (card && team.contains(card)) { select(card.dataset.rodoRole); return; }
        if (event.target.closest('[data-rodo-dismiss]')) { closeGreeting(true); return; }
        if (event.target.closest('[data-rodo-ask]')) { closeGreeting(); onAsk?.(greeting?.dataset.role || team.dataset.selectedRole); return; }
        const expression = event.target.closest('[data-rodo-state]');
        if (expression && team.contains(expression)) setPreview(expression.dataset.rodoState);
      }, { signal: controller.signal });
      team.addEventListener('pointerover', event => {
        const card = event.target.closest('[data-rodo-role]');
        if (card && team.contains(card) && !floating && !card.contains(event.relatedTarget)) hello(card);
      }, { signal: controller.signal });
      team.addEventListener('pointerout', event => {
        const card = event.target.closest('[data-rodo-role]');
        if (card && team.contains(card) && !card.contains(event.relatedTarget) && !card.contains(document.activeElement)) settle(card);
      }, { signal: controller.signal });
      team.addEventListener('focusin', event => {
        const card = event.target.closest('[data-rodo-role]');
        if (card && team.contains(card) && !floating && !restoringFocus) hello(card);
      }, { signal: controller.signal });
      team.addEventListener('focusout', event => {
        const card = event.target.closest('[data-rodo-role]');
        if (card && team.contains(card) && !card.contains(event.relatedTarget)) settle(card);
        if (floating && event.relatedTarget && !team.contains(event.relatedTarget)) closeGreeting();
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
      if (floating) {
        document.addEventListener('pointerdown', event => { if (!team.contains(event.target)) closeGreeting(); }, { signal: controller.signal });
        document.addEventListener('keydown', event => {
          if (event.key === 'Escape' && !document.body.matches('.ws-locked,.voice-on,.dialog-open')) closeGreeting(true);
        }, { signal: controller.signal });
      }
      const handle = { select, setState: setPreview, close: closeGreeting, destroy() {
        controller.abort(); clearTimeout(greetingTimer); cards.forEach(clear); cards.forEach(card => pose(card, 'idle'));
        bindings.delete(team);
      } };
      bindings.set(team, handle); return handle;
    });
    return {
      select: id => handles.forEach(handle => handle.select(id)),
      setState: state => handles.forEach(handle => handle.setState(state)),
      close: () => handles.forEach(handle => handle.close()),
      destroy: () => handles.forEach(handle => handle.destroy()),
    };
  }
  window.RodoTeam = { html, bind, roles: ROLES.map(item => ({ ...item })) };
})();
