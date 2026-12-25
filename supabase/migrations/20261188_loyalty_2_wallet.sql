-- 20261188_loyalty_2_wallet.sql — loyalty-2 stage 2 (25 December 2026, docs/loyalty-2-report.md): Apple Wallet and Google Wallet passes
-- for the stamp card. HatchGrab stays the only source of truth; a pass only DISPLAYS the card.
--
-- 🔴 ADDITIVE ONLY. Two new tables and one new function. No existing table, column, function or row is changed; platform_switches is
-- NOT touched (loyalty stays off everywhere). RLS on with no policies and nothing granted to anon or authenticated (service role only),
-- like every loyalty table.
--
--   • loyalty_passes — one per customer card and platform ('apple' | 'google'), created ONLY when the customer taps "Add to … Wallet"
--     on an order confirmation. `serial` is Apple's serial number / the end of Google's object id; `auth_token` is Apple's per-pass
--     web-service secret; `qr_token` is the random, revocable value in the pass's QR code (never the email, never the card key — scanned
--     nowhere yet). `locale` is the order's language (its country's locale) for the labels. `pushed_hash` is the card as the pass last
--     showed it: the 10-minute loyalty job compares it with the card now and pushes (APNs / a Google PATCH) when it differs — a stamp, a
--     redemption, an expiry, a new logo, colour or name. `updated_at` is the pass's "last modified" for Apple's web service.
--     Cascades from the card (so the 24-month idle-card rule takes the pass with it) and from the truck.
--   • loyalty_pass_devices — Apple's device registrations for a pass (device library id + push token), cascading from the pass.
--   • loyalty_card_for_pass(truck, customer_key) — the card a new pass belongs to: the existing one, or a new empty card (0 stamps) for a
--     customer who hasn't earned a stamp yet. Service role only. A new card is idle-dated from now (the 24-month rule).

begin;

create table if not exists public.loyalty_passes (
  id           uuid primary key default gen_random_uuid(),
  card_id      uuid not null references public.loyalty_cards(id) on delete cascade,
  truck_id     text not null references public.trucks(id) on delete cascade,
  platform     text not null check (platform in ('apple', 'google')),
  serial       text not null unique check (serial ~ '^[A-Za-z0-9_-]{16,64}$'),
  auth_token   text not null check (length(auth_token) between 16 and 128),
  qr_token     text not null unique check (qr_token ~ '^[A-Za-z0-9_-]{16,64}$'),
  locale       text not null default 'en-GB' check (length(locale) between 2 and 16),
  pushed_hash  text,
  pushed_at    timestamptz,
  updated_at   timestamptz not null default now(),
  created_at   timestamptz not null default now(),
  revoked_at   timestamptz,
  unique (card_id, platform)
);
create index if not exists loyalty_passes_truck_idx on public.loyalty_passes (truck_id);

create table if not exists public.loyalty_pass_devices (
  pass_id      uuid not null references public.loyalty_passes(id) on delete cascade,
  device_id    text not null check (length(device_id) between 1 and 128),
  push_token   text not null check (length(push_token) between 1 and 256),
  created_at   timestamptz not null default now(),
  primary key (pass_id, device_id)
);
create index if not exists loyalty_pass_devices_device_idx on public.loyalty_pass_devices (device_id);

alter table public.loyalty_passes enable row level security;
alter table public.loyalty_pass_devices enable row level security;
revoke all on public.loyalty_passes, public.loyalty_pass_devices from anon, authenticated;
grant select, insert, update, delete on public.loyalty_passes, public.loyalty_pass_devices to service_role;

create or replace function public.loyalty_card_for_pass(p_truck_id text, p_customer_key text)
returns uuid language plpgsql security invoker set search_path = public as $$
declare v_id uuid;
begin
  if p_customer_key is null or p_customer_key !~ '^[0-9a-f]{64}$' then raise exception 'loyalty_card_for_pass: bad customer key'; end if;
  select id into v_id from public.loyalty_cards where truck_id = p_truck_id and customer_key = p_customer_key;
  if v_id is not null then return v_id; end if;
  insert into public.loyalty_cards (truck_id, customer_key) values (p_truck_id, p_customer_key)
    on conflict (truck_id, customer_key) do nothing returning id into v_id;
  if v_id is null then select id into v_id from public.loyalty_cards where truck_id = p_truck_id and customer_key = p_customer_key; end if;
  return v_id;
end $$;
revoke all on function public.loyalty_card_for_pass(text, text) from public, anon, authenticated;
grant execute on function public.loyalty_card_for_pass(text, text) to service_role;

-- ── SELF-CHECK (ALWAYS rolled back): a card for a pass, the same card again, a pass row, a device, the cascade ───────────────────
do $selfcheck$
declare t constant text := 'test-truck'; key constant text := repeat('c', 64); c1 uuid; c2 uuid; p uuid; n integer;
begin
  begin
    c1 := public.loyalty_card_for_pass(t, key);
    c2 := public.loyalty_card_for_pass(t, key);
    if c1 is null or c1 <> c2 then raise exception 'selfcheck: card for pass % / %', c1, c2; end if;
    select count(*) into n from public.loyalty_cards where id = c1 and stamps = 0 and last_stamp_at is null;
    if n <> 1 then raise exception 'selfcheck: the new card is not empty'; end if;
    insert into public.loyalty_passes (card_id, truck_id, platform, serial, auth_token, qr_token) values (c1, t, 'apple', 'selfcheckserial000001', 'selfcheck-auth-token-0001', 'selfcheckqrtoken000001') returning id into p;
    insert into public.loyalty_pass_devices (pass_id, device_id, push_token) values (p, 'device-1', 'token-1');
    begin
      insert into public.loyalty_passes (card_id, truck_id, platform, serial, auth_token, qr_token) values (c1, t, 'apple', 'selfcheckserial000002', 'selfcheck-auth-token-0002', 'selfcheckqrtoken000002');
      raise exception 'selfcheck: a second apple pass for one card was allowed';
    exception when unique_violation then null;
    end;
    delete from public.loyalty_cards where id = c1;
    select count(*) into n from public.loyalty_pass_devices where pass_id = p;
    if n <> 0 then raise exception 'selfcheck: the device did not cascade'; end if;
    raise exception 'LOYALTY2_WALLET_SELFCHECK_OK';
  exception when others then
    if sqlerrm <> 'LOYALTY2_WALLET_SELFCHECK_OK' then raise; end if;
    raise notice 'loyalty-2 wallet self-check passed (every row it wrote was rolled back)';
  end;
end
$selfcheck$;

commit;
notify pgrst, 'reload schema';

-- Verify (read-only):
--   select table_name, column_name from information_schema.columns where table_name in ('loyalty_passes','loyalty_pass_devices') order by table_name, ordinal_position;
--   select relname, relrowsecurity from pg_class where relname in ('loyalty_passes','loyalty_pass_devices');
