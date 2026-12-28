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
| `lines` | array of row objects | `columns`: up to 8 row fields (`text`, `number`, `money`, `ref`, `select`, `date`), each with its own `fill_from` (from a `ref` column of the row), `fill_by` and `formula` (from the row's columns and the record's own number and money fields, worked-out ones included since 24 Dec 2026); `rows_from`: a `ref` column whose list fills a new record's rows; at most 100 rows | yes in made modules, 19 Dec 2026; the record's formulas add a column up with `sum(<lines>.<column>)`; a document paragraph holding only `{{<lines>}}` prints the rows as a table; `rows_from` and row formulas on record fields 22 Dec 2026 |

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

**Figures that follow a choice, and the record's own totals in a row (24 Dec 2026, made modules).**
- A formula may pick a figure by a choice: `pick(<select or yes/no field>, "<choice>", <figure>, …, <figure for any
  other choice>)`, for example VAT % from the customer's country `pick(country, "UAE", 5, "Qatar", 0, 5)`. Each
  choice must be one the field offers (case and spaces are corrected); a formula naming a choice the field does not
  have is dropped, so a wrong figure is never worked out silently. A yes/no field's choices are `yes` and `no`.
- A row formula may also use the record's worked-out figures, such as the goods value that adds the rows up:
  each row's share of a shipment's charges is `charges * value / goods_value`, its landed cost `value + share`, and
  the record's landed cost `sum(items.landed)`. The server works the rows out again once the record's figures are
  known. A record figure that adds up a row column which itself uses record figures would go round in a circle:
  that row formula is dropped.
- `fill_by: { field: "<a select field of the record>", from: { "<choice>": "<link>.<field>" } }` on a field or a
  row column: a copy that follows the record's choice, with `fill_from` for every other choice. A QAR invoice's
  rows take the product's QAR price (`{ field: "currency", from: { "QAR": "product.price_qar" } }`), every other
  invoice the AED price. Like `fill_from`, it only fills an empty value.

**Dates worked out from another date (28 Dec 2026, made modules).** A `date` field may have `formula` too:
`add_days(<date field>, <figure>)`, `add_months(<date field>, <figure>)` or `add_years(<date field>, <figure>)`,
where the figure is a plain number or a number formula of the same list (`warranty_months`, `years * 12`). A
warranty end is `add_months(handover_date, warranty_months)`, a follow-up visit `add_days(visit_date, 30)`. The
server works it out on every save as `YYYY-MM-DD`; a month added to the 31st ends on that month's last day. It stays
empty while the date or the figure is empty. The date it starts from may be worked out itself only when it comes
earlier in the list. A status from that date ("Under warranty", "Expired") is the entity's `period`, with the start
date and the worked-out end. Renderers show the field read-only, like every worked-out figure; one that does not know
date formulas shows a date box, and the server's value wins on save.

**Figures across records: `rollup` (24 Dec 2026, made modules; piece 2 of 13a).** A `number` or `money` field may
have `rollup: { from: "<module.entity>", via: "<its ref field to this list>", op: "sum" | "count" | "min" | "max",
field: "<its number or money field>" (not for count), where_field, where_value, where_op ("is" | "is_not"),
date_field, period ("month" | "year") }`. It is worked out on every read from the linked records (live ones only;
the period in the workspace's time zone), never typed and never stored, like a book's figures; formulas that use
it are worked out after it (credit left = `credit_limit - owed`). What a customer owes is the sum of the totals of
their invoices where paid is no; a salesperson's sales this month is the sum of the totals of their invoices with
period `month`. Money in more than one currency is never added up without a rate: the figure stays empty.
Renderers show it read-only, like a formula, and never send it.

**Cost fields: `private` (24 Dec 2026, made modules).** A field or a row column may have `private: "cost"`: a cost
price, a margin, profit, a landed cost or what a supplier charges. Section 8a says who never receives it. A field
whose label says so ("Cost price AED", "Margin %", "Landed cost") counts as one even without the mark.

**Required fields and old records.** `required` applies when a record is added or edited. Records
saved before a field became required stay valid. The manifest reports how many are missing it, and
the renderer can list them ("12 products are missing a photo").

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
- **Never below zero (24 and 28 Dec 2026).** A rule may have `below_zero`: `warn` (the default, not stored), `block` or
  `allow`. Before a save, the server works out what the record would leave available (on hand less reserved) for each
  item and place its rules take from. When that is below zero and lower than before, nothing is saved:
  - `block`, a list that is not a sale (a stock change, a transfer), and goods that would leave now on a list that also
    reserves: 409 with the reason and no `ask`.
  - a sale (base `order` or `invoice`, not a purchase) with `warn`: 409 with `{ error, ask: "below_zero", back_order: true,
    short: [{ item, item_name, place, place_name, available, after, mode, elsewhere: [{ place, place_name, available }] }] }`.
    The person may send the same save with `below_zero: "ok"`: it is kept as a **back-order**. `allow` on a list with
    base `order` counts as `warn`; elsewhere it is saved without a word.
- **Back-orders (28 Dec 2026).** The saved record has `back_order: { at, by?, short: [{ item, place, needs, available }] }`.
  It moves no stock while it has it. Every later save checks again: with enough stock `back_order` is null and it is a
  normal record (the reply's `note` says so); without, it goes on waiting, and it cannot go out. A renderer shows the
  mark, and a button that saves with `values: {}`. One that does not know `back_order` shows a normal record. Attention
  says when a back-order can go ahead.
- **Two at the same moment.** Every save that can move stock or hold a piece (5b2) raises one number of the workspace
  (`W#STOCK`) and needs it unchanged since the records were read; the second one is checked again. All writers go
  through `stockCheck`, `onceMoved` and `stockWriter` in `server/made.js`; never write a made record around them.
- `POST /api/ws/made/compute` returns `short`, `back_order: true` when a back-order may be kept, and `refused` (words)
  when the save would be refused. Rodo's chat asks too: nothing is saved, and Add on the card answers the same 409. The
  same `ask` with `about: "repeat"` means the same order was already saved in the last day. A teammate's Rodo does not
  save it and says why; a WhatsApp order that comes in by itself is kept as a back-order. A renderer that does not know
  `ask` shows the error and the save does not happen.
- **Goods that come back (28 Dec 2026).** A rule may have `place_or`, a second place field used when `place` is empty.
  When an order's status has a choice such as Returned or Refused that no rule reads, the server adds a `returned_to`
  link ("Returned to", the same list as the place that sent it), keeps the goods as sent, and adds a rule that brings
  them back at `returned_to`, else the place that sent them. Both movements stay in `moves`. Choices that say the
  goods are damaged or lost bring nothing back. This is also done for modules made before (`server/spec-tidy.js`).
- **Quantities and prices (28 Dec 2026).** On every way in: a number is a number (400 `<label> must be a number.`); a
  quantity that is ordered, sold or received is more than 0; one that only adds to stock (a stock change) may be minus
  but not 0; every other quantity, and money, is 0 or more, except figures that can go both ways (balance, profit,
  difference). Money or goods that go back are a return or a refund of their own. A lines field with `rows_from` may
  keep a 0. A value that is not changed is not refused.
- **Saved once (28 Dec 2026).** `POST /api/ws/made/r` takes `save_id` (8 to 40 letters, digits or dashes), made by the
  renderer for one new record: the same one again returns the record already saved, with `existing: true`.
- **Which one (28 Dec 2026).** On a card from chat, a name that could be a saved customer or supplier answers 409
  `{ ask: "which", which: { field, said, options: [{ id, name, detail }] } }`, and the card has `which`. Send the action
  again with `pick: { <field>: "<id>" | "new" }`. A new name and its order are saved together or not at all.
- **`start` on a date field (28 Dec 2026).** The same text as a date `formula` (`add_days(order_date, 1)`), but only
  where the date begins: the server fills it when it is empty and the person can change it. `compute` returns it. A
  delivery, pickup or dispatch date is always `start`, never `formula`. A renderer that does not know `start` shows a
  normal date field, and the server fills it on save.
- Later, with the same shape: transfers between places (one rule removes from one place, one adds to
  the other).

## 5b2. One of a kind (28 Dec 2026, made modules)

A used wardrobe is one piece: only one deposit or sale may hold it. A `ref` field has `only_one`; on a `lines` field it
also names the `column`.

```json
{ "key": "piece", "type": "ref", "ref": "shop.piece",
  "only_one": { "while": "status", "values": ["On deposit", "Sold"], "until": "hold_until", "ends": ["On deposit"] } }
```

- A record holds the piece while its choice field `while` is one of `values`. After the day in `until`, a record in one
  of `ends` no longer holds it, and Attention says "Hold ended".
- A second record that would hold the same piece is refused (409, no `ask`): what holds it, until when, that nothing was
  saved. A customer's own deposit in another list does not stop their sale. Not for things a book counts.
- `GET /api/ws/made` gives a held piece `hold: { state, until?, record: { id, app, entity, title } }`. Renderers show it
  and work nothing out. One that does not know it shows the server's message when a save is refused.

## 5b3. Money that goes back, and profit that is real (28 Dec 2026, made modules)

- **Refunds.** A list of sales (`base` order, not a purchase) with a choice such as Returned, Refunded or Refused gets two
  fields from the server, for modules made before too (`server/refunds.js`): `refunded` (money) and `refunded_on` (date).
  The money field carries `"refund": { "field": "status", "values": ["Returned"], "on": "refunded_on" }`. When a saved
  record moves to one of `values` and `refunded` is empty, the server fills in what the customer had paid (the whole
  price when it was sold or ticked as paid, less a trade-in; else the deposit) and today. With no sign of a payment it
  stays empty. A typed amount is kept; 0 means nothing was given back. Moving out of `values` empties both. The reply's
  `note` says so, and `compute` returns both, so a form shows the amount before Save. A list's own refund field is used
  when it has one. A renderer that does not know `refund` shows two normal fields. Cancelled refunds nothing by itself.
- **Profit.** A tile that adds up a worked-out profit counts only what was sold. On sales it leaves out choices that are no
  sale (`where_op` `is_not` with `where_values`: Quote, On deposit, Cancelled, Returned). On other lists it counts records
  whose sold amount is above 0: `where_field` that amount, `where_op` `is_not`, `where_value` `"0"` and `where_set: true`
  (an empty value does not count); else the choices that mean sold. Rodo never writes `where_set`. Reports that only add
  up that profit count the same records. A renderer that does not know `where_set` also counts the empty ones, as before.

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

## 5f. Final states and numbers (24 Dec 2026, made modules)

- **`lock`** on a list: `{ field: "<its select or yes/no field>", values: ["<final states>"], open: ["<fields that
  may still change>"] }`, chosen by Rodo for records that must not change once they reach a state (an invoice
  Issued or Paid, a purchase order Received, a signed contract). While a record holds one of `values`, a
  teammate may only change the `open` fields (such as Paid or Notes) and move the state on to another of
  `values`; anything else is refused (403, "This invoice is Issued, so only the owner can change Items now.").
  The owner can still change it. Renderers show the other fields read-only to a teammate, with a note that says
  why, and offer only the final states in the state's box. The values are compared as they would be saved, so an
  app that sends every field unchanged is not refused.
- **Numbers are unique.** A save (by anyone, form or Rodo) whose number field holds a number another record of
  the same list already has is refused (409, "INV-0001 is already used by another invoice. Leave Invoice number
  empty to get the next one."). Once a record has its number, a teammate cannot change it; the owner can.
  Renderers show a saved record's number to a teammate as text, not a box.
- **A due date and when it is done (`due`; `done_when` 25 Dec 2026).** `due` on a list is `{ field, done, label,
  done_when }`: once the date `field` has passed, a record shows `label` (Overdue) with the days late, unless it is
  done. It is done when its yes/no `done` field is ticked, or, with `done_when: { field: "<its select field>",
  values: ["<the choices that finish it>"] }`, while that choice holds one of `values` (an invoice Paid or Cancelled,
  a renewal Renewed). Rodo picks `done_when` when a state field says a record is finished, so a paid invoice is never
  Overdue. The server works it out the same way for reports that show only overdue records and for Rodo's look-ups.
  A renderer that does not know `done_when` keeps flagging every past date, as before, so nothing breaks.
- **Open means not finished (28 Dec 2026).** A tile may carry `where_values`, a list of choices of its `where_field`;
  with it, `where_op` compares with every choice in the list and `where_value` holds the first, for apps that read only
  that. Rodo never writes it: the server gives it to a tile named Open, Unfinished or Not done yet (with
  `where_op` `is_not` and all the choices that finish a record), for modules made before too.
- **Money still owed (28 Dec 2026).** `done_when`, `lock` and a tile's `where_field` may also name a number or money
  field, with the one value `"0"`: it means nothing is left (0 or below). When a list has a balance (a money formula of
  its total less what came in, such as Still owed), the server moves every tile, alert, due date, lock, report and sum on
  other lists that asked "is it paid?" to that balance (`server/balance.js`). Sums of sums are worked out in rounds, at
  most 4. A renderer that compares `"0"` as text shows such a record as not finished, as before.
- **Names (28 Dec 2026).** A record whose `title` is a link is named by the linked record's own name, up to 3 links deep.
  An invoice or order is named by its own number.
- **What goes on a paper (28 Dec 2026).** A printed page, a shared PDF and a message leave out margin, profit and every
  field or column marked `private`, and a cost unless the list is a purchase. A document never states a fact (a
  certificate, a safety claim) that no field of the record holds: the server drops such a line from a design.
- **Currency of a column (28 Dec 2026).** A money column of rows whose label names one currency ("Value AED") carries
  `currency_code`, as a field does.

## 5g. Steps and alerts on a list (24 Dec 2026, made modules)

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

**Attention (28 Dec 2026).** Each alert of a list carries `group: { key, title, list, name }` in
`GET /api/assistant/attention`, and `counts.rows` says how many rows the open alerts make: one alert on 100 records is
one row. The web shows them on Attention, in Modules beside Tasks and People, with that number (and the other things
that wait for the owner) on a badge. A renderer that does not know `group` lists every alert, as before.

## 5h. Connectors: where customers reach the business (24 Dec 2026)

A **connector** is where messages from customers come in: WhatsApp and Instagram first. The owner connects it once
for the business, links it to Rodo's modules, and gives each linked module an automation flow and the auto replies.
On the web it is a place in the menu, after Rodo and before Modules (`#connectors`, owner only).

```json
{ "type": "connector", "id": "whatsapp", "status": "off | requested | connected", "modules": ["kitchen"],
  "flows": { "kitchen": { "on": true, "check": "Is it an order?", "steps": [
    { "do": "add", "entity": "order" }, { "do": "reply", "reply": "order" },
    { "do": "notify", "who": "store", "text": "Cook {{items}}", "when": { "field": "status", "value": "Confirmed" } } ] } },
  "replies": { "order": { "mode": "off | draft | auto", "text": "Thanks {{name}}!" }, "questions": {}, "after_hours": { "from": "09:00", "to": "21:00" } } }
```

- **Kinds:** `whatsapp`, `instagram`. More (email, website form, Messenger, online shop) are asked for as a request for
  the team (`connector_request`, once per kind) until they are built.
- **Connect (25 Dec 2026): the owner does it alone**, in Meta's own windows, after a short guide on the page:
  - WhatsApp: "Which WhatsApp do you use?" A normal WhatsApp is moved to the free WhatsApp Business app step by step
    (same number, chats kept). Then Meta's **Embedded Signup** with coexistence: the owner keeps using WhatsApp
    Business on the phone. The page sends Meta's one-time code to `POST /api/ws/connectors/whatsapp/signup`
    (`code`, `waba_id`, `phone_number_id`, `coexist`); the server swaps it for the business's key.
  - Instagram: "What type is your account?" A personal account is switched to Business step by step, then "Allow
    access to messages". Then **Instagram Login** (no Facebook Page needed): `GET /api/ws/connectors/instagram/start`
    gives Instagram's address; Instagram comes back to `/api/pilot/meta/instagram/callback`.
  - The key is kept by the server only, apart from the records; one number or account belongs to one workspace.
    `POST /api/ws/connectors/<kind>/disconnect` removes it. A connected connector shows `account` (the number or
    @name).
  - Without BaseLattice's Meta app keys (docs/connectors-meta-setup.md), Connect falls back to a request for the
    BaseLattice team (`POST /api/ws/connectors/<kind>/connect`, `status: requested`). The page reads
    `meta.whatsapp.ready` and `meta.instagram.ready` from `GET /api/ws/connectors`.
- **Linked modules:** live modules only. A flow belongs to a linked module. Rodo's first flow for a module: make a
  record in its first list, then the order reply (`on: false` until the owner switches it on).
- **Steps** (closed list, at most 8): `add` (a record in a list of that module), `reply` (one of the auto replies),
  `notify` (`who`: `owner`, `sales`, `store`, `accounts`; a message of at most 300 characters). A `reply` or `notify`
  step may have `when`: a choice field and one of its options on the record an earlier `add` step made ("when the
  order is Confirmed"). The server drops nothing silently: a step that does not check out refuses the save with why.
- **Replies:** `order`, `questions`, `after_hours` (with opening hours). `mode` is `off`, `draft` (Rodo drafts, the
  owner sends) or `auto` (sent by itself). Text at most 600 characters, with `{{name}}`, `{{number}}`, `{{items}}`,
  `{{total}}`, `{{business}}`. Replies start as drafts. Rodo uses the business's own prices only, never promises
  what is out of stock, and stops when a customer says stop.
- **Routes:** `GET /api/ws/connectors`; `POST /api/ws/connectors/<kind>` with `modules`, `flow` (`module` and the flow)
  or `replies`; `POST /api/ws/connectors/<kind>/connect`; `POST /api/ws/connectors-more/<kind>`. Owner only (403 for a
  teammate).
- **Messages (25 Dec 2026):** Meta's webhook (`/api/pilot/meta/webhook`, signed) brings each customer message, kept
  once per Meta id, apart from the records (teammates never receive them). Rodo checks it (one AI call, in the
  workspace's daily limit): which linked module with its flow on, order or question, the values for the list.
  Then the flow runs: `add` makes the record (as Rodo's own records are added), `reply` sends the reply (`auto`) or
  keeps it as a draft for the owner, `notify` makes a **task** for that person or role ("Tell someone" until teammate
  notifications exist), `when` waits for the new record's choice. After hours sends its reply once per customer in
  12 hours. A customer who writes STOP gets no more replies. `GET /api/ws/connectors/messages` lists them with what
  Rodo did; `POST …/messages/<key>/send` (a draft, changed or not) and `…/discard`.
- **Try a message:** `POST /api/ws/connectors/<kind>/try` with `text` says what Rodo would do, saving and sending
  nothing. Locally (practice mode, no Meta keys) `real: true` takes it as a real customer message.
- **Still to build:** teammate notifications (tasks stand in), Meta's template messages (after 24 hours), the
  iPhone app's connect guide and Messages. The same blocks cover any business: a kitchen's orders, a boutique's
  sales, a repair shop's questions.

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

## 7a. Reports on Rodo's modules (24 Dec 2026, made modules)

Built 13 Dec 2026 in `server/reports.js`, and widened here so a new workspace (`profile.coreOnly`) has the
reports a business looks at every week, from the modules Rodo made (Time House B106, B108). A report is a
`report` record holding a definition: data, never code. The server checks it against the live modules and works
it out each time it is read, so a figure is never invented and no data means no figure (empty, not zero). Rodo's
answers in chat (`run_module_report`) use the same runner, so the chat and the page always agree.

```json
{ "name": "Sales by store", "source": "sales.invoice", "rows": "",
  "measures": [{ "kind": "sum", "field": "total", "label": "Sales" }, { "kind": "count", "field": "", "label": "Invoices" }],
  "group_by": "store", "date_field": "date", "range": "last_week",
  "filters": [{ "field": "status", "op": "is_not", "value": "Cancelled" }],
  "chart": "bar", "send": { "every": "week", "day": "monday", "hour": 9 } }
```

**The definition.**
- `source`: `<module>.<list>`. `rows` (optional): one of its `lines` fields; the report then counts and adds up
  rows (sales by product, from the items of every invoice), and a field is named as the record's (`date`,
  `store`) or as the row's (`items.product`, `items.qty`).
- `measures`: up to 4: `count`, or `sum`, `avg`, `min`, `max` of a number or money field. Worked-out fields count
  too (rollups, formulas, a book's figures): they are worked out first, as the list shows them, and a formula that
  uses a book's figure (Stock value = on hand × cost) is worked out after the book.
- `group_by`: a choice, yes/no, link (by the linked record's name), text or date field (by month), or empty.
- `filters`: up to 4 `{ field, op, value }`, with the conditions of alerts (5g): `is`, `is_not`, `>`, `>=`, `<`,
  `<=`, `empty`, `not_empty`, `before_today`, `within_days`. A filter without `op` is `is`, so older reports keep
  working.
- `date_field` and `range`: `all`, `yesterday`, `this_week`, `last_week` (Monday to Sunday), `this_month`,
  `last_month`, `last_30`, `this_quarter`, `this_year`, `last_year`, or `custom` with `from` and `to`. Every
  period is worked out in the workspace's own time zone.
- `overdue_only` (lists with a due rule) and `chart` (`table` or `bar`) stay as they were.

**The result** (`result` on each report, and what `run_module_report` returns) keeps `columns`, `money`,
`rows: [{ group, values, ids }]`, `totals`, `count`, `covers`, `asOf` and `link`, and adds:
- **Money in its own currency.** Amounts in different currencies are never added together. A money value is in the
  field's currency (its code, else the record's currency choice, else the workspace currency). A group with amounts
  in two currencies comes as one row per currency, and each row of a report that adds up money has `currencies`
  (one code per value; null for counts and numbers). A total in more than one currency is empty in `totals`, and
  `totals_by_currency` gives one per currency: `[{ currencies, values }]`, `currencies` as on a row. When each
  total has one currency, `total_currencies` gives it (one code per total). Renderers show every amount with its code.
- `covers.words`: the period as people say it ("Monday 21 to Sunday 27 December"), so every app says it the same way.
- A report whose list or field is gone has `error` in words ("This report needs Store, which Sales no longer
  has.") and no figures. It stays until the owner removes it or asks Rodo to change it.

**Reports Rodo makes with a module.** A module's design may carry `reports` (JSON text, like `rules`): up to 4
definitions on its own lists, for what the owner will look at every week. Sales by month, by customer and by
store; who owes you (unpaid invoices by customer); stock value (a book's item list, adding up its Stock value
formula). While the module is live, the server checks each one and saves it as a `report` record with `module`
(the module's key) and `made_by: "rodo"` the first time anyone opens Reports, unless the module already has a
report of that name (one the owner removed stays removed). One that names something its lists do not have is
left out. A later change
adds a report only when it asks for one. The owner can remove any report, and removing a module removes its
reports.

**Where reports are.** In a new workspace, Reports is in the menu after Modules (web: `#reports`, which no longer
goes to Modules; the iPhone app later). The page lists every report, each module's first, with its table or bars,
the period in words, as of, Open the records, a period choice (This week, Last week, This month, Last month, This
year, All) that changes only what is shown, Export to Excel, Send it to me, and Ask Rodo for a report. Older
workspaces keep their Reports page, and their reports of Rodo's modules stay under Delivery & data.
- `GET /api/ws/reports` gives every report with its `result`. `GET /api/ws/reports/<id>?range=<range>` works one
  out for another period without saving it.
- `GET /api/ws/reports/<id>/export?range=<range>` gives the figures as shown, as a CSV file that opens in Excel
  (UTF-8 with a byte-order mark): the name, the period and as of, a header row, a row per group, then the totals.
- Teammates see the reports of the modules their role uses, read-only, and never one that adds up or shows a field
  their role does not receive (8a). Only the owner makes, changes, sends and removes reports.

**Sent by itself (B106).** `send: { every: "day" | "week" | "month", day, hour, tz }`. `day` is a weekday (`monday`
to `sunday`) for a week and 1 to 28 for a month; `hour` is 0 to 23 in `tz`, the time zone of the owner's device
when they set it (else the workspace's). The hourly worker
sweep (10a) works out each report that is due, once per period, and posts it to the owner's Rodo chat and notices
(and by email, when the owner gets notices by email): its name, the period in words, up to 8 rows, the total and a
link to the report. It is plain code with no AI, so it costs nothing and needs no review. `last_sent` keeps when it
was last sent. A report sent every Monday usually covers `last_week`; Rodo chooses the range that fits the owner's
words. At most 10 reports a workspace are sent.

**Asked in chat.** When the owner asks for a figure, Rodo answers at once (`run_module_report`), with the period
in words. When they want to see it again or have it sent ("Every Monday, give me last week's sales by store"), he
also proposes a report card, `{ op: "add", type: "report", fields_json }`, holding the definition and its `send`
and summed up in words ("Sales by store, last week, sent every Monday at 9:00"). Add saves it, checked like any
report. One the lists cannot make is refused with the reason, and Rodo offers to note it for the team.

**Repeating reminders (13a piece 6, the first step).** A `reminder` may have `repeat`: `day`, `week` or `month`
(each month on the same date; the 29th to the 31st fall on a shorter month's last day). It is due and shows in
Messages as before. Done moves it on to its next time instead of closing it, and Stop repeating closes it. Rodo
sets `repeat` when the owner asks to be reminded every day, week or month ("Remind me every Friday at 6 to pay the
cleaner"). Copying a record on a schedule (a monthly invoice, a weekly checklist) comes later, with the same
`repeat` on a list.

**Dates in words.** Rodo and every card say dates and times as people say them, in the workspace's time zone:
"Monday 28 December, 9:00", never "2026-12-28 09:00".

## 8. Access

Roles: `owner` and `member` today (see `server/team.js`); more can be added later through this
spec. In made modules (24 Dec 2026) teammates see what section 8a allows, and the owner keeps values of a status
for themselves with `steps` (5g). Per type, a role may have `view`, `add`, `edit`, `delete`, `approve`. Per report, a role
either sees it or not. The owner may do everything. The manifest is built per user, so it already
holds only what that user may see and do. The server checks the same rules on every request, and
Rodo's answers and actions follow them too.

### 8a. Teammates in Rodo's modules (24 Dec 2026, made modules)

The sign-in roles are Sales, Store and Accounts (web), and `member` for teammates in the iPhone app.
- **Who uses a module.** A module has the roles whose work it is: Rodo suggests them when he makes it
  (`spec.roles`, a list of `sales`, `store`, `accounts`, `member`; `[]` = only the owner), and the owner picks them
  on the module's page (`POST /api/ws/made/m/<key>/access { roles }`, kept on the module, not in a version). A
  module made before then is used by every role. `GET /api/ws/made` gives the owner each module's
  `access: { roles, chosen }` and `roleWords` (the roles' names).
- **What a role sees inside.** Sales and app teammates never receive cost fields (`private: "cost"`, or a label
  that says cost, margin, profit, landed or purchase price). Store never receives any `money` field either. Accounts
  and the owner receive everything. A figure worked out from a hidden one (a formula, a copy, a rollup, a total of
  hidden row columns) is hidden with it; a list's title never is. The server leaves them out of the list's spec
  (fields, row columns, tiles that add them up, document and contact lines that print them) and of every record.
- **Lists they link to but do not use** (the salespeople an invoice names, for a role without People) come in
  `GET /api/ws/made` as `linked: true` modules with only the title field, and their records with only their
  title, so a form can offer them. Renderers never list a `linked` module or open it as a page.
- **Saves.** A teammate's save that sets a hidden field or column is refused (403); a hidden required field is not
  asked of them; a changed row keeps the hidden columns of the saved row it was (matched by its link columns,
  else by its place), so a typed cost is never emptied. The server still copies and works out hidden figures in
  full. Replies to teammates (saves, notes, `compute`) carry only what they may see. A teammate's request to a
  module their role does not use is answered as not found.
- Records of Rodo's modules reach a teammate only through `/api/ws/made` and the record routes, never in
  `GET /api/ws`. A teammate's Rodo is given only their modules, as their role sees them, and never sets a hidden
  field.
- The Team screen and the join page of a new workspace say what each role really gets: its modules, then what it
  never sees ("Shop and tasks. No cost prices or profit.").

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

**Choices taken away (24 Dec 2026, made modules).** A new version may take a choice away from a
`select` field or a `select` column of `lines`. Saved values are never emptied by it:
- The change may carry value moves, `moves: [{ entity, field, from, to }]` (`field` is the choice
  field's key or `<lines key>.<column key>`; `to` must be one of the new choices). They are applied
  once, when that version goes live (at once, or when a waiting version is applied), and are not
  kept in the spec.
- A value with no move stays on its record. Renderers show it in the box as
  "<value> (no longer a choice)", and the server accepts it back unchanged on that record (or on a
  row of a record that already held it); a new record takes only the current choices.
- Renderers send only the fields the person changed when they change a saved record, so a value
  nobody touched is never sent empty.
- The change summary names the choices taken away, the moves, and how many saved records keep an
  old value until someone changes it.

**What the card said is what is built (24 Dec 2026, made modules).** When a design builds the card the owner
just agreed in chat, the server reads the card's words (never AI) for the choices it names ("New options: …",
"the statuses would be …"), the fields it names ("a Rate to AED field") and a promised move of saved values
("move all existing items to Watches"), and checks them against what was built. What is missing is said in Rodo's
Done message. A change to a module that is already in use then does not switch on by itself: it waits as the next
version with `differs` (the difference in words), and the module's page shows it before the owner switches it on
or discards it. A new module is built as it is, with the difference said. A change that adds a typed field says
how many saved records do not have it yet ("44 saved customers don't have it yet").

**Long files come in parts (24 Dec 2026, made modules).** An import never refuses a file for its length. A
spreadsheet is read 5,000 rows at a time (`POST /api/ws/data/convert` with `from`, the first row of the part;
the reply says which rows it holds and how many the file has), and a long CSV is cut on whole records by the
renderer; after each part, the import offers the next one. The columns of the file that no field keeps are named
("Not kept from your file: …"), with a way to ask Rodo to add them.

**Imports that fit the file (24 Dec 2026, made modules).** An import reads a file as the business keeps it. Besides
a column for each field (`mapping`: field key → column number, unchanged), `POST /api/ws/data/preview` and
`/api/ws/data/import` take:
- `values`: one value for every row, for a field the file has no column for (a choice, a linked record by id or
  name, a date, a number or words).
- `choices`: the file's own words matched to a field's choices or to linked records,
  `{ "<field>": { "<file value>": "<choice or record id>" } }`; the key is the field's key, or
  `<lines key>.<column key>` for a column of rows. A match ignores capitals.
- `only`: `{ column, values }`, only the rows whose column holds one of the values (a partners file: C for
  customers, S for suppliers). After importing them, the renderer offers the rest of the file to another list.
- `group` and `lines`: the rows with the same value in the `group` column make one record (the rows of one order;
  opening stock by place), and `lines: { "<lines key>": { "<column key>": column } }` gives each column of rows its
  file column. The record's other fields come from the group's first row; a group longer than one record holds
  (100 rows) makes several records. Each record is filled and worked out as a form saves it, so its totals come
  from its rows, and saved records are found again by their name only when the rows are grouped by it.
- `keepLikely`: rows whose name is marked as an old copy ("Al Futtaim (OLD)") are named and left out unless true.

Rodo proposes all of these when he matches the columns. What he proposed is kept with the file for that list, and a
request that leaves a key out uses it, so an app that sends back only `mapping` imports what its preview showed.
The preview answers with what it used (the same keys), `kinds` (a type column with two to four values),
`unmatched` (for each field, the file's words that matched nothing, with what they could be: its choices or the
linked list's records), `likely`, and for each record its `label` (what it is: its name, else its group or its
first values), `shown` (a link's name) and, when it cannot come in, `why`. `counts` adds `records`, `other` and
`likely`. Rodo's note on the import is at most two short sentences and is never cut mid-word.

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
| 2 | `rollup` field | a figure across records, worked out by the server when read: `{ from: "<module.entity>", via: "<ref field there>", op: sum/count/min/max, field }` with a filter and a period (built 24 Dec 2026, section 5; `latest` and rows later) | stock on hand, what a customer owes, cost per branch, commission |
| 3 | `steps` on an entity | a status field with allowed moves, who may make each (`owner`, `member`, a role), and a trail on the record; built 24 Dec 2026 for owner-only values over a limit, with the trail (5g) | approvals, job cards, post reviewer, complaints with escalation |
| 4 | `scope` on an entity | a ref or select field (branch, salesman) that limits what a teammate sees to their own values | branches, each salesman's own customers |
| 5 | report blocks | section 7, run by the server: sum or count grouped by a field or month, drawn as bar, line or table; for Rodo's modules, section 7a (24 Dec 2026): reports made with a module, totals per currency, rows of `lines`, sent by themselves | sales by month and branch, profit per product |
| 6 | `repeat` on an entity | the daily job copies a record on a schedule (monthly invoice, weekly checklist) and reminders reach the owner in Rodo's chat; first step in 7a (24 Dec 2026): repeating reminders, and reports sent every day, week or month | recurring invoices, maintenance schedules, weekly summaries |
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
