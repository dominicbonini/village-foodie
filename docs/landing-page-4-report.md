# landing-page-4: the new landing's footer, the landing-orange logo, the header's centred links (and your other changes)

9 December 2026 · branch batch-2 · **uncommitted** · background work only: the live site, the live footer, the apps and every other page are unchanged (0 differing pixels, §2) · no deploy · no database access · your dev server was not restarted.

## Decisions for Dominic

Nothing open.

**Your messages during the work replaced two of the brief's details:**
- **The phone footer's badges** sit side by side **in the centre, 12px apart.** The brief had them splitting the width in equal halves, which left a big gap between them.
- **The phone footer's wordmark** is a little larger, **32px tall** (the live phone's is 28px).

## 0. Flags

- **Nothing arrived garbled, and the brief had no contradictions.**
- **The badges keep the vendors' artwork untouched** (§88.7): the same files and component (`StoreBadges`), 40px tall at each file's own proportions. Apple's clear space (a quarter of 40px = 10px) is met by the 12px gap.
- **For the check, a badge's ratio is compared with its width × height attributes** (what `StoreBadges` reserves). WebKit reports an SVG's natural size slightly differently from Chromium.
- **Desktop is the live footer, exactly.** The new footer keeps the live markup, classes, keys, links, store badges, country selector and the empty id slots. Compared pixel for pixel with the live footer in the preview, it matches everywhere but the wordmark's orange: **0 differing pixels** outside the wordmark at 1440 and 768, both engines.
- **The phone layout starts at 760px,** as the brief says. The live footer's own phone layout starts at 720px, so the new footer's stylesheet repeats every rule it needs for 721–759px.
- **The live footer (`components/landing/LandingFooter.tsx`), the frame (`MarketingFrame.tsx`) and the original wordmarks are unchanged** (git diff against HEAD, and the logo files' checksums).

## 1. What changed

1. **The logo in the landing's orange** (new files; the originals untouched):
   - `public/logos/hatchgrab-wordmark-landing.svg`: the wordmark with #EF8B2C → **#F26B1D**, the navy #16314F unchanged;
   - `public/logos/hatchgrab-wordmark-landing-white.svg`: the white version (white + **#F26B1D**) for the dark footer;
   - both are the original artwork with only the orange changed (checked);
   - used **only** in the new header, the hero's tablet drawing and the new footer. The favicon, app icons, `public/logos/hatchgrab-wordmark.svg` and every other page are as they were (their checksums are in the check).
2. **The new footer** (`components/public/landing/LandingFooter.tsx` + `footer.module.css`): a copy of the live footer, which is not edited.
   - **Desktop:** looks exactly like the live one, with the orange wordmark.
   - **Phones (below 760px):**
     - the wordmark centred, 32px tall;
     - the App Store and Google Play badges side by side in the centre, 12px apart, 40px tall, never stretched;
     - the three columns across the full width: **Product at the start, Company centred, Legal at the end**, with the text aligned to match;
     - the bottom line and the country pill centred;
     - RTL mirrors the columns (Product at the right edge, Legal at the left).
3. **The preview's "Footer" row:** current / **new** (the default, "Footer (phone layout)") / hidden. "Current" is the frame's live footer; "new" and "hidden" hide it. `landing-preview-1`'s "all current" list gained `footer:current`.
4. **The header's Features · Pricing · Help, centred** (your note). The header was a flex row with the links pushed 96px from the logo, so they sat off the page's centre: the logo (168px) and the buttons (~210px) differ in width.
   - It is now three columns, the logo / the links / the buttons, with **equal outer columns**, so the links are centred on the page at every desktop width. Measured: 720 of 720 at 1440, 512 of 512 at 1024.
   - Phones are unchanged (logo and buttons at the two ends, no links).

**Your other changes:**
- **The testimonial:** "Pizzeria Gusto" on its own line **under** "Nadia & Bogdan — owners".
- **The feature strip:** **"No signal? Keep serving" is now the last item** (devices, payments, set-up, no signal). On phones its two-line heading sits on the bottom row, and the rows are a little closer (22 → 18px).

## 2. Check results

`node scripts/landing-page-4-screens.cjs` → **42 passed, 0 failed** (Chromium and WebKit). Screenshots are in `docs/landing-page-4/`.

| Check | Result |
|---|---|
| The original logo files | the six `hatchgrab-wordmark*` / `hatchgrab-logo*` files' SHA-256 unchanged |
| The new files | fills #16314F + #F26B1D, and #F26B1D + #FFFFFF; the same artwork otherwise |
| git | `components/landing/LandingFooter.tsx`, `MarketingFrame.tsx` and the original wordmarks unchanged against HEAD |
| Where the new logo is used | the new header, the hero's tablet and the new footer (server HTML) |
| Pages | `/dev/landing-preview` (default, `?country=ae`, `?pseudo=1`, `?s=footer:current`): all 200 |
| 1440 / 768 | the new footer shown, the live one hidden; **0 differing pixels against the live footer outside the wordmark**; the header's links centred (within 1px); no sideways scroll |
| 390 | the wordmark centred, 32px; the badges side by side in the centre (0px off), 12px apart, 40px tall at their own ratio; Product at the content's start (0px), **Company's centre 0px from the page centre**, **Legal's right edge 0px from the content edge**; the bottom line and the pill centred |
| RTL (`ae`) | the columns mirror at 390 (Product at the right edge, Legal at the left, Company centred); no sideways scroll; nothing outside the footer (390, 1440) |
| `?pseudo=1` | no sideways scroll; nothing outside the footer (390, 1440) |
| CLS (Chromium) | **0** loading and scrolling the preview (1440, 390) |
| Live landing | `/uk` at 1440 and 390, **its footer included: 0 differing pixels** |

**Re-run:**
- `landing-page-2-screens` **77 / 0** (its strip check now expects "No signal" last);
- `landing-page-3-screens` **33 / 0** (it now also checks "Pizzeria Gusto" under the owners);
- `landing-preview-1-screens` **44 / 0** (with `footer:current` in its "all current" list).

**tsc and ESLint:** `npx tsc --noEmit` reports 0 errors. ESLint is clean on `components/public/landing/`, the preview page and the scripts.

**Files** (all untracked):
- **new:** `public/logos/hatchgrab-wordmark-landing.svg`, `public/logos/hatchgrab-wordmark-landing-white.svg`; `components/public/landing/LandingFooter.tsx`, `footer.module.css`; `scripts/landing-page-4-screens.cjs`; `docs/landing-page-4/` and this report.
- **edited:**
  - `components/public/landing/`: `landing-header.module.css`, `LandingHeader.tsx`, `HeroOrderDemo.tsx` (the logo), `landing-sections.ts` (the footer row), `testimonial.module.css`, `feature-strip-copy.ts`, `FeatureStrip.tsx`, `feature-strip.module.css`;
  - `app/(app)/dev/landing-preview/page.tsx` (hides the live footer for new / hidden);
  - `scripts/landing-preview-1-screens.cjs` (its new-row list), `scripts/landing-page-2-screens.cjs`, `scripts/landing-page-3-screens.cjs` (the expectations above).

Nothing was committed.

## 3. Not done

- **No real-iPhone or Figma pass.** No production build (not allowed).

## 4. Phone address to re-test

- **http://hatchgrab.192.168.50.104.nip.io:3000/dev/landing-preview**: the footer at the bottom. Add `?country=ae` for RTL.

## 5. Manual delta (not applied: the reference manual is not in this brief's file list)

> **Changelog (next free) — 9 December 2026 — THE NEW LANDING'S FOOTER; THE WORDMARK IN THE LANDING'S ORANGE; THE HEADER'S LINKS CENTRED (background work).**
> - landing-page-4: `public/logos/hatchgrab-wordmark-landing[-white].svg` (#F26B1D; the originals untouched), used only by the new header, the hero's tablet and the new footer.
> - **The new footer** (`components/public/landing/LandingFooter.tsx`): the live footer's copy. Desktop identical but the logo; phones (< 760px):
>   - the logo centred (32px);
>   - the badges side by side in the centre, 12px apart;
>   - Product / Company / Legal at the start / centre / end;
>   - the base and the pill centred.
> - The preview's footer row: current / new / hidden.
> - **The header:** three columns with equal outer columns, so the links sit at the page's centre.
> - **The testimonial:** "Pizzeria Gusto" under the owners. **The feature strip:** "No signal" last, rows 18px apart on phones.
> - Checks: `scripts/landing-page-4-screens.cjs` 42/0; landing-page-2 77/0, landing-page-3 33/0, landing-preview-1 44/0; the live landing and footer unchanged.
