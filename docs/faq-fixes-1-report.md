# faq-fixes-1 — the th/lo/si plan-name false positive, and Admin › FAQ's counts follow the translator's languages

24 December 2026. Branch `batch-2`. Code commit **67fa1e6a**; this report is committed after it. Local `main` is level with `batch-2`.
Not deployed and not pushed. The FAQ translator was not run or enabled; the workflow is still `disabled_manually`. There were no
production database writes: the SQL in §7 is reads only. No dev server or browser was needed, as the checks are harness and
fixture runs. Test files ran one at a time, and nothing is left running.

**Flags:** no part of the brief arrived garbled, and no two instructions contradicted each other. One point to note on check 4: the
brief expected "nothing failed except anything genuinely failed in a used language". The Hatches Up rows in th-TH, lo-LA and si-LK
are such a case. They stay stored as `failed` until the translator re-asks them, so the expected line still shows "✕ 1" (§4).

---

## 1. Summary

| | Before | After (on `batch-2`) |
|---|---|---|
| Admin › FAQ line (today's data) | ✓ 39 published · ● 24 translating · ✕ 15 with failed translations | ✓ 39 published · ● 1 translating · ✕ 1 with failed translations |
| Hatches Up answer in th-TH, lo-LA, si-LK | refused as "plan name typed in" | passes the check; re-asked on the first translator run after the deploy |
| Languages counted per question | 59 bases | 54 bases (the ones the translator translates) |
| Public pages | unchanged | unchanged |

After the first translator run following the deploy, the line should read **"✓ 39 published, all translations up to date"**. That
run re-translates …5003 and re-asks …5012's three rows.

## 2. The plan-name check (brief point 1)

**Change:** the one-line fix from the diagnosis, in `lib/faq/translation.ts`:
```ts
export const ORDINARY_WORDS: Readonly<Record<string, readonly string[]>> = { cs: ['Pro'], th: ['ไม่มีค่ารายเดือน'], lo: ['ບໍ່ມີຄ່າລາຍເດືອນ'], si: ['මාසික ගාස්තුවක් නැත'] }
```
In Thai, Lao and Sinhala the pay-as-you-go plan's own name (`messages/<locale>.json` `planNames.payg.name`) is literally "No monthly
fee". So the faithful translation of "HatchGrab has no monthly fee on {payg.name}" is those exact words, and `fieldProblem` refused
it as a typed plan name. The exemption works like Czech "Pro": per language, case and whole word, and only for that one name.

**It still refuses a genuinely wrong plan name.** Tested in all three languages against the real refused texts:

| Case | Result |
|---|---|
| The stored refused answer (question + answer, verbatim from the 23 Dec 18:01 UTC rows) | **passes** `itemProblem` |
| The same text without the new ordinary word | fails with exactly the stored reason (`answer: the plan name "…" typed in (plan names come from live values)`) |
| The Unlimited plan's own name typed in (ไม่จำกัด / ບໍ່ຈຳກັດ / අසීමිත) | **fails**: plan name typed in |
| An English plan name typed in ("Pro") | **fails**: plan name typed in |
| A plan name typed in place of its token (`{unlimited.name}` → "Pay as you go") | **fails**: the token check |
| German, Tamil (ta-LK) | no ordinary words; Czech keeps only "Pro" |

The accepted cost is the same as for Czech: in those three languages, a translation that typed the pay-as-you-go name itself would
pass this one check. The risk is small, because typing that name there just means saying "no monthly fee", which is true of that plan.

## 3. Admin › FAQ's counts (brief points 2 and 3)

**Rule:** a question now counts only against the languages the translator actually translates. That list is
`translatableLocales(the switched-on countries' locales)`, the translator's own function (`scripts/faq-translate/main.ts` reads
`country_settings.locale where enabled` and passes it through the same function). It is not a hand-kept copy.

| File | Change |
|---|---|
| `lib/faq/translation.ts` | `translatedBasesOf(scope?)` (the bases in scope, in `TRANSLATED_BASES` order) and `translatorScopeOf(world)` (= `translatableLocales(world.countries.map(c => c.settings.locale))`; the world holds only switched-on countries). `translationStatus`, `coveredBases` and `summarize` take an optional `scope`: only bases in scope count, only visitor languages in scope must show the question, and only failures in scope count. With no scope (fixtures, old callers) everything counts as before. |
| `lib/admin/faq-actions.ts` | `translationSummaries(…, scope?)`; `listFaq` passes `translatorScopeOf(world)`. |
| `components/admin/FaqTab.tsx` | No more `TRANSLATED_BASES`. The summary line's "translating" count uses each question's own `total`. The "· n languages" chip and each badge's fallback total use `languagesOf(world)`, the same list. The per-question badges ("✓ Translations n/n up to date", "● Translating — within the hour (n/n)", "✕ n failed") read the scoped summary. |

- Today the scope covers **54 of the 59 bases**. fil-PH, hi-IN, ta-LK, ur-PK and vi-VN are neither "translating" nor "failed".
- **Old failed rows in the five unused bases** (16 rows from November: fil-PH ×14 items, ta-LK and ur-PK on …0025) are **left in the
  database untouched**. They simply stop counting.
- A failure in a used language still counts (th-TH is tested). A stale used base still means "translating". A stale row in a used
  regional variant (es-MX) still takes that language out of the count, because the public page hides it there. Stale rows in
  locales no country uses change nothing.
- **Public pages: no change.** `shownRow` keeps its signature, and `lib/faq/public.ts` is untouched (both checked).

## 4. Checks (brief point 4)

### Admin's line with today's data (read-only)

I took a snapshot of every published question's rows: each row's state (fresh, failed on the current hash, or stale), with the
current English hash computed in SQL (§7). The snapshot kept every row that can affect the count. Fresh rows in regional variants
were left out, because a fresh row never hides a question. I then ran the snapshot through the real code
(`node scripts/faq-fixes-1.cjs today <file>`):

```
before (all 59 bases): ✓ 39 published · ● 24 translating · ✕ 15 with failed translations
after  (54 bases the translator translates): ✓ 39 published · ● 1 translating · ✕ 1 with failed translations
  translating: …5003 Can I keep my card machine? (0/54)
  failed: …5012 How does HatchGrab compare with Hatches Up? — th-TH, si-LK, lo-LA
```
The "before" line matches what Admin shows live today, which confirms the snapshot.
- **Expected line after this change:** "✓ 39 published · ● 1 translating · ✕ 1 with failed translations".
  - The card-machine question shows as translating.
  - The only failure is the genuine one in used languages (…5012). Its three rows stay `failed` until the next translator run
    re-asks them with the fixed check.
- I didn't open Admin in a browser: there was no dev server running, and the counts come from the same functions the harness ran.

### Test files (one at a time)

| File | After | Before (same files, the 3 source changes stashed) | New failures |
|---|---|---|---|
| `scripts/faq-fixes-1.cjs` (new) | **36 passed, 0 failed** | — | — |
| `scripts/faq-1.cjs` | 171 passed, 39 failed | 175 passed, 35 failed | **4** |
| `scripts/faq-2.cjs` | 130 passed, 43 failed | 134 passed, 39 failed | **4** |
| `scripts/faq-3.cjs` | 160 passed, 38 failed | 160 passed, 38 failed | 0 |
| `scripts/faq-4.cjs` | crashes in §4 (`trial-column-1-table: no trial column — stale anchor`) | the same crash | 0 |
| `scripts/faq-email-1-b.cjs` | 25 passed, 0 failed | — | 0 |
| `scripts/faq-translate-fix.cjs` | 42 passed, 0 failed | — | 0 |
| `scripts/import-and-cs-fix.cjs` | 32 passed, 1 failed | 33 passed, 0 failed | **1** |

I skipped the screens harnesses (`faq-3-screens`, `faq-4-screens`, `faq-email-1-screens`), which need a dev server and a browser.

**The 9 new failures all pin the behaviour this brief asked to change.** None of them is a breakage:
- **faq-1 ×2:** "ORDINARY_WORDS is exactly Czech "Pro"", plus "lib/faq/translation.ts: none of … Pro …". The second fails only because
  the exact-line pin no longer strips the declaration before the grep.
- **faq-1 ×2 and faq-2 ×4:** the summary's "59 languages" and the indicators' "n/59" ("Translations 59/59 up to date", "(4/59)",
  listFaq's "…0008: 59/59"). The fixture world's switched-on countries now give a smaller scoped count.
- **import-and-cs-fix ×1:** "Czech is the only language with an ordinary word today".

I have not re-pinned them; that is Q1 in §6. Every other failure in faq-1, faq-2, faq-3 and faq-4 was already failing before this
change.

Type-check: `npx tsc --noEmit -p .` passed (exit 0). ESLint on the changed files passed.

## 5. Manual (brief point 5)

`docs/reference-manual.md` is now **V17.22**:
- **New section** "# FAQ fixes 1 — the plan-name check and Admin's translation counts (V17.22)".
- **FAQ § notes updated in place:** the indicators and `ORDINARY_WORDS`.
- **Changelog entry:** notes that the Hatches Up answer will be re-translated in th-TH, lo-LA and si-LK on the first translator run
  after the deploy.
- **Open items:** new **155** (…5012 hidden in TH/LA/LK until that run, and what to check after it) and **156** (the nine old pins,
  waiting on Q1).

## 6. Questions for Dominic

**Q1. The nine old harness checks that pin the previous behaviour** (faq-1 ×4, faq-2 ×4, import-and-cs-fix ×1). How should I handle
them?
- **A:** re-pin them to the new behaviour, marked "RE-PINNED (faq-fixes-1)" as before.
- **B:** leave them failing.

My recommendation is A.

## 7. SQL run (read-only, production, via the Supabase MCP)

The three refused answers and their questions (fixtures for the test):
```sql
select locale, answer, answer_single_plan from public.faq_translations
where item_id = 'fa000002-0000-4000-8000-000000005012' and locale in ('th-TH','lo-LA','si-LK') and status = 'failed' order by locale limit 3;
```
```sql
select locale, question from public.faq_translations
where item_id = 'fa000002-0000-4000-8000-000000005012' and locale in ('th-TH','lo-LA','si-LK') and status = 'failed' order by locale limit 3;
```
```sql
select question_en, answer_single_plan_en from public.faq_items where id = 'fa000002-0000-4000-8000-000000005012' limit 1;
```
The public plans' English names (the translator refuses these in every language):
```sql
select key, name, is_public from public.plans order by key limit 20;
```
Today's snapshot for check 4 (each published question's rows: f fresh, x failed on the current hash, s stale):
```sql
with h as (
  select i.id, i.question_en, encode(sha256(convert_to('["item",' || to_json(i.question_en)::text || ',' || to_json(i.answer_en)::text || ',' ||
    case when coalesce(regexp_replace(i.answer_single_plan_en, '^\s+|\s+$', '', 'g'), '') <> '' then to_json(i.answer_single_plan_en)::text else 'null' end || ']', 'UTF8')), 'hex') as cur
  from public.faq_items i where i.status = 'published')
select h.id, left(h.question_en, 50) as q,
  string_agg(t.locale || ':' || case when t.source_hash <> h.cur then 's' when t.status = 'failed' then 'x' else 'f' end, ' ' order by t.locale) as rows
from h left join public.faq_translations t on t.item_id = h.id
group by h.id, h.question_en order by h.id limit 50;
```
The switched-on countries' locales came from the diagnosis's query 6 (docs/faq-failed-check-report.md §7). They are embedded in
the test as a dated fixture.

## 8. Commits

- `d324e411`: faq-failed-check report (committed first, as asked).
- `67fa1e6a`: faq-fixes-1 code, test and manual V17.22.
- This report, committed next. Local `main` is set level with `batch-2`. Nothing pushed.
