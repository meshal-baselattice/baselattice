# Modules as data: the module config spec

Status: agreed direction, 13 December 2026. Nothing in this spec is built yet (see "Build order").
Every app follows it: the web pilot, admin, and the iPhone app (`baselattice-app`).

## 1. The idea in one paragraph

Each client gets the modules their business needs, agreed in conversation with Rodo. A module is
**data, not code**: a config that says which records exist, which fields they have, which are
required, how they are shown, which reports and actions they offer and who may do what. Rodo (the
AI) drafts that config from the agreed requirements, plain code checks it, the team approves it,
and it is published as a new version for that one workspace. The web and the iPhone app each have
one generic renderer that draws any published config with a fixed set of building blocks. Adding a
module or changing a client's fields never needs a web or app release.

```
Chat with Rodo ─▶ requirement records ─▶ AI config proposal ─▶ validator ─▶ team review ─▶ published version
                  (owner taps Add)        (structured output)   (plain code)   (admin)          │
                                                                                                ▼
                                          web renderer  ◀── GET /api/ws/manifest ──▶  iPhone renderer
```

## 2. Rules every session follows

1. **Never hand-build a screen for an optional module.** Extend the config, or add a building
   block (rule 4). Core screens that every client has (Today, Tasks, Money, Team, Rodo chat,
   Settings) stay hand-built.
2. **The AI chooses; it never writes code.** It may choose fields, required/optional, labels,
   views, home tiles, reports and permissions, only from the lists in this spec. It never writes
   HTML, CSS, Swift, SQL or JavaScript, and never picks colours or fonts (the brand theme is fixed).
3. **The server is the source of truth.** It validates every record against the workspace's
   merged schema and checks every permission. A renderer hiding a button is not security.
4. **The lists of field kinds, views, blocks and actions are closed.** To add one: update this
   spec first, build it in the server, the web renderer and the iPhone renderer, and say in your
   reply that the other apps need it too. Until a renderer knows a new kind, it shows the fallback
   (section 9).
5. **Business logic stays on the server.** Totals, tax, stock moves, aging, numbering and credit
   notes are computed by server code (`workspace.js`, `wholesale.js`, `money.js`). Renderers send
   forms and show results; they never compute business figures.
6. **Additive changes only.** Field keys are never renamed or reused. To retire a field, hide it.
   Labels can change freely. This keeps old records, old app versions and the other apps working.
7. **Each published config is a version.** Changes go live as a new version and can be rolled back.

## 3. Three layers

| Layer | Lives in | Changed by | Example |
|---|---|---|---|
| Base types | `TYPES` in `server/workspace.js` | developers | `product` has name, sku, price, stock |
| Module catalogue | `MODULES`, `MODULE_TYPES` in `server/workspace.js`, plus registered actions | developers | `wholesale` brings `category`, `price_list` and the receive, quote and credit actions |
| Workspace config | stored per workspace, versioned | Rodo proposes, team approves | Client A: products need a photo, show products as a gallery, call customers "Shops" |

The **merged schema** for a workspace is the base types of its enabled modules with that
workspace's config applied. The server validates records against it, and the manifest is built
from it.

## 4. Workspace config format

```json
{
  "version": 3,
  "modules": ["sales", "catalog", "wholesale"],
  "types": {
    "product": {
      "label": "Product", "plural": "Products",
      "add":    [{ "key": "c_image", "label": "Photo", "kind": "image", "required": true }],
      "change": { "barcode": { "required": true }, "retail_price": { "label": "Shelf price" } },
      "hide":   ["age_group"],
      "view":   { "kind": "gallery", "title": "name", "subtitle": "sku", "value": "stock", "image": "c_image", "sort": "name" },
      "detail": ["c_image", "name", "sku", "barcode", "price", "retail_price", "stock", "reorder_at", "notes"]
    },
    "customer": { "label": "Shop", "plural": "Shops" }
  },
  "home": ["payments_due", "low_stock"],
  "reports": [ { "id": "low_stock", "title": "Running low", "...": "see section 7" } ],
  "access": {
    "member": { "product": ["view"], "invoice": ["view", "add"], "reports": ["low_stock"] }
  },
  "notes": "Why this version: owner sells by picture to shops; agreed in requirements r_12, r_15."
}
```

- `modules`: optional modules from `MODULES`. Dependencies are added by `withModuleDeps`.
- `types.<type>.add`: new fields. **Custom keys start with `c_`** so they never collide with a base
  field added later. Up to 20 custom fields per type.
- `types.<type>.change`: may change `label`, `required`, `help`, `values` (enum only, adding values
  only), `default`. May not change `kind`.
- `types.<type>.hide`: hides base or custom fields from forms and lists. Data is kept.
- `types.<type>.view`: how lists of this type are shown (section 6).
- `types.<type>.detail`: field order on the detail screen and form. Fields not listed come after.
- `home`: report ids shown as tiles on Today, in order (up to 6).
- `access`: what each role may do (section 8). The owner may do everything.
- `notes`: a plain-language reason, shown to the team in review.

## 5. Field kinds (closed list)

| Kind | Stored as | Options | Exists today |
|---|---|---|---|
| `text` | string | `max` (≤ 2000), `multiline` | yes (`T`) |
| `number` | number | `min`, `max`, `decimals` | yes (`N`) |
| `money` | number, in the record's or workspace's currency | | stored as `N` today; new as a display kind |
| `date` | `YYYY-MM-DD` | | yes (`D`) |
| `datetime` | ISO time | | yes (`DT`) |
| `enum` | string | `values`, `default` | yes (`E`) |
| `ref` | record id | `type` (the record type it points to) | yes (`REF`) |
| `bool` | true/false | | new |
| `email`, `phone` | string | | text today; new as kinds so renderers use the right keyboard and link |
| `image` | file id (an uploaded image) | `maxCount` (1–5) | new |
| `file` | file id | `accept` (pdf, csv, xlsx, image) | new |
| `lines` | array of `{ ref, name, qty, price, … }` | `ref` type (usually `product`) | written by wholesale routes today; new as an editable kind |

Every field also has `key`, `label`, `required` (default false) and optional `help` (≤ 140
characters).

**Required fields and old records.** `required` applies when a record is added or edited. Records
saved before a field became required stay valid. The manifest reports how many are missing it, and
the renderer can list them ("12 products are missing a photo").

## 6. Views and report blocks (closed list)

List views (`types.<type>.view.kind`):

| View | Use when | Settings |
|---|---|---|
| `list` | default; most records | `title`, `subtitle`, `value`, `badge` (an enum field), `sort`, `group` |
| `table` | many numeric columns, mostly web | `columns` (≤ 6 on web; the iPhone shows it as `list`) |
| `gallery` | records with an `image` field | `title`, `subtitle`, `value`, `image` |
| `board` | records moved through an enum status | `status` (enum field), `title`, `value` |

Report blocks (section 7): `stat` (one number, optional comparison), `list` (rows with a value),
`table`, `bar`, `line`.

Every view also gets search, filters on enum and date fields, the detail screen and the form, built
from the merged schema.

## 7. Reports

A report is a small query on one record type, run by the server. It is never SQL or code.

```json
{
  "id": "payments_due",
  "title": "Payments due",
  "source": "invoice",
  "filter": [["status", "!=", "paid"], ["due", "<=", "$today+7d"]],
  "group": null,
  "measure": { "op": "sum", "field": "amount" },
  "show": { "block": "stat", "detail": { "block": "list", "title": "customer", "value": "amount", "sort": "due" } }
}
```

- `filter` operators: `=`, `!=`, `<`, `<=`, `>`, `>=`, `in`, `empty`, `notEmpty`. A value may be a
  literal, `$today`, `$today±Nd`, `$monthStart`, or `$<field>` to compare two fields of the same
  record (for example `["stock", "<=", "$reorder_at"]`).
- `group`: a field, or `month:<date field>`.
- `measure.op`: `count`, `sum`, `avg`, `min`, `max`.
- `sort`, `limit` (≤ 200).
- The server returns the computed blocks at `GET /api/ws/reports/<id>`. Renderers only draw them.

Questions the owner asks every day ("Which customers have payments due?") are answered by Rodo with
its tools at runtime, under the asker's permissions. A question becomes a report only when the owner
wants to see it without asking.

## 8. Access

Roles: `owner` and `member` today (see `server/team.js`); more can be added later through this
spec. Per type, a role may have `view`, `add`, `edit`, `delete`, `approve`. Per report, a role
either sees it or not. The owner may do everything. The manifest is built per user, so it already
holds only what that user may see and do. The server checks the same rules on every request, and
Rodo's answers and actions follow them too.

## 9. The manifest (what renderers read)

`GET /api/ws/manifest` returns the merged, permission-filtered config for the signed-in user:

```json
{
  "manifestVersion": 1,
  "configVersion": 3,
  "stage": "live",
  "modules": [
    { "id": "wholesale", "title": "Wholesale", "icon": "shippingbox",
      "types": ["product", "customer", "category", "price_list"],
      "actions": ["wholesale.receive", "wholesale.quote", "wholesale.credit"] }
  ],
  "types": {
    "product": {
      "label": "Product", "plural": "Products",
      "fields": [
        { "key": "c_image", "label": "Photo", "kind": "image", "required": true, "missing": 12 },
        { "key": "name", "label": "Name", "kind": "text", "required": true, "max": 160 }
      ],
      "view": { "kind": "gallery", "title": "name", "subtitle": "sku", "value": "stock", "image": "c_image" },
      "can": ["view", "add", "edit"]
    }
  },
  "actions": {
    "wholesale.receive": { "label": "Receive stock", "endpoint": "/api/ws/wholesale/receive",
      "form": [{ "key": "supplier", "kind": "ref", "type": "supplier", "required": true }, { "key": "lines", "kind": "lines", "ref": "product" }] }
  },
  "home": [{ "id": "payments_due", "title": "Payments due", "block": "stat" }],
  "reports": [{ "id": "low_stock", "title": "Running low" }]
}
```

- `icon` is an SF Symbol name. The web maps it to its own icon set, so keep to common symbols.
- `stage` is the journey stage (`pilot`, `submitted`, `preparing`, `ready`, `live`; see
  `server/journey.js` in BaseLattice-pilot). Renderers show the matching home state: Pilot shows
  Rodo, the core pack and the Setup card; submitted and preparing show "We're preparing your
  modules" and the estimate; ready shows "Your modules are ready"; live shows the module launcher.
- **Fallback.** A renderer that meets a field kind, view, block or action it does not know shows it
  read-only as plain text, or as "Open on the web / Ask Rodo", and never crashes. `manifestVersion`
  goes up only for a change that old renderers cannot fall back from.
- Generic record writes keep using the existing `/api/ws` record routes; the server validates them
  against the merged schema.

## 10. Actions

An action is server code registered in the catalogue (for example the wholesale receive, quote,
consignment, credit and cancel routes in `server/wholesale.js`). Each registered action declares its
id, label, endpoint, form fields and which record types it belongs to. The config may switch actions
on or off and relabel them. It can never create one: a new action is a development task, recorded
as a change request.

### 10a. Scheduled Rodo runs (built 17 Dec 2026, made modules)

A made module whose design lists the capability `ai_recurring` can have **one daily run**: Rodo adds
up to `count` new records to one of the module's lists, once a day, from the owner's brief. Example:
the Content module adds five Instagram and YouTube drafts every morning.

- **Switched on by the team.** `ai_recurring` is paid AI work, so the policy holds it as a feature
  waiting for review. It works only once the team marks the feature's request
  (`change_request` `mr-<module>-ai_recurring`) *Accepted* or *Live* in admin. The owner then turns the
  run on and off.
- **Stored on the module record** (`made_module.run`): `on`, `entity` (the list it adds to), `count`
  (1 to 10), `hour` (0 to 23, in the workspace's time zone), `brief` (the owner's words, at most 1,500
  characters), `web` (look up what is current on the web first), `daily_usd` (0.10 to 5.00, the most
  one day may cost), and the last 20 runs: when, by schedule or by the owner, how many records,
  cost in US dollars, web searches, and a note.
- **What Rodo writes.** Only text, long text, links, dates, yes/no and choices. Never numbers or money
  (no invented figures), never links to other records, and any choice field named like *status*,
  *state* or *stage* starts at its first option (for example Draft), so a person reviews every record.
  Records are validated like any other (section 2, rule 3) and carry `made_by: "rodo"`.
- **What Rodo reads.** The brief, the business name and the module's latest records of every list
  (for example post results with views and likes), so it repeats what worked and avoids repeats.
- **Cost.** One AI call per run (plus up to 3 web searches at US$0.01 each), reserved against the
  platform's AI limits and skipped when the worst case would pass today's `daily_usd`. If the web
  search fails, the run goes ahead once without it and says so.
- **Nothing leaves the workspace.** A run never publishes, sends or posts. Publishing (for example
  to Instagram or YouTube) is a separate capability (`social_publish`).
- **Renderers.** The web shows a "Daily Rodo run" panel on the module page: switch, settings, *Run
  now* and the recent runs. A renderer that does not know `run` shows nothing for it (the iPhone app
  links to the web).
- Routes: `POST /api/ws/made/m/<key>/run` (settings), `POST /api/ws/made/m/<key>/run/now`. The
  hourly worker sweep runs what is due.

## 11. How a config is made

1. **Requirements.** Rodo talks with the owner and reads their sample files, and proposes
   requirement records (`kind`: module, workflow, report, question, file, access, open_question).
   The owner taps Add to agree each one. This is built (`server/assistant.js`, `server/journey.js`).
2. **Proposal.** An AI call turns the agreed requirements, the sample files' fields and the current
   config into a proposed new config. It uses structured output against a strict JSON schema of
   section 4 (the same pattern as `MODULES_SCHEMA` in `server/workspace.js`), so it can only use the
   allowed kinds, views and blocks. The proposal lists which requirement each change comes from,
   and which requirements it could not meet with config (these become development tasks).
3. **Validation** (plain code, no AI). Known kinds, views, blocks, actions and types only; custom
   keys start with `c_` and are unique; no `kind` changes; no removing a field that holds data
   (hide it); limits respected; every `$field` and `ref` points to a field or type that exists.
4. **Review** in admin. The team sees a before/after view of the forms, lists and reports, the
   reasons, and the requirements behind each change. They approve, edit or reject, and set the
   estimate and credit impact.
5. **Publish.** The approved config is saved as the next version. The previous versions are kept
   for roll back. The owner is told when their modules are ready.

**Later, not now:** low-risk changes (relabel, hide a field, reorder home tiles, add an optional
field) may publish without review once the team trusts the proposals. Anything that adds a required
field, changes access, enables a module or adds a report stays reviewed.

Change requests after go-live (`change_request` records) follow the same steps 2–5.

## 12. Who builds what

| Part | App and folder |
|---|---|
| Merged schema, record validation, manifest, report runner, proposal call | Pilot (`BaseLattice-pilot`, `server/workspace.js` and new files) |
| Config storage and versions | Shared (`server/store.js`): a `SHARED:` change |
| Review, publish and roll back screens | Admin (`BaseLattice-admin`) |
| Web renderer | Pilot (`public/app/assets/*`) |
| iPhone renderer | `baselattice-app` |
| This spec | Core (`BaseLattice/docs/module-config/SPEC.md`), reached by the others through `git merge plan-chat-pilot` |

## 13. Build order

1. Pilot server: config storage, merged schema, validation against it, `GET /api/ws/manifest`.
   Workspaces without a config get a manifest built from today's `TYPES` and modules, so nothing
   changes for them.
2. Web and iPhone renderers: module launcher, `list`/`gallery` views, detail, form, existing
   field kinds, fallback. Wholesale is the first module drawn from the manifest.
3. New field kinds: `image`, `bool`, `lines`; then `board`, `table`.
4. Reports: runner and blocks, home tiles.
5. Proposal call and validator; admin review and publish.
6. Access per role from the config.

## 14. Open questions

- How many config changes are included in the three-month offer, and what counts against usage
  credits (to settle with the credits decision).
- Whether the owner can make small changes themselves (rename a label, hide a field) without review.
- Image storage and size limits, and whether images count against a file allowance.
- More roles than owner and member (for example sales rep, warehouse).
