-- supabase/migrations/20261180_regular_pitches.sql — repeat-events (22 December 2026, docs/repeat-events-build-report.md).
-- "Regular pitches" (repeating events) — ~/Downloads/repeat-events-spec.md, review + defaults docs/repeat-events-report.md §3 (approved).
--
-- ✅ CLASSIFICATION: ONE NEW TABLE + FOUR NEW NULLABLE/DEFAULTED COLUMNS ON truck_events + ONE PARTIAL UNIQUE INDEX. No existing row
-- changes value: every existing event gets regular_pitch_id NULL, changed_for_date false, website_time NULL — the self-check proves the
-- hash of every existing event's other columns is unchanged.
--
--   • public.regular_pitches — the pitch: van, place, times, the rule, end date or none, skipped dates, and the defaults each new date
--     starts with. It only supplies defaults for FUTURE dates; once made, each date is an ordinary truck_events row (spec principle 2).
--     RLS on, service role only (the Manage API reads it); it goes with its truck (cascade), as every per-truck table does.
--   • truck_events.regular_pitch_id     — the date's pitch (SET NULL if a pitch row is ever removed: the date stays an ordinary event).
--   • truck_events.changed_for_date     — "Changed for this date": future-date changes leave it alone.
--   • truck_events.website_time         — the scraper's flag: the truck's website shows this place and date at another time
--                                         ('17:00–20:00'); shown on the event card until the operator changes the times or dismisses it.
--   • truck_events_pitch_date_key       — a date can never be made twice for one pitch; a CANCELLED date does not hold the key, so
--                                         "Add this date back" makes a fresh one.
-- ⚠️ truck_events is publicly readable (policy "Public read truck_events", status <> 'cancelled'): the new columns hold an id, a flag and
-- a time range — nothing private. regular_pitches itself is not readable by anon or authenticated.

set lock_timeout = '3s';

begin;

create temp table regular_pitches_before on commit drop as
select count(*) as n,
       md5(string_agg(md5((to_jsonb(e) - 'regular_pitch_id' - 'changed_for_date' - 'website_time')::text), '' order by e.id)) as h
  from public.truck_events e;

create table if not exists public.regular_pitches (
  id               uuid primary key default gen_random_uuid(),
  truck_id         text not null references public.trucks(id) on delete cascade,
  van_id           uuid references public.truck_vans(id) on delete set null,
  truck_place_id   uuid references public.truck_places(id) on delete set null,
  venue_name       text not null check (length(btrim(venue_name)) between 1 and 200),
  town             text,
  postcode         text,
  address          text,
  region           text,
  suburb           text,
  latitude         numeric,
  longitude        numeric,
  start_time       time not null,
  end_time         time not null,
  first_date       date not null,
  -- 'weekly': every `interval_weeks` weeks on `days` (ISO weekdays, 1 = Monday … 7 = Sunday), weeks counted from first_date's week.
  -- 'monthly': the `monthly_nth` (1–4, or -1 = last) `monthly_weekday` (ISO) of every month.
  repeat_kind      text not null check (repeat_kind in ('weekly', 'monthly')),
  interval_weeks   integer not null default 1 check (interval_weeks between 1 and 4),
  days             integer[] not null default '{}' check (days <@ array[1,2,3,4,5,6,7]),
  monthly_nth      integer check (monthly_nth is null or monthly_nth in (1, 2, 3, 4, -1)),
  monthly_weekday  integer check (monthly_weekday is null or monthly_weekday between 1 and 7),
  end_date         date,                                   -- null = "No end date" (topped up 12 weeks ahead)
  skip_dates       date[] not null default '{}',
  generated_until  date,                                   -- dates have been made up to and including this day
  -- The defaults every new date starts with (spec: event type, deals, collection time spacing, delivery, notes for customers).
  event_type_id    uuid references public.event_types(id) on delete set null,
  deal_bundle_ids  uuid[],                                 -- the deals switched on; null = each deal's own "apply to new events"
  collection_interval_mins integer check (collection_interval_mins is null or collection_interval_mins in (5, 10, 15, 20, 30, 45, 60)),
  delivery_off     boolean not null default false,
  notes            text,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  constraint regular_pitches_rule_shape check (
    (repeat_kind = 'weekly' and cardinality(days) between 1 and 7 and monthly_nth is null and monthly_weekday is null)
    or (repeat_kind = 'monthly' and interval_weeks = 1 and monthly_nth is not null and monthly_weekday is not null)),
  constraint regular_pitches_end_after_start check (end_date is null or end_date >= first_date)
);
create index if not exists regular_pitches_truck_idx on public.regular_pitches (truck_id);
create index if not exists regular_pitches_topup_idx on public.regular_pitches (generated_until) where end_date is null;
alter table public.regular_pitches enable row level security;
revoke all on public.regular_pitches from anon, authenticated;

alter table public.truck_events add column if not exists regular_pitch_id uuid references public.regular_pitches(id) on delete set null;
alter table public.truck_events add column if not exists changed_for_date boolean not null default false;
alter table public.truck_events add column if not exists website_time text check (website_time is null or length(website_time) <= 20);
create unique index if not exists truck_events_pitch_date_key on public.truck_events (regular_pitch_id, event_date)
  where regular_pitch_id is not null and status <> 'cancelled';

do $$
declare b record; n bigint; h text;
begin
  select * into b from regular_pitches_before;
  select count(*), md5(string_agg(md5((to_jsonb(e) - 'regular_pitch_id' - 'changed_for_date' - 'website_time')::text), '' order by e.id))
    into n, h from public.truck_events e;
  if n <> b.n or h is distinct from b.h then raise exception 'regular pitches: existing events changed (% → %)', b.n, n; end if;
  if exists (select 1 from public.truck_events where regular_pitch_id is not null or changed_for_date or website_time is not null) then
    raise exception 'regular pitches: new columns not empty on existing events';
  end if;
  if (select relrowsecurity from pg_class where oid = 'public.regular_pitches'::regclass) is not true then
    raise exception 'regular pitches: RLS is off';
  end if;
end $$;

commit;
