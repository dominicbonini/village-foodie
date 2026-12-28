#!/usr/bin/env node
// scripts/emails-i18n-1.cjs — emails-i18n-1 (15 December 2026, docs/emails-i18n-1-report.md): every email a customer, operator, team
// member or demo visitor reads is in their language and direction; the operator welcome email (Part C) is Dominic's wording, sent,
// recorded and resendable. No network, no database: every send goes to a stand-in that keeps the message.
//
//   §1  the inventory: every file that posts to the email provider is either a USER sender (its templates scanned in §2) or on the
//       ADMIN-ONLY list (English by design); a new sender on neither list fails.
//   §2  NO HARD-CODED ENGLISH in a user email template (scripts/_emails-i18n-scan.cjs): typed words outside message keys fail, except
//       the admin-only spans listed in SKIP.
//   §3  every user email rendered in en-GB, en-US, fr-FR, es-ES, de-DE, pt-BR, ja-JP, ar-AE: Arabic reads right to left; no other
//       language does; no English sentence of the en-GB rendering survives in a non-English one; English is byte-identical through
//       the direction helper. With --write each rendering is saved to docs/emails-i18n-1/html/<email>--<locale>.html.
//   §4  the welcome email: the approved English, the stores line (both / one / neither), the resend without a password, the country's
//       Reply-To, a failed send RECORDED as failed and shown so, a resend recorded as sent; the route lowercases and records.
//   §5  emails-i18n-1b (15 December 2026, docs/emails-i18n-1b-report.md): the resend's shorter line ("Forgot your temporary password?
//       Use “<the login page's own Forgot label>” on the login page.") in every language; ONE ORANGE IN EVERY EMAIL — the logo's,
//       lib/brand HATCHGRAB_LOGO_ORANGE_HEX (#F26B1D): no other orange typed in any email template (source) or present in any rendering,
//       every button in it, the pale panel a tint of it; HATCHGRAB_ORANGE_HEX (the plans PDF) kept.
//   §6  emails-i18n-1c (15 December 2026, docs/emails-i18n-1c-report.md): the "No upcoming events" email moved out of the scraper into the
//       app (lib/empty-schedule-email.ts, app/api/scraper/empty-schedule-email): its keys in every language (voseo for es-AR/UY/PY),
//       the Manage buttons' own labels quoted, the scraper only asking; switched off until EMPTY_SCHEDULE_EMAIL=on; and the welcome
//       email's voseo overrides (es-AR/UY/PY) that emails-i18n-1 missed.
//   §7  emails-i18n-1e (15 December 2026, docs/emails-i18n-1e-report.md): Dominic's answers — ACTIVE TRUCKS ONLY (a running trial or a
//       paid plan; never inactive, expired or paused by billing: lib/empty-schedule-eligibility.ts, asked by the route before it sends,
//       failing closed) and "Add event — add your dates one at a time" in every language. Still switched off (Dominic switches it on).
/* eslint-disable @typescript-eslint/no-require-imports -- a CommonJS harness, like every scripts/*.cjs */
'use strict'
require('./_disk-guard.cjs').guard(__filename)
require('./_harness-tmp.cjs')
const fs = require('fs'); const path = require('path')
const { execFileSync } = require('child_process')
const kit = require('./_render-kit.cjs')({ cacheTag: 'emails-i18n-1' })
const { REPO } = kit
const { scanFile } = require('./_emails-i18n-scan.cjs')
const PROD = { define: { 'process.env.NODE_ENV': '"production"' } }
const OUT = path.join(REPO, 'docs/emails-i18n-1/html')
const WRITE = process.argv.includes('--write')   // the sweep never writes into the repository; --write saves the renderings
if (WRITE) fs.mkdirSync(OUT, { recursive: true })
let pass = 0, fail = 0
const t = (name, ok, detail) => { if (ok) { pass++; if (process.env.VERBOSE) console.log(`  ✓ ${name}`) } else { fail++; console.log(`  🔴 ${name}${detail !== undefined ? `\n      ${String(detail).slice(0, 700)}` : ''}`) } }
const head = s => console.log(`\n── ${s}`)
const read = f => fs.readFileSync(path.join(REPO, f), 'utf8')

// ══ §1 THE INVENTORY ═══════════════════════════════════════════════════════════════════════════════════════════════════════════
const ENDPOINT = 'api.brevo.com/v3/smtp/email'
/** Files that post to the provider and whose mail a customer, operator, team member or demo visitor reads → their templates. */
const USER_SENDERS = {
  'lib/email.ts': 'order confirmation, ready, updated, refund, cancellation, event cancellation, the operator\'s new-order email (and the admin alerts that pass through sendConfirmationEmail)',
  'lib/email-signup.ts': 'sign-up verification and the self-serve welcome',
  'lib/demo-link-email.ts': 'the demo link',
  'lib/demo-followup.ts': 'the founder\'s demo follow-up',
  'lib/operator-welcome.ts': 'the operator welcome email (Admin › create operator, resends)',
  'lib/paperwork/email.ts': 'paperwork share and reminder',
  'lib/reviews/email.ts': 'review request',
  'lib/loyalty/email.ts': 'the stamp card\'s reward-ready email (loyalty-2, 25 Dec 2026 — ⚠️ RE-PINNED: a new user sender, its words in emailLoyalty)',
  'lib/billing/mailer.ts': 'billing emails (composed in lib/billing/emails.ts)',
  'lib/till/archive-mailer.ts': 'the till archive (composed in lib/till/archive-email.ts)',
  'app/api/auth/forgot-password/route.ts': 'password reset (composed in lib/account-emails.ts)',
  'app/api/auth/change-email/route.ts': 'verify a new login email (lib/account-emails.ts)',
  'app/api/auth/resend-verification/route.ts': 'the same, resent (lib/account-emails.ts)',
  'app/api/manage/route.ts': 'Manage › Team invite (lib/account-emails.ts)',
  // ⚠️ RE-PINNED (demo-emails-dedupe-2, 28 December 2026): app/api/demo/save-email/route.ts left this list — it no longer posts itself; it
  // sends the one demo-link email through lib/demo-link-email.ts (above). Its "your demo is saved" email (account-emails) is gone.
  'app/api/account/request-deletion/route.ts': 'deletion scheduled, to the owners (lib/account-emails.ts) — and an admin copy (SKIP)',
}
/** Files whose every email is read only by Dominic / the support inbox: English by design (35.an-20). */
const ADMIN_ONLY = {
  'lib/contact-server.ts': 'contact-form and demo "Questions?" messages to the support inbox (no auto-reply to the visitor)',
  'app/api/cron/account-deletion-due/route.ts': 'deletion-due reminders to Dominic',
  'app/api/cron/demo-cleanup/route.ts': 'demo cleanup alerts to Dominic',
  'app/api/demo/build-request/route.ts': '"menu build requested" to Dominic',
  // emails-i18n-1c: scripts/run-scraper.js no longer posts to the provider — its one email ("No upcoming events", to the OPERATOR, not
  // Dominic as this list once said) is written and sent by app/api/scraper/empty-schedule-email through lib/email.ts.
}
/** The other transport: SMTP through nodemailer (Dominic's own mailbox). Outreach rows and Admin › Inbox replies — authored or written
 *  by Dominic per recipient, so their language is his choice (the Inbox translates his English into the enquirer's); report only. */
const SMTP_SENDERS = ['lib/outreach-mail-deliver.ts', 'lib/outreach-mail-envelope.ts', 'lib/inbox/send.ts', 'app/api/admin/outreach/mail-health/route.ts']
/** Template files of the user emails (§2 scans them; the senders above that compose elsewhere point here). */
const TEMPLATE_FILES = [
  'lib/email.ts', 'lib/email-signup.ts', 'lib/demo-link-email.ts', 'lib/demo-followup.ts', 'lib/operator-welcome.ts', 'lib/account-emails.ts',
  'lib/paperwork/email.ts', 'lib/reviews/email.ts', 'lib/loyalty/email.ts', 'lib/billing/emails.ts', 'lib/till/archive-email.ts', 'lib/custom-domain/copy.ts', 'lib/email-privacy.ts',
  'lib/orders/reject-order.ts', 'app/api/dashboard/action/route.ts', 'app/api/inbound-schedule/route.ts', 'app/api/orders/submit/route.ts', 'lib/payments/promote-draft.ts',
  'app/api/auth/forgot-password/route.ts', 'app/api/auth/change-email/route.ts', 'app/api/auth/resend-verification/route.ts', 'app/api/manage/route.ts',
  'app/api/demo/save-email/route.ts', 'app/api/account/request-deletion/route.ts', 'app/api/admin/create-operator/route.ts',
  'lib/empty-schedule-email.ts', 'app/api/scraper/empty-schedule-email/route.ts',   // emails-i18n-1c
  // ⚠️ RE-PINNED (accounting-1, 25 December 2026): the "couldn't send your sales" email to the operator — composed here, sent through
  // lib/email.ts sendConfirmationEmail (no new sender), its words in emailAccounting.
  'lib/accounting/email.ts',
]
/** Admin-only spans inside user files: a literal containing this text is Dominic's, English by design. */
const SKIP = {
  'app/api/account/request-deletion/route.ts': ['requested account deletion', '[ACTION] Account deletion requested'],
  'lib/custom-domain/copy.ts': ['The operator has not been shown'],
}

head('§1 the inventory: every sender is a user sender or admin-only')
const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', 'app', 'lib', 'components', 'supabase/functions', 'scripts/run-scraper.js'], { cwd: REPO, encoding: 'utf8' })
  .split('\n').filter(f => /\.(ts|tsx|js|mjs|cjs)$/.test(f) && fs.existsSync(path.join(REPO, f)))
const senders = files.filter(f => read(f).includes(ENDPOINT))
const unlisted = senders.filter(f => !(f in USER_SENDERS) && !(f in ADMIN_ONLY))
t(`§1 every file that posts to the email provider is listed (${senders.length} files)`, !unlisted.length, unlisted.join(', '))
const gone = [...Object.keys(USER_SENDERS), ...Object.keys(ADMIN_ONLY)].filter(f => !senders.includes(f))
t('§1 every listed sender still posts to the provider (the lists are current)', !gone.length, gone.join(', '))
const smtp = files.filter(f => /from 'nodemailer'/.test(read(f)))
t('§1 the only SMTP (nodemailer) senders are outreach and Admin › Inbox', JSON.stringify(smtp.sort()) === JSON.stringify([...SMTP_SENDERS].sort()), smtp.join(', '))
t('§1 create-operator no longer posts itself: it goes through lib/operator-welcome.ts', !read('app/api/admin/create-operator/route.ts').includes(ENDPOINT))

// ══ §2 NO HARD-CODED ENGLISH ════════════════════════════════════════════════════════════════════════════════════════════════════
head('§2 no user-facing English typed into a user email template')
let skippedCount = 0
for (const f of TEMPLATE_FILES) {
  const r = scanFile(f, SKIP[f] || [])
  skippedCount += r.skipped.length
  t(`§2 ${f}: no English outside message keys`, !r.found.length, r.found.map(x => `line ${x.line}: ${x.words.join(' ')} — ${x.sample}`).join('\n      '))
}
for (const [f, marks] of Object.entries(SKIP)) {
  const r = scanFile(f, marks)
  t(`§2 ${f}: the admin-only span is still there and still the only English (${marks[0]})`, r.skipped.length >= 1 && !r.found.length)
}
// The scanner itself: a planted English line in a copy of a template must be caught (so §2 cannot pass by seeing nothing).
{
  const tmp = path.join(REPO, 'node_modules/.cache/emails-i18n-1-plant.ts')
  fs.mkdirSync(path.dirname(tmp), { recursive: true })
  fs.writeFileSync(tmp, read('lib/account-emails.ts').replace("<p>${t('requested')}</p>", "<p>${t('requested')}</p><p>Your link expires soon</p>"))
  const r = scanFile(path.relative(REPO, tmp))
  t('§2 the scanner catches a planted English sentence', r.found.some(x => x.words.includes('expires')), JSON.stringify(r.found))
  fs.writeFileSync(tmp, read('lib/operator-welcome.ts').replace("subject: t('subject')", "subject: 'Your account is ready'"))
  t('§2 the scanner catches a typed subject line', scanFile(path.relative(REPO, tmp)).found.some(x => x.sample.startsWith('subject:')))
  fs.rmSync(tmp, { force: true })
}

;(async () => {
  // ══ §3 EVERY USER EMAIL, EIGHT LANGUAGES ═══════════════════════════════════════════════════════════════════════════════════
  const sent = []
  const keep = async (_url, init) => { sent.push(JSON.parse(init.body)); return { ok: true, status: 201, text: async () => '{"messageId":"<harness@smtp-relay>"}', json: async () => ({ messageId: '<harness@smtp-relay>' }) } }
  globalThis.fetch = keep
  process.env.BREVO_API_KEY = 'harness-dummy-not-a-key'
  process.env.NEXT_PUBLIC_HATCHGRAB_URL = 'https://www.hatchgrab.com'
  // Built as production builds it: the words come from the bundled message files and the full formatter (a development bundle reads
  // messages/*.json from disk precompiled — i18n-dev-reload — which only Next's format-only formatter reads).
  const E = await kit.bundle('ei1-emails', [
    "export { withEmailDirection, isRtlEmailLocale, emailOrangeTint } from '@/lib/email-layout'",
    "export { HATCHGRAB_LOGO_ORANGE_HEX, HATCHGRAB_ORANGE_HEX } from '@/lib/brand'",
    "export { composeOperatorWelcome, sendWelcomeEmail, welcomeLoginUrl } from '@/lib/operator-welcome'",
    "export { passwordResetEmail, changeEmailVerifyEmail, resendVerificationEmail, teamInviteEmail, deletionScheduledEmail } from '@/lib/account-emails'",
    "export { sendSignupVerificationEmail, sendOperatorWelcomeEmail } from '@/lib/email-signup'",
    "export { sendDemoLinkEmail } from '@/lib/demo-link-email'",
    "export { renderFollowup, followupWords, isRtlLocale } from '@/lib/demo-followup'",
    "export { composeBillingEmail } from '@/lib/billing/emails'",
    "export { sendShareEmail, sendReminderEmail } from '@/lib/paperwork/email'",
    "export { reviewEmail } from '@/lib/reviews/email'",
    "export { composeArchiveEmail } from '@/lib/till/archive-email'",
    "export { liveEmail, instructionsEmail, recordRows } from '@/lib/custom-domain/copy'",
    "export { formatConfirmationEmail, formatNewOrderEmail, sendRefundEmail, sendCancellationEmail, sendEventCancellationEmail } from '@/lib/email'",
    "export { appStoreUrlFor, GOOGLE_PLAY_URL } from '@/lib/app-badges'",
    "export { composeEmptyScheduleEmail } from '@/lib/empty-schedule-email'",
    "export { composeAccountingFailureEmail } from '@/lib/accounting/email'",   // accounting-1 (re-pin)
    "export { emptyScheduleRefusal } from '@/lib/empty-schedule-eligibility'",
  ].join('\n'), PROD)
  const LOCALES = ['en-GB', 'en-US', 'fr-FR', 'es-ES', 'de-DE', 'pt-BR', 'ja-JP', 'ar-AE']
  const CURRENCY = { 'en-GB': 'GBP', 'en-US': 'USD', 'fr-FR': 'EUR', 'es-ES': 'EUR', 'de-DE': 'EUR', 'pt-BR': 'BRL', 'ja-JP': 'JPY', 'ar-AE': 'AED' }
  const ZONE = { 'en-GB': 'Europe/London', 'en-US': 'America/New_York', 'fr-FR': 'Europe/Paris', 'es-ES': 'Europe/Madrid', 'de-DE': 'Europe/Berlin', 'pt-BR': 'America/Sao_Paulo', 'ja-JP': 'Asia/Tokyo', 'ar-AE': 'Asia/Dubai' }
  const timeOf = l => l === 'en-US'
    ? { timeZone: ZONE[l], locale: l, timeFormat: '12h', dateOrder: 'mdy', weekStart: 'sunday' }
    : { timeZone: ZONE[l], locale: l, timeFormat: '24h', dateOrder: l === 'ja-JP' ? 'ymd' : 'dmy', weekStart: 'monday' }
  const moneyOf = l => ({ currency: CURRENCY[l], locale: l })
  const last = () => sent[sent.length - 1]
  const TRUCK = 'Forno Lupo'
  const ITEMS = [{ name: 'Margherita', quantity: 2, unit_price: 9.5 }, { name: 'Tiramisu', quantity: 1, unit_price: 4.5 }]

  /** Each user email, rendered in a locale → { subject, html, text? }. */
  const EMAILS = {
    'operator-welcome': async l => E.composeOperatorWelcome({ locale: l, truckName: TRUCK, email: 'owner@example.test', password: 'Tq7mNp3xKs2w', base: 'https://www.hatchgrab.com',
      stores: { ios: true, android: true }, appStoreUrl: E.appStoreUrlFor('GB'), googlePlayUrl: E.GOOGLE_PLAY_URL }),
    'operator-welcome-no-apps': async l => E.composeOperatorWelcome({ locale: l, truckName: TRUCK, email: 'owner@example.test', password: 'Tq7mNp3xKs2w', base: 'https://www.hatchgrab.com',
      stores: { ios: false, android: false }, appStoreUrl: E.appStoreUrlFor('GB'), googlePlayUrl: E.GOOGLE_PLAY_URL }),
    'operator-welcome-resend': async l => E.composeOperatorWelcome({ locale: l, truckName: TRUCK, email: 'owner@example.test', password: null, base: 'https://www.hatchgrab.com',
      stores: { ios: true, android: false }, appStoreUrl: E.appStoreUrlFor('GB'), googlePlayUrl: E.GOOGLE_PLAY_URL }),
    'password-reset': async l => E.passwordResetEmail({ locale: l, resetUrl: 'https://www.hatchgrab.com/reset-password?token=example' }),
    'change-email-verify': async l => E.changeEmailVerifyEmail({ locale: l, verifyUrl: 'https://www.hatchgrab.com/verify-email?token=example' }),
    'resend-verification': async l => E.resendVerificationEmail({ locale: l, verifyUrl: 'https://www.hatchgrab.com/verify-email?token=example' }),
    'team-invite': async l => E.teamInviteEmail({ locale: l, truckName: TRUCK, name: 'Sam Rivera', role: 'manager', inviteUrl: 'https://www.hatchgrab.com/reset-password?token=example&invite=true' }),
    // ⚠️ RE-PINNED (demo-emails-dedupe-2): 'demo-saved' is gone — save-email sends 'demo-link' (below).
    'deletion-scheduled': async l => E.deletionScheduledEmail({ locale: l, truckNames: [TRUCK], dueLabel: '14 January 2027', days: 30 }),
    'signup-verify': async l => { await E.sendSignupVerificationEmail({ to: 'test@example.test', firstName: 'Sam', truckName: TRUCK, verifyUrl: 'https://www.hatchgrab.com/api/auth/verify-signup?token=example', locale: l }); const m = last(); return { subject: m.subject, html: m.htmlContent, text: m.textContent } },
    'signup-welcome': async l => { await E.sendOperatorWelcomeEmail({ to: 'test@example.test', firstName: 'Sam', truckName: TRUCK, manageUrl: 'https://www.hatchgrab.com/manage', locale: l, trialMonths: 3 }); const m = last(); return { subject: m.subject, html: m.htmlContent, text: m.textContent } },
    'demo-link': async l => { await E.sendDemoLinkEmail({ to: 'test@example.test', slug: 'example', expiresAt: '2026-12-22T12:00:00Z', locale: l, time: timeOf(l), base: 'https://www.hatchgrab.com' }); const m = last(); return { subject: m.subject, html: m.htmlContent, text: m.textContent } },
    // RE-PINNED (demo-emails-dedupe-2): with its "Stop these emails" link, as sent
    'demo-followup': async l => E.renderFollowup(E.followupWords(l), { rtl: E.isRtlLocale(l), stopUrl: 'https://www.hatchgrab.com/api/demo/email-stop?h=example&s=example&l=' + l }),
    'billing-payment-failed': async l => E.composeBillingEmail({ kind: 'payment_failed', ref: 'in_example', params: { amountMinor: 2900, method: 'card', hasPaymentMethod: true, payUrl: null, lastDay: '2026-12-22' } },
      { locale: l, timeZone: ZONE[l], money: moneyOf(l), truckName: TRUCK, firstName: 'Sam', billingUrl: 'https://www.hatchgrab.com/manage?tab=billing', planName: () => 'Pro' }, 'test@example.test'),
    'paperwork-share': async l => { await E.sendShareEmail({ to: 'test@example.test', truckName: TRUCK, replyTo: null, locale: l, time: timeOf(l), docs: [{ name: 'Public liability insurance', expiresOn: '2027-03-12', dateLabel: 'expires' }], message: null, eventName: null, url: 'https://www.hatchgrab.com/docs/example', until: '2027-01-15' }, keep); const m = last(); return { subject: m.subject, html: m.htmlContent, text: m.textContent } },
    'paperwork-reminder': async l => { await E.sendReminderEmail({ to: 'test@example.test', truckName: TRUCK, locale: l, time: timeOf(l), today: '2026-12-15', docs: [{ name: 'Public liability insurance', expiresOn: '2027-01-10', dateLabel: 'expires', stage: 'month' }], url: 'https://www.hatchgrab.com/manage?tab=paperwork' }, keep); const m = last(); return { subject: m.subject, html: m.htmlContent, text: m.textContent } },
    'review-request': async l => E.reviewEmail({ locale: l, truckName: TRUCK, reviewUrl: 'https://www.hatchgrab.com/review/example', unsubscribeUrl: 'https://www.hatchgrab.com/unsubscribe/example' }),
    'till-archive': async l => E.composeArchiveEmail({ to: 'test@example.test', locale: l, timeZone: ZONE[l], from: '2026-01-01', to_: '2026-12-31', link: 'https://www.hatchgrab.com/archive/example', hash: 'abc123' }),
    // emails-i18n-1c: as sent — sendConfirmationEmail applies the direction from its locale
    'empty-schedule': async l => { const m = E.composeEmptyScheduleEmail({ locale: l, truckName: TRUCK, firstName: 'Sam', manageUrl: 'https://www.hatchgrab.com/manage/example?tab=schedule' }); return { ...m, html: E.withEmailDirection(l, m.html) } },
    // accounting-1 (re-pin): the "couldn't send your sales" email — as sent (sendConfirmationEmail applies the direction)
    'accounting-failure': async l => { const m = E.composeAccountingFailureEmail({ locale: l, truckName: TRUCK, program: 'Xero', day: '1 Dec', settingsUrl: 'https://www.hatchgrab.com/manage/example?tab=settings#accounting' }); return { ...m, html: E.withEmailDirection(l, m.html) } },
    'custom-domain-live': async l => E.liveEmail({ truckName: TRUCK, address: 'order.fornolupo.example', locale: l }),
    'custom-domain-instructions': async l => E.instructionsEmail({ truckName: TRUCK, address: 'order.fornolupo.example', providerLabel: null, operatorEmail: 'owner@example.test', locale: l,
      rows: E.recordRows({ locale: l, provider: null, subdomainLabel: 'order', cnameTarget: 'cname.hatchgrab.com' }) }),
    'order-confirmation': async l => E.formatConfirmationEmail({ orderId: 'A12', orderKey: 'k-example', truckName: TRUCK, customerName: 'Sam', slot: '18:30', items: ITEMS, deals: [], discountAmt: 0, total: 23.5,
      notes: null, autoAccepted: true, phoneCountry: 'GB', baseUrl: 'https://www.hatchgrab.com', truckSlug: 'forno-lupo', money: moneyOf(l), time: timeOf(l), venueName: 'Market Square', venueTown: 'Ely' }),
    'order-new-operator': async l => E.formatNewOrderEmail({ orderId: 'A12', customerName: 'Sam', slot: '18:30', items: ITEMS, deals: [], total: 23.5, notes: null, money: moneyOf(l), time: timeOf(l), venueName: 'Market Square', venueTown: 'Ely' }),
    'order-refund': async l => { await E.sendRefundEmail({ to: 'test@example.test', customerName: 'Sam', orderId: 'A12', truckName: TRUCK, amountMinor: 950, chargedMinor: 2350, money: moneyOf(l) }); const m = last(); return { subject: m.subject, html: m.htmlContent, text: m.textContent } },
    'order-cancellation': async l => { await E.sendCancellationEmail({ to: 'test@example.test', customerName: 'Sam', orderId: 'A12', truckName: TRUCK, reason: null, paymentStatus: null, money: moneyOf(l) }); const m = last(); return { subject: m.subject, html: m.htmlContent, text: m.textContent } },
    'event-cancellation': async l => { await E.sendEventCancellationEmail({ to: 'test@example.test', customerName: 'Sam', orderId: 'A12', truckName: TRUCK, venueName: 'Market Square', village: 'Ely', eventDate: '2026-12-20', note: null, paymentStatus: null, time: timeOf(l) }); const m = last(); return { subject: m.subject, html: m.htmlContent, text: m.textContent } },
  }
  const NO_LOGO = ['order-confirmation', 'order-refund', 'order-cancellation', 'event-cancellation', 'custom-domain-live', 'custom-domain-instructions', 'demo-followup']
  const textOf = html => String(html).replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ').replace(/\s+/g, ' ').trim()
  const sentences = s => textOf(s).split(/(?<=[.!?:])\s+/).map(x => x.trim()).filter(x => x.length >= 24 && /[a-z]{3,}.*\s.*[a-z]{3,}/i.test(x))
  const rendered = {}
  head(`§3 ${Object.keys(EMAILS).length} user emails × ${LOCALES.length} languages`)
  for (const [name, fn] of Object.entries(EMAILS)) {
    rendered[name] = {}
    for (const l of LOCALES) {
      let m
      try { m = await kit.quietAsync ? await kit.quietAsync(() => fn(l)) : await fn(l) } catch (e) { t(`§3 ${name} ${l} renders`, false, e && e.stack); continue }
      rendered[name][l] = m
      if (WRITE) fs.writeFileSync(path.join(OUT, `${name}--${l}.html`), `<!-- subject: ${String(m.subject).replace(/--/g, '—')} -->\n${m.html}`)
    }
    const r = rendered[name]
    // the lib/brand logo on every HatchGrab email; the truck's own letters (order emails to its customers, the custom-domain notes to
    // its web helper) and Dominic's personal follow-up carry none by design (docs/brand-register.md "What carries no logo")
    const logoWanted = !NO_LOGO.includes(name)
    const logoOk = LOCALES.every(l => !r[l] || /src="https:\/\/www\.hatchgrab\.com\/logos\/hatchgrab-logo\.png\?v=\d+"/.test(r[l].html) === logoWanted)
    t(`§3 ${name}: ${logoWanted ? 'carries the lib/brand logo' : 'no HatchGrab logo (by design)'} in every language`, logoOk)
    const rtlOk = r['ar-AE'] && /dir="rtl"/.test(r['ar-AE'].html)
    t(`§3 ${name}: Arabic reads right to left`, rtlOk)
    const ltrLeak = LOCALES.filter(l => l !== 'ar-AE' && r[l] && /dir="rtl"/.test(r[l].html))
    t(`§3 ${name}: no left-to-right language is turned right to left`, !ltrLeak.length, ltrLeak.join(', '))
    const enSent = r['en-GB'] ? sentences(r['en-GB'].html).concat(r['en-GB'].subject ? [r['en-GB'].subject] : []).filter(s => s.length >= 24 && !/Forno Lupo|example|hatchgrab\.com/.test(s)) : []
    for (const l of LOCALES.filter(x => !x.startsWith('en-'))) {
      if (!r[l]) continue
      const leak = enSent.filter(s => textOf(r[l].html).includes(s) || String(r[l].subject).includes(s))
      t(`§3 ${name} ${l}: no English sentence left in it`, !leak.length, leak.slice(0, 3).join(' | '))
      t(`§3 ${name} ${l}: a subject in the language (not the English one)`, !r['en-GB'] || r[l].subject !== r['en-GB'].subject, `${r[l].subject}`)
    }
    if (r['en-GB']) t(`§3 ${name}: English is untouched by the direction helper`, E.withEmailDirection('en-GB', r['en-GB'].html) === r['en-GB'].html && E.withEmailDirection('en-US', r['en-GB'].html) === r['en-GB'].html)
  }
  t('§3 the direction helper is idempotent on a fragment and a document', (() => {
    const f = E.withEmailDirection('ar-AE', '<p>x</p>'); const d = E.withEmailDirection('ar-AE', '<html lang="ar-AE"><body style="x">y</body></html>')
    return E.withEmailDirection('ar-AE', f) === f && E.withEmailDirection('ar-AE', d) === d && /<html dir="rtl" lang="ar-AE">/.test(d) && /<body dir="rtl" style="x">/.test(d)
  })())

  // ══ §4 THE WELCOME EMAIL ═══════════════════════════════════════════════════════════════════════════════════════════════════
  head('§4 the operator welcome email (Part C)')
  const W = rendered['operator-welcome']['en-GB']
  const wText = W.text
  const APPROVED = [
    'Hi,', 'Your HatchGrab account for Forno Lupo is ready.', 'Email: owner@example.test', 'Temporary password: Tq7mNp3xKs2w',
    "You'll choose your own password when you first log in.", 'Next:', '1. Check your menu and allergens.', "2. Add when and where you're trading.",
    '3. Get the HatchGrab app for your tablet or phone: App Store', 'Any questions, just reply to this email.', 'Dominic', 'Founder, HatchGrab',
  ]
  t('§4 the subject is exactly "Your HatchGrab account is ready"', W.subject === 'Your HatchGrab account is ready', W.subject)
  t('§4 the approved English, line by line, in the plain-text part', APPROVED.every(a => wText.includes(a)), APPROVED.filter(a => !wText.includes(a)).join(' | '))
  t('§4 the approved order of the lines', APPROVED.map(a => wText.indexOf(a)).every((v, i, arr) => i === 0 || v > arr[i - 1]))
  t('§4 the HTML has the same lines, the Log in button to the login page, and the two store links', ['Your HatchGrab account for <strong>Forno Lupo</strong> is ready.', '>Log in</a>', 'href="https://www.hatchgrab.com/login"',
    'Temporary password: <code', "You'll choose your own password when you first log in.", 'Check your menu and allergens.', "Add when and where you're trading.", '>App Store</a> · <a', '>Google Play</a>', 'Any questions, just reply to this email.', 'Dominic<br/>Founder, HatchGrab']
    .every(s => W.html.includes(s.replace(/'/g, '&#39;')) || W.html.includes(s)), W.html.slice(0, 1600))
  t('§4 the logo comes from lib/brand (the versioned PNG), nowhere typed', /src="https:\/\/www\.hatchgrab\.com\/logos\/hatchgrab-logo\.png\?v=\d+"/.test(W.html))
  const N = rendered['operator-welcome-no-apps']['en-GB']
  t('§4 a country with neither app: line 3 is gone and the list has two steps', !/App Store|Google Play|Get the HatchGrab app/.test(N.html + N.text) && /\n2\. Add when/.test(N.text) && !/\n3\./.test(N.text))
  const R = rendered['operator-welcome-resend']['en-GB']
  t('§4 one app only: just that store', /App Store/.test(R.text) && !/Google Play/.test(R.text))
  t('§4 a plain resend shows NO password and points at "Forgot your password?"', !/Temporary password|Tq7mNp3xKs2w/.test(R.html + R.text) && R.text.includes('Forgot your temporary password? Use “Forgot your password?” on the login page.'))
  t('§4 a non-English welcome opens the login page in its language', rendered['operator-welcome']['fr-FR'].html.includes('href="https://www.hatchgrab.com/login?lang=fr-FR"') && E.welcomeLoginUrl('https://www.hatchgrab.com', 'en-US') === 'https://www.hatchgrab.com/login')
  t('§4 the French resend quotes the French login page\'s own "Forgot" label', rendered['operator-welcome-resend']['fr-FR'].text.includes('Mot de passe oublié'))

  // The server side, against an in-memory database and a provider stand-in.
  // The country's language comes from the real localeForTruck; its country loader is answered from the same rows (the loader itself
  // refuses partial rows — it is proven by its own harnesses).
  const S = await kit.bundle('ei1-welcome-server', "export { sendAndRecordWelcome, welcomeStatusFor, welcomeFactsFor, generateTempPassword } from '@/lib/operator-welcome-server'",
    { ...PROD, stubs: { '@/lib/country-settings': "export async function getCountrySettings(c) { const r = globalThis.__ei1Countries.find(x => x.country_code === c); if (!r) throw new Error('no row'); return { locale: r.locale } }" } })
  const rows = { trucks: [{ id: 'ei1-truck-fr', name: 'Le Camion Test', country: 'FR' }, { id: 'ei1-truck-gb', name: 'Test Kitchen', country: 'GB' }, { id: 'ei1-truck-xx', name: 'No Apps Truck', country: 'LU' }],
    country_settings: [{ country_code: 'FR', ios_app_available: true, android_app_available: true, locale: 'fr-FR' }, { country_code: 'GB', ios_app_available: true, android_app_available: true, locale: 'en-GB' },
      { country_code: 'LU', ios_app_available: false, android_app_available: false, locale: 'fr-LU' }],
    operator_welcome_emails: [] }
  const fakeDb = {
    from(table) {
      const all = rows[table] || (rows[table] = [])
      const q = (filters = []) => ({
        eq(c, v) { return q([...filters, r => String(r[c]) === String(v)]) },
        order(c, o) { return { limit: n => Promise.resolve({ data: all.filter(r => filters.every(f => f(r))).sort((a, b) => (a[c] < b[c] ? 1 : -1) * (o.ascending ? -1 : 1)).slice(0, n), error: null }) } },
        maybeSingle() { return Promise.resolve({ data: all.find(r => filters.every(f => f(r))) || null, error: null }) },
      })
      return { select: () => q(), insert: row => { all.push({ id: `row-${all.length + 1}`, ...row }); return Promise.resolve({ data: null, error: null }) } }
    },
  }
  // the country loader the locale reads: fr-FR for FR, en-GB for GB (the kit's database stand-in answers country_settings)
  globalThis.__ei1Countries = rows.country_settings
  let clock = Date.parse('2026-12-15T10:00:00Z')
  const deps = (fetchImpl, aliases = ['bonjour@hatchgrab.com', 'hola@hatchgrab.com']) => ({ db: fakeDb, fetchImpl, apiKey: 'harness-dummy', aliases: async () => aliases, base: 'https://www.hatchgrab.com', now: () => new Date(clock += 60_000) })
  const facts = await S.welcomeFactsFor(deps(keep), 'ei1-truck-fr').catch(e => ({ error: e.message }))
  t('§4 a French truck: French, both stores, Reply-To bonjour@ (the country\'s {email})', facts.locale === 'fr-FR' && facts.stores.ios && facts.stores.android && facts.replyTo === 'bonjour@hatchgrab.com', JSON.stringify(facts))
  const factsGb = await S.welcomeFactsFor(deps(keep), 'ei1-truck-gb').catch(e => ({ error: e.message }))
  t('§4 a GB truck: Reply-To hello@', factsGb.replyTo === 'hello@hatchgrab.com', JSON.stringify(factsGb))
  const factsNoAlias = await S.welcomeFactsFor(deps(keep, []), 'ei1-truck-fr').catch(e => ({ error: e.message }))
  t('§4 the French alias not set up → hello@ (the helper\'s fallback)', factsNoAlias.replyTo === 'hello@hatchgrab.com', JSON.stringify(factsNoAlias))
  const factsLu = await S.welcomeFactsFor(deps(keep), 'ei1-truck-xx').catch(e => ({ error: e.message }))
  t('§4 a country with neither app: no stores', factsLu.stores && !factsLu.stores.ios && !factsLu.stores.android, JSON.stringify(factsLu))

  const failing = async () => ({ ok: false, status: 400, text: async () => '{"code":"invalid_parameter","message":"email is not valid: owner@example.test"}' })
  const a1 = await S.sendAndRecordWelcome(deps(failing), { operatorId: 'op-1', truckId: 'ei1-truck-gb', email: 'owner@example.test', password: 'Tq7mNp3xKs2w', kind: 'created', sentBy: 'admin-1' })
  const st1 = await S.welcomeStatusFor(fakeDb, 'ei1-truck-gb')
  t('§4 a FAILED send is recorded as failed, with the reason and no address in it', !a1.result.ok && a1.recorded && st1 && st1.status === 'failed' && st1.kind === 'created' && /Brevo 400/.test(st1.error) && !/owner@example\.test/.test(st1.error), JSON.stringify(st1))
  sent.length = 0
  const a2 = await S.sendAndRecordWelcome(deps(keep), { operatorId: 'op-1', truckId: 'ei1-truck-gb', email: 'owner@example.test', password: null, kind: 'resend', sentBy: 'admin-1' })
  const st2 = await S.welcomeStatusFor(fakeDb, 'ei1-truck-gb')
  t('§4 the resend is sent and recorded as sent, with the provider\'s message id, and is now the latest', a2.result.ok && st2.status === 'sent' && st2.kind === 'resend' && st2.providerMessageId === '<harness@smtp-relay>', JSON.stringify(st2))
  const body = sent[0] || {}
  t('§4 the resend carries no password and says so', !/Temporary password/.test(body.htmlContent + body.textContent) && /Forgot your password\?/.test(body.textContent || ''), (body.textContent || '').slice(0, 400))
  t('§4 the resend went to the owner from hello@ with Reply-To hello@ (GB), with a text part and a tag', body.to?.[0]?.email === 'owner@example.test' && body.sender?.email === 'hello@hatchgrab.com' && body.replyTo?.email === 'hello@hatchgrab.com' && !!body.textContent && body.tags?.[0] === 'operator-welcome')
  const rowsGb = rows.operator_welcome_emails.filter(r => r.truck_id === 'ei1-truck-gb')
  t('§4 both attempts are kept (never lost): created/failed then resend/sent; no email or password stored', rowsGb.length === 2 && rowsGb[0].status === 'failed' && rowsGb[1].status === 'sent'
    && rowsGb.every(r => !JSON.stringify(r).includes('owner@example.test') && !JSON.stringify(r).includes('Tq7mNp3xKs2w')), JSON.stringify(rowsGb))
  const noKey = await S.sendAndRecordWelcome({ ...deps(keep), apiKey: undefined }, { operatorId: 'op-2', truckId: 'ei1-truck-fr', email: 'x@example.test', password: 'p', kind: 'created', sentBy: null })
  t('§4 no provider key on the server: recorded as failed with a plain reason', !noKey.result.ok && /not set up/.test(noKey.result.error))
  const pw = S.generateTempPassword()
  t('§4 the temporary-password rule is unchanged (12 characters from the same 54)', /^[ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789]{12}$/.test(pw), pw)

  // The routes and Admin, read from source (they need a live session and database to run).
  const co = read('app/api/admin/create-operator/route.ts')
  t('§4 create-operator saves the email trimmed and lower-cased (mondo-account-1)', /const email = typeof body\?\.email === 'string' \? body\.email\.trim\(\)\.toLowerCase\(\) : ''/.test(co))
  t('§4 create-operator sends through sendAndRecordWelcome with kind created and returns the outcome', /sendAndRecordWelcome\(\{ db: supabase as never \}, \{[\s\S]*?kind: 'created'/.test(co) && /welcome: \{ status:/.test(co))
  t('§4 create-operator keeps the temporary-password rules and must_change_password', /password: tempPassword,\s*email_confirm: true,\s*user_metadata: \{ must_change_password: true \}/.test(co) && /generateTempPassword\(\)/.test(co))
  const we = read('app/api/admin/welcome-email/route.ts')
  t('§4 the resend route: plain resend sets nothing; a new password only when asked, with must_change_password', /const newPassword = body\?\.newPassword === true/.test(we)
    && /let tempPassword: string \| null = null/.test(we) && /if \(newPassword\) \{[\s\S]*?tempPassword = generateTempPassword\(\)[\s\S]*?must_change_password: true/.test(we)
    && /password: tempPassword,\s*kind: newPassword \? 'resend_new_password' : 'resend'/.test(we))
  t('§4 the resend route is admin-only and returns the password only for "new"', /if \(!adminId\) return NextResponse\.json\(\{ error: 'Unauthorised' \}, \{ status: 401 \}\)/.test(we) && /\.\.\.\(tempPassword \? \{ tempPassword \} : \{\}\)/.test(we))
  const ws = read('components/admin/WelcomeEmailStatus.tsx')
  t('§4 Admin shows "Welcome email sent" / "Welcome email failed" and both resend buttons, the new password once', ['Welcome email sent', 'Welcome email failed', 'Resend welcome email', 'Resend with a new temporary password', 'New temporary password — copy this now'].every(s => ws.includes(s)))
  t('§4 Admin puts it on the truck (Operator account) and in the create pop-up', /<WelcomeEmailStatus key=\{editingTruck\.id\} truckId=\{editingTruck\.id\} \/>/.test(read('app/(app)/admin/page.tsx')) && /data-welcome-status="failed"/.test(read('app/(app)/admin/page.tsx')))
  t('§4 the migration: one new table, RLS on, no address/password columns', (() => { const m = read('supabase/migrations/20261158_emails_i18n_1_welcome_log.sql'); return /create table if not exists public\.operator_welcome_emails/.test(m) && /enable row level security/.test(m) && !/\b(email|password)\s+text/.test(m) })())

  // ══ §5 emails-i18n-1b ══════════════════════════════════════════════════════════════════════════════════════════════════════
  head('§5 emails-i18n-1b: the shorter resend line; one orange (the logo\'s) in every email')
  const msg = l => { try { return JSON.parse(read(`messages/${l}.json`)) } catch { return {} } }
  const bases = fs.readdirSync(path.join(REPO, 'messages')).filter(f => /^[a-z]{2,3}-[A-Z]{2}\.json$/.test(f)).map(f => f.slice(0, -5))
  const withNo = bases.filter(l => msg(l).emailOperatorWelcome?.noPassword !== undefined)
  t('§5 en-GB: "Forgot your temporary password? Use “{forgot}” on the login page."', msg('en-GB').emailOperatorWelcome?.noPassword === 'Forgot your temporary password? Use “{forgot}” on the login page.')
  const badNo = withNo.filter(l => (msg(l).emailOperatorWelcome.noPassword.match(/\{forgot\}/g) || []).length !== 1)
  t(`§5 every language's line (${withNo.length}) quotes the login page's own label once ({forgot})`, withNo.length >= 60 && !badNo.length, badNo.join(', '))
  const forgotOf = l => msg(l).auth?.login?.forgot ?? msg('en-GB').auth.login.forgot
  const labelMiss = LOCALES.filter(l => !rendered['operator-welcome-resend'][l] || !rendered['operator-welcome-resend'][l].text.includes(forgotOf(l)))
  t('§5 each rendered resend quotes ITS language\'s login label exactly (as the login page shows it)', !labelMiss.length, labelMiss.join(', '))

  const LOGO_ORANGE = '#F26B1D'
  // Tailwind's whole orange scale, the old wordmark orange (HATCHGRAB_ORANGE_HEX) and amber-600 (the deal accent it was) — none may
  // appear in an email. ⚠️ The amber WARNING panels (#fffbeb / #fde68a with #92400e / #b45309 words) are kept: not accents (report §3).
  const OTHER_ORANGES = ['#fff7ed', '#ffedd5', '#fed7aa', '#fdba74', '#fb923c', '#f97316', '#ea580c', '#c2410c', '#9a3412', '#7c2d12', '#431407', '#ef8b2c', '#d97706']
  const ORANGE_RE = new RegExp(OTHER_ORANGES.join('|'), 'i')
  t('§5 lib/brand: the logo orange is #F26B1D; HATCHGRAB_ORANGE_HEX (the plans PDF, not an email) kept as it was', E.HATCHGRAB_LOGO_ORANGE_HEX === LOGO_ORANGE && E.HATCHGRAB_ORANGE_HEX === '#EF8B2C')
  const codeOnly = src => src.replace(/\/\*[\s\S]*?\*\//g, '').split('\n').filter(x => !/^\s*\/\//.test(x)).join('\n')
  const ORANGE_FILES = [...new Set([...TEMPLATE_FILES, 'lib/email-layout.ts', 'lib/whatsapp/alert-copy.ts', 'scripts/run-scraper.js'])]   // the scraper: no email left in it (1c), kept so one cannot creep back
  const typed = ORANGE_FILES.filter(f => ORANGE_RE.test(codeOnly(read(f))) || /\bHATCHGRAB_ORANGE_HEX\b/.test(codeOnly(read(f))))
  t(`§5 no other orange typed in any email template (${ORANGE_FILES.length} files), nor HATCHGRAB_ORANGE_HEX`, !typed.length, typed.join(', '))
  const usesLogo = ['lib/email.ts', 'lib/email-layout.ts', 'lib/email-signup.ts', 'lib/operator-welcome.ts', 'lib/account-emails.ts', 'lib/demo-link-email.ts', 'lib/billing/emails.ts',
    'lib/paperwork/email.ts', 'lib/reviews/email.ts', 'lib/whatsapp/alert-copy.ts', 'app/api/inbound-schedule/route.ts', 'lib/empty-schedule-email.ts']
  const notImported = usesLogo.filter(f => !/import \{[^}]*\bHATCHGRAB_LOGO_ORANGE_HEX\b[^}]*\} from '@\/lib\/brand'/.test(read(f)))
  t('§5 every template with an orange imports HATCHGRAB_LOGO_ORANGE_HEX from lib/brand (one shared value)', !notImported.length, notImported.join(', '))
  const leftLiteral = ORANGE_FILES.filter(f => /'[^'`\n]*\$\{HATCHGRAB_LOGO_ORANGE_HEX\}[^'`\n]*'/.test(codeOnly(read(f))))
  t('§5 the orange is interpolated (in template literals, never a quoted \'${…}\')', !leftLiteral.length, leftLiteral.join(', '))
  const renderedOrange = [], noLogoButton = []
  for (const [name, byL] of Object.entries(rendered)) for (const [l, m] of Object.entries(byL)) {
    const html = String(m.html)
    if (ORANGE_RE.test(html) || html.includes('${')) renderedOrange.push(`${name} ${l}`)
    if (/<a [^>]*style="background:/i.test(html) && !new RegExp(`<a [^>]*style="background:${LOGO_ORANGE}`, 'i').test(html)) noLogoButton.push(`${name} ${l}`)
  }
  t(`§5 no other orange in any rendering (${Object.keys(rendered).length} emails × ${LOCALES.length} languages)`, !renderedOrange.length, renderedOrange.slice(0, 6).join(', '))
  t('§5 every button in every rendering is the logo orange', !noLogoButton.length, noLogoButton.slice(0, 6).join(', '))
  t('§5 the pale panel is a tint of the logo orange (8 % → #FEF3ED, 30 % → #FBD3BB; 100 % is the orange itself)', E.emailOrangeTint(8) === '#FEF3ED' && E.emailOrangeTint(30) === '#FBD3BB' && E.emailOrangeTint(100) === LOGO_ORANGE && E.emailOrangeTint(0) === '#FFFFFF')
  // A confirmation that waits for the truck (not auto-accepted) shows the pale panel — before #fff7ed / #fed7aa, now the logo orange's tint.
  const waiting = await kit.quietAsync(() => E.formatConfirmationEmail({ orderId: 'A12', orderKey: 'k-example', truckName: TRUCK, customerName: 'Sam', slot: '18:30', items: ITEMS,
    deals: [{ name: 'Meal deal', price: 9, slots: { Main: 'Margherita', Drink: 'Cola' } }], discountAmt: 0, total: 23.5, notes: null, autoAccepted: false, phoneCountry: 'GB',
    baseUrl: 'https://www.hatchgrab.com', truckSlug: 'forno-lupo', money: moneyOf('en-GB'), time: timeOf('en-GB'), venueName: 'Market Square', venueTown: 'Ely' }))
  const wh = String(waiting.html)
  t('§5 a waiting order\'s panel is the logo orange\'s tint (#FEF3ED on #FBD3BB), no Tailwind orange', /background:#FEF3ED;border:1px solid #FBD3BB/.test(wh) && !ORANGE_RE.test(wh), wh.match(/background:[^;]+;border:1px solid [^;]+/)?.[0])
  t('§5 its meal-deal line and price are the logo orange (were amber-600 #d97706)', /color:#F26B1D;font-size:13px">🎁 Meal deal/.test(wh) && /color:#F26B1D;font-weight:500">£9\.00/.test(wh), (wh.match(/🎁[^<]*/) || [])[0])

  // ══ §6 emails-i18n-1c ══════════════════════════════════════════════════════════════════════════════════════════════════════
  head('§6 emails-i18n-1c: the "No upcoming events" email, from the app, in the operator\'s language')
  const ES_KEYS = ['subject', 'hiName', 'intro', 'twoWays', 'importWay', 'manualWay', 'cta', 'breakLine', 'textLink']
  const holes = v => [...String(v).matchAll(/\{(\w+)\}|<\/?b>/g)].map(m => m[0]).sort().join(' ')
  const en = msg('en-GB').emailOperator.emptySchedule || {}
  t('§6 en-GB: the nine keys, the scraper\'s English kept (the two ways now quote the Manage buttons)', ES_KEYS.every(k => typeof en[k] === 'string')
    && en.intro === 'We checked your schedule but couldn\'t find any upcoming events listed.' && en.subject === 'No upcoming events showing for {truck}'
    && en.importWay === '<b>{import}</b> — upload a photo, PDF, or paste your schedule text'
    // ⚠️ RE-PINNED emails-i18n-1e (Dominic, 15 Dec 2026): manualWay was "— add them one at a time"; §7 checks the new line.
    && en.manualWay === '<b>{add}</b> — add your dates one at a time')
  const langs = bases.filter(l => msg(l).emailOperator?.newEvents?.hi !== undefined || l === 'es-MX')   // the full files (es-AR/UY/PY carry only their voseo lines)
  const missing = [], badHoles = []
  for (const l of langs) {
    const es = msg(l).emailOperator.emptySchedule
    if (!es || ES_KEYS.some(k => typeof es[k] !== 'string')) { missing.push(l); continue }
    for (const k of ES_KEYS) if (holes(es[k]) !== holes(en[k])) badHoles.push(`${l}.${k}`)
  }
  t(`§6 every language with the operator emails (${langs.length}) has all nine keys`, langs.length >= 60 && !missing.length, missing.join(', '))
  t('§6 every translation keeps its placeholders and bold tags exactly', !badHoles.length, badHoles.slice(0, 8).join(', '))
  const voseoGap = ['es-AR', 'es-UY', 'es-PY'].filter(l => {
    const m = msg(l)
    return !/podés/.test(m.emailOperator?.emptySchedule?.twoWays || '') || !/subí .* pegá/.test(m.emailOperator?.emptySchedule?.importWay || '')
      || !/Usá “\{forgot\}”/.test(m.emailOperatorWelcome?.noPassword || '') || !/^Revisá/.test(m.emailOperatorWelcome?.step1 || '') || !/^Agregá/.test(m.emailOperatorWelcome?.step2 || '')
  })
  t('§6 Argentina, Uruguay, Paraguay: voseo in this email AND in the welcome email (missed by emails-i18n-1)', !voseoGap.length, voseoGap.join(', '))
  const labelOf = (l, ns, key) => { for (const c of [l, 'en-GB']) { const v = msg(c)[ns]?.[key]; if (v) return v } return null }   // the 8 rendered locales are bases or inherit en-GB
  const btnMiss = LOCALES.filter(l => { const tx = textOf(rendered['empty-schedule'][l]?.html || ''); return !tx.includes(labelOf(l, 'manageScheduleImport', 'title')) || !tx.includes(labelOf(l, 'manageScheduleEvent', 'addEvent')) })
  t('§6 each rendering quotes ITS language\'s Manage buttons ("Import schedule", "Add event")', !btnMiss.length, btnMiss.join(', '))
  const greetMiss = LOCALES.filter(l => !textOf(rendered['empty-schedule'][l]?.html || '').includes('Sam'))
  t('§6 the operator is greeted by first name', !greetMiss.length, greetMiss.join(', '))
  const noName = LOCALES.filter(l => { const m = E.composeEmptyScheduleEmail({ locale: l, truckName: TRUCK, firstName: '  ', manageUrl: 'https://x.example/m' }); return !m.html.includes(msg(l).emailOperator?.newEvents?.hi ?? msg('en-GB').emailOperator.newEvents.hi) })
  t('§6 no first name → the "new events" email\'s own greeting', !noName.length, noName.join(', '))
  const esAR = E.composeEmptyScheduleEmail({ locale: 'es-AR', truckName: TRUCK, firstName: 'Sam', manageUrl: 'https://x.example/m' })
  const welAR = E.composeOperatorWelcome({ locale: 'es-AR', truckName: TRUCK, email: 'o@example.test', password: null, base: 'https://www.hatchgrab.com', stores: { ios: true, android: false }, appStoreUrl: E.appStoreUrlFor('AR'), googlePlayUrl: E.GOOGLE_PLAY_URL })
  t('§6 rendered es-AR: "podés … subí … pegá" here and "Usá … Revisá … Agregá" in the welcome resend', /podés/.test(esAR.html) && /subí/.test(esAR.html) && /Usá “/.test(welAR.text) && /Revisá/.test(welAR.text) && /Agregá/.test(welAR.text), welAR.text.slice(0, 300))
  const enText = rendered['empty-schedule']['en-GB'].text
  t('§6 a plain-text part: the link, no markup', enText.includes('You can add events at: https://www.hatchgrab.com/manage/example?tab=schedule') && !/[<>]/.test(enText), enText)
  const route = read('app/api/scraper/empty-schedule-email/route.ts')
  t('§6 the route: the scraper\'s secret, 401 without it', /const secret = process\.env\.INBOUND_SCHEDULE_SECRET/.test(route) && /if \(!secret \|\| body\?\.secret !== secret\) return NextResponse\.json\(\{ error: 'Unauthorised' \}, \{ status: 401 \}\)/.test(route))
  t('§6 the route: SWITCHED OFF unless EMPTY_SCHEDULE_EMAIL=on (it has never been sent; Dominic decides)', /if \(process\.env\.EMPTY_SCHEDULE_EMAIL !== 'on'\) return NextResponse\.json\(\{ ok: true, sent: false, reason: 'switched off' \}\)/.test(route)
    && route.indexOf("EMPTY_SCHEDULE_EMAIL !== 'on'") < route.indexOf('createClient('))
  t('§6 the route: the truck\'s country language, sent as HatchGrab through lib/email', /const locale = await localeForTruck\(truck\)/.test(route) && /sendConfirmationEmail\(\{[^}]*senderName: 'HatchGrab', locale \}\)/.test(route) && !route.includes(ENDPOINT))
  const sc = read('scripts/run-scraper.js')
  const fnSrc = sc.slice(sc.indexOf('async function checkEmptySchedule'), sc.indexOf('async function pruneScraperRunLog'))
  t('§6 the scraper writes no email and posts to no provider; it asks the app and stamps only a sent one', !sc.includes(ENDPOINT) && !/<div|<p>|subject:/.test(fnSrc)
    && /\/api\/scraper\/empty-schedule-email/.test(fnSrc) && /secret: INBOUND_SECRET, truckId: truck\.id/.test(fnSrc) && /if \(!j\.sent\)[\s\S]*?return;[\s\S]*?scraper_last_empty_notify_at/.test(fnSrc)
    && /if \(\(futureEvents \|\| 0\) > 0\) return;/.test(fnSrc) && /daysSinceLast < 14/.test(fnSrc))

  // ══ §7 emails-i18n-1e ══════════════════════════════════════════════════════════════════════════════════════════════════════
  head('§7 emails-i18n-1e: active trucks only; "add your dates one at a time"')
  t('§7 en-GB: "Add event — add your dates one at a time" (Dominic\'s wording), and the rendering shows it', en.manualWay === '<b>{add}</b> — add your dates one at a time'
    && textOf(rendered['empty-schedule']['en-GB'].html).includes('Add event — add your dates one at a time'))
  const oldLine = langs.filter(l => /add them one at a time/.test(msg(l).emailOperator?.emptySchedule?.manualWay || '') && l !== 'en-GB')
  t('§7 no language keeps the English "add them" line', !oldLine.length, oldLine.join(', '))
  const P = (key, o = {}) => ({ key, name: key, active: true, isPublic: true, isInternal: false, isTrial: false, isDemo: false, isExpiryFallback: false, isSignupDefault: false, ...o })
  const CAT = { plans: [P('trial', { isTrial: true, isInternal: true, isPublic: false, isSignupDefault: true }), P('payg', { isExpiryFallback: true }), P('pro'),
    P('tester', { isInternal: true, isPublic: false }), P('demo', { isDemo: true, isPublic: false }), P('retired', { active: false })], prices: [], features: [] }
  const NOW = new Date('2026-12-15T12:00:00Z'), FUTURE = '2027-01-15T00:00:00Z', PAST = '2026-12-01T00:00:00Z'
  const refusalOf = (truck, billing = null) => E.emptyScheduleRefusal({ country: 'GB', active: true, is_active: true, trial_expires_at: null, ...truck }, CAT, billing, NOW)
  const CASES = [
    ['trial running', refusalOf({ plan: 'trial', trial_expires_at: FUTURE }), null],
    ['trial running, billing trialling', refusalOf({ plan: 'trial', trial_expires_at: FUTURE }, 'trialling'), null],
    ['trial running, trucks.active false', refusalOf({ plan: 'trial', trial_expires_at: FUTURE, active: false }), 'inactive'],
    ['trial running, trucks.is_active false', refusalOf({ plan: 'trial', trial_expires_at: FUTURE, is_active: false }), 'inactive'],
    // ⚠️ RE-PINNED (emails-i18n-1f, 15 December 2026, Dominic): "a truck on Pay as you go after its trial is active and should
    // count. Only paused-by-billing or inactive trucks are excluded." — an ended plan is no longer refused.
    ['trial ended, billing off (now Pay as you go: active)', refusalOf({ plan: 'trial', trial_expires_at: PAST }), null],
    ['trial ended, billing active (paying)', refusalOf({ plan: 'trial', trial_expires_at: PAST }, 'active'), null],
    ['trial ended, billing past_due (inside days to pay)', refusalOf({ plan: 'trial', trial_expires_at: PAST }, 'past_due'), null],
    ['trial ended, billing paused (no card)', refusalOf({ plan: 'trial', trial_expires_at: PAST }, 'paused'), 'billing_paused'],
    ['Pro, no end date', refusalOf({ plan: 'pro' }), null],
    ['Pro, paused by billing (unpaid)', refusalOf({ plan: 'pro' }, 'paused'), 'billing_paused'],
    ['Pay as you go, end date passed, billing off', refusalOf({ plan: 'payg', trial_expires_at: PAST }), null],
    ['Pay as you go, end date passed, paused by billing', refusalOf({ plan: 'payg', trial_expires_at: PAST }, 'paused'), 'billing_paused'],
    ['Demo plan', refusalOf({ plan: 'demo' }), 'not_on_a_plan'],
    ['Tester plan', refusalOf({ plan: 'tester' }), 'not_on_a_plan'],
    ['inactive plan', refusalOf({ plan: 'retired' }), 'not_on_a_plan'],
    ['unknown plan key', refusalOf({ plan: 'nope' }), 'not_on_a_plan'],
    ['inactive wins over everything', refusalOf({ plan: 'demo', active: false }, 'paused'), 'inactive'],
  ]
  const caseMiss = CASES.filter(([, got, want]) => got !== want).map(([n, got, want]) => `${n}: got ${got}, want ${want}`)
  t(`§7 the rule, ${CASES.length} cases: a trial or a plan (an ended trial counts, 1f); never inactive, paused by billing, Demo or Tester`, !caseMiss.length, caseMiss.join(' · '))
  const iRefuse = route.indexOf('emptyScheduleRefusal('), iSend = route.indexOf('sendConfirmationEmail({'), iSwitch = route.indexOf("EMPTY_SCHEDULE_EMAIL !== 'on'")
  t('§7 the route asks the rule BEFORE sending (after the switch), with the truck\'s active/plan columns and billing\'s own status',
    iRefuse > iSwitch && iRefuse < iSend && /select\('id, name, country, operator_id, dashboard_token, active, is_active, plan, trial_expires_at'\)/.test(route)
    && /billingStatusOf\(await billingContextFor\(store, stored, catalog, now\)\)/.test(route) && /if \(!\(await billingSwitchOn\(\)\)\) return null/.test(route)
    && /if \(refusal\) return NextResponse\.json\(\{ ok: true, sent: false, reason: refusal \}\)/.test(route))
  t('§7 the route fails CLOSED: plan or billing unreadable → no email', /\} catch \(err\) \{[\s\S]{0,200}refusal = 'plan or billing unreadable'/.test(route))

  console.log(`\n${fail ? '✗' : '✅'} emails-i18n-1: ${pass} passed, ${fail} failed${skippedCount ? ` (${skippedCount} admin-only spans skipped by name)` : ''}`)
  process.exit(fail ? 1 : 0)
})().catch(e => { console.error(e); process.exit(1) })
