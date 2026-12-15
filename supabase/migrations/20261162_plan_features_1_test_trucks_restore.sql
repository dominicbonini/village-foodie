-- 20261162_plan_features_1_test_trucks_restore.sql — PUT THE THREE TEST TRUCKS BACK EXACTLY AS THEY WERE (plan-features-1b;
-- Dominic, 15 December 2026, Q3). Run with --approved-by-dominic once the plan-features-1 tests are done.
-- As read on 15 December 2026, before 20261161: test-truck-2, test-truck-3 and tt3 — plan demo, trial_expires_at null,
-- qr_code_style standard, no logo, feature_overrides {"batch_reservations": true}.
-- qr_code_style and the logo are reset too, in case a test chose Branded or uploaded a logo in Manage.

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
