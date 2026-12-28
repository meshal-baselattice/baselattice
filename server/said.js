/* What the app says it saved, in the language the person writes in (28 Dec 2026: "Added 1 to Orders" stood in English in
   Arabic and Malayalam chats). By the script of their message; list names stay as they are on the page. */
export const langOf = text => (/[\u0600-\u06ff]/.test(String(text ?? '')) ? 'ar' : /[\u0d00-\u0d7f]/.test(String(text ?? '')) ? 'ml' : 'en');
const ADDED = {
  en: (n, list, rows) => `Added ${n} to ${list}${rows ? ` (${rows} ${rows === 1 ? 'row' : 'rows'})` : ''}.`,
  ar: (n, list, rows) => `تمت إضافة ${n} إلى ${list}${rows ? ` (عدد الأصناف: ${rows})` : ''}.`,
  ml: (n, list, rows) => `${list}: ${n} എണ്ണം ചേർത്തു${rows ? ` (${rows} ഇനം)` : ''}.`,
};
const CHANGED = { en: s => `Saved ${s}.`, ar: s => `تم حفظ التغيير: ${s}.`, ml: s => `മാറ്റം സേവ് ചെയ്തു: ${s}.` };
export const addedWords = (lang, n, list, rows = 0) => (ADDED[lang] || ADDED.en)(n, list, rows);
export const changedWords = (lang, summary) => (CHANGED[lang] || CHANGED.en)(summary);
