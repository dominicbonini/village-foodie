# landing-sections-timing-1: animations start when each one is properly in view, two shorter sequences, a smaller phone chalkboard

8 December 2026 · branch batch-2 · **uncommitted** · background work only: nothing is on the live landing · no deploy · no database access · your dev server was not restarted.

## 0. Flags and decisions

- **Nothing in the prompt arrived garbled.**
- **Three decisions you made during the work:**
  1. **Fit check (A).** The mockup's phone sizes are kept exactly. The fit check proves only that the whole 300 × 420 flip card fits within 390 × 664, so it can reach the 90% rule. The eyebrow-to-card stack, **763px** at 390 wide, is recorded as a measurement, not a failure.
  2. **The stagger wins at 1440 (A).** On a desktop, the social card shares its row with Devices (before it) and WhatsApp. A jump to the social card brings the whole row into view at once, so the row starts within 300ms and the social card follows Devices by 0.6s, left to right. Check 2a was updated to match.
  3. **Place order stays 19px bold**, not the mockup's 17px, under the standing orange-button rule.
- **The mockup has moved on (your decision A: keep what was built).** `~/Downloads/chalkboard-mockup-mobile.html` was changed at 16:11, after this prompt. It now has:
  - a **280 × 330** stage (it was 300 × 420), with **40px** above it (was 44);
  - **5 dishes** (Classic Burger, Loaded Fries, Taco Trio, Churro Bites, Onion Rings);
  - Place order at **3.65s**.

  This work implements and tests the prompt's sizes: 300 × 420, 44px above the stage, 7 dishes, Place order at 3.89s. **The next prompt applies the new design.**
- **The test harnesses scroll instantly.** `landing.css` sets `html:has(.hg-landing) { scroll-behavior: smooth }`, so a script's "jump" animated over about 0.5–1s and its clock started too early. `landing-sections-timing-1.cjs` and `what-it-does-1-screens.cjs` now add `html{scroll-behavior:auto!important}` to the page under test only. The sections themselves are unchanged by this.

## 1. The trigger rule, as implemented (`components/public/landing/section-motion.ts`)

There are two separate moments.

**1. Approach (unchanged).** `whenNear()` uses an 800px margin. The island fetches the animator and switches Caveat on, early and out of sight.

**2. Play (new).** `whenInFullView(units, play)` is used by both animators.
- **Units:**
  - each feature card (`[data-card]`);
  - the chalkboard's **stage**, `[data-stage]` (new on the scene element in `ChalkboardToMenu.tsx`). On a desktop the stage is the board, arrow and menu card row; on phones it is the flip card.
- **The rule (`inFullView`):** at least **90%** of the unit is visible. If the unit is taller than **85%** of the visible viewport's height, it must instead fill at least **85%** of that height. Either way, at least 90% of its width must be on screen.
  - "Visible" is measured against **`window.visualViewport`** (offsetTop, offsetLeft, width, height), so iOS Safari's toolbars and keyboard are taken off.
  - Without `visualViewport`, the window is used.
- **The hold:** the rule must hold for **150ms**. A unit gets a timestamp when it first meets the rule and loses it as soon as it stops meeting it. A timer re-measures when the hold ends, so a fast flick past never starts a unit.
- **When it measures:**
  - An IntersectionObserver with thresholds every 5% plus 0.90 keeps the set of units touching the viewport.
  - The rule itself is measured on the observer's callbacks, on `scroll` / `resize` of the window and the visual viewport (passive listeners, at most once per frame), and when a hold ends.
  - Everything is removed once every unit has played.
- **The stagger:** units that become ready within **150ms** of each other form a batch. The batch starts at once, in reading order, **600ms** apart (0, 0.6s, 1.2s…). Nothing waits for another unit to *finish*; they overlap.
- **Reduced motion, Save-Data and 2G are unchanged.** The animator is never fetched, nothing is armed, and visitors see the final state. Save-Data and 2G also keep the body font.

**Animators**
- `what-it-does-animator.ts`: arms every card, then calls `whenInFullView(cards, …)` to set `data-state="go"`. `CARD_MS` is kept in step with the CSS and now marks each card's end with **`data-done="1"`** (nothing visible changes; the checks read it).
- `chalkboard-animator.ts`: arms the section, then calls `whenInFullView([stage], …)` to set `data-phase="go"`. On phones the inert/visible faces still swap at the flip's midpoint (2.5s).

## 2. What was removed

- **The page-wide queue** (`pump`, `running`, the `ready` set). It started one card at a time and made each wait for the one before to *finish*. Jumping to the social card used to mean watching up to 6.3s of earlier cards play first.
- **The 35% start rule** in both animators. The chalkboard used 35% of the *whole section*, which started the board while most of it was still below the screen.

## 3. New durations (same steps, same order, compressed proportionally)

| Card | Before | Now | How |
|---|---|---|---|
| Social posts | 5.4s | **3.4s** | Every time and length × 0.63: the rows write in 0.38s, 0.44s apart; arrow 1.32s; post on phone 1.58s; share panel 2.14s; Facebook 2.65s / tick 2.84s; Instagram 3.02s / tick 3.21s; ends 3.40s. |
| No signal | 5.3s | **2.92s** | × 0.68 and **two** pulses (was three): arcs 0 / 0.14 / 0.28s; slash 0.82s; dim 0.88s; pill 1.29s; dot pulses 2 × 0.68s from 1.56s; ends 2.92s. |
| Times, capacity, devices, WhatsApp, chalkboard | — | unchanged | 2.7 / 2.4 / 1.35 / 1.95s; chalkboard Place order 3.59s desktop, 3.89s phone. |

`CARD_MS = [2700, 2400, 1350, 3400, 1950, 2920]`. Measured from the running animations: social's last keyframe ends at 3400ms and `data-done` arrives at 3400–3402ms; No signal's ends at 2920ms (2 iterations) and `data-done` arrives at 2920–2921ms.

## 4. Chalkboard on phones (< 940px): the prompt's sizes from the mockup

| | Was | Now (computed, both engines) |
|---|---|---|
| Flip stage | 350 × 512, 72px above | **300 × 420**, **44px** above (Choose Photo 22px below the subtitle; section padding 40 / 20 / 56) |
| Frame | 14px | **14px** |
| Board | padding 26 / clamp | padding **18 / 22**, radius 6px |
| MENU | 42px | **36px**, Caveat 700, 1em line |
| Underline | 160px | **120px**, 8px above, 12px below |
| Dishes | clamp 22–28px on 34px lines | Caveat **24px on 29px lines, 3px gaps**. Body-font fallback 19px on the same 29px lines (the desktop's 22 : 28 ratio). |
| Menu card | padding 24 / 22, gap 8, centred | padding **18**, gap **6**, title 16px with **4px** below, from the top, radius 20px |
| Rows | 40px | **36px** (dishes 16px) |
| Place order | 50px | **46px**, still **19px bold** |
| Camera | 84 × 64 at −12 / −42 | **72 × 55 at −10 / −36** |

`contain-intrinsic-size` on phones went from 965 to **860px**, the measured section height at 390 wide (859).

**Fit at 390 × 664 (iPhone 14 visible area):** the 300 × 420 flip card fits and is 100% visible when centred. **Measurement:** eyebrow to the bottom of the card is **763px** (801px at 320 wide).

**Caveat arrival:** stage, frame, MENU, all 7 dish lines and the card keep the same positions and heights in the body font and in Caveat, at 390 and 320, in both engines.

## 5. Check results

**Check 1. tsc and ESLint:**
- `npx tsc --noEmit`: 0 errors.
- ESLint on `components/public/landing/`, the three `/dev` pages, `scripts/landing-sections-timing-1.cjs` and `scripts/what-it-does-1-screens.cjs`: clean.

**Checks 2–4: `node scripts/landing-sections-timing-1.cjs` (new) → 36 passed, 0 failed.** It runs on `/dev/landing-preview` in Chromium and WebKit, at 390 × 664 and 1440 × 1000. Evidence is in `docs/landing-sections-timing-1/checks.json`.

| Check | Chromium 390 | WebKit 390 | Chromium 1440 | WebKit 1440 |
|---|---|---|---|---|
| 2a Jump to the social card (rule met, 100%) | starts **179ms** after the jump | **203ms** | row starts **189ms**, social **+601ms** (stagger) | row **213ms**, social **+601ms** |
| … cards above it never played | times, capacity, devices: armed | same | times, capacity: armed | same |
| 2b Back up: the skipped cards play in full view | devices, capacity, times ✓ | ✓ | times + capacity ✓ | ✓ |
| 2c Fast flick past No signal (~61ms in full view) | stays armed | armed | armed | armed |
| … then in full view it plays | ✓ | ✓ | ✓ | ✓ |
| 2d Middle row staggered 0.6s, reading order | — | — | devices → social **601** → WhatsApp **601ms**; row 1 untouched | **602 / 599ms** |
| 2e Chalkboard at 80% of its stage (held 700ms) | armed | armed | armed | armed |
| … at 95% | starts **156ms** later | 158ms | 156ms | 156ms |
| 3 Social ≤ 3.5s / No signal ≤ 3.0s | 3400 / 2920ms, none running after | same | same | same |
| 4 Phone sizes = mockup | ✓ (§4) | ✓ | — | — |
| 4 Card fits 390 × 664 | ✓ (stack 763px measured) | ✓ | — | — |
| 4 No shift when Caveat arrives | ✓ | ✓ | — | — |
| 4 CLS scrolling the whole preview down and back | **0.0000** | 0.0000 | **0.0000** | 0.0000 |

Two notes on the timings above:
- Every start comes **150–215ms** after the scroll: the 150ms hold plus one frame and the observer.
- The jump latency counts from the moment the rule is met. The animator was already armed on approach, as it is for any visitor scrolling down.

Screenshots: `docs/landing-sections-timing-1/phone-chalkboard-390x664-{chromium,webkit}.png` and `row2-staggered-1440-{chromium,webkit}.png`.

**Check 5: existing scripts, all passing after their updates:**

| Script | Result | Updated |
|---|---|---|
| `what-it-does-1-screens.cjs` | **61 / 0** | `CARD_MS` and the mid-frame moments for the new durations. Check 3: "armed at 20%, **still armed at 60%**, plays in full view" (was "plays at 60%"). Check 4 rewritten from "the queue" to "no queue": cards together start 600 ± 60ms apart and overlap, each `data-done` comes `CARD_MS` after its start, final state after. Instant scrolling. |
| `chalkboard-section-1-screens.cjs` | **132 / 0** | No change needed: its timed checks centre the stage, which meets the new rule. |
| `landing-sections-perf-1.cjs` | **100 / 0** | No change needed. |
| `landing-preview-1-screens.cjs` | **44 / 0** | No change needed. |

**Check 6: git status.** Paths touched by this workstream:
- `components/public/landing/`: section-motion.ts, both animators, ChalkboardToMenu.tsx (`data-stage`, comment), WhatItDoes.tsx (comment), both CSS modules
- `scripts/landing-sections-timing-1.cjs` (new) and `scripts/what-it-does-1-screens.cjs`
- `docs/landing-sections-timing-1/` and this report
- regenerated evidence in `docs/what-it-does-1/`, `docs/chalkboard-section-1/`, `docs/landing-sections-perf-1/` and `docs/landing-preview-1/`

Everything is untracked or uncommitted. The three `/dev` pages were not changed. `next.config.ts` shows `M` from the earlier phone-address change (`allowedDevOrigins`, your OK on 8 Dec), not from this workstream. Other sessions' paths were not touched.

## 6. Not done

- **The new 16:11 mockup** (280 × 330, 40px, 5 dishes, Place order 3.65s) is not applied, by your decision. It is for the next prompt.
- **No real-iPhone run by me.** The visual-viewport measurement is exercised only by Playwright, where it equals the window. The 3D turn and flip still need a look on the phone.
- **No production build** (not allowed). `section-motion.ts`, which the islands load with the first screen, now also carries `whenInFullView` (about 60 lines). Its effect on first-load JavaScript should be measured on the next production build; `landing-sections-perf-1` still passes in dev.

## 7. Phone address to re-test

**http://hatchgrab.192.168.50.104.nip.io:3000/dev/landing-preview**

`next.config.ts` already allows this hostname. Then:
- scroll straight past the chalkboard to the social card: it starts on its own;
- flick quickly past a card: it doesn't start;
- come back to it: it plays.

Single sections:
- http://hatchgrab.192.168.50.104.nip.io:3000/dev/chalkboard-section?below=1
- http://hatchgrab.192.168.50.104.nip.io:3000/dev/what-it-does?below=1

## 8. Manual delta (not applied: the reference manual is not in this prompt's file list)

> **Changelog V16.48 (or next free) — 8 December 2026 — THE LANDING SECTIONS PLAY WHEN EACH PART IS PROPERLY IN VIEW; NO QUEUE; SHORTER SOCIAL AND NO SIGNAL CARDS; A SMALLER PHONE CHALKBOARD (background work; nothing on the live landing)**
> - landing-sections-timing-1: new play rule in `section-motion.ts` (`whenInFullView`). Each feature card, and the chalkboard's stage (`[data-stage]`), plays once when ≥ 90% visible, or filling ≥ 85% of a short viewport, held 150ms, measured against the visual viewport. The page-wide queue and the 35% rule are removed. Units ready together start 0.6s apart in reading order and overlap. The 800px approach loading is unchanged. Decision (Dominic, 8 Dec): on a desktop the stagger wins over "the card you jumped to starts first", left to right.
> - Social posts 5.4s → 3.4s; No signal 5.3s → 2.92s (two pulses). `CARD_MS` = 2700, 2400, 1350, 3400, 1950, 2920; each card gets `data-done` at its end.
> - Phone chalkboard: 300 × 420 stage, 44px above; board 18/22, MENU 36px, dishes 24/29px with 3px gaps (body-font fallback 19px on the same lines); card 18px padding, 6px gaps, 36px rows; Place order 46px, 19px bold; camera 72 × 55 at −10/−36. Measured: eyebrow-to-card stack 763px at 390 (Dominic: a measurement, not a requirement).
> - Checks: `scripts/landing-sections-timing-1.cjs` 36/0; what-it-does-1 61/0; chalkboard-section-1 132/0; landing-sections-perf-1 100/0; landing-preview-1 44/0.
>
> **Standing rule V16.47 ("new landing sections load in two steps"): add a sentence.** "An animated unit plays only when properly in view (≥ 90% visible, or ≥ 85% of a short viewport, held 150ms — `whenInFullView`), never on a page-wide queue; units ready together start 0.6s apart in reading order."
>
> **§48, the chalkboard subsection:** the phone sizes above replace the V16.45 / V16.47 phone figures; the trigger is the stage in full view (not 35% of the section).
> **§48, "The animated feature cards":** replace "a queue plays one card at a time in reading order" with the play rule and the stagger; the new social and No signal durations.
> **Open items 70 / 72:** add `scripts/landing-sections-timing-1.cjs` to the by-hand list; the next prompt applies the 16:11 phone mockup (280 × 330, 5 dishes, Place order 3.65s); re-measure first-load JavaScript (the islands now carry the play rule) on a production build.
