/* PILOT module: a way out of every dead end (23 Dec 2026).

   When a module is not what the owner needs, Rodo cannot build something, a page fails, or a teammate
   is refused or cannot sign in, the person is never stuck:
   - The owner tells the team. That is a change request of kind "help" (workspace.js), so it reaches
     admin, the admin Home feed and BL Admin push alerts like any request. The page, the module and
     its version, the error and the last chat messages are attached, so nobody explains twice. The
     owner follows it in Messages: Received, Looking at it, Being fixed, Fixed.
   - A teammate asks the owner first (an "ask", A#ASK#<seq>): let me in, reset my sign-in, this is
     not right. The owner sees it in Messages with a one-tap way to fix it. Asks the owner leaves open
     for a day go to the team on their own, the next time anyone in the workspace opens Messages.
   - After a module is used, the owner says whether it works (A#RATE#<key>). "No" goes to Rodo, who
     asks one question and changes it; a second "No" goes to the team.
   Asking for help never uses Rodo credits. */
import * as store from './store.js';
import { notifyChangeRequest, crRef } from './journey.js';
import { fail } from './pilot.js';
import { moduleRec } from './made.js';

const clip = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const block = (v, n) => String(v ?? '').replace(/\r/g, '').trim().slice(0, n);
const DAY = 864e5;
const ABOUT = { module: 'A module is not right', error: 'Something went wrong', access: 'Access to a page', signin: 'Cannot sign in', other: 'Something else' };
export const HELP_STATUS = { recorded: 'Received', reviewing: 'Looking at it', accepted: 'Being fixed', live: 'Fixed', declined: 'Answered' };

const firstName = s => clip(s, 60).split(' ')[0] || '';
const pageOf = p => p && typeof p === 'object' ? { route: clip(p.route, 60), label: clip(p.label, 80) } : null;

async function moduleOf(pilotId, key) {
  if (!key) return null;
  const m = moduleRec(await store.wsList(pilotId), key); // the module in use, not a removed copy (B121)
  return m ? { key: m.key, name: m.spec?.name || m.key, version: m.version || 1 } : null;
}

/* The help request the team sees: what the person said, then everything around it. */
async function teamRequest(pilot, { about, text, who, page, module, error, ref, chat, id }) {
  const mod = module && await moduleOf(pilot.id, module);
  const lines = [
    clip(text, 800) || ABOUT[about] || ABOUT.other,
    '',
    `Who: ${who}`,
    page?.label || page?.route ? `Page: ${page.label || page.route}${page.route ? ` (#${page.route})` : ''}` : '',
    mod ? `Module: ${mod.name}, version ${mod.version}` : '',
    error ? `Error: ${clip(error, 300)}${ref ? ` (ref ${clip(ref, 20)})` : ''}` : '',
  ].filter((l, i) => l || i === 1);
  if (chat) {
    const recent = (await store.assistantMessages(pilot.id, 40).catch(() => [])).filter(m => typeof m.content === 'string').slice(-6);
    if (recent.length) lines.push('', 'Last messages with BaseLattice:', ...recent.map(m => `${m.role === 'user' ? 'Owner' : 'BaseLattice'}: ${clip(m.content, 220)}`));
  }
  const title = `${ABOUT[about] || ABOUT.other}${mod ? `: ${mod.name}` : ''}${text ? ` (${clip(text, 70)})` : ''}`;
  const record = await store.wsCreate(pilot.id, { ...(id && { id }), type: 'change_request', title: clip(title, 200), details: block(lines.join('\n'), 2000), module: mod?.key || '', kind: 'help', status: 'recorded', source: 'help' });
  await notifyChangeRequest(pilot, record);
  return record;
}

/* Asks the owner left for a day go to the team. Lazy: run whenever Messages is read. */
async function escalate(pilot, owner) {
  const asks = await store.teamAsks(pilot.id);
  for (const a of asks.filter(a => a.state === 'open' && Date.now() - Date.parse(a.created_at) > DAY)) {
    const rec = await teamRequest(pilot, { about: a.about, text: `${a.name || 'A teammate'}: ${a.text || ABOUT[a.about] || ''}. The owner did not answer within a day.`, who: `${a.name || 'A teammate'} (teammate)`, page: a.page, module: a.module, id: `help-ask-${a.id}`.slice(0, 40) })
      .catch(async e => (e instanceof store.WorkspaceConflict ? store.wsGet(pilot.id, 'change_request', `help-ask-${a.id}`.slice(0, 40)) : Promise.reject(e)));
    await store.setTeamAsk(pilot.id, a.id, { state: 'team', request: rec?.id || '' });
  }
  return owner;
}

const requestView = r => ({ id: r.id, ref: crRef(r.id), title: r.title, status: r.status || 'recorded', label: HELP_STATUS[r.status || 'recorded'] || 'Received', reply: r.estimate || '', at: r.updated_at || r.created_at });
const askView = a => ({ id: a.id, about: a.about, name: a.name || '', text: a.text || '', page: a.page || null, state: a.state, at: a.created_at, member: a.member_id || '' });

export async function helpView(req) {
  await escalate(req.pilot);
  const [records, asks] = await Promise.all([store.wsList(req.pilot.id), store.teamAsks(req.pilot.id)]);
  const ownerFirst = firstName(req.pilotOwner?.owner_name) || 'the owner';
  if (req.staff) return { ownerFirst, asks: asks.filter(a => a.member_id === req.staff.memberId).slice(0, 10).map(askView), requests: [] };
  return {
    ownerFirst,
    requests: records.filter(r => r.type === 'change_request' && r.kind === 'help' && !r.deleting).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at))).slice(0, 20).map(requestView),
    asks: asks.filter(a => a.state === 'open').map(askView),
    verdicts: Object.fromEntries((await store.moduleVerdicts(req.pilot.id)).map(v => [v.key, { good: v.good ?? null, no: v.no || 0 }])),
  };
}

export function installHelpRoutes({ app, wrap, needPilot, limited }) {
  app.get('/api/ws/help', needPilot, wrap(async (req, res) => res.json(await helpView(req))));

  // Tell the team (owner), or ask the owner (teammate).
  app.post('/api/ws/help', needPilot, wrap(async (req, res) => {
    if (await limited(req, `help:${req.pilot.id}:${req.staff?.memberId || 'owner'}`, 12, 3600e3)) fail(429, 'You have sent a lot of requests just now. The team has them; please wait a little.');
    const b = req.body || {};
    const about = Object.hasOwn(ABOUT, b.about) ? b.about : 'other';
    const text = clip(b.text, 800), page = pageOf(b.page), module = clip(b.module, 60), error = clip(b.error, 300), ref = clip(b.ref, 20);
    if (req.staff) {
      const open = (await store.teamAsks(req.pilot.id)).find(a => a.member_id === req.staff.memberId && a.state === 'open' && a.about === about && (a.page?.route || '') === (page?.route || ''));
      if (!open) await store.addTeamAsk(req.pilot.id, { about, text, page, module, error, member_id: req.staff.memberId, name: clip(req.staff.name, 80), role: req.staff.role });
      return res.json({ sent: 'owner', ...(await helpView(req)) });
    }
    const record = await teamRequest(req.pilot, { about, text, who: 'The owner', page, module, error, ref, chat: b.chat !== false });
    res.json({ sent: 'team', request: requestView(record), ...(await helpView(req)) });
  }));

  // The owner answers a teammate's ask: done (fixed it), or pass it to the team.
  app.post('/api/ws/help/ask/:id', needPilot, wrap(async (req, res) => {
    if (req.staff) fail(403, 'Only the owner can answer this.');
    const id = clip(req.params.id, 40), ask = (await store.teamAsks(req.pilot.id)).find(a => a.id === id);
    if (!ask) fail(404, 'That ask is not there any more.');
    if (req.body?.do === 'team' && ask.state === 'open') {
      const rec = await teamRequest(req.pilot, { about: ask.about, text: `${ask.name || 'A teammate'}: ${ask.text || ABOUT[ask.about]}`, who: `${ask.name || 'A teammate'} (teammate), passed on by the owner`, page: ask.page, module: ask.module });
      await store.setTeamAsk(req.pilot.id, id, { state: 'team', request: rec.id });
    } else await store.setTeamAsk(req.pilot.id, id, { state: 'done' });
    res.json(await helpView(req));
  }));

  // Does this module work the way you need? A second "no" in a row goes to the team.
  app.post('/api/ws/help/verdict/:key', needPilot, wrap(async (req, res) => {
    if (req.staff) fail(403, 'Only the owner can do this.');
    const key = clip(req.params.key, 60), mod = await moduleOf(req.pilot.id, key);
    if (!mod) fail(404, 'That module is not there any more.');
    const good = req.body?.good === true, before = (await store.moduleVerdicts(req.pilot.id)).find(v => v.key === key);
    const no = good ? 0 : (before?.no || 0) + 1;
    await store.setModuleVerdict(req.pilot.id, key, { good, no, version: mod.version });
    let request = null;
    if (!good && no >= 2) request = requestView(await teamRequest(req.pilot, { about: 'module', text: clip(req.body?.text, 600) || `${mod.name} still does not work the way the owner needs, after BaseLattice changed it.`, who: 'The owner', module: key, chat: true }));
    res.json({ good, no, toTeam: !!request, request });
  }));

  // Before sign-in: a teammate who cannot get in asks the owner. Same answer whether or not the email is known.
  app.post('/api/pilot/help/signin', wrap(async (req, res) => {
    if (await limited(req, 'help-signin', 5, 3600e3)) fail(429, 'Too many attempts. Please wait a while.');
    const slug = typeof req.body?.slug === 'string' && /^[a-z0-9-]{3,44}$/.test(req.body.slug) ? req.body.slug : '';
    const email = clip(req.body?.email, 200).toLowerCase();
    const id = slug && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) ? await store.pilotIdForSlug(slug).catch(() => null) : null;
    const access = id ? (await store.teamAccessList(id)).find(a => a.staff_role && a.email === email) : null;
    if (access) {
      const open = (await store.teamAsks(id)).find(a => a.member_id === access.member_id && a.about === 'signin' && a.state === 'open');
      const member = !open && (await store.wsList(id)).find(r => r.type === 'member' && r.id === access.member_id);
      if (!open) await store.addTeamAsk(id, { about: 'signin', text: 'cannot sign in and asks for a new invitation', member_id: access.member_id, name: clip(member?.name || email, 80), role: access.staff_role });
    }
    res.json({ ok: true, message: 'If you are on the team, the owner now has your message. They can send you a new invitation from People & roles.' });
  }));
}
