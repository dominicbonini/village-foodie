-- 20261193_demo_link_emails.sql — demo-emails-dedupe-1 (27 December 2026, docs/demo-emails-dedupe-1-report.md)
--
-- ONE DEMO-LINK EMAIL PER (DEMO, ADDRESS), held by the database: the primary key (truck_id, email) means that of two captures at once
-- exactly one INSERT succeeds (lib/demo-email-once.ts claimDemoLinkEmail); every later capture of the same address for the same demo
-- gets 23505 and sends nothing. A different address is its own row.
--
-- Until this is run, the code falls back to a compare-and-set on demo_sessions (safe for two requests at once; its one gap is
-- A → B → A). Running it changes no existing row. Addresses are stored lowercase and go with the demo (ON DELETE CASCADE): the same
-- retention as demo_sessions.visitor_email.
--
-- ⚠️ NOT RUN in demo-emails-dedupe-1 (its brief: no writes to the live database). Run with scripts/db-migrate.cjs once Dominic agrees.

create table if not exists public.demo_link_emails (
  truck_id  text        not null references public.trucks(id) on delete cascade,
  email     text        not null check (email = lower(email) and length(email) <= 320),
  sent_at   timestamptz not null default now(),
  primary key (truck_id, email)
);

comment on table public.demo_link_emails is
  'demo-emails-dedupe-1: one row per demo-link email sent (demo, lowercase address). The primary key is the once-only claim.';

alter table public.demo_link_emails enable row level security;
revoke all on public.demo_link_emails from anon, authenticated, public;
