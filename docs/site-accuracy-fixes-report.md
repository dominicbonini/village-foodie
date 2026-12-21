# site-accuracy-fixes — report

**Date:** 21 December 2026 · **Branch:** `batch-2` (commit in §9) · **Not pushed, not deployed** · **No migration, no SQL write**

Fixes for the problems in `docs/gemini-claims-check-report.md`. All five items are done and checked on localhost. The checks used a production build of this tree, served with `next start` from an APFS clone (port 3108), against the live database.

## 1. Summary

| # | Item | Result |
|---|---|---|
| 1 | hreflang and canonicals | **Fixed.** Each country page lists itself under its own code: /uk = en-GB, /au = en-AU, /mv = en-MV, /ws = en-WS, /us = en-US, /de = de-DE, /at = de-AT. Each set also lists every other live country under that country's own code, plus x-default. No code points at another country's page. Canonicals were already right and are unchanged. |
| 2 | Sitemap speed | **Fixed.** Static and cached. It served in **0.002–0.06 s** locally, against 204 s in production before. It is **184 KB with 1,130 URLs**, down from 9.4 MB. It carries no hreflang and is never rebuilt per request. |
| 3 | Zero card fees | **Fixed.** Pay-at-truck countries no longer show "0% + XXX 0": comparison pages show "—" and drop the card sentences, and the /compare calculator drops its card notes. No new wording. |
| 4 | TSE question | **Fixed.** It appears on the German comparison page only, in the page, its FAQ JSON-LD and its .md/.json versions. It is gone from every other country, including AT, CH and LI. |
| 5 | Delivery and ticket printing | **Delivery:** the comparison pages now use the site's one delivery check (see §6). Where delivery is offered, the delivery row says "Yes, from Pro" and the "collection only" line is gone. **Ticket printing:** the landing already lists it under Pro and Unlimited only, not Pay as you go, so no data change was needed. |

⚠️ **One thing to read before deploying:** item 5's delivery change is gated by the same check as /features and the FAQ. That check passes only in the **UK** until the Google Maps key is added. Every other country's comparison page still says "No, collection only", which is true there today. §6 explains, and §10 Q1 asks whether you want anything different.

## 2. Garbled text or contradictions in the brief

- Nothing arrived garbled.
- There was no contradiction between instructions. The one tension is a fact, not an instruction: "delivery is live on Pro and Unlimited" is true only where the delivery check passes, which is the UK today. I applied that check rather than claiming delivery everywhere (§6).

## 3. Item 1 — hreflang and canonicals

### Cause
- Every hreflang set was keyed by the country's **locale**, but many countries share one: 13 use en-AU, 12 en-GB, 8 en-US, 16 en-JM.
- In a set keyed that way, only the last country with each locale survived. That is why en-AU pointed at /vu, en-GB at /je and en-US at /gu, and why /au, /mv and /ws were in no set at all.

### Fix
- **One helper, `hreflangOf(locale, countryCode)`** in `lib/marketing-country.ts`. It takes the locale's language plus the page's own country: (en-AU, WS) → en-WS, (en-GB, MV) → en-MV, (en-GB, GB) → en-GB.
- Every enabled country's locale is a plain language-region pair (checked in the database), and every country code is a valid ISO region, so each code is a valid hreflang value.
- It is used in four places:
  - `countryPageAlternates` (`lib/marketing-meta.ts`): the landing, /features, /faq and /compare at every country address.
  - `liveComparisonAlternates` (`lib/comparison-server.ts`): the comparison pages. These now also have an **x-default**, pointing at the UK comparison page, the English one.
  - The comparison page's own entry (`app/(public)/[country]/[section]/[slug]/page.tsx`).
  - `legalLanguages` (`components/legal/translated-legal.tsx`). The translated legal pages (/fr/privacy, /yt/privacy …) had the same last-one-wins fault.

### Checked on localhost (production build)
Every page below: own canonical; its own code points at itself; 0 duplicate codes; 0 codes pointing at another country's page.

| Page | Codes in set | Own code → canonical | x-default |
|---|---|---|---|
| /uk, /au, /mv, /ws, /us, /de, /at, /vu (landing) | 211 (210 countries + x-default) | ✓ (en-GB, en-AU, en-MV, en-WS, en-US, de-DE, de-AT, en-VU) | `/` |
| /uk/features, /au/features, /mv/features | 211 | ✓ | `/features` |
| /uk/faq, /au/faq, /mv/faq | 211 | ✓ | `/faq` |
| Comparison pages for /uk, /au, /mv, /je, /de, /at | 97 (96 live + x-default) | ✓ | the UK comparison page |
| /fr/privacy, /yt/privacy | 135 | ✓ (fr-FR, fr-YT) | `/privacy` (en-GB is the English original) |

### Head or sitemap? The head.
- **Google reads either, but one source is better than two.** The sitemap and the pages disagreed before: the sitemap said en-GB = /je even on the /uk entry.
- **Page weight is small.** On /uk the 211 links are 16 KB raw and 1.5 KB gzipped. Next repeats them once in the page's inline data, so the total is about **3 KB gzipped of a 135 KB page (about 2%)**. Before the fix, pages carried 107 links, so the increase is about 1.5 KB gzipped.
- **The sitemap form is what made the sitemap slow.** It means about 1,100 entries × about 200 links, which was the 9.4 MB file. The sitemap now lists URLs only.

## 4. Item 2 — the sitemap

### Why it took 204 seconds
- It was rebuilt on **every request**, because it read the host to tell HatchGrab from Village Foodie.
- It read each country's plan dates separately: about 210 × 3 database reads.
- It rebuilt all 96 live comparison pages from scratch. Each one re-read the same ~7,800 shared feature-check rows (8.8 MB in all) and ran one after another.
- It read each country's FAQ inputs separately, including one email-alias read per country.
- It wrote every page's full hreflang set into the file.

### What it is now
- **`app/sitemap.ts` is HatchGrab-only and static.** It is built once and served from the cache (`x-nextjs-cache: HIT`). It refreshes at most once a day, and immediately when a marketing cache tag is cleared (a country switched on, a plan or FAQ change, or a migration run through db-migrate).
- **Database load per request: none.** On Vercel it is served from the ISR cache; a function runs only on the daily refresh, in the background.
- **Village Foodie** keeps its own two-URL sitemap at the same address. `proxy.ts` rewrites `/sitemap.xml` on any host that isn't HatchGrab to the new static route `app/sitemap-villagefoodie.xml`. That route answers 404 on the HatchGrab host.
- **Building it** (`lib/sitemap-hatchgrab.ts`):
  - three plan-date reads in total;
  - the FAQ inputs read once (`lib/faq/public.ts`, which now shares one input reader between `computeFaqPage` and `computeFaqCountries`, so the two can't differ);
  - the comparison pages built from reads shared across countries, six at a time, with each country filtering its own rows (`liveComparisonPages`, plus two new store reads `allFeatureChecks` / `allPendingFeatureFindings`).
- **Build time:**
  - The first production build, before the build-speed changes, hit Next's 60-second limit twice before succeeding.
  - In dev, the build-speed changes took it from 95 s to 17 s, including compile time.
  - The final production build built the sitemap with no timeout or retry.
  - /llms.txt uses the same comparison list and now answers in 5 s.
- **Failure safety:** a failed read of the countries, plan dates, FAQ or comparison switches throws instead of producing a thinned-out sitemap, so the last good sitemap stays in place. Outside Next (in harnesses) it builds uncached from the ordinary readers.
- **No sitemap index:** 1,130 URLs and 184 KB is far below the 50,000-URL / 50 MB limit for one file, so splitting would only add requests.

### Measured on localhost
| | Before (production, gemini-claims-check) | After (localhost production build) |
|---|---|---|
| Time | 204 s | 0.060 s first request, then 0.002–0.004 s (seven requests) |
| Size | 9.4 MB | 184 KB |
| URLs | 1,001 | 1,130 |
| hreflang links in the file | ~107 per country entry | 0 |

**What's in the 1,130:**
- 210 landing, 210 /features and 210 /faq pages: every enabled country (each has FAQ content);
- **96 live comparison pages** (94 at the claims check; two more have gone live since);
- /privacy, /terms, /country-terms, /contact, /about;
- **399 translated legal pages.** This is the only rise. Before, the per-locale key kept one country per shared locale (e.g. only one of the 12 fr-FR countries' /xx/privacy); now every translated legal page that exists is listed.

/compare stays out (noindex), as before.

## 5. Item 3 — zero card fees (pay-at-truck countries)

The gate is `offersOnlineCardPayments` (country_billing.payment_model), the same one the landing uses.

| Surface | Before | Now |
|---|---|---|
| Comparison table, HatchGrab "Card fee" cell | "0% + MVR 0 per card payment" | **"—"**. Competitors' cells are unchanged. |
| Comparison costs sentence ("Online card payments with HatchGrab also carry Stripe's fees: …") | shown with 0 + 0 | **left out** (page, .md and .json) |
| Comparison FAQ "What does HatchGrab cost in …?" | "… Online card payments also carry Stripe's fees: 0% + MVR 0 …" | **the plans only.** The Stripe sentence is cut from each language's own `faq.costA` text, keeping its full stop (., 。, ।, ։, ።, ۔, or none in Thai). Checked in all 62 languages. |
| /compare calculator | "Card processing of 0% + WST 0 …" notes, the "~WST 0.00" card-processing box, small print with the 0 fee | the two card notes and the card-processing box are **hidden**; the small print is the existing `smallPrint.no` sentence, which names no figure |
| Landing pricing, /features, FAQ, plans PDF, /llms.txt | already hidden for pay-at-truck countries | unchanged |

No new wording was added. The "—" is the only new text, as the brief allows.

**Checked on /ws (Samoa):**
- /ws, /ws/features and /ws/faq: no "0% +" and no card-fee sentence. "WST 0" appears only as Pay as you go's monthly price ("WST 0 per truck / month", "WST 0 a month"), which is correct.
- /ws/compare, driven in a browser down all three paths ("No, not yet", "Yes" + "includes card processing", "Yes" + "is charged on top"): no card-fee figure on any path. The small print reads "… assuming an average order of WST 15. Card processing applies whichever provider you use. Check before deciding."
- /uk/compare is unchanged ("Card processing of 1.5% + 20p …").

Samoa has no live comparison page, so I also checked **/mv** (Maldives) as an extra: the card-fee cell is "—", there is no Stripe sentence, and the FAQ answer is "Pay as you go: MVR 0 a month, 0.99% per online order; Pro: …". The remaining "MVR 0" hits are Pay as you go's price.

## 6. Items 4 and 5

### TSE (item 4)
- The question is now included only when the page's country is DE (`lib/comparison.ts`). Removing it from the list also removes it from the FAQPage JSON-LD and the .md/.json versions.

| Page | "TSE" question shown | In JSON-LD |
|---|---|---|
| UK, AU, MV, US | no | no |
| DE | **yes** | **yes** |
| AT, CH, LI | no | no |

- ⚠️ On AT, CH and LI the comparison **table** still has the feature row "Zertifizierte Kasse nach Steuerrecht (TSE, EET, Kassaregister …)". That row's label is shared by all German-language pages. It is a feature row, not the TSE question, and I left it alone (§10 Q2).

### Delivery (item 5)
**Where the comparison pages said it:**
- The `delivery` feature row: HatchGrab's answer comes from `comparison_features.hatchgrab_source = 'fixed:no:note'`, shown as "No, collection only" / "Nein, nur Abholung" in each language.
- The English guide's line "you want to deliver to customers' homes: HatchGrab is for collection only" ("pickup only" in US/AU).

**What changed:**
- In code, with no database change, the delivery row follows the site's single delivery check, `settings.deliveryOffered`. That is the same check /features, Billing, the plans PDF and the delivery FAQ use (manual §8b).
- Where delivery is offered, HatchGrab's delivery answer is the plan switch: **"Yes, from Pro"**. That reuses `cell.yes` and `cell.fromPlan`, which every language already has, and Pay as you go has delivery off in plan_features. The guide's "collection only" line is left out there.
- Where it isn't offered, the row keeps its own answer.
- Code: `ourSourceFor` in `lib/comparison.ts`, also used for the row's position in the table.

**Why I used the check:**
- `deliveryOffered` = delivery_available (on for all 210 countries) **and** an address lookup that works.
- Today that is the UK only (postcodes.io); every other country needs the Google Maps key.
- Showing "Yes" on, say, the German page now would be untrue: German trucks can't take delivery orders and /de/features doesn't list delivery.
- When the key goes in, every country's comparison page switches with no further change.

**On localhost (production build):**
- The UK comparison page no longer has the "collection only" line, and its JSON shows no delivery statement.
- The UK table has no delivery row at all today. The table shows a feature row only when every competitor shown has been checked for it, and the UK's competitors haven't been checked for delivery. So the line is the only change visible on the UK page.
- The German page still says "Nein, nur Abholung", which is correct for Germany today.
- The new harness proves the "offered" path: on a plan catalogue where Pay as you go has no delivery, the row reads "Yes, from Pro".

**Not changed:**
- The database row still holds `fixed:no:note`.
- Admin › Pricing check therefore still shows HatchGrab's delivery source as "No", because it reads the row directly.
- I didn't change it because the row is also the correct answer for every country without delivery.

### Ticket printing (item 5, second part)
- On /uk (localhost, live data), Pay as you go lists: Walk-up orders & kitchen screen, Online ordering, Pre-orders & collection times, Kitchen capacity management, Private events, iPhone/iPad/Android kitchen app.
- Pro adds: WhatsApp auto-replies, Social media posts, Custom event types & pricing, Branded QR codes, **Kitchen ticket printing**.
- `plan_features` has `payg / ticket_printing = false`, set by migration 20261160 on 17 Dec. This matches /features. **No data change was needed, and the landing page wasn't touched.**

## 7. Harnesses

**Method:**
- Full run (`node scripts/run-harnesses.cjs`) on an APFS clone reset to HEAD 63510a27 ("before"), then on the changed tree ("after").
- Every file whose result line differed was re-run on both trees and its failing lines compared one by one.

**Before:** 121 of 262 files fail, all of them already failing; this tree adds none.

**After:** 124 failed in the full run. The difference was entirely harnesses pinning what this brief changed on purpose:
- compare-cache-1, compare-square-1, seo-fixes, about-page;
- eight files pinning sitemap alternates;
- till-pack-4, whose scope check counts uncommitted files and passes once this is committed.

Each was re-run on both trees after re-pinning. Every failing line now matches the before run exactly, and compare-cache-1 (53/0) and compare-square-1 (27/0) pass. No product fault was found.

**New harness: `scripts/site-accuracy-fixes.cjs`** (listed in `scripts/harnesses.json`): **20 passed, 0 failed.** It covers:
- hreflangOf;
- the four country-page sets, with the shared-locale countries GB/MV/JE, AU/VU/WS and US/GU: every set complete, every code at its own country, each page naming itself;
- the comparison and legal sets keyed the same way;
- plansSentence in all 62 languages;
- the delivery source and the "Yes, from Pro" answer;
- the guide line;
- the German page (TSE in the page, JSON-LD and .md; de-DE pointing at itself);
- the sitemap (no alternates; country, legal and comparison pages listed);
- the code gates for TSE, the card fee and /compare.

**Re-pinned** (each marked ⚠️ RE-PINNED site-accuracy-fixes). All pinned what was deliberately changed. After re-pinning, each file's failing lines are **identical** to the before run.

| Harness | What it pinned | Now pins |
|---|---|---|
| seo-fixes | the sitemap's xhtml alternates; Village Foodie's sitemap from `app/sitemap.ts` | no alternates; the proxy rewrite; Village Foodie's route output (81/5 → 82/5: one added check) |
| anz-1, ireland-1, canada-1, france-1, europe-languages-1, world-countries-1, compare-de-1, compare-languages-1 | each new country's sitemap entry carrying alternates | the entry is listed, with no alternates. compare-de-1 had **crashed** on this pin, hiding its later checks; it now runs to the end with the same 20 failures as before. |
| about-page | Village Foodie's sitemap via `app/sitemap.ts` | the new Village Foodie route |
| compare-square-1 | the only lines ever added to `lib/admin/pricing-check-actions.ts` since its base | the same, over compare-square-1's own commits (BASE → c2387f92), as its app/components check already does. 27/0. |
| till-pack-4 | no screen or component changed (it counts uncommitted files) | not edited. It passes once this is committed; checked after the commit. |
| compare-cache-1 | `buildFit`'s exact parameter type `Pick<CountrySettings, 'locale'>` | `Pick<CountrySettings, 'locale' \| 'deliveryOffered'>`. The rule it guards (no `paymentModel` in lib/comparison.ts) is unchanged. Back to 53/0. |

`tsc --noEmit`: clean.

## 8. Files

**Changed:**
- `lib/marketing-country.ts`: `hreflangOf`.
- `lib/marketing-meta.ts`: `countryPageAlternates` keyed by hreflangOf.
- `lib/comparison-server.ts`:
  - `liveComparisonAlternates`: keyed by hreflangOf, plus x-default.
  - `liveComparisonPages`: shared reads, six at a time.
  - `comparisonData` / `comparisonPage`: optional shared reads.
- `app/(public)/[country]/[section]/[slug]/page.tsx`: own hreflang code; "—" cell display; card sentence only when present.
- `components/legal/translated-legal.tsx`: `legalLanguages` keyed by hreflangOf.
- `app/sitemap.ts`: static, HatchGrab-only, `revalidate` 1 day.
- `proxy.ts`: the Village Foodie sitemap rewrite; 404 for that route on HatchGrab.
- `lib/top-level-routes.ts`: the new one-segment route.
- `lib/faq/public.ts`: one shared strict input reader.
- `lib/admin/pricing-check-store.ts` / `pricing-check-actions.ts`: `allFeatureChecks`, `allPendingFeatureFindings`.
- `lib/comparison.ts`: `NO_CARD_FEE`, `plansSentence`, `ourSourceFor`, the card-fee cell and sentences, TSE for DE only, the delivery row and guide line.
- `app/(public)/(site)/compare/CostComparison.tsx`: card notes, box and small print gated.
- `docs/reference-manual.md`: **V17.4** (header, front matter, Open items 97, changelog).
- The eleven re-pinned harnesses, and `scripts/harnesses.json`.

**New:**
- `lib/sitemap-hatchgrab.ts`
- `app/sitemap-villagefoodie.xml/route.ts`
- `scripts/site-accuracy-fixes.cjs`
- this report

**Not touched:** the landing page's components and layout, the messages files (no new or changed words), and the database.

## 9. Commit, deploy, SQL

- **Commit:** one commit on `batch-2`, "site-accuracy-fixes: …", the commit that carries this report. Not pushed. Nothing was deployed.
- **SQL:** no SQL was needed for any fix, so none was written or run. I ran these read-only queries through the Supabase MCP to check facts:
  - the enabled countries grouped by locale;
  - the plan_prices / plans / plan_features row counts;
  - the plan_prices columns;
  - the comparison_features rows for delivery and tickets;
  - the size of competitor_feature_checks and of the pending findings;
  - delivery_available per country;
  - payg's plan_features.
- **After you deploy:** no step beyond the usual. The sitemap is built during the build. The comparison pages are cached per deployment, so they rebuild with the new wording on first visit.
- **.env:** no `.env` file was opened, listed or read. Builds and harnesses load what they need themselves. Both clones, which carried `.env.local` copies, are deleted (§11).

## 10. For you

- **Q1 — delivery outside the UK.** Comparison pages outside the UK still say "No, collection only" because delivery isn't offered there until the Google Maps key is added. They switch to "Yes, from Pro" when it is. Options:
  - **A** (what's built): keep it tied to the delivery check.
  - **B:** show "Yes, from Pro" everywhere now. That would be untrue on non-UK pages until the key is in.
- **Q2 — the TSE in a table-row label.** The German-language pages for AT, CH and LI still show the table row "Zertifizierte Kasse nach Steuerrecht (TSE, EET, Kassaregister …)". It's a feature label, not the TSE question. Options:
  - **A** (as built): leave it.
  - **B:** give AT/CH/LI a label without "TSE". That needs a new country-specific label, so new wording.
- **Note — the UK comparison table has no delivery row** until the UK competitors' delivery answers are checked (the display rule), so the "Yes, from Pro" cell won't show on /uk until then. That's the comparison checker's job, not part of this change.
- **Note — comparison page first visit:** the UK comparison page took 10.7 s to build on its first local visit. It reads the country's feature checks, about 8,000 shared rows. That was true before this change, and it happens once per country per 30-day cache. I didn't change it.

## 11. Clean-up

- The local production server (port 3108) is stopped.
- Both APFS clones are deleted: `vf-saf-build` (the build) and `vf-saf-before` (the before harness run). Both carried `.env.local` copies.
- Two docs files the harness run rewrites (`docs/delivery-1/card-dashboard.html`, `docs/forecast-3/outlook-example.json`) were restored.
- Dominic's dev server (port 3000) wasn't running and wasn't started.

## Undo (only if Dominic asks)

Code only, no database change: `git revert` the site-accuracy-fixes commit (§9) on `batch-2`.
