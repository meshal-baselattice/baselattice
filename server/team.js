/* PILOT module: teammates in the BaseLattice app.
   The owner invites a person already listed under Team (a member record). That person joins with a
   single-use code, sees only the tasks assigned to them, changes their status, and sends notes to Rodo.
   A teammate never sees money, customers, suppliers, contracts, the plan's details, other people's
   tasks or the owner's Rodo conversation.

   Addresses sit under /api/pilot/ so the front door already sends them to the pilot server:
     owner     GET  /api/pilot/team                       people, their app access, recent notes
               POST /api/pilot/team/invites                { memberId } → { code, url, expiresAt, memberId }
               POST /api/pilot/team/members/:id/revoke
     joining   GET  /api/pilot/team/join/check?code=       { state, business, name, role }
               POST /api/pilot/team/join                   { code, agree: true } → sets bl_m
     teammate  GET  /api/pilot/member                      their home
               POST /api/pilot/member/tasks/:id            { status, revision? }
               POST /api/pilot/member/notes                { text, taskId?, now?, file? }
               POST /api/pilot/member/standup              { date, done?, today?, stuck? } (one a day; again updates it)
               POST /api/pilot/member/logout
               POST /api/pilot/member/delete               leave the team and delete this sign-in */
import crypto from 'node:crypto';
import { config } from './config.js';
import * as store from './store.js';
import { fail } from './pilot.js';
import { validate, refsOf, MAX_PER_TYPE } from './workspace.js';
import { readFile, teamNoteToRodo } from './assistant.js';
import { hashPassword, checkPassword, ensurePilotLogin } from './pilot.js';
import { STAFF_ROLES, STAFF_COOKIE, STAFF_SESSION_MS, staffCookie } from './staff.js';
import { roleSummaries } from './made.js';

const COOKIE = 'bl_m';
const MEMBER_SESSION_MS = 30 * 864e5;
const INVITE_MS = 7 * 864e5;
const DAY = 864e5;
const NOTES_PER_DAY = 20, PHOTOS_PER_DAY = 5, STANDUPS_PER_DAY = 20;
const clip = (value, max) => String(value ?? '').trim().slice(0, max);
const firstName = name => clip(name, 60).split(/\s+/)[0] || '';
const codeOf = value => clip(value, 20).toUpperCase();

/* bl_m = <ownerId>.<memberId>.<gen>.<expiry>.<mac>. gen changes on every join and revoke. */
const signature = value => crypto.createHmac('sha256', config.sessionSecret).update(`member:${value}`).digest('base64url');
function signedCookie(ownerId, memberId, gen, expiresAt) { const value = `${ownerId}.${memberId}.${gen}.${expiresAt}`; return `${value}.${signature(value)}`; }
function readCookie(value) {
  if (typeof value !== 'string' || !/^[a-f0-9]{32}\.[A-Za-z0-9_-]{1,40}\.\d{1,9}\.\d{10,16}\.[A-Za-z0-9_-]{43}$/.test(value)) return null;
  const parts = value.split('.'), mac = parts.pop(), expected = signature(parts.join('.'));
  if (Number(parts[3]) <= Date.now() || !crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(expected))) return null;
  return { ownerId: parts[0], memberId: parts[1], gen: Number(parts[2]) };
}

/* The app's teammate on this request, for the workspace routes they may use (pilot.js needPilot, staff.js member). */
export async function memberFromCookie(value) {
  const auth = readCookie(value);
  if (!auth) return null;
  const [session, pilot, access, member] = await Promise.all([store.getSession(auth.ownerId), store.getPilot(auth.ownerId).catch(() => null), store.teamAccess(auth.ownerId, auth.memberId), store.wsGet(auth.ownerId, 'member', auth.memberId)]);
  if (!session || session.deleting || !pilot || access?.status !== 'joined' || access.gen !== auth.gen || !member || member.deleting) return null;
  return { ownerId: auth.ownerId, memberId: member.id, name: member.name, role: 'member', lastSeenAt: access.last_seen_at };
}

const conflict = async promise => { try { return await promise; } catch (err) { if (err instanceof store.WorkspaceConflict) fail(409, err.message); throw err; } };
const businessName = async pilot => clip((await store.wsProfile(pilot.id))?.companyName || pilot.businessName, 160);
const inviteState = inv => !inv ? 'invalid' : inv.used_at ? 'used' : inv.expires_at < new Date().toISOString() ? 'expired' : 'ok';
/* The sign-in roles as this workspace has them (B82). A new workspace (coreOnly) has only Rodo's modules, so each role
   names the modules it uses; an older one keeps its ready-made lists' words. */
async function rolesOf(pilotId, records = null) {
  const profile = await store.wsProfile(pilotId);
  if (!profile?.coreOnly) return STAFF_ROLES;
  const words = roleSummaries(records || await store.wsList(pilotId));
  return Object.fromEntries(Object.entries(STAFF_ROLES).map(([k, r]) => [k, { ...r, summary: words[k] || r.summary }]));
}

/* A valid code: its workspace, the invited member and the invitation row. */
async function lookUp(code) {
  const pointer = code ? await store.teamInviteByCode(code) : null;
  if (!pointer) return { state: 'invalid' };
  if (pointer.used_at) return { state: 'used' };
  const [session, pilot, row, member] = await Promise.all([store.getSession(pointer.session_id), store.getPilot(pointer.session_id), store.teamInviteRow(pointer.session_id, code), store.wsGet(pointer.session_id, 'member', pointer.member_id)]);
  if (!session || session.deleting || !pilot || !member || member.deleting) return { state: 'invalid' };
  return { state: inviteState(row), ownerId: pointer.session_id, pilot, member };
}

/* A stand-up as the apps read it. */
const standupOut = r => ({ id: r.id, revision: r.revision, date: r.date, done: r.done || '', today: r.today || '', stuck: r.stuck || '', name: r.name || null, memberId: r.memberId || null, updatedAt: r.updated_at || r.created_at || null });
/* The phone's own date (the business's day, not the server's): at most a day either side of now. */
const nearToday = date => typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) && Math.abs(Date.parse(`${date}T12:00:00Z`) - Date.now()) <= 1.6 * DAY;

/* What a teammate sees. Tasks are copied field by field so nothing else of the owner's leaks. */
async function memberHome(pilot, member) {
  const [records, notes, business, profile] = await Promise.all([store.wsList(pilot.id), store.teamNotes(pilot.id, { memberId: member.id, limit: 30 }), businessName(pilot), store.wsProfile(pilot.id).catch(() => null)]);
  const projects = new Map(records.filter(r => r.type === 'project').map(p => [p.id, p.name]));
  const tasks = records.filter(r => r.type === 'task' && r.assigneeId === member.id && !r.deleting)
    .map(t => ({ id: t.id, type: 'task', revision: t.revision, title: t.title, status: t.status, priority: t.priority, due: t.due || null, notes: t.notes || '', assignee: member.name, assigneeId: member.id, project: t.project || null, projectName: (t.project && projects.get(t.project)) || null }));
  return {
    business, member: { id: member.id, name: member.name, role: member.role || null },
    // For Rodo's modules in the app: money shown in the workspace currency.
    currency: profile?.currency || null,
    tasks, workflow: pilot.workflow ? { name: pilot.workflow.name, why: pilot.workflow.why } : null,
    roles: (pilot.roles || []).map(r => ({ role: r.role, responsibilities: r.responsibilities })),
    notes: notes.map(n => ({ id: n.id, text: n.text, taskId: n.task_id || null, status: n.status, createdAt: n.created_at, hasPhoto: !!n.has_photo })),
    // Their own last week of stand-ups; the app shows today's (by the phone's date).
    standups: records.filter(r => r.type === 'standup' && !r.deleting && r.memberId === member.id).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 7).map(standupOut),
  };
}

export function installTeamRoutes({ app, wrap, needPilot, limited, cookieOpts, baseUrl }) {
  const needMember = wrap(async (req, res, next) => {
    const auth = readCookie(req.cookies[COOKIE]);
    const signedOut = () => res.status(401).json({ error: 'Your sign-in has ended. Ask your manager for a new invitation code.' });
    if (!auth) return signedOut();
    const [session, pilot, access, member] = await Promise.all([store.getSession(auth.ownerId), store.getPilot(auth.ownerId).catch(() => null), store.teamAccess(auth.ownerId, auth.memberId), store.wsGet(auth.ownerId, 'member', auth.memberId)]);
    if (!session || session.deleting || !pilot || access?.status !== 'joined' || access.gen !== auth.gen || !member || member.deleting) { res.clearCookie(COOKIE, cookieOpts); return signedOut(); }
    if (!access.last_seen_at || Date.now() - Date.parse(access.last_seen_at) > 3600e3) await store.touchTeamAccess(pilot.id, member.id);
    req.team = { pilot, member, access };
    next();
  });

  /* ---------- owner ---------- */
  app.get('/api/pilot/team', needPilot, wrap(async (req, res) => {
    const [records, access, invites, notes] = await Promise.all([store.wsList(req.pilot.id), store.teamAccessList(req.pilot.id), store.teamInvites(req.pilot.id), store.teamNotes(req.pilot.id, { limit: 50 })]);
    const byMember = new Map(access.map(a => [a.member_id, a]));
    const open = new Map(invites.filter(i => inviteState(i) === 'ok').map(i => [i.code, i]));
    const members = records.filter(r => r.type === 'member' && !r.deleting).map(m => {
      const a = byMember.get(m.id), code = a?.invite_code && open.has(a.invite_code) ? a.invite_code : null;
      return { id: m.id, access: a?.status === 'joined' ? 'joined' : code ? 'invited' : 'none', inviteCode: code, joinedAt: a?.joined_at || null, lastSeenAt: a?.last_seen_at || null,
        staffRole: STAFF_ROLES[a?.staff_role] ? a.staff_role : null, staffEmail: a?.staff_role && a?.hash ? a.email || null : null, inviteExpiresAt: code ? open.get(code).expires_at : null };
    });
    res.json({ members, roles: await rolesOf(req.pilot.id, records), notes: notes.map(n => ({ id: n.id, memberId: n.member_id, name: n.member_name, text: n.text, status: n.status, createdAt: n.created_at })) });
  }));

  app.post('/api/pilot/team/invites', needPilot, wrap(async (req, res) => {
    if (await limited(req, `team-invite:${req.pilot.id}`, 30, 3600e3)) fail(429, 'That is a lot of invitations in an hour. Please wait a little.');
    const memberId = clip(req.body?.memberId, 40);
    const member = memberId && await store.wsGet(req.pilot.id, 'member', memberId);
    if (!member || member.deleting) fail(404, 'That person is not in your team list. Reload and try again.');
    const role = req.body?.role;
    if (role !== undefined && !STAFF_ROLES[role]) fail(400, 'Choose Sales, Store or Accounts.');
    const { code, expiresAt } = await conflict(store.createTeamInvite(req.pilot.id, member.id, INVITE_MS));
    // A staff invitation opens the business's own sign-in address; a plain one is for the iPhone app.
    if (role) {
      await store.setTeamAccessFields(req.pilot.id, member.id, { staff_role: role });
      const { slug } = await ensurePilotLogin(req.pilot);
      return res.json({ code, url: `${baseUrl(req)}/pilot/${slug}?join=${code}`, expiresAt, memberId: member.id, role });
    }
    res.json({ code, url: `${baseUrl(req)}/join?code=${code}`, expiresAt, memberId: member.id });
  }));

  // Change a staff member's role. Takes effect on their next request.
  app.post('/api/pilot/team/members/:memberId/role', needPilot, wrap(async (req, res) => {
    const role = req.body?.role;
    if (!STAFF_ROLES[role]) fail(400, 'Choose Sales, Store or Accounts.');
    const saved = await store.setTeamAccessFields(req.pilot.id, clip(req.params.memberId, 40), { staff_role: role });
    if (!saved) fail(404, 'This person has no access yet. Invite them first.');
    res.json({ ok: true, role });
  }));

  app.post('/api/pilot/team/members/:memberId/revoke', needPilot, wrap(async (req, res) => {
    await store.endTeamAccess(req.pilot.id, clip(req.params.memberId, 40));
    res.json({ ok: true });
  }));

  /* ---------- joining ---------- */
  app.get('/api/pilot/team/join/check', wrap(async (req, res) => {
    if (await limited(req, 'team-code-check', 20, 600e3)) fail(429, 'Too many attempts. Please wait a few minutes.');
    const found = await lookUp(codeOf(req.query?.code));
    if (found.state !== 'ok') return res.json({ state: found.state });
    res.json({ state: 'ok', business: await businessName(found.pilot), name: firstName(found.member.name), role: clip(found.member.role, 120) || null });
  }));

  app.post('/api/pilot/team/join', wrap(async (req, res) => {
    if (await limited(req, 'team-code', 10, 600e3)) fail(429, 'Too many attempts. Please wait a few minutes.');
    if (req.body?.agree !== true) fail(400, 'Please agree to the privacy notice to join.');
    const code = codeOf(req.body?.code);
    const found = await lookUp(code);
    const problem = { invalid: 'We could not find that code. Check it with your manager.', used: 'This code has already been used. Ask your manager for a new one.', expired: 'This code has expired. Ask your manager for a new one.' };
    if (found.state !== 'ok') fail(400, problem[found.state]);
    const gen = await conflict(store.joinTeam(found.ownerId, found.member.id, code));
    if (!gen) fail(400, problem.used);
    const expiresAt = Date.now() + MEMBER_SESSION_MS;
    res.cookie(COOKIE, signedCookie(found.ownerId, found.member.id, gen, expiresAt), { ...cookieOpts, maxAge: MEMBER_SESSION_MS });
    res.json(await memberHome(found.pilot, found.member));
  }));

  /* ---------- staff: join with the code once, choose email and password ---------- */
  const staffLookUp = async code => {
    const found = await lookUp(code);
    if (found.state !== 'ok') return found;
    const access = await store.teamAccess(found.ownerId, found.member.id);
    return STAFF_ROLES[access?.staff_role] ? { ...found, role: access.staff_role } : { state: 'invalid' };
  };
  app.get('/api/pilot/staff/join/check', wrap(async (req, res) => {
    if (await limited(req, 'team-code-check', 20, 600e3)) fail(429, 'Too many attempts. Please wait a few minutes.');
    const found = await staffLookUp(codeOf(req.query?.code));
    if (found.state !== 'ok') return res.json({ state: found.state });
    res.json({ state: 'ok', business: await businessName(found.pilot), name: firstName(found.member.name), role: found.role, roleLabel: STAFF_ROLES[found.role].label, roleSummary: (await rolesOf(found.ownerId))[found.role].summary });
  }));
  app.post('/api/pilot/staff/join', wrap(async (req, res) => {
    if (await limited(req, 'team-code', 10, 600e3)) fail(429, 'Too many attempts. Please wait a few minutes.');
    if (req.body?.agree !== true) fail(400, 'Please agree to the privacy notice to join.');
    const email = clip(req.body?.email, 200).toLowerCase(), password = req.body?.password;
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) fail(400, 'Enter the email you will sign in with.');
    if (typeof password !== 'string' || password.length < 10 || password.length > 200) fail(400, 'Use a password of at least 10 characters.');
    if (/^(.)\1+$/.test(password) || /^(?:0123456789|1234567890|password\d*|qwertyuiop)$/i.test(password)) fail(400, 'That password is too easy to guess. Try a short phrase you will remember.');
    const code = codeOf(req.body?.code), found = await staffLookUp(code);
    const problem = { invalid: 'We could not find that invitation. Check it with the owner.', used: 'This invitation has already been used. Ask the owner for a new one.', expired: 'This invitation has expired. Ask the owner for a new one.' };
    if (found.state !== 'ok') fail(400, problem[found.state]);
    const [ownerLogin, everyone] = await Promise.all([store.getPilotLogin(found.ownerId), store.teamAccessList(found.ownerId)]);
    if (ownerLogin?.email === email || found.pilot.ownerEmail === email || everyone.some(a => a.member_id !== found.member.id && a.email === email && a.staff_role)) fail(409, 'Someone in this business already signs in with that email. Use your own email.');
    const hash = await hashPassword(password);
    const gen = await conflict(store.joinTeam(found.ownerId, found.member.id, code));
    if (!gen) fail(400, problem.used);
    await store.setTeamAccessFields(found.ownerId, found.member.id, { email, hash, password_set_at: new Date().toISOString(), last_signed_in_at: new Date().toISOString() });
    const expiresAt = Date.now() + STAFF_SESSION_MS;
    res.clearCookie('bl_p', cookieOpts);
    res.cookie(STAFF_COOKIE, staffCookie(found.ownerId, found.member.id, gen, expiresAt), { ...cookieOpts, maxAge: STAFF_SESSION_MS });
    res.json({ ok: true, role: found.role });
  }));
  // Signed-in staff: who they are, and changing their own password.
  app.get('/api/pilot/staff/me', needPilot, wrap(async (req, res) => {
    if (!req.staff) return res.json({ staff: null });
    res.json({ staff: { name: req.staff.name, role: req.staff.role, roleLabel: STAFF_ROLES[req.staff.role].label, roleSummary: (await rolesOf(req.pilot.id))[req.staff.role].summary, email: req.staff.email } });
  }));
  app.post('/api/pilot/staff/password', needPilot, wrap(async (req, res) => {
    if (!req.staff) fail(400, 'Owners change their password in Settings.');
    if (await limited(req, `staff-password:${req.staff.memberId}`, 10, 3600e3)) fail(429, 'Too many changes. Please try again later.');
    const access = await store.teamAccess(req.pilot.id, req.staff.memberId);
    if (!(await checkPassword(String(req.body?.current || '').slice(0, 200), access?.hash))) fail(400, 'Your current password is not right.');
    const password = req.body?.password;
    if (typeof password !== 'string' || password.length < 10 || password.length > 200) fail(400, 'Use a password of at least 10 characters.');
    await store.setTeamAccessFields(req.pilot.id, req.staff.memberId, { hash: await hashPassword(password), password_set_at: new Date().toISOString() });
    res.json({ ok: true });
  }));

  /* ---------- teammate ---------- */
  app.get('/api/pilot/member', needMember, wrap(async (req, res) => res.json(await memberHome(req.team.pilot, req.team.member))));

  app.post('/api/pilot/member/tasks/:taskId', needMember, wrap(async (req, res) => {
    const { pilot, member } = req.team;
    const body = req.body || {};
    if (Object.keys(body).some(k => !['status', 'revision'].includes(k))) fail(400, 'Only the task status can be changed here.');
    const task = await store.wsGet(pilot.id, 'task', clip(req.params.taskId, 40));
    if (!task || task.deleting || task.assigneeId !== member.id) fail(404, 'That task is not assigned to you. Pull down to refresh.');
    if (typeof body.status !== 'string') fail(400, 'Choose a status for this task.');
    const data = validate('task', { status: body.status }, { partial: true });
    if (body.revision !== undefined && !Number.isInteger(body.revision)) fail(400, 'Reload your tasks and try again.');
    // Without a revision from the app, the one just read is used: the write still fails if the task changed since.
    await conflict(store.wsUpdate(pilot.id, 'task', task.id, data, body.revision ?? task.revision));
    res.json({ ok: true });
  }));

  app.post('/api/pilot/member/notes', needMember, wrap(async (req, res) => {
    const { pilot, member } = req.team;
    const file = readFile(req.body?.file);
    if (file && file.kind !== 'image') fail(400, 'Attach a photo.');
    const text = clip(req.body?.text, 2000);
    if (!text && !file) fail(400, 'Write a note first.');
    const taskId = req.body?.taskId === undefined || req.body?.taskId === null ? null : clip(req.body.taskId, 40);
    const task = taskId ? await store.wsGet(pilot.id, 'task', taskId) : null;
    if (taskId && (!task || task.assigneeId !== member.id)) fail(404, 'That task is not assigned to you. Pull down to refresh.');
    if (!(await store.rateLimit(`team-note:${pilot.id}:${member.id}`, NOTES_PER_DAY, DAY))) fail(429, 'You’ve sent a lot of notes today. Please tell your manager directly, or try again tomorrow.');
    if (file && !(await store.rateLimit(`team-photo:${pilot.id}:${member.id}`, PHOTOS_PER_DAY, DAY))) fail(429, 'You’ve sent the most photos for today. Send the note without a photo, or try again tomorrow.');
    const now = typeof req.body?.now === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(req.body.now) ? req.body.now : null;
    const note = await conflict(store.addTeamNote(pilot.id, { member_id: member.id, member_name: clip(member.name, 120), member_role: clip(member.role, 120) || null, text, task_id: task?.id || null, task_title: task ? clip(task.title, 300) : null, has_photo: !!file }));
    const status = await teamNoteToRodo(pilot, note, file, now);
    res.json({ note: { id: note.id, text: note.text, taskId: note.task_id, status, createdAt: note.created_at, hasPhoto: !!file } });
  }));

  // The daily stand-up: done, today, anything stuck. A second one the same day updates the first.
  app.post('/api/pilot/member/standup', needMember, wrap(async (req, res) => {
    const { pilot, member } = req.team;
    const body = req.body || {};
    if (Object.keys(body).some(k => !['date', 'done', 'today', 'stuck'].includes(k))) fail(400, 'Only the stand-up can be sent here.');
    if (!nearToday(body.date)) fail(400, 'Check the date on your phone, then try again.');
    const fields = { done: clip(body.done, 1000), today: clip(body.today, 1000), stuck: clip(body.stuck, 1000) };
    if (!fields.done && !fields.today && !fields.stuck) fail(400, 'Write at least one line.');
    if (!(await store.rateLimit(`team-standup:${pilot.id}:${member.id}`, STANDUPS_PER_DAY, DAY))) fail(429, 'That is a lot of changes today. Please try again tomorrow.');
    const records = await store.wsList(pilot.id);
    const mine = records.find(r => r.type === 'standup' && !r.deleting && r.memberId === member.id && r.date === body.date);
    const data = validate('standup', { ...fields, date: body.date, name: clip(member.name, 120), memberId: member.id }, { refs: refsOf(records) });
    if (!mine && records.filter(r => r.type === 'standup').length >= MAX_PER_TYPE) fail(409, 'The stand-up history is full. Ask your manager to contact BaseLattice.');
    const rec = mine ? await conflict(store.wsUpdate(pilot.id, 'standup', mine.id, data, mine.revision)) : await conflict(store.wsCreate(pilot.id, { type: 'standup', ...data }));
    res.json({ standup: standupOut(rec) });
  }));

  app.post('/api/pilot/member/logout', (req, res) => { res.clearCookie(COOKIE, cookieOpts); res.json({ ok: true }); });

  app.post('/api/pilot/member/delete', needMember, wrap(async (req, res) => {
    await store.endTeamAccess(req.team.pilot.id, req.team.member.id);
    res.clearCookie(COOKIE, cookieOpts);
    res.json({ ok: true });
  }));
}
