# Architecture audit

Reviewed 13 December 2026 against `module/pilot` at d09a14a, plus the local fixes listed in `implementation-fixes.md`. The evidence is code and automated tests. Docs and mockups were not counted as proof.

## How a request flows today

1. **Onboarding interview.** `server/onboarding.js`, `generate.js`: a plan for the business.
2. **Feature interview.** `server/requirements.js`: AI-planned topics, one question per turn, then notes tidied and agreed by the owner. Tests: `test/requirements.test.js`.
3. **Design.** `server/made.js` `POST /api/ws/made/design`:
   - one AI call through `assistantCall`, with a budget reserved first;
   - output forced into `DESIGN_SCHEMA`, then `designSpec` cleans it strictly.
4. **Smoke test.** `smokeTest`: sample records are validated through `recordValues`, and document placeholders are resolved.
5. **Decision.** `server/policy.js` `decide`, a pure function of the module, the smoke result, any name clash and the registry (`server/capabilities.js`).
6. **Lifecycle.** `made_module` records with status, version, previous, next, history and request. Revision-checked writes.
7. **Render.** `public/app/assets/made.js`: cards, detail, preview, list, form, tiles, CSV, document. Everything is drawn from the spec.
8. **Review.** `change_request` plus `notifyChangeRequest`. Admin (BaseLattice-admin `server/admin.js:359`) changes its status, and the module syncs on its next view.

## Strengths (keep)

- **No generated code path exists.** The AI can only fill a JSON schema: 11 field types, 5 block kinds and fixed bases. There is no `eval`, no SQL and no dynamic route.
- **One table.** A module is a record and so is each row (`S#<pilot>` partition). Customer-specific entities need no migration.
- **The policy runs on the server and is deterministic.** It ignores the AI's hint (tests `made.test.js`, `scenarios.test.js` RT1, RT2).
- **AI spend has to be reserved before the call** (`store.reserveSpend`, tests `api.test.js:188-194`).
- **Tenant isolation follows from the key structure** (tests `made.test.js` "another workspace", `scenarios.test.js` RT8).

## Gaps (with severity)

| # | Gap | Severity | Status |
|---|---|---|---|
| A1 | "Reminders" was listed as an approved capability, but nothing implements it for made modules. A Test-mode module would have promised reminders that never arrive. | CRITICAL (honesty) | **Fixed.** Now unsupported; the period and due status in the page is the real, Level 1 part. |
| A2 | No capability is genuinely Level 2 today. Test mode is reachable only through a failed smoke test (or a future capability). | HIGH | Documented. Roadmap: wire reminders into the attention list, then AI document drafting within the plan's budget. |
| A3 | The "conflict" check was always passing (never computed). | HIGH | **Fixed.** Two modules with the same name is a hard stop. |
| A4 | Review requests could be duplicated by a double click or retry. | MEDIUM | **Fixed.** Deterministic request id; concurrent test. |
| A5 | Staff (team members) could read all module records through `GET /api/ws/made`. Writes were already owner-only. | HIGH | **Fixed.** Owner-only. Verified by code (`ownerOnly`); no staff-session test, because the staff feature is still uncommitted work in another session. |
| A6 | No export, totals or document style: common requests went unanswered or to review. | HIGH (autonomy) | **Fixed.** `csv_export`, `tiles` and `doc_style` blocks, all Level 1 and tested. |
| A7 | Design was possible before the interview finished (from a free-text change). | MEDIUM | **Fixed.** Step 3 of 3: agreed notes are required. |
| A8 | Words on a card come from the AI. A Level 1 module could claim "sends emails" even though nothing sends. | MEDIUM | Prompt rule added (RT5 documents it). Proposed: show a deterministic "What it does" line built from the blocks. |
| A9 | No cross-module calculations (cash across sales, payments and bills), no date-filtered export, no per-role access to modules. | MEDIUM | Roadmap. Classified review until built. |
| A10 | No file storage, scheduled jobs, integration executor or metered-cost framework. | — | Correctly classified unsupported, so review. |
| A11 | `isolation` and `permissions` checks are structural constants, not per-module tests. | LOW | Kept: they describe guarantees enforced elsewhere. Labelled honestly in the docs. |
