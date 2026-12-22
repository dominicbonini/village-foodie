-- supabase/migrations/20261176_seo_wording.sql — seo-wording (22 December 2026, docs/seo-wording-report.md).
-- Dominic's approved SEO and AI wording (~/Downloads/hatchgrab-seo-wording.md), the database half:
--   1. faq_items.show_in may also be 'country:<ISO code>' — one country only (the Hatches Up question: 'country:GB'). The code that
--      reads it is lib/faq/live-values.ts shownIn; the deployed code does not know the value and so hides such a question everywhere
--      (shownIn's last line) until the new code is deployed.
--   2. comparison_country_copy.meta_vendor_id — the competitor a country's comparison-page meta description names ("…, including
--      Hatches Up, …"); named only while the public page shows it as a column (app/(public)/[country]/[section]/[slug]/page.tsx).
--      Set for GB only: Hatches Up (competitors.fbbf6c37-…, its only comparison entry is GB's).
--   3. The FAQ's new questions (section 2 of the wording, after the fact check in the report §2), English only — the hourly translator
--      (.github/workflows/faq-translate.yml) translates every published question into the switched-on countries' languages, as always.
--      • PUBLISHED (9 rows): pre-ordering (two answers: card-payment countries / pay-at-the-truck countries), keeping the card machine,
--        Android, festivals and private events, meal deals, burger and coffee vans, QR codes, Hatches Up (GB only).
--      • DRAFT (4 rows): the four that ask what a published question already asks (order limits …0012, losing signal …0014, delivery
--        …de01, allergens …0016) — left for Dominic to publish beside, or instead of, the old ones (the report's question).
--
-- ✅ CLASSIFICATION: ADDITIVE. One check widened (every existing value stays allowed), one nullable column added and set on one row,
--    13 rows inserted with fixed ids (on conflict do nothing). No existing faq_items row changes. No core table is touched.
-- Self-check below: rolls the whole file back on any surprise.

set lock_timeout = '3s';

begin;

create temp table seo_wording_before on commit drop as
select (select count(*) from public.faq_items) as items,
       (select count(*) from public.faq_items where status = 'published') as published,
       (select md5(string_agg(id::text || show_in || status || question_en || coalesce(answer_en, ''), '|' order by id)) from public.faq_items) as items_hash,
       (select count(*) from public.comparison_country_copy) as copy_rows;

-- 1. show_in: + 'country:<CC>' ────────────────────────────────────────────────────────────────────────────────────────────────
do $$
declare c record;
begin
  for c in select conname from pg_constraint where conrelid = 'public.faq_items'::regclass and contype = 'c'
            and pg_get_constraintdef(oid) ilike '%show_in%' loop
    execute format('alter table public.faq_items drop constraint %I', c.conname);
  end loop;
end $$;
alter table public.faq_items add constraint faq_items_show_in_check check (
  show_in = 'all' or show_in = 'apps' or show_in = 'card_payments' or show_in = 'pay_at_truck' or show_in = 'delivery'
  or show_in ~ '^plan:[a-z][a-z0-9_]*$' or show_in ~ '^country:[A-Z]{2}$');

-- 2. The competitor a comparison page's meta description names ─────────────────────────────────────────────────────────────
alter table public.comparison_country_copy
  add column if not exists meta_vendor_id uuid references public.competitors(id) on delete set null;
comment on column public.comparison_country_copy.meta_vendor_id is
  'seo-wording: the competitor the comparison page''s meta description names ("…, including <name>, …") — only while the public page shows it.';
update public.comparison_country_copy set meta_vendor_id = 'fbbf6c37-2dd0-5f11-9e68-a0be5d563629'
 where country_code = 'GB' and meta_vendor_id is null;

-- 3. The new questions ────────────────────────────────────────────────────────────────────────────────────────────────────
-- Sections: …01 Pricing · …02 Getting started · …03 Orders and payments · …04 Reaching customers · …05 About HatchGrab.
insert into public.faq_items (id, section_id, position, question_en, answer_en, show_in, status, published_at, updated_by) values
  -- Getting started
  ('fa000002-0000-4000-8000-000000005001', 'fa000001-0000-4000-8000-000000000002', 5,
   'Can customers pre-order from my food truck?',
   'Yes. Customers order from their phone, pay online and choose a collection time, with no app to download.',
   'card_payments', 'published', now(), 'seo-wording'),
  ('fa000002-0000-4000-8000-000000005101', 'fa000001-0000-4000-8000-000000000002', 5,
   'Can customers pre-order from my food truck?',
   'Yes. Customers order from their phone and choose a collection time, with no app to download.',
   'pay_at_truck', 'published', now(), 'seo-wording'),
  ('fa000002-0000-4000-8000-000000005003', 'fa000001-0000-4000-8000-000000000002', 6,
   'Can I keep my card machine?',
   'Yes. HatchGrab works alongside the card terminal you already use for walk-up customers. Walk-up orders never carry a HatchGrab fee.',
   'all', 'published', now(), 'seo-wording'),
  ('fa000002-0000-4000-8000-000000005007', 'fa000001-0000-4000-8000-000000000002', 7,
   'Does HatchGrab work on Android?',
   'Yes. The kitchen app is on Google Play for Android tablets and on the App Store for iPad.',
   'apps', 'published', now(), 'seo-wording'),
  -- Orders and payments
  ('fa000002-0000-4000-8000-000000005008', 'fa000001-0000-4000-8000-000000000003', 11,
   'Can I use HatchGrab at festivals and private events?',
   'Yes. Add each event with its own place and times, and set up private events that only invited customers can order from.',
   'all', 'published', now(), 'seo-wording'),
  ('fa000002-0000-4000-8000-000000005009', 'fa000001-0000-4000-8000-000000000003', 12,
   'Can I offer meal deals?',
   'Yes. Build meal deals from your menu at a price you set. Customers can choose them when they order, and you can add them to walk-up orders too.',
   'all', 'published', now(), 'seo-wording'),
  -- Reaching customers
  ('fa000002-0000-4000-8000-000000005011', 'fa000001-0000-4000-8000-000000000004', 5,
   'Can customers order by scanning a QR code?',
   'Yes. Customers scan your QR code at the truck to order on their phone, so the queue moves faster.',
   'all', 'published', now(), 'seo-wording'),
  -- About HatchGrab
  ('fa000002-0000-4000-8000-000000005010', 'fa000001-0000-4000-8000-000000000005', 6,
   'Does it work for burger vans, coffee vans and street food stalls?',
   'Yes. HatchGrab suits any mobile food business that serves from a hatch, truck, van or stall.',
   'all', 'published', now(), 'seo-wording'),
  ('fa000002-0000-4000-8000-000000005012', 'fa000001-0000-4000-8000-000000000005', 7,
   'How does HatchGrab compare with Hatches Up?',
   'HatchGrab charges {payg.fee} on online orders on {payg.name}, or a monthly plan with no commission on {unlimited.name}. See [the comparison page]({comparison.url}) for prices, fees and sources.',
   'country:GB', 'published', now(), 'seo-wording'),
  -- DRAFTS: each asks what a published question already asks (the report's question for Dominic).
  ('fa000002-0000-4000-8000-000000005002', 'fa000001-0000-4000-8000-000000000003', 13,
   'Can I limit how many orders come in at once?',
   'Yes. You set how much your kitchen can cook in each time window, and HatchGrab only offers collection times that still have room.',
   'all', 'draft', null, 'seo-wording'),
  ('fa000002-0000-4000-8000-000000005004', 'fa000001-0000-4000-8000-000000000003', 14,
   'What happens if I lose signal?',
   'If you switch on offline protection, HatchGrab pauses online ordering when you lose signal, so no order is missed. {apps.offline} Online ordering starts again when signal returns.',
   'all', 'draft', null, 'seo-wording'),
  ('fa000002-0000-4000-8000-000000005005', 'fa000001-0000-4000-8000-000000000003', 15,
   'Can I take delivery orders?',
   'Yes, on {plansWith.delivery}. You set a delivery area, a delivery charge and optional free delivery over an amount you choose.',
   'delivery', 'draft', null, 'seo-wording'),
  ('fa000002-0000-4000-8000-000000005006', 'fa000001-0000-4000-8000-000000000003', 16,
   'Does HatchGrab show allergens?',
   'Yes. You record the allergens in each dish, and customers see allergen information before they order.',
   'all', 'draft', null, 'seo-wording')
on conflict (id) do nothing;

-- Self-check ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
do $$
declare b record;
begin
  select * into b from seo_wording_before;
  -- (a) exactly 13 new rows: 9 published, 4 draft
  if (select count(*) from public.faq_items) <> b.items + 13
     or (select count(*) from public.faq_items where status = 'published') <> b.published + 9
     or (select count(*) from public.faq_items where updated_by = 'seo-wording' and status = 'draft') <> 4 then
    raise exception 'seo-wording self-check (a): expected 13 new FAQ rows (9 published, 4 draft)';
  end if;
  -- (b) no existing row changed
  if (select md5(string_agg(id::text || show_in || status || question_en || coalesce(answer_en, ''), '|' order by id))
        from public.faq_items where updated_by is distinct from 'seo-wording')
     is distinct from b.items_hash then
    raise exception 'seo-wording self-check (b): an existing FAQ row changed';
  end if;
  -- (c) the show_in check: one, and it takes country:GB but not country:gb
  if (select count(*) from pg_constraint where conrelid = 'public.faq_items'::regclass and conname = 'faq_items_show_in_check'
        and pg_get_constraintdef(oid) like '%country:%') <> 1 then
    raise exception 'seo-wording self-check (c): faq_items_show_in_check is not as expected';
  end if;
  -- (d) comparison_country_copy: same rows; the vendor set on GB only, and it is Hatches Up with a GB comparison entry
  if (select count(*) from public.comparison_country_copy) <> b.copy_rows
     or (select count(*) from public.comparison_country_copy where meta_vendor_id is not null) <> 1
     or not exists (select 1 from public.comparison_country_copy cc join public.competitors c on c.id = cc.meta_vendor_id
                     join public.comparison_entries e on e.competitor_id = c.id and e.country_code = 'GB'
                    where cc.country_code = 'GB' and c.name = 'Hatches Up') then
    raise exception 'seo-wording self-check (d): meta_vendor_id is not Hatches Up on GB alone';
  end if;
end $$;

commit;

-- ── VERIFY (read only) ──────────────────────────────────────────────────────────────────────────────────────
-- select id, section_id, position, status, show_in, question_en from public.faq_items where updated_by = 'seo-wording' order by section_id, position;
-- select pg_get_constraintdef(oid) from pg_constraint where conname = 'faq_items_show_in_check';
-- select country_code, meta_vendor_id from public.comparison_country_copy where meta_vendor_id is not null;
