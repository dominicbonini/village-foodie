# forecast-4 — staff see notes in the outlook, prep on every plan, a range that catches about 75 %

30 November 2026 · branch batch-2 · commit **`cb1481f2`** (on `1634ffbe`, forecast-3's last) · not pushed, not deployed

## 1 · Summary

- **Staff** now get the prep with its order and line notes, the weather and the market notes from `get_market_outlook`. Only the forecast
  is withheld (`withheld: ["forecast"]`). The outlook now gives staff the same notes `list_event_notes` already gives them.
- **The prep is on every plan.** Only the forecast follows the `forecasting` key. That was already so in forecast-3; it is now stated in
  the code and tested.
- **The range is calibrated by the back-test**, and the point estimate is unchanged:
  - **E ± 2.05 × spread ÷ 2**, multiplied by **1.15** when fewer than 5 comparison markets are used;
  - never below the units already ordered ahead;
  - spread = the 20th–80th percentile width of each comparison market's own blend.
- **Results, final total inside the range:**

  | Dataset | Before (forecast-3's range) | After |
  |---|---|---|
  | Gusto (read-only) | 32–59 % | **71–76 %** |
  | Made-up history | 29–59 % | **71–88 %** |

  The cost is width: on Gusto the range is now about 1.3 × the final total (§3).
- **Tests:**

  | Run | Result |
  |---|---|
  | Harness `forecast-3` (updated) | **58 passed, 0 failed** |
  | `forecast-2` | 38/0 |
  | tsc | **0 errors** |
  | lint on `lib/forecast` | clean |
  | Related harnesses | 65 of 72 pass; the 7 failures are all in the existing baseline |

- **Database:** reads only, as allowed (the Gusto back-test and the calibration, each in one read-only transaction). The rolled-back
  test-kitchen proof inserts rows, so it was **not** run; its staff check was updated to the new rule (§5).
- No migration, no DDL, no push, no deploy, no `.env` file opened, no screen.

## 2 · Decisions 1 and 2: staff, notes, the prep

**`lib/forecast/outlook.ts`:**
- **The prep:** always built with notes (`withNotes: true`), so staff see the order and line notes too.
- **Market notes:** read for everyone with access.
- **`withheld`:** `["forecast"]` for staff, `[]` otherwise. The response type narrowed to match: `notes` is never `null` now.
- **The forecast:** staff never get it, and its history (past orders, the menu, the rename and sold-out logs) is still never read for staff.
- **Unchanged:** `forecastOff` and the `forecasting` key decide the forecast alone. The prep, weather and notes come whatever the plan.

**`app/api/manage/route.ts`:** the action's comment is updated, and only the comment; the code path is unchanged.

**`list_event_notes`:** unchanged. Staff could already list notes, so the outlook and the list now agree.

## 3 · Decision 3: the range

### 3.1 The rule

The rule is in `lib/forecast/forecast.ts`, as `RangeModel` and `rangeBounds`. The point estimate E is not touched.

1. **For each comparison market r, its own blend:** Bᵣ = w × Eᵣ + (1 − w) × Tᵣ. This is the point estimate's formula, market by market.
2. **The spread:** the 20th–80th percentile width of the Bᵣ, interpolated so 3–4 markets give a real width. The spread is returned with
   the forecast (`spread`).
3. **The range:** **E ± multiplier × spread ÷ 2**, × **smallFactor** when fewer than 5 comparison markets are used.
   - The low is never below the units already ordered ahead, because the final total can't be lower.
   - Per dish, low and high scale by the dish's share, as before.
4. **The numbers:** **multiplier 2.05, smallFactor 1.15**, chosen by the back-test, not by hand (§3.2). They are recorded in
   `docs/forecast-4/calibration.json` (committed; figures only). The harness checks that the constants are that file's choice, and that the
   made-up part of the file, recomputed now, is unchanged.

forecast-3's range (the middle of the Eᵣ) stays selectable as `range: 'forecast3'`, only so the back-test can show before and after.

### 3.2 How the numbers were chosen

`scripts/forecast-3-proofs.cjs --calibrate` does the choosing. It reads Gusto read-only (one READ ONLY transaction, `lock_timeout` 2 s,
`statement_timeout` 10 s) and builds the made-up history (`scripts/_forecast-madeup.cjs`, now shared with the harness).

1. **The forecasts:** every past market is replayed with the cascade ("auto") at 72, 24 and 3 h before its start, giving 123 forecasts on
   Gusto and 51 on the made-up history.
2. **The multiplier:** chosen on the forecasts with ≥ 5 comparison markets (Gusto 90, made-up 27). The grid is 0.10–8.00 in steps of 0.05.
3. **The small-sample factor:** then chosen, given that multiplier, on the forecasts with fewer than 5 markets (Gusto 33, made-up 24). The
   grid is 1.00–4.00 in steps of 0.05, with **at least 1.10**, so a forecast from fewer markets is always wider, as asked.
4. **The rule for each choice: minimax over the two datasets.** The value whose *worst* dataset is nearest 75 % wins, so neither dataset
   can pull the other off target. Ties go to the nearer mean, then to the narrower value.
   - I first tried an equal-weight mean. It gave the same numbers, so the choice doesn't hang on the rule.
   - The small-sample factor's free choice was 1.15, already above the 1.10 floor.

**"The made-up history doesn't drive the choice on its own":**

| Chosen on | Multiplier | Small factor | Gusto ≥ 5 | Gusto < 5 | Made-up ≥ 5 | Made-up < 5 |
|---|---|---|---|---|---|---|
| **Both (minimax) — used** | **2.05** | **1.15** | 74 % | 67 % | 74 % | 79 % |
| Gusto alone | 2.05 | 1.80 | 74 % | 76 % | 74 % | 92 % |
| Made-up alone | 2.00 | 1.10 | 72 % | 64 % | 74 % | 79 % |

(Each cell after the factors is the share of final totals inside the range: ≥ 5 or < 5 comparison markets.)

- **The multiplier is not driven by either:** each dataset alone picks almost the same (2.05 against 2.00).
- **The small-sample factor is a compromise, and that's the honest finding.**
  - Gusto alone wants 1.80, which catches 76 % of its few-market forecasts, but would put the made-up history's at 92 %.
  - The made-up alone wants 1.10.
  - Minimax gives 1.15, where Gusto's few-market forecasts catch 67 %.
  - If you'd rather the real history win where they disagree, the factor becomes 1.80 (§6, flag 1).

### 3.3 Before and after, per lead

**Units:**
- **In range** is how often the final total fell inside low–high.
- **Width** is the mean of high − low, in units.
- **Width ÷ actual** is Σ width ÷ Σ final totals.

The point estimate is the same before and after; its MAE is shown once.

**Pizzeria Gusto, read-only** (41 markets forecast at each lead; a median of 50 units per market):

| Lead | MAE | In range: before | In range: **after** | Width: before | Width: **after** | Width ÷ actual: before | Width ÷ actual: **after** |
|---|---|---|---|---|---|---|---|
| 72 h | 24.9 | 32 % | **71 %** | 29.8 | **64.5** | 60 % | **130 %** |
| 24 h | 24.8 | 32 % | **71 %** | 33.5 | **64.2** | 68 % | **129 %** |
| 3 h | 19.5 | 59 % | **76 %** | 58.3 | **63.0** | 117 % | **127 %** |

**The made-up history** (17 markets forecast at each lead):

| Lead | MAE | In range: before | In range: **after** | Width: before | Width: **after** | Width ÷ actual: before | Width ÷ actual: **after** |
|---|---|---|---|---|---|---|---|
| 72 h | 6.0 | 29 % | **71 %** | 6.8 | **19.2** | 24 % | **67 %** |
| 24 h | 5.1 | 53 % | **71 %** | 10.8 | **16.4** | 38 % | **57 %** |
| 3 h | 4.5 | 59 % | **88 %** | 7.6 | **16.1** | 27 % | **56 %** |

**Reading it:**
- **The 75 % is met** on Gusto (71–76 %) and close on the made-up history (71–88 %).
- **The made-up history overshoots at 3 h** because its late forecasts are already accurate.
- **Gusto's range is wide.** About 64 units on a 50-unit median market (≈ 1.3 × the final total) is what it takes to catch three in four
  of Gusto's markets with today's history. The point estimate's error (WAPE about 50 % a day ahead) is the limit, not the range. It should
  narrow as history grows and as the sold-out log replaces guesses.
- **Why Gusto's 3 h range barely changes** (58 → 63 units): forecast-3's middle-of-Eᵣ range was already wide that late. The new rule
  mostly widens the early leads, which had been far too narrow (32 %).

The full Gusto table (every level, and 0 h: 73 % in range, width 51) is in `docs/forecast-4/backtest-gusto.json`.

## 4 · The updated tests (harness `scripts/forecast-3.cjs`, 58/0)

**New or re-pinned for forecast-4, each re-pin with a dated note:**
- **The range by hand.** Bᵣ = 13, 18, 23 → spread 21 − 15 = 6 → 3 markets (< 5) → half = 2.05 × 6 ÷ 2 × 1.15 = 7.07 → **11–25** around E = 18
  (never below the 8 ahead). E itself is unchanged at 18.
- **forecast-3's range is still selectable:** 16–18, with the same E.
- **`rangeBounds`:** under 5 markets the range is exactly × 1.15 wider; the low never goes under the units ordered ahead.
- **A late confirm:** Bᵣ = 13, 18, 30 → spread 10.2 → **8 (the ahead floor) – 30**.
- **The calibration file is current:**
  - the constants equal `calibration.json`'s choice;
  - the made-up history's own choice, recomputed now, is the recorded 2.00 / 1.10, from the same 27 + 24 forecasts;
  - its in-range under the chosen numbers matches the recorded figures;
  - both datasets alone agree on the multiplier (±0.1), and the chosen factor lies between theirs.
- **The made-up back-test now:** 65–90 % in range at 72, 24 and 3 h, against forecast-3's 29–59 %, with **MAE identical**, so the point
  estimate is unchanged.
- **Staff through the real route:**
  - the prep with its order and line notes ("allergy: nuts", "Call on arrival"), the market note and the weather;
  - `withheld: ["forecast"]`;
  - the forecast's history is never read, but the notes are.
- **The `forecasting` key switched off:** the prep still comes and the forecast is `null`. This test is unchanged from forecast-3, and is
  decision 2's test.

**The related harnesses:** 72 swept harnesses read or bundle the manage route, `lib/forecast`, `lib/features` / `FEATURES`, `harnesses.json` or the runner, or touch
the weather. They were run through `run-harnesses.cjs --list=…` on `cb1481f2`.
- **65 pass**, including forecast-2, forecast-3, inbox-2, reviews-weather-1, audit-fixes, plan-features-config and features-list-1.
- **7 fail, every one in forecast-3's full-sweep baseline of 20,** at the same counts where recorded: country-settings-parity (the admin
  "📥 Inbox" tab), cwv-2 (42/2), costs-accounts-1, faq-1, tidy-1, billing-1 (130/1) and till-pack-2 (`origin/main`).
- **None is from this work.

## 5 · What's committed, and what waits for the deploy

**`cb1481f2`** contains:
- `lib/forecast/forecast.ts`: the calibrated range, `rangeBounds`, `spread` and `raw`.
- `lib/forecast/backtest.ts`: width, `calibrationRecords`, `scoreRange` and `calibrateRange` (minimax).
- `lib/forecast/outlook.ts`: staff.
- `app/api/manage/route.ts`: the comment.
- `scripts/forecast-3.cjs`: the tests.
- `scripts/forecast-3-proofs.cjs`: `--calibrate`, and the `--proof` staff check updated but not run.
- `scripts/_forecast-madeup.cjs`: the shared made-up history.
- `scripts/harnesses.json`: `_forecast-madeup.cjs` among the shared modules.
- `docs/forecast-4/calibration.json`: the choice and its figures, with no orders, names or customer data.

**Earlier commits this builds on:**
- `0b79ad23` and `1634ffbe` (forecast-3);
- `7df60d62` and `c3897edf` (forecast-2).

**Not committed:** this report, `docs/forecast-4/{calibrate.log, backtest-gusto.log, backtest-gusto.json}`, and forecast-3's docs.

**Waits for the deploy:** all of it is code:
- the outlook action;
- staff's notes in it;
- the calibrated range;
- forecast-3's and forecast-2's actions.

Nothing in the database changed.

## 6 · Flags

1. **The small-sample factor is a compromise between the two datasets** (§3.2). Minimax gives 1.15; Gusto's own history alone would give
   1.80. That would catch 76 % rather than 67 % of Gusto's forecasts made from 3–4 markets, but 92 % on the made-up history. It's a one-number
   change (`RANGE_SMALL_FACTOR`) if you'd rather the real history win where they disagree.
2. **The range is wide on Gusto** (about 1.3 × the final total) because the point estimate's error is large with this little history. The
   calibration makes the range honest, not narrow. Re-run `--calibrate` once more markets, sold-out times and weather exist.
3. **The rolled-back test-kitchen proof was not run** this time: it inserts rows, and this prompt allows reads only. Its staff check is
   updated to the new rule. The real-route harness and the read-only Gusto runs cover the changed code.
4. **`spread` is a new field** in each forecast (the units the range is built on). `raw` appears only when the back-test asks for it.
5. Nothing in the prompt arrived garbled, and no instruction contradicted another.
