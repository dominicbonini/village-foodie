# vercel-usage-1: Vercel costs, find and fix (30 December 2026)

**Scope:** branch batch-2, committed there, local main fast-forwarded. Not pushed, not deployed. No cache purge or revalidation on
production.

**How it was investigated:**
- **Vercel CLI:** still logged out (`vercel whoami` → "Logged out"). So no Vercel logs, usage API or per-route durations. The figures
  are Dominic's cost export, plus what follows.
- **Supabase logs and SQL (read-only MCP):** `x-client-info` `runtime=node` marks the requests that came from Vercel functions.
- **Read-only curl of public pages** (user agent "vercel-usage-1-check").
- **The trace files** of the last local production build (1 Dec, Next 16.4.6, 187 functions).
- **GitHub:** deployment and Actions history.
- **The code.**

**Processes:** caffeinate PID 91780, started before this brief, was reused and killed at the end. Dev server 68661 is Dominic's and was
used, not restarted. Only one browser-free capture ran at a time. No build. Nothing is left running.

---

## 0. Summary

| Line (13–30 Dec) | $ | Main cause | Status |
|---|---|---|---|
| Fluid Active CPU | 2.26 | Rendering 600–760 KB marketing pages (ISR regenerations, warm-up, per-request dynamic pages) | warm-up cut (B1); page size is Q1 |
| Provisioned Memory | 2.10 | Steady ~$0.09/day, plus $0.66 on 23 Dec: functions waiting up to their maxDuration on a stalled database | recommend a fetch timeout (C5) |
| Runtime Cache writes | 2.15 | **The FAQ cache entry held every locale (~1.9 MB = ~240 write units of 8 KB), was expired at once, and concurrent misses each wrote it.** Billing started 21 Dec, most likely when Vercel moved the team from (free) Data Cache to Runtime Cache. | **already fixed by db-load-fixes (live since 30 Dec 00:22)**; further cuts B2, C3 |
| Observability Events | 2.12 | 1.77M events at $1.20/M is the Observability Plus event price | dashboard: turn Plus off (C1) |
| ISR writes + reads | 1.46 + 0.65 | Deploy days: a new deployment starts an empty ISR cache, then warm-up wrote ~2,400 pages of ~1.1 MB each; every migration and FAQ write re-staled every page | **B1 warm-up 2,391 → 235 pages; B2 migrations refresh only what they touch** |
| Fast Origin Transfer | 1.24 | Page size (730 KB HTML + 350 KB RSC). 29 Dec's 3.57 GB ≈ the warm-up (2,391 × ~1.1 MB) | B1; Q1 would halve the rest |
| Deployment + Function Storage | 1.03 + 0.87 | **904 deployments kept** since Feb; each landing/FAQ/demo function carried 52 MB of public images, and the PDF functions 20 MB of TypeScript | B3 trace fixes; **retention policy (C2)** |
| Build CPU | 0.56 | 3 production builds and 1 preview since 13 Dec (~$0.14 a build) | fine |
| Invocations | 0.17 | — polling is not a cost | — |

- **Where it lands:** the month is on course for about **$27** at this pace.
- **With the code fixes here, db-load-fixes (already live) and the dashboard settings in C:** about **$11–13 a month**.
- **If Q1 (smaller pages) is also done:** about **$9–11**.
- Both are inside the $20 credit. §6 has the arithmetic.

**Separate Vercel projects (Dominic's follow-up): no.**
- Today a launch costs about **$1.0–1.3**. After these fixes it costs about **$0.5**.
- A split would save about **$0.3 on an app-only launch**, which is **under $1 a month**.
- It would cost weeks of work and put at risk the proxy, the country routing, custom domains, sign-in and SEO on one domain. See §8.

**Hosting the marketing pages elsewhere: no.** Dominic's view holds: visitor traffic already costs $0. What costs money is
regenerating very large pages, and that has to be fixed in any host. See §8.4.

---

## 1. What Vercel's export shows, and what could be checked from here

- **Deployments since 13 Dec (GitHub's deployment list):**
  - Production on 17 Dec 09:19 (f9c711fa), 23 Dec 21:34 (33f540c3) and 30 Dec 00:22 (0528f49d).
  - Preview on 30 Dec 00:22.
  - All were created by the Vercel bot from Dominic's pushes.
- **Bot commits:** no GitHub Action commits or pushes, so none triggers a build.
  - The workflows are competitor-check, daily_scrape, discovery_prune, faq-translate, hatchgrab_scrape, indexnow and process-next-truck.
  - Since 13 Dec: FAQ translate ran 37 times, the HatchGrab scrape 62, the daily scrape 17, discovery prune 17 and IndexNow 3.
- **Deployments kept:** 904 since February. For example, 214 in June and 113 in May, mostly Production.
- **Billing and logs:** the Vercel CLI is logged out, so billing, per-route CPU and log volumes could not be read. The Supabase logs
  stand in for traffic below.

Database requests from Vercel functions (`runtime=node`), by table:

| Table | 27 Dec (quiet day) | 29 Dec 09:00 → 30 Dec 09:00 (deploy and warm-up) |
|---|---|---|
| country_settings | 8,278 | 13,083 |
| outreach_settings (mail aliases, read untagged by every marketing render) | 2,193 | 4,706 |
| competitor_feature_values / _checks | 1,883 / 1,490 | 5,570 / 4,409 |
| faq_translations | 398 (full table, 1.9 MB each) | 4,565 |
| plans / plan_prices / plan_features | ~551 each | ~1,064 each |
| card_terminal_brands (untagged, every product page) | 609 | 3,104 |

- **The busiest table overall is not from Vercel.** `truck_events` had ~41,000 reads a day from a **Supabase edge function** (Deno, run by
  pg_cron, about 2,700 a day for each open van). That is Supabase load, not Vercel cost. It is noted for later.

---

## 2. Part A: the causes

### A1. Runtime Cache (Next's data cache: `unstable_cache` and `fetch`)

**Every data-cache use:**
- None has a key that varies per request, visitor, token, URL query or time.
- All are keyed by name, then country/locale, then deployment.

| Entry (file) | Key | Lifetime | Tags | Distinct keys | Size ≈ (8 KB units) |
|---|---|---|---|---|---|
| country list (lib/marketing-cache.ts `shared`) | perf-1 · country-list · DEPLOYMENT_KEY | none (tag only) | marketing-countries | 1 | ~360 KB (**45**) |
| plan catalogue | perf-1 · plan-catalog · DK | none | marketing-plans | 1 | ~145 KB (18) |
| comparison switches | perf-1 · comparison-flags · DK | none | marketing-countries | 1 | small (1–3) |
| FAQ English (lib/faq/public-cache.ts), **since 24 Dec, live 30 Dec** | perf-1 · faq-english · DK | none | marketing-faq | 1 | ~22 KB (3) |
| FAQ per locale, **since 24 Dec, live 30 Dec** | … · faq-translations-of-locale · DK + [locale] | none | marketing-faq | ≤ 89 | ≤ 46 KB (≤ 6) |
| FAQ page | … · faq-page · DK + [code, locale] | none | all three | ≤ 211 | ~10–40 KB (2–5) |
| FAQ countries (hreflang, sitemap) | … · faq-countries · DK | none | all three | 1 | small |
| plan dates (lib/sitemap-hatchgrab.ts), **22 Dec** | seo-wording · plan-dates · DK | none | countries, plans | 1 | small |
| sitemap entries, **21 Dec** | site-accuracy-fixes · sitemap-hatchgrab · DK | 1 day | all three | 1 | ~400 KB (~50) |
| comparison switches per country (lib/comparison-server.ts) | compare-cache-1 · flags · code · DK | 30 days | comparison-XX | ≤ 211 | small |
| Village Foodie trucks CSV (app/(app)/trucks/[slug]/page.tsx) | the URL | 1 hour | — | 1 | — |
| **before 30 Dec: "faq published", one entry with every locale** | perf-1 · faq-published · DK | none | marketing-faq | 1 | **~1.9 MB (~240)** |

**Not data cache:**
- Any `fetch` without cache options (supabase-js) is not cached outside the build. In Next 16's patch-fetch, `autoNoCache` applies to
  any fetch with no cache config outside build-time prerendering.
- No `"use cache"`, `cacheLife`, `cacheTag`, `getCache` or `@vercel/functions` anywhere.

**What invalidates it:**
- `revalidateMarketing` (Admin › FAQ, Countries, Billing, comparison switches, each with its own single tag).
- `/api/revalidate`, used by db-migrate after every migration (all three tags until this brief) and the FAQ translator after any run
  that wrote (marketing-faq).
- `revalidateComparison` (one country).
- A deployment: the deployment id is in every key, so a new deployment reads nothing old.
- There is no `revalidatePath` anywhere.

**Why the bill started on 21 Dec:**
- Nothing was deployed between 17 and 23 Dec, and the entries existed since November.
- Vercel is moving Data Cache (`fetch`, `unstable_cache`), which was unbilled, onto Runtime Cache, which is billed per **8 KB unit per
  read or write**: $0.40/M read units and $4.00/M write units. For Pro teams "we'll notify you of your migration date".
- 21 Dec is almost certainly this team's migration date. Dominic's Vercel email or the CDN settings page will confirm it.

**Why so many write units, and writes ≈ half of reads (448,621 write and 947,252 read units over ~9 days):**
1. **Size.** Before 30 Dec, the FAQ entry carried every locale: ~1.9 MB, so **~240 units for each write and each read**.
   - The database logs show **~600 full-table FAQ reads a day** before the deploy (12–83 an hour, 29 Dec).
   - 200–450 rewrites a day of that one entry alone gives **50k–110k write units a day**, exactly the range in the export.
2. **Expiry at once (`expire: 0`)** on each migration and each FAQ translator write, so the next read was always a miss.
3. **No coalescing.** Concurrent misses on a cold entry each wrote the same 240-unit value.
   - So each written copy was read only about twice before the next refresh or the next duplicate write. That is the ~2:1 ratio.

**Fixed already:**
- db-load-fixes #2 (FAQ per locale, ≤ 6 units), #1 (stale-while-revalidate) and #5 (coalescing) went **live with the 30 Dec deploy**.
- After the deploy the database logs show **zero full-table FAQ reads**, only per-locale reads.
- The 927 per-locale reads at 08:00–09:00 UTC on 30 Dec followed the FAQ translator's run at 08:23. It wrote 6 translations and
  refreshed marketing-faq.
- **Expected Runtime Cache now: ~$1–1.5 a month, down from ~$7 at the December rate.**
  - The remaining big read is the country list: 45 units, read once by every marketing render.

### A2. ISR and pages

| Page type | Rendering | URLs in the sitemap | HTML / RSC (live, uncompressed) |
|---|---|---|---|
| /<country> landing | ISR, `revalidate = false`, 8 built ahead (GB US IE AU NZ CA FR DE), others on first visit | 210 | /uk 730 KB / 355 KB; /fr 760 / 380 |
| /<c>/features | same | 210 | 731 / 344 |
| /<c>/faq | same | 210 | 627 / 303 |
| /<c>/product-information | same | 210 | 595 / 285 |
| /<c>/guides/food-truck-pre-orders | same | 210 | 599 |
| /<c>/food-truck-* (4 solution pages) | same | 840 | 592 |
| /de/tse-kasse-foodtruck | ISR, `dynamicParams = false` | 1 | 556 |
| comparison pages /<c>/<section>/<slug> (+ .md/.json) | ISR, 30 days, tag comparison-XX | 96 | — |
| /<c>/privacy, /terms, /country-terms (+ unprefixed) | **force-dynamic**: rendered on every request | 399 | — |
| /about, /<c>/compare (noindex), the unprefixed (site) pages | force-dynamic | — (about: 503 KB) | |
| /sitemap.xml | dynamic over a 1-day data-cache entry; the CDN showed HIT | 1 | 414 KB |
| /llms.txt | dynamic, `max-age=3600` but no `s-maxage`, so the **CDN MISSed every time** | — | 307 KB |
| /robots.txt | dynamic (reads the host) | — | 1 KB |

**One page regeneration:**
- It writes HTML plus RSC, about **1.1 MB, or ~135 units of 8 KB** (upper bound, if Vercel meters uncompressed; ~26 units gzipped).
- **Half of every page is flags:** 211 country-picker flags are inline `data:image/svg+xml` images (~190 KB), sent once in the HTML and
  again in the RSC payload. They are the CountryMenu's `src` props from lib/flags.ts.

**Every marketing page carries all three tags:**
- The footer reads the country list and plans.
- The footer FAQ link (`faqHrefFor`) reads that country's resolved FAQ page.
- So **any** refresh of any tag (one migration, one FAQ translation) re-stales every page. The next visit to each page, often a crawler,
  is a full render and an ISR write.

**The warm-up on 30 Dec (scripts/warm-cache.cjs):**
- It requested all 2,391 sitemap addresses: 840 solution, 215 landing, 210 each of product-information, guides, features and FAQ,
  399 legal, 96 comparison and 1 TSE.
- **The 399 legal pages are force-dynamic, so warming them cached nothing.**
- About 1,790 pages became ISR writes: 1,790 × 26–135 units = **47k–240k units**.
- That is **most of the 133k** in the 29 Dec line (Vercel's day boundary; the deploy was 16:22 Pacific). The rest:
  - the build's ~110 prerendered pages;
  - the four post-deploy migrations at 00:38, whose all-tags refresh re-staled every page the warm-up had just written.
- The 3.57 GB of Fast Origin Transfer that day is 2,391 × ~1.1 MB plus organic traffic.

**Every revalidation caller and how wide it is:**

| Caller | Tags | Width before | Now |
|---|---|---|---|
| scripts/db-migrate.cjs (after each migration) | all three | every marketing page and every data entry | **only the tags of the tables the file names (B2)**; 31 of the last 45 migrations refresh nothing |
| FAQ translator (GitHub, hourly :25, refreshes only when it wrote) | marketing-faq | every marketing page (footer link) | unchanged; split proposed (Q2) |
| Admin › FAQ (every save) | marketing-faq | every page | unchanged (Q2) |
| Admin › Countries, comparison, billing model | marketing-countries + one comparison-XX | every page | correct: country data is on every page |
| pricing-check / publish step | comparison-XX (changed countries) | those comparison pages | fine |
| scripts/revalidate-pages.cjs (by hand) | named or all | — | fine |

### A3. CPU and memory

- **Invocations:** $0.17 at $0.60/M is ~16–17k invocations a day.
- **Active CPU:** $2.26 ≈ 1 CPU-hour a day, so **~0.2 CPU-seconds per invocation on average**.
  - That is dominated by rendering 600–760 KB marketing pages: ISR regenerations, warm-ups, and force-dynamic pages such as /about,
    /<c>/compare and the 399 legal pages that crawlers find in the sitemap.
  - Polling (ping 10 s, heartbeat 15 s, the order page's menu 30 s) and the 18 crons (~1,325 runs a day) are short calls. Crons are
    worth ~$0.3–0.5 a month.
- **Per-request work on every page and API call:** the proxy (Node) does a 60-second in-memory country table, plus
  `supabase.auth.getUser()` when a session cookie exists (4,799 `/auth/v1/user` calls on 29–30 Dec).
- **Heavy routes:**
  - Gemini: menu import, demo, inbox drafts.
  - PDF: features PDF and verify-schedule-url (Chromium, 1024 MB, 60 s).
  - Reports and accounting: maxDuration 300 s on dashboard/action, demo, provision-demo, the billing cron and accounting-post.
  - These run rarely; they are not the steady cost.
- **23 Dec (docs/db-outage-23dec-report.md):**
  - From 21:37 the Micro database stopped answering; Postgres restarted at 22:05.
  - supabase-js has **no client-side timeout**. Every function that read the database (pages, polling, crons) waited until its
    maxDuration, up to 300 s, with its memory billed the whole time.
  - The 62.7 GB-hours are roughly 370 two-GB functions × 5 minutes.
  - Role timeouts (anon 3 s, authenticated 8 s, authenticator 8 s) don't help when the server doesn't answer at all.

### A4. Function storage

From the 1 Dec build's traces (187 functions; 1.9 GB summed across functions; median 3.6 MB):
- **public/photos + public/logos + public/screenshots (52 MB) were copied into 12 functions:** landing, /<country>, FAQ ×2, about,
  features PDF, demo, demo return, provision-demo, inbox, outreach attachments, and an internal page.
  - **Cause:** lib/about-server.ts built the photo path from an imported constant
    (`path.join(process.cwd(), 'public', ABOUT_PHOTO_PATH)`), so the tracer couldn't tell which file it meant.
  - About 620 MB per deployment.
- **node_modules/typescript (19.8 MB) in the 4 Chromium functions:** cosmiconfig, under puppeteer, names it for `.ts` config files with
  a lazy require that never runs here.
- **@sparticuz/chromium (69 MB) in the same 4 functions:** needed (PDF).
- **content/legal (9.5 MB) in the 7 legal and sitemap functions:** needed.
- **Messages:** compiled into chunks; no single shared chunk is pathological (86 MB distinct).
- **The bigger factor is retention:** 904 deployments are kept, and storage is billed for each one. See C2.

### A5. Origin transfer

- **Biggest responses:** marketing HTML of 600–760 KB plus RSC of 285–380 KB, /sitemap.xml at 414 KB and /llms.txt at 307 KB.
- **Lesser responses:** the customer menu API is ~25 KB per poll; the dashboard payload is per screen. Both are small next to pages.
- **Warm-up days dominate:** 29 Dec 3.57 GB, about the 2,391 pages.

### A6. Observability events

- **1.77M events at $1.20 per million** is the Observability Plus event rate. Events are requests and invocations (~104k a day), not
  log lines.
- **No Vercel Analytics or Speed Insights** packages are installed. No `instrumentation.ts`.
- **Logging found:**
  - The customer menu API wrote ~8 debug lines per poll, including **the whole items array**.
  - The FAQ wrote one line per hidden question per country on every FAQ computation (210 countries at a time).
  - Both are removed (B4). Log lines don't change the Observability line, but they cost CPU and bury real errors.

---

## 3. Part B: what was changed (batch-2), with checks

No visitor-visible or search-visible change.

| # | Change | Files | Expected saving / month |
|---|---|---|---|
| B1 | **Warm-up warms the core pages only:** every country's landing page (fills the shared data cache: country list, plans, comparison switches, each country's FAQ entry), plus /features, /faq and /product-information for the 8 built-ahead countries, plus /de/tse-kasse-foodtruck. **235 pages instead of 2,391.** `--all` keeps the old run. **Dropped:** 840 solution pages, 210 guides, 202 other product-information, 202 other features, 202 other FAQ, 96 comparison pages (30-day ISR) and the 399 legal pages (force-dynamic, warming cached nothing). Truck order pages are never warmed: they are dynamic, and a warm-up must never touch a live truck. | scripts/warm-cache.cjs | per launch ~1,550 fewer renders: ISR 40k–200k units ($0.16–0.80), FOT ~2 GB ($0.1–0.3), CPU ~$0.05 → **$1–3 a month** at 3–4 launches |
| B2 | **db-migrate refreshes only the tags of the tables a migration names.** country_settings / comparison_publish → countries; plans / plan_prices / plan_features → plans; faq_sections / items / translations → faq. Tables read untagged by every marketing render (card_terminal_brands, outreach_settings, platform_switches, comparison and competitor tables, any other faq_ table) → all three, as before. **None named → no refresh.** `--revalidate-all`, or an unreadable file → all three. **31 of the last 45 migrations would have refreshed nothing.** | scripts/db-migrate.cjs | each skipped migration avoids a full re-render cycle: ~10–20k ISR units plus data-cache rewrites → **$0.5–1** |
| B3 | **Function bundles:** (a) the about photo checked with a literal path, the same file `/about/dominic.jpg` (not in public/, so it answers false, as before) — the 52 MB of public images leave 12 functions; (b) `node_modules/typescript` excluded from every trace (`outputFileTracingExcludes`). | lib/about-server.ts, next.config.ts | ~0.7 GB less per deployment (~37% of the summed trace) → **$0.3–0.6**, more once retention (C2) is on |
| B4 | **Logging:** the menu API's per-request debug lines removed, and one error line only when a read fails (before, the errors were only logged inside the debug lines); the FAQ's per-hidden-question line removed. Real FAQ problems still log. | app/api/menu/[truckId]/route.ts, lib/faq/public.ts | CPU only, small; cleaner logs |
| B5 | **llms.txt kept by the CDN for an hour** (`s-maxage=3600`; the browser's `max-age=3600` unchanged; the CDN key includes the host, so HatchGrab and Village Foodie stay separate). Same text, at most an hour old. | app/llms.txt/route.ts | one function run plus 300 KB saved per AI-crawler fetch: **cents**; no effect on visibility |

**Not done in Part B, because it would change what is served:**
- **Runtime cache keys:** none needed fixing (nothing varies per request). Lifetimes are already "until a tag", with no timers.
- **Marketing pages:** already on-demand (`revalidate = false`) since vercel-cost-1. Only the comparison pages keep a 30-day timer, by
  design.

### Checks

**`node scripts/vercel-usage-1.cjs` → 30 passed, 0 failed:**
- migrationTags on synthetic SQL and on real files (20261184 → plans, 20261192 → plans + faq, 20261195 → nothing);
- refreshAfterApply asks nothing, plans only, everything with `--revalidate-all` or an unreadable file, and `--no-revalidate` prints
  the narrowed tags;
- the warm-up plan (core vs `--all`, trucks refused, CORE_SEGMENTS = lib/built-ahead-countries.ts);
- the literal about path = ABOUT_PHOTO_PATH;
- the typescript exclusion, and no server code importing typescript;
- no console.log in the menu API;
- the llms.txt header.

**Pages render the same:**
- `--capture` from the dev server **before** (the four page-touching files stashed) and **after**.
- `--compare`: **10 of 10 identical**: /uk, /uk/features, /uk/faq, /uk/product-information, /fr, /about, /llms.txt, /sitemap.xml,
  /robots.txt and the test truck's /api/menu/test-kitchen.
- Same status, same headers (llms.txt differs only in the intended `s-maxage`), same canonical/hreflang links, same visible HTML.
- The visible HTML is compared after stripping dev noise: nonces, `self.__next_r`, the attribute order on the first render after a
  compile, `<link>` order, and the dev RSC debug records.
- Two "after" captures matched each other 10/10 with the same rule, so the rule hides only noise.

**Other harnesses:**
- db-load-fixes: 59/0. perf-1: 51/0 (their pins on db-migrate and the warm-up still hold).
- vercel-cost-1: 26/4. Three were failing before this work: "byte-identical to d309e4ef", which lists files changed since November,
  such as Android splash images. The fourth is its scope check ("only its own files changed"), which any uncommitted work trips.
- tsc clean.
- eslint on the changed files: the menu route has the same 40 `no-explicit-any` errors as HEAD and no new warning.

**Bundle:**
- Only cosmiconfig names `typescript` in any trace (all four Chromium functions scanned), and it loads it lazily.
- No production build was run. The trace saving is measured on the 1 Dec build. The next Vercel build applies it.
- Worth a glance after the deploy: Vercel → the deployment → Functions → size of `/[country]` and features-pdf.

---

## 4. Part C: recommendations (not done)

| # | What | Saving / month | Effort | Risk | SEO / AI |
|---|---|---|---|---|---|
| C1 | **Observability Plus off** (Team Settings → Observability or Billing). It is the only line that is pure overhead. Keep the free Observability. | **~$3.7** | 1 min | lose 30-day logs and queries | none |
| C2 | **Deployment retention** (Project Settings → Security → Deployment Retention Policy): Preview and Canceled/Errored 1 week, Production 1 month (the current production and recent rollbacks stay). 904 kept today. | **~$2.5–3** (most of $3.35) | 2 min | older rollbacks gone | none |
| C3 | **Spend Management:** Billing → Spend Management, amount $30, notify at 50/75/100%. **Do NOT tick "pause production deployments".** Also Usage → alerts on Runtime Cache and ISR writes. | — | 2 min | none | none |
| Q1 | **Flags as static files** (`/flags/3x2/<CODE>.svg` from public/, served free by the CDN) instead of inline data-URIs. The same images, but `src` changes and the 211 hidden-dialog images need `loading="lazy"` (or they would all download on page load), so first open of the picker may draw them a moment later. **Pages drop from ~1.1 MB to ~0.7 MB (HTML + RSC).** | **~$1.5–2.5** (ISR writes and reads, FOT, CPU and the cost of every future regeneration) | ½ day | low; visible only as a possible flag pop-in on first open | none (decorative, `alt=""`) |
| Q2 | **FAQ link on its own tag.** Today every page carries marketing-faq only because the footer asks "does this country's FAQ show anything?". Give that answer its own small entry and tag (`marketing-faq-links`). On a FAQ refresh, compare the fresh set of countries with content to the cached one, and refresh the link tag only if it changed. A translator run or an answer edit would then refresh only the FAQ pages (~210), not ~2,000 pages. | **~$1–3** (depends on FAQ edits; each translator write today ≈ $0.15–0.5) | 1 day | medium: a missed presence change would hide or keep a footer link until the next refresh | none |
| C4 | **Release order:** deploy → post-deploy migrations with `--no-revalidate` (nothing is cached yet) → warm-up (core) → FAQ translate. Today the migrations after the warm-up re-staled everything it had just written. | ~$0.3 per launch | process only | the db-load-fixes rule changes (manual §49) | none |
| C5 | **A 15–20 s timeout on server-side Supabase reads** (`global.fetch` with `AbortSignal.timeout` in lib/supabase.ts, reads only, not Storage uploads). An outage would then cost seconds per function, not 300 s. | removes 23 Dec-type spikes (~$0.7 each) | 2 h | low–medium (uploads, long reports) | none |
| C6 | **Compact the country-list entry** (columns + rows instead of 211 objects that repeat ~100 keys): 45 → ~15 read units per marketing render. | ~$0.4–0.8 | 2 h | low | none |
| C7 | **Legal pages and /about as ISR** instead of force-dynamic, if they read no request data. 402 URLs that crawlers re-render in full every visit. | ~$0.3–0.6 CPU | ½ day | low–medium | none |
| C8 | **Vercel Firewall custom rule.** Deny UA matching `AhrefsBot\|SemrushBot\|MJ12bot\|DotBot\|PetalBot\|DataForSeoBot\|BLEXBot\|serpstatbot\|Barkrowler\|MegaIndex\|ZoominfoBot\|SeekportBot`. **Never block** Googlebot, Google-Extended, Bingbot, Applebot, DuckDuckBot, GPTBot, OAI-SearchBot, ChatGPT-User, ClaudeBot, Claude-User, Claude-SearchBot, PerplexityBot, Perplexity-User, Meta-ExternalAgent, CCBot. Bytespider (ByteDance AI) is Dominic's call. Prefer Firewall → Bot Management "verified bots allowed". Check Firewall → Traffic by user agent first: without logs the junk share is unknown. | ~$0.2–1 (each junk hit on a stale page is a render and a write) | 15 min | low | positive (crawl budget) |
| C9 | **Function CPU/memory size:** Project Settings → Functions. If "Performance" (2 vCPU / 4 GB), set "Standard". Leave the PDF function's own 1024 MB. | up to 50% of memory if it is on Performance | 1 min | low | none |
| C10 | Images: next/image serves Supabase public images (remotePatterns) and the landing photos. Image Optimization isn't in the export, so no change. | — | — | — | — |
| C11 | Crons (18, ~1,325 runs a day, ~$0.3–0.5): fine. Polling (invocations $0.17): fine; no change needed for cost. | — | — | — | — |
| C12 | Supabase side, not Vercel: the edge function reading `truck_events` ~2,700 times a day per open van (41k a day). Worth a look for database headroom on Micro. | Supabase | — | — | — |

---

## 5. Dashboard: what to look at

- **Usage (Project = village-foodie, last 7 days):**
  - **Runtime Cache:** read and write units per day. Expect a sharp drop since 30 Dec.
  - **ISR:** writes per day, with spikes only on launch days. Expect ≤ ~30k after B1/B2.
  - **Fluid Active CPU** and **Provisioned Memory:** the 23 Dec-type spike should not recur after C5.
  - **Fast Origin Transfer:** warm-up days ~0.3 GB instead of ~3.5 GB.
  - **Function and Deployment Storage:** falls over a week once C2 is on.
- **Observability:**
  - **Runtime Cache → entries by size and reads:** the country list (~360 KB) should top it. If any FAQ entry is over 100 KB, say so.
  - **ISR → paths by writes:** after a translator run, see how many pages it re-wrote (the case for Q2).
  - **Functions → routes by CPU / GB-hours.**
  - **Edge requests by user agent / bots:** the junk share for C8.
- **Billing → Spend Management:** as C3. Alerts only; never pause production.

---

## 6. Expected new monthly total

A month at the 13–30 Dec pace, scaled by 30/17, with about four launches:

| Line | Now ($/30 d) | After B + db-load-fixes + C1–C3 | + Q1, Q2, C5–C9 |
|---|---|---|---|
| Active CPU | 4.0 | 3.5 | 2.8 |
| Provisioned Memory | 3.7 (incl. 23 Dec 0.66) | 2.7 | 1.8 |
| Runtime Cache | ~7 at the Dec rate | 1.3 | 0.9 |
| Observability Events | 3.7 | 0 | 0 |
| ISR writes + reads | 3.7 | 1.6 | 0.9 |
| Fast Origin Transfer | 2.2 | 1.4 | 0.9 |
| Deployment + Function Storage | 3.4 | 0.5 | 0.5 |
| Build CPU | 1.0 | 1.0 | 1.0 |
| Invocations | 0.3 | 0.3 | 0.3 |
| **Total** | **~27–29** | **~12** | **~9–10** |

Assumptions:
- Runtime Cache at the 21–29 Dec rate before the 30 Dec fix.
- ISR metered somewhere between gzipped and uncompressed size.
- Traffic as in December.
- Storage after retention ≈ 15% of today.

---

## 7. How each number was reached (key assumptions)

- **Unit prices back-solved from the export:**
  - ISR writes $1.46 for ~365k units = $4/M.
  - Runtime Cache writes $2.15 / 448,621 = $4.8/M (regional).
  - Observability $2.12 / 1.77M = $1.20/M.
  - Invocations $0.17 → ~280k (at $0.60/M).
- **Page units:** HTML + RSC uncompressed (curl): /uk 730 KB + 355 KB = 1.085 MB = 133 units; gzipped HTML 150 KB.
- **FAQ entry:** faq_translations as JSON = 2.25 MB today (SQL below). The mapped entry was ~1.9 MB (db-outage report).
- **Country list:** country_settings as JSON = 358 KB for 211 rows (SQL below).
- **Warm-up:** the dry run of the production sitemap: 2,391 addresses; the new default is 235.

---

## 8. Separate Vercel projects? (Dominic's follow-up)

### 8.1 What a feature launch costs today

| Part | Today | After this brief |
|---|---|---|
| Build (Build CPU) | ~$0.14 | $0.14 |
| Warm-up (renders, ISR writes, transfer) | $0.5–0.9 | $0.05–0.1 |
| Cache refill afterwards (crawlers and visitors regenerating pages; data entries rewritten) | $0.2–0.4 | $0.2–0.3 |
| Post-deploy migrations re-staling everything | $0.1–0.2 | ~$0 (B2, C4) |
| **Per launch** | **~$1.0–1.3** | **~$0.4–0.55** |

### 8.2 Do caches survive a new deployment on Vercel today?

- **ISR (pages):** no. Each deployment has its own ISR cache (Vercel docs). That is why launch days spike.
- **Data cache / Runtime Cache:** yes, it survives deployments. **But this app opts out**: every key includes `DEPLOYMENT_KEY`
  (vercel-cost-1), so new code never reads an entry written by old code with a different shape.
  - **Option, not recommended now:** key by a schema version you bump by hand, so data survives deploys where the shape is unchanged.
  - That saves only the ~250 data entries (~$0.02 a launch) and risks serving an old shape.

### 8.3 What a split (marketing / Manage + dashboard + KDS / Village Foodie) would save

**What it saves:**
- Only an **app-only** launch would leave the marketing project's ISR cache untouched. That avoids that launch's refill and warm-up:
  **~$0.3 after this brief** (~$0.8 before).
- Most launches touch shared code: plans, countries, i18n messages (shared by both), lib/. Those would rebuild **both** projects, which
  is an extra build at **+$0.14**.
- About 60% app-only out of ~4 launches a month → **saves ~$0.7, and costs ~$0.2 in extra builds: net ≈ $0.5 a month.**

**What it would cost:**
- **Routing on one domain:**
  - www.hatchgrab.com must still serve /uk, /trucks/…, /manage/…, /dashboard, /api/….
  - That needs Vercel Microfrontends or cross-project rewrites. A request then passes two projects, counts edge requests and transfer
    twice, and Microfrontends is billed by request on Pro.
  - proxy.ts (country redirect, custom truck domains, rate limits, the native-app redirect, noindex rules) would be split or duplicated.
- **Sign-in and cookies:** Supabase session cookies are host-scoped, so they keep working on one host. But two copies of the auth
  refresh logic must agree, and `hg_country`, `hg-look` and `hg_ipc` would be set by different projects.
- **Shared code:**
  - lib/ and messages/ used by both means a monorepo with two build roots, or a shared package.
  - The ~55 message files would ship in both.
- **Storage:** two or three projects' deployments and functions. With retention on, small, but more than today.
- **SEO:** canonicals, hreflang, the single sitemap (it lists marketing and legal pages) and robots must stay one coherent domain.
  A routing mistake shows up as 404s or duplicate pages to Google.
- **Risk and effort:** 2–4 weeks; the release process doubles; live ordering at risk during the move.

**Recommendation: NO.**
- **Saving ≈ $0.5 a month** (under $1), against weeks of work and real risk to ordering and SEO.
- The same launch costs are cut more cheaply by B1, B2, C4 and Q1.
- Revisit only if launches become daily and app-only, since each saves ~$0.3.

### 8.4 Separate static hosting for the marketing pages?

- **No.** Visitor traffic (edge requests, CDN transfer) already costs $0.
- The cost is **regenerating very large pages** after deploys and invalidations, and that would happen at any host.
- Static export would also lose the per-country server rendering and the shared header and footer data.
- Q1 and Q2 remove most of it in place.

---

## 9. Files changed (commit 536ebb81 on batch-2; local main fast-forwarded; not pushed)

- `scripts/warm-cache.cjs`: core pages by default, `--all`, `isCore`/`CORE_SEGMENTS` exported.
- `scripts/db-migrate.cjs`: `migrationTags`, per-table refresh, `--revalidate-all`.
- `lib/about-server.ts`: literal path.
- `next.config.ts`: `outputFileTracingExcludes` for typescript.
- `app/api/menu/[truckId]/route.ts`: debug logs out, one error line.
- `lib/faq/public.ts`: per-question log out.
- `app/llms.txt/route.ts`: `s-maxage=3600`.
- `scripts/vercel-usage-1.cjs`: the checks (new).
- `docs/vercel-usage-1-report.md`: this report.

**For the next release:** run the warm-up as `node scripts/warm-cache.cjs` (core). Reference manual §49's step 3 still says "~2,200
pages". The manual is not updated in this brief.

## 10. Questions for Dominic

1. **Q1, flags as static files.** It changes the HTML (`src`), not the look. A possible flag pop-in on first open of the picker.
   A = do it (~$2/month); B = leave.
2. **Q2, FAQ link on its own tag.** A = build it (1 day, ~$1–3/month); B = leave until FAQ edits are frequent.
3. **C4, release order.** Change manual §49 to: deploy → migrations with `--no-revalidate` → warm-up → FAQ translate? A = yes; B = keep
   the db-load-fixes order.
4. **Dashboard: C1 (Observability Plus off), C2 (retention), C3 (spend alert).** These are Dominic's to set. Claude has no Vercel login.

## 11. Queries run (all read-only)

Postgres (Supabase MCP `execute_sql`):

```sql
select (select count(*) from country_settings) as countries, (select octet_length(json_agg(c)::text) from country_settings c) as country_settings_bytes, (select octet_length(json_agg(p)::text) from plans p) + (select octet_length(json_agg(p)::text) from plan_prices p) + (select octet_length(json_agg(p)::text) from plan_features p) as plan_bytes, (select count(*) from plan_prices) as plan_price_rows, (select octet_length(json_agg(t)::text) from faq_translations t) as faq_translations_bytes, (select count(distinct locale) from faq_translations) as faq_locales;
select key, sum(octet_length(value::text)) as bytes from country_settings c, jsonb_each(to_jsonb(c)) group by key order by bytes desc limit 12;
select rolname, rolconfig from pg_roles where rolname in ('anon','authenticated','service_role','authenticator','postgres');
```

Supabase logs (`query_logs`, ClickHouse):

```sql
-- 29 Dec 09:00 → 30 Dec 09:00, and 27 Dec 00:00 → 28 Dec 00:00 (node only)
select log_attributes['request.path'] as path, count(*) as n from logs where source = 'edge_logs' group by path order by n desc limit 40;
select log_attributes['request.path'] as path, count(*) as n from logs where source = 'edge_logs' and log_attributes['request.headers.x_client_info'] like '%runtime=node%' group by path order by n desc limit 30;
select substring(log_attributes['request.search'],1,140) as q, log_attributes['request.method'] as m, count(*) as n from logs where source = 'edge_logs' and log_attributes['request.path'] = '/rest/v1/truck_events' group by q, m order by n desc limit 15;
select substring(log_attributes['request.search'],120,200) as rest, log_attributes['request.headers.user_agent'] as ua, log_attributes['request.headers.x_client_info'] as ci, count(*) as n from logs where source = 'edge_logs' and log_attributes['request.path'] = '/rest/v1/truck_events' and log_attributes['request.search'] like '%offline_no_autoaccept_until%2Coffline_protection_override%' group by rest, ua, ci order by n desc limit 5;
-- 29 Dec 12:00 → 30 Dec 12:00
select toStartOfHour(timestamp) as h, countIf(log_attributes['request.search'] like '%locale=in.%' or log_attributes['request.search'] like '%locale=eq.%') as per_locale, countIf(not (log_attributes['request.search'] like '%locale=in.%' or log_attributes['request.search'] like '%locale=eq.%')) as full_table from logs where source = 'edge_logs' and log_attributes['request.path'] = '/rest/v1/faq_translations' group by h order by h;
-- 30 Dec 00:24 → 00:34 (the warm-up)
select log_attributes['request.path'] as path, count(*) as n from logs where source = 'edge_logs' and log_attributes['request.headers.x_client_info'] like '%runtime=node%' group by path order by n desc limit 60;
```

## Undo (only if Dominic asks)

No database change was made. The code change is one commit: `git revert 536ebb81`.

Sources:
- [Vercel: Data Cache is moving to Runtime Cache](https://vercel.com/changelog/data-cache-is-moving-to-runtime-cache)
- [Vercel: optimize Runtime Cache reads](https://vercel.com/kb/guide/optimize-runtime-cache-reads-on-vercel)
- [Vercel: ISR limits and pricing](https://vercel.com/docs/incremental-static-regeneration/limits-and-pricing)
- [Vercel: share cache across deployments](https://vercel.com/kb/guide/share-vercel-cache-across-deployments-nextjs)
