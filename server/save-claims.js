/* Rodo writes his message before the app saves what he proposed, so a line such as "I'm adding this order" could stand
   under "couldn't be saved" (28 Dec 2026). The app says what was saved; his own words about saving are left out.
   Only whole sentences that open with the claim go: "I added up your sales" and everything else stays. */
const CLAIM = /^(?:\(Test mode\)\s*)?(?:(?:ok(?:ay)?|sure|done|great|perfect|got it|all right)[,.!:]?\s+)?(?:(?:i['’]m|i am|i['’]ve|i have|i['’]ll|i will)(?: now| just| also)? (?:add|sav|record|creat|enter|logg?|chang|updat|mark)(?:ing|ed|e)?\b|i (?:just )?(?:added|saved|recorded|created|entered|logged|changed|updated|marked)\b(?! up)|(?:adding|saving|recording) (?:it|this|that|the|your|an?|\d)|(?:it|this|the \w+|your \w+) (?:is|has been|was) (?:now )?(?:added|saved|recorded)\b)/i;
/* When something in the reply was not saved, a claim anywhere in a sentence goes too: "Deposit of AED 100 from Omar is
   recorded" stood under the refusal of that deposit (28 Dec 2026, a live test). Questions and "not saved" stay. */
const SAVED = /\b(?:is|are|was|were|been|now|i|i['’]ve|have|and)\s+(?:(?:now|also|just|all|already)\s+)*(?:added|saved|recorded|created|entered|logged|updated|marked|booked|reserved|held|changed|set)\b|تم(?:ت)?\s|سج[ّ]?لت|حفظت|أضفت|حجزت|സേവ് ചെയ്തു|രേഖപ്പെടുത്തി|ചേർത്തു/i, UNSAID = /[?؟]\s*$|\b(?:not|never|nothing)\b|n['’]t\b|لم |ഇല്ല|ട്ടില്ല/i;
export function saveClaimsOut(text, { unsaved = false } = {}) {
  return String(text ?? '').split('\n').map(line => line.split(/(?<=[.!?])\s+(?=\S)/).filter(s => !CLAIM.test(s.trim()) && !(unsaved && SAVED.test(s) && !UNSAID.test(s))).join(' ')).join('\n').replace(/\n{3,}/g, '\n\n').trim();
}
