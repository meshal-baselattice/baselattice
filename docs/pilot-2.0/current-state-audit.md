# Pilot 2.0: current-state audit

Date: 13 December 2026. Branch: `module/pilot` (last commit 751270f, deployed to test). Scope: BaseLattice Pilot, which covers onboarding, workspace, Rodo and modules made from the interview.

## What already exists and is reused

| Area | What is there | Where |
|---|---|---|
| Requirements interview | Rodo plans 3–7 topics from the business, asks one question per turn, writes requirement notes, and tidies them before the owner checks them. The owner can start again. | `server/requirements.js`, `public/app/assets/requirements.js` |
| Schema-driven modules | Rodo designs modules as **data**: entities and fields from 11 fixed types, plus three blocks (period, due, document). Every design is checked by `designSpec`, and every record by `recordValues`. Nothing from the AI runs as code. | `server/made.js`, `public/app/assets/made.js` |
| One stable data model | Records are `made` rows in the single DynamoDB table (`S#<pilot>` / `W#R#made#<id>`). Each row has a fixed `base` (party, order, invoice, agreement, subscription…) and a `role` flag (customer/vendor, sale/purchase, in/out). The words on screen are labels only. | `server/store.js` |
| Optimistic locking | Every workspace record has a `revision`, and `wsUpdate`/`wsDelete` use conditional writes. A stale write raises `WorkspaceConflict`, which reaches the client as 409. | `server/store.js` |
| Audit trail | Every workspace mutation writes a `record_change` memory entry with before and after values in the same transaction. | `workspaceMutation` in `server/store.js` |
| Cost control | AI calls reserve their worst-case cost atomically against daily, monthly and per-session budgets (`reserveSpend`). Defaults are $10 a day, $50 a month and $3 per onboarding. | `server/ai.js`, `server/store.js`, `server/config.js` |
| Internal review queue | `change_request` records (recorded → reviewing → accepted/declined → live). `notifyChangeRequest` alerts the team, and Admin updates the status. | `server/journey.js`, BaseLattice-admin `server/admin.js` |
| Tenant isolation | Every route reads the pilot from the signed session (`needPilot`), and every key is prefixed with that pilot's id. There is no cross-tenant query path. | `server/workspace.js`, `server/store.js` |
| Background work | A worker Lambda drafts plans. `rodo-watch` runs hourly and is read-only (no AI, no sends). | `server/lambda.js`, `server/rodo-watch.js` |

## Gaps found

1. Modules had only two states, "draft" and "on". There was no lifecycle, versioning, rollback or preview.
2. The AI decided by default: whatever Rodo designed could be switched on. Nothing classified risk or cost on the server.
3. There was no capability registry, so no shared list of what the platform can actually do.
4. Nothing stores files (logos are inline base64). There is no integration executor and no per-module scheduled jobs. Image work, social publishing, payments and e-signing all need new architecture.
5. Requests the modules could not meet went into a free-text "cannot" list and never became a review request.

## Minimum change chosen

- Add a **capability registry** and a **deterministic policy engine**, two new server files with no shared-file changes.
- Store each module as a **`made_module` record** with a status, version, previous version, decision and history. These reuse the existing locking, audit and isolation.
- Add a **sandbox flag** on records made in a preview.
- Route Level 3 to the existing `change_request` queue. The team reviews it in the Admin app they already use.
- Do not add tables, migrations or new AWS resources.
