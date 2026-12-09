export class LimitError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

/* Owner-facing wording for errors: never expose budget details. */
export function ownerError(err) {
  if (err instanceof LimitError) {
    if (err.code === 'busy') return [429, err.message];
    if (err.code === 'onboarding') return [429, 'You have reached the AI limit for this onboarding. Your answers are saved and our team will follow up.'];
    return [503, 'Our AI assistant is paused right now. Your answers are saved; please come back later or we will contact you.'];
  }
  return [502, err.message || 'Something went wrong. Please try again.'];
}
