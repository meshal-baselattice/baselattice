# Cost governance

## Principles

1. **No fake prices.** The registry stores a cost *model* (included, metered or unknown) and never a number. The page says "Included" or "To be confirmed by the team before anything is switched on. Nothing is charged meanwhile."
2. **Unknown cost means review.** Metered or unknown cost can never go live by itself.
3. **The existing AI budget covers design.** Designing uses `assistantCall`, which reserves worst-case spend against the daily, monthly and per-workspace limits before calling the model.
4. **Rate limits on top.** Each workspace gets 6 designs an hour and 20 a day, plus 10 review requests a day.

## What costs money today

| Action | Cost | Bound |
|---|---|---|
| Rodo designs or redesigns | One model call | Budget reservation plus rate limits |
| Level 1 or 2 module use | Storage of small records only | 2,000 records per list, 8 modules |
| Sample data | None (deterministic, no AI) | 3 records per entity |
| Review request | None | 10 a day |

## Before any metered capability is approved (team checklist)

- A verified price from the provider's own page, with its date.
- A budget per workspace and a hard stop, using the same reserve-first pattern as `reserveSpend`.
- Usage recorded per workspace for billing review.
- Who pays: included in the plan, passed through, or credits.
