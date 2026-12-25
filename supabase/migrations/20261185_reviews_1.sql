-- 20261185_reviews_1.sql — ASK FOR GOOGLE REVIEWS, THE TRUCK'S SETTINGS (reviews-1, 25 December 2026; docs/reviews-1-report.md).
--
-- WHAT IT DOES
--   public.truck_review_settings gains:
--     • review_request_timing — when the email goes: '1h', '2h' (default), '4h' after the order is collected or delivered, or
--       'next_morning' (08:30 on the truck's clock the next day). review_request_delay_minutes stays (unused from now on).
--     • google_place_id, google_place_name, google_place_address — the business the truck confirmed with "Find my business" (Google
--       Places); the review link is then built from the place ID. All null when the truck pasted a link instead.
--   public.review_requests.completion_signal: 'collected' | 'delivered' (the closed-market rule 'event_closed' is gone). The table is
--   empty live (checked 25 Dec 2026), so no row can break the new check.
--   Nothing else changes: platform_switches is NOT touched (the global switch stays off); RLS and grants unchanged (service role only).
--
-- VERIFY (read-only, after running):
--   select column_name, data_type, column_default, is_nullable from information_schema.columns
--     where table_schema = 'public' and table_name = 'truck_review_settings' order by ordinal_position;
--   select pg_get_constraintdef(oid) from pg_constraint where conname = 'review_requests_completion_signal_check';
--   select review_requests_enabled from public.platform_switches;              -- false (unchanged)
-- UNDO: docs/reviews-1-report.md "Undo (only if Dominic asks)".

begin;

alter table public.truck_review_settings
  add column if not exists review_request_timing text not null default '2h',
  add column if not exists google_place_id       text,
  add column if not exists google_place_name     text,
  add column if not exists google_place_address  text;

alter table public.truck_review_settings drop constraint if exists truck_review_settings_review_request_timing_check;
alter table public.truck_review_settings add constraint truck_review_settings_review_request_timing_check
  check (review_request_timing in ('1h', '2h', '4h', 'next_morning'));
alter table public.truck_review_settings drop constraint if exists truck_review_settings_google_place_id_check;
alter table public.truck_review_settings add constraint truck_review_settings_google_place_id_check
  check (google_place_id is null or google_place_id ~ '^[A-Za-z0-9_-]{10,300}$');
alter table public.truck_review_settings drop constraint if exists truck_review_settings_google_place_text_check;
alter table public.truck_review_settings add constraint truck_review_settings_google_place_text_check
  check ((google_place_name is null or length(google_place_name) <= 200) and (google_place_address is null or length(google_place_address) <= 300));

alter table public.review_requests drop constraint if exists review_requests_completion_signal_check;
alter table public.review_requests add constraint review_requests_completion_signal_check
  check (completion_signal in ('collected', 'delivered'));

comment on column public.truck_review_settings.review_request_timing is
  'reviews-1: when the review email goes after the order is collected or delivered: 1h, 2h (default), 4h, or next_morning (08:30 truck time). Never 21:00–08:00 truck time.';
comment on column public.truck_review_settings.review_request_delay_minutes is
  'reviews-weather-1: superseded by review_request_timing (reviews-1, 25 Dec 2026); not read.';
comment on column public.truck_review_settings.google_place_id is
  'reviews-1: the Google place the truck confirmed with Find my business; google_review_url is built from it. Null when the link was pasted.';

commit;

notify pgrst, 'reload schema';
