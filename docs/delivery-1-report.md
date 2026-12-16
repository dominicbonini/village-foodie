# delivery-1: delivery orders (UK only, English only), report

15 December 2026 · branch batch-2 · localhost only · nothing deployed, nothing pushed.

## 0. Where it stands

- **All the code for the brief is written.** `npx tsc --noEmit` passes with no errors. The new pure check passes 72/72 (`scripts/delivery-1.cjs`): rules, charges, postcode check, ticket, all three emails, plan, FAQ and wiring.
- **Migration 20261163 is committed on its own (df88b6b8, after your yes) and applied** in one transaction with no error. Its verify queries all pass:
  - GB is the only country with `delivery_available`, in miles.
  - `payg · delivery · false` is the only delivery plan_features row.
  - 0 trucks have delivery_on.
  - The order_type CHECK includes 'delivery'.
  - The FAQ row is published with show_in 'delivery'.
  - **Pizzeria Gusto and Pizza Pasta Mondo On Tour: `delivery_on = false`.**
- db-migrate's usual revalidate refreshed the production marketing caches (countries, plans, FAQ).
  - The deployed code does not know show_in `'delivery'`: its `shownIn` returns false, so **the new FAQ question stays hidden on the live site until this code is deployed**.
  - Nothing else in production reads the new columns.
- **Section 11 (the busy evening on localhost) has NOT run, because no dev server is running** at hatchgrab.localhost:3000 (connection refused), and the brief rules out restarting it.
  - The script is ready: `scripts/_delivery-1-live.cjs`, Pizza Kitchen only. It refuses any other truck.
  - Run it with the dev server up (§7): `npx -y -p pg@8.13.1 node --env-file=.env.local scripts/_delivery-1-live.cjs`.
- **No truck's behaviour changes until delivery is switched on for a truck.** Every new column defaults to "no delivery". Every new read is either tolerant of the columns being absent or only happens for a truck with `delivery_on`.
- **Before deploying, run the migration first.** See §10, ordering.

## 1. Diagnosis (step 0)

The listed surfaces were read: order page, submit, drafts/promote, charges, slots, TruckListCard, OrderCard, AddOrderPanel, Settings and Pause, KDS, printing, emails, ready-email undo, collected/undo/capture, retention, features/plan_features, feature table, FAQ, address formats, country_settings, Manage › Settings, Schedule edit-event.

| Check | Result |
|---|---|
| (a) order_type | ⚠️ **There IS a CHECK**: `orders_order_type_check CHECK (order_type IN ('collection','table'))`. `order_drafts` has none. The TS type is in `lib/supabase.ts`. The migration widens the CHECK to add `'delivery'`, so every row the old CHECK accepted is still accepted. |
| (b) plans | `demo, payg, pro, tester, trial (is_trial), unlimited`. The existing plan_features rows are all payg and all off: event_types, instagram_messenger_replies, schedule_graphics, whatsapp_replies. 20261160–62 (plan-features-1) are still not run. |
| (c) postcodes.io | **PASS**. `GET https://api.postcodes.io/postcodes/BA215AB` → 200 (50.94755, −2.616444, parish Yeovil). `ZZ999ZZ` → 404. |
| (d) test trucks | Pizza Kitchen is `test-truck` (slug test-kitchen, GB, trial to 31 Dec 2026). Village Spice is GB, trial. **Neither has card payments**: `operators.stripe_charges_enabled = false` for both. Every test-truck event is `unconfirmed`. Pizzeria Gusto and Pizza Pasta Mondo On Tour were only read. |
| (e) capture | ⚠️ **Premise correction.** Card money is captured at **Confirm**, not at Collected (the `confirm` action → `captureOnConfirmation`; promote-draft step 8a when auto-accepted). Collected only books an in-person ledger row when money is still owed and no hold is live. Undo Collected reverses that row and restores `status_before_collected`. So "Out for delivery" is exactly the Collected action, and its Undo is exactly Undo Collected. "Handles payment the same way" holds as written. |
| distance unit | ⚠️ **`country_settings.distance_unit` already exists**: CHECK `('miles','km')`, default `'miles'`, NOT NULL, GB = miles, 26 countries miles and 185 km, unused in code until now. It is **reused as it is**. The brief's `'mi'`/`'km'` column was not added, because `'mi'` would break the CHECK and change 26 rows. |
| FAQ | `faq_items.show_in` CHECK only allowed all / apps / card_payments / pay_at_truck / plan:x. It gains one data-driven value, `'delivery'` = shown where `delivery_available` (§6). The question goes in "Orders and payments" (…0003), position 10, after its 10 items. |

No instruction contradicted another and nothing arrived garbled. One wording collision is flagged in §8: the ticket's "·".

## 2. Data: migration 20261163 (committed df88b6b8, applied 15 Dec 2026)

`supabase/migrations/20261163_delivery_1.sql` is additive and runs in one transaction with `lock_timeout 3s`.

- **trucks:**
  - `delivery_on` (false), `delivery_radius_m`, `delivery_fee_minor` (0), `delivery_free_from_minor`, `delivery_min_order_minor`, `delivery_mins` (20), `delivery_max_per_30`.
  - CHECK `trucks_delivery_chk`: radius 1–200 000 m, money ≥ 0, mins 0–240, max ≥ 1.
- **truck_events:** `delivery_off` (false).
- **country_settings:** `delivery_available` (false). Then **one UPDATE: GB → true.**
- **orders and order_drafts:**
  - `delivery_address` jsonb {street, flat, town, postcode}, `delivery_note`, `delivery_lat`, `delivery_lng`, `delivery_distance_m`, `delivery_fee_minor` (0), `delivery_mins`, `delivery_due_at` (stored once, never recomputed), `delivery_override` (`outside_area` | `not_checked`).
  - A CHECK on each table.
  - A partial index `orders(event_id) where order_type='delivery'` for the half-hour count.
- **order_type CHECK** widened to `collection | table | delivery`.
- **plan_features: one row, `('payg', 'delivery', false)`.**
  - No row means ON, so the feature is **ON for pro, unlimited and trial, and also for demo and tester**, the same as every other feature.
  - **OFF for payg.**
- **`place_order_atomic_v2`** is replaced in place (same signature, same grants) and also writes the nine delivery columns from `p_order`. Callers that don't send them (every deployed one) store NULL/0, which is today's row. The old `place_order_atomic` is unused and was left alone.
- **faq_items:** the show_in CHECK is re-made with `'delivery'`. Then one published question (`fa000002-…-de01`), shown in GB only:
  - **Q:** Can I offer delivery?
  - **A:** Yes, on Pro and Unlimited. Switch it on in Manage › Settings › Delivery and choose how far you deliver, the delivery charge, a minimum order and free delivery over an amount. Customers enter their postcode to check they’re in your area, and you can take delivery orders by phone too. You can turn delivery off for any event. UK only for now.
  - The straight `'` in "they're" became the house curly `’` (18 of 19 live answers use it).
  - It passes `lib/faq/check.ts checkItem`: ok, shown in 1 country (GB), no tokens, no banned wording (delivery-1.cjs §H).
- **A self-check block** rolls the whole migration back unless GB alone has delivery_available, no truck has delivery_on, and exactly one plan_features row is for delivery.

## 3. What was built

### Server (the authority)

- **`lib/delivery/rules.ts`** (pure, no imports). The order page, the phone panel and the server all run it:
  - the charge, free-from (food after discounts ≥ free-from → 0), the minimum (same subtotal, online only);
  - ready + delivery minutes;
  - fixed clock half-hours by **delivery** time, the count, and room in a half-hour;
  - the last ready time (event end − minutes);
  - miles/km ↔ metres, postcode formatting, address lines.
- **`lib/delivery/geo.ts`:**
  - `pointForPostcode` / `townForPostcode` use postcodes.io for GB. Every other country returns "not available".
  - Postcodes are normalised. There is a 4 s timeout, and an in-memory cache (6 h, 5 000 entries) that never caches "lookup down".
  - Haversine distance.
  - `checkArea` returns inside / outside / not_found / unavailable. **Its origin is always the event's postcode**, never the guessed truck_events lat/lng.
- **`lib/delivery/server.ts`:**
  - `deliveryGate` gives the online and phone answers with the reason.
    - Online needs: truck on, plan, country, area, card payments, a public event, not switched off, an event postcode.
    - **Phone needs the same, minus card and private.**
    - So plan loss stops both, and card loss stops online only.
  - The half-hour count reads online + phone delivery orders that are not cancelled or rejected.
  - The open-order count.
- **`lib/delivery/due.ts`:** the promised time (an instant on the event's own clock, overnight events included).
- **Charges (`lib/order-charges.ts`):**
  - The charge is its own snapshot column, `delivery_fee_minor`. It is in `ORDER_CHARGE_COLUMNS`, so it flows draft → order by itself.
  - It is added to the total.
  - Its VAT is split across the food's rates in proportion (largest remainder). Proof: `docs/delivery-1/charges-vat-split.json`, where £3 on £12 @ 20 % + £6 @ 0 % becomes £2 / £1.
  - The platform fee sees it as part of the order total, as today.
  - On every receipt and email it is a "Delivery charge" line (`lib/order-charge-lines.ts`).
- **Submit (`/api/orders/submit`) re-checks everything:**
  - the gate (card only);
  - address and phone;
  - the area (outside / not found / lookup down refuse, with the customer's sentence);
  - the minimum;
  - a chosen time's half-hour and the event end.
  - The draft carries the delivery snapshot.
- **Promotion (`lib/payments/promote-draft.ts`):**
  - Under the event lock (the same lock every placement takes), the kitchen slot is placed.
  - **ASAP** walks forward to the first half-hour with room.
  - **A chosen time** whose half-hour has filled, or one past the end, is refused: the promotion is marked failed, **the card hold is released**, and the customer is told the half-hour is full.
  - `delivery_due_at` is stored.
  - The confirmation and the operator email get the delivery details.
- **Phone orders (`manual` action):**
  - The gate's phone answer.
  - Name, phone and address are required.
  - The area check. Anything but inside needs "Deliver anyway", which sets `delivery_override`.
  - The charge with free-from, and no minimum.
  - **The half-hour checked under the event lock**: the check and the reservation are atomic.
- **Edits (`edit` action):**
  - order_type is never written, so a delivery stays a delivery.
  - Free-from is re-applied to the new food total: at or over it the charge is 0; under it the order keeps its stored charge, or the truck's if it was free.
  - A time change re-checks the half-hour (leaving out this order) and the end, under the lock, and moves `delivery_due_at`.
  - An address change re-checks the area. That is **a warning, never a block**: the response carries `deliveryWarning`, and the override is set when outside or unchecked.
- **New endpoints and actions:**
  - `POST /api/delivery/check`: the order page's terms and postcode result. Rate-limited 30/min. **Never returns a distance.**
  - `delivery_check` (phone panel, with the distance), `set_delivery_off`, `send_on_its_way_email`.
  - `/api/slots` returns `deliveryWindows {counts, maxPer30, mins, lastReadyMins}` (separate, tolerant read).
  - The menu API gives a `delivery {mins}` hint only when the truck could offer it online.
  - `/api/dashboard` adds the `truck.delivery` context.
  - `/api/orders/[id]` adds the delivery fields for the confirmation (separate, tolerant read).
  - Manage: `update_truck` validates the 7 settings, and turning delivery on needs the plan. `delivery_status` is a read action. `upsert_event` writes `delivery_off`.

### Screens

- **Manage › Settings › Delivery** (`components/manage/DeliverySettingsCard.tsx`):
  - It sits between Order settings and Truck settings, only where the country has delivery_available.
  - Every row and help text from the brief, in the country unit (miles for GB).
  - The card-not-ready warning with "Set up card payments" (→ Payments tab). The switch stays allowed.
  - The plan prompt when the plan lacks it.
  - The turn-off confirm with the open count.
  - "Next: venue, town."
- **Manage › Schedule › Edit event:** a "Delivery" row ("On for this event" / "Off for this event") when the truck has delivery on. It writes the same column as the dashboard.
- **Customer order page:**
  - The orange "Pickup / or delivery ▾" button on the event box (left of the chevron, above the stretched link).
  - The bottom sheet with the four results and "No delivery today".
  - The choice is kept in sessionStorage per truck + event, and the basket survives a postcode change.
  - The basket-bar lines; the checkout's Pickup / Switch to delivery, Delivery time, Delivery address, required phone, card only and "Pay {total}".
  - The confirmation boxes ("Around …" → "On its way").
  - **A truck without delivery makes no new request and renders as before.**
- **Dashboard / KDS (`OrderCard`):**
  - The #4338CA strip (min 44 px on the dashboard): "DELIVERY · arrives ~{time} · {distance} ›", KDS "DELIVERY · ~{time} ›", cook view strip only, "outside area" / "not checked".
  - **Red #DC2626 once now ≥ delivery_due_at** and the order isn't out.
  - The strip opens the contact panel (DELIVER TO, address, amber note, phone, email; no map link).
  - **"Out for delivery"** replaces Collected (same action, works after the event ended). The 7-second Undo toast cancels the "on its way" email and runs Undo Collected.
  - **No Ready email** for delivery.
- **Dashboard › Settings:** a per-event Delivery card ("On for this event" / "Off for this event. Pickup stays open." and "{n} delivery orders still open – they carry on.").
- **Phone panel (AddOrderPanel):**
  - Unchanged unless delivery is on for the selected event.
  - Then: the Pickup | Delivery switch, a "Delivery £2.00 / Free" row above Total, name required with a red outline, and Phone inside the address group (required).
  - Postcode + Check styled like the Buzzer button, with the result line ("✓ In your area · 1.2 mi", amber outside, not found, lookup down, and the "Deliver anyway" tick). The address fields appear after Check.
  - Delivery times in the dropdown with full half-hours greyed, and the "⚡ ~{n} mins · delivery around {time}" line.
  - No Buzzer. The buttons are disabled until name, phone and address are in.
- **Printed ticket:**
  - The inverted DELIVERY banner, order #, name, "Ready 18:10 - Deliver ~18:30", items, address in bold, flat, "NOTE: …", "Tel …", and the payment line as today.
  - See `docs/delivery-1/ticket-delivery.txt`; the pickup ticket is unchanged.
- **Emails** (rendered, nothing sent): `docs/delivery-1/email-confirmation.html`, `email-on-its-way.html`, `email-operator-new-order.html`.
  - Confirmation: the orange DELIVERY tag, "Around 18:30", "Delivering to …", and the Delivery charge line.
  - "On its way": subject "Order #27 is on its way — Pizza Kitchen", "Your order is on its way!", "To {address}.", View order. It is only sent when the order has an email.
  - Operator: DELIVERY, "Deliver to: …", the note, and "Ready 18:10 · Deliver ~18:30" in place of "Collection: 18:10".
- **/features:**
  - The row "Delivery orders" (id `delivery`, gated by `delivery`) in the Online orders group, placed by `byAvailability` with the Pro/Unlimited rows. It shows **only where the country has delivery_available** (`DELIVERY_ROWS` in `lib/plan-offer.ts`; /features, Manage › Billing, the plans PDF).
  - **It is never a pricing-card bullet** (`hidden: true`), so the landing and the pricing cards do not change in any country.

## 4. Privacy

- **Retention (`lib/order-retention.ts`, in scope, done):** after 12 months it also blanks `delivery_address`, `delivery_note`, `delivery_lat` and `delivery_lng` on orders and drafts. The distance, charge and times stay; they hold nothing about the person.
- **Also done, beyond the brief's list:** account deletion (`lib/account-deletion.ts`) clears the same four columns with the name. Drafts' `erasePii` does too.
- **Privacy policy: draft only, NOT applied.** For your approval, in `content/legal/privacy-policy.md`:
  - §4, the list. Replace "- Your phone number, if you provide one." with:
    > - Your phone number, if you provide one. A phone number is needed for a delivery order.
    > - For a delivery order: your delivery address and any note for the driver.
  - §4, the "Your order" line. Replace "the collection time" with "the collection or delivery time".
  - §4, a new paragraph after "Allergy and dietary notes":
    > **Delivery postcodes.** To check whether a truck delivers to you, we send the postcode you enter — and nothing else about you — to postcodes.io, a postcode lookup service run by Ideal Postcodes using Office for National Statistics data, which returns the postcode's location. We use that location only to work out whether you are in the truck's delivery area.
  - §6, the providers table, a new row:
    > | postcodes.io (Ideal Postcodes) | Finding a postcode's location, to check whether a truck delivers there (the postcode only) | United Kingdom |
    - ⚠️ "United Kingdom" is my belief, not checked. Please confirm where postcodes.io is hosted before publishing.
  - §7, retention. Replace the order-records line with:
    > - **Order records containing customer details:** 12 months, after which the customer's name, email and phone, any delivery address and driver's note, and any notes on the order (including allergy or dietary notes), are removed and only anonymised order data remains.
  - §8 (account deletion), "we also remove their customers' names, contact details and notes" → "…names, contact details, delivery addresses and notes…".
  - The 60+ translated policy files follow when the English wording is approved, by the usual legal translation run.

## 5. English only: the mechanism used

- 138 new en-GB keys: the `delivery` namespace, `charges.delivery`, `planFeatures.row.delivery.name`, `planPrompt.features.delivery.*`, `errorsCustomer.delivery_*`, `errorsKitchen.delivery_*`.
- They are listed in **`docs/i18n/english-only-keys.json`** under a new group, `"delivery-1"`, hidden by `country_settings.delivery_available`. That is the project's existing exemption, which `scripts/translation-check.cjs` reads.
- Nothing was machine-translated. **No live key changed** (0 changed, 0 removed against HEAD).
- `translation-check --locale fr-FR` / `de-DE`: Structural 0 (missing 0).
- `split-messages --check`: 126 namespaces match.

## 6. Checks run

| Check | Result |
|---|---|
| `npx tsc --noEmit -p tsconfig.json` | ✅ no errors |
| `scripts/delivery-1.cjs` (new, pure) | ✅ 72/72: §A rules (exactly £15 / £25, half-hours, cancelled frees, end), §B charges + VAT split, §C postcodes (inside / outside / not found / down / non-GB / origin = event postcode), §D ticket, §E three emails, §G plan (payg off; pro, unlimited, trial on; plan loss stops phone too), §H FAQ checkItem, §I the order card rendered (dashboard "DELIVERY · arrives ~18:30 · 1.2 mi ›" indigo 44 px; kitchen and cook "DELIVERY · ~18:30 ›"; red when late, never once out; both overrides; Out for delivery on a card order; no strip on pickup — `docs/delivery-1/card-dashboard.html`), §F wiring (no ready email, edit keeps order_type, on-its-way after undo window, retention) |
| `split-messages --check` | ✅ |
| `translation-check` fr-FR, de-DE | ✅ structural 0 |
| `messages-parity`, `plan-features-1`, `plan-feature-order`, `marketing-country-parity`, `pricing-copy-4`, `allergen-card-country` | see §6a |
| `scripts/_delivery-1-live.cjs` (section 11) | ⏸ **not run**: migration not applied, dev server not running |
| Screens at 390 px / laptop / 240 px KDS | ⏸ not taken, for the same reason |
| `scripts/subtab-row.cjs`, `scripts/add-order-render.cjs` | not run. subtab-row needs `next build` and may need re-pinning: SETTINGS_SECTIONS has 9 entries now, Delivery hidden outside delivery countries. add-order-render stopped compiling at `components/PlanPrompt.tsx(29,38)` (`Intl.ListFormat` missing from the harness's TS lib), a file delivery-1 didn't touch; whether that is pre-existing was not confirmed. |

### 6a. Existing scripts (working tree vs a clean HEAD copy, `git worktree` at 5aa17213)

| Script | Working tree | Clean HEAD | Because of delivery-1? |
|---|---|---|---|
| `messages-parity` | 43 failed | 43 failed (the same 43) | **No.** It first showed 60: the 17 extra were its "moved wording" heuristic on new delivery words. They are now **named** in `scripts/_messages-parity-1e.cjs` NEW_WORDING (delivery-1 block), which is the project's mechanism for new approved wording. |
| `plan-features-1` | ✅ 85/85 | 85/85 | It was 81/85 → **re-pinned with named differences**: the three renderers now pass `delivery: …deliveryAvailable`, and the hand-order check leaves out DELIVERY_ROWS. |
| `plan-feature-order` | ✅ 41/41 | — | It was 39/41 → **re-pinned**: 34 → 35 rows ("Delivery orders"), and tableGroups' filter now includes the delivery rows. |
| `marketing-country-parity` | 119/145 | 119/145 | No (the same failures at HEAD; INVALID_MESSAGE from development bundles reading precompiled messages). |
| `pricing-copy-4` | 1115 passed, 42 failed | identical | No. |
| `allergen-card-country` | 29/30 | 29/30 | No. |
| eslint on the changed server files | 19 errors in `app/api/dashboard/action/route.ts` | the same 19 at HEAD | No new errors. |


## 7. Section 11: what the live script does (ready to run)

`npx -y -p pg@8.13.1 node --env-file=.env.local scripts/_delivery-1-live.cjs`

It runs against hatchgrab.localhost:3000 with the dev server up, after the migration.

- **Set-up:**
  - Through the app's own Manage API: test-truck → delivery on, 3 mi (4 828 m), £2, free from £25, min £15, 20 min, max 2 per half-hour.
  - One new confirmed event **today** at CO9 4PT ("delivery-1 test"). It doesn't touch the four unconfirmed events.
  - A bad value is refused with one sentence.
- **The scenarios:**
  - The postcode check (inside / outside / not found).
  - Online not offered while card payments are not set up (phone only).
  - Two phone deliveries in one half-hour, one with "Deliver anyway" (outside). The third is refused. A pickup in the same slot goes through.
  - A £10 phone delivery is taken (no minimum on phone).
  - Exactly £25 → free; £24.50 → £2.
  - Not found + tick → not_checked.
  - A late one (due before now) → the red strip.
  - Cancel one → the refused order fits.
  - Edits across £25 both ways, an address moved outside (warning + override), and a move into a full half-hour refused.
  - Out for delivery → money booked; the on-its-way email skipped (no email); Undo → status back, payment net 0, email can't go.
  - delivery_off mid-service: delivery refused, pickup open, back on.
  - Read-only: Gusto and Mondo `delivery_on = false`, and only test-truck has it on.
  - Everything stored is read back read-only into `docs/delivery-1/live-orders.json` and `live-log.txt`.
- **What the online card flow can't do on localhost:** neither test truck has Stripe (`stripe_charges_enabled` false), so the card delivery flow cannot complete there. The order page's delivery UI can only be seen against a truck with card payments ready. "Card not ready (phone only)" is the test trucks' natural state and is covered.
- **"A plan without the feature"** is covered by §G (payg off; the gate's phone answer stops too) and by the Manage refusal (`gateFeature('delivery')`). No plan was changed.

## 8. Flags and decisions for you

1. **Ticket "·" → "-".**
   - The printer's byte encoder prints only ASCII + £; any other character prints as "?".
   - So the ticket line reads "Ready 18:10 - Deliver ~18:30". The emails and screens keep "·".
2. **A chosen card-order time that fills while the customer pays.** The promotion refuses it and releases the card hold. The customer sees "That half-hour is full" and nothing is charged. ASAP orders move on to the next free half-hour instead.
3. **The phone half-hour limit is strict.** A full half-hour refuses a phone delivery too; the operator picks another time. The brief says phone orders are counted. Overriding was not asked for, so there is no "place anyway".
4. **Demo and Tester have delivery** (no plan_features row = on, like every feature). Say if they should be off.
5. **No Admin › Countries control for `delivery_available`** (it wasn't asked for). It is GB by the migration. Turning on another country later is a one-row change (core table: your yes).
6. **"Phone number * (required for delivery only)"** on the order page: the phone is required on delivery checkout only. Pickup is unchanged.
7. **`delivery.timeChosen`** ("✓ Delivery time: {time}") is the one wording the order page needed that the brief didn't quote: the chosen-time confirmation line under the picker, mirroring the pickup one.
8. **An unpaid phone delivery keeps today's payment buttons.** "Mark paid & collected" (one press) or "Mark paid" then "Out for delivery" (two presses). Either way it is the same `collected` action, so the toast, Undo and "on its way" email work the same. A paid or card-held delivery shows "Out for delivery". Brief: "Phone orders: as you take them today". Say if you want "Mark paid & out for delivery" wording instead.
9. **Operator new-order email:** for delivery, "Ready 18:10 · Deliver ~18:30" replaces "Collection: 18:10". "Collection" would be wrong for a delivery.

## 9. Manual-ready notes (for docs/reference-manual.md; not edited)

- **§ Delivery orders (new).**
  - Delivery is UK-only and English-only, behind `country_settings.delivery_available` (GB).
  - It is a Pro/Unlimited feature: plan_features `payg · delivery · off`; no row = on.
  - The truck settings live on `trucks.delivery_*`. The per-event switch is `truck_events.delivery_off`, written by the dashboard Settings card and by Manage › Schedule › Edit event.
  - The postcode lookup is postcodes.io (`lib/delivery/geo.ts`, GB only, 4 s, cached), measured from the event's postcode in a straight line.
  - The slot is the kitchen ready time. Delivery = ready + `delivery_mins`, snapshotted as `orders.delivery_due_at`.
  - The half-hour limit is by delivery time on fixed clock half-hours, online + phone, not cancelled or rejected, checked under the event lock.
  - The charge is its own line, with VAT split across the food's rates. Free-from and the minimum use the food after discounts; the minimum is online only.
  - Online needs card payments and a public event; phone needs neither. Plan loss stops both; card loss stops online.
  - Edits never change order_type, re-apply free-from, re-check the half-hour on a time change, and warn on an address outside the area (override set).
  - "Out for delivery" = Collected (payment the same, Undo = Undo Collected). There is no Ready email. The "on its way" email goes after the 7 s undo window, only when an email is on the order.
  - Late = red once now ≥ delivery_due_at.
  - Retention and account deletion blank the address, note and point.
- **§ Open items, new:**
  - (i) the privacy-policy wording (§4) waits on your approval;
  - (ii) translations of the 138 keys when delivery opens in a non-English country;
  - (iii) the live run and screens (§7) after 20261163;
  - (iv) subtab-row re-pin.
- **§ AFTER DOMINIC DEPLOYS batch-2:** 20261163 is already applied (15 Dec 2026), so this code can be deployed (see §10). Then check the FAQ question shows on the GB FAQ only.

## 10. Ordering: migration before deploy

The new code names the delivery columns in several reads and writes:

- the draft insert and its named columns;
- promote-draft's order insert;
- the retention select;
- the dashboard and KDS order reads;
- `place_order_atomic_v2` callers.

Deployed before 20261163, those would fail with 42703. These read paths are tolerant and would not fail: the menu, slots, the order API and country settings (with its own fallback step for `delivery_available`).

So: **run 20261163, then deploy.** ✅ 20261163 is now applied. The migration on its own changes nothing for the deployed code: new columns with defaults, the same RPC signature, and the deployed callers send none of the keys.

## 11. SQL run in this workstream

- **Write:** `supabase/migrations/20261163_delivery_1.sql`, run through `scripts/db-migrate.cjs --approved-by-dominic` after your yes (sha256 ea0b07a8042e7792, committed at df88b6b8). The four "constraint … does not exist, skipping" notices are its `drop constraint if exists` lines.
- **Read-only** (BEGIN READ ONLY, rolled back): the diagnosis queries, plus the migration's verify queries afterwards. All are listed in the chat reply.

## Undo (only if Dominic asks)

Migration 20261163 is applied. If it has to come out (one `country_settings` row and one `plan_features` row are core-table changes, so it needs your yes):

```sql
begin;
delete from public.faq_items where id = 'fa000002-0000-4000-8000-00000000de01';
delete from public.plan_features where plan_key = 'payg' and feature = 'delivery';
-- re-create place_order_atomic_v2 from the previous definition (supabase/migrations before 20261163) — only if no delivery order exists
alter table public.orders drop constraint if exists orders_order_type_check;
alter table public.orders add constraint orders_order_type_check check (order_type = any (array['collection'::text, 'table'::text]));   -- fails while any delivery order exists
drop index if exists public.orders_delivery_event_idx;
alter table public.orders drop constraint if exists orders_delivery_chk;
alter table public.order_drafts drop constraint if exists order_drafts_delivery_chk;
alter table public.trucks drop constraint if exists trucks_delivery_chk;
-- the columns can stay (all default to "no delivery"); dropping them loses any delivery data
commit;
```

Code: every change is uncommitted in the working tree (see `git status`). The new files are `lib/delivery/*`, `app/api/delivery/check/route.ts`, `components/manage/DeliverySettingsCard.tsx`, `scripts/delivery-1.cjs`, `scripts/_delivery-1-live.cjs`, `lib/i18n/catalog/delivery.ts`, `messages/ns/en-*/delivery.json`, and the migration.
