# chalkboard-section-1: the "chalkboard to live menu" section, built standalone

7 December 2026 · branch `batch-2` · nothing committed, staged, pushed or deployed. No database access, no `.env*` file opened, no `next dev` or `next build` run, `.next` not touched. Not on the landing page.

## 0 · Summary

- **Built:** the section as a standalone client component with its CSS-only animations, plus a dev-only preview at `/dev/chalkboard-section`. Every existing file is untouched; only new files were created.
- **The buttons:**
  - "Choose Photo", a click or a dropped file on the desktop upload box, and "Place order" all open the existing "Upload my menu" pop-up.
  - They use the same `DemoCta` component as the header's button. No demo file was edited.
- **Checks:**

  | Check | Result |
  |---|---|
  | 1 · `tsc` (whole project) | 0 errors |
  | ESLint, my files | clean |
  | 2 · curl of the preview | skipped: your server on port 3000 wasn't running |
  | 3 · screenshot script against your server | skipped, same reason |
  | 3 · the same script in standalone mode | 30 passed, 0 failed, Chromium and WebKit |
  | 4 · `git status` | only my new files added |

  Standalone mode renders the real component in a browser without a Next server.
- **Two decisions are yours (§1):**
  1. Caveat would make a third font family on the landing, against the 2-family budget.
  2. White text on the orange `#F26B1D` is 3.05:1, below the 4.5:1 you asked for.

  I built both exactly as specified, and each is a one-line change.
- **Font cost:** Caveat 500 + 700 (latin) is one 72.8 KB file. Google serves Caveat as a single variable file, so both weights share it.

## 1 · Flags and decisions

- **Nothing in the prompt arrived garbled.**
- **Decision 1: the font budget.** §87.1 allows "≤ 2 font families / 3 font files" for the landing redesign.
  - The landing already loads three families: Archivo (headings), Public Sans (body) and Courier Prime (not preloaded), in `components/landing/MarketingFrame.tsx`.
  - The brief says to use the landing's existing fonts for headings and body, and to add Caveat for the chalk. Doing all of that means 4 families on the landing, or 3 inside this section alone.
  - I used Caveat as specified, because nothing goes on the landing in this workstream.
  - Before the landing redesign, one of these has to give:
    - drop Courier Prime and/or Public Sans in the redesign;
    - draw the chalk in Archivo, which would lose the chalk look;
    - or accept 3 families.
- **Decision 2: contrast on the orange buttons.** White on `#F26B1D` is **3.05:1**, short of the brief's 4.5:1.
  - Under WCAG AA, text that is at least 18.66 px and bold only needs 3:1. So "Choose Photo" (19px/700) passes AA, but "Place order" (18px/700) is just under that size and fails.
  - For comparison, the landing's existing orange buttons are 2.50:1.
  - I kept your colours. Possible fixes:
    - a darker orange: `#C2410C`, the eyebrow colour, is 5.2:1;
    - or "Place order" at 19 px.
- **Your server on port 3000 wasn't running** (curl got no answer, three times during the session). As instructed, I didn't start one, and I skipped check 2 and the server run of check 3.
  - The screenshot script has an extra `--standalone` mode, used for all screenshots in this report. It works like `countries-screenshots.cjs`:
    - The real component and its CSS module are bundled with esbuild, inside the landing's real `landing.css` / `.hg-landing`.
    - The page is served from a throwaway local server, with Archivo, Public Sans and Caveat from Google Fonts.
    - The demo pop-up is a stand-in that records that it opened.
  - Once your server is up: `node scripts/chalkboard-section-1-screens.cjs` takes the same shots against `/dev/chalkboard-section`, with the real pop-up.
- **Safari's 3D flip can't be checked headless.** Playwright's headless WebKit doesn't draw 3D transforms at all. A 10-line test page with nothing of mine showed the same. So the WebKit mid-flip frame shows a flat card.
  - The CSS uses the standard pattern:
    - perspective on the stage;
    - `preserve-3d` with the `-webkit-` prefix;
    - `backface-visibility: hidden` with the `-webkit-` prefix;
    - a transform on each face.
  - The side that isn't showing is also `visibility: hidden`, switched at the flip's midpoint. A browser that draws no 3D still shows the right side and never the other side's edges. Before that fix, WebKit showed the chalkboard's frame round the menu card's corners.
  - **Please check on a real iPhone.**
- **A file dropped on the upload box isn't passed to the pop-up.** Passing it would mean editing the demo files. The drop opens the pop-up, and the visitor chooses the photo again there.
- **The desktop row doesn't fit at 940 px with the specified sizes.** It's 1092 px wide, plus 52 px of camera past the board. So between 940 and 1199 px the row is scaled with CSS `zoom` in three steps (0.78 / 0.83 / 0.92). `zoom` changes the layout, so nothing scrolls sideways (checked at 939, 940, 1000, 1100, 1199, 1200 and 1920 px). At 940 px the card text is about 13 px.
- **The phone menu card's sizes weren't specified; I chose them.**
  - It fills the 512 px stage: padding 24/22, 40 px rows, 8 px gaps, a 50 px button. At 46 px with the desktop sizes, it wouldn't fit.
  - Below 360 px the rows are slightly tighter (15 px text), so "The Monster Burger £12.00" stays on one line at 320 px.
- **"The Place order button 0.10s after the last row":** I read this as starting 0.10 s after the last row starts, which continues the 0.12 s cascade (desktop 2.77 s, phone 3.17 s). If you meant after the last row finishes, it's one number in the CSS (+0.25 s).
- **Money outside GB:** there's no client-side country → currency table; currencies come from `country_settings` in the database.
  - The component takes `country` (default `GB`) and an optional `money` format, and formats every price with `lib/money-format.ts` `formatMajor`: `{ decimals: 0 }` gives £12, and the default gives £12.00.
  - It knows only GB itself (GBP / en-GB). When it goes on the landing, the page should pass `money` from the country's settings row (`moneyFormatOf`), as every other price there is formatted.
  - Today a non-GB `country` without `money` falls back to GB's format.
- **The no-JS state is the final state, as asked, with one side effect.**
  - On mount the component hides the animated parts ("armed"). So if the section is already on screen when the page loads, the final state shows for a moment and then resets before playing.
  - On the landing the section sits below the hero, so nobody sees this. On the dev preview it's visible on load. Use Replay.
- **One attribute beyond the brief:** the section carries `data-phase="final|armed|go"` so the screenshot script can time frames from the moment the animation starts.

## 2 · Branch and git status at the start

- `git branch --show-current` → `batch-2` (stayed on it throughout).
- `git status --short` at the start: 70 entries, 45 modified and 25 untracked. Everything is under `docs/`, apart from two modified scripts (`scripts/fixtures/language-phase-2-us-changed.txt`, `scripts/france-notes-1.cjs`):

```
 M docs/demo-kitchen-3/chromium-board-guide-1512.png
 M docs/demo-kitchen-3/chromium-board-guide-390.png
 M docs/demo-kitchen-3/chromium-board-guide-confirm-1512.png
 M docs/demo-kitchen-3/chromium-board-guide-confirm-390.png
 M docs/demo-kitchen-3/chromium-board-midway-confirm-1512.png
 M docs/demo-kitchen-3/chromium-board-midway-confirm-390.png
 M docs/demo-kitchen-3/chromium-board-ready-1512.png
 M docs/demo-kitchen-3/chromium-board-ready-390.png
 M docs/demo-kitchen-3/chromium-board-ready-confirm-1512.png
 M docs/demo-kitchen-3/chromium-board-ready-confirm-390.png
 M docs/demo-kitchen-3/webkit-board-guide-1512.png
 M docs/demo-kitchen-3/webkit-board-guide-390.png
 M docs/demo-kitchen-3/webkit-board-guide-confirm-1512.png
 M docs/demo-kitchen-3/webkit-board-guide-confirm-390.png
 M docs/demo-kitchen-3/webkit-board-midway-confirm-1512.png
 M docs/demo-kitchen-3/webkit-board-midway-confirm-390.png
 M docs/demo-kitchen-3/webkit-board-ready-1512.png
 M docs/demo-kitchen-3/webkit-board-ready-390.png
 M docs/demo-kitchen-3/webkit-board-ready-confirm-1512.png
 M docs/demo-kitchen-3/webkit-board-ready-confirm-390.png
 M docs/demo-review-1-report.md
 M docs/inbox-1/inbox-4k-chromium-sent.png
 M docs/inbox-1/inbox-4k-chromium.png
 M docs/inbox-1/inbox-4k-webkit-sent.png
 M docs/inbox-1/inbox-4k-webkit.png
 M docs/inbox-1/inbox-laptop-chromium-no-model.png
 M docs/inbox-1/inbox-laptop-chromium-prospect.png
 M docs/inbox-1/inbox-laptop-chromium-sent.png
 M docs/inbox-1/inbox-laptop-chromium-show-french.png
 M docs/inbox-1/inbox-laptop-chromium.png
 M docs/inbox-1/inbox-laptop-webkit-no-model.png
 M docs/inbox-1/inbox-laptop-webkit-prospect.png
 M docs/inbox-1/inbox-laptop-webkit-sent.png
 M docs/inbox-1/inbox-laptop-webkit-show-french.png
 M docs/inbox-1/inbox-laptop-webkit.png
 M docs/inbox-1/inbox-phone-chromium.png
 M docs/inbox-1/inbox-phone-webkit.png
 M docs/plans-everywhere-5-report.md
 M docs/till-pack-1/chain-check.jsonl
 M docs/till-pack-1/rows-check.json
 M docs/till-pack-1/timings.json
 M docs/till-pack-2/chain-check.jsonl
 M docs/till-pack-2/rows-check.json
 M scripts/fixtures/language-phase-2-us-changed.txt
 M scripts/france-notes-1.cjs
?? docs/demo-kitchen-1-report.md
?? docs/demo-kitchen-2-report.md
?? docs/footer-1-report.md
?? docs/footer-1/
?? docs/footer-1b-report.md
?? docs/footer-1c-report.md
?? docs/footer-mobile-1-report.md
?? docs/footer-mobile-1/
?? docs/forecast-1/
?? docs/forecast-2/
?? docs/forecast-3/
?? docs/forecast-4/backtest-gusto.json
?? docs/forecast-4/backtest-gusto.log
?? docs/forecast-4/calibrate.log
?? docs/forecast-5-report.md
?? docs/forecast-5/proof.log
?? docs/forecast-5/range-compare.log
?? docs/manual-v16-37-report.md
?? docs/manual-v16-39-report.md
?? docs/manual-v16-42-report.md
?? docs/manual-v16-43-report.md
?? docs/next-upgrade-1-report.md
?? docs/next-upgrade-1/
?? docs/till-law-1-report.md
?? docs/till-pack-0-report.md
```

## 3 · Files created (all new; nothing existing edited)

| File | What |
|---|---|
| `components/public/landing/ChalkboardToMenu.tsx` | The section: a client component, named and default export `ChalkboardToMenu({ country = 'GB', money? })`. |
| `components/public/landing/chalkboard-to-menu.module.css` | All styles and keyframes, scoped under `.root` (two classes or more) so they beat landing.css's `.hg-landing *`, `h2` and `section` rules when placed inside the landing. |
| `components/public/landing/chalkboard-copy.ts` | The English wording and dish data, one object (`CHALKBOARD_COPY`), pure, with no imports. **Moves into the message files when the section goes on the landing page** (a landing namespace, translated for the languages switched-on countries use). The camera's aria-label is in it too. |
| `app/(app)/dev/chalkboard-section/page.tsx` | The preview (see below). |
| `scripts/chalkboard-section-1-screens.cjs` | The screenshot script: first statement the disk guard, then `_harness-tmp.cjs`; fixed file names in `docs/chalkboard-section-1/`. |
| `docs/chalkboard-section-1/` | The screenshots and `standalone-checks.json`. |
| `docs/chalkboard-section-1-report.md` | This report. |

The preview page `app/(app)/dev/chalkboard-section/page.tsx`:

- **Where it lives:** since the (app)/(public) split, `/dev` is `app/(app)/dev/`, gated by `app/(app)/dev/layout.tsx`, which `notFound()`s in production. The new page is inside that folder, so production never serves it.
- **What it shows:** full width on cream `#FFF9F3`, a small "Replay (dev only)" button above, and the section in the middle. Replay changes the section's `key`, which remounts it.
- **What it reproduces of the landing:**
  - landing.css and `.hg-landing`, with the landing's own Archivo / Public Sans variables;
  - `DemoModalProvider` around the page and one `DemoModal`, as `MarketingFrame` mounts them.
- **How it loads the section:** through `next/dynamic` (a separate chunk, still server-rendered), the way the landing should load it below the hero.

**35.ap-1 (no app-only code on public pages):** the component imports only:

- React;
- `next/font/google`;
- `components/landing/DemoUpload.tsx` (already on every public page);
- `lib/money-format.ts` (pure);
- its own copy file and stylesheet.

It has no Supabase client, no posthog, nothing from `app/(app)`. The preview page itself is an app-side dev page, which is fine: the rule only stops public pages importing app code.

## 4 · How the demo pop-up is opened

- **The entry point:** `components/landing/DemoUpload.tsx` exports `DemoModalProvider`, `DemoCta`, `DemoModal` and `preloadDemoModal`.
  - The header's "Upload my menu" (`components/landing/LandingNav.tsx`) is a `<DemoCta>`. Its click calls the provider's `setOpen(true)`.
  - `DemoModal` then renders `components/landing/DemoModalBody.tsx` (loaded off the first screen), which portals itself to `document.body`.
- **"Choose Photo" and "Place order"** are each a `<DemoCta>`: the same real `<button>`, the same pop-up.
- **The desktop upload box:**
  - A click anywhere on it (outside the button), or a file dropped on it, presses the box's own Choose Photo button.
  - Dragging over it gives a stronger orange shadow.
  - Pointing at it starts loading the pop-up's code (`preloadDemoModal`).
- **Requirement:** the section needs `DemoModalProvider` / `DemoModal` above it. On the landing, `MarketingFrame` already provides both.
- **The fixed-overlay-inside-transform gotcha:**
  - The pop-up is portaled to `body`.
  - The upload box has no transformed or perspective ancestor.
  - The only 3D element is the phone's flip stage, which contains the "Place order" `DemoCta`. That only flips state; the overlay renders in `body`.
- **Checked in standalone mode, Chromium and WebKit:** Choose Photo, a click on the box text, and Place order each open the pop-up stand-in in `body`.
- **Not yet checked:** the real pop-up. That needs your server (the default mode of the script).

## 5 · Animation, accessibility, speed

**Animation:**

- **The server HTML is the final state.** Without JavaScript, everything shows:
  - desktop: chalkboard, camera, arrow, the full menu card;
  - phone: the menu side, with no camera.
- **On mount** (only when motion is allowed and `IntersectionObserver` exists), the section is armed: the animated parts take their starting point.
- **It plays once** when at least 35% of the section is visible. The observer then disconnects. The keyframes hold their end state, and nothing loops.
- **Timelines:** exactly the brief's (desktop: camera, burst, board flash, arrow, card, rows 0.12 s apart; phone: camera in and out, the flip from 1.50 s for 0.80 s, rows from 2.35 s), in the CSS file's two `prefers-reduced-motion: no-preference` blocks.
- **Reduced motion:** nothing animates and the section is never armed. Checked: the phase stays `final`.

**Accessibility:**

- Real `<button>`s throughout.
- The camera SVG has `role="img"` and its aria-label. The arrow and upload icon are `aria-hidden`.
- The section is labelled by its heading (`useId`).
- Both dish lists are real text in `<ul>`s.
- On phones, the face that isn't showing is `inert` and `aria-hidden`, toggled at the flip's midpoint. In the final state the chalkboard face is hidden from screen readers and the menu face is read. On a desktop both are read.
- Contrast:

  | Text | Ratio |
  |---|---|
  | Eyebrow `#C2410C` on cream | 4.96 |
  | Subtitle `#4A5568` | 7.20 |
  | Heading navy | 14.9 |
  | Card text | 15.6 |
  | Chalk (white on black) | 21 |
  | Buttons (white on orange) | 3.05 (§1) |

**Speed (§87.1):**

- **Caveat:**
  - `next/font/google`, weights 500 and 700, latin, `display: swap`, `preload: false`, applied only to the chalkboard.
  - Measured by the script from the same Google CSS next/font self-hosts: **1 file, 72.8 KB**. Both weights point at the one variable file.
  - Not preloaded and `swap`, so it never blocks the first paint. The browser fetches it once the section's text is laid out, during page load, after the first screen's own fonts.
  - If you want those 72.8 KB off the initial load entirely, the component can apply the Caveat class only when the section nears the viewport. Say if you want that.
- **No images:** everything is CSS and inline SVG.
- **Code:** loaded through `next/dynamic` it's its own chunk, so the first screen's JavaScript is unchanged.
- **Raw sizes, including the long comments (minified output is smaller):**

  | File | Gzipped |
  |---|---|
  | Component | 4.5 KB |
  | Stylesheet | 4.1 KB |
  | Copy | 1.2 KB |

- **On the landing's first screen:** unaffected (no preload, no image, no first-screen JavaScript change). The one addition to the page's stylesheet would be this module's CSS.

## 6 · Check results

1. **`npx tsc --noEmit`:** exit 0, **0 errors** in the whole project (run twice, after the last component change). No errors in other sessions' files either.
2. **`curl …/dev/chalkboard-section`:** **skipped.** `http://localhost:3000` didn't answer (`000`) at the start, mid-way and at the end. No server was started.
3. **Screenshots:**
   - Against your server: **skipped**, same reason.
   - **Standalone mode** (`node scripts/chalkboard-section-1-screens.cjs --standalone`): **30 passed, 0 failed**, Chromium and WebKit. The checks:
     - no sideways scroll;
     - the reduced-motion final states (desktop: everything visible, upload text shown; phone: menu side, camera hidden, no upload text or arrow, full-width Choose Photo, the chalkboard face inert);
     - armed while out of view;
     - the 1.0 s frame shows the burst and flash, with the card not yet in;
     - the 390 px card mid-flip at 1.9 s (Chromium; headless WebKit draws no 3D, §1);
     - both end states equal the final state;
     - the three buttons open the pop-up.
   - Extra by-hand sweep: no sideways scroll at 320, 360, 939, 940, 1000, 1100, 1199, 1200 and 1920 px.
   - PNGs (in `docs/chalkboard-section-1/`):

     | File | What |
     |---|---|
     | `standalone-final-1440-chromium.png`, `standalone-final-1440-webkit.png` | Final state, 1440 × 1000 |
     | `standalone-final-390-chromium.png`, `standalone-final-390-webkit.png` | Final state, 390 × 900 |
     | `standalone-flash-1440-chromium.png`, `standalone-flash-1440-webkit.png` | During the flash, ~1.0 s after the section comes into view |
     | `standalone-flip-390-chromium.png`, `standalone-flip-390-webkit.png` | Mid-flip, ~1.9 s; the WebKit one is flat (§1) |

     `standalone-checks.json` holds every check. Server-mode runs write the same names without `standalone-`.
4. **`git status --short` at the end:** compared with the start, the only new entries of mine are:
   - `app/(app)/dev/chalkboard-section/`
   - `components/public/landing/`
   - `docs/chalkboard-section-1/`
   - `scripts/chalkboard-section-1-screens.cjs`
   - this report

   The other differences are the other session's work during this one: `scripts/france-notes-1.cjs` and `scripts/fixtures/language-phase-2-us-changed.txt` are no longer modified (committed by it), and `docs/demo-kitchen-3-report.md` is new. No existing file was edited by me.

## 7 · What I couldn't do, and why

- **The curl check, the screenshots against your server, and checking the real pop-up opening:** your server wasn't running, and I'm not allowed to start one. Standalone mode covers the layout, the animation and the button wiring, with a stand-in pop-up.
- **Safari's 3D flip:** can't be seen in headless WebKit. Check on a real iPhone.
- **Passing the dropped photo into the pop-up:** that needs a demo-file edit, which wasn't allowed.

## 8 · Manual delta (for the reference manual later; I did not edit it)

- **§48:** the chalkboard section exists as `components/public/landing/ChalkboardToMenu.tsx` (+ `.module.css`, `chalkboard-copy.ts`), previewed at `/dev/chalkboard-section`, not yet on the landing. Its rules:
  - the no-JS / reduced-motion state is the final state;
  - "armed" on mount, "go" at 35% visible, once;
  - on phones, one flipping card (front: chalkboard, back: menu), because stacked, the menu sits below the screen;
  - the face that isn't showing is `inert` / `aria-hidden` and `visibility: hidden` from the flip's midpoint.
- **Demo entry from new sections:** use `<DemoCta>` (`components/landing/DemoUpload.tsx`) inside the page's `DemoModalProvider`. A drop zone presses its own `DemoCta`. A dropped file is not handed to the pop-up.
- **The first CSS module in the codebase:** scope every rule under the module's root class with at least two classes, or `.hg-landing`'s element rules (`*`, `h2`, `section`) win when it sits inside the landing.
- **§87.1:**
  - Caveat costs 72.8 KB (one variable file for 500 + 700).
  - The landing already has 3 families (Archivo, Public Sans, Courier Prime), so the "≤ 2 families" budget needs a decision before this section ships (§1).
- **Testing gotchas:**
  - Headless Playwright WebKit draws no 3D transforms. A flip or perspective can only be checked in a real Safari.
  - An element screenshot taller than the viewport is captured "beyond the viewport" and draws compositor animations at the wrong moment. Use viewport screenshots for timed animation frames.
- **When it goes on the landing:**
  - move `CHALKBOARD_COPY` into the message files;
  - pass `money` from the country's settings;
  - load it with `next/dynamic` below the hero;
  - decide the font and contrast questions;
  - add its harness to the sweep's by-hand list in `scripts/harnesses.json`.
