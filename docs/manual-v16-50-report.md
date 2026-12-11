# manual-v16-50: reference manual V16.49 → V16.50

10 December 2026 · branch batch-2 · **committed `e4fb3a68`** (not pushed) · no deploy · no database access · dev server untouched · no `.env*` file opened.

## Summary

I applied `~/Downloads/reference-manual-delta-v16-50.md` to `docs/reference-manual.md` as its HOW TO APPLY section says.
- It records the new landing in its final state, built standalone, together with the dev-only "new look" switch, the Features page's phone rows and the translations.
- Its sources are the 15 reports landing-capture-1, landing-ordering-1, landing-page-2 … -10, site-look-1/-2 and landing-i18n-1/-2.
- One commit holds the manual, those 15 reports and `docs/manual-v16-49-report.md`, and nothing else.

## 0. Flags

**Nothing arrived garbled, and no two instructions conflict.**
- The prompt's commit list matches the delta's step 6.
- **V16.50 was free**, so it is used everywhere.

**Where the delta and what I observed differ, I recorded reality** (as the delta's own step 7 and its intro say). Each difference is in the changelog's OBSERVED line:

1. **Page order.** The delta puts "See your menu live" straight after the ordering section and lists "FAQ (live)".
   - The code (`landing-sections.ts`), landing-page-7 and landing-i18n-1 have it **after Getting going**: hero · strip · ordering · What it does · More · Getting going · See your menu live · testimonial · pricing · closing · footer.
   - There is **no FAQ section**: the live landing has none to place (landing-page-2).
2. **The testimonial's byline** is the live key's "Nadia & Bogdan — owners", not "Nadia & Bogdan, owners". landing-page-3 kept the live wording.
3. **⚠️ The upload pop-up's privacy line is still the short one.**
   - The delta says Dominic chose **1B**, which keeps "…and may contact you about setting up HatchGrab".
   - The code shows "We'll email you your demo link." + "Privacy policy" (`landingNew.upload.emailNote`), which is landing-page-5's 1A as built.
   - It is recorded as **Open items 75 (j)**. The change needs a new key translated in every locale, because the live `demoUpload.emailNote` has its own link markup.
4. **The new-look cookie is not shared across hosts.** The delta says it "now reaches both `localhost` and `hatchgrab.localhost`".
   - What landing-page-10 actually did: on a non-HatchGrab host, the preview's page links go to the HatchGrab dev host with `?look=new`, and that sets the cookie there.
5. **"Send us a message"** opens one contact form in the page's language, not a form per country.
6. **The Features phone columns are 58 px** (50 px at 320). The delta and the code agree, but site-look-1's report recorded 62 / 52 and no report records the change.
7. **"See your menu live" text centred on phones** is in the code (below 940 px), but no report records it.
8. **The delta has no section D** (it goes A, B, C, E). Nothing was missing to apply.
9. **Contrast:** "FOOD TRUCKS" (the hero's "food trucks.") **passes** at 3.05:1 as large text (landing-page-2). It goes under item 78 as a pass, not as a failing pair.

**Judgement calls:**
- **Item 78's "EVERYTHING ELSE YOU NEED"** (orange on the white More band) was not measured by landing-page-10. I gave it the white-band figure, 3.05:1, which I computed for #F26B1D on white, and said so in the item.
- **The check figures in item 70 and the changelog** are each script's last run in its own round. None was re-run for this manual (no dev server or checks in this brief).

## 1. What changed in the manual

1. **Version:** the header's line 1 and `**Version 16.49**` both now read V16.50 (grepped: they agree). The cover already said December.
2. **Changelog:** section A's heading **word for word** (string match: present once).
   - Under it, the entry is written from the sources: why; page order; See your menu live; feature strip; ordering; What it does; More; Getting going; pricing; testimonial; closing panel; upload pop-up; hero tweaks; header / footer / logo; colours; the new-look switch; Features page; translations; checks.
   - Then one **OBSERVED when applying (10 Dec, read-only, section E)** line: the matches, and the eight differences above.
3. **The V16.47 standing rule:** the delta's sentence appended (string match: present once). *(Appended V16.50.)*
4. **Open items** (still the one list; heading → `(V16.50, 10 December 2026)`):
   - **70:**
     - struck the flip check (no 3D), the `CHALKBOARD_COPY` move (done) and the chalkboard-section-1 by-hand entry;
     - marked the dropped-photo hand-off done;
     - a new V16.50 bullet lists the 15 current scripts with their last results, and marks the superseded ones: hero-1/2/3; chalkboard-section-1; design-2 and the chalkboard parts of perf-1 / timing-1 / sequence-1; landing-ordering-1; the landing-page-7/8 heading checks; site-look-1's switch-ON Features checks; landing-i18n-1's check.
   - **72:**
     - the copy move is struck (done);
     - "food trucks," 2.91:1 is struck and replaced by "ordering" / "customers." 2.91:1;
     - a note covers the capacity-first order, the compact cards and the removed link, and records that the 12-hour question is still open.
   - **75:** the delta's go-live checklist (a)–(i), plus (j), the privacy line (flag 3).
     - (c) notes that pricing is now fixed cream;
     - (f) names the two unread keys and the unused `--tm-grey` token.
   - **76:** re-scoped to a general phone check of the whole new landing; the 3D wording is struck.
   - **77:** (a) is struck as done (`landingNew.hero.*`, `header.help`, `header.menu`).
   - **78:** every pair the sources measured, by group, plus the passes, and the agreed approach (one slightly darker orange, for small orange text only).
   - **79:** closed (built).
   - **80 (new):** the font-load layout shift (needs Dominic's OK as its own change).
   - **81 (new):** fit every new section to the Figma.
5. **§48:**
   - **The chalkboard subsection is rewritten** as "See your menu live — the phone camera over the chalkboard". It covers the files, copy, layout at 85%, the pill drop bar, the 5.55s timeline, the play rule and `blocks`, and the testing notes. The old turn / flip / card figures are replaced, not kept alongside.
   - **The hero subsection is updated in place:**
     - the landing logo;
     - links centred;
     - "Try free" → the new pop-up;
     - the Help fallback;
     - the trust card at every width;
     - 17:45 full;
     - the drawing label translated.
   - **The What it does subsection is updated:**
     - the heading swap;
     - no link;
     - capacity first with the tint;
     - `data-card` unchanged;
     - compact sizes;
     - the contrast line.
   - **New subsections:**
     - "The rest of the new landing": the shared rules (type scale, one orange / navy, no hyphenation, RTL arrows, fixed backgrounds), then the feature strip, ordering, More, Getting going, testimonial, pricing, closing panel, upload pop-up, and the new footer and logo;
     - 'The "new look" switch for the marketing pages': how to turn it on, the per-host cookie and the link hop, files, production stripping, scope, what it changes, switch OFF;
     - "The Features page with the new look";
     - "The new landing's words — `landingNew`".
   - **The landing preview subsection:** the new default (every new variant in Dominic's order), the row choices, `?pseudo=1`, the all-current list additions, and the hatchgrab.localhost advice.

`git diff --stat` for the manual: 509 insertions, 77 deletions.

## 2. Section E (read-only), as found

- **The switch's code:** `hg-look` appears in `site-look.ts`, `site-look-chrome.tsx` (`hg-look-new`), `site-look.css` and a `MarketingFrame.tsx` comment.
- **The production guard:**
  - `MarketingFrame.tsx:70`: `const dev = process.env.NODE_ENV !== 'production'`;
  - `app/(public)/(site)/features/page.tsx:167`: the `features-look` dynamic import, behind the same test.
- **The logo files:** `public/logos/` holds `hatchgrab-wordmark-landing.svg` and `hatchgrab-wordmark-landing-white.svg`, both untracked.
  - The six original logo files' SHA-256 equal the six in `docs/landing-page-4/checks.json`.
  - They have no diff against HEAD.
- **"Luca", "built in." and "Start free. Upgrade"** appear only once under `components/public/landing`: a comment at `LandingPricing.tsx:100` that names the fallback. The fallback itself reads the live `landing.pricing.title`.
- **The landing code is still uncommitted:**
  - `?? components/public/landing/`
  - `?? public/landing/`
  - ` M next.config.ts`
  - ` M components/landing/MarketingFrame.tsx`
  - ` M app/(public)/(site)/features/page.tsx`
- **Nothing under `app/(public)`** imports `landing-sections`, `HeroOrderDemo`, `LandingPricing` or `MoreBuiltIn`.
- **Key count:** `messages/en-GB.json` has **109** `landingNew` leaf keys, which matches 102 + 3 + 4.

## 3. Commit

`e4fb3a68` — "manual-v16-50: reference manual V16.49 → V16.50 — …", with the Co-Authored-By line. The index was empty before staging. 17 files:
- `docs/reference-manual.md` (M)
- added:
  - `docs/manual-v16-49-report.md`
  - `docs/landing-capture-1-report.md`
  - `docs/landing-ordering-1-report.md`
  - `docs/landing-page-2-report.md` … `docs/landing-page-10-report.md` (9 files)
  - `docs/site-look-1-report.md`
  - `docs/site-look-2-report.md`
  - `docs/landing-i18n-1-report.md`
  - `docs/landing-i18n-2-report.md`

**Not committed, on purpose:**
- the landing code (`components/public/landing/`, the two edited live files, the dev pages, the scripts);
- `public/landing/` and `public/logos/hatchgrab-wordmark-landing*.svg`;
- the message files and back-translations;
- `next.config.ts`;
- the reports' screenshot folders (`docs/landing-*/`, `docs/site-look-*/`);
- other sessions' changes;
- this report (as last round, `manual-v16-49`, left its own).

Nothing was pushed or deployed.

## 4. For Dominic

- **Open items 75 (j):** if you still want 1B on the pop-up, it is one new key, translated everywhere. Say the word and it goes in the next landing round.
- The other open decisions from these rounds are now in Open items 75 (a)–(i), 78, 80 and 81.
