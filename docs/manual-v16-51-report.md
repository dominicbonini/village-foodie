# manual-v16-51 — report

11 December 2026 · branch `batch-2` · commit **fd0cc313** · nothing pushed or deployed, no database access, the dev server not touched.

## 1. Summary

`~/Downloads/reference-manual-delta-v16-51.md` is applied to `docs/reference-manual.md` as its HOW TO APPLY section says. The manual is now **V16.51**. The commit holds the manual, the five source reports and `docs/manual-v16-50-report.md`: 7 files, +1,631 / −51.

- **Version:** V16.51 was free. Line 1 now reads "HatchGrab Engineering Reference Manual · V16.51" and line 9 `**Version 16.51**`; a grep shows the two agree.
- **Changelog:** a new V16.51 entry sits at the top of `# Changelog`, with the delta's title word for word. It covers every bullet section A asks for, with figures taken from the reports, and ends with an **OBSERVED when applying** line recording section E's results.
- **Standing rule V16.47:** the delta's sentence is appended word for word, ending *(Appended V16.51.)*.
- **Open items:** the heading is now "(V16.51, 11 December 2026)", still the only list.
  - **70** gets a V16.51 bullet:
    - lp11, lp12 and lp13 and `i18n-dev-reload-check.cjs`, each with its last recorded result;
    - the refreshed results for lp3 to lp10;
    - lp7 and lp8 are current again;
    - lp2's intermittent CLS, and that the follow-up to treat anything below 0.001 as noise is written but not yet run;
    - `OUT=` is now honoured by lp2–9;
    - **`--live` has no recorded result.**
  - **72** gets one pointer only; see Flags.
  - **75:**
    - (c) the pricing switch is gone;
    - (f) the nine unread strip key groups are added;
    - (j) is marked still open;
    - (k) is new: when automatic social posting ships, change the line under "Automate your social media".
  - **78** gets a V16.51 bullet: 2.91 on cream, 3.05 on white, the strip at 5.95 and 17.2, and the closing link still needing the darker orange.
  - **80** is unchanged.
  - **81** gets a "Started" note and five Figma observations.
  - **82** is new: the FAQ setup answer, which Dominic will change himself in the FAQ admin.
- **§48**, updated in place, with superseded figures struck through or replaced:
  - "See your menu live": Choose Photo now sits under the animation on phones.
  - What it does: the two-line heading and the arcs on phones.
  - The rest-of-landing intro and type-scale exceptions.
  - **A new final backgrounds table**, with gaps, under the rule "fixed per section, neighbours checked by eye".
  - The feature strip, rewritten: a four-item table, the Figma styling table, the phone layout, and the superseded items recorded briefly.
  - Ordering: cream, plus the eyebrow and its de / fr / ar examples.
  - More: cream on desktop and white on phones, "Automatic schedule import", the glows, and the arcs on desktop.
  - Getting going: outlined numbers, rule and segment, accessibility, RTL.
  - Closing panel: white, with the spacing restored.
  - Footer: #0F2440, and the #16314F trial reverted.
  - `landingNew`: 119 keys, the V16.51 rounds, the unread keys, and the restart line corrected.
  - **A new subsection "Decorative arcs".**
- **Translations section:** the new **§77.13 "New keys in development — no restart (i18n-dev-reload, V16.51)"** covers:
  - the cause;
  - what dev reads from disk;
  - what still needs `split-messages`: client-component words, a brand-new namespace, the commit-time sweep;
  - production guarded by the markers, the `NODE_ENV` test and checks a1–a6 (a6 fails if precompile is switched off);
  - the two temporary faults.

  §77.6's "runs from `predev` and `prebuild`" now points to it. §48's "restart it before checking non-English pages" is struck through and corrected. No other restart-for-new-keys line exists in the manual.

## 2. Section E (read-only), as recorded in the OBSERVED line

| Check | Result |
|---|---|
| `grep -rn "offersOnlineCardPayments" components/public/landing` | **Not empty.** It matches `LandingPricing.tsx` (lines 9, 18, 69), `FeaturesPlanTable.tsx` (15, 73, 75, 76) and a history comment in `feature-strip-copy.ts` (27). The strip (`FeatureStrip.tsx`, `landing-sections.ts`) does not call it. |
| `hg-navy` in `landing-brand.css` | line 13 `--hg-navy: #0F2440;` ✓ |
| `ls … \| grep -i decor` | `decor-arcs.module.css`, `decor-arcs.tsx` ✓ |
| `i18n-dev-reload:dev-start` | `registry.ts` lines 25, 66, 165, 192; `messages.ts` lines 17, 60; `lib/i18n/dev-files.ts` exists ✓ |
| `socialTitle` in en-GB | "Automate your social media" ✓ |
| Uncommitted / production | `?? components/public/landing/`, `?? lib/i18n/dev-files.ts`, `?? lib/i18n/catalog/landingNew.ts`, ` M lib/i18n/registry.ts`, ` M lib/i18n/messages.ts`. Under `app/(public)`, only the Features page reaches the landing folder, through a `NODE_ENV !== 'production'` dynamic import of `features-look`; nothing there renders the new sections ✓ |

Extra read-only checks:
- **`landingNew` key count:** 119 in `messages/en-GB.json`.
- **Figma colours:** pixel counts of `~/Downloads/landing-design-refs/` using the repo's `sharp`, run from a scratch script:
  - `figma-feature-strip.png`: #FF6B11 41,557 px, #FF6A10 37,958 px;
  - `figma-getting-going.png`: #EF8B2C 13,109 px, and its band #16314F.
- **lp2 tolerance:** `scripts/landing-page-2-screens.cjs` has no 0.001 tolerance yet.

## 3. Flags

1. **Section E's first expectation does not hold literally.** The delta expects "no match in the landing code (only the function's own file and live callers elsewhere)". But `LandingPricing.tsx` and `FeaturesPlanTable.tsx` live in `components/public/landing/` and call it legitimately, and one comment names it. Recorded as reality: the strip no longer calls it, and the function is untouched.
2. **The `landingNew` total is in no report.** landing-page-13 gives no total. I counted 119 (110 after lp11, 116 after lp12, plus 3) and marked it OBSERVED.
3. **Item 81's colours (#FF6B11, #EF8B2C) and the navy (#16314F) are not measured in any source report.** They came from the planning chat via the delta. I checked them by read-only pixel counts and they match. This is recorded in item 81 and in the OBSERVED line.
4. **Item 70's "a follow-up to treat anything below 0.001 as timing noise has been written but not yet run" is in no source report**, and the lp2 script has no such tolerance. Recorded as the delta states and labelled as coming from the delta.
5. **`i18n-dev-reload-check.cjs --live` has no recorded result.** Its report says part (b) waited on a restart and was never run. landing-checks-refresh and landing-page-13 do show de / fr / ar words updating on refresh with no restart, so the mechanism works in practice, but the scripted part (b) is unrun. Recorded in item 70, §77.13 and the Changelog.
6. **Item 72 got one pointer**, although the delta does not list it. It said "food trucks," passes at 3.05:1 on the *white* ordering section, which has been false since landing-page-11 made that band cream (2.91:1). I added "⛔ V16.51: that band is cream since landing-page-11, so 2.91:1, item 78" rather than leave a contradiction.
7. **lp11 added to item 70 as well.** The delta names lp12, lp13 and the dev-reload check only, but lp11's script was in no current list either. I also marked lp7 and lp8 current again, because landing-checks-refresh made them read the More words from the messages. Without that, V16.50's "heading checks superseded" note would contradict their passing runs.
8. **Gaps.** The delta asks for the gaps "adjusted for what §8 of landing-page-12 restored". The final table therefore has:
   - More's phone top back at 64 (lp11's 24 undone);
   - pricing › closing back to 104 + 120 (64 + 64 on phones), which is 224 / 128 as in the 9 Dec values.

   The other three gaps are landing-page-11's.
9. **Contrast detail from landing-page-11 §3, recorded in item 78.** On cream, the ordering heading's "food trucks," and More's desktop "Explore all features →" now fail the large-text 3:1. The delta's summary only lists the white-band and cream ratios.
10. **The delta has no section D.** Nothing is missing because of that.
11. **Nothing in the prompt arrived garbled, and no two instructions contradicted each other.**

## 4. Commit

`fd0cc313` — `manual-v16-51: reference manual V16.50 → V16.51 — …`, with the Co-Authored-By line. Files:
- `docs/reference-manual.md`
- `docs/landing-page-11-report.md`
- `docs/landing-page-12-report.md`
- `docs/landing-page-13-report.md`
- `docs/i18n-dev-reload-report.md`
- `docs/landing-checks-refresh-report.md`
- `docs/manual-v16-50-report.md`

Nothing else was staged. Still uncommitted, on purpose:
- code, including `lib/i18n/*` and `components/public/landing/*`;
- `public/`, the message files and `docs/i18n/back/`;
- the scripts and screenshot folders;
- `next.config.ts`;
- other sessions' files;
- this report, which is written after the commit.
