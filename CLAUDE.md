# BaseLattice: working on one module at a time

BaseLattice has three modules. Each one is worked on in its own folder (a git worktree) on its own
branch, so a change in one cannot break the others until it is merged.

| Module | Folder | Branch | Local test |
|---|---|---|---|
| Website (visitors → requests) | `../BaseLattice-website` | `module/website` | `npm run dev:website` → http://localhost:3101 |
| Admin (control, cost) | `../BaseLattice-admin` | `module/admin` | `npm run dev:admin` → http://localhost:3102 |
| Pilot & interview | `../BaseLattice-pilot` | `module/pilot` | `npm run dev:pilot` → http://localhost:3103 |
| Main line (merge + deploy) | `BaseLattice` | `plan-chat-pilot` | `npm run dev` |

**Find your module:** run `git branch --show-current`. On `module/<name>`, work only on that
module's files below. If the task needs another module's files, say so and stop: the person
does that part in the other module's folder.

## Files each module owns

**Website:** `public/index.html`, `start.html`, `sample.html`, `story.html`, `privacy.html`;
`public/assets/marketing.css`, `site.js`, `calc.js`, `sample.css`, `story.css`, `story.js`,
`consent.js`, `track.js`; `server/site.js`, `server/analytics.js`.

**Admin:** `public/admin.html`; `public/assets/admin.css`, `admin.js`; `server/admin.js`.

**Pilot & interview:** `public/onboard.html`, `pilot.html`; `public/assets/onboard.js`, `pilot.js`,
`pilot.css`, `workspace.js`, `workspace.css`, `assistant.js`; `server/onboarding.js`, `pilot.js`,
`workspace.js`, `assistant.js`, `prompts.js`, `generate.js`.

**Shared (every module depends on them):** `server/app.js`, `http.js`, `store.js`, `kv.js`,
`config.js`, `ai.js`, `errors.js`, `mail.js`, `lambda.js`, `index.js`; `public/assets/styles.css`,
`app.css`, `onboarding-refresh.css`, `lattice-background.*`; `template.yaml`, `scripts/`,
`deploy/`, `package.json`.
Change a shared file only when the task truly needs it: keep the change small, start the commit
message with `SHARED:`, and tell the person so it is merged to the main line soon and the other
modules pick it up.

## Testing a change

1. `npm test` must pass (API tests, about 10 seconds).
2. `npm run dev:<module>` starts a local test server with sample data (requests, an interview in
   progress, a pilot with a workspace), canned AI and no email. It prints the links and the local
   passwords, restarts by itself when a file is saved, and the links also work on a phone on the
   same Wi‑Fi. The three modules' servers use different ports and can run at the same time.
3. Optional, online: `npm run deploy:test` puts this folder's code on the test site (its own address,
   database and secrets; canned AI; no email; no analytics). There is one test site, so it shows
   whichever module deployed last: open `/deployed.json` there to see which branch it is running.
   Its admin password is the one the person chose with `npm run setup:secrets:test` (run once, in
   their own Terminal; never ask for it in chat).

## Going live

Only from the main line folder (`BaseLattice`, branch `plan-chat-pilot`), with nothing uncommitted:

    git merge module/<name>        # bring the finished module in
    npm test
    npm run deploy                 # the live site; refuses to run on a module/ branch

Then, in each other module's folder, `git merge plan-chat-pilot` to pick up what went live.
Never push a branch named `main`: GitHub deploys `main` to the live site automatically.

## Standing rules

- Mobile first. Plain, calm wording. Onboarding-led. AI cost capped. Privacy visible.
- Google Tag Manager loads only after the visitor accepts cookies (keep it that way).
- Never commit, print or paste secrets (.env, keys, passwords). Secrets live in AWS Parameter Store.
- Deploying to the live site and committing need the person's explicit yes.
