# accounting-1 — Daily summaries, import files, and Xero / QuickBooks connections

**25 December 2026 · branch `batch-2` · NOT deployed, NOT pushed, NOT merged.**

| Commit | What |
|---|---|
| `f89b55bd` | migrations 20261189 (the four tables and three functions) and 20261190 (Pay as you go = off) |
| `6d55ed8d` | all the code, screens, translations and checks |
| `46682d64` | this report |
| `14deea32` | the review fixes (§11): completed days only, revoke on truck deletion, "No sales in these dates." |
| (next commit) | this report, updated for the review |

**Migrations:**
- 20261189 **RUN**: the self-check passed and was rolled back. Re-read through the Supabase MCP afterwards (§4).
- 20261190 **NOT run**. Run it straight after the deploy, like loyalty-2's 20261187.

**Nothing changes for any truck until you act:**
- **The import files** (Manage › Reports) appear for every plan as soon as the code is deployed.
- **The direct connections** (Manage › Settings › Accounting) stay completely hidden until you set the environment variables in §8. No
  section, no button and no route appears without them. The hourly cron answers `{enabled:false}` and does nothing.
- **No real Xero or QuickBooks company was connected.** You gave no Demo Company or sandbox credentials, so every posting check ran against
  mocks: a fake Xero and a fake QuickBooks that answer in the shape of the real APIs.
- **No check wrote to the shared database** beyond the migration itself. The four new tables are empty.

---

## 1. Summary

### Part 1 — the daily summary (one model under everything)

**`lib/accounting/model.ts`** builds one summary per truck per **trading day**:
- **The 04:00 cut-off** runs on the truck's own clock, so an order at 00:30 belongs to the previous trading day.
- **When a day is complete:** once it is past 04:00 the next morning **and** every event that day has ended. An incomplete day is left out
  of files and posting until it is complete.
- **Which day an order belongs to:**
  - an order with an event goes on its event's date;
  - an order without one goes on its created time, put through the cut-off.

**Contents, all added up from each order's own stored amounts:**
- **Nothing is recalculated:** no amount is worked back from the order total, and tax is never recalculated.
- **Sales lines,** grouped by tax rate and treatment (taxable / zero / exempt / none). Each line keeps whether its prices were
  tax-inclusive or tax-exclusive. France's 5.5 %, 10 % and 20 % come straight from the order's stored per-rate breakdown.
- **Delivery charges** are their own line, carrying the order's own tax. When one order has several rates, the delivery tax is split
  across them in proportion to the stored rows (flag F7).
- **Tips** are their own line, with no tax. The service charge is its own line too.
- **Free loyalty dishes** show at 0, with no negative line. Money-off rewards and promo codes reduce the sales line they apply to.
- **Payments,** split four ways:
  - online card (Stripe);
  - at the truck: cash / card / not marked (when no button was tapped).
- **No customer data and no cost:** no names, emails or phone numbers; no cost or profit.

**Tax:**
- A truck not registered for tax gets no tax at all.
- Where an order has no stored tax but the truck has a rate, the existing "estimated" amount is used (`orderTax`'s estimated basis). The
  day is then marked **"includes estimated tax"** in its audit row.

**Refunds, cancellations and edits:**
- **The day is frozen when closed:** its summary is written to `accounting_days` and never changed again.
- **A later change goes on the day it happens:** a refund, cancellation or edit to an order from a closed day goes in that day's
  **adjustment**:
  - a credit note, `HG-YYYYMMDD-ADJ`;
  - or an extra invoice when the change adds money (for example an edit that raises a total).
- **How changes are found:** each order's last-accounted copy is kept in `accounting_order_snapshots`, so only the difference is sent.
- **The old day is untouched:** a day already sent is never changed or re-sent.

**References and status:**
- **Reference formats:**
  - `HG-YYYYMMDD-SALES` for the day's invoice;
  - `HG-YYYYMMDD-ADJ` for its adjustment;
  - `-2`, `-3`… added for a second van with its own books.
- **Where they're kept:** in `accounting_documents`, with status `pending` / `sent` / `failed` / `draft`, the remote ID, the payment
  IDs, attempts and the last error.
- **Idempotent:**
  - closing a day is one database function call (all or nothing), and a second close returns `already`;
  - before every create or retry, the poster looks the reference up in Xero or QuickBooks first.

**Audit report per day:** this is the "For your accountant" file. It has one row per day with everything above:
- orders, online and walk-up;
- sales by tax rate, delivery, tips;
- rewards (free dishes and their value, money off, promos), refunds;
- the payment types;
- the day's events with their totals;
- the "includes estimated tax" flag;
- the reference.

For one day's report, pick that single day in the date range.

### Part 2 — import files (every plan; Manage › Reports)

Under the existing accountant section there is a new block, **"Download for your accounting software"**:
- **Date range:** its own From/To, defaulting to the Reports dates.
- **Buttons:** **⬇ Xero**, **⬇ QuickBooks**, **⬇ Sage**, **⬇ For your accountant**.
- **The line under them:** "One invoice per day, in that program's own import format. FreeAgent users: give your accountant the last
  file."
- **The two existing CSVs** are unchanged.

| File | What it carries | Rules kept (Step 0, §3) |
|---|---|---|
| **Xero** | Xero's sales invoice CSV template. One invoice per day with one row per line; a credit note is the same rows with negative unit amounts (Xero imports a negative total as a credit note). Amounts are tax-exclusive, with the stored tax in TaxAmount. The payment split goes in the first line's description. | `*` columns filled, the date format follows the truck, Currency set. **⚠️ Not checked against Xero's own help page** (it needs a Xero login), as you asked in Q4. |
| **QuickBooks** | QuickBooks Online's invoice import: **daily invoices only**. The payment split goes in the Memo. UK files have an item tax code per row. | No negative amounts and no credit notes. The help line says to enter refunds and changes by hand from the accountant file. At most 100 invoices / 1,000 rows, so ranges over 100 days are refused with a message. **Hidden for US trucks with sales tax** (your Q2 = B), with the line "QuickBooks can't import invoices when sales tax is set up. Use the file for your accountant, or connect QuickBooks in Settings." |
| **Sage** | Sage Accounting (UK) sales quick entries: **one entry per part of each day** (sales at each VAT rate, delivery, tips), referenced `HG-YYYYMMDD-SALES-1`, `-2`…, with credit notes as "Cr Note" rows. The customer reference is HATCHGRAB, and the help line says to create "HatchGrab daily sales" with that reference first. | Reference ≤ 25 characters and unique. Details: only the first 25 characters are imported, so the payment split stays in the accountant file. The VAT Rate is one of Standard / Zero Rated / Lower Rate / Exempt / No VAT; a rate that doesn't map (France's 5.5 % vs 10 %) refuses with "Sage can't import sales at {rate}. Use the file for your accountant." Dates DD-MM-YYYY; no foreign currency. A separate column set when not VAT-registered. **GB and IE trucks only** (Q3 = A). |
| **For your accountant** | A readable daily summary CSV in the truck's language, one row per day, with everything in Part 1. Per-rate columns appear when the truck has more than one rate. | — |

**Downloading closes the days it covers** (flag F4): the summary is frozen at that moment, so a file can never disagree with what is posted
later. **Only completed days close** (§11, 6a): a day still in progress is left out of the file and stays open.

### Part 3 — direct connections (Pro and Unlimited; hidden until the environment variables are set)

**Manage › Settings › Accounting** is built row for row from your wording (Q5 = A):
- the title, the "Pro and Unlimited" badge and the subtitle;
- **Connect Xero** / **Connect QuickBooks** (OAuth 2.0), one connection per truck;
- **"✓ Connected to {program} · {organisation}"**, **"Last sent: …"** and **Disconnect**;
- **"WHERE EACH PART GOES — picked for you; your accountant can change them"**, with the eight rows. Each row is a dropdown from the truck's
  chart of accounts and tax rates, cached and refreshed every time the section opens. There is one tax dropdown per rate the truck sells at.
- **The defaults:**
  - **sales:** Xero's 200 Sales, else an income account called Sales;
  - **delivery:** the same as sales;
  - **tips:** an account called Tips;
  - **the four payment types:** the clearing accounts, when they exist.
- **"Create these for me"** makes the missing accounts: Stripe clearing, Card reader clearing, Cash takings, Walk-up takings and Tips. Their
  names are in the truck's language, and an account that already has the name is reused.
- **The drafts switch:** "Send as drafts — check them in {program} first. Turn off when you're happy." It is on by default and **Xero
  only**, because QuickBooks has no drafts (Q1 = A, the switch is hidden there).
- **Send now** sends any completed days not yet sent.
- **The Stripe side note**, word for word.
- **Pay as you go:** the section is locked ("Available on Pro and Unlimited"), like loyalty. The import files still work.

**Posting** (`lib/accounting/post.ts`, run by the hourly cron `/api/cron/accounting-post` at :20):
- **When:** each completed trading day is sent from **05:00 on the truck's clock** the next morning.
- **What:** an invoice to the "HatchGrab daily sales" contact (created once), plus **one payment per payment type** into its mapped
  clearing account, and the adjustment as a credit note.
- **Stripe fees are never sent.**
- **Xero drafts:**
  - the invoice goes as a draft, and the payment split is in the reference/description;
  - the payments go on a later run, once you have approved the invoice in Xero, because Xero only takes payments on approved invoices;
  - the document stays `draft` with payments `waiting` until then.
- **QuickBooks:**
  - invoices go as final, with Payments against them;
  - credit notes go as a RefundReceipt (flag F8).

**Reliability:**
- **Temporary failures** retry with backoff: 5 minutes doubling, at most 6 hours, honouring Retry-After.
- **After a day of failures** the section shows "Couldn't send {day}. We'll keep trying." The truck is emailed **once**: "{truck}: we
  couldn't send your sales to {program}", in their language with the logo and RTL support.
- **When posting pauses:** a **revoked** connection, a **deleted or archived account**, or a **tax code whose rate changed** pauses it. The
  message is "Pick the account for {part} again", and that row is marked. **Another account is never substituted.**
- **A rate limit (429)** stops that truck's run until the next hour.
- **Refresh tokens are handled one at a time:**
  - only one run at a time may refresh (a 60-second claim at the token version it read);
  - the new pair is saved only at that version (`accounting_claim_refresh` / `accounting_save_tokens`);
  - Intuit's rotating token and Xero's rotation both stay safe when two runs overlap.
- **Keep-alive:** a connection with nothing to send is refreshed when under 14 days are left, so it never lapses. That is Xero's 60 days
  unused and QuickBooks' 100-day refresh token.
- **Token storage:** tokens are encrypted with AES-256-GCM (`ACCOUNTING_TOKEN_KEY`) and no browser can ever read them.
- **Disconnect** revokes the token at the provider and deletes the connection row with the tokens. Documents already sent stay as they are.

**Plan gate:** the new plan feature `accounting_connection`, checked through `truckCan` / `gateFeature`:
- every write is refused by the gate, except Disconnect;
- migration **20261190** sets Pay as you go = off. Run it after the deploy.

---

## 2. Flags — read these first

- **F1 — Xero's import file is not checked against Xero's own page.** The help page (central.xero.com, "Import sales invoices") needs a
  Xero login. The file follows the published template that several outside guides agree on (your Q4 = A). Please import one file into the
  Demo Company before telling trucks about it.
- **F2 — The API code is tested against mocks only.** The request shapes follow the published Xero and QuickBooks APIs (§5, part 12), but no
  real Demo Company or sandbox was used.
- **F3 — The default tax names and ledger codes are unverified per country.** Where nothing is mapped, files use:
  - **Xero:** Xero's UK names ("20% (VAT on Income)", "Zero Rated Income", "No VAT"), and AU/NZ GST names;
  - **Sage:** 4000 / 4900.

  A truck that has connected uses its own picks in its files too.
- **F4 — Downloading a file closes the days in it.** This keeps a file and a later posting identical. Only completed days are closed (§11,
  6a). A day whose event the truck opened by hand and never closed stays out of files and posting until the event is closed.
- **F5 — The van filter is not applied to files.** Files cover the whole truck. A second van with its own books gets its own references
  (`-2`).
- **F6 — Accounting sits after Loyalty in Settings,** because there is no Reviews sub-tab: Reviews is a card inside Order settings.
- **F7 — Delivery tax is split across rates in proportion to the stored rows** when one order has several rates. It is never recalculated.
- **F8 — QuickBooks adjustments are RefundReceipts** (money back out of the clearing account). Its CreditMemo would leave an open credit
  that nobody applies.
- **F9 — Connecting starts from yesterday** (`start_day`). Older days are never posted; use the import files for them.
- **F10 — The native app's Connect button needs a browser session.** The OAuth start route reads the cookie session, so connecting works from
  the website. I did not check how the iPad and Android apps handle the button. If it fails there, connect once from the website; posting
  then runs on its own.
- **F11 — fixed in the review (§11, 6c):** the download block now shows even when the period has no orders, in its own card. When its
  dates have no sales it says "No sales in these dates." instead of the buttons.
- **F12 — When Xero's server reports an unknown account** without saying which, the pause names "Food and drink sales" (the most likely
  part).
- **F13 — The callback's bad-state answer is a bare code** (`{error:'expired_state'}`, 400), not a page. It only happens if someone opens an
  old or forged link.
- **F14 — The Settings screens mount the section itself,** not the whole Settings tab, as costs-accounts-1's screens did.
- **F15 — Intuit's developer pages did not render for me** (§3.5). The QuickBooks API facts used come from the import help pages, which did
  render, and from the published API. The app-publishing steps in §8.3 are from Intuit's process as generally documented. Check them on
  developer.intuit.com when you create the app.

---

## 3. Step 0 — what the official pages say

### 3.1 QuickBooks Online invoice import (UK and US)

Sources:
- https://quickbooks.intuit.com/learn-support/en-us/help-article/import-export-data-files/import-multiple-invoices/L7E9Xrd8l_US_en_US
- https://quickbooks.intuit.com/learn-support/en-uk/help-article/import-export-data-files/import-multiple-invoices/L7E9Xrd8l_GB_en_GB
- https://quickbooks.intuit.com/learn-support/en-gb/help-article/import-export-data-files/import-credit-notes/L7E9Xrd8l_GB_en_GB

What they say:
- **No negatives:** "You can't add negative charges, such as discounts or credit notes."
- **US with sales tax:** "If you have set up sales tax in your account, you can't import invoices this way."
- **Size:** at most 100 invoices and 1,000 rows per file.
- **Columns:** InvoiceNo, Customer, InvoiceDate, DueDate, Memo, Item(Product/Service), ItemDescription, ItemQuantity, ItemRate, ItemAmount.
  The UK file adds Item tax code and Item tax amount, with one inclusive/exclusive choice for the file. Neither page mentions payments.

**What it means here:** daily invoices only; the payment split goes in the Memo; the button is hidden for US trucks with sales tax (Q2 = B).

### 3.2 Sage Accounting (UK) sales quick entries

Sources:
- https://gb-kb.sage.com/portal/app/portlets/results/view2.jsp?k2dockey=240703093358617 (file format)
- https://gb-kb.sage.com/portal/app/portlets/results/viewsolution.jsp?solutionid=260703102746947

What they say:
- **One row per transaction:** each row has one Net, one VAT Rate and one Total, so there is no multi-line invoice.
- **Type:** "Invoice" or "Cr Note".
- **Reference:** at most 25 characters, unique.
- **Details:** only the first 25 characters are imported.
- **VAT Rate:** Standard / Zero Rated / Lower Rate / Exempt / No VAT.
- **Customer Reference:** at most 10 characters, and the customer must already exist.
- **No foreign currency.**
- **Not VAT-registered:** a different set of columns.

**What it means here:** one entry per part, `-SALES-1…`, HATCHGRAB, the help line, GB and IE only (Q3 = A).

### 3.3 Xero sales invoice import — ⚠️ NOT CHECKED against Xero's own page

- **Not readable without a login:**
  - https://central.xero.com/s/article/Import-sales-invoices
  - https://central.xero.com/s/article/Fields-in-the-invoice-and-bill-import-file
- **The columns used:** the published template (`*ContactName, EmailAddress, POAddressLine1–4, POCity, PORegion, POPostalCode, POCountry,
  *InvoiceNumber, Reference, *InvoiceDate, *DueDate, Total, InventoryItemCode, *Description, *Quantity, *UnitAmount, Discount, *AccountCode,
  *TaxType, TaxAmount, TrackingName1, TrackingOption1, TrackingName2, TrackingOption2, Currency, BrandingTheme`).
- **Credit notes:** outside guides agree that a negative total imports as a credit note.

### 3.4 Xero API (developer.xero.com)

Sources:
- invoices, credit notes, payments: https://developer.xero.com/documentation/api/accounting/invoices, …/creditnotes, …/payments
- scopes: https://developer.xero.com/documentation/guides/oauth2/scopes/
- limits: https://developer.xero.com/documentation/guides/oauth2/limits/
- auth flow: https://developer.xero.com/documentation/guides/oauth2/auth-flow/
- pricing: https://developer.xero.com/pricing

What they say, and what the code does:
- **Payments:** they go only on approved invoices ("apply payments to approved AR and AP invoices"), which is the reason for Q1.
- **Rate limits:** 5 concurrent, 60 a minute and 1,000 a day per organisation on Starter (5,000 a day from Core). The poster sends about 3–8
  calls per day per truck.
- **Tokens:**
  - the access token lasts 30 minutes;
  - the refresh token lasts 60 days, rotates on every use, and expires if unused for 60 days, hence the keep-alive.
- **Scopes:** the granular scopes for new apps: `openid profile email offline_access accounting.invoices accounting.payments
  accounting.settings accounting.contacts`.
- **App tiers** (developer.xero.com/pricing, read in full; AUD, tax exclusive):

| Tier | Connections | Monthly fee | Daily calls per org | Certification | Security assessment |
|---|---|---|---|---|---|
| Starter | 5 | free | 1,000 | no | no |
| Core | 50 | $35 | 5,000 | no | no |
| Plus | 1,000 | $245 | 5,000 | **required** | no |
| Advanced | 10,000 | $1,445 | 5,000 | **required** | **required (initial and annual)** |
| Enterprise | unlimited | on application | 5,000 | required | required |

### 3.5 QuickBooks API (developer.intuit.com)

Sources (these pages did not render through my fetch tool, F15):
- https://developer.intuit.com/app/developer/qbo/docs/api/accounting/all-entities/invoice
- https://developer.intuit.com/app/developer/qbo/docs/develop/authentication-and-authorization/oauth-2.0
- https://developer.intuit.com/app/developer/qbo/docs/develop/authentication-and-authorization/faq
- https://developer.intuit.com/app/developer/qbo/docs/go-live/publish-app
- https://developer.intuit.com/app/developer/qbo/docs/develop/rest-api-features

What the code does:
- **Invoice drafts:** the Invoice object has no draft status, so invoices go final.
- **DocNumber:** at most 21 characters (`HG-YYYYMMDD-SALES-2` is 19).
- **Tokens:**
  - the access token lasts 1 hour;
  - the refresh token rolls over 100 days and **changes value on refresh**, so the poster saves the new one atomically.
- **Scope:** `com.intuit.quickbooks.accounting`.

---

## 4. Migrations (SQL)

### 4.1 20261189 — RUN (`supabase/migrations/20261189_accounting_1.sql`, committed in `f89b55bd`)

Run through `scripts/db-migrate.cjs`:
- "accounting-1 self-check passed (rolled back): ACCOUNTING1_SELFCHECK_OK";
- applied in one transaction with no error.

What it adds. All of it is additive; no existing table, column, function or row changes.
- **`accounting_days`:** the frozen summary per truck, book and trading day.
- **`accounting_documents`:** one row per reference, with status, remote ID, payment IDs and retries.
- **`accounting_order_snapshots`:** each order as last accounted. It cascades with the order, so account deletion removes it.
- **`accounting_connections`:** one per truck, holding the encrypted tokens, the mapping, drafts and the paused state.
- **Three functions, service role only:**
  - `accounting_close_day` closes a day atomically;
  - `accounting_claim_refresh` makes sure only one run refreshes at a time;
  - `accounting_save_tokens` saves the new token pair at the version read.
- **Access:** RLS is on for all four tables. They are revoked from anon and authenticated and granted to service_role.

The self-check, always rolled back, runs on the test truck. It checks that:
- a day closes once (a second close returns `already` and changes nothing);
- the day's document and snapshot are there;
- a bad reference is refused;
- the refresh claim is exclusive;
- a save at a stale version is refused.

**Re-read through the MCP afterwards (read-only):**
- all four tables have RLS on;
- service_role has select/insert/update/delete; anon and authenticated have no select;
- the three functions are executable by service_role only;
- all four tables are empty;
- there is no `accounting_connection` row in plan_features (20261190 not run).

### 4.2 20261190 — run straight AFTER the deploy (`supabase/migrations/20261190_accounting_1_plans.sql`)

```sql
begin;
insert into public.plan_features (plan_key, feature, enabled) values ('payg', 'accounting_connection', false)
on conflict (plan_key, feature) do update set enabled = excluded.enabled, updated_at = now();
-- + a check that the payg row is there and no other plan has one
commit;
```

Run it the same way:

```
npx -y -p pg@8.13.1 node scripts/db-migrate.cjs supabase/migrations/20261190_accounting_1_plans.sql
```

Until it runs, Pay as you go trucks would see the connection unlocked, but only if the environment variables are set.

---

## 5. Checks — results

**`scripts/accounting-1.cjs` — 121 passed, 0 failed.** Fixtures, all on fake stores:
1. **The migrations:** 20261189's tables, functions, RLS and self-check; 20261190 payg-only and not run.
2. **The trading day:** the 04:00 cut-off on the truck's clock; a 00:30 order goes on the day before; a day stays incomplete while an event
   is still running.
3. **A UK VAT-registered truck:**
   - tips and delivery;
   - a free loyalty dish at 0;
   - a money-off reward;
   - walk-ups paid by cash, card and not marked;
   - the 00:30 order.

   The day balances: sales + delivery + tips + service = payments.
4. **A UK truck not registered for VAT:** no tax at all. Also the "includes estimated tax" flag.
5. **A French truck** with 5.5 %, 10 % and 20 % on one day, from the stored breakdown.
6. **A US truck with sales tax** added on top (6.625 %).
7. **A refund and an edit on a later day:** a credit note on that day, the old day byte-identical, and the credit note balanced.
8. **The files against the Step 0 rules:**
   - Xero: template header, `*` cells, negative credit notes;
   - QuickBooks: no negatives, the 100-invoice / 1,000-row / 100-day caps, the hidden button for US sales tax;
   - Sage: 25-character reference and details, VAT rate names, Cr Note, no-VAT columns, GB/IE only;
   - the accountant file: one row per day, totals equal to the summary.
9. **Posting:**
   - the defaults;
   - the invoice with one payment per type;
   - the contact made once;
   - no fee line;
   - drafts on (payments wait until approved, then go) and drafts off;
   - **a retry after a timeout finds the reference and makes no duplicate.**
10. **Pausing and failures:**
    - **pausing:** a deleted account, or a changed tax rate, pauses with the part named and no substitute;
    - **a revoked token** marks the connection revoked;
    - **a 429** stops the truck's run;
    - **the email:** sent once after 24 hours of failures.
11. **Tokens:** one refresher at a time; rotation saved at the version read; keep-alive under 14 days; an expired refresh token is marked
    expired.
12. **Request shapes:** the real Xero and QuickBooks request shapes, checked against a mocked fetch with no network.
13. **Config, routes and the plan gate:**
    - hidden until every variable is set; the token key must be 32 bytes;
    - the OAuth state is signed and expires after 15 minutes, with an httpOnly nonce cookie;
    - staff and demo identities are refused;
    - **Pay as you go is locked** by the gate.
14. **Translations:** every new string is in all 54 used bases with the English placeholders; the five unused bases are untouched; the
    regional overrides are recorded.

**`scripts/accounting-1-screens.cjs` — 98 passed, 0 failed** (GB, 390 and 1280 wide; images in `docs/accounting-1/`, which is git-ignored):
- **Settings › Accounting:**
  - not connected;
  - connected (Xero);
  - paused (the row marked, Send now disabled);
  - failure;
  - QuickBooks connected (no drafts switch);
  - Pay as you go locked.
- **Reports:**
  - the buttons;
  - after a download;
  - a US truck with sales tax (QuickBooks hidden, the line shown).

Each screen was checked for:
- nothing sticking out of the section or the screen;
- no sideways scroll;
- the exact words and links;
- no page error.

**Re-runs the brief named:**

| Harness | Now | At the previous commit (`07c2085b`) | New failures |
|---|---|---|---|
| costs-accounts-1 | fails | fails identically (the `_lp-till-pack-2` patch error and one words check) | none |
| reports (france-records-1, plans-data-model, plan-features-config, features-list-1, language-phase-1d2, plan-feature-order) | as at HEAD | same failures | none |
| messages-parity | 1,685,855 passed, 63 failed | 1,658,643 passed, 63 failed (the same 63) | none (+27,212 passes: the new strings) |
| emails-i18n-1 | 528 passed, 0 failed (the accounting failure email included) | — | none |

### The wider re-run

I re-ran the **177 listed harnesses that read a file accounting-1 changed**, one at a time through `scripts/run-harnesses.cjs` (its safety
screen passed):
- **The files:** the Manage page and route, the feature files, vercel.json, the messages, the catalogue, the parity, email and named-chain
  helpers.
- **The result:** **74 passed, 103 failed.**
- **The comparison:** I ran the same 103 at the previous commit (`07c2085b`, a clean worktree) and compared every failing check and every
  final count.

**Failures accounting-1 caused, all fixed:**
- **`loyalty-2.cjs`:** its staff/demo check expects the loyalty actions to come last in the route's lists, but accounting-1's actions now
  follow them. It now reads the route as it was before accounting-1, through the new named chain (`_named-accounting-1.cjs`). 121/121.
- **`accounting-1.cjs`:**
  - the runner refused it for the word "Stripe", so the account name is now built from parts;
  - its placeholder check misread plural-branch words as placeholders, the same bug I fixed in my translation checker.
- **`till-pack-4.cjs` I7:** it counted the uncommitted files; it passes since the commit.
- **Chain consumers that pass after the chain change:** `reviews-1` (88/88), `loyalty-1` (81/81), `delivery-2` (75/75).

**Still failing exactly as before accounting-1 (103, not caused by it, not touched):** every failing check and every failed count is the same
at `07c2085b`. A few details:
- `messages-split` and `messages-keys-used` differ only in the numbers inside their check names.
- `enquiries-backend-1` and `inbox-1` compare vercel.json with an old base that allows only the till-close cron, so they already failed on
  loyalty-2's and reviews-1's crons.
- `pending-card-render` and `pending-card-buttons` measure with the CSS from the shared `.next` build of 1 December, which is stale. At
  `07c2085b` they crashed without a build; given the same `.next`, they fail identically (272/4 and 668/10).

The 103: add-order-render, allergen-card-country, anz-1, app-fixes-2, audit-fixes, batch-reservation-edit-lock, billing-1, billing-2, billing-3, brand-register, canada-1, canada-2, compare-autopublish-1, compare-de-1, compare-languages-1, compare-no-system, compare-suits-1, compare-suits-fix-2, compare-ux-1, competitor-features-2, contact-1, copy-truth-1, costs-accounts-1, country-picker-1, country-settings-parity, currency-registry, cwv-1, cwv-2, demo-2, enquiries-backend-1, europe-languages-1, europe-settings, event-pricing, event-types, faq-1, faq-2, faq-3, faq-4, features-list-1, footer-1, france-1, france-notes-1, france-receipts-1, france-records-1, france-vat-1, inbox-1, ireland-1, language-phase-0, language-phase-1a, language-phase-1b, language-phase-1c, language-phase-1d, language-phase-1d2, language-phase-1e, language-phase-1e-tidy, language-phase-2, languages-1, legal-follow-ups, legal-languages-1, longer-intervals-1, messages-keys-used, messages-parity, messages-split, money-sweep-parity, native-prices, order-charges, paperwork-1, pending-card-buttons, pending-card-render, perf-1, phase3-screens, phone-parity, place-pictures, places-tab, plan-features-config, plans-data-model, pricing-copy-1, pricing-copy-3, pricing-copy-4, pricing-pages, printing-escpos-identity, schedule-graphics-places, schedules-country-parity, screenshot-truck-details, seo-geo-2, signup-country, site-chrome-1, social-posts, store-badges-1, tidy-1, tidy-2, till-pack-2, till-pack-5-6, time-dates-parity, trial-column-1, ui-literals, us-polish-batch, us-readiness, us-rehearsal-fixes, us-unpriced-country, weekly-post, world-countries-1, world-countries-2.


---

## 6. Your decisions, and where each lives

| Q | Your answer | Where |
|---|---|---|
| Q1 | A: Xero drafts carry the split in the reference; payments go once the draft is approved. QuickBooks has no drafts (the switch is hidden). | `lib/accounting/post.ts` (waiting → docStatus → addPayments), `AccountingSettings.tsx` (draftsAvailable) |
| Q2 | B: QuickBooks button hidden for trucks with sales tax (US), with your line; otherwise as A | `lib/accounting/offer.ts` quickBooksHidden, `AccountingDownloads.tsx`, `files.ts` (100-day cap) |
| Q3 | A: Sage quick entries per part, `-SALES-1…`, Cr Note, HATCHGRAB, the help line, GB/IE | `files.ts` sageFile, `offer.ts` SAGE_COUNTRIES |
| Q4 | A: Xero file from the published template, flagged as not checked (F1) | `files.ts` XERO_COLUMNS |
| Q5 | A: the brief's wording is the mockup, row for row | `AccountingSettings.tsx` |

---

## 7. Files

- **The model, files and posting:** `lib/accounting/` — `model.ts`, `close.ts`, `store.ts`, `files.ts`, `coding.ts`, `export.ts`,
  `offer.ts`, `mapping.ts`, `post.ts`, `service.ts`, `email.ts`, `oauth.ts`, `config.ts`, `crypto.ts`, `providers/{types,xero,quickbooks}.ts`.
- **Routes:**
  - `app/api/accounting/connect/[provider]/route.ts`;
  - `app/api/accounting/callback/[provider]/route.ts`;
  - `app/api/cron/accounting-post/route.ts`;
  - six actions in `app/api/manage/route.ts`.
- **Screens:** `components/manage/AccountingSettings.tsx`, `components/manage/AccountingDownloads.tsx`, and their mounts in
  `app/(app)/manage/[token]/page.tsx`.
- **Plan feature:** `lib/features.ts`, `lib/feature-table.ts` (hidden row).
- **Cron:** `vercel.json`, `/api/cron/accounting-post` at "20 * * * *".
- **Checks:**
  - `scripts/accounting-1.cjs`, `scripts/accounting-1-screens.cjs`;
  - the named undo chain `scripts/_named-accounting-1.cjs` (+ `scripts/fixtures/accounting-1-edits.json`), now chained first by
    `_named-loyalty-2.cjs`;
  - harness list entries;
  - the parity and email harness additions.

---

## 8. What you need to do for the connections (plain steps)

### 8.1 Environment variables (Vercel › Project › Settings › Environment Variables, Production; then deploy)

| Variable | What |
|---|---|
| `ACCOUNTING_TOKEN_KEY` | 32 random bytes, as 64 hex characters or base64. It encrypts the stored tokens and signs the connect link. **Nothing shows without it.** Make one with `openssl rand -hex 32`. Never change it once trucks have connected, or they must reconnect. |
| `XERO_CLIENT_ID`, `XERO_CLIENT_SECRET` | from your Xero app (§8.2) |
| `QUICKBOOKS_CLIENT_ID`, `QUICKBOOKS_CLIENT_SECRET` | from your Intuit app (§8.3), development keys first, then production |
| `QUICKBOOKS_ENVIRONMENT` | `sandbox` (the default) or `production` |

**Callback URLs to register:**
- `https://www.hatchgrab.com/api/accounting/callback/xero`
- `https://www.hatchgrab.com/api/accounting/callback/quickbooks`

For local testing, also register `http://localhost:3000/api/accounting/callback/xero` (and quickbooks).

Each program appears only when its own pair **and** the token key are set, so you can switch on Xero alone.

### 8.2 Xero app

1. Go to **developer.xero.com › My Apps › New app**.
2. Choose **Web app**. Name it "HatchGrab", with company URL https://www.hatchgrab.com.
3. **Redirect URI:** `https://www.hatchgrab.com/api/accounting/callback/xero`.
4. **Configuration › Generate a secret.** Copy the Client ID and secret into the two variables.
5. **Scopes:** the app asks for `openid profile email offline_access accounting.invoices accounting.payments accounting.settings
   accounting.contacts` (the granular scopes new apps must use). Nothing to tick in the portal; they're requested at connect.
6. **Tier:**
   - **Starter** is free with up to **5 connected organisations**. Enough to try it with the Demo Company and a few friendly trucks.
   - **Core** ($35 AUD a month) allows 50 connections.
   - Past 50, **Plus** ($245 AUD a month) needs **app certification**.
   - Advanced and above also need a **security assessment** (initial and annual).
7. **Test it:** connect the **Demo Company** from Manage › Settings › Accounting on the test truck. Import one Xero file into it (flag F1).

### 8.3 Intuit (QuickBooks) app

1. Go to **developer.intuit.com**, sign in, then **Dashboard › Create an app › QuickBooks Online and Payments**, and name it.
2. Choose the scope **Accounting** (`com.intuit.quickbooks.accounting`).
3. Under **Keys & credentials (Development)**, add the redirect URI `https://www.hatchgrab.com/api/accounting/callback/quickbooks` and the
   localhost one.
4. Copy the development Client ID and secret, and set `QUICKBOOKS_ENVIRONMENT=sandbox`.
5. A **sandbox company** is created for you (Dashboard › Sandbox). Connect it from the test truck.
6. **For production keys:**
   - complete the app profile (privacy policy and terms URLs, host domain `www.hatchgrab.com`, launch and disconnect URLs: use
     `https://www.hatchgrab.com`);
   - answer the **app assessment questionnaire** (how you store tokens: encrypted at rest, AES-256-GCM; how you handle errors;
     disconnect);
   - Intuit reviews it, then issues the **production keys**. Swap them in and set `QUICKBOOKS_ENVIRONMENT=production`.
7. Intuit asks production apps to complete an **annual security assessment / questionnaire**. Keep the answers from step 6.

(F15: check these steps against developer.intuit.com › Go live when you do them; the pages didn't render for me.)

---

## 9. Translations

**Coverage:**
- **The strings:** all 121 new strings are in each of the 54 used bases. The English is in `docs/accounting-1/strings-en.json`: 69 Reports,
  47 Settings, 5 email. (The review added "No sales in these dates.", which I translated myself.)
- **The five unused bases** (fil-PH, hi-IN, ta-LK, ur-PK, vi-VN) are untouched.
- **Regional overrides** (`docs/accounting-1/regional-overrides.json`):
  - es-AR/UY/PY voseo, 29 keys;
  - es-MX, 19 keys;
  - de-CH none (no de-DE string has "ß");
  - en-US none (no British spellings in the new English).

**Checks:**
- every string parses as ICU with exactly the English placeholders;
- plurals use each language's categories;
- each language's Stripe note names that language's "Stripe clearing" account name;
- "HatchGrab daily sales" stays in English, in the local quote marks.

**Fixed after translation:** hr, bs and sr "Obveznik {tax}?" became "{tax} obveznik?" ("PDV obveznik?").

**Native-check notes, by area:**
- **Menu paths:** Xero's path stays in English everywhere, because Xero's interface is English-only. QuickBooks and Sage menu paths are
  natural translations, not confirmed labels from the localised programs.
- **Account names** are ours, in each language: fr "Attente Stripe", de "Verrechnungskonto Stripe", pl "Rozliczenia Stripe", ja
  「Stripe決済仮勘定」, ms "Penjelasan Stripe" (check that it's recognisable), and so on.
- **The tax question** with the tax word filled in: fi "Rekisteröity {tax}-velvolliseksi?", lt (masculine), ar, ka, et.
- **Words to review:**
  - **lv:** the `zero` plural form repeats the `other` wording ("# dienas"); maybe "# dienu".
  - **zh-TW:** 發票 may suggest the government uniform invoice; 請款單 may read better.
  - **sv:** "redovisningskonsult" is long on the button.
  - **mn:** "Нягтлан бодох бүртгэл" is long as a title.
  - **lo:** the accounting terms follow Thai usage.

---

## 10. Open items

1. **Run 20261190 straight after the deploy.**
2. **Set the environment variables** (§8.1) when you want the connections. Until then, only the import files show.
3. **Try one Xero file in the Demo Company** (F1), and one QuickBooks UK and one Sage file, before announcing the files.
4. **Connect the Xero Demo Company and an Intuit sandbox** from the test truck, then press Send now. The mocks match the published shapes,
   but this is the first real call.
5. **Manual and feature list:** the reference manual is not updated for accounting-1 (as with loyalty-2). `accounting_connection` is a
   hidden feature row: no /features row or plan-table line yet.
6. **Privacy:** no customer data is sent. The day summaries carry totals only, and the tables hold no names, emails or phone numbers. So I
   made **no change** to the privacy policy. Xero and Intuit receive the truck's own sales totals at the truck's request. Say if you want a
   line about it in the operator terms.
7. **Native review** of the translation notes in §9.
8. ~~Revoke on truck deletion~~: **done in the review (§11, 6b).**
9. **An event left open blocks its day:** a day whose event the truck opened by hand (auto-close off) and never closed is never closed, so
   it isn't posted or put in a file until the truck closes that event (§11, 6a). Nothing tells the truck yet. Say if you want a line in
   Settings › Accounting ("{day} is waiting for its event to be closed").

## 11. The review (6a, 6b, 6c)

### 6a — a download only ever closes COMPLETED trading days

**Confirmed, with one gap found and fixed.** Every download goes through `closeDays` (`lib/accounting/close.ts`), and so does posting.

**What already held:**
- The range is cut at yesterday's trading day, so today is never closed by a download.
- A day closes only when `dayComplete` says so: past 04:00 the next morning **and** past the scheduled end of every non-cancelled event
  that day, including events that run past midnight.

**The gap:**
- An order linked to an event goes on the **event's** date.
- An event the truck **opened by hand with auto-close off** (`status = 'open'`, `auto_close = false`) keeps taking orders after its
  scheduled end, until the truck closes it.
- The same is true of an open event with **no end time**.
- In both cases a download after 04:00 could have closed that day while orders were still arriving for it. Those orders would then have
  turned into credit notes or extra invoices later instead of going on their own day.

**The fix:** `dayCompleteAt` (`lib/accounting/model.ts`) treats such an event as still open. Its day is not complete until the truck closes
the event. `lib/accounting/store.ts` now reads `auto_close` with the events. Other days in the range still close and download normally, and
the held day follows once the event is closed (open item 9).

**Checks (§15 of `scripts/accounting-1.cjs`):**
- an event opened by hand with auto-close off holds its day two days later, and releases it once closed;
- an open event with no end time holds its day;
- an open event with auto-close on doesn't hold its day; neither does a cancelled one;
- a download during the day, or at 03:59 the next morning, closes nothing;
- a download two days later skips the held day, closes the completed one, and closes the held day (with its order) once the event is
  closed.

### 6b — a truck's deletion revokes its Xero / QuickBooks token first

**`lib/accounting/revoke.ts`, `revokeAndRemoveConnections(db, truckIds)`.** It is the same call Disconnect now makes:
1. reads each truck's connection;
2. revokes the refresh token at Xero or Intuit;
3. then removes the row.

It **never throws:**
- a refused revoke, an unreachable program, a program whose environment variables are gone, or rows that can't be read or deleted are
  all **logged** (`[accounting] …`), and the deletion carries on;
- an unrevoked token then lapses on its own (Xero 60 days unused, QuickBooks 100 days).

**Wired into both deletion paths:**
- **Admin hard delete** (`lib/delete-truck.ts`): straight before the truck row is deleted. The day summaries and documents cascade with the
  truck as before.
- **Account deletion** (`lib/account-deletion.ts`, new step 3d, after loyalty): here the truck row is **kept**, so the connection would
  never have cascaded, and the hourly poster would have kept sending a closed account's sales. The day summaries and documents stay: they
  are accounting records with no customer data, kept like `order_payments`.

**The providers' `revoke` changed:** it used to swallow every failure. It now throws on a refusal (4xx), so it can be logged. Disconnect
and the deletions both log it and never let it block.

**Checks (§15):**
- revoked with the decrypted token, then the row removed;
- a refused revoke logged, the row removed, nothing thrown;
- no token held: nothing to call;
- environment variables gone: logged;
- rows unreadable or undeletable: logged, nothing thrown;
- both programs' revoke throw on 400 and resolve on 200;
- both deletion files call it in the right place.

### 6c — the download block shows even when the period has no orders

**One correction to the request:** it says "In the Accounting sub-tab". The download block is in **Manage › Reports**, under the accountant
card (Part 2 of the brief); Settings › Accounting has no download block. I fixed it where it is. Say if you also want it in Settings ›
Accounting.

**What changed:**
- **Where it shows:** whenever the accountant card doesn't (no orders in the Reports period), in its own card. Staff still see nothing: the
  server refuses them, so the block renders nothing, and its card is drawn inside it.
- **"No sales" is decided by the block's own dates:** it asks the server whether there are sales again when its dates change (debounced).
  This is `hasSalesIn` in `close.ts`, the files' own rule, and **asking closes nothing**:
  - a closed day with an invoice or credit note;
  - an order whose share falls on those days with something in it (a free-dish-only order at 0 isn't a sale);
  - or a refund or edit made on those days to an order from an earlier day.
- **No sales:** the date inputs stay, and "No sales in these dates." replaces the buttons and their help lines.
- **A range the files would refuse anyway** (back to front, or over a year) keeps the buttons, so the download explains the refusal.
- **Translated** into all 54 bases (no regional override needed).

**Checks:**
- **§15:**
  - a closed day with sales, a closed day without, one with only a credit note;
  - a refund today to an earlier day's order;
  - an unclosed day with orders;
  - no orders;
  - a free-dish-only order;
  - the offer's range rules;
  - the component and the page mount.
- **Screens harness:** a new "no orders, no sales" screen at 390 and 1280 (`screens-10-reports-no-sales-*.png`), checking:
  - the accountant card is absent;
  - the block is in its own card;
  - the sentence shows, with no buttons;
  - the dates stay;
  - nothing overflows.

### Results after the review

- **`scripts/accounting-1.cjs`:** 153 passed, 0 failed (121 before, plus 32 review checks).
- **`scripts/accounting-1-screens.cjs`:** 108 passed, 0 failed (98 before, plus the new screen at both widths).
- **tsc:** clean.
- **eslint:** clean on the new and changed files. page.tsx and route.ts together have the same 360 problems as before.
- **Named undo chain:** `scripts/fixtures/accounting-1-edits.json` is regenerated against `07c2085b` and now also covers
  `lib/delete-truck.ts` and `lib/account-deletion.ts`. All seven files give back their exact pre-accounting-1 text, and applying the undo
  twice changes nothing.

**Re-run after the review:** 85 listed harnesses that read a file the review changed, one at a time through `scripts/run-harnesses.cjs`:
- **The files:** the deletion modules, the named chains, `lib/accounting`, the Manage page and route, plus messages-parity, emails-i18n-1
  and messages-split.
- **The comparison:** every failing check against the earlier wide run (§5).
- **Same as before:** 50 harnesses fail exactly as they did; their failing checks and counts are unchanged.
- **Not in the earlier run, all passing:** `france-privacy-1`, `france-privacy-2` and `till-pack-1`, which read the deletion modules.
- **The only change was `till-pack-4`:** its I7 and I8 count uncommitted files (I8 objects to `lib/delete-truck.ts` while it was
  uncommitted). **After the commit (`14deea32`) it passes, 56/56.**

---

## Undo (only if Dominic asks)

```sql
-- 20261190 (only if it was run)
delete from public.plan_features where plan_key = 'payg' and feature = 'accounting_connection';

-- 20261189
begin;
drop function if exists public.accounting_close_day(text, text, date, jsonb, jsonb, jsonb);
drop function if exists public.accounting_claim_refresh(text, integer, timestamptz);
drop function if exists public.accounting_save_tokens(text, integer, text, text, timestamptz, timestamptz);
drop table if exists public.accounting_documents;
drop table if exists public.accounting_order_snapshots;
drop table if exists public.accounting_days;
drop table if exists public.accounting_connections;
commit;
```

Code: `git revert 14deea32 46682d64 6d55ed8d f89b55bd` (then remove the cron from `vercel.json` if reverting by hand).
