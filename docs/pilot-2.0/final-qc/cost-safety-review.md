# Cost safety review

| Cost source | Enforcement | Evidence | Verdict |
|---|---|---|---|
| Rodo's design call (AI) | `assistantCall` reserves worst-case spend atomically against the daily, monthly and per-workspace limits before calling; `LimitError` returns 503 | `server/ai.js`, `store.reserveSpend`, `test/api.test.js:188-194` | Enforced, hard limit |
| Repeated designs | 6 an hour and 20 a day per workspace | `server/made.js` `limited(...)` | Enforced |
| Review requests | 10 a day; one per module version or feature (idempotent) | `made.js`; idempotency test | Enforced |
| Level 1 and 2 modules | No metered work: records, browser-side totals, export, print | Registry `cost: included` | No spend |
| Sample data | Deterministic, no AI | `sampleValues` | No spend |
| Paid capabilities (files, AI images, payments…) | Registry `cost` ≠ included means review; `activate` re-runs the policy, so team approval cannot switch them on | `policy.js`; review test | Disabled until a budget exists |
| Background jobs | None per module, so nothing can continue after suspension | — | N/A |

Prices are never shown. The registry holds only a cost model.

Before any metered capability is approved:
1. A verified price with its source and date.
2. A per-workspace budget enforced reserve-first (as with `reserveSpend`), not an alert.
3. Settlement of failed jobs.
4. Idempotent job ids against retries.
5. A kill switch per capability.
