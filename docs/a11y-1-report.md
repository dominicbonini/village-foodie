# a11y-1 — the feature strip's heading levels (17 December 2026)

Brief: fix the release-17 flag "Lighthouse accessibility 96 → 95 on /uk". The fix may change only heading levels / semantic markup, must be pixel-identical, and must not change any wording. No deploy, push, migration or dev-server restart. GB checks only. One commit on `batch-2`.

**Garbled spans or contradictions in the brief:** none found.

## 1. Summary

- **Cause:** one audit, `heading-order`. The four feature-strip headings were `h3`, directly after the hero's `h1`, which skips a level. Lighthouse flagged the first one (`<h3 class="…heading">`, "Works on any device").
- **Fix:** in `components/public/landing/FeatureStrip.tsx`, `h3` → `h2`.
  - Same class, same children, same words.
  - Nothing else in the product changes. The CSS file only had its comments updated.
- **Lighthouse on /uk (production builds), before → after:**

  | | Accessibility | `heading-order` | Performance median |
  |---|---|---|---|
  | Mobile | 95 → **97** (every run) | now passes | 86 → 86 |
  | Desktop | 95 → **97** (every run) | now passes | 99 → 99 |

- **Pixels:** **0 differing pixels** at 1440 and 390, in Chromium and WebKit, for the strip and for the whole page. Every computed style and box of the four headings is identical (733–736 properties each).
- **Committed** as one commit on `batch-2` (this report is in it). Not pushed, not deployed.

## 2. Diagnosis

1. Read the release-17 Lighthouse JSON for the "after" build (`final-mobile-1.json`). Three accessibility audits failed:
   - `color-contrast` (weight 7);
   - `heading-order` (weight 3) — one node, the strip's `h3`;
   - `label-content-name-mismatch` (weight 0, which doesn't count towards the score).

   The old landing (96) also failed `color-contrast`, so `heading-order` alone explains the drop.
2. **The page's heading order before the fix (GB /uk, 1440 and 390):** `h1` (hero) → `h3 ×4` (strip) → `h2` sections … `h2 ×3` in the footer. The strip is the only place a level is skipped. Every other `h3` sits under a section `h2`.
3. **Could `h2` change the look?** The page has element rules for `h2`:
   - `.hg-landing h2` (specificity 0,1,1) sets font-family, weight, colour, font-size, letter-spacing, line-height and margin-bottom.
   - Under 720px, `.hg-landing section h2` sets `text-align: center`.

   The strip's own rule `.root .heading` (specificity 0,2,0) sets every one of those properties, so it wins. The strip's root is already `text-align: center`. The browser's own `h2` defaults (size, weight, margins) are overridden the same way. So no visual change was expected, and §3 proves there is none.
4. **Why `h2` and not something else:**
   - A visually hidden `h2` above the strip would add words. The brief forbids wording changes.
   - Dropping the heading role would make the page less accessible.
   - The strip items are top-level topics after the `h1`, so `h2` is the honest level.

## 3. Proof

All in GB, on `/uk`. The text record is in `docs/a11y-1/evidence.txt`. The strip screenshots are in `docs/a11y-1/*.png` (git-ignored, like every docs image, so they exist locally only).

### 3.1 Pixel comparison (dev server, reduced motion, device pixel ratio 1)

**Method:**
- Captured before the edit and after it, on the same dev server (Fast Refresh only; the server was never restarted).
- Two "before" runs were compared first, to rule out noise. Result: identical.

**Results (differing pixels):**

| Engine | Width | Strip | Whole page |
|---|---|---|---|
| Chromium | 1440 | 0 of 1440×269 | 0 of 1440×8671 |
| Chromium | 390 | 0 of 390×154 | 0 of 390×10237 |
| WebKit | 1440 | 0 of 1440×269 | 0 of 1440×9044 |
| WebKit | 390 | 0 of 390×154 | 0 of 390×11058 |

**Computed styles:**
- Every computed property of each of the four headings is identical before and after (733 properties in Chromium, 736 in WebKit), with 0 differences.
- So are the boxes of the heading, its inner span and the line under it, and the text and class.

### 3.2 Lighthouse 12.8.2: production builds, `next start`, `/uk`

**Method:**
- Two builds, each in its own APFS clone in the scratch folder, built under the disk-space guard (`scripts/guarded.sh npm run build`, exit 0 both). The dev server's `.next` was never touched.
  - **Base:** HEAD 00183d62.
  - **After:** this change.
- Served on ports 3101 and 3102 at the hatchgrab host.
- Mobile: 5 runs per build. Desktop: 3 runs per build.

| | Performance (runs) | Median perf | Accessibility | Best practices / SEO | Median FCP / LCP / TBT / CLS | `heading-order` |
|---|---|---|---|---|---|---|
| Mobile, base | 56/86/86/86/86 | 86 | 95 ×5 | 100 / 100 | 1.80 s / 4.06 s / 63 ms / 0 | fail ×5 |
| Mobile, after | 96/86/86/86/86 | **86** | **97 ×5** | 100 / 100 | 1.81 s / 4.06 s / 62 ms / 0 | **pass ×5** |
| Desktop, base | 99/99/99 | 99 | 95 ×3 | 100 / 100 | 0.41 s / 0.85 s / 0 / 0 | fail ×3 |
| Desktop, after | 99/99/99 | **99** | **97 ×3** | 100 / 100 | 0.41 s / 0.85 s / 0 / 0 | **pass ×3** |

**The two outlier runs are not caused by the change:**
- Base run 1 was a cold first request: TBT 835 ms, LCP 6.4 s.
- After run 1 had an early LCP of 2.4 s.

This is why mobile got 5 runs rather than 3. The other four runs of each build are identical: 86, LCP 4.06 s.

**Base scored 95, not 96.** That matches release-17's measurement of HEAD. The 96 was the old landing.

**Still failing after the fix (not touched; outside this brief):**
- `color-contrast`: the orange "Try free" button and pills, and small grey hero text.
- `label-content-name-mismatch`: the country button's `aria-label`.

These are the remaining accessibility points. Fixing them changes colours or wording, so it would need your decision.

## 4. What changed

| File | Change |
|---|---|
| `components/public/landing/FeatureStrip.tsx` | `<h3 className={s.heading}>` → `<h2 className={s.heading}>`; a comment explaining why (keep `h2` while the strip comes before the first section heading). |
| `components/public/landing/feature-strip.module.css` | Comments only: "`h3`" → "`h2`" / "the heading". No rule changed. |
| `scripts/landing-page-2-screens.cjs` | The strip's heading texts are read from `h2`. The section-title sizes (`.hg-brand h2`) now exclude the strip's item headings (`:not([data-strip-icon] > h2)`), and its per-section item sizes include them (`h3, [data-strip-icon] > h2`). Without this, the 46px / 32px section-title check would have picked up the strip's 22px / 14px. |
| `scripts/landing-page-9-screens.cjs`, `-11`, `-12`, `-13`, `-14` | The strip's `h3` selectors → `h2` (landing-page-14 also in its `OFF` style and the `h2 > span` measurements). |
| `docs/reference-manual.md` | V17.1 (details in §6). |
| `docs/a11y-1/evidence.txt` | The pixel, style and Lighthouse record (new). |

**Release-17 named three harnesses.** There are six: landing-page-9, -12 and -13 also read the strip's `h3`.

## 5. Harnesses

**The six landing-page-*-screens harnesses:**
- None of them is in `scripts/harnesses.json`; they are among the 78 unregistered files the runner warns about.
- Each loops over several countries (uk, us, de, fr, ae, …) and has no GB-only switch. Because of the brief's "GB check only" they were **not run in full**.
- Instead, every new selector was run in the browser on GB pages: `/uk` and `/dev/landing-preview?country=uk`, at 1440 and 390.
  - Each one finds the same four headings, with the same text, as before the change.
  - The strip's sizes are still 22px (desktop) and 14px (390).
  - `h2 > span` finds 4. No strip `h3` is left.
  - landing-page-2's section-title sizes are again only 46px / 32px; without the `:not(...)` they would have been 22px + 46px.
  - All 4 checks passed.

**The registered harnesses that render the landing:**
- These are the 37 in release-17's Caveat list (marketing pages through the font stub). All were rerun on the changed tree and compared with release-17's rerun logs from 16 December.
- **36 of 37 end with exactly the same pass/fail line.**
- The 37th, contact-1, fails in the same place in both runs: section 6 stops on `git show 7bc53b81:<file>` for a file that did not exist in that commit.
  - Only the file it reaches first differs: `lib/i18n/dev-files.ts` then, `lib/delivery/rules.ts` now. Release-17's commits changed which files differ from that base.
  - Sections 1–5 read the same. Nothing to do with headings; it was already failing.

**No other harness reads the strip's headings.** I grepped every registered harness for `h3`/`h2`; the hits are the contact page, newsletter, truck-card and order-page headings.

**Other checks:**
- `tsc --noEmit -p .`: clean.
- The "after" production build: exit 0.

**I made one slip.** Running `node scripts/run-harnesses.cjs --help` started a full run, because the runner has no help flag. I stopped it within two minutes: no harness processes were left and no files changed.

## 6. Reference manual: V17.1

The manual recorded the strip's heading level (Open items 101 and §48's Lighthouse line), so it is updated:
- the header is V17.1, and the Open items heading is dated 17 December 2026;
- **V17.1 changelog entry:** what changed, the proof, and the two audits still failing;
- **Open items 101:** marked done, and the old text struck through;
- **§48 "Proved (release-17)":** the Lighthouse line gets "Fixed V17.1";
- **§48 "Feature strip":** a new rule paragraph covering:
  - headings are `h2` and why;
  - the landing's heading order;
  - the harness selector `[data-strip-icon] > h2`;
  - they go back to `h3` only if the strip ever moves below a section heading.

## 7. Not done / for you

- **Deploy:** this rides with the batch-2 deploy. Nothing extra to do. No migration, no env change.
- **The remaining accessibility points** (`color-contrast`, `label-content-name-mismatch`) need colour or wording decisions. Untouched.
- **The six landing-page-*-screens harnesses** are still unregistered, and they were only checked in GB (§5).

## 8. Housekeeping

- **Servers:** the two `next start` servers I started (PIDs 76489 and 76472) are stopped. Dev server PID 81052 was never restarted.
- **Clones:** both build clones are deleted from the scratch folder, including the `.env.local` copies the clone carried. No `.env` file was opened, listed or read.
- **Database:** no SQL was run. Nothing in the database changed.
- **Git:** the staged list was checked for secrets before the commit. Docs images stay git-ignored.

## Undo (only if Dominic asks)

`git revert <the a11y-1 commit>` puts the strip back to `h3` and the manual back to V17.0. There is no database step.
