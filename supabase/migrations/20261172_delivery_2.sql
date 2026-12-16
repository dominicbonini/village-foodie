-- 20261172_delivery_2.sql
-- delivery-2 (16 December 2026, docs/delivery-2-report.md): DELIVERY OFFERED IN EVERY SWITCHED-ON COUNTRY + THE FAQ ANSWER.
--
-- ✅ CLASSIFICATION: DATA, two rows sets.
--    • country_settings.delivery_available = true for every row with enabled = true (data-driven: no country is named). A switched-off
--      country is not touched. Whether a country really OFFERS delivery is decided by the code: delivery_available AND its address
--      lookup being ready (GB: postcodes.io; every other country: GOOGLE_MAPS_API_KEY present — lib/delivery/geo.ts lookupReady).
--      With no key, every country but GB still behaves as delivery-off (Dominic, 16 Dec 2026), so this is safe to run now.
--    • faq_items fa000002-…-de01 ("Can I offer delivery?"): the new English answer (no "UK only for now"; "postcode or address").
--      Its translations go stale by source hash and the hourly FAQ translator (.github/workflows/faq-translate.yml) redoes them.
--    • No truck is touched: delivery_on stays exactly as it is (test-kitchen on, every other truck off).
--
-- SELF-CHECK (rolls the whole transaction back on any surprise):
--    (a) delivery_available is true on exactly the enabled rows, and false on every switched-off row;
--    (b) the number of country_settings rows is unchanged;
--    (c) no truck's delivery_on changed, and the trucks with delivery_on are exactly the ones before;
--    (d) the FAQ row holds the new answer, is still published and still show_in 'delivery';
--    (e) the plan_features row for delivery is unchanged.
-- VERIFY AFTER APPLYING: the read-only block at the end of this file.

set lock_timeout = '3s';

begin;

create temp table delivery_2_before on commit drop as
  select (select count(*) from public.country_settings) as countries,
         (select array_agg(slug order by slug) from public.trucks where delivery_on) as on_trucks,
         (select count(*) from public.trucks where delivery_on) as on_count,
         (select jsonb_agg(to_jsonb(p) order by p.plan_key) from public.plan_features p where p.feature = 'delivery') as features;

update public.country_settings set delivery_available = true
  where enabled = true and delivery_available is distinct from true;

update public.faq_items
  set answer_en = 'Yes, on Pro and Unlimited. Switch it on in Manage › Settings › Delivery and choose how far you deliver, the delivery charge, a minimum order and free delivery over an amount. Customers enter their postcode or address to check they’re in your area, and you can take delivery orders by phone too. You can turn delivery off for any event.',
      updated_by = 'delivery-2'
  where id = 'fa000002-0000-4000-8000-00000000de01';

do $$
declare b record;
begin
  select * into b from delivery_2_before;
  -- (a)
  if exists (select 1 from public.country_settings where enabled and delivery_available is not true) then
    raise exception 'delivery-2 self-check (a): an enabled country is not delivery_available';
  end if;
  if exists (select 1 from public.country_settings where enabled is not true and delivery_available) then
    raise exception 'delivery-2 self-check (a): a switched-off country is delivery_available';
  end if;
  -- (b)
  if (select count(*) from public.country_settings) <> b.countries then
    raise exception 'delivery-2 self-check (b): country_settings row count changed';
  end if;
  -- (c)
  if (select count(*) from public.trucks where delivery_on) <> b.on_count
     or (select array_agg(slug order by slug) from public.trucks where delivery_on) is distinct from b.on_trucks then
    raise exception 'delivery-2 self-check (c): trucks with delivery_on changed';
  end if;
  -- (d)
  if (select count(*) from public.faq_items
        where id = 'fa000002-0000-4000-8000-00000000de01' and status = 'published' and show_in = 'delivery'
          and answer_en like 'Yes, on Pro and Unlimited.%postcode or address%any event.') <> 1 then
    raise exception 'delivery-2 self-check (d): the FAQ row is not as expected';
  end if;
  if (select answer_en from public.faq_items where id = 'fa000002-0000-4000-8000-00000000de01') like '%UK only%' then
    raise exception 'delivery-2 self-check (d): the FAQ answer still says UK only';
  end if;
  -- (e)
  if (select jsonb_agg(to_jsonb(p) order by p.plan_key) from public.plan_features p where p.feature = 'delivery') is distinct from b.features then
    raise exception 'delivery-2 self-check (e): plan_features for delivery changed';
  end if;
end $$;

commit;

-- VERIFY (read-only):
--   select enabled, delivery_available, count(*) from public.country_settings group by 1, 2 order by 1, 2;   -- enabled → all true
--   select slug from public.trucks where delivery_on;                                                         -- test-kitchen only
--   select show_in, status, answer_en, updated_by from public.faq_items where id = 'fa000002-0000-4000-8000-00000000de01';
