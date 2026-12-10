# landing-page-3: the new testimonial (and your pricing and closing-panel changes)

9 December 2026 · branch batch-2 · **uncommitted** · background work only: the live landing page is unchanged (0 differing pixels, §2) · no deploy · no database access · your dev server was not restarted.

## Decisions for Dominic

1. **The live wording is kept where it differs from the brief** (the brief said to keep it and tell you):
   - the quote reads "…know exactly how many pizzas we have left to sell **—** and the time slots are fantastic for busy villages." The brief has a comma before "and";
   - the owners read "Nadia & Bogdan **—** owners". The brief has "Nadia & Bogdan, owners".

   The award words match ("Mobile Pizzeria of the Year", shown in capitals; "Regional winner"). All five come from the live keys (`landing.testimonial.*`).
2. **The layout follows your changes during the work, not the brief's first description:**
   - everything is **centred, with the logo above the text on every width** (the brief had the logo beside the text on desktop);
   - "Regional winner" sits **below** the pill;
   - the pill's text is the size of "Nadia & Bogdan — owners" (19px desktop, 16px phones);
   - the quote is **24px regular** (19px on phones). You asked for smaller than the first 30px semi-bold, then "slightly larger" than 22px, and not bold. It spans about 2.5 lines on a desktop (two full lines and a ~45% third, measured at 1440).
3. **The closing panel is now white** (your request), so outside GB, where there's no testimonial, the white pricing section sits next to it. In GB the order alternates: the cream 60-second section, the white testimonial, cream pricing, the white closing panel. Say if you'd like pricing cream everywhere instead (then, outside GB, it would sit next to the cream 60-second section).

## 0. Flags

- **Nothing arrived garbled, and the brief had no contradictions.** Your later messages replaced parts of it (Decisions 2–3).
- **The logo's size:**
  - the live landing renders it at **76.8 × 56px** at 1440, 768 and 390;
  - the new one is **88 × 64px** (+14.6% wide, +14.3% tall), inside the 15% limit at every width (checked).
- **The quote had picked up two live landing styles:**
  - `landing.css` italicises a blockquote, so the quote sets `font-style: normal`;
  - `landing.css` caps a blockquote at 46rem, so the quote lifts that cap to fill its column.
- **The testimonial is GB-only, as the live one** (`showTestimonial`). The RTL check needs it in Arabic, so `/dev/landing-preview` gained a dev-only `?testimonial=1` that shows it in any country (`?country=ae&testimonial=1`).
- **`landing-preview-1-screens.cjs` needed no change.** Its "all current" list already sets `testimonial:current`, which still means the live section. It passes **44 / 0**.

## 1. What changed

**The new testimonial** (new `TestimonialNew.tsx`, `testimonial.module.css`):
- A full-width **white** band between the cream 60-second section and pricing. Everything is centred:
  - the Pizzeria Gusto logo (`public/gusto-logo.png`, `next/image`, alt "Pizzeria Gusto", lazy, 88 × 64) directly on the white, with no card or border;
  - the orange pill "MOBILE PIZZERIA OF THE YEAR" (white bold capitals, 19 / 16px), with "Regional winner" (navy, bold) below it;
  - the quote (navy, 24 / 19px, regular, upright);
  - "Nadia & Bogdan — owners" (bold, navy) and "Pizzeria Gusto" (grey).
- No stat box, and no brown: only the one orange and navy (`landing-brand.css`; checked, none other in the section).
- **The preview row** "Testimonial (GB only)" now offers current / **new** (the default, "Testimonial (white band)") / hidden.

**Your pricing changes:**
- on phones, "Which plan is cheapest for me?" and "Switching from another platform?" are centred: titles, lines and the button (the bands keep amount-left / "→ plan"-right);
- the switching box is white with the same border as the "which plan" box, on every width (it was grey).

**Your closing-panel changes:**
- a white background (the design's cream-to-peach glow is gone), the same on phones;
- "First 3 months completely free, everything unlocked" is centred within its item.

**Your feature-strip and pricing changes (later in the session):**
- **The strip on phones** sits on the hero's cream (no white band, no borders), with headings in regular weight.
- **The strip's "No signal? Keep serving"** has no full stop. It is the translated key with its last full stop dropped, so every language keeps its own words. The What-it-does card of the same name keeps its full stop.
- **Pricing's fee sentences** ("0.99%* on online orders only. Walk-up orders are always free.", and the others) are in the brand orange on every card.

## 2. Check results

`node scripts/landing-page-3-screens.cjs` → **33 passed, 0 failed** (Chromium and WebKit). Screenshots are in `docs/landing-page-3/`.

| Check | Result |
|---|---|
| Pages | `/dev/landing-preview` (default, `?pseudo=1`, `?country=ae&testimonial=1`): all 200 |
| 1440 / 768 / 390 | the band white (`rgb(255, 255, 255)`), the sections either side cream; the logo 88 × 64 against the live 76.8 × 56 (+14.6%), centred above the text; no sideways scroll |
| Words | the live keys, exactly (award, "Regional winner", quote, owners, business) |
| Style | the pill white bold capitals at the owners' size, on `rgb(242, 107, 29)`; "Regional winner" below it, navy bold; the quote navy, weight 400, upright; no brown or other orange |
| RTL (`ae`, the dev switch) | right to left, the logo centred above the text; no sideways scroll; nothing outside (1440, 390) |
| `?pseudo=1` | no sideways scroll; nothing outside the section (1440, 390) |
| The logo lazy-loads | not requested at load; requested when the section comes near |
| CLS (Chromium) | **0** loading and scrolling the whole preview (1440, 390) |
| Live landing | `/uk` at 1440 and 390: **0 differing pixels** |

**Contrast:** the pill's white on #F26B1D measures **3.05:1**.
- At 19px bold (desktop) that is large text, which needs 3:1, so it **passes**.
- At 16px bold (phones) it needs 4.5:1, so it **fails**. Added to the deferred Figma-stage list.
- (The script's printed line says "needs 4.5" for the desktop size too. The 3:1 threshold above is the right one for 19px bold.)

**Re-run, after all the changes:**
- `landing-page-2-screens` **77 / 0**. Its background check now expects the closing panel white, and its strip check the heading without the full stop.
- `landing-ordering-1-screens` **49 / 0**. Its strip checks now expect the cream phone background with no borders, and the heading without the full stop.
- `landing-preview-1-screens` **44 / 0**.

**Contrast of the orange fee sentences:**
- on the white cards **3.05:1** at 16px, which fails (added to the deferred list);
- on the navy Pro card **5.12:1**, which passes.

**tsc and ESLint:** `npx tsc --noEmit` reports 0 errors. ESLint is clean on `components/public/landing/`, the preview page and the new script.

**Files** (all untracked):
- **new:** `components/public/landing/TestimonialNew.tsx`, `testimonial.module.css`; `scripts/landing-page-3-screens.cjs`; `docs/landing-page-3/` and this report.
- **edited:**
  - `components/public/landing/`: `landing-sections.ts` (the row's new variant), `landing-pricing.module.css`, `closing.module.css`, `FeatureStrip.tsx`, `feature-strip-copy.ts`, `feature-strip.module.css`;
  - `app/(app)/dev/landing-preview/page.tsx` (`?testimonial=1`);
  - `scripts/landing-page-2-screens.cjs` and `scripts/landing-ordering-1-screens.cjs` (the expectations above).

Nothing was committed.

## 3. Not done

- **The phone pill's contrast and the orange fee sentences on the white pricing cards** are deferred to the Figma stage.
- **No real-iPhone or Figma pass.** No production build (not allowed).

## 4. Phone address to re-test

- **http://hatchgrab.192.168.50.104.nip.io:3000/dev/landing-preview**: the testimonial after the 60-second section (GB). Add `?country=ae&testimonial=1` for RTL.

## 5. Manual delta (not applied: the reference manual is not in this brief's file list)

> **Changelog (next free) — 9 December 2026 — THE NEW TESTIMONIAL; PRICING AND THE CLOSING PANEL ADJUSTED (background work).**
> - landing-page-3, the testimonial (GB only):
>   - a white band, everything centred: the Gusto logo above (88 × 64, ≤ 15% over the live 76.8 × 56, lazy);
>   - the orange "MOBILE PIZZERIA OF THE YEAR" pill at the owners' size, with "Regional winner" below;
>   - the quote 24 / 19px regular (~2.5 lines), the owners and the business — the live keys exactly (their "—" kept);
>   - no stat box, no brown; the preview row current / new (default) / hidden;
>   - `/dev/landing-preview?testimonial=1` (dev) shows it in any country.
> - Pricing on phones: the two cards below the plans centred; the switching card white.
> - The closing panel: white; the free-months item centred.
> - The feature strip on phones: the hero's cream, headings regular weight; "No signal? Keep serving" without the full stop. Pricing's fee sentences in the brand orange.
> - Checks: `scripts/landing-page-3-screens.cjs` 33/0; landing-page-2 77/0, landing-ordering-1 49/0, landing-preview-1 44/0; the live landing unchanged.
> - Open item 78, add: the testimonial pill on phones (white on #F26B1D, 16px bold, 3.05:1); pricing's orange fee sentences on the white cards (16px, 3.05:1).
