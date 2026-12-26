# website-features-1 — new features on the website (26 December 2026)

Branch **batch-2**, on top of loyalty-3 (ca196fe6). **Committed, not pushed, not deployed, nothing merged.** The FAQ migration is a file only: it has **not** been run.

| Commit | What |
|---|---|
| 38f81902 | Item 8a/8b: + Add order time picker and the 390px one-row threshold |
| 4421376b | The website code: landing cards, features rows, pricing bullets, the loyalty page, product information, llms.txt, the new FAQ token |
| 99b67693 | Messages: 49 keys in English, all 54 bases, the regional overrides, item 8c |
| 0f95d614 | `supabase/migrations/20261192_faq_new_features.sql` (**NOT RUN**) |
| 2157f1a6 | Harnesses (new + re-pins), English strings, before/after measurements |

## 1. Summary

- **Landing "More than just online ordering":**
  - The new line sits under the heading, and the 8 cards follow your order.
  - Loyalty cards (gift icon) and Google reviews (star icon) replace Staff logins and Automatic schedule import.
  - "Profit, forecasts & accounting" replaces "Profit & reports".
  - The grid is unchanged: 4×2 at 1440/1280/1024, 2×4 at 768, one swipe row at 390.
- **Features table** (/features and the landing table):
  - "Loyalty cards" is now live.
  - Four rows are new: Sales forecasts & prep lists; Google review requests; Accounting files; and Xero & QuickBooks connection, which shows **only when the connection is switched on**.
- **Pricing cards:** Pro gains "Loyalty cards" and "Sales forecasts & prep lists", plus "Xero & QuickBooks connection" when the connection is on. These come from the plan switches, not typed text.
- **New page** at /food-truck-loyalty-program and every country address. It returns 404 and stays out of the sitemap, footer and llms.txt wherever no offered plan has loyalty.
- **FAQ:** 4 questions are written as an unrun migration. Plan names come from data. A new token, `{accounting.software}`, names Sage only in the UK and Ireland.
- **Product information page and llms.txt:** they gain the new features (wording from the features table) and the new page.
- **Item 8 (from the loyalty-3 review):**
  - The closed time picker shows only the time, plus a warning icon when needed.
  - The one-row threshold is now 390px, so 1024 and 1512 get the one-row layout.
  - ja-JP now uses ポイントカード and zh-HK uses 獎賞卡.
- **Translations:** every new or changed string is in all 54 bases, plus the English and Spanish regional overrides. They parse as ICU and the placeholders match.
- **Checks:** no new failures in any harness the brief names. The re-pins are listed in §9.

## 2. Your answers (Q1–Q4) and how they were applied

| Q | Answer | Where it is used |
|---|---|---|
| Q1 | **A** — the forecast model does not use the weather or the time of day (lib/forecast/forecast2.ts) | Features detail: "See how many orders and which dishes to expect at your next markets, worked out from your past orders at the same pitch and on the same day of the week." FAQ: "…from your past orders at each pitch and on the same day of the week, and how far ahead orders usually come in." |
| Q2 | **B** | Card 7 has four texts, chosen per country and connection state (below). Sage is named only in GB/IE (`SAGE_COUNTRIES`, lib/accounting/offer.ts). The same rule applies to the features row and the FAQ. |
| Q3 | **A** | The FAQ uses `{plansWith.loyalty}` / `{plansWith.forecasting}`. The rows are published, with published_at. It runs after 20261184 + 20261187. Loyalty and reviews go at the end of section 4, forecasting and accounting at the end of section 5. The file is not run. |
| Q4 | **A** | "Every customer who gives their email is asked, never more than once every 60 days, and they can unsubscribe at any time." |

Card 7's texts:

| | Connection off | Connection on |
|---|---|---|
| GB / IE | "…Sales files ready for Xero, QuickBooks or Sage." | "…Sales sent to Xero or QuickBooks automatically, or files for Sage." |
| Everywhere else | "…Sales files ready for Xero or QuickBooks." | "…Sales sent to Xero or QuickBooks automatically." |

Each text begins: "See what you made at each pitch and what to prep for the next."

## 3. What changed

**The connection switch:** `lib/accounting/connection-shown.ts` → `accountingConnectionShown()`.
- In production it is on exactly when Xero or QuickBooks environment variables are configured (`configuredProviders()`, the same check accounting-1 uses).
- In development the cookie `hg-accounting-connection=on|off` can override it, for checking.
- Manage › Billing keeps the connection row hidden, because that page has no connection state.

**Landing cards:**
- Files: `components/public/landing/more-built-in-copy.ts`, `MoreBuiltIn.tsx`, `landing-sections.ts`.
- `moreBuiltInCopyFor(locale, { sage, connection })` picks card 7's text.
- Icons are lucide `gift` and `star`, in the existing tile style.
- The keys `staffText`, `importsTitle` and `importsText` were removed from all 115 locale files. The features table keeps its own staff and schedule-import rows.

**Features table** (`lib/feature-table.ts`, 40 rows):
- After accountant_reports come `sales_forecasts` (forecasting), `accounting_files_sage` (GB/IE), `accounting_files` (elsewhere) and `accounting_connection`.
- In marketing, `google_review_requests` comes first, then `loyalty_stamp_cards` (feature `loyalty`, now live).
- No new row is "Coming soon".
- `lib/plan-offer.ts` filters the connection and Sage rows (`AccountingShown`). The `byAvailability` order still applies.

**Pricing bullets:**
- `ADDED_FEATURE_BULLETS` lists `loyalty`, `forecasting` and `{ accounting_connection, connection: true }` straight after `event_types`, with nothing hidden.
- Pro shows them because Pro has them and Pay as you go doesn't (post-deploy).
- Unlimited adds only what Pro lacks, so it doesn't change.
- Files: `components/pricing/PlanTable.tsx`, `PricingSection.tsx`, `components/public/landing/LandingPricing.tsx`, `FeaturesPlanTable.tsx`, `lib/plans-pdf.ts`, `app/(public)/(site)/features/page.tsx`.

**The loyalty page** (`lib/solution-pages.ts`, a fourth page on the same template, `_solution/solution-page.tsx`):
- `solutionPageOffered()` / `offeredSolutionPages()` gate it on loyalty being in an offered plan. The other three pages are never gated (`UNGATED_SOLUTION_PAGES`, used by the guide and the product-info link, which are unchanged).
- Title, description, intro and the three lists use your exact English.
- The intro's plan words come from data.
- The walk-up step shows only where walk-up orders exist.
- Below the lists: the pricing line, the Upload my menu demo, and links to the other three pages. Each of those pages links back ("loyalty cards").
- It is in the sitemap with hreflang alternates, has the same JSON-LD, and is in the footer's Resources (new look) as "Loyalty cards". The route was added to `proxy.ts`, `lib/top-level-routes.ts` and `lib/marketing-country.ts`.

**Product information** (`app/(public)/(site)/product-information/page.tsx`):
- Lines read "{name}: {detail}", from the features-table words.
- Sage is per country, the connection shows only when on, and plans come from data.

**llms.txt** (`lib/llms-text.ts`, `app/llms.txt/route.ts`):
- Same features, "(Pro and Unlimited)" from the UK plans, and the page link.
- Sage is named as "(and Sage in United Kingdom and Ireland)" from the country names.

**FAQ token:** `{accounting.software}` in `lib/faq/live-values.ts`. It is a disjunction list in the page's language: "Xero, QuickBooks or Sage" in GB/IE, "Xero or QuickBooks" elsewhere. It has a TOKEN_HELP entry.

**Item 8:**
- **8a** (`components/dashboard/AddOrderPanel.tsx`):
  - The closed picker shows only the slot time ("12:15"), or "⚡ 12:05" for ASAP.
  - A small warning triangle shows, amber when tight and red when over capacity.
  - The open list keeps the full labels. The width stays at about 170px.
  - How it works: the real `<select>` stays in place for accessibility (its text is transparent), with an overlay span (`data-slot-closed`) on top.
- **8b:** every `@min-[400px]` became `@min-[390px]`.
- **8c:**
  - ja-JP ロイヤルティカード → ポイントカード (20 strings). zh-HK 會員獎賞卡 → 獎賞卡 (19). Both in the full file and its namespace files.
  - Seven ja-JP strings keep ロイヤルティ where the English is "loyalty" on its own (for example the dashboard's "Loyalty" tab and "{dish} (loyalty reward)"), not "loyalty card".
  - nl-NL, th-TH and zh-TW are unchanged.

## 4. Translations

- **49 keys** (5 changed, 44 new; the list is in docs/website-features-1/strings-en.json) are translated into all 54 bases. Six translator batches ran one at a time.
- Every file passed a check:
  - placeholders match;
  - brands are kept;
  - no wallet is named;
  - the ja-JP and zh-HK terms are used;
  - the SEO title is ≤ 59 characters and the description ≤ 154.
- 22 descriptions from batches 1–3 were too long and were shortened, each to ≤ 150.
- **English regional overrides** (docs/website-features-1/strings-regional-en.json):
  - en-US: 10 keys (spot, pick up, window).
  - en-BB/BS/GH/JM/KE/NG/TT: 9 each.
  - en-ZA: 6.
  - en-AU: 9 (site, pick up).
  - en-NZ: 6.
- **Spanish regional overrides** (docs/website-features-1/strings-regional-es.json):
  - es-MX: 14 keys (platillo, agregar, "ganaste", "Ganancias, previsiones y contabilidad", "un solo lugar"). es-MX had stale overrides of the line and the profit card, and every Latin American locale inherits from es-MX.
  - es-AR, es-UY, es-PY: 10 voseo keys each (Mirá, Descubrí, Descargá, "vos elijas", retiro). These replace their stale old `loyalty_stamp_cards` detail and profit text.
  - These three files inherit the loyalty page itself from es-MX (tú), as they do the other three solution pages.
- **de-CH:** none of the new German strings has ß, so no override is needed. The other regional files (ar-*, fr-*, pt-*, nl-BE, de-AT, el-CY) have no override of these keys, so they inherit the new base text.
- Skipped as asked: fil-PH, hi-IN, ta-LK, ur-PK, vi-VN.

**Translators' notes, for a native-speaker check** (all six batches):
- **Inflection:**
  - "Google" is left uninflected in cs-CZ and sl-SI because the brand check requires the exact word.
  - hu-HU writes "a Xero … rendszerébe" rather than "Xeróba".
  - hr-HR inflects the brands (Xeroom).
- **Words the translators chose themselves:**
  - ro-RO "ghișeu", si-LK "කවුළුව" and sq-AL "sporteli" for the hatch.
  - si-LK needs a native check most.
- **Shortened to fit:**
  - bs/hr/ca/cs/el/es/fi/fr/hy/ka say "no paper" for "no paper cards".
  - lv "tālruni" and nb "mobilnummer".
- **Kept as they were:**
  - nl-NL keeps Spaarkaart(en) and zh-TW keeps 集點卡 (stamp = 點), as instructed.
  - nb-NO uses "preppeliste", the app's own word.
- **Punctuation:**
  - uz-UZ writes "Google’da" with a typographic apostrophe; Uzbek may prefer ʼ.
  - zh-HK, zh-TW and ja-JP use a full-width colon in "{name}：{detail}". fr-FR uses a no-break space before the colon; am-ET, hy-AM and km-KH use their own colons.
- **Per-language words:**
  - **Prep lists:** de Vorbereitungslisten, fr listes de préparation, es listas de preparación, it liste di preparazione, ja 仕込みリスト, pt-BR listas de preparo, pl listy przygotowań.
  - **Pitch:** de Standort, fr emplacement, it postazione, sv ställplats, nb standplass.
  - The full list is in the translators' notes file (scratchpad).

## 5. FAQ migration (NOT RUN)

`supabase/migrations/20261192_faq_new_features.sql` adds 4 rows to `public.faq_items`. It is additive: fixed ids, `on conflict do nothing`, a self-check, and one transaction.

**Run order (all three are required):**
1. The deploy of this code. Older code doesn't know `{accounting.software}`, and the public FAQ would leave that question out as failing the check.
2. 20261184 and 20261187. Until then, `{plansWith.loyalty}` / `{plansWith.forecasting}` would read "Pay as you go, Pro and Unlimited". The file refuses to run without them.
3. This file: `npx -y -p pg@8.13.1 node scripts/db-migrate.cjs supabase/migrations/20261192_faq_new_features.sql`

The rows are published on run, so the English shows on the UK FAQ straight away. The hourly translator then does the other languages.

```sql
insert into public.faq_items (id, section_id, position, question_en, answer_en, show_in, status, published_at, updated_by) values
  ('fa000002-0000-4000-8000-00000000f101', 'fa000001-0000-4000-8000-000000000004', 6,
   'Can I offer my customers a loyalty card?',
   'Yes, on {plansWith.loyalty}. Switch on a digital loyalty card and choose the reward. Customers get one stamp per visit when they collect an order, and the reward is waiting at checkout once their card is full. They don’t need an app or an account: the card is linked to their email or phone number.',
   'all', 'published', now(), 'website-features-1'),
  ('fa000002-0000-4000-8000-00000000f102', 'fa000001-0000-4000-8000-000000000004', 7,
   'Can HatchGrab help me get more Google reviews?',
   'Yes, on every plan. Switch on review requests and HatchGrab emails customers after they collect, asking them to review you on Google. Every customer who gives their email is asked, never more than once every 60 days, and they can unsubscribe at any time.',
   'all', 'published', now(), 'website-features-1'),
  ('fa000002-0000-4000-8000-00000000f103', 'fa000001-0000-4000-8000-000000000005', 8,
   'How does forecasting work?',
   'On {plansWith.forecasting}, HatchGrab shows how many orders and which dishes to expect at your next markets, in Manage › Reports. It’s worked out automatically from your past orders at each pitch and on the same day of the week, and how far ahead orders usually come in. You don’t need to enter anything. Forecasts are based on orders taken through HatchGrab.',
   'all', 'published', now(), 'website-features-1'),
  ('fa000002-0000-4000-8000-00000000f104', 'fa000001-0000-4000-8000-000000000005', 9,
   'Does HatchGrab work with Xero, QuickBooks or Sage?',
   'Yes. On every plan you can download your daily sales in {accounting.software}’s own import format from Manage › Reports, or a summary for your accountant.',
   'all', 'published', now(), 'website-features-1')
on conflict (id) do nothing;
```

The file also holds the prerequisite block (it raises an exception unless Pay as you go has forecasting and loyalty switched off) and the self-check (exactly +4 rows, existing rows unchanged, all 4 published).

**Verify after it runs:**

```sql
select id, position, status, show_in, question_en from public.faq_items where id::text like 'fa000002-0000-4000-8000-00000000f10%' order by id;
```

Checked against the real resolver and publish check (`resolveItem` / `checkItem`), in GB and in a country without Sage, with post-deploy plans. All four resolve with no problems and pass. GB reads "Yes, on Pro and Unlimited." and "Xero, QuickBooks or Sage’s own import format". A country without Sage reads "Xero or QuickBooks’s own import format".

## 6. Screenshots and layout (GB)

All in docs/website-features-1/ (the images are git-ignored; measurements are in before-measures.json / after-measures.json).

| Width | More grid before → after | Height | Notes |
|---|---|---|---|
| 1440 | 4+4 → 4+4 | 724 → 724 | |
| 1280 | 4+4 → 4+4 | 724 → 724 | |
| 1024 | 4+4 → 4+4 | 807 → 807 | |
| 768 | 2×4 → 2×4 | 1090 → 1119 | 29px taller from the longer card texts |
| 390 | one swipe row of 8 → same | 512 → 512 | no sideways page scroll |

**Pricing cards** (post-deploy lines added in the page for the check, with the connection both off and on):
- At 1440 and 1024, Pay as you go and Unlimited buttons are on one line, and Pro keeps the 16px raise it had before. The cards are 70px taller with the two new lines, and taller again with the connection line.
- At 390 the cards stack, and only Pro grows.

Shots: `after-pricing-{1440,1024,390}[-connection].png`, `after-features-1440[-connection].png`, `after-loyalty-page-{1440,390}.png`.

## 7. Checks run

**New harnesses:**
- `scripts/website-features-1.cjs`: **98 passed, 0 failed.** Fixtures only, no env. It covers:
  - the features table with post-deploy plan rows parsed from 20261184/87/90 (Pay as you go "—" for loyalty, forecasts and the connection), with the connection on and off;
  - the pricing bullets; the page gate (no loyalty offered, Pay as you go only); llms.txt; the 4 FAQ rows through the real resolver; the 8 cards × Sage × connection; product information;
  - in the messages: all 54 bases have every key, ICU parse, placeholders, no wallet, SEO lengths, no "stamp card" in English marketing, the ja/zh-HK terms, the dropped keys gone.
- `scripts/website-features-1-screens.cjs after` on the dev server: **100 passed, 0 failed.** It covers:
  - the cards at 5 widths, pricing at 3 widths with the connection off and on, the /uk/features rows, the loyalty page at 1440/390;
  - /food-truck-loyalty-program and /uk/food-truck-loyalty-program return 200 with title, description, intro, hreflang, canonical and JSON-LD;
  - links both ways, the sitemap, the footer link, llms.txt and product information.
- `scripts/loyalty-3-layout.cjs after`: **55/0** with capacity slots, and `NO_SLOTS=1`: **48/0**. 8a/8b pass at all six sizes, and 1024 and 1512 are one-row.

**General:**
- `tsc --noEmit`: clean.
- ESLint on the 32 changed TS files: none has more errors or warnings than at ca196fe6.

**Existing checks, compared with the base (ca196fe6 in a temporary worktree, now removed):**

| Harness | Base | Now | New failures? |
|---|---|---|---|
| messages-parity | 73 failed | 69 failed | **none** (4 fewer: the reworded line and profit title) |
| messages-split | 257/4 | 257/4 | none (the same 4) |
| seo-wording-2 | 37/6 before this round's re-pin | 43/0 | none |
| seo-wording | 28/0 | 28/0 | none |
| site-accuracy-fixes (sitemap) | 20/0 | 20/0 | none |
| website-content-v3 | 43/0 | 43/0 | none |
| ai-search-1 | 24/4 | 24/4 | none (the same 4) |
| pricing-copy-1 / -2 / -3 / -4 | 1394/19, 663/0, 33/1, 1101/56 | the same | none |
| pricing-check-1 | 84/0 | 84/0 | none |
| footer-1 | 57/8 | 57/8 | none |
| plan-feature-order | 41/0 | 41/0 (re-pinned) | none |
| features-list-1 | 14/2 | 14/2 | none |
| plan-features-1 | 81/4 | 81/4 (re-pinned) | none |
| pricing-pages | 81/73 | 81/73 (re-pinned) | none |
| forecast-ui-1, accounting-1, loyalty-3, reports-layout-1, loyalty-2 | pass | 62/0, 153/0, 86/0, 74/0, 121/0 | none |
| cwv-2 | stops at a till-pack-2 patch error | the same | none |

**Screens on the dev server:**

| Harness | Result | New failures? |
|---|---|---|
| loyalty-3-screens (+ Add order fit) | 161/0 | none |
| loyalty-2-screens | 130/0 | none |
| pricing-copy-4-screens after | done, exit 0 | none. It defaults to port 3123, so it was pointed at the dev server on 3000. |
| landing-page-14-screens | 422/0 | none |
| landing-page-13-screens | 404/7 | none: all 7 need the landing-i18n-1 baseline folder, which is no longer in the temp folder |
| landing-page-11-screens | 175/7 after re-pin | none: the 7 are the same missing-baseline checks |
| landing-page-10-screens | 202/31 after re-pin | none: 31 are missing-baseline or old reference-capture comparisons of other pages (/privacy, /terms, /compare…) |
| landing-page-7 / -8-screens | 74/3 and 72/2 after re-pin | none: these compare /uk with docs/landing-preview-1's capture of the **old** landing, which release-17 replaced |

**Not run:**
- website-content-v3-screens: it needs two servers (base on 3111, head on 3112), and the brief allows only one dev server. Its static half (43/0) and website-features-1-screens cover the solution pages and the footer.

## 8. Something I got wrong, and fixed

While loading the screens harness to inspect it (`node -e "require(...)"`), I accidentally ran its **before** phase against the already-changed code. That overwrote the before screenshots and before-measures.json.

How I recovered:
1. Backed up all work (a patch of tracked files plus an archive of untracked files).
2. Ran `git stash` to serve the base code, checked that the base wording was being served, and re-ran `before`.
3. Ran `git stash pop`.

The restored diff is byte-identical to the backup. The new before measures match the originals (for example pricing at 1440: Pay as you go 6534/7148, Pro 6518/7132). Nothing was lost, and the before shots in the folder are genuine before shots.

## 9. Harnesses re-pinned (each marked "⚠️ RE-PINNED (website-features-1, 26 December 2026)")

- **Landing cards** (the new 8, with loyalty and reviews in place of staff and imports):
  - **landing-page-7-screens:** the card list; card 5 = Loyalty cards.
  - **landing-page-8-screens:** the loyalty card stands in for the removed schedule card; "Automatic schedule import" is now listed as stale.
  - **landing-page-10-screens:** this round's keys no longer include importsTitle/Text; the 8 cards, with card 7's text per Sage.
  - **landing-page-11-screens:** the seventh-card check now reads "Profit, forecasts & accounting".
- **loyalty-3-layout:** the 390px threshold; 8a/8b checks; a slots fixture.
- **plan-feature-order, plan-features-1, pricing-pages:** the new rows; 40 in total.
- **seo-wording-2:** the loyalty page is gated.
- **forecast-ui-1, accounting-1, loyalty-3:** the shown bullets and the new detail text.
- **_messages-parity-1e:** this round's new wording.

## 10. Open points

1. **The loyalty page's pricing line** uses the shared template, so it can mention Pay as you go. After the deploy and the plan migrations, Pay as you go has no loyalty. The intro says "(Pro and Unlimited)" correctly, but the pricing line underneath still describes the cheapest plan.
2. **The FAQ question "Does HatchGrab work with Xero, QuickBooks or Sage?"** names Sage in every country, because a question cannot carry a live value. Only the answer is per country.
3. **Grammar outside GB/IE:** the possessive in the accounting answer becomes "Xero or QuickBooks’s own import format". It is correct, but you may prefer a rewording.
4. **Until 20261184/87/90 run,** Pay as you go still has loyalty, forecasting and the connection in the database. So today the page intro and the FAQ would say "Pay as you go, Pro and Unlimited", and the features table ticks Pay as you go. The FAQ file refuses to run early for this reason.
5. **Country switching:** the visitor-country menu maps the loyalty page to every country's address. Where loyalty isn't offered, the switched page returns 404. No country is like that today.
6. **No upload line** was written for the loyalty page (none was given). It ends with the demo and the links, like the KDS page.
7. **The FAQ tokens:** if a country ever offered only Pay as you go, `{plansWith.loyalty}` would be empty and the loyalty answer would fail the publish check there (it would be left out, not shown wrong).
8. **The footer link text** is "Loyalty cards", matching the other Resources entries' short names.
9. **Native-speaker checks** suggested in §4, si-LK above all.

## Undo (only if Dominic asks)

The FAQ rows exist only after the migration is run:

```sql
delete from public.faq_items where id in ('fa000002-0000-4000-8000-00000000f101','fa000002-0000-4000-8000-00000000f102','fa000002-0000-4000-8000-00000000f103','fa000002-0000-4000-8000-00000000f104');
```

To undo the code, revert commits 2157f1a6, 0f95d614, 99b67693, 4421376b and 38f81902 (none is pushed).
