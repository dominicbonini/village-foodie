# till-pack-0 — tamper-proof sales records: today's state, every write path, and a build plan

*24 November 2026 · branch `france-vat-1` at `1bace5d4` · **read-only**. No code, migration or database row was changed. The only
file written is this report. All SQL was read-only SELECTs through the Supabase MCP (§11). No `.env` file was opened, nothing was
deployed, and other sessions' files were not touched: `lib/account-deletion.ts`, `scripts/harnesses.json` and
`scripts/france-privacy-2.cjs` are uncommitted, and are france-privacy-2's.*

**Sizes:** **S** = under a day of agent work · **M** = 1–3 days · **L** = 1–3 weeks, harnesses and re-pins included (as france-readiness-1).

## 0 · Prompt check

- **Garbled spans:** none.
- **"§37 Tax":** §37 is "Payments — commercial model". I read its "Tax, tips and fees" part, including "Per-dish VAT rates, receipt
  numbers and the VAT-regime stamp".
- **The SQL in chat vs the two-line summary:** I read these the way france-readiness-1 did, and you accepted that reading. Each
  statement was shown as a fenced block in chat as it ran. The final reply carries the two lines, the SQL blocks and the filename
  last. No other conflict.
- **The live code is not this branch:** `origin/main` is `f2e2b4ab` (22 Nov). None of the france-vat-1 work is in it (47 commits
  ahead): the finished-order route lock, the order audit rows, the line-notes split and notes clearing on account deletion. The
  **database** does have that work's migrations (the receipt-number triggers, `vat_regime`, `line_notes`, `tax_breakdown`).
  "Backward-compatible with the deployed code" in §7 therefore means **compatible with `origin/main`**, which is the stricter test.

---

## 1 · Short answer

| Goal | Today | Gap | Size |
|---|---|---|---|
| 1 · Records can't be changed | The finished-order lock is **in the route only** and **not deployed**. Audit rows for placement, edit, cancel and reject are not deployed. `undo_collected` / `undo_mark_paid` **delete** the payment row; it is logged first, and the audit log is append-only by convention only. Counter refunds are impossible. | A database guard. Versions of edited orders. Reversal rows instead of deletes. Counter refund rows. | M + M |
| 2 · Tamper-evident | Nothing: no hash, chain or signature anywhere. `pgcrypto` is installed, and Postgres 17 has `sha256()` built in. | A per-truck chain over orders, payments and closes, and a verify tool. | M |
| 3 · Closings | Nothing frozen. The accountant ledger and the daily-totals file (`lib/accounts/daily-totals.ts`, not deployed) compute totals on demand from live rows. The tax year per country exists (`country_settings.tax_year_start_*`). | Day, month and year closes per truck, stored and chained, with a perpetual grand total. | L |
| 4 · Archive | Nothing. There is no fiscal bucket; the six existing buckets are for menus, designs, documents and media. | A yearly and on-demand archive in an open format, private, kept 10 years. | M |
| 5 · Version numbering | `package.json` is `0.1.0` and was never bumped. No git tags. The apps are 1.1 but only a shell over the website. `V16.x` numbers the manual, not the software. | A fiscal version number, stamped on every chain entry and close, with a harness that refuses fiscal changes without a bump. The technical-document facts are in §6. | S |

**The design in one paragraph.** One append-only table, `till_chain`, holds per truck a gap-free sequence of entries:
- an order version;
- a payment;
- a day, month or year close;
- an archive.

Each entry stores its **sealed payload as text**: canonical, with no personal data. It also stores `sha256(payload)` and
`hash = sha256(prev_hash ‖ seq ‖ kind ‖ ref ‖ payload_hash)`.

Database triggers write the entries, so the code live today is covered with no change, using the receipt-number pattern (one
counter row per truck, never failing a sale). A guard trigger on `orders` and `order_payments` compares only the **sealed
fields**:
- personal data, notes, kitchen fields and cached fields stay freely writable, so retention and account deletion never break the chain;
- a change to sealed fields **before the order's trading day is closed** becomes a new chained version, automatically;
- **after the close** it is refused;
- deleting sealed rows is refused.

The guard starts in **observe** mode (it logs and never blocks), and is switched to **enforce** only after the reversal code is
deployed.

---

## 2 · A — today's state, point by point

### A1 · Records can't be changed

| What | Where | State |
|---|---|---|
| Finished-order lock | `app/api/dashboard/action/route.ts`: `cancel` [:458-459](app/api/dashboard/action/route.ts#L458-L459), `edit` (FINISHED_STATUSES, around [:820](app/api/dashboard/action/route.ts#L820)) | Route only, and **not deployed**. The customer cancel (`app/api/orders/cancel/route.ts:114`) has a time cutoff, not a status lock. Every other writer has no status check. |
| Database triggers on `orders` | live (SQL 1) | `orders_fill_currency_country`, `orders_receipt_no` and `orders_stamp_vat_regime` on INSERT; `orders_set_updated_at` and `orders_receipt_no_keep` (receipt_no only) on UPDATE. **Nothing refuses a change or a delete.** |
| Triggers on `order_payments`, `action_audit_log` | live | **None.** |
| Grants | france-readiness-1 §5 | anon and authenticated have no grants. **The service role (which every route uses) can UPDATE and DELETE anything.** Row triggers still fire for the service role, so a trigger guard works against it. |
| Cascades | SQL 5 | `order_payments` → `orders` ON DELETE **CASCADE**, and → `trucks` ON DELETE **CASCADE**. `review_requests` and `loyalty_stamps` cascade from orders. `orders` → `trucks` is NO ACTION. |
| Versions of edited orders | — | **None.** An edit overwrites in place (`route.ts:1028`). The france-records-1 audit row `order_edited` has before/after items, deals and totals, but it is best-effort, not deployed, and its table is not protected. |
| Undo | `reverseCollectionPayment` [lib/payments/ledger.ts:760-830](lib/payments/ledger.ts#L760-L830) | For an in-person charge with no external reference, it **deletes** the row (`:821`) after `logActionOrThrow`. For real money (Stripe), it writes a compensating row. |
| Failed online refund | `removeFailedOnlineRefund` [lib/payments/online.ts:206-238](lib/payments/online.ts#L206-L238) | **Deletes** the refund row when Stripe later fails the refund. |
| Counter refunds | `refundOrder` [lib/payments/refund.ts:127](lib/payments/refund.ts#L127) | Online card only. A cash or in-person card refund has no row. A cancelled counter order keeps its charge and gets no refund (live: 3 `cancelled/paid`). |
| Receipt number | `orders.receipt_no` + `receipt_counters` (live) | Gap-free per truck, never fails, kept on update. **0 orders numbered yet**: no order has been placed since it went live. |

### A2 · Tamper-evident

- No hash, `prev_hash`, signature or chain anywhere in `app/`, `lib/` or the migrations.
- **Available:** `pgcrypto` 1.3 in schema `extensions`; Postgres **17.6**, with a built-in `sha256(bytea)`; `supabase_vault`;
  `pg_cron` (used today only for three jobs: the event scheduler, the heartbeat, and pruning).

### A3 · Closings

- **Nothing frozen.** Nothing in the code is called close, clôture, Z or journal.
- **The closest thing:** `lib/accounts/daily-totals.ts` (france-records-1, not deployed). For a period it gives per day and per
  VAT rate: sales, refunds, net and VAT. It counts accepted orders, uses each order's `tax_breakdown`, and counts a cancellation
  after payment as a refund on the cancellation day. **It uses the order's placed date in the truck's time zone**, which matters
  in E.
- **Per payment method:** no daily figure today. `order_payments.channel` (online / in_person_stripe / in_person_other) and
  `method` (cash / card / null) hold it.
- **Tax year:** `country_settings.tax_year_start_month/day` (NULL = calendar year; France NULL). `lib/accounts/periods.ts`
  builds the regime's periods.
- **The truck's time zone:** `trucks.timezone`, else the country's `default_timezone` (`lib/truck-time.ts`). Live, every truck
  with orders has `timezone` NULL except one US truck, so the country default applies.

### A4 · Archive

- There is no export of the full record. The CSVs (Reports Orders and Items, accountant Orders and Events, daily totals) are
  per-period downloads from live rows. They aren't stored, and two of them carry customer names.
- **Buckets (SQL 7):** `demo-menus`, `outreach-attachments`, `post-designs`, `post-fonts` and `truck-documents` are private;
  `truck-media` is public. None is suitable as-is: they hold other data, under other deletion rules.

### A5 · Software version

- `package.json` `"version": "0.1.0"`, never bumped. No git tags (1,529 commits). Android `versionName "1.1"`, iOS
  `MARKETING_VERSION 1.1`.
- The apps load `www.hatchgrab.com/app` (`capacitor.config.ts`), so **the fiscal logic is always the website's deployed
  commit**. The only build identifier the code reads is `VERCEL_GIT_COMMIT_SHA` / `VERCEL_DEPLOYMENT_ID`, in
  `lib/marketing-cache.ts:28`.

---

## 3 · B — every path that UPDATEs or DELETEs orders, payments, drafts or related rows

**How it was found:**
- a script over `app/`, `lib/` and `components/` matching each `.from('<table>')` to its first chained write;
- plus table-name variables (retention, delete-truck);
- plus the RPCs, and the live functions whose body writes the tables (SQL 3).

**Sealed fields** are defined in §4. **Before seal** means nothing is sealed yet, so the guard has nothing to say.

**The guard's answer** is one of:
- **ALLOW**: no sealed field changes;
- **VERSION**: sealed fields change before the day's close, and a new chain entry is written automatically;
- **REVERSAL**: the code must be changed to add a row instead;
- **REFUSE**.

### B1 · Kitchen and status changes (`app/api/dashboard/action/route.ts`, the KDS and the apps' outbox replay)

| Path | Line | Writes | Legitimate on a completed order? | Guard / chain |
|---|---|---|---|---|
| `confirm` | 360 | status → confirmed | Not on a completed one | pending → accepted changes `fiscal_state` (§4). Usually before seal → ALLOW. On a sealed order → VERSION. |
| `cooking`, `ready`, `undo_ready` | 584, 545, 575 | status | n/a (kitchen flow) | **ALLOW always.** cooking, ready and confirmed all map to `fiscal_state = accepted`, so no version. |
| `adjust_slot_+N` | 2551 | slot, status → confirmed | n/a | ALLOW. `slot` is not sealed, and status stays accepted. |
| `set_buzzer` + replay `placed_at` | 2773 | placed_at (only when it is null, on an offline replay) | n/a | `placed_at` is sealed, but a **null → value** fill is allowed once (the receipt-number pattern). |
| `assign_buzzer_atomic` (DB function) | `lib/buzzer.ts:344` | buzzer_number | n/a | ALLOW (not sealed). |
| Cooking reservation | `lib/orders/cooking-reservation.ts:87, :161` | cooking_reservation | n/a | ALLOW (not sealed). |
| `collected` / `collected_cash` / `collected_card` | 683 (+ `recordCollectionPayment`, ledger `:675`) | status collected, paid_at, collected_at, status_before_collected; **inserts** a charge row | yes, it is the completion | **Seals.** The payment row is chained on insert, and the order is sealed with `fiscal_state = collected`. |
| `undo_collected` | 791 (+ `reverseCollectionPayment` → delete `ledger.ts:821`) | status back, paid_at/collected_at null; **deletes** the charge | A correction of a mis-tap, yes; **deleting is not** | Order: VERSION before the close, REFUSE after. Payment: **REVERSAL** (a new row pointing at the charge). The delete is REFUSED once enforced. |
| `mark_paid*` | 2833 (→ `recordCollectionPayment`) | inserts a charge, recalcs the cache | yes | The payment is chained on insert, and the order sealed (first payment). |
| `undo_mark_paid` | 2891 (→ delete `ledger.ts:821`) | deletes the charge | as undo_collected | **REVERSAL.** |
| `edit` | 1028 | items, deals, totals, tax snapshot, status → modified, line_notes | Before completion, yes (today allowed on paid orders: live 1 `modified/paid`); on finished orders no | VERSION before the day's close; REFUSE after the close or when finished. The route lock already refuses finished orders on this branch. |
| `cancel` (operator) | 465 | status cancelled, cancellation_reason | Not on a finished order; on a paid order, only with a refund | Seals (`fiscal_state = cancelled`). If in-person money was taken: a **refund row** (decision Q5). |
| `reject` / auto-reject cron | `lib/orders/reject-order.ts:82`; `/api/cron/auto-reject-offline-orders` (claims via `claim_order_for_auto_reject`, which only selects) | status rejected | yes (pending only) | Seals (`fiscal_state = rejected`). A pending order is not a sale and is not sealed before then. |
| Walk-up placement + offline replay | 2078 insert, 2070 upsert `ON CONFLICT DO NOTHING` | INSERT | — | No UPDATE. The order is sealed at its first payment or at the close. A replay after its day's close is a **late record** (§5). |
| Pay-at-the-truck switch | `lib/payments/ledger.ts:498` (`switchToHatchCharges`) | total, total_minor and the tax / fee snapshot (drops online-only charges), **only when nothing is paid** | yes | Before the first payment → normally unsealed. If sealed (closed day) → REFUSE. |
| Payment cache | `recalcOrderPayment` `ledger.ts:548` | payment_status, amount_paid | yes (derived) | ALLOW. Not sealed; derived from payments. |
| Application fee fill | `ledger.ts:652-653` | `order_payments.application_fee_minor` / `_refunded_minor`, only where null | yes (HatchGrab's own fee, from Stripe later) | ALLOW. These are not sealed (they are our fee, not the sale). |

### B2 · Customer, events and the order paths

| Path | Where | Writes | Guard / chain |
|---|---|---|---|
| Customer cancel | `app/api/orders/cancel/route.ts:114` | status cancelled | Seals as cancelled. Online card money is refunded through Stripe (the refund row chains). |
| Event cancellation | `app/api/events/action/route.ts:384` | confirmed and pending orders → cancelled | As cancel. A paid order needs its refund (online: Stripe; counter: Q5). |
| Submit: confirmation fields | `app/api/orders/submit/route.ts:1423` | requested_slot, asap_estimate | ALLOW (not sealed). |
| Submit: **the line-notes follow-up move** | `submit/route.ts:1342` (not deployed) | items, deals (notes removed), line_notes | **ALLOW, even if sealed:** the sealed form already strips `specialInstructions` and `slotNotes` (§4), so before and after are byte-identical sealed. Open item 47's "seal only after the follow-up move" is then met by construction. It also runs before any payment, so in practice before any seal. |
| `place_order_atomic_v2` / `place_order_atomic` | DB functions | INSERT only | Not a seal point. |
| Card promotion | `lib/payments/promote-draft.ts:381` | INSERT | Online capture then writes the charge row (chained). |
| Demo walkthrough | `app/api/demo/walkthrough/route.ts:144, :150` | status cooking / ready on demo trucks | Demo trucks are outside the till (Q7) → ALLOW. |

### B3 · Stripe, crons and drafts

| Path | Where | Writes | Guard / chain |
|---|---|---|---|
| Stripe webhook: payment | `app/api/webhooks/stripe/route.ts` → `recordOnlineCardPayment` (`lib/payments/online.ts:86`) | INSERT charge (idempotent) | Chained on insert. Seals the order (first payment). |
| Stripe webhook: refund | → `recordOnlineCardRefund` (`online.ts:144`) | INSERT refund | Chained on insert. |
| Stripe webhook: refund failed | → `removeFailedOnlineRefund` (`online.ts:238`) | **DELETE** the refund row | **REVERSAL:** a compensating row pointing at the refund (`reverses_payment_id`, reason `refund_failed`). The delete is REFUSED once enforced. |
| Capture on confirmation / stranded-capture cron | `lib/payments/capture.ts`, `/api/cron/capture-stranded-authorizations` | INSERT via `recordPaymentEvent` + the cache | Chained on insert. |
| Stale-authorisation cron | `/api/cron/cancel-stale-authorizations` → `markAuthorizationCancelled` | `order_drafts` only | Drafts are not sales → outside the till. |
| Drafts | `lib/payments/order-drafts.ts` 204 (delete the truck's unpromoted drafts on create), 321, 383, 418 (`erasePii`), 445, 468 | `order_drafts` | Outside the till. A draft becomes a record only when promoted to an order. |
| `purge_order_drafts()` | DB function, called by retention | DELETE expired unpromoted drafts | Outside the till. |
| **Retention** (daily 04:30 UTC) | `lib/order-retention.ts:151` (orders and drafts: name, email, phone, notes, line_notes, item / slot notes); `:170` deletes `whatsapp_logs` / `messages`; enquiries | personal fields only | **ALLOW.** Every field it writes is outside the sealed set (§4). On old-style orders it rewrites `items` / `deals`, but only their note keys, which the sealed form strips. |
| **Account deletion** | `lib/account-deletion.ts:129` (orders), `:190` (drafts); trucks / operators anonymised | the same personal fields, plus `trucks` / `operators` identity | **ALLOW,** as retention. The chain holds `truck_id`, never the truck's or the customer's names. (france-privacy-2 has this file open; not touched.) |
| Billing usage | `lib/billing/store.ts:255-260` | `billing_usage_orders` (HatchGrab's billing) | Not a sales record → outside. |

### B4 · Deletes (demo, admin, cascades)

| Path | Where | Guard |
|---|---|---|
| Demo restart | `lib/demo-restart.ts:79` (orders), `:105` | Demo trucks (`plan = 'demo'`, not a customer) are outside the till → ALLOW. |
| Demo re-provision | `lib/provision-demo-event.ts:135, :142` | the same. |
| Demo seeding cleanup | `lib/seed-demo-orders.ts:1017` | the same. |
| Demo-cleanup cron | `/api/cron/demo-cleanup` → `deleteTruckCascade` (prefix `demo-` only) | the same. |
| Admin › delete truck | `app/api/admin/delete-truck/route.ts` → `lib/delete-truck.ts:64` (orders first; `order_payments` cascades from orders **and** from trucks) | The route refuses when any payment row exists. The **guard REFUSES** any delete of a sealed order or of any payment of a till truck, **including cascaded deletes**: row triggers fire on FK cascades. A test truck with sealed records can then no longer be deleted (Q7). |
| Loyalty / reviews | FK cascades from orders | They only fire if an order is deleted, which the guard refuses for till trucks. |

**Nothing else writes these tables.** The loyalty and review crons write their own tables only. `claim_order_for_auto_reject` and
`find_stranded_authorisations` only read.

---

## 4 · C — what gets sealed, and why the chain survives retention and account deletion

**Rule:** a chain entry holds a **whitelist** of fields, as a canonical text payload. It holds **no** name, email, phone, order
note, line note, slot note, table reference or free-text reason. Retention and account deletion write only fields outside the
whitelist, so they change no sealed byte, and verification still passes.

### C1 · Sealed order fields (`kind = 'order'`, one entry per version)

| Group | Fields |
|---|---|
| Identity | `truck_id`, `order_key`, `receipt_no`, `id` (display no.), `version` (1, 2 …) |
| When / where | `event_date`, `event_id`, `van_id`, `placed_at` (else `created_at`), `collected_at` |
| What | `source`, `order_type`, **`items` and `deals` with `specialInstructions` and `slotNotes` removed** (name, quantity, unit_price, modifiers, dish id and rate where stamped, cartKey, source), `discount_code`, `discount_amt` |
| Money | `subtotal`, `total`, `total_minor`, `currency`, `country`, `food_minor`, `tax_minor`, `tax_rate_milli`, `tax_inclusive`, `tax_label`, `tax_breakdown`, `tip_minor`, `tip_pct_bps`, `service_fee_minor`, `service_fee_recipient`, `card_surcharge_minor`, `card_fee_payer`, `vat_regime` |
| State | `fiscal_state`: `accepted` (confirmed / modified / cooking / ready), `collected`, `cancelled` or `rejected`, mapped from `status` |
| Chain context | `trading_day` (§5), `software_version`, `sealed_reason` (`first_payment` / `final_state` / `day_close` / `edit` / `baseline`) |

**Not sealed:**
- personal: `customer_name`, `customer_email`, `customer_phone`, `notes`, `line_notes`, `table_ref`;
- the truck's free text: `cancellation_reason`, `rejection_reason`;
- kitchen: `slot`, `requested_slot`, `asap_estimate`, `cooking_reservation`, `buzzer_*`, `capacity_ack_at`, `status_before_collected`;
- caches: `payment_status`, `amount_paid`, `paid_at`, `updated_at`;
- HatchGrab's fee: `application_fee_minor`, `card_funding`;
- legacy: `modify_type`, `modify_data`, `deal_savings`, `extras`, `bundle`, `tax_rate_bps`.

### C2 · Sealed payment fields (`kind = 'payment'`, one entry per row, written on insert)

- `id`, `order_key`, `truck_id`, `kind`, `channel`, `method`, `amount_minor`, `currency`, `state`, `external_ref` (the Stripe id),
  `livemode`, `created_at`, plus the new `reverses_payment_id` and `reason` (till-pack-2).
- **Not sealed:**
  - `note`: free text, and it can hold an operator's words;
  - `created_by`: a staff user id; the actor stays in `action_audit_log`;
  - `idempotency_key`, `application_fee_minor`, `application_fee_refunded_minor`, `card_funding`.

### C3 · Close and archive entries

- A close entry seals the close row: totals, receipt range, grand totals, and the chain head at closing (§5).
- An archive entry seals the archive manifest: the file names and the sha256 of each.
- Neither holds personal data.

### Is it workable? Yes, with one rule

- The sealed form of `items` / `deals` is computed **with the note keys removed**, by the same logic as `splitLineNotes`. Done
  in SQL, the order of the remaining keys can't matter (france-notes-1's jsonb point).
- For **old-style** orders (notes inside `items`, as all 3,061 live orders and the deployed code have them), retention and
  account deletion blank `specialInstructions` / `slotNotes` inside `items`. The sealed form never had those keys, so its bytes
  don't change.
- Proved in till-pack-1: seal an old-style and a new-style order, run retention's and account deletion's patches, and verify.
- **One residual:** an operator can type personal data into a dish name or a modifier on the menu. That isn't customer data
  entry, and it's outside the scope here.

---

## 5 · D and E — when an order is sealed, and the daily close

### D · Seal moments

An order gets its first chain entry at the **first** of:

1. **its first payment row** (any channel). The payment is chained, and the order's version at that moment is sealed with it;
2. **a final state:** collected, cancelled or rejected;
3. **its trading day's close**, for every accepted order of that day still unsealed. Live, about 2,100 past orders were never
   collected or marked paid (SQL 10: 1,551 `confirmed/unpaid` and 205 `ready/unpaid`). Without this step most real sales would
   never be sealed.

- **Pending orders** (not accepted) are sealed only when accepted, rejected or cancelled. At a close, a pending order of that day
  is listed as "not accepted" with its receipt number, so the receipt range has no unexplained gap.

**Edits:**

| When | What happens |
|---|---|
| Before the first seal | Free, exactly as today. |
| Sealed, trading day not yet closed | Allowed. The guard trigger appends **version n+1** (the old version stays in the chain). Kitchen moves (cooking / ready / slot / buzzer) never make a version, because they aren't sealed. |
| Trading day closed | **Refused** by the database (enforce mode). The route turns that into a 409. A later correction is a **new row**: a refund or reversal payment, dated the day it is made. |
| Finished (collected / cancelled / rejected) | The route lock refuses edit and cancel, as on this branch. Undo of collected is allowed before the close as a VERSION + REVERSAL, and refused after it. |

### E · Daily close

**The trading day (recommendation, Q2):**
- **An order's trading day is its `event_date`.** It is NOT NULL on every order. For an event that runs past midnight it is the
  event's date, so the whole service lands on one day. A pre-order lands on the day it is served, not the day it was placed.
- **A payment's trading day** is its order's trading day if that day is still open when the payment is recorded; otherwise it is
  the day the payment is recorded. So a late refund counts on its own day.
- **The close of day D runs at the first cron pass after 06:00 on D+1, truck time** (the truck's zone, else the country's).
- **Why not the placed date:** live, 1,501 of 3,061 orders were placed on a different date from their event date (SQL 11:
  pre-orders). With the placed date, Thursday's close would seal Saturday's pre-orders and freeze them before they were served.
- ⚠️ **The daily-totals file** (france-records-1, not deployed) dates sales by **placed** date. The Z and that file would then
  disagree for pre-orders. Q3 asks whether to align the file.

**Several vans:** one close per truck (the business), with a per-van breakdown inside. **Walk-up and online:** both counted, with
a per-channel breakdown (`orders.source` for the channel, not the has-an-email rule).

**What counts:**

| Line | Rule |
|---|---|
| Sales per VAT rate | Accepted or collected orders of day D. Each order's `tax_breakdown`, else its single rate (the daily-totals rules: largest remainder, rounding per rate). Incl. VAT, net excl. VAT, VAT. |
| Refunds per VAT rate | Refund rows of day D, split over the order's rates in proportion (as the daily-totals file). Reversals are shown separately as **corrections**, not refunds. |
| Payments per method | Charge rows of day D: cash; card in person (`in_person_stripe` and `in_person_other/card`); card online; in person with no method; refunds and reversals per method. |
| Accepted, no payment recorded | The value of day D's accepted orders with no charge row (today the common case at the hatch: 1,551 live). Shown so the Z doesn't pretend these were paid (Q4). |
| Not counted | Pending and rejected orders. Cancelled orders with no money taken. |
| Counts | orders by `fiscal_state`; receipt numbers (first, last, count, and any number issued but not sealed); refunds; reversals. |
| Late records | Entries sealed today whose natural day was already closed: a late offline walk-up or a late payment. **Listed and totalled in today's close, flagged with their own day.** A closed day is never reopened. |
| Grand totals | **GT** = previous GT + the day's net sales incl. VAT; never resets (not at month, year or regime change). **GT absolute** = previous + \|sales\| + \|refunds\| + \|corrections\| (Q11). |
| Chain head | The last `seq` and `hash` included, and `software_version`. |

**Late cases:**
- **A late offline order:** a walk-up typed offline on Saturday and replayed Monday after Saturday's close. Its sealed
  `trading_day` stays Saturday. It is sealed Monday and appears in **Monday's close under "late records"** with its date.
  Saturday's Z is untouched.
- **A late refund:** it belongs to the day it is made. Nothing reopens.

**Month and year:**
- **The month close** runs after the month's last day close. It sums those day closes, checks them against the chain, and carries
  the GT.
- **The year close** follows `country_settings.tax_year_start_month/day` (NULL = calendar), and triggers the yearly archive.
- Days with no activity get no day close. Month and year closes are always written, even at zero, so the series has no gaps
  (Q12).

**Where they are stored:** `till_closes` (truck_id, kind day/month/year, period_start, period_end, time_zone, totals jsonb, gt,
gt_abs, first_seq, last_seq, head_hash, software_version, created_at). It is append-only, and each close is also a chain entry.
The figures are computed in TypeScript, reusing `lib/accounts/daily-totals.ts`'s rules, so the Z and the accountant file share
one engine. They are written through one database function, which seals the day's leftovers, writes the close and appends the
chain entry **in one transaction**. supabase-js can't open a transaction, so the function does it.

---

## 6 · F — the archive, and point 5's version numbering

### F · Archive

**Format:** one ZIP per truck per tax year (plus on-demand ranges). Every file inside is open and plain:

| File | Contents |
|---|---|
| `README-FR.txt` / `README-EN.txt` | The explanatory note: what each file holds, the field list, how the chain and grand totals work, and how to verify with `sha256sum` alone. Also the software name and version, the period, the truck's legal name, SIREN/SIRET and VAT number as at archive time, and the time zone. |
| `chain.jsonl` | Every chain entry of the period: seq, kind, ref, the **exact payload text**, payload_hash, prev_hash, hash. Self-verifying. |
| `orders.csv`, `order_lines.csv`, `payments.csv`, `closes.csv` | The sealed fields as tables, UTF-8 with BOM, ISO dates, dot decimals: easy to open in a spreadsheet. **No personal data.** |
| `manifest.json` | sha256 of each file, the period, the first and last seq, the head hash at archive time, and `software_version`. |

**Protection:**
- **Storage:** a new **private** bucket `till-archives`, path `<truck_id>/<year>/…`. No storage policies, so only the service
  role can read it. The owner gets a short-lived signed link in Manage later (no screen now).
- **Tamper evidence:** the manifest's hash is appended to the chain (`kind = 'archive'`), so a changed archive no longer matches
  the chain.
- **Lifetime:** kept **10 years** from the end of the year it covers. No job deletes it, and account deletion and
  `deleteTruckCascade` never touch it.
- **No legal hold in Supabase storage:** it has no object lock. A second copy outside Supabase (Q10) would give real
  immutability.

**Size:**
- One order entry is about 1 KB of payload, and a payment about 0.3 KB.
- The busiest truck had 1,797 orders in 365 days (SQL 8), which with versions and payments is about 4,000 entries, or about 4 MB
  uncompressed, **about 1 MB zipped** a year.
- All trucks today are well under 10 MB a year.
- `orders` is 3 MB in total today, at 538 bytes per row on average.
- **No ZIP library is installed** (`jszip`, `archiver`, `fflate` and others are absent). One small dependency is needed (`fflate`
  recommended: no native code). Otherwise, store the files unzipped under the period's folder.

### Version numbering (point 5) and the technical-document facts

**Proposal (Q13):**
- The fiscal core gets its own number, `HatchGrab till module X.Y.Z`, in `lib/till/version.ts` and mirrored in the database
  (`till_settings.software_version`).
- **X (major)** changes when anything that seals, chains, guards, closes, archives or verifies changes. That is the version an
  attestation names.
- **Y** is a non-fiscal change within the till module. **Z** is a fix with no effect on what is recorded.
- Every chain entry and close carries the number.
- A harness pins a sha256 of the fiscal source files (`lib/till/**`, the till migrations, the guard and chain SQL) per version.
  It fails if they change without a bump.
- The website's other changes don't move the fiscal number. The deploy commit sha is recorded next to it in each close, for
  traceability.
- **My understanding of BOFiP** (BOI-TVA-DECLA-30-10-30): the numbering must tell major from minor versions, and the attestation
  covers the major version. Check the text before relying on this.

**Facts a technical document needs** (everything below will exist after the plan in §8):
- **Identification:** software name, editor, major.minor.patch, the deploy commit, and where it runs (web and the apps, which
  load the same site).
- **Unalterability:** the sealed field list (§4), the guard rules (§3), what is refused vs versioned, and that a correction is
  always a new row.
- **Security:** sha256 chain per truck; append-only tables (triggers, and no UPDATE/DELETE grants); `action_audit_log` made
  append-only too; the verify function and the offline verifier; how a failure is detected (`till_failures`) and repaired (a
  sweeper that seals backlog, flagged late).
- **Preservation:** the closes (day, month, year), the grand totals, their storage, never deleted.
- **Archiving:** format, contents, location, 10 years, the manifest hash in the chain, and how to verify.
- **Data excluded and why:** personal data, under the privacy policy and GDPR.
- **What the truck must do:** use HatchGrab for every sale (cash included) and not delete its account during the retention period.

---

## 7 · G — risks to live trading (Pizzeria Gusto shares the database)

**General rules for every change:**
- Additive only: new tables, nullable columns, new triggers.
- No `place_order_atomic_v2` change.
- Triggers on order tables **never fail a sale**: their own exception block, `lock_timeout` 2 s, failures to `till_failures`, a
  WARNING. Proved like the receipt number.
- The guard ships in **observe** mode.
- Each migration is pre-flighted, then re-checked, with `scripts/db-rollback-proofs.cjs`. New modes `--preflight-till-N <file>`
  and `--till-N-check` run on demo/test trucks only, ROLLED BACK, never COMMIT, with 5 s / 3 s timeouts and counts identical
  before and after.

| Change | Backward-compatible with `origin/main` because | Proved with the rollback script (before applying = `--preflight-till-N`; after = `--till-N-check`) |
|---|---|---|
| `till_chain`, `till_chain_heads`, `till_failures`, `till_guard_events`, `till_settings` (new tables; RLS on, no grants to anon/authenticated; `till_chain` with UPDATE/DELETE/TRUNCATE refused by trigger and revoked from the service role) | Nothing reads or writes them today | The tables exist; an UPDATE and a DELETE on `till_chain` are refused; grants as expected. |
| `orders.sealed_at`, `sealed_version`; `order_payments.reverses_payment_id`, `reason` (nullable, no default) | Selects name their columns or use `*`; extra null columns change no answer the code sends (as `receipt_no`, `line_notes`) | Old-style `place_order_atomic_v2` call (vat-live-check-1's), walk-up insert, replay upsert and promotion insert all succeed, with the new columns null. |
| Chain-append trigger on `order_payments` INSERT, and the seal on an order's first payment or final state | Never fails the insert; one extra row in the same transaction; a per-truck lock like `receipt_counters` | Collect, mark paid, online charge and refund each chain exactly one entry plus the order version. A forced failure (the chain table renamed in a savepoint) still inserts the payment, with a `till_failures` row. Two connections: truck B not blocked; truck A's waiter goes in after ≤ 2 s. The chain verifies. |
| The guard on `orders` / `order_payments` UPDATE/DELETE, **observe mode** | Never blocks; logs would-be refusals to `till_guard_events`; auto-versions before the close | `origin/main`'s undo (DELETE) still deletes and logs a guard event. Edit before the close → version 2. The retention patch (old- and new-style) and account deletion's patch → no version, still verifies. Kitchen moves → no version. Demo truck delete → allowed. |
| `action_audit_log` append-only trigger | The code only inserts (B: no update or delete anywhere) | An insert works; an UPDATE and a DELETE are refused. |
| Reversal and counter-refund **code** (till-pack-2), deployed | The balance logic must treat a `(charge, reversal)` pair as nothing. 🔴 **Deployed code would show a reversal as "refunded":** `getOrderBalance` counts any refund row, and paid 0 with a refund row reads as refunded ([lib/payments/ledger.ts:213-221](lib/payments/ledger.ts#L213-L221)). Reversal rows must come **only from the new code**, and a code rollback after reversals exist would show them as refunded. | Harness: undo collected / mark paid → payment status `unpaid`, as today. Rollback proof: a reversal row inserts and chains, and its pair nets to 0 in the new balance. |
| Guard switched to **enforce** | Only after till-pack-2 is live and `till_guard_events` shows no unexpected refusal for 7 days | Every path in §3 is replayed: allowed ones pass; refused ones (a delete of a sealed payment, an edit after the close) raise the named sqlstate, and the row is unchanged. |
| Close function and cron (till-pack-4) | New code and a new cron; reads the order tables, writes only `till_closes` and the chain, and seals leftovers through the trigger path | On a demo truck in one rolled-back transaction: seed a day; close; the totals equal `dailyTotals`; a late replay lands in the next close; a second close of the same day is refused; the GT carries. |
| Archive bucket and job | A new private bucket; no existing code touches it | The bucket is private with no policy (SQL); a test upload by service role; an anon fetch is refused. |

**Specific risks:**
- **Gusto's undo:** in enforce mode, an undo of yesterday's collection is refused. Today that is a rare correction. The route will
  say why, and a refund or reversal is the way to correct it.
- **Locks:** each truck's chain counter row is taken by its own payments and seals. Gusto's peak is a few orders a minute, the
  same order of contention the receipt counter already has (two-connection proof in france-records-1: 19–20 ms).
- **Realtime:** `orders` is in the publication. The trigger's version entries go to `till_chain`, which is not published.
- **Superuser bypass:** the database owner can disable triggers. That is why the chain exists: a tampered row no longer matches
  its last sealed payload, which the verify tool reports. Q14 asks whether to anchor heads outside the database.

---

## 8 · H — build plan

| Prompt | Size | What it changes | What must be proved | Needs from you |
|---|---|---|---|---|
| **till-pack-1 · The chain, observe mode** | M | Migration: the five tables, two columns on orders, the SQL functions `till_sealed_order` / `till_sealed_payment` (the canonical text of §4), `till_append`, the payment-insert trigger, the seal-on-final-state / first-payment logic, the guard in **observe** mode, `action_audit_log` append-only, `till_verify(truck)`. Script `scripts/till-verify.cjs` (offline verify of a `chain.jsonl`). Rollback-script modes. No route change. | §7 rows 1–5, live, rolled back, before and after. A harness: sealed form = whitelist; no personal key can appear; the retention and account-deletion patches keep `till_verify` true; demo trucks skipped. `place_order_atomic_v2` md5 unchanged. | Q1, Q7, Q8 |
| **till-pack-2 · Reversals and counter refunds** | M | `undo_collected` / `undo_mark_paid` / failed refund → reversal rows (`reverses_payment_id`, `reason`), never deletes. `getOrderBalance` nets reversal pairs. `refundOrder` accepts in-person cash / card (API only, no screen). A cancel of a counter-paid order writes the refund row (if Q5 = yes). The route maps the guard's sqlstates to 409. | Every customer-facing output byte-identical (emails, tickets, status page, dashboard). Payment status after undo is `unpaid`, as today. Audit rows unchanged in shape. Sweep against start. | Q5; **deploy by you** |
| **till-pack-3 · Guard enforce** | S | One migration: `till_settings.guard_mode = 'enforce'`. `deleteTruckCascade` / the admin route also refuse on sealed records. | Before: 7 days of `till_guard_events` read back (read-only SQL) with no unexpected path. Rollback proof: every §3 path, allowed ones pass and refused ones raise. | Q6 (when) |
| **till-pack-4 · Closes** | L | `till_closes`; the close function (seal leftovers + close + chain in one transaction); `lib/till/close.ts` reusing `lib/accounts/daily-totals.ts`; cron `/api/cron/till-close` (hourly; closes D after 06:00 D+1 truck time); month and year closes (tax year from `country_settings`); late records; GT and GT absolute. | A pure harness with fixtures: past-midnight event, pre-order, several vans, a late offline replay, a late refund, a cancelled counter sale, a franchise order at 0 %, mixed rates; the Z equals the daily-totals file under the agreed date rule. Rollback proof of the function on a demo truck. Idempotent re-run. | Q2, Q3, Q4, Q11, Q12 |
| **till-pack-5 · Archive** | M | The private bucket `till-archives`; `lib/till/archive.ts` (CSV + JSONL + README FR/EN + manifest, zipped with `fflate`); the yearly run after the year close; on-demand by API (admin or owner); the manifest hash chained. | The archive verifies offline with `scripts/till-verify.cjs` and `sha256sum`; no personal data in any file (harness greps the fixture); the bucket is private (SQL). | Q9, Q10 |
| **till-pack-6 · Version and documents** | S | `lib/till/version.ts`, the source-hash pin harness, the version stamped on chain entries and closes (from pack-1 on, as `0.x` until this pack sets `1.0.0`), a draft technical document (§6) and a draft attestation text following BOI-LETTRE-000242 for you to review with whoever signs. | The pin harness fails on an unbumped change to a fiscal file. | Q13, Q15 |
| **(later) screens** | — | The Z view, archive downloads and the refund at the counter, after your mockups. | — | — |

**Order and deploys:**
- pack-1 needs no deploy: it is triggers only, so it covers `origin/main`.
- pack-2 must be deployed by you before pack-3.
- pack-4 and pack-5 need a deploy for their crons.
- Seal / hash only after france-notes-1's move is deployed (Open item 47): pack-1 is safe before then too (§3 B2), but the
  baseline (Q8) is best taken after that deploy, so new orders are new-style from the first sealed entry.

### Decisions (plain questions, with my recommendation)

1. **Seal moments:** seal an order at its first payment, at a final state (collected / cancelled / rejected), or at its day's
   close, whichever comes first? **Recommend yes.**
2. **Trading day:** is an order's trading day its `event_date`, with a payment on its order's day while that day is open (else
   the day it is recorded), and the close of day D run after 06:00 on D+1, truck time? **Recommend yes.**
3. **The daily-totals file:** should it date sales by `event_date` too, so the Z and the file agree (today it uses the placed
   date; not deployed)? **Recommend yes.**
4. **Unrecorded payments:** should the Z count accepted orders with no payment recorded as sales, shown on their own line
   ("accepted, no payment recorded")? **Recommend yes:** it matches the daily-totals file, and the line makes the gap visible.
5. **Cancelling a paid counter order:** should it automatically record a counter refund row for the money taken, with the
   original method? **Recommend yes:** the daily-totals file already treats that money as refunded on the cancellation day.
6. **Enforcing the guard:** switch the guard to enforce once till-pack-2 is deployed and 7 days of guard events show nothing
   unexpected, refusing edits and undos after a day's close? **Recommend yes.**
7. **Demo and test trucks:** keep plan `demo` trucks (and `demo-` ids) outside the till (no chain, no guard, no closes), with the
   proof script switching the till on for them inside its rolled-back transaction only? **Recommend yes.** Test trucks on other
   plans would be in the till, and then can't be deleted once they have sealed records.
8. **Baseline:** seal all existing orders and payments once at go-live as `baseline` entries (their state that day, marked as
   not sealed at the time)? **Recommend yes, after the france-notes-1 deploy.**
9. **Archive lifetime and the privacy policy:** keep archives 10 years for every truck in every country? The privacy policy says
   accounting records are kept 6 years. The archive holds no customer data, but a sole trader's legal name is in it. **Recommend
   10 years everywhere, and a policy line "at least 6 years, 10 where the law requires", for your approval.**
10. **A second copy:** should the yearly archive also be kept outside Supabase (for example a storage service with object lock),
    or emailed to the truck owner? **Recommend:** email the owner the archive's hash and a download link now, and decide on a
    second store when the first French VAT-registered truck signs up.
11. **Grand totals:** keep both a perpetual grand total (net sales incl. VAT) and a perpetual absolute total (sales + refunds +
    corrections, all positive), never reset? **Recommend yes.**
12. **Empty periods:** skip day closes for days with no activity, but always write month and year closes, even at zero?
    **Recommend yes.**
13. **Version numbering:** number the fiscal core as "HatchGrab till module X.Y.Z", with the major number bumped on any fiscal
    change and a harness enforcing it? And what name should the attestation use? **Recommend yes; you pick the name.**
14. **Anchoring outside the database:** should each day's chain head hash also be stored outside the database? **Recommend:** it
    goes into the archive manifest now. Revisit a daily external anchor later, as it needs a destination you choose.
15. **The attestation:** who signs it for HatchGrab (the editor's legal representative), and is the HatchGrab legal entity ready
    to be named on it? It is your decision; no build depends on it until pack-6.

---

## 9 · Things you should know

1. **The receipt number has never been used.** 0 orders numbered, 0 failures: no order has been placed since the trigger went
   live. Its first real use will be live trading.
2. **Collected but unpaid:** 237 orders are `collected/unpaid`, of which 92 have no `paid_at` either: older rows from before the
   payment ledger. They seal as collected, with "no payment recorded".
3. **The till law's bank exemption doesn't cover HatchGrab at the hatch.** Cash and unmarked counter sales mean most trucks take
   payments outside a qualifying bank (§83.9). The till work is needed for VAT-registered French trucks regardless.
4. **Until pack-3, nothing is refused.** Observe mode gives tamper evidence (the chain plus guard events) but not
   unalterability. Don't tell VAT-registered French trucks that HatchGrab replaces their till until pack-3 to pack-6 are done and
   the attestation is signed (Open items 43, 47).

## 10 · Not checked

- The law itself beyond §83.9's recorded research: NF525's exact grand-total definitions, and BOFiP's versioning text. Q11 and
  Q13 need checking against the texts.
- The apps' native code (the outbox lives in `lib/native/`). Replays arrive through the same routes, so the paths in §3 cover
  them.
- Performance under a burst, beyond the receipt counter's precedent. It will be measured in the pack-1 proofs.

## 11 · SQL run (all read-only; each was also shown in chat as it ran)

```sql
select c.relname as tbl, t.tgname, t.tgenabled, pg_get_triggerdef(t.oid) as def
from pg_trigger t join pg_class c on c.oid = t.tgrelid join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and not t.tgisinternal
  and c.relname in ('orders','order_payments','order_drafts','action_audit_log','receipt_counters','receipt_no_failures','production_slot_usage','truck_events','trucks','country_settings')
order by 1, 2;
```
→ the triggers in A1; none on `order_payments` or `action_audit_log`.

```sql
select p.proname, pg_get_function_identity_arguments(p.oid) as args, p.prosecdef as security_definer,
  (pg_get_functiondef(p.oid) ~* 'update\s+(public\.)?orders\b') as upd_orders,
  (pg_get_functiondef(p.oid) ~* 'delete\s+from\s+(public\.)?orders\b') as del_orders,
  (pg_get_functiondef(p.oid) ~* '(update|delete\s+from)\s+(public\.)?order_payments\b') as w_payments,
  (pg_get_functiondef(p.oid) ~* '(update|delete\s+from)\s+(public\.)?order_drafts\b') as w_drafts,
  (pg_get_functiondef(p.oid) ~* 'insert\s+into\s+(public\.)?(orders|order_payments)\b') as ins
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.prokind = 'f'
  and pg_get_functiondef(p.oid) ~* '(orders|order_payments|order_drafts)\b'
order by 1;
```
→ no rows (Postgres reads `\b` as backspace). Re-run with `\y`:

```sql
select p.proname, pg_get_function_identity_arguments(p.oid) as args, p.prosecdef as security_definer,
  (pg_get_functiondef(p.oid) ~* 'update\s+(public\.)?orders\y') as upd_orders,
  (pg_get_functiondef(p.oid) ~* 'delete\s+from\s+(public\.)?orders\y') as del_orders,
  (pg_get_functiondef(p.oid) ~* '(update|delete\s+from)\s+(public\.)?order_payments\y') as w_payments,
  (pg_get_functiondef(p.oid) ~* '(update|delete\s+from)\s+(public\.)?order_drafts\y') as w_drafts,
  (pg_get_functiondef(p.oid) ~* 'insert\s+into\s+(public\.)?(orders|order_payments)\y') as ins
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.prokind = 'f'
  and pg_get_functiondef(p.oid) ~* '(orders|order_payments|order_drafts)\y'
order by 1;
```
→ `assign_buzzer_atomic` updates orders; `purge_order_drafts` writes drafts; `place_order_atomic` and `_v2` insert; the rest only read.

```sql
select table_name, string_agg(column_name || ':' || data_type || case when is_nullable='NO' then '!' else '' end, ', ' order by ordinal_position) cols
from information_schema.columns where table_schema='public'
  and table_name in ('orders','order_payments','order_drafts','action_audit_log','receipt_counters','country_settings')
group by table_name order by 1;
```
→ the column lists used in §4 (`orders.event_date` NOT NULL; `order_payments` has no `updated_at`).

```sql
select conrelid::regclass as child, confrelid::regclass as parent, conname, confdeltype as on_delete, pg_get_constraintdef(oid) as def
from pg_constraint where contype='f'
  and (confrelid in ('public.orders'::regclass,'public.order_payments'::regclass,'public.order_drafts'::regclass)
       or conrelid in ('public.orders'::regclass,'public.order_payments'::regclass,'public.order_drafts'::regclass))
order by 1,2;
```
→ the cascades in A1.

```sql
select extname, extversion, extnamespace::regnamespace as schema from pg_extension where extname in ('pgcrypto','pg_cron','pg_net','pgsodium','supabase_vault') order by 1;
```
→ pg_cron 1.6.4, pg_net 0.20.0, pgcrypto 1.3 (extensions), supabase_vault 0.3.1.

```sql
select jobid, jobname, schedule, active, left(command, 160) as command from cron.job order by jobid;
```
→ three jobs: auto-event-scheduler, heartbeat-monitor and prune-cron-history. Nothing touches orders.

```sql
select id, name, public, file_size_limit, allowed_mime_types, created_at::date from storage.buckets order by name;
```
→ six buckets (A4).

```sql
select
  (select count(*) from public.orders) as orders,
  (select count(distinct truck_id) from public.orders) as trucks_with_orders,
  (select count(*) from public.order_payments) as payments,
  (select count(*) from public.order_drafts) as drafts,
  (select count(*) from public.action_audit_log) as audit_rows,
  (select pg_size_pretty(pg_total_relation_size('public.orders'))) as orders_size,
  (select round(avg(pg_column_size(o.*))) from public.orders o) as avg_order_row_bytes,
  (select round(avg(pg_column_size(p.*))) from public.order_payments p) as avg_payment_row_bytes,
  (select max(c) from (select count(*) c from public.orders where created_at > now() - interval '365 days' group by truck_id) x) as max_orders_one_truck_365d,
  (select count(*) from public.orders where created_at > now() - interval '365 days') as orders_365d,
  (select count(*) from public.orders where receipt_no is not null) as with_receipt_no,
  (select count(*) from public.orders where line_notes is not null) as with_line_notes,
  (select count(*) from public.orders where tax_breakdown is not null) as with_breakdown,
  (select count(*) from public.receipt_no_failures) as receipt_failures;
```
→ orders 3,061 (5 trucks); payments 883; drafts 13; audit rows 1,789; orders 3,024 kB; 538 / 268 bytes per row; busiest truck
1,797 in 365 days; 0 numbered, 0 with line_notes, 0 with a breakdown, 0 failures.

```sql
select 'payment' as what, kind || '/' || channel || '/' || coalesce(method,'-') || '/' || state as k, count(*) from public.order_payments group by 2
union all
select 'order', coalesce(status,'-') || '/' || coalesce(payment_status,'-'), count(*) from public.orders group by 2
order by 1, 3 desc;
```
→ **payments:** in-person card 641, in-person no method 222, online card 17, cash 2, online refund 1.
**orders:** confirmed/unpaid 1,551, collected/paid 829, collected/unpaid 237, ready/unpaid 205, pending 126, cancelled/unpaid 38,
confirmed/paid 30, ready/paid 29, rejected 6, cancelled/paid 3, modified/unpaid 2, collected/refund_due 2, cancelled/refund_due 1,
cancelled/refunded 1, modified/paid 1.

```sql
select status, payment_status,
  count(*) filter (where event_date < current_date) as past_day,
  count(*) filter (where event_date >= current_date) as today_or_later,
  count(*) filter (where exists (select 1 from public.order_payments p where p.order_key = o.order_key and p.kind='charge')) as with_charge_row,
  count(*) filter (where paid_at is not null) as with_paid_at,
  count(*) filter (where collected_at is not null) as with_collected_at
from public.orders o
group by 1,2 order by 3 desc;
```
→ every order is in the past. Confirmed / ready / pending unpaid: no charge row. Collected/paid: 814 of 829 with a charge row.
Collected/unpaid: 0 charge rows, 145 of 237 with `paid_at`.

```sql
select t.timezone, count(*) as orders,
  count(*) filter (where (coalesce(o.placed_at, o.created_at) at time zone coalesce(t.timezone,'Europe/London'))::date <> o.event_date) as placed_day_differs,
  count(*) filter (where (coalesce(o.placed_at, o.created_at) at time zone coalesce(t.timezone,'Europe/London'))::date = o.event_date + 1) as next_day,
  count(*) filter (where extract(hour from coalesce(o.placed_at, o.created_at) at time zone coalesce(t.timezone,'Europe/London')) < 5) as placed_00_05
from public.orders o join public.trucks t on t.id = o.truck_id
group by 1 order by 2 desc;
```
→ timezone NULL: 3,056 orders, 1,496 placed on another day than the event, none the day after, none between 00:00 and 05:00.
America/New_York: 5, all placed before 05:00 local and on another day.

```sql
select conrelid::regclass as tbl, conname, pg_get_constraintdef(oid) as def
from pg_constraint where contype = 'c' and conrelid in ('public.order_payments'::regclass, 'public.orders'::regclass)
order by 1, 2;
```
→ `order_payments.kind` in (charge, refund); `channel` in (online, in_person_stripe, in_person_other); `method` null / cash /
card; `state` in (pending, succeeded, failed); `amount_minor > 0`. `orders.status` in its 8 values.

```sql
select current_setting('server_version') as pg_version;
```
→ 17.6.

```sql
select (id like 'demo-%') as demo_prefix, plan, is_customer, count(*) as trucks,
  sum((select count(*) from public.orders o where o.truck_id = t.id)) as orders
from public.trucks t
where id like 'demo-%' or plan in ('demo','tester') or id like 'test-%' or is_customer
group by 1,2,3 order by 1,2,3;
```
→ plan `demo`, not customers: 3 trucks + 1 `demo-` truck, 0 orders. Plan `trial`: 3 non-customer trucks with 2,179 orders, and
1 customer truck with 881.
