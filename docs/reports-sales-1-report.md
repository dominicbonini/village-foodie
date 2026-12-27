# reports-sales-1 — Reports › Sales, Settings › Reviews and the dev preview

27 December 2026 · branch `batch-2`, on top of loyalty-polish-1 (1641a646) · **not deployed, not pushed**

Commit: **f351ba34** (code, messages, harnesses, re-pins). This report is in its own commit after it. Local `main` is fast-forwarded to `batch-2`.

No database change. No migration. No truck's data touched.

Nothing in the brief arrived garbled. Two instructions could be read as clashing:

- "No production build" and 3d, "a check proving a production build ignores all three cookies". I did not run `next build`. The check bundles the real code with `NODE_ENV=production` instead (§4.2). I'm flagging it here rather than stopping, because this way both instructions hold.
- Everything else I had to interpret is listed in §6.

---

## 1 · Settings › Reviews

- There is a new Manage › Settings sub-tab, **Reviews**, between Loyalty and Accounting.
  - `SETTINGS_SECTIONS` has `{ id: 'reviews', label: 'Reviews' }`.
  - The section is `<section id="reviews" data-settings-reviews>`, with the title `manageSettings.sections.reviews`.
- The `GoogleReviewsCard` moved there unchanged, with the same props (`truckName`, `api`, `showToast`).
- **Order settings** lost only that card.
- Every plan sees the Reviews tab. The card itself still decides what it shows, as before.

## 2 · Manage › Reports — Sales and Forecasts

There are two pills: **Sales** (the default) and **Forecasts**. Forecasts is untouched; `ReportsForecasts.tsx` is byte-identical to 1641a646.

**Sales** merges the old "Sales & profit" and "Accounting" pills under one filter: the existing Date range / Event filter and presets. The line "Everything below follows these dates" sits under the filter. The sections, in order:

| # | Section | What it holds |
|---|---|---|
| a | Totals | Sales · Orders · Profit · Average order. Profit shows "—" when no dish has a cost; the existing cost warning stays in Money. |
| b | What sold | The top 5 items (qty, total), then "All items ›", which opens the full Items sold table. The revenue breakdown by category is under it. The Deals and Customisations cards are kept straight after. |
| c | Money | Everything from the old accountant totals: gross, refunds, VAT with its estimated note, net, online vs walk-up, payment types, cost of dishes sold, profit, the cost warning. |
| d | For your accountant | One card with every download for the chosen dates: ⬇ Xero, ⬇ QuickBooks, ⬇ Sage (accounting-1's country rules and QuickBooks' sales-tax rule unchanged), ⬇ Orders (spreadsheet), ⬇ Events (spreadsheet), ⬇ Daily summary. Where the country has it, "Daily totals by VAT rate (CSV)" follows, with its own month picker, unchanged. The help line is the brief's text. With no sales in the dates, the card says "No sales in these dates." |
| e | Sent to {program} | **Connected only:** "· {organisation}", "· drafts on" when drafts are on, the buttons **Send now** and **Settings ›**, then the daily summaries for the chosen dates with their statuses and Details. **Not connected (Pro/Unlimited):** one line, "Connect Xero or QuickBooks to send your sales automatically. Settings ›". **Pay as you go, or connections switched off:** nothing. |
| f | Orders | The order breakdown as before. The Orders / Items toggle and **Export CSV** now sit in this card's header. |

Settings › Accounting's "See what's been sent ›" now opens Reports › Sales and scrolls to the Sent section. An old `?section=accounting` link does the same.

Files changed:

- `app/(app)/manage/[token]/page.tsx`: ReportsArea, ReportsTab and the Settings sections.
- `components/manage/AccountingDownloads.tsx`: now takes the page's dates. Its requests to the server are unchanged.
- `components/manage/reports/ReportsAccounting.tsx` was renamed to `ReportsSent.tsx` (git rename).
- `lib/accounting/history.ts`.

Phone and tablet: no overflow and no sideways scroll at 390, 768×1024 and 1024×768. The screenshot harness checks this on every screen.

## 3 · Dev preview, on by default on localhost

All of this applies only when `NODE_ENV === 'development'` **and** there is a request. Production behaviour and the global platform switches are unchanged.

| | What it does | Where |
|---|---|---|
| a · Loyalty | Treated as switched on, as if `hg-loyalty-local=on`, unless that cookie is `off`. | `lib/loyalty/gate.ts` → `devPreviewOn()` |
| b · Accounting | Settings › Accounting and "Sent to …" show accounting-1's fixture connection (Xero · Pizza Kitchen Ltd, drafts on). It is read-only, with no network. Off when the new cookie `hg-accounting-preview` is `off`. It stands in only while no Xero / Intuit keys are set. Without keys, the Connect buttons say "Needs the Xero app keys" / "Needs the Intuit app keys" and are disabled. Website wording (`hg-accounting-connection`) follows the same default. | `lib/accounting/preview.ts` (new), `lib/accounting/connection-shown.ts`, `app/api/manage/route.ts`, `components/manage/AccountingSettings.tsx` |
| c · Switches | The ? menu on the dashboard and in Manage has a small amber "Dev preview" section with two switches, **Loyalty** and **Accounting connection**. Both are on by default. They set the cookies on/off for this browser and reload. Not shown on demos. | `components/dashboard/UserMenu.tsx` (`devPreview` prop) |
| d · Production check | See §4.2. | `scripts/reports-sales-1.cjs` |
| e · Test truck | `test-truck` is on `trial` with no `plan_features` overrides for loyalty or accounting_connection. Until the post-deploy migrations, every plan has both, so **no change was needed and none was made**. Read-only check. | — |

How the preview behaves:

- **Writes:** in the preview, Save, Create and Send now answer "ok" without writing anything.
- **Disconnect:** sets `hg-accounting-preview=disconnected`, so you can see the not-connected state and the "Needs … keys" buttons. The ? menu switch resets it.
- **Loyalty reach:** the loyalty preview applies to every request on the dev server, including the public menu, checkout and wallet. Crons and jobs have no request, so it never applies to them.

## 4 · Checks

### 4.1 Screenshots

There are 35 images in `~/Downloads/hatchgrab-review-26dec/reports-sales/`, at 390, 1024×768 and 768×1024. A "Reports › Sales" section was added at the top of `~/Downloads/hatchgrab-review-26dec/index.html`: 35 of 35 present, 98 images in the index in all.

| Step | Screen |
|---|---|
| rs1-1 | Reports › Sales, date range, connected (drafts on) |
| rs1-2 | Reports › Sales, Event filter (Brewery Yard) |
| rs1-3 | Not connected (the one line) |
| rs1-4 | Pay as you go (no Sent section) |
| rs1-5 | No sales in these dates |
| rs1-6 | Forecasts (unchanged; the fixture's empty state) |
| rs1-7 | Settings › Reviews |
| rs1-8 | Order settings without the card |
| rs1-9 | Settings › Loyalty visible by default |
| rs1-10 | Settings › Accounting visible by default (fixture connection) |
| rs1-11 | Settings › Accounting, not connected: "Needs the … app keys" |
| rs1-12 | ? menu, Dev preview on (Manage) |
| rs1-13 | ? menu, Dev preview off (Manage) |
| rs1-14 | Settings with both previews off (no Loyalty, no Accounting) |
| rs1-15 | Dashboard ? menu, Dev preview |

Harness: `scripts/reports-sales-1-screens.cjs`, **130/0**. It runs the real Manage page on the dev server with every /api call answered from fixtures, on a made-up truck token, GB only.

### 4.2 The production check (3d)

`scripts/reports-sales-1.cjs`, **63/0**. Its parts:

- **Production bundles:** `lib/loyalty/gate.ts`, `lib/accounting/preview.ts` and `lib/accounting/connection-shown.ts`, bundled with `NODE_ENV=production`, ignore all three cookies. With every cookie set to on, off or disconnected, loyalty stays at the live switch, there is no preview connection, and website wording follows the live value.
- **The menu in production:** `UserMenu.tsx`, compiled by esbuild with `NODE_ENV=production` and minify (as Next's compiler does), contains none of `data-dev-preview`, the cookie names, `devAccounting` or `DevPreviewSection`.
- **Wiring:**
  - The files that build the import files are unchanged since 1641a646.
  - AccountingDownloads asks for exactly what accounting-1 asked for.
  - `downloadAccounts` is unchanged.
  - ReportsForecasts is untouched.
- **Translations:** 18 strings in en-GB and all 54 used bases, placeholders intact, no English copies, the es-MX override, and split-messages in step.

### 4.3 Import files byte-for-byte

Each import button still produces accounting-1's files byte for byte:

- **Server side:** `lib/accounting/{files,export,close,model,store,coding,offer}.ts` and the route's `get_accounting_file` branch are unchanged. This is pinned in reports-layout-1 §9 and in reports-sales-1.
- **In the browser:** reports-layout-1-screens (re-pinned) clicks ⬇ Xero / QuickBooks / Sage / Daily summary in the new card. It compares the four requests, the file names and the bytes with accounting-1's own page, rebuilt from 1641a646. All are identical at 390 and 1280.
- **The new card:** reports-sales-1-screens checks each request carries the report's dates and that each file is saved exactly as sent.

### 4.4 Re-runs

"Base" is a clean worktree at 1641a646. "After" is this commit, with the re-pins.

| Check | Base | After | New failures? |
|---|---|---|---|
| reports-sales-1 (new) | — | 63/0 | — |
| reports-sales-1-screens (new) | — | 130/0 | — |
| reports-layout-1 | 74/0 | **74/0** after re-pins | none |
| reports-layout-1-screens | 232/0 | **230/0** after re-pins | none (the Accounting section is now "Sent to …") |
| reports-layout-1-live | 14/0 | **14/0** after re-pins | none |
| accounting-1 | 153/0 | **153/0** after re-pins | none |
| accounting-1-screens | 106/0 | **106/0** after re-pins | none |
| costs-accounts-1 | fails | fails, identically | none (see the note below) |
| reviews-1 | 87/1 | **87/1** after re-pin | none (see the note below) |
| reviews-1-screens | not run at base | **64/0** after re-pin (62/2 before it: the two Order settings placement checks) | none |
| loyalty-2 | 121/0 | 121/0 | none |
| loyalty-2-screens | 130/0* | 130/0 | none |
| loyalty-3 | 86/0 | **86/0** after re-pin | none |
| loyalty-3-screens / -layout | 162/0*, 12/0 | 162/0, 12/0 | none |
| messages-parity | 69 failed | **67 failed** | none: all 67 are in the base run; 2 fewer, because "Sales" is now registered |
| france-records-1 | 58/2 | 58/2 | none |
| plan-features-config | 69/13 | 69/13 | none |
| features-list-1 | 14/2 | 14/2 | none |
| plan-feature-order | 41/0 | 41/0 | none |
| language-phase-1d2 | 413/1488 | 400/1505 | **17 new, all intended** (see the note below) |
| tsc --noEmit | clean | clean | — |
| eslint (changed files) | 471 | 471, the same per file | none |

\* Dev-server harnesses can't run in the base worktree. The base figure is the last known result before this round.

Notes:

- **costs-accounts-1:** it fails at base with the same `INVALID_MESSAGE` and the old `_lp-till-pack-2` patch error.
- **reviews-1:** its one failure ("the five unused bases untouched") is in the base run too. This round did not touch vi-VN, hi-IN, ur-PK, fil-PH or ta-LK.
- **language-phase-1d2:**
  - 13 Manage shell views changed because the UserMenu now receives `devPreview`.
  - 4 Reports views changed because the phone Show / Export row left the filter bar.
  - It's not on the brief's list and fails 1,488 checks at base, so I reported these rather than re-pinned them.
  - Its run rewrites `scripts/fixtures/language-phase-1d2-us-changed.txt`. I restored that file and did not commit it.

Re-pins (each marked `RE-PINNED (reports-sales-1)` in the harness):

- `reports-layout-1.cjs`: two pills; one accountant card in Sales; ReportsSent replaces ReportsAccounting; the `get_accounting_history` call gained a 7th argument; "Sales" and the es-MX override; the asBefore undo now runs on 1641a646's page; AccountingDownloads left the unchanged-files list (its requests are pinned instead).
- `reports-layout-1-screens.cjs`: the Accounting section is now "Sent to …" inside Sales. Every status, Details, Send now and Settings › are still checked, as are drafts off, paused, not connected (one line), Pay as you go (nothing), switched off (nothing) and no sales. The byte-for-byte comparison is kept.
- `reports-layout-1-live.cjs`: both hand-offs land on Sales at "Sent to …".
- `accounting-1.cjs`, `accounting-1-screens.cjs`: the spreadsheets and Daily summary sit in the one card, with the new help line. The US rule is unchanged.
- `reviews-1.cjs`, `reviews-1-screens.cjs`: the card is in Settings › Reviews.
- `loyalty-3.cjs` §10: reads ReportsSent.tsx.
- `_messages-parity-1e.cjs`: registers the round's English from `docs/reports-sales-1/strings-en.json`.

Other housekeeping:

- The results JSONs of the re-pinned screen harnesses are committed.
- Screen harnesses overwrote the git-ignored pictures of older reports; those were copied back from a backup.
- No PNG is committed.

## 5 · Translations

There are 18 new or changed English strings:

- **Settings and the ? menu:** `manageSettings.sections.reviews`, `accounting.needsXeroKeys`, `accounting.needsIntuitKeys`, `userMenu.devPreview`, `userMenu.devAccounting`. Loyalty reuses `userMenu.loyalty`.
- **Reports:** `manageReports.sections.sales` ("Sales", was "Sales & profit"), and 12 keys under `manageReports.sales.*` (followsDates, average, whatSold, allItems, money, dlOrders, dlEvents, dlDaily, downloadHelp, sentTo, draftsOn, clamped).

Coverage:

- **Bases:** all are translated into all 54 used bases.
- **Regional overrides:**
  - es-MX: downloadHelp says "contador". Its old "Ventas y ganancia" override is removed.
  - es-AR / es-UY / es-PY inherit es-MX.
  - English regions inherit en-GB.
- **Skipped as asked:** fil-PH, hi-IN, ta-LK, ur-PK, vi-VN.
- **Generated catalogue:** `messages/ns/**` was regenerated; `split-messages --check` passes.

## 6 · Interpretations and flags

1. **Which dates the sections follow:** the dates applied by **View report**, a preset or an event pick, not half-typed dates.
2. **Event filter:** the accounting files and the sent list use the event's trading day. They cover the whole truck for that day, other events on the same day included. The van filter doesn't apply to the accounting files or the sent list, because they are per truck. The spreadsheets still follow the van filter, as before.
3. **Sent list length:** at most the latest 93 days of a long range, with the line "Showing the last 93 days of these dates."
4. **Totals use the accounts figures:** Sales = gross and Orders = the accounts' order count. The old summary line used the food total and counted cancelled orders, so the figures can differ from what you saw before.
5. **The help line** replaces the old "One invoice per day…" line and the spreadsheets' own help line.
6. **The Sent section** drops "Each morning, yesterday's sales go over…". Pay as you go now shows nothing; before, it showed a locked line. A revoked connection counts as not connected.
7. **Website wording is now on by default in dev.** Website harnesses that assumed it was off in dev (for example website-features-1) aren't on the brief's list and weren't re-run.
8. **Daily totals by VAT rate** shows for GB, as before.

## 7 · Open questions

- **Q1.** Three existing strings still say "file for your accountant": `qbHidden` ("…Use the file for your accountant, or connect QuickBooks…"), `err.sageRate` and `help.quickbooks`. The button is now "Daily summary". Reword them to say "daily summary"?
  - **A:** yes, next translation round.
  - **B:** leave them.
- **Q2.** Old keys are now unused but still in the message files: `manageReports.sections.accounting`, `accounting.title/accountant/line`, `accounts.downloadOrders/downloadEvents/help`, `accountingTab.sending/asDrafts/eachMorning`, `rangeFrom/rangeTo`. Remove them in a clean-up round?
  - **A:** yes.
  - **B:** keep them.

## 8 · Housekeeping

- caffeinate (PID 66541) was killed at the end.
- The dev server I started for this round was stopped.
- The base worktree was removed.
- Nothing is left running.

---

## 9 · Addendum — Q1 and Q2 done (27 December 2026, commit a0c85c45)

Dominic answered **Q1 A** and **Q2 A**.

- **Q1:** three strings now say "the daily summary" instead of "the file for your accountant" (`qbHidden`, `help.quickbooks`, `err.sageRate`), in en-GB and all 54 bases. es-AR / es-PY / es-UY keep voseo ("Usá el resumen diario"). es-MX keeps only its `help.quickbooks` override ("captura"); its other two overrides now matched es-ES and were removed.
- **Q2:** 16 unused manageReports keys were removed from every language file (114 files): `summary.totals`, `filter.show`, `itemsSold.title`, `sections.accounting`, `accounting.title/accountant/line/rangeFrom/rangeTo`, `accounts.downloadOrders/downloadEvents/downloadHelp`, `accountingTab.sending/asDrafts/eachMorning/loadError`.
  - The §7 list said `accounts.help`, but that key is still used (the Money card's note), so it stays. The unused one was `accounts.downloadHelp`.
  - Four keys that §7 did not name were also made unused by this round, and are removed too: `filter.show`, `itemsSold.title`, `summary.totals`, `accountingTab.loadError`.
- **Checks:**
  - split check passes;
  - messages-parity 65 failed, all already failing at base (4 fewer than base);
  - reports-sales-1 68/0 (it now checks Q1/Q2);
  - reports-layout-1 74/0, accounting-1 153/0, accounting-1-screens 106/0, loyalty-2 121/0, loyalty-3 86/0;
  - reviews-1 87/1 and costs-accounts-1 fail exactly as at base;
  - tsc clean.
- **Harness changes:** `scripts/_reports-sales-1-keys.cjs` (the removed and changed keys) is read by accounting-1, reports-layout-1 and messages-parity 1e.
