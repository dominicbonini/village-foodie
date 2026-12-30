# vercel-usage-2 — Vercel cost follow-ups: static flags, the FAQ-links tag, the release order

*30 December 2026 · branch `batch-2` · commit 663b6879 · local main fast-forwarded · **not pushed, not deployed** · no database change, no SQL run.*

Follows docs/vercel-usage-1-report.md (Q1 = A, Q2 = A, C4 = A).

## 1. Two points flagged before building

1. **Item 2 contradicts itself if read literally.** "The FAQ translate workflow and FAQ admin saves revalidate only that tag" — if
   "that tag" means the footer's new tag, FAQ pages would stop updating after a save or a translation run, which breaks "FAQ pages still
   update". Only one reading meets every requirement, and it is the Q2 design you approved in vercel-usage-1, so that is what is built:
   - saves and the translator refresh **`marketing-faq`**, which is now carried only by the FAQ pages and the sitemap;
   - the footer link's own tag, **`marketing-faq-links`**, is refreshed only when the *set of countries that have a FAQ* changes, which
     is the only thing the link depends on.
2. **Item 3: one step added.** After the `--no-revalidate` migrations, any tags they print ("revalidate later: …") are refreshed once,
   **before** the warm-up (`revalidate-pages.cjs <tags>`, stale-while-revalidate, no `--now`). The data cache outlives a deployment, so
   a page opened between Ready and the migrations could otherwise keep pre-migration data until its next refresh. Most migrations name
   no marketing table and print nothing, so the step is usually empty. Say if you'd rather drop it.

## 2. What changed

### 2.1 Flags as static files (item 1)

- **`public/flags/3x2/<CC>.svg`**: 257 files, 172,745 bytes, written from `country-flag-icons/string/3x2` (pinned 1.6.20). They are
  byte-identical to the strings that were inlined, and to the package's own `3x2/*.svg`.
- **`lib/flags.ts`**: new `flagPath(code)` → `/flags/3x2/<CODE>.svg`, only for a code the package knows. `flagDataUri` stays for the
  sign-up and Admin pickers (not marketing pages, not cached HTML).
- **`lib/visitor-country.ts`**: the marketing country menu uses `flagPath`.
- **`components/landing/CountryMenu.tsx`**: each flag `<img>` is `loading="lazy"`, so the closed dialog fetches nothing on page load.
  Hover, focus or touch of the picker's button (and the click itself) fetches every flag once, so the images are in the browser cache
  before the dialog opens.
- **`proxy.ts`**: the matcher skips `/flags/`, so there is no proxy function call per flag.
- **`vercel.json`**: `/flags/(.*)` → `Cache-Control: public, max-age=604800, stale-while-revalidate=86400` (a week; the files never
  change unless the package version changes, and a check pins the version).

### 2.2 The footer's FAQ link on its own tag (item 2)

- **`lib/marketing-tags.ts`**: `MARKETING_TAGS.faqLinks = 'marketing-faq-links'`. The tag list is also `/api/revalidate`'s allow-list,
  so the endpoint accepts it.
- **`lib/faq/public-cache.ts`**:
  - `marketingFaqLinks`: a cached list of the country codes that have a FAQ page, tagged `marketing-countries`, `marketing-plans`,
    `marketing-faq-links`, and **not** `marketing-faq`.
  - `refreshFaqLinksIfChanged(why)`: compares that list with a fresh computation from the database. It refreshes `marketing-faq-links`
    only when the list changed. If the comparison fails, it refreshes anyway, so a dead or missing link is never kept.
- **`lib/faq/public.ts`**:
  - `faqHrefFor`: in a marketing render it reads the links entry instead of the whole FAQ page. On a built-ahead page a failed read
    throws, so nothing degraded is ever stored; elsewhere it falls back as before.
  - `computeFaqCountries({ fresh: true })`: reads the FAQ rows straight from the database, not the entries just marked stale.
- **`app/api/admin/faq/route.ts`**: a save refreshes `marketing-faq` as before, then runs the links check after the response
  (`keepAlive`).
- **`app/api/revalidate/route.ts`**: a request for `marketing-faq` without `marketing-faq-links` runs the same links check after the
  response. The FAQ translator uses this endpoint.
- **`scripts/faq-translate/main.ts`**: comment only. It still sends `marketing-faq` alone.
- **`scripts/revalidate-pages.cjs`**: the default is all four tags.

### 2.3 The release order (item 3)

The manual (V17.28) has a new rule in **# 49**, "🔴 RELEASE RULE — DEPLOY, MIGRATE (--no-revalidate), WARM UP, THEN THE TRANSLATOR".
The steps are:

1. Deploy.
2. Run the migrations with `--no-revalidate`.
3. Refresh any printed tags once.
4. Run `node scripts/warm-cache.cjs`: 235 core pages, about a minute; `--all` runs the old ~2,400.
5. Re-enable the FAQ translator.

The rest of the manual:
- The old V17.19 rule is struck and kept as history.
- The Open items now open with the next deploy's order.
- The old order in the 149/150 paragraph is marked superseded.
- The V17.28 changelog also records vercel-usage-1, which had not been written into the manual.
- New Open items: 202 (checks after the deploy) and 203 (Vercel dashboard settings, vercel-usage-1 C1–C3).

The scripts' help text says the same:
- **`scripts/warm-cache.cjs`**: "HOW TO RUN IT" is rewritten in the new order.
- **`scripts/db-migrate.cjs`**: the header notes are updated, and the "revalidate later" line now says to refresh those tags before
  the warm-up.

## 3. Item 1 — page HTML before and after (the 10 vercel-usage-1 pages)

The pages were captured on the dev server (GB visitor, new look) with the old code (HEAD) and the new code. They were compared by
`node scripts/vercel-usage-2.cjs --compare <before> <after>`, which checks:
- the status, headers, canonical and hreflang;
- the visible HTML with the scripts removed and dev noise normalised;
- every flag position: the same SVG before (as a data URI) and after (as a file), and every flag lazy.

**10/10 identical apart from the flags.**

| Page | Before (bytes) | After (bytes) | Saved |
|---|---:|---:|---:|
| /uk | 798,258 | 410,825 | 49% |
| /uk/features | 790,079 | 402,646 | 49% |
| /uk/faq | 646,295 | 258,862 | 60% |
| /uk/product-information | 613,018 | 225,585 | 63% |
| /fr | 828,741 | 442,871 | 47% |
| /about | 514,137 | 126,704 | 75% |
| /llms.txt, /sitemap.xml, /robots.txt, the menu API | unchanged | unchanged | — |
| **All 10** | **4,938,190** | **2,615,155** | **2,269 KB (47%)** |

- Each marketing page loses about 378 KB: the 211 flags once in the HTML and once in the React data.
- The React data (flight) scripts differ only in row numbering. Long strings had been streamed as separate text rows, so when the data
  URIs went, the later row numbers shifted. A second "after" capture matched the first on 5 pages. On /about the flight data varies
  between two captures of the same code, which is dev-server noise.

**Layout, GB only** (one headless browser, closed after the check; screenshots in
~/Downloads/hatchgrab-review-26dec/vercel-usage-2/, the old code's in …/before/):
- **Desktop 1440 and phone 390:**
  - 0 flag requests at page load, and 0 after scrolling to the footer.
  - Hover (desktop) or touch (phone) on the picker's button fetched 210 unique flags.
  - On open, 55/55 visible flags were complete at 21 × 14 within 150 ms, so nothing pops in.
- **Before and after screenshots are byte-identical** for the picker open and the trigger, on desktop and phone.
- On the phone, the new look shows a globe on the trigger instead of a flag. That is the same in the old code.

## 4. Item 2 — the proof

**Page tags** were traced on the dev server. A temporary tracer in the shared cache wrapper recorded the route, the entry and the tags
of every cache entry a page render reads. The tracer has been removed and `git diff lib/marketing-cache.ts` is empty.

| Route | Before (HEAD) | After |
|---|---|---|
| /[country] (landing) | countries, **faq**, plans | countries, **faq-links**, plans |
| /[country]/features | countries, **faq**, plans | countries, **faq-links**, plans |
| /[country]/product-information | countries, **faq**, plans | countries, **faq-links**, plans |
| /food-truck-online-ordering, /guides/food-truck-pre-orders, /de/tse-kasse-foodtruck | — | countries, faq-links, plans |
| /[country]/faq | countries, faq, plans | countries, **faq**, faq-links, plans |

The pricing table lives on the landing and features pages; there is no separate pricing route.

What this shows:
- **A FAQ save or translation run** refreshes `marketing-faq`. That tag is no longer on the landing, features or pricing pages, so it
  doesn't touch them. The FAQ pages still carry `marketing-faq`, so they still update, and so does the sitemap.
- **Those other pages are regenerated only** when the set of countries with a FAQ changes.

**Unit checks** (`scripts/vercel-usage-2.cjs` §2 bundles `lib/faq/public-cache.ts` with stubbed cache and FAQ modules):
- same countries in any order → "unchanged", nothing refreshed (computed fresh);
- a country gained a FAQ → only `marketing-faq-links` refreshed;
- a country lost one → refreshed;
- the comparison fails → refreshed anyway.

The source checks pin:
- that only the FAQ page, the sitemap, llms.txt, Admin › FAQ and the enquiry answer pack read FAQ content;
- that the translator sends `marketing-faq` alone.

## 5. Checks

| Check | Result | New failures? |
|---|---|---|
| `npx tsc --noEmit` | clean | — |
| `scripts/vercel-usage-2.cjs` (new) | **30 passed, 0 failed** | — |
| `scripts/vercel-usage-1.cjs` | 30 / 0 | none |
| `scripts/perf-1.cjs` (marketing cache / landing render pins) | 51 / 0 | none |
| `scripts/db-load-fixes.cjs` | 59 / 0 | none (see below) |
| `scripts/seo-fixes.cjs` | 83 / 4 (82 / 5 before the pin update) | **1 new, expected, fixed:** its pin on the literal proxy matcher string (now has `flags/`). Pin updated. Its behaviour checks (static assets skip the proxy; every page and API path still runs it) passed unchanged. The other 4 fail the same at HEAD. |
| `scripts/seo-wording.cjs` (canonical, hreflang, titles) | 28 / 0 | none |
| `scripts/seo-wording-2.cjs` | 43 / 0 | none |
| `scripts/site-accuracy-fixes.cjs` (hreflang per country, static sitemap) | 20 / 0 | none |
| `scripts/seo-geo-2.cjs` | 79 / 10 | none: the same 10 fail at HEAD (old pinned landing hashes, the features-section pin) |
| `scripts/faq-1.cjs` | 193 / 17 | none: the same 17 at HEAD |
| `scripts/faq-2.cjs` | 103 / 70 | none: the same 70 at HEAD (old landing hashes, Admin counts 59/59, "missing 2" message keys per locale) |
| `scripts/faq-3.cjs` | 131 / 67 | none: the same 67 at HEAD |
| `scripts/faq-4.cjs` | stops in §4 | none: the same stop at HEAD ("trial-column-1-table: no trial column — stale anchor") |
| `scripts/faq-translate-fix.cjs` | 42 / 0 | none |
| `scripts/landing-i18n-2-check.cjs` (browser, not in harnesses.json) | cut off at my 10-minute limit after 82 passes | not judged: its errors are `INVALID_MESSAGE` in the "what it does" copy, which this brief doesn't touch. Not rerun at HEAD (another 10+ minutes of browser). The landing itself is covered by perf-1, the 10-page comparison and the GB screenshots. |
| eslint on the 9 changed TypeScript files | 0 errors, 1 warning | none: the warning is `isPublic` unused in proxy.ts line 469, an existing line I didn't touch |

**db-load-fixes.cjs, one change to an existing harness.** Its Next stub had no `after` export. The revalidate route now imports
`keepAlive`, which uses `next/server`'s `after`, so the bundle failed with "No matching export … for import after". I added
`export function after(task)` to the stub. No assertion was changed.

**How "new" was decided:** the same harnesses were run on a clean worktree at HEAD (`463cf272`, the code before this brief). For each
harness, the list of failing check names (hashes removed) was compared with the list after the changes. All are identical except
seo-fixes' matcher pin. The worktree is removed.

**Canonical, hreflang and sitemap are unchanged:**
- seo-wording, seo-wording-2 and site-accuracy-fixes pass in full;
- the 10-page comparison found identical canonical and hreflang tags on every page;
- /sitemap.xml was identical before and after (414,399 bytes both times; status, headers and content the same).

**Registered:** `vercel-usage-1.cjs` (it had been left out in vercel-usage-1) and `vercel-usage-2.cjs` are now in
`scripts/harnesses.json`. Both run offline by default; only `--capture` fetches, and only from localhost.

## 6. What it should save

These are estimates from vercel-usage-1's rates, not measured.
- **Flags:** about 2.3 MB less per 10 pages. That means about 47% less Fast Origin Transfer, ISR write units and data transfer on every
  marketing page. Roughly **$1.5–2.5 a month**, more as traffic grows. The flags themselves are 211 small files, cached for a week by
  the CDN and the browser.
- **FAQ tag:** about **$1–3 a month**. A FAQ edit or an hourly translation run no longer regenerates every landing, features and
  pricing page in every country, only the FAQ pages.
- **Release order:** about **$0.3 a launch**, and fewer database reads straight after a deploy. The migrations no longer re-stale what
  the warm-up has just written.

## 7. Notes and open points

- **Cost of the links check:** the fresh computation reads the FAQ rows and country settings, about 95 database reads per FAQ refresh
  (a save, or a translation run that changed something). That is far less than regenerating every marketing page.
- **An edge case:** if the cached links entry is evicted within a deployment, the comparison sees a fresh list on both sides, so
  nothing is refreshed and the next render reads the new list anyway. No wrong link can result.
- **The new look hides the trigger's flag** (globe instead), so the early fetch matters only for the dialog.
- **`/flags/` cache header:** a week. If the flag package is ever upgraded, the pinned-version check fails until the files are
  rewritten. A changed flag would then take up to a week to reach returning visitors.
- **After the deploy** (Open item 202):
  - open the picker on www.hatchgrab.com/uk and check that the flags appear at once;
  - check that `/flags/GB.svg` answers with `max-age=604800`;
  - check that a FAQ admin save logs only `marketing-faq`, plus a "FAQ links: unchanged" line.
- **Still for you from vercel-usage-1** (Open item 203): turn Observability Plus off, set deployment retention, and add a spend alert.

## 8. SQL

None was run in this brief, read-only or otherwise.

## Undo (only if Dominic asks)

`git revert 663b6879` on batch-2. No database change to undo.
