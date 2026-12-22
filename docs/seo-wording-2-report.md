# seo-wording-2 — report (22 December 2026)

Dominic's final SEO and AI wording (`~/Downloads/hatchgrab-seo-wording-v2.md`) is now on the site, built on the first round
(docs/seo-wording-report.md). It is on branch `batch-2`, was tested on localhost only, and **is not deployed**.

- **Migrations:** `20261177` is committed (a89a817a) and has been run. `20261178` is committed but **not run**: it goes right
  after the deploy (§3.2).
- **Code:** committed as **484fadbe**, not pushed.
- **Reference manual:** now **V17.6**.

No span of the brief arrived garbled, and no two instructions contradicted each other. The v2 file's "the four duplicate drafts stay
unpublished" answers last round's question (option C), so nothing was changed for them.

**For Dominic:**
1. **After the deploy, run migration `20261178`.** It sets the card machine answer (§3.2). Until then the old answer stays live.
2. **Question: should "Zettle" stay "Zettle"?** PayPal is renaming Zettle by PayPal to "PayPal Point of Sale", and its reader is now
   "PayPal Reader" (§1, row 3). The FAQ says "Zettle", as approved. The name is stored as data, so a change is one update.
   - **A:** keep "Zettle";
   - **B:** "PayPal Point of Sale";
   - **C:** "Zettle (PayPal)".

---

## 1. The fact check, and the wording it changed

Every claim in the v2 file was checked against the code and the live data before it was written in.

| # | Claim | Verdict | What changed |
|---|---|---|---|
| 1 | "An optional limit on how many **orders each collection time** can take" (pre-order page) | **Partly true.** Kitchen capacity is an optional limit on how many *items* the kitchen cooks in each time window (Menu › Kitchen capacity: "Total capacity (items)", "Capacity window (minutes)"). It is not a count of orders per collection time. | "An optional limit on **how much your kitchen cooks in each time window, so collection times match what it can cook**. For example, a pizza van can match collection times to how many pizzas its oven can cook." The pizza example stays. |
| 2 | "**Which events** take pre-orders, including festivals and private events" | **Not true as written.** There is no per-event pre-order switch. Pre-ordering is set for the truck and per item: *when pre-orders open*, *the deadline*, and *which items*. Customers can order for every confirmed stop. | "**When pre-orders open and close for items that need notice, at every event** including festivals and private events". |
| 3 | Terminal brands ("such as SumUp, Zettle or Square") "only in countries where they are sold" | **Needed data.** Nothing in the database said where each brand is sold: the comparison research covers only the countries it compares. | A new table, `card_terminal_brands`, holds each brand's countries (see below). A brand is named only where its row lists the country; elsewhere the sentence drops "such as …". |
| 4 | Android app "from Google Play", iPad app "from the App Store" | **True.** The store links exist (landingFooter badges). The answer shows only where both app flags are on (`show_in = 'apps'`). | None. |
| 5 | "see your … page in under 60 seconds" | **True.** The demo says "This usually takes under 60 seconds" (demoUpload). | None. |
| 6 | "How far apart collection times are" | **True** (Settings: "How far apart collection times are"). | None. |
| 7 | KDS: "Orders waiting to be prepared" / "Orders ready to hand over" | **True** (order card states Waiting, Ready, Collected). | None. |
| 8 | "Each event has its own place and times"; private events for invited customers only | **True** (truck_events: venue, address, start and end time; `is_private`, private token). | None. |
| 9 | Plain QR code on every plan; branded on Pro and Unlimited; delivery, ticket printing, WhatsApp and graphics on Pro and Unlimited | **True** (`plan_features`: Pay as you go has branded_qr_code, delivery, ticket_printing, whatsapp_replies and schedule_graphics off). | The plan names come from data, never typed. |
| 10 | Offline protection pauses online ordering; walk-ups can still be added in the apps | **True when switched on.** The wording already says "Switch on". | Where the apps aren't in the stores, the page shows the version without the apps clause. |
| 11 | "Card processing fees apply to online orders"; "Order and pay online" | True only where trucks take online card payments. | Shown only there (`offersOnlineCardPayments`), as the v2 file says. |
| 12 | The Hatches Up answer: fees and "see the UK comparison page for … sources and checked dates" | **True.** The prices are GB's plan rows, and the comparison page shows sources and check dates. | Prices, fees and plan names are tokens (`{payg.fee}`, `{pro.price}` …), not typed. |
| 13 | Walk-up orders never carry a fee; free trial, no card; not for table management; not a till, card reader or marketplace | **True** (confirmed in round 1; there is no table-service feature). | None. |
| 14 | "Which plan is cheapest" | **Computed, not typed.** The bands come from the GB plan rows: the Pay as you go / Pro crossover is £2,929 and the Pro / Unlimited one is £8,040. They are rounded to two significant figures, giving **£2,900 and £8,000**: exactly the approved figures. | None. |

**Terminal brands (row 3).** The table's rows were checked on 22 Dec 2026:

| Brand | Countries | Source |
|---|---|---|
| SumUp | 36 | sumup.com's country selector, less MT and SE (our comparison research records "not sold") and NZ (it is in a footer only) |
| Zettle | 11: DE DK ES FI FR GB IT MX NL NO SE | zettle.com's country pages that sell a reader. **Brazil closed on 10 April 2023**, so it is left out. |
| Square | 8: AU CA ES FR GB IE JP US | Square's active comparison entries |

- In the UK the sentence reads exactly as approved: "Keep using your existing card terminal, such as SumUp, Zettle or Square, for walk-up payments."
- **Zettle is being renamed** PayPal Point of Sale (zettle.com/gb: "Zettle by PayPal becomes PayPal Point of Sale"), and the reader is
  now "PayPal Reader". "Zettle" is kept as approved; this is the question at the top.

**Other choices**
- **The card machine answer waits for the deploy** (§3.2).
- **US English:** "pickup" and "POS" replace "collection" and "till", as the rest of the US site already does. Examples: "Food Truck
  Pre-Order System & Online Pickup | HatchGrab"; "Not a POS system".
- **Typography:** apostrophes are typographic (’), as in the rest of the site and the FAQ. The harness compares them as straight quotes.

---

## 2. Titles and descriptions (section 2)

The same `lib/seo-meta.ts seoMeta` as round 1 now also covers `'preOrder' | 'onlineOrdering' | 'kds'`. The home and FAQ words are new;
/features and the comparison page are unchanged.

**UK, from the built pages on localhost:**

| Page | Title (characters) | Description (characters) |
|---|---|---|
| /uk | Food Truck Ordering System & Online Pre-Orders \| HatchGrab (58) | Online ordering software for food trucks and street food vans. … Free trial. (143) |
| /uk/faq | Food Truck Ordering Software FAQ \| HatchGrab UK (47) | Answers on pricing, fees, equipment, card terminals, delivery and how online ordering and pre-orders work … (136) |
| /uk/food-truck-pre-order-system | Food Truck Pre-Order System & Click and Collect \| HatchGrab (59) | Let customers pre-order from your food truck … Free trial. (146) |
| /uk/food-truck-online-ordering | Online Ordering for Food Trucks \| HatchGrab UK (46) | Give your food truck its own online ordering page. … Free trial. (139) |
| /uk/food-truck-kitchen-display-system | Food Truck Kitchen Display System (KDS) \| HatchGrab UK (54) | One kitchen screen for online pre-orders and walk-up orders, in a browser or the iPad and Android apps. … (138) |
| /uk/features, comparison, product-information | unchanged (51/142, 53/126, 34/148) | |

All five changed pairs match the v2 file character for character.

**Every live language**
- 54 language bases plus es-MX, and the en-US overrides, are written from local search terms.
- German follows section 6:
  - "Foodtruck-Bestellsystem & Online-Vorbestellung", "Küchenmonitor (KDS) für Foodtrucks", "Vorbestellsystem für Foodtrucks";
  - "kein Kassensystem" where it says what HatchGrab is not;
  - never "ohne Provision".
- Other examples:
  - fr: "Précommande food truck et click and collect"
  - ja: "キッチンカーの事前注文システム・テイクアウト予約"
  - nl: "Online bestellen voor foodtrucks"
  - es-MX: "Pedidos anticipados para recoger en food trucks"
- **Fallbacks:**
  - The pre-order title names no country (the approved UK one has none). Where a language's full title cannot fit, it uses its
    shorter `titleShort`: es-ES, pt-PT, ca, ro, sq, pl and cs.
  - The other titles drop the country name where it would pass 59 characters, as in round 1.
  - The KDS description names the apps only where both are in the stores.
- **Limits:** no title reaches 60 characters and no description 155, in any language for any live country name
  (`scripts/seo-wording-2.cjs`).
- **The landing:** head only. Its visible text on localhost is identical to live www.hatchgrab.com/uk (666 lines). There are no new
  links. The new addresses do appear once each in its hydration data, but only in the reserved-words list that stops a truck taking
  a route's name as its slug; product-information has been there since round 1. That list is not a link or visible text.

---

## 3. FAQ (section 3)

### 3.1 Migration `20261177`, run (four answers and the brands)
The rows are English only; the translator writes every other language.

| id (…) | Shown in | Now |
|---|---|---|
| 5007 | apps | "Yes. The kitchen screen runs in the Android app from Google Play, the iPad app from the App Store, or any web browser." |
| 5011 | all | QR answer + "A plain QR code comes with every plan; branded QR codes are on {plansWith.branded_qr_code}." |
| 5012 | country:GB | The Hatches Up answer, with the prices from tokens; it links to the UK comparison page. |
| 5010 | all | **New question:** "Does it work for pizza vans, burger vans, coffee vans and other food trucks?" with the new answer |

The four drafts (…5002, …5004, …5005, …5006) are untouched and stay drafts; the migration's self-check fails if any other row changes.

### 3.2 Migration `20261178`, committed, run it AFTER the deploy (the card machine answer)
- **The new answer:** "Yes. HatchGrab isn’t a till or card reader. {terminal.keep} Walk-up orders never carry a HatchGrab fee."
- **The token:** `{terminal.keep}` is new (lib/faq/live-values.ts). It gives "Keep using your existing card terminal, such as {brands}, for
  walk-up payments." where `card_terminal_brands` lists the country, and the same sentence without "such as …" elsewhere. Every
  language has both sentences (`faq.phrases.terminalBrands` / `terminalNoBrands`).
- **Why it waits:** the deployed code does not know the token. Its check would hide "Can I keep my card machine?" in every country until
  the deploy. Run it right after the deploy with `npx -y -p pg@8.13.1 node scripts/db-migrate.cjs
  supabase/migrations/20261178_seo_wording_2_card_machine.sql`. It refuses to run if 20261177 has not.

### 3.3 What production shows now (the database is shared)
- Live www.hatchgrab.com/uk/faq **already shows the new Android, QR and business types answers** in English. This was checked after the
  migration refreshed the caches.
- The card machine answer is unchanged until 20261178.
- Hatches Up stays hidden until the deploy, as in round 1.
- **Other languages.** The four changed answers no longer match their translations, so under the freshness rule they are hidden in
  other languages until the translator's next run. That run is scheduled hourly, but GitHub runs it every 4–8 hours.

Verified on localhost (UK, built):
- /uk/faq shows the four new answers, with the prices and plan names filled from data;
- the FAQPage JSON-LD has 34 pairs, equal to the visible text;
- /uk/faq links to the product page and the three new pages.

---

## 4. Product information page (section 4)

The page is restructured to section 4. The opening is the standard definition (`seo.appDescription`, the same words as the JSON-LD).
After it come:
- the company and website;
- who it is for, best for and not for;
- what customers can do;
- what the truck can do;
- the prices and which plan is cheapest;
- what it is not;
- the official pages, now including the three new pages;
- "Last updated".

**Every item is from data and the country's gates:**
- an item whose feature no offered plan has is left out;
- one that only some plans have names them ("(Pro and Unlimited)", from `plan_features`);
- delivery appears only where it is offered;
- the apps, and printing, only where both apps are in the stores;
- WhatsApp only while it is live;
- "Order and pay online" and the card-fee line only where trucks take online card payments.

**"Which plan is cheapest"** uses `cheapestBands(plans, currency, 'easy')`, solved from the country's plan rows. The new `'easy'`
rounding is two significant figures, never finer than 100: GB gives £2,900 and £8,000, and ¥474,747 becomes ¥470,000. The pricing cards
keep their own rounding to the nearest 100.

**UK page as built (localhost):**
- every line of section 4 appears word for word;
- the prices are £29 / £4,000 / 0.99% / £69;
- "Which plan is cheapest: Pay as you go below about £2,900 of online orders a month, Pro from about £2,900 to £8,000, and Unlimited
  above about £8,000."

---

## 5. The three new pages (section 5)

`/<country>/food-truck-pre-order-system`, `/<country>/food-truck-online-ordering` and `/<country>/food-truck-kitchen-display-system`
exist for every live country, in its language. The address is the same English words everywhere, as the brief names it.

- **One module:** `app/(public)/(site)/_solution/solution-page.tsx`. Each page has a router route and a `[country]` re-export, as
  /product-information does.
- **Words:** `solutionPages.*` and `seo.*`.
- **Gating:** every item uses the same data and gates as the product page:
  - delivery on the online ordering page only where offered;
  - printing and the apps only where the apps are;
  - plan names from `plan_features`;
  - the pricing line from the plan rows. Its card-fee sentence appears only where online card payments are offered.
- **Call to action and links:** the call to action is the Upload my menu demo (`DemoCta`). Each page links to the other two with the
  approved link text: "pre-orders and click and collect", "your own online ordering page", "kitchen display system".
- **Canonical and hreflang:**
  - self-referencing canonical (`/uk/food-truck-…`);
  - hreflang for all 210 live countries, keyed by each page's own country as fixed in site-accuracy-fixes;
  - x-default is the router address.
- **Linked from:**
  - the product information page ("Official pages");
  - /features and /faq, on a line under the product information link with each page's name.
  - **Not** from the landing or the footer (the harness checks).
- **Routing:** `MarketingPage`, `ROUTER_PATH(S)`, `countryPageOf`, `proxy.ts countryShaped`, `ONE_SEGMENT_ROUTES` and the visitor
  paths are updated.
  - /food-truck-pre-order-system redirects (302) to the visitor's country page.
  - A non-HatchGrab host gets 404, and so does an unknown country (/zz/…).
- **UK pages as built:** every line of section 5 appears, with the two items reworded in §1.

---

## 6. Structured data

All 8 UK pages were checked against the schema.org vocabulary (types and properties): all are valid.

| Page | JSON-LD |
|---|---|
| /uk, /uk/features, /uk/product-information, the three new pages | Organization (legalName HatchGrab Ltd), WebSite, SoftwareApplication |
| /uk/faq | Organization, WebSite, FAQPage (34 pairs = the visible text) |
| comparison page | unchanged; its FAQPage has 6 pairs = the visible text |

- The SoftwareApplication description is the standard definition (section 1).
- Its offers are the UK's plans from data: Pay as you go 0.00 GBP, Pro 29.00 GBP, Unlimited 69.00 GBP. On the new pages they point to
  /uk/product-information#pricing.
- There are **no ratings and no reviews** on any page.

---

## 7. Load, caching, sitemap, llms.txt

**Pages**
- The three pages are built ahead like /product-information:
  - `revalidate = false`;
  - built at deploy for the 8 busiest countries, on first visit for the rest;
  - kept until the marketing tags change.
- On localhost they are served `x-nextjs-cache: HIT`, `s-maxage=31536000`. **No per-request database read.** Their plans, countries and
  app flags come through the tagged shared cache.
- The FAQ reads the terminal brands inside its cached page computation. In the shared cache that read is strict, so a failed read is
  never kept.

**Sitemap**
- 0.011 s cold, then 0.003 s twice; 337 KB.
- 1,970 URLs: 210 each for the three new pages and the product page.
- New entries are monthly, priority 0.7. Their lastmod is the latest of `SOLUTION_PAGES_UPDATED`, the plan data and the country row.

**/llms.txt**
- It opens with the standard definition.
- It lists the three pages for every country ("United Kingdom — food truck pre-order system: …").

---

## 8. Tests

- **New harness:** `scripts/seo-wording-2.cjs` (listed in harnesses.json) passes **42/42**. It checks:
  - the UK words against `scripts/fixtures/seo-wording-2-approved.json`;
  - every language's keys, placeholders and limits;
  - the German rules;
  - the breakeven figures;
  - the terminal brands;
  - routes, cache settings, sitemap, llms.txt and links;
  - no typed prices and no ratings;
  - the migrations.
- **`scripts/seo-wording.cjs`:** re-pinned to the v2 home/FAQ words, the standard definition and the link component; **28/28**.
- **Translations:** all 55 files passed the checker (`check2.py`: keys, placeholders, no typed digits, prices or plan names, lengths).
  The 5 unused bases are set aside as before: `_lp-seo-wording.cjs` now names 148 keys.
- **Targeted harnesses, compared with a clean clone at a89a817a.** Each difference was re-pinned to the intended change and is back to
  its earlier count:

| Harness | Why it changed | After re-pin |
|---|---|---|
| seo-fixes | the "US off" sitemap list gains the three UK pages | 82/5 (as before) |
| faq-1 | en-GB's `faq.phrases` gains terminalBrands / terminalNoBrands | 175/35 (as before) |
| faq-2 | each language has 5 phrases, not 3; the 5 unused bases keep 3 (set aside) | 162/11 (as before) |
| ai-search-1 | /llms.txt opens with the standard definition | 24/4 (as before) |
| cwv-2 | the proxy pattern and the public page list include the three pages | crashes as before at `_lp-till-pack-2` (pre-existing); the pins are ready for when that is fixed |

- **Same before and after:** faq-3, anz-1, pricing-pages, compare-de-1, compare-languages-1, site-accuracy-fixes 20/0, delivery-6 25/0.
  faq-4 and plans-data-model crash the same way in both trees ("trial-column-1-table: no trial column", pre-existing).
- **Full harness run:** 122 harnesses fail, against 143 in round 1's full run, and none of the 122 is new. Every harness whose result changed was rerun on its own in both trees (clean clone at a89a817a and this tree). All matched except **world-countries-1 and -2**: en-SG inherited the approved UK pre-order intro ("before they reach the **hatch**"), but en-SG has avoided "hatch" since 1 November. en-SG now has its own line, "before they reach the **truck**" (`messages/en-SG.json`), and world-countries-1's en-SG key count was re-pinned from 28 to 29. Both are back to the baseline: 162/16 and 43/4. The rest fail identically in both trees (pre-existing): france-1/-notes-1/-receipts-1, compare-no-system, enquiries-backend-1, languages-1, batch-reservation-edit-lock, printing-escpos-identity, add-order-refresh(-inputs) (compile), schedule-graphics-places (stale anchor). The remaining changes from round 1's list were passes or compiles that had failed under load in round 1. After the commit, till-pack-4 I7 passes again (it fails only while messages/ has uncommitted changes).
- `tsc` is clean, and `next build` passes.

---

## 9. Files

- **New:**
  - `lib/solution-pages.ts`, `lib/card-terminals.ts`, `lib/card-terminals-server.ts`
  - `app/(public)/(site)/_solution/solution-page.tsx`
  - six route files (three pages × router and `[country]`)
  - `lib/i18n/catalog/solutionPages.ts`
  - `scripts/seo-wording-2.cjs`, `scripts/fixtures/seo-wording-2-approved.json`
  - the two migrations
- **Changed:**
  - `lib/seo-meta.ts`, `lib/plan-offer.ts` (`'easy'` rounding)
  - the product information page and its CSS
  - `components/public/ProductInfoLink.tsx`; /features and /faq (the call only)
  - `lib/faq/live-values.ts`, `lib/faq/public.ts`, `lib/admin/faq-store.ts`
  - routing: `lib/marketing-country.ts`, `proxy.ts`, `lib/top-level-routes.ts`, `lib/visitor-country.ts`
  - `lib/sitemap-hatchgrab.ts`, `lib/llms-text.ts`
  - `messages/*.json` (56 files) and the generated `messages/ns/**` and catalogs
  - `messages/en-SG.json`: one override, "reach the truck" (§8)
  - re-pinned harnesses (§8), including world-countries-1's en-SG key count
  - `docs/reference-manual.md`: V17.6, Open items 103 marked decided, new items 106–108

---

## 10. SQL that was run

**Migration `20261177_seo_wording_2.sql`** (committed a89a817a, run with `scripts/db-migrate.cjs`; one transaction, self-checks passed,
marketing caches refreshed). Its key statements:

```sql
create table if not exists public.card_terminal_brands (
  brand text primary key check (length(btrim(brand)) between 1 and 40), position integer not null,
  countries text[] not null default '{}' check (array_to_string(countries, ',') ~ '^([A-Z]{2}(,[A-Z]{2})*)?$'),
  source text not null, checked_on date not null, updated_at timestamptz not null default now());
alter table public.card_terminal_brands enable row level security;
revoke all on public.card_terminal_brands from anon, authenticated;
insert into public.card_terminal_brands (brand, position, countries, source, checked_on) values
  ('SumUp', 10, array[/* 36 countries */], '…', '2026-12-22'),
  ('Zettle', 20, array['DE','DK','ES','FI','FR','GB','IT','MX','NL','NO','SE'], '…', '2026-12-22'),
  ('Square', 30, array['AU','CA','ES','FR','GB','IE','JP','US'], '…', '2026-12-22')
on conflict (brand) do nothing;
update public.faq_items set answer_en = '…', updated_at = now(), updated_by = 'seo-wording-2'
 where id in (…5007, …5011, …5012);   -- one statement each, full text in the file
update public.faq_items set question_en = 'Does it work for pizza vans, burger vans, coffee vans and other food trucks?',
  answer_en = '…', updated_at = now(), updated_by = 'seo-wording-2' where id = 'fa000002-0000-4000-8000-000000005010';
```

**Read-only checks through the Supabase MCP:**
- competitors (Square, SumUp, Zettle) and their comparison countries;
- the events table's columns;
- plans and plan_features;
- the FAQ rows;
- after the migration: the changed rows and the brands table (3 rows, RLS on).

## Undo (only if Dominic asks)

```sql
begin;
update public.faq_items set answer_en = 'Yes. The kitchen app is on Google Play for Android tablets and on the App Store for iPad.', updated_by = 'seo-wording', updated_at = now() where id = 'fa000002-0000-4000-8000-000000005007';
update public.faq_items set answer_en = 'Yes. Customers scan your QR code at the truck to order on their phone, so the queue moves faster.', updated_by = 'seo-wording', updated_at = now() where id = 'fa000002-0000-4000-8000-000000005011';
update public.faq_items set answer_en = 'HatchGrab charges {payg.fee} on online orders on {payg.name}, or a monthly plan with no commission on {unlimited.name}. See [the comparison page]({comparison.url}) for prices, fees and sources.', updated_by = 'seo-wording', updated_at = now() where id = 'fa000002-0000-4000-8000-000000005012';
update public.faq_items set question_en = 'Does it work for burger vans, coffee vans and street food stalls?', answer_en = 'Yes. HatchGrab suits any mobile food business that serves from a hatch, truck, van or stall.', updated_by = 'seo-wording', updated_at = now() where id = 'fa000002-0000-4000-8000-000000005010';
-- only if 20261178 has run:
update public.faq_items set answer_en = 'Yes. HatchGrab works alongside the card terminal you already use for walk-up customers. Walk-up orders never carry a HatchGrab fee.', updated_by = 'seo-wording', updated_at = now() where id = 'fa000002-0000-4000-8000-000000005003';
drop table if exists public.card_terminal_brands;
commit;
```

Revert the code first: the new code reads `card_terminal_brands` tolerantly (a missing table means no brands), so it would survive the
undo, but the card machine answer's `{terminal.keep}` needs the new code.
