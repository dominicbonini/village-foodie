# deploy-30dec — batch-2 to production, then reference manual V17.27

**30 December 2026 (UTC).** Batch-2 is **live**: `origin/main` = `0528f49d`, pushed at 00:18:06, and production was Ready at 00:22:37. After that: the warm-up, the four post-deploy migrations, and FAQ translate switched back on. Nothing went wrong and no rollback was needed. Manual V17.27 is committed on `batch-2` (`4410116b`), and local `main` is fast-forwarded to it. **The docs commit is not pushed** (see §4.4).

---

## Part 1 — Pre-flight (all passed)

### 1.1 Git state
- `batch-2` = local `main` = `0528f49d`. `origin/main` was `33f540c3`, 97 commits behind and an ancestor. `origin/batch-2` was `f9c711fa`, also an ancestor. So both pushes were fast-forwards.
- The working tree was clean apart from 5 untracked files, none of them committed: `docs/demo-origin-report.md`, `docs/gemini-claims-check-report.md`, `docs/google-key-check-1-report.md`, `docs/reports-one-2/`, `docs/review-shots-26dec-report.md`.
- `hotfix/payments-owner-message` was not pushed. Its commits `87873c90` and `51864e2d` are not ancestors of batch-2, but every line they add is in batch-2: I checked per file and none were missing. The same changes went in as `f2084fb1` and `fbe2a05c`.

### 1.2 TypeScript
- `tsc --noEmit` exit code 0.

### 1.3 New environment variable names (batch-2 code against `origin/main` code)
I took these from the code only. No `.env*` file was opened.

| Name(s) | When it is not set |
|---|---|
| `ACCOUNTING_TOKEN_KEY`, `XERO_CLIENT_ID`, `XERO_CLIENT_SECRET`, `QUICKBOOKS_CLIENT_ID`, `QUICKBOOKS_CLIENT_SECRET` | `providerConfigured` is false, so the Xero/QuickBooks connection is hidden. Downloads still work. |
| `QUICKBOOKS_ENVIRONMENT` | defaults to `sandbox` |
| `APPLE_WALLET_PASS_TYPE_ID`, `_TEAM_ID`, `_CERT_PEM`, `_KEY_PEM`, `_WWDR_PEM`, `_KEY_PASSPHRASE` | Apple Wallet config is null, so the button is hidden |
| `GOOGLE_WALLET_ISSUER_ID`, `_SA_EMAIL`, `_SA_KEY_PEM` | Google Wallet config is null, so the button is hidden |
| `DEMO_EMAIL_STOP_SECRET` | falls back to `SUPABASE_SERVICE_ROLE_KEY` for signing the stop links |

Also new in this deploy:
- the dependency `sharp` 0.35.6;
- `vercel.json` crons go from 15 to 18: forecast-snapshots every 15 minutes, review-requests at :40, accounting-post at :20.

### 1.4 Migrations not yet run
I checked 20261183–20261200 by their effects (read-only, MCP). Only **20261184, 20261187, 20261190 and 20261192** were unrun: there were 0 payg rows and 0 of the new FAQ rows. Everything else was already in place: forecast_snapshots, the review and loyalty columns, loyalty_passes, the accounting tables, loyalty_card_keys/events and `loyalty_use_reward_now`, demo_link_emails, demo_email_stops, the reward columns, `reward_last_value_minor`, `stamp_style_chk` (with flame), ET = 'VAT', truck_accounting_prefs and the `report-pdfs` bucket.

### 1.5 Switches
- `loyalty_enabled` = false and `review_requests_enabled` = false (1 row). Neither was changed.

---

## Part 2 — Deploy

- One command, approved once by Dominic: `git push origin batch-2:main` then `git push origin batch-2`.
  - At 00:18:06 UTC: `33f540c3..0528f49d batch-2 -> main` and `f9c711fa..0528f49d batch-2 -> batch-2`.
  - Both remotes are now at `0528f49d`.
- GitHub deployment **8945981616** (Production): **success at 00:22:37 UTC**.
- `/uk` returned 200 in 0.96 s.

---

## Part 3 — Post-deploy

### 3.1 Warm-up
- `scripts/warm-cache.cjs` ran 00:22:51–00:37:52. Result: "2391 requested in 900 s · ok 2390 · errors 1 · 4xx 0 · 3xx 0".
- The one error was a 30 s timeout on `/sb/guides/food-truck-pre-orders`. A retry returned 200 in 0.25 s.

### 3.2 Migrations
I ran them one at a time with `scripts/db-migrate.cjs`. Each printed "applied — one transaction, no error", with revalidate set to stale-while-revalidate.

| File | Time (UTC) | sha256 (first 16) | Commit |
|---|---|---|---|
| `20261184_forecast_ui_1_plans.sql` | 00:38:09 | 6f46b09ad45adb94 | c2385518 |
| `20261187_loyalty_2_plans.sql` | 00:38:20 | 1de2aa57ffed715f | 834934a3 |
| `20261190_accounting_1_plans.sql` | 00:38:27 | 06c52a833df350c5 | f89b55bd |
| `20261192_website_features_1_faq.sql` | 00:38:41 | 31237972df1a5c84 | c6fad24b |

Read back afterwards:
- The payg rows for `forecasting`, `loyalty` and `accounting_connection` are all `enabled = false`.
- FAQ rows `fa000002-…f101` to `…f104` are published (00:38:42 UTC, show_in `all`).
- `/uk/faq` showed all four new questions from about the third request.

SQL run (each file's header comments left out):

```sql
-- 20261184
insert into public.plan_features (plan_key, feature, enabled) values ('payg', 'forecasting', false)
on conflict (plan_key, feature) do update set enabled = excluded.enabled, updated_at = now();

do $$
begin
  if (select count(*) from public.plan_features where feature = 'forecasting' and plan_key = 'payg' and enabled = false) <> 1 then
    raise exception 'forecast-ui-1: the payg forecasting row is not there';
  end if;
  if (select count(*) from public.plan_features where feature = 'forecasting' and plan_key <> 'payg') <> 0 then
    raise exception 'forecast-ui-1: another plan has a forecasting row, refusing';
  end if;
end $$;
```

```sql
-- 20261187
begin;
insert into public.plan_features (plan_key, feature, enabled) values ('payg', 'loyalty', false)
on conflict (plan_key, feature) do update set enabled = excluded.enabled, updated_at = now();
do $check$
begin
  if (select count(*) from public.plan_features where feature = 'loyalty' and plan_key = 'payg' and enabled = false) <> 1 then
    raise exception 'loyalty-2: the payg row is not there';
  end if;
  if (select count(*) from public.plan_features where feature = 'loyalty' and plan_key <> 'payg') <> 0 then
    raise exception 'loyalty-2: another plan has a loyalty row, refusing';
  end if;
end
$check$;
commit;
```

```sql
-- 20261190
begin;
insert into public.plan_features (plan_key, feature, enabled) values ('payg', 'accounting_connection', false)
on conflict (plan_key, feature) do update set enabled = excluded.enabled, updated_at = now();
do $check$
begin
  if (select count(*) from public.plan_features where feature = 'accounting_connection' and plan_key = 'payg' and enabled = false) <> 1 then
    raise exception 'accounting-1: the payg row is not there';
  end if;
  if (select count(*) from public.plan_features where feature = 'accounting_connection' and plan_key <> 'payg') <> 0 then
    raise exception 'accounting-1: another plan has an accounting_connection row, refusing';
  end if;
end
$check$;
commit;
```

```sql
-- 20261192
set lock_timeout = '3s';

begin;

create temp table website_features_1_before on commit drop as
select (select count(*) from public.faq_items) as items,
       (select md5(string_agg(id::text || section_id::text || position::text || show_in || status || question_en || coalesce(answer_en, ''), '|' order by id))
          from public.faq_items) as items_hash;

do $$
begin
  if (select count(*) from public.plan_features where plan_key = 'payg' and feature = 'forecasting' and enabled = false) <> 1 then
    raise exception 'website-features-1: run 20261184_forecast_ui_1_plans.sql first (Pay as you go still has forecasting)';
  end if;
  if (select count(*) from public.plan_features where plan_key = 'payg' and feature = 'loyalty' and enabled = false) <> 1 then
    raise exception 'website-features-1: run 20261187_loyalty_2_plans.sql first (Pay as you go still has loyalty)';
  end if;
end $$;

insert into public.faq_items (id, section_id, position, question_en, answer_en, show_in, status, published_at, updated_by) values
  ('fa000002-0000-4000-8000-00000000f101', 'fa000001-0000-4000-8000-000000000004', 6,
   'Can I offer my customers a loyalty card?',
   'Yes, on {plansWith.loyalty}. Switch on a digital loyalty card and choose the reward. Customers get one stamp per visit when they collect an order, and the reward is waiting at checkout once their card is full. They don’t need an app or an account: the card is linked to their email or phone number.',
   'all', 'published', now(), 'website-features-1'),
  ('fa000002-0000-4000-8000-00000000f102', 'fa000001-0000-4000-8000-000000000004', 7,
   'Can HatchGrab help me get more Google reviews?',
   'Yes, on every plan. Switch on review requests and HatchGrab emails customers after they collect, asking them to review you on Google. Every customer who gives their email is asked, never more than once every 60 days, and they can unsubscribe at any time.',
   'all', 'published', now(), 'website-features-1'),
  ('fa000002-0000-4000-8000-00000000f103', 'fa000001-0000-4000-8000-000000000005', 8,
   'How does forecasting work?',
   'On {plansWith.forecasting}, HatchGrab shows how many orders and which dishes to expect at your next markets, in Manage › Reports. It’s worked out automatically from your past orders at each pitch and on the same day of the week, and how far ahead orders usually come in. You don’t need to enter anything. Forecasts are based on orders taken through HatchGrab.',
   'all', 'published', now(), 'website-features-1'),
  ('fa000002-0000-4000-8000-00000000f104', 'fa000001-0000-4000-8000-000000000005', 9,
   'Does HatchGrab work with Xero, QuickBooks or Sage?',
   'Yes. On every plan you can download your daily sales from Manage › Reports, ready to import into {accounting.software}, or as a summary for your accountant.',
   'all', 'published', now(), 'website-features-1')
on conflict (id) do nothing;

do $$
declare b record;
begin
  select * into b from website_features_1_before;
  if (select count(*) from public.faq_items) <> b.items + 4 then
    raise exception 'website-features-1: expected exactly 4 new faq_items rows (one of the ids already exists?)';
  end if;
  if (select md5(string_agg(id::text || section_id::text || position::text || show_in || status || question_en || coalesce(answer_en, ''), '|' order by id))
        from public.faq_items where id::text not like 'fa000002-0000-4000-8000-00000000f10%') is distinct from b.items_hash then
    raise exception 'website-features-1: an existing faq_items row changed';
  end if;
  if (select count(*) from public.faq_items where id::text like 'fa000002-0000-4000-8000-00000000f10%' and status = 'published' and published_at is not null) <> 4 then
    raise exception 'website-features-1: the 4 new rows are not all published';
  end if;
end $$;

commit;
```

### 3.3 FAQ translate
- `gh workflow enable "FAQ translate"` ran at **00:53:49 UTC**, 15 minutes after 20261192.
- The workflow went from `disabled_manually` to **`active`** (id 404642957). The next scheduled run is 01:25.

### 3.4 Smoke tests
Done in GB only, on public pages and the test truck only, one headless browser at a time. Screenshots are in `docs/deploy-30dec/`, which is git-ignored.

**Status 200, no page errors, on laptop and phone:**
- `/uk`, `/uk/features`, `/uk/faq`, `/trucks/test-kitchen/order`;
- also `/uk/food-truck-loyalty-program` and `/us`.

**What the pages show:**
- Landing pricing:
  - Pay as you go £0, with no loyalty or forecasts;
  - Pro £29 adds **Loyalty cards** and **Sales forecasts & prep lists**, alongside WhatsApp auto-replies, social posts, custom event types, branded QR and ticket printing;
  - Unlimited £69.
- The features table shows the Xero / QuickBooks / Sage, Google review requests and accountant rows.

**Not done:**
- **Test checkout.** The test truck's order page says "Orders not open yet — Pizza Kitchen hasn't confirmed this event yet", so no order could be placed.
- **Manage, KDS and Settings.** Opening them needs the test truck's Manage link token, and this brief forbids reading or printing a key. Dominic needs to check these by hand (manual item 198).

### 3.5 Schedule › event types at 390 px
- Ran `node scripts/pending-card-buttons.cjs --shots=after`: 674 passed / 4 failed.
  - The 4 failures are only the byte-identity checks at 390 px.
  - At 390 px the heights match the reference ("328 ="). There is no overlap and no sideways scroll. I viewed the 390 image and it looks right.
- For comparison, a temporary `origin/main` worktree gave 668/10. It renders raw keys (the old render-kit dev-files bug, fixed in reports-one-2), and those cause the sideways scroll. The worktree was removed afterwards.
- Conclusion: the cards themselves have not changed. The differences from the 19 Oct reference are the intended changes around them (the Events / Regular pitches / Event types bar and the header) plus the dev CSS.

### 3.6 Watch (00:05–00:53 UTC)

**Supabase edge**
- 0 responses with status 5xx.
- Peaks: 997 requests/min at 00:21 (the build) and 1,570/min at 00:34–00:35 (the end of the warm-up).
- Back to 35–160/min by 00:50.

**Postgres**
- ERRORs only at the usual baseline:
  - an `outreach_settings_pkey` duplicate about every 15 minutes;
  - older "operator_email_changes.expires_at does not exist" and "invalid column for filter id".
- No query over 3 s in `extensions.pg_stat_statements`.
- 20 connections, 1 active, 0 waiting locks.

**Vercel runtime logs: not read.** The Vercel CLI's saved login has expired ("login_required"). Dominic can look in the Vercel dashboard, or run `vercel login` and ask me to read them.

### 3.7 Note on the brief
The brief says the test truck's trial "ended on 31 Dec 23:59 UTC". It is 30 Dec, so that is still in the future: `trial_expires_at` = 2026-12-31 23:59:59+00, and the trial ends tomorrow night (manual item 195).

---

## Part 4 — Reference manual V17.26 → V17.27

### 4.1 Report coverage (item 12)
- All 19 reports since V17.26 exist. Two of them are untracked: review-shots-26dec and google-key-check-1.
- Before this round the manual covered only mondo-account-1 and mondo-account-2.
- The other 17 I read in full: loyalty-polish-1, reports-sales-1, demo-emails-dedupe-1/2, google-key-check-1, followups-28dec, review-shots-26dec, mondo-payments-1, app-token-gap-1, loyalty-rewards-1/2/3, security-tidy-1, stamps-colour-1, reports-one-1/2, review-fixes-1.
- Every report is now covered.

### 4.2 Changes (`docs/reference-manual.md` only, 326 lines added, 16 removed)

**Versions (item 13)**
- Line 1 reads "· V17.27", the header reads "**Version 17.27**", and Open items reads "(V17.27, 30 December 2026)".
- New changelog entry "V17.27 — 30 December 2026 — BATCH-2 LIVE (DEPLOY-30DEC)…", above V17.26.

**Open items (item 15)**
- The post-deploy sequence is marked ✅ DONE, with times; the old header is struck through.
- The "BEFORE THE NEXT DEPLOY" note is marked done.
- **Closed:** 149, 150, 151, 154, 157, 182.
- **Added, 187–201:**
  - 187 CSV downloads don't work in the apps;
  - 188 tapping the PDF in each app;
  - 189 KE/GH/RW/PH/VN have no row;
  - 190 a harness round;
  - 191 sign-in enforcement;
  - 192 the global switches;
  - 193 later accountant features;
  - 194 native checks;
  - 195 the test truck's plan and trial end;
  - 196 privacy-stop-admin-1 (written, not run; no file found in the repo);
  - 197 outside tasks;
  - 198 production checks not done here (Manage/KDS/Settings, test checkout, Vercel logs);
  - 199 loyalty choices;
  - 200 after-deploy checks (Mondo Payments retry, Upstash/geocode cache, "Invalid token" refusals, the VILLAGE FOODIE logo);
  - 201 privacy wording for the demo email stop list.

**Existing sections**
- Loyalty cards: a V17.27 update block, with ⛔ markers on superseded text; 20261187 marked RUN.
- Accounting 1: the Settings › Accounting parts are marked ⛔ SUPERSEDED (the screens are deleted, accounting-1-screens is archived); 20261190 marked RUN.
- Reports layout 1: a ⛔ SUPERSEDED block.
- Short notes added in #4 and #19.

**§49 standing rules (item 14)**
- The release-prompt rule now says Claude never pushes "except when Dominic's own release brief asks for it (deploy-17, release-batch-2, deploy-30dec): then fast-forward only, never force".
- New "DEPLOY POSTURE AT V17.27".
- New "🔴 STANDING RULES FOR CLAUDE'S PROMPTS (confirmed V17.27)", with the 8 rules:
  - release prompts only when Dominic asks;
  - never test against live trucks (Mondo, Gusto), GB-only checks;
  - memory limits;
  - never open or read any `.env*` file;
  - SQL that was run is shown in chat (undo SQL only in reports);
  - one prompt at a time;
  - UI changes need a mockup first;
  - Manage › Settings holds only things a truck owner understands.
- The no-wholesale-expiry rule is marked ✅ (built and deployed).

**New sections, before # Changelog**
- "Reports › Sales as one report" — reports-sales-1, reports-one-1, reports-one-2.
- "App sign-in, link checks and geocode" — mondo-payments-1, app-token-gap-1, security-tidy-1. Includes the 🔴 standing rule that the apps sign in with a Bearer header.
- "Demo emails once" — demo-emails-dedupe-1 and -2.
- "Smaller rounds 26–28 December" — review shots, review fixes, the Google key.

### 4.3 Git
- Commit `4410116b` on `batch-2`: "deploy-30dec: reference manual V17.27 …".
- Local `main` was fast-forwarded to it, and then to this report's commit.

### 4.4 Docs push not done
I did not push the manual commit. A push to `main` starts a full Vercel production build, because `vercel.json` has no `ignoreCommand`. The new deployment then starts with an empty data cache, so it would need another 15-minute warm-up for a docs-only change, an hour after this one.

Two ways to do it:
- push it with the next release; or
- tell me to push it, and I will run the warm-up again straight after.

---

## Undo (only if Dominic asks)

```sql
delete from public.faq_items where id in (
  'fa000002-0000-4000-8000-00000000f101','fa000002-0000-4000-8000-00000000f102',
  'fa000002-0000-4000-8000-00000000f103','fa000002-0000-4000-8000-00000000f104');
delete from public.plan_features where plan_key = 'payg'
  and feature in ('forecasting','loyalty','accounting_connection');
```
- Code: Vercel Instant Rollback to the `33f540c3` deployment. Undo the migrations first only if the rollback is because of them.
- FAQ translate: `gh workflow disable "FAQ translate"`.
