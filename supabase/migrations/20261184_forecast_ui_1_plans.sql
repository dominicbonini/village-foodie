-- 20261184_forecast_ui_1_plans.sql — THE FORECAST ON PRO AND UNLIMITED ONLY (forecast-ui-1, Dominic, 24 December 2026;
-- docs/forecast-ui-1-report.md). 🔴 RUN IT ONLY AFTER THE DEPLOY THAT CARRIES forecast-ui-1's CODE (manual: Open items).
--
-- WHAT IT DOES
--   plan_features: Pay as you go has 'forecasting' switched OFF (one row, enabled = false). A feature with no row for a plan is ON, so Pro
--   and Unlimited keep it, and — as plan-features-1 did for printing — the free trial keeps it (a trial that ends resolves to its country's
--   trial-end plan); Demo and Tester are not changed. Only the FORECAST follows the key: the prep (what has been ordered so far), the
--   weather and the notes stay on every plan (lib/forecast/outlook.ts).
-- WHY AFTER THE DEPLOY: the pricing cards list every feature a card adds over the one before it (lib/plan-offer.ts addedFeatureBullets).
--   The code before forecast-ui-1 would therefore show a new "forecasting" bullet on the Pro card the moment this row exists. forecast-ui-1
--   hides it (lib/feature-table.ts ADDED_FEATURE_BULLETS, { feature: 'forecasting', hidden: true }) so the pricing and features pages stay
--   exactly as they are (Dominic: don't change them).
-- No truck row changes.
--
-- VERIFY (read-only, after running):
--   select plan_key, feature, enabled from public.plan_features where feature = 'forecasting';   -- payg | forecasting | false
-- UNDO: delete from public.plan_features where plan_key = 'payg' and feature = 'forecasting';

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
