# demo-emails-dedupe-1: demo and signup emails, no duplicates

27 December 2026 · branch `batch-2` · code commit a32cec91, local main fast-forwarded, not pushed, not deployed · **migration 20261193 is committed but NOT run (§3.5: your go-ahead needed)**

**In short:** on 27 Dec you got two demo-link emails for one demo because two separate code paths each sent their own email with no shared record. You also got the founder email although your address already had an account: nothing checked accounts, only whether the demo itself had been claimed. All demo-link senders now share one claim per (demo, address), and the database enforces it. The follow-up and the reminder now stop for anyone with an account, go once per person, and send one email per person per hourly run. No email's wording was changed.

---

## 1 · What happened on 27 December 2026 (read-only)

### 1.1 The SQL used (Supabase MCP, read-only)

```sql
-- the demo(s) carrying the address
select s.truck_id, t.slug, t.created_at as demo_created, s.email, s.visitor_email, s.email_given_at, s.email_sent_at,
       s.followup_sent_at, s.expiry_reminder_sent_at, s.claimed_by_operator_id, s.expires_at
from demo_sessions s join trucks t on t.id = s.truck_id
where lower(coalesce(s.visitor_email, s.email)) = 'dominicbonini@hotmail.com' order by t.created_at;

-- the account, and anyone who signed up that day
select id, email, created_at, terms_accepted_at from operators
where lower(email) = 'dominicbonini@hotmail.com' or created_at::date = '2026-12-27' order by created_at;

-- what the demo counted
select * from demo_events where demo_id = 'demo-e5mdvqmerk8hpa3jkjhnhhpjf9' order by 1;

-- every other logged email to the account that day
select 'verification' as kind, created_at as at from operator_email_verifications
  where (operator_id = '917712f4-4b8e-456a-abb6-9f88f12a9c95' or lower(email) = 'dominicbonini@hotmail.com') and created_at >= '2026-12-27' and created_at < '2026-12-28'
union all select 'welcome:' || kind, attempted_at from operator_welcome_emails
  where operator_id = '917712f4-4b8e-456a-abb6-9f88f12a9c95' and attempted_at >= '2026-12-27' and attempted_at < '2026-12-28'
union all select 'billing:' || b.kind, b.sent_at from billing_email_log b join trucks t on t.id = b.truck_id
  where t.operator_id = '917712f4-4b8e-456a-abb6-9f88f12a9c95' and b.sent_at >= '2026-12-27' and b.sent_at < '2026-12-28'
union all select 'contact', created_at from contact_messages
  where lower(email) = 'dominicbonini@hotmail.com' and created_at >= '2026-12-27' and created_at < '2026-12-28'
order by at;

-- other demos built that morning (to rule out a mix-up)
select t.id, t.created_at, s.visitor_email is not null as has_email, s.claimed_by_operator_id is not null as claimed
from trucks t left join demo_sessions s on s.truck_id = t.id
where t.id like 'demo-%' and t.created_at >= '2026-12-27 10:00' and t.created_at < '2026-12-27 13:00' order by t.created_at;
```

### 1.2 What the database shows

- **One demo:** `demo-e5mdvqmerk8hpa3jkjhnhhpjf9` (slug `demo-t0nwa2gw8ge8bj9t914nkfa5yb`). It was the only demo built between 10:00 and 13:00.
- **Truck created:** 10:39:14 UTC.
- **`email_sent_at`:** 10:39:34.993.
- **`email_given_at`:** 10:40:27.344.
- **`expires_at`:** 10 Jan 2027 10:40:27.
- **`followup_sent_at`:** 12:00:30.829.
- **Never set:** `expiry_reminder_sent_at` and `claimed_by_operator_id` are both null.
- **`demo_events`:** only `menu_viewed` (10:42:54) and `followup_sent` (12:00:31). An admin's own steps (building, email) aren't counted, and you were signed in as admin.
- **Your account:** operator `917712f4-…` was **created 3 Sep 2026 09:21**. You did not sign up on 27 Dec; the address already had an account.
- **No other emails:** no verification, welcome, billing or contact rows for you that day.
- **Limits of the evidence:** Brevo's own log wasn't read, and the demo-link emails have no log table, so the times below come from the stamps above plus the code paths.

### 1.3 Timeline (UK time = UTC in December)

| Time | What you did | Code path | Email |
|---|---|---|---|
| 10:39:14 | Uploaded a menu in the pop-up | `UploadPopup` → `/api/demo` (build) | none |
| 10:39:34 | Your email was in the pop-up's field while it built | `UploadPopup` → `/api/demo/save-email` (source `building`) → `demoSaveEmail`, then `markReturnEmailSent` stamped `email_sent_at` | **"Your HatchGrab demo — here's your link back"** / "Your demo is saved" |
| 10:40:27 | "Email me the link" at the end of the demo | `DemoWalkthrough` → `/api/demo/walkthrough` action `email` → `sendDemoLinkEmail`. It sets `email_given_at` and the 14 days, and checks nothing about the earlier email. | **"Your HatchGrab demo — here's your link"** / "Your demo is ready" |
| 11:00 | (hourly sweep) | `/api/cron/demo-cleanup` → `sendDueFollowups`: only 33 min after `email_given_at`, so not yet due | none |
| 12:00:30 | (hourly sweep) | the same, now 80 min after `email_given_at`. The only check was `claimed_by_operator_id`, which was null, so it went. | **"Thanks for trying HatchGrab"** from Dominic |

**Why the two link emails:** the two capture routes each send their own email, and nothing ties them together. save-email stamped `email_sent_at`, but the walkthrough never read it.

**Why the founder email:** the sweep skipped only demos claimed by a sign-up. It never asked whether the address already had an account, so a sign-up that didn't carry the demo (the home page, another tab, or an existing account like yours) was invisible to it. Had you not deleted the demo, the day-11 reminder would also have gone on about 7 Jan, by the same rule.

---

## 2 · Every email one person can get across the demo and sign-up

Key: **Dup?** marks a place where one person could get two emails for the same moment *before* this change. "After" is the state now.

| # | Email (template / code) | Trigger | Timing | Guard before | Dup? | After this change |
|---|---|---|---|---|---|---|
| 1 | **Demo saved**: `demoSaveEmail` (app/api/demo/save-email) "…here's your link back" | Email on the pop-up's building screen (`building`) or ready screen (`ready_screen`); DemoGetStarted "Just email me a link" / Save my menu | at once | none. Every call sent, and a Brevo 4xx was still marked as sent. | 🔴 **yes**: building + ready screen = 2; either + #2 = 2 (27 Dec); two requests at once = 2 | one claim per (demo, address) shared with #2 and #3; a refused send gives the claim back |
| 2 | **Demo ready**: `demoLinkEmail` (lib/demo-link-email via /api/demo/walkthrough `email`) "…here's your link" | "Email me the link" at the end of the demo (phone sheet, laptop band) | at once | rate limits only (3/day per address, 5/hour per demo, production only) | 🔴 **yes**: after #1 = 2; pressed twice = 2 | same claim as #1 |
| 3 | **Demo ready** (same template) via `/api/demo` build with an email | an email posted with the build | at once | none | 🟠 dormant: no screen sends an email with the build since demo-v3-1 (DemoModalBody and UploadPopup post none) | same claim, in case it comes back |
| 4 | **Founder follow-up**: `demoFollowup` (lib/demo-followup.ts), from "Dominic from HatchGrab" | hourly sweep | ≥ 60 min and ≤ 24 h after `email_given_at`, 08:30–21:00 on the demo's clock, built menu, landing demos only | once per **demo** (`followup_sent_at`); skipped only if the demo was claimed | 🔴 **yes**: after a sign-up without the demo (27 Dec); once per demo, so two demos = two follow-ups | skipped if the address has an account; once per **person** across their demos; overlapping sweeps can't both send |
| 5 | **Day-11 reminder**: `demoExpiryReminder` (lib/demo-expiry-reminder.ts), same sender | hourly sweep | `expires_at` within 72 h, same window | once per demo; not in the same sweep as that demo's own #4; skipped only if claimed | 🔴 **yes**: after a sign-up without the demo; two demos expiring together = two; #4 for demo A and #5 for demo B in one sweep = two in the same minute | skipped if the address has an account; one per person per 72 h; never in the same sweep as that person's #4 on any demo |
| 6 | **Sign-up verification**: `sendSignupVerificationEmail` (lib/email-signup.ts) | "Start free" → `/api/signup` | at once | one per sign-up; a second sign-up with the same address is refused (operators.email unique, lowercased) | no | unchanged |
| 7 | **Resend verification** (`/api/auth/resend-verification`) | the person presses Resend | at once | user-triggered; it extends the same row | no (asked for) | unchanged |
| 8 | **Operator welcome**: `sendOperatorWelcomeEmail` via `/api/auth/verify-signup` | clicking the verification link | at once | atomic UPDATE: only the request that verifies the row sends (two clicks = one welcome) | no | unchanged |
| 9 | **Admin-created operator welcome**: `sendAndRecordWelcome` (create-operator, Admin resend) | Admin creates an operator / presses Resend | at once | admin-only path, recorded in `operator_welcome_emails`; never for a self sign-up | no | unchanged |
| 10 | **Trial / billing**: lib/billing/emails.ts (`trial_7_days`, `trial_1_day`, `two_days_left`, `one_day_left`, `last_day`, `payment_failed`, `paused`) | billing sweep | by date | **claimed** in `billing_email_log`, unique (truck_id, kind, ref); only while billing is switched on | no | unchanged (already the pattern asked for) |
| 11 | Menu build requested (demo) / contact question | failure screen / contact form | at once | go to the support inbox, not to the person | n/a | unchanged |
| 12 | Others (orders, loyalty, reviews, paperwork, till archive, deletion, change email, forgot password) | not part of the demo or sign-up journey | n/a | each has its own guard | n/a | not touched |

**Every place one person could get two emails for the same moment (before):**

1. Building screen, then ready screen (#1 + #1).
2. Pop-up email, then "Email me the link" (#1 + #2): **27 Dec**.
3. Any two captures at the same instant (#1/#2, no claim at all).
4. "Email me the link" pressed twice within the rate limit (#2 + #2).
5. Founder email after a sign-up that didn't carry the demo, or to an existing account (#4): **27 Dec**.
6. Day-11 reminder after such a sign-up (#5).
7. Two demos of one person: two founder emails (#4 + #4), and two reminders if they expire within the same 72 h (#5 + #5).
8. The founder email for demo A and the reminder for demo B in the same sweep (#4 + #5 in the same minute).

---

## 3 · The sending rules (logic only, no wording changed)

### 3.1 a: one demo-link email per demo and address (#1, #2, #3)

New module **lib/demo-email-once.ts**. Every demo-link sender calls `claimDemoLinkEmail(supabase, truckId, email)` *before* sending and sends only if it wins the claim. The callers are save-email, the walkthrough's "Email me the link" and the build-time email.

- **Database-level, once migration 20261193 is run:** an INSERT into `demo_link_emails`, whose primary key is `(truck_id, email)`. Of two requests at once, exactly one insert succeeds; the other gets 23505 and sends nothing. A different address is its own row, so it gets one email. The table remembers every address the demo's link went to.
- **Until then (today), an atomic compare-and-set on the demo's own row.** It writes `email_sent_at` and `email` (the address) with a conditional UPDATE … RETURNING:
  1. claim if nothing has been sent yet;
  2. else claim if the last link went to a different address;
  3. else claim if a link went but no address was recorded (older rows).

  Postgres serialises two such UPDATEs on the row lock and re-checks the WHERE against the committed row, so two requests at once can't both claim the same address. **Its one gap:** A, then B, then A again sends A a second link, because the row remembers only the last address. The table closes that gap.
- **The order is: claim, then save, then send.** If the save fails, the claim is given back.
- **A send that certainly didn't go gives the claim back,** so the next capture can try again. That covers a Brevo 4xx and no key set. A 5xx or a network error is an *unknown* outcome, so the claim is kept: a missing link is better than risking a second copy.
- **No sender key (dev, previews):** nothing is claimed, so nothing is used up.
- **What a second capture still does:** it is still a save. It sets the 14 days, the visitor email, `email_given_at` and its demo event, and answers **success with `alreadySent: true`**. The pop-up opens the demo as before. "Email me the link" shows its ✓ line ("sent"), because the link is already in their inbox. DemoGetStarted doesn't show it as an error (one-line logic change in components/DemoGetStarted.tsx).
- **A save-email fix that came with it:** before, save-email called `markReturnEmailSent` even when Brevo refused the email (4xx), and told the visitor it was sent. Now a refusal gives the claim back and returns the existing `notSent` warning. `markReturnEmailSent` is no longer called; its export stays in lib/demo-session.ts.

### 3.2 b: after sign-up, no more demo emails (#4, #5)

- **The new check:** both sweeps call `hasAccountFor(supabase, address)`, which looks for any operator with that email, in any case (`%`, `_` and `\` escaped so the address matches only itself).
  - An account exists → **skipped**, and the demo isn't marked, so nothing is used up.
  - The check fails (database error) → **held** for the next hour, never guessed.
- **As before:** the existing claimed check (`claimed_by_operator_id`) still applies.
- **What this covers:** a sign-up from the demo's own "Start free", a sign-up anywhere else, and an address that already had an account (27 Dec).
- **The demo-link email is not cancelled after sign-up.** It is sent only when the person asks for it on a screen; it isn't a nudge.
- **After cancellation they get only:** verification (#6), welcome (#8) and, later, the trial emails (#10).

### 3.3 c: the founder follow-up once per person, never after sign-up (#4)

- **It is not an outreach template.** It is code (lib/demo-followup.ts) with words in messages `demoFollowup`. No `outreach_templates` row was read or touched.
- **Before the claim:** the account check (3.2), then `followupSentToAddress`. If another demo with the same visitor address already had the follow-up → skipped.
- **Overlapping sweeps (claim, then verify):** after claiming its own demo, the sweep checks again. If another demo of the same address claimed earlier (or at the same instant with a lower demo id), it stands down and un-marks its own claim. So two overlapping sweeps send exactly one.
- **Limit (a privacy choice, your call, Q3):** "once per person" holds while any of their demos exists. When a demo is deleted (14 days), its address goes with it, as the privacy policy promises. Someone who builds a new demo a month later could get the founder email again. Making it "ever" means keeping the address, or a hash of it, after deletion.

### 3.4 d: the rest of the table

| Email | Change |
|---|---|
| #3 build-time link email | the same claim as #1/#2 (the path is dormant) |
| #5 day-11 reminder | account check (b), one per person per 72 h (`reminderSentToAddress`, with the same claim-then-verify), and a new `skipEmails` option. The cron passes the addresses that got a founder email in this sweep, so one person never gets #4 and #5 in the same run; the reminder goes the next hour. |
| app/api/cron/demo-cleanup | passes `skipEmails: new Set(followups.sentEmails)` (the follow-up run now reports the addresses it sent to) |
| #6–#10 | no change needed: each already has a unique claim (billing), an atomic update (welcome), or is user/admin-triggered |

**Files:**
- New: lib/demo-email-once.ts, supabase/migrations/20261193_demo_link_emails.sql, scripts/demo-emails-dedupe-1.cjs (registered in scripts/harnesses.json).
- Changed: app/api/demo/save-email/route.ts, app/api/demo/walkthrough/route.ts, app/api/demo/route.ts, app/api/cron/demo-cleanup/route.ts, lib/demo-followup.ts, lib/demo-expiry-reminder.ts, components/DemoGetStarted.tsx.
- No messages file changed.

### 3.5 Migration 20261193: NOT run

The brief said no writes to live data, so the table is a committed file only. The code works without it (3.1 fallback).

- **What it does:** creates `public.demo_link_emails (truck_id → trucks ON DELETE CASCADE, email lowercase, sent_at, primary key (truck_id, email))`, with RLS on and no anon/authenticated access. It changes no existing row.
- **When:** any time, before or after the deploy. The code works either way and starts using the table the moment it exists.

```sql
create table if not exists public.demo_link_emails (
  truck_id  text        not null references public.trucks(id) on delete cascade,
  email     text        not null check (email = lower(email) and length(email) <= 320),
  sent_at   timestamptz not null default now(),
  primary key (truck_id, email)
);
comment on table public.demo_link_emails is
  'demo-emails-dedupe-1: one row per demo-link email sent (demo, lowercase address). The primary key is the once-only claim.';
alter table public.demo_link_emails enable row level security;
revoke all on public.demo_link_emails from anon, authenticated, public;
```

---

## 4 · Wording proposal (NOT applied)

**What the demo really does:**
- With an email, it is kept **14 days from the last time an email was given**. Each capture moves the date out; it never shortens it.
- Visiting does **not** extend it. The link goes to `/try/<slug>`, which only starts a fresh day's trading when the last one has ended.
- "Start free" opens the sign-up (`/try/<slug>?start=1`). The menu moves into the new account. No card is needed.

The two emails don't contradict each other on the facts. They read as if they do because one says *saved* and *come back any time*, and the other says *we don't keep it, tap Start free*.

**Proposed: ONE demo email, sent by whichever capture comes first:**

> **Subject:** Your HatchGrab demo link
>
> **Your demo is ready**
>
> Here's the link to the demo with your menu in it. No login needed: just tap it. Each time you open it, there's a fresh day's trading to try.
>
> [ Open my demo ]
>
> We'll keep your demo until **{date}**, then delete it and your menu. To keep your menu, tap **Start free** in the demo: it moves into your own account. No card needed.

Notes:
- **What changes in code if you approve:** `demoSaveEmail` and `demoLinkEmail` become one (the save-email route would call `sendDemoLinkEmail`). `freshDay`, `deletion` and `deletionWeek` go. Every email capture keeps 14 days, so the 7-day variant can never be sent.
- **Translation:** it needs the usual translation round (54 bases plus voseo).
- **The follow-up's "stop" line:** "Reply "stop" and I won't email you again" is honoured by hand only. A "stop" reply isn't recorded anywhere the day-11 reminder checks (Q4).

---

## 5 · Checks (mocks only)

### 5.1 The four journeys from the brief (new harness scripts/demo-emails-dedupe-1.cjs, 53 passed, 0 failed)

The harness runs the **real** routes and sweeps on an in-memory database with real unique keys:
- routes: `/api/demo/save-email` and `/api/demo/walkthrough`;
- sweeps: `sendDueFollowups` and `sendDueExpiryReminders`, run as the cron runs them.

Brevo is a recorder (nothing leaves the process). Every link-email journey runs twice: **with** the 20261193 table and **without** it (today).

| Journey | Expected | With table | Without table (today) |
|---|---|---|---|
| Email on the building screen, then again at the end ("Email me the link") | 1 demo email | **1** ✓ | **1** ✓ |
| …then the ready screen and "Just email me a link" as well | 1 | **1** ✓ | **1** ✓ |
| Two captures at once (save + "Email me the link" in the same instant) | 1 | **1** ✓ | **1** ✓ |
| Five captures of one address at once | 1 | **1** ✓ | **1** ✓ |
| Two different addresses at once | 1 each | **1 + 1** ✓ | **1 + 1** ✓ |
| Kim, Alex, Alex, Kim | Kim 1, Alex 1 | **1 + 1** ✓ | Kim **2**, Alex 1 (the known fallback gap, §3.1) |
| Demo, then sign-up within the hour, from the demo (claimed) | no follow-up, no reminder | **0** ✓ | n/a |
| Demo, then sign-up **without** the demo (another case of the address) | no follow-up, no reminder | **0** ✓ (skipped, not marked) | n/a |
| Sign-up after the follow-up went | no reminder | **0 reminders** ✓ | n/a |
| Demo with no sign-up (3 sweeps after the email; 2 sweeps on day 12) | follow-up once, reminder once | **1 + 1** ✓ | n/a |

Also checked:
- **Refused sends:** a Brevo 4xx gives the claim back, so the next capture delivers. A 5xx keeps it (no second copy). With no key nothing is claimed.
- **One person, two demos:** one follow-up, and one reminder. Two overlapping follow-up sweeps send one, and two overlapping reminder sweeps send one.
- **Follow-up and reminder due in the same sweep:** only the follow-up goes; the reminder goes the next hour.
- **Account check fails:** the email is held, then sent once the check answers.
- **Look-alike addresses:** an address with `_` or `%` in it doesn't count as Kim's account.
- **Wording:** none of the four demo email texts changed (compared with 80d1978c).
- **The harness catches regressions:** with the claim and the account check deliberately broken it fails 20 checks; restored, it passes 53/0.

### 5.2 The existing checks, before (80d1978c) and after

Each was run on a clean worktree at 80d1978c and on the working tree, one at a time, comparing the failing check labels.

| Harness | Before | After | New failures |
|---|---|---|---|
| demo-email | 60/0 | 59/1 → **60/0 after re-pin** | 1, a source pin of the walkthrough's save line (now claim → save → give back on failure). Re-pinned and marked "RE-PINNED (demo-emails-dedupe-1)". |
| demo-2 | 186/4 | 186/4 | none (same 4) |
| demo-claim-2 | pass | pass | none |
| demo-currency | pass | pass | none |
| signup-country | 61/63 | 61/63 | none (same 2) |
| demo-reset-for-sending | pass | pass | none |
| emails-i18n-1 | 528/0 | 528/0 | none |
| email-sender-1 | pass | pass | none |
| country-detection | 75/0 | 75/0 | none |
| contact-1, legal-follow-ups, us-polish-batch, france-records-1, phone-parity, legal-languages-1, copy-truth-1, event-types, cwv-2 | fail | fail | none: identical failing labels or the identical crash (old pins, stale git refs, a compile fixture) |
| till-pack-1 | 64/0 | 64/0 | none |
| till-pack-4 | 56/0 | 55/1 before commit | I7 counts *uncommitted* files as "this pack's" and saw DemoGetStarted.tsx. After the commit: **56/0** (none). |

Also:
- **tsc:** clean.
- **eslint on the changed files:** the same 6 old problems in components/DemoGetStarted.tsx as at base (lines 595, 724, 1058, 1212, not the changed line); the other files are clean.
- **No browser was used:** these are server rules, checked through the real routes.
- **No dev server** was started, and none was running.

---

## 6 · Questions for you

- **Q1 · Run migration 20261193 now?**
  - A: yes, I run it with scripts/db-migrate.cjs and check it with the MCP.
  - B: run it with the next deploy.

  It closes the A → B → A gap; nothing depends on the order.
- **Q2 · The demo email wording (§4):**
  - A: approve as written; I'll make it one template and translate it.
  - B: changes (tell me which).
- **Q3 · Founder email "once ever":**
  - A: leave as is (once per person while a demo of theirs exists; forgotten with the demo).
  - B: keep a hash of the address after deletion so it is never sent twice, which needs a privacy-policy line.
- **Q4 · "stop" replies:**
  - A: leave them to you by hand.
  - B: add a "no more demo emails" mark (Admin button or inbox rule) that the reminder checks.

## 7 · Notes

- **Q1/Q2 of reports-sales-1 went in as ONE commit (a0c85c45).** Splitting it would have left an in-between commit whose checks fail (the parity check needs both the reword and the key removal at once).
- **Nothing was written to the live database.** No real email was sent, and no `outreach_templates` row was read or touched.
- **The day-11 reminder's subject in the harness bundle reads as its key.** The kit bundle doesn't precompile ICU arguments (`INVALID_MESSAGE`). This is a harness artifact in an unchanged file; the reminder's words are checked by scripts/demo-email.cjs and scripts/emails-i18n-1.cjs.

## Undo (only if Dominic asks)

Code: revert the commit on batch-2. If 20261193 has been run:

```sql
drop table if exists public.demo_link_emails;
```
