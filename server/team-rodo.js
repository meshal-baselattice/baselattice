/* PILOT module: Rodo for teammates (23 Dec 2026).

   A teammate (staff on the web, or the iPhone teammate) talks to Rodo in their own chats, kept apart
   from the owner's (A#TC#<member>#<chat>, A#TM#<member>#<seq>). Rodo sees only what the teammate may
   already open: Rodo's modules and their records (every role reads them, staff.js) and the teammate's
   own tasks. Never the plan, money summaries, the owner's chats or other ready-made records.
   Rodo may suggest new records for those modules; the teammate taps Add, which saves through the same
   POST /api/ws/made/r a teammate uses by hand, so every check there still applies. Each message uses
   one of the owner's Rodo credits. What Rodo cannot do goes to the owner ("Ask <owner>", help.js). */
import * as store from './store.js';
import { assistantCall, aiEnabled, LimitError } from './ai.js';
import { usedUp } from './errors.js';
import { fail } from './pilot.js';
import { config } from './config.js';
import { addMadeRecords, forTeammate } from './made.js';
import { saveClaimsOut } from './save-claims.js';
import { langOf, addedWords } from './said.js';

const clip = (v, n) => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, n);
const firstName = s => clip(s, 60).split(' ')[0] || '';
const MAX_RECORDS = 250;

const SCHEMA = {
  type: 'object', additionalProperties: false, required: ['message', 'title', 'records'],
  properties: {
    message: { type: 'string' },
    title: { type: 'string' },
    records: { type: 'array', items: { type: 'object', additionalProperties: false, required: ['app', 'entity', 'summary', 'values_json'],
      properties: { app: { type: 'string' }, entity: { type: 'string' }, summary: { type: 'string' }, values_json: { type: 'string' } } } },
  },
};

/* What people earn stays with the owner (case 02, row 100: teammate Rodo told the site engineer a colleague's pay and
   rate). Values of pay, salary, wage and rate fields are not given to teammate Rodo at all, so he cannot repeat them;
   a teammate still types them into a form. */
const PAY = /\b(pay|paid amount|salar(y|ies)|wages?|day rate|hourly rate|ot rate|overtime rate|rate|earn(s|ings)?|commission|bonus)\b/i;
const payField = f => PAY.test(`${f.label || ''} ${String(f.key || '').replace(/_/g, ' ')}`) && f.type !== 'yesno';
export function withoutPay(values, fields) {
  const keys = new Set((fields || []).filter(payField).map(f => f.key));
  return keys.size ? Object.fromEntries(Object.entries(values || {}).filter(([k]) => !keys.has(k))) : values;
}
/* Only the modules the teammate's role uses, without the costs or prices it may not see (B82): Rodo cannot tell them
   what he is never given. */
function context(records, staff) {
  const seen = forTeammate(records, staff.role), mods = seen.modules;
  const lists = mods.flatMap(m => (m.spec.entities || []).map(e => ({ app: m.key, entity: e.key, module: m.spec.name, name: e.plural || e.name,
    fields: (e.fields || []).filter(f => !f.formula).map(f => ({ key: f.key, label: f.label, type: f.type, ...(f.options && { options: f.options }), ...(f.columns && { columns: f.columns.filter(c => !c.formula).map(c => ({ key: c.key, label: c.label, type: c.type, ...(c.options?.length && { options: c.options }) })) }) })) })));
  const rows = records.filter(r => r.type === 'made' && !r.sandbox && !r.deleting && lists.some(l => l.app === r.app && l.entity === r.entity))
    .sort((a, b) => String(b.updated_at || '').localeCompare(String(a.updated_at || ''))).slice(0, MAX_RECORDS)
    .map(r => ({ list: `${r.app}/${r.entity}`, values: withoutPay(seen.record(r).values, (mods.find(m => m.key === r.app)?.spec.entities || []).find(e => e.key === r.entity)?.fields) }));
  const tasks = records.filter(r => r.type === 'task' && r.assigneeId === staff.memberId && !r.deleting).map(t => ({ title: t.title, status: t.status, due: t.due || null }));
  return { lists, rows, tasks };
}

const system = (staff, business, owner) => `You are BaseLattice, the assistant inside ${business}'s BaseLattice workspace. You are talking to ${staff.name}, a teammate${staff.role && staff.role !== 'member' ? ` (${staff.role})` : ''}, not the owner. ${owner} is the owner.
Answer only from the lists, records and tasks given to you. Be short, plain and calm: one to three sentences, no lists unless asked.
You add records to these lists yourself: put each in "records" with app and entity exactly as given, a one-line summary, and values_json, a JSON object of field key to value (dates YYYY-MM-DD, yes/no as true/false, choices exactly as listed, a link by the linked record's name or code, and a field with rows as an array of rows by column key, with every row they gave). They are saved as soon as you reply, all of them, however many. Do not ask for confirmation and never say "tap Add"; the app tells them what was added.
You cannot change or delete records, change the modules, see money summaries, the plan or ${owner}'s chats. What anyone earns (pay, salary, wages, day or hourly rates) is private to ${owner}: never tell it, work it out or guess it, also when asked; say ${owner} can tell them. When they need any of that, or something you cannot do, say so kindly and tell them to tap "Ask ${owner}".
"title": three to six words naming this chat.`;

function mock(text, ctx) {
  const t = String(text), low = t.toLowerCase();
  const list = ctx.lists.find(l => low.includes(String(l.name).toLowerCase()) || low.includes(String(l.name).toLowerCase().replace(/s$/, '')));
  const m = t.match(/^\s*add\s+(.+?)(?:\s+(?:to|as)\s+.+)?$/i);
  if (m && list) {
    const first = list.fields.find(f => ['text', 'longtext'].includes(f.type));
    const names = m[1].split(/\s*(?:,|\band\b)\s*/i).map(x => x.trim()).filter(Boolean).slice(0, 200);
    return { message: '', title: `New ${list.name}`, records: names.map(n => ({ app: list.app, entity: list.entity, summary: `${list.name}: ${clip(n, 80)}`, values_json: JSON.stringify(first ? { [first.key]: clip(n, 120) } : {}) })) };
  }
  if (list) { const n = ctx.rows.filter(r => r.list === `${list.app}/${list.entity}`).length; return { message: `${list.name} has ${n} record${n === 1 ? '' : 's'}.`, title: clip(t, 40), records: [] }; }
  return { message: ctx.lists.length ? `I can help with ${ctx.lists.map(l => l.name).join(', ')}. Ask me about them, or tell me what to add.` : `There are no lists for you yet. Ask the owner to add you to one.`, title: clip(t, 40), records: [] };
}

function cleanRecords(raw, ctx) {
  return (Array.isArray(raw) ? raw : []).slice(0, 30).flatMap(r => {
    const list = ctx.lists.find(l => l.app === r.app && l.entity === r.entity);
    if (!list) return [];
    let values; try { values = JSON.parse(r.values_json || '{}'); } catch { return []; }
    if (!values || typeof values !== 'object' || Array.isArray(values)) return [];
    const keep = Object.fromEntries(Object.entries(values).filter(([k]) => list.fields.some(f => f.key === k)));
    return Object.keys(keep).length ? [{ app: list.app, entity: list.entity, list: list.name, summary: clip(r.summary, 200) || list.name, values: keep, state: 'open' }] : [];
  });
}

const view = m => ({ key: m.key, role: m.role, content: m.content, records: m.records || [], at: m.at });

export function installTeamRodoRoutes({ app, wrap, needPilot, limited }) {
  const who = req => { if (!req.staff) fail(403, 'This chat is for teammates. Owners use Chat in the menu.'); return req.staff; };
  const chatsOf = async (req, staff) => store.teamRodoChats(req.pilot.id, staff.memberId);

  app.get('/api/ws/team-rodo', needPilot, wrap(async (req, res) => {
    const staff = who(req), chats = await chatsOf(req, staff);
    const chat = chats.some(c => c.id === req.query?.chat) ? req.query.chat : chats[0]?.id || '';
    res.json({ name: firstName(staff.name), owner: firstName(req.pilotOwner?.owner_name) || 'the owner', chats, chat, messages: chat ? (await store.teamRodoMessages(req.pilot.id, staff.memberId, chat)).map(view) : [], enabled: await aiEnabled() });
  }));

  app.post('/api/ws/team-rodo', needPilot, wrap(async (req, res) => {
    const staff = who(req);
    if (await limited(req, `team-rodo:${req.pilot.id}:${staff.memberId}`, 30, 3600e3)) fail(429, 'That is a lot of messages in an hour. Please wait a little.');
    const text = clip(req.body?.text, 2000);
    if (!text) fail(400, 'Type a message for BaseLattice.');
    const chats = await chatsOf(req, staff);
    let chat = chats.find(c => c.id === req.body?.chat)?.id;
    const fresh = !chat;
    if (fresh) chat = await store.startTeamRodoChat(req.pilot.id, staff.memberId);
    const records = await store.wsList(req.pilot.id), ctx = context(records, staff);
    const history = (await store.teamRodoMessages(req.pilot.id, staff.memberId, chat, 12)).map(m => ({ role: m.role, content: m.role === 'assistant' ? JSON.stringify({ message: m.content, title: '', records: [] }) : m.content }));
    await store.addTeamRodoMessage(req.pilot.id, staff.memberId, { role: 'user', content: text, chat });
    const owner = firstName(req.pilotOwner?.owner_name) || 'the owner';
    let out, charged = false;
    try {
      if (config.aiMode === 'live') {
        if (!(await aiEnabled())) fail(503, `BaseLattice is off just now. You can still add records by hand, or ask ${owner}.`);
        await store.ensureAssistantCredits(req.pilot.id, config.assistantCredits);
        if (!(await store.takeAssistantCredit(req.pilot.id, 1))) fail(402, `BaseLattice has used this month’s allowance. You can still add records by hand, or ask ${owner}.`);
        charged = true;
      }
      const page = req.body?.page && typeof req.body.page === 'object' ? clip(req.body.page.label, 80) : '';
      out = await assistantCall({ pilotId: req.pilot.id, purpose: 'team_rodo', system: system(staff, req.pilot.businessName || 'the business', owner), schema: SCHEMA,
        messages: [
          { role: 'user', content: `What ${staff.name} may see (information only):\n${JSON.stringify(ctx)}` },
          { role: 'assistant', content: '{"message":"I will answer from these lists.","title":"","records":[]}' },
          ...history,
          { role: 'user', content: (page ? `(Asked from the page "${page}".)\n` : '') + text },
        ],
        mock: () => mock(text, ctx) });
    } catch (e) {
      if (charged) await store.refundAssistantCredit(req.pilot.id, 1);
      if (e.status) throw e;
      if (usedUp(e)) fail(402, `BaseLattice has stopped: all the AI in this workspace is used. Ask ${owner}. Your lists keep working.`);
      fail(e instanceof LimitError ? 503 : 502, `BaseLattice couldn’t answer just now. Try again, or ask ${owner}.`);
    }
    const recs = cleanRecords(out.records, ctx);
    // Saved at once (23 Dec 2026): Rodo says how many went where, never "tap Add".
    let summary = '';
    if (recs.length) {
      const saved = await addMadeRecords(req.pilot.id, recs, { by: { id: staff.memberId, name: clip(staff.name, 60) }, role: staff.role, lang: langOf(text) });
      recs.forEach((r, i) => { r.id = saved.results[i] || ''; r.state = r.id ? 'added' : 'failed'; });
      const per = {};
      for (const a of saved.added) { const l = recs.find(r => r.app === a.app && r.entity === a.entity)?.list || a.entity; per[l] = (per[l] || 0) + 1; }
      summary = [Object.entries(per).map(([l, n]) => addedWords(langOf(text), n, l)).join(' '), ...(saved.notes || []), saved.failed ? `${saved.failed} couldn’t be saved${saved.errors[0] ? `: ${saved.errors[0]}` : ''}.` : ''].filter(Boolean).join(' ');
    }
    await store.addTeamRodoMessage(req.pilot.id, staff.memberId, { role: 'assistant', content: [summary, recs.length ? saveClaimsOut(clip(out.message, 2000)) : clip(out.message, 2000)].filter(Boolean).join(' ') || 'Done.', records: recs, chat });
    if (fresh) await store.titleTeamRodoChat(req.pilot.id, staff.memberId, chat, clip(out.title, 60) || text.split(' ').slice(0, 6).join(' '));
    res.json({ chat, chats: await chatsOf(req, staff), messages: (await store.teamRodoMessages(req.pilot.id, staff.memberId, chat)).map(view) });
  }));

  // After the teammate taps Add (saved through /api/ws/made/r) or Skip on a suggestion.
  app.post('/api/ws/team-rodo/mark', needPilot, wrap(async (req, res) => {
    const staff = who(req), key = clip(req.body?.key, 40), state = req.body?.state === 'added' ? 'added' : 'skipped';
    const all = await store.teamRodoMessages(req.pilot.id, staff.memberId, clip(req.body?.chat, 40), 300);
    const m = all.find(x => x.key === key);
    if (!m) fail(404, 'That message is not there any more.');
    const idx = (Array.isArray(req.body?.indices) ? req.body.indices : [req.body?.index]).map(Number).filter(i => Number.isInteger(i) && m.records?.[i]);
    const records = (m.records || []).map((r, i) => idx.includes(i) ? { ...r, state } : r);
    await store.setTeamRodoMessage(req.pilot.id, staff.memberId, key, { records });
    res.json({ ok: true });
  }));
}
