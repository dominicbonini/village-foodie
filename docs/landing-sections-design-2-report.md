# landing-sections-design-2: your design changes to the two standalone landing sections

8 December 2026 · branch batch-2 · **uncommitted** · background work only: nothing is on the live landing · no deploy · no database access · your dev server was not restarted.

## 0. Flags and decisions

- **Nothing in the prompt arrived garbled.** One small mismatch: the prompt says the mockups were "last changed at 16:18". The two chalkboard mockups were (16:18), but `what-it-does-mockup.html` was last changed at **16:11**. I used it as it is. Its time-slot steps (pop-in 0.3s each, 0.15s apart; select at 1.4s; grey at 2.6s; strike at 2.8s) match the prompt exactly.
- **Logos (your decision A): no logos.** Meta's own brand pages ruled out what the prompt asked for, so I stopped and asked:
  - Each download sits behind an "I have read and accept the applicable guidelines and other terms for use" checkbox.
  - The Facebook guidelines say "Do not connect any other words to the logo" / "DON'T write the word 'Facebook' next to the logo".
  - The "f" must be at least 16px wide on screen, with clear space round it. The sketch's share buttons are 11–19px tall.

  The share buttons stay **text-only "Facebook" / "Instagram"**, both fully visible at every width. **No logo files were downloaded or added; `public/brand/` was not created.** Official logos, with Meta's size, clear-space and no-words rules, are a **Figma-stage decision**.
- **Time slots (your decision A, with your shrink order).** The mockup size is kept wherever it fits. Where it doesn't, the slots shrink in this order:
  1. the gaps (8 → 6px) and the side padding (14 → 10px);
  2. the height (34 → 32px);
  3. only then the text, never below 13px.

  Below 360px the times card's side padding is also 16px. The slots never wrap and none is dropped. Resulting slot text:

  | Width | Text | Height | Gaps / side padding |
  |---|---|---|---|
  | 320 | **13.0px** | 32px | 6 / 10px |
  | 360 | **15px** | 34px | 6 / 10px |
  | 390 | **15px** | 34px | 6 / 10px |
  | 760 (two cards to a row) | **13.8px** | 32px | 6 / 10px |
  | 940 and up | 15px | 34px | 8 / 14px (the mockup's) |

  - I applied the 16px side padding to the **times card only**, as worded. The other cards keep 24px below 360px, so at 320 the times card's text starts 8px further out than the cards below it. One line of CSS if you'd rather all cards match.
- **Your mid-work phone changes** (all built and checked):
  1. **No hyphenation in card titles.** Collection, capacity, Facebook and Instagram now wrap as whole words. "WhatsApp auto-replies" also broke at its own hyphen, so an invisible word joiner after that hyphen keeps "auto-replies" on one line.
  2. **"Ordering paused" is as tall as a time slot** (34px, 15px text, smaller dot) below 760px. It drops to 32px with the slots where they shrink (below about 336px).
  3. **The capacity boxes take the slots' proportions** below 760px: 46 × 34 (the box keeps its 58 : 44 shape), 15px digits; 32px tall where the slots are.
  4. **The time slots appear more slowly:**
     - 0.4s each, 0.3s apart (the mockup had 0.3s / 0.15s);
     - the select, grey and strike steps moved later by the same amount: select at 1.9s, grey at 3.1s, strike at 3.3s;
     - the card now ends at 3.7s.
  5. **The devices appear more slowly:** 0.6s each, 0.5s apart (was 0.45s / 0.3s); the card ends at 2.1s.

  I read "on mobile" as applying to items 2 and 3 only. On desktop the paused pill and capacity boxes keep the mockup's sizes. The slower timings and the whole-word titles apply at every width.
- **The rules that win over the mockups still win.** Place order is 19px bold (the mockups say 17px), and MENU stays Caveat 700.
- **Left-to-right stagger.** "Left to right" is implemented as reading order, which is left to right on every LTR page. On an RTL page it would run right to left, as the text does.

## 1. What changed

### Chalkboard (`chalkboard-copy.ts`, `chalkboard-to-menu.module.css`)

**Copy:**
- six dishes on both faces at every width: Classic Burger £12, Loaded Fries £8, Taco Trio £10, Corn Dog £6, Churro Bites £6, Onion Rings £5;
- the card title is "YOUR MENU";
- no "Monster", "Crunchy", "ONLINE" or "Chips" anywhere in either section (checked in the rendered text).

**Sizes and timings at each width:**

| | Desktop ≥ 1200 (mockup) | Compact 940–1199 (scaled 0.9375) | Phone < 940 (mockup) |
|---|---|---|---|
| Board and card | **both 320 × 380** | both 300 × 356 | flip stage **280 × 370**, 40px above it |
| Board frame / padding | 13px / 20 · 22 | 12px / 19 · 21 | 14px / 18 · 22 |
| MENU / underline | 38px Caveat 700 / 130px | 36px / 122px | 36px / 120px |
| Dishes (Caveat; body-font fallback on the same lines) | 25px on 30px, 4px apart (fallback 20px) | 23px on 28px (18px) | 24px on 29px, 3px apart (19px) |
| Card | padding 22, radius 20, title 16px + 4px | padding 20, radius 20 | padding 18, radius 20 |
| Rows | 36px, 16px text, 7px apart | 34px, 16px, 6px apart | 36px, 16px, 6px apart |
| Place order | 46px, 19px bold, at the card's bottom | same | 46px, 19px bold, 4px below the rows |
| Arrow / gaps | 90 × 44 / 48px | 84 × 41 / 44px | — (the flip) |
| Camera | 104 × 80 at −100 / 150 from the board | 97.5 × 75 at −94 / 141 | 72 × 55 at −10 / −36 |
| Shadows | 0 18px 36px (lighter) | same | 0 16px 32px (the mockup's) |
| Rows / Place order | from 2.65s, 0.12s apart / **3.47s** | same | from 2.95s / **3.77s** |

In every case Place order comes 0.22s after the last of the six rows.

- As in the mockup, the desktop board sits at the end of a 360px slot: 40px of room for the camera, a row of 866px. The camera stays on screen at every desktop width (at 940 it is 9px from the edge). Nothing scrolls sideways.
- `contain-intrinsic-size` now uses the measured section heights: 1003px (desktop), 979px (compact) and 805px (phone).

### What it does (`WhatItDoes.tsx`, `what-it-does.module.css`, `what-it-does-copy.ts`, `what-it-does-animator.ts`, `section-motion.ts`)

- **Time slots:** 34px tall, 15px text, 14px side padding, 10px radius, 8px gaps; one row always (shrink order in §0).
  - The strike's inset follows the padding (11px at full size, as in the mockup).
  - The slots start **hidden** and pop in one after another (timings in §0). The final state is unchanged: 12:30 selected, 12:45 greyed and struck, all four shown.
  - The colour changes fill forwards only, so the bounce doesn't override the pop-in.
- **Icons:**
  - at ≥ 760px, every card's icon is **above** its title (Devices and Social changed), except No signal (beside, as before);
  - at < 760px, every card's icon is **beside** its title in a **44px tile** (No signal's too).
- **WhatsApp:** the paragraph comes first, then the question and reply bubbles.
- **Stagger:** cards that become ready together start **0.8s** apart, left to right (was 0.6s). This is `PLAY_STAGGER_MS` in `section-motion.ts`.
- **Share panel:** text-only buttons. Both are fully inside the phone sketch's screen and the scene, uncut, at 320–1920. The sketch didn't need adjusting.
- **Lengths:** `CARD_MS = [3700, 2400, 2100, 3400, 1950, 2920]` (times 3.7s, devices 2.1s; the others unchanged).
- **Pseudo-localisation (dev only).** `pseudo-locale.ts` now leaves strings that are only a number or a time ("12:15") unchanged, as it already did for prices and counters. Lengthened by 35%, the slots could not fit one row at 320 at 13px or more.
  - Real 12-hour times ("12:15 PM") would not fit at 320 under the 13px floor either. That is for the translation stage.

## 2. Check results

**Check 1. tsc and ESLint:**
- `npx tsc --noEmit`: 0 errors.
- ESLint on `components/public/landing/` and every script touched: clean.

**Checks 2–6: `node scripts/landing-sections-design-2.cjs` (new) → 104 passed, 0 failed.** It runs in Chromium and WebKit. Evidence is in `docs/landing-sections-design-2/checks.json`.

| Check | Result |
|---|---|
| 2 · Computed sizes, 1440 | board **320 × 380** = card **320 × 380**; frame 13; board 20/22; MENU 38px Caveat 700; underline 130; dishes 25/30 gap 4; card padding 22, radius 20, title 16; rows 36px / 16px gap 7; Place order 46px 19px/700, 22px from the bottom; arrow 90 × 44; gaps 48/48; camera 104 × 80 at −100/150; shadows 0 18px 36px. All as the mockup. |
| 2 · Computed sizes, 1100 and 940 | 300 × 356 both; card dishes 16px; Place order 19px/700; camera on screen; no sideways scroll |
| 2 · Computed sizes, 390 and 320 | flip stage **280 × 370**, 40px above it; rows 36px; Place order 46px 19px/700 |
| 2 · Dishes and words | six on both faces, card "YOUR MENU", none of Monster / Crunchy / ONLINE / Chips, at 1440, 1100, 940, 390 and 320 |
| 2 · Timings | desktop rows 2650, 2770 … 3250ms, Place order 3470ms (+220); phone rows 2950 … 3550ms, Place order 3770ms (+220) |
| 3 · Slots, final state | one row at 320, 360, 390, 759, 760, 1200, 1440 and 1920 (sizes in §0) |
| 3 · Slots, sequence | hidden when armed (0, 0, 0, 0); pop-in delays 0 / 300 / 600 / 900ms; at ~80ms only the first is appearing; select at 1900, grey at 3100, strike at 3300ms; final state unchanged |
| 4 · Icons | above at 760, 1200, 1440 and 1920 (No signal beside); beside in 44px tiles at 320, 360, 390 and 759. WhatsApp paragraph above the bubbles at every width. |
| 4 · Titles | no word split at any width |
| 4 · Phone box heights | paused / boxes / slots: 32 / 32 / 32px at 320; 34 / 34 / 34px at 360, 390 and 759 |
| 5 · Stagger, row 1 at 1440 | times → capacity **802ms** |
| 6 · Share buttons | "Facebook" and "Instagram" fully visible, uncut, no logos, at 320, 360, 390, 760, 1200, 1440 and 1920. Buttons are 11.1, 12.8, 14.1, 29, 14.6, 18.5 and 18.5px tall. Screenshots: `docs/landing-sections-design-2/share-<width>-<engine>.png`. |
| 7 · Caveat on the desktop boards | at 1440 and 1100, nothing moves (frame, MENU, six lines, card) |

**Check 7 (also in `landing-sections-timing-1.cjs`):**
- CLS is **0.0000** scrolling the whole `/dev/landing-preview` down and back, at 390 and 1440, in both engines.
- Nothing moves when Caveat arrives on the phone chalkboard.
- The middle row at 1440 starts **801 / 800ms** apart.

**Check 8. Existing scripts, all passing after their updates:**

| Script | Result | Updated |
|---|---|---|
| `landing-sections-timing-1.cjs` | **36 / 0** | stagger 800; phone stage 280 × 370 with 40px above; six dish lines |
| `what-it-does-1-screens.cjs` | **61 / 0** | `CARD_MS` and mid-frame moments; the final state also requires all four slots shown; the counters' end positions follow the box's digit row (41px; 31 / 29px on phones); stagger 800 |
| `chalkboard-section-1-screens.cjs` | **132 / 0** | 12 dish rows (was 14); phone end state from row 6 |
| `landing-sections-perf-1.cjs` | **100 / 0** | no expectation change; times left alone by the pseudo-locale (§1) |
| `landing-preview-1-screens.cjs` | **44 / 0** | none: "All current" still equals `/uk` pixel for pixel |

**Check 9. git status.** Changed or new paths from this workstream:
- inside `components/public/landing/`, which is untracked: chalkboard-copy.ts, chalkboard-to-menu.module.css, WhatItDoes.tsx, what-it-does.module.css, what-it-does-copy.ts, what-it-does-animator.ts, section-motion.ts, pseudo-locale.ts;
- `scripts/landing-sections-design-2.cjs` (new); `scripts/what-it-does-1-screens.cjs`, `chalkboard-section-1-screens.cjs` and `landing-sections-timing-1.cjs` (updated);
- `docs/landing-sections-design-2/` and this report;
- regenerated evidence under the other scripts' `docs/` folders.

Notes:
- `public/brand/` was not created.
- The `/dev` pages were not changed.
- `next.config.ts` shows `M` from the earlier phone-address change (`allowedDevOrigins`, your OK on 8 Dec), not from this work.
- Nothing was committed.

## 3. Not done

- **Official Facebook / Instagram logos:** by your decision, for the Figma stage.
- **No real-iPhone run by me.** Re-test on the phone (§4), especially the board turn and the flip, which headless WebKit can't draw.
- **No production build** (not allowed).

## 4. Phone address to re-test

**http://hatchgrab.192.168.50.104.nip.io:3000/dev/landing-preview**

Single sections:
- http://hatchgrab.192.168.50.104.nip.io:3000/dev/chalkboard-section
- http://hatchgrab.192.168.50.104.nip.io:3000/dev/what-it-does

Your dev server will have picked up the changes. If a page looks stale, reload it.

## 5. Manual delta (not applied: the reference manual is not in this prompt's file list)

> **Changelog V16.49 (or next free) — 8 December 2026 — THE CHALKBOARD SMALLER (BOARD = CARD), SIX DISHES, "YOUR MENU"; THE FEATURE CARDS' SLOTS SMALLER AND POPPING IN, ICONS ABOVE (BESIDE ON PHONES), WHATSAPP TEXT FIRST, 0.8s STAGGER (background work; nothing on the live landing)**
> - landing-sections-design-2, from the 16:18 chalkboard mockups and the what-it-does mockup.
>   - Chalkboard: board = card at 320 × 380 (desktop), 300 × 356 (940–1199), flip stage 280 × 370 (phones); six dishes (Classic Burger, Loaded Fries, Taco Trio, Corn Dog, Churro Bites, Onion Rings); "YOUR MENU"; Place order 3.47s (desktop) / 3.77s (phone), 0.22s after the last row.
>   - Feature cards: time slots 34px / 15px / 14px padding / 10px radius / 8px gaps, always one row, shrinking where needed in Dominic's order (gaps and padding, then height, then text ≥ 13px; the times card's padding 16px below 360px).
>   - Slots pop in 0.4s each, 0.3s apart (slower than the mockup, Dominic); select 1.9s, grey 3.1s, strike 3.3s. Devices 0.6s each, 0.5s apart.
>   - Icons above the title at ≥ 760px (No signal beside), beside in a 44px tile below.
>   - WhatsApp paragraph before the bubbles. Stagger 0.8s, left to right.
>   - Phones: "Ordering paused" and the capacity boxes as tall as a slot. Card titles never hyphenated (a word joiner keeps "auto-replies" whole).
>   - `CARD_MS = [3700, 2400, 2100, 3400, 1950, 2920]`.
> - Logos: the share buttons stay text-only. Meta's rules (terms accepted at download; no words next to the "f"; 16px minimum and clear space) make official logos a Figma-stage decision (Dominic, 8 Dec).
> - Checks: `scripts/landing-sections-design-2.cjs` 104/0; timing-1 36/0; what-it-does-1 61/0; chalkboard-section-1 132/0; landing-sections-perf-1 100/0; landing-preview-1 44/0; CLS 0.
>
> **§48, chalkboard subsection:** replace the desktop, compact and phone sizes, the dish list, the card title and the Place order times with the above.
> **§48, "The animated feature cards":** the slot design, shrink order and sequence; icon placement per breakpoint; WhatsApp order; 0.8s stagger; the phone heights; no hyphenated titles; the new `CARD_MS`.
> **Open item 72:** add "official Facebook / Instagram logos in the share panel: a Figma-stage decision under Meta's brand rules (terms accepted at download, no words beside the "f", 16px minimum, clear space)"; and "12-hour times ('12:15 PM') would not fit the slot row at 320 with the 13px floor — decide at translation".
> **Open item 70:** add `scripts/landing-sections-design-2.cjs` to the by-hand list.
