-- 20261195_loyalty_rewards_1.sql — loyalty-rewards-1 (29 December 2026, docs/loyalty-rewards-1-report.md): "A free item" covers the
-- menu categories and/or items the truck ticks, with an optional cap ("Worth up to"), instead of naming one dish.
--
-- 🔴 ADDITIVE AND GUARDED. New columns (if not exists), NEW functions; loyalty-1/-2/-3's functions are not touched, so the code live
-- today keeps working. The one constraint change only LOOSENS truck_loyalty_settings_reward_chk: a free item may now name categories
-- and/or items instead of one dish — every row the old check allowed, the new one allows too. platform_switches is NOT touched
-- (loyalty stays off everywhere). The live loyalty tables were empty when this was written (checked 29 Dec 2026).
--
-- What it adds:
--   • truck_loyalty_settings.reward_category_ids / reward_item_ids (uuid[], default empty) and reward_cap_minor (optional cap, minor
--     units). An old single-dish setting (reward_menu_item_id) is read by the code as a list of one; it is also copied into
--     reward_item_ids here so the row says the same thing both ways.
--   • loyalty_rewards.reward_category_ids / reward_item_ids / reward_cap_minor — the terms a reward copies when it is earned.
--     reward_value_minor (loyalty-2) keeps its meaning, widened: the HIGHEST price of any item the reward covered when it was earned —
--     the money-off amount if nothing it covers is left on the menu.
--   • loyalty_apply_stamp_4 / loyalty_manual_stamp_2 — loyalty_apply_stamp_3 / loyalty_manual_stamp exactly, then the new terms written
--     onto the reward the call earned (same transaction: a reward is never seen without them).

-- ── settings ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────
alter table public.truck_loyalty_settings
  add column if not exists reward_category_ids uuid[] not null default '{}',
  add column if not exists reward_item_ids     uuid[] not null default '{}',
  add column if not exists reward_cap_minor    integer;
alter table public.truck_loyalty_settings drop constraint if exists truck_loyalty_settings_reward_cap_chk;
alter table public.truck_loyalty_settings add constraint truck_loyalty_settings_reward_cap_chk
  check (reward_cap_minor is null or reward_cap_minor between 1 and 100000000);
alter table public.truck_loyalty_settings drop constraint if exists truck_loyalty_settings_reward_chk;
alter table public.truck_loyalty_settings add constraint truck_loyalty_settings_reward_chk check (
  (reward_type is null and reward_menu_item_id is null and reward_amount_minor is null)
  or (reward_type = 'free_item' and reward_amount_minor is null
      and (reward_menu_item_id is not null or cardinality(reward_category_ids) > 0 or cardinality(reward_item_ids) > 0))
  or (reward_type = 'amount_off' and reward_amount_minor between 1 and 100000000 and reward_menu_item_id is null)
);
update public.truck_loyalty_settings
   set reward_item_ids = array[reward_menu_item_id]
 where reward_type = 'free_item' and reward_menu_item_id is not null
   and cardinality(reward_category_ids) = 0 and cardinality(reward_item_ids) = 0;
comment on column public.truck_loyalty_settings.reward_category_ids is 'loyalty-rewards-1: a free item from any of these menu categories (items added later count too).';
comment on column public.truck_loyalty_settings.reward_item_ids is 'loyalty-rewards-1: …or any of these single items.';
comment on column public.truck_loyalty_settings.reward_cap_minor is 'loyalty-rewards-1: "Worth up to" — the most a free item takes off (null = any price). Extras and toppings are always charged.';

-- ── rewards ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────
alter table public.loyalty_rewards
  add column if not exists reward_category_ids uuid[],
  add column if not exists reward_item_ids     uuid[],
  add column if not exists reward_cap_minor    integer;
alter table public.loyalty_rewards drop constraint if exists loyalty_rewards_cap_chk;
alter table public.loyalty_rewards add constraint loyalty_rewards_cap_chk
  check (reward_cap_minor is null or reward_cap_minor between 1 and 100000000);
comment on column public.loyalty_rewards.reward_value_minor is 'loyalty-2 / loyalty-rewards-1: the highest price of any item the reward covered when it was earned — the money-off amount if nothing it covers is left on the menu.';

-- ── loyalty_apply_stamp_4: loyalty_apply_stamp_3, then the earned reward's categories, items and cap ─────────────────────────
create or replace function public.loyalty_apply_stamp_4(p_truck_id text, p_email_key text, p_phone_key text, p_order_key uuid, p_visit_key text,
  p_stamped_at timestamptz, p_stamps_required integer, p_expiry text,
  p_reward_type text, p_reward_item uuid, p_reward_item_name text, p_reward_amount integer, p_reward_value integer, p_reward_label text,
  p_reward_categories uuid[], p_reward_items uuid[], p_reward_cap integer,
  p_notify_due timestamptz, p_now timestamptz)
returns table (out_result text, out_card_id uuid, out_stamps integer, out_target integer, out_reward_id uuid, out_split boolean)
language plpgsql security invoker set search_path = public as $$
declare r record;
begin
  if p_reward_cap is not null and (p_reward_cap < 1 or p_reward_cap > 100000000) then raise exception 'loyalty_apply_stamp_4: bad cap'; end if;
  select * into r from public.loyalty_apply_stamp_3(p_truck_id, p_email_key, p_phone_key, p_order_key, p_visit_key, p_stamped_at, p_stamps_required, p_expiry,
    p_reward_type, p_reward_item, p_reward_item_name, p_reward_amount, p_reward_value, p_reward_label, p_notify_due, p_now);
  if r.out_reward_id is not null then
    update public.loyalty_rewards set reward_category_ids = p_reward_categories, reward_item_ids = p_reward_items, reward_cap_minor = p_reward_cap
     where id = r.out_reward_id;
  end if;
  return query select r.out_result, r.out_card_id, r.out_stamps, r.out_target, r.out_reward_id, r.out_split;
end
$$;

-- ── loyalty_manual_stamp_2: loyalty_manual_stamp, then the earned reward's categories, items and cap ─────────────────────────
create or replace function public.loyalty_manual_stamp_2(p_card_id uuid, p_truck_id text, p_delta integer, p_actor text,
  p_stamps_required integer, p_expiry text,
  p_reward_type text, p_reward_item uuid, p_reward_item_name text, p_reward_amount integer, p_reward_value integer, p_reward_label text,
  p_reward_categories uuid[], p_reward_items uuid[], p_reward_cap integer,
  p_now timestamptz)
returns table (out_result text, out_stamps integer, out_target integer, out_reward_id uuid)
language plpgsql security invoker set search_path = public as $$
declare r record;
begin
  if p_reward_cap is not null and (p_reward_cap < 1 or p_reward_cap > 100000000) then raise exception 'loyalty_manual_stamp_2: bad cap'; end if;
  select * into r from public.loyalty_manual_stamp(p_card_id, p_truck_id, p_delta, p_actor, p_stamps_required, p_expiry,
    p_reward_type, p_reward_item, p_reward_item_name, p_reward_amount, p_reward_value, p_reward_label, p_now);
  if r.out_reward_id is not null then
    update public.loyalty_rewards set reward_category_ids = p_reward_categories, reward_item_ids = p_reward_items, reward_cap_minor = p_reward_cap
     where id = r.out_reward_id;
  end if;
  return query select r.out_result, r.out_stamps, r.out_target, r.out_reward_id;
end
$$;

revoke all on function public.loyalty_apply_stamp_4(text, text, text, uuid, text, timestamptz, integer, text, text, uuid, text, integer, integer, text, uuid[], uuid[], integer, timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function public.loyalty_manual_stamp_2(uuid, text, integer, text, integer, text, text, uuid, text, integer, integer, text, uuid[], uuid[], integer, timestamptz) from public, anon, authenticated;

-- ── SELF-CHECK: inside a sub-transaction that is ALWAYS rolled back ───────────────────────────────────────────────────────────
-- Reads three of test-truck's existing orders only to satisfy the foreign keys (no order is changed). Fails the WHOLE migration if any
-- answer is wrong; every row it writes is undone.
do $selfcheck$
declare
  k uuid[]; t constant text := 'test-truck'; ea constant text := repeat('e', 64);
  cats uuid[] := array[gen_random_uuid()]; its uuid[] := array[gen_random_uuid(), gen_random_uuid()];
  r record; n integer;
begin
  select array_agg(order_key) into k from (select o.order_key from public.orders o where o.truck_id = t order by o.created_at limit 3) s;
  if coalesce(array_length(k, 1), 0) < 3 then raise notice 'loyalty-rewards-1 self-check SKIPPED: test-truck has fewer than 3 orders'; return; end if;
  begin
    -- a settings row with categories and no dish is allowed; one with nothing ticked is not
    insert into public.truck_loyalty_settings (truck_id, enabled, stamps_required, reward_type, reward_category_ids, reward_label)
      values (t, false, 2, 'free_item', cats, 'A free pizza') on conflict (truck_id) do update set reward_type = 'free_item', reward_menu_item_id = null,
      reward_amount_minor = null, reward_category_ids = excluded.reward_category_ids, reward_item_ids = '{}', reward_label = excluded.reward_label;
    begin
      update public.truck_loyalty_settings set reward_category_ids = '{}', reward_item_ids = '{}', reward_menu_item_id = null where truck_id = t;
      raise exception 'selfcheck: a free item with nothing ticked was allowed';
    exception when check_violation then null;
    end;
    -- two stamps → a reward carrying the categories, items, cap and the highest price
    select * into r from public.loyalty_apply_stamp_4(t, ea, null, k[1], 'e:RW1', now(), 2, '12m', 'free_item', null, null, null, 1250, 'A free pizza',
      cats, its, 900, null, now());
    if r.out_result <> 'stamped' or r.out_reward_id is not null then raise exception 'selfcheck: first stamp → %', r; end if;
    select * into r from public.loyalty_apply_stamp_4(t, ea, null, k[2], 'e:RW2', now(), 2, '12m', 'free_item', null, null, null, 1250, 'A free pizza',
      cats, its, 900, null, now());
    if r.out_result <> 'stamped' or r.out_reward_id is null then raise exception 'selfcheck: second stamp → %', r; end if;
    select count(*) into n from public.loyalty_rewards where id = r.out_reward_id and reward_category_ids = cats and reward_item_ids = its
      and reward_cap_minor = 900 and reward_value_minor = 1250 and reward_menu_item_id is null;
    if n <> 1 then raise exception 'selfcheck: the reward''s terms were not copied'; end if;
    -- a manual stamp completing a card copies them too
    select * into r from public.loyalty_manual_stamp_2(r.out_card_id, t, 1, 'selfcheck', 2, '12m', 'free_item', null, null, null, 1250, 'A free pizza', cats, its, null, now());
    if r.out_result <> 'added' or r.out_reward_id is not null then raise exception 'selfcheck: manual +1 → %', r; end if;
    select * into r from public.loyalty_manual_stamp_2((select card_id from public.loyalty_card_keys where truck_id = t and kind = 'email' and key_hash = ea), t, 1, 'selfcheck', 2, '12m',
      'free_item', null, null, null, 1250, 'A free pizza', cats, its, null, now());
    if r.out_result <> 'added' or r.out_reward_id is null then raise exception 'selfcheck: manual reward → %', r; end if;
    select count(*) into n from public.loyalty_rewards where id = r.out_reward_id and reward_item_ids = its and reward_cap_minor is null;
    if n <> 1 then raise exception 'selfcheck: the manual reward''s terms were not copied'; end if;
    raise exception 'LOYALTY_REWARDS1_SELFCHECK_OK';
  exception when others then
    if sqlerrm <> 'LOYALTY_REWARDS1_SELFCHECK_OK' then raise; end if;
    raise notice 'loyalty-rewards-1 self-check passed (every row it wrote was rolled back)';
  end;
end
$selfcheck$;
