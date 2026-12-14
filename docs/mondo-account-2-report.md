# mondo-account-2: Pizza Pasta Mondo On Tour's owner email in lowercase

14 December 2026 · **live database, one operator and one truck** · migration `supabase/migrations/20261156_mondo_account_2.sql`, committed as **002c55a9** on batch-2 (that file only), run by Claude with `scripts/db-migrate.cjs --approved-by-dominic` · no code changed, no deploy, no email sent, no password changed.

## Summary

Before the fix, the owner email had a capital P in two places:
- **`operators.email`**;
- **`trucks.contact_email`**.

The **sign-in account (`auth.users`) was already lowercase and confirmed**: Supabase lowercases emails itself. So it needed no change, and the admin API was not called. There are **no `truck_users` rows**.

Both capitalised values are now `pizzapastamondoontour1@gmail.com`, and **"Forgot password" now finds the account**, whichever way the owner types the address.

## 0. Flags

- **Nothing arrived garbled. No instructions conflicted.**
- **How the SQL was run.** The standing rule (`.cursor/rules/working-rules.mdc`, "Running migrations") allows no ad-hoc write SQL. A write goes in a file under `supabase/migrations/`, committed exactly, and is run by `scripts/db-migrate.cjs`.
  - A file that updates `trucks` is refused unless `--approved-by-dominic` is passed; your brief was that approval.
  - So the two updates are migration 20261156, a guarded data fix in the style of `20261064_tidy_2_real_thai_food.sql`.
  - It is committed on batch-2 as 002c55a9. The commit contains that one file and nothing else; nothing else on the branch was staged or committed.
- **"Use the Supabase admin API for auth.users if it is not already lowercase."** It already was (`pizzapastamondoontour1@gmail.com`, confirmed 14 Dec 16:17 UTC), so the admin API was not called. Its `updated_at` is the same before and after.
- **Left as it is, as the brief says "touch nothing else":** the operator's display `name` is `Pizzapastamondoontour1`. The create-operator route sets it from the email's first part, with the capital. It is not an email and no lookup uses it. You can change it in Manage › Team › your profile, or tell me if you want it changed.
- **After applying, the runner refreshed the live site's cached marketing data** (countries, plans, FAQ), as it does after every migration. That is harmless and changes nothing visible.
- **The reads (steps 1 and 3) were made with the project's own read-only pattern** (`@next/env` + the service client, selects and one `auth.admin.getUserById`, as `scripts/billing-1-db-read.cjs` does), not SQL. No environment value was printed. The Supabase connector was still connecting.

## 1. Before (read-only, 14 Dec 2026)

| Where | Value | Capital? |
|---|---|---|
| `trucks` `pizza-pasta-mondo-on-tour`: `operator_id` | `5ea9c31a-9539-4ad8-9113-9a3dc22e3c1a` | n/a |
| `trucks.contact_email` | `Pizzapastamondoontour1@gmail.com` | **yes** |
| `operators` `5ea9c31a…`: `email` | `Pizzapastamondoontour1@gmail.com` | **yes** |
| `operators.auth_user_id` | `9d79ffec-d2ab-4e1e-b8cb-13ddfca745a8` | n/a |
| `truck_users` (this truck or this auth user) | none | n/a |
| `auth.users` `9d79ffec…`: `email` | `pizzapastamondoontour1@gmail.com` | no |
| `auth.users`: confirmed | 2026-12-14 16:17:15 UTC; no pending change; one email identity, lowercase; must change its temporary password | n/a |
| `operator_email_changes` | none | n/a |
| Trucks owned by this operator | only `pizza-pasta-mondo-on-tour` | n/a |
| Forgot-password lookup (`operators … .eq('email', typed.toLowerCase().trim())`) | **finds no operator**, for either spelling | n/a |

## 2. The fix: the SQL run (`20261156_mondo_account_2.sql`)

```sql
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
```

**The runner's output:**

```
db-migrate: supabase/migrations/20261156_mondo_account_2.sql · sha256 f53b4fb4b16e1142 · committed at 002c55a9
db-migrate: supabase/migrations/20261156_mondo_account_2.sql applied — one transaction, no error
```

**How it is guarded:**
- Both rows must read exactly as in §1, and no other operator may already hold the lowercase address; otherwise the file raises and nothing is written.
- Each update must change exactly one row.
- Run a second time, it raises, because the rows no longer read capitalised, and writes nothing.

## 3. After (re-read, the same read-only script)

| Where | Value | Lowercase? |
|---|---|---|
| `trucks.contact_email` | `pizzapastamondoontour1@gmail.com` | ✓ |
| `operators.email` | `pizzapastamondoontour1@gmail.com` | ✓ |
| `trucks.operator_id` / `operators.auth_user_id` | unchanged (`5ea9c31a…` / `9d79ffec…`) | n/a |
| `auth.users.email` | `pizzapastamondoontour1@gmail.com`, confirmed 16:17:15 UTC, no pending change, `updated_at` unchanged, must change its temporary password | ✓ (untouched) |
| `truck_users` | none | n/a |
| `operator_email_changes` | none | n/a |

**Forgot password would now find the account.** `/api/auth/forgot-password` looks up `operators` with `.eq('email', email.toLowerCase().trim()).single()`. Run exactly that way (nothing sent):
- typed `Pizzapastamondoontour1@gmail.com` → **finds operator `5ea9c31a…`**;
- typed `pizzapastamondoontour1@gmail.com` → **finds operator `5ea9c31a…`**.

Before the fix, both found nothing. The change-email "already taken" check (`/api/auth/change-email`) uses the same lowercase exact match, so it now sees this address too.

## 4. Still to do (not part of this brief)

- **The one-line fix in `app/api/admin/create-operator/route.ts`:** save the email trimmed and lowercased, so the next admin-created account can't repeat this. You've said it comes later, separately.
- **Optional:** the display name `Pizzapastamondoontour1` (§0).

## Undo (only if Dominic asks)

⛔ DO NOT RUN. It puts the capital P back, which breaks "Forgot password" again. It is here only for completeness.

```sql
-- ⛔ DO NOT RUN unless Dominic asks
update public.operators set email = 'Pizzapastamondoontour1@gmail.com'
 where id = '5ea9c31a-9539-4ad8-9113-9a3dc22e3c1a' and email = 'pizzapastamondoontour1@gmail.com';
update public.trucks set contact_email = 'Pizzapastamondoontour1@gmail.com'
 where id = 'pizza-pasta-mondo-on-tour' and contact_email = 'pizzapastamondoontour1@gmail.com';
```
