/* What the software says when it will not save something (28 Dec 2026): what is wrong, that nothing was saved, and what
   to do next. In the language the owner writes in when it is said in Rodo's chat (said.js langOf); the screens
   themselves are in English. The words are here, not in the AI's prompt, so they are always the same and always true. */
const qty = n => (Number.isInteger(n) ? String(n) : Number(n).toFixed(2));
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const dayWord = d => { const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(d || '')); return m ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]}` : ''; };
const others = (s, fmt) => (s.elsewhere || []).map(p => fmt(p.place_name, qty(p.available)));
const has = s => Math.max(0, s.available), needs = s => s.available - s.after;
const WORDS = {
  en: {
    stock_from: () => 'From your saved records:',
    stock_all: () => 'All places together',
    stock_line: x => `${qty(x.available)} available${x.reserved ? ` (${qty(x.on_hand)} on hand, ${qty(x.reserved)} held for orders)` : ''}`,
    nothing_saved: () => 'Nothing was saved.',
    this_not: () => 'This one was not saved.',
    refunded: a => (a ? `The refund of ${a} is recorded. Change it on the record if you gave back a different amount.` : 'The refund is recorded.'),
    refund_off: () => 'The refund was taken off again.',
    left: t => `${t} was left as it is.`,
    short: s => `${s.item_name} has ${qty(has(s))} available${s.place_name ? ` in ${s.place_name}` : ''} and this needs ${qty(needs(s))}.${s.elsewhere?.length ? ` ${others(s, (p, n) => `${p} has ${n}`).join(', ')}.` : ''}`,
    not_enough: () => 'Not enough stock.',
    change_or_back: () => 'Change the quantity or the place, or keep it as a back-order that waits for stock.',
    change: () => 'Change the quantity or the place, or add the stock first.',
    cannot_leave: () => 'It cannot go out until the stock is there. Add the stock first, or change the quantity.',
    save_back: () => 'Save it as a back-order?',
    card_back: () => 'Change the quantity or the place, or tap Add below to keep it as a back-order that waits for stock.',
    held: h => `${h.item} is already ${h.state.toLowerCase()}${h.record ? ` (${h.record})` : ''}${h.until ? ` until ${dayWord(h.until)}` : ''}.`,
    held_next: () => 'Choose another one, or cancel that record first.',
    which: q => `Which ${q.said} is this? ${q.options.map(o => `${o.name}${o.detail ? ` (${o.detail})` : ''}`).join(', ')}, or someone new?`,
    which_next: () => 'Tap the right one below.',
  },
  ar: {
    stock_from: () => 'من سجلاتك المحفوظة:',
    stock_all: () => 'كل الأماكن معاً',
    stock_line: x => `${qty(x.available)} متوفر${x.reserved ? ` (${qty(x.on_hand)} في المخزون, ${qty(x.reserved)} محجوز للطلبات)` : ''}`,
    nothing_saved: () => 'لم يتم حفظ أي شيء.',
    this_not: () => 'هذا لم يُحفظ.',
    refunded: a => (a ? `تم تسجيل المبلغ المُعاد ${a}. غيّره في السجل إذا أعدت مبلغاً مختلفاً.` : 'تم تسجيل المبلغ المُعاد.'),
    refund_off: () => 'أُزيل المبلغ المُعاد من السجل.',
    left: t => `بقي ${t} كما هو.`,
    short: s => `المتوفر من ${s.item_name}${s.place_name ? ` في ${s.place_name}` : ''} هو ${qty(has(s))} والمطلوب ${qty(needs(s))}.${s.elsewhere?.length ? ` ${others(s, (p, n) => `المتوفر في ${p}: ${n}`).join('، ')}.` : ''}`,
    not_enough: () => 'المخزون غير كافٍ.',
    change_or_back: () => 'غيّر الكمية أو المكان، أو احفظه كطلب مؤجل ينتظر وصول المخزون.',
    change: () => 'غيّر الكمية أو المكان، أو أضف المخزون أولاً.',
    cannot_leave: () => 'لا يمكن إخراجه قبل توفر المخزون. أضف المخزون أولاً أو غيّر الكمية.',
    save_back: () => 'هل تحفظه كطلب مؤجل؟',
    card_back: () => 'غيّر الكمية أو المكان، أو اضغط Add بالأسفل لحفظه كطلب مؤجل ينتظر وصول المخزون.',
    held: h => `${h.item} محجوز أو مباع بالفعل (${h.state})${h.record ? ` في ${h.record}` : ''}${h.until ? ` حتى ${dayWord(h.until)}` : ''}.`,
    held_next: () => 'اختر قطعة أخرى، أو ألغِ ذلك السجل أولاً.',
    which: q => `أي ${q.said} تقصد؟ ${q.options.map(o => `${o.name}${o.detail ? ` (${o.detail})` : ''}`).join('، ')}، أم شخص جديد؟`,
    which_next: () => 'اختر الشخص الصحيح بالأسفل.',
  },
  ml: {
    stock_from: () => 'സേവ് ചെയ്ത റെക്കോർഡുകളിൽ നിന്ന്:',
    stock_all: () => 'എല്ലാ സ്ഥലങ്ങളും ചേർത്ത്',
    stock_line: x => `${qty(x.available)} ലഭ്യം${x.reserved ? ` (${qty(x.on_hand)} കൈവശം, ${qty(x.reserved)} ഓർഡറുകൾക്ക് മാറ്റിവച്ചത്)` : ''}`,
    nothing_saved: () => 'ഒന്നും സേവ് ചെയ്തിട്ടില്ല.',
    this_not: () => 'ഇത് സേവ് ചെയ്തിട്ടില്ല.',
    refunded: a => (a ? `തിരികെ നൽകിയ ${a} രേഖപ്പെടുത്തി. തുക വ്യത്യസ്തമാണെങ്കിൽ റെക്കോർഡിൽ മാറ്റുക.` : 'തിരികെ നൽകിയ തുക രേഖപ്പെടുത്തി.'),
    refund_off: () => 'തിരികെ നൽകിയ തുക റെക്കോർഡിൽ നിന്ന് നീക്കി.',
    left: t => `${t} മാറ്റിയിട്ടില്ല.`,
    short: s => `${s.item_name}${s.place_name ? ` ${s.place_name}-ൽ` : ''} ${qty(has(s))} എണ്ണമേ ഉള്ളൂ; വേണ്ടത് ${qty(needs(s))}.${s.elsewhere?.length ? ` ${others(s, (p, n) => `${p}: ${n}`).join(', ')}.` : ''}`,
    not_enough: () => 'സ്റ്റോക്ക് തികയില്ല.',
    change_or_back: () => 'എണ്ണമോ സ്ഥലമോ മാറ്റുക, അല്ലെങ്കിൽ സ്റ്റോക്ക് വരുന്നത് കാത്തിരിക്കുന്ന back-order ആയി സൂക്ഷിക്കുക.',
    change: () => 'എണ്ണമോ സ്ഥലമോ മാറ്റുക, അല്ലെങ്കിൽ ആദ്യം സ്റ്റോക്ക് ചേർക്കുക.',
    cannot_leave: () => 'സ്റ്റോക്ക് വരാതെ ഇത് അയയ്ക്കാൻ കഴിയില്ല. ആദ്യം സ്റ്റോക്ക് ചേർക്കുക, അല്ലെങ്കിൽ എണ്ണം മാറ്റുക.',
    save_back: () => 'back-order ആയി സേവ് ചെയ്യണോ?',
    card_back: () => 'എണ്ണമോ സ്ഥലമോ മാറ്റുക, അല്ലെങ്കിൽ back-order ആയി സൂക്ഷിക്കാൻ താഴെ Add അമർത്തുക.',
    held: h => `${h.item} ഇപ്പോൾ തന്നെ ${h.state} ആണ്${h.record ? ` (${h.record})` : ''}${h.until ? `, ${dayWord(h.until)} വരെ` : ''}.`,
    held_next: () => 'മറ്റൊന്ന് തിരഞ്ഞെടുക്കുക, അല്ലെങ്കിൽ ആ റെക്കോർഡ് ആദ്യം റദ്ദാക്കുക.',
    which: q => `ഏത് ${q.said}? ${q.options.map(o => `${o.name}${o.detail ? ` (${o.detail})` : ''}`).join(', ')}, അതോ പുതിയ ആളോ?`,
    which_next: () => 'ശരിയായത് താഴെ തിരഞ്ഞെടുക്കുക.',
  },
};
export const refusal = (lang, key, x) => (WORDS[lang] || WORDS.en)[key](x);
/* Not enough stock, whole: the figures, that nothing was saved, and what to do. back: a back-order may be kept;
   card: said above Rodo's card, where Add keeps it; leaving: goods that are not there cannot go out. */
export function shortWords(lang, items, { back = false, card = false, leaving = false, ask = false } = {}) {
  // A shop that keeps everything in one place is not told to change the place.
  const noPlace = t => (items.some(s => s.place_name) ? t : t.replace(' or the place', '').replace(' أو المكان', '').replace('എണ്ണമോ സ്ഥലമോ', 'എണ്ണം'));
  const more = items.length > 3 ? ` +${items.length - 3}.` : '';
  return [refusal(lang, 'not_enough'), ...items.slice(0, 3).map(s => refusal(lang, 'short', s)), more.trim(), refusal(lang, 'nothing_saved'),
    noPlace(refusal(lang, leaving ? 'cannot_leave' : !back ? 'change' : card ? 'card_back' : 'change_or_back')), ask && back ? refusal(lang, 'save_back') : ''].filter(Boolean).join(' ');
}
export const heldWords = (lang, h) => [refusal(lang, 'held', h), refusal(lang, 'nothing_saved'), refusal(lang, 'held_next')].join(' ');
export const whichWords = (lang, q) => [refusal(lang, 'which', q), refusal(lang, 'nothing_saved'), refusal(lang, 'which_next')].join(' ');
