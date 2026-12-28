export class LimitError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

/* The client's whole AI allowance is used up (ai.js: aiAllowance). It does not come back tomorrow, so no "try again". */
export const AI_USED_UP = 'You’ve used all the AI included in your workspace, so BaseLattice has stopped. Contact us at hello@baselattice.com to keep using it. Your lists and records keep working.';
export const usedUp = err => (err?.code === 'client_total' ? AI_USED_UP : '');

/* Owner-facing wording for errors: never expose budget details. */
export function ownerError(err) {
  if (err instanceof LimitError) {
    if (err.code === 'client_total') return [402, AI_USED_UP];
    if (err.code === 'busy') return [429, err.message];
    if (err.code === 'onboarding') return [429, 'You’ve reached the AI limit for this plan. Your answers are saved. Contact hello@baselattice.com for help.'];
    // 'paused': the admin turned AI off. Otherwise a daily or monthly AI budget is used up (not "paused").
    if (err.code === 'paused') return [503, 'BaseLattice is paused just now. Your answers are saved. Try again later or contact hello@baselattice.com.'];
    return [503, 'BaseLattice has reached its limit for now. Your answers are saved. Try again a little later or contact hello@baselattice.com.'];
  }
  return [502, err.message || 'Something went wrong. Please try again.'];
}

/* A moment (ms, UTC) in the owner's own clock: localNow is the time their page sent ("2026-12-24T20:10"),
   so a Dubai owner reads "from 04:00 tomorrow" for midnight UTC. Without it the time is given in UTC. */
export function localClock(ts, localNow, at = Date.now()) {
  const local = typeof localNow === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(localNow) ? Date.parse(`${localNow}:00Z`) : NaN;
  const offset = Number.isFinite(local) && Math.abs(local - at) < 15 * 3600e3 ? Math.round((local - at) / 900e3) * 900e3 : null;
  const then = new Date(ts + (offset ?? 0)), hm = `${String(then.getUTCHours()).padStart(2, '0')}:${String(then.getUTCMinutes()).padStart(2, '0')}`;
  const day = then.toISOString().slice(0, 10) === new Date(at + (offset ?? 0)).toISOString().slice(0, 10) ? 'today' : 'tomorrow';
  return offset === null ? `from ${hm} UTC ${day}` : `from ${hm} ${day}`;
}
/* When the day's AI budget opens again: 00:00 UTC, in the owner's clock. */
export const reopensAt = (localNow, at = Date.now()) => { const d = new Date(at); return localClock(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1), localNow, at); };

/* B22: what the owner reads when Rodo can't answer because of an AI limit: which one, when he can again,
   and that nothing else stops. Budget figures are never shown. credits: what the request took, now returned. */
export function limitWords(err, localNow, { credits = 1, again = 'answer again' } = {}) {
  const rest = `${credits > 1 ? 'Your credits were returned, and e' : credits ? 'Your credit was returned, and e' : 'E'}verything that needs no AI keeps working.`;
  if (usedUp(err)) return AI_USED_UP;
  if (err?.code === 'paused') return `BaseLattice is paused just now. ${rest}`;
  if (err?.code === 'busy') return 'BaseLattice is busy just now. Please try again in a minute.';
  if (err?.code === 'monthly') return `BaseLattice has reached this month’s AI limit. ${rest} Write to hello@baselattice.com and we’ll help.`;
  const when = reopensAt(localNow);
  if (err?.code === 'workspace') return `BaseLattice has used today’s AI allowance for this workspace. It can ${again} ${when}. ${rest}`;
  return `BaseLattice has reached today’s AI limit. It can ${again} ${when}. ${rest}`;
}
