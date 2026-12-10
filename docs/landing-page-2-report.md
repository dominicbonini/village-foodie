# landing-page-2: strip wording, compact cards, Getting going, pricing, the closing panel, one orange and one navy

9 December 2026 · branch batch-2 · **uncommitted** · background work only: the live landing page is unchanged (0 differing pixels, §3) · no deploy · no database access · your dev server was not restarted.

## Decisions for Dominic

**Your answers (9 Dec):**
- **1A — the one orange and navy keep the designs' values,** #F26B1D and #0F2440, in the shared `--hg-orange` / `--hg-navy` tokens (`landing-brand.css`).
  - The project's own brand file and the live landing name **#EF8B2C** (amber, the wordmark's "GRAB") and **#16314F** (the wordmark's "HATCH").
  - Switching later is a two-line change in `landing-brand.css`.
- **2A — `landing-preview-1-screens.cjs`:** besides adding the two new rows to its "all current" list (as you allowed), its toolbar test's two moves were updated to the new page order. It now passes **44 / 0**.

**Still for you (none blocking):**
1. **"Paid straight to you — Card payments go to your own account"** (the feature strip). Online card payments go to the truck's own Stripe account only in countries that offer them (`offersOnlineCardPayments`). Elsewhere customers pay at the truck, on the truck's own reader. The claim holds in both cases, but say if you want it worded per country.
2. **The schedule step keeps the live wording:** "If not, photograph that too." The brief said "photograph the schedule", but it also said to reuse the live strings.
   - The claim itself holds. The product reads a schedule from a truck's website (`app/api/manage/verify-schedule-url`), and "keep it up to date" is the hourly re-read of HatchGrab trucks' schedule pages ("Pass B", `scripts/run-scraper.js`, `hatchgrab_scrape.yml`).
3. **No FAQ on the live landing,** so "FAQ as live" has nothing to place. The page ends pricing → the closing panel → the footer.
4. **The closing heading** follows the type scale (46px / 32px). The design draws it larger; every title but the hero's H1 is 46px since your 9 Dec rule.
5. **New contrast pairs for the Figma stage** (§2, for open item 78).

## 0. Flags

- **Nothing arrived garbled, and the prompt itself had no contradictions.** Your added page order (hero, ordering, what it does, getting going, the 60-second section, testimonial, pricing, closing) replaces the design's order in the brief. The feature strip stays directly under the hero, as part of it.
- **The badge says "Most trucks",** the live key (`pricing.card.mostTrucks`). The design shows both "Most trucks" and "Most popular".
- **Your changes mid-task:**
  - **the strip's short lines back to 17px** (an exception to the 19px body);
  - **the trial banner's body removed from the new pricing** ("With Pay at Hatch, customers order ahead…"); its title "Your first 3 months are completely free — every feature unlocked." stays;
  - **sections alternate cream / white:**
    - hero cream (with the strip), ordering white, What it does cream, Getting going navy, the 60-second section cream, the live testimonial white, the closing panel cream-peach;
    - **pricing follows the testimonial**, as the live page's band does: cream after the white GB-only testimonial, white straight after the cream 60-second section elsewhere. So no two neighbours match in either case.
    - The strip keeps its white band on phones (the design).
- **Pricing repeats the live section's rules rather than importing it** (the markup differs). `LandingPricing.tsx` reads the same data through the same helpers, with nothing hard-coded. A change to `components/pricing/PricingSection.tsx`'s rules must also be made there (open item).
- **`/dev/landing-preview` gained `?pseudo=1`** for the new sections. The pricing words come from the live data, so they are not pseudo-localised.

## 1. What changed

1. **The feature strip:**
   - Works on any device — "Phone, tablet, laptop or card machine";
   - No signal? Keep serving. — "Ordering pauses automatically";
   - **Paid straight to you** — "Card payments go to your own account" (a wallet icon);
   - **Set up in minutes** — "Snap your menu and start taking orders" (the camera icon the drop zone uses).

   Same layout: a desktop row of four with the lines (now 17px), and a 2 × 2 grid with headings only on phones.
2. **"What it does" cards, compact:**
   - padding 40 → **28px** (phones 24 → **20px**; 760–1199 32 → 28);
   - icon box 56 → 48px;
   - icon → title 32 → 16px, title → text 18 → 8px, text → visual 24–28 → 16px;
   - the grid's top margin 64 → 48, No-signal's padding 36 → 24.

   No fixed or minimum heights. The 2-3-1 grid is kept, and cards in a row share its height. The animations and their timing are untouched.
3. **"Getting going"** (new `GettingGoing.tsx`):
   - a full-width navy band; the orange eyebrow; the heading and line; three steps, each under a thin line with a short orange rule, with large outlined orange numbers;
   - three columns on desktop; stacked on phones, the number beside the text;
   - **every string is the live section's key** (`landing.steps.*`). The live section stays as the "current" choice.
4. **Pricing** (new `LandingPricing.tsx`):
   - **Cards:** three, built from the live data (`lib/plan-offer.ts`, the country settings, the `pricing` / `planPrompt` / `landing` messages). Per country: currency, plan names, prices, fee sentences, bullets, coming-soon chips, the single-plan layout and the monthly-billing note.
     - The highlighted plan (Pro) is navy and raised, with its orange "Most trucks" badge and an orange button.
     - The others are white with outlined "Try free".
     - **Every "Try free" is the demo pop-up** (checked: it opens).
   - **"See every feature →"** is one centred link under the cards (→ the country's `/features`).
   - **Below:** "Which plan is cheapest for me?" (each band split at its arrow: amount at the start, "→ plan" at the end) and "Switching from another platform?" with "Compare what you're paying" (→ the compare page). Side by side from 1000px, stacked below.
   - **Then:** the card-fee footnote (card countries only, as live) and the trial banner's title above the cards.
5. **The closing panel** (new `ClosingPanel.tsx`, in place of "Want to see how easy setup is?"):
   - the soft cream-to-peach panel; "Try it with your **own menu**" (the bold words orange); "See your menu working in under 60 seconds. No signup. No card.";
   - the big orange "Upload my menu →" (the live `landing.hero.cta`, the demo pop-up);
   - the three trust items with small icons (the live `landing.trust.*`; the free months only where offered);
   - "Got a question? **Send us a message**" → `/contact`, the contact form whose backend the demo's "Questions?" posts to (`/api/demo/question` → `lib/demo-question.ts`);
   - phones use the desktop colours; the trust items wrap.
6. **One orange, one navy.** A global class `hg-brand` sits on every new section's root (the header, hero, strip, ordering, the 60-second section, the feature cards, Getting going, pricing and the closing panel). `landing-brand.css` gives it the two tokens. The live landing never loads that file. The replacements:

   | File | Replaced with `--hg-orange` / `--hg-navy` |
   |---|---|
   | `chalkboard-to-menu.module.css` | #F26B1D ×7, #C2410C ×2 (the drop link, the "Add" pills), rgba(242,107,29) ×1, #0F2440 ×5, rgba(15,36,64) ×2 (the tap circle, the shadow); `ChalkboardToMenu.tsx` the camera icon's stroke |
   | `hero.module.css` | #F26B1D ×1 (`--hero-orange`), #C2410C ×1 (the "Cooking" pill's text), rgba(242,107,29) ×1, **#0F1424 ×1** (the H1's ink, a second navy), #0F2440 ×1, rgba(15,36,64) ×4 (the tap circles, shadows) |
   | `landing-header.module.css` | #F26B1D ×1, rgba(242,107,29) ×1, #0F2440 ×1, rgba(15,36,64) ×1 |
   | `what-it-does.module.css` | #F26B1D ×1 (`--wid-orange`), **#C2410C ×1** (`--wid-orange-text`), rgba(242,107,29) ×1, #0F2440 ×1; `WhatItDoes.tsx` ten SVG strokes / fills (icons, the sketch's underline and arrow, the signal dot) |
   | `feature-strip.module.css`, `ordering.module.css` | #F26B1D ×1 each; #0F2440 ×2 / ×1 |
   | the new files | the tokens from the start |

   **Kept on purpose:**
   - the hero's "New" pill (#C2410C);
   - tints and lines that are washes, not the brand orange (#FFF1E6, #FFEDE0, #FFF4EC, #FFEFE3, #FDEBDD, #FFE9D9, #F7B58D, #F2C4A5, #EDE6DF);
   - the amber "Ordering paused" dot (#F59E0B) and the camera's yellow focus corners (#FACC15);
   - the chalkboard's brown frame (#8B5A2B);
   - near-black gray text (#111827, #1F2937) and the device bezels (#1C1F26);
   - the "Confirmed" pill's indigo (#4338CA).

   **Not touched:** the wordmark SVG's own #EF8B2C / #16314F (an asset), and the live landing's `--orange` / `--head`.
7. **Text sizes.** Every section title is 46 / 32px, every item title 22 / 18px, every eyebrow 13 / 12px orange (checked). The exceptions, as built:
   - the strip's short lines 17px (your call);
   - the hero's pills, note and trust strip 14px, and the drawings' scaled text;
   - the drop zone 15px;
   - What it does: the time slots 15px and the chat bubbles 17px;
   - Getting going's outlined numbers, 120 / 44px (decorative);
   - pricing:
     - the price figure 52 / 40px;
     - the cards' small print 16px on every width;
     - "per truck / month" 15px, the badge 13px, the footnote 14px, the bands 17 / 16px;
     - the sub-features 14px, the "soon" chips 12px;
   - the closing panel's trust items 16 / 13px and its question line 15 / 14px.

**The preview, in your order:** hero (+ strip), ordering, What it does, Getting going, the 60-second section, the testimonial (live, GB only), pricing, the closing panel, the footer (live).
- New by default.
- current / new / hidden for "How it works / Getting going", "Pricing" and "Final call to action / Closing panel".
- new / hidden for the strip and the ordering section.

**New English strings (all in copy files, English until the message files have them):**
- the strip: "Paid straight to you", "Card payments go to your own account", "Set up in minutes", "Snap your menu and start taking orders";
- from landing-ordering-1, still in use: "Phone, tablet, laptop or card machine", "Ordering pauses automatically", the list's label "What HatchGrab does";
- the closing panel: "Try it with your own menu", "See your menu working in under 60 seconds. No signup. No card.", "Got a question?", "Send us a message".

**Reused translated strings:** `landing.does.devicesTitle` / `offlineTitle`, `landing.steps.*`, `landing.pricing.*`, `landing.hero.cta`, `landing.trust.*`, the whole `pricing.*` card / bar / footnote / banner-title / currency / monthly-note set, and `planPrompt.features.*`.

## 2. Check results

`node scripts/landing-page-2-screens.cjs` → **77 passed, 0 failed** (Chromium and WebKit). Screenshots are in `docs/landing-page-2/`.

| Check | Result |
|---|---|
| Pages | `/dev/landing-preview` (default, `?pseudo=1`, `?country=us`, `fr`, `ae`): all 200 |
| Order | hero → feature strip → ordering → What it does → Getting going → the 60-second section → testimonial → pricing → closing |
| Backgrounds | GB: cream · cream · white · cream · navy · cream · white (testimonial) · cream · panel. US (no testimonial): the 60-second section cream, then pricing white |
| 1440 / 768 / 390 | no sideways scroll; the strip's four new headings (lines 17px, hidden on phones); the cards' padding 28 / 20px; Getting going navy, three steps in columns (stacked, number beside the text, on phones); pricing: 3 cards, "Most trucks", Pro navy and raised (≥ 1000px), "See every feature →" once outside the cards → `/features`, 3 "Try free", the two cards side by side (≥ 1000px); the closing panel's heading, orange "own menu", button, 3 trust items, `/contact` link, and the phone background the same as the desktop |
| One orange, one navy | **0** other orange / navy values in any new section (the hero's "New" pill excepted), at 1440 and 390, both engines |
| Type scale | section titles 46 / 32px, item titles 22 / 18px, eyebrows 13 / 12px in #F26B1D |
| Currency | uk £0 / £29 / £69 · us $0 / $29 / $69 · fr 0 € / 29 € / 69 € |
| "Try free" (pricing) | opens the demo pop-up, as the header's |
| RTL (`ae`), `?pseudo=1` | no sideways scroll; nothing outside the new sections (1440, 390) |
| LCP / CLS (Chromium) | **the hero's H1 is the LCP element**; **CLS 0** loading and scrolling the whole preview (1440, 390) |
| Live landing | `/uk` at 1440 and 390: **0 differing pixels** |

**Contrast (measured, orange #F26B1D text).** Every pair below fails its threshold (normal text needs 4.5:1, large text 3:1). New for the deferred list (item 78):
- **Pricing:** the eyebrow 2.91:1 (13px); "See every feature →" 2.91:1 (19px bold, needs 3); the bands' "→ Pay as you go / Pro / Unlimited" 3.05:1 (17px bold).
- **The closing panel:** "Send us a message" 3.05:1 (15px bold).
- **The hero:** its pills 2.75:1 (14px); the "New" box's 0 → 1 3.05:1 (15px); the tablet's "Cooking" pill 2.67:1 (10px, in the drawing).
- **The 60-second section:** "click to browse" 3.05:1 (15px bold); "Add" 3.05:1 (in the drawing).
- **What it does:** the selected slot 3.05:1 (15px); the sketch's dates 3.05:1 (14px).

Already listed: the eyebrows (2.91–3.05:1), What it does' orange heading words and link (2.91:1).

These pass:
- "own menu" and the ordering heading's "food trucks," (3.05:1, large);
- the hero's "food trucks." (3.05:1);
- "Getting going" on the navy (5.12:1).

**Re-run:**
- `landing-hero-4-screens` **63 / 0** (no change).
- `landing-capture-1-screens` **52 / 0** (no change).
- `landing-ordering-1-screens` **49 / 0**, with only the expectations this brief changed updated: the strip's four items, and "What it does" now after the ordering section.
- `landing-preview-1-screens` **44 / 0**, with the "all current" list (+ `strip:hidden,ordering:hidden`) and the toolbar test's moves (now twice up, past Getting going then the hidden "What it does") updated (your 2A).

**tsc and ESLint:** `npx tsc --noEmit` reports 0 errors. ESLint is clean on `components/public/landing/`, the two dev pages and the scripts.

**Files** (all untracked):
- **new:** `components/public/landing/landing-brand.css`, `GettingGoing.tsx`, `getting-going.module.css`, `LandingPricing.tsx`, `landing-pricing.module.css`, `ClosingPanel.tsx`, `closing.module.css`, `closing-copy.ts`, `dev-pseudo.ts`; `scripts/landing-page-2-screens.cjs`; `docs/landing-page-2/` and this report.
- **edited** (`components/public/landing/`):
  - `FeatureStrip.tsx`, `feature-strip-copy.ts`, `feature-strip.module.css`;
  - `WhatItDoes.tsx`, `what-it-does.module.css`;
  - `ChalkboardToMenu.tsx`, `chalkboard-to-menu.module.css`;
  - `HeroOrderDemo.tsx`, `hero.module.css`;
  - `LandingHeader.tsx`, `landing-header.module.css`;
  - `OrderingSection.tsx`, `ordering.module.css`;
  - `landing-sections.ts`, `landing-new-sections.tsx`.
- **also edited:** `app/(app)/dev/landing-preview/page.tsx` (`?pseudo=1`), `app/(app)/dev/hero-section/page.tsx` (the shared pseudo helper), `scripts/landing-ordering-1-screens.cjs`, `scripts/landing-preview-1-screens.cjs`.

Nothing was committed. No live component, pricing data or plan was touched.

## 3. Not done / open

- **Keep `LandingPricing.tsx` in step with `components/pricing/PricingSection.tsx`'s rules** until the live page uses one of them.
- **The contrast pairs above** are deferred to the Figma stage.
- **No real-iPhone or Figma pass.** No production build (not allowed).

## 4. Phone address to re-test

- **http://hatchgrab.192.168.50.104.nip.io:3000/dev/landing-preview**: the whole page in the new order. Try `?country=us` for $ and white pricing, and `?country=ae` for RTL.

## 5. Manual delta (not applied: the reference manual is not in this brief's file list)

> **Changelog (next free) — 9 December 2026 — THE NEW LANDING'S SECOND ROUND: GETTING GOING, PRICING AND THE CLOSING PANEL; ONE ORANGE AND ONE NAVY; THE PAGE ORDER (background work).**
> - landing-page-2:
>   - **the strip's items:** devices, no signal, "Paid straight to you", "Set up in minutes"; lines 17px;
>   - **compact feature cards** (28 / 20px padding);
>   - **Getting going:** a navy band from the live How-it-works keys;
>   - **pricing:** the design's cards from the live plan data ("Most trucks"; "See every feature →" under the row; the cheapest / switching cards; the banner's title only);
>   - **the closing panel:** "Try it with your own menu" → the demo pop-up; "Send us a message" → /contact.
> - **One orange and one navy:** the `hg-brand` tokens in `landing-brand.css` (#F26B1D / #0F2440, Dominic 9 Dec: 1A); the hero's "New" pill keeps #C2410C.
> - **Page order (Dominic):** hero + strip, ordering, What it does, Getting going, the 60-second section, testimonial, pricing, closing.
> - **Backgrounds alternate** cream / white; Getting going navy; pricing follows the testimonial.
> - Checks: `scripts/landing-page-2-screens.cjs` 77/0; hero-4, capture-1, ordering-1 and preview-1 (updated: all-current list + toolbar moves) pass; the live landing unchanged.
> - **Open item 78, add:** pricing's eyebrow, "See every feature →" and band plan names; "Send us a message"; the hero's pills, "New" count and "Cooking" pill; "click to browse" / "Add"; the selected slot and the sketch dates.
> - **Open item, new:** keep `LandingPricing.tsx` in step with `PricingSection.tsx`.
