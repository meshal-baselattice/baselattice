import { config } from './config.js';
import * as store from './store.js';
import { generateFramework } from './ai.js';
import { ownerError } from './errors.js';
import { sendPlanReady } from './mail.js';

export const clean = (v, max) => String(v ?? '').trim().slice(0, max);
const DONE = ['gen_started', 'gen_feedback', 'gen_prev_status'];

/* Draft (or redraft) the plan for a session marked "generating". Never throws: on failure the
   session goes back to where it was, with a message the owner sees. */
export async function runGeneration(id) {
  const s = await store.getSession(id);
  if (!s || s.status !== 'generating') return;
  const { messages, frameworks } = await store.sessionData(id);
  const prev = frameworks.at(-1);
  const feedback = s.gen_feedback || null;
  try {
    const data = await generateFramework(s, messages, JSON.parse(s.map_json || '{}'), prev ? JSON.parse(prev.json) : null, feedback);
    if (prev && feedback) await store.updateFramework(id, prev.version, { feedback });
    await store.addFramework(id, frameworks.length + 1, JSON.stringify(data));
    await store.updateSession(id, { status: 'framework', business_name: clean(data.business_name, 120) || s.business_name || null }, [], DONE);
    // Interview done → workspace: the plan counts as agreed and the workspace opens at once, with no review
    // or approval (open-workspace.js). Loaded here, not at the top, so generate.js stays free of import loops.
    // If it fails, the page opens it when it next loads (POST /api/session/confirm).
    let opened = null;
    try { const open = await import('./open-workspace.js'); if (open.straight.on) opened = await open.openWorkspace(id); }
    catch (e) { console.error('opening the workspace failed', e?.message); }
    // First draft with no workspace yet: email the owner if they set a sign-in while waiting (never blocks the plan).
    if (!prev && !opened) await planReadyEmail(s, id, clean(data.business_name, 120) || s.business_name).catch(e => console.error('plan-ready email failed', e.message));
  } catch (err) {
    console.error('plan drafting failed', err);
    await store.updateSession(id, { status: s.gen_prev_status || 'interview', gen_error: ownerError(err)[1] }, [], DONE);
  }
}

async function planReadyEmail(s, id, business) {
  const login = await store.getPilotLogin(id);
  if (!login?.email || !login.hash) return;
  const inv = s.invite_code ? await store.getInvite(s.invite_code).catch(() => null) : null;
  const request = inv?.request_id ? await store.getRequest(inv.request_id).catch(() => null) : null;
  const site = config.publicUrl || 'https://baselattice.com';
  await sendPlanReady({ to: login.email, name: request?.name || inv?.name, business, link: `${site}/onboard?signin=${id}`, site });
}

/* On AWS, hand the work to the worker function and return at once. Locally, run it in this process. */
let lambda;
export async function dispatchGeneration(id) {
  if (!config.workerFunction) {
    setTimeout(() => runGeneration(id).catch(e => console.error(e)), 0);
    return;
  }
  const { LambdaClient, InvokeCommand } = await import('@aws-sdk/client-lambda');
  lambda ||= new LambdaClient({});
  await lambda.send(new InvokeCommand({ FunctionName: config.workerFunction, InvocationType: 'Event', Payload: Buffer.from(JSON.stringify({ sessionId: id })) }));
}
