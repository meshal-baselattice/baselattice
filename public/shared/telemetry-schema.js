/* Shared by the browser and server. Telemetry accepts fixed product identifiers,
   never display text, URLs, business records, error messages or campaign strings. */
export const PAGES = ['home', 'start', 'onboard', 'pilot', 'privacy', 'sample', 'story'];
export const PUBLIC_PAGES = ['home', 'start', 'privacy', 'sample', 'story'];
export const RECORD_TYPES = ['member', 'project', 'task', 'invoice', 'bill', 'entry', 'risk'];
export const WORKSPACE_ROUTES = ['home', 'tasks', 'projects', 'team', 'money-in', 'money-out', 'pnl', 'risks', 'plan', 'settings', 'more'];
export const ACTION_LABELS = {
  start_rodo: 'Start with BaseLattice', visit_studio: 'Visit BaseLattice Studio',
  request_plan: 'Request free access', request_pilot: 'Ask about guided support',
  view_sample: 'See a sample plan', view_story: 'See the example story', view_privacy: 'Read the privacy notice',
  nav_how: 'How it works', nav_examples: 'Examples', nav_offers: 'What you get', nav_about: 'About', nav_faq: 'Questions', nav_top: 'Top of page',
  invitation_entry: 'Enter invitation code', request_submit: 'Submit access request', invitation_submit: 'Use invitation',
  cookie_settings: 'Cookie settings', pilot_details: 'Pilot details', faq_expand: 'Open a question',
  sample_interiors: 'Fit-out example', sample_retail: 'Retail example', story_play: 'Story play or pause',
  story_previous: 'Previous story scene', story_next: 'Next story scene', back_home: 'Back to home',
};
export const SECTIONS = {
  home: ['top', 'how', 'who', 'examples', 'offers', 'pilot', 'about', 'faq'],
  start: ['request', 'have-code'], sample: ['interiors', 'retail'], story: ['story'], privacy: ['cookies'],
};
const EVENTS = {
  page_view: PAGES, page_leave: PAGES, js_error: PAGES,
  click: PUBLIC_PAGES, section_view: PUBLIC_PAGES, scroll: PUBLIC_PAGES, cookie_choice: PUBLIC_PAGES,
  form_start: ['start'], form_error: ['start'], lead_submitted: ['start'], code_redeemed: ['start'], code_error: ['start'],
  start_opened: ['onboard'], start_full: ['onboard'], workspace_ready: ['onboard'],
  privacy_accepted: ['onboard'], chat_message: ['onboard'], chat_skip: ['onboard'], map_edited: ['onboard'],
  plan_requested: ['onboard'], plan_ready: ['onboard'], plan_revised: ['onboard'], plan_confirmed: ['onboard'],
  pilot_link: ['onboard'], data_deleted: ['onboard'], api_error: ['start', 'onboard', 'pilot'],
  workspace_setup: ['pilot'], ws_view: ['pilot'], ws_record_added: ['pilot'], ws_record_saved: ['pilot'],
  import_request: ['pilot'], pilot_password_set: ['pilot'], pilot_sign_in: ['pilot'], pilot_sign_in_error: ['pilot'],
  assistant_message: ['pilot'], assistant_action_saved: ['pilot'], assistant_credits_requested: ['pilot'],
  story_complete: ['story'],
};
const STATUS = [400, 401, 403, 404, 409, 410, 422, 429, 500, 502, 503, 504];
const STEPS = ['session', 'consent', 'answer', 'map', 'generate', 'revise', 'review', 'confirm', 'pilot-link', 'delete'];
const count = (value, max, min = 0) => Number.isInteger(value) && value >= min && value <= max ? value : undefined;

export function sanitizeEvent(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || typeof raw.e !== 'string' || typeof raw.p !== 'string' || !Object.hasOwn(EVENTS, raw.e) || !EVENTS[raw.e].includes(raw.p)) return null;
  const out = { e: raw.e, p: raw.p };
  const putEnum = (key, values) => { if (values.includes(raw[key])) out[key] = raw[key]; };
  const putCount = (max, min = 0) => { const n = count(raw.n, max, min); if (n !== undefined) out.n = n; };
  switch (raw.e) {
    case 'page_view':
      if (PUBLIC_PAGES.includes(raw.p)) putEnum('l', ['direct', 'search', 'social', 'referral']);
      break;
    case 'click':
      if (typeof raw.l !== 'string' || !Object.hasOwn(ACTION_LABELS, raw.l)) return null;
      out.l = raw.l; putEnum('s', SECTIONS[raw.p] || []); break;
    case 'section_view':
      if (!(SECTIONS[raw.p] || []).includes(raw.s)) return null;
      out.s = raw.s; break;
    case 'scroll':
      if (![25, 50, 75, 100].includes(raw.n)) return null;
      out.n = raw.n; break;
    case 'page_leave': putCount(86400); break;
    case 'cookie_choice': putEnum('l', ['yes', 'no']); break;
    case 'form_error': putEnum('s', ['r-name', 'r-business', 'r-email', 'r-sector', 'r-consent']); break;
    case 'chat_message': case 'chat_skip': putCount(1000); break;
    case 'plan_ready': case 'plan_revised': putCount(1000, 1); break;
    case 'assistant_message': putCount(10000, 1); break;
    case 'ws_view': putEnum('s', WORKSPACE_ROUTES); break;
    case 'ws_record_added': case 'ws_record_saved': putEnum('s', RECORD_TYPES); break;
    case 'assistant_action_saved': putEnum('l', RECORD_TYPES); break;
    case 'pilot_sign_in': putEnum('l', ['password', 'link']); break;
    case 'pilot_sign_in_error': {
      const n = typeof raw.l === 'string' && /^\d{3}$/.test(raw.l) ? Number(raw.l) : raw.n;
      if (STATUS.includes(n)) out.n = n;
      break;
    }
    case 'api_error': {
      // Older callers supply "step status"; normalize only exact registered values.
      const pair = typeof raw.l === 'string' ? raw.l.match(/^([a-z-]+) (\d{3})$/) : null;
      const s = pair?.[1] || raw.s, n = pair ? Number(pair[2]) : raw.n;
      if (STEPS.includes(s)) out.s = s;
      if (STATUS.includes(n)) out.n = n;
      break;
    }
    // Every other registered event deliberately has no free-form properties.
  }
  return out;
}
