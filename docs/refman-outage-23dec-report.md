# refman-outage-23dec — report (written 24 December 2026, 01:55–02:05 GMT)

Reference manual update only: **V17.17 → V17.18**, in `docs/reference-manual.md`. No code changes, no deploy, no push.
- Committed on local `main` on top of V17.17 (`89d3d26e`). `batch-2` was fast-forwarded to the same commit.
- origin/main is still `33f540c3`, the deployed code.
- Reads only: one SQL read and two `gh` reads. No dev server, no browser. Nothing left running.

## 1. What the manual now says

| Brief item | Where in the manual | What it records |
|---|---|---|
| 1. Outage record | **# Database outage, 23 December 2026 (V17.17)**, two new bullets; the V17.18 changelog | Deploy Ready 21:34 GMT; database unresponsive from about 21:40; the Supabase dashboard showed the project **Unhealthy**; you restarted it and it recovered. Cause in one line, pointing to docs/db-outage-23dec-report.md |
| 2. FAQ translator | Open item **151**; the 🔴 block at the top of Open items; the changelog | Its state over time (§2); re-enable only after 149 + 150 are deployed; until then the card-machine answer stays hidden in non-English languages |
| 3. 🔴 Before the next deploy | Open items **149** (no wholesale data-cache expiry after a deploy or migration refresh: stale-while-revalidate or a staggered refresh; **effort S, about ½ hour + harness re-pin**) and **150** (the FAQ reads only the page's language, cached per locale; **effort S–M, 1–2 hours + the FAQ harnesses**); the optional extras (gradual pre-warm S, miss coalescing S, compute above Micro) are kept in 150 and 146 | A 🔴 "BEFORE THE NEXT DEPLOY" paragraph now heads Open items. Item 146 points its (a)/(b) at 149/150 |
| 4. Demo sweep | Open item **148**, V17.18 line | §3 |
| 5. Your checks after the deploy | Open item **152** (it points to 143, 141, 145) | The iPhone admin link on a demo and the app-resume refresh (admin-access-refresh); the admin signup pre-fill from `/fr` with a Pacific/Noumea zone; resubmitting the sitemap in Google Search Console and Bing |
| 6. Phone troubleshooting | **# 49. Deploy posture**, new standing note "📱 Troubleshooting from the phone (V17.18)" | Connect the Supabase and Vercel connectors to Claude, for diagnosis from the phone. You keep phone logins for the Supabase dashboard (Restart project), Vercel (Instant Rollback) and the GitHub app (disable/enable workflows). A free uptime monitor with phone alerts is suggested |
| (follows from 3) | **# 49**, new "🔴 Standing rule: no wholesale cache expiry right after a deploy (V17.18)" | Until 149 + 150 are live: no cache-refreshing migration in the minutes after a deploy, FAQ translate stays off, deploy at a quiet hour, and watch Supabase's per-minute requests for 10 minutes |

Changelog: **## V17.18 — 23 December 2026**, above V17.17. The title line reads V17.18; the Open items header reads V17.18.

## 2. FAQ translator state (read-only)

```
gh workflow list --all   →  23 Dec 22:19 GMT:  FAQ translate   active             404642957
gh workflow list --all   →  24 Dec 01:54 GMT:  FAQ translate   disabled_manually  404642957
gh run list --workflow faq-translate.yml --limit 1  →  last run 23 Dec 17:59 GMT, success (none since the outage)
```

**It is disabled now.** It was still active when I first checked at 22:19, and someone (you, I assume) disabled it in GitHub before
01:54. I changed nothing. The manual records both readings and the rule: **re-enable only after 149 and 150 are deployed**.

## 3. Demo sweep runs (read-only)

```sql
select run_at, ok, expired_deleted, orphans_deleted, files_deleted, followups_sent, gap_mins, left(error, 120) as error from public.demo_cleanup_log order by run_at desc limit 5;
```
(and the same with `limit 3` at 01:54 GMT)

| run_at (GMT) | ok | deleted (expired / orphans / files) | follow-ups sent | gap_mins | error |
|---|---|---|---|---|---|
| 24 Dec 01:00:31 | ✅ | 0 / 0 / 0 | 0 | 60 | — |
| 24 Dec 00:00:31 | ✅ | 0 / 0 / 0 | 0 | 60 | — |
| 23 Dec **23:00:31** | ✅ | 0 / 0 / 0 | 0 | **120** (the 22:00 run had failed) | — |
| 23 Dec 22:05:27 (the 22:00 run) | ❌ | 0 / 0 / 0 | 0 | — | "expiry query failed: … 522: Connection timed out" (the outage) |
| 23 Dec 21:00:31 | ✅ | 0 / 0 / 0 | 0 | 60 | — |

The hourly sweep runs normally on the new code. I triggered no email.

## 4. Things to note

- **Restart time:** the brief says you restarted at about 22:10. Postgres's own start time is **22:05:21 GMT**
  (`pg_postmaster_start_time()`, read during db-outage-23dec), and the site answered from 22:06. The manual records both ("about 22:10
  by his account; Postgres started 22:05:21"). I didn't pick one.
- The brief arrived intact; nothing garbled and no contradiction. The one difference from what it expected is that FAQ translate was
  already disabled by the time I wrote (§2).
- A first pass at the manual briefly applied my older wording (written at 22:19, saying the workflow was still active). I restored the
  manual from git (`git checkout -- docs/reference-manual.md`, my own uncommitted edit) and re-applied it with the current state. The
  committed text has none of the old wording.

## 5. Git

- `main`: V17.18 committed on top of `89d3d26e` (V17.17); **not pushed**. With no ignoreCommand, a push would build and deploy. local
  main is 3 commits ahead of origin/main (`33f540c3`), all docs.
- `batch-2`: fast-forwarded to main.
- Untracked and left alone: docs/demo-origin-report.md, docs/gemini-claims-check-report.md.

## Undo (only if Dominic asks)

Drop the V17.18 commit locally: `git reset --hard 89d3d26e` on main and on batch-2 (local only; nothing was pushed).
