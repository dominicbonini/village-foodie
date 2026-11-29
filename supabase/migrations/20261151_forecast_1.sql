-- 20261151_forecast_1.sql — forecast-1 (Dominic approved, 29 November 2026; docs/forecast-1-report.md, docs/forecast-0-report.md §5 and §9)
--
-- START RECORDING what the forecast will need and nothing records today: sold-outs and stock limits per market, the menu's
-- default limits, dish / option / deal renames (old order lines carry names only), dish switch-offs, option deletions, and
-- market / van pauses. DATABASE ONLY: no code reads or writes the log yet; it is live the moment this runs (the database is shared).
--
-- 🔴 A TRIGGER HERE NEVER MAKES ITS TABLE'S WRITE FAIL, AND NEVER RUNS FOR A WRITE THAT CHANGES NOTHING IT WATCHES.
--   • Every trigger is AFTER … FOR EACH ROW with a WHEN clause (and UPDATE OF <the watched columns>), so a write that does not
--     change a watched value never calls the function at all. ⚠️ The order path's own write to truck_events (the per-market order
--     counter, `increment_event_order_counter`) does not name the pause columns, so it never fires anything.
--   • The function's whole body is inside its own exception block: on ANY error (the log missing, a lookup failing, a check
--     failing) it raises a WARNING and returns; the logging is undone, the write goes ahead.
--   • SECURITY DEFINER with an empty search_path (every name qualified), so the log is written whichever role made the change.
-- WHAT COUNTS AS A CHANGE on the three per-market stock tables: a row that says nothing (dish / category: available true and no
-- stock_count; option: both NULL, i.e. "follow the menu") is the same as no row, so its insert or delete logs nothing. An update
-- logs when `available` or `stock_count` changes. old_value / new_value are {"available", "stock_count"} (NULL for an insert's old
-- or a delete's new).
-- The log: RLS on, no policy, nothing granted to anon / authenticated (service role and the SQL editor only).
-- Undo: docs/forecast-1-report.md, "Undo (only if Dominic asks)".

set lock_timeout = '3s';

begin;

create table public.forecast_change_log (
  id          bigint generated always as identity primary key,
  truck_id    text,
  event_id    uuid,
  kind        text not null check (kind in ('dish_stock', 'category_stock', 'option_stock', 'dish_default', 'category_default',
                'option_default', 'dish_rename', 'dish_active', 'option_rename', 'option_delete', 'deal_rename', 'market_pause', 'van_pause')),
  ref_id      uuid,
  ref_name    text,
  old_value   jsonb,
  new_value   jsonb,
  changed_at  timestamptz not null default now()
);
comment on table public.forecast_change_log is 'forecast-1 (29 Nov 2026): what changed and when, for the forecast — per-market sold-outs and stock limits, menu default limits, renames, switch-offs, option deletions, pauses. Written only by public.forecast_log_change(); truck_id is NULL only for an option deleted together with its group.';
create index forecast_change_log_truck_event_at on public.forecast_change_log (truck_id, event_id, changed_at);
alter table public.forecast_change_log enable row level security;
revoke all on public.forecast_change_log from public, anon, authenticated;
revoke all on sequence public.forecast_change_log_id_seq from public, anon, authenticated;

create function public.forecast_log_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  o jsonb;
  n jsonb;
  r jsonb;
  v_truck text;
  v_event uuid;
  v_ref uuid;
  v_name text;
begin
  begin
    if tg_op in ('UPDATE', 'DELETE') then o := to_jsonb(old); end if;
    if tg_op in ('INSERT', 'UPDATE') then n := to_jsonb(new); end if;
    r := coalesce(n, o);
    v_truck := r ->> 'truck_id';

    if tg_table_name in ('event_item_stock', 'event_category_stock', 'event_option_stock') then
      v_event := (r ->> 'event_id')::uuid;
      if tg_table_name = 'event_item_stock' then
        v_name := r ->> 'item_name';
        select m.id into v_ref from public.menu_items_db m
         where m.truck_id = v_truck and m.name = v_name order by m.is_active desc nulls last limit 1;
      elsif tg_table_name = 'event_category_stock' then
        v_name := r ->> 'category';
        select c.id into v_ref from public.menu_categories c
         where c.truck_id = v_truck and lower(c.name) = lower(v_name) order by c.is_active desc nulls last limit 1;
      else
        v_ref := (r ->> 'option_id')::uuid;
        select mo.name into v_name from public.modifier_options mo where mo.id = v_ref;
      end if;
      insert into public.forecast_change_log (truck_id, event_id, kind, ref_id, ref_name, old_value, new_value)
      values (v_truck, v_event,
              case tg_table_name when 'event_item_stock' then 'dish_stock' when 'event_category_stock' then 'category_stock' else 'option_stock' end,
              v_ref, v_name,
              case when o is not null then jsonb_build_object('available', o -> 'available', 'stock_count', o -> 'stock_count') end,
              case when n is not null then jsonb_build_object('available', n -> 'available', 'stock_count', n -> 'stock_count') end);

    elsif tg_table_name = 'menu_items_db' then
      v_ref := (r ->> 'id')::uuid;
      if (o -> 'default_stock') is distinct from (n -> 'default_stock') then
        insert into public.forecast_change_log (truck_id, kind, ref_id, ref_name, old_value, new_value)
        values (v_truck, 'dish_default', v_ref, n ->> 'name', o -> 'default_stock', n -> 'default_stock');
      end if;
      if (o -> 'name') is distinct from (n -> 'name') then
        insert into public.forecast_change_log (truck_id, kind, ref_id, ref_name, old_value, new_value)
        values (v_truck, 'dish_rename', v_ref, n ->> 'name', o -> 'name', n -> 'name');
      end if;
      if (o -> 'is_active') is distinct from (n -> 'is_active') then
        insert into public.forecast_change_log (truck_id, kind, ref_id, ref_name, old_value, new_value)
        values (v_truck, 'dish_active', v_ref, n ->> 'name', o -> 'is_active', n -> 'is_active');
      end if;

    elsif tg_table_name = 'menu_categories' then
      insert into public.forecast_change_log (truck_id, kind, ref_id, ref_name, old_value, new_value)
      values (v_truck, 'category_default', (r ->> 'id')::uuid, r ->> 'name', o -> 'default_stock', n -> 'default_stock');

    elsif tg_table_name = 'modifier_options' then
      v_ref := (r ->> 'id')::uuid;
      select g.truck_id into v_truck from public.modifier_groups g where g.id = (r ->> 'group_id')::uuid;
      if tg_op = 'DELETE' then
        insert into public.forecast_change_log (truck_id, kind, ref_id, ref_name, old_value, new_value)
        values (v_truck, 'option_delete', v_ref, o ->> 'name',
                jsonb_build_object('name', o -> 'name', 'group_id', o -> 'group_id', 'available', o -> 'available', 'stock_count', o -> 'stock_count'), null);
      else
        if (o -> 'available') is distinct from (n -> 'available') or (o -> 'stock_count') is distinct from (n -> 'stock_count') then
          insert into public.forecast_change_log (truck_id, kind, ref_id, ref_name, old_value, new_value)
          values (v_truck, 'option_default', v_ref, n ->> 'name',
                  jsonb_build_object('available', o -> 'available', 'stock_count', o -> 'stock_count'),
                  jsonb_build_object('available', n -> 'available', 'stock_count', n -> 'stock_count'));
        end if;
        if (o -> 'name') is distinct from (n -> 'name') then
          insert into public.forecast_change_log (truck_id, kind, ref_id, ref_name, old_value, new_value)
          values (v_truck, 'option_rename', v_ref, n ->> 'name', o -> 'name', n -> 'name');
        end if;
      end if;

    elsif tg_table_name = 'bundles_db' then
      insert into public.forecast_change_log (truck_id, kind, ref_id, ref_name, old_value, new_value)
      values (v_truck, 'deal_rename', (r ->> 'id')::uuid, n ->> 'name', o -> 'name', n -> 'name');

    elsif tg_table_name = 'truck_events' then
      insert into public.forecast_change_log (truck_id, event_id, kind, ref_id, ref_name, old_value, new_value)
      values (v_truck, (r ->> 'id')::uuid, 'market_pause', (r ->> 'van_id')::uuid, r ->> 'venue_name',
              jsonb_build_object('paused_until', o -> 'paused_until', 'online_paused_until', o -> 'online_paused_until'),
              jsonb_build_object('paused_until', n -> 'paused_until', 'online_paused_until', n -> 'online_paused_until'));

    elsif tg_table_name = 'truck_vans' then
      insert into public.forecast_change_log (truck_id, kind, ref_id, ref_name, old_value, new_value)
      values (v_truck, 'van_pause', (r ->> 'id')::uuid, r ->> 'name',
              jsonb_build_object('paused_until', o -> 'paused_until', 'online_paused_until', o -> 'online_paused_until'),
              jsonb_build_object('paused_until', n -> 'paused_until', 'online_paused_until', n -> 'online_paused_until'));
    end if;
  exception when others then
    -- 🔴 NEVER FAIL THE WRITE. Whatever this block logged is undone with it; the row change itself stands.
    raise warning 'forecast_log_change: not logged (% % on %: % %)', tg_when, tg_op, tg_table_name, sqlstate, left(sqlerrm, 200);
  end;
  return null;
end;
$$;
comment on function public.forecast_log_change() is 'forecast-1: AFTER row trigger for public.forecast_change_log. Never fails the write: on any error it raises a WARNING and returns.';
revoke all on function public.forecast_log_change() from public, anon, authenticated;

-- The three per-market stock tables: insert, update and delete.
create trigger forecast_log_ins after insert on public.event_item_stock for each row
  when (new.available is false or new.stock_count is not null) execute function public.forecast_log_change();
create trigger forecast_log_upd after update of available, stock_count on public.event_item_stock for each row
  when (old.available is distinct from new.available or old.stock_count is distinct from new.stock_count) execute function public.forecast_log_change();
create trigger forecast_log_del after delete on public.event_item_stock for each row
  when (old.available is false or old.stock_count is not null) execute function public.forecast_log_change();

create trigger forecast_log_ins after insert on public.event_category_stock for each row
  when (new.available is false or new.stock_count is not null) execute function public.forecast_log_change();
create trigger forecast_log_upd after update of available, stock_count on public.event_category_stock for each row
  when (old.available is distinct from new.available or old.stock_count is distinct from new.stock_count) execute function public.forecast_log_change();
create trigger forecast_log_del after delete on public.event_category_stock for each row
  when (old.available is false or old.stock_count is not null) execute function public.forecast_log_change();

create trigger forecast_log_ins after insert on public.event_option_stock for each row
  when (new.available is not null or new.stock_count is not null) execute function public.forecast_log_change();
create trigger forecast_log_upd after update of available, stock_count on public.event_option_stock for each row
  when (old.available is distinct from new.available or old.stock_count is distinct from new.stock_count) execute function public.forecast_log_change();
create trigger forecast_log_del after delete on public.event_option_stock for each row
  when (old.available is not null or old.stock_count is not null) execute function public.forecast_log_change();

-- The menu.
create trigger forecast_log_upd after update of default_stock, name, is_active on public.menu_items_db for each row
  when (old.default_stock is distinct from new.default_stock or old.name is distinct from new.name or old.is_active is distinct from new.is_active)
  execute function public.forecast_log_change();
create trigger forecast_log_upd after update of default_stock on public.menu_categories for each row
  when (old.default_stock is distinct from new.default_stock) execute function public.forecast_log_change();
create trigger forecast_log_upd after update of available, stock_count, name on public.modifier_options for each row
  when (old.available is distinct from new.available or old.stock_count is distinct from new.stock_count or old.name is distinct from new.name)
  execute function public.forecast_log_change();
create trigger forecast_log_del after delete on public.modifier_options for each row execute function public.forecast_log_change();
create trigger forecast_log_upd after update of name on public.bundles_db for each row
  when (old.name is distinct from new.name) execute function public.forecast_log_change();

-- Pauses.
create trigger forecast_log_upd after update of paused_until, online_paused_until on public.truck_events for each row
  when (old.paused_until is distinct from new.paused_until or old.online_paused_until is distinct from new.online_paused_until)
  execute function public.forecast_log_change();
create trigger forecast_log_upd after update of paused_until, online_paused_until on public.truck_vans for each row
  when (old.paused_until is distinct from new.paused_until or old.online_paused_until is distinct from new.online_paused_until)
  execute function public.forecast_log_change();

commit;

notify pgrst, 'reload schema';
