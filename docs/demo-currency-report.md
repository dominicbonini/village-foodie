# demo-currency — report

23 Dec 2026 · branch `batch-2` · localhost only, **not deployed, not pushed** · reference manual **V17.9** · no migration.

No span of the brief arrived garbled and no instruction contradicted another. Two readings are noted in §7 (the "FCFP" symbol, and what "demand data" means); neither needed a stop.

## 1. Summary

The menu reader now reports the currency a menu prints, with a short piece of evidence, and a country hint when the menu itself names a place. A new landing-page demo is built in a country that uses the menu's currency, with prices exactly as printed. When the currency can't be used, or the prices are wildly out of range, the demo keeps the visitor's country and shows the dishes with no price (0, the reader's own "price unclear"). It never converts a price and never shows one 100× too high. The decision is stored with the demo and shown in Admin › Demos.

Manage › Import menu runs the same check but only logs it; a real truck's currency is never touched.

Demo **pnksj3** was still active (it expires 29 Dec), so it has been moved from FR/EUR to **NC/XPF**, keeping its prices. Its 22 pizzas now read "2 200 FCFP" … "3 400 FCFP".

Results:
- the CFP-franc menu builds in **NC / XPF at 2200–3400** with `?country=FR`, `?country=NC` and no country;
- the ordinary GB menu and the euro menu are unchanged;
- the live localhost test passes **26/26**;
- the new offline harness passes **48/48**;
- tsc is clean;
- the related harnesses are compared with HEAD in §6.

## 2. Step 1 — diagnosis (read-only)

**The demo.** pnksj3 matched the truck id, not the slug or a token:

| Field | Value |
|---|---|
| Truck | `demo-pnksj3gkv1t4ppgvwn7x9zfdwb` ("Demo Kitchen (pnksj3)") |
| Slug | `demo-qydpeqae11fe69xm9t9ypqbd9v` |
| Country / currency / zone | **FR / EUR / Europe/Paris** |
| Menu currency in effect | EUR (FR's menu currency) |
| Created | 22 Dec 2026, 23:22:48 UTC (00:22 in Paris, 10:22 in Nouméa) |
| Session | landing demo, laptop, no email given, expires 29 Dec 23:22 UTC, not claimed |
| Stored extraction | `upload`, 22 items, one category ("Pizza") |
| Orders | 2 (one cancelled, one ready), each total 2200, currency EUR |

**Demo events:**
- `build_started` 23:22:47.9 (unnamed);
- `build_ok` 23:22:54.1, so the text build took about 6 seconds;
- `menu_viewed` 23:22:59.9;
- `order_placed` 23:23:31.9.

**Items as stored** (all "Pizza", euros):

| Price | Items |
|---|---|
| 2200 | Margherita, Anchois, Jambon, Reine, Royale, Hawaienne, Flamenkuche |
| 2400 | Vegetarienne, Poulet Crispy, 4 Fromage, Campagnarde, Royale Creme, Reine Creme, Kebab Poulet |
| 2500 | Calzone, Chevre Miel, Pepperoni |
| 2600 | Fruits De Mer, Fruits De Mer Creme |
| 3400 | **Crevette Fruits De Mer (Pizza Creme)**, Pcaledonienne, Saumon Fume Fruit De Mer |

The old reader appended the section heading "Pizza Creme" to a dish name, and kept "Pcaledonienne" glued together.

**How the country was chosen.** Nothing records it: `demo_events` holds only the id, step, source and time, and no cookie or IP is logged anywhere. What the code allows:
- The upload pop-ups post no country (`UploadPopup.tsx` / `DemoModalBody.tsx` send `FormData` to `/api/demo` with no `?country`).
- So the country came from **the `hg_country` cookie or `x-vercel-ip-country`**, the first one that names a switched-on country (`visitorCountryCodeOf`).
- **NC is switched on (XPF), so a request that Vercel placed in New Caledonia would have built an NC demo.**
- The most likely reasons, in order:
  1. the request was placed in France: a VPN, a mainland visitor, or a New Caledonian / Polynesian address that geolocates to France (some Pacific ranges are registered in France);
  2. a France cookie, from choosing France in the country menu earlier or arriving through a `?country=FR` link.
- Opening `/fr` by its address does **not** set the cookie.
- The time of day (10:22 in Nouméa, 00:22 in Paris) leans Pacific, but it proves nothing.

**A related gap (open item 118, not built):** the demo never uses the country page it was started from. A visitor on `/nc` with a French IP or a France cookie still gets a French demo. Fixing it needs the pop-ups to send the page's country, which is a landing-component change, so it was left out.

## 3. Step 2 — the menu reader (`lib/menu-extract.ts`)

**The prompt.** One block of rules was added after "If price is unclear or missing, use 0", plus two keys in the response format. Nothing else in the tuned prompt changed (noted in the file's header). The block:
- **Prices as printed, never converted.** Space, narrow-space, dot or comma thousands ("2 200" = 2200; "2.200"/"2,200" = 2200 in a no-decimals currency); a decimal comma is a decimal ("9,50"); stray dashes and leaders ignored ("—2 200 F", "origan—-2 500 F").
- **`menu_currency` {code, printed, evidence}.** `code` only when the menu shows it unambiguously. A bare franc ("F", "FCFA", "F CFA", "CFA", "Fr", "francs") or a shared symbol ("$", "kr") is left null, with the symbol in `printed`.
- **`country_hint`.** Only when the menu names a place, or a dish tied to one, even glued into a name ("PCALEDONIENNE"); never from the language alone.
- **Glued names** are split into name and description ("MARGHARITACoulis de Tomate…").
- **A line with no price** that introduces dishes ("PIZZA CREME") is a section heading, never an item.

**What the extraction returns:** `menu_currency_read: { code, printed, evidence, countryHint }`, shape-checked.

**The place-word backstop.** On the first live run the model **missed "Calédonienne" inside "PCALEDONIENNE"** and gave no hint. Two things were added:
- an example in the prompt;
- a small documented list of place words (`lib/menu-currency.ts` `PLACE_WORDS`), searched in the menu's own words (accents and case ignored) only when the model gives no hint.

The list covers only the countries a franc could belong to: NC (caledoni, noumea), PF (tahiti, polynesi, papeete, bora bora, moorea), WF, and the switched-on XOF/XAF countries. It holds place names only; "marquis" was dropped because of "marquise au chocolat". A hint counts only when exactly one country is named.

**Franc resolution** (`resolveMenuCurrency`, in the brief's order):
1. an explicit code on the menu ("XPF", "XOF", "XAF", and "FCFP"/"CFP", which is the CFP franc's own abbreviation);
2. the visitor's **IP** country (`x-vercel-ip-country`, not the cookie), if its currency is in the family;
3. the menu's country hint, if its currency is in the family;
4. otherwise null and **uncertain, with no guess**.

"CHF", "SFr" and "Fr." mean CHF. For any other symbol the model's code is used. A model's code for a bare franc is ignored, because the family rule is the only way to a franc.

**"Price currency suspect"** (`isPriceSuspect`, documented in the code and the manual):
- It applies only when no currency was detected, and the median of the priced dishes is above **100 × a typical dish**.
- A typical dish is **one third of HatchGrab's Pro plan monthly price in the truck's country**. That is the one price every switched-on country has, already set to the local price level.

| Truck country | Pro price | Typical dish | Suspect above |
|---|---|---|---|
| FR | €29 | €9.67 | €967 |
| GB | £29 | £9.67 | £967 |
| NC | 3,490 F | 1,163 F | 116,333 F |
| JP | ¥1,980 | ¥660 | ¥66,000 |

I chose this over `country_benchmarks.meal_minor` because that table covers only 24 of the 115 currencies of switched-on countries.

## 4. Step 3 — what a demo does (`lib/provision-demo.ts`, `app/api/demo/route.ts`)

`applyMenuCurrency` runs between extraction and commit. `planDemoCurrency` decides:

| Case | Action |
|---|---|
| Menu currency known, different from the truck's, used by a switched-on country, new landing demo | **move** |
| …the same, but an outreach demo (the admin chose the prospect's country) or a rebuild | **unprice** (`currency_not_moved`) |
| Currency known but not supported, or no switched-on country uses it | **unprice** (`currency_unusable`) |
| No currency detected and "suspect" | **unprice** (`price_suspect`) |
| Otherwise (including an uncertain franc with sane prices) | keep, exactly as before |

**Where a demo moves to** (`demoCountryForCurrency`), in order:
1. the visitor's IP country, if it uses the currency;
2. the menu's country hint, if it uses it;
3. the switched-on country using it with the most **HatchGrab demand data**: discovery trucks plus real (non-demo) trucks in that country (there is no "demand data" table; see open item 123);
4. the first such country alphabetically.

For XPF, NC, PF and WF all have zero today, so the order is hint, then NC.

**A move** (`lib/demo-move-country.ts`):
- Refused unless the truck has a `demo-` id and a demo session.
- Rewrites exactly what `provisionTruck` derived from the country: `trucks.country`, `.currency` (the country's menu currency) and `.timezone` (its default zone).
- Renames the first van when it still has the old language's default name ("Van 1" → "Camion 1"; seen on the GB→NC test).
- Moves the dishes' allergens into the new country's list (`allergensIn`): "Dairy" → "Milk"; a label with no counterpart, such as molluscs in the Codex list, is kept, so nothing the menu stated is dropped.
- If a move fails, the demo is unpriced instead.

**Unprice.** Every price and option up-charge is committed as 0, which is the reader's existing "price unclear" value and how a demo already treats a price it couldn't read. Nothing is shown in the wrong currency. I chose this as the safest existing behaviour.

**What is stored.**
- `demo_sessions.extraction` keeps the **raw prices as printed**, plus `menu_currency: { check, plan, note, at }`. The signup carry therefore still has the real numbers (open item 121).
- The result carries `menuCurrency`.
- `/api/demo` logs any move or unprice.

**Admin › Demos** (`app/api/admin/demos/route.ts`, `components/admin/DemosTab.tsx`) shows a line under the country:
- "Moved: menu in XPF" (blue), or
- "Prices hidden: price currency suspect / menu currency not usable / menu in another currency" (amber),
- with the full decision line on hover.

This is admin-only wording. No new demo event was added, so no migration was needed: the flag lives on the stored extraction.

**`/api/demo`** passes `followMenuCurrency: true` and `ipCountry: x-vercel-ip-country`. The outreach builder (`/api/admin/provision-demo`) and the return visit pass neither, so they never move; a mismatch there shows in the result's warnings.

**Manage › Import menu** (`app/api/manage/process-menu/route.ts`) runs the same check. On a mismatch, an unresolved franc or a suspect menu it **logs** `[menu-currency] import on <truck>: …` (Vercel logs). The truck is never written and nothing is converted. The response gains only the reader's `menu_currency_read`, which the review screen ignores. An operator-visible warning is open item 119, with suggested wording.

## 5. Step 4 — the existing demo, corrected

pnksj3 was active (expires 29 Dec 23:22 UTC, not retired or claimed), so it was moved under the Step 3 rule. No IP country is recorded and the menu's hint is NC ("Calédonienne"), so it went to **NC**.

**How it was run:** one transaction, guarded on the id, the demo session and the current FR/EUR state, so a second run changes nothing. It went through the committed script `scripts/_demo-currency-fix-pnksj3.cjs` (`npx -y -p pg@8.13.1 node --env-file=.env.local …`), because the Supabase MCP is used read-only here.

**The SQL** (`$1` = `demo-pnksj3gkv1t4ppgvwn7x9zfdwb`):

```sql
update public.trucks set country = 'NC', currency = 'XPF', timezone = 'Pacific/Noumea'
 where id = $1 and country = 'FR' and currency = 'EUR'
   and exists (select 1 from public.demo_sessions s where s.truck_id = trucks.id);
update public.orders set currency = 'XPF' where truck_id = $1 and currency = 'EUR';
update public.menu_items_db set allergens = array_replace(allergens, 'Dairy', 'Milk')
 where truck_id = $1 and 'Dairy' = any(allergens);
update public.demo_sessions set extraction = extraction || jsonb_build_object('menu_currency', jsonb_build_object(
   'plan', jsonb_build_object('action', 'move', 'country', 'NC', 'currency', 'XPF'), 'note', $2::text, 'at', now()))
 where truck_id = $1 and extraction is not null and not (extraction ? 'menu_currency');
```

**Rows changed:** trucks 1, orders 2, menu items 20 ("Dairy" → "Milk"), sessions 1.

**Read back:**
- NC / XPF / Pacific/Noumea;
- 22 items at 2200–3400, unchanged;
- no "Dairy" left;
- 2 orders, currency XPF, 2200 each;
- the admin flag reads "Moved: menu in XPF".

**What the visitor sees:** the local menu API serves the same prices on an XPF truck, and French formatting writes them "2 200 FCFP". When the visitor returns, the elapsed service ends and "Start a new service" opens a fresh board in Nouméa time (lib/demo-restart.ts). The van was already "Camion 1" (France and New Caledonia share fr-FR).

## 6. Step 5 — checks (localhost only, demo trucks only)

**Live builds** (`scripts/_demo-currency-live.cjs`): real builds through a private `next dev` on :3121 in an APFS clone of this tree, with the real menu reader. Log: docs/demo-currency/live-log.txt. Result: **26/26** on the second run. The first run failed 9/26, because the model gave no hint; that is what led to the place-word backstop in §3.

| Case | Built in | Currency | Five sample items (stored) |
|---|---|---|---|
| CFP menu, `?country=FR` | **NC** (moved; hint NC) | XPF | Margharita 2200 · Anchois 2200 · Jambon 2200 · Reine 2200 · Royale 2200 |
| CFP menu, `?country=NC` | NC (kept) | XPF | Margharita 2200 · Anchois 2200 · Jambon 2200 · Reine 2200 · Royale 2200 |
| CFP menu, no country (loopback → GB) | **NC** (moved; hint NC) | XPF | Margharita 2200 · Anchois 2200 · Jambon 2200 · Reine 2200 · Royale 2200 |
| GB menu, no country | GB (kept) | GBP | Garlic Bread 5 · Margherita 9 · San Pellegrino 2.5 · Coke 2 · Pepperoni 10.5 |
| Euro menu, `?country=FR` | FR (kept) | EUR | Margherita 9 · Pain à l'ail 5 · San Pellegrino 2.5 · Coca-Cola 2 · Pepperoni 10.5 |

**Details of those builds:**
- All CFP builds have 21 items at 2200–3400. "Pizza Creme" is no longer a dish or part of a name, and the glued names are split ("Margharita" + "Coulis de Tomate ; mozzarella, huile olive, origan").
- The reader saw `printed "F"` with the evidence "prices end in 'F', values 2 200–3 400" in every CFP build.
- The stored extraction's prices equal the committed ones in every case, so nothing was converted.
- The GB→NC move renamed "Van 1" to "Camion 1" and changed "Dairy" to "Milk", keeping "Molluscs".
- The PF route (an IP in French Polynesia) can't be produced on loopback; it is covered offline.

**First run, before the backstop** (the safety net working): `?country=FR` and no country gave **unpriced** demos (FR/EUR and GB/GBP, every price 0, plan `price_suspect`). Nothing showed 100× too high.

**GB and euro menus unchanged:** both kept as built, prices as printed, plan `keep`. There was no existing menu-text fixture, so the two were written from the pizza sample in `lib/demo-templates.ts`: `scripts/fixtures/demo-menu-gb.txt` and `demo-menu-eur.txt`.

**Test trucks left behind:** the 10 demo trucks from the two runs are left for the demo cleanup sweep (24 hours, no email). Their builds count in Admin › Demos' funnel for 23 Dec. The ids are in the live log and in §9.

**Offline harness** `scripts/demo-currency.cjs` (listed in harnesses.json): **48/48**. It covers the symbol classes, the resolution order, the suspect threshold, every plan branch and the country rule, the allergen re-labelling, the place words (including "marquise" and "Salomé" negatives), and the wiring (the prompt, commit order, raw storage, move only for new landing demos, import log-only, the admin flag).

**Related harnesses:** the 55 registered harnesses that reach the menu reader, the demo routes or the demo modules were run in this tree. 43 fail, and the same 43 were run in a clean HEAD clone. Result:
- **All 43 fail at HEAD too, and with identical failing lines** (the failing lines' text was diffed for every one).
- The one difference was **us-readiness**: two checks pin the reader's prompt byte for byte to an older snapshot ("menuPrompt: byte-identical to BEFORE", "importer prompt with the GB set passed explicitly = BEFORE"). They are **re-pinned** through a new named layer, `scripts/_named-demo-currency.cjs` (`undoMenuPrompt`), which takes exactly this work's two prompt edits out and returns null if they are not there exactly once. It is applied before allergen-kitchen-1's layer, in `us-readiness.cjs` and `_us-readiness-us.cjs`. Proof: undoing today's prompt gives HEAD's prompt exactly. us-readiness is back to 36/16, the same as HEAD.
- **money-sweep-parity** also compares the prompt, but it already stops on a build error at HEAD, so its prompt check is masked. When that is fixed it will need the same layer (in its `ak1` helper), plus `prompts.extracted.menu_currency_read` as a named new key.
- The 12 that pass in this tree include demo-currency, demo-rebuild-replace, demo-reset-for-sending, demo-claim-2, demo-seed-parameters, seed-demo-grid, allergen-kitchen-1 and emails-i18n-1.

**Static checks:** tsc is clean. ESLint on the changed files shows only errors that already exist at HEAD (6 × `any` in menu-extract's old parser and 1 in DemosTab), after fixing the one `any` I added.

## 7. Decisions taken on my own (minor; closest to the brief)

1. **The typical dish is one third of the Pro monthly price** (see §3), rather than a hand-kept table or the 24-currency benchmark table.
2. **"FCFP"/"CFP" count as an explicit code (XPF).** "FCFA"/"F CFA" stay in the full family (XPF/XOF/XAF) as the brief listed them, though in fact they are never XPF. Open item 124.
3. **"Demand data"** = discovery trucks plus real trucks per country (open item 123).
4. **Unpriced means 0** (the reader's "price unclear"), applied to options too.
5. **Outreach demos and rebuilds never move.** The admin chose the prospect's country, so a mismatch there is unpriced and named in the warnings.
6. **The flag lives on the stored extraction**, not in a new demo event, so no migration was needed.
7. **The place-word backstop** was added because the model alone missed "PCALEDONIENNE". It is used only when the model gives no hint, and only for franc countries.
8. **The stored demo extraction keeps raw prices**, so the signup carry has the real numbers (open item 121).

## 8. Wording

None was built for customers or operators. Suggestions (open items):
- **119, Manage › Import review:** "These prices look like {menuCurrency}, not {truckCurrency}. Check them before saving — we never convert prices."
- **120, an unpriced demo's walkthrough:** "We couldn't tell which currency your menu is in, so prices are left blank in this demo."

Admin-only wording added: "Moved: menu in XPF" and "Prices hidden: price currency suspect / menu currency not usable / menu in another currency".

## 9. SQL run

**Read-only, through the Supabase MCP:**

```sql
select t.id, t.slug, t.name, t.country, t.currency, t.timezone, t.is_active, t.created_at,
       (t.slug ilike '%pnksj3%') slug_hit, (t.dashboard_token ilike '%pnksj3%') dash_hit, (t.id ilike '%pnksj3%') id_hit
from public.trucks t
where t.slug ilike '%pnksj3%' or t.dashboard_token ilike '%pnksj3%' or t.id ilike '%pnksj3%' or t.name ilike '%pnksj3%'
```
```sql
select s.truck_id, s.created_at, s.expires_at, s.retired_at, s.extraction_source, s.discovery_truck_id, s.first_opened_at, s.device,
       s.claimed_by_operator_id, (s.email is not null) has_email, (s.visitor_email is not null) has_visitor_email, s.menu_carry_status, s.menu_review_status,
       jsonb_array_length(s.extraction->'items') n_items, s.extraction->'categories' cats
from public.demo_sessions s where s.truck_id = 'demo-pnksj3gkv1t4ppgvwn7x9zfdwb';
```
```sql
select c.name category, i.name, i.description, i.price, i.is_active
from public.menu_items_db i left join public.menu_categories c on c.id = i.category_id
where i.truck_id = 'demo-pnksj3gkv1t4ppgvwn7x9zfdwb' order by c.name, i.name;
```
```sql
select e.event, e.source, e.at, e.demo_id
from public.demo_events e
where e.demo_id = 'demo-pnksj3gkv1t4ppgvwn7x9zfdwb'
   or (e.demo_id is null and e.at between '2026-12-22 23:17:00+00' and '2026-12-22 23:23:30+00')
order by e.at;
```
```sql
select table_name, string_agg(column_name, ', ' order by ordinal_position) cols
from information_schema.columns where table_schema='public' and table_name in ('demo_events','demo_sessions','trucks') group by 1;
```
```sql
select o.created_at, o.status, o.total, o.customer_name is not null has_name, o.event_id,
       (select count(*) from public.truck_events e where e.truck_id = o.truck_id) events
from public.orders o where o.truck_id = 'demo-pnksj3gkv1t4ppgvwn7x9zfdwb' order by o.created_at;
```
```sql
-- first try failed (no column "timezone"); the corrected query:
select country_code, enabled, currency, locale, timezones, allergen_set, name
from public.country_settings where country_code in ('NC','PF','FR','WF','CH','SN','CI','CM','GB') order by 1;
```
```sql
select currency, string_agg(country_code, ',' order by country_code) countries, count(*)
from public.country_settings where enabled and currency in ('XPF','XOF','XAF','CHF','EUR') group by 1 order by 1;
```
```sql
-- first try failed (no column "dietary"); the corrected query:
select i.name, i.allergens from public.menu_items_db i where i.truck_id = 'demo-pnksj3gkv1t4ppgvwn7x9zfdwb' and coalesce(array_length(i.allergens,1),0) > 0 order by i.name;
```
```sql
select table_name, column_name from information_schema.columns
where table_schema='public' and column_name in ('currency','currency_code') order by 1;
```
```sql
select column_name, data_type from information_schema.columns where table_schema='public' and table_name='country_benchmarks' order by ordinal_position;
```
```sql
select country_code, currency, meal_minor, eur_rate, checked_on from public.country_benchmarks
where superseded_at is null and country_code in ('FR','NC','PF','WF','GB','US','JP','SN','CH','KR','ID','VN') order by 1;
```
```sql
select count(*) rows, count(distinct currency) currencies, count(*) filter (where meal_minor is not null) with_meal, count(*) filter (where eur_rate is not null) with_rate,
  (select count(distinct currency) from public.country_settings where enabled) enabled_currencies
from public.country_benchmarks where superseded_at is null;
```
```sql
select pp.country_code, pp.plan_key, pp.monthly_minor, pp.offered, cs.currency
from public.plan_prices pp join public.country_settings cs using (country_code)
where pp.country_code in ('FR','NC','GB','JP','ID','US','SN','CH','KR','VN') and pp.monthly_minor > 0 order by 1,3;
```
```sql
select conname, pg_get_constraintdef(oid) from pg_constraint where conrelid = 'public.demo_events'::regclass;
```
```sql
select 'discovery' src, country, count(*) from public.discovery_trucks where country in ('NC','PF','WF','SN','BF','BJ','GW','NE','TG','CF','GA','GQ','TD','CH','LI') group by 1,2
union all
select 'trucks', country, count(*) from public.trucks where id not like 'demo-%' and country in ('NC','PF','WF','SN','BF','BJ','GW','NE','TG','CF','GA','GQ','TD','CH','LI') group by 1,2
order by 1,2;
```
```sql
-- first try failed (no column modifier_options.price); the corrected query:
select 'orders' t, currency, count(*) from orders where truck_id='demo-pnksj3gkv1t4ppgvwn7x9zfdwb' group by 2
union all select 'order_payments', currency, count(*) from order_payments where order_key in (select order_key from orders where truck_id='demo-pnksj3gkv1t4ppgvwn7x9zfdwb') group by 2
union all select 'order_drafts', currency, count(*) from order_drafts where truck_id='demo-pnksj3gkv1t4ppgvwn7x9zfdwb' group by 2
union all select 'menu_item_costs', currency, count(*) from menu_item_costs where truck_id='demo-pnksj3gkv1t4ppgvwn7x9zfdwb' group by 2
union all select 'vans:'||name, null, count(*) from truck_vans where truck_id='demo-pnksj3gkv1t4ppgvwn7x9zfdwb' group by 1,2
union all select 'modifier_groups', null, count(*) from modifier_groups where truck_id='demo-pnksj3gkv1t4ppgvwn7x9zfdwb';
```
```sql
select v.name van, (select array_agg(distinct a) from menu_items_db i, unnest(i.allergens) a where i.truck_id = t.id) allergens_used,
       (select allergen_set from country_settings where country_code = t.country) set_now
from trucks t join truck_vans v on v.truck_id = t.id where t.id in ('demo-9wqbfcs69g8wpa3jt6fdmthj5y','demo-n9dke6defmwsmwxv2mjxzemrzd','demo-92paxjfvsww7xzatfw8hk7q99n');
```
```sql
select country_code, currency, locale from country_settings where country_code in ('TN','ME','ST','AD') order by 1;
```
```sql
select t.country, t.currency, t.timezone, s.expires_at, s.extraction->'menu_currency'->'plan' plan,
  (select count(*) from menu_items_db i where i.truck_id=t.id and i.is_active) items,
  (select min(price) || '–' || max(price) from menu_items_db i where i.truck_id=t.id and i.is_active) prices,
  (select count(*) from menu_items_db i where i.truck_id=t.id and 'Dairy' = any(i.allergens)) dairy_left
from trucks t join demo_sessions s on s.truck_id=t.id where t.id='demo-pnksj3gkv1t4ppgvwn7x9zfdwb';
```

**Writes:** the four statements in §5 (one transaction). The live test script also reads trucks, menu items and demo sessions read-only for the demos it built.

**Demo trucks built by the live runs** (left for the sweep):
- first run: demo-xn5h17x983dgh080d88qrya2yf, demo-fy42b678nnvbqcvm09qyqr87zr, demo-qnhr0eamz6k15x69nrcpgprvzb, demo-gpdm210da2jfkre6nn6avd6c0k, demo-5aa8q9g8twwtdtfwgrha5r3d7t;
- second run: demo-n9dke6defmwsmwxv2mjxzemrzd, demo-8zkehyzmec2ksw5dg6qk0wecqf, demo-9wqbfcs69g8wpa3jt6fdmthj5y, demo-92paxjfvsww7xzatfw8hk7q99n, demo-ww9gwbwz74hcqt98afc7vggs3v.

## 10. Open items (manual V17.9, 118–124)
- **118:** the demo uses the cookie or IP country, never the country page it was started from (the pop-ups post no country). The fix is a landing change.
- **119:** an operator warning on Manage › Import (suggested wording in §8).
- **120:** a visitor note on an unpriced demo (suggested wording in §8).
- **121:** the signup carry of a flagged demo shows the printed numbers in the new truck's currency. Suggest the wizard reads `extraction.menu_currency`.
- **122:** prices far *below* range (a euro menu read on an XPF or JPY truck) are not flagged.
- **123:** confirm what "HatchGrab demand data" should mean.
- **124:** confirm the reading of "FCFP" and "FCFA".

## 11. Files and commits (on `batch-2`, not pushed)

**New:**
- `lib/menu-currency.ts`
- `lib/menu-currency-server.ts`
- `lib/demo-move-country.ts`
- `scripts/demo-currency.cjs`
- `scripts/_demo-currency-live.cjs`
- `scripts/_demo-currency-fix-pnksj3.cjs` (listed under the production-writing scripts in harnesses.json)
- `scripts/_named-demo-currency.cjs`
- `scripts/fixtures/demo-menu-{cfp-francs,gb,eur}.txt`
- `docs/demo-currency/live-log.txt`

**Changed:**
- `lib/menu-extract.ts`
- `lib/provision-demo.ts`
- `app/api/demo/route.ts`
- `app/api/manage/process-menu/route.ts`
- `app/api/admin/demos/route.ts`
- `components/admin/DemosTab.tsx`
- `scripts/harnesses.json`
- `scripts/us-readiness.cjs` and `scripts/_us-readiness-us.cjs` (the re-pin)
- `docs/reference-manual.md` (V17.9: a new section "Menu currency (V17.9)", open items 118–124, changelog)

Commits: `6d394921` (code), `26308f76` (manual V17.9), then this report; none pushed.

**Interruption:** the Mac restarted during the harness comparison. It cleared the scratch clones and logs; my dev server on :3121 went with them. The comparison was re-run from scratch afterwards (§6). Nothing in the repo was affected.

## Undo (only if Dominic asks)

**Code:** `git revert` the report commit, `26308f76` and `6d394921`, in that order.

**Demo pnksj3** back to France and euros:

```sql
begin;
update public.trucks set country = 'FR', currency = 'EUR', timezone = 'Europe/Paris'
 where id = 'demo-pnksj3gkv1t4ppgvwn7x9zfdwb' and country = 'NC' and currency = 'XPF';
update public.orders set currency = 'EUR' where truck_id = 'demo-pnksj3gkv1t4ppgvwn7x9zfdwb' and currency = 'XPF';
update public.menu_items_db set allergens = array_replace(allergens, 'Milk', 'Dairy')
 where truck_id = 'demo-pnksj3gkv1t4ppgvwn7x9zfdwb' and 'Milk' = any(allergens);
update public.demo_sessions set extraction = extraction - 'menu_currency' where truck_id = 'demo-pnksj3gkv1t4ppgvwn7x9zfdwb';
commit;
```
