# landing-page-8: "And there's more" refined, no hyphenation, arrows in right-to-left, the drop bar a pill (and your later notes)

9 December 2026 · branch batch-2 · **uncommitted** · background work only: the live landing is unchanged (0 differing pixels, §3) · no deploy · no database access · your dev server was not restarted · nothing translated.

## Decisions for Dominic

1. **On phones the cards are about 118px tall, not "under ~110px".** The brief fixes the width (~250px), padding (14px), tile (34px) and text sizes (14.5 / 12.5px). With those, the "Private events & custom pricing" card needs a 2-line title and a 3-line text, and every card takes the height of the tallest. I tried widths from 250 to 270px and tighter line spacing; 118px is the lowest that still reads well. As built, the line spacing is title 1.25 and text 1.35, with a 10px gap between the tile and the words.
   - 1A: keep ~118px (as built);
   - 1B: shorten that card's line, e.g. "Festival prices and private ordering links." Two lines bring every card to about 100px;
   - 1C: let each card on phones be its own height (most would be about 85px).
2. **"Dots and arrows like before".** I read this as: put the position dots back exactly as in landing-page-7, and keep "Explore all features →" with its arrow under them. "Swipe for more" is gone. If you meant previous / next arrow buttons beside the row, say so; there were none before.
3. **"Send us a message" already uses the footer's Contact address**, `/contact?topic=General%20Enquiry`. I compared the two in the page on all three addresses.
   - The Village Foodie page appears because of the address you open it on: `/contact` picks its brand by the host. On `localhost:3000` it shows Village Foodie. On `hatchgrab.localhost:3000`, the phone address and hatchgrab.com it shows "Support | HatchGrab".
   - The footer's own Contact link does the same on `localhost:3000`.
   - So I changed nothing.
   - 3A: leave it, and preview on **http://hatchgrab.localhost:3000/dev/landing-preview** (recommended);
   - 3B: always link to `https://www.hatchgrab.com/contact?topic=General%20Enquiry`. Every dev and preview click would then leave for the live site.

## 0. Flags

- **Nothing arrived garbled.**
- **One contradiction, resolved by your answer:** arrow mirroring needed What it does' file, which wasn't in the file list. You answered 8A.
- **Your notes during the work changed the brief:**
  - **No "Swipe for more"; the dots are back.** The brief's checks said "no dots"; the script now checks that the 8 dots are there.
  - **"Schedule imported for you" → "Automatic schedule imports"** (the line stays "We copy your dates from your website automatically. You just confirm.").
  - **"ORDER AHEAD, COLLECT WITH EASE" removed.** That is the ordering section's eyebrow; its heading now starts the section.
  - **"Explore how online ordering works →" removed** from What it does. The arrow mirroring I had just added to it went too.
  - **Pricing:** the "first 3 months free" box is now a plain line under the heading, styled like the other sections' lines (19 / 16px, grey, centred).
  - **Pricing, desktop:** the words in "Which plan is cheapest for me?" and "Switching from another platform?" are centred, as on phones. The price bands keep the amount at the start and the plan at the end.
- **Files edited beyond the brief's list, each at your request:**
  - `WhatItDoes.tsx` and `what-it-does-copy.ts` (8A, then the link removed);
  - `OrderingSection.tsx`, `ordering-copy.ts` and `ordering.module.css` (the eyebrow);
  - `LandingPricing.tsx` and `landing-pricing.module.css` (the plain line, the centred boxes).
- **Older scripts these changes break, outside this brief's file list, not edited or re-run:**
  - `scripts/landing-ordering-1-screens.cjs` expects "ORDER AHEAD, COLLECT WITH EASE" and the "Explore how online ordering works →" link, so those two checks will now fail by design.
  - `scripts/landing-page-2-screens.cjs` does not check the removed parts.
- **No hyphenation is done with `!important` in the shared `landing-brand.css`.** The sections' own stylesheets set hyphens and word breaking with two-class rules, so only `!important` beats them without editing each section. The rule reaches:
  - everything with `hg-brand`: every new section, the new header and the upload pop-up;
  - the new footer, through its `data-new-footer` marker.

  Nothing on the live landing carries either marker.
- **My split-word checker had a false alarm.** In right-to-left, "Reading your menu…" (one line, `nowrap`) draws its "…" in a fallback font whose box sits 4px higher. The checker read that as a second line. It now counts a second line only when the boxes don't overlap vertically.

## 1. What changed

### 1.1 And there's more (`MoreBuiltIn.tsx`, `more-built-in.module.css`, `more-built-in-copy.ts`, `MoreBuiltInDots.tsx`)

- **Heading** "And there's **more**." ("more" orange, the rest navy). **Line** "Everything else a busy truck needs, in one place."
- **Schedule card:** "Automatic schedule imports" / "We copy your dates from your website automatically. You just confirm."
- **Phones (< 760px):** one sideways row of compact cards.
  - **Cards:** 250px wide with 10px gaps; cream, 14px corners, 14px padding.
  - **Inside a card:** the 34px orange tile at the start, with the title (14.5px bold navy) and its line (12.5px grey) beside it. All cards are one height (~118px, Decision 1).
  - **Scrolling:** it snaps to each card. A 20px start padding lines the first card up with the heading, and 40px of space after the last card keeps it clear of the fade. No scrollbar.
  - **Fade:** a soft 36px white fade on the trailing edge, decorative (`pointer-events: none`). It is on the left in right-to-left.
  - **Under the row:** the 8 position dots (decorative, hidden from screen readers), then "Explore all features →".
  - **Keyboard and screen readers:** the row is one Tab stop and the arrow keys move it card by card (7 presses to the last). Screen readers hear a list of eight, in order.
  - **Right-to-left:** the row scrolls leftwards, and the fade and the arrow are mirrored.
- **Desktop (4 × 2) and 760–1023px (2 columns):** unchanged apart from the words.

### 1.2 No hyphenation (`landing-brand.css`)

- **The rule:** `hyphens: none` and `overflow-wrap` / `word-break: normal` across the new landing, so a word that doesn't fit moves whole to the next line.
- **Before:** "cus-tom" split at 320 and 390px.
- **Now:** no word is split at 320, 390, 768 or 1440. That holds in English, right-to-left and `?pseudo=1`, in both engines, including the opened upload pop-up. I spot-checked 900, 1024, 1100 and 1280 as well. Nothing overflows.
- **Titles that now wrap onto more lines than before:** none. Compared with the baseline measured before the change (`docs/landing-page-8/baseline-before.json`), no title gained a line. "Automatic schedule imports" is a new title; it takes 2 lines on phones.
- **Titles on two or more lines** (English, Chromium):

| Width | Titles on 2+ lines |
|---|---|
| 320 | Hero H1 (3) · feature strip: all four (2) · "Built for food trucks, not restaurants." (3) · What it does: heading (3), "Customers choose collection times", "Set your kitchen capacity", "Automate your Facebook & Instagram posts" (3), "WhatsApp auto-replies", "No signal? Keep serving." · And there's more: "Private events & custom pricing", "Automatic schedule imports" · Getting going heading (4) · "See your menu live…" (3) · pricing heading (3) · "Try it with your own menu" |
| 390 | Hero H1 (3) · "No signal? Keep serving" · ordering heading · What it does: heading, "Customers choose collection times", "Automate your Facebook & Instagram posts" · "Private events & custom pricing", "Automatic schedule imports" · Getting going heading (3) · "See your menu live…" (3) · pricing heading · "Try it with your own menu" |
| 768 | Hero H1 · feature strip: all four · ordering heading (3) · What it does: heading, "Customers choose collection times", "Set your kitchen capacity" · Getting going heading · "See your menu live…" · pricing heading |
| 1440 | Hero H1 · ordering heading · "Automate your Facebook & Instagram posts" · Getting going heading · "See your menu live…" (3) |

### 1.3 Arrows in right-to-left: every place checked

| Place | Arrow | What happened |
|---|---|---|
| And there's more: "Explore all features →" | English copy | **changed:** drawn as "←" on right-to-left pages (`arrowFor`, `MoreBuiltIn.tsx`) |
| What it does: "Explore how online ordering works →" | English copy | **changed to "←", then the link was removed** (your note) |
| "Swipe for more →" | English copy | built with a mirrored arrow, then **removed** (your note) |
| "Upload my menu →" (hero, closing panel) | translated key `landing.hero.cta` | already "←" in Arabic, Hebrew and Urdu; no change |
| Pop-up "Build my demo →" / "← Upload another photo" | `demoUpload.build` / `uploadAnother` | already mirrored by the translations; no change |
| Pricing "See every feature →" and the bands' "→ plan" | `pricing.card.seeEvery`, `pricing.bar.*` | already "←" in the translations; the band keeps a right-to-left line whole; no change |

### 1.4 The drop bar (`chalkboard-to-menu.module.css`)

- **Shape:** a pill, with a corner radius of 38px, half its 76px height, matching the Choose Photo pill inside it.
- **Start padding:** 20 → 28px; the camera now sits 29px from the edge.
- Nothing else changed.

### 1.5 Your later notes

- **Ordering:** the eyebrow is removed. The heading's top margin is now 0, so the section's spacing above it is unchanged.
- **What it does:** the link is removed. The `href` prop is kept, unused, so callers need not change.
- **Pricing:**
  - the free-months line is now `<p class=lede>`: 19px (16px on phones), regular, grey, centred, with no box;
  - the two cards' words are centred at every width.

### 1.6 Words

- **Changed English in `more-built-in-copy.ts`:** the heading ending "." in place of " built in.", the line, the schedule card's title and line.
- **Removed:** "ORDER AHEAD, COLLECT WITH EASE" and "Explore how online ordering works →".
- **Hard-coded strings still to translate:** about **123** (landing-page-7's ~125, minus the 2 removed), in all 96 non-English locales.
- **The language audit list** is unchanged: no new keys.

## 2. Files

**Edited:**
- `components/public/landing/`:
  - `MoreBuiltIn.tsx`, `more-built-in.module.css`, `more-built-in-copy.ts`;
  - `MoreBuiltInDots.tsx`: deleted with the brief's "remove the dots", then restored at your request, the same as landing-page-7;
  - `landing-brand.css`, `chalkboard-to-menu.module.css`;
  - `WhatItDoes.tsx`, `what-it-does-copy.ts`;
  - `OrderingSection.tsx`, `ordering-copy.ts`, `ordering.module.css`;
  - `LandingPricing.tsx`, `landing-pricing.module.css`.
- `scripts/landing-page-7-screens.cjs` and `scripts/landing-capture-1-screens.cjs`: only the expectations this brief changed (the heading, line and schedule words; the phone cards 250px / 10px gaps; the drop bar's 38px radius).

**New:**
- `scripts/landing-page-8-screens.cjs`;
- `docs/landing-page-8/`: `baseline-before.json`, `checks.json` and the screenshots.

## 3. Checks

**`scripts/landing-page-8-screens.cjs`: 74 passed, 0 failed** (Chromium and WebKit):

- **Server HTML:** the new heading, line and schedule card; nothing old; the ordering eyebrow and What it does' link gone; pricing's line plain, with no box; "Send us a message" uses the footer's Contact address. In right-to-left, the English link ends in "←".
- **1440 / 900 / 768:** 4 / 2 / 2 columns, 18px gaps, the landing-page-7 card sizes, no dots.
- **390, 320, right-to-left 390, `?pseudo=1` 390:**
  - compact cards 250px / 10px / 14px corners / 14px padding, cream;
  - the 34px tile at the start beside the title (14.5px bold navy, line 12.5px);
  - all 117.88px high;
  - the first card lined up with the heading, and the second partly visible (280–530px of a 390px screen; on the left in right-to-left);
  - the fade 36px, white, `pointer-events: none`, on the trailing side;
  - 8 dots, no "Swipe for more", the link under them;
  - no page sideways scroll;
  - scrolling and the keyboard both reach the last card.
- **No word split** in any new area or the opened pop-up, at 320 / 390 / 768 / 1440, in English, right-to-left and pseudo. Hyphens are "none" everywhere; nothing sticks out.
- **Pricing at 1440 / 1024 / 390:** the line plain (19 / 16px, regular, no background or border), centred; the two boxes' words centred, 0px off.
- **The drop bar at 1440 / 1024:** radius 38px = half of 76px; start padding 28px.
- **CLS 0.0000** at 1440, 900, 768, 390 and 320.
- **The live landing** at 1440 and 390: the same size and **0 differing pixels**.

**Re-runs:** `landing-page-7-screens.cjs` **69/0** · `landing-capture-1-screens.cjs` **52/0** (its live-landing pixel check 0 too).

## 4. Not done

- **No translation.**
- **No real-phone swipe test.** To try it: **http://hatchgrab.192.168.50.104.nip.io:3000/dev/landing-preview**. That address also shows the HatchGrab contact page (Decision 3).
- **`landing-ordering-1-screens.cjs` not updated** (outside the file list; §0).
- **No reference-manual update.**
