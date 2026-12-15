-- 20261158_emails_i18n_1_welcome_log.sql — emails-i18n-1 (15 December 2026, docs/emails-i18n-1-report.md): the operator welcome
-- email is never lost.
--
-- Admin › a truck › "+ Create operator account" (app/api/admin/create-operator/route.ts) sends the new owner a welcome email with a
-- temporary password. Until now nothing recorded whether it went: a failed send was only a server log line. Each attempt now writes
-- one row here — when, whether the provider accepted it (with its message id) or why it failed — and Admin shows the latest on the
-- truck ("Welcome email sent" / "Welcome email failed") with "Resend welcome email" and "Resend with a new temporary password".
--
--   kind    'created'             — sent by create-operator, with the temporary password it set
--           'resend'              — sent again from Admin WITHOUT any password (the password is never stored, never reset)
--           'resend_new_password' — Dominic chose "Resend with a new temporary password": a new one was set and sent
--   status  'sent' (the provider accepted it; provider_message_id is its id) | 'failed' (error says why; no address in it)
--
-- No email address, password or message text is stored: only ids, the time, the outcome and the language it was written in.
-- Server only: RLS on, no policies (the service role, used by the two admin routes, bypasses RLS; nobody else can read it).
-- Additive only: one new table. No existing row is updated or deleted.
begin;

create table if not exists public.operator_welcome_emails (
  id                   uuid primary key default gen_random_uuid(),
  operator_id          uuid not null references public.operators(id) on delete cascade,
  truck_id             text references public.trucks(id) on delete set null,
  kind                 text not null check (kind in ('created', 'resend', 'resend_new_password')),
  status               text not null check (status in ('sent', 'failed')),
  attempted_at         timestamptz not null default now(),
  provider_message_id  text check (provider_message_id is null or length(provider_message_id) <= 300),
  error                text check (error is null or length(error) <= 500),
  locale               text check (locale is null or locale ~ '^[a-z]{2,3}-[A-Z]{2}$'),
  sent_by              uuid references public.operators(id) on delete set null
);

create index if not exists operator_welcome_emails_truck_idx on public.operator_welcome_emails (truck_id, attempted_at desc);
create index if not exists operator_welcome_emails_operator_idx on public.operator_welcome_emails (operator_id, attempted_at desc);

alter table public.operator_welcome_emails enable row level security;
revoke all on public.operator_welcome_emails from anon, authenticated;

comment on table public.operator_welcome_emails is
  'emails-i18n-1: one row per operator welcome email attempt (Admin create-operator and its resends). No address, password or text.';

commit;
