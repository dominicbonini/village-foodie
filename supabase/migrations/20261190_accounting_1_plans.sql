-- 20261190_accounting_1_plans.sql — accounting-1 (25 December 2026, docs/accounting-1-report.md): the Xero / QuickBooks connection on Pro
-- and Unlimited only.
-- ⚠️ RUN STRAIGHT AFTER THE DEPLOY, not before (as loyalty-2's 20261187): today's live code does not know the 'accounting_connection'
-- feature key, so the row would only show as an ignored key in Admin › Plans until then. No plan_features row = ON (lib/features.ts), so the
-- one row that matters is Pay as you go = false. The trial keeps it (as loyalty and forecasting). The import files are every plan's and
-- follow no key. Additive: one insert (idempotent).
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
