# Autonomy potential review

Question: is Rodo doing everything it safely can on its own?

## Unlocked in this review (Level 1, automatic, tested)

| Ability | Why it is safe | Evidence |
|---|---|---|
| Totals and counts above a list (`tiles`) | Arithmetic in the page over the module's own records. Fields are validated, and sums allowed only on money or number fields. | `made.test.js` "tiles, document colour…", `scenarios.test.js` S2 |
| Spreadsheet export (`csv_export`) | Built in the browser from records the owner can already see. Formula injection is neutralised (cells starting with `=+-@` get a leading quote). | Code: `made.js` `csv()`. Scenario S3 |
| Document heading colour (`doc_style`) | Only `#rrggbb` is accepted, applied as a CSS variable. | `scenarios.test.js` S1, RT3 |

## Already automatic and correct

Custom entities and fields, choices, links between lists, start/end status, overdue status, printable documents, attendance or task trackers, customer tables. These all go live with no customer testing when the checks pass (S4, S9).

## Where autonomy was excessive

- **Reminders** were promised without an implementation (fixed: A1).
- **The AI's own words** on cards (A8): mitigated, with a further fix proposed.

## Still limited, and why that is right for now

| Request | Limit | What would unlock it safely |
|---|---|---|
| Cash across several modules | No cross-entity formulas | A "rollup" block: sums of another module's money field through a link. Deterministic, Level 1 once tested. |
| Export a date range | Export takes the whole list | Export the current search or filter. Small client change, Level 1. |
| Reports every Monday | No per-module jobs, no business email | Scheduled jobs on the existing worker, plus a verified sender and per-workspace caps. Level 2 or 3. |
| Image editing | No file storage | S3 per-workspace prefix, scanning, size limits. Then local resize as Level 1 and paid AI edits as Level 3 with a budget. |
| Team access to modules | Owner only | Per-module role grants, using the staff permission model once it is committed. |
| Conversational edits to a preview | The redesign is module-wide | Already possible through "Tell Rodo". A preview-scoped change box is proposed. |

## Not recommended

Sandboxed AI coding of new capabilities. A capability must arrive as reviewed code with tests and a registry entry. AI help in writing that code is fine. Self-deployment is not.
