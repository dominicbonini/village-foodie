# manual-v16-39 — reference manual V16.38 → V16.39

**25 November 2026 · branch `france-vat-1` · commit `06ac9948` (not pushed)**

## 1 · What was applied

The source is `~/Downloads/reference-manual-delta-v16-39.md`, applied as its HOW TO APPLY section says.

1. **Version → V16.39** (the next free number) in both places: header line 1 and `**Version 16.39**`. A grep shows they agree.
2. **Changelog:** section A at the top of `# Changelog`, word for word, plus an **OBSERVED when applying** line with section E's results (§2).
3. **Open items:**
   - the heading is now `(V16.39, 25 November 2026)`;
   - **55:** kept; the "V16.39 — the re-enable plan" paragraph added after the V16.38 deadline paragraph;
   - **57, 58, 59:** each item's V16.38 text struck, with the V16.39 text after it. No second list was started.
4. **§91:** section C's four bullets added at the end of the bullet list, before the closing `---`:
   - an unasked change in a dry run is left out;
   - prices loaded from the vendor's own API;
   - yearly-only "from" prices;
   - the Competitor check keeps prices current.
5. **Committed:** `docs/reference-manual.md` only.
   - `compare-research-6-report.md` (`745c640e`) and `compare-research-7-report.md` (`3d45e9db`) were already committed, so the "if
     untracked" step didn't apply.
   - Other sessions' uncommitted changes were left untouched.

## 2 · Section E (read-only, 25 Nov 2026 16:13 UTC), as shown in chat

```sql
select count(*) filter (where auto_publish and auto_live and not coalesce(admin_off,false)) as live,
       string_agg(country_code, ' ' order by country_code) filter (where auto_publish and auto_live and not coalesce(admin_off,false)) as live_list
  from public.comparison_publish;
select country_code, auto_publish, auto_live from public.comparison_publish where country_code = 'AE';
select file_path, result, imported_at from public.data_imports order by imported_at desc limit 1;
```

| Check | Observed | Delta expected |
|---|---|---|
| live | **61**, exactly section A's list | 61 ✅ |
| AE | false / false | ✅ |
| newest `data_imports` | `data/compare-research-7/competitors.json`, ok, 16:05:19 UTC | ✅ |
| `DATA_FILES` | 12 | 12 ✅ |

## 3 · Differences and flags

- **Reality matches the delta.** Nothing in the prompt or the delta arrived garbled, and no instruction contradicted another.
- **One reading.** Items 57–59 already carried a struck V16.37 text and a live V16.38 text. "Strike the old text" was applied to the
  V16.38 text.
  - It was struck line by line, so the item 58 line that was already struck (Toss Place) isn't wrapped in a second `~~` pair.
  - The V16.39 text follows each item.
- **One wording difference between the delta and the compare-research-7 report.** The delta says Zyda's yearly "from" prices are
  counted "by the yearly-only precedent (Foodics OM, Ewity MV)". The report gave the "from"-price precedent (Eats365, Oddle). Both
  apply; the manual has the delta's words, as instructed.
- The first read of the delta file failed ("No such file") a moment before it appeared in Downloads (16:12); the second read worked.

## 4 · Not done

- No push, no deploy, no database writes (read-only SQL only), no `.env` file opened.
- No file changed apart from the manual. This report is written after the commit and is not committed.
