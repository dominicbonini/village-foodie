# manual-v16-52 — report

14 December 2026 · branch `batch-2` · commit **e05c7cee** · nothing pushed or deployed, no database access, the dev server not touched.

## 1. Summary

The reference manual is now **V16.52**, covering the work of 14 December 2026. There was no delta file this time: I wrote the entry from the nine source reports, following manual-v16-51's pattern.

The commit holds:
- the manual;
- the nine source reports (event-once-1, event-once-2, demo-v3-1, demo-v3-2, faq-email-1, landing-local-1, landing-local-1b, mondo-account-1, mondo-account-2);
- their six screenshot folders.

In all: 767 files, +52,459 / −16. The manual alone is +485 / −16.

**Step 0:** demo-v3-2 had finished. Its report was written today at 21:13, and `git status` showed no half-finished edits.

## 2. What changed in the manual

**Version:** line 1 reads "HatchGrab Engineering Reference Manual · V16.52" and line 9 reads `**Version 16.52**`; the version grep the manual asks for shows they agree. The cover's "December 2026" was already right, so it is unchanged (see Flags).

**Changelog:** a new V16.52 entry at the top of `# Changelog`. It has:
- a Why line naming the sources and Dominic's decisions;
- one bullet each for:
  - the demo v3;
  - the banner;
  - the event shown once;
  - the day label and private names;
  - the FAQ;
  - the sample data;
  - operator accounts;
  - the checks;
  - the Open items touched;
- an **OBSERVED when applying** line (§3).

**Standing rule V16.47:** one sentence appended, ending *(Appended V16.52.)*. The new landing's sample data comes from one per-country source (`sample-data.ts`). No section hard-codes a £ amount, an English customer name or a 24-hour collection time. The generated levels file is never edited by hand; overrides live in the generator.

**Open items:** the heading now reads "(V16.52, 14 December 2026)".
- **70:** a V16.52 bullet. `landing-local-1-screens.cjs` is now current (4,781 / 0), plus the last runs of hero-4, lp14 and i18n-2. The i18n-2 script is due a refresh, and hero-3 and i18n-1 remain superseded.
- **72:** the truck is now "Forno Lupo", and the time pills go through `formatSlot`. Whether the 12-hour pills fit at 320 px is **still unmeasured**: landing-local-1's overflow checks cover the hero and chalkboard only.
- **73:** demo-v3-1 and demo-v3-2 are on `batch-2` and go out in the same deploy. The privacy paragraph was rewritten.
- **75 (j):** moot, because the pop-ups no longer ask for an email.
- **82:** superseded by 83. Both "How long does it take to set up?" rows now change in the FAQ migration, not by Dominic's hand.
- **83–94 added:**
  - 83: the FAQ migration, after the deploy, then checks once the hourly translation has run.
  - 84: create-operator should save emails lowercase.
  - 85: Admin's "Create account" should make the login too, or prompt for the second step.
  - 86: the Manage link's name is cut mid-word.
  - 87: Add order's layout chosen by item count.
  - 88: multi-page menu import with duplicate detection, and Manage import's second page not loading.
  - 89: the seven switched-off countries.
  - 90: the `20261155` read-only check.
  - 91–94: follow-ups for the event bar, the FAQ, the demo and the sample data.

**Sections updated in place:**
- **§55 (the demo):**
  - A new subsection, "The demo, v3 — "Your screen", the second order, the email at the end", covers:
    - phone, laptop and the banner (the 18 languages);
    - Sam, and the email at the end;
    - device, 7 days and the Privacy Policy;
    - Admin › Demos, the wording and the migration;
    - the harnesses, including the four undo layers.
  - ⛔ notes on the V16.9 subsection (email first and 24 h superseded) and the V16.46 subsection, listing exactly what v3 superseded and what stands.
- **Dashboard / kitchen-screen event bar:**
  - A ⛔ note under "Event bar and in-panel event box (V5)".
  - A new subsection, "The event is shown once per screen". It covers the rule, what was removed, A5, private names in the kitchen bar and in Manage event, the day label (B, day first on phones), the bar heights and the check.
  - A pointer in the private-events section.
- **§82.12 (the FAQ):**
  - `{email}` added to the live values.
  - A V16.52 block covering the answer-box cause and fix, `plainPaste`, the `countryEmail` rule, the address table, the wiring and the pending migration.
- **§48 (the new landing):**
  - Updated in place: the chalkboard prices, the hero's names and prices plus the fit, "Forno Lupo" (hero, shared data, What it does), the upload pop-up without email, and `landingNew` (118 keys, sample-data line).
  - A new subsection, "Sample data per country", covering:
    - the source and the base menu;
    - the levels and the overrides;
    - names, times, the truck and the fit;
    - the check.
- **The account section ("Three account routes"):**
  - A new subsection, "Admin "Create account" makes a truck, not a login — the second step", covering the two Admin steps, the Team fallback, lowercase emails and the `20261156` precedent.
  - The V11 "THE EMAIL MUST BE STORED LOWERCASE" rule annotated: still true of the route, and the first exception has now happened.

## 3. OBSERVED (read-only), as recorded in the changelog

All of these match the reports:
- `lib/demo-banner.ts` lists the 18 languages.
- `RETENTION_NO_EMAIL_HOURS = 168`.
- `demo-companion.ts:74` checks both id and slug.
- `LAYERS = ['v32', 'eo2', 'v31', 'eo1']`.
- The `demoWalk` keys, `deletionOn` (with `deletion` gone) and `addOrder.futureEventNote` are present.
- Admin › Demos has the "Emails given" tile and the Device column.
- `PRIVACY_UPDATED` and `TERMS_VERSION` are set.
- `eventDateLabel` has the `'bar'` style, and `eventIsToday` exists.
- `EventActionsModal` uses `privateDisplayName`.
- `kds-event-bar` and `data-bar-phone-day` are on both pages.
- `FaqTab`'s `frame` exists.
- The `contact-address` files exist, and `{email}` is in the live values and in `TOKEN_HELP`.
- The landing sample files exist; the generator has `OVERRIDES` (JP 0.6, "the data gave 0.295").
- "Forno Lupo" is in place, with no "Bella" left in the landing folder.
- `create-operator` stores the email as typed.
- Team's owner row falls back to `ownerEmail || truck.contact_email`.
- The forgot-password lookup lowercases what's typed.
- The Admin modal routes match the report.
- Both migrations are at their commits.
- The round's code is uncommitted.

**Different from the reports, recorded as found:**
1. **Both upload pop-ups still have an email box on their failure screen.** It is the existing "or we'll build it for you" request; the build form itself has none, as demo-v3-1 says.
2. **`landingNew` now holds 118 keys.** That is V16.51's 119 minus `upload.emailNote`; no report states a count.
3. **The Manage link's cut name** (Open items 86) comes from `lib/provision-truck.ts:367`, which takes the first 24 characters of the name (`suffixed.slice(0, 24)`). "pizza-pasta-mondo-on-tour" is 25 characters.

## 4. Flags

1. **`docs/manual-v16-51-report.md` is not in this commit.** Past manual commits included the previous round's report, but this brief listed the commit's contents exactly (the manual, the source reports and their folders). So I left it out; it is still untracked. It is easy to add in a later commit if you want the old pattern.
2. **This is the first manual commit to include screenshots.** Your brief asked for the referenced folders: 757 files, about 78 MB.
   - I checked their JSON and markdown for keys, tokens and email addresses, and found none.
   - The two mondo-account reports name the customer's real email address and the operator and auth ids. The same address is already in the repo in migration `20261156`. Worth remembering if the repository is ever made public.
3. **Open items 86–88 are in no source report.** I wrote them from your brief: the Manage link name, the Add order layout, and the multi-page import with Manage import's second page.
4. **The read-only check of `20261155` is still open** (Open items 90). This round had no database access either.
5. **landing-page-14 (11 Dec) is in no manual version**, and it was not one of this round's sources. The manual mentions it only as a check result (422 / 0) in item 70. A later manual round should take it in.
6. **The registered event-once-2 edits (layer `eo2` in demo-2's undo checks) are recorded as fact** in §55 and Open items 93: a later edit to the dashboard, the kitchen screen or the order page needs its own layer.
7. **The cover date** is month-only ("December 2026") and was already correct, so bumping it changed nothing.
8. **Item 72 correction while writing:** my first draft said landing-local-1's sweep had measured the 12-hour pills. It doesn't cover What it does, so the item now says unmeasured.
9. **Nothing in the prompt arrived garbled, and no two instructions contradicted each other.** The added line asking me to read and commit landing-local-1b agrees with the source list.

## 5. Commit

`e05c7cee` — `manual-v16-52: reference manual V16.51 → V16.52 — …`, with the Co-Authored-By line. It contains:
- `docs/reference-manual.md`;
- the nine reports: `docs/event-once-1-report.md`, `docs/event-once-2-report.md`, `docs/demo-v3-1-report.md`, `docs/demo-v3-2-report.md`, `docs/faq-email-1-report.md`, `docs/landing-local-1-report.md`, `docs/landing-local-1b-report.md`, `docs/mondo-account-1-report.md`, `docs/mondo-account-2-report.md`;
- the folders `docs/event-once-1/`, `docs/event-once-2/`, `docs/demo-v3-1/`, `docs/demo-v3-2/`, `docs/faq-email-1/` and `docs/landing-local-1/`.

Nothing else was staged.

Still uncommitted, on purpose:
- the code, the messages, the legal files, `docs/i18n/back/` and the scripts;
- other sessions' files;
- this report, which was written after the commit.
