# reports-one-2: reports tidy-up, tax words, day chips

29 December 2026 · branch batch-2 · commits 3e1f062f (migration 20261198, **run**), 374f24f2 (migration 20261200, **run**), 482a6806 (product), 83746973 (checks), 79112472 + 1eddd78f (re-pins after the sweep), plus this report · local main fast-forwarded to batch-2 · **not pushed, not deployed**

## 1. Summary

- **Tax words (item 1).** 20261198 has the eight countries you added and checks them, and it was **run**. Only Ethiopia actually changed among the additions:
  - KE, GH, RW, PH and VN have no `country_settings` row;
  - MY already said SST and TH already said VAT.
  - 68 rows changed in all. Enabled countries still saying "Tax": 162 → 94.
- **"Your accountant uses" (item 2)** is now the first row of Download › For your accountant ("Your accountant uses: Xero ▾").
  - It works with or without the Xero/Intuit keys.
  - Changing it saves at once and reorders the files.
  - Sage and FreeAgent still hide the connect prompt.
  - It is gone from the Accounting panel.
- **Sales summary in the apps (item 3).** Neither app shell acts on `window.print()`, so in the apps "Sales summary (PDF)" now makes a **real PDF file** with the same content as the printable page.
  - The phone hands it to its share sheet, or, where it can't, opens it in the phone's browser through a 15-minute private link (migration 20261200, **run**).
  - In a browser nothing changed.
- **Checks (item 4).**
  - The five superseded screens checks are in `scripts/archive/`, and reports-one-1-screens covers what they checked.
  - The helpers no longer name ReportsTab.
  - language-phase-1d2 has its new Reports baseline. Its Reports area is now 73 passed, 0 failed.
  - run-harnesses no longer refuses the sweep.
  - Along the way I found and fixed a harness-tooling bug from 10 December: every message with an argument rendered as its raw key in harness renders. language-phase-1d2 went from 1,505 to 480 failures (§5.4).
- **shots.json (item 5)** was deleted. It is a caption list for screenshots the repo does not hold, and its harness rewrites it on every run.
- **Date chips (item 6):** Today · Yesterday · This week · Last week · This month · Last month · Choose dates.
  - Today and Yesterday are trading days.
  - Exactly one chip is selected at a time.
  - There is no change line on the day chips.
  - The empty titles are "No sales yet today" and "No sales yesterday".
  - The default is Today, then the last choice.
  - Every new string is in all 54 bases and the overrides.
- **Sweep (item 7):** I ran the full sweep once, one check at a time.
  - batch-2: **288 checks, 177 passed, 111 failed**.
  - origin/main, the same way in a separate worktree: **270 checks, 145 passed, 125 failed**.
  - Three failures came from this round. All three now pass, so batch-2 stands at 180 passed and 108 failed:
    - france-privacy-2 and loyalty-2 needed re-pinning;
    - till-pack-4 only flagged that my changes were still uncommitted during the sweep.
  - 8 other checks fail on batch-2 but not on origin/main. Each already failed before this round, from earlier batch-2 rounds (§8.1).

## 2. Tax words (item 1)

**What ran:** the whole file `supabase/migrations/20261198_tax_words_1.sql`, through `scripts/db-migrate.cjs --approved-by-dominic` (country_settings is a protected table; you approved the run in the brief).
- Result: "applied — one transaction, no error" (sha256 ec3525a3eb82fd2b).
- It refreshed the marketing caches (countries, plans, FAQ).

**The additions**, with the same rule (only a row still saying exactly 'Tax'):

```sql
('KE', 'VAT'), ('GH', 'VAT'), ('RW', 'VAT'), ('ET', 'VAT'), ('PH', 'VAT'), ('TH', 'VAT'), ('VN', 'VAT'), ('MY', 'SST'),
```

**The second self-check** (it raises, and rolls everything back, if any of the eight still says Tax):

```sql
select count(*) into n from public.country_settings where country_code in ('KE', 'GH', 'RW', 'ET', 'PH', 'TH', 'VN', 'MY') and tax_label = 'Tax';
if n > 0 then raise exception 'tax-words-1 self-check: % of KE/GH/RW/ET/PH/TH/VN/MY still say Tax', n; end if;
```

**What it found, read before the run:**
- Kenya, Ghana, Rwanda, the Philippines and Vietnam have **no row** in `country_settings`. Nothing exists to update, so a truck there falls back to the default.
  - If you want those five to be real countries in Admin › Countries, they need adding first. Then the same rule would give them VAT.
- Malaysia already said **SST** and Thailand **VAT**, set earlier by hand. The rule leaves them alone.
- So of the additions only **Ethiopia** changed, to VAT. With the original list, 68 rows changed. The stamps-colour-1 report said the list had 68 codes; it actually has 67, and ET is the 68th.

**Afterwards:** 94 enabled countries still say "Tax" (it was 162). A sample read back: AR IVA · ET VAT · HK Tax (no VAT) · IL מע״מ · IN GST · KR 부가세 · MY SST · TH VAT · TR KDV · ZA VAT.

## 3. "Your accountant uses" in the Download menu (item 2)

- **Where:** Download › FOR YOUR ACCOUNTANT, first row: "Your accountant uses: [Xero ▾]". The choices are Xero · QuickBooks · Sage · FreeAgent · Other / not sure.
  - Sage appears only where its import file is offered, and FreeAgent only in the UK, as before.
  - Until a choice is made the box reads "Choose…".
- **With or without the keys:** the server already allowed it. `get_accounting_file` (offer) returns the choice and `set_accountant_software` saves it, on every plan, refused for staff and demo identities. Nothing in the row depends on a connection.
  - The screens check confirms it in the no-keys state (as production).
- **Changing it:**
  - It saves straight away, with the "Saved" toast, and the menu stays open.
  - The files reorder at once: the chosen program's file goes first, marked "· your software". FreeAgent and Other put the Accountant report first.
  - If the save fails, the old choice comes back with "Couldn't save".
  - Sage and FreeAgent still hide the "Connect ›" prompt in By day, as before.
- **Removed from the Accounting panel:** the select, its help text and its props. The two now-unused strings (`panel.uses`, `panel.usesHelp`) were removed from every language file. `panel.usesOther` is kept because it is now the menu's "Other / not sure".

## 4. Sales summary in the apps (item 3)

### 4.1 Do the app shells print?

No, and neither can be shown to. I read both Capacitor shells (`capacitor.config.ts`, `ios/App/App`, `android/app/src/main/java/…/MainActivity.java`) and the Capacitor 7 bridge they use:
- **Android:** the web view's `WebChromeClient` is Capacitor's `BridgeWebChromeClient`. It has no print handling, and Android's WebView does nothing with `window.print()` unless the app wires up a `PrintManager`, which ours doesn't.
- **iOS:** `WKWebView` does nothing with `window.print()` unless the app implements the print hook, which ours doesn't (there is no WKUIDelegate print code in the project).

So "Sales summary (PDF)" did nothing in either app. The browser path (the printable page and the print dialog) works and is unchanged.

**Also found:** neither shell handles downloads either. There is no `WKDownload` delegate and no Android `DownloadListener`. So the **CSV downloads** (All orders, the Xero, QuickBooks and Sage files, the Accountant report, Daily VAT totals) **don't work in the apps either**. This is open point 1.

### 4.2 What the apps do now

- **The file is made on the phone.** `lib/reports/summary-pdf-canvas.ts` draws the same content as the printable page, from the same words (`SummaryWords`):
  - title, truck, dates and market;
  - the four tiles, then tips and refunds;
  - By day, with its header repeated on every page;
  - What sold beside How customers paid;
  - the footer, and "1 / 2" page numbers.
- **How it is drawn:** on A4 canvases at 150 dpi, with **the phone's own fonts**, so Thai, Japanese, Arabic and every other script come out as on screen. The server's PDF Chromium has only Open Sans (Latin, Greek and Cyrillic), which is why the file is not made there. Right-to-left languages are mirrored.
- **The PDF itself:** `lib/reports/pdf-from-jpegs.ts` (pure) wraps the pages into a PDF 1.4 file: one JPEG image per page, the title in UTF-16, a correct xref. A 40-day English summary is 2 pages and about 400 KB.
- **Getting it to the phone** (`lib/reports/summary-pdf-deliver.ts`):
  1. If the web view can share a file (`navigator.canShare({ files })`, which iOS's web view supports), the PDF goes straight to the share sheet: Save to Files, Print, Mail, WhatsApp.
  2. Otherwise (Android's web view has no file sharing), or if sharing fails, the phone sends the file to the server, Manage action `summary_pdf_link`:
     - the server keeps it in the private bucket `report-pdfs` and answers a 15-minute signed link;
     - the app opens the link. Its host is not www.hatchgrab.com, so both shells hand it to the phone's browser, which opens the PDF with its own Share, Print and Download.
  - Cancelling the share sheet does nothing.
  - If anything fails: "Couldn't make the file. Try again." (an existing string).
- **The server half** (`lib/reports/summary-pdf-store.ts`):
  - it takes only a real PDF of up to 3 MB;
  - it is owners and managers only (refused for staff and for demos);
  - files never overwrite each other, and each new summary removes that truck's hour-old files;
  - the daily order-retention cron sweeps the whole bucket. A file lives an hour, never more than a day.
- **Migration 20261200**, **run** with `--no-revalidate` (no marketing data changed): "applied — one transaction, no error" (sha256 b7dfe56f10ce4cb7).
  - Read back: `report-pdfs`, public false, 3,145,728 bytes, `application/pdf` only, no policy, 0 objects.

```sql
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('report-pdfs', 'report-pdfs', false, 3145728, array['application/pdf'])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;
-- self-check: the bucket exists, private, 3 MB; no storage policy names it
```

- **Proof:** `scripts/reports-one-2-pdf.cjs` passed 20, failed 0. It is a browser check, so it is listed under "needs a browser" and is not part of the sweep.
  - It draws English (40 days, 2 pages), Arabic and Japanese in Chromium, checks the file's structure, and opens each file with macOS `sips` (Apple's own PDF engine).
  - It also tests the four delivery paths (share, cancel, share fails → link, no share → link).
  - The pictures are in the review folder (§7).
- **Not tested on a phone** (open point 2): the share sheet in the iOS app, and Android handing the link to Chrome, are read from the Capacitor source, not tried on a device.

## 5. Checks (item 4)

### 5.1 The retired screens checks

- **Moved to `scripts/archive/`** with a README: reports-sales-1-screens, reports-layout-1-screens, reports-layout-1-live, accounting-1-screens, costs-accounts-1-screens.
  - They are out of `scripts/harnesses.json`.
  - The files that pointed at them now point at the archive or at reports-one-1-screens. reports-sales-1 still reads accounting-1-screens' fixture, from the archive.
- **reports-one-1-screens now also checks what they checked** (163 passed, 0 failed):
  - Reports › Forecasts opened by its link;
  - Settings' Loyalty and Reviews tabs (no Accounting), and Order settings without the reviews card;
  - the ? menu's Dev preview, and switching Loyalty off;
  - the Menu item editor's "Cost to make": read back, saved by `set_item_cost`.

### 5.2 Helpers that named ReportsTab

- **`_lp1d2-reports`** is rebuilt on Reports › Sales and its orders list (§5.3).
- **`_lp1d2-shell`** stubs `ReportsArea`, the Reports tab's body since reports-one-1.
- **`_lp1d-smoke`** uses Reports › Sales' first paint and the orders list. language-phase-1d retires the old picker view by name.
- **`_lp2-extra`** drops the event picker, which no longer exists. Its Schedule cards view had been failing to bundle because of it. language-phase-2 retires the view by name.
- **money-sweep-parity's plugin** renders the orders list (ReportsOrdersView), where the orders and items tables and Export CSV now live.
  - The CSV **bytes** are still compared with BEFORE and match. Only their file names changed, which is a named difference.
  - The list's HTML has its own baseline (`scripts/fixtures/money-sweep-reports-one-2.json`, written with `--write-reports-baseline`).

### 5.3 language-phase-1d2's new baseline

- The old 54 `reports/<cc>|tab|…` views are **retired by name**. The harness checks that they are absent.
- The new screens are 30 views (GB and US), checked against **`scripts/fixtures/language-phase-1d2-reports-one-2.json.gz`**:
  - Reports › Sales loading;
  - Today before any sale ("No sales yet today" + "Your last sales were on Thu 8 Oct"), and Today for a truck that never sold;
  - Yesterday empty and with sales;
  - This week and Last week with the change line;
  - Choose dates open, and Starter;
  - the Download menu with "Your accountant uses:" chosen and not yet chosen;
  - the orders list (Orders, Items, expanded rows, extras).
  - `--write-reports-baseline` rewrites the file. Use it only when Reports › Sales changes on purpose.
- **The CSVs are still compared with the 826471a BEFORE**, through ReportsOrdersView, which is handed the orders the old tab handed its handlers.
  - GB and US CSVs all pass. The 15 US CSV failures that predate this round are gone, thanks to §5.4.
  - The new file names (orders-&lt;from&gt;-to-&lt;to&gt;.csv for every case) are a named change, `reports-one-1-csv-names`.
- **get_report:**
  - `costs-accounts-1`'s named changes had switched themselves off. They detected that round through the old Reports toolbar, which reports-one-1 removed. They now detect it through MenuTab's `canSeeCosts`.
  - The new `lastSaleDate` on the two empty answers is a named change, `reports-one-1-last-sale` (structural: with that key taken out, the answer is as before).
- **US words:** a US truck read "3 trading days · 3 days closed". I added an en-US override, "3 days open · 3 days closed". The check allows the old words in its own frozen-file render, with the reason written out.
- **Result:**
  - the Reports area alone: 73 passed, 0 failed;
  - the whole harness: 615 passed, 480 failed (was 391/1535 after reports-one-1 and 400/1505 before it);
  - compared line by line with the run at d96c596f (before reports-one-1): **no failure line is new**, apart from the two summary lines whose counts changed;
  - the 33 lines that fail here but not at origin/main are all in the shell area. They already failed at d96c596f, so they come from batch-2 rounds before reports-one-1 (named changes not yet written for them), not from this round.
- **What still fails, and why:** the remaining 478 lines are the long-standing drift between the 826471a BEFORE and today, in areas this round didn't touch:
  - Manage's shell, Menu, Schedule and the dashboard: newer props and screens with no named change;
  - the old US-words list;
  - "every out-of-scope view is unchanged" (1,075 of 1,433).
  - None is in the Reports area.
- **Speed:** the harness now captures one area at a time by default (the memory rule). `--parallel` restores the old all-at-once capture. A full run takes about a minute.

### 5.4 The bug behind most of the language-check failures

- **Cause:** harness bundles are built with `NODE_ENV=development`. Since i18n-dev-reload (10 December), that switches on `lib/i18n/dev-files.ts`, which hands the translator **precompiled** messages that only next-intl's precompile runtime can format.
- **Effect:** in every render-kit and money-sweep render, any message with an argument ("{n} trading days", "{pct} on the week before") rendered as its raw key, and the frozen word lists the comparison harnesses rely on were bypassed.
- **Fix:** both bundlers now stub `lib/i18n/dev-files` so they take the normal path, as production does. `HG_KIT_DEV_FILES=on` keeps the old behaviour for a deliberate check. Product code is unchanged.
- **Effect of the fix:**
  - language-phase-1d2 1,505 → 480 failures;
  - plan-features-config 13 → 5;
  - language-phase-1e: 42 lines fixed. 13 others became visible: older wording on the landing and features pages (the word joiner in "sold-out", the testimonial line, "organise" in the US view). They were hidden while both sides showed raw keys, and they predate this round.

### 5.5 money-sweep-parity runs again

- It had been stopping before its comparison: first on the old Reports state, and since menu-import-pages-1 (15 December) on the order page's CSS module, which its bundler had no loader for.
- Both are fixed: a `.module.css` loader, as the render kit already has, and the dev-files stub.
- It now finishes. The Reports part is clean in GB and USD.
- The remaining **182 GB / 151 USD differences** are in sections this round didn't touch: emails, tickets, dev ticket preview, dashboard, KDS, order page, prompts, Add order, Manage menu. They built up while the harness couldn't run and need their own named changes (open point 4).

### 5.6 run-harnesses

- **The refusal:**
  - `demo-emails-dedupe-2.cjs` saves, blanks and restores the service-role variable in its own process, to test "no secret → no link".
  - `app-token-gap.cjs`'s stubbed fetch compares the Gemini URL as a string.
  - Both are mentions, not uses. They are exempted the way the runner already exempts such lines: by the sha256 of those exact lines, written out with the reason. Any other occurrence still refuses the file.
- **New:** `HG_SWEEP_OUT=<dir>` keeps every check's whole output, to compare two sweeps line by line.
- `reports-one-2.cjs` (the sweep's new source and unit check, 56 passed, 0 failed) and `_reports-one-2-keys.cjs` / `_reports-one-1-keys.cjs` (shared modules) are listed.
- The runner still warns about 91 unlisted files in `scripts/`. That is a warning, not a refusal, and it predates this round.

### 5.7 Other re-pins

- **accounting-1:** its action-list check reads the list as its round left it. This round's `summary_pdf_link` lines are taken out first (`scripts/_reports-one-2-keys.cjs`). 153 passed, 0 failed.
- **reports-one-1:** "no English regional file copies the new words" now allows an override in other words (en-US "days open"). A copy is still refused. 71 passed, 0 failed.

## 6. Date chips (item 6)

- **The chips:** Today · Yesterday · This week · Last week · This month · Last month · Choose dates.
  - On a phone they are one row that scrolls sideways; the selected chip scrolls into view.
- **Trading days:**
  - Today is the truck's trading day, using the 04:00 cut-off of the accounting send (`tradingDayOf`). At 01:30, "Today" is still last night's market. Yesterday is the day before that.
  - Every chip's end follows the same day.
  - The screens check runs the clock at 01:30 and sees Today ask for the 28th.
- **One chip at a time:**
  - "Choose dates" is the only chip lit when chosen; it used to leave This week lit as well.
  - Typing dates selects Choose dates, unless the dates are exactly a preset, in which case that preset is selected instead (last week's Monday–Sunday → Last week).
  - When two presets give the same dates (Today and This week on a Monday), the first in the row wins.
- **No "▲ x% on the … before"** for Today and Yesterday.
- **Empty states:**
  - Today before any sale: "No sales yet today", with "Your last sales were on …" and its button underneath;
  - Yesterday with none: "No sales yesterday";
  - other dates keep "No sales from … to …".
- **Default:** Today on a truck's first visit to Reports, then the last choice (remembered per truck in the browser).
- **Words:**
  - New keys, in en-GB, all 54 used bases and the overrides, short and natural:
    - `one.chips.today`, `one.chips.yesterday`;
    - `one.none.today`, `one.none.yesterday`;
    - `one.dl.uses` ("Your accountant uses:", with each language's own colon: French " :", Japanese and Chinese "：", Amharic "፦", Armenian "՝", Khmer "៖").
  - es-MX's override moved with it: "Tu contador usa:".
  - The en-US override "days open" (§5.3).
  - fil-PH, hi-IN, ta-LK, ur-PK and vi-VN were skipped, as asked.
  - `split-messages --check` passes (136 namespaces).

## 7. Screenshots

GB, a made-up copy of the test truck (every call answered from fixtures; no live truck), laptop 1280 and phone 375. They are in `~/Downloads/hatchgrab-review-26dec/reports-one/`, with a new reports-one-2 section at the end of its `index.html`:

- `ro2-1-today-with-sales-{laptop,phone}`: Today selected with today's sales. There is no change line, and on the phone the chips scroll.
- `ro2-4-today-no-sales-yet-{laptop,phone}`: Today before any sale.
- `ro2-2-choose-dates-{laptop,phone}`: Choose dates selected, the only chip lit.
- `ro2-3-download-accountant-uses-{laptop,phone}`: the Download menu with "Your accountant uses: Xero".
- `ro2-app-summary-*`: the apps' PDF opened by Apple's PDF engine (English pages 1–2, Arabic, Japanese), plus the English file itself.
- `ro2-r1…r3`: what the retired checks covered (Forecasts, Settings, Cost to make).

## 8. Checks run

| Check | Result |
|---|---|
| tsc | clean |
| eslint (changed product files) | clean; route.ts's existing warnings are outside this round's lines |
| reports-one-2 (new, in the sweep) | 56 / 0 |
| reports-one-2-pdf (new, browser) | 20 / 0 |
| reports-one-1-screens (browser) | 163 / 0 |
| reports-one-1 | 71 / 0 |
| accounting-1 | 153 / 0 |
| reports-sales-1 · reports-layout-1 · stamps-colour-1 · loyalty-3 | 70/0 · 74/0 · 49/0 · 86/0 |
| language-phase-1d2 | 615 / 480 (Reports area 73 / 0); nothing new against before reports-one-1 |
| language-phase-1d | 408 / 90 (same 90 as before; the two retirements checked) |
| money-sweep-parity · -usd | runs again; Reports clean; 182 / 151 older differences (§5.5) |
| split-messages --check | ✓ |

### 8.1 The full sweep (item 7)

**How it ran:** `node scripts/run-harnesses.cjs` on batch-2, every listed check one after another, with `HG_SWEEP_OUT` keeping every output. Then the same list, the same way, on origin/main (33f540c3) in a separate worktree. Every check that failed on batch-2 but not on origin/main was then run again at 374f24f2 (batch-2 just before this round's code), to tell this round's failures from earlier rounds'.

| | checks | passed | failed |
|---|---|---|---|
| origin/main | 270 | 145 | 125 |
| batch-2 (the sweep) | 288 | 177 | 111 |
| batch-2 after the re-pins below | 288 | 180 | 108 |

- 25 checks that fail on origin/main pass on batch-2. Earlier batch-2 rounds fixed some, and the render-kit fix (§5.4) fixed others.
- 18 checks exist only on batch-2. Of those, only reviews-1 fails.

**Failures new since origin/main: from this round (all fixed):**

| Check | What failed | Fix |
|---|---|---|
| france-privacy-2 | "the retention cron is byte-identical to START": this round added the summary-PDF sweep as its own step | re-pinned: the sweep is taken back out by exact text (`_reports-one-2-keys.cjs` withoutPdfSweep), 36/0 |
| loyalty-2 | the staff/demo action lists: this round added summary_pdf_link | re-pinned through withoutRouteLists, 117/0 |
| till-pack-4 | I7 "no screen changed": it reads uncommitted changes, and the sweep ran before my commit | passes as committed, 56/0 |

**Failures new since origin/main: from earlier batch-2 rounds** (each fails the same way at 374f24f2, before this round):

| Check | What fails | Where it comes from |
|---|---|---|
| delivery-1 | "Pickup unchanged: name → time → contact" | a later delivery round reordered the checkout (address first, delivery-7) |
| demo-claim-2 | the old `?import=demo` alias path (2 checks) | the later demo-email rounds |
| deploy-prep-1 | fr-FR's excused comparison keys no longer match exactly (3 checks) | later comparison and FAQ rounds |
| forecast-3 | "forecasting is in no pricing table or card list" | the plan and website rounds put it on the lists (reports-layout-1, website-features-1) |
| import-and-cs-fix | "Czech is the only language with an ordinary word" | faq-fixes-1 added Thai, Lao and Sinhala ordinary words |
| inbox-2 | the Admin screen differs from its base beyond forecast-3's exemption | later Admin rounds (admin-access-refresh) |
| outreach-reply-attach | the plan offer "generated from the plan data" | the website-features rounds |
| reviews-1 (batch-2 only) | "the five unused bases untouched since 1f7dce0a" | website-features-1, reports-sales-1, demo-emails-dedupe-2, mondo-payments-1 and reports-one-1 removed retired keys from them. Its second failure (the Settings sub-tab order, from reports-one-1) is re-pinned here: 87/1 |

**New failure lines inside checks that fail on both sides.** For each check, I compared batch-2's lines with those at 374f24f2:

- **Only the counts in summary lines changed:** 40 checks. Most counts went down because of the kit fix: e.g. language-phase-1a fixed 268 lines, language-phase-1d 339, legal-languages-1 197.
- **messages-keys-used and messages-parity:** the five skipped bases now lack one more key (4,591 → 4,592), as the brief asked. fr-FR's key totals in faq-2 and faq-3 moved by +3. Same failures, different counts.
- **Revealed by the kit fix, not caused by this round:**
  - language-phase-1e: 11 landing and features word lines (§5.4);
  - language-phase-1d2: 6 shell Menu views, which already fail at d96c596f;
  - faq-2, faq-3, faq-4 and seo-geo-2: landing-page hashes. Each check fails the same way, but the rendered HTML now has real words where it had raw keys. With `HG_KIT_DEV_FILES=on` the hash equals 374f24f2's exactly (checked on seo-geo-2).
- **money-sweep-parity and -usd:** 41 lines each, because they now run instead of crashing (§5.5).
- **pending-card-buttons:** 4 "390px screenshot byte-identical" lines.
  - It reads the dev server's own compiled CSS (`.next/static`), so it couldn't run at all on origin/main or 374f24f2 (no `.next` in the worktree).
  - It renders only EventTypes, which this round didn't touch.
  - A cause in this round's CSS isn't ruled out. The dev server has compiled Reports' new chip classes into the same CSS.
- **till-pack-5-6:** H6 "no .tsx changed" read my uncommitted changes. It passes as committed; its other three failures are as before.
- **language-phase-2:** the same old crash (DemoModalBody 'file' state).

## 9. Open points

1. **CSV downloads don't work in the apps.** Neither shell handles a download, so All orders, the three import files, the Accountant report and Daily VAT totals do nothing there. The PDF's way out (share sheet, else a short private link opened in the phone's browser) would work for them too. I didn't build that here because it wasn't asked.
2. **Not tried on a phone:** the share sheet in the iOS app, and Android opening the link in Chrome, are reasoned from the Capacitor source. One tap of "Sales summary (PDF)" on each app after the deploy would confirm it.
3. **Kenya, Ghana, Rwanda, the Philippines and Vietnam have no `country_settings` row**, so their tax word can't be set until they are added.
4. **money-sweep-parity's 182 / 151 older differences** and language-phase-1d2's remaining 478 drift lines need their own named changes in a harness round. None is from this round.
5. **The en-US "days open"** is my wording, so that a US truck doesn't read "trading days". Say if you'd prefer something else.

## 10. Undo (only if Dominic asks)

- **Tax words:** set `tax_label` back to 'Tax' for the codes 20261198 changed. That is the 67 codes in its list (those that said 'Tax' on the day) plus ET, in one migration through `scripts/db-migrate.cjs --approved-by-dominic`:
  ```sql
  update public.country_settings set tax_label = 'Tax'
   where country_code in ('AR','BO','CL','CO','CR','EC','GT','NI','PY','SV','UY','HN','PE','DO','PA','AD','MC','MD','AL','BA','ME','RS','MK','UA','IS','TR','IM','JE','IN','PK','KR','TW','ID','IL','KZ','GE','AM','AZ','UZ','MN','LK','BD','NP','KH','LA','SA','BH','OM','ZA','EG','NG','TZ','UG','ZM','ZW','NA','BW','MU','MA','DZ','TN','SN','JM','TT','BS','FJ','PG','ET');
  ```
  (MY and TH were not changed by it and must not be included.)
- **The bucket:** first empty it, then remove it (as a committed migration):
  ```sql
  delete from storage.objects where bucket_id = 'report-pdfs';
  delete from storage.buckets where id = 'report-pdfs';
  ```
- **The code:** `git revert 1eddd78f 79112472 83746973 482a6806` on batch-2 (then fast-forward main again). The migrations' own commits (3e1f062f, 374f24f2) only add the files; reverting them doesn't undo the database.
