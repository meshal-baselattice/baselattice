import Anthropic from '@anthropic-ai/sdk';
import { config } from './config.js';
import { db, spend, sessionSpend, getSetting } from './db.js';
import { INTERVIEW_SYSTEM, INTERVIEW_SCHEMA, FRAMEWORK_SYSTEM, FRAMEWORK_SCHEMA, SECTIONS } from './prompts.js';

/* US$ per million tokens (Anthropic first-party API). Cache writes (5-minute TTL) bill at 1.25x input.
   Check https://www.anthropic.com/pricing before changing models; unknown models are billed at the
   most expensive rate so the budget guard stays on the safe side. */
export const PRICES = {
  'claude-opus-5-5': { in: 4, out: 20, cacheRead: 0.2 },
  'claude-sonnet-5-5': { in: 2, out: 10, cacheRead: 0.1 },
  'claude-haiku-5-5': { in: 0.1, out: 0.5, cacheRead: 0.01 },
  'claude-fable-5-2': { in: 8, out: 40, cacheRead: 0.2 },
};
const MAX_PRICE = { in: 8, out: 40, cacheRead: 0.2 };
const price = m => PRICES[m] || MAX_PRICE;

export function costOf(model, u) {
  const p = price(model);
  return ((u.input_tokens || 0) * p.in
    + (u.cache_creation_input_tokens || 0) * p.in * 1.25
    + (u.cache_read_input_tokens || 0) * p.cacheRead
    + (u.output_tokens || 0) * p.out) / 1e6;
}

export class LimitError extends Error {
  constructor(code, message) { super(message); this.code = code; }
}

const client = config.aiMode === 'live' ? new Anthropic() : null;
let inFlight = 0;
const sessionLocks = new Set();

export const aiEnabled = () => getSetting('ai_enabled', true);
export const effectiveLimits = () => ({ ...config.limits, ...getSetting('limits', {}) });

// Rough token estimate (about 3.5 characters per token) used only for the worst-case check.
const estTokens = s => Math.ceil(String(s).length / 3.5);

/* Refuse the call if its worst case (all input uncached + every output token used)
   would push any limit over. Called before every request. */
function guard({ session, purpose, model, inputChars, maxTokens, perOnboardingUsd }) {
  const L = effectiveLimits();
  if (!aiEnabled()) throw new LimitError('paused', 'AI is paused by the administrator.');
  if (inFlight >= L.maxConcurrentCalls) throw new LimitError('busy', 'Too many requests at once. Please try again in a moment.');
  if (session && sessionLocks.has(session.id)) throw new LimitError('busy', 'Still working on your last answer.');
  if (config.aiMode !== 'live') return 0;
  const worst = costOf(model, { input_tokens: estTokens(inputChars), output_tokens: maxTokens });
  const s = spend();
  if (s.month.usd + worst > L.monthlyUsd) throw new LimitError('monthly', 'Monthly AI budget reached.');
  if (s.today.usd + worst > L.dailyUsd) throw new LimitError('daily', 'Daily AI budget reached.');
  if (session) {
    const cap = perOnboardingUsd ?? L.perOnboardingUsd;
    if (sessionSpend(session.id) + worst > cap) throw new LimitError('onboarding', 'This onboarding has reached its AI budget.');
  }
  return worst;
}

const logCall = db.prepare(`INSERT INTO ai_calls (session_id, invite_code, purpose, model, input_tokens, output_tokens, cache_write_tokens, cache_read_tokens, cost_usd, stop_reason, ok, error, ms, mock)
  VALUES (@session_id, @invite_code, @purpose, @model, @input_tokens, @output_tokens, @cache_write_tokens, @cache_read_tokens, @cost_usd, @stop_reason, @ok, @error, @ms, @mock)`);

async function callClaude({ session, purpose, system, schema, messages, mock }) {
  const model = config.models[purpose] || config.models.interview;
  const maxTokens = config.maxTokens[purpose] || 4000;
  const invite = session ? db.prepare('SELECT budget_usd FROM invites WHERE code = ?').get(session.invite_code) : null;
  const inputChars = system.length + JSON.stringify(messages).length + JSON.stringify(schema).length;
  guard({ session, purpose, model, inputChars, maxTokens, perOnboardingUsd: invite?.budget_usd ?? undefined });

  inFlight++;
  if (session) sessionLocks.add(session.id);
  const started = Date.now();
  const row = { session_id: session?.id ?? null, invite_code: session?.invite_code ?? null, purpose, model, input_tokens: 0, output_tokens: 0, cache_write_tokens: 0, cache_read_tokens: 0, cost_usd: 0, stop_reason: null, ok: 1, error: null, ms: 0, mock: 0 };
  try {
    if (config.aiMode !== 'live') {
      const out = mock();
      Object.assign(row, { mock: 1, model: 'mock', input_tokens: estTokens(inputChars), output_tokens: estTokens(JSON.stringify(out)), stop_reason: 'end_turn' });
      return out;
    }
    const res = await client.beta.messages.create({
      model,
      max_tokens: maxTokens,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default', // on a safety decline, the API retries on a fallback model inside the same call
      system: [{ type: 'text', text: system, cache_control: { type: 'ephemeral' } }],
      cache_control: { type: 'ephemeral' }, // also cache the conversation so far
      output_config: { effort: config.effort[purpose] || 'medium', format: { type: 'json_schema', schema } },
      messages,
    });
    const u = res.usage || {};
    // Bill at the dearer of the requested and the serving model, in case a fallback served it.
    const billModel = price(res.model).out > price(model).out ? res.model : model;
    Object.assign(row, {
      model: res.model || model,
      input_tokens: u.input_tokens || 0, output_tokens: u.output_tokens || 0,
      cache_write_tokens: u.cache_creation_input_tokens || 0, cache_read_tokens: u.cache_read_input_tokens || 0,
      cost_usd: costOf(billModel, u), stop_reason: res.stop_reason,
    });
    if (res.stop_reason === 'refusal') throw new Error('The AI declined this request.');
    if (res.stop_reason === 'max_tokens') throw new Error('The AI response was cut off. Please try again.');
    const text = res.content.filter(b => b.type === 'text').map(b => b.text).join('');
    try { return JSON.parse(text); } catch { throw new Error('The AI returned an unreadable response. Please try again.'); }
  } catch (err) {
    row.ok = 0;
    row.error = String(err?.message || err).slice(0, 500);
    if (err instanceof Anthropic.RateLimitError) throw new LimitError('busy', 'The AI service is busy. Please try again in a minute.');
    if (err instanceof Anthropic.AuthenticationError) throw new Error('AI is not configured correctly (authentication failed).');
    if (err instanceof Anthropic.APIConnectionError) throw new Error('Could not reach the AI service. Please try again.');
    if (err instanceof Anthropic.APIError) throw new Error(`AI service error (${err.status}). Please try again.`);
    throw err;
  } finally {
    row.ms = Date.now() - started;
    logCall.run(row);
    inFlight--;
    if (session) sessionLocks.delete(session.id);
  }
}

const mapText = map => SECTIONS.map(s => `- ${s.id} (${map[s.id]?.status || 'empty'}): ${map[s.id]?.summary || '(nothing yet)'}`).join('\n');

/* One interview turn. history = [{role, content}] alternating, starting and ending with the owner (user). */
export function interviewTurn(session, history, map) {
  const messages = [
    ...history.map(m => ({ role: m.role, content: m.content })),
    // Mid-conversation system message: current map state, appended last so the cached prefix stays intact.
    { role: 'system', content: `Current business map:\n${mapText(map)}\nOwner answers so far: ${history.filter(m => m.role === 'user').length}.` },
  ];
  return callClaude({ session, purpose: 'interview', system: INTERVIEW_SYSTEM, schema: INTERVIEW_SCHEMA, messages, mock: () => mockInterview(history, map) });
}

export function generateFramework(session, history, map, previous, feedback) {
  let content = `Business map (confirmed by the owner):\n${mapText(map)}\n\nInterview transcript:\n${history.map(m => `${m.role === 'user' ? 'Owner' : 'Interviewer'}: ${m.content}`).join('\n')}`;
  if (previous) content += `\n\nPrevious framework draft (JSON):\n${JSON.stringify(previous)}\n\nThe owner asked for these corrections. Apply them and keep everything else that is still right:\n${feedback}`;
  return callClaude({ session, purpose: 'framework', system: FRAMEWORK_SYSTEM, schema: FRAMEWORK_SCHEMA, messages: [{ role: 'user', content }], mock: () => mockFramework(map, feedback) });
}

/* Tiny live check for the smoke test script. */
export function smokeTest() {
  return callClaude({ session: null, purpose: 'interview', system: INTERVIEW_SYSTEM, schema: INTERVIEW_SCHEMA,
    messages: [{ role: 'user', content: 'We are a small interiors company. We take 10% upfront and 90% on completion.' }], mock: () => mockInterview([], {}) });
}

/* ---------- Mock mode: free, deterministic answers for testing the flow ---------- */
const MOCK_Q = {
  offer: 'Thanks. Who are your typical customers, and what usually makes them choose you over others?',
  strategy: 'What term or promise do you offer that helps you win the work, even though it can cost you later?',
  money: 'How do you price a typical job, and when does the money actually arrive? Rough numbers are fine.',
  delivery: 'Walk me through how a job runs, from signing to handover.',
  off_plan: 'When a client asks for a change mid-job, what happens today?',
  costs: 'Where does this take extra time or money today? An example helps.',
  people: 'Who on your team can approve extra work, and who talks to the client day to day?',
  evidence: 'Which records do you keep: quotes, change messages, invoices? Where do they live?',
  success: 'Last one: after three months, what result would make this worth paying for?',
};
function mockInterview(history, map) {
  const answered = history.filter(m => m.role === 'user');
  const last = answered.at(-1)?.content || '';
  const nextEmpty = SECTIONS.find(s => !map[s.id]);
  const filling = SECTIONS.find(s => !map[s.id]) || SECTIONS[0];
  const after = SECTIONS.find(s => !map[s.id] && s.id !== filling.id);
  const updates = last ? [{ section: filling.id, summary: last.slice(0, 220), status: 'done' }] : [];
  const ready = !after;
  return {
    message: ready ? 'Thank you, that gives me a clear picture. You can generate your framework now, or add more detail first.' : `(Test mode) ${MOCK_Q[after.id]}`,
    section: (after || nextEmpty || SECTIONS[0]).id,
    updates,
    insight: answered.length >= 4 ? 'Your upfront payment wins work, but most of the risk sits in changes agreed late in the job. Agreeing cost before work starts protects both profit and the final payment.' : '',
    business_name: answered.length >= 1 ? 'Test Interiors Co.' : '',
    ready,
  };
}
function mockFramework(map, feedback) {
  const s = id => map[id]?.summary || 'To confirm with the owner.';
  return {
    business_name: 'Test Interiors Co.',
    one_line: 'A fit-out business that wins work with low upfront payment and protects profit by agreeing changes before work starts.',
    how_it_makes_money: s('money'),
    strategy: { name: '10% upfront, 90% on completion', what_you_offer: s('strategy'), why_it_wins: 'Clients can commit with little cash, so they sign sooner.', where_it_can_cost: s('costs') },
    stages: [
      { name: 'Win the job', what_happens: s('offer'), value_created: 'Easy yes for the client', risk: 'Scope details to confirm' },
      { name: 'Deliver', what_happens: s('delivery'), value_created: 'Visible progress', risk: 'Changes requested during the job' },
      { name: 'Hand over', what_happens: 'Walkthrough and sign-off', value_created: 'Satisfied client', risk: 'Last items before sign-off' },
      { name: 'Get paid', what_happens: 'Final 90% invoiced', value_created: 'Cash collected', risk: 'Timing of the final payment' },
    ],
    signals: [
      { name: 'Change requested', watch_for: 'Client asks for anything not in the quote', act_when: 'Before any work on it starts', why_it_matters: 'Agreeing cost first keeps extra work paid', where_to_see_it: s('evidence') },
      { name: 'Handover in 7 days', watch_for: 'Open items on the task list', act_when: '7 days before handover', why_it_matters: 'A clear update keeps sign-off and payment on time', where_to_see_it: 'Project task list' },
    ],
    playbooks: [
      { signal: 'Change requested', next_move: 'Classify as included, correction or paid addition; send price and time impact', owner_role: 'Project manager', due: 'Same day', customer_message: 'Thanks for the request. This would be an addition: [price] and about [days] extra days. Reply to approve and we will schedule it.', approved_by: 'Owner', guardrail: 'No work on additions without written approval', check_again: 'When the client replies', if_it_works: 'Schedule and add to final invoice', if_not: 'Keep to the current plan' },
    ],
    measures: [
      { name: 'Changes approved before work started', kind: 'profit', how_to_measure: 'Approved changes / all chargeable changes', starting_point: 'From the last project' },
      { name: 'Days from sign-off to final payment', kind: 'cash', how_to_measure: 'Payment date minus sign-off date', starting_point: 'From recent invoices' },
      { name: 'Client rating of communication', kind: 'customer', how_to_measure: 'One question at handover', starting_point: 'Not measured yet' },
    ],
    roles: [{ role: 'Project manager', responsibilities: 'Prices changes, sends updates, owns the pre-handover summary' }, { role: 'Owner', responsibilities: 'Approves additions above the agreed limit and any discount' }],
    first_workflow: { name: 'Client changes through handover', why_first: 'This is where profit and the final payment are most at risk.', steps: ['Confirm scope and payment trigger at kickoff', 'Price every change before work', 'Send a pre-handover summary', 'Invoice on sign-off and follow up'] },
    assumptions: feedback ? [`Updated after your note: ${feedback.slice(0, 120)}`] : ['Final payment is due 7 days after sign-off', 'The project manager can price small changes without the owner'],
  };
}
