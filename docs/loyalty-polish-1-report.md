# loyalty-polish-1 — report

27 December 2026 · branch `batch-2`, on top of review-fixes-1 (d16434af) · not deployed, not pushed

## 1. Summary

All three items are done and checked at phone (390), tablet landscape (1024×768) and tablet portrait (768×1024), with before and after pictures.

1. **"Loyalty" has left the dashboard's link row at every width.** The row's code is now byte-for-byte the code from before loyalty-3. The ? menu has "Loyalty" at every size.
2. **The LOYALTY badge sits straight after the dish.** This holds on the Orders cards and in all four Kitchen screen modes (List · Full, List · Cook, Grid · Full, Grid · Cook). £0.00 stays on the first line, lined up with the other prices. The only drop left is a long dish whose last line fills the card.
3. **The closed "+ Add email / phone / notes" row shows a short loyalty summary.** It reads "{email or phone} · {status}" once a contact is typed, and delivery's row does the same. With nothing typed it reads exactly as before.

- **Commit:** 8c92466e (code, messages, harness re-pins). The report is in a second commit.
- **Local main:** fast-forwarded to batch-2.
- **origin:** nothing pushed; origin/main is still 33f540c3.
- **Database:** no changes.
- **Checks:** no new failures in any check.

## 2. How I read the brief

Nothing arrived garbled, and no instructions contradicted each other. I read four points as follows:

- **"▸" in the summary examples** is the row's own disclosure arrow (the native `<details>` marker), not a typed character. The arrow is already there, so the summary text starts with the email or phone.
- **"It lives in the ? user menu at every size, next to QR code and Kitchen screen"** describes position. The menu item stays where it was, straight after the Order link / QR code / Kitchen screen block.
  - From 640px up those three are in the link row, not the menu, so there "Loyalty" heads the menu's middle section.
  - On phone it sits directly under Kitchen screen.
- **"1× {dish} never splits"** means there is never a break between "1×" and the dish (a no-break space, as in review-fixes-1). A very long dish name still wraps between its own words; it is never cut.
- **When the summary shows:**
  - It needs loyalty to be available and the lookup to have answered.
  - While the lookup is pending, with loyalty off, or on a demo, the row reads as today.
  - With the section open, the row also reads as today, because the full loyalty line is visible inside.

## 3. What changed

### Item 1 — the Loyalty panel's entry point

- `app/(app)/dashboard/[token]/page.tsx`:
  - The link-row "Loyalty" button (`data-loyalty-link`) and its comment are removed.
  - Checked by extracting the link-row block now and at `83ced165^` (just before loyalty-3) and comparing them: **identical**.
- `components/dashboard/UserMenu.tsx`: the menu's Loyalty item loses `lg:hidden`, so it shows at every width. The comments are updated.
- One small addition: the menu's `onOpenLoyalty` is now also gated on `!isDemo`.
  - The panel itself was never rendered on a demo, so a demo with loyalty on would have shown a menu item that did nothing.
  - Before this change that could only happen below 1024px; now the item shows at every width.
- Opening the panel from the loyalty line in + Add order is unchanged.

**Proof that the header row looks as it did before loyalty-3:**

| Evidence | Result |
|---|---|
| Code | The link-row block is byte-identical to `83ced165^`. |
| Pictures | `polish/compare/header-tablet-pre-loyalty-3-vs-after.png` puts the pre-loyalty-3 picture (`docs/loyalty-3/before-orders-1024.png`, 26 Dec 08:59) above the after picture. In the link row, 76 of about 16,000 pixels differ, all from scaling a 2× picture down to 1×. The phone comparison is the same. |
| loyalty-3-layout measurements | Against `before-measures.json`, header, tab row, tab overflow and the rest are identical at 390, 1024, 1280, 1512, iPad landscape and iPad portrait. The link is "hidden" at every size. |

The first order card sits 4px lower than in the pre-loyalty-3 measurements. That shift was already there at d16434af and is not from this change:

- On phone, my before and after Orders pictures are pixel-identical from the top down to the event bar, and they have the same total height.
- On tablet, the first difference is the removed "Loyalty" in the link row.

### Item 2 — the free-dish line

- `components/dashboard/OrderCard.tsx`, the Full / Orders row:
  - **What was wrong:** every price column was a fixed 64px. On narrow cards (the KDS grid at 1024 and 768, the Orders cards on tablet) the name column was about 134px, but "1× Margherita" plus the badge needs about 156px. The badge therefore dropped to its own line.
  - **The fix:** on the free dish's line only, the price column is as wide as its own "£0.00" (it never shrinks, never wraps, and stays right-aligned). The spare ~26px goes to the name.
  - Right-aligned at the row's end, £0.00 still lines up with the other prices: the probe reads the same right edge at every size.
- Cook mode has no prices. Its line was already "1× dish LOYALTY" and is unchanged.
- **Printed tickets** use separate print code, which was not touched.

**Probe results (after):**

| Screen | "1× Margherita" | Long dish ("1× Wood-fired Nduja & Hot Honey Sourdough Special") |
|---|---|---|
| Orders: phone / tablet / portrait | badge on the same line, price on line 1, aligned | wraps within its words (2–3 lines), badge straight after the last word, price on line 1 |
| KDS List · Full: all sizes | same line | same line |
| KDS List · Cook: all sizes | same line | same line |
| KDS Grid · Full: all sizes | same line (**before: dropped on tablet and portrait**) | same line (before: dropped) |
| KDS Grid · Cook: all sizes | same line | phone: same line. Tablet and portrait: "Honey Sourdough Special" fills the card, so **the whole badge drops** to the next line, which is the case with genuinely no room. Same as before. |

"1×" stayed with the dish in every case, the badge was always one whole piece, and the price was always on the first line.

### Item 3 — + Add order: loyalty status on the closed row

- `components/dashboard/AddOrderPanel.tsx`:
  - The `<details>` tracks whether it is open.
  - When it is closed and loyalty has answered, the existing summary row shows the summary. No new line is added.
- **Status priority** (the same order as the loyalty line inside):
  1. new card → "✓ New loyalty card"
  2. reward used → "🎁 {reward} added"
  3. reward ready → "🎁 {reward} ready"
  4. otherwise → "✓ Loyalty {n} of {target}". This includes "already stamped this visit", which counts as a found card.
- **Which contact shows:** the email when it is the email the lookup used. Otherwise the phone, which covers delivery, where the phone is typed in the delivery panel.
- **Layout:**
  - One line. The contact is `truncate` and is cut with "…"; the status part never shrinks.
  - The contact is slate-600 so a typed value doesn't look like a placeholder. The status is green-700, the loyalty line's green; neither colour was specified in the brief.
  - Tapping the row opens the section as before.
- The free dish in the basket keeps its LOYALTY badge. The probe found it visible in the open and closed "added" states at all three sizes.

**Probe results (after):**

| State | Row text | Notes |
|---|---|---|
| Nothing typed | "+ Add email / phone / notes" | exactly as before |
| found@ | "found@example.com · ✓ Loyalty 7 of 8" | |
| new@ | "new@example.com · ✓ New loyalty card" | |
| ready@ (not used) | "ready@example.com · 🎁 Free Margherita ready" | |
| ready@ after Use it | "ready@example.com · 🎁 Free Margherita added" | on tablet portrait the email is cut ("ready@example.c…") |
| Section open | "+ Add email / phone / notes" | as before; basket badge visible |
| 64-character email | "alexandra.montgomery…" cut · "✓ New loyalty card" whole | |
| Phone only | "07700 900123 · ✓ New loyalty card" | new case; no before picture |
| Delivery, found@ | "found@example.com · ✓ Loyalty 7 of 8" | on delivery's "+ Add email / notes" row |

Every state was one line, 24px tall (the same as before), with `statusCut` false everywhere.

### Translations

- **Keys:**
  - Three new keys: `dashboard.loyalty.summaryFound` "✓ Loyalty {n} of {target}", `summaryNew` "✓ New loyalty card" and `summaryAdded` "🎁 {reward} added".
  - "Ready" reuses the existing `dashboard.loyalty.lineReady` ("🎁 {reward} ready"), which already says exactly that in every language.
- **Files:** written to en-GB and the 54 used language bases. fil-PH, hi-IN, ta-LK, ur-PK and vi-VN are skipped, as asked.
- **How each value was made**, from wording each language already has:
  - found = "✓ " + its word for Loyalty (the panel title) + its "{n} of {target}";
  - new = its "new loyalty card" line, up to the first " · ";
  - added = its "{reward} added" line with 🎁 in place of ✓.
- **16 hand fixes** where the panel-title word reads oddly before a count. These use the language's own "loyalty card" wording instead:
  - de "Treuekarte", nl "Spaarkaart", hu, fi, et, hr, el, pl, cs, sk, sl, sr, bs, kk, sw, lo.
- **Regional overrides:**
  - es-MX gets its own summaryAdded ("🎁 Agregado: {reward}"), because its "added" line already differs from es-ES.
  - Every other regional file, including all 13 English ones, inherits its parent. No duplicate English copies were written.
- **Files touched:** 56 authored message files, plus 56 generated `messages/ns/*/dashboard.json`. `split-messages --check` is in step (136 namespaces).

## 4. Pictures

They are in `~/Downloads/hatchgrab-review-26dec/polish/`:

- `before/`: 45 pictures, taken on the unchanged code;
- `after/`: 48 pictures;
- `compare/`: the two header comparisons.

`index.html` now opens with a **"Polish"** section above "Fixed". Each item shows its check and the before | after pairs at all three sizes: header, ? menu, Orders, the four KDS modes with the long dish, and the nine + Add order states.

Two things in the pictures that are not problems:

- The orange "You're offline" bar on the tablet KDS Grid · Cook picture comes from the fixture. It appears in the before picture too.
- The truck name and times differ between before and after only because the fixture follows the clock.

## 5. Checks

The base column shows the review-fixes-1 results, which are the results at d16434af. For each check I compared the failure lines themselves, not just the counts.

| Check (brief's name) | Harness | Base | After | New failures |
|---|---|---|---|---|
| add-order fit | add-order-fit-message | pass | pass | none |
| | add-order-render, add-order-refresh, add-order-refresh-inputs | compile error in `components/PlanPrompt.tsx` (`Intl.ListFormat`) | same error (only the temp folder name differs) | none (old) |
| | loyalty-3-layout after | 49 / 6 (clock artefact after ~21:55) | **55 / 0** (run before 21:55) | none |
| orders screen | event-once-1-screens (chromium + webkit, bar heights against event-once-2's reference, output to scratch) | 1676 / 0 | **1676 / 0** | none |
| kds | delivery-2, event-types, time-dates-parity, canada-1, tidy-2, site-chrome-1, cwv-2, costs-accounts-1, demo-claim-2, billing-1, billing-2, till-pack-2, deals-1, delivery-7, messages-split, messages-keys-used, plus the probes in §3 | failures in 12 of them | the same failure lines in each | none |
| loyalty-3 | loyalty-3 | 86 / 0 | **86 / 0** with the re-pin | 1 by design: the old check required the link-row button. I re-pinned it before running, so there is no unpinned run to show. |
| | loyalty-3-screens | 161 / 0 | **162 / 0** with the re-pin | 1 by design: the old "link in the row from 1024px" check, re-pinned before running. It is now two checks, hence 162. |
| | loyalty-3-layout | see above | 55 / 0 | none |
| messages-parity | messages-parity | 69 failed | **69 failed, the same 69 lines** | none |
| (also) | loyalty-2 | 121 / 0 | 121 / 0 | none |
| (also) | features-list-1, reports-layout-1 | 14 / 2, 74 / 0 | 14 / 2, 74 / 0 | none |
| (also) | `tsc --noEmit` | 0 errors | 0 errors | none |
| (also) | eslint on the 4 changed source files | 518 lines of output | the same findings; only line numbers shifted by the edits | none |

**Re-pins** (each is marked "RE-PINNED (loyalty-polish-1…)" in the file):

- `scripts/loyalty-3.cjs`: no `data-loyalty-link` in the page; the ? menu item has no width class and comes after Kitchen screen.
- `scripts/loyalty-3-screens.cjs`: no "Loyalty" link in the row at any width; the ? menu has it and opens the panel at every size.
- loyalty-3-layout only records whether the link shows, so it needed no change.

**Files the harnesses wrote:**

- I backed up `docs/loyalty-3/` before loyalty-3-screens and loyalty-3-layout ran, and copied the backup back afterwards. Its pictures are as they were before this task.
- I restored the tracked `docs/loyalty-3/after-measures.json` with `git checkout`.
- event-once-1-screens wrote only to scratch.

## 6. Points for you

None of these block anything:

1. **Colours on the summary row:** the contact is slate-600 and the status is green-700, the loyalty line's green. The brief didn't specify colours.
2. **"Already stamped this visit"** shows as "✓ Loyalty {n} of {target}", the found-card summary. The full sentence is still in the open section.
3. **Phone only:** the summary shows the phone as typed ("07700 900123 · …").
4. **Demo:** the menu's Loyalty item is also hidden on demos now (see Item 1).
5. **Translations:** made mechanically from existing wording, plus the 16 hand fixes. A native-speaker look at "summaryFound" in the next translation round would be worthwhile.

## 7. Housekeeping

- **Processes:** caffeinate (PID 84334) was stopped at the end. The dev server I started for this task was stopped too. There was one headless browser at a time, closed after each check, and nothing runs now.
- **Database:** no changes, no migrations. Fixtures only: the made-up GB truck with every /api call answered locally, and loyalty on through the local cookie (the global switch stays off).
- **Undo (only if Dominic asks):** no database change was made, so there is no SQL to undo.
