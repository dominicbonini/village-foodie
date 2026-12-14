# mondo-account-1: is "Pizza pasta mondo on tour" set up correctly with Pizzapastamondoontour1@gmail.com?

14 December 2026 · **read-only review**: nothing was written to the database, no account was created, no email was sent, no code changed.

The live database was read with a scratch script that only runs selects and auth reads. It uses the project's own environment loader (as `scripts/billing-1-db-read.cjs` does); no environment value was printed. The Supabase connector was still connecting, so it wasn't used.

## Short answer

**The truck is set up, and its contact email is the new address. But the truck has no owner account yet: nobody can sign in with either address.**

- The old address `pizzapastamondo1@gmail.com` is **nowhere**: not on any truck, team row or operator, and not on any sign-in account. Nothing needs cleaning up.
- The new address is only the truck's **contact email**: where new-order emails go, and the contact shown to you.
- **Manage › Team showed the new address because there is no owner.** The Team tab's owner row shows the owner's account email, and when the truck has no owner it falls back to the contact email (`app/(app)/manage/[token]/page.tsx`, the owner row: `ownerEmail || truck.contact_email`). So Team simply mirrored the contact-details change; no login email was changed.

## 1. What is in the database

**The truck** (`trucks`, id and slug `pizza-pasta-mondo-on-tour`):

| Field | Value | |
|---|---|---|
| created | 14 Dec 2026, 13:34 UTC | |
| contact email | `Pizzapastamondoontour1@gmail.com` | ✓ the new address (with a capital P, §3) |
| contact phone | 07862003634 | |
| new-order emails | on (to the contact email) | ✓ |
| country, currency, time zone | GB, GBP, Europe/London | ✓ |
| plan | trial, ends **14 Mar 2027** end of day | ✓ 3 months |
| active | yes | ✓ |
| Manage link token | set | ✓ (how you reached Manage) |
| **owner account (`operator_id`)** | **none** | ✗ |
| onboarded | not yet | expected until the owner finishes |
| preferred contact method | not set | optional |

**Accounts:**
- **No owner operator, no team rows** (`truck_users`: none), **no email-change requests**.
- **No sign-in account** (`auth.users`) has either address, as its email or as a pending change.

## 2. Why: the second admin step wasn't done

A truck created in Admin gets no login by itself. The second step creates the owner:
- **Admin › open the truck (edit) › "+ Create operator account"** (`app/api/admin/create-operator/route.ts`). It:
  - creates the sign-in account (already confirmed) with a temporary password the owner must change;
  - creates the operator record;
  - links it as the truck's owner;
  - sends the welcome email with the temporary password.
- The modal **pre-fills the email from the truck's contact email**, so it will offer the new address.

Changing Manage › Settings › Contact details never touches a login. A login email can only change through the account's own "change email" flow, which needs a click on a verification link (`/api/auth/change-email`, then `/verify-email`).

## 3. One thing to watch when you create the account: type the email in lowercase

The modal will pre-fill `Pizzapastamondoontour1@gmail.com` with a capital P, and the create route saves the operator's email exactly as typed. Supabase's sign-in lowercases it, so **logging in would work**, but two lookups lowercase what's typed and then need an exact match:
- **"Forgot password"** (`/api/auth/forgot-password`): for a capitalised stored email it silently finds no one, so the owner would never get a reset email.
- **"Change email"'s already-taken check** (`/api/auth/change-email`).

**So: replace the pre-filled address with `pizzapastamondoontour1@gmail.com`, all lowercase, before pressing Create account.** The contact email can stay capitalised; email delivery ignores case.

## 4. To finish the setup (your actions; I didn't do them)

1. Admin › the truck › **+ Create operator account** → email **`pizzapastamondoontour1@gmail.com`** (lowercase) → Create account. Note the temporary password it shows, in case the welcome email is slow.
2. Optional: in Manage › Settings › Contact details, retype the contact email in lowercase, for tidiness.
3. I can re-run the read-only check afterwards: one owner operator, a sign-in account with the new address, the truck linked to it.

## 5. A possible code fix (not made, your call)

`app/api/admin/create-operator/route.ts` could save the email trimmed and lowercased, as the signup and change-email routes already compare it. Then the modal's pre-fill could never create this trap again. The fix is one line.
