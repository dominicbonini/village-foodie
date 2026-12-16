-- 20261174_delivery_7.sql
-- delivery-7 (16 December 2026, docs/delivery-7-report.md): A PHONE-ORDER DELIVERY CHARGE, AND AN EDITED CHARGE ON AN ORDER.
-- Approved by Dominic in the delivery-7 brief (one additive migration).
--
-- ✅ CLASSIFICATION: ADDITIVE. Two new columns, nothing else. No existing row changes meaning:
--    • trucks.delivery_phone_fee_minor  integer NULL, 0–100000000 — the delivery charge for PHONE orders (Add order), in the
--      truck's minor units. NULL = phone orders are charged the same as online (every truck today). 0 = free. "Free delivery
--      from" still applies to phone orders. Online orders never read it.
--    • orders.delivery_fee_edited  boolean NOT NULL DEFAULT false — true when staff changed the delivery charge on this order in
--      Add order. The charge itself stays in orders.delivery_fee_minor, as before. Every existing order reads false (a constant
--      default: no table rewrite), which is exactly what they are.
--
-- No function, policy, trigger, view or other table changes. The trucks and orders policies cover the new columns.
-- Self-check below: rolls the whole file back on any surprise.

set lock_timeout = '3s';

begin;

create temp table delivery_7_before on commit drop as
select (select count(*) from public.trucks) as trucks,
       (select count(*) from public.orders) as orders,
       (select array_agg(slug order by slug) from public.trucks where delivery_on) as on_trucks;

alter table public.trucks add column if not exists delivery_phone_fee_minor integer;
alter table public.trucks drop constraint if exists trucks_delivery_phone_fee_minor_chk;
alter table public.trucks add constraint trucks_delivery_phone_fee_minor_chk
  check (delivery_phone_fee_minor is null or delivery_phone_fee_minor between 0 and 100000000);
comment on column public.trucks.delivery_phone_fee_minor is
  'delivery-7: delivery charge for phone orders (Add order), minor units; NULL = same as online (delivery_fee_minor); 0 = free. Free-from still applies.';

alter table public.orders add column if not exists delivery_fee_edited boolean not null default false;
comment on column public.orders.delivery_fee_edited is
  'delivery-7: true when staff edited the delivery charge in Add order (the amount is delivery_fee_minor).';

do $$
declare b record;
begin
  select * into b from delivery_7_before;
  -- (a) the two columns, as written
  if (select count(*) from information_schema.columns
        where table_schema = 'public' and table_name = 'trucks' and column_name = 'delivery_phone_fee_minor'
          and data_type = 'integer' and is_nullable = 'YES' and column_default is null) <> 1 then
    raise exception 'delivery-7 self-check (a): trucks.delivery_phone_fee_minor is not as expected';
  end if;
  if (select count(*) from information_schema.columns
        where table_schema = 'public' and table_name = 'orders' and column_name = 'delivery_fee_edited'
          and data_type = 'boolean' and is_nullable = 'NO' and column_default = 'false') <> 1 then
    raise exception 'delivery-7 self-check (a): orders.delivery_fee_edited is not as expected';
  end if;
  -- (b) no row changed: every truck NULL (same as online), every order false, counts unchanged
  if exists (select 1 from public.trucks where delivery_phone_fee_minor is not null) then
    raise exception 'delivery-7 self-check (b): a truck has a phone-order charge';
  end if;
  if exists (select 1 from public.orders where delivery_fee_edited) then
    raise exception 'delivery-7 self-check (b): an order reads edited';
  end if;
  if (select count(*) from public.trucks) <> b.trucks or (select count(*) from public.orders) <> b.orders then
    raise exception 'delivery-7 self-check (b): a row count changed';
  end if;
  -- (c) delivery switched on exactly where it was; the live trading trucks stay off
  if (select array_agg(slug order by slug) from public.trucks where delivery_on) is distinct from b.on_trucks then
    raise exception 'delivery-7 self-check (c): trucks with delivery_on changed';
  end if;
  if exists (select 1 from public.trucks where slug in ('pizzeria-gusto', 'pizza-pasta-mondo-on-tour') and delivery_on) then
    raise exception 'delivery-7 self-check (c): a live trading truck has delivery on';
  end if;
end $$;

commit;

-- ── VERIFY (read only) ──────────────────────────────────────────────────────────────────────────────────────
-- select table_name, column_name, data_type, is_nullable, column_default from information_schema.columns
--   where table_schema = 'public' and ((table_name = 'trucks' and column_name = 'delivery_phone_fee_minor')
--      or (table_name = 'orders' and column_name = 'delivery_fee_edited'));
-- select count(*) filter (where delivery_phone_fee_minor is not null) as set, count(*) as trucks from public.trucks;
-- select count(*) filter (where delivery_fee_edited) as edited, count(*) as orders from public.orders;
