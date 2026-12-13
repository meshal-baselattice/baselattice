# Customer experience audit

Screens observed in headless Chrome (desktop 1360px, phone 390px) on a local server with the offline stand-in AI.

## Journey

1. **Step lock.** Before the interview is agreed, Made for you shows Rodo saying why, with three steps: business ✓, what you need (with the next action), made for you. *Good:* one clear next action. *Fixed in this review:* previously a free-text box allowed designing too early.
2. **Designing.** A short chat. Rodo's messages arrive at his real stages (reading, working out modules, checking capabilities, writing, risk and cost), with "Reading now" cycling the owner's actual agreed notes, a typing indicator, and a progress bar that stops at 95% until he answers. *Honest:* the stage timing is approximate; the content is real.
3. **Result.** Rodo's message, counted from server states: "4 are ready to use now. 2 have an extra that waits for the team… Nothing has been bought or charged." *Good:* it never comes from the AI's own claim.
4. **Cards.** Name, a quiet status word, one sentence, a full-width action. Held extras: "One extra waits for the team. The rest works now."
5. **Detail.** A checklist (✓/◌), cost (Included / To be confirmed), "The module is not active yet" when true, actions by state, history.
6. **Module page.** Tiles, search, Download CSV, add or edit, document as PDF, and the Test mode banner in previews.

## Issues

| Issue | Severity | Status |
|---|---|---|
| Test mode card promised reminders that don't exist | CRITICAL | Fixed |
| Designing showed a static line for 20–40 s | MEDIUM | Fixed (chat loader) |
| Made for you reachable before the interview | MEDIUM | Fixed |
| Detail checklist is long for simple modules (7 ticks) | LOW | Proposed: collapse passed checks into "All checks passed ✓" with an expand |
| Card words come from the AI (could over-claim) | MEDIUM | Prompt rule; deterministic line proposed |
| "Not software" list can repeat a held feature (e-sign) | LOW | Proposed: drop "cannot" items that match a held feature |
| No "Customize" on Ready cards | LOW | "Tell Rodo" box serves this; a per-card "Change" link is proposed |

## Special situations

| Situation | What happens now |
|---|---|
| User closes the page while designing | The request finishes on the server and the result is saved; the next visit shows the cards. |
| Design takes longer than 40 s | The bar holds at 95% with the typing indicator. An error shows "Rodo could not design your modules just now. Please try again." |
| Activation refused | A plain message from the server, for example "This module needs the team's review before it can be used." |
| Request declined by the team | The status becomes "Not possible yet", with the team's note in the history. |
| Customer changes their mind | Switch off (records kept), Remove (records kept), Go back to version N. |
| Modify an active module | "Tell Rodo". Level 1 changes apply as a new version; anything else waits in "Version N is waiting" while the live one keeps running. |
| Why can't Rodo do X? | The detail page names the capability and its state in plain words. |
