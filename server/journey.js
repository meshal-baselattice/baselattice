/* The module journey after the first client demo (13 Dec 2026).
   A new workspace opens in Pilot with the base pack live (the modules picked at setup). Rodo reads
   the owner's sample files and talks through the business, then proposes requirements; the owner
   confirms each one with Add, so only confirmed items enter the agreed scope. The owner submits the
   scope, the team reviews it and sends an estimate (preparing), marks the modules ready, and the
   owner starts using them. The free three months start at that activation, not at invitation.

   Stages: pilot → submitted → preparing → ready → live. Workspaces set up before this existed have
   no journey and count as live, so nothing changes for them.

   Setup and changes (scope) and Rodo usage (the monthly allowance) are separate: a change request
   never takes Rodo credits, and running out of credits never blocks modules. */
import * as store from './store.js';
import { PilotError, threeMonthsAfter } from './pilot.js';
import { notifyAdminOfImport } from './mail.js';
// workspace.js imports this file, so it is loaded when needed: a top-level import loop between
// two modules that wait on store.js never finishes loading in the Lambda bundle.

const fail = (status, message) => { throw new PilotError(status, message); };
export const STAGES = ['pilot', 'submitted', 'preparing', 'ready', 'live'];
export const STAGE_LABELS = { pilot: 'Pilot', submitted: 'Requirements sent', preparing: 'Preparing your modules', ready: 'Modules ready', live: 'Live' };
export const REQUIREMENT_KINDS = { module: 'Modules', workflow: 'Workflows', rule: 'Business rules and exceptions', access: 'Team and permissions', document: 'Documents', report: 'Reports', question: 'Questions you will ask BaseLattice', data_source: 'Data sources and how they come in', file: 'Files and data needed', integration: 'Connections to other systems', open_question: 'Still to clarify' };
/* A short reference the owner can quote for a request (ROD-052). Derived from the id, so it never changes. */
export const crRef = id => `CR-${String(id).replace(/[^a-z0-9]/gi, '').slice(-6).toUpperCase()}`;
const today = () => new Date(Date.now()).toISOString().slice(0, 10);

/* What the owner sees. Old workspaces (no journey saved) are live with no offer dates. */
export function journeyOf(profile) {
  const j = profile?.journey;
  if (!j || !STAGES.includes(j.stage)) return { stage: 'live', label: STAGE_LABELS.live, legacy: true };
  return { ...j, label: STAGE_LABELS[j.stage] };
}
export const newJourney = () => ({ stage: 'pilot', pilotSince: today() });

/* Only agreed items count; removed ones stay as history, and ones Rodo noted in the requirements
   interview wait as "proposed" until the owner checks them. */
const isAgreed = r => r.type === 'requirement' && !r.deleting && (r.status || 'agreed') === 'agreed';
export function requirementSummary(records) {
  const agreed = records.filter(isAgreed);
  const groups = Object.entries(REQUIREMENT_KINDS).map(([kind, label]) => ({ kind, label, items: agreed.filter(r => (r.kind || 'module') === kind).map(r => ({ id: r.id, title: r.title, details: r.details || '', module: r.module || '' })) }));
  return { total: agreed.length, groups, proposed: records.filter(r => r.type === 'requirement' && !r.deleting && r.status === 'proposed').length, deferred: records.filter(r => r.type === 'requirement' && !r.deleting && r.status === 'deferred').map(r => ({ id: r.id, title: r.title })) };
}
export const changeRequests = records => records.filter(r => r.type === 'change_request' && !r.deleting)
  .sort((a, b) => (a.created_at < b.created_at ? 1 : -1))
  .map(r => ({ id: r.id, ref: crRef(r.id), title: r.title, details: r.details || '', module: r.module || '', kind: r.kind || 'feature', status: r.status || 'recorded', estimate: r.estimate || '', credit_impact: r.credit_impact || '', created_at: r.created_at }));

/* For Rodo's workspace data: where this business is in the journey. */
export function journeyText(profile, records) {
  const j = journeyOf(profile), s = requirementSummary(records);
  const lines = [`Setup stage: ${j.label}${j.legacy ? '' : ` (${j.stage})`}`];
  if (j.stage === 'pilot') lines.push(`Agreed requirements so far: ${s.total}. The owner asks for one module at a time; do not ask about anything they did not bring up.`);
  if (j.estimateReadyBy) lines.push(`Estimated ready by: ${j.estimateReadyBy}`);
  if (j.freeUntil) lines.push(`Free period: ${j.activatedAt} to ${j.freeUntil}`);
  return lines.join('\n');
}

/* Admin moves a workspace forward (submitted → preparing with an estimate, preparing → ready).
   Called from the admin app; kept here so the rules live in one place. */
export async function setJourneyStage(pilotId, { stage, estimateReadyBy, note } = {}) {
  if (!['preparing', 'ready'].includes(stage)) fail(400, 'Choose preparing or ready.');
  if (estimateReadyBy !== undefined && estimateReadyBy !== null && !/^\d{4}-\d{2}-\d{2}$/.test(estimateReadyBy)) fail(400, 'Give the estimate as a date.');
  const profile = await store.wsProfile(pilotId);
  const j = journeyOf(profile);
  if (j.legacy) fail(409, 'This workspace is already live.');
  const from = { preparing: 'submitted', ready: 'preparing' }[stage];
  if (STAGES.indexOf(j.stage) >= STAGES.indexOf(stage)) fail(409, `This workspace is already at ${j.label}.`);
  if (j.stage !== from) fail(409, stage === 'preparing' ? 'The owner has not sent their requirements yet.' : 'Send an estimate before marking modules ready.');
  const next = { ...profile.journey, stage, [`${stage}At`]: today() };
  if (estimateReadyBy !== undefined) { if (j.estimateReadyBy && j.estimateReadyBy !== estimateReadyBy) next.estimateChangedAt = today(); next.estimateReadyBy = estimateReadyBy; }
  if (typeof note === 'string') next.teamNote = note.trim().slice(0, 600);
  await store.wsSaveProfile(pilotId, { journey: next });
  return next;
}

export function installJourneyRoutes({ app, wrap, needPilot, limited }) {
  const view = async pilot => {
    const [profile, records, credits] = await Promise.all([store.wsProfile(pilot.id), store.wsList(pilot.id), store.assistantCredits(pilot.id)]);
    return { journey: journeyOf(profile), interview: { status: profile?.interview?.status || 'new' }, requirements: requirementSummary(records), changeRequests: changeRequests(records), stages: STAGES.map(k => ({ key: k, label: STAGE_LABELS[k] })), kinds: REQUIREMENT_KINDS,
      usage: credits ? { left: Math.max(0, credits.left ?? 0), granted: credits.granted ?? 0, period: credits.period || null } : null };
  };
  app.get('/api/ws/journey', needPilot, wrap(async (req, res) => res.json(await view(req.pilot))));

  app.post('/api/ws/journey/submit', needPilot, wrap(async (req, res) => {
    if (await limited(req, `journey-submit:${req.pilot.id}`, 5, 3600e3)) fail(429, 'Please wait a little before sending again.');
    const profile = await store.wsProfile(req.pilot.id);
    if (!profile?.setupDone) fail(409, 'Finish setting up your workspace first.');
    const j = journeyOf(profile);
    if (j.stage !== 'pilot') fail(409, j.legacy ? 'Your modules are already live. Ask BaseLattice for a change instead.' : 'Your requirements were already sent.');
    const s = requirementSummary(await store.wsList(req.pilot.id));
    if (!s.groups.find(g => g.kind === 'module').items.length && !s.groups.find(g => g.kind === 'workflow').items.length) fail(400, 'Agree at least one module or workflow with BaseLattice before sending.');
    // The scope is approved as a numbered version first (ROD-031): nothing still waiting for a check.
    const { snapshotScope } = await import('./delivery.js');
    const scope = await snapshotScope(req.pilot.id, { business: profile.companyName || req.pilot.businessName });
    await store.wsSaveProfile(req.pilot.id, { journey: { ...profile.journey, stage: 'submitted', submittedAt: today(), submittedCount: s.total, scopeVersion: scope.version }, ...(profile.interview && { interview: { ...profile.interview, status: 'sent', sentAt: today() } }) });
    const details = s.groups.filter(g => g.items.length).map(g => `${g.label}: ${g.items.map(i => i.title).join('; ')}`).join('\n').slice(0, 2000);
    await notifyAdminOfImport({ business: req.pilot.businessName, email: req.pilot.ownerEmail, systems: 'Module requirements submitted', what: `${s.total} agreed items`, size: '', details }).catch(e => console.error('journey notify failed', e?.message));
    res.json(await view(req.pilot));
  }));

  // The owner starts using ready modules. The free three months start today.
  app.post('/api/ws/journey/start', needPilot, wrap(async (req, res) => {
    const profile = await store.wsProfile(req.pilot.id);
    const j = journeyOf(profile);
    if (j.stage !== 'ready') fail(409, j.stage === 'live' ? 'Your modules are already live.' : 'Your modules are not ready yet. We will let you know.');
    const activatedAt = today();
    // The modules the owner agreed are switched on with the rest of the setup.
    const { MODULES, withModuleDeps } = await import('./workspace.js');
    const agreed = (await store.wsList(req.pilot.id)).filter(r => isAgreed(r) && MODULES[r.module]).map(r => r.module);
    const modules = withModuleDeps([...(profile.modules || []), ...agreed]);
    await store.wsSaveProfile(req.pilot.id, { journey: { ...profile.journey, stage: 'live', activatedAt, freeUntil: threeMonthsAfter(activatedAt) }, modules });
    res.json(await view(req.pilot));
  }));
}

/* A change request is recorded, never promised. The team reviews effort, timeline and credit impact. */
export async function notifyChangeRequest(pilot, record) {
  await notifyAdminOfImport({ business: pilot.businessName, email: pilot.ownerEmail, systems: 'Module change request', what: record.title, size: record.module || '', details: record.details || '' }).catch(e => console.error('change request notify failed', e?.message));
}
