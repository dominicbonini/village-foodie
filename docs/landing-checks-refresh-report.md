# landing-checks-refresh — the landing check scripts brought up to date

10 December 2026 · branch `batch-2` · only `scripts/landing-page-*-screens.cjs` changed (plus this report). No page, style or message file touched. Nothing committed or deployed. The dev server was not restarted.

**Status: every script passes against the running dev server except one tiny intermittent layout shift, which is a measurement of the page, not a stale expectation.**
- 10 of the 11 scripts (`landing-page-3` to `-12`) pass in full.
- `landing-page-2` fails one check in 3 of 4 runs: a 0.0000285 layout shift at 390px. It passed in the baseline run and in the 4th run, and three separate runs outside the script measure none (§3.3, §4).
- German, French and Arabic words had all loaded, so no check needed the "skipped — waiting for restart" mark.

---

## 1. How the stale expectations were found

Each of the 11 scripts was first run **as it stood** against the running dev server, with the screenshots written to a scratch folder (§2, change 0). Every failure was then traced to its cause:

- either a later round deliberately changed the page (→ the expectation was updated);
- or it is something the page actually does today (→ left alone and reported, §3).

The run with the new expectations then gave the results in §4.

| Script | Before (baseline) | After |
|---|---|---|
| landing-page-2 | 57 ✓ · 20 ✗ | 77 ✓ · 1 ✗ in 3 runs (intermittent layout shift, §3.3); 78 ✓ in the 4th |
| landing-page-3 | 31 ✓ · 2 ✗ | 33 ✓ |
| landing-page-4 | 37 ✓ · 5 ✗ | 48 ✓ |
| landing-page-5 | 113 ✓ · 1 ✗ | 115 ✓ |
| landing-page-6 | could not start (reads its baseline from its output folder) → then 63 ✓ · 4 ✗ | 67 ✓ |
| landing-page-7 | 54 ✓ · 15 ✗ | 77 ✓ |
| landing-page-8 | could not start (same reason) → then 60 ✓ · 14 ✗ | 74 ✓ |
| landing-page-9 | 131 ✓ · 7 ✗ | 138 ✓ |
| landing-page-10 | 233 ✓ | 233 ✓ |
| landing-page-11 | 181 ✓ · 1 ✗ (its first run already had the new expectations) | 182 ✓ |
| landing-page-12 | 216 ✓ | 216 ✓ |

## 2. Every change, by script

**Change 0, in all of `landing-page-2` to `-9`:** `OUT` can now be set.

These scripts wrote their screenshots and `checks.json` straight into `docs/landing-page-N/`, overwriting each round's evidence on every run. They now honour `OUT=<folder>`, as `-10` to `-12` already did. The default is unchanged. Every run for this task wrote to the scratch folder, so nothing under `docs/landing-page-N/` changed.

`-6` and `-8` read their `baseline-before.json` from that folder, so they now read it from `docs/landing-page-6/` and `docs/landing-page-8/` directly, whatever `OUT` is.

### Asked for: the white closing panel and its restored gap

| Script | Was | Now |
|---|---|---|
| landing-page-11 | closing panel **cream** | **white** at 1440 and 390 |
| landing-page-11 | gap pricing › closing **56 + 56** (1440), **32 + 32** (390) | **104 + 120** (1440), **64 + 64** (390) — measured exactly that in uk, us, de and ar |
| landing-page-2 | (already expected white; failed only on its other expectations, below) | backgrounds list updated, closing white |

### Made stale by landing-page-11 (all-cream landing, footer navy)

| Script | Was | Now |
|---|---|---|
| landing-page-2 | backgrounds alternate cream / white (ordering white) | everything cream except testimonial (white), Getting going (navy), closing (white); More cream at 1440 |
| landing-page-2 | US pricing **white** (the old testimonial switch) | cream; the "no testimonial in the US" part dropped (the testimonial is in every country since landing-i18n-1) |
| landing-page-4 | new footer = live footer pixel for pixel (live #0F172A) | the live footer is painted in the landing navy **#0F2440** and bottom line **#8792A4** for the comparison only. Every other pixel must still match exactly (0 differing at 1440 / 768, both browsers). New check: the new footer is #0F2440 at 1440, 768 and 390. |
| landing-page-7 | More's band **white** between cream and navy; "no two neighbours alike" | More **cream at 1440** and **white at 390** (below), between What it does (cream) and Getting going (navy). The "no neighbours alike" rule is gone with the all-cream page. |
| landing-page-7, -8 | More's desktop cards **cream** | **white** (1440 / 900 / 768) |

### Made stale by landing-page-12 and its follow-ups

| Script | Was | Now |
|---|---|---|
| landing-page-2 | strip: "Paid straight to you", "Set up in minutes" | "**Paid upfront**", "**15-minute setup**" (GB takes card payments) |
| landing-page-2 | every item title 22px (18 on phones) | the same, except the strip's phone headings at **17px** (and More's own card size, below) |
| landing-page-9 | strip headings on phones **18px** | **17px** (weight 500 still inside its 500–600 range) |
| landing-page-11 | strip headings on phones **400, 15–16px**, "No signal? Keep serving" on one line | **17px / 500**. The one-line rule is dropped: with two equal halves it wraps by design, and `landing-page-12-screens.cjs` checks the strip's own layout. |
| landing-page-11 | More on phones: cream band, white cards, top padding 24 | **white band, cream cards** (shadow kept); What it does › More **40 + 64** |
| landing-page-7 | (no phone colour check) | new check at 390, also RTL and pseudo: the band white, the cards cream with their shadow |
| landing-page-6 | the section shorter by exactly the visual's lost height | below 940px, that minus **6px**, because "Choose Photo" now sits under the animation (28px below it). Measured +6.0px at 768 and at 390 alike, 0 at 1440 where the button is hidden (§3.2). |

### Made stale by earlier rounds (needed for "English must pass in full")

These are outside the three rounds named in the task, but they failed for the same reason: a later, intended change.

| Script | Was | Now | Changed by |
|---|---|---|---|
| landing-page-2 | section order without More | More between What it does and Getting going | landing-page-7 |
| landing-page-2 | item titles all 22 / 18 | More's card titles are their own size: **16px**, **14.5px** on phones | landing-page-7 / -8 |
| landing-page-2 | RTL / pseudo at 390: "nothing outside the sections" counted More's cards | cards inside a sideways-scrolling row are left out (that row overflows by design) | landing-page-7 |
| landing-page-7, -8 | More's words hard-coded ("And there's more.", "Automatic schedule imports", …), orange accent "more" | **read from `messages/en-GB.json`** (`landingNew.more`, the staff title from its live key), so a later rewording needs no script edit; accent "**More than**" | landing-page-10 / -11 |
| landing-page-8 | RTL: an English "Explore … ←" link on the Arabic page | More's link on the Arabic page is translated now, so the check is that link, whatever its language: it must end "←" with no "→" | landing-i18n-1 |
| landing-page-8 | phone cards ≤ 120px tall | **≤ 136px** (≤ 153 pseudo-localised) — see §3.1 | landing-page-10 |
| landing-page-3 | the quote exactly the live key's words | the same words inside the language's quotation marks (`landingNew.testimonial.quoted`, "“…”" in English) | landing-page-10 |
| landing-page-9 | photo alt "A yellow food truck with its menu on display" | `landingNew.ordering.photoAlt` from the messages ("Customers queuing at a food truck’s serving window") | landing-i18n-1 |
| landing-page-4 | the live footer, **the frame** and the wordmarks unchanged against HEAD | the frame (`components/landing/MarketingFrame.tsx`) left out; the live footer and the wordmarks still must be unchanged | site-look-1 (the dev-only "new look" cookie) |
| landing-page-5 | live pop-up, menu, frame, `app/(public)`, demo API **and messages** unchanged against HEAD | the frame and `app/(public)/(site)/features/page.tsx` left out. The messages are now compared **key by key**: every key in HEAD's 114 authored message files must be unchanged; new keys are allowed. 0 changed. | site-look-1 / -2; the translation rounds only added keys |

### Item 3: unloaded words reported as skipped

- **landing-page-11, -12:** already counted a non-English page still showing English as "restart the dev server, not failed". The wording is now the requested one: each such check prints `⏭️ [scope] …: skipped — waiting for restart`, and a closing line counts them.
- **landing-page-10:** had no such rule. Its German, French and Arabic checks (More's eyebrow and cards, the quote, the pricing heading and line) would simply have failed. A check that shows the English `landingNew` words, or a raw key, on a non-English page is now "skipped — waiting for restart", never failed.

## 3. Points for you

1. **More's cards on phones are taller than landing-page-8's limit.**
   - landing-page-8 held them to about 120px (the brief said ~110).
   - landing-page-10's longer card wording (stock, events, imports, certificates) makes every card **134.75px** in English (151.63 pseudo-localised), with the same padding and type. Arabic still fits under 120.
   - I raised the cap to today's height (136 / 153), so it still catches any further growth.
   - If you want them back near 110–120, that is a page change (shorter words or smaller text). Tell me and I'll do it as its own task.
2. **The 6px in landing-page-6 is inferred, not documented.**
   - The section is exactly 6.0px taller than landing-page-6's measurements predict, at both stacked widths (768 and 390), and unchanged at 1440.
   - The only later change to that section below 940px is "Choose Photo" moving under the animation.
   - The old CSS isn't kept anywhere, so I couldn't measure the before directly.
3. **A tiny intermittent layout shift on phones.**
   - `landing-page-2`'s CLS check at 390 (Chromium) measured exactly 0.0000285 in three runs. It passed in the baseline run and in a fifth run (a copy logging the shift's source, which then never happened). Three separate runs of the same steps outside the script measured no shift at all.
   - `landing-page-11` once saw a similar shift (0.00013) on the Arabic page at 390, from the hero's phone status bar and home bar. Its next run passed.
   - Neither is a stale expectation, so I didn't loosen them. It looks like a timing effect in the hero's phone drawing when the server is busy. Worth a look in a later hero task if it keeps appearing.
4. **The git-diff guards in landing-page-4 / -5** now leave out exactly the files later rounds changed on purpose: the frame (site-look-1) and the Features page (site-look-2). Once those changes are committed, the guards can go back to the whole folders.

## 4. Re-run on the running dev server

- All 11 scripts were run with the new expectations, one after another. The command was `I18N1_BASELINE=<landing-i18n-1 baseline> OUT=<scratch>/out-N node scripts/landing-page-N-screens.cjs`.
- Results are in the §1 table.
- landing-page-7 had a name clash in my first edit: a local `html` variable hid the new helper, and it stopped after its first two checks. After the rename it ran again: 77 ✓.
- **English passes in full** in every script, except landing-page-2's intermittent shift (§3.3). lp2's third run: see the line at the end of this section.
- **German, French and Arabic:** every word check in landing-page-10, -11 and -12 found the language's own words: 0 skipped, 0 failed. The dev server serves fresh messages (i18n-dev-reload), so no restart was needed. landing-page-12's German, French and Arabic strip checks all pass.
- **lp2, run again:** 77 ✓ · 1 ✗ (the same 0.0000285 at 390). Then a scratch copy of the same script, identical apart from logging what shifts: **78 ✓ · 0 ✗**, no shift at either width. In all, landing-page-2's layout-shift check at 390 passed 2 of 5 runs. It comes and goes, and the refresh didn't change that check.

## 5. Prompt

No span arrived garbled, and no instructions contradict each other.

One scope note: the task names landing-page-11, -12 and the white panel. "English must pass in full" also needed the expectations that earlier rounds had made stale (landing-page-7 / -8 / -10, landing-i18n-1, site-look-1 / -2). I updated those too, and they are listed separately in §2 so you can see which is which.
