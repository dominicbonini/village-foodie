# partner-code-admin-1 — a truck's partner code in Admin › Trucks › Edit

15 December 2026 · branch batch-2 · **not deployed, code not committed** (only the migration file is committed: 2ff66485, on its own, as db-migrate requires).

**Status in one line:** the feature is built and checked (41/41 logic checks, 36/36 screen checks at 1512 and 1920). **Migration 20261159 was RUN on the live database on 15 December 2026, with your approval (`--approved-by-dominic`).** Its self-test passed and the read-only check is clean (§1b). The code is not deployed.

Step 0: emails-i18n-1 had finished (its report was written; tsc was clean; no half-finished edits). Nothing in the brief was garbled, and no instructions contradicted each other.

---

## 1. The decision (approved 15 December 2026)

`scripts/db-migrate.cjs` stops on any file that updates a protected table, and `trucks` is one: "updates/deletes a protected table — STOP and ask Dominic first (then pass --approved-by-dominic)". I did not work around it. The file contains `update public.trucks` in two places:

1. **Inside the new admin function** `admin_set_truck_partner_code`. This is the one statement that will set `trucks.referred_partner_code_id` when you press Save in Admin. It changes only that column, of the one truck you are editing.
2. **Inside the migration's self-test**, run on `test-truck-2` ("Test Truck", GB). It runs only if that truck exists and has no code. It attaches, changes and removes two throw-away codes of a throw-away partner, checks the log and the refusals, then **rolls the whole test back** with a deliberate exception that is caught. Nothing from the test is left behind: not the partner, not the codes, not the log rows, not the truck change.

When the migration runs, **no existing row changes.** It adds one table and one function, and it replaces the trigger function.

To run it once you approve:

```
npx -y -p pg@8.13.1 node --env-file=.env.local scripts/db-migrate.cjs supabase/migrations/20261159_partner_code_admin_1.sql --approved-by-dominic
```

**Order matters: run the migration before the code is deployed.** If the code goes out first, the Partner code box shows "The partner code history could not be read (…)" and Save fails with a clear error. Nothing breaks elsewhere, because the Partners ledger reads the new table best-effort and ignores its absence.

## 1b. The run (15 December 2026)

```
npx -y -p pg@8.13.1 node --env-file=.env.local scripts/db-migrate.cjs supabase/migrations/20261159_partner_code_admin_1.sql --approved-by-dominic
db-migrate: supabase/migrations/20261159_partner_code_admin_1.sql · sha256 6cb1adcf8797afb8 · committed at 2ff66485
  notice: partner-code-admin-1 self-test passed (all of its writes rolled back)
db-migrate: … applied — one transaction, no error
db-migrate: revalidate: https://www.hatchgrab.com refreshed marketing-countries, marketing-plans, marketing-faq
```

**Read-only check afterwards** (pg, `begin transaction read only … rollback`):

| What | Result |
|---|---|
| `truck_partner_code_changes` exists, RLS on | yes |
| Its rows / policies / grants to anon or authenticated | 0 / 0 / none |
| `admin_set_truck_partner_code` can be run by | service_role only (anon and authenticated: no); `search_path = public, pg_temp` |
| Trigger `trucks_referred_code_immutable` | enabled; the function carries the admin flag |
| Self-test leftovers (partner org, PCA1-SELFTEST codes) | 0, 0 |
| test-truck-2's partner code | still null |
| Partner codes / redemptions / attributed trucks | 0 / 0 / 0 (unchanged) |

No existing row changed.

**Next:** deploy the code, then create a partner code before attaching one (§4).

---

## 2. What changed

### Admin › Trucks › Edit › "Partner code" (new box)
It sits in the truck's Edit pop-up, after "Promotional monthly price" and before "Feature overrides". The pop-up and the box are the same at 1512 and 1920; there is no new page.

- **Current:** shows the code (bold mono) · its partner · flags · the deal in words (for example "2 extra months free", "20% off Pro for 6 months") · how it was attached:
  - "Attached 15 Dec 2026 in Admin by you@…", or
  - "Attached at signup, 3 Nov 2026" (from the signup redemption), or
  - "Attached (date not recorded)".
  - With no code: **"None"**.
- **Attach a code / Change:** opens a picker:
  - a search box ("Search by code or partner") that matches the code or the partner's name, case-insensitive;
  - one row per code, showing its partner, its deal, its uses ("1 of 1 uses" / "0 uses"), "until 2026-01-31" if it has an end date, and "(current)" on the truck's own code;
  - an optional note ("why");
  - **Save partner code** / Cancel.
- **Remove:** asks first ("Remove TESTB? This truck stops counting toward Test Partner B's commission."), takes an optional note, then **Remove partner code**.
- **Under the field, always:** "Links this truck to the partner for commission. Doesn't apply the code's offer."
- **Last change:** for example "Last change: 15 Dec 2026, 14:19 · you@… · TESTA (Test Partner A) → TESTB (Test Partner B) — "Wrong partner…"".
- **Expired, used-up and switched-off codes can still be attached** (it's a correction, as the brief asks). They carry amber badges **EXPIRED**, **USED UP** or **SWITCHED OFF**, in the picker and on the current code. The end date counts as still valid on that day.
- **The box saves on its own**, the moment you press Save or Remove. It does not wait for the pop-up's main Save button. The 🤝 badge in the trucks table updates at once.
- **If someone else changed the code** after you opened the pop-up, Save is refused: "This truck's partner code was changed since you opened it. Close and reopen the truck to see it." Nothing is overwritten.

### Admin › Partners (the ledger)
- It already reads `trucks.referred_partner_code_id` live. A change therefore shows the next time a partner's drawer opens: the truck appears under the new code's card and disappears from the old one. The screenshots and the logic check (§3) both confirm this.
- **New:** in a code card's "Trucks", a truck attached in Admin reads "Test Kitchen (Admin, 15 Dec)". A truck from a signup reads as before.

### Database (migration 20261159; committed, not run)
- **New table `public.truck_partner_code_changes`:** one row per change. It records:
  - the truck (id and its name at the time);
  - the old and new code ids, with the code texts and partner names as they stood;
  - who made the change (`operators.id`) and when;
  - `source` = 'admin', and an optional note of up to 500 characters.

  RLS is on with no policies, so it is service role only.
- **New function `public.admin_set_truck_partner_code(truck, new code or null, expected old code, who, note)`.** In one transaction it:
  - locks the truck row;
  - refuses a stale read;
  - returns "no change" if the code is the same;
  - sets the column;
  - writes the log row.

  Only the service role can run it.
- **Trigger `trucks_referred_code_immutable`.** It still refuses every change to a code once one is set, **except** while that function is running: the function sets a transaction-local flag, and nothing else can set it from the app. Attaching to a truck with no code was already allowed (partners-2) and still is.

### Files
- **New:**
  - `lib/partner-code-admin.ts` — the rules: flags, search, last-change wording, types;
  - `lib/partner-code-admin-server.ts` — reads the view, calls the function, maps errors;
  - `app/api/admin/truck-partner-code/route.ts` — GET and POST, admin only;
  - `components/admin/TruckPartnerCode.tsx` — the box;
  - `scripts/partner-code-admin-1.cjs` — the check, registered in harnesses.json;
  - `scripts/partner-code-admin-1-screens.cjs` — by hand, registered under needs_a_browser;
  - `docs/partner-code-admin-1/` — 20 screenshots.
- **Changed:**
  - `app/(app)/admin/page.tsx` — the box is mounted, and the 🤝 badge's tooltip is reworded;
  - `lib/partner-commission.ts` — the ledger marks admin-attached trucks;
  - `components/admin/PartnerProgramme.tsx` — "(Admin, date)" in the code card;
  - `scripts/harnesses.json`.
- **Committed:** only `supabase/migrations/20261159_partner_code_admin_1.sql` (2ff66485).

---

## 3. Max uses: recommendation

**An admin attach should not count toward the code's max uses. That is how it is built, and I recommend keeping it.**

- **What counts today.** A code's uses are its rows in `partner_code_redemptions`. Only the signup wizard writes them (`recordRedemption`), and each row means "a truck signed up with this code and got its offer". An admin attach writes no redemption.
- **Why it shouldn't count:**
  - An admin attach is a correction or a record of who referred the truck. No customer used the offer, and the offer is not applied.
  - If it counted, fixing a mistake could use up a capped code and **block a real signup**. Moving a truck from code A to code B would also have to give A its use back, which is easy to get wrong.
  - A partner's commission doesn't depend on uses at all. It depends on which trucks hold the code (the ledger).
- **What you see instead.** Each code's uses are shown next to it in the picker ("1 of 1 uses"). The Partners code card's "Trucks" list shows every truck attributed to the code, admin-attached ones marked "(Admin, date)". So the difference between "used at signup" and "attributed by Admin" stays visible.
- **If you ever want it to count**, it's a small change: insert a redemption from the function. But you would then need to decide what happens to it when the code is changed or removed.

---

## 4. How you attach a code to a real truck by hand

**Once migration 20261159 is run and this code is deployed:**
1. Make sure the code exists: Admin › Partners › open the partner › "New code for …" › fill in › Save code. **Today there are no partner codes in the live database (0 codes, 0 redemptions, 0 attributed trucks)**, so you'll need to create one first.
2. Admin › Trucks › find the truck (for example Pizza Pasta Mondo On Tour) › **Edit**.
3. In **Partner code**, press **Attach a code**. Type part of the code or the partner's name, pick the row, and add a note if useful (for example "Set up by hand; referred by X").
4. Press **Save partner code**. The box shows the code, "Attached … in Admin by you", and the Last change line. The 🤝 badge appears in the table.
5. Check Admin › Partners › that partner: the truck is listed under the code with "(Admin, date)".

To correct it later, use **Change** (pick another code) or **Remove**. Each change is logged.

**The migration is now run; the box works once the code is deployed.** Until then there is no by-hand path that also writes the log. I did not run any write against a real truck, as the brief asked.

---

## 5. Testing and checks

**Live database (read-only check before the work):**
- 0 partner codes, 0 redemptions, 0 attributed trucks; the trigger is enabled.
- **There are no test partner codes to test with live.** Creating test partner organisations and codes on the live database risks the partner scheduler queuing them for outreach.
- So the live path is tested by the **migration's own self-test** (on test-truck-2, rolled back), which runs when you approve the migration. Its steps:
  - attach;
  - a plain UPDATE is refused;
  - change to an expired, used-up code;
  - a stale read is refused;
  - the flag doesn't leak out of the function;
  - remove;
  - 3 log rows are written;
  - no redemption is written.

  If any step fails, the migration stops and nothing is applied.

No real truck's code was touched, including Pizza Pasta Mondo On Tour and Pizzeria Gusto. App Tester was not used.

| Check | Result |
|---|---|
| `node scripts/partner-code-admin-1.cjs` (§1 rules and flags · §2 the view: none / signup / admin / unknown · §3 attach → change → remove through a stand-in of the SQL function, with stale, no-op and "no uses counted" · §4 the ledger moves A → B → none, "(Admin, date)" · §5–7 the migration text and the Admin wiring) | **41 passed, 0 failed** |
| Mutation test (the "(Admin, date)" marker disabled) | 2 checks failed as they should; the file was restored |
| `node scripts/partners-2.cjs` (the existing partner checks) | 78 passed, 0 failed |
| `scripts/migration-function-grants.cjs` | 14 passed, 0 failed |
| `npx tsc --noEmit` | clean |
| eslint on the new and changed files | clean |
| `node scripts/partner-code-admin-1-screens.cjs` (the real /admin page, Chromium, 1512×982 and 1920×1080) | **36 passed, 0 failed** |

**About the screenshots.**
- They show the real Admin page. Every /api answer comes from the script's fixtures, so nothing reached the database.
- One shared state drives both the Edit box and the Partners ledger, the same way the real route and `partnerLedger` both read the truck's column.
- The deal reads "20% off **pro**" in the shots only because the fixtures carry no plan catalogue. On the real page it reads "Pro".

Screenshots in `docs/partner-code-admin-1/`, each at both widths (`1512-…` and `1920-…`):

| # | Shows |
|---|---|
| 01 | "None" |
| 02 | The picker, searched "test partner b": TESTB shows EXPIRED and USED UP; TESTB-OLD shows SWITCHED OFF |
| 03 | TESTA attached, with "Attached … in Admin" and Last change |
| 04 | Partners › Test Partner A: TESTA lists the truck "(Admin, 15 Dec)", 0 uses |
| 05 | Changed to TESTB, still flagged, with Last change TESTA → TESTB |
| 06 | Partners › A: TESTA "none yet" |
| 07 | Partners › B: TESTB lists the truck |
| 08 | The remove confirmation |
| 09 | Removed: "None", with Last change TESTB → none |
| 10 | Partners › B: TESTB "none yet" |

**Dev server note.**
- Nothing was running on :3000 when I started, so I ran my own dev server briefly and stopped it afterwards.
- On :3000 it set off a reload loop: your open browser tab on /dev/landing-preview reconnected to it, and one Turbopack chunk was told to "restart" on every connect.
- I moved to :3100 and **cleared `.next/dev`** (4.8 GB of Turbopack cache that rebuilds itself), the usual remedy for a stale dev cache. The loop stopped.
- **Your next `npm run dev` will compile from cold** (the first page takes about 10 s). If the landing-preview tab is still looping, a refresh fixes it.

---

## 6. Notes

- **Commission years count from the truck's `created_at`, not from the attach date** (unchanged partners-2 rule). A truck made in March and attached in December is already in its commission year 1, nine months in.
- **Changing a code doesn't move a signup redemption.** If a truck signed up with code A (a redemption row, the offer applied) and is changed to B, A keeps that redemption and its use. The truck's commission then goes to B's partner. That is the deal history staying true, and the log row records the move.
- **The offer is never applied by this box.** Extra months, a discount or a fixed price stay with the existing trial and plan controls in the same pop-up.
- **Who made the change** is stored as `operators.id` and shown as that operator's email.
- **Admin only, so English** (as the rest of Admin). No message keys were added.

---

## 7. The migration (committed as 2ff66485, not run)

```sql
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
```

---

## Undo (only if Dominic asks)

Only relevant once the migration has been run. It drops the log, so do it only if the history isn't needed:

```sql
begin;
drop function if exists public.admin_set_truck_partner_code(text, uuid, uuid, uuid, text);
create or replace function public.trucks_referred_code_immutable() returns trigger language plpgsql as $$
begin
  if old.referred_partner_code_id is not null and new.referred_partner_code_id is distinct from old.referred_partner_code_id then
    raise exception 'trucks.referred_partner_code_id is set once at signup and never changed (truck %)', old.id
      using errcode = 'check_violation';
  end if;
  return new;
end $$;
revoke all on function public.trucks_referred_code_immutable() from public, anon, authenticated;
drop table if exists public.truck_partner_code_changes;
commit;
```

Codes already attached through Admin stay on their trucks. Undoing the migration doesn't detach them. The code side: revert the files listed in §2.
