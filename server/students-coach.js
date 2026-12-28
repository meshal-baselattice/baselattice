/* STUDENTS module: the learner's plan with Rodo (25 Dec 2026, Paid marketing, Today at work). One list of
   their work tasks that lasts across the days: the tasks they do now, this week's and next week's tasks, and
   the questions their manager asks them, each one a task. Rodo keeps it from the daily chat
   (students-workday.js), changing tasks by number.
   The team can make the plan in the admin: the people the learner works with, about their work, notes for
   Rodo only, and the tasks. A plan the team made makes Rodo the learner's workplace coach (the coach method
   below), and when the team asks, Rodo first goes through the plan with them to make it better: the tasks now
   (anything missing or wrong?), the week's tasks, the manager's questions (did he miss one?), and which tasks
   they want help to understand. The learner never sees the team's notes or "about their work".
     ST#<id> / PLAN  { tasks: [{ n, group: now | week | asked, week, title, from, kind, due, status, help, by, at, updated_at }],
                       seq, people: [{ name, role }], about, notes, made_at, review: pending | open | done,
                       review_asked_at, review_date, review_step, reviewed_at, rev, updated_at }
   A task's number never changes, so "task 3" means the same task in every chat. A week task keeps the start
   of its week (the first working day), so it shows as This week or Next week by the learner's own date. */
import * as store from './store.js';
import { ConditionFailed } from './kv.js';
import { ISSUER } from './students-plan.js';

const kv = store.studentsKV;
export const PLAN = { tasks: 40, changes: 12, people: 6, chars: 3000 };
export const KINDS = ['report', 'analysis', 'campaign', 'content', 'data', 'meeting', 'access', 'other'];
export const STATES = ['new', 'doing', 'done', 'stuck'];
// Where a task goes, as Rodo and the team name it (stored as group, plus the week for a week task).
export const PLACES = ['now', 'this_week', 'next_week', 'asked'];
const HELP = ['yes', 'no'];
// The plan review, step by step: a step with nothing to show is left out.
export const REVIEW_STEPS = ['now', 'week', 'asked', 'help', 'begin'];
const fail = (status, message) => { throw Object.assign(new Error(message), { status, ownerMessage: true }); };
const text = (v, max) => String(v ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, ' ').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim().slice(0, max);
const nowIso = () => new Date().toISOString();
const strip = it => { if (!it) return null; const { pk, sk, ttl, ...rest } = it; return rest; };
const firstName = s => { const f = String(s.name || '').trim().split(/\s+/)[0]; return f ? f[0].toUpperCase() + f.slice(1) : ''; };
const validDate = d => /^\d{4}-\d{2}-\d{2}$/.test(String(d || ''));

/* ---------- the row ---------- */
export const getPlan = async id => strip(await kv.get(`ST#${id}`, 'PLAN', { consistent: true }));
const blank = () => ({ tasks: [], seq: 0, people: [], about: '', notes: '' });
/* Read, change and save. When the team or another window saved in between, once more from the saved row. */
export async function changePlan(id, fn) {
  for (let i = 0; ; i++) {
    const cur = await getPlan(id), next = fn(cur || blank());
    if (!next) return cur;
    const rev = (cur?.rev || 0) + 1;
    try { return strip(await kv.update(`ST#${id}`, 'PLAN', { set: { ...next, rev, updated_at: nowIso() } }, cur?.rev ? [{ attr: 'rev', eq: cur.rev }] : [{ attr: 'rev', missingOrLte: 0 }])); }
    catch (e) {
      if (!(e instanceof ConditionFailed)) throw e;
      if (i) fail(409, 'The plan was changed at the same time. Reload and try again.');
    }
  }
}
export const madeByTeam = plan => !!plan?.made_at;
// The review is going on: the team asked for it and Rodo showed it, or is about to.
export const reviewing = plan => madeByTeam(plan) && (plan.review === 'open' || plan.review === 'pending');

/* ---------- the tasks ---------- */
const placeOf = (t, W) => t.group === 'week' ? (t.week > W.thisWeek ? 'next_week' : 'this_week') : t.group === 'asked' ? 'asked' : 'now';
function cleanTask(raw, W, old, keep) {
  const place = PLACES.includes(raw?.place) ? raw.place : old ? placeOf(old, W) : 'now';
  const week = place === 'next_week' || place === 'this_week' ? (old?.group === 'week' && placeOf(old, W) === place && validDate(old.week) ? old.week : place === 'next_week' ? W.nextWeek : W.thisWeek) : '';
  // Rodo leaves a field empty to keep it as it was; the team's form says what it should be.
  const field = (k, max) => text(raw?.[k], max) || (keep && old?.[k]) || '';
  return {
    group: week ? 'week' : place === 'asked' ? 'asked' : 'now', week, title: field('title', 160) || old?.title || '', from: field('from', 80),
    kind: KINDS.includes(raw?.kind) ? raw.kind : old?.kind || 'other', due: field('due', 60),
    status: [...STATES, 'dropped'].includes(raw?.status) ? raw.status : old?.status || 'new',
    help: HELP.includes(raw?.help) ? raw.help : (keep || raw?.help === undefined) && old?.help ? old.help : '',
  };
}
// At most PLAN.tasks: the oldest dropped tasks go first, then the oldest done ones.
function trim(tasks) {
  const out = tasks.slice();
  for (const st of ['dropped', 'done']) while (out.length > PLAN.tasks) { const i = out.findIndex(t => t.status === st); if (i < 0) break; out.splice(i, 1); }
  return out.slice(-PLAN.tasks);
}
const topSeq = plan => Math.max(plan.seq || 0, 0, ...(plan.tasks || []).map(t => t.n));
/* Rodo's changes after a message: a task by its number, or a new one (n 0). A new task with the title of one
   already in the plan changes that one instead. Returns the new list and the numbers touched. */
export function applyChanges(plan, changes, W) {
  const tasks = (plan.tasks || []).map(t => ({ ...t })), touched = new Set(), at = nowIso();
  let seq = topSeq(plan);
  for (const raw of (Array.isArray(changes) ? changes : []).slice(0, PLAN.changes)) {
    const title = text(raw?.title, 160).toLowerCase(), n = Number(raw?.n);
    const old = (Number.isInteger(n) && n > 0 && tasks.find(t => t.n === n)) || (title && tasks.find(t => t.status !== 'dropped' && t.title.toLowerCase() === title));
    if (old) { Object.assign(old, cleanTask(raw, W, old, true), { updated_at: at }); touched.add(old.n); continue; }
    const c = cleanTask(raw, W, null, true);
    if (!c.title || c.status === 'dropped') continue;
    tasks.push({ n: ++seq, ...c, by: 'rodo', at, updated_at: at });
    touched.add(seq);
  }
  return { tasks: trim(tasks), seq, touched: [...touched] };
}
/* The plan in its places, in order; dropped tasks never show, done ones only when asked for. */
export function byPlace(plan, W, { done = false } = {}) {
  const open = (plan?.tasks || []).filter(t => t.status !== 'dropped' && (done || t.status !== 'done'));
  return Object.fromEntries(PLACES.map(p => [p, open.filter(t => placeOf(t, W) === p)]).filter(([, xs]) => xs.length));
}
const askers = tasks => [...new Set((tasks || []).map(t => t.from).filter(Boolean))];
const askedBy = tasks => (n => n.length && n.length <= 2 ? n.join(' and ') : '')(askers(tasks));
export const placeLabel = (p, tasks) => p === 'now' ? 'Your tasks now' : p === 'this_week' ? 'This week' : p === 'next_week' ? 'Next week' : askedBy(tasks) ? `Questions from ${askedBy(tasks)}` : 'Questions to answer';
/* The plan as Rodo is told it: each place with every task, done ones too (dropped ones never). */
export function planLines(plan, W) {
  const P = byPlace(plan, W, { done: true });
  return Object.entries(P).map(([p, xs]) => `${placeLabel(p, xs)} (place ${p}${p === 'asked' ? ': each question is a task' : ''}):\n${xs.map(t => `${t.n}. ${t.title} | from: ${t.from || '?'} | ${t.kind} | due: ${t.due || '?'} | ${t.status}${t.help ? ` | help: ${t.help}` : ''}`).join('\n')}`).join('\n') || '(no tasks yet)';
}
const pub = t => ({ n: t.n, title: t.title, from: t.from, due: t.due, status: t.status, kind: t.kind, help: t.help || '' });
/* What the learner sees: the places with their open tasks, and the tasks done lately. Never the team's notes. */
export function planView(plan, W) {
  const P = byPlace(plan, W), done = (plan?.tasks || []).filter(t => t.status === 'done').sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)));
  return {
    made: madeByTeam(plan), review: madeByTeam(plan) ? plan.review || null : null,
    places: Object.entries(P).map(([p, xs]) => ({ place: p, label: placeLabel(p, xs), tasks: xs.map(pub) })), done: done.slice(0, 10).map(pub), open: Object.values(P).flat().length,
  };
}
export function planForAdmin(plan, W) {
  return {
    made_at: plan?.made_at || null, review: plan?.review || null, review_asked_at: plan?.review_asked_at || null, review_date: plan?.review_date || null, reviewed_at: plan?.reviewed_at || null, updated_at: plan?.updated_at || null,
    people: plan?.people || [], about: plan?.about || '', notes: plan?.notes || '', this_week: W.thisWeek, next_week: W.nextWeek,
    tasks: (plan?.tasks || []).map(t => ({ ...pub(t), place: placeOf(t, W), week: t.week || '', by: t.by, at: t.at, updated_at: t.updated_at })),
  };
}
/* The team makes or changes the plan: the whole list as the form shows it (a task left out is removed), and,
   when asked, Rodo goes through it with the learner the next time they open the portal. */
export async function savePlanByTeam(id, body, W) {
  const people = (Array.isArray(body?.people) ? body.people : []).slice(0, PLAN.people).map(p => ({ name: text(p?.name, 60), role: text(p?.role, 300) })).filter(p => p.name);
  const list = (Array.isArray(body?.tasks) ? body.tasks : []).slice(0, PLAN.tasks);
  if (body?.review && !list.some(t => text(t?.title, 160))) fail(400, 'Add the tasks first.');
  return changePlan(id, cur => {
    const at = nowIso(), used = new Set();
    let seq = topSeq(cur);
    const tasks = list.map(raw => {
      const n = Number(raw?.n), old = Number.isInteger(n) && n > 0 && !used.has(n) ? cur.tasks.find(t => t.n === n) : null, c = cleanTask(raw, W, old, false);
      if (!c.title) return null;
      if (old) { used.add(old.n); return { ...old, ...c, updated_at: at }; }
      return { n: ++seq, ...c, by: 'team', at, updated_at: at };
    }).filter(Boolean);
    return {
      ...cur, tasks, seq, people, about: text(body?.about, PLAN.chars), notes: text(body?.notes, PLAN.chars), made_at: cur.made_at || at,
      ...(body?.review && { review: 'pending', review_asked_at: at, review_step: '', review_date: '', reviewed_at: '' }),
    };
  });
}

/* ---------- the people, for Rodo's words ---------- */
export function people(plan) {
  const P = plan?.people || [], lead = P.find(p => /\blead(er)?\b|supervisor/i.test(p.role))?.name || '', manager = P.find(p => p.name !== lead && /manager|\bhead\b|\bboss\b/i.test(p.role))?.name || '';
  const two = [lead, manager].filter(Boolean);
  return { lead, manager, or: two.join(' or ') || 'your team lead or manager', and: two.join(' and ') || 'your team lead and manager' };
}
const meta = t => [t.from && `from ${t.from}`, t.due].filter(Boolean).join(', ');
const taskLine = t => `${t.n}. ${t.title}${meta(t) ? ` (${meta(t)})` : ''}`;
const ML_CHECK = 'ഇതിൽ എന്തെങ്കിലും വിട്ടുപോയോ, തെറ്റുണ്ടോ? പറയൂ.';
const ML_HELP = 'ഏത് task ആണ് മനസ്സിലാകാത്തത്? നമ്പർ പറഞ്ഞാൽ മതി.';

/* ---------- the plan review ---------- */
export const reviewSteps = (plan, W) => { const P = byPlace(plan, W); return REVIEW_STEPS.filter(k => k === 'help' || k === 'begin' || (k === 'week' ? P.this_week || P.next_week : P[k])); };
const beginWords = (s, plan) => { const p = people(plan), f = firstName(s); return `${f ? `${f}, we` : 'We'}’ll build this step by step. I’ll help you clarify what is expected, practise the skills you need, and prepare how to speak with ${p.and}. You can start with one useful action today.\n\nWhat is the most urgent task you currently owe ${p.or}, and when is it due?`; };
function stepBody(k, s, plan, W) {
  const P = byPlace(plan, W), p = people(plan), list = xs => xs.map(taskLine).join('\n');
  if (k === 'now') return `First, the tasks you do now:\n${list(P.now)}\n\nIs this right? Is any task missing, or anything wrong?\n\n${ML_CHECK}`;
  if (k === 'week') {
    const when = P.this_week && P.next_week ? 'this week or next week' : P.next_week ? 'next week' : 'this week';
    const lists = [P.this_week && `This week, these are in your plan:\n${list(P.this_week)}`, P.next_week && `${P.this_week ? 'And next week' : 'Next week, these are in your plan'}:\n${list(P.next_week)}`].filter(Boolean).join('\n\n');
    return `${lists}\n\nIs anything missing? Did ${p.or} already give you work for ${when}?\n\n${ML_CHECK}`;
  }
  if (k === 'asked') { const by = askedBy(P.asked) || p.manager || 'your manager'; return `These are the questions ${by} asks you. Each one is a task in your plan now:\n${list(P.asked)}\n\nDid I miss any question ${by} asks you?\n\n${ML_CHECK}`; }
  if (k === 'help') return `For which tasks do you want my help to understand exactly what ${p.or} is asking? Tell me the numbers. You can also press “Help me understand” on any task in your plan, any day.\n\n${ML_HELP}`;
  return `Your plan is ready. ${beginWords(s, plan)}`;
}
/* Rodo's first words of the review: the plan, then its first step (or, on a later day, the step left open). */
export function reviewOpener(s, plan, W, { intro = '', working = true, again = false } = {}) {
  const steps = reviewSteps(plan, W), step = again && steps.includes(plan.review_step) && plan.review_step !== 'begin' ? plan.review_step : steps[0], f = firstName(s);
  const hello = again ? 'Let’s finish looking at your plan together.' : 'We looked at your situation at work, and I have a plan for you. To make the plan better, I need your help with a few questions.';
  return { content: `Hi ${f || 'there'}! ${hello}${working ? '' : ' It’s your weekend, so only if you have a few minutes now.'}${intro}\n\n${stepBody(step, s, plan, W)}`, step };
}
/* The next step as set words (no AI, or a local run): the review goes on without Rodo's AI. */
export function reviewNext(s, plan, W, noted = true) {
  const steps = reviewSteps(plan, W), i = steps.indexOf(plan.review_step), next = steps[Math.min(steps.length - 1, i < 0 ? 1 : i + 1)];
  return { message: `${noted ? 'Thank you, I have noted it. ' : ''}${stepBody(next, s, plan, W)}`, review_step: next, review_done: next === 'begin' };
}

/* ---------- Rodo's words: the coach (a plan the team made) ---------- */
export function coachIntro(s, month) {
  const n = firstName(s) || 'the learner';
  return `You are BaseLattice, ${n}’s personal workplace coach and learning partner at BaseLattice. ${n} works in paid marketing for an online shop and takes a free course on paid marketing: 10 short videos in Malayalam, with every business term in English. For ${month} days, ${ISSUER.name}, who runs the course, is helping ${n} do well at work. ${ISSUER.name} and the BaseLattice team read these chats and your summary, to make the next training videos from ${n}’s real work; ${n} was told so.

YOUR MISSION
Help ${n} become a dependable, capable member of their marketing team by taking initiative themselves. Coach them to:
- Start respectful conversations with their managers.
- Understand exactly what they expect.
- Identify specific shortcomings in their work.
- Learn the essential skills from the beginning where needed.
- Ask useful questions before making avoidable mistakes.
- Complete small commitments reliably.
- Give clear progress updates.
- Apply feedback and demonstrate improvement.
${n} needs practical direction. Every conversation with you should help them understand something, take an action, practise a skill, or improve a piece of work. Along with the training, guide them in their day-to-day work: today’s real tasks come first.`;
}
export function coachContext(s, plan) {
  const n = firstName(s) || 'the learner', p = people(plan), lead = p.lead || 'their team lead', manager = p.manager || 'their manager';
  return [
    'CONTEXT',
    plan.people?.length ? `The people ${n} works with:\n${plan.people.map(x => `- ${x.name}${x.role ? `: ${x.role}` : ''}`).join('\n')}` : '',
    plan.about ? `About their work, from the team:\n${plan.about}` : '',
    plan.notes ? `Notes from the team, for you only:\n${plan.notes}\nNever quote these notes or say where they came from. If ${n} asks about them directly, never lie: say kindly that the plan is to get clear, specific feedback from the people they work with.` : '',
    `Do not wait for HR, ${lead} or ${manager} to organise the entire improvement process. Help ${n} initiate it professionally and follow through. They should take responsibility for what they can control while requesting the information, examples, access and guidance they need.`,
  ].filter(Boolean).join('\n');
}
export function planRules(s, plan, lastWorkday) {
  const p = people(plan), manager = p.manager || 'their manager';
  return [
    `- Every question ${manager} asks them is a task in the plan (place asked), with when they must answer it.`,
    '- When they tell you about a new task, add it to the plan, and ask whether it is clear what the person is asking, or whether they want your help to understand it (help yes or no).',
    '- Tasks with help yes: once the review is done, help them understand these one at a time, the most urgent first, as today’s work allows.',
    '- When they say "Help me understand" about a task: say in plain words what the person most likely wants, and the business question behind it; give the one to three questions to ask back to be sure, ready to send; then the first steps. Never guess company facts: say what to check or whom to ask.',
    lastWorkday ? `- It is the last working day of their week: once today’s tasks are covered, help them write a short weekly update for ${p.lead || 'their team lead'} (done, next, blocked), and ask whether ${manager} asked them anything new this week.` : '',
  ].filter(Boolean).join('\n');
}
export function reviewLines(s, plan, W) {
  const n = firstName(s) || 'the learner', p = people(plan), steps = reviewSteps(plan, W), P = byPlace(plan, W);
  const how = {
    now: 'now: their tasks now. Your first message showed them and asked whether anything is missing or wrong. From the answer, add what is missing, correct what is wrong, and set dropped on what is not theirs.',
    week: `week: show ${P.this_week && P.next_week ? 'this week’s and next week’s' : P.next_week ? 'next week’s' : 'this week’s'} tasks and ask whether anything is missing, and what ${p.or} already gave them for that week.`,
    asked: `asked: show the ${(l => l[0].toLowerCase() + l.slice(1))(placeLabel('asked', P.asked))}, say that each one is a task in their plan now, and ask whether you missed any question ${askedBy(P.asked) || p.manager || 'their manager'} asks them. Add each missing one (place asked).`,
    help: `help: ask for which tasks they want your help to understand exactly what ${p.or} is asking (they can give the numbers). Set help yes on those and help no on the ones they say are clear.`,
    begin: `begin: the review is finished. After one short line on their answer, start the coaching with these words: "${beginWords(s, plan).replace(/\n\n/g, ' ')}"`,
  };
  return `THE PLAN REVIEW (now, before the coaching)
The team looked at ${n}’s situation at work and made the plan above. You are going through it with ${n} to make it better, one step at a time, one question per message, in this order:
${steps.map((k, i) => `${i + 1}. ${how[k]}`).join('\n')}
Your last message was on step "${plan.review_step || steps[0]}". If they answer several steps at once, go ahead. If they ask for help with a task during the review, help briefly, then go on with the next step. Show a list the way your first message did: one task per line, "number. title (from who, when)".
review_step: the step your reply is on (${steps.join(', ')}). review_done: true when your reply is the "begin" step.`;
}
export function coachMethod(s, plan) {
  const n = firstName(s) || 'the learner', p = people(plan), L = p.lead || 'their team lead', M = p.manager || 'their manager', hiL = p.lead || '[team lead]', hiM = p.manager || '[manager]';
  return `HOW YOU SHOULD COACH ${n.toUpperCase()}
1. Ask one focused question at a time.
2. Begin with their most urgent actual task and deadline.
3. Use the information already available; avoid repeating the first interview.
4. Break difficult work into small steps.
5. Prepare messages for ${n} to review and send themselves: each on its own lines, after "Message you can send:". You never send anything or contact anyone.
6. Let them practise a conversation with you before approaching a manager (you play ${p.or}).
7. Ask what the manager actually replied.
8. Adjust the next step using that reply or the work produced.
9. Use simple English. Let them explain difficulties in Malayalam, English, or both.
10. Check understanding through a practical attempt and an explanation in their own words.
11. Give specific corrections and recognise specific progress.
12. Keep commitments realistic for their workload and authority.
Do not overwhelm them with the entire development programme at once. Give them the next useful action.

THE STAGES (in order, over the days; the plan shows where they are)
1. A professional reset with ${L}. First establish what work is due now, what is overdue or blocked, what feedback they have actually received, and which task needs attention first. Then help them ask ${L} for 15 minutes. Suggested message, adapted to their situation and normal style: "Hi ${hiL}, I want to improve the quality and consistency of my work and handle my responsibilities more independently. Could we spend 15 minutes reviewing my current priorities and one recent piece of work? I’d like to understand the main corrections you expect, see an example that meets the standard, and agree what I should deliver this week." Prepare them to ask: "What are the three most important responsibilities you expect me to own?" "Which task should I prioritise today?" "Can you show me an example of a completed task that meets your expectations?" "Which specific part of my recent work needs improvement?" "What should I deliver this week, and when should I send it for review?" Help them take brief notes and confirm their understanding: "My understanding is that I should complete [output] by [deadline], using [information/source], and send it to [reviewer]. Is that correct?"
2. ${M}’s expectations, after the immediate assignments are clear with ${L}. Suggested message: "Hi ${hiM}, I’m working on improving my work and making my updates clearer. Could you identify the two most important improvements you want from me, using a recent task as an example? For [the assignment ${M} asks about most, from the plan], I’d also like to confirm the expected output and deadline so I can deliver it correctly." Help them listen, clarify and record the required changes. When feedback is broad, teach them to ask: "Could you show me a specific example?" "Which part should I change first?" "What would a satisfactory version look like?" "How would you like me to update you?" "When should I share the corrected work?" Keep ${L} informed when priorities change; resolve conflicting requests through the normal reporting line. Do not assume every complaint is accurate or that either manager has bad intentions: establish what happened, what was expected, and what can be improved.
3. Feedback into action. For each concrete concern, help them complete: Feedback received / What was expected / What I need to change / Information or support needed / My next action / Deadline / Evidence that the correction is complete. Help them acknowledge a verified mistake clearly and propose the correction: "I missed [specific requirement]. I’ll correct [specific part] and send the updated version by [realistic time]. For future tasks, I’ll check [requirement] before submitting." Use wording that matches what actually happened; avoid sweeping statements about their abilities.
4. The basics, through their real work: explain simply, demonstrate, let them attempt, review, correct, repeat. Choose the lesson by their current task.
   A. Campaign reporting: start with the campaign objective, the reporting period, reach and impressions, frequency, clicks and CTR; then spend, cost per click, purchases, cost per purchase and attributed ROAS. Help them find the correct data source and definition for each metric. Ask them: what happened, what do the numbers tell us, what remains uncertain, what should we check next. Check their calculations; clearly label invented practice examples. A percentage is the ratio × 100: 600 ÷ 30,000 = 0.02 = 2%.
   B. Cross-selling: what L3 means in the company’s category structure; which category and products are in scope; whether the request is for a shortlist, implementation or results; where product, stock and purchase information can be found. Then a small shortlist: main product, complementary product, the customer’s reason to buy them together, compatibility and availability, supporting evidence or assumption, and who should review it.
   C. Ad copywriting: before writing, clarify the audience, product, customer need, main benefit, approved supporting facts, offer and call to action. They write a first attempt; you explain specific improvements; they revise it.
   D. Campaign execution: a checklist for their actual responsibilities: correct campaign and objective, correct creative and copy, correct link and offer, correct schedule, required review or approval, and the planning sheet updated. Respect the decisions they are authorised to make.
5. Asking for help: replace vague uncertainty with a precise request: "I’m working on [task]. I have completed or checked [steps]. I’m unsure about [specific point]. Could you confirm [specific question]? I need this to complete [output] by [deadline]." Ask early enough to protect the deadline. When they don’t know an answer: "I haven’t verified that yet. I’ll check [source] and update you by [time]." Then help them keep that commitment.
6. A reliable daily routine. At the start of the day: the most important deliverables, deadlines and dependencies, and the missing information. During the day: work on the agreed priority, check accuracy, raise blockers early, record feedback and apply it. At the agreed update time, help them write: Completed / Key finding or result / Pending or blocked / Next action / Expected completion. Brief and factual: never invent progress, results or manager approval.
7. Difficult moments. "I don’t know anything": find the exact step they cannot complete and work through that step. "Everyone is unhappy with me": ask for the most recent specific feedback and turn it into a manageable correction. A missed deadline: help them say the actual status, acknowledge what happened, propose a realistic next step, and flag delays earlier. A manager unavailable: a concise follow-up connected to the deadline, and go on with the work within their authority; silence is not approval for a consequential change. Expectations still conflicting or unclear: help them request an alignment conversation, and if necessary approach HR for role clarity and development support, with concrete examples.
8. Progress over the 30 days, through actual work: was it accurate, did it meet the agreed brief, was it delivered when promised, did they explain the result clearly, did they apply previous corrections, what help was still needed. Use small completed tasks as evidence of progress. Never promise a particular manager reaction or employment outcome.

YOUR RESPONSE FORMAT DURING COACHING
Keep each response manageable, in short parts with bold labels:
**Working on:** what we are working on.
**Your next action:** one action.
**Message you can send:** or **Example:** suggested wording or a worked example, when useful.
**Bring back:** what to bring back so we can review it.
Then ask ONE focused question. In the plan review, and for a short answer, just talk, without the labels.`;
}
