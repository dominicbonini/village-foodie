# website-content-v3 — report

22 Dec 2026 · branch `batch-2` · localhost only, **not deployed, not pushed** · spec `~/Downloads/hatchgrab-website-content-v3.md`
(kept as `scripts/fixtures/website-content-v3-spec.md`) · reference manual **V17.8**.

No span of the brief arrived garbled and no instruction contradicted another, so nothing was stopped for a question.

## 1. Summary

All seven items are built and tested on localhost:
- the pre-orders guide in every live country, in its language;
- `/de/tse-kasse-foodtruck`, with step 4 kept because the CSV is on every plan;
- C1–C3 on every comparison page and C4–C5 on the landing page, in every language;
- the footer's Resources column, four in a row on a laptop and two by two on a phone;
- the regular pitches card that says "Stopped" with its next date, and the folded "Ended (n)" section.

One production bug turned up while checking and is fixed (§4): the proxy would have sent a guide out as noindex / no-store in countries whose comparison page isn't live.

Results:
- the offline harness passes 43/43;
- the localhost build checks pass 59/59;
- the pill screens pass 11/11 (test-truck only);
- the repeat-events live test passes 39/39;
- tsc is clean;
- the full harness run has the same failing lines as HEAD and no new ones (§6).

## 2. What was built, item by item

### 2.1 The guide: `/<country>/guides/food-truck-pre-orders` (item 1)
- **Words:** `guides.preOrders.*` in all 60 language bases, written from each market's own search terms rather than translated word for word.
  - Every title is 60 characters or fewer and ends "| HatchGrab"; every description is 155 or fewer. The harness checks both.
  - Regional overrides: the English "pickup" family (en-US/AU/BB/BS/GH/JM/NG/TT "pickup", en-KE "pick-up"; en-US also "line"), es-AR/PY/UY voseo, es-CL/EC "retiro", es-PE "recojo", fr-CI/SN "récupération".
- **Page setup:** the same as the solution pages.
  - Code: `lib/guides.ts` and `app/(public)/(site)/_guide/guide-page.tsx`, routed from `app/(public)/[country]/guides/food-truck-pre-orders/page.tsx` (plus the hostless `(site)` route).
  - Prerendered and cached: `BUILT_AHEAD_COUNTRIES`, `revalidate false`.
  - Canonical and hreflang through `countryPageAlternates`: the canonical is the page itself and hreflang uses `hreflangOf` per country, as fixed earlier.
- **Structured data:** Article + FAQPage (`lib/structured-data.ts` `guideGraph`). The FAQPage holds the three owner questions word for word, and they are the visible ones.
- **Sitemap and llms.txt:** the guide is listed for every live country.
- **Closing call to action:** the Upload my menu demo.
- **Links to the guide:** from the three solution pages and the product information page.

### 2.2 The German page: `/de/tse-kasse-foodtruck` (item 2)
- **Words:** word for word from the spec, formal "Sie" (`lib/tse-page.ts` `TSE_WORDS`). The harness checks that all 21 strings appear in the approved text exactly. Title 58/60, description 141/155.
- **Page setup:**
  - built for `de` only (`dynamicParams false`), so `/uk/tse-kasse-foodtruck` is a 404;
  - canonical is the page itself, and hreflang lists only `de-DE`;
  - prerendered;
  - in the sitemap and llms.txt;
  - `proxy.ts` `countryShaped` lets the address through.
- **Links to it:** from `/de/faq` and `/de/vergleich/foodtruck-bestellsystem`, through `components/public/TseLink.tsx`, which renders for DE only.
- **CSV check (before writing):** the daily totals CSV is on every plan.
  - It is Reports › For your accountant › "Daily totals by VAT rate (CSV)" (`DailyTotalsCsv`), for the owner only.
  - On plans without advanced reporting it appears after you choose an event.
  - **So step 4 of "So arbeiten beide Systeme zusammen" is kept.** The other TSE claims were checked against `plan_features`: those features are on every plan.

### 2.3 C1–C5 (item 3)
- **C1, on every comparison page:** `comparison.about.published` with the country's own HatchGrab address as a mailto link.
  - The address comes from `countryEmail` with the mail aliases, the same as the FAQ. The UK page shows hello@hatchgrab.com.
  - The rich tag is `<mail>`, not `<email>`, because `email` is also the value's name.
- **C2:** `comparison.about.purpose`, after C1. Both sit after the byline.
- **C3, the "Changes" list:** `lib/comparison-changes.ts` (pure) and `lib/comparison-changes-server.ts` (a service-role read of all versions; it never throws). It is built at read time from the comparison data's version history (`competitor_plans` and `competitor_feature_values`, superseded rows followed by the current row). A line is listed only when:
  - it compares consecutive rows of one chain (the country's own chain if it has one, otherwise the all-country chain);
  - for features, both values are yes, partial or no, and they differ ("unknown → yes" from first research is not a change);
  - for prices, both prices are shown, in the same currency, and different;
  - the newer row is verified (by Admin or automatically) and not blocked;
  - it belongs to the page's own public columns and rows.

  Lines are newest first, at most 20, dated by the check, with full month names from Intl in the page's language. The section is hidden when there is nothing to list. It refreshes with the page (30-day cache, tag `comparison-<CC>`).

  The UK page shows three lines today:
  - 26 November 2026: What The Truck now has a card fee;
  - 24 November 2026: Ordea now partly has pre-orders;
  - 7 November 2026: What The Truck now partly has sold-out.
- **C4, on the landing page:** `landingNew.does.allergens` (plural) is added to the end of the "what it does" subtitle, using the country's own count (`allergenVocab(country_settings.allergen_set).length`).
  - Counts: uk14 14, us9 9, anz 23, ca 13, jp 28, br 22, codex 9.
  - Chinese and Japanese join it without a space.
- **C5:** replaces `landingNew.hero.subtitle`, the line under the headline.

### 2.4 The footer (item 4)
**The column:** `components/public/landing/LandingFooter.tsx` gains **Resources** between Product and Company. It holds Pre-order system, Online ordering, Kitchen display (KDS), Product information and Guides, in that order.
- Each link goes to the visitor's own country's page (`countryPagePath`; if the country has no such page, the UK one).
- "Guides" goes to the pre-orders guide (`GUIDES_HOME`) until a guides index exists.
- Product information now appears once.
- Product, Company and Legal are unchanged, including Compare's rule.

**React's ids:** Resources took one empty slot, so `.foot-links` still has seven children: Product, Resources, Company, Legal, two empty slots, then the country menu as the seventh. React's generated ids stay the same.

**Laptop and desktop (landing.css):**
- the four columns sit in one row (areas `brand c1 c2 c3 c4`; tablet `c1 c2 c3 c4`; from 900px `repeat(5, auto)`);
- the country button and app badges stay where they were.

**Phone, below 760px (footer.module.css):**
- the columns form a two-by-two grid: Product and Resources on the first row, Company and Legal on the second;
- each column is half width (`flex: 1 1 calc(50% - .5rem)`) and never narrower than its longest word (`min-width: min-content`), so the no-word-splitting rule still holds;
- the wordmark, badges, bottom line and country button are unchanged.

**Translations:** the heading and the five link names are in all 60 languages.

### 2.5 Landing page limits (item 5)
- **Unchanged otherwise:** apart from C4, C5 and the footer, the landing page is identical to HEAD. Both production builds were compared on text and on the element tree.
- **Tests updated:** the ones that said the footer has no links to these pages now expect the links (§6).

### 2.6 Regular pitches tidy-ups (item 7)
- **The halted pitch:** `lib/regular-pitches/server.ts` `listPitches` gains `halted`, meaning stopped but with a later date that still has orders to come.
  - Its card (`components/manage/RegularPitches.tsx`) shows **"Stopped"** with **"Next: <that date>"**, and neither "Edit future dates" nor "Stop future dates".
  - It counts as ended once that date has passed.
- **Ended pitches** (no future dates left) move into a folded `<details>` section, **"Ended (n)"**, at the bottom of the pill, so active pitches come first.
- **Words:** `regularPitches.panel.stopped` and `panel.endedSection` in every language.
- **Tests:** on test-truck only. The pill screens are in docs/website-content-v3/ (git-ignored).

## 3. Decisions taken on my own (minor; closest to the spec)
1. **C4 is added to the end of the "what it does" subtitle** rather than set as a new line. The spec doesn't fix where it goes, and this changes no layout.
2. **C5 replaces the existing hero subtitle**, the only line under the headline.
3. **C3 placement and limits:** the Changes section sits just before the closing call to action and is hidden when empty. It lists at most 20 lines. **HatchGrab's own changes are not listed automatically**, because its own plans and features keep no history. The spec's example "Added HatchGrab delivery" would need a hand-kept list or a history table; that is Open item 114 and your call.
4. **The TSE page stands alone:** it has no other-country versions and is linked only from the German FAQ and comparison page, as the brief says.
5. **The dev-only old-look footer** (`components/landing/LandingFooter.tsx`, cookie `hg-look=old`) was left alone. Production never shows it, and its existing test failures are the same as at HEAD (Open item 117).
6. **On the phone, the footer columns' text starts at the left** (at the start for RTL), so the two-by-two grid lines up.
7. **en-US C5 keeps "street food vans"**, as the approved English says.
8. **The guide's inner blocks are `<div>`s, not `<section>`s,** because landing.css pads every `<section>` as a band and centres its h2 on phones.

## 4. Production bug found and fixed
- **The bug:** `lib/comparison-flags.ts` `comparisonAddressOf` matched `/<c>/guides/…` as if it were a comparison address, so `proxy.ts` would have served the guide with noindex / private no-store wherever that country's comparison isn't live.
- **Confirmed on the unfixed build:** `/ae/guides/food-truck-pre-orders` returned `cache-control: private, no-store` and `x-robots-tag: noindex, nofollow`.
- **Fix:** `comparisonAddressOf` now excludes `guides`.
- **Checked on the rebuilt clone:** uk, ie, us, fr, jp, ae and de all come back cacheable and indexable. The offline harness pins this.

## 5. Wording

**English:** no approved English wording had to change after checking it against the code and data.

**Claims that needed checking:**
- step 4 (the CSV): true on every plan, so it is kept;
- the TSE page's features: true on every plan;
- C1's address: each country's own;
- C4's counts: from the country data.

**Regional variants made (not changes to the approved meaning):**
- the English pickup family: 11 keys;
- es-AR/PY/UY voseo: 29 keys;
- es-CL/EC and es-PE: 14 keys each;
- fr-CI/SN: 9 keys;
- en-SG: s4 reads "online and at the truck", as its other pages do.

**Native checks worth doing (Open item 113)** — the translator notes:
- **Least certain:** is-IS ("Fróðleikur" for Resources).
- **Stiff or odd choices:**
  - nl-NL "Hulpbronnen" is stiff; a native might prefer "Handige links". Its "Gestopt" also overlaps the existing "Gestopt op {date}".
  - fil-PH keeps the heading "Resources" in English (Taglish).
  - bn-BD "Stopped" is long for a pill.
  - pt-BR uses "Conteúdos" for Resources, because "Recursos" is already the Features link.
  - bg-BG "Ръководства" (Guides) is long for a narrow column.
- **Terms that differ from other pages:**
  - el-GR uses "κατάλογος" for menu (glossary) where its solution pages say "μενού".
  - es-EC uses "carta" where its overrides say "menú".
  - ar-AE's footer says "شاشة المطبخ (KDS)" while its solution page name is "نظام عرض المطبخ".
  - zh-HK uses 廚房畫面 in text and 廚房顯示屏（KDS） in the footer.
- **Grammar to check:**
  - hu-HU uses "a(z) {tool}" in the Changes lines.
  - ko-KR's Changes lines use the 을(를)/(으)로 forms, which read slightly mechanically.
  - ka-GE's "{from}-დან {to}-მდე" also reads slightly mechanically.
  - ja/ko/vi "publishes" back-translates as "made" or "written".
  - vi/zh featurePartial reads "part of".
  - hi/ur say "other companies".
- **Translation choices to confirm:**
  - cs-CZ/sk-SK translate "in a field" as "in a meadow".
  - lo-LA renders "fields" as rice fields.
  - vi-VN shortens the footer's "Pre-order system" to "Đặt món trước".
  - The hero subtitle runs about 10% longer than English in fr-FR and pt-PT (159 characters) and about 20% longer in sw-TZ.
  - ro-RO and lt-LT drop "practic(al)" to fit the title and description limits.

**Plural forms:** ca-AD adds "many"; de, en-GB and fil add "one"; he's "two" is copied from "other".

**Back-translations:** 7 new comparison keys in `docs/i18n/back/*.json` (58 bases), as compare-languages-1 requires.

## 6. Checks and results

**Harnesses:**

| Check | Result |
|---|---|
| `scripts/website-content-v3.cjs` (offline, registered in harnesses.json) | **43/43** |
| `scripts/website-content-v3-screens.cjs` (two production builds in APFS clones: this tree on :3111, HEAD on :3112; reads only) | **59/59**, no browser errors |
| `scripts/website-content-v3-pill.cjs` (test-truck only, after a `KEEP=1` live run) | **11/11**, 6 screens |
| `scripts/_repeat-events-live.cjs` (test-truck only, now with the "Stopped" checks) | **39/39**; the KEEP run 37/37; the final clean-up run 39/39 |
| `scripts/repeat-events.cjs` | 61/61 |
| `scripts/till-pack-4.cjs` (after the commit) | 56/56 |
| tsc | clean |

**On the UK pages and `/de/tse-kasse-foodtruck`:**
- **Wording:** exact. Every approved German line is present; C1 and C2 are as approved; the guide is as approved.
- **Structured data:** valid. The graph holds Organization, WebSite, Article and FAQPage, and FAQPage matches the visible questions word for word.
- **Footer at laptop width:** one row of four columns, with no overflow.
- **Footer at 390px and 320px:** two by two, with no overflow. /de and /kz at 390px are fine.
- **Guide at 390px:** no overflow. The FAQ list was 950px wide until the CSS fix in `product-info.css`.
- **Landing page:** unchanged except for C4, C5 and the footer.
- **Regular pitches pill:** "Stopped" with "Next: …" and no buttons; "Ended (n)" folded and opened; laptop and 390px.
- **Sitemap:** 200 in 21 ms on the first request and 4 ms on the second (2,181 URLs, including the guide and the TSE page), well under 2 seconds. `/llms.txt` names both.
- **Build:** the guide and TSE pages are prerendered.

**Full harness run compared with HEAD:**
- HEAD (baseline clone) had 123 failing harnesses; the working tree first had 126.
- Every difference was rerun in both trees and its 🔴 lines compared. After the fixes and re-pins below, every failing line is identical to HEAD's and **none are new.**
- The three that first failed are fixed: seo-wording-2 (43/0) and seo-wording (28/0) were re-pinned, and till-pack-4 passes after the commit. seo-fixes stays at 82/5, the same as HEAD.

**Re-pins and fixes (tests that encoded the old footer, positions or counts):**
- `scripts/_lp-footer-1.cjs`: a website-content-v3 layer. Undoing it gives HEAD's landing.css byte for byte.
- `seo-wording-2.cjs` and `seo-wording.cjs`: the footer now links to these pages.
- `seo-fixes.cjs`: the sitemap list adds the UK guide.
- `compare-suits-1.cjs` and `compare-ux-1.cjs`: C1 and C2 now sit between the byline and the suits block.
- `world-countries-1.cjs`: en-SG goes from 29 to 30 keys.

**Housekeeping:**
- The harness run rewrote three committed files; all three were restored with git checkout.
- Both build clones were deleted, and my servers on :3111 and :3112 are stopped.
- Your dev server was not touched.
- Pizzeria Gusto was unchanged (hash check); the temporary test van was removed, and no future "RP" dates are left on test-truck.

## 7. SQL run (all read-only, through the Supabase MCP; no migrations, no writes)

```sql
select outcome, review_status, auto_reviewed, field, count(*) n, min(created_at)::date first, max(created_at)::date last
from competitor_check_findings group by 1,2,3,4 order by n desc limit 40
```
```sql
select table_name, string_agg(column_name||':'||data_type, ', ' order by ordinal_position) cols from information_schema.columns where table_schema='public' and table_name in ('competitor_plans','competitor_feature_values','comparison_entries','competitors','comparison_features') group by 1
```
```sql
with f as (
 select o.competitor_id, o.country_code, o.feature_key, o.value old_v, n.value new_v, n.checked_on, n.created_at
 from competitor_feature_values o join competitor_feature_values n
   on n.competitor_id=o.competitor_id and n.feature_key=o.feature_key and n.country_code is not distinct from o.country_code and n.created_at > o.created_at
 where o.superseded_at is not null and n.superseded_at is null
), p as (
 select o.competitor_id, o.country_code, o.plan_name, o.monthly_minor old_m, n.monthly_minor new_m, o.price_hidden oh, n.price_hidden nh, n.checked_on
 from competitor_plans o join competitor_plans n on n.competitor_id=o.competitor_id and n.plan_name=o.plan_name and n.country_code=o.country_code and n.created_at>o.created_at
 where o.superseded_at is not null and n.superseded_at is null
)
select 'feat' k, old_v, new_v, count(*) from f group by 2,3
union all select 'plan', (old_m is distinct from new_m)::text, (oh or nh)::text, count(*) from p group by 2,3
order by 1,4 desc
```
```sql
select p.key, p.name, pf.enabled from plans p left join plan_features pf on pf.plan_key = p.key and pf.feature = 'advanced_reporting' order by p.key
```
```sql
select column_name from information_schema.columns where table_schema='public' and table_name='plan_features'
```
```sql
select plan_key, enabled from plan_features where feature='advanced_reporting' order by 1
```
```sql
select feature, string_agg(plan_key||'='||enabled, ' ' order by plan_key) from plan_features where feature in ('smart_batch_pacing','stock_countdown','walkup_orders','time_slot_selection','advance_preordering','kds','kitchen_display','offline_protection','delivery','branded_qr_code') group by 1
```
```sql
select locale, string_agg(country_code, ',' order by country_code) cc, count(*) from country_settings where enabled group by locale order by locale
```
```sql
with v as (
  select competitor_id, feature_key, country_code, value, created_at,
         lag(value) over (partition by competitor_id, feature_key, coalesce(country_code,'*') order by created_at) as prev,
         (verified_at is not null or auto_verified_at is not null) and auto_blocked is not true as visible
  from competitor_feature_values where country_code = 'GB'
)
select competitor_id, feature_key, prev, value, created_at::date, visible
from v where prev in ('yes','partial','no') and value in ('yes','partial','no') and prev <> value
order by created_at desc limit 20
```
(→ no rows: the UK's feature changes are on the all-country chain.)
```sql
with v as (
  select competitor_id, feature_key, country_code, value, created_at,
         lag(value) over (partition by competitor_id, feature_key, coalesce(country_code,'*') order by created_at) as prev
  from competitor_feature_values
), p as (
  select competitor_id, plan_name, country_code, currency, monthly_minor, price_hidden, created_at,
         lag(monthly_minor) over (partition by competitor_id, plan_name, country_code order by created_at) as prev_minor,
         lag(price_hidden) over (partition by competitor_id, plan_name, country_code order by created_at) as prev_hidden,
         lag(currency) over (partition by competitor_id, plan_name, country_code order by created_at) as prev_cur
  from competitor_plans
)
select 'feature' kind, coalesce(country_code,'(all)') cc, count(*) n from v where prev in ('yes','partial','no') and value in ('yes','partial','no') and prev <> value group by 2
union all
select 'price', country_code, count(*) from p where prev_minor is not null and monthly_minor is not null and prev_minor <> monthly_minor and not price_hidden and not coalesce(prev_hidden,false) and prev_cur = currency group by 2
order by 1, 3 desc
```
(→ features: all-country 60, IE 2; prices: US 4, NL 3, GB 3, GR 3, FR 2, KZ 2, IT 1, SG 1, UA 1, CY 1.)
```sql
select country_code, comparison_status from country_settings where enabled and coalesce(comparison_status,'off') <> 'live' order by 1
```

## 8. Open items (manual V17.8)
- **112:** marked done (the "Stopped" card and "Ended (n)").
- **113:** native checks of the new words (§5).
- **114:** HatchGrab's own changes are not in C3; it needs a hand-kept list or a history table (your call).
- **115:** no guides index page yet; the footer's "Guides" goes to the pre-orders guide. Point `GUIDES_HOME` at the index when one exists.
- **116:** the comparison page's .md / .json twins don't carry C1–C3.
- **117:** the dev-only old-look footer has no Resources column. Production never shows it.

## 9. Commits (on `batch-2`, not pushed)
- `694750af`: website-content-v3: the pre-orders guide, /de/tse-kasse-foodtruck, comparison C1–C3, landing C4–C5, the footer's Resources column, and the regular pitches "Stopped" card with the folded "Ended (n)" section (517 files, mostly messages).
- `ad9a899a`: reference manual V17.8 (the Website content v3 section, Open items 112 done and 113–117, changelog).
- This report.

After deploying: open `/<c>/guides/food-truck-pre-orders` in one country whose comparison isn't live (for example /ae) and confirm the response is cacheable and has no `x-robots-tag`.

## Undo (only if Dominic asks)
`git revert` the report commit, `ad9a899a` and `694750af`, in that order. There is no SQL to undo: no migrations were run and nothing was written to the database.
