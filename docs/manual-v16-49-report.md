# manual-v16-49: reference manual V16.48 → V16.49

9 December 2026 · branch batch-2 · **committed `2ddace85`** (not pushed) · no deploy · no database access · the dev server untouched.

## Summary

`~/Downloads/reference-manual-delta-v16-49.md` is applied to `docs/reference-manual.md` as its HOW TO APPLY section says. It records the new landing header and the animated hero (landing-hero-1 → -4) in their final v4 state. One commit holds the manual and the four landing-hero source reports, and nothing else.

## 0. Flags

- **Nothing arrived garbled, and no two instructions conflict.** The prompt's commit list matches the delta's step 6.
- **V16.49 was free** (no other session had taken it), so it is used everywhere.
- **Where the delta differs from what I observed, I recorded reality** (step 7) in the changelog's OBSERVED line:
  1. **The photos were fetched by a web-fetch agent in a Claude Code session**, not by Cursor (`docs/hero-photos-2-report.md` §"How the photos were fetched").
  2. **The drawing's `role="img"` label is not yet translated.** It is `devicesLabel`, an English string in `hero-copy.ts`, like the hero's other new words. The new §48 subsection says so.
  3. **The clock icon is the phone layout's only.** On desktop the 60-second note is two plain lines beside the button. The §48 subsection says so.
  4. **Open items had no separate "contrast pairs deferred to the Figma stage" list** for section B to add to. The only such list is inside item 72 (its three pairs).
     - So that I did not start a second list, the two new pairs went in as a **new item 78** that points to item 72's three.
     - The phone-camera "See your menu live" item is **79**.
- **The photos' background matches.** The images' corner pixel samples as #2A211A, which is #2B211B after JPEG compression.

## 1. What changed in the manual

1. **Version:** the header's line 1 and `**Version 16.49**` both read V16.49 (grepped: they agree). The cover month was already December.
2. **Changelog:** section A sits at the top of `# Changelog`, **word for word** (checked by string match: present once). It is followed by one **OBSERVED when applying (9 Dec, read-only, section E)** line: the matches, plus the four differences in §0.
3. **Open items** (the one list), heading → `(V16.49, 9 December 2026)`:
   - **70:** a new bullet adds `scripts/landing-hero-4-screens.cjs` to the by-hand list, and marks `landing-hero-1/2/3-screens.cjs` superseded (records of their rounds, not for the sweep);
   - **72:** "greyed ~~12:45~~ 17:45" and "~~'12:15 PM'~~ '5:15 PM'", plus a note that the sample data is now 17:15 / 17:30 / 17:45 (full) / 18:00 and "Bella Pizza", with the old values struck;
   - **77:** replaced in place with the delta's "The new header + hero" text (a)–(e);
   - **78 (new):** the contrast pairs deferred to the Figma stage ("Try free" 15px bold and "Upload my menu →" 18px bold, white on #F26B1D, 3.05:1);
   - **79 (new):** "See your menu live" → the phone-camera version.
4. **The V16.47 standing rule ("new landing sections load in two steps")** has the hero exception appended: whole device drawing ≥ 99% visible for 400ms, or 85% when taller than the viewport; the first, priority unit. *(Appended V16.49.)*
5. **§48:**
   - **A new subsection, "The new header and the animated hero (V16.49, standalone, not on the landing)",** sits after the chalkboard subsection. It covers the files; the header's contents and targets; the hero text; both drawings (952 × 480, and 520 × 440 below 760px) and what each screen shows; the 7.6s timeline; the play rule; the end frame; the photo set and credits; the accepted simplifications; the shared Bella Pizza / Market Square 5pm–9pm data; and the checks.
   - **"The animated feature cards":** the slot times are now 17:15 / 17:30 / 17:45 (full) / 18:00 (the timeline, the capacity-box width note and the contrast line), and the social-post card's truck is "Bella Pizza". The heading notes "sample data V16.49".
   - **The landing preview:** the hero row's current / **New header + hero** (default) / hidden choice, and the `?s=hero:current,…` pin for scripts that need the live hero.

`git diff --stat` for the manual: 128 insertions, 16 deletions.

## 2. Section E (read-only), as found

- `components/public/landing/` has `HeroIsland.tsx`, `HeroOrderDemo.tsx`, `LandingHeader.tsx` (+ `landing-header.module.css`, `landing-header-copy.ts`), `hero-animator.ts`, `hero-copy.ts`, `hero-photo-credits.ts`, `hero.module.css`.
- `public/landing/hero/` has **7 images**: six thumbs and `detail-margherita.jpg`.
- No "Luca" under `components/public/landing`. "Bella Pizza" is in `hero-copy.ts`, `what-it-does-copy.ts`, `HeroOrderDemo.tsx` and a `hero.module.css` comment.
- `section-motion.ts` has `priority` and `holdMs` (`PlayInTurnOptions`, line 127).
- Nothing under `app/(public)` or `components/landing` imports `HeroOrderDemo` or `LandingHeader`.
- The landing code is still uncommitted: `?? components/public/landing/`, `?? public/landing/`, ` M next.config.ts`.
- The header claims hold: the logo is 168 / 128px (`--hh-logo-w` / `--hh-logo-w-phone`), the header is `position: sticky`, "Try free" is `pricing.card.tryFree`, and the phone menu is a `<details>`.

## 3. Commit

`2ddace85` — "manual-v16-49: reference manual V16.48 → V16.49 — …" with the Co-Authored-By line. Files:
- `docs/reference-manual.md` (M)
- `docs/landing-hero-1-report.md` (A)
- `docs/landing-hero-2-report.md` (A)
- `docs/landing-hero-3-report.md` (A)
- `docs/landing-hero-4-report.md` (A)

**Not committed, on purpose:**
- the landing code (`components/public/landing/`, `app/(app)/dev/*`, the landing scripts);
- `public/landing/` and `next.config.ts`;
- other sessions' modified docs and screenshots;
- this report.

Nothing was pushed or deployed.
