# delivery-6 report

16 December 2026 · branch `batch-2` · **uncommitted, not deployed, no migration, dev server not restarted** · caffeinate 38314 still running (left alone).

Scope: (A) deals can name single dishes in a slot; (B) a slot only one dish can fill reads "Included"; (C) the receipt number moves to the bottom of the email's receipt box; (D) small fixes. Extra check (your message during the run): the missing "Pickup or delivery" button on Pizza Kitchen, §6.

Nothing in the brief arrived garbled. No instruction contradicted another.

---

## 1. The short version

- **Part A.** The deal editor lists categories collapsed ("N items ▸"). Opened, a category shows its sub-categories and dishes, each with a tick box. A dish choice is stored as `{category_id, subcategory_id?, item_id}` in the existing `slot_N_choices` jsonb, so no migration was needed. The server refuses any pick outside the slot's choices. A deleted chosen dish hides the deal. A sold-out dish with nothing left for the slot shows the deal as unavailable, using the existing pattern.
- **Part B.** In the customer picker and in Add order, a fixed slot is now a plain grey line, e.g. "Mozzarella fritta × 2", with a small grey "Included" pill. It has nothing to tap and counts as complete for Apply. The pill is translated into all 59 languages.
- **Part C.** "Receipt no. N" is now a small grey line at the bottom of the receipt box, after the totals, in both the HTML and the text email. The order number and date stay at the top.
- **Part D.**
  - geo.ts TS2556 is fixed; tsc is clean.
  - deals-1-screens now creates and removes its own fixture on test-truck.
  - The raw-key emails do not happen in the app (§5.3).
- **Delivery button (§6).** The current source offers delivery on both events, and the sheet accepts CO9 4RU (browser proof 6/6). The running dev server (PID 49935) serves code that matches neither the old source nor the new one. **It needs a restart, which is yours to do.** Nothing in the source needed fixing.

---

## 2. Part A — dishes in a deal slot

### Diagnosis (before any change)

I read the following before changing anything:
- `lib/deal-slots.ts`, `lib/deal-slots-resolve.ts`;
- `components/manage/DealSlotsEditor.tsx`;
- the customer picker and the Add order picker, which both use `components/dashboard/DealsModal.tsx`;
- the deal checks in `app/api/orders/submit/route.ts` and `app/api/dashboard/action/route.ts`, both via `checkDealPicks`.

What I found:
- A choice was `{category_id, subcategory_id?}`, and fitting was by category or sub-category.
- The jsonb column takes any extra key, so `item_id` needed no schema change.

### What changed

| File | Change |
|---|---|
| `lib/deal-slots.ts` | `StoredDealChoice` gains `item_id?`. `parseChoices` keeps it. `itemMatchesChoices`: a dish choice matches by the dish id, or by name + category in the browser (customer items carry no id); otherwise the old category/sub-category rule applies. `slotLabel` names a single dish; several dishes are joined with "or". |
| `lib/deal-slots-resolve.ts` | `resolveDealSlots(bundle, cats, subs, items = [])`: a dish choice resolves by id. A dish that is missing or switched off, or whose category is gone, makes the slot "gone", so the deal is hidden. Fit is by id on the server. `loadDealCatalog` also reads the dishes. Without the dishes, a dish choice never fills, so it fails safe. |
| `app/api/menu/[truckId]/route.ts` | Passes the dishes to the resolver. **New:** a deal whose slot nothing can fill *for this event* is left out. This covers event stock, event counts and category caps, not only the dish's own switches, using the same `unavailableSlot` rule. The delivery-hint code was not touched. |
| `app/api/manage/route.ts` | `upsert_bundle` rebuilds a dish choice from the dish row (category and sub-category from the dish) and drops unknown dishes. A dish choice inside a ticked whole category or sub-category is dropped as a duplicate. The stock warnings name deleted dishes. |
| `components/manage/DealSlotsEditor.tsx` | Collapsed categories with "N items ▸" / "Close ▾". Opened, each sub-category has its own "N items ▸", and each dish has a tick box. Tick states are on / some (dash) / off. A whole category or sub-category includes dishes added later. Mixing is allowed. |
| `app/(app)/manage/[token]/page.tsx` | Passes the truck's dishes to the editor and to the label hook. |

**Summary line.** A slot is "fixed" when exactly one dish can fill it.
- Example: "Customers choose 1 item and get 2 included: 1 Pizza · 2 Mozzarella fritta included".
- A deal with every slot fixed uses its own line.
- A deal with no fixed slots reads exactly as before.

**Storage.**
- `slot_N_choices = [{category_id, subcategory_id, item_id}]`. jsonb reorders the keys, so comparisons are by value.
- `slot_N_category` = the first choice's category slug, for the deployed code.

**Original price.** Still computed automatically by dish name in the browser (`calculateDealOriginalPrice`); unchanged, and it gives £20 for Fritta Duo test.

---

## 3. Part B — "Included"

`components/dashboard/DealsModal.tsx`: a slot only one dish can fill renders `data-deal-included`. That is a grey `text-sm` line ("Mozzarella fritta × 2") and a pill `data-deal-included-pill` (10 px, slate-100 background, slate-500 text, rounded) reading `deals.included`. It has no green box, tick or counter, and it counts as complete for Apply. The old `data-deal-auto` branch is gone.

---

## 4. Part C — receipt number

`lib/email.ts` `formatConfirmationEmail`:
- HTML: the top line is the order number and date. `Receipt no. N` is a `<p>` (12 px, #94a3b8) after the totals table, inside the receipt box.
- Text: the receipt number follows the total, franchise and tax lines.
- The layout is the same in every country.
- GB checked: `docs/delivery-6/email-gb-receipt.html` and `m01-email-gb-receipt.png`. The top reads "Order #8" plus the date; "Receipt no. 126" is grey, under Total. It was rendered in-process and never sent.

---

## 5. Part D — small fixes

1. **`lib/delivery/geo.ts` TS2556.** The fetch override now has its own type: `type FetchFn = (input: string, init?: RequestInit) => Promise<Response>`, with `realFetch` and `fetchImpl: FetchFn`. `__setDeliveryGeoFetch` still takes `typeof fetch | null`. All four named errors are gone; `tsc --noEmit` is clean.
2. **deals-1-screens fixture.**
   - The harness inserts "Screens Fixture Duo" on test-truck: 1 Pizza + 2 × one Sides dish without modifiers (Garlic bread preferred), as a dish choice, plus an event_deals row on "deals-1 test".
   - It deletes them at the start, at the end and on error.
   - After the run the count was 0.
3. **Raw-key emails (delivery-5 flag 6).** They don't happen in the app.
   - A plain esbuild bundle running with NODE_ENV=development gives the subject `emailCustomer.confirmation.subjectConfirmed` (INVALID_MESSAGE). In that bundle the next-intl plugin's `format-only` alias is missing, and development messages are precompiled.
   - The same code with Next's alias gives "Order #8 confirmed", and production gives the same.
   - So only home-made dev bundles are affected. `scripts/delivery-6.cjs` pins all three cases.
   - `france-receipts-1.cjs` fails 34/19 at HEAD too, for this reason, so its re-pins can't be proved there.

---

## 6. Extra check — "Pickup or delivery" button missing on Pizza Kitchen

**Your report.** Since about 16:00, test-truck's order page (event "deals-1 test", delivery on) has had no "Pickup or delivery" button.

**What the running dev server (PID 49935, started 10:42) answers now:**
- `/api/menu/test-truck?event_id=…` for both events: `truck.delivery` is **absent**, so the page hides the button.
- The same response still gives Fritta Duo test's slot 2 as a *sub-category* choice. That is the **old** deal code, although `lib/deal-slots*.ts` changed at 15:56 and the compiled chunk on disk (`lib_0dwagft50gal-._.js`, 16:01) holds the new code.
- `/api/delivery/check` for both events says `offered`, with `payAtTruck: true`, so the gate itself passes in that process. But it lacks delivery-5's `format` key, which the source has had since 13:50. So the process was already partly stale before delivery-6.

**What the current source answers**, bundled and run in-process with NODE_ENV=development and no patches, as a freshly started dev server would run it:
```
7f1b25c0 menu truck.delivery = {"mins":20} | check: offered gb | CO9 4RU: offered inside
a30fe5b2 menu truck.delivery = {"mins":20} | check: offered gb | CO9 4RU: offered inside
```

**Cause.**
- The dev server's in-place server reload (Next 16.4.6 Turbopack "server HMR") recompiled my 15:56–16:01 edits: the log shows "✓ Compiled" at 15:56, 15:58, 15:59, 16:00 and 16:01, with no error.
- After that, the module set the menu route runs is inconsistent: old deal code, and a delivery hint that no longer appears.
- The source is correct in both NODE_ENV modes. The gate code (`lib/delivery/server.ts`, `test-pay-at-truck.ts`) and the delivery-hint block in the menu route were not changed by delivery-6. geo.ts changed only in the fetch typing.
- So the trigger was delivery-6's edits being hot-reloaded. The fault is in the running process, not in the code. There is nothing in the source to fix.

**Fix.** Restart the dev server, and clear `.next/dev` if it still serves the old deal shape. Afterwards `/api/menu/test-truck?event_id=7f1b25c0-d0f4-4412-a29d-5d5f04a436d5` should carry `"delivery":{"mins":20}`. I did not restart it (rule).

**Proof (browser, 390 px).** The page comes from the dev server; `/api/menu` and `/api/delivery/check` are answered by the current code (development mode). Order POSTs are refused, so nothing is written. Script: `/private/tmp/claude-501/s/642758041570/scratchpad/d6/button-proof.cjs`; log: `docs/delivery-6/button-proof-log.txt`. **6 passed, 0 failed**:
- deals-1 test:
  - the menu carries `truck.delivery`;
  - the button "Pickup or delivery ▾" shows;
  - CO9 4RU → `data-delivery-result="inside"`, "✓ Delivery available · £2.00 delivery · free from £25 · £15 minimum order · Pay at the truck".
- delivery test (Dominic): the same three checks pass.
- Shots: `b01-button-7f1b25c0.png`, `b01-sheet-co9-7f1b25c0.png`, `b02-button-a30fe5b2.png`, `b02-sheet-co9-a30fe5b2.png`.

The same stale process is why `delivery-5-screens` and `_delivery-5-live` failed today: both wait for `[data-delivery-choice]` from the real dev server's `/api/menu`. Neither placed an order.

---

## 7. Proof

### 7.1 Editor (a)–(d) — `scripts/delivery-6-screens.cjs`, 40/0, 14 shots
- e01: categories collapsed, each with "N items ▸".
- e02: Sides opened, with Mozzarella fritta ticked (Sides shows the dash).
- e03: a sub-category opened, two dishes.
- e04: Fritta Duo test in the editor, with the summary "Customers choose 1 item and get 2 included: 1 Pizza · 2 Mozzarella fritta included".
- e05: after mixing a whole category, a sub-category and single dishes.
- Customer and Add order:
  - c01–c04: formules, Fritta Included line, ready, added;
  - a01–a02: Add order's Included line and the basket;
  - d01–d02: dashboard cards "1× Margherita" and "2× Mozzarella fritta", online and by Add order;
  - s01: sold out for the event, deal left out.
- The screens answer `/api/menu` in-process because the dev server is stale (§6).

### 7.2 Live, test-truck — `scripts/_delivery-6-live.cjs`, 32/0
- Fritta Duo test (1 any pizza + 2 × Mozzarella fritta) is saved through `upsert_bundle`:
  - stored `slot_2_choices = [{category_id: Sides, subcategory_id: 783eb570…, item_id: 08e68de2…}]`;
  - `slot_2_category = 'sides'`; `slot_1_category = 'pizza'`;
  - unknown and duplicate choices are dropped.
- It is switched on for "deals-1 test" through `update_event_deal`. The menu's `deal_slots` are right, and the Original price is £20 automatically.
- Tampered picks are refused with `deal_pick_invalid`, online and through Add order: Garlic bread, and Mozzarella balls (same sub-category, different dish).
- Orders "Fritta Online" (online) and "Fritta Phone" (Add order) reached the dashboard with Margherita + 2× Mozzarella fritta. The email lists "Fritta Duo test: Margherita, 2× Mozzarella fritta" (`email-fritta-online.html`, never sent).
- Sold out for the event (`set_item_availability` false on "deals-1 test"):
  - the deal is left out of the customer menu and Add order;
  - an order with it is refused;
  - set back to true → offered again.
- A deleted dish (simulated in memory) makes the slot "gone", so the deal is hidden.
- The live script ran twice; the first run had 6 failures in later sections, which were fixed in the harness. So there are two pairs of Fritta orders (16:08, all four now **cancelled** by the harness; not deleted).

### 7.3 Existing deals read exactly as before
- All 14 `bundles_db` rows were compared, old resolver against new: resolved slots, client payload, warnings, availability, server fit, browser fit and labels.
- 13 are identical. The 14th is Fritta Duo test, which is new.
- Deal lists from old code (the dev server) and new code (in-process) are the same for pizza-pasta-mondo-on-tour, test-truck-3-2, le-roi-du-churrasco and test-truck, customer and Add order. These were read-only checks; no live truck was changed.

### 7.4 GB email — §4.

### 7.5 Harnesses, compared with HEAD

| Check | Now | HEAD / note |
|---|---|---|
| tsc `--noEmit` | clean | before delivery-6: TS2556 in geo.ts (untracked at HEAD) — fixed |
| split-messages `--check` | ✓ 126 namespaces | same |
| messages-parity | 43 failed | the same 43 as HEAD |
| translation-check | fil-PH, hi-IN, ta-LK, ur-PK, vi-VN at Structural 88 | same exit codes as HEAD |
| deals-1 (pure) | 85/0 | en-US slotPanelHelp re-pinned (new wording) |
| _deals-1-live | 47/0 | — |
| deals-1-screens (`MENU=inprocess`) | 47/0, fixture cleaned (count 0) | own fixture now; Included checks replace `data-deal-auto` |
| delivery-1 | 104/104 | same |
| delivery-1b-screens | 40/40 | same |
| delivery-2 | 75/75 | same |
| delivery-2-screens | 26/27 | HK fails: Hong Kong is past midnight, so today's event is over there (time of day, not code) |
| delivery-3 | 25/25 | same |
| delivery-5-screens | stopped: no `[data-delivery-choice]` | stale dev server (§6); passes on the current code (§6 proof) |
| _delivery-5-live | stopped at step 1, same reason | no order placed |
| delivery-6 (pure) | 25/0 | new |
| _delivery-6-live | 32/0 | new |
| delivery-6-screens | 40/0 | new |
| france-receipts-1 | re-pinned for the receipt position | fails 34/19 at HEAD too (raw keys in its dev bundle, §5.3) |

`scripts/harnesses.json`:
- `delivery-6.cjs` is in the default list;
- `_delivery-6-live.cjs` is in `operational_refused`;
- `delivery-6-screens.cjs` is in the screens group.

The delivery-5 harnesses are still not registered (as before).

---

## 8. Wording and translations

New keys in en-GB:
- `deals.included` "Included";
- `manageDeals.summaryIncluded`;
- `manageDeals.summaryAllIncluded`;
- `manageDeals.items` ("{count} item(s)");
- `manageDeals.close` "Close".

Changed key: `manageDeals.slotPanelHelp` → "Tick a whole category, or open it to pick sub-categories or single items." (en-US: "Check a whole category, …").

All 59 base languages are translated, plus es-AR/es-PY/es-UY for slotPanelHelp. split-messages has been run. Notes from the translation pass:
- Inflected languages phrase the summary as "the deal includes {inc} more: … · Included: …".
- The pill reads "in the price / in the set" in cs, sk, sl, pl, ru, uk, et and lt; hu reads "Jár hozzá"; ja reads "セット込み".
- zh-HK and zh-TW use their own word for "collapse/close"; ar uses its dual and plural forms; fr and ca use typographic apostrophes.

There is no truncation: long labels wrap.

---

## 9. Behaviour change to know about

The customer menu (and Add order) now also leaves out a deal whose slot can't be filled **for the chosen event**: event stock, the event's counts, or a category cap. Before, only the dish's own switches counted. This is the "unavailable" pattern the brief asked for, applied consistently.

---

## 10. What was left on test-truck

- Deal **Fritta Duo test** (`7b70193d-5392-40be-bbad-9a4f224b77ee`), on for "deals-1 test".
- `event_item_stock` row: Mozzarella fritta on "deals-1 test", `available = true`, `stock_count = null`.
- Four cancelled orders: Fritta Online ×2, Fritta Phone ×2.
- "Mozzarella balls" is untouched, as you asked.
- No test order, event or dish was deleted.
- No live trading truck was touched.

---

## 11. All SQL run

### Read-only, run directly
```sql
select (select count(*) from event_deals where event_id='7f1b25c0-d0f4-4412-a29d-5d5f04a436d5') ed, (select string_agg(column_name||':'||data_type||':'||coalesce(column_default,''), ', ') from information_schema.columns where table_name='event_deals') cols, (select string_agg(column_name||':'||is_nullable, ', ') from information_schema.columns where table_name='bundles_db' and is_nullable='NO') bnn;
select event_id, item_name, stock_count, available from event_item_stock where truck_id='test-truck' and item_name ilike 'mozzarella%';
select i.id, i.name, i.price, i.subcategory_id, i.category_id, i.is_active, i.is_available, i.default_stock from menu_items_db i where truck_id='test-truck' and (name ilike 'mozzarella%' or name in ('Garlic bread','Margherita'));
select count(*) n from bundles_db where truck_id='test-truck' and name='Screens Fixture Duo';
select id, name, event_date, start_time, end_time, status, delivery_off from truck_events where id='a30fe5b2-74c4-486d-a1d6-295a289f1bec';  -- errored (column name)
select delivery_on, delivery_phone, delivery_online from trucks where id='test-truck';  -- errored (column name)
select row_to_json(t)::text from (select * from trucks where id='test-truck') t;
select * from bundles_db order by truck_id, sort_order;
select id, truck_id, name, slug, is_active from menu_categories;
select id, truck_id, category_id, name, is_active from menu_subcategories;
select id, truck_id, name, category_id, subcategory_id, is_active, is_available, stock_count from menu_items_db;
select distinct truck_id from bundles_db;
select order_key, customer_name, order_type, status, created_at::time(0) t from orders where truck_id='test-truck' and customer_name ilike 'Fritta%' order by created_at;
select event_id, item_name, stock_count, available from event_item_stock where truck_id='test-truck' and item_name='Mozzarella fritta';
select ed.event_id, ed.active from event_deals ed where ed.bundle_id='7b70193d-5392-40be-bbad-9a4f224b77ee';
```
Two further reads errored on a wrong column name (`order_number` in orders, `id` in event_item_stock) and were re-run as the two reads above. `_delivery-6-live` also runs read-only SELECTs on trucks, truck_events, menu_categories, menu_items_db, bundles_db, orders (counts) and event_item_stock.

### Writes inside `scripts/deals-1-screens.cjs` (fixture, test-truck only; run at start, end and on error)
```sql
delete from event_deals where bundle_id in (select id from bundles_db where truck_id = 'test-truck' and name = 'Screens Fixture Duo');
delete from bundles_db where truck_id = 'test-truck' and name = 'Screens Fixture Duo';
insert into bundles_db (truck_id, name, description, bundle_price, original_price, is_available, apply_to_new_events, slot_1_category, slot_1_qty, slot_1_choices, slot_2_category, slot_2_qty, slot_2_choices, sort_order) values ('test-truck', 'Screens Fixture Duo', …, 'pizza', 1, '[{"category_id":"<Pizza>"}]', 'sides', 2, '[{"category_id":"<Sides>","item_id":"<dish>"}]', …) returning id;
insert into event_deals (event_id, bundle_id, active) values ('7f1b25c0-d0f4-4412-a29d-5d5f04a436d5', <id>, true);
```

### Writes made through the app's own routes (supabase-js, test-truck only)
- `upsert_bundle`: Fritta Duo test.
- `update_event_deal`: on for "deals-1 test".
- `/api/orders/submit` and the dashboard's manual order: the Fritta orders, later cancelled by the harness.
- `set_item_availability` false → true: Mozzarella fritta on "deals-1 test", in both live runs and in the screens' sold-out section.
- The `_deals-1-live` rerun: re-saves its deals and places its own orders.

---

## 12. Undo (only if Dominic asks)
```sql
delete from event_deals where bundle_id = '7b70193d-5392-40be-bbad-9a4f224b77ee';
delete from bundles_db where id = '7b70193d-5392-40be-bbad-9a4f224b77ee' and truck_id = 'test-truck';
delete from event_item_stock where truck_id = 'test-truck' and event_id = '7f1b25c0-d0f4-4412-a29d-5d5f04a436d5' and item_name = 'Mozzarella fritta';
```
The four cancelled Fritta orders are left in place: test orders are not deleted. Code: every change is uncommitted, so `git diff` shows it all.

---

## 13. Files

- **Code:** `lib/deal-slots.ts`, `lib/deal-slots-resolve.ts`, `app/api/menu/[truckId]/route.ts`, `app/api/manage/route.ts`, `components/manage/DealSlotsEditor.tsx`, `app/(app)/manage/[token]/page.tsx`, `components/dashboard/DealsModal.tsx`, `lib/email.ts`, `lib/delivery/geo.ts`.
- **Messages:** `messages/*.json` and their split namespaces (5 new keys, 1 changed).
- **Harnesses:**
  - new: `scripts/delivery-6.cjs`, `scripts/_delivery-6-live.cjs`, `scripts/delivery-6-screens.cjs`;
  - edited: `scripts/deals-1.cjs`, `scripts/deals-1-screens.cjs`, `scripts/_messages-parity-1e.cjs`, `scripts/france-receipts-1.cjs`, `scripts/harnesses.json`.
- **Proof:** `docs/delivery-6/`. Images are git-ignored.

## 14. Open
1. **Restart the dev server** (and clear `.next/dev` if needed). Then the button shows on the real page, and delivery-5-screens and _delivery-5-live can run unpatched.
2. Safari autofill (from delivery-5) is still unconfirmed.
3. The delivery-5 harnesses are still not in `harnesses.json`.
