# review-fixes-1 — fixes from the 26 December review screenshots

26 December 2026 · branch batch-2 (HEAD 8e87bd6b, nothing committed, pushed or deployed)

## 1. Summary

- **All 9 items in the brief are fixed:** 1, 2, 3, 4, 5 and 6a–d. For each one, the before and after pictures are in the new **"Fixed"** section at the top of `~/Downloads/hatchgrab-review-26dec/index.html`. The re-taken pictures are in `~/Downloads/hatchgrab-review-26dec/fixed/` (34 files).
- **No new failures** in the checks the brief names (see §4):
  - The first run found 5 new failures. One was a harness's wording pin (loyalty-3), plus three it shares with loyalty-3-screens.
  - All 5 were caused by this work. Three harnesses were re-pinned, and one message clean-up was done.
  - Every remaining failure also fails, the same way, at the base commit.
- **What changed:**
  - 9 source files;
  - 79 authored language files: one string in en-GB and the 54 bases, one string in 39 files including regional overrides, and 13 redundant English copies removed;
  - the generated catalogue;
  - 3 harness re-pins.
  - No database change, no migration.
- **Not committed:** the brief didn't ask for a commit. Everything is on batch-2 in the working tree.
- **Three things to look at** (details in §3):
  - 6d goes slightly beyond the brief's two options;
  - 6c: only one of the three Reports payment labels changed;
  - 27 local reference pictures in `docs/loyalty-3/` were overwritten by a harness run (§6).
- **The prompt:** no span was garbled, and nothing in it contradicts itself.

## 2. What was fixed

| # | Fix | Where | Proven by |
|---|---|---|---|
| 1 | "1×" and the dish are joined by a no-break space. The LOYALTY badge follows after an ordinary space, as a whole unit (`inline-block whitespace-nowrap`), so it wraps as one piece. The badge's left margin is 2px instead of 6px, because the space now separates it. | `components/dashboard/OrderCard.tsx`: the Cook arm and the Full/window arm, so the Orders card and the Kitchen screen | Probe on Orders (phone, tablet, portrait) and the Kitchen screen: "1× Margherita" is on one line, the badge is on the next line as a unit, and £0.00 lines up with the other prices at every size (right edges 357/515/486/489 = the other prices). |
| 2 | The free dish goes under its own dish's category (looked up on the menu), last in that group, inside the same indented block as the other dishes. It uses the same type as the dishes, with "Free" in green. If the menu no longer lists the dish, the line falls to the bottom, still indented. | `app/(app)/trucks/[slug]/order/page.tsx` (checkout summary) | Probe: the line's heading is "Pizza"; headings read Pizza then Sides; the line is indented like Garlic bread. loyalty-2-screens 130/0. |
| 3 | The pale `text-xs text-slate-400` moved from the `<details>` element to its heading. Before, email, phone and notes inherited it. | `components/dashboard/AddOrderPanel.tsx` | Probe at all 15 shots: email and phone typed text = rgb(53, 79, 82), the same as the name box. Placeholders are the name box's own half-strength colour. |
| 4 | `dashboard.loyalty.lineReady` drops "✓ Loyalty card found ·" in en-GB and all 54 bases. The other states are unchanged. | messages (55 files) | Probe: the ready line is 1 row at phone, tablet and portrait, with "Use it" beside it. loyalty-3-screens 161/0 after the re-pin. |
| 5 | Feature names never break at a hyphen. An invisible **word joiner** (U+2060) goes after each hyphen between two letters, when the name renders. It applies to every row name, phone names and the "What you pay" rows, in every language. | `components/public/landing/FeaturesPlanTable.tsx` (`keepHyphens`) | Probe on phone: all 10 hyphenated names (pre-ordering, auto-replies, Multi-device, Walk-up, sold-out, Pre-order, Auto-accept, Customer-facing, Multi-user) are joined and none is broken. There is a before/after crop. |
| 6a | The column beside the stat boxes is now **at least** 160px (`md:min-w-40`, was a fixed `md:w-40`), as wide as "⏱ Add extra wait" needs. The stat boxes give way. | `app/(app)/dashboard/[token]/page.tsx` | Probe: the select is 180px for a 135px label (it was cut at 160). The label shows in full at 1024 and 768. |
| 6b | A new `formatYmdRange(from, to, ts)` uses Intl's range form in the truck's locale, with the app's short month ("Sep", not "Sept"). The dash is the same on every device: no spaces between two days, plain spaces otherwise. The picker uses the truck's own date settings (`useTruckTime`). | `lib/time-utils.ts`, `components/manage/DailyTotalsCsv.tsx` | Picker: "1–31 Dec 2026", "1–30 Nov 2026", …, "Custom dates". Unit run: GB "21 Nov – 10 Dec 2026", "15 Dec 2026 – 4 Jan 2027"; US "Nov 1–30, 2026"; fr "1–30 nov. 2026"; de "1.–30. Nov 2026". ja and zh keep their numeric forms. |
| 6c | `manageReports.accounts.payAtTruck` = the customer confirmation's `order.payAtTruck` in every language (GB "Pay at the truck"). The pricing-page feature names (`planFeatures.priceWord.payAtHatch`, `planPrompt…pay_at_hatch`) are untouched. | messages (39 files changed + 13 redundant copies removed) | Script check: every non-skipped locale resolves to the same words for both keys. Reports shows "Walk-up / Card online / Pay at the truck". |
| 6d | From 1024 to 1279px, "Screen off" is the 🌙 alone, with its words kept for screen readers (sr-only) and as the tooltip. At that width only, the truck name gives way with "…" when the row would otherwise wrap; the van name always stays whole. | `app/(app)/dashboard/[token]/kds/page.tsx` | Header height 57px (one row) at 1024, with the fixture's long name "Test Kitchen (loyalty-3)" cut to "Test Kitche…". At 1180 and 1280 the name is whole; at 1280 "Screen off" shows its words. At 768 nothing changed: the header wraps as before, and "Screen off" shows its words. |

## 3. Decisions I made that you may want to check

1. **6d is slightly more than the brief offered.** Shortening "Screen off" to an icon saved 64px, but the header was 67px short with the fixture's truck name. Tightening the gaps would have saved about 32px more, still not enough. So between 1024 and 1279px the truck name may shorten with "…", but only when the row is otherwise full. It grows back whenever there is room. This replaces the earlier rule that the name never truncates at tablet width, for that width band only. A truck with an ordinary-length name sees no "…".
2. **6c changes one label of three.**
   - "Pay at Hatch" → "Pay at the truck".
   - "Card online" stays. The confirmation's nearest words, "Paid by card", would read as if they included card payments taken at the truck, which Reports counts under "Pay at the truck".
   - "Walk-up" has no equivalent on the confirmation.
   - In many languages the confirmation uses a command form, where Reports used a noun ("Vor Ort bezahlen" was "Bezahlung bei Abholung"). That follows from "the same words as the confirmation".
3. **4: sentence case.** In languages where the ready phrase began in lower case ("premio listo: {reward}"), the first letter is now a capital, because it starts the line: "🎁 Premio listo: …", "🎁 Έτοιμη: …".
4. **3: the notes box too.** The notes box was in the same section and had the same pale typed text, so it got the same fix. The placeholders now match the name box's placeholder, which is a little darker than the old very pale one.
5. **5: a word joiner, not U+2011.** Many fonts have no glyph for the non-breaking hyphen (U+2011); the word joiner keeps the font's own hyphen. A word too long for its column can still break as a last resort, so nothing overflows. The joiner is invisible, but it is copied if someone copies the text.
6. **6a in other languages.** Very long translations ("Pievienot papildu gaidīšanas laiku", 34 characters) will widen that column further, and the stat boxes shrink to fit. I checked GB only, as the brief requires.
7. **Message clean-up for 6c.** 13 English regional files (en-US, en-AU, en-IE and others) held "Pay at the truck" as an override of "Pay at Hatch". Once en-GB said the same, those copies were exact duplicates, and messages-parity fails on duplicates in en-US. I removed all 13; what people see is unchanged.

## 4. Checks

The base results come from runs before any change, at 8e87bd6b. Two exceptions, both run on the base code by stashing the changes: the Add order harnesses and loyalty-3-layout.

| Check (brief's name) | Harness | Base | After | New failures |
|---|---|---|---|---|
| add-order fit | add-order-fit-message | pass | pass | none |
| | add-order-render, add-order-refresh, add-order-refresh-inputs | compile error in `components/PlanPrompt.tsx` (`Intl.ListFormat`) | same error | none (old) |
| | loyalty-3-layout after | 49 / 6 | 49 / 6 | none. The 6 are "an after-closing time shows 23:55": the fixture's last slot falls after midnight when run after about 21:55. Same 6 at base. |
| orders screen | event-once-1-screens (chromium + webkit; bar heights against event-once-2's reference) | — | **1676 / 0** | none |
| kds | the 16 registered harnesses that read the Kitchen screen or OrderCard without a server (delivery-2, event-types, time-dates-parity, canada-1, messages-split, tidy-2, site-chrome-1, cwv-2, costs-accounts-1, demo-claim-2, billing-1, billing-2, till-pack-2, deals-1, delivery-7, messages-keys-used), plus the Kitchen screen probe in §2 | failures in 12 of them | the same failure lines in each | none |
| checkout | loyalty-2-screens | — | **130 / 0** | none |
| | order-page-1-screens | not run: it needs a production build, which the brief rules out (as in loyalty-3) | | — |
| | loyalty-3-screens | — | 158 / 3 → re-pinned → **161 / 0** | 3, all the old ready wording (re-pinned) |
| features-list | features-list-1 | 14 / 2 | 13 / 3 → re-pinned → **14 / 2** | 1: the German Buzzer row "Pager-Zuordnung" now carries the joiner, so its text no longer equalled the message (re-pinned) |
| reports | reports-layout-1 | 74 / 0 | 74 / 0 | none |
| | reports-layout-1-screens | — | **232 / 0** | none |
| messages-parity | messages-parity | 69 failed | 71 → message clean-up → **69, the same 69** | 2, en-US "no copies" (the 13 duplicates; removed) |
| (also) | loyalty-3 | 86 / 0 | 85 / 1 → re-pinned → **86 / 0** | 1, the panel's exact English for the ready line (re-pinned) |
| (also) | loyalty-2 | 121 / 0 | 121 / 0 | none |
| (also) | `tsc --noEmit` | — | 0 errors | none |
| (also) | eslint on the 8 changed source files | 190 findings | the same 190 (same rules and messages) | none |
| (also) | split-messages --check | — | in step (136 namespaces) | — |

**Re-pins** (each is marked "RE-PINNED (review-fixes-1…)" in the file):
- `scripts/loyalty-3.cjs`: lineReady;
- `scripts/loyalty-3-screens.cjs`: the ready line's text;
- `scripts/features-list-1.cjs`: `text()` drops U+2060.

## 5. Screenshots

Same fixtures and sizes as review-shots-26dec, GB only, loyalty through the local cookie (the global switch stays off), and no database writes.

- **Re-taken into `fixed/`:**
  - 01 at all three sizes;
  - 02 at all three sizes (no change expected);
  - 03, every loyalty state at every size (15);
  - 05;
  - 12 ×3 at phone and tablet;
  - 17 phone, plus a before/after crop around "pre-ordering";
  - 09 at phone and tablet, plus a close-up of the VAT picker at each size.
- **index.html** now opens with "Fixed": before (the first review's picture) and after, side by side, with a "Check:" line for each item. The first review's "Looks wrong" list is kept below it, with the fixed items struck through and tagged "Fixed". All 151 pictures load offline (checked in a browser).
- **One fixture change (scratch script only):** the dashboard fixture's order times are now 15–25 minutes ahead (they were 215–225), because tonight's run crossed midnight and showed red "late" tags that were not in the first review.
- **Still open from the first review** (not in this brief):
  - the old "VILLAGE FOODIE" logo on test-truck's order page;
  - the Google reviews address cut with "…" on phone.
- **Automatic audit flags in the re-takes:** only the known non-problems (the long fixture names, screen-reader-only labels). On 05, the truck name is now "…" by design (6d), and "Screen off" is screen-reader text.

## 6. Something that went wrong

Before the loyalty and reports screen harnesses, I meant to back up the `docs/` folders they write into. That backup command was blocked by a safety check on `rm`, and so never ran. loyalty-3-screens then re-took its pictures straight away: **27 git-ignored `screens-*` pictures in `docs/loyalty-3/` were replaced** by this session's pictures. They show the same screens with today's code.

No tracked file was affected. I then made a proper backup (no `rm`), and restored:
- `docs/loyalty-2/` and `docs/reports-layout-1/` exactly;
- `docs/loyalty-3/` to its state after that first run.

Two tracked results files that loyalty-3-layout rewrote (`before-measures.json`, `after-measures.json`) were restored from git. `git status docs` is clean.

## 7. Files

- **Source:**
  - `components/dashboard/OrderCard.tsx`
  - `app/(app)/trucks/[slug]/order/page.tsx`
  - `components/dashboard/AddOrderPanel.tsx`
  - `components/public/landing/FeaturesPlanTable.tsx`
  - `lib/time-utils.ts`
  - `components/manage/DailyTotalsCsv.tsx`
  - `app/(app)/dashboard/[token]/page.tsx`
  - `app/(app)/dashboard/[token]/kds/page.tsx`
- **Words:**
  - `messages/*.json` (79 files);
  - generated `messages/ns/**` and `lib/i18n/catalog/manageReports.ts`. split-messages added 4 regional namespace files (es-CR, fr-MA, fr-TN, nl-BE) and removed 4 (en-IE, en-NZ, en-SG, en-ZA).
- **Harnesses:**
  - `scripts/loyalty-3.cjs`
  - `scripts/loyalty-3-screens.cjs`
  - `scripts/features-list-1.cjs`
- **Scratch** (outside the repo, `/private/tmp/claude-501/s/642758041570/scratchpad/rf1/`):
  - the message scripts (`msgs.cjs`, `dedupe.cjs`);
  - the screenshot scripts (`shots/`);
  - the check outputs (`base/`, `after/`);
  - the docs backup.

## 8. Limits on memory and running processes

- `caffeinate -dims` ran as PID 17182 and was killed at the end.
- One dev server (`npm run dev`) was started, because none was running, and stopped at the end.
- One headless browser at a time, closed after each check. Nothing ran in parallel, and there was no production build.
- At the end, nothing was listening on :3000 and no browser or caffeinate process was left.
