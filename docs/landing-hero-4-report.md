# landing-hero-4: two layout fixes to the v3 hero (the v4 mockups)

9 December 2026 · branch batch-2 · **uncommitted** · background work only: the live landing page is unchanged (0 differing pixels, §2) · no deploy · no database access · your dev server was not restarted.

## Decisions for Dominic

**Your answer on the tab label (9 Dec): A.** The v4 mockups also change the first tab to "Orders (5)", with brackets. The prompt asked me to match the mockups but also said "everything else stays as built", so I stopped and asked. You chose A: match v4.
- The tab now reads **"Orders (5)" → "Orders (6)"**, built from the real key's bracketed form, so each language keeps its own brackets (Arabic "الطلبات (5)", Japanese "注文（5）").
- This settles **point 3** of landing-hero-3's open differences.

landing-hero-3's other open differences still stand: 1 (the dish screen is a simplification), 2 (one list vs the real screen's sections), 4 (the event line) and 5 (contrast). Nothing new to decide.

## 0. Flags

- **Nothing arrived garbled.** One conflict (the tab label above), asked and answered.
- **At 390 × 900 the devices now end just below the fold on load.** The narrow drawing is 296px tall at 390, against 262 before (520 × 440 scaled to 350 wide, against 587 × 440). So the device group ends at 923px of a 900px viewport.
  - Under the play rule (the whole device group ≥ 99% visible for 400ms) the hero now starts after a small scroll, not on load, at that size. On an iPhone's 390 × 664 visible area it never fitted on load, before or now.
  - The checks scroll the devices into view, as a visitor would, and record where they ended on load.
- **The phone trust card keeps "Cancel anytime, no contract"** (your choice A in landing-hero-3). The v4 mobile mockup still shows the shorter wording.
- **`scripts/landing-hero-3-screens.cjs` now fails 14 of its 86 checks, all from the geometry this round changes on purpose.** It encodes v3's layout:
  - **4:** the desktop columns are no longer even, and the pills now pass behind the phone (item 1);
  - **2:** the old 587 × 440 narrow drawing (3 tabs, 4 columns, the phone at x 370);
  - **6:** at 390 × 900 that script expects the hero to start on load without scrolling (the flag above);
  - **2:** in RTL at 390 the narrow tablet now spans the whole drawing, so the phone is no longer "left of the tablet". The strip of tablet shows on the left, as required.

  Everything else in it still passes: the server HTML, the 12-hour times, the text blocks, the 1440 × 700 play rule, LCP/CLS and the live landing. `landing-hero-4-screens.cjs` supersedes it for the layout.

## 1. What changed (`hero.module.css`, `HeroOrderDemo.tsx`, `hero-copy.ts` comment)

1. **Desktop tablet** (952 × 480, unchanged size):
   - The three count boxes and the orders list now run the **tablet screen's full width**: 750 design px, the screen's 782 less 16 each side. They pass **behind the phone**, which hides what is under it, as expected.
   - The five columns sit at the mockup's **16 / 120 / 290 / 470 / 620**: fr shares of the card's 716 inner px, with no column gap.
   - The time column is still never narrower than its text, so a 12-hour "5:15 PM" fits.
2. **Narrow drawing** (below 760px), the design size becomes **520 × 440**, scaled to the content width (350 × 296 at 390):
   - the tablet is **520 × 364** (14px bezel, radius 32) at the left, top 38;
   - the phone is at **x 245**, top 0, so a **58 design px strip** of the tablet's right side, with both right-hand corners, shows beyond the phone.
   - The tablet's content runs the full screen width behind the phone (460 design px):
     - the 40px top bar with **all four tabs**;
     - the three count boxes;
     - the list **with the price column** (columns at 10 / 52 / 150 / 290 / 380, as the v4 mobile mockup), rows **32 apart**.
   - **The ticket and slide are re-aimed:** the ticket lands at 110 / 217, and its flight starts at 180 / 142 → 155 / 130. The rows slide 32.
   - The rule that hid Settings and the price column is gone.
3. **The tab label** (your A): "Orders (5)" → "Orders (6)", the real key `dashboard.tabs.orders` split around its count.

Everything else is as built in landing-hero-3: timings, words, times through `formatSlot`, the text blocks, the play rule and the end frame. The drawing's coordinates stay as `--hd-*` tokens, one set per layout.

## 2. Check results

`node scripts/landing-hero-4-screens.cjs` → **63 passed, 0 failed** (Chromium and WebKit). Screenshots are in `docs/landing-hero-4/` (`devices-*` are the drawing alone).

| Check | Result |
|---|---|
| Pages | `/dev/hero-section`, `?country=ae`, `?pseudo=1`: all 200 |
| 1440 / 768 | 952 × 480 / 720 × 363; the tablet 810 × 407 at 0, 0; the phone at 735, 38; the boxes and card 750 at x 16, with 16 to the screen's end, behind the phone; columns at 17 / 121 / 291 / 471 / 621 measured from the card's outer edge (= 16 / 120 / 290 / 470 / 620 inside its 1px border); 4 tabs, the first "Orders (5)"; rows 40 apart |
| 390 | 350 × 296 (ratio 1.182); the tablet 520 × 364 at 0, 38; the phone at 245, 0; the boxes and card 460 at x 16, behind the phone; columns within 1.5 design px of 10 / 52 / 150 / 290 / 380; 4 tabs with the price column; rows 32 apart; **a 58 design px strip of tablet beyond the phone** |
| Frames at 0 / 4.6 / 8s (1440, 768, 390) | **0s:** the menu, 17:15, Orders (5), New 0. **4.6s:** the dish screen, 17:30, "Order placed ✓", the ticket flying. **8s:** Sarah / James / **Ben Hughes "New"** / Emma / Tom / Lisa, the rows down exactly one row (40 or 32 design px), Orders (6), New 1. **The ticket lands on Ben Hughes's row** in every layout. |
| Plays | on load at 1440 and 768; at 390 × 900 after scrolling the devices into view (they ended at 923px of 900 on load, §0) |
| Reduced motion (1440 and 390) | the END frame; no animator fetched |
| RTL (`ae`) | mirrored: at 1440 the phone left of the tablet; at 390 **the strip of tablet on the LEFT** (58 design px); the columns mirrored from the right; no sideways scroll; nothing outside the section |
| `?pseudo=1` | no sideways scroll; nothing outside the section |
| No sideways scroll | 1440, 768, 390 (both engines) |
| LCP / layout shift (Chromium) | **the H1 is the LCP element** at 1440 and 390; **CLS 0** loading and playing |
| **Live landing unchanged** | `http://hatchgrab.localhost:3000/uk` at 1440 and 390: the same size and **0 differing pixels** against landing-preview-1's screenshots |

**`landing-hero-3-screens.cjs`, re-run:** 72 passed, 14 failed, all expected (§0).

**tsc and ESLint:** `npx tsc --noEmit` reports 0 errors. ESLint is clean on `components/public/landing/` and the new script.

**Files changed** (all untracked, inside this brief's list):
- `components/public/landing/hero.module.css`
- `components/public/landing/HeroOrderDemo.tsx` (the tab label; comments)
- `components/public/landing/hero-copy.ts` (one comment)
- `scripts/landing-hero-4-screens.cjs` (new)
- `docs/landing-hero-4/` and this report

Nothing was committed.

## 3. Not done

- **No real-iPhone or Figma pass.**
- **`landing-hero-3-screens.cjs` is not updated:** superseded for the layout, and kept as that round's record.
- **No production build** (not allowed).

## 4. Phone address to re-test

- **http://hatchgrab.192.168.50.104.nip.io:3000/dev/hero-section**: the narrow drawing with the strip of tablet beyond the phone. Add `?country=ae` to see it mirrored.

## 5. Manual delta (not applied: the reference manual is not in this brief's file list)

> **Changelog (next free) — 9 December 2026 — THE HERO'S TABLET CONTENT RUNS BEHIND THE PHONE; THE NARROW DRAWING 520 × 440 (background work).**
> - landing-hero-4 (the v4 mockups):
>   - the count boxes and the list run the tablet screen's full width (16px margins), behind the phone; columns at 16 / 120 / 290 / 470 / 620;
>   - below 760px the drawing is 520 × 440: the tablet 520 × 364 at y 38, the phone at x 245, a 58px strip of tablet with both right-hand corners beyond it (on the left in RTL);
>   - all four tabs, the price column, rows 32 apart; the ticket and the row slide re-aimed;
>   - the first tab "Orders (5)" → "(6)" from the real key's bracketed form (Dominic, 9 Dec: A).
> - At 390 × 900 the devices end just below the fold, so the hero starts after a small scroll (the play rule, unchanged).
> - Checks: `scripts/landing-hero-4-screens.cjs` 63/0; `landing-hero-3-screens.cjs` 72/14 (its 14 encode the v3 layout); the live landing unchanged.
> - Open items:
>   - landing-hero-3's point 3 closed;
>   - add `scripts/landing-hero-4-screens.cjs` to the by-hand list.
