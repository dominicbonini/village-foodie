# manual-v16-44 + forecast-5 — the manual delta applied; the few-market range factor set to 1.80; the outlook proof rerun

30 November 2026 · branch batch-2 · commits **`b24dc2cf`** (forecast-5 code) and **`1c5ffe10`** (the manual, V16.44) · not pushed, not deployed

## 1 · Summary

- **Part A:** the V16.43 → V16.44 delta is applied exactly as its HOW TO APPLY says. Section E's read-only SQL matches the delta, with one
  date discrepancy recorded. The manual and the five untracked source reports are committed, and nothing else.
- **Part B:**
  - **The few-market range factor is 1.80**, Gusto's own choice; the multiplier stays 2.05 and nothing else changed. On Gusto, the
    final total now falls inside the range 73–76 % of the time (forecast-4: 71–76 %); its few-market forecasts go from 67 % to 76 %.
    The range is about 5 units wider (≈ 1.4 × the final total).
  - **The rolled-back test-kitchen proof** of `get_market_outlook` passed 13/13, in a 666 ms transaction holding no blocking lock.
  - **Tests:**

    | Run | Result |
    |---|---|
    | Harness `forecast-3` | **59/0** |
    | `forecast-2` | 38/0 |
    | tsc | **0 errors** |
    | Related harnesses | 65 of 72 pass; the 7 failures are all in the known baseline |

  - Open item 44's sentence is edited as given and committed with the manual.
- **Hard limits held:** no migration, no DDL, no push, no deploy, no `.env` file opened, no screen.

## 2 · Part A — the manual (V16.43 → V16.44)

**Applied (`1c5ffe10`):**
1. **The version:** V16.44 was free. It is bumped in both places (line 1 and `**Version 16.44**`), and grep shows they agree.
2. **Section A** is at the top of `# Changelog`, word for word, with an **OBSERVED when applying** line (below).
3. **Open items** (the heading now reads V16.44, 30 November 2026):
   - **35:** the V16.44 Observability line added.
   - **44:** the old text struck, the new text after it, with the factor sentence edited per Part B step 5 (§4).
   - **New items 67, 68 and 69:** the three existing faults found by forecast-0; the forecasting follow-ups; the harness notes. These
     were the next free numbers, and there is still one list.
4. **Section C:**
   - the standing rule **"Never hold a lock on a live table during a test (V16.44)"** goes after the order-path rule at the top;
   - **§92 "Forecasting and the prep summary"** goes after §91, at the end of the file.
5. **Committed:** `docs/reference-manual.md` and the untracked source reports `docs/forecast-0-report.md` to `docs/forecast-4-report.md`,
   and nothing else. Other sessions' uncommitted changes are left alone.

### Section E, run read-only (the MCP, role `supabase_read_only_user`; 30 Nov, about 12:28 UTC)

```sql
select count(*) as log_rows from public.forecast_change_log;
```
→ **0**

```sql
select provider, kind, status, count(*) from public.event_weather group by 1, 2, 3 order by 1, 2, 3;
```
→ **met_norway · day_before · ok · 1** (forecast-2's one real fetch)

```sql
select count(*) as notes from public.event_notes;
```
→ **0**

```sql
select jobname, schedule from cron.job where jobname ilike '%weather%' order by jobname;
```
→ forecast-weather-collect `*/5 * * * *` · forecast-weather-day-before `0 18 * * *` · forecast-weather-midpoint `*/15 * * * *` ·
forecast-weather-morning `0 6 * * *`

```sql
select count(*) as forecasting_rows from public.plan_features where feature = 'forecasting';
```
→ **0**

**Git:** `0b79ad23`, `1634ffbe`, `7df60d62` and `cb1481f2` are all on batch-2. The column names are as in the delta.

**Matches the delta, apart from one discrepancy, recorded in the OBSERVED line:** the delta (section A) dates Dominic's acceptance of MET
Norway's terms **30 Nov**; forecast-2's prompt said **29 Nov**. I kept the changelog text word for word and noted the difference. The
OBSERVED line also says that forecast-5 has since set the factor to 1.80 (`b24dc2cf`).

## 3 · Part B — the few-market range factor (`b24dc2cf`)

### 3.1 The change

`lib/forecast/forecast.ts`: **`RANGE_SMALL_FACTOR = 1.80`** (was 1.15).
- **Unchanged:** `RANGE_MULTIPLIER = 2.05`, the spread rule, the 75 % target, the "fewer than 5" threshold, the floor at the units ordered
  ahead, and the point estimate.
- **1.80 is not a hand-picked number:** it is the value forecast-4's calibration chose on **Gusto's history alone**
  (`docs/forecast-4/calibration.json` → `alone.gusto`). The harness checks that the constant equals it.
- **Recomputed today** (`--range-compare`, read-only): the calibration still gives minimax 2.05 / 1.15, Gusto alone 2.05 / 1.80 and the
  made-up history alone 2.00 / 1.10. So "everything else as forecast-4 left it" holds.

### 3.2 The back-test, before and after (`scripts/forecast-3-proofs.cjs --range-compare`; `docs/forecast-5/range-compare.json`, figures only)

**How to read it:**
- **Before** = forecast-4's range (2.05 / 1.15); **after** = today's (2.05 / 1.80). forecast-3's range is shown for context.
- **In range** = how often the final total fell inside low–high.
- **Width** = the mean of high − low, in units, and as Σ width ÷ Σ final totals.
- The point estimate is identical in every column, so MAE is shown once.

**Pizzeria Gusto, read-only** (41 markets at each lead):

| Lead | MAE | In range: forecast-3 | In range: before | In range: **after** | Width: before | Width: **after** | Width ÷ actual: before | Width ÷ actual: **after** |
|---|---|---|---|---|---|---|---|---|
| 72 h | 24.9 | 32 % | 71 % | **76 %** | 64.5 | **69.9** | 130 % | **141 %** |
| 24 h | 24.8 | 32 % | 71 % | **73 %** | 64.2 | **69.4** | 129 % | **140 %** |
| 3 h | 19.5 | 59 % | 76 % | **76 %** | 63.0 | **67.9** | 127 % | **137 %** |

**The made-up history** (17 markets at each lead):

| Lead | MAE | In range: forecast-3 | In range: before | In range: **after** | Width: before | Width: **after** | Width ÷ actual: before | Width ÷ actual: **after** |
|---|---|---|---|---|---|---|---|---|
| 72 h | 6.0 | 29 % | 71 % | **71 %** | 19.2 | **23.0** | 67 % | **81 %** |
| 24 h | 5.1 | 53 % | 71 % | **88 %** | 16.4 | **19.6** | 57 % | **69 %** |
| 3 h | 4.5 | 59 % | 88 % | **88 %** | 16.1 | **19.0** | 56 % | **67 %** |

**By the number of comparison markets** (all three leads together). Only the few-market forecasts change:

| | Forecasts | In range: before | In range: **after** | Width: before | Width: **after** |
|---|---|---|---|---|---|
| Gusto, ≥ 5 markets | 90 | 74 % | 74 % | 72.7 | 72.7 |
| **Gusto, < 5 markets** | 33 | **67 %** | **76 %** | 39.7 | **59.0** |
| Made-up, ≥ 5 markets | 27 | 74 % | 74 % | 20.4 | 20.4 |
| Made-up, < 5 markets | 24 | 79 % | **92 %** | 13.7 | **20.6** |

**Reading it:**
- **On Gusto, the real history, it does what was asked:** the few-market forecasts now catch about 75 % (76 %), and every lead is
  73–76 %.
- **The price is width:** about 5 more units on average, ≈ 1.4 × the final total. Gusto's few-market forecasts in particular widen from
  about 40 to 59 units.
- **The made-up history now over-covers** (88–92 %). That was the trade-off forecast-4 flagged, accepted by Dominic's decision.

## 4 · Open item 44's sentence (committed with the manual, `1c5ffe10`)

**Before** (the delta's text): "… the few-market range factor (Gusto alone suggests 1.80 against the 1.15 chosen; revisit with more history)."

**After**, exactly as given: "… the few-market range factor is 1.80 (Dominic, 30 Nov, from Gusto's history); revisit as history grows."

## 5 · The rolled-back test-kitchen proof of `get_market_outlook` (`--proof`; `docs/forecast-5/proof.log`)

**How it ran, under the manual's new rule:**
- one short transaction ending in ROLLBACK;
- `lock_timeout` 2 s and `statement_timeout` 10 s;
- **no DDL**;
- row inserts on test-kitchen only: one made-up market for tomorrow, plus a note and a MET reading on it;
- **no order inserted** (an order moves test-kitchen's receipt counter and till chain);
- then the real `marketOutlook()`, bundled, read over pg.

**13/13 passed:**
- **The owner's answer in 205 ms:**
  - the made-up market: an empty prep, its MET reading with the credit, its note;
  - test-kitchen's busiest past market: **the prep counts equal plain SQL** (46 counted, 0 pending);
  - the forecast ran from test-kitchen's own history (`ok`, the place level, 5 markets). Expected 15, range 0–113 (wide: test-kitchen's
    history is hand tests).
- **Staff:** the same prep **with its notes**, and the market notes; **only the forecast is withheld** (`withheld: ["forecast"]`).
- Another truck's id → `event_not_found`; `days: 2` includes the made-up market.
- **Locks (new):** read from `pg_locks` inside the transaction. Every table lock was one of:
  - **ACCESS SHARE** (reads): `country_settings`, `event_item_stock`, `event_notes`, `event_weather`, `forecast_change_log`,
    `menu_items_db`, `orders`, `truck_events`, `trucks`;
  - **ROW SHARE** (the foreign-key checks): `truck_events`, `trucks`;
  - **ROW EXCLUSIVE** (the three row inserts): `truck_events`, `event_notes`, `event_weather`.

  None of these blocks an ordinary read or write. There was no SHARE, SHARE ROW EXCLUSIVE, EXCLUSIVE or ACCESS EXCLUSIVE lock, and **no
  other session waited** on the transaction (`pg_blocking_pids`).
- **Length:** the transaction lasted **666 ms** from begin to the last check, then ROLLBACK.
- **After:** test-kitchen is exactly as before (74 markets with their md5, 377 orders, 0 notes, 0 weather rows).

I read "no lock on any live table" as the manual's rule means it: no DDL, and no lock that blocks anyone. Any row insert takes ROW
EXCLUSIVE on its table; that is shown above rather than hidden.

## 6 · Tests and the related harnesses

- **`scripts/forecast-3.cjs`: 59 passed, 0 failed.** The re-pins have a dated note:
  - **the range by hand** is now **8–29** (18 ± 2.05 × 6 ÷ 2 × 1.80 = 11.07, floored at the 8 ahead);
  - **a late confirm** gives 8–37;
  - **`rangeBounds`:** under 5 markets the range is exactly × 1.80 wider;
  - **the constants:** the multiplier equals forecast-4's minimax choice, and **the factor equals Gusto's own choice** recorded in
    forecast-4's calibration;
  - **the made-up history's in-range:** under forecast-4's numbers it is forecast-4's recorded one; under today's it is forecast-5's;
  - **the made-up back-test** matches `range-compare.json`, with MAE unchanged;
  - **Gusto's few-market forecasts** went from 67 % to about 75 % (recorded read-only).
- **`forecast-2`:** 38/0. **tsc:** 0 errors. **Lint** on `lib/forecast`: clean.
- **The related harnesses:** the same 72 as forecast-4 (manage route, `lib/forecast`, features, `harnesses.json`, the runner, weather), run on `b24dc2cf`.
  - **65 pass.** **7 fail, the same as forecast-4 and all in the known baseline, at the recorded counts:** country-settings-parity,
    cwv-2 (42/2), costs-accounts-1, faq-1, tidy-1, billing-1 (130/1) and till-pack-2.
  - **The manual changed while that run was going,** so the harnesses that read `docs/reference-manual.md` were rerun on the committed
    manual (`1c5ffe10`). compare-no-system, us-polish-batch (46/0), migration-function-grants (14/0), outreach-legal-footer,
    pending-card-buttons (678/0), pending-card-render (276/0), badges-manual-1 (11/0), partners-1 and trial-column-1 (45/0) pass.
    loyalty-1 (80/1) and country-settings-parity fail as in the baseline. event-types-render is the known flip and wasn't rerun.

## 7 · Committed, and what waits for the deploy

| Commit | Files |
|---|---|
| **`b24dc2cf`** (forecast-5) | `lib/forecast/forecast.ts` (the factor); `scripts/forecast-3.cjs` (re-pins); `scripts/forecast-3-proofs.cjs` (`--range-compare`, the lock checks in `--proof`); `docs/forecast-5/range-compare.json` (figures only) |
| **`1c5ffe10`** (manual-v16-44) | `docs/reference-manual.md`; `docs/forecast-0-report.md` … `docs/forecast-4-report.md` |

**Not committed:** this report, and `docs/forecast-5/{proof.log, range-compare.log}`.

**Waits for the deploy:** the factor, like the rest of `lib/forecast` and `get_market_outlook`, is code. Nothing in the database changed.

## 8 · Flags

1. **MET's terms date:** the delta says 30 Nov, forecast-2's prompt said 29 Nov. It is recorded in the OBSERVED line; the changelog text is
   kept word for word.
2. **Width:** with 1.80 the range is about 1.4 × Gusto's final total, and the made-up history now over-covers (88–92 %). Both are the
   expected cost of letting Gusto's history decide. Re-run `--calibrate` as markets accumulate (Open item 44).
3. **"No lock on any live table":** the proof's three row inserts take ROW EXCLUSIVE, which every insert does; it blocks no read or write
   and nobody waited (§5).
4. Nothing in the prompt arrived garbled, and no instruction contradicted another.
