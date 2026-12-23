# release-batch-2 — report (23 December 2026)

**Status: DEPLOYED, then STOPPED in Step 4.** batch-2 is live: main is `33f540c3` and Vercel production is Ready at 21:34:32 GMT.
Migration `20261178` ran at 21:35 GMT.

**🔴 From about 21:40 GMT the production database stopped answering:**
- The Supabase health check shows the Data API failing 100%.
- The Supabase edge returns 522 (it can't reach the database).
- Postgres has written no log lines since 21:44:24, not even pg_cron's.
- www.hatchgrab.com pages hang (still true at 21:56). Static files (robots.txt, favicon) still serve.

Supabase's status page says "All Systems Operational", so this is the project's own database, not a platform incident. I can't
restart it from here. **It needs you now (§1).** The rest of Step 4, the manual update and the memory note are on hold.

---

## 1. What you need to do now (in this order)

1. **Supabase dashboard → the project → Observability / Reports:** look at CPU, memory and the **Disk IO budget** around 21:35–21:45 GMT.
2. **If the database is still unresponsive, restart it:** Project Settings → General → Restart project, or "Restart server" on the
   Infrastructure page. Then open https://www.hatchgrab.com/uk; it should load within a second or two.
3. **Live trucks:** while the database is down, no order can be placed or read. Check the dashboards of any truck trading tonight once
   it's back.
4. **Tell me when it's back** and I'll finish Step 4 (§6 lists what is left).

**What I saw, in time order** (Supabase logs, read only):

| GMT | What happened |
|---|---|
| 21:30:57 | `git push origin main` (`f9c711fa..33f540c3`) |
| 21:31–21:34 | build traffic: 178 / 41 / 260 / 332 API requests a minute, 0 errors |
| 21:34:32 | Vercel production deployment `8804206115`: success |
| 21:35:19 | migration `20261178` committed. db-migrate then revalidated the `marketing-countries`, `marketing-plans` and `marketing-faq` tags on www.hatchgrab.com |
| 21:35–21:36 | 150 and 280 requests a minute, 0 errors |
| **21:37** | **662 requests in one minute** (top tables: `country_settings`, `faq_items`, `card_terminal_brands`); **101 of them 5xx**. This looks like every marketing page regenerating at once after the revalidation |
| 21:38–21:44 | trivial reads time out (`outreach_settings` by key, `faq_sections`, `country_settings`, `faq_translations`: "canceling statement due to statement timeout"); pg_cron "job startup timeout" |
| 21:44:24 | last Postgres log line |
| 21:44–21:56 | every REST request 522; the `auto-event-scheduler` function 504; `/uk` times out after 15–40 s |

**Likely cause (not proven):** revalidating three tags that every marketing page uses made all the country, features and FAQ pages
regenerate at once, and the database could not keep up.
- deploy-17 ran migrations with the same revalidate step without trouble, but this release has many more pages (2,181 sitemap URLs).
- Exhausted compute or Disk IO on the instance would look the same.

The dashboard graphs will tell which. Either way, the database itself must recover or be restarted. Rolling the code back
wouldn't help it.

---

## 2. The fixes you asked for (all committed on batch-2, now on main)

| Commit | Fix |
|---|---|
| `d2ebafec` | **messages-split:** catalog imports in every file it named. The Manage page really was missing `regularPitches`. The others had a comment on the same line as the import, which the check doesn't accept, so the comment moved to the line above. `lib/comparison-server.ts` reads only real namespaces: the `as never` cast had made the check read a namespace "GB". Now 245/3; those 3 NAMESPACES checks fail identically at origin/main. |
| `c9f11505` | **demo-2** re-pinned to the 23 Dec Privacy Policy wording (186/4 = origin/main's 4). **footer-1** re-pinned to website-content-v3's Resources column (57/8 = origin/main's 8). The CSS byte-identity check now undoes exactly v3's four footer hunks and still demands identity. **site-chrome-1** (27/8 = origin/main's 8): it allows exactly the two new lines (`productInfo.truck.offlineApps`, `solutionPages.kds.busy.offlineApps`). It still fails if `landing.does.offlineApps` or `featuresPage.offlineApps` returns, or if any other code line names offlineApps. I proved this with a temporary file, which failed the check and was then removed. |
| `33f540c3` | **messages-parity:** batch-2's new English is named in the 1e area's `NEW_WORDING`. That covers the four namespaces new on batch-2 (`seo`, `productInfo`, `solutionPages`, `guides`), repeat-events' `pitch_*` refusals and demo-email's pop-up words. **43 failed, the same 43 as origin/main** (was 101). |
| — | **messages-keys-used:** unchanged. It fails only on the 5 unused bases (vi-VN, hi-IN, ur-PK, fil-PH, ta-LK), which is known and allowed. No other keys-used failure. |

Earlier, on 23 Dec (Step 1): `c003e79c` translated open item 131's 22 keys into the 54 used bases and the regional overrides.
`14d02a65` re-pinned demo-email. `4f5e7f51` was the first stop report.

## 3. Gates (re-run after the fixes)

- **2.1:** the tracked tree was clean; the only untracked files are your two unrelated docs, which I left alone. 51 commits on batch-2 not on origin/main (50 not on local main).
- **2.2:** main and origin/main are both ancestors of batch-2; origin/main had 0 commits that batch-2 lacked. ✓
- **2.3:** 28 harnesses, one at a time. I compared failing checks with origin/main's, ignoring hashes and dates.
  - **Pass:** demo-claim-2 65/0, demo-currency 53/0, demo-email 60/0, country-detection 75/0, anz-terms 31/0,
    privacy-processors-1 9/0, france-privacy-1 47/0, france-privacy-2 36/0, delivery-2 75/75, repeat-events 61/0,
    website-content-v3 43/0, seo-wording 28/0, seo-wording-2 43/0, site-accuracy-fixes 20/0, emails-i18n-1 510/0.
  - **Same failures as origin/main:** demo-2 186/4, signup-country 61/63, legal-follow-ups 31/3, us-legal-draft 35/1, seo-geo-2 77/12,
    seo-fixes 82/5, footer-1 57/8, site-chrome-1 27/8, brand-register 40/1, messages-parity 43, messages-split 245/3 (origin/main
    fails one more).
  - **legal-languages-1 211/197:** the same checks; only the policy date in the label differs (16 → 23 December, the intended update).
  - **messages-keys-used 56/5:** the 5 unused bases only (allowed).
  - **Result: no new failure → deploy.**

## 4. The deploy (Step 3)

- No dev server, no browser running. `git checkout main && git merge --ff-only batch-2` (fast-forward, no merge commit); `git push origin
  main`: `f9c711fa..33f540c3 main -> main` at 21:30:57 GMT. batch-2 was not pushed. Back on batch-2.
- I watched the deploy read-only through GitHub deployments; there is no Vercel CLI. **Deployment `8804206115`, Production, success at
  21:34:32 GMT**, `village-foodie-5n2xqplqk-dominic-boninis-projects.vercel.app`. That is about 3½ minutes after the push.

## 5. Step 4 — what was checked before the database went down

1. **Migration `20261178`:** probe `transaction_read_only=on · server 17.6`. Applied in one transaction, self-checks passed, sha256
   `699a4e108d07a4e7`, committed at `a89a817a`. Row read back: "Yes. HatchGrab isn’t a till or card reader. {terminal.keep}
   Walk-up orders never carry a HatchGrab fee.", `updated_by` seo-wording-2, 21:35:19 GMT.
   - **/uk/faq:** "…Keep using your existing card terminal, such as SumUp, PayPal Point of Sale (Zettle) or Square, for walk-up payments…" ✓
   - **/us/faq** (non-UK): "…such as SumUp or Square…" ✓
   - ⚠️ **/de/faq and /fr/faq no longer show the question.** Their translations ("Kann ich mein Kartenlesegerät behalten?", "Puis-je garder
     mon TPE ?", 22 Dec) are of the old English. My guess is that they're held back as stale until the FAQ translator runs on the new
     English. I didn't confirm that before the outage (§6).
2. **Regular-pitches cron**, called once with the cron secret as Vercel does: **200 `{"pitches":0,"made":0}`** ✓. The script printed
   only the status and body.
3. **/ae/guides/food-truck-pre-orders:** 200, `cache-control: public, max-age=0, must-revalidate` (the same as every static page; the CDN
   caches it, and the second fetch was `x-vercel-cache: HIT`), **no x-robots-tag** ✓.
4. **Cache (open items 133, 142):**
   - `/uk` twice: PRERENDER, then **HIT**; the same Cache-Control; **no Set-Cookie** (GB IP on a GB page) ✓.
   - On `/ae` from a GB IP: **HIT and still `set-cookie: hg_ipc=GB`**. So a cached page still gets the cookie, and item 133 needs no change.
   - The zone map is in the `<head>` **exactly once** on /uk, /nc and /uk/features; no `data-z` ✓.
5. /uk, /fr, /nc, /uk/features → 200 ✓. **/nc has 211 `hrefLang` alternates, including fr-NC**, plus x-default ✓. **/sitemap.xml** → 200,
   2,181 URLs, **lists /nc** ✓.
6. **Hourly demo sweep:** `demo_cleanup_log` shows ok runs every hour; the latest was 21:00:31 GMT (ok, 0 deleted, 0 follow-ups). That run
   was on the old code. The first run on the new code (22:00) could not be checked: the database is down. No email was triggered.
7. **Live French**, one headless browser on www.hatchgrab.com/fr with a Pacific/Noumea zone, closed after the check, 12/15:
   - **The strip is fully French:** "Votre pays : Royaume-Uni ?", "Voir les prix locaux →", "Fermer". It names the UK because my real IP is
     GB, and on Vercel the IP country comes before the time zone, by design. The New Caledonia wording was proven on localhost in Step 1,
     which has no IP header.
   - **The 8 new pop-up words are French** in the chunk the live page loaded ("Création de votre démo…", "Votre démo est prête",
     "Ouvrir ma démo →", …).
   - The script's click opened the country chooser rather than the upload pop-up. That accounts for the 3 ✗: two strip checks
     expecting NC, and one pop-up check.
   - No demo was built.

## 6. Still to do

**By you:**
- **Now:** §1 (the database).
- **Open item 141:** as an admin, open the demo sign-up once from `/fr` with a Pacific/Noumea device zone; New Caledonia should be pre-filled.
- **Resubmit the sitemap** (https://www.hatchgrab.com/sitemap.xml) in **Google Search Console** and **Bing Webmaster Tools**.
- Open item 143 (the iPhone app as an admin) still stands.

**By me, once the database is back** (say "continue"):
- confirm the sweep runs on the new code;
- check the /de and /fr FAQ card-machine question (stale translation vs the translator run);
- re-run the page checks;
- update the reference manual to V17.17 (deploy record; open items 106, 109 (cron part), 131, 133, 142 done; new: sitemap resubmission;
  the outage), committed on main locally, **not pushed** (no ignoreCommand, so a docs push would build);
- update the memory note.

## 7. SQL run in this part (all shown in chat)

- Migration `20261178` (the file's SQL, run by `scripts/db-migrate.cjs`).
- Read-only (Supabase MCP):
  - `select question_en, answer_en, updated_at, updated_by from public.faq_items where id = 'fa000002-0000-4000-8000-000000005003';`
  - `select * from public.demo_cleanup_log order by 1 desc limit 4;`
  - `select run_at, ok, expired_deleted, orphans_deleted, files_deleted, followups_sent, gap_mins, error from public.demo_cleanup_log order by run_at desc limit 4;`
  - `select column_name from information_schema.columns where table_schema='public' and table_name='faq_translations' order by ordinal_position;`
  - `select locale, status, left(question, 70) as question, left(answer, 140) as answer, translated_at from public.faq_translations where item_id = 'fa000002-0000-4000-8000-000000005003' and locale in ('de-DE','fr-FR','es-ES') order by locale;`
  - `select now(), count(*) filter (where state='active') as active, count(*) as total, max(now()-query_start) filter (where state='active') as longest_active from pg_stat_activity where datname = current_database();` (timed out: the database was already unreachable)
  - one failed attempt at the faq_translations read with a non-existent `updated_at` column
- Logs, read only: three `query_logs` reads (postgres, edge and per-source summaries) and one `get_issues` health read.

## Undo (only if Dominic asks)

- **Code:** in Vercel → Deployments, promote the previous production deployment (`f9c711fa`, deploy-17's `8627362284`) with Instant
  Rollback. Git: main stays at `33f540c3` unless you ask to revert. **This wouldn't fix the database.**
- **Migration 20261178** (puts back the old card-machine answer; as a committed migration run with db-migrate.cjs, never ad hoc):

```sql
update public.faq_items set
  answer_en = 'Yes. HatchGrab works alongside the card terminal you already use for walk-up customers. Walk-up orders never carry a HatchGrab fee.',
  updated_at = now(), updated_by = 'release-batch-2-undo'
 where id = 'fa000002-0000-4000-8000-000000005003';
```
