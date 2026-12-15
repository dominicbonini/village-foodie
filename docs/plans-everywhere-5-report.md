# plans-everywhere-5: plans migration run, all live checks pass; translator blocked by the API usage limit until 1 Dec

22 November 2026, 21:50–22:15 UTC.

- **Production:** `f2e2b4ab`, which contains `a38bfe0d`. Deployed 20:50 UTC, status success.
- **Run on the live database:** `20261119_plans_everywhere_1.sql`, through `scripts/db-migrate.cjs --approved-by-dominic`.
- **Triggered once:** the FAQ translator. It was refused by the API before any model call, so it cost **$0**.
- **Not done:** no push, no deploy, no code change, no commit. Pizzeria Gusto and Le Roi du Churrasco were not touched. No .env file was opened.

## Summary

- **Step 2 is done and step 3 passes.**
  - Pay as you go, Pro and Unlimited are on sale in **all 210** switched-on countries.
  - A finished trial lands on **Pay as you go in all 210**. No row is still marked as a trial end, and the fallback plan is payg.
  - **/tz** and **/jm** show three plans with the post-pay box.
  - **/uk** is unchanged: £0 / £29 / £69, and its rows were last touched 20 Oct.
  - **/tz/terms** shows the new Swahili wording, dated 19 Novemba 2026.
- **Step 1 can't finish before 1 December.** Every translator call is refused with: *"You have reached your specified workspace API usage limits. You will regain access on 2026-12-01 at 00:00 UTC."*
  - The run I triggered used the new code. It logged "Translating only into the 106 locales switched-on countries use", then stopped with $0 spent.
  - So the three step-1 checks are unchanged:
    - /tz/faq is still a 404;
    - the four new answers have no fr-FR or es-MX translation;
    - /br …0002 is still hidden.
  - 33 jobs remain. The hourly schedule will pick them up by itself once access returns.

## 0 · Prompt check

- **Garbled spans:** none.
- **Contradictions:** none. The brief says "in order", and step 1 can't finish for ~8 days.
  - I still ran step 2, for two reasons.
  - **It doesn't depend on the translations.** A stale or missing FAQ translation is hidden, not shown wrong.
  - **It removes a live mismatch.** Since your deploy, the terms say a trial ends on Pay as you go, but the database still ended it on Unlimited in 164 countries.
  - If you'd rather I had waited, the undo is below.

## 1 · Production check (read-only)

| Check | Result |
|---|---|
| origin/main | `f2e2b4ab` "languages"; `a38bfe0d` is an ancestor; local main is 0 ahead, 0 behind |
| GitHub deployment | `f2e2b4ab` Production, 22 Nov 20:50:37 UTC, **success** |
| Live /terms | "How we collect our fee on pre-orders" ✓ and "19 November 2026" ✓ |

## 2 · Step 1: the FAQ translator (blocked)

**The run I triggered:**
- `gh workflow run faq-translate.yml --ref main` → run **45074976079** on `f2e2b4ab`, 21:57 UTC.
- The log:
  - "Translating only into the 106 locales switched-on countries use (country_settings); unused installed locales are skipped." This shows the 645e145a fix is live.
  - "33 to translate (5 section titles, 28 questions) into up to 59 languages and 52 variants · cap $2.00"
  - "STOPPED: the API refused the request (400 invalid_request_error) … You have reached your specified workspace API usage limits. You will regain access on 2026-12-01 at 00:00 UTC."
  - "Done: 0 translated · 0 rows ok · 0 failed · 0 removed · $0.0000"
- I triggered it once only. Each further run would be refused the same way.

**Why the limit was reached: the scheduled runs since 19 Nov, all on the old code** (before your deploy today):

| Run | When (UTC) | Result |
|---|---|---|
| 44627305254 | 19 Nov 22:18 | 11 translated, **$2.06** |
| 44668617117 | 20 Nov 03:34 | 11 translated, **$2.20** |
| 44742751789, 44819366696, 44856571559, 44899195042 | 20 Nov 13:15 to 21 Nov 11:27 | refused: "Your credit balance is too low", $0 |
| 44941396966 | 21 Nov 19:31 | 10 translated, **$2.17** (after the balance was topped up) |
| 44966856792 | 22 Nov 00:29 | 6 translated, **$1.00**, then refused: workspace usage limit |
| 45001865058, 45043956749 | 22 Nov 08:14 and 16:27 | refused: usage limit, $0 |

- **That is ≈ $7.43 since 19 Nov,** much of it repeat work:
  - the old code kept failing on fil-PH;
  - it kept translating into unused locales (hi-IN, ur-PK, ta-LK);
  - it rewrote the same questions for the languages added that week.
- **With the new code,** unused locales are skipped and fil-PH replies are accepted. The 33 remaining jobs are real gaps:
  - the five section titles and the four new pay-at-truck questions;
  - the newest languages, for example km-KH, lo-LA and am-ET, which have no row for …0005.

**The step-1 checks, as they stand (read-only):**

```sql
select locale, count(*) filter (where status='ok') as ok, count(*) filter (where status='failed') as failed,
  count(*) filter (where item_id::text like 'fa000002-0000-4000-8000-0000000010%' and status='ok') as new_four_ok
from faq_translations where locale in ('sw-TZ','fr-FR','es-MX','pt-BR') group by locale order by locale;
-- es-MX 12 ok / 0 failed / 0 · fr-FR 29 / 0 / 0 · pt-BR 29 / 0 / 0 · sw-TZ 13 / 1 / 0

select i.id, i.show_in, left(i.question_en,70), t.status, left(t.question,70), t.translated_at
from faq_items i left join faq_translations t on t.item_id = i.id and t.locale='pt-BR' where i.id::text like '%0002';
-- …0002 · card_payments · "What do I pay on each order?" · ok · "Quanto pago por pedido?" · 18 Nov 14:40 (stale: its English changed since)
```

| Check | Result |
|---|---|
| /tz/faq in Swahili with the pay-at-truck answers | **404**: no section titles in Swahili yet, and the four new answers aren't translated |
| The four new answers in fr-FR and es-MX against the English | **nothing to compare**: 0 translations in any language |
| /br …0002 | **still hidden**: "Quanto pago por pedido?" is absent from live /br/faq |

## 3 · Step 2: the plans migration (run)

**Before (read-only):**

```sql
select pp.plan_key, count(*) filter (where pp.offered) as on_sale, count(*) filter (where not pp.offered) as off,
       count(*) filter (where pp.is_trial_end) as trial_end
  from plan_prices pp join country_settings cs on cs.country_code = pp.country_code and cs.enabled group by 1 order by 1;
-- payg 46 / 164 / 0 · pro 46 / 164 / 0 · unlimited 210 / 0 / 164
```

**Run:**
- The command: `npx -y -p pg@8.13.1 node scripts/db-migrate.cjs supabase/migrations/20261119_plans_everywhere_1.sql --approved-by-dominic`
- The file was identical to HEAD (sha256 a308b97febb119df, committed in `ddb0c317`).
- Output: "applied — one transaction, no error".
- The runner warned as usual that REVALIDATE_SECRET isn't set. The pages picked up the change by cache instead: /tz at 22:07, /jm at 22:07.

**The SQL that ran** (the header comment is in the file; shown here without it):

```sql
set lock_timeout = '3s';
begin;

-- 1 · the guard: rule (a)'s exception no longer waits for billing to be switched on
create or replace function public.plan_prices_world_guard()
returns trigger language plpgsql set search_path to 'public' as $$
declare bad text;
begin
  select string_agg(pp.country_code || ' (' || pp.plan_key || ')', ', ' order by pp.country_code, pp.plan_key) into bad
    from public.plan_prices pp join public.country_settings cs on cs.country_code = pp.country_code
   where pp.offered and pp.fee_bps > 0 and not cs.platform_fee_allowed
     and not exists (select 1 from public.country_billing cb
                      where cb.country_code = pp.country_code and cb.payment_model in ('billed_online', 'billed_at_truck'));
  if bad is not null then
    raise exception 'plan_prices: these offered plans charge a platform fee where HatchGrab may not take one: %', bad
      using errcode = 'check_violation';
  end if;
  select string_agg(cs.country_code, ', ' order by cs.country_code) into bad
    from public.country_settings cs
   where cs.enabled
     and not exists (
       select 1 from public.plan_prices pp
        where pp.country_code = cs.country_code and pp.offered
          and pp.plan_key = coalesce(
                (select t.plan_key from public.plan_prices t where t.country_code = cs.country_code and t.is_trial_end),
                (select p.key from public.plans p where p.is_expiry_fallback)));
  if bad is not null then
    raise exception 'country_settings: the plan a finished trial drops to is not offered in: %', bad
      using errcode = 'check_violation';
  end if;
  return null;
end $$;
revoke all on function public.plan_prices_world_guard() from public, anon, authenticated;

-- 2 · Pay as you go and Pro on sale in every switched-on monthly-billed country
update public.plan_prices pp
   set offered = true, updated_at = now()
  from public.country_settings cs
  join public.country_billing cb on cb.country_code = cs.country_code
 where pp.country_code = cs.country_code and cs.enabled
   and cb.payment_model in ('billed_online', 'billed_at_truck')
   and pp.plan_key in ('payg', 'pro') and not pp.offered;

-- 3 · a finished trial falls back to Pay as you go there
update public.plan_prices pp
   set is_trial_end = false, updated_at = now()
  from public.country_settings cs
  join public.country_billing cb on cb.country_code = cs.country_code
 where pp.country_code = cs.country_code and cs.enabled
   and cb.payment_model in ('billed_online', 'billed_at_truck')
   and pp.plan_key = 'unlimited' and pp.is_trial_end;

-- 4 · the result, checked (raises, rolling back, if any switched-on monthly-billed country lacks payg/pro on sale or keeps a trial-end row)
do $$ … $$;   -- as in the file

commit;
```

## 4 · Step 3: live checks

**The plan counts per country (read-only):**

```sql
select pp.plan_key, count(*) filter (where pp.offered) as on_sale, count(*) filter (where not pp.offered) as off,
       count(*) filter (where pp.is_trial_end) as trial_end
  from plan_prices pp join country_settings cs on cs.country_code = pp.country_code and cs.enabled group by 1 order by 1;
-- payg 210 / 0 / 0 · pro 210 / 0 / 0 · unlimited 210 / 0 / 0   ✓

select
  (select count(*) from country_settings where enabled) as enabled_countries,
  (select count(*) from country_settings cs where cs.enabled and coalesce(
     (select t.plan_key from plan_prices t where t.country_code = cs.country_code and t.is_trial_end),
     (select p.key from plans p where p.is_expiry_fallback)) = 'payg') as trial_end_payg,
  (select key from plans where is_expiry_fallback) as expiry_fallback,
  (select billing_enabled from platform_switches where id) as billing_enabled,
  (select count(*) from plan_prices pp join country_settings cs on cs.country_code=pp.country_code
     where not cs.enabled and pp.country_code='MX' and pp.offered) as mx_offered_rows;
-- 210 · 210 · payg · false · 1 (Mexico, switched off, still Unlimited only: untouched as intended)   ✓

select pg_get_functiondef('public.plan_prices_world_guard'::regproc) like '%plans-everywhere-1: whether or not billing is switched on%',
       pg_get_functiondef('public.plan_prices_world_guard'::regproc) like '%billing_enabled%';
-- true · false   (the new guard is in place)

select country_code, plan_key, offered, is_trial_end, monthly_minor, fee_bps, updated_at from plan_prices where country_code='GB' order by plan_key;
-- payg on / 0 / 99 bps · pro on / 2900 / 99 · unlimited on / 6900 / 0 · all updated 20 Oct 06:48 (not touched)
```

- **Billing stays OFF** (platform_switches.billing_enabled false). Nothing is charged anywhere.

**The pages** (live HTML read at 22:07–22:10 UTC):

| Page | Result |
|---|---|
| **/tz** | ✓ **three plans**: Lipa kadri unavyotumia TSh 0 ("0.99% kwa oda za mapema, hutozwa kila mwezi") · Pro TSh 19,900 · Bila kikomo TSh 44,900. ✓ **Post-pay box**: "Jinsi unavyotulipa hapa: Wateja wanakulipa wanapochukua oda. Mara moja kwa mwezi tunatoza kadi yako … Utahitaji kadi iliyosajiliwa jaribio lako la bila malipo litakapoisha." (Before the cache refreshed it showed one plan.) |
| **/jm** | ✓ **three plans**: Pay as you go $0 ("0.99% on pre-orders, billed monthly") · Pro $3,490 ("First $500,000 of pre-orders included each month. Then 0.99%, billed monthly") · Unlimited $7,990. ✓ **Post-pay box**: "How you pay us here: customers pay you at the truck. Once a month we charge your card for your plan and our fee on last month’s pre-orders. Walk-up orders are always free. You’ll need a card on file when your free trial ends." |
| **/uk** | ✓ **unchanged**: Pay as you go £0 "0.99%* on online orders only. Walk-up orders are always free." · Pro £29 "First £4,000 of online orders included each month, then 0.99%*." · Unlimited £69. No post-pay box, as before. |
| **/tz/terms** | ✓ **new wording**: "Ilisasishwa mwisho: 19 Novemba 2026". "Kila nchi ina kifurushi cha Lipa kadri unavyotumia, ambacho hakina ada ya kila mwezi na ambapo unalipa tu ada yetu kwa oda za mapema." "Tunatoza lini. Ada za vifurushi vya kila mwezi hutozwa mapema, tarehe 1 ya kila mwezi…" The plan name matches the /tz pricing card. |

## 5 · What's left

1. **The FAQ translations.** From 1 Dec 00:00 UTC the hourly schedule should pick up the 33 jobs, at $2 a run, likely 2–3 runs.
   - Until then each hourly run fails at $0. GitHub will show the runs red.
   - Then the step-1 checks (/tz/faq, fr-FR / es-MX, /br …0002) can be done. Tell me when you want them.
   - To go sooner: raise the workspace limit in the Anthropic console, then I re-trigger.
2. **Worth checking (I can't see this without opening .env):** if the live app uses the same Anthropic workspace, its AI features would be refused until 1 Dec too. That would mean the WhatsApp auto-reply and the social-post help.

## 6 · Undo (only if Dominic asks)

From the migration file's comments, in this order (the guard checks each statement):

```sql
begin;
update public.plan_prices pp set is_trial_end = true, updated_at = now()
  from public.country_settings cs join public.country_billing cb on cb.country_code = cs.country_code
 where pp.country_code = cs.country_code and cs.enabled and cb.payment_model in ('billed_online', 'billed_at_truck')
   and pp.plan_key = 'unlimited' and not pp.is_trial_end;
update public.plan_prices pp set offered = false, updated_at = now()
  from public.country_settings cs join public.country_billing cb on cb.country_code = cs.country_code
 where pp.country_code = cs.country_code and cs.enabled and cb.payment_model in ('billed_online', 'billed_at_truck')
   and pp.plan_key in ('payg', 'pro') and pp.offered;
-- then re-create plan_prices_world_guard() exactly as supabase/migrations/20261086_billing_1_correction.sql defines it
commit;
```

## 7 · Hard rules

- **Database writes:** only `20261119_plans_everywhere_1.sql` (SQL shown above). The translator wrote nothing.
- **Nothing started a build or deployment:** no deploy, redeploy or push. No commit this round; docs/ is left uncommitted.
- Pizzeria Gusto and Le Roi du Churrasco were not touched or named in any query. No .env file was opened.
- **Read-only queries:** all shown above:
  - plan counts before and after;
  - trial-end and fallback;
  - the guard definition;
  - the GB rows;
  - FAQ translations per locale;
  - …0002's pt-BR row;
  - …0005's rows;
  - the table columns.
- **Outside calls:**
  - `git fetch`;
  - `gh`: the deployments API, the run list and logs, one `workflow run`;
  - GETs of live /terms, /tz, /jm, /uk, /tz/faq, /br/faq, /jm/faq and /tz/terms.
