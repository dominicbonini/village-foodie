-- 20261156_mondo_account_2.sql — mondo-account-2 (14 December 2026, docs/mondo-account-2-report.md): PIZZA PASTA MONDO ON TOUR'S
-- OWNER EMAIL IN LOWERCASE.
--
-- WHY: approved by Dominic (mondo-account-2 brief). The operator account was created in Admin with the pre-filled
-- 'Pizzapastamondoontour1@gmail.com' (capital P). operators.email is stored as typed, but /api/auth/forgot-password and
-- /api/auth/change-email look it up lowercased with an exact match, so "Forgot password" silently found no one
-- (docs/mondo-account-1-report.md §3). The sign-in account (auth.users) is already lowercase and confirmed — not touched here.
-- Run by Claude with scripts/db-migrate.cjs --approved-by-dominic (the trucks write is his explicit approval in the brief).
-- GUARD: operator 5ea9c31a-… (auth user 9d79ffec-…) and truck 'pizza-pasta-mondo-on-tour' are changed only if they read exactly
-- as on 14 Dec 2026 (the capitalised address, the truck owned by that operator) and no other operator already holds the
-- lowercase address. Otherwise it raises and changes nothing. Only operators.email and trucks.contact_email of those two rows are
-- written; no other column, no other row. Run twice, the second run raises (the rows no longer read capitalised) — nothing written.

begin;

do $$
declare matched integer; changed integer;
begin
  select count(*) into matched from public.operators
   where id = '5ea9c31a-9539-4ad8-9113-9a3dc22e3c1a' and auth_user_id = '9d79ffec-d2ab-4e1e-b8cb-13ddfca745a8'
     and email = 'Pizzapastamondoontour1@gmail.com';
  if matched <> 1 then
    raise exception 'mondo-account-2: operator 5ea9c31a does not read email = Pizzapastamondoontour1@gmail.com — stop and show Dominic the row';
  end if;

  select count(*) into matched from public.trucks
   where id = 'pizza-pasta-mondo-on-tour' and operator_id = '5ea9c31a-9539-4ad8-9113-9a3dc22e3c1a'
     and contact_email = 'Pizzapastamondoontour1@gmail.com';
  if matched <> 1 then
    raise exception 'mondo-account-2: truck pizza-pasta-mondo-on-tour does not read operator 5ea9c31a + contact_email = Pizzapastamondoontour1@gmail.com — stop';
  end if;

  select count(*) into matched from public.operators
   where lower(email) = 'pizzapastamondoontour1@gmail.com' and id <> '5ea9c31a-9539-4ad8-9113-9a3dc22e3c1a';
  if matched <> 0 then
    raise exception 'mondo-account-2: another operator already holds pizzapastamondoontour1@gmail.com — stop';
  end if;

  update public.operators set email = 'pizzapastamondoontour1@gmail.com'
   where id = '5ea9c31a-9539-4ad8-9113-9a3dc22e3c1a' and email = 'Pizzapastamondoontour1@gmail.com';
  get diagnostics changed = row_count;
  if changed <> 1 then
    raise exception 'mondo-account-2: expected to change exactly 1 operator, changed %', changed;
  end if;

  update public.trucks set contact_email = 'pizzapastamondoontour1@gmail.com'
   where id = 'pizza-pasta-mondo-on-tour' and contact_email = 'Pizzapastamondoontour1@gmail.com';
  get diagnostics changed = row_count;
  if changed <> 1 then
    raise exception 'mondo-account-2: expected to change exactly 1 truck, changed %', changed;
  end if;
end $$;

commit;
