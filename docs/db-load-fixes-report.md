# db-load-fixes — report (24 December 2026; updated after Q1 = A, Q2 = A)

Fixes #1, #2, #4 and #5 from docs/db-outage-23dec-report.md §5 are built, checked locally and committed on `batch-2`: **`a07518c2`** (the code), `4ff1348b` (the first report) and **`d81b7adc`** (this round: the harness re-pins and manual V17.20). Local `main` is level with batch-2 at `d81b7adc`. **Nothing is deployed or pushed** (`origin/main` is still `33f540c3`). The production database was only read: light, read-only queries in the first round, and none in this round.

## 0. This round (your answers Q1 = A, Q2 = A)

- **Q1 = A: re-pinned.** Seven of the eight source-shape checks now pin the new code, each marked "⚠️ RE-PINNED (db-load-fixes …, Dominic Q1 = A)":
  - **scripts/perf-1.cjs ×4:**
    - the `shared()` line now pins `cache(unstable_cache(coalesced(key, read), …))`;
    - "strict reads throw … the FAQ rows" now pins `readFaqTranslations(true, [locale])` + `readFaqEnglish()` + both `throw` lines;
    - "the cached FAQ page reads EVERY input strictly" now pins the country list / catalogue / switches + `rowsFor` through `fc.marketingFaqEnglish` / `fc.marketingFaqLocale`, and still never `published(` / `world()`;
    - "db-migrate … calls the endpoint, inside a try" now pins `await refreshAfterApply(rel, { noRevalidate })` + the `try { return await (revalidate || rp.revalidatePages)(…) }` + the `WARNING` catch.
  - **scripts/vercel-cost-1.cjs ×3:**
    - the same `shared()` line;
    - revalidate-pages' command line (now reads `--now`; every tag by default as before);
    - db-migrate's call via `refreshAfterApply`.
  - **The eighth,** vercel-cost-1's "this work changed only its own files", needed no edit. It only failed because the work was still uncommitted, and it passes now.
- **Results (one file at a time):**
  - **perf-1 46 passed / 5 failed**, and **vercel-cost-1 27 / 3**. Those are exactly the failing lines each had at `df427ee8`: none new, none gone.
  - db-load-fixes still 59 / 0.
  - ESLint on the two harnesses is clean.
  - No other file changed this round.
- **Q2 = A:** recorded in manual item 150. faq-countries keeps its own cached result, built from the per-locale reads, each read once.
- **Manual V17.20:** open item 153 done (struck, with the result), item 150 records Q2, plus a changelog entry.
- **State:** nothing running. No dev server or browser was used this round. No SQL, no production request.

## 1. Summary

| Fix | What it does now | Proof |
|---|---|---|
| #2 FAQ reads one locale | A FAQ page reads only the translations it can show (its locale's `overrideChain`) plus the English. They are cached as one English entry plus one entry per translation locale, and the old every-locale entry is gone. | /uk, /fr, /nc and /de FAQ are byte-identical before vs after. A cold /fr/faq made **one** `locale=in.(fr-FR)` read (44 rows). A cold page miss reads **~51 KB instead of ~1.89 MB**. |
| #1 No hard expiry | `revalidateMarketing`, `/api/revalidate` and therefore `revalidate-pages.cjs`, `db-migrate`, the FAQ translator and the admin writers all call `revalidateTag(tag, 'max')` (stale-while-revalidate). `{ expire: 0 }` now happens only with `"now": true` or `revalidate-pages.cjs --now` (off by default). New `db-migrate … --no-revalidate`. | The route was called in the harness (§4.3). `--no-revalidate` printed its tags (§4.4). |
| #4 Warm-up script | `scripts/warm-cache.cjs` GETs the sitemap's public pages at 5/s, one at a time (2 at most). It has `--dry-run`, `--limit`, a progress line, no retries, and stops itself past `--max-errors`. | `--dry-run --limit 20` lists the right URLs (§4.5). **Never run against production.** |
| #5 Coalescing | In `shared()`, identical concurrent misses within one instance share one in-flight read. Nothing else changes. | Harness §1, 8 checks. |

There is no wording or layout change.

## 2. Flags (read these first)

- **Commit base.** The brief says batch-2 is "level with local main 89d3d26e". When I started, both were actually at **`df427ee8`** (V17.18, the refman-outage-23dec manual commit, docs only, one commit after 89d3d26e). I built on df427ee8. This isn't a contradiction, so I didn't stop.
- **Your "fr-NC → fr-FR → English" example.** There is no fr-NC locale. New Caledonia's `country_settings.locale` is `fr-FR` (SQL 3), so /nc/faq reads exactly what /fr/faq reads. Real regional chains look like fr-SN → fr-FR + fr-SN, de-CH → de-DE + de-CH, and en-CA → en-US + en-CA. On "English fallback", behaviour is unchanged: a non-English page hides a question that has no fresh translation rather than showing the English; an English-variant page (en-US …) shows its own fresh row, otherwise the English.
- **"The sitemap's faq-countries keeps its own light read."** (Confirmed by you, Q2 = A.) I took this to mean: faq-countries keeps its own cached result (the `faq-countries` entry, ~18 KB), built from the same small per-locale reads, each read once. It is not one small query. When everything is cold it is ~108 locale-sized reads (≈1.95 MB in total, four page locales at a time), cached afterwards and refreshed in the background. A single "light" read without the answer text can't reproduce the exact list: whether a translated answer resolves can drop a question and change `updatedAt`. If you meant something else, tell me.
- **A finding that changes the picture (Next 16).** `unstable_cache` skips the cache when it is nested inside another `unstable_cache` (node_modules/next/dist/server/web/spec-extension/unstable-cache.js:150: "when we are nested inside of other unstable_cache's we should bypass cache"). So **before this fix, every cold FAQ page (an `faq-page` entry) read the whole translations table itself, whatever the 2 MB limit**. Locally, four cold FAQ pages made four whole-table reads (§4.2). It is also why the inner per-locale pieces can't deduplicate on their own: `computeFaqCountries` now reads the English once and each locale once itself.
- **Final-chat format.** You asked for both "show every SQL statement in chat" and "only a two-line summary" in the final reply. I've put the SQL in fenced blocks after the two summary lines, as in earlier workstreams.

## 3. What changed (all in `a07518c2`)

- **lib/marketing-cache.ts**
  - `coalesced(key, read)` (fix #5): one in-flight promise per key + JSON of the arguments, forgotten once it settles or fails.
  - `shared()` = `cache(unstable_cache(coalesced(key, read), …))`. It wraps the read, not the `unstable_cache` call, so a page still collects the tags on every call.
  - `refreshProfile(now)` gives `'max'`, or `{ expire: 0 }` only for `now === true`. `revalidateMarketing(tags, why, { now })`. Admin callers are unchanged and are therefore stale-while-revalidate now: Admin › FAQ, Countries, comparison status, billing.
  - `lib/comparison-server.ts`'s single-country `expire: 0` (one page) is unchanged.
- **app/api/revalidate/route.ts:** body `{"tags": [...], "now"?: true}`. Comparison tags use the same profile. It logs `[revalidate] <mode>: …` and answers `{"revalidated": [...], "mode": "stale-while-revalidate" | "now"}`. The secret, allow-list and 401/400/503 rules are unchanged.
- **scripts/revalidate-pages.cjs:** `revalidatePages(tags, { now })` sends `{tags}` by default, or `{tags, now: true}`. The CLI has `--now`. The log line names the mode.
- **scripts/db-migrate.cjs:** `--no-revalidate` prints `revalidate later: <tags>` and asks the site nothing. The refresh moved into `refreshAfterApply` (exported, never fails a run).
- **lib/faq/public.ts**
  - `faqRowLocales(locale)` = `overrideChain(locale)`, exactly the locales `shownRow` consults.
  - `readPublished(strict, locales)` = `readFaqEnglish()` + `readFaqTranslations(strict, locales)`. `[]` sends no query.
  - The in-memory 60 s cache is per locale.
  - `strictFaqInputs` hands out `rowsFor(locale)`, which reads each piece once per computation.
  - `computeFaqCountries` resolves each country from its own locale's rows, four page locales at a time.
- **lib/faq/public-cache.ts:** `faq-english` (one entry), `faq-translations-of-locale` (one per locale) and `marketingFaqRows(locale)`, which puts them together. The every-locale `faq-rows` entry is removed. Strictness is unchanged: a failed read throws and is never kept.
- **scripts/warm-cache.cjs** (new, fix #4). **scripts/db-load-fixes.cjs** (new harness, 59 checks).
- **scripts/harnesses.json:** db-load-fixes.cjs listed; warm-cache.cjs under `operational_read_only`, never swept.
- **scripts/perf-1.cjs:** the two `expire: 0` pins re-pinned (§5).
- **docs/reference-manual.md V17.19:**
  - items 146/149/150/151 marked built, not deployed;
  - new items 153 (the source-shape pins) and 154 (warm-cache never run on production);
  - § 49 "🔴 RELEASE RULE — DEPLOY, WARM UP, THEN MIGRATE, THEN THE TRANSLATOR";
  - the outage section and the changelog updated.

## 4. Checks (local, one at a time)

I started my own dev server (none was running), on `http://hatchgrab.localhost:3000` against the production database, read-only. I restarted it between runs, one at a time, and stopped it at the end. No browser was used; every check was curl. For each cold run I moved the local data cache (`.next/dev/cache/fetch-cache`) aside first.

### 4.1 FAQ before vs after: identical

The "before" capture used the old code with a cold cache (08:56:46–08:57:07Z). The "after" capture is the final code with a cold cache (09:17:51–09:18:11Z). For each page I compared the FAQ section `<section class="band features-page">…</section>` plus the FAQPage JSON-LD, all visible text, and the hreflang `<link rel="alternate">` set:

| Page | FAQ section + JSON-LD | Visible text | hreflang links | Questions |
|---|---|---|---|---|
| /uk/faq | IDENTICAL (25,797 B) | IDENTICAL | IDENTICAL (211) | 34 |
| /fr/faq | IDENTICAL (28,363 B) | IDENTICAL | IDENTICAL (211) | 31 |
| /nc/faq | IDENTICAL (27,567 B) | IDENTICAL | IDENTICAL (211) | 31 |
| /de/faq | IDENTICAL (27,284 B) | IDENTICAL | IDENTICAL (211) | 31 |

`diff` of the /fr/faq FAQ extract before vs after printed nothing. The two intermediate versions (per-chain entries at 09:10, per-locale entries at 09:12) were also identical. The dev log showed the same show_in hides and "no up-to-date translation" lines as before, for example the card-machine answer …5003 being hidden on non-English pages, which is item 147.

Rules the harness proves in every case: `shownRow` run over only `faqRowLocales`' rows answers exactly as over every locale's rows. That's 4,640 cases (114 locales + 2 unknown tags × 40 random tables of fresh, stale, failed and missing rows). The fresh-translation rule, show_in and single-plan answers run through the same unchanged `resolveFaqPage`.

### 4.2 Bytes and reads per FAQ cache miss

Row bytes are the JSON of the selected columns (SQL 1 and 2):

| A cold miss of… | Before | After |
|---|---|---|
| translations read | **all 2,679 rows, 1,869,190 B** (every page) | /fr, /nc: fr-FR 44 rows, **28,687 B** · /de: de-DE 44 rows, **27,858 B** · /uk: **no query** · largest locale 46,213 B |
| English (sections + questions) | 22,584 B | 22,584 B |
| **Total per FAQ page** | **≈ 1.89 MB** | **≈ 51 KB** (fr/nc/de), 22.6 KB (uk), so ~37× lighter |
| Largest cache item (local file) | 1,974,215 B (`faq-rows`, ~2.07 MB double-encoded in production, at Vercel's 2 MB limit) | 45,906 B |

Supabase edge logs, filtered to the local client:

- **Before, 4 cold pages (08:56:40–08:57:15):** `faq_translations` was read **4 times, each `0-2678/*`** (the whole table), with faq_items ×4 and faq_sections ×4. That's ≈ 7.57 MB of translations.
- **After, 4 cold pages plus faq-countries from cold (run A, 09:17:51–09:18:11):** 108 `faq_translations` reads, every one with a single `locale=in.(…)` filter (105 distinct locales), and **0 whole-table reads**. faq_items ×4, faq_sections ×4. That's ≈ the table once (1.87 MB) plus ≈ 85 KB of page repeats, ≈ 2.04 MB in all. faq-countries pays this once; it is then cached and refreshed in the background.
- **Cold /fr/faq on its own (run B, 09:18:24):** only the FR page entry was moved aside. Result: **exactly one `faq_translations` read, `locale=in.(fr-FR)`, `0-43/*` (44 rows)**, plus one faq_items and one faq_sections read. Rendered in 3.8 s; the FAQ was identical to before.

### 4.3 Stale-while-revalidate (the calls)

These come from `node scripts/db-load-fixes.cjs`. The real route module is bundled with `next/cache` recording its calls. I didn't call the dev server's /api/revalidate, because its secret lives in .env.local, which I don't read.

```
POST /api/revalidate {"tags":["marketing-faq","marketing-plans","comparison-GB"]} → 200 {"revalidated":["marketing-faq","marketing-plans","comparison-GB"],"mode":"stale-while-revalidate"}
revalidateTag calls: [["marketing-faq","max"],["marketing-plans","max"],["comparison-GB","max"]] · log: [revalidate] stale-while-revalidate: marketing-faq, marketing-plans, comparison-GB
POST /api/revalidate {"tags":["marketing-faq"],"now":true} → 200 {"revalidated":["marketing-faq"],"mode":"now"} · revalidateTag calls: [["marketing-faq",{"expire":0}]] · log: [revalidate] now: marketing-faq
revalidate-pages bodies: {"tags":["marketing-countries","marketing-plans","marketing-faq"]}  ·  {"tags":["marketing-faq"],"now":true}
revalidate-pages log: revalidate: http://127.0.0.1:63520 refreshed marketing-countries, marketing-plans, marketing-faq (harness) — stale-while-revalidate.  ·  revalidate: http://127.0.0.1:63520 refreshed marketing-faq (harness) — NOW (expired at once: --now).
```

`revalidateMarketing(tags, why)`, the admin writers' call, gives `[["marketing-plans","max"]]`. A wrong secret still gets 401 and an unknown tag 400, and nothing is refreshed.

### 4.4 db-migrate --no-revalidate

```
db-migrate: revalidate later: marketing-countries, marketing-plans, marketing-faq (--no-revalidate; after the warm-up run: REVALIDATE_SECRET=… node scripts/revalidate-pages.cjs)
```

The site was asked nothing. Without the flag it calls `revalidatePages` (stale-while-revalidate), and a failure is still only a WARNING line. Shown through `refreshAfterApply`; no migration was run.

### 4.5 warm-cache --dry-run --limit 20

I ran it against a copy of the sitemap saved from the local dev server, so **production got no request at all**. The addresses in it are the production ones.

```
warm-cache: 2181 addresses in the sitemap · 2181 public pages on https://www.hatchgrab.com · 0 refused · 20 to fetch
warm-cache: DRY RUN — no page requested. At 5/s, 1 at a time, this would take about 0.1 minutes:
     1  GET https://www.hatchgrab.com/ax              11  GET https://www.hatchgrab.com/al/food-truck-pre-order-system
     2  GET https://www.hatchgrab.com/ax/features     12  GET https://www.hatchgrab.com/al/food-truck-online-ordering
     3  GET …/ax/product-information                  13  GET …/al/food-truck-kitchen-display-system
     4  GET …/ax/food-truck-pre-order-system          14  GET …/al/guides/food-truck-pre-orders
     5  GET …/ax/food-truck-online-ordering           15  GET https://www.hatchgrab.com/dz
     6  GET …/ax/food-truck-kitchen-display-system    16  GET …/dz/features
     7  GET …/ax/guides/food-truck-pre-orders         17  GET …/dz/product-information
     8  GET https://www.hatchgrab.com/al              18  GET …/dz/food-truck-pre-order-system
     9  GET …/al/features                             19  GET …/dz/food-truck-online-ordering
    10  GET …/al/product-information                  20  GET …/dz/food-truck-kitchen-display-system
```

(The real output has one address per line; it's condensed here.) The full run would be 2,181 pages, ≈ 7.3 minutes at 5/s. A 6-page real run against the **local** dev server only (`--base=http://hatchgrab.localhost:3000 --rebase --rate 2`) gave `[6/6] ok 6 · errors 0/10` and `statuses {"200":6}`. In the harness, against a stand-in site on 127.0.0.1:

- 10 pages at 10/s, never two at once, ≥ 85 ms apart;
- concurrency 2 never had more than two in flight;
- with `--max-errors 3` it stopped after 4 failing requests out of 12, with no retries;
- every request was a GET;
- /api, /trucks/…, /o/, order, checkout, dashboard, manage, admin, login, auth, embed, demo, any query string and any other origin are all refused.

**How to run it after a deploy** (also in the script's header and manual § 49):

1. Deploy at a quiet hour and wait for Ready.
2. `node scripts/warm-cache.cjs --dry-run --limit 20` (optional; reads only the sitemap).
3. `node scripts/warm-cache.cjs` (≈ 7–8 minutes; watch the progress line). If it stops on errors, check Supabase, wait, and run it again.
4. Run post-deploy migrations only after that.
5. About 15–20 minutes later, re-enable FAQ translate.

### 4.6 Harnesses, one file at a time

For any harness that failed, I ran the same file in a scratch worktree at `df427ee8` and compared the exact failing lines. The worktree is removed.

| Harness | After | At HEAD df427ee8 | New failures |
|---|---|---|---|
| db-load-fixes (new) | **59 / 0** | — | — |
| perf-1 | first round 42 / 9 → **after the Q1 re-pins 46 / 5** | 45 / 5 | **none** (the 5 are HEAD's own lines; 51 checks, one new) |
| vercel-cost-1 | first round 23 / 7 → **after the Q1 re-pins 27 / 3** | 27 / 3 | **none** |
| compare-cache-1 | 53 / 0 | — | none |
| cwv-1 | 26 / 1 | 26 / 1 | none (same line) |
| cwv-2 | crashes: `_lp-till-pack-2` patch | same crash | none |
| faq-1 | 175 / 35 | 175 / 35 | none (same lines) |
| faq-2 | 134 / 39 | 134 / 39 | none |
| faq-3 | 160 / 38 | 160 / 38 | none |
| faq-4 | crashes: `trial-column-1-table: no trial column — stale anchor` | same crash | none |
| faq-translate-fix | 42 / 0 | — | none |
| site-accuracy-fixes (the sitemap) | 20 / 0 | — | none |
| seo-fixes | 82 / 5 | 82 / 5 | none |
| seo-geo-2 | 77 / 12 | 77 / 12 | none |
| seo-wording | 28 / 0 | — | none |
| seo-wording-2 | 43 / 0 | — | none |
| marketing-country-parity | 106 / 145 | 106 / 145 | none |
| website-content-v3 (landing) | 43 / 0 | — | none |
| site-chrome-1 (landing chrome) | 27 / 8 | 27 / 8 | none |

Also: `npx tsc --noEmit -p .` exits 0. ESLint on the changed files reports 0 errors and 1 warning (revalidate-pages.cjs's unused disable directive, which was already there at HEAD). No production build was run, per the memory rules.

## 5. Harness pins

- **Re-pinned (they pinned the old `expire: 0` behaviour), in scripts/perf-1.cjs:**
  - "a write EXPIRES the tag at once — revalidateTag(tag, { expire: 0 })" now checks `revalidateTag(t, profile)` + `refreshProfile`;
  - "each tag expired ONCE with { expire: 0 }" now checks each tag refreshed once with `'max'`, mode stale-while-revalidate, plus a new check that `"now": true` expires at once.
- **First round: not re-pinned (they pin the text of code I moved; that brief allowed only expire-0 re-pins). Re-pinned in this round after Q1 = A (§0); the eighth passes as it is:**
  - perf-1:
    - the `shared()` line, which now wraps `coalesced(key, read)`;
    - "db-migrate … calls the endpoint, inside a try", which moved into `refreshAfterApply`;
    - "strict reads throw … the FAQ rows", where the `readPublished(true)` text became the per-locale reads;
    - "the cached FAQ page reads EVERY input strictly", where the input list's text changed.
  - vercel-cost-1:
    - the same `shared()` line;
    - the revalidate-pages CLI regex, which now parses `--now`;
    - db-migrate's refresh call;
    - "this work changed only its own files".
  - Each behaviour is still checked by scripts/db-load-fixes.cjs, including strictness: an unreadable table throws on the shared path and reads empty with a log on the plain path. Manual item 153.

## 6. Decisions for you

Both answered:

- **Q1 = A:** re-pin the 8 source-shape checks. Done (§0).
- **Q2 = A:** faq-countries as built is right. Recorded in manual item 150.

No open decisions from this workstream.

Not built, as the brief asked: keeping data entries across deploys, and a compute size above Micro (your call, item 146).

## 7. State left behind

- **Git:** `batch-2` = local `main` = **`d81b7adc`** (on top of `a07518c2` and `4ff1348b`), **not pushed** (`origin/main` = `33f540c3`; a push of main deploys). The untracked docs/demo-origin-report.md and docs/gemini-claims-check-report.md were left untouched and uncommitted. This updated report follows in its own commit.
- **Nothing running.** My dev server (started 6 times in sequence, each stopped by id) is stopped. No browser was used. warm-cache was never run against production.
- **Local data cache:** `.next/dev/cache/fetch-cache` now holds the entries the new code wrote. The old stale one was moved to scratch and deleted; it's a regenerable cache.
- **Production:** only read. No migration, no revalidate, no write. The FAQ translate workflow is still `disabled_manually`; I didn't touch it.

## 8. SQL run (all read-only)

**This round: none.** Below is everything from the first round.

Postgres (Supabase MCP `execute_sql`):

```sql
-- 1. bytes per locale set (before = every locale)
with t as (select locale, octet_length(json_build_object('item_id',item_id,'section_id',section_id,'locale',locale,'question',question,'answer',answer,'answer_single_plan',answer_single_plan,'title',title,'source_hash',source_hash,'status',status,'translated_at',translated_at)::text) as b from public.faq_translations)
select 'all locales (before, every miss)' as read, count(*) as rows, sum(b) as bytes from t
union all select 'fr-FR (/fr/faq)', count(*), coalesce(sum(b),0) from t where locale in ('fr-FR')
union all select 'fr-FR + fr-NC (/nc/faq)', count(*), coalesce(sum(b),0) from t where locale in ('fr-FR','fr-NC')
union all select 'de-DE (/de/faq)', count(*), coalesce(sum(b),0) from t where locale in ('de-DE')
union all select 'en-GB (/uk/faq): no translations read', 0, 0
union all select 'largest single locale', max(n), max(s) from (select locale, count(*) n, sum(b) s from t group by locale) x;
```
Result: all 2,679 rows / 1,869,190 B · fr-FR 44 / 28,687 · fr-FR+fr-NC 44 / 28,687 (no fr-NC rows) · de-DE 44 / 27,858 · largest 44 / 46,213.

```sql
-- 2. the English half
select 'faq_items (published) + faq_sections — the English entry' as read,
  (select count(*) from public.faq_items where status = 'published') + (select count(*) from public.faq_sections) as rows,
  (select coalesce(sum(octet_length(json_build_object('id',id,'section_id',section_id,'position',position,'question_en',question_en,'answer_en',answer_en,'answer_single_plan_en',answer_single_plan_en,'show_in',show_in,'status',status,'published_at',published_at)::text)),0) from public.faq_items where status = 'published')
  + (select coalesce(sum(octet_length(json_build_object('id',id,'position',position,'title_en',title_en)::text)),0) from public.faq_sections) as bytes;
```
Result: 44 rows / 22,584 B.

```sql
-- 3. the four pages' locales
select country_code, locale from public.country_settings where country_code in ('GB','FR','NC','DE') order by country_code limit 4;
```
Result: DE de-DE · FR fr-FR · GB en-GB · NC fr-FR.

Supabase edge logs (MCP `query_logs`, read-only). `cityHash64(...) % 1000 = 132` is the local client; no IP address was printed.

```sql
-- L0 (before compaction; the "before" window)
select timestamp, substring(toString(log_attributes['request.path']),1,40) as path, substring(toString(log_attributes['request.search']),1,140) as search, toString(log_attributes['response.headers.content_range']) as range from logs where source = 'edge_logs' and substring(toString(log_attributes['request.headers.user_agent']),1,4) = 'node' and positionCaseInsensitive(toString(log_attributes['request.path']), 'faq') > 0 order by timestamp asc limit 20
-- L1 08:59:25–09:00:30
select timestamp, substring(toString(log_attributes['request.search']),1,40) as search_head, substring(toString(log_attributes['request.search']), 150, 80) as search_tail, toString(log_attributes['response.headers.content_range']) as range from logs where source = 'edge_logs' and substring(toString(log_attributes['request.headers.user_agent']),1,4) = 'node' and positionCaseInsensitive(toString(log_attributes['request.path']), 'faq_translations') > 0 order by timestamp asc limit 100
-- L2 09:10:30–09:11:30
select substring(toString(log_attributes['request.path']),1,30) as path, count(*) as reads, groupArray(toString(log_attributes['response.headers.content_range'])) as ranges from logs where source = 'edge_logs' and substring(toString(log_attributes['request.headers.user_agent']),1,4) = 'node' and positionCaseInsensitive(toString(log_attributes['request.path']), 'faq') > 0 group by path order by path limit 10
-- L3 09:10:30–09:12:00
select substring(toString(log_attributes['request.path']),1,30) as path, count(*) as reads, min(timestamp) as first, max(timestamp) as last from logs where source = 'edge_logs' and substring(toString(log_attributes['request.headers.user_agent']),1,4) = 'node' and positionCaseInsensitive(toString(log_attributes['request.path']), '/rest/v1/') > 0 group by path order by path limit 30
-- L4 09:10:30–09:12:00
select substring(toString(log_attributes['request.path']),10,22) as path, cityHash64(toString(log_attributes['request.headers.cf_connecting_ip'])) % 1000 as client, count(*) as reads, countIf(positionCaseInsensitive(toString(log_attributes['request.search']), 'locale=in.') > 0) as locale_filtered, groupUniqArray(toString(log_attributes['response.headers.content_range'])) as ranges from logs where source = 'edge_logs' and positionCaseInsensitive(toString(log_attributes['request.path']), '/rest/v1/faq') > 0 group by path, client order by path, client limit 20
-- L5 09:12:45–09:14:30
select substring(toString(log_attributes['request.path']),10,22) as path, cityHash64(toString(log_attributes['request.headers.cf_connecting_ip'])) % 1000 as client, count(*) as reads, countIf(positionCaseInsensitive(toString(log_attributes['request.search']), 'locale=in.') > 0) as locale_filtered, countIf(positionCaseInsensitive(toString(log_attributes['request.search']), '%2C') > 0 and positionCaseInsensitive(toString(log_attributes['request.search']), 'locale=in.') > 0 and positionCaseInsensitive(substring(toString(log_attributes['request.search']), positionCaseInsensitive(toString(log_attributes['request.search']), 'locale=in.')), '%2C') > 0) as multi_locale, countIf(toString(log_attributes['response.headers.content_range']) like '%2678%') as whole_table from logs where source = 'edge_logs' and positionCaseInsensitive(toString(log_attributes['request.path']), '/rest/v1/faq') > 0 group by path, client order by path, client limit 20
-- L6 09:13:40–09:15:00, again 09:13:40–09:16:00, and L7 09:18:20–09:20:00 (same text)
select timestamp, substring(toString(log_attributes['request.path']),10,22) as path, substring(toString(log_attributes['request.search']), positionCaseInsensitive(toString(log_attributes['request.search']), 'locale='), 30) as locale_filter, toString(log_attributes['response.headers.content_range']) as range from logs where source = 'edge_logs' and cityHash64(toString(log_attributes['request.headers.cf_connecting_ip'])) % 1000 = 132 and positionCaseInsensitive(toString(log_attributes['request.path']), '/rest/v1/faq') > 0 order by timestamp asc limit 20
-- L8 09:17:45–09:18:40 (runs A and B)
select if(timestamp < toDateTime64('2026-12-24 09:18:20', 6), 'A full cold (4 pages)', 'B cold /fr/faq page only') as run, substring(toString(log_attributes['request.path']),10,22) as path, count(*) as reads, uniqExact(toString(log_attributes['request.search'])) as distinct_queries, countIf(toString(log_attributes['response.headers.content_range']) like '%2678%') as whole_table, groupUniqArray(substring(toString(log_attributes['request.search']), positionCaseInsensitive(toString(log_attributes['request.search']), 'locale='), 24)) as filters from logs where source = 'edge_logs' and cityHash64(toString(log_attributes['request.headers.cf_connecting_ip'])) % 1000 = 132 and positionCaseInsensitive(toString(log_attributes['request.path']), '/rest/v1/faq') > 0 group by run, path order by run, path limit 20
-- L9 08:56:40–08:57:15 (the "before" window, logs complete)
select substring(toString(log_attributes['request.path']),10,22) as path, count(*) as reads, countIf(positionCaseInsensitive(toString(log_attributes['request.search']), 'locale=') > 0) as locale_filtered, groupArray(toString(log_attributes['response.headers.content_range'])) as ranges, min(timestamp) as first, max(timestamp) as last from logs where source = 'edge_logs' and cityHash64(toString(log_attributes['request.headers.cf_connecting_ip'])) % 1000 = 132 and positionCaseInsensitive(toString(log_attributes['request.path']), '/rest/v1/faq') > 0 group by path order by path limit 10
```

## 9. Undo (only if Dominic asks)

No database change was made, so there is nothing to undo there.

- **To take back only this round's re-pins and manual V17.20:** `git revert d81b7adc`.
- **To take back all of db-load-fixes:** `git revert d81b7adc 4ff1348b a07518c2` on batch-2.

Then fast-forward main to batch-2. Nothing has been pushed, so nothing is live.
