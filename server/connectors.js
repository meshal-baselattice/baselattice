/* Connectors (SPEC 5h, 24 Dec 2026): where customers reach the business (WhatsApp, Instagram), linked to Rodo's
   modules, each with an automation flow and auto replies. Owner only.
   The owner sets it all up here, as data: which modules a connector feeds, a flow per module (Rodo checks a message,
   then steps from a closed list) and the auto replies (off, a draft for the owner, or sent by itself).
   Nothing is sent or read yet: connecting a number is done by the team (Meta's WhatsApp Business Platform and
   Instagram messaging), so Connect records a request for the team. The flow and replies run once it is connected.
   Stored as one `connector` record per kind (id = kind). Everything is checked against the live modules. */
import * as store from './store.js';
import { PilotError } from './pilot.js';
import { notifyChangeRequest } from './journey.js';

const fail = (status, message) => { throw new PilotError(status, message); };
const ownerOnly = req => { if (req.staff) fail(403, 'Only the owner can do this.'); };
const clip = (v, n) => String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').trim().slice(0, n);

export const KINDS = {
  whatsapp: { name: 'WhatsApp', about: 'Messages from your customers on your WhatsApp Business number.', needs: 'The free WhatsApp Business app on your business number.' },
  instagram: { name: 'Instagram', about: 'Direct messages and comments on your Instagram.', needs: 'An Instagram Business or Creator account linked to a Facebook Page.' },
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
  };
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
      const cr = await askTeam(req.pilot, `Add a connector: ${MORE[kind].name}`, `${MORE[kind].about} Link it to Rodo's modules like WhatsApp.`);
      await store.wsCreate(req.pilot.id, { type: 'connector_request', id: kind, kind, request_id: cr.id });
    }
    res.json(await view(req));
  }));
}
