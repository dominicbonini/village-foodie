# manual-v16-43: reference manual V16.42 → V16.43 applied; `main` moved forward to it locally (28 Nov 2026)

## 1 · Summary

- **`~/Downloads/reference-manual-delta-v16-43.md` is applied as its HOW TO APPLY says**, on france-vat-1, in commit **`3b6f8644`**.
  - V16.43 was free: no "V16.43" in the manual on any local branch, nor in any commit.
- **Section E's read-only results match the delta.** The OBSERVED line also records three things:
  - **Supabase Max rows is 10,000**, as Dominic asked; deploy-prep-1's §10 still says 1,000, which is out of date.
  - What deploy-prep-1 did after the delta was written.
  - `REVALIDATE_SECRET` is a GitHub secret.
- **Local `main` fast-forwarded** with `git fetch . france-vat-1:main`. **`git log --oneline -1 main` = `3b6f8644 manual-v16-43: …`**: the manual commit.
  - origin/main is still `5df925d8`, and `main` is 621 commits ahead of it.
  - **Nothing pushed or deployed.**
- **No database writes, no .env file opened, other sessions' files left alone.**

## 2 · What changed in the manual

| Step (HOW TO APPLY) | Done |
|---|---|
| 1 · Version number | V16.43, free. |
| 2 · Both version places | Header line 1 `· V16.43` and `**Version 16.43**` (line 9). Checked with grep; they agree. |
| 3 · Changelog | Section A copied **word for word** from the delta file, at the top of `# Changelog`, above V16.42. A check found it in the manual exactly once. Then the **OBSERVED when applying** line (§3). |
| 4 · Open items | Changed in place; heading `# Open items (V16.43, 27 November 2026) — THE ONLY CURRENT LIST`; no second list started. See the next table. |
| 5 · Additions | §91: the two bullets (the guide; plan reads paged) at the end of its list, before the `---` line. §48: the comparison-cache bullet at the end of §48 (after "Marketing pages refresh only on demand"), before `# 49.` |
| 6 · Commit | `docs/reference-manual.md`, plus the two source reports that were untracked: `docs/compare-calc-check-1-report.md` and `docs/compare-suits-fix-1-report.md`. The other five sources were already committed. |
| 7 · Differences | None from the delta's expected values (§3). Two points flagged in §6. |

**Open items:**

| Item | Delta says | Done |
|---|---|---|
| 6 | keep; add | V16.43 bullet at the end: the 54 privacy languages; the guide in the 77 non-English languages |
| 7 | strike; add | struck; "⛔ V16.43: removed — Le Roi du Churrasco's own action (Dominic, 27 Nov)" |
| 26 | keep; add | "V16.43: parked — Dominic will do the partner deals later." |
| 29 | strike; add | struck; "⛔ V16.43: fixed in code (compare-suits-fix-2, `97d47768`)…" |
| 35 | keep; add | V16.43 lines: Usage after a week; an optional notification-only alert; Ignored Build Step still open |
| 41 | keep; strike (a) and (b); add | (a) and (b) struck in place; V16.43 line: (a) done 27 Nov, (b) done in code, (c) the alias test when real emails arrive, (d) the deploy, (e) intake on |
| 49 | strike; add | struck; "⛔ V16.43: removed from the actions — Dominic will move to Microsoft 365 himself, later." |
| 55 | keep; add | V16.43 line: the deploy carries compare-cache-1; the publish needs the revalidate secret as a GitHub secret |
| 56 | strike; add | struck; "⛔ V16.43: done — no Spend Management budget" (see the flag in §6) |
| 58 | keep; add at the end | V16.43 line: the "+ VAT on the fee" marker, then rename What The Truck back; tidy the four unused `comparison.fit` keys |
| **65** (new) | the harness pins | vercel-cost-1's two checks re-pinned; compare-de-1-screens fixed |
| **66** (new) | after the deploy | delete france-vat-1 and start one new branch from `main` |

Items 65 and 66 are the next free numbers; the list ended at 64. They sit under a new "**Added V16.43 (harness pins, after the deploy):**" heading, as earlier versions' additions do.

## 3 · Section E (read-only, through the Supabase MCP, 28 Nov)

| Statement | Result | Delta expects |
|---|---|---|
| `select count(*) filter (where auto_publish and auto_live and not coalesce(admin_off,false)) as live from public.comparison_publish;` | **live 96** | 96 |
| `select count(*) as rows, count(*) filter (where fit_off) as fit_off from public.comparison_country_copy;` | **rows 96, fit_off 77** | rows for the live countries, 77 fit_off |
| `select file_path, result, imported_at from public.data_imports order by imported_at desc limit 1;` | **`data/hatches-up-1/competitors.json`, `ok`, 2026-11-26 13:13:08 UTC** | that file, ok |
| `select tier_intervals, daily_cap_usd, monthly_cap_usd from public.competitor_check_settings;` | **commercial 90 · core 180 · secondary 365; 3.00; 50.00** | 90 · 180 · 365, 3, 50 |
| `git merge-base --is-ancestor <c> france-vat-1` for each of the five | **`e535b1b6`, `97d47768`, `e9626ca8`, `30ec10c5`, `fb58b8ee`: all on france-vat-1** | all five |

**All match.**

**The OBSERVED line as written in the manual:**

> OBSERVED when applying (28 Nov, read-only, section E): 96 live; `comparison_country_copy` 96 rows, 77 `fit_off`; the newest
> `data_imports` row `data/hatches-up-1/competitors.json`, `ok` (26 Nov 13:13 UTC); tier_intervals commercial 90 · core 180 · secondary
> 365, daily cap 3.00, monthly cap 50.00; the five commits are all on france-vat-1. Matches the delta. **Supabase Max rows is 10,000**
> (raised by Dominic on 26 Nov; deploy-prep-1's §10 says 1,000, which is out of date). Since the delta was written, deploy-prep-1
> (27 Nov) cleared its sweep stop (`068ddf7c`) and fast-forwarded local `main`, not pushed (origin/main still `5df925d8`);
> `REVALIDATE_SECRET` is a GitHub secret (Open item 55's condition).

Max rows can't be read through SQL; it's a Data API setting. The 10,000 is Dominic's statement in this prompt, and the delta says the same.

## 4 · `main`

```
git fetch . france-vat-1:main      →  8d9fa38a..3b6f8644  france-vat-1 -> main   (fast-forward)
git log --oneline -1 main          →  3b6f8644 manual-v16-43: reference manual V16.42 → V16.43 — …
```

- france-vat-1 = `main` = `3b6f8644`; origin/main `5df925d8`; `main` is 621 ahead of origin/main and 0 behind. The checkout stays on france-vat-1.
- **Not pushed.** The push command in deploy-prep-1 §10 still applies: `git push origin main`. Its `git log --oneline -1 main` now shows this manual commit instead of the deploy-prep-1 report commit.
- This report is left uncommitted, so `main` stays the manual commit, as asked.

## 5 · Files

- **Committed (`3b6f8644`):**
  - `docs/reference-manual.md` (+108 / −13);
  - `docs/compare-calc-check-1-report.md`;
  - `docs/compare-suits-fix-1-report.md`.
  - Both reports were untracked; the delta's step 6 names them.
- **Written, not committed:** this report.
- **Other sessions' files, untouched:**
  - `docs/inbox-1/*.png` (16);
  - `docs/plans-everywhere-5-report.md`;
  - `docs/till-pack-1/` and `docs/till-pack-2/` data files;
  - `scripts/fixtures/language-phase-*-us-changed.txt`;
  - untracked `docs/manual-v16-37-report.md`, `docs/manual-v16-39-report.md`, `docs/till-law-1-report.md`, `docs/till-pack-0-report.md`.
- **Mine, still untracked:** `docs/manual-v16-42-report.md`.

## Undo (only if Dominic asks)

- **The manual commit:** `git revert 3b6f8644`. That restores V16.42, and also takes the two source reports out of the tree.
- **`main`:** `git branch -f main 8d9fa38a` puts `main` back on the deploy-prep-1 commit. Run it while on france-vat-1.

## 6 · Flags

- Nothing in the prompt arrived garbled, and no instructions contradicted each other.
- **Open item 56 struck as the delta says, but it also held a decision.** "**Decision: Observability** events (≈ $0.13–0.31 a day): switch off if unused" was part of item 56 and is now struck with it. If that decision is still open, it needs re-adding (for example under item 35).
- **deploy-prep-1-report §10 point 4 is out of date** ("Supabase Max rows stays at 1,000"). I didn't edit it: this prompt commits only the files the delta names. The manual's OBSERVED line carries the correction.
- **Open item 40** (move `main` forward before the deploy) isn't in the delta, so it's unchanged. `main` has been moved forward locally (now `3b6f8644`); the push is still Dominic's.
- No push, no deploy, no database writes, no .env file opened.
