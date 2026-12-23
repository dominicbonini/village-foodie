# db-outage-23dec — report (23 December 2026)

Read-only diagnosis of the production database stall after the release-batch-2 deploy. Nothing was deployed, rolled back,
reconfigured or pushed. The only writes were the reference manual (V17.17) and this report, both committed on local `main`.

## 0. Summary

- **Now:** healthy.
  - The database answers; Postgres was restarted at 22:05:21 GMT.
  - /uk, /fr and /nc load in 0.3–1.1 s.
  - The test truck's order page (`/trucks/test-kitchen/order`, Pizza Kitchen, not a trading truck) gives 200 in 0.5 s.
  - 12 of 60 connections in use. No idle-in-transaction session, no long query.
  - 0 REST 5xx since 22:06.
  - 110–160 requests a minute, below the day's normal 3,400–17,500 an hour.
- **What overloaded it:** a **cold-cache stampede**, not one new query.
  - The deploy (21:34) started every shared marketing cache entry cold, because they are keyed by deployment.
  - A minute later, migration 20261178's db-migrate run **expired** (`expire: 0`) the three tags every marketing page reads.
  - From then on, every page request re-read the database. Concurrent misses are not coalesced.
  - Each FAQ miss reads the **whole `faq_translations` table**: 2,679 rows, about 1.9 MB of JSON, all 87 locales.
  - On a **Micro instance (1 GB RAM, `max_connections` 60)** this tipped it over at 21:37. Trivial reads timed out from 21:38, and
    Postgres went silent from 21:44 until the restart.
- **Smallest fix (§5):**
  - db-migrate must not hard-expire tags right after a deploy: skip the revalidate, delay it, or make it stale-while-revalidate.
  - The FAQ read should load one locale, not every locale.
  - Both are small. Until then, deploy at a quiet hour and run post-deploy migrations later.
- **Still elevated:**
  - Full FAQ reads arrive at 8–15 a minute, against about 0.5 before the deploy, as cold pages render. That is harmless at this rate.
  - The **next FAQ translator run** (GitHub `faq-translate`, hourly at :25, fired irregularly) will write 71 translations and
    revalidate `marketing-faq` again (§6).

## 1. The database and the site now (step 1)

```sql
select now(), pg_postmaster_start_time(), version();
```
→ 22:07:34 GMT; postmaster started **22:05:21**; PostgreSQL 17.6 (aarch64).

| URL | Status | Time | Cache |
|---|---|---|---|
| /uk | 200 | 0.35 s | HIT |
| /fr | 200 | 0.31 s | HIT |
| /nc | 200 | 1.07 s | REVALIDATED |
| /trucks/test-kitchen/order (test truck "Pizza Kitchen") | 200 | 0.54 s | — (page shows the truck's name) |

```sql
select id, slug, name, active from public.trucks where id = 'test-truck' limit 1;
```

## 2. What overloaded it (step 2)

### 2.1 pg_stat_statements: reset by the restart

```sql
select e.extname, n.nspname as schema, current_setting('max_connections') as max_connections, current_setting('shared_buffers') as shared_buffers, current_setting('statement_timeout') as statement_timeout from pg_extension e join pg_namespace n on n.oid = e.extnamespace where e.extname in ('pg_stat_statements','pg_cron','pg_net') limit 5;
select stats_reset, dealloc, (select count(*) from extensions.pg_stat_statements) as statements, (select sum(calls) from extensions.pg_stat_statements) as total_calls, (select round(sum(total_exec_time)::numeric/1000,1) from extensions.pg_stat_statements) as total_exec_s from extensions.pg_stat_statements_info;
```

- `max_connections` 60, `shared_buffers` 256MB. That is the **Micro** compute size (1 GB RAM).
- **`stats_reset` = 22:05:21**, the restart. So the statistics hold only about 2 minutes after the restart (100 statements, 1,310
  calls, 6.6 s), and **nothing from the outage**. The outage below is reconstructed from the Supabase logs.

Top 20 by total time, after the restart:

```sql
select calls, round(total_exec_time::numeric,1) as total_ms, round(mean_exec_time::numeric,2) as mean_ms, rows, shared_blks_read, left(regexp_replace(query, '\s+', ' ', 'g'), 220) as q from extensions.pg_stat_statements order by total_exec_time desc limit 20;
```

| calls | total ms | mean ms | what | from |
|---|---|---|---|---|
| 3 | 1,718 | 573 | `SELECT name FROM pg_timezone_names` | PostgREST's own start-up (3 restarts). Not in our code (grep: none) |
| 3 | 1,275 | 425 | `competitor_check_findings` (competitor_id, country_code, found) | comparison pages / publish read (`lib/comparison-publish-store.ts`); 1,524 blocks read from disk, cold after restart |
| 8 | 1,052 | 132 | `competitor_feature_checks` | comparison pages (`comparison-publish-store.ts:73`, pages_checked) |
| 34 | 867 | 25 | **`faq_translations` (every row, every locale)** | `lib/faq/public.ts:83` `readPublished`, used by every FAQ render |
| 3 | 489 | 163 | PostgREST schema cache (pg_type recursion) | PostgREST start-up |
| 1 | 379 | 378 | `update cron.job_run_details … where status in (…)` | pg_cron marking runs interrupted by the restart |
| 10 | 268 | 27 | `competitor_feature_values` | comparison pages |
| 18 | 137 | 7.6 | `country_settings` (all columns) | `lib/country-settings.ts` (country list / per-country reads) |
| 8 | 45 | 5.7 | `net.http_post(… vault secret …)` | pg_cron → edge functions (auto-event-scheduler, heartbeat) |
| 34 | 23 | 0.7 | `faq_items` (published) | the same FAQ read |
| — | <35 each | | competitor_plans, plan_prices, competitors, comparison_entries, an RPC, PostgREST/auth introspection | |

Top 20 by calls, after the restart:

```sql
select calls, round(total_exec_time::numeric,1) as total_ms, round(mean_exec_time::numeric,2) as mean_ms, rows, left(regexp_replace(query, '\s+', ' ', 'g'), 200) as q from extensions.pg_stat_statements order by calls desc limit 20;
```

- 456: PostgREST's per-request `set_config` (one per REST call).
- 97: `country_settings`.
- 85: `truck_events` (dashboards' and kitchen screens' event reads, the steady baseline).
- 78: `schema_migrations` exists (auth / storage start-up).
- 36: `outreach_settings` by key (`mail_aliases`, the FAQ's `{email}`).
- 35 each: `card_terminal_brands`, `faq_translations`, `faq_items`, `faq_sections`. These are **one FAQ read = five queries**.
- 28 each: Auth's user / session / identity / MFA reads (`/auth/v1/user`, signed-in app users).
- 17 each: pg_net queue housekeeping.

### 2.2 The outage, from the Supabase logs (read only)

| GMT | API requests/min | 5xx | Top tables | Reading |
|---|---|---|---|---|
| 21:15–21:32 | 40–65 | 0 | truck_events, truck_vans, country_settings | the evening baseline (dashboards) |
| 21:31, 21:33, 21:34 | 178, 260, 332 | 0 | country_settings 102, comparison_country_copy 95, plans/plan_features/plan_prices 24, FAQ set ×17 | the build prerendering, then the new deployment going live (21:34:32) |
| 21:35 | 150 | 0 | FAQ set ×14 | **20261178 committed at 21:35:19; db-migrate then expired `marketing-countries`, `marketing-plans`, `marketing-faq`** |
| 21:36 | 280 | 0 | country_settings 106, FAQ set ×18 | pages re-rendering |
| **21:37** | **662** | **101** | **country_settings 350**, FAQ set ×51–56 (faq_items 56, card_terminal_brands 56, outreach_settings 54, faq_translations 51, faq_sections 51), plans ×13–15 | the stampede |
| 21:38–21:44 | 1–7 | all | — | requests no longer complete. Postgres: "canceling statement due to statement timeout" on trivial reads (`outreach_settings` by key, `faq_sections`, `country_settings`, `faq_translations`); pg_cron "job startup timeout" |
| 21:44:24–21:59:26 | — | — | — | **no Postgres log line at all for 15 minutes.** The instance was stalled, not just slow. No FATAL/PANIC/out-of-memory line was logged; the OS level isn't visible here |
| 21:59–22:04 | few | most | — | some statements run and time out; clients drop ("connection reset by peer") |
| 22:05:21 | — | — | — | restart ("the database system is not accepting connections", then up) |
| 22:05 → | 226, then 107–162 | 3, then 0 | truck_events, faq set, auth | recovery; caches re-filling |

```sql
-- logs (ClickHouse, Supabase unified logs; read only), e.g.
select toStartOfMinute(timestamp) as m, substring(toString(log_attributes['request.path']),1,50) as path, count() as n, countIf(toInt32OrZero(toString(log_attributes['response.status_code'])) >= 500) as e5 from logs where source = 'edge_logs' group by m, path having n >= 8 order by m asc, n desc limit 60;
select timestamp, toString(log_attributes['parsed.error_severity']) as sev, substring(event_message, 1, 260) as msg from logs where source = 'postgres_logs' and (toString(log_attributes['parsed.error_severity']) in ('FATAL','PANIC','WARNING') or positionCaseInsensitive(event_message, 'memory') > 0 or positionCaseInsensitive(event_message, 'terminat') > 0 or positionCaseInsensitive(event_message, 'slots') > 0 or positionCaseInsensitive(event_message, 'shutdown') > 0 or positionCaseInsensitive(event_message, 'killed') > 0) order by timestamp asc limit 60;
select timestamp, toString(log_attributes['parsed.error_severity']) as sev, substring(event_message, 1, 200) as msg from logs where source = 'postgres_logs' order by timestamp asc limit 25;
```

### 2.3 Connections and sessions now

```sql
select coalesce(application_name,'') as app, usename, state, count(*) as n, max(now() - state_change) as longest_in_state, max(now() - xact_start) filter (where xact_start is not null) as longest_xact from pg_stat_activity where backend_type = 'client backend' group by 1,2,3 order by n desc limit 20;
select count(*) filter (where backend_type = 'client backend') as client_conns, count(*) filter (where state = 'idle in transaction') as idle_in_xact, max(now() - query_start) filter (where state = 'active' and backend_type = 'client backend') as longest_active, now() from pg_stat_activity;
```

- 22:09: PostgREST 6 idle; mgmt-api 2 active (these queries); pgbouncer 1; postgres_exporter 1; Storage API 1. That is 11 client
  connections of 60.
- 22:12: 12; **0 idle-in-transaction; no active query older than 0 s.**
- No connection from `node` / `pg`: **db-migrate and my scripts left nothing open.** db-migrate closes its single client after
  the transaction. The cron and check scripts used HTTP only.
- During the outage, connections were not the limit. Requests reach the database through PostgREST's small pool (here 6), so the
  problem was work per connection (CPU, memory, IO), not too many connections.

## 3. The top queries mapped to code (step 3)

| Source | Queries | Role in the burst |
|---|---|---|
| **Marketing page rendering** (country landings, /features, /faq, /product-information, the three solution pages, the guide; about 9 pages × 210 countries = the sitemap's 2,181 URLs) | `country_settings` (`lib/country-settings.ts` via `lib/marketing-cache.ts` `marketingCountryList` / `marketingComparisonEntries`), `plans` / `plan_features` / `plan_prices` (`marketingPlanCatalog`), the **FAQ set** (`lib/faq/public-cache.ts` `marketingFaqRows` → `lib/faq/public.ts` `readPublished`: faq_sections, faq_items, **all of faq_translations**, plus `card_terminal_brands` and `outreach_settings` `mail_aliases` for `{terminal.keep}` / `{email}`) | **The burst.** 350 country_settings and ~55 FAQ sets at 21:37 |
| Comparison pages | `comparison_country_copy` (95 at 21:34), `competitor_*` (the heaviest per call: 130–425 ms cold) | Part of the build / go-live load at 21:34; not dominant at 21:37 |
| Sitemap | `marketingFaqCountries` and the country list (shared cache) | Not singled out; the sitemap is static (site-accuracy-fixes) |
| Zone map (`self.__hgz`) | none: built from code (`lib/location-zones-handoff.ts`), no database read | not involved |
| Proxy (country strip cookie) | none: it reads headers only | not involved |
| Admin auto-refresh (deployed tonight, 60 s while an admin page is visible) | `/auth/v1/user` + admin list reads | 37 auth calls in 7 min after the restart; small, and only while an admin tab is open |
| country_signals | written only on a demo build or a signup | none tonight |
| Demo sweep (hourly, `app/api/cron/demo-cleanup`) | demo_sessions expiry / orphan reads | its 22:00 run waited, then failed (522); not a cause |
| Regular-pitches cron | one read; I called it once at about 21:36 → `{"pitches":0,"made":0}` | negligible |
| FAQ translator / revalidate | **db-migrate's revalidate at 21:35** (the same `/api/revalidate` the translator calls) | **the trigger**: hard expiry of the three tags 1 minute after go-live |
| My checks | about 25 page fetches 21:34–21:50, one headless page load of /fr, one cron call, 1 migration transaction, about 10 light MCP reads | a handful of renders; not material against 662/min |
| pg_cron (job 1 every minute, job 4, job 17) | `net.http_post` to edge functions (auto-event-scheduler) | baseline; stalled with everything else |

**Verdict:** the burst matches **cold caches after the deploy, made much worse by a hard tag expiry 1 minute later**. Many country
pages then re-rendered at once, each re-reading the database. It does **not** match a specific new query.
- Every top table is a long-standing marketing read.
- The two batch-2 additions to the FAQ read (`card_terminal_brands`, `outreach_settings`) cost 0.07 ms each.

What batch-2 did change is the size of the stampede:
- more pages per country (guides, solution pages, product information);
- **591 more FAQ translation rows (22 Dec, +350 KB of JSON)**, making each FAQ miss heavier.

The heavy part is the FAQ miss, about 1.9 MB of JSON assembled by Postgres/PostgREST per request: 55 at once is roughly 100 MB of
JSON building on a 1 GB instance that also runs PostgREST, Auth, Storage and pg_cron. Memory pressure, then swapping and IO stalls,
is the most likely mechanism. It fits the 15-minute silence with no Postgres error. To confirm it, look at the Supabase dashboard's
Memory / Disk IO graphs for 21:35–22:05; they aren't available through the tools I have.

**A possible amplifier, unconfirmed:** the cached FAQ value is about 2.07 MB once double-encoded the way Next stores it (translations
2,048,907 bytes + items 22,052 bytes). Vercel's data cache refuses items over 2 MB. If it measures bytes, `faq-rows` is never stored,
and **every** marketing render reads the full table. FAQ reads are still running at 8–15 a minute now, against about 0.5 a minute
before the deploy (10–50 an hour all day). That fits either "cold pages still rendering" or "never cached". To check, search
the Vercel logs for "items over 2MB".

```sql
select c.relname, c.reltuples::bigint as est_rows, pg_size_pretty(pg_total_relation_size(c.oid)) as total_size from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relkind = 'r' order by pg_total_relation_size(c.oid) desc limit 15;
select count(*) as rows, pg_size_pretty(sum(octet_length(row_to_json(t)::text))::bigint) as json_size, sum(octet_length(row_to_json(t)::text)) as json_bytes from (select item_id, section_id, locale, question, answer, answer_single_plan, title, source_hash, status, translated_at from public.faq_translations) t;
select translated_at::date as day, count(*) as rows, sum(octet_length(row_to_json(t)::text)) as json_bytes from (select item_id, section_id, locale, question, answer, answer_single_plan, title, source_hash, status, translated_at from public.faq_translations) t group by 1 order by 1 desc limit 10;
select octet_length(json_agg(json_build_object('itemId', item_id, 'sectionId', section_id, 'locale', locale, 'question', question, 'answer', answer, 'answerSinglePlan', answer_single_plan, 'title', title, 'sourceHash', source_hash, 'model', null, 'translatedAt', translated_at, 'status', status, 'reason', null))::text) as plain_bytes, octet_length(to_json(json_agg(json_build_object('itemId', item_id, 'sectionId', section_id, 'locale', locale, 'question', question, 'answer', answer, 'answerSinglePlan', answer_single_plan, 'title', title, 'sourceHash', source_hash, 'model', null, 'translatedAt', translated_at, 'status', status, 'reason', null))::text)::text) as double_encoded_bytes from public.faq_translations;
select (select octet_length(to_json(json_agg(json_build_object('id', id, 'sectionId', section_id, 'position', position, 'questionEn', question_en, 'answerEn', answer_en, 'answerSinglePlanEn', answer_single_plan_en, 'showIn', show_in, 'publishedAt', published_at))::text)::text) from public.faq_items where status = 'published') as items_double_encoded, (select count(*) from public.faq_items where status = 'published') as published_items, (select count(distinct locale) from public.faq_translations) as locales;
```

- Largest tables: competitor_check_findings and competitor_feature_checks (12 MB each, about 15–18k rows); faq_translations 2 MB
  (2,679 rows). Nothing is big by Postgres standards; the cost is how often they're read whole, and on what size of machine.
- faq_translations JSON: 1,791,499 bytes raw; 1,946,881 in the app's shape; 2,048,907 double-encoded; 87 locales, 39 published
  questions.

## 4. Is anything still hammering it? (step 4)

```sql
-- logs, per minute since 22:04 / 22:06 / 22:09; and the last-24-hours hourly view
select toStartOfHour(timestamp) as h, countIf(positionCaseInsensitive(toString(log_attributes['request.path']), 'faq_translations') > 0) as faq_tr, countIf(positionCaseInsensitive(toString(log_attributes['request.path']), 'country_settings') > 0) as country_settings, count() as all_req from logs where source = 'edge_logs' group by h order by h asc limit 30;
```

- **No.** Since 22:06: 108–162 requests a minute, 0 5xx. That is below the usual 3,400–17,500 an hour (about 60–290 a minute) seen
  all day. Calls are not rising.
- No poll loop. truck_events (dashboards and kitchen screens) runs at about 27 a minute, the same as before the deploy. The admin
  refresh runs only while an admin tab is visible.
- No revalidate storm. The only revalidate tonight was db-migrate's at 21:35.
- **Watch:** full FAQ reads at 8–15 a minute (22:06–22:11) against about 0.5 a minute before. At 25 ms each that is harmless, but
  it's the same expensive read. It should fade as pages are cached; if it doesn't, §3's 2 MB amplifier is real.
- **No connection left open** by db-migrate or my scripts (§2.3).

## 5. Recommended fixes (not built), smallest first

| # | Fix | Effect | Effort |
|---|---|---|---|
| 1 | **db-migrate: no hard expiry right after a deploy.** Make `scripts/revalidate-pages.cjs` / `/api/revalidate` use stale-while-revalidate (`revalidateTag(tag)` with the default profile, or `{ expire: 300 }`) instead of `{ expire: 0 }`, so visitors get the old page while one render refreshes it. And/or a `--no-revalidate` flag with a "revalidate later" line, so post-deploy migrations don't expire caches during warm-up. | Removes the trigger | S (½ hour + harness re-pin) |
| 2 | **FAQ: read one locale per render.** `readPublished` → `.in('locale', [locale, its parent])` (or a `marketingFaqRows(locale)` cache entry per locale). That's about 30 KB instead of 1.9 MB per miss, and far below the 2 MB cache limit, so the amplifier is gone. The sitemap's `faq-countries` keeps its own light read. | ~60× lighter FAQ misses; reliably cached | S–M (1–2 hours + faq harnesses) |
| 3 | **Run post-deploy migrations later**, not in the first minutes. Manual rule now, until #1 is in. | Avoids stacking expiry on cold caches | none |
| 4 | **Pre-warm gradually after a deploy:** a small script fetching the 2,181 sitemap URLs at, say, 5 a second, run once after the deploy is Ready. Or drop DEPLOYMENT_KEY from **data-only** entries (country list, plans, FAQ rows), so a deploy doesn't empty them. That needs a schema/version key instead, because vercel-cost-1 added DEPLOYMENT_KEY on purpose (§ in lib/marketing-cache.ts). | Smooths the post-deploy cold start | S (script) / M (key change) |
| 5 | **Coalesce concurrent misses** in `shared()` (one in-flight promise per key per instance). It only helps inside one instance, so it's less useful on serverless. | Modest | S |
| 6 | **Compute above Micro** (Small: 2 GB RAM, 90 connections): more headroom for the same stampede. Your call; it costs money. | Headroom | settings only |
| 7 | No missing index found: every hot read is a small-table or whole-table read, not an unindexed filter. | — | — |

Recommended now: **#1 + #2** (together about half a day with harnesses), and **#3** as the rule until they're live.

## 6. Leftovers from release-batch-2 (step 6)

**Demo sweep:**
```sql
select run_at, ok, expired_deleted, orphans_deleted, files_deleted, followups_sent, gap_mins, error from public.demo_cleanup_log order by run_at desc limit 4;
```
- The **22:00 run failed**: `ok=false`, logged 22:05:27, "expiry query failed: … 522: Connection timed out". 0 deleted, **0 follow-ups
  sent**. Its own alert email to the team will have gone out (the job emails on any error); I triggered nothing.
- The runs before were ok (21:00, 20:00, 19:00).
- **The first run on the new code is 23:00**. That check is owed (manual open item 148).

**Card machine translations (…5003):**
```sql
select i.question_en, i.answer_en, i.answer_single_plan_en, (select string_agg(t.locale || '=' || left(t.source_hash, 12) || ':' || t.status, ', ' order by t.locale) from public.faq_translations t where t.item_id = i.id and t.locale in ('de-DE','fr-FR')) as translations, (select count(distinct source_hash) from public.faq_translations t where t.item_id = i.id) as distinct_hashes, (select count(*) from public.faq_translations t where t.item_id = i.id) as translation_rows from public.faq_items i where i.id = 'fa000002-0000-4000-8000-000000005003';
```
- All **71** translations, de-DE and fr-FR included, carry source hash `7680af2a926b`. That is the sha256 of the **old** English
  (computed with `lib/faq/source-hash.ts`'s formula; the current English hashes to `4e0c4bfd09a2`).
- A page shows only fresh translations (`lib/faq/translation.ts` `isFresh`), so **the question is hidden on every non-English page
  until the next FAQ translator run** re-translates it. It is **pending, as expected**; nothing is broken.
- The translator is the GitHub workflow `faq-translate`, scheduled hourly at :25; its last runs were 17:59, 10:30 and 02:38, so GitHub
  fires it irregularly.
- ⚠️ **When it runs, it writes 71 rows and calls `/api/revalidate` for `marketing-faq`.** That is a hard expiry of every FAQ-reading
  page, the same mechanism as tonight. Caches are no longer deploy-cold and it's one tag, not three, so the risk is lower; but until fix
  #2 is in, each of those renders reads the 1.9 MB table. If you'd rather not risk it tonight, disable the `faq-translate` workflow in
  GitHub Actions until #1/#2 are built. That is your decision; I changed nothing.

**Reference manual:** V17.17 committed on local `main`, **not pushed** (no ignoreCommand: a push would deploy).
- Contents: the deploy record at the top of Open items; a new section **# Database outage, 23 December 2026 (V17.17)**; items 106,
  131, 133 and 142 done, 109 partly done; new items 145 (sitemap resubmission in GSC and Bing), 146 (the fixes above), 147 (card
  machine translations pending; the translator's revalidate) and 148 (check the 23:00 sweep); a changelog entry.
- batch-2 was fast-forwarded to the same commit.

## 7. What you still do by hand

1. Supabase dashboard → Reports: look at Memory / Disk IO for 21:35–22:05, to confirm the mechanism.
2. Vercel logs: search "items over 2MB" (§3's amplifier).
3. Decide whether to pause the `faq-translate` workflow until fixes #1/#2 are in (§6).
4. Open item 141 (admin signup check from `/fr` with a Pacific/Noumea zone). Resubmit the sitemap in Google Search Console and Bing
   Webmaster Tools (item 145).
5. Say which fixes from §5 to build.

## Undo (only if Dominic asks)

Nothing in production was changed in this workstream. The manual commit can be dropped locally with
`git reset --hard <previous main>` on main and on batch-2 (local only, never pushed).
