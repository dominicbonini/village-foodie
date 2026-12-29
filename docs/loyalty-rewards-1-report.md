# loyalty-rewards-1: free item reward covers categories and items

29 December 2026 · branch `batch-2` · **not pushed, not deployed** · loyalty's global switch is still **off**

## 1. Summary

"A free item" no longer names one dish. The truck ticks menu categories and/or single items, with an optional "Worth up to" cap. The reward is any one item from those.

The same rule (`lib/loyalty/free-item.ts`) decides which item is free in three places: the customer checkout, + Add order and the server.

- **Which item:** the one with the biggest saving. The saving is the item's price, or the cap if that is lower. On a tie, the dearer item wins.
- **What is excluded:** meal-deal lines and hand-priced lines are never free.
- **What stays charged:** extras and toppings.
- **How many:** one free unit per order.

Before choosing, the server works out the free item again from its own event prices, so it never trusts a price the browser sends.

The free unit is still its own `loyalty: true` line. That means the kitchen badge, the printed ticket, Reports › Sales and the accounting summary read it exactly as before.

A reward never stops working. If nothing it covers is left on the menu, it gives money off up to the highest price it covered when earned. Because of that, the menu's "can't delete this dish" block is gone.

Migration **20261195** (additive, guarded) was **run** in an earlier step and checked live.

**Checks:**
- No loyalty check has a new failure. The old failures are unchanged.
- New tests for the picking rule: 61/0.
- New screenshot check: 69/0, at GB 1280 and 390.

**Notes on the brief:**
- No span of the brief arrived garbled.
- No two instructions contradicted each other.
- `docs/stamps-colour-1-report.md` **does not exist**, so it was not read.

## 2. What was built

### Settings (Manage › Settings › Loyalty, `components/manage/LoyaltySettings.tsx`)

- **"Which items count?"** lists every active menu category with a tick box. A ticked category also covers items added to it later.
- **"Choose items ›"** opens a category so single items can be ticked. A part-ticked category shows a dash, `aria-checked="mixed"` and "2 of 6".
- Unticking one item in a fully ticked category turns that category into its other items, each ticked on its own.
- **"Worth up to (optional)"** is a money box with the help line "Empty = any price. Extras and toppings are charged as normal." It is saved as `rewardCapMinor`.
- **"Customers see"** holds the reward words. They are filled in automatically and stay editable. They keep following the ticks until the truck edits them (the same rule as before):
  - With one ticked item, loyalty-2's wording is kept: "Free Margherita".
  - Otherwise the names are joined with "or" in the app's locale ("A free pizza, Carbonara or sides"). Category names are lower-cased, except in German and Luxembourgish. Dish names are kept as written.
  - Words over 80 characters fall back to "A free item".
- **At least one category or item must be ticked.** Until then the page shows "Tick at least one category or item." and the switch is greyed out. The server refuses it too (`reward_menu_item`). Every id must belong to the truck (`menuItemBelongs` now also accepts the truck's category ids).
- A truck with no categories sees "Add dishes to your menu first."

### Data (`lib/loyalty/model.ts`, `store.ts`, `settings.ts`, `panel.ts`)

- **Settings:** `reward_category_ids`, `reward_item_ids` and `reward_cap_minor`.
  - An old single-dish setting (`reward_menu_item_id`) is read as a list of one.
  - A save from the new page clears the old column.
- **When a reward is earned it copies its terms:** categories, items, cap and words, plus `reward_value_minor`, the highest price of any item it covers at that moment.
  - This happens through `loyalty_apply_stamp_4` (the job) and `loyalty_manual_stamp_2` (the panel's "+ Add stamp").
  - The dish name is copied only when exactly one dish is covered.
- **Uses the old loyalty-1/2/3 functions unchanged.** `loyalty_apply_stamp_3` and `loyalty_manual_stamp` are still there, and the live code keeps calling them until this is deployed.

### Which item is free (`lib/loyalty/free-item.ts`, pure; `lib/loyalty/checkout.ts`, server)

- `pickFreeItem(lines, covered, cap)`:
  - Only covered items count, and lines that are excluded or have quantity 0 are skipped.
  - The saving is the item's value, or the cap if lower. The biggest saving wins; on a tie the dearer item; then the line first in the basket.
- **Item value:** the dish's price **at this event** (the server's event price book), plus the options of its **required pick-one groups** ("size"). Every other option is an extra and stays charged.
- **Server, before pricing:** `splitFreeUnit` splits one unit of the chosen line off as its own line, placed last. Quantity 2 becomes 1 + 1.
  - Dishes not in the price book are never free. On the server that includes deal slots, which are not item lines.
  - In the walk-up route, lines priced by hand are excluded.
- **Server, after pricing:** `finishFreeLine` sets the free unit's `unit_price` to its full price minus the saving, and marks it `loyalty: true` with the reward id/ref/words.
  - `loyalty_value` is set to the saving, in major units (as before).
  - `itemsTotal`, `subtotal` and `total` come down by the saving.
  - It is **never a discount**.
- **One ticked item not in the basket:** Use adds it.
  - Customer page: one unit, or the item's options dialog if it has required groups.
  - Server: `withSingleDish`.
- **One reward per order:** unchanged (the claim, and promo codes refused).
- **Nothing it covers left on the menu** (hidden or deleted): `offerFor` turns the reward into **money off** of min(highest copied price, cap). This goes through the existing money-off path, so it is never more than the food.
  - If a loyalty-1-era reward has no copied price, the price of its hidden dishes is used.

### Checkout (`app/(app)/trucks/[slug]/order/page.tsx`)

The row has the same box, sizes and one-line headline as loyalty-3, with three states:

| State | Row | Basket summary |
|---|---|---|
| Ready (a covered item in the basket, or one ticked dish) | "🎁 A free pizza is ready" + **Use it** | — |
| Used | "Free: Pepperoni" + **Undo** (with a cap below the item: "£10.00 off: Pepperoni") | "Pepperoni (loyalty reward)", the price crossed out, then "Free" (or what is left to pay) |
| Nothing counts | "🎁 A free pizza: add one to use it" (no button) | — |

- **Used re-picks** whenever the basket changes. If nothing covered is left, the use is dropped and the row shows "add one".
- **Undo** removes a unit that Use added.
- **The browser sends only `{ use, ref }`.**
- The screenshot check confirms the used row is no taller than the ready row, so the page fits as before.

### Truck side

- **+ Add order** (`components/dashboard/AddOrderPanel.tsx`) uses the same rule and the same states:
  - "🎁 A free pizza ready" + Use it.
  - "✓ Free: Pepperoni" or "✓ £10.00 off: Nduja & Honey", with Undo.
  - "🎁 A free pizza: add one to use it".
  - Under the chosen basket line: LOYALTY, "1 ×", the price crossed out, then "Free" or the amount left.
  - Hand-priced lines are never picked.
- **The walk-up route** (`app/api/dashboard/action/route.ts`):
  - Works the free item out again on the server.
  - Refuses a money-off fallback (`freeItemOnly`), as loyalty-3 refuses money off at the hatch.
- **The Loyalty panel's lookup** (`addOrderLookup`) and the checkout lookup (`/api/orders/loyalty-reward`) both answer `{ type, label, covered, single, capMinor, amountMinor, fallback }`.
- **Kitchen:**
  - The order card keeps its LOYALTY badge and the printed ticket keeps "1x Pepperoni (LOYALTY)" (both screenshotted).
  - A capped free line now shows what is left to pay (e.g. £2.50) instead of £0.00.
- **Sales and accounting:** no change to the code. The free unit is still one `loyalty: true` line whose `loyalty_value` is the value given free. A line that keeps its extras simply carries their price.

### Menu changes

- The delete block (`loyaltyRewardsHolding`, error `loyalty_reward_dish`) is **removed** from `delete_item` and `bulk_delete_items`. Deleting a covered dish is safe because the reward falls back to money off.
- `openRewardsForItem` (service/store) and the `errorsManage.loyalty_reward_dish` words are kept, though nothing calls them now. They can go in a tidy-up.

### Wording

- **16 new strings**, the longest English one 61 characters.
- **Translated into en-GB and all 54 used language bases.** fil-PH, hi-IN, ta-LK, ur-PK and vi-VN were skipped.
- **Regional overrides:**
  - es-AR, es-UY, es-PY: voseo ("agregá", "Marcá").
  - es-MX: "agrega", "platillos".
  - en-US: "Check at least one category or item."
- **Hand-written in every language (7 strings):** add-to-use, which items, choose items, cap label, cap help, need items, no menu.
- **Built from each language's existing words (the other 9), so the terms match:**
  - "Free: {item}" from `order.loyalty.free`. French uses " : " and Japanese/Chinese use "：".
  - "{amount} off: {item}" from `autoMoney`.
  - "{n} of {total}" from `dashboard.loyalty.progress`.
  - "Customers see" from `previewTitle`.
  - The list wording from `autoFree`.
- `messages/ns` was regenerated, and `split-messages --check` passes.

## 3. Decisions I made (please check)

1. **What counts as "the chosen size".** An option is part of the item when its group is **required and pick-one** (`max_choices = 1`, and `is_required` or `min_choices ≥ 1`), for example Size or Base. Every other option is an extra and stays charged.
2. **The "nothing counts" wording.** The brief's example was "🎁 Add {a …} to use your reward". I used **"🎁 {reward words}: add one to use it"** instead.
   - Why: the reward words are free text the truck can edit. Building "Add a pizza" from them would need grammatical case and articles in 54 languages, and would break when a truck edits the words.
   - This form is short in every language.
3. **One ticked item keeps "Free Margherita".** It does not become "A free Margherita", so existing trucks' words stay as they are. Lists use "A free {items}".
4. **The money-off fallback** is min(highest price copied when earned, cap), and never more than the food.
   - **+ Add order refuses it**, as it refuses money-off rewards today.
   - The customer can still use it at the online checkout.
5. **Hidden dishes are covered but not offered.** While at least one covered dish is visible, only visible ones count, since a hidden dish can't be ordered. The fallback starts only when none is visible.
6. **Offline walk-ups.**
   - If a walk-up made offline is replayed and its reward can no longer be used (for example, used meanwhile), the free unit the panel showed is kept. The hint is `{ item, savingMinor }`, never more than the line.
   - The line keeps `loyalty: true` but no reward id, and a warning is logged. The food was already handed over, so the order is never dropped.
   - This matches loyalty-3's offline rule.
7. **Earning with nothing covered.** If a ticked category is empty when a stamp would complete a card, the job copies no reward and skips the truck, as loyalty-2 did for a deleted dish. Settings refuse a save with nothing ticked, but they allow a ticked category that is empty.
8. **Dishes with no category can't be ticked**, because the picker lists dishes under their categories. Live today there are 0 such dishes (checked 29 Dec: 0 of 380 active).

## 4. Migration 20261195 (run)

- File: `supabase/migrations/20261195_loyalty_rewards_1.sql`, committed in 0a6a50e5.
- Run with `npx -y -p pg@8.13.1 node scripts/db-migrate.cjs supabase/migrations/20261195_loyalty_rewards_1.sql --no-revalidate`:

```
db-migrate: …20261195_loyalty_rewards_1.sql · sha256 fed71472a462e189 · committed at 0a6a50e5
notice: loyalty-rewards-1 self-check passed (every row it wrote was rolled back)
applied — one transaction, no error
```

- `--no-revalidate` was used because the migration touches no marketing data, and the 23 Dec outage came from a revalidate stampede.

**What it does:**
- **Settings:** adds `reward_category_ids uuid[] not null default '{}'`, `reward_item_ids uuid[] not null default '{}'` and `reward_cap_minor integer`, with a check of 1–100,000,000.
- **The reward check is replaced with a looser one.** A free item needs a dish, or at least one category, or at least one item. Every row the old check allowed, the new one allows too.
- **Old one-dish rows** are copied into `reward_item_ids`. There were 0 live rows.
- **Rewards:** adds the same three columns with a cap check. The comment on `reward_value_minor` now says "highest price".
- **New functions** `loyalty_apply_stamp_4` and `loyalty_manual_stamp_2`. Each calls the old function and then writes the scope onto the reward it earned.
  - Both are `security invoker` and revoked from public / anon / authenticated.
  - service_role keeps execute through Supabase's default privileges. Checked live: service_role true, anon false, authenticated false (the same as `_3`).
- **A self-check** runs inside a sub-transaction that is always rolled back.

**Checked live afterwards (MCP, read-only):**
- All 6 columns are present.
- Both new functions are present, and the old ones are kept.
- 0 settings rows and 0 rewards.
- `loyalty_enabled` is false.

The deploy needs no further step. The live code still calls the old functions and works with the looser check.

### Undo (only if Dominic asks)

This only works while no row uses the new columns, since the old reward check would refuse a free item with categories and no dish.

```sql
drop function if exists public.loyalty_apply_stamp_4(text, text, text, uuid, text, timestamptz, integer, text, text, uuid, text, integer, integer, text, uuid[], uuid[], integer, timestamptz, timestamptz);
drop function if exists public.loyalty_manual_stamp_2(uuid, text, integer, text, integer, text, text, uuid, text, integer, integer, text, uuid[], uuid[], integer, timestamptz);
alter table public.loyalty_rewards drop constraint if exists loyalty_rewards_cap_chk;
alter table public.loyalty_rewards drop column if exists reward_category_ids, drop column if exists reward_item_ids, drop column if exists reward_cap_minor;
alter table public.truck_loyalty_settings drop constraint if exists truck_loyalty_settings_reward_chk;
alter table public.truck_loyalty_settings add constraint truck_loyalty_settings_reward_chk check (
  (reward_type is null and reward_menu_item_id is null and reward_amount_minor is null)
  or (reward_type = 'free_item' and reward_menu_item_id is not null and reward_amount_minor is null)
  or (reward_type = 'amount_off' and reward_amount_minor between 1 and 100000000 and reward_menu_item_id is null));
alter table public.truck_loyalty_settings drop constraint if exists truck_loyalty_settings_reward_cap_chk;
alter table public.truck_loyalty_settings drop column if exists reward_category_ids, drop column if exists reward_item_ids, drop column if exists reward_cap_minor;
```

## 5. Checks

- Typecheck (`tsc --noEmit`): clean.
- ESLint on every changed file: the same problem counts per file as at HEAD, and the new files are clean.

| Check | Before | After | New failures |
|---|---|---|---|
| loyalty-rewards-1 (new: picking rule and more) | — | **61 / 0** | — |
| loyalty-rewards-1-screens (new, GB 1280 + 390) | — | **69 / 0** | — |
| loyalty-1 | 80 / 1 | 80 / 1 | none. The 1 failure is the old import-list check: `lib/accounting/preview.ts` is not in its list (since accounting-1). |
| loyalty-2 | 121 / 0 | 122 / 0 | none (re-pins) |
| loyalty-2-wallet | 87 / 0 | 87 / 0 | none |
| loyalty-3 | 86 / 0 | 86 / 0 | none (re-pins) |
| loyalty-2-screens | 130 / 0 (loyalty-2) | 130 / 0 | none (re-pins) |
| loyalty-3-screens | 161 / 0 (loyalty-3) | 162 / 0 | none (re-pins) |
| loyalty-3-layout `after` | 55 / 0 | 55 / 0 | none |
| accounting-1 | 153 / 0 | 153 / 0 | none |
| reports-sales-1 | 68 / 0 | 68 / 0 | none |
| messages-parity | 65 failed | 65 failed (the same names) | none |
| messages-split | 4 failed | 4 failed (the same) | none |
| split-messages `--check` | ✓ | ✓ | — |

**Unit tests for the picking rule** (`scripts/loyalty-rewards-1.cjs`), all passing:
- no cap;
- a cap below the dearest item;
- a tie, which goes to the dearer item (and an exact tie to the first in the basket);
- deal and hand-priced lines excluded;
- festival prices;
- sizes (a required pick-one group counts, extras don't);
- quantity 2, which gives one unit;
- one ticked item added by Use;
- the basket changed after Use (re-pick, then "add");
- the menu emptied, which gives money off (with and without a cap);
- the split and finish totals;
- the settings rules, the words on the card, the migration text, and the 16 strings in all 54 bases.

**Re-pins (old checks that pinned the one-dish design), each marked `⚠️ RE-PINNED (loyalty-rewards-1)` in the file:**
- **loyalty-1:**
  - The fake menu rows gained `is_active` (the menu is read active-only).
  - The fake demo truck gained a dish of its own (rewards now read the truck's own menu).
- **loyalty-2:**
  - The earned reward now copies `reward_item_ids [dish]`.
  - Checkout now returns a plan, and the free line is built by `finishFreeLine`.
  - A hidden or deleted dish now gives £9 off instead of a swap.
  - The browser's `dish` is ignored.
  - The intent is now `{ use, ref }`.
  - The delete block has gone.
  - The lookup now answers `covered` / `single`.
- **loyalty-3:** the phone lookup answers `covered`; the plan replaces the free line; the panel lookup answers `covered` / `single`.
- **loyalty-2-screens:** the settings fixture has categories; "Which items count?" and "Customers see"; the used row reads "Free: Margherita".
- **loyalty-3-screens:** the lookup shape is `covered` / `single`; the used row reads "✓ Free: Margherita" and the basket note "Free".
- **`scripts/_loyalty-3-rpc.cjs`** mirrors the two new database functions.

**A bug the screenshot checks caught, fixed before committing:** switching the reward to money off did not replace the filled-in words. One ticked item now keeps "Free {dish}". The list is also built in the app's locale (en-GB, no Oxford comma) rather than the page's bare `lang`.

## 6. Screenshots

Saved to `~/Downloads/hatchgrab-review-26dec/loyalty-rewards/`, open `index.html`. There are 25 pictures at GB 1280 and 390, all from fixtures or test-truck's own menu. Nothing was saved, sent or stamped.

1. Settings with a category ticked whole and a part-ticked category ("1 of 2", items open).
2. The settings after ticking Sides, a £10 cap, and unticking one item ("2 of 3").
3. Settings with nothing ticked: the hint, and the switch greyed out.
4. Checkout with nothing that counts in the basket ("add one"), as the row and as the whole screen.
5. Checkout, ready.
6. Checkout, used ("Free: Pepperoni", £12.00 crossed out, total £13.50).
7. + Add order with nothing that counts in the basket.
8. + Add order, ready.
9. + Add order, used with a cap ("✓ £10.00 off: Nduja & Honey", "1 × £12.50 £2.50", total £16.50).
10. The kitchen cards with LOYALTY badges.
11. The printed 80 mm ticket.

## 7. Commits (batch-2; local main fast-forwarded; not pushed)

- `0a6a50e5`: migration 20261195.
- `2c750dac`: the feature (settings, rule, checkout, + Add order, server, delete block removed), plus translations.
- `7b744c15`: the checks (2 new scripts, re-pins, the database-function mirror, the harness list).
- This report, in its own commit.

## 8. Open items

1. **Deploy:** nothing extra is needed, because the migration is already live and is additive. Loyalty stays off until the global switch is turned on.
2. **Your call:** decisions §3.1 (the size rule), §3.2 (the "add one" wording) and §3.4 (+ Add order refuses the money-off fallback).
3. **Earning with nothing covered (§3.7):** if you want a reward to be earned even when a ticked category is empty at that moment (copying the last known price), that is a small follow-up.
4. **Tidy-up:** `openRewardsForItem` and the `errorsManage.loyalty_reward_dish` words are no longer used.
5. **The manual (docs/reference) is not updated** for this round.
