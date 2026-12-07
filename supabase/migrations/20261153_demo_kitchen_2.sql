-- 20261153_demo_kitchen_2.sql — demo-kitchen-2 (7 December 2026, docs/demo-kitchen-2-report.md): the founder's one
-- follow-up email to landing-demo visitors who gave an email.
--
--   • demo_sessions.followup_sent_at — when the hourly demo sweep (app/api/cron/demo-cleanup → lib/demo-followup.ts) sent
--     it. Set BEFORE the send, by a conditional update (`followup_sent_at is null`), so it can never send twice; NULL until
--     then. Deleted with the demo (the row cascades from trucks), like the visitor's email itself.
--   • demo_events.event gains 'followup_sent' (the funnel count Admin › Demos shows).
--   • demo_cleanup_log.followups_sent — how many each run sent (0 when none), beside expired/orphans/files.
--
-- Additive only: two new nullable/defaulted columns and a widened CHECK. No existing row is updated or deleted.
begin;

alter table public.demo_sessions
  add column if not exists followup_sent_at timestamptz;

alter table public.demo_events drop constraint if exists demo_events_event_check;
alter table public.demo_events add constraint demo_events_event_check
  check (event in ('build_started', 'build_ok', 'build_failed', 'sample_used', 'menu_viewed',
                   'order_placed', 'cooking_started', 'ready_pressed', 'signup_started', 'signup_done',
                   'followup_sent'));

alter table public.demo_cleanup_log
  add column if not exists followups_sent integer not null default 0;

commit;
