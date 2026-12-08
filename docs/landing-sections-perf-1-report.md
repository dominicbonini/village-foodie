# landing-sections-perf-1: loading, languages and the new camera move for the two landing sections

8 December 2026 · branch `batch-2` · nothing committed, staged, pushed or deployed. No `next dev` / `next build` run, `.next` not touched, no `.env*` file opened, no database access. **Background work: nothing is on the landing page.**

## 0 · Summary

- **Loading.** Both sections (ChalkboardToMenu, WhatItDoes) are now server components: every word, drawing and style is in the HTML, in the final state. Each has one tiny client island.
  - Within 800 px of the viewport, the island switches on the handwriting font and `import()`s the section's animator, a separate chunk.
  - With the section below the fold, **neither animator code nor any Caveat file is requested at page load**. Both arrive on approach. Measured in Chromium and WebKit.
  - **Client JS per section, production-like** (minified, gzipped): chalkboard **2.8 → ~1.0 KB**, what-it-does **6.4 → ~0.7 KB**. Each animator, about 0.4 KB, now arrives only on approach. React itself is excluded from these figures.
- **Rendering cost:**
  - `content-visibility: auto`, with measured `contain-intrinsic-size` estimates per breakpoint.
  - **CLS 0** while scrolling through both sections at 1440 and 390 px (Chromium; WebKit has no layout-shift API).
- **Asking for less.** Reduced motion, Save-Data or a 2G connection means the section is never armed, the animator is never fetched, and the final state shows.
- **Languages:**
  - Both components take `locale`, `dir` and a `copy` object.
  - Caveat now has 4 subsets, and each visitor gets only the files their text needs, proven per language: en → latin; pl → latin + latin-ext; ru → cyrillic + latin (for "£"); el, ja, ur → no Caveat at all.
  - RTL mirrors everything directional.
  - Pseudo-localised text (+35%) wraps cleanly at 320–1440 px.
- **The camera:** now beside the board, and the board turns towards it, with the timings copied from the approved mockups. At every desktop width the camera stays fully on screen: the row shifts first, and only if that isn't enough does the camera overlap the board's frame (§5).
- **Checks** (Chromium + WebKit):

  | Script | Server mode | Standalone |
  |---|---|---|
  | New `landing-sections-perf-1.cjs` | **100 / 0** | **54 / 0** |
  | `chalkboard-section-1-screens.cjs` | **132 / 0** | **124 / 0** |
  | `what-it-does-1-screens.cjs` | **61 / 0** | **57 / 0** |

  `tsc` 0 errors; ESLint clean; all 16 preview addresses return 200.

## 1 · Flags (nothing in the prompt arrived garbled)

- **A conflict I resolved by following the mockups: the Place order timing.** Part C says to copy exact values from the two mockup files, and also says "Place order 0.10 s after the last row starts".
  - The mockups start it **0.22 s** after the last row: desktop 3.59 s (last row 3.37 s), phone 3.89 s (last row 3.67 s).
  - I used the mockups' values, since the header says to copy them exactly.
  - If you meant 0.10 s, it's two numbers in `chalkboard-to-menu.module.css`: 3.47 s and 3.77 s.
- **The mockups set "MENU" in Cabin Sketch.** That would be a new font family, so it stays in Caveat.
  - Also taken from the mockups: the burst's 60% keyframe holds opacity 1, and the phone's rows rise 8 px.
  - Not taken: the mockups' 18 px / 17 px Place order. It stays 19 px bold under the contrast decision.
- **Save-Data still gets Caveat.** You said skip the *animations* for Save-Data and 2G, which I've done. The handwriting font (one file, up to 72.8 KB) still loads near the viewport, as it does for reduced motion. Skipping it for Save-Data too is one line in the islands. Say if you want that.
- **The language samples are dev-only test fixtures, not translations.**
  - To prove which Caveat files each script needs, the previews' `?lang=pl|ru|el|ja|ur` put sample dish names and a sample post, in that script, in the *handwritten* parts only (`components/public/landing/dev-glyph-samples.ts`). Everything else stays English.
  - No message file was touched, and no public page imports these files.
- **In RTL, English text shows its full stops at the start of lines** (".not restaurants"). That's how Unicode lays out English inside a right-to-left block. Real Urdu or Arabic copy won't do it.
- **Turbopack's loader stub.** On `/dev/what-it-does`, the HTML names a `…what-it-does-animator_ts_…js` script at load.
  - I opened it. It's Turbopack's **339-byte "async loader" stub** for the `import()`: it knows the real chunk's address and contains no animator code.
  - The animator itself (`…_1_nvorvulvym7._.js`, 1.48 KB gzipped in dev) is fetched only on approach. I proved this on a fresh, never-visited temporary route, since deleted.
  - The chalkboard's stub sits inside its island chunk. The script now identifies animator code by its content, not its file name.
- **Behaviour changes made for other languages:**
  - Long dish names on the chalkboard now **wrap onto a second line** beside their price instead of ending in an ellipsis. At 320 px a pseudo-localised name was being cut short.
  - The orange buttons may wrap their text (min-height instead of a fixed height). They're still 19 px bold everywhere.
- **The board's turn is 3D.** Headless WebKit draws no 3D, so the turn and the flip still need a **real-iPhone check**, as before. The script confirms the angle from computed styles: cos 0.951 at 1.0 s on desktop (18°) and cos 0.970 on the phone (14°).
- **A transient hiccup.** One earlier chalkboard run timed out loading the 940 px page; your server answered in 0.07 s straight afterwards. A full re-run passed. I suspect a recompile triggered by the other session's work.

## 2 · Branch, starting status, files

- `git branch --show-current` → `batch-2`.
- `git status --short` at the start: 78 entries. Everything is under `docs/` apart from the earlier chalkboard / what-it-does work, all untracked: `app/(app)/dev/chalkboard-section/`, `app/(app)/dev/what-it-does/`, `components/public/landing/`, `scripts/chalkboard-section-1-screens.cjs`, `scripts/what-it-does-1-screens.cjs`.
- **At the end, the only new entries are `docs/landing-sections-perf-1/` and `scripts/landing-sections-perf-1.cjs`.** Every other change is inside those already-untracked, allowed paths. No other session changed a file during this run.

**`components/public/landing/` — changed:**

| File | Change |
|---|---|
| `ChalkboardToMenu.tsx` | Now a **server** component; props `locale`, `dir`, `copy`, `id`; Caveat's family in `--hand-font`; `data-phase` / `data-chalk` / `data-hand` on the section. |
| `chalkboard-to-menu.module.css` | Attribute-driven states; the new camera and turn; RTL; `content-visibility`; wrapping. |
| `WhatItDoes.tsx` | Now a **server** component; the same props and attributes. |
| `what-it-does.module.css` | `[data-state]` states; chalk on the section; RTL via logical properties and `--dir`; `content-visibility`; wrapping. |
| `caveat-font.ts` | 4 subsets. |
| `chalkboard-copy.ts`, `what-it-does-copy.ts` | Explicit `ChalkboardCopy` / `WhatItDoesCopy` types, for the `copy` prop and later translations. |

**`components/public/landing/` — new:**

| File | What |
|---|---|
| `ChalkboardIsland.tsx`, `WhatItDoesIsland.tsx` | The tiny islands. |
| `chalkboard-animator.ts`, `what-it-does-animator.ts` | The lazily loaded animators (the queue moved here). |
| `ChalkboardDropZone.tsx` | The upload box's click / drop island. |
| `section-motion.ts` | The 800 px approach observer; `animationsWanted()` checks reduced motion, Save-Data and 2G. |
| `handwriting.ts` | Which languages Caveat may write (§6). |
| `pseudo-locale.ts`, `dev-glyph-samples.ts` | Dev-only helpers. |

**Previews (`app/(app)/dev/`):**

| File | What |
|---|---|
| `chalkboard-section/page.tsx`, `what-it-does/page.tsx` | Now server pages: `?below=1`, `?lang=`, `?dir=rtl`, `?pseudo=1`. |
| `chalkboard-section/ReplayFrame.tsx` (new) | The dev-only Replay, which remounts the server-rendered section; shared by both previews. |

**Scripts:**

| File | What |
|---|---|
| `scripts/landing-sections-perf-1.cjs` (new) | Disk guard first, then `_harness-tmp`; fixed names in `docs/landing-sections-perf-1/`. |
| `scripts/chalkboard-section-1-screens.cjs` | Updated for the new sequence and for arming on approach. |
| `scripts/what-it-does-1-screens.cjs` | Updated for arming on approach and the section-level `data-chalk`. |

## 3 · The shell + island + animator design

```
server HTML (final state, styled)  ──►  island (always loaded, ~0.35–0.4 KB gz + 0.31 KB shared helper)
   section[data-phase|data-state="final"]        │  IntersectionObserver, rootMargin 800px
   style="--hand-font: <Caveat family>"          ├─► data-chalk="1"   (if data-hand="caveat")  → the browser fetches only the Caveat subsets in use
   data-hand="caveat" | "none"                   └─► import('./…-animator')  (unless reduced motion / Save-Data / 2G)
                                                         └─► data-phase / data-state "armed" → "go" at 35% visible (the queue for the cards)
```

- **All visuals are CSS keyed on attributes.** The server never writes anything but "final". The demo buttons stay the existing `<DemoCta>` islands.
- **One trade-off:** if a visitor scrolls fast enough to reach the section before its animator (about 0.4 KB) arrives, the section shows its final state for a moment, then arms and plays.
- **Animated properties:** transform, opacity and clip-path. The exceptions are all paint-only (no layout):
  - the time pills' colours (border, text, background);
  - the share buttons' tap tint;
  - the signal slash's `stroke-dashoffset`;
  - `visibility` on the phone's two faces at the flip's midpoint.

## 4 · Evidence

**Initial JS and the animators.**

Dev server, `?below=1`, at page load. Gzipped by the script; dev builds are unminified and include the React dev runtime.

| | Chalkboard before | Chalkboard after | What it does before | What it does after |
|---|---|---|---|---|
| Scripts at load / total gz | 34 / 1307.8 KB | 33 / 1285.0 KB | 31 / 1200.7 KB | 30 / 1182.6 KB |
| Section code at load | whole component, in a 23.3 KB chunk | island chunk 11.9 KB (with the drop zone and DemoCta glue); **no animator code** | whole component, in a 15.2 KB chunk | island chunk 2.7 KB + a 339 B loader stub; **no animator code** |
| Animator chunk | (in the component) | **1.32 KB, on approach only** | (in the component) | **1.48 KB, on approach only** |
| Caveat at load | none (already late since section-2) | none | none | none |

Production-like (esbuild, minified, React external, code-split):

| | Before | After |
|---|---|---|
| Chalkboard client JS | 2.8 KB gz (the whole component) | island 0.35 + helper 0.31 + drop zone 0.38 KB = **~1.0 KB** initial; animator 0.38 KB lazy |
| What it does client JS | 6.4 KB gz (the whole component, with every SVG as JS) | island 0.39 + helper 0.31 KB = **~0.7 KB** initial; animator 0.41 KB lazy |

The markup and drawings are now HTML, not JavaScript.

**Caveat subset files actually fetched.** Server mode, both sections, Chromium and WebKit, each language in a fresh browser:

| Language | Fetched | Expected |
|---|---|---|
| en-GB | latin | ✓ |
| pl | latin, latin-ext | ✓ |
| ru | cyrillic, latin ("£", digits) | ✓ |
| el | none (`data-hand="none"`) | ✓ |
| ja | none | ✓ |
| ur | none | ✓ |

**CLS** (`PerformanceObserver('layout-shift')`, scrolling through each section from `?below=1` while it animates):

| Section | 1440 px | 390 px |
|---|---|---|
| Chalkboard | **0** | **0** |
| What it does | **0** | **0** |

WebKit doesn't support the API, so it isn't measured there.

**`contain-intrinsic-size` estimates** (measured heights; `auto` remembers the real height once rendered):

| Section | ≥ 1200 px | 940–1199 px | < 940 px |
|---|---|---|---|
| Chalkboard | 1160 | 1097 | 965 |

| Section | ≥ 1200 px | 760–1199 px | < 760 px |
|---|---|---|---|
| What it does | 1760 | 2330 | 2990 |

What-it-does heights vary with width (2293–2429 px at 760–1199, 2986–3357 px below 760). The estimate only matters while the section is skipped, far below the fold.

**Save-Data, 2G, reduced motion** (`navigator.connection` simulated with an init script): both sections in both engines were never armed, requested no animator, and showed the final state.

## 5 · The camera at narrower desktop widths (my choice)

**The approved position** is 124 px out from the board, 170 px down. At full size the row plus the camera needs 1216 px, which only fits centred from about 1356 px. Below that, in pure CSS (`cqw` units of the section's content box):

1. **The row shifts towards its far side** by as much as needed, keeping an 8 px margin at that side. It's then slightly off-centre.
2. **Only if that isn't enough,** the camera comes in over the board's **frame**, never over the writing.

The compact row (940–1199 px) uses the same rule, with the camera scaled with the board (×0.85: 109 × 83 px, 105 px out).

Measured (camera's left–right edge on screen):

| Width | Row shift | Camera over the frame | Camera on screen |
|---|---|---|---|
| 1920 | 0 | 0 | 312–440 px |
| 1440 | 0 | 0 | 72–200 px |
| 1200 | 46 px | 32 px (frame 16 + board padding) | 8–136 px |
| 1199 (compact) | 0 | 0 | 72–181 px |
| 1100 | ~0 | 0 | 23–131 px |
| 1000 | 35 px | 0 | 8–117 px |
| 940 | 40 px | 25 px (frame + 9 px of padding) | 8–117 px |

RTL mirrors all of this: camera on the right, row shifted left.

## 6 · Languages and RTL

- **Handwriting rule** (`handwriting.ts`): Caveat for the 39 Latin / Cyrillic language bases in `LOCALES`, never for the other 19:

  | Script | Bases |
  |---|---|
  | Ethiopic | am |
  | Arabic | ar, ur |
  | Bengali | bn |
  | Greek | el |
  | Hebrew | he |
  | Devanagari | hi, ne |
  | Armenian | hy |
  | Japanese | ja |
  | Georgian | ka |
  | Khmer | km |
  | Korean | ko |
  | Lao | lo |
  | Sinhala | si |
  | Tamil | ta |
  | Thai | th |
  | Chinese | zh |
  | Vietnamese (no Caveat subset) | vi |

  - The list is derived from `lib/i18n/locales.ts` and its script notes.
  - `lib/public-script.ts` couldn't be used as-is: it groups Bulgarian (Cyrillic) with Greek, and it only covers the five scripts the site loads fonts for.
  - A language base in neither list gets no Caveat. The script fails if `LOCALES` gains an unclassified base (58 / 58 classified today).
- **In the preview,** non-Caveat scripts use the system fallback, because the app layout's script fonts follow the page's own language. On the landing, PublicDocument's per-language script font would apply.
- **RTL** (`?lang=ur&dir=rtl`), confirmed by geometry checks at 1440 and 390 in both engines:

  | Section | What mirrors |
  |---|---|
  | Chalkboard | Camera on the board's right; the board turns the other way (+18° / +14°); card left of the board; arrow `scale: -1 1`; camera image mirrored; rows mirrored; upload box mirrored |
  | What it does | Grid order mirrored; the sketch mirrored (phone left of the post, arrow reversed, rows write in from the right — `writeRtl`, the post tilts the other way); devices mirrored; chat bubbles' tails and sides mirrored; tints from the top-right |

  The phone flip and the pops are unchanged, as you said.
- **Pseudo-localisation** (`?pseudo=1`, +35%): no sideways scroll, no text overflowing its box, nothing outside the section, nothing overlapping, nothing cut short, at 320, 390, 760, 940, 1200 and 1440 px, both sections, both engines.
  - The sketch's lines (a decorative, `aria-hidden` drawing) end in an ellipsis by design.
  - The capacity counters are windows onto their digit strips by design.
  - The time pills and the capacity line wrap.
- **All screen-reader words stay in the copy files.**

## 7 · Check results

| # | Check | Result |
|---|---|---|
| 1 | `npx tsc --noEmit` | exit 0, **0 errors** (no errors in others' files) |
| 1 | ESLint (`components/public/landing`, both dev folders, the three scripts) | clean |
| 2 | `curl` both previews, plain and with `?lang=pl`, `ru`, `el`, `ja`, `ur&dir=rtl`, `?pseudo=1`, `?below=1` | **16 / 16 → 200**, with the right `lang` / `dir` / `data-hand` in the HTML |
| 3 | Network with `?below=1`: no animator code or Caveat at load; both on approach; sizes | ✓ (§4) |
| 4 | Font subsets: en latin; pl + latin-ext; ru cyrillic; el / ja / ur none | ✓ (§4) |
| 5 | RTL screenshots (final + mid) at 1440 and 390, both sections; pseudo screenshots at six widths | ✓ (`docs/landing-sections-perf-1/`) |
| 6 | CLS 0 while scrolling, with `content-visibility` on | ✓ 0 at 1440 and 390 (Chromium) |
| 7 | Save-Data and 2G: never armed, no animator, final state | ✓ (plus reduced motion) |
| 8 | New chalkboard sequence: camera arrival 0.45 s, board turned 1.0 s (cos 0.951), flash 1.5 s, card 2.75 s, phone turn 1.0 s (cos 0.970), mid-flip 2.5 s; camera on screen at 940–1920 px; both existing scripts pass | ✓ chalkboard 132/0 (server), 124/0 (standalone); what-it-does 61/0, 57/0 |
| 9 | `git status --short`: only allowed paths | ✓ |

**PNG paths:**

- **`docs/landing-sections-perf-1/`:**
  - `rtl-final-{chalkboard,what-it-does}-{1440,390}-{chromium,webkit}.png`
  - `rtl-mid-{chalkboard,what-it-does}-{1440,390}-{chromium,webkit}.png`
  - `pseudo-{chalkboard,what-it-does}-{320,390,760,940,1200,1440}-{chromium,webkit}.png`
  - `checks.json`
- **`docs/chalkboard-section-1/`:**
  - the new sequence: `seq-camera-1440-…`, `seq-turned-1440-…`, `flash-1440-…`, `seq-card-1440-…`, `seq-turned-390-…`, `flip-390-…`
  - the final states at 1920–390 px, and `popup-1440-…`
- **`docs/what-it-does-1/`:** final states, mid frames and `nojs-1440-…`.
- Standalone runs write the same names with the prefix `standalone-`.

## 8 · What I couldn't do

- **A production build's real chunk sizes and initial JS.** I'm not allowed to run `next build`, so production figures are esbuild estimates and the dev-server figures are measured. Worth re-measuring after the next deploy build.
- **The 3D turn and flip in real Safari.** These need an iPhone; headless WebKit draws no 3D.
- **Translations.** None were added, by rule; only dev-only glyph samples.

## 9 · Manual delta (for the reference manual later; I did not edit it)

- **§48, the two standalone landing sections, loading pattern (new rule worth recording): "server shell + approach island + lazy animator".**
  - The section is a server component that renders the final state.
  - One client island observes the section with `rootMargin: 800px`. On approach it:
    - sets `data-chalk="1"` (handwriting font) if `data-hand="caveat"`;
    - `import()`s the animator, unless reduced motion, Save-Data or 2G.
  - The animator only writes `data-phase` / `data-state`; every visual is CSS.
  - The section root has `content-visibility: auto` with measured `contain-intrinsic-size: auto <height>` per breakpoint.
  - Evidence: no animator code or Caveat at load; CLS 0.
- **§48, chalkboard section (V16.45 subsection), amendments:**
  - The camera sits beside the board's start side (124 px out, 170 px down the 400 × 460 board) and slides in.
  - The board turns towards it: rotateY −18° desktop / −14° phone face, from 0.35 s, held 25–70%.
  - Timings: burst 1.2 s, flash 1.25 s, arrow 2.1 s, card 2.4 s, rows from 2.65 s, Place order 3.59 s. Phone: camera out 1.75 s, flip 2.1 s, rows 2.95 s, Place order 3.89 s. These are the mockup values; the prompt's "0.10 s after the last row" would be 3.47 / 3.77 s (Dominic to confirm).
  - On screen at every desktop width: the row shifts first, then the camera overlaps the frame.
  - Long dish names wrap.
- **§87.1, Caveat:**
  - Subsets latin, latin-ext, cyrillic, cyrillic-ext, one shared instance (`caveat-font.ts`). Unicode-range means each visitor fetches only the subsets in use (proven: en latin; pl + latin-ext; ru cyrillic + latin).
  - Never applied or fetched for languages it can't draw (`handwriting.ts`: 19 bases, including Vietnamese; unclassified → no Caveat).
  - Open question: skip Caveat for Save-Data too?
- **Languages, for new landing sections:**
  - take `locale`, `dir`, `copy` (a typed copy object, English until the message files);
  - use logical properties plus a `--dir` variable for directional transforms;
  - use the individual `scale` property to mirror arrows, so it doesn't fight transform animations;
  - preview with `?lang=`, `?dir=rtl`, `?pseudo=1`;
  - check with `scripts/landing-sections-perf-1.cjs`.
- **Testing notes:**
  - Turbopack lists a tiny "async loader" stub named after a dynamically imported module in the page's chunks. Identify lazy code by its content, not its file name.
  - A far-below `content-visibility: auto` element reports its `contain-intrinsic-size` estimate as its height until it renders, so don't count that change as a layout change caused by something else.
  - Simulate Save-Data / 2G with `addInitScript` defining `navigator.connection`.
  - In zsh, `node scripts/$job` doesn't split `$job` into arguments.
- **Open items (when these go on the landing):**
  - move both copy objects into the message files;
  - pass `money`;
  - place them below the hero inside `MarketingFrame`;
  - real-iPhone check of the turn and flip;
  - add the three scripts to the by-hand list in `scripts/harnesses.json`;
  - re-measure chunk sizes on a production build.
