-- 20261155_demo_v3_1.sql — demo-v3-1 (14 December 2026, docs/demo-v3-1-report.md): the demo rebuilt to Dominic's approved mockups.
--
-- Three additions, all on the demo's own tables:
--   • demo_sessions.device — 'phone' or 'laptop': how the visitor first opened the walkthrough (the side-by-side layout or the phone
--     flow), written once by /api/demo/walkthrough's open. NULL for every existing demo and for a demo never opened.
--   • demo_sessions.companion_order_key / companion_after_key — the walkthrough's one extra order ("Sam"), made about 4 seconds after
--     the visitor's own order shows: its order key, and the key of the visitor's order it follows. They mark that order so the counts
--     and Admin › Demos can tell it apart (it is never counted as order_placed, cooking_started or ready_pressed) and make it once per
--     run (the same visitor order never gets a second one). Text, like every order key the demo stores; NULL until there is one.
--   • demo_events.event gains 'email_given' — "Email me the link" at the end of the demo (the email moved there from before the
--     upload). Admin › Demos counts it in an "Emails given" tile.
--
-- Additive only: three new nullable columns and a widened CHECK. No existing row is updated or deleted; no core table is touched.
begin;

alter table public.demo_sessions
  add column if not exists device text;
alter table public.demo_sessions drop constraint if exists demo_sessions_device_check;
alter table public.demo_sessions add constraint demo_sessions_device_check
  check (device is null or device in ('phone', 'laptop'));

alter table public.demo_sessions
  add column if not exists companion_order_key text,
  add column if not exists companion_after_key text;

alter table public.demo_events drop constraint if exists demo_events_event_check;
alter table public.demo_events add constraint demo_events_event_check
  check (event in ('build_started', 'build_ok', 'build_failed', 'sample_used', 'menu_viewed',
                   'order_placed', 'cooking_started', 'ready_pressed', 'signup_started', 'signup_done',
                   'followup_sent', 'question_sent', 'email_given'));

commit;
