-- 20261196_loyalty_rewards_2.sql — loyalty-rewards-2 (29 December 2026, docs/loyalty-rewards-2-report.md): A FILLED CARD ALWAYS
-- EARNS ITS REWARD. Before this, a "free item" whose ticked categories / items had nothing on the menu when the last stamp landed
-- earned nothing (no price to copy). Now the reward is always earned, copying the LAST KNOWN highest price of anything it covered —
-- recorded here as settings are saved and as menu items change — or, if there has never been one, the cap.
--
-- 🔴 ADDITIVE AND GUARDED. One new column, one helper, two triggers, two NEW functions. loyalty-1/-2/-3/-rewards-1's functions are not
-- touched, so the code live today keeps working. No core-table row is changed: the menu trigger only READS menu_items_db and writes
-- truck_loyalty_settings, and it can never make a menu write fail (any error is swallowed and logged as a warning). platform_switches
-- is NOT touched (loyalty stays off everywhere). truck_loyalty_settings and loyalty_rewards were empty when this was written (29 Dec).
--
-- What it adds:
--   • truck_loyalty_settings.reward_last_value_minor — the highest price (minor units, the truck's currency) of anything the free item
--     covers, the last time anything it covers was on the menu. Kept when the categories empty; cleared when the ticked categories /
--     items themselves change and nothing the new choice covers is on the menu (a price never seen for THIS choice is not "known").
--   • loyalty_covered_high_minor(truck, categories, items, dish) — that highest price now: the orderable dishes' highest, else the hidden
--     ones' (lib/loyalty/store.ts trucksFor, exactly); null when nothing it covers exists at all.
--   • trigger loyalty_settings_last_value (BEFORE INSERT/UPDATE on truck_loyalty_settings) and loyalty_menu_last_value (AFTER INSERT /
--     UPDATE of price, category, active, available, truck / DELETE on menu_items_db) keep the column current.
--   • loyalty_apply_stamp_5 / loyalty_manual_stamp_3 — _4 / _2 exactly, except that a free item with no price passed in takes the
--     recorded one, else the cap. The reward is ALWAYS earned: with neither, it carries no price at all (see the report §2 — it is a
--     free item once something it covers is back, and never an invented amount of money off).

-- ── the column ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
alter table public.truck_loyalty_settings add column if not exists reward_last_value_minor integer;
alter table public.truck_loyalty_settings drop constraint if exists truck_loyalty_settings_last_value_chk;
alter table public.truck_loyalty_settings add constraint truck_loyalty_settings_last_value_chk
  check (reward_last_value_minor is null or reward_last_value_minor between 0 and 100000000);
comment on column public.truck_loyalty_settings.reward_last_value_minor is 'loyalty-rewards-2: the highest price (minor units) of anything the free item covers, the last time anything it covers was on the menu — what a reward earned while the categories are empty copies. Kept up to date by triggers (never written by the app).';

-- ── the highest covered price now ────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.loyalty_covered_high_minor(p_truck_id text, p_categories uuid[], p_items uuid[], p_menu_item uuid)
returns integer
language sql stable security invoker set search_path = public, pg_temp as $$
  with scope as (
    select coalesce(p_categories, '{}') as cats,
           case when cardinality(coalesce(p_categories, '{}')) = 0 and cardinality(coalesce(p_items, '{}')) = 0 and p_menu_item is not null
                then array[p_menu_item] else coalesce(p_items, '{}') end as items
  ), covered as (
    select greatest(0, coalesce(m.price, 0)) as price, m.is_available is distinct from false as visible
      from public.menu_items_db m, scope
     where m.truck_id = p_truck_id and m.is_active = true
       and (m.id = any(scope.items) or (m.category_id is not null and m.category_id = any(scope.cats)))
  )
  select case when x is null then null else least(100000000, x)::integer end      -- LEAST would turn "nothing" into the maximum
    from (select round(coalesce(max(price) filter (where visible), max(price))
                 * power(10, public.till_minor_digits((select t.currency from public.trucks t where t.id = p_truck_id)))) as x
            from covered) h
$$;
revoke all on function public.loyalty_covered_high_minor(text, uuid[], uuid[], uuid) from public, anon, authenticated;

-- ── settings saved → recompute ───────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.loyalty_settings_last_value()
returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare v integer;
begin
  if new.reward_type is distinct from 'free_item' then
    new.reward_last_value_minor := null;
    return new;
  end if;
  begin
    v := public.loyalty_covered_high_minor(new.truck_id, new.reward_category_ids, new.reward_item_ids, new.reward_menu_item_id);
  exception when others then
    raise warning 'loyalty_settings_last_value: %', sqlerrm; v := null;
  end;
  if v is not null then
    new.reward_last_value_minor := v;
  elsif tg_op = 'INSERT' then
    new.reward_last_value_minor := null;
  elsif old.reward_type is distinct from 'free_item'
     or old.reward_category_ids is distinct from new.reward_category_ids
     or old.reward_item_ids is distinct from new.reward_item_ids
     or old.reward_menu_item_id is distinct from new.reward_menu_item_id then
    new.reward_last_value_minor := null;                 -- a new choice with nothing on the menu: no price known for it yet
  else
    new.reward_last_value_minor := old.reward_last_value_minor;   -- same choice, its items gone for now: keep the last known price
  end if;
  return new;
end
$$;
revoke all on function public.loyalty_settings_last_value() from public, anon, authenticated;
drop trigger if exists loyalty_settings_last_value on public.truck_loyalty_settings;
create trigger loyalty_settings_last_value before insert or update on public.truck_loyalty_settings
  for each row execute function public.loyalty_settings_last_value();

-- ── a menu item changed → recompute that truck's (never fails the menu write) ───────────────────────────────────────────────
create or replace function public.loyalty_menu_last_value()
returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare t text;
begin
  foreach t in array (case
      when tg_op = 'INSERT' then array[new.truck_id]
      when tg_op = 'DELETE' then array[old.truck_id]
      when old.truck_id is distinct from new.truck_id then array[old.truck_id, new.truck_id]
      else array[new.truck_id] end) loop
    begin
      -- the settings trigger above does the work (a recompute that keeps the last price when nothing is left)
      update public.truck_loyalty_settings s set reward_last_value_minor = s.reward_last_value_minor
       where s.truck_id = t and s.reward_type = 'free_item';
    exception when others then
      raise warning 'loyalty_menu_last_value (%): %', t, sqlerrm;
    end;
  end loop;
  return null;
end
$$;
revoke all on function public.loyalty_menu_last_value() from public, anon, authenticated;
drop trigger if exists loyalty_menu_last_value on public.menu_items_db;
create trigger loyalty_menu_last_value after insert or delete or update of price, category_id, is_active, is_available, truck_id on public.menu_items_db
  for each row execute function public.loyalty_menu_last_value();

-- ── backfill (no rows on 29 Dec 2026; harmless when there are) ───────────────────────────────────────────────────────────────
update public.truck_loyalty_settings set reward_last_value_minor = reward_last_value_minor where reward_type = 'free_item';

-- ── loyalty_apply_stamp_5 / loyalty_manual_stamp_3: a free item with no price passed in → the recorded one, else the cap ────
create or replace function public.loyalty_apply_stamp_5(p_truck_id text, p_email_key text, p_phone_key text, p_order_key uuid, p_visit_key text,
  p_stamped_at timestamptz, p_stamps_required integer, p_expiry text,
  p_reward_type text, p_reward_item uuid, p_reward_item_name text, p_reward_amount integer, p_reward_value integer, p_reward_label text,
  p_reward_categories uuid[], p_reward_items uuid[], p_reward_cap integer,
  p_notify_due timestamptz, p_now timestamptz)
returns table (out_result text, out_card_id uuid, out_stamps integer, out_target integer, out_reward_id uuid, out_split boolean)
language plpgsql security invoker set search_path = public as $$
declare v integer := p_reward_value;
begin
  if p_reward_type = 'free_item' and v is null then
    select s.reward_last_value_minor into v from public.truck_loyalty_settings s where s.truck_id = p_truck_id;
    v := coalesce(v, p_reward_cap);
  end if;
  return query select * from public.loyalty_apply_stamp_4(p_truck_id, p_email_key, p_phone_key, p_order_key, p_visit_key, p_stamped_at, p_stamps_required,
    p_expiry, p_reward_type, p_reward_item, p_reward_item_name, p_reward_amount, v, p_reward_label, p_reward_categories, p_reward_items, p_reward_cap,
    p_notify_due, p_now);
end
$$;

create or replace function public.loyalty_manual_stamp_3(p_card_id uuid, p_truck_id text, p_delta integer, p_actor text,
  p_stamps_required integer, p_expiry text,
  p_reward_type text, p_reward_item uuid, p_reward_item_name text, p_reward_amount integer, p_reward_value integer, p_reward_label text,
  p_reward_categories uuid[], p_reward_items uuid[], p_reward_cap integer,
  p_now timestamptz)
returns table (out_result text, out_stamps integer, out_target integer, out_reward_id uuid)
language plpgsql security invoker set search_path = public as $$
declare v integer := p_reward_value;
begin
  if p_reward_type = 'free_item' and v is null then
    select s.reward_last_value_minor into v from public.truck_loyalty_settings s where s.truck_id = p_truck_id;
    v := coalesce(v, p_reward_cap);
  end if;
  return query select * from public.loyalty_manual_stamp_2(p_card_id, p_truck_id, p_delta, p_actor, p_stamps_required, p_expiry,
    p_reward_type, p_reward_item, p_reward_item_name, p_reward_amount, v, p_reward_label, p_reward_categories, p_reward_items, p_reward_cap, p_now);
end
$$;

revoke all on function public.loyalty_apply_stamp_5(text, text, text, uuid, text, timestamptz, integer, text, text, uuid, text, integer, integer, text, uuid[], uuid[], integer, timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function public.loyalty_manual_stamp_3(uuid, text, integer, text, integer, text, text, uuid, text, integer, integer, text, uuid[], uuid[], integer, timestamptz) from public, anon, authenticated;

-- ── SELF-CHECK: inside a sub-transaction that is ALWAYS rolled back ───────────────────────────────────────────────────────────
-- Uses test-truck only: a throw-away settings row, one throw-away dish in a made-up category, and three of its existing orders (only
-- to satisfy the foreign keys; no order is changed). Fails the WHOLE migration if any answer is wrong; every row it writes is undone.
do $selfcheck$
declare
  k uuid[]; t constant text := 'test-truck'; ea constant text := repeat('f', 64); eb constant text := repeat('d', 64);
  cats uuid[]; other uuid[] := array[gen_random_uuid()]; dish uuid; r record; v integer; n integer;
begin
  select array_agg(order_key) into k from (select o.order_key from public.orders o where o.truck_id = t order by o.created_at limit 3) s;
  if coalesce(array_length(k, 1), 0) < 3 then raise notice 'loyalty-rewards-2 self-check SKIPPED: test-truck has fewer than 3 orders'; return; end if;
  begin
    insert into public.menu_categories (truck_id, name, slug) values (t, 'LR2 selfcheck', 'lr2-selfcheck-' || substr(md5(random()::text), 1, 8))
      returning array[id] into cats;
    insert into public.truck_loyalty_settings (truck_id, enabled, stamps_required, reward_type, reward_category_ids, reward_label)
      values (t, false, 2, 'free_item', cats, 'A free pizza') on conflict (truck_id) do update set reward_type = 'free_item', reward_menu_item_id = null,
      reward_amount_minor = null, reward_category_ids = excluded.reward_category_ids, reward_item_ids = '{}', reward_cap_minor = null, reward_label = excluded.reward_label;
    select reward_last_value_minor into v from public.truck_loyalty_settings where truck_id = t;
    if v is not null then raise exception 'selfcheck: an empty category has a price %', v; end if;
    -- a dish added to the category → its price (GBP: 12.50 → 1250); a dearer hidden one does not beat it; the price changes → follows
    insert into public.menu_items_db (truck_id, name, price, category_id, is_active, is_available) values (t, 'LR2 selfcheck', 12.50, cats[1], true, true) returning id into dish;
    insert into public.menu_items_db (truck_id, name, price, category_id, is_active, is_available) values (t, 'LR2 selfcheck hidden', 20, cats[1], true, false);
    select reward_last_value_minor into v from public.truck_loyalty_settings where truck_id = t;
    if v is distinct from 1250 then raise exception 'selfcheck: after the dish → %', v; end if;
    update public.menu_items_db set price = 9 where id = dish;
    select reward_last_value_minor into v from public.truck_loyalty_settings where truck_id = t;
    if v is distinct from 900 then raise exception 'selfcheck: after the price change → %', v; end if;
    -- the category empties (the hidden one switched off, then the dish deleted) → the last price is kept
    update public.menu_items_db set is_active = false where truck_id = t and name = 'LR2 selfcheck hidden';
    delete from public.menu_items_db where id = dish;
    select reward_last_value_minor into v from public.truck_loyalty_settings where truck_id = t;
    if v is distinct from 900 then raise exception 'selfcheck: after emptying → %', v; end if;
    -- a settings save that keeps the choice keeps it; a stamp that fills the card with no price passed in copies it
    update public.truck_loyalty_settings set reward_label = 'A free pizza!' where truck_id = t;
    select reward_last_value_minor into v from public.truck_loyalty_settings where truck_id = t;
    if v is distinct from 900 then raise exception 'selfcheck: after a save → %', v; end if;
    select * into r from public.loyalty_apply_stamp_5(t, ea, null, k[1], 'e:LR2a', now(), 2, '12m', 'free_item', null, null, null, null, 'A free pizza', cats, '{}', 700, null, now());
    if r.out_result <> 'stamped' or r.out_reward_id is not null then raise exception 'selfcheck: first stamp → %', r; end if;
    select * into r from public.loyalty_apply_stamp_5(t, ea, null, k[2], 'e:LR2b', now(), 2, '12m', 'free_item', null, null, null, null, 'A free pizza', cats, '{}', 700, null, now());
    if r.out_result <> 'stamped' or r.out_reward_id is null then raise exception 'selfcheck: second stamp → %', r; end if;
    select count(*) into n from public.loyalty_rewards where id = r.out_reward_id and reward_type = 'free_item' and reward_value_minor = 900 and reward_cap_minor = 700;
    if n <> 1 then raise exception 'selfcheck: the reward did not copy the last price'; end if;
    -- a new choice with nothing on the menu → no price known: the cap, then nothing — but the reward is still earned
    update public.truck_loyalty_settings set reward_category_ids = other where truck_id = t;
    select reward_last_value_minor into v from public.truck_loyalty_settings where truck_id = t;
    if v is not null then raise exception 'selfcheck: a new empty choice kept %', v; end if;
    select * into r from public.loyalty_manual_stamp_3(r.out_card_id, t, 1, 'selfcheck', 2, '12m', 'free_item', null, null, null, null, 'A free pizza', other, '{}', 600, now());
    if r.out_result <> 'added' or r.out_reward_id is not null then raise exception 'selfcheck: manual +1 → %', r; end if;
    select * into r from public.loyalty_manual_stamp_3((select card_id from public.loyalty_card_keys where truck_id = t and kind = 'email' and key_hash = ea), t, 1, 'selfcheck', 2, '12m',
      'free_item', null, null, null, null, 'A free pizza', other, '{}', 600, now());
    if r.out_result <> 'added' or r.out_reward_id is null then raise exception 'selfcheck: manual reward (cap) → %', r; end if;
    select count(*) into n from public.loyalty_rewards where id = r.out_reward_id and reward_value_minor = 600;
    if n <> 1 then raise exception 'selfcheck: the manual reward did not copy the cap'; end if;
    select * into r from public.loyalty_apply_stamp_5(t, eb, null, k[3], 'e:LR2c', now(), 2, '12m', 'free_item', null, null, null, null, 'A free pizza', other, '{}', null, null, now());
    if r.out_result <> 'stamped' or r.out_reward_id is not null then raise exception 'selfcheck: new card stamp → %', r; end if;
    select * into r from public.loyalty_manual_stamp_3(r.out_card_id, t, 1, 'selfcheck', 2, '12m', 'free_item', null, null, null, null, 'A free pizza', other, '{}', null, now());
    if r.out_reward_id is null then raise exception 'selfcheck: no cap, no price → no reward (%)', r; end if;
    select count(*) into n from public.loyalty_rewards where id = r.out_reward_id and reward_type = 'free_item' and reward_value_minor is null;
    if n <> 1 then raise exception 'selfcheck: the no-price reward is wrong'; end if;
    raise exception 'LOYALTY_REWARDS2_SELFCHECK_OK';
  exception when others then
    if sqlerrm <> 'LOYALTY_REWARDS2_SELFCHECK_OK' then raise; end if;
    raise notice 'loyalty-rewards-2 self-check passed (every row it wrote was rolled back)';
  end;
end
$selfcheck$;
