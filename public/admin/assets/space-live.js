/* Admin space: Live onboarding (requirements ADM-4.1, ADM-4.2, ADM-5.1, ADM-5.4).
   Who is talking to Rodo now and in the last two days, each one's step from Start to pilot, and their
   chat as it happens. Also today's onboarding chat cost against the daily cap, and leads waiting.
   Refreshes every 5 seconds while open. Server: /api/admin/live in server/admin-clients.js. */
(() => {
  const EVERY = 5000, WATCH_EVERY = 4000;
  const S = { data: null, error: null, timer: null, watch: null, watchTimer: null, seen: 0 };
  const ago = (c, iso) => {
    const s = Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 1000));
    return s < 60 ? 'just now' : s < 3600 ? `${Math.round(s / 60)} min ago` : s < 86400 ? `${Math.round(s / 3600)} h ago` : c.when(iso);
  };
  const dots = (c, steps) => `<span class="lv-dots" aria-label="${c.esc(steps.filter(s => s.done).map(s => s.label).join(', '))}">${steps.map(s => `<i class="${s.done ? 'on' : ''}" title="${c.esc(s.label)}"></i>`).join('')}</span>`;

  async function poll(c) {
    try { S.data = await c.api('/api/admin/live'); S.error = null; }
    catch (e) { S.error = e.status === 401 ? 'Your session ended. Refresh the page to sign in again.' : e.message; stop(); }
    paint(c);
  }
  function stop() { clearInterval(S.timer); S.timer = null; }
  function stopWatch() { clearInterval(S.watchTimer); S.watchTimer = null; S.watch = null; }

  function bodyHtml(c) {
    if (S.error) return `<p class="msg err">Could not load: ${c.esc(S.error)} <button class="linkbtn" type="button" data-lv-retry>Try again</button></p>`;
    const R = S.data;
    if (!R) return '<p class="sub">Loading…</p>';
    const today = R.now.slice(0, 10), live = R.sessions.filter(s => s.live), ob = R.onboarding;
    return `<div class="stats">
        ${c.stat('Talking to BaseLattice now', `<span class="lv-now${live.length ? ' on' : ''}"></span>${c.int(live.length)}`, `active in the last ${R.liveMinutes} min`)}
        ${c.stat('Started today', c.int(R.sessions.filter(s => String(s.created_at).startsWith(today)).length), 'new customers')}
        ${c.stat('Pilots created', c.int(R.sessions.filter(s => s.steps.at(-1).done).length), 'last 48 hours')}
        ${c.stat('Onboarding cost today', `${c.price(ob.usd)}`, `of ${c.usd(ob.cap)} daily cap${ob.reached ? ' · reached' : ''}`, c.meter(ob.usd, ob.cap))}
      </div>
      ${R.leadsWaiting ? `<p class="lv-leads"><a href="#requests">${c.int(R.leadsWaiting)} lead${R.leadsWaiting === 1 ? '' : 's'} waiting for you →</a></p>` : ''}
      <div class="lv-list">${R.sessions.map(s => `<button type="button" class="lv-row${s.live ? ' live' : ''}" data-lv-watch="${c.esc(s.id)}">
          <span class="lv-name"><b>${s.live ? '<span class="lv-now on" title="Live now"></span>' : ''}${c.esc(s.business || 'New customer')}</b><span class="sub mono">${c.esc(s.code)}</span></span>
          <span class="lv-step">${dots(c, s.steps)}<span>${c.esc(s.stage)}</span></span>
          <span class="lv-meta sub">${c.int(s.answers)} answers · ${c.int(s.notes)} notes · ${c.price(s.usd)}</span>
          <span class="lv-when sub">${c.esc(ago(c, s.updated_at))}</span></button>`).join('') || '<p class="sub">No onboarding in the last 48 hours. A new one appears here the moment someone starts.</p>'}</div>`;
  }
  function paint(c) {
    const n = document.getElementById('lv-body');
    if (n) { n.innerHTML = bodyHtml(c); bindBody(c); }
  }
  function bindBody(c) {
    document.querySelector('[data-lv-retry]')?.addEventListener('click', () => { S.error = null; start(c); });
    document.querySelectorAll('[data-lv-watch]').forEach(b => b.addEventListener('click', () => watch(c, b.dataset.lvWatch, b)));
  }
  function start(c) { stop(); poll(c); S.timer = setInterval(() => { if (!document.hidden) poll(c); }, EVERY); }

  /* Watching one chat: the conversation, what Rodo has noted, and the business map, as they grow. */
  async function watch(c, id, trigger) {
    stopWatch();
    S.watch = id; S.seen = 0;
    c.openDialog(`<div class="adm-dialog-head"><h2 id="dialog-title">Watching…</h2><button class="btn sm ghost" id="close" type="button">Close</button></div><div id="lv-watch"><p class="sub">Loading…</p></div>`, trigger);
    document.getElementById('close').addEventListener('click', stopWatch);
    const tick = async () => {
      if (S.watch !== id || document.getElementById('overlay').hidden) return stopWatch();
      let s;
      try { s = await c.api(`/api/admin/sessions/${encodeURIComponent(id)}`); }
      catch (e) { const n = document.getElementById('lv-watch'); if (n) n.innerHTML = `<p class="msg err">${c.esc(e.status === 404 ? 'This onboarding was deleted.' : e.message)}</p>`; return stopWatch(); }
      if (S.watch !== id) return;
      document.getElementById('dialog-title').textContent = s.businessName || 'New customer';
      const n = document.getElementById('lv-watch'), thread = n.querySelector('.thread'), atEnd = !thread || thread.scrollHeight - thread.scrollTop - thread.clientHeight < 40;
      const filled = s.sections.filter(x => x.status !== 'empty');
      n.innerHTML = `<p class="sub"><span class="lv-now on"></span>Updates every few seconds · status ${c.esc(s.status)} · ${c.int(s.answers)} answers · AI cost ${c.price(s.spentUsd)}${s.login?.email ? ` · gave email ${c.esc(s.login.email)}` : ''}${s.pilot ? ' · <b>pilot created</b>' : ''}</p>
        <div class="lv-watch">
          <div class="thread lv-thread">${s.messages.map((m, i) => `<div class="say ${m.role === 'user' ? 'me' : 'ai'}${i >= S.seen && S.seen ? ' new' : ''}">${c.esc(m.content)}</div>`).join('') || '<p class="sub">Waiting for the first message.</p>'}</div>
          <aside class="lv-side"><p class="pil-sh">What BaseLattice noted · ${s.notes.length}</p>${s.notes.length ? `<ul>${s.notes.map(x => `<li>${c.esc(x.text)}</li>`).join('')}</ul>` : '<p class="sub">Nothing yet.</p>'}
            <p class="pil-sh">Business map · ${filled.length} of ${s.sections.length}</p><ul class="adm-map">${s.sections.map(x => `<li><b>${c.esc(x.label)}</b> <span class="tag">${c.esc(x.status)}</span>${x.summary ? `<br><span class="sub">${c.esc(x.summary)}</span>` : ''}</li>`).join('')}</ul></aside>
        </div>`;
      S.seen = s.messages.length;
      const t = n.querySelector('.thread');
      if (t && atEnd) t.scrollTop = t.scrollHeight;
    };
    await tick();
    S.watchTimer = setInterval(() => { if (!document.hidden) tick(); }, WATCH_EVERY);
  }

  (window.ADMIN_SPACES ||= []).push({
    key: 'live', label: 'Live', order: 20,
    badge: () => (S.data?.sessions || []).filter(s => s.live).length,
    render(c) {
      const L = c.overview()?.limits || {}, cap = S.data?.onboarding?.cap ?? L.onboardingDailyUsd ?? 5;
      const stops = S.data?.onboarding?.stopsChats ?? !!Number(L.onboardingCapStopsChats);
      return `<h1 class="adm-h1">Live onboarding</h1>
        <p class="sub">From the moment someone clicks Start until their pilot is created. Each dot is a step: started, chatting with BaseLattice, notes taken, plan made, details given, pilot created. Open one to watch the chat as it happens.</p>
        <div id="lv-body">${bodyHtml(c)}</div>
        <section class="adm-sec"><h2>Daily cap for onboarding chats</h2>
          <p class="sub">No one pays yet, so onboarding chat cost is capped per day. When today’s cost reaches the cap, new onboarding chats stop until tomorrow and people are asked for their details instead; they show up under Leads &amp; requests. ${stops ? 'Chats already going stop too.' : 'Chats already going can finish.'} (The stop itself is done by the onboarding app.)</p>
          <form class="formrow" id="lv-cap"><div class="field"><label for="lv-cap-usd">Cap per day (US$)</label><input id="lv-cap-usd" type="number" min="0" step="0.5" value="${c.esc(cap)}"></div>
            <div class="field"><label for="lv-cap-stops">When the cap is reached</label><select id="lv-cap-stops"><option value="0"${stops ? '' : ' selected'}>Chats already going can finish</option><option value="1"${stops ? ' selected' : ''}>Stop chats already going too</option></select></div>
            <button class="btn sm" type="submit">Save cap</button></form></section>`;
    },
    mount(c) {
      bindBody(c);
      if (!S.timer) start(c);
      document.getElementById('lv-cap')?.addEventListener('submit', e => {
        e.preventDefault();
        const v = document.getElementById('lv-cap-usd').value, stops = document.getElementById('lv-cap-stops').value === '1';
        c.action('lv-cap', e.target, async () => { await c.api('/api/admin/settings', { limits: { onboardingDailyUsd: v, onboardingCapStopsChats: stops } }); await poll(c); }, 'Daily cap saved.');
      });
    },
    leave() { stop(); stopWatch(); },
  });
})();
