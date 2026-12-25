-- 20261189_accounting_1.sql — accounting-1 (25 December 2026, docs/accounting-1-report.md): THE DAILY SUMMARY, ITS DOCUMENTS AND THE
-- XERO / QUICKBOOKS CONNECTION.
-- ADDITIVE ONLY: four new tables (service role only, RLS on, nothing for anon or authenticated) and three new service-role functions.
-- No existing table, column, function or row is changed.
--   accounting_days             one frozen daily summary per truck per trading day (and book): what the files and the posting send. A
--                               closed day is never changed — a later refund, cancellation or edit goes in an adjustment on its own day.
--   accounting_documents        one row per reference (HG-YYYYMMDD-SALES / HG-YYYYMMDD-ADJ, -2… for a second van with its own books):
--                               status pending / sent / failed / draft, the remote id, retries.
--   accounting_order_snapshots  each order as last accounted (its lines and payment split), to find what changed since.
--   accounting_connections      one Xero or QuickBooks connection per truck: the tokens (AES-256-GCM, never readable by a browser),
--                               the mapping, drafts, the paused state.
-- Ends with a SELF-CHECK (always rolled back).
begin;

create table if not exists public.accounting_days (
  truck_id     text not null references public.trucks(id) on delete cascade,
  book         text not null default '' check (length(book) <= 64),
  trading_day  date not null,
  summary      jsonb not null check (jsonb_typeof(summary) = 'object'),
  closed_at    timestamptz not null default now(),
  primary key (truck_id, book, trading_day)
);
comment on table public.accounting_days is 'accounting-1: the frozen daily summary (lib/accounting/model.ts DaySummary) per truck, book and trading day (04:00 cut-off on the truck''s clock). Never updated once written.';

create table if not exists public.accounting_documents (
  id                  uuid primary key default gen_random_uuid(),
  truck_id            text not null,
  book                text not null default '',
  trading_day         date not null,
  kind                text not null check (kind in ('sales', 'adjustment')),
  reference           text not null check (reference ~ '^HG-[0-9]{8}-(SALES|ADJ)(-[0-9]{1,2})?$'),
  credit              boolean not null default false,
  total_minor         bigint not null check (total_minor >= 0),
  currency            text not null check (currency ~ '^[A-Z]{3}$'),
  status              text not null default 'pending' check (status in ('pending', 'sent', 'failed', 'draft')),
  provider            text check (provider is null or provider in ('xero', 'quickbooks')),
  remote_id           text check (remote_id is null or length(remote_id) <= 200),
  remote_payment_ids  jsonb not null default '[]'::jsonb check (jsonb_typeof(remote_payment_ids) = 'array'),
  payments_status     text not null default 'none' check (payments_status in ('none', 'waiting', 'sent')),
  attempts            integer not null default 0 check (attempts between 0 and 10000),
  next_attempt_at     timestamptz,
  first_failed_at     timestamptz,
  last_error          text check (last_error is null or length(last_error) <= 500),
  failure_emailed_at  timestamptz,
  sent_at             timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (truck_id, reference),
  unique (truck_id, book, trading_day, kind),
  foreign key (truck_id, book, trading_day) references public.accounting_days (truck_id, book, trading_day) on delete cascade
);
create index if not exists accounting_documents_due_idx on public.accounting_documents (truck_id, next_attempt_at) where status in ('pending', 'failed');
comment on table public.accounting_documents is 'accounting-1: one row per reference — HG-YYYYMMDD-SALES (the day''s invoice) or HG-YYYYMMDD-ADJ (its credit note, or extra invoice). status pending / sent / failed / draft; idempotent: the poster looks the reference up remotely before any retry.';

create table if not exists public.accounting_order_snapshots (
  order_key     uuid primary key references public.orders(order_key) on delete cascade,
  truck_id      text not null references public.trucks(id) on delete cascade,
  trading_day   date not null,
  share         jsonb not null check (jsonb_typeof(share) = 'object'),
  accounted_in  text not null check (length(accounted_in) between 1 and 40),
  updated_at    timestamptz not null default now()
);
create index if not exists accounting_order_snapshots_truck_idx on public.accounting_order_snapshots (truck_id, trading_day);
comment on table public.accounting_order_snapshots is 'accounting-1: each order as last accounted (lib/accounting/model.ts Share) — its day''s summary, or the adjustment that last changed it.';

create table if not exists public.accounting_connections (
  truck_id            text primary key references public.trucks(id) on delete cascade,
  provider            text not null check (provider in ('xero', 'quickbooks')),
  tenant_id           text not null check (length(tenant_id) between 1 and 200),
  org_name            text check (org_name is null or length(org_name) <= 200),
  region              text check (region is null or length(region) <= 8),
  access_token_enc    text,
  refresh_token_enc   text,
  access_expires_at   timestamptz,
  refresh_expires_at  timestamptz,
  token_version       integer not null default 0 check (token_version >= 0),
  refresh_lock_until  timestamptz,
  scopes              text check (scopes is null or length(scopes) <= 1000),
  status              text not null default 'active' check (status in ('active', 'paused', 'revoked')),
  pause_reason        text check (pause_reason is null or pause_reason in ('revoked', 'expired', 'account_missing', 'tax_changed', 'not_mapped')),
  pause_part          text check (pause_part is null or length(pause_part) <= 40),
  mapping             jsonb not null default '{}'::jsonb check (jsonb_typeof(mapping) = 'object'),
  drafts              boolean not null default true,
  chart               jsonb,
  chart_at            timestamptz,
  start_day           date not null,
  last_sent           jsonb,
  connected_by        text,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
comment on table public.accounting_connections is 'accounting-1: one Xero or QuickBooks connection per truck. Tokens AES-256-GCM (ACCOUNTING_TOKEN_KEY), rotated atomically (token_version + refresh_lock_until). Disconnect deletes the row; documents already sent stay.';

alter table public.accounting_days enable row level security;
alter table public.accounting_documents enable row level security;
alter table public.accounting_order_snapshots enable row level security;
alter table public.accounting_connections enable row level security;
revoke all on public.accounting_days, public.accounting_documents, public.accounting_order_snapshots, public.accounting_connections from anon, authenticated;
grant select, insert, update, delete on public.accounting_days, public.accounting_documents, public.accounting_order_snapshots, public.accounting_connections to service_role;

-- 🔴 CLOSE A DAY, ATOMICALLY: the frozen summary, its documents and the snapshots of every order it accounted — all or nothing. A day
-- already closed (by another run, or a file download a moment earlier) is left exactly as it is: 'already'.
create or replace function public.accounting_close_day(p_truck_id text, p_book text, p_day date, p_summary jsonb, p_documents jsonb, p_snapshots jsonb)
returns text language plpgsql security invoker set search_path = public as $$
declare
  v_inserted integer;
  d jsonb;
  s jsonb;
begin
  if jsonb_typeof(p_summary) <> 'object' or jsonb_typeof(p_documents) <> 'array' or jsonb_typeof(p_snapshots) <> 'array' then
    raise exception 'accounting_close_day: bad arguments';
  end if;
  insert into public.accounting_days (truck_id, book, trading_day, summary) values (p_truck_id, coalesce(p_book, ''), p_day, p_summary)
    on conflict (truck_id, book, trading_day) do nothing;
  get diagnostics v_inserted = row_count;
  if v_inserted = 0 then return 'already'; end if;
  for d in select * from jsonb_array_elements(p_documents) loop
    insert into public.accounting_documents (truck_id, book, trading_day, kind, reference, credit, total_minor, currency)
      values (p_truck_id, coalesce(p_book, ''), p_day, d->>'kind', d->>'reference', coalesce((d->>'credit')::boolean, false), (d->>'total_minor')::bigint, d->>'currency');
  end loop;
  for s in select * from jsonb_array_elements(p_snapshots) loop
    insert into public.accounting_order_snapshots (order_key, truck_id, trading_day, share, accounted_in)
      values ((s->>'order_key')::uuid, p_truck_id, (s->>'trading_day')::date, s->'share', s->>'accounted_in')
      on conflict (order_key) do update set share = excluded.share, accounted_in = excluded.accounted_in, updated_at = now()
      where public.accounting_order_snapshots.truck_id = p_truck_id;
  end loop;
  return 'closed';
end
$$;

-- 🔴 ONE REFRESHER AT A TIME. Intuit refuses a second refresh with the same token (invalid_grant), and Xero rotates it: a run claims the
-- connection for 60 seconds at the token version it read, refreshes, then saves with accounting_save_tokens at the same version.
create or replace function public.accounting_claim_refresh(p_truck_id text, p_version integer, p_now timestamptz)
returns boolean language plpgsql security invoker set search_path = public as $$
begin
  update public.accounting_connections set refresh_lock_until = p_now + interval '60 seconds'
    where truck_id = p_truck_id and token_version = p_version and (refresh_lock_until is null or refresh_lock_until < p_now);
  return found;
end
$$;

create or replace function public.accounting_save_tokens(p_truck_id text, p_version integer, p_access text, p_refresh text,
  p_access_expires timestamptz, p_refresh_expires timestamptz)
returns boolean language plpgsql security invoker set search_path = public as $$
begin
  update public.accounting_connections set access_token_enc = p_access, refresh_token_enc = p_refresh, access_expires_at = p_access_expires,
      refresh_expires_at = p_refresh_expires, token_version = p_version + 1, refresh_lock_until = null, updated_at = now()
    where truck_id = p_truck_id and token_version = p_version;
  return found;
end
$$;

revoke all on function public.accounting_close_day(text, text, date, jsonb, jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.accounting_claim_refresh(text, integer, timestamptz) from public, anon, authenticated;
revoke all on function public.accounting_save_tokens(text, integer, text, text, timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.accounting_close_day(text, text, date, jsonb, jsonb, jsonb) to service_role;
grant execute on function public.accounting_claim_refresh(text, integer, timestamptz) to service_role;
grant execute on function public.accounting_save_tokens(text, integer, text, text, timestamptz, timestamptz) to service_role;

-- SELF-CHECK (always rolled back): a day closes once (a second close is 'already' and changes nothing), its documents and snapshot are
-- there, a bad reference is refused, the refresh claim is exclusive and a save at a stale version is refused.
do $check$
declare
  v_truck text;
  v_order uuid;
  r text;
begin
  select o.truck_id, o.order_key into v_truck, v_order from public.orders o where o.truck_id = 'test-truck' order by o.created_at desc limit 1;   -- the test truck only
  if v_truck is null then raise exception 'ACCOUNTING1_SELFCHECK_OK (no orders to test with)'; end if;
  r := public.accounting_close_day(v_truck, '', date '2001-01-01', '{"version":1}'::jsonb,
    '[{"kind":"sales","reference":"HG-20010101-SALES","credit":false,"total_minor":1200,"currency":"GBP"}]'::jsonb,
    jsonb_build_array(jsonb_build_object('order_key', v_order, 'trading_day', '2001-01-01', 'share', '{"grossMinor":1200}'::jsonb, 'accounted_in', 'HG-20010101-SALES')));
  if r <> 'closed' then raise exception 'self-check: first close %', r; end if;
  r := public.accounting_close_day(v_truck, '', date '2001-01-01', '{"version":2}'::jsonb, '[]'::jsonb, '[]'::jsonb);
  if r <> 'already' then raise exception 'self-check: second close %', r; end if;
  if (select summary->>'version' from public.accounting_days where truck_id = v_truck and trading_day = date '2001-01-01') <> '1' then raise exception 'self-check: day changed'; end if;
  if (select count(*) from public.accounting_documents where truck_id = v_truck and reference = 'HG-20010101-SALES' and status = 'pending') <> 1 then raise exception 'self-check: document'; end if;
  if (select accounted_in from public.accounting_order_snapshots where order_key = v_order) <> 'HG-20010101-SALES' then raise exception 'self-check: snapshot'; end if;
  begin
    insert into public.accounting_documents (truck_id, trading_day, kind, reference, total_minor, currency) values (v_truck, date '2001-01-01', 'adjustment', 'HG-2001-XX', 1, 'GBP');
    raise exception 'self-check: bad reference accepted';
  exception when check_violation then null;
  end;
  insert into public.accounting_connections (truck_id, provider, tenant_id, start_day) values (v_truck, 'xero', 'tenant-selfcheck', date '2001-01-01');
  if not public.accounting_claim_refresh(v_truck, 0, now()) then raise exception 'self-check: claim'; end if;
  if public.accounting_claim_refresh(v_truck, 0, now()) then raise exception 'self-check: second claim'; end if;
  if not public.accounting_save_tokens(v_truck, 0, 'a', 'b', now(), now()) then raise exception 'self-check: save'; end if;
  if public.accounting_save_tokens(v_truck, 0, 'c', 'd', now(), now()) then raise exception 'self-check: stale save'; end if;
  raise exception 'ACCOUNTING1_SELFCHECK_OK';
exception when others then
  if sqlerrm like 'ACCOUNTING1_SELFCHECK_OK%' then raise notice 'accounting-1 self-check passed (rolled back): %', sqlerrm;
  else raise; end if;
end
$check$;

commit;
notify pgrst, 'reload schema';
