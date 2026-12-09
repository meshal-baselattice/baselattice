# BaseLattice

Website, owner onboarding and AI framework generation for baselattice.com, with hard limits on AI spending.

## What is here

| Path | What it is |
|---|---|
| `public/index.html` | Website (mobile first) |
| `public/start.html` | Step 1: enter an invite code or request access |
| `public/onboard.html` | Steps 2 to 4: privacy consent, AI interview, framework review |
| `public/pilot.html` | Owner pilot: one project, team actions, due dates, progress and recorded measures |
| `public/admin.html` | Admin: AI cost, limits, pause switch, invites, requests, onboardings |
| `public/privacy.html` | Privacy notice (draft, needs legal review) |
| `public/assets/marketing.css` | Homepage layout, business preview and mobile conversion actions |
| `public/assets/onboarding-refresh.css` | Access request and owner workspace presentation |
| `public/assets/lattice-background.css` | Bottom and side gradient grid with pointer reveal styling |
| `public/assets/lattice-background.js` | Mouse and touch handling for the decorative background |
| `server/` | Node API, DynamoDB or local memory storage, Claude calls, pilot access and budget checks |
| `brand-source/` | Original logo files |

## Run it

```bash
npm install
cp .env.example .env      # set ADMIN_PASSWORD and SESSION_SECRET
npm start                 # http://localhost:3000, admin at /admin
```

`AI_MODE=mock` (the default) uses free test answers so you can try the whole flow without AI cost.

The website leads to an access request; an invite is still required to start the guided conversation. Homepage dashboard figures are clearly labeled examples. The project calculator runs entirely in the browser: its inputs are not stored or sent to the server.

Customer pages use a black background with white text. A faint square grid rests along the bottom, left and right edges, fading inward into the canvas. Mouse or touch interaction replaces it with a brighter grid around the pointer. Mouse leave or touch release restores the default gradients. The effect does not capture clicks or scrolling and respects reduced-motion preferences.

To use real AI, set `AI_MODE=live` and `ANTHROPIC_API_KEY` in `.env`, then run `npm run smoke`. It makes one small call (a few cents) and prints its tokens and cost.

## After the plan is confirmed

Confirmation prepares an owner pilot from the approved plan's first workflow, roles, signals and measures. The owner chooses one live project and a start date, assigns roles and due dates, updates action progress, and records starting/current figures. No results are invented and no extra AI call is needed to prepare the pilot.

The sign-in link is valid for five minutes and one use. Opening its page does not consume it: the owner chooses **Open my pilot**. A successful sign-in creates a separate, secure 12-hour pilot session. Link expiry does not remove the pilot. New links invalidate earlier unused links; owners can request a replacement from their confirmed plan or by their registered email. If email is unavailable, the confirmed-plan screen provides an open/copy fallback.

Pilot data is included in the owner's JSON export and removed when the onboarding is deleted. Use `TABLE_NAME` for persistent DynamoDB storage; the default local memory store loses all data when the process restarts. `template.yaml` forwards the pilot context header so an older tab cannot update a different business after a sign-in changes.

## How AI cost is controlled

- **Invite only.** Nobody can start an AI interview without an invite code. Each code works once by default, and you create codes in the admin page.
- **Caps checked before every call.** Before each call the server checks its worst-case cost (every input token uncached, every output token used) against the monthly cap, the daily cap and the per-onboarding cap. If any cap would be exceeded, the call is refused. The per-onboarding cap can be raised for one invite.
- **Turn limits.** Each onboarding has a maximum number of questions and framework drafts, and answers have a length limit.
- **Pause switch.** One button in the admin page stops all AI calls immediately. Owners keep their saved answers and see a polite message.
- **Everything is logged.** Each call records the model, input, cache and output tokens, cost, time and result. The admin page shows spend against the caps, cost per onboarding and how many more onboardings the month's budget covers.
- **Prompt caching** keeps the repeated parts of each interview cheap.

The caps start at $50 a month, $10 a day and $3 per onboarding. You can change them in `.env` or live in the admin page.

## Deploying

The server needs Node 18.18 or later. Current application storage is DynamoDB when `TABLE_NAME` is configured, and process-local memory otherwise. Serve the app over HTTPS and set `PUBLIC_URL=https://baselattice.com` for production links and secure cookies. See `deploy/DEPLOY.md` and `template.yaml` for the AWS deployment path. Publish the new pilot page/assets, API code and template together.
