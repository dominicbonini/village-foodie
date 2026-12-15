# manual-v16-37 — reference manual V16.36 → V16.37

**25 November 2026 · branch `france-vat-1` · commit `4bd5f57e` (not pushed)**

## 1 · What was applied

The source is `~/Downloads/reference-manual-delta-v16-37.md`, applied as its HOW TO APPLY section says.

1. **Version → V16.37** in both places: header line 1 `HatchGrab Engineering Reference Manual · V16.37` and front matter `**Version 16.37**`.
   A grep confirms both agree. V16.37 was the next free number; no other session had added one.
2. **Changelog:** the delta's V16.37 entry is at the top of `# Changelog`, word for word, plus two lines:
   - **OBSERVED when applying**, with today's read-only results (§2);
   - **"till-pack-1/1b and france-privacy-2: see their reports; recorded by the France chat."** V16.36 doesn't mention till-pack-1/1b,
     so this line applies (see §3).
3. **Open items:**
   - the heading is now `(V16.37, 25 November 2026)`;
   - **35:** marked deployed 24 Nov (`5df925d8`). What's left is Dominic's 401 / pages / test-kitchen checks, Ignored Build Step and
     Vercel → Usage after a week. The old V16.35 text is struck;
   - **40:** kept. The V16.36 observation is struck, and the new one is added (origin/main `5df925d8`, main `59ae6161`, france-vat-1
     `cde49a32`), with "the full batch goes out in ONE deploy after Dominic has tested it on localhost";
   - **51:** struck, ⛔ superseded (comparison pages publish automatically, §91; DE is live);
   - **new 55–59** under "Added V16.37": the Competitor check re-enable rule, Vercel Spend Management / Observability, the next research
     waves, the compare-research-3b open points, and the borderline fits counted. They are numbered on from 54, with no second list.
4. **New §91 "Comparison pages from 24 November"** after §90 (before the closing "End of manual" line), with the delta's content and the
   source reports named.
   - **⛔ one-line pointers to §91:** at §86.6 "Imports" (the importer; "both checks confirmed" replaced), and at §88.4 "Admin banner"
     ("pass the checks" now means §91's rule).
5. **Committed:** `docs/reference-manual.md` plus the six untracked reports the delta names: `compare-status-1-report.md`,
   `compare-research-1b-report.md`, `compare-research-1c-report.md`, `compare-fix-1-verify-report.md`, `deploy-prep-1-report.md`,
   `manual-v16-35-report.md`.
   - All six were still untracked. The other reports the delta names as sources were already committed.
   - Nothing else was staged. The other session's uncommitted changes (payments, order gate, messages, audit, `plans-everywhere-5-report.md`)
     were left untouched.

## 2 · Verify (read-only, 25 Nov 2026 13:17 UTC), as shown in chat

| Check | Result | Matches the delta? |
|---|---|---|
| `git rev-parse --short origin/main` | `5df925d8` | ✅ |
| `main` | `59ae6161` (2 ahead of origin/main) | ✅ ("Local main is at 59ae6161") |
| `HEAD` / `git branch --show-current` | `cde49a32` / `france-vat-1` (146 ahead of main) | ✅ |
| `gh workflow list --all` | `Competitor check  disabled_manually` | ✅ |
| live comparison countries (SQL 1) | **56**: AR AT AU BE BG BR CA CH CL CY CZ DE DK EC EE EG ES FI FR GB GI GR HK HR HU ID IE IT JP KW LI LT LU LV MA MV MY NG NL NO NZ OM PA PL PR PT RO SE SG SI SK TH TR TW UA US | ✅ identical list |
| AE (SQL 2) | `auto_publish` false, `auto_live` false | ✅ |
| newest 6 `data_imports` (SQL 3) | all `ok`: compare-research-3 ×5 (12:15:09–12:57:27 UTC), compare-research-2b (10:42:58) | ✅ |
| competitors by lifecycle (SQL 4) | 216 active · 31 candidate · 25 not_relevant | (the delta gives no figure) |
| files in `DATA_FILES` | 8 | ✅ ("8 files at 25 Nov") |

**SQL run** (read-only, Supabase MCP), the delta's four statements exactly:

```sql
select count(*) filter (where auto_publish and auto_live and not coalesce(admin_off,false)) as live,
       string_agg(country_code, ' ' order by country_code) filter (where auto_publish and auto_live and not coalesce(admin_off,false)) as live_list
  from public.comparison_publish;
select country_code, auto_publish, auto_live from public.comparison_publish where country_code = 'AE';
select file_path, result, imported_at from public.data_imports order by imported_at desc limit 6;
select count(*) as competitors_by_lifecycle, lifecycle from public.competitors group by lifecycle order by 2;
```

**The git commands, as run:**
- `git rev-parse --short origin/main HEAD` fails ("Needed a single revision"), so each revision was read on its own.
- `gh workflow list --all` was used (read-only) so the disabled workflow is listed.

## 3 · Where the delta and reality differ (recorded as reality, flagged)

- **Nothing material differs.** Every observed value matches the delta.
- **The till / france-privacy-2 line:**
  - V16.36 already records **france-privacy-2** (its changelog entry and §'s deletion tables). It does **not** mention till-pack-1/1b.
  - The delta's line ("till-pack-1/1b and france-privacy-2: see their reports…") was added as written, because till-pack wasn't recorded.
  - Its france-privacy-2 half repeats what V16.36 already has.
- **The delta's verify command `git rev-parse --short origin/main HEAD`** doesn't work as written (see §2).

## 4 · Not done

- No push, no deploy, no `.env` file opened, no database write (read-only SQL only).
- No file touched apart from the manual (and the six reports committed as they were).
- This report is written after the commit and is not committed.

## 5 · Flags

- Nothing in the prompt or the delta arrived garbled.
- No instruction contradicted another.
