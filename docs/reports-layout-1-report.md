# reports-layout-1 — Reports sub-tabs, Forecasts and the accounting history

**26 December 2026 · branch `batch-2` · NOT deployed, NOT pushed, NOT merged.**

| Commit | What |
|---|---|
| `2c96cb43` | all the code, screens, translations and checks |
| (next commit) | this report |

**No database change.** Nothing was written to the shared database. Every check ran on fixtures or the test truck's made-up copies,
never a live trading truck.

**What changes for trucks once deployed:**
- **The dashboard's Orders tab** loses the "Next market" panel. It is back to exactly how it was before forecast-ui-1.
- **Manage › Reports** gains three pills: Sales & profit (the default), Forecasts and Accounting.
- **Pay as you go** sees Forecasts and the Accounting status card locked **only after** migrations 20261184 (`forecasting`) and 20261190
  (`accounting_connection`) are run after the deploy (§2, flag 2). Until then, no plan_features row means the feature is on.

---

## 1. Summary

### 1.1 The dashboard is for live service only

- **The "Next market" panel is removed** from the Orders tab at every width:
  - `app/(app)/dashboard/[token]/page.tsx` is **byte for byte** the page before forecast-ui-1 (`c2385518~1`), checked in
    `scripts/reports-layout-1.cjs` §1;
  - `components/dashboard/NextMarketPanel.tsx` is deleted.
- **What stays:** the forecasting back end (`lib/forecast/*`), the snapshots (`forecast_snapshots`) and the panel's logic. The logic now
  lives in Manage › Reports › Forecasts.
- **On screen** (`scripts/forecast-ui-1-screens.cjs`, re-pinned, real dashboard on the dev server, GB, 390 and 1280): no panel in any state
  (before a market, new pitch, staff, plan without forecasting, live), and the dashboard never asks for the outlook.
- **Against the screenshots saved before this work** (`docs/reports-layout-1/before/`):
  - live service: 371 px (390) and 703 px (1280) differ, in a few rows. That is the clock and "Updated" times; the layout is unchanged;
  - before a market: the whole panel is gone, and the Orders tab shows the same counters and "No orders yet today" as during service.

### 1.2 Manage › Reports: three pills

- **The pills:** "Sales & profit" (default) / "Forecasts" / "Accounting". They use the same pill bar (`SubTabBar`, `subtabBtn`) as
  Settings, Menu, Schedule and Social, on laptop and phone.
- **The URL:** `?section=forecasts` or `?section=accounting`. Sales & profit writes none, and a link straight to a pill opens it (checked on
  the real Manage page).
- **Sales & profit** is everything Reports had, unchanged, except the accounting download block, which moved to Accounting:
  - the two accountant CSVs stay where they are;
  - checked word for word: the page as accounting-1 left it, minus the block, equals the page now (screenshots
    `screens-1-sales-before-*` and `screens-2-sales-after-*`).

### 1.3 Forecasts (Pro and Unlimited)

**a. NEXT MARKET** — the dashboard panel's content and states, moved:
- **The heading:** the day and market (with the time), the weather, the history label, a public holiday and "First market here".
- **The numbers:** "{n} pre-orders so far" and "Expect {low}–{high} orders" with the "Based on…" line.
- **Prep:** the 5 busiest dishes, each with "n ordered", "ran out last time" and its range. Then "Full list ›": every dish (ordered, and
  expected when there is a forecast) in a dialog with **Print**, which opens a clean printable page.
- **The three states:**
  - **forecast**;
  - **new pitch** (no forecast yet): the brief's sentence, what's been ordered, and notes;
  - **prep only** (no forecast: staff, or a plan without forecasting): what's been ordered and notes.
- **Also kept from the panel:** notes from last time with "+ Add a note"; **Show details** (markets compared, recent forecasts against what
  happened, sell-outs, left out, weather); the MET Norway credit.

**b. NEXT 7 DAYS — FOR BUYING STOCK:**
- **One row per upcoming market:** the day (and time), the market, the expected orders as a range, and the three busiest dishes with their
  ranges.
- **Under it:** "This week: about {low}–{high} orders" (the forecast markets' ranges added up) and "⬇ Prep list for the week".
- **The prep list** is a CSV with Dish / Low / High: each dish's range summed across the week's forecast markets, busiest first. It has the
  BOM, CRLF line endings and formula-safe cells (`lib/accounts/csv`). Its totals are checked against the fixture, worked out separately.
- **A market with no forecast** shows "No forecast yet — we need a few markets here first." in its row, and is left out of the totals.

**c. HOW CLOSE WERE WE? — LAST MARKETS:**
- **The rows:** day, market, expected range, actual, and a tag: "In range" / "Busier" / "Quieter". Both ends of the range count as in range.
- **The note under it:** "Markets that closed early or stopped orders are left out automatically. Based only on orders taken in HatchGrab."
- **The source** is new: `get_forecast_review` (`lib/forecast/review.ts`). It reads `forecast_snapshots` with their actuals filled in, the
  latest 10 markets, and leaves out any market the model itself counts as closed early or orders stopped (`unusualReason`).

**d. Pay as you go:**
- "Available on Pro and Unlimited" appears in place of the forecast parts: a card at the top, plus the 7-day and accuracy sections.
- The Next market card stays in its prep-only state (§2, flag 3).

### 1.4 Accounting

**The status card:**
- **Connected:** "✓ Sending to {program} · {organisation}", the "As drafts" tag when drafts are on, "Each morning, yesterday's sales go over
  as one daily summary.", **Send now** (switched off while the connection is paused) and **Settings ›**. Settings › opens Settings and
  scrolls to Accounting.
- **Not connected (Pro / Unlimited):** "Connect Xero or QuickBooks to send your sales automatically." and Settings ›.
- **Pay as you go:** the locked line.
- **Connections switched off** (no environment variables): no status card. The days and the download block still show.

**DAILY SUMMARIES:**
- **Range:** the last 14 days by default, ending at the last day that can be complete. The range picker allows up to 93 days.
- **Each row:** day, markets, total ("+ refund −£x" under it for a credit note that day, "+ £x" for an extra invoice), status and
  references.
- **The statuses:** "Sent", "Sent as draft", "Couldn't send — retrying", "Paused — pick an account again", "Nothing to send", "Not trading"
  and the new **"Waiting — close {event} to finish this day"** (accounting-1 open item 9), for a day an open event is holding.
- **Details** opens that day's audit report: the "For your accountant" file's row for that day, shown on screen. **⬇ Download** fetches that
  file for the one day.
- **Read-only:** looking at the list writes nothing (`lib/accounting/history.ts`). It runs the real `closeDays` over a store whose
  `closeDay` writes nothing, so a day not yet closed shows exactly what a download would freeze. This is checked against a real close.

**The download block** (moved from Sales & profit, unchanged): Xero, QuickBooks, Sage and For your accountant, with its date picker, the help
lines and "No sales in these dates.". From its new place it sends the same four requests and saves the same file names and bytes as it did
on Sales & profit before (checked by downloading from both pages).

### 1.5 Settings › Accounting

- **Kept:** the connection, "where each part goes", the drafts switch, "Last sent", and Send now (§2, flag 4).
- **New:** **"See what's been sent ›"** opens Reports › Accounting.
- **New:** **"{day} is waiting for {event} to be closed."** shows when an open event is holding a day (the oldest one).
- **Fixed while testing:**
  - The Accounting section appears only after its own read, so the page's one-time jump to `#accounting` could run before the section was
    there. It now asks again once the section has mounted.
  - "See what's been sent ›" drops the `#accounting` that Settings › left, so a later visit to Settings opens at the top.

---

## 2. Flags — read these first

1. **"No forecast yet" is rarer than "new pitch".**
   - A brand-new pitch, on a truck that has at least 3 past markets somewhere, still gets an **"Early estimate"**: model 2 falls back to the
     truck's markets in general (level `all`). This was already forecast-ui-1's behaviour.
   - "No forecast yet — we need a few markets here first." appears only when the model has fewer than 3 comparable markets at **any**
     level. In practice that means a truck's first markets.
   - Both cases are checked: the new pitch gets level `all`; a truck with 2 past markets gets "No forecast yet" on every market.
2. **Pay as you go is locked only after the two migrations.** Until 20261184 (forecasting) and 20261190 (accounting connection) are run
   after the deploy, a Pay as you go truck sees Forecasts and the Accounting status card unlocked. No plan_features row means on (lib/features).
3. **Pay as you go still sees the Next market card in its prep-only state:** what's been ordered, the weather and notes. Every plan had
   this on the dashboard before. The forecast parts show "Available on Pro and Unlimited". If you want Pay as you go to see only the locked
   line, it is a one-line change.
4. **Send now stays in Settings › Accounting as well.** The brief's "Settings keeps…" list doesn't mention it, and removing it wasn't asked
   for. It is now in both places.
5. **The new-pitch sentence.**
   - The panel said "No forecast yet" and then "We need a few markets here first. Your forecast starts after your third market at this
     pitch."
   - The card now uses the brief's single sentence, so the "third market" explanation is gone.
   - The two old keys stay in the message files, unused (forecast-ui-1's check now expects that).
6. **`forecast_accuracy` is not shown as a figure.**
   - The accuracy list is built from `forecast_snapshots` with their actuals (`readSnapshots`, the same data that fills
     `forecast_accuracy`), tagged per market.
   - No overall accuracy number is shown, because the brief gave no wording for one.
7. **A day with no status yet shows no status text.** This is a day that is complete and worked out but not yet closed or sent: for
   example, yesterday before the morning run, or a pending document. The brief's list has no word for it. Its total and markets show;
   the status cell is blank.
8. **Details › ⬇ Download closes the day, like every accounting-1 download.** If the day is complete and not yet closed, downloading its
   accountant file freezes it (`accountingFile` → `closeDays`). Looking at the list or opening Details never closes anything.
9. **"Nothing to send"** (a market with no orders) shows £0.00 and a Details button. "Not trading" shows neither.
10. **Words beyond the brief.** All of them are translated:
    - the pill bar's label "Report pages";
    - "No markets in the next 7 days.";
    - the column headings (Day, Market, Expected, Actual, Result, Dish, Ordered, Markets, Total, Status, Reference);
    - "Print", "Close", "{low}–{high} orders", the CSV headings "Low" / "High";
    - "⬇ Download" and "Couldn’t load this. Try again later.".
11. **The phone layouts were changed after looking at the screenshots:**
    - the accuracy table broke market names mid-word at 390 px ("Marke t Squar e"), so on the phone it is now a two-line list;
    - the week's dish ranges could split ("24–" / "35") and are now kept whole.
    - The screens harness now checks that no word is broken over two lines, on every screen.
12. **Step 3e needed no model change** (§3).

---

## 3. Step 3e — can the model forecast every market in the next 7 days?

**Yes, without a model change.**
- `marketOutlook` (`lib/forecast/outlook.ts`) already takes `{ days }` (1–31) and returns every upcoming market in that window.
- Each market is forecast **on its own** with model 2 (`forecastMarket2`). Its history is measured at that market's own lead time (how
  far ahead of it we are now), so a market six days out is compared with what was known six days before past markets, not one day before.
- The Forecasts tab asks for `get_market_outlook { days: 7 }`. The first market that hasn't started is the Next market; all of them are the
  7-day rows.
- `scripts/reports-layout-1.cjs` §2 proves it over a fixture truck. Four markets in the next 7 days each get their own forecast at their
  own lead time, the new pitch included (level `all`, 0 markets at that place). A truck with only 2 past markets gets "not enough history"
  on every market.

---

## 4. Database

**No change.** No migration was written or run, and no row was changed. The new reads are:
- `get_forecast_review`: `forecast_snapshots` plus the truck's past markets;
- `get_accounting_history`: `truck_events`, `orders`, `order_payments`, `accounting_days`, `accounting_documents` and
  `accounting_connections`, read-only.

---

## 5. Checks — results

| Check | Result |
|---|---|
| `scripts/reports-layout-1.cjs` (new) | **73 passed, 0 failed** — dashboard byte-identical to `c2385518~1`, step 3e, the week rows / total / CSV totals, the review (tags, closed early / orders stopped left out), the day statuses (pure), the history over an in-memory database (read-only, default range, waiting, sent, nothing, not trading, equals a real close), the route, the Manage page, the import files unchanged against 6774c813, translations and the regional overrides |
| `scripts/reports-layout-1-screens.cjs` (new; bundled, no dev server; GB; 390 and 1280) | **228 passed, 0 failed** — the pills; Sales & profit before vs after; Forecasts in all three states, Show details, + Add a note, Full list and Print, the 7 days, the CSV download and its totals, accuracy, too little history, no markets, Pay as you go; Accounting connected (drafts on and off), paused, not connected, Pay as you go, connections off, every status including Waiting, a refund and an extra invoice, Details and its download, Send now, Settings ›, the range picker, the moved block (same requests, same file names and bytes as before), no sales; Settings › Accounting with the link and the waiting line. Each screen: nothing sticks out, no word broken, no sideways scroll, no page error |
| `scripts/reports-layout-1-live.cjs` (new; the real Manage page on the dev server, fixtures) | **14 passed, 0 failed** — `?tab=reports` opens Sales & profit, the Forecasts pill writes `?section=forecasts`, a link to `?section=accounting` opens Accounting, **Settings › lands on Settings › Accounting** (the section just below the bar, its tab lit), the waiting line, "See what's been sent ›" comes back to Reports › Accounting |
| `scripts/forecast-ui-1-screens.cjs` (re-pinned; real dashboard on the dev server) | **60 passed, 0 failed** — no panel in any state; the outlook is never asked |
| `scripts/forecast-ui-1.cjs` (re-pinned: the content now lives in ReportsForecasts) | 62 passed, 0 failed |
| `scripts/forecast-2.cjs` / `forecast-3.cjs` (re-pinned: ReportsForecasts is an agreed screen for the outlook) | 38 / 0 · 59 / 0 |
| `scripts/accounting-1.cjs` / `accounting-1-screens.cjs` (read the page and route as accounting-1 left them through `_named-reports-layout-1`) | 153 / 0 · 108 / 0 |
| Named undo chains | `_named-reports-layout-1` gives 6774c813's text for its 4 files and is idempotent; `_named-accounting-1` still gives 07c2085b for its 7 |
| `tsc --noEmit` | clean |
| eslint | new files clean; the Manage page and route have exactly the base's counts (234 / 93 and 26 / 7, all older) |
| `node scripts/split-messages.cjs --check` | ✓ 136 namespaces |

**The wider re-run.** 83 listed harnesses read the dashboard, the Manage page or Reports, plus messages-parity, messages-keys-used and the
till packs. They were run on this branch and on the base commit 6774c813 (a clean worktree):
- **branch:** 52 failed. **base:** 51 failed, the same harnesses.
- **The only new failure was `till-pack-4` I7.** It counts uncommitted screen files as its own. After the commit it passes (56 / 0).
- **Every other failure is older and unchanged.** Among them: messages-parity, messages-split, costs-accounts-1 (its "Cost set for…"
  wording and its 27-paths check against 8b32036f), language-phase-1d2, the country-parity sweeps, pricing-pages, legal-languages-1, the
  US and France checks and till-pack-2 / 5-6. None of them is about this work.
- **costs-accounts-1-screens** was not re-run separately. Sales & profit's words and layout are checked by reports-layout-1-screens
  against accounting-1's page.

**Harness outputs restored before committing:** `docs/forecast-3/outlook-example.json`, `docs/delivery-1/card-dashboard.html` and
`scripts/fixtures/language-phase-1d2-us-changed.txt`. Images stay out of git (`docs/**/*.png`).

**Screenshots** (git-ignored, on disk):
- `docs/reports-layout-1/screens-<step>-<390|1280>.png` (16 steps) and `live-<step>-<width>.png`;
- `docs/forecast-ui-1/screens-<state>-<width>.png` (the dashboard now);
- `docs/reports-layout-1/before/` (the dashboard before).

**Memory limits:**
- `caffeinate` ran for the whole session and was stopped at the end.
- One headless browser at a time, nothing in parallel, no production build.
- No dev server was running, so I started one for the two dev-server harnesses and stopped it afterwards. Nothing is left running.

**A slip, reported:** while checking the runner's options I ran `node scripts/run-harnesses.cjs --help`. It has no help flag and began the
full listed run. I stopped it within a minute. It runs only the committed, screened list (no database, no network), and nothing it touched
was left changed.

---

## 6. Translations

- **54 new strings** in `messages/en-GB.json` (the brief's exact English), and in all **54 used bases**. fil-PH, hi-IN, ta-LK, ur-PK and
  vi-VN were skipped as asked. The list is in `docs/reports-layout-1/strings-en.json`.
- **Words reused from each language's own file, not translated again:**
  - "Available on Pro and Unlimited", "Prep", "Close" and "Accounting";
  - the "Settings" word;
  - the dashboard's "No forecast yet" opening of the new-pitch sentence.
- **Kept in every language:** the `−` (U+2212) before `{amount}`, and every placeholder. Plurals follow each file's existing plural forms.
- **Regional overrides** (only where they differ from es-ES):
  - **es-AR / es-UY / es-PY** (voseo): "Conectá Xero o QuickBooks…", "volvé a elegir una cuenta", "terminá {event}…", "Intentalo", and "No
    se pudo enviar".
  - **es-MX:** "Ventas y ganancia", "Platillo", "para comprar insumos", "Inténtalo", and "No se pudo enviar".
- **Changed by me:** ro-RO's week total became "Comenzi săptămâna aceasta: aproximativ {low}–{high}", to avoid "de" with numbers of 20 or
  more.

**Translator notes worth a native-speaker check:**

- am-ET: Busier/Quieter "ከተጠበቀው በላይ/በታች" (above/below expected); {event} beside "ዝግጅት" (no suffix).
- ar-AE: Not trading "ليس يوم عمل"; order counts worded to avoid noun agreement.
- az-AZ: Busier/Quieter "Daha çox/az sifariş"; Low/High "Minimum/Maksimum".
- bg-BG: Settings waiting line "{day} чака затварянето на {event}." (no gender).
- bn-BD: Not trading "বিক্রির দিন নয়"; Latin digits.
- bs-BA: "pijaca" for market (as app); Print "Štampaj" (alt "Ispiši").
- ca-AD: Busier/Quieter "Més moviment/Més tranquil"; plural one/many/other as app.
- cs-CZ: Not trading "Neprodávalo se"; "akce {event}".
- da-DK: In range "Som forventet".
- de-DE: Busier "Mehr los" (casual); Not trading "Kein Verkaufstag".
- el-GR: Not trading "Δεν λειτούργησε"; Reference "Αρ. αναφοράς".
- es-ES: "para hacer la compra"; Ordered "Pedidos".
- et-EE: "Tihedam"/"Vaiksem"; "Ei kauplenud".
- fi-FI: In range "Haarukassa"; "Ei myyntipäivä".
- fr-FR: accuracy title reworded "Nos prévisions étaient-elles justes ? — derniers marchés".
- he-IL: one/two/other; Reference "אסמכתה".
- hr-HR: Not trading "Neradni dan".
- hu-HU: {event}/{day} strings built around the placeholder — native check.
- hy-AM: Low/High CSV headings abbreviated "Նվազ."/"Առավ."; Not trading "Չի աշխատել".
- id-ID: pre-order kept as loanword (as existing strings); Expected = "Perkiraan" (same word as the Forecasts pill).
- is-IS: "Sending to" = "Sendum í" (we-form); Busier/Quieter "Annasamara"/"Rólegra".
- it-IT: In range/Busier/Quieter "In linea"/"Più movimentato"/"Più tranquillo"; Settings waiting line restructured "{day}: in attesa della chiusura di {event}." (no gender).
- ja-JP: market = 出店 (as dashboard.nextMarket); Busier/Quieter 予想より多い/予想より少ない — long for tags.
- ka-GE: accNote compound "შეკვეთებშეწყვეტილი" — native check.
- kk-KZ: Busier/Quieter "Қарбаласырақ"/"Тынышырақ"; "Ordered" heading long.
- km-KH: Low/High អប្បបរមា/អតិបរមា (min/max); Western digits.
- ko-KR: forecasts 해요 (as dashboard.nextMarket), accounting 합니다 (as manageSettings.accounting); pre-order 미리 주문.
- lo-LA: Busier/Quieter "ຄຶກຄື້ນກວ່າ"/"ງຽບກວ່າ"; Waiting ends "ມື້ດັ່ງກ່າວ" (that day).
- lt-LT: Low/High "Min."/"Maks."; "Judriau"/"Ramiau"; plural one/few/many/other.
- lv-LV: plural zero/one/other; Low/High "Min."/"Maks.".
- mk-MK: pre-order "нарачка однапред"; Not trading "Без работа".
- mn-MN: both plural forms identical (as marketOrders); "Илүү завгүй"/"Илүү нам гүм".
- ms-MY: pre-order "prapesanan"; "hari tersebut".
- nb-NO: close an event "avslutt"; In range "Innenfor" — confirm.
- ne-NP: Settings waiting line rephrased "{day} का लागि {event} बन्द हुन बाँकी छ।".
- nl-NL: Not trading "Geen verkoopdag"; Sending to "Wordt verstuurd naar".
- pl-PL: Not trading "Nieczynne"; pre-orders "zamówienia z wyprzedzeniem"; Low/High "Min."/"Maks.".
- pt-BR: "Não abriu"; "Mais movimento"/"Menos movimento"; In range "Dentro do previsto".
- pt-PT: "Não abriu"; Expected "Previstos".
- ro-RO: rangeOrders "Comenzi: {low}–{high}"; weekTotal changed by Claude to "Comenzi săptămâna aceasta: aproximativ {low}–{high}" (avoids "de" with numbers ≥ 20).
- ru-KZ: Not trading "Выходной"; "Заказов: {low}–{high}"; event name in «».
- si-LK: plural forms identical; Not trading long.
- sk-SK: pill label "Sekcie štatistík" (Reports = Štatistiky); "Zatvorené"; plural many/other.
- sl-SI: account "konto"; "Zaprto"; plural one/two/few/other.
- sq-AL: Expected "Pritet"; "Pa aktivitet"; draft as loanword.
- sr-RS: Not trading "Neradni dan"; "preko aplikacije HatchGrab" (brand not declined).
- sv-SE: "Stängt"; "Livligare"/"Lugnare".
- sw-TZ: Expected/Ordered "Zinazotarajiwa"/"Zilizoagizwa" — long; "Shughuli zaidi/kidogo".
- th-TH: In range "ตามคาด"; "?" dropped from accTitle.
- tr-TR: placeholders followed by a noun ("{event} etkinliğini", "{program} hesabına").
- uk-UA: "Замовлень: {low}–{high}"; Low/High "Мін."/"Макс.".
- uz-UZ: "{event} tadbirini yoping"; "Gavjumroq"/"Sokinroq".
- zh-HK: Cantonese wording as the existing file (已落單, 收檔, 較淡); As drafts 草稿形式.
- zh-TW: Quieter 較冷清; week title 未來 7 天 — 備貨參考.

---

## 7. Files

**New:**
- `components/manage/reports/ReportsForecasts.tsx`: Next market, the next 7 days, how close were we.
- `components/manage/reports/ReportsAccounting.tsx`: the status card, Daily summaries and Details, and the moved download block.
- `lib/forecast/week.ts`: the week's rows, total and prep list CSV (pure, client-safe).
- `lib/forecast/review.ts`: the last markets against their forecasts.
- `lib/accounting/history.ts`: each day's status, read-only; and the waiting day.
- `scripts/reports-layout-1.cjs`, `scripts/reports-layout-1-screens.cjs`, `scripts/reports-layout-1-live.cjs` (registered in
  `scripts/harnesses.json`).
- `scripts/_named-reports-layout-1.cjs` with `scripts/fixtures/reports-layout-1-edits.json`: the named undo link, chained first by
  `_named-accounting-1`.
- `docs/reports-layout-1/`:
  - `strings-en.json`;
  - `history-example.json` (the real Daily summaries answer, which the screens draw);
  - `screens-results.json` and `live-results.json`;
  - the screenshots (git-ignored).

**Changed:**
- `app/(app)/dashboard/[token]/page.tsx`: the panel removed; byte for byte as before forecast-ui-1.
- `app/(app)/manage/[token]/page.tsx`:
  - Reports' pill bar and `?section=`, and `ReportsArea`;
  - the download block taken out of Sales & profit;
  - Settings' link to Reports › Accounting;
  - the `#hash` jump retry, and the hash dropped on the way back.
- `app/api/manage/route.ts`:
  - `get_forecast_review` (forecasting) and `get_accounting_history` (every plan; the connection follows its plan flag), both refused to
    staff;
  - the waiting day on `get_accounting_settings`.
- `components/manage/AccountingSettings.tsx`: "See what's been sent ›" and the waiting line.
- `messages/*.json` and `messages/ns/*`: the 54 strings, the 54 bases, and the es-AR/UY/PY and es-MX overrides.
- Re-pinned harnesses: `forecast-ui-1(.cjs, -screens.cjs)`, `forecast-2`, `forecast-3`, `accounting-1(.cjs, -screens.cjs)` and
  `_named-accounting-1`.

**Removed:** `components/dashboard/NextMarketPanel.tsx`.

---

## 8. Open items

1. **After the deploy:** run 20261184 and 20261190 (already pending from forecast-ui-1 and accounting-1). Until then, Pay as you go is not
   locked (flag 2).
2. **Flag 3:** should Pay as you go see the prep-only Next market card, or only the locked line?
3. **Flag 4:** keep Send now in Settings as well, or only on Reports › Accounting?
4. **Flag 7:** a word for a day that is worked out but not yet sent, for example "Not sent yet"? It is blank now.
5. **Translator notes (§6):** a native-speaker check where marked, especially hu-HU and ka-GE, and the long Busier/Quieter tags in ja-JP and
   kk-KZ.
6. **The Manage page's other late sections** (Delivery, Loyalty) can have the same one-time `#hash` problem the Accounting jump had. Nothing
   links to them by hash today, so they were left alone.

---

## Undo (only if Dominic asks)

- **Code:** `git revert 2c96cb43` (and the report commit after it). That puts back the panel on the dashboard, Reports without pills (the
  download block on Sales & profit) and Settings › Accounting as accounting-1 left it. It also removes the new files and the strings.
- **Database:** nothing to undo. No migration was run and no row was changed.
- **Named chain:** older harnesses that compare files byte for byte already take this round back through `_named-reports-layout-1`. After
  a revert, remove its `require` from `_named-accounting-1`'s `undoCode` (the revert does this, since both changed in the same commit).
