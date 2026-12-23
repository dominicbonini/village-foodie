-- 20261181_demo_email.sql — demo-email (23 December 2026, docs/demo-email-report.md): the upload pop-up's optional email and the day-11
-- reminder.
--
-- Two additions, both on the demo's own tables:
--   • demo_sessions.expiry_reminder_sent_at — when the one "Your demo will be deleted on …" reminder was sent (lib/demo-expiry-reminder.ts,
--     from the existing hourly demo sweep). Set BEFORE the send by a conditional update (`is null`), so it goes once per demo — the
--     same once-only pattern as followup_sent_at. NULL for every existing demo.
--   • demo_events.event gains three counts for Admin › Demos:
--       'email_building'       — an email typed in the upload pop-up while the demo was building, saved when the build returned;
--       'email_ready_screen'   — an email typed on the pop-up's "Your demo is ready" screen;
--       'expiry_reminder_sent' — the day-11 reminder sent.
--     (The existing end-of-demo "Email me the link" stays 'email_given'.)
--
-- Additive only: one new nullable column and a widened CHECK. No existing row is updated or deleted; no core table is touched.
begin;

alter table public.demo_sessions
  add column if not exists expiry_reminder_sent_at timestamptz;

alter table public.demo_events drop constraint if exists demo_events_event_check;
alter table public.demo_events add constraint demo_events_event_check
  check (event in ('build_started', 'build_ok', 'build_failed', 'sample_used', 'menu_viewed',
                   'order_placed', 'cooking_started', 'ready_pressed', 'signup_started', 'signup_done',
                   'followup_sent', 'question_sent', 'email_given',
                   'email_building', 'email_ready_screen', 'expiry_reminder_sent'));

commit;
