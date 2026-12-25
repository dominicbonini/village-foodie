# forecast-ui-1 — report (24 December 2026; Q1 = B applied 25 December 2026)

Branch `batch-2`. Commits:
- `c2385518`: code, words, harnesses and migrations.
- `23274589`: the time range stays on one line on a phone.
- `5f602093`: reference manual V17.23.
- `348ac840`: the first version of this report.
- **`f2de4691` (25 Dec): Q1 = B.** The panel no longer repeats the market's venue, date and time; checks pinned; manual V17.24.

Local `main` is level with `batch-2` (`f2de4691`, plus this report's commit). Nothing was pushed or deployed.

## 1 · Summary

- **Forecast model 2 is shipped (`lib/forecast/outlook.ts` `MODEL = 'v2'`).**
  - On Pizzeria Gusto's back-test it beats the current model (model 1) on the orders total and on dishes at every lead time:
    - orders error at 24 h: 8.96 vs 10.49;
    - dishes error at 24 h: 1.17 vs 1.21.
  - Coverage is about 75 %.
- **Accuracy is now recorded automatically.**
  - Migration 20261183 (the `forecast_snapshots` table and the `forecast_accuracy` view) has been **run**.
  - A cron route takes each market's forecast at its start and adds the actual figures after it closes.
- **Forecasting is on Pro / Unlimited only.**
  - Migration 20261184 (pay-as-you-go `forecasting` = false) is written and committed. It must be **run AFTER the deploy** (see §7).
  - The prep stays on every plan. The trial keeps forecasting.
- **The dashboard has a "Next market" panel before a market starts.** It has three views:
  - the full forecast;
  - a new pitch (fewer than 3 comparable markets);
  - the prep only, for staff and for plans without forecasting.
- During a live market nothing changes on the service screen.
- The new words are in every used language.
- **Q1 is decided: B, applied on 25 December (§8).**
  - The panel no longer shows the market's venue, date and time. The event bar above already shows them, so the event-once rule holds.
  - It keeps the "Next market" label, the weather and everything else.
  - Re-checked at 390 px and 1280 px.

## 2 · Garbled input or contradictions

- No part of the brief arrived garbled.
- **One contradiction with an earlier rule of yours (not inside this brief):**
  - The brief asks for "next market name, date, time and weather" in the panel, and for "Based on your previous markets at {place}…".
  - event-once-1 (14 December) says the event shown in the event bar must never appear anywhere else on the same screen.
  - I first built it as this brief said and asked you (Q1).
  - **You chose B on 25 December**, and it is applied (§5, §8).
- **The agreed mockups (laptop, phone, new-pitch) were not on disk.** I searched docs/ and Downloads. The panel follows the brief's written description. Please compare the screenshots in `docs/forecast-ui-1/` (§5) with the mockups.

## 3 · Part 1: the forecast method (model 2, `lib/forecast/forecast2.ts`)

Model 1 (`lib/forecast/forecast.ts`) is kept unchanged beside model 2. Its only change is that each line now carries its order key, so model 2 can count orders. Each numbered item below is the brief's point of the same number.

1. **Market kind, automatic.**
   - Kinds: regular pitch (`regular_pitch_id`, or the same place repeating), one-off, or private (never history).
   - Comparison markets, in order of preference: same kind and same place → same kind and weekday → same place → weekday → all.
   - Still the last 8 markets, with a minimum of 3.
2. **Recency.** Weight 0.92 per market further back (1, 0.92, 0.85, …), applied through weighted medians and quantiles. Nothing is dropped for age alone.
3. **Ahead-order pace.** Confirmed: the pace already compares orders placed at the **same lead time** before past markets' starts. Unchanged.
4. **Dishes.** Confirmed: per-dish figures use item **quantities** per market (`lines.ts`), not the share of orders containing a dish. Model 2's dish estimate is the weighted median, across markets, of that market's estimate × the dish's share of its units.
5. **Sold-outs** (from `forecast_change_log`):
   - **Lost units = the dish's sales rate before it ran out × the trading time left, capped at ×2.**
   - Only a true sell-out raises demand. That means stock reached zero, or the stock limit was reached by orders.
   - Never raised:
     - "temporarily unavailable", where the dish came back on before the end;
     - "not offered", where it was off before the start and the limit was not reached;
     - market pauses.
   - A dish already sold out at the start is raised to the cap.
   - An older sell-out with no log time is marked "time estimated".
   - Removed dishes are not forecast.
6. **Market length.** The at-market part of each comparison market is scaled by hours traded (this market's hours ÷ that market's hours, clamped to 0.5–2).
7. **Unusual markets** are left out, and the reason is recorded and shown in Show details:
   - **closed early:** closed at least 45 minutes **and** at least 25 % of its hours before the end;
   - **orders stopped:** at least 5 orders at the market, with the last one before 40 % of its hours;
   - **outlier:** only when there are at least 8 markets; its orders are above 8× or below ⅛ of the median of the others.
   - I set these from Gusto's markets and chose the outlier multiple among 4/5/6/8/10×. Below 8× it threw out Gusto's real small markets and pushed every forecast up.
8. **Holidays.** Recorded on the outlook and on the snapshot, and **not used in the arithmetic**.
   - Data: offline, from the python `holidays` package 0.83 (MIT). National days only, 2025–2028, 209 countries.
   - Files: `lib/forecast/holidays-data.json`, regenerated by `scripts/forecast-holidays-gen.py`. No new external API.
   - GB uses the UK-wide list, so England-only days (Easter Monday, the Summer bank holiday) are not marked. This is an open item.
9. **Accuracy, automatic.** `forecast_snapshots` keeps, for each market:
   - the forecast as it stood at the start: orders and per-dish figures with ranges, kind, level, history label, holiday and model;
   - from at least 30 minutes after the end, the actual orders and units per dish.

   The view `forecast_accuracy` gives MAE, bias, range coverage and range width per truck and per market kind, for orders and for dishes. It runs from the cron `/api/cron/forecast-snapshots` every 15 minutes, which starts with the deploy. Demo and private markets are skipped. Ranges are calibrated **separately** for orders and for dishes, aiming at about 75 %:
   - orders: × 2.45, and × 1.1 more when there are fewer than 5 markets;
   - dishes: × 0.9, and × 1.3 more when there are fewer than 5 markets.
10. **Back-test:** §4.

**History label** (on screen):
- **"Good history":** at least 5 comparison markets at the same place.
- **"Some history":** 3–4 at the same place, or at least 5 on the same weekday.
- **"Early estimate":** everything else. Its line reads "Based on limited trading history…".

**Headline and dishes.** The headline is now **orders** ("Expect 70–95 orders"). Dishes stay in units. Model 2 does not forecast option splits (for example, olives on a margherita). The prep still shows the options ordered so far.

## 4 · Back-test (read-only, rolling, no future leakage) and the decision

`scripts/forecast-ui-1-proofs.cjs --backtest`:
- It reads only (one read-only transaction; every statement logged to `docs/forecast-ui-1/sql.txt`).
- Each market is forecast only from the markets before it, using only its own orders placed by that lead time.
- All three methods are scored on the same set of markets.
- Gusto: 70 markets, 52 with a start time and orders, 49 scored. None were on a regular pitch, and 8 had a logged sell-out.
- Output: `docs/forecast-ui-1/backtest.json` and `docs/forecast-ui-1/calibration.json`.
- Method names in the tables: "Average" is a simple average of the last 8 markets; "Current" is model 1; "New" is model 2.

**Pizzeria Gusto (49 markets; dish rows = 1,542 dish forecasts):**

| Lead | Measure | Method | MAE | Bias | Range coverage | Range width (vs actual) |
|---|---|---|---|---|---|---|
| 24 h | orders | Average | 10.92 | −1.20 | 53 % | 19.0 (94 %) |
| 24 h | orders | Current | 10.49 | −0.86 | 76 % | 27.5 (136 %) |
| 24 h | orders | **New** | **8.96** | +1.82 | 76 % | 28.4 (140 %) |
| 24 h | dishes | Average | 1.26 | −0.07 | 78 % | 2.1 |
| 24 h | dishes | Current | 1.21 | −0.07 | 73 % | 2.1 |
| 24 h | dishes | **New** | **1.17** | −0.18 | 71 % | 1.7 |
| 72 h | orders | Current / **New** | 10.51 / **8.96** | −0.84 / +1.82 | 76 % / 76 % | 27.8 / 28.5 |
| 72 h | dishes | Current / **New** | 1.21 / **1.18** | −0.08 / −0.18 | 74 % / 71 % | 2.2 / 1.8 |
| 3 h | orders | Current / **New** | 9.37 / **8.08** | −2.71 / −0.08 | 67 % / 78 % | 23.4 / 26.0 |
| 3 h | dishes | Current / **New** | 1.03 / **0.99** | +0.01 / −0.02 | 74 % / 78 % | 2.0 / 1.9 |
| At the start | orders | Current / **New** | 8.65 / **7.67** | −1.92 / +0.45 | 71 % / 80 % | 23.1 / 27.8 |
| At the start | dishes | Current / **New** | 0.93 / **0.90** | +0.12 / +0.09 | 72 % / 82 % | 1.6 / 1.8 |

The simple average does not depend on lead time, so its figures are the same at every lead.

**Made-up history (17 markets, 74 dish forecasts; for comparison only):**
- Orders: about equal. At 24 h, 4.82 New vs 4.94 Current.
- Dishes: New is **slightly worse**: 2.28 vs 2.23 at 24 h, and 2.18 vs 2.12 at the start.
- Coverage there is higher than on Gusto (orders 94–100 %), because the made-up history is smoother. The ranges were set on Gusto's real history, as in forecast-5.

**What each rule does on Gusto** (New at 24 h with that rule switched off; with every rule on it is orders 8.96 / dishes 1.17):

| Rule switched off | Orders MAE | Dishes MAE |
|---|---|---|
| Hours scaling | 9.55 | 1.21 |
| Unusual markets | 9.39 | 1.21 |
| Recency | 9.02 | 1.18 |
| Market kind | 8.94 | 1.14 |
| Sold-out rule | 8.88 | 1.16 |

- Hours scaling and leaving out unusual markets do most of the work, and recency helps a little.
- Market kind and the sold-out rule are neutral to very slightly worse on Gusto. Gusto has no regular pitches and only 8 logged sell-outs, so there is little for either to act on.
- I kept both because the brief asks for them and they act on data Gusto doesn't have yet. Switching either off is one option in `Forecast2Options.rules`.

**Decision: ship model 2** (`MODEL = 'v2'`). It is at least as good as the current model on the orders total and on dishes at every lead on Gusto, which is the brief's bar.

Caveats:
- the range factors were chosen on Gusto, so its coverage figures are in-sample. Recalibrate from `forecast_accuracy` once real markets have been recorded (open item 162);
- New is slightly worse on dishes on the made-up history.

## 5 · Part 2: the screens

**Where:**
- The panel sits in the dashboard's Orders tab, above the counts (`components/dashboard/NextMarketPanel.tsx`, mounted with `key={eventId}`).
- It shows only for the selected market when it is approved and its start is still ahead (that day or the days before).
- The panel's own timer hides it at the start time.
- It never shows on demo trucks or in the walk-through.
- During a live market it is not rendered and the outlook is not asked, so the service screen is unchanged.

**Owners and managers with forecasting:**
- the header: "Next market" and the weather, plus a public holiday if there is one.
  - **Q1 = B (25 Dec):** the market's venue, date and time are NOT in the panel. The event bar directly above shows them.
  - The based-on line below still names the place ("…at Market Square…"), as you asked to keep everything else.
- **"Expect 70–95 orders"**;
- "Based on your previous markets at {place} and the orders received so far." (or the limited-history line);
- the history label;
- "Orders so far";
- "Expected sales by dish" rows, each with "{n} ordered", the range and "ran out last time";
- "Show details", which lists: markets compared (how many, with their orders), recent forecasts against what happened, sell-out adjustments, markets left out and why, and the weather;
- the MET credit;
- "Notes from last time", with "+ Add a note" (the existing market notes).

**New pitch / fewer than 3 comparable markets:**
- "First market here", shown when there is no earlier market at this place;
- "No forecast yet";
- "We need a few markets here first. Your forecast starts after your third market at this pitch.";
- the "Ordered so far" list.

**Staff, and plans without forecasting:**
- the prep (ordered so far per dish), the weather and the notes;
- no number, no history label, no upsell.

**Plans:**
- Forecasting is Pro / Unlimited through 20261184 (after the deploy). The trial keeps it.
- It is hidden from the pricing cards (`ADDED_FEATURE_BULLETS`), so the pricing and features pages are unchanged.

**Words:**
- `dashboard.nextMarket` has 42 keys in `messages/en-GB.json`.
- It is translated into all 54 used bases. The five unused bases were left alone.
- Regional overrides:
  - es-MX ("Agregar", "Clima"), with voseo for es-AR/UY/PY ("Agregá", "Intentalo");
  - en-US: "spot" for "pitch", as en-US already uses.
- Back-translations are in `docs/i18n/back/`. `split-messages --check` passes.
- In languages where a noun changes with the number, the number keys are worded as labels (for example "Expected orders: 70–95") so they read right for any number.
- Words a native speaker should look at, from the translators' notes:
  - fr "Commandé : {n}";
  - ru-KZ «ярмарка» (fair) for "market", where «выезд» (a trading trip) might read better;
  - bn/ne short "বাজার" / "बजार" for "market";
  - ms "pasar" for "market";
  - ja 出店 (stall) for "market";
  - uk `soldOutRow` uses the neuter verb form, which may not match the dish's gender.

**Screenshots** (`docs/forecast-ui-1/`, git-ignored like all docs images):
- `screens-<state>-<390|1280>.png`: the viewport;
- `…-panel.png`: the whole panel (all re-shot on 25 Dec after Q1 = B);
- `screens-details-<w>-end.png`: the details, scrolled to the end.

## 6 · Part 3: checks

**UI** (`scripts/forecast-ui-1-screens.cjs`):
- Setup: the real dashboard on the dev server I started, with ONE headless Chromium closed after the run, at 390 and 1280 px.
- Every API call was answered from fixtures (a made-up GB copy of the test truck). No database writes, and no real truck opened.
- **154 passed, 0 failed** (25 Dec, after Q1 = B; it was 128/0 on 24 Dec). States checked: the panel before a market, Show details, the new pitch, staff, a plan without forecasting, and live.
  - At each width: nothing sticks out of the panel; nothing covers its parts (hit test); no sideways scroll; no page error; the exact words.
  - Live: no panel, and the outlook is never asked.
  - **Q1 = B checks (new):**
    - no venue heading, and neither the market's own date nor its time range anywhere in the panel;
    - the header is "Next market" plus the weather;
    - on the new-pitch and prep-only panels, the venue appears nowhere.
- The harness now also resets the dashboard's inner scroller after the hit test, so the phone shots start at the top.
- One fix came out of this: on a phone the time wrapped as "17:00–" / "21:00". It now stays on one line (23274589).
- The round "N" in the phone shots is Next.js's dev-only badge, not part of the page.
- The real test truck has no upcoming approved market (18 cancelled, 1 closed today). That is why I used fixtures rather than creating a market on it.

**The service screen is unchanged:** `scripts/event-once-1-screens.cjs` (Chromium, 390 / 1280) passed 397/0 on 24 Dec and again on 25 Dec after Q1 = B.

**New harness** `scripts/forecast-ui-1.cjs`: **63 passed, 0 failed**. That is 62 on 24 Dec, plus one Q1 = B pin: no venue heading, no date/time line, and the weather on its own line. It covers:
- model 2's rules;
- the sold-out cases;
- unusual markets;
- holidays;
- the outlook for owner, staff and a plan without forecasting;
- snapshot and actual;
- the wiring, the words, the cron and both migrations.

**Existing harnesses:**
- I ran 155 harnesses that touch lib/forecast, plans/features, vercel.json, the dashboard page or the message files, one at a time.
- The 100 failing ones were each re-run against a clean worktree of HEAD (the commit before this work) and their failure lines compared.
- **Result: no new failures remain.**

| Harness | New failure | What I did |
|---|---|---|
| plans-data-model | "no code compares a truck's plan to a literal key" (snapshots.ts) | **Fixed in code**: demo trucks are detected with `isDemoIdentifier` instead of the plan. Back to its baseline (29 failures, all old). |
| till-pack-4 I7, till-pack-5-6 H6/H7 | their "nothing else changed" checks count uncommitted files | Pass once committed: till-pack-4 56/0, till-pack-5-6 61/3 (= baseline). |
| forecast-2 ×1 | "no component mentions the notes" | **Re-pinned**: the Next market panel is the agreed screen for notes. Now 38/0. |
| forecast-3 ×3 | (a) the outlook's forecast shape (model 1 → model 2); (b) "no plan_features row for forecasting"; (c) "no component uses the outlook" | **Re-pinned** for the agreed change: (a) model 2's level, compared markets, units and dishes (no option split); (b) only 20261184 writes it and the card bullet is hidden; (c) only the panel uses it. Now 59/0. |
| messages-split | none (one more pass, same 3 old failures) | — |

- All other failures were already failing at HEAD.
- tsc: clean.
- eslint, on the changed files:
  - new files: clean;
  - the dashboard page: the same 80 errors and 30 warnings as HEAD. My first version added one (`Date.now()` during render). I fixed it by moving the start check into the panel.

**Manual: V17.23 (24 Dec), then V17.24 (25 Dec):** item 164 is marked done (Q1 = B), the panel's description in "Forecast UI 1" is corrected, and there is a changelog entry. V17.23 added:
- New section "Forecast UI 1".
- §92 updated.
- Changelog entry.
- New open items 157–164: run 20261184 after the deploy; the pricing pages say nothing about forecasting; a future festival tag; a native check of the words; GB regional holidays; recalibration; the missing mockups; Q1.

## 7 · Database

**Run (by me, via `scripts/db-migrate.cjs`, committed file `c2385518`): `20261183_forecast_ui_1_snapshots.sql`.**
- The script reported "one transaction, no error".
- It also triggered its usual marketing revalidate on www.hatchgrab.com (countries, plans, faq; stale-while-revalidate).

```sql
create table if not exists public.forecast_snapshots (
  id              bigint generated always as identity primary key,
  truck_id        text not null references public.trucks(id) on delete cascade,
  event_id        uuid not null references public.truck_events(id) on delete cascade,
  model           text not null check (model in ('v1', 'v2')),
  status          text not null check (status in ('ok', 'not_enough_history', 'no_start')),
  market_kind     text check (market_kind in ('regular', 'one_off', 'private')),
  level           text,
  history_label   text check (history_label in ('good', 'some', 'early')),
  markets_used    integer,
  taken_at        timestamptz not null default now(),
  as_of           timestamptz not null,
  orders_ahead    integer,
  orders_expected integer,
  orders_low      integer,
  orders_high     integer,
  dishes          jsonb not null default '[]'::jsonb check (jsonb_typeof(dishes) = 'array'),
  holiday         text,
  holiday_known   boolean not null default false,
  actual_orders   integer,
  actual_dishes   jsonb check (actual_dishes is null or jsonb_typeof(actual_dishes) = 'object'),
  actual_at       timestamptz,
  constraint forecast_snapshots_event_key unique (event_id)
);
create index if not exists forecast_snapshots_truck on public.forecast_snapshots (truck_id, as_of);
create index if not exists forecast_snapshots_awaiting on public.forecast_snapshots (as_of) where actual_at is null;

alter table public.forecast_snapshots enable row level security;
revoke all on public.forecast_snapshots from public, anon, authenticated;

create or replace view public.forecast_accuracy with (security_invoker = true) as
with s as (
  select truck_id, coalesce(market_kind, 'one_off') as market_kind, orders_expected, orders_low, orders_high, actual_orders, dishes, actual_dishes
  from public.forecast_snapshots
  where status = 'ok' and actual_at is not null and orders_expected is not null and actual_orders is not null
), d as (
  select s.truck_id, s.market_kind, (x->>'expected')::numeric as expected, (x->>'low')::numeric as low, (x->>'high')::numeric as high,
    coalesce((s.actual_dishes->>(x->>'key'))::numeric, 0) as actual
  from s cross join lateral jsonb_array_elements(s.dishes) as x
), t as (
  select truck_id, coalesce(market_kind, 'all') as market_kind, count(*)::int as markets,
    round(avg(abs(orders_expected - actual_orders)), 1) as orders_mae,
    round(avg(orders_expected - actual_orders), 1) as orders_bias,
    round(avg(case when actual_orders between orders_low and orders_high then 1 else 0 end), 2) as orders_coverage,
    round(avg(orders_high - orders_low), 1) as orders_width
  from s group by grouping sets ((truck_id, market_kind), (truck_id))
), u as (
  select truck_id, coalesce(market_kind, 'all') as market_kind, count(*)::int as dish_forecasts,
    round(avg(abs(expected - actual)), 2) as dish_mae,
    round(avg(expected - actual), 2) as dish_bias,
    round(avg(case when actual between low and high then 1 else 0 end), 2) as dish_coverage,
    round(avg(high - low), 2) as dish_width
  from d group by grouping sets ((truck_id, market_kind), (truck_id))
)
select t.truck_id, t.market_kind, t.markets, t.orders_mae, t.orders_bias, t.orders_coverage, t.orders_width,
  u.dish_forecasts, u.dish_mae, u.dish_bias, u.dish_coverage, u.dish_width
from t left join u using (truck_id, market_kind);

revoke all on public.forecast_accuracy from public, anon, authenticated;

do $$
begin
  if (select relrowsecurity from pg_class where oid = 'public.forecast_snapshots'::regclass) is not true then
    raise exception 'forecast-ui-1: RLS is not on for forecast_snapshots';
  end if;
  if has_table_privilege('anon', 'public.forecast_snapshots', 'select') or has_table_privilege('authenticated', 'public.forecast_snapshots', 'select')
     or has_table_privilege('anon', 'public.forecast_accuracy', 'select') or has_table_privilege('authenticated', 'public.forecast_accuracy', 'select') then
    raise exception 'forecast-ui-1: anon / authenticated can read the snapshots';
  end if;
end $$;
```

**Verified (read-only, Supabase MCP):** snapshots 0, RLS true, accuracy rows 0, anon cannot read.

```sql
select (select count(*) from public.forecast_snapshots) as snapshots, (select relrowsecurity from pg_class where oid = 'public.forecast_snapshots'::regclass) as rls, (select count(*) from public.forecast_accuracy) as accuracy_rows, has_table_privilege('anon','public.forecast_snapshots','select') as anon_can_read;
```

**NOT run: `20261184_forecast_ui_1_plans.sql`. Run it straight AFTER the deploy.**
- Run before the deploy, it would turn forecasting off for pay-as-you-go trucks while the old code is still live.
- Its SQL:

```sql
insert into public.plan_features (plan_key, feature, enabled) values ('payg', 'forecasting', false)
on conflict (plan_key, feature) do update set enabled = excluded.enabled, updated_at = now();
do $$
begin
  if (select count(*) from public.plan_features where feature = 'forecasting' and plan_key = 'payg' and enabled = false) <> 1 then
    raise exception 'forecast-ui-1: the payg forecasting row is not there';
  end if;
  if (select count(*) from public.plan_features where feature = 'forecasting' and plan_key <> 'payg') <> 0 then
    raise exception 'forecast-ui-1: another plan has a forecasting row, refusing';
  end if;
end $$;
```

**Read-only SQL run during the work (Supabase MCP):**

```sql
select e.truck_id, e.status, count(*) as markets, min(e.event_date) as first, max(e.event_date) as last,
  count(*) filter (where e.regular_pitch_id is not null) as on_pitch
from public.truck_events e
where e.truck_id in ('test-truck','pizzeria-gusto') and e.event_date >= current_date - 1
group by 1,2 order by 1,2 limit 20;
```

```sql
with m as (
  select e.id, e.event_date, e.start_time, e.end_time, e.closed_at,
    ((e.event_date + e.start_time) at time zone 'Europe/London') as s,
    ((e.event_date + e.end_time + case when e.end_time <= e.start_time then interval '1 day' else interval '0' end) at time zone 'Europe/London') as en
  from public.truck_events e
  where e.truck_id = 'pizzeria-gusto' and e.status in ('confirmed','open','closed') and not coalesce(e.is_private,false)
    and e.event_date < current_date and e.start_time is not null and e.end_time is not null
), o as (
  select m.id, count(*) as orders,
    count(*) filter (where coalesce(x.placed_at, x.created_at) >= m.s) as at_market,
    max(coalesce(x.placed_at, x.created_at)) as last_order
  from m join public.orders x on x.event_id = m.id and x.status in ('confirmed','modified','cooking','ready','collected')
  group by m.id
)
select m.event_date, round(extract(epoch from (m.en - m.s))/3600.0, 1) as hours,
  round(extract(epoch from (m.closed_at - m.en))/60.0) as closed_vs_end_min,
  o.orders, o.at_market,
  round(extract(epoch from (o.last_order - m.s)) / nullif(extract(epoch from (m.en - m.s)),0) * 100) as last_order_pct
from m left join o on o.id = m.id order by m.event_date limit 80;
```

```sql
select string_agg(country_code, ',' order by country_code) as enabled, count(*) from public.country_settings where enabled = true;
```

```sql
select key, name, is_public, is_trial, active from public.plans order by key limit 20;
```

```sql
select id, plan, country, feature_overrides ? 'forecasting' as has_override from public.trucks where id in ('test-truck','pizzeria-gusto') limit 2;
```

```sql
select count(*) filter (where question_en ilike '%forecast%' or answer_en ilike '%forecast%' or answer_en ilike '%predict%') as faq_mentions,
  (select count(*) from public.comparison_features where key ilike '%forecast%' or coalesce(hatchgrab_source,'') ilike '%forecast%') as comparison_rows
from public.faq_items where status = 'published';
```

**The back-test's reads** (`scripts/forecast-ui-1-proofs.cjs`, inside `begin read only; set lock_timeout = '2s'; set statement_timeout = '10s'; … rollback;`, Gusto only, paged 1,000 rows; full log with parameters in `docs/forecast-ui-1/sql.txt`):

```sql
select t.id, t.preorder_open_rule, t.country,
  case when nullif(t.timezone, '') is not null then t.timezone else (select cs.default_timezone from public.country_settings cs where cs.country_code = t.country) end as tz
from public.trucks t where t.id = $1;
select id, truck_id, event_date, start_time, end_time, status, venue_name, postcode, venue_id, truck_place_id, is_private, van_id, confirmed_at, opened_at, closed_at, regular_pitch_id from public.truck_events where truck_id = $1 and event_date >= $2 and event_date <= $3 order by event_date asc, id asc limit 1000 offset 0;
select order_key, event_id, status, items, deals, line_notes, slot, notes, source, placed_at, created_at, customer_email from public.orders where truck_id = $1 and event_id = any($2) and status = any($3) order by order_key asc limit 1000 offset 0;
select id, name, is_active, default_stock from public.menu_items_db where truck_id = $1 order by id asc limit 1000 offset 0;
select kind, event_id, ref_id, ref_name, old_value, new_value, changed_at from public.forecast_change_log where truck_id = $1 and kind = $2 order by changed_at asc limit 1000 offset 0;
select kind, event_id, ref_id, ref_name, old_value, new_value, changed_at from public.forecast_change_log where truck_id = $1 and kind = $2 and event_id = any($3) order by changed_at asc limit 1000 offset 0;
select event_id, item_name, available, stock_count from public.event_item_stock where truck_id = $1 and event_id = any($2) order by item_name asc limit 1000 offset 0;
```

### Undo (only if Dominic asks)

20261183:

```sql
drop view public.forecast_accuracy;
drop table public.forecast_snapshots;
```

20261184 (only if it has been run):

```sql
delete from public.plan_features where plan_key = 'payg' and feature = 'forecasting';
```

## 8 · Decisions and open points

**Q1 — decided: B (your answer, 25 December 2026).**
- **Changed in `components/dashboard/NextMarketPanel.tsx`:**
  - the venue heading and the date/time line are gone;
  - the weather now has its own line under "Next market";
  - `formatTime` is no longer used.
- Kept: the "Next market" label, the weather, a holiday, the history label or "First market here", and everything below.
- The based-on line still reads "Based on your previous markets at {place}…".
- Past markets' rows in Show details still list their own dates and venue. Those are other markets.
- **Pins:**
  - `scripts/forecast-ui-1.cjs`: source check.
  - `scripts/forecast-ui-1-screens.cjs`: on screen, at 390 and 1280 px.
- No database change.

**Open items (manual 157–164):**
- **157** Run 20261184 after the deploy. The snapshot cron starts with the deploy.
- **158** The pricing / features / FAQ / comparison pages say nothing about forecasting: no feature row, no card bullet, 0 FAQ and 0 comparison mentions. Wording and any upsell are your call.
- **159** A future "festival" market tag. Today a festival is a one-off market, and the outlier rule may leave a huge one out of history.
- **160** A native speaker's look at the nextMarket words (§5).
- **161** GB holidays are UK-wide only (no England-only days).
- **162** Recalibrate the ranges from `forecast_accuracy` once real markets have been recorded.
- **163** The mockups were not on disk. Please compare the screenshots.
- **164** Q1: **done** (B, 25 Dec).

Also worth knowing:
- Model 2 doesn't forecast option splits, which model 1 did (the prep still shows the options ordered).
- Snapshots cover every trading truck's public markets, whatever the plan, so accuracy builds up for everyone. Only Pro / Unlimited / trial see the forecast.
- faq-fixes-1's Q1 (re-pin the nine old harness checks) is still separate and still open.

## 9 · Housekeeping

- caffeinate (PID 46134) was stopped before the 24 December report was written. The 25 December follow-up did not ask for caffeinate.
- The dev server I started was stopped, both times. On 25 Dec it ran for the screen checks only and was stopped after them.
- Only one headless Chromium was used at a time, closed after each check. Nothing is left running.
- The HEAD worktree used for the baseline was removed.
- Translations were done by six background agents, one at a time, nine locales each.
- Nothing was pushed or deployed.
- The untracked `docs/demo-origin-report.md` and `docs/gemini-claims-check-report.md` were left out of every commit.
