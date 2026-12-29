# app-token-gap-1: the app's login on the other Manage screens

29 Dec 2026. Branch `hotfix/payments-owner-message` (commit **51864e2d**, on top of mondo-payments-1's 87873c90), cherry-picked onto `batch-2` as **fbe2a05c**. Nothing pushed, nothing deployed, no database change.

## 1. Summary

**Broken in the iPhone/Android app until now (fixed):**
- Private link "new link"
- Saving your name on the dashboard
- Manage's "?import=demo" carry-over

**Worked, but treated the app's owner as an anonymous link holder (fixed):**
- About 40 more Manage calls. Covered: events, menu/schedule/allergen import, event types, WhatsApp, weekly and event posts, fonts, notifications.
- They worked only because sign-in enforcement is still in "log" mode. They would have broken the day it is switched on.

**Unchanged:** who may do what. Owner, member and admin rules are exactly as before.

**Tests:**
- New check scripts/app-token-gap.cjs: fails on the old code (18 passed, 4 failed), passes on the new code (22/22) on both branches.
- mondo-payments-1's checks: no new failures.

The brief arrived intact. No garbled span and no contradictions.

## 2. How the app signs in (background)

- The app is a shell around the live site. It has no website cookie. Its login is sent as `Authorization: Bearer …` by `nativeAuthHeader()` (lib/native/session.ts). On the web that header is empty.
- `staffFetch` (lib/native/staffFetch.ts) is `fetch` plus that header (and the kitchen-screen marker). It never overrides a header the caller set.
- On the server, `resolveCallerId(supabase, req)` (lib/truck-access.ts) reads the cookie first, then the Bearer. `resolveTruckAccess*` and `requireMember` → `resolveActor` already read both.
- A call fails in the app if **either** the screen doesn't send the header **or** the route reads the cookie only (`auth.getUser()` with no Bearer fallback).

## 3. Audit: every call from Manage, the dashboard and the kitchen screen to our API

**Scope:** the full import graph of the Manage, dashboard and KDS pages, 431 files on the hotfix branch. It contains 151 calls to `/api/…`:
- 73 through `staffFetch`
- 21 through `fetch` with `nativeAuthHeader()`
- 57 through plain `fetch`

On batch-2 the same audit covers 135 calls to routes that read a sign-in. That includes batch-2's loyalty, reports and accounting screens, which already send the header.

### 3a. Failed in the app (header missing, or route cookie-only, or both)

| # | Screen → route | (a) header sent? | (b) route accepts it? | What the app saw | Fix |
|---|---|---|---|---|---|
| 1 | PrivateLinkPanel "new link" → `/api/manage` (`private_new_link`), in Manage and on the dashboard | no | yes (`resolveTruckAccessWith`, deny-by-default) | 401 "Log in required" | `staffFetch` |
| 2 | Dashboard name save → `/api/auth/update-profile` | no | yes | 401, swallowed silently (name not saved) | `...await nativeAuthHeader()` |
| 3 | Manage `?import=demo` → `GET /api/setup?check=truck` | no | **no** (cookie only) | 401 "Not logged in"; demo menu not carried over | `staffFetch` + route uses `resolveCallerId` (GET and POST) |
| 4 | Payments → `/api/stripe/connect` | fixed in mondo-payments-1 | fixed in mondo-payments-1 | — | — |

### 3b. Worked, but the app's login wasn't recognised

| Screen → route | (a) | (b) | Effect | Fix |
|---|---|---|---|---|
| Notifications → `/api/native/bind-device` (van hint for single-van staff) | no | **no** (cookie only) | van hint never fired in the app | `staffFetch` + `resolveCallerId` |
| Menu import → `/api/manage/commit-menu` (audit actor) | no | **no** (cookie only) | app imports logged as "token only" | `staffFetch` + `resolveCallerId` for the actor |
| Events → `/api/events/manage` (2), `/api/events/action` (4), `/api/events/affected-orders` | no | yes (`requireMember`) | app owner logged as `token_only`; refused once enforcement is on | `staffFetch` |
| Menu/schedule/allergens → `process-menu`, `process-schedule` (2), `process-allergens` (6), `verify-schedule-url` (2) | no | yes | same | `staffFetch` |
| Event types → `/api/event-types` (Manage + EventTypes.tsx) | no | yes | same | `staffFetch` |
| WhatsApp → `whatsapp-preview`, `whatsapp-signup` | no | yes | same | `staffFetch` |
| Weekly/event posts → `/api/weekly-post` (SocialPosts ×3, WeeklyPost ×2, EventPost ×2, FontPicker ×3, useFontLibrary, lib/weekly-post/live-fonts.ts) | no | yes | same | `staffFetch` |

**38 calls in total were switched to `staffFetch`:** 24 in the Manage page plus 14 in components. Three routes changed: app/api/setup, app/api/native/bind-device and app/api/manage/commit-menu.

### 3c. Already fine (header sent and accepted)

- **Manage helper:** `/api/manage` GET/POST through the Manage `api` helper, plus `manage/billing` and `manage/paperwork`.
- **Account:**
  - `auth/me`, `change-email`, `resend-verification`, `cancel-email-change`
  - `update-profile` (from Manage)
  - `account/request-deletion`
- **Admin and app:** `demo/restart` (verifyAdmin reads the Bearer), `native/my-trucks`, `native/switch-truck`.
- **Through `staffFetch` already:** `dashboard`, `dashboard/action`, printing, and the `events/*` calls on the dashboard.

### 3d. Deliberately left alone

- **`/api/heartbeat`:** link-only by design.
- **Public routes:** `/api/menu/…`, `/api/slots/…`, `/api/places/…`.
- **`/api/setup/countries`:** reads the cookie only, for a soft country guess. It is used only on /setup and in the demo sign-up flow (`ctx=setup`), where the app never is.
- **Demo sign-up flow** (DemoGetStarted, PartnerCodeField, signup and demo routes): a prospect's flow, before any account exists.
- **`upload_url` fetches:** these go to signed storage URLs, not our API.
- **`/api/manage/geocode`:** see §6, open item 1.

### 3e. Correction to docs/mondo-payments-1-report.md

Its "Same gap elsewhere" section said weekly-post was "probably refused" in the app. **That was wrong.**
- `/api/weekly-post` is authorised by the dashboard link through `requireMember`, which is in log mode. So it worked in the app.
- It logged the owner as `token_only`, which is §3b above.

The genuine refusals were #1–#3 in §3a.

## 4. Fixes

**Screens (header added):**
- 38 calls now go through `staffFetch`. Each file has a one-line `app-token-gap-1` comment on the import.
- The dashboard's profile save spreads `await nativeAuthHeader()`.

**Routes (Bearer now accepted):**
- `app/api/setup/route.ts` uses `resolveCallerId`, then `refuse(…, 'not_signed_in', 401)` when there is no caller.
  - This applies to both GET and POST.
  - Only `user.id` was ever used.
- `app/api/native/bind-device/route.ts`: `singleVanStaffHint(req, truckId)` resolves the caller with `resolveCallerId`.
- `app/api/manage/commit-menu/route.ts`: the audit actor comes from `resolveCallerId`.

**Permissions:** no change. The same people pass and the same people are refused; only the way they are identified changed.

**Refusal wording:**
- After the fix, the sign-in refusals in these flows read:
  - "Log in required" (`/api/manage`)
  - "Not logged in" (`/api/setup`)
  - "Only the truck's owner can set up payments" (Payments)
- All of these are existing translated strings. No new wording, so no translations were needed.
- See §6 for the bare "Unauthorised" and "Unauthenticated" responses that remain.

## 5. Tests

### 5a. New check: scripts/app-token-gap.cjs

It runs in-process against an in-memory copy of the test truck (`test-truck`, token `tok-test-truck`), with an owner, a single-van staff member and one van.
- **Why not the live test truck:** signing in live would need credentials only available from .env, which is off limits.
- **Live trucks:** none touched.
- **Browser:** none used.

**A · routes that need a sign-in:** `/api/manage` (new link), `/api/auth/update-profile`, `GET /api/setup`.
- (a) cookie and (b) Bearer must pass for the owner.
- (c) nothing must be refused, with a real sentence (not a bare "Unauthorised").
- The Payments route is proved the same way by scripts/payments-owner-message.cjs (49/49).
- This check doesn't repeat Payments so that the sweep can run it: the sweep refuses any file that names the payment provider.

**B · link-authorised routes:** `/api/events/manage`, `/api/native/bind-device`, `/api/manage/commit-menu`.
- (a) and (b) must be recognised as the person: no shadow row, van hint v1, actor = owner.
- (c) nothing must carry no identity and be logged as `token_only`.

**C · static audit:**
- Every `fetch`/`staffFetch` to `/api` in the import graph must carry the app's Bearer.
- The exceptions are the §3d list.
- The check requires more than 50 calls checked, so it can't pass by finding nothing.

**Note on (c) for link routes:** the brief says the check should fail if (c) "is let through". On link-authorised routes (B), "nothing" plus a valid dashboard link **is** let through today by design: `requireMember` is in log mode for every group. Refusing it would change who may do what, which the brief rules out. So B asserts that (c) gets no identity and is logged as a would-be refusal. A, where the route requires a sign-in, asserts a real refusal.

**Results:**

| Run | Result |
|---|---|
| Old code (hotfix branch, fix stashed) | **18 passed, 4 failed**: (1) `/api/setup` Bearer → 401; (2) bind-device Bearer → van hint null; (3) commit-menu Bearer → actor token-only; (4) audit C → 39 calls without the Bearer |
| New code, hotfix branch 51864e2d | **22 passed, 0 failed** (133 calls audited) |
| New code, batch-2 fbe2a05c | **22 passed, 0 failed** (135 calls audited) |
| Through the sweep runner (`run-harnesses.cjs`, single-file list) | passes the screen, rc=0 |

The check is registered in scripts/harnesses.json, so the full sweep runs it.

### 5b. mondo-payments-1's checks, before and after (hotfix branch)

Baseline is HEAD 87873c90, before this change.

| Check | Before | After | New failures? |
|---|---|---|---|
| `tsc --noEmit` | clean | clean | no |
| payments-owner-message | 49/0 | 49/0 | no |
| dashboard-auth-2 | 94/1 | 94/1 | no (same one) |
| language-phase-1d2 | 427/1472 | 427/1472 | no |
| messages-parity | 43 failed | 43 failed | no |
| messages-split | 3 failed | 3 failed | no |
| ui-literals | 2 files flagged | 2 files flagged | no |
| plan-features-config | 13 failed | 13 failed | no |
| country-settings-parity | build error | build error | no |
| paperwork-1 | 5 failed | 5 failed | no |
| billing-1 | 1 failed | 1 failed | no |
| social-posts | 13 failed | 13 failed | no |
| weekly-post | crash (`./dev-files` not found) | same crash | no |
| language-phase-1c | crash (esbuild) | same crash | no |
| `split-messages --check` | ok | ok | no |

**No new failures.** All failures listed are pre-existing on origin/main's line. weekly-post and language-phase-1c crash at compile on both sides, so they test nothing there.

eslint on the changed files shows 1 error and 3 warnings, all pre-existing:
- `(truck as any).name` in bind-device (no-explicit-any);
- three `<img>` warnings.

### 5c. On batch-2 after the cherry-pick

| Check | Result |
|---|---|
| `tsc --noEmit` | clean |
| app-token-gap | 22/0 (135 calls) |
| payments-owner-message | 49/0 |
| `split-messages --check` | ok (136 namespaces) |

## 6. Open items for Dominic

1. **`/api/manage/geocode` has no auth at all.** It calls Gemini with the server key, so anyone can run up cost. Not changed here, because adding a check changes who may call it. Suggested fix: require the dashboard link plus `requireMember`, like its neighbours.
2. **Bare "Unauthorised" for a missing or invalid dashboard link.** Several routes return the bare English `'unauthorised'` when the link itself is missing or invalid:
   - `commit-menu`, `process-allergens`, `process-menu`, `process-schedule`
   - `events/affected-orders`, `bind-device`, `whatsapp-preview`, `whatsapp-signup`

   These are not app-login refusals (the app sends the link), so they were left. Suggested sentence, reusing existing wording: "This link is no longer valid. Open Manage from your latest link."
3. **`/api/auth/update-profile` says "Unauthenticated" with no sign-in.** The dashboard swallows it, so nobody sees it. Switching it to the existing `not_signed_in` wording would move language-phase-1c's pinned `noUser` case (_lp1c-api.cjs), so it was left.
4. **Turning on sign-in enforcement.** When `requireMember`'s AUTH_MODE moves from `log` to enforcing, the app now passes on every Manage screen. The `auth_shadow:*` rows in action_audit_log with `caller_kind = token_only` should drop for app users once this is deployed. That is worth a look a few days after the deploy.

## 7. Cherry-pick onto batch-2

- `git cherry-pick 51864e2d` on batch-2 (after 18265717): **one conflict**, in scripts/harnesses.json (the harness list).
- **Resolution:** kept batch-2's whole list and appended `app-token-gap.cjs` at the end.
- All code files applied cleanly. Result: **fbe2a05c**.
- Local `main` was not moved. Nothing pushed.

## 8. Processes

- `caffeinate -dims` (PID 77049) was started by Claude and stopped at the end.
- Your dev server (PID 68661) was reused, not touched, and is still running.
- No browser, no second dev server, no production build. Nothing of Claude's is left running.
