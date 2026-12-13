# Security and tenant isolation

| Threat | Control |
|---|---|
| AI writes code or markup that runs | Specs are data. Fixed field types. Every value is escaped by the renderer. Templates allow `{{field}}` only. |
| AI over-claims what is safe | `decide` ignores `level_hint`. Registry entries outside the registry mean review. |
| Prompt injection from requirements or files | The system prompt tells Rodo to treat requirements as information. Output is validated by schema whatever it says. |
| Cross-tenant read or write | Pilot id comes from the signed session. All keys are `S#<pilot>`. Tested: another workspace gets 404 on module actions and records. |
| Staff or teammates changing modules | `ownerOnly` on every module route. |
| Lost updates | Revision-checked writes return 409. |
| Sandbox data leaking into real data | `sandbox` flag. Live screens filter it out. Approval deletes sample records. A record cannot move between sandbox and live. |
| Review bypass | `activate` from APPROVED re-runs `decide` and refuses if the platform still cannot do it. Admin approval alone switches nothing on. |
| Excessive records | Limits per list (2,000), per module, and per field. |
| Audit | Module history (≤40 entries) plus the record_change memory log of every mutation. |

Open items: per-role permissions for modules (owner only today); file scanning if files are ever approved.
