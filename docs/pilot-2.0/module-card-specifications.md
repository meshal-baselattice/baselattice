# Module card specifications

Implemented in `public/app/assets/made.js` (`card`, `detail`) and `made.css` (`.mf-card*`).

## Card

- Header: icon tile (from the spec's `icon`), name (from the spec), and the status word right-aligned, quiet, 12px/600. Tones: Ready uses the accent colour, Test mode blue, Review or Setup amber, the others muted.
- Body: exactly one sentence (`state(m).line`).
- Footer: a full-width action. Primary (filled) only for Ready.
- If an update waits: the small line "A new version is ready to look at."
- Grid: `repeat(auto-fill, minmax(260px, 1fr))`. One column on phones.

## Detail

- Back link, the card at large size, Rodo's `why` in the avatar strip.
- Checklist: the server's checks (labels in `CHECK_WORD`), then each essential need with its registry state.
- Cost row. A not-active note. Date sent to the team.
- Actions by status: ACTIVE (open, roll back, use update, switch off), TEST_MODE (sample, open preview), TESTING (open preview, approve), REVIEW_REQUIRED (send to team), APPROVED (switch on), DISABLED (switch back on).
- Sections: Extra features, Version waiting, What it keeps, History.
- Remove: an in-page confirm ("Its records are kept").

## Accessibility

Status is text, not colour alone. Checklist marks are `aria-hidden`, and the words carry the meaning. Errors use `role="alert"`. The sandbox banner uses `role="note"`.
