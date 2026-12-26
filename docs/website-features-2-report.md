# website-features-2 — two small fixes (26 December 2026)

Branch **batch-2**, on top of website-features-1 (d0a15938). **Committed, not pushed, not deployed, nothing merged.** Migration 20261192 has been edited but is still **not run**.

| Commit | What |
|---|---|
| 4d1dc22c | The loyalty page's pricing line: the cheapest offered plan that has loyalty (new `lib/solution-pricing.ts`) |
| c6fad24b | `supabase/migrations/20261192_faq_new_features.sql`: the accounting answer reworded (**NOT RUN**) |
| c5ae5682 | `scripts/website-features-2.cjs` (27/0), plus website-features-1's two accounting checks re-pinned (98/0) |

## 1. Loyalty page pricing line (website-features-1 §10 point 1)

**Before:** all four resource pages priced every offered plan. After the plan migrations, the loyalty page would have said "No monthly fee on Pay as you go…", a plan without loyalty.

**Now:**
- The pricing line lives in `lib/solution-pricing.ts` → `solutionPricingLine(page, settings, catalog, plans, t)`. It was moved unchanged out of `_solution/solution-page.tsx`, so a fixture harness can check it.
- One rule was added, `pricedPlans()`: a page gated by a plan feature (`SOLUTION_FEATURE`, which only the loyalty page has) prices only the country's offered plans that have that feature (`planAllowsFeature`, i.e. plan_features). Then, as before, it uses the free plan if one of those is free, otherwise the cheapest.
- **GB, post-deploy plan rows:** "From £29 a month on Pro." It never names a plan without loyalty.
  - The page adds its usual card-fees sentence after it, as every resource page does in GB: "From £29 a month on Pro. Card processing fees apply to online orders."
  - The price and plan name come from data.
- **The other three pages:** unchanged. Their line is byte-identical to the old code's, both post- and pre-deploy.
- **No new or changed strings.** The line uses the existing key `solutionPages.pricing.from` ("From {price} a month on {plan}."), which all 54 bases already have with both placeholders. So nothing needed translating this round.

**Today, before the deploy:** the dev database has no plan_features rows for `loyalty`, so every plan counts as having it. The live loyalty page therefore still says "No monthly fee on Pay as you go (0.99% on online orders)…", which is true today. It switches to "From £29 a month on Pro." once 20261187 inserts Pay as you go = false, with no further change.

## 2. Accounting FAQ answer (website-features-1 §10 point 3)

In `20261192_faq_new_features.sql`, row f104's answer is now:

```sql
'Yes. On every plan you can download your daily sales from Manage › Reports, ready to import into {accounting.software}, or as a summary for your accountant.'
```

- **Same mechanism as before:** the `{accounting.software}` token (`lib/faq/live-values.ts`, Sage from `SAGE_COUNTRIES`).
- It resolves to your exact words:
  - **GB and IE:** "Yes. On every plan you can download your daily sales from Manage › Reports, ready to import into Xero, QuickBooks or Sage, or as a summary for your accountant."
  - **Everywhere else** (checked with New Zealand): "Yes. On every plan you can download your daily sales from Manage › Reports, ready to import into Xero or QuickBooks, or as a summary for your accountant."
- **Unchanged:** the question, the other three rows, the ids, the positions, the prerequisite block, the self-check, and the run order (deploy → 20261184 + 20261187 → this file). The file's header notes the change.
- **Still NOT run.**

## 3. Checks

| Check | Result |
|---|---|
| `scripts/website-features-2.cjs` (new, fixtures only, no env) | **27 passed, 0 failed** |
| `scripts/website-features-1.cjs` (two accounting checks re-pinned to the new wording) | 98/0 |
| seo-wording-2 (solution pages) | 43/0, the same as before |
| seo-wording | 28/0, the same |
| website-content-v3 | 43/0, the same |
| site-accuracy-fixes (sitemap) | 20/0, the same |
| messages-parity | 69 failed. **No new failures:** exactly the same 69 as after website-features-1 (73 at loyalty-3's base) |
| tsc --noEmit | clean |
| ESLint (changed files) | clean |

What website-features-2.cjs covers:
- **§1, the loyalty page's line, with post-deploy fixtures** (the seeded catalogue plus 20261184/87/90 parsed from their files):
  - GB = "From £29 a month on Pro." plus the card-fees sentence; it never mentions Pay as you go; the price is Pro's own GB price.
  - Only Unlimited has loyalty → "From <Unlimited's price> a month on Unlimited."
  - Pre-deploy → the free Pay as you go line (true then).
  - No plan with loyalty → no line (the page is a 404 there).
- **§2, the other three pages:** byte-identical to a copy of the old function, post- and pre-deploy.
- **§3, the FAQ file:**
  - It parses (4 published rows, same ids and places), and the transaction, prerequisite and self-check are kept.
  - f104 uses the token, and no answer has a possessive after a program name.
  - The other three rows are unchanged from d0a15938.
  - GB, IE and NZ resolve to your exact words.
  - All four rows pass the publish check (`checkItem`) with post-deploy plans.

**Live check on the dev server** (curl only, no browser; the server was stopped afterwards):
- /uk/food-truck-loyalty-program and the other three /uk pages return 200.
- The bare /food-truck-loyalty-program redirects (302) to /uk/…, exactly as the KDS page does.
- The pricing lines are the pre-deploy ones explained in §1.

## 4. Open points

1. The loyalty page's "From £29 a month on Pro." keeps the card-fees sentence after it, as all four pages do in countries where trucks take online card payments. Tell me if the loyalty page should drop it.
2. Points 2 and 4–9 of website-features-1 §10 are unchanged.

## Undo (only if Dominic asks)

Revert c5ae5682, c6fad24b and 4d1dc22c (none is pushed). The FAQ rows' undo is the same as in website-features-1 (only after the file has been run):

```sql
delete from public.faq_items where id in ('fa000002-0000-4000-8000-00000000f101','fa000002-0000-4000-8000-00000000f102','fa000002-0000-4000-8000-00000000f103','fa000002-0000-4000-8000-00000000f104');
```
