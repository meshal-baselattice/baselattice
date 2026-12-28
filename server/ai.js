import Anthropic from '@anthropic-ai/sdk';
import { config } from './config.js';
import * as store from './store.js';
import { LimitError } from './errors.js';
import { accessSetting } from './access.js';
import { INTERVIEW_SYSTEM, INTERVIEW_SCHEMA, FRAMEWORK_SYSTEM, FRAMEWORK_SCHEMA, SECTIONS, SKIP_TEXT, CORRECTION_SYSTEM, CORRECTION_SCHEMA } from './prompts.js';
import { withNewAmounts } from './corrections.js';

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

export { LimitError };

const client = config.aiMode === 'live' ? new Anthropic() : null;

export const aiEnabled = () => store.getSetting('ai_enabled', true);
export const effectiveLimits = async () => ({ ...config.limits, ...(await store.getSetting('limits', {})) });

/* The part of the day's AI budget kept for interviews already going: the admin's interviewReserveUsd when set,
   else a quarter of the daily budget, at most US$3 (two or three interviews' worth). */
export const interviewReserve = L => {
  const set = Number(L?.interviewReserveUsd);
  if (L?.interviewReserveUsd != null && Number.isFinite(set) && set >= 0) return Math.min(set, Number(L.dailyUsd) || 0);
  return Math.min(3, Math.max(0, (Number(L?.dailyUsd) || 0) * 0.25));
};

/* What one client has used of all the AI included for them: their interview and everything Rodo does in the
   workspace, against limits.clientTotalUsd plus what the team added for them (session.ai_extra_usd). null = not held
   to it. A call that starts below the limit may finish a little above it. Pages show pct and out, never dollars. */
export function allowanceOf(session, L, since) {
  const base = Number(L.clientTotalUsd);
  if (!session || !(base > 0) || String(session.created_at) < since) return null;
  const total = base + Math.max(0, Number(session.ai_extra_usd) || 0);
  const used = Math.max(0, Number(session.spent_usd) || 0) + Math.max(0, Number(session.rodo_usd) || 0);
  const out = used >= total;
  return { used, total, out, pct: out ? 100 : Math.min(99, Math.floor(used / total * 100)) };
}
export async function aiAllowance(id) {
  const [session, L, access] = await Promise.all([store.getSession(id), effectiveLimits(), accessSetting()]);
  return allowanceOf(session, L, access.since);
}

// The caps an AI call can be refused by (row 17 counts each one).
export const CAP_CODES = ['daily', 'monthly', 'onboarding', 'onboarding_day', 'workspace', 'client_total'];

// Rough token estimate (about 3.5 characters per token) used only for the worst-case check.
const estTokens = s => Math.ceil(String(s).length / 3.5);

/* Provider exceptions can quote request fragments. Retained usage metadata must
   contain fixed classifications and a numeric status, never raw exception text. */
export function aiErrorMetadata(err) {
  const status = Number.isInteger(err?.status) && err.status >= 400 && err.status <= 599 ? err.status : null;
  let error = 'ai_request_failed';
  if (err instanceof LimitError && ['paused', 'busy', 'daily', 'monthly', 'onboarding', 'onboarding_day', 'workspace', 'client_total'].includes(err.code)) error = `limit_${err.code}`;
  else if (err instanceof Anthropic.RateLimitError) error = 'provider_rate_limited';
  else if (err instanceof Anthropic.AuthenticationError) error = 'provider_authentication_failed';
  else if (err instanceof Anthropic.APIConnectionError) error = 'provider_connection_failed';
  else if (err instanceof Anthropic.APIError) error = 'provider_request_failed';
  return { error, ...(status !== null && { http_status: status }) };
}

/* Every call: take the session lock, then reserve the worst case (all input uncached and every
   output token used) against the monthly, daily and per-onboarding limits. The reservation is
   atomic, so the limits hold even with many servers. After the call the real cost replaces it. */
export const WEB_SEARCH_USD = 0.01; // US$10 per 1,000 searches
async function callClaude({ session, purpose, system, schema, messages, mock, tag = null, tools = [], toolChoice, rawResponse = false, serverTools = false, meter = null }) {
  const model = config.models[purpose] || config.models.interview;
  const maxTokens = config.maxTokens[purpose] || 4000;
  const L = await effectiveLimits();
  if (!(await aiEnabled())) throw new LimitError('paused', 'AI is paused by the administrator.');
  const live = config.aiMode === 'live';
  // Conversations started from Start have no invitation.
  const invite = session?.invite_code ? await store.getInvite(session.invite_code) : null;
  // Tool definitions also consume input tokens. Reserve each provider round separately.
  const inputChars = system.length + JSON.stringify(messages).length + JSON.stringify(schema).length + JSON.stringify(tools).length + tools.length * 1500;
  // Each web search is paid on top of tokens; reserve the most the tool may run.
  const searchWorst = tools.reduce((n, t) => n + (String(t.type || '').startsWith('web_search') ? (t.max_uses || 5) : 0), 0) * WEB_SEARCH_USD;
  const worst = live ? costOf(model, { input_tokens: estTokens(inputChars), output_tokens: maxTokens }) + searchWorst : 0;
  const sessionUsd = invite?.budget_usd ?? L.perOnboardingUsd;
  // Case 02, row 13: the last part of the daily and monthly budget is kept for interviews already going (and the
  // workspace build after them), so a customer is never stopped halfway because other AI work used the day up.
  // Everything else (a new interview's first answer, workspaces, admin, students) stops before that reserve.
  const started = !!session && ((Number(session.turns) || 0) > 0 || (Number(session.spent_usd) || 0) > 0);
  const reserve = started ? 0 : interviewReserve(L);
  const dailyCap = Math.max(0, L.dailyUsd - reserve), monthlyCap = Math.max(0, L.monthlyUsd - reserve);
  // A workspace's own calls (not the admin's, not a student's) also stop at its daily budget (B24).
  const workspaceId = !session && tag && tag !== 'admin' && !String(tag).startsWith('student:') ? String(tag) : null;
  const workspaceUsd = workspaceId && Number.isFinite(Number(L.workspaceDailyUsd)) ? Number(L.workspaceDailyUsd) : Infinity;
  // Row 17: every refusal by a cap is counted under that cap's code, for the admin's Cost page.
  const refused = async err => { if (err instanceof LimitError && CAP_CODES.includes(err.code)) await store.noteRefusal(err.code).catch(() => {}); throw err; };
  if (workspaceId && (await aiAllowance(workspaceId))?.out) await refused(new LimitError('client_total', 'This client has used all their AI.'));
  if (worst > Math.min(monthlyCap, dailyCap, session ? sessionUsd : Infinity, workspaceUsd)) await refused(new LimitError(session && worst > sessionUsd ? 'onboarding' : worst > monthlyCap ? 'monthly' : worst > dailyCap ? 'daily' : 'workspace', 'AI budget reached.'));

  if (session && !(await store.lockSession(session.id, purpose === 'framework' ? 330e3 : 90e3))) throw new LimitError('busy', 'Still working on your last answer.');
  try {
    const reservation = live ? await store.reserveSpend({ worst, sessionId: session?.id, onboarding: !!session, workspaceId, limits: { monthlyUsd: monthlyCap, dailyUsd: dailyCap, sessionUsd, onboardingDailyUsd: L.onboardingDailyUsd, onboardingCapStopsChats: !!L.onboardingCapStopsChats, workspaceDailyUsd: workspaceUsd } }).catch(refused) : null;
    const started = Date.now();
    let searches = 0;
    const row = { session_id: session?.id ?? tag, invite_code: session?.invite_code ?? null, onboarding: session ? 1 : 0, purpose, model, input_tokens: 0, output_tokens: 0, cache_write_tokens: 0, cache_read_tokens: 0, cost_usd: 0, stop_reason: null, ok: 1, error: null, ms: 0, mock: 0 };
    try {
      if (!live) {
        const out = await mock();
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
        ...(tools.length ? { tools, tool_choice: toolChoice || { type: 'auto' } } : {}),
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
      searches = u.server_tool_use?.web_search_requests || 0;
      row.cost_usd += searches * WEB_SEARCH_USD;
      if (res.stop_reason === 'refusal') throw new Error('The AI declined this request.');
      if (res.stop_reason === 'max_tokens') throw new Error('The AI response was cut off. Please try again.');
      if (res.stop_reason === 'pause_turn') throw new Error('The web search took too long. Please try again.');
      if (rawResponse) return res;
      // With server tools the answer is the last text block; earlier text sits between the searches.
      const texts = res.content.filter(b => b.type === 'text').map(b => b.text);
      const text = serverTools ? (texts.at(-1) || '') : texts.join('');
      try { return JSON.parse(text); } catch { throw new Error('The AI returned an unreadable response. Please try again.'); }
    } catch (err) {
      Object.assign(row, { ok: 0, ...aiErrorMetadata(err) });
      // The provider's own reason (for example "Schema is too complex for compilation."): no prompt or record text.
      if (err instanceof Anthropic.APIError && err.status === 400) console.error('AI request refused', purpose, String(err.error?.error?.message || err.message).slice(0, 300));
      if (err instanceof Anthropic.RateLimitError) throw new LimitError('busy', 'The AI service is busy. Please try again in a minute.');
      if (err instanceof Anthropic.AuthenticationError) throw new Error('AI is not configured correctly (authentication failed).');
      if (err instanceof Anthropic.APIConnectionError) throw new Error('Could not reach the AI service. Please try again.');
      if (err instanceof Anthropic.APIError) throw new Error(`AI service error (${err.status}). Please try again.`);
      throw err;
    } finally {
      row.ms = Date.now() - started;
      if (meter) Object.assign(meter, { usd: row.cost_usd, searches, model: row.model });
      await store.logCall(row, reservation).catch(e => console.error('logCall failed', e));
    }
  } finally {
    if (session) await store.unlockSession(session.id);
  }
}

const notesText = session => { let n = []; try { n = JSON.parse(session?.notes_json || '[]'); } catch { /* none */ } return n.length ? n.map(x => `- ${x.id} [${x.group}/${x.kind}]${x.edited ? ' (owner-edited)' : ''}: ${x.text}`).join('\n') : '(none yet)'; };
const mapText = map => SECTIONS.map(s => `- ${s.id} (${map[s.id]?.status || 'empty'}): ${map[s.id]?.summary || '(nothing yet)'}`).join('\n');

/* One interview turn. history = [{role, content}] alternating, starting and ending with the owner (user). */
export function interviewTurn(session, history, map) {
  const messages = [
    ...history.map(m => ({ role: m.role, content: m.content })),
    // Mid-conversation system message: current map state, appended last so the cached prefix stays intact.
    { role: 'system', content: `${session?.business_name ? `Business name (from the owner's request): ${session.business_name}\n` : ''}${session?.about ? `What BaseLattice was told about the business before the interview (build on it; never ask what the business does): ${session.about}\n` : ''}${session?.entry === 'change' ? 'The owner started from "Something has changed".\n' : ''}Current business map:\n${mapText(map)}\nCurrent business notes:\n${notesText(session)}\nOwner answers so far: ${history.filter(m => m.role === 'user').length}.` },
  ];
  return callClaude({ session, purpose: 'interview', system: INTERVIEW_SYSTEM, schema: INTERVIEW_SCHEMA, messages, mock: () => mockInterview(history, map) });
}

/* The owner corrected a fact: Rodo's notes and summaries that still use the old one, rewritten. One small call. */
export function correctTexts(session, said, texts) {
  return callClaude({ session, purpose: 'correction', system: CORRECTION_SYSTEM, schema: CORRECTION_SCHEMA,
    messages: [{ role: 'user', content: `The owner just said:\n${said}\n\nWritten down so far:\n${JSON.stringify(texts)}` }],
    mock: () => ({ changes: texts.map(t => ({ id: t.id, text: withNewAmounts(t.text, said) })).filter((c, i) => c.text !== texts[i].text) }) });
}

export function generateFramework(session, history, map, previous, feedback) {
  let content = `${session?.business_name ? `Business name (from the owner's request; use it for business_name unless the owner gave another): ${session.business_name}\n\n` : ''}Business map (confirmed by the owner):\n${mapText(map)}\n\nInterview transcript:\n${history.map(m => `${m.role === 'user' ? 'Owner' : 'Interviewer'}: ${m.content}`).join('\n')}`;
  if (previous) content += `\n\nPrevious framework draft (JSON):\n${JSON.stringify(previous)}\n\nThe owner asked for these corrections. Apply them and keep everything else that is still right:\n${feedback}`;
  return callClaude({ session, purpose: 'framework', system: FRAMEWORK_SYSTEM, schema: FRAMEWORK_SCHEMA, messages: [{ role: 'user', content }], mock: () => mockFramework(map, feedback) });
}

/* Pilot workspace assistant. Costs are logged against the pilot's onboarding (tag) for the admin view,
   but checked only against the monthly and daily limits: the owner's message credits cap each pilot. */
/* serverTools: Anthropic-run tools (web search) in one call, no lookup loop. meter: an object that gets
   the call's real cost in US dollars (web searches included) and the number of searches. */
export async function assistantCall({ pilotId, purpose = 'assistant', system, schema, messages, mock, tools = [], executeTool, maxToolRounds = 3, serverTools = [], meter = null, keepIfUnread = null }) {
  const args = { session: null, tag: pilotId, purpose, system, schema, messages, mock, meter };
  if (serverTools.length) return callClaude({ ...args, tools: serverTools, serverTools: true });
  if (!tools.length) return callClaude(args);
  if (typeof executeTool !== 'function') throw new Error('BaseLattice lookups are not configured.');
  if (config.aiMode !== 'live') {
    // Exercise the same authenticated read contract in local/test mode. Existing
    // mock callbacks may ignore the optional argument; no live request is made.
    return callClaude({ ...args, tools, mock: async () => {
      if (tools.some(t => t.name === 'get_workspace_summary')) await executeTool('get_workspace_summary', {});
      return mock({ executeTool });
    } });
  }
  return runToolConversation({ messages, tools, executeTool, maxToolRounds, keepIfUnread,
    initialLookup: tools.some(tool => tool.name === 'get_workspace_summary') ? { name: 'get_workspace_summary', input: {} } : null,
    request: ({ messages: current, toolChoice }) => callClaude({ ...args, messages: current, tools, toolChoice, rawResponse: true }),
  });
}

/* Bounded read/observe loop. Only the final structured response may propose
   writes; the application still requires the owner's existing approval flow.
   request is injected so the actual provider protocol can be tested offline. */
export async function runToolConversation({ messages, tools, executeTool, request, maxToolRounds = 3, initialLookup = null, keepIfUnread = null }) {
  if (!Number.isInteger(maxToolRounds) || maxToolRounds < 1 || maxToolRounds > 3 || !Array.isArray(tools) || !tools.length || typeof executeTool !== 'function' || typeof request !== 'function') throw new Error('BaseLattice lookup settings are not valid.');
  const names = new Set(tools.map(t => t.name));
  const transcript = [...messages], seen = new Set();
  let rounds = 0, totalTools = 0, resultChars = 0, verifiedRead = false;
  // Lookups that failed and were not tried again successfully. A failed lookup tells Rodo why (the tool's own
  // words), so he can correct it in the next round; only a failure he did not recover from limits the answer.
  const failed = new Map(); let anyFailed = false;
  // Current 5.5 models reject forced `any`/`tool` selection (Claude API primer:
  // https://platform.claude.com/docs/en/claude_api_primer). Perform the
  // authenticated summary read ourselves, then give the provider its actual
  // paired result. This is server-chosen context, never a client assertion that
  // a lookup happened. Exact record updates still require a full current read.
  if (initialLookup !== null) {
    if (initialLookup.name !== 'get_workspace_summary' || !names.has(initialLookup.name) || !initialLookup.input || typeof initialLookup.input !== 'object' || Array.isArray(initialLookup.input) || Object.keys(initialLookup.input).length) throw new Error('BaseLattice initial lookup is not valid.');
    let content;
    try { content = JSON.stringify(await executeTool(initialLookup.name, initialLookup.input)) ?? 'null'; }
    catch { throw new Error('BaseLattice could not verify the initial business context. Please try again.'); }
    if (content.length > 24000) throw new Error('BaseLattice initial lookup exceeds the verified context limit.');
    const id = 'server_preflight_summary';
    seen.add(id); totalTools = 1; resultChars = content.length; verifiedRead = true;
    transcript.push({ role: 'assistant', content: [{ type: 'tool_use', id, name: initialLookup.name, input: {} }] }, { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content }] });
  }
  for (;;) {
    if (JSON.stringify(transcript).length > 2000000) throw new Error('This conversation is too large for a verified lookup. Start a shorter request.');
    // Once the read budget is used, spend the existing final request on an
    // answer from verified results. A provider that still asks for tools is
    // rejected below; this never expands the call, read or payload limits.
    const response = await request({ messages: transcript, toolChoice: { type: rounds >= maxToolRounds || totalTools >= 8 ? 'none' : 'auto' } });
    if (!response || !Array.isArray(response.content)) throw new Error('BaseLattice returned an unreadable lookup response.');
    if (['refusal', 'max_tokens'].includes(response.stop_reason)) throw new Error('BaseLattice could not finish a verified answer.');
    const calls = response.content.filter(b => b.type === 'tool_use');
    if (calls.length) {
      if (response.stop_reason !== 'tool_use' || rounds >= maxToolRounds || calls.length > 4 || totalTools + calls.length > 8) throw new Error('BaseLattice reached its lookup limit. Please ask a more specific question.');
      if (calls.some(c => typeof c.id !== 'string' || !c.id || c.id.length > 200 || seen.has(c.id)) || new Set(calls.map(c => c.id)).size !== calls.length) throw new Error('BaseLattice returned an invalid lookup reference.');
      calls.forEach(c => seen.add(c.id));
      totalTools += calls.length;
      const results = [];
      // Reads are kept sequential to bound total payloads and preserve evidence order.
      for (const call of calls) {
        try {
          if (!names.has(call.name) || !call.input || typeof call.input !== 'object' || Array.isArray(call.input)) throw new Error('Invalid lookup');
          const content = JSON.stringify(await executeTool(call.name, call.input)) ?? 'null';
          if (content.length > 24000 || resultChars + content.length > 80000) throw new Error('Lookup output exceeds limit');
          resultChars += content.length;
          verifiedRead = true;
          failed.delete(call.name);
          results.push({ type: 'tool_result', tool_use_id: call.id, content });
        } catch (err) {
          // B67: what could not be read, and why, so the answer can say so plainly; logged without the owner's data (B23).
          const tooLong = err?.message === 'Lookup output exceeds limit';
          failed.set(call.name, tooLong ? 'long' : 'failed'); anyFailed = true;
          console.warn('BaseLattice lookup failed', call.name, tooLong ? 'too_long' : err?.name === 'RodoToolError' ? 'refused' : 'error');
          const why = err?.name === 'RodoToolError' && err.message ? `${String(err.message).slice(0, 300)} ` : tooLong ? 'The result was too long to read in one go: ask again with a smaller limit, then the next offset. ' : '';
          results.push({ type: 'tool_result', tool_use_id: call.id, is_error: true, content: `${why}This lookup could not be verified. Use valid filters and a smaller page. Do not claim a change was made.` });
        }
      }
      transcript.push({ role: 'assistant', content: response.content }, { role: 'user', content: results });
      rounds++;
      continue;
    }
    const lookupFailed = failed.size > 0;
    if ((!verifiedRead && !anyFailed) || response.stop_reason !== 'end_turn') throw new Error('BaseLattice did not finish a verified lookup.');
    let out;
    try { out = JSON.parse(response.content.filter(b => b.type === 'text').map(b => b.text).join('')); } catch { throw new Error('BaseLattice returned an unreadable answer.'); }
    if (!out || typeof out !== 'object' || Array.isArray(out) || typeof out.message !== 'string' || !Array.isArray(out.actions)) throw new Error('BaseLattice returned an invalid answer.');
    // A failed lookup never leads to a suggestion. An answer without suggestions (an explanation) is kept,
    // with a note that something could not be checked, instead of being lost.
    if (lookupFailed && out.actions.length) {
      // B114: what the caller says rests on no record (a card asking Rodo to change a module) is kept, with what could
      // not be read said; every other suggestion is still dropped.
      const kept = typeof keepIfUnread === 'function' ? out.actions.filter(a => { try { return keepIfUnread(a) === true; } catch { return false; } }) : [];
      if (kept.length) return { ...out, actions: kept, message: `${out.message.trim()}\n\n${unreadNote(failed)}`, ...(Object.hasOwn(out, 'alerts') && { alerts: [] }) };
      return { ...out, message: 'I couldn’t verify all the records needed for that, so I haven’t suggested any change. Please try again, or tell me which list or record you mean.', actions: [], ...(Object.hasOwn(out, 'alerts') && { alerts: [] }) };
    }
    if (lookupFailed) return { ...out, message: `${out.message.trim()}\n\n${unreadNote(failed)}`, ...(Object.hasOwn(out, 'alerts') && { alerts: [] }) };
    return out;
  }
}

/* B67: the line under an answer when a lookup could not be read: what it was and why, in the owner's words. */
const LOOKUP_WORDS = { get_module_records: 'one of your lists', run_module_report: 'a report on one of your lists', get_sales_summary: 'your sales figures', get_profit_and_loss: 'your profit figures', search_workspace_records: 'your records', get_workspace_record: 'a record', search_business_history: 'your earlier chats', search_business_memory: 'your saved notes', get_business_facts: 'what is known about the business', get_business_plan: 'your plan', get_business_attention: 'what needs your attention', get_workspace_summary: 'the workspace summary' };
export function unreadNote(failed) {
  const what = [...new Set([...failed.keys()].map(n => LOOKUP_WORDS[n] || 'part of your workspace'))];
  const list = what.length > 1 ? `${what.slice(0, -1).join(', ')} and ${what.at(-1)}` : what[0];
  const long = [...failed.values()].includes('long');
  return `I couldn’t read all of ${list}${long ? ': it was too long to read in one go' : ''}, so this may leave something out. Ask me about a smaller part (one store, brand or month) and I’ll check it fully.`;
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
    notes: mockNotes(answered),
    ready,
  };
}
const MOCK_GROUP = { offer: 'understanding', strategy: 'decision', money: 'figure', delivery: 'operations', off_plan: 'risk', costs: 'risk', people: 'operations', evidence: 'operations', success: 'opportunity' };
function mockNotes(answered) {
  const real = answered.filter(m => m.content !== SKIP_TEXT);
  const notes = real.slice(0, 9).map((m, i) => ({ id: `answer-${i + 1}`, group: MOCK_GROUP[SECTIONS[i].id], kind: 'fact', text: m.content.slice(0, 120) }));
  if (real.length >= 2) notes.push({ id: 'early-read', group: 'advantage', kind: 'interpretation', text: '(Test mode) Speed looks like what wins the work.' });
  if (real.length >= 3) notes.push({ id: 'to-confirm', group: 'risk', kind: 'assumption', text: '(Test mode) Late final payments happen often, not once.' });
  if (real.length >= 2) notes.push({ id: 'rough-volume', group: 'figure', kind: 'estimate', text: '(Test mode) About 20 orders a week.' }, { id: 'release-date', group: 'figure', kind: 'unknown', text: '(Test mode) When the next payment arrives is not confirmed.' });
  return notes.slice(0, 12);
}
function mockFramework(map, feedback) {
  const s = id => map[id]?.summary || 'To confirm with the owner.';
  return {
    business_name: 'Test Interiors Co.',
    one_line: 'A fit-out business that wins work with low upfront payment and protects profit by agreeing changes before work starts.',
    lists: 'Projects: each job, its client and its stage\nChanges: extra work, its price and who approved it\nInvoices: what is billed, paid and still open',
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
    priorities: { now: ['Get paid on time after handover'], outcomes: ['Final payments within 7 days of handover'], long_term: ['Grow repeat clients'] },
    first_workflow: { name: 'Client changes through handover', why_first: 'This is where profit and the final payment are most at risk.', steps: ['Confirm scope and payment trigger at kickoff', 'Price every change before work', 'Send a pre-handover summary', 'Invoice on sign-off and follow up'] },
    assumptions: feedback ? [`Updated after your note: ${feedback.slice(0, 120)}`] : ['Final payment is due 7 days after sign-off', 'The project manager can price small changes without the owner'],
  };
}
