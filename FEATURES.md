# BaseLattice features

One list of what the product does, so features we turned on are not lost.
Add a line whenever a feature is built, switched on, switched off or planned.

Status: **Live** (in production) · **Built** (in code, not live yet) · **Half built** (some apps still need work) · **Idea** (agreed, not started)

---

## Client level (set for each client)

Set in Admin → Clients → open a client → **Rodo behind the scenes**.
Each switch is the admin's permission. The owner's own choice ("Rodo watch" in their workspace) still applies:
something runs only when both say yes.

| Feature | What it does | Starts as | Uses AI | Status |
|---|---|---|---|---|
| Business checks | Every hour: overdue invoices, unpaid bills, late tasks. Reads saved records only. | On | No | Half built: the admin switch is saved (Dec 2026); the pilot app does not read it yet |
| AI review | Daily or weekly, Rodo reads the records and the approved plan and flags up to 3 things the checks miss. Read only; the owner taps to turn a flag into a task. | On | Yes | Half built: the admin switch is saved; the pilot app does not read it yet |
| Module suggestions | Rodo suggests new modules on its own from what the business records. | Off | Yes | Idea: the admin switch is saved; today Rodo suggests modules only inside a chat |

Where the switches are saved: setting `client_admin` → `[client id].background` = `{ jobs, review, modules }`.
If nothing is saved, use on / on / off.

**Pilot app still to do** (in `BaseLattice-pilot`, `server/rodo-agent.js`):
- If Business checks is off, skip that client's hourly run.
- If AI review is off, skip the AI call.
- Build the background module suggestions, and run them only when that switch is on.

---

## Rodo level (one setting for the whole product, not per client)

| Feature | What it does | Uses AI | Status |
|---|---|---|---|
| Rodo learns to reduce cost | Rodo regularly reviews our own AI spend (cost per call, per purpose, per client) and suggests ways to spend less: a cheaper model for simple jobs, shorter prompts, caching, fewer repeat calls. | Yes | Idea |
| Rodo keeps up with new technology | Rodo watches for new models, tools and services and tells the admin when one would make our work easier or cheaper (for example a service we should add). | Yes | Idea |

Rules for the Rodo-level features:
- Rodo **suggests only**. The admin decides; Rodo never changes models, settings or services by itself.
- It has its own monthly AI budget and an on/off switch in Admin, so it cannot raise costs unnoticed.
- Each suggestion says what it saves or makes easier, what it costs, and what we would need to change.
- It uses our own cost records (already logged for every AI call), never client business data.

---

## Challenging Module (QC challenges Rodo past what it can do)

Spec: "Challenging Module — Documentation" v1.0, 15 Dec 2026 (rules CH-01 to CH-25, AC-01 to AC-06).

| Part | Where | Status |
|---|---|---|
| Challengers tab: list, search, filter by status and category, counts (CH-10, CH-11, CH-18) | Admin | Built (Dec 2026) |
| Challenge record with every field from section 5, IDs never reused (CH-2026-001…) | Admin | Built |
| Open a challenge: full record, suggestion, original exchange, history (CH-12) | Admin | Built |
| Download one, the filtered list or all as Markdown, CSV or PDF (CH-13) | Admin | Built |
| Priority and status; Implemented only with a note; retest pass/fail; Closed only after a passing retest of the same request; Reject with a reason (CH-09, CH-14 to CH-16, AC-05) | Admin | Built |
| Add a challenge by hand, or import JSON from a QC run | Admin | Built |
| Mark a client as a "Challenge business": tagged Fake, left out of client counts and cost totals in admin (CH-05, CH-17) | Admin | Built |
| Challenge businesses use no customer credits and stay out of billing (CH-07) | Pilot app | Not started: read `client_admin[id].challenge` |
| Rodo checks its own capability and writes the suggestion (or "unknown") when it cannot build a module (CH-02, CH-09) | Pilot app | Not started: should save the challenge record itself |
| Separate daily AI cost cap for QC runs | Pilot app + admin setting | Not started |
| Research tab: add, categorise, link to challenges (both ways), status flow, outcome, Done only after a passed retest or with a reason (CH-19 to CH-25). Moved from the website to admin on 15 Dec 2026 | Admin | Built |
| Challengers in the main admin menu (Research is under More) | Admin | Built |

Open questions from the spec (for Meshal): how often QC runs a new story; the QC daily cost cap;
who owns research by default. (Research is admin-only for now.)

---

## Website

| Feature | What it does | Status |
|---|---|---|
| New BL theme, business look (16 Dec 2026) | White pages, charcoal text, ivory bands, burgundy buttons (brand kit Option 1); the Parisienne "Baselattice" logo and B icons; "Rodo" in plain text. Homepage rebuilt: hero, What Rodo helps with, How it works, Examples, Sample plans, Questions, closing band. Every website page has the look: About, Sample plans, Story, Start, Join, Privacy, Terms and 404 (Start, Privacy and Terms get it from a website-only light stylesheet over the shared dark styles, so the pilot and admin apps are unchanged). | Built (on test site) |
| Live Rodo with expressions | Rodo rig rebuilt from the new high-resolution picture (rodo/incoming/rodo-hd-full.jpg): five moving parts at 2× sharpness, printed face replaced with fur so the live face draws on top. Hero: he keeps thinking, with a thought bubble that changes every few seconds, and smiles when a button is hovered. How it works: each step has its own expression and a short line. Still when reduce motion is on; pauses off screen. | Built (on test site) |
| Homepage opening | Removed on 16 Dec 2026 at the owner's request (B typed into "Baselattice", Rodo popping up). The page opens straight on the hero. | Off |
| Interview and pilot in the new look | /onboard and /pilot pages: white, charcoal text, burgundy main buttons, new logo; interview chat in ivory and soft burgundy. Extra stylesheets load last (pilot app: tools/make-light-css.mjs rebuilds them after colour changes). New workspaces open in the light look with a burgundy accent (owners can still pick dark). The classic Rodo in the app is now the new HD bunny with blinking, moving eyes. | Built (on test site, pilot app) |

## Learning videos

| Feature | What it does | Status |
|---|---|---|
| Onboarding videos with the new logo (17 Dec 2026) | The 10 core videos students watch show the script B icon in the corner and the "Baselattice" wordmark on the title card, the "Up next" card and the thumbnails. Each ends with the wordmark writing itself, then "AI research & strategy". Lesson 02 is the standalone "What is Rodo?" film, with the same changes. Source and build: `points/doc/core-videos` (lesson 02: `points/video-productions/what-is-rodo-v2-white`). Each file stays under 25 MB. Upload with `npm run upload:student-videos[:test]`. | Live (students portal, test and production; onboarding.baselattice.com) |
| Intro videos with the new logo (17 Dec 2026) | The 4 older intro chapters (What is BaseLattice?, What is Rodo?, How Rodo helps, Set up your business) show the white "Baselattice" wordmark: in the corner of each scene, as the heading on the company card, and in the classroom header. Built in `points/doc/video-classroom-v2`. They are no longer in the syllabus but are still published. | Live (onboarding.baselattice.com) |
| Internship titles, week one and Rodo's next task (17 Dec 2026) | The three areas carry titles used in open internship listings today, so the offer letter and experience certificate read as a standard role: **Software QA Intern** (check the whole product), **AI Content Creator Intern** (find and test AI content tools, make reels) and **Software Engineer Intern** (fix QA's bugs with a test). Week one is rewritten for someone who knows nothing yet: each task says what "done" looks like, and the areas feed each other (QA's bugs → Tech's fixes; Content tests reels on the others). The Content log now holds AI tools (price, free plan, test score) as well as reels. When every task up to today is ticked, **Next task from Rodo** on the Today page adds the next one from the area's list (`NEXT_TASKS` in `server/students-plan.js`, POST /api/student/tasks/next; no AI cost). | Built (local), not deployed |
| Area training videos (17 Dec 2026) | Each area has its own training video, watched right after video 1: "Test BaseLattice like a professional" (QA, 5 min, built on real bugs we fixed and a real one found while recording), "Research AI content tools like a professional" (Content, 6.5 min, built on our own Rodo reels: real frames, token costs, prompt mistakes and the first-second lesson), "Your first week as a software engineer" (Tech, 5 min, walks through our real code: one request end to end, a real fix and its test), in the white and burgundy style, with Rodo's check-in after each. Tech students also get the 10 tech lessons after the core videos. Source and build: `points/doc/role-videos` (draws with the core-videos stage). Upload with `npm run upload:student-videos[:test]`. | Built (local), videos not uploaded yet |
| Reading page (17 Dec 2026) | A "Reading" item in the students portal menu lists documents from the team; one opens in the portal as an article. First reading: "AI video APIs for digital marketing: a case study" (the Rodo Reels made with Seedance 2.5: platform, requests, token costs, prompt rules, skip rate, risks, and a brief to build our own video tool). Signed-in students only: the list comes with /api/student/me, the text from /api/student/readings/:id. Add a reading in `server/students-readings.js`. | Live (students portal, test and production, 17 Dec 2026) |
| Rodo check-in after each onboarding video (17 Dec 2026) | When a student finishes a video, Rodo asks what they understood, says what they got right and corrects or adds what they missed, judged only against that video's script (`server/students-video-scripts.js`). The next video opens only after the check-in. A thin answer gets one more ask; on the third answer, or if the AI is down, Rodo closes it with the video's main points, so no one is stuck. | Live (students portal, test and production, 17 Dec 2026) |
| Delete a student (17 Dec 2026) | The admin deletes a student by typing their email to confirm (DELETE /api/admin/students/:id). The student row and everything under it go (days, tasks, log, video progress, Rodo check-ins); an open portal session and an unused invite link stop working at once, and the email can be invited again. AI cost records stay. | Server live (test and production, 17 Dec 2026); no admin screen yet, to build in the admin app |
| Pay in the student's own country and currency (17 Dec 2026) | The admin sets a country (IN, AE, GB, US, SA, PK, PH, EG) and an hourly rate per student, on invite or later (stored as student.pay). The offer letter, the "Welcome on board" email and the admin's pay box use that rate and currency (AED 50 an hour → AED 400 for an 8-hour day). With no rate set, the area's rupee rate is used as before. A changed rate reaches the offer when the admin presses "Work out the pay again and resend the offer". Country list in `server/students-plan.js` (PAY_COUNTRIES). | Server live (test and production, 17 Dec 2026); no admin screen yet, to build in the admin app. Until then every student keeps the area's rupee rate |

## Rodo's look

- **Rodo with his satchel** (Dec 2026): smooth white, glossy black eyes, brown satchel. Four poses: standing, waving, eyes closed (sleep) and a sideways look (thinking). Built in the pilot app as the classic (default) Rodo, in `public/app/assets/rodo-satchel*.webp`; not deployed yet. Still to do: the website, admin and students apps and the iPhone app still show the bunny.

## Already live (keep these)

- Admin Clients page is one searchable list (stage, open requests, cost this month); challenge businesses fold away. A client opens as a sheet with key facts and two buttons on top (Ask Rodo how it went, Open workspace), the AI comment, and the rest folded: workspace and credits, what they want, modules, chat and plan, Rodo behind the scenes, contract, challenge business. *(built 2026-12-16)*
- Admin Challengers page is tabs (Open, Waiting for retest, Closed, All), a search box that filters as you type, and one list (business, request, status, priority); category filter and downloads are folded below. A challenge opens as a sheet: what they asked for, where Rodo stopped, the suggestion and the next step (status and priority, mark implemented, or record the retest), then the story, research points, download, edit and history. *(list rebuilt 2026-12-17)*
- Admin layout: every page has the same width; on phones the four everyday pages (Home, Clients, Cost, Challengers) and More sit in a bar at the bottom, with no second title bar on top, and every sheet rises from the bottom. More lists the other pages in groups: New clients, Money and numbers, Improve the product, Settings, Your modules. Changing page closes any open sheet. *(built 2026-12-17)*
- Admin sign-in is burgundy (maroon BL); inside is plain white and black, with the dumpling Rodo. It opens on **Home**: one **New client** button makes an invite link (business, name, email), then a sheet to send it on WhatsApp, Messages or email. Home also lists people waiting for an invite, onboardings in progress and recent invites. Menu: Home, Clients, Cost, Challengers, More. Rodo is a round button in the bottom-right corner of every page; it opens his chat in a panel (full screen on phones). Ask Rodo to give someone access by email ("give access to name@company.com"): he shows an Allow card, and Allow makes the invite, emails it and shows the link to send. Rodo can also read one client's chats when asked ("how did onboarding go for XYZ, any blockers?"), read-only, latest ~40 onboarding and ~30 workspace messages, so each question costs cents. With Allow he can also resend or cancel invites, set the monthly and daily AI caps, switch a client's background jobs and challenge-business flag, and add, move, prioritise, mark implemented, reject or reopen challenges and research points. Not through Rodo on purpose: deleting an onboarding, and closing a challenge (only by a retest). *(built 2026-12-15, local; not deployed yet)*
- Admin Rodo chat takes a picture: paste or drop a screenshot, bill or message (PNG, JPG, WebP or GIF) and Rodo reads it with that message. Only the picture's name is kept in the chat, so later turns don't resend it. *(built 2026-12-17, on test site)*
- Admin Home **What's new** cards: what happened across the platform in the last 7 days (website requests, new clients, plans confirmed, things Rodo can't build yet, client change requests, data imports, AI credit requests, import problems, challenges, students). Close a card with ×; closed cards sit behind **Closed** (top right) and can be brought back. Saved on the server, so it holds on every device. *(built 2026-12-17, local)*
- Admin **Website text** is a CMS: pick a page of baselattice.com (or search every page), edit any text in place, save for preview, check the real page, publish. Versions and restore as before; the CSV download and upload stay as a second tab. *(built 2026-12-17, local)*
- Admin: Onboarding rows open on click and have a Delete button; Workspaces have Delete workspace (type the code to confirm); "Create an invite" on Requests opens the New client sheet; the Rodo's look page is removed; the Rodo corner button shows his whole ears. *(built 2026-12-17, local)*
- Admin Students: **New student** (top right) opens a sheet with email, name, area, country and hourly rate; the offer letter is worked out in that currency. A student's pay can be changed under Pay and documents (resend the offer after). **Delete student** under Access (type their email to confirm). *(built 2026-12-17, local)*
- Admin minimal look: no left rail; a top bar with the burgundy B (left) and a profile button (right: who is signed in, until when, Sign out). **Home is Rodo’s chat**, like ChatGPT: “Good afternoon, Meshal / What can I help with?”, Rodo standing top left. On a fresh chat the message box sits in the middle with ideas listed under it (each with its own coloured icon) and What’s new as one stacked card (tap for all, close cards, Closed); once the chat starts the box moves to the bottom. Past chats and new chat top right. Every other page opens as a **window over the chat** (title bar with minimise and close; Esc closes). Minimise keeps a dot under its dock icon (remembered on this browser); tap the icon to bring it back. “Ask Rodo” from a client minimises the window and asks in the Home chat; the corner Rodo button is gone. Adding (new client, new student) is a round burgundy “+”. No burger: every page is a floating icon in a **dock** at the bottom, no frame (iPhone-style glossy coloured tiles, grouped with gaps, Mac-style magnify under the mouse, waiting counts as badges, a dot under pages that are open or minimised); the chat runs full height under it. **Phones** have no dock: a burger (top left) opens every page as a full screen of tiles, like the iPhone app, and the chat box sits at the bottom. **Clients** and **Students** pages are cards: logo (or initials), name, one line and the cost in burgundy; clients sorted by AI spend, highest first; each card has a ⋯ menu (Open and edit, Delete). *(built 2026-12-17, local)*
- Admin glass navigation: the dock and the phone burger are replaced by a **glass tab bar** (like iOS 26): Rodo, Clients, Students, Requests, Cost and More, with waiting counts as badges. More opens a glass sheet with every other module as a glossy icon, in groups (hidden modules can be shown again). Phones and screens narrower than 1100px use the bar at the bottom. *(built 2026-12-17, local)*
- Admin normal layout (UX pass): a plain white admin using the full screen. On computers (900px and up) a **sidebar on the left** lists every page (Ask Rodo, Clients, Students, Requests, Cost, Challengers, then the groups New clients, Money and numbers, Improve the product, Website and your modules, with waiting counts) and Meshal / Sign out at the bottom; the page fills the rest of the screen; editing opens in modals. Home is Rodo's chat. Phones keep the glass tab bar, and a page shows one title only. More (phones) is a grid of simple tiles with search. Page intros show two lines with More. Main buttons are burgundy, the rest white; fields, stat boxes, bars and tables share one rounded style; numbers use plain figures. *(built 2026-12-17, local)*
- Invite email "After a call": a third choice under Email message in the New client sheet, for owners Meshal spoke to after the video. Subject "Welcome to Rodo, your invitation is inside": thanks for the call (Mira's dress), the code and an Open your invitation button, what Rodo will do, getting started in about 10 minutes, free during early access (replies go to hello@baselattice.com), the AI note, signed Meshal, Founder, Baselattice. Approved-request and friends invites are unchanged. In `npm run email:preview` too. *(built 2026-12-17, local; mail.js is shared)*
- Admin toasts: what just happened (“Request declined.”, “New chat started.”) shows as a small dark toast with a green tick, bottom right on computers and at the bottom on phones, and fades after 3 seconds. Problems show as a white toast with a burgundy edge and stay until tapped (Try again still works). Messages inside an open sheet stay in the sheet. *(built 2026-12-17, local)*
