-- 20261161_plan_features_1_test_trucks.sql — THREE TEST TRUCKS ON THE PLANS plan-features-1 TESTS NEED (plan-features-1b;
-- Dominic, 15 December 2026, Q3: "Approved — change test-truck-2, test-truck-3 and tt3 as described for the tests, then put
-- them back exactly as they were. Never touch App Tester or any real truck."). Run with --approved-by-dominic, AFTER
-- 20261160 (which runs after Dominic's deploy). Undone by 20261162_plan_features_1_test_trucks_restore.sql.
--
--   test-truck-2  demo → payg        (Pay as you go: no printing, no branded QR)
--   test-truck-3  demo → pro         (Pro: both)
--   tt3           demo → trial, trial_expires_at = yesterday   (a trial that just ended → Pay as you go: neither)
-- Pizza Kitchen (test-kitchen) is the running trial and is NOT changed. Nothing else on these rows changes here (their
-- feature_overrides {"batch_reservations": true} stay). Guarded: each row only from its state read on 15 December 2026
-- (plan demo, no trial end), so a second run or a row changed in between does nothing and the self-check refuses.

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
