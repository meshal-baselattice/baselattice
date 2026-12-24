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
| `text` | string | `max` (≤ 2000), `multiline`; on a record's number field `number_format` (literal text with `{brand}`, `{yyyy}`, `{yy}`, `{mm}` and one `{seq:N}`) and `number_reset` (`period` or `never`): the server gives the next number on save (it continues the list's own numbers; a list with none starts from the business initials, the list's code and year and month, `SB-PO2612-01`, so two lists never start on the same number) | yes (`T`); numbering in made modules since 19 Dec 2026 |
| `number` | number | `min`, `max`, `decimals` | yes (`N`) |
| `money` | number, in the record's or workspace's currency | | stored as `N` today; new as a display kind |
| `date` | `YYYY-MM-DD` | | yes (`D`) |
| `datetime` | ISO time | | yes (`DT`) |
| `enum` | string | `values`, `default` | yes (`E`) |
| `ref` | record id | `type` (the record type it points to) | yes (`REF`) |
| `bool` | true/false | | new |
| `email`, `phone` | string | | text today; new as kinds so renderers use the right keyboard and link |
| `image` | file id (an uploaded image) | `maxCount` (1–5) | yes in made modules, one photo (`img-…` id; `POST /api/ws/made/image`, `GET /api/ws/made/image/:id`), 19 Dec 2026; `maxCount` later |
| `file` | `{ id, name, size, type }` (`doc-…` id) | | yes in made modules, 19 Dec 2026: any kind of file up to 3 MB, kept in 300 KB parts (`POST /api/ws/made/file` with the bytes and an `X-File-Name` header, `GET /api/ws/made/file/:id`; PDFs and photos open in place, anything else downloads) |
| `lines` | array of row objects | `columns`: up to 8 row fields (`text`, `number`, `money`, `ref`, `select`, `date`), each with its own `fill_from` (from a `ref` column of the row) and `formula` (from the row's columns and the record's own typed number and money fields); `rows_from`: a `ref` column whose list fills a new record's rows; at most 100 rows | yes in made modules, 19 Dec 2026; the record's formulas add a column up with `sum(<lines>.<column>)`; a document paragraph holding only `{{<lines>}}` prints the rows as a table; `rows_from` and row formulas on record fields 22 Dec 2026 |

Every field also has `key`, `label`, `required` (default false) and optional `help` (≤ 140
characters).

**Filled and worked-out fields (19 Dec 2026, made modules).** Any field except `ref` and `image` may
have `fill_from: "<link field>.<field>"`: when left empty, the server copies that value from the
chosen linked record on save (the product's price into an invoice); the owner can still change it. A
`number` or `money` field may have `formula`: the server works it out on every save from the same
list's other number and money fields with `+ - * /` and brackets (`pairs * price - discount`); empty
values count as 0, and it stays empty when every value it uses is empty. Formulas are parsed, never
evaluated as code, and may use another formula field only when it comes earlier in the list (a row's
quantity, then its cost), so they never go round in a circle. `POST /api/ws/made/compute` returns what a
save would fill in and work out, so forms can show it as the owner types; renderers never compute it.

**The same items on every record (22 Dec 2026, made modules).** A row formula of a `lines` field may
also use the record's own `number` and `money` fields that are typed, not worked out: a shopping list
holds the people to serve once, and each row works out `per_person * people`. A row's own column wins
over a record field of the same key. A `lines` field may have `rows_from: "<ref column>"`: a new record
with no rows starts with one row for each record of the list that column links to (in that list's
order, not deleted, live records only for live modules), and each row then fills from it. Every
ingredient is on a new shopping list, every step on a checklist, every product on a stock count; the
owner types only what changes and removes what they do not need. The server applies it when a record
is added with no rows (so an older app gets the rows on save), and `POST /api/ws/made/compute` with
`fresh: true` returns those rows worked out, with the number a numbered field will be given, so a new
form can show them at once. A renderer that does not know `rows_from` keeps working: it shows one
empty row as before.

**Required fields and old records.** `required` applies when a record is added or edited. Records
saved before a field became required stay valid. The manifest reports how many are missing it, and
the renderer can list them ("12 products are missing a photo").

**Totals of linked records (`rollup`, 24 Dec 2026, made modules).** A `number` or `money` field may have
`rollup: { from: "<module.entity>", via: "<ref field there that points to this list>", op, field, where }`:
the server works it out every time the record is read, from the records of `from` that link to it
through `via`. `op` is `sum`, `count`, `min`, `max` or `latest` (the newest record's value); `field` is a
`number` or `money` field of `from`, or `<lines>.<column>` to add up its rows (not needed for `count`);
`where` (optional) is `{ field, op: "is" | "is_not", value }` on a select or yes/no field of `from`, so
only approved purchases count. A project's "Spent on purchases" adds up the purchases that link to it,
and its formulas (budget left, forecast profit) use that figure. A rollup is never typed and never
stored: the server leaves out a value sent for it, and the record's formulas are worked out again with
the fresh figure when it is read. Renderers show it like a formula field. A renderer that does not know
`rollup` shows the figure the server sent; a value it sends back is left out.

**Owner only (`owner_only`, 24 Dec 2026, made modules).** A field, or a whole list, may have
`owner_only: true`: the server never sends it to a teammate (not in the spec, not in the records, not to
teammate Rodo, not in a form's worked-out figures), and a teammate's save never changes it. A worked-out
field that uses an owner-only field is owner-only too, and so is a tile or a date rule on one. The
contract value, profit, margin and what people earn are typical. Nothing is needed in a renderer: a
teammate's app simply does not get those fields.

## 5b. Books and rules: quantities that move (19 Dec 2026, made modules)

A module may keep a **book**: a quantity per item, optionally per place, that other records move.
Stock is the first use (products per warehouse); the same shape fits seats, rooms or anything counted.

```json
"books": [{ "key": "stock", "label": "Stock", "item": "inventory.item", "place": "inventory.warehouse" }],
"rules": [
  { "entity": "receipt", "book": "inventory.stock", "kind": "on_hand", "sign": "add",
    "item": "items.item", "qty": "items.qty", "place": "warehouse",
    "when": { "field": "status", "values": ["Received"] }, "label": "Received" },
  { "entity": "sale", "book": "inventory.stock", "kind": "reserved", "sign": "add", "item": "items.item", "qty": "items.qty",
    "place": "warehouse", "when": { "field": "status", "values": ["Confirmed"] }, "label": "Reserved for a sale" },
  { "entity": "sale", "book": "inventory.stock", "kind": "on_hand", "sign": "remove", "item": "items.item", "qty": "items.qty",
    "place": "warehouse", "when": { "field": "status", "values": ["Shipped"] }, "label": "Shipped" }
]
```

- At most 3 books and 12 rules a module. `item` and `place` are entities; `kind` is `on_hand` or
  `reserved`; `sign` is `add` or `remove`. A rule's `item` and `qty` are fields of its entity, or
  columns of the same `lines` field (`items.item`); `item` must be a `ref` to the book's item, `qty` a
  number, `place` a `ref` to the book's place (or empty). `when` (a `select` or yes/no field and its
  values) says while which state a record counts; with no `when` it always counts (a negative
  quantity takes away).
- **Nothing is stored for a book.** The server works every figure out from the records each time they
  are read, so a changed status, an edited row or a deleted record corrects the stock by itself, and
  every movement names the record it came from.
- A `number` field on the book's item list may have `book: "<module>.<book>:on_hand|reserved|available"`
  (available = on hand − reserved). It is never typed or stored; renderers show it read-only.
- `GET /api/ws/made` gives each item record `books: [{ book, label, on_hand, reserved, available,
  by_place: [{ place, name, on_hand, reserved, available }], moves: [{ at, qty, kind, label, place?,
  source: { id, app, entity, title } }] }]` (the latest 15 moves). Renderers show it on the item's page
  and never add anything up themselves. Renderers that do not know `books` simply skip it.
- Rodo writes `books` and `rules` as JSON text in the design (like `fields`), and the server checks
  every rule: one that names a missing field, a non-number quantity or an unknown state is dropped.
- Later, with the same shape: transfers between places (one rule removes from one place, one adds to
  the other), and checks on save ("not enough stock").

## 5c. Reaching people, and handing a record over (20 Dec 2026, made modules)

Rodo can build a module that finds people and turns them into customers: he researches leads (10a), the
owner reaches each one with a tap, and a lead that says yes becomes a customer in the customers list.
Nothing here sends or calls by itself: the phone's own apps do it, and the owner taps Send.

```json
"contact": [
  { "kind": "whatsapp", "to": "phone", "text": "{{message}}" },
  { "kind": "call", "to": "phone" },
  { "kind": "email", "to": "email", "subject": "Amroud perfumes for {{name}}", "text": "{{message}}" }
],
"copy_to": { "when": { "field": "stage", "value": "Active customer" }, "to": "clients.client",
             "fields": [{ "to": "name", "from": "name" }, { "to": "phone", "from": "phone" }] }
```

- **`contact`** on an entity: at most 3 buttons. `kind` is `whatsapp`, `call` or `email`; `to` is a
  `phone` field (WhatsApp, call) or an `email` field (email) of the same list. `text` (at most 600
  characters) and `subject` (email, at most 120) are templates filled like a document (`{{field}}`,
  `{{business}}`); a drafted message usually sits in a long text field (`{{message}}`).
  - Renderers show the buttons on a saved record whose `to` field has a value, and open: WhatsApp
    `https://wa.me/<digits>?text=…`, call `tel:<number>`, email `mailto:<address>?subject=…&body=…`.
  - A phone number with a country code (`+971…` or `00971…`) opens that person's chat. Without one,
    WhatsApp opens with the message, so the owner picks the chat. The phone field's help asks for the
    country code.
  - A renderer that does not know a `kind` leaves that button out.
- **`copy_to`** on an entity: when a record reaches a state, the server adds it to another list, once.
  - `when` is a `select` field and one of its options, or a yes/no field and `yes`.
  - `to` is an entity of the same module or another (`module.entity`), never the same list.
  - `fields` pairs a field of the target (`to`) with one of the source (`from`). The two must be of the
    same kind, or the target a `text` field.
  - On save (add or change), if the record is in that state, is not a preview record and has not been
    copied, the server adds the new record. It is checked like any other, numbered when the target
    list is numbered, and carries `from: { app, entity, id }`. The source record keeps
    `copied: { to, id, at }`. The save answers with the new record as `copy`, and a `note`
    ("Added to Customers.").
  - Once only: changing the state back and forth never makes a second copy, and deleting the copy does
    not bring it back.
  - When the target module is off, or a required field of the target is empty, nothing is copied and
    the save answers with a `note` saying why ("Not added to Clients: Name is needed."). The copy
    happens on the next save that can make it.
  - Renderers show "Added to <target list>" on the source record, and any `note` from a save.
- Rodo writes `contact` and `copy_to` as JSON text in the design (like `fields`). The server drops a
  button whose `to` is not a phone or email field of the list, and a `copy_to` whose state, target or
  fields do not check out.
- **Outreach rules.** A module that reaches people outside the business:
  - keeps a stage field whose first option is where a new lead starts (`Found`), and one for a lead
    who declines (`Not interested`);
  - lets the owner send every first message themselves;
  - never re-adds someone already in the list (10a).
  - Sending or calling by Rodo himself is not built: it needs WhatsApp's paid business service or a
    phone-call service (13a), and laws on calling hours, consent and do-not-call lists.

## 5d. A record's story (22 Dec 2026, made modules)

A record is more than its fields. A client, a product or a member of a gold-loan scheme has a story: what
links to it, what was said about it in Rodo's chat, the notes and links the owner keeps on it (an Instagram
post about a product, a WhatsApp message from a client), and when it was added, imported or changed. Every
record in a module Rodo made has one. The server works it out; Rodo does not design it, and no module needs
anything new to have it.

```
GET  /api/ws/made/r/:id/story              → { story: { id, title, items: [...] } }
POST /api/ws/made/r/:id/note  { text }     → { record }
POST /api/ws/made/r/:id/note/:nid/delete   → { record }
```

- **Items**, newest first, at most 80. Each has `kind` and `at` (ISO time, may be null):
  - `link`: another record that points to this one: a `ref` field, a `ref` column of a `lines`
    field, or a copy (5c) made from it or that it was made from. `title`, `list` (the other list's
    name), `field` (the field's label, or `Made from` / `Copied to`), `open: { app, entity, id }`.
    Preview and read-only records never link to real ones.
  - `chat`: a message in Rodo's chat that used the record (one of the reply's sources) or names its
    title as a whole word (titles of 3 or more characters). `who` (`You` or `Rodo`), `text` (an
    excerpt of at most 220 characters). The latest 20 such messages.
  - `note`: a note the owner added. `id`, `text` (up to 2,000 characters; links stay as typed).
  - `event`: `text` is `Added`, `Imported from <file>`, `Updated from <file>` (an import that was not
    undone) or `Changed` (the fields were last saved then).
- **Notes** are kept on the record as `story_notes: [{ id, at, text }]` (at most 100), so they come
  with the record wherever it goes (the record lists, an export). Adding or removing one changes the
  record's `revision`, not its fields; a record saved later keeps them. Read-only preview records take
  no notes. Saving fields also stores `values_at`, the time of that change.
- **Rodo** reads a record's latest five notes with its fields (`get_module_records`, which also
  searches them), and the records a reply was built on are its sources, so the chat shows in their
  stories.
- **Renderers** show the story under a saved record's form: a box to add a note or paste a link,
  then the items. A `link` opens that record; a `chat` opens Rodo's chat; a link in a note opens in
  the browser, and a known site may be named ("Instagram post"). "Ask Rodo about <title>" starts a
  chat message about the record. An item with a `kind` the renderer does not know is left out; the
  rest still show.
- Later, with the same shape: photos and files on a note, a `task` item for tasks about the record,
  and Rodo writing a short summary of the story on request.

## 5e. How a record opens, and sharing it (22 Dec 2026, made modules)

- **`open`** on a list (an entity of a made module): `page` or `sheet`, chosen by Rodo. `page` opens a
  record as a full page with room to work: a way back to the list, the title, the form, the action bar
  kept in view with the total that adds the rows up, then the story. `sheet` opens it in a panel beside
  the list (from the bottom on a phone). Rodo picks `page` for records with rows or more than about 8
  fields (orders, invoices, shopping lists, recipes) and `sheet` for short ones (a contact, a payment).
  Without it, or with a value the renderer does not know, the renderer decides the same way. A full
  page follows the address (`#made?m=<module>&e=<list>&r=new` or `&r=<id>`), so Back returns to the
  list; after a save the record stays open. The iPhone may present both as its own sheets.
- **Share**: every saved record of every list can be shared as a PDF from a button beside its title.
  The renderer draws it from the record as the server returned it (nothing is worked out): with the
  list's `document` template when there is one, else the record's details, each `lines` field as a
  table, and the totals that add rows up, under the business's logo or name, the list's name and the
  date. A phone hands the file to its share sheet (WhatsApp, Mail…); a computer downloads it. Changes
  not saved yet are saved first. Nothing is sent by itself.

## 5f. Steps and alerts on a list (24 Dec 2026, made modules)

**Steps (`steps` on an entity).** `{ field, owner_only: [values], start, when }`. `field` is a select field
(the status). `owner_only` lists its values only the owner may set (Approved, Rejected): a teammate's
save that sets one is refused with a plain message, and so is a teammate's Rodo. `start` (optional) is
the value a new record gets when it is saved with none. `when` (optional) is `{ field, op, value }` with
`op` one of `>`, `>=`, `<`, `<=` on a number or money field: the rule then holds only for records where it
is true ("over AED 2,000 needs the owner"), and smaller ones may be set by anyone. Each change of the
field is kept on the record (`steps_trail`: to, by, at) and shows in its story. Roles other than owner
and teammate come later (section 8).

**Alerts (`alerts` on an entity).** Up to 4 `{ title, level, when }`, where `level` is `warn` or `bad` and
`when` is one or two conditions `{ field, op, value }`, all of which must hold. `op`: `is`, `is_not`
(select, yes/no or text), `>`, `>=`, `<`, `<=` (number, money, rollup or formula), `empty`, `not_empty`,
`before_today`, `within_days` (a date field; `value` is the number of days). The server checks them when it
builds the owner's Messages (Rodo's attention list), with rollups and formulas worked out, and each
matching record becomes one message: the alert's title and the record's name, opening the record. A
project over budget, a purchase waiting for the owner's OK, a payment overdue, papers expiring within
30 days. Renderers need nothing new: Messages already draws attention items.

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
spec. In made modules (24 Dec 2026) the owner hides a field or a list from teammates with
`owner_only` (section 5), and keeps values of a status for themselves with `steps` (5f). Per type, a role may have `view`, `add`, `edit`, `delete`, `approve`. Per report, a role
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

### 9a. Built so far: the ready-made lists (21 Dec 2026)

`GET /api/ws/manifest` is built in BaseLattice-pilot (`server/manifest.js`), without config storage:
it describes the ready-made lists (Products, Orders & Customers, Suppliers & Purchases, Contracts,
Wholesale) from today's `TYPES` and modules, with the web's words. The iPhone app draws them from it.

- **Owner only for now.** Staff get 403 until access per role is built (step 6 in section 13).
  Before setup it answers 409. `configVersion` is 0 while no config is stored.
- **Modules** also carry `about`, `on` (switched on in this workspace) and `switch`: `on` means one
  tap switches it on (`POST /api/ws/profile` with the module added); `request` means Rodo asks a
  couple of questions and notes it for the team (`POST /api/ws/made/ask`). Wholesale is `request`.
- **Types** also carry `add`, `intro` and `empty` (the button, the line under the title and the empty
  state) and `currency`, the currency of their money fields (purchase types use the purchase currency).
- **Fields:** `enum` carries `labels` (value to words) and `default`; `text` may carry `multiline`,
  and `suggest: ["customer"]`, which offers names from those lists while typing (the value stays free
  text); `help` is the line under the field. Wholesale's customer and product fields appear only when
  Wholesale is on.
- **Views:** `subtitle` may be a list of keys (shown joined); `sort` names a key, with a leading `-`
  for newest first; `badge` names an enum field.
- **Actions** carry `label` and `endpoint` only, no `form` yet: renderers show them as "on the web
  for now".
- These are additions old renderers fall back from, so `manifestVersion` stays 1. The web still
  keeps its own copy of these words (`public/app/assets/workspace.js`): change both together until
  the web reads the manifest.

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
- **What Rodo writes.** Only text, long text, links, phone numbers, emails, dates, yes/no and choices.
  Never numbers or money (no invented figures), never links to other records, and any choice field
  named like *status*, *state* or *stage* starts at its first option (for example Draft or Found), so a
  person reviews every record. Records are validated like any other (section 2, rule 3) and carry
  `made_by: "rodo"`.
- **Leads and contacts** (20 Dec 2026, for 5c). When the list holds people or businesses to reach:
  - Rodo writes only real businesses and contact details the business publishes itself (its website,
    its business listing). Never guessed details, never private people's numbers.
  - Phone numbers carry the country code, and the page where he found the business goes in a link
    field when the list has one.
  - A first message is a short draft for the owner to send.
  - A new record whose email or phone (digits) is already in the list is left out, so nobody is added
    twice, including someone marked not interested. In a list of people or businesses (one with a
    phone or email field) the same title counts too; other lists can repeat a title (a daily brief).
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

## 13a. Rodo's building pieces: the plan to cover any request (19 Dec 2026)

A desk check of 1000 owner requests (ten kinds of business, four levels) found 29% buildable from
the blocks above. Instead of a custom module per request, Rodo gets a few more general pieces, each a
data option in this spec, drawn by the same renderers, run by the existing server and daily job. No
new servers, queues or paid services. In order of how many requests each makes possible:

| # | Piece | What it is | Unlocks |
|---|---|---|---|
| 1 | `lines` | many rows on one record (built 19 Dec 2026) | invoices and orders with several items, split shipments, returns |
| 2 | `rollup` field | a figure across records, worked out by the server when read: `{ from: "<module.entity>", via: "<ref field there>", op: sum/count/min/max/latest, field }` and the same over `lines` rows; built 24 Dec 2026 (section 5) | stock on hand, what a customer owes, cost per branch, commission |
| 3 | `steps` on an entity | a status field with allowed moves, who may make each (`owner`, `member`, a role), and a trail on the record; built 24 Dec 2026 for owner-only values over a limit, with the trail (5f) | approvals, job cards, post reviewer, complaints with escalation |
| 4 | `scope` on an entity | a ref or select field (branch, salesman) that limits what a teammate sees to their own values; `owner_only` fields and lists built first, 24 Dec 2026 (section 5) | branches, each salesman's own customers |
| 5 | report blocks | section 7, run by the server: sum or count grouped by a field or month, drawn as bar, line or table | sales by month and branch, profit per product |
| 6 | `repeat` on an entity | the daily job copies a record on a schedule (monthly invoice, weekly checklist) and reminders reach the owner in Rodo's chat | recurring invoices, maintenance schedules, weekly summaries |
| 7 | share links | a signed link to one record or a filtered list (a customer sees their invoices), and a public form that adds a record (lead, booking request, complaint) | customer and supplier portals, website contact forms, bookings |
| 8 | `signature` field | a signature drawn on the screen, kept as an image with the time | delivery proof, simple sign-offs |
| 9 | `ai` field | Rodo writes the field from the record on request (a caption, a description, a reply), within the owner's credits | content maker, descriptions, reply drafts |
| 10 | hand-off actions | buttons that use the phone's own apps: WhatsApp with the message filled in, email, a call, maps, the share sheet to Instagram. WhatsApp, call and email built 20 Dec 2026 as `contact` (5c), with `copy_to` to hand a record over | sending invoices and updates, posting by hand, reaching leads |
| 11 | webhooks | a list can receive records from another system (a URL with a secret) and send each saved record to one | simple links with Shopify, forms and other tools without custom code |

With pieces 1 to 5 the desk check goes from 29% to 55% of requests fully buildable; with all eleven,
64% fully and another 13% partly (the owner taps Send, or posts by hand). The remaining quarter needs a
paid or regulated outside service, and stays a request for the team:

- **Taking card payments, payment links:** a payment provider account, fees and compliance. Until then
  a record can hold the owner's own payment link and print it as a QR code.
- **Sending WhatsApp or SMS by itself:** Meta's WhatsApp Business API is paid per conversation and
  needs a verified business. Until then the WhatsApp button fills the message and the owner taps Send.
- **Publishing to Instagram, TikTok or YouTube by itself:** each needs an app review by the platform.
  Until then a post is prepared and shared through the phone.
- **AI images or video:** paid per image or second.
- **A website on the owner's own domain:** a certificate and hosting per domain. Until then a public
  page at a BaseLattice address.
- **Live location, devices and sensors, AI phone calls:** live connections and telephony cost money all
  the time.
- **Filing with a tax authority (e-invoicing, VAT returns):** certified, country by country.
- **An AI that acts on its own across other systems with budgets, real forecasting:** not reliable
  enough to run a business on today; Rodo suggests and the owner decides.

## 14. Open questions

- How many config changes are included in the three-month offer, and what counts against usage
  credits (to settle with the credits decision).
- Whether the owner can make small changes themselves (rename a label, hide a field) without review.
- Image storage and size limits, and whether images count against a file allowance.
- More roles than owner and member (for example sales rep, warehouse).
