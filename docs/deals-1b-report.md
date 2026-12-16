# deals-1b: existing deals converted, every deal checked, delivery "!"

**Date:** 16 December 2026. **Branch:** batch-2, single localhost. **Baseline:** HEAD 4318e30b (my migration commit). delivery-2 later committed its own migration (6023578c, a migration file only), so 4318e30b is the code baseline.

**Status: done.**
- **Migration 20261171** is committed on its own (4318e30b) and applied. 8 slots on 4 deals were converted, and the self-check passed.
- **One code path for every deal** (step 2). This code is not committed and not deployed.
- **The "!" is in place** (step 3).
- **Step 4 is done:**
  - the deals-1 named-undo chain;
  - till-pack-5-6 H6/H7;
  - four further named re-pins, each with its difference named.
- **Every check run is in §6.** Every difference from HEAD that remains is delivery's: delivery-1's uncommitted work and delivery-2, which another session is building in the same tree right now.

The first pass stopped at step 0 on App Tester's "Dough Balls + Drink". Dominic chose **A** (convert it to point at the deleted category), confirmed that Le Roi du Churrasco's three slot-less deals stay as they are, and accepted the 16 test-truck deal orders.

**Correction to the stop report:** it said "12 rows". bundles_db holds **11 deals**, the 11 rows its table listed.

**Brief:** nothing arrived garbled, and no instruction contradicted another.

---

## 1. Step 0: what the data held (11 deals)

| Truck | Deal | Used slots | Before | After 20261171 |
|---|---|---|---|---|
| LE ROI DU CHURRASCO | MENU DU ROI, MENU DU PRINCE, MENU DU ROI (2) | none | — | untouched (Dominic: leave as they are) |
| Pizza Kitchen (test-truck) | Family Deal, Italian Job, Party Job, Share for Two | 3–4 each | choices set (deals-1 test deals) | untouched |
| Pizza Kitchen (test-truck) | **Old Style Duo** | pizza, drinks | choices NULL | Pizza `0662c2a3…`, Drinks `cb2845fd…` |
| App Tester (test-truck-3-2) | **Dough Balls + Drink** | dough-balls, drinks | choices NULL | Dough Balls `6528c82e…` (**deleted**, decision A), Drinks `745a08f9…` |
| App Tester | **Pizza + Dessert** | pizza, desserts | choices NULL | `68b4ff77…`, `4cd10cad…` |
| App Tester | **Pizza + Drink** | pizza, drinks | choices NULL | `68b4ff77…`, `745a08f9…` |

- Pizzeria Gusto and Pizza Pasta Mondo On Tour have no deals. Nothing written names them.
- **Orders with deals:** 16 of 3,228, all of them deals-1's own test orders on test-truck. Dominic accepted them.

## 2. Step 1: migration 20261171

**File:** `supabase/migrations/20261171_deals_1b_convert.sql`. It was committed alone (4318e30b) and applied with `scripts/db-migrate.cjs`, in one transaction.

**Output:** "deals-1b self-check passed: 11 deals, 8 slots converted on 4 deals" / "applied — one transaction, no error".

**What it does:** every used slot with NULL choices gets `[{"category_id": <the same truck's category whose slug = slot_N_category>}]`. It leaves these untouched:
- slot_N_category, which the deployed code reads, so the deployed code keeps working;
- slot_N_qty;
- choices that were already set.

**Self-check.** Any surprise rolls the whole transaction back.
- **(a)** The row count is unchanged.
- **(b)** No used slot is left with NULL choices.
- **(c)** Every choice names a live category of the deal's own truck. The one exception is bundle `d0000001-0000-4000-8000-00000000a002` with category `6528c82e-bc10-4ce1-a08d-508803aee053` (Dough Balls + Drink → Dough Balls). That reference must also be exactly as expected.
- **(d)** Every converted slot holds one choice, whose slug equals its slot_N_category.
- **(e)** slot_N_category, slot_N_qty and truck_id are unchanged.
- **(f)** Exactly 8 slots changed, on exactly these four ids: `9545e6d6-a30a-402a-b03c-11a8ad87143d`, `d0000001-…a001`, `…a002`, `…a003`.
- **(g)** Before writing: no slug matches two categories.

**Read-only check afterwards:** all 11 deals present, 0 used slots unconverted, each converted slot as in §1.

**What customers see now:**
- **Deployed code:** unchanged, because it reads only slot_N_category.
- **This branch:**
  - Dough Balls + Drink is hidden from App Tester's customers, and Manage shows the usual stock warning naming "Dough Balls".
  - Before this change the deal was shown, but nobody could complete it.

## 3. Step 2: one code path for every deal

| File | Change |
|---|---|
| lib/deal-slots.ts | `isNewStyleDeal` removed. `UiSlot` is `{index, qty, choices}`; `uiSlotsOf` uses `deal_slots` when it is sent. `itemMatchesChoices` matches by **id** when both sides have one, else by exact name. Sub-categories match by id. |
| lib/deal-slots-resolve.ts | `resolveDealSlots`, one rule for every deal: (1) NULL choices → `[{the category slot_N_category names}]`, by slug, then by name; (2) choices set, but the slug names a *different* category of the truck (a re-point by the deployed editor) → that category; (3) a stale slug (renamed category) → the choices; (4) an inactive or missing category → "gone", so the deal hides with the stock warning. `checkDealPicks` checks **every** deal. A deal name it doesn't know is left to repricing, which refuses it on submit and asks the operator on the dashboard. |
| app/api/menu/[truckId]/route.ts | One stock filter for every deal. Every deal carries `deal_slots`, and every item carries `category_id`. |
| app/api/manage/route.ts | GET: one stock check for every deal; categories and sub-categories are read only when the truck has a deal. New `deal_gone_names` (id → name of deleted categories and sub-categories a deal still points at). `upsert_bundle` keeps a choice only if it is this truck's live category, **or a deleted one this deal already holds**, so saving a name or price never quietly changes slots. With no choices sent, the stored choices stay. |
| app/api/orders/submit/route.ts, app/api/dashboard/action/route.ts | Comments only. The pick check (submit, manual order, edit) now covers legacy deals because the library changed. It still fails closed. |
| components/dashboard/DealsModal.tsx | Legacy branches removed (`getBundleSlotCats`, `isNew`, legacy chips and prefill). There is one `prefill`, and it always works by ids. |
| components/manage/DealSlotsEditor.tsx | `draftFromBundle` mirrors the re-point rule. A deleted choice is listed first as a ticked, struck-through row; unticking it removes it. The editor always saves choices. |
| app/(app)/manage/[token]/page.tsx | Always uses the draft path. Badges name deleted choices. Save always sends `draftToFields(slotDraft)`. |
| app/(app)/trucks/[slug]/order/page.tsx, components/dashboard/types.ts | `maxDealsApplicable` goes only through `uiSlotsOf`. MenuItem carries `category_id`. |

**Old orders** (positional keys "0", "1") display exactly as before. Checked in deals-1.cjs and on the dashboard screen (§6).

## 4. Step 3: the delivery "!"

- `messages/en-GB.json` `delivery.onItsWayLine` now reads **"Your order is on its way!"**.
- `scripts/split-messages.cjs` rewrote `ns/en-GB/delivery.json`; `--check` passes (126 namespaces).
- en-US has no copy of the key, so it falls back to en-GB.
- The expectations in delivery-1.cjs and delivery-1b-screens.cjs (c13, b12) were updated to match.
- **c13 shows the line with "!"** (`docs/delivery-1b/c13-confirmation-out-for-delivery.png`).

## 5. Step 4: the chain and the re-pins

**The named-undo chain**
- **`scripts/_named-deals-1.cjs` (new)** chains in front of `_named-delivery-1.cjs`, so the order newest first is deals-1 → delivery-1 → delivery-1b.
  - `undoCode` replays `scripts/fixtures/deals-1-edits.json`:
    - lib/email.ts 5 pairs;
    - lib/printing/ticket.ts 2;
    - OrderCard 4;
    - action route 3;
    - submit 2;
    - menu route 4;
    - manage route 6;
    - types 2;
    - DealsModal 28;
    - namespaces 1.
  - It also exports `patchesAsBefore` (the two pick-check guards as `if (false)`), `WORKING_FILES` and `dealsTabProp`.
  - It is registered in `scripts/harnesses.json` shared_modules.
- **The four big shared pages** (order page, AddOrderPanel, dashboard page, manage page) have deals hunks interleaved with delivery's, so they are not in the fixture. They are named through `WORKING_FILES` instead.
- **Verified at the end of the run:**
  - the chain undoes every deals-1 hunk;
  - in lib/email.ts, DealsModal and namespaces, the result equals HEAD;
  - in the other files, only delivery hunks remain.
- **One pair narrowed today.** delivery-2 inserted imports between OrderCard's catalogue import and deals-1's import, so that pair is now the single `groupDealPicks` import line.

**Chain hooks.** These now call the deals chain where they called delivery-1's:
- `_named-demo-v3-1.cjs`;
- `_dk2-named.cjs` (undoLater);
- `_lp-till-pack-5-6.cjs` (asBefore).

**Re-pins.** The chain can't express these, so each is a named difference:

1. **till-pack-5-6 H6/H7.** The working-file sets add deals-1's `WORKING_FILES` and the locale messages files, the way the H7 list names delivery's.
2. **order-charges.** The frozen submit and action bundles get `dealsBack`: the deals-1 pick checks are switched off in the "before" bundle.
3. **france-notes-1.** Its H bundle gets `patchesAsBefore()`, the same two guards.
4. **language-phase-1d2.** New PRECISE entry `deals-1-deals-tab-prop`: Manage hands DealsTab `subcategories` right after `categories`, and the shell's stub records it. Its own output file `scripts/fixtures/language-phase-1d2-us-changed.txt` gains that name on the US deals line.
5. **`scripts/_lp1d-menu.cjs`** (language-phase-1d and -1d2 fixtures). DealsTab gets `subcategories: []`, as the page always passes. Without it the deals new/edit views errored with "subcategories is not iterable". Code before deals-1 ignores the extra prop.
6. **`scripts/deals-1-screens.cjs`.** The new Old Style Duo chip check reads that deal's own row. It had read the whole page, which includes the Add order menu's own "PIZZA" heading.

## 6. Results

| Check | Result |
|---|---|
| tsc | clean |
| scripts/deals-1.cjs | **85/85** (converted deals, every deal checked, NULL fallback, re-pointed, stale slug, multi-word category by id, Dough Balls gone, migration shape and self-check, wiring, no legacy left) |
| scripts/_deals-1-live.cjs (test-truck) | **47/47**. Includes: Old Style Duo converted, and re-saved without choices it keeps them; the menu payload has deal_slots and category_id; App Tester's Pizza + Drink and Pizza + Dessert carry deal_slots, and Dough Balls + Drink is hidden; Old Tamper is refused on a manual order (Carbonara in the pizza slot) and on submit (an extra pick); nothing stored. |
| scripts/deals-1-screens.cjs | **41/41.** The full run gave 40/1; after the check fix in §5.6, the Add order section re-ran 8/8. Also: "1 Pizza · 1 Drinks" chips on Old Style Duo; old positional order card as before; nothing written. |
| scripts/delivery-1.cjs | 97/102. The "!" check passes. The 5 failures are delivery-2's work in progress: origin postcode, the form order, and the 1c policy/legal.ts checks after delivery-2 moved PRIVACY_UPDATED/TERMS_VERSION to 16 Dec. |
| scripts/delivery-1b-screens.cjs (customer, incl. c13) | **15/15** |
| scripts/_delivery-1-live.cjs | **Could not complete.** The dev server's `/api/dashboard/action` answers 500 for every request: Turbopack has a stale module (`lib/delivery/geo.ts … module factory is not available`) since another session edited that file at 07:45. Touching the files did not recover it; it needs a dev-server restart, which I may not do. The set-up ran (see below); sections 1 and 3 failed on the 500, and it stopped at section 3. |
| split-messages --check | OK (126 namespaces) |
| translation (deals keys) | every deals key is in every base language; overlay locales fall back as designed |
| messages-parity | 43 failed, same as HEAD |
| ui-literals | 2 new files with inline text (MenuPageCards, TestimonialNew), same as HEAD, not deals |

**What `_delivery-1-live.cjs` wrote, through the app's own code, test-truck only:**
- test-truck's seven delivery columns, to the values it always sets;
- a new confirmed event "delivery-1 test" today 06:00–10:45 at CO9 4PT.

No order was placed: every order call hit the 500.

### Pinned / legal harnesses vs HEAD (4318e30b, as a git worktree)

| Harness | HEAD | Now | Cause of any difference |
|---|---|---|---|
| till-pack-5-6 | 61/3 | 61/3 earlier today; **57/7** at the end | G2/G3/G4/G6: delivery-2 moved the privacy "Last updated" and TERMS_VERSION to 16 Dec (lib/legal.ts at 08:09) |
| france-notes-1 | 38/6 | 38/6 earlier; **37/7** at the end | "the job reads line_notes … privacy text not touched": delivery-2's lib/order-retention.ts and policy edits |
| france-receipts-1 | 34/19 | 34/19 | — |
| printing-escpos-identity | 2 FAILED | 2 FAILED | — |
| audit-fixes | 9 reds | 9 reds | — |
| money-sweep-parity | build error | build error | — |
| order-charges | 281/7 | 273/15 | 8 extra, all delivery: `delivery_fee_minor` in the rpc writes, v2 snapshot columns |
| france-vat-1 | 50/11 | 48/13 | delivery: `editDeliveryMinor` in chargesForEdit (action route, dashboard page) |
| costs-accounts-1 | 76/2 | crashes | `_lp-till-pack-2` reverse patch fails on the action route; after the deals chain every remaining hunk is delivery's |
| language-phase-1d2 | 432/1465 | 428/1469 (was 427/1470 before §5.4) | 4: manage GET `countrySettings.deliveryAvailable` / `distanceUnit` (delivery) |
| language-phase-1d | 195/431 | 195/431 | — (deals render errors gone after §5.5) |
| messages-parity | 43 failed | 43 failed | — |

### The 65-harness sweep (HEAD vs now)

**53 are identical.** The other 12, all delivery's:

| Harness | HEAD | Now | Cause (delivery) |
|---|---|---|---|
| delivery-1 | missing at HEAD | 97/102 | its own work in progress (above) |
| event-types | 199/113 | 197/115 | dashboard page lines (scheduleOnItsWayEmail, windowAck) |
| language-phase-1a | — | +1 failure | NAMESPACES.order is missing `delivery` |
| world-countries-1 | 165/13 | 158/20 | base languages lack the new `delivery.*` / `errors*.delivery_*` keys (ja-JP: 196 missing against en-GB, all delivery or older comparison keys; no deals key) |
| paperwork-1 | 111/4 | 110/5 | same translation structure check |
| messages-keys-used | 61/0 | 2/59 | 117 missing keys, all `delivery.*` |
| schedule-graphics-places | 2 failed | crashes at W49 | the Settings section list gained `{ id: 'delivery' }` between order-settings and truck-settings |
| tidy-2 | 44/0 | 43/1 | lib/order-charges.ts (the GBP charges engine) |
| order-charges, france-vat-1, costs-accounts-1, language-phase-1d2 | see above | | |

## 7. Open items

1. **The dev server needs a restart** before `_delivery-1-live.cjs` (or any manual order through the dashboard) works on localhost. Its dashboard action route has been 500 since the other session's `lib/delivery/geo.ts` edit. This is not caused by deals-1b, and tsc is clean.
2. **Another session (delivery-2) is editing the shared files** (OrderCard, the action and submit routes, the dashboard and manage pages, lib/legal.ts, messages) while this ran, and committed migration 20261172. The delivery differences in §6 are theirs to name in their own chain. The deals chain was re-checked at the end of this run and still undoes every deals-1 hunk.
3. **Dead code** left in place: `lib/deal-utils.ts` and `getSlotOptions` now have no deals caller. They can be removed in a tidy pass.
4. **Edge case:** the *deployed* editor (before this code) can re-point a slot only by slug. If it re-points to a category that is *already* the first choice, nothing changes. If it picks one already among the later choices, the resolver reads the slug's category alone (rule 2), which narrows the slot to it. This is rare, and it ends once this code is deployed.
5. **Le Roi du Churrasco's three deals** have no slots: customers get no choices, and the kitchen sees the deal name only. They are left as Dominic decided.
6. **Dough Balls + Drink** stays hidden on App Tester until its slot 1 is changed in Manage, or the category comes back.
7. **Image check:** the screenshots could not be opened in this session (a tool hook timed out), so the screens are confirmed by their text checks only.

## 8. Notes for the reference manual (not edited)

- **Deals: one rule for every deal (deals-1b, 16 Dec 2026).**
  - Every slot is a list of choices (categories, or sub-categories of one) and a quantity.
  - Every existing deal was converted (migration 20261171).
  - A slot whose choices are empty reads the category its slot_N_category names.
  - A deal pointing at a deleted category or sub-category is hidden from customers, and Manage names the deleted choice (struck through) and shows the stock warning. Saving the deal's name or price keeps that choice; unticking it removes it.
  - The server checks every pick of every deal on the customer page, on a manual order and on an edit, and refuses a wrong one (`deal_pick_invalid`).
  - Old orders with positional picks display as before.
- **Delivery:** out for delivery, the confirmation reads "Your order is on its way!".

## 9. SQL run this session

All read-only (`BEGIN READ ONLY` … `ROLLBACK`) except the migration, which was applied through `scripts/db-migrate.cjs`.

**Step 0 (diagnose):**
```sql
select b.id, b.truck_id, t.name truck_name, b.name, b.is_active, b.slot_1_category s1, b.slot_2_category s2, b.slot_3_category s3, b.slot_4_category s4, b.slot_5_category s5, b.slot_6_category s6, b.slot_1_choices c1, b.slot_2_choices c2, b.slot_3_choices c3, b.slot_4_choices c4, b.slot_5_choices c5, b.slot_6_choices c6, b.slot_1_qty q1,b.slot_2_qty q2,b.slot_3_qty q3,b.slot_4_qty q4,b.slot_5_qty q5,b.slot_6_qty q6 from bundles_db b left join trucks t on t.id=b.truck_id order by b.truck_id, b.name;
-- → ERR column b.is_active does not exist (nothing read)
select column_name from information_schema.columns where table_schema='public' and table_name='bundles_db' order by ordinal_position;
select column_name from information_schema.columns where table_schema='public' and table_name='menu_categories' order by ordinal_position;
select b.id, b.truck_id, t.name truck_name, b.name, b.is_available, b.slot_1_category s1, b.slot_2_category s2, b.slot_3_category s3, b.slot_4_category s4, b.slot_5_category s5, b.slot_6_category s6, b.slot_1_choices c1, b.slot_2_choices c2, b.slot_3_choices c3, b.slot_4_choices c4, b.slot_5_choices c5, b.slot_6_choices c6, array[b.slot_1_qty,b.slot_2_qty,b.slot_3_qty,b.slot_4_qty,b.slot_5_qty,b.slot_6_qty] q from bundles_db b left join trucks t on t.id=b.truck_id order by b.truck_id, b.name;
select b.truck_id, b.name, n, b.cat, (select json_agg(json_build_object('id',c.id,'name',c.name,'active',c.is_active)) from menu_categories c where c.truck_id=b.truck_id and c.slug=b.cat) by_slug, (select json_agg(json_build_object('id',c.id,'name',c.name,'slug',c.slug,'active',c.is_active)) from menu_categories c where c.truck_id=b.truck_id and lower(c.name)=lower(b.cat)) by_name from (select truck_id, name, n, cat from bundles_db, lateral (values (1,slot_1_category),(2,slot_2_category),(3,slot_3_category),(4,slot_4_category),(5,slot_5_category),(6,slot_6_category)) v(n,cat) where nullif(btrim(cat),'') is not null) b order by 1,2,3;
select count(*) n, count(*) filter (where case when jsonb_typeof(deals)='array' then jsonb_array_length(deals) else 0 end > 0) with_deals from orders;
select id, name, slug from trucks where id in ('pizzeria-gusto','pizza-pasta-mondo-on-tour') or name ilike 'Pizzeria Gusto%' or name ilike 'Pizza Pasta Mondo%';
select truck_id, status, count(*) n, min(created_at) first, max(created_at) last, array_agg(distinct d->>'name') deal_names from orders, jsonb_array_elements(case when jsonb_typeof(deals)='array' then deals else '[]'::jsonb end) d group by truck_id, status order by 1,2;
select b.truck_id, b.name, b.description, b.bundle_price, b.original_price, b.created_at, b.apply_to_new_events, (select count(*) from event_deals ed where ed.bundle_id=b.id) event_links from bundles_db b where b.truck_id='le-roi-du-churrasco';
select id, name, plan, is_active from trucks where id in ('le-roi-du-churrasco','test-truck-3-2');
select id, name, slug, is_active, created_at from menu_categories where truck_id='test-truck-3-2' order by sort_order;
```

**Before writing the migration (column types):**
```sql
select table_name, column_name, data_type from information_schema.columns where table_schema='public' and ((table_name='bundles_db' and column_name in ('id','truck_id')) or (table_name='menu_categories' and column_name in ('id','truck_id','is_active')));
```

**The migration (the write)** is the full file `supabase/migrations/20261171_deals_1b_convert.sql`, as committed in 4318e30b. It is a temp-table snapshot, the (g) check, six `update public.bundles_db … set slot_N_choices = jsonb_build_array(jsonb_build_object('category_id', c.id)) … where slot_N_choices is null …`, and the (a)–(f) self-check. It is quoted in full in the chat reply of this run.

**Verify (after applying):**
```sql
select b.truck_id, b.name, v.n, v.cat, v.ch, c.name as category, c.is_active
  from public.bundles_db b
  cross join lateral (values (1, b.slot_1_category, b.slot_1_choices), (2, b.slot_2_category, b.slot_2_choices), (3, b.slot_3_category, b.slot_3_choices),
                             (4, b.slot_4_category, b.slot_4_choices), (5, b.slot_5_category, b.slot_5_choices), (6, b.slot_6_category, b.slot_6_choices)) v(n, cat, ch)
  left join public.menu_categories c on c.id::text = v.ch->0->>'category_id'
  where nullif(btrim(v.cat), '') is not null order by 1, 2, 3;
select count(*) as all_deals,
       count(*) filter (where (nullif(btrim(slot_1_category), '') is not null and slot_1_choices is null) or (nullif(btrim(slot_2_category), '') is not null and slot_2_choices is null)
                           or (nullif(btrim(slot_3_category), '') is not null and slot_3_choices is null) or (nullif(btrim(slot_4_category), '') is not null and slot_4_choices is null)
                           or (nullif(btrim(slot_5_category), '') is not null and slot_5_choices is null) or (nullif(btrim(slot_6_category), '') is not null and slot_6_choices is null)) as unconverted
  from public.bundles_db;
```

**Reads by `scripts/_deals-1-live.cjs`** ($1 = 'test-truck'). Its writes went through the app's own APIs and code, on test-truck only.
```sql
select id, slug, dashboard_token from trucks where id = $1;
select id, name, slug, is_active from menu_categories where truck_id = $1;
select id, stock_count from menu_items_db where truck_id = $1 and name = $2 and is_active;
select * from bundles_db where truck_id = $1 order by sort_order;
select slot_1_choices, slot_2_choices from bundles_db where truck_id = $1 and name = 'Old Style Duo';
select slot_1_qty, slot_2_choices from bundles_db where id = $1;
select id, start_time, end_time, status from truck_events where truck_id = $1 and event_date = $2 and venue_name = 'deals-1 test' and status in ('confirmed','open') order by created_at desc limit 1;
select id, start_time, end_time, status from truck_events where truck_id = $1 and event_date = $2 and venue_name = 'deals-1 test' order by created_at desc limit 1;
select order_key from orders where truck_id = $1 and event_id = $2 and status in ('pending','confirmed','modified','cooking','ready');
select count(*)::int n from orders where truck_id = $1 and event_id = $2 and status in ('pending','confirmed','modified','cooking','ready');
select b.name, ed.active from event_deals ed join bundles_db b on b.id = ed.bundle_id where ed.event_id = $1;
select count(*)::int n from orders where truck_id = $1 and event_id = $2;
select id, order_key, deals, items, total, status, line_notes from orders where order_key = $1;
select count(*)::int n from orders where truck_id = $1 and customer_name like 'Old Tamper%';
select order_key, customer_name, deals from orders where truck_id = $1 and event_id = $2 and customer_name in ('Share Sam','Party Pat','Old Olive') order by created_at desc;
select deals, status from orders where order_key = $1;
select deals from orders where order_key = $1;
select pg_get_functiondef('public.till_sealed_lines'::regproc) d;
select items, deals from orders where order_key = $1;
select id, order_key, customer_name, items, deals, total, notes, line_notes from orders where order_key = $1;
select id, customer_name, items, deals, total from orders where order_key = $1;
select items, deals, line_notes from orders where order_key = $1;
```

**Reads by `scripts/_delivery-1-live.cjs`**, up to where it stopped ($1 = 'test-truck'):
```sql
select id, dashboard_token, country, plan, default_auto_open, default_auto_close from trucks where id = $1;
select delivery_on, delivery_radius_m, delivery_fee_minor, delivery_free_from_minor, delivery_min_order_minor, delivery_mins, delivery_max_per_30 from trucks where id = $1;
select id from truck_events where truck_id = $1 and event_date = $2 and venue_name = 'delivery-1 test' and status in ('confirmed', 'open') order by created_at desc limit 1;
select o.stripe_charges_enabled from trucks t join operators o on o.id = t.operator_id where t.id = $1;
select count(*)::int as n from orders where truck_id = $1 and event_id = $2 and order_type = 'delivery' and (slot is null or delivery_due_at is null) and created_at >= $3;
```

## Undo (only if Dominic asks)

**Data (migration 20261171).** This puts the 8 converted slots back to NULL choices. It is correct only if those four deals have not been edited in Manage since.
```sql
begin;
update public.bundles_db set slot_1_choices = null, slot_2_choices = null
 where id in ('9545e6d6-a30a-402a-b03c-11a8ad87143d','d0000001-0000-4000-8000-00000000a001','d0000001-0000-4000-8000-00000000a002','d0000001-0000-4000-8000-00000000a003');
-- expect 4 rows
commit;
```

**Code:** none of it is committed, so reverting deals-1b means reverting these files' deals-1b hunks:
- lib/deal-slots.ts, lib/deal-slots-resolve.ts;
- app/api/menu/[truckId]/route.ts, app/api/manage/route.ts;
- components/dashboard/DealsModal.tsx, components/manage/DealSlotsEditor.tsx;
- app/(app)/manage/[token]/page.tsx, app/(app)/trucks/[slug]/order/page.tsx, components/dashboard/types.ts;
- the comments in the submit and action routes;
- messages/en-GB.json `delivery.onItsWayLine`, then `node scripts/split-messages.cjs`;
- the harness files in §5.
