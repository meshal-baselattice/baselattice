# Implementation fixes

## Done in this review (local, tested, not deployed)

| Priority | Fix | Files | Validation |
|---|---|---|---|
| CRITICAL | Reminders marked unsupported (no false promise); mock Subscriptions now Level 1 with reminders held | `server/capabilities.js`, `server/made.js` | made.test.js, scenarios |
| HIGH | Name-clash conflict check is real (hard stop) | `server/made.js` `clashOf` | made.test.js policy |
| HIGH | Module API read is owner-only | `server/made.js` | code (staff test pending) |
| HIGH | New Level 1 blocks: tiles, CSV export, document colour | `made.js` (server and client), `capabilities.js`, `made.css` | made.test.js, scenarios S1–S3 |
| MEDIUM | Idempotent review requests | `server/made.js` `requestReview` | concurrency test |
| MEDIUM | Step 3 gate: design only after agreed notes | `server/made.js`, client `lockedView` | made.test.js |
| MEDIUM | Live record limit ignores sandbox rows | `server/made.js` | code |
| MEDIUM | Prompt rule: wording only describes real blocks | `server/made.js` DESIGN_SYSTEM | RT5 (gap documented) |
| MEDIUM | Chat-style design loader; summary counted from server states; held extras on cards | `public/app/assets/made.js`, `made.css` | screenshots |

## Proposed (need a decision or production approval)

| Priority | Fix | Benefit |
|---|---|---|
| HIGH | Run live-AI scenarios on test (S1–S12 phrased naturally) and record actual classifications | Evidence of the real model's behaviour |
| HIGH | Wire `reminders` into Rodo's attention list (read-only, rodo-watch) | A first genuine Level 2 capability |
| HIGH | Staff access test once the staff feature is committed | Closes the Q21 gap |
| MEDIUM | Deterministic "What it does" line from blocks on every card | Removes AI over-claim risk |
| MEDIUM | Rollup block (sum of a linked module's amounts) | Tomorrow's Cash across modules at Level 1 |
| MEDIUM | Export the current search or date range | "Last three months" exports |
| LOW | Collapse passed checks; drop duplicate "cannot" items; Change link on cards | Less clutter |
| LOW | Admin: show the module spec and decision beside the change request (module/admin) | Faster team review |
