# forecast-0: what forecasting and a per-market prep summary need, what exists, and the gaps (29 Nov 2026, read-only)

**What was done:** I read the code (branch batch-2 at `3b6f8644`), the manual (V16.43) and the live database. Everything was read-only.
- Nothing was written, changed, pushed or deployed. No .env file was opened.
- Every figure below is a count. There is no customer data in this report.
- The only trading truck with any history is Pizzeria Gusto. I counted its data and ran nothing else against it.

## 1 · Summary

- **Both features can be built with plain arithmetic on data that already exists.**
  - Every order has a market (`event_id`). 0 orders are without one.
  - Every order line has a quantity, and almost every order has a collection slot (854 of Gusto's 856).
  - The order time and the market's start time are both stored, so the pre-order pace can be rebuilt for any past market.
- **No field marks an order as a pre-order or a walk-up.** `source` says who keyed the order in, not when:
  - 163 of Gusto's 427 orders keyed in by the truck were placed **before** the market started, up to 75 hours before (phone or message orders);
  - 210 of its 429 online orders were placed **after** the start (customers at the market).
  - **The rule has to be time-based:** an order placed before the market's start is a pre-order; one placed at or after the start is a walk-up. `source` stays as a second split (online / taken by the truck).
- **Order lines hold dish and option names, not ids.**
  - Renaming a dish splits its history. Gusto has 3 old names (24 units) no longer on its menu; test-kitchen has 27.
  - 11 option names appear in two or more groups within the same truck, so an option name can't always be traced back to one option.
- **Sold-out times are recorded nowhere.**
  - The per-market stock tables have no updated-at column.
  - Nothing logs a toggle or stock reaching its limit.
  - A walk-up that uses up the stock doesn't even mark the dish sold out (only online orders run that step).
- **Enough history to test the forecast exists only for Gusto:**
  - 44 past markets with orders, 32 of them with 10 or more;
  - Fridays 16, Tuesdays 12, Wednesdays 9;
  - **at most 4 markets at any one place.**

  "Same weekday" and "all markets" can be tested on it; "same place" is too thin. A test on Gusto's own history needs your OK (§6). Otherwise it uses made-up history.
- **🔴 Urgent, so history builds up before any screen exists:** a database-only log of the following. Details in §9.
  - sold-out, stock-limit and pause changes;
  - dish and option renames and deletions.

  It goes live without a deploy (the database is shared), and only after its rollback proof (§9).

## 2 · Orders (question 1)

### 2.1 Pre-orders and walk-ups

- **The columns:**
  - `orders.source`: `web` (the customer's order page), `manual` (keyed in by the truck, including offline replays) or `whatsapp`.
  - `placed_at`: the moment of sale, set by the device for walk-ups.
  - `created_at`.
  - The market's start: `truck_events.event_date` + `start_time`, in the truck's time zone. Use `lib/event-window.ts` `eventTimeInstant`, which handles markets that run past midnight.
- **`source` only became reliable on 18 Aug 2026.** Before that, every row read `web` whatever created it. Gusto has 192 orders from before that date marked `web` with no email.
  - Reports still uses `customer_email IS NULL` to mean "placed by truck" (manual §19).
  - The rule for history is: `source = 'manual'`, or (before 18 Aug and no email).
- **Placed time:** use `placed_at`, falling back to `created_at`.
  - `placed_at` is missing on 1,534 older online orders. For online orders `created_at` is the placing time, so the fallback is safe.
  - For an offline walk-up, `created_at` is when it synced, so `placed_at` comes first.
- **Gusto's split, by time:** 382 of 856 orders (45%) were placed before the start.
  - Online: 14 were placed more than a day before, 141 between a day and 3 hours before, 64 in the last 3 hours, and 210 after the start.
  - Keyed in by the truck: 5 more than a day before, 92 between a day and 3 hours before, 66 in the last 3 hours, and 264 after the start.

### 2.2 How a line is stored (`orders.items`, `orders.deals`, both jsonb)

- **An item line** is `{ name, quantity, unit_price, modifiers?: [{ name, price }], source?: 'direct'|'upsell', cartKey?, specialInstructions? }`.
  - `quantity` is sometimes a string; the existing code uses `parseInt(…) || 1`.
  - Same dish with the same options = one line with a quantity.
  - **There is no item id, category or option id.**
- **Never group by `cartKey`.** It holds older lines' free-text notes (`Name::Option|Option::note:…`).
- **Notes:** since france-notes-1, line notes are kept in `orders.line_notes` and merged back with `lib/line-notes.ts` `withLineNotes`. Totals don't need the notes, but the prep summary does if it shows them.
- **A deal (formule)** is one entry per deal: `{ name, price, slots: { <category>: <dish name> }, slotModifiers: { <category>: [{ name, price }] }, slotNotes? }`.
  - It has no quantity; two of the same deal are two entries.
  - It has no bundle id; the deal is referenced by name only.
  - **0 live orders have ever had a deal**, so the shape is known from the code (`lib/order-repricing.ts` `PricedDeal`, the submit route's `AppliedDeal`), not from data.
- **Options in use:** 104 orders have options (137 option entries).
- **`extras` and `bundle`** are empty on every order. They are legacy columns.
- **⚠️ Reports' Items and top-items don't count dishes inside deals.** `get_report`'s `itemMap` reads `items` only. The stock counter and the dashboard do count them (`lib/stock-availability.ts` `tallyItemCounts`, `lib/slot-bookings.ts` `normaliseOrderLines`, the dashboard prep list). The forecast must count them.

### 2.3 Which statuses count

The statuses are `pending | confirmed | modified | cooking | ready | collected | cancelled | rejected`.

- **They count for both features:** confirmed, modified, cooking, ready, collected. This is the same set as stock (`getLiveItemCounts` excludes only cancelled and rejected).
- **Pending:** for an upcoming market's prep, count it but show it separately, because it may yet be rejected. In history it no longer appears (Gusto has 0 pending on past markets; any left over count as orders).
- **Payment status doesn't change food counts.**
  - A refunded or refund-due order that was collected was still cooked, so it counts for prep and forecast.
  - It is only left out of money.
- **Unfinished online checkouts** are `order_drafts`, not orders, so they are never counted.

### 2.4 How `event_id` is set for walk-ups

In `app/api/dashboard/action/route.ts`, about lines 1566–1750:
- the market the panel names is used;
- otherwise the truck-local date's single event (left NULL when there are two or more);
- for a market that runs past midnight and is still running, yesterday's event;
- an offline replay for an unapproved market is moved onto the approved market it overlaps.

`orders.van_id` is not set for walk-ups (NULL on about 78% of orders). The market's own `van_id` is the one to use, as Reports does.

### 2.5 What would make totals wrong

| Risk | Today | Handling |
|---|---|---|
| Cancelled / rejected | Left out by status | Leave them out. The cancellation time isn't stored (`updated_at` moves on later writes). This is small: Gusto has about 30. |
| Edited orders | The `edit` action rewrites `items` / `deals` in place and sets `modified`. The before/after record (france-records-1's `action_audit_log`) **isn't deployed** — 0 edit rows live. | Pace history counts the final contents at the original placing time. The error is small; it fixes itself once the audit is deployed. |
| `orders.event_id` ON DELETE SET NULL | Deleting a market in the app only cancels it (`delete_event` sets `status = 'cancelled'`); the cancel flow cancels its orders. A hard delete only comes from scripts or dedupe tools. **0 orders without a market.** | Keep markets to soft deletes. Orders without a market are left out and counted in the response. |
| `orders.van_id` ON DELETE SET NULL | Routing only | Not used. |
| Item rename | Splits history (§4) | Name→id mapping plus the rename log (§9). |
| 1,000 / 10,000 row cap | PostgREST cap; Max rows is now 10,000 | Read in pages, as `get_report` does. |

## 3 · Markets (question 2)

- **Upcoming:**
  - `status` in (`confirmed`, `open`);
  - `event_date` on or after truck-local today, using `upcomingQueryFloor` / `isUpcomingOrRunning` so a market still running past midnight counts;
  - `unconfirmed` markets take no orders, so they are left out.
  - Live now: 2 upcoming markets across all trucks (both Gusto), and **0 have orders**.
- **Past:** `status` in (`confirmed`, `open`, `closed`) and before today. This is the same rule as `get_recent_events`.
  - Live: 157 closed, 9 confirmed but never closed.
  - Cancelled (46) and unconfirmed (34) markets are left out.
  - `opened_at` / `closed_at` are set on 161 / 158 markets. `closed_at` gives the real end for the walk-up window.
- **Start and end times:**
  - 32 markets have no start or end. A forecast needs a start (for the pace), so those are left out of pace history but kept for totals.
  - 1 market runs past midnight.
  - `trucks.timezone` is NULL on every truck; the zone comes from the country (`truckTimeZone`).
- **"Same place": the venue alone isn't reliable enough.**
  - `venue_id` is NULL on 31 of Gusto's 62 past markets. It is set by the scraper bridge (28 high-confidence, 3 low).
  - `truck_place_id` (the truck's own Places) is set on only 5.
  - One `venue_id` carries up to 2 spellings of the venue name.
  - **A place key is needed:** `truck_place_id`, else `venue_id`, else the normalised venue name + postcode.
  - Even then, Gusto has at most 4 markets at one place.
- **Several vans:** each van's market is its own `truck_events` row with its own `van_id`.
  - No truck has two active vans live, and no two approved markets share a truck and date.
  - **A forecast is per market (per van).** A per-place total across vans would add the vans' markets together.
- **Private events and event types:** `is_private` and `event_type_id` (§70, §73) should be kept apart from public markets. A catering job isn't a guide to a Friday market. "Same event type" can be an extra level later.

## 4 · Menu identity (question 3)

- **Dishes:**
  - `menu_items_db.id` stays the same through renames and price changes (`upsert_item` updates in place).
  - Deleting a dish only sets `is_active = false`; 16 dishes are inactive.
  - **But orders store the dish name, so a rename starts a new history line.** Gusto has 3 names (24 units) not on its menu, and 1 name on an inactive dish.
  - There is no unique (truck, name) rule, though no live truck has a duplicate today.
  - The accounts already match names to ids, with active dishes winning a shared name (`get_report`'s `itemIdByName`).
- **Options:**
  - `modifier_options.id` stays the same through renames, but **deleting an option is a hard delete** (and cascades to `event_option_stock`).
  - Orders store only the option name and price, with no group.
  - 11 option names are used in two or more groups within one truck.
- **What breaks history:** a dish or option rename, an option deletion, two groups sharing an option name, and a deal renamed (deals are referenced by name too).
- **Per-market stock has the same weakness.** `event_item_stock` is keyed by `item_name`, so a rename leaves that market's stock row behind. This is a fault that already exists; it is worth fixing at the same time.
- **The lasting fix** is to store `item_id` (and `option_id`, `bundle_id`) on new order lines. That is an order-path change: it needs a deploy and the order-path proof rule. **The cheap fix now** is the rename log in §9, which lets old names be mapped to the id.

## 5 · Sold out (question 4)

**Nothing records when something sold out.**

| What | Where it is stored | Who writes it | Time recorded? |
|---|---|---|---|
| Dish sold out at a market | `event_item_stock.available` | Dashboard toggle (`set_item_availability`, `set_stock`); **automatically** by `enforceStockLimits` when the count reaches the limit — but only after an **online** order (`orders/submit`, `promote-draft`), not after a walk-up | No (`created_at` only, no updated-at) |
| Dish stock limit at a market | `event_item_stock.stock_count`, else `menu_items_db.default_stock` | `set_stock`; Menu | No history |
| Category closed / limit | `event_category_stock.available` / `stock_count`, else `menu_categories.default_stock` | `set_category_available`, `set_category_stock` | No |
| Option sold out / limit | `event_option_stock` (0 rows live), else `modifier_options.available` / `stock_count` | `set_modifier_option_available` / `_stock` | No. An option that reaches its limit is worked out live and never written down |

- **Live:** 119 dish stock rows (76 marked sold out) and 37 category rows (1 closed), none with a time.
- **Until something is logged,** the best guess is the time of that dish's last order at a market where it ended up sold out, marked as a guess.

**The least change: database triggers, with no code change and no deploy.**
- **On the three per-market stock tables:** after insert or update, write a row to a new log table when `available` or `stock_count` changes. The row holds:
  - the truck, market, kind (dish / category / option) and reference;
  - the old and new values;
  - the time.
- **On the four default columns,** the same: `menu_items_db.default_stock`, `menu_categories.default_stock`, `modifier_options.available` and `modifier_options.stock_count`.

Why this is the least change:
- **It catches every writer**: the toggles, the automatic step and any future path.
- **With the limit's history logged,** the moment a dish ran out through walk-ups can be worked out from the order times.
- **A toggle can't be told apart from the automatic step inside a trigger.** Afterwards it can: if the count had reached the limit at that moment, it was the automatic step. A code marker could be added later, with a deploy.

## 6 · Pre-order pace and history (questions 5 and 6)

### 6.1 Pace

- **It can be rebuilt for any past market:** for every order, the placed time minus the market's start. This counts orders still active today.
- **Two errors, both small:**
  - an order cancelled later is missing from the "N hours before" count;
  - an edited order counts its final contents.
- **The rules that shape the pace:**
  - **The window opens with `trucks.preorder_open_rule`**: `on_confirm` (every truck today), `day_of`, or `1d`–`7d`.
  - With `on_confirm`, the window opens when the market is confirmed (`truck_events.confirmed_at`). Gusto's median is 3.3 days between confirming and the start.
  - A market confirmed late has a short pace curve. **Compare at the same hours before the start, and only against markets that were open for orders by then.**
- **The deadline:** today it is a rule on the truck, either hours before the start or a time on the market day (`trucks.preorder_deadline_*`).
  - It applies to dishes marked `preorder_enabled`. `lib/preorder.ts` is the one place it is worked out.
  - Gusto has a 12:00 daily cut-off set but `preorders_enabled = false`.
  - **Open item 45** (a date and time per market) would add a column on `truck_events`. The forecast must read the deadline for each market, because after it the pre-order curve stops for the dishes it applies to.
- **⚠️ Two meanings of "pre-order":** in the code, "pre-order" means that per-dish deadline feature (`advance_preordering`, `preorders_enabled`). In this report it means any order placed before the start. The route and its fields should use a clear word, e.g. `ahead` / `atMarket`.

### 6.2 History available (counts)

Past markets (confirmed / open / closed) with at least one active order:

| Truck | Kind | Past markets | With orders | With ≥10 | Active orders (online / truck) | Per market (mean / max) | Dates |
|---|---|---|---|---|---|---|---|
| pizzeria-gusto | **trading** | 62 | 44 | 32 | 853 (426 / 427) | 19.4 / 43 | 17 Jun – 20 Nov 2026 |
| test-truck-3-2 | load test | 42 | 28 | 28 | 1,796 (1,792 / 4) | 64.1 / 67 | 21 Aug – 22 Nov |
| test-kitchen (`test-truck`) | test | 50 | 25 | 12 | 354 (258 / 96) | 14.2 / 46 | 12 Jun – 16 Nov |
| test-kitchen-us | test | 2 | 1 | 0 | 4 | 4 | Oct |
| real-thai-food | demo | 4 | 1 | 0 | 1 | 1 | Jul–Aug |

- **Gusto by weekday (markets with orders):** Fri 16, Tue 12, Wed 9, Mon 4, Sat 2, Thu 1.
- **Gusto by place:** 21 venue names with orders, **at most 4 markets each.**
- **The test trucks aren't usable as history.**
  - test-truck-3-2's orders were all placed in advance by a script, at no venue.
  - test-kitchen's are hand tests.

**Back-test:**
- **What Gusto's history supports:** the "same weekday" and "all markets" levels (12–16 Friday and Tuesday markets), but not "same place".
- **The limit:** this prompt's rule allows counts only on a live truck, so the back-test here **uses made-up history**:
  - pure tests on fixture files (no database);
  - plus one rolled-back proof on test-kitchen for the read path.
- **Decision for Dominic:** may a later step run a read-only, aggregate-only back-test on Gusto's own history? It would report only error figures per level, no orders or names. Without it, the method is only checked on invented data.

## 7 · Existing pieces to reuse (question 7)

| Piece | Where | Reuse for | Watch |
|---|---|---|---|
| `normaliseOrderLines`, `tallyItemCounts` | `lib/slot-bookings.ts`, `lib/stock-availability.ts` | Line expansion including deal dishes | Both drop options; **extend one shared helper**, don't add a fifth copy |
| Dashboard "Prep needed now / Coming up" | `app/(app)/dashboard/[token]/page.tsx` ~4660–4930 | Grouping (dish + options, deal dishes with their options, notes); statuses pending / confirmed / modified | **Client-only, active market only, written inline.** A server prep summary would copy it — move the grouping into a pure helper both use |
| `getLiveItemCounts` | `lib/stock-availability.ts` | Per-market counts, the same status rule as stock | Names only |
| `get_report` / `get_recent_events` | `app/api/manage/route.ts` 3131 / 3394 (route actions, **not database functions**) | Paged order reads, the staff gate, event labels, name→id match | `get_recent_events` = last 30 days, ≤ today, at most 20 — no future markets |
| `lib/event-window.ts`, `truckTimeZone`, `instantOfLocal` | lib | Market start instants, upcoming / running, past midnight | — |
| `lib/preorder.ts` | lib | Window open date, deadline per market | — |
| `lib/line-notes.ts` `withLineNotes` | lib | Notes in the prep summary | Notes are customer text: owner / manager only |
| `buildItemCatMap` | `lib/slot-bookings.ts` | Dish → category | By name |
| `gateFeature`, `resolveTruckAccess`, the staff check | manage route | Owner / manager only, the plan key | — |
| `menu_item_costs` | DB (0 rows) | Later: expected food cost | Owners and managers only, already the rule |
| `event_weather` | DB (0 rows) | Not now (plain arithmetic, no outside data) | — |

## 8 · Proposed backend (question 8), no screens

### 8.1 Shape

- **Database functions or views: I recommend none for the computing.**
  - The line expansion already lives in TypeScript, three times. A SQL copy would be one more to keep in line (the DRY rule, §3).
  - The data is small: Gusto has 856 orders in total, which paged reads handle.
  - Pure functions are what "tests on made-up data" needs.
  - The alternative is one set-returning SQL function `market_lines(p_truck, p_from, p_to)` that returns lines grouped up (under the row cap). It is faster, but it is a second expansion rule. I'd only choose it if response time becomes a problem.
- **The database only gets the recording log (§9)**, plus later an index on `orders (truck_id, event_id)` if reads slow down.
- **Code, in a new `lib/forecast/` folder:**
  - `lines.ts`: **one** expansion of an order into lines `{ dishName, dishId?, qty, options[], dealName?, slot }`. `normaliseOrderLines` / `tallyItemCounts` / the dashboard can move onto it later.
  - `markets.ts`: the place key, the upcoming and past markets, start instants.
  - `prep.ts`: the prep summary. For each upcoming market:
    - for each slot, per dish, the count with each option combination;
    - each dish's total and each option's total;
    - pending kept separate;
    - deal dishes counted with their slot's options;
    - and orders without a slot (ASAP).
  - `forecast.ts`: pure arithmetic (§8.2).
  - `history.ts`: the paged read of past markets' lines with placed times.
- **One Manage data route:** a manage-route action `get_market_outlook { eventIds?, days? }` that returns `{ markets: [{ event, prep, forecast }] }`.
  - It is behind `resolveTruckAccess` and refused for staff, the same as costs.
  - Its refusals are `errorsManage` codes.
- **Plan key: `forecasting`** in `lib/features.ts`.
  - **⚠️ A feature with no `plan_features` row is ON for every plan.** Leaving it off until the tier is decided needs `plan_features` rows set to false, and those are core-table rows, so you decide. Until a screen exists, being on exposes nothing new.
  - Also check whether `lib/feature-table.ts` or a harness expects every feature to appear in the pricing table.
- **Worked out on request; nothing stored.** The one reason to store anything later is to keep each forecast shown, so its accuracy can be measured. That is for when screens exist.

### 8.2 The forecast arithmetic (per market M, at H hours before its start)

1. **Comparison markets:** the truck's past public markets with a start time and at least one order, at most the 8 most recent.
   - **First** the same place (if there are ≥ 3), **then** the same weekday (≥ 3), **then** all.
   - With fewer than 3, the forecast is pre-orders only, marked "not enough history".
   - The level used is always returned.
2. **For each comparison market r:**
   - **its final total** Tᵣ: all units, and per dish;
   - **its pre-orders at the same lead** Pᵣ(H): units placed before startᵣ − H, counted only if r was open for orders by then.
3. **Estimate from pace:** Eᵣ = P_M(H) × Tᵣ / Pᵣ(H), when Pᵣ(H) ≥ 3. Otherwise Eᵣ = Tᵣ.
   - **Blend with the usual total** by how much usually arrives by H: w = median(Pᵣ(H) / Tᵣ), and E = w × median(Eᵣ) + (1 − w) × median(Tᵣ).
   - **The range** is the low and high of the middle of the Eᵣ (20th–80th percentile; with 3–5 markets, the second lowest and second highest).
4. **Per dish:** share = the dish's units ÷ all units over r (with renamed dishes joined by id). The dish's expected count is max(its own pre-orders, E × share), and the same for low and high. Options work the same way inside each dish.
5. **Sold-out correction** (once times exist): when a dish sold out at a comparison market, its total is raised by (trading minutes ÷ minutes until it sold out), at most × 2, and marked. Before the log exists, use the "last order" guess, marked.
6. **The answer carries** the pre-orders now, the expected total, low and high, the level, the markets used (counts and dates only), and the warnings: names not matched, sold-out guesses, a deadline passed.

### 8.3 Steps (each one prompt)

| # | Step | Needs from Dominic |
|---|---|---|
| **0 🔴** | **The recording log (§9):** one migration with a log table and triggers; the rollback-proof pre-flight on test-kitchen, then the check after | Approval to run a migration that adds triggers to live tables (database only, no deploy) |
| 1 | `lib/forecast/lines.ts` + `markets.ts` (expansion, place key, start instants, pre-order / walk-up rule) with pure tests on made-up orders (items, options, deals, quantities as strings, notes, past midnight, legacy `source`) | Confirm the time-based rule (§2.1) and the 18 Aug fallback |
| 2 | `prep.ts`: the prep summary per upcoming market and slot; tests | Pending shown separately (yes / no); show notes or only count them |
| 3 | `history.ts` + `forecast.ts`: the arithmetic of §8.2; tests on a made-up 20-market history (place, weekday, late confirm, a sold-out dish, a renamed dish) | The levels and minimums (3 markets, last 8, × 2 cap); private events left out |
| 4 | The `get_market_outlook` action + the `forecasting` key; staff refused; one rolled-back proof on test-kitchen (seed made-up markets and orders in one transaction, read, ROLLBACK, counts unchanged) | Tier rows for `forecasting` (or leave it on until screens exist); whether the prep summary sits behind the key or stays free |
| 5 | Back-test harness: error per level on the made-up history; optionally on Gusto, read-only, error figures only | **Decision:** allow the Gusto read-only back-test |
| 6 (later) | Store `item_id` / `option_id` / `bundle_id` on new order lines (order path, needs a deploy, proved live and rolled back) | Approval: an order-path change |

Steps 1–5 are code. They wait for the next batched deploy, apart from what runs locally.

## 9 · What to record from now on (question 9)

🔴 **URGENT. Every week without these is history that can't be rebuilt later.** All of it is database-only, so it goes live without a deploy, after a rollback proof. A trigger must never make its table's write fail: it needs its own exception block, and on an error it logs a WARNING and does nothing.

1. 🔴 **Sold-out and stock-limit changes:** `available` / `stock_count` on `event_item_stock`, `event_category_stock` and `event_option_stock`, and the four default columns (§5). For each change: old → new, the time, the truck, the market and the reference.
2. 🔴 **Dish and option renames and deletions:**
   - `menu_items_db.name` changes (id, old, new, time);
   - `modifier_options` name changes and deletions (id, group, name, time);
   - `bundles_db.name` changes.

   These join old order lines to the lasting id.
3. 🔴 **Pauses:** `paused_until` / `online_paused_until` on `truck_events` and `truck_vans` are overwritten in place. A paused market undercounts demand the same way a sold-out dish does.

**These come with the next deploy, nothing to build:** france-records-1's `action_audit_log` entries for edits and cancellations (0 rows live). They give the cancel time and the contents before an edit, which closes the two pace errors in §6.1.

**Not urgent:** `confirmed_at` and `closed_at` are already stored. The order times are already stored.

## 10 · Flags

- **Nothing in the prompt arrived garbled, and no instructions contradict each other.**
- **"Pre-order" means two different things** (§6.1). This is a naming point for the route, not a contradiction.
- **The prompt calls `get_report` and `get_recent_events` database functions.** They are actions in `app/api/manage/route.ts`; the database has no report functions.
- **I found two faults that already exist; I didn't fix them (read-only):**
  - Reports' Items view leaves out dishes inside deals (no live order has a deal yet);
  - `event_item_stock` is keyed by dish name, so a rename leaves that market's stock row behind.
- **Walk-ups don't mark a dish sold out** when they use up its stock; only online orders do (`enforceStockLimits`). The order guard still blocks at the limit. This is noted for the forecast, not changed.
- **I didn't open the manual's §5, §8 and §30 in full.** The answers here come from the code and the live database, which are the authority. §15 and §19 were checked where they bear on this.
- No writes, no code changes, no push, no deploy, no .env file opened. No customer data is in this report.
