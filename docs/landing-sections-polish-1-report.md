# landing-sections-polish-1: slower time slots; the capacity boxes and "Ordering paused" matching the slots

8 December 2026 · branch batch-2 · **uncommitted** · background work only: nothing is on the live landing · no deploy · no database access · your dev server was not restarted.

## 0. Flags

- **Nothing in the prompt arrived garbled, and no two of its instructions conflict.** The 18:14 mockup agrees with the prompt: slot pop-ins of 0.5s at 0 / 0.45 / 0.9 / 1.35s, the selection at 2.4s, and capacity boxes 64 × 34 at 15px / 500.
- **Your mid-work request is included.** "Ordering paused" now has the size of the time slots at **every width**: the slots' height, border, radius, text size and weight, and side padding. It shrinks with them. Before this it matched only on phones, and was larger on desktop.
- **A box is exactly as wide as the first slot (12:15).** The four slots aren't all the same width, because their digits differ: at 1440 they are 64.8, 67.7, 67.9 and 67.9px, and the box is 64.8px, matching the mockup's 64. Each box is sized from a hidden copy of the 12:15 text, so it is exactly as wide as that slot at every width.

## 1. What changed (`components/public/landing/`: `what-it-does.module.css`, `WhatItDoes.tsx`, `what-it-does-animator.ts`)

### Time slots, slower

This supersedes both earlier speeds (design-2's 0.4s / 0.3s and sequence-1's 0.3s / 0.15s).

| Step | When |
|---|---|
| 12:15 pops in | 0s, lasting 0.5s |
| 12:30 pops in | 0.45s |
| 12:45 pops in, **already greyed and struck** | 0.9s |
| 13:00 pops in | 1.35s |
| The selection moves 12:15 → 12:30 | **2.4s** |
| The card ends | **2.85s** |

The final state is unchanged. `CARD_MS = [2850, 2400, 2100, 3400, 1950, 2920]` (times was 1550).

### One "slot size" for the slots, the capacity boxes and words, and "Ordering paused"

**The size.** The full size is unchanged:
- 34px tall, 15px text at weight 500;
- 14px side padding, 10px radius, 8px gaps;
- a 1.5px #E5E7EB border.

**One source.** The grid of cards is now the size container. It works out the slot size once, from the times card's inner width, using the same shrink order as before:
1. gaps 8 → 6px and side padding 14 → 10px;
2. then height 34 → 32px;
3. then the text, never below 13px.

The slots, the capacity boxes and words, and "Ordering paused" all read that one set of values. (Before, the slots measured their own row, so nothing else could match them.)

**The capacity boxes are time slots:**
- the same height, border, radius, and text size and weight (15px, **500**; the digits were 700 before);
- the width of the 12:15 slot;
- the rolling digits travel one inner height per step (the slot height minus 3px of border: 31px, or 29px where the slots are 32px);
- each box is a fixed window, so nothing moves when they roll.

**The words.** "pizzas every" and "minutes" use the slot text size, with the slot gap between all four items: 8px, or 6px where the slots shrink.

**"Ordering paused"** has the slot's height (as a minimum, so a longer translation can wrap), border, radius, text and side padding, with a 10px dot and a 4px ring.

**What the old rules did.** The phone-only paused, box and 320px overrides from design-2 are gone; the slot size covers them.

**Resulting sizes** (box = the 12:15 slot):

| Width | Slot / box | Text | Gap / side padding | "Ordering paused" |
|---|---|---|---|---|
| 320 | 52.2 × 32 | 13px | 6 / 10px | 32px tall |
| 360 and 390 | 56.8 × 34 | 15px | 6 / 10px | 34px |
| 760 | 53.8 × 32 | 13.7px | 6 / 10px | 32px |
| 940 to 1440 | **64.8 × 34** | 15px | 8 / 14px | 34px |

## 2. Check results

**Check 1. tsc and ESLint:**
- `npx tsc --noEmit`: 0 errors.
- ESLint on `components/public/landing/` and every script touched: clean.

**Checks 2–4: `node scripts/landing-sections-polish-1.cjs` (new) → 46 passed, 0 failed.** It runs in Chromium and WebKit. Evidence is in `docs/landing-sections-polish-1/checks.json`; screenshots of the capacity card are `capacity-<width>-<engine>.png`.

**2 · Slot sequence (1440):**
- pop-ins at **0 / 450 / 900 / 1350ms**, 500ms each;
- 12:45 already struck as it appears, with no grey or strike animation;
- `deselect@2400`, `select@2400`;
- the card's last keyframe ends at **2850ms**, equal to `CARD_MS`, and `data-done` arrives 2851ms after the start;
- final state unchanged.

**3 · Boxes against a slot, at 320, 360, 390, 760, 1200 and 1440:**
- both boxes' height, width, border, radius and font equal the 12:15 slot's at every width;
- "Ordering paused" equals the slot's height, border, radius and font;
- the words are at the slot text size, with the slot gap between them;
- the counters show **4 and 10**.

**3 · No movement while the digits roll (1440 and 390):** boxes and words are in the same place and size before, mid-roll and after, and the layout shift during the roll is 0.0000, in both engines.

**4 · One at a time:** in row 1 at 1440, capacity starts **1–2ms after times ends**.

**Check 5. CLS and the existing scripts.** CLS is **0.0000** scrolling the whole `/dev/landing-preview` at 390 and 1440, in both engines (`landing-sections-timing-1.cjs`).

| Script | Result | Updated |
|---|---|---|
| `landing-sections-sequence-1.cjs` | **18 / 0** | times length 2850 |
| `landing-sections-design-2.cjs` | **104 / 0** | slot pop-ins 0 / 450 / 900 / 1350ms, selection at 2.4s; row 1 waits 2.85s |
| `landing-sections-timing-1.cjs` | **36 / 0** | times length 2850 |
| `what-it-does-1-screens.cjs` | **61 / 0** | `CARD_MS`; the times mid-frame at 2.55s |
| `chalkboard-section-1-screens.cjs` | **132 / 0** | none |
| `landing-sections-perf-1.cjs` | **100 / 0** | none (the pseudo-localised layout at 320 still fits) |
| `landing-preview-1-screens.cjs` | **44 / 0** | none |

**Check 6. git status.** Paths touched by this workstream:
- inside `components/public/landing/`, which is untracked: `what-it-does.module.css`, `WhatItDoes.tsx` (the two box sizers), `what-it-does-animator.ts` (`CARD_MS`);
- `scripts/landing-sections-polish-1.cjs` (new); `landing-sections-design-2.cjs`, `landing-sections-sequence-1.cjs`, `landing-sections-timing-1.cjs` and `what-it-does-1-screens.cjs` (updated);
- `docs/landing-sections-polish-1/` and this report;
- regenerated evidence under the other scripts' `docs/` folders.

Notes:
- The `/dev` pages were not changed.
- `next.config.ts` shows `M` from the earlier phone-address change (`allowedDevOrigins`, your OK on 8 Dec), not from this work.
- Nothing was committed.

## 3. Not done

- **No real-iPhone run by me.** Please re-test on the phone (§4).
- **No production build** (not allowed).

## 4. Phone address to re-test

**http://hatchgrab.192.168.50.104.nip.io:3000/dev/landing-preview**

Single section: http://hatchgrab.192.168.50.104.nip.io:3000/dev/what-it-does

## 5. Manual delta (not applied: the reference manual is not in this prompt's file list)

> **Changelog V16.51 (or next free) — 8 December 2026 — SLOWER TIME SLOTS; THE CAPACITY BOXES AND "ORDERING PAUSED" MATCH THE SLOTS AT EVERY WIDTH (background work; nothing on the live landing)**
> - landing-sections-polish-1 (the 18:14 mockup):
>   - Slots pop in 0.5s each at 0 / 0.45 / 0.9 / 1.35s; 12:45 appears already full; the selection moves at 2.4s; the card lasts 2.85s. This supersedes the 0.4/0.3s and 0.3/0.15s pop-ins. `CARD_MS = [2850, 2400, 2100, 3400, 1950, 2920]`.
>   - One "slot size" (34px, 15px / 500, 14px padding, 10px radius, 8px gaps, 1.5px #E5E7EB border), worked out once by the cards' grid as a size container, from the times card's width, with Dominic's shrink order (gaps and padding, height, text ≥ 13px).
>   - It is used by the time slots, the capacity boxes (the 12:15 slot's width — 64.8 × 34 on desktop — from a hidden copy of its text; digits roll one inner height per step, no shift), the capacity words (slot text size, slot gaps) and "Ordering paused" (Dominic, 8 Dec: the same size as the slots, at every width).
> - Checks: `scripts/landing-sections-polish-1.cjs` 46/0; sequence-1 18/0; design-2 104/0; timing-1 36/0; what-it-does-1 61/0; chalkboard-section-1 132/0; landing-sections-perf-1 100/0; landing-preview-1 44/0; CLS 0.
>
> **§48, "The animated feature cards":** replace the times sequence with the above; add the slot size (one set of values, the grid as container) and that the capacity boxes, words and "Ordering paused" use it.
> **Open item 70:** add `scripts/landing-sections-polish-1.cjs` to the by-hand list.
