/* Modules made for this business (server/made.js). Loaded before workspace.js; the workspace calls
   window.BLMade with a small API. Everything the owner reads here (module and record names, intros, empty
   states, button text, field labels and help, status words, document templates) comes from Rodo's design
   on the server; this file only draws it. Every value is escaped; nothing from the design runs as code.
   Pilot 2.0: each module has a state the server decides (policy.js), never this page: Ready (on), Test mode
   (a preview with sample records kept apart), Review needed / With the team (nothing runs until approved).
   Routes: #made (the cards), #made?d=<module> (what it is, its checks, what it needs, its cost),
   #made?m=<module>&e=<entity> (records; a preview shows sample records only), ?r=<id> to open one, ?doc=<id> to print. */
(() => {
  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const ICON = {
    people: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8M4 21a8 8 0 0 1 16 0',
    doc: 'M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6',
    money: 'M3 7h18v10H3zM12 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5M6 10v4M18 10v4',
    calendar: 'M4 5h16v15H4zM4 10h16M8 3v4M16 3v4',
    note: 'M4 4h16v16H4zM8 8h8M8 12h8M8 16h5',
    shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6zM9 12l2 2 4-4',
    box: 'M21 8l-9-5-9 5 9 5zM3 8v8l9 5 9-5V8M12 13v8',
    chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
    clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18M12 7v5l3 3',
    chat: 'M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z',
    tools: 'M14.7 6.3a4 4 0 0 0-5.4 5.4L3 18l3 3 6.3-6.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.4-.6-.6-2.4z',
    leaf: 'M5 21c0-9 5-15 15-16-1 10-7 15-15 16M5 21l8-8',
    truck: 'M3 6h11v10H3zM14 9h4l3 3v4h-7M7 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4M17 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4',
    cart: 'M3 4h2l2.4 11h10.2L20 8H6.2M9 20a1 1 0 1 0 0-2 1 1 0 0 0 0 2M17 20a1 1 0 1 0 0-2 1 1 0 0 0 0 2',
    home: 'M3 11l9-7 9 7M5 10v10h14V10M10 20v-6h4v6',
    repeat: 'M17 2l4 4-4 4M3 11V9a3 3 0 0 1 3-3h15M7 22l-4-4 4-4M21 13v2a3 3 0 0 1-3 3H3',
    tag: 'M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8zM7.5 7.5h.01',
    store: 'M3 9l1.5-5h15L21 9v1.5a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0zM5 13v8h14v-8M10 21v-5h4v5',
  };
  // Each module's icon says what it is (B58): Rodo picks one; one he gave the plain box gets one by its name, then its purpose.
  const ICON_WORDS = [[/ship|deliver|freight|courier|transport|logistic/i, 'truck'], [/product|item|catalog|stock|inventor/i, 'tag'], [/purchas|supplier|buying|procure/i, 'cart'],
    [/wholesale|shop|store|retail|branch/i, 'store'], [/repair|service|maintenance|warrant|job|project/i, 'tools'], [/plant|garden|landscap|nursery|farm/i, 'leaf'], [/propert|villa|apartment|building/i, 'home'], [/subscri|renew|recurr/i, 'repeat'], [/invoice|bill|payment|expense|cash|money|budget/i, 'money'],
    [/contract|document|agreement|policy/i, 'doc'], [/customer|client|people|staff|member|contact|partner/i, 'people'], [/booking|appointment|schedule|calendar/i, 'calendar']];
  const iconPref = m => (m?.icon && m.icon !== 'box' && ICON[m.icon] ? m.icon : ICON_WORDS.find(([re]) => re.test(m?.name || ''))?.[1] || ICON_WORDS.find(([re]) => re.test(m?.purpose || ''))?.[1] || 'box');
  // B150 (QC 25 Dec): each module has its own icon (Branch costs and Wholesale both showed a shop). The oldest module
  // keeps its first choice; a later one takes its next match by name or purpose, else the first icon not used yet.
  let iconsFor = null, iconMap = new Map();
  const iconOf = m => {
    if (iconsFor !== V && V?.modules) {
      iconsFor = V; iconMap = new Map(); const used = new Set();
      const order = [...V.modules].filter(x => x.status !== 'RETIRED').sort((a, b) => String(a.history?.[0]?.at || '').localeCompare(String(b.history?.[0]?.at || '')));
      for (const x of order) {
        const text = `${x.name || ''} ${x.purpose || ''}`;
        const pick = [iconPref(x), ...ICON_WORDS.filter(([re]) => re.test(text)).map(w => w[1]), ...Object.keys(ICON).filter(k => k !== 'box')].find(k => !used.has(k)) || iconPref(x);
        used.add(pick); iconMap.set(x.key, pick);
      }
    }
    return iconMap.get(m?.key) || iconPref(m);
  };
  const svg = (name, size = 22) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${ICON[name] || ICON.box}"/></svg>`;
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const days = (a, b) => Math.round((new Date(`${b}T00:00:00Z`) - new Date(`${a}T00:00:00Z`)) / 864e5);

  /* A list's name in the middle of a sentence (B76): "Search Doha costs", "1 Doha cost", not "doha costs". A word is
     lowered only when Rodo's own wording in this workspace writes it in lowercase somewhere ("Add product" makes
     Products "products"); a place or brand keeps its capital, and so do AED, VAT and iPhone. */
  let lowFor = null, lowSet = new Set();
  function lowWords() {
    if (lowFor === V) return lowSet;
    lowFor = V; lowSet = new Set();
    const add = t => { for (const w of String(t || '').match(/\p{L}+/gu) || []) if (w === w.toLowerCase()) lowSet.add(w); };
    for (const m of V?.modules || []) {
      add(m.name); add(m.purpose);
      for (const e of m.spec?.entities || []) {
        [e.name, e.plural, e.intro, e.empty, e.add].forEach(add);
        for (const f of e.fields || []) { add(f.label); add(f.help); (f.columns || []).forEach(c => add(c.label)); }
      }
    }
    return lowSet;
  }
  const low = t => String(t ?? '').split(/(\s+)/).map(w => {
    if (!/^\p{Lu}\p{Ll}+$/u.test(w)) return w;
    const set = lowWords(), l = w.toLowerCase();
    return [l, l.replace(/(es|s)$/, ''), `${l}s`, `${l}es`].some(x => set.has(x)) ? l : w;
  }).join('');
  let A = null, V = null, loading = false, busy = '', err = '', change = '', editing = null, editFor = null, copyFrom = null, q = '', autoDesigned = false, confirmRetire = '', designStart = 0, designAsk = '', ticker = null, poll = null, ask = null;

  const query = () => new URLSearchParams((location.hash.split('?')[1]) || '');
  const PREVIEW = ['TEST_MODE', 'TESTING', 'AWAITING_CUSTOMER'];
  /* Rodo designs in the background; the page follows the job the server keeps. */
  const designing = () => busy === 'design' || V?.job?.status === 'running';
  /* What Rodo built in his last finished design comes first, so the owner sees what they asked for (same as the iPhone app). */
  const newestFirst = ms => { const fresh = V?.job?.status === 'done' ? V.job.placed || [] : []; return [...ms].sort((a, b) => fresh.includes(b.key) - fresh.includes(a.key)); };
  const jobFailed = () => V?.job?.status === 'failed' && Date.now() - Date.parse(V.job.started_at) < 15 * 60e3 ? V.job.error : '';
  function follow() {
    const j = V?.job;
    if (j?.status === 'running') { designStart = Date.parse(j.started_at) || designStart; designAsk = j.change || ''; }
    // Between two modules of one plan nothing runs for a moment: keep looking while any is still to come.
    if (j?.status === 'running' || V?.queue?.length) { if (!poll) poll = setTimeout(() => { poll = null; if (/^#(made|modules|rodo)\b/.test(location.hash)) load({ quiet: true }); }, 3000); }
  }
  /* While Rodo works, the page only redraws when something changed, so the tile he is painting keeps moving. */
  const sig = () => JSON.stringify([V?.job?.id, V?.job?.status, V?.queue, V?.unmade, (V?.modules || []).map(m => `${m.key}:${m.status}:${m.version}`), (V?.records || []).length]);
  const inChat = () => /^#rodo\b/.test(location.hash);
  const modOf = key => V?.modules.find(x => x.key === key) || null;
  // B82: a list a teammate's modules link to but their role does not use comes as names only, for choosing; never listed.
  const listed = ms => ms.filter(m => !m.linked);
  const usable = m => m && (m.status === 'ACTIVE' || PREVIEW.includes(m.status));
  /* Switched on and waiting only for its data choice (start fresh or import): a new, empty module. */
  const startsEmpty = m => m?.status === 'ACTIVE' && m.gate?.length === 1 && m.data?.status === 'needed';
  /* A preview shows only its sample records; a live module only real ones. */
  const records = (app, entity) => { const sb = PREVIEW.includes(modOf(app)?.status); return (V?.records || []).filter(r => r.app === app && r.entity === entity && !!r.sandbox === sb && !r.locked); };
  const byId = id => (V?.records || []).find(r => r.id === id);
  const findEntity = ref => { const [m, e] = String(ref).split('.'); return modOf(m)?.spec.entities.find(x => x.key === e) || null; };
  // A record named by a date or a figure reads as one (29 Dec 2026, not 2026-12-29).
  // B142: a record whose name is empty is named by its number, else its first date ("WC-2611001", not "(no name)").
  const filledIn = (rec, f) => f && rec?.values?.[f.key] != null && rec.values[f.key] !== '';
  const titleOf = (rec, entity, depth = 0) => {
    let f = entity?.fields?.find(x => x.key === entity.title);
    if (!filledIn(rec, f) && entity?.fields) f = [codeOf(entity), entity.fields.find(x => x.type === 'date')].find(x => filledIn(rec, x)) || f;
    const v = f ? rec?.values?.[f.key] : rec?.values?.[entity?.title];
    if (v == null || v === '') return '(no name)';
    // Named by a link (a delivery by its shop): the linked record's own name, never its id (28 Dec 2026).
    if (f?.type === 'ref') { const r = byId(v); return r && depth < 3 ? titleOf(r, findEntity(f.ref), depth + 1) : '(no name)'; }
    return f?.type === 'date' ? A.date(v, true) : ['money', 'number'].includes(f?.type) ? show(f, v, rec) : String(v);
  };
  const movesOthers = () => (V?.modules || []).some(m => m.spec?.books?.length || m.spec?.rules?.length || (m.spec?.entities || []).some(e => e.fields.some(f => f.rollup)));
  const upsert = rec => { V.records = [...V.records.filter(r => r.id !== rec.id), rec]; };
  const NEW_REF = '__new__'; // the "+ New …" choice in a link field
  let dirtyFor = null; // the record whose form has typed work not saved yet
  let typed = null; // what was typed when Save was pressed, so a save that is refused gives it all back
  let dirtyHref = ''; // where that form is
  /* B101: every way out of a form with typed work asks first, as its own Back and Cancel do: the tab bar, the sidebar,
     any link, the browser's Back (and a phone's swipe back), and closing or reloading the tab. Kept, the form stays as
     it was, with what was typed. The router (workspace.js) and this page both ask holdNav, which asks once a change. */
  const unsaved = () => !!dirtyFor && dirtyFor === editing && !!document.getElementById('mf-form');
  let navAnswer = null, navBack = '', navLen = history.length;
  function holdNav() {
    if (navAnswer !== null) return navAnswer;
    const settle = v => { navAnswer = v; setTimeout(() => { navAnswer = null; }, 0); return v; };
    if (navBack) { const back = location.href === navBack; navBack = ''; if (back) { navLen = history.length; return settle(true); } }
    if (!unsaved() || location.href === dirtyHref) { navLen = history.length; return false; }
    if (confirm('Discard your unsaved changes?')) { dirtyFor = null; navLen = history.length; return settle(false); }
    // Kept: back to the form's address without drawing the page again (a link moved forward, Back moved back).
    navBack = dirtyHref;
    if (history.length > navLen) history.back(); else history.forward();
    setTimeout(() => { if (navBack && location.href !== navBack) { history.replaceState(history.state, '', navBack); navBack = ''; } }, 400);
    return settle(true);
  }

  /* A money field's currency: fixed by its label (currency_code), or the record's own currency choice (currency_field). */
  const curOf = (f, rec) => f.currency_code || (f.currency_field && /^[A-Z]{3}$/.test(rec?.values?.[f.currency_field] || '') ? rec.values[f.currency_field] : undefined);
  /* B62 and B48: how a typed figure reads when nobody is typing in it (28,969.60, not 28969.6). Money says its currency
     once, in the field, so the label drops a code at its end ("Freight AED" → "Freight"), unless that code names
     another currency than the field's: then the figure shows without one and the label keeps it. */
  const numLook = (f, rec) => {
    if (f.type !== 'money') return { kind: 'number' };
    const code = (A.money(0, curOf(f, rec)).match(/[A-Z]{3}/) || [''])[0], said = (String(f.label).match(/\s\(?([A-Z]{3})\)?$/) || [])[1];
    return said && said !== code ? { kind: 'amount' } : { kind: 'money', code, strip: !!said };
  };
  const numShow = (kind, code, v) => {
    if (v == null || v === '' || !Number.isFinite(Number(v))) return '';
    const x = Number(v);
    if (kind === 'money') return A.money(x, code || undefined);
    if (kind === 'amount') return x.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    return x !== 0 && Math.abs(x) < 1 ? x.toLocaleString('en-GB', { maximumSignificantDigits: 4 }) : x.toLocaleString('en-GB', { maximumFractionDigits: 6 });
  };
  const moneyLabel = (f, rec) => (f.type === 'money' && numLook(f, rec).strip ? listLabel(f) : f.label);
  const numWrap = (el, kind, code, v) => `<span class="mf-num" data-kind="${kind}"${code ? ` data-cur="${esc(code)}"` : ''} data-show="${esc(numShow(kind, code, v))}">${el}</span>`;
  // A worked-out figure in a row is as wide as its value, so AED 1,100.00 is never cut.
  const calcWidth = t => `${Math.max(5, String(t).length + 1)}ch`;
  const dateY = v => { const d = new Date(`${String(v).slice(0, 10)}T12:00:00`); return Number.isNaN(d.getTime()) ? String(v) : new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }).format(d); };
  function show(f, v, rec) {
    if (v == null || v === '') return '';
    if (f.type === 'money') return A.money(v, curOf(f, rec));
    // A small amount keeps its digits (0.0003 kg per person, not 0).
    if (f.type === 'number') { const n = Number(v); return n !== 0 && Math.abs(n) < 1 ? n.toLocaleString('en-GB', { maximumSignificantDigits: 4 }) : n.toLocaleString('en-GB'); }
    // B149 (QC 25 Dec): a date always says its year (23 Dec 2026), so dates of this year and the next read alike.
    if (f.type === 'date') return dateY(v);
    if (f.type === 'yesno') return v ? 'Yes' : 'No';
    if (f.type === 'image') return 'Photo';
    if (f.type === 'file') return v?.name || 'Document';
    if (f.type === 'lines') return Array.isArray(v) ? `${v.length} ${v.length === 1 ? 'item' : 'items'}` : '';
    if (f.type === 'ref') { const r = byId(v); return r ? titleOf(r, findEntity(f.ref)) : ''; }
    return String(v);
  }
  /* period and due: the status words come from the design. */
  // SPEC 5f (B165): a due date is also done while a choice holds a value that finishes the record (Paid, Cancelled).
  // SPEC 5f (28 Dec 2026): a figure there (Still owed) is finished once nothing is left, written "0": 0 or below.
  const stateWord = v => (typeof v === 'boolean' ? (v ? 'yes' : 'no') : typeof v === 'number' && v <= 0 ? '0' : String(v ?? ''));
  const isFigure = f => ['number', 'money'].includes(f?.type);
  const doneWords = (d, e) => (isFigure(e.fields.find(f => f.key === d.done_when.field)) ? 'nothing is left to pay' : orWords(d.done_when.values));
  const doneWhen = d => (d?.done_when?.field && Array.isArray(d.done_when.values) && d.done_when.values.length ? d.done_when : null);
  const orWords = vs => (vs.length > 1 ? `${vs.slice(0, -1).join(', ')} or ${vs[vs.length - 1]}` : vs.join(''));
  const dueDone = (d, v) => !!(d.done && v[d.done]) || !!(doneWhen(d) && d.done_when.values.includes(stateWord(v[d.done_when.field])));
  function status(rec, e) {
    const v = rec.values || {}, t = today();
    // An end date alone is enough: a vehicle's insurance has an expiry but often no start typed in (case 02, row 103).
    if (e.period && v[e.period.end]) {
      if (v[e.period.end] < t) return [e.period.ended, 'muted'];
      if (v[e.period.start] && v[e.period.start] > t) return null;
      const left = days(t, v[e.period.end]);
      return left <= e.period.soon_days ? [`${e.period.soon} · ${left === 0 ? 'today' : `${left} day${left === 1 ? '' : 's'}`}`, 'warn'] : [e.period.active, 'ok'];
    }
    if (e.due && v[e.due.field] && !dueDone(e.due, v) && v[e.due.field] < t) return [`${e.due.label} · ${days(v[e.due.field], t)}d`, 'bad'];
    return null;
  }
  const chip = s => s ? `<span class="ws-chip ${s[1]}">${esc(s[0])}</span>` : '';

  async function load({ quiet = false } = {}) {
    loading = true;
    const was = quiet ? sig() : '', before = V?.job;
    try {
      V = await A.call('/api/ws/made'); err = ''; follow();
      // B43: the module Rodo was making is ready (or could not be made): his message and the chat's name show at once.
      if (before?.status === 'running' && V?.job?.id === before.id && V.job.status !== 'running') window.BLAssistant?.reloadChat?.();
    } catch (x) { if (!x.quiet) err = x.message; }
    finally {
      loading = false;
      // In Rodo's chat only the module cards change, never the chat itself, so the owner's typing is not interrupted.
      if (inChat()) fillChat(document);
      else if (!quiet || sig() !== was) redraw();
    }
  }
  /* A refresh nobody asked for never redraws a form being typed in: closing or saving the form draws the page again. */
  const redraw = () => { if (!unsaved()) A.draw(); };
  async function act(kind, fn) {
    if (busy) return;
    busy = kind; err = ''; A.draw();
    try { await fn(); } catch (x) { if (!x.quiet) err = x.message; }
    finally { busy = ''; A.draw(); }
    // On a phone the reason sat under the Save bar (28 Dec 2026): it is brought to where the eye is.
    if (err) requestAnimationFrame(() => document.querySelector('.mf-form .mf-err')?.scrollIntoView({ block: 'center' }));
  }
  const errorRow = () => (err || jobFailed()) ? `<p class="mf-err" role="alert">${esc(err || jobFailed())}</p>` : '';
  const errOnly = () => err ? `<p class="mf-err" role="alert">${esc(err)}</p>` : '';
  const post = (key, what, body = {}) => act(`${what}:${key}`, async () => { V = await A.call(`/api/ws/made/m/${encodeURIComponent(key)}/${what}`, body); });

  /* ---------- the state of a module, in the owner's words ---------- */
  const setupNeeded = m => (m.spec.needs || []).some(n => n.essential && V.registry?.capabilities.find(c => c.id === n.capability)?.availability === 'setup');
  function state(m) {
    switch (m.status) {
      // New and empty (only its data choice open): adding the first record starts it fresh, as in the iPhone app.
      case 'ACTIVE': if (startsEmpty(m)) return { word: 'New', tone: 'ok', line: m.purpose, action: 'Open module', href: `#made?m=${m.key}` };
        if (m.gate?.length) return { word: 'Data setup needed', tone: 'warn', line: m.gate[0], action: 'Set up its data', href: '#delivery?tab=data' };
        return { word: 'Ready', tone: 'ok', line: m.purpose, action: 'Open module', href: `#made?m=${m.key}` };
      case 'TESTING': return { word: 'Testing', tone: 'testing', line: 'You are trying it with sample records. Approve it when it works for you.', action: 'Continue testing', href: `#made?d=${m.key}` };
      case 'TEST_MODE': case 'AWAITING_CUSTOMER': return { word: 'Test mode', tone: 'test', line: 'Try it with sample records first. Nothing here touches your real records.', action: 'Explore test mode', href: `#made?d=${m.key}` };
      case 'REVIEW_REQUIRED': return setupNeeded(m)
        ? { word: 'Setup needed', tone: 'warn', line: 'A connection has to be set up and approved before it can work.', action: 'View setup', href: `#made?d=${m.key}` }
        : { word: 'Review needed', tone: 'warn', line: 'It needs something the platform does not do yet, so the team reviews it first.', action: 'Explore review request', href: `#made?d=${m.key}` };
      case 'AWAITING_INTERNAL_REVIEW': return { word: 'With the team', tone: 'muted', line: 'The team is reviewing it. Nothing runs or costs anything meanwhile.', action: 'View request', href: `#made?d=${m.key}` };
      case 'APPROVED': return { word: 'Approved', tone: 'ok', line: 'The team approved it.', action: 'View details', href: `#made?d=${m.key}` };
      case 'BLOCKED': return { word: 'Not possible yet', tone: 'muted', line: 'The team could not take this on yet.', action: 'View details', href: `#made?d=${m.key}` };
      case 'DISABLED': return { word: 'Off', tone: 'muted', line: 'Switched off. Its records are kept.', action: 'View details', href: `#made?d=${m.key}` };
      default: return { word: m.status.toLowerCase().replace(/_/g, ' '), tone: 'muted', line: m.purpose, action: 'View details', href: `#made?d=${m.key}` };
    }
  }


  /* ---------- while Rodo designs: he talks you through his real steps, in chat ---------- */
  const face = size => (window.Voice?.avatar ? Voice.avatar(size, 'thinking') : A.avatar(size));
  function talk() {
    const items = V?.agreed || [];
    const n = V?.agreedCount ?? items.length; // the server sends at most 30 titles, and the full count
    return [
      [0, designAsk ? `Got it: “${designAsk}”. Let me work out the best way to do that.` : `I’m reading the ${n || ''} thing${n === 1 ? '' : 's'} we agreed in the interview.`.replace('  ', ' '), true],
      [4, 'Now I’m working out which modules you need and what each one should keep.'],
      [10, 'I’m checking every need against what the platform can already do, so I never promise something that doesn’t work.'],
      [18, 'Writing the lists, fields, dates and documents in your words.'],
      [30, 'Last step: the platform’s rules check risk and cost. Simple modules switch on straight away; anything new waits for a try or the team.'],
    ];
  }
  function loaderView() {
    const items = designAsk ? [] : (V?.agreed || []);
    return `<section class="mf-talk" aria-live="polite" aria-busy="true">
      <div class="mf-talk-head">${face(44)}<div><b>BaseLattice</b><small id="mf-talk-state">${designAsk ? 'Working on your request' : 'Designing your modules'}</small></div></div>
      <div class="mf-load-bar" role="progressbar" aria-label="Progress" aria-valuemin="0" aria-valuemax="100"><span id="mf-load-fill"></span></div>
      <div class="mf-talk-log">
        ${designAsk ? `<p class="mf-bub me">${esc(designAsk)}</p>` : ''}
        ${talk().map(([at, text, reading], i) => `<div class="mf-bub-row" data-at="${at}" hidden><p class="mf-bub">${esc(text)}${reading && items.length ? `<span class="mf-read"><small>Reading now</small><b id="mf-load-item">${esc(items[0])}</b></span>` : ''}</p></div>`).join('')}
        <div class="mf-bub-row"><p class="mf-bub mf-typing" aria-label="BaseLattice is typing"><i></i><i></i><i></i></p></div>
      </div>
      <p class="mf-small">Usually 20 to 40 seconds. You can leave this page; the result is saved.</p></section>`;
  }
  /* Moves the chat without redrawing the page (so focus and scroll stay put). */
  function tickLoader() {
    const root = document.querySelector('.mf-talk');
    if (!root || !designing()) { clearInterval(ticker); ticker = null; return; }
    const sec = (Date.now() - designStart) / 1000;
    root.querySelectorAll('[data-at]').forEach(row => { const show = sec >= +row.dataset.at; if (row.hidden === show) row.hidden = !show; });
    // Eases towards 95% and waits there; never claims to be finished before Rodo answers.
    const pct = Math.min(95, 95 * (1 - Math.exp(-sec / 22)));
    const fill = root.querySelector('#mf-load-fill'); if (fill) fill.style.width = `${pct.toFixed(1)}%`;
    root.querySelector('[role=progressbar]')?.setAttribute('aria-valuenow', String(Math.round(pct)));
    const items = V?.agreed || [], item = root.querySelector('#mf-load-item');
    if (item && items.length) { const t = items[Math.floor(sec / 2.2) % items.length]; if (item.textContent !== t) item.textContent = t; }
  }
  /* What Rodo says once the design is in: counted from the states the server decided, never from the AI. */
  function summaryLine() {
    const ms = V.modules, ready = ms.filter(m => m.status === 'ACTIVE').length, test = ms.filter(m => PREVIEW.includes(m.status)).length;
    const review = ms.filter(m => ['REVIEW_REQUIRED', 'AWAITING_INTERNAL_REVIEW', 'APPROVED'].includes(m.status)).length;
    const held = ms.filter(m => m.status === 'ACTIVE' && m.features.some(f => !f.active)).length;
    const parts = [ready && `${ready} ${ready === 1 ? 'is' : 'are'} ready to use now`, test && `${test} ${test === 1 ? 'is' : 'are'} ready to try with sample records first`, review && `${review} need${review === 1 ? 's' : ''} the team’s review before ${review === 1 ? 'it' : 'they'} can work`].filter(Boolean);
    return parts.length ? `${parts.join(', ').replace(/, ([^,]*)$/, ' and $1')}.${held ? ` ${held === 1 ? 'One has' : `${held} have`} an extra that waits for the team; the rest of ${held === 1 ? 'it' : 'them'} works.` : ''} Nothing has been bought or charged.` : '';
  }
  /* Step 3 of 3: only after the business onboarding and the feature interview. */
  function lockedView() {
    const iv = V.steps?.interview || 'new';
    const two = iv === 'review' ? 'Check what BaseLattice noted and agree it' : iv === 'new' ? 'Start the interview' : 'Carry on the interview';
    return `<div class="mf"><section class="mf-talk">
      <div class="mf-talk-head">${A.avatar(44)}<div><b>BaseLattice</b><small>Made for you</small></div></div>
      <div class="mf-talk-log"><p class="mf-bub">I design your modules once I understand what your business needs. That comes from our interview, so let’s finish that first.</p></div>
      <ol class="mf-steps">
        <li class="done"><span aria-hidden="true">✓</span><div><b>Your business</b><small>Onboarding done.</small></div></li>
        <li class="now"><span aria-hidden="true">2</span><div><b>What you need</b><small>${iv === 'review' ? 'BaseLattice has noted your needs. Check and agree them.' : 'BaseLattice interviews you about how you work.'}</small></div><a class="ws-btn primary" href="#interview">${esc(two)}</a></li>
        <li><span aria-hidden="true">3</span><div><b>Made for you</b><small>BaseLattice builds your modules from what you agreed.</small></div></li>
      </ol></section></div>`;
  }
  const design = body => { designStart = Date.now(); designAsk = body.change || ''; return act('design', async () => { V = await A.call('/api/ws/made/design', body); follow(); }); };


  /* ---------- #made?ask=<key>&l=<label>: ask the team for a feature that is not set up ---------- */
  function askView(key, label) {
    if (!ask || ask.key !== key) {
      ask = { key, label, conv: Math.random().toString(36).slice(2, 12).padEnd(8, '0'), msgs: [], done: false, note: null };
      setTimeout(() => askSend(''), 0);
    }
    const prior = V?.asked?.[key];
    return `<div class="mf"><p><a class="ws-link" href="#modules">← Modules</a></p><section class="mf-talk">
      <div class="mf-talk-head">${A.avatar(44)}<div><b>BaseLattice</b><small>${esc(label)} · not set up yet</small></div></div>
      ${prior && !ask.note ? `<p class="mf-small">You already asked for this (“${esc(prior.title)}”). Anything new is added as another note.</p>` : ''}
      <div class="mf-talk-log" id="mf-ask-log">${ask.msgs.map(m => `<div class="mf-bub-row"><p class="mf-bub${m.role === 'me' ? ' me' : ''}">${esc(m.text)}</p></div>`).join('')}
        ${busy === 'ask' ? '<div class="mf-bub-row"><p class="mf-bub mf-typing" aria-label="BaseLattice is typing"><i></i><i></i><i></i></p></div>' : ''}</div>
      ${ask.note ? `<div class="mf-note-card"><small>Noted for the team</small><b>${esc(ask.note.title)}</b><p>${esc(ask.note.details.split('\n\n')[0])}</p><p class="mf-small">Nothing is switched on or charged. The team will look at it and you’ll see the answer in <a class="ws-link" href="#setup">Setup &amp; requests</a>.</p></div>`
        : `<form class="mf-ask" id="mf-ask"><label class="vh" for="mf-ask-text">Your answer</label><textarea id="mf-ask-text" rows="2" maxlength="600" placeholder="Type your answer" ${busy ? 'disabled' : ''}></textarea><button class="ws-btn primary" type="submit" ${busy || !ask.msgs.length ? 'disabled' : ''}>Send</button></form>`}
      ${errorRow()}</section></div>`;
  }
  function askSend(text) {
    if (!ask || ask.done) return;
    if (text) ask.msgs.push({ role: 'me', text });
    const cur = ask;
    act('ask', async () => {
      const out = await A.call('/api/ws/made/ask', { key: cur.key, label: cur.label, conv: cur.conv, messages: cur.msgs });
      if (ask !== cur) return;
      cur.msgs.push({ role: 'rodo', text: out.reply });
      if (out.done) { cur.done = true; cur.note = out.note; V = null; load(); }
    }).then(() => { document.querySelector('#mf-ask-text')?.focus(); const log = document.querySelector('#mf-ask-log'); if (log) log.scrollTop = log.scrollHeight; });
  }
  /* For the Modules page: has the owner already asked for this one? */
  const asked = (api, key) => { A = api; if (!V && !loading) load(); return V?.asked?.[key] || null; };

  /* ---------- the Modules page: what is made for you ---------- */
  /* Rodo made these, so they carry his magic: a "New" label until the owner opens one (or for a week),
     and the purpose types itself in the first time it is shown. Still with Reduce Motion on. */
  const reduceMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  const store = (k, v) => { try { if (v === undefined) return JSON.parse(localStorage.getItem(k) || '[]'); localStorage.setItem(k, JSON.stringify(v.slice(-100))); } catch { return []; } };
  const typedSeen = () => store('bl-mf-typed') || [];
  const openedSeen = () => store('bl-mf-opened') || [];
  const madeAt = m => [...(m.history || [])].reverse().find(h => h.to === 'ACTIVE')?.at;
  /* B90: for a teammate "New" means made since their last visit. On their first visit every module is new to them, so
     none is marked (a tag on every tile says nothing). */
  let visitBefore = null;
  const lastVisit = () => {
    if (visitBefore === null) { try { visitBefore = Number(localStorage.getItem('bl-mf-visit')) || 0; localStorage.setItem('bl-mf-visit', String(Date.now())); } catch { visitBefore = 0; } }
    return visitBefore;
  };
  const isNew = m => {
    const at = Date.parse(madeAt(m) || '');
    if (openedSeen().includes(m.key)) return false;
    // B150: a module with records is in use already (opened on another device too): never "New".
    if (m.spec?.entities?.some(e => records(m.key, e.key).length)) return false;
    if (teammate()) { const before = lastVisit(); return !!before && !!at && at > before; }
    return !at || Date.now() - at < 7 * 864e5;
  };
  function typeIn() {
    const els = [...document.querySelectorAll('[data-mf-type]')];
    if (!els.length) return;
    store('bl-mf-typed', [...typedSeen(), ...els.map(el => el.dataset.mfType)]);
    els.forEach((el, k) => {
      const words = el.textContent.split(' ');
      el.removeAttribute('data-mf-type'); el.setAttribute('aria-label', el.textContent);
      el.innerHTML = words.map(w => `<span class="mf-w">${esc(w)}</span>`).join(' ');
      el.querySelectorAll('.mf-w').forEach((w, i) => { w.style.animationDelay = `${0.25 + k * 0.35 + i * 0.055}s`; });
    });
  }
  document.addEventListener('click', e => {
    const t = e.target.closest?.('[data-mf-open]'); if (t) store('bl-mf-opened', [...openedSeen(), t.dataset.mfOpen]);
    // Create a module: straight to Rodo, the message goes by itself, and Rodo asks what it should keep.
    if (e.target.closest?.('[data-mf-create]')) { const B = window.BLAssistant; B?.ask ? B.ask('I need a new module.') : B?.bar?.('Make a module for '); }
    const again = e.target.closest?.('[data-mf-build]'); if (again) build(again.dataset.mfBuild);
    // B06: Try again on Modules: the same change, or the first modules from the interview; a refusal shows at once.
    const later = e.target.closest?.('[data-mf-unmade]'); if (later && A && !busy) design({ unmade: later.dataset.mfUnmade }).finally(() => load({ quiet: true }));
    const give = e.target.closest?.('[data-mf-give]'); if (give && A && !busy) giveRole(give.dataset.mfGive);
    if (e.target.closest?.('[data-mf-retry]') && A && !busy) { const j = V?.job; design(j?.change ? { change: j.change } : {}).finally(() => load({ quiet: true })); }
  });
  /* brief: on Modules, only the icon, the name and how many records (23 Dec 2026: "make it minimal"). */
  function tileOf(m, brief) {
    const n = m.spec.entities.reduce((s, e) => s + records(m.key, e.key).length, 0);
    const lists = m.spec.entities.map(e => e.plural).join(' · ');
    if (m.gate?.length && !startsEmpty(m)) return `<a class="mf-tile mf-off" href="#delivery?tab=data" aria-label="${esc(m.name)}: data setup needed"><span class="ws-mod-ic">${svg(iconOf(m))}</span><span class="mf-tile-txt"><strong>${esc(m.name)}</strong><span class="mf-tile-p">${esc(m.gate[0])}</span><small>Set up its data first</small></span></a>`;
    const fresh = isNew(m), typed = !typedSeen().includes(m.key);
    return `<a class="mf-tile mf-ai${fresh ? ' mf-new' : ''}" href="#made?m=${esc(m.key)}" data-mf-open="${esc(m.key)}" title="${esc(m.purpose)}"><span class="ws-mod-ic">${svg(iconOf(m))}</span><span class="mf-tile-txt"><span class="mf-tile-top"><strong>${esc(m.name)}</strong>${fresh ? '<span class="mf-new-tag"><i aria-hidden="true"></i>New</span>' : ''}</span>${brief ? '' : `<span class="mf-tile-p"${typed && !reduceMotion() ? ` data-mf-type="${esc(m.key)}"` : ''}>${esc(m.purpose)}</span>`}<small>${n ? `${n.toLocaleString('en-GB')} record${n === 1 ? '' : 's'}` : 'No records yet'}${!brief && m.spec.entities.length > 1 ? ` · ${esc(lists)}` : ''}</small></span></a>`;
  }

  /* ---------- Rodo paints a module in while he makes it (22 Dec 2026) ----------
     On Modules and in Rodo's chat, under the request the owner added: the tile appears at once with the name
     they asked for, its lines fill in as he works, and it becomes the real module when he is done. */
  const BUILD = 'Build what I just agreed: ';
  const buildText = summary => `${BUILD}${String(summary || '').replace(/\s+/g, ' ').trim()}`.slice(0, 600);
  const sameAsk = (a, b) => String(a || '').replace(/\s+/g, ' ').trim().slice(0, 590) === String(b || '').replace(/\s+/g, ' ').trim().slice(0, 590);
  let building = '', buildErr = null, paintTicker = null;
  function askedFor(change) {
    let t = String(change || '').replace(/^Build what I just agreed:\s*/i, '').replace(/\s+/g, ' ').trim();
    // The next module of a whole design made in parts (server nextInQueue): "…of this business: <name>: <what>".
    const next = t.match(/^Make the next module of this business:\s*([^:]+):/i); if (next) t = next[1].trim();
    const changing = /^change\b/i.test(t);
    let name = changing ? t.replace(/^change\s+/i, '').split(':')[0] : t.replace(/^(?:please\s+)?(?:make|create|build|add|set up)\s+(?:me\s+)?(?:an?\s+|the\s+)?/i, '').replace(/\s+(?:module|list|tracker)s?$/i, '');
    name = name.replace(/[.!]+$/, '').trim();
    if (name.length > 60) name = `${name.slice(0, 57).trim()}…`;
    return { name: name ? name[0].toUpperCase() + name.slice(1) : 'Your module', changing };
  }
  const PAINT = [[0, 'Reading what you asked for'], [4, 'Choosing the lists and fields'], [10, 'Checking what the platform can do'], [18, 'Writing it in your words'], [30, 'Last checks before it switches on']];
  const paintAt = () => {
    const sec = Math.max(0, (Date.now() - (designStart || Date.parse(V?.job?.started_at) || Date.now())) / 1000);
    return { pct: `${Math.min(95, 8 + 87 * (1 - Math.exp(-sec / 22))).toFixed(1)}%`, step: `${PAINT.filter(([at]) => sec >= at).at(-1)[1]}…` };
  };
  function paintTile(change) {
    const many = !change, { name, changing } = many ? { name: 'Your modules', changing: false } : askedFor(change), { pct, step } = paintAt();
    if (!paintTicker) setTimeout(() => { if (!paintTicker) paintTicker = setInterval(tickPaint, 900); }, 0);
    const home = homeHash() === '#modules';
    return `<a class="mf-tile mf-paint" href="${home ? '#modules' : '#made'}" data-mf-paint-tile style="--p:${pct}" aria-label="BaseLattice is ${changing ? 'changing' : 'making'} ${esc(name)}. ${home ? 'It opens here when it is ready.' : 'Open Made for you to follow along.'}">
      <span class="ws-mod-ic mf-paint-ic" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M12 1l2.6 8.4L23 12l-8.4 2.6L12 23l-2.6-8.4L1 12l8.4-2.6z"/></svg></span>
      <span class="mf-tile-txt"><span class="mf-tile-top"><strong>${esc(name)}</strong><span class="mf-new-tag mf-paint-tag"><i aria-hidden="true"></i>${changing ? 'Changing' : 'Making'}</span></span>
      <span class="mf-paint-lines" aria-hidden="true"><i></i><i></i></span><small class="mf-paint-step">${esc(step)}</small></span></a>`;
  }
  /* Moves every painting tile on the screen without redrawing it, so the animation never jumps. */
  function tickPaint() {
    const tiles = document.querySelectorAll('[data-mf-paint-tile]');
    if (!tiles.length || !(designing() || building)) { clearInterval(paintTicker); paintTicker = null; return; }
    const { pct, step } = paintAt();
    tiles.forEach(t => { t.style.setProperty('--p', pct); const s = t.querySelector('.mf-paint-step'); if (s && s.textContent !== step) s.textContent = step; });
  }
  /* From Rodo's chat: the owner tapped Add on a module request, so Rodo starts making it straight away (as on the iPhone). */
  async function build(summary) {
    if (!A || !summary || building) return;
    building = buildText(summary); buildErr = null; designStart = Date.now(); designAsk = building;
    fillChat(document);
    const d = new Date(), p2 = n => String(n).padStart(2, '0');
    const now = `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}T${p2(d.getHours())}:${p2(d.getMinutes())}`, chat = window.BLAssistant?.chat?.();
    try {
      V = await A.call('/api/ws/made/design', { change: building, now, ...(typeof chat === 'string' && { chat }) }); err = ''; follow();
      // Already made (no background worker): Rodo's "Done" is in the chat now.
      if (V?.job && V.job.status !== 'running') window.BLAssistant?.reloadChat?.();
    }
    catch (x) { buildErr = { ask: building, why: x.quiet ? '' : x.message }; }
    finally { building = ''; if (inChat()) fillChat(document); else A.draw(); }
  }
  /* The card under the request in the chat: painting while Rodo works, then the module itself. */
  function chatCard(summary) {
    const ask = buildText(summary), j = V?.job;
    if (sameAsk(building, ask)) return ['making', paintTile(ask)];
    if (buildErr && sameAsk(buildErr.ask, ask)) return ['error', `<div class="mf-paint-fail"><p class="mf-err" role="alert">${esc(buildErr.why || 'BaseLattice could not start just now.')}</p><button type="button" class="ws-btn small" data-mf-build="${esc(summary)}">Try again</button></div>`];
    if (!j || !sameAsk(j.change, ask)) return ['', ''];
    if (j.status === 'running') return [`running:${j.id}`, paintTile(ask)];
    if (j.status === 'failed') return [`failed:${j.id}`, `<div class="mf-paint-fail"><p class="mf-err" role="alert">${esc(j.error || 'BaseLattice could not make it just now.')}</p><button type="button" class="ws-btn small" data-mf-build="${esc(summary)}">Try again</button></div>`];
    const made = (j.placed || []).map(modOf).filter(Boolean);
    return [`done:${j.id}:${made.map(m => m.status).join(',')}`, made.map(m => m.status === 'ACTIVE' ? tileOf(m) : `<a class="mf-tile" href="#made?d=${esc(m.key)}"><span class="ws-mod-ic">${svg(iconOf(m))}</span><span class="mf-tile-txt"><strong>${esc(m.name)}</strong><span class="mf-tile-p">${esc(state(m).line)}</span><small>${esc(state(m).word)}</small></span></a>`).join('')];
  }
  /* Fills the module cards and the import that Rodo's chat leaves room for. Only a card whose state changed is
     redrawn, so a painting tile keeps moving while the chat checks back. */
  const SAID = { making: 'BaseLattice is making it', running: 'BaseLattice is making it', done: 'Ready in Modules', failed: 'Not made yet', error: 'Not made yet' };
  function fillChat(root = document) {
    if (!A) return;
    if (!V) { if (!loading) load({ quiet: true }); return; }
    // B43: back in the chat while Rodo is still making a module: carry on checking, so the card moves on when he is done.
    if (designing()) follow();
    root.querySelectorAll('[data-mf-card]').forEach(slot => {
      const [state, html] = chatCard(slot.dataset.mfCard);
      const said = slot.previousElementSibling?.matches?.('.s') ? slot.previousElementSibling : null;
      if (said) { const k = state.split(':')[0], t = SAID[k] || 'Agreed'; if (said.textContent !== t) said.textContent = t; said.dataset.mf = k; }
      if (slot.dataset.state === state && slot.childElementCount === (html ? slot.childElementCount : 0)) return;
      const was = slot.dataset.state || '';
      slot.dataset.state = state; slot.innerHTML = html ? `<div class="mf-tiles mf-chat-tiles">${html}</div>` : '';
      // The line above the card says what happened, not "Rodo is making it" once it is made (case 02, rows 40, 62).
      const label = slot.previousElementSibling?.classList.contains('s') ? slot.previousElementSibling : null;
      if (label) label.textContent = state.startsWith('done') ? 'Ready · open it below' : state.startsWith('failed') || state === 'error' ? 'Not made yet' : label.textContent;
      if (state.startsWith('done')) setTimeout(typeIn, 0);
      // Made while the owner watched: bring the new card into view above the message bar.
      if (state.startsWith('done') && /^(making|running)/.test(was)) setTimeout(() => slot.scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }), 50);
    });
    const s = root.querySelector('[data-mf-imp-slot]'); if (s) fillImp(s);
  }

  // A teammate (staff.js) uses the modules: adds and changes records. Designing, changing and removing modules,
  // deleting records, imports, data setup and Rodo's chat stay with the owner, and are not shown to them.
  const teammate = () => A?.owner?.() === false;
  // B45: new workspaces (and teammates) have one modules page, the Modules home; older ones keep Made for you.
  const homeHash = () => '#modules'; // B150: one modules page
  function launcher(api, find = '', { create: withCreate = true, cannot: withCannot = true } = {}) {
    A = api;
    // B104: while Rodo's modules load (a second or more after a reload), their place shows waiting tiles, so nothing
    // looks gone.
    if (!V) { if (!loading) load(); return find ? '' : `<section class="ws-mod-group mf-group" aria-busy="true"><div class="mf-group-h"><p class="ws-mod-h">${teammate() ? 'Your lists' : 'Made for you'}</p></div><div class="mf-tiles">${'<div class="mf-tile mf-tile-wait" aria-hidden="true"><span class="mf-wait-ic"></span><span class="mf-wait-t"><span></span><span></span></span></div>'.repeat(3)}</div><p class="vh" role="status">Loading your modules…</p></section>`; }
    if (designing() || V.queue?.length) follow(); // back on Modules after another page: carry on looking
    const making = designing() ? paintTile(V.job?.change || designAsk) : building ? paintTile(building) : '';
    const still = teammate() || String(find || '').trim() ? '' : (V.queue || []).map(n => `<div class="mf-tile mf-off mf-next-tile"><span class="ws-mod-ic">${svg('box')}</span><span class="mf-tile-txt"><strong>${esc(n)}</strong><small>BaseLattice makes this one next</small></span></div>`).join('')
      + (V.unmade || []).map(n => `<div class="mf-tile mf-off mf-next-tile"><span class="ws-mod-ic">${svg('box')}</span><span class="mf-tile-txt"><strong>${esc(n)}</strong><small>Not made yet</small></span><button type="button" class="ws-btn small" data-mf-unmade="${esc(n)}" ${busy || designing() ? 'disabled' : ''}>Make it now</button></div>`).join('');
    const f = String(find || '').trim().toLowerCase();
    const on = newestFirst(listed(V.modules).filter(m => m.status === 'ACTIVE' && (!f || `${m.name} ${m.spec?.entities?.map(e => e.plural).join(' ') || ''}`.toLowerCase().includes(f)))).map(m => tileOf(m, true)).join('');
    const create = A.owner?.() === false || !withCreate ? '' : `<button type="button" class="mf-tile mf-create" data-mf-create title="Tell BaseLattice what to keep or track. It makes it in 1 to 3 minutes."><span class="ws-mod-ic mf-create-ic" aria-hidden="true"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg></span><span class="mf-tile-txt"><strong>Create a module</strong></span></button>`;
    // B150 (QC 25 Dec): one modules page. A module not on yet is a tile too, saying where it is (Test mode, With the
    // team, Off); its tile opens its page. "Made for you" (#made) has no second set of cards.
    const notOn = teammate() || f ? '' : listed(V.modules).filter(m => m.status !== 'ACTIVE' && m.status !== 'RETIRED').map(m => { const st = state(m); return `<a class="mf-tile mf-off" href="${esc(st.href)}" title="${esc(st.line)}"><span class="ws-mod-ic">${svg(iconOf(m))}</span><span class="mf-tile-txt"><span class="mf-tile-top"><strong>${esc(m.name)}</strong><span class="mf-state ${esc(st.tone)}">${esc(st.word)}</span></span></span></a>`; }).join('');
    // S05 (25 Dec 2026): a new workspace shows these under Being set up at the end of Modules (workspace.js requestsHere).
    const cannot = withCannot && !teammate() && !f && V.cannot?.length ? `<details class="mf-cannot"><summary>What BaseLattice can’t build (${V.cannot.length})</summary><p class="ws-small">Ask the team if you need these.</p><ul>${V.cannot.map(c => `<li><b>${esc(c.need)}</b><small>${esc(c.why)}</small></li>`).join('')}</ul></details>` : '';
    // B06: modules that could not be made (the first ones after the interview, or a change asked for today) say so here
    // with Try again, after a reload too; Rodo's message "Open Modules and tap Try again" now finds the button.
    const j = V.job, gone = !teammate() && !making && j?.status === 'failed' && !j.name && (!j.change || Date.now() - Date.parse(j.started_at) < 864e5) ? j : null;
    const failed = gone && !f ? `<div class="mf-paint-fail mf-fail-note"><p class="mf-err" role="alert"><b>${gone.change ? `Not made yet: “${esc(gone.change.length > 90 ? `${gone.change.slice(0, 89)}…` : gone.change)}”` : 'Your modules are not made yet'}</b><br>${esc(gone.error || 'BaseLattice could not make them just now.')}</p><button type="button" class="ws-btn small" data-mf-retry>Try again</button></div>` : '';
    if (f && !on) return '';
    // Hanan (24 Dec 2026): a teammate saw only Tasks and the owner was never told. Teammates whose role uses no
    // module are named here, with one tap to let that role use every module (each role still sees only what it may).
    const blind = !teammate() && !f && V.modules.some(m => m.status === 'ACTIVE') ? teamGaps() : '';
    if (!on && !notOn && !making && !still && !create && !failed) return teammate() && !f ? '<section class="ws-mod-group mf-group"><p class="ws-muted mf-none">No modules for you yet. The owner chooses which modules your role uses.</p></section>' : '';
    setTimeout(typeIn, 0);
    // Create a module is the first tile (23 Dec 2026); on Modules it is a button in the page head instead (25 Dec 2026).
    return `<section class="ws-mod-group mf-group"><div class="mf-group-h"><p class="ws-mod-h">${teammate() ? 'Your lists' : 'Made for you'}</p></div>${blind}${failed}<div class="mf-tiles">${create}${making}${on}${notOn}${still}</div>${cannot}</section>`;
  }

  /* The teammates whose role uses no module yet, by role: "Staff member can’t see any module yet." */
  function teamGaps() {
    const words = V.roleWords || {}, gaps = (V.team || []).filter(p => !p.modules);
    if (!gaps.length) return '';
    const roles = [...new Set(gaps.map(p => p.role))];
    return roles.map(r => {
      const names = gaps.filter(p => p.role === r).map(p => p.name), w = words[r] || r;
      return `<div class="mf-banner mf-team-gap" role="status">${A.avatar(30)}<span class="mf-gap-t"><b>${esc(andWords(names))} can’t see any module yet.</b> ${names.length === 1 ? 'They sign' : 'They all sign'} in as ${esc(w)}, and no module is given to ${esc(w)}. Inside each module ${esc(w)} still sees only what it may.</span>
        <span class="mf-gap-acts"><button type="button" class="ws-btn small primary" data-mf-give="${esc(r)}" ${busy ? 'disabled' : ''}>${busy === `give:${r}` ? 'Saving…' : `Let ${esc(w)} use every module`}</button></span></div>`;
    }).join('');
  }
  async function giveRole(role) {
    const mods = V.modules.filter(m => m.status === 'ACTIVE' && m.access && !m.access.roles.includes(role));
    await act(`give:${role}`, async () => {
      for (const m of mods) V = await A.call(`/api/ws/made/m/${encodeURIComponent(m.key)}/access`, { roles: [...m.access.roles, role] });
    });
    if (!err) A.toast(`Saved. ${(V.roleWords || {})[role] || role} uses every module now.`);
  }

  /* ---------- #made: the cards ---------- */
  function card(m) {
    const s = state(m);
    return `<article class="mf-card"><div class="mf-card-h"><span class="ws-mod-ic">${svg(iconOf(m))}</span><h3>${esc(m.name)}</h3><span class="mf-state ${s.tone}">${esc(s.word)}</span></div>
      <p>${esc(s.line)}</p>${m.status === 'ACTIVE' && m.features.some(f => !f.active) ? `<p class="mf-small">${m.features.filter(f => !f.active).length === 1 ? 'One extra waits' : 'Some extras wait'} for the team. The rest works now.</p>` : ''}${m.next ? `<p class="mf-small">A new version is ready to look at.</p>` : ''}
      <a class="ws-btn ${m.status === 'ACTIVE' ? 'primary' : ''} mf-wide" href="${esc(s.href)}">${esc(s.action)}</a></article>`;
  }
  const shape = m => m.spec.entities.map(e => `<div class="mf-ent"><b>${esc(e.plural)}</b><ul>${e.fields.map(f => `<li>${esc(f.label)}</li>`).join('')}</ul>
    ${[e.period && `Shows ${esc(e.period.active.toLowerCase())}, ${esc(e.period.soon.toLowerCase())} and ${esc(e.period.ended.toLowerCase())}`, e.due && `Flags ${esc(e.due.label.toLowerCase())}${doneWhen(e.due) ? ` unless ${esc(doneWords(e.due, e))}` : ''}`, e.document && `Prints a ${esc(e.document.name)} as PDF`].filter(Boolean).map(t => `<p class="mf-blk">${t}</p>`).join('')}</div>`).join('');

  function overview() {
    const mods = newestFirst(listed(V.modules)), cannot = V.cannot || [];
    if (!mods.length && !V.steps?.agreed && !designing()) return lockedView();
    // B150: Modules is the one modules page; #made (an old link, Back) goes there, unless Rodo is making the first ones.
    if (mods.length && !designing()) { setTimeout(() => { if (/^#made(\?|$)/.test(location.hash) && !query().get('m') && !query().get('d') && !query().get('ask')) location.replace('#modules'); }, 0); return '<p class="ws-muted">Opening…</p>'; }
    const said = mods.length ? [V.intro, summaryLine()].filter(Boolean).join(' ') : 'I’m ready to design your modules from what we agreed in the interview.';
    // Kept minimal (22 Dec 2026): a title and one short line, the cards, one "Tell Rodo" bar, and what
    // Rodo cannot build folded away.
    return `<div class="mf mf-min">
      <header class="mf-intro"><p class="mf-sub">${esc(mods.length ? summaryLine() || 'Modules BaseLattice made for your business.' : said)}</p></header>
      ${designing() ? loaderView() : ''}
      ${mods.length ? `<div class="mf-cards">${mods.map(card).join('')}</div>` : ''}
      ${errorRow()}
      <form class="mf-change" id="mf-change"><label for="mf-text" class="vh">${mods.length ? 'Need something else? Tell BaseLattice' : 'Anything BaseLattice should know first?'}</label>
        <div class="mf-bar"><textarea id="mf-text" rows="1" maxlength="600" placeholder="${mods.length ? 'Need something else? Tell BaseLattice…' : 'Anything BaseLattice should know first?'}">${esc(change)}</textarea>
        <button class="mf-go" type="submit" aria-label="${designing() ? 'BaseLattice is working it out' : mods.length ? 'Ask BaseLattice' : 'Design my modules'}" ${busy || designing() ? 'disabled' : ''}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button></div>
        <p class="mf-small">${designing() ? 'BaseLattice is working it out…' : 'BaseLattice builds what it can right away. Nothing is bought or switched on without you.'}</p></form>
      ${cannot.length ? `<details class="mf-cannot"><summary>What BaseLattice can’t build (${cannot.length})</summary><p class="ws-small">Ask the team if you need these.</p><ul>${cannot.map(c => `<li><b>${esc(c.need)}</b><small>${esc(c.why)}</small></li>`).join('')}</ul></details>` : ''}
    </div>`;
  }

  /* ---------- #made?d=…: one module, its checks and what it needs ---------- */
  const CHECK_WORD = { schema: 'Module design prepared', smoke: 'Tested with sample records', conflict: 'Fits with your other modules', isolation: 'Kept inside your workspace', permissions: 'Only you can use and change it', cost: 'No extra cost', capabilities: 'Everything it needs is available' };
  const capName = id => V.registry?.capabilities.find(c => c.id === id)?.name || 'Something the platform does not do yet';
  const andWords = list => (list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`);
  /* B82 (24 Dec 2026): who in the team uses a module. The owner ticks the roles; inside it each role sees only what it
     may (Sales no cost prices or profit, Store no prices or money). */
  const ROLE_HINT = { sales: 'No cost prices or profit', store: 'No prices or money', accounts: 'Every figure', member: 'No cost prices or profit' };
  function accessView(m) {
    if (!m.access || m.status === 'RETIRED') return '';
    const words = V.roleWords || { sales: 'Sales', store: 'Store', accounts: 'Accounts', member: 'App teammates' }, on = new Set(m.access.roles);
    // The people who sign in with each role, so the owner sees who a box leaves out (Hanan, 24 Dec 2026).
    const who = k => andWords((V.team || []).filter(p => p.role === k).map(p => p.name));
    return `<form class="mf-sec mf-access" id="mf-access"><h3>Who in your team uses it</h3>
      <p class="ws-small">You can always use and change it. A teammate sees only the modules their role is ticked for, and only what their role may see inside them.</p>
      <div class="mf-roles">${Object.entries(words).map(([k, w]) => `<label class="mf-role"><input type="checkbox" name="role" value="${esc(k)}"${on.has(k) ? ' checked' : ''}><span><b>${esc(w)}</b><small>${esc(ROLE_HINT[k] || '')}</small>${who(k) ? `<small class="mf-role-who">${on.has(k) ? '' : 'Can’t see it: '}${esc(who(k))}</small>` : ''}</span></label>`).join('')}</div>
      <div class="mf-acts"><button class="ws-btn" type="submit" ${busy ? 'disabled' : ''}>${busy === `access:${m.key}` ? 'Saving…' : 'Save'}</button></div></form>`;
  }
  /* A new version of a live module: what changes, and the step its level needs (instant, preview, team review). */
  function nextView(m, btn) {
    const n = m.next, lvl = n.level, changes = n.changes || [];
    const what = changes.length ? `<ul class="mf-checks">${changes.map(c => `<li class="ok"><span aria-hidden="true">•</span><div><b>${esc(c)}</b></div></li>`).join('')}</ul>` : '<p class="ws-small">No visible change to lists or fields.</p>';
    const step = n.status === 'APPROVED' ? { word: 'Approved by the team', tone: 'ok', line: 'The team approved this change. Switch it on when you are ready.', acts: [btn('apply-update', `Switch on version ${n.version}`, true)] }
      : n.status === 'AWAITING_INTERNAL_REVIEW' ? { word: 'With the team', tone: 'muted', line: `The team is reviewing this change${n.request?.at ? ` (sent ${esc(A.date(String(n.request.at).slice(0, 10)))})` : ''}. The current version keeps working.`, acts: [] }
      : n.status === 'BLOCKED' ? { word: 'Not possible yet', tone: 'muted', line: 'The team could not take this change on yet. The current version keeps working.', acts: [] }
      : lvl === 'instant' ? { word: 'Ready', tone: 'ok', line: 'Every check passed. You can use it now and go back if needed.', acts: [btn('apply-update', `Use version ${n.version}`, true)] }
      : lvl === 'test' ? { word: 'Preview needed', tone: 'test', line: 'Look at what changes below. Approve it to switch it on; until then the current version keeps working.', acts: [btn('approve-update', `Approve version ${n.version}`, true)] }
      : { word: 'Team review needed', tone: 'warn', line: `It needs something the platform does not do yet: ${esc((n.decision?.reasons || []).join(' '))}`, acts: [btn('request-update', 'Send to the team', true)] };
    // B99: a change that is not what the card said waits here; the owner sees the difference first.
    const differs = n.differs ? `<p class="mf-warn" role="note">Not what the card you agreed said: ${esc(n.differs)}. Look at the change before you switch it on, or discard it and ask BaseLattice again.</p>` : '';
    return `<section class="mf-sec mf-next" aria-label="Version ${n.version} waiting"><div class="mf-card-h"><h3>Version ${n.version}: your change</h3><span class="mf-state ${step.tone}">${esc(step.word)}</span></div>
      <p class="ws-small">${step.line}</p>${differs}${what}
      <div class="mf-acts">${step.acts.join('')}${n.status === 'AWAITING_INTERNAL_REVIEW' ? '' : btn('discard-update', 'Discard this change')}</div></section>`;
  }
  /* ---------- the daily Rodo run of a module (SPEC 10a): the team switches it on, the owner sets it ---------- */
  let runPoll = null;
  const money = v => `US$${Number(v || 0).toFixed(2)}`;
  const hourWord = h => `${String(h).padStart(2, '0')}:00`;
  function watchRun() {
    clearTimeout(runPoll); runPoll = null;
    if (!V?.modules.some(m => m.run?.job)) return;
    runPoll = setTimeout(async () => { try { V = await A.call('/api/ws/made'); } catch { /* the next draw shows the error */ } if (inChat()) fillChat(document); else redraw(); watchRun(); }, 5000);
  }
  function runPanel(m) {
    const r = m.run;
    if (!r) return '';
    // A new module that only waits for its data choice can run: Run now starts it fresh first, as in the iPhone app.
    const live = m.status === 'ACTIVE' && (!m.gate?.length || startsEmpty(m));
    const head = `<div class="mf-card-h"><h3>Daily BaseLattice run</h3><span class="mf-state ${r.granted && r.on ? 'ok' : 'muted'}">${r.granted ? (r.on ? 'On' : 'Off') : r.requested ? 'With the team' : 'Not on yet'}</span></div>`;
    const about = `<p class="ws-small">${esc(r.what)}. Every day BaseLattice adds new records for you to check. Nothing is posted or sent: you decide what happens with them.</p>`;
    if (!r.granted) {
      const reply = r.request?.status === 'declined' ? `<p class="mf-small">The team could not switch it on yet${r.request.reply ? `: ${esc(r.request.reply)}` : '.'}</p>` : '';
      return `<section class="mf-sec mf-run" aria-label="Daily BaseLattice run">${head}${about}
        <p class="ws-small">Each run is a paid AI call, so the team switches it on for your workspace first. You set a daily limit, and BaseLattice never goes past it.</p>${reply}
        ${r.requested ? '<p class="mf-small">The team has your request.</p>' : `<div class="mf-acts"><button type="button" class="ws-btn primary" data-mf-feature="ai_recurring" ${busy ? 'disabled' : ''}>Ask the team</button></div>`}</section>`;
    }
    const lists = m.spec.entities.map(x => `<option value="${esc(x.key)}" ${x.key === r.entity ? 'selected' : ''}>${esc(x.plural)}</option>`).join('');
    const hours = Array.from({ length: 24 }, (_, h) => `<option value="${h}" ${h === r.hour ? 'selected' : ''}>${hourWord(h)}</option>`).join('');
    const runs = (r.runs || []).map(x => `<li class="${x.ok ? 'ok' : 'wait'}"><span aria-hidden="true">${x.ok ? '✓' : '◌'}</span><div><b>${esc(A.date(x.day))} · ${x.made ? `${x.made} added` : 'nothing added'}</b><small>${x.by === 'owner' ? 'Run by you' : 'Daily run'} · ${money(x.usd)}${x.searches ? ` · ${x.searches} web ${x.searches === 1 ? 'search' : 'searches'}` : ''}${x.note ? ` · ${esc(x.note)}` : ''}</small></div></li>`).join('');
    const working = !!r.job;
    return `<section class="mf-sec mf-run" aria-label="Daily BaseLattice run">${head}${about}
      <form id="mf-run" class="mf-run-form" data-key="${esc(m.key)}">
        <label class="mf-run-on"><input type="checkbox" name="on" ${r.on ? 'checked' : ''}> Run every day</label>
        <label>What BaseLattice should make<textarea name="brief" rows="5" maxlength="1500" placeholder="For example: 5 short video ideas a day for Instagram Reels and YouTube Shorts about our product. Our audience is small business owners. Friendly, a little funny, no jargon.">${esc(r.brief)}</textarea></label>
        <div class="mf-run-row">
          <label>Add to<select name="entity">${lists}</select></label>
          <label>How many a day<input type="number" name="count" min="1" max="10" step="1" value="${esc(r.count)}"></label>
          <label>From<select name="hour">${hours}</select></label>
          <label>Daily limit (US$)<input type="number" name="daily_usd" min="0.1" max="5" step="0.1" value="${esc(r.daily_usd)}"></label>
        </div>
        <label class="mf-run-on"><input type="checkbox" name="web" ${r.web ? 'checked' : ''}> Look at what is current on the web first (up to 3 searches, ${money(0.03)})</label>
        <p class="mf-small">Times are in ${esc(r.tz)}. Spent today: ${money(r.spentToday)} of ${money(r.daily_usd)}. A run is skipped when it could go past the limit.</p>
        <div class="mf-acts"><button class="ws-btn primary" type="submit" ${busy ? 'disabled' : ''}>${busy === `run:${m.key}` ? 'One moment…' : 'Save'}</button>
          <button type="button" class="ws-btn" data-mf-run-now ${busy || working || !live || !r.brief ? 'disabled' : ''}>${working ? 'BaseLattice is working on it…' : 'Run now'}</button></div>
        ${live ? '' : '<p class="mf-small">Switch the module on and set up its data to run it.</p>'}
      </form>
      ${runs ? `<h4 class="mf-run-h">Recent runs</h4><ul class="mf-checks">${runs}</ul>` : ''}</section>`;
  }
  function detail(m) {
    const s = state(m), d = m.decision || {}, live = m.status === 'ACTIVE';
    // B82: who uses it, as it really is (the owner picks the roles below).
    const users = (m.access?.roles || []).map(r => V.roleWords?.[r] || r), word = id => (id === 'permissions' && users.length ? `You change it; ${andWords(users)} use it` : CHECK_WORD[id] || id);
    // B131 (QC 25 Dec): the owner reads what is still open, in plain words; checks that passed are the team's list.
    const checks = (d.checks || []).filter(c => !c.ok).map(c => `<li class="${c.ok ? 'ok' : 'wait'}"><span aria-hidden="true">${c.ok ? '✓' : '◌'}</span><div><b>${esc(word(c.id))}</b>${c.ok ? '' : `<small>${esc(c.why)}</small>`}</div></li>`).join('');
    const essential = (m.spec.needs || []).filter(n => n.essential);
    const costOk = (d.checks || []).find(c => c.id === 'cost')?.ok;
    const features = m.features.filter(f => !(m.run && f.capability === 'ai_recurring')).map(f => `<li class="${f.active ? 'ok' : 'wait'}"><span aria-hidden="true">${f.active ? '✓' : '◌'}</span><div><b>${esc(f.what || capName(f.capability))}</b><small>${f.active ? 'Works now.' : `${esc(f.why)}${f.requested ? ' The team has your request.' : ''}`}</small></div>
      ${!f.active && !f.requested ? `<button type="button" class="ws-btn small" data-mf-feature="${esc(f.capability)}" ${busy ? 'disabled' : ''}>Ask the team</button>` : ''}</li>`).join('');
    const btn = (what, label, primary) => `<button type="button" class="ws-btn${primary ? ' primary' : ''}" data-mf-act="${what}" ${busy ? 'disabled' : ''}>${busy === `${what}:${m.key}` ? 'One moment…' : esc(label)}</button>`;
    const acts = {
      ACTIVE: [m.gate?.length && !startsEmpty(m) ? '<a class="ws-btn primary" href="#delivery?tab=data">Set up its data</a>' : `<a class="ws-btn primary" href="#made?m=${esc(m.key)}">Open module</a>`, m.previous && btn('rollback', `Go back to version ${m.previous.version}`), btn('disable', 'Switch off')],
      TEST_MODE: [btn('sample', 'Try it with sample records', true), `<a class="ws-btn" href="#made?m=${esc(m.key)}">Open the preview</a>`],
      TESTING: [`<a class="ws-btn" href="#made?m=${esc(m.key)}">Open the preview</a>`, btn('approve', 'Approve and switch on', true)],
      AWAITING_CUSTOMER: [`<a class="ws-btn" href="#made?m=${esc(m.key)}">Open the preview</a>`, btn('approve', 'Approve and switch on', true)],
      REVIEW_REQUIRED: [btn('request', 'Send to the team for review', true)],
      APPROVED: [btn('activate', 'Switch on', true)],
      DISABLED: [btn('enable', 'Switch back on', true)],
    }[m.status] || [];
    const retire = confirmRetire === m.key
      ? `<span class="mf-confirm">Remove ${esc(m.name)}? Its records are kept. ${btn('retire', 'Remove')}<button type="button" class="ws-link" data-mf="keep">Keep it</button></span>`
      : `<button type="button" class="ws-link" data-mf-retire="${esc(m.key)}">Remove this module</button>`;
    return `<div class="mf mf-detail">
      <p><a class="ws-link" href="${homeHash()}">← All modules</a></p>
      <div class="mf-card mf-card-big"><div class="mf-card-h"><span class="ws-mod-ic">${svg(iconOf(m))}</span><h3>${esc(m.name)}</h3><span class="mf-state ${s.tone}">${esc(s.word)}</span></div>
        <p>${esc(m.purpose)}</p>
        <ul class="mf-checks">${checks}${essential.filter(n => V.registry?.capabilities.find(x => x.id === n.capability)?.availability !== 'approved').map(n => { const c = V.registry?.capabilities.find(x => x.id === n.capability); const ok = c?.availability === 'approved'; return `<li class="${ok ? 'ok' : 'wait'}"><span aria-hidden="true">${ok ? '✓' : '◌'}</span><div><b>${esc(n.what || capName(n.capability))}</b><small>${esc(c ? `${c.name}: ${c.availability === 'approved' ? 'available' : c.availability === 'setup' ? 'a provider exists; connecting it and approving its use come first' : c.availability === 'discoverable' ? 'possible providers exist, none approved yet' : 'not available yet'}` : 'Not something the platform knows yet.')}</small></div></li>`; }).join('')}</ul>
        <div class="mf-cost"><b>Cost</b><span>${costOk ? 'Included. It uses only what your workspace already has.' : 'To be confirmed by the team before anything is switched on. Nothing is charged meanwhile.'}</span></div>
        ${live ? '' : `<p class="mf-note">${m.status === 'APPROVED' ? 'The team approved it. It switches on once what it needs is ready.' : 'The module is not active yet.'}</p>`}
        ${m.request ? `<p class="mf-small">Sent to the team on ${esc(A.date(String(m.request.at || '').slice(0, 10)))}.</p>` : ''}
        ${errorRow()}
        <div class="mf-acts">${acts.filter(Boolean).join('')}</div></div>
      ${features ? `<section class="mf-sec"><h3>Extra features</h3><p class="ws-small">These are separate. The module works without them.</p><ul class="mf-checks">${features}</ul></section>` : ''}
      ${runPanel(m)}
      ${m.next ? nextView(m, btn) : ''}
      ${accessView(m)}
      ${live && !m.next ? `<form class="mf-sec mf-change" id="mf-mod-change"><h3>Change or add something</h3><label for="mf-mod-text" class="ws-small">Tell BaseLattice what to change in ${esc(m.name)}: a new field, a new list, a document, a reminder. The current version keeps working while it prepares it.</label>
        <textarea id="mf-mod-text" rows="2" maxlength="500" placeholder="For example: add a field for the passport expiry date"></textarea>
        <button class="ws-btn" type="submit" ${busy || designing() ? 'disabled' : ''}>${designing() ? 'BaseLattice is working it out…' : 'Ask BaseLattice to change it'}</button>
        <p class="mf-small">Small changes made from tested blocks go live straight away, and you can go back to the previous version. Bigger ones wait for you to preview them, and anything new is checked by the team first.</p></form>` : ''}
      <section class="mf-sec"><h3>What it keeps</h3>${shape(m)}</section>
      ${m.spec.rules?.length ? `<section class="mf-sec"><h3>How stock moves</h3><ul class="mf-checks">${m.spec.rules.map(r => `<li>${esc(m.spec.entities.find(x => x.key === r.entity)?.plural || r.entity)} ${r.sign === 'add' ? 'add to' : 'take from'} ${r.kind === 'reserved' ? 'reserved' : 'on hand'}${r.when ? ` while ${esc(m.spec.entities.find(x => x.key === r.entity)?.fields.find(f => f.key === r.when.field)?.label || r.when.field)} is ${esc(r.when.values.join(' or '))}` : ''}.</li>`).join('')}</ul><p class="mf-small">Stock is worked out from these records each time, so a changed status or a deleted record corrects it by itself.</p></section>` : ''}
      <section class="mf-sec"><h3>History</h3><ol class="mf-hist">${m.history.slice().reverse().map(h => `<li><small>${esc(A.date(String(h.at).slice(0, 10)))}</small> ${esc(h.note || h.to)}</li>`).join('')}</ol>
        <p class="mf-small">Version ${m.version}.</p></section>
      <p>${m.status === 'RETIRED' ? '' : retire}</p>
    </div>`;
  }

  /* ---------- #made?m=…: a module's records ---------- */
  /* A saved value that a later version no longer offers stays on the record and in its box (B98): never "Choose…". */
  const oldChoice = (options, v) => (v != null && v !== '' && !options.includes(v) ? `<option value="${esc(v)}" selected>${esc(v)} (no longer a choice)</option>` : '');
  // A record's rows as text: what a person may not change, and the read view (B61).
  function linesTable(f, v) {
    const cols = f.columns || [], rows = Array.isArray(v) ? v : [];
    // B149 (QC 25 Dec): reading a record, a row's amount says its currency as the totals do: the column's own, the row's
    // currency choice, else the record's (its first money field outside the rows). Only a worked-out heading drops the code (B48).
    const rec = editing && editing !== 'new' ? byId(editing) : null, ent = rec && entityOfRec(rec), main = ent?.fields?.find(x => x.type === 'money');
    const recCur = main ? curOf(main, rec) : undefined;
    const cell = (c, row) => { const cv = row?.[c.key]; if (c.type === 'ref') { const r = byId(cv); return r ? titleOf(r, findEntity(c.ref)) : ''; } if (c.type === 'money') { if (cv == null || cv === '' || !Number.isFinite(Number(cv))) return ''; const code = c.currency_code || (c.currency_field && /^[A-Z]{3}$/.test(row?.[c.currency_field] || '') ? row[c.currency_field] : recCur); return A.money(Number(cv), code || undefined); } return show(c, cv, null); };
    const head = c => (c.formula ? moneyLabel(c, null) : c.label);
    return rows.length ? `<div class="mf-lines mf-lines-fixed"><table><thead><tr>${cols.map(c => `<th>${esc(head(c))}</th>`).join('')}</tr></thead><tbody>${rows.map(row => `<tr>${cols.map(c => `<td data-label="${esc(head(c))}" data-type="${esc(c.type)}">${esc(cell(c, row))}</td>`).join('')}</tr>`).join('')}</tbody></table></div>` : '<p class="ws-small">No rows.</p>';
  }
  function input(f, v, { fixed = false, only = null } = {}) {
    const id = `mf-f-${esc(f.key)}`, req = f.required ? ' required' : '';
    const help = f.help ? `<small id="${id}-h">${esc(f.help)}</small>` : '';
    const desc = f.help ? ` aria-describedby="${id}-h"` : '';
    let el;
    // B93/B97: what this person may no longer change is shown, not sent (no name, so Save never sends it).
    if (fixed) {
      if (f.type === 'lines') {
        el = linesTable(f, v);
      } else el = `<input id="${id}" type="text" value="${esc(v == null || v === '' ? '' : f.type === 'ref' ? titleOf(byId(v), findEntity(f.ref)) : show(f, v))}" readonly${desc}>`;
      return `<div class="mf-field${f.type === 'lines' ? ' mf-field-lines' : ''} mf-fixed"><label for="${id}">${esc(moneyLabel(f, editing && editing !== 'new' ? byId(editing) : null))}</label>${el}${help}</div>`;
    }
    if (f.formula || f.book || f.rollup) el = `<input id="${id}" type="text" value="${esc(v == null ? '' : show(f, v))}" readonly placeholder="${f.book || f.rollup ? 'Worked out from the records' : 'Worked out for you'}"${desc}>`;
    else if (f.type === 'longtext') el = `<textarea id="${id}" name="${esc(f.key)}" rows="4"${req}${desc}>${esc(v ?? '')}</textarea>`;
    else if (f.type === 'select') { const opts = only || f.options; el = `<select id="${id}" name="${esc(f.key)}"${req}${desc}>${only ? '' : '<option value="">Choose…</option>'}${opts.map(o => `<option${o === v ? ' selected' : ''}>${esc(o)}</option>`).join('')}${oldChoice(opts, v)}</select>`; }
    else if (f.type === 'yesno') el = `<label class="mf-switch"><input id="${id}" type="checkbox" role="switch" name="${esc(f.key)}"${v ? ' checked' : ''}${desc}><i aria-hidden="true"></i><span class="mf-sw-y">Yes</span><span class="mf-sw-n">No</span></label>`;
    else if (f.type === 'image') el = `<div class="mf-img">${v ? `<img src="/api/ws/made/image/${esc(v)}" alt="">` : ''}<label class="mf-pick"><input id="${id}" type="file" accept="image/*" data-mf-img="${esc(f.key)}"${desc}><span>${v ? 'Change photo' : 'Choose a photo'}</span></label><input type="hidden" name="${esc(f.key)}" value="${esc(v ?? '')}"></div>`;
    else if (f.type === 'lines') {
      const cols = f.columns || [], rows = Array.isArray(v) && v.length ? v : [{}];
      const cellOf = (c, row, i) => {
        const cv = row?.[c.key], name = `data-line="${esc(f.key)}" data-row="${i}" data-col="${esc(c.key)}"`;
        if (c.formula) { const t = cv == null ? '' : show(c, cv, null); return `<input type="text" readonly tabindex="-1" data-calc="${esc(c.key)}" value="${esc(t)}" style="min-width:${calcWidth(t)}" aria-label="${esc(c.label)}">`; }
        if (c.type === 'ref') { const t = findEntity(c.ref), [m, e] = c.ref.split('.'); return `<select ${name} aria-label="${esc(c.label)}"><option value="">Choose…</option>${records(m, e).map(r => `<option value="${esc(r.id)}"${r.id === cv ? ' selected' : ''}>${esc(titleOf(r, t))}</option>`).join('')}</select>`; }
        if (c.type === 'select') return `<select ${name} aria-label="${esc(c.label)}"><option value="">Choose…</option>${c.options.map(o => `<option${o === cv ? ' selected' : ''}>${esc(o)}</option>`).join('')}${oldChoice(c.options, cv)}</select>`;
        const type = { number: 'number', money: 'number', date: 'date' }[c.type] || 'text';
        const cin = `<input ${name} type="${type}"${c.type === 'money' ? ' step="0.01"' : c.type === 'number' ? ' step="any"' : ''} value="${esc(cv ?? '')}" aria-label="${esc(c.label)}">`;
        // B148 (QC 25 Dec): a date in a row looks like every other date field ("Choose a day", not dd/mm/yyyy).
        if (c.type === 'date') return `<span class="mf-date"${cv ? '' : ' data-empty'} data-ph="Choose a day">${cin}</span>`;
        return c.type === 'money' || c.type === 'number' ? numWrap(cin, c.type === 'money' ? 'amount' : 'number', '', cv) : cin;
      };
      // A new record that started with every item of a list (rows_from) says so once.
      const from = f.rows_from && editing === 'new' && !copyFrom && Array.isArray(v) && v.length > 1 && findEntity((cols.find(c => c.key === f.rows_from) || {}).ref || '');
      el = `<div class="mf-lines" data-mf-lines="${esc(f.key)}">${from ? `<p class="mf-small mf-lines-from">Every ${esc(low(from.name))} is here to start. Remove the ones you don’t need this time.</p>` : ''}<table><thead><tr>${cols.map(c => `<th>${esc(c.formula ? moneyLabel(c, null) : c.label)}</th>`).join('')}<th></th></tr></thead><tbody>${rows.map((row, i) => `<tr>${cols.map(c => `<td data-label="${esc(c.formula ? moneyLabel(c, null) : c.label)}" data-type="${esc(c.type)}">${cellOf(c, row, i)}</td>`).join('')}<td><button type="button" class="mf-line-del" data-mf-line-del="${i}" aria-label="Remove row">${CLOSE}</button></td></tr>`).join('')}</tbody></table><button type="button" class="mf-line-add" data-mf-line-add><span aria-hidden="true">+</span> Add a row</button><input type="hidden" name="${esc(f.key)}" value="${esc(JSON.stringify(Array.isArray(v) ? v : []))}"></div>`;
    }
    else if (f.type === 'file') el = `<div class="mf-file">${v?.id ? `<a href="/api/ws/made/file/${esc(v.id)}" target="_blank" rel="noopener">${esc(v.name || 'Document')}</a>` : ''}<label class="mf-pick"><input id="${id}" type="file" data-mf-doc="${esc(f.key)}"${desc}><span>${v?.id ? 'Replace the file' : 'Choose a file'}</span></label><input type="hidden" name="${esc(f.key)}" value="${esc(v?.id ? JSON.stringify(v) : '')}"></div>`;
    else if (f.type === 'ref') { const t = findEntity(f.ref), [m, e] = f.ref.split('.'); el = `<select id="${id}" name="${esc(f.key)}"${req}${desc}><option value="">Choose…</option>${records(m, e).map(r => `<option value="${esc(r.id)}"${r.id === v ? ' selected' : ''}>${esc(titleOf(r, t))}</option>`).join('')}${t ? `<option value="${NEW_REF}">+ New ${esc(low(t.name))}…</option>` : ''}</select>`; }
    else { const type = { number: 'number', money: 'number', date: 'date', email: 'email', phone: 'tel', url: 'url' }[f.type] || 'text'; el = `<input id="${id}" name="${esc(f.key)}" type="${type}"${f.type === 'money' ? ' step="0.01"' : f.type === 'number' ? ' step="any"' : ''} value="${esc(v ?? '')}"${req}${desc}>`; }
    if (f.type === 'date' && !f.formula && !f.fill_from) el = `<span class="mf-date"${v ? '' : ' data-empty'} data-ph="Choose a day">${el}</span>`;
    const rec = editing && editing !== 'new' ? byId(editing) : null, label = moneyLabel(f, rec);
    if ((f.type === 'number' || f.type === 'money') && !f.formula && !f.book && !f.rollup) { const n = numLook(f, rec); el = numWrap(el, n.kind, n.code, v); }
    const need = f.required && !(f.formula || f.book || f.rollup) && f.type !== 'yesno' ? ' <small class="mf-req">needed</small>' : '';
    return `<div class="mf-field${f.type === 'lines' ? ' mf-field-lines' : ''}${f.formula || f.book || f.rollup ? ' mf-figure' : ''}"><label for="${id}">${esc(label)}${need}</label>${f.type === 'lines' ? help + el : el + help}</div>`;
  }
  /* A book's account on its item (SPEC 5b): the figures by place and the latest movements, as the server works them out. */
  function bookView(b) {
    const n = x => Number(x || 0).toLocaleString('en-GB');
    const places = b.by_place?.length > 1 || b.by_place?.[0]?.place ? `<table class="ws-table"><thead><tr><th>Place</th><th class="num">On hand</th><th class="num">Reserved</th><th class="num">Available</th></tr></thead><tbody>${b.by_place.map(p => `<tr><td>${esc(p.name)}</td><td class="num">${n(p.on_hand)}</td><td class="num">${n(p.reserved)}</td><td class="num">${n(p.available)}</td></tr>`).join('')}</tbody></table>` : '';
    const moves = b.moves?.length ? `<ol class="mf-hist">${b.moves.map(x => `<li><small>${esc(A.date(String(x.at).slice(0, 10)))}</small> <b>${x.qty > 0 ? '+' : ''}${n(x.qty)}</b>${x.kind === 'reserved' && !/reserv/i.test(x.label) ? ' reserved' : ''} · ${esc(x.label)}: <a class="ws-link" href="#made?m=${esc(x.source.app)}&e=${esc(x.source.entity)}">${esc(x.source.title)}</a>${x.place ? ` · ${esc(x.place)}` : ''}</li>`).join('')}</ol>` : '<p class="ws-small">Nothing has moved yet.</p>';
    return `<section class="mf-sec mf-book"><h3>${esc(b.label)}</h3>
      <div class="ws-tiles"><div class="ws-tile"><span>On hand</span><strong>${n(b.on_hand)}</strong></div><div class="ws-tile"><span>Reserved</span><strong>${n(b.reserved)}</strong></div><div class="ws-tile"><span>Available</span><strong>${n(b.available)}</strong></div></div>
      ${places}<h4>Recent movements</h4>${moves}</section>`;
  }
  /* Reaching a person (SPEC 5c): the phone's or computer's own apps send or call, and the owner taps Send. */
  const CONTACT = { whatsapp: 'WhatsApp', call: 'Call', email: 'Email' };
  /* A message carries the record's items as lines people can read ("• Pergola · 1 · AED 5,600"), where the template
     names the lines field, or at the end when it doesn't (case 02, row 78). */
  const itemsText = (f, rec, e) => {
    const rows = Array.isArray(rec.values?.[f.key]) ? rec.values[f.key] : [];
    const cell = (c, row) => { const v = row?.[c.key]; if (v == null || v === '') return ''; if (c.type === 'ref') { const r = byId(v); return r ? titleOf(r, findEntity(c.ref)) : ''; } return show(c, v, rec); };
    const out = rows.map(row => paperCols(f, e).map(c => cell(c, row)).filter(Boolean).join(' · ')).filter(Boolean);
    return out.slice(0, 15).map(l => `• ${l}`).join('\n') + (out.length > 15 ? `\n…and ${out.length - 15} more` : '');
  };
  const message = (template, rec, e, withItems = false) => {
    let used = false;
    const text = String(template || '').replace(/\{\{\s*([a-z0-9_]+(?:\.[a-z0-9_]+)?)\s*\}\}/g, (_, p) => { const f = e.fields.find(x => x.key === p && x.type === 'lines'); if (f) { used = true; return `\n${itemsText(f, rec, e)}\n`; } return fieldText(p, rec, e); }).replace(/\n{3,}/g, '\n\n').trim();
    if (!withItems || used || !text) return text;
    const items = e.fields.filter(f => f.type === 'lines').map(f => itemsText(f, rec, e)).filter(Boolean).join('\n');
    return items ? `${text}\n\n${items}` : text;
  };
  function contactRow(rec, e, compact = false) {
    let written = false;
    const links = (Array.isArray(e.contact) ? e.contact : []).slice(0, 3).map(c => {
      const to = String(rec.values?.[c.to] ?? '').trim();
      if (!CONTACT[c.kind] || !to) return '';
      const text = c.kind === 'call' ? '' : message(c.text, rec, e, true);
      let href;
      if (c.kind === 'whatsapp') {
        // With a country code the person's chat opens; without one WhatsApp asks which chat.
        const n = to.replace(/[^\d+]/g, ''), digits = /^(\+|00)/.test(n) ? n.replace(/^(\+|00)/, '').replace(/\D/g, '') : '';
        href = `https://wa.me/${digits}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
      } else if (c.kind === 'call') { if (!/\d/.test(to)) return ''; href = `tel:${to.replace(/[^\d+]/g, '')}`; }
      else {
        const subject = message(c.subject, rec, e), parts = [subject && `subject=${encodeURIComponent(subject)}`, text && `body=${encodeURIComponent(text)}`].filter(Boolean);
        href = `mailto:${encodeURIComponent(to).replace(/%40/g, '@')}${parts.length ? `?${parts.join('&')}` : ''}`;
      }
      if (text) written = true;
      const tip = compact && text ? ' title="The message is written for you. Nothing is sent until you tap Send."' : '';
      return `<a class="ws-btn ghost${compact ? ' small' : ''}" href="${esc(href)}"${c.kind === 'whatsapp' ? ' target="_blank" rel="noopener"' : ''}${tip} data-mf-contact="${c.kind}">${CONTACT[c.kind]}</a>`;
    }).filter(Boolean);
    const copied = rec.copied && findEntity(rec.copied.to);
    const handed = rec.copied ? `<p class="mf-small">Added to ${copied ? `<a class="ws-link" href="#made?m=${esc(rec.copied.to.split('.')[0])}&e=${esc(rec.copied.to.split('.')[1])}&r=${esc(rec.copied.id)}">${esc(copied.plural)}</a>` : 'the other list'}${rec.copied.at ? ` on ${esc(A.date(String(rec.copied.at).slice(0, 10)))}` : ''}.</p>` : '';
    if (compact) return { links: links.length ? `<span class="mf-contact-in" role="group" aria-label="Reach ${esc(titleOf(rec, e))}">${links.join('')}</span>` : '', handed };
    return (links.length ? `<div class="mf-acts mf-contact" role="group" aria-label="Reach ${esc(titleOf(rec, e))}">${links.join('')}</div>${written ? '<p class="mf-small">The message is written for you. Nothing is sent until you tap Send.</p>' : ''}` : '') + handed;
  }
  /* B93/B97 (24 Dec 2026): a record in a final state (an issued invoice) is locked for teammates: they may change only
     what the lock leaves open, and move it on to another final state. The number the list gave is theirs to read only. */
  const stateNow = (e, rec) => stateWord(rec?.values?.[e.lock?.field]);
  const lockedNow = (e, rec) => !!(e.lock && rec && e.lock.values.includes(stateNow(e, rec)));
  function fixedOf(e, rec) {
    const out = new Set();
    if (!teammate() || !rec) return out;
    const num = e.fields.find(f => f.auto);
    if (num && (rec.values?.[num.key] ?? '') !== '') out.add(num.key);
    if (lockedNow(e, rec)) for (const f of e.fields) if (f.key !== e.lock.field && !(e.lock.open || []).includes(f.key) && !f.formula && !f.book && !f.rollup) out.add(f.key);
    return out;
  }
  function lockNote(e, rec) {
    if (!lockedNow(e, rec)) return '';
    const lf = e.fields.find(f => f.key === e.lock.field), state = lf?.type === 'yesno' ? `marked ${lf.label}` : isFigure(lf) ? 'fully paid' : stateNow(e, rec);
    const open = (e.lock.open || []).map(k => e.fields.find(f => f.key === k)?.label).filter(Boolean);
    return `<p class="mf-lock" role="note">${teammate() ? `This ${esc(low(e.name))} is ${esc(state)}, so only the owner can change it now.${open.length ? ` You can still change ${esc(open.join(', '))}.` : ''}` : `This ${esc(low(e.name))} is ${esc(state)}: your teammates can no longer change it.`}</p>`;
  }
  /* A long form shows what matters first: needed fields, filled ones, item rows and figures, and the first few
     others; the rest of the empty, optional ones fold under "More details" (case 02, row 60: ~3 phone screens). */
  function fieldsBlock(e, rec, fixed, only) {
    const kept = typed && dirtyFor === editing && typed.id === editing && typed.list === e.key ? typed.values : null;
    const vals = kept ? { ...rec?.values, ...kept } : rec ? rec.values : editing === 'new' ? copyFrom : null;
    const all = e.fields.filter(f => !f.book || (rec && !rec.books?.length));
    const one = f => input(f, vals?.[f.key], { fixed: fixed.has(f.key), only: f.key === e.lock?.field ? only : null });
    if (all.length <= 8) return `<div class="mf-fields">${all.map(one).join('')}</div>`;
    const filled = f => { const v = vals?.[f.key]; return v != null && v !== '' && !(Array.isArray(v) && !v.length) && v !== false; };
    // What a worked-out figure or date is made from stays in view, so it can be worked out (case 02 row 102: a warranty
    // end from the claim type folded away). Names only: the server checks the formulas.
    const used = new Set(e.fields.flatMap(f => (f.formula ? String(f.formula).match(/[a-z][a-z0-9_]*/g) || [] : [])));
    const keep = new Set(all.filter(f => f.required || filled(f) || f.type === 'lines' || f.formula || f.rollup || f.start || used.has(f.key) || f.key === e.title || fixed.has(f.key)).map(f => f.key));
    for (const f of all) { if (keep.size >= 6) break; keep.add(f.key); }
    const later = all.filter(f => !keep.has(f.key));
    if (later.length < 2) return `<div class="mf-fields">${all.map(one).join('')}</div>`;
    return `<div class="mf-fields">${all.filter(f => keep.has(f.key)).map(one).join('')}</div>
      <details class="mf-more-fields"><summary>More details <span>${later.length}</span></summary><div class="mf-fields">${later.map(one).join('')}</div></details>`;
  }
  function form(m, e) {
    const rec = editing === 'new' ? null : byId(editing);
    if (rec && editFor !== rec.id) return readView(m, e, rec);
    // On a full page the figure that adds the rows up (a total) stays in view beside Save.
    const sumF = openAs(e) === 'page' ? e.fields.find(f => f.formula && /sum\(/.test(f.formula)) : null;
    const fixed = fixedOf(e, rec), only = teammate() && lockedNow(e, rec) ? e.lock.values : null;
    // B145 (QC 25 Dec): Edit has the same head as reading a record: the title, then the contact buttons and Share in
    // one row, in the same place; no separate block of contact buttons under it.
    const c = rec && !rec.locked ? contactRow(rec, e, true) : { links: '', handed: '' };
    return `<form class="mf-form" id="mf-form" novalidate><div class="mf-form-head"><h3 id="mf-form-h">${rec ? esc(titleOf(rec, e)) : esc(e.add)}</h3>${rec && !rec.locked ? `<div class="mf-read-tools">${c.links}<button type="button" class="mf-share" data-mf-share="${esc(rec.id)}">${SHARE}<span>Share</span></button></div>` : ''}</div>
      ${c.handed}${lockNote(e, rec)}${backNote(rec)}${holdNote(rec)}
      ${fieldsBlock(e, rec, fixed, only)}
      ${(rec?.books || []).map(bookView).join('')}
      <p class="mf-short" data-mf-short role="status" hidden></p>
      ${errOnly()}
      <div class="mf-acts"><button class="ws-btn primary" type="submit" ${busy ? 'disabled' : ''}>${busy === 'save' ? 'Saving…' : 'Save'}</button><button type="button" class="ws-btn ghost" ${rec ? 'data-mf-read' : 'data-mf="cancel"'}>Cancel</button>
        ${rec && !teammate() ? `<button type="button" class="ws-link mf-del" data-mf-del="${esc(rec.id)}" ${busy ? 'disabled' : ''}>Delete</button>` : ''}
        ${sumF ? `<div class="mf-acts-sum" aria-live="polite"><span>${esc(sumF.label)}</span><strong data-mf-sum="${esc(sumF.key)}">${esc(show(sumF, rec?.values?.[sumF.key], rec) || '–')}</strong></div>` : ''}</div></form>`;
  }
  /* An order kept as a back-order (28 Dec 2026): it waits, and takes no stock until somebody says the goods are in. */
  const backNote = (rec, act = false) => { if (!rec?.back_order) return ''; const s = (rec.back_order.short || [])[0], it = s && byId(s.item), at = s?.place && byId(s.place);
    const q = x => Number(x || 0).toLocaleString('en-GB'), nm = r => esc(titleOf(r, entityOfRec(r)));
    return `<div class="mf-back" role="note"><p><b>Back-order.</b> Waiting for stock${it ? `: ${nm(it)} had ${q(s.available)}${at ? ` in ${nm(at)}` : ''}, this needs ${q(s.needs)}` : ''}. It takes nothing from your stock until then.</p>${act && !rec.locked ? `<button type="button" class="ws-btn small" data-mf-fill="${esc(rec.id)}" ${busy ? 'disabled' : ''}>${busy === 'fill' ? 'Checking…' : 'Use the stock now'}</button>` : ''}</div>`; };
  /* A one-of-a-kind piece somebody holds: on deposit until a day, or sold. */
  const holdWord = r => (r?.hold ? `${r.hold.state}${r.hold.until ? ` until ${A.date(r.hold.until)}` : ''}` : '');
  const holdNote = rec => (rec?.hold ? `<div class="mf-back" role="note"><p><b>${esc(holdWord(rec))}.</b> ${rec.hold.record ? `<a class="ws-link" href="#made?m=${esc(rec.hold.record.app)}&e=${esc(rec.hold.record.entity)}&r=${esc(rec.hold.record.id)}">Open ${esc(rec.hold.record.title || 'the record')}</a>` : ''}</p></div>` : '');
  const flagOf = r => { const w = r.back_order ? 'Back-order' : holdWord(r); return w ? `<span class="mf-state warn">${esc(w)}</span>` : ''; };
  /* A saved record opens to read (case 02, rows 47 and 56): its values as people read them (AED 85,000, 9 Dec),
     Share and the contact buttons in the head, and Edit for the form. */
  function readView(m, e, rec) {
    const c = rec.locked ? { links: '', handed: '' } : contactRow(rec, e, true);
    const val = f => {
      const v = rec.values?.[f.key];
      if (f.type === 'lines') return Array.isArray(v) && v.length ? input(f, v, { fixed: true }).replace(/^<div class="mf-field[^"]*"><label[^>]*>.*?<\/label>/, '').replace(/<\/div>$/, '') : '';
      if (f.type === 'image') return v ? `<img class="mf-read-img" src="/api/ws/made/image/${esc(v)}" alt="">` : '';
      if (f.type === 'file') return v?.id ? `<a class="ws-link" href="/api/ws/made/file/${esc(v.id)}" target="_blank" rel="noopener">${esc(v.name || 'Document')}</a>` : '';
      if (f.type === 'longtext') return v ? `<span class="mf-read-long">${esc(v)}</span>` : '';
      const t = show(f, v, rec); return t ? esc(t) : '';
    };
    const fields = e.fields.filter(f => (!f.book || !rec.books?.length) && !(f.key === e.title && f.type !== 'date')).map(f => [f, val(f)]);
    // B163 (QC 25 Dec): what is filled in shows; three or more empty fields fold under "Show empty fields" (Edit has them all).
    const row = ([f, v]) => `<div class="mf-read-row${f.type === 'lines' || f.type === 'longtext' ? ' wide' : ''}"><dt>${esc(moneyLabel(f, rec))}</dt><dd${v ? ` data-type="${esc(f.type)}"${['email', 'url'].includes(f.type) ? ` title="${esc(rec.values?.[f.key])}"` : ''}` : ' class="none"'}>${v || '–'}</dd></div>`;
    const empty = fields.filter(([, v]) => !v), fold = empty.length > 2;
    const filledRows = fold ? fields.filter(([, v]) => v) : fields;
    return `<div class="mf-form mf-read" id="mf-form-read"><div class="mf-form-head"><h3 id="mf-form-h">${esc(titleOf(rec, e))}</h3><div class="mf-read-tools">${c.links}${rec.locked ? '' : `<button type="button" class="mf-share" data-mf-share="${esc(rec.id)}">${SHARE}<span>Share</span></button>`}</div></div>
      ${c.handed}${lockNote(e, rec)}${backNote(rec, true)}${holdNote(rec)}
      <dl class="mf-read-list">${filledRows.map(row).join('')}</dl>
      ${fold ? `<details class="mf-more-fields mf-empty-fields"><summary>Show empty fields <span>${empty.length}</span></summary><dl class="mf-read-list">${empty.map(row).join('')}</dl></details>` : ''}
      ${(rec.books || []).map(bookView).join('')}
      ${errOnly()}
      <div class="mf-acts"><button type="button" class="ws-btn primary" data-mf-editrec="${esc(rec.id)}">Edit</button><button type="button" class="ws-btn ghost" data-mf-copy="${esc(rec.id)}" title="A new ${esc(low(e.name))} with the same details, dated today">Make a copy</button>
        ${!teammate() ? `<button type="button" class="ws-link mf-del" data-mf-del="${esc(rec.id)}" ${busy ? 'disabled' : ''}>Delete</button>` : ''}</div></div>`;
  }
  function recordPage(m, e) {
    const rec = editing === 'new' ? null : byId(editing);
    return `<div class="mf mf-recpage"><button type="button" class="mf-back" data-mf="cancel">${BACK}<span>${esc(e.plural)}</span></button>
      ${form(m, e)}${rec ? storyView(rec, e) : ''}</div>`;
  }
  /* A large total is written smaller, on one line, never cut inside the number (L14, case 03): --n is its length. */
  const bigFigure = v => `<strong style="--n:${Math.max(...v.split(' + ').map(x => x.length))}">${v.split(' + ').map(x => `<span class="mf-fig">${esc(x)}</span>`).join(' + ')}</strong>`;
  /* The records a total counts. where_set: an empty value does not count (SPEC 5b3). */
  function tileRows(t, e, all) {
      const wf = e.fields.find(x => x.key === t.where_field);
      const hit = r => { const v = r.values?.[t.where_field]; return t.where_values ? t.where_values.includes(v) : t.where_value === 'yes' ? v === true : t.where_value === 'no' ? v !== true : isFigure(wf) ? stateWord(v) === t.where_value : v === t.where_value; };
      const set = r => !t.where_set || !['', null, undefined].includes(r.values?.[t.where_field]);
      return t.where_field ? all.filter(r => set(r) && (t.where_op === 'is_not' ? !hit(r) : hit(r))) : all;
  }
  function tilesView(m, e) {
    if (!e.tiles?.length) return [];
    const all = records(m.key, e.key);
    return e.tiles.map(t => {
      const rows = tileRows(t, e, all);
      const f = e.fields.find(x => x.key === t.field);
      // A sum never adds different currencies together: one total per currency.
      const sums = new Map();
      // An empty value adds nothing. B138 (QC 25 Dec): when nothing counts yet the tile says 0 (AED 0), as every tile
      // does; a dash read as broken.
      for (const r of rows) { const raw = r.values?.[t.field]; if (raw === null || raw === undefined || raw === '' || !Number.isFinite(Number(raw))) continue; const c = f?.type === 'money' ? curOf(f, r) || '' : ''; sums.set(c, (sums.get(c) || 0) + Number(raw)); }
      const money = t.kind === 'sum' && f?.type === 'money';
      const value = t.kind === 'sum' ? ([...sums].map(([c, n]) => (money ? A.money(n, c || undefined) : show(f, n))).join(' + ') || (money ? A.money(0, curOf(f, null) || undefined) : '0')) : rows.length.toLocaleString('en-GB');
      // The figure says the currency, so the label doesn't too: "Charges" over "AED 5,333", not "Charges AED" (B48).
      return [money ? String(t.label).replace(/\s+\(?[A-Z]{3}\)?$/, '') || t.label : t.label, value]; });
  }
  /* A spreadsheet of the list as shown, made in the browser: nothing new leaves the workspace. */
  function csv(m, e) {
    const cell = v => { const t = String(v ?? ''); return /[",\n]/.test(t) || /^[=+\-@]/.test(t) ? `"${(/^[=+\-@]/.test(t) ? `'${t}` : t).replace(/"/g, '""')}"` : t; };
    const rows = [e.fields.map(f => cell(f.label)).join(','), ...records(m.key, e.key).map(r => e.fields.map(f => cell(f.type === 'date' ? r.values?.[f.key] || '' : show(f, r.values?.[f.key], r))).join(','))];
    const url = URL.createObjectURL(new Blob(['\ufeff' + rows.join('\r\n')], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a'); a.href = url; a.download = `${e.plural.replace(/[^\w -]+/g, '').trim() || 'records'} ${today()}.csv`; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  /* ---------- import a file into a list ----------
     Bulk upload for any module Rodo made (22 Dec 2026): a spreadsheet (CSV or Excel), a PDF or a photo of
     the owner's book. The server matches the columns (Rodo when the headings are unclear), the owner sees
     the rows before anything is saved, imports every valid row at once, and can undo it. The same steps
     as the iPhone app's ImportSheet, on the server's /api/ws/data endpoints. */
  const CHEVRON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6 6 6-6 6"/></svg>';
  const CLOSE = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>';
  /* SPEC 5d (22 Dec 2026): a record tells its story under its form. Everything that touches it, newest first:
     records that link to it, Rodo chats that used or named it, the notes and links the owner adds, and when it
     was added, imported or changed. The server works it out; the panel loads it when the record opens and puts
     it in place, so a form being filled in is never redrawn. */
  let story = null, sheetFor = null; // story: { id, items, loading, err }; sheetFor: the record whose panel has had the focus
  let newFor = ''; // the list ("module.entity") a new record's form was opened in (B87)
  /* How a record opens (SPEC 5, the list's option open, 22 Dec 2026): Rodo's choice. Without one, a record with item
     rows or many fields gets a full page with room to work, a short one a panel beside its list. A full page follows
     the address (&r=new or &r=<id>), so Back returns to the list. */
  const openAs = e => (e?.open === 'page' || e?.open === 'sheet' ? e.open : (e?.fields || []).some(f => f.type === 'lines') || (e?.fields || []).length > 8 ? 'page' : 'sheet');
  let pagePushed = false, leaving = '', focusForm = false;
  // B124 (QC 25 Dec): a record panel is a step in the address too (&r=<id>, added without drawing the page again),
  // so Back closes the panel and stays on the list, where it was. keepScroll tells the router not to go to the top.
  let sheetAddr = null, sheetPushed = false, keepScroll = false;
  const BACK = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>';
  const toRecord = id => { const p = query(); p.set('r', id); pagePushed = true; focusForm = id === 'new'; location.hash = `${location.hash.split('?')[0]}?${p}`; };
  const STORY_IC = { link: 'M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1', chat: 'M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z', note: 'M5 4h14v16H5zM9 9h6M9 13h6M9 17h3', event: 'M12 8v4l2.5 1.5M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z' };
  const storyIc = k => `<span class="mf-si-ic" aria-hidden="true"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${STORY_IC[k] || STORY_IC.event}"/></svg></span>`;
  // Every line says when to the minute (B95): "23 Dec, 21:58", with the year only when it is not this one.
  const storyWhen = at => { const d = new Date(at); if (!at || !Number.isFinite(d.getTime())) return ''; const year = d.getFullYear() !== new Date().getFullYear(); return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', ...(year && { year: 'numeric' }), ...(String(at).length > 10 && { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }) }).format(d); };
  // Links in a note open in a new tab; a post on a known site says which (an Instagram post, a TikTok video).
  const SITES = [[/instagram\.com\/(?:p|reel|reels|tv)\//i, 'Instagram post'], [/instagram\.com/i, 'Instagram'], [/tiktok\.com/i, 'TikTok'], [/youtube\.com|youtu\.be/i, 'YouTube'], [/facebook\.com|fb\.watch/i, 'Facebook'], [/(?:^|\/\/)(?:www\.)?(?:x|twitter)\.com/i, 'X post'], [/linkedin\.com/i, 'LinkedIn'], [/wa\.me|whatsapp\.com/i, 'WhatsApp']];
  const linkify = text => String(text ?? '').split(/(https?:\/\/[^\s<>"']+)/g).map((part, i) => {
    if (i % 2 === 0) return esc(part);
    const [, url, tail] = part.match(/^(.*?)([.,;:!?)\]]*)$/);
    const site = SITES.find(([re]) => re.test(url))?.[1];
    return `<a class="mf-si-link" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(site || url.replace(/^https?:\/\/(?:www\.)?/, '').replace(/\/$/, '').slice(0, 48))}</a>${esc(tail)}`;
  }).join('');
  function storyItem(it) {
    const when = storyWhen(it.at);
    if (it.kind === 'link' && it.open) return `<li class="mf-si k-link">${storyIc('link')}<a class="mf-si-b" href="#made?m=${encodeURIComponent(it.open.app)}&e=${encodeURIComponent(it.open.entity)}&r=${encodeURIComponent(it.open.id)}"><b>${esc(it.title)}</b><small>${esc(it.list)}${when ? ` · ${esc(when)}` : ''}</small></a></li>`;
    if (it.kind === 'chat') return `<li class="mf-si k-chat">${storyIc('chat')}<a class="mf-si-b" href="#rodo"><span><b>${esc(it.who)}:</b> ${esc(it.text)}</span><small>BaseLattice chat${when ? ` · ${esc(when)}` : ''}</small></a></li>`;
    if (it.kind === 'note') return `<li class="mf-si k-note">${storyIc('note')}<div class="mf-si-b"><span class="mf-si-t">${linkify(it.text)}</span><small>${it.who ? `Note by ${esc(it.who)}` : 'Note'}${when ? ` · ${esc(when)}` : ''}</small></div>${teammate() && !it.mine ? '' : `<button type="button" class="mf-si-x" data-mf-note-del="${esc(it.id)}" aria-label="Remove this note">${CLOSE}</button>`}</li>`;
    if (it.kind === 'event') return `<li class="mf-si k-event">${storyIc('event')}<div class="mf-si-b"><span>${esc(it.text)}</span>${when ? `<small>${esc(when)}</small>` : ''}</div></li>`;
    return ''; // a kind this page does not know yet is left out (SPEC 5d)
  }
  function storyList(rec, e) {
    const s = story?.id === rec.id ? story : null;
    if (!s?.items) return s?.err ? `<p class="mf-err" role="alert">${esc(s.err)}</p>` : '<p class="mf-small mf-story-empty">Loading the story…</p>';
    return `${s.err ? `<p class="mf-err" role="alert">${esc(s.err)}</p>` : ''}${s.items.length ? `<ol class="mf-story-list">${s.items.map(storyItem).join('')}</ol>` : ''}
      ${s.items.length <= 1 ? `<p class="mf-small mf-story-empty">Notes, links${teammate() ? '' : ' and BaseLattice chats'} about ${esc(titleOf(rec, e))} will show here, with every record that links to it.</p>` : ''}`;
  }
  function storyView(rec, e) {
    const name = titleOf(rec, e);
    return `<section class="mf-story" aria-labelledby="mf-story-h">
      <div class="mf-story-head"><h4 id="mf-story-h">Story</h4>${rec.locked || teammate() ? '' : `<button type="button" class="ws-magic mf-story-ask" data-mf-story="ask"><span class="mg-ico" aria-hidden="true"></span>Ask BaseLattice about ${esc(name.length > 26 ? `${name.slice(0, 25)}…` : name)}</button>`}</div>
      ${rec.locked ? '' : `<form class="mf-note" id="mf-note"><label class="vh" for="mf-note-t">Add a note or a link about ${esc(name)}</label><input id="mf-note-t" name="text" maxlength="2000" autocomplete="off" placeholder="Add a note…"><button class="ws-btn small" type="submit">Add</button></form>`}
      <div id="mf-story-box" aria-live="polite">${storyList(rec, e)}</div>
    </section>`;
  }
  const entityOfRec = rec => modOf(rec?.app)?.spec?.entities?.find(x => x.key === rec.entity) || null;
  /* Closing the record panel also takes its &r= out of the address (a link from a chat or a story opens a record that
     way); otherwise the next draw would open it again. */
  const closeSheet = () => {
    editing = null; editFor = null; copyFrom = null; story = null;
    const p = query();
    if (!p.has('r')) return;
    if ((pagePushed && document.querySelector('.mf-recpage')) || (sheetPushed && sheetAddr === p.get('r') && document.querySelector('.mf-sheet'))) { pagePushed = false; sheetPushed = false; leaving = location.hash; history.back(); return; }
    sheetAddr = null; sheetPushed = false;
    p.delete('r'); history.replaceState(history.state, '', `${location.hash.split('?')[0]}?${p}`);
  };
  // A note changes only the record's notes and revision; what the list worked out for it (its books) stays.
  const keepNotes = rec => { const had = byId(rec.id); upsert(had ? { ...had, story_notes: rec.story_notes, revision: rec.revision, updated_at: rec.updated_at } : rec); };
  const putStory = id => { const box = document.getElementById('mf-story-box'), rec = byId(id); if (box && rec && editing === id) box.innerHTML = storyList(rec, entityOfRec(rec)); };
  async function loadStory(id) {
    story = { id, items: story?.id === id ? story.items : null, loading: true, err: '' };
    try { const out = await A.call(`/api/ws/made/r/${encodeURIComponent(id)}/story`); if (story?.id === id) story = { id, items: out.story?.items || [], loading: false, err: '' }; }
    catch (x) { if (story?.id === id) story = { ...story, loading: false, err: x.quiet ? '' : x.message || 'The story could not load.' }; }
    putStory(id);
  }

  let imp = null; // { app, entity, step: 'pick'|'preview'|'done', busy, error, fileId, said, preview, done, pending }
  const STATUS_WORD = { new: ['New', 'ok'], update: ['Update', 'warn'], same: ['Already here', ''], invalid: ['Problem', 'bad'], duplicate: ['Repeated', ''], likely: ['Left out', ''] };
  /* What an import does besides its columns (24 Dec 2026, SPEC 11 "imports that fit the file"): one value for every row,
     the file's words matched to choices or linked records, only the rows of one kind, one record from the rows of one
     document or place (group, lines), and rows that look like duplicates kept or not. The preview answers with what it used. */
  const planOf = p => ({ mapping: p?.mapping || {}, values: p?.values || {}, group: p?.group ?? null, lines: p?.lines || {}, choices: p?.choices || {}, only: p?.only || null, keepLikely: !!p?.keepLikely });
  const importable = f => !['lines', 'image', 'file'].includes(f.type) && !f.formula && !f.book && !f.rollup;
  const nfi = n => Number(n || 0).toLocaleString('en-GB');
  /* A figure below zero says which record did it (28 Dec 2026: a negative cash box said "Add the opening stock"). Stock:
     the latest movement out of what ran short; an amount: the latest record of this list with an amount below zero.
     Opening stock is only the advice when nothing ever came in. */
  function belowHint(m, e) {
    const say = (text, href, label) => `<p class="mf-neg-hint" role="note">${text}${href ? ` <a class="ws-link" href="${href}">${esc(label)}</a>` : ''}</p>`;
    const all = records(m.key, e.key), newest = (a, b) => String(b.at || '').localeCompare(String(a.at || ''));
    const short = all.flatMap(r => (r.books || []).filter(b => b.available < 0 || (b.by_place || []).some(p => p.available < 0)).map(b => ({ r, b })));
    if (short.length) {
      const { r, b } = short[0], name = titleOf(r, e), out = [...(b.moves || [])].filter(x => (x.kind === 'reserved' ? x.qty > 0 : x.qty < 0) && x.source).sort(newest)[0], came = (b.moves || []).some(x => x.kind === 'on_hand' && x.qty > 0);
      const add = (m.rules || []).map(x => x.entity).find(k => k !== e.key && m.entities.some(x => x.key === k));
      if (!came && add && !teammate()) return say(`${esc(name)} is below zero: nothing was ever added to its stock.`, `#made?m=${esc(m.key)}&e=${esc(add)}`, 'Add the opening stock');
      if (out) return say(`${esc(name)} is below zero: more went out than came in.`, `#made?m=${esc(out.source.app)}&e=${esc(out.source.entity)}&r=${esc(out.source.id)}`, `Open ${out.source.title || 'the record'}`);
      return say(`${esc(name)} is below zero: more went out than came in.`);
    }
    const money = e.fields.filter(f => ['money', 'number'].includes(f.type)), bad = [...(e.tiles || []).filter(t => t.kind === 'sum').flatMap(t => tileRows(t, e, all).filter(r => Number(r.values?.[t.field]) < 0)), ...all.filter(r => !(e.tiles || []).some(t => t.kind === 'sum') && money.some(f => Number(r.values?.[f.key]) < 0))].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))[0];
    return bad ? say('Below zero: more went out than came in.', `#made?m=${esc(m.key)}&e=${esc(e.key)}&r=${esc(bad.id)}`, `Open ${titleOf(bad, e)}`) : say('Below zero: more went out than came in.');
  }
  function importView(m, e) {
    if (!imp || imp.app !== m.key || imp.entity !== e.key) return '';
    const plural = low(e.plural), one = low(e.name || e.plural);
    const head = `<div class="mf-imp-h"><h3>Import ${esc(plural)}</h3><button type="button" class="ws-link" data-mf-imp="close">${imp.step === 'done' ? 'Close' : 'Cancel'}</button></div>`;
    const bad = imp.error ? `<p class="mf-err" role="alert">${esc(imp.error)}</p>` : '';
    if (imp.step === 'done') {
      const n = imp.done?.import?.counts?.saved ?? 0, next = nextPart(imp);
      const rest = otherKind(imp), lists = rest ? otherLists(m.key, e.key, imp.preview?.header || []) : [];
      return `<section class="mf-imp" id="mf-imp" aria-label="Import ${esc(plural)}">${head}<p class="mf-imp-said"><b>${n} ${n === 1 ? esc(one) : esc(plural)} imported.</b>${imp.done?.say ? ` ${esc(imp.done.say)}` : ''}</p>${bad}
        ${rest && lists.length ? `<div class="mf-imp-kinds"><p>${nfi(rest.rows)} row${rest.rows === 1 ? '' : 's'} with ${esc(rest.heading)} ${esc(rest.values.join(' or '))} ${rest.rows === 1 ? 'was' : 'were'} left out. Bring ${rest.rows === 1 ? 'it' : 'them'} into another list:</p><div class="ws-row"><select data-mf-imp-to aria-label="List to bring them into">${lists.map(([a, x]) => `<option value="${esc(a)}|${esc(x.key)}">${esc(x.plural)}</option>`).join('')}</select><button type="button" class="ws-btn ghost" data-mf-imp="other" ${imp.busy ? 'disabled' : ''}>Import into it</button></div></div>` : ''}
        ${next ? `<p class="mf-imp-said">${esc(next.said)}</p>` : ''}
        <div class="ws-row">${next ? `<button type="button" class="ws-btn primary" data-mf-imp="next" ${imp.busy ? 'disabled' : ''}>${esc(next.label)}</button>` : imp.chat ? `<a class="ws-btn primary" href="#made?m=${esc(m.key)}&e=${esc(e.key)}" data-mf-imp="open">Open ${esc(plural)}</a>` : '<button type="button" class="ws-btn primary" data-mf-imp="close">Done</button>'}<button type="button" class="ws-btn ghost" data-mf-imp="undo" ${imp.busy ? 'disabled' : ''}>${imp.busy ? 'Undoing…' : 'Undo this import'}</button></div></section>`;
    }
    if (imp.step === 'preview' && imp.preview) {
      const p = imp.preview, c = p.counts || {}, go = (c.new || 0) + (c.update || 0), plan = planOf(p), header = p.header || [];
      const fields = e.fields, want = imp.want || (imp.want = new Set());
      const colOpts = (sel, none) => `<option value="">${esc(none)}</option>${header.map((h, i) => `<option value="${i}" ${sel === i ? 'selected' : ''}>${esc(h || `Column ${i + 1}`)}</option>`).join('')}`;
      const refList = ref => { const [ra, re] = String(ref || '').split('.'), en = findEntity(ref); return records(ra, re).map(r => [r.id, titleOf(r, en)]); };
      // One value for every row (B30): a choice, a linked record, a date, a number or words.
      const constant = f => {
        const cur = plan.values[f.key] ?? '', attrs = `data-mf-val="${esc(f.key)}" aria-label="${esc(f.label)} for every row"`;
        const choose = list => `<select ${attrs}><option value="">Choose…</option>${list.map(([v, t]) => `<option value="${esc(v)}" ${v === cur || String(t).toLowerCase() === String(cur).toLowerCase() ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
        if (f.type === 'select') return choose((f.options || []).map(o => [o, o]));
        if (f.type === 'ref') return choose(refList(f.ref));
        if (f.type === 'yesno') return choose([['yes', 'Yes'], ['no', 'No']]);
        const type = f.type === 'date' ? 'date' : ['number', 'money'].includes(f.type) ? 'number' : 'text';
        return `<input ${attrs} type="${type}" value="${esc(cur)}"${type === 'number' ? ' step="any" inputmode="decimal"' : ''}>`;
      };
      const pick = f => {
        const one4all = !Number.isInteger(plan.mapping[f.key]) && (plan.values[f.key] !== undefined || want.has(f.key));
        return `<div class="mf-imp-f"><label><span>${esc(f.label)}${f.required ? ' <small>needed</small>' : ''}</span><select data-mf-map="${esc(f.key)}" aria-label="Column for ${esc(f.label)}"><option value="">Not imported</option><option value="v" ${one4all ? 'selected' : ''}>One value for every row</option>${header.map((h, i) => `<option value="${i}" ${plan.mapping[f.key] === i ? 'selected' : ''}>${esc(h || `Column ${i + 1}`)}</option>`).join('')}</select></label>${one4all ? constant(f) : ''}</div>`;
      };
      // A record with rows (an order's watches, a stock move's products): which rows make one record, and their columns (B01, B03).
      const rowFields = fields.filter(f => f.type === 'lines' && (f.columns || []).some(x => !x.formula));
      const groupPick = rowFields.length ? `<div class="mf-imp-f"><label><span>One ${esc(one)} for</span><select data-mf-group aria-label="Rows that make one ${esc(one)}"><option value="">Each row</option>${header.map((h, i) => `<option value="${i}" ${plan.group === i ? 'selected' : ''}>Rows with the same ${esc(h || `Column ${i + 1}`)}</option>`).join('')}</select></label></div>` : '';
      const linesPick = f => `<fieldset class="mf-imp-lines"><legend>${esc(f.label)}</legend>${(f.columns || []).filter(x => !x.formula).map(x => `<div class="mf-imp-f"><label><span>${esc(x.label)}</span><select data-mf-line="${esc(f.key)}.${esc(x.key)}" aria-label="Column for ${esc(x.label)}">${colOpts((plan.lines[f.key] || {})[x.key], 'Not imported')}</select></label></div>`).join('')}</fieldset>`;
      // The file's own words that are not choices or names yet, each with what it could be (B31, B32).
      const fieldOf = k => { const [a, b] = k.split('.'), f = fields.find(y => y.key === a); return b ? f?.columns?.find(y => y.key === b) : f; };
      const labelOf = k => { const [a, b] = k.split('.'); return b ? `${fields.find(y => y.key === a)?.label || a} · ${fieldOf(k)?.label || b}` : fieldOf(k)?.label || a; };
      const matchKeys = [...new Set([...(p.unmatched || []).map(u => u.field), ...Object.keys(plan.choices)])].filter(fieldOf);
      const matches = matchKeys.map(k => {
        const f = fieldOf(k), u = (p.unmatched || []).find(x => x.field === k);
        const opts = f.type === 'select' ? (f.options || []).map(o => [o, o]) : u?.options?.length ? u.options.map(o => [o.id, o.title]) : refList(f.ref);
        const line = (from, rows, to) => { const sel = opts.find(([v, t]) => v === to || String(t).toLowerCase() === String(to || '').toLowerCase())?.[0] || ''; return `<li><span>${esc(from)}${rows ? ` <small>${nfi(rows)} ${rows === 1 ? 'row' : 'rows'}</small>` : ''}</span><select data-mf-choice="${esc(k)}" data-from="${esc(from)}" aria-label="${esc(labelOf(k))}: ${esc(from)}"><option value="">Not matched</option>${opts.map(([v, t]) => `<option value="${esc(v)}" ${v === sel ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></li>`; };
        return `<div class="mf-imp-match"><p>${esc(labelOf(k))}</p><ul>${Object.entries(plan.choices[k] || {}).map(([from, to]) => line(from, 0, to)).join('')}${(u?.values || []).map(v => line(v.value, v.rows, '')).join('')}</ul></div>`;
      }).join('');
      const unmatchedRows = (p.unmatched || []).reduce((t, u) => t + u.values.length, 0);
      // A file with rows of several kinds (B10): only the kind this list keeps.
      const k = p.kinds, oc = plan.only?.column ?? k?.column, onlyVals = plan.only?.values || [];
      const kindVals = k && k.column === oc ? k.values : onlyVals.map(v => ({ value: v }));
      const kinds = Number.isInteger(oc) && kindVals.length ? `<div class="mf-imp-kinds" data-mf-kinds="${oc}"><p>${onlyVals.length ? `Only rows with ${esc(header[oc] || 'this column')} ${esc(onlyVals.join(' or '))} come in here.` : `This file has ${kindVals.length} kinds of rows by ${esc(header[oc] || k.heading)}. Bring in only:`}</p><div class="mf-imp-pills">${kindVals.map(v => `<label class="mf-imp-pill"><input type="checkbox" data-mf-only="${esc(v.value)}" ${onlyVals.some(o => o.toLowerCase() === String(v.value).toLowerCase()) ? 'checked' : ''}><span>${esc(v.value)}${v.rows ? ` <small>${nfi(v.rows)} ${v.rows === 1 ? 'row' : 'rows'}</small>` : ''}</span></label>`).join('')}</div></div>` : '';
      // Rows that look like duplicates stay out unless the owner keeps them (B10).
      const likely = p.likely || [];
      const likelyNote = likely.length ? `<div class="mf-imp-likely"><p>${likely.length === 1 ? '1 row looks like a duplicate' : `${nfi(likely.length)} rows look like duplicates`}${plan.keepLikely ? '' : `, so ${likely.length === 1 ? 'it stays' : 'they stay'} out`}:</p><ul>${likely.slice(0, 5).map(r => `<li><b>${esc(r.label)}</b> ${esc(r.why)}</li>`).join('')}</ul><label class="mf-imp-keep"><input type="checkbox" data-mf-keep ${plan.keepLikely ? 'checked' : ''}><span>Bring ${likely.length === 1 ? 'it' : 'them'} in anyway</span></label></div>` : '';
      // Each record says what it is, and why it cannot come in (B11).
      const about = r => {
        if (r.why && r.status !== 'likely') return `<small class="mf-imp-why">${esc(r.why)}</small>`;
        if (r.changes?.length) return `<small>${esc(r.changes.join(' · '))}</small>`;
        const bits = fields.filter(f => f.key !== e.title && importable(f) && (Number.isInteger(plan.mapping[f.key]) || plan.values[f.key] !== undefined)).slice(0, 3)
          .map(f => (f.type === 'ref' ? r.shown?.[f.key] || '' : show(f, r.values?.[f.key], r))).filter(Boolean);
        if (!p.grouped) for (const f of rowFields) { const nl = Array.isArray(r.values?.[f.key]) ? r.values[f.key].length : 0; if (nl) bits.push(`${nl} ${nl === 1 ? 'row' : 'rows'} of ${f.label.toLowerCase()}`); }
        return bits.length ? `<small>${esc(bits.join(' · '))}</small>` : '';
      };
      const list = `<ul class="mf-imp-list">${(p.sample || []).slice(0, 6).map(r => `<li class="mf-imp-row"><div><b>${esc(r.label || `Row ${r.row}`)}</b>${about(r)}</div>${chip(STATUS_WORD[r.status] || [r.status, ''])}</li>`).join('')}</ul>`;
      const parts = [c.new && `${nfi(c.new)} new`, c.update && `${nfi(c.update)} to update`, c.same && `${nfi(c.same)} already here`, c.duplicate && `${nfi(c.duplicate)} repeated`, c.invalid && `${nfi(c.invalid)} with a problem`, c.likely && `${nfi(c.likely)} left out`].filter(Boolean);
      const count = `<p class="mf-imp-count"><b>${nfi(c.rows)} row${c.rows === 1 ? '' : 's'}</b> in ${esc(p.file?.name || 'your file')}${c.other ? ` (${nfi(c.other)} of another kind left out)` : ''}${p.grouped ? ` make ${nfi(c.records)} ${c.records === 1 ? esc(one) : esc(plural)}` : ''}${parts.length ? `: ${parts.join(' · ')}` : ''}.</p>`;
      const probs = (p.problems || []).filter(x => x.status !== 'likely');
      // Most rows reading as repeats means the file names its records by a column this list does not use (28 Dec 2026).
      const repeats = c.duplicate && c.duplicate > c.rows / 4 ? `<p class="mf-warn" role="note">${nfi(c.duplicate)} of ${nfi(c.rows)} rows look like repeats of another row, so they would stay out. If each row is its own ${esc(one)}, choose the column with its number under “Which column fills which field”.</p>` : '';
      // A part the owner opened stays open while the preview redraws after each change.
      const opened = (k, first) => ((imp.open ||= {})[k] ?? first ? 'open' : '');
      return `<section class="mf-imp" id="mf-imp" aria-label="Import ${esc(plural)}">${head}
        ${imp.said || p.rodo ? `<p class="mf-imp-said">${esc(imp.said || p.rodo)}</p>` : ''}
        ${kinds}${count}${repeats}${list}
        ${p.priceChanges?.length ? `<details class="mf-imp-more" data-mf-open="prices" ${opened('prices', true)}><summary>Prices that change <small>${nfi(p.priceChanges.length)}</small></summary><ul class="mf-imp-prob">${p.priceChanges.slice(0, 30).map(x => `<li>${esc(x.label)}: ${esc(x.text)}</li>`).join('')}</ul>${p.priceChanges.length > 30 ? `<p class="mf-small">And ${nfi(p.priceChanges.length - 30)} more.</p>` : ''}</details>` : ''}
        ${matches ? `<details class="mf-imp-more" data-mf-open="match" ${opened('match', true)}><summary>Match your file’s words${unmatchedRows ? ` <small>${nfi(unmatchedRows)}</small>` : ''}</summary><p class="mf-imp-hint">These words aren’t choices or names in this list yet. Match each one, or leave it.</p>${matches}</details>` : ''}
        ${likelyNote}
        <details class="mf-imp-more" data-mf-open="map" ${opened('map', !go && !!c.invalid)}><summary>Which column fills which field</summary><div class="mf-imp-map">${fields.filter(importable).map(pick).join('')}${groupPick}${rowFields.map(linesPick).join('')}</div></details>
        ${leftOut(p).length ? `<p class="mf-imp-left">Not kept from your file: ${esc(leftOut(p).join(', '))}. <button type="button" class="ws-link" data-mf-imp="ask">Ask BaseLattice to add ${leftOut(p).length === 1 ? 'a field for it' : 'fields for them'}</button></p>` : ''}
        ${probs.length ? `<details class="mf-imp-more" data-mf-open="probs" ${opened('probs', false)}><summary>${probs.length} row${probs.length === 1 ? '' : 's'} with a problem</summary><ul class="mf-imp-prob">${probs.slice(0, 30).map(x => `<li>Row ${esc(x.row)}${x.label ? ` · ${esc(x.label)}` : ''}: ${esc(x.why)}</li>`).join('')}</ul></details>` : ''}
        ${p.sameFile ? '<p class="mf-small">This exact file was imported here before. Import it again only if you mean to.</p>' : ''}${bad}
        <div class="ws-row"><button type="button" class="ws-btn primary" data-mf-imp="run" ${!go || imp.busy ? 'disabled' : ''}>${imp.busy ? (imp.step === 'preview' && imp.running ? 'Importing…' : 'One moment…') : go ? `Import ${nfi(go)} ${go === 1 ? esc(one) : esc(plural)}` : 'Nothing new to import'}</button></div></section>`;
    }
    return `<section class="mf-imp" id="mf-imp" aria-label="Import ${esc(plural)}">${head}
      <p class="mf-sub">A spreadsheet (CSV or Excel), a PDF or a photo of your book. BaseLattice matches the columns, and you see every row before anything is saved.</p>
      <label class="mf-imp-pick${imp.busy ? ' busy' : ''}"><input type="file" id="mf-imp-file" class="vh" accept=".csv,.tsv,.txt,.xlsx,.pdf,image/png,image/jpeg,image/webp,image/heic" ${imp.busy ? 'disabled' : ''}><span>${imp.busy ? 'Reading your file…' : 'Choose a file'}</span></label>${bad}</section>`;
  }
  /* The whole file as the server's import reads it: CSV text up to its 330,000 characters, an Excel file
     as it is (the server turns it into a table), a PDF or a picture for Rodo to read. */
  async function importSource(f) {
    const name = f.name.slice(0, 120);
    const b64 = async () => { const bytes = new Uint8Array(await f.arrayBuffer()); let bin = ''; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(bin); };
    if (/\.xlsx$/i.test(name)) { if (f.size > 3e6) throw new Error('That Excel file is too large. Split it into smaller files.'); return { name, kind: 'xlsx', data: await b64() }; }
    if (/\.(csv|tsv|txt)$/i.test(name) || /^text\//.test(f.type)) {
      let text = await f.text();
      if (/\.tsv$/i.test(name)) text = text.split(/\r?\n/).map(l => l.split('\t').map(c => /[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c).join(',')).join('\n');
      if (!text.trim()) throw new Error('That file looks empty.');
      // A long file comes in parts, each with the heading row, cut between rows (B05).
      const parts = text.length > 320000 ? csvParts(text) : [text];
      return { name, kind: 'table', text: parts[0], parts: parts.slice(1), total: parts.length };
    }
    if (/\.xls$/i.test(name)) throw new Error('Older .xls files cannot be read here. Save it as .xlsx or CSV and choose that.');
    return window.BLAssistant.readAttachment(f, { pdf: true });
  }
  async function importRead(src) {
    const it = imp; if (!it || !A) return;
    it.busy = true; it.error = ''; drawImp();
    try {
      const f = src instanceof Blob ? await importSource(src) : src;
      if (f.fileId) {
        // A file the owner already gave, for the rows of another kind (B10).
        it.fileId = f.fileId; it.said = ''; it.src = null; it.part = null;
      } else {
        const saved = f.kind === 'table' ? await A.call('/api/ws/data/files', { name: f.parts && f.total > 1 ? f.name.replace(/(\.\w+)?$/, ` (part ${f.total - f.parts.length} of ${f.total})$1`) : f.name, kind: 'table', text: f.text })
          : await A.call('/api/ws/data/convert', { app: it.app, entity: it.entity, name: f.name, kind: f.kind, data: f.data, mediaType: f.mediaType || '', ...(f.from && { from: f.from }) });
        it.fileId = saved.file.id; it.said = saved.say || '';
        // What is left of a long file: an Excel file by its next row, a CSV file by its next part.
        it.src = f.kind === 'xlsx' ? f : f.kind === 'table' && f.parts?.length ? f : null;
        it.part = saved.part || (f.kind === 'table' && f.total > 1 ? { n: f.total - f.parts.length, of: f.total } : null);
        if (f.kind === 'table' && f.total > 1 && !it.said) it.said = `Your file is long, so it comes in ${f.total} parts. This is part ${it.part.n}; after you import it, you can bring in the next one.`;
      }
      const p = await A.call('/api/ws/data/preview', { app: it.app, entity: it.entity, file: it.fileId, ...(f.only && { only: f.only }) });
      if (p.say && !p.counts) it.error = p.say; else { it.preview = p; it.step = 'preview'; }
    } catch (x) { if (!x.quiet) it.error = x.message || 'That file could not be read.'; }
    it.busy = false; if (imp === it) drawImp();
  }
  /* The next part of a long file, if any: what the button says and what to send. */
  function nextPart(it) {
    const p = it?.part, f = it?.src;
    if (!p || !f) return null;
    if (f.kind === 'xlsx' && p.to < p.total) { const to = Math.min(p.total, p.to + 5000); return { said: `${(p.total - p.to).toLocaleString('en-GB')} more rows in ${f.name}.`, label: `Import rows ${(p.to + 1).toLocaleString('en-GB')} to ${to.toLocaleString('en-GB')}`, src: { ...f, from: p.to } }; }
    if (f.kind === 'table' && f.parts?.length) return { said: `${f.parts.length} more ${f.parts.length === 1 ? 'part' : 'parts'} of ${f.name}.`, label: `Import part ${p.n + 1} of ${p.of}`, src: { ...f, text: f.parts[0], parts: f.parts.slice(1) } };
    return null;
  }
  function importNext() {
    const it = imp, next = nextPart(it);
    if (!next) return;
    it.step = 'pick'; it.preview = null; it.done = null; it.error = '';
    importRead(next.src);
  }
  /* A long CSV in parts of at most 320,000 characters, each starting with the heading row; a cell with a line break
     inside quotes is never cut. */
  function csvParts(text, max = 320000) {
    const ends = [];
    let q = false;
    for (let i = 0; i < text.length; i++) { const c = text[i]; if (c === '"') q = !q; else if (c === '\n' && !q) ends.push(i); }
    if (ends.at(-1) !== text.length - 1) ends.push(text.length);
    const head = text.slice(0, ends[0]), parts = [];
    let start = ends[0] + 1, last = start;
    for (const e of ends.slice(1)) {
      if (e - start + head.length + 1 > max && last > start) { parts.push(`${head}\n${text.slice(start, last)}`); start = last; }
      last = e + 1;
    }
    if (last > start) parts.push(`${head}\n${text.slice(start, last)}`);
    return parts.length ? parts : [text];
  }
  /* Columns of the file that fill no field: the owner sees them before importing (B04). */
  const leftOut = p => { const used = new Set([...Object.values(p?.mapping || {}), ...Object.values(p?.lines || {}).flatMap(c => Object.values(c || {}))]); return (p?.header || []).map((h, i) => [String(h || '').trim(), i]).filter(([h, i]) => h && !used.has(i)).map(([h]) => h).slice(0, 20); };
  async function importRemap(plan) {
    const it = imp; if (!it?.fileId) return;
    // The screen stays as the owner set it until the answer comes (only the Import button waits), and only the
    // newest answer is shown: an older one that comes back later does not undo a newer choice.
    const seq = it.seq = (it.seq || 0) + 1;
    it.busy = true; it.error = '';
    const run = document.querySelector('#mf-imp [data-mf-imp="run"]'); if (run) { run.disabled = true; run.textContent = 'One moment…'; }
    let got = null, error = '';
    try { got = await A.call('/api/ws/data/preview', { app: it.app, entity: it.entity, file: it.fileId, ...plan }); }
    catch (x) { if (!x.quiet) error = x.message; }
    if (seq !== it.seq) return;
    if (got) it.preview = got;
    it.error = error; it.busy = false; if (imp === it) drawImp();
  }
  /* The plan as the owner set it on the screen: columns, one value for every row, rows of one record, matches, kinds. */
  function readPlan(root) {
    const it = imp, plan = { mapping: {}, values: {}, group: null, lines: {}, choices: {}, only: null, keepLikely: false };
    const want = it.want || (it.want = new Set());
    root.querySelectorAll('[data-mf-map]').forEach(sel => {
      const k = sel.dataset.mfMap;
      if (/^\d+$/.test(sel.value)) { plan.mapping[k] = Number(sel.value); want.delete(k); }
      else if (sel.value === 'v') { want.add(k); const v = root.querySelector(`[data-mf-val="${CSS.escape(k)}"]`)?.value ?? ''; if (v !== '') plan.values[k] = v; }
      else want.delete(k);
    });
    const g = root.querySelector('[data-mf-group]');
    plan.group = g && /^\d+$/.test(g.value) ? Number(g.value) : null;
    root.querySelectorAll('[data-mf-line]').forEach(sel => { if (/^\d+$/.test(sel.value)) { const [a, b] = sel.dataset.mfLine.split('.'); (plan.lines[a] ||= {})[b] = Number(sel.value); } });
    root.querySelectorAll('[data-mf-choice]').forEach(sel => { if (sel.value) (plan.choices[sel.dataset.mfChoice] ||= {})[sel.dataset.from] = sel.value; });
    const box = root.querySelector('[data-mf-kinds]'), on = [...root.querySelectorAll('[data-mf-only]')].filter(x => x.checked).map(x => x.dataset.mfOnly);
    if (box && on.length) plan.only = { column: Number(box.dataset.mfKinds), values: on };
    plan.keepLikely = !!root.querySelector('[data-mf-keep]')?.checked;
    return plan;
  }
  /* After importing the rows of one kind: the rest of the file, and the lists it could go to (B10). */
  function otherKind(it) {
    const p = it?.preview, k = p?.kinds, only = p?.only, rows = it?.done?.import?.counts?.other || 0;
    if (!rows || !k || !only || only.column !== k.column) return null;
    const values = k.values.map(v => v.value).filter(v => !only.values.some(o => o.toLowerCase() === String(v).toLowerCase()));
    return values.length ? { rows, values, heading: k.heading, column: k.column } : null;
  }
  // The lists the rest of the file could go to: the one whose fields fit the file's headings best comes first.
  const fitOf = (en, header) => {
    const n = t => String(t || '').toLowerCase().replace(/[^a-z0-9]/g, ''), hs = header.map(n).filter(Boolean);
    return (en.fields || []).filter(f => [n(f.label), n(f.key)].some(w => w.length > 2 && hs.some(h => h === w || h.includes(w)))).length;
  };
  const otherLists = (app, entity, header = []) => (V?.modules || []).filter(x => usable(x)).flatMap(x => x.spec.entities.map(en => [x.key, en])).filter(([a, en]) => !(a === app && en.key === entity))
    .map((x, i) => [x, fitOf(x[1], header), i]).sort((a, b) => b[1] - a[1] || a[2] - b[2]).map(([x]) => x);
  async function importRun() {
    const it = imp, p = it?.preview; if (!p) return;
    it.busy = true; it.running = true; it.error = ''; drawImp();
    try {
      const sum = modOf(it.app);
      if (sum?.gate?.length && (sum.data?.status ?? 'needed') === 'needed') await A.call(`/api/ws/data/setup/${encodeURIComponent(it.app)}`, { mode: 'import' });
      const done = await A.call('/api/ws/data/import', { app: it.app, entity: it.entity, file: it.fileId, ...planOf(p), ...(p.sameFile && { again: true }) });
      // The owner saw the rows with problems before tapping Import, so the totals are accepted (as on the iPhone).
      if (done.import?.id) await A.call(`/api/ws/data/import/${encodeURIComponent(done.import.id)}/accept`, { acceptDifferences: true }).catch(() => {});
      it.done = done; it.step = 'done';
      V = await A.call('/api/ws/made'); window.BLDelivery?.reset();
    } catch (x) { if (!x.quiet) it.error = x.message; }
    it.busy = false; it.running = false; if (imp === it) drawImp();
  }
  async function importUndo() {
    const it = imp, id = it?.done?.import?.id; if (!id) return;
    it.busy = true; drawImp();
    try {
      const r = await A.call(`/api/ws/data/import/${encodeURIComponent(id)}/undo`, {});
      V = await A.call('/api/ws/made'); window.BLDelivery?.reset();
      imp = null; A.toast(r.manual?.length ? `Import undone, except ${r.manual.length} record${r.manual.length === 1 ? '' : 's'} changed since.` : 'Import undone.');
    } catch (x) { if (!x.quiet) it.error = x.message; }
    if (imp === it) it.busy = false; drawImp();
  }
  /* The import draws on its module page, or in Rodo's chat under the message that offered it (22 Dec 2026:
     "I prefer to do all this through chat"). The chat repaints its own messages and leaves a slot for it. */
  const drawImp = () => (inChat() ? fillChat(document) : A.draw());
  function chatImport(app, entity, file, key) {
    imp = { app, entity, step: 'pick', chat: key || 'chat', ...(file && { pending: file }) };
  }
  const chatImportKey = () => (imp?.chat && inChat() ? imp.chat : '');
  function fillImp(slot) {
    const m = modOf(imp?.app), e = m?.spec.entities.find(x => x.key === imp?.entity);
    // Closed or undone: the chat draws its message again, with its Import button.
    if (!imp?.chat) { slot.innerHTML = ''; window.BLAssistant?.repaint?.(); return; }
    if (!usable(m) || !e) { slot.innerHTML = '<p class="mf-err" role="alert">That list is not available just now. Open Modules to import into it.</p>'; return; }
    slot.innerHTML = importView(m.spec, e).replace('id="mf-imp"', 'id="mf-imp-chat"');
    wireImp(slot);
    if (imp.pending) { const f = imp.pending; delete imp.pending; importRead(f); }
  }
  function wireImp(root) {
    root.querySelectorAll('[data-mf-imp]').forEach(b => b.addEventListener('click', () => {
      const what = b.dataset.mfImp;
      if (what === 'close' || what === 'open') { imp = null; if (what === 'close') drawImp(); }
      else if (what === 'run') importRun(); else if (what === 'undo') importUndo(); else if (what === 'next') importNext();
      else if (what === 'other') {
        const it = imp, rest = otherKind(it), [a, en] = String(root.querySelector('[data-mf-imp-to]')?.value || '').split('|');
        if (!rest || !a || !en) return;
        const src = { fileId: it.fileId, only: { column: rest.column, values: rest.values } };
        if (it.chat) { imp = { app: a, entity: en, step: 'pick', chat: it.chat, pending: src }; drawImp(); } else importFile(a, en, src);
      }
      else if (what === 'ask') {
        const p = imp?.preview, e = modOf(imp?.app)?.spec.entities.find(x => x.key === imp?.entity);
        if (p && e) window.BLAssistant?.ask(`Add fields to ${e.plural} for these columns of my file ${p.file?.name || ''}: ${leftOut(p).join(', ')}. Keep what is there.`);
      }
    }));
    root.querySelector('#mf-imp-file')?.addEventListener('change', ev => { const f = ev.target.files?.[0]; if (f) importRead(f); });
    root.querySelectorAll('[data-mf-open]').forEach(el => el.addEventListener('toggle', () => { if (imp) (imp.open ||= {})[el.dataset.mfOpen] = el.open; }));
    // A value typed for every row counts when the owner leaves its box or presses Enter: a date's change comes while
    // it is still being typed, and drawing the preview again then would take the box away (B30).
    root.querySelectorAll('input[data-mf-val]').forEach(el => {
      const send = () => { if (el.isConnected && el.value !== (el.dataset.sent ?? el.defaultValue)) { el.dataset.sent = el.value; importRemap(readPlan(root)); } };
      el.addEventListener('blur', send);
      el.addEventListener('keydown', ev => { if (ev.key === 'Enter') { ev.preventDefault(); send(); } });
      el.addEventListener('change', () => { if (document.activeElement !== el) send(); });
    });
    root.querySelectorAll('[data-mf-map], select[data-mf-val], [data-mf-group], [data-mf-line], [data-mf-choice], [data-mf-only], [data-mf-keep]').forEach(el => el.addEventListener('change', () => {
      // Choosing "One value for every row" first shows its box; the preview waits for the value.
      if (el.matches('[data-mf-map]') && el.value === 'v') { (imp.want ||= new Set()).add(el.dataset.mfMap); drawImp(); return; }
      importRemap(readPlan(root));
    }));
  }
  /* From Rodo's chat: the owner sent a list that one of their modules keeps. Opens the import with that file. */
  function importFile(app, entity, file) {
    imp = { app, entity, step: 'pick', ...(file && { pending: file }) };
    const hash = `#made?m=${encodeURIComponent(app)}&e=${encodeURIComponent(entity)}`;
    if (location.hash === hash) A?.draw(); else location.hash = hash;
  }

  const mfIc = d => `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const INFO_ICON = mfIc('<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>'), SPARK_ICON = mfIc('<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/>');
  const UPLOAD_ICON = mfIc('<path d="M12 16V4M7 9l5-5 5 5M5 20h14"/>'), PLUS_ICON = mfIc('<path d="M12 5v14M5 12h14"/>');
  const DOTS_V = mfIc('<circle cx="12" cy="5" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="12" cy="19" r="1.4"/>');
  const STEP_L = mfIc('<path d="m15 6-6 6 6 6"/>'), STEP_R = mfIc('<path d="m9 6 6 6-6 6"/>');

  /* Lists of things with a photo (products and anything like them, 23 Dec 2026): a simple tile each, with the
     photo, the name, the code and a ⋮ menu, up to three in a line. Every list shows one screen at a time, with
     page buttons under it. */
  /* The record's own picture (a product photo): a photo field shown in the list or among the first three. A proof
     photo further down (a receipt, the client's WhatsApp OK) is not what the record looks like: such lists keep
     their rows, figures and status (case 02, rows 79 and 105: they showed a letter box and the title only). */
  // In a list the amount already shows its currency: "Day pay · AED 140", not "Day pay AED · AED 140" (case 02, row 67).
  // B137 (QC 25 Dec): a money field's currency leaves its name (the amount shows it) only when no other field of its
  // list would then have the same name: "Wholesale price AED" and "Wholesale price QAR" keep their codes.
  const bareLabel = f => String(f.label).replace(/\s+\(?[A-Z]{3}\)?$/, '');
  const twinNamed = new WeakMap();
  const hasTwin = f => {
    if (!twinNamed.has(f)) { const e = (V?.modules || []).flatMap(m => m.spec?.entities || []).find(x => x.fields?.includes(f)); twinNamed.set(f, !!e && e.fields.some(x => x !== f && bareLabel(x).trim().toLowerCase() === bareLabel(f).trim().toLowerCase())); }
    return twinNamed.get(f);
  };
  const listLabel = f => (f.type === 'money' && !hasTwin(f) ? bareLabel(f) || f.label : f.label);
  const photoOf = e => e.fields.find((f, i) => f.type === 'image' && (f.list || i < 3));
  // A catalogue: an item list (products and the like), or one of no set kind that has no date. Only a catalogue shows
  // as photo tiles without intro and figures; costs, jobs or returns with a photo keep their rows and figures (B75).
  const catalogueOf = e => e.base === 'item' || ((!e.base || e.base === 'other') && !e.fields.some(f => f.type === 'date'));
  const codeOf = e => e.fields.find(f => f.auto && f.key !== e.title)
    || e.fields.find(f => f.key !== e.title && f.type === 'text' && /sku|code|number|\bno\b|\bref|barcode|\bid\b/i.test(`${f.key} ${f.label}`))
    || e.fields.find(f => f.key !== e.title && f.list && f.type === 'text');
  // B126 (QC 25 Dec): a page is enough to scroll, the same on every screen: 25 rows, or 24 photo tiles (whole rows of
  // one, two or three), with the page buttons after the last one. No longer one screen at a time: a phone showed 3.
  let pageAt = {};
  const perPage = kind => (kind === 'tiles' ? 24 : 25);
  function pager(key, at, pages) {
    if (pages <= 1) return '';
    // The first and last pages and the ones either side of this one: ‹ 1 … 4 5 6 … 9 ›
    const nums = [...new Set([0, at - 1, at, at + 1, pages - 1])].filter(n => n >= 0 && n < pages).sort((a, b) => a - b);
    const btns = nums.map((n, i) => `${i && n - nums[i - 1] > 1 ? '<span class="mf-pg-gap" aria-hidden="true">…</span>' : ''}<button type="button" class="mf-pg-n" data-mf-page="${n}"${n === at ? ' aria-current="page"' : ''} aria-label="Page ${n + 1}">${n + 1}</button>`).join('');
    return `<nav class="mf-pager" aria-label="Pages" data-mf-pkey="${esc(key)}"><button type="button" class="mf-pg-step" data-mf-page="${at - 1}"${at ? '' : ' disabled'} aria-label="Previous page">${STEP_L}</button>${btns}<button type="button" class="mf-pg-step" data-mf-page="${at + 1}"${at < pages - 1 ? '' : ' disabled'} aria-label="Next page">${STEP_R}</button></nav>`;
  }
  /* ---------- Filters on a list (23 Dec 2026): chips made from the list's own fields ----------
     A choice, yes-or-no or link field, a text field whose values repeat (a brand, a supplier), whether it is
     available (a list with stock) and when it was added; only where there are two values or more to choose from. */
  let filt = {};
  const CHEV_D = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';
  // How many are available: worked out by the server in the record's stock book, never here.
  const availOf = r => r.books?.length ? Number(r.books[0].available ?? r.books[0].on_hand ?? 0) : null;
  const dayOf = v => { const d = new Date(v); return Number.isNaN(d.getTime()) ? '' : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  function filtersOf(e, all) {
    const out = [], have = f => [...new Set(all.map(r => r.values?.[f.key]).filter(v => v != null && v !== ''))];
    if (all.some(r => r.books?.length)) out.push({ key: '_avail', label: 'Availability', options: [['yes', 'Available'], ['no', 'Not available']], test: (r, v) => (availOf(r) > 0) === (v === 'yes') });
    for (const f of e.fields) {
      if (f.book || f.rollup || f.formula || f.auto) continue;
      const vals = have(f);
      if (f.type === 'select') { const opts = (f.options || []).filter(o => vals.includes(o)); if (opts.length > 1) out.push({ key: f.key, label: f.label, options: opts.map(o => [o, o]), test: (r, v) => r.values?.[f.key] === v }); }
      else if (f.type === 'yesno') { if (all.some(r => r.values?.[f.key]) && all.some(r => !r.values?.[f.key])) out.push({ key: f.key, label: f.label, options: [['yes', 'Yes'], ['no', 'No']], test: (r, v) => !!r.values?.[f.key] === (v === 'yes') }); }
      else if (f.type === 'ref') { const opts = vals.map(id => [String(id), show(f, id)]).filter(o => o[1]).sort((a, b) => a[1].localeCompare(b[1])); if (opts.length > 1 && opts.length <= 60) out.push({ key: f.key, label: f.label, options: opts, test: (r, v) => String(r.values?.[f.key] ?? '') === v }); }
      else if (f.type === 'text' && vals.length > 1 && vals.length <= 40 && vals.length <= all.length * 0.6) out.push({ key: f.key, label: f.label, options: vals.map(String).sort((a, b) => a.localeCompare(b)).map(v => [v, v]), test: (r, v) => String(r.values?.[f.key] ?? '') === v });
    }
    // When it was added, once the records were not all added on the same day.
    if (new Set(all.map(r => dayOf(r.created_at))).size > 1) out.push({ key: '_added', label: 'Date added', options: [['1', 'Today'], ['7', 'Last 7 days'], ['30', 'Last 30 days'], ['365', 'Last 12 months']],
      test: (r, v) => v === '1' ? dayOf(r.created_at) === today() : Date.now() - Date.parse(r.created_at) <= Number(v) * 864e5 });
    return out.slice(0, 7);
  }
  function filterChips(key, F, on) {
    if (!F.length) return '';
    return `<div class="mf-filters" role="group" aria-label="Filters" data-mf-fkey="${esc(key)}">${F.map(x => {
      const cur = on[x.key], curL = cur == null ? '' : x.options.find(o => o[0] === cur)?.[1] || cur;
      return `<details class="mf-more mf-filter"><summary class="mf-fchip${cur == null ? '' : ' on'}"><span>${esc(cur == null ? x.label : `${x.label}: ${curL}`)}</span>${CHEV_D}</summary><div class="mf-pills mf-more-menu" role="menu" aria-label="${esc(x.label)}">${[['', 'All'], ...x.options].map(([v, l]) => `<button type="button" class="mf-pill" role="menuitemradio" aria-checked="${(cur ?? '') === v}" data-mf-filt="${esc(x.key)}" data-v="${esc(v)}">${esc(l)}</button>`).join('')}</div></details>`;
    }).join('')}</div>`;
  }
  function photoTiles(e, rows) {
    const ph = photoOf(e), code = codeOf(e);
    return `<ul class="mf-ptiles">${rows.map(r => {
      const t = titleOf(r, e), img = r.values?.[ph.key], c = code ? show(code, r.values?.[code.key], r) : '', av = availOf(r);
      const menu = teammate() ? `<button type="button" class="mf-pill" data-mf-go="${esc(r.id)}">Open</button>`
        : `<button type="button" class="mf-pill" data-mf-go="${esc(r.id)}">Open</button><button type="button" class="mf-pill mf-pill-rodo" data-mf-ask-rec="${esc(r.id)}">${SPARK_ICON}Ask BaseLattice</button><button type="button" class="mf-pill mf-pill-del" data-mf-del-ask="${esc(r.id)}">Delete</button>`;
      return `<li class="mf-ptile"><div class="mf-ptile-go" role="button" tabindex="0" data-mf-edit="${esc(r.id)}" title="${esc(t)}"><span class="mf-pimg">${img ? `<img src="/api/ws/made/image/${esc(img)}" alt="" loading="lazy">` : `<span aria-hidden="true">${esc(t.trim().charAt(0).toUpperCase())}</span>`}</span><span class="mf-ptxt"><b>${esc(t)}</b>${c ? `<small>${esc(c)}</small>` : ''}</span></div>${av == null ? '' : `<span class="mf-avail${av > 0 ? ' on' : ''}" role="img" aria-label="${av > 0 ? `${esc(av.toLocaleString('en-GB'))} available` : 'Not available'}" title="${av > 0 ? `${esc(av.toLocaleString('en-GB'))} available` : 'Not available'}"></span>`}<details class="mf-more mf-pmore"><summary class="mf-icon" aria-label="${esc(`More for ${t}`)}" title="More">${DOTS_V}</summary><div class="mf-pills mf-more-menu">${menu}</div></details></li>`;
    }).join('')}</ul>`;
  }
  let sized = false;
  function modulePage(m, e) {
    const list = records(m.key, e.key).filter(r => !q || Object.values(r.values || {}).some(v => String(v).toLowerCase().includes(q.toLowerCase())));
    const cols = e.fields.filter(f => f.list).slice(0, 5);
    // B141: a row is named as its record is: the title first (its number, when the name is empty), the rest after it.
    const tf = e.fields.find(f => f.key === e.title), firstCols = cols.length ? cols : e.fields.slice(0, 3);
    const shown = tf ? [tf, ...firstCols.filter(f => f.key !== tf.key)].slice(0, 5) : firstCols;
    const cellOf = (f, r) => (f === tf ? titleOf(r, e) : show(f, r.values?.[f.key], r));
    const counts = (() => {
      // One fluid row of glass tiles: the period counts, then the module's own tiles, no label twice.
      const all = e.period ? records(m.key, e.key).map(r => status(r, e)?.[0] || '') : [];
      const pairs = [...(e.period ? [e.period.active, e.period.soon, e.period.ended].map(w => [w, all.filter(s => s.startsWith(w)).length.toLocaleString('en-GB')]) : []), ...tilesView(m, e)];
      // "Active" and "Active contracts" with the same count are one tile: the record's own name doesn't make a new label.
      const names = [...new Set([e.plural, e.name, e.singular].filter(Boolean).flatMap(x => { const w = String(x).toLowerCase(); return [w, w.split(/\s+/).pop()]; }))].sort((a, b) => b.length - a.length);
      const bare = l => names.reduce((k, w) => k.replace(new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'g'), ''), String(l).trim().toLowerCase()).replace(/\s+/g, ' ').trim();
      const seen = new Set(), list = pairs.filter(([l, v]) => { const k = String(l).trim().toLowerCase(), b = `${bare(l)}|${v}`; if (seen.has(k) || seen.has(b)) return false; seen.add(k); seen.add(b); return true; });
      // A tile shows whole amounts: AED 3,500, not AED 3,500.00 (the record keeps the fils).
      // B160 (QC 25 Dec): a figure below zero is a warning (more went out than came in), with a way to add the stock.
      const below = v => /^[-−]\s*[A-Z]{0,3}\s*\d/.test(String(v).trim()) || /^[A-Z]{3}\s*[-−]\d/.test(String(v).trim());
      const neg = list.some(([, v]) => below(v)), hint = neg ? belowHint(m, e) : '';
      return list.length ? `<div class="ws-tiles mf-tiles">${list.map(([l, v]) => `<div class="ws-tile${below(v) ? ' neg' : ''}"><span>${esc(l)}</span>${bigFigure(String(v).replace(/(\d)\.00\b/g, '$1'))}</div>`).join('')}</div>${hint}` : '';
    })();
    const tabs = m.entities.length > 1 ? `<div class="ws-seg" role="tablist">${m.entities.map(x => `<a href="#made?m=${esc(m.key)}&e=${esc(x.key)}" class="${x.key === e.key ? 'on' : ''}" role="tab" aria-selected="${x.key === e.key}">${esc(x.plural)}</a>`).join('')}</div>` : '';
    const sorted = list.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
    // One screen at a time: this page of the list, and the page buttons under it.
    const photo = catalogueOf(e) && photoOf(e), pkey = `${m.key}.${e.key}`, per = perPage(photo ? 'tiles' : 'rows', pkey);
    const everyRec = records(m.key, e.key), F = everyRec.length >= 6 ? filtersOf(e, everyRec) : [], fon = filt[pkey] || {};
    const picked = sorted.filter(r => F.every(x => fon[x.key] == null || x.test(r, fon[x.key])));
    const pages = Math.max(1, Math.ceil(picked.length / per)), at = Math.min(Math.max(0, pageAt[pkey] || 0), pages - 1);
    const rows = picked.slice(at * per, (at + 1) * per), pages_ = pager(pkey, at, pages);
    // What this page shows, on top of the list: "1 — 12 of 102", or "8 suppliers" when it is all on one page.
    const nf = n => n.toLocaleString('en-GB'), many = picked.length;
    const shownLine = !rows.length ? '' : `<p class="mf-count">${pages > 1 ? `${nf(at * per + 1)} — ${nf(at * per + rows.length)} of ${nf(many)}` : `${nf(many)} ${esc(low(many === 1 ? e.name : e.plural))}`}</p>`;
    // A list with photos (products and the like): only the tabs, search, the count, the list and the page buttons
    // (23 Dec 2026: "products 102 and watches on hand no need to mention").
    const lean = photo && records(m.key, e.key).length;
    const sum = modOf(m.key), preview = PREVIEW.includes(sum?.status), fresh = startsEmpty(sum);
    // A new module (only its data choice open) has no "Not ready" note: adding the first record starts it fresh.
    // Other modules waiting for their data setup hide Add, as the server refuses their records until then.
    const canAdd = preview || !sum?.gate?.length || fresh;
    // Import stays open while the data setup waits for a file, also after an import was undone.
    const canImport = !preview && (A.owner?.() ?? true) && (canAdd || ['needed', 'importing'].includes(sum?.data?.status ?? 'needed'));
    // One "⋯" menu for everything but search and Add (23 Dec 2026: "make it simple").
    const more = withData => `<details class="mf-more"><summary class="mf-icon" aria-label="More" title="More">${mfIc('<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>')}</summary><div class="mf-pills mf-more-menu">${withData && canImport ? `<button type="button" class="mf-pill" data-mf="import">${UPLOAD_ICON}Import from a file</button>` : ''}${withData ? `<button type="button" class="mf-pill" data-mf="csv">${mfIc('<path d="M12 4v12M7 11l5 5 5-5M5 20h14"/>')}Download CSV</button>` : ''}${!teammate() && sum?.status === 'ACTIVE' && sum?.previous ? `<button type="button" class="mf-pill" data-mf-back="${esc(m.key)}">${mfIc('<path d="M9 14 4 9l5-5M4 9h11a5 5 0 0 1 0 10h-3"/>')}Go back to version ${esc(sum.previous.version)}</button>` : ''}${teammate() ? '' : `<a class="mf-pill" href="#made?d=${esc(m.key)}">${INFO_ICON}About</a><a class="mf-pill mf-pill-rodo" href="#made?d=${esc(m.key)}">${SPARK_ICON}Ask BaseLattice to change it</a>`}</div></details>`;
    const gated = !preview && sum?.gate?.length && !fresh ? `<div class="mf-sandbox mf-gate" role="note"><b>Not ready to use yet.</b> ${sum.gate.map(esc).join(' ')} <a class="ws-link" href="#delivery?tab=data">Set up its data</a></div>` : '';
    const banner = gated || (preview ? `<div class="mf-sandbox" role="note"><b>Test mode.</b> Records here are samples, kept apart from your real records, and removed when you switch the module on. <a class="ws-link" href="#made?d=${esc(m.key)}">Approve or change it</a></div>` : '');
    // An empty list's "⋯" goes beside the tabs, or into the empty card, never alone on its own row (B89).
    // B161: also when the list has an intro, which a phone does not show: the "⋯" is never alone above the tiles.
    const none = !records(m.key, e.key).length, moreBy = none ? (tabs ? 'tabs' : 'card') : '';
    const tabRow = moreBy === 'tabs' ? `<div class="mf-tabrow">${tabs}${more(false)}</div>` : tabs;
    return `<div class="mf">${banner}${tabRow}${lean ? '' : `${e.intro ? `<p class="ws-lede" data-head-sub>${esc(e.intro)}</p>` : ''}${counts}`}
      ${importView(m, e)}
      ${editing ? `<div class="mf-scrim" data-mf="cancel" aria-hidden="true"></div><div class="mf-sheet" role="dialog" aria-modal="true" aria-labelledby="mf-form-h" tabindex="-1"><button type="button" class="mf-sheet-x" data-mf="cancel" aria-label="Close">${CLOSE}</button>${form(m, e)}${editing !== 'new' && byId(editing) ? storyView(byId(editing), e) : ''}</div>` : ''}
      ${records(m.key, e.key).length ? `<div class="ws-tools"><label class="ws-filter-q"><span class="vh">Search ${esc(low(e.plural))}</span><input type="search" id="mf-q" value="${esc(q)}" placeholder="Search"></label>${editing || !canAdd ? '' : `<button type="button" class="mf-icon mf-plus" data-mf="new" aria-label="${esc(e.add)}" title="${esc(e.add)}">${PLUS_ICON}</button>`}${more(true)}</div>${filterChips(pkey, F, fon)}${shownLine}
        <div class="mf-scroll" data-k="${esc(pkey)}">${photo ? `<div class="mf-plist" data-mf-list="${esc(pkey)}">${rows.length ? photoTiles(e, rows) : '<p class="mf-small">Nothing matches. Try another search or filter.</p>'}</div>`
        : `<div class="ws-table-wrap mf-cards-wrap" data-mf-list="${esc(pkey)}"><table class="ws-table ws-click mf-rows"><thead><tr>${shown.map(f => `<th>${esc(listLabel(f))}</th>`).join('')}${e.period || e.due ? '<th></th>' : ''}<th class="mf-meta"></th><th class="mf-chev"><span class="vh">Open</span></th></tr></thead><tbody>${rows.map(r => { const cells = shown.map(f => cellOf(f, r)); return `<tr data-mf-edit="${esc(r.id)}" tabindex="0">${cells.map((c, i) => `<td data-l="${esc(listLabel(shown[i]))}"${['number', 'money'].includes(shown[i].type) && Number(r.values?.[shown[i].key]) < 0 ? ' class="mf-neg"' : ''}>${esc(c)}${i ? '' : flagOf(r).replace('class="mf-state', 'class="mf-flag mf-state')}</td>`).join('')}${e.period || e.due ? `<td class="mf-st">${chip(status(r, e))}</td>` : ''}<td class="mf-meta"> ${flagOf(r)}${esc(cells.slice(1).filter(Boolean).join(' · '))}</td><td class="mf-chev" aria-hidden="true">${CHEVRON}</td></tr>`; }).join('') || `<tr><td colspan="${shown.length + 3}">Nothing matches your search.</td></tr>`}</tbody></table></div>`}${pages_}</div>`
        : editing || (imp?.app === m.key && imp?.entity === e.key) ? '' : `<div class="ws-empty mf-empty"><span class="mf-empty-ic" aria-hidden="true">${PLUS_ICON}</span><p>${esc(e.empty || `No ${low(e.plural)} yet.`)}</p><div class="ws-row">${canAdd ? `<button type="button" class="ws-btn primary" data-mf="new" ${busy ? 'disabled' : ''}>${busy === `data:${m.key}` ? 'One moment…' : esc(e.add)}</button>` : ''}${canImport ? `<button type="button" class="ws-btn ghost" data-mf="import">${UPLOAD_ICON}Import from a file</button>` : ''}${moreBy === 'card' ? more(false) : ''}</div>${canAdd ? `<p class="mf-empty-hint">${teammate() ? 'Have a list? Paste it to BaseLattice in the <a class="ws-link" href="#rodo">BaseLattice tab</a> and add it all at once.' : 'Have a list? Paste it to BaseLattice below and add it all at once.'}</p>` : ''}${errOnly()}</div>`}
      ${sum?.run?.granted && sum.run.on && sum.run.entity === e.key ? `<p class="mf-small">BaseLattice adds ${sum.run.count} a day from ${hourWord(sum.run.hour)}. <a class="ws-link" href="#made?d=${esc(m.key)}">Change the daily run</a></p>` : ''}
</div>`;
  }

  /* ---------- a document: the template filled in, with the logo; the browser saves it as PDF ---------- */
  /* What only the owner should read never goes on a paper or into a message (28 Dec 2026: a shop's order printed our cost
     and margin): margin and profit always; a cost too, unless it is a purchase, where it is the price. */
  function ownerOnly(f, e, among = e?.fields || []) {
    if (!isFigure(f)) return false;
    if (f.private && !['purchase', 'in', 'vendor'].includes(e?.role)) return true; // BaseLattice marked it as the owner's own (B96)
    const label = String(f.label || '');
    if (/\b(margin|profit|mark-?up)\b/i.test(label)) return true;
    if (!/\bcosts?\b|\blanded\b|\b(buying|purchase) price\b/i.test(label) || /\b(delivery|shipping|freight|install\w*|service|labou?r)\b/i.test(label)) return false;
    if (['purchase', 'in', 'vendor'].includes(e?.role)) return false;
    return ['sale', 'out', 'customer'].includes(e?.role) || among.some(x => x !== f && x.type === 'money' && !/\bcosts?\b|\blanded\b|margin|profit/i.test(x.label || ''));
  }
  const paperCols = (f, e) => (f.columns || []).filter(c => !ownerOnly(c, e, f.columns));
  const PATHS = /\{\{\s*([a-z0-9_]+(?:\.[a-z0-9_]+)?)\s*\}\}/g;
  const hiddenPath = (path, e) => { const [a, b] = path.split('.'), f = e.fields.find(x => x.key === a); if (!f) return false; if (!b) return ownerOnly(f, e); const le = f.type === 'ref' && findEntity(f.ref), lf = le && le.fields.find(x => x.key === b); return !!lf && (ownerOnly(lf, e, le.fields) || (!['purchase', 'in', 'vendor'].includes(e.role) && ownerOnly(lf, le))); };
  /* The template without the lines that only show such a figure. */
  const paperText = (tpl, e) => String(tpl || '').split('\n').filter(l => { const h = [...l.matchAll(PATHS)]; return !h.length || !h.every(x => hiddenPath(x[1], e)); }).join('\n');
  /* One {{path}} of a template as text: a field, a field of a linked record, the business or today. */
  function fieldText(path, rec, e) {
    if (path === 'business') return (A.profile() || {}).companyName || '';
    if (path === 'today') return A.date(today(), true);
    const [a, b] = path.split('.'), f = e.fields.find(x => x.key === a);
    if (!f || hiddenPath(path, e)) return '';
    if (b && f.type === 'ref') { const linked = byId(rec.values?.[a]), le = findEntity(f.ref), lf = le?.fields.find(x => x.key === b); return linked && lf ? show(lf, linked.values?.[b], linked) : ''; }
    return f.type === 'date' ? (rec.values?.[a] ? A.date(rec.values[a], true) : '') : show(f, rec.values?.[a], rec);
  }
  function fill(template, rec, e) {
    const value = path => fieldText(path, rec, e);
    const sub = line => esc(line).replace(/\{\{\s*([a-z0-9_]+(?:\.[a-z0-9_]+)?)\s*\}\}/g, (_, p) => esc(value(p)) || '<span class="mf-blank">________</span>');
    const table = key => {
      const f = e.fields.find(x => x.key === key && x.type === 'lines');
      if (!f) return null;
      const rows = Array.isArray(rec.values?.[key]) ? rec.values[key] : [], cols = paperCols(f, e);
      const cellText = (c, row) => { const v = row?.[c.key]; if (c.type === 'ref') { const r = byId(v); return r ? titleOf(r, findEntity(c.ref)) : ''; } return show(c, v, rec); };
      return `<table class="mf-doc-lines"><thead><tr>${cols.map(c => `<th${['number', 'money'].includes(c.type) ? ' class="num"' : ''}>${esc(c.label)}</th>`).join('')}</tr></thead><tbody>${rows.map(row => `<tr>${cols.map(c => `<td${['number', 'money'].includes(c.type) ? ' class="num"' : ''}>${esc(cellText(c, row))}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
    };
    return paperText(template, e).split(/\n{2,}/).map(block => {
      const t = block.trim();
      const only = /^\{\{\s*([a-z0-9_]+)\s*\}\}$/.exec(t), lines = only && table(only[1]);
      if (lines) return lines;
      if (t.startsWith('# ')) return `<h1>${sub(t.slice(2))}</h1>`;
      if (t.startsWith('## ')) return `<h2>${sub(t.slice(3))}</h2>`;
      return `<p>${t.split('\n').map(sub).join('<br>')}</p>`;
    }).join('');
  }
  function docView(m, e, rec) {
    const prof = A.profile() || {};
    const logo = /^data:image\/(png|jpeg|webp);base64,/.test(prof.logo || '') ? `<img src="${esc(prof.logo)}" alt="">` : `<b>${esc(prof.companyName || '')}</b>`;
    return `<div class="mf-doc-bar"><a class="ws-btn ghost" href="#made?m=${esc(m.key)}&e=${esc(e.key)}">Back</a><button type="button" class="ws-btn primary" data-mf="print">Save as PDF</button><span class="ws-small">Choose “Save as PDF” as the printer.</span></div>
      <article class="mf-doc" id="mf-doc"${/^#[0-9a-f]{6}$/.test(e.document.color || '') ? ` style="--doc-ink:${e.document.color}"` : ''}><header>${logo}<span>${esc(e.document.name)}</span></header>${fill(e.document.template, rec, e)}</article>`;
  }

  /* ---------- the page ---------- */
  function page(api) {
    A = api;
    if (!V) { if (!loading && !err) load(); return err ? `<p class="mf-err">${esc(err)}</p>` : '<p class="ws-muted">Opening…</p>'; }
    const p = query(), sum = modOf(p.get('m')), m = usable(sum) && !sum.linked ? sum.spec : null;
    if (teammate() && !m) return `<div class="mf">${launcher(api) || '<p class="ws-muted">No modules yet. The owner asks BaseLattice to make them.</p>'}</div>`;
    // From the interview's "Build my modules": Rodo starts designing straight away, once.
    if (!m && p.get('design') === '1' && !V.modules.length && !designing() && !jobFailed() && !autoDesigned) {
      autoDesigned = true;
      setTimeout(() => design({}), 0);
    }
    if (p.get('ask')) return askView(p.get('ask').replace(/[^a-z0-9-]/g, '').slice(0, 30), (p.get('l') || p.get('ask')).slice(0, 40));
    const d = modOf(p.get('d'));
    if (d) return detail(d);
    if (!m) return designing() && !V.modules.length ? `<div class="mf">${loaderView()}</div>` : overview();
    const e = m.entities.find(x => x.key === p.get('e')) || m.entities[0];
    // What is open belongs to this list: a record of another list, or another list's new form, is never drawn in this
    // one's panel (B87: Products › a product › Modules › Wholesale showed the product in the customer form).
    const cur = editing && editing !== 'new' ? byId(editing) : null;
    if ((cur && (cur.app !== m.key || cur.entity !== e.key)) || (editing === 'new' && newFor !== `${m.key}.${e.key}`)) { editing = null; editFor = null; story = null; }
    // Any visit to a module counts as opening it, so its "New" tag goes (case 02, rows 57 and 101).
    if (!openedSeen().includes(m.key)) store('bl-mf-opened', [...openedSeen(), m.key]);
    const doc = p.get('doc') && byId(p.get('doc'));
    if (doc && e.document && doc.entity === e.key) return docView(m, e, doc);
    if (leaving && location.hash !== leaving) leaving = '';
    const open = leaving ? null : p.get('r');
    if (openAs(e) === 'page') {
      const want = open === 'new' || (open && byId(open)) ? open : null;
      if (!busy) { editing = want; if (want === 'new') newFor = `${m.key}.${e.key}`; }
      if (editing) return recordPage(m, e);
      return modulePage(m, e);
    }
    if (sheetAddr && open !== sheetAddr) { if (editing === sheetAddr && !busy) { editing = null; editFor = null; story = null; } sheetAddr = null; sheetPushed = false; keepScroll = true; }
    if (open && byId(open) && editing !== open && !busy) { editing = open; sheetAddr = open; }
    return modulePage(m, e);
  }
  const title = () => { const p = query(), m = modOf(p.get('m')) || modOf(p.get('d')); return m ? m.name : p.get('ask') ? `Ask for ${(p.get('l') || 'a feature').slice(0, 40)}` : 'Made for you'; };

  function after(main, api) {
    A = api;
    const on = (sel, fn) => main.querySelectorAll(sel).forEach(el => el.addEventListener('click', fn));
    // B62: a typed figure's shown form follows what is typed (drawn over the field while it is not being typed in).
    main.addEventListener('input', ev => { const w = ev.target.closest?.('.mf-num'); if (w) w.dataset.show = numShow(w.dataset.kind, w.dataset.cur || '', ev.target.value); });
    on('[data-mf-filt]', ev => {
      const b = ev.currentTarget, key = b.closest('[data-mf-fkey]')?.dataset.mfFkey;
      if (!key) return;
      const cur = { ...(filt[key] || {}) };
      if (b.dataset.v) cur[b.dataset.mfFilt] = b.dataset.v; else delete cur[b.dataset.mfFilt];
      filt[key] = cur; pageAt[key] = 0; A.draw();
    });
    main.querySelector('#mf-ask')?.addEventListener('submit', ev => { ev.preventDefault(); const t = main.querySelector('#mf-ask-text').value.trim(); if (t) askSend(t); });
    main.querySelector('#mf-ask-text')?.addEventListener('keydown', ev => { if (ev.key === 'Enter' && !ev.shiftKey) { ev.preventDefault(); main.querySelector('#mf-ask').requestSubmit(); } });
    if (designing()) follow();
    if (main.querySelector('.mf-talk[aria-busy]')) { tickLoader(); if (!ticker) ticker = setInterval(tickLoader, 250); }
    const key = () => query().get('d');
    // An earlier version, from the module's own page too (case 02, row 72): the change before it comes back.
    on('[data-mf-back]', e => { const k = e.currentTarget.dataset.mfBack, v = modOf(k)?.previous?.version; post(k, 'rollback').then(() => { if (!err) A.toast(`Back to version ${v}.`); }); });
    on('[data-mf-act]', e => { const what = e.currentTarget.dataset.mfAct; confirmRetire = ''; post(key(), what).then(() => { if (!err && what === 'retire') location.hash = homeHash(); }); });
    on('[data-mf-feature]', e => post(key(), 'request', { capability: e.currentTarget.dataset.mfFeature }));
    const runForm = main.querySelector('#mf-run');
    runForm?.addEventListener('submit', ev => {
      ev.preventDefault();
      const f = runForm.elements;
      let tz = ''; try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { /* the server keeps its own */ }
      post(runForm.dataset.key, 'run', { on: f.on.checked, brief: f.brief.value, entity: f.entity.value, count: Number(f.count.value), hour: Number(f.hour.value), daily_usd: Number(f.daily_usd.value), web: f.web.checked, ...(tz && { tz }) }).then(() => { if (!err) A.toast('Saved.'); });
    });
    on('[data-mf-run-now]', () => {
      const k = runForm?.dataset.key, m = modOf(k);
      if (!m) return;
      act(`run/now:${k}`, async () => {
        // Start fresh (an empty list) first, then the run. The module takes the server's new data state at once,
        // so a run that fails after it is not set up twice, and Delivery & data reads it again when next opened.
        if (startsEmpty(m)) { Object.assign(m, await A.call(`/api/ws/data/setup/${encodeURIComponent(k)}`, { mode: 'fresh' })); window.BLDelivery?.reset(); }
        V = await A.call(`/api/ws/made/m/${encodeURIComponent(k)}/run/now`, {});
      }).then(() => { if (!err) { A.toast('BaseLattice is on it. New records appear here and in the module.'); watchRun(); } });
    });
    if (V?.modules.some(m => m.run?.job) && !runPoll) watchRun();
    on('[data-mf-retire]', e => { confirmRetire = e.currentTarget.dataset.mfRetire; A.draw(); });
    on('[data-mf=keep]', () => { confirmRetire = ''; A.draw(); });
    on('[data-mf=new]', () => {
      const open = () => {
        err = '';
        const en = modOf(query().get('m'))?.spec?.entities?.find(x => x.key === query().get('e')) || modOf(query().get('m'))?.spec?.entities?.[0];
        copyFrom = null;
        if (openAs(en) === 'page') return toRecord('new');
        editing = 'new'; newFor = `${query().get('m')}.${en?.key}`; A.draw(); focusFirst(main);
      };
      const k = query().get('m');
      if (!startsEmpty(modOf(k))) return open();
      // A new module starts with an empty list first (the server's "start fresh"), as in the iPhone app; then the form opens.
      act(`data:${k}`, async () => { await A.call(`/api/ws/data/setup/${encodeURIComponent(k)}`, { mode: 'fresh' }); V = await A.call('/api/ws/made'); window.BLDelivery?.reset(); }).then(() => { if (!err) open(); });
    });
    on('[data-mf=cancel]', ev => {
      if (dirtyFor && dirtyFor === editing && !confirm('Discard your unsaved changes?')) return;
      dirtyFor = null; err = '';
      closeSheet(); A.draw();
    });
    // Import a file into this list (made.js "import a file into a list").
    on('[data-mf=import]', () => { const p = query(); imp = { app: p.get('m'), entity: p.get('e') || modOf(p.get('m'))?.spec?.entities?.[0]?.key, step: 'pick' }; editing = null; A.draw(); main.querySelector('#mf-imp')?.scrollIntoView({ block: 'nearest' }); });
    wireImp(main);
    if (imp?.pending && imp.app === query().get('m')) { const f = imp.pending; delete imp.pending; importRead(f); }
    on('[data-mf=print]', () => window.print());
    on('[data-mf=csv]', () => { const p = query(), m = modOf(p.get('m'))?.spec, en = m && (m.entities.find(x => x.key === p.get('e')) || m.entities[0]); if (en) csv(m, en); });
    on('[data-mf-fill]', ev => { const rec = byId(ev.currentTarget.dataset.mfFill); if (rec) act('fill', async () => {
      const out = await A.call(`/api/ws/made/r/${encodeURIComponent(rec.id)}`, { values: {}, revision: rec.revision });
      upsert(out.record); setTimeout(() => load({ quiet: true }), 0);
      A.toast(out.record.back_order ? 'Still waiting: there is not enough stock yet.' : out.note || 'Saved.');
    }); });
    // "Make a copy": a new record with this one's details, so today's day sheet starts from yesterday's (case 02, row 88).
    // Worked-out figures, numbers, photos and documents are not copied; a past date becomes today.
    on('[data-mf-copy]', ev => {
      const rec = byId(ev.currentTarget.dataset.mfCopy), en = rec && entityOfRec(rec);
      if (!rec || !en) return;
      const vals = {};
      for (const f of en.fields) {
        const v = rec.values?.[f.key];
        if (v == null || v === '' || f.formula || f.book || f.rollup || f.number_format || ['image', 'file'].includes(f.type)) continue;
        if (f.type === 'lines') { vals[f.key] = (Array.isArray(v) ? v : []).map(row => Object.fromEntries((f.columns || []).filter(c => !c.formula && row?.[c.key] != null).map(c => [c.key, row[c.key]]))); continue; }
        vals[f.key] = f.type === 'date' && String(v) < today() ? today() : v;
      }
      copyFrom = vals; editFor = null; err = ''; newFor = `${rec.app}.${rec.entity}`;
      if (openAs(en) === 'page') return toRecord('new');
      editing = 'new'; A.draw(); focusFirst(main);
    });
    on('[data-mf-editrec]', e => { editFor = e.currentTarget.dataset.mfEditrec; A.draw(); focusFirst(main); });
    on('[data-mf-read]', () => { if (dirtyFor && dirtyFor === editing && !confirm('Discard your unsaved changes?')) return; editFor = null; dirtyFor = null; err = ''; A.draw(); });
    on('[data-mf-edit]', e => {
      const id = e.currentTarget.dataset.mfEdit, en = entityOfRec(byId(id));
      err = '';
      if (openAs(en) === 'page') return toRecord(id);
      editing = id; sheetAddr = id; sheetPushed = true;
      { const p = query(); p.set('r', id); history.pushState(history.state, '', `${location.hash.split('?')[0]}?${p}`); }
      A.draw(); (main.querySelector('.mf-sheet') || main.querySelector('#mf-form input:not([type=hidden]), #mf-form select, #mf-form textarea'))?.focus({ preventScroll: true }); // reading a record: no keyboard until a field is tapped
    });
    // Page buttons under a list, and the ⋮ menu on a photo tile: open, ask Rodo, delete (after a yes).
    on('[data-mf-page]', ev => {
      const k = ev.currentTarget.closest('[data-mf-pkey]')?.dataset.mfPkey;
      if (!k || ev.currentTarget.disabled) return;
      pageAt[k] = Number(ev.currentTarget.dataset.mfPage) || 0; A.draw();
      (main.querySelector('.mf-plist, .mf-cards-wrap') || main).scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
      main.querySelector('.mf-pager [aria-current]')?.focus({ preventScroll: true });
    });
    on('[data-mf-go]', ev => main.querySelector(`.mf-ptile-go[data-mf-edit="${CSS.escape(ev.currentTarget.dataset.mfGo)}"]`)?.click());
    on('[data-mf-ask-rec]', ev => {
      const rec = byId(ev.currentTarget.dataset.mfAskRec), en = rec && entityOfRec(rec);
      if (!rec) return;
      window.BLAssistant?.draft?.(`About “${titleOf(rec, en)}” (${en?.name || 'record'}): `);
      location.hash = '#rodo';
    });
    on('[data-mf-del-ask]', ev => {
      const rec = byId(ev.currentTarget.dataset.mfDelAsk), en = rec && entityOfRec(rec);
      if (!rec || !confirm(`Delete “${titleOf(rec, en)}”? This can’t be undone.`)) return;
      act('delete', async () => { await A.call(`/api/ws/made/r/${encodeURIComponent(rec.id)}/delete`, { revision: rec.revision }); V.records = V.records.filter(r => r.id !== rec.id); A.toast('Deleted.'); });
    });
    // One ⋯ or ⋮ menu open at a time; a tap elsewhere or Escape closes it.
    main.querySelectorAll('details.mf-more').forEach(d => d.addEventListener('toggle', () => { if (d.open) main.querySelectorAll('details.mf-more[open]').forEach(o => { if (o !== d) o.open = false; }); }));
    if (!sized) {
      sized = true;
      document.addEventListener('click', ev => document.querySelectorAll('details.mf-more[open]').forEach(d => { if (!d.contains(ev.target)) d.open = false; }));
      document.addEventListener('keydown', ev => {
        if (ev.key !== 'Escape') return;
        const menus = document.querySelectorAll('details.mf-more[open]');
        if (menus.length) { menus.forEach(d => { d.open = false; }); return; }
        // Escape closes an open record panel wherever the focus is, as its X does (case 02, row 106).
        if (document.querySelector('.mf-sheet') && !ev.target.closest?.('.mf-sheet') && !ev.defaultPrevented && !document.querySelector('dialog[open]')) { closeSheet(); err = ''; A?.draw(); }
      });
      // Leaving the list closes its record panel, so it is not still open over the chat bar on the way back.
      const listNow = () => { const q_ = query(), k = q_.get('m') || ''; return `${location.hash.split('?')[0]}|${k}|${k ? q_.get('e') || modOf(k)?.spec?.entities?.[0]?.key || '' : q_.get('d') || ''}`; };
      let lastList = listNow();
      addEventListener('hashchange', () => { if (holdNav()) return; const now = listNow(); if (now !== lastList) { sheetAddr = null; sheetPushed = false; if (editing && !busy) { editing = null; editFor = null; story = null; } } lastList = now; });
      // B101: a link out of a form with typed work asks first; closing or reloading the tab gets the browser's question.
      document.addEventListener('click', ev => {
        if (!unsaved() || ev.defaultPrevented || ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return;
        const a = ev.target.closest?.('a[href]');
        if (!a || (a.target && a.target !== '_self') || a.hasAttribute('download')) return;
        const to = new URL(a.href, location.href);
        if (!/^https?:$/.test(to.protocol) || to.href === location.href) return;
        if (confirm('Discard your unsaved changes?')) { dirtyFor = null; return; }
        ev.preventDefault(); ev.stopPropagation();
      }, true);
      addEventListener('beforeunload', ev => { if (unsaved()) { ev.preventDefault(); ev.returnValue = ''; } });
      // A photo the server was too busy to send (many asked for at once) is asked for again, twice at most.
      document.addEventListener('error', ev => {
        const img = ev.target;
        if (!(img instanceof HTMLImageElement) || !img.closest('.mf-pimg')) return;
        const n = Number(img.dataset.tries || 0);
        if (n >= 2) return;
        img.dataset.tries = n + 1;
        setTimeout(() => { img.src = `${img.src.split('?')[0]}?try=${n + 1}`; }, 700 * (n + 1));
      }, true);
    }
    on('[data-mf-share]', ev => {
      const id = ev.currentTarget.dataset.mfShare, f = main.querySelector('#mf-form');
      if (f?.dataset.dirty) { shareAfter = id; f.requestSubmit(); return; }
      shareRecord(id, ev.currentTarget);
    });
    main.querySelector('#mf-form')?.addEventListener('input', ev => { if (!ev.target.closest?.('[data-calc]')) ev.currentTarget.dataset.dirty = '1'; });
    // The PDF of an open record is made while the owner looks at it, so a tap on Share sends it at once (a phone
    // allows sharing only straight after the tap).
    { const open = editing && editing !== 'new' && byId(editing); if (open && main.querySelector('[data-mf-share]')) { const make = () => pdfFile(open).catch(() => {}); if (window.requestIdleCallback) requestIdleCallback(make, { timeout: 1500 }); else setTimeout(make, 400); } }
    // A new record's page puts the cursor where the owner starts (on a computer; a phone keeps its keyboard down).
    if (focusForm && main.querySelector('.mf-recpage')) { focusForm = false; if (matchMedia('(pointer: fine)').matches) focusFirst(main); }
    // An empty date shows "Choose a day" rather than the browser's dd/mm/yyyy.
    main.querySelector('#mf-form')?.addEventListener('input', ev => { const d = ev.target.closest?.('.mf-date'); if (d) d.toggleAttribute('data-empty', !ev.target.value); });
    main.querySelector('.mf-sheet')?.addEventListener('keydown', ev => { if (ev.key === 'Escape') { closeSheet(); err = ''; A.draw(); } });
    // A record opened by a link (a chat source, a story) takes the focus too, so Escape closes it.
    const sheet = main.querySelector('.mf-sheet');
    if (!sheet) sheetFor = null;
    else if (sheetFor !== editing) { sheetFor = editing; if (!sheet.contains(document.activeElement)) sheet.focus({ preventScroll: true }); }
    // The record's story: loaded each time a record opens, then kept up to date in place (notes added or removed).
    if (!editing || editing === 'new') story = null;
    else if (main.querySelector('#mf-story-box') && story?.id !== editing) loadStory(editing);
    const noteForm = main.querySelector('#mf-note');
    noteForm?.addEventListener('submit', async ev => {
      ev.preventDefault();
      const input = noteForm.elements.text, text = input.value.trim(), id = editing, btn = noteForm.querySelector('button');
      if (!text || !byId(id) || btn.disabled) return;
      btn.disabled = true;
      try {
        const out = await A.call(`/api/ws/made/r/${encodeURIComponent(id)}/note`, { text });
        keepNotes(out.record); // Save keeps the record's latest revision
        if (editing === id) { input.value = ''; await loadStory(id); }
      } catch (x) { if (!x.quiet) A.toast(x.message || 'That note was not added. Please try again.'); }
      finally { btn.disabled = false; }
    });
    main.querySelector('#mf-story-box')?.addEventListener('click', async ev => {
      const del = ev.target.closest?.('[data-mf-note-del]'), id = editing;
      if (!del || !byId(id) || del.disabled) return;
      del.disabled = true;
      try { const out = await A.call(`/api/ws/made/r/${encodeURIComponent(id)}/note/${encodeURIComponent(del.dataset.mfNoteDel)}/delete`, {}); keepNotes(out.record); A.toast('Note removed.'); }
      catch (x) { if (!x.quiet) A.toast(x.message || 'That note was not removed. Please try again.'); }
      if (editing === id) loadStory(id);
    });
    on('[data-mf-story=ask]', () => {
      const rec = byId(editing), en = rec && entityOfRec(rec);
      if (!rec) return;
      window.BLAssistant?.draft?.(`About “${titleOf(rec, en)}” (${en?.name || 'record'}): `);
      location.hash = '#rodo';
    });
    main.querySelectorAll('[data-mf-edit]').forEach(tr => tr.addEventListener('keydown', e => { if (e.key === 'Enter') tr.click(); }));
    on('[data-mf-del]', e => {
      const rec = byId(e.currentTarget.dataset.mfDel);
      if (!rec) return;
      act('delete', async () => { await A.call(`/api/ws/made/r/${encodeURIComponent(rec.id)}/delete`, { revision: rec.revision }); V.records = V.records.filter(r => r.id !== rec.id); if (movesOthers()) setTimeout(() => load({ quiet: true }), 0); closeSheet(); A.toast('Deleted.'); });
    });
    const qEl = main.querySelector('#mf-q');
    qEl?.addEventListener('input', () => { q = qEl.value; pageAt = {}; const at = qEl.selectionStart; A.draw(); const n = document.querySelector('#mf-q'); n?.focus(); n?.setSelectionRange(at, at); });
    main.querySelector('#mf-access')?.addEventListener('submit', ev => {
      ev.preventDefault();
      const roles = [...ev.currentTarget.querySelectorAll('input[name=role]:checked')].map(x => x.value);
      post(key(), 'access', { roles }).then(() => { if (!err) A.toast(roles.length ? 'Saved. Those roles use it now.' : 'Saved. Only you use it now.'); });
    });
    main.querySelector('#mf-mod-change')?.addEventListener('submit', ev => {
      ev.preventDefault();
      const text = main.querySelector('#mf-mod-text').value.trim(), m = modOf(key());
      if (!text || !m) return;
      design({ change: `Change the ${m.name} module (key ${m.key}): ${text}`.slice(0, 600) }).then(() => { if (!err) location.hash = homeHash(); });
    });
    const change = main.querySelector('#mf-change');
    change?.addEventListener('submit', ev => {
      ev.preventDefault();
      const text = main.querySelector('#mf-text').value.trim();
      design({ change: text }).then(() => { if (!err) setChange(''); });
    });
    main.querySelector('#mf-text')?.addEventListener('input', ev => setChange(ev.target.value));
    const formEl = main.querySelector('#mf-form');
    // A photo is made smaller here, saved on its own, and the field keeps its id.
    // Lines: add a row (a copy of the last, emptied) or take one away.
    formEl?.addEventListener('click', ev => {
      const add = ev.target.closest?.('[data-mf-line-add]'), del = ev.target.closest?.('[data-mf-line-del]');
      if (!add && !del) return;
      const box = (add || del).closest('.mf-lines'), body = box.querySelector('tbody');
      if (add) {
        if (body.rows.length >= 100) return A.toast('One record holds up to 100 rows.');
        const row = body.rows[body.rows.length - 1].cloneNode(true), i = body.rows.length;
        row.querySelectorAll('input, select').forEach(x => { x.value = ''; if (x.placeholder) x.placeholder = ''; if (x.dataset.row) x.dataset.row = i; });
        row.querySelectorAll('.mf-date').forEach(d => d.setAttribute('data-empty', ''));
        row.querySelector('[data-mf-line-del]').dataset.mfLineDel = i;
        body.appendChild(row);
        row.querySelector('select, input:not([readonly])')?.focus();
      } else if (body.rows.length > 1) del.closest('tr').remove();
      else { del.closest('tr').querySelectorAll('input, select').forEach(x => { x.value = ''; if (x.placeholder) x.placeholder = ''; }); del.closest('tr').querySelectorAll('.mf-date').forEach(d => d.setAttribute('data-empty', '')); }
      if (del) formEl.dispatchEvent(new Event('input', { bubbles: true }));
    });
    // A document goes up as it is (any kind, up to 3 MB); the field keeps its id and name.
    formEl?.addEventListener('change', async ev => {
      const input = ev.target.closest?.('[data-mf-doc]');
      const file = input?.files?.[0];
      if (!file) return;
      const box = input.closest('.mf-file'), hidden = formEl.elements[input.dataset.mfDoc];
      try {
        if (file.size > 3e6) throw new Error('That file is over 3 MB. Please choose a smaller one.');
        const r = await fetch('/api/ws/made/file', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/octet-stream', 'X-File-Name': encodeURIComponent(file.name), 'X-File-Type': file.type || 'application/octet-stream' }, body: file });
        const out = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(out.error || 'That file could not be added. Please try again.');
        hidden.value = JSON.stringify(out.file);
        box.querySelector('a')?.remove();
        box.insertAdjacentHTML('afterbegin', `<a href="/api/ws/made/file/${esc(out.file.id)}" target="_blank" rel="noopener">${esc(out.file.name)}</a>`);
        const say = box.querySelector('.mf-pick span'); if (say) say.textContent = 'Replace the file';
      } catch (e) { A.toast(e?.message || 'That file could not be added. Please try again.'); input.value = ''; }
    });
    formEl?.addEventListener('change', async ev => {
      const input = ev.target.closest?.('[data-mf-img]');
      const file = input?.files?.[0];
      if (!file) return;
      const box = input.closest('.mf-img'), hidden = formEl.elements[input.dataset.mfImg];
      try {
        const bmp = await createImageBitmap(file);
        const k = Math.min(1, 1024 / Math.max(bmp.width, bmp.height));
        const c = document.createElement('canvas');
        c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
        c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
        const { id } = await A.call('/api/ws/made/image', { data: c.toDataURL('image/jpeg', 0.8) });
        hidden.value = id;
        box.querySelector('img')?.remove();
        box.insertAdjacentHTML('afterbegin', `<img src="/api/ws/made/image/${esc(id)}" alt="">`);
        const say = box.querySelector('.mf-pick span'); if (say) say.textContent = 'Change photo';
      } catch (e) { A.toast(e?.message || 'That photo could not be added. Please try another.'); input.value = ''; }
    });
    const formOf = () => { const p = query(), m = modOf(p.get('m'))?.spec, en = m && (m.entities.find(x => x.key === p.get('e')) || m.entities[0]); return en ? { m, en } : null; };
    if (formEl && formOf()) figures(formEl, formOf().m, formOf().en);
    formEl?.addEventListener('input', () => { if (dirtyFor !== editing) { dirtyHref = location.href; typed = null; } dirtyFor = editing; });
    /* A linked record that does not exist yet (the order's customer) is added right here, from its name, without
       leaving the form: what the owner typed stays. Any list Rodo makes works the same way. */
    formEl?.addEventListener('focusin', ev => { if (ev.target instanceof HTMLSelectElement && ev.target.value !== NEW_REF) ev.target.dataset.was = ev.target.value; });
    formEl?.addEventListener('change', ev => {
      const sel = ev.target;
      if (!(sel instanceof HTMLSelectElement) || sel.value !== NEW_REF) return;
      const { en } = formOf() || {}, f = en?.fields.find(x => x.key === sel.name && x.type === 'ref'), t = f && findEntity(f.ref);
      sel.value = sel.dataset.was || '';
      if (!t) return;
      const box = sel.closest('.mf-field');
      box.querySelector('.mf-quick')?.remove();
      const label = t.fields.find(x => x.key === t.title)?.label || 'Name';
      box.insertAdjacentHTML('beforeend', `<div class="mf-quick" role="group" aria-label="New ${esc(low(t.name))}"><input type="text" maxlength="200" placeholder="${esc(`New ${low(t.name)}: ${label.toLowerCase()}`)}" aria-label="${esc(`New ${low(t.name)}: ${label}`)}"><button type="button" class="ws-btn" data-mf-quick-add>Add</button><button type="button" class="ws-btn ghost" data-mf-quick-cancel>Cancel</button></div>`);
      const q = box.querySelector('.mf-quick'), input = q.querySelector('input');
      input.focus();
      const add = async () => {
        const name = input.value.trim();
        if (!name) { input.focus(); return; }
        const [app, entity] = f.ref.split('.');
        q.querySelector('[data-mf-quick-add]').disabled = true;
        try {
          const out = await A.call('/api/ws/made/r', { app, entity, values: { [t.title]: name } });
          upsert(out.record);
          sel.querySelector(`option[value="${NEW_REF}"]`).insertAdjacentHTML('beforebegin', `<option value="${esc(out.record.id)}">${esc(titleOf(out.record, t))}</option>`);
          sel.value = out.record.id; sel.dataset.was = out.record.id; if (dirtyFor !== editing) dirtyHref = location.href; dirtyFor = editing;
          q.remove(); sel.focus();
          A.toast(`${t.name} added.`);
        } catch (x) { q.querySelector('[data-mf-quick-add]').disabled = false; A.toast(x?.message || `That ${low(t.name)} could not be added. Please try again.`); }
      };
      q.querySelector('[data-mf-quick-add]').addEventListener('click', add);
      q.querySelector('[data-mf-quick-cancel]').addEventListener('click', () => { q.remove(); sel.focus(); });
      input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); add(); } if (e.key === 'Escape') { e.preventDefault(); q.remove(); sel.focus(); } });
    });
    formEl?.addEventListener('submit', ev => {
      ev.preventDefault();
      const { m, en } = formOf() || {};
      if (!en) return;
      // The app's own words for an empty needed box (row 65), not the browser's bubble.
      formEl.querySelectorAll('.mf-need').forEach(x => x.remove());
      const empty = [...formEl.querySelectorAll('[required]')].filter(x => !String(x.value || '').trim());
      if (empty.length) {
        empty.forEach(x => {
          const f = en.fields.find(y => y.key === x.name), label = (f?.label || 'this').toLowerCase();
          const word = x.tagName === 'SELECT' ? `Pick ${/^[aeiou]/.test(label) ? 'an' : 'a'} ${label}.` : f?.type === 'date' ? `Choose a day for ${label}.` : `Fill in ${label}.`;
          x.setAttribute('aria-invalid', 'true');
          x.closest('.mf-field')?.insertAdjacentHTML('beforeend', `<small class="mf-need" role="alert">${esc(word)}</small>`);
          x.addEventListener('input', () => { x.removeAttribute('aria-invalid'); x.closest('.mf-field')?.querySelector('.mf-need')?.remove(); }, { once: true });
        });
        empty[0].focus();
        return;
      }
      const all = formValues(formEl, en).values;
      const rec = editing === 'new' ? null : byId(editing);
      // A saved record sends only what the person changed, so a value nobody touched is never emptied (B98).
      const values = rec ? changedOnly(en, all, rec.values || {}) : all;
      if (dirtyFor !== editing) dirtyHref = location.href;
      dirtyFor = editing; typed = { id: editing, list: en.key, values: all };
      // One save_id for this new record until it is saved: a double tap or a retry never saves it twice.
      const save_id = rec ? null : (saveIds[`${en.key}:${newFor || ''}`] ||= newSaveId());
      act('save', async () => {
        const send = extra => (rec ? A.call(`/api/ws/made/r/${encodeURIComponent(rec.id)}`, { values, revision: rec.revision, asks: ['reason'], ...extra }) : A.call('/api/ws/made/r', { app: m.key, entity: en.key, values, save_id, ...extra }));
        let out;
        // B92: taking stock below zero is asked first; the server says what is short.
        // Goods that already left (28 Dec 2026): the reason is asked too, and kept in the record's story.
        const answers = {};
        for (let tries = 0; !out; tries++) {
          try { out = await send(answers); } catch (x) {
            if (tries > 2) throw x;
            if (x.body?.ask === 'reason' && !answers.reason) {
              const why = (prompt(`${x.message}\n\nYour reason is kept in the history.`) || '').trim().slice(0, 200);
              if (!why) throw new Error('Not saved. Give a short reason to change this.');
              answers.reason = why;
            } else if (x.body?.ask === 'below_zero' && !answers.below_zero && confirm(x.message)) answers.below_zero = 'ok';
            else throw x;
          }
        }
        saveIds = {};
        upsert(out.record); if (out.copy) upsert(out.copy);
        // Stock and totals on other records follow this save: they are read again, without waiting for a reload.
        if (movesOthers()) setTimeout(() => load({ quiet: true }), 0);
        dirtyFor = null; typed = null; editFor = null; copyFrom = null;
        // The story says what this save changed at once, not after a reload (B95).
        if (rec && story?.id === rec.id) loadStory(rec.id);
        if (openAs(en) === 'page') {
          const p2 = query();
          if (!rec) { p2.set('r', out.record.id); history.replaceState(history.state, '', `${location.hash.split('?')[0]}?${p2}`); }
          editing = out.record.id;
        } else closeSheet();
        A.toast(out.note ? `Saved. ${out.note}` : 'Saved.');
        if (shareAfter === out.record.id || (shareAfter === 'new' && !rec)) { shareAfter = ''; setTimeout(() => shareRecord(out.record.id), 0); }
      });
    });
  }
  const setChange = v => { change = v; };

  /* ---------- Share a record as a PDF (22 Dec 2026) ----------
     Every saved record of every list: a pick list, a sales or purchase order, a transfer, an invoice. The pages are
     drawn here from Rodo's document template when the list has one, else from the record's own fields, rows and
     totals, with the business's logo. A phone shares the file (WhatsApp, Mail…); a computer downloads it. */
  const SHARE = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 15V3"/><path d="m7 8 5-5 5 5"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/></svg>';
  let shareAfter = '';
  let saveIds = {};
  const newSaveId = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16).padStart(2, '0')).join('');
  function docBlocks(rec, e) {
    const cellText = (c, row) => { const v = row?.[c.key]; if (c.type === 'ref') { const r = byId(v); return r ? titleOf(r, findEntity(c.ref)) : ''; } return show(c, v, rec); };
    const tableOf = f => ({ type: 'table', cols: paperCols(f, e).map(c => ({ label: c.label, num: ['number', 'money'].includes(c.type) })),
      rows: (Array.isArray(rec.values?.[f.key]) ? rec.values[f.key] : []).map(row => paperCols(f, e).map(c => cellText(c, row))) });
    const out = [], tpl = e.document?.template && paperText(e.document.template, e);
    if (tpl) {
      const PH = /\{\{\s*([a-z0-9_]+(?:\.[a-z0-9_]+)?)\s*\}\}/g, put = t => t.replace(PH, (_, p) => fieldText(p, rec, e));
      for (const block of tpl.split(/\n{2,}/)) {
        const t = block.trim();
        if (!t) continue;
        const only = /^\{\{\s*([a-z0-9_]+)\s*\}\}$/.exec(t), lf = only && e.fields.find(x => x.key === only[1] && x.type === 'lines');
        if (lf) { out.push(tableOf(lf)); continue; }
        if (t.startsWith('# ')) { out.push({ type: 'title', text: put(t.slice(2)) }); continue; }
        if (t.startsWith('## ')) { out.push({ type: 'heading', text: put(t.slice(3)) }); continue; }
        for (const line of t.split('\n')) {
          const holes = [...line.matchAll(PH)], text = put(line).trim();
          // A detail whose fields are all empty is left out, as on the printed page.
          if (!text || (holes.length && holes.every(h => !fieldText(h[1], rec, e)))) continue;
          const kv = /^([^:]{1,40}):\s*(.*)$/.exec(text);
          if (kv && /^_+$/.test(kv[2].trim())) out.push({ type: 'sign', label: kv[1] });
          else if (kv && /^total\b/i.test(kv[1])) out.push({ type: 'total', label: kv[1], value: kv[2] });
          else if (kv && holes.length) out.push({ type: 'kv', label: kv[1], value: kv[2] });
          else out.push({ type: 'text', text });
        }
      }
      if (!out.some(b => b.type === 'title')) out.unshift({ type: 'title', text: titleOf(rec, e) });
      return out;
    }
    // No template: the record as it is. Its details, each list of rows as a table, then the totals.
    out.push({ type: 'title', text: titleOf(rec, e) });
    const sums = e.fields.filter(f => f.formula && /sum\(/.test(f.formula));
    for (const f of e.fields) {
      if (f.key === e.title || sums.includes(f) || ['image', 'file'].includes(f.type) || ownerOnly(f, e)) continue;
      if (f.type === 'lines') { const t = tableOf(f); if (t.rows.length) out.push({ type: 'heading', text: f.label }, t); continue; }
      const v = rec.values?.[f.key];
      if (v == null || v === '') continue;
      out.push({ type: 'kv', label: f.label, value: f.type === 'date' ? A.date(v, true) : show(f, v, rec) });
    }
    for (const f of sums) { if (ownerOnly(f, e)) continue; const v = rec.values?.[f.key]; if (v != null && v !== '') out.push({ type: 'total', label: f.label, value: show(f, v, rec) }); }
    return out;
  }
  /* A4 pages drawn on canvases (180 dots an inch): the business and the document's name on top of each page. */
  async function drawPages(rec, e) {
    const W = 1488, H = 2105, M = 120, prof = A.profile() || {}, INK = '#111113', MUTE = '#6b6b72';
    const accent = /^#[0-9a-f]{6}$/i.test(e.document?.color || '') ? e.document.color : INK;
    const family = getComputedStyle(document.querySelector('.ws') || document.body).fontFamily || 'system-ui, sans-serif';
    try { await document.fonts?.ready; } catch { /* the system font is fine */ }
    let logo = null;
    if (/^data:image\/(png|jpeg|webp);base64,/.test(prof.logo || '')) { try { logo = new Image(); logo.src = prof.logo; await logo.decode(); } catch { logo = null; } }
    const pages = [], font = (px, w = 400) => `${w} ${px}px ${family}`;
    let x, y;
    const newPage = () => {
      const c = document.createElement('canvas'); c.width = W; c.height = H; pages.push(c);
      x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, W, H); x.textAlign = 'left';
      y = M;
      if (logo) { const k = Math.min(340 / logo.naturalWidth, 76 / logo.naturalHeight); x.drawImage(logo, M, y, logo.naturalWidth * k, logo.naturalHeight * k); }
      else { x.font = font(34, 650); x.fillStyle = INK; x.fillText(fit(prof.companyName || '', 700), M, y + 46); }
      x.textAlign = 'right'; x.font = font(24, 600); x.fillStyle = MUTE; x.fillText(fit(e.document?.name || e.name, 560), W - M, y + 30);
      x.font = font(22); x.fillText(A.date(today(), true), W - M, y + 64); x.textAlign = 'left';
      y += 100; x.fillStyle = '#e4e4e8'; x.fillRect(M, y, W - 2 * M, 2); y += 60;
    };
    const fit = (text, w) => { let t = String(text ?? ''); if (x.measureText(t).width <= w) return t; while (t.length > 1 && x.measureText(`${t}…`).width > w) t = t.slice(0, -1); return `${t}…`; };
    const wrap = (text, w) => { const lines = []; let cur = ''; for (const wd of String(text ?? '').split(/\s+/).filter(Boolean)) { const next = cur ? `${cur} ${wd}` : wd; if (!cur || x.measureText(next).width <= w) cur = next; else { lines.push(cur); cur = wd; } } if (cur) lines.push(cur); return (lines.length ? lines : ['']).map(l => fit(l, w)); };
    const room = h => { if (y + h > H - M - 30) newPage(); };
    const cellAt = (t, cx, w, num, base) => { if (num) { x.textAlign = 'right'; x.fillText(fit(t, w - 24), cx + w - 12, base); x.textAlign = 'left'; } else x.fillText(fit(t, w - 24), cx + 12, base); };
    newPage();
    for (const b of docBlocks(rec, e)) {
      if (b.type === 'title') { x.font = font(60, 700); const ls = wrap(b.text, W - 2 * M); room(ls.length * 74 + 30); x.fillStyle = accent; for (const l of ls) { y += 62; x.fillText(l, M, y); y += 12; } y += 34; }
      else if (b.type === 'heading') { x.font = font(30, 650); room(100); y += 24; x.fillStyle = accent; x.fillText(fit(b.text, W - 2 * M), M, y + 30); y += 58; }
      else if (b.type === 'kv') { x.font = font(28); const ls = wrap(b.value, W - 2 * M - 400); room(ls.length * 40 + 18); x.font = font(25, 500); x.fillStyle = MUTE; x.fillText(fit(b.label, 370), M, y + 30); x.font = font(28); x.fillStyle = INK; ls.forEach((l, i) => x.fillText(l, M + 400, y + 30 + i * 40)); y += ls.length * 40 + 18; }
      else if (b.type === 'text') { x.font = font(28); x.fillStyle = INK; for (const l of wrap(b.text, W - 2 * M)) { room(40); x.fillText(l, M, y + 30); y += 40; } y += 16; }
      else if (b.type === 'sign') { room(130); y += 60; x.fillStyle = INK; x.fillRect(M, y + 30, 520, 2); x.font = font(24); x.fillStyle = MUTE; x.fillText(fit(b.label, 520), M, y + 66); y += 96; }
      else if (b.type === 'total') { room(100); y += 20; x.fillStyle = '#e4e4e8'; x.fillRect(W - M - 700, y, 700, 2); y += 24; x.font = font(42, 700); const vw = Math.min(x.measureText(b.value).width, 560); x.textAlign = 'right'; x.fillStyle = accent; x.fillText(fit(b.value, 560), W - M, y + 44); x.font = font(26, 500); x.fillStyle = MUTE; x.fillText(fit(b.label, 360), W - M - vw - 28, y + 42); x.textAlign = 'left'; y += 74; }
      else if (b.type === 'table') {
        // Column widths from what each column holds, so an amount is never cut: figures get their full width,
        // item names share the rest, headers wrap to two lines, and a wide table uses a smaller type.
        const total = W - 2 * M, words = t => String(t).split(/\s+/);
        const plan = size => {
          const hs = Math.max(16, size - 4);
          x.font = font(hs, 650);
          const head = b.cols.map(c => Math.max(...words(c.label).map(w => x.measureText(w).width)) + 24), headAll = b.cols.map(c => x.measureText(c.label).width / 2 + 24);
          x.font = font(size);
          const cell = b.cols.map((c, i) => Math.max(0, ...b.rows.map(r => x.measureText(String(r[i] ?? '')).width)) + 24);
          const need = b.cols.map((c, i) => Math.max(head[i], c.num ? cell[i] : Math.min(cell[i], 200)));
          const sumNeed = need.reduce((a, v) => a + v, 0);
          if (sumNeed > total) return null;
          const cw = [...need], want = b.cols.map((c, i) => Math.max(need[i], headAll[i], cell[i]) - need[i]), wantAll = want.reduce((a, v) => a + v, 0);
          let spare = total - sumNeed;
          if (wantAll > 0) { const k = Math.min(1, spare / wantAll); want.forEach((v, i) => { cw[i] += v * k; }); spare -= Math.min(spare, wantAll); }
          const to = b.cols.some(c => !c.num) ? b.cols.map((c, i) => (c.num ? -1 : i)).filter(i => i >= 0) : b.cols.map((c, i) => i);
          to.forEach(i => { cw[i] += spare / to.length; });
          return { size, hs, cw };
        };
        let p = null;
        for (const size of [26, 24, 22, 20, 18]) { p = plan(size); if (p) break; }
        if (!p) { const weight = b.cols.map(c => (c.num ? 1 : 2.2)), sum = weight.reduce((a, v) => a + v, 0) || 1; p = { size: 18, hs: 16, cw: weight.map(v => (v / sum) * total) }; }
        const { size, hs, cw } = p, rowH = Math.round(size * 2.2), lh = hs + 8;
        const head = () => {
          x.font = font(hs, 650); x.fillStyle = MUTE;
          const lines = b.cols.map((c, i) => { const l = wrap(c.label, cw[i] - 24); return l.length > 2 ? [l[0], fit(l.slice(1).join(' '), cw[i] - 24)] : l; });
          let cx = M; b.cols.forEach((c, i) => { lines[i].forEach((l, j) => cellAt(l, cx, cw[i], c.num, y + hs + 8 + j * lh)); cx += cw[i]; });
          y += hs + 20 + (Math.max(...lines.map(l => l.length)) - 1) * lh; x.fillStyle = '#d6d6dc'; x.fillRect(M, y, total, 2); y += 4;
        };
        room(110); head();
        for (const row of b.rows) {
          if (y + rowH > H - M - 30) { newPage(); head(); }
          x.font = font(size); x.fillStyle = INK; let cx = M;
          row.forEach((v, i) => { cellAt(v, cx, cw[i], b.cols[i]?.num, y + Math.round(rowH * 0.66)); cx += cw[i]; });
          y += rowH; x.fillStyle = '#ededf0'; x.fillRect(M, y - 1, total, 1);
        }
        y += 26;
      }
    }
    if (pages.length > 1) pages.forEach((c, i) => { const g = c.getContext('2d'); g.font = font(20); g.fillStyle = '#9a9aa1'; g.textAlign = 'right'; g.fillText(`Page ${i + 1} of ${pages.length}`, W - M, H - M / 2); });
    return pages;
  }
  /* A PDF of JPEG pages, written by hand: no library, works in every browser. */
  async function pdfOf(pages) {
    const jpgs = await Promise.all(pages.map(c => new Promise((ok, bad) => c.toBlob(b => (b ? b.arrayBuffer().then(a => ok(new Uint8Array(a)), bad) : bad(new Error('The PDF could not be made.'))), 'image/jpeg', 0.9))));
    const enc = new TextEncoder(), parts = [], at = [], PW = 595.28, PH = 841.89;
    let len = 0;
    const push = v => { const b = typeof v === 'string' ? enc.encode(v) : v; parts.push(b); len += b.length; };
    const obj = (id, write) => { at[id] = len; push(`${id} 0 obj\n`); write(); push('\nendobj\n'); };
    push('%PDF-1.4\n');
    obj(1, () => push('<< /Type /Catalog /Pages 2 0 R >>'));
    obj(2, () => push(`<< /Type /Pages /Kids [${pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}] /Count ${pages.length} >>`));
    pages.forEach((c, i) => {
      const pg = 3 + i * 3, im = pg + 1, ct = pg + 2, draw = `q ${PW} 0 0 ${PH} 0 0 cm /Im${i} Do Q`;
      obj(pg, () => push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources << /XObject << /Im${i} ${im} 0 R >> >> /Contents ${ct} 0 R >>`));
      obj(im, () => { push(`<< /Type /XObject /Subtype /Image /Width ${c.width} /Height ${c.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpgs[i].length} >>\nstream\n`); push(jpgs[i]); push('\nendstream'); });
      obj(ct, () => push(`<< /Length ${draw.length} >>\nstream\n${draw}\nendstream`));
    });
    const size = 3 + pages.length * 3, xref = len;
    push(`xref\n0 ${size}\n0000000000 65535 f \n`);
    for (let id = 1; id < size; id++) push(`${String(at[id]).padStart(10, '0')} 00000 n \n`);
    push(`trailer\n<< /Size ${size} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
    return new Blob(parts, { type: 'application/pdf' });
  }
  const ready = new Map(); // record id → { rev, file }: the PDF made while the record was open
  const revOf = rec => `${rec.revision ?? ''}:${rec.updated_at ?? ''}`;
  async function pdfFile(rec) {
    const hit = ready.get(rec.id);
    if (hit && hit.rev === revOf(rec)) return hit.file;
    const e = entityOfRec(rec);
    if (!e) throw new Error('This record’s list is not on.');
    // The file says what it is: the document's name and the record (Shopping list 29 Dec 2026.pdf).
    const kind = e.document?.name || e.name, title = String(titleOf(rec, e) || '');
    const name = (title && !title.toLowerCase().includes(String(kind).toLowerCase()) ? `${kind} ${title}` : title || kind).replace(/[\\/:*?"<>|]+/g, '-').trim().slice(0, 80) || 'document';
    const file = new File([await pdfOf(await drawPages(rec, e))], `${name}.pdf`, { type: 'application/pdf' });
    ready.set(rec.id, { rev: revOf(rec), file });
    return file;
  }
  async function shareRecord(id, btn) {
    const rec = byId(id);
    if (!rec) return;
    const had = ready.get(id)?.rev === revOf(rec);
    btn?.setAttribute('aria-busy', 'true');
    try {
      const file = await pdfFile(rec);
      if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
        try { await navigator.share({ files: [file], title: file.name.replace(/\.pdf$/, '') }); }
        catch (x) {
          if (x?.name === 'AbortError') return;
          // The phone wants the share straight after a tap: the PDF is ready now, so the next tap sends it.
          if (x?.name === 'NotAllowedError' && !had) { A.toast('Your PDF is ready. Tap Share again.'); return; }
          throw x;
        }
        return;
      }
      const a = document.createElement('a');
      a.href = URL.createObjectURL(file); a.download = file.name; document.body.appendChild(a); a.click(); a.remove();
      // A computer: say where it went, with Open it and WhatsApp beside the record (case 02, row 78).
      const head = btn?.closest('.mf-form-head') || document.querySelector('#mf-form-read .mf-form-head, #mf-form .mf-form-head');
      if (head) {
        head.parentElement.querySelector('.mf-shared')?.remove();
        const wa = head.parentElement.querySelector('[data-mf-contact="whatsapp"]')?.getAttribute('href');
        head.insertAdjacentHTML('afterend', `<div class="mf-shared" role="status"><p><b>PDF saved.</b> ${esc(file.name)} is in your downloads.${wa ? ' To send it, open the chat and attach the PDF.' : ''}</p><div class="mf-shared-acts"><a class="ws-btn small" href="${esc(a.href)}" target="_blank" rel="noopener">Open it</a>${wa ? `<a class="ws-btn small ghost" href="${esc(wa)}" target="_blank" rel="noopener">Send on WhatsApp</a>` : ''}<button type="button" class="mf-shared-x" aria-label="Close">${CLOSE}</button></div></div>`);
        const box = head.parentElement.querySelector('.mf-shared');
        box.querySelector('.mf-shared-x').addEventListener('click', () => box.remove());
        setTimeout(() => URL.revokeObjectURL(a.href), 10 * 60e3);
      } else { setTimeout(() => URL.revokeObjectURL(a.href), 5000); A.toast(`${file.name} is in your downloads.`); }
    } catch (x) { A.toast(x?.message || 'The PDF could not be made. Please try again.'); }
    finally { btn?.removeAttribute('aria-busy'); }
  }
  /* The first box to fill: a required one still empty, else the first one. */
  const focusFirst = root => { const all = [...root.querySelectorAll('#mf-form input:not([type=hidden]):not([readonly]):not([type=file]), #mf-form select, #mf-form textarea')]; (all.find(x => x.required && !x.value) || all[0])?.focus({ preventScroll: true }); };

  /* What differs from the saved record. Rows and documents go whole whenever they differ; an empty box equals a value
     that was never set. */
  function changedOnly(en, values, saved) {
    const same = (f, a, b) => {
      if (f.type === 'yesno') return !!a === !!b;
      if (f.type === 'lines') { const strip = rows => (Array.isArray(rows) ? rows : []).map(r => Object.fromEntries((f.columns || []).filter(c => !c.formula && r?.[c.key] != null && r[c.key] !== '').map(c => [c.key, r[c.key]]))).filter(r => Object.keys(r).length); return JSON.stringify(strip(a)) === JSON.stringify(strip(b)); }
      if (f.type === 'file') return (a?.id || null) === (b?.id || null);
      const blank = x => x == null || x === '';
      return blank(a) ? blank(b) : String(a) === String(b);
    };
    return Object.fromEntries(Object.entries(values).filter(([k, v]) => { const f = en.fields.find(x => x.key === k); return f && !same(f, v, saved[k]); }));
  }
  /* The form as values to send, and for each lines field the table rows those values came from (empty rows are
     left out). Worked-out columns are never sent: the server works them out. */
  function formValues(formEl, en) {
    const values = {}, trs = {};
    for (const f of en.fields) {
      const el = formEl.elements[f.key];
      if (!el) continue;
      if (f.type === 'file') { try { values[f.key] = el.value ? JSON.parse(el.value) : null; } catch { values[f.key] = null; } continue; }
      if (f.type === 'lines') {
        const box = formEl.querySelector(`[data-mf-lines="${CSS.escape(f.key)}"]`), rows = [];
        trs[f.key] = [];
        box?.querySelectorAll('tbody tr').forEach(tr => {
          const row = {};
          tr.querySelectorAll('[data-col]').forEach(inp => { const c = f.columns.find(x => x.key === inp.dataset.col); if (!c || inp.value === '') return; row[c.key] = ['number', 'money'].includes(c.type) ? Number(inp.value) : inp.value; });
          if (Object.keys(row).length) { rows.push(row); trs[f.key].push(tr); }
        });
        values[f.key] = rows;
        continue;
      }
      values[f.key] = f.type === 'yesno' ? el.checked : f.type === 'number' || f.type === 'money' ? (el.value === '' ? null : Number(el.value)) : el.value.trim() || null;
    }
    return { values, trs };
  }
  /* Figures as the owner types (SPEC 5, POST /api/ws/made/compute): the server works out every formula and copied
     value, and the form only shows them; a copied value is a hint in its box until the owner types their own.
     A new record whose lines start from a list (rows_from) asks once for those rows: every ingredient on a new
     shopping list. */
  function figures(formEl, m, en) {
    const lines = en.fields.filter(f => f.type === 'lines');
    const moves = (m.rules || []).some(r => r.entity === en.key);
    const calc = moves || en.fields.some(f => f.fill_from || f.fill_by || f.formula || f.rollup || f.start || f.refund) || lines.some(f => f.rows_from || (f.columns || []).some(c => c.fill_from || c.fill_by || c.formula));
    const isNew = editing === 'new', refundKeys = new Set(en.fields.flatMap(f => (f.refund ? [f.key, f.refund.on] : [])));
    if (!calc && !isNew) return;
    let timer = null, seq = 0;
    // A copied value reads as filled in (ink, not grey), so the client name taken from the project doesn't look empty
    // (case 02, rows 76, 102); it is saved as it shows unless the owner types their own.
    const hint = (el, f, v) => { if (el && el.tagName === 'INPUT' && !['date', 'checkbox', 'hidden', 'file'].includes(el.type)) { el.placeholder = v == null || v === '' ? '' : show(f, v, null); el.classList.toggle('mf-copied', Boolean(el.placeholder)); } };
    const paintOut = (out, trs) => {
      for (const f of en.fields) {
        if (!Object.hasOwn(out, f.key)) continue;
        if (f.formula || f.rollup) {
          const el = formEl.querySelector(`#mf-f-${CSS.escape(f.key)}`), sum = formEl.querySelector(`[data-mf-sum="${CSS.escape(f.key)}"]`), text = out[f.key] == null ? '' : show(f, out[f.key], null);
          if (el) el.value = text;
          if (sum) sum.textContent = text || '–';
          continue;
        }
        // A day that starts from another (delivery the day after the order) is filled in and stays the person's to change.
        // What goes back to the customer is filled in the same way when the sale comes back, and emptied if it did not.
        if (refundKeys.has(f.key)) {
          const el = formEl.elements[f.key], v = out[f.key] == null ? '' : String(out[f.key]);
          if (el && document.activeElement !== el && (!el.value || el.dataset.auto === el.value) && el.value !== v) { el.value = v; el.dataset.auto = v; if (v) { el.closest('.mf-date')?.removeAttribute('data-empty'); const more = el.closest('details'); if (more) more.open = true; } }
          continue;
        }
        if (f.start) {
          const el = formEl.elements[f.key];
          if (el && out[f.key] && (!el.value || el.dataset.auto === el.value) && document.activeElement !== el) { el.value = out[f.key]; el.dataset.auto = out[f.key]; el.closest('.mf-date')?.removeAttribute('data-empty'); }
          continue;
        }
        if (f.type !== 'lines') { hint(formEl.elements[f.key], f, out[f.key]); continue; }
        if (!Array.isArray(out[f.key])) continue;
        (trs[f.key] || []).forEach((tr, i) => {
          const row = out[f.key][i] || {};
          for (const c of f.columns || []) {
            if (c.formula) { const el = tr.querySelector(`[data-calc="${CSS.escape(c.key)}"]`); if (el) { el.value = row[c.key] == null ? '' : show(c, row[c.key], null); el.style.minWidth = calcWidth(el.value); } }
            else if (c.fill_from) hint(tr.querySelector(`[data-col="${CSS.escape(c.key)}"]`), c, row[c.key]);
          }
        });
        // Rows the owner emptied show nothing worked out.
        formEl.querySelectorAll(`[data-mf-lines="${CSS.escape(f.key)}"] tbody tr`).forEach(tr => {
          if ((trs[f.key] || []).includes(tr)) return;
          tr.querySelectorAll('[data-calc]').forEach(el => { el.value = ''; });
          tr.querySelectorAll('[data-col]').forEach(el => { if (el.placeholder) el.placeholder = ''; });
        });
      }
    };
    const run = async (fresh = false) => {
      const n = ++seq, { values, trs } = formValues(formEl, en);
      // A day the form filled in itself follows the day it starts from, until the person picks their own.
      for (const f of en.fields) if ((f.start || refundKeys.has(f.key)) && formEl.elements[f.key]?.dataset.auto && formEl.elements[f.key].dataset.auto === formEl.elements[f.key].value) delete values[f.key];
      let out, short = [], refused = '', back = false;
      try { const res = await A.call('/api/ws/made/compute', { app: m.key, entity: en.key, values, ...(editing && editing !== 'new' && { id: editing }), ...(fresh && { fresh: true }) }); out = res?.values || {}; short = res?.short || []; refused = res?.refused || ''; back = !!res?.back_order; } catch { return; }
      if (n !== seq || !formEl.isConnected) return;
      // B92: what this would take below zero, said before Save.
      const slot = formEl.querySelector('[data-mf-short]');
      if (slot) {
        const q = x => Number(x).toLocaleString('en-GB');
        const said = short.slice(0, 3).map(x => `${x.item_name} has ${q(x.available)}${x.place_name ? ` at ${x.place_name}` : ''}, and this needs ${q(x.available - x.after)}`).join('; ');
        // Said once: after a refused save the reason itself stands under the form.
        slot.hidden = (!short.length && !refused) || !!formEl.querySelector('.mf-err');
slot.textContent = refused ? refused.replace(/ Nothing was saved\./, '') : !short.length ? '' : `Not enough stock: ${said}.${back ? ' You can change it, or keep it as a back-order.' : ''}`;
      }
      if (fresh) {
        // Only into a table the owner has not started on.
        for (const f of lines.filter(x => x.rows_from && Array.isArray(out[x.key]) && out[x.key].length)) {
          const box = formEl.querySelector(`[data-mf-lines="${CSS.escape(f.key)}"]`);
          if (!box || box.querySelectorAll('tbody tr').length !== 1 || [...box.querySelectorAll('[data-col]')].some(x => x.value !== '')) continue;
          const tmp = document.createElement('div');
          tmp.innerHTML = input(f, out[f.key].map(r => ({ [f.rows_from]: r[f.rows_from] })));
          const fresh = tmp.querySelector('.mf-lines');
          if (!fresh) continue;
          box.replaceWith(fresh);
          trs[f.key] = [...fresh.querySelectorAll('tbody tr')];
        }
      }
      paintOut(out, trs);
    };
    const later = ev => { if (ev.target?.closest?.('[data-calc]')) return; clearTimeout(timer); timer = setTimeout(() => run(), 300); };
    if (calc) { formEl.addEventListener('input', later); formEl.addEventListener('change', later); }
    // A new form asks once for its starting rows and its number; a saved one shows its figures as they are.
    if (isNew) run(true);
    else run();
  }

  /* Search from the side menu (24 Dec 2026): records of the modules in use with the words in a written value, and
     where they are. Null while the modules load: the page is drawn again once they have. */
  function find(q, api) {
    if (api) A = api;
    const t = String(q || '').trim().toLowerCase();
    if (t.length < 2) return [];
    if (!V) { if (A && !loading && !err) load(); return err ? [] : null; }
    const out = [];
    for (const m of listed(V.modules).filter(x => x.status === 'ACTIVE')) for (const e of m.spec?.entities || []) for (const r of records(m.key, e.key)) {
      const text = Object.values(r.values || {}).filter(v => typeof v === 'string' || typeof v === 'number').join(' ').toLowerCase();
      if (!text.includes(t)) continue;
      out.push({ title: titleOf(r, e), where: `${m.name} · ${e.name}`, href: `#made?m=${encodeURIComponent(m.key)}&e=${encodeURIComponent(e.key)}&r=${encodeURIComponent(r.id)}` });
      if (out.length >= 40) return out;
    }
    return out;
  }
  window.BLMade = { page, after, launcher, title, find, holdNav, keepScroll: () => { const k = keepScroll; keepScroll = false; return k; }, count: () => (V ? listed(V.modules).filter(m => m.status === 'ACTIVE').length : 0),
    // S03/S05 (25 Dec 2026): the modules in use with their record counts (Rodo's "Does … work?" card) and what Rodo can't build.
    inUse: () => (V ? listed(V.modules).filter(m => m.status === 'ACTIVE').map(m => ({ key: m.key, name: m.name, n: m.spec.entities.reduce((s, e) => s + records(m.key, e.key).length, 0) })) : []), cannot: () => (V?.cannot || []), asked, importFile, use: api => { A = api; }, build, fillChat, chatImport, chatImportKey, refresh: () => (V ? load({ quiet: true }) : null), reset: () => { imp = null; building = ''; buildErr = null; clearInterval(paintTicker); paintTicker = null; story = null; clearTimeout(poll); poll = null; clearTimeout(runPoll); runPoll = null; ask = null; V = null; editing = null; q = ''; err = ''; confirmRetire = ''; } };
})();
