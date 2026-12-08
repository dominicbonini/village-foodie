# landing-sections-sequence-1: one animation at a time on screen, the new collection-times start, a pause before the chalkboard camera

8 December 2026 · branch batch-2 · **uncommitted** · background work only: nothing is on the live landing · no deploy · no database access · your dev server was not restarted.

## 0. Flags

- **Nothing in the prompt arrived garbled, and no two of its instructions conflict.**
- **The collection-time slots are fast again: please confirm that's what you want.**
  - In landing-sections-design-2 you asked for the slots to appear more slowly ("they appear too quickly"), and they went to 0.4s each, 0.3s apart.
  - This prompt and the 17:28 mockup both say **0.3s each, 0.15s apart**, with the selection moving at **1.1s**. The 1.1s only makes sense with the faster pop-in, which ends at 0.75s.
  - So I followed the prompt. **The slots now appear at the mockup's original speed, undoing the design-2 slow-down.** If you want the slower pop-in back, the selection would move at about 1.6s instead. That's two numbers in the CSS.
- **Devices keep design-2's slower pop-in** (0.6s each, 0.5s apart). This prompt doesn't mention them.

## 1. The coordinator, as implemented (`components/public/landing/section-motion.ts`, `playInTurn`)

**One page-level coordinator.** Each animator registers its units, with each unit's length:
- the chalkboard registers its stage (`[data-stage]`): 4.62s on desktop and the compact row, 4.92s on phones (including the 0.8s pause);
- the feature cards register each card, with `CARD_MS`.

Both sections share the one coordinator, because `section-motion.ts` is a single module on the page.

**The rule:**
- **Ready.** A unit meets the existing in-view rule: ≥ 90% visible, or, when taller than 85% of the visible viewport, filling ≥ 85% of it, held for 150ms. It joins the waiting line (`data-seq="waiting"`).
- **Start.** A ready unit starts at once if no unit is playing, **or** if the unit playing is off screen (under 10% visible, `PLAY_GONE = 0.1`). Otherwise it waits.
- **Several waiting.** They start in **reading order**: rows top to bottom (two units share a row when they overlap by more than half the shorter one's height), then left to right in each row (right to left on an RTL page).
  - Each starts when the one before has finished: its length is up, on a timer, so 0–3ms later in the checks.
  - Or it starts the moment the one before leaves the screen: 11–12ms later in the checks.
  - Desktop: times, then capacity; devices, social, then WhatsApp.
  - Phones: top to bottom.
  - 760–1199 (two columns): devices, then WhatsApp beside it, then social below.
- **Leaving the screen.**
  - A unit that leaves the screen while playing finishes silently and blocks nothing.
  - A waiting unit that drops under 10% visible leaves the line and becomes ready again when it next meets the in-view rule.
- **How it watches.** Visibility is measured against the **visual viewport**, on the observer's callbacks (thresholds every 5%, plus 10% and 90%), on scroll and resize of the window and the visual viewport (at most once per frame), and when a hold or a unit's length ends. It stops listening once every unit has played.
- **Each unit carries `data-seq`**: `waiting`, `playing` or `done`. The checks read it; no style uses it.
- **Reduced motion, Save-Data and 2G are unchanged.** The animators are never loaded, and visitors see the final state.

## 2. What was removed

- **The stagger:** `whenInFullView` and `PLAY_STAGGER_MS` (0.6s in timing-1, then 0.8s in design-2). Cards ready together no longer start a fixed time apart and overlap; they now play one at a time.
- **The collection-times grey and strike steps** (the `full` and `strike` keyframes). 12:45 is full from the start.

## 3. New timings

**Collection times** (`what-it-does.module.css`; ends **1.55s**; `CARD_MS[0] = 1550`, was 3700):

| Step | When |
|---|---|
| 12:15 pops in | 0s, lasting 0.3s |
| 12:30 pops in | 0.15s |
| 12:45 pops in, **already greyed and struck** | 0.3s |
| 13:00 pops in | 0.45s |
| The selection moves 12:15 → 12:30 (bounce) | **1.1s** |
| Final state (12:30 selected, 12:45 struck, all four shown) | unchanged |

`CARD_MS` is now `[1550, 2400, 2100, 3400, 1950, 2920]`.

**Chalkboard: a 0.8s pause, then every step 0.8s later, every length unchanged** (`chalkboard-to-menu.module.css`):

| Step | Desktop and compact (was → now) | Phone (was → now) |
|---|---|---|
| Camera in | 0 → **0.8s** | 0 → **0.8s** |
| Board turns | 0.35 → 1.15s | 0.35 → 1.15s |
| Burst / flash | 1.2 / 1.25 → 2.0 / 2.05s | same |
| Camera out | — | 1.75 → 2.55s |
| Arrow | 2.1 → 2.9s | — |
| Card / flip | 2.4 → 3.2s | flip 2.1 → 2.9s |
| Rows (0.12s apart) | from 2.65 → 3.45s | from 2.95 → 3.75s |
| Place order | 3.47 → **4.27s** | 3.77 → **4.57s** |
| Ends | **4.62s** | **4.92s** |

On phones the inert/visible faces now swap at the flip's midpoint, 3.3s (was 2.5s).

## 4. Check results

**Check 1. tsc and ESLint:**
- `npx tsc --noEmit`: 0 errors.
- ESLint on `components/public/landing/` and every script touched: clean.

**Checks 2, 3 and 5: `node scripts/landing-sections-sequence-1.cjs` (new) → 18 passed, 0 failed.** It runs in Chromium and WebKit; evidence is in `docs/landing-sections-sequence-1/checks.json`.

| Check | Chromium | WebKit |
|---|---|---|
| 2 · Desktop 1440, row 1 | times, then capacity **1ms** after times ended | 1ms |
| 2 · Desktop 1440, row 2 | devices → social **2ms** after devices ended → WhatsApp **2ms** after social ended | 1 / 0ms |
| 2 · Never two playing on screen | **0 clashes** in 8 starts (checked at every start) | 0 in 8 |
| 3 · Phone 390 × 844, two cards on screen (times above capacity) | the lower starts **2ms** after the upper ended | 2ms |
| 3 · The playing upper card scrolled off (5% left) | the lower, which was "waiting", starts **11ms** later | 12ms |
| 3 · A ready card scrolled away before its turn | drops out (armed, no `data-seq` while away) and plays **156ms** after it comes back into view | 156ms |
| 5 · Chalkboard at 1440 | starts ~160ms after the scroll; camera at **800ms**, invisible at 0.4s; turn 1150, arrow 2900, card 3200, rows from 3450, Place order 4270 | same |
| 5 · Chalkboard at 1100 (compact) | same as 1440 | same |
| 5 · Chalkboard at 390 | camera at **800ms**, out at 2550; turn 1150, flip 2900, rows from 3750, Place order 4570 | same |

**Check 4 (collection times), in `landing-sections-design-2.cjs`, both engines:**
- The slots start hidden (0, 0, 0, 0) and pop in at 0, 150, 300 and 450ms (0.3s each).
- **12:45 is already greyed and struck as it pops in.** Its only animation is the pop-in; the strike has none.
- The selection moves at **1100ms** (`deselect@1100`, `select@1100`).
- The final state is unchanged: all four shown, 12:30 selected, 12:45 struck.
- Row 1 at 1440: capacity starts 1–3ms after times ended.

**Check 6. CLS (`landing-sections-timing-1.cjs`):** **0.0000** scrolling the whole `/dev/landing-preview` down and back, at 390 and 1440, in both engines.

**Check 7. Existing scripts, all passing after their updates:**

| Script | Result | Updated |
|---|---|---|
| `landing-sections-design-2.cjs` | **104 / 0** | slot sequence (0 / 150 / 300 / 450ms; 12:45 struck at pop-in; no grey or strike step; selection 1.1s); row 1 one at a time; chalkboard rows from 3.45s / 3.75s, Place order 4.27s / 4.57s |
| `landing-sections-timing-1.cjs` | **36 / 0** | at 1440 the jump starts the row (~165ms) and social follows when devices ends (+2ms); the middle row one at a time; a longer wait on the scroll back up (a card still playing in view goes first) |
| `what-it-does-1-screens.cjs` | **61 / 0** | `CARD_MS`; the times mid-frame at 1.25s; check 4 rewritten from the stagger to one at a time in reading order (≤ 100ms after the one before ends) |
| `chalkboard-section-1-screens.cjs` | **132 / 0** | every timed frame 0.8s later (1.25 / 1.8 / 2.3 / 3.55 / 5.4s desktop; 1.8 / 3.3 / 5.8s phone) |
| `landing-sections-perf-1.cjs` | **100 / 0** | the RTL mid-animation chalkboard screenshot at 1.8s |
| `landing-preview-1-screens.cjs` | **44 / 0** | none |

**Check 8. git status.** Paths touched by this workstream:
- inside `components/public/landing/`, which is untracked: section-motion.ts, chalkboard-animator.ts, what-it-does-animator.ts, chalkboard-to-menu.module.css, what-it-does.module.css, WhatItDoes.tsx (comment);
- `scripts/landing-sections-sequence-1.cjs` (new); `scripts/landing-sections-design-2.cjs`, `landing-sections-timing-1.cjs`, `what-it-does-1-screens.cjs`, `chalkboard-section-1-screens.cjs` and `landing-sections-perf-1.cjs` (updated);
- `docs/landing-sections-sequence-1/` and this report;
- regenerated evidence under the other scripts' `docs/` folders (two old `row2-staggered-*.png` files in `docs/landing-sections-timing-1/` replaced by `row2-sequence-*.png`).

Notes:
- The `/dev` pages were not changed.
- `next.config.ts` shows `M` from the earlier phone-address change (`allowedDevOrigins`, your OK on 8 Dec), not from this work.
- Nothing was committed.

## 5. Not done

- **No real-iPhone run by me.** The visual-viewport measurement and the 3D turn and flip need a look on the phone (§6).
- **No production build** (not allowed). `section-motion.ts`, which the islands load with the first screen, now carries the coordinator, about 90 lines. Measure first-load JavaScript at the next production build.

## 6. Phone address to re-test

**http://hatchgrab.192.168.50.104.nip.io:3000/dev/landing-preview**

Single sections:
- http://hatchgrab.192.168.50.104.nip.io:3000/dev/chalkboard-section
- http://hatchgrab.192.168.50.104.nip.io:3000/dev/what-it-does

Things to try:
- scroll two cards into view: the lower waits for the upper;
- flick the playing card away: the next one starts at once;
- the chalkboard now pauses 0.8s before the camera comes in.

## 7. Manual delta (not applied: the reference manual is not in this prompt's file list)

> **Changelog V16.50 (or next free) — 8 December 2026 — ONE LANDING ANIMATION AT A TIME ON SCREEN; 12:45 FULL FROM THE START; A 0.8s PAUSE BEFORE THE CHALKBOARD CAMERA (background work; nothing on the live landing)**
> - landing-sections-sequence-1: `section-motion.ts` `playInTurn`, one page-level coordinator for every animated unit (the chalkboard stage, each feature card).
>   - A unit is ready when properly in view (≥ 90%, or ≥ 85% of a short viewport, held 150ms).
>   - It starts if nothing is playing, or the playing unit is under 10% visible.
>   - Ready units go in reading order (rows top to bottom, left to right), each when the one before ends or leaves the screen.
>   - A unit leaving the screen while playing finishes silently; a waiting unit leaving the screen drops out until it is ready again.
>   - Units carry `data-seq` (waiting / playing / done).
>   - It replaces the stagger (`whenInFullView`, `PLAY_STAGGER_MS`).
> - Collection times (the 17:28 mockup): slots pop in 0.3s each, 0.15s apart; 12:45 pops in already greyed and struck; the selection moves at 1.1s; ends 1.55s. This undoes design-2's slower 0.4s / 0.3s pop-in. `CARD_MS = [1550, 2400, 2100, 3400, 1950, 2920]`.
> - Chalkboard: a 0.8s pause before the camera; every later step +0.8s (desktop Place order 4.27s, phone 4.57s); lengths 4.62s / 4.92s; the phone face swap at 3.3s.
> - Checks: `scripts/landing-sections-sequence-1.cjs` 18/0; design-2 104/0; timing-1 36/0; what-it-does-1 61/0; chalkboard-section-1 132/0; landing-sections-perf-1 100/0; landing-preview-1 44/0; CLS 0.
>
> **Standing rule V16.47 ("new landing sections load in two steps"):** replace the timing-1 sentence with "Animated units play one at a time on screen through the page's coordinator (`playInTurn`): ready when properly in view; started in reading order when nothing playing is on screen."
> **§48, chalkboard subsection:** the timings above (+0.8s), the stage's turn through the coordinator.
> **§48, "The animated feature cards":** the coordinator replaces the stagger; the new times sequence.
> **Open item 70:** add `scripts/landing-sections-sequence-1.cjs` to the by-hand list; re-measure first-load JavaScript (the islands carry the coordinator) on a production build.
