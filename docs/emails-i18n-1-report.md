# emails-i18n-1 — every email in the reader's language, and the new operator welcome email

15 December 2026 · branch `batch-2` · not deployed · not committed, except the migration file (1decb509), which db-migrate requires.

## 1. Summary

- Every email that a customer, operator, team member or demo visitor reads is now written in their language. In Arabic, Hebrew and Urdu it reads right to left. Two gaps were fixed:
  - Sign-up verification and the self-serve welcome were English for every non-demo signup. They now use the sign-up page's own language, else the operator's country.
  - The Admin create-operator email was English-only inline HTML. It is now Dominic's approved wording, in every language.
- **Operator welcome email (Part C).**
  - The approved wording is used exactly.
  - The stores line follows the truck's country.
  - Reply-To is the country's contact address.
  - The email address is saved lower-cased.
  - Every send attempt is recorded in a new table, `operator_welcome_emails` (migration 20261158, run).
  - Admin shows "Welcome email sent" / "Welcome email failed", with "Resend welcome email" and "Resend with a new temporary password".
- **Checks.**
  - New check `scripts/emails-i18n-1.cjs`: **462 / 462**. It includes the hard-coded-English check the brief asked for.
  - New screenshots script `scripts/emails-i18n-1-screens.cjs`: **154 / 154** for both engines (re-shot after one fixture fix: 134 / 134 for the emails part).
  - `tsc` is clean.
- **Decisions needed:** see §9. They cover one new English sentence, logos on customer order emails, and the Supabase MCP.

## 2. Audit — every email the system can send (before → after)

"Layout" means the shared helper `lib/email-layout.ts`:
- `withEmailDirection` is used by every user email.
- `emailShell` / `emailLogo` are used where named.

"Logo" means the lib/brand PNG through `HATCHGRAB_LOGO_URL`.

### 2a. Read by customers, operators, team members, demo visitors

| Email | File (template) · trigger | Reader | Language before | Language after (how chosen) | Layout / logo after |
|---|---|---|---|---|---|
| Order confirmed / auto-accepted | lib/email.ts `formatConfirmationEmail` · orders/submit, promote-draft | customer | the truck's country locale (`money.locale`) — the same locale the order page uses (`useTruckLocale`) | unchanged; **now RTL in ar/he/ur** | `withEmailDirection`; no logo (by design, "Powered by HatchGrab") |
| Order ready, edited, slot moved | lib/email.ts `notifyCustomer` · dashboard action | customer | the country's locale | unchanged; **RTL added** (`locale` passed through) | as above |
| Refund | lib/email.ts `sendRefundEmail` | customer | `money.locale` | unchanged; **RTL** | as above |
| Order cancelled / rejected | lib/email.ts `sendCancellationEmail` · dashboard action, lib/orders/reject-order.ts | customer | the country's locale | unchanged; **RTL** (`translatorLocale(t)`) | as above |
| Event cancelled | lib/email.ts `sendEventCancellationEmail` · inbound-schedule, events | customer | `time.locale` | unchanged; **RTL** | as above |
| New order (operator copy) | lib/email.ts `formatNewOrderEmail` | operator | `time.locale ?? money.locale` | unchanged; **RTL** | **logo added** (`emailLogo(140)`) |
| Sign-up: verify your email | lib/email-signup.ts · app/api/signup | new operator | the demo truck's locale, **else en-GB** | **the sign-up page's language** (sent by the page, checked against LOCALES), else the demo's, else the operator's country, else the visitor's country | logo (already); **RTL** |
| Sign-up: welcome after verifying | lib/email-signup.ts · app/api/auth/verify-signup | operator | the truck's locale, **else en-GB** | the truck's locale, else `localeForOperator` (the operator's truck, then the visitor's country) | logo; **RTL** |
| **Admin › create operator: welcome** | **was inline in** app/api/admin/create-operator → **lib/operator-welcome.ts** | operator | **English only** | **the truck's country locale** (`localeForTruck`) — see §4 | `emailShell` + logo; RTL |
| Password reset | app/api/auth/forgot-password → **lib/account-emails.ts** | operator / team member | `localeForOperator` | unchanged | **logo added**; **RTL** |
| Verify a new login email | app/api/auth/change-email → lib/account-emails.ts | operator | `localeForOperator` | unchanged | **logo added**; **RTL** |
| Verification link resent | app/api/auth/resend-verification → lib/account-emails.ts | operator | `localeForOperator` | unchanged | **logo added**; **RTL** |
| Team invite | app/api/manage (`invite_team_member`) → lib/account-emails.ts | team member (no account yet) | the truck's locale | unchanged; **the set-password link now opens in that language** (`&lang=` for non-English) | logo (already); **RTL** |
| Account deletion scheduled (owners) | app/api/account/request-deletion → lib/account-emails.ts | owners | the truck's locale; date in the owner's time settings | unchanged | **logo added**; **RTL** |
| Demo link ("your demo is ready") | lib/demo-link-email.ts | demo visitor | the demo truck's locale (the country it was built in) | unchanged | logo; **RTL** |
| Demo "your demo is saved" | app/api/demo/save-email → lib/account-emails.ts | demo visitor | the demo truck's locale | unchanged | logo; **RTL** |
| Demo follow-up (founder's letter) | lib/demo-followup.ts · hourly sweep | demo visitor | the demo truck's locale; already RTL | unchanged | no logo (a personal letter) |
| Billing (payment failed, trial ending, …) | lib/billing/emails.ts → lib/billing/mailer.ts | operator | `facts.locale` (the truck's) | unchanged | logo; **RTL** |
| Paperwork share / reminder | lib/paperwork/email.ts | the recipient / the operator | the truck's locale | unchanged | logo; **RTL** |
| Review request | lib/reviews/email.ts | customer | `review_requests.locale`, from the order | unchanged | logo; **RTL** |
| Till sales archive | lib/till/archive-email.ts → archive-mailer | operator | the owner's locale | unchanged | **logo added**; **RTL** |
| Custom domain: setup instructions, "address is live" | lib/custom-domain/copy.ts | the truck's web helper (signed by the truck) | the truck's locale | unchanged | **RTL**; no HatchGrab logo (the truck's own note) |
| New events imported by email | app/api/inbound-schedule | operator | the truck's `ts.locale` | unchanged | **RTL** |

### 2b. Read only by Dominic / the support inbox — English by design (allowed by the brief)

- lib/contact-server.ts: contact-form messages and the demo "Questions?" go to the support inbox. No receipt goes to the visitor, by design.
- app/api/cron/account-deletion-due: deletion-due reminders.
- app/api/cron/demo-cleanup: cleanup alerts.
- app/api/demo/build-request: "🛠 Menu build requested".
- app/api/account/request-deletion: the "[ACTION] Account deletion requested" copy.
- lib/custom-domain/alert.ts → `adminDomainAlertEmail`.
- app/api/admin/screenshot-events, app/api/cron/comparison-summary, scripts/run-scraper.js.

### 2c. Sent another way (SMTP through Dominic's mailbox) — report only, unchanged

- **Outreach** (lib/outreach-mail-*, app/api/admin/outreach/mail-*).
  - The wording is whatever is in each `outreach_templates` row, so its language is the language of the row Dominic picks.
  - The company line follows the prospect's country locale (lib/outreach-mail-message.ts).
  - Date tokens in a template are rendered in en-GB (outreach-template-render `dayName`). That is a gap for non-English rows.
  - No `outreach_templates` row was read for change, created, edited, seeded or deactivated.
- **Admin › Inbox replies** (lib/inbox/send.ts). Dominic writes in English, and the Inbox translates the reply into the thread's `theirLanguage` before sending.

### 2d. Supabase auth emails — none are sent

- Every login is made with `auth.admin.createUser({ email_confirm: true })`.
- Reset, verification and change-email all go through HatchGrab's own Brevo routes above. They are therefore localised from code.
- supabase/config.toml has `enable_confirmations = false`. `double_confirm_changes = true` is set, but nothing calls Supabase's own `updateUser({ email })`.
- No Supabase edge function sends email (email-sender-1 §1 checks this).
- **If Supabase's templates are ever switched on:** they cannot be localised from the dashboard (one template per project). The way to do it is the **Send Email auth hook** pointed at a HatchGrab route that renders the same `lib/account-emails.ts` templates in the user's language. I changed no dashboard setting.

## 3. Every email changed, and how it picks its language

**New shared helper — `lib/email-layout.ts`:**
- `withEmailDirection(locale, html)` leaves left-to-right HTML byte for byte the same. For Arabic, Hebrew and Urdu it:
  - adds `dir="rtl"` to `<html>` and `<body>`;
  - wraps a fragment in a right-to-left `<div>`.
- `emailLogo(width)`.
- `emailShell(locale, inner)`: `<html lang dir>`, the logo, then the text aligned to the reader's start side.
- `emailButton`, `escHtml`.

**Moved, word for word — `lib/account-emails.ts`:**
- The six templates that were inline in routes moved here: password reset, change email, resend verification, team invite, demo saved, deletion scheduled.
- The English output is byte-identical except where the logo was added.

**Language fixes:**
- The sign-up page now sends its own language. The signup route uses it, after checking it is a supported locale, for the verification email.
- verify-signup falls back to the operator's country instead of en-GB.
- The team-invite link carries `&lang=` for non-English, so the set-password page opens in the email's language.

**Right to left:** added to every user email listed in §2a (one import plus one wrapper per template, and the `locale` passed through `notifyCustomer` / `sendConfirmationEmail`).

**Logo:** added to password reset, change email, resend verification, deletion scheduled, the operator's new-order email and the till archive. docs/brand-register.md has a row for each, plus the helper and the shell. The cited lines are updated and brand-register.cjs passes 41 / 41.

**Dates, times and money:** these go through the existing per-locale helpers (`formatMinor`, `formatYmd`, `formatSlot`, `formatLongDate`). The renderings show, for example:
- "December 22" and "$29.00" (en-US);
- "22 de dezembro" and "R$ 29,00" (pt-BR);
- "12月22日" and "¥2,900" (ja-JP);
- 6:30 PM (en-US) against 18:30 elsewhere.

**Who stores a language:** nothing in the app stores an operator's or team member's own chosen language. Their emails therefore use the truck's country language, as the brief's fallback says.

**Customers:** orders store no locale. The order page's language is the truck's country locale (`useTruckLocale`), so the country locale that customer emails use is the one the customer ordered in. No new column was needed.

## 4. The operator welcome email (Part C)

**Wording.** Dominic's approved English, exactly. It lives in the new namespace `emailOperatorWelcome` (14 keys) and is translated into every message file in the usual way: en-GB plus 59 language bases, with es-MX overrides for menú / Agrega / celular. The check compares it line by line, in order.
- Subject: "Your HatchGrab account is ready".
- The **Log in** button goes to `/login` (`?lang=` for non-English).
- Then Email, Temporary password, the "choose your own password" line, Next: 1–3, "Any questions…", "Dominic / Founder, HatchGrab".
- There is a plain-text part too.

**Line 3 (stores).**
- It comes from `country_settings.ios_app_available` / `android_app_available` for the truck's country.
- It lists App Store, Google Play or both. With neither, the line is dropped and the list has two steps.
- Rendered both ways: `operator-welcome--*` (both apps) and `operator-welcome-no-apps--*` (neither), in all eight languages.

**Reply-To.**
- It is the country's `{email}` address from faq-email-1's helper (`countryEmail` + `readMailAliases`), else hello@.
- Checked: a French truck gives bonjour@; a GB truck gives hello@; French with no alias set up gives hello@.
- The sender stays hello@.

**Lower-case.** create-operator saves `email.trim().toLowerCase()` and refuses an empty value or one without "@". The Admin pop-up pre-fills the truck's contact email the same way. This closes the mondo-account-1 open item.

**Never lost.**
- Every attempt — create, resend, resend with a new password — writes one row to `operator_welcome_emails`:
  - kind, status sent / failed;
  - the provider's message id or the error, with any address in it replaced by [address];
  - locale, time, who sent it.
- No email address, password or text is stored.
- The send never throws: the account is created either way, and the outcome comes back to Admin.

**Admin.**
- The create pop-up shows "✓ Welcome email sent, with this password." or "⚠️ Welcome email failed" with the reason. The password is shown as before.
- The truck's Operator account panel shows the latest attempt (sent / failed, time, kind, language, error) with two buttons:
  - **Resend welcome email**: sends the email with **no password**. In its place is "Lost your temporary password? Choose "Forgot your password?" on the login page to set your own." (the login page's own label, in the email's language). It does not reset anything.
  - **Resend with a new temporary password**: needs a confirm. It sets a new temporary password with `must_change_password: true`, exactly as create-operator does, sends it, and shows it to Dominic once with a Copy button. If the password cannot be set, nothing is sent.
- **Unchanged:** the temporary-password rule (12 characters from the same 54, `generateTempPassword` moved as is) and the must-change-password flow.

**Send status in this round.** No real welcome email was sent; every send went to a stand-in. Proven with fakes:
- a refused send is recorded as `failed`, Admin shows "Welcome email failed", and "Resend welcome email" turns it into "Welcome email sent";
- a missing provider key is recorded as failed with a plain reason.

The live table has **0 rows**.

## 5. Checks

**`scripts/emails-i18n-1.cjs`** (registered in scripts/harnesses.json): 462 / 462. It sends nothing and touches no database.
- **§1 Inventory.** Every file that posts to Brevo is either a user sender or on the admin-only list, and the only SMTP senders are outreach and the Inbox. A new sender on neither list fails.
- **§2 No hard-coded English.**
  - The 24 template files are scanned (`scripts/_emails-i18n-scan.cjs`). Words typed in HTML template strings or `subject:` lines, outside message keys, fail.
  - The only exceptions are the two admin-only spans, listed by name: request-deletion's admin copy and `adminDomainAlertEmail`.
  - A planted English sentence and a typed subject are both caught.
- **§3 25 user emails × 8 languages.**
  - Arabic is RTL and no other language is.
  - No English sentence of the en-GB rendering is left in the fr/es/de/pt/ja/ar renderings, and each subject is translated.
  - The logo is present on every HatchGrab email and absent on the documented no-logo emails.
  - English is untouched by the direction helper.
  - A mutation test (one template's RTL wrapper removed) failed as it should, and the file was restored.
- **§4 Welcome email.** Wording, stores line, plain resend without a password, Reply-To, a failed send recorded and shown, resend recorded, lower-casing, password rules, the migration's shape.
- `--write` saves the 200 renderings to docs/emails-i18n-1/html/. The sweep never writes.

**`scripts/emails-i18n-1-screens.cjs`** (needs_a_browser): 154 / 154 for Chromium plus WebKit.
- 77 PNGs in docs/emails-i18n-1/:
  - the welcome email in all eight languages in both engines;
  - the neither-app and resend forms;
  - every user email in en-GB and ar-AE;
  - the Admin flow: `admin-<engine>-a-create-failed`, `b1-truck-failed`, `b2-resent-sent`, `c1-confirm`, `c2-new-password`.
- Admin is the real page on the dev server, with the APIs answered from fixtures and made-up trucks.

**Existing checks updated in this round (V16.47):**
- email-sender-1: 46 / 46. It now counts untracked files, and its inventory lists lib/operator-welcome.ts instead of the route.
- brand-register: 41 / 41. Rows updated; `emailLogo(` / `emailShell(` accepted as logo mentions.
- `_messages-parity-1e`: the new namespace is named as new wording. messages-parity went from 45 to 43 failures; the 43 left are landingNew keys from earlier rounds.
- `_lp1c-api`: the moved templates' sentences are now looked for in lib/account-emails.ts. Its doc comments no longer quote English.
- messages-split: `lib/operator-welcome.ts`'s catalog import is now on its own line.
- brand-logo-2-docs: a note that the three inline templates have moved.

**Failures that were already there before this change (not mine, left alone):**
- legal-languages-1: 211 / 197, the same as at brand-logo-2.
- language-phase-1a: 429 ✗; 1e: 52; 1e-tidy: 89. These are equal to or one fewer than brand-logo-2's baselines.
- language-phase-1c: does not build, because of `DemoModalBody.tsx`'s `file → files` (menu-import-pages-1).
- 1b / 1d / 1d2: large failure counts. Their capture bundles run in development mode and read precompiled words with the full formatter (since i18n-dev-reload), so every message with a placeholder shows its key. 1d2's team-invite captures fail for that reason, like serviceSettings, kitchenCapacity and the others.
- ui-literals: 2 new files, both from the landing / menu work.
- messages-split: 6 files from other rounds.
- demo-2: 3 failures. Two are in provision-demo / DemoModalBody (menu-import-pages-1). The third is the demo-kitchen-2 byte-for-byte undo, which was already failing (order page, process-menu); its list now also names app/api/manage/route.ts and app/api/dashboard/action/route.ts. I did not add an undo layer for this round's edits, because that check cannot pass until the earlier layers are added.

`tsc --noEmit` is clean. eslint shows no new problems; the 3 `any`s in inbound-schedule are at HEAD.

## 6. SQL run

Migration `supabase/migrations/20261158_emails_i18n_1_welcome_log.sql`:
- committed alone as 1decb509;
- run with `scripts/db-migrate.cjs`: one transaction, no error.

```sql
begin;
create table if not exists public.operator_welcome_emails (
  id                   uuid primary key default gen_random_uuid(),
  operator_id          uuid not null references public.operators(id) on delete cascade,
  truck_id             text references public.trucks(id) on delete set null,
  kind                 text not null check (kind in ('created', 'resend', 'resend_new_password')),
  status               text not null check (status in ('sent', 'failed')),
  attempted_at         timestamptz not null default now(),
  provider_message_id  text check (provider_message_id is null or length(provider_message_id) <= 300),
  error                text check (error is null or length(error) <= 500),
  locale               text check (locale is null or locale ~ '^[a-z]{2,3}-[A-Z]{2}$'),
  sent_by              uuid references public.operators(id) on delete set null
);
create index if not exists operator_welcome_emails_truck_idx on public.operator_welcome_emails (truck_id, attempted_at desc);
create index if not exists operator_welcome_emails_operator_idx on public.operator_welcome_emails (operator_id, attempted_at desc);
alter table public.operator_welcome_emails enable row level security;
revoke all on public.operator_welcome_emails from anon, authenticated;
comment on table public.operator_welcome_emails is
  'emails-i18n-1: one row per operator welcome email attempt (Admin create-operator and its resends). No address, password or text.';
commit;
```

**Read-only check afterwards.** The Supabase MCP did not connect in this session. I ran the check instead through pg inside `begin transaction read only` … `rollback`:
- RLS on, 0 policies;
- no grants to anon / authenticated;
- 10 columns as above, 3 indexes;
- 0 rows.

No existing row in any table was changed.

## 7. What to test by hand (after deploying)

1. **Admin › a test truck with no owner › "+ Create operator account"**, using an address you control.
   - The email arrives, with subject "Your HatchGrab account is ready", Reply-To hello@ (GB), both store links, and the Log in button going to /login.
   - Admin shows "✓ Welcome email sent".
   - Logging in with the temporary password asks for a new one.
2. **On that truck, "Resend welcome email".** The email has no password and has the "Forgot your password?" line. The old password still works.
3. **"Resend with a new temporary password".** The new password is shown once. The old one stops working, the new one works, and it asks for a change.
4. **A test truck in France** (if the bonjour@ alias is set up): the welcome is in French with Reply-To bonjour@. **A test truck in a country with no app:** there is no line 3.
5. **/signup?lang=fr-FR** with a new address: the verification email is in French, and so is the welcome after verifying.
6. **Forgot password for an operator whose truck is in the UAE** (a test truck): the Arabic email reads right to left in Gmail and Apple Mail.
7. **Manage › Team › invite on a French test truck:** the invite is in French and the link opens the set-password page in French.
8. **Gmail and Outlook:** the logo now on the password-reset, change-email and deletion emails.

## 8. Not done / cannot be localised

- **Admin-only emails** stay English (§2b).
- **Outreach rows** are Dominic's own text per row. Their date tokens are en-GB.
- **Inbox replies** are translated by the Inbox.
- **Supabase dashboard templates:** none are used (§2d).
- **The verification link** in the sign-up email has no `?lang`. The verify page shows little text and the welcome email that follows is localised. It would be a one-line change if wanted.
- **The full shell.** Only the newest emails use `emailShell`. The older templates keep their own HTML and only share the direction helper and the logo, so their look is unchanged. Moving every email onto one shell would restyle them all, so I did not do it without your OK.

## 9. Decisions for Dominic

Q1. The plain resend has a new English sentence in place of the password: "Lost your temporary password? Choose “Forgot your password?” on the login page to set your own." OK as is, or different wording?

Q2. Customer order emails (confirmation, ready, refund, cancellation) and the founder's demo follow-up carry no HatchGrab logo, by the register's earlier rule. The brief says every email uses the lib/brand logo. Keep them logo-free (I recommend this: they are the truck's emails to its customers), or add the logo?

Q3. The new welcome button uses the brand orange #F26B1D (`HATCHGRAB_ORANGE_HEX`). The older account emails use Tailwind orange #ea580c. Leave as is, or make all buttons one colour?

Q4. The Supabase MCP did not connect in this session, so the post-migration check ran through pg in a read-only transaction. Re-run it through the MCP when it is back?

## Undo (only if Dominic asks)

```sql
drop table if exists public.operator_welcome_emails;
```

**Code:** revert the uncommitted edits listed in §3 and §5:
- the new files (lib/email-layout.ts, lib/account-emails.ts, lib/operator-welcome*.ts, app/api/admin/welcome-email/route.ts, components/admin/WelcomeEmailStatus.tsx, the emailOperatorWelcome keys and catalog, the two scripts and the scan module);
- the route and template edits.

The migration file is commit 1decb509.
