# refman-next — reference manual V17.25 → V17.26 (26 December 2026)

Documentation only: `docs/reference-manual.md`. No code, no migration, no deploy, no push. The manual is committed on `batch-2` in
`1cb9f631`, and local `main` is fast-forwarded to it (this report's commit follows on both). **Nothing pushed:** a push to `main` deploys.

The brief arrived complete, with nothing garbled and no instructions that contradict each other.

## 1. What the manual already covered (checked first)

| Report | Already in the manual? | Where |
|---|---|---|
| db-load-fixes | yes | V17.19–V17.20, Open items 149/150/153/154, # 49 release rule |
| page-tweaks-1 | yes | V17.21, # Page tweaks 1 |
| faq-failed-check | yes | V17.22 (the diagnosis behind faq-fixes-1) |
| faq-fixes-1 | yes | V17.22, # FAQ fixes 1, items 155–156 |
| forecast-ui-1 | yes | V17.23–V17.24, # Forecast UI 1, items 157–164 |
| reviews-1 | yes | V17.25, # Reviews 1, items 165–172 |
| loyalty-2 | **no** | added |
| loyalty-3 | **no** | added |
| accounting-1 (incl. §11) | **no** | added |
| reports-layout-1 | **no** | added |
| website-features-1 | **no** | added |
| website-features-2 | **no** | added |

Only the last six were read in full. The first six were not repeated. The forecasting and reviews decisions in the brief are recorded where those sections already were.

## 2. What changed in the manual

**Version:**
- The header and the front matter now both read **V17.26 / Version 17.26**. The front matter had read 17.16 since V17.17, against the manual's own standing rule that the two must agree.
- The Open items header is now "(V17.26, 26 December 2026)".
- The changelog entry **V17.26 — 26 December 2026** sits above V17.25.

**New sections** (placed before the changelog, as the recent workstreams are). Each records what was built and where, the migrations (run or pending), the switches and environment variables, the do-not-undo rules, and the decisions:
- **# Loyalty cards — loyalty-2 and loyalty-3 (V17.26)**
- **# Accounting 1 — daily summaries, import files and Xero / QuickBooks connections (V17.26)**
- **# Reports layout 1 — three Reports sub-tabs, Forecasts and the accounting history (V17.26)**
- **# Website features 1 and 2 — loyalty, forecasts, reviews and accounting on the website (V17.26)**

**Notes added to existing sections:**
- **# 4 Plan tiers:**
  - forecasting, loyalty and the connection are Pro and Unlimited only once 20261184/87/90 run;
  - reviews and the import files are on every plan;
  - the pricing bullets come from the plan switches.
- **# 19 Reports tab:** three sub-tabs; Settings for setting up, Reports for looking.
- **# 48 Landing:** the 8 cards, and the loyalty page.
- **# 49 Deploy posture:** a new **🔴 STANDING RULE — release prompts only when Dominic asks for one**.
- **# 92 Forecasting:**
  - the dashboard is for live service only, and forecasting lives in Reports › Forecasts;
  - forecasts use only HatchGrab orders and are fully automatic;
  - model 2 doesn't use the weather, holidays or the time of day in the sums.
- **# Forecast UI 1:** marked ⛔ — the Next market panel is no longer on the dashboard.

## 3. The decisions recorded (as decided, 25–26 Dec 2026)

Every point of brief item 4 is recorded:
- **Live service and forecasting:** the dashboard is for live service only, and the Forecasts content lives in Reports. Recorded in # 92, # Reports layout 1 and # Forecast UI 1.
- **Reports layout:** three Reports sub-tabs; Settings is for setting up and Reports for looking. Recorded in # 19 and # Reports layout 1.
- **Loyalty** (# Loyalty cards):
  - the name, Pro and Unlimited only;
  - email or phone, both hashed in `loyalty_card_keys`; no codes, links or merging;
  - one stamp per event, else per day;
  - reward expiry 3/6/12/none, default 12; deletion after 24 months, stamps after 12;
  - colour darkened to 4.5:1, else #0F2440; logo stamps;
  - where the panel opens; no new tab; no "Use it" for money-off rewards.
- **Wallet:** behind variables, created on tap, HatchGrab the only source of truth (# Loyalty cards).
- **Google review requests:** already recorded in # Reviews 1 (25 Dec), referenced from the changelog.
- **Accounting** (# Accounting 1, all the rules):
  - one invoice per trading day at the 04:00 cut-off to "HatchGrab daily sales", and a payment per type into clearing accounts;
  - credit notes on the day they happen (QuickBooks: RefundReceipt); a sent day never changed;
  - no Stripe fees; tax from each order's stored tax;
  - files on every plan, with QuickBooks hidden for US sales tax and Sage in GB/IE only; FreeAgent users use the accountant file;
  - connections on Pro and Unlimited behind variables; Xero drafts on;
  - untested against real accounts.
- **Website:** the 8 landing cards; schedule import and Staff logins only in the features table; the loyalty page with its pricing line, and the card-fees sentence staying (# 48 and # Website features 1 and 2).
- **Release prompts** only when Dominic asks (# 49).

## 4. Open items

- **🔴 POST-DEPLOY SEQUENCE, at the top** (above the older 149/150 notice):
  1. deploy at a quiet hour;
  2. `scripts/warm-cache.cjs`;
  3. 20261184 → 20261187 → 20261190;
  4. then 20261192 (it refuses to run earlier);
  5. FAQ translate about 15 minutes later;
  6. watch Supabase for 10 minutes;
  7. the checks in item 152.

  Then the switches, only when Dominic is ready: review requests (165) and `loyalty_enabled`. The connection and Wallet are switched on by their environment variables (items 173–176).
- **Updated:**
  - 44: forecasting screens built; the tier decided.
  - 157: now step 3 of the sequence.
  - **158: done** — forecasting is now in the features row, Pro bullet, landing card, product information, llms.txt and the FAQ file.
  - 160: the words now serve Reports › Forecasts.
  - 163: moot for the dashboard.
  - 164: the panel itself has since been removed.
  - 165: listed under Switches.
- **New 173–186:**
  - 173 Xero app, Demo Company, and one Xero / QuickBooks UK / Sage file import before telling trucks;
  - 174 Intuit app, sandbox and the assessment questionnaire;
  - 175 Apple Pass Type ID and certificate, and replace the badge placeholder before the variables;
  - 176 Google Wallet issuer and publishing access (plus the countries list re-check);
  - 177 an accountant checks a week's Xero file;
  - 178 approve the loyalty privacy wording, then translations, PRIVACY_UPDATED and TERMS_VERSION (optional operator-terms line);
  - 179 the accounting-FAQ sentence for when the connections go on;
  - 180 native-speaker checks (si-LK, hu-HU, ka-GE first);
  - 181 the harness clean-up and the till-pack-2 undo patch;
  - 182 the "later" list;
  - 183 the native app's Connect button is unchecked;
  - 184 small website points left as built;
  - 185 Manage's late-section `#hash`;
  - 186 an event left open holds its accounting day (shown on screen now; no action).
- **Decisions in the reports that are now settled,** recorded in their sections rather than as open items:
  - loyalty-2's card colour (logo darkened, else navy) and its edit-order reward line (loyalty-3 7b / 7d);
  - accounting-1 item 9 (the "Waiting — close {event}" status);
  - reports-layout-1 flags 3, 4 and 7 (Pay as you go keeps the prep-only card; Send now on Reports only; "Sending soon");
  - website-features-1 §10 points 1 and 3 (fixed in website-features-2).

## 5. Facts checked, not just copied

A read-only Supabase query on 26 Dec:
- **Run:** 20261183, 20261185, 20261186, 20261188, 20261189 and 20261191 (their tables or columns exist).
- **Not run:** 20261184, 20261187 and 20261190 (0 of the three Pay as you go rows exist), and 20261192 (0 of its rows exist).
- **Switches:** `review_requests_enabled` and `loyalty_enabled` are both `false`.

The manual records these as observed.

## 6. Git

- `1cb9f631` refman-next: the manual (+375 lines, 6 changed), on `batch-2`.
- `git fetch . batch-2:main` fast-forwarded local `main` to `batch-2`. It is fast-forward only and nothing was pushed.
- This report is committed next, and `main` is fast-forwarded again.

## 7. Notes

- The manual is large (~44,600 lines). It was read in parts: the front matter, Open items 1–172, the recent sections, the changelog head, and the openings of # 4, # 19, # 48, # 49 and # 92.
- Nothing was left running: no dev server, no browser, no agent.
