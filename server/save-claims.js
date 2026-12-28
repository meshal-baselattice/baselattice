/* Rodo writes his message before the app saves what he proposed, so a line such as "I'm adding this order" could stand
   under "couldn't be saved" (28 Dec 2026). The app says what was saved; his own words about saving are left out.
   Only whole sentences that open with the claim go: "I added up your sales" and everything else stays. */
const CLAIM = /^(?:\(Test mode\)\s*)?(?:(?:ok(?:ay)?|sure|done|great|perfect|got it|all right)[,.!:]?\s+)?(?:(?:i['’]m|i am|i['’]ve|i have|i['’]ll|i will)(?: now| just| also)? (?:add|sav|record|creat|enter|logg?|chang|updat|mark)(?:ing|ed|e)?\b|i (?:just )?(?:added|saved|recorded|created|entered|logged|changed|updated|marked)\b(?! up)|(?:adding|saving|recording) (?:it|this|that|the|your|an?|\d)|(?:it|this|the \w+|your \w+) (?:is|has been|was) (?:now )?(?:added|saved|recorded)\b)/i;
export function saveClaimsOut(text) {
  return String(text ?? '').split('\n').map(line => line.split(/(?<=[.!?])\s+(?=\S)/).filter(s => !CLAIM.test(s.trim())).join(' ')).join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
