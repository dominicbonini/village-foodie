-- 20261183_forecast_ui_1_snapshots.sql — FORECAST ACCURACY, AUTOMATIC (forecast-ui-1, 24 December 2026; docs/forecast-ui-1-report.md).
--
-- WHAT IT DOES
--   public.forecast_snapshots — one row per market: the forecast AS IT STOOD AT THE MARKET'S START (orders and per-dish, with ranges, the
--   kind, level and history label, the public holiday, the model), written by the cron route /api/cron/forecast-snapshots
--   (lib/forecast/snapshots.ts); after the market closes the same route stores the ACTUAL orders and per-dish units on the row.
--   public.forecast_accuracy — a view over it: per truck and per market kind (and per truck over every kind, market_kind = 'all'):
--   markets, MAE, bias, range coverage and mean range width for the orders total, and the same for dishes.
--   Nothing changes for any truck: no setting, no question, no form. Nothing reads the table on a public page.
--
-- SECURITY: RLS on, no policy; nothing granted to anon / authenticated / PUBLIC (service role only, like forecast_change_log). The view
-- is security_invoker, so it can never show more than its reader can read in the table.
--
-- VERIFY (read-only, after running):
--   select count(*) from public.forecast_snapshots;                                  -- 0
--   select relrowsecurity from pg_class where oid = 'public.forecast_snapshots'::regclass;   -- true
--   select * from public.forecast_accuracy limit 5;                                   -- no rows
-- UNDO: docs/forecast-ui-1-report.md "Undo (only if Dominic asks)".

create table if not exists public.forecast_snapshots (
  id              bigint generated always as identity primary key,
  truck_id        text not null references public.trucks(id) on delete cascade,
  event_id        uuid not null references public.truck_events(id) on delete cascade,
  model           text not null check (model in ('v1', 'v2')),
  status          text not null check (status in ('ok', 'not_enough_history', 'no_start')),
  market_kind     text check (market_kind in ('regular', 'one_off', 'private')),
  level           text,
  history_label   text check (history_label in ('good', 'some', 'early')),
  markets_used    integer,
  taken_at        timestamptz not null default now(),
  -- The instant the forecast stands at: the market's start (orders placed before it only).
  as_of           timestamptz not null,
  orders_ahead    integer,
  orders_expected integer,
  orders_low      integer,
  orders_high     integer,
  -- [{ key, dish, ahead, expected, low, high }]
  dishes          jsonb not null default '[]'::jsonb check (jsonb_typeof(dishes) = 'array'),
  holiday         text,
  holiday_known   boolean not null default false,
  actual_orders   integer,
  -- { <dish key>: units }
  actual_dishes   jsonb check (actual_dishes is null or jsonb_typeof(actual_dishes) = 'object'),
  actual_at       timestamptz,
  constraint forecast_snapshots_event_key unique (event_id)
);
create index if not exists forecast_snapshots_truck on public.forecast_snapshots (truck_id, as_of);
create index if not exists forecast_snapshots_awaiting on public.forecast_snapshots (as_of) where actual_at is null;

alter table public.forecast_snapshots enable row level security;
revoke all on public.forecast_snapshots from public, anon, authenticated;

create or replace view public.forecast_accuracy with (security_invoker = true) as
with s as (
  select truck_id, coalesce(market_kind, 'one_off') as market_kind, orders_expected, orders_low, orders_high, actual_orders, dishes, actual_dishes
  from public.forecast_snapshots
  where status = 'ok' and actual_at is not null and orders_expected is not null and actual_orders is not null
), d as (
  select s.truck_id, s.market_kind, (x->>'expected')::numeric as expected, (x->>'low')::numeric as low, (x->>'high')::numeric as high,
    coalesce((s.actual_dishes->>(x->>'key'))::numeric, 0) as actual
  from s cross join lateral jsonb_array_elements(s.dishes) as x
), t as (
  select truck_id, coalesce(market_kind, 'all') as market_kind, count(*)::int as markets,
    round(avg(abs(orders_expected - actual_orders)), 1) as orders_mae,
    round(avg(orders_expected - actual_orders), 1) as orders_bias,
    round(avg(case when actual_orders between orders_low and orders_high then 1 else 0 end), 2) as orders_coverage,
    round(avg(orders_high - orders_low), 1) as orders_width
  from s group by grouping sets ((truck_id, market_kind), (truck_id))
), u as (
  select truck_id, coalesce(market_kind, 'all') as market_kind, count(*)::int as dish_forecasts,
    round(avg(abs(expected - actual)), 2) as dish_mae,
    round(avg(expected - actual), 2) as dish_bias,
    round(avg(case when actual between low and high then 1 else 0 end), 2) as dish_coverage,
    round(avg(high - low), 2) as dish_width
  from d group by grouping sets ((truck_id, market_kind), (truck_id))
)
select t.truck_id, t.market_kind, t.markets, t.orders_mae, t.orders_bias, t.orders_coverage, t.orders_width,
  u.dish_forecasts, u.dish_mae, u.dish_bias, u.dish_coverage, u.dish_width
from t left join u using (truck_id, market_kind);

revoke all on public.forecast_accuracy from public, anon, authenticated;

-- Self-check.
do $$
begin
  if (select relrowsecurity from pg_class where oid = 'public.forecast_snapshots'::regclass) is not true then
    raise exception 'forecast-ui-1: RLS is not on for forecast_snapshots';
  end if;
  if has_table_privilege('anon', 'public.forecast_snapshots', 'select') or has_table_privilege('authenticated', 'public.forecast_snapshots', 'select')
     or has_table_privilege('anon', 'public.forecast_accuracy', 'select') or has_table_privilege('authenticated', 'public.forecast_accuracy', 'select') then
    raise exception 'forecast-ui-1: anon / authenticated can read the snapshots';
  end if;
end $$;
