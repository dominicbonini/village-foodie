-- 20261186_loyalty_2.sql — loyalty-2 (25 December 2026, docs/loyalty-2-report.md): the stamp card's rules for the UI build.
--
-- 🔴 ADDITIVE ONLY. New columns (all nullable or with a default), new indexes and NEW functions. Nothing is dropped, renamed or
-- rewritten: loyalty-1's three functions (loyalty_apply_stamp / loyalty_reverse_stamp / loyalty_redeem_reward) stay exactly as they
-- are, so the code live today keeps working; the new code calls the new functions. platform_switches is NOT touched (loyalty stays
-- off everywhere). No other table changes; RLS stays on with no policies; the new functions are service_role only.
--
-- What it adds, by Dominic's rules (the brief, 25 Dec 2026):
--   • settings: reward_expiry ('3m' | '6m' | '12m' | 'none', default '12m') and stamp_style (null = automatic, 'logo' or an icon key);
--   • cards: target (the stamps THIS card needs — a raised target waits for the next card, a lowered one applies at once) and
--     last_redeemed_at (the 24-month idle rule counts a redemption as activity);
--   • stamps: visit_key — ONE STAMP PER CUSTOMER PER SCHEDULED EVENT ('e:<event id>'; orders with no event: 'd:<truck-local date>'),
--     enforced by a partial unique index over standing stamps;
--   • rewards: the TERMS AT THE TIME (type, dish id + name, amount, the dish's price then, the words), a checkout claim (so a reward is
--     held while a card payment completes), a restore marker (a refunded order gives its reward back) and the reward-ready email's
--     queue (due / sent / attempts / status, held out of 21:00–08:00 by the code that sets the due time);
--   • functions: loyalty_apply_stamp_2, loyalty_claim_reward, loyalty_release_claim, loyalty_redeem_reward_2, loyalty_restore_reward.
begin;

-- ── settings ────────────────────────────────────────────────────────────────────────────────────────────────────────────────
alter table public.truck_loyalty_settings
  add column if not exists reward_expiry text not null default '12m',
  add column if not exists stamp_style   text;
alter table public.truck_loyalty_settings drop constraint if exists truck_loyalty_settings_reward_expiry_chk;
alter table public.truck_loyalty_settings add constraint truck_loyalty_settings_reward_expiry_chk
  check (reward_expiry in ('3m', '6m', '12m', 'none'));
alter table public.truck_loyalty_settings drop constraint if exists truck_loyalty_settings_stamp_style_chk;
alter table public.truck_loyalty_settings add constraint truck_loyalty_settings_stamp_style_chk
  check (stamp_style is null or stamp_style in ('logo', 'pizza', 'burger', 'coffee', 'taco', 'icecream', 'noodles', 'cake', 'star', 'heart', 'flame'));
comment on column public.truck_loyalty_settings.reward_expiry is 'loyalty-2: how long an earned reward lasts (3/6/12 months, or none). Supersedes reward_expires_days (kept, no longer read).';
comment on column public.truck_loyalty_settings.stamp_style is 'loyalty-2: what a stamp shows — null = automatic (the logo if it works small, else the cuisine icon, else a star), ''logo'' or an icon key.';

-- ── cards ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────
alter table public.loyalty_cards
  add column if not exists target           integer,
  add column if not exists last_redeemed_at timestamptz;
alter table public.loyalty_cards drop constraint if exists loyalty_cards_target_chk;
alter table public.loyalty_cards add constraint loyalty_cards_target_chk check (target is null or target between 2 and 20);
comment on column public.loyalty_cards.target is 'loyalty-2: the stamps this card needs, fixed when the card starts; a lowered setting applies at once (the lower of the two), a raised one from the next card.';

-- ── stamps ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────
alter table public.loyalty_stamps add column if not exists visit_key text;
alter table public.loyalty_stamps drop constraint if exists loyalty_stamps_visit_key_chk;
alter table public.loyalty_stamps add constraint loyalty_stamps_visit_key_chk
  check (visit_key is null or visit_key ~ '^(e:[0-9A-Za-z_-]{1,64}|d:[0-9]{4}-[0-9]{2}-[0-9]{2})$');
create unique index if not exists loyalty_stamps_one_per_visit_uq
  on public.loyalty_stamps (card_id, visit_key) where reversed_at is null and visit_key is not null;
comment on column public.loyalty_stamps.visit_key is 'loyalty-2: one stamp per customer per visit — e:<event id>, or d:<truck-local date> for an order with no event.';

-- ── rewards ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────
alter table public.loyalty_rewards
  add column if not exists reward_type          text,
  add column if not exists reward_menu_item_id  uuid,
  add column if not exists reward_item_name     text,
  add column if not exists reward_amount_minor  integer,
  add column if not exists reward_value_minor   integer,
  add column if not exists reward_label         text,
  add column if not exists claimed_at           timestamptz,
  add column if not exists claim_ref            text,
  add column if not exists restored_at          timestamptz,
  add column if not exists notify_due_at        timestamptz,
  add column if not exists notified_at          timestamptz,
  add column if not exists notify_attempts      integer not null default 0,
  add column if not exists notify_status        text;
alter table public.loyalty_rewards drop constraint if exists loyalty_rewards_terms_chk;
alter table public.loyalty_rewards add constraint loyalty_rewards_terms_chk check (
  (reward_type is null or reward_type in ('free_item', 'amount_off'))
  and (reward_item_name is null or length(reward_item_name) <= 200)
  and (reward_amount_minor is null or reward_amount_minor between 1 and 100000000)
  and (reward_value_minor is null or reward_value_minor between 0 and 100000000)
  and (reward_label is null or length(btrim(reward_label)) between 1 and 80)
  and (claim_ref is null or length(claim_ref) between 1 and 80)
  and notify_attempts between 0 and 20
  and (notify_status is null or notify_status in ('sent', 'skipped', 'failed'))
);
create index if not exists loyalty_rewards_open_item_idx on public.loyalty_rewards (reward_menu_item_id)
  where redeemed_at is null and voided_at is null and reward_menu_item_id is not null;
create index if not exists loyalty_rewards_notify_idx on public.loyalty_rewards (notify_due_at)
  where notified_at is null and notify_due_at is not null;
comment on column public.loyalty_rewards.reward_value_minor is 'loyalty-2: the reward dish''s price when the reward was earned — the cap when the dish is later hidden (any dish up to this price).';
comment on column public.loyalty_rewards.claimed_at is 'loyalty-2: held by a checkout (claim_ref) for 30 minutes while the order is placed or a card payment completes.';

-- ── loyalty_apply_stamp_2: one stamp per order AND per visit; the card''s own target; the reward''s terms copied ────────────────
create or replace function public.loyalty_apply_stamp_2(p_truck_id text, p_customer_key text, p_order_key uuid, p_visit_key text,
  p_stamped_at timestamptz, p_stamps_required integer, p_expiry text,
  p_reward_type text, p_reward_item uuid, p_reward_item_name text, p_reward_amount integer, p_reward_value integer, p_reward_label text,
  p_notify_due timestamptz, p_now timestamptz)
returns table (out_result text, out_card_id uuid, out_stamps integer, out_target integer, out_reward_id uuid)
language plpgsql security invoker set search_path = public as $$
declare
  v_card_id uuid; v_stamps integer; v_target integer; v_stamp_id uuid; v_reward_id uuid; v_need integer;
begin
  if p_stamps_required is null or p_stamps_required < 2 or p_stamps_required > 20 then raise exception 'loyalty_apply_stamp_2: stamps_required must be 2–20'; end if;
  if p_customer_key is null or p_customer_key !~ '^[0-9a-f]{64}$' then raise exception 'loyalty_apply_stamp_2: bad customer key'; end if;
  if p_visit_key is null then raise exception 'loyalty_apply_stamp_2: a visit key is required'; end if;
  if p_expiry is null or p_expiry not in ('3m', '6m', '12m', 'none') then raise exception 'loyalty_apply_stamp_2: expiry must be 3m, 6m, 12m or none'; end if;
  if not exists (select 1 from public.orders o where o.order_key = p_order_key and o.truck_id = p_truck_id) then
    return query select 'wrong_truck'::text, null::uuid, null::integer, null::integer, null::uuid; return;
  end if;
  if exists (select 1 from public.loyalty_stamps s where s.order_key = p_order_key) then
    return query select 'duplicate'::text, null::uuid, null::integer, null::integer, null::uuid; return;
  end if;
  insert into public.loyalty_cards (truck_id, customer_key, target) values (p_truck_id, p_customer_key, p_stamps_required)
    on conflict (truck_id, customer_key) do nothing;
  select c.id, c.stamps, c.target into v_card_id, v_stamps, v_target
    from public.loyalty_cards c where c.truck_id = p_truck_id and c.customer_key = p_customer_key for update;
  -- the card is locked: a second order at the same visit, in parallel or later, finds this one
  if exists (select 1 from public.loyalty_stamps s where s.card_id = v_card_id and s.visit_key = p_visit_key and s.reversed_at is null) then
    return query select 'same_visit'::text, v_card_id, v_stamps, coalesce(v_target, p_stamps_required), null::uuid; return;
  end if;
  insert into public.loyalty_stamps (card_id, truck_id, order_key, stamped_at, visit_key)
    values (v_card_id, p_truck_id, p_order_key, p_stamped_at, p_visit_key)
    on conflict (order_key) do nothing returning id into v_stamp_id;
  if v_stamp_id is null then
    return query select 'duplicate'::text, null::uuid, null::integer, null::integer, null::uuid; return;
  end if;
  v_need := least(coalesce(v_target, p_stamps_required), p_stamps_required);   -- lowered: at once; raised: from the next card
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
    v_target := p_stamps_required;                                                -- the next card uses today's setting
  else
    v_target := coalesce(v_target, p_stamps_required);
  end if;
  update public.loyalty_cards c set stamps = v_stamps, lifetime_stamps = c.lifetime_stamps + 1, target = v_target,
    last_stamp_at = greatest(coalesce(c.last_stamp_at, p_stamped_at), p_stamped_at)
    where c.id = v_card_id;
  return query select 'stamped'::text, v_card_id, v_stamps, v_target, v_reward_id;
end
$$;

-- ── loyalty_claim_reward: hold a reward for one checkout (30 minutes) ───────────────────────────────────────────────────────
create or replace function public.loyalty_claim_reward(p_reward_id uuid, p_ref text, p_now timestamptz)
returns text
language plpgsql security invoker set search_path = public as $$
declare
  v_truck text; v_expires timestamptz; v_redeemed timestamptz; v_voided timestamptz; v_claimed timestamptz; v_ref text;
begin
  if p_ref is null or length(p_ref) not between 1 and 80 then raise exception 'loyalty_claim_reward: bad claim ref'; end if;
  select r.truck_id, r.expires_at, r.redeemed_at, r.voided_at, r.claimed_at, r.claim_ref into v_truck, v_expires, v_redeemed, v_voided, v_claimed, v_ref
    from public.loyalty_rewards r where r.id = p_reward_id for update;
  if v_truck is null then return 'not_found'; end if;
  if v_redeemed is not null then return 'already_redeemed'; end if;
  if v_voided is not null then return 'voided'; end if;
  if v_expires is not null and v_expires <= p_now then return 'expired'; end if;
  if v_claimed is not null and v_claimed > p_now - interval '30 minutes' and v_ref is distinct from p_ref then return 'claimed_elsewhere'; end if;
  update public.loyalty_rewards r set claimed_at = p_now, claim_ref = p_ref where r.id = p_reward_id;
  return 'claimed';
end
$$;

-- ── loyalty_release_claim: give a held reward back (the checkout failed) ─────────────────────────────────────────────────────
create or replace function public.loyalty_release_claim(p_reward_id uuid, p_ref text)
returns text
language plpgsql security invoker set search_path = public as $$
begin
  update public.loyalty_rewards r set claimed_at = null, claim_ref = null
    where r.id = p_reward_id and r.claim_ref = p_ref and r.redeemed_at is null;
  return case when found then 'released' else 'none' end;
end
$$;

-- ── loyalty_redeem_reward_2: redeem against the placed order (honours the checkout's claim) ──────────────────────────────────
create or replace function public.loyalty_redeem_reward_2(p_reward_id uuid, p_order_key uuid, p_ref text, p_now timestamptz)
returns text
language plpgsql security invoker set search_path = public as $$
declare
  v_truck text; v_card uuid; v_expires timestamptz; v_redeemed timestamptz; v_redeemed_order uuid; v_voided timestamptz; v_claimed timestamptz; v_ref text;
begin
  select r.truck_id, r.card_id, r.expires_at, r.redeemed_at, r.redeemed_order_key, r.voided_at, r.claimed_at, r.claim_ref
    into v_truck, v_card, v_expires, v_redeemed, v_redeemed_order, v_voided, v_claimed, v_ref
    from public.loyalty_rewards r where r.id = p_reward_id for update;
  if v_truck is null then return 'not_found'; end if;
  if v_redeemed is not null then
    return case when v_redeemed_order = p_order_key then 'already_redeemed_here' else 'already_redeemed' end;
  end if;
  if v_voided is not null then return 'voided'; end if;
  if v_claimed is not null and v_claimed > p_now - interval '30 minutes' and v_ref is distinct from p_ref then return 'claimed_elsewhere'; end if;
  -- expired, unless this checkout claimed it while it was still good (a card payment can finish a few minutes later)
  if v_expires is not null and v_expires <= p_now and not (v_ref is not distinct from p_ref and v_claimed is not null and v_claimed < v_expires) then
    return 'expired';
  end if;
  if not exists (select 1 from public.orders o where o.order_key = p_order_key and o.truck_id = v_truck) then return 'wrong_order'; end if;
  if exists (select 1 from public.loyalty_rewards r where r.redeemed_order_key = p_order_key) then return 'order_used'; end if;
  update public.loyalty_rewards r set redeemed_at = p_now, redeemed_order_key = p_order_key, claimed_at = null, claim_ref = null where r.id = p_reward_id;
  update public.loyalty_cards c set last_redeemed_at = greatest(coalesce(c.last_redeemed_at, p_now), p_now) where c.id = v_card;
  return 'redeemed';
end
$$;

-- ── loyalty_restore_reward: a fully refunded or cancelled order gives the reward it used back ─────────────────────────────────
create or replace function public.loyalty_restore_reward(p_order_key uuid, p_now timestamptz)
returns table (out_result text, out_reward_id uuid)
language plpgsql security invoker set search_path = public as $$
declare
  v_id uuid;
begin
  select r.id into v_id from public.loyalty_rewards r where r.redeemed_order_key = p_order_key for update;
  if v_id is null then return query select 'none'::text, null::uuid; return; end if;
  update public.loyalty_rewards r set redeemed_at = null, redeemed_order_key = null, claimed_at = null, claim_ref = null, restored_at = p_now
    where r.id = v_id;
  return query select 'restored'::text, v_id;
end
$$;

revoke all on function public.loyalty_apply_stamp_2(text, text, uuid, text, timestamptz, integer, text, text, uuid, text, integer, integer, text, timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function public.loyalty_claim_reward(uuid, text, timestamptz) from public, anon, authenticated;
revoke all on function public.loyalty_release_claim(uuid, text) from public, anon, authenticated;
revoke all on function public.loyalty_redeem_reward_2(uuid, uuid, text, timestamptz) from public, anon, authenticated;
revoke all on function public.loyalty_restore_reward(uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.loyalty_apply_stamp_2(text, text, uuid, text, timestamptz, integer, text, text, uuid, text, integer, integer, text, timestamptz, timestamptz) to service_role;
grant execute on function public.loyalty_claim_reward(uuid, text, timestamptz) to service_role;
grant execute on function public.loyalty_release_claim(uuid, text) to service_role;
grant execute on function public.loyalty_redeem_reward_2(uuid, uuid, text, timestamptz) to service_role;
grant execute on function public.loyalty_restore_reward(uuid, timestamptz) to service_role;

-- ── SELF-CHECK: the new functions against this schema, inside a sub-transaction that is ALWAYS rolled back ────────────────────
-- Reads six of test-truck's existing orders only to satisfy the foreign keys (no order is changed). Fails the WHOLE migration if any
-- answer is wrong; every row it writes is undone, so the loyalty tables are exactly as they were afterwards.
do $selfcheck$
declare
  k uuid[]; t constant text := 'test-truck'; key constant text := repeat('b', 64); r record; v text; v_reward uuid; v_card uuid; n integer;
begin
  select array_agg(order_key) into k from (select o.order_key from public.orders o where o.truck_id = t order by o.created_at limit 6) s;
  if coalesce(array_length(k, 1), 0) < 6 then raise notice 'loyalty-2 self-check SKIPPED: test-truck has fewer than 6 orders'; return; end if;
  begin
    -- target 3: first stamp at visit e:A
    select * into r from public.loyalty_apply_stamp_2(t, key, k[1], 'e:A', now(), 3, '12m', 'free_item', gen_random_uuid(), 'Margherita', null, 900, 'Free Margherita', now(), now());
    if r.out_result <> 'stamped' or r.out_stamps <> 1 or r.out_target <> 3 or r.out_reward_id is not null then raise exception 'selfcheck: first stamp → %', r; end if;
    v_card := r.out_card_id;
    -- a second order at the SAME visit earns nothing
    select * into r from public.loyalty_apply_stamp_2(t, key, k[2], 'e:A', now(), 3, '12m', 'free_item', null, null, null, null, 'x', now(), now());
    if r.out_result <> 'same_visit' or r.out_stamps <> 1 then raise exception 'selfcheck: same visit → %', r; end if;
    -- the same order again
    select * into r from public.loyalty_apply_stamp_2(t, key, k[1], 'e:B', now(), 3, '12m', 'free_item', null, null, null, null, 'x', now(), now());
    if r.out_result <> 'duplicate' then raise exception 'selfcheck: same order → %', r; end if;
    -- raised to 5: this card keeps 3; second stamp at visit e:B
    select * into r from public.loyalty_apply_stamp_2(t, key, k[2], 'e:B', now(), 5, '12m', 'free_item', null, null, null, null, 'x', now(), now());
    if r.out_result <> 'stamped' or r.out_stamps <> 2 or r.out_target <> 3 then raise exception 'selfcheck: raised target kept → %', r; end if;
    -- lowered to 2 with 2 already: the reward comes with the next stamp (2+1 ≥ 2), one reward, 1 left; next card target 2; no expiry
    select * into r from public.loyalty_apply_stamp_2(t, key, k[3], 'd:2026-12-25', now(), 2, 'none', 'free_item', '00000000-0000-4000-8000-000000000001', 'Margherita', null, 900, 'Free Margherita', now() + interval '1 hour', now());
    if r.out_result <> 'stamped' or r.out_stamps <> 1 or r.out_target <> 2 or r.out_reward_id is null then raise exception 'selfcheck: lowered target → %', r; end if;
    v_reward := r.out_reward_id;
    select count(*) into n from public.loyalty_rewards where id = v_reward and expires_at is null and stamps_used = 2 and reward_label = 'Free Margherita'
      and reward_value_minor = 900 and reward_item_name = 'Margherita' and notify_due_at is not null;
    if n <> 1 then raise exception 'selfcheck: the reward''s terms were not copied'; end if;
    -- claim, a second checkout is refused, redeem with the claim, then a full refund gives it back
    v := public.loyalty_claim_reward(v_reward, 'checkout-1', now());
    if v <> 'claimed' then raise exception 'selfcheck: claim → %', v; end if;
    v := public.loyalty_claim_reward(v_reward, 'checkout-2', now());
    if v <> 'claimed_elsewhere' then raise exception 'selfcheck: second claim → %', v; end if;
    v := public.loyalty_redeem_reward_2(v_reward, k[4], 'checkout-2', now());
    if v <> 'claimed_elsewhere' then raise exception 'selfcheck: redeem by the other checkout → %', v; end if;
    v := public.loyalty_redeem_reward_2(v_reward, k[4], 'checkout-1', now());
    if v <> 'redeemed' then raise exception 'selfcheck: redeem → %', v; end if;
    select count(*) into n from public.loyalty_cards where id = v_card and last_redeemed_at is not null;
    if n <> 1 then raise exception 'selfcheck: last_redeemed_at not set'; end if;
    v := public.loyalty_redeem_reward_2(v_reward, k[5], 'checkout-1', now());
    if v <> 'already_redeemed' then raise exception 'selfcheck: redeem twice → %', v; end if;
    select * into r from public.loyalty_restore_reward(k[4], now());
    if r.out_result <> 'restored' or r.out_reward_id <> v_reward then raise exception 'selfcheck: restore → %', r; end if;
    v := public.loyalty_redeem_reward_2(v_reward, k[5], 'checkout-3', now());
    if v <> 'redeemed' then raise exception 'selfcheck: redeem after restore → %', v; end if;
    -- release: a claim by another ref is not released
    v := public.loyalty_release_claim(v_reward, 'checkout-9');
    if v <> 'none' then raise exception 'selfcheck: release → %', v; end if;
    -- expiry 3 months is stamped on the reward (earned 4 months ago → expired; claim refused)
    select * into r from public.loyalty_apply_stamp_2(t, key, k[6], 'e:C', now(), 2, '3m', 'amount_off', null, null, 250, null, '£2.50 off', null, now() - interval '4 months');
    if r.out_result <> 'stamped' or r.out_reward_id is null then raise exception 'selfcheck: amount reward → %', r; end if;
    v := public.loyalty_claim_reward(r.out_reward_id, 'checkout-4', now());
    if v <> 'expired' then raise exception 'selfcheck: an expired reward → %', v; end if;
    select count(*) into n from public.loyalty_cards where truck_id = t and customer_key = key;
    if n <> 1 then raise exception 'selfcheck: % cards for one customer', n; end if;
    raise exception 'LOYALTY2_SELFCHECK_OK';
  exception when others then
    if sqlerrm <> 'LOYALTY2_SELFCHECK_OK' then raise; end if;
    raise notice 'loyalty-2 self-check passed (every row it wrote was rolled back)';
  end;
end
$selfcheck$;

commit;
notify pgrst, 'reload schema';

-- Verify (read-only):
--   select loyalty_enabled from platform_switches;   -- false
--   select column_name from information_schema.columns where table_name in ('truck_loyalty_settings','loyalty_cards','loyalty_stamps','loyalty_rewards') order by table_name, ordinal_position;
--   select proname, proacl from pg_proc where proname like 'loyalty_%' order by proname;
