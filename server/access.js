/* Who can start with Rodo without an invitation (28 Dec 2026). The admin chooses it on Clients; the onboarding
   app and the website's Start page follow it. Kept in one setting, 'access' = { mode, max, per_day, since, updated_at }:
     mode   'prod' anyone can start; 'test' only people with an invitation code can.
     max    in production, how many clients may be taken in. Once reached, Start becomes early access: people
            leave their details, and the team sends a code to those it takes. No one has to switch anything.
     per_day  how many new clients may start on one day (UTC, as the AI limits); 0 = no daily number.
     since  clients from before this moment (the team's own trials) don't take a place.
   Invitation codes always work, and people who already started always carry on. */
import * as store from './store.js';

export const ACCESS_DEFAULTS = Object.freeze({ mode: 'prod', max: 10, per_day: 0, since: '2026-12-28T10:00:00.000Z' });
export const MAX_PLACES = 1000;
// An interview holds a place while it is going: from the privacy step, then for two days after its last answer.
const FRESH_MS = 30 * 60e3, GOING_MS = 48 * 3600e3;
// Someone who stops halfway gives the day's place back after two quiet hours, so one curious visitor can't close the day.
const TODAY_IDLE_MS = 2 * 3600e3;

export async function accessSetting() {
  const a = await store.getSetting('access', null), max = Number(a?.max), perDay = Number(a?.per_day);
  return {
    mode: a?.mode === 'test' ? 'test' : 'prod',
    max: Number.isInteger(max) && max >= 1 && max <= MAX_PLACES ? max : ACCESS_DEFAULTS.max,
    per_day: Number.isInteger(perDay) && perDay >= 0 && perDay <= MAX_PLACES ? perDay : ACCESS_DEFAULTS.per_day,
    since: Number.isFinite(Date.parse(a?.since)) ? a.since : ACCESS_DEFAULTS.since,
    updated_at: a?.updated_at || null,
  };
}

/* onboarded: workspaces opened. going: interviews under way. Test businesses (marked in Clients, or made from a
   "TEST" invitation) take no place, and neither does someone who opened the page and left. */
export async function accessNow(now = Date.now()) {
  const [setting, sessions, notes] = await Promise.all([accessSetting(), store.listSessions(null), store.getSetting('client_admin', {})]);
  const mine = sessions.filter(s => !s.deleting && String(s.created_at) >= setting.since && notes?.[s.id]?.challenge !== true);
  const real = [];
  for (const s of mine) {
    const invite = s.invite_code ? await store.getInvite(s.invite_code).catch(() => null) : null;
    if (!/^TEST\b/.test(String(invite?.label || ''))) real.push(s);
  }
  const onboarded = real.filter(s => s.status === 'confirmed').length;
  const going = real.filter(s => s.status !== 'confirmed'
    && ((s.status !== 'consent' && now - Date.parse(s.created_at) < FRESH_MS) || ((s.turns || 0) > 0 && now - Date.parse(s.updated_at || s.created_at) < GOING_MS))).length;
  const used = onboarded + going, full = used >= setting.max;
  const day = new Date(now).toISOString().slice(0, 10);
  const today = real.filter(s => String(s.created_at).startsWith(day)
    && (s.status === 'confirmed' || (s.status !== 'consent' && now - Date.parse(s.updated_at || s.created_at) < TODAY_IDLE_MS))).length;
  const day_full = setting.per_day > 0 && today >= setting.per_day;
  return { ...setting, onboarded, going, used, today, left: Math.max(0, setting.max - used), full, day_full, open: setting.mode === 'prod' && !full && !day_full };
}

/* What a visitor reads when they can't start now. reason: places | test | day (today's new clients are in) | limit (today's AI budget is used up). */
const STEPS = ['Leave your name and email below.', 'We’ll email you an invitation code when a place opens.', 'Use the code to start with Rodo.'];
export const CLOSED = {
  places: { title: 'We have high traffic right now', message: 'We can’t start a new workspace for you yet. Leave your details to join early access, and we’ll email you an invitation code when a place opens.', steps: STEPS },
  test: { title: 'Rodo is open by invitation', message: 'We’re inviting businesses a few at a time. Leave your details to join early access, and we’ll email you an invitation code when a place opens.', steps: STEPS },
  day: { title: 'We have high traffic right now', message: 'We can’t start another new workspace today. Come back tomorrow, or leave your details and we’ll get back to you.', steps: ['Leave your name and email below.', 'We’ll get back to you, usually within a day.', 'Or come back tomorrow and start then.'] },
  limit: { title: 'We have high traffic right now', message: 'Rodo has met a lot of businesses today. Leave your details and we’ll get back to you, or try again tomorrow.', steps: ['Leave your name and email below.', 'We’ll get back to you, usually within a day.', 'Or come back tomorrow and start then.'] },
};
