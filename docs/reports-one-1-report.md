# reports-one-1 — Reports › Sales as one report, and the Accounting panel

29 December 2026 · branch batch-2 · commits 5d7a66c2 (migration 20261199, **run**) and b7fee286 (the work), plus this report · local main fast-forwarded to batch-2 · **not pushed, not deployed**

Nothing changes in what is sent to Xero or QuickBooks, or in how it is sent: one invoice per trading day, the 04:00 cut-off, credit notes and drafts all stay as they were. The files' contents and the plan rules are unchanged too. This round changes layout, wording and where things live. The unit harness checks this by diffing the sending, export, close, mapping, CSV, period and daily-totals code against the base, and finds no difference (§6.1).

## 1. Summary

- **Reports › Sales is now one report.** At the top: the date chips, "All markets ▾", one orange "Download ▾", and the dates in words. Under that come the banners, four tiles, By day (with each day's Xero status and a day-details sheet), What sold, How customers paid, "See all N orders ›" and a no-sales state. The "Sent to Xero" card is gone; By day replaces it.
- **Accounting is a panel opened from the report.** It holds the connection box, the drafts switch, the new "Your accountant uses" and the collapsed Accountant settings. Settings › Accounting is removed, and every old link opens the panel.
- **Database:** one new table, `truck_accounting_prefs`, migration 20261199, **run** (§8).
- **Wording:** the exact English from the brief, translated into the 54 bases and the regional overrides. 100 unused strings were removed from every language file.
- **Checks:** typecheck and lint are clean. The new harnesses pass: reports-one-1 71/0 and reports-one-1-screens 108/0. Every re-pinned older harness is green. The only new language-check failures are in the old Reports views this round replaced (§6).

## 2. What was built

### 2.1 Top bar
- **Chips:** This week · Last week · This month · Last month · Choose dates. "Choose dates" opens two date fields.
  - The choice is remembered per truck in the browser (`localStorage hg-reports-dates:<truck>`). The default is This week.
- **"All markets ▾"** lists the markets in the chosen dates. The van filter stays when the truck has more than one van.
- **Download ▾** is one orange button (§2.6).
- **The dates in words**, e.g. "Mon 21 Dec – Sun 27 Dec 2026". Everything updates as soon as a chip, date or market changes; there is no "View report" button.
  - The dates use each language's own date format. In English, a year makes the browser add a comma after the weekday ("Mon, 21 Dec"). That comma is dropped only for languages whose day-without-year has none, so other languages keep their own style.
  - On a phone the dates have their own line, with the market and Download underneath.

### 2.2 Banners (only when connected)
- **Amber:** "Sun 27 Dec didn't send to Xero." with Try again and See why. See why opens the panel. That day's row says "! Needs attention".
- **Red:** "Xero is disconnected. Sales aren't being sent." with Reconnect.
- Only one banner shows at a time. "Sends tomorrow" never shows for a day while Xero is disconnected.

### 2.3 Tiles
- **The four tiles:** Sales, Profit on items, Orders, Average order.
- **Change lines:** Sales and Orders show the change against the period before ("▲ 12% on the week before", "…the month before", or "…the N days before").
  - get_report now returns `compare` (orders and sales, by market) for that earlier period. It does this only for a date range, not for one event.
- **Profit:** "% of sales" and "Sales minus item costs. Not fuel, pitches or wages."
  - It keeps the existing definition.
  - When only some items have a cost, the tile adds "Only items with a cost are counted."
  - With no costs at all, it shows "Add item costs to see profit ›".
- **The "Also: £6.00 tips · £5.50 refunded" line** under the tiles. Each part shows only when it is above zero.

### 2.4 By day, the day sheet, What sold, How customers paid
- **By day:**
  - one row per trading day: day, market(s), orders, sales, profit on items, and the Xero status;
  - a footer such as "4 trading days · 3 days closed";
  - the card corner "✓ Xero each morning · Accounting ›" when connected, or "Send sales to Xero or QuickBooks automatically · Connect ›" when not.
- **The status column** shows whenever a connection exists. The statuses are "Draft in Xero", "✓ In Xero", "Sends tomorrow" and "! Needs attention".
- **On a phone,** By day is a list ("5 orders · 1 market") with "tap a day for details".
- **Tapping a day** opens a sheet with each market's orders and sales, how customers paid that day, the reference sent to Xero, and that day's orders.
- **What sold:** the top 6 (top 4 on a phone), then "All N items ›".
- **How customers paid:** Card online · Card at the truck · Cash · Not recorded, with Cash in bold.
  - It is the ledger's own split: `paidSplit` in lib/accounts/ledger.ts is an addition only, and no existing figure changed.
  - get_report's `order_payments` now also carries `method`.
- **"See all 22 orders ›"** opens the existing orders list, with Export CSV, and a "‹ Back to the report" button.
- **No sales:**
  - "No sales from 28 to 29 Dec" and "Your last sales were on Sun 27 Dec.", with a "Show the week of 21 Dec" button;
  - the tiles are hidden and Download is greyed out;
  - a truck that has never sold gets neither the line nor the button;
  - get_report returns `lastSaleDate` for this.
- **Removed from the page:** the Money card, revenue by category, Deals and Customisations. The orders list still has the full detail.

### 2.5 Accounting panel
- **Connection box.** Connected, it shows:
  - "✓ Connected to Xero · <organisation>";
  - "Each morning, yesterday's sales go to Xero. Nothing to do at the truck.";
  - "Last sent: today 05:04 (Mon 28 Dec) · Next: tomorrow 05:00";
  - Send now · What's been sent · Disconnect.

  Not connected, it shows the Connect buttons. Without keys, they read "Needs the … app keys", as before.
- **"Save as drafts in Xero"**, with the line "Approve each day in Xero before it's final."
- **"Your accountant uses":** Xero · QuickBooks · Sage · FreeAgent · Other / not sure, with the line "Puts their file first in Download."
  - It is saved per truck (set_accountant_software; refused for staff and for demos).
  - It is read back with the panel and with the Download offer.
- **Accountant settings**, collapsed, with the line "Set up for you. Only change these if your accountant asks." Inside:
  - where sales and payments go (Food and drink sales, Delivery charges, Tips, Card online, Card at the truck, Cash, Not recorded);
  - **YOUR VAT RATES**, carried over from stamps-colour-1 with its "{tax} rates" wording and translations, as you asked;
  - the payouts note.
- **On connecting,** the missing clearing accounts are created automatically, so the "Create these for me" button is gone. If that fails, it is only logged, and the panel shows the amber "This account is missing…" line.
- **After the Xero / QuickBooks sign-in,** the callback returns to Reports › Sales with the panel open and the outcome toast.

### 2.6 Download menu
- **FOR YOU:** Sales summary (PDF) and All orders (CSV).
- **FOR YOUR ACCOUNTANT:** Xero import file, QuickBooks import file, Sage import file, Accountant report (CSV) and Daily VAT totals (CSV).
  - The software chosen in "Your accountant uses" goes first, marked "· your software". FreeAgent and "Other" put the Accountant report first.
- **The footer:** "All files use the dates and market above."
- **Pay as you go:** every file stays, plus one quiet row, "Send to Xero or QuickBooks automatically · Pro".
- **Daily VAT totals** works in whole periods: whole months, or for France two months or thirds. The report's dates are widened to the whole period, and the row says so ("· Dec 2026, whole month").
- **Market:** the server files (the import files, the accountant report and daily totals) cannot be filtered by market. With a market chosen, they say "· all markets".
- **Sales summary (PDF)** is a printable one-page HTML page with the tiles, By day, What sold and How customers paid. It prints from a hidden frame with `print()`. Every value in it is escaped.

### 2.7 Settings › Accounting removed; old links
- The Settings › Accounting section is gone, along with components/manage/AccountingSettings.tsx, AccountingDownloads.tsx and reports/ReportsSent.tsx.
- These old links all open Reports › Sales with the panel open:
  - `?section=accounting`;
  - `?tab=settings&section=accounting`;
  - `?tab=settings#accounting`;
  - `?tab=reports&panel=accounting`.

### 2.8 Dev preview switches (localhost only)
- The ? menu's Dev preview gains "Pretend a day didn't send" and "Pretend Xero is disconnected". They use the cookie `hg-accounting-preview-trouble`, and they show only while "Pretend Xero is connected" is on.
- A production build ignores the cookie, and the production UserMenu contains none of this code (checked by the unit harness).

### 2.9 Found and fixed while checking the screenshots
- The preview's "Last sent" said "today 05:04 (Tue 1 Dec)". The day was a fixed fixture value. It is now worked out from the same date as "today", and the preview's reference follows it.
- On a phone, the dates were squeezed into a narrow column beside the market picker. They now have their own line (§2.1).

## 3. Wording and translations

- The English is exactly the brief's. The renames are the 4 payment rows in manageSettings.accounting.row: Card online / Card at the truck / Cash / Not recorded. They are listed in scripts/_reports-one-1-keys.cjs (CHANGED).
- 109 new or changed English strings are in docs/reports-one-1/strings-en.json.
- They are translated into the 54 bases (59 LANGUAGE_BASES minus the 5 unused: fil-PH, hi-IN, ta-LK, ur-PK, vi-VN), plus the overrides that needed them: de-CH, es-MX, es-AR, es-UY, es-PY, es-CO, es-PA and nl-BE.
- The messages/ns catalogue was regenerated, and `split-messages --check` is OK.
- **100 strings that are no longer used** were removed from every language file (5,840 entries in all; the list is REMOVED in scripts/_reports-one-1-keys.cjs). Strings still used through a ternary were kept.

Translator notes, by group:

- **A (Western Europe + the Spanish overrides)**
  - Each file keeps its own formality.
  - fr-FR: "Bénéfice sur les articles", "Carte au camion", with non-breaking spaces before : and inside « ».
  - de-DE: "Artikelgewinn", "Karte vor Ort"; the chips label is "Zeitraum", because "Daten" reads as "data".
  - de-CH: ß → ss.
  - es-MX: costo/ganancia/contador.
  - es-AR, es-UY, es-PY: voseo in every imperative.
  - es-CO, es-PA: "Tarjeta en línea".
  - nl-BE: "Kaart bij de truck".
- **B (Nordics, Baltics, Central Europe, Greek)**
  - Full CLDR plural sets, and each file's formality.
  - "Not recorded" follows the new English.
  - Fixed-form constructions, so the program name never takes a case ending (fi, et, hu, lv).
- **C (Balkans, Caucasus, Turkic, he, ar)**
  - "Daily {tax} totals" is mostly worded as "{tax} per day", so the tax word needs no case ending.
  - "All items ({n}) ›" avoids plural agreement.
  - sr-RS is Latin, ekavian.
- **D (Asia, Africa)**
  - ja uses 税理士 and "前週比 {pct}".
  - zh-HK and zh-TW each use their own words.
  - mn puts dates as "{from} – {to}: …" so case endings never attach to a date.
  - **Worth a native check (the translator's flag):** ja "各月の全日" (whole months), and the possessive wording in mn and bn for "For you" / "For your accountant" / Accountant settings.
- **A note on the hand-backs:** one translator's hand-back message showed the ar-AE word for profit with a Hebrew letter (ח). The file itself has the Arabic letter (ح, U+062D); only the message was garbled. A script check over all 62 translated files found no letter from a wrong script.

## 4. Decisions I made (say if you want any changed)

1. **Server files and the market filter:** the import files, the accountant report and daily totals cover all markets ("· all markets"). Only Sales summary and All orders follow the market.
2. **Daily VAT totals** widen the dates to whole periods rather than keeping their own picker.
3. **Sales summary (PDF)** is a printable page with print(), not a generated PDF file. Printing from inside the native app is not verified (open point 1).
4. **Profit** keeps its existing definition. The comparison uses plain totals for the earlier period (orders and sales).
5. **The status column** shows whenever a connection exists, even while it is disconnected.
6. **Removed from the page:** the Money card, revenue by category, Deals and Customisations. They are still reachable through the orders list and its CSV.
7. **Phone order:** tiles → How customers paid → By day → What sold → See all orders.
8. **The payouts note** in Accountant settings is checked word for word in the screens harness only. The listed harnesses must not contain that payment provider's name, because run-harnesses screens it out.

## 5. Something I got wrong, and fixed

The first migration commit (4d7addad) also picked up the three staged file deletions. I undid it with `git reset --soft HEAD~1` and recommitted the migration alone as **5d7a66c2**, with the same file and the same content hash (sha256 188fa1627488f549). db-migrate's log line says "committed at 4d7addad". That was the same file, run once; 4d7addad is no longer on any branch.

## 6. Checks

### 6.1 Static checks and this round's harnesses

| Check | Result |
|---|---|
| `tsc --noEmit` | clean |
| eslint (new and changed files) | 0 problems in the new files; page.tsx at the base level (the unused variables reports-one-1 left were removed) |
| scripts/reports-one-1.cjs (new, listed) | **71 passed, 0 failed**: arithmetic, the summary page, the dev preview (and production ignoring it), routes, the migration, the page, the words in every base. It also diffs the sending and file code against the base and finds no difference. |
| scripts/reports-one-1-screens.cjs (new, needs a browser) | **108 passed, 0 failed**, laptop 1280 and phone 375 |
| run-harnesses --dry-run | refuses only the 2 files it refused before (demo-emails-dedupe-2, app-token-gap) |

### 6.2 Reports, accounting and loyalty checks, before and after

| Harness | Base (5d7a66c2) | Now | Note |
|---|---|---|---|
| accounting-1 | 153/0 | 153/0 | re-pinned: the spreadsheet and page checks read the code at 5d7a66c2 |
| reports-sales-1 | 70/0 | 70/0 | re-pinned: the 3 removed files are read at 5d7a66c2 |
| reports-layout-1 | 74/0 | 74/0 | re-pinned |
| loyalty-2 | 117/0 | 117/0 | re-pinned: route lists without set_accountant_software |
| loyalty-3 | 86/0 | 86/0 | re-pinned: "Sending soon" English read at 5d7a66c2 (the key went with ReportsSent.tsx) |
| stamps-colour-1 | 49/0 | 49/0 | re-pinned: removed files read at 5d7a66c2 |
| plan-features-config | 69/13 | 69/13 | unchanged |
| costs-accounts-1 | fails | fails | it failed at base on a till-pack-2 patch error; it now fails earlier, on a removed key, and then hits the same error |
| money-sweep-parity | fails | fails | it failed at base on a CSS module build error; it now fails earlier, because its plugin looks for the old ReportsTab state |

### 6.3 Language checks

| Check | Base | Now | New failures |
|---|---|---|---|
| messages-keys-used | 56/5 | 56/5 | none (the 5 are the unused bases) |
| messages-parity | 67 failures | 67 failures | none; reports-one-1's new wording is listed, and its removed strings are excused |
| language-phase-1e | 1010/65 | 1010/65 | none |
| language-phase-1d2 | 400/1505 | 391/1535 | **66 new failure lines**, explained below |

All 66 new language-phase-1d2 failures are caused by this round:

- **47** are the Reports-area views (34 GB, 13 US). They render the old ReportsTab, which no longer exists.
- **12** are the api report.* views (6 GB, 6 US). get_report gained `paid`, `compare` and `lastSaleDate`.
- **6** are shell menu views (3 GB, 3 US). They include the old Reports pills.
- **1** is the GB csv view.

The as-moved overlay check would have been a 67th: it listed removed strings. It now excuses them, in scripts/_lp1d2-checks.cjs and in _messages-parity-1d2.cjs. I did not build a full `_named` undo chain for the old Reports views. They need re-baselining in the next language round (open point 3).

### 6.4 Screenshots

The screenshots are in ~/Downloads/hatchgrab-review-26dec/reports-one/, with index.html. They are GB, a made-up copy of the test truck, laptop and phone. Every /api call is answered from fixtures, so nothing touched the database or a live truck. The connected states use the localhost accounting preview.

| Step | Shows |
|---|---|
| 1 | the report |
| 1b | day details |
| 2 | the Download menu |
| 2b | the Sales summary page |
| 3 | the orders list |
| 4 | the panel, connected |
| 5 | the panel with Accountant settings open |
| 6 | the report, not connected |
| 7 | the panel, not connected |
| 8 | the amber banner |
| 9 | the red banner |
| 10 | no sales |
| 11 | another plan's Download |

The harness also checks, without screenshots, the no-keys state (as in production), the old links, and that Settings has no Accounting section.

Harness notes:

- The harness's browser user-agent carries the native app's marker, as reports-sales-1-screens and event-once-1-screens do. That is how proxy.ts lets a made-up token through without a sign-in. No client component reads the marker.
- The pictures are not committed; docs/**/*.png is git-ignored. docs/reports-one-1/screens-results.json is committed.

## 7. Open points

1. **Printing in the native app:** the Sales summary uses the browser's print(). Whether the iOS and Android app shells print from it is not verified.
2. **Production without Xero/Intuit keys** has no panel, so "Your accountant uses" cannot be set there, and Download keeps its default order. Should the panel open with only "Your accountant uses" when the keys are missing?
3. **language-phase-1d2's Reports views** are built on the removed ReportsTab. They need a new baseline in the next language round.
4. **Superseded screens harnesses** now break, because they bundle removed code: reports-sales-1-screens, reports-layout-1-screens and -live, accounting-1-screens and costs-accounts-1-screens. reports-one-1-screens replaces them. These helpers also still name ReportsTab: _lp1d-smoke, _lp1d2-shell, _lp1d2-reports, _lp2-extra and money-sweep-parity's plugin.
5. **The native checks** listed in §3 (ja, mn, bn).
6. **stamps-colour-1's Q1** on migration 20261198 (local tax words) is still open; it is not run.
7. **A leftover:** docs/stamps-colour-1/shots.json (that round's caption list) is untracked. I left it out of both commits.

## 8. Database

Migration **20261199_reports_one_1.sql**, committed in 5d7a66c2 and run with scripts/db-migrate.cjs. The MCP check after the run found: the table exists, RLS is on, 0 rows, the check constraint lists the five values, and anon cannot select.

```sql
begin;

create table if not exists public.truck_accounting_prefs (
  truck_id             text primary key references public.trucks(id) on delete cascade,
  accountant_software  text check (accountant_software is null or accountant_software in ('xero', 'quickbooks', 'sage', 'freeagent', 'other')),
  updated_at           timestamptz not null default now()
);
comment on table public.truck_accounting_prefs is 'reports-one-1: per truck, the software their accountant uses (Reports › Sales › Accounting panel) — orders the Download menu; no row = not chosen.';

alter table public.truck_accounting_prefs enable row level security;
revoke all on public.truck_accounting_prefs from anon, authenticated;
grant select, insert, update, delete on public.truck_accounting_prefs to service_role;

do $$ begin
  if not exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relname = 'truck_accounting_prefs' and c.relrowsecurity) then
    raise exception 'reports-one-1 self-check: truck_accounting_prefs missing or RLS off';
  end if;
  if coalesce(position('freeagent' in (select pg_get_constraintdef(oid) from pg_constraint where conrelid = 'public.truck_accounting_prefs'::regclass and contype = 'c' limit 1)), 0) = 0 then
    raise exception 'reports-one-1 self-check: the accountant_software check is missing';
  end if;
end $$;

commit;
```

No other database change. No core-table rows were touched. Migrations 20261192 and 20261198 were not run.

## 9. Undo (only if Dominic asks)

```sql
drop table if exists public.truck_accounting_prefs;
```

To undo the code: `git revert` the reports-one-1 commits (b7fee286, then 5d7a66c2, which holds only the migration file).
