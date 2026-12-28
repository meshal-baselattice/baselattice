/* STUDENTS module: what the programme is. Plain data, read by the portal and the admin.
   - TRACKS: the areas a student works in, each with what it is for and the log it keeps
     (QA → bugs, Content → reels, Tech → notes), and Paid marketing, a free course (COURSE).
   - DAY: the daily rhythm (10:00 to 17:00: clock in, standup with Rodo, lunch 13:00–14:00,
     end-of-day note by 16:30). Paid time is 10:00–13:00 and 14:00–17:00: 3 + 3 = 6 hours and the rest reminders the Today page shows.
   - WEEK_ONE: the first week's tasks per area, day by day. The admin can add, edit or remove tasks
     for each student; these are only the starting point copied in when the student is invited. */

export const TIME_ZONE = 'Asia/Dubai';
/* Each student's day runs in their own country's time (20 Dec 2026): the pay country's tz, India
   when none is set. TIME_ZONE stays for days recorded before, and for the admin's own view. */
export const DEFAULT_STUDENT_TZ = 'Asia/Kolkata';
/* The welcome email (with the portal link) goes out at this local time on the first Monday. */
export const INVITE_SEND_AT = '09:55';
export const DAY = {
  start: '10:00', end: '17:00', lunchMinutes: 60, lunchAt: '13:00', eodDue: '16:30',
  /* The programme is one week, Monday to Friday: the admin picks the Monday, and the dates and the
     10:00–17:00 hours are locked (students set up before 20 Dec 2026 keep their own dates). */
  maxDays: 7,
  /* Rest: the Today page reminds the student to take a short screen break after this many minutes
     of work without one, and to take the full lunch hour away from the screen. */
  breakEvery: 90, breakMinutes: 5,
  steps: [
    { key: 'clock_in', label: 'Clock in', detail: 'When you start work.' },
    { key: 'standup', label: 'Standup with BaseLattice', detail: 'What you did yesterday, what you will do today, anything blocking you.' },
    { key: 'lunch', label: 'Lunch (1 hour, from 13:00)', detail: 'Clock out for lunch and back in when you return. Step away from the screen: eat, walk, rest your eyes.' },
    { key: 'eod', label: 'End-of-day note to BaseLattice', detail: 'What you did and what you learned today. Due by 16:30.' },
    { key: 'clock_out', label: 'Clock out', detail: 'When you finish.' },
  ],
};

const f = (key, label, kind = 'text', extra = {}) => ({ key, label, kind, ...extra });

/* Who gives the internship (20 Dec 2026). BaseLattice is not yet a registered company, so the
   internship letter and the certificate are given, and the stipend is paid, by the founder
   personally. Every document says so plainly: nothing may present BaseLattice as a registered
   company or the internship as a job. Change this when the company is registered. */
export const ISSUER = {
  name: 'Meshal', title: 'Founder, BaseLattice', contact: 'hello@baselattice.com', payWithinDays: 7,
  status: 'BaseLattice is not yet a registered company.',
};
/* The internship terms the student reads and accepts at setup (the version is stored with the
   acceptance). Plain words; they explain, they do not take away anyone's rights. */
export const TERMS_VERSION = '2026-12-20';
export const termsFor = (hourly = 'the hourly rate in your letter') => [
  'This is an internship for learning. It is not a job, and it does not make you anyone’s employee.',
  `${ISSUER.status} This letter is given, and your stipend is paid, by ${ISSUER.name}, its founder, personally.`,
  `Your stipend is paid only for the hours you clock in the students portal, inside 10:00–13:00 and 14:00–17:00 (your local time), at ${hourly}. It is paid within ${ISSUER.payWithinDays} days after the internship ends, to the bank account you give. The total in your letter is an estimate, not a fixed amount.`,
  'There is no promise of a job, a longer internship or more pay after the internship.',
  'Either of us can end the internship at any time by email. You are paid for the hours you clocked up to that day.',
  'What you make during the internship (bug reports, notes, content, code, ideas and suggestions) belongs to BaseLattice and may be used freely.',
  'Keep anything you see that is not public (the product before release, test businesses, our plans) to yourself, during and after the internship.',
  'We keep your name, email, dates, attendance, chats with BaseLattice and your work, only to run the programme, pay you and write your certificate. Ask us and we delete them once any payment is settled.',
  `If something is not right, email ${ISSUER.contact} first. We reply within 7 days and will work it out with you.`,
  'Your certificate states only the dates and hours you actually clocked.',
];

/* Suggestions (20 Dec 2026): every student, whatever their area, can suggest an idea for
   BaseLattice or the programme: a title, which part it is for, and a description they can type or
   speak (English or Malayalam, voice typing in the browser). Malayalam is translated into English
   for the team when it is saved. Drawn with the same form and list as the area's log. */
export const SUGGESTIONS = {
  kind: 'suggestion', label: 'Suggestions', one: 'suggestion', add: 'Add a suggestion',
  fields: [
    f('title', 'Title', 'text', { required: true, max: 160 }),
    f('part', 'Which part', 'choice', { required: true, choices: { students: 'Students portal', pilot: 'Pilot app', website: 'Website', admin: 'Admin', mobile: 'Mobile app' } }),
    f('detail', 'Description', 'long', { required: true, max: 3000, voice: true }),
  ],
  statuses: { new: 'New', planned: 'Planned', done: 'Done', not_now: 'Not now' },
};
/* Ask Rodo (20 Dec 2026): the student asks Rodo anything about their work, BaseLattice or what they
   are learning, in their own chats. Each student has an AI budget in US dollars (the admin sets it;
   budgetUsd by default), counted from the real cost of every answer. When it is used up, Ask Rodo
   stops (standups, notes and video check-ins go on). One answer may go a few cents over the budget. */
export const ASK = { budgetUsd: 5, maxBudgetUsd: 50, turns: 30, history: 15, chats: 30 };
/* Rodo's replies for one student in a day (standups, notes, video check-ins and test marking), whatever
   the budget: a guard against a runaway loop. */
export const AI_PER_DAY = 80;

export const TRACKS = {
  qa: {
    key: 'qa', label: 'QA', name: 'Software QA · check the whole product',
    /* Titles match open internship listings (Dec 2026), so the certificate reads as a standard role. */
    role: 'Software QA Intern', day_rate_inr: 1500,
    skills: ['Manual testing of a web product and an AI assistant, end to end', 'Writing clear, repeatable bug reports', 'Checking AI answers for accuracy, gaps and made-up facts', 'Cross-browser and edge-case testing', 'Working in daily standups with an AI teammate'],
    purpose: 'Check all of BaseLattice the way a real business owner would use it: the website, the sign-up and interview with BaseLattice, the plan BaseLattice writes, the workspace and this portal. Find what breaks, confuses or gives a wrong answer, and report each bug clearly enough that a developer can repeat it.',
    outcome: 'By day 4: your own test business onboarded with its modules switched on, at least 15 clear bug reports, your top 5 ranked, and two business briefs checked module by module (made, partly made or missing). By Friday: every bug re-tested and your test report with your top 10.',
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
        f('evidence', 'Recording or other link', 'text', { max: 500 }),
      ],
      statuses: { new: 'New', confirmed: 'Confirmed', fixed: 'Fixed', wont_fix: 'Won’t fix', duplicate: 'Duplicate' },
    },
  },
  content: {
    key: 'content', label: 'Content', name: 'AI content · find the tools, make the reels',
    role: 'AI Content Creator Intern', day_rate_inr: 1200,
    skills: ['Researching and comparing generative AI tools for video, images, voice and captions', 'Testing tools side by side against one brief', 'Studying short-form videos: hooks, format and why they work', 'Writing reel scripts and making a finished reel with AI tools', 'Working in daily standups with an AI teammate'],
    purpose: 'Find the AI tools that can make our digital content (video, images, voice, captions, editing), test the best ones against the same brief, and learn from reels that work. Then make content for BaseLattice with the tools that win. Free plans only: never pay, never enter a card.',
    outcome: 'By Friday: 15 AI tools mapped with price and free plan, the top 5 tested side by side, 20 reels studied, 3 reel scripts, 1 finished reel draft and a tool recommendation.',
    log: {
      /* kind stays 'reel' (stored on every entry); the log now holds tools as well as reels. */
      kind: 'reel', label: 'Research notes', one: 'research note', add: 'Add a tool or reel',
      fields: [
        f('type', 'What is it', 'choice', { choices: { tool: 'An AI tool', reel: 'A reel or post' }, max: 10 }),
        f('link', 'Link (the tool’s site or the reel)', 'text', { required: true, max: 500 }),
        f('account', 'Tool name, or the account that posted', 'text', { max: 120 }),
        f('tool', 'For a reel: which AI tool made it (and how you know)', 'text', { max: 300 }),
        f('what', 'What it makes, or what they created', 'long', { required: true, max: 1500 }),
        f('price', 'For a tool: price, free plan and limits', 'text', { max: 300 }),
        f('test', 'For a tool: what you made with it, and a score 1–5 (quality, speed, ease)', 'long', { max: 1500 }),
        f('hook', 'For a reel: the hook (first 3 seconds)', 'long', { max: 800 }),
        f('why', 'Why it works (or does not)', 'long', { max: 1500 }),
        f('idea', 'What we could make from it', 'long', { max: 1500 }),
        f('views', 'For a reel: views or likes (rough)', 'text', { max: 60 }),
      ],
      statuses: { new: 'New', shortlisted: 'Shortlisted', used: 'Used for a post', skip: 'Skip' },
    },
  },
  tech: {
    key: 'tech', label: 'Tech', name: 'Software engineering',
    role: 'Software Engineer Intern', day_rate_inr: 2000,
    skills: ['Reading and changing a Node.js codebase', 'How an AI assistant is built into a real product', 'Fixing a reported bug and proving it with an automated test', 'Git branches and a safe path from laptop to test to live', 'Working in daily standups with an AI teammate'],
    purpose: 'Learn how BaseLattice is built (the apps, the data, how BaseLattice uses AI, how a change goes from a laptop to test to live), then fix real bugs the QA intern reports. Every change comes with a passing test and a short note.',
    outcome: 'By Friday: the app running on your computer, setup notes that fill the gaps you hit, one request traced through the code, one QA bug fixed with a test, and one new test added.',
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
  /* Paid marketing (24 Dec 2026): a free course, not an internship (course: true). The learner gets
     one email with their link, watches the 13 course videos (baselattice-videos/video-05) and takes a
     test after each one (students-quizzes.js). No dates, letter, tasks, log or stipend: see COURSE.
     The log below is never shown; it is here so code that reads every area's log keeps working. */
  marketing: {
    key: 'marketing', label: 'Paid marketing', name: 'Paid marketing · performance marketing for e-commerce', course: true,
    role: 'Paid marketing course', day_rate_inr: 0,
    skills: ['Reading ad reports: impressions, reach, frequency, clicks and conversion', 'Order economics: AOV, contribution, ROAS and cost per order', 'Finding wasted spend and testing a change against a control', 'Writing and presenting a one-page weekly report', 'Comparing competitors fairly', 'Discovery with a business: access, reports and weak points', 'From request to report: the decision behind it, the right questions, a deadline kept'],
    purpose: 'Learn paid marketing for an online shop from zero: read every number in an ad report, turn it into the money the business keeps, find wasted spend, then report and present it so the business can decide. Explained in Malayalam, with every business and technical term in English.',
    outcome: 'Watch the 13 videos and pass the test after each one (8 out of 10). Pass all 13 to get your course certificate.',
    log: { kind: 'note', label: 'Notes', one: 'note', add: 'Add a note', fields: [f('title', 'Title', 'text', { required: true, max: 160 }), f('details', 'Note', 'long', { required: true, max: 5000 })], statuses: { new: 'New', reviewed: 'Reviewed' } },
  },
  /* Under the hood (25 Dec 2026): a private course that is only watched (watch: true). No tests,
     assignments, chat with Rodo, Today at work, reminders or certificate, and every video is open
     from the start, in any order. Its files are private (students-videos.js, private: true): the
     portal and the iPhone app get links that work for one hour (students-media.js). notes: what the
     learner reads on how it works, in place of COURSE.notes. */
  hood: {
    key: 'hood', label: 'Under the hood', name: 'Under the hood · how BaseLattice works inside', course: true, watch: true,
    role: 'Private course', day_rate_inr: 0, skills: [],
    purpose: 'How BaseLattice works inside, in videos: the whole system, one request, the database and how BaseLattice uses Claude. Watch at your own pace, in any order.',
    outcome: 'Watch the videos. There are no tests.',
    notes: [
      'This course is only for watching. There are no tests, tasks or certificate.',
      'Every video is open. Watch them in any order, as often as you like.',
      'The videos are private. Each link works for one hour, and only after you sign in.',
    ],
    log: { kind: 'note', label: 'Notes', one: 'note', add: 'Add a note', fields: [f('title', 'Title', 'text', { required: true, max: 160 }), f('details', 'Note', 'long', { required: true, max: 5000 })], statuses: { new: 'New', reviewed: 'Reviewed' } },
  },
};
export const TRACK_KEYS = Object.keys(TRACKS);

/* The free course (24 Dec 2026, Paid marketing). A course learner (student.mode = 'course') gets only
   an email with their link: no dates, internship letter, tasks, log, Ask Rodo or stipend. They watch
   the area's videos (students-videos.js COURSES) as often as they like. After each video a test:
   5 questions (1 mark each) and one written answer (5 marks, one for each criterion, marked by Rodo).
   pass of total opens the next video; every test passed gives the course certificate. A test can be
   taken triesPerDay times a day for each video (each written answer is one AI call). work: the
   assignments (students-assignments.js), real work marked by Rodo out of 10 (5 parts, markEach marks
   each), pass marks it done; they are practice and the certificate does not wait for them. notes: what
   the learner reads when they set up (plain words, the privacy line included). */
export const COURSE = {
  pass: 8, total: 10, mcqMark: 1, writtenMarks: 5, triesPerDay: 3, minWords: 20,
  work: { pass: 8, total: 10, markEach: 2, triesPerDay: 3 },
  // First in the notes for a learner who starts with the chat with Rodo (students-interview.js).
  chatNote: 'First, a short chat with BaseLattice about your work: what goes well and what feels hard, so the course can focus on what you need. Meshal and the team read it. Then video 1 opens.',
  notes: [
    'This is a free course. It costs you nothing, and it is not an internship or a job, so there is no stipend.',
    'Watch the videos in order, as often as you like. After each one, take a short test: 5 questions and one written answer. 8 out of 10 passes and opens the next video.',
    'Videos 2A, 2B and 2C are about cross-selling, with real work examples. 2A opens when you have watched video 2, and the next opens when you pass the test before it. Video 3 opens when you have passed the tests of video 2 and of 2A, 2B and 2C.',
    'BaseLattice, our AI teammate, marks your written answer. Not passed yet? Watch the video again or let BaseLattice explain in Malayalam, then try again. You can take each test 3 times a day.',
    'Pass every test and you get a course certificate with a number anyone can check.',
    'There are also 5 assignments: real work for your job, such as the weekly report. Each opens after its video’s test. BaseLattice marks them out of 10 too, and 8 marks it done. They are practice: the certificate needs the tests only.',
    `${ISSUER.status} The certificate is given by ${ISSUER.name}, its founder, personally.`,
    `We keep your name, email, the videos you watched, your chat with BaseLattice, your test answers and your assignments, only to run the course and write your certificate. Ask us at ${ISSUER.contact} and we delete them.`,
  ],
};

/* Internship pay: each area has a rate for a full 8-hour day, in Indian rupees. The hourly rate is
   that divided by 8. The offer letter estimates the total from the student's own dates and daily
   hours (working days, Monday to Friday, less lunch); the final amount follows the hours clocked
   in the portal. */
export const PAY = { currency: 'INR', fullDayHours: 8 };

/* A student's own pay, set by the admin: their country (ISO code) and an hourly rate in that
   country's currency, kept on the student row as pay = { country, currency, hourly_rate, set_at }.
   With no pay set, the area's INR rate above is used. locale = how amounts are written. */
export const PAY_COUNTRIES = {
  IN: { name: 'India', currency: 'INR', locale: 'en-IN', tz: 'Asia/Kolkata' },
  AE: { name: 'United Arab Emirates', currency: 'AED', locale: 'en-AE', tz: 'Asia/Dubai' },
  GB: { name: 'United Kingdom', currency: 'GBP', locale: 'en-GB', tz: 'Europe/London' },
  US: { name: 'United States', currency: 'USD', locale: 'en-US', tz: 'America/New_York' },
  SA: { name: 'Saudi Arabia', currency: 'SAR', locale: 'en-SA', tz: 'Asia/Riyadh' },
  PK: { name: 'Pakistan', currency: 'PKR', locale: 'en-PK', tz: 'Asia/Karachi' },
  PH: { name: 'Philippines', currency: 'PHP', locale: 'en-PH', tz: 'Asia/Manila' },
  EG: { name: 'Egypt', currency: 'EGP', locale: 'en-EG', tz: 'Africa/Cairo' },
};
/* How a stipend payment was made (the receipt says it). */
export const PAY_METHODS = { bank: 'Bank transfer', upi: 'UPI', cash: 'Cash', other: 'Other' };
export const CURRENCY_LOCALE = Object.fromEntries(Object.values(PAY_COUNTRIES).map(c => [c.currency, c.locale]));

/* Week one, day by day (1 = Monday). Planned for someone who knows nothing yet: the mornings of
   days 1–3 are the core videos and the area's own training video, the afternoons are real work with a
   clear "Done when". The areas feed each other: QA's bugs are Tech's fixes, and Content tests its
   reels on the QA and Tech interns. When a student finishes everything planned, Rodo gives the next
   task from NEXT_TASKS (POST /api/student/tasks/next), so nobody waits for the team. */
const ONBOARDING = {
  qa: 'Test BaseLattice like a professional (your QA training)', content: 'Research AI content tools like a professional (your content training)', tech: 'Your first week as a software engineer (your tech training)',
};
const videosDay = track => [
  { day: 1, title: `Watch video 1, then “${ONBOARDING[track]}”, then videos 2–4`, detail: 'The company, your own job, BaseLattice, AI’s story and attention. After each video, tell BaseLattice what you understood (the next one opens after that).' },
  { day: 2, title: 'Watch onboarding videos 5–8', detail: 'How AI really works: the maths, tokens, what an AI model is, and text AI. Tell BaseLattice what you understood after each.' },
  { day: 3, title: 'Watch onboarding videos 9–12', detail: 'How AI makes pictures, video, music and speech. The same big ideas, used in different ways.' },
];
/* QA, days 1–4 (Dec 2026): videos and a business of their own, a free testing day, then a new
   business brief each day. Day 5 (QA_FRIDAY, 20 Dec 2026): the wrap-up, re-test, one last full run,
   the test report with a top 10, and suggestions. Each task has a time block (at) inside the 10:00–17:00 day, with lunch
   13:00–14:00 kept free. A test business is made with "Get my onboarding link" on the Today page
   (POST /api/student/businesses), so no one waits for the team. */
const LINK = 'On the Today page, under Test businesses, type the business name and press "Get my onboarding link". The link opens the same sign-up a real owner gets.';
const BUG_RULE = 'Report every problem as a bug as soon as you see it: broken, slow, confusing, or a wrong or made-up answer from BaseLattice.';
const brief = ({ name, about, owner, pains, modules }) => `You are ${owner}, the owner of ${name}. ${about}\nWhat goes wrong today: ${pains}\nAsk BaseLattice for these modules:\n${modules.map((m, i) => `${i + 1}. ${m}`).join('\n')}`;
const BRIEF_A = {
  name: 'Al Noor Fresh Produce', owner: 'Karim',
  about: 'A wholesale fruit and vegetable supplier in Sharjah: 12 staff, 3 delivery vans, about 60 restaurants and grocery shops as customers, most of them paying on 30 days credit. Karim buys every morning at the Dubai market, and the stock spoils in 3 to 5 days.',
  pains: 'customers pay late and nobody knows who owes what, drivers miss deliveries, and too much stock is thrown away.',
  modules: ['Customers and credit: each customer’s credit limit, payment terms, what they owe and how late they are.', 'Orders and deliveries: each order, its customer, the van and driver, and whether it was delivered and when.', 'Stock and waste: what came in today, what is left, and what was thrown away and what it cost.'],
};
const BRIEF_B = {
  name: 'Sparkle Home Cleaning', owner: 'Priya',
  about: 'A home cleaning company in Dubai: 25 cleaners in teams of two, about 40 jobs a day in flats and villas, priced by the size of the home and extras (oven, windows, balcony). No stock to speak of: the business is people and time.',
  pains: 'jobs are double-booked, teams arrive late or at the wrong address, quotes are written on WhatsApp and forgotten, and nobody knows each cleaner’s hours at the end of the month.',
  modules: ['Bookings: client, address, date and time, which team, and done or not.', 'Staff and shifts: each cleaner, their team, their working days and hours worked.', 'Quotes: a price from the home size and extras, sent, accepted or not, and turned into a booking.'],
};
const briefDay = (day, b, compare) => [
  { day, at: '10:15–10:45', title: `Read today’s brief: ${b.name}`, detail: `${brief(b)}\n\nBefore you start, write down for each module what you expect to see (the fields, the lists, the buttons). Keep it in a Google Doc. Done when: your expectations are written for all 3 modules.` },
  { day, at: '10:45–13:00', title: `Onboard as ${b.name} and ask for the 3 modules`, detail: `${LINK} Name it "${b.name}". In the interview, be ${b.owner}: describe the business and what goes wrong in your own words, with real-sounding numbers, and ask clearly for the 3 modules. Done when: your workspace is open and BaseLattice’s modules are under Modules.` },
  { day, at: '14:00–15:30', title: 'Check each module against the brief', detail: `For each of the 3 modules: did BaseLattice make it? Does it have what ${b.owner} needs? Add 5 real-looking records and try every button. Anything missing or wrong is a bug; so is anything BaseLattice built or said that ${b.owner} never asked for. Done when: in your Google Doc each module is marked made, partly made or missing, with the bug titles next to it.` },
  { day, at: '15:30–16:30', title: `Run a busy day as ${b.owner}`, detail: `${b.name === BRIEF_A.name ? 'A customer pays half of what they owe, a delivery fails, 20 kg of tomatoes go bad.' : 'A client moves a booking to tomorrow, a cleaner is off sick, a quote is accepted.'} Record each one in the modules, then ask BaseLattice in the chat about it (for example: who owes the most? what changed today?). Check every answer against your own records; a wrong answer is a bug, at least Medium.${compare ? ' In your end-of-day note, say which business BaseLattice served better, yesterday’s or today’s, and why.' : ''}` },
];
/* QA's last day: the same tasks also go onto the last day of QA students invited before it existed. */
export const QA_FRIDAY = [
  { at: '10:15–12:00', title: 'Re-test every bug you reported', detail: 'Go through your Bugs page from the first bug to the last. For each one, follow its steps again. Still there? Add what you saw today to the bug. Gone? Say so in the bug. Read the notes from the team on your bugs as well. Done when: every bug is re-tested today.' },
  { at: '12:00–13:00', title: 'One last full run, start to finish', detail: `${LINK} Pick any business and go from the sign-up to the workspace without stopping to explore. Write each step down in order in your Google Doc (start one if you have none): this is the test map the next students start from. ${BUG_RULE} Done when: your step list is in the doc.` },
  { at: '14:00–15:30', title: 'Write your test report', detail: 'In your Google Doc: what you tested this week (the parts and the businesses), your top 10 bugs worst first (the title and why it hurts a real owner), 3 things that work well, and what you would test next week. Share the link to the doc in your end-of-day note. Done when: the report is shared.' },
  { at: '15:30–16:30', title: 'Suggestions and your last note of the week', detail: 'Add at least 2 ideas on the Suggestions page: what would make BaseLattice or this programme better. Then read your intention for the week on the Week plan: did you do what you set out to do? Say so in your end-of-day note. Done when: 2 suggestions and your last end-of-day note are sent.' },
];
export const WEEK_ONE = {
  qa: [
    { day: 1, at: '10:15–13:00', title: 'Watch all the onboarding videos', detail: 'Start with video 1 and your QA training, then the rest in order. After each one, tell BaseLattice what you understood; the next video opens after that. While you watch, write down 5 things BaseLattice promises an owner: you will check them this afternoon. Done when: every video is ticked in Onboarding.' },
    { day: 1, at: '14:00–14:15', title: 'Get your first onboarding link', detail: `${LINK} Done when: the sign-up page opens.` },
    { day: 1, at: '14:15–15:15', title: 'Onboard as a business you know', detail: 'Choose a real kind of business you know well (a family shop, a café you visit, a tailor, a pharmacy) and answer BaseLattice’s interview as its owner, with real-sounding numbers. Use a made-up owner name; never use anyone else’s real details. Done when: the interview is finished and your workspace is open.' },
    { day: 1, at: '15:15–16:15', title: 'Create your modules', detail: 'Your workspace opens with the modules BaseLattice made from your interview. Open Modules and check each one. Then ask BaseLattice in the chat for one more module the business needs. Add 3 real-looking records to each module. Check the 5 promises you wrote down this morning: kept or not? Done when: at least 2 modules have records.' },
    { day: 1, at: '16:15–16:30', title: 'Tidy today’s bugs', detail: `${BUG_RULE} Before your end-of-day note, read each bug again: clear steps, what you expected, what happened, how bad it is. Done when: at least 5 bugs in your log.` },
    { day: 2, at: '10:15–13:00', title: 'Free testing: choose what to break', detail: `Today you decide what to test. Ideas: sign up as a very different business (a gym, a garage, a clinic); give BaseLattice vague, contradicting or very long answers; try emoji, Arabic, the back button, two tabs at once, a slow network (Chrome DevTools → Network → Slow 4G); the Tasks and Team pages; this portal; the iPhone app if you have one. Get a new onboarding link whenever you need one. ${BUG_RULE}` },
    { day: 2, at: '14:00–15:45', title: 'Go deep where you found the most', detail: 'Take the part with the most problems this morning and test all of it: every button, every field, every message, every way in and out. Done when: every bug you reported has steps a developer can repeat.' },
    { day: 2, at: '15:45–16:30', title: 'Re-check day 1 and rank your top 5', detail: 'Repeat each bug from day 1: still there? Update it. Then list the 5 bugs that would hurt a real owner most, worst first, in your end-of-day note. Done when: at least 15 bugs in your log in total.' },
    ...briefDay(3, BRIEF_A, false),
    ...briefDay(4, BRIEF_B, true),
    ...QA_FRIDAY.map(t => ({ day: 5, ...t })),
  ],
  content: [
    ...videosDay('content'),
    { day: 1, title: 'Say what we sell in one paragraph', detail: 'Go through baselattice.com and /start as a café owner would (name it "TEST – …"). Then write who BaseLattice is for and what it does for them, in words a café owner would use. Put it in your end-of-day note.' },
    { day: 1, title: 'Map the AI content toolbox: 15 tools', detail: 'Find 15 AI tools across five jobs: video, images, voice, script and captions, editing. Add each as a research note (type: An AI tool) with its price and free plan. Done when: 15 tools, at least 2 for each job.' },
    { day: 2, title: 'Read “AI video APIs for digital marketing”', detail: 'Under Reading. It is how we made BaseLattice reels before and what they cost. Write down the 3 rules you will use.' },
    { day: 2, title: 'Study 10 reels that work', detail: 'Small-business, AI and startup reels with strong views. Add each as a research note (type: A reel): the tool, what they made and the hook. Done when: 10 reels.' },
    { day: 3, title: 'Test your top 5 tools on one brief', detail: 'Same brief for all five: "BeanBox Café: oat milk is back, 10 seconds, for Instagram". Make one clip or image with each (free plans only, never pay or enter a card). Score each 1–5 for quality, speed and ease in its research note.' },
    { day: 4, title: 'Study 10 more reels and pick the 5 best hooks', detail: 'Mark the 5 strongest as Shortlisted. Done when: 20 reels in your notes and 5 shortlisted.' },
    { day: 4, title: 'Write 3 reel scripts for BaseLattice', detail: 'Each: the hook (first 3 seconds), the shots, the caption and which tool makes it. Show them to the QA and Tech interns: which would they stop scrolling for? Note what they said.' },
    { day: 5, title: 'Make one finished reel draft', detail: '15–30 seconds, from your best script, with your best tool. Share the link in your end-of-day note.' },
    { day: 5, title: 'Write your tool recommendation', detail: 'The 3 tools we should use, what each costs a month, and what each is best at. In your end-of-day note.' },
  ],
  tech: [
    ...videosDay('tech'),
    { day: 1, title: 'Get set up: GitHub, Node and the code', detail: 'Make a GitHub account and send the username to your mentor for access. Install Node.js 20 or newer and Git. Clone the repository. Done when: the code is on your computer.' },
    { day: 1, title: 'Watch tech lessons 1–3', detail: 'The technical map, Git and the code, and one request from the screen to saved data. They are in Onboarding after the core videos.' },
    { day: 2, title: 'Run the app on your computer', detail: 'npm install, then npm test, then npm run dev:pilot. Write a tech note with every step that was unclear or failed, and how you got past it. Done when: tests pass and the pilot opens in your browser.' },
    { day: 2, title: 'Watch tech lessons 4–6', detail: 'How BaseLattice knows a business, how a suggestion becomes a saved change, and how BaseLattice builds a module.' },
    { day: 3, title: 'Follow one request through the code', detail: 'Pick one button in the app and find the code behind it, from the page to the server to the database. Write it up as a tech note with the file names and line numbers.' },
    { day: 3, title: 'Watch tech lessons 7–8', detail: 'Data, memory, AI and cost; run the project and debug one flow.' },
    { day: 4, title: 'Fix one bug the QA intern reported', detail: 'Choose a Low or Medium bug with your mentor. Repeat it on your computer, fix it on a branch, run npm test. Write a tech note: the cause, the fix, how you checked it. Never deploy or push to main.' },
    { day: 4, title: 'Watch tech lessons 9–10', detail: 'Hosting and the release path; making a useful first contribution.' },
    { day: 5, title: 'Add one automated test', detail: 'Find a flow that no test covers (look in the test folder), add a test for it, and make sure npm test passes.' },
    { day: 5, title: 'Write up the week and your questions', detail: 'Your tech notes, what you would fix next, and questions for week two, in your end-of-day note.' },
  ],
  marketing: [], // the free course: no tasks
  hood: [], // a course to watch: no tasks
};

/* After week one: Rodo hands these out one at a time, in order, when a student has ticked every task
   planned up to today. Each key is stored on the task (plan_key), so a task is never given twice. */
export const NEXT_TASKS = {
  qa: [
    { key: 'qa-brief-garage', title: 'New business: Corner Garage', detail: `${brief({ name: 'Corner Garage', owner: 'Faisal', about: 'A car repair garage with 6 mechanics and 4 bays, about 15 cars a day, parts bought from 3 suppliers.', pains: 'cars wait because a part was never ordered, customers call to ask if their car is ready, and nobody reminds them about their next service.', modules: ['Job cards: the car, the work, the mechanic, the parts used, and ready or not.', 'Parts stock: what is on the shelf, what is low, and what is on order from which supplier.', 'Service reminders: each customer’s car and when its next service is due.'] })}\n\n${LINK} Then do what you did on day 3: expectations first, onboard, check each module, run a busy day.` },
    { key: 'qa-retest', title: 'Re-test every bug marked Fixed', detail: 'Repeat its steps. Still broken? Say so in the bug and set it back. Done when: every Fixed bug is checked.' },
    { key: 'qa-brief-print', title: 'New business: Inkline Printing', detail: `${brief({ name: 'Inkline Printing', owner: 'Sara', about: 'A print shop making business cards, banners and menus for about 200 companies, with 2 designers and 3 machines.', pains: 'customers approve the wrong proof, paper runs out mid-job, and big companies pay 60 days late.', modules: ['Print orders and proofs: each job, its proof, approved or not, and its due date.', 'Paper and ink stock: what is left and what to reorder.', 'Company clients and credit: each company, its credit limit and what it owes.'] })}\n\n${LINK} Same steps as day 3.` },
    { key: 'qa-ai-set', title: 'Build a set of 20 tricky owner answers', detail: 'Answers that could confuse BaseLattice: vague, contradicting, very long, in another language, with typos. Try each in an interview and note how BaseLattice copes.' },
    { key: 'qa-brief-events', title: 'New business: Desert Moon Events', detail: `${brief({ name: 'Desert Moon Events', owner: 'Omar', about: 'An events company running weddings and company dinners, about 8 events a month, working with caterers, florists and sound suppliers.', pains: 'clients pay a deposit and the rest is forgotten, supplier quotes are lost in email, and two events once booked the same venue.', modules: ['Events and bookings: each event, its date, venue, client and status.', 'Supplier quotes: each supplier’s quote per event, and which one was chosen.', 'Payments in parts: deposit, second payment and final payment for each event, and what is still due.'] })}\n\n${LINK} Same steps as day 3.` },
    { key: 'qa-app', title: 'Test the iPhone app (if you have an iPhone)', detail: 'Sign in to one of your test businesses. Compare each screen with the web. If you have no iPhone, test the website on the smallest phone you can find.' },
    { key: 'qa-brief-gym', title: 'New business: FitHub Gym', detail: `${brief({ name: 'FitHub Gym', owner: 'Lina', about: 'A neighbourhood gym with 400 members, 6 trainers and 30 classes a week.', pains: 'memberships run out and nobody calls the member, classes are overbooked, and trainers argue about their commission.', modules: ['Memberships and renewals: each member, their plan, and when it ends.', 'Class timetable and attendance: each class, its trainer, who booked and who came.', 'Trainer commission: personal-training sessions per trainer and what they earned this month.'] })}\n\n${LINK} Same steps as day 3.` },
    { key: 'qa-access', title: 'Keyboard and readability check', detail: 'Use the website and sign-up with the keyboard only (Tab, Enter). Zoom to 200%. Report anything you cannot reach or read.' },
    { key: 'qa-regress', title: 'Turn what you tested into a regression list', detail: 'The 25 checks that must pass before every release, each with the expected result.' },
  ],
  content: [
    { key: 'ct-reel2', title: 'Make reel draft 2 from your next-best script', detail: 'Use what the team said about reel 1. Share the link in your end-of-day note.' },
    { key: 'ct-carousel', title: 'Make a 5-slide Instagram carousel', detail: '"5 things a café owner forgets every week" (and how BaseLattice remembers). AI images allowed; text short and plain.' },
    { key: 'ct-costs', title: 'Work out the cost of one reel a day', detail: 'With your top 3 tools: cost per reel and per month for 30 reels, and where the free plan stops.' },
    { key: 'ct-calendar', title: 'Plan two weeks of posts', detail: 'Ten posts: the hook, the format (reel or carousel) and the tool for each.' },
    { key: 'ct-competitors', title: 'Study 5 AI-for-small-business brands', detail: 'What they post, how often, which posts get the most views. One research note each.' },
    { key: 'ct-voice', title: 'Test 3 AI voice tools for BaseLattice', detail: 'Same 2 lines in each. Which voice suits a calm, friendly bunny? Score them.' },
  ],
  tech: [
    { key: 'tc-bug2', title: 'Fix a second QA bug', detail: 'This time a Medium or High one. Same steps: repeat it, fix it on a branch, add or update a test, write the note.' },
    { key: 'tc-readme', title: 'Improve the setup guide', detail: 'Turn your day-2 setup note into a clear change to the README, so the next intern gets set up in an hour.' },
    { key: 'tc-test2', title: 'Add a test for the students portal', detail: 'Pick one thing in this portal that no test covers (look in test/students.test.js) and cover it.' },
    { key: 'tc-review', title: 'Review a change', detail: 'Ask your mentor for a recent change. Read it, and write what it does, one risk you see and one question.' },
    { key: 'tc-perf', title: 'Measure one slow page', detail: 'Use Chrome DevTools → Performance on the slowest page you found. Write what takes the time and one idea to make it faster.' },
    { key: 'tc-small', title: 'Make one small improvement from the QA list', detail: 'A Low bug or a wording fix. Branch, test, note.' },
  ],
  marketing: [],
  hood: [],
};

/* Onboarding video files. Default: the students media folder in the pages bucket
   (scripts/upload-student-videos.mjs). The admin can point it elsewhere (setting students_media). */
export const STUDENT_MEDIA = '/students-media/core-videos/';
