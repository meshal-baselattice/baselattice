/* PILOT module: staff who work in the business workspace with a fixed role (decided 13 Dec 2026).
   The owner invites a person from People & roles and picks Sales, Store or Accounts. The person opens
   the business address with the one-time code, sets their own email and password, and from then on
   signs in like the owner. They see the same workspace, trimmed to their role. Every request is
   checked here on the server: the menu only hides what these rules already refuse.

   Session: cookie bl_st = <ownerId>.<memberId>.<gen>.<expiry>.<mac>. The owner removing the person
   deletes their access row, which ends every session at once.

   Rodo for staff comes in a later step (it needs a chat per person); until then the assistant
   routes are owner-only. */
import crypto from 'node:crypto';
import { config } from './config.js';
import * as store from './store.js';

export const STAFF_COOKIE = 'bl_st';
export const STAFF_SESSION_MS = 30 * 864e5;

export const STAFF_ROLES = {
  sales: { label: 'Sales', summary: 'Customers, bids, sales orders, invoices and consignment. No cost prices, profit or supplier bills.' },
  store: { label: 'Store', summary: 'Products, categories, stock counts, suppliers and purchase orders. No prices or money.' },
  accounts: { label: 'Accounts', summary: 'Invoices, payments received, supplier bills, expenses and reports. No settings or team.' },
  /* A new workspace (profile.coreOnly) has no ready-made lists, so Sales, Store and Accounts would all mean the
     same thing there and their summaries named lists it doesn't have (case 02, rows 31, 95-97). */
  team: { label: 'Teammate', summary: 'Sees, adds and changes records in the lists Rodo made for your business, except figures and lists you keep to yourself, and their own tasks. No settings, team or sign-ins.' },
};
const OLD_ROLES = ['sales', 'store', 'accounts'];
/* The roles the owner may pick: Teammate in a new workspace, the three retail roles in an older one. A role
   already given stays valid in both, so nobody is signed out when a workspace changes. */
/* What the person is called on their join page and in their workspace: for a Teammate, their own role from People
   ("Site engineer", without a head count like "× 3"); otherwise the access role (case 02, row 96). */
export const roleLabelOf = (role, member) => (role === 'team' && String(member?.role || member?.title || '').replace(/\s*[×x]\s*\d+$/u, '').trim().slice(0, 60)) || STAFF_ROLES[role]?.label || '';
export const rolesFor = profile => Object.fromEntries(Object.entries(STAFF_ROLES).filter(([k]) => (profile?.coreOnly === true ? k === 'team' : OLD_ROLES.includes(k))));
export const chooseRolesText = profile => `Choose ${Object.values(rolesFor(profile)).map(r => r.label).join(', ').replace(/, ([^,]*)$/, ' or $1')}.`;

/* What each role may read. member is always shown as name and role only, so tasks show who does them.
   made: the records of the modules Rodo made (made.js). Every role may read, add and edit them (23 Dec 2026):
   in a new workspace they are the whole business, so a teammate without them could do nothing. */
const SEE = {
  sales: ['made', 'customer', 'product', 'category', 'price_list', 'invoice', 'quote', 'consignment', 'credit_note', 'sales_order', 'receipt', 'reminder', 'task'],
  store: ['made', 'product', 'category', 'supplier', 'purchase_order', 'reminder', 'task'],
  member: ['made', 'task'],
  team: ['made', 'reminder', 'task'],
  accounts: ['made', 'customer', 'supplier', 'product', 'category', 'price_list', 'invoice', 'bill', 'entry', 'receipt', 'credit_note', 'quote', 'consignment', 'sales_order', 'purchase_order', 'contract', 'reminder', 'task'],
};
/* Record types each role may add or change through /api/ws/r. Tasks: only the status of their own. */
const EDIT = {
  member: [],
  team: ['reminder'],
  sales: ['customer', 'sales_order', 'reminder'],
  store: ['product', 'category', 'supplier', 'purchase_order', 'reminder'],
  accounts: ['invoice', 'bill', 'entry', 'receipt', 'customer', 'supplier', 'reminder'],
};
const DELETE = { sales: ['reminder'], store: ['reminder'], accounts: ['reminder'], team: ['reminder'], member: [] };
/* Fields a role never receives. Line prices and costs sit inside lines. */
const HIDE = {
  sales: { product: ['cost'], invoice: ['line:cost'], credit_note: ['line:cost'], consignment: ['line:cost'] },
  store: { product: ['price', 'cost', 'retail_price'], purchase_order: ['amount'] },
  accounts: {},
  team: {},
  member: {},
};
/* Other routes, by role. Exact paths or prefixes ending in /. */
/* member: a teammate in the iPhone app (team.js, cookie bl_m). Their tasks and notes have their own routes;
   here they get only Rodo's modules (MADE below), as every staff role does. Not a role the owner picks. */
const ROUTES = {
  member: [],
  team: [],
  sales: ['POST /api/ws/wholesale/invoices', 'POST /api/ws/wholesale/invoices/:id/credit', 'POST /api/ws/wholesale/consignments', 'POST /api/ws/wholesale/consignments/:id/settle', 'POST /api/ws/wholesale/quotes'],
  store: ['POST /api/ws/wholesale/stock'],
  accounts: ['POST /api/ws/wholesale/invoices', 'POST /api/ws/wholesale/invoices/:id/credit', 'POST /api/ws/wholesale/invoices/:id/cancel', 'POST /api/ws/wholesale/receive', 'POST /api/ws/payments/:type', 'POST /api/ws/payments/:type/:id'],
};
const HELP = ['GET /api/ws/help', 'POST /api/ws/help', 'GET /api/ws/team-rodo', 'POST /api/ws/team-rodo', 'POST /api/ws/team-rodo/mark'];
const COMMON = [...HELP, 'GET /api/ws', 'GET /api/pilot', 'GET /api/pilot/staff/me', 'POST /api/pilot/staff/password', 'POST /api/pilot/logout'];
/* Rodo's modules, for every role: read the modules and their records, add and edit records (with their photos,
   files and notes) and start an empty module fresh. Deleting records, changing modules, imports and Rodo's own
   tools stay with the owner (made.js and delivery.js check the details). */
const MADE = ['GET /api/ws/made', 'POST /api/ws/made/r', 'POST /api/ws/made/r/:id', 'GET /api/ws/made/r/:id/story', 'POST /api/ws/made/r/:id/note',
  'POST /api/ws/made/r/:id/note/:id/delete', 'POST /api/ws/made/compute', 'POST /api/ws/made/image', 'POST /api/ws/made/file', 'GET /api/ws/made/image/:id',
  'GET /api/ws/made/file/:id', 'POST /api/ws/data/setup/:key'];

const match = (pattern, method, path) => {
  const [m, p] = pattern.split(' ');
  if (m !== method) return false;
  const a = p.split('/'), b = path.split('/');
  return a.length === b.length && a.every((seg, i) => seg.startsWith(':') ? /^[A-Za-z0-9_-]{1,80}$/.test(b[i]) : seg === b[i]);
};

/* null = allowed; otherwise the reason shown. Record routes also need the record (checked by the caller). */
export const staffEditable = role => [...(EDIT[role] || [])];

export function staffRouteCheck(role, method, path) {
  if (!STAFF_ROLES[role] && role !== 'member') return 'Your access has ended. Ask the owner to invite you again.';
  if (role === 'member') return [...MADE, ...HELP].some(p => match(p, method, path)) ? null : 'This part of the workspace is for the owner.';
  if (COMMON.some(p => match(p, method, path)) || MADE.some(p => match(p, method, path)) || ROUTES[role].some(p => match(p, method, path))) return null;
  const rec = path.match(/^\/api\/ws\/r\/([a-z_]+)(?:\/([A-Za-z0-9_-]{1,80}))?(\/delete)?$/);
  if (rec && method === 'POST') {
    const [, type, id, del] = rec;
    if (del) return DELETE[role].includes(type) ? null : 'Your role can’t delete these. Ask the owner.';
    if (EDIT[role].includes(type)) return null;
    if (type === 'task' && id) return null; // own task status only, checked in staffRecordCheck
    return `Your role (${STAFF_ROLES[role].label}) can’t change this. Ask the owner.`;
  }
  return `This part of the workspace is for the owner. Your role is ${STAFF_ROLES[role].label}.`;
}
/* Task updates by staff: only their own task, only its status. */
export async function staffRecordCheck(staff, pilotId, method, path, body) {
  const rec = path.match(/^\/api\/ws\/r\/task\/([A-Za-z0-9_-]{1,80})$/);
  if (!rec || EDIT[staff.role].includes('task')) return null;
  const task = await store.wsGet(pilotId, 'task', rec[1]);
  if (!task || task.assigneeId !== staff.memberId) return 'You can only update tasks assigned to you.';
  if (Object.keys(body || {}).some(k => !['status', 'revision'].includes(k))) return 'You can change the status of your task. Ask the owner for other changes.';
  return null;
}

const hideFields = (role, r) => {
  const hide = HIDE[role][r.type];
  if (!hide) return r;
  const out = { ...r };
  for (const f of hide) {
    if (f.startsWith('line:')) { const k = f.slice(5); if (Array.isArray(out.lines)) out.lines = out.lines.map(({ [k]: _, ...l }) => l); }
    else delete out[f];
  }
  return out;
};
/* One record as this role may see it, or null. */
export function staffRecord(staff, r) {
  if (!r || typeof r !== 'object' || typeof r.type !== 'string') return r;
  if (r.type === 'member') return { type: 'member', id: r.id, name: r.name, role: r.role || '' };
  if (!SEE[staff.role].includes(r.type)) return null;
  if (r.type === 'task' && r.assigneeId !== staff.memberId) return null;
  return hideFields(staff.role, r);
}
export const staffRecords = (staff, list) => list.map(r => staffRecord(staff, r)).filter(Boolean);

/* Every JSON reply to a staff request passes through this, so a route written for the owner cannot
   leak records, the plan or money the role may not see. */
export function staffReply(staff, body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return body;
  const out = {};
  for (const [k, v] of Object.entries(body)) {
    if (k === 'pilot' && v && typeof v === 'object') out.pilot = { id: v.id, businessName: v.businessName, status: v.status, revision: v.revision, actions: [], measures: [], signals: [], roles: [], workflow: null, project: {}, progress: { total: 0, completed: 0, percent: 0 } };
    else if (k === 'plan') out.plan = { businessName: v?.businessName || null };
    else if (k === 'imports' || k === 'setupDraft') continue;
    else if (Array.isArray(v) && v.some(x => x && typeof x === 'object' && typeof x.type === 'string' && 'id' in x)) out[k] = staffRecords(staff, v);
    else if (v && typeof v === 'object' && typeof v.type === 'string' && 'id' in v) { const r = staffRecord(staff, v); if (r) out[k] = r; }
    else out[k] = v;
  }
  if (out.profile) out.profile = { ...out.profile, aiCheckupEnabled: false, rodoWatchEnabled: false };
  return out;
}

/* ---------- session cookie ---------- */
const signature = value => crypto.createHmac('sha256', config.sessionSecret).update(`staff:${value}`).digest('base64url');
export function staffCookie(ownerId, memberId, gen, expiresAt) { const value = `${ownerId}.${memberId}.${gen}.${expiresAt}`; return `${value}.${signature(value)}`; }
export function readStaffCookie(value) {
  if (typeof value !== 'string' || !/^[a-f0-9]{32}\.[A-Za-z0-9_-]{1,40}\.\d{1,9}\.\d{10,16}\.[A-Za-z0-9_-]{43}$/.test(value)) return null;
  const parts = value.split('.'), mac = parts.pop(), expected = signature(parts.join('.'));
  if (Number(parts[3]) <= Date.now() || !crypto.timingSafeEqual(Buffer.from(mac), Buffer.from(expected))) return null;
  return { ownerId: parts[0], memberId: parts[1], gen: Number(parts[2]), expiresAt: Number(parts[3]) };
}
/* The signed-in staff member, or null when the cookie is stale, removed or the role was taken away. */
export async function staffFromCookie(value) {
  const auth = readStaffCookie(value);
  if (!auth) return null;
  const [access, member] = await Promise.all([store.teamAccess(auth.ownerId, auth.memberId), store.wsGet(auth.ownerId, 'member', auth.memberId)]);
  if (access?.status !== 'joined' || access.gen !== auth.gen || !STAFF_ROLES[access.staff_role] || !access.hash || !member || member.deleting) return null;
  return { ownerId: auth.ownerId, memberId: member.id, name: member.name, role: access.staff_role, email: access.email, expiresAt: auth.expiresAt, lastSeenAt: access.last_seen_at };
}
