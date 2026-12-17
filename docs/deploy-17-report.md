# deploy-17 report — batch-2 merged into main and pushed (Dominic's deploy), production checked, migrations 20261160–20261162 applied, manual V17.3

Date: 17 December 2026. Branch work: `batch-2` → `main`. Dominic asked for this deploy; it is the only push of the session (the standing rule "no pushes by Claude" was set aside for this one instruction only).

## 1. The short version

- **Deployed.** `batch-2` fast-forwarded into `main` (76 commits, `3b6f8644` → `f9c711fa`), pushed at **09:15:25 GMT**; `batch-2` pushed as a backup. Vercel production deployment `8627362284` was **Ready at 09:19:04 GMT**, and production serves `f9c711fa` (`dpl_bRp95KfVPnVjGfi4asi9cbwiuGZt`).
- **Production confirmed:** `/uk` shows the new landing with the new header and footer; `/contact` opens on "Choose a topic…" with "Signing up or getting set up" first.
- **Migrations `20261160`, `20261161`, `20261162` applied** through `db-migrate.cjs --approved-by-dominic`, each in one transaction with its self-check passing:
  - Pay as you go no longer has kitchen ticket printing or branded QR;
  - the tickets comparison row reads the plan with its note;
  - the three test trucks are back on Demo.
- **plan-features-1's live tests (between 61 and 62) were not done.** They need Manage access to the test trucks, and this round had no read path for it (§4.3). Open items 98 stays open; both files can be re-run for that round.
- **Smoke checks on production: 20/20** (GB, read-only; `docs/deploy-17/smoke.txt`).
- **Manual V17.3** committed. **It is not pushed:** the repository has no Vercel skip-build setting, so a push would start another production build (§7).
- **For Dominic:** a click-by-click list for the steps only he can do (§6).

## 2. Garbled or contradictory spans

- **Garbled:** none found.
- **Contradictions inside the brief:** none.
- **One outside it:** the standing rule "Claude never pushes or deploys" (memory and manual). The brief states plainly that Dominic asked for this deploy and that it is "the ONLY time this session may push", so I treated it as the one exception and pushed only `main` and `batch-2`. The docs commit was not pushed (§7).

## 3. Part 1 — merge and push

### 3.1 Check first (09:14 GMT)

| | Commit |
|---|---|
| `git status` on batch-2 | clean |
| `main` | `3b6f8644` |
| `origin/main` (after `git fetch origin`) | `3b6f8644` |
| `batch-2` | `f9c711fa` |

- Commits on `origin/main` not on `batch-2`: **none**.
- Commits on `main` not on `batch-2`: **none**.
- Commits on `batch-2` not on `main` / `origin/main`: **76**.
- `origin` had no `batch-2` branch.

### 3.2 Merge and push

- `git merge --ff-only batch-2` on `main`: a **fast-forward**, with no merge commit and no conflicts.
- No squash, no rebase, no force.
- `git push origin main`: `3b6f8644..f9c711fa main -> main` (09:15:25 GMT).
- `git push origin batch-2`: `* [new branch] batch-2 -> batch-2`.
- Back on `batch-2` afterwards.

### 3.3 The deploy (watched read-only through GitHub deployments; there is no Vercel CLI on this Mac)

| | |
|---|---|
| Deployment | `8627362284`, environment Production, sha `f9c711fa`, created 09:19:03 GMT |
| Status | **success** at 09:19:04 GMT |
| URL | `village-foodie-6i1365rqe-dominic-boninis-projects.vercel.app` |

The build took about 4 minutes from the push. No settings were changed.

### 3.4 Production serves this release

- `https://www.hatchgrab.com/uk` → 200:
  - the new hero h1 "The ordering system built for food trucks.";
  - the feature strip (`data-strip-icon`);
  - in a browser, `header[data-landing-header]` and `footer[data-new-footer]` at 1440 and 390.
- `https://www.hatchgrab.com/contact` → 200. Its options, in order:
  1. "Choose a topic…" (disabled, selected)
  2. **Signing up or getting set up**
  3. A question about HatchGrab
  4. Help with my account
  5. A correction to a comparison page
  6. Something else

## 4. Part 2.1 — migrations 20261160, 20261161, 20261162

All three were committed together in `dd20faf9` with V16.53, already alone and unchanged. The manual records the commit-alone rule as met. `db-migrate.cjs` checked each file against HEAD. A read-only `--probe` was run first:

```
current_user=postgres · now()=2026-12-17T09:20:14.805Z · transaction_read_only=on · server 17.6
```

| File | Run at (GMT) | sha256 | Result |
|---|---|---|---|
| `20261160_plan_features_1.sql` | 09:20:21 | 8b57b5836a926b29 | applied — one transaction, no error; marketing caches refreshed |
| `20261161_plan_features_1_test_trucks.sql` | 09:25:28 | 4d90f1fdfcebb388 | applied — one transaction, no error; caches refreshed |
| `20261162_plan_features_1_test_trucks_restore.sql` | 09:25:51 | 3e5220987d0fc43e | applied — one transaction, no error; caches refreshed |

Every self-check runs inside its transaction, and a failure would roll the whole file back. All three passed.

### 4.1 Confirmations

**1. Pay as you go has no kitchen ticket printing and no branded QR.**
- 20261160's self-check confirms exactly two payg rows switched off and no other plan with a row for these features.
- On the live site, after the cache refresh:
  - `/uk/features`' lede: "Pro and Unlimited add WhatsApp, social media, custom event pricing, Branded QR codes and Kitchen ticket printing…";
  - the landing's Pay as you go card no longer lists "Kitchen ticket printing". A copy fetched at 09:19, before the migration, still listed it.
  - Pro's card adds "Branded QR codes" and "Kitchen ticket printing".

**2. The comparison table's printed-tickets row.**
- 20261160's self-check confirms `comparison_features.tickets` = `plan:ticket_printing;note`, which keeps "printer not supplied".
- **The row is not on the public GB comparison page** (`/uk/comparison/food-truck-ordering-system`). That page hides a row until every competitor shown has been checked for it ("unchecked", `lib/comparison.ts`). Today none of the Kitchen rows show; the page has only Ordering, Marketing, and Price and contract.
- The cell text the row will show is pinned offline by `scripts/plan-features-1.cjs`: en-GB "Yes, from Pro; in the iPad and Android app; printer not supplied".
- I did not open the admin full view (it needs a sign-in).

**3. The test trucks are back on their original plans.**
- 20261162's self-check requires all three of `test-truck-2`, `test-truck-3`, `tt3` to be back to their 15 December state: plan demo, no trial end, standard QR, no logo, `feature_overrides {"batch_reservations": true}`. It passed.
- While they were on Pay as you go / Pro / ended trial (09:25:28–09:25:51), their customer order pages answered 200.

### 4.2 Read-only check of the rows

The **Supabase connector was still "connecting"** (it needs re-authorising) all through this round. `db-migrate.cjs` has no query mode by design, and I did not use any helper that loads `.env.local`. So the read-only look at the rows themselves is owed. The SQL is in Open items 90 (V17.3).

### 4.3 plan-features-1's live tests — not done

The list's step 2 puts plan-features-1b §4's live tests between 20261161 and 20261162:
- the printing card;
- branded QR on each plan;
- a branded code downloaded before the downgrade and scanned after it;
- screenshots for GB, US, DE and BR.

They need Manage on the three test trucks (`/manage/<token>`), and reading their tokens needs the database. The Supabase connector wasn't available, and the only other route loads `.env.local`, which the standing rule forbids. The brief asked for the three files to run with their self-checks, so I ran them and restored the trucks.

- **Open items 98 stays open.** `20261161` and `20261162` are guarded on the trucks' current state and can be run again for that round, which would be plan-features-1c.
- Nothing here needs a decision now.

## 5. Part 2.2 and 2.3 — the rest of the list, and the smoke checks

### 5.1 Smoke checks (production, GB, read-only)

Script: `/private/tmp/claude-501/s/642758041570/scratchpad/d17/smoke.cjs`. Log: `docs/deploy-17/smoke.txt`. Screenshots in `docs/deploy-17/` (git-ignored). **20 passed, 0 failed.** Nothing was sent:
- no form, no upload, no basket;
- the pop-up checks and the order pages made **no non-GET request**.

| Check | Result |
|---|---|
| `/uk` 1440 / 390 | 200, new header, new footer, no sideways scroll, no page error |
| `/uk/features` 1440 / 390 | 200, new header + footer + new look, no page error |
| `/uk/faq` 1440 / 390 | same |
| `/contact` 1440 / 390 | same; topics as in §3.4 |
| Pop-up: header "Try free" (1440), hero "Upload my menu →" (1440, 390) | "Upload your menu" opens, Escape closes |
| Pizzeria Gusto `/trucks/pizzeria-gusto/order` | 200; event Fri 18 Dec, The Yew Tree; **43/43 dishes shown, every group in the saved order** (= `/api/menu`, 4 of 5 groups not A–Z); no delivery choice; `/api/menu` sends no `delivery` |
| Pizza Pasta Mondo On Tour `/trucks/pizza-pasta-mondo-on-tour/order` | 200, "No upcoming events in the next 2 weeks", so **no menu on the page today**; `/api/menu` sends no `delivery`; its 7 of 7 groups are in saved order, not A–Z |
| Mondo's deals | the live `/api/menu` sends **Family Deal: Chips × 2, Mozzarella Fritta × 2** and **Party Job: Selection of Sicilian Cannoli × 2** as single-dish slots, which the deployed deal picker shows as "Included" (delivery-6). Italian Job and Share for two are category slots only, as before |

Notes:
- My first run flagged `/uk` for missing `.hg-look-new`. That was my check's error: the landing is its own page, not inside the marketing frame that adds the class (release-17's check also leaves `/uk` out). I fixed the check and re-ran.
- Mondo's **"Included" on screen** can't be seen until Mondo has an event. The data is confirmed; the picture waits.
- **Delivery stays off for both** trucks: no delivery offer in `/api/menu` (the page asks about delivery only when it is present).
- `/fr` → 200, `lang="fr-FR"`, the new header and footer, the French hero.
- `/uk` source: **one** `<script type="application/ld+json">`, canonical `https://www.hatchgrab.com/uk`, hreflang links present.
- Side observation, not a deploy change: `www.hatchgrab.com/trucks/pizza-pasta-mondo-on-tour` (the Village Foodie discovery profile, not the order page) says "Truck not found". That page reads the discovery listing; the deploy changed only its wordmark there. It is probably that Mondo isn't in the discovery listing, but I couldn't compare with before the deploy.

### 5.2 The "AFTER DOMINIC DEPLOYS batch-2" list, step by step

| Step | Status |
|---|---|
| 1. Run `20261160` | ✅ done (§4) |
| 2. `20261161`, live tests, `20261162` | ◐ migrations done; live tests not done (§4.3) |
| 3. Tell faq-email-1 it is deployed (its FAQ migration, Open items 83) | ⏳ Dominic, §6 |
| 4. "Resend welcome email" for Pizza Pasta Mondo On Tour | ⏳ Dominic, §6 |
| 5. `EMPTY_SCHEDULE_EMAIL=on` | ⏳ Dominic, only once he approves the 15 Dec English test copy |
| 6. Create partner codes, attach by hand | ⏳ Dominic, §6 |
| 7. Re-authorise the Supabase connector, then the `20261155` check (and now the `20261160`–`62` look) | ⏳ Dominic re-authorises; then an agent runs the read-only SQL |
| 8. Delivery and deal slots live | ◐ live trucks checked read-only (§5.1). The test-truck orders are left: an online delivery order in production takes a **real card payment** (pay-at-truck delivery is dev-only), and a phone order needs the dashboard. |
| 9. `GOOGLE_MAPS_API_KEY` | ⏳ Dominic (optional; until then only GB offers delivery) |
| 10. The delivery FAQ's 61 translations | ⏳ wait for the hourly translator's next run; not triggered by hand |
| 11. New landing and new look | ✅ done (§3.4, §5.1) |
| 12. Mondo's four deals | ◐ data confirmed live; look on screen at Mondo's next event and confirm with the owner |
| 13. Vercel environment | ✅ nothing to add; `EMPTY_SCHEDULE_EMAIL` stays unset (step 5) |
| 14. Menus in saved order | ✅ observed live |

## 6. For Dominic — only you can do these

1. **Resend the welcome email to Pizza Pasta Mondo On Tour.**
   - www.hatchgrab.com/admin → Trucks → find "Pizza pasta mondo on tour" → **Edit**.
   - In the Operator account box (under "Account linked"), press **Resend welcome email**. It sends no password and changes nothing on the login.
   - Check that it now reads "Welcome email sent".
2. **Tell the faq-email-1 workstream "batch-2 is deployed (17 Dec, `f9c711fa`)"**, so it runs its FAQ migration (Open items 83).
3. **Partner codes** (only when you want them):
   - Admin → **Partners** → open the partner → **New code for …** → fill in → **Save code**.
   - To attach one to a truck: Admin → Trucks → the truck → **Edit** → **Partner code** → **Attach a code** → pick it → **Save partner code**.
4. **Re-authorise the Supabase connector:**
   - claude.ai → Settings → Connectors → Supabase → Connect, or `/mcp` in an interactive Claude Code session.
   - Then ask for the read-only checks of `20261155` and `20261160`–`62` (Open items 90).
5. **The "no upcoming events" email** (only after you approve the English test copy sent 15 Dec):
   - Vercel → project **village-foodie** → **Settings** → **Environment Variables** → **Add**: name `EMPTY_SCHEDULE_EMAIL`, value `on`, environment Production → Save.
   - Then Deployments → the latest production deployment → **⋯** → **Redeploy**.
6. **Delivery outside the UK** (optional):
   - The same Environment Variables page → add `GOOGLE_MAPS_API_KEY` (Production) and put the same key in your local `.env.local` → Redeploy.
   - Then ask for `scripts/_delivery-2-live.cjs --with-key`.
7. **A delivery test order in production** (if you want one before an owner switches delivery on):
   - Use test-truck (Pizza Kitchen) only, with your own card: an online GB delivery order, then a phone order from its dashboard's Add order. Refund afterwards in Stripe.
8. **Mondo's deals:** at Mondo's next event, open its order page → Deals and check Family Deal and Party Job read right (Chips, Mozzarella Fritta and the Cannoli as "Included" lines). Confirm with the owner if anything looks wrong.
9. **When you're ready, push the manual commit** (§7). It starts a production build of docs-only changes, which is harmless; or let it go out with the next deploy.

## 7. Part 2.4 — manual V17.3, and the push

- `docs/reference-manual.md` → **V17.3**:
  - title and version;
  - Open items header;
  - a **"✅ DEPLOYED"** block (hash, times, deployment id, what remains);
  - steps 1, 11, 13, 14 ticked, 2, 8, 12 marked partly with what's left;
  - the migrations line struck (all three applied; every migration file is now applied);
  - item 90 gains the `20261160`–`62` read-only SQL;
  - a new changelog entry, V17.3.
- Committed on `batch-2` together with this report and `docs/deploy-17/smoke.txt`, and `main` fast-forwarded to it locally.
- **Not pushed.** `vercel.json` has no `ignoreCommand`. Vercel doesn't skip a build from a commit-message tag, and I couldn't read the project's dashboard settings (no Vercel CLI here). Any project-level "Ignored Build Step" setting is unknown. Adding one would be a config change the brief didn't ask for. So, as the brief says, the docs commit is left unpushed. `origin/main` stays `f9c711fa` (the deployed release).

## 8. All SQL run

The probe ran inside a READ ONLY transaction and was rolled back:

```sql
select current_user, now();
```

`20261160_plan_features_1.sql` ran as one transaction:

```sql
insert into public.plan_features (plan_key, feature, enabled) values
  ('payg', 'ticket_printing', false),
  ('payg', 'branded_qr_code', false)
on conflict (plan_key, feature) do update set enabled = excluded.enabled, updated_at = now();

update public.comparison_features set hatchgrab_source = 'plan:ticket_printing;note'
 where key = 'tickets' and hatchgrab_source = 'fixed:yes:note';

do $$
declare n_payg int; n_other int;
begin
  select count(*) into n_payg from public.plan_features
   where plan_key = 'payg' and feature in ('ticket_printing', 'branded_qr_code') and enabled = false;
  select count(*) into n_other from public.plan_features
   where plan_key <> 'payg' and feature in ('ticket_printing', 'branded_qr_code');
  if n_payg <> 2 then raise exception 'plan-features-1: expected 2 payg rows switched off, found %', n_payg; end if;
  if n_other <> 0 then raise exception 'plan-features-1: another plan has a row for these features (%), refusing', n_other; end if;
  if (select count(*) from public.comparison_features where key = 'tickets' and hatchgrab_source = 'plan:ticket_printing;note') <> 1 then
    raise exception 'plan-features-1: comparison_features tickets is not plan:ticket_printing;note (was it changed by hand?), refusing';
  end if;
end $$;
```

`20261161_plan_features_1_test_trucks.sql` ran as one transaction:

```sql
update public.trucks set plan = 'payg'
 where id = 'test-truck-2' and slug = 'test-truck-2' and plan = 'demo' and trial_expires_at is null;
update public.trucks set plan = 'pro'
 where id = 'test-truck-3' and slug = 'test-truck-3' and plan = 'demo' and trial_expires_at is null;
update public.trucks set plan = 'trial', trial_expires_at = now() - interval '1 day'
 where id = 'tt3' and slug = 'tt3' and plan = 'demo' and trial_expires_at is null;

do $$
begin
  if (select count(*) from public.trucks where (id, plan) in (('test-truck-2', 'payg'), ('test-truck-3', 'pro'), ('tt3', 'trial'))) <> 3 then
    raise exception 'plan-features-1 test trucks: expected the three rows on payg / pro / trial, refusing';
  end if;
  if (select trial_expires_at from public.trucks where id = 'tt3') >= now() then
    raise exception 'plan-features-1 test trucks: tt3''s trial has not ended, refusing';
  end if;
end $$;
```

`20261162_plan_features_1_test_trucks_restore.sql` ran as one transaction:

```sql
update public.trucks set plan = 'demo', trial_expires_at = null, qr_code_style = 'standard', logo_storage_path = null
 where id in ('test-truck-2', 'test-truck-3', 'tt3');

do $$
begin
  if (select count(*) from public.trucks where id in ('test-truck-2', 'test-truck-3', 'tt3')
        and plan = 'demo' and trial_expires_at is null and qr_code_style = 'standard' and logo_storage_path is null
        and feature_overrides = '{"batch_reservations": true}'::jsonb) <> 3 then
    raise exception 'plan-features-1 test trucks: the three rows are not back to their 15 December state, refusing';
  end if;
end $$;
```

No other SQL was run.

## 9. Undo (only if Dominic asks)

- **The deploy:** in Vercel → Deployments, promote the previous production deployment (`3b6f8644`, 28 Nov) with "Instant Rollback". Git history stays as pushed; never force-push.
- **20261160:**

  ```sql
  delete from public.plan_features where plan_key = 'payg' and feature in ('ticket_printing','branded_qr_code');
  update public.comparison_features set hatchgrab_source = 'fixed:yes:note' where key = 'tickets' and hatchgrab_source = 'plan:ticket_printing;note';
  ```

  As a committed migration, run with `--approved-by-dominic`.
- **20261161 / 20261162:** nothing to undo; the trucks are already as they were.
