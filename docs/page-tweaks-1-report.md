# page-tweaks-1 — report (24 December 2026)

The three approved layout changes are built, checked on the UK pages and committed on `batch-2` as **`b9b17689`**. Local `main` is level with it. **Nothing is deployed or pushed** (`origin/main` is still `33f540c3`). No wording changed, no colours changed beyond those the brief names, and the JSON-LD is byte-identical. No SQL was run.

## 1. Summary

| # | Change | Where | Result |
|---|---|---|---|
| 1 | **Phone footer** (below 760px): the same 2×2 grid, but each column's heading and links are centred in their half | `components/public/landing/footer.module.css` `.foot-group`: `align-items: center; text-align: center` (was flex-start / start). LandingFooter.tsx is unchanged, since no markup change was needed. | At 390px each column's text is centred on its half. Link boxes are the same sizes as before. At 1280px the page is pixel-identical. |
| 2 | **Solution pages' closing box** | `app/(public)/(site)/_solution/solution-page.tsx` (the three existing elements wrapped in `<div className="solution-close" data-solution-close>`); `product-information/product-info.css` (`.solution-close`) | The box matches the spec on all three pages at both widths. Nothing above it moved. |
| 3 | **Product information:** Company and Website rows at the very bottom | `app/(public)/(site)/product-information/page.tsx` (the `<dl>` moved to after "Last updated", as `.product-facts`); `product-info.css` | Now the last block, under a 1px #E1DCD4 divider, at 15px with grey labels. JSON-LD byte-identical. |

The reference manual is now **V17.21**, with a new section "# Page tweaks 1 — phone footer, closing box, product facts (V17.21)" and a changelog entry.

## 2. Flags (read these first)

- **Garbled text:** none found in the brief.
- **The guide is unchanged.** The brief says to change the guide "if it ends with the same pricing line + 'Upload my menu' pair". The guide ends with its own closing line (`guides.preOrders.closing`, `data-guide-closing`) and the Upload my menu button, but **it has no pricing line**, so the condition isn't met. It is untouched, and /uk/guides/food-truck-pre-orders is pixel-identical at 1280px. At 390px it differs only in its footer, which is change 1.
- **"No colour changes" vs "the upload line … semibold, navy".** I read the brief's specific instruction for the upload line, from the agreed mockup, as the one named exception, so I didn't treat it as a contradiction. With the new look on, that line was the paragraph grey (`--ink`, #4B5563) and is now the headings' navy (`--head`, #0F2440). The box's white background, its #E8E2DA border and the #E1DCD4 divider are new colours that the brief itself specifies. Nothing else changed colour: the pricing line is still 16px/400 #4B5563, every h1/h2 kept its colour and size (compared on every page), and there is no orange.
- **"At the end of the content."** The three elements are wrapped where they already stood, at the end of the page's content. The existing links to the other pages (and the guide link) **stay after the box**, as before. Moving them above it would have moved something else, which the brief rules out.
- **Branch base:** batch-2 = main = `bd2152a4` at the start (db-load-fixes), as expected.

## 3. What changed (all in `b9b17689`)

- **footer.module.css:** inside the existing `@media (max-width: 759.98px)` block, `.foot-group` uses `align-items: center; text-align: center`. Everything else in the rule (the flex basis `calc(50% - .5rem)`, min-content width, margins, gap) is unchanged, so the 2×2 grid, its wrapping in long languages, and the link padding and sizes are as before. `center` behaves the same in RTL. The rules for 760px and up (landing.css) were not touched.
- **solution-page.tsx:** the existing `<p className="solution-pricing">`, `<p className="solution-cta">` and `<p><DemoCta …/></p>` are now inside `<div className="solution-close" data-solution-close="">`, with the same elements, words and order. `.solution-links` follows as before.
- **product-info.css:**
  - `.solution-close`:
    - `margin-top: 3.5rem` (56px), white background, `1px solid #E8E2DA` border, `16px` radius, `1.75rem 2rem` (28/32px) padding;
    - a flex column with `align-items: flex-start` (the button sits at the start) and a `1rem` (16px) gap;
    - below 760px the padding is `1.5rem 1.25rem` (24/20px), full width.
  - Inside the box, the pricing line and the upload line have `margin-top: 0`, and the upload line gets `font-weight: 600; color: var(--head)`.
  - The guide's own `.solution-cta` (outside a box) is not affected.
  - `.product-facts`: `margin-top: 2rem; padding-top: 1.25rem; border-top: 1px solid #E1DCD4`, `15px` for dt and dd, and dt in `var(--ink-soft)` (the "Last updated" grey, #6B7280). The labels keep their weight (700).
- **product-information/page.tsx:** the Company/Website `<dl>` moved from under the lede to after the "Last updated" line, as `<dl className="product-facts" data-product-facts="">`, with the same `dt`/`dd` content. `softwareGraph` and the `<script type="application/ld+json">` are unchanged.

## 4. Checks (UK pages only, one at a time)

One dev server (mine; none was running), on `http://hatchgrab.localhost:3000` with the new look on (the default, as in production). One headless Chromium, closed after each capture run.

- **"Before":** the edits were stashed, then the HTML and screenshots captured.
- **"After":** the edits were restored, then the same captured again.
- **Widths:** 390 and 1280.
- **Pixel comparisons:** full-page PNGs compared pixel by pixel. Two runs of the same code give 0 differing pixels, so captures are deterministic.

### 4.1 /uk footer

| | Before | After |
|---|---|---|
| 390px, column alignment | `text-align: start`, `align-items: flex-start` | **`center` / `center`** |
| 390px, column boxes | Product 20,10020 167×169 · Resources 203,10020 167×169 · Company 20,10217 167×82 · Legal 203,10217 167×82 | **identical** (same 2×2 grid) |
| 390px, link boxes | each 29px tall; widths 59/47/28/61, 116/103/144/133/47, 41/53, 49/41 | **identical sizes**. Centres 104 / 287 = each half's centre (heading centres too). |
| 390px, overflow | none | none |
| 390px, pixels | — | only rows 10023–10290 differ (the four columns); everything above the footer is identical |
| 1280px | — | **pixel-identical** (column positions 502/679/940/1121 as before) |

Tap targets: each link is a 29px-tall block (`padding-block: .3rem`), exactly as before. The change only moves the text within each half, so every target is the same size it was, and nothing overlaps.

### 4.2 The three solution pages: closing box

All three pages, at both widths:

- **The box:** background `rgb(255,255,255)`, border `1px solid rgb(232,226,218)` (#E8E2DA), radius `16px`, gap `16px`, space above **56px** (55px on the KDS page at 390px, rounding).
- **Padding:** `28px 32px` at 1280px, `24px 20px` at 390px. The box is full width on a phone (350px at 390px; 656px at 1280px, the content column).
- **Inside it, in order:**
  - the pricing line: **16px 400, rgb(75,85,99)**, the same as before;
  - the upload line: **16px 600, rgb(15,36,64)** (navy; was 16px 400 grey);
  - the "Upload my menu →" button: 177×48, at the box's start (x = box x + padding).
- **Above the box, nothing moved:**
  - pre-order 1280px: the section above ends at y 707, the same as before, where the pricing line started 35px below it;
  - the other pages likewise;
  - the first differing pixel on every page is inside the new 56px gap or the box.
  - The one exception, pre-order at 390px, is the fixed Next dev badge (x 1–102, y 837–875), which shows only on the dev server.
- **After the box:** the links list, the footer, and the page heights grew by 93–126px (the box's padding and border).
- **Overflow:** none at either width. Headings are identical (text, colour, size).

```
pre-order 1280: box 656×237 · pricing "No monthly fee on Pay as you go (0.99% on online orders). Card processing fees apply…" 16px 400 #4B5563
                · upload "Upload a photo of your menu and see your pre-order page in under 60 seconds." 16px 600 #0F2440 · button 177×48
```

### 4.3 /uk/product-information

- **Before:** the `<dl>` was block 3 of 19, under the lede (y 352 at 1280px, y 376 at 390px), 16px, labels 700 #4B5563.
- **After:** the order is `H1 P.lede H2 UL P P H2 UL H2 UL H2 UL P H2 UL H2 UL P.updated DL.product-facts`. **Company/Website are the last block**, after "Last updated", with a `1px rgb(225,220,212)` (#E1DCD4) divider and **15px**, labels **#6B7280** (700), values #4B5563. No overflow at either width. Headings are identical.
- **Visible text:** the same lines as before. The `diff` shows exactly the six lines (Company, HatchGrab Ltd, ",", United Kingdom, Website, https://www.hatchgrab.com) moving from lines 14–19 to 59–64, and nothing else.
- **JSON-LD diff (before vs after), byte-identical:**

| Page | JSON-LD |
|---|---|
| /uk | IDENTICAL (3,134 B) |
| /uk/food-truck-pre-order-system | IDENTICAL (3,194 B) |
| /uk/food-truck-online-ordering | IDENTICAL (3,194 B) |
| /uk/food-truck-kitchen-display-system | IDENTICAL (3,194 B) |
| /uk/guides/food-truck-pre-orders | IDENTICAL (2,230 B) |
| /uk/product-information | IDENTICAL (3,194 B), with the Organization unchanged |

Visible text on /uk, the three solution pages and the guide is identical before vs after, line for line. Same words in every language: no message or key changed.

### 4.4 Harnesses (one file at a time; failures compared line by line with HEAD `bd2152a4` in a scratch worktree, since removed)

| Harness | After | At HEAD | New failures |
|---|---|---|---|
| footer-1 | 57 / 8 | 57 / 8 | none |
| website-content-v3 (pins footer.module.css, solution and guide pages) | 43 / 0 | — | none |
| seo-wording | 28 / 0 | — | none |
| seo-wording-2 | 43 / 0 | — | none |
| site-chrome-1 | 27 / 8 | 27 / 8 | none |
| cwv-2 | crashes: `_lp-till-pack-2` patch | same crash | none (its checks never run, at HEAD too) |
| language-phase-0 | 145 / 19 | 145 / 19 | none |
| language-phase-1e-tidy | 52 / 99 | 52 / 99 | none |
| compare-de-1 | 71 / 20 | 71 / 20 | none |
| badges-manual-1 | 11 / 0 | — | none |
| compare-ux-1 | 38 / 1 | 38 / 1 | none |
| world-countries-1 | 157 / 21 | 157 / 21 | none |
| legal-languages-1 | 211 / 197 | 211 / 197 | none |
| faq-4 | crashes: `trial-column-1-table: no trial column — stale anchor` | same crash | none (its checks never run, at HEAD too) |
| france-notes-1 | 38 / 6 | 38 / 6 | none |

**No new failures, so nothing was re-pinned.** cwv-2 and faq-4 crash before their checks, as they already did at HEAD, so they can't say anything about this change either way. `npx tsc --noEmit -p .` exits 0, and ESLint on the changed TSX files is clean.

## 5. State left behind

- **Git:** `batch-2` = local `main` = **`b9b17689`**, **not pushed** (`origin/main` = `33f540c3`; a push of main deploys). This report follows in its own commit. The untracked docs/demo-origin-report.md and docs/gemini-claims-check-report.md were left untouched.
- **Nothing running.** My dev server is stopped (by id), the headless browser was closed after each run, and the scratch worktree is removed.
- Screenshots and metrics are in the session scratchpad (`/private/tmp/claude-501/s/642758041570/scratchpad/pt/`). They are not committed; docs/ images are git-ignored.
- **SQL:** none.

## 6. Undo (only if Dominic asks)

`git revert b9b17689` on batch-2, then fast-forward main to it. There is no database change.
