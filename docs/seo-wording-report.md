# seo-wording — report (22 December 2026)

Dominic's approved SEO and AI wording (`~/Downloads/hatchgrab-seo-wording.md`) is now on the site, on branch `batch-2`. It was
tested on localhost only and **is not deployed**. Migration `20261176` is committed (b52d0692) and run. The code is committed in
one commit after b52d0692 (not pushed). The reference manual is now **V17.5**.

No span of the brief arrived garbled, and no two instructions contradicted each other.

**What Dominic needs to decide:** §3.3, what to do with the four FAQ drafts. The answer needs no new code.

---

## 1. The fact check (section 5), and the wording it changed

Each fact was checked against the code and the live database.

| # | Fact | Verdict | What changed |
|---|---|---|---|
| 1 | Kitchen screen runs in a browser as well as the iPad and Android apps | **True.** The kitchen screen is the web dashboard; the native apps wrap it. | Product page: "in a web browser and in the iPad and Android apps" (approved: "(iPad and Android apps)"). Caveat: `ios_app_available` is true in all 210 countries, but the App Store covers 152 territories (already in the manual). |
| 2 | Items are marked sold out automatically when stock runs out | **True**, for items with a stock count. | None. |
| 3 | Losing signal pauses online ordering while walk-up orders carry on | **Partly true.** Online ordering pauses only if the truck has switched on offline protection, which is off by default. Walk-ups carry on offline only in the native apps. | FAQ #4 reworded: "If you switch on offline protection, HatchGrab pauses online ordering when you lose signal, so no order is missed. {apps.offline} Online ordering starts again when signal returns." `{apps.offline}` is the existing apps-only sentence. Kept as a **draft** (§3.3). |
| 4 | Allergen display is live for customers | **True.** Customers see it on the order page. Where a truck shows allergens as a card notice instead of per dish, it is still "allergen information". | FAQ #6: "customers see **allergen information** before they order" (a draft, §3.3). |
| 5 | Private events can be limited to invited customers | **True** (private link and token). | None. |
| 6 | Meal deals are priced automatically for customers and the kitchen | **Partly true.** The truck sets the deal price. Customers choose the deal, and the kitchen can add it to walk-up orders. Nothing is "priced automatically". | FAQ #9: "Yes. Build meal deals from your menu at a price you set. Customers can choose them when they order, and you can add them to walk-up orders too." |
| 7 | Customers can scan a QR code at the truck to order | **True.** A plain QR code is on every plan; the branded QR code is not on Pay as you go. | None. |
| 8 | The UK comparison page includes Hatches Up | **True.** The live page lists HatchGrab, Ordea, What The Truck, Hatches Up and Square. Hatches Up's only comparison entry is GB. | None. |
| 9 | Delivery is shown only in countries where it works | **True** (`deliveryOffered`; GB only today). | None. |
| 10 | Every feature on the product page is live, on the plans stated | **Partly true.** See the next four rows. | |
| 10a | "times are limited to what the kitchen can cook" | Kitchen capacity is blank by default, so times are limited only when the truck sets a limit. | "Customers choose a collection time, and **you can limit** the times offered to what the kitchen can cook." |
| 10b | "Kitchen ticket printing (Pro and Unlimited)" | Printing exists only in the apps. | "Kitchen ticket printing **in the iPad and Android apps** (Pro and Unlimited)". Shown only where the apps are. |
| 10c | "Social media schedule graphics" (no plan named) | Not on Pay as you go (`plan_features`). | "… (Pro and Unlimited)". The plan names come from data. |
| 10d | Delivery and WhatsApp | Pro and Unlimited, from data. | The plans are named from `plan_features`. Delivery appears only where `deliveryOffered`; WhatsApp only while WhatsApp replies are live. |

**Other wording changes**

- **FAQ #1 ("pre-order").** "pay online" is wrong where customers pay at the truck. It is now two rows that ask the same question. One shows only where online card payments are offered and says "pay online". The other shows only where customers pay at the truck and leaves "pay online" out.
- **FAQ #7 ("Android")** shows only where the apps are offered (`show_in = 'apps'`).
- **"Free trial, no card needed"** was confirmed: the trial exists in the plan catalogue, and the signup asks for no card. **"Walk-up orders never carry a HatchGrab fee"** was confirmed: billing counts web orders only.
- **Nothing is charged today.** `billing_enabled` is false platform-wide, so the fees stated are the published prices, not current charges. This is unchanged and is the same wording as the pricing pages.

---

## 2. Page titles and descriptions (section 1)

There is one function for this: `lib/seo-meta.ts seoMeta(page, settings, { vendor })`. It covers the landing, /features, /faq, the
comparison page, and the new product information page. All the words are in a new `seo` message namespace.

**UK, from the built pages on localhost:**

| Page | Title (characters) | Description (characters) |
|---|---|---|
| /uk | Food Truck Online Ordering & Pre-Order System \| HatchGrab (57) | Online pre-orders and click and collect … Try it free. (149) |
| /uk/features | Food Truck Ordering Features & Plans \| HatchGrab UK (51) | Pre-orders, collection times, … Compare every plan. (142) |
| /uk/faq | Food Truck Ordering System FAQ \| HatchGrab UK (45) | Answers on pricing, fees, … street food vans. (130) |
| /uk/comparison/food-truck-ordering-system | Food Truck Ordering Systems Compared (UK) \| HatchGrab (53) | Prices, fees and features of UK …, including Hatches Up, … (126) |
| /uk/product-information | HatchGrab product information (UK) (34) | HatchGrab is online ordering … Features, plans and prices for HatchGrab UK. (148) |

All four approved pairs match the wording file character for character.

**Every live language and country**

- The translations cover the **54 language bases** the switched-on countries use, plus overrides for en-US (pickup and food carts) and es-MX.
- Each was written from the terms people search for in that language, not word for word. Examples:
  - de: "Foodtruck-Bestellsystem & Online-Vorbestellung"
  - fr: "Logiciel de commande en ligne pour food truck"
  - ja: "キッチンカーのモバイルオーダー・事前注文システム"
  - nl: "Online bestelsysteem voor foodtrucks"
- `{country}` is the country's own short name. Where a title would reach 60 characters with the name in it, the same words are used without the name.
- The features and FAQ descriptions mention delivery only where delivery is offered.
- The comparison description names a competitor only where the new `comparison_country_copy.meta_vendor_id` names one and the page shows it as a column. Only GB has one (Hatches Up).
- `scripts/seo-wording.cjs` checks every language against every live country name in that language: **no title reaches 60 characters and no description reaches 155**.
- **The 5 unused bases** (fil-PH, hi-IN, ta-LK, ur-PK, vi-VN) are not translated, by the same rule as the France work: no switched-on country uses them.

**The landing page:** only its head changed. Its visible text on localhost is identical to live www.hatchgrab.com/uk: 666 lines, no
difference. There is no new link, copy, layout or footer change.

---

## 3. FAQ (section 2)

### 3.1 How it was added
The entries were added through the FAQ tables (`faq_items`) by migration `20261176`, with English as the source. The existing hourly
translator writes the other languages. Nothing is hard-coded on the page.

Two small additions to the FAQ setup:

- **`show_in = 'country:<CC>'`.** A question can be shown in one country only. The Hatches Up question uses `country:GB`. Admin › FAQ offers it as "Only in <country>".
- **Links in answers.** An answer may contain `[words](https://www.hatchgrab.com/…)`. The page shows a link, and the FAQPage JSON-LD carries the plain words. A new token, `{comparison.url}`, is the country's live comparison page. If a country has none, the question is hidden there.

### 3.2 The rows (13)

**Published (9):**

| id (…) | Section | Shown in | Question |
|---|---|---|---|
| 5001 | Getting started | card_payments | Can customers pre-order from my food truck? (with "pay online") |
| 5101 | Getting started | pay_at_truck | Can customers pre-order from my food truck? (without) |
| 5003 | Getting started | all | Can I keep my card machine? |
| 5007 | Getting started | apps | Does HatchGrab work on Android? |
| 5008 | Orders and payments | all | Can I use HatchGrab at festivals and private events? |
| 5009 | Orders and payments | all | Can I offer meal deals? (reworded, §1 row 6) |
| 5011 | Reaching customers | all | Can customers order by scanning a QR code? |
| 5010 | About HatchGrab | all | Does it work for burger vans, coffee vans and street food stalls? |
| 5012 | About HatchGrab | country:GB | How does HatchGrab compare with Hatches Up? (links to /uk/comparison/food-truck-ordering-system; the fee and plan names come from data) |

**Drafts (4).** Each asks what a published question already asks:

| id (…) | Question | Already published as |
|---|---|---|
| 5002 | Can I limit how many orders come in at once? | …0012 |
| 5004 | What happens if I lose signal? (reworded, §1 row 3) | …0014 |
| 5005 | Can I take delivery orders? (shown in: delivery) | …de01 |
| 5006 | Does HatchGrab show allergens? | …0016 |

### 3.3 Question for Dominic: the four drafts
Publishing them as they are would put two answers to the same question on one page. Choose one:

- **A** — publish them beside the old ones;
- **B** — publish them and archive the four old ones;
- **C** — keep the old ones and leave the drafts unpublished.

All three are a few clicks in Admin › FAQ.

### 3.4 What production shows now (the database is shared)
- **Live www.hatchgrab.com/uk/faq already shows the 7 new English entries that apply to the UK.** This was checked on the live site after the migration refreshed the marketing caches.
- **Hatches Up is hidden in production until this code is deployed.** The deployed code does not recognise `country:GB` and hides such a question everywhere.
- **Other languages.** Under the freshness rule, an untranslated question is hidden in that language. The translator has not run since the entries were published at 09:52 GMT; its last run was 09:13. GitHub runs the "hourly" schedule only every few hours (the last six runs were 4–8 hours apart). The next run translates all 9 published entries into every enabled language.
- **The translator translates every published entry into every language, whatever its `show_in`.** So the GB-only Hatches Up entry and the delivery-only entries are translated everywhere but shown only where their rule allows. This costs a few cents a run and nothing visible changes (manual Open items 105).

Verified on localhost (UK):
- /uk/faq shows all 9 applicable entries, the Hatches Up answer links to the comparison page, and the product-information link is present.
- Hatches Up is absent on /ie/faq, /us/faq and /de/faq.

---

## 4. Product information page (section 3)

`/<country>/product-information` is built for every switched-on country (210 in the sitemap) from the same data as the pricing cards:
- prices from `offerPlans`;
- features from `plan_features` plus each country's own gates (delivery, WhatsApp, the apps).

A feature that only some plans have names those plans; a feature that no offered plan has is left out. Nothing is hard-coded.
The `seo-wording.cjs` harness checks the page's code for typed prices.

**The UK page, as built:**
- **Header:** "HatchGrab: product information", then the intro, then "Company: HatchGrab Ltd, United Kingdom" and "Website: https://www.hatchgrab.com".
- **What HatchGrab does:** 12 items, worded as in §1 rows 10a–10d.
- **Prices (United Kingdom):**
  - Pay as you go: 0.99%
  - Pro: £29 with £4,000 included, then 0.99%
  - Unlimited: £69, no fee
  - then: walk-ups never carry a fee; card processing is charged separately (shown only where online card payments are offered); free trial, no card needed.
- **What HatchGrab is not**
- **Official pages:** features, FAQ, comparison (the comparison link appears only where that page is live).
- **"Last updated: 22 December 2026".** This is the latest of the country's price, feature and settings changes and `PRODUCT_INFO_UPDATED`. Move that constant when the page's own words change (Open items 104).

**Links to it:** from /features and /faq only, as a small centred link: "HatchGrab product information: features, prices and company
details". There is **no** link from the landing or the footer. The page is also listed in the sitemap (monthly, priority 0.6) and in
/llms.txt.

---

## 5. Structured data

| Page | JSON-LD |
|---|---|
| /uk (landing) | Organization (legalName **HatchGrab Ltd**), WebSite, **SoftwareApplication** |
| /uk/features | Organization, WebSite, SoftwareApplication (offers → /uk/features#…) |
| /uk/faq | Organization, WebSite, **FAQPage** (34 pairs = the visible text exactly) |
| Comparison page | Organization, WebSite, WebPage, BreadcrumbList, FAQPage (6 pairs = visible), ItemList (unchanged) |
| /uk/product-information | Organization, WebSite, SoftwareApplication (offers → #pricing) |

- **SoftwareApplication.** Its description is the approved short description (section 4), in the page's language. Its offers are the country's plans from the same data: on /uk these are Pay as you go 0.00 GBP, Pro 29.00 GBP and Unlimited 69.00 GBP.
- **No ratings and no review counts** appear anywhere.
- **Validity:** every block on the five UK pages was checked against the schema.org vocabulary (types and properties). All are valid, and both FAQPage blocks match the visible questions and answers word for word.

---

## 6. Load, caching and the sitemap

**Pages** (`next build` + `next start` on localhost, Host www.hatchgrab.com):
- The landing, /features, /faq and the product page are all prerendered (`●`), with no revalidate timer.
- They are served from the cache (`x-nextjs-cache: HIT`, `s-maxage=31536000`), so **no database read per request**.
- They refresh through the existing marketing tags when plans, countries or the FAQ change.
- The plan dates behind the product page's lastmod are cached with `revalidate: false` plus the countries and plans tags.

**Sitemap:** **0.011 s** cold, then 0.003 s and 0.004 s; 221 KB; 1,340 URLs, 210 of them product-information. That is well under
2 seconds.

**Database:** there are no new per-request queries. The only new column read, `meta_vendor_id`, is fetched with the comparison page's existing read.

---

## 7. Tests

**New harness:** `scripts/seo-wording.cjs` is listed in `scripts/harnesses.json` and passes **28/28**. It checks:
- the approved UK words exactly;
- the limits in every language for every live country name;
- `country:GB` FAQ entries and answer links;
- the landing has no new link, and /features and /faq link to the product page;
- the routes and the sitemap;
- no ratings;
- the migration.

**Full harness list:** run before (clean clone at b52d0692) and after (this work). Because of earlier failures, 141 harnesses already
failed before this work. Every harness whose result differed was then rerun on its own on both trees. What was left:

| Harness | Why it changed | Action |
|---|---|---|
| seo-fixes | the sitemap now lists /uk/product-information | re-pinned; back to 82/5 as before |
| cwv-2 | proxy's country-page pattern and the public page list now include product-information | re-pinned |
| faq-1 | lib/faq has 9 files (links.ts) | re-pinned |
| faq-2, faq-3 | the 5 unused bases lack the 58 new keys | added to the existing set-aside list (`_lp-seo-wording.cjs`), as with the France keys |
| faq-3, faq-4, compare-de-1, compare-languages-1 | comparison and FAQ titles now come from the `seo` namespace | re-pinned (see the note after this table) |
| inbox-1, inbox-2, enquiries-backend-1 | they failed to compile, because the FAQ code imported `lib/comparison-server` (a JSX type) | **fixed in code**: `comparisonPath` moved to `lib/comparison-path.ts`; all three are back to their earlier results |
| till-pack-4 I7 | counts any uncommitted change to `messages/`, so it clears once this work is committed | none |

**Note on the re-pins:** a harness bundle cannot format a message that takes values (`INVALID_MESSAGE`; seo-fixes already hit this).
Those checks now confirm that the page reads `seoMeta`. The words themselves are checked by `seo-wording.cjs` and on the built pages.

Every other difference between the two full runs was noise from running both at once: compile and temp-file failures that went
both ways and went away when rerun on their own.

**Also:** `tsc` is clean. `docs/delivery-1/card-dashboard.html` and `docs/forecast-3/outlook-example.json`, which the harness runs
rewrote, were restored.

---

## 8. Files

- **New:**
  - `lib/seo-meta.ts`, `lib/software-app-ld.ts`, `lib/comparison-path.ts`, `lib/faq/links.ts`
  - `components/public/ProductInfoLink.tsx`
  - `app/(public)/(site)/product-information/` (page + css), `app/(public)/[country]/product-information/page.tsx`
  - `messages/*`: `seo` and `productInfo` in 57 files, plus the generated `messages/ns/**` and `lib/i18n/catalog/{seo,productInfo}.ts`
  - `scripts/seo-wording.cjs`, `scripts/_lp-seo-wording.cjs`, `scripts/fixtures/seo-wording-names.json`
- **Changed:**
  - the landing, features, FAQ and comparison page modules (metadata, link, JSON-LD);
  - `lib/structured-data.ts` (offer URL, FAQ answer parts);
  - the FAQ modules (`live-values`, `check`, `public`, `admin/faq-store`, `FaqDetails`);
  - `lib/comparison(-server).ts` (meta_vendor_id, the comparisonPath re-export);
  - routing (`marketing-country`, `visitor-country`, `top-level-routes`, `proxy.ts`);
  - `lib/sitemap-hatchgrab.ts`, `lib/llms-text.ts`;
  - `docs/reference-manual.md` (V17.5: changelog, Open items 103–105);
  - re-pinned harnesses (§7).

---

## 9. SQL that was run

**Migration `20261176_seo_wording.sql`** (committed b52d0692, run with `scripts/db-migrate.cjs`; one transaction, self-checks
passed). Its key statements:

```sql
alter table public.faq_items add constraint faq_items_show_in_check check (
  show_in = 'all' or show_in = 'apps' or show_in = 'card_payments' or show_in = 'pay_at_truck' or show_in = 'delivery'
  or show_in ~ '^plan:[a-z][a-z0-9_]*$' or show_in ~ '^country:[A-Z]{2}$');
alter table public.comparison_country_copy
  add column if not exists meta_vendor_id uuid references public.competitors(id) on delete set null;
update public.comparison_country_copy set meta_vendor_id = 'fbbf6c37-2dd0-5f11-9e68-a0be5d563629'
 where country_code = 'GB' and meta_vendor_id is null;
insert into public.faq_items (id, section_id, position, question_en, answer_en, show_in, status, published_at, updated_by) values
  -- 13 rows, ids fa000002-0000-4000-8000-00000000{5001,5101,5003,5007,5008,5009,5011,5010,5012} published,
  -- {5002,5004,5005,5006} draft — full text in the file
on conflict (id) do nothing;
```

The **read-only checks** went through the Supabase MCP. These were:
- the FAQ items and sections;
- the plans, plan_prices and plan_features columns, and the GB prices;
- plan features;
- the faq_items constraints;
- the comparison tables, GB comparison entries and Hatches Up entries;
- country names per language;
- section positions;
- the enabled locales;
- after the migration, the 13 rows, the CHECK and the GB vendor;
- today, the translation status of the new rows (none yet) and the translator's last write (17 Dec).

## Undo (only if Dominic asks)

```sql
begin;
delete from public.faq_translations where item_id in (select id from public.faq_items where updated_by = 'seo-wording');
delete from public.faq_items where updated_by = 'seo-wording';
alter table public.comparison_country_copy drop column if exists meta_vendor_id;
alter table public.faq_items drop constraint faq_items_show_in_check;
alter table public.faq_items add constraint faq_items_show_in_check check (
  show_in = 'all' or show_in = 'apps' or show_in = 'card_payments' or show_in = 'pay_at_truck' or show_in = 'delivery'
  or show_in ~ '^plan:[a-z][a-z0-9_]*$');
commit;
```

Run the undo **only after** reverting the code: the new code reads `meta_vendor_id` with `select('*')`, so it would survive, but the
Hatches Up question would be lost.
