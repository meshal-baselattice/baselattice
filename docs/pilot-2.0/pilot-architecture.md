# Pilot 2.0 architecture

```
 owner ──chat──► Rodo (AI) ──design JSON──► designSpec (strict schema) ──► smokeTest (sample records + templates)
                                                                              │
                         capability registry (versioned) ──► policy.decide ◄──┘   (deterministic; AI hint recorded only)
                                                                │
                     ┌──────────────── instant ─────────────────┼──────────── test ───────────┬──────── review ────────┐
                     ▼                                          ▼                             ▼                        ▼
               READY → ACTIVE                         TEST_MODE → TESTING              REVIEW_REQUIRED      feature held back
               (drawn by made.js)                     (sandbox records only)           → change_request     (module still live)
                                                      → owner approves → ACTIVE        → Admin → APPROVED/BLOCKED
```

## Components

| Component | File | Responsibility |
|---|---|---|
| Design schema and validation | `server/made.js` (`DESIGN_SCHEMA`, `designSpec`) | The only shape a module may take. Unknown types, broken links and oversized templates are dropped or refused. |
| Smoke test | `server/made.js` (`smokeTest`) | Builds two sample records per entity, validates them against the spec, and checks that every `{{placeholder}}` in a document can be filled. |
| Capability registry | `server/capabilities.js` | Lists what may be built from, with availability, activation, cost model, sensitivity and testing owner. Versioned with `REGISTRY_VERSION`. |
| Policy engine | `server/policy.js` (`decide`) | A pure function from (module, smoke result, registry) to level, status, checks, reasons and features. |
| Lifecycle routes | `server/made.js` (`installMadeRoutes`) | Design, sample, approve, request, disable, enable, activate, rollback, apply-update and retire. Every write is a revision-checked `wsUpdate`. |
| Renderer | `public/app/assets/made.js` | Draws cards, details, previews, lists, forms and documents from the spec. It never decides a state. |
| Review queue | `change_request` + `notifyChangeRequest` + Admin | The human decision for Level 3. |

## Rules

- **Data, never code.** Rodo cannot add a field type, block, route or job. New abilities enter only through the registry, as reviewed code.
- **The server decides.** The client shows `status`, and every action is checked again on the server against the transition table.
- **One table.** A module is a record, and so is each of its rows. There are no per-tenant tables or migrations.
- **Nothing billable runs automatically.** Every registry entry whose cost is not `included` forces review.
