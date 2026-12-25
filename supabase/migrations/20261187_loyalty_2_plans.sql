-- 20261187_loyalty_2_plans.sql — loyalty-2 (25 December 2026, docs/loyalty-2-report.md): stamp cards on Pro and Unlimited only.
-- ⚠️ RUN STRAIGHT AFTER THE DEPLOY, not before (as forecasting's 20261184): today's live code does not know the 'loyalty' feature key,
-- so the row would only show as an ignored key in Admin › Plans until then. No plan_features row = ON (lib/features.ts), so the one
-- row that matters is Pay as you go = false. The trial keeps it (as printing and forecasting). Additive: one insert (idempotent).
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
