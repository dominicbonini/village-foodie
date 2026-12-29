-- reports-one-1 (29 December 2026, docs/reports-one-1-report.md): "YOUR ACCOUNTANT USES" — one choice per truck, in Reports › Sales'
-- Accounting panel (Xero · QuickBooks · Sage · FreeAgent · Other / not sure). It puts their file first in the Download menu, and Sage or
-- FreeAgent hides the "connect" prompt in the By day card. Nothing is sent anywhere because of it.
--   • truck_accounting_prefs — one row per truck that has chosen (no row = not chosen). A table of its own rather than a column on trucks,
--     so no protected table is altered; it goes with the truck (on delete cascade).
-- RLS on, no policy, nothing granted to anon or authenticated (service role only, as accounting-1's tables). No existing row is written.
-- Ends with a SELF-CHECK (the table, RLS on, and the five-value check).
begin;

create table if not exists public.truck_accounting_prefs (
  truck_id             text primary key references public.trucks(id) on delete cascade,
  accountant_software  text check (accountant_software is null or accountant_software in ('xero', 'quickbooks', 'sage', 'freeagent', 'other')),
  updated_at           timestamptz not null default now()
);
comment on table public.truck_accounting_prefs is 'reports-one-1: per truck, the software their accountant uses (Reports › Sales › Accounting panel) — orders the Download menu; no row = not chosen.';

alter table public.truck_accounting_prefs enable row level security;
revoke all on public.truck_accounting_prefs from anon, authenticated;
grant select, insert, update, delete on public.truck_accounting_prefs to service_role;

do $$ begin
  if not exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace where n.nspname = 'public' and c.relname = 'truck_accounting_prefs' and c.relrowsecurity) then
    raise exception 'reports-one-1 self-check: truck_accounting_prefs missing or RLS off';
  end if;
  if coalesce(position('freeagent' in (select pg_get_constraintdef(oid) from pg_constraint where conrelid = 'public.truck_accounting_prefs'::regclass and contype = 'c' limit 1)), 0) = 0 then
    raise exception 'reports-one-1 self-check: the accountant_software check is missing';
  end if;
end $$;

commit;
