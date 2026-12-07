-- 20261154_demo_kitchen_4.sql — demo-kitchen-4 (7 December 2026, docs/demo-kitchen-4-report.md): "Questions?" in the demo.
--
-- A visitor's question from the demo goes through the contact form's own backend (lib/contact-server.ts) into
-- contact_messages, so it reaches the support inbox (Brevo, Reply-To the visitor) and the Admin inbox exactly as a contact-form
-- message does. Two additions:
--   • contact_messages.demo — the demo's context, so Dominic knows what the visitor was looking at: the demo id and slug, its
--     truck name, country, the visitor's language, the number of menu items, when it was built, and whether it had already
--     expired. NULL for every contact-form message (all existing rows stay NULL). No email or token is ever put in it.
--   • demo_events.event gains 'question_sent' (the funnel count Admin › Demos shows). A signed-in admin's question is not counted
--     (lib/demo-events recordDemoEvent byAdmin).
--
-- Additive only: one new nullable column and a widened CHECK. No existing row is updated or deleted.
begin;

alter table public.contact_messages
  add column if not exists demo jsonb;
alter table public.contact_messages drop constraint if exists contact_messages_demo_check;
alter table public.contact_messages add constraint contact_messages_demo_check
  check (demo is null or jsonb_typeof(demo) = 'object');

alter table public.demo_events drop constraint if exists demo_events_event_check;
alter table public.demo_events add constraint demo_events_event_check
  check (event in ('build_started', 'build_ok', 'build_failed', 'sample_used', 'menu_viewed',
                   'order_placed', 'cooking_started', 'ready_pressed', 'signup_started', 'signup_done',
                   'followup_sent', 'question_sent'));

commit;
