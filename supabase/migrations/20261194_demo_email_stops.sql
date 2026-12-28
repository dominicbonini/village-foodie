-- 20261194_demo_email_stops.sql — demo-emails-dedupe-2 (28 December 2026, docs/demo-emails-dedupe-2-report.md)
--
-- "STOP THESE EMAILS": the addresses that asked for no more demo emails (the founder follow-up and the day-11 reminder), by the email's
-- one-click link, a mail client's one-click unsubscribe (RFC 8058), or Admin › Demos "No more demo emails". lib/demo-email-stop.ts.
--
-- 🔴 NO ADDRESS IS STORED: email_hash is the SHA-256 (hex) of the trimmed, lowercase address — enough to recognise the address when an
-- email is about to go, nothing more. The row outlives the demos on purpose (a stop must stay a stop). Changes no existing row.

create table if not exists public.demo_email_stops (
  email_hash  text        primary key check (email_hash ~ '^[0-9a-f]{64}$'),
  stopped_at  timestamptz not null default now(),
  source      text        not null check (source in ('link', 'one_click', 'admin'))
);

comment on table public.demo_email_stops is
  'demo-emails-dedupe-2: SHA-256 of each address that asked for no more demo emails (follow-up, day-11 reminder). Never the address.';

alter table public.demo_email_stops enable row level security;
revoke all on public.demo_email_stops from anon, authenticated, public;
