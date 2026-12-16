# delivery-2 — delivery outside the UK (built without the Google key)

16 December 2026 · branch `batch-2` · nothing deployed, nothing pushed · `caffeinate` PID **38314** left running (PID 38694 is not this session's and was left alone).

## 1 · Summary

- **Built, as the brief asked, without the Google key:**
  - every address format's delivery check;
  - Google Geocoding behind a provider switch (GB → postcodes.io; every other country → Google);
  - format-aware sheet, checkout, Add order, kitchen lines, tickets and emails;
  - km/miles everywhere;
  - the 30-day rule for Google locations;
  - the Terms and Privacy changes;
  - the translations: 181 delivery keys in all 59 bases, 5 English variants and 20 regional variants.
- **Safety without the key:** a country offers delivery only when `delivery_available` is true **and** its lookup provider is ready.
  - With no `GOOGLE_MAPS_API_KEY`, every country but GB is delivery-off: no Pickup/Delivery choice, no Delivery in Add order.
  - Manage › Settings › Delivery shows "Delivery isn't available in your country yet." (new key, translated).
  - GB is unchanged. Proved in-process with the real gate against live country rows, for 16 countries.
- **Two migrations run** (each committed on its own by db-migrate):
  - **20261172:** `delivery_available = true` for all 210 enabled countries, plus the new FAQ answer.
  - **20261173:** the FAQ names its plans with `{plansWith.delivery}`. The hourly translator refuses typed plan names.
- **Checks:**
  - **Harnesses and type check:** delivery-2 75/75; delivery-1 102/102; tsc clean.
  - **Translations:** translation-check Structural 0 in every locale. The exceptions are the same 88 keys already missing in five locales (vi-VN, fil-PH, hi-IN, ur-PK, ta-LK), and none of them are delivery keys.
  - **Messages:** split-messages --check OK; messages-parity 43 failed, the same 43 as HEAD; messages-split the same 2 failures as HEAD.
  - **Legal:** 54/54 bases pass for both documents. All 13 legal harnesses match HEAD's results.
  - **Screens:** 32/32 (§5).
- **Waiting on you:**
  1. **The Google key.** Add it to `.env.local` and Vercel. Then run step 0's two real calls and the live country tests (§6).
  2. **One dev-server restart.** The running server holds a stale `lib/delivery/geo.ts`, so three live server checks wait on it (§5.2).

## 2 · What was built

### 2.1 Address formats (`lib/address-formats.ts`)
- Every format has an explicit `deliveryCheck`, and the validator refuses a format without one. Nothing is hard-coded per country.
  - `'postcode'`: gb, ie, sg.
  - `'address'`: hk, ae, intl.
  - `'postcodeThenAddress'`: every other format.
- NL is unchanged: `postcodeThenAddress`, with `identifiesPremises` false.
- GG, IM and JE use Google; only country GB uses postcodes.io (`lib/delivery/providers.ts`, `POSTCODES_IO_COUNTRIES = ['GB']`).
- SG is postcode-only, through Google.

### 2.2 Lookup (`lib/delivery/geo.ts`, new `lib/delivery/address.ts`, `lib/delivery/providers.ts`)

**Providers and queries**
- GB uses postcodes.io, as in delivery-1.
- Every other country uses Google Geocoding:
  - server-side only;
  - `components=country:XX`;
  - the query comes from the format's fields (`addressGeocodeQuery` / `postcodeGeocodeQuery`);
  - 4 s timeout, and any failure counts as "unavailable".

**Precision**
- A postcode check needs a `postal_code`-level result.
- A full address needs a `street_address`/`premise`/`subpremise`/`route` result with ROOFTOP/RANGE_INTERPOLATED/GEOMETRIC_CENTER.
- Anything vaguer counts as not found.

**Event origin outside GB**
- The origin is the event's own address, geocoded with Google (`eventGeocodeQuery`).
- `truck_events` lat/lng is never used.

**Cache and Google's terms**
- Google entries are cached for at most 6 h. A load-time assertion keeps that under the 30-day limit.
- No Google address text is stored or shown. Only lat/lng and the distance are kept.

**Gate** (`lib/delivery/server.ts`)
- `countryAvailable = delivery_available && lookupReady(country)`.
- `lookupReady` is true for GB, and true elsewhere only when `GOOGLE_MAPS_API_KEY` is present.
- The gate applies to the menu, the delivery check, order submit, Add order and Manage (`delivery_status.lookupReady`).
- Online delivery still requires card payments. The delivery-1 gate is unchanged and was confirmed in the harness.

### 2.3 Screens by format
**identifiesPremises formats (gb, ie, sg):** as delivery-1, with the format's own postal label (Postcode / Eircode / Postal code).

**Wide postal code (`postcodeThenAddress`):**
- The sheet checks the postal code.
- Checkout asks for the full address, re-checks it, and the server checks it again.
- Outside the area: "Sorry, we don't deliver to this address." with a switch to pickup.

**No or optional postal code (`address`: hk, ae, intl):**
- The sheet asks for street, town/area and region, with a Check button.
- The result box shows the address. There is no postcode field anywhere.

**Everywhere else:**
- Fields, labels, required flags and the region list follow the format. That covers checkout, the Add order phone panel, the dashboard and kitchen lines, tickets and emails.

**Distances:** `country_settings.distance_unit` everywhere. The radius is stored in metres.

### 2.4 Retention (`lib/order-retention.ts`)
- **Google-sourced orders:** after 30 days the job clears `delivery_lat`, `delivery_lng` and `delivery_distance_m`. "Google-sourced" means a country not in `POSTCODES_IO_COUNTRIES`.
- **GB/postcodes.io orders:** keep the 12-month rule.
- The job's result gains `googlePointsCleared`.

### 2.5 Legal (usual process: dates, named undo chain `_named-delivery-2.cjs`, translation round)

**Terms**
- New last bullet in §8 Intellectual property: "HatchGrab uses Google Maps features and content to check delivery addresses outside the UK. Their use is subject to the [Google Maps Terms of Service](https://maps.google.com/help/terms_maps/) and [Google's Privacy Policy](https://policies.google.com/privacy)."
- Date 19 November → 16 December 2026; `TERMS_VERSION` '2026-12-16'.

**Privacy**
- The "Delivery addresses" paragraph, word for word.
- The Google (Geocoding) providers row, after postcodes.io.
- A new retention bullet: "Delivery locations found through Google … deleted within 30 days of the order."
- Date 16 December 2026.

**Translations:** all 54 used bases, both documents, with back-translations in `docs/delivery-2/legal-back-translations/`. The 5 unused bases are untouched (stale, as before).

### 2.6 Languages

**Keys and coverage**
- 181 keys: the 147 delivery-1 keys plus 34 new delivery-2 keys.
- Translated into all 59 bases with the usual method: each file's own words reused, back-translations in `docs/i18n/back/`.
- English variants carry only real differences:
  - en-US: Apt, "City or town";
  - en-AU/en-NZ: Unit;
  - en-IE: Eircode errors;
  - en-SG: postal-code errors, "Area".
- Regional variants: 37 checked, 20 with overrides (§7.6).

**English-only list:** the "delivery-1" group is removed from `docs/i18n/english-only-keys.json`, which is back to HEAD's text.

**Namespaces**
- `delivery` is now seeded on the order, dashboard, kds, manage and walkthrough pages (`lib/i18n/namespaces.ts`).
- Six catalog imports had comments on the same line, which the split check cannot read. The comments moved to the line above.

**Emails:** they use the reader's language. A German confirmation was rendered in-process and screenshotted.

**FAQ:** the new answer passes `lib/faq/check.ts` in all 210 countries.

## 3 · SQL run (all of it)

### 3.1 Migrations (applied with `scripts/db-migrate.cjs`; each file committed on its own first)

`supabase/migrations/20261172_delivery_2.sql` — commit 6023578c, run with `--approved-by-dominic` (country_settings is protected):
```sql
set lock_timeout = '3s';
begin;
create temp table delivery_2_before on commit drop as
  select (select count(*) from public.country_settings) as countries,
         (select array_agg(slug order by slug) from public.trucks where delivery_on) as on_trucks,
         (select count(*) from public.trucks where delivery_on) as on_count,
         (select jsonb_agg(to_jsonb(p) order by p.plan_key) from public.plan_features p where p.feature = 'delivery') as features;
update public.country_settings set delivery_available = true
  where enabled = true and delivery_available is distinct from true;
update public.faq_items
  set answer_en = 'Yes, on Pro and Unlimited. Switch it on in Manage › Settings › Delivery and choose how far you deliver, the delivery charge, a minimum order and free delivery over an amount. Customers enter their postcode or address to check they’re in your area, and you can take delivery orders by phone too. You can turn delivery off for any event.',
      updated_by = 'delivery-2'
  where id = 'fa000002-0000-4000-8000-00000000de01';
-- do $$ … $$ self-check (a)–(e): enabled ⇔ delivery_available, row count, trucks with delivery_on unchanged,
-- FAQ row published / show_in 'delivery' / new answer / no "UK only", plan_features for delivery unchanged → raise = rollback
commit;
```

`supabase/migrations/20261173_delivery_2_faq_token.sql` — commit d0d2fc2c, run (no protected table):
```sql
set lock_timeout = '3s';
begin;
update public.faq_items
  set answer_en = replace(answer_en, 'Yes, on Pro and Unlimited.', 'Yes, on {plansWith.delivery}.'),
      updated_by = 'delivery-2'
  where id = 'fa000002-0000-4000-8000-00000000de01'
    and answer_en = 'Yes, on Pro and Unlimited. Switch it on in Manage › Settings › Delivery and choose how far you deliver, the delivery charge, a minimum order and free delivery over an amount. Customers enter their postcode or address to check they’re in your area, and you can take delivery orders by phone too. You can turn delivery off for any event.';
-- do $$ … $$ self-check: exactly this row, published, show_in 'delivery', answer = approved text with only the token swapped
commit;
```

### 3.2 Read-only queries (scratch `ro.cjs`: a `begin read only` transaction, always rolled back)

**Step 0, first attempt (16 Dec, before the stop)**
```sql
select column_name from information_schema.columns where table_schema='public' and table_name='country_settings' order by ordinal_position;
select c.country_code, c.name, c.distance_unit, c.address_format->>'key' fmt_key, jsonb_typeof(c.address_format) fmt_type, c.locale, c.delivery_available, b.payment_model from country_settings c left join country_billing b on b.country_code=c.country_code where c.enabled order by c.country_code;
select c.country_code, c.name, c.distance_unit, c.address_format, c.locale, c.delivery_available, b.payment_model from country_settings c left join country_billing b on b.country_code=c.country_code where c.enabled order by c.country_code;
```

**This build**
```sql
select column_name, data_type from information_schema.columns where table_schema='public' and table_name='truck_events' and column_name ~ '(venue|postcode|town|region|address|street|lat|lng|suburb|country|place)' order by ordinal_position;
select table_name, column_name from information_schema.columns where table_schema='public' and table_name in ('orders','order_drafts') and column_name in ('country','order_type','delivery_distance_m','truck_id') order by 1,2;
select enabled, delivery_available, count(*) from country_settings group by 1,2 order by 1,2;
select id, show_in, question, answer, locale from faq_items where id='fa000002-0000-4000-8000-00000000de01';   -- errored: no such columns
select id, show_in, status, question_en, answer_en from faq_items where id='fa000002-0000-4000-8000-00000000de01';
select slug, delivery_on from trucks where delivery_on is true or slug in ('pizzeria-gusto') or name ilike '%mondo%';
select slug, delivery_on from trucks where delivery_on is true or slug='pizzeria-gusto' or name ilike '%mondo%';
select table_name from information_schema.tables where table_schema='public' and table_name ilike '%faq%';
select column_name, data_type from information_schema.columns where table_name='faq_translations' order by ordinal_position;
select item_id, count(*) from faq_translations where item_id in ('fa000002-0000-4000-8000-00000000de01','fa000002-0000-4000-8000-000000000027') group by 1;
select status, model, min(translated_at), max(translated_at), count(*), count(distinct source_hash) from faq_translations where item_id='fa000002-0000-4000-8000-00000000de01' group by 1,2;
select locale, answer from faq_translations where item_id='fa000002-0000-4000-8000-00000000de01' and locale in ('de','fr','es') limit 3;
select country is null as nul, count(*), max(created_at) from orders group by 1;
select id, slug, name, country, currency, delivery_on, delivery_radius_m, plan_key from trucks where slug in ('test-truck','test-kitchen') or name ilike '%village spice%' or name ilike '%pizza kitchen%';   -- errored: no plan_key
select id, slug, name, country, currency, delivery_on, delivery_radius_m, plan from trucks where id like 'test%' or slug like 'test%' or name ilike '%village spice%' or name ilike '%pizza kitchen%';
select id, event_date, start_time, end_time, postcode, status, delivery_off from truck_events where truck_id='test-truck' and event_date >= '2026-12-15' order by event_date limit 5;
select reason, count(*), string_agg(locale, ',' order by locale) from faq_translations where item_id='fa000002-0000-4000-8000-00000000de01' group by 1 order by 2 desc;
select locale, status from faq_translations where item_id='fa000002-0000-4000-8000-00000000de01' and status='ok';
select status, count(*) from faq_translations where translated_at > now() - interval '24 hours' group by 1;
select id, show_in, left(answer_en, 220) a from faq_items where status='published' and answer_en ~ '\{[a-zA-Z]' and answer_en ~* 'plan' limit 6;
select dashboard_token from trucks where id='test-truck';
-- verify 20261172:
select enabled, delivery_available, count(*) from public.country_settings group by 1, 2 order by 1, 2;
select slug from public.trucks where delivery_on;
select show_in, status, answer_en, updated_by from public.faq_items where id = 'fa000002-0000-4000-8000-00000000de01';
-- after 20261173:
select status, count(*), max(translated_at) from faq_translations where item_id='fa000002-0000-4000-8000-00000000de01' group by 1;
select locale, left(answer, 140) a from faq_translations where item_id='fa000002-0000-4000-8000-00000000de01' and locale in ('de','fr','ja');
select count(*) as n, count(*) filter (where answer like '%{plansWith.delivery}%') as with_token, min(updated_at) as oldest, max(updated_at) as newest from faq_translations where item_id = 'fa000002-0000-4000-8000-00000000de01';   -- errored: no updated_at
select column_name from information_schema.columns where table_name='faq_translations' order by ordinal_position;
select status, count(*) as n, min(translated_at) as oldest, max(translated_at) as newest, left(min(reason), 120) as a_reason from faq_translations where item_id = 'fa000002-0000-4000-8000-00000000de01' group by status order by status;
-- final confirmation:
select id, slug, name, delivery_on from trucks where delivery_on is true or slug in ('pizzeria-gusto', 'pizza-pasta-mondo-on-tour') order by slug;
select enabled, delivery_available, count(*) from country_settings group by 1, 2 order by 1, 2;
```

**Inside the harnesses and scratch checks** (all reads; the scratch ones run inside `begin read only` … `rollback`)
```sql
-- scripts/_delivery-2-live.cjs
select id, slug, country, delivery_on, delivery_radius_m, dashboard_token from trucks where id = $1;
select id, postcode from truck_events where truck_id = $1 and status in ('open', 'confirmed') and event_date = (now() at time zone 'Europe/London')::date order by start_time limit 1;
select * from trucks where id = $1;
select * from country_settings where country_code = any($1);
select country_code, enabled, delivery_available, distance_unit, address_format from country_settings where country_code = $1;
select id from trucks where delivery_on = true;
select id, slug, delivery_on from trucks where slug in ('pizzeria-gusto', 'pizza-pasta-mondo-on-tour');
-- scripts/delivery-2-screens.cjs
select id, dashboard_token from trucks where id = $1;
select id from truck_events where truck_id = $1 and status in ('open', 'confirmed') and event_date = (now() at time zone 'Europe/London')::date order by start_time limit 1;
select * from country_settings where country_code = 'DE';
-- scratch faq-check.cjs (lib/faq/check.ts against the live catalogue, 210 countries)
select * from country_settings;
select * from plans;
select * from plan_prices;
select * from plan_features;
-- scratch gate-dbg2.cjs
select * from country_settings where country_code in ('US','GB');
```

## 4 · Read-only confirmation (now)

- `delivery_on`:
  - Pizzeria Gusto: **false**;
  - Pizza pasta mondo on tour: **false**;
  - test-truck (slug test-kitchen, "Pizza Kitchen"): **true**, and it is the only truck with delivery on.
- `country_settings`: 210 enabled rows, all `delivery_available` true; 1 switched-off row, false.
- **Test truck's country:** not changed at any point. I proved the no-key safety in-process without writes, so the temporary country change the brief allowed was never needed.

## 5 · Tests

### 5.1 Pure — `scripts/delivery-2.cjs`: **75/75**
It covers:
- A formats and checks (including NL, the identifiesPremises set, GG/IM/JE → Google, no country codes in `lib/delivery`);
- B units;
- C address lines (GB identical to delivery-1);
- D precision;
- E the mocked Google path (request shape, `components=country:XX`, the 4 s timeout, the event-origin query);
- F the no-key gate;
- G the cache (≤ 30 days, no address text);
- H retention (30-day Google rule, 12-month GB);
- I wiring, legal text, the named undo, the english-only group gone.

`scripts/delivery-1.cjs`: **102/102**, re-pinned with named differences: the format-aware panel, `checkDeliveryArea`, and translated keys instead of the english-only group.

### 5.2 Live, no key — `scripts/_delivery-2-live.cjs`: 23/26 at the last run
**Passing**
- In-process `deliveryGate` against live rows, for test-truck's row with the country swapped in memory:
  - GB on;
  - US, IE, AU, NZ, CA, DE, FR, NL, HK, AE, SG, JP, GG, JE and IM all off (block "country").
- Gusto/Mondo false; only test-truck on.

**The 3 failures are the stale dev server**
- Turbopack reports "module factory is not available" for `lib/delivery/geo.ts`.
- The dashboard reply lacks the delivery-2 fields, and the staff check returns 500.
- They need one dev-server restart, which I'm not allowed to do. Then re-run:

```
npx -y -p pg@8.13.1 node --env-file=.env.local scripts/_delivery-2-live.cjs
```

### 5.3 Screens — `scripts/delivery-2-screens.cjs`: **32/32**
Images are in `docs/delivery-2/` (out of git) and the log is `docs/delivery-2/screens-log.txt`. The customer screens mock Google with Playwright request interception.

**Customer, 390 px**
- **US (ZIP, then address):** c-US-01…06. Checkout shows "House number and street*, Apt…, City or town*, State — optional, ✓ We deliver to this address."
- **DE (Postleitzahl, then address):** c-DE-01…06.
- **HK (address, no postal code):** c-HK-01…06.
- **AE (address, emirate list):** c-AE-01…06.

**Other screens**
- **Manage › Settings › Delivery in km (DE):** m-DE-01 shows "5 km" with 5000 m stored. m-DE-02 shows the no-key card "Delivery isn’t available in your country yet." in German.
- **Add order phone panel in km (DE):** p-DE-01, the Pickup/Delivery switch and "✓ In your area · 1.2 km".
- **Translated confirmation email (German):** e-DE-01, rendered in-process and never sent. The address reads "Unter den Linden 1, Hinterhaus, 2. OG, 10117 Berlin", with no English delivery words.

## 6 · To run once the key is added

1. Add `GOOGLE_MAPS_API_KEY` to `.env.local`, restricted to the Geocoding API, and restart the dev server.
2. Run step 0's two raw Google calls plus the live country tests: US, IE, AU, DE, FR, HK and AE through the real `checkDeliveryArea` (inside, outside, not found, precision):
   ```
   npx -y -p pg@8.13.1 node --env-file=.env.local scripts/_delivery-2-live.cjs --with-key
   ```
3. Re-run the no-key live checks after the restart (the command in §5.2). With the key present, the gate turns those countries on for test-truck only.

## 7 · Flags and open points

1. **My addition to the privacy policy, beyond the given text.**
   - The international-transfers clause now reads "…menu extraction, WhatsApp automatic replies **and delivery address checks outside the UK**, which use Google services in the United States;".
   - Without it, the policy would name Google as a US processor in the table but not in the transfers sentence. Remove the phrase if you'd rather not have it.
2. **Features row and FAQ vs Manage.**
   - `/features` and the FAQ follow `delivery_available`, as the brief says. So outside GB they advertise delivery while Manage says "not available in your country yet", until the key is live in production.
   - Production is unaffected for now: HEAD doesn't read `delivery_available` and hides the 'delivery' FAQ.
3. **FAQ token (migration 20261173).**
   - "Pro and Unlimited" is now `{plansWith.delivery}`. English still reads exactly "Yes, on Pro and Unlimited.".
   - The hourly translator failed 57 of 61 translations at 04:31 because the plan names were typed in.
   - It has not run since 08:27, the time of the migration. Its last run was 04:26 UTC. Status now: 57 failed and 4 ok, all on the old source; the next scheduled run should redo all 61. I did not trigger the workflow.
4. **Stale dev server:** see §5.2. One restart is needed.
5. **The "do not machine-translate" note.** The `$comment` in `english-only-keys.json` says not to machine-translate. The brief explicitly asked for these keys to be translated, so they were.
6. **Translator choices worth a look:**
   - **uk-UA:** "Самовивіз" (the glossary's click-and-collect word) for the Pickup choice (`delivery.pickup`, `sheetTitle`, `phone.pickup`, `eventOffPickup`) instead of the file's "Отримання". Change those 4 keys if you want strict file wording.
   - **fi-FI:** `maxPer30Help` writes "18.00, 18.30", as Finnish does. The checker's number warning on that key is expected.
   - **pt-BR:** "Entrega", although its comparison page says "Delivery"; `postalCode` is "CEP".
   - **Regional variants:**
     - es-MX: completa, departamento, manejando, "Toca el timbre";
     - es-AR/UY/PY: voseo, 43 each;
     - es-CL/EC: retiro/retirar, monto; es-PE: recojo, monto;
     - es-CO: en línea, apartamento, **domiciliario**;
     - "**Apartamento**" in 8 Central American and Caribbean variants;
     - pt-AO: pre-1990 spelling, including "**linha recta**";
     - fr-SN/CI: "récupération";
     - nl-BE: "Kaart & onderweg".
     - The three in bold go beyond what those files already show.
   - **ur-PK and ta-LK:** 88 missing keys that pre-date this round (French work never translated there). None are delivery keys.
   - **Legal, Google's own names:** the translators used each language's Google Maps name, and Google's privacy and terms titles from memory. These were not checked against Google's sites. The least certain are bs, km, lo, bn, ne and si.
7. **HK town label.** The HK format's locality label is 'area', which delivery-1 words as "Town or village". So HK shows 鄉村或市鎮 ("village or town") for a district like 中環. A format-level label such as "District" would read better. That is a data/English wording choice for you.
8. **US region optional.** The US format marks State as optional ("State — optional"), and the screens show that. It comes from the existing format data and was not changed.
9. **Ticket printer:** it is ASCII-only, so HK, AE and JP addresses in native script print as the printer allows (unchanged behaviour).
10. **Leftover failures from other work.** messages-split still reports two failures. Both are the same as HEAD and come from other work (kds `privateEvents`; the manage, AddOrderPanel, demo and landing catalog imports). Delivery's own namespace gaps are fixed.

## 8 · Checks vs HEAD

HEAD was measured in a clean worktree at d0d2fc2c, since removed.

| Check | HEAD (pass / fail) | now (pass / fail) | |
| --- | --- | --- | --- |
| canada-2 | 29 / 4 | 29 / 4 | = |
| seo-fixes | 84 / 2 | 84 / 2 | = |
| world-countries-2 | 43 / 4 | 43 / 4 | = |
| legal-follow-ups | 32 / 2 | 32 / 2 | = |
| privacy-processors-1 | 9 / 0 | 9 / 0 | = (delivery-1b's undo now takes delivery-2 back first) |
| france-privacy-2 | 36 / 0 | 36 / 0 | = |
| france-privacy-1 | 47 / 0 | 47 / 0 | = (terms checks re-pinned through `_named-delivery-2`) |
| france-notes-1 | 38 / 6 | 38 / 6 | = (the same six; terms re-pinned) |
| till-pack-5-6 | 61 / 3 | 61 / 3 | = |
| demo-2 | 186 / 4 | 186 / 4 | = (walkthrough seeds `delivery` too) |
| paperwork-1 | 111 / 4 | 111 / 4 | = |
| legal-languages-1 | 211 / 197 | 211 / 197 | = (the same checks; only the dates in their labels differ) |
| tidy-1 | 89 / 1 | 89 / 1 | = |
| messages-parity | 43 failed | 43 failed | = (the same 43) |
| messages-split | 233 / 2 | 235 / 2 | = (the same 2) |
| split-messages --check | OK | OK | = |
| translation-check, all locales | — | Structural 0, apart from the 88 pre-existing keys in vi-VN, fil-PH, hi-IN, ur-PK and ta-LK | |
| _legal-translations, 54 used bases × 2 | — | 108 / 108 | |
| tsc | — | clean | |

**Harness plumbing changed for this**
- `scripts/_named-delivery-2.cjs` (new) and `scripts/fixtures/delivery-2-edits.json`: 114 files, every pair checked. That covers the legal files, `lib/legal.ts`, OrderCard, order-retention and `lib/email.ts`.
- `_named-delivery-1.cjs` and `_named-delivery-1b.cjs` take delivery-2 back first.
- `_named-delivery-1b` forwards `LANDED` and the "after" dates to delivery-2's.
- Re-pins with named differences:
  - `france-privacy-1.cjs` (2 terms checks);
  - `france-notes-1.cjs` (terms files);
  - `delivery-1.cjs` (english-only check, panel order, legal pairs);
  - `harnesses.json` (delivery-2.cjs; `_delivery-2-live.cjs` operational; `_named-delivery-2.cjs` shared; `delivery-2-screens.cjs` by hand).

## 9 · Files

**New**
- lib: `lib/delivery/address.ts`, `lib/delivery/providers.ts`
- harnesses: `scripts/delivery-2.cjs`, `scripts/_delivery-2-live.cjs`, `scripts/delivery-2-screens.cjs`, `scripts/_named-delivery-2.cjs`
- fixtures: `scripts/fixtures/delivery-2-edits.json`
- docs: `docs/delivery-2/` (screens and log, `legal-back-translations/`)

**Changed: code**
- lib:
  - `lib/address-formats.ts`, `lib/delivery/geo.ts`, `lib/delivery/server.ts`, `lib/delivery/rules.ts`
  - `lib/order-retention.ts`, `lib/payments/promote-draft.ts`, `lib/printing/mapOrderToTicket.ts`, `lib/printing/ticket.ts` (import line only)
  - `lib/email.ts` (import line only), `lib/native/useGatedActionResult.tsx` (import line only)
  - `lib/i18n/namespaces.ts`, `lib/legal.ts`
- routes:
  - `app/api/delivery/check`, `app/api/orders/submit`, `app/api/orders/[id]`
  - `app/api/dashboard`, `app/api/dashboard/action`, `app/api/manage`
- pages: `app/(app)/trucks/[slug]/order/page.tsx`, `app/(app)/dashboard/[token]/page.tsx` (import line only)
- components:
  - `components/dashboard/AddOrderPanel.tsx`, `components/dashboard/OrderCard.tsx`, `components/dashboard/types.ts`
  - `components/manage/DeliverySettingsCard.tsx`

**Changed: content and messages**
- legal: `content/legal/privacy-policy.md`, `content/legal/terms-and-conditions.md`, and both documents in 54 locales
- messages: `messages/*.json` (59 bases, 5 English variants, 20 regional variants) with their `docs/i18n/back/*.json`; the split catalogue was regenerated by `split-messages`
- `docs/i18n/english-only-keys.json`: back to HEAD

**Committed:** only the two migrations (6023578c, d0d2fc2c). Everything else is uncommitted, alongside delivery-1 and the other session's deals work.

## 10 · Undo (only if Dominic asks)

Database, through a committed migration file run with `scripts/db-migrate.cjs --approved-by-dominic`, never ad hoc:
```sql
begin;
update public.country_settings set delivery_available = (country_code = 'GB') where delivery_available is distinct from (country_code = 'GB');
update public.faq_items
  set answer_en = 'Yes, on Pro and Unlimited. Switch it on in Manage › Settings › Delivery and choose how far you deliver, the delivery charge, a minimum order and free delivery over an amount. Customers enter their postcode to check they’re in your area, and you can take delivery orders by phone too. You can turn delivery off for any event. UK only for now.',
      updated_by = 'delivery-1'
  where id = 'fa000002-0000-4000-8000-00000000de01';
commit;
```

**Legal**
- `require('./scripts/_named-delivery-2.cjs').asBefore(file, text)` gives the 15 December text back for both English documents, `lib/legal.ts` and every translated file. It is checked byte for byte.
- Write each file back from it.

**Code and messages**
- Mixed into delivery-1's uncommitted work in the same files, so there is no clean file-level revert.
- The gate already keeps every non-GB country off while the key is absent.
