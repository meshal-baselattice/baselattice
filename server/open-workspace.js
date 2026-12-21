/* Interview done → workspace (the owner's strict rule, 21 Dec 2026).
   As soon as Rodo has written the plan from the onboarding interview, the plan counts as agreed, the workspace
   is created and set up, and Rodo designs the business's modules from that same interview and switches them
   on. Nothing is asked twice and nothing waits for the owner's approval. Only Team and Tasks are built in
   (profile.coreOnly); everything else is a module Rodo makes. Older workspaces keep what they have. */
import * as store from './store.js';
import { config } from './config.js';
import { ensurePilot, issuePilotAccess } from './pilot.js';
import { setUpWorkspace } from './workspace.js';
import { startDesign } from './made.js';

/* Tests switch this off to recreate a workspace made before 21 Dec 2026 (setup form, requirements interview,
   module previews), which existing workspaces still use. The live server never changes it. */
export const straight = { on: true };

/* Agrees the latest plan, creates and sets up the workspace and starts the design. Safe to call again: each
   step is done once. Returns { pilot, created, access } or null when there is no plan (or it changed). */
export async function openWorkspace(sessionId, { site = config.publicUrl || 'https://baselattice.com' } = {}) {
  const s = await store.getSession(sessionId);
  if (!s || s.deleting || s.status === 'generating') return null;
  const { frameworks } = await store.sessionData(sessionId);
  let fw = frameworks.at(-1);
  if (!fw) return null;
  if (!fw.confirmed_at) {
    // No assumptions to tick one by one: what the owner said in the interview is the agreement.
    const assumptions = JSON.parse(fw.json).assumptions || [];
    if (assumptions.some((_, i) => fw.review_checks?.[i] !== 'right')) {
      fw = await store.updateFrameworkReview(sessionId, fw, Object.fromEntries(assumptions.map((_, i) => [String(i), 'right'])));
      if (!fw) return null;
    }
    fw = await store.confirmFrameworkReview(sessionId, fw, new Date().toISOString());
    if (!fw) return null;
  }
  const { pilot, created } = await ensurePilot(s, fw);
  if (!straight.on) return { pilot, created, access: created ? await issuePilotAccess(s, pilot, site) : null };
  const before = await store.wsProfile(pilot.id);
  const profile = await setUpWorkspace(pilot);
  // Rodo designs once, when this step set the workspace up; later designs come from the owner's requests.
  if (!before?.setupDone && profile?.coreOnly) await startDesign(pilot.id, { onboarding: true }).catch(e => console.error('first design failed to start', e?.message));
  const access = created ? await issuePilotAccess(s, pilot, site) : null;
  return { pilot, created, access };
}
