-- 20261163_delivery_1.sql
-- delivery-1 (15 December 2026, docs/delivery-1-report.md): DELIVERY ORDERS, UK ONLY FOR NOW.
--
-- ✅ CLASSIFICATION: ADDITIVE. Every new column is nullable or has a default that means "no delivery", so every existing truck,
--    event, order and draft behaves exactly as before. Delivery is OFF for every truck (trucks.delivery_on default false).
--    • trucks: the delivery settings (off, no area, £0 charge, no free-from, no minimum, 20 min, no half-hour limit).
--    • truck_events.delivery_off: the per-event switch (false = delivery as the truck has it).
--    • country_settings.delivery_available: false everywhere except GB (one UPDATE of one row, by the brief).
--      ⚠️ distance_unit ALREADY EXISTS ('miles' | 'km', default 'miles', GB = 'miles', 26 miles / 185 km): reused as it is,
--      not re-added (the brief's 'mi' would break its CHECK and change 26 rows).
--    • orders and order_drafts: the delivery snapshot (address, note, point, distance, charge, minutes, promised arrival,
--      override). The draft copy is carried to the order on promotion and erased with the draft's other details.
--    • orders.order_type CHECK widens: 'collection' | 'table' | 'delivery' (accepts every row the old one accepted).
--    • plan_features: delivery OFF on Pay as you go (one row). No row = ON, so Pro, Unlimited, the trial, Demo and Tester
--      have it — the same treatment as ticket_printing / branded_qr_code (20261160).
--    • place_order_atomic_v2 replaced IN PLACE (same name, signature and grants): it also writes the delivery columns from
--      p_order. Absent keys (every deployed caller) store NULL / 0 — exactly today's rows.
--    • faq_items: show_in gains 'delivery' (shown where country_settings.delivery_available) and one published question.
--
-- VERIFY AFTER APPLYING: the read-only block at the end of this file.

set lock_timeout = '3s';

begin;

-- 1. trucks ───────────────────────────────────────────────────────────────────────────────────────────────
alter table public.trucks add column if not exists delivery_on              boolean not null default false;
alter table public.trucks add column if not exists delivery_radius_m        integer;
alter table public.trucks add column if not exists delivery_fee_minor       integer not null default 0;
alter table public.trucks add column if not exists delivery_free_from_minor integer;
alter table public.trucks add column if not exists delivery_min_order_minor integer;
alter table public.trucks add column if not exists delivery_mins            integer not null default 20;
alter table public.trucks add column if not exists delivery_max_per_30      integer;
alter table public.trucks drop constraint if exists trucks_delivery_chk;
alter table public.trucks add constraint trucks_delivery_chk check (
      (delivery_radius_m is null or delivery_radius_m between 1 and 200000)
  and delivery_fee_minor >= 0
  and (delivery_free_from_minor is null or delivery_free_from_minor >= 0)
  and (delivery_min_order_minor is null or delivery_min_order_minor >= 0)
  and delivery_mins between 0 and 240
  and (delivery_max_per_30 is null or delivery_max_per_30 >= 1));

-- 2. truck_events ─────────────────────────────────────────────────────────────────────────────────────────
alter table public.truck_events add column if not exists delivery_off boolean not null default false;

-- 3. country_settings ─────────────────────────────────────────────────────────────────────────────────────
alter table public.country_settings add column if not exists delivery_available boolean not null default false;
update public.country_settings set delivery_available = true where country_code = 'GB' and delivery_available = false;

-- 4. orders and order_drafts ──────────────────────────────────────────────────────────────────────────────
alter table public.orders       add column if not exists delivery_address    jsonb;
alter table public.orders       add column if not exists delivery_note       text;
alter table public.orders       add column if not exists delivery_lat        numeric;
alter table public.orders       add column if not exists delivery_lng        numeric;
alter table public.orders       add column if not exists delivery_distance_m integer;
alter table public.orders       add column if not exists delivery_fee_minor  integer not null default 0;
alter table public.orders       add column if not exists delivery_mins       integer;
alter table public.orders       add column if not exists delivery_due_at     timestamptz;
alter table public.orders       add column if not exists delivery_override   text;
alter table public.order_drafts add column if not exists delivery_address    jsonb;
alter table public.order_drafts add column if not exists delivery_note       text;
alter table public.order_drafts add column if not exists delivery_lat        numeric;
alter table public.order_drafts add column if not exists delivery_lng        numeric;
alter table public.order_drafts add column if not exists delivery_distance_m integer;
alter table public.order_drafts add column if not exists delivery_fee_minor  integer not null default 0;
alter table public.order_drafts add column if not exists delivery_mins       integer;
alter table public.order_drafts add column if not exists delivery_due_at     timestamptz;
alter table public.order_drafts add column if not exists delivery_override   text;

alter table public.orders drop constraint if exists orders_delivery_chk;
alter table public.orders add constraint orders_delivery_chk check (
  delivery_fee_minor >= 0 and (delivery_override is null or delivery_override in ('outside_area', 'not_checked')));
alter table public.order_drafts drop constraint if exists order_drafts_delivery_chk;
alter table public.order_drafts add constraint order_drafts_delivery_chk check (
  delivery_fee_minor >= 0 and (delivery_override is null or delivery_override in ('outside_area', 'not_checked')));

alter table public.orders drop constraint if exists orders_order_type_check;
alter table public.orders add constraint orders_order_type_check check (order_type = any (array['collection'::text, 'table'::text, 'delivery'::text]));

-- Window counting reads an event's live delivery orders.
create index if not exists orders_delivery_event_idx on public.orders (event_id) where order_type = 'delivery';

-- 5. plan_features ────────────────────────────────────────────────────────────────────────────────────────
insert into public.plan_features (plan_key, feature, enabled) values ('payg', 'delivery', false)
on conflict (plan_key, feature) do update set enabled = excluded.enabled, updated_at = now();

-- 6. place_order_atomic_v2 — the 20261124 function, plus the delivery columns ─────────────────────────────
create or replace function public.place_order_atomic_v2(p_order jsonb, p_final_slot text, p_status text, p_event_id uuid, p_truck_id text, p_event_date date, p_unit_rows jsonb)
 returns jsonb
 language plpgsql
as $function$
declare
  v_order_number integer;
  v_order_key    uuid;
  v_row          jsonb;
begin
  -- DISPLAY NUMBER: event counter first, truck-level fallback when there is no event.
  if p_event_id is not null then
    v_order_number := increment_event_order_counter(p_event_id);
  end if;
  if v_order_number is null then
    v_order_number := increment_order_counter(p_truck_id);
  end if;
  if v_order_number is null then
    raise exception 'could not generate order number (truck %, event %)', p_truck_id, p_event_id;
  end if;

  insert into orders (
    id, truck_id, customer_name, customer_email, customer_phone, slot, order_type,
    event_date, event_id, van_id, items, deals, discount_code, subtotal, discount_amt,
    total, total_minor, notes, status, payment_status, placed_at,
    food_minor, tax_minor, tax_rate_milli, tax_inclusive, tax_label, tip_minor, tip_pct_bps,
    service_fee_minor, service_fee_recipient, card_surcharge_minor, card_funding, card_fee_payer,
    application_fee_minor, tax_breakdown,
    delivery_address, delivery_note, delivery_lat, delivery_lng, delivery_distance_m, delivery_fee_minor,
    delivery_mins, delivery_due_at, delivery_override
  ) values (
    v_order_number::text,
    p_truck_id,
    p_order->>'customer_name',
    p_order->>'customer_email',
    p_order->>'customer_phone',
    p_final_slot,
    coalesce(p_order->>'order_type', 'collection'),
    p_event_date,
    p_event_id,
    nullif(p_order->>'van_id', '')::uuid,
    coalesce(p_order->'items', '[]'::jsonb),
    p_order->'deals',
    p_order->>'discount_code',
    (p_order->>'subtotal')::numeric,
    coalesce((p_order->>'discount_amt')::numeric, 0),
    (p_order->>'total')::numeric,
    coalesce((p_order->>'total_minor')::integer, round(coalesce((p_order->>'total')::numeric, 0) * 100)::integer),
    p_order->>'notes',
    p_status,
    coalesce(p_order->>'payment_status', 'unpaid'),
    now(),
    (p_order->>'food_minor')::integer,
    coalesce((p_order->>'tax_minor')::integer, 0),
    (p_order->>'tax_rate_milli')::integer,
    (p_order->>'tax_inclusive')::boolean,
    p_order->>'tax_label',
    coalesce((p_order->>'tip_minor')::integer, 0),
    (p_order->>'tip_pct_bps')::integer,
    coalesce((p_order->>'service_fee_minor')::integer, 0),
    p_order->>'service_fee_recipient',
    coalesce((p_order->>'card_surcharge_minor')::integer, 0),
    p_order->>'card_funding',
    p_order->>'card_fee_payer',
    (p_order->>'application_fee_minor')::integer,
    nullif(p_order->'tax_breakdown', 'null'::jsonb),
    -- delivery-1: absent (every pickup order, every deployed caller) → NULL / 0.
    nullif(p_order->'delivery_address', 'null'::jsonb),
    p_order->>'delivery_note',
    (p_order->>'delivery_lat')::numeric,
    (p_order->>'delivery_lng')::numeric,
    (p_order->>'delivery_distance_m')::integer,
    coalesce((p_order->>'delivery_fee_minor')::integer, 0),
    (p_order->>'delivery_mins')::integer,
    (p_order->>'delivery_due_at')::timestamptz,
    p_order->>'delivery_override'
  )
  returning order_key into v_order_key;

  if p_event_id is not null and p_unit_rows is not null then
    delete from production_slot_usage where truck_id = p_truck_id and event_id = p_event_id;
    for v_row in select * from jsonb_array_elements(p_unit_rows) loop
      insert into production_slot_usage (truck_id, event_id, event_date, production_slot, units_by_cat, updated_at)
      values (p_truck_id, p_event_id, p_event_date, v_row->>'production_slot', v_row->'units_by_cat', now());
    end loop;
  end if;

  return jsonb_build_object(
    'order_key',    v_order_key,
    'order_number', v_order_number,
    'slot',         p_final_slot
  );
end;
$function$;

revoke all on function public.place_order_atomic_v2(jsonb, text, text, uuid, text, date, jsonb) from public, anon, authenticated;
grant execute on function public.place_order_atomic_v2(jsonb, text, text, uuid, text, date, jsonb) to service_role;

-- 7. FAQ ──────────────────────────────────────────────────────────────────────────────────────────────────
alter table public.faq_items drop constraint if exists faq_items_show_in_check;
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
  or show_in ~ '^plan:[a-z][a-z0-9_]*$');

insert into public.faq_items (id, section_id, position, question_en, answer_en, show_in, status, published_at, updated_by)
values ('fa000002-0000-4000-8000-00000000de01', 'fa000001-0000-4000-8000-000000000003', 10,
        'Can I offer delivery?',
        'Yes, on Pro and Unlimited. Switch it on in Manage › Settings › Delivery and choose how far you deliver, the delivery charge, a minimum order and free delivery over an amount. Customers enter their postcode to check they’re in your area, and you can take delivery orders by phone too. You can turn delivery off for any event. UK only for now.',
        'delivery', 'published', now(), 'delivery-1')
on conflict (id) do nothing;

-- Self-check.
do $$
begin
  if (select count(*) from public.country_settings where delivery_available) <> 1
     or not (select delivery_available from public.country_settings where country_code = 'GB') then
    raise exception 'delivery-1: expected delivery_available on GB only';
  end if;
  if (select count(*) from public.trucks where delivery_on) <> 0 then
    raise exception 'delivery-1: a truck has delivery on after the migration, refusing';
  end if;
  if (select count(*) from public.plan_features where feature = 'delivery') <> 1 then
    raise exception 'delivery-1: expected exactly one plan_features row for delivery';
  end if;
end $$;

commit;

-- VERIFY (read-only):
--   select country_code, delivery_available, distance_unit from public.country_settings where delivery_available;   -- GB, miles
--   select plan_key, feature, enabled from public.plan_features where feature = 'delivery';                         -- payg false
--   select count(*) from public.trucks where delivery_on;                                                            -- 0
--   select pg_get_constraintdef(oid) from pg_constraint where conname = 'orders_order_type_check';
--   select id, show_in, status from public.faq_items where id = 'fa000002-0000-4000-8000-00000000de01';
