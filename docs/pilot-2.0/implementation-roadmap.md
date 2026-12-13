# Implementation roadmap

## Done (local, not committed, not deployed)

| Phase | Delivered |
|---|---|
| 1 Audit | `current-state-audit.md` |
| 2 Architecture | `pilot-architecture.md`, registry, engine and lifecycle docs |
| 3 Safe foundation | `server/capabilities.js`, `server/policy.js`, the lifecycle in `server/made.js` |
| 4 Level 1 PoC | Clients, Contracts, Notes and Content planner switch on by themselves |
| 5 Level 2 PoC | Subscriptions with reminders: preview, sample data, approve, samples removed |
| 6 Level 3 PoC | Product Image Studio: review request through `change_request`, Admin approval synced, activation still guarded |
| 7 UX | Cards, detail checklist, cost line, sandbox banner, phone layout |

Tests: 217/217 (Node 20). The Lambda bundle loads.

## Next

1. **Verify on test with the live AI.** Ask for a scheduler, image studio, KYC and contract PDF, and check the levels. Needs an explicit yes to deploy.
2. **Admin view of module requests.** Show module spec, needs and decision next to the change request (Admin app, branch `module/admin`).
3. **In-app reminders capability.** Wire `reminders` into Rodo's attention list (rodo-watch, read-only) so Level 2 modules gain real behaviour.
4. **Per-role permissions** for made modules (staff read and write by module).
5. **File storage** (S3, per-workspace prefix, scanning, size limits), which unlocks `files`, then KYC documents and images.
6. **Metered capability framework.** Price source, budget per workspace, reserve-first usage. Required before any image, video or AI-recurring work.
7. **Integration executor** (OAuth vault, per-connection review) for social publishing and email.

Each step adds registry entries through reviewed code. Rodo never adds them himself.
