# forecast-1: recording sold-outs, stock limits, renames and pauses is live (database only, 29 Nov 2026)

## 1 · Summary

- **Live since 29 Nov 2026, about 21:27 UTC.** Migration `supabase/migrations/20261151_forecast_1.sql` (commit `2e634e0a`) was applied with `scripts/db-migrate.cjs`, in one transaction, with no error.
- **What it adds:**
  - the log table `public.forecast_change_log`;
  - one trigger function, `public.forecast_log_change()`;
  - **16 AFTER row triggers.**
- **The log holds 0 rows.** Nothing is reading it yet.
- **Every column the prompt listed exists, so none was skipped.**
- **Pre-flight on test-kitchen, in one transaction that ended in ROLLBACK: all checks passed.**
  - One write of every kind, each logged correctly.
  - Eight writes that change nothing watched logged nothing, including the order counter, the van heartbeat and the dashboard's same-value upsert.
  - With the log renamed away, a stock write and a menu write both succeeded, each with a WARNING.
  - An online order's stock-limit writes, run as `service_role`, succeeded and logged.
- **The check after applying, against the live triggers (rolled back): 44 / 44.**
- **Gusto untouched:** its tables' md5 fingerprints are identical before (21:24 UTC) and after (21:28 UTC), and it has 0 log rows.
- **Timing (fair method, §5):**
  - **a stock write that is logged costs about +0.115 ms;**
  - an unwatched write about +0.001 ms;
  - the order counter about +0.004 ms (the trigger never fires for it).
- **No app code changed. Nothing pushed or deployed. No .env file opened.**

## 2 · What was built

### 2.1 The log: `public.forecast_change_log`

| Column | Meaning |
|---|---|
| `id` | bigint identity, primary key |
| `truck_id` | the truck. NULL only for an option deleted together with its group (§2.3) |
| `event_id` | the market. Set for `dish_stock`, `category_stock`, `option_stock` and `market_pause`; NULL for menu-level changes and `van_pause` |
| `kind` | checked against the 13 kinds the prompt listed |
| `ref_id` | the thing changed: the dish id (looked up by name for `dish_stock`), the category id, the option id, the deal id, the van id. For `market_pause` it is the market's van |
| `ref_name` | its name at the time: the dish / category / option / deal / van name; for `market_pause`, the venue name |
| `old_value`, `new_value` | jsonb (§2.2) |
| `changed_at` | timestamptz, default `now()`: the time the writing transaction started, so changes made in one request share a time |

- **Index:** `(truck_id, event_id, changed_at)`.
- **Access:** RLS on, no policy, and all rights revoked from `public`, `anon` and `authenticated`, on the table and on its sequence. So only the service role and the SQL editor can read it, as with other server-only tables (`receipt_counters`).

### 2.2 What is logged

| Kind | Table: watched change | old → new |
|---|---|---|
| `dish_stock` | `event_item_stock`: `available` / `stock_count`, on insert, update and delete | `{available, stock_count}`, NULL for an insert's old or a delete's new |
| `category_stock` | `event_category_stock`: the same | the same |
| `option_stock` | `event_option_stock`: the same | the same |
| `dish_default` | `menu_items_db.default_stock` | number |
| `dish_rename` | `menu_items_db.name` | old name → new name |
| `dish_active` | `menu_items_db.is_active` | boolean |
| `category_default` | `menu_categories.default_stock` | number |
| `option_default` | `modifier_options.available` / `stock_count` | `{available, stock_count}` |
| `option_rename` | `modifier_options.name` | old → new |
| `option_delete` | `modifier_options` deleted | `{name, group_id, available, stock_count}` → NULL |
| `deal_rename` | `bundles_db.name` | old → new |
| `market_pause` | `truck_events.paused_until` / `online_paused_until` | `{paused_until, online_paused_until}` |
| `van_pause` | `truck_vans.paused_until` / `online_paused_until` | the same |

- **What counts as a change on the three per-market stock tables:** a row that says nothing is the same as no row, so inserting or deleting it logs nothing. "Says nothing" means:
  - for a dish or category: `available` true and no `stock_count`;
  - for an option: both NULL ("follow the menu").

  An update logs whenever `available` or `stock_count` changes.
- **One `menu_items_db` update can write up to three rows.** Menu's `upsert_item` sends every column, so a rename that also changes the limit logs both `dish_rename` and `dish_default`.

### 2.3 How the triggers keep writes safe

- **They only run on a real change.** Every trigger has a `WHEN` clause, and each update trigger is `UPDATE OF` the watched columns. So a write that changes nothing watched never calls the function. This covers the dashboard's upsert with the value a row already has, the van heartbeat, and price or description edits.
- **The order path never fires one.** Every order bumps `truck_events.order_counter` (`increment_event_order_counter`). That update doesn't name the pause columns, so the trigger isn't called. Proved in §3.2, and its cost in §5.
- **A failure never blocks the write.** The function's whole body, including turning the row into jsonb, is inside its own `begin … exception when others` block. On any error it raises `WARNING forecast_log_change: not logged (…)` and returns; what it had logged is undone, and the write goes ahead.
- **It logs whoever makes the change.** The function is SECURITY DEFINER with `search_path = ''` and every name written in full, so it works for the service role and any other writer. Execute is revoked from `public`, `anon` and `authenticated`.
- **An option deleted with its group is logged with `truck_id` NULL**, because the group is gone by the time its options' rows are deleted. `old_value.group_id` keeps the group.

## 3 · Pre-flight (test-kitchen, one transaction, ROLLBACK)

The script is `scripts/forecast-1-proofs.cjs --preflight supabase/migrations/20261151_forecast_1.sql`. Its full output is in `docs/forecast-1/preflight.log`.

**Its safeguards:**
- It writes to test-kitchen only (`test-truck`), and refuses to start unless that truck exists, has slug `test-kitchen` and is not a customer.
- It never sends a COMMIT. Its own guard refused an `on commit drop` clause before it was sent, during the timing work.
- `statement_timeout` is 10 s and `lock_timeout` 2 s.
- Every statement is printed and written to `docs/forecast-1/sql.txt`.
- **Before and after fingerprints of test-kitchen's rows in every watched table** (counts and md5) were identical, and the log table didn't exist after the rollback.

### 3.1 One write of every kind

Each row below is one write and the log rows it made, all checked (✓).

| Write | Logged |
|---|---|
| `event_item_stock` update `available` | `dish_stock`, ref_id = the dish id (found by name), old / new `{available, stock_count}` |
| `event_item_stock` update `stock_count` | `dish_stock` |
| `event_item_stock` insert, sold out | `dish_stock`, `old_value` NULL |
| …insert that says nothing (available true, no limit) | nothing |
| `event_item_stock` delete of the sold-out row | `dish_stock`, `new_value` NULL |
| …delete of the row that says nothing | nothing |
| `event_category_stock` update; insert + delete | `category_stock`; `category_stock` × 2 |
| a test option group and option created | nothing |
| `event_option_stock` insert (sold out), update `stock_count`, delete | `option_stock` × 3 |
| …insert and delete that say nothing | nothing |
| `menu_items_db` `default_stock`, `name`, `is_active`, one at a time | `dish_default`, `dish_rename` (old → new name), `dish_active` |
| …one update changing all three (as Menu's `upsert_item` does) | `dish_default`, `dish_rename`, `dish_active` |
| `menu_categories.default_stock` | `category_default` |
| `modifier_options` `available` + `stock_count`; `name`; delete | `option_default`; `option_rename`; `option_delete` (truck found through its group) |
| a group deleted with an option in it (cascade) | `option_delete`, `truck_id` NULL, `group_id` kept |
| `bundles_db.name` (a test deal) | `deal_rename` |
| `truck_events.paused_until`; `online_paused_until` | `market_pause` × 2, `event_id` = the market |
| `truck_vans` both pause columns | `van_pause` |

### 3.2 Writes that change nothing watched (each logged 0 rows ✓)

- A Menu `upsert_item`-shaped update with the same name, limit and switch, plus a new description and the same price.
- A stock row set to its own values, plus the unwatched `no_item_cap`.
- The dashboard's `set_item_availability` upsert (`insert … on conflict do update`) with the value the row already had.
- **The order path:** `select public.increment_event_order_counter(<market>)`.
- A market's `notes` and `updated_at`.
- **The van heartbeat** (`last_heartbeat_at`).
- A category's sort order.
- A deal's price.

### 3.3 A logging failure can't block a write ✓

- **Setup:** inside the same rolled-back transaction, the log table was renamed to `forecast_change_log_away`.
- **A stock write** (`event_item_stock`, toggling `available`): 1 row changed, with `WARNING forecast_log_change: not logged (AFTER UPDATE on event_item_stock: 42P01 relation "public.forecast_change_log" does not exist)`.
- **A menu write** (`menu_items_db` rename): 1 row changed, the new name stored, with the same WARNING (`on menu_items_db`).
- **Afterwards:** the table was renamed back, and then rolled back with everything else.

### 3.4 The order path: an online order's stock-limit write ✓

These are `lib/stock-availability.ts` `enforceStockLimits` → `markUnavailable`, both forms, run as `service_role` (`set local role service_role`), as PostgREST runs them:
- `update public.event_item_stock set available = false where truck_id = … and event_id = … and item_name = …`: 1 row;
- `insert into public.event_item_stock (truck_id, event_id, item_name, available, stock_count) values (…, false, null)`: 1 row.

Both succeeded, and each logged `dish_stock`.

## 4 · Applied, and checked read-only

- **Applied with** `npx -y -p pg@8.13.1 node scripts/db-migrate.cjs supabase/migrations/20261151_forecast_1.sql`. The output was "applied — one transaction, no error" (sha256 `58e9cf2ab59f32aa`).
  - As it does after every migration, the runner then asked the live site to refresh its marketing-page cache (countries, plans, FAQ). That is not a deploy.
- **Read-only checks (Supabase MCP):**
  - the table exists, RLS is on, with 0 policies;
  - anon / authenticated / PUBLIC hold no rights on the table, and none on the function;
  - both indexes are present;
  - the function is SECURITY DEFINER with `search_path=""`;
  - all **16 triggers** are present and enabled (`forecast_log_ins` / `_upd` / `_del` on the three stock tables, `forecast_log_upd` on the other five, `forecast_log_del` on `modifier_options`);
  - **the log has 0 rows.**
- **Gusto untouched:** count and md5 of its rows in all ten watched tables (`event_item_stock` 103 rows, `event_category_stock`, `event_option_stock` 0, `menu_items_db`, `menu_categories`, its `modifier_options`, `bundles_db`, `truck_events`, `truck_vans`, and `truck_vans` without the heartbeat). **All identical** at 21:24 and 21:28 UTC; Gusto's log rows: 0.
- **The check against the live triggers** (`scripts/forecast-1-proofs.cjs --check`, one transaction, ROLLBACK, test-kitchen): **44 / 44**, test-kitchen's fingerprint the same before and after, and the log still 0 rows.
  - The failure test isn't repeated here: renaming the live log table would lock it for every truck's writes.
  - Ids the rolled-back tests took from the log's id sequence aren't given back, so the first real row's `id` won't be 1. That doesn't matter.

## 5 · Timing

**The pre-flight's own timing isn't a fair figure**, and I didn't use it.
- It timed 2,000 updates of one test-kitchen row, before and after creating the triggers, in one transaction: 229 → 711 µs per watched write.
- But the unwatched write (289 → 598 µs) and the order counter (422 → 648 µs) slowed just as much, though the trigger never runs for them. The "with" loops ran after about 12,000 earlier updates of the same row in the same transaction, whose leftover versions slowed every later update.
- **That transaction also held the new triggers' table locks for roughly 10 s** (an estimate from the loop times). It was Sunday night, and Gusto has no Sunday markets.

**The fair timing** (`scripts/forecast-1-proofs.cjs --timing`, `docs/forecast-1/timing.log`):
- **No live table was locked.** In a rolled-back transaction it created only the log table and the function, then temporary copies of `event_item_stock` (with its indexes) and `truck_events`. The copies have the same names, so the function takes the same branch.
- **Each loop updates 2,000 different, freshly inserted rows once each.**
- **Three rounds** of "without the trigger" then "with it".
- The 6,000 watched updates logged exactly 6,000 `dish_stock` rows and nothing else (all rolled back).

| Write (n = 2,000 per loop) | Without, ms (3 rounds) | With, ms | Median µs per write |
|---|---|---|---|
| Stock write that changes `available` (logged) | 50.4 · 52.8 · 54.3 | 282.7 · 280.4 · 285.4 | 26.4 → 141.4 (**+115 µs**) |
| Stock write that changes only `no_item_cap` (not watched) | 49.0 · 53.0 · 52.8 | 54.1 · 56.6 · 54.6 | 26.4 → 27.3 (+0.9) |
| Order counter on `truck_events` | 51.8 · 50.1 · 50.2 | 57.7 · 59.4 · 55.5 | 25.1 → 28.9 (+3.8) |

**What this means:**
- **A logged change costs about 0.1 ms inside the database.** That is the trigger call, the dish lookup by name, the exception block and the log insert.
- An app write takes tens of milliseconds over the network, so this isn't noticeable. Logged changes are rare: toggles, limits, renames, pauses.
- Writes that change nothing watched, and every order, cost a few microseconds or less.

## 6 · For Dominic in a week (read-only; counts by truck and kind only)

```sql
select truck_id, kind, count(*) as changes
from public.forecast_change_log
group by truck_id, kind
order by truck_id nulls last, kind;
```

Run today, it returns no rows. A `truck_id` of NULL means options deleted together with their group.

## 7 · Files

- **Committed (`2e634e0a`, on batch-2):**
  - `supabase/migrations/20261151_forecast_1.sql`;
  - `scripts/forecast-1-proofs.cjs` (`--preflight`, `--timing`, `--check`; test-kitchen only, always rolled back);
  - `scripts/harnesses.json`: the script was added to `excluded.operational_refused`, so no sweep runs it. The runner checks that the list covers the directory.
- **Written, not committed:**
  - this report;
  - `docs/forecast-1/sql.txt`: every statement, 2,699 lines — the MCP reads, everything the proof script sent, the applied migration and the checks after;
  - `docs/forecast-1/{preflight,timing,check,apply}.log`.
- **Other sessions' files, untouched:**
  - the modified `docs/inbox-1/*.png`, `docs/plans-everywhere-5-report.md`, `docs/till-pack-1/`, `docs/till-pack-2/` and `scripts/fixtures/language-phase-*` files;
  - the untracked manual / till reports.

## Undo (only if Dominic asks)

This removes the recording; anything already logged is lost with the table.

```sql
begin;
drop trigger forecast_log_ins on public.event_item_stock;
drop trigger forecast_log_upd on public.event_item_stock;
drop trigger forecast_log_del on public.event_item_stock;
drop trigger forecast_log_ins on public.event_category_stock;
drop trigger forecast_log_upd on public.event_category_stock;
drop trigger forecast_log_del on public.event_category_stock;
drop trigger forecast_log_ins on public.event_option_stock;
drop trigger forecast_log_upd on public.event_option_stock;
drop trigger forecast_log_del on public.event_option_stock;
drop trigger forecast_log_upd on public.menu_items_db;
drop trigger forecast_log_upd on public.menu_categories;
drop trigger forecast_log_upd on public.modifier_options;
drop trigger forecast_log_del on public.modifier_options;
drop trigger forecast_log_upd on public.bundles_db;
drop trigger forecast_log_upd on public.truck_events;
drop trigger forecast_log_upd on public.truck_vans;
drop function public.forecast_log_change();
drop table public.forecast_change_log;
commit;
```

To stop recording but keep what's logged, drop only the triggers and the function.

## 8 · Flags

- **Nothing in the prompt arrived garbled, and no instructions contradicted each other.**
- **The pre-flight's lock time.** Creating the triggers inside the rolled-back pre-flight held their table locks, including on `truck_events`, which every order writes, for roughly 10 s. That was mostly the first, unfair timing loops. It ran between 21:24 and 21:28 UTC on a Sunday, when Gusto has no markets. I didn't check for writers waiting on those locks, but Gusto's fingerprint was unchanged. The fair timing that replaced it locks nothing live. Future pre-flights should keep DDL transactions to a second or two.
- **"Show each statement in chat":** the Supabase MCP statements went into chat as they ran. For the proof script's 468 statements, chat got representative fenced blocks; all of them are in `docs/forecast-1/sql.txt` and the logs.
- **The commit message was corrected once before applying.** It first said 19 triggers; amended to 16, not pushed. The migration file was unchanged, and `db-migrate.cjs` checked it against HEAD (`2e634e0a`).
- **Points for the forecast steps:**
  - `changed_at` is the transaction's start time, not the exact statement time.
  - A toggle and the automatic sold-out step can't be told apart in the log. Tell them apart later by the order count at that time (forecast-0 §5).
  - Option-level limits that are reached are still never written down anywhere. They are worked out live, so the log only sees option toggles and limit changes, not "ran out" — reconstruct that from order times and the logged limits.
- No push, no deploy, no app code change, no .env file opened. Every test write was on test-kitchen, inside a transaction that ended in ROLLBACK.
