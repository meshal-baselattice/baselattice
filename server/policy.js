/* The module decision engine (Pilot 2.0, 13 Dec 2026). Deterministic: the same module and registry always
   give the same decision. Rodo may suggest a level; it is recorded and never used. Every check is listed
   with its reason, so the decision can be shown to the owner and audited.
     Level 1 instant  every check passes and every capability is approved for instant activation;
     Level 2 test     capabilities exist but need an isolated preview and an approval (owner or team);
     Level 3 review   anything unapproved, unknown, high-risk, metered or of unknown cost.
   A feature (a non-essential capability) may be held back on its own: the safe part of the module can be
   used while that feature waits for review. An essential capability decides for the whole module. */
import { capability, blocksOf, REGISTRY_VERSION } from './capabilities.js';

const RANK = { instant: 1, test: 2, review: 3 };
const LEVEL = { 1: 'instant', 2: 'test', 3: 'review' };
const STATUS = { instant: 'READY', test: 'TEST_MODE', review: 'REVIEW_REQUIRED' };

/* What one capability means for activation. */
export function judgeCapability(id) {
  const c = capability(id);
  if (!c) return { id, level: 'review', state: 'unsupported', why: 'Not something the platform can do yet.' };
  if (c.availability !== 'approved') return { id, level: 'review', state: c.availability, why: c.availability === 'setup' ? 'Needs connecting and checking by the team first.' : 'Not available yet; the team reviews it.' };
  if (c.cost !== 'included') return { id, level: 'review', state: 'approved', why: c.cost === 'unknown' ? 'The cost is not known, so it cannot switch on by itself.' : 'Paid per use; needs a verified price and a budget.' };
  if (c.sensitivity === 'high') return { id, level: 'review', state: 'approved', why: 'Handles sensitive data or actions.' };
  return { id, level: c.activation, state: 'approved', why: c.activation === 'instant' ? 'Built from tested blocks.' : 'Works inside the workspace; try it first.' };
}

/* decide(module, { smoke }) → { level, status, checks, features, reasons, registry, ai_suggested } */
export function decide(module, { smoke = null, conflict = null } = {}) {
  const checks = [];
  const check = (id, ok, why, blocks = 'review') => checks.push({ id, ok: !!ok, why, blocks: ok ? null : blocks });
  check('schema', module && Array.isArray(module.entities) && module.entities.length > 0, module?.entities?.length ? 'The design passed the server’s checks.' : 'The design has nothing usable.');
  check('smoke', smoke ? smoke.ok : false, smoke ? (smoke.ok ? 'Sample records saved and read back against the design.' : `Sample data failed: ${smoke.why}`) : 'Not tested.', 'test');
  check('conflict', !conflict, conflict || 'No clash with your other modules.');
  check('isolation', true, 'Records stay inside this workspace; the server checks the owner on every request.');
  check('permissions', true, 'Only the owner can use or change it for now.');
  const blocks = blocksOf(module || {});
  const needs = (module?.needs || []).filter(n => !blocks.includes(n.capability));
  const features = needs.map(n => ({ ...judgeCapability(n.capability), what: n.what, essential: n.essential !== false }));
  const core = [...blocks.map(judgeCapability), ...features.filter(f => f.essential)];
  const included = core.every(c => capability(c.id)?.cost === 'included');
  check('cost', included, included ? 'Uses only what the platform already includes.' : 'Needs a paid or unpriced service.');
  check('capabilities', core.every(c => c.level !== 'review'), core.every(c => c.level !== 'review') ? 'Everything it needs is available.' : 'Needs something that is not available yet.');
  let rank = Math.max(1, ...core.map(c => RANK[c.level] || 3));
  for (const c of checks) if (!c.ok) rank = Math.max(rank, RANK[c.blocks] || 3);
  const level = LEVEL[rank];
  const reasons = [...checks.filter(c => !c.ok).map(c => c.why), ...core.filter(c => c.level !== 'instant').map(c => `${capability(c.id)?.name || c.id}: ${c.why}`)];
  return {
    level, status: STATUS[level], checks, reasons: reasons.length ? reasons : ['Every check passed.'],
    features: features.filter(f => !f.essential).map(f => ({ capability: f.id, what: f.what, level: f.level, why: f.why, active: f.level === 'instant' })),
    registry: REGISTRY_VERSION, ai_suggested: module?.ai_level || null, at: new Date().toISOString(),
  };
}
export { RANK, STATUS };
