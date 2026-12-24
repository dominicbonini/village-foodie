# faq-failed-check — why Admin › FAQ says "39 published · 24 translating · 15 with failed translations"

24 December 2026. This was a read-only check. Nothing was changed: no code, no database writes, no deploy, no push. The FAQ translator was not run or enabled; its workflow is still `disabled_manually` (item 151). No dev server or browser was used, and nothing was left running. The production queries were light: each had a LIMIT or an aggregate, and read only the columns needed. Every statement is in §7.

**Flags:** no part of the brief arrived garbled, and no two instructions contradicted each other.

---

## 1. Summary

The numbers on the summary line are almost all caused by Admin's counting. Only 4 questions-in-a-language are actually broken on public pages:

| What | Questions | Real public effect |
|---|---|---|
| Failed in **fil-PH / ta-LK / ur-PK**: "not returned by the model", 19–22 Nov | 14 | **None.** No switched-on country uses these locales, so no visitor ever reads them, and the translator has deliberately skipped them since plans-everywhere-4 (19 Nov). |
| Failed in **th-TH / lo-LA / si-LK**: …5012 "How does HatchGrab compare with Hatches Up?" (23 Dec 18:01 run) | 1 | **Hidden on the Thailand, Laos and Sri Lanka pages.** |
| "Translating", 23 of the 24: every language a country uses is up to date | 23 | **None.** They count as "translating" only because they lack rows in the 5 locales no country uses. |
| "Translating", 1 of the 24: …5003 "Can I keep my card machine?", all 71 rows stale | 1 | **Hidden on every non-English page** (known: manual item 147). |

The Admin counter measures each question against all **59** language bases (`TRANSLATED_BASES = LANGUAGE_BASES`). But the translator only translates the **54** bases that a switched-on country uses (`translatableLocales`). The other 5 are vi-VN, hi-IN, ur-PK, fil-PH and ta-LK. Because of this gap, no question can ever reach "up to date". The 16 failed rows from November in those unused locales are never retried, so Admin also counts them as failures forever.

## 2. The failed rows (brief point 1)

There are 19 failed rows in `faq_translations`, all for questions (no section titles), all on published items. Every one still carries its question's current source_hash, so all 19 count in Admin.

### Grouped by reason

| Reason | Rows | When |
|---|---|---|
| `not returned by the model` | 16 | 19 Nov 14:46 → 22 Nov 00:39 UTC (the November runs) |
| `answer: the plan name "ไม่มีค่ารายเดือน" typed in (plan names come from live values)` | 1 | 23 Dec 18:01:09 UTC |
| `answer: the plan name "ບໍ່ມີຄ່າລາຍເດືອນ" typed in …` | 1 | 23 Dec 18:01:09 UTC |
| `answer: the plan name "මාසික ගාස්තුවක් නැත" typed in …` | 1 | 23 Dec 18:01:09 UTC |

### The rows

| Item | Question | Locale | Reason | translated_at (UTC) |
|---|---|---|---|---|
| …0023 | How is HatchGrab different from a till like Square? | fil-PH | not returned by the model | 19 Nov 14:46 |
| …0004 | Is there a contract? Can I cancel anytime? | fil-PH | not returned by the model | 19 Nov 22:21 |
| …0009 | Can I try HatchGrab before signing up? | fil-PH | not returned by the model | 20 Nov 03:40 |
| …0025 | Can I change my menu or mark items as sold out? | fil-PH, ta-LK, ur-PK | not returned by the model | 21 Nov 19:43 |
| …0026 | Can customers order ahead for a later day or an event? | fil-PH | not returned by the model | 21 Nov 19:45 |
| …0018 | How do customers find out where I'm trading? | fil-PH | not returned by the model | 21 Nov 19:46 |
| …0019 | Can HatchGrab automatically reply to customers' WhatsApp messages? | fil-PH | not returned by the model | 21 Nov 19:48 |
| …0020 | Can HatchGrab help me create social media posts? | fil-PH | not returned by the model | 21 Nov 19:50 |
| …0005 | What if I only trade part of the year? | fil-PH | not returned by the model | 22 Nov 00:31 |
| …0011 | How do I get paid for online orders? | fil-PH | not returned by the model | 22 Nov 00:34 |
| …0008 | Do my customers need to download an app? | fil-PH | not returned by the model | 22 Nov 00:35 |
| …0012 | Can I control how many orders I receive at once? | fil-PH | not returned by the model | 22 Nov 00:37 |
| …0013 | Do online and walk-up orders appear on the same screen? | fil-PH | not returned by the model | 22 Nov 00:37 |
| …0016 | Can I show allergen information? | fil-PH | not returned by the model | 22 Nov 00:39 |
| …5012 | How does HatchGrab compare with Hatches Up? | lo-LA | plan name "ບໍ່ມີຄ່າລາຍເດືອນ" typed in | 23 Dec 18:01 |
| …5012 | How does HatchGrab compare with Hatches Up? | si-LK | plan name "මාසික ගාස්තුවක් නැත" typed in | 23 Dec 18:01 |
| …5012 | How does HatchGrab compare with Hatches Up? | th-TH | plan name "ไม่มีค่ารายเดือน" typed in | 23 Dec 18:01 |

That makes 14 distinct items in fil-PH/ta-LK/ur-PK, plus …5012: **15 items**, which matches Admin's "15 with failed translations".

### Two causes, not one

The failures have two separate causes. Neither involves a placeholder like `{terminal.keep}`, a brace, banned wording, length, a refused request or a regional variant.

**Cause A: an orphan "not returned" result in locales nobody uses (16 rows, 14 items).** In the November runs, the model's reply left out fil-PH (and once ta-LK and ur-PK). The translator stores a locale the reply omits as `failed`, "not returned by the model" (`lib/faq/translator.ts:198`). On 19 Nov, plans-everywhere-4 limited the translator to the locales of switched-on countries (`translatableLocales`, `lib/faq/translation.ts:50–60`). Its own comment lists fil-PH, ur-PK and ta-LK among the skipped locales. These rows have been frozen since then:
- the translator never asks for those locales again, so the rows never retry;
- the English never changed, so the rows never go stale either;
- Admin's `translationStatus` (`lib/faq/translation.ts:176–178`) counts every failed row on the current hash, in any locale, so they stay on the summary line for good.

`country_settings` has **no row at all** for fil-PH, ta-LK or ur-PK (§7, query 3). Sri Lanka (LK) uses si-LK.

**Cause B: a false positive in the plan-name check (3 rows, 1 item, the 23 Dec 17:59 GMT run).** …5012's English answer begins: "HatchGrab has **no monthly fee** on {payg.name} ({payg.fee} on online orders) …". In Thai, Lao and Sinhala, the pay-as-you-go plan's local name is literally the phrase "No monthly fee":
- lib/i18n/glossary/th.json:150 `"payAsYouGo": "ไม่มีค่ารายเดือน"`, lo.json:180 and si.json:180 likewise;
- the same words appear in `messages/th-TH.json` `planNames`.

So a faithful translation of "no monthly fee" matches a plan name word for word. `fieldProblem` (`lib/faq/translation.ts:128`) refuses any plan name the English does not contain outside its tokens, and it refuses this one. The other 51 bases passed because in their languages the plan's name is not the same phrase as "no monthly fee". This is the same kind of clash as Czech "Pro" (= "For"), which `ORDINARY_WORDS` already allows (`lib/faq/translation.ts:104`).

## 3. The 24 "translating" (brief point 2)

The Admin counter (`components/admin/FaqTab.tsx:389`) counts an item as "translating" when it has no current-hash failures and `fresh < TRANSLATED_BASES.length`, where fresh is the number of bases whose every visitor language would show it. That length is 59. Here is what each published item looks like against the 54 bases in use and the 5 that are not, using the current English hash recomputed in SQL (the method is in §7):

| Group | Items | 54 used bases | 5 unused bases (vi-VN, hi-IN, ur-PK, fil-PH, ta-LK) |
|---|---|---|---|
| **Really waiting: English changed** | …5003 Can I keep my card machine? | 0 fresh, **54 stale** (and its 17 variant rows stale too) | all 5 missing |
| Up to date, unused locales partly missing | …0001, 0002, 0003, 0006, 0007, 0014, 0015, 0021, 0024, 0027 (10) | 54/54 fresh | hi-IN, ur-PK, vi-VN fresh; fil-PH and ta-LK missing |
| Up to date, unused locales all missing | …1002, 1006, 1007, 1011, 5001, 5007, 5008, 5009, 5010, 5011, 5101, de01, fbb5 (13) | 54/54 fresh | all 5 missing (created after 19 Nov) |

So yes: none of the 24 is failed. Only **one** of them (…5003) is stale and waiting for the paused translator. The other **23 are fully translated in every language a country uses**. They show as "translating" only because of rows in 5 locales that the translator deliberately never fills. No item has a missing row in a used base, and there are no stale or failed variant rows apart from …5003's.

Note: the counter's comment and `lib/faq/translation.ts:167` still say "28 bases". The list grew to 59 in later language rounds, while the translator's own scope became the enabled countries' locales. The two drifted apart, and that gap is the whole story behind the 23.

## 4. What fixes them (brief point 3)

| Item(s) | Retries by itself on the next run? | What's needed |
|---|---|---|
| …5003 (stale, all languages) | **Yes.** `jobFor` gives it a full job (54 bases + variants). | Nothing beyond the planned run after the db-load-fixes deploy (items 149/150 → 151). |
| …5012 th/lo/si (plan-name false positive) | **It will retry** (failed rows in used locales are re-asked) **but will almost certainly fail again**: the correct words are the plan name. | A small code change (below). |
| 14 items in fil-PH/ta-LK/ur-PK (orphans) | **No, never** (those locales are outside the translator's scope). | A counter change (below), or leave it and accept the noise. |
| 23 "translating" | Nothing to retry; they are already complete. | The same counter change. |

### Smallest fixes (not built)

**Fix 1: …5012 (the 3 hidden languages).** Add the three phrases to `ORDINARY_WORDS` in `lib/faq/translation.ts`, exactly as Czech "Pro" was added:
```ts
export const ORDINARY_WORDS = { cs: ['Pro'], th: ['ไม่มีค่ารายเดือน'], lo: ['ບໍ່ມີຄ່າລາຍເດືອນ'], si: ['මාසික ගාස්තුවක් නැත'] }
```
This is a one-line change with a comment, plus a unit case in the faq check. It takes about 15 minutes, and the translator would then need to re-ask just those 3 rows, at a cost of about a cent.
- The cost is the same one accepted for Czech: in those three languages, a translation that typed the pay-as-you-go name itself would pass this one check. The risk is small, because typing the name there just means saying "no monthly fee", which is true.
- Do not reword the English instead. Any natural translation of "no monthly fee" gives the same words. A new hash would also hide …5012 in **all** languages until the translator re-did all 59+ rows.
- Optional for later: in those three languages the sentence will read "No monthly fee on No monthly fee", because the plan name repeats the phrase. That is a copy point, not a blocker.

**Fix 2: the counter (the 14 + 23 false flags).** Make Admin use the translator's own scope:
- In `translationStatus` / `coveredBases` (`lib/faq/translation.ts:176–184`), count only the bases in `translatableLocales(enabled locales)`.
- Keep only failures in those locales.
- Pass the enabled locales from the server code that builds Admin › FAQ's summaries. It reads `country_settings` once; the translator run already does the same read.

The effort is about 45–60 minutes including check updates. After it, the line would read "1 translating · 1 with failed translations" today, and "all translations up to date" after Fix 1 and the next run.
- Lighter alternative: delete the 16 orphan failed rows. That needs a committed migration and a data-change approval, and it clears only the "failed" part, not the 23 "translating". I don't recommend it on its own.
- Leaving it alone is harmless to visitors. The only cost is that the counter stays noisy and hides real problems like …5012 among the false ones.

## 5. Live effect (brief point 4)

Under the public rule (`shownRow`, `lib/faq/translation.ts:156`), on a non-English page the first row in the locale's chain decides. A fresh row shows the question; a stale or failed row, or no row at all, hides it. English pages always fall back to the English.

| Question | Hidden in | Countries affected |
|---|---|---|
| …5003 Can I keep my card machine? | **Every non-English locale**: all 54 used bases and all 17 variants with their own row (the es-* Americas variants), so all 90 enabled non-English locales | Every country with a non-English page. English pages (GB, IE, US, AU, NZ, CA, …) show the English. en-US has a stale row of its own and falls back to the English. |
| …5012 How does HatchGrab compare with Hatches Up? | th-TH, lo-LA, si-LK | Thailand, Laos, Sri Lanka (wherever the question would otherwise appear there) |
| The 14 fil-PH/ta-LK/ur-PK items | Those locales only | **None**: no enabled country uses them |

Nothing else is hidden. The other 37 published questions show in every language a switched-on country uses.

## 6. Open points for Dominic

1. Fix 1 (`ORDINARY_WORDS` for th/lo/si): build it? If yes, it goes in with the next batch and the run after the db-load-fixes deploy re-asks the 3 rows.
2. Fix 2 (the counter follows the translator's scope): build it, or leave the counter noisy?
3. No action is needed for …5003. It clears with the first translator run after deploy (item 151).

## 7. SQL run (all read-only, production, via the Supabase MCP)

1. Failed rows grouped by reason:
```sql
select left(coalesce(reason,'(none)'),200) as reason, count(*) as n, min(translated_at) as first_at, max(translated_at) as last_at
from public.faq_translations where status = 'failed' group by 1 order by 2 desc limit 100;
```

2. Failed rows, listed:
```sql
select t.item_id, t.section_id, t.locale, left(coalesce(t.reason,'(none)'),90) as reason, t.translated_at, left(i.question_en,70) as question_en, i.status as item_status, t.source_hash = (select t2.source_hash from public.faq_translations t2 where t2.item_id = t.item_id and t2.status='ok' order by t2.translated_at desc limit 1) as hash_same_as_newest_ok
from public.faq_translations t left join public.faq_items i on i.id = t.item_id
where t.status = 'failed' order by t.translated_at, t.item_id, t.locale limit 100;
```

3. Are the failing locales used by a country?
```sql
select country_code, locale, enabled from public.country_settings where locale in ('fil-PH','ta-LK','ur-PK','th-TH','lo-LA','si-LK') order by locale limit 20;
```

4. …5012's English answer:
```sql
select id, answer_en from public.faq_items where id = 'fa000002-0000-4000-8000-000000005012' limit 1;
```

5. Checking the hash recipe in SQL. It mirrors `itemSourceHash`: sha256 of `JSON.stringify(['item', q, a, single|null])`. It matched a stored hash for 38 of 39 items; the 39th is …5003, all of whose rows are stale.
```sql
with h as (
  select i.id, encode(sha256(convert_to('["item",' || to_json(i.question_en)::text || ',' || to_json(i.answer_en)::text || ',' ||
    case when coalesce(regexp_replace(i.answer_single_plan_en, '^\s+|\s+$', '', 'g'), '') <> '' then to_json(i.answer_single_plan_en)::text else 'null' end || ']', 'UTF8')), 'hex') as cur
  from public.faq_items i where i.status = 'published')
select count(*) as published,
  count(*) filter (where exists (select 1 from public.faq_translations t where t.item_id = h.id and t.source_hash = h.cur)) as items_with_a_row_on_computed_hash
from h;
```

6. Non-English locales of enabled countries (90; they reduce to 54 of the 59 bases):
```sql
select string_agg(distinct locale, ',' order by locale) as enabled_locales, count(distinct locale) as n
from public.country_settings where enabled and locale not like 'en-%';
```

7. Each item against the 59 bases (fresh, stale, failed or missing; used and unused):
```sql
with h as (
  select i.id, i.question_en, encode(sha256(convert_to('["item",' || to_json(i.question_en)::text || ',' || to_json(i.answer_en)::text || ',' ||
    case when coalesce(regexp_replace(i.answer_single_plan_en, '^\s+|\s+$', '', 'g'), '') <> '' then to_json(i.answer_single_plan_en)::text else 'null' end || ']', 'UTF8')), 'hex') as cur
  from public.faq_items i where i.status = 'published'),
b as (select unnest(array['fr-FR','de-DE','es-ES','it-IT','pt-PT','nl-NL','sv-SE','da-DK','nb-NO','pl-PL','cs-CZ','hu-HU','sk-SK','ro-RO','hr-HR','sl-SI','fi-FI','et-EE','lv-LV','lt-LT','el-GR','bg-BG','pt-BR','ms-MY','ja-JP','zh-HK','th-TH','ar-AE','id-ID','vi-VN','is-IS','sr-RS','tr-TR','ko-KR','zh-TW','he-IL','ru-KZ','uk-UA','kk-KZ','uz-UZ','az-AZ','ka-GE','hy-AM','mn-MN','hi-IN','bn-BD','ur-PK','ne-NP','fil-PH','sq-AL','bs-BA','mk-MK','ca-AD','sw-TZ','si-LK','ta-LK','km-KH','lo-LA','am-ET']) as base),
x as (
  select h.id, h.question_en, b.base, b.base in ('vi-VN','hi-IN','ur-PK','fil-PH','ta-LK') as unused,
    case when t.locale is null then 'missing' when t.source_hash <> h.cur then 'stale' when t.status = 'failed' then 'failed' else 'fresh' end as st
  from h cross join b left join public.faq_translations t on t.item_id = h.id and t.locale = b.base)
select right(id::text, 4) as id, left(question_en, 55) as q,
  count(*) filter (where not unused and st='fresh') as used_fresh,
  count(*) filter (where not unused and st='stale') as used_stale,
  count(*) filter (where not unused and st='failed') as used_failed,
  count(*) filter (where not unused and st='missing') as used_missing,
  string_agg(base || ':' || st, ' ' order by base) filter (where unused) as unused_bases
from x group by id, question_en order by used_fresh, id limit 50;
```

8. Stale or failed variant rows (not bases):
```sql
with h as (
  select i.id, encode(sha256(convert_to('["item",' || to_json(i.question_en)::text || ',' || to_json(i.answer_en)::text || ',' ||
    case when coalesce(regexp_replace(i.answer_single_plan_en, '^\s+|\s+$', '', 'g'), '') <> '' then to_json(i.answer_single_plan_en)::text else 'null' end || ']', 'UTF8')), 'hex') as cur
  from public.faq_items i where i.status = 'published')
select right(h.id::text, 4) as id, case when t.source_hash <> h.cur then 'stale' else t.status end as st, count(*) as n,
  string_agg(t.locale, ',' order by t.locale) as locales
from h join public.faq_translations t on t.item_id = h.id
where t.locale not in ('fr-FR','de-DE','es-ES','it-IT','pt-PT','nl-NL','sv-SE','da-DK','nb-NO','pl-PL','cs-CZ','hu-HU','sk-SK','ro-RO','hr-HR','sl-SI','fi-FI','et-EE','lv-LV','lt-LT','el-GR','bg-BG','pt-BR','ms-MY','ja-JP','zh-HK','th-TH','ar-AE','id-ID','vi-VN','is-IS','sr-RS','tr-TR','ko-KR','zh-TW','he-IL','ru-KZ','uk-UA','kk-KZ','uz-UZ','az-AZ','ka-GE','hy-AM','mn-MN','hi-IN','bn-BD','ur-PK','ne-NP','fil-PH','sq-AL','bs-BA','mk-MK','ca-AD','sw-TZ','si-LK','ta-LK','km-KH','lo-LA','am-ET')
  and (t.source_hash <> h.cur or t.status = 'failed')
group by 1, 2 order by 1 limit 50;
```
Result: only …5003, with 17 stale variant rows (en-US and the 16 es-* Americas variants).

This report is not committed; it was not asked for. Commit it with the next batch if wanted.
