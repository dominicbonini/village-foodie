# delivery-3: finishing delivery and deals

16 December 2026 · branch `batch-2` · **nothing committed, deployed or restarted · no migration**
`caffeinate` PID 38314 is still running and was left alone.

(This file replaces the earlier stop report from the other session. That session stopped because no dev server was running. Dominic started `npm run dev` and asked for the whole brief.)

## 1 · Summary

- **The dev server was fresh**:
  - the dashboard action `delivery_check` for test-truck returned 200 with the delivery-2 fields;
  - an empty-token POST returns 401 (the old 500 is gone).
- **Live checks all pass**, both before and after this work's edits:
  - `_delivery-2-live` 26/26;
  - `_delivery-1-live` 56/56, after a harness fix (§2);
  - `_deals-1-live` 47/47.
- **/features, Billing, the plans PDF and the delivery FAQ now use the same gate as Manage**: delivery_available AND the address lookup ready.
  - With no Google key, only GB shows delivery. US, DE and HK don't.
  - With a key, all four do. This is proved in `scripts/delivery-3.cjs`.
- **Hong Kong's delivery form says "District" (地區)** instead of "Town or village" (鄉村或市鎮).
  - It's translated in every language.
  - No other country's label changed.
- **Tidy done**: `lib/deal-utils.ts` and the unused `getSlotOptions` are removed, and tsc is clean.
- **FAQ translations**: the hourly translator has **not** redone the delivery FAQ yet.
  - All 61 rows are still on the old source: 57 failed and 4 ok, all from 04:31:24Z.
- **Reference manual → V16.54**: delivery orders (UK now, other countries once the key is added), the new deal slots, and after-deploy steps 8–10.
- **Every harness difference from HEAD is named in §8.**
  - Six harnesses that crashed only because `lib/deal-utils.ts` is deleted-but-not-committed now skip missing files.
  - Two counts are re-pinned, each with its reason.
- **Nothing in the brief arrived garbled. No instructions contradicted each other.**

## 2 · Step 1: live checks

| Script | Before this work's edits | After (final run, 11:15–11:17) |
|---|---|---|
| `_delivery-2-live.cjs` | 26/26 | **26/26** |
| `_delivery-1-live.cjs` | failed at 10:44 ("window full / no time"), then **56/56** after the fix below | **56/56** |
| `_deals-1-live.cjs` | 47/47 | **47/47** |

**The one failure was in our harness, not the app.**
- `_delivery-1-live` reused today's "delivery-1 test" event, which ran 06:00–10:45. At 10:44 there was no delivery time left in it, so the run got "window full / no time".
- Fix (in `scripts/_delivery-1-live.cjs`): it now reuses an event only if `start_time <= start and end_time >= end` for the window this run needs. Otherwise it creates a new one through the app, as before.

**What the live scripts wrote.** All writes went through the app's own routes, on **test-truck only**:
- **Events.** Two new confirmed events today, "delivery-1 test":
  - 08:30–13:15 (created 10:44Z);
  - 09:15–13:45 (created 11:15Z).
  - The older 06:00–10:45 one is now closed, by the app.
  - "deals-1 test" (07:00–23:59) was reused.
- **Settings.** test-truck's seven delivery columns, set to the values the script always sets.
- **Orders** created on test-truck today, from all runs:
  - collection: 8 cancelled, 7 confirmed, 1 modified, 1 pending;
  - delivery: 4 cancelled, 11 confirmed, 4 modified.
  - Re-runs cancel their earlier open orders through the app. Emails are captured, never sent.
- **Live trucks.** Pizzeria Gusto and Pizza Pasta Mondo On Tour both read `delivery_on = false`.
  - Checked by each live script and again at 11:17.

## 3 · Step 2: one gate for features and the FAQ

**The new field.** `CountrySettings.deliveryOffered = delivery_available === true && lookupReady(country)`:
- computed in `lib/country-settings.ts` `mapCountryRow`;
- `lookupReady` is `lib/delivery/geo.ts`'s own function, the one `deliveryGate` uses (GB → postcodes.io; other countries → `GOOGLE_MAPS_API_KEY`).

**Who reads it:**
- `/features` and Billing (`components/pricing/PlanTable.tsx`);
- the new-look table (`components/public/landing/FeaturesPlanTable.tsx`);
- the plans PDF (`lib/plans-pdf.ts`);
- the FAQ's `show_in = 'delivery'` filter (`lib/faq/live-values.ts`).

**Manage › Settings keeps `deliveryAvailable`.** Its card has to appear so it can say "not available in your country yet".

| Country | delivery_available | lookup, no key | offered, no key | offered, with key | FAQ shown (no key / key) |
|---|---|---|---|---|---|
| GB | true | postcodes.io | **yes** | yes | yes / yes |
| US | true | none | no | yes | no / yes |
| DE | true | none | no | yes | no / yes |
| HK | true | none | no | yes | no / yes |

**How it was proved:**
- `scripts/delivery-3.cjs` part A runs the real `mapCountryRow` with the key absent and present (`__setGoogleKey`).
- **Live /features in dev, no key:**
  - GB shows the "Delivery orders" row;
  - US shows nothing;
  - DE and HK carry the words only inside the page's message catalogue, not as a row.

**The local marketing cache had to be expired once** (`scripts/revalidate-pages.cjs` against the local `/api/revalidate`).
- It keys on the deployment ('local' in dev) and still held the old shape.
- In production, the deploy's new key handles this.

**A small bug fixed on the way.** GB's /features showed the raw key `featuresPage.detail.delivery` under "Delivery orders", because that description key never existed.
- It now reads: "Deliver to customers nearby. You choose the distance, the delivery charge and the minimum order."
- It's translated into all 59 base languages.

## 4 · Step 3: Hong Kong says "District"

**How the label is wired:**
- `lib/address-formats.ts`:
  - new `DeliveryLocalityLabel = 'district'`;
  - an optional `delivery.localityLabel`;
  - only the `hk` row sets it.
  - The `hk` format's own locality field stays `'area'`, so Manage's address words are unchanged.
- `lib/delivery/address.ts` `deliveryFieldsOf` uses `delivery.localityLabel ?? the field's label`.
  - Both the checkout and the Add order panel read their word through it (`delivery.townLabel.<label>`).

**New message key** `delivery.townLabel.district`:
- "District" in en-GB, 地區 in zh-HK;
- in all 59 bases, with back-translations in `docs/i18n/back/`.

**zh-HK region label: 地區 → 區域.**
- Hong Kong's form also has a Region field (香港島 / 九龍 / 新界), and it was labelled 地區 too.
- That would have shown two fields with the same name.
- Only the `hk` format has a region field, so this reaches no other country. Macau uses zh-HK with the intl format, which has no region field.
- GovHK uses 區域 for Region and 地區 for District.

**What each surface shows:**
- **Checkout, HK** (delivery-2-screens): "街道及門牌號碼* · 單位或大廈 — 選填 · 地區* · 區域 — 選填 · 請選擇… 香港島 九龍 新界".
  - US, DE and AE are unchanged (AE still "المدينة أو القرية").
- **Add order panel**: same function, same key (`AddOrderPanel.tsx:917`). The screens cover the German panel; HK goes through the same line.
- **Emails and tickets**: they print the address lines only, with no locality label. `lib/email.ts` and `lib/printing` never use `townLabel`, so there is nothing to change there.

## 5 · Step 4: accepted as they are

- The privacy phrase "and delivery address checks outside the UK".
- The translator choices in delivery-2 §7.6.
- US "State — optional".

## 6 · Step 5: tidy

**`lib/deal-utils.ts` deleted.**
- Its only remaining import was `calculateDealOriginalPrice as calcOrigPrice` in the order page.
- That is the same function already imported there from `lib/order-calculations.ts`.
- `calcDealOriginalPrice` now calls that one.
- A copy of the file is at `/private/tmp/claude-501/s/919509573468/scratchpad/d3/removed/deal-utils.ts`.

**`getSlotOptions` removed** from the order page (nothing called it).

**`git status` shows ` D lib/deal-utils.ts`, unstaged.**
- I staged its removal by mistake and immediately undid it (`git reset -q HEAD -- lib/deal-utils.ts`).
- Nothing is staged.

**tsc is clean.**

## 7 · Step 6: delivery FAQ translations (read-only)

The item is `fa000002-0000-4000-8000-00000000de01` (show_in delivery, published). Its current source hash is `887c0c4db17a…`.

| status | on the current source? | rows | translated_at |
|---|---|---|---|
| failed | no | 57 | 2026-12-16 04:31:24Z |
| ok | no | 4 | 2026-12-16 04:31:24Z |

- The newest translation of **any** item is 04:31:24Z, so the hourly translator hasn't run since.
- I didn't trigger the workflow. This is manual step 10 in the after-deploy list.

## 8 · Step 8: harnesses vs HEAD

### 8.1 This work's own harnesses (all untracked, so absent at HEAD; compared with their last recorded results)

| Harness | Last recorded | Now |
|---|---|---|
| `delivery-1.cjs` | 102/102 (delivery-2 §8) | **102/102**, re-pinned: the fixtures and the static FAQ check now carry `deliveryOffered` |
| `delivery-2.cjs` | 75/75 | **75/75** |
| `delivery-3.cjs` (new) | — | **25/25** |
| `deals-1.cjs` | 85/85 | **85/85** |
| `deals-1-screens.cjs` | 41/41 | **41/41** (25 shots; nothing written) |
| `delivery-2-screens.cjs` | 32/32 | **32/32** (HK district and region labels, §4) |
| `_delivery-2-live` / `_delivery-1-live` / `_deals-1-live` | 26/26 · 56/56 · 47/47 | **26/26 · 56/56 · 47/47** |
| tsc | clean | **clean** |
| `split-messages --check` | OK | **OK** (126 namespaces) |
| translation-check, 59 bases | Structural 0 apart from 88 old keys in 5 locales | **the same**: 54 pass. fil-PH, hi-IN, ta-LK, ur-PK and vi-VN have the same 88 France / business / reports / comparison keys (not delivery, not deals). zh-HK: 0 structural. No drift flag on either new key. |

### 8.2 The 66 tracked harnesses measured at HEAD this morning

The HEAD code is the same as today's HEAD d0d2fc2c; only migration files came after.

**50 are identical.** The other 16 are below.

**Caused by delivery-3, and fixed:**
| Harness | HEAD | Now | Cause → what was done |
|---|---|---|---|
| tidy-1 | 89/1 | crashed → **89/1** | It read every `git ls-files` path, and `lib/deal-utils.ts` is deleted but not committed. Now it skips files missing on disk. |
| costs-accounts-1 | 76/2 | crashed at §9 on deal-utils → see the next table | Same fix. It now gets further and stops where deals-1b recorded. |
| pricing-pages | 88/66 | 87/67 → **88/66** | `featuresPage.detail` has 35 keys, not 34 (the new delivery description). Re-pinned to 35 with the reason. The restore view still renders 34 rows. |

**Caused by delivery-1, delivery-2 or deals-1, all uncommitted (named; no code change):**
| Harness | HEAD | Now | Cause |
|---|---|---|---|
| world-countries-1 | 165/13 | 164/14 → **165/13** | en-SG has 28 own keys, not 23: delivery-2's postal-code wording. Re-pinned with the reason. |
| event-types | 199/113 | 197/115 | Dashboard page lines from delivery-1 and deals-1 (as deals-1b §6) |
| order-charges | 281/7 | 273/15 | delivery-1: `delivery_fee_minor` in the writes; the v2 snapshot columns (as deals-1b) |
| france-vat-1 | 50/11 | 48/13 | delivery-1: `editDeliveryMinor` in `chargesForEdit` (as deals-1b) |
| tidy-2 | 44/0 | 43/1 | delivery-1: `lib/order-charges.ts` (as deals-1b) |
| costs-accounts-1 | 76/2 | stops at its till-pack chain | `_lp-pricing-copy-4` undo returns null on delivery's action-route edits (as deals-1b) |
| language-phase-1d2 | 432/1465 | 428/1469 | The same 4 Manage GET views deals-1b named (`countrySettings.deliveryAvailable` / `distanceUnit`). They now also carry `deliveryOffered`. Same views, same count. |
| schedule-graphics-places | 2 failed | stops at W49 | The Settings section list gained `delivery` (as deals-1b) |
| language-phase-1e-tidy | 58/89 | 57/90 | The sitemap's legal `lastmod` moved to 16 Dec (delivery-2's `PRIVACY_UPDATED` / `TERMS_UPDATED`) |
| plans-data-model | 119/35 | 118/36 | Same sitemap `lastmod` |
| us-legal-draft | 36/0 | 35/1 | /terms "Last updated" is now 16 December 2026 (delivery-2), not 1 November |
| delivery-1 | missing | 102/102 | This work (§8.1) |

**A one-off:**
| Harness | HEAD | Now | Cause |
|---|---|---|---|
| language-phase-0 | 145/19 | 144/20, then **145/19** on re-run | One webkit render check (`captionTemplate.weekCaptionValues`) failed once and passed on re-run. It was flaky, not a code change. |

### 8.3 Other harnesses that list files through git (run now and at HEAD)

| Harness | HEAD | Now | Cause |
|---|---|---|---|
| meta-sdk-1 | 15/0 | crashed → **15/0** | deal-utils; skip-missing filter added |
| pricing-copy-3 | 33/1 | crashed → **33/1** | deal-utils; filter added. The one failure is the same at HEAD (landing `what-it-does-copy.ts`) |
| pricing-copy-4 | 1115/42 | crashed → **1115/42** | deal-utils; filter added. The same 42 as HEAD |
| emails-i18n-1 | 510/0 | 509/1 | delivery-1: the email's DELIVERY box uses Tailwind oranges (`#FFF7ED`, `#FED7AA`, `#C2410C`), which breaks the emails-i18n-1b "one orange per email" rule. Open item 2. |
| till-pack-4 | 56/0 | 55/1 | "no screen changed by this pack": a dirty-tree check that lists every uncommitted screen (delivery-1, deals-1 and this work). Passes once committed. |
| inbox-2 | 45/1 | 45/1 | Same count. Now the runner's screen refuses `delivery-2.cjs` ("googleapis", the geocode URL its test asserts) as well as `emails-i18n-1.cjs` (refused at HEAD too). Open item 3. |
| loyalty-1 | crashes | crashes | The same `_lp-till-pack-2` patch failure at HEAD and now |
| compare-square-1, email-sender-1, inbox-1 | pass | pass | = |
| ui-literals, messages-split | — | same as deals-1b and delivery-2 (2 old landing files; 235/2) | = |

### 8.4 Harness files changed by delivery-3

- `scripts/delivery-3.cjs` (new) and `scripts/harnesses.json` (listed after delivery-2.cjs).
- `scripts/delivery-1.cjs`: re-pinned for `deliveryOffered`.
- `scripts/_delivery-1-live.cjs`: event reuse now needs the window covered.
- `scripts/costs-accounts-1.cjs`, `tidy-1.cjs`, `meta-sdk-1.cjs`, `pricing-copy-3.cjs`, `pricing-copy-4.cjs`: one `.filter(f => fs.existsSync(…))` line each.
  - Harmless after the deletion is committed.
- `scripts/pricing-pages.cjs` (34 → 35) and `scripts/world-countries-1.cjs` (en-SG 23 → 28): count re-pins with comments.

## 9 · Step 7: reference manual V16.54

`docs/reference-manual.md`, 104 lines changed:

**Version:**
- header and version line bumped to V16.54;
- Open items dated 16 December 2026.

**After Dominic deploys, new steps 8–10:**
- **8.** Delivery and deal slots go live. Their migrations have already run. Test on test-truck only; Gusto and Mondo stay `delivery_on = false`.
- **9.** Add `GOOGLE_MAPS_API_KEY`, redeploy, then run `_delivery-2-live.cjs --with-key`.
- **10.** Check that the FAQ translator has redone the 61 delivery translations.

**Elsewhere:**
- Item 97 struck: "✅ Built V16.54".
- **New V16.54 change block:**
  - delivery: the UK now, other countries once the key is added; the gate; the formats; what customers and kitchens see;
  - deal slots: quantity, choices from categories, subcategories or items, one code path, the 20261171 conversion.
- **A RULE added to §8 Deal management.**
- **New §8b, Delivery orders:**
  - the gate;
  - per-truck settings and per-event off;
  - the address formats and lookups;
  - the HK District label;
  - retention and privacy;
  - the harnesses.
- **Cross-references** point to §8b.

**Sources:** delivery-2 §2 and §7, the delivery-1 reports, deals-1b §8.

## 10 · Open items

1. **The Google key.** Until `GOOGLE_MAPS_API_KEY` is set, delivery is GB-only everywhere, consistently (Manage, /features, the FAQ, the PDF). Then run `_delivery-2-live.cjs --with-key`.
2. **The email's DELIVERY box colours** (delivery-1) break the emails-i18n-1b one-orange rule. I didn't change them, because it's a visual call. My suggestion: a neutral slate box with the logo orange `#F26B1D` badge, or all slate.
3. **The harness runner's screen** (`run-harnesses.cjs`) refuses `delivery-2.cjs` for the word "googleapis" (the URL its pure test asserts) and `emails-i18n-1.cjs` (refused at HEAD too). Either one blocks a full `run-harnesses` run.
   - I didn't get round the screen. It needs a named exemption, like forecast-3's, or a rewording that you approve.
4. **The FAQ translator** hasn't redone the delivery FAQ (61 rows on the old source). Check after its next hourly run.
5. **The 88 pre-existing structural keys** in fil-PH, hi-IN, ta-LK, ur-PK and vi-VN (not delivery or deals).
6. **zh-TW's region label is also 地區.** Taiwan's format has no District field, so I left it alone.
7. **`docs/forecast-3/outlook-example.json`** shows as modified (a date inside it). That was written at 21:57 on 15 Dec by `forecast-3.cjs`, before this work. I left it as it is.
8. **The live script now creates a new "delivery-1 test" event** whenever today's existing ones don't cover its window. Today there are two open ones on test-truck.

## 11 · SQL run (all read-only: `begin read only` … `rollback`)

### 11.1 My own queries (scratch `fresh.cjs`, `faq.cjs`, `zh.cjs`, `ev.cjs`)

```sql
select dashboard_token from trucks where id = 'test-truck';
select id from truck_events where truck_id = 'test-truck' and status in ('open','confirmed') and event_date = (now() at time zone 'Europe/London')::date order by start_time limit 1;
select id, show_in, status, question_en, answer_en, answer_single_plan_en, updated_at from public.faq_items where id = 'fa000002-0000-4000-8000-00000000de01';
select status, (source_hash = $1) as current_source, count(*)::int as n, min(translated_at) as oldest, max(translated_at) as newest from public.faq_translations where item_id = 'fa000002-0000-4000-8000-00000000de01' group by 1, 2 order by 1, 2;
select status, count(*)::int as n, max(translated_at) as newest from public.faq_translations where translated_at > now() - interval '24 hours' group by 1 order by 1;
select max(translated_at) as last_any from public.faq_translations;
select country_code, enabled, address_format from public.country_settings where locale = 'zh-HK' order by 1;
select venue_name, start_time, end_time, status, created_at from truck_events where truck_id = 'test-truck' and event_date = (now() at time zone 'Europe/London')::date order by created_at;
select order_type, status, count(*)::int n from orders where truck_id = 'test-truck' and created_at >= (now() at time zone 'Europe/London')::date group by 1,2 order by 1,2;
select id, delivery_on from trucks where slug in ('pizzeria-gusto','pizza-pasta-mondo-on-tour');
```

### 11.2 The live scripts' reads (each run; writes go through the app's routes only)

`_delivery-2-live.cjs`:
```sql
select id, slug, country, delivery_on, delivery_radius_m, dashboard_token from trucks where id = $1;
select id, postcode from truck_events where truck_id = $1 and status in ('open', 'confirmed') and event_date = (now() at time zone 'Europe/London')::date order by start_time limit 1;
select country_code, enabled, delivery_available, distance_unit, address_format from country_settings where country_code = $1;
select * from country_settings where country_code = any($1);
select * from trucks where id = $1;
select id, slug, delivery_on from trucks where slug in ('pizzeria-gusto', 'pizza-pasta-mondo-on-tour');
select id from trucks where delivery_on = true;
```

`_delivery-1-live.cjs`:
```sql
select id, dashboard_token, country, plan, default_auto_open, default_auto_close from trucks where id = $1;
select delivery_on, delivery_radius_m, delivery_fee_minor, delivery_free_from_minor, delivery_min_order_minor, delivery_mins, delivery_max_per_30 from trucks where id = $1;
select id from truck_events where truck_id = $1 and event_date = $2 and venue_name = 'delivery-1 test' and status in ('confirmed', 'open') and start_time <= $3::time and end_time >= $4::time order by created_at desc limit 1;
select order_key from orders where truck_id = $1 and event_id = $2 and status in ('pending','confirmed','modified','cooking','ready');
select count(*)::int n from orders where truck_id = $1 and event_id = $2 and status in ('pending','confirmed','modified','cooking','ready');
select o.stripe_charges_enabled from trucks t join operators o on o.id = t.operator_id where t.id = $1;
select count(*)::int as n from orders where truck_id = $1 and event_id = $2 and order_type = 'delivery' and (slot is null or delivery_due_at is null) and created_at >= $3;
select food_minor, delivery_fee_minor, total_minor, order_type from orders where order_key = $1;
select food_minor, delivery_fee_minor, total_minor from orders where order_key = $1;
select delivery_override, delivery_address, delivery_distance_m from orders where order_key = $1;
select slot, delivery_due_at from orders where order_key = $1;
select show_paid_step, completion_presses from trucks where id = $1;
select status, status_before_collected from orders where order_key = $1;
select status from orders where order_key = $1;
select id, delivery_on from trucks where id in ('pizzeria-gusto', 'pizza-pasta-mondo-on-tour') or slug in ('pizzeria-gusto', 'pizza-pasta-mondo-on-tour') or name ilike 'Pizzeria Gusto%' or name ilike 'Pizza Pasta Mondo%';
select id from trucks where delivery_on = true;
```

`_deals-1-live.cjs`:
```sql
select id, slug, dashboard_token from trucks where id = $1;
select id, name, slug, is_active from menu_categories where truck_id = $1;
select id, stock_count from menu_items_db where truck_id = $1 and name = $2 and is_active;
select * from bundles_db where truck_id = $1 order by sort_order;
select slot_1_choices, slot_2_choices from bundles_db where truck_id = $1 and name = 'Old Style Duo';
select slot_1_qty, slot_2_choices from bundles_db where id = $1;
select id, start_time, end_time, status from truck_events where truck_id = $1 and event_date = $2 and venue_name = 'deals-1 test' and status in ('confirmed','open') order by created_at desc limit 1;
select order_key from orders where truck_id = $1 and event_id = $2 and status in ('pending','confirmed','modified','cooking','ready');
select count(*)::int n from orders where truck_id = $1 and event_id = $2 and status in ('pending','confirmed','modified','cooking','ready');
select b.name, ed.active from event_deals ed join bundles_db b on b.id = ed.bundle_id where ed.event_id = $1;
select count(*)::int n from orders where truck_id = $1 and event_id = $2;
select id, order_key, deals, items, total, status, line_notes from orders where order_key = $1;
select count(*)::int n from orders where truck_id = $1 and customer_name like 'Old Tamper%';
select order_key, customer_name, deals from orders where truck_id = $1 and event_id = $2 and customer_name in ('Share Sam','Party Pat','Old Olive') order by created_at desc;
select deals, status from orders where order_key = $1;
select deals from orders where order_key = $1;
select pg_get_functiondef('public.till_sealed_lines'::regproc) d;
select items, deals from orders where order_key = $1;
select id, order_key, customer_name, items, deals, total, notes, line_notes from orders where order_key = $1;
select id, customer_name, items, deals, total from orders where order_key = $1;
select items, deals, line_notes from orders where order_key = $1;
```

No write SQL was run. No migration was written or applied.

## 12 · Files changed by delivery-3 (all uncommitted, on top of the uncommitted delivery-1/2 and deals-1 work)

**Code:**
- `lib/country-settings-types.ts` (`deliveryOffered`) and `lib/country-settings.ts` (computes it with `lookupReady`).
- `lib/faq/live-values.ts`, `components/pricing/PlanTable.tsx`, `components/public/landing/FeaturesPlanTable.tsx` and `lib/plans-pdf.ts`: read `deliveryOffered`.
- `lib/plan-offer.ts` and `lib/feature-table.ts`: comments only.
- `lib/address-formats.ts` (`DeliveryLocalityLabel`, hk `deliveryLocalityLabel: 'district'`) and `lib/delivery/address.ts`.
- `app/(app)/trucks/[slug]/order/page.tsx`: the deal-utils import, `calcDealOriginalPrice` and `getSlotOptions`.
- `lib/deal-utils.ts`: deleted.

**Messages and manual:**
- `messages/en-GB.json` plus the 59 bases: `delivery.townLabel.district`, `featuresPage.detail.delivery`; zh-HK `address.label.region` 區域.
- `docs/i18n/back/*.json` (59) and the split namespace files (`split-messages`).
- `docs/reference-manual.md` (V16.54).

**Scripts:** see §8.4.

## Undo (only if Dominic asks)

**Code and messages** (none of this is committed):
- Restore `lib/deal-utils.ts` from `/private/tmp/claude-501/s/919509573468/scratchpad/d3/removed/deal-utils.ts`. At HEAD it is also `git checkout HEAD -- lib/deal-utils.ts`.
- In the order page, put back the `calculateDealOriginalPrice as calcOrigPrice` import from `@/lib/deal-utils`, the `calcOrigPrice(...)` call and `getSlotOptions`.
- Remove `deliveryOffered` from `lib/country-settings-types.ts` and `lib/country-settings.ts` (plus the `lookupReady` import). Switch the four readers back to `deliveryAvailable`.
- Remove `DeliveryLocalityLabel`, `delivery.localityLabel` and hk's `deliveryLocalityLabel` from `lib/address-formats.ts`. In `lib/delivery/address.ts`, use `loc?.label ?? 'area'` again.
- Remove the two keys from `messages/*.json` and `docs/i18n/back/*.json`. Set zh-HK `address.label.region` back to 地區. Run `node scripts/split-messages.cjs`.
- Restore the manual from `/private/tmp/claude-501/s/919509573468/scratchpad/d3/reference-manual.before.md`.
- Expire the local marketing cache again afterwards (`scripts/revalidate-pages.cjs` against local `/api/revalidate`).

**Harnesses:**
- Delete `scripts/delivery-3.cjs` and its line in `scripts/harnesses.json`.
- Revert the §8.4 one-line edits.

**Data:** none to undo. Only test-truck test events and orders were created, through the app, as every earlier delivery and deals run did.
