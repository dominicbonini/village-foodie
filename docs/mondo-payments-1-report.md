# mondo-payments-1: why Mondo's Payments tab says "Unauthorised"

29 December 2026. The live database was only read; nothing was written to it. Nothing was deployed or pushed, no browser or dev server was used, and nothing is left running. Pizza Pasta Mondo On Tour was never signed in as, tested against or triggered.

## Summary

**Cause: a bug in the app, not in Mondo's account.**
- Mondo was signed in correctly, as the truck's real owner, in the **iPhone app**.
- The app proves who you are with a token sent in a header (a "Bearer" token), because it has no website cookie.
- Manage accepts that header, so it showed Mondo the owner's Payments tab.
- The payments route (`app/api/stripe/connect`) only looked at the website cookie. So it refused the owner, and the tab showed "Only the truck's owner…" over a button that answered "Unauthorised".
- On the website (Safari, or a computer) the same account works.

**What I did:**
- **Data fix:** none needed. The owner, the operator row and the sign-in account all match, and there's no second account. **No migration file was written.**
- **Code fix:** on the new branch `hotfix/payments-owner-message`, made from `origin/main` (33f540c3), as one commit, **87873c90**.
  - The app's token is now accepted.
  - There's no button under a refusal.
  - A refusal now says "Only the owner (piz•••1@gmail.com) can set up payments. Sign in with that email."
  - The new string is translated in all 60 language files that carry the Payments wording.
- **batch-2:** the same commit is cherry-picked as **f2084fb1**.
- Not pushed, not deployed.
- **Checks:** none of the payments or onboarding checks has a new failure.

## 0. Flags

- **Nothing arrived garbled, and no instructions contradicted each other.**
- **I went one step beyond the two code fixes you listed.**
  - Hiding the button and naming the owner would only have made the refusal clearer. Mondo still couldn't have set up payments in the app.
  - So the hotfix also makes the route accept the app's token, using the same check Manage already uses (§4c, item 1).
  - That is what makes the hotfix fix Mondo's problem. Say if you want it split out.
- **The refusal now names the owner, shortened. This reverses an older deliberate choice.**
  - The tab's comment said "IT NAMES NEITHER THE OWNER NOR THE ACCOUNT", so that whoever holds the link learns nothing about the owner.
  - I kept that protection where it matters: the route's answer names no one, so the link token alone still reveals nothing.
  - The tab takes the owner's email from `GET /api/manage`, which already sends it, in full, only to someone signed in with access to this truck (Manage › Team shows it today). It then shows it shortened.
- **The new check can't run in the automatic sweep.**
  - `scripts/payments-owner-message.cjs` has to name the Stripe route, and the sweep refuses any file that names the payment provider.
  - It's registered with `legal-languages-1-payments.cjs` in the `names_payment_provider` group, and run by hand.
- **The app picks up the fix with the website deploy.**
  - The iPhone app is a shell around the live site (`capacitor.config.ts`, `server.url`).
  - So deploying the hotfix fixes the app too. No App Store release is needed.

## 1. The code (origin/main = what's live)

### (a) The permission box

`components/manage/PaymentsTab.tsx` shows the box "Only the truck's owner can set up payments" (`managePayments.permission.*`) when its opening read fails with a 403. That read is `POST /api/stripe/connect {action:'status'}`, and a 403 sets `permissionError = 'not_permitted'`.

### (b) Why the button still shows

- The button shows when `state === 'not_connected' && !isAdminViewer`.
- `state` is worked out from `status`. After a 403, `status` stays empty, and an empty status counts as **not connected**.
- `isAdminViewer` is `status?.viewer === 'platform_admin'`, which is false when status is empty.
- **So a refusal produced both the box and the button.**
- Pressing it calls `create_account`. The same check refuses again, and the toast shows the route's text as it came: `Unauthorised`.

### (c) The route's "Unauthorised"

`app/api/stripe/connect/route.ts`: `ctx = requireOwner(token) ?? requirePlatformAdmin(token, req)`. If both return nothing, the route answers `403 {error:'Unauthorised', code:'NOT_PERMITTED'}`.

**`requireOwner`:**
1. Finds the truck by `dashboard_token`.
2. Requires `trucks.operator_id` to be set.
3. Gets the signed-in user with `createSupabaseServerClient().auth.getUser()`. That reads **the website cookie only.**
4. Finds `operators` where `auth_user_id = user.id`.
5. Requires `operators.id === trucks.operator_id`.
- `truck_users` roles are deliberately ignored: payments are for the owner, not for members.
- Emails are not compared at any step, so upper or lower case plays no part.

**`requirePlatformAdmin`:** `verifyAdmin(req)` (`operators.is_admin`). This does read the app's token, but Mondo isn't an admin.

**Who Manage counts as owner is decided differently.**
- `GET /api/manage` → `lib/truck-access.ts` `resolveCallerId` reads the **cookie, then the app's `Authorization: Bearer` token**. Then:
  - admin → owner;
  - `operators.id === trucks.operator_id` → owner;
  - otherwise the `truck_users` role.
- The page shows the Payments tab for `userRole === 'owner'`.

**So the box and the button appear together whenever Manage says "owner" but the payments route doesn't:**
1. **The truck's owner using the app.** The app's session lives in Capacitor Preferences and is sent as a Bearer token (`lib/native/session.ts`), with no cookie. Billing, Documents and Delete account all send it with `nativeAuthHeader()`, but **PaymentsTab didn't**, and the route wouldn't have read it anyway. **This is Mondo's case.**
2. Someone whose `truck_users` role is 'owner' but who isn't `trucks.operator_id` (not the case here: Mondo has no `truck_users` rows).

## 2. The data (read-only, Supabase connector)

**The truck and its owner:**

```sql
select t.id, t.name, t.slug, t.operator_id, t.contact_email, t.active, t.plan,
  o.id as op_id, o.email as op_email, o.auth_user_id as op_auth, o.is_admin, o.name as op_name,
  o.stripe_account_id is not null as has_stripe_acct, o.stripe_charges_enabled, o.stripe_account_livemode, o.stripe_account_synced_at
from trucks t left join operators o on o.id = t.operator_id
where t.id ilike '%mondo%' or t.name ilike '%mondo%' or t.slug ilike '%mondo%';
```

| Field | Value |
|---|---|
| truck | `pizza-pasta-mondo-on-tour` ("Pizza pasta mondo on tour"), active, plan `trial` (the only match) |
| `trucks.operator_id` | `5ea9c31a-9539-4ad8-9113-9a3dc22e3c1a` |
| `trucks.contact_email` | `pizzapastamondoontour1@gmail.com` |
| owner `operators` row | id `5ea9c31a…`, email `pizzapastamondoontour1@gmail.com`, auth user `9d79ffec-d2ab-4e1e-b8cb-13ddfca745a8`, not admin, name `Pizzapastamondoontour1` |
| Stripe (on the operator) | **no connected account** (`stripe_account_id` empty), charges not enabled, mode and last sync empty |

**Sign-in accounts, team rows and look-alikes:**

```sql
select 'auth' as kind, u.id::text, u.email, u.email_confirmed_at, u.last_sign_in_at, u.created_at, u.updated_at,
  u.raw_user_meta_data ? 'must_change_password' as has_mcp_flag, u.raw_user_meta_data->>'must_change_password' as mcp, u.banned_until, u.deleted_at
from auth.users u where u.email ilike '%mondo%' or u.id = '9d79ffec-d2ab-4e1e-b8cb-13ddfca745a8'
union all
select 'truck_users', tu.id::text, tu.email, tu.accepted_at, null, tu.created_at, null, null,
  tu.role || ' / auth=' || coalesce(tu.auth_user_id::text,'null') || ' / truck=' || tu.truck_id, null, null
from truck_users tu where tu.truck_id = 'pizza-pasta-mondo-on-tour' or tu.email ilike '%mondo%' or tu.auth_user_id = '9d79ffec-d2ab-4e1e-b8cb-13ddfca745a8'
union all
select 'operators', o.id::text, o.email, null, null, o.created_at, null, null,
  'auth=' || coalesce(o.auth_user_id::text,'null') || ' name=' || coalesce(o.name,''), null, null
from operators o where o.email ilike '%mondo%' or o.name ilike '%mondo%' or o.auth_user_id = '9d79ffec-d2ab-4e1e-b8cb-13ddfca745a8';
```

| Row | Value |
|---|---|
| `auth.users` `9d79ffec…` | `pizzapastamondoontour1@gmail.com` · confirmed 14 Dec 16:17 UTC · created 14 Dec 16:17 UTC · **last_sign_in_at 22 Dec 23:02 UTC** · updated 29 Dec 11:41 UTC · temporary password already changed (`must_change_password` false) · not banned, not deleted |
| `operators` | only `5ea9c31a…` (above) |
| `truck_users` | **none**, for the truck, the email or the auth user |
| **a second sign-up** | **none**. No other `auth.users` or `operators` row has "mondo" in its email or name. |

No password, token or secret was read or printed.

## 3. Who signed in, 11:30–11:50 UK time today

The UK is on GMT, so UK time is UTC.

```sql
select s.id, s.user_id, s.created_at, s.updated_at, s.refreshed_at, s.not_after, s.aal, left(coalesce(s.user_agent,''),160) as ua,
  (select count(*) from auth.refresh_tokens r where r.session_id = s.id) as rt_count,
  (select max(r.updated_at) from auth.refresh_tokens r where r.session_id = s.id) as rt_last
from auth.sessions s where s.user_id = '9d79ffec-d2ab-4e1e-b8cb-13ddfca745a8' order by s.created_at;
```

| Session | Created | Last refreshed | Device |
|---|---|---|---|
| `1a8c8cbc…` | 22 Dec 14:26 UTC (password sign-in from the iPhone's browser, inside the Google app) | 22 Dec 22:45 UTC | the **website**. Its stored user agent reads `node` because the site's server refreshes it. |
| `747dee65…` | **22 Dec 23:02 UTC** (= `last_sign_in_at`) | **29 Dec 11:41:20 UTC** | `iPhone; CPU iPhone OS 18_7 … HatchGrabNativeApp`: the **iPhone app** |

The auth audit logs show the same picture. The `auth.audit_log_entries` table is empty on this project, so these come from the logs. Query:

```sql
select timestamp, source, substring(event_message, 1, 400) as msg from logs
where source in ('auth_audit_logs','auth_logs') and (event_message like '%9d79ffec%' or event_message like '%mondo%')
order by timestamp limit 60   -- window 2026-12-29 11:00–12:30 UTC
```

**Today:**
- 11:41:20 UTC: `token_refreshed` for `pizzapastamondoontour1@gmail.com`, user agent iPhone…HatchGrabNativeApp. That is the app re-using its session; there was no new password sign-in.
- Nobody else used that phone's address or the app user agent in 10:30–12:30.
- No other account was used.

**On 22 Dec (window 14:15–14:40 UTC):**
- 14:25 UTC: the server (user agent `node`) refreshed the account's session and updated the account. That is very likely the temporary password being changed.
- 14:26 UTC: Mondo signed in with the password in the phone's browser.
- 23:02 UTC: Mondo signed in to the app.

**Answer: around 11:40 today Mondo used the iPhone app, signed in as `pizzapastamondoontour1@gmail.com`, which is the owner (`operators.id` = `trucks.operator_id`).** The account is right; the app's token just wasn't accepted on the payments route.

## 4. Cause and fix

**Cause, in plain words:** in the iPhone app, the Payments screen didn't send the app's sign-in token, and the payments route only looked for the website's sign-in cookie. So it thought nobody was signed in and refused, even for the real owner. The screen then showed a refusal box and a button that couldn't work.

### a. Data fix

**None needed, and no migration was written.**
- The truck → operator → sign-in account chain is correct.
- There's no stray second account and no `truck_users` row to remove.
- Writing a migration would change live rows that are already right.

### b. What to tell Mondo now (before the fix is live)

> Sorry, there's a bug on the Payments screen in the HatchGrab app; your account is fine. For now, please open www.hatchgrab.com/login in Safari (or on a computer), log in with pizzapastamondoontour1@gmail.com and your usual password, then go to Manage › Payments and tap "Set up online payments" there. Once it's set up there, your customers can pay by card straight away. The app's Payments screen will show it properly after our fix, and we'll let you know when that's live.

### c. Code fixes: `hotfix/payments-owner-message` (from origin/main 33f540c3), commit 87873c90

1. **`app/api/stripe/connect/route.ts`: accept the app's token.**
   - `requireOwner` now finds the caller with `lib/truck-access.ts` `resolveCallerId`: the cookie, then `Authorization: Bearer`. That is the function Manage uses; it's now exported, with no change to its logic.
   - The owner test itself is unchanged: the caller's `operators` row must be the truck's `operator_id`.
   - Members, admins and the admin read-only rule are unchanged.
2. **The route's refusal is no longer a bare "Unauthorised".**
   - It answers with the tab's own sentence, "Only the truck’s owner can set up payments", in the truck's language.
   - It names no one. It is still 403 `NOT_PERMITTED`.
3. **`components/manage/PaymentsTab.tsx`:**
   - sends `nativeAuthHeader()` with every call, as Billing and Documents do (`{}` on the website, so the web is unchanged);
   - **shows no button while the permission box is showing**;
   - the box and a refused press both say **"Only the owner ({email}) can set up payments. Sign in with that email."**, using the owner's email **shortened** by the new `lib/mask-email.ts` (Mondo's shows as `piz•••1@gmail.com`; short names show only the first letter);
   - without an owner email, the box keeps its general wording;
   - every other failure toasts exactly as before.
4. **`app/(app)/manage/[token]/page.tsx`:**
   - passes `ownerEmail`, which it already gets from `GET /api/manage`, to the tab;
   - its own background `requirements` read (the amber "Stripe needs more information" badge) now sends the app's token too. It had the same gap, so the badge never showed in the app.
5. **The new string, `managePayments.permission.ownerOnly`:**
   - written in all **60** language files that carry the Payments wording, which covers every language; the regional variants fall back to these;
   - `{email}` appears exactly once in each, and the tone and the word for "owner" match each file's existing Payments text;
   - the per-namespace files were regenerated with `scripts/split-messages.cjs`, and `--check` passes;
   - I wrote the translations, as in earlier rounds; no native speaker has reviewed them.
6. **The new check, `scripts/payments-owner-message.cjs`:** 49 checks.
   - **Route:** the website owner and the app owner both pass. These are refused with the new words and no address: no session, another operator, a `truck_users` 'owner' member, a token that resolves to no one, an unknown truck link. An admin can read but not create.
   - **Tab:** no button under a refusal; the shortened owner email shows; a refused press toasts the sentence; the Bearer is sent; the badge read sends it.
   - **Also:** `maskEmail` cases, and all 60 language files.
   - Against the **old** route and tab it fails **16** checks. Among them: "app owner (Bearer): status 200", which reproduces Mondo's 403, and "no button under a refusal". Against the new code it passes **49 of 49**.
   - Registered in `scripts/harnesses.json` › excluded › `names_payment_provider` (run by hand).
7. **`scripts/_lp1d2-named.cjs`:** language-phase-1d2 names the new prop (`mondo-payments-1-owner-email-prop`, PRECISE). It records the US list in `scripts/fixtures/language-phase-1d2-us-changed.txt`.

**batch-2:** the same commit is cherry-picked as **f2084fb1**.
- One conflict, in `app/(app)/manage/[token]/page.tsx`: batch-2's longer Settings line sits next to the Payments line. I kept batch-2's line and added `ownerEmail` to Payments.
- On batch-2, `tsc` is clean, `split-messages --check` passes, and `payments-owner-message.cjs` passes 49 of 49.
- Local `main` was not moved, since the brief didn't ask.

**Same gap elsewhere (not changed; for later):** these Manage calls send no app token to routes that accept one (`resolveTruckAccess`), so in the app they are probably refused too. I haven't tested them.
- `components/manage/PrivateLinkPanel.tsx`: "new private link" (`/api/manage`);
- the weekly-post screens: `components/manage/WeeklyPost.tsx`, `EventPost.tsx`, `SocialPosts.tsx`, `FontPicker.tsx`, `useFontLibrary.ts` (`/api/weekly-post`).

## 5. Payments and onboarding checks on the hotfix branch: which failures are new

**Method:**
- Each check was run alone and its full output kept, on unchanged `origin/main` first (the baseline), then on the hotfix branch.
- I then compared every failure line.
- All eight checks already fail on unchanged `origin/main`.

| Check | origin/main (before) | hotfix (after) | New failures |
|---|---|---|---|
| language-phase-1d2 (renders Payments in every state) | 427 passed, 1472 failed | 427 passed, 1472 failed | **none** |
| messages-parity | 43 failed | 43 failed (the same 43; more passes, from the new key) | **none** |
| messages-split | 3 failed | 3 failed | **none** (`--check` passes) |
| ui-literals | 2 files flagged | the same 2 | **none** |
| plan-features-config | 13 failed | 13 failed | **none** |
| country-settings-parity | build error (the same) | the same | **none** |
| paperwork-1 | 5 failed | 5 failed | **none** |
| billing-1 | 1 failed | 1 failed | **none** |
| **payments-owner-message** (new) | 16 failed (old code) | **49 passed, 0 failed** | n/a |

- At first, language-phase-1d2 had **one** new failure: the Manage shell's Payments view, because the tab's recorded props now include `ownerEmail: null`. That is expected, and I named it as a change, so the count returned to the baseline.
- After naming it, three lines look "new" in the comparison. They are the same three failures that were already there; their labels now also list the new named change.
- **No new failures.**
- `tsc --noEmit` is clean on both branches, and eslint is clean on the changed files (page.tsx not linted).

## 6. To make it live (your actions)

1. Push `hotfix/payments-owner-message` (87873c90) to main and deploy. There's no migration and no environment change.
2. Then ask Mondo to try Manage › Payments in the app again. It should show "Set up online payments" with no refusal box.
3. batch-2 already has the same commit (f2084fb1). When batch-2 goes to main later, git will see the change is already there.
