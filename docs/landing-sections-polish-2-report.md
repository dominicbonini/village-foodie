# landing-sections-polish-2: the collection-times start state

8 December 2026 · branch batch-2 · **uncommitted** · background work only: nothing is on the live landing · no deploy · no database access · your dev server was not restarted. It is a follow-up to landing-sections-polish-1, with the same rules and allowed files.

## 0. Flags

**Nothing in the prompt arrived garbled, and no two of its instructions conflict.**

## 1. The bug and the fix

**Cause.** The slots' start colours (12:15 selected, 12:30 plain) were set only while a card was "armed". When the card started, those rules stopped applying. The selection's colour animations only hold their colours from 2.4s onwards (`forwards`, deliberately, so the bounce doesn't override the pop-in). So between the start and 2.4s, nothing set the slots' colours, and they showed their **final** colours. 12:30 popped in already selected, then flashed from plain back to selected when the selection "moved".

**Fix** (`components/public/landing/what-it-does.module.css`, one rule). The start colours now hold through the playing state too, until the selection moves:

```css
.card[data-state="armed"] .t0, .card[data-state="go"] .t0 { /* selected */ }
.card[data-state="armed"] .t1, .card[data-state="go"] .t1 { /* plain */ }
```

At 2.4s the `deselect` / `select` animations take over (an animation overrides these rules) and hold the final state. Nothing else changed: the timings, the final state and the coordinator are as in polish-1.

**The sequence now:**

| Time | What shows |
|---|---|
| 0s | 12:15 pops in **already selected** |
| 0.45s | 12:30 pops in **plain** |
| 0.9s | 12:45 pops in **greyed and struck** |
| 1.35s | 13:00 pops in **plain** |
| 2.4s | the highlight moves: 12:15 fades to plain, 12:30 turns selected with its small bounce |
| Final | 12:30 selected, 12:45 struck |

12:30 never shows the selected style before 2.4s.

**Once per visit.** The cards still play only once. On re-entry the card stays in its final state, because the coordinator marks it `done`.

## 2. Check results

**`node scripts/landing-sections-polish-2.cjs` (new) → 32 passed, 0 failed.** It runs in Chromium and WebKit, at 390 × 844 and 1440 × 1000, on `/dev/what-it-does`. Evidence is in `docs/landing-sections-polish-2/checks.json`; frames are `frame-<ms>-<width>-<engine>.png`.

**Frames.** The card's own animations are seeked to each moment. All four combinations of engine and width are identical:

| Frame | Slot opacity (12:15 / 12:30 / 12:45 / 13:00) | 12:15 border | 12:30 border | Proves |
|---|---|---|---|---|
| 0.2s | 0.57 / 0 / 0 / 0 | **orange** | plain | 12:15 popping in already selected; the rest hidden |
| 1.0s | 1 / 1 / 0.31 / 0 | **orange** | **plain** | 12:30 in and plain; 12:45 popping in, greyed and struck |
| 2.0s | 1 / 1 / 1 / 1 | **orange** | **plain** | all four in, nothing has moved yet |
| 2.6s | 1 / 1 / 1 / 1 | between | between, **scale 1.078** | the highlight moving, 12:30 bouncing |
| 3.0s | 1 / 1 / 1 / 1 | plain | **orange** | final state |

12:45 is greyed with its strike drawn in every frame where it's visible.

**Live play-through,** sampled every animation frame (about 200 frames to 3.3s):
- 12:30 carries the selected border in **0** frames before 2.4s;
- 12:15 carries it throughout until then;
- each changes colour **exactly once** (no flash);
- after 2.9s, 12:30 is selected and 12:15 plain.

**Final state:** all four shown, 12:30 selected, 12:15 plain, 12:45 greyed and struck.

**No replay:** scrolled away and back, the card stays in `go` and `done`, with 0 animations running, and still shows the final state.

**tsc and ESLint:** `npx tsc --noEmit` reports 0 errors; ESLint is clean on `components/public/landing/` and the new script.

**CLS:** **0.0000** scrolling the whole `/dev/landing-preview` at 390 and 1440, in both engines (`landing-sections-timing-1.cjs`).

**All section scripts pass, none needing an update:**

| Script | Result |
|---|---|
| `landing-sections-polish-1.cjs` | 46 / 0 |
| `landing-sections-sequence-1.cjs` | 18 / 0 |
| `landing-sections-design-2.cjs` | 104 / 0 |
| `landing-sections-timing-1.cjs` | 36 / 0 |
| `what-it-does-1-screens.cjs` | 61 / 0 |
| `chalkboard-section-1-screens.cjs` | 132 / 0 |
| `landing-sections-perf-1.cjs` | 100 / 0 |
| `landing-preview-1-screens.cjs` | 44 / 0 |

**git status.** This follow-up changed `components/public/landing/what-it-does.module.css` (untracked folder) and added `scripts/landing-sections-polish-2.cjs`, `docs/landing-sections-polish-2/` and this report.
- Evidence under the other scripts' `docs/` folders was regenerated.
- `next.config.ts` shows `M` from the earlier phone-address change, not from this work.
- Nothing was committed.

## 3. Not done

- No real-iPhone run by me. Please re-test at the address below.
- No production build (not allowed).

## 4. Phone address to re-test

**http://hatchgrab.192.168.50.104.nip.io:3000/dev/what-it-does**

Whole landing: http://hatchgrab.192.168.50.104.nip.io:3000/dev/landing-preview

## 5. Manual delta (not applied: the reference manual is not in this prompt's file list)

> **Changelog (fold into the polish-1 entry, or V16.52 if separate) — 8 December 2026 — collection times: the start state fixed.** 12:15 pops in selected, 12:30 plain, 12:45 greyed and struck, 13:00 plain; at 2.4s the highlight moves (12:15 plain, 12:30 selected with its bounce); 12:30 never shows selected before 2.4s.
> The cause was that the start colours applied only while "armed", while the selection's colour animations hold from 2.4s on, so the final colours showed in between. The start colours now also apply while the card plays.
> Check: `scripts/landing-sections-polish-2.cjs` 32/0 (frames at 0.2 / 1.0 / 2.0 / 2.6 / 3.0s at 390 and 1440; every-frame sampling; no replay on re-entry). All section scripts pass; CLS 0.
>
> **§48, "The animated feature cards" — a rule for the CSS:** "a state's start styles must hold through `data-state="go"` until the animation that changes them begins: an animation with `forwards` fill does not cover the time before its delay."
