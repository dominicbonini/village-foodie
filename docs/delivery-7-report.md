# delivery-7 report

16 December 2026 · branch `batch-2` · **one migration applied and committed on its own (20261174, `8540d264`); everything else uncommitted; not deployed** · caffeinate 38314 still running (left alone).

Scope:
- (A) a phone-order delivery charge setting;
- (B) editing the delivery charge in Add order;
- (C) the order of the Add order "Delivery details" panel;
- (D) the customer checkout order on a delivery order;
- (E) re-running the stale checks;
- plus your extra message during the run: "Details missing" / "Required".

Nothing in the brief arrived garbled.

**Two things to know first:**
1. **The dev server was NOT restarted.** The brief says "Dominic has just restarted the dev server", but port 3000 is still PID 49936 (parent 49935), started at 10:42 on 16 Dec. It still serves old server code: `/api/menu` for test-truck has no `truck.delivery`. Your rule was "if it serves stale code, tell me", so I'm telling you. **A restart is still owed, and it's yours to do.** Until then, the proofs that need the server use the current code run in-process (§7).
2. **One question for you (§8 Q1).** "So a phone order never costs more than the same order online" holds for free-from. It does not hold if you set a phone charge *higher* than the online charge: that charge is used as set. I didn't cap it, because the brief also says "phone orders use the phone charge when it is set". Should it be capped at the online charge?

---

## 1. The short version

- **Part A.** Manage › Settings › Delivery has "Different charge for phone orders?" (a switch, off by default) inside the grey charge panel. Switched on, it shows "Phone order charge" (indented, £ box, "Put 0 for free."), starting at 0.00. Switching off saves NULL.
  - Phone orders use the phone charge; online orders never do.
  - Free-from still applies to phone orders.
- **Part B.** In Add order, the Delivery line has the same pencil as item prices.
  - It shows "· phone order" when the phone charge applied.
  - The editor has a one-tap "Free".
  - An edited charge shows a small grey "edited" tag.
  - Total, Take payment, the ticket, the dashboard and the email all use the edited amount; the customer sees only the amount.
  - The server takes an edited charge only on the staff Add order path, checked (whole minor units, 0 up to a typo guard). The checkout ignores any charge sent to it.
  - Pickup drops the charge; back to Delivery starts again from the setting.
- **Part C.** The panel is now:
  - **Address**: postcode + Check → result (+ "Deliver anyway") → house/street → flat → town → note.
  - A divider, then **Customer**: Name and Phone side by side, stacked below 480 px.
  - The cursor starts in Postcode.
- **Extra.** The summary card shows one red line, "Details missing". Tapping it opens the panel at the first missing field. Each missing box gets the red border with "Required" under it. An unticked "Deliver anyway" gets a red outline and no words. The old "Needed for delivery" keys are removed everywhere.
- **Part D.** Delivery checkout order: Delivery address → Delivery time → Your details → Pay. Pickup is unchanged.
- **Part E.**
  - The "Pickup or delivery" button shows for both events, proved with the current code (6/6).
  - The two delivery-5 harnesses still fail at the customer checkout, because the dev server is stale (§7.2).
- **Proof.**
  - Live on test-truck: 20/0.
  - Screens: 24 checks, 11 shots.
  - New pure harness: 33/0.
  - tsc clean; split --check ✓; messages-parity has the same 43 failures as HEAD; translation-check has the same exit codes as HEAD.
- **Left in this state** (read back at the end):
  - test-truck (slug `test-kitchen`): delivery on, phone charge **NULL (off)**;
  - Pizzeria Gusto and Pizza Pasta Mondo On Tour: `delivery_on = false`, phone charge NULL;
  - 2 orders are marked edited, both delivery-7 test orders and both cancelled.

---

## 2. Diagnosis (before any change)

I read the following before changing anything:
- `components/manage/DeliverySettingsCard.tsx`;
- AddOrderPanel (the delivery panel, the summary card, the Delivery line) and `InlinePriceEditor` in `components/dashboard/OrderCard.tsx`;
- `lib/delivery/rules.ts` and `lib/delivery/server.ts` (fee, free-from, the gate);
- `app/api/orders/submit/route.ts` (checkout);
- `app/api/dashboard/action/route.ts` (`manual` = Add order, and `edit_order`);
- the checkout's delivery sections in `app/(app)/trucks/[slug]/order/page.tsx`.

What I found:
- **Charges.**
  - The fee was one rule, `deliveryFeeFor(food, settings)` (0 at or above free-from), used by both the checkout and Add order.
  - Add order sent no fee; the server worked it out.
  - `edit_order` re-derived the fee from the truck's charge.
- **InlinePriceEditor** (the item-price pencil) shows the amount, and on tap a box that commits on Enter or blur. It had no "Free" button. Item prices that have been edited carry **no "edited" mark anywhere**, so there was nothing to reuse: the small "edited" tag is new (§8, point 2).
- **Panel order.** The panel was in the order name, phone, postcode… "Needed for delivery" sat under each missing box, and the summary card said "Address needed" / "Needed for delivery".
- **Checkout.** Delivery time came before the delivery address.

---

## 3. Part A — the phone-order charge

### Migration 20261174 (approved, additive; applied and committed alone as `8540d264`)

- `trucks.delivery_phone_fee_minor integer NULL`, check `NULL or 0…100,000,000`.
  - NULL = phone orders are charged as online (every truck today).
  - A number = the phone charge in minor units; 0 = free.
- `orders.delivery_fee_edited boolean NOT NULL DEFAULT false`: true when staff edited the charge in Add order. The amount stays in `orders.delivery_fee_minor`.
- The self-check rolls back on any surprise:
  - both columns exist as written;
  - every truck is NULL and every order is false;
  - row counts are unchanged;
  - the `delivery_on` trucks are unchanged;
  - Gusto and Mondo have delivery off.
- Run with `node scripts/db-migrate.cjs supabase/migrations/20261174_delivery_7.sql --approved-by-dominic` (sha256 c4056847ba22481a). Result: "applied — one transaction, no error".

### Code

| File | Change |
|---|---|
| `lib/delivery/rules.ts` | `DeliverySettings.phoneFeeMinor` (null or ≥ 0). `phoneDeliveryFeeFor(food, s)` = the phone charge, or the online charge when the phone charge is NULL, with free-from applied as online. `maxEditedDeliveryFeeMinor` and `editedDeliveryFeeOf` are for Part B. |
| `lib/delivery/server.ts`, `components/dashboard/types.ts` | The new column on the truck and order types. |
| `app/api/manage/route.ts` | `update_truck` accepts `delivery_phone_fee_minor`: optional (NULL allowed), 0 … 100,000,000, refused otherwise ("Check this value."). |
| `components/manage/DeliverySettingsCard.tsx` | In the grey panel: Delivery charge → **"Different charge for phone orders?"** + switch + "For orders you take in Add order." → (switch on) **"Phone order charge"** indented, £ box, "Put 0 for free." → Free delivery from. On saves 0 and shows 0.00; off saves NULL. An empty box is refused, as for the main charge. |
| `app/api/dashboard/action/route.ts` | `manual` (Add order) charges `phoneDeliveryFeeFor`. `edit_order` re-derives a phone order's charge from the phone charge (an online order's from the online one), and **keeps an edited charge as it is**. |
| `app/(app)/dashboard/[token]/page.tsx` | The edit preview follows the same rule. |

---

## 4. Part B — editing the charge in Add order

- **The Delivery line.**
  - "Delivery" with the charge and the same pencil as item prices (the same `InlinePriceEditor`).
  - It reads "Free" at £0.
  - "· phone order" in small grey text when the phone charge applied (phone charge set, not edited, free-from not reached).
- **The editor.** `InlinePriceEditor` gained two optional props: `display` (shows "Free" instead of £0.00) and `freeLabel` (a one-tap "Free" button while editing). Item prices use neither, so they are unchanged.
- **Rules.**
  - Only £0 or more is taken; negative input is ignored.
  - An amount equal to the setting counts as not edited.
  - An edited charge shows a small grey "edited" tag, and "· phone order" goes.
  - Pickup drops the charge; back to Delivery starts from the setting again.
- **Where the edited amount shows.**
  - Add order: Total and the Take payment / card buttons.
  - The server: the payload carries `delivery.feeMinor` only when edited.
  - Everything downstream reads the stored order: `delivery_fee_minor` and `delivery_fee_edited = true`. That means the order card, the dashboard, the ticket and the emails. The customer sees only the amount. No customer surface shows the word "edited" (proved for the email and the ticket).
- **The server.** Only `app/api/dashboard/action/route.ts` (`manual`) reads `delivery.feeMinor`, through `editedDeliveryFeeOf(v, maxEditedDeliveryFeeMinor(food, onlineFee, 100 in the currency))`:
  - a whole number of minor units, 0 … the larger of the food total, 10× the online charge, and 100 in the currency;
  - anything else gets 400 `invalid` and nothing is stored;
  - the maximum is a typo guard, not a price rule.
- **The checkout** (`/api/orders/submit`) never reads a charge from the browser. It still uses `deliveryFeeFor(food, settings)`, unchanged.
- **Wording.** "Free" reuses `delivery.free`. "edited" and "phone order" are new keys (`delivery.phone.edited`, `delivery.phone.phoneOrder`): no existing key said either.

---

## 5. Part C + the extra — the Delivery details panel and the summary card

- **Panel order.**
  - Small heading **ADDRESS**: Postcode + Check → result ("✓ In your area · 1.9 mi", or the distance outside the area with "Deliver anyway") → House name or number, and street → Flat… optional → Town or village → Note for the driver.
  - A thin divider, then small heading **CUSTOMER**: Name and Phone side by side, stacked below 480 px.
- **Focus.** The cursor starts in Postcode when the panel opens empty.
- **The summary card (extra).** One red line, **"Details missing"**, whenever a required detail is missing: postcode not checked, outside the area without "Deliver anyway", house/street, town or phone. Tapping the card, or pressing Place order, opens the panel at the first missing field in the new order (the address first, then name, then phone).
- **Inside the panel (extra).**
  - Each missing box gets the existing red border with **"Required"** under it.
  - An unticked "Deliver anyway" outside the area gets a red outline on the tick box and no words.
  - "Required" reuses `manageExtras.required`.
- **Keys.**
  - `delivery.phone.needed` ("Needed for delivery") and `delivery.phone.addressNeeded` ("Address needed") are removed from all messages files (120 removals) and their back-translations (118). Nothing else used them.
  - New: `delivery.phone.addressHeading` "Address", `customerHeading` "Customer", `detailsMissing` "Details missing". These are dashboard-only.

## 6. Part D — the checkout

On a delivery order, `app/(app)/trucks/[slug]/order/page.tsx` now renders Delivery address → Delivery time → Your details → Pay. The block was moved, not changed. Pickup never renders the address block, so it reads Collection time → Your details as before.

---

## 7. Proof

### 7.1 Live, test-truck — `scripts/_delivery-7-live.cjs`: **20 passed, 0 failed**

How it ran:
- The current code ran in-process: Manage `update_truck`, `/api/dashboard/action` `manual`, `/api/orders/submit`, `/api/dashboard` GET and the ticket mapper.
- It used the real database, only on test-truck, on the event "delivery test (Dominic)" (a30fe5b2).
- Emails were rendered and captured, **never sent**. Fetch was limited to Supabase and postcodes.io.

Results:
- **Safety:** Gusto and Mondo have delivery off and no phone charge.
- **Setting:** −1, 1.5, "abc" and 100000001 are refused ("Check this value."); switching on saves 0.
- **Phone charge 0:** the phone order "Seven Phone Free" stores charge 0, not edited, source manual, total £11.50; the ticket prints no delivery charge (`docs/delivery-7/ticket-phone-free.txt`).
- **Refused on the staff path** (400 invalid, nothing stored): −50, 12.5, 10,000,000 (£100,000) and "free".
- **Edited to £3.50:** "Seven Phone Three-fifty" stores 350, `delivery_fee_edited = true`, total £15.00.
  - The email (`docs/delivery-7/email-phone-edited.html`) shows £3.50 and £15.00 and no word "edited".
  - `/api/dashboard` shows 350 with edited true.
  - The ticket (`ticket-phone-edited.txt`) prints "Delivery charge £3.50" and "TOTAL £15.00", with no "edited".
- **Online:** "Seven Online" through the checkout pays the normal **£2.00** (the phone charge of 0 is not used); total £20.00.
- **Tampering:** "Seven Online Tamper" sends `feeMinor: 0` (in `delivery` and at the top level) and `delivery_fee_edited: true`. They are **ignored**: £2.00, not edited.
- **End state:** the phone charge is switched back to **NULL**. The 4 test orders are **cancelled through the app** (kept, not deleted).

The first run was 19/1. Its "no word edited on the ticket" check matched the test customer's own name ("Seven Phone Edited"). I renamed the customer and re-ran: 20/0. The first run's 4 orders were cancelled too.

### 7.2 Screens (GB, laptop 1440 px; checkout 390 px) — `scripts/delivery-7-screens.cjs`: **24 passed, 0 failed, 11 shots**

How it ran:
- Pages come from the dev server, so client code is current.
- The server answers come from the current code in-process: manage GET, dashboard GET, the `delivery_check` action, menu GET and delivery/check.
- Every write is answered locally: nothing was saved and no order was placed.
- For the Add order shots, the phone charge of 0 was set **in the browser's copy only**. The database stayed NULL throughout this run.

Shots in `docs/delivery-7/`:

| Shot | Shows |
|---|---|
| `s01-settings-phone-charge-off.png` | Settings › Delivery, switch off: Delivery charge → "Different charge for phone orders?" → Free delivery from |
| `s02-settings-phone-charge-on-0.png` | switched on: "Phone order charge" indented, £ 0.00, "Put 0 for free." |
| `f01-addorder-phone-order-free.png` | Add order: "Delivery · phone order" "Free" ✏️, Total £11.50 |
| `f02-addorder-fee-editor-free.png` | the pencil's editor with the one-tap "Free" |
| `f03-addorder-fee-edited.png` | edited to £3.50: "edited" tag, Total £15.00 |
| `p01-panel-empty.png` | the panel, empty: ADDRESS, then a line and CUSTOMER; the cursor in Postcode |
| `p02-panel-filled.png` | filled (CO9 4RU, in area) |
| `p03-panel-outside-deliver-anyway-required.png` | **extra:** CB2 1TN outside the area; "Deliver anyway" outlined red, "Required" under street, name and phone (town was filled by the postcode) |
| `c01-card-details-missing.png` | **extra:** the summary card with the one red "Details missing" line |
| `k01-checkout-delivery-address-first.png` | checkout at 390 px: DELIVERY ADDRESS above DELIVERY TIME |
| `k02-checkout-pickup-unchanged.png` | pickup checkout: Collection time → Your details |

Checks include:
- Settings: the off panel order; on shows 0.00 and saves 0; the indent is 8–24 px; off saves NULL.
- Panel: the order and headings; Name and Phone on one row on a laptop; nothing marked when filled.
- Extra: one "Details missing" line; nothing sent for the refused Place order; the tap opens the panel at the first missing field.
- Fee line: "Free" in one tap is marked edited; a negative figure is not taken; Pickup drops the charge; back to Delivery resets it.
- Checkout: address before time; pickup unchanged.

Two harness fixes, neither an app issue:
- **The red check.** Tailwind 4 gives red-500 as lab(…), so the colour check accepts that.
- **The town box.** The app prefills the town only when the box is empty (unchanged behaviour), so the harness now types CO9 4RU's town for the filled shot.

### 7.3 Part E — the stale checks

- **The "Pickup or delivery" button.** Current code in-process; the page from the dev server; 390 px; nothing written. Script: `/private/tmp/claude-501/s/642758041570/scratchpad/d7/e/button-proof.cjs`. **6/6 passed.**
  - **deals-1 test (7f1b25c0):** the button shows ("Pickup or delivery ▾"), and the sheet accepts CO9 4RU (✓ Delivery available, £2.00 delivery · free from £25, £15 minimum).
  - **delivery test (Dominic) (a30fe5b2):** the same.
  - Shots: `e01-button-7f1b25c0.png`, `e01-sheet-co9-7f1b25c0.png`, `e02-button-a30fe5b2.png`, `e02-sheet-co9-a30fe5b2.png`.
  - The same log records the dev server's own `/api/menu` answer: `truck.delivery = undefined`. It is still stale.
- **`delivery-5-screens.cjs`**, re-pinned for delivery-7:
  - the cursor in Postcode;
  - the panel order Address then Customer;
  - "Details missing" and "Required".
  - Result: **every Add order section passes** (laptop, iPad landscape, iPad portrait, phone: 39 checks). It then **stops at the customer checkout**: `[data-delivery-choice]` never appears, because the dev server's `/api/menu` has no `truck.delivery`. This is the same failure as in delivery-6, and the restart will clear it.
- **`_delivery-5-live.cjs`** stops at step 1 for the same reason (no delivery choice on the real checkout). **Nothing was placed.**

### 7.4 Pure harness — `scripts/delivery-7.cjs`: **33 passed, 0 failed**

It checks:
- the rules (NULL, 0, £1, £3 phone charges; free-from; the edit maximum; refusals);
- the Manage key;
- the settings order;
- the migration;
- the staff-only edit path;
- that the checkout never reads a charge;
- the InlinePriceEditor props;
- the panel groups;
- the "Details missing" / "Required" wiring;
- the checkout section order;
- the nine en-GB strings;
- the new keys in all 60 language files that carry the delivery wording, not left in English;
- the old keys gone from messages and back-translations;
- voseo.

### 7.5 Harnesses, compared with HEAD

| Check | Now | HEAD (delivery-6 run) / difference |
|---|---|---|
| tsc `--noEmit` | clean | clean — same |
| `split-messages --check` | ✓ 126 namespaces | ✓ — same |
| messages-parity | 43 failed | **the same 43** (diffed line by line) |
| translation-check (59 languages) | fil-PH, hi-IN, ta-LK, ur-PK, vi-VN exit 1 at Structural 88; the rest 0 | **same exit codes** (diffed) |
| delivery-1 | 104/104 | 104/104 — one check **re-pinned** to the new panel order (it pinned name → phone → postcode…) |
| delivery-1b-screens | 37/39 | 40/40 — the panel-order check is **re-pinned** and passes. Two checks fail **on time of day**: after 17:00 every test delivery order on the board is late, so they are all red and there is no indigo card; and the full half-hour (16:xx) is past, so the dropdown has no "· Full" option. The "Place it anyway" check depends on that option, so it doesn't run (39, not 40). |
| delivery-2 | 75/75 | same |
| delivery-2-screens | 26/27 | 26/27 — same (HK: past midnight there) |
| delivery-3 | 25/25 | same |
| delivery-5-screens | Add order sections 39/39; stops at the customer checkout | stopped at the same place in delivery-6 (stale dev server) |
| _delivery-5-live | stops at step 1, nothing placed | same (stale dev server) |
| delivery-6 (pure) | 25/0 | same |
| _delivery-6-live | 32/0 (run twice) | same |
| delivery-6-screens | 40/0 (31 + 9) | 40/0 — same. The first sweep stopped in the dashboard section: it needs open "Fritta" orders, and `_deals-1-live` (next in my loop) cancels earlier open test orders on that event. Re-run in order (`_delivery-6-live`, then the dashboard + sold-out sections): 9/0. |
| deals-1 (pure) | 85/0 | same |
| _deals-1-live | 47/0 | same |
| deals-1-screens (`MENU=inprocess`) | 47/0 (manage 11, customer 16 + 2 closing checks, add/dashboard/kds 20) | 47/0 — same. The first full run stalled once on "Loading menu…" while the dev server compiled. The in-process menu route answered 200 in 2 s when probed, and the customer section re-run passed 18/0. |
| emails-i18n-1 | 510/0 | same |
| delivery-7 (pure) | 33/0 | new |
| _delivery-7-live | 20/0 | new |
| delivery-7-screens | 24/0 (settings 5, Add order 15, checkout 2; final Add order re-shoot 15/0) | new |

`scripts/harnesses.json`:
- `delivery-7.cjs` is added to the default list;
- `_delivery-7-live.cjs` is added to `operational_refused` (it writes to test-truck);
- `delivery-7-screens.cjs` is added to the screens group.

`run-harnesses --dry-run` screens all 261 listed files clean. The 78 unlisted scripts it names were already unlisted before this work, including the delivery-5 harnesses, as in delivery-6.

---

## 8. Flags and questions

1. **Q1: cap the phone charge at the online charge?** Free-from applies to phone orders, so a phone order is never charged where the same order online would be free. A phone charge set *higher* than the online charge (e.g. £3 against £2) is used as set. Tell me if it should be capped.
2. **"edited" mark.** There was no existing mark for edited item prices, so a new small grey "edited" tag (10 px, slate on light grey) was added, shown only in Add order (staff). Item prices still have no such mark; I can add the same tag to them if you'd like.
3. **Dev server.** It was not restarted (PID 49936, 10:42). Pages after a restart are unproven on the real server; everything that needed the server's code ran in-process.
4. **Translations.** New keys in 59 languages plus en-GB. Notes from the translation pass:
   - **nl:** the help reads "Voor bestellingen die je via ‘Bestelling’ opneemt". The nl tab is "+ Bestelling", so it reads a little oddly.
   - **de/fr/nb/sv/pt-PT** name their own "New order" tab in the help.
   - **de** "Telefonbestellung" is capitalised, as German nouns are.
   - **es-AR/UY/PY** have voseo overrides added by me ("Poné 0 para que sea gratis.", "…que tomás…"), matching their existing "Poné 0 para envío gratis.".
   - "Details missing" reads as "details incomplete" in several languages.
   - ja/ko/mn/th/zh word the question differently.
   - Only GB was checked on screen, as the brief asks.
5. **Time-of-day failures in older screen harnesses** (§7.5). These are not code: it was after 17:00, so every test delivery order on the board was late, and the full half-hour was already past.

---

## 9. Files

- **Migration (committed `8540d264`):** `supabase/migrations/20261174_delivery_7.sql`.
- **App:**
  - `lib/delivery/rules.ts`, `lib/delivery/server.ts`;
  - `components/dashboard/types.ts`, `components/dashboard/OrderCard.tsx`, `components/dashboard/AddOrderPanel.tsx`;
  - `components/manage/DeliverySettingsCard.tsx`;
  - `app/api/manage/route.ts`, `app/api/dashboard/action/route.ts`;
  - `app/(app)/dashboard/[token]/page.tsx`, `app/(app)/trucks/[slug]/order/page.tsx`.
- **Wording:**
  - `messages/*.json` (the new keys in 60 files; es-AR/UY/PY voseo; the old keys removed);
  - `messages/ns/**` (split-messages);
  - `docs/i18n/back/*.json`.
- **Harnesses:**
  - new: `scripts/delivery-7.cjs`, `scripts/_delivery-7-live.cjs`, `scripts/delivery-7-screens.cjs`;
  - re-pinned for the new panel order and wording: `scripts/delivery-1.cjs`, `scripts/delivery-1b-screens.cjs`, `scripts/delivery-5-screens.cjs`;
  - `scripts/harnesses.json`.
- **Evidence:** `docs/delivery-7/` (shots, `live-log.txt`, `live.json`, `screens-log.txt`, tickets, the captured email, `button-proof-log.txt`).

---

## 10. SQL run

Migration (via `scripts/db-migrate.cjs … --approved-by-dominic`): the whole of `supabase/migrations/20261174_delivery_7.sql`:

```sql
set lock_timeout = '3s';
begin;
create temp table delivery_7_before on commit drop as
select (select count(*) from public.trucks) as trucks,
       (select count(*) from public.orders) as orders,
       (select array_agg(slug order by slug) from public.trucks where delivery_on) as on_trucks;
alter table public.trucks add column if not exists delivery_phone_fee_minor integer;
alter table public.trucks drop constraint if exists trucks_delivery_phone_fee_minor_chk;
alter table public.trucks add constraint trucks_delivery_phone_fee_minor_chk
  check (delivery_phone_fee_minor is null or delivery_phone_fee_minor between 0 and 100000000);
comment on column public.trucks.delivery_phone_fee_minor is
  'delivery-7: delivery charge for phone orders (Add order), minor units; NULL = same as online (delivery_fee_minor); 0 = free. Free-from still applies.';
alter table public.orders add column if not exists delivery_fee_edited boolean not null default false;
comment on column public.orders.delivery_fee_edited is
  'delivery-7: true when staff edited the delivery charge in Add order (the amount is delivery_fee_minor).';
-- do $$ … $$ self-check (columns as written; no truck set, no order edited; counts, delivery_on trucks, Gusto/Mondo off) …
commit;
```

Read-only checks (each in a `begin read only` … `rollback`):

```sql
select table_name, column_name, data_type, is_nullable, column_default from information_schema.columns where table_schema = 'public' and ((table_name = 'trucks' and column_name = 'delivery_phone_fee_minor') or (table_name = 'orders' and column_name = 'delivery_fee_edited'));
select (select count(*) filter (where delivery_phone_fee_minor is not null) from public.trucks) phone_set, (select count(*) filter (where delivery_fee_edited) from public.orders) edited, (select string_agg(slug||':'||delivery_on, ', ') from public.trucks where slug in ('pizzeria-gusto','pizza-pasta-mondo-on-tour','test-truck')) live;
select customer_name, status, created_at from orders where customer_name in ('Fritta Online','Fritta Phone') order by created_at desc limit 6;
select id, slug, delivery_on, delivery_phone_fee_minor from public.trucks where id = 'test-truck';
select slug, delivery_on, delivery_phone_fee_minor from public.trucks where slug in ('pizzeria-gusto','pizza-pasta-mondo-on-tour','test-truck') order by slug;
select customer_name, status, (created_at at time zone 'Europe/London')::time(0) t from public.orders where truck_id = 'test-truck' and created_at > now() - interval '3 hours' and status not in ('cancelled','rejected') order by created_at;
select count(*) filter (where delivery_fee_edited) edited, count(*) filter (where delivery_fee_edited and status <> 'cancelled') edited_open from public.orders;
```

Read by `scripts/_delivery-7-live.cjs` (read only):

```sql
select id, dashboard_token, delivery_on, delivery_fee_minor, delivery_free_from_minor, delivery_min_order_minor, delivery_phone_fee_minor from trucks where id = $1;
select id, truck_id, status, event_date, start_time, end_time, postcode from truck_events where id = $1;
select slug, delivery_on, delivery_phone_fee_minor from trucks where slug in ('pizzeria-gusto', 'pizza-pasta-mondo-on-tour');
select delivery_phone_fee_minor from trucks where id = $1;
select order_key, customer_name, status from orders where truck_id = $1 and event_id = $2 and customer_name like $3 and status not in ('cancelled','rejected');
select count(*)::int n from orders where truck_id = $1 and event_id = $2 and customer_name like $3 and status not in ('cancelled','rejected');
```

Writes made **through the app's own routes**, not as SQL:
- Manage `update_truck` (test-truck's phone charge: 0, then NULL);
- Add order `manual` (2 phone orders per run);
- `/api/orders/submit` (2 online orders per run);
- `cancel` for every delivery-7 test order.

The re-run harnesses made their own test-truck orders through the routes, as in delivery-6:
- `_deals-1-live`: Family Fiona, Party Pat, Share Sam, Old Olive (17:40);
- `_delivery-6-live`: two Fritta pairs. The 17:40 pair was cancelled by `_deals-1-live`; the 17:47 pair is **left open** on "deals-1 test" for the dashboard screens.

The earlier test orders from 15:00–15:45 (delivery-1b and others) are untouched and still open. Nothing was deleted.

---

## 11. Undo (only if Dominic asks)

- **Code:** revert the uncommitted delivery-7 changes in the files listed in §9.
- **Migration:** dropping the two columns is **not advisable** once any code reads them; the deployed code doesn't read them, and the columns are harmless. If you ever want them gone, do it only after the delivery-7 code is reverted:
  - `alter table public.orders drop column delivery_fee_edited;`
  - `alter table public.trucks drop constraint trucks_delivery_phone_fee_minor_chk;`
  - `alter table public.trucks drop column delivery_phone_fee_minor;`

  Run these as a new committed migration through `db-migrate`, not ad hoc.
- **Data:** nothing to undo. test-truck's phone charge is NULL, as before. The test orders are cancelled and kept, as the brief asks.
