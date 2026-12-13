# Case study: "Product Image Studio"

**Request:** "Clean product image backgrounds for my shop."

## What Rodo designs

An `image_studio` module with an Images list (product, style, ready). Its needs:

- `files` (essential): upload and keep photos.
- `image_edit` (essential): remove backgrounds and resize.

## What the policy decides

| Check | Result |
|---|---|
| schema, smoke, isolation, permissions | pass |
| cost | **fail**: files are metered and image editing has unknown cost |
| capabilities | **fail**: both are unsupported |

Result: **Level 3, REVIEW_REQUIRED.** No records can be added, there is no preview, and no provider is contacted. The detail page shows ◌ against both needs and "Cost: to be confirmed by the team".

## Owner sends it to the team

A `change_request` (kind feature) is created with the purpose, needs with registry states, the decision reasons, the record shape, and the module version and registry version. Then the team is notified and the module moves to AWAITING_INTERNAL_REVIEW. The request is recorded before the status changes.

## Team approves in Admin

The module moves to APPROVED, but "Switch on" still refuses: "The team approved it. It switches on once this is set up…". It goes live only when engineering ships file storage and an image capability, and the registry marks them approved with a verified cost model.

## Why not Level 2 with a provider?

No image provider has a verified price, data-processing review or storage isolation in this platform. Showing an example rate would be a guessed price, which the spec forbids.
