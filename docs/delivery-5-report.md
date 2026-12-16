# delivery-5 — UK address fields, the Add order "Delivery details" panel, autofill, delivery-4 follow-ups

16 December 2026 · branch `batch-2` · **uncommitted, not deployed, no migration, dev server not restarted** · caffeinate 38314 left running.

## 1 · Summary

- **Part A:** UK delivery addresses now read:
  1. Postcode + Check
  2. "House name or number, and street *"
  3. "Flat, building or more — optional"
  4. "Town or village *"
  5. Note for the driver

  Each is full width on its own line, at the customer checkout and in Add order. Every other country keeps its own layout and words.
- **Part B:** In Add order, choosing Delivery opens a **"Delivery details" panel over the menu**, and the basket stays visible beside it.
  - Under the switch, a purple summary card shows the details.
  - The payment buttons are **pinned** at the bottom. The basket and the details scroll together above them.
  - Place order / Take payment with something missing places nothing. It reopens the panel on the first missing box, marks it red and shows "Needed for delivery" under it.
  - iPad portrait and phones get a full-screen sheet instead.
- **Part C:**
  - The checkout's name, email, phone and address boxes carry the right `autocomplete` values.
  - Add order's boxes are marked so browsers leave them alone: `autocomplete="off"`, plus a `…search…` name and no tel/email type, which is what Safari respects.
  - Proven by attributes in WebKit only. Playwright cannot fake Safari's contact card (§6).
- **Part D:**
  - **D1:** a card delivery order was always fine. Only test-truck's pay-at-truck path showed the collection box. That is fixed and proven live.
  - **D2:** the "would need to start cooking before your event opens" line was a **real bug**, not test-only. When it is simply too late (NOW, not the opening, is the limit), the pop-up now says "It’s too late to start cooking {cat} for {slot}."
- **Part E:** `emails-i18n-1.cjs` has a named line exemption. A plain `run-harnesses` now runs every listed harness (259); none is refused.
- **Proofs:**
  - 45/45 screen checks, laptop, iPad landscape, iPad portrait and phone.
  - 8/8 live checks: one online and one phone delivery order on Pizza Kitchen, each with a house name and a flat. The address is right on the dashboard, the ticket, the confirmation screen and the captured emails.
  - The delivery harnesses pass.
  - The full run differs from HEAD only where named in §7.

## 2 · Diagnosis (before any change)

| Question | Finding |
|---|---|
| Why does the basket vanish on Delivery? | `submitPanel` was one `shrink-0` block holding the switch, totals, name, the six-box address group, time, contact **and** the buttons. Delivery added ~6 boxes, so the block outgrew the pane: the cart scroller shrank to nothing and the buttons fell off screen. |
| D1 · a waiting card delivery order: collection box? | **No.** The card path goes to `?confirm=<key>`, whose confirmation is built from the server's order, delivery included, from the first render. Only the **in-memory** confirmation (test-truck's pay-at-truck, delivery-4) passed no `delivery`, so it fell to `!delivery && (confirmedSlot \|\| preferredSlot)` and the collection box. Test-only, small, fixed. |
| D2 · "before your event opens" | **Real.** `loadRunsOffFront` refuses when the earliest window starts before `max(eventStart − prep, NOW)`. The fit recorded `{ kind: 'preopen' }` either way, and `lib/slot-fit-message.ts` always said "before your event opens". On an event that opened hours ago, a slot too soon for the batch got the wrong reason. The direct insert in delivery-4 was not the cause, so `refreshEventCapacity` was not touched. |
| Safari autofill | Safari's contact AutoFill ignores `autocomplete="off"` on fields it recognises as contact fields. It recognises them from the placeholder or label, and from `type="tel"`/`"email"`. It skips fields whose name contains "search". |
| Kitchen screen | **The kitchen screen has no Add order** (AddOrderPanel is imported by the dashboard page only). See §6. |

## 3 · What changed

### Part A · UK address fields (GB format only)

- [app/api/delivery/check/route.ts:56](app/api/delivery/check/route.ts#L56): the terms carry `format: gate.format.key`. The checkout reads it as `terms.gb` ([page.tsx:838](app/(app)/trucks/[slug]/order/page.tsx#L838)).
- Checkout ([page.tsx:4216-4222](app/(app)/trucks/[slug]/order/page.tsx#L4216-L4222)):
  - GB: `gbStreet` / `gbFlat` labels, and the flat/town grid becomes one column.
  - Other formats: exactly as before (`street`, `flat`, two columns).
- Add order ([AddOrderPanel.tsx:2339+](components/dashboard/AddOrderPanel.tsx#L2339)):
  - GB: street placeholder `gbStreet *`; line 2 `gbFlat — optional`, full width; the town full width. Each on its own line.
  - Other formats: flat + town side by side, as before.
- Stored data is unchanged (`street`, `flat`, `town`, `postcode`). Validation, the strip, the ticket and the emails need no change: line 2 still prints after line 1 (proven live, §5).

### Part B · Add order panel ([components/dashboard/AddOrderPanel.tsx](components/dashboard/AddOrderPanel.tsx))

- **State and helpers** (line 1002+):
  - `dPanel`, `dTried`, `dFocus` and the field refs.
  - `dMissingCore`: the first missing detail in panel order — name, phone, then postcode / Deliver anyway / street / town / region. Address-checked countries use street / town / region / check.
  - Focus after open (rAF); Escape closes.
  - `dNarrow`: the menu column (58 % of the split) is narrower than 520 px.
  - The right pane's overflow observer, for the shadow.
- **`deliveryDetailsBody`** (line 2383): name, phone, postcode + Check and its result (unchanged wording), the address, the driver note.
  - Address boxes still appear once the postcode is checked, as built.
  - Purple focus ring `#4338CA`.
  - Red borders appear only after a refused press (`dTried`). The first missing box gets "Needed for delivery" (`data-delivery-needed`).
- **The panel** (`deliveryPanelInner`, line 2433): header "Delivery details" + ✕, scrolling body, orange **Done**. It is drawn either:
  - **over the menu** (`data-delivery-panel="overlay"`, line 3230): `bg-slate-900/25` dim, which closes on a tap, and a 460 px card; or
  - as a **full-screen sheet** (`data-delivery-panel="sheet"`, `fixed inset-0 z-[60]`) when narrow.

  Closing never clears anything. Only a placed order (`resetDelivery`) does.
- **Summary card** (`deliverySummary`, line 2461):
  - A purple **DELIVERY** tag and **Change**.
  - "name · phone".
  - The address on one line: line 1, line 2, town, postcode.
  - The area line: "✓ In your area · 1.9 mi", or "22.8 mi – outside your 3 mi area · Delivering anyway".
  - Anything missing, in red: "Address needed", or "Phone number · Needed for delivery".

  Before anything is typed, it shows the dashed "Delivery details…" card instead. Both open the panel.
- **Right-hand pane** (line 3244+):
  - One scroller (`data-add-order-scroller`) holds the basket, then the fields: switch, card, Delivery charge, Total, the Pickup name, time, "+ Add email / notes".
  - The buttons (`data-add-order-buttons`) are pinned below. They get a top rule and a light shadow only when the scroller overflows.
  - Pickup reads as before.
  - The phone bottom sheet got the same split: header, scroller, pinned buttons.
- **The switch**: Delivery opens the panel at the first empty box; Pickup closes it and keeps the details.
- **Place order / Take payment**:
  - `!deliveryReady` is gone from `disabled`.
  - `submitManual` ([line 1640](components/dashboard/AddOrderPanel.tsx#L1640)) now does `setDTried(true); openDeliveryPanel(firstMissing); return`, and nothing is sent. This was proven in the screens: no write was attempted.
- **Colours**: orange for all buttons (Done included); purple only for the tag, the card and the focus ring.

### Part C · Autofill

- **Checkout** ([page.tsx:4263-4266](app/(app)/trucks/[slug]/order/page.tsx#L4263-L4266)):
  - name `autoComplete="name"` (`off` in the demo walkthrough), email `email`, phone `tel`.
  - Line 1/2 `address-line1/2`, town `address-level2` and postcode `postal-code` were already there.
- **Add order** (`noFill`, [line 1058](components/dashboard/AddOrderPanel.tsx#L1058)):
  - Applies to name, phone, email, postcode, line 1, line 2, town, region, note and notes.
  - Attributes: `autoComplete="off"`, `name="hg-search-<field>"`, `autoCorrect="off"`, `spellCheck={false}`, `data-1p-ignore`, `data-lpignore`, `data-form-type="other"`.
  - Phone and email are `type="text"` with `inputMode` tel/email, so the keyboard is unchanged.

### Part D

- **D1** ([page.tsx:524, 2872](app/(app)/trucks/[slug]/order/page.tsx#L524)): `submittedDelivery` is captured when the order is placed (street, flat, town, postcode, region, mins) and passed as `delivery` to the in-memory `OrderConfirmation`.
- **D2:**
  - [lib/slot-availability.ts:981, 1714-1721](lib/slot-availability.ts#L1714): `FitWhyPreOpen.byNow?: boolean`. It is set when the combined load would clear the event's pre-open floor, so NOW refused it. Descriptive only: `runsOffFront`, `fits`, `tone` and `bound_by` are untouched (batch-rolling-identity ✅, customer-path-identity ✅).
  - [lib/slot-fit-message.ts:83](lib/slot-fit-message.ts#L83): `byNow` → `addOrder.fitMessage.tooSoon`. The true pre-open case keeps "…before your event opens."

### Part E · harness runner

- [scripts/run-harnesses.cjs:73-80](scripts/run-harnesses.cjs#L73): `'emails-i18n-1.cjs': ['94ac2926…84cd4b']`, the sha256 of line 414's trimmed text, with a comment.
  - That line is the check that the empty-schedule route says "switched off" **before** it creates a database client. It compares two `indexOf` positions in the route's text, and the harness connects to nothing.
- `run-harnesses --dry-run`: **all 259 listed files pass the screen.**

## 4 · New wording (short, translated everywhere)

| Key | English |
|---|---|
| `delivery.gbStreet` | House name or number, and street |
| `delivery.gbFlat` | Flat, building or more *(shown with "— optional")* |
| `delivery.phone.details` | Delivery details |
| `delivery.phone.detailsPrompt` | Delivery details… |
| `delivery.phone.needed` | Needed for delivery |
| `delivery.phone.addressNeeded` | Address needed |
| `delivery.phone.deliveringAnyway` | Delivering anyway *(needed for the card's outside line; not in the brief's list)* |
| `addOrder.fitMessage.tooSoon` | It’s too late to start cooking {cat} for {slot}. |

- **Reused keys:** `delivery.done` (Done), `delivery.change` (Change), `delivery.optional`, `delivery.card.word` (DELIVERY).
- **Locales:** en-GB plus all **59 non-English bases**, with all 8 keys and back-translations in `docs/i18n/back/`.
- **Regional variants (10), only where the base wording would clash:**
  - de-CH: gbStreet ("Strasse").
  - es-CO/CR/DO/GT/HN/NI/PA/SV: gbFlat "Apartamento, edificio u otro".
  - es-MX: "Departamento, edificio u otro".
- `split-messages`: 126 namespaces ✓.
- `addOrder.fitMessage.tooSoon` is named in `scripts/_messages-parity-1e.cjs` NEW_WORDING with its reason, as deals-1 did. The `delivery.*` keys are auto-named.
- **Translator notes worth a look:**
  - en-US/AU/NZ have no override, so a UK truck's US-English visitor sees "Flat, building or more", while those locales say "Apt"/"Unit" elsewhere.
  - Several languages render "Address needed" as "address missing" (de "Adresse fehlt", es "Falta la dirección", …).
  - hu/it/th/lo use the same words for "Delivering anyway" as for their "Deliver anyway" button.
  - fr "Livraison quand même" is a little elliptical.
  - pt-PT reuses its "Andar" (floor) for flat.
  - ja has no natural word for a UK house name ("家の名前または番地・通り名").

## 5 · Proofs

### Screens: `scripts/delivery-5-screens.cjs` → **45 passed, 0 failed**

- Writes `docs/delivery-5/*.png` and `screens-log.txt`.
- Runs on test-truck, event "delivery test (Dominic)" `a30fe5b2…`.
- Every write is answered in the browser and counted; the dashboard's reads and its postcode check are real.

| Shot | Laptop 1440×900 | iPad landscape 1180×820 |
|---|---|---|
| (a) pickup as before | `laptop-a-pickup` | `ipad-landscape-a-pickup` |
| (b) Delivery tapped: panel over the menu, cursor in the name, basket visible | `laptop-b-panel-open`, `-b2-panel-filled` | `ipad-landscape-b-…` |
| (c) details done: summary card, full basket, pinned buttons | `laptop-c-summary` | `ipad-landscape-c-summary` |
| (d) Place order with line 1 empty: nothing sent; panel reopens on line 1, red, "Needed for delivery"; card "Address needed" | `laptop-d-missing-line1` | `ipad-landscape-d-…` |
| (e) outside the area + Deliver anyway → "… · Delivering anyway" on the card | `laptop-e1/e2-…` | `ipad-landscape-e1/e2-…` |
| (f) 14-line basket scrolls; buttons pinned and on screen, with their shadow | `laptop-f1/f2-…` | `ipad-landscape-f1/f2-…` |

- **(g) iPad portrait 820×1180:** `portrait-g-sheet`. A full-screen sheet with Done at the bottom; Done leaves the dashed "Delivery details…" card.
- **Also checked (not in the brief):** phone 390×844, `phone-a/b/c-…`. The bottom sheet's buttons are on screen, and Delivery opens the full-screen sheet over it.
- **Further assertions:**
  - The panel's order: name, phone, postcode, line 1, line 2, town, note; line 1, line 2 and town are equal full width.
  - The GB placeholders.
  - The town is prefilled from the postcode.
  - A tap on the dim closes the panel.
  - Pickup hides the card, and coming back keeps everything typed.
  - The DELIVERY tag is rgb(67, 56, 202) = #4338CA.
- **Customer checkout at 390 px, GB, Delivery** (`customer-a-address-empty`, `customer-b-address-filled`):
  - Labels "House name or number, and street*", "Flat, building or more — optional", "Town or village*", in that order, each full width.
  - The town is prefilled from the checked postcode.
- **Autofill (WebKit):** `autofill-checkout-webkit`, `autofill-add-order-webkit`.
  - Checkout: name → `name`, email → `email`, phone → `tel`, address-line1/2, address-level2 ✓.
  - Add order: all 9 boxes carry `autocomplete="off"` and a `hg-search-…` name, with no tel/email type. No box was filled.

### Live on localhost: `scripts/_delivery-5-live.cjs` → **8 passed, 0 failed** (Pizza Kitchen only)

- The real checkout (390 px) and the real Add order (1440 px) on the dev server fill and send each order.
- The one request that places it is handled by the same route **in-process** against the real database, and its answer is handed back to the page.
  - `fetch` reaches only Supabase and postcodes.io.
  - Every email is **captured, never sent** (the deals-1 method).
  - In the bundled copy only, `lib/delivery/test-pay-at-truck.ts` is given the dev server's environment, so the order can be paid at the truck. It is still test-truck only.

| Order | Line 1 | Line 2 | Stored | Dashboard (strip → DELIVER TO) | Ticket (80 mm) | Email (captured) |
|---|---|---|---|---|---|---|
| #6 online "Online Five 1419" | Ivy House, 4 Mill Lane | Flat 3, Mill Court | ✓ street / flat | ✓ line 1, then line 2 on its own line | ✓ `docs/delivery-5/live-ticket-online.txt` | ✓ "Ivy House, 4 Mill Lane, Flat 3, Mill Court, Ridgewell, CO9 4RU" |
| #7 phone "Phone Five 1419" | Rose Cottage, 12 High Street | Flat 2, The Old Bakery | ✓ | ✓ `live-5-dashboard-phone.png` | ✓ `live-ticket-phone.txt` | ✓ |

- The online order's in-memory confirmation shows **DELIVERING TO** with the address from the first render, and no collection box (`live-2-online-confirmation.png`). That is D1, live.
- The kitchen screen shows both orders (`live-6-kitchen-screen.png`).

### D2: `scripts/add-order-fit-message.cjs` ✅, with 3 new checks on the real engine

- Event opened 17:00, now 18:00, 6 pizzas for 18:05 on a 2-at-a-time, 5-minute grill: `byNow: true`, and the line reads "It’s too late to start cooking Pizza for 18:05." It does not say "before your event opens".
- The true pre-open case (17:00) keeps its sentence, with no `byNow`.
- Test-truck's own event needed no refresh: the cause was the engine's wording, not the direct insert.

## 6 · Flags and things for Dominic

1. **The kitchen screen has no Add order**, so (a)–(g) cannot be shot there. It is shown with the two live orders instead (`live-6-kitchen-screen.png`).
2. **Safari's real AutoFill can't be driven from Playwright.** WebKit proves the attributes and that nothing was filled; it cannot load a saved contact card. Please try Add order on the iPad, where Safari filled your phone before.
3. **Address boxes still appear after Check**, as built ("everything else stays as built"). The panel order is therefore name, phone, postcode + Check, then the address and note.
4. **The summary card can show a 4th line**: the missing item, in red, under the up-to-three lines.
5. **"Mozzarella balls" was added to test-truck at 14:16:58 UTC today**, in the "Mozzarella fritta" sub-category. No delivery-5 script writes menu items, and nothing in the repo names it.
   - Because the slot now has two dishes, **deals-1-screens** fails its auto-fill check: "Chips × 2 ✓" only, so "4 of 4" never comes.
   - Left in place. Should it be removed?
6. **Test orders left in place (not deleted):**
   - Event `a30fe5b2…` "delivery test (Dominic)": live orders **#4 "Online Five 1415", #5 "Phone Five 1415", #6 "Online Five 1419", #7 "Phone Five 1419"**.
     - The 1415 pair came from a run whose emails rendered as raw keys. The emails were captured, not sent.
   - The delivery-4 re-runs, as last time:
     - `_delivery-1-live` made one more event, `2b22e5a7…` "delivery-1 test" (13:45–18:15, open), with 11 orders.
     - `_deals-1-live` added 4 orders to `7f1b25c0…`.
7. **Live trucks untouched:** Pizzeria Gusto and Pizza Pasta Mondo On Tour both `delivery_on = false` (read at the end).
8. Garbled spans in the brief: none found. Contradictions: none that needed a stop. Kitchen-screen shots of Add order are impossible, as flagged in item 1.

## 7 · Harnesses: before and after

| Harness | Result |
|---|---|
| delivery-1 | **104/104**. Three source pins re-pinned to the panel structure, with a comment. |
| delivery-2 | 75/75 |
| delivery-3 | 25/25 |
| deals-1 | 85/0 |
| emails-i18n-1 | 510/0 |
| add-order-fit-message | ✅ (+3 checks) |
| customer-path-identity | ✅ after re-pinning its pre-open reversal fragment to the new text (descriptive only) |
| _delivery-1-live, _delivery-2-live, _deals-1-live | 56/56, 26/26, 47/0 |
| delivery-2-screens | 32/32. Re-pinned to the panel's `hg-search-…` boxes. |
| delivery-1b-screens | **37/39**. Re-pinned to the panel, adding new checks for the panel order and the right-hand order (both pass). The 2 failures depend on the time of day: its event (delivery-1 live, ends 15:00) was over when it ran at 15:3x, so every older strip is "late" (red, not indigo) and only ASAP is left, so there is no "· Full" option. |
| deals-1-screens | 41 → **fails**: "Mozzarella balls" (§6 item 5); not delivery-5. |
| delivery-5-screens | **45/0** |
| _delivery-5-live | **8/0** |
| messages-parity | 43 failed, **the same 43 as HEAD** |
| translation-check (59 bases) | **the same 5 non-zero locales as HEAD** (fil-PH, hi-IN, ta-LK, ur-PK, vi-VN), each still "Structural: 88" |
| tsc | clean |
| split-messages --check | OK, 126 namespaces |

### Full run-harnesses

- **Now (plain `run-harnesses`, 259 listed, nothing refused):** 127 failed. That includes customer-path-identity, which was fixed after the run and passes alone, so effectively **126 of 259**.
- **HEAD** `d0d2fc2c`, fresh worktree run now, the 254 the HEAD runner accepts: **112 failed of 254**. Identical to this morning's HEAD run (254/254 the same).
- 232 harnesses are identical.

**Against delivery-4's run (the tree before delivery-5): 256 identical.** The only differences:

| Harness | delivery-4 | delivery-5 | Why |
|---|---|---|---|
| emails-i18n-1 | not runnable | 510/0 | Part E |
| inbox-2 | 45/1 | **46/0** | its failing check was "run-harnesses --dry-run passes the screen"; Part E fixed it |
| customer-path-identity | ✅ | 🔴, then ✅ after re-pin | my `byNow` lines changed the fragment it reverses |

**Against HEAD**, the remaining differences are exactly those named in the delivery-4 report, none from delivery-5:

| Harness | Cause |
|---|---|
| admin-countries-1, countries-api | distanceUnit |
| app-fixes-2 | namespaces.ts |
| batch-reservation-edit-lock, batch-reservation-writers, slot-interval-grid-routing | the action route |
| event-pricing | deals-1's menu route |
| brand-register | stale line cites |
| demo-seed-parameters, seed-demo-grid, whatsapp-background-jobs-harness | `lib/delivery/geo.ts` TS2556 under their own tsconfig |
| ireland-1 | en-IE Eircode keys |
| longer-intervals-1 | `delivSlotOk` |
| features-list-1 | 35 rows |
| tidy-2, plans-data-model, us-legal-draft, schedule-graphics-places | as named in delivery-3 |
| till-pack-4 | the dirty tree |
| event-types-render | the HEAD worktree has no `.next` build |
| deals-1, delivery-1/2/3, emails-i18n-1 | not in HEAD's list; all pass now |

## 8 · Files

**Code:**
- components/dashboard/AddOrderPanel.tsx
- app/(app)/trucks/[slug]/order/page.tsx
- app/api/delivery/check/route.ts
- lib/slot-availability.ts
- lib/slot-fit-message.ts

**Messages:**
- messages/*.json: en-GB + 59 bases + 10 variants
- messages/ns/* (split)
- docs/i18n/back/*.json

**Harnesses:**
- New: scripts/delivery-5-screens.cjs, scripts/_delivery-5-live.cjs (`REUSE_STAMP=HHMM` re-checks without placing)
- Edited: scripts/run-harnesses.cjs, scripts/delivery-1.cjs, scripts/delivery-1b-screens.cjs, scripts/delivery-2-screens.cjs, scripts/add-order-fit-message.cjs, scripts/customer-path-identity.cjs, scripts/_messages-parity-1e.cjs

**Images:** docs/delivery-5/ (git-ignored).

## 9 · SQL run (all read-only; nothing was written by SQL)

Run by hand through the read-only helper:

```sql
select id, name, event_date, start_time, end_time, status from events where truck_id='test-truck' and event_date >= '2026-12-16' order by event_date, start_time;   -- errored: no relation "events"
select name, category, price from menu_items where truck_id='test-truck' and coalesce(is_available,true) order by category, name limit 40;   -- errored: no relation "menu_items"
select id, venue_name, start_time, end_time, status, delivery_off from truck_events where truck_id='test-truck' and event_date='2026-12-16' order by start_time;
select table_name from information_schema.tables where table_schema='public' and table_name ilike '%menu%';
select name, price from menu_items_db where truck_id='test-truck' order by name;
select contact_email is not null as has_contact, truck_order_email_enabled, delivery_on, kds_mode, auto_accept from trucks where id='test-truck';
select id, customer_name, source, created_at, delivery_address->>'street' as street, delivery_address->>'flat' as flat, status from orders where truck_id='test-truck' and customer_name like '%Five%' order by created_at;
select id, name, delivery_on from trucks where name ilike '%gusto%' or name ilike '%mondo%' order by name;
select name, stock_count, is_available from menu_items_db where truck_id='test-truck' and name in ('Chips','Mozzarella fritta','Cannoli');
select table_name from information_schema.tables where table_schema='public' and (table_name ilike '%stock%' or table_name ilike '%override%');
select s.*, m.name from event_item_stock s join menu_items_db m on m.id = s.item_id where s.event_id='7f1b25c0-d0f4-4412-a29d-5d5f04a436d5';   -- errored: no column item_id
select o.*, m.name from item_overrides o left join menu_items_db m on m.id = o.item_id where o.truck_id='test-truck';   -- errored: no column item_id
select * from event_item_stock where event_id='7f1b25c0-d0f4-4412-a29d-5d5f04a436d5';
select * from item_overrides where truck_id='test-truck';
select id, name, created_at, updated_at, is_available from menu_items_db where subcategory_id='783eb570-4f07-48d3-b231-10dc4f4fa91f' or name ilike '%mozzarella%';
select id, venue_name, start_time, end_time, status, created_at from truck_events where truck_id='test-truck' and created_at > '2026-12-16 14:30:00+00' order by created_at;
select event_id, count(*) as n from orders where truck_id='test-truck' and created_at > '2026-12-16 15:40:00+00' group by event_id;
select id, delivery_on from trucks where id in ('pizzeria-gusto','pizza-pasta-mondo-on-tour');
```

Run by the delivery-5 harnesses, inside `BEGIN READ ONLY`:

```sql
select id, dashboard_token from trucks where id = $1;   -- $1 = 'test-truck'
select id, truck_id, status, event_date from truck_events where id = $1;   -- the test event
select id, order_key, customer_name, source, order_type, delivery_address, delivery_note, status, payment_status from orders where truck_id = $1 and event_id = $2 and customer_name = any($3) order by created_at;
```

- The two live orders, and the re-run live harnesses' orders and event, were written **through the app's own routes**, not by SQL.

## 10 · Undo (only if Dominic asks)

- **Code:** the delivery-5 edits are in the files in §8, mixed with earlier uncommitted rounds. They are best undone by hand from this report rather than by a file checkout.
- **The test orders this round placed on event `a30fe5b2…`.** Cancel, don't delete, so the ledger stays whole:

```sql
update orders set status = 'cancelled' where truck_id = 'test-truck' and event_id = 'a30fe5b2-74c4-486d-a1d6-295a289f1bec' and customer_name in ('Online Five 1415','Phone Five 1415','Online Five 1419','Phone Five 1419') returning id, customer_name, status;   -- expect 4 rows
```

- **The extra event from `_delivery-1-live`:**

```sql
update truck_events set status = 'closed' where id = '2b22e5a7-bf4b-4458-9b42-288e0fa586d6' and truck_id = 'test-truck' returning id, status;   -- expect 1 row
```
