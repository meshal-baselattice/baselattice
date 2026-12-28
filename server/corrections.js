/* A fact the owner corrects in the setup chat changes everywhere Rodo wrote it down (28 Dec 2026: "actually i have 3 vans"
   changed one note, while another still said "your one van", and the workspace is built from both). Rodo is asked for that
   in the interview itself; this finds the turns where an old figure may be left, so the notes are read once more then. */
const WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
const PEOPLE = /^(guy|man|men|people|person|staff|worker|helper|employee|driver|boy|lad)$/;
const QTY = /\b(\d[\d,]*|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s+(?:(?:small|big|own|other|more|full-time|part-time)\s+)?([a-z][a-z-]{2,})\b/gi;
const noun = w => { const s = w.toLowerCase().replace(/ies$/, 'y').replace(/(?<=[a-z]{2}[^s])s$/, ''); return PEOPLE.test(s) ? 'people' : s; };
const NOT_A_THING = new Set(['of', 'or', 'and', 'the', 'day', 'week', 'month', 'year', 'hour', 'minute', 'time', 'percent', 'day-old']);
export const amounts = text => [...String(text || '').matchAll(QTY)].map(m => ({ n: WORDS[m[1].toLowerCase()] ?? Number(m[1].replace(/,/g, '')), of: noun(m[2]), at: m.index, words: m[0] })).filter(q => !NOT_A_THING.has(q.of) && Number.isFinite(q.n));
const CORRECTS = /\b(actually|correction|i mean[t]?|sorry|not anymore|no longer|that'?s wrong|was wrong|my mistake|changed my mind|instead)\b|قصدي|أقصد|بالأصح|تصحيح|في الواقع/i;

/* Texts that may still hold the old fact: any with another number of the same thing, or all of them when the owner says
   in words that something was wrong. */
export function mayBeStale(said, texts) {
  const now = new Map(amounts(said).map(q => [q.of, q.n]));
  const differs = t => amounts(t.text).some(q => now.has(q.of) && now.get(q.of) !== q.n);
  return CORRECTS.test(String(said || '')) || texts.some(differs) ? texts.filter(t => t.text) : [];
}
/* Test mode only: the old number of the same thing becomes the new one. */
export function withNewAmounts(text, said) {
  const now = new Map(amounts(said).map(q => [q.of, q]));
  let out = String(text), shift = 0;
  for (const q of amounts(text)) { const to = now.get(q.of); if (!to || to.n === q.n) continue; out = out.slice(0, q.at + shift) + to.words + out.slice(q.at + shift + q.words.length); shift += to.words.length - q.words.length; }
  return out;
}
/* The notes, summaries and early read of one interview as one list, and back again. Nothing else can be written. */
export const listTexts = ({ map, notes, insight }) => [
  ...notes.map(n => ({ id: `note:${n.id}`, text: n.text })),
  ...Object.entries(map).map(([id, x]) => ({ id: `summary:${id}`, text: x?.summary || '' })),
  { id: 'insight', text: insight || '' },
].filter(t => t.text);
export function applyTexts({ map, notes, insight }, changes, { turn, source }) {
  const to = new Map((Array.isArray(changes) ? changes : []).filter(c => typeof c?.id === 'string' && typeof c.text === 'string' && c.text.trim()).map(c => [c.id, c.text.trim()]));
  return {
    // A note the owner corrected by hand holds until they say something newer in the chat.
    notes: notes.map(n => { const t = to.get(`note:${n.id}`); if (!t || t === n.text) return n; const { edited, ...rest } = n; return { ...rest, text: t.slice(0, 240), turn, source }; }),
    map: Object.fromEntries(Object.entries(map).map(([id, x]) => { const t = to.get(`summary:${id}`); return [id, t && x?.summary ? { ...x, summary: t.slice(0, 800) } : x]; })),
    insight: insight && to.has('insight') ? to.get('insight').slice(0, 600) : insight,
  };
}
