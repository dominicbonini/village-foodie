-- supabase/migrations/20261192_faq_new_features.sql — website-features-1 (26 December 2026, docs/website-features-1-report.md §5).
-- Four new FAQ questions (English source rows; the hourly translator, .github/workflows/faq-translate.yml, translates every PUBLISHED
-- question into the switched-on countries' languages, as always):
--   Reaching customers (section …04, after position 5):  6 · loyalty cards        7 · Google reviews
--   About HatchGrab    (section …05, after position 7):  8 · forecasting          9 · Xero, QuickBooks or Sage
-- Dominic's answers (Q3 A, Q1 A, Q4 A, Q2 B): plan names come from the data ({plansWith.loyalty} / {plansWith.forecasting}, lib/faq/live-values.ts);
-- forecasting is described as the model works (past orders at the pitch, the day of the week and how far ahead orders come in — NOT the
-- weather or the time of day, lib/forecast/forecast2.ts); the reviews answer says "every customer who gives their email"; and the accounting
-- answer names Sage only where it is offered, through the new token {accounting.software} ("Xero, QuickBooks or Sage" in GB and IE, "Xero or
-- QuickBooks" elsewhere — lib/accounting/offer.ts SAGE_COUNTRIES). The question itself is Dominic's wording in every country (a question
-- cannot carry a live value: lib/faq/check.ts).
-- website-features-2 (26 December 2026, docs/website-features-2-report.md): the accounting answer reworded (Dominic) so no possessive follows
-- the program names — "…from Manage › Reports, ready to import into {accounting.software}, or as a summary for your accountant." — the same
-- token, so GB/IE read "Xero, QuickBooks or Sage" and everywhere else "Xero or QuickBooks". Still NOT run.
--
-- 🔴 NOT RUN BY website-features-1. RUN ORDER — ALL THREE ARE REQUIRED, IN THIS ORDER:
--   1. the deploy of the website-features-1 code (the deployed code before it does not know {accounting.software}, and the public FAQ
--      would leave that question out everywhere as failing the check);
--   2. 20261184_forecast_ui_1_plans.sql and 20261187_loyalty_2_plans.sql (Pay as you go loses forecasting and loyalty — until then
--      {plansWith.loyalty} / {plansWith.forecasting} would read "Pay as you go, Pro and Unlimited"); the self-check below refuses to run
--      without them;
--   3. this file:  npx -y -p pg@8.13.1 node scripts/db-migrate.cjs supabase/migrations/20261192_faq_new_features.sql
-- PUBLISHED ON RUN: the rows are status 'published' with published_at (the translator only picks up published rows), so the English
-- questions appear on the UK FAQ as soon as this runs, and in the other countries once the translator has run.
--
-- ✅ CLASSIFICATION: ADDITIVE. 4 rows inserted into public.faq_items with fixed ids (on conflict do nothing). No existing row changes;
--    no schema change; no core table touched.
-- VERIFY (after):
--   select id, position, status, show_in, question_en from public.faq_items where id::text like 'fa000002-0000-4000-8000-00000000f10%' order by id;
-- UNDO: in docs/website-features-1-report.md ("Undo (only if Dominic asks)").

set lock_timeout = '3s';

begin;

create temp table website_features_1_before on commit drop as
select (select count(*) from public.faq_items) as items,
       (select md5(string_agg(id::text || section_id::text || position::text || show_in || status || question_en || coalesce(answer_en, ''), '|' order by id))
          from public.faq_items) as items_hash;

-- Prerequisites: 20261184 and 20261187 have run (Pay as you go has forecasting and loyalty switched off).
do $$
begin
  if (select count(*) from public.plan_features where plan_key = 'payg' and feature = 'forecasting' and enabled = false) <> 1 then
    raise exception 'website-features-1: run 20261184_forecast_ui_1_plans.sql first (Pay as you go still has forecasting)';
  end if;
  if (select count(*) from public.plan_features where plan_key = 'payg' and feature = 'loyalty' and enabled = false) <> 1 then
    raise exception 'website-features-1: run 20261187_loyalty_2_plans.sql first (Pay as you go still has loyalty)';
  end if;
end $$;

-- Sections: …01 Pricing · …02 Getting started · …03 Orders and payments · …04 Reaching customers · …05 About HatchGrab.
insert into public.faq_items (id, section_id, position, question_en, answer_en, show_in, status, published_at, updated_by) values
  -- Reaching customers
  ('fa000002-0000-4000-8000-00000000f101', 'fa000001-0000-4000-8000-000000000004', 6,
   'Can I offer my customers a loyalty card?',
   'Yes, on {plansWith.loyalty}. Switch on a digital loyalty card and choose the reward. Customers get one stamp per visit when they collect an order, and the reward is waiting at checkout once their card is full. They don’t need an app or an account: the card is linked to their email or phone number.',
   'all', 'published', now(), 'website-features-1'),
  ('fa000002-0000-4000-8000-00000000f102', 'fa000001-0000-4000-8000-000000000004', 7,
   'Can HatchGrab help me get more Google reviews?',
   'Yes, on every plan. Switch on review requests and HatchGrab emails customers after they collect, asking them to review you on Google. Every customer who gives their email is asked, never more than once every 60 days, and they can unsubscribe at any time.',
   'all', 'published', now(), 'website-features-1'),
  -- About HatchGrab
  ('fa000002-0000-4000-8000-00000000f103', 'fa000001-0000-4000-8000-000000000005', 8,
   'How does forecasting work?',
   'On {plansWith.forecasting}, HatchGrab shows how many orders and which dishes to expect at your next markets, in Manage › Reports. It’s worked out automatically from your past orders at each pitch and on the same day of the week, and how far ahead orders usually come in. You don’t need to enter anything. Forecasts are based on orders taken through HatchGrab.',
   'all', 'published', now(), 'website-features-1'),
  ('fa000002-0000-4000-8000-00000000f104', 'fa000001-0000-4000-8000-000000000005', 9,
   'Does HatchGrab work with Xero, QuickBooks or Sage?',
   'Yes. On every plan you can download your daily sales from Manage › Reports, ready to import into {accounting.software}, or as a summary for your accountant.',
   'all', 'published', now(), 'website-features-1')
on conflict (id) do nothing;

-- Self-check ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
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
