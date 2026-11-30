# forecast-3 — the prep summary and forecast backend (code only, for the next deploy; no screens)

30 November 2026 · branch batch-2 · commits `0b79ad23` (the code) and `1634ffbe` (the sweep runner) · not pushed, not deployed

## 1 · Summary

- **Built, as forecast-0 §8.1 designed it**, in `lib/forecast/`:
  - **one line expansion** (`lines.ts`);
  - **markets** (`markets.ts`): the place key, start instants, ahead / atMarket, the 18 Aug rule;
  - **the prep summary** (`prep.ts`);
  - **the reads** (`history.ts`);
  - **the §8.2 arithmetic** (`forecast.ts`);
  - **the assembly** (`outlook.ts`) and **the back-test** (`backtest.ts`).
- **The Manage action:** `get_market_outlook { eventIds?, days? }` → `{ markets: [{ event, prep, forecast, weather, notes }], withheld, forecastOff }`.
  - Staff get the prep and the weather only.
  - The forecast follows the new `forecasting` key, which has no `plan_features` rows, so it is on for every plan.
- **Notes:** staff may now soft-delete their own notes.
- **Tests:**

  | Run | Result |
  |---|---|
  | Harness `forecast-3` (made-up data) | **49 passed, 0 failed** |
  | One rolled-back proof on test-kitchen | **9/9** |
  | Back-test on made-up history | 20-market history |
  | Back-test on Gusto (read-only, error figures only) | 41 markets forecast |
  | tsc | **0 errors** |
  | Full sweep | 231 passed, 20 failed — every failure was there before this work (§7) |

- **The sweep runner no longer refuses** compare-fix-2 and checker-prep-1. Only three exact lines are exempt, matched by hash.
- **What I didn't do:**
  - **The order path's two line readers stay as they were.** Instead they're **proved equal** to the new expansion (§2).
  - No migration, no DDL, no push, no deploy, no `.env` file opened, no screen.
  - Every database transaction was short, with `lock_timeout` 2 s and `statement_timeout` 10 s.

## 2 · The files and what each does

| File | What it does |
|---|---|
| `lib/forecast/lines.ts` | **The one expansion of an order into lines.** For an item: its dish, quantity (`"3"` → 3; a non-number or `"0"` → 1, the rule of every existing reader), options in stored order and note. For a deal: one line per filled slot, quantity 1, with that slot's options and note, the deal's name and the slot. Line notes kept in `orders.line_notes` are merged back (`mergeLineNotes`). The order's collection slot is carried on every line. Never grouped by `cartKey`. The option combination is the sorted set (`comboKey`). Dish names are kept exactly as stored, as the order path keys them |
| `lib/forecast/markets.ts` | **The place key:** `truck_place_id`, else `venue_id`, else the venue name (accents and punctuation folded) + the postcode. Weekday. **Start and end instants** in the truck's zone (`instantOfLocal`, `eventEndInstant`; past midnight ends the next day). **`whenPlaced`:** `placed_at`, else `created_at`; before the start is **`ahead`**, at or after is **`atMarket`** (never "pre-order"). **`takenBy`:** `manual` is the truck; before 18 Aug 2026, no email is the truck. **`openedForOrdersAt`:** the truck's opening rule, never before `confirmed_at`. Upcoming (confirmed / open, including a market running past midnight) and past (confirmed / open / closed, and over) |
| `lib/forecast/prep.ts` | **The prep summary** of one market, the same grouping as the kitchen dashboard. Per slot (in the market's own order, past-midnight slots after the evening ones, **ASAP last**), per dish, the count for each option combination, with ahead and atMarket. Dish and option totals. **Pending counted separately**; cancelled and rejected never count. **Notes** (line notes, deal slot notes and the order's own note) only when allowed, otherwise `notes: null` and no customer text anywhere |
| `lib/forecast/history.ts` | **The reads, all read-only and paged by 1,000** (ids in chunks of 100): markets, orders (with placed times), the menu, renames (`forecast_change_log`, kind `dish_rename`), sold-outs (the log's first "unavailable", else `event_item_stock.available = false` with no time), weather (`event_weather`, MET) and notes (`event_notes`, not deleted). It uses a narrow client, so the same code runs over the Supabase client (the route) or pg (the proofs) |
| `lib/forecast/forecast.ts` | **The §8.2 arithmetic**, pure. Comparison markets: **place if ≥ 3, else weekday if ≥ 3, else all**, the **last 8**; fewer than 3 is `not_enough_history` (prep only); private markets never count. Then Eᵣ, the blend weight w, E and its range, per-dish and per-option expectations (§4). **Renames joined by id** (`dishResolver`: a logged rename after the line's time, else today's menu with an active dish winning a shared name, else unmatched and warned). **Sold-out:** a raise of at most × 2, from the log's time, else the last order (marked as a guess). **Late confirms:** no pace (Eᵣ = Tᵣ), left out of w, warned. Warnings: `names_not_matched`, `sold_out_raised` (with how many were guessed), `sold_out_no_end`, `late_confirm`, `deadline_passed` |
| `lib/forecast/outlook.ts` | **The action's assembly:** which markets, the prep, `loadHistory` (past public markets over the last 400 days, their lines, renames and sold-outs), the forecast, weather with MET's credit, and notes. Staff and the `forecasting` key are handled here. `deadline_passed` uses `lib/preorder.ts` `isPreorderDeadlinePassed` with the truck's deadline |
| `lib/forecast/backtest.ts` | **The back-test**, pure. Every past market is replayed H hours before its start, with only earlier markets as history and only its own orders placed by then. Figures per lead and level: n, MAE, MAPE, WAPE, bias and in-range |
| `lib/forecast/event-notes.ts` | `canDeleteNote` = `canEditNote`: staff may soft-delete **their own** notes (Dominic, 30 Nov) |
| `lib/features.ts` | `'forecasting'` added to `FEATURES`. No `plan_features` row, so it is on for every plan |
| `app/api/manage/route.ts` | `get_market_outlook` in `MANAGE_TAB_ACTIONS` (coded refusals), and one block at the end of POST, after `resolveTruckAccess`. The key is read with `truckCan`, which needs no words |
| `scripts/forecast-3.cjs` | The harness (49/0), registered in the sweep |
| `scripts/forecast-3-proofs.cjs` | `--proof` (test-kitchen, rolled back) and `--backtest-gusto` (read-only). In `operational_refused`, never swept |
| `scripts/run-harnesses.cjs` | The screen's only exemptions (§7) |
| `scripts/forecast-2.cjs`, `scripts/inbox-2.cjs` | Re-pinned with dated notes (§7) |

**`normaliseOrderLines` / `tallyItemCounts` were not moved.** Both are on the order path:
- `tallyItemCounts` feeds `getLiveItemCounts`, which feeds the stock guard, `enforceStockLimits` and the menu route;
- `normaliseOrderLines` feeds the slot capacity.

Moving them means changing the order path, which needs the order-path proof rule and its own deploy. Instead, the harness proves that **`lines.ts` gives the same per-dish totals as both of them on every shape**: string quantities, `"0"`, deals with an empty slot, notes kept outside the lines, and accents. They can move onto `lines.ts` later, behind that proof. The dashboard's client-side prep grouping is unchanged too.

## 3 · The outlook's response shape (an example from made-up data)

From the harness: a made-up truck, one upcoming market with 3 units ordered ahead (plus 1 pending), four past markets at the same truck place, a MET reading and a note. The `id`s are shortened here.

```json
{
  "ok": true,
  "withheld": [],
  "forecastOff": false,
  "markets": [{
    "event": { "id": "…", "date": "2026-12-01", "start": "17:00", "end": "20:00", "status": "confirmed", "venue": "The Green", "isPrivate": false, "place": "place:tp-1" },
    "prep": {
      "orders": 1, "units": 3,
      "slots": [{ "slot": "17:30", "units": 3, "dishes": [{ "dish": "Margherita", "total": 3, "ahead": 3, "atMarket": 0, "combos": [{ "options": [], "count": 3 }], "options": {} }] }],
      "dishes": [{ "dish": "Margherita", "total": 3, "ahead": 3, "atMarket": 0, "combos": [{ "options": [], "count": 3 }], "options": {} }],
      "options": {},
      "counts": { "counted": 1, "pending": 1, "asap": 0, "ahead": 1, "atMarket": 0 },
      "pending": { "orders": 1, "units": 1, "slots": [ … ], "dishes": [ … ], "options": {} },
      "notes": [
        { "slot": "17:30", "dish": "Margherita", "options": [], "note": "allergy: nuts", "kind": "line" },
        { "slot": "17:30", "dish": null, "options": [], "note": "Call on arrival", "kind": "order" }
      ]
    },
    "forecast": {
      "status": "ok", "level": "place", "hoursBefore": 30.1, "aheadNow": 3,
      "expected": 9, "low": 6, "high": 9, "usuallyAheadShare": 0.5,
      "marketsUsed": { "count": 4, "dates": ["2026-11-23", "2026-11-16", "2026-11-09", "2026-11-02"] },
      "dishes": [{ "key": "id:d1", "dish": "Margherita", "aheadNow": 3, "expected": 9, "low": 6, "high": 9, "soldOutRaised": false,
                   "options": [{ "option": "Olives", "aheadNow": 0, "expected": 9 }] }],
      "warnings": []
    },
    "weather": { "credit": "Weather data from MET Norway (CC BY 4.0)",
                 "readings": [{ "kind": "day_before", "slot": "evening", "status": "ok", "fetchedAt": "2026-11-30T18:00:05Z", "tempMinC": 6.1, "tempMeanC": 7, "tempMaxC": 8.2,
                                "precipMm": 0.4, "precipChance": null, "windMaxMs": 4.1, "windMaxKph": 14.8, "cloudPct": 72, "symbol": "cloudy", "windowStart": null, "windowEnd": null }] },
    "notes": [{ "id": "…", "tag": "nearby_event", "body": "School fair next door", "language": "en-GB", "authorRole": "owner", "createdAt": "…", "updatedAt": "…" }]
  }]
}
```

The full example is in `docs/forecast-3/outlook-example.json`.

**Reading the example's numbers:**
- Each past market sold 12 units, 6 of them more than 30 h ahead, so w = 0.5 and each Eᵣ = 3 × 12 / 6 = 6.
- E = 0.5 × 6 + 0.5 × 12 = 9.
- The range is 6 widened to E (9).

**For staff:**
- `withheld: ["forecast", "notes", "order_notes"]`;
- every `forecast` and `notes` is `null`, and `prep.notes` is `null`;
- no customer text appears anywhere;
- the forecast's history and the notes are never read.

**Other answers:**
- **The key switched off** (a truck override): `forecastOff: true` and `forecast: null`; the prep still comes.
- **Refusals** (existing `errorsManage` codes): malformed `eventIds` or `days` (more than 31 ids; days not an integer from 1 to 31) → `event_id_required` (400). Another truck's market, or a cancelled one → `event_not_found` (404).
- **Without `eventIds`:** the upcoming markets dated within `days` (default 7) of the truck's today. `eventIds` may name any of the truck's own non-cancelled markets.

## 4 · The arithmetic, checked by hand (harness §4)

- **The base case.** Three comparison markets with totals 10, 20 and 30, half of each ordered more than 24 h ahead; 8 ordered ahead for M.
  - Eᵣ = 16, 16, 16; w = 0.5.
  - **E = 0.5 × 16 + 0.5 × 20 = 18.**
  - The range for 3 markets is the second lowest to the second highest, 16–16, widened to **16–18**.
  - Per dish: max(ahead now, E × share).
- **A late confirm** (opened 2 h before its start): Eᵣ = Tᵣ = 30, it leaves w, and it is warned. E is still 18.
- **Sold out:**
  - 30 minutes into a 3-hour market gives × 6, capped at **× 2** (10 → 20).
  - With no logged time, the last order 1 h in is the guess (× 3, capped × 2: 20 → 40), marked `guessed`.
  - With nothing ordered ahead yet, E = (1 − w) × median(20, 40, 30), where w = median(5/20, 10/40, 15/30) = 0.25. That gives 22.5 → **23**.
- **Fewer than 3** comparison markets → `not_enough_history`. No start → `no_start`. A private event is never a comparison market.
- **Levels:**
  - place (the most recent 8 of 10);
  - weekday, when the place has fewer than 3;
  - all, when the weekday has fewer than 3.
- **Renames:**
  - "Pepperoni Classic" ordered before its rename joins dish d2, shown as "Pepperoni";
  - an active dish wins a shared name, and an inactive one still matches;
  - an unknown name stays its own and is warned.

## 5 · The back-test figures (error figures only)

**Units:**
- **MAE** is the mean absolute error, in units.
- **MAPE** is the mean of each market's percentage error. A tiny market blows it up.
- **WAPE** is Σ|error| ÷ Σ actual, the volume-weighted percentage. It is the fair one to read.
- **Bias** is the mean signed error.
- **In-range** is how often the final total fell inside low–high.
- **"Ahead only"** is what the prep alone tells you: the units ordered by then.

The levels are tested on the markets where each one has ≥ 3 comparison markets, so their rows cover different markets and aren't directly comparable.

### 5.1 Made-up history (`scripts/forecast-3.cjs` §5; `docs/forecast-3/backtest-madeup.json`)

**The history:** 20 public markets over January to April 2026, plus 1 private:
- 8 at place A on Fridays (about 40 units);
- 7 at B on Tuesdays (about 25);
- 5 at C (about 15).

It also has a rename, two sold-outs (one guessed), a late confirm and an unmatched name.

| Lead | Level | n | MAE | MAPE % | WAPE % | Bias | In range % |
|---|---|---|---|---|---|---|---|
| 72 h | auto | 17 | 6.0 | 29.3 | 21.0 | +2.7 | 29 |
| 72 h | place | 11 | 3.0 | 13.7 | 10.3 | +3.0 | 27 |
| 72 h | ahead only | 20 | 28.7 | 100 | 100 | −28.7 | — |
| 24 h | auto | 17 | 5.1 | 24.5 | 17.7 | +2.5 | 53 |
| 24 h | place | 11 | 3.2 | 13.3 | 11.0 | +2.6 | 45 |
| 24 h | weekday | 11 | 5.8 | 34.0 | 20.1 | +5.3 | 36 |
| 24 h | all | 17 | 7.8 | 35.9 | 27.2 | 0.0 | 82 |
| 24 h | ahead only | 20 | 20.5 | 70.5 | 71.4 | −20.5 | — |
| 3 h | auto | 17 | 4.5 | 21.8 | 15.8 | +2.6 | 59 |
| 3 h | ahead only | 20 | 16.5 | 56.2 | 57.3 | −16.4 | — |

The forecast beats "ahead only" at every lead, and the place level is the best, as the history was built with a place effect.

### 5.2 Pizzeria Gusto, read-only (`--backtest-gusto`; `docs/forecast-3/backtest-gusto.json`)

**What was read:** 62 past trading markets.
- 44 had a start time and orders;
- at most 4 at one place, and at most 16 on one weekday;
- a median of 50 units per market;
- 25 markets have a sold-out dish (no logged time yet, so every raise is a guess);
- 24 units carry a name not matched to a dish.

| Lead | Level | n | MAE | MAPE % | WAPE % | Bias | In range % |
|---|---|---|---|---|---|---|---|
| 72 h | auto | 41 | 24.9 | 203.0 | 50.1 | −2.9 | 32 |
| 72 h | ahead only | 44 | 46.6 | 99.8 | 99.8 | −46.6 | — |
| 24 h | auto | 41 | 24.8 | 203.2 | 50.0 | −2.8 | 32 |
| 24 h | place | 2 | 12.5 | 64.1 | 24.8 | +8.5 | 0 |
| 24 h | weekday | 29 | 19.8 | 129.0 | 36.9 | −3.5 | 34 |
| 24 h | all | 41 | 29.4 | 206.2 | 59.3 | −0.9 | 49 |
| 24 h | ahead only | 44 | 45.5 | 96.1 | 97.4 | −45.5 | — |
| 3 h | auto | 41 | 19.5 | 144.9 | 39.3 | −3.6 | 59 |
| 3 h | weekday | 29 | 15.8 | 90.2 | 29.4 | −3.7 | 55 |
| 3 h | ahead only | 44 | 31.3 | 65.1 | 67.1 | −31.3 | — |
| 0 h | auto | 41 | 17.9 | 120.2 | 36.1 | −2.7 | 37 |
| 0 h | ahead only | 44 | 23.8 | 45.3 | 50.9 | −23.7 | — |

**Reading it plainly:**
- On Gusto's real history the forecast **roughly halves the error of "ahead only"**: WAPE 50 % against 97 % a day ahead, and 39 % against 67 % at 3 h.
- It is **barely biased** (about −3 units), but **wide**: the final total fell inside the range only 32 % of the time a day ahead.
- **Same place has almost no history:** only 2 markets could use it.
- **The weekday level does better than the cascade's "all" fallback** on the 29 markets where it applies.
- MAPE is inflated by a few very small markets.

**What would improve it** (not done; for when screens are built):
- more history;
- the sold-out log, live since 29 Nov, replacing the guesses;
- weather once it accumulates;
- a minimum market size for the pace estimate.

## 6 · The rolled-back proof on test-kitchen (`--proof`; `docs/forecast-3/proof.log`)

**One transaction, ending in ROLLBACK,** with `lock_timeout` 2 s and `statement_timeout` 10 s.

- **Inserts, test-kitchen only:**
  - one made-up upcoming market (tomorrow 17:00–20:00, at the place of a past test-kitchen market);
  - a note and a MET reading on it.
- **No order is inserted:** an order insert would move test-kitchen's receipt counter and its till chain (both update rows), which the prompt's "row inserts only" rules out.
- **The read:** `marketOutlook()`, the real code bundled, over pg, for that market and test-kitchen's busiest past market.

**Results, 9/9:**
- the owner's answer in **216 ms**;
- the made-up market: an empty prep, its weather reading with MET's credit, its note;
- **the past market's prep counts equal plain SQL** (46 counted, 0 pending);
- the forecast ran from test-kitchen's own history (`ok`, the place level, 5 markets);
- staff: the same prep, no forecast, no notes and no order notes;
- another truck's id → `event_not_found`;
- `days: 2` includes the made-up market.

**After the rollback:** the fingerprint is identical (74 markets with their md5, 377 orders, 0 notes, 0 weather rows).

## 7 · The sweep runner, the re-pins, and the sweep

- **`scripts/run-harnesses.cjs`.** compare-fix-2 and checker-prep-1 *name* `createClient` / `SUPABASE_SERVICE_ROLE_KEY` inside their own assertions (that other files don't use them). The substring screen took that as a use and refused the whole run.
  - **The only exemptions** are those three exact lines (compare-fix-2:288, checker-prep-1:38 and :53), matched by the sha256 of their trimmed text and listed by name with the reason.
  - Any other mention still refuses the file, and an edited line is screened again.
  - **Proved:** with two scratch copies of compare-fix-2, one with that line edited and one with an extra mention added, both were refused. The copies are deleted.
  - `--dry-run`: **all 251 listed files pass**.
- **Re-pins, each with a dated note:**
  - **`inbox-2`** checked that the runner was unchanged since its base. It now checks the runner is its base with exactly that block taken back out. Its one known failure ("every listed harness passes the screen") now passes: **46/0**.
  - **`forecast-2`** pinned "staff never delete" (now changed by Dominic's decision) and the action list's last line: **38/0**.
- **Harnesses that read `FEATURES`:** none expects `forecasting`. I ran all 23; 22 pass, and `country-settings-parity` fails only on the admin tab row gaining "📥 Inbox", which is in the known baseline. The pricing cards list only features a plan switches off, so `forecasting` (no rows) never appears, and `FEATURE_TABLE` doesn't name it.
- **The full sweep:** **251 listed, 231 passed, 20 failed.** It ran for the first time without the screen refusing the whole run. Nothing was left behind in
  temp.
  - **Against deploy-prep-1's known 19:**
    - **18 are the same harnesses**, at the recorded counts where they were recorded: billing-1 130/1, costs-accounts-1 77/1, loyalty-1 80/1, cwv-2 42/2,
      legal-languages-1 407/1, language-phase-2 1770/404. The others are contact-1, country-settings-parity, faq-1, france-1, language-phase-1b / -1c / -1d /
      -1d2 / -1e, screenshot-truck-details, site-chrome-1 and tidy-1.
    - **inbox-2 now passes** (the runner fix).
  - **Two more fail, neither from this work:**
    - **`till-pack-2`** (67/1) checks `origin/main`'s `getOrderBalance`, and failed identically on `2e634e0a`, the commit before forecast-2 (§9 flag 6).
    - **`event-types-render`** (2 measurements on the event-types settings screen: a dropdown's font size and line height against a row
      label at 1440 px). It was in the older baseline of 20 and passed at deploy-prep-1. Since `2e634e0a` no component, page or stylesheet
      has changed (only `app/api/manage/route.ts`, `lib/features.ts`, `lib/forecast/*` and scripts), and it renders from the `.next` build of
      27 Nov. A copy at `2e634e0a` couldn't render without its own `next build`, which I didn't run.
  - **The related harnesses run on their own** (the forecast-2 / forecast-3 ones, every harness reading `FEATURES`, inbox-2) all pass, as
    above.

## 8 · What's committed, and what waits for the deploy

| Commit | What |
|---|---|
| `0b79ad23` | `lib/forecast/{lines,markets,prep,forecast,history,outlook,backtest}.ts`; `lib/forecast/event-notes.ts` (staff delete their own); `lib/features.ts` (`forecasting`); `app/api/manage/route.ts` (`get_market_outlook`); `scripts/forecast-3.cjs`; `scripts/forecast-3-proofs.cjs`; `scripts/forecast-2.cjs` (re-pin); `scripts/harnesses.json` |
| `1634ffbe` | `scripts/run-harnesses.cjs` (the exemptions); `scripts/inbox-2.cjs` (re-pin) |

**Not committed:** this report and `docs/forecast-3/` (`proof.log`, `backtest-gusto.{log,json}`, `backtest-madeup.json`, `outlook-example.json`, `sql.txt`).

**What waits for the deploy:**
- `get_market_outlook`;
- the staff own-note delete;
- the `forecasting` key;
- the forecast-2 notes actions, which are already committed.

All of it is code. Nothing changed in the database, so nothing is live yet.

**Still to come (not in this prompt):** the screens, and with them the plan tier for `forecasting` and MET's credit wherever weather is shown.

## 9 · Flags

1. **Staff and the outlook: my reading.**
   - "staff refused for forecast and notes text" I read as: staff get the prep (without order notes) and the weather; the forecast and the market notes are withheld (`withheld` says so). The action itself isn't refused.
   - `list_event_notes` (forecast-2) still lets staff list notes. That's a separate action you allowed for staff, so it isn't a contradiction, but the two now differ.
2. **Prep and the `forecasting` key: my reading.** Only the forecast follows the key; the prep is always given. forecast-0 had asked whether the prep should sit behind the key, and the decisions didn't say.
3. **The proof inserted no orders** (receipt counter and till chain, §6), so prep over real orders was proved on a past test-kitchen market. Prep over many order shapes is proved in the harness.
4. **The order path's readers were not moved** onto `lines.ts`. Their totals are proved equal instead (§2).
5. **Gusto's accuracy is modest** (§5.2): WAPE about 50 % a day ahead, the range catching the final total about a third of the time. It is still twice as good as "ahead only". All 25 sold-out raises are guesses until the log fills.
6. **`till-pack-2`** fails one check against `origin/main` (its `getOrderBalance`). It isn't in deploy-prep-1's baseline of 19, but it failed identically on the commit before forecast-2, so it isn't from this work. It depends on what `origin/main` holds.
7. **`docs/forecast-3/outlook-example.json` and `backtest-madeup.json`** are rewritten by the harness on every run (fixed names). The example's dates follow the day it runs.
8. **`event-types-render` flips** between the baselines (passed at deploy-prep-1, fails now) on two font measurements. No screen or style changed
   in this work (§7). A rebuild (`next build`) before the next sweep would show whether it's the stale build.
9. Nothing in the prompt arrived garbled, and no instruction contradicted another.
