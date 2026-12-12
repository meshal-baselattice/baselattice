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
               POST /api/pilot/member/logout
               POST /api/pilot/member/delete               leave the team and delete this sign-in */
import crypto from 'node:crypto';
import { config } from './config.js';
import * as store from './store.js';
import { fail } from './pilot.js';
import { validate } from './workspace.js';
import { readFile, teamNoteToRodo } from './assistant.js';

const COOKIE = 'bl_m';
const MEMBER_SESSION_MS = 30 * 864e5;
const INVITE_MS = 7 * 864e5;
const DAY = 864e5;
const NOTES_PER_DAY = 20, PHOTOS_PER_DAY = 5;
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

const conflict = async promise => { try { return await promise; } catch (err) { if (err instanceof store.WorkspaceConflict) fail(409, err.message); throw err; } };
const businessName = async pilot => clip((await store.wsProfile(pilot.id))?.companyName || pilot.businessName, 160);
const inviteState = inv => !inv ? 'invalid' : inv.used_at ? 'used' : inv.expires_at < new Date().toISOString() ? 'expired' : 'ok';

/* A valid code: its workspace, the invited member and the invitation row. */
async function lookUp(code) {
  const pointer = code ? await store.teamInviteByCode(code) : null;
  if (!pointer) return { state: 'invalid' };
  if (pointer.used_at) return { state: 'used' };
  const [session, pilot, row, member] = await Promise.all([store.getSession(pointer.session_id), store.getPilot(pointer.session_id), store.teamInviteRow(pointer.session_id, code), store.wsGet(pointer.session_id, 'member', pointer.member_id)]);
  if (!session || session.deleting || !pilot || !member || member.deleting) return { state: 'invalid' };
  return { state: inviteState(row), ownerId: pointer.session_id, pilot, member };
}

/* What a teammate sees. Tasks are copied field by field so nothing else of the owner's leaks. */
async function memberHome(pilot, member) {
  const [records, notes, business] = await Promise.all([store.wsList(pilot.id), store.teamNotes(pilot.id, { memberId: member.id, limit: 30 }), businessName(pilot)]);
  const projects = new Map(records.filter(r => r.type === 'project').map(p => [p.id, p.name]));
  const tasks = records.filter(r => r.type === 'task' && r.assigneeId === member.id && !r.deleting)
    .map(t => ({ id: t.id, type: 'task', revision: t.revision, title: t.title, status: t.status, priority: t.priority, due: t.due || null, notes: t.notes || '', assignee: member.name, assigneeId: member.id, project: t.project || null, projectName: (t.project && projects.get(t.project)) || null }));
  return {
    business, member: { id: member.id, name: member.name, role: member.role || null },
    tasks, workflow: pilot.workflow ? { name: pilot.workflow.name, why: pilot.workflow.why } : null,
    roles: (pilot.roles || []).map(r => ({ role: r.role, responsibilities: r.responsibilities })),
    notes: notes.map(n => ({ id: n.id, text: n.text, taskId: n.task_id || null, status: n.status, createdAt: n.created_at, hasPhoto: !!n.has_photo })),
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
      return { id: m.id, access: a?.status === 'joined' ? 'joined' : code ? 'invited' : 'none', inviteCode: code, joinedAt: a?.joined_at || null, lastSeenAt: a?.last_seen_at || null };
    });
    res.json({ members, notes: notes.map(n => ({ id: n.id, memberId: n.member_id, name: n.member_name, text: n.text, status: n.status, createdAt: n.created_at })) });
  }));

  app.post('/api/pilot/team/invites', needPilot, wrap(async (req, res) => {
    if (await limited(req, `team-invite:${req.pilot.id}`, 30, 3600e3)) fail(429, 'That is a lot of invitations in an hour. Please wait a little.');
    const memberId = clip(req.body?.memberId, 40);
    const member = memberId && await store.wsGet(req.pilot.id, 'member', memberId);
    if (!member || member.deleting) fail(404, 'That person is not in your team list. Reload and try again.');
    const { code, expiresAt } = await conflict(store.createTeamInvite(req.pilot.id, member.id, INVITE_MS));
    res.json({ code, url: `${baseUrl(req)}/join?code=${code}`, expiresAt, memberId: member.id });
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

  app.post('/api/pilot/member/logout', (req, res) => { res.clearCookie(COOKIE, cookieOpts); res.json({ ok: true }); });

  app.post('/api/pilot/member/delete', needMember, wrap(async (req, res) => {
    await store.endTeamAccess(req.team.pilot.id, req.team.member.id);
    res.clearCookie(COOKIE, cookieOpts);
    res.json({ ok: true });
  }));
}
