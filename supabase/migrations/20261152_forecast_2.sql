-- supabase/migrations/20261152_forecast_2.sql — forecast-2 (30 November 2026, docs/forecast-2-report.md; Dominic accepted MET Norway's
-- Terms of Service himself, 29 Nov). DATABASE ONLY, LIVE ONCE APPLIED (the database is shared): no ordering, stock or screen changes.
--
-- PART A — WEATHER FOR EVERY MARKET, FROM MET NORWAY, INSIDE THE DATABASE (pg_cron + pg_net):
--   • public.event_weather (reviews-weather-1, 0 rows) is EXTENDED, not duplicated: a row per reading — kind ('day_before' /
--     'market_day') and run_slot ('evening' 18:00 UTC / 'morning' 06:00 UTC / 'midpoint' / 'manual'), one per market, kind and slot
--     (unique). For the market's hours: temperature min / max / mean, precipitation total (mm) and its chance when MET gives one (the
--     compact product doesn't: NULL), wind max (m/s and km/h), cloud cover mean, MET's symbol code at the middle hour; provider
--     'met_norway' is the source; `hours` holds MET's raw hourly entries for the market's hours.
--   • public.forecast_weather_request(kind, slot, …) picks the markets (confirmed / open, active non-demo trucks, the truck's own zone),
--     writes 'no_location' rows for markets without coordinates (counted, never fetched) and 'pending' rows for the rest, and sends ONE
--     pg_net GET per place (4 decimals) — so never more than one request per market per run — with an identifying User-Agent; a
--     market whose own earlier reading hasn't expired (Expires) is copied instead of fetched; If-Modified-Since is sent when the
--     earlier readings allow a 304 to be used. At most 200 requests a day (UTC) and 50 a run.
--   • public.forecast_weather_collect() — pg_net is asynchronous: every 5 minutes it reads net._http_response for the pending
--     readings and settles them through public.forecast_weather_apply(); a failure (HTTP error, timeout, bad JSON, no response in
--     30 minutes) marks the reading 'failed' with its reason and raises only a WARNING. Nothing here ever raises.
--   • pg_cron: forecast-weather-day-before (0 18 * * *), forecast-weather-morning (0 6 * * *), forecast-weather-midpoint
--     (*/15 * * * *), forecast-weather-collect (*/5 * * * *). cron.timezone is GMT.
--   ⚠️ The old OpenWeather code (lib/weather/store.ts, switched off by platform_switches.weather_enabled = false) upserts
--     on event_id, which is no longer unique: it must not be switched on as it is (docs/forecast-2-report.md).
--
-- PART B — MARKET NOTES: public.event_notes (RLS on, no policy, nothing granted to anon / authenticated: service role only).
--   The Manage actions add_event_note / update_event_note / delete_event_note / list_event_notes come with the next deploy.
set lock_timeout = '3s';
begin;

-- ══ PART A ══════════════════════════════════════════════════════════════════════════════════════════════════════════════════
alter table public.event_weather drop constraint event_weather_pkey;
alter table public.event_weather
  add column id             bigint generated always as identity,
  add column kind           text,
  add column run_slot       text,
  add column temp_mean_c    numeric(5,1),
  add column precip_mm      numeric(6,1),
  add column wind_ms_max    numeric(5,1),
  add column cloud_pct_mean numeric(5,1),
  add column symbol_code    text,
  add column request_id     bigint,
  add column requested_at   timestamptz,
  add column http_status    smallint,
  add column expires_at     timestamptz,
  add column last_modified  text,
  add column error          text;
alter table public.event_weather add constraint event_weather_pkey primary key (id);
alter table public.event_weather alter column lat type numeric(8,4), alter column lng type numeric(8,4);
alter table public.event_weather drop constraint event_weather_status_check;
alter table public.event_weather add constraint event_weather_status_check
  check (status in ('ok', 'stale', 'unavailable', 'no_location', 'too_far', 'pending', 'failed'));
alter table public.event_weather add constraint event_weather_kind_check check (kind is null or kind in ('day_before', 'market_day'));
alter table public.event_weather add constraint event_weather_run_slot_check
  check (run_slot is null or run_slot in ('evening', 'morning', 'midpoint', 'manual'));
alter table public.event_weather add constraint event_weather_met_reading_check
  check (provider is distinct from 'met_norway' or (kind is not null and run_slot is not null));
create unique index event_weather_event_kind_slot on public.event_weather (event_id, kind, run_slot);
create index event_weather_pending on public.event_weather (request_id) where status = 'pending';
comment on table public.event_weather is
  'reviews-weather-1, extended by forecast-2: one row per weather reading of a market (kind + run_slot); MET Norway (provider met_norway). Service role only.';

-- A zone name Postgres knows (an unknown one would make `at time zone` raise).
create or replace function public.forecast_valid_tz(p_tz text) returns boolean
language plpgsql stable set search_path = '' as $fn$
begin
  if p_tz is null or btrim(p_tz) = '' then return false; end if;
  perform now() at time zone p_tz;
  return true;
exception when others then return false;
end $fn$;

-- Copy a reading's numbers onto another reading of the same market, place and hours (Expires not reached, or HTTP 304).
create or replace function public.forecast_weather_copy(p_target bigint, p_source bigint, p_note text) returns void
language plpgsql security definer set search_path = '' as $fn$
begin
  update public.event_weather t set
    status = 'ok', resolution = s.resolution, temp_min_c = s.temp_min_c, temp_max_c = s.temp_max_c, temp_mean_c = s.temp_mean_c,
    precip_mm = s.precip_mm, precip_chance_max = s.precip_chance_max, wind_ms_max = s.wind_ms_max, wind_kph_max = s.wind_kph_max,
    cloud_pct_mean = s.cloud_pct_mean, symbol_code = s.symbol_code, hours = s.hours, fetched_at = s.fetched_at,
    expires_at = s.expires_at, last_modified = s.last_modified, http_status = s.http_status, error = p_note, updated_at = now()
  from public.event_weather s
  where t.id = p_target and s.id = p_source;
end $fn$;

-- The latest OK MET reading of the same market, at the same place and hours, other than this one.
create or replace function public.forecast_weather_earlier(p_id bigint) returns bigint
language sql stable security definer set search_path = '' as $fn$
  select p.id from public.event_weather c
  join public.event_weather p on p.event_id = c.event_id and p.id <> c.id and p.provider = 'met_norway' and p.status = 'ok'
   and p.lat = c.lat and p.lng = c.lng and p.window_start = c.window_start and p.window_end = c.window_end
  where c.id = p_id
  order by p.fetched_at desc nulls last, p.id desc
  limit 1
$fn$;

create or replace function public.forecast_weather_request(
  p_kind text, p_slot text, p_event_id uuid default null, p_truck_id text default null, p_max_requests integer default 50)
returns jsonb language plpgsql security definer set search_path = '' as $fn$
declare
  v_now      timestamptz := now();
  v_ua       constant text := 'HatchGrab/1.0 https://hatchgrab.com hello@hatchgrab.com';
  v_url      constant text := 'https://api.met.no/weatherapi/locationforecast/2.0/compact';
  v_day_cap  constant integer := 200;
  v_left     integer;
  v_ids      bigint[];
  v_todo     bigint[];
  v_ims      text;
  v_req      bigint;
  v_src      bigint;
  g          record;
  i          bigint;
  c_markets  integer := 0; c_written integer := 0; c_no_loc integer := 0;
  c_requests integer := 0; c_reused integer := 0; c_capped integer := 0;
begin
  if p_kind is null or p_kind not in ('day_before', 'market_day') or p_slot is null or p_slot not in ('evening', 'morning', 'midpoint', 'manual')
     or (p_slot = 'manual' and p_event_id is null) then
    raise warning 'forecast_weather_request: bad arguments (kind %, slot %)', p_kind, p_slot;
    return jsonb_build_object('error', 'bad arguments');
  end if;
  begin
    select v_day_cap - count(distinct w.request_id) into v_left from public.event_weather w
     where w.provider = 'met_norway' and w.request_id is not null and w.requested_at >= date_trunc('day', v_now, 'UTC');
    v_left := greatest(0, least(v_left, coalesce(p_max_requests, 50)));

    with t as (
      select tr.id as truck_id,
             case when public.forecast_valid_tz(tr.timezone) then tr.timezone
                  when public.forecast_valid_tz(cs.default_timezone) then cs.default_timezone
                  else 'Europe/London' end as tz
      from public.trucks tr left join public.country_settings cs on cs.country_code = tr.country
      where tr.id not like 'demo-%' and tr.is_active is not false and tr.active is not false
        and (p_truck_id is null or tr.id = p_truck_id)
        and tr.id in (select e.truck_id from public.truck_events e
                      where (p_event_id is null or e.id = p_event_id)
                        and (p_slot = 'manual' or e.event_date between (v_now at time zone 'UTC')::date - 2 and (v_now at time zone 'UTC')::date + 2))
    ), m as (
      select e.id as event_id, e.truck_id, t.tz, e.event_date,
             case when e.latitude is not null and e.longitude is not null then e.latitude
                  when v.latitude is not null and v.longitude is not null then v.latitude
                  when pv.latitude is not null and pv.longitude is not null then pv.latitude end as lat,
             case when e.latitude is not null and e.longitude is not null then e.longitude
                  when v.latitude is not null and v.longitude is not null then v.longitude
                  when pv.latitude is not null and pv.longitude is not null then pv.longitude end as lng,
             ((e.event_date + coalesce(e.start_time, time '10:00')) at time zone t.tz) as ws,
             ((e.event_date + coalesce(e.end_time, time '16:00')) at time zone t.tz) as we0
      from public.truck_events e
      join t on t.truck_id = e.truck_id
      left join public.venues v on v.id = e.venue_id
      left join public.truck_places tp on tp.id = e.truck_place_id
      left join public.venues pv on pv.id = tp.venue_id
      where (p_event_id is null or e.id = p_event_id)
        and (p_slot = 'manual' or (e.status in ('confirmed', 'open')
             and e.event_date between (v_now at time zone 'UTC')::date - 2 and (v_now at time zone 'UTC')::date + 2))
    ), w as (
      select m.*, case when m.we0 <= m.ws then m.we0 + interval '1 day' else m.we0 end as we,
             case when m.lat between -90 and 90 and m.lng between -180 and 180 then round(m.lat::numeric, 4) end as lat4,
             case when m.lat between -90 and 90 and m.lng between -180 and 180 then round(m.lng::numeric, 4) end as lng4
      from m
    ), pick as (
      select w.* from w
      where case p_slot
              when 'evening'  then w.event_date = (v_now at time zone w.tz)::date + 1
              when 'morning'  then w.event_date = (v_now at time zone w.tz)::date and w.we > v_now
              when 'midpoint' then w.ws + (w.we - w.ws) / 2 <= v_now and w.ws + (w.we - w.ws) / 2 > v_now - interval '30 minutes'
              else true end
    ), ins as (
      insert into public.event_weather (event_id, truck_id, provider, kind, run_slot, status, lat, lng, window_start, window_end,
                                        hours, requested_at, updated_at)
      select p.event_id, p.truck_id, 'met_norway', p_kind, p_slot, case when p.lat4 is null then 'no_location' else 'pending' end,
             p.lat4, p.lng4, p.ws, p.we, '[]'::jsonb, v_now, v_now
      from pick p
      on conflict (event_id, kind, run_slot) do nothing
      returning id, status
    )
    select (select count(*) from pick), count(ins.id), count(*) filter (where ins.status = 'no_location'),
           array_agg(ins.id) filter (where ins.status = 'pending')
      into c_markets, c_written, c_no_loc, v_ids
      from ins;

    for g in
      select w.lat, w.lng, array_agg(w.id order by w.id) as ids
      from public.event_weather w where w.id = any(coalesce(v_ids, '{}'::bigint[])) group by w.lat, w.lng
    loop
      -- Expires: a market whose own earlier reading (same place, same hours) hasn't expired is copied, not fetched.
      foreach i in array g.ids loop
        v_src := public.forecast_weather_earlier(i);
        if v_src is not null and (select s.expires_at > v_now from public.event_weather s where s.id = v_src) then
          perform public.forecast_weather_copy(i, v_src, 'copied from reading ' || v_src || ' (its Expires not reached)');
          c_reused := c_reused + 1;
        end if;
      end loop;
      select array_agg(w.id order by w.id) into v_todo from public.event_weather w where w.id = any(g.ids) and w.status = 'pending';
      continue when v_todo is null;
      if v_left <= 0 then
        update public.event_weather set status = 'failed', error = 'not fetched: the request cap was reached', updated_at = v_now
         where id = any(v_todo);
        c_capped := c_capped + cardinality(v_todo);
        continue;
      end if;
      -- If-Modified-Since: only when every market here has an earlier OK reading of the same hours with one Last-Modified,
      -- so a 304 can be answered from those readings.
      select case when count(*) = cardinality(v_todo) and count(distinct s.last_modified) = 1 then min(s.last_modified) end
        into v_ims
        from unnest(v_todo) as u(id)
        join public.event_weather s on s.id = public.forecast_weather_earlier(u.id)
       where s.last_modified is not null;
      v_req := net.http_get(
        url := v_url,
        params := jsonb_build_object('lat', g.lat::text, 'lon', g.lng::text),
        headers := jsonb_build_object('User-Agent', v_ua)
                   || case when v_ims is null then '{}'::jsonb else jsonb_build_object('If-Modified-Since', v_ims) end,
        timeout_milliseconds := 20000);
      update public.event_weather set request_id = v_req, updated_at = v_now where id = any(v_todo);
      c_requests := c_requests + 1;
      v_left := v_left - 1;
    end loop;

    return jsonb_build_object('kind', p_kind, 'slot', p_slot, 'markets', c_markets, 'already_read', c_markets - c_written,
      'no_location', c_no_loc, 'requests', c_requests, 'copied', c_reused, 'capped', c_capped);
  exception when others then
    raise warning 'forecast_weather_request: nothing requested (% %)', sqlstate, left(sqlerrm, 200);
    return jsonb_build_object('error', sqlstate, 'message', left(sqlerrm, 200));
  end;
end $fn$;

-- Settle the pending readings of one pg_net request from its response. Returns how many readings it settled. Never raises.
create or replace function public.forecast_weather_apply(
  p_request_id bigint, p_status integer, p_headers jsonb, p_content text, p_error text, p_received_at timestamptz)
returns integer language plpgsql security definer set search_path = '' as $fn$
declare
  v_exp   timestamptz;
  v_lm    text;
  v_body  jsonb;
  v_ts    jsonb;
  v_src   bigint;
  v_n     integer := 0;
  v_k     integer;
  r       record;
  a       record;
begin
  select h.value into v_lm from jsonb_each_text(coalesce(p_headers, '{}'::jsonb)) h where lower(h.key) = 'last-modified' limit 1;
  begin
    select h.value::timestamptz into v_exp from jsonb_each_text(coalesce(p_headers, '{}'::jsonb)) h where lower(h.key) = 'expires' limit 1;
  exception when others then v_exp := null;
  end;

  if p_error is not null or p_status is null then
    update public.event_weather set status = 'failed', http_status = p_status, error = left(coalesce(p_error, 'no HTTP status'), 300),
           fetched_at = p_received_at, updated_at = now()
     where request_id = p_request_id and status = 'pending';
    get diagnostics v_n = row_count; return v_n;
  end if;

  if p_status = 304 then
    for r in select w.id from public.event_weather w where w.request_id = p_request_id and w.status = 'pending' loop
      v_src := public.forecast_weather_earlier(r.id);
      if v_src is null then
        update public.event_weather set status = 'failed', http_status = 304, error = 'HTTP 304 but no earlier reading to keep',
               fetched_at = p_received_at, updated_at = now() where id = r.id;
      else
        perform public.forecast_weather_copy(r.id, v_src, 'HTTP 304: reading ' || v_src || ' still stands');
        update public.event_weather set http_status = 304, fetched_at = p_received_at, expires_at = coalesce(v_exp, expires_at),
               last_modified = coalesce(v_lm, last_modified) where id = r.id;
      end if;
      v_n := v_n + 1;
    end loop;
    return v_n;
  end if;

  if p_status not in (200, 203) then
    update public.event_weather set status = 'failed', http_status = p_status, error = 'HTTP ' || p_status,
           fetched_at = p_received_at, updated_at = now()
     where request_id = p_request_id and status = 'pending';
    get diagnostics v_n = row_count; return v_n;
  end if;

  begin
    v_body := p_content::jsonb;
  exception when others then v_body := null;
  end;
  v_ts := v_body -> 'properties' -> 'timeseries';
  if v_ts is null or jsonb_typeof(v_ts) <> 'array' then
    update public.event_weather set status = 'failed', http_status = p_status, error = 'HTTP ' || p_status || ' but no timeseries in the body',
           fetched_at = p_received_at, updated_at = now()
     where request_id = p_request_id and status = 'pending';
    get diagnostics v_n = row_count; return v_n;
  end if;

  for r in select w.id, w.window_start, w.window_end from public.event_weather w where w.request_id = p_request_id and w.status = 'pending' loop
    with s as (
      select e, (e ->> 'time')::timestamptz as t from jsonb_array_elements(v_ts) e
      where (e ->> 'time')::timestamptz >= date_trunc('hour', r.window_start, 'UTC') and (e ->> 'time')::timestamptz < r.window_end
    )
    select jsonb_agg(s.e order by s.t) as slice,
           count(*) filter (where s.e -> 'data' ? 'next_1_hours') as hourly,
           min((s.e #>> '{data,instant,details,air_temperature}')::numeric) as tmin,
           max((s.e #>> '{data,instant,details,air_temperature}')::numeric) as tmax,
           avg((s.e #>> '{data,instant,details,air_temperature}')::numeric) as tmean,
           sum((s.e #>> '{data,next_1_hours,details,precipitation_amount}')::numeric) as precip,
           max((s.e #>> '{data,next_1_hours,details,probability_of_precipitation}')::numeric) as chance,
           max((s.e #>> '{data,instant,details,wind_speed}')::numeric) as wind,
           avg((s.e #>> '{data,instant,details,cloud_area_fraction}')::numeric) as cloud,
           max(s.e #>> '{data,next_1_hours,summary,symbol_code}')
             filter (where s.t = date_trunc('hour', r.window_start + (r.window_end - r.window_start) / 2, 'UTC')) as symbol
      into a from s;
    v_k := ceil(extract(epoch from (r.window_end - date_trunc('hour', r.window_start, 'UTC'))) / 3600)::integer;
    update public.event_weather set
      status = case when v_k > 0 and a.hourly = v_k then 'ok' else 'unavailable' end,
      resolution = case when v_k > 0 and a.hourly = v_k then 'hour' end,
      temp_min_c = round(a.tmin, 1), temp_max_c = round(a.tmax, 1), temp_mean_c = round(a.tmean, 1),
      precip_mm = round(a.precip, 1), precip_chance_max = round(a.chance)::smallint,
      wind_ms_max = round(a.wind, 1), wind_kph_max = round(a.wind * 3.6, 1), cloud_pct_mean = round(a.cloud, 1),
      symbol_code = a.symbol, hours = coalesce(a.slice, '[]'::jsonb),
      http_status = p_status, expires_at = v_exp, last_modified = v_lm, fetched_at = p_received_at,
      error = case when v_k > 0 and a.hourly = v_k then case when p_status = 203 then 'HTTP 203 (MET: product deprecated)' end
                   else 'only ' || coalesce(a.hourly, 0) || ' of ' || v_k || ' hours in the hourly forecast' end,
      updated_at = now()
    where id = r.id;
    v_n := v_n + 1;
  end loop;
  return v_n;
exception when others then
  raise warning 'forecast_weather_apply: request % not settled (% %)', p_request_id, sqlstate, left(sqlerrm, 200);
  begin
    update public.event_weather set status = 'failed', error = left('apply error: ' || sqlerrm, 300), updated_at = now()
     where request_id = p_request_id and status = 'pending';
  exception when others then null;
  end;
  return 0;
end $fn$;

create or replace function public.forecast_weather_collect() returns jsonb
language plpgsql security definer set search_path = '' as $fn$
declare
  r record; resp record;
  c_settled integer := 0; c_waiting integer := 0; c_lost integer := 0; v_n integer;
begin
  for r in
    select w.request_id, min(w.requested_at) as at from public.event_weather w
    where w.status = 'pending' and w.provider = 'met_norway' group by w.request_id
  loop
    begin
      if r.request_id is null then
        update public.event_weather set status = 'failed', error = 'never requested', updated_at = now()
         where status = 'pending' and provider = 'met_norway' and request_id is null and requested_at < now() - interval '10 minutes';
        continue;
      end if;
      select x.status_code, x.headers, x.content, x.timed_out, x.error_msg, x.created into resp
        from net._http_response x
       where x.created >= r.at - interval '1 minute' and x.id = r.request_id;   -- net._http_response has no index on id: bound by created
      if not found then
        if r.at < now() - interval '30 minutes' then
          update public.event_weather set status = 'failed', error = 'no response within 30 minutes', updated_at = now()
           where request_id = r.request_id and status = 'pending';
          get diagnostics v_n = row_count; c_lost := c_lost + v_n;
        else
          c_waiting := c_waiting + 1;
        end if;
        continue;
      end if;
      c_settled := c_settled + public.forecast_weather_apply(r.request_id, resp.status_code, resp.headers, resp.content,
        case when resp.timed_out then 'timed out' when resp.error_msg is not null then left(resp.error_msg, 300) end, resp.created);
    exception when others then
      raise warning 'forecast_weather_collect: request % not settled (% %)', r.request_id, sqlstate, left(sqlerrm, 200);
      begin
        update public.event_weather set status = 'failed', error = left('collect error: ' || sqlerrm, 300), updated_at = now()
         where request_id = r.request_id and status = 'pending';
      exception when others then null;
      end;
    end;
  end loop;
  return jsonb_build_object('settled', c_settled, 'waiting', c_waiting, 'no_response', c_lost);
exception when others then
  raise warning 'forecast_weather_collect: stopped (% %)', sqlstate, left(sqlerrm, 200);
  return jsonb_build_object('error', sqlstate);
end $fn$;

revoke all on function public.forecast_valid_tz(text) from public, anon, authenticated;
revoke all on function public.forecast_weather_copy(bigint, bigint, text) from public, anon, authenticated;
revoke all on function public.forecast_weather_earlier(bigint) from public, anon, authenticated;
revoke all on function public.forecast_weather_request(text, text, uuid, text, integer) from public, anon, authenticated;
revoke all on function public.forecast_weather_apply(bigint, integer, jsonb, text, text, timestamptz) from public, anon, authenticated;
revoke all on function public.forecast_weather_collect() from public, anon, authenticated;

select cron.schedule('forecast-weather-day-before', '0 18 * * *', $$select public.forecast_weather_request('day_before', 'evening')$$);
select cron.schedule('forecast-weather-morning', '0 6 * * *', $$select public.forecast_weather_request('market_day', 'morning')$$);
select cron.schedule('forecast-weather-midpoint', '*/15 * * * *', $$select public.forecast_weather_request('market_day', 'midpoint')$$);
select cron.schedule('forecast-weather-collect', '*/5 * * * *', $$select public.forecast_weather_collect()$$);

-- ══ PART B ══════════════════════════════════════════════════════════════════════════════════════════════════════════════════
create table public.event_notes (
  id              uuid primary key default gen_random_uuid(),
  truck_id        text not null references public.trucks(id) on delete cascade,
  event_id        uuid not null references public.truck_events(id) on delete cascade,
  author_user_id  uuid,
  author_role     text check (author_role is null or author_role in ('owner', 'manager', 'staff', 'admin')),
  tag             text check (tag is null or tag in ('weather', 'nearby_event', 'holiday', 'staffing', 'stock', 'equipment', 'other')),
  body            text not null check (char_length(btrim(body)) between 1 and 1000),
  language        text check (language is null or language ~ '^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$'),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  deleted_at      timestamptz
);
create index event_notes_truck_event on public.event_notes (truck_id, event_id);
alter table public.event_notes enable row level security;
revoke all on public.event_notes from public, anon, authenticated;
comment on table public.event_notes is
  'forecast-2: notes on a market (weather, a nearby event, a holiday…). Soft delete (deleted_at). Service role only; written by app/api/manage.';

commit;
notify pgrst, 'reload schema';
