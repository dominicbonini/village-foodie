-- 20261191_loyalty_3.sql — loyalty-3 (26 December 2026, docs/loyalty-3-report.md): loyalty cards found by email OR phone number, the
-- Loyalty panel's manual changes and their history.
--
-- 🔴 ADDITIVE ONLY. Two NEW tables and NEW functions. Nothing is dropped, renamed or rewritten: loyalty-1/-2's functions stay exactly as
-- they are, so the code live today keeps working; the new code calls the new functions. platform_switches is NOT touched (loyalty stays
-- off everywhere). RLS on with no policies; everything is service_role only.
--
-- What it adds (Dominic's brief, 26 Dec 2026):
--   • loyalty_card_keys — the keys a card is found by: kind 'email' or 'phone', each the keyed hash (sha256 of the truck id and the
--     normalised email, or the number in international format) — never the address or the number itself. One key of each kind per card;
--     a key belongs to one card per truck (unique on truck, kind, hash). Every existing card's email key (its customer_key) is copied in —
--     the live loyalty tables are empty (checked 26 Dec 2026), so this copies nothing today and exists for completeness.
--   • loyalty_card_events — the panel's history lines that are not stamps or rewards: a stamp added or removed by hand, a reward used by
--     hand, and "Phone number also used on another card" — with who did it (the login's name when known, else 'Dashboard').
--   • loyalty_apply_stamp_3 — loyalty_apply_stamp_2's rules, finding the card by the email key, else the phone key, else creating one;
--     attaching whichever key is missing unless another card already has it; when the email and the phone are on two DIFFERENT cards the
--     email's card is used, nothing is merged, and that card's history notes it once.
--   • loyalty_manual_stamp — "+ Add stamp" / "− Remove stamp": ignores one-per-visit; remove refuses at 0 and never takes back a reward.
--   • loyalty_use_reward_now — "Use reward now" in the panel (no order).
--   • loyalty_card_for_pass_2 — the Wallet's card for an email key, through loyalty_card_keys (a new card gets its key).
begin;

create table if not exists public.loyalty_card_keys (
  id          uuid primary key default gen_random_uuid(),
  card_id     uuid not null references public.loyalty_cards(id) on delete cascade,
  truck_id    text not null references public.trucks(id) on delete cascade,
  kind        text not null check (kind in ('email', 'phone')),
  key_hash    text not null check (key_hash ~ '^[0-9a-f]{64}$'),
  created_at  timestamptz not null default now(),
  constraint loyalty_card_keys_one_owner_uq unique (truck_id, kind, key_hash),
  constraint loyalty_card_keys_one_per_kind_uq unique (card_id, kind)
);
alter table public.loyalty_card_keys enable row level security;
revoke all on public.loyalty_card_keys from anon, authenticated;
comment on table public.loyalty_card_keys is 'loyalty-3: the keys a loyalty card is found by (email / phone), each a keyed hash — never the address or number. Service role only.';

insert into public.loyalty_card_keys (card_id, truck_id, kind, key_hash)
  select c.id, c.truck_id, 'email', c.customer_key from public.loyalty_cards c
  on conflict do nothing;

create table if not exists public.loyalty_card_events (
  id          uuid primary key default gen_random_uuid(),
  card_id     uuid not null references public.loyalty_cards(id) on delete cascade,
  truck_id    text not null references public.trucks(id) on delete cascade,
  kind        text not null check (kind in ('stamp_added', 'stamp_removed', 'reward_used', 'phone_on_other_card')),
  actor       text check (actor is null or length(actor) between 1 and 120),
  reward_id   uuid references public.loyalty_rewards(id) on delete set null,
  created_at  timestamptz not null default now()
);
create index if not exists loyalty_card_events_card_idx on public.loyalty_card_events (card_id, created_at desc);
alter table public.loyalty_card_events enable row level security;
revoke all on public.loyalty_card_events from anon, authenticated;
comment on table public.loyalty_card_events is 'loyalty-3: a card''s manual changes (who made them) and notes, for the Loyalty panel''s history. Service role only.';

-- ── loyalty_apply_stamp_3: the card by email key, else phone key, else new; keys attached; one stamp per order and per visit ───────
create or replace function public.loyalty_apply_stamp_3(p_truck_id text, p_email_key text, p_phone_key text, p_order_key uuid, p_visit_key text,
  p_stamped_at timestamptz, p_stamps_required integer, p_expiry text,
  p_reward_type text, p_reward_item uuid, p_reward_item_name text, p_reward_amount integer, p_reward_value integer, p_reward_label text,
  p_notify_due timestamptz, p_now timestamptz)
returns table (out_result text, out_card_id uuid, out_stamps integer, out_target integer, out_reward_id uuid, out_split boolean)
language plpgsql security invoker set search_path = public as $$
declare
  v_email_card uuid; v_phone_card uuid; v_card_id uuid; v_stamps integer; v_target integer; v_stamp_id uuid; v_reward_id uuid; v_need integer;
  v_split boolean := false; k text;
begin
  if p_stamps_required is null or p_stamps_required < 2 or p_stamps_required > 20 then raise exception 'loyalty_apply_stamp_3: stamps_required must be 2–20'; end if;
  if p_email_key is null and p_phone_key is null then raise exception 'loyalty_apply_stamp_3: an email or a phone key is required'; end if;
  if p_email_key is not null and p_email_key !~ '^[0-9a-f]{64}$' then raise exception 'loyalty_apply_stamp_3: bad email key'; end if;
  if p_phone_key is not null and p_phone_key !~ '^[0-9a-f]{64}$' then raise exception 'loyalty_apply_stamp_3: bad phone key'; end if;
  if p_visit_key is null then raise exception 'loyalty_apply_stamp_3: a visit key is required'; end if;
  if p_expiry is null or p_expiry not in ('3m', '6m', '12m', 'none') then raise exception 'loyalty_apply_stamp_3: expiry must be 3m, 6m, 12m or none'; end if;
  if not exists (select 1 from public.orders o where o.order_key = p_order_key and o.truck_id = p_truck_id) then
    return query select 'wrong_truck'::text, null::uuid, null::integer, null::integer, null::uuid, false; return;
  end if;
  if exists (select 1 from public.loyalty_stamps s where s.order_key = p_order_key) then
    return query select 'duplicate'::text, null::uuid, null::integer, null::integer, null::uuid, false; return;
  end if;
  -- one customer at a time: the keys' locks, always taken in the same order (email, then phone) so two orders can't deadlock
  for k in select x from unnest(array['e:' || p_email_key, 'p:' || p_phone_key]) x where x is not null order by x loop
    perform pg_advisory_xact_lock(hashtextextended(p_truck_id || ':' || k, 0));
  end loop;
  if p_email_key is not null then
    select ck.card_id into v_email_card from public.loyalty_card_keys ck where ck.truck_id = p_truck_id and ck.kind = 'email' and ck.key_hash = p_email_key;
  end if;
  if p_phone_key is not null then
    select ck.card_id into v_phone_card from public.loyalty_card_keys ck where ck.truck_id = p_truck_id and ck.kind = 'phone' and ck.key_hash = p_phone_key;
  end if;
  v_card_id := coalesce(v_email_card, v_phone_card);
  if v_card_id is null then
    insert into public.loyalty_cards (truck_id, customer_key, target) values (p_truck_id, coalesce(p_email_key, p_phone_key), p_stamps_required)
      on conflict (truck_id, customer_key) do nothing returning id into v_card_id;
    if v_card_id is null then
      select c.id into v_card_id from public.loyalty_cards c where c.truck_id = p_truck_id and c.customer_key = coalesce(p_email_key, p_phone_key);
    end if;
  end if;
  -- attach whichever key is missing, unless it already belongs to another card (or this card already has one of that kind)
  if p_email_key is not null and v_email_card is null then
    insert into public.loyalty_card_keys (card_id, truck_id, kind, key_hash) values (v_card_id, p_truck_id, 'email', p_email_key) on conflict do nothing;
  end if;
  if p_phone_key is not null and v_phone_card is null then
    insert into public.loyalty_card_keys (card_id, truck_id, kind, key_hash) values (v_card_id, p_truck_id, 'phone', p_phone_key) on conflict do nothing;
  end if;
  -- the email and the phone on two different cards: the email's card, no merge, one note on that card
  if v_email_card is not null and v_phone_card is not null and v_email_card <> v_phone_card then
    v_split := true;
    if not exists (select 1 from public.loyalty_card_events e where e.card_id = v_card_id and e.kind = 'phone_on_other_card') then
      insert into public.loyalty_card_events (card_id, truck_id, kind, created_at) values (v_card_id, p_truck_id, 'phone_on_other_card', p_now);
    end if;
  end if;
  select c.stamps, c.target into v_stamps, v_target from public.loyalty_cards c where c.id = v_card_id for update;
  if exists (select 1 from public.loyalty_stamps s where s.card_id = v_card_id and s.visit_key = p_visit_key and s.reversed_at is null) then
    return query select 'same_visit'::text, v_card_id, v_stamps, coalesce(v_target, p_stamps_required), null::uuid, v_split; return;
  end if;
  insert into public.loyalty_stamps (card_id, truck_id, order_key, stamped_at, visit_key)
    values (v_card_id, p_truck_id, p_order_key, p_stamped_at, p_visit_key)
    on conflict (order_key) do nothing returning id into v_stamp_id;
  if v_stamp_id is null then
    return query select 'duplicate'::text, null::uuid, null::integer, null::integer, null::uuid, v_split; return;
  end if;
  v_need := least(coalesce(v_target, p_stamps_required), p_stamps_required);
  v_stamps := v_stamps + 1;
  if v_stamps >= v_need then
    insert into public.loyalty_rewards (card_id, truck_id, earned_at, earned_from_stamp_id, stamps_used, expires_at,
        reward_type, reward_menu_item_id, reward_item_name, reward_amount_minor, reward_value_minor, reward_label, notify_due_at)
      values (v_card_id, p_truck_id, p_now, v_stamp_id, v_need,
        case p_expiry when '3m' then p_now + interval '3 months' when '6m' then p_now + interval '6 months'
                      when '12m' then p_now + interval '12 months' else null end,
        p_reward_type, p_reward_item, p_reward_item_name, p_reward_amount, p_reward_value, p_reward_label, p_notify_due)
      returning id into v_reward_id;
    v_stamps := v_stamps - v_need;
    v_target := p_stamps_required;
  else
    v_target := coalesce(v_target, p_stamps_required);
  end if;
  update public.loyalty_cards c set stamps = v_stamps, lifetime_stamps = c.lifetime_stamps + 1, target = v_target,
    last_stamp_at = greatest(coalesce(c.last_stamp_at, p_stamped_at), p_stamped_at)
    where c.id = v_card_id;
  return query select 'stamped'::text, v_card_id, v_stamps, v_target, v_reward_id, v_split;
end
$$;

-- ── loyalty_manual_stamp: "+ Add stamp" (+1) / "− Remove stamp" (−1) from the Loyalty panel ───────────────────────────────────
-- +1 ignores one-per-visit; at the card's target it earns a reward exactly as a stamp does (no ready email: there is no order to
-- write to). −1 refuses at 0 stamps on the current card ('at_zero') and never touches an earned reward.
create or replace function public.loyalty_manual_stamp(p_card_id uuid, p_truck_id text, p_delta integer, p_actor text,
  p_stamps_required integer, p_expiry text,
  p_reward_type text, p_reward_item uuid, p_reward_item_name text, p_reward_amount integer, p_reward_value integer, p_reward_label text,
  p_now timestamptz)
returns table (out_result text, out_stamps integer, out_target integer, out_reward_id uuid)
language plpgsql security invoker set search_path = public as $$
declare
  v_stamps integer; v_target integer; v_need integer; v_reward_id uuid; v_found boolean;
begin
  if p_delta is null or p_delta not in (1, -1) then raise exception 'loyalty_manual_stamp: delta must be 1 or -1'; end if;
  if p_stamps_required is null or p_stamps_required < 2 or p_stamps_required > 20 then raise exception 'loyalty_manual_stamp: stamps_required must be 2–20'; end if;
  if p_expiry is null or p_expiry not in ('3m', '6m', '12m', 'none') then raise exception 'loyalty_manual_stamp: bad expiry'; end if;
  select c.stamps, c.target, true into v_stamps, v_target, v_found from public.loyalty_cards c where c.id = p_card_id and c.truck_id = p_truck_id for update;
  if v_found is null then return query select 'not_found'::text, null::integer, null::integer, null::uuid; return; end if;
  v_need := least(coalesce(v_target, p_stamps_required), p_stamps_required);
  if p_delta = -1 then
    if v_stamps <= 0 then return query select 'at_zero'::text, v_stamps, v_need, null::uuid; return; end if;
    update public.loyalty_cards c set stamps = c.stamps - 1, lifetime_stamps = greatest(c.lifetime_stamps - 1, 0) where c.id = p_card_id;
    insert into public.loyalty_card_events (card_id, truck_id, kind, actor, created_at) values (p_card_id, p_truck_id, 'stamp_removed', p_actor, p_now);
    return query select 'removed'::text, v_stamps - 1, v_need, null::uuid; return;
  end if;
  v_stamps := v_stamps + 1;
  if v_stamps >= v_need then
    if p_reward_type is null or p_reward_label is null then return query select 'no_reward'::text, v_stamps - 1, v_need, null::uuid; return; end if;
    insert into public.loyalty_rewards (card_id, truck_id, earned_at, earned_from_stamp_id, stamps_used, expires_at,
        reward_type, reward_menu_item_id, reward_item_name, reward_amount_minor, reward_value_minor, reward_label, notify_due_at)
      values (p_card_id, p_truck_id, p_now, null, v_need,
        case p_expiry when '3m' then p_now + interval '3 months' when '6m' then p_now + interval '6 months'
                      when '12m' then p_now + interval '12 months' else null end,
        p_reward_type, p_reward_item, p_reward_item_name, p_reward_amount, p_reward_value, p_reward_label, null)
      returning id into v_reward_id;
    v_stamps := v_stamps - v_need;
    v_target := p_stamps_required;
  else
    v_target := coalesce(v_target, p_stamps_required);
  end if;
  update public.loyalty_cards c set stamps = v_stamps, lifetime_stamps = c.lifetime_stamps + 1, target = v_target,
    last_stamp_at = greatest(coalesce(c.last_stamp_at, p_now), p_now) where c.id = p_card_id;
  insert into public.loyalty_card_events (card_id, truck_id, kind, actor, reward_id, created_at) values (p_card_id, p_truck_id, 'stamp_added', p_actor, v_reward_id, p_now);
  return query select 'added'::text, v_stamps, least(v_target, p_stamps_required), v_reward_id;
end
$$;

-- ── loyalty_use_reward_now: the panel's "Use reward now" (no order) ───────────────────────────────────────────────────────────
create or replace function public.loyalty_use_reward_now(p_reward_id uuid, p_truck_id text, p_actor text, p_now timestamptz)
returns text
language plpgsql security invoker set search_path = public as $$
declare
  v_card uuid; v_expires timestamptz; v_redeemed timestamptz; v_voided timestamptz; v_claimed timestamptz;
begin
  select r.card_id, r.expires_at, r.redeemed_at, r.voided_at, r.claimed_at into v_card, v_expires, v_redeemed, v_voided, v_claimed
    from public.loyalty_rewards r where r.id = p_reward_id and r.truck_id = p_truck_id for update;
  if v_card is null then return 'not_found'; end if;
  if v_redeemed is not null then return 'already_redeemed'; end if;
  if v_voided is not null then return 'voided'; end if;
  if v_expires is not null and v_expires <= p_now then return 'expired'; end if;
  if v_claimed is not null and v_claimed > p_now - interval '30 minutes' then return 'claimed_elsewhere'; end if;
  update public.loyalty_rewards r set redeemed_at = p_now, claimed_at = null, claim_ref = null where r.id = p_reward_id;
  update public.loyalty_cards c set last_redeemed_at = greatest(coalesce(c.last_redeemed_at, p_now), p_now) where c.id = v_card;
  insert into public.loyalty_card_events (card_id, truck_id, kind, actor, reward_id, created_at) values (v_card, p_truck_id, 'reward_used', p_actor, p_reward_id, p_now);
  return 'used';
end
$$;

-- ── loyalty_card_for_pass_2: the Wallet's card for an email key, through the keys (a new card gets its key) ───────────────────
create or replace function public.loyalty_card_for_pass_2(p_truck_id text, p_email_key text)
returns uuid language plpgsql security invoker set search_path = public as $$
declare v_id uuid;
begin
  if p_email_key is null or p_email_key !~ '^[0-9a-f]{64}$' then raise exception 'loyalty_card_for_pass_2: bad key'; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_truck_id || ':e:' || p_email_key, 0));
  select ck.card_id into v_id from public.loyalty_card_keys ck where ck.truck_id = p_truck_id and ck.kind = 'email' and ck.key_hash = p_email_key;
  if v_id is not null then return v_id; end if;
  insert into public.loyalty_cards (truck_id, customer_key) values (p_truck_id, p_email_key)
    on conflict (truck_id, customer_key) do nothing returning id into v_id;
  if v_id is null then select c.id into v_id from public.loyalty_cards c where c.truck_id = p_truck_id and c.customer_key = p_email_key; end if;
  insert into public.loyalty_card_keys (card_id, truck_id, kind, key_hash) values (v_id, p_truck_id, 'email', p_email_key) on conflict do nothing;
  return v_id;
end $$;

revoke all on function public.loyalty_apply_stamp_3(text, text, text, uuid, text, timestamptz, integer, text, text, uuid, text, integer, integer, text, timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function public.loyalty_manual_stamp(uuid, text, integer, text, integer, text, text, uuid, text, integer, integer, text, timestamptz) from public, anon, authenticated;
revoke all on function public.loyalty_use_reward_now(uuid, text, text, timestamptz) from public, anon, authenticated;
revoke all on function public.loyalty_card_for_pass_2(text, text) from public, anon, authenticated;
grant execute on function public.loyalty_apply_stamp_3(text, text, text, uuid, text, timestamptz, integer, text, text, uuid, text, integer, integer, text, timestamptz, timestamptz) to service_role;
grant execute on function public.loyalty_manual_stamp(uuid, text, integer, text, integer, text, text, uuid, text, integer, integer, text, timestamptz) to service_role;
grant execute on function public.loyalty_use_reward_now(uuid, text, text, timestamptz) to service_role;
grant execute on function public.loyalty_card_for_pass_2(text, text) to service_role;

-- ── SELF-CHECK: inside a sub-transaction that is ALWAYS rolled back ───────────────────────────────────────────────────────────
-- Reads six of test-truck's existing orders only to satisfy the foreign keys (no order is changed). Fails the WHOLE migration if any
-- answer is wrong; every row it writes is undone.
do $selfcheck$
declare
  k uuid[]; t constant text := 'test-truck'; ea constant text := repeat('a', 64); eb constant text := repeat('b', 64);
  pa constant text := repeat('c', 64); pb constant text := repeat('d', 64);
  r record; v text; c1 uuid; c2 uuid; n integer; rw uuid;
begin
  select array_agg(order_key) into k from (select o.order_key from public.orders o where o.truck_id = t order by o.created_at limit 6) s;
  if coalesce(array_length(k, 1), 0) < 6 then raise notice 'loyalty-3 self-check SKIPPED: test-truck has fewer than 6 orders'; return; end if;
  begin
    -- walk-up with a phone only → a new card with its phone key
    select * into r from public.loyalty_apply_stamp_3(t, null, pa, k[1], 'e:A', now(), 3, '12m', 'free_item', null, 'Margherita', null, 900, 'Free Margherita', null, now());
    if r.out_result <> 'stamped' or r.out_stamps <> 1 or r.out_split then raise exception 'selfcheck: phone only → %', r; end if;
    c1 := r.out_card_id;
    -- a later order with that phone AND an email → the same card, the email attached
    select * into r from public.loyalty_apply_stamp_3(t, ea, pa, k[2], 'e:B', now(), 3, '12m', 'free_item', null, 'Margherita', null, 900, 'Free Margherita', null, now());
    if r.out_result <> 'stamped' or r.out_card_id <> c1 or r.out_stamps <> 2 then raise exception 'selfcheck: phone then email → %', r; end if;
    select count(*) into n from public.loyalty_card_keys where card_id = c1;
    if n <> 2 then raise exception 'selfcheck: % keys on the card', n; end if;
    -- the email alone finds it too
    select * into r from public.loyalty_apply_stamp_3(t, ea, null, k[3], 'e:C', now(), 3, '12m', 'free_item', null, 'Margherita', null, 900, 'Free Margherita', null, now());
    if r.out_result <> 'stamped' or r.out_card_id <> c1 or r.out_reward_id is null or r.out_stamps <> 0 then raise exception 'selfcheck: email finds it → %', r; end if;
    rw := r.out_reward_id;
    -- another customer: email eb + phone pb
    select * into r from public.loyalty_apply_stamp_3(t, eb, pb, k[4], 'e:A', now(), 3, '12m', 'free_item', null, 'Margherita', null, 900, 'Free Margherita', null, now());
    if r.out_result <> 'stamped' or r.out_card_id = c1 then raise exception 'selfcheck: second customer → %', r; end if;
    c2 := r.out_card_id;
    -- email ea with phone pb (two cards): the email's card, not merged, noted once on it
    select * into r from public.loyalty_apply_stamp_3(t, ea, pb, k[5], 'e:D', now(), 3, '12m', 'free_item', null, 'Margherita', null, 900, 'Free Margherita', null, now());
    if r.out_result <> 'stamped' or r.out_card_id <> c1 or not r.out_split then raise exception 'selfcheck: split → %', r; end if;
    select count(*) into n from public.loyalty_card_events where card_id = c1 and kind = 'phone_on_other_card';
    if n <> 1 then raise exception 'selfcheck: split noted % times', n; end if;
    select count(*) into n from public.loyalty_card_keys where card_id = c2;
    if n <> 2 then raise exception 'selfcheck: the other card lost a key'; end if;
    -- manual: remove at 1 → 0; remove at 0 refused; the earned reward untouched
    select * into r from public.loyalty_manual_stamp(c1, t, -1, 'Sam', 3, '12m', 'free_item', null, 'Margherita', null, 900, 'Free Margherita', now());
    if r.out_result <> 'removed' or r.out_stamps <> 0 then raise exception 'selfcheck: remove → %', r; end if;
    select * into r from public.loyalty_manual_stamp(c1, t, -1, 'Sam', 3, '12m', 'free_item', null, 'Margherita', null, 900, 'Free Margherita', now());
    if r.out_result <> 'at_zero' then raise exception 'selfcheck: remove at zero → %', r; end if;
    select count(*) into n from public.loyalty_rewards where id = rw and redeemed_at is null and voided_at is null;
    if n <> 1 then raise exception 'selfcheck: remove touched the reward'; end if;
    -- manual add three times (same visit, ignored): the third earns a reward with no email due
    perform public.loyalty_manual_stamp(c1, t, 1, 'Dashboard', 3, '12m', 'free_item', null, 'Margherita', null, 900, 'Free Margherita', now());
    perform public.loyalty_manual_stamp(c1, t, 1, 'Dashboard', 3, '12m', 'free_item', null, 'Margherita', null, 900, 'Free Margherita', now());
    select * into r from public.loyalty_manual_stamp(c1, t, 1, 'Dashboard', 3, '12m', 'free_item', null, 'Margherita', null, 900, 'Free Margherita', now());
    if r.out_result <> 'added' or r.out_reward_id is null or r.out_stamps <> 0 then raise exception 'selfcheck: manual reward → %', r; end if;
    select count(*) into n from public.loyalty_rewards where id = r.out_reward_id and notify_due_at is null and earned_from_stamp_id is null;
    if n <> 1 then raise exception 'selfcheck: manual reward row'; end if;
    -- use now, twice; a reward of another truck is not found
    v := public.loyalty_use_reward_now(rw, t, 'Sam', now());
    if v <> 'used' then raise exception 'selfcheck: use now → %', v; end if;
    v := public.loyalty_use_reward_now(rw, t, 'Sam', now());
    if v <> 'already_redeemed' then raise exception 'selfcheck: use twice → %', v; end if;
    v := public.loyalty_use_reward_now(rw, 'no-such-truck', 'Sam', now());
    if v <> 'not_found' then raise exception 'selfcheck: other truck → %', v; end if;
    select count(*) into n from public.loyalty_card_events where card_id = c1 and kind in ('stamp_added', 'stamp_removed', 'reward_used');
    if n <> 5 then raise exception 'selfcheck: % manual events', n; end if;
    -- the Wallet finds the card by its email key; a new email gets a new card with its key
    if public.loyalty_card_for_pass_2(t, ea) <> c1 then raise exception 'selfcheck: pass card'; end if;
    c2 := public.loyalty_card_for_pass_2(t, repeat('e', 64));
    select count(*) into n from public.loyalty_card_keys where card_id = c2 and kind = 'email';
    if n <> 1 then raise exception 'selfcheck: pass card key'; end if;
    raise exception 'LOYALTY3_SELFCHECK_OK';
  exception when others then
    if sqlerrm <> 'LOYALTY3_SELFCHECK_OK' then raise; end if;
    raise notice 'loyalty-3 self-check passed (every row it wrote was rolled back)';
  end;
end
$selfcheck$;

commit;
notify pgrst, 'reload schema';

-- Verify (read-only):
--   select loyalty_enabled from platform_switches;   -- false
--   select count(*) from loyalty_card_keys; select count(*) from loyalty_card_events;   -- 0, 0
--   select proname, proacl from pg_proc where proname in ('loyalty_apply_stamp_3','loyalty_manual_stamp','loyalty_use_reward_now','loyalty_card_for_pass_2');
