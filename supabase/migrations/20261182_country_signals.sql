-- 20261182_country_signals.sql — country-detection (23 December 2026, docs/country-detection-report.md §7): WHAT WAS SEEN, for diagnosis.
--
-- One new table, public.country_signals: one row per landing demo build (kind 'demo_build', app/api/demo) and per signup (kind 'signup',
-- app/api/setup create_truck), written by lib/country-signals.ts. COUNTRY CODES ONLY — never an IP address. Separate fields for
--   detected:  ip_country (x-vercel-ip-country), device_timezone + timezone_country (the zone's one switched-on country), accept_language
--              (the header's first entry);
--   selected:  page_country (the page / demo the visitor came from), chosen_country (the hg_country cookie — an explicit choice),
--              guessed_country + changed_country (signup only: the pre-filled country, and whether the visitor changed it);
--   business:  country_used (the country the demo was built in / the truck was created in).
-- Retention: truck_id → trucks ON DELETE CASCADE, so a demo's row goes with the demo (the hourly sweep deletes the truck); a signup's row is
-- deleted by the same sweep after 12 months (lib/country-signals.ts purgeOldSignupSignals). demo_id (signup from a demo: the claimed demo) is
-- plain text — the demo may be swept first; Admin › Demos uses it to show the signup's row next to that demo.
-- SERVICE ROLE ONLY: RLS on, no policies (the country_settings rule) — no browser reads or writes it.
--
-- Additive only: a new table and its indexes. No existing row or table is touched.
begin;

create table if not exists public.country_signals (
  id               bigserial primary key,
  kind             text not null check (kind in ('demo_build', 'signup')),
  truck_id         text not null references public.trucks(id) on delete cascade,
  demo_id          text,
  created_at       timestamptz not null default now(),
  page_country     text check (page_country ~ '^[A-Z]{2}$'),
  ip_country       text check (ip_country ~ '^[A-Z]{2}$'),
  chosen_country   text check (chosen_country ~ '^[A-Z]{2}$'),
  device_timezone  text check (char_length(device_timezone) between 1 and 64),
  timezone_country text check (timezone_country ~ '^[A-Z]{2}$'),
  accept_language  text check (char_length(accept_language) between 1 and 35),
  guessed_country  text check (guessed_country ~ '^[A-Z]{2}$'),
  country_used     text check (country_used ~ '^[A-Z]{2}$'),
  changed_country  boolean,
  check (kind = 'signup' or (guessed_country is null and changed_country is null))
);

create index if not exists country_signals_truck_id_idx on public.country_signals (truck_id);
create index if not exists country_signals_demo_id_idx on public.country_signals (demo_id) where demo_id is not null;
create index if not exists country_signals_signup_created_idx on public.country_signals (created_at) where kind = 'signup';

alter table public.country_signals enable row level security;

comment on table public.country_signals is
  'country-detection (23 Dec 2026): country signals seen at each demo build and signup — country codes only, never IP addresses. Demo rows cascade with the truck; signup rows purged after 12 months by the demo sweep.';

commit;
