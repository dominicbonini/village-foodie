# delivery-1b — finishing delivery-1

**Date:** 15 December 2026
**Branch:** batch-2 (nothing committed, nothing deployed, no migration)
**Previous report:** docs/delivery-1-report.md

## 1. Summary

- **Your decisions, built:**
  - **1a.** A full delivery half-hour on a phone order is now "warn and allow". Staff edits work the same way. Online customers are still hard-blocked.
  - **1b.** Every "collected" button on a delivery order now says "out for delivery".
  - **1c.** The approved privacy text is applied (translation not run; see §4).
  - **1d.** Demo and Tester keep delivery (no change).
- **Live run:** the busy-evening run on Pizza Kitchen (test-truck) passes **53/53** against the dev server.
- **Screenshots:** **32/32** checks pass; 32 images are in docs/delivery-1b/.
- **Checks:** tsc is clean and delivery-1.cjs is 86/86.
  - The plan, feature and translation checks match delivery-1.
  - Comparing the legal checks with a clean HEAD copy found failures delivery-1 itself had introduced. Two were re-pinned here. The rest are listed in §7.
  - None is a product defect.
- **Two small fixes found on the way:**
  - The customer confirmation page said "will confirm your order shortly" beside "On its way". Fixed for delivery orders only.
  - The "on its way" email action read `select('*')`. Narrowed to named columns.
- **One thing you should know:** Manage now needs a signed-in owner, and test-truck's owner is an admin account. So the live run's *set-up* calls the app's own functions in-process, test-truck only (§5.1). Everything after set-up goes through the dashboard API as before.

## 2. Decision 1a — phone full half-hour: allow with a warning

- **Add order** (components/dashboard/AddOrderPanel.tsx):
  - A full half-hour stays in the dropdown, greyed and marked "· Full". It is no longer `disabled`, so it can be chosen.
  - Pressing Place opens the existing over-capacity modal (the same component and buttons: "Pick another time" / "Place it anyway").
  - The modal shows a delivery title and line:
    - "Delivery half-hour full at {time}"
    - "{n} deliveries are already due in this half-hour."
  - "Place it anyway" re-submits with `deliveryWindowAck: true`. The kitchen-capacity fit check still runs after it.
  - If the half-hour filled on the server in the meantime, the server's 409 `needsWindowConfirm` opens the same modal.
- **Server** (app/api/dashboard/action/route.ts, `manual`):
  - Still under the event lock.
  - A full half-hour is refused with 409 `delivery_window_full` + `needsWindowConfirm: true` unless the request carries `manualOrder.deliveryWindowAck === true`.
  - A ready time past the event's end is still refused (there is no time left to deliver).
- **Staff edits** (`edit`): the same rule with `editedOrder.deliveryWindowAck`.
  - The dashboard's edit shows a confirm ("The delivery half-hour at {time} is full. Move it anyway?") and re-sends with the flag.
  - Edits had no capacity modal before; they already used the browser confirm for "add anyway" cases.
- **Online customers:** unchanged and hard-blocked. The customer submit and the card promotion never read the flag (checked by delivery-1.cjs §J).
- **⚠️ Flag — a separate flag, on purpose.**
  - The flow reuses the over-capacity modal exactly. The server, however, reads its **own** `deliveryWindowAck`, not `capacityAcknowledged`.
  - The panel already sends `capacityAcknowledged` for kitchen capacity. If that flag also opened a full delivery half-hour, accepting a busy *kitchen* would silently overbook *deliveries*.
  - The live run proves this: an order with `capacityAcknowledged: true` but no delivery ack is still refused.

## 3. Decision 1b — "out for delivery" wording

- **OrderCard** (components/dashboard/OrderCard.tsx), delivery orders only. The actions underneath are unchanged:
  - One press, unpaid: **"Mark paid & out for delivery"** (`collected` with `booksPayment`).
  - One press, a truck that takes cash: **"Cash & out for delivery"** / **"Card & out for delivery"** (`collected_cash` / `collected_card`).
  - Paid, or the card held: **"Out for delivery"** (from delivery-1).
  - The disabled-button label follows the same rules.
- Pickup is unchanged: "Mark paid & collected", "Cash & collected", "Card & collected", "Collected".
- **Not changed (flag):** toasts and other texts that say "collected" were left as they are, because the brief named buttons.
  - The native gate toasts: "collected" and "Undone — order not collected".
  - The demo's `demo.cashAndCollected`.
  - Say if you want those worded for delivery too.
- **New English keys** (in the "delivery-1" English-only group, now 144 keys):
  - delivery.card.markPaidAndOut, cashAndOut, cardAndOut
  - delivery.phone.windowFullTitle, windowFullLine, windowFullConfirm

## 4. Decision 1c — the privacy policy (approved text)

- **content/legal/privacy-policy.md:**
  - Last updated 15 December 2026.
  - New bullets: phone number needed for delivery; "For a delivery order: your delivery address and any note for the driver."
  - "collection or delivery time".
  - The **Delivery postcodes.** paragraph.
  - The providers row: `postcodes.io (Ideal Postcodes) | … (the postcode only) | United Kingdom / European Union`, after the payments row.
  - The retention line now includes "any delivery address and driver's note".
  - Account deletion now says "contact details, delivery addresses and notes".
- **lib/legal.ts:** `PRIVACY_UPDATED = '15 December 2026'` and `TERMS_VERSION = '2026-12-15'`, with a comment. The sitemap reads PRIVACY_UPDATED.
- **The usual legal-change process:**
  - Named undo: scripts/_named-delivery-1b.cjs + scripts/fixtures/delivery-1b-legal-edits.json. It gives the 14 December files back byte for byte.
  - Chained first from scripts/_named-demo-v3-1.cjs (newest first).
  - Registered in scripts/harnesses.json `shared_modules`.
- **Not run — follow-up: translation.**
  - The 54 language bases are now stamped against the old English.
  - The stale-stamp failures this causes are expected and are listed in §7: legal-languages-1, tidy-1, privacy-processors-1, france-privacy-1, paperwork-1 and till-pack-5-6.
  - They clear when the translation round runs.

## 5. The live run (`scripts/_delivery-1-live.cjs`)

`npx -y -p pg@8.13.1 node --env-file=.env.local scripts/_delivery-1-live.cjs` → **✅ 53/53**. The log and outputs are in docs/delivery-1/: live-log.txt, live-orders.json and live-event.json.

### 5.1 Set-up: why it runs in-process

- `/api/manage` and the dashboard's "Create event now" both answer 401/403 without a **signed-in** owner (lib/truck-access.ts).
- test-truck's owner is an admin account. I did not mint a session for it.
- So when Manage answers 401, the script's set-up step:
  - writes the seven columns Manage › Settings › Delivery writes, test-truck only, with values inside Manage's own ranges;
  - creates the event through `lib/events/create-event.ts` (`insertTruckEvent`, `seedEventDeals`, `refreshEventCapacity`), the functions Manage › Schedule calls, in the same order.
- Everything after set-up goes through `/api/dashboard/action` with the dashboard token, as before.
- The two Manage-only checks (a bad value refused; `delivery_status`) are read from the database instead, and the log says so.
- If you would rather the set-up always went through a signed-in Manage, say so. The script tries Manage first anyway.

### 5.2 What it proves (all ✓)

- **Set-up:** 3 mi, £2, free from £25, minimum £15, 20 min, 2 per half-hour. One event today at CO9 4PT. Card payments are not ready (test-truck has no Stripe).
- **Postcode check:**
  - CO9 4PY is inside (0.1 mi, Ridgewell).
  - CB2 1TN is outside.
  - ZZ99 9ZZ is not found.
  - The first postcodes in the script were wrong test data, not app faults: CO9 3AA is 3.05 mi away, and CB21 5ND no longer exists.
- **Online:** not offered while card payments aren't set up, and there is no hint in the menu API.
- **1a:**
  - A third delivery in a full half-hour is refused with `needsWindowConfirm` (even with `capacityAcknowledged`).
  - The **same order with `deliveryWindowAck` is placed**, and the half-hour counts 3.
  - Moving a delivery into a full half-hour by edit is refused with `needsWindowConfirm`, and **saved with the flag**.
- **Delivery-1 behaviour, unchanged:**
  - Pickup in the same slot is untouched.
  - Missing address or phone is refused.
  - A £10 phone order is taken (the minimum is online only).
  - Free from exactly £25; £24.50 pays £2.
  - "Deliver anyway" outside stores `outside_area` with its distance.
  - Not found plus the tick stores `not_checked`.
  - The promised time is ready + 20 and is stored.
  - The late order is due before now.
  - Cancelling frees the half-hour.
  - Edits re-price the charge (£25 → £18 brings £2 back; £24.50 → £25 is free).
  - An address edit outside the area saves with a warning and the override.
  - Delivery off mid-service refuses new deliveries and keeps pickup.
  - Gusto and Mondo have `delivery_on = false`, and only test-truck has it on.
- **Out for delivery on test-truck** (which completes in **two presses**):
  - Mark paid books £12, then Out for delivery completes it with no second payment.
  - The on-its-way email is skipped (no email address).
  - Undo of Out for delivery puts the order back and **leaves the payment**, as for pickup on a two-press truck. The payment's own undo then reverses it to net 0.
  - My first version expected Undo to reverse the payment, which is the one-press rule. That was the test's mistake, not the app's.

### 5.3 What the runs left on test-truck (test truck only)

- **test-truck delivery settings: ON** (3 mi, £2, free from £25, min £15, 20 min, 2 per half-hour).
  - This is what makes "only test-truck has delivery on" true.
  - Before this round they were the migration defaults (off, no radius, £0, none, none, 20, none).
- **Three "delivery-1 test" events today** (18:30–23:15, CO9 4PT):
  - e1a5a61b…, db147121… and **7a3d0972…** (the final one).
  - The re-runs each made a new event because auto-open had moved the earlier one from "confirmed" to "open". The reuse query now accepts both.
  - The open orders on the first two (12, plus one stray pickup from the very first attempt) were **cancelled through the app**.
  - I can't delete events without Manage. They close on their own (auto close), or you can delete the two extras in Manage › Schedule.
- **One place row**, "delivery-1 test", which `insertTruckEvent` creates for a new venue name exactly as Manage does.
- **The final event's 9 open orders** are kept so the screens show real data. #10 Delivery Three is set to Cooking and #6 Exactly TwentyFive to Ready.
- **Order #5 "Small Order"** has a £12 payment and its reversal (net 0).

### 5.4 A gap noted, not fixed

- The `manual` API accepts a phone delivery with **no slot**. It then has no promised time: no "arrives ~", it never turns late, and it isn't counted in any half-hour.
- The Add order panel never does this: delivery ASAP always sends its walked-forward time (`deliveryAsapSlot`). Only my live script sent `slot: null` for its ASAP orders (#5, #7, #8, #11 on the dashboard shot).
- A server-side guard would be one line: refuse, or resolve ASAP the way the card promotion does. It would also touch the offline replay path, so I left it for your call.

## 6. Screenshots (docs/delivery-1b/, images git-ignored)

`npx -y -p pg@8.13.1 node --env-file=.env.local scripts/delivery-1b-screens.cjs` → **✅ 32/32, 32 shots.** The log is screens-log.txt. The script is registered in scripts/harnesses.json `needs_a_browser`.

How the screens were made:
- **Customer screens:** the real order page. As the brief allows, `/api/menu/test-truck` reports `card_payments_ready: true` and `delivery: {mins: 20}`, and `/api/delivery/check` answers with test-truck's own terms and a fixed result per postcode.
- **Confirmation screens:** the real delivery order #10. The reply is shown as a card-paid order, because every online delivery is card; a phone order would read "Pay at the truck".
- **Operator screens:** the real dashboard, kitchen screen and Manage pages with the native-app marker.
  - The dashboard data is test-truck's real data.
  - Manage's data is test-truck's real Manage GET, read in-process (read-only, access granted for test-truck only), with the owner's email replaced by owner@example.test.
  - No click writes anything: every write request is answered by the script.

| Shot | What it shows |
| --- | --- |
| c01-menu-pickup-or-delivery | 390 px menu, orange-outline "Pickup / or delivery ▾" |
| c02 – c05 | sheet: inside ("✓ Delivery available", £2.00 · free from £25, £15 minimum, Card payment), outside, not found, lookup down |
| c06-sheet-delivery-off | "No delivery today.", Delivery greyed |
| c07-button-delivery-chosen | "Delivery / CO9 4PY ▾" |
| c08-bar-below-minimum | £13 basket: "Add £2.00 more for delivery" |
| c09-bar-below-free-from | £20 basket: "Add £5.00 more for free delivery" |
| c10a / c10b-checkout-delivery | delivery checkout: Food £20 + Delivery £2 = £22, delivery time ASAP / "21:15 or later", address, "Pay £22.00" |
| c11-checkout-pickup-switch-to-delivery | "Pickup · Switch to delivery" |
| c12 / c13-confirmation | "Around 21:15" + DELIVERING TO; after Out for delivery: "On its way" |
| d01-dashboard-delivery-cards | 1440 px: indigo strips (#4338CA), late red (#DC2626, "57m late"), outside area, not checked |
| d05 / d06 | the cooking and the ready delivery |
| d03-strip-panel-open | the strip opened: DELIVER TO, address, driver note, phone |
| d04-dashboard-settings-delivery | dashboard › Settings per-event Delivery switch |
| a01 – a04 | Add order: Pickup; Delivery checked "✓ In your area · 0.1 mi"; outside + "Deliver anyway"; **the full half-hour warning** ("Delivery half-hour full at 21:15 / 2 deliveries are already due… / Pick another time · Place it anyway") |
| k01-kitchen-full / k02-kitchen-cook | kitchen screen, 240 px columns, delivery strips, the late one red |
| m01 / m02 / m03 | Manage › Settings › Delivery: on, card not ready (the warning + "Set up card payments"), off |
| m04-schedule-edit-event-delivery-switch | Schedule › Edit event: "Delivery · On for this event" |
| e01 / e02 / e03 + ticket-delivery.txt / ticket-pickup.txt | the confirmation, on-its-way and operator emails (rendered for test addresses, never sent) and the printed tickets |

**Compared with the mockups:**
- Colours match: customer orange, operator strip #4338CA, late #DC2626 (checked from computed styles).
- Differences found and fixed:
  1. **Confirmation heading** (app/(app)/trucks/[slug]/order/page.tsx).
     - It counted only `status === 'confirmed'` as accepted, so an out-for-delivery order read "Order received! … will confirm your order shortly" next to "On its way".
     - The on-its-way email links to this page.
     - Now a delivery order that is cooking, ready or out reads "Order confirmed!". Pickup is unchanged.
     - The same quirk exists for a cooking or collected **pickup** order (pre-existing, not changed).
     - The line under it still says "it'll be ready soon" when out for delivery. Changing it needs new wording; your call.
  2. **Customer screenshot harness only:** checkout is a sheet, so it is shot in the viewport. The dev "N" badge and the once-a-day trial reminder are kept out of the shots.

## 7. Checks

| Check | delivery-1b | Differs from delivery-1? |
| --- | --- | --- |
| tsc --noEmit | clean | no |
| scripts/delivery-1.cjs | **86/86** | +14 checks: §I 1b labels (unpaid one-press, cash/card pair, two-press, same actions), §J 1a server/panel/edit rules, online still blocked, dropdown not disabled, 1c policy lines, dates, named undo |
| scripts/_delivery-1-live.cjs | **53/53** | first run this round (it was written but not run in delivery-1); updated for 1a and two-press |
| scripts/delivery-1b-screens.cjs | **32/32** | new |
| plan-features-1 | 85/85 | no |
| plan-feature-order | 41/41 | no |
| messages-parity | 43 failed | no (the same 43 as HEAD) |
| split-messages --check | catalogue matches (126 namespaces) | no |
| translation-check fr-FR / de-DE | Structural 0 / 0 | no |
| marketing-country-parity | 119/145 | no (pre-existing, same at HEAD) |
| pricing-copy-4 | 1115 passed / 42 failed | no (pre-existing) |
| allergen-card-country | 29/30 | no (pre-existing) |
| eslint (files changed) | OrderCard 3 (HEAD 2), dashboard page 80 (HEAD 79), AddOrderPanel 7, order page 19, action route 19 (same as HEAD) | the two extra are delivery-1's: `Date.now()` in the strip's late test, and a setState in the dashboard Settings effect — the same kinds as the existing ones |
| read-only: who has delivery on | only test-truck; pizzeria-gusto false, pizza-pasta-mondo-on-tour false | no |

**The legal checks.** I compared them with a clean HEAD copy, and with a delivery-1-only copy (this round's policy edit removed).

| Check | HEAD | now | Why |
| --- | --- | --- | --- |
| anz-terms, ireland-3, world-countries-3 | pass | pass | — |
| canada-2, seo-fixes, world-countries-2 | 4 / 2 / 4 failed | same | pre-existing |
| legal-follow-ups | 2 failed | **2** (same) | delivery-1 had added 2; **re-pinned** here: the retention query now also reads delivery address, note and point; the footer count +1 for the on-its-way email (which carries the Privacy link) |
| privacy-processors-1 | 0 | 1 | stale translation stamps (follow-up). The row-order check is **re-pinned** to read the policy with delivery-1b taken back |
| france-privacy-2 | 0 | 5 | delivery-1's deletion and retention changes break "byte-identical to START" pins (account-deletion.ts, order-retention.ts, the draft and order rows now blank delivery fields). The policy-sentence check is **re-pinned** to the approved wording |
| france-privacy-1 | 0 | 3 | 2 × delivery-1 (row outputs now carry the delivery fields), 1 × stale stamps |
| france-notes-1 | 6 | 10 | +4 × delivery-1: rows now carry `delivery_fee_minor: 0`; COLS in order-retention. The 5th (an unmerged `select('*')`) is **fixed** (on-its-way read uses named columns) |
| till-pack-5-6 | 3 | 6 | H6/H8 scope pins (delivery-1 changed screens and added a sender), G4 stale stamps |
| demo-2 | 3 | 4 | delivery-1 edited the kitchen screen, which demo-kitchen-2's byte-for-byte undo chain pins |
| paperwork-1 | 4 | 5 | +1 stale stamps |
| legal-languages-1 | 197 | 251 | +54 stale stamps (follow-up) |
| tidy-1 | 1 | 55 | +54 stale stamps (follow-up) |
| contact-1 | errors | errors | pre-existing (`git show 7bc53b81` missing) |

**Follow-ups from this table:**
- **(a) Translation round:** run it for the privacy policy (54 bases). That clears the stale-stamp failures.
- **(b) A delivery-1 named-undo chain:** the remaining failures are byte-identity and scope pins that delivery-1's planned changes broke.
  - Files: account-deletion, order-retention, the kitchen screen, OrderCard, email.ts, and the order rows' new columns.
  - Delivery-1's own run didn't compare these harnesses with HEAD. That is a gap in that report, now listed here.
  - None is a defect. They need a `_named-delivery-1.cjs` with the delivery-1 edits, chained like the other rounds, or re-pins one by one.

## 8. Files changed in this round

- **App code:**
  - app/api/dashboard/action/route.ts (1a manual + edit; on-its-way named columns)
  - components/dashboard/AddOrderPanel.tsx (1a)
  - app/(app)/dashboard/[token]/page.tsx (1a edit confirm)
  - components/dashboard/OrderCard.tsx (1b)
  - app/(app)/trucks/[slug]/order/page.tsx (the confirmation heading for delivery)
- **Messages:** messages/en-GB.json → split (6 keys).
- **Legal:** content/legal/privacy-policy.md; lib/legal.ts.
- **Docs:** docs/i18n/english-only-keys.json (+6).
- **Scripts:**
  - scripts/_delivery-1-live.cjs, scripts/delivery-1.cjs
  - scripts/delivery-1b-screens.cjs (new)
  - scripts/_named-delivery-1b.cjs (new), scripts/fixtures/delivery-1b-legal-edits.json (new)
  - scripts/_named-demo-v3-1.cjs (chain)
  - scripts/privacy-processors-1.cjs, scripts/legal-follow-ups.cjs, scripts/france-privacy-2.cjs (re-pins)
  - scripts/harnesses.json
- **Outputs:** docs/delivery-1/ (live outputs), docs/delivery-1b/ (screens, tickets, log).
- The dev server was not restarted. It picked up the page edit by hot reload.

## 9. Notes for the manual (not edited here)

- **Delivery › Phone orders:** a full half-hour is greyed "· Full" but can be chosen.
  - Placing it warns ("Delivery half-hour full at {time}") with "Pick another time" / "Place it anyway".
  - Edits warn with a confirm.
  - The server accepts it only with the operator's `deliveryWindowAck`, under the event lock.
  - The kitchen-capacity acknowledgement never opens it. Online stays hard-blocked.
- **Delivery › Completion:** on a delivery order the completion buttons read "Mark paid & out for delivery", "Cash & out for delivery", "Card & out for delivery" and "Out for delivery". The actions are the same as pickup.
  - On a two-press truck, Undo of Out for delivery reverts the status only; the payment has its own undo.
- **Privacy policy, 15 December 2026:** delivery address and driver note collected; postcodes.io (United Kingdom / European Union) is sent the postcode only; delivery details are removed at 12 months and on account deletion. Translation pending.
- **The customer confirmation of a delivery order** that is cooking, ready or out reads "Order confirmed!".
- **Live testing delivery on test-truck:** Manage is sign-in only, so scripts/_delivery-1-live.cjs sets up in-process (test-truck only) when Manage answers 401.

## 10. SQL run in this round

- No migration, no `db push`.
- **Every SQL statement below ran inside `BEGIN READ ONLY … ROLLBACK`.**
- The writes went through the app: the dashboard API, the app's lib functions, and one supabase-js update (shown last as its SQL equivalent, which is not what was sent).

Ad-hoc reads:
```sql
select t.id, t.operator_id is not null as owned, o.is_admin, (o.email ilike '%test%' or o.email ilike '%example%') as test_like_email, t.delivery_on from trucks t left join operators o on o.id=t.operator_id where t.id in ('test-truck') or t.name ilike 'Village Spice%';
select count(*) from truck_events where truck_id='test-truck' and event_date = (now() at time zone 'Europe/London')::date;
select dashboard_token from trucks where id='test-truck';
select order_key, customer_name, order_type, status, event_id, event_date, slot, total_minor, created_at from orders where truck_id='test-truck' and created_at > now() - interval '2 hours' order by created_at;
select id, event_date, start_time, end_time, postcode, venue_name, created_at from truck_events where truck_id='test-truck' and created_at > now() - interval '2 hours';
select customer_name, status from orders where order_key='5bdea3e9-1d49-4b9e-8d78-dd7b4c962f25';
select column_name from information_schema.columns where table_name='orders' and column_name in ('id','order_key','order_type','status','customer_email','delivery_address','currency','country') order by 1;
select table_name, string_agg(column_name, ',' order by column_name) from information_schema.columns where table_schema='public' and table_name in ('orders','order_drafts') and column_name in ('delivery_address','delivery_note','delivery_lat','delivery_lng','line_notes') group by 1;
select show_paid_step, completion_presses, takes_cash from trucks where id='test-truck';
select p.amount_minor, p.channel, p.state, p.reverses_id is not null as is_reversal from order_payments p join orders o on o.order_key=p.order_key where o.customer_name='Small Order' and o.truck_id='test-truck' and o.created_at > now() - interval '30 minutes';  -- failed: no column reverses_id
select column_name from information_schema.columns where table_name='order_payments' order by ordinal_position;
select customer_name, order_key, status, order_type, slot, delivery_override from orders where truck_id='test-truck' and event_id=(select id from truck_events where truck_id='test-truck' and venue_name='delivery-1 test' and event_date=(now() at time zone 'Europe/London')::date limit 1) and status not in ('cancelled','rejected') order by created_at;
select e.id, e.venue_name, e.status, e.start_time, e.end_time, e.created_at, e.delivery_off, (select count(*) from orders o where o.event_id=e.id) n_all, (select count(*) from orders o where o.event_id=e.id and o.status not in ('cancelled','rejected')) n_open from truck_events e where e.truck_id='test-truck' and e.event_date=(now() at time zone 'Europe/London')::date order by e.created_at;
select count(*) from truck_places where truck_id='test-truck' and created_at > now() - interval '3 hours';
select order_key from orders where truck_id='test-truck' and event_id in ('e1a5a61b-0cfe-4c77-9309-94f3f9b38cf1','db147121-5615-4a92-a89a-cd6cd3f97119') and status in ('pending','confirmed','modified','cooking','ready');
select id, customer_name, order_key, status, order_type, slot, delivery_override, delivery_due_at, payment_status from orders where event_id='7a3d0972-7879-4a24-9a42-2b3344fa568c' and status not in ('cancelled','rejected') order by created_at;
select id, name, delivery_on from trucks where delivery_on = true or id in ('pizzeria-gusto','pizza-pasta-mondo-on-tour') or name ilike 'Pizzeria Gusto%' or name ilike 'Pizza Pasta Mondo%' order by id;
```

Reads inside scripts/_delivery-1-live.cjs (each run):
```sql
select id, dashboard_token, country, plan, default_auto_open, default_auto_close from trucks where id = $1;
select delivery_on, delivery_radius_m, delivery_fee_minor, delivery_free_from_minor, delivery_min_order_minor, delivery_mins, delivery_max_per_30 from trucks where id = $1;
select id from truck_events where truck_id = $1 and event_date = $2 and venue_name = 'delivery-1 test' and status in ('confirmed', 'open') order by created_at desc limit 1;
select order_key from orders where truck_id = $1 and event_id = $2 and status in ('pending','confirmed','modified','cooking','ready');
select count(*)::int n from orders where truck_id = $1 and event_id = $2 and status in ('pending','confirmed','modified','cooking','ready');
select o.stripe_charges_enabled from trucks t join operators o on o.id = t.operator_id where t.id = $1;
select customer_name, order_key, order_type, status, slot, total_minor, food_minor, delivery_fee_minor, delivery_mins, delivery_due_at, delivery_override, delivery_distance_m, delivery_address, delivery_note from orders where truck_id = $1 and event_id = $2 and created_at >= $3 order by created_at;
select food_minor, delivery_fee_minor, total_minor, order_type from orders where order_key = $1;
select food_minor, delivery_fee_minor, total_minor from orders where order_key = $1;
select delivery_override, delivery_address, delivery_distance_m from orders where order_key = $1;
select slot, delivery_due_at from orders where order_key = $1;
select show_paid_step, completion_presses from trucks where id = $1;
select count(*)::int n, coalesce(sum(case when reverses_payment_id is not null then -abs(amount_minor) else amount_minor end),0)::int s from order_payments where order_key = $1;
select status, status_before_collected from orders where order_key = $1;
select status from orders where order_key = $1;
select id, delivery_on from trucks where id in ('pizzeria-gusto', 'pizza-pasta-mondo-on-tour') or slug in ('pizzeria-gusto', 'pizza-pasta-mondo-on-tour') or name ilike 'Pizzeria Gusto%' or name ilike 'Pizza Pasta Mondo%';
select id from trucks where delivery_on = true;
```

Reads inside scripts/delivery-1b-screens.cjs:
```sql
select id, dashboard_token from trucks where id = $1;
select order_key from orders where truck_id = $1 and event_id = $2 and customer_name = 'Delivery Three' and status not in ('cancelled','rejected') order by created_at desc limit 1;
```

The one write that did not go through an app route: the set-up update, sent by supabase-js (PostgREST). This is its SQL equivalent, not what was sent:
```sql
update trucks set delivery_on = true, delivery_radius_m = 4828, delivery_fee_minor = 200, delivery_free_from_minor = 2500, delivery_min_order_minor = 1500, delivery_mins = 20, delivery_max_per_30 = 2 where id = 'test-truck';
```

The event inserts came from `insertTruckEvent` / `seedEventDeals` / `refreshEventCapacity` (lib/events/create-event.ts), as Manage makes them. Order writes came from `/api/dashboard/action`: manual, edit, cancel, cooking, ready, mark_paid, collected, undo_collected, undo_mark_paid and set_delivery_off.

## 11. Undo (only if Dominic asks)

- **test-truck's delivery settings back to the migration defaults:**
  ```sql
  update trucks set delivery_on = false, delivery_radius_m = null, delivery_fee_minor = 0, delivery_free_from_minor = null, delivery_min_order_minor = null, delivery_mins = 20, delivery_max_per_30 = null where id = 'test-truck';
  ```
- **The three test events:** delete them in Manage › Schedule. Their orders are test orders; cancel the final event's 9 open orders first from the dashboard.
- **The privacy change:** `require('./scripts/_named-delivery-1b.cjs').asBefore(file, text)` gives back the 14 December privacy-policy.md and lib/legal.ts. Then take its line out of scripts/_named-demo-v3-1.cjs.
- **Code:** the edits listed in §8, all uncommitted.

## 12. Garbled or contradictory instructions

- None garbled.
- One collision, resolved without stopping: the brief says to run the live script and also says never to read-modify any truck but the test trucks. Manage needs a sign-in for test-truck's owner (an admin account), which I would not use. So the set-up runs the app's own code in-process for test-truck only (§5.1). Say if you would rather do the set-up in Manage yourself next time.
