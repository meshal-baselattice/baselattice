{
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const usd = n => n == null ? '–' : '$' + Number(n).toFixed(n < 1 ? 4 : 2);
const price = n => `<span class="price">${usd(n)}</span>`;
const int = n => Number(n || 0).toLocaleString('en-US');
const when = s => s ? s.replace('T', ' ').slice(0, 16) : '';
let D = null, A = null, P = null, activityDays = 7;
const pending = new Set();
let retryAction = null, dialogTrigger = null, savedDraft = null;

function notice(message, kind = 'success', retry = null) {
  if (!$('overlay').hidden) {
    // The invite sheet already says what happened; only errors need a line there.
    if (kind !== 'error' && $('dialog').querySelector('.inv-sheet')) return;
    let box = $('dialog-status');
    if (!box) {
      box = document.createElement('div'); box.id = 'dialog-status'; box.className = 'msg';
      box.innerHTML = '<span></span><button class="linkbtn" type="button" hidden>Try again</button>';
      const head = $('dialog').querySelector('.adm-dialog-head, .inv-head, .menu-head');
      if (head) head.after(box); else $('dialog').prepend(box);
    }
    box.setAttribute('role', kind === 'error' ? 'alert' : 'status');
    box.classList.toggle('err', kind === 'error');
    box.querySelector('span').textContent = message;
    const button = box.querySelector('button'); button.hidden = !retry; button.onclick = () => retry?.();
    if (kind === 'error') { box.tabIndex = -1; box.scrollIntoView({ block: 'nearest' }); box.focus({ preventScroll: true }); }
    return;
  }
  const box = $('admin-status');
  box.hidden = false;
  box.classList.toggle('err', kind === 'error');
  box.setAttribute('role', kind === 'error' ? 'alert' : 'status');
  $('admin-status-text').textContent = message;
  // On the chat page notices float just above the message box and fade, so they never push the chat around.
  clearTimeout(notice.t);
  box.classList.toggle('busy', /…$/.test(message));
  const dock = document.querySelector('.rc-dock');
  if (dock) { const r = dock.getBoundingClientRect(); box.style.setProperty('--toast-bottom', `${Math.max(16, innerHeight - r.top + 12)}px`); box.style.setProperty('--toast-x', `${r.left + r.width / 2}px`); }
  // Signed in, every notice is a toast (bottom right on computers, bottom on phones): it fades after a few
  // seconds; a problem stays until tapped or the next notice.
  const toast = document.body.classList.contains('has-rail');
  box.classList.toggle('toast', toast);
  if (toast) { box.classList.remove('toast-in'); void box.offsetWidth; box.classList.add('toast-in'); box.onclick = e => { if (!e.target.closest('button')) box.hidden = true; }; }
  if (kind !== 'error' && !/…$/.test(message) && (toast || document.body.classList.contains('on-chat'))) notice.t = setTimeout(() => { box.hidden = true; }, 3200);
  retryAction = retry;
  $('admin-retry').hidden = !retry;
  if (kind === 'error' && !toast) box.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}
$('admin-retry').addEventListener('click', () => retryAction?.());

async function action(key, control, task, success = 'Saved.', working = 'Saving…') {
  if (pending.has(key)) return;
  pending.add(key);
  const node = typeof control === 'function' ? control() : control;
  const controls = !node ? [] : node.matches('button, input, select') ? [node] : [...node.querySelectorAll('button, input, select')];
  const previous = controls.map(n => [n, n.disabled]);
  previous.forEach(([n]) => { n.disabled = true; n.setAttribute('aria-busy', 'true'); });
  notice(working);
  try {
    const result = await task();
    if (success) notice(typeof success === 'function' ? success(result) : success);
    return result;
  } catch (err) {
    if (err.refreshOnly) {
      notice(`Your change was saved, but the dashboard could not refresh: ${err.message}`, 'error', () => action('refresh-view', null, err.refreshOnly, 'Dashboard refreshed.', 'Refreshing dashboard…'));
    } else if (err.status === 401) {
      savedDraft = Object.fromEntries([...document.querySelectorAll('#invite input, #invite select, #limits input')].map(n => [n.id, n.value]));
      closeDialog();
      showLogin('Your admin session ended (sessions last 5 hours). Sign in again.');
    } else notice(err.message || 'Could not save. Please try again.', 'error', () => action(key, control, task, success, working));
  } finally {
    pending.delete(key);
    previous.forEach(([n, disabled]) => { n.disabled = disabled; n.removeAttribute('aria-busy'); });
  }
}

/* One page per job, so nothing is crammed onto one screen.
   Spaces: a new admin page is its own file (public/admin/assets/space-<name>.js), loaded before this
   one in admin.html, that adds itself to window.ADMIN_SPACES:
     { key, label, order, render(ctx) → html, mount(ctx), leave(), badge(ctx) }
   ctx (below) gives it the shared helpers. Nothing here changes when a space is added (ADM-6.1).
   The space with the lowest order opens first after sign-in: the cost dashboard (ADM-2). */
const BUILT_SPACES = (window.ADMIN_SPACES || []).slice();
const LEGACY = [
  ['overview', 'Overview'], ['requests', 'Requests'], ['onboardings', 'Onboardings'], ['pilots', 'Workspaces'], ['activity', 'Activity'],
  ['cost', 'AI cost'], ['imports', 'Data imports'], ['incidents', 'Incidents'], ['qa', 'QA review'], ['invites', 'Invites'], ['text', 'Website text (CMS)'],
];
/* The More menu in groups, by job, so a page is found by what you want to do. Pages not listed here
   (a new space) land in "Other". */
const MENU_GROUPS = [
  ['New clients', ['requests', 'invites', 'live', 'onboardings', 'pilots']],
  ['Money and numbers', ['cost', 'overview', 'activity']],
  ['Improve the product', ['research', 'imports', 'incidents', 'qa']],
  ['Website', ['text']],
];
const MENU_ICON = { requests: 'requests', invites: 'note', live: 'live', onboardings: 'people', pilots: 'box', cost: 'money', overview: 'chart', activity: 'chart', research: 'research', imports: 'doc', incidents: 'shield', qa: 'shield', text: 'doc' };
let SPACES = [], TABS = [], MODS = [];
/* The admin's own modules (made with Rodo, server/admin-rodo.js) become spaces too, drawn by one
   generic screen (space-modules.js) from their config: never a hand-built page. */
function setSpaces(mods = MODS) {
  MODS = mods;
  const made = mods.filter(m => !m.hidden && window.ADMIN_MODULE_SPACE).map(m => window.ADMIN_MODULE_SPACE(m));
  SPACES = [...BUILT_SPACES, ...made].sort((a, b) => (a.order ?? 50) - (b.order ?? 50));
  TABS = [['home', 'Home'], ...SPACES.map(x => [x.key, x.label]), ...LEGACY];
}
setSpaces([]);
// Home opens first: onboarding a new client is one button there.
const HOME = 'home';
/* The rail (left on desktop, bottom on phones): Rodo first, then the everyday spaces, the admin's
   own modules, and More for everything else. Phones show the first four and More. */
// Rodo is not in the menu: he waits in the bottom-right corner of every page (openRodo).
const RAIL = ['home', 'clients', 'costs', 'challengers', 'students'];
const ICON = {
  home: '<path d="M3 11l9-7 9 7M5 9.5V20h14V9.5M10 20v-6h4v6"/>', chat: '<path d="M4 5h16v11H9l-5 4z"/>', costs: '<path d="M12 3v18M16.5 7.5c0-1.7-2-3-4.5-3s-4.5 1.3-4.5 3 2 2.6 4.5 3 4.5 1.3 4.5 3-2 3-4.5 3-4.5-1.3-4.5-3"/>',
  clients: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5M16 4.7a3.5 3.5 0 0 1 0 6.6M18 14.8c2 .7 3.2 2.4 3.5 5.2"/>',
  live: '<path d="M3 12h4l3-7 4 14 3-7h4"/>', research: '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.5 15.5L21 21"/>', challengers: '<path d="M12 3l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.4 6.8 19.1l1-5.8-4.3-4.1 5.9-.9z"/>', signout: '<path d="M14 4h5v16h-5M10 8l-4 4 4 4M6 12h11"/>', requests: '<path d="M3 13l3-8h12l3 8v6H3zM3 13h5l1 3h6l1-3h5"/>', more: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  people: '<circle cx="12" cy="8" r="4"/><path d="M4 21c.8-4 4-6 8-6s7.2 2 8 6"/>', doc: '<path d="M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6"/>', money: '<rect x="3" y="6" width="18" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>', note: '<path d="M5 3h14v18H5zM9 8h6M9 12h6M9 16h3"/>', shield: '<path d="M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6z"/>',
  students: '<path d="M2 9l10-5 10 5-10 5zM6 11v5c0 1.7 2.7 3 6 3s6-1.3 6-3v-5M22 9v6"/>',
  box: '<path d="M3 7l9-4 9 4v10l-9 4-9-4zM3 7l9 4 9-4M12 11v10"/>', chart: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>', clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
};
const icon = k => `<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICON[k] || ICON.box}</svg>`;
const tab = () => { const h = location.hash.slice(1).split('?')[0]; return TABS.some(t => t[0] === h) ? h : HOME; };
const spaceOf = key => SPACES.find(x => x.key === key) || null;
let leaving = null;
const queues = {}, queueCounts = {}, PAGE_SIZE = 20;
const queueState = name => queues[name] ||= { q: '', status: ['requests', 'imports'].includes(name) ? 'new' : 'all', page: 1, record: '' };
const inviteState = i => i.revoked ? 'revoked' : Date.parse(i.expires_at) <= Date.now() ? 'expired' : i.used_sessions >= i.max_sessions ? 'used' : 'ready';
function queueRows(name, records) {
  const state = queueState(name), q = state.q.toLowerCase();
  const filtered = records.filter(r => (!state.record || r.id === state.record) && (state.status === 'all' || (name === 'invites' ? inviteState(r) : r.status) === state.status) && (!q || JSON.stringify(r).toLowerCase().includes(q)));
  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE)); state.page = Math.min(pages, Math.max(1, state.page));
  queueCounts[name] = { total: records.length, filtered: filtered.length, pages };
  return filtered.slice((state.page - 1) * PAGE_SIZE, state.page * PAGE_SIZE);
}
function queueTools(name, records, statuses = []) {
  queueRows(name, records); const state = queueState(name), count = queueCounts[name];
  return `<form class="adm-queue" data-queue="${name}"><div class="field"><label for="queue-${name}">Find a business or contact</label><input id="queue-${name}" type="search" name="q" value="${esc(state.q)}" maxlength="160" placeholder="Business, name, email or code"></div>${statuses.length ? `<div class="field"><label for="status-${name}">Status</label><select id="status-${name}" name="status"><option value="all">All statuses</option>${statuses.map(([key, label]) => `<option value="${key}"${state.status === key ? ' selected' : ''}>${label}</option>`).join('')}</select></div>` : ''}<button class="btn sm" type="submit">Search</button><button class="linkbtn" type="button" data-queue-clear="${name}">Clear filters</button><p class="sub" role="status">${count.filtered} matching of ${count.total} retained records${state.record ? ' · selected business' : ''}.</p></form>`;
}
function queuePagination(name) {
  const count = queueCounts[name], state = queueState(name);
  if (count.pages <= 1) return ''; // one page: no Previous and Next to look at
  return `<nav class="adm-pagination" aria-label="${name} pages"><button class="btn sm ghost" type="button" data-queue-page="${name}" data-offset="-1" ${state.page === 1 ? 'disabled' : ''}>Previous</button><span>Page ${state.page} of ${count.pages}</span><button class="btn sm ghost" type="button" data-queue-page="${name}" data-offset="1" ${state.page === count.pages ? 'disabled' : ''}>Next</button></nav>`;
}
function applyRecordLink() {
  const state = queueState(tab()), record = new URLSearchParams(location.hash.split('?')[1] || '').get('record') || '';
  state.record = record; if (record) { state.status = 'all'; state.page = 1; }
}
applyRecordLink();

async function api(url, body, method) {
  const opts = body === undefined && !method ? {} : { method: method || 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) };
  const r = await fetch(url, opts);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(j.error || 'Request failed'); e.status = r.status; throw e; }
  return j;
}

async function load({ throwOnFailure = false } = {}) {
  try {
    const [d, mods, look] = await Promise.all([api('/api/admin/overview'), api('/api/admin/modules').catch(() => ({ modules: MODS })), api('/api/admin/theme').catch(() => ({ theme: 'dark' }))]);
    D = d; setSpaces(mods.modules); setTheme(look.theme); $('login').hidden = true; document.body.classList.remove('signing-in'); castStop(); document.body.classList.add('has-rail'); if ($('rodo-panel').hidden) $('rodo-fab').hidden = false; render();
    sessionClock();
    if (savedDraft) { Object.entries(savedDraft).forEach(([id, value]) => { if ($(id)) $(id).value = value; }); savedDraft = null; }
  }
  catch (e) {
    if (e.status === 401) showLogin();
    if (throwOnFailure) { e.refreshOnly = () => load({ throwOnFailure: true }); throw e; }
    if (e.status !== 401) notice(`Could not refresh the dashboard: ${e.message}`, 'error', load);
  }
}

/* The real Anthropic bill: loaded on its own when the AI cost tab opens, so a slow or missing
   admin key never holds up the dashboard. */
let BILL = null, billLoading = false;
async function loadBill(fresh = false) {
  if (billLoading) return; billLoading = true;
  try { BILL = await api(`/api/admin/anthropic-bill${fresh ? '?fresh=1' : ''}`); }
  catch (e) { BILL = { configured: true, error: e.message }; }
  finally { billLoading = false; }
  if ($('bill')) { $('bill').innerHTML = billHtml(); bindBill(); }
}
function billHtml() {
  const head = '<h2>Real Anthropic bill this month</h2>';
  if (!BILL) return `${head}<p class="sub">Loading…</p>`;
  if (!BILL.configured) return `${head}<p class="sub">Not connected yet. Create an Admin API key (starts with sk-ant-admin) in the Anthropic Console under Settings → Admin keys, then run <span class="mono">npm run setup:admin-key</span> in your own Terminal and redeploy the admin app. Until then the numbers on this page are this app’s own count.</p>`;
  if (BILL.error) return `${head}<p class="sub">${esc(BILL.error)} <button class="linkbtn" id="bill-refresh" type="button">Try again</button></p>`;
  const ours = D?.spend?.month?.usd || 0, other = BILL.total_usd - ours;
  return `${head}<p class="sub">From Anthropic’s own records, ${esc(BILL.from.slice(0, 10))} to ${esc((BILL.refreshed_at || 'now').replace('T', ' ').slice(0, 16))} UTC (Anthropic’s data lags by a few hours, up to a day). Before discounts and credits; the invoice is final. <button class="linkbtn" id="bill-refresh" type="button">Refresh</button></p>
    <div class="stats">
      ${stat('Anthropic says', price(BILL.total_usd), 'this month, every key')}
      ${stat('This app logged', price(ours), 'this month, live site')}
      ${stat('Used outside this app', price(Math.max(0, other)), other > 0.01 ? 'other keys, testing, Console' : 'none: the two match')}
    </div>
    ${table('<th>API key</th><th class="n">Requests</th><th>Models</th><th class="n">Cost</th>', BILL.keys.map(k => `<tr><td>${esc(k.name || 'Unnamed key')}<br><span class="sub mono">${esc(k.api_key_id || '')}</span></td><td class="n">${int(k.requests)}</td><td class="mono">${Object.entries(k.models).sort((a, b) => b[1] - a[1]).map(([m, v]) => `${esc(m)} ${usd(v)}`).join('<br>')}</td><td class="n"><b>${price(k.usd)}</b></td></tr>`).join(''), 'No usage recorded by Anthropic yet this month.', 4)}`;
}
function bindBill() { $('bill-refresh')?.addEventListener('click', () => { BILL = null; $('bill').innerHTML = billHtml(); loadBill(true); }); }

const meter = (used, cap) => `<div class="bar cost"><i style="width:${cap ? Math.min(100, (used / cap) * 100) : 0}%"></i></div>`;
const stat = (label, value, sub = '', extra = '') => `<div class="stat"><span>${label}</span><b class="mono">${value}</b>${sub ? `<span>${sub}</span>` : ''}${extra}</div>`;
const table = (head, rows, empty, cols) => `<div class="tbl"><table><thead><tr>${head}</tr></thead><tbody>${rows || `<tr><td colspan="${cols}" class="sub">${empty}</td></tr>`}</tbody></table></div>`;
const hbar = (label, value, max, suffix = '') => `<div class="hbar"><span class="hl">${esc(label)}</span><span class="ht"><i style="width:${max ? Math.max(value ? 2 : 0, Math.round(value / max * 100)) : 0}%"></i></span><b class="mono">${value}${suffix}</b></div>`;

/* ---------- Rodo: which character and colour the Pilot app shows (server/admin.js, installRodoRoutes) ----------
   A new colour is baked here, in this browser, into the two finished pictures the app uses
   (live 640 px, portrait 373 px), so the app never has to recolour him and he shows with no delay. */
const RODO_AT = '/admin/assets/';
// Christmas, Squishy and Cupcake are still the old bear: hidden from the picker until there are bunny versions
// (still shown if one is live, so it can be switched back).
const RODO_CHARS = [
  { key: 'classic', label: 'Classic', note: 'The new Rodo: the plush bunny. He keeps his own colours.', art: 'hd', live: 'rodo-bunny-live.webp', portraitArt: 'standard', portrait: 'rodo-bunny.webp', own: '#e9ddd2' },
  { key: 'christmas', hidden: true, label: 'Christmas', note: 'Santa suit and hat.', art: 'xmas', live: 'rodo-xmas-640.webp', portrait: 'rodo-xmas-373.webp', own: '#a9cfc6' },
  { key: 'squishy', hidden: true, label: 'Squishy', note: 'Red glitter jelly. Squashes when pressed.', art: 'squishy', live: 'rodo-squishy-640.webp', portrait: 'rodo-squishy-373.webp', own: '#8e1b2b' },
  { key: 'cupcake', hidden: true, label: 'Cupcake', note: 'Mint frosting on a cupcake.', art: 'cupcake', live: 'rodo-cupcake-640.webp', portrait: 'rodo-cupcake-373.webp', own: '#9fd3c9' },
];
const RODO_COLORS = [['mint', '#8fc7bd'], ['sky', '#9cc4e8'], ['lavender', '#bba8e0'], ['blush', '#f2b2c6'], ['peach', '#f6c09a'], ['butter', '#f1dd8a'], ['pine', '#5f9a78'], ['berry', '#d24a4a'], ['cocoa', '#8a6650'], ['charcoal', '#55595e']];
let RT = null; // the live Rodo choice (read by the chat header); the look page was removed 2026-12-17
const rodoChar = key => RODO_CHARS.find(c => c.key === key) || RODO_CHARS[0];
// The finished pictures for a choice: the character's own files, or recoloured copies (blob URLs, cached by rodo-character.js).
async function rodoPictures(sel) {
  const c = rodoChar(sel.character), live = RODO_AT + c.live, portrait = RODO_AT + c.portrait;
  if (!sel.color) return { live, portrait };
  const [l, p] = await Promise.all([window.Rodo.tintURL(live, sel.color, window.Rodo.tintSpec(c.art)), window.Rodo.tintURL(portrait, sel.color, window.Rodo.tintSpec(c.portraitArt || c.art))]);
  return { live: l, portrait: p };
}
/* ---------- Home feed (server/admin-feed.js): what happened across the platform, as cards ----------
   Close a card with ×; closed cards wait behind the "Closed" button at the top right and can come back. */
let FEED = null, feedLoading = false;
// How many client and student cards Home shows; Load more adds five.
let FEED_ALL = false; // What's new shows the newest 4 until Show all
const FEED_KIND = {
  request: ['Website request', '#2f6f4f'], client: ['New client', '#1f5a8a'], plan: ['Plan confirmed', '#1f5a8a'], cannot: ['Can’t build yet', '#a3122f'],
  change: ['Client asked', '#8a5a00'], import: ['Data import', '#5b4a8a'], credits: ['AI credits', '#8a5a00'], incident: ['Problem', '#a3122f'],
  challenge: ['Challenge', '#5b4a8a'], student: ['Students', '#2f6f4f'],
};
async function loadFeed() {
  if (feedLoading) return; feedLoading = true;
  try { FEED = await api('/api/admin/feed'); } catch (e) { FEED = { error: e.message, cards: [] }; }
  feedLoading = false;
  if (tab() === 'home') render();
}
const dayKey = iso => new Date(iso).toLocaleDateString('en-CA');
function dayLabel(iso) {
  const k = dayKey(iso), today = dayKey(new Date().toISOString()), y = dayKey(new Date(Date.now() - 864e5).toISOString());
  return k === today ? 'Today' : k === y ? 'Yesterday' : new Date(iso).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
}
const timeOfDay = iso => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
function feedCard(c, closed = false) {
  const [label, color] = FEED_KIND[c.kind] || ['Update', '#555'];
  return `<li class="fd-card" style="--k:${color}" data-card="${esc(c.id)}">
    <div class="fd-body"><p class="fd-kind"><i></i>${esc(label)} · ${esc(closed ? `${dayLabel(c.at)}, ${timeOfDay(c.at)}` : timeOfDay(c.at))}</p>
      <p class="fd-title">${c.href ? `<a href="${esc(c.href)}"${closed ? ' data-more' : ''}>${esc(c.title)}</a>` : esc(c.title)}</p>${c.text ? `<p class="fd-text">${esc(c.text)}</p>` : ''}</div>
    ${closed ? `<button class="hm-link" type="button" data-feed-back="${esc(c.id)}">Bring back</button>` : `<button class="fd-x" type="button" data-feed-close="${esc(c.id)}" aria-label="Close this card" title="Close">×</button>`}
  </li>`;
}
function feedHtml() {
  if (!FEED) return '<section class="hm-card fd"><div class="hm-head"><h2>What’s new</h2></div><p class="hm-empty">Reading what happened…</p></section>';
  if (FEED.error) return `<section class="hm-card fd"><div class="hm-head"><h2>What’s new</h2></div><p class="hm-empty">Could not load: ${esc(FEED.error)}</p></section>`;
  const open = FEED.cards.filter(c => !c.closed_at);
  const shown = FEED_ALL ? open : open.slice(0, 4);
  const groups = [];
  for (const c of shown) { const l = dayLabel(c.at); (groups.at(-1)?.[0] === l ? groups.at(-1)[1] : (groups.push([l, []]), groups.at(-1)[1])).push(c); }
  return `<section class="hm-card fd"><div class="hm-head"><h2>What’s new${open.length ? ` <i class="hm-n">${open.length}</i>` : ''}</h2>${open.length > 1 ? '<button class="hm-more" type="button" id="fd-all">Close all</button>' : ''}</div>
    ${groups.length ? groups.map(([l, list]) => `<h3 class="fd-day">${esc(l)}</h3><ul class="fd-list">${list.map(c => feedCard(c)).join('')}</ul>`).join('') : `<p class="hm-empty">You’re up to date. New requests, clients and anything Rodo can’t build show up here.</p>`}
    ${open.length > shown.length ? `<button class="btn ghost ec-load" type="button" id="fd-more">Show all ${open.length}</button>` : ''}
  </section>`;
}
function feedClosedButton() {
  const n = (FEED?.cards || []).filter(c => c.closed_at).length;
  return `<button class="fd-closedbtn" type="button" id="fd-closed"${n ? '' : ' disabled'} title="Cards you closed">${icon('note')}<span>Closed${n ? ` · ${n}` : ''}</span></button>`;
}
function feedClosedSheet(trigger) {
  const list = (FEED?.cards || []).filter(c => c.closed_at).sort((a, b) => b.at.localeCompare(a.at));
  openDialog(`<div class="inv-head"><h2 id="dialog-title">Closed cards</h2><button class="inv-x" id="close" type="button" aria-label="Close">×</button></div>
    <p class="sub">The last ${FEED?.days || 7} days. Bring one back to see it on Home again.</p>
    ${list.length ? `<ul class="fd-list">${list.map(c => feedCard(c, true)).join('')}</ul>` : '<p class="hm-empty">Nothing closed.</p>'}`, trigger);
  $('dialog').querySelectorAll('[data-more]').forEach(a => a.addEventListener('click', () => closeDialog()));
  $('dialog').querySelectorAll('[data-feed-back]').forEach(b => b.addEventListener('click', () => feedSet([b.dataset.feedBack], true, b)));
}
async function feedSet(ids, open, control) {
  const before = new Map(FEED.cards.map(c => [c.id, c.closed_at]));
  const at = new Date().toISOString();
  for (const c of FEED.cards) if (ids.includes(c.id)) c.closed_at = open ? null : at;
  if (open && control) control.closest('li')?.remove();
  render(); refreshFeedSheet();
  try { await api('/api/admin/feed/close', { ids, open }); }
  catch (e) { for (const c of FEED.cards) if (ids.includes(c.id)) c.closed_at = before.get(c.id); render(); notice(`Could not save that: ${e.message}`, 'error'); }
}

/* ---------- Cards for clients and students (Home, Clients, Students) ----------
   One look for both: logo (or initials), name, one line, the cost in burgundy, and a menu with Open and Delete.
   The space that owns the card answers its actions: space.cardAction(ctx, act, id, button). */
const initialsOf = t => String(t || '?').trim().split(/\s+/).slice(0, 2).map(w => w[0] || '').join('').toUpperCase() || '?';
function entityCard({ kind, id, title, text = '', logo = '', cost = '', note = '', actions = [['open', 'Open and edit'], ['delete', 'Delete']] }) {
  return `<article class="ec" data-ec-kind="${esc(kind)}" data-ec-id="${esc(id)}">
    <button class="ec-main" type="button" data-ec-act="open" aria-label="Open ${esc(title)}">
      <span class="ec-logo" data-initials="${esc(initialsOf(title))}">${logo ? `<img src="${esc(logo)}" alt="" loading="lazy">` : esc(initialsOf(title))}</span>
      <span class="ec-name">${esc(title)}</span>
      ${text ? `<span class="ec-desc">${esc(text)}</span>` : ''}
      <span class="ec-cost">${esc(cost)}${note ? ` <small>${esc(note)}</small>` : ''}</span>
    </button>
    <button class="ec-more" type="button" data-ec-menu aria-haspopup="menu" aria-expanded="false" aria-label="More for ${esc(title)}">&#8943;</button>
    <div class="ec-menu" role="menu" hidden>${actions.map(([act, label]) => `<button type="button" role="menuitem" data-ec-act="${esc(act)}"${act === 'delete' ? ' class="danger"' : ''}>${esc(label)}</button>`).join('')}</div>
  </article>`;
}
// A logo that fails to load falls back to the initials.
document.addEventListener('error', e => { const img = e.target; if (img.tagName === 'IMG' && img.parentElement?.classList.contains('ec-logo')) img.parentElement.textContent = img.parentElement.dataset.initials; }, true);
const closeCardMenus = except => document.querySelectorAll('.ec-menu:not([hidden])').forEach(m => { if (m !== except) { m.hidden = true; m.previousElementSibling?.setAttribute('aria-expanded', 'false'); } });
document.addEventListener('click', e => {
  const more = e.target.closest('[data-ec-menu]');
  if (more) { const m = more.nextElementSibling; closeCardMenus(m); m.hidden = !m.hidden; more.setAttribute('aria-expanded', String(!m.hidden)); if (!m.hidden) m.querySelector('button')?.focus(); return; }
  const act = e.target.closest('[data-ec-act]');
  if (!act) { if (!e.target.closest('.ec-menu')) closeCardMenus(); return; }
  const card = act.closest('.ec'); closeCardMenus();
  const space = spaceOf(card.dataset.ecKind === 'student' ? 'students' : 'clients');
  space?.cardAction?.(ctx, act.dataset.ecAct, card.dataset.ecId, card.querySelector('.ec-main'));
});
document.addEventListener('keydown', e => { if (e.key === 'Escape') closeCardMenus(); });

/* What's new on Home: one stacked card (the newest), like a notification. Tap it for all of them. */
function newsStack() {
  if (!FEED || FEED.error) return '';
  const open = FEED.cards.filter(c => !c.closed_at);
  if (!open.length) return '';
  const top = open[0], color = (FEED_KIND[top.kind] || [])[1] || '#555';
  return `<button class="hm-news${open.length > 1 ? ' stacked' : ''}" type="button" data-news-open style="--k:${color}">
    <span class="hm-news-ic">${icon('note')}</span>
    <span class="hm-news-txt"><b>${esc(top.title)}</b><small>What’s new${open.length > 1 ? ` · ${open.length} cards` : ''} · ${esc(timeOfDay(top.at))}</small></span></button>`;
}
function feedSheet(trigger) {
  const draw = () => `<div class="inv-head fd-sheet"><h2 id="dialog-title">What’s new</h2><button class="inv-x" id="close" type="button" aria-label="Close">×</button></div>
    <div class="fd-sheet-bar">${feedClosedButton()}</div>${feedHtml()}`;
  const bindSheet = () => {
    const d = $('dialog');
    $('close')?.addEventListener('click', closeDialog);
    d.querySelectorAll('[data-feed-close]').forEach(b => b.addEventListener('click', () => feedSet([b.dataset.feedClose], false)));
    $('fd-all')?.addEventListener('click', () => feedSet(FEED.cards.filter(c => !c.closed_at).map(c => c.id), false));
    $('fd-closed')?.addEventListener('click', e => feedClosedSheet(e.currentTarget));
    d.querySelectorAll('.fd-title a').forEach(a => a.addEventListener('click', () => closeDialog()));
  };
  FEED_ALL = true;
  openDialog(draw(), trigger); bindSheet();
  refreshFeedSheet = () => { if ($('dialog').querySelector('.fd-sheet')) { $('dialog').innerHTML = draw(); bindSheet(); } };
}
let refreshFeedSheet = () => {};
document.addEventListener('click', e => { const b = e.target.closest('[data-news-open]'); if (b) feedSheet(b); });
const homeCtx = () => ({ ...ctx, home: true, homeExtra: newsStack });
let homeOn = false; // Home's chat is on screen (render keeps it instead of redrawing it)


const SESSION_STAGE = { consent: 'Reading the privacy note', interview: 'Talking to Rodo', generating: 'Rodo is writing the plan', framework: 'Plan ready to check', confirmed: 'Plan confirmed' };
const greetingNow = () => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening'; };
const PAGES = {
  // Home is Rodo's chat, like ChatGPT: everything is asked through him. Pages are in the menu (☰).
  home() { return `<div class="hm-chat">${chatSpace().render(homeCtx())}</div>`; },
  text() {
    return `<h1 class="adm-h1">Website text</h1>
      <p class="sub">The words on baselattice.com, the invite page and onboarding. Pick a page, change any text, save, check the preview on the real page, then publish. Only wording changes; layout and links stay the same. The live wording and the ${TEXT_KEEP} versions before it are kept, so you can always go back.</p>
      <div id="text-app"><p class="sub">Reading the pages…</p></div>`;
  },
  overview() {
    const L = D.limits, sp = D.spend;
    const newReq = D.requests.filter(r => r.status === 'new'), newImp = (D.imports || []).filter(r => r.status === 'new');
    const todo = [
      ...newReq.map(r => `<li><a href="#requests?record=${encodeURIComponent(r.id)}"><span class="tag">Access request</span> ${esc(r.business)} · ${esc(r.name)}</a></li>`),
      ...newImp.map(r => `<li><a href="#imports?record=${encodeURIComponent(r.id)}"><span class="tag">Data import</span> ${esc(r.business || '')} · ${esc(r.systems)}</a></li>`),
      ...(D.creditRequests || []).map(r => `<li><a href="#pilots?record=${encodeURIComponent(r.id)}"><span class="tag">More assistant messages</span> ${esc(r.business || '')} · used ${int(r.used)}</a></li>`),
    ];
    return `<h1 class="adm-h1">Overview</h1>
      <p class="sub">Mode: <b>${D.aiMode === 'live' ? 'Live (real AI calls, real cost)' : 'Mock (test answers, no cost)'}</b> · AI is <b class="${D.aiEnabled ? '' : 'price'}">${D.aiEnabled ? 'on' : 'paused'}</b> · Dates in UTC</p>
      <div class="stats">
        ${stat('Waiting for you', int(newReq.length + newImp.length + (D.creditRequests || []).length), `${newReq.length} access, ${newImp.length} import, ${(D.creditRequests || []).length} credits`)}
        ${stat('Plans confirmed', int(D.funnel.confirmed), `of ${int(D.funnel.started)} onboardings started`)}
        ${stat('AI spent this month', price(sp.month.usd), `of ${usd(L.monthlyUsd)} cap`, meter(sp.month.usd, L.monthlyUsd))}
        ${stat('Cost per onboarding', price(D.avgPerOnboardingUsd), `${D.onboardingsLeftThisMonth ?? '–'} more fit this month`)}
      </div>
      <section class="adm-sec"><h2>Needs your attention</h2>${todo.length ? `<ul class="adm-todo">${todo.join('')}</ul>` : '<p class="sub">Nothing waiting. New requests appear here.</p>'}</section>
      <section class="adm-sec"><h2>Onboarding stages</h2><p class="sub">${esc(D.recordScope || "All retained records, current stages; these are not a single conversion cohort.")} Website visits and clicks are under Activity.</p>
        <div class="hbars">${[['Code requests', D.funnel.requests], ['Codes created', D.funnel.invites], ['Codes used', D.funnel.started], ['Started interview', D.funnel.interviewing], ['Plans created', D.funnel.plans], ['Plans confirmed', D.funnel.confirmed]].map(([k, v]) => hbar(k, v, Math.max(1, D.funnel.requests, D.funnel.invites, D.funnel.started))).join('')}</div></section>
      <p class="sub adm-sys">System: data ${esc(D.store === 'dynamodb' ? 'DynamoDB' : 'in memory (test only, lost on restart)')} · Email ${D.email ? 'on' : '<b>off</b>'} · Google Tag Manager ${D.analytics.gtm ? 'on' : 'off'} · Meta Pixel ${D.analytics.meta ? 'on' : 'off'}</p>`;
  },

  requests() {
    return `<h1 class="adm-h1">Requests</h1><p class="sub">People asking for a free onboarding code. “Invite” creates a code and tries to email it. “Create an invite” makes one for someone who did not ask on the website.</p>
      ${table('<th>Received</th><th>Name</th><th>Business</th><th>Type</th><th>Note</th><th>Status</th><th></th>', queueRows('requests', D.requests).map(r => `<tr><td class="mono">${when(r.created_at)}</td><td>${esc(r.name)}<br><span class="sub">${esc(r.email)}</span>${r.phone ? `<br><span class="sub">${esc(r.phone)}</span>` : ''}</td><td>${esc(r.business)}</td><td>${esc(r.sector)}${r.offer === 'pilot' ? '<br><span class="tag">Wants the pilot</span>' : ''}${r.source === 'start-full' ? '<br><span class="tag">Start was full that day</span>' : ''}</td><td style="min-width:200px">${esc(r.note)}</td><td><span class="tag">${esc(r.status)}</span>${r.invite_code ? `<br><span class="mono">${esc(r.invite_code)}</span>` : ''}</td>
        <td>${r.status === 'new' ? `<button class="btn sm" data-approve="${r.id}" data-label="${esc(r.business)}" type="button">Invite</button> <button class="linkbtn" data-decline="${r.id}" type="button">Decline</button>` : ''}</td></tr>`).join(''), 'No matching requests.', 7)}
      <div class="adm-sec"><button class="btn" type="button" id="req-new">Create an invite</button></div>
        <div id="invite-out" class="msg" hidden style="margin-top:12px"></div>`;
  },

  onboardings() {
    return `<h1 class="adm-h1">Onboardings</h1><p class="sub">Each owner’s interview and plan. Click a row to see the conversation and plan. AI cost is in red.</p>
      ${table('<th>Last activity</th><th>Business</th><th>Status</th><th class="n">Questions</th><th class="n">Drafts</th><th class="n">AI calls</th><th class="n">Cost</th><th></th>', queueRows('onboardings', D.sessions).map(s => `<tr class="adm-row-open" data-open="${esc(s.id)}"><td class="mono">${when(s.updated_at)}</td><td><button class="adm-rowname" type="button" data-view="${esc(s.id)}">${esc(s.business_name || '(not given yet)')}</button><br><span class="sub mono">${esc(s.invite_code)}</span></td><td><span class="tag">${esc(s.status)}</span></td><td class="n">${s.turns}</td><td class="n">${s.versions}</td><td class="n">${s.calls}</td><td class="n">${price(s.usd)}</td><td><button class="btn sm adm-del" data-sdel="${esc(s.id)}" data-code="${esc(s.invite_code)}" data-name="${esc(s.business_name || '(not given yet)')}" type="button">Delete</button></td></tr>`).join(''), 'No matching onboardings.', 8)}
      <p class="sub">Delete removes a test onboarding and its workspace. You type its code to confirm. Its AI cost is kept and listed under AI cost → Deleted onboardings.</p>`;
  },

  invites() {
    return `<h1 class="adm-h1">Invites</h1><p class="sub">Codes created so far. Revoke a code to stop unused ones working.</p>
      ${table('<th>Code</th><th>For</th><th class="n">Used</th><th class="n">AI budget</th><th>Expires</th><th>Actions</th>', queueRows('invites', D.invites).map(i => {
        const expired = new Date(i.expires_at).getTime() <= Date.now(), used = i.used_sessions >= i.max_sessions;
        const state = i.revoked ? 'Revoked' : expired ? 'Expired' : used ? 'Used' : 'Ready to send';
        const link = `${location.origin}/start?code=${encodeURIComponent(i.code)}`;
        return `<tr><td class="mono">${esc(i.code)}</td><td>${esc(i.label)}${i.email ? `<br><span class="sub">${esc(i.email)}</span>` : ''}${i.delivery ? `<br><span class="sub">${i.delivery.sent ? 'Accepted for sending' : 'Email not sent'} · ${when(i.delivery.at)} UTC${i.delivery.reason ? ` · ${esc(i.delivery.reason)}` : ''}</span>` : '<br><span class="sub">No saved email outcome</span>'}</td><td class="n">${i.used_sessions} of ${i.max_sessions}</td><td class="n">${i.budget_usd == null ? 'default' : price(i.budget_usd)}</td><td class="mono">${when(i.expires_at)}</td><td><span class="tag">${state}</span>${!i.revoked && !expired && !used ? `<div class="adm-actions"><button class="linkbtn" data-copy="${esc(link)}" type="button">Copy invite link</button>${i.email ? `<button class="linkbtn" data-resend="${esc(i.code)}" type="button">Resend invitation</button>` : ''}<button class="linkbtn" data-revoke="${esc(i.code)}" type="button">Revoke</button></div>` : ''}</td></tr>`;
      }).join(''), 'No matching invitations.', 6)}`;
  },

  imports() {
    return `<h1 class="adm-h1">Data imports</h1><p class="sub">Owners ask us to move their existing data (Excel, Zoho, QuickBooks…) into their workspace. Reply by email to agree how they send the file, then set the status.</p>
      ${table('<th>Received</th><th>Business</th><th>Where the data is</th><th>What to move</th><th>Size</th><th style="min-width:200px">Details</th><th>Status</th>', queueRows('imports', D.imports || []).map(r => `<tr><td class="mono">${when(r.created_at)}</td><td>${esc(r.business || '')}<br><span class="sub">${esc(r.email || '')}</span></td><td>${esc(r.systems)}</td><td>${esc(r.what)}</td><td>${esc(r.size)}</td><td>${esc(r.details)}${r.admin_note ? `<br><span class="sub">Note: ${esc(r.admin_note)}</span>` : ''}</td>
        <td><select data-import="${esc(r.id)}" data-previous="${esc(r.status)}" data-note="${esc(r.admin_note || '')}" aria-label="Import status for ${esc(r.business || r.email || 'this business')}">${[['new', 'New'], ['in_progress', 'In progress'], ['done', 'Done'], ['declined', 'Declined']].map(([k, l]) => `<option value="${k}" ${r.status === k ? 'selected' : ''}>${l}</option>`).join('')}</select></td></tr>`).join(''), 'No matching import requests.', 7)}`;
  },

  cost() {
    const L = D.limits, sp = D.spend;
    return `<h1 class="adm-h1">AI cost</h1>
      <p class="sub">Interview model ${esc(D.models.interview)} (${esc(D.effort.interview)} effort) · Plan model ${esc(D.models.framework)} (${esc(D.effort.framework)} effort)</p>
      <div class="stats">
        ${stat('Spent today', price(sp.today.usd), `of ${usd(L.dailyUsd)} daily cap`, meter(sp.today.usd, L.dailyUsd))}
        ${stat('Spent this month', price(sp.month.usd), `of ${usd(L.monthlyUsd)} monthly cap`, meter(sp.month.usd, L.monthlyUsd))}
        ${stat('Average per onboarding', price(D.avgPerOnboardingUsd), 'onboardings that reached a plan')}
        ${stat('Onboardings left this month', D.onboardingsLeftThisMonth ?? '–', 'at the current average')}
        ${stat('Rodo per customer this month', price(D.rodoPerCustomerMonthUsd), `average of ${int(D.rodoCustomersThisMonth)} customer${D.rodoCustomersThisMonth === 1 ? '' : 's'} using Rodo`)}
      </div>
      <section class="adm-sec" id="bill">${billHtml()}</section>
      <section class="adm-sec"><h2>Each customer</h2>
        <p class="sub">Added up from every AI call. Onboarding is the interview and plan (paid once). Rodo is the workspace assistant, the checkups and module design: the running cost each month.</p>
        ${table('<th>Business</th><th class="n">This month</th><th class="n">Rodo this month</th><th class="n">Onboarding</th><th class="n">Rodo all time</th><th class="n">Total</th><th class="n">AI calls</th><th>Last AI use</th>', (D.customers || []).map(c => `<tr><td>${esc(c.business_name || '(not given yet)')}${c.deleted ? ' <span class="tag">deleted</span>' : ''}<br><span class="sub mono">${esc(c.invite_code || '')}</span></td><td class="n">${price(c.month_usd)}</td><td class="n">${price(c.rodo_month_usd)}</td><td class="n">${price(c.onboarding_usd)}</td><td class="n">${price(c.rodo_usd)}</td><td class="n"><b>${price(c.total_usd)}</b></td><td class="n">${int(c.calls)}</td><td class="mono">${when(c.last_at)}</td></tr>`).join('') + (D.unlinkedCost ? `<tr><td class="sub">Not linked to a customer (tests, smoke checks)</td><td class="n">${price(D.unlinkedCost.month_usd)}</td><td></td><td></td><td></td><td class="n">${price(D.unlinkedCost.total_usd)}</td><td class="n">${int(D.unlinkedCost.calls)}</td><td></td></tr>` : ''), 'No customers yet.', 8)}</section>
      <section class="card strong">
        <div class="toggle"><b>AI is ${D.aiEnabled ? 'ON' : 'PAUSED'}</b>
          <button class="btn sm ${D.aiEnabled ? 'ghost' : ''}" id="toggle-ai" type="button">${D.aiEnabled ? 'Pause all AI now' : 'Turn AI back on'}</button>
          <span class="sub">Pausing stops new AI requests. Calls already in progress may complete. Owners keep their saved answers.</span></div>
        <form id="limits" class="formrow" style="margin-top:16px">
          <div class="field"><label for="l-m">Monthly cap (US$)</label><input id="l-m" type="number" min="0" step="1" value="${L.monthlyUsd}"></div>
          <div class="field"><label for="l-d">Daily cap (US$)</label><input id="l-d" type="number" min="0" step="1" value="${L.dailyUsd}"></div>
          <div class="field"><label for="l-o">Per onboarding (US$)</label><input id="l-o" type="number" min="0" step="0.5" value="${L.perOnboardingUsd}"></div>
          <div class="field"><label for="l-t">Max questions per onboarding</label><input id="l-t" type="number" min="1" step="1" value="${L.maxInterviewTurns}"></div>
          <div class="field"><label for="l-v">Max plan drafts</label><input id="l-v" type="number" min="1" step="1" value="${L.maxFrameworkVersions}"></div>
          <button class="btn" type="submit">Save limits</button>
        </form>
        <p class="sub" style="margin:10px 0 0">Before each AI call the server checks its worst-case cost against all caps and refuses it if any would be exceeded.</p>
      </section>
      <section class="adm-sec"><h2>This month by step</h2>
        ${table('<th>Step</th><th class="n">Calls</th><th class="n">Failed</th><th class="n">Input</th><th class="n">Cache read</th><th class="n">Cache write</th><th class="n">Output</th><th class="n">Avg cost</th><th class="n">Total</th>', D.byPurpose.map(p => `<tr><td>${esc(p.purpose)}</td><td class="n">${int(p.calls)}</td><td class="n">${int(p.failed)}</td><td class="n">${int(p.tin)}</td><td class="n">${int(p.tcache)}</td><td class="n">${int(p.twrite)}</td><td class="n">${int(p.tout)}</td><td class="n">${price(p.avg_usd)}</td><td class="n">${price(p.usd)}</td></tr>`).join(''), `No live AI calls this month.${D.mockCalls ? ` ${int(D.mockCalls)} test (mock) calls so far.` : ''}`, 9)}</section>
      ${(D.deletedSessions || []).length ? `<section class="adm-sec"><h2>Deleted onboardings</h2><p class="sub">Removed tests. Their AI cost stays in the totals above and is listed here.</p>
        ${table('<th>Deleted</th><th>Business</th><th>Status then</th><th class="n">AI calls</th><th class="n">Cost</th>', D.deletedSessions.map(d => `<tr><td class="mono">${when(d.deleted_at)}</td><td>${esc(d.business_name || '(name not kept)')}<br><span class="sub mono">${esc(d.invite_code || '')}</span></td><td><span class="tag">${esc(d.status || '')}</span></td><td class="n">${int(d.calls || 0)}</td><td class="n">${price(d.spent_usd || 0)}</td></tr>`).join('') + `<tr><td></td><td><b>Total</b></td><td></td><td class="n"><b>${int(D.deletedSessions.reduce((a, d) => a + (d.calls || 0), 0))}</b></td><td class="n"><b>${price(D.deletedSessions.reduce((a, d) => a + (d.spent_usd || 0), 0))}</b></td></tr>`, '', 5)}</section>` : ''}
      <section class="adm-sec"><h2>Recent AI calls</h2>
        ${table('<th>Time</th><th>Business</th><th>Step</th><th>Model</th><th class="n">In</th><th class="n">Cache read</th><th class="n">Out</th><th class="n">Seconds</th><th class="n">Cost</th><th>Result</th>', D.recentCalls.map(c => `<tr><td class="mono">${when(c.created_at)}</td><td>${esc(c.business_name || '')}</td><td>${esc(c.purpose)}</td><td class="mono">${esc(c.model)}</td><td class="n">${int(c.input_tokens + c.cache_write_tokens)}</td><td class="n">${int(c.cache_read_tokens)}</td><td class="n">${int(c.output_tokens)}</td><td class="n">${(c.ms / 1000).toFixed(1)}</td><td class="n">${c.mock ? 'test' : price(c.cost_usd)}</td><td>${c.ok ? 'ok' : `<span title="${esc(c.error)}">failed</span>`}</td></tr>`).join(''), 'No calls yet.', 10)}</section>
      <p class="fine">Prices used (US$ per million tokens): ${Object.entries(D.prices).map(([m, p]) => `${esc(m)} <span class="price">${p.in} in / ${p.out} out</span>`).join(' · ')}. Check current prices before switching models.</p>`;
  },

  pilots() {
    const head = `<h1 class="adm-h1">Workspaces</h1><p class="sub">Owners with a confirmed plan. Each pilot has its own sign-in address. The owner signs in with their onboarding email and a password they choose in their workspace settings. You never see the password.</p>`;
    if (!P) return head + '<p class="sub" id="pil-loading">Loading…</p>';
    const live = P.filter(x => x.login.lastSignInAt || x.status === 'active').length, withPw = P.filter(x => x.login.hasPassword).length;
    return head + `<div class="stats">${stat('Workspaces', int(P.length))}${stat('Active', int(live), 'project started or signed in')}${stat('Password set', int(withPw), `${P.length - withPw} still use email links`)}</div>
      <div class="pil-list">${P.length ? queueRows('pilots', P).map(x => `<article class="pil" id="pilot-${esc(x.id)}">
        <div class="pil-top"><div><h2>${esc(x.businessName)}</h2><p class="sub">${esc(x.ownerEmail || 'No email on file')}${x.project ? ` · ${esc(x.project)}` : ''}</p></div><span class="tag">${!x.project ? 'Workspace ready' : x.startDate > new Date().toISOString().slice(0, 10) ? 'Scheduled' : x.endDate && x.endDate < new Date().toISOString().slice(0, 10) ? 'Review due' : 'Project active'}</span></div>
        <div class="pil-url"><a class="mono" href="${esc(x.login.url)}" target="_blank" rel="noopener">${esc(x.login.url.replace(/^https?:\/\//, ''))}</a><button class="linkbtn" type="button" data-copy="${esc(x.login.url)}">Copy address</button></div>
        <dl class="pil-facts"><div><dt>Progress</dt><dd>${x.progress.completed} of ${x.progress.total} actions</dd></div><div><dt>Password</dt><dd>${x.login.hasPassword ? `Set ${when(x.login.passwordSetAt).slice(0, 10)}` : '<span class="price">Not set yet</span>'}</dd></div><div><dt>Last password sign-in</dt><dd>${x.login.lastSignInAt ? when(x.login.lastSignInAt) : 'Never'}</dd></div><div><dt>Workspace created</dt><dd>${when(x.createdAt).slice(0, 10)}</dd></div><div><dt>Project start date</dt><dd>${x.startDate || "Not set"}</dd></div><div><dt>Assistant messages</dt><dd>${x.credits ? `${int(x.credits.left)} left of ${int(x.credits.granted)}${x.credits.requestedAt ? ' · <span class="price">asked for more</span>' : ''}` : 'Not used yet'}</dd></div></dl>
        <div class="pil-act"><button class="btn sm" type="button" data-plink="${esc(x.id)}">Get a sign-in link</button><button class="linkbtn" type="button" data-credits="${esc(x.id)}" data-label="${esc(x.businessName)}">Add 100 assistant messages</button>${x.login.hasPassword ? `<button class="linkbtn" type="button" data-preset="${esc(x.id)}" data-label="${esc(x.businessName)}">Reset password</button>` : ''}<button class="btn sm adm-del" type="button" data-sdel="${esc(x.id)}" data-code="${esc(x.inviteCode || '')}" data-name="${esc(x.businessName)}">Delete workspace</button></div>
        <p class="pil-act"><a class="linkbtn" href="#qa?p=${encodeURIComponent(x.id)}">QA review</a> · <a class="linkbtn" href="/api/admin/pilots/${encodeURIComponent(x.id)}/scope/print#print" target="_blank" rel="noopener">Approved scope (PDF)</a></p>
        ${setupBlock(x)}
        <div class="pil-out" id="pl-${esc(x.id)}" hidden></div></article>`).join('') : '<p class="sub">No confirmed plans yet. An owner workspace appears here once a plan is confirmed. Advisor support is agreed separately.</p>'}</div>
      <p class="sub">“Get a sign-in link” makes a one-use link that lasts five minutes and tries to email it to the owner. Delivery status appears on the card. Send it yourself if email is unavailable. A new link replaces the previous one. Use it the first time, or when an owner forgets their password.</p>`;
  },

  activity() {
    const head = `<h1 class="adm-h1">Activity</h1>
      <p class="sub">Our own anonymous log of what visitors do: pages, clicks, how far they scroll and where they stop. It never records what anyone types. A visit is one browser tab and ends when the tab closes. Kept 90 days. Google Analytics (through Tag Manager) has more detail for visitors who accept cookies.</p>
      <div class="adm-seg" role="group" aria-label="Period">${[1, 7, 30, 90].map(d => `<button type="button" data-days="${d}" class="${activityDays === d ? 'on' : ''}" aria-pressed="${activityDays === d}">${d === 1 ? 'Today' : `${d} days`}</button>`).join('')}</div>`;
    if (!A || A.days !== activityDays) return head + '<p class="sub" id="act-loading">Loading…</p>';
    const fun = (rows, title, note) => `<section class="adm-sec"><h2>${title}</h2><p class="sub">${note}</p><div class="funnel">${rows.map((r, i) => `<div class="fr"><span class="fl">${esc(r.label)}</span><span class="ft"><i style="width:${r.visits ? Math.max(2, r.ofFirst) : 0}%"></i></span><b class="mono">${int(r.visits)}</b><span class="fd ${i && r.fromPrev != null && r.fromPrev < 50 ? 'drop' : ''}">${i && r.fromPrev != null ? `${r.fromPrev}% carried on` : ''}</span></div>`).join('')}</div></section>`;
    const maxDay = Math.max(1, ...A.daily.map(d => d.visits));
    return head + `
      <div class="stats">${stat('Visits', int(A.visits), A.days === 1 ? 'today' : `last ${A.days} days`)}${stat('On phones', `${A.visits ? Math.round(A.phone / A.visits * 100) : 0}%`, `${int(A.phone)} visits`)}${stat('Requests sent', int(A.website.at(-1).visits), 'in these visits')}${stat('Plans confirmed', int(A.onboarding[5].visits), 'in these visits')}</div>
      ${A.daily.length > 1 ? `<section class="adm-sec"><h2>Visits per day</h2><div class="hbars">${A.daily.map(d => hbar(d.day.slice(5), d.visits, maxDay)).join('')}</div></section>` : ''}
      ${fun(A.website, 'Website: from visit to request', 'How many visits reached each step. A low “carried on” figure (in red) shows where people drop off.')}
      ${fun(A.onboarding, 'Onboarding: from opening to workspace', 'Counted per browser visit, so an owner who comes back another day counts again. Overview has exact totals.')}
      <section class="adm-sec"><h2>Where people stopped in the chat</h2><p class="sub">Visits that answered at least once but did not ask for their plan, by the last answer they sent.</p>
        ${A.chatStops.length ? `<div class="hbars">${A.chatStops.map(s => hbar(`After answer ${s.after}`, s.visits, Math.max(...A.chatStops.map(x => x.visits)))).join('')}</div>` : '<p class="sub">No one stopped part-way in this period.</p>'}</section>
      <div class="adm-grid">
        <section class="adm-sec"><h2>Pages</h2>${table('<th>Page</th><th class="n">Views</th><th class="n">Visits</th><th class="n">Typical time</th>', A.pages.map(p => `<tr><td>${esc(p.page)}</td><td class="n">${int(p.views)}</td><td class="n">${int(p.visits)}</td><td class="n">${p.medianSeconds == null ? '–' : p.medianSeconds < 90 ? `${p.medianSeconds}s` : `${Math.round(p.medianSeconds / 60)} min`}</td></tr>`).join(''), 'No visits yet.', 4)}</section>
        <section class="adm-sec"><h2>Where visits come from</h2>${table('<th>Source</th><th class="n">Visits</th>', A.sources.map(s => `<tr><td>${esc(s.source)}</td><td class="n">${int(s.visits)}</td></tr>`).join(''), 'No visits yet.', 2)}</section>
      </div>
      <section class="adm-sec"><h2>Most clicked</h2>${table('<th>Page</th><th>What they clicked</th><th>Where</th><th class="n">Clicks</th>', A.clicks.map(c => `<tr><td>${esc(c.page)}</td><td>${esc(c.label)}</td><td class="sub">${esc(c.area)}</td><td class="n">${int(c.clicks)}</td></tr>`).join(''), 'No clicks yet.', 4)}</section>
      <div class="adm-grid">
        <section class="adm-sec"><h2>Home page: how far people scroll</h2><p class="sub">Share of home page visits that reached each point.</p><div class="hbars">${A.scroll.map(s => hbar(`Reached ${s.depth}%`, s.visits, 100, '%')).join('')}</div></section>
        <section class="adm-sec"><h2>Home page: sections seen</h2><p class="sub">Share of home page visits that saw each section.</p>${A.homeSections.length ? `<div class="hbars">${A.homeSections.map(s => hbar(s.section, s.visits, 100, '%')).join('')}</div>` : '<p class="sub">No data yet.</p>'}</section>
      </div>
      <section class="adm-sec"><h2>Errors seen by visitors</h2>${A.errors.length ? table('<th>Where</th><th class="n">Times</th>', A.errors.map(e => `<tr><td>${esc(e.what)}</td><td class="n">${int(e.count)}</td></tr>`).join(''), '', 2) : '<p class="sub">None in this period.</p>'}</section>`;
  },
};

async function loadActivity() {
  try { A = await api(`/api/admin/activity?days=${activityDays}`); if (tab() === 'activity') render(); }
  catch (e) { const n = $('act-loading'); if (n) n.textContent = `Could not load activity: ${e.message}`; }
}


/* ---------- Page text ----------
   The list of texts is read from the live pages and their scripts each time, so it always matches
   what visitors see. Only changed text is stored, as { original: new }; public/shared/text.js applies it. */
const TEXT_KEEP = 4;
const TEXT_SOURCES = [
  ['/', 'Home'], ['/start', 'Invite and request page'], ['/sample', 'Sample plan'], ['/story', 'Story'], ['/privacy', 'Privacy notice'], ['/terms', 'Early-access terms'], ['/onboard', 'Onboarding and interview'],
  ['/assets/consent.js', 'Cookie banner'], ['/assets/site.js', 'Website'], ['/assets/story.js', 'Story'], ['/assets/calc.js', 'Home'],
  ['/app/assets/onboard.js', 'Onboarding and interview'], ['/app/assets/voice.js', 'Voice conversation'],
];
const TEXT_PREVIEW = [['/', 'Home'], ['/start?invite=1', 'Invite page'], ['/start', 'Request page'], ['/sample', 'Sample plan'], ['/story', 'Story'], ['/privacy', 'Privacy'], ['/onboard', 'Onboarding']];
let TXT = null, INV = null, UPLOAD = null;
// The editor (CMS): which page, a search, and the edits typed but not saved yet ({ original: new }).
let TXT_MODE = 'edit', TXT_PAGE = 'Home', TXT_Q = '', EDITS = {};
const TEXT_PAGE_URL = { Home: '/', 'Invite and request page': '/start', 'Sample plan': '/sample', Story: '/story', 'Privacy notice': '/privacy', 'Early-access terms': '/terms', 'Onboarding and interview': '/onboard' };
const tnorm = v => String(v ?? '').replace(/\s+/g, ' ').trim();
const SKIP_EL = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE', 'svg', 'SVG']);
const TEXT_ATTRS = ['placeholder', 'aria-label', 'title', 'alt'];

function textInventory() {
  const found = new Map();
  const add = (raw, where) => {
    const t = tnorm(raw);
    if (!t || !/\p{L}/u.test(t) || t.includes('\u0001')) return;
    if (!found.has(t)) found.set(t, new Set());
    found.get(t).add(where);
  };
  const fromDoc = (root, where) => {
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT, { acceptNode: n => n.nodeType === 1 && SKIP_EL.has(n.nodeName) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT });
    for (let n = w.nextNode(); n; n = w.nextNode()) {
      if (n.nodeType === 3) add(n.nodeValue, where);
      else TEXT_ATTRS.forEach(a => n.hasAttribute(a) && add(n.getAttribute(a), where));
    }
  };
  const fromHtml = (html, where) => fromDoc(new DOMParser().parseFromString(html, 'text/html').documentElement, where);
  // Script strings people read: sentences and labels, not class names, selectors, URLs or code.
  const looksHuman = t => /\p{L}/u.test(t) && !/[{}<>;=\\|`]|=>|https?:|\.(js|css|png|webp|svg|html)\b|^[#.[]|^[a-z]+[A-Z]\w*$/.test(t) && !/^[a-z0-9 _:-]+$/.test(t) && (t.includes(' ') || /^\p{Lu}/u.test(t) || /[.!?…:]$/.test(t)) && t.length > 1;
  const fromString = (str, where) => {
    if (/<[a-z][^>]*>/i.test(str)) return fromHtml(`<body>${str}</body>`, where);
    if (!str.includes('\u0001') && looksHuman(tnorm(str))) add(str, where);
  };
  // A small reader for JavaScript: skips comments, finds '…', "…" and `…` (with ${…} marked as \u0001).
  const fromJs = (code, where) => {
    const unesc = v => v.replace(/\\u\{?([0-9a-f]{4,6})\}?/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/\\([\s\S])/g, (_, c) => ({ n: '\n', t: '\t' }[c] || c));
    let i = 0;
    const tpl = () => {
      let out = ''; i++;
      while (i < code.length && code[i] !== '`') {
        if (code[i] === '\\') { out += code.slice(i, i + 2); i += 2; continue; }
        if (code[i] === '$' && code[i + 1] === '{') { i += 2; let depth = 1; while (i < code.length && depth) { const c = code[i]; if (c === '`') { const inner = tpl(); fromString(unesc(inner), where); continue; } if (c === '\'' || c === '"') { str(c); continue; } if (c === '{') depth++; else if (c === '}') depth--; i++; } out += '\u0001'; continue; }
        out += code[i++];
      }
      i++; return out;
    };
    const str = q => { let out = ''; i++; while (i < code.length && code[i] !== q && code[i] !== '\n') { if (code[i] === '\\') { out += code.slice(i, i + 2); i += 2; } else out += code[i++]; } i++; fromString(unesc(out), where); };
    while (i < code.length) {
      const c = code[i], d = code[i + 1];
      if (c === '/' && d === '/') { while (i < code.length && code[i] !== '\n') i++; }
      else if (c === '/' && d === '*') { const e = code.indexOf('*/', i + 2); i = e < 0 ? code.length : e + 2; }
      else if (c === '\'' || c === '"') str(c);
      else if (c === '`') fromString(unesc(tpl()), where);
      else i++;
    }
  };
  return Promise.all(TEXT_SOURCES.map(async ([url, where]) => {
    const r = await fetch(url, { cache: 'no-store', credentials: 'omit' }).catch(() => null);
    if (!r?.ok) return;
    const body = await r.text();
    if (url.endsWith('.js')) return fromJs(body, where);
    fromHtml(body, where);
    const doc = new DOMParser().parseFromString(body, 'text/html');
    doc.querySelectorAll('script:not([src])').forEach(sc => { if (!/json/i.test(sc.type)) fromJs(sc.textContent, where); });
  })).then(() => [...found].map(([text, where]) => ({ text, where: [...where].join(' | ') })));
}

const csvCell = v => /[",\r\n]/.test(v) ? `"${String(v).replace(/"/g, '""')}"` : String(v);
function textCsv(map) {
  const rows = [['id', 'page', 'original', 'new_text']];
  INV.forEach((x, i) => rows.push([i + 1, x.where, x.text, map[x.text] || '']));
  return '\ufeff' + rows.map(r => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}
function parseCsv(src) {
  const rows = []; let row = [], cell = '', q = false;
  src = src.replace(/^\ufeff/, '');
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (q) { if (c === '"') { if (src[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true;
    else if (c === ',' || c === ';' && !src.slice(0, 200).includes(',')) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') { if (c === '\r' && src[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(c => c.trim()));
}
function download(name, content) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' }));
  a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
const changesCount = map => Object.keys(map || {}).length;

async function textTab() {
  try {
    [TXT, INV] = await Promise.all([api('/api/admin/text'), INV ? INV : textInventory()]);
    paintText();
  } catch (e) { const n = $('text-app'); if (n) n.innerHTML = `<p class="msg err">Could not load the page text: ${esc(e.message)}</p>`; }
}
/* The editor: one page at a time (or a search across all), each text in its own box. */
function cmsHtml(pages, base, live, draft) {
  const q = TXT_Q.toLowerCase();
  const list = INV.filter(x => q ? (x.text.toLowerCase().includes(q) || String(base[x.text] || '').toLowerCase().includes(q)) : x.where.split(' | ').includes(TXT_PAGE));
  const shown = list.slice(0, 250);
  const pending = Object.keys(EDITS).length;
  const url = TEXT_PAGE_URL[TXT_PAGE];
  return `<section class="adm-sec cms">
    <div class="cms-pages" role="tablist" aria-label="Pages">${pages.map(p => `<button type="button" role="tab" data-txt-page="${esc(p)}" aria-selected="${!q && p === TXT_PAGE}" class="${!q && p === TXT_PAGE ? 'on' : ''}">${esc(p)}</button>`).join('')}</div>
    <div class="cms-tools"><input type="search" id="cms-q" placeholder="Search every page" value="${esc(TXT_Q)}" aria-label="Search the text">
      ${!q && url ? `<a class="btn sm ghost" href="${url}${draft ? `?text-preview=${encodeURIComponent(draft.token)}` : ''}" target="_blank" rel="noopener">${draft ? 'Preview this page' : 'Open this page'}</a>` : ''}</div>
    <p class="sub">${q ? `${int(list.length)} ${list.length === 1 ? 'text matches' : 'texts match'} “${esc(TXT_Q)}”` : `${int(list.length)} texts on ${esc(TXT_PAGE)}`}${list.length > shown.length ? `, showing the first ${shown.length}. Search to narrow it down.` : '.'} Changed ones are marked.</p>
    <ol class="cms-list">${shown.map(x => {
      const now = EDITS[x.text] ?? base[x.text] ?? x.text, changed = (base[x.text] && base[x.text] !== x.text) || (x.text in EDITS);
      const rows = Math.min(8, Math.max(1, Math.ceil(now.length / 70)));
      return `<li class="cms-item${changed ? ' changed' : ''}"><textarea rows="${rows}" data-cms="${esc(x.text)}" aria-label="Text: ${esc(x.text.slice(0, 60))}">${esc(now)}</textarea>
        <p class="cms-meta">${changed ? `<span class="tag">changed</span> Original: ${esc(x.text.length > 140 ? `${x.text.slice(0, 139)}…` : x.text)}` : ''}${q ? ` <span class="sub">· ${esc(x.where)}</span>` : ''}${changed && base[x.text] ? ` <button class="linkbtn" type="button" data-cms-reset="${esc(x.text)}">Back to original</button>` : ''}</p></li>`;
    }).join('') || '<li class="sub">No text found.</li>'}</ol>
    <div class="cms-bar" id="cms-bar"${pending ? '' : ' hidden'}><span id="cms-count">${pending} unsaved ${pending === 1 ? 'change' : 'changes'}</span><button class="btn ghost sm" type="button" id="cms-undo">Undo</button><button class="btn sm" type="button" id="cms-save">Save for preview</button></div>
  </section>`;
}
function bindCms(base, draft) {
  const bar = () => { const k = Object.keys(EDITS).length; $('cms-bar').hidden = !k; $('cms-count').textContent = `${k} unsaved ${k === 1 ? 'change' : 'changes'}`; };
  document.querySelectorAll('[data-txt-page]').forEach(b => b.addEventListener('click', () => { TXT_PAGE = b.dataset.txtPage; TXT_Q = ''; paintText(); scrollTo(0, 0); }));
  let timer;
  $('cms-q').addEventListener('input', e => { clearTimeout(timer); timer = setTimeout(() => { TXT_Q = e.target.value.trim(); paintText(); const q = $('cms-q'); q.focus(); q.setSelectionRange(q.value.length, q.value.length); }, 250); });
  document.querySelectorAll('[data-cms]').forEach(box => box.addEventListener('input', () => {
    const k = box.dataset.cms, v = tnorm(box.value), was = base[k] || k;
    if (v && v !== was) EDITS[k] = v; else delete EDITS[k];
    box.closest('li').classList.toggle('changed', !!EDITS[k] || (base[k] && base[k] !== k));
    bar();
  }));
  document.querySelectorAll('[data-cms-reset]').forEach(b => b.addEventListener('click', () => {
    const k = b.dataset.cmsReset; EDITS[k] = k; const box = [...document.querySelectorAll('[data-cms]')].find(x => x.dataset.cms === k); if (box) box.value = k; bar();
  }));
  $('cms-undo').addEventListener('click', () => { EDITS = {}; paintText(); });
  $('cms-save').addEventListener('click', () => action('cms-save', () => $('cms-save'), async () => {
    const map = { ...base };
    for (const [k, v] of Object.entries(EDITS)) { if (v === k) delete map[k]; else map[k] = v; }
    TXT = await api('/api/admin/text/draft', { map, note: `Edited in admin: ${Object.keys(EDITS).length} ${Object.keys(EDITS).length === 1 ? 'text' : 'texts'}` });
    EDITS = {}; paintText();
    document.querySelector('.cms-draft')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
  }, 'Saved for preview. Check the page, then publish.', 'Saving…'));
}
function paintText() {
  const n = $('text-app'); if (!n || !TXT) return;
  const live = TXT.live.map || {}, draft = TXT.draft;
  const diff = draft ? [...new Set([...Object.keys(live), ...Object.keys(draft.map)])].filter(k => live[k] !== draft.map[k]).map(k => ({ k, now: live[k] || k, next: draft.map[k] || k, back: !draft.map[k] })) : [];
  const versions = [TXT.live, ...TXT.history].filter(v => v.v > 0);
  const pages = [...new Set(TEXT_SOURCES.map(x => x[1]))];
  if (!pages.includes(TXT_PAGE)) TXT_PAGE = pages[0];
  const base = draft ? draft.map : live;
  const mode = `<div class="adm-seg cms-mode" role="group" aria-label="How to edit"><button type="button" data-txt-mode="edit" class="${TXT_MODE === 'edit' ? 'on' : ''}" aria-pressed="${TXT_MODE === 'edit'}">Edit pages</button><button type="button" data-txt-mode="csv" class="${TXT_MODE === 'csv' ? 'on' : ''}" aria-pressed="${TXT_MODE === 'csv'}">Spreadsheet (CSV)</button></div>`;
  n.innerHTML = mode + (TXT_MODE === 'edit' ? cmsHtml(pages, base, live, draft) : `
    <section class="adm-sec"><h2>Live wording</h2>
      <p class="sub">${TXT.live.v ? `Version ${TXT.live.v}, published ${esc(when(TXT.live.at))} · ${int(changesCount(live))} texts changed from the original` : 'The original wording of the pages. Nothing changed yet.'} · ${int(INV.length)} texts found on the pages.</p>
      <div class="row" style="display:flex;flex-wrap:wrap;gap:10px;margin-top:12px">
        <button class="btn sm" id="text-down" type="button">Download CSV</button>
        <label class="btn sm ghost" for="text-file" style="cursor:pointer">Upload edited CSV</label>
        <input id="text-file" type="file" accept=".csv,text/csv" hidden>
      </div>
      <p class="sub" style="margin-top:10px">Change only the <b>new_text</b> column. Leave it empty to keep the original. Don't change the <b>original</b> column: it is how each text is found on the page.</p>
      <div id="text-msg" class="msg" role="status" hidden></div>
    </section>`) + `
    ${draft ? `<section class="adm-sec card strong cms-draft"><h2>Saved, not published yet</h2>
      <p class="sub">Saved ${esc(when(draft.at))} · ${int(diff.length)} ${diff.length === 1 ? 'change' : 'changes'} from the live wording. Open the pages to check them; a label on the page shows you are in preview.</p>
      <p style="display:flex;flex-wrap:wrap;gap:8px 14px;margin:10px 0">${TEXT_PREVIEW.map(([u, l]) => `<a href="${u}${u.includes('?') ? '&' : '?'}text-preview=${encodeURIComponent(draft.token)}" target="_blank" rel="noopener">${l}</a>`).join('')}</p>
      ${UPLOAD?.unknown?.length ? `<p class="msg err">${int(UPLOAD.unknown.length)} ${UPLOAD.unknown.length === 1 ? 'row was' : 'rows were'} left out because the original text was not found on the pages: ${UPLOAD.unknown.slice(0, 5).map(x => `“${esc(x.slice(0, 60))}”`).join(', ')}${UPLOAD.unknown.length > 5 ? '…' : ''}</p>` : ''}
      <div class="row" style="display:flex;flex-wrap:wrap;gap:10px;margin:12px 0">
        <button class="btn sm" id="text-publish" type="button">Publish ${int(diff.length)} ${diff.length === 1 ? 'change' : 'changes'}</button>
        <button class="btn sm ghost" id="text-discard" type="button">Discard these changes</button>
      </div>
      ${table('<th>Now</th><th>New</th>', diff.slice(0, 300).map(x => `<tr><td class="sub">${esc(x.now)}</td><td>${x.back ? `<i class="sub">back to original:</i> ${esc(x.next)}` : esc(x.next)}</td></tr>`).join(''), 'No changes.', 2)}
      ${diff.length > 300 ? `<p class="sub">Showing the first 300 of ${int(diff.length)}.</p>` : ''}
    </section>` : ''}
    <section class="adm-sec"><h2>Versions</h2>
      ${table('<th>Version</th><th>Published</th><th class="n">Texts changed</th><th>Note</th><th></th>', [
        ...versions.map((v, i) => `<tr><td>${i === 0 ? `<b>${v.v}</b> <span class="tag">Live</span>` : v.v}</td><td class="mono">${esc(when(v.at))}</td><td class="n">${int(changesCount(v.map))}</td><td class="sub">${esc(v.note || '')}</td><td><button class="linkbtn" type="button" data-text-get="${v.v}">Download</button>${i ? ` · <button class="linkbtn" type="button" data-text-restore="${v.v}">Restore</button>` : ''}</td></tr>`),
        `<tr><td>Original</td><td class="sub">The wording in the page files</td><td class="n">0</td><td></td><td><button class="linkbtn" type="button" data-text-get="0">Download</button>${TXT.live.v && changesCount(live) ? ' · <button class="linkbtn" type="button" data-text-restore="0">Restore</button>' : ''}</td></tr>`,
      ].join(''), '', 5)}
    </section>`;
  const say = (text, err) => { const m = $('text-msg'); m.textContent = text; m.className = `msg${err ? ' err' : ''}`; m.hidden = false; };
  n.querySelectorAll('[data-txt-mode]').forEach(b => b.addEventListener('click', () => { TXT_MODE = b.dataset.txtMode; paintText(); }));
  if (TXT_MODE === 'edit') bindCms(base, draft);
  $('text-down')?.addEventListener('click', () => download(`baselattice-page-text-v${TXT.live.v}-${new Date().toISOString().slice(0, 10)}.csv`, textCsv(live)));
  $('text-file')?.addEventListener('change', async e => {
    const file = e.target.files[0]; e.target.value = '';
    if (!file) return;
    try {
      const rows = parseCsv(await file.text());
      const head = rows[0].map(h => h.trim().toLowerCase()), oi = head.indexOf('original'), ni = head.indexOf('new_text');
      if (oi < 0 || ni < 0) throw new Error('This file has no "original" and "new_text" columns. Start from a downloaded CSV.');
      const known = new Set(INV.map(x => x.text)), map = {}, unknown = [];
      for (const r of rows.slice(1)) {
        const o = tnorm(r[oi]), v = tnorm(r[ni]);
        if (!o || !v || o === v) continue;
        if (!known.has(o)) { unknown.push(o); continue; }
        map[o] = v;
      }
      const same = Object.keys(map).length === changesCount(live) && Object.entries(map).every(([k, v]) => live[k] === v);
      if (same) { say(unknown.length ? `No usable changes: ${unknown.length} rows did not match any text on the pages.` : 'No changes found compared with the live wording.', unknown.length > 0); return; }
      UPLOAD = { unknown };
      TXT = await api('/api/admin/text/draft', { map, note: file.name.slice(0, 120) });
      paintText();
    } catch (err) { say(err.message || 'Could not read this file.', true); }
  });
  $('text-publish')?.addEventListener('click', () => action('text-publish', () => $('text-publish'), async () => { TXT = await api('/api/admin/text/publish', {}); UPLOAD = null; paintText(); }, 'Published. Visitors see the new wording on their next page load.', 'Publishing…'));
  $('text-discard')?.addEventListener('click', () => action('text-discard', () => $('text-discard'), async () => { TXT = await api('/api/admin/text/discard', {}); UPLOAD = null; paintText(); }, 'Changes discarded.', 'Discarding…'));
  n.querySelectorAll('[data-text-get]').forEach(b => b.addEventListener('click', () => {
    const v = Number(b.dataset.textGet), ver = v === 0 ? { map: {} } : [TXT.live, ...TXT.history].find(x => x.v === v);
    download(`baselattice-page-text-${v ? `v${v}` : 'original'}.csv`, textCsv(ver?.map || {}));
  }));
  n.querySelectorAll('[data-text-restore]').forEach(b => b.addEventListener('click', () => {
    const v = Number(b.dataset.textRestore);
    if (!confirm(v ? `Make version ${v} the live wording again?` : 'Go back to the original wording of the pages?')) return;
    action(`text-restore-${v}`, () => b, async () => { TXT = await api('/api/admin/text/restore', { v }); paintText(); }, v ? `Version ${v} is live again.` : 'The original wording is live again.', 'Restoring…');
  }));
}
function render() {
  // Old links to the Rodo page open him over Home instead.
  if (tab() === 'chat') history.replaceState(null, '', `#${HOME}`);
  const t = tab();
  // Home is Rodo's chat, always underneath. It is drawn once; later only the badges and What's new change.
  if (!homeOn) {
    $('home-layer').innerHTML = chatSpace().render(homeCtx());
    $('home-layer').hidden = false; chatSpace().mount(homeCtx()); homeOn = true;
  }
  else chatSpace()?.repaintHome?.(homeCtx());
  if (!FEED) loadFeed();
  document.body.classList.toggle('on-home', t === 'home');
  if (t === 'home') {
    paintRail(t, badgesNow());
    if (leaving) { leaving.leave?.(ctx); leaving = null; }
    $('win').hidden = true; $('dash').innerHTML = '';
    return;
  }
  const drafts = Object.fromEntries([...document.querySelectorAll('#limits input')].map(n => [n.id, n.value]));
  const lists = {
    requests: [D.requests, [['new', 'Waiting for review'], ['invited', 'Invited'], ['declined', 'Declined']]],
    onboardings: [D.sessions, [['consent', 'Privacy pending'], ['interview', 'Conversation'], ['generating', 'Creating plan'], ['framework', 'Plan ready'], ['confirmed', 'Confirmed']]],
    invites: [D.invites, [['ready', 'Ready'], ['used', 'Used'], ['expired', 'Expired'], ['revoked', 'Revoked']]],
    imports: [D.imports || [], [['new', 'Waiting for review'], ['in_progress', 'In progress'], ['done', 'Done'], ['declined', 'Declined']]],
    pilots: [P || [], []],
  };
  const tools = lists[t] ? queueTools(t, ...lists[t]) : '';
  const space = spaceOf(t);
  if (leaving && leaving !== space) { leaving.leave?.(ctx); }
  leaving = space;
  const content = space ? space.render(ctx) : PAGES[t]();
  const pageContent = tools ? content.replace('</p>', `</p>${tools}`) : content;
  $('dash').hidden = false;
  paintRail(t, badgesNow());
  document.body.classList.toggle('on-chat', t === 'chat');
  document.body.classList.toggle('on-home', t === 'home');
  const opening = $('win').hidden;
  $('win').hidden = false; $('win-title').textContent = labelOf(t);
  if (opening) { $('win').classList.remove('win-in'); void $('win').offsetWidth; $('win').classList.add('win-in'); }
  $('dash').innerHTML = `<div class="adm-page">${pageContent}${lists[t] ? queuePagination(t) : ''}</div>`;
  shortLede();
  Object.entries(drafts).forEach(([id, value]) => { if ($(id)) $(id).value = value; });
  $('dash').querySelectorAll('table').forEach(table => {
    const labels = [...table.querySelectorAll('thead th')].map(th => th.textContent.trim() || 'Actions');
    table.querySelectorAll('tbody tr').forEach(row => [...row.cells].forEach((cell, i) => {
      if (cell.colSpan === 1) cell.dataset.label = labels[i] || 'Details';
      const content = document.createElement('div');
      content.className = 'adm-cell';
      content.append(...cell.childNodes);
      cell.append(content);
    }));
  });
  bind();
  space?.mount?.(ctx);
  if (t === 'activity' && (!A || A.days !== activityDays)) loadActivity();
  if (t === 'pilots' && !P) loadPilots();
  if (t === 'incidents' && !INC) loadIncidents();
  if (t === 'qa') { if (!P) loadPilots(); const pid = qaPilot(); if (pid && (!QA || QA.id !== pid)) loadQa(pid); }
  if (t === 'text') textTab();
}
function badgesNow() {
  const badge = { incidents: (INC || []).filter(i => i.status === 'open').length, requests: D.requests.filter(r => r.status === 'new').length, imports: (D.imports || []).filter(r => r.status === 'new').length, pilots: (D.creditRequests || []).length };
  for (const x of SPACES) { const n = x.badge?.(ctx); if (n) badge[x.key] = n; }
  return badge;
}
function paintRail(t, badge) {
  const label = k => TABS.find(x => x[0] === k)?.[1] || k;
  const item = (k, l, ic, cls = '') => `<a href="#${k}" class="rail-i${k === t ? ' on' : ''}${cls}"${k === t ? ' aria-current="page"' : ''} title="${esc(l)}">${icon(ic)}<span>${esc(l)}</span>${badge[k] ? `<i class="rail-b">${badge[k]}</i>` : ''}</a>`;
  const mods = SPACES.filter(x => x.module);
  const phoneMore = !RAIL.slice(0, 4).includes(t), more = !RAIL.includes(t) && !mods.some(m => m.key === t);
  $('rail-links').innerHTML = RAIL.map((k, i) => item(k, k === 'chat' ? 'Rodo' : k === 'requests' ? 'Leads' : label(k), k, i >= 4 ? ' rail-x' : '')).join('')
    + mods.map(m => item(m.key, m.label, m.icon, ' rail-x')).join('')
    + `<button type="button" class="rail-i${more ? ' on' : ''}${phoneMore ? ' on-sm' : ''}" id="rail-more" title="More">${icon('more')}<span>More</span></button>`;
  $('rail-more').onclick = e => openMore(e.currentTarget, badge);
  // Phones: a slim top bar with the menu (☰) and the page name; the chat page shows ☰ in Rodo's own header.
  lastBadge = badge;
  paintDock(t);
  $('page-title').textContent = t === 'chat' ? 'Rodo' : label(t);
  $('menu-dot').hidden = !Object.values(badge).some(Boolean);
}
/* More: every page, the admin's own modules (hidden ones can come back), and signing out. */
let lastBadge = {};
const openMenu = trigger => openMore(trigger, lastBadge);
$('menu-btn').addEventListener('click', e => openMenu(e.currentTarget));
// Each tile in the menu has its own icon colour, in turn, so neighbours never match.
const TILE_COLORS = ['#2563eb', '#16a34a', '#d97706', '#7c3aed', '#0891b2', '#db2777', '#dc2626', '#4f46e5', '#0d9488', '#ea580c', '#9333ea', '#65a30d'];
function openMore(trigger, badge = {}) {
  const mods = MODS;
  const row = (k, l, ic) => `<a class="more-i" href="#${k}" data-more${k === tab() ? ' aria-current="page"' : ''}>${icon(ic)}<span>${esc(l)}</span>${badge[k] ? `<i class="rail-b">${badge[k]}</i>` : ''}</a>`;
  const until = $('admin-who').textContent.replace(/^Admin · s/, 'S');
  openDialog(`<div class="menu-head"><h2 id="dialog-title" class="menu-logo"><span class="menu-t">Modules</span><img class="logo-dark" src="/admin/assets/bl-wordmark-white.webp" width="1400" height="270" alt=""><img class="logo-light" src="/admin/assets/bl-wordmark.webp" width="1400" height="270" alt=""></h2><button class="menu-x" id="close" type="button" aria-label="Close menu"><svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg></button></div>
    <div class="menu-body menu-tiles"><div class="more-list more-main">${RAIL.filter(k => k !== 'home').map(k => row(k, TABS.find(x => x[0] === k)?.[1] || k, k)).join('')}</div>
    ${(() => {
      const listed = new Set([...RAIL, 'chat', ...MENU_GROUPS.flatMap(g => g[1])]);
      const other = TABS.map(x => x[0]).filter(k => !listed.has(k) && !k.startsWith('m-'));
      return [...MENU_GROUPS, ['Other', other]].filter(g => g[1].some(k => TABS.some(x => x[0] === k)))
        .map(([h, keys]) => `<h3 class="more-h">${esc(h)}</h3><div class="more-list">${keys.filter(k => TABS.some(x => x[0] === k)).map(k => row(k, TABS.find(x => x[0] === k)[1], MENU_ICON[k] || k)).join('')}</div>`).join('');
    })()}
    <h3 class="more-h">Your modules</h3>
    <div class="more-list">${mods.filter(m => !m.hidden).map(m => row(`m-${m.key}`, m.name, m.icon)).join('') || '<p class="sub">None yet. Ask Rodo, for example “add a module for suppliers”.</p>'}
      ${mods.filter(m => m.hidden).map(m => `<div class="more-i off">${icon(m.icon)}<span>${esc(m.name)} <small class="sub">hidden</small></span><button class="linkbtn" type="button" data-unhide="${esc(m.key)}">Show</button></div>`).join('')}</div>
    </div>
    <div class="more-foot"><button class="more-i" type="button" id="more-out">${icon('signout')}<span>Sign out</span></button>${until && until !== 'Admin' ? `<p class="sub">${esc(until)}</p>` : ''}</div>`, trigger);
  $('dialog').querySelectorAll('[data-more]').forEach(a => a.addEventListener('click', () => closeDialog()));
  $('dialog').querySelectorAll('.menu-tiles .more-i').forEach((a, i) => { a.style.setProperty('--tc', tileColor(a.getAttribute('href').slice(1))); a.style.setProperty('--i', Math.min(i, 14)); });
  $('dialog').querySelectorAll('[data-unhide]').forEach(b => b.addEventListener('click', () => action(`unhide-${b.dataset.unhide}`, b, async () => {
    await api(`/api/admin/modules/${encodeURIComponent(b.dataset.unhide)}/hide`, { hidden: false });
    await refreshModules(); closeDialog(); location.hash = `#m-${b.dataset.unhide}`;
  }, 'The module is back in your menu.')));
  $('more-out').onclick = () => { closeDialog(); $('logout').click(); };
}
/* Dark or light, chosen with Rodo (an Allow card). Sign-in always stays black. */
function setTheme() { document.documentElement.dataset.theme = 'light'; } // admin is white and burgundy now
async function refreshModules() { setSpaces((await api('/api/admin/modules')).modules); if (D) render(); }
// A new page closes any open sheet or the menu (Back and Forward too), so nothing is left over it.
addEventListener('hashchange', () => { if (D) { closeDialog(); INC = null; if (tab() === 'home') FEED = null; applyRecordLink(); $('admin-status').hidden = true; retryAction = null; P = null; render(); $('dash').scrollTop = 0; load(); } });
async function loadPilots({ throwOnFailure = false } = {}) {
  try { P = (await api('/api/admin/pilots')).pilots; if (['pilots', 'qa'].includes(tab())) render(); }
  catch (e) {
    if (throwOnFailure) { e.refreshOnly = () => loadPilots({ throwOnFailure: true }); throw e; }
    const n = $('pil-loading'); if (n) n.textContent = `Could not load pilots: ${e.message}`;
  }
}

let dashBound = false;
function bind() {
  $('hm-new')?.addEventListener('click', e => newClientSheet(e.currentTarget));
  $('fd-closed')?.addEventListener('click', e => feedClosedSheet(e.currentTarget));
  $('fd-more')?.addEventListener('click', () => { FEED_ALL = true; render(); });
  $('dash').querySelectorAll('[data-home-new]').forEach(b => b.addEventListener('click', e => (b.dataset.homeNew === 'student' ? spaceOf('students')?.newStudent?.(ctx, e.currentTarget) : newClientSheet(e.currentTarget))));
  $('fd-all')?.addEventListener('click', () => feedSet(FEED.cards.filter(c => !c.closed_at).map(c => c.id), false));
  $('dash').querySelectorAll('[data-feed-close]').forEach(b => b.addEventListener('click', () => feedSet([b.dataset.feedClose], false)));
  if ($('bill')) { bindBill(); if (!BILL) loadBill(); }
  $('dash').querySelectorAll('[data-queue]').forEach(form => {
    form.addEventListener('submit', event => {
      event.preventDefault(); const state = queueState(form.dataset.queue), values = new FormData(form);
      state.q = String(values.get('q') || '').trim(); state.status = String(values.get('status') || 'all'); state.record = ''; state.page = 1;
      history.replaceState(null, '', `#${tab()}`); render(); $(`queue-${form.dataset.queue}`)?.focus();
    });
    form.querySelector('select')?.addEventListener('change', () => form.requestSubmit());
  });
  $('toggle-ai')?.addEventListener('click', () => {
    const enabled = !D.aiEnabled;
    action('ai-toggle', () => $('toggle-ai'), async () => { await api('/api/admin/settings', { ai_enabled: enabled }); await load({ throwOnFailure: true }); }, enabled ? 'AI requests are enabled.' : 'New AI requests are paused.');
  });
  $('limits')?.addEventListener('submit', e => {
    e.preventDefault();
    const limits = { monthlyUsd: $('l-m').value, dailyUsd: $('l-d').value, perOnboardingUsd: $('l-o').value, maxInterviewTurns: $('l-t').value, maxFrameworkVersions: $('l-v').value };
    action('limits', () => $('limits'), async () => { await api('/api/admin/settings', { limits }); await load({ throwOnFailure: true }); }, 'Spending limits saved.');
  });
  $('req-new')?.addEventListener('click', e => newClientSheet(e.currentTarget));
  // #dash stays in the page between renders, so its listeners are attached once only.
  if (dashBound) return;
  dashBound = true;
  $('dash').addEventListener('change', async e => {
    const s = e.target.closest('select[data-import]');
    if (!s) return;
    const status = s.value, previous = s.dataset.previous;
    const note = status === 'declined' || status === 'done' ? prompt('Optional note for this request', s.dataset.note || '') : s.dataset.note || '';
    if (note === null) { s.value = previous; return; }
    action(`import-${s.dataset.import}`, s, async () => {
      try {
        await api(`/api/admin/imports/${encodeURIComponent(s.dataset.import)}`, { status, note });
        s.dataset.previous = status; s.dataset.note = note;
        await load({ throwOnFailure: true });
      }
      catch (err) { if (!err.refreshOnly) s.value = previous; throw err; }
    }, 'Import request updated.');
  });
  $('dash').addEventListener('click', async e => {
    const t = e.target.closest('button');
    // A whole onboarding row opens it, not only its name.
    const row = !t && !e.target.closest('a, input, select, textarea, summary') && e.target.closest('tr[data-open]');
    if (row && !getSelection().toString()) { action(`view-${row.dataset.open}`, row, () => viewSession(row.dataset.open, row.querySelector('[data-view]')), '', 'Loading business details…'); return; }
    if (!t) return;
    if (t.dataset.queuePage) { queueState(t.dataset.queuePage).page += Number(t.dataset.offset); render(); $('dash').querySelector('.adm-queue input')?.focus(); return; }
    if (t.dataset.queueClear) { const state = queueState(t.dataset.queueClear); Object.assign(state, { q: '', status: 'all', page: 1, record: '' }); history.replaceState(null, '', `#${tab()}`); render(); return; }
    if (t.dataset.days) { activityDays = Number(t.dataset.days); render(); return; }
    if (t.dataset.approve) action(`invite-${t.dataset.approve}`, t.closest('tr, li'), () => createInvite({ label: t.dataset.label, request_id: t.dataset.approve, expires_days: 30 }), inviteResult, 'Creating invite…');
    if (t.dataset.decline) action(`invite-${t.dataset.decline}`, t.closest('tr, li'), async () => { await api(`/api/admin/requests/${t.dataset.decline}/decline`, {}); await load({ throwOnFailure: true }); }, 'Request declined.');
    if (t.dataset.revoke && confirm('Revoke this invite? Unused codes stop working.')) action(`revoke-${t.dataset.revoke}`, t, async () => { await api(`/api/admin/invites/${encodeURIComponent(t.dataset.revoke)}/revoke`, {}); await load({ throwOnFailure: true }); }, 'Invite revoked.');
    if (t.dataset.resend && confirm('Resend this existing invitation to its registered recipient? The code and expiry stay the same.')) action(`resend-${t.dataset.resend}`, t.closest('tr'), async () => {
      const result = await api(`/api/admin/invites/${encodeURIComponent(t.dataset.resend)}/resend`, {});
      await load({ throwOnFailure: true }); return result;
    }, result => result.email.sent ? `Invitation accepted for sending to ${result.email.to}. Inbox delivery is not confirmed.` : `Email was not sent: ${result.email.reason || 'unavailable'}. Copy the existing link to send it yourself.`, 'Resending invitation…');
    if (t.dataset.view) action(`view-${t.dataset.view}`, t, () => viewSession(t.dataset.view, t), '', 'Loading business details…');
    if (t.dataset.sdel) deleteOnboarding(t.dataset.sdel, t.dataset.code, t.dataset.name, t);
    if (t.dataset.copy) { try { await navigator.clipboard.writeText(t.dataset.copy); notice('Link copied.'); } catch { prompt('Copy this address', t.dataset.copy); } }
    if (t.dataset.plink) {
      action(`pilot-link-${t.dataset.plink}`, t, async () => {
        const out = $(`pl-${t.dataset.plink}`);
        const { access } = await api(`/api/admin/pilots/${encodeURIComponent(t.dataset.plink)}/link`, {});
        out.hidden = false;
        out.innerHTML = `<p class="sub">${access.email?.sent ? `Emailed to ${esc(access.email.to)}.` : `Not emailed: ${esc(String(access.email?.reason || 'email is off').replace(/\.$/, ''))}.`} Works once, until ${esc(when(access.expiresAt))} UTC.</p><div class="pil-url"><input class="mono" readonly value="${esc(access.url)}" aria-label="Sign-in link"><button class="linkbtn" type="button" data-copy="${esc(access.url)}">Copy link</button></div>`;
      }, 'Sign-in link ready. Check delivery status on the pilot card.', 'Preparing sign-in link…');
    }
    if (t.dataset.credits && confirm(`Add 100 assistant messages for ${t.dataset.label}? That is about ${usd(D.assistantUsd100?.typical)} of AI use (at most ${usd(D.assistantUsd100?.worst)}).`)) {
      action(`credits-${t.dataset.credits}`, t, async () => { await api(`/api/admin/pilots/${encodeURIComponent(t.dataset.credits)}/credits`, { add: 100 }); P = null; await load({ throwOnFailure: true }); }, 'Added 100 assistant messages.');
    }
    if (t.dataset.jstage) {
      const pid = t.dataset.jid, est = document.querySelector(`[data-est-for="${pid}"]`)?.value || '', note = document.querySelector(`[data-note-for="${pid}"]`)?.value || '';
      const ask = t.dataset.jstage === 'preparing' ? `Send ${t.dataset.label} an estimated ready date of ${est || '(no date)'}? Rodo tells them in their chat.` : `Mark the modules ready for ${t.dataset.label}? Rodo tells them, and their three free months start when they tap Start.`;
      if (confirm(ask)) action(`journey-${pid}`, t.closest('.pil-setup'), async () => { await api(`/api/admin/pilots/${encodeURIComponent(pid)}/journey`, { stage: t.dataset.jstage, ...(est && { estimateReadyBy: est }), ...(note.trim() && { note: note.trim() }) }); await loadPilots({ throwOnFailure: true }); }, t.dataset.jstage === 'preparing' ? 'Estimate sent.' : 'Marked ready. The owner has been told.');
    }
    if (t.dataset.jmove) {
      const pid = t.dataset.jmove, est = document.querySelector(`[data-est-for="${pid}"]`)?.value || '';
      if (confirm(`Move the estimate to ${est}? Rodo tells the owner the new date.`)) action(`estimate-${pid}`, t.closest('.pil-setup'), async () => { await api(`/api/admin/pilots/${encodeURIComponent(pid)}/estimate`, { estimateReadyBy: est }); await loadPilots({ throwOnFailure: true }); }, 'Estimate updated. The owner has been told.');
    }
    if ('crSave' in t.dataset) {
      const li = t.closest('[data-cr]');
      action(`cr-${li.dataset.cr}`, li, async () => { await api(`/api/admin/pilots/${encodeURIComponent(li.dataset.crPilot)}/change-requests/${encodeURIComponent(li.dataset.cr)}`, { status: li.querySelector('[data-cr-status]').value, estimate: li.querySelector('[data-cr-estimate]').value.trim(), credit_impact: li.querySelector('[data-cr-credits]').value.trim() }); await loadPilots({ throwOnFailure: true }); }, 'Saved. If the status changed, Rodo told the owner.');
    }
    if (t.dataset.preset && confirm(`Reset the password for ${t.dataset.label}? They will need a sign-in link to choose a new one.`)) {
      action(`password-${t.dataset.preset}`, t, async () => { await api(`/api/admin/pilots/${encodeURIComponent(t.dataset.preset)}/reset-password`, {}); P = null; await loadPilots({ throwOnFailure: true }); }, 'Password reset. Get a sign-in link so the owner can choose a new password.');
    }
  });
}

/* Module journey on each workspace card: what the owner agreed, the estimate, ready, change requests. */
const STAGE_NAMES = { pilot: 'Pilot', submitted: 'Requirements sent', preparing: 'Preparing', ready: 'Modules ready', live: 'Live' };
const CR_NAMES = { recorded: 'Recorded', reviewing: 'Reviewing', accepted: 'Accepted', declined: 'Not planned', live: 'Live' };
function setupBlock(x) {
  const j = x.journey; if (!j) return '';
  const id = esc(x.id), req = x.requirements, crs = x.changeRequests || [];
  const scope = req?.total ? `<details class="pil-scope"><summary>${int(req.total)} agreed item${req.total === 1 ? '' : 's'}</summary>${req.groups.filter(g => g.items.length).map(g => `<p class="pil-sh">${esc(g.label)}</p><ul>${g.items.map(i => `<li>${esc(i.title)}${i.details ? ` <span class="sub">· ${esc(i.details)}</span>` : ''}</li>`).join('')}</ul>`).join('')}</details>` : `<p class="sub">${j.stage === 'pilot' ? 'Nothing agreed yet. The owner is still talking it through with Rodo.' : 'No agreed items.'}</p>`;
  const dates = [j.submittedAt && `sent ${esc(j.submittedAt)}`, j.estimateReadyBy && `estimate ${esc(j.estimateReadyBy)}${j.estimateChangedAt ? ' (moved)' : ''}`, j.activatedAt && `live ${esc(j.activatedAt)}`, j.freeUntil && `free until ${esc(j.freeUntil)}`].filter(Boolean).join(' · ');
  const controls = j.stage === 'submitted' ? `<div class="pil-row"><label>Ready by <input type="date" data-est-for="${id}"></label><input type="text" maxlength="600" placeholder="Note to the owner (optional)" data-note-for="${id}"><button class="btn sm" type="button" data-jstage="preparing" data-jid="${id}" data-label="${esc(x.businessName)}">Send estimate</button></div>`
    : j.stage === 'preparing' ? `<div class="pil-row"><label>New date <input type="date" data-est-for="${id}" value="${esc(j.estimateReadyBy || '')}"></label><button class="linkbtn" type="button" data-jmove="${id}">Change estimate</button><input type="text" maxlength="600" placeholder="Note to the owner (optional)" data-note-for="${id}"><button class="btn sm" type="button" data-jstage="ready" data-jid="${id}" data-label="${esc(x.businessName)}">Mark modules ready</button></div>` : '';
  const crList = crs.length ? `<p class="pil-sh">Change requests</p><ul class="pil-crs">${crs.map(c => `<li data-cr="${esc(c.id)}" data-cr-pilot="${id}"><div><b>${esc(c.title)}</b> <span class="tag">${esc(c.kind === 'limit' ? 'Usage limit' : 'Feature')}</span>${c.details ? `<p class="sub">${esc(c.details)}</p>` : ''}<p class="sub">${esc(when(c.created_at).slice(0, 10))}</p></div>
      <div class="pil-row"><select data-cr-status aria-label="Status">${Object.entries(CR_NAMES).map(([k, l]) => `<option value="${k}" ${c.status === k ? 'selected' : ''}>${l}</option>`).join('')}</select><input type="text" maxlength="200" placeholder="Estimate, e.g. 2 weeks" value="${esc(c.estimate)}" data-cr-estimate><input type="text" maxlength="200" placeholder="Credit impact" value="${esc(c.credit_impact)}" data-cr-credits><button class="linkbtn" type="button" data-cr-save>Save and tell owner</button></div></li>`).join('')}</ul>` : '';
  return `<section class="pil-setup"><div class="pil-top"><p class="pil-sh">Module setup</p><span class="tag stage-${esc(j.stage)}">${esc(j.legacy ? 'Live (set up before the journey)' : STAGE_NAMES[j.stage] || j.stage)}</span></div>${dates ? `<p class="sub">${dates}</p>` : ''}${j.legacy ? '' : scope}${controls}${crList}</section>`;
}

const inviteResult = result => result?.existing ? 'Existing invite recovered. No additional email was sent. Copy the link below.' : 'Invite created. Check delivery status and copy the link below.';
async function createInvite(body) {
  const r = await api('/api/admin/invites', body);
  // Show the code straight away; the dashboard refresh behind it can take several seconds on live data.
  inviteSheet(r, body.label, body.name);
  let refreshError = null;
  try { await load({ throwOnFailure: true }); } catch (err) { refreshError = err; }
  const out = $('invite-out');
  if (!out) { if (refreshError) throw refreshError; return r; }
  out.hidden = false;
  const mailNote = r.existing ? '<br>This request already has an invite. No additional email was sent. You can copy the existing link.' : r.email?.sent ? `<br><b>Emailed to ${esc(r.email.to)}.</b>` : r.email?.to ? `<br>Email was not sent (${esc(r.email.reason)}). Send the link yourself.` : '';
  out.innerHTML = `${r.existing ? 'Existing invite' : 'Invite created'}: <b class="mono">${esc(r.code)}</b><br>Link to send: <span class="mono" style="white-space:normal;overflow-wrap:anywhere">${esc(r.link)}</span>${mailNote}<br><button class="linkbtn" type="button" data-copy="${esc(r.link)}">Copy invite link</button>`;
  if ($('overlay').hidden) out.scrollIntoView({ block: 'center' });
  if (refreshError) throw refreshError;
  return r;
}

/* New client: three plain fields in a sheet. Creating it swaps the sheet for "Invite ready" with ways to send the link. */
function newClientSheet(trigger) {
  openDialog(`<form class="nc" id="nc-form">
      <div class="inv-head"><h2 id="dialog-title">New client</h2><button class="inv-x" id="close" type="button" aria-label="Close">×</button></div>
      <p class="nc-sub">Rodo will interview them and write their plan.</p>
      <label class="nc-f"><span>Business name</span><input id="nc-label" required maxlength="120" placeholder="For example, Sara Bakes" autocomplete="off"></label>
      <label class="nc-f"><span>Their first name</span><input id="nc-name" maxlength="80" placeholder="Optional" autocomplete="off"></label>
      <label class="nc-f"><span>Their email</span><input id="nc-email" type="email" maxlength="200" placeholder="Optional: we email the link for you" autocomplete="off"></label>
      <details class="nc-more"><summary>More options</summary>
        <label class="nc-f"><span>Email message</span><select id="nc-theme"><option value="request">Approved request</option><option value="friends">Friends and family</option><option value="call">After a call</option></select></label>
        <label class="nc-f"><span>AI budget (US$)</span><input id="nc-budget" type="number" min="0" step="0.5" placeholder="Default"></label>
        <label class="nc-f"><span>Link works for (days)</span><input id="nc-days" type="number" min="1" value="30"></label>
      </details>
      <button class="hm-btn nc-go" type="submit">Create invite link</button>
    </form>`, trigger);
  $('nc-label').focus();
  $('nc-form').addEventListener('submit', e => {
    e.preventDefault();
    const body = { label: $('nc-label').value.trim(), name: $('nc-name').value.trim(), email: $('nc-email').value.trim(), theme: $('nc-theme').value, budget_usd: $('nc-budget').value, expires_days: $('nc-days').value };
    const go = e.currentTarget.querySelector('.nc-go');
    go.textContent = 'Creating…';
    action('new-client', () => $('nc-form'), () => createInvite(body), inviteResult, 'Creating invite…')
      .finally(() => { if (go.isConnected) go.textContent = 'Create invite link'; });
  });
}

/* After an invite is made: one sheet with the code, a copy button and ways to send the link. */
const SH = {
  copy: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2.5"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></svg>',
  share: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 15V3M8 7l4-4 4 4"/><path d="M6 11H5a1 1 0 0 0-1 1v8a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-8a1 1 0 0 0-1-1h-1"/></svg>',
  msg: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11.5a8 8 0 0 1-11.8 7L4 20l1.4-4A8 8 0 1 1 20 11.5z"/></svg>',
  wa: '<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.7 11.9 11.9 0 0 0 4.6 4c1.7.7 2.3.8 3.2.7a2.7 2.7 0 0 0 1.8-1.3 2.2 2.2 0 0 0 .2-1.3c-.1-.1-.2-.2-.4-.3z"/></svg>',
  mail: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3.5 6 8.5 7 8.5-7"/></svg>',
};
function inviteSheet(r, label, name) {
  if (!r?.link) return;
  const text = `Hi${name ? ` ${name.trim()}` : ''}, here is your BaseLattice invitation. Open this link to start planning with Rodo: ${r.link}` + (D?.iosAppUrl ? ` Prefer your iPhone? Get the BaseLattice app (${D.iosAppUrl}) and enter code ${r.code}.` : '');
  const enc = encodeURIComponent;
  const status = r.existing ? 'This invite already existed. No new email was sent.'
    : r.email?.sent ? `Emailed to ${r.email.to}. Inbox delivery is not confirmed.`
    : r.email?.to ? 'The email was not sent. Send the link yourself below.' : 'Send the link below.';
  const btn = (cls, href, icon, name) => href ? `<a class="inv-act ${cls}" href="${esc(href)}" target="_blank" rel="noopener"><span>${icon}</span>${name}</a>` : `<button class="inv-act ${cls}" type="button"><span>${icon}</span>${name}</button>`;
  $('dialog').innerHTML = `<div class="inv-sheet">
      <div class="inv-head"><h2 id="dialog-title">Invite ready</h2><button class="inv-x" id="close" type="button" aria-label="Close">×</button></div>
      ${label ? `<p class="inv-for">For ${esc(label)}</p>` : ''}
      <button class="inv-code" type="button" aria-label="Copy invite link"><b class="mono">${esc(r.code)}</b>${SH.copy}</button>
      <p class="inv-note">${esc(status)}</p>
      <div class="inv-acts">
        ${navigator.share ? btn('inv-share', '', SH.share, 'Share') : ''}
        ${btn('inv-wa', `https://wa.me/?text=${enc(text)}`, SH.wa, 'WhatsApp')}
        ${btn('inv-sms', `sms:?&body=${enc(text)}`, SH.msg, 'Messages')}
        ${btn('inv-mail', `mailto:${r.email?.to ? enc(r.email.to) : ''}?subject=${enc('Your BaseLattice invitation')}&body=${enc(text)}`, SH.mail, 'Email')}
      </div>
    </div>`;
  dialogTrigger = document.activeElement;
  $('overlay').hidden = false;
  document.querySelector('main').inert = true;
  document.querySelector('header').inert = true;
  document.body.style.overflow = 'hidden';
  $('close').onclick = closeDialog;
  $('close').focus();
  const sh = $('dialog').querySelector('.inv-share');
  if (sh) sh.onclick = () => navigator.share({ title: 'Your BaseLattice invitation', text }).catch(() => {});
  $('dialog').querySelector('.inv-code').onclick = async e => {
    const b = e.currentTarget;
    try { await navigator.clipboard.writeText(r.link); } catch { prompt('Copy this link', r.link); return; }
    b.classList.add('done'); setTimeout(() => b.classList.remove('done'), 1400); notice('Invite link copied.');
  };
}

function closeDialog() {
  if ($('overlay').hidden) return;
  $('overlay').hidden = true;
  document.querySelector('main').inert = false;
  document.querySelector('header').inert = false;
  document.body.style.overflow = '';
  if (dialogTrigger?.isConnected) dialogTrigger.focus();
}

function planSummary(plan) {
  const text = value => typeof value === 'string' ? value : '';
  const list = (title, items) => items?.length ? `<section class="adm-plan-section"><h4>${esc(title)}</h4><ul>${items.map(item => `<li>${esc(item)}</li>`).join('')}</ul></section>` : '';
  return `<div class="adm-plan"><p>${esc(text(plan.one_line))}</p>
    ${plan.how_it_makes_money ? `<p class="sub">${esc(plan.how_it_makes_money)}</p>` : ''}
    ${plan.first_workflow ? `<section class="adm-plan-section"><h4>First workflow: ${esc(plan.first_workflow.name)}</h4><p>${esc(plan.first_workflow.why_first)}</p><ol>${(plan.first_workflow.steps || []).map(step => `<li>${esc(step)}</li>`).join('')}</ol></section>` : ''}
    ${list('Roles', (plan.roles || []).map(r => `${r.role}: ${r.responsibilities}`))}
    ${list('Signals to watch', (plan.signals || []).map(s => `${s.name}: ${s.watch_for || ''} ${s.act_when || ''}`))}
    ${list('Measures', (plan.measures || []).map(m => `${m.name}: ${m.how_to_measure || ''}`))}
    ${list('Assumptions to confirm', plan.assumptions)}
    <details><summary>Full plan data</summary><pre>${esc(JSON.stringify(plan, null, 2))}</pre></details></div>`;
}

async function viewSession(id, trigger) {
  const s = await api(`/api/admin/sessions/${encodeURIComponent(id)}`);
  $('dialog').innerHTML = `<div class="adm-dialog-head"><h2 id="dialog-title">${esc(s.businessName || 'Onboarding')}</h2><button class="btn sm ghost" id="close" type="button">Close</button></div>
    <p class="sub">Status ${esc(s.status)} · ${s.answers} answers · AI cost ${price(s.spentUsd)} over ${s.calls.length} calls</p>
    ${s.framework ? `<h3 style="margin-top:14px">Plan v${s.framework.version}${s.framework.confirmed ? ' (confirmed)' : ''}</h3>${planSummary(s.framework.data)}` : ''}
    <details class="adm-detail"${s.framework ? '' : ' open'}><summary>Business map</summary>
    <ul class="adm-map">${s.sections.map(x => `<li><b>${esc(x.label)}</b> <span class="tag">${esc(x.status)}</span><br><span class="sub">${esc(x.summary || 'No details captured yet.')}</span></li>`).join('')}</ul></details>
    <details class="adm-detail"${s.framework ? '' : ' open'}><summary>Conversation · ${s.answers} answers</summary>
    <div class="thread">${s.messages.map(m => `<div class="say ${m.role === 'user' ? 'me' : 'ai'}">${esc(m.content)}</div>`).join('')}</div></details>
    <div class="adm-dialog-delete"><button class="linkbtn" id="sdel" type="button">Delete onboarding and workspace</button><p class="sub">Permanently removes this business’s answers, plans, pilot, workspace records and sign-in details. Separate access requests, import requests, invitations and usage/cost records remain.</p></div>`;
  dialogTrigger = trigger || document.activeElement;
  $('admin-status').hidden = true;
  $('overlay').hidden = false;
  document.querySelector('main').inert = true;
  document.querySelector('header').inert = true;
  document.body.style.overflow = 'hidden';
  $('dialog').scrollTop = 0;
  $('close').focus();
  $('close').onclick = closeDialog;
  $('sdel').onclick = () => deleteOnboarding(id, s.invite, s.businessName || 'this business', $('sdel'), true);
}
/* Typing the code is the confirmation: a real client's workspace is never one stray click away. */
function deleteOnboarding(id, code, name, button, fromDialog = false) {
  const typed = prompt(`Permanently delete “${name}” (${code}) and its whole workspace: answers, plan, pilot, business records and sign-in. Its AI cost is kept. This cannot be undone.\n\nType the code ${code} to delete:`);
  if (typed === null) return;
  if (typed.trim().toUpperCase() !== String(code).toUpperCase()) { alert('The code did not match. Nothing was deleted.'); return; }
  return action(`delete-${id}`, button, async () => { await api(`/api/admin/sessions/${encodeURIComponent(id)}`, { confirm: typed.trim() }, 'DELETE'); if (fromDialog) closeDialog(); P = null; await load({ throwOnFailure: true }); }, `${name} deleted. Its AI cost is kept.`);
}
$('overlay').addEventListener('click', e => { if (e.target === $('overlay')) closeDialog(); });
document.addEventListener('keydown', e => {
  if ($('overlay').hidden) return;
  if (e.key === 'Escape') { e.preventDefault(); closeDialog(); return; }
  if (e.key !== 'Tab') return;
  const controls = [...$('dialog').querySelectorAll('button, a[href], input, select, textarea, summary, [tabindex]')].filter(n => !n.disabled && n.tabIndex >= 0 && n.getClientRects().length);
  const first = controls[0] || $('dialog'), last = controls.at(-1) || first;
  if (!controls.length || !$('dialog').contains(document.activeElement) || (e.shiftKey && document.activeElement === first) || (!e.shiftKey && document.activeElement === last)) {
    e.preventDefault(); (e.shiftKey ? last : first).focus();
  }
});

/* What every space gets (see SPACES at the top). */
function openDialog(html, trigger) {
  $('dialog').innerHTML = html;
  dialogTrigger = trigger || document.activeElement;
  $('admin-status').hidden = true;
  $('overlay').hidden = false;
  document.querySelector('main').inert = true;
  document.querySelector('header').inert = true;
  document.body.style.overflow = 'hidden';
  $('dialog').scrollTop = 0;
  $('close')?.addEventListener('click', closeDialog);
  $('close')?.focus();
  return $('dialog');
}
const ctx = {
  $, esc, usd, price, int, when, api, action, notice, stat, table, hbar, meter, planSummary, openDialog, closeDialog,
  render: () => { if (D) render(); }, tab, overview: () => D, icon, refreshModules, setTheme, openMenu, menuDot: () => Object.values(lastBadge).some(Boolean), home: () => HOME,
  // The live Rodo (the one clients see now): character art, coloured picture and colour, for the chat header.
  rodoSeat, inviteSheet, reload: () => load(), newClient: t => newClientSheet(t), entityCard, deleteOnboarding,
  // Open Rodo's panel and ask him something (e.g. from a client's sheet).
  askRodo: text => { closeDialog(); if (tab() !== 'home') minimise(); setTimeout(() => { const box = $('rc-input'); if (box) { box.value = text; $('rc-form').requestSubmit(); } }); },
  rodoLive: async () => { const t = RT || await api('/api/admin/rodo'); const pics = await rodoPictures({ character: t.character, color: t.color }); return { art: rodoChar(t.character).art, picture: pics.live, color: t.color || null }; },
  rodoPortrait: async () => { const t = RT || await api('/api/admin/rodo'); return (await rodoPictures({ character: t.character, color: t.color })).portrait; }, download: (name, content, type = 'text/plain;charset=utf-8') => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([content], { type }));
    a.download = name; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  },
};

/* The 5-hour session: show when it ends, and go back to sign-in when it does. */
let clockTimer = null;
async function sessionClock() {
  try {
    const me = await api('/api/admin/me');
    const end = new Date(me.expiresAt);
    $('admin-who').textContent = `Admin · signed in until ${end.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;
    clearTimeout(clockTimer);
    clockTimer = setTimeout(() => { closeDialog(); showLogin('Your 5-hour session ended. Sign in again.'); }, Math.max(0, end - Date.now()) + 1000);
  } catch { /* the next request shows sign-in if the session is gone */ }
}

/* Rodo (Classic) sitting on a line, used on the phone sign-in and in the chat header (rodo-character.js,
   picture 640×905). His seat line is 83% down the picture, where his right paw rests and his legs part.
   The body is cut there (CSS .rodo-seat), and his lower legs hang below it as their own pieces, each
   swinging a little on its own slow timing. The legs sit inside his moving layer, so they follow when
   he waves, nods or thinks. Leg areas are fractions of the picture, split where his legs part (x .528);
   each piece starts a little above the cut and fades in there, so no seam shows. With a colour, the
   legs use the recoloured picture once it is drawn. Returns the Rodo. */
const SEAT = .83;
function rodoSeat(box, { color = null, ...o } = {}) {
  const pic = RODO_AT + 'rodo-sit.webp';
  box.innerHTML = ''; box.classList.add('rodo-seat');
  const W = box.clientWidth, H = W * 905 / 640, TOP = .81;
  const rodo = new window.Rodo(box, { art: 'sit', ...(color ? { color } : { picture: pic }), width: W, floor: false, rim: false, snow: false, ...o });
  const art = box.querySelector('.rodo-art'), body = box.querySelector('.rodo-body');
  const legs = src => {
    if (!src || !art) return;
    art.querySelectorAll('.adm-leg').forEach(n => n.remove());
    for (const [side, x, w] of [['l', .24, .288], ['r', .528, .292]]) {
      const leg = document.createElement('i');
      leg.className = `adm-leg ${side}`;
      Object.assign(leg.style, { left: `${x * W}px`, top: `${TOP * H}px`, width: `${w * W}px`, height: `${(1 - TOP) * H}px`,
        backgroundImage: `url("${src}")`, backgroundSize: `${W}px ${H}px`, backgroundPosition: `${-x * W}px ${-TOP * H}px` });
      art.append(leg);
    }
  };
  if (color && body) { body.addEventListener('load', () => legs(body.currentSrc || body.src)); if (body.complete && body.src) legs(body.src); }
  else legs(pic);
  return rodo;
}

/* Phone sign-in: he sits on the top edge of the sheet, kept calm: he only breathes and blinks now
   and then, and his legs swing a little. Stopped once signed in. */
let CAST = [];
function castStart() {
  castStop();
  const box = document.querySelector('.adm-login-cast');
  if (!box || typeof window.Rodo !== 'function' || box.dataset.still !== undefined || !matchMedia('(max-width:640px)').matches) return;
  box.innerHTML = '';
  CAST.push(new window.Rodo(box, { art: 'hd', picture: RODO_AT + 'rodo-bunny-live.webp', width: box.clientWidth, floor: false, rim: false, snow: false, follow: false, idle: false }));
}
function castStop() { for (const r of CAST) r.destroy(); CAST = []; }

/* Rodo in the corner: a round button on every page. It opens his chat in a panel (full screen on
   phones); the chat itself is the 'chat' space, drawn into the panel instead of the page. */
const chatSpace = () => BUILT_SPACES.find(x => x.key === 'chat');
function openRodo(ask = '') {
  const sp = chatSpace();
  if (!sp || !D || !$('rodo-panel').hidden) return;
  const pc = { ...ctx, panel: true, closePanel: closeRodo, ask: typeof ask === 'string' ? ask : '' };
  $('rodo-panel').innerHTML = sp.render(pc);
  $('rodo-panel').hidden = false; $('rodo-scrim').hidden = false; $('rodo-fab').hidden = true; document.body.classList.add('rodo-open');
  document.querySelector('main').inert = true; document.querySelector('header').inert = true;
  sp.mount(pc);
  $('rc-input')?.focus();
}
function closeRodo() {
  if ($('rodo-panel').hidden) return;
  chatSpace()?.leave?.(ctx);
  $('rodo-panel').hidden = true; $('rodo-panel').innerHTML = ''; $('rodo-scrim').hidden = true; document.body.classList.remove('rodo-open');
  document.querySelector('main').inert = false; document.querySelector('header').inert = false;
  if (D) { $('rodo-fab').hidden = false; $('rodo-fab').focus(); }
}
$('rodo-fab').addEventListener('click', openRodo);
$('rodo-scrim').addEventListener('click', closeRodo);
addEventListener('keydown', e => { if (e.key === 'Escape' && !$('rodo-panel').hidden && $('overlay').hidden) closeRodo(); });

/* Sign-in with the admin password; the session lasts 5 hours. */
function showLogin(message) {
  D = null; A = null; P = null;
  $('login').hidden = false; $('dash').hidden = true; $('admin-who').textContent = 'Admin';
  document.body.classList.remove('has-rail', 'on-chat'); document.documentElement.dataset.theme = 'light'; $('rail-links').innerHTML = '';
  document.body.classList.add('signing-in');
  closeRodo(); $('rodo-fab').hidden = true;
  castStart();
  if (message) { $('login-err').textContent = message; $('login-err').hidden = false; }
  $('pw').focus();
}
$('login-form').addEventListener('submit', async e => {
  e.preventDefault();
  if (pending.has('login')) return;
  pending.add('login');
  const button = $('login-btn');
  button.disabled = true; button.textContent = 'Signing in…'; $('login-err').hidden = true;
  try {
    await api('/api/admin/login', { password: $('pw').value }); $('pw').value = ''; $('admin-status').hidden = true;
    if (location.hash.slice(1).split('?')[0] !== HOME) history.replaceState(null, '', `#${HOME}`); // sign-in lands on Rodo, whose first card is cost (ADM-2)
    await load();
  } catch (err) { $('login-err').textContent = err.message; $('login-err').hidden = false; $('pw').focus(); }
  finally { pending.delete('login'); button.disabled = false; button.textContent = 'Sign in'; }
});
/* Pages open in a window over Rodo's chat. Minimise (–) puts it in the dock at the bottom, like a Mac;
   tap its tile to bring it back. Close (×) or Esc goes back to the chat. */
const labelOf = k => TABS.find(x => x[0] === k)?.[1] || k;
const iconOf = k => MENU_ICON[k] || k;
const MENU_ORDER = () => [...RAIL.filter(k => k !== 'home'), ...MENU_GROUPS.flatMap(g => g[1]), ...TABS.map(x => x[0])];
const tileColor = k => { const i = [...new Set(MENU_ORDER())].indexOf(k); return TILE_COLORS[(i < 0 ? [...k].reduce((a, ch) => a + ch.charCodeAt(0), 0) : i) % TILE_COLORS.length]; };
let DOCK = (() => { try { return JSON.parse(localStorage.getItem('adm-dock') || '[]'); } catch { return []; } })();
const saveDock = () => { try { localStorage.setItem('adm-dock', JSON.stringify(DOCK)); } catch { /* private mode */ } };
/* The dock (bottom, like a Mac): every page as an icon, in the menu's groups with a line between them.
   A dot under an icon: that page is open or minimised. A number: things waiting there. */
function dockGroups() {
  const has = k => TABS.some(x => x[0] === k);
  const listed = new Set([...RAIL, 'chat', ...MENU_GROUPS.flatMap(g => g[1])]);
  const other = TABS.map(x => x[0]).filter(k => !listed.has(k) && !k.startsWith('m-'));
  return [RAIL.filter(k => k !== 'home' && has(k)), ...MENU_GROUPS.map(g => g[1].filter(has)), other,
    (MODS || []).filter(m => !m.hidden).map(m => `m-${m.key}`).filter(has)].filter(g => g.length);
}
/* Tab bar (bottom, glass, like iOS 26): Rodo (the chat), the four everyday pages and More.
   More opens a glass sheet with every other module as an icon, in groups. Badges: things waiting;
   a dot: that page is open or minimised. */
const PINNED = ['home', 'clients', 'students', 'requests', 'costs'];
function paintDock(t) {
  paintSide(t);
  DOCK = DOCK.filter(k => k !== t && TABS.some(x => x[0] === k));
  saveDock();
  const pins = PINNED.filter(k => k === 'home' || TABS.some(x => x[0] === k));
  const rest = dockGroups().flat().filter(k => !pins.includes(k));
  const moreN = rest.reduce((a, k) => a + (Number(lastBadge[k]) || 0), 0);
  const tabItem = k => { const on = k === t, n = lastBadge[k];
    return `<a class="tb-i${on ? ' on' : ''}" href="#${esc(k)}" title="${esc(k === 'home' ? 'Rodo' : labelOf(k))}"${on ? ' aria-current="page"' : ''}><span class="tb-ic">${icon(k === 'home' ? 'chat' : iconOf(k))}${n ? `<i class="tb-b">${n}</i>` : ''}</span><span class="tb-l">${esc(k === 'home' ? 'Rodo' : labelOf(k))}</span>${k !== 'home' && DOCK.includes(k) ? '<i class="tb-dot"></i>' : ''}</a>`; };
  const moreOn = !pins.includes(t);
  $('dock').hidden = false;
  $('dock').classList.add('tabbar');
  $('dock').innerHTML = pins.map(tabItem).join('')
    + `<button class="tb-i tb-more${moreOn ? ' on' : ''}" type="button" id="tb-more" aria-haspopup="dialog" title="All modules"><span class="tb-ic">${icon('more')}${moreN ? `<i class="tb-b">${moreN}</i>` : ''}</span><span class="tb-l">${moreOn && t !== 'home' ? esc(labelOf(t)) : 'More'}</span>${rest.some(k => DOCK.includes(k)) ? '<i class="tb-dot"></i>' : ''}</button>`;
  $('tb-more').onclick = e => openModules(e.currentTarget);
}
/* A page's intro shows two lines; "More" opens the rest (most pages explain themselves in a paragraph). */
function shortLede() {
  const page = $('dash').querySelector('.adm-page');
  const p = page && [...page.children].slice(0, 4).find(n => n.matches('p.sub') && n.textContent.length > 90);
  if (!p) return;
  p.classList.add('lede');
  requestAnimationFrame(() => {
    if (p.scrollHeight <= p.clientHeight + 2) return;
    const b = document.createElement('button'); b.type = 'button'; b.className = 'lede-more'; b.textContent = 'More';
    b.onclick = () => { const open = p.classList.toggle('open'); b.textContent = open ? 'Less' : 'More'; };
    p.after(b);
  });
}
/* Computers: a normal admin sidebar on the left, every page listed in its group. */
function paintSide(t) {
  const has = k => k === 'home' || TABS.some(x => x[0] === k);
  const item = k => { const n = lastBadge[k], mod = (MODS || []).find(m => `m-${m.key}` === k);
    return `<a class="sd-i${k === t ? ' on' : ''}" href="#${esc(k)}"${k === t ? ' aria-current="page"' : ''}>${icon(k === 'home' ? 'chat' : mod ? mod.icon : iconOf(k))}<span>${esc(k === 'home' ? 'Ask Rodo' : labelOf(k))}</span>${n ? `<i class="sd-b">${n}</i>` : ''}</a>`; };
  const listed = new Set([...PINNED, ...MENU_GROUPS.flatMap(g => g[1])]);
  const main = [...PINNED, ...RAIL.filter(k => !PINNED.includes(k) && k !== 'home')].filter(has);
  main.forEach(k => listed.add(k));
  const other = TABS.map(x => x[0]).filter(k => !listed.has(k) && k !== 'chat' && !k.startsWith('m-'));
  const mods = (MODS || []).filter(m => !m.hidden).map(m => `m-${m.key}`).filter(has);
  const groups = [['', main], ...MENU_GROUPS.map(([n, ks]) => [n, ks.filter(k => has(k) && !main.includes(k))]), ['Other', other], ['Your modules', mods]].filter(g => g[1].length);
  $('side').hidden = false;
  $('side-nav').innerHTML = groups.map(([n, ks]) => `${n ? `<p class="sd-k">${esc(n)}</p>` : ''}${ks.map(item).join('')}`).join('');
}
/* More: every other page as a simple tile (its name, a small coloured icon), like the ChatGPT app,
   with a search box. The everyday pages are in the bar. */
function openModules(trigger) {
  const t = tab();
  const keys = [...new Set(dockGroups().flat().filter(k => !PINNED.includes(k)))];
  const tile = k => { const mod = (MODS || []).find(m => `m-${m.key}` === k), n = lastBadge[k];
    return `<a class="mt${k === t ? ' on' : ''}" href="#${esc(k)}" data-more data-name="${esc(labelOf(k).toLowerCase())}" style="--tc:${tileColor(k)}"><b>${esc(labelOf(k))}</b><span class="mt-ic">${icon(mod ? mod.icon : iconOf(k))}</span>${n ? `<i class="mt-b">${n}</i>` : ''}${DOCK.includes(k) ? '<i class="mt-dot" title="Minimised"></i>' : ''}</a>`; };
  const hidden = (MODS || []).filter(m => m.hidden);
  openDialog(`<div class="ms"><h2 id="dialog-title" class="sr">All pages</h2><button class="sr" id="close" type="button">Close</button>
    <div class="mt-grid" id="mt-grid">${keys.map(tile).join('')}</div>
    <p class="mt-none" id="mt-none" hidden>Nothing with that name.</p>
    ${hidden.length ? `<p class="ms-hidden">Hidden: ${hidden.map(m => `<button class="linkbtn" type="button" data-unhide="${esc(m.key)}">${esc(m.name)}</button>`).join(' · ')}</p>` : ''}
    <p class="mt-hint">Rodo, Clients, Students, Requests and Cost are in the bar.</p>
    <label class="mt-search"><span class="sr">Search pages</span>${icon('research')}<input id="mt-q" type="search" placeholder="Search" autocomplete="off"></label></div>`, trigger);
  const d = $('dialog');
  d.querySelectorAll('[data-more]').forEach(a => a.addEventListener('click', () => closeDialog()));
  d.querySelectorAll('.mt').forEach((a, i) => a.style.setProperty('--i', Math.min(i, 16)));
  $('mt-q').addEventListener('input', e => {
    const q = e.target.value.trim().toLowerCase(); let shown = 0;
    d.querySelectorAll('.mt').forEach(a => { const ok = !q || a.dataset.name.includes(q); a.hidden = !ok; shown += ok; });
    $('mt-none').hidden = shown > 0;
  });
  $('mt-q').addEventListener('keydown', e => { if (e.key === 'Enter') { const a = d.querySelector('.mt:not([hidden])'); if (a) { e.preventDefault(); a.click(); location.hash = a.getAttribute('href'); } } });
  d.querySelectorAll('[data-unhide]').forEach(b => b.addEventListener('click', () => action(`unhide-${b.dataset.unhide}`, b, async () => {
    await api(`/api/admin/modules/${encodeURIComponent(b.dataset.unhide)}/hide`, { hidden: false });
    await refreshModules(); closeDialog(); location.hash = `#m-${b.dataset.unhide}`;
  }, 'The module is back.')));
}
// Mac-style magnify: icons near the pointer grow, the nearest most. Mouse only (not touch).
$('dock').addEventListener('mousemove', e => {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || matchMedia('(max-width: 759px)').matches) return;
  for (const ic of $('dock').querySelectorAll('.dock-ic')) {
    const r = ic.getBoundingClientRect(), d = Math.abs(e.clientX - (r.left + r.width / 2));
    ic.style.setProperty('--s', (1 + 0.45 * Math.max(0, 1 - d / 130)).toFixed(3));
  }
});
$('dock').addEventListener('mouseleave', () => $('dock').querySelectorAll('.dock-ic').forEach(ic => ic.style.removeProperty('--s')));
function minimise() {
  const t = tab(); if (t === 'home') return;
  DOCK = [...DOCK.filter(k => k !== t), t]; saveDock();
  $('win').classList.add('win-out');
  setTimeout(() => { $('win').classList.remove('win-out'); location.hash = '#home'; }, 180);
}
$('win-min').addEventListener('click', minimise);
$('win-close').addEventListener('click', () => { location.hash = '#home'; });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && !$('win').hidden && $('overlay').hidden && !document.querySelector('.ec-menu:not([hidden])')) location.hash = '#home'; });

/* Profile (top right): who is signed in, until when, and Sign out. */
{
  const btn = $('prof-btn'), menu = $('prof-menu');
  const show = open => { menu.hidden = !open; btn.setAttribute('aria-expanded', String(open)); };
  btn.addEventListener('click', e => {
    e.stopPropagation();
    $('prof-until').textContent = $('admin-who').textContent.replace(/^Admin · s/, 'Admin · S');
    show(menu.hidden); if (!menu.hidden) $('prof-out').focus();
  });
  document.addEventListener('click', e => { if (!menu.hidden && !$('prof').contains(e.target)) show(false); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !menu.hidden) { show(false); btn.focus(); } });
  $('prof-out').addEventListener('click', () => { show(false); $('logout').click(); });
}
$('side-me').addEventListener('click', () => { if (confirm('Sign out of the admin?')) $('logout').click(); });
$('logout').addEventListener('click', () => action('logout', $('logout'), async () => { await api('/api/admin/logout', {}); location.hash = ''; location.reload(); }, '', 'Signing out…'));
/* ---------- Incidents (review queue) and QA review (delivery checks per workspace) ---------- */
let INC = null, QA = null;
const INC_STATES = [['open', 'Open'], ['reviewing', 'Reviewing'], ['waiting_customer', 'Waiting for the owner'], ['resolved', 'Resolved']];
const qaPilot = () => new URLSearchParams(location.hash.split('?')[1] || '').get('p') || '';
async function loadIncidents() { try { INC = (await api('/api/admin/incidents')).incidents; } catch (e) { INC = []; notice(`Could not load incidents: ${e.message}`, 'error'); } if (tab() === 'incidents') render(); }
async function loadQa(id) { try { QA = { id, ...(await api(`/api/admin/pilots/${encodeURIComponent(id)}/qa`)) }; } catch (e) { QA = { id, error: e.message }; } if (tab() === 'qa') render(); }
PAGES.incidents = () => {
  const head = '<h1 class="adm-h1">Incidents</h1><p class="sub">Files and rows Rodo could not import. The owner was told nothing was imported from them. Set a status: “Waiting for the owner” and “Resolved” email the owner with your note.</p>';
  if (!INC) return head + '<p class="sub">Loading…</p>';
  return head + `<div class="pil-list">${INC.map(i => `<article class="pil" data-inc-card="${esc(i.sk || `${i.created_at}#${i.id}`)}">
    <div class="pil-top"><div><h2>${esc(i.business || 'Workspace')} · ${esc(i.file?.name || 'Unnamed file')}${i.file?.version ? ` v${esc(i.file.version)}` : ''}</h2><p class="sub">${esc(when(i.created_at))} · ${esc(i.entity || '')} · ${esc(i.error)}</p></div><span class="tag">${esc((INC_STATES.find(s => s[0] === i.status) || [, i.status])[1])}</span></div>
    ${i.rejected?.length ? `<details><summary>${i.rejected.length} row${i.rejected.length === 1 ? '' : 's'}</summary><ul>${i.rejected.map(r => `<li>Row ${esc(r.row)}: ${esc(r.why)}</li>`).join('')}</ul></details>` : ''}
    ${i.file?.id ? `<p><a class="linkbtn" href="/api/admin/incidents/${encodeURIComponent(i.sk || `${i.created_at}#${i.id}`)}/file">Download the file</a></p>` : ''}
    <form class="pil-act" data-inc-form><label>Status <select name="status">${INC_STATES.map(([k, l]) => `<option value="${k}" ${k === i.status ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      <label>Reviewer <input name="reviewer" maxlength="80" value="${esc(i.reviewer || '')}"></label>
      <label>Note to the owner <input name="resolution" maxlength="600" size="40" value="${esc(i.resolution || '')}"></label>
      <button class="btn sm" type="submit">Save</button></form></article>`).join('') || '<p class="sub">No incidents. Every file so far was read.</p>'}</div>`;
};
PAGES.qa = () => {
  const head = '<h1 class="adm-h1">QA review</h1><p class="sub">Check each approved requirement against the modules before you call the workspace delivered. A critical issue stops that module from being used until it is fixed. A missed need sends the owner one follow-up question through Rodo; a defect is fixed by the team without asking the owner.</p>';
  const id = qaPilot();
  const pick = `<form class="field qa-pick" data-qa-pick><label for="qa-p">Workspace to check</label><select id="qa-p" name="p"><option value="">Choose a workspace…</option>${(P || []).map(x => `<option value="${esc(x.id)}" ${x.id === id ? 'selected' : ''}>${esc(x.businessName)}</option>`).join('')}</select></form>`;
  if (!id) return head + pick;
  if (!QA || QA.id !== id) return head + pick + '<p class="sub">Loading…</p>';
  if (QA.error) return head + pick + `<p class="sub">${esc(QA.error)}</p>`;
  const mods = QA.modules.map(m => `<option value="${esc(m.key)}">${esc(m.name)}</option>`).join('');
  const done = QA.requirements.filter(r => r.qa?.state === 'delivered' || r.qa?.state === 'deferred').length;
  return head + pick + `<p class="sub">${QA.approved ? `Scope approved (version ${QA.scope.at(-1)?.version}).` : 'The current scope is not approved yet.'} ${done} of ${QA.requirements.length} checked. <a class="linkbtn" href="/api/admin/pilots/${encodeURIComponent(id)}/scope/print#print" target="_blank" rel="noopener">Scope PDF</a></p>
    <p class="sub">${QA.modules.map(m => `${esc(m.name)}: ${esc(m.status)}${m.gate.length ? ` (blocked: ${esc(m.gate.join(' '))})` : ''}`).join(' · ')}</p>
    <div class="pil-list">${QA.requirements.map(r => `<article class="pil"><div class="pil-top"><div><h2>${esc(r.title)}</h2><p class="sub">${esc(r.kind)}${r.status === 'deferred' ? ' · agreed for later' : ''} · ${esc(r.details)}</p></div><span class="tag">${r.qa ? esc(r.qa.state === 'issue' ? `Issue${r.qa.critical ? ' (critical)' : ''}` : r.qa.state) : 'Not checked'}</span></div>
      <form class="pil-act" data-qa-form="${esc(r.id)}"><label>Result <select name="state"><option value="">Not checked</option><option value="delivered" ${r.qa?.state === 'delivered' ? 'selected' : ''}>Delivered</option><option value="issue" ${r.qa?.state === 'issue' ? 'selected' : ''}>Issue found</option><option value="deferred" ${r.qa?.state === 'deferred' ? 'selected' : ''}>Deferred (owner agreed)</option></select></label>
        <label>Module <select name="module"><option value="">—</option>${mods.replace(`value="${esc(r.qa?.module || '')}"`, `value="${esc(r.qa?.module || '')}" selected`)}</select></label>
        <label>Cause <select name="cause"><option value="">—</option><option value="missed_need" ${r.qa?.cause === 'missed_need' ? 'selected' : ''}>Discovery missed a need</option><option value="defect" ${r.qa?.cause === 'defect' ? 'selected' : ''}>Module differs from approved</option></select></label>
        <label><input type="checkbox" name="critical" ${r.qa?.critical ? 'checked' : ''}> Critical</label>
        <label><input type="checkbox" name="customerAccepted" ${r.status === 'deferred' ? 'checked disabled' : ''}> Owner agreed to defer</label>
        <label>Note <input name="note" maxlength="400" size="34" value="${esc(r.qa?.note || '')}"></label>
        <button class="btn sm" type="submit">Save</button></form></article>`).join('') || '<p class="sub">No agreed requirements yet.</p>'}</div>`;
};
document.addEventListener('submit', e => {
  const f = e.target;
  if (f.matches('[data-inc-form]')) {
    e.preventDefault();
    const key = f.closest('[data-inc-card]').dataset.incCard, v = new FormData(f);
    action(`inc-${key}`, f, async () => { await api(`/api/admin/incidents/${encodeURIComponent(key)}`, { status: v.get('status'), reviewer: v.get('reviewer'), resolution: v.get('resolution') }); INC = null; await loadIncidents(); }, 'Incident updated.');
  }
  if (f.matches('[data-qa-form]')) {
    e.preventDefault();
    const v = new FormData(f), id = qaPilot();
    action(`qa-${f.dataset.qaForm}`, f, async () => { await api(`/api/admin/pilots/${encodeURIComponent(id)}/qa/${encodeURIComponent(f.dataset.qaForm)}`, { state: v.get('state'), module: v.get('module'), cause: v.get('cause'), critical: v.get('critical') === 'on', customerAccepted: v.get('customerAccepted') === 'on', note: v.get('note') }); await loadQa(id); }, 'QA result saved.');
  }
});
document.addEventListener('change', e => { const f = e.target.closest?.('[data-qa-pick]'); if (f) { QA = null; location.hash = `qa?p=${encodeURIComponent(e.target.value)}`; } });
load();
}
