/* STUDENTS module: what the programme is. Plain data, read by the portal and the admin.
   - TRACKS: the three areas a student works in, each with what it is for and the log it keeps
     (QA → bugs, Content → reels, Tech → notes).
   - DAY: the daily rhythm (clock in, standup with Rodo, lunch, end-of-day note by 4:30).
   - WEEK_ONE: the first week's tasks per area, day by day. The admin can add, edit or remove tasks
     for each student; these are only the starting point copied in when the student is invited. */

export const TIME_ZONE = 'Asia/Dubai';
export const DAY = {
  start: '09:00', end: '17:30', lunchMinutes: 60, eodDue: '16:30',
  steps: [
    { key: 'clock_in', label: 'Clock in', detail: 'When you start work.' },
    { key: 'standup', label: 'Standup with Rodo', detail: 'What you did yesterday, what you will do today, anything blocking you.' },
    { key: 'lunch', label: 'Lunch (1 hour)', detail: 'Clock out for lunch and back in when you return.' },
    { key: 'eod', label: 'End-of-day note to Rodo', detail: 'What you did and what you learned today. Due by 4:30.' },
    { key: 'clock_out', label: 'Clock out', detail: 'When you finish.' },
  ],
};

const f = (key, label, kind = 'text', extra = {}) => ({ key, label, kind, ...extra });

export const TRACKS = {
  qa: {
    key: 'qa', label: 'QA', name: 'QA · test as a real customer',
    role: 'AI Quality Assurance Intern', day_rate_inr: 1500,
    skills: ['Testing an AI product end to end', 'Writing clear, repeatable bug reports', 'Judging AI answers for accuracy and clarity', 'Working in daily standups with an AI teammate'],
    purpose: 'Use BaseLattice the way a real business owner would. Follow real situations from start to finish, find what breaks or confuses, and report each bug clearly enough that someone else can repeat it.',
    outcome: 'By Friday: at least 10 clear bug reports, each with steps, what you expected and what happened.',
    log: {
      kind: 'bug', label: 'Bugs', one: 'bug', add: 'Report a bug',
      fields: [
        f('title', 'What is wrong, in one line', 'text', { required: true, max: 160 }),
        f('where', 'Where (page, link or screen)', 'text', { max: 300 }),
        f('steps', 'Steps to repeat it', 'long', { required: true, max: 3000 }),
        f('expected', 'What you expected', 'long', { max: 1500 }),
        f('actual', 'What happened instead', 'long', { required: true, max: 1500 }),
        f('severity', 'How bad is it', 'choice', { choices: { low: 'Low · cosmetic', medium: 'Medium · annoying', high: 'High · blocks a task', blocker: 'Blocker · cannot continue' }, required: true }),
        f('device', 'Browser and device', 'text', { max: 160 }),
      ],
      statuses: { new: 'New', confirmed: 'Confirmed', fixed: 'Fixed', wont_fix: 'Won’t fix', duplicate: 'Duplicate' },
    },
  },
  content: {
    key: 'content', label: 'Content', name: 'Content research · Instagram',
    role: 'AI Marketing Intern', day_rate_inr: 1200,
    skills: ['Researching AI-made short videos and what makes them work', 'Spotting the AI tools behind content', 'Writing hooks and reel ideas', 'Working in daily standups with an AI teammate'],
    purpose: 'Use your BaseLattice access to understand what we sell, then study Instagram: find reels that work, work out which AI tool made them, what they show and what the hook is. Ask Muse and learn how to make better videos for us.',
    outcome: 'By Friday: 20 researched reels in your log, the 5 best hooks, and 3 reel ideas for BaseLattice.',
    log: {
      kind: 'reel', label: 'Reels', one: 'reel', add: 'Add a reel',
      fields: [
        f('link', 'Link to the reel', 'text', { required: true, max: 500 }),
        f('account', 'Account', 'text', { max: 120 }),
        f('tool', 'Which AI tool or cloud made it (and how you know)', 'text', { max: 300 }),
        f('what', 'What they created', 'long', { required: true, max: 1500 }),
        f('hook', 'The hook (first 3 seconds)', 'long', { required: true, max: 800 }),
        f('why', 'Why it works', 'long', { max: 1500 }),
        f('idea', 'What we could make from it', 'long', { max: 1500 }),
        f('views', 'Views or likes (rough)', 'text', { max: 60 }),
      ],
      statuses: { new: 'New', shortlisted: 'Shortlisted', used: 'Used for a post', skip: 'Skip' },
    },
  },
  tech: {
    key: 'tech', label: 'Tech', name: 'Tech',
    role: 'AI Engineering Intern', day_rate_inr: 2000,
    skills: ['How an AI assistant is built into a real product', 'Reading and changing a Node.js codebase', 'Testing and shipping a change safely', 'Working in daily standups with an AI teammate'],
    purpose: 'Learn how BaseLattice is built: the apps, the data, how Rodo uses AI, and how a change goes from a laptop to test to live. Take small, clear tasks and write down what you find.',
    outcome: 'By Friday: the app running on your computer, one small change made and explained, and your tech notes.',
    log: {
      kind: 'note', label: 'Tech notes', one: 'note', add: 'Add a note',
      fields: [
        f('title', 'Title', 'text', { required: true, max: 160 }),
        f('details', 'What you found or did', 'long', { required: true, max: 5000 }),
        f('link', 'Link (file, page or doc)', 'text', { max: 500 }),
      ],
      statuses: { new: 'New', reviewed: 'Reviewed', done: 'Done' },
    },
  },
};
export const TRACK_KEYS = Object.keys(TRACKS);

/* Internship pay: each area has a rate for a full 8-hour day, in Indian rupees. The hourly rate is
   that divided by 8. The offer letter estimates the total from the student's own dates and daily
   hours (working days, Monday to Friday, less lunch); the final amount follows the hours clocked
   in the portal. */
export const PAY = { currency: 'INR', fullDayHours: 8 };

/* A student's own pay, set by the admin: their country (ISO code) and an hourly rate in that
   country's currency, kept on the student row as pay = { country, currency, hourly_rate, set_at }.
   With no pay set, the area's INR rate above is used. locale = how amounts are written. */
export const PAY_COUNTRIES = {
  IN: { name: 'India', currency: 'INR', locale: 'en-IN' },
  AE: { name: 'United Arab Emirates', currency: 'AED', locale: 'en-AE' },
  GB: { name: 'United Kingdom', currency: 'GBP', locale: 'en-GB' },
  US: { name: 'United States', currency: 'USD', locale: 'en-US' },
  SA: { name: 'Saudi Arabia', currency: 'SAR', locale: 'en-SA' },
  PK: { name: 'Pakistan', currency: 'PKR', locale: 'en-PK' },
  PH: { name: 'Philippines', currency: 'PHP', locale: 'en-PH' },
  EG: { name: 'Egypt', currency: 'EGP', locale: 'en-EG' },
};
export const CURRENCY_LOCALE = Object.fromEntries(Object.values(PAY_COUNTRIES).map(c => [c.currency, c.locale]));

/* Week one, day by day (1 = Monday). Every area starts with the onboarding videos. */
const ONBOARDING = [
  { day: 1, title: 'Watch onboarding videos 1–4', detail: 'The company, Rodo, who we serve and how Rodo helps. After each one, tell Rodo what you understood.' },
  { day: 2, title: 'Watch onboarding videos 5–7', detail: 'The Rodo journey: onboarding, expert Rodo, and living with Rodo.' },
  { day: 3, title: 'Watch onboarding videos 8–10', detail: 'Business basics: P&L, cash flow and growth numbers.' },
];
export const WEEK_ONE = {
  qa: [
    ...ONBOARDING,
    { day: 1, title: 'Sign up as a pretend business', detail: 'Choose a realistic small business (a café, a salon, a garage). Go through baselattice.com/start as its owner. Note anything confusing.' },
    { day: 2, title: 'Finish an onboarding interview with Rodo', detail: 'Answer as the owner would, with real-sounding numbers. Report every bug or confusing moment.' },
    { day: 3, title: 'Review the plan Rodo wrote', detail: 'Does it match what you said? Is anything wrong or missing? Report it.' },
    { day: 4, title: 'Use the workspace for a full day of business', detail: 'Add orders, customers and stock. Try to break it: empty fields, long text, going back, two tabs.' },
    { day: 5, title: 'Repeat a test on another browser and write your summary', detail: 'Safari, Chrome or a phone. End with your top 5 bugs in the end-of-day note.' },
  ],
  content: [
    ...ONBOARDING,
    { day: 1, title: 'Get to know BaseLattice and Rodo', detail: 'Use your BaseLattice access. Write in one paragraph what we sell and who it is for.' },
    { day: 2, title: 'Find 10 reels that work', detail: 'Small-business, AI and startup reels with strong views. Log each one: tool, what they made and the hook.' },
    { day: 3, title: 'Ask Muse how to make better videos', detail: 'Ask Muse about hooks, length, captions and editing. Write down what you learned.' },
    { day: 4, title: 'Find 10 more reels and pick the 5 best hooks', detail: 'Shortlist the 5 strongest hooks in your log.' },
    { day: 5, title: 'Pitch 3 reel ideas for BaseLattice', detail: 'Each idea: hook, what we show, which tool to use. Put them in your end-of-day note.' },
  ],
  tech: [
    ...ONBOARDING,
    { day: 1, title: 'Read how BaseLattice is built', detail: 'The four apps (website, pilot, admin, students), one database, and how each deploys on its own.' },
    { day: 2, title: 'Run the app on your computer', detail: 'Install Node, run npm test and npm run dev:pilot. Note every step that was unclear.' },
    { day: 3, title: 'Follow one request through the code', detail: 'Pick one button in the app and find the code behind it, from the page to the server to the database. Write it up as a tech note.' },
    { day: 4, title: 'Make one small change', detail: 'Agree a small change with your mentor, make it, run the tests and explain it.' },
    { day: 5, title: 'Write up what you learned', detail: 'Your tech notes, plus questions for next week, in your end-of-day note.' },
  ],
};

/* Onboarding video files. Default: the students media folder in the pages bucket
   (scripts/upload-student-videos.mjs). The admin can point it elsewhere (setting students_media). */
export const STUDENT_MEDIA = '/students-media/core-videos/';
