-- 20261159_partner_code_admin_1.sql — partner-code-admin-1 (15 December 2026, docs/partner-code-admin-1-report.md): Admin can attach,
-- change or remove a truck's partner code, and every change is recorded.
--
-- WHY. trucks.referred_partner_code_id decides who earns commission (lib/partner-commission.ts). It was set only by the signup
-- wizard, and partners-2's trigger (trucks_referred_code_immutable) refuses any change once set. So a truck set up by hand in Admin
-- could never be attributed to the partner who brought it, and a wrong code could never be corrected.
--
--   1. NEW public.truck_partner_code_changes — one row per admin change: the truck, the old and new code (ids AND their text and
--      partner as they stood, so the row still answers a commission question after a code is renamed), who, when, an optional note.
--   2. NEW public.admin_set_truck_partner_code(truck, new code or null, the code the admin SAW, who, note) — the ONLY way to change
--      or remove a set code: in ONE transaction it locks the truck row, refuses if the code changed since Admin read it, sets the
--      column and writes the log row. Attribution only: it applies no deal and records no redemption, so it never counts toward a
--      code's max uses (uses = partner_code_redemptions, which only signup writes).
--   3. The trigger now lets a change through only while that function is running (a transaction-local flag it sets and clears
--      around its own UPDATE). Every other change to a set code is still refused, exactly as before.
--   4. A SELF-TEST runs inside this migration and is rolled back (nothing it writes stays): see the end of the file.
--
-- Server only: the table has RLS on and no policies; both functions are revoked from public, anon and authenticated.
-- Additive: no existing row is changed (no truck has a partner code today).
begin;

-- ── 1 · the change log ───────────────────────────────────────────────────────────────────────────────────────────────────
create table if not exists public.truck_partner_code_changes (
  id           uuid primary key default gen_random_uuid(),
  truck_id     text references public.trucks(id) on delete set null,
  truck_name   text,
  old_code_id  uuid references public.partner_codes(id) on delete set null,
  new_code_id  uuid references public.partner_codes(id) on delete set null,
  old_code     text,
  new_code     text,
  old_partner  text,
  new_partner  text,
  changed_by   uuid references public.operators(id) on delete set null,
  changed_at   timestamptz not null default now(),
  source       text not null default 'admin' check (source in ('admin')),
  note         text check (note is null or length(note) <= 500),
  check (old_code_id is distinct from new_code_id or old_code is distinct from new_code)
);
create index if not exists truck_partner_code_changes_truck_idx on public.truck_partner_code_changes (truck_id, changed_at desc);
create index if not exists truck_partner_code_changes_new_code_idx on public.truck_partner_code_changes (new_code_id) where new_code_id is not null;
alter table public.truck_partner_code_changes enable row level security;
revoke all on public.truck_partner_code_changes from anon, authenticated;
comment on table public.truck_partner_code_changes is
  'partner-code-admin-1: every Admin change to trucks.referred_partner_code_id (attach, change, remove): who, when, old and new code. Server only.';

-- ── 2 · the trigger: a set code changes only through admin_set_truck_partner_code ─────────────────────────────────────────
create or replace function public.trucks_referred_code_immutable() returns trigger language plpgsql as $$
begin
  if old.referred_partner_code_id is not null and new.referred_partner_code_id is distinct from old.referred_partner_code_id
     and coalesce(current_setting('hatchgrab.partner_code_admin_change', true), '') <> 'on' then
    raise exception 'trucks.referred_partner_code_id is set once at signup; only Admin can change it (admin_set_truck_partner_code) (truck %)', old.id
      using errcode = 'check_violation';
  end if;
  return new;
end $$;
revoke all on function public.trucks_referred_code_immutable() from public, anon, authenticated;
comment on column public.trucks.referred_partner_code_id is
  'The partner code this truck is attributed to (commission). Set at signup, or by Admin through admin_set_truck_partner_code (logged in truck_partner_code_changes); any other change is refused by a trigger.';

-- ── 3 · the one admin path ───────────────────────────────────────────────────────────────────────────────────────────────
create or replace function public.admin_set_truck_partner_code(
  p_truck_id text, p_new_code_id uuid, p_expected_old_code_id uuid, p_changed_by uuid, p_note text default null
) returns jsonb language plpgsql set search_path = public, pg_temp as $$
declare
  v_truck record;
  v_old_code text; v_old_partner text; v_new_code text; v_new_partner text;
  v_log uuid;
  v_at timestamptz;
begin
  select id, name, referred_partner_code_id into v_truck from public.trucks where id = p_truck_id for update;
  if not found then
    raise exception 'partner-code-admin: no truck %', p_truck_id using errcode = 'no_data_found';
  end if;
  if v_truck.referred_partner_code_id is distinct from p_expected_old_code_id then
    raise exception 'partner-code-admin: stale — the truck''s code changed since it was read' using errcode = 'serialization_failure';
  end if;
  if v_truck.referred_partner_code_id is not distinct from p_new_code_id then
    return jsonb_build_object('changed', false);
  end if;
  if p_new_code_id is not null then
    select c.code, o.name into v_new_code, v_new_partner from public.partner_codes c join public.partner_orgs o on o.id = c.partner_id where c.id = p_new_code_id;
    if not found then
      raise exception 'partner-code-admin: no partner code %', p_new_code_id using errcode = 'no_data_found';
    end if;
  end if;
  if v_truck.referred_partner_code_id is not null then
    select c.code, o.name into v_old_code, v_old_partner from public.partner_codes c join public.partner_orgs o on o.id = c.partner_id where c.id = v_truck.referred_partner_code_id;
  end if;

  perform set_config('hatchgrab.partner_code_admin_change', 'on', true);
  update public.trucks set referred_partner_code_id = p_new_code_id where id = p_truck_id;
  perform set_config('hatchgrab.partner_code_admin_change', 'off', true);

  insert into public.truck_partner_code_changes (truck_id, truck_name, old_code_id, new_code_id, old_code, new_code, old_partner, new_partner, changed_by, note)
  values (p_truck_id, v_truck.name, v_truck.referred_partner_code_id, p_new_code_id, v_old_code, v_new_code, v_old_partner, v_new_partner,
          p_changed_by, nullif(left(btrim(coalesce(p_note, '')), 500), ''))
  returning id, changed_at into v_log, v_at;
  return jsonb_build_object('changed', true, 'log_id', v_log, 'changed_at', v_at);
end $$;
revoke all on function public.admin_set_truck_partner_code(text, uuid, uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.admin_set_truck_partner_code(text, uuid, uuid, uuid, text) to service_role;
comment on function public.admin_set_truck_partner_code(text, uuid, uuid, uuid, text) is
  'partner-code-admin-1: Admin attaches / changes / removes a truck''s partner code (attribution only — no deal, no redemption, no use counted) and logs it, in one transaction.';

-- ── 4 · SELF-TEST (rolled back: nothing below stays) ─────────────────────────────────────────────────────────────────────
-- Uses the test truck test-truck-2 ("Test Truck", GB) only if it exists and has no code, and a throw-away partner and two codes.
-- Proves: attach logs; a plain UPDATE of a set code is still refused; change and remove go through the function and log; a stale
-- expected code is refused; the flag never outlives the function. Then raises a marker to roll every write back.
do $$
declare
  v_org uuid; v_a uuid; v_b uuid; v_caught boolean; v_n int; v_code uuid; v_flag text;
begin
  if not exists (select 1 from public.trucks where id = 'test-truck-2' and referred_partner_code_id is null) then
    raise notice 'partner-code-admin-1 self-test skipped (no clean test-truck-2)';
    return;
  end if;
  begin
    insert into public.partner_orgs (name) values ('partner-code-admin-1 self-test (rolled back)') returning id into v_org;
    insert into public.partner_codes (code, partner_id, deal_type, deal_value, pct_year1, pct_year2) values ('PCA1-SELFTEST-A', v_org, 'extra_trial_months', 1, 0, 0) returning id into v_a;
    insert into public.partner_codes (code, partner_id, deal_type, deal_value, pct_year1, pct_year2, valid_until, max_uses) values ('PCA1-SELFTEST-B', v_org, 'extra_trial_months', 1, 0, 0, '2020-01-01', 1) returning id into v_b;

    perform public.admin_set_truck_partner_code('test-truck-2', v_a, null, null, 'self-test attach');
    select referred_partner_code_id into v_code from public.trucks where id = 'test-truck-2';
    if v_code is distinct from v_a then raise exception 'pca1 self-test FAILED: attach did not set the code'; end if;

    v_caught := false;
    begin
      update public.trucks set referred_partner_code_id = v_b where id = 'test-truck-2';
    exception when check_violation then v_caught := true;
    end;
    if not v_caught then raise exception 'pca1 self-test FAILED: a plain UPDATE changed a set code'; end if;

    perform public.admin_set_truck_partner_code('test-truck-2', v_b, v_a, null, 'self-test change (expired, used-up code)');
    select referred_partner_code_id into v_code from public.trucks where id = 'test-truck-2';
    if v_code is distinct from v_b then raise exception 'pca1 self-test FAILED: change did not set the new code'; end if;

    v_caught := false;
    begin
      perform public.admin_set_truck_partner_code('test-truck-2', null, v_a, null, null);
    exception when serialization_failure then v_caught := true;
    end;
    if not v_caught then raise exception 'pca1 self-test FAILED: a stale expected code was not refused'; end if;

    v_flag := coalesce(current_setting('hatchgrab.partner_code_admin_change', true), '');
    if v_flag = 'on' then raise exception 'pca1 self-test FAILED: the admin flag outlived the function'; end if;

    perform public.admin_set_truck_partner_code('test-truck-2', null, v_b, null, 'self-test remove');
    select referred_partner_code_id into v_code from public.trucks where id = 'test-truck-2';
    if v_code is not null then raise exception 'pca1 self-test FAILED: remove did not clear the code'; end if;

    select count(*) into v_n from public.truck_partner_code_changes where truck_id = 'test-truck-2'
      and ((old_code_id is null and new_code = 'PCA1-SELFTEST-A') or (old_code = 'PCA1-SELFTEST-A' and new_code = 'PCA1-SELFTEST-B')
           or (old_code = 'PCA1-SELFTEST-B' and new_code_id is null));
    if v_n <> 3 then raise exception 'pca1 self-test FAILED: expected 3 log rows, found %', v_n; end if;

    if exists (select 1 from public.partner_code_redemptions where code_id in (v_a, v_b)) then
      raise exception 'pca1 self-test FAILED: an admin change recorded a redemption (a use)';
    end if;

    raise exception 'pca1-selftest-passed';
  exception when raise_exception then
    if sqlerrm <> 'pca1-selftest-passed' then raise; end if;
    raise notice 'partner-code-admin-1 self-test passed (all of its writes rolled back)';
  end;
end $$;

commit;
