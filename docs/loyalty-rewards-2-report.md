# loyalty-rewards-2: loyalty rewards follow-ups

29 December 2026 · branch batch-2 · not pushed, not deployed

## 1. Summary

- **A. A filled card always earns its reward.**
  - A "free item" reward is now always earned, even when nothing in its ticked categories is on the menu.
  - It copies the last known highest price of anything it covered. If no price has ever been known, it copies the cap. With neither, it carries no price.
  - Migration **20261196** was run on 29 December 2026. Its self-check passed and rolled back everything it wrote. Loyalty stays off everywhere.
- **B. Money off at the truck.**
  - There was no real blocker. loyalty-3 refused money off in + Add order as a choice, not for a technical reason (§3).
  - + Add order now uses both a normal money-off reward and the money-off fallback, the same way as online:
    - the server works the discount out again;
    - it is never more than the food;
    - one reward per order;
    - it is stored and redeemed like an online money-off reward;
    - an offline replay keeps the money already taken off.
- **C. Tidy-up.** `openRewardsForItem` and `errorsManage.loyalty_reward_dish` (59 language files) are removed. Nothing called them.
- **Checks.**
  - New: `scripts/loyalty-rewards-2.cjs` passes 54/0. It runs the real walk-up route against an in-memory database.
  - New: `scripts/loyalty-rewards-2-screens.cjs` passes 23/0.
  - Typecheck is clean, and lint shows no new problems.
  - No new failures in the loyalty, accounting and language checks (§8).
- **Commits on batch-2:**
  - `571e9465` migration;
  - `31e0b0ad` code and words;
  - `c53ff15d` checks, `0c8271ec` loyalty-2 re-pin;
  - plus this report.

  Local main has been fast-forwarded to batch-2. Nothing is pushed.

**One thing for you to decide (§6, Q1).** The kitchen card and the printed ticket show money off only as a lower total. Neither shows a reward line.

- This is exactly how an online money-off order shows today, so I matched it as the brief says.
- The result looks like this: dishes £9.50 + £4.50, then TOTAL £11.00, with nothing saying why.

## 2. A: a filled card always earns its reward (§3.7)

### Before

A free item's terms needed something it covers on the menu. If every ticked category was empty, the terms were `null`, and that had two effects:

- **The stamping job gave that truck no stamps at all**, not just no reward. `lib/loyalty/run.ts` only stamps when `t.terms` is set.
- **The Loyalty panel refused the +1 that would have filled a card.** `loyalty_manual_stamp` answers `no_reward` when the type is null.

### Now

- **The rule** is in `lib/loyalty/store.ts` (`trucksFor` and the new `lastKnownValue`). A free item is always free-item terms. The price it copies is:
  1. the highest price of what it covers on the menu now: orderable dishes, else hidden ones (unchanged);
  2. else **the last known highest price** (`truck_loyalty_settings.reward_last_value_minor`);
  3. else **the cap**, if one is set;
  4. else **no price** (null).
- **When the reward is used:**
  - **Nothing it covers on the menu:** it starts out as the money-off fallback (`lib/loyalty/offer.ts`, unchanged), up to the price it copied and never above the cap.
  - **Something it covers is back on the menu:** it is a free item again.

### No cap and no price ever known: what happens, and why

The reward is still earned, as a free item with no price.

- **While nothing it covers is on the menu,** it gives no money off: the offer is null, so the checkout and + Add order don't show it as usable.
- **Once something it covers is back,** it works as a free item.
- **Staff can still hand it over** from the Loyalty panel's "Use reward now".

This is the safest choice:

- The customer's reward is never lost.
- The app never invents an amount of money, which a made-up figure would be.

This case only arises when a truck ticks categories that have **never** had anything in them and sets no cap.

### How the last price is kept: migration 20261196

The brief said to "keep a record of it as settings are saved and items change". Menu items change in many places (Manage › Menu, menu import, stock, bulk edits), so this lives in the database rather than in each of those code paths.

- **New column:** `truck_loyalty_settings.reward_last_value_minor`, in minor units of the truck's currency. The database keeps it; the app never writes it.
- **`loyalty_covered_high_minor(truck, categories, items, dish)`:** the highest covered price now, using the same rule as `trucksFor`. It converts with `till_minor_digits`, which is the same digits table as the till.
- **Trigger on `truck_loyalty_settings` (before insert or update):** recomputes the value whenever settings are saved.
  - **Same choice, nothing left on the menu:** keeps the last value.
  - **Different categories or items ticked, nothing they cover on the menu:** clears the value, because no price was ever seen for *that* choice. The cap then applies.
- **Trigger on `menu_items_db`** (after insert, delete, or update of price, category, active, available or truck): recomputes that truck's value.
  - **It can never make a menu write fail.** Any error is turned into a warning.
  - It only touches the truck's own settings row, and only when the reward is a free item. No truck has loyalty settings today, so it does nothing yet.
- **New functions `loyalty_apply_stamp_5` and `loyalty_manual_stamp_3`:**
  - They are the same as `_4` and `_2`, except that a free item with no price passed in takes the recorded value, else the cap.
  - The app now passes the price itself, so this is the database's own guarantee. It also covers any older code path.
  - The old functions are untouched, so the code live today keeps working.
- **The app** now stamps through `_5` (`lib/loyalty/store.ts`) and `_3` (`lib/loyalty/panel.ts`).
- **The run:** `npx -y -p pg@8.13.1 node scripts/db-migrate.cjs supabase/migrations/20261196_loyalty_rewards_2.sql` reported "self-check passed (every row it wrote was rolled back)" and "applied — one transaction, no error".
  - **First attempt:** my own self-check failed and rolled everything back. It had expected the wrong number after emptying a category: a hidden £20 dish was still active, so 2000 was the right answer.
  - **The fix:** I reordered the test, amended the commit (it had not been pushed) and ran it again.
- **Read-only check afterwards (Supabase MCP):**
  - the 5 functions and 2 triggers are present;
  - settings 0 rows, rewards 0 rows, menu rows 410 (unchanged);
  - no self-check category was left behind;
  - `platform_switches.loyalty_enabled = false`.

**What the self-check proves.** It uses test-truck only and always rolls back. It shows that:

- an empty category has no price;
- a dish added to the category gives its price, and a dearer hidden dish doesn't beat it;
- a price change is followed;
- emptying the category keeps the last price;
- a save of the same choice keeps it;
- a stamp filling the card with no price passed in copies it;
- a new empty choice clears it, and the manual stamp then copies the cap;
- with no cap and no price, the reward is still earned, with no price.

## 3. B: why loyalty-3 refused money off in + Add order, and what changed

### Why it was refused

It was a design choice, not a technical limit.

- `docs/loyalty-3-report.md` §5b only records the decision: an amount-off reward shows the ready line without "Use it", and staff use it from the panel instead.
- loyalty-rewards-1 then added `freeItemOnly` to refuse the fallback as well.

### I checked the three places the brief named. None blocks it.

- **Walk-up payments:**
  - Cash, card and the terminal are all booked from the server's total.
  - `order_payments` holds amounts only and doesn't care how the total was reached.
  - The edit path already treats a `LOYALTY:` order as a fixed discount of `discount_amt`.
- **Offline replays:** the queue replays the same request, and the server decides again. The rule for when the reward is gone is below.
- **Reports › Sales and accounting:**
  - Reports › Sales reads `total` and `discount_amt` from the order.
  - The accounting summary counts `discount_amt` as money off whenever `discount_code` starts with `LOYALTY:`, else as a promo code.
  - Neither looks at where the order came from.

### What it does now

- **The server:** `app/api/dashboard/action/route.ts`, action `manual`.
  - `freeItemOnly` is gone (from `lib/loyalty/checkout.ts` too), so the walk-up takes exactly the online decision (`resolveCheckoutReward`).
  - A money-off reward is a fixed discount handed to the pricing engine on both pricing passes, so it is never more than the food (`calculateOrderTotal` caps it).
  - The order stores `discount_code = LOYALTY:<reward id>:dash-<order key>`, the same shape as online.
  - The reward is redeemed against the order (`finaliseRedemption` with that marker).
  - One reward per order: the reward is claimed and redeemed once.
  - **Empty basket:** money off that comes to nothing is refused (`loyalty_reward_unavailable`) and the claim is released.
- **Offline replay:** consistent with loyalty-3's rule for a free item, which keeps the free item already handed over.
  - The panel sends `amountMinor`, which is what came off on the device.
  - If the reward can no longer be used when the order syncs, that amount is kept as a fixed discount, still never more than the food.
  - It is marked `LOYALTY:offline:<ref>`, so Reports and accounting count it as money off. Nothing is redeemed, and a log line is written.
  - If the reward is still there, it is used and redeemed like a live order.
- **+ Add order** (`components/dashboard/AddOrderPanel.tsx`):
  - Money off now shows "Use it".
  - After Use, the line reads **"✓ £3 off added"**, or for the fallback **"✓ £6.50 off: A free dessert"**, with Undo.
  - A row above Total reads **"£3 off (loyalty reward) −£3.00"**. It reuses the checkout's own words (`order.loyalty.rewardLine`), so there are no new strings to translate.
  - The total comes from the same engine.
  - The closed contact row says "🎁 £3 off added".
- **The Loyalty panel:** "Use reward now" already took any reward type. It marks the reward used with no order, so there is no money to price, and it is unchanged.
  - The money-off use with a sale recorded is the + Add order path.
  - The panel opens + Add order's customer card in the same way as before.
- **Kitchen card and printed ticket:** they read the stored order, which now has exactly the fields an online money-off order has, so they show it in the same way. See Q1.

### Proved through the real route (in memory)

The walk-up checks run `scripts/loyalty-rewards-2.cjs` B1–B5 against the route:

| Case | Result |
|---|---|
| A £3 reward on £13.15 | £10.15, marker stored, reward redeemed; asked for again on another order → 409 |
| £20 off a £2.40 drink | £2.40 off, total £0.00 |
| Empty basket | 409; reward not claimed or used; no order |
| Fallback | £6.50 off; with a £4 cap, £4 off |
| A dessert on the menu but not in the basket | Still a free item, so refused (no money off instead) |
| Offline replay: reward used elsewhere | £3 kept, `LOYALTY:offline:…`, nothing redeemed, logged |
| Offline replay: amount above the food | Capped |
| Offline replay: reward still there | Redeemed |
| loyalty-3's free-item replay | Unchanged |
| Editing the walk-up | The £3 stays off |

Further checks on the stored order:

- **Accounting summary:** £3 money off and £10.15 food, identical to the same order placed online. The offline marker also counts as money off.
- **Printed ticket:** identical to the online order's.

## 4. C: tidy-up

- `openRewardsForItem` is removed from `lib/loyalty/service.ts` and `lib/loyalty/store.ts`. Only loyalty-2's check called it.
- `errorsManage.loyalty_reward_dish` is removed from all 59 `messages/*.json`, and the namespace files have been regenerated (`split-messages --check` ✓). No code sent it since loyalty-rewards-1.
- The comment in `app/api/manage/route.ts` has been updated.

## 5. Screenshots

GB, en-GB, laptop 1280 and phone 390. They are in `~/Downloads/hatchgrab-review-26dec/loyalty-rewards/` (files `lr2-*.png`), added as a new section to its `index.html`.

- **Made with:** `scripts/loyalty-rewards-2-screens.cjs`, 23/0, on the existing dev server, one headless browser closed at the end.
- **Data:**
  - The data is a made-up test kitchen.
  - Every /api call is answered by the harness and nothing is written. This is the same approach as loyalty-rewards-1-screens.
  - No live truck is used.

| File | Shows |
|---|---|
| `1-addorder-money-off-ready` | "🎁 £3 off ready" with Use it |
| `2-addorder-money-off-used` | "✓ £3 off added", "£3 off (loyalty reward) −£3.00", Total and Cash/Card £11.00; placing it sends `{ use: true, amountMinor: 300 }` |
| `3-addorder-fallback-used` | "✓ £6.50 off: A free dessert", Total £9.50 |
| `4-addorder-capped-at-food` | £20 off a £2.50 drink: £2.50 off, Total £0.00 |
| `5-kitchen-cards` | The two walk-ups with their lower totals |
| `6-printed-ticket-80mm` | The tickets: dishes as ordered, TOTAL £11.00 / £9.50 |

The kitchen card and ticket are built from the order exactly as the server stores it. The figures are proved in B1/B3 of the logic checks.

## 6. Questions

**Q1. Show the money off on the kitchen card and the ticket?**

- **Today:** online and now at the truck, a money-off order shows its dishes at full price and a lower total, with no line saying why (screens 5 and 6).
- **Options:**
  - **A.** Add a line "Loyalty reward −£3.00" above the total on the order card, the kitchen screen and the printed ticket, for online and walk-up orders alike. This is one change, and it needs one new word per language.
  - **B.** Leave it as it is.
- I'd suggest **A**.

## 7. Built my way

These are my own choices; say if you want any of them changed.

1. **A new ticked choice clears the remembered price.** Changing which categories or items are ticked, when nothing they cover is on the menu, means the next reward copies the cap, or no price, rather than the old choice's price.
2. **The price lives in the database** (triggers), not in each menu code path, so no menu change can miss it. The menu trigger can never fail a menu write.
3. **New function versions (`_5`, `_3`)** instead of replacing `_4` and `_2`, so the live code keeps working until the deploy.
4. **Reused the checkout's words** for the money-off row and line, so there are no new strings to translate. "✓ {reward} added" is the existing dashboard key `loyalty.lineAdded`; the fallback uses `loyalty.lineCapOff`.
5. **A walk-up with an email still counts as "online" in the accounting summary's online flag.** This is how the summary already decides it (`online = !!customer_email`); I did not change it. It does not affect the money-off figure.

## 8. Checks

- **Typecheck:** `npx tsc --noEmit` is clean.
- **Lint (changed files):** no new problems. I compared against HEAD before the change, file by file. The new scripts are clean.
- **New checks:**
  - `node scripts/loyalty-rewards-2.cjs`: **54 passed, 0 failed**.
  - `node scripts/loyalty-rewards-2-screens.cjs`: **23 passed, 0 failed**.
- **Before and after:** each run is in its own git worktree, before = `f1e3fc2d`, after = `c53ff15d`, run one after another.

| Check | Before (f1e3fc2d) | After | New failures |
|---|---|---|---|
| loyalty-rewards-2 (new) | — | **54 / 0** | — |
| loyalty-rewards-2-screens (new, GB 1280 + 390) | — | **23 / 0** | — |
| loyalty-1 | 80 / 1 | 80 / 1 | none. The 1 is the old import-list check (`lib/accounting/preview.ts` not in its list, since accounting-1). |
| loyalty-2 | 122 / 0 | 123 / 0 | none. The first after-run showed 2 failures: its loyalty-2 string list still expected the removed `errorsManage.loyalty_reward_dish`. Re-pinned; then 123 / 0. |
| loyalty-2-wallet | 87 / 0 | 87 / 0 | none |
| loyalty-3 | 86 / 0 | 86 / 0 | none |
| loyalty-rewards-1 | 61 / 0 | 61 / 0 | none (re-pins) |
| loyalty-rewards-1-screens | 69 / 0 (its report) | 69 / 0 | none |
| loyalty-2-screens | 130 / 0 (loyalty-rewards-1 report) | 130 / 0 | none |
| loyalty-3-screens | 162 / 0 (loyalty-rewards-1 report) | 162 / 0 | none |
| loyalty-3-layout `after` | 55 / 0 | 55 / 0 | none |
| accounting-1 | 153 / 0 | 153 / 0 | none |
| reports-sales-1 | 68 / 0 | 68 / 0 | none |
| messages-keys-used | 56 / 5 | 56 / 5 | none: the same 5 unused bases (fil-PH, hi-IN, ta-LK, ur-PK, vi-VN). The used-key count went 4595 → 4597 because + Add order now reads two `order` keys. |
| language-phase-1d2 | 400 / 1505 | 400 / 1505 (identical list) | none. The 1505 also fail at the old commit in a fresh worktree; this is the known fixture drift. |
| split-messages `--check` | ✓ | ✓ | — |

The screenshot checks have no worktree "before": the dev server serves the working tree. Their "before" is the count recorded in docs/loyalty-rewards-1-report.md. Those checks rewrite two tracked files (`docs/loyalty-2/screens-results.json` and `docs/loyalty-3/after-measures.json`); both were restored.

- **Re-pinned checks:**
  - `loyalty-2` §9: + Add order's call now gives the fallback (£9).
  - `loyalty-2` §10: `openRewardsForItem` and the words are gone.
  - `loyalty-rewards-1` §6: + Add order takes money off.
  - `loyalty-rewards-1` §7: the stamps go through the new wrappers.
  - `_loyalty-3-rpc.cjs` mirrors `_5` and `_3`.
  - `harnesses.json` lists the two new scripts.

## 9. Files

- **Migration:** `supabase/migrations/20261196_loyalty_rewards_2.sql` (RUN 29 Dec 2026).
- **Code:**
  - `lib/loyalty/store.ts`
  - `lib/loyalty/panel.ts`
  - `lib/loyalty/model.ts`
  - `lib/loyalty/checkout.ts`
  - `lib/loyalty/service.ts`
  - `app/api/dashboard/action/route.ts`
  - `components/dashboard/AddOrderPanel.tsx`
  - `app/api/manage/route.ts` (comment only)
- **Words:** `messages/*.json` (59; one key removed) and the regenerated namespace files.
- **Checks:**
  - `scripts/loyalty-rewards-2.cjs`
  - `scripts/loyalty-rewards-2-screens.cjs`
  - `scripts/_loyalty-3-rpc.cjs`
  - `scripts/loyalty-2.cjs`
  - `scripts/loyalty-rewards-1.cjs`
  - `scripts/harnesses.json`

## Undo (only if Dominic asks)

Run this only if asked. The app code would also need to go back to `_4` and `_2` first (revert `31e0b0ad`).

```sql
drop trigger if exists loyalty_menu_last_value on public.menu_items_db;
drop trigger if exists loyalty_settings_last_value on public.truck_loyalty_settings;
drop function if exists public.loyalty_menu_last_value();
drop function if exists public.loyalty_settings_last_value();
drop function if exists public.loyalty_apply_stamp_5(text, text, text, uuid, text, timestamptz, integer, text, text, uuid, text, integer, integer, text, uuid[], uuid[], integer, timestamptz, timestamptz);
drop function if exists public.loyalty_manual_stamp_3(uuid, text, integer, text, integer, text, text, uuid, text, integer, integer, text, uuid[], uuid[], integer, timestamptz);
drop function if exists public.loyalty_covered_high_minor(text, uuid[], uuid[], uuid);
alter table public.truck_loyalty_settings drop constraint if exists truck_loyalty_settings_last_value_chk;
alter table public.truck_loyalty_settings drop column if exists reward_last_value_minor;
```
