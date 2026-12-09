{
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const usd = n => n == null ? '–' : '$' + Number(n).toFixed(n < 1 ? 4 : 2);
const int = n => Number(n || 0).toLocaleString('en-US');
const when = s => s ? s.replace('T', ' ').slice(0, 16) : '';
let D = null;

async function api(url, body, method) {
  const opts = body === undefined && !method ? {} : { method: method || 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) };
  const r = await fetch(url, opts);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(j.error || 'Request failed'); e.status = r.status; throw e; }
  return j;
}

async function load() {
  try { D = await api('/api/admin/overview'); $('login').hidden = true; $('logout').hidden = false; render(); }
  catch (e) { if (e.status === 401) { $('login').hidden = false; $('dash').hidden = true; } else alert(e.message); }
}

const meter = (used, cap) => `<div class="bar"><i style="width:${cap ? Math.min(100, (used / cap) * 100) : 0}%"></i></div>`;

function render() {
  const L = D.limits, sp = D.spend;
  const live = D.aiMode === 'live';
  $('dash').hidden = false;
  $('dash').innerHTML = `
    <h1 style="font-size:32px;margin-bottom:6px">AI cost and onboarding</h1>
    <p class="sub">Mode: <b>${live ? 'Live (real AI calls, real cost)' : 'Mock (test answers, no cost)'}</b> · Interview model ${esc(D.models.interview)} (${esc(D.effort.interview)} effort) · Framework model ${esc(D.models.framework)} (${esc(D.effort.framework)} effort) · Dates in UTC</p>

    <h2 style="font-size:20px;margin:18px 0 8px">Funnel</h2>
    <div class="stats">
      ${[['Code requests', D.funnel.requests], ['Codes created', D.funnel.invites], ['Codes used', D.funnel.started], ['Started interview', D.funnel.interviewing], ['Plans created', D.funnel.plans], ['Plans confirmed', D.funnel.confirmed]]
        .map(([k, v]) => `<div class="stat"><span>${k}</span><b class="mono">${int(v)}</b></div>`).join('')}
    </div>
    <p class="sub" style="margin-top:8px">System: data ${esc(D.store === 'dynamodb' ? 'DynamoDB (backed up)' : 'in memory (test only, lost on restart)')} · Email ${D.email ? 'on' : '<b>off</b>'} · Google Tag Manager ${D.analytics.gtm ? 'on' : 'off'} · Meta Pixel ${D.analytics.meta ? 'on' : 'off'}. Page visits and ad results are in Google Analytics and Meta Events Manager.</p>

    <h2 style="font-size:20px;margin:18px 0 8px">AI spend</h2>
    <div class="stats">
      <div class="stat"><span>Spent today</span><b class="mono">${usd(sp.today.usd)}</b><span>of ${usd(L.dailyUsd)} daily cap</span>${meter(sp.today.usd, L.dailyUsd)}</div>
      <div class="stat"><span>Spent this month</span><b class="mono">${usd(sp.month.usd)}</b><span>of ${usd(L.monthlyUsd)} monthly cap</span>${meter(sp.month.usd, L.monthlyUsd)}</div>
      <div class="stat"><span>Average per onboarding</span><b class="mono">${usd(D.avgPerOnboardingUsd)}</b><span>sessions that reached a framework</span></div>
      <div class="stat"><span>Onboardings left this month</span><b class="mono">${D.onboardingsLeftThisMonth ?? '–'}</b><span>at the current average</span></div>
    </div>

    <section class="card strong">
      <div class="toggle"><b>AI is ${D.aiEnabled ? 'ON' : 'PAUSED'}</b>
        <button class="btn sm ${D.aiEnabled ? 'ghost' : ''}" id="toggle-ai" type="button">${D.aiEnabled ? 'Pause all AI now' : 'Turn AI back on'}</button>
        <span class="sub">Pausing stops every AI call immediately. Owners keep their saved answers.</span></div>
      <form id="limits" class="formrow" style="margin-top:16px">
        <div class="field"><label for="l-m">Monthly cap (US$)</label><input id="l-m" type="number" min="0" step="1" value="${L.monthlyUsd}"></div>
        <div class="field"><label for="l-d">Daily cap (US$)</label><input id="l-d" type="number" min="0" step="1" value="${L.dailyUsd}"></div>
        <div class="field"><label for="l-o">Per onboarding (US$)</label><input id="l-o" type="number" min="0" step="0.5" value="${L.perOnboardingUsd}"></div>
        <div class="field"><label for="l-t">Max questions per onboarding</label><input id="l-t" type="number" min="1" step="1" value="${L.maxInterviewTurns}"></div>
        <div class="field"><label for="l-v">Max framework drafts</label><input id="l-v" type="number" min="1" step="1" value="${L.maxFrameworkVersions}"></div>
        <button class="btn" type="submit">Save limits</button>
      </form>
      <p class="sub" style="margin:10px 0 0">Before each AI call the server checks its worst-case cost against all caps and refuses it if any would be exceeded.</p>
    </section>

    <section class="adm-sec"><h2>This month by step</h2>
      <div class="tbl"><table><thead><tr><th>Step</th><th class="n">Calls</th><th class="n">Failed</th><th class="n">Input</th><th class="n">Cache read</th><th class="n">Cache write</th><th class="n">Output</th><th class="n">Avg cost</th><th class="n">Total</th></tr></thead><tbody>
      ${D.byPurpose.length ? D.byPurpose.map(p => `<tr><td>${esc(p.purpose)}</td><td class="n">${int(p.calls)}</td><td class="n">${int(p.failed)}</td><td class="n">${int(p.tin)}</td><td class="n">${int(p.tcache)}</td><td class="n">${int(p.twrite)}</td><td class="n">${int(p.tout)}</td><td class="n">${usd(p.avg_usd)}</td><td class="n">${usd(p.usd)}</td></tr>`).join('') : `<tr><td colspan="9" class="sub">No live AI calls this month.${D.mockCalls ? ` ${int(D.mockCalls)} test (mock) calls so far.` : ''}</td></tr>`}
      </tbody></table></div></section>

    <section class="adm-sec"><h2>Create an invite</h2>
      <form id="invite" class="formrow">
        <div class="field"><label for="i-theme">Email message</label><select id="i-theme">
          <option value="request">Approved request</option>
          <option value="friends">Friends and family</option>
        </select></div>
        <div class="field"><label for="i-name">Their name (optional)</label><input id="i-name" placeholder="First name" autocomplete="off"></div>
        <div class="field"><label for="i-email">Email to send it to (optional)</label><input id="i-email" type="email" placeholder="name@company.com" autocomplete="off"></div>
        <div class="field"><label for="i-label">Business or label</label><input id="i-label" placeholder="Business or person" required></div>
        <div class="field"><label for="i-budget">AI budget (US$, blank = default)</label><input id="i-budget" type="number" min="0" step="0.5"></div>
        <div class="field"><label for="i-days">Valid for (days)</label><input id="i-days" type="number" min="1" value="30"></div>
        <button class="btn" type="submit">Create invite</button>
        <p class="sub" style="flex-basis:100%;margin:4px 0 0">With an email address, the code is emailed using the message you chose. Without one, copy the link below and send it yourself.</p>
      </form>
      <div id="invite-out" class="msg" hidden style="margin-top:12px"></div>
    </section>

    <section class="adm-sec"><h2>Access requests</h2>
      <div class="tbl"><table><thead><tr><th>Received</th><th>Name</th><th>Business</th><th>Type</th><th>Note</th><th>Status</th><th></th></tr></thead><tbody>
      ${D.requests.length ? D.requests.map(r => `<tr><td class="mono">${when(r.created_at)}</td><td>${esc(r.name)}<br><span class="sub">${esc(r.email)}</span></td><td>${esc(r.business)}</td><td>${esc(r.sector)}</td><td style="min-width:200px">${esc(r.note)}</td><td><span class="tag">${esc(r.status)}</span>${r.invite_code ? `<br><span class="mono">${esc(r.invite_code)}</span>` : ''}</td>
        <td>${r.status === 'new' ? `<button class="btn sm" data-approve="${r.id}" data-label="${esc(r.business)}" type="button">Invite</button> <button class="linkbtn" data-decline="${r.id}" type="button">Decline</button>` : ''}</td></tr>`).join('') : '<tr><td colspan="7" class="sub">No requests yet.</td></tr>'}
      </tbody></table></div></section>

    <section class="adm-sec"><h2>Data import requests</h2>
      <p class="sub">Owners ask us to move their existing data (Excel, Zoho, QuickBooks…) into their workspace. Reply by email to agree how they send the file.</p>
      <div class="tbl"><table><thead><tr><th>Received</th><th>Business</th><th>Where the data is</th><th>What to move</th><th>Size</th><th style="min-width:200px">Details</th><th>Status</th></tr></thead><tbody>
      ${(D.imports || []).length ? D.imports.map(r => `<tr><td class="mono">${when(r.created_at)}</td><td>${esc(r.business || '')}<br><span class="sub">${esc(r.email || '')}</span></td><td>${esc(r.systems)}</td><td>${esc(r.what)}</td><td>${esc(r.size)}</td><td>${esc(r.details)}${r.admin_note ? `<br><span class="sub">Note: ${esc(r.admin_note)}</span>` : ''}</td>
        <td><select data-import="${esc(r.id)}" aria-label="Status">${[['new', 'New'], ['in_progress', 'In progress'], ['done', 'Done'], ['declined', 'Declined']].map(([k, l]) => `<option value="${k}" ${r.status === k ? 'selected' : ''}>${l}</option>`).join('')}</select></td></tr>`).join('') : '<tr><td colspan="7" class="sub">No import requests yet.</td></tr>'}
      </tbody></table></div></section>

    <section class="adm-sec"><h2>Onboardings</h2>
      <div class="tbl"><table><thead><tr><th>Last activity</th><th>Business</th><th>Status</th><th class="n">Questions</th><th class="n">Drafts</th><th class="n">AI calls</th><th class="n">Tokens in</th><th class="n">Tokens out</th><th class="n">Cost</th><th></th></tr></thead><tbody>
      ${D.sessions.length ? D.sessions.map(s => `<tr><td class="mono">${when(s.updated_at)}</td><td>${esc(s.business_name || '(not given yet)')}<br><span class="sub mono">${esc(s.invite_code)}</span></td><td><span class="tag">${esc(s.status)}</span></td><td class="n">${s.turns}</td><td class="n">${s.versions}</td><td class="n">${s.calls}</td><td class="n">${int(s.tin)}</td><td class="n">${int(s.tout)}</td><td class="n">${usd(s.usd)}</td><td><button class="linkbtn" data-view="${esc(s.id)}" type="button">View</button></td></tr>`).join('') : '<tr><td colspan="10" class="sub">No onboardings yet.</td></tr>'}
      </tbody></table></div></section>

    <section class="adm-sec"><h2>Invites</h2>
      <div class="tbl"><table><thead><tr><th>Code</th><th>For</th><th class="n">Used</th><th class="n">Budget</th><th>Expires</th><th></th></tr></thead><tbody>
      ${D.invites.length ? D.invites.map(i => `<tr><td class="mono">${esc(i.code)}</td><td>${esc(i.label)}</td><td class="n">${i.used_sessions} of ${i.max_sessions}</td><td class="n">${i.budget_usd == null ? 'default' : usd(i.budget_usd)}</td><td class="mono">${when(i.expires_at)}</td><td>${i.revoked ? '<span class="tag">revoked</span>' : `<button class="linkbtn" data-revoke="${esc(i.code)}" type="button">Revoke</button>`}</td></tr>`).join('') : '<tr><td colspan="6" class="sub">No invites yet.</td></tr>'}
      </tbody></table></div></section>

    <section class="adm-sec"><h2>Recent AI calls</h2>
      <div class="tbl"><table><thead><tr><th>Time</th><th>Business</th><th>Step</th><th>Model</th><th class="n">In</th><th class="n">Cache read</th><th class="n">Out</th><th class="n">Seconds</th><th class="n">Cost</th><th>Result</th></tr></thead><tbody>
      ${D.recentCalls.length ? D.recentCalls.map(c => `<tr><td class="mono">${when(c.created_at)}</td><td>${esc(c.business_name || '')}</td><td>${esc(c.purpose)}</td><td class="mono">${esc(c.model)}</td><td class="n">${int(c.input_tokens + c.cache_write_tokens)}</td><td class="n">${int(c.cache_read_tokens)}</td><td class="n">${int(c.output_tokens)}</td><td class="n">${(c.ms / 1000).toFixed(1)}</td><td class="n">${c.mock ? 'test' : usd(c.cost_usd)}</td><td>${c.ok ? 'ok' : `<span title="${esc(c.error)}">failed</span>`}</td></tr>`).join('') : '<tr><td colspan="10" class="sub">No calls yet.</td></tr>'}
      </tbody></table></div></section>
    <p class="fine">Prices used (US$ per million tokens): ${Object.entries(D.prices).map(([m, p]) => `${esc(m)} ${p.in} in / ${p.out} out`).join(' · ')}. Check current prices before switching models.</p>`;
  bind();
}

let dashBound = false;
function bind() {
  $('toggle-ai').addEventListener('click', async () => { await api('/api/admin/settings', { ai_enabled: !D.aiEnabled }); load(); });
  $('limits').addEventListener('submit', async e => {
    e.preventDefault();
    await api('/api/admin/settings', { limits: { monthlyUsd: $('l-m').value, dailyUsd: $('l-d').value, perOnboardingUsd: $('l-o').value, maxInterviewTurns: $('l-t').value, maxFrameworkVersions: $('l-v').value } });
    load();
  });
  $('invite').addEventListener('submit', async e => { e.preventDefault(); try { await createInvite({ label: $('i-label').value, name: $('i-name').value, email: $('i-email').value, theme: $('i-theme').value, budget_usd: $('i-budget').value, expires_days: $('i-days').value }); } catch (err) { alert(err.message); } });
  // #dash stays in the page between renders, so its listeners are attached once only.
  if (dashBound) return;
  dashBound = true;
  $('dash').addEventListener('change', async e => {
    const s = e.target.closest('select[data-import]');
    if (!s) return;
    const note = s.value === 'declined' || s.value === 'done' ? (prompt('Optional note for this request') || '') : '';
    try { await api(`/api/admin/imports/${encodeURIComponent(s.dataset.import)}`, { status: s.value, note }); } catch (err) { alert(err.message); }
    load();
  });
  $('dash').addEventListener('click', async e => {
    const t = e.target.closest('button');
    if (!t) return;
    if (t.dataset.approve) await createInvite({ label: t.dataset.label, request_id: t.dataset.approve, expires_days: 30 });
    if (t.dataset.decline) { await api(`/api/admin/requests/${t.dataset.decline}/decline`, {}); load(); }
    if (t.dataset.revoke && confirm('Revoke this invite? Unused codes stop working.')) { await api(`/api/admin/invites/${encodeURIComponent(t.dataset.revoke)}/revoke`, {}); load(); }
    if (t.dataset.view) viewSession(t.dataset.view);
  });
}

async function createInvite(body) {
  const r = await api('/api/admin/invites', body);
  await load();
  const out = $('invite-out');
  out.hidden = false;
  const mailNote = r.email?.sent ? `<br><b>Emailed to ${esc(r.email.to)}.</b>` : r.email?.to ? `<br>Email was not sent (${esc(r.email.reason)}). Send the link yourself.` : '';
  out.innerHTML = `Invite created: <b class="mono">${esc(r.code)}</b><br>Link to send: <span class="mono" style="white-space:normal;overflow-wrap:anywhere">${esc(r.link)}</span>${mailNote}`;
  out.scrollIntoView({ block: 'center' });
}

async function viewSession(id) {
  const s = await api(`/api/admin/sessions/${encodeURIComponent(id)}`);
  $('dialog').innerHTML = `<h2>${esc(s.businessName || 'Onboarding')}</h2>
    <p class="sub">Status ${esc(s.status)} · ${s.answers} answers · AI cost ${usd(s.spentUsd)} over ${s.calls.length} calls</p>
    <h3 style="margin-top:14px">Business map</h3>
    <ul class="ticks">${s.sections.map(x => `<li><b>${esc(x.label)}</b> <span class="tag">${esc(x.status)}</span><br><span class="sub">${esc(x.summary || '–')}</span></li>`).join('')}</ul>
    <h3 style="margin-top:14px">Conversation</h3>
    <div class="thread">${s.messages.map(m => `<div class="say ${m.role === 'user' ? 'me' : 'ai'}">${esc(m.content)}</div>`).join('')}</div>
    ${s.framework ? `<h3 style="margin-top:14px">Framework v${s.framework.version}${s.framework.confirmed ? ' (confirmed)' : ''}</h3><pre style="white-space:pre-wrap;font-size:12px;background:var(--soft);padding:12px;border-radius:10px;overflow:auto">${esc(JSON.stringify(s.framework.data, null, 2))}</pre>` : ''}
    <div class="row" style="display:flex;gap:8px;flex-wrap:wrap;margin-top:14px"><button class="btn ghost" id="close" type="button">Close</button><button class="btn ghost" id="sdel" type="button">Delete this onboarding</button></div>`;
  $('overlay').hidden = false;
  $('close').onclick = () => { $('overlay').hidden = true; };
  $('sdel').onclick = async () => { if (confirm('Delete this onboarding and all its answers? Cost history is kept.')) { await api(`/api/admin/sessions/${encodeURIComponent(id)}`, {}, 'DELETE'); $('overlay').hidden = true; load(); } };
}
$('overlay').addEventListener('click', e => { if (e.target === $('overlay')) $('overlay').hidden = true; });

$('login-form').addEventListener('submit', async e => {
  e.preventDefault();
  try { await api('/api/admin/login', { password: $('pw').value }); $('pw').value = ''; load(); }
  catch (err) { $('login-err').textContent = err.message; $('login-err').hidden = false; }
});
$('logout').addEventListener('click', async () => { await api('/api/admin/logout', {}); location.reload(); });
load();
}
