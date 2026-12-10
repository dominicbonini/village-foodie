# landing-capture-1: the phone-camera "See your menu live" section, and the hero's full 17:45 slot

9 December 2026 · branch batch-2 · **uncommitted** · background work only: the live landing page is unchanged (0 differing pixels, §3) · no deploy · no database access · your dev server was not restarted.

## Decisions for Dominic

Nothing is blocking. Four calls I made where the prompt and the mockups pointed different ways, or the prompt was silent. Each is easy to reverse:

1. **The paragraph stays as built.** "Drop a photo of your trailer chalkboard or printed board right here." The mockup shows a reworded one ("Snap a photo of your chalkboard or printed menu and watch it turn into a menu customers can order from."), but item 1 says "as built". That rewording is still waiting for approval (open item 79), and it is a one-line change in `chalkboard-copy.ts` if you want it.
2. **The button reads "Choose Photo"** (the existing key, per item 5's "reuse existing keys"). The mockup and the prompt say "Choose photo". Say if you want the lower-case p.
3. **The phone's "Place order" is part of the drawing, not a button.**
   - The old side card's "Place order" opened the upload pop-up. The new one sits inside the tilted phone with the rest of the screen, which is decorative (one `role="img"`, aria-hidden inside), as in the hero.
   - The section's working buttons are the drop zone ("click to browse") and, on phones, "Choose Photo".
4. **The hero no longer holds the page's other animations back once its devices are scrolled past.** See §0. This is a small change to the play coordinator, and the hero is the only thing that uses it.

## 0. Flags

- **Nothing arrived garbled. Two places where the mockup and the prompt differ; I followed the prompt:**
  - **3D.** The mockup's viewfinder board drifts with `perspective(600px) rotateX(…)`, a 3D transform. Item 6 says no 3D transform may remain. The drift is drawn in 2D (rotate −3° → −1.5° → −1° and the same small sideways moves); it looks the same at this size. The stylesheet has no `rotateX/Y`, `perspective`, `preserve-3d` or `backface-visibility` (checked).
  - **The paragraph and "Choose Photo"** (Decisions 1–2).
- **The orange button rule wins over the mockup.** The phones' "Choose Photo" is 19px bold, not the mockup's 18px (the standing rule: every orange button 19px bold, 3.05:1).
- **The coordinator fix (Decision 4).**
  - In `/dev/landing-preview` at 1440 × 1000, with the chalkboard visual centred, about 124px (10.7%) of the unplayed hero still shows, and its devices are cut off at the top. The coordinator's priority rule ("while the hero has not played and is ≥ 10% on screen, nothing else starts") then held the chalkboard back indefinitely: the hero can't play there, and the chalkboard waited.
  - `section-motion.ts` gained one option, `blocks` (a priority unit's own "am I still holding the others back?" test). `HeroIsland.tsx` uses it: the hero holds others back only while ≥ 10% on screen **and** its devices are not scrolled past (their top not above the viewport's top).
  - Scrolled back up, the hero still plays first, and nothing else changes for it (hero-4's script passes 63/0 with this in).
- **Chromium reports the drop zone's 1.5px border as "1px"** at device-pixel ratio 1 (it snaps borders to whole device pixels). The stylesheet says 1.5px, and the check reads both.
- **Two fixes found by the checks** (the same CSS-module trap as in hero-3: a class with no rule is not emitted):
  - `screenFlash` now has a rule of its own;
  - the script uses exact module classes, because every class in this module contains "chalkboard-to-menu", so `[class*="menu"]`-style selectors match everything.
- **Caveat's slanted last letter** ("Wrap", "Milkshake") was clipped at the dish name's edge, so the name cell now has 2 design px of room.

## 1. What changed

**A — the "See your menu live" section** (`ChalkboardToMenu.tsx`, `chalkboard-to-menu.module.css`, `chalkboard-animator.ts`, `chalkboard-copy.ts`, comments in `ChalkboardIsland.tsx` / `ChalkboardDropZone.tsx`):

1. **Layout.**
   - **Desktop (≥ 940px):** the text column at the start (eyebrow, heading and paragraph as built, then the drop zone), 520px. The visual sits at the end, 600 × 560 design px:
     - the real chalkboard at 0, 70 (× 1.95);
     - the phone at x 322 (× 1.05), tilted −3°, just over the board's end-side frame. Every price on the real board stays clear of the phone (checked at every width).
   - **Below 940px:** text, the full-width "Choose Photo" button (up to 480px), then the visual at 350 × 365 design px (the board × 1.1, the phone × 0.7 at x 176), up to 440px wide. At 390 it is 350 wide, as the mockup.
   - Both visuals are one drawing: sizes are `calc(<mockup px> * var(--k))`, and the tokens are `--cap-*` (positions, scales, tilt, text sizes).
2. **The board:** the existing style (brown frame, black board, "MENU" in Caveat) with **eight dishes**: Classic Burger £12, Loaded Fries £8, Taco Trio £10, Corn Dog £6, Halloumi Wrap £9, Onion Rings £5, Churro Bites £6, Milkshake £5. Prices go through `formatMajor` (`chalkboard-copy.ts` updated).
3. **The phone screen** (transform / opacity / filter only), timed exactly as the mockup:
   - **0.1–0.9** the phone rises 70px, from 4° (fading in), already on the camera: a black screen, the board filling the viewfinder, "PHOTO", shutter, gallery square and switch-camera icon;
   - **0.8–2.2** the hand-held drift; **1.6** yellow focus corners lock;
   - **2.15** a tap on the shutter, **2.25** it presses; **2.3** a white flash on the phone screen **and** on the real board; **2.45** the photo in the gallery square;
   - **2.6** the viewfinder dims, **2.65** "Reading your menu…", **2.7–3.8** the orange scan line;
   - **3.9–4.45** "Your menu" slides up: the eight rows (name, £12.00 … via the money formatter, an outlined "Add") from 4.3s, 0.1s apart, then the orange "Place order" (5.2s);
   - it stops there, ending at 5.55s.
4. **The drop zone (desktop):** one line — the camera icon, "**Drag your menu photo here** or click to browse" (the link is the `<DemoCta>` button styled as a link):
   - 60px tall, a solid 1.5px #F2C4A5 border, 14px radius, white;
   - no dashes, no "chalkboard";
   - the same behaviour: a click or a drop anywhere on it opens the upload pop-up.
5. **New words in `chalkboard-copy.ts`:** "Reading your menu…", "PHOTO", "Add", the drop line (`drop.lead` / `or` / `link`) and the visual's label.
   - **Reused:** `cardTitle` (now "Your menu", was "YOUR MENU"), `orderButton` "Place order", `boardTitle` "MENU" (also the small label on the phone's page) and `uploadButton` "Choose Photo".
   - `uploadText` and the old camera's label are gone.
6. **Removed:** the board turn, the separate camera with its star flash, the arrow, the side menu card and the phone flip. No 3D transform remains.
7. **Loading and play:**
   - **Unchanged two-step rule:** a server END state; the island switches on Caveat and imports the animator within 800px.
   - **The play rule:** the visual plays once per visit through the coordinator, only when the **whole board-and-phone visual has been ≥ 99% in view for 400ms** (taller than the viewport: the coordinator's 85% rule).
   - **Reduced motion / Save-Data / 2G:** the END state (the menu on the phone), no animator.
   - **Languages:** `locale`, `dir` and `copy` props as before. RTL puts the phone on the board's left, tilted the other way, with the text column at the start (right). `contain-intrinsic-size` estimates: 768px desktop, 800px phones (measured).

**B — the hero** (`hero.module.css`, a `hero-copy.ts` comment):

8. **The 17:45 slot on the phone's dish screen is full from the start** in both drawings: #F9FAFB, #9CA3AF text, a #F3F4F6 border, struck through, matching the feature cards' full slot. Nothing else changed.

**Plus:**
- `section-motion.ts`: the `blocks` option (§0);
- `HeroIsland.tsx`: `heroBlocks`.

## 2. Check results

`node scripts/landing-capture-1-screens.cjs` → **52 passed, 0 failed** (Chromium and WebKit). Screenshots are in `docs/landing-capture-1/`.

| Check | Result |
|---|---|
| Pages | `/dev/chalkboard-section` (also `?dir=rtl`, `?pseudo=1`, `?below=1`), `/dev/landing-preview`, `/dev/hero-section`: all 200 |
| Server HTML | the END state (`data-phase="final"`), with all the new parts and none of the old (camera drawing, arrow, card, flip faces, "YOUR MENU", "chalkboard photo"); no 3D in the stylesheet |
| 1440 / 768 / 390 | desktop: the text at the start, the visual 600 × 560 at the end, the drop zone one line, 60px, the #F2C4A5 border, 14px, white. 768 / 390: stacked, Choose Photo, no drop zone, the visual's ratio 350 : 365. All widths: 8 dishes, **every price clear of the phone**, the phone at −3°, no sideways scroll. |
| Frames at 0.5 / 2.35 / 3.2 / 6s (1440 and 390) | **0.5s:** the phone rising (opacity 0.95, a few px low), the menu page down. **2.35s:** the flash on the phone **and** the board (0.59 each), focus locked. **3.2s:** "Reading your menu…", the scan line part-way, the viewfinder at `brightness(0.6)`, the photo in the gallery. **6s:** the menu page up, 8 rows and Place order shown, the scan gone. |
| Reduced motion (1440, 390) | the END state; no animator fetched |
| **1440 × 700** | 50% of the visual in view for 1.5s: still "armed"; a 150ms pass through full view: still "armed"; fully in view: **plays 406ms later** (both engines) |
| Caveat and the animator | `?below=1`: **no Caveat file and no animator at load**; within 800px both arrive |
| CLS (Chromium) | **0** scrolling to the section and playing it, Caveat's arrival included (1440, 390) |
| RTL | the phone on the board's left, the text at the start; no sideways scroll; nothing outside the section (1440, 390) |
| `?pseudo=1` | no sideways scroll; nothing outside the section (1440, 390) |
| `/dev/landing-preview` (1440, 768, 390) | the new section is there and plays when fully in view (with the hero fix, §0); no sideways scroll |
| Hero 17:45 | full in both drawings: `rgb(249, 250, 251)` / `rgb(156, 163, 175)` / `rgb(243, 244, 246)` / line-through |
| **Live landing unchanged** | `http://hatchgrab.localhost:3000/uk` at 1440 and 390: the same size and **0 differing pixels** |

**`landing-hero-4-screens.cjs`, re-run after every change here:** **63 passed, 0 failed.** It needed no edit: its checks don't read the 17:45 slot's style.

**The other landing scripts, re-run:**
- `landing-preview-1-screens` 44 / 0
- `what-it-does-1-screens` 61 / 0
- `landing-sections-polish-1` 46 / 0
- `landing-sections-polish-2` 32 / 0

**Superseded by this round for the chalkboard** (they encode the old turn / flip / card section, or its old 90% play rule, and now fail or stop on it):
- **`chalkboard-section-1-screens.cjs`** stops at its first state read (the flip faces).
- **`landing-sections-design-2.cjs`** stops in its chalkboard measurements (the 280 × 370 flip card, the six-row card).
- **`landing-sections-perf-1.cjs`** passes 42 checks, then stops at the chalkboard's card. Its load-order and Caveat checks are repeated in landing-capture-1.
- **`landing-sections-timing-1.cjs`** 11 passed, 2 failed: the chalkboard's old 90% / 150ms rule, now 99% / 400ms by design. It then stops at the phone flip-card sizes.
- **`landing-sections-sequence-1.cjs`** passes 6 checks, then stops on the old chalkboard.

timing-1, perf-1 and sequence-1 also covered the "What it does" cards. Those cards are unchanged and still checked by what-it-does-1 and polish-1/2 (passing).

**tsc and ESLint:** `npx tsc --noEmit` reports 0 errors. ESLint is clean on `components/public/landing/`, the dev page and the new script.

**Files changed** (all untracked, inside this brief's list):
- `components/public/landing/`: `ChalkboardToMenu.tsx`, `chalkboard-to-menu.module.css`, `chalkboard-animator.ts`, `chalkboard-copy.ts`, `ChalkboardIsland.tsx` (comment), `ChalkboardDropZone.tsx` (comment), `hero.module.css`, `hero-copy.ts` (comment), `HeroIsland.tsx`, `section-motion.ts`
- `scripts/landing-capture-1-screens.cjs` (new)
- `docs/landing-capture-1/` and this report

The dev page `/dev/chalkboard-section` needed no change. Nothing was committed.

## 3. Not done

- **No real-iPhone or Figma pass.** Sizes stay as `--cap-*` tokens and mockup px.
- **The five superseded scripts are not rewritten** (the list above). `landing-capture-1-screens.cjs` is the section's check now.
- **No production build** (not allowed).

## 4. Phone address to re-test

- **http://hatchgrab.192.168.50.104.nip.io:3000/dev/chalkboard-section**: scroll until the board and phone are fully on screen; it plays after 0.4s. Add `?dir=rtl` to see it mirrored.
- **http://hatchgrab.192.168.50.104.nip.io:3000/dev/hero-section**: the full 17:45 slot.

## 5. Manual delta (not applied: the reference manual is not in this brief's file list)

> **Changelog (next free) — 9 December 2026 — "SEE YOUR MENU LIVE" BECOMES A PHONE PHOTOGRAPHING THE CHALKBOARD; THE HERO'S 17:45 SLOT FULL (background work).**
> - landing-capture-1 (phone-capture-mockup-desktop / -mobile.html):
>   - **layout:** the text column + the real chalkboard (eight dishes, Caveat) with a −3° phone over its end-side frame; on phones, stacked with "Choose Photo";
>   - **the phone:** camera view → focus → shutter → flash on phone and board → "Reading your menu…" + scan line → "Your menu" (eight rows, £12.00 …, "Add", "Place order"); 5.55s;
>   - **the drop zone:** one solid-bordered line, "Drag your menu photo here or click to browse";
>   - **removed:** the board turn, the camera drawing, the arrow, the side card and the phone flip — no 3D transforms;
>   - **play rule:** the visual ≥ 99% in view for 400ms, through the coordinator.
> - The hero's 17:45 slot is shown full (the v5 mockups).
> - `section-motion.ts` `blocks`: the unplayed hero holds others back only while its devices aren't scrolled past.
> - Checks: `scripts/landing-capture-1-screens.cjs` 52/0; hero-4 63/0; the live landing unchanged.
> - **Superseded for the chalkboard:** chalkboard-section-1, landing-sections-design-2, -perf-1, -timing-1 and -sequence-1.
> - Open items:
>   - 79 → built (approve the paragraph rewording, and "Choose photo" vs "Choose Photo");
>   - item 70's chalkboard bullets: the flip check is obsolete (no 3D);
>   - mark the five scripts superseded in the by-hand list.
