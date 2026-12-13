# Module lifecycle

Record type `made_module` (one per module key and workspace), with fields `key, version, status, spec, decision, history[≤40], previous {version, spec, decision}, next {version, spec, decision, status}, request {id, at}, revision`.

## States

```
REQUESTED → UNDERSTANDING → CAPABILITY_DISCOVERY → SOLUTION_PREPARED → RISK_ASSESSMENT     (inside one design call)
  ├─ READY ─────────────► ACTIVE ⇄ DISABLED
  ├─ TEST_MODE → TESTING → (AWAITING_CUSTOMER) → ACTIVE  |  → AWAITING_INTERNAL_REVIEW
  └─ REVIEW_REQUIRED → AWAITING_INTERNAL_REVIEW → APPROVED → ACTIVE (only if the platform now supports it)
                                               └→ BLOCKED
  any → RETIRED (final; records kept)          VALIDATION_FAILED: reserved for a failed re-check
```

The first five states happen inside one server request (the design call) and are not stored separately. The stored history starts at the decision. This avoids half-finished records when a call fails.

## Transitions

Allowed transitions are in `TRANSITIONS` (`server/made.js`). Any other move returns 409. Every move appends a history entry `{at, from, to, by: owner|policy|team|system, note}`.

## Versioning and rollback

- A redesign of a **live** module that is still Level 1 becomes the new version at once. The old one is kept in `previous`, and "Go back to version N" swaps them.
- A redesign that needs a preview or a review is stored in `next`, and the live version keeps running.
- Records are never migrated. Fields that a version drops stay in the stored values and come back if the owner rolls back.

## Sandbox

Records created while a module is in preview carry `sandbox: true` and are shown only in the preview. Sample records also carry `sample: true`. Approval deletes them. Live screens never show sandbox records.

## Concurrency

Every write sends the record's revision. A stale write returns 409 ("This module changed in another window"). The team's answer is synced from the change request when the owner opens the page, again with a revision check.

## Migration

Workspaces that switched modules on before 13 December (`profile.made`) are converted once into ACTIVE v1 records on their next visit.
