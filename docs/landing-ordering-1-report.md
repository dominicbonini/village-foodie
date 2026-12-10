# landing-ordering-1: the feature strip and the ordering section below the hero, plus the landing-wide fixes asked for mid-task

9 December 2026 · branch batch-2 · **uncommitted** · background work only: the live landing page is unchanged (0 differing pixels, §3) · no deploy · no database access · your dev server was not restarted.

## Decisions for Dominic

1. **The photo is the one you chose, not the one described.**
   - The brief's photo (a pale green bus-style truck with a "Sammich" sign, an umbrella, a queue and trees) was not found. The suggested page (b2gdRynjL9Q) is a different truck ("Chinelos Birria Tacos"). Unsplash's searches for "sammich" return no photos, and no candidate's description matches. A deeper search through Unsplash's internal search API was blocked by the permission check.
   - I stopped and asked, and you sent **https://unsplash.com/photos/a-yellow-food-truck-with-menu-displayed-p3TGpk3rblg**: Ari Gardinier, "Free to use under the Unsplash License" (checked on its page; not Unsplash+), published 16 Nov 2025, Glen Echo Park, MD.
   - It is a portrait photo (1600 × 2400 at the fetched width). I cropped it to the section's 4 : 3.3 box, **1600 × 1320 from y 780**: the yellow "Sambal" truck and the "Cuddle Up" sign behind it.
   - **The alt text now says what it shows:** "A yellow food truck with its menu on display". The photo has no customers, so the brief's suggested "Customers queuing at a food truck" would be wrong.
2. **No design file for these two sections.** Nothing in `~/Downloads` covers them, so they are built from the brief's written description (sizes as tokens). The phone strip follows the brief's description of the phone design.
3. **The WhatsApp icon** is the speech-bubble-and-handset glyph the "What it does" cards already draw, not the official WhatsApp logo (its brand rules are a Figma-stage decision, as the brief says).
4. **The orange text fails contrast; deferred to the Figma stage** (§2, for manual item 78). Every orange-on-cream pair measures **2.91:1** (#F26B1D on #FFF9F3), below both 4.5:1 and the large-text 3:1. Since your mid-task changes that covers:
   - the eyebrows "ORDER AHEAD, COLLECT WITH EASE", "INSTANT 60-SECOND CONVERSION" and "WHAT IT DOES" (13px bold);
   - the orange heading words (46px);
   - the "Explore how online ordering works →" link (19px bold).

## 0. Flags

- **Nothing arrived garbled, and no two instructions conflicted.** The one stop was the photo (Decision 1).
- **Your mid-task requests went beyond this brief's file list, at your instruction:**
  - the type scale;
  - the swap of the two sections' words;
  - removing the capitals line;
  - orange eyebrows;
  - the chalkboard visual to the left;
  - the chalkboard paragraph's new wording.

  These touched `what-it-does*.ts(x)/.css`, `WhatItDoes.tsx`, `landing-new-sections.tsx`, `chalkboard-to-menu.module.css`, `chalkboard-copy.ts`, `hero.module.css` and `scripts/landing-capture-1-screens.cjs` (its layout expectations). All are listed in §1.
- **`scripts/landing-preview-1-screens.cjs` now fails 4 checks (fidelity, both engines, 1440 and 390), because of the new rows.**
  - Its "all current" address lists the sections it knows; the two new rows aren't in it, so they show by default and the page is taller than `/uk`.
  - The fix is one line, adding `strip:hidden,ordering:hidden` to its `ALL_CURRENT`.
  - That script is outside this brief's file list, so I left it. Every other check in it passes, and the live `/uk` itself is unchanged (checked pixel for pixel).
- **"The photo lazy-loads."** The `<img>` is `loading="lazy"`, not preloaded, not high priority, and sized. On these pages the section sits within the browser's own lazy-load distance (Chromium ~1250–2500px), so the browser fetches it at load. That is correct behaviour for `loading="lazy"`. The check records when it is fetched rather than judging it.
- **The link** goes to the country's `/features` page (`ctx.visitor.paths.features`). The live site has no online-ordering page or section; `/features` is the plan-comparison table.

## 1. What changed

**A — the four-icon feature strip** (new: `FeatureStrip.tsx`, `feature-strip.module.css`, `feature-strip-copy.ts`):
- Directly below the hero's devices. Four items, each an orange circle (64px desktop / 54px phones) with a white icon, a heading and a short line:
  - Works on any device — "Phone, tablet, laptop or card machine" (a phone with an outgoing arrow);
  - Automate your social media — "Ready to post, every week or day" (share);
  - WhatsApp auto-replies — "Answers while you're on the road" (the existing glyph);
  - No signal? Keep serving. — "Ordering pauses automatically" (wi-fi with a slash).
- **Desktop:** one row of four. **Phones (below 760px, the hero's breakpoint):** a 2 × 2 grid, icon and heading only, on a white band with a 1px top and bottom border.
- **Reused translated strings:** three headings are the live landing's translated tile titles (`landing.does.devicesTitle`, `does.whatsappTitle`, `does.offlineTitle`).
  - The WhatsApp heading follows `WHATSAPP_LIVE`, as the live page does ("… Coming soon" if it is ever switched off; today it is on).
  - The social heading and the four lines are new English strings in the copy file.

**B — the ordering section** (new: `OrderingSection.tsx`, `ordering.module.css`, `ordering-copy.ts`, `ordering-photo.ts`, `accent-text.tsx`; the image `public/landing/ordering/ordering-food-truck.jpg`):
- **Layout:** desktop two columns, the text at the start and the photo at the end (16px radius, 4 : 3.3). Phones: the text, then the photo full width.
- **The photo:** `next/image`, lazy, 1600 × 1320, credits in `ORDERING_PHOTO` (not shown on the page).
- **After your swap (below)** it reads: the eyebrow "ORDER AHEAD, COLLECT WITH EASE", then "Built for **food trucks,** not restaurants." (orange words), then the "Most ordering systems assume…" paragraph.

**Your changes mid-task (9 Dec):**
1. **One type scale for every new section.** The hero's H1 (80px) stays the page's only display size. Everything else (desktop / phones):
   - **section title** 46 / 32px;
   - **item title** 22 / 18px (card titles, the strip's headings);
   - **body** 19 / 16px (paragraphs, links, the hero's subtitle);
   - **eyebrow** 13 / 12px, letter-spaced, in capitals.

   What came down:
   - What it does: the heading 80 → 46, the subtitle 22 → 19, the card titles 30 → 22, the card text 20 → 19, the eyebrow 18 → 13 (now in capitals);
   - the ordering heading 60 → 46;
   - the chalkboard section's paragraph 18 → 19;
   - the strip's headings 30 → 22 and its lines 17 → 19;
   - the hero's subtitle 21 → 19.

   The live page's "current" sections (How it works, Pricing, …) are the live landing's own styles and were not touched.
2. **The words swapped:**
   - "What it does" now reads "Make **ordering** simple for your **customers.**", "Give customers the freedom…" and the "Explore how online ordering works →" link (→ the country's `/features`).
   - The ordering section reads "Built for **food trucks,** not restaurants." and "Most ordering systems…".
   - The orange words travelled with their text; the eyebrows, layouts and photo stayed.
   - Both headings are now lists of parts with an orange flag (`accent-text.tsx`), so `?pseudo=1` keeps working.
3. **"BUILT FOR FOOD TRUCKS, NOT RESTAURANTS" removed.**
4. **"INSTANT 60-SECOND CONVERSION" and "WHAT IT DOES" are now the brand orange** (#F26B1D; both were #C2410C), the same as the ordering eyebrow.
5. **The chalkboard section on desktop: the board-and-phone visual is now on the text's LEFT** (the start side; RTL mirrors it to the right). Phones keep text, button, then the visual.
6. **The chalkboard paragraph** now reads "Don't type dishes one by one. Drop a photo of your menu right here."

**Wiring:**
- `landing-sections.ts`: two new rows, "Feature strip (four icons)" and "Make ordering simple", directly after the hero and shown by default (new / hidden, since the live landing has neither).
- `WhatItDoesNew` passes the `/features` link.
- `/dev/hero-section` shows both sections below the hero (with `?pseudo=1`). `/dev/landing-preview` needed no edit.

## 2. Check results

`node scripts/landing-ordering-1-screens.cjs` → **49 passed, 0 failed** (Chromium and WebKit). Screenshots are in `docs/landing-ordering-1/`.

| Check | Result |
|---|---|
| Pages | `/dev/hero-section` (also `?country=ae`, `?pseudo=1`), `/dev/landing-preview`: all 200; the strip's words and the ordering section's words in the HTML; no capitals line; "What it does" reads "Make ordering simple…", "Give customers…" and the `/features` link |
| Order (preview) | hero → feature strip → ordering → chalkboard |
| 1440 / 768 | the strip one row of four with lines, 64px circles; ordering: text at the start, the photo at the end, 4 : 3.3, 16px radius |
| 390 | the strip 2 × 2, headings only, a white band with 1px top and bottom borders, 54px circles; ordering: text, then the photo full width |
| RTL (`ae`) | the strip's first item on the right; the photo at the start (left); no sideways scroll; nothing outside the sections |
| `?pseudo=1` | no sideways scroll; nothing outside the sections (1440, 390) |
| LCP / CLS (Chromium) | **the hero's H1 is the LCP element**; **CLS 0** loading and scrolling through both sections (`/dev/hero-section` and the preview, 1440 and 390) |
| The photo | `loading="lazy"`, not preloaded, auto priority, 1600 × 1320, alt set (fetched at load, within the browser's lazy distance, §0) |
| Live landing | `/uk` at 1440 and 390: **0 differing pixels** |

**Contrast (measured, orange #F26B1D on cream #FFF9F3):** every pair is **2.91:1** and fails.
- The ordering eyebrow (13px bold, needs 4.5).
- The ordering heading's orange words (46px, needs 3).
- What it does: its eyebrow (13px, needs 4.5), its orange heading words (46px, needs 3) and its link (19px bold, large, needs 3).
- The chalkboard eyebrow (13px, the same colours) fails in the same way.

**Re-run after all of the above:**
- `landing-hero-4-screens` **63 / 0**
- `landing-capture-1-screens` **52 / 0** (layout expectations updated for the visual-on-the-left change)
- `what-it-does-1-screens` **61 / 0**
- `landing-sections-polish-1` **46 / 0**
- `landing-sections-polish-2` **32 / 0**
- `landing-preview-1-screens` **40 / 4**: the "all current" list, §0

**tsc and ESLint:** `npx tsc --noEmit` reports 0 errors. ESLint is clean on `components/public/landing/`, the dev pages and the scripts. Its one warning is in the unrelated `app/(app)/dev/ticket-preview/page.tsx`, which already had it.

**Files** (all untracked):
- **new:** `components/public/landing/FeatureStrip.tsx`, `feature-strip.module.css`, `feature-strip-copy.ts`, `OrderingSection.tsx`, `ordering.module.css`, `ordering-copy.ts`, `ordering-photo.ts`, `accent-text.tsx`; `public/landing/ordering/ordering-food-truck.jpg`; `scripts/landing-ordering-1-screens.cjs`; `docs/landing-ordering-1/` and this report.
- **edited:** `landing-sections.ts`, `landing-new-sections.tsx`, `WhatItDoes.tsx`, `what-it-does-copy.ts`, `what-it-does.module.css`, `chalkboard-to-menu.module.css`, `chalkboard-copy.ts`, `hero.module.css`; `app/(app)/dev/hero-section/page.tsx`; `scripts/landing-capture-1-screens.cjs`.

Nothing was committed.

## 3. Not done

- **`landing-preview-1-screens.cjs`'s one-line "all current" update** (§0). Say if you want me to make it.
- **The orange contrast** is deferred to the Figma stage.
- **No real-iPhone or Figma pass.** No production build (not allowed).

## 4. Phone address to re-test

- **http://hatchgrab.192.168.50.104.nip.io:3000/dev/landing-preview**: the hero, then the 2 × 2 strip, the ordering section with the photo, the chalkboard and "What it does".

## 5. Manual delta (not applied: the reference manual is not in this brief's file list)

> **Changelog (next free) — 9 December 2026 — THE FEATURE STRIP AND THE ORDERING SECTION BELOW THE HERO; ONE TYPE SCALE FOR THE NEW SECTIONS (background work).**
> - landing-ordering-1:
>   - **the feature strip:** four orange-circle icons (row of four; 2 × 2 headings-only white band on phones), three headings from the translated tile titles;
>   - **the ordering section:** text + a photo (Ari Gardinier, Unsplash License, cropped 1600 × 1320; Dominic's choice after the described "Sammich" photo could not be found).
> - Dominic, mid-task:
>   - the words of the ordering section and "What it does" swapped (What it does: "Make ordering simple for your customers." + the "Explore how online ordering works →" link to /features; ordering: "Built for food trucks, not restaurants."); the capitals line removed;
>   - every eyebrow #F26B1D;
>   - the chalkboard visual to the left of its text;
>   - the chalkboard paragraph "Don't type dishes one by one. Drop a photo of your menu right here.".
> - **Standing rule — the landing type scale:** the hero H1 is the only display size; section title 46 / 32, item title 22 / 18, body 19 / 16, eyebrow 13 / 12 (capitals, 0.12em).
> - Checks: `scripts/landing-ordering-1-screens.cjs` 49/0; hero-4, capture-1, what-it-does-1 and polish-1/2 pass; landing-preview-1 needs `strip:hidden,ordering:hidden` in its all-current list.
> - **Open item 78 (contrast deferred to the Figma), add:** orange #F26B1D on cream, 2.91:1 — the three eyebrows (13px), the orange heading words (46px) and the "Explore…" link (19px bold).
