export class LimitError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

/* Owner-facing wording for errors: never expose budget details. */
export function ownerError(err) {
  if (err instanceof LimitError) {
    if (err.code === 'busy') return [429, err.message];
    if (err.code === 'onboarding') return [429, 'You’ve reached the AI limit for this plan. Your answers are saved. Contact hello@baselattice.com for help.'];
    // 'paused': the admin turned AI off. Otherwise a daily or monthly AI budget is used up (not "paused").
    if (err.code === 'paused') return [503, 'Rodo is paused just now. Your answers are saved. Try again later or contact hello@baselattice.com.'];
    return [503, 'Rodo has reached its limit for now. Your answers are saved. Try again a little later or contact hello@baselattice.com.'];
  }
  return [502, err.message || 'Something went wrong. Please try again.'];
}
