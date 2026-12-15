# footer-1b — bigger footer logo, balanced link columns

30 November 2026 · branch `batch-2` · nothing pushed or deployed, no database writes, no `.env` file opened.

## 0 · Summary

- **Logo:** from 721 px up, the footer wordmark is 40 px tall (it was 28 px). It keeps its proportions (182 × 40 px), and the App Store and Google Play badges below it keep their 40 px. Phone footer, header logo, words, links, badges and colours are untouched.
- **Columns (900 px and up):** each column is now as wide as its content, and the free width is shared out as three equal gaps — badges → Product, Product → Company, Company → Legal. The Legal column's longest line ends on the same pixel as the divider and the country pill. Text stays left-aligned in each column, and Arabic mirrors it.
- **Tablet (721–899 px):** keeps footer-1's arrangement; only the bigger logo applies.
- **Also fixed: an off-by-a-pixel boundary from footer-1.** Chromium rounded the tablet block's `720.01px` / `899.99px` to 720 / 900, so at exactly 900 px the tablet and desktop rules overlapped. At 720 px the overlap had no visible effect, which is why footer-1's phone proof was identical. Details in §1.
- **Commits:**
  - `9a7826f8`: `landing.css` only;
  - `95fe8e62`: `scripts/_lp-footer-1.cjs` and `scripts/footer-1.cjs`.
- **Checks:**
  - `footer-1` 43/0;
  - the footer set from footer-1's report: 31 run, 28 passed, 3 failed — exactly the recorded baseline;
  - `tsc` 0;
  - the phone footer is pixel-identical (10 pages × 4 widths × 2 engines, 80/80);
  - the layout was measured on 5 pages × 7 widths in both engines (35/35 each).

## 1 · Flags

- **Nothing in the prompt arrived garbled.**
- **"Keeping its proportions and link":** the footer wordmark has no link today. It is a plain `<img>`; only the header's wordmark links home. Adding one would be a link change, which this prompt rules out, so the footer logo stays unlinked as before. Say if you want it to link home; that would be a separate small change.
- **A boundary bug from footer-1, fixed here:**
  - Chromium measures media-query lengths in 1/64 px, so footer-1's tablet block `(min-width:720.01px) and (max-width:899.99px)` was read as 720 → 900.
  - At exactly 720 px it matched alongside the phone footer. That had no visible effect (its two rules have nothing to act on there), and footer-1's phone proof was pixel-identical.
  - At exactly 900 px it matched alongside the desktop rules, so 900 px showed the tablet arrangement.
  - With footer-1b's new 900 px rule, that overlap would have mixed the two layouts at 900 px (I saw it in the first measurement: the divider stopped short).
  - The tablet block is now `(min-width:720.015625px) and (max-width:899.5px)` (both exact in 1/64 px), and the 900 px block is its exact complement, `not all and (max-width:899.5px)`.
  - 721–899 px is unchanged; 900 px now gets the desktop arrangement in every browser. I checked `matchMedia` at 720, 721, 899 and 900: exactly one arrangement each.
- **Next's dev overlay showed "1 Issue" during one screenshot run** (the red pill over the footer's corner). It came from hot reloads while I was editing the stylesheet between runs. A fresh load showed no console errors or page errors on `/uk` or `/de`, and the retaken shots have no issue badge. The round "N" in the shots is Next's dev indicator, not the site.
- **The reference manual is still not updated** (as footer-1 noted); it needs a line for both in the next delta.

## 2 · What changed (`app/(public)/(site)/landing/landing.css`, 22 lines added, 1 changed)

- **The wordmark (desktop block, from 721 px):** `.hg-landing .foot-brand .foot-logo { height: 40px; width: auto; }`.
  - The image's `width="127" height="28"` attributes stay; CSS sizes it, so its proportions hold (measured ratio 4.548, the same as 127 / 28).
  - The selector is scoped to the footer's brand block, so the header's wordmark (`.nav-logo`) and the phone footer can't be reached.
- **Balanced columns (new block, from 900 px):** `.hg-landing .foot-wrap { grid-template-columns: repeat(4, auto); justify-content: space-between; }` and `.hg-landing .foot-apps { flex-wrap: nowrap; }`.
  - `auto` columns are as wide as their content. `space-between` puts the first column at the start and the last at the end, and gives the free width to the three gaps equally.
  - The divider and the bottom line span the same grid, so Legal's longest line, the divider and the pill all end at the grid's end.
  - The 2 rem column gap from footer-1 is the least gap. When a language's words leave no free width (Armenian at 900 px), the gaps are 2 rem and the link columns wrap between words.
  - The badges stay side by side (`nowrap`; from 900 px they always fit), so the first column is exactly the badges' width. Without this, Armenian at 900 px stacked the badges and the first gap grew to 152 px.
  - I also tried a `max-content` first column. It failed, because the bottom line spans all columns and its width was pushed onto that column first.
- **The tablet block's bounds** (§1). Its rules are unchanged.
- **Markup, words, links, badges, the country picker and colours:** unchanged. `footer-1` checks that `9a7826f8` touched only `landing.css`.

## 3 · Measurements

`docs/footer-1/measure1b.cjs` checks each page × width on the dev server:

- logo height and ratio;
- from 900 px, the three gaps equal (±1 px, at least 2 rem), and the Legal column's text end = the divider's end = the pill's end (±1 px; Range boxes of the heading and links, so the text itself, not the element);
- no heading or link overflowing its column, no sideways scroll, and the columns on one row.

| Page | 1440 | 1280 | 1024 | 900 | Tablet 899 / 820 / 721 |
|---|---|---|---|---|---|
| `/uk` (English) | gaps 203.9 ×3; Legal = divider = pill | 203.9 ×3; edges equal | 165.2 ×3; equal | 126.6 ×3; equal | footer-1's arrangement, logo 40 px |
| `/de` (German) | 168.3 ×3; equal | 168.3 ×3 | 129.6 ×3 | 91 ×3 | ✓ |
| `/ge` (Georgian, long) | 120.3 ×3; equal | 120.3 ×3 | 81.6 ×3 | 43 ×3 | ✓ |
| `/am` (Armenian, longest) | 102.6 ×3; equal | 102.6 ×3 | 63.9 ×3 | 32 ×3 (columns wrap) | ✓ |
| `/ae` (Arabic, RTL) | 190.8 ×3; mirrored, equal | 190.8 ×3 | 152.1 ×3 | 113.4 ×3 | ✓ |

- **Results:** Chromium 35/35, WebKit 35/35 (`docs/footer-1/measure-1b-chromium.json`, `measure-1b-webkit.json`).
- **Spot check as you asked:** English, two long languages (Georgian, Armenian), German and one right-to-left language (Arabic), rather than every language.
- **Phone footer (≤ 720 px):** the full footer-1 phone proof again — 10 pages × 360 / 390 / 430 / 720 px.
  - Chromium 40/40 and WebKit 40/40 identical to footer-1's "before" shots (0 pixels differ, no box moved);
  - `uk-390-1b.png` is byte-identical to `phone-390-uk-before.png`;
  - files: `phone-proof-1b-chromium.json`, `phone-proof-1b-webkit.json`.

## 4 · Screenshots (`docs/footer-1/`, "-1b")

- `uk-1440-1b.png`, `uk-1280-1b.png`, `uk-1024-1b.png`: desktop, balanced columns, the 40 px logo.
- `uk-820-1b.png`: tablet — footer-1's arrangement with the bigger logo.
- `uk-390-1b.png`: phone, pixel-identical to footer-1.
- `ae-1280-1b.png`: Arabic mirrors it — logo and badges on the right, Legal ending flush with the divider and pill on the left.
- `ge-1280-1b.png`, `am-900-1b.png`: the long languages (Armenian at 900 px with its columns wrapping inside).

## 5 · Harnesses

- **`scripts/_lp-footer-1.cjs`:**
  - `cssAsBefore` now puts footer-1b's hunks (`9a7826f8`) back first, then footer-1's (`ceb01114`), so every harness that reads it (compare-ux-1, cwv-1, site-chrome-1) gets the stylesheet before both;
  - new `cssBefore1b` puts back footer-1b alone;
  - both proved byte-exact against git (`ceb01114~1`, `9a7826f8~1`);
  - **none of the 19 re-pinned harnesses was touched.**
- **`scripts/footer-1.cjs`: 43/0** (was 35). The tablet check reads the new exact bounds. A new section 3b checks:
  - the 40 px wordmark (desktop block only);
  - the exact tablet bounds;
  - the 900 px block as its complement;
  - `repeat(4, auto)` + `space-between`;
  - the badges' `nowrap`;
  - start-aligned text;
  - `cssBefore1b(today) === 9a7826f8~1`;
  - that footer-1b changed only `landing.css`.
- **The footer set from footer-1's report (31 harnesses): 28 passed, 3 failed.** The three are the recorded baseline, failing on the same lines as before:
  - site-chrome-1 (the unclassified `admin/inbox` route);
  - legal-languages-1 (`lib/enquiries/answer-pack-server.ts`);
  - language-phase-1e (the sitemap lastmods).
- **Other checks:**
  - `tsc --noEmit`: 0;
  - ESLint on the two harness files: clean.
- **Not run:** a full sweep and a production build. The prompt asked for the footer set and quick visual checks. The change is one stylesheet, and `npm run build` passed on footer-1 an hour earlier.

## 6 · For Dominic to check (dev server still running)

- http://hatchgrab.localhost:3100/uk — widen and narrow the window: from 900 px the columns spread to the right edge; 721–899 px is the tablet layout; at 720 px and below, the unchanged phone footer.
- http://hatchgrab.localhost:3100/de
- http://hatchgrab.localhost:3100/ge (Georgian) and http://hatchgrab.localhost:3100/am (Armenian) — the long words.
- http://hatchgrab.localhost:3100/ae — right to left.

When you're done: `lsof -ti :3100 | xargs kill`, then `npm run dev` works again on 3000.

## 7 · Commits (batch-2, not pushed)

| Commit | What |
|---|---|
| `9a7826f8` | `landing.css`: the 40 px wordmark, the balanced 900 px columns, the tablet block's exact bounds |
| `95fe8e62` | `scripts/_lp-footer-1.cjs` (the undo covers footer-1b), `scripts/footer-1.cjs` (43/0) |

Not committed (as usual): this report, and the new files in `docs/footer-1/` (the "-1b" screenshots, `measure1b.cjs` and the measurement / proof JSON). Other sessions' uncommitted files were not touched.

## 8 · Undo (only if Dominic asks)

- `git revert 95fe8e62 9a7826f8` brings back footer-1's desktop footer exactly. The harness commit goes with it, because `footer-1.cjs`'s 3b checks would fail without the stylesheet.
- No database or deploy step.
