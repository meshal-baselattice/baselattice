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
    key: 'qa', label: 'QA', name: 'Software QA · check the whole product',
    /* Titles match open internship listings (Dec 2026), so the certificate reads as a standard role. */
    role: 'Software QA Intern', day_rate_inr: 1500,
    skills: ['Manual testing of a web product and an AI assistant, end to end', 'Writing clear, repeatable bug reports', 'Checking AI answers for accuracy, gaps and made-up facts', 'Cross-browser and edge-case testing', 'Working in daily standups with an AI teammate'],
    purpose: 'Check all of BaseLattice the way a real business owner would use it: the website, the sign-up and interview with Rodo, the plan Rodo writes, the workspace and this portal. Find what breaks, confuses or gives a wrong answer, and report each bug clearly enough that a developer can repeat it.',
    outcome: 'By Friday: a test checklist covering every page, at least 15 clear bug reports, Rodo’s answers checked for two businesses, and your top 10 bugs ranked.',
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
        f('evidence', 'Screenshot or recording link', 'text', { max: 500 }),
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
    purpose: 'Learn how BaseLattice is built (the apps, the data, how Rodo uses AI, how a change goes from a laptop to test to live), then fix real bugs the QA intern reports. Every change comes with a passing test and a short note.',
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

/* Week one, day by day (1 = Monday). Planned for someone who knows nothing yet: the mornings of
   days 1–3 are the core videos and the area's own training video, the afternoons are real work with a
   clear "Done when". The areas feed each other: QA's bugs are Tech's fixes, and Content tests its
   reels on the QA and Tech interns. When a student finishes everything planned, Rodo gives the next
   task from NEXT_TASKS (POST /api/student/tasks/next), so nobody waits for the team. */
const ONBOARDING = {
  qa: 'Test BaseLattice like a professional (your QA training)', content: 'Research AI content tools like a professional (your content training)', tech: 'Your first week as a software engineer (your tech training)',
};
const videosDay = track => [
  { day: 1, title: `Watch video 1, then “${ONBOARDING[track]}”, then videos 2–4`, detail: 'The company, your own job, Rodo, who we serve and how Rodo helps. After each video, tell Rodo what you understood (the next one opens after that).' },
  { day: 2, title: 'Watch onboarding videos 5–7', detail: 'The Rodo journey: onboarding, expert Rodo, and living with Rodo. Tell Rodo what you understood after each.' },
  { day: 3, title: 'Watch onboarding videos 8–10', detail: 'Business basics: P&L, cash flow and growth numbers. The businesses we serve live by these.' },
];
export const WEEK_ONE = {
  qa: [
    ...videosDay('qa'),
    { day: 1, title: 'Write the test checklist', detail: 'Open every page of baselattice.com, the sign-up at /start and this portal. In a Google Sheet, list each page and each thing you can do on it (one row each). Done when: at least 40 rows. Put the link in your end-of-day note.' },
    { day: 1, title: 'Check the website, page by page', detail: 'Click every link and button on baselattice.com in Chrome on a computer. Report anything broken, slow or confusing as a bug. Done when: every website row in your checklist is ticked.' },
    { day: 2, title: 'Sign up as a pretend café and finish the interview with Rodo', detail: 'Start the business name with "TEST –" (for example "TEST – BeanBox Café") so the team can tell it apart. Answer as the owner would, with real-sounding numbers. Never use your own or anyone’s real personal details. Done when: the interview is finished and every bug or confusing moment is reported.' },
    { day: 3, title: 'Check Rodo’s answers against what you said', detail: 'Read the plan Rodo wrote. Mark each point: right, wrong, missing, or made up (Rodo said something you never told it). Report each wrong or made-up point as a bug, severity at least Medium.' },
    { day: 3, title: 'Do it again as a service business', detail: 'Sign up as "TEST – Fade Room barbers" (bookings and staff, no stock). Do the questions fit a service? Report what does not.' },
    { day: 4, title: 'Use the workspace for a full day of business, and try to break it', detail: 'Add orders, customers and stock. Then: empty fields, very long text, emoji, Arabic text, the back button, two tabs at once, a slow network (Chrome DevTools → Network → Slow 4G). Done when: every workspace row in your checklist is ticked.' },
    { day: 4, title: 'Test this portal', detail: 'Clock in and out, standup, videos, tasks, your log. Anything wrong here is a bug too.' },
    { day: 5, title: 'Repeat the main path on Safari and on a phone', detail: 'Website and sign-up on Safari and on a phone (the portal itself is computer only). Then re-check every bug you reported this week: still there? Update it.' },
    { day: 5, title: 'Rank your top 10 bugs', detail: 'The 10 that hurt a real owner most, worst first, one line each on why. Put them in your end-of-day note.' },
  ],
  content: [
    ...videosDay('content'),
    { day: 1, title: 'Say what we sell in one paragraph', detail: 'Go through baselattice.com and /start as a café owner would (name it "TEST – …"). Then write who BaseLattice is for and what it does for them, in words a café owner would use. Put it in your end-of-day note.' },
    { day: 1, title: 'Map the AI content toolbox: 15 tools', detail: 'Find 15 AI tools across five jobs: video, images, voice, script and captions, editing. Add each as a research note (type: An AI tool) with its price and free plan. Done when: 15 tools, at least 2 for each job.' },
    { day: 2, title: 'Read “AI video APIs for digital marketing”', detail: 'Under Reading. It is how we made Rodo reels before and what they cost. Write down the 3 rules you will use.' },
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
    { day: 2, title: 'Watch tech lessons 4–6', detail: 'How Rodo knows a business, how a suggestion becomes a saved change, and how Rodo builds a module.' },
    { day: 3, title: 'Follow one request through the code', detail: 'Pick one button in the app and find the code behind it, from the page to the server to the database. Write it up as a tech note with the file names and line numbers.' },
    { day: 3, title: 'Watch tech lessons 7–8', detail: 'Data, memory, AI and cost; run the project and debug one flow.' },
    { day: 4, title: 'Fix one bug the QA intern reported', detail: 'Choose a Low or Medium bug with your mentor. Repeat it on your computer, fix it on a branch, run npm test. Write a tech note: the cause, the fix, how you checked it. Never deploy or push to main.' },
    { day: 4, title: 'Watch tech lessons 9–10', detail: 'Hosting and the release path; making a useful first contribution.' },
    { day: 5, title: 'Add one automated test', detail: 'Find a flow that no test covers (look in the test folder), add a test for it, and make sure npm test passes.' },
    { day: 5, title: 'Write up the week and your questions', detail: 'Your tech notes, what you would fix next, and questions for week two, in your end-of-day note.' },
  ],
};

/* After week one: Rodo hands these out one at a time, in order, when a student has ticked every task
   planned up to today. Each key is stored on the task (plan_key), so a task is never given twice. */
export const NEXT_TASKS = {
  qa: [
    { key: 'qa-retest', title: 'Re-test every bug marked Fixed', detail: 'Repeat its steps. Still broken? Say so in the bug and set it back. Done when: every Fixed bug is checked.' },
    { key: 'qa-app', title: 'Test the iPhone app (if you have an iPhone)', detail: 'Sign in to the same TEST business. Compare each screen with the web. If you have no iPhone, test the website on the smallest phone you can find.' },
    { key: 'qa-third', title: 'A third business: a garage', detail: 'Sign up as "TEST – Corner Garage" (parts stock and repair jobs). Check the interview and the plan as before.' },
    { key: 'qa-ai-set', title: 'Build a set of 20 tricky owner answers', detail: 'Answers that could confuse Rodo: vague, contradicting, very long, in another language, with typos. Try each in an interview and note how Rodo copes.' },
    { key: 'qa-access', title: 'Keyboard and readability check', detail: 'Use the website and sign-up with the keyboard only (Tab, Enter). Zoom to 200%. Report anything you cannot reach or read.' },
    { key: 'qa-regress', title: 'Turn your checklist into a regression list', detail: 'Mark the 25 rows that must be checked before every release, with the expected result for each.' },
  ],
  content: [
    { key: 'ct-reel2', title: 'Make reel draft 2 from your next-best script', detail: 'Use what the team said about reel 1. Share the link in your end-of-day note.' },
    { key: 'ct-carousel', title: 'Make a 5-slide Instagram carousel', detail: '"5 things a café owner forgets every week" (and how Rodo remembers). AI images allowed; text short and plain.' },
    { key: 'ct-costs', title: 'Work out the cost of one reel a day', detail: 'With your top 3 tools: cost per reel and per month for 30 reels, and where the free plan stops.' },
    { key: 'ct-calendar', title: 'Plan two weeks of posts', detail: 'Ten posts: the hook, the format (reel or carousel) and the tool for each.' },
    { key: 'ct-competitors', title: 'Study 5 AI-for-small-business brands', detail: 'What they post, how often, which posts get the most views. One research note each.' },
    { key: 'ct-voice', title: 'Test 3 AI voice tools for Rodo', detail: 'Same 2 lines in each. Which voice suits a calm, friendly bunny? Score them.' },
  ],
  tech: [
    { key: 'tc-bug2', title: 'Fix a second QA bug', detail: 'This time a Medium or High one. Same steps: repeat it, fix it on a branch, add or update a test, write the note.' },
    { key: 'tc-readme', title: 'Improve the setup guide', detail: 'Turn your day-2 setup note into a clear change to the README, so the next intern gets set up in an hour.' },
    { key: 'tc-test2', title: 'Add a test for the students portal', detail: 'Pick one thing in this portal that no test covers (look in test/students.test.js) and cover it.' },
    { key: 'tc-review', title: 'Review a change', detail: 'Ask your mentor for a recent change. Read it, and write what it does, one risk you see and one question.' },
    { key: 'tc-perf', title: 'Measure one slow page', detail: 'Use Chrome DevTools → Performance on the slowest page you found. Write what takes the time and one idea to make it faster.' },
    { key: 'tc-small', title: 'Make one small improvement from the QA list', detail: 'A Low bug or a wording fix. Branch, test, note.' },
  ],
};

/* Onboarding video files. Default: the students media folder in the pages bucket
   (scripts/upload-student-videos.mjs). The admin can point it elsewhere (setting students_media). */
export const STUDENT_MEDIA = '/students-media/core-videos/';
