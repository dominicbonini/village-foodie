# landing-page-11 — report

**Date:** 10 December 2026 · **Branch:** batch-2 · **State:** uncommitted, not deployed. Background work only: the live landing is pixel-identical (§5), and no live message key changed.

## 1. Summary

**Done:**
- the card rename;
- the new landing's backgrounds;
- the new eyebrow "MADE FOR LIFE ON THE ROAD";
- your five mid-task notes:
  - the gap above "Try it with your own menu", halved;
  - the gap above What it does, halved;
  - More now cream, with white cards;
  - the gap above the ordering eyebrow, reduced;
  - the gap above More's eyebrow, reduced;
- your follow-ups:
  - the "Stock control" card in More has the same creamy top-left glow as "Set your kitchen capacity", and "Certificates & reminders" has it from the bottom-right (§2.5);
  - the feature strip's four headings on phones are no longer bold and are a little smaller, and "No signal? Keep serving" fits on one line (§2.6);
  - the new footer is now the same navy as Getting going (§2.7).

**Checks:** `scripts/landing-page-11-screens.cjs` passes **182 of 182** (run 6, after the follow-ups: the two glows, the strip and the footer; run 3 after your restart was 150 of 150), including the German, French and Arabic words at 320, 390 and 1440.
- The run before the restart passed 132 of 132. Its 18 de / fr / ar word checks were reported as "restart the dev server": the server was still serving the words it had cached before this round.

## 0. Flags

- **Nothing arrived garbled, and no two instructions contradict each other.**
- **Your mid-task notes replaced parts of the brief:**
  - **"Everything else you need":** the brief kept it as a white band; your note made it cream with white cards. So the only white section left is the testimonial.
  - **The gaps:** the brief didn't mention them. They are your four notes, measured and applied as in §2.3.
- **"Schedule imported for you" → "Automatic schedule import":**
  - The key is `landingNew.more.importsTitle`. Only the new landing reads it, so its value changed in place.
  - The rule "add a new key rather than change one the live site uses" applies to live keys, and no live key changed (checked by fingerprint, §4).
- **How it was translated:**
  - landing-i18n-1 had already translated the earlier title "Automatic schedule imports" into every language.
  - Those translations are noun phrases that read the same in the singular ("Automatischer Terminimport", "Import automatique du planning", "استيراد تلقائي لجدول المواقع", …).
  - So each language got that earlier, already-checked wording back, from landing-i18n-2's saved copies.
- **The eyebrow's translations avoid repeating the heading's verb.**
  - In almost every language, the heading underneath starts with "Made for…" ("Für Foodtrucks gemacht", "Conçu pour les food trucks", "مصمَّم لعربات الطعام").
  - A literal "Made for life on the road" above it would repeat that verb, so most languages read "For life on the road": de "Fürs Leben unterwegs", fr "Pour la vie sur la route", ar "لحياة التنقّل على الطريق".
  - English keeps your wording; its heading says "Built for", a different verb. Back-translations are in `docs/i18n/back/`.

## 2. What changed

### 2.1 The card rename (`landingNew.more.importsTitle`)
- **English:** "Automatic schedule import". The line under it is unchanged.
- **The other locales:**
  - written in en-GB and the 59 language bases;
  - no regional file overrode this key, so all 114 locales follow their base.
- **Fit:**
  - one line at 1440;
  - two lines at 390 and 320, in the compact 250px phone cards (the old title also took two);
  - no word split and no hyphenation in en, de, fr or ar.
  - de, fr and ar too, after the restart: one line at 1440, two at 390 and 320.

### 2.2 The eyebrow "MADE FOR LIFE ON THE ROAD" (new key `landingNew.ordering.eyebrow`)
- It sits above "Built for food trucks, not restaurants." and is styled like the other eyebrows:
  - orange #F26B1D;
  - bold capitals;
  - 0.12em letter-spacing;
  - 13px (12px on phones).
- It is stored in sentence case ("Made for life on the road") and capitalised by CSS.
- The heading is now 14px below it (12px on phones), as in pricing and "See your menu live".
- Translated into en-GB and the 59 bases. Regional files inherit it.
- Files:
  - `OrderingSection.tsx`;
  - `ordering-copy.ts` (`eyebrow` in `OrderingCopy`);
  - `ordering.module.css`.

### 2.3 Backgrounds and gaps

**Each section's background now, checked in uk, us, de and ar at 1440 and 390:**

| Section | Background now | Before |
|---|---|---|
| Header | as before: cream at 90% (`rgba(255,249,243,0.9)`) | same |
| Hero | as before: the cream base with its own peach glow at the top | same |
| Feature strip | cream | cream |
| Ordering ("Built for food trucks…") | **cream** | white |
| What it does | cream | cream |
| More ("Everything else you need") | **cream, with white cards** (your note) | white, with cream cards |
| Getting going | navy | navy |
| See your menu live | cream | cream |
| Testimonial | white | white |
| Pricing | cream; **the GB-testimonial cream / white switch removed** | cream (fixed by the switch) |
| Closing panel | **cream** | white |
| Footer | as before (dark navy) | same |

**The pricing switch:**
- the `cream` prop is gone from `LandingPricing.tsx` and from `landing-sections.ts`;
- the `.cream` class is gone from `landing-pricing.module.css`;
- pricing's own stylesheet now says cream.

**The gaps between sections that now share the cream.** Each gap is the upper section's bottom padding plus the lower section's top padding. Figures are desktop 1440 / phones 390:

| Gap above | Before | Now | How |
|---|---|---|---|
| "MADE FOR LIFE ON THE ROAD" (strip › ordering) | 168 / 88 | **112 / 64** (−33% / −27%) | the ordering section's top 96 → 40 (phones 48 → 24) |
| What it does (ordering › What it does) | 192 / 104 | **96 / 52** (halved) | ordering bottom 112 → 56 (phones 56 → 28); What it does' top clamp(48–80) → clamp(24–40) |
| "EVERYTHING ELSE YOU NEED" (What it does › More) | 204 / 120 (144 at 768) | **112 / 64** (88 at 768) | What it does' bottom clamp(56–100) → clamp(40–56); More's top 104 → 56 (tablet 88 → 48, phones 64 → 24) |
| "Try it with your own menu" (pricing › closing) | 224 / 128 | **112 / 64** (halved) | pricing bottom 104 → 56 (phones 64 → 32); closing top 120 → 56 (phones 64 → 32) |

**On the "less than 50%, best practice" note:**
- I brought both gaps you named last to the same rhythm as the closing panel's: 112px on desktop and 64px on phones.
- That is a 33% cut above the ordering eyebrow and 45% above More's.
- One gap size between same-coloured sections keeps the page's rhythm even.
- The ordering › What it does gap is 96 / 52, because you asked for that one to be halved.

### 2.4 Inner cards and panels on the cream (listed, none changed)

These still stand out:
- **More's cards:** white with their soft shadow. This is new: they were cream on white.
- **What it does' cards:** white with a 1.5px #F3E8DE border. Unchanged; they were always on cream.
- **Pricing:** the white plan cards (border and shadow), the navy Pro card, and the white "Which plan" / "Switching" boxes. Unchanged; pricing was already cream.
- **See your menu live:** the white drop-bar pill with its #F2C4A5 border.
- **The hero's trust card:** white with a border.

Ones that may now disappear into the cream:
1. **The closing panel has no panel of its own.** Its background was the section itself, white since 9 Dec. Now it continues pricing's cream with no change of band.
   - Only the 112px gap and the heading separate it from pricing.
   - If you want it to read as a separate block, the options are a panel or a tint. I changed nothing.
2. **The page is one cream run from the hero to Getting going:** hero, strip, ordering, What it does and More, with no band edges. The spacing alone separates them. That is the brief's intent; I'm noting it so you can judge it on a phone.

### 2.5 The creamy glow on two More cards (your follow-ups)
- **"Stock control"** (the first card) gets the same tint as What it does' "Set your kitchen capacity" card:
  - a radial gradient from the top-left corner, #FDEBDD fading to transparent at 55%;
  - from the top-right corner in Arabic and other right-to-left languages.
- **"Certificates & reminders"** (the last card) gets the same tint from the bottom-right corner (bottom-left in right-to-left languages).
  - On desktop the two glows sit at opposite corners of the eight-card grid, top-left and bottom-right.
- **The other six cards** stay plain white. Shadows, sizes and words are unchanged.
- **Files:**
  - `more-built-in.module.css`: new `.tinted` and `.tintedEnd` classes, each with its RTL mirror;
  - `MoreBuiltIn.tsx`: the first card gets `tinted`, the last `tintedEnd`.
- **On phones** the cards are a swipe row, so Stock control's glow is on the first card you see and Certificates' on the last.

### 2.6 The feature strip on phones (your follow-up)
"Works on any device", "Paid straight to you", "Set up in minutes" and "No signal? Keep serving", below 760px only:
- **Not bold:** weight 600 → **400** (regular). Public Sans is loaded as a variable font, so this is the real regular, not a synthesised one.
- **A little smaller:** 18px → **16px** at 390 and wider, easing down to 15px at 360 (`clamp(15px, 4.1vw, 16px)`).
- **"No signal? Keep serving" on one line:** at 16px it is 179px wide, but each of the two equal columns was 167px at 390, so a smaller size alone wasn't enough. So:
  - the two columns are now as wide as their own headings (`minmax(min-content, max-content)`, centred) instead of two equal halves; the left column ("Works on any device" / "Set up in minutes") needs less room, and the right one gets it;
  - the side padding is 16px instead of 20, and the gap between the columns 12px instead of 16.
- **Result in English, measured:**

| Width | Size | "No signal? Keep serving" | The other three |
|---|---|---|---|
| 430 | 16px | 1 line | 1 line each |
| 390 | 16px | 1 line | 1 line each |
| 375 | 15.4px | 1 line | 1 line each |
| 360 | 15px | 1 line | 1 line each |
| 320 | 15px | 2 lines | "Works on any device" also 2 lines |

- At 320px the two headings can't fit side by side at any readable size (one line would need about 13px), so they wrap as before.
- **Other languages:** where a language's headings fit side by side they get one line (Arabic, Japanese, German's top row). Where they don't (German "Kein Empfang? Einfach weiter verkaufen", French, Spanish), the columns shrink back towards equal halves and the headings wrap as before. Checked in de, fr, ar, es and ja at 430 / 390 / 375 / 360 / 320: no sideways scroll and no word split.
- **The icons** stay centred over their headings. Because the columns now follow the words, the two columns of icons are no longer exactly equal halves (at 390 their centres are at 100 and 276px, where they were 104 and 287).
- **Tablet and desktop** (760px and up) are unchanged: 22px / 600, with the short line under each heading.
- File: `feature-strip.module.css` (the phone block only).

### 2.7 The footer's navy (your follow-up)
- **Yes, they were different blues.**
  - Getting going: the landing navy **#0F2440** (`--hg-navy`).
  - The footer: the shared `HEADER_BG` class `bg-slate-900`, **#0F172A**, a darker, greyer near-black.
- **Now:** the new footer is **#0F2440** at every width (`footer.module.css`, one rule that outranks the shared class).
- **Where that applies:** this one footer component is the footer of the new landing **and** of every marketing page with the dev "new look" switch on (`site-look-chrome.tsx` uses it). Both now match Getting going.
- **The bottom line's grey** ("© HatchGrab…", the small text at the very bottom) would have dropped to 4.25:1 on the lighter navy, under the 4.5 it needs. On the new footer it is now **#8792A4**: 4.96:1, about the 4.86 it had before.
  - White text: 17.85 → 15.59:1. The link grey #C3CAD8: 10.85 → 9.48:1. The orange: 5.86 → 5.12:1. All still pass.
- **Not changed (outside this task's files, and live):**
  - the live footer on the current site (`components/landing/LandingFooter.tsx`);
  - `HEADER_BG` in `lib/brand.ts`, which is also the dark header of every operator dashboard screen (15 uses).
  - See open point 5.

## 3. Contrast (for open item 78)

The footer change (§2.7) adds no failing pair: its bottom-line grey was lightened to keep 4.96:1.

On cream, the orange measures **2.91:1**. On white it was 3.05:1. So these pairs moved:
- **The new eyebrow** "MADE FOR LIFE ON THE ROAD" (13 / 12px): 2.91:1. Needs 4.5.
- **More's eyebrow and "Explore all features →":** 3.05 → **2.91:1**. At 19px bold the link no longer meets the large-text 3:1.
- **The ordering heading's orange "food trucks,"** (46 / 32px): 3.05 → **2.91:1**. It now fails the large-text 3:1; on white it passed.
- **The closing panel:** "own menu" (46 / 32px) 3.05 → **2.91:1**, now failing 3:1; "Send us a message" (15px bold) 3.05 → 2.91.

All are covered by the agreed plan for the Figma stage: a slightly darker orange for small orange text. The two headings are large text, so they would need it too, or the darker orange used for orange words on cream.

## 4. Translations

- **Route:** the same as landing-i18n-1/2.
  1. en-GB.
  2. The 59 language bases, with back-translations in `docs/i18n/back/<locale>.json` (59 files).
  3. `scripts/split-messages.cjs` (60 namespace files rewritten).
  4. `scripts/translation-check.cjs --locale` on all 59 bases.
- **translation-check:** 54 of 59 exit 0. The other five fail only on the receipt and dashboard keys that were already missing before this round: fil-PH, hi-IN, ta-LK, ur-PK, vi-VN.
- **No flag on either key** in any locale.
- **Keys:**
  - `landingNew` now has **110 keys**: 109 + `ordering.eyebrow`;
  - `more.importsTitle` was reworded in place (a new-landing key).
  - **Live keys changed: 0.** All 114 files' non-landingNew content matches landing-i18n-1's fingerprints.
- **Static check:** all 114 locales resolve both keys, and no value is left in English outside the English locales.

## 5. Checks: `scripts/landing-page-11-screens.cjs`

The script runs on your running dev server. Evidence (`checks.json` and screenshots) is outside the repo, in `/private/tmp/claude-501/s/461505140592/scratchpad/lp11/run2/`.

**Final run, after the follow-ups (run 6): 182 of 182 passed.** Evidence is in `/private/tmp/claude-501/s/461505140592/scratchpad/lp11/run6/`. The checks added for the follow-ups, in uk, us, de and ar at 1440 and 390:
- the two glows: Stock control's corner, Certificates & reminders' opposite corner (mirrored in Arabic), none on the other six;
- the footer is Getting going's navy, and its bottom line is #8792A4;
- the strip headings: regular 15–16px on phones with "No signal? Keep serving" on one line in English; 22px / 600 unchanged on desktop.

Run 5 failed 8 of 182, all in the glow check itself: Chrome writes the corner "0%" as "0px", and the check only accepted "0%". The page was right (the values the check printed show the correct corners in all 8 layouts), so the check now accepts both. Run 4, with Stock control's glow only, passed 158 of 158. The strip was also measured separately in en, de, fr, ar, es and ja at 430 / 390 / 375 / 360 / 320 / 768 / 1440 (§2.6). Run 3, after your restart, passed 150 of 150. Run 2, before the restart, passed 132 of 132, with the 18 de / fr / ar word checks held as "restart".

| Part | Result |
|---|---|
| 1 static | ✅ 4/4: the English values; both keys in 114/114 locales; nothing left in English; live keys unchanged in 114 files |
| 2 backgrounds: uk, us, de, ar at 1440 / 390 | ✅ 104/104: the section order unchanged; every background as in §2.3; the hero's cream base; the header as before; no `cream` class on pricing; all eight gap paddings; More's cards white with a shadow; the Stock control and Certificates glows, no other card tinted; the footer in Getting going's navy, its bottom line #8792A4; the strip headings (regular 15–16px on phones, "No signal? Keep serving" one line in English; 22px / 600 on desktop); no sideways scroll; no split word; no `hyphens: auto` |
| 3 words: en, de, fr, ar at 1440 / 390 / 320 | ✅ 60/60: each language's eyebrow and card title; the eyebrow above the heading, orange, capitals, letter-spaced, 13 / 12px; the eyebrow on one line everywhere; the card one line at 1440 and two at 390 / 320; no sideways scroll, split word or `hyphens: auto` |
| 4 CLS: uk, us, de, ar at 1440 / 390 | ✅ 8/8: 0 after fonts load. Arabic's known load-time font swap: 0.0925 at 1440, 0.0741 at 390, from the hero (recorded, not failed) |
| 5 live landing: /uk, /de, /ae at 1440 / 390 | ✅ 6/6: **0 differing pixels** against the captures made before landing-i18n-1 |

By eye, in the screenshots:
- the eyebrow sits above "Built for food trucks, not restaurants." on cream;
- More is cream, with white cards and the dots on a cream fade;
- the Stock control card's glow sits top-left in English and top-right in Arabic; Certificates & reminders' bottom-right (bottom-left in Arabic);
- the strip on a 390 phone: four regular-weight headings, each on one line;
- the footer the same navy as Getting going.

**To re-run after the restart:**
```
I18N1_BASELINE=/private/tmp/claude-501/s/461505140592/scratchpad/landing-i18n-1/baseline OUT=<folder> node scripts/landing-page-11-screens.cjs
```
`npx tsc --noEmit` reports 0 errors, and ESLint is clean on the edited files and the script.

## 6. Files (nothing committed)

**Components** (all in `components/public/landing/`):
- `OrderingSection.tsx`
- `ordering-copy.ts`
- `ordering.module.css`
- `what-it-does.module.css`
- `more-built-in.module.css`
- `MoreBuiltIn.tsx`
- `feature-strip.module.css`
- `footer.module.css`
- `landing-pricing.module.css`
- `LandingPricing.tsx`
- `closing.module.css`
- `landing-sections.ts`

**Messages:**
- `messages/en-GB.json` and the 59 language bases;
- `messages/ns/*/landingNew.json` and `lib/i18n/catalog/landingNew.ts`, regenerated by split-messages.

**Back-translations:** 59 files in `docs/i18n/back/`.

**Script:** `scripts/landing-page-11-screens.cjs`.

**Not touched:** git, `.next`, the server, any `.env*` file, the database, deploys.

## 7. Open points

1. ~~Restart the dev server and re-run~~: done; 150/150.
2. **The closing panel on cream** (§2.4): no separate band any more. Should it get a panel or a tint?
3. **The contrast pairs that dropped to 2.91:1** (§3), for open item 78.
4. **The space before "food trucks"** (your question; nothing changed). Both headings have a real space before the orange words. The hero is "…built for food trucks." and the ordering heading is "Built for food trucks, …".
   - It looks narrow because both headings have negative letter-spacing, which tightens the spaces as well as the letters: −0.05em in the hero, −0.03em in the ordering heading.
   - Measured gap between "for" and "food": hero 11.1px at 80px (5.8px at 40px on phones); ordering heading 7.3px at 46px (5.1px at 32px).
   - Every other word gap in those headings is the same width; this one isn't narrower.
5. **The navy "everywhere"** (§2.7). The new landing's footer and the new-look marketing footer now use Getting going's #0F2440. Two places still use the old #0F172A, and changing them is outside this task's files:
   - the live footer on today's site. It is replaced by the new footer when the new look goes live, so it may not need changing at all;
   - `HEADER_BG` in `lib/brand.ts`, the dark header of every operator dashboard screen. Changing it would recolour the whole operator app.
   - Question: should the operator app's header move to #0F2440 too, or stay as it is? It can be one line in `lib/brand.ts` as its own task.
   - A small `word-spacing` (about +0.05em) would open all of them if you'd like.
