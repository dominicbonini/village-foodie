# what-it-does-1: the animated "Built for food trucks, not restaurants" feature cards, built standalone

8 December 2026 · branch `batch-2` · nothing committed, staged, pushed or deployed. No `next dev` / `next build` run, `.next` not touched, no `.env*` file opened, no database access, no truck touched. **Background work: not on the landing page.** It will be fitted into the designer's Figma later.

## 0 · Summary

- **Built:**
  - the feature cards as a standalone client component, matching the approved mockup: six cards, each animating once when 35% of it is visible;
  - a queue that makes cards take turns;
  - a gated preview at `/dev/what-it-does` (Replay, `?below=1`);
  - a screenshot script.
- **Caveat is now one shared next/font instance** (`caveat-font.ts`). ChalkboardToMenu imports it, which is its only change. A page with both sections loads one Caveat file.
- **Checks:**

  | Check | Result |
  |---|---|
  | `tsc` | 0 errors |
  | ESLint, my files | clean |
  | `curl /dev/what-it-does` | **200** |
  | Screenshot script, **server mode** | **61 / 0** |
  | Screenshot script, standalone mode | 57 / 0 |
  | Chalkboard script after the font move, server mode | 120 / 0 (unchanged) |
  | Chalkboard script after the font move, standalone | 112 / 0 (unchanged) |
  | `git status` | only my files |

  The screenshot runs cover Chromium and WebKit.
- **Contrast** (reported, not changed):

  | Pair | Ratio | Needs |
  |---|---|---|
  | Orange heading words "food trucks," on the page | 2.91:1 | 3:1 for large text |
  | Struck-out "12:45" pill | 2.43:1 | 4.5:1 |
  | The sketch's orange dates | 3.05:1 | 4.5:1 (small text) |

## 1 · Flags (nothing garbled; no contradiction needing a stop)

- **Nothing in the prompt arrived garbled.**
- **Font:** the mockup is set in **Plus Jakarta Sans**, which would be a new font. You said "No other new font", so headings use the landing's Archivo and text its Public Sans (the chalkboard's approach). Sizes, weights and colours follow the mockup; the typeface differs.
- **Three SVG paths in the mockup carry `stroke-width` twice:** the laptop hinge, the phone speaker, and the card machine's slot. HTML keeps the first value and React can't take two, so each path has the value the mockup actually draws with (2). Every SVG was converted mechanically from the mockup's markup; nothing was retyped.
- **The mockup's markup shows the start state**: 12:15 selected, ticks hidden, typing dots in. My server HTML is the end state, as you asked:
  - 12:30 selected, 12:45 greyed and struck;
  - 4 and 10;
  - all devices;
  - the post written and shared, both ticked;
  - both bubbles;
  - the slashed, dimmed signal and the pill.

  "Armed" applies the start state.
- **Timings:** the mockup plays one global timeline. I converted it to times relative to each card's own start, keeping every duration and gap, and leaving out the mockup's waits between cards. Each card's length:

  | Card | Length |
  |---|---|
  | Times | 2.7 s |
  | Capacity | 2.4 s |
  | Devices | 1.35 s |
  | Social | 5.4 s |
  | WhatsApp | 1.95 s |
  | No signal | 5.3 s |

  Capacity's first roll starts at 0.2 s and the second at 1.1 s, right after it, as in the mockup.
- **Responsive sizes are my choices** (the mockup is 1440 px only):
  - heading `clamp(38px, 5.6vw, 80px)`;
  - subtitle up to 22 px;
  - card padding 40 / 32 / 24 px, titles 30 / 26 / 23 px and text 20 / 18 / 17 px, at desktop / 760–1199 / phone;
  - time pills and the capacity line wrap onto a second line in narrow cards rather than overflow;
  - the capacity boxes keep their fixed 58 × 44, so no digit moves.
- **760–1199 px placement:** the social card spans both columns. WhatsApp fills the cell beside the devices, *above* the social card (`grid-auto-flow: dense`), so no cell is left empty.
  - Screen readers and the queue follow the reading order you gave: times, capacity, devices, social, WhatsApp, no signal.
  - Visually, WhatsApp sits before social at these widths only.
- **The social sketch and the devices drawing scale with their card using container-query units** (`cqw`), not `transform: scale` from JavaScript. So the no-JS HTML is already correctly sized, the 528 : 300 and 286 : 132 shapes hold, and the text inside the sketch scales with it.
- **The sketch is decorative** (`aria-hidden`), but every word in it is real text. "Facebook" and "Instagram" are plain labelled boxes inside the drawing, not real `<button>`s, because they do nothing.
- **Screen-reader words not in the mockup:** "selected" / "full" for the time pills, the device names and "Signal lost". They are in the copy file and need translating with the rest.
- **One test-only fix in my own script:** WebKit's browser contexts share one network cache. A Caveat file fetched by an earlier step then arrived with no request to see, and one font check failed once. The font checks now each use a fresh browser, and pass in both engines.

## 2 · Branch and starting git status

- `git branch --show-current` → `batch-2` (stayed on it).
- `git status --short` at the start: 74 entries. Everything is under `docs/` (other sessions' screenshots and reports), apart from the earlier chalkboard work, all untracked:
  - `?? app/(app)/dev/chalkboard-section/`
  - `?? components/public/landing/`
  - `?? scripts/chalkboard-section-1-screens.cjs`

  No other session changed a file during this run (start and end lists compared).

## 3 · Files

| File | What |
|---|---|
| `components/public/landing/caveat-font.ts` | **New.** The one shared `Caveat({ subsets: ['latin'], weight: ['500','700'], display: 'swap', preload: false })`. |
| `components/public/landing/WhatItDoes.tsx` | **New.** The client component: the six cards, the queue, the late Caveat, `data-state` / `data-part` hooks for the script. |
| `components/public/landing/what-it-does.module.css` | **New.** All styles and keyframes, scoped under `.root` with at least two classes; the look in `--wid-*` variables at the top (for the Figma restyle); no-JS = final; animations only inside `prefers-reduced-motion: no-preference`. |
| `components/public/landing/what-it-does-copy.ts` | **New.** `WHAT_IT_DOES_COPY`: the mockup's English wording and sample data, one pure object. **It moves into the message files when the section goes on the landing.** |
| `app/(app)/dev/what-it-does/page.tsx` | **New.** The preview under the gated `app/(app)/dev/` (its layout `notFound()`s in production): `.hg-landing`, landing.css and the landing's two font variables; the section through `next/dynamic`; "Replay (dev only)" remounts it; `?below=1` adds a 2400 px spacer above. |
| `scripts/what-it-does-1-screens.cjs` | **New.** The disk guard first, then `_harness-tmp.cjs`; fixed names in `docs/what-it-does-1/`; server mode by default, `--standalone` with no server. |
| `components/public/landing/ChalkboardToMenu.tsx` | **Edited only to import the shared Caveat** (below). |

The ChalkboardToMenu change. The file is untracked, so `git diff` can't show it; this is the whole edit:

```diff
-import { Caveat } from 'next/font/google'
+import { caveat } from './caveat-font'
 import { DemoCta, preloadDemoModal } from '@/components/landing/DemoUpload'
 import { formatMajor, type MoneyFormat } from '@/lib/money-format'
 import { CHALKBOARD_COPY as COPY } from './chalkboard-copy'
 import s from './chalkboard-to-menu.module.css'
-
-const caveat = Caveat({ subsets: ['latin'], weight: ['500', '700'], display: 'swap', preload: false })
```

- The options are identical, and the variable name `caveat` is unchanged, so every use of it in the file is untouched.
- The chalkboard script passes as before (server 120/0, standalone 112/0).

**35.ap-1 (no app-only code on public pages):** `WhatItDoes` imports only React, `./caveat-font` (next/font), its copy and its stylesheet. No Supabase, no posthog, nothing from `app/(app)`, no demo or landing file.

## 4 · The queue

- **Server HTML:** every card is `data-state="final"`, its end state.
- **On mount:** only with motion allowed and `IntersectionObserver` present, in one animation frame:
  - every card becomes `armed` (its start state);
  - then each card is observed by one `IntersectionObserver` (`threshold: 0.35`).

  Arming comes first, so a card already in view is armed before it can play.
- **When at least 35% of a card is visible,** it joins a *ready* set and is no longer observed (so it plays once).
- **`pump()` starts one card at a time:**
  - the lowest-numbered ready card (reading order: 0 times, 1 capacity, 2 devices, 3 social, 4 WhatsApp, 5 no signal) becomes `go`;
  - a timer of that card's `CARD_MS` (2700 / 2400 / 1350 / 5400 / 1950 / 5300 ms, each card's last keyframe in the CSS) clears "running" and pumps the next.

  So cards that enter together run one after another in reading order, and a card that scrolls in while another is playing waits its turn.
- **Reduced motion:** never armed; final state only.
- **Unmount** (Replay) cancels the observer and the timer.
- **The CSS** uses `.armed:not(.go) …` for start states and `.go …` for keyframes with `fill-mode: both`, so each card stays on its end state.
- **Measured** (server mode, the queue test: row 1 scrolled in, then row 2, then no signal; times from load):

  | Engine | Times | Capacity | Devices | Social | WhatsApp | No signal |
  |---|---|---|---|---|---|---|
  | Chromium | 2030 ms | 4737 (+2707) | 7315 (+2579) | 8670 (+1354) | 14072 (+5403) | 16023 (+1951) |
  | WebKit | 1413 ms | 4118 (+2705) | 6927 (+2809) | 8284 (+1357) | 13679 (+5395) | 15632 (+1953) |

  - Each gap is at least the card before's length; capacity → devices is larger because row 2 was scrolled in later.
  - WebKit's 5395 against 5400 is commit-timing jitter, inside the script's 30 ms allowance. The queue uses a `setTimeout`, which can't fire early.
  - Cards that entered together (times + capacity; devices + social + WhatsApp) each started within 10 ms of the previous card finishing.

## 5 · Check results

**1 · Code**

| Check | Result |
|---|---|
| `npx tsc --noEmit` (whole project) | exit 0, **0 errors**; no errors in others' files |
| ESLint on my 6 code files + ChalkboardToMenu | clean. Two rules caught first drafts: writing refs during render (now one section ref, cards found in effects), and an un-classed pill. |

**2 · Server**

| Check | Result |
|---|---|
| `curl http://localhost:3000/dev/what-it-does` | **200**. The HTML has six `data-state="final"` and `data-chalk="0"`. |

**3 · Screenshot script, in both engines**

Server mode **61 / 0**; standalone **57 / 0** (no `@font-face` address checks).

| Check | Result |
|---|---|
| No JavaScript (every script request refused): the server HTML is the final state, every final part visible | ✓ |
| Reduced motion (1440, 390): never armed, final state | ✓ |
| No sideways scroll at 1920, 1440, 1200, 1199, 1100, 940, 760, 390, 320 | ✓ 18/18 |
| Each card armed out of view, still armed at ~20% visible, plays at 60% | ✓ 12/12 |
| Queue: all six once, in reading order | ✓ |
| Queue: each started only after the one before finished | ✓ |
| Queue: cards entering together waited for each other | ✓ |
| After the queue: every card in its final state | ✓ |
| Caveat not requested at load with the social card 2367 px (1440) / 3235 px (390) below the fold | ✓ |
| Caveat requested and loaded at 600 px below the viewport | ✓ |
| No height change when Caveat arrives (section, social card, sketch) | ✓ |
| Chalkboard script after the shared-font change | ✓ server 120/0, standalone 112/0 |

**4 · `git status --short`**

The only new entries are `?? app/(app)/dev/what-it-does/`, `?? docs/what-it-does-1/` and `?? scripts/what-it-does-1-screens.cjs`, plus this report. The component files and `caveat-font.ts` are inside the already-untracked `components/public/landing/`. The one edit outside new files is ChalkboardToMenu's import (§3).

**Font timing evidence** (server mode, `?below=1`; the file is next/font's latin Caveat, `3679aa72a9b9035f-s.0h6ig86gwutp4.woff2`):

| Engine | Width | Font files at load | Caveat before scroll | Scrolled | Caveat requested | Heights (section / social / sketch), before = after |
|---|---|---|---|---|---|---|
| Chromium | 1440 | 3 | **0** | 2604 ms | 3010 ms | 1758.56 / 557.89 / 213.89 ✓ |
| Chromium | 390 | 3 | **0** | 2359 ms | 2895 ms | 2986.17 / 468.89 / 162.39 ✓ |
| WebKit | 1440 | 4 | **0** | 2929 ms | 3078 ms | same ✓ |
| WebKit | 390 | 4 | **0** | 2717 ms | 2869 ms | same ✓ |

**PNG paths** (server mode, in `docs/what-it-does-1/`; each in `-chromium.png` and `-webkit.png`):

| File | What |
|---|---|
| `final-1920-…`, `final-1440-…`, `final-1200-…`, `final-1100-…`, `final-760-…`, `final-390-…`, `final-320-…` | Final states |
| `nojs-1440-…` | JavaScript off |
| `mid-times-1440-…` | At 1.15 s: the selection moves to 12:30 |
| `mid-capacity-1440-…` | At 1.7 s: the second box rolling |
| `mid-devices-1440-…` | At 0.75 s: the devices popping in |
| `mid-social-1440-…` | At 3.6 s: the share panel sliding up |
| `mid-whatsapp-1440-…` | At 1.05 s: the typing dots |
| `mid-noSignal-1440-…` | At 1.45 s: the slash drawing |
| `checks.json` | Every check, the queue timings and the font evidence |

Standalone runs write the same names with the prefix `standalone-`.

## 6 · Contrast (WCAG AA; nothing changed)

| Pair | Ratio | Verdict |
|---|---|---|
| Eyebrow `#C2410C` on page `#FFF9F3` (18px/700) | 4.96 | ✓ |
| Heading `#111827` on page | 16.98 | ✓ |
| **Heading accent "food trucks," `#F26B1D` on page** (large: 38–80 px / 800) | **2.91** | ⚠️ **below 3:1 for large text** |
| Subtitle `#4B5563` on page | 7.23 | ✓ |
| Card titles `#111827` on white | 17.74 | ✓ |
| Card text `#4B5563` on white | 7.56 | ✓ (6.52 on the tinted corner `#FDEBDD`) |
| Pills `#111827` on white | 17.74 | ✓ |
| Selected pill `#C2410C` on white (18px/500) | 5.18 | ✓ |
| **Full pill "12:45" `#9CA3AF` on `#F9FAFB`** (18px/500) | **2.43** | ⚠️ **below 4.5:1**. It's a deliberately greyed "unavailable" state, and screen readers also get "(full)". |
| WhatsApp question `#111827` on `#FFEFE3` | 15.80 | ✓ |
| WhatsApp reply `#0F2440` on `#DCFCE7` | 14.20 | ✓ |
| "Ordering paused" `#111827` on white | 17.74 | ✓ |
| Sketch ink `#2B2B2B` on white | 14.16 | ✓ |
| **Sketch dates `#F26B1D` on white** (small, inside the drawing, aria-hidden) | **3.05** | ⚠️ **below 4.5:1 for small text** |
| Selected pill border `#F26B1D` on white (non-text) | 3.05 | ✓ (3:1 for UI parts) |
| Normal pill border `#E5E7EB` on white (non-text) | 1.24 | ⚠️ the pill outline is faint. The pills aren't controls, so the 3:1 rule doesn't strictly apply. |

## 7 · What I couldn't do

- **Nothing in the scope is outstanding.**
- Not done by design: the Figma restyle (later), translations (when it goes on the landing), and real share logos (a Figma-stage decision).
- There's no 3D here, so the chalkboard's iPhone caveat doesn't apply.

## 8 · Manual delta (for the reference manual later; I did not edit it)

- **§48: a new subsection, "What it does: the animated feature cards (what-it-does-1, standalone, not on the landing)".**
  - **Files:** `components/public/landing/WhatItDoes.tsx`, `what-it-does.module.css` (look in `--wid-*` variables for the Figma restyle), `what-it-does-copy.ts` (`WHAT_IT_DOES_COPY`, English, pure). Preview `/dev/what-it-does` (Replay; `?below=1`). Script `scripts/what-it-does-1-screens.cjs` (server mode by default, `--standalone`).
  - **Background work:** built from the approved mockup (7 Dec); the Figma decides the final look.
  - **Copy:** the mockup's.
    - WhatsApp shows **one** exchange ("Where are you tonight?" → "Market Square, 5pm to 9pm. See you there!") and ends "…using your own menu and schedule."; no "Messenger and Instagram coming soon".
    - The share panel's Facebook / Instagram are plain labelled buttons; logos are a Figma-stage decision.
  - **Layout:**

    | Width | Layout |
    |---|---|
    | ≥ 1200 px | 2 equal cards · 3 cards at 1fr 1.25fr 1fr · No signal full width, horizontal |
    | 760–1199 px | 2 columns, social and No signal spanning; WhatsApp placed beside the devices (`dense`) |
    | < 760 px | 1 column in reading order; No signal stacked |

    The sketch (528 : 300) and the devices (286 : 132) scale with their card through container-query units.
  - **Animation:** each card once, at ≥ 35% of that card visible.
    - A queue in the component plays one card at a time in reading order; each card starts only when the previous finishes (`CARD_MS`, kept in step with the CSS).
    - The server HTML is the final state; armed after mount; reduced motion: never armed.
    - Per-card sequences as in the mockup, timed from each card's own start.
  - **Accessibility:**
    - drawings `aria-hidden`, except the devices (role img: Laptop, Tablet, Phone, Card machine) and "Signal lost";
    - time pills are text with visually hidden "selected" / "full";
    - rolling digits `aria-hidden`, with the number in visually hidden text.
  - **Contrast below AA, kept on purpose for now:** the orange "food trucks," on the page (2.91:1, large text), the greyed 12:45 (2.43:1), the sketch's orange dates (3.05:1, decorative).
- **§87.1:** Caveat is now **one shared next/font instance**, `components/public/landing/caveat-font.ts` (500 + 700, latin, swap, not preloaded). Every hand-written section imports it, so a page loads one Caveat file however many sections use it. The what-it-does sketch applies it within 800 px of the viewport, like the chalkboard; before that it's the body font at smaller sizes, with fixed line heights in a fixed-ratio box (no height change, measured).
- **Testing notes:**
  - For a "JavaScript off" check, refuse script requests (`page.route` → `abort` for `resourceType() === 'script'`). Playwright's `javaScriptEnabled: false` also stops its own `evaluate` / `addStyleTag`, and the run hangs.
  - WebKit's Playwright contexts in one browser share a network cache. To watch a font being requested, use a fresh browser.
  - Name the parts a script measures with `data-part` attributes. CSS-module class names are hashed and differ between Next dev and an esbuild bundle.
- **Open item (when it goes on the landing):**
  - move `WHAT_IT_DOES_COPY` (including the screen-reader words and device names) into the message files;
  - restyle to the Figma;
  - decide the three contrast pairs;
  - load it with `next/dynamic` below the hero;
  - add the script to the sweep's by-hand list in `scripts/harnesses.json`.
