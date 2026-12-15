-- 20261160_plan_features_1.sql — KITCHEN TICKET PRINTING AND BRANDED QR CODES ON PRO AND UNLIMITED ONLY (plan-features-1,
-- Dominic, 15 December 2026; docs/plan-features-1-report.md).
--
-- WHAT IT DOES
--   plan_features: Pay as you go has ticket_printing and branded_qr_code switched OFF (two rows, enabled = false). A feature
--   with no row for a plan is ON, so:
--     • Pro and Unlimited keep both (no row);
--     • the free trial keeps every feature (no row) — and a trial that ENDS resolves to its country's trial-end plan
--       (lib/plans.ts effectivePlan → expiryFallbackFor): Pay as you go everywhere except Mexico (Unlimited, which keeps both);
--     • Demo and Tester (internal plans) are NOT changed here.
--   Private events and offline protection are not touched.
--   comparison_features 'tickets' ("Printed kitchen tickets", the /compare pages): its HatchGrab answer was typed in
--   (fixed:yes:note — "Yes, in the iPad and Android app; printer not supplied", on every plan). It now reads the plan switch
--   AND keeps its note (plan:ticket_printing;note — the new "note" part, lib/comparison-features.ts; Dominic, plan-features-1b:
--   "Keep the 'printer not supplied' note"), so it says "Yes, from Pro; in the iPad and Android app; printer not supplied"
--   wherever Pay as you go is offered, and "Yes, in the iPad and Android app; printer not supplied" where every plan has it —
--   from the data, never typed. Guarded: only that row, only from its current value.
--   No truck row changes: no plan, no trial end, no feature override. qr_code_style is left as stored — the app shows a truck
--   that has lost branded codes its standard code, with the same link, so a printed code keeps working.
--
-- WHEN IT TAKES EFFECT: at once, on the live site, for every truck whose effective plan is Pay as you go (read live,
-- 15 December 2026: Real Thai Food — branded QR with a logo; and, from their trial ends, the trucks listed in the report).
--
-- SECURITY: no new table, no new function. plan_features keeps its RLS and grants.
--
-- VERIFY (read-only, after running):
--   select plan_key, feature, enabled from public.plan_features order by plan_key, feature;   -- 6 rows, all payg, all false
--   select key, hatchgrab_source from public.comparison_features where key = 'tickets';           -- plan:ticket_printing;note

insert into public.plan_features (plan_key, feature, enabled) values
  ('payg', 'ticket_printing', false),
  ('payg', 'branded_qr_code', false)
on conflict (plan_key, feature) do update set enabled = excluded.enabled, updated_at = now();

update public.comparison_features set hatchgrab_source = 'plan:ticket_printing;note'
 where key = 'tickets' and hatchgrab_source = 'fixed:yes:note';

-- Self-check: exactly these two switches for the two features, and nothing else about them anywhere.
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
