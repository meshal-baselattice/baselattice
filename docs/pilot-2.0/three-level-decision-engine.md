# Three-level decision engine

Source: `server/policy.js` (`decide`, `judgeCapability`). The engine is deterministic: the same module and registry always give the same level.

## Inputs

- The checked module spec (entities, blocks used, `needs` with `essential`).
- The smoke test result.
- The registry.
- `ai_level` (Rodo's `level_hint`), which is **recorded only**.

## Checks (all listed on the module's detail page)

| Check | Fails to |
|---|---|
| schema: the design has usable entities | review |
| smoke: sample records save and documents fill | test |
| conflict: no clash with other modules | review |
| isolation, permissions | review (both always pass today) |
| cost: every essential capability is `included` | review |
| capabilities: none of them needs review | review |

## Levels

| Level | Status | When | What happens |
|---|---|---|---|
| 1 Instant | READY → ACTIVE | Every check passes and only instant capabilities are used | Switches on by itself and is logged. |
| 2 Test | TEST_MODE | A capability needs a try first, or the smoke test failed | Isolated preview with sandbox records. The owner approves. If any capability needs team testing, it goes to the team instead. |
| 3 Review | REVIEW_REQUIRED | Anything unapproved, unknown, metered, unpriced or high-sensitivity | Nothing runs. The owner can send a request to the team. |

## Features

A **non-essential** need does not decide the module's level. The module goes live, and that feature is listed as held back, with its own "Ask the team" request. Example: a content planner is Level 1, and automatic publishing to Instagram or YouTube is a held-back Level 3 feature.

## Guarantees (tested)

- A hint of 1 cannot lower a Level 3 module, and a hint of 3 does not raise a Level 1 module.
- An unknown capability means review.
- A failed or missing smoke test never means instant.
- Customer approval re-runs `decide`. If the result is now review, the module moves to REVIEW_REQUIRED.
