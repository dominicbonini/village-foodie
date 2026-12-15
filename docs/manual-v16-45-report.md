# manual-v16-45: reference manual V16.44 → V16.45

7 December 2026 · branch `batch-2` · commit `12531ba8` (not pushed). Source: `~/Downloads/reference-manual-delta-v16-45.md`, applied as its HOW TO APPLY section says.

## 0 · Summary

- **The manual is now V16.45.** The header (line 1) and the front matter (`**Version 16.45**`, line 9) agree.
- **What went in:**
  - the V16.45 changelog entry at the top of `# Changelog`, word for word, plus an OBSERVED line with section E's results;
  - Open items 70–72, added after 69, with the heading set to `(V16.45, 7 December 2026)`;
  - a new subsection at the end of §48;
  - two bullets at the end of §87.1;
  - one sentence appended to rule 35.aq-1.
- **Checked by script:** every section of the delta is in the manual verbatim. The diff changes only the four lines the delta replaces (the two version strings, the Open items heading, the end of 35.aq-1) and otherwise only adds text.
- **Committed:** `docs/reference-manual.md` and the two untracked source reports, `docs/chalkboard-section-1-report.md` and `docs/chalkboard-section-2-report.md`. The chalkboard code files stay uncommitted, as the delta says. Nothing from another session was committed or touched.

## 1 · Flags

- **Nothing in the prompt or the delta arrived garbled, and no instructions contradict each other.**
- **The delta has no section D.** It goes A, B, C, E, and nothing in it refers to a D, so I read it as a lettering gap, not missing content.
- **V16.45 was free.** No other session had taken it: the manual mentioned no V16.45, it had no uncommitted changes, and its last commit was V16.44 (`1c5ffe10`). The delta's own number is used everywhere.
- **Open items 70–72 have no group label.** That follows V16.44, whose 67–69 sit directly after 66 with none. The delta didn't ask for one.
- **The OBSERVED line is the entry's last bullet**, as in earlier entries.
- **The front matter's month line still reads "November 2026"** (line 11). The delta asks only for the two version strings, and earlier deltas left that line alone too. Say if you want it to read December.
- **Not pushed.** Only you push and deploy.

## 2 · Section E: what I observed (read-only)

| Check | Delta expects | Observed |
|---|---|---|
| The chalkboard files exist and are uncommitted | yes | `?? app/(app)/dev/chalkboard-section/`, `?? components/public/landing/`, `?? docs/chalkboard-section-1/`, `?? scripts/chalkboard-section-1-screens.cjs`; `git ls-files` finds none of them tracked ✓ |
| `grep -n "zoom"` in `chalkboard-to-menu.module.css` | no `zoom` rule | 2 matches, both inside comments (lines 71 and 79); no rule ✓ |
| `grep -n "rootMargin"` in `ChalkboardToMenu.tsx` | `'800px 0px'` | `rootMargin: CHALK_MARGIN` (line 132), with `const CHALK_MARGIN = '800px 0px'` (line 54) ✓. The value comes through a named constant; the effect is the same. |
| Nothing under `app/(public)` or `components/landing/` imports `ChalkboardToMenu` | none | none ✓ (only `app/(app)/dev/chalkboard-section/page.tsx` and `scripts/chalkboard-section-1-screens.cjs` name it) |

Reality matches the delta, and the OBSERVED line in the changelog says so.

## 3 · Where each part went

| Delta part | Manual location now |
|---|---|
| Version (step 2) | line 1 `· V16.45`; line 9 `**Version 16.45**` |
| B: Open items heading | line 129: `# Open items (V16.45, 7 December 2026) — THE ONLY CURRENT LIST` |
| B: items 70, 71, 72 | lines 510–521, straight after item 69 |
| A: changelog entry and OBSERVED line | from line 774, the first entry under `# Changelog`, above V16.44 |
| C: §48 subsection "The chalkboard → online menu section (V16.45, standalone, not on the landing)" | line 32117, the last subsection of §48, just before `# 49. Deploy posture` |
| C: §87.1 "Caveat — agreed exception" and "Orange buttons" bullets | lines 40159–40167, after §87.1's last bullet, before `## 87.2` |
| C: rule 35.aq-1 | the bullet now ends "…(the router reads it to tell a country page from anything else — cwv-2). Exception (V16.45): Caveat for the chalkboard section, loaded only near the viewport (§87.1)." |

## 4 · How it was checked

- **Applied by a script.** It took each part from the delta file by line range, checked each range's first and last lines, and inserted it at an anchor that had to occur exactly once. It stops on any mismatch rather than guessing.
- **Afterwards:**
  - The changelog entry, items 70–72, the §48 text and the §87.1 text are each in the manual verbatim (script check), and so is the 35.aq-1 sentence.
  - `git diff -U0` lists only four removed lines, each replaced in place: the two version strings, the Open items heading, and the end of 35.aq-1. There are 89 lines added in total.
  - `grep -nE "V16\.4[45]|Version 16\.4[45]"`: line 1 `V16.45` and line 9 `Version 16.45` agree.

## 5 · Commit

| Commit | Files |
|---|---|
| `12531ba8` manual-v16-45 | `docs/reference-manual.md`, `docs/chalkboard-section-1-report.md`, `docs/chalkboard-section-2-report.md` |

- Before committing, nothing was staged by any other session. I added and committed only these three paths by name, and nothing is staged after the commit.
- Not committed:
  - this report (as with earlier manual reports);
  - the chalkboard code files (on purpose);
  - every other session's uncommitted change.
