# BaseLattice: four standalone apps

BaseLattice is four apps that are developed, tested and released separately. They share one
database and one web address (baselattice.com); a front door sends each address to its app.

| App | Addresses | Folder · branch | Develop (laptop) | Test | Production |
|---|---|---|---|---|---|
| Website | `/`, `/start`, `/sample`, `/story`, `/privacy` | `BaseLattice-website` · `module/website` | `npm run dev:website` (port 3101) | `npm run deploy:website:test` | `npm run deploy:website` |
| Pilot & interview | `/onboard`, `/pilot/<business>`, `/resume/…` | `BaseLattice-pilot` · `module/pilot` | `npm run dev:pilot` (port 3103) | `npm run deploy:pilot:test` | `npm run deploy:pilot` |
| Admin | `/admin` | `BaseLattice-admin` · `module/admin` | `npm run dev:admin` (port 3102) | `npm run deploy:admin:test` | `npm run deploy:admin` |
| Students portal | `students.baselattice.com`, `/students` | `students-program` · `module/students` | `npm run dev:students` (port 3104) | `npm run deploy:students:test` | `npm run deploy:students` |
| Core (front door, database, domain) | — | `BaseLattice` · `plan-chat-pilot` | — | `npm run deploy:core:test` | `npm run deploy:core` |

Each app in production and in test is its own AWS stack (its own API server), and it uploads only
its own pages and asset folder. Deploying one app never changes the other two.

**Find your app:** run `git branch --show-current`. On `module/<name>`, work only on that app's
files below. If the task needs another app's files, say so and stop: the person does that part in
the other app's folder.

## Files each app owns

**Website:** `public/index.html`, `start.html`, `sample.html`, `story.html`, `privacy.html`,
`public/assets/*`; `server/site.js`; visitor tracking in `server/analytics.js` (`installTrackingRoutes`).

**Pilot & interview:** `public/onboard.html`, `pilot.html`, `public/app/assets/*`;
`server/onboarding.js`, `pilot.js`, `workspace.js`, `assistant.js`, `prompts.js`, `generate.js`.

**Admin:** `public/admin.html`, `public/admin/assets/*`; `server/admin.js`; the activity report in
`server/analytics.js` (`installActivityRoutes`).

**Students portal:** `public/students.html`, `public/students/assets/*`; `server/students.js`,
`students-plan.js` (areas, daily rhythm, week-one tasks), `students-videos.js`. Its admin page is
`public/admin/assets/space-students.js` + `server/admin-students.js` (admin owns those). Mobile
first: the CSS is written for phones and adds columns at 560, 820 and 1100px; any device can sign in.
The onboarding videos live in `students-media/` in the pages bucket. `npm run deploy:students[:test]`
uploads new or changed ones first (`scripts/upload-student-videos.mjs`, also runnable alone) and stops
if a video in `students-videos.js` is not on the site; no deploy removes them.

**Shared (every app depends on them):** `public/shared/*` (base styles, background, logos, icons and the
tracking script: copied into each app's asset folder when that app deploys, so a change reaches an
app only when that app is redeployed); `server/apps.js`, `app.js`, `http.js`, `store.js`, `kv.js`,
`config.js`, `ai.js`, `errors.js`, `mail.js`, `lambda.js`, `index.js`; `template.yaml` (core),
`infra/app.yaml` (every app's stack); `scripts/`, `deploy/`, `package.json`.

Rules for shared code:
- Change a shared file only when the task truly needs it. Keep the change small, start the commit
  message with `SHARED:`, and tell the person so it reaches the main line soon.
- The apps go live at different times, so a change to stored data must work with the older
  versions of the other apps too: add fields, never rename or remove one in the same release.

## Develop → test → production, per app

1. **Develop:** `npm test` (about 10 seconds) must pass. `npm run dev:<app>` starts a local server
   with sample data (requests, an interview in progress, a pilot with a workspace), canned AI and no
   email. It prints the links and local passwords, restarts by itself on save, and the links work
   on a phone on the same Wi-Fi. All three apps' servers can run at once.
2. **Test:** `npm run deploy:<app>:test` updates only that app on the test site (shared test
   database, canned AI, no email, no analytics). `/deployed/<app>.json` there shows which version
   each app runs. The test admin password is set with `npm run setup:secrets:test`, run once by the
   person in their own Terminal (never ask for it in chat).
3. **Production:** `npm run deploy:<app>` from that app's folder (`module/<app>`) or the main line,
   with everything committed. It refuses otherwise. Then merge the app branch into the main line
   (`git merge module/<app>` in `BaseLattice`), and other apps pick up shared changes with
   `git merge plan-chat-pilot` in their folders.

Never push a branch named `main`: GitHub deploys `main` to the live site automatically.

## Strict rule: interview, then workspace (21 Dec 2026)

When the onboarding interview is done, the workspace opens straight away (`server/open-workspace.js`),
on the web and in the iPhone app: no plan review or approval, no setup form, no second requirements
interview, no requirement checks and no module approval. New workspaces (`profile.coreOnly`) have
only Team and Tasks built in (no Money, no ready-made lists); Rodo makes every other module from the
interview at once and switches it on, and more when the owner asks. Older workspaces keep what they
had. Never add an approval or a second interview back.

## Modules are data, not code

Optional modules are different for every client and are agreed in conversation with Rodo. They are
defined as a versioned config per workspace, and the web and the iPhone app (`baselattice-app`)
draw them with one generic renderer. **Read `docs/module-config/SPEC.md` before you work on
modules, records, fields, reports, the manifest or any module screen.**
- Never hand-build a screen for an optional module. Change the config, or add a building block.
- The AI chooses from the spec's closed lists (field kinds, views, blocks, actions). It never writes
  UI code or picks colours and fonts.
- To add a field kind, view, block or action, update the spec first, then build it on the server,
  the web renderer and the iPhone renderer. Tell the person which of these still need it.
- Field keys are never renamed or reused. Hide a field instead of removing it.
- The pages never compute business figures (totals, tax, stock, aging). The server does; the page
  shows what it returns. The iPhone app follows the same rule, so both always show the same number.
- Unknown field kinds, views, blocks or actions must fall back (read-only text, or "Ask Rodo") and
  never break the page, so a newer config never breaks an older page or app version.
- Hand-built screens are only for what every client has: onboarding, Tasks, Money, Team, Rodo chat,
  Settings and the teammate screens.

## Web and iPhone stay in step

The iPhone app (`../baselattice-app`, native SwiftUI) calls the same API as the pilot pages.
- An API change must keep working for the app versions already on people's phones: add fields and
  routes, never rename or remove one in the same release (the same rule as stored data).
- When you change a route, a response shape or a feature that the pilot pages show, say that the
  iPhone app needs it too (for example `server/team.js` ↔ `Core/Models/Team.swift`). Do not edit
  the app from here.
- Use the same words in both: a label, button or message on the web reads the same in the app.

## Standing rules

- Mobile first. Plain, calm wording. Onboarding-led. AI cost capped. Privacy visible.
- Google Tag Manager loads only after the visitor accepts cookies (keep it that way).
- Never commit, print or paste secrets (.env, keys, passwords). Secrets live in AWS Parameter Store.
- Deploying to production and committing need the person's explicit yes.
