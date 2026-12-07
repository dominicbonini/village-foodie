# chalkboard-section-2: Dominic's two decisions and the mid-width fix

7 December 2026 · branch `batch-2` · nothing committed, staged, pushed or deployed. No `next dev` / `next build` run, `.next` not touched, no `.env*` file opened, no database access. Still not on the landing page.

## 0 · Summary

- **Font (decision 1):** Caveat now loads late.
  - Its class goes on the chalkboard only when the section comes within 800 px of the viewport. So the 72.8 KB file is not fetched on the page's first load.
  - Until then (and permanently without JavaScript) the chalk is in the landing's body font, Public Sans, a little smaller.
  - The switch doesn't move anything: the board, scene and section heights are identical to the hundredth of a pixel before and after Caveat arrives.
  - With reduced motion the font still loads near the viewport.
- **Button contrast (decision 2):** every orange button's text is 19 px bold at every width.
  - Desktop "Place order" went from 18 px to 19 px. Both phone buttons are 19 px.
  - No zoom or scaling transform sits on them or any of their ancestors.
- **Mid-width (940–1199 px):** the CSS `zoom` is gone. A compact desktop row keeps text at its real size:

  | Part | Compact size |
  |---|---|
  | Board | 340 × 400 |
  | Gaps | 32 px |
  | Arrow | 80 px |
  | Card | 360 px |
  | Camera | 104 × 80 |
  | Card dishes | 16 px |
  | Button text | 19 px bold |
  | Chalk dishes | 24 px |
  | MENU | 40 px |

  Checked at 940, 1000, 1100, 1199, 1200 and 1440 px: no sideways scroll, nothing overlapping, the camera on screen.
- **Checks:**

  | Check | Result |
  |---|---|
  | `tsc` | 0 errors |
  | ESLint, my files | clean |
  | `curl` of the preview | **200** (your server was running) |
  | Screenshot script, **server mode** | **120 passed, 0 failed** |
  | Screenshot script, standalone mode | 112 passed, 0 failed |
  | `git status` | only my files |

  Server mode includes the real "Upload my menu" pop-up opening from all three entry points.

## 1 · Flags

- **Nothing in the prompt arrived garbled, and no instructions contradicted each other.**
- **I edited only the five files chalkboard-section-1 created.** I also added the report and refreshed screenshots in `docs/chalkboard-section-1/`, the script's own output folder.
- **The preview page has a new option: `/dev/chalkboard-section?below=1`.** It adds a 2400 px spacer above the section, so it loads far below the fold, as it will on the landing. The script uses it to watch the font requests. Without the option, the page is as before.
- **No-JS visitors keep the body font**, as you allowed. The server HTML carries `data-chalk="0"`.
- **The body-font fallback is a little smaller**, because Public Sans is much wider than Caveat at the same size:

  | Width | Fallback | With Caveat |
  |---|---|---|
  | Desktop | 22 px | 28 px |
  | Compact row | 19 px | 24 px |
  | Phone | 18–22 px | 22–28 px |

  Each chalk line keeps a fixed line height, so the size change moves nothing. Checked in both engines at 1440, 1100, 940, 390 and 320 px: every dish fits on one line, with nothing cut off. A name never wraps; an ellipsis is only a last resort and never triggered.
- **One section-1 rule changed to meet "card dish text never below 16 px".** Below 360 px the card dishes were 15 px. They're now 16 px, with a tighter card padding (22/18 px), so "The Monster Burger £12.00" still fits on one line at 320 px.
- **Browsers without `IntersectionObserver`** (very old ones) switch Caveat on straight after mount.
- **The other session changed files during this run.** `git status` now also shows `app/(app)/admin/page.tsx`, `scripts/demo-2-screens.cjs`, `scripts/demo-2.cjs`, `scripts/fixtures/demo-kitchen-2-all.json` and `docs/demo-kitchen-4/`. None of those are mine.

## 2 · What changed

### `components/public/landing/ChalkboardToMenu.tsx`

- A second `IntersectionObserver` with `rootMargin: '800px 0px'`, separate from the animation's and independent of the motion setting.
  - When the section first comes within 800 px of the viewport, it sets `chalk`. That adds `.chalk` and Caveat's class to the board, and `data-chalk="1"` to the section.
  - A browser downloads a web font only when text using it is laid out, so the Caveat file is fetched then and not before.
- The header comment records the decision (an agreed exception to §87.1, loaded late).

### `components/public/landing/chalkboard-to-menu.module.css`

- **Chalk sizes:** the base sizes are the body-font fallback, and `.chalk` gives the Caveat sizes. Line heights and the frame size are fixed. Dish names are `nowrap`, with an ellipsis only as a last resort.
- **`.orderBtn`:** 19 px at every width, with a comment stating the WCAG large-text reason.
- **`zoom` removed;** a new `@media (min-width: 940px) and (max-width: 1199.98px)` block holds the compact row:

  | Part | Compact value |
  |---|---|
  | Board frame | 340 × 400, padding 22 |
  | MENU | 40 px |
  | Underline | 140 px |
  | Chalk dishes | 19 px fallback / 24 px Caveat, line height 30 px |
  | Gaps | 32 px |
  | Arrow | 80 × 38 |
  | Card | 360 px, padding 24, gaps 8 |
  | Card title | 18 px |
  | Card rows | 40 px tall, 16 px text |
  | Button | 50 px tall, 19 px bold |
  | Camera | 104 × 80, at left −42 px, top 50% − 200 − 54 px |

  At 940 px the row is 844 px inside 892 px of content. The camera overhangs 42 px into the 24 px side margin plus the page padding, so it stays on screen, 6 px from the edge.
- **Phones:** fallback chalk at `clamp(18px, 5.6vw, 22px)`, Caveat at `clamp(22px, 7.2vw, 28px)`. Below 360 px, card dishes are 16 px (§1).

### `app/(app)/dev/chalkboard-section/page.tsx`

- Reads `searchParams` (with React's `use`).
- `?below=1` renders the 2400 px spacer above the section.

### `scripts/chalkboard-section-1-screens.cjs`

New checks, in both modes and both engines (Chromium, WebKit):

- **A · Font timing**, at 1440, 1100 and 390 px, plus 1440 px with reduced motion. The page is loaded with `?below=1` and every font request is recorded.
  - After the page has loaded and 1.5 s more: the Caveat file has NOT been requested, and `data-chalk` is `0`.
  - Then the page scrolls until the section is 600 px below the viewport, inside the 800 px margin and still out of sight. The Caveat file must be requested and loaded, with `data-chalk="1"`.
  - Server mode reads the Caveat file addresses from the page's own `@font-face` rules (resolved against the stylesheet).
  - The heights of the frame, board, scene and section must be identical before and after.
- **B · Final states** at 1920, 1440, 1200, 1199, 1100, 1000, 940, 390 and 320 px:
  - no sideways scroll;
  - from 940 px: no overlap between board, arrow and card; the camera on screen and clear of them; every chalk and card line on one line; card dishes at least 16 px;
  - at 390, 940, 1100 and 1440 px: every orange button at least 19 px and 700, with the product of every zoom and scale on it and its ancestors equal to 1.
- **The pop-up:** in server mode, Choose Photo, a click on the upload box and Place order must each open the real pop-up (`.hg-demo-modal [role=dialog][aria-modal=true]`), as a direct child of `body`. Escape closes it.
- **Kept from section 1:** reduced motion stays static; the phone's final state; armed out of view, then "go"; the flash frame at 1.0 s; mid-flip at 1.9 s; both end states.
- **Two of my own test bugs fixed during the run:**
  - the `@font-face` addresses are relative to the stylesheet (`../media/…`), not the page;
  - Next's CSS-module class names all contain "chalkboard", so a `[class*="board"]` selector matched the whole section. The board is now found as the frame's first child.

## 3 · Check results

| # | Check | Result |
|---|---|---|
| 1 | `npx tsc --noEmit` (whole project) | exit 0, **0 errors**; no errors in others' files either |
| 1b | ESLint on my 4 code files | clean. The new no-observer fallback first tripped `react-hooks/set-state-in-effect`; it now sets state in a `setTimeout` callback. |
| 2 | `curl http://localhost:3000/dev/chalkboard-section` | **200**; `?below=1` also 200. Server HTML: `data-phase="final"`, `data-chalk="0"`. |
| 3 | Script, **server mode** (`node scripts/chalkboard-section-1-screens.cjs`) | **120 passed, 0 failed** (60 per engine) |
| 3 | Script, standalone mode (`--standalone`) | **112 passed, 0 failed** (the same checks without the font-address and real-pop-up parts) |
| 3a | Caveat not requested before the section nears the viewport | ✓ 8/8 (4 cases × 2 engines) |
| 3b | Caveat requested and loaded once within 800 px | ✓ 8/8, including reduced motion |
| 3c | No height change when Caveat arrives | ✓ 8/8: frame, board, scene and section identical |
| 3d | Orange buttons ≥ 19 px / 700, no zoom or scale (390, 940, 1100, 1440) | ✓ 8/8: "Choose Photo" and "Place order" both 19 px / 700 everywhere |
| 3e | No sideways scroll (320, 390, 940, 1000, 1100, 1199, 1200, 1440, 1920) | ✓ 18/18 |
| 3f | 940–1440: no overlap, camera on screen, one-line text, card dishes ≥ 16 px | ✓ |
| 3g | REAL pop-up from Choose Photo / the upload box / Place order, portaled to body | ✓ 6/6 |
| 4 | `git status --short` | My paths are still exactly `app/(app)/dev/chalkboard-section/`, `components/public/landing/`, `docs/chalkboard-section-1/` and `scripts/chalkboard-section-1-screens.cjs` (all untracked), plus this report. Every other difference is the other session's (§1). |

Layout figures (server mode, Chromium; WebKit identical):

| Width | Row | Board | Chalk dishes / MENU | Card dishes | Camera left–right |
|---|---|---|---|---|---|
| 1920 | full | 400 × 460 | 28 / 46 px | 17 px | 362–490 px |
| 1440 | full | 400 × 460 | 28 / 46 px | 17 px | 122–250 px |
| 1200 | full | 400 × 460 | 28 / 46 px | 17 px | 2–130 px |
| 1199 | compact | 340 × 400 | 24 / 40 px | 16 px | 135.5–239.5 px |
| 1100 | compact | 340 × 400 | 24 / 40 px | 16 px | 86–190 px |
| 1000 | compact | 340 × 400 | 24 / 40 px | 16 px | 36–140 px |
| 940 | compact | 340 × 400 | 24 / 40 px | 16 px | 6–110 px |

PNG paths (server mode, in `docs/chalkboard-section-1/`; each in `-chromium.png` and `-webkit.png`):

| File | What |
|---|---|
| `final-1440-…`, `final-1200-…`, `final-1199-…`, `final-1100-…`, `final-1000-…`, `final-940-…`, `final-390-…` | Final states |
| `flash-1440-…` | The camera flash at about 1.0 s |
| `flip-390-…` | Mid-flip at about 1.9 s. The WebKit one is flat, because headless WebKit draws no 3D (section-1 report). |
| `popup-1440-…` | The real "Upload my menu" pop-up, opened from Choose Photo |
| `checks.json` | Every check, with the font evidence |

Standalone mode writes the same names with the prefix `standalone-` (no `popup-`), plus `standalone-checks.json`.

## 4 · Font timing evidence (server mode, `?below=1`)

- Times are from the start of navigation.
- The "other" font files are the landing's own: Archivo and Public Sans, plus one more in WebKit.
- The Caveat file is the latin one that next/font self-hosts: `3679aa72a9b9035f-s.0h6ig86gwutp4.woff2`.

| Engine | Case | Section below the fold at load | Font files at load | Caveat requests before the scroll | Scrolled to 600 px below | Caveat requested | Heights before = after |
|---|---|---|---|---|---|---|---|
| Chromium | 1440 | 1468 px | 3 | **0** | 2554 ms | 2775 ms | section 1159.77, frame 460, board 428, scene 537 ✓ |
| Chromium | 1100 | 1468 px | 3 | **0** | 2334 ms | 2549 ms | 1097.27 / 400 / 368 / 474.5 ✓ |
| Chromium | 390 | 1568 px | 3 | **0** | 2409 ms | 2653 ms | 965.33 / 512 / 484 / 512 ✓ |
| Chromium | 1440, reduced motion | 1468 px | 3 | **0** | 2342 ms | 2348 ms | 1159.77 / 460 / 428 / 537 ✓ |
| WebKit | 1440 | 1468 px | 4 | **0** | 2960 ms | 3076 ms | ✓ (same figures) |
| WebKit | 1100 | 1468 px | 4 | **0** | 2791 ms | 2894 ms | ✓ |
| WebKit | 390 | 1568 px | 4 | **0** | 2780 ms | 2896 ms | ✓ |
| WebKit | 1440, reduced motion | 1468 px | 4 | **0** | 2783 ms | 2790 ms | ✓ |

- The file comes only from the scroll, never from the page load. On the landing, a visitor who never scrolls to within 800 px of the section never downloads it.
- Cost when it does load: **72.8 KB, one file**. Google serves Caveat as one variable font, so weights 500 and 700 share it.

## 5 · What I couldn't do

- **Safari's real 3D flip** still can't be seen headless; it needs a check on a real iPhone (unchanged from section 1).
- **A dropped photo is still not passed into the pop-up.** That needs a demo-file edit, which is outside the files I may edit. The drop opens the pop-up, and the visitor picks the photo again there.

## 6 · Manual delta (for the reference manual later; I did not edit it)

- **§87.1, decision (Dominic, 7 Dec 2026): Caveat is an agreed exception to the landing's font budget** ("≤ 2 families / 3 files"), on condition that it loads late.
  - The chalkboard section applies Caveat's class only when the section is within 800 px of the viewport (`IntersectionObserver`, `rootMargin: '800px 0px'`, whatever the motion setting). So its single 72.8 KB variable file (500 + 700, latin) is never part of the first load.
  - Before that, and permanently without JavaScript, the chalk is in the body font at smaller sizes, with fixed line heights and a fixed board, so the switch moves nothing.
  - Proof: `scripts/chalkboard-section-1-screens.cjs` section A (network watch, before/after heights).
- **§48 / accessibility, decision (Dominic, 7 Dec 2026): the brand orange `#F26B1D` stays with white text (3.05:1), on condition that every orange button's text is at least 19 px and bold (700) at every width.** That makes it WCAG AA large text, which needs 3:1.
  - Never scaled below that by `zoom` or a transform.
  - The script checks the computed size and weight, and the product of every zoom and scale up the tree, at 390, 940, 1100 and 1440 px.
  - (The landing's older orange buttons, `--orange #EF8B2C`, are 2.50:1 and are not covered by this decision.)
- **§48, the chalkboard section's widths:**

  | Width | Layout |
  |---|---|
  | ≥ 1200 px | The full row (board 400 × 460, arrow 120, card 460, gaps 56) |
  | 940–1199 px | A compact row at real text sizes (board 340 × 400, arrow 80, card 360, gaps 32, camera 104 × 80; card dishes 16 px, button 19 px) |
  | < 940 px | The phone flip card |

  No CSS `zoom`: it shrank the text below the sizes the contrast decision needs.
- **The preview's test option:** `/dev/chalkboard-section?below=1` adds a 2400 px spacer above the section, for below-the-fold checks.
- **Test gotchas (in addition to section 1's):**
  - In Next dev, a stylesheet's `@font-face` `src` is relative to the stylesheet (`../media/…`). Resolve it against the sheet's `href`, not the page's.
  - Next's CSS-module class names contain the file name, so `[class*="board"]` also matches everything in `chalkboard-to-menu.module.css`. Select by a structural path, or by a class name that doesn't occur in the file name.
- **Still to do when the section goes on the landing:**
  - move `CHALKBOARD_COPY` into the message files;
  - pass `money` from the country's settings;
  - load it with `next/dynamic` below the hero;
  - check the flip on a real iPhone;
  - list the script in the sweep's by-hand list in `scripts/harnesses.json`.
