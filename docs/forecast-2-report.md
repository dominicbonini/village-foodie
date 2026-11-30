# forecast-2 — weather for every market (MET Norway, inside the database) and market notes

30 November 2026 · branch batch-2 · migration `supabase/migrations/20261152_forecast_2.sql` (commit `c3897edf`, applied 09:50 UTC) ·
code commit `7df60d62` (not pushed, not deployed)

## 1 · Summary

- **Weather recording is live**, with no deploy. It runs inside the shared database: pg_cron schedules the readings, pg_net calls MET Norway's
  `locationforecast/2.0/compact` endpoint, and each reading lands in `public.event_weather`. That table already existed and is
  extended, not duplicated. The schedule:
  - every evening at 18:00 UTC, a `day_before` reading for markets starting tomorrow;
  - every morning at 06:00 UTC, a `market_day` reading for today's markets;
  - another `market_day` reading at each market's midpoint (checked every 15 minutes);
  - every 5 minutes, a collect step that stores pg_net's answers.

  Markets without coordinates are skipped and counted (`no_location`). Failures are stored with their reason and only raise a WARNING.
- **Proved:**
  - A rolled-back pre-flight on made-up test-kitchen markets with made-up coordinates passed 32/32.
  - The same proofs against the live functions passed 31/31, also rolled back.
  - In both, nothing reached MET: pg_net only sends after a COMMIT, and the queued requests left with the rollback.
  - One real fetch, for Gusto's market on 2 December, came back MET 200 with all 3 hours stored. That is the only weather row written.
- **Market notes:** the table `public.event_notes` is live (0 rows; service role only). The four Manage actions
  (`add_event_note`, `update_event_note`, `delete_event_note`, `list_event_notes`) are committed on batch-2 for the next deploy.
  - Harness `forecast-2`: 38/0.
  - tsc: 0 errors.
  - Related harnesses: 47 of 54 pass; the 7 that fail fail identically on the commit before forecast-2.
- **Attribution (for the manual):** any screen that shows this weather must say **"Weather data from MET Norway (CC BY 4.0)"**. No
  screen shows it yet.
- **No change** to ordering, stock or any screen. No push, no deploy, no Vercel cron, and no `.env` file opened. The connection string is
  read only inside `scripts/db-migrate.cjs`, as before.

## 2 · The checks (Part A step 1, read-only)

| Check | Result |
|---|---|
| pg_cron | **On**: 1.6.4 (jobs run as `postgres`; `cron.timezone` = GMT). Already used by `auto-event-scheduler` (every minute), `heartbeat-monitor` (30 s), `prune-cron-history` (weekly, deletes run details older than 7 days) |
| pg_net | **On**: 0.20.0 (`net.http_get` / `net._http_response`; responses kept 6 hours, `pg_net.ttl`) |
| `event_weather` (before) | 0 rows; from reviews-weather-1 (5 Nov). Primary key `event_id` (one row per market); `provider`, `status` (ok / stale / unavailable / no_location / too_far), `resolution`, `lat`/`lng` numeric(6,2), window, temp min/max, precip chance max, wind kph max, `icon`, `hours` jsonb, `fetched_at`. RLS on, no policy, no grants to anon / authenticated. Its sister cache `weather_hourly` is also 0 rows (not used by forecast-2) |
| Who used it | Only the switched-off OpenWeather code: `lib/weather/{run,store,model,openweather}.ts`, `/api/cron/weather` and `/api/manage/weather`, both answering `{ enabled: false }` while `platform_switches.weather_enabled` is false. Neither route is scheduled anywhere (no Vercel or GitHub cron) |
| Where coordinates come from | `truck_events.latitude/longitude` → else the market's venue (`venues` via `venue_id`) → else its truck place's venue (`truck_places.venue_id` → `venues`). Truck places have no coordinates of their own. `trucks.base_lat/lng` is the truck's base, not the market's, so it isn't used |
| Upcoming markets | 2 confirmed (Gusto, 2 and 4 Dec), **both with their own coordinates**. Test-kitchen's 4 upcoming are unconfirmed, so they're left out (forecast-0's rule: unconfirmed markets take no orders); 1 cancelled. All Europe/London |
| Past trading markets (confirmed / open / closed) | 166: **109 have coordinates** (107 their own, 1 via the venue, 1 via the truck place), **57 have none** (34 %) |
| Postgres | 17.6, session zone UTC; `'Sun, 30 Nov 2026 21:37:12 GMT'::timestamptz` parses, so `Expires` can be stored as a time |
| The MCP | Connects as `supabase_read_only_user`. Every write therefore went through `scripts/db-migrate.cjs` / `scripts/forecast-2-proofs.cjs` (role `postgres`) |

No STOP was needed: both extensions were already enabled.

## 3 · What was built — weather (database only, live)

### 3.1 `event_weather`, extended (one row per reading)

The old primary key `event_id` is replaced by `id` (identity), with a unique index on **`(event_id, kind, run_slot)`**: one reading per market,
kind and slot.

| Columns | What |
|---|---|
| `kind` | `day_before` / `market_day` |
| `run_slot` | `evening` (18:00 UTC) / `morning` (06:00 UTC) / `midpoint` / `manual` (a one-off, e.g. the real fetch below) |
| `fetched_at` | When MET's answer arrived (pg_net's `created`) |
| `window_start`, `window_end` | The market's hours, in the truck's zone (its own, else its country's). 10:00–16:00 when unset, as reviews-weather-1. An end at or before the start runs past midnight |
| `temp_min_c`, `temp_max_c`, `temp_mean_c` | MET's `air_temperature` over the market's hours |
| `precip_mm` | Total `next_1_hours.precipitation_amount` over the hours |
| `precip_chance_max` | `probability_of_precipitation` **if given**. The compact product doesn't give it, so it is NULL |
| `wind_ms_max`, `wind_kph_max` | Max `wind_speed` (m/s, and the same × 3.6) |
| `cloud_pct_mean` | Mean `cloud_area_fraction` |
| `symbol_code` | MET's `next_1_hours` symbol at the market's middle hour |
| `provider` = `'met_norway'` | The source. The existing column is used rather than a second one with the same meaning |
| `hours` | **The raw hourly slice**: MET's own timeseries entries for the market's hours, unchanged |
| `status` | + `pending`, `failed` (ok / unavailable / no_location kept) |
| `resolution` | `hour` when every hour is in MET's hourly series; otherwise the reading is `unavailable` and says how many hours it had |
| `request_id`, `requested_at`, `http_status`, `expires_at`, `last_modified`, `error` | The request and MET's answer |
| `lat`, `lng` | numeric(8,4): the coordinates as sent, rounded to 4 decimals |

A check keeps every `met_norway` row typed (kind and slot set). The old OpenWeather rows (none exist) would still fit.

### 3.2 The functions (all `search_path = ''`; none executable by public / anon / authenticated)

- **`forecast_weather_request(kind, slot, p_event_id?, p_truck_id?, p_max_requests = 50)`**
  1. Picks the markets: `confirmed` / `open`, of active non-demo trucks, by the truck's local date.
     - evening: dated tomorrow;
     - morning: dated today and not over;
     - midpoint: midpoint passed within the last 30 minutes;
     - manual: the one market named.
  2. Writes one row each, ignoring markets already read for that slot. A market with no coordinates becomes `no_location` and is never fetched.
  3. Groups the rest by place (4 decimals) and sends **one GET per place**, so never more than one request per market per run, to
     `https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=…&lon=…`, with
     **`User-Agent: HatchGrab/1.0 https://hatchgrab.com hello@hatchgrab.com`**.
  4. Caching:
     - **Expires.** A market whose own earlier reading (same place and hours) hasn't expired is copied, not fetched.
     - **If-Modified-Since.** Sent when every market in the request has an earlier OK reading with one `Last-Modified`, so a **304** can
       be answered from those readings.
  5. **Small total:** at most 200 requests a day (UTC) and 50 a run. Markets over the cap are `failed` with "the request cap was reached".
  6. Returns its counts, e.g. `{"markets":3,"no_location":1,"requests":1,"copied":0,"capped":0,"already_read":0}`.
- **`forecast_weather_collect()`** (pg_net is asynchronous). For each pending request it reads `net._http_response` (bounded by
  `created`, see §10 flag 2) and settles the readings through `forecast_weather_apply`. With no answer after 30 minutes, the reading
  is `failed` "no response within 30 minutes".
- **`forecast_weather_apply(request, status, headers, body, error, at)`**:
  - 200 (or 203): computes the summary and stores the raw hours, `Expires` and `Last-Modified`.
  - 304: copies the earlier reading.
  - Anything else (an HTTP error, a timeout, a body that isn't JSON, or no timeseries): `failed`, with the reason.
- Helpers: `forecast_weather_earlier` (a reading's latest earlier OK reading of the same market, place and hours),
  `forecast_weather_copy`, and `forecast_valid_tz` (an unknown zone falls back instead of raising).
- **Never raises:** each function has its own exception blocks, and on any error it logs a `WARNING` and returns. The cron job
  can't fail into a loop, and nothing else in the database calls these functions.

### 3.3 The schedule, as created (`cron.job`, read back after the apply)

| jobid | jobname | schedule (GMT) | command |
|---|---|---|---|
| 14 | forecast-weather-day-before | `0 18 * * *` | `select public.forecast_weather_request('day_before', 'evening')` |
| 15 | forecast-weather-morning | `0 6 * * *` | `select public.forecast_weather_request('market_day', 'morning')` |
| 16 | forecast-weather-midpoint | `*/15 * * * *` | `select public.forecast_weather_request('market_day', 'midpoint')` |
| 17 | forecast-weather-collect | `*/5 * * * *` | `select public.forecast_weather_collect()` |

All are active and run as `postgres`. By 10:05 UTC: collect had run 3 times and midpoint once, every run succeeded, and neither found anything to do.

**What happens next:**
- Tonight at 18:00 there's no market tomorrow (1 Dec), so the evening run does nothing.
- On 1 Dec at 18:00, the evening run reads Gusto's 2 Dec market.
- On 2 Dec it reads that market again at 06:00 and at its midpoint, 18:30 UTC.

**Expected volume:** about 3 requests per trading market per day, fewer when markets share a place.

## 4 · The proofs

### 4.1 Pre-flight — test-kitchen only, one transaction, ROLLBACK (`--preflight`, `docs/forecast-2/preflight.log`)

The run inside the transaction:
- the migration's statements (229 ms);
- five made-up test-kitchen markets, with made-up coordinates:
  - A: tomorrow 17:00–20:00 at 50.1234567, −1.2345678;
  - A2: tomorrow 12:00–14:00 at the same place to 4 decimals;
  - C: tomorrow, no coordinates;
  - B and D: today, at their own places, with D's midpoint 10 minutes ago;
- every run and every kind of answer.

**32/32 passed:**
- **Evening:** 3 markets, C `no_location` (counted, not fetched), A and A2 → **one** request.
  - The queued request: `GET …/locationforecast/2.0/compact?lat=50.1235&lon=-1.2346`, the User-Agent above, no If-Modified-Since.
  - The same run again: 3 "already read", 0 requests.
- **Morning:** B and D → 2 requests.
- **Midpoint:** only D.
- **200**, with a canned MET body: A and A2 `ok`, hourly. Every number matched an independent integer calculation from the body
  (temperature min / mean / max, precipitation, wind in m/s and km/h, cloud, the middle hour's symbol, the hour count). Chance NULL;
  `Expires` and `Last-Modified` kept.
- **500** → B `failed` "HTTP 500".
- A body that isn't JSON → D `failed` "HTTP 200 but no timeseries in the body".
- A timeout for a request nothing waits for → nothing settled.
- **No response** in 30 minutes, through `forecast_weather_collect()` → `failed` "no response within 30 minutes".
- **Expires not reached** → the reading is copied, 0 requests.
- **Expires passed** → one request carrying `If-Modified-Since` = the earlier `Last-Modified`. A **304** placed in `net._http_response`
  was then settled by `collect`: the earlier numbers kept, `http_status` 304, a new `Expires`.
- **Cap 0** → `failed` "the request cap was reached".
- **Bad arguments** → a WARNING and `{"error":"bad arguments"}`.
- **`event_notes`** refuses each of these: a body over 1,000 characters, a blank one, an unknown tag, an unknown role, a language that
  isn't a code, and no market. It takes a valid note.

The rows as stored inside the transaction (made-up markets and made-up coordinates):

```
A  day_before evening  ok          http 200 · 50.1235,-1.2346 · 7.0/7.5/8.0 °C · 1.8 mm · wind 4.8 m/s (17.3 km/h) · cloud 56.7 % · cloudy · 3 h
A  market_day manual   ok          http 200 · 50.1235,-1.2346 · 7.0/7.5/8.0 °C · 1.8 mm · … · 3 h · copied from reading 3 (its Expires not reached)
A  day_before manual   ok          http 304 · 50.1235,-1.2346 · 7.0/7.5/8.0 °C · 1.8 mm · … · 3 h · HTTP 304: reading 10 still stands
A2 day_before evening  ok          http 200 · 50.1235,-1.2346 · 5.0/6.5/8.0 °C · 0.3 mm · wind 4.8 m/s (17.3 km/h) · cloud 18.5 % · cloudy · 2 h
A2 market_day manual   failed      · not fetched: the request cap was reached
B  market_day morning  failed      http 500 · HTTP 500
C  day_before evening  no_location
D  market_day morning  failed      http 200 · HTTP 200 but no timeseries in the body
D  market_day midpoint failed      · no response within 30 minutes
```

**After the rollback:**
- Fingerprints identical before and after: test-kitchen's 74 markets (count and md5), every weather row (0), no notes table, 0 forecast
  cron jobs, 0 MET requests queued.
- The 5 requests queued inside the transaction are **in neither** pg_net's queue nor its responses, so nothing reached MET.

**The first pre-flight run stopped** (`docs/forecast-2/preflight-run1-timeout.log`):
- `forecast_weather_collect()` hit the 10-second statement timeout. `net._http_response` is 462 MB for about 1,079 rows and has **no
  index on `id`**, only on `created`, so the lookup by id scanned the whole table.
- The rollback ran (checked: no table, no jobs, no rows, nothing queued).
- The lookup is now bounded by `created` (index scan, checked with EXPLAIN). The second run is the one above.
- Without that run, the live collect job would have done the same full scan every 5 minutes.

### 4.2 Applied, and checked

- `db-migrate`: "applied — one transaction, no error", sha256 `de0a2e3d091851d7`, committed at `c3897edf`. The runner's usual
  marketing-cache refresh ran (not a deploy).
- Read back through the MCP:
  - the 4 jobs (above);
  - both tables' constraints and indexes as written;
  - `event_notes`: RLS on, 0 policies, 0 grants to anon / authenticated / PUBLIC;
  - 6 functions with an empty search_path, the 5 weather ones SECURITY DEFINER, none granted to anon / authenticated / PUBLIC;
  - 0 weather rows and 0 notes.
- **`--check` against the live functions** (`docs/forecast-2/check.log`): the same runs in one transaction, ROLLBACK. **31/31**,
  everything identical before and after, and the 5 queued requests were gone.

### 4.3 The one real fetch (`--real-fetch`, `docs/forecast-2/real-fetch.log`)

- **The market:** the soonest upcoming trading market of any truck, Pizzeria Gusto on 2 Dec, 17:00–20:00.
  - Test-kitchen's markets are 4 or more days out, past MET's hourly range, and are unconfirmed.
  - This was a read from MET, as the prompt allows. It wrote one row, `kind day_before`, `run_slot manual`, so the 1 Dec 18:00 evening
    reading of the same market is unaffected.
- **The request:** `{"markets":1,"requests":1}`. pg_net request 387584 was sent at 09:51:17 UTC, and the first collect settled it.
- **MET's answer:** **HTTP 200**, `application/json`, 39,072 characters. `Expires: Mon, 30 Nov 2026 10:22:43 GMT`,
  `Last-Modified: Mon, 30 Nov 2026 09:51:17 GMT`, server nginx. The identifying User-Agent was accepted: MET answers 403 without one.
- **The stored row** (coordinates to 2 decimals):

| field | value |
|---|---|
| kind / run_slot / status / resolution | day_before / manual / **ok** / hour |
| lat / lng | 52.09 / 0.49 |
| window | 2026-12-02 17:00 → 20:00 UTC |
| temperature min / mean / max | 8.2 / 8.5 / 8.8 °C |
| precipitation total / chance | 0.5 mm / NULL (compact gives none) |
| wind max | 5.4 m/s (19.4 km/h) |
| cloud mean | 88.3 % |
| symbol at the middle hour | `cloudy` |
| hours (raw slice) | 3 entries; the first is 17:00Z, `air_temperature` 8.8, `wind_speed` 5, `cloud_area_fraction` 100, `relative_humidity` 96.4, `wind_from_direction` 21, `air_pressure_at_sea_level` 1024.4 |
| fetched_at / expires_at | 09:51:17 / 10:22:43 UTC |
| http_status / error | 200 / none |

## 5 · Market notes

### 5.1 The table (live; database only)

`public.event_notes`:

| Column | Type and rule |
|---|---|
| `id` | uuid |
| `truck_id` | text, not null, FK `trucks` |
| `event_id` | uuid, **not null**, FK `truck_events`, on delete cascade |
| `author_user_id` | uuid |
| `author_role` | owner / manager / staff / admin |
| `tag` | NULL or weather / nearby_event / holiday / staffing / stock / equipment / other |
| `body` | text, 1–1,000 characters after trimming |
| `language` | a code like `en-GB` |
| `created_at`, `updated_at` | timestamps |
| `deleted_at` | the soft delete |

- RLS is on, with no policy and nothing granted to public / anon / authenticated: service role only, like the other private tables.
- Index on `(truck_id, event_id)`.
- 0 rows.

### 5.2 The actions (code on batch-2, for the next deploy; no UI)

They're in `app/api/manage/route.ts`, which hands them to `lib/forecast/event-notes.ts`. They're listed in `MANAGE_TAB_ACTIONS`, so
every refusal is `{ error, code, params }` in the truck's language.

| Action | Body | Who |
|---|---|---|
| `add_event_note` | `{ eventId, body, tag?, language? }` | Owner, manager and staff (an admin too; recorded as `admin`) |
| `update_event_note` | `{ noteId, body?, tag?, language? }` | Owner and manager: any note. **Staff: only their own** (`author_user_id` = their sign-in) |
| `delete_event_note` | `{ noteId }`, soft (`deleted_at`) | Owner and manager only. **Staff never, not even their own** (see §10 flag 4) |
| `list_event_notes` | `{ eventId?, from?, to? }` | Everyone with access. One market, or the markets dated from…to (either end optional), or all. Read in pages of 1,000. Each note has `event_date`, `mine` and `can_edit` |

- **Defaults and scope:** the language defaults to the truck's. The truck always comes from the token; another truck's market or note
  is "not found"; a deleted note is never listed, edited or deleted again.
- **Plain errors, existing `errorsManage` codes only** (no new wording to translate):
  - a malformed request, or a note that isn't there any more → `event_id_required` ("Something went wrong — refresh the page and try
    again.");
  - another truck's market → `event_not_found`;
  - a body over 1,000 characters → `business_too_long` ("That's too long — please shorten it.");
  - a role that may not → `insufficient_permissions`.

### 5.3 Tests

- **`scripts/forecast-2.cjs`** (new, in the sweep list): **38 passed, 0 failed**. It uses made-up trucks, markets and people, with no
  network and no database.
  1. The migration's text: the extension, MET's rules, the functions and grants, the exact 4 jobs, the notes table.
  2. The rules over an in-memory Supabase that applies writes: every role, every refusal, soft delete, other trucks' rows, ranges, and
     2,403 notes read in pages.
  3. The four actions through the **real** `app/api/manage/route.ts` as staff, manager and owner: codes and words, and only
     `event_notes` written.
  4. Nothing else mentions the notes or MET.
- **tsc:** 0 errors.
- **Every related harness:** 54 swept harnesses read or bundle the manage route, check `harnesses.json`, or touch the weather tables or
  code. They were run through `run-harnesses.cjs --list=…` on the committed tree (`7df60d62`); `compare-fix-2` was run directly
  (see §10 flag 11).
  - **47 pass**, including `reviews-weather-1`, `audit-fixes`, `allergen-card-country`, `canada-2`, `france-*`, `till-pack-4`,
    `till-pack-5-6`, `compare-fix-2` (79/0) and `forecast-2`.
  - **7 fail**, each **identically on `2e634e0a`, the commit before forecast-2** (run in a scratch worktree; the same failing lines):

    | Harness | Result |
    |---|---|
    | `cwv-2` | 42/2 |
    | `costs-accounts-1` | 77/1 |
    | `faq-1` | 207/1 |
    | `tidy-1` | 89/1 |
    | `billing-1` | 130/1 |
    | `inbox-2` | 45/1: the runner's screen refuses `compare-fix-2` and `checker-prep-1` |
    | `till-pack-2` | 67/1: origin/main's `getOrderBalance` |

    None is forecast-2's.
  - **Two regressions found and fixed on the way:**
    - The first run (with the code uncommitted) also failed `till-pack-5-6` H8, which counts every uncommitted file as its own
      work. It passes once the code is committed.
    - `cwv-2` crashed, because the new block sat next to one of till-pack-4's hunks, so that layer's reverse patch no longer applied.
      The block now sits just before the route's final `unknown_action` and adds nothing else, and `cwv-2` is back to its base result.

## 6 · What needs the deploy

- **The four notes actions** (`lib/forecast/event-notes.ts`, `app/api/manage/route.ts`). Until the deploy the table exists but nothing
  writes to it.
- **Nothing else.** The weather and the notes table are in the database and already live. No screen shows either; a screen, with the
  MET credit, is later work.

## 7 · For Dominic in a week (read-only)

How many of last week's trading markets got weather, by reading:

```sql
with m as (
  select e.id from public.truck_events e
  where e.status in ('confirmed', 'open', 'closed') and e.truck_id not like 'demo-%'
    and e.event_date between current_date - 7 and current_date - 1
)
select r.kind, r.run_slot,
  count(distinct m.id) as markets,
  count(distinct w.event_id) filter (where w.status = 'ok') as got_weather,
  count(distinct w.event_id) filter (where w.status = 'no_location') as no_coordinates,
  count(distinct w.event_id) filter (where w.status in ('failed', 'unavailable', 'pending')) as failed,
  count(distinct m.id) - count(distinct w.event_id) as not_tried
from m
cross join (values ('day_before', 'evening'), ('market_day', 'morning'), ('market_day', 'midpoint')) as r(kind, run_slot)
left join public.event_weather w on w.event_id = m.id and w.kind = r.kind and w.run_slot = r.run_slot and w.provider = 'met_norway'
group by r.kind, r.run_slot order by 1, 2;
```

And the requests sent to MET each day (it should stay well under 200):

```sql
select requested_at::date as day, count(distinct request_id) as requests_to_met,
  count(*) filter (where status = 'ok') as ok, count(*) filter (where status = 'failed') as failed,
  count(*) filter (where status = 'no_location') as no_coordinates
from public.event_weather
where provider = 'met_norway' and requested_at >= now() - interval '7 days'
group by 1 order by 1;
```

Both were tried today. The first shows last week's 2 Gusto markets as "not tried", because recording started today. The second shows
1 request (the real fetch). The `manual` reading isn't counted in the first query.

## 8 · For the manual (attribution)

- **Any screen, email or export that shows this weather must credit: "Weather data from MET Norway (CC BY 4.0)"**, linked to
  `https://api.met.no/`. No screen shows it yet.
- MET's Terms of Service were accepted by Dominic on 29 Nov. The terms followed:
  - the identifying User-Agent `HatchGrab/1.0 https://hatchgrab.com hello@hatchgrab.com`;
  - the compact endpoint only;
  - 4 decimals;
  - `Expires` / `If-Modified-Since` honoured;
  - one request per place per run;
  - at most 200 a day.
- If HatchGrab's contact address changes, the User-Agent lives in `forecast_weather_request` (`v_ua`): a one-line migration.

## 9 · Files

| File | |
|---|---|
| `supabase/migrations/20261152_forecast_2.sql` | The migration (committed `c3897edf`, applied) |
| `scripts/forecast-2-proofs.cjs` | `--preflight`, `--check`, `--real-fetch`; in `harnesses.json` `operational_refused` (never swept) |
| `lib/forecast/event-notes.ts` | The notes rules (new; for the deploy) |
| `app/api/manage/route.ts` | The four actions added to `MANAGE_TAB_ACTIONS`, and one block |
| `scripts/forecast-2.cjs` | The harness (new; added to the sweep list) |
| `scripts/harnesses.json` | Both scripts listed |
| `docs/forecast-2/sql.txt` | Every SQL statement, in order: the MCP checks, both pre-flight runs, the migration as applied, `--check`, the real fetch, the post-apply reads, the weekly queries |
| `docs/forecast-2/{preflight,preflight-run1-timeout,check,real-fetch,apply}.log` | The runs' output |
| `docs/forecast-2-report.md` | This report |

Committed: the migration, the proofs script and `harnesses.json` (`c3897edf`); the code and the harness (`7df60d62`).
The report and `docs/forecast-2/` aren't committed.

## Undo (only if Dominic asks)

Weather (stops the jobs, removes the functions and every MET reading, and returns `event_weather` to its 5 Nov shape):

```sql
select cron.unschedule('forecast-weather-day-before');
select cron.unschedule('forecast-weather-morning');
select cron.unschedule('forecast-weather-midpoint');
select cron.unschedule('forecast-weather-collect');
drop function public.forecast_weather_collect();
drop function public.forecast_weather_apply(bigint, integer, jsonb, text, text, timestamptz);
drop function public.forecast_weather_request(text, text, uuid, text, integer);
drop function public.forecast_weather_copy(bigint, bigint, text);
drop function public.forecast_weather_earlier(bigint);
drop function public.forecast_valid_tz(text);
delete from public.event_weather where provider = 'met_norway';
drop index public.event_weather_event_kind_slot;
drop index public.event_weather_pending;
alter table public.event_weather drop constraint event_weather_met_reading_check, drop constraint event_weather_run_slot_check,
  drop constraint event_weather_kind_check, drop constraint event_weather_status_check, drop constraint event_weather_pkey;
alter table public.event_weather drop column id, drop column kind, drop column run_slot, drop column temp_mean_c, drop column precip_mm,
  drop column wind_ms_max, drop column cloud_pct_mean, drop column symbol_code, drop column request_id, drop column requested_at,
  drop column http_status, drop column expires_at, drop column last_modified, drop column error;
alter table public.event_weather alter column lat type numeric(6,2), alter column lng type numeric(6,2);
alter table public.event_weather add constraint event_weather_status_check check (status in ('ok', 'stale', 'unavailable', 'no_location', 'too_far'));
alter table public.event_weather add primary key (event_id);
```

Just the real fetch's row:
`delete from public.event_weather where run_slot = 'manual' and event_id = '76f9f1e6-9105-4352-9d72-6cb87c04d2d9';`

Notes (any notes are lost with the table): `drop table public.event_notes;`

## 10 · Flags

1. **The old OpenWeather code can't be switched on as it is.** `lib/weather/store.ts` upserts `event_weather` on `event_id`, which is
   no longer unique. It's switched off (`weather_enabled` false) and scheduled nowhere, so nothing breaks today. Retire it, or move it
   to the new shape, before anyone flips that switch. Its TypeScript status type also lacks `pending` / `failed`.
2. **`net._http_response` is 462 MB for about 1,079 rows**, with no index on `id`. That isn't forecast-2's doing; something writes large
   or bloated responses. Every lookup here is bounded by `created`. It may be worth a look (a VACUUM, or what the heartbeat stores).
3. **Locks during the pre-flights.** Each rolled-back transaction held an exclusive lock on `event_weather` (unused) and, for the new
   table's foreign keys, a SHARE ROW EXCLUSIVE lock on `trucks` and `truck_events`, so writes to those two waited:
   - run 1 for about 12 s (an estimate: until its 10-second statement timeout);
   - run 2 for a few seconds (not timed).

   I didn't check whether any writer waited during those transactions. Gusto has no market today, and every proof used a 2-second lock
   timeout.
4. **Staff and delete: my reading.** The prompt says "staff can add and list, and edit only their own" and lists no delete for staff. I
   took that to mean **staff never delete**, not even their own notes. If staff should delete their own, it's a one-line change in
   `canDeleteNote`. This is an interpretation, not a contradiction, so I didn't stop.
5. **"source 'met_norway'"** is stored in the existing `provider` column, not a new `source` column, keeping to "extend it rather than
   adding a second table". Say if you want a column literally named `source`.
6. **Precipitation chance is always NULL**: the compact endpoint the prompt requires doesn't provide it ("if given").
7. **Far-from-UTC zones.** The 06:00 and 18:00 runs are UTC, as asked, and markets are chosen by each truck's local date. That's right
   for every current truck (all Europe/London). For the Americas, 06:00 UTC is the previous evening, so a "morning" reading would miss
   that day's markets; the midpoint reading still runs. For New Zealand, the "day before" reading lands at about 07:00 local the day
   before. Revisit when a truck outside Europe trades.
8. **Markets without coordinates:** 57 of 166 past trading markets (34 %) had none. Their readings will be `no_location` (counted).
   Both upcoming markets have coordinates.
9. **Unconfirmed markets get no weather** (forecast-0's rule), so test-kitchen's own markets are never read.
10. **Privacy (for later).** Notes are free text, so a note may name a person. Account deletion (privacy-2) doesn't clear
    `event_notes`, `author_user_id` has no foreign key to `auth.users`, and the privacy policy doesn't mention notes. Weather holds no
    personal data. Decide before a screen exposes notes.
11. **The sweep runner refuses `compare-fix-2.cjs` and `checker-prep-1.cjs`** (both already listed in `harnesses.json`; `inbox-2`'s
    failing check is exactly this). Each harness's own checks name `createClient` / `SUPABASE_SERVICE_ROLE_KEY` inside a regex, and the
    runner's screen matches substrings, so **a full `run-harnesses.cjs` run is refused as a whole**. That has been true since before
    forecast-2. `checker-prep-1` isn't related to this work, so I didn't run it. `compare-fix-2` reads `harnesses.json`, so I ran it
    directly (it has no network or database): 79/0. Both files are untouched.
12. **The midpoint reading** is taken whenever a market's midpoint passed within the last 30 minutes (checked every 15). A market
    shorter than about 30 minutes, or one whose midpoint falls in a missed cron minute twice, could go without one. The unique index
    stops duplicates.
13. Nothing in the prompt arrived garbled, and no instruction contradicted another.
