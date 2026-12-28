/* Connectors (SPEC 5h, 24 Dec 2026): where customers reach the business (WhatsApp, Instagram), linked to Rodo's
   modules, each with an automation flow and auto replies. Owner only.
   The owner sets it all up here, as data: which modules a connector feeds, a flow per module (Rodo checks a message,
   then steps from a closed list) and the auto replies (off, a draft for the owner, or sent by itself).
   Connect (25 Dec 2026): the owner connects by themselves in Meta's own windows (meta.js): WhatsApp with Embedded
   Signup, keeping the WhatsApp Business app; Instagram with Instagram Login. The page guides them first (a normal
   WhatsApp or a personal Instagram is switched, step by step). Until BaseLattice's Meta app has its keys, Connect
   records a request for the BaseLattice team instead. Once connected, Meta's webhook brings each customer message:
   Rodo checks it, runs the module's flow, replies (or drafts the reply) and gives the right person a task.
   Stored as one `connector` record per kind (id = kind); the keys and the messages stay out of the records. */
import * as store from './store.js';
import { PilotError, ensurePilotLogin } from './pilot.js';
import { notifyChangeRequest } from './journey.js';
import express from 'express';
import { config } from './config.js';
import { baseUrl } from './http.js';
import { assistantCall, LimitError } from './ai.js';
import { usedUp } from './errors.js';
import * as meta from './meta.js';

const fail = (status, message) => { throw new PilotError(status, message); };
const ownerOnly = req => { if (req.staff) fail(403, 'Only the owner can do this.'); };
const clip = (v, n) => String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, n);

export const KINDS = {
  whatsapp: { name: 'WhatsApp', about: 'Messages from your customers on your WhatsApp Business number.', needs: 'The free WhatsApp Business app on your business number.' },
  instagram: { name: 'Instagram', about: 'Direct messages to your Instagram.', needs: 'An Instagram Business or Creator account. Switching is free and keeps your followers.' },
};
/* More connectors the owner can ask for. Each one is a request for the team until it is built. */
export const MORE = {
  email: { name: 'Email', about: 'Orders and questions that come by email.' },
  website_form: { name: 'Website form', about: 'Bookings and enquiries from your website.' },
  messenger: { name: 'Facebook Messenger', about: 'Messages to your Facebook Page.' },
  online_shop: { name: 'Online shop', about: 'New orders from your online shop.' },
};
export const REPLY_KINDS = { order: 'Order received', questions: 'Questions', after_hours: 'After hours' };
const REPLY_MODES = ['off', 'draft', 'auto'];
const DEFAULT_REPLIES = {
  order: { mode: 'draft', text: 'Thanks {{name}}! We have your order {{number}}: {{items}}. We will confirm it soon.' },
  questions: { mode: 'draft', text: 'Hi {{name}}, thanks for your message. We will answer you shortly.' },
  after_hours: { mode: 'off', text: 'Hi {{name}}, we are closed now. We will answer you when we open.', from: '09:00', to: '21:00' },
};
export const WHO = { owner: 'You', sales: 'Sales', store: 'Store', accounts: 'Accounts' };
const STEP_KINDS = ['add', 'reply', 'notify'];
const MAX_STEPS = 8;
const hhmm = v => (/^([01]\d|2[0-3]):[0-5]\d$/.test(String(v || '')) ? String(v) : '');

const liveModules = records => records.filter(r => r.type === 'made_module' && !r.deleting && r.status === 'ACTIVE' && r.spec).map(r => r.spec);
const choiceFields = e => (e.fields || []).filter(f => f.type === 'select' && f.options?.length).map(f => ({ key: f.key, label: f.label, options: f.options }));

/* A module's flow as Rodo would first write it: the message makes a record in the module's first list, and the
   customer gets the order reply. The owner changes it on the page or in chat. */
export function defaultFlow(mod) {
  const e = mod.entities?.[0];
  return { on: false, check: `Is the message about ${mod.name}? If it is, read what the customer wants.`, steps: e ? [{ do: 'add', entity: e.key }, { do: 'reply', reply: 'order' }] : [{ do: 'reply', reply: 'questions' }] };
}

export function cleanFlow(raw, mod) {
  if (!raw || typeof raw !== 'object') fail(400, 'That flow could not be read.');
  const ents = new Map((mod.entities || []).map(e => [e.key, e]));
  const steps = Array.isArray(raw.steps) ? raw.steps : [];
  if (steps.length > MAX_STEPS) fail(400, `A flow has at most ${MAX_STEPS} steps.`);
  let added = null;
  const out = steps.map((s, i) => {
    const n = `Step ${i + 1}`;
    if (!STEP_KINDS.includes(s?.do)) fail(400, `${n}: choose what it does.`);
    let step;
    if (s.do === 'add') {
      const e = ents.get(s.entity);
      if (!e) fail(400, `${n}: choose a list of ${mod.name}.`);
      step = { do: 'add', entity: e.key };
    } else if (s.do === 'reply') {
      if (!REPLY_KINDS[s.reply]) fail(400, `${n}: choose which reply.`);
      step = { do: 'reply', reply: s.reply };
    } else {
      if (!WHO[s.who]) fail(400, `${n}: choose who is told.`);
      step = { do: 'notify', who: s.who, text: clip(s.text, 300) };
      if (!step.text) fail(400, `${n}: write what they are told.`);
    }
    // "When the order is Confirmed": a choice of the record an earlier step made (a reply or a message to the team).
    if (step.do !== 'add' && s.when && (s.when.field || s.when.value)) {
      const f = added && choiceFields(added).find(x => x.key === s.when.field);
      if (!f || !f.options.includes(s.when.value)) fail(400, `${n}: “when” must be a choice of the record an earlier step makes.`);
      step.when = { field: f.key, value: s.when.value };
    }
    if (step.do === 'add') added = ents.get(step.entity);
    return step;
  });
  return { on: raw.on === true, check: clip(raw.check, 300), steps: out };
}

export function cleanReplies(raw, current = {}) {
  if (!raw || typeof raw !== 'object') fail(400, 'Those replies could not be read.');
  const out = { ...current };
  for (const [k, v] of Object.entries(raw)) {
    if (!REPLY_KINDS[k]) fail(400, 'That kind of reply does not exist.');
    if (!REPLY_MODES.includes(v?.mode)) fail(400, `${REPLY_KINDS[k]}: choose Off, Draft for me or Send by itself.`);
    const text = clip(v.text, 600);
    if (v.mode !== 'off' && !text) fail(400, `${REPLY_KINDS[k]}: write the message.`);
    const r = { mode: v.mode, text };
    if (k === 'after_hours') {
      r.from = hhmm(v.from) || DEFAULT_REPLIES.after_hours.from; r.to = hhmm(v.to) || DEFAULT_REPLIES.after_hours.to;
      if (r.from === r.to) fail(400, 'After hours: opening and closing times must differ.');
    }
    out[k] = r;
  }
  return out;
}

/* What the page reads: every connector with its settings, the live modules it can link to, and who can be told. */
export function connectorsView(records) {
  const mods = liveModules(records);
  const byKey = new Map(mods.map(m => [m.key, m]));
  const saved = new Map(records.filter(r => r.type === 'connector' && !r.deleting).map(r => [r.id, r]));
  const connectors = Object.entries(KINDS).map(([kind, k]) => {
    const r = saved.get(kind) || {};
    const modules = (r.modules || []).filter(key => byKey.has(key));
    return {
      kind, name: k.name, about: k.about, needs: k.needs, status: r.status || 'off', requested_at: r.requested_at || null, number: r.number || '',
      account: r.account || '', account_name: r.account_name || '', connected_at: r.connected_at || null, practice: r.practice === true,
      modules,
      flows: Object.fromEntries(modules.map(key => [key, r.flows?.[key] || defaultFlow(byKey.get(key))])),
      replies: Object.fromEntries(Object.keys(REPLY_KINDS).map(k2 => [k2, r.replies?.[k2] || DEFAULT_REPLIES[k2]])),
    };
  });
  const asked = new Set(records.filter(r => r.type === 'connector_request' && !r.deleting).map(r => r.kind));
  return {
    connectors,
    more: Object.entries(MORE).map(([kind, m]) => ({ kind, name: m.name, about: m.about, asked: asked.has(kind) })),
    modules: mods.map(m => ({ key: m.key, name: m.name, purpose: m.purpose || '', entities: (m.entities || []).map(e => ({ key: e.key, name: e.name, plural: e.plural, choices: choiceFields(e) })) })),
    who: Object.entries(WHO).map(([key, label]) => ({ key, label })),
    replyKinds: Object.entries(REPLY_KINDS).map(([key, label]) => ({ key, label })),
    meta: metaView(),
  };
}

/* What the page needs to open Meta's windows; nothing secret. */
function metaView() {
  const c = meta.metaConfig();
  return { practice: c.fake, whatsapp: { ready: c.whatsapp, appId: c.appId, configId: c.configId, version: c.version }, instagram: { ready: c.instagram } };
}

async function save(pilotId, kind, data) {
  const current = await store.wsGet(pilotId, 'connector', kind);
  try {
    if (current) await store.wsUpdate(pilotId, 'connector', kind, data, current.revision);
    else await store.wsCreate(pilotId, { type: 'connector', id: kind, kind, status: 'off', ...data });
  } catch (err) { if (err instanceof store.WorkspaceConflict) fail(409, 'This changed in another window. Reload to see the latest.'); throw err; }
}

async function askTeam(pilot, title, details) {
  const rec = await store.wsCreate(pilot.id, { type: 'change_request', title, details, module: 'connectors', kind: 'feature', status: 'recorded', estimate: '', credit_impact: '' });
  await notifyChangeRequest(pilot, rec);
  return rec;
}

/* ---------- customer messages: Rodo checks each one and runs the flow (SPEC 5h) ---------- */

const SEND = { whatsapp: meta.whatsappSend, instagram: meta.instagramSend };
const STOP = /^\s*(stop|unsubscribe|stop messages|cancel messages)\s*[.!]*\s*$/i;

/* The key to send with, renewed first when Instagram's is near its end. */
async function liveSecret(pilotId, kind) {
  const secret = await store.connectorSecret(pilotId, kind);
  if (!secret) fail(409, `${KINDS[kind].name} is not connected. Connect it again.`);
  if (kind === 'instagram') { const fresh = await meta.instagramFresh(secret); if (fresh) { await store.putConnectorSecret(pilotId, kind, fresh); return fresh; } }
  return secret;
}

/* Open now, in the business's time zone: from–to, overnight hours allowed ("18:00"–"02:00"). */
export function openNow(from, to, timeZone = 'Asia/Dubai', at = new Date()) {
  let now;
  try { now = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(at); }
  catch { now = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Dubai', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(at); }
  return from < to ? now >= from && now < to : now >= from || now < to;
}

export const fillText = (text, ctx) => String(text || '').replace(/\{\{(\w+)\}\}/g, (m, k) => String(ctx[k] ?? '')).replace(/[ \t]+([!,.?])/g, '$1').replace(/[ \t]{2,}/g, ' ').trim();

const CHECK_SCHEMA = { type: 'object', additionalProperties: false, required: ['module', 'kind', 'values_json', 'items', 'summary'], properties: {
  module: { type: 'string', description: 'The key of the module the message belongs to, or "" when none fits.' },
  kind: { type: 'string', enum: ['order', 'question', 'other'] },
  values_json: { type: 'string', description: 'A JSON object: the values for the list the flow adds to, by field key, only from what the message says.' },
  items: { type: 'string', description: 'What the customer asks for, in a few words ("chicken biriyani for 20").' },
  summary: { type: 'string', description: 'One short line for the owner.' },
} };
const CHECK_SYSTEM = `You read one message a customer sent a small business on WhatsApp or Instagram, for BaseLattice, the business's assistant.
Decide which of the business's modules the message belongs to, using each module's check (the owner's words). Use "" when none fits, and for greetings or spam.
kind: order when the customer asks for something to be made, sold, booked or delivered; question when they only ask something; else other.
values_json: the values for the list the flow adds to, by field key, only what the message says. Never invent prices, totals, stock or dates. For a choice field use one of its options exactly, or leave it out. For a link field give the name as written. For rows give an array of objects by column key.
items: what the customer asks for, in a few words, in their words. summary: one short line for the owner. Write plain, calm English.`;

function mockCheck(msg, flows) {
  const first = flows[0];
  const order = /\d|order|want|need|send|deliver|book|buy|please|pls/i.test(msg.text);
  if (!first || !order) return { module: '', kind: /\?|price|how much|open|time/i.test(msg.text) ? 'question' : 'other', values_json: '{}', items: '', summary: `(Test mode) ${msg.text.slice(0, 80)}` };
  const entity = first.entity, values = {};
  if (entity?.title) values[entity.title] = msg.text.slice(0, 80);
  return { module: first.key, kind: 'order', values_json: JSON.stringify(values), items: msg.text.slice(0, 80), summary: `(Test mode) An order: ${msg.text.slice(0, 60)}` };
}

/* What Rodo does with one message. dry: works it all out and says it, but saves and sends nothing (Try a message).
   Returns { module, kind, items, summary, record, replies: [{ kind, text, mode, sent, error }], tasks: [title], lines }. */
export async function handleMessage(pilotId, msg, { dry = false } = {}) {
  const [{ addMadeRecords, numberField }, records, profile] = await Promise.all([import('./made.js'), store.wsList(pilotId), store.wsProfile(pilotId)]);
  const view = connectorsView(records), c = view.connectors.find(x => x.kind === msg.kind);
  const out = { module: '', kind: 'other', items: '', summary: '', record: null, replies: [], tasks: [], lines: [] };
  if (!c) return out;
  const say = line => out.lines.push(line);
  const specs = new Map(liveModules(records).map(m => [m.key, m]));
  const tz = profile?.watchTimeZone || 'Asia/Dubai';
  const business = profile?.companyName || '';
  const secret = dry ? null : await store.connectorSecret(pilotId, msg.kind);
  const quiet = !dry && (secret?.stopped || []).includes(msg.from);
  if (STOP.test(msg.text)) {
    if (!dry && secret) await store.putConnectorSecret(pilotId, msg.kind, { ...secret, stopped: [...new Set([...(secret.stopped || []), msg.from])].slice(-1000) });
    say('The customer asked for no more messages. BaseLattice will not reply to them again.');
    return out;
  }

  const ctx = { name: msg.name || '', number: '', items: '', total: '', business };
  const reply = async (kind, why = '') => {
    const r = c.replies[kind];
    if (!r || r.mode === 'off') return;
    const text = fillText(r.text, ctx);
    const entry = { kind, text, mode: r.mode, sent: false, error: '' };
    if (quiet) { entry.mode = 'draft'; entry.error = 'This customer asked for no more messages.'; }
    else if (r.mode === 'auto' && !dry) {
      try { const s = await liveSecret(pilotId, msg.kind); await SEND[msg.kind](s, msg.from, text); entry.sent = true; }
      catch (e) { entry.mode = 'draft'; entry.error = e.message; }
    }
    out.replies.push(entry);
    say(`${REPLY_KINDS[kind]} reply${why}: ${entry.sent ? 'sent' : dry && r.mode === 'auto' ? 'would be sent by itself' : 'drafted for you to send'}.`);
  };

  // After hours: once per customer in 12 hours.
  const ah = c.replies.after_hours;
  let closed = false;
  if (ah.mode !== 'off' && !openNow(ah.from, ah.to, tz)) {
    closed = true;
    const recent = dry ? [] : await store.connectorMessages(pilotId, 60);
    const toldAt = recent.find(m => m.from === msg.from && m.key !== msg.key && (m.result?.replies || []).some(x => x.kind === 'after_hours'))?.at;
    if (!toldAt || Date.now() - Date.parse(toldAt) > 12 * 3600e3) await reply('after_hours', ' (you are closed now)');
  }

  // Rodo's check: which linked module, with its flow switched on.
  const flows = c.modules.filter(k => c.flows[k]?.on && specs.has(k)).map(k => {
    const mod = specs.get(k), flow = c.flows[k], add = flow.steps.find(s => s.do === 'add');
    return { key: k, mod, flow, entity: add ? mod.entities.find(e => e.key === add.entity) : null };
  });
  if (!flows.length) say(c.modules.length ? 'No flow is switched on, so BaseLattice only kept the message.' : 'No module is linked yet, so BaseLattice only kept the message.');
  let check = null;
  if (flows.length || c.replies.questions.mode !== 'off') {
    const brief = flows.map(f => ({ key: f.key, name: f.mod.name, purpose: f.mod.purpose || '', check: f.flow.check, list: f.entity && { name: f.entity.name, fields: (f.entity.fields || []).filter(x => !x.formula && !x.rollup).map(x => ({ key: x.key, label: x.label, type: x.type, ...(x.options && { options: x.options }), ...(x.columns && { columns: x.columns.map(col => ({ key: col.key, label: col.label, type: col.type })) }) })) } }));
    try {
      check = await assistantCall({ pilotId, purpose: 'assistant', system: CHECK_SYSTEM, schema: CHECK_SCHEMA, mock: () => mockCheck(msg, flows),
        messages: [{ role: 'user', content: JSON.stringify({ business, channel: KINDS[msg.kind].name, customer: msg.name || '', message: msg.text, modules: brief }) }] });
    } catch (e) {
      say(usedUp(e) ? 'All the AI in your workspace is used, so this message waits for you.' : e instanceof LimitError ? 'BaseLattice’s daily limit is reached, so this message waits for you.' : 'BaseLattice could not read this message just now. It waits for you.');
      return out;
    }
  }
  if (check) Object.assign(out, { kind: check.kind, items: String(check.items || '').slice(0, 200), summary: String(check.summary || '').slice(0, 300) });
  ctx.items = out.items;
  const f = check && flows.find(x => x.key === check.module);
  if (!f) {
    if (check?.kind === 'question' || (check && !flows.length)) { if (!closed) await reply('questions'); }
    else if (flows.length) say('BaseLattice found nothing for your modules in it.');
    return out;
  }
  out.module = f.key;
  say(`BaseLattice matched it to ${f.mod.name}.`);
  let values = {};
  try { const v = JSON.parse(check.values_json || '{}'); if (v && typeof v === 'object' && !Array.isArray(v)) values = v; } catch { /* nothing read */ }
  let made = null, madeEntity = null;
  for (const step of f.flow.steps) {
    if (step.when && !(made && String(made.values?.[step.when.field] ?? '') === step.when.value)) continue;
    if (step.do === 'add') {
      const entity = f.mod.entities.find(e => e.key === step.entity);
      if (!entity) continue;
      if (dry) { say(`A new ${entity.name.toLowerCase()} would be added to ${entity.plural || entity.name}.`); made = { values }; madeEntity = entity; continue; }
      const r = await addMadeRecords(pilotId, [{ app: f.key, entity: entity.key, values }]);
      const id = r.results[0];
      if (!id) { say(`The ${entity.name.toLowerCase()} could not be added: ${r.errors[0] || 'it did not check out'}.`); continue; }
      made = (await store.wsList(pilotId)).find(x => x.type === 'made' && x.id === id) || null;
      madeEntity = entity;
      out.record = { app: f.key, entity: entity.key, id, title: String(made?.values?.[entity.title] ?? '').slice(0, 120) };
      say(r.added.length ? `Added to ${entity.plural || entity.name}.` : (r.notes[0] || `Already in ${entity.plural || entity.name}.`));
      const nf = numberField(entity); ctx.number = nf ? String(made?.values?.[nf.key] ?? '') : '';
      const money = (entity.fields || []).filter(x => x.type === 'money');
      const tf = money.find(x => /total|amount|grand/i.test(`${x.key} ${x.label}`)) || money[0];
      const tv = tf ? Number(made?.values?.[tf.key]) : NaN;
      ctx.total = Number.isFinite(tv) ? `${profile?.currency || 'AED'} ${tv.toLocaleString('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : '';
    } else if (step.do === 'reply') {
      if (!(closed && step.reply !== 'after_hours')) await reply(step.reply);
    } else if (step.do === 'notify') {
      const title = fillText(step.text, ctx).slice(0, 300) || 'A customer message';
      out.tasks.push(title);
      if (dry) { say(`${WHO[step.who]} would get a task: “${title}”.`); continue; }
      await store.wsCreate(pilotId, { type: 'task', title, status: 'todo', priority: 'medium', assignee: step.who === 'owner' ? null : WHO[step.who], source: 'connector',
        notes: [`From ${KINDS[msg.kind].name}${msg.name ? `: ${msg.name}` : ''}.`, `“${msg.text.slice(0, 500)}”`, out.record ? `${madeEntity?.name || 'Record'}: ${out.record.title || ctx.number}` : ''].filter(Boolean).join('\n') });
      say(`${WHO[step.who]} got a task: “${title}”.`);
    }
  }
  return out;
}

/* A stored message, worked on once (the worker on AWS, here otherwise). */
export async function runConnectorMessage(pilotId, key) {
  const msg = await store.connectorMessage(pilotId, key);
  if (!msg || msg.status !== 'new') return null;
  await store.updateConnectorMessage(pilotId, key, { status: 'working' });
  try {
    const result = await handleMessage(pilotId, msg);
    await store.updateConnectorMessage(pilotId, key, { status: 'done', result, done_at: new Date().toISOString() });
    return result;
  } catch (e) {
    console.error('connector message failed', e?.message);
    await store.updateConnectorMessage(pilotId, key, { status: 'done', result: { lines: ['BaseLattice could not work on this message. It waits for you.'], replies: [], tasks: [] } }).catch(() => {});
    return null;
  }
}

async function queueMessage(pilotId, key) {
  if (config.workerFunction) {
    try {
      const { LambdaClient, InvokeCommand } = await import('@aws-sdk/client-lambda');
      await new LambdaClient({}).send(new InvokeCommand({ FunctionName: config.workerFunction, InvocationType: 'Event', Payload: Buffer.from(JSON.stringify({ kind: 'connector-message', sessionId: pilotId, key })) }));
      return;
    } catch (e) { console.error('connector worker invoke failed', e?.message); }
  }
  setImmediate(() => { runConnectorMessage(pilotId, key).catch(() => {}); });
}

/* A message for the page: what came in and what Rodo did. */
function messageView(m, records) {
  const mods = new Map(liveModules(records).map(x => [x.key, x.name]));
  const r = m.result || {};
  return { key: m.key, kind: m.kind, from: m.from, name: m.name || '', text: m.text, at: m.at, status: m.status, practice: m.practice === true,
    module: r.module ? { key: r.module, name: mods.get(r.module) || r.module } : null, record: r.record || null, items: r.items || '', summary: r.summary || '',
    replies: r.replies || [], tasks: r.tasks || [], lines: r.lines || [] };
}

export function installConnectorRoutes({ app, wrap, needPilot }) {
  const view = async req => connectorsView(await store.wsList(req.pilot.id));
  const kindOf = req => { const k = String(req.params.kind || ''); if (!Object.hasOwn(KINDS, k)) fail(404, 'That connector does not exist.'); return k; };

  app.get('/api/ws/connectors', needPilot, wrap(async (req, res) => { ownerOnly(req); res.json(await view(req)); }));

  /* Linked modules, flows and replies: { modules?: [key], flow?: { module, ...flow }, replies?: { kind: {...} } }. */
  app.post('/api/ws/connectors/:kind', needPilot, wrap(async (req, res) => {
    ownerOnly(req);
    const kind = kindOf(req);
    const records = await store.wsList(req.pilot.id);
    const mods = new Map(liveModules(records).map(m => [m.key, m]));
    const current = records.find(r => r.type === 'connector' && r.id === kind && !r.deleting) || {};
    const data = {};
    if (req.body?.modules !== undefined) {
      if (!Array.isArray(req.body.modules) || req.body.modules.length > 20) fail(400, 'Choose the modules to link.');
      const keys = [...new Set(req.body.modules.map(String))];
      const missing = keys.find(k => !mods.has(k));
      if (missing) fail(400, 'One of those modules is not switched on. Reload the page.');
      data.modules = keys;
    }
    if (req.body?.flow !== undefined) {
      const key = String(req.body.flow?.module || '');
      if (!mods.has(key)) fail(400, 'That module is not switched on. Reload the page.');
      if (!(data.modules || current.modules || []).includes(key)) fail(409, `Link ${mods.get(key).name} to ${KINDS[kind].name} first.`);
      data.flows = { ...(current.flows || {}), [key]: cleanFlow(req.body.flow, mods.get(key)) };
    }
    if (req.body?.replies !== undefined) data.replies = cleanReplies(req.body.replies, current.replies || {});
    if (!Object.keys(data).length) fail(400, 'Nothing to save.');
    await save(req.pilot.id, kind, data);
    res.json(await view(req));
  }));

  /* Connect: the team connects the number or account (Meta), so this records a request, once. */
  app.post('/api/ws/connectors/:kind/connect', needPilot, wrap(async (req, res) => {
    ownerOnly(req);
    const kind = kindOf(req);
    const current = await store.wsGet(req.pilot.id, 'connector', kind);
    if (current?.status === 'connected') fail(409, `${KINDS[kind].name} is connected already.`);
    if (current?.status !== 'requested') {
      const number = clip(req.body?.number, 40);
      const cr = await askTeam(req.pilot, `Connect ${KINDS[kind].name}`, [`Connect ${KINDS[kind].name} to this workspace.`, number && `Number or account: ${number}`, KINDS[kind].needs].filter(Boolean).join('\n'));
      await save(req.pilot.id, kind, { status: 'requested', requested_at: new Date().toISOString(), request_id: cr.id, ...(number && { number }) });
    }
    res.json(await view(req));
  }));

  /* Add more connectors: a request for the team, once per kind. */
  app.post('/api/ws/connectors-more/:kind', needPilot, wrap(async (req, res) => {
    ownerOnly(req);
    const kind = String(req.params.kind || '');
    if (!Object.hasOwn(MORE, kind)) fail(404, 'That connector does not exist.');
    const records = await store.wsList(req.pilot.id);
    if (!records.some(r => r.type === 'connector_request' && r.kind === kind && !r.deleting)) {
      const cr = await askTeam(req.pilot, `Add a connector: ${MORE[kind].name}`, `${MORE[kind].about} Link it to BaseLattice's modules like WhatsApp.`);
      await store.wsCreate(req.pilot.id, { type: 'connector_request', id: kind, kind, request_id: cr.id });
    }
    res.json(await view(req));
  }));

  /* ---------- Connect by themselves (meta.js) ---------- */

  /* WhatsApp, after Meta's Embedded Signup window: { code, waba_id, phone_number_id, coexist }. */
  app.post('/api/ws/connectors/whatsapp/signup', needPilot, wrap(async (req, res) => {
    ownerOnly(req);
    const c = meta.metaConfig();
    if (!c.whatsapp) fail(409, 'Connecting WhatsApp here opens soon. Ask BaseLattice to connect it meanwhile.');
    const b = req.body || {};
    const code = clip(b.code, 2000), wabaId = clip(b.waba_id, 40), phoneId = clip(b.phone_number_id, 40);
    if (!c.fake && (!code || !/^\d{5,30}$/.test(wabaId) || !/^\d{5,30}$/.test(phoneId))) fail(400, 'WhatsApp did not finish connecting. Please try again and go through every step in the window.');
    const got = await meta.whatsappSignup({ code, wabaId, phoneId, coexist: b.coexist !== false });
    const other = await store.pilotForConnectorAccount('whatsapp', got.phoneId);
    if (other && other !== req.pilot.id) fail(409, 'This number is already connected to another BaseLattice workspace.');
    await connectAccount(req.pilot.id, 'whatsapp', got.phoneId, { token: got.token, wabaId: got.wabaId, phoneId: got.phoneId, pin: got.pin || '', fake: got.fake === true }, { account: got.number, account_name: got.name, coexist: b.coexist !== false });
    res.json(await view(req));
  }));

  /* Instagram: Instagram's sign-in window, then back to the callback below. */
  app.get('/api/ws/connectors/instagram/start', needPilot, wrap(async (req, res) => {
    ownerOnly(req);
    if (!meta.metaConfig().instagram) fail(409, 'Connecting Instagram here opens soon. Ask BaseLattice to connect it meanwhile.');
    const state = store.randomToken(18);
    const login = await ensurePilotLogin(req.pilot);
    await store.putConnectorState(state, { session_id: req.pilot.id, slug: login?.slug || '' });
    res.json({ url: meta.instagramAuthorizeUrl(state, `${baseUrl(req)}/api/pilot/meta/instagram/callback`) });
  }));

  app.get('/api/pilot/meta/instagram/callback', wrap(async (req, res) => {
    const st = req.query.state ? await store.takeConnectorState(String(req.query.state)) : null;
    // Back on the same site the owner came from (a relative address keeps their sign-in).
    const back = (slug, q) => res.redirect(302, `/pilot/${encodeURIComponent(slug || '')}#connectors?c=instagram&${new URLSearchParams(q)}`);
    if (!st) return res.redirect(302, '/pilot');
    if (req.query.error || !req.query.code) return back(st.slug, { error: req.query.error_reason === 'user_denied' ? 'You closed the Instagram window before allowing BaseLattice. Try again and tap Allow.' : 'Instagram did not finish connecting. Please try again.' });
    try {
      const got = await meta.instagramSignup({ code: String(req.query.code), redirectUri: `${baseUrl(req)}/api/pilot/meta/instagram/callback` });
      const other = await store.pilotForConnectorAccount('instagram', got.userId);
      if (other && other !== st.session_id) return back(st.slug, { error: 'This Instagram account is already connected to another BaseLattice workspace.' });
      await connectAccount(st.session_id, 'instagram', got.userId, { token: got.token, userId: got.userId, expiresAt: got.expiresAt, fake: got.fake === true }, { account: got.username ? `@${got.username}` : 'Instagram', account_name: '' });
      back(st.slug, { connected: '1' });
    } catch (e) { back(st.slug, { error: e.ownerMessage ? e.message : 'Instagram did not finish connecting. Please try again.' }); }
  }));

  app.post('/api/ws/connectors/:kind/disconnect', needPilot, wrap(async (req, res) => {
    ownerOnly(req);
    const kind = kindOf(req);
    const secret = await store.connectorSecret(req.pilot.id, kind);
    if (secret) {
      if (kind === 'whatsapp') await meta.whatsappLeave(secret);
      const account = kind === 'whatsapp' ? secret.phoneId : secret.userId;
      if (account && (await store.pilotForConnectorAccount(kind, account)) === req.pilot.id) await store.dropConnectorAccount(kind, account);
      await store.dropConnectorSecret(req.pilot.id, kind);
    }
    await save(req.pilot.id, kind, { status: 'off', account: '', account_name: '', connected_at: null, practice: false });
    res.json(await view(req));
  }));

  /* ---------- Messages ---------- */

  app.get('/api/ws/connectors/messages', needPilot, wrap(async (req, res) => {
    ownerOnly(req);
    const [list, records] = await Promise.all([store.connectorMessages(req.pilot.id, 50), store.wsList(req.pilot.id)]);
    res.json({ messages: list.map(m => messageView(m, records)) });
  }));

  /* Send a drafted reply, as it is or as the owner changed it: { index, text }. */
  app.post('/api/ws/connectors/messages/:key/send', needPilot, wrap(async (req, res) => {
    ownerOnly(req);
    const m = await store.connectorMessage(req.pilot.id, String(req.params.key));
    if (!m) fail(404, 'That message is not there any more. Reload the page.');
    const replies = [...(m.result?.replies || [])], i = Number(req.body?.index) || 0;
    if (!replies[i]) fail(404, 'That reply is not there any more. Reload the page.');
    if (replies[i].sent) fail(409, 'This reply was sent already.');
    const text = clip(req.body?.text ?? replies[i].text, 1000);
    if (!text) fail(400, 'Write the reply first.');
    const secret = await liveSecret(req.pilot.id, m.kind);
    await SEND[m.kind](secret, m.from, text);
    replies[i] = { ...replies[i], text, sent: true, error: '', sent_at: new Date().toISOString() };
    await store.updateConnectorMessage(req.pilot.id, m.key, { result: { ...m.result, replies } });
    const records = await store.wsList(req.pilot.id);
    res.json({ message: messageView({ ...m, result: { ...m.result, replies } }, records) });
  }));

  app.post('/api/ws/connectors/messages/:key/discard', needPilot, wrap(async (req, res) => {
    ownerOnly(req);
    const m = await store.connectorMessage(req.pilot.id, String(req.params.key));
    if (!m) fail(404, 'That message is not there any more. Reload the page.');
    const i = Number(req.body?.index) || 0, replies = (m.result?.replies || []).filter((x, n) => n !== i || x.sent);
    await store.updateConnectorMessage(req.pilot.id, m.key, { result: { ...m.result, replies } });
    res.json({ message: messageView({ ...m, result: { ...m.result, replies } }, await store.wsList(req.pilot.id)) });
  }));

  /* Try a message: what Rodo would do with it, nothing saved or sent. In practice mode (no Meta keys, this computer)
     { real: true } takes it as a real customer message, so the whole path can be tried. */
  app.post('/api/ws/connectors/:kind/try', needPilot, wrap(async (req, res) => {
    ownerOnly(req);
    const kind = kindOf(req);
    const text = clip(req.body?.text, 1000);
    if (!text) fail(400, 'Write a message to try.');
    const msg = { kind, from: 'practice-customer', name: clip(req.body?.name, 60) || 'Fatima', text, metaId: `try-${Date.now()}` };
    if (req.body?.real === true) {
      if (!meta.metaConfig().fake) fail(400, 'Real messages come from your customers.');
      const saved = await store.addConnectorMessage(req.pilot.id, msg.metaId, { kind, from: msg.from, name: msg.name, text, status: 'new', practice: true });
      await runConnectorMessage(req.pilot.id, saved.key);
      const m = await store.connectorMessage(req.pilot.id, saved.key);
      return res.json({ message: messageView(m, await store.wsList(req.pilot.id)) });
    }
    res.json({ result: await handleMessage(req.pilot.id, msg, { dry: true }) });
  }));

  /* ---------- Meta's webhook ----------
     Set in BaseLattice's Meta app to the pilot server's own address (…execute-api…/api/pilot/meta/webhook): the
     site's front door does not pass Meta's signature header. The body comes raw (apps.js), to check the signature. */
  app.get('/api/pilot/meta/webhook', (req, res) => {
    const c = meta.metaConfig();
    if (req.query['hub.mode'] === 'subscribe' && c.verifyToken && req.query['hub.verify_token'] === c.verifyToken) return res.type('text/plain').send(String(req.query['hub.challenge'] || ''));
    res.sendStatus(403);
  });
  app.post('/api/pilot/meta/webhook', express.raw({ type: () => true, limit: '1mb' }), wrap(async (req, res) => {
    const raw = Buffer.isBuffer(req.body) ? req.body : Buffer.from(typeof req.body === 'string' ? req.body : JSON.stringify(req.body || {}));
    if (!meta.signatureOk(raw, req.get('x-hub-signature-256'))) return res.sendStatus(401);
    let body;
    try { body = JSON.parse(raw.toString('utf8')); } catch { return res.sendStatus(400); }
    for (const m of meta.webhookMessages(body)) {
      const pilotId = await store.pilotForConnectorAccount(m.kind, m.account);
      if (!pilotId) continue;
      const saved = await store.addConnectorMessage(pilotId, m.metaId, { kind: m.kind, from: m.from, name: m.name, text: m.text, sent_at: m.at, status: 'new' });
      if (saved) await queueMessage(pilotId, saved.key);
    }
    res.sendStatus(200);
  }));
}

/* Connected: the key kept by the server only, the account routed to this workspace, the connector says so. */
async function connectAccount(pilotId, kind, account, secret, shown) {
  const old = await store.connectorSecret(pilotId, kind);
  const oldAccount = old && (kind === 'whatsapp' ? old.phoneId : old.userId);
  if (oldAccount && oldAccount !== account && (await store.pilotForConnectorAccount(kind, oldAccount)) === pilotId) await store.dropConnectorAccount(kind, oldAccount);
  await store.putConnectorSecret(pilotId, kind, { ...secret, stopped: old?.stopped || [] });
  await store.indexConnectorAccount(kind, account, pilotId);
  await save(pilotId, kind, { status: 'connected', connected_at: new Date().toISOString(), practice: secret.fake === true, ...shown });
}
