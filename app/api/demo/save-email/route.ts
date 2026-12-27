// app/api/demo/save-email/route.ts
// Stage 4 — the optional email capture, framed as SAVING what they already have.
//
// Authenticated by the demo's own dashboard_token, which the caller already holds (it's in their URL).
// That token is the demo's entire credential, so nothing weaker is needed and nothing stronger exists.
// Scoped hard to `demo-` trucks: a real operator's token must never reach this path.

import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { isDemoIdentifier } from '@/lib/demo'
import { saveDemoEmail, recordDemoVisitorEmail } from '@/lib/demo-session'
import { claimDemoLinkEmail, releaseDemoLinkEmail } from '@/lib/demo-email-once'   // demo-emails-dedupe-1: one link email per demo and address
import { recordDemoEvent } from '@/lib/demo-events'   // demo-email: where a pop-up email came from
import { isAdminRequest } from '@/lib/demo-guard'
import { HATCHGRAB_SENDER } from '@/lib/email-config'
import { demoSaveEmail } from '@/lib/account-emails'   // emails-i18n-1: the email itself (its logo comes from lib/brand there)
// Language Phase 1c (docs/language-phase-1c-report.md): a refusal of ours is `{ error, code, params }`
// (lib/i18n/onboarding-errors.ts) — en-GB until the demo truck is found, then the truck's language, which the email
// and the "saved, not sent" sentence (messages/en-GB.json `demoSaveEmail`) are written in too.
// ⚠️ "(1 days)" is still possible — kept byte-identical here and listed for later (docs/language-readiness-audit-report.md
// §4.3). Language Phase 2: the deletion date is the demo truck's — its country's long date ("27 October 2026" GB,
// "October 27, 2026" US) on its own clock (lib/truck-time.ts), no longer an 'en-GB' literal on the server's clock.
import { onboardingErrorBody } from '@/lib/i18n/onboarding-errors'
import { localeForTruck } from '@/lib/i18n/server-locale'
import { DEFAULT_LOCALE } from '@/lib/i18n/locales'
import { translatorFor } from '@/lib/i18n/translator'
import { truckTimeSettings } from '@/lib/truck-time'
import { formatLongDate, localDateOfInstant, timeSettingsOr, type TimeSettings } from '@/lib/time-utils'
import '@/lib/i18n/catalog/demoSaveEmail'

const supabase = createClient(
  (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL)!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
)

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** The instant's date on the truck's clock, in its country's long form: GB "27 October 2026", US "October 27, 2026". */
function formatDate(iso: string, time: TimeSettings): string {
  return formatLongDate(localDateOfInstant(iso, time.timeZone), time)
}

export async function POST(req: NextRequest) {
  let token = ''
  let slug = ''
  let email = ''
  // demo-email (23 December 2026): the upload pop-up says where the email was typed — 'building' (while the demo was building) or
  // 'ready_screen' (its "Your demo is ready" screen). Any other caller sends none and is handled exactly as before.
  let source: 'building' | 'ready_screen' | null = null
  try {
    const body = await req.json()
    source = body.source === 'building' || body.source === 'ready_screen' ? body.source : null
    token = typeof body.token === 'string' ? body.token.trim() : ''
    slug = typeof body.slug === 'string' ? body.slug.trim() : ''
    email = typeof body.email === 'string' ? body.email.trim() : ''
  } catch {
    return NextResponse.json(onboardingErrorBody(DEFAULT_LOCALE, 'request_unreadable'), { status: 400 })
  }

  if (!EMAIL_RE.test(email) || email.length > 320) {
    return NextResponse.json(onboardingErrorBody(DEFAULT_LOCALE, 'email_not_valid'), { status: 400 })
  }

  // TOKEN *or* SLUG. The dashboard and kitchen screen hold the dashboard_token; the CUSTOMER ORDER PAGE
  // only ever knows the slug — and the CTA has to work there too, or "always visible" isn't true on one of
  // the three surfaces. Both are `demo-` prefixed and both are 130-bit random, so neither is weaker than
  // the other as a credential; the prefix check is the same either way.
  const identifier = token || slug
  if (!isDemoIdentifier(identifier)) {
    return NextResponse.json(onboardingErrorBody(DEFAULT_LOCALE, 'not_available'), { status: 403 })
  }

  // demo-kitchen-2: `slug`, not `dashboard_token` — the email's link is the walkthrough's public address (below).
  const lookup = supabase.from('trucks').select('id, slug, country, timezone')
  const { data: truck } = token
    ? await lookup.eq('dashboard_token', token).single()
    : await lookup.eq('slug', slug).single()
  // The truck's OWN id is the authority — a matched row still has to be a demo truck.
  if (!truck || !isDemoIdentifier(truck.id as string)) {
    return NextResponse.json(onboardingErrorBody(DEFAULT_LOCALE, 'not_available'), { status: 403 })
  }
  const locale = await localeForTruck(truck)

  // 🔴 demo-emails-dedupe-1 (27 December 2026): ONE DEMO-LINK EMAIL PER DEMO AND ADDRESS (lib/demo-email-once.ts). Claimed FIRST — before
  // the save below writes the address — so a capture that comes second (the ready screen after the building screen, "Email me the link"
  // after either, or two requests at once) finds the claim and sends nothing. The save, the 14 days, the visitor email and the count
  // still happen every time. Only with a sender configured: with no key nothing is claimed, so nothing is used up.
  const claim = process.env.BREVO_API_KEY ? await claimDemoLinkEmail(supabase, truck.id as string, email) : null

  const saved = await saveDemoEmail(supabase, truck.id as string, email)
  if (!saved.ok || !saved.expiresAt) {
    // Honest failure — the visitor asked us to keep something and we couldn't. Do not pretend otherwise.
    if (claim) await releaseDemoLinkEmail(supabase, truck.id as string, claim)   // nothing was sent: give the claim back
    return NextResponse.json(onboardingErrorBody(locale, 'demo_save_failed'), { status: 500 })
  }
  // demo-email-fixes (23 December 2026, open items 126–127): EVERY save is ALSO the demo's visitor email (visitor_email +
  // email_given_at), as "Email me the link" stores it — that is what starts the founder's one-hour follow-up (lib/demo-followup.ts) and
  // makes the day-11 reminder due ~3 days before this 14-day expiry (lib/demo-expiry-reminder.ts) — and it is counted: the pop-up by
  // where it was typed (email_building / email_ready_screen), DemoGetStarted's "Just email me a link" / Save my menu as email_given (the
  // same "email me the link" ask as the end of the demo). Best-effort: never fails the save.
  await recordDemoVisitorEmail(supabase, truck.id as string, email, false)
  await recordDemoEvent(supabase, {
    demoId: truck.id as string,
    event: source === 'building' ? 'email_building' : source === 'ready_screen' ? 'email_ready_screen' : 'email_given',
    byAdmin: await isAdminRequest(req),
  })

  // A country the loader refuses falls back to the UK's settings (timeSettingsOr logs it), as the words fall back to en-GB.
  const time = timeSettingsOr(await truckTimeSettings(truck).catch(() => null), 'demo save-email')
  const deletionDate = formatDate(saved.expiresAt, time)
  // expires_at is MONOTONIC (lib/demo-session.ts): an outreach demo on its 30-day tier keeps that date, so
  // the window stated in the email is derived from the date actually stored, never assumed to be 14 days.
  const daysLeft = Math.max(1, Math.round((new Date(saved.expiresAt).getTime() - Date.now()) / 86_400_000))
  const base = process.env.NEXT_PUBLIC_HATCHGRAB_URL ?? ''
  // 🔴 demo-kitchen-2 (7 December 2026): THE LINK IS THE WALKTHROUGH, NEVER THE DASHBOARD TOKEN. It used to be
  // /api/demo/return?t=<dashboard_token> — and because this route also answers to the public SLUG, anyone holding a demo's
  // order-page address could type their own email here and be sent the demo's credential. Now the email carries
  // /try/<slug>, the address the demo link email (lib/demo-link-email.ts) already uses: opening it starts a fresh, empty
  // service when the old one has ended (the walkthrough's T1), so it never lands on a dead board.
  // Links already sent (/api/demo/return?t=…) keep working: that route now redirects to /try/<slug> too.
  const returnUrl = `${base}/try/${encodeURIComponent(truck.slug as string)}`
  const t = translatorFor(locale, 'demoSaveEmail')
  // emails-i18n-1: the email is built by lib/account-emails.ts demoSaveEmail (the same HTML, in the demo's language and direction).
  const mail = demoSaveEmail({ locale, returnUrl, deletionDate, daysLeft })

  // demo-emails-dedupe-1: this demo already sent its link to this address — nothing is sent again. The answer is still a success
  // (`alreadySent`): the visitor has the link in their inbox, and every screen treats it as saved.
  if (claim && !claim.claimed && claim.reason === 'already-sent') {
    return NextResponse.json({ ok: true, emailSent: false, alreadySent: true, expiresAt: saved.expiresAt, deletionDate })
  }
  if (claim && !claim.claimed) {
    console.warn(`[demo/save-email] link email not claimed for ${truck.id} (${claim.reason}${claim.detail ? `: ${claim.detail}` : ''}) — not sent`)
    return NextResponse.json({ ok: true, emailSent: false, expiresAt: saved.expiresAt, deletionDate, warning: t('notSent') })
  }

  const apiKey = process.env.BREVO_API_KEY
  if (apiKey) {
    try {
      const res = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: { 'accept': 'application/json', 'api-key': apiKey, 'content-type': 'application/json' },
        body: JSON.stringify({
          sender: { name: HATCHGRAB_SENDER.name, email: HATCHGRAB_SENDER.email },
          to: [{ email }],
          replyTo: { email: HATCHGRAB_SENDER.replyTo },
          subject: mail.subject,
          htmlContent: mail.html,
        }),
      })
      // demo-emails-dedupe-1: the claim already stamped email_sent_at. A refusal (4xx) certainly sent nothing: give the claim back and
      // say so, as for a failed send. A 5xx may have gone — keep the claim (never risk a second copy).
      if (!res.ok && res.status < 500) {
        if (claim) await releaseDemoLinkEmail(supabase, truck.id as string, claim)
        console.error(`[demo/save-email] return-link email refused: Brevo ${res.status}`)
        return NextResponse.json({ ok: true, emailSent: false, expiresAt: saved.expiresAt, deletionDate, warning: t('notSent') })
      }
    } catch (err) {
      // The email is saved and the demo IS extended, so this is not a total failure — but the visitor was
      // promised a link. Tell them the truth rather than a bare success.
      console.error('[demo/save-email] return-link email failed:', err)
      return NextResponse.json({
        ok: true, emailSent: false, expiresAt: saved.expiresAt, deletionDate,
        warning: t('notSent'),
      })
    }
  } else {
    console.warn('[demo/save-email] BREVO_API_KEY unset — demo saved but no return link sent')
    return NextResponse.json({ ok: true, emailSent: false, expiresAt: saved.expiresAt, deletionDate })
  }

  return NextResponse.json({ ok: true, emailSent: true, expiresAt: saved.expiresAt, deletionDate })
}
