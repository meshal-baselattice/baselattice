# Capability registry

Source: `server/capabilities.js`, version `2026-12-13.1`.

## Fields

| Field | Values | Meaning |
|---|---|---|
| `availability` | approved · setup · discoverable · unsupported | Approved means tested here and running today. Setup means a provider exists but must be connected. Discoverable means a provider is known but not approved. Unsupported means it needs new engineering. |
| `activation` | instant · test · review | The highest level the capability allows by itself. |
| `cost` | included · metered · unknown | Only `included` can go live without review. A price is never guessed. |
| `sensitivity` | low · medium · high | High always means review. |
| `testing` | automatic · customer · team | Who must approve after a preview. |
| `environments` | dev · test · live | Where it may run. |

## Current entries

| Id | Availability | Activation | Cost | Notes |
|---|---|---|---|---|
| records, period, due, document, counts | approved | instant | included | The tested renderer's blocks. |
| reminders | unsupported | test | included | Not wired yet (fixed in final QC; was wrongly approved). |
| csv_export, tiles, doc_style | approved | instant | included | Added in final QC. |
| email | setup | review | included | Today email covers sign-in and notices only. A verified sender is needed. |
| files | unsupported | review | metered | No storage yet. |
| image_edit | unsupported | review | unknown | Needs files and an image service. |
| ai_generation | discoverable | review | unknown | Provider prices are not verified. |
| ai_recurring | unsupported | review | metered | Needs a budget per module. |
| social_publish | discoverable | review | unknown | Meta and Google app review, plus OAuth. |
| scheduled_jobs | unsupported | review | included | No per-module jobs. |
| payments, esign, account_control | unsupported | review | — | High sensitivity. |
| external_api | unsupported | review | unknown | Every new connection is reviewed. |

## Discovery is not trust

Rodo may name any capability id in `needs`, or `other`. An id that is not in the registry is treated as unsupported. Finding a provider (on the web or by the AI) can move an entry to `discoverable` only through a reviewed code change. It never makes it `approved`.

## Changing the registry

1. A pull request edits `capabilities.js` and bumps `REGISTRY_VERSION`.
2. Tests: `test/made.test.js` covers the policy classification.
3. Every decision stores the registry version it used, so older decisions stay explainable.
