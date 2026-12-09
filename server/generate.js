import { config } from './config.js';
import * as store from './store.js';
import { generateFramework } from './ai.js';
import { ownerError } from './errors.js';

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
  } catch (err) {
    console.error('plan drafting failed', err);
    await store.updateSession(id, { status: s.gen_prev_status || 'interview', gen_error: ownerError(err)[1] }, [], DONE);
  }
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
