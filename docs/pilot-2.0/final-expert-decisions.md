# Final expert decisions

1. **Modules are data, never generated code.** Rodo composes from fixed field types and blocks. That makes "no code change and no deploy" safe for anything the blocks cover, and impossible for anything else.
2. **One table, labels on top.** No dynamic tables or migrations. A fixed `base` and `role` flag keep customers and vendors, and sales and purchases, in one shape.
3. **The server decides the level; the AI only suggests.** `decide` is deterministic and tested, and the AI's hint is stored for audit.
4. **Unknown means review.** Unknown capability, unknown cost or high sensitivity always goes to review. A discovered provider is never trusted automatically.
5. **Features can be held separately.** The safe part of a module goes live while risky extras (publishing, e-signing) wait. Customers get value now without a false promise.
6. **The preview is real but isolated.** Sandbox records in the same table, filtered and deleted on approval. No second environment to maintain.
7. **Reuse the review queue.** Level 3 creates a `change_request` that the team already handles in Admin. Team approval is necessary but not sufficient: the platform must support the need.
8. **No prices without a verified source.** "To be confirmed" is the honest answer.
9. **Nothing deployed or bought.** All of this was built and validated locally (mock AI, in-memory store). Deploying to test and live needs the owner's explicit yes.
10. **Image Studio is Level 3 today.** The scheduler is a Level 1 planner with Level 3 publishing.
