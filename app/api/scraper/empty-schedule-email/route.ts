// app/api/scraper/empty-schedule-email/route.ts — emails-i18n-1c (15 December 2026; docs/emails-i18n-1c-report.md).
// POST { secret, truckId } from the scraper (scripts/run-scraper.js checkEmptySchedule), which has already decided the email is due:
// the truck has a schedule page, no future events, and no such email in the last 14 days. This route only WRITES and SENDS it — in
// the operator's language (the truck's country language: nothing stores an operator's own), through lib/empty-schedule-email.ts —
// so the words live in message keys, not in the scraper's plain JavaScript. Answers { ok, sent }: the scraper stamps
// trucks.scraper_last_empty_notify_at only when sent is true (as it did when it sent the email itself).
// emails-i18n-1e/1f: and only to ACTIVE trucks — a trial or a plan (an ended trial on Pay as you go counts), never inactive or
// paused by billing.
// Auth: the scraper's existing INBOUND_SCHEDULE_SECRET (the one /api/inbound-schedule takes) — no new secret to set anywhere.
// 🔴 OFF UNTIL DOMINIC SWITCHES IT ON (env EMPTY_SCHEDULE_EMAIL=on on the app). This email has NEVER been sent in production: the
// scraper sent it itself only when BREVO_API_KEY was in ITS environment, and neither scrape workflow passes that key (live check,
// 15 December 2026: no truck has ever been stamped scraper_last_empty_notify_at). Moving the sending here would otherwise have
// switched it on silently; off, the route answers { sent: false, reason: 'switched off' } and the scraper stamps nothing.
import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { localeForTruck } from '@/lib/i18n/server-locale'
import { manageTabHref } from '@/lib/manage-links'
import { HATCHGRAB_PUBLIC_ORIGIN } from '@/lib/brand'
import { composeEmptyScheduleEmail } from '@/lib/empty-schedule-email'
import { sendConfirmationEmail } from '@/lib/email'
import { getPlanCatalog } from '@/lib/plans-server'
import { billingSwitchOn } from '@/lib/billing/gate'
import { serverBillingStore } from '@/lib/billing/store'
import { billingContextFor } from '@/lib/billing/engine'
import { billingStatusOf, type BillingStatus } from '@/lib/billing/rules'
import { emptyScheduleRefusal } from '@/lib/empty-schedule-eligibility'

// emails-i18n-1e: the truck's billing status now, or null when billing doesn't apply. THROWS on a failed read — the caller
// refuses the email then (fail closed: an email is never sent on a guess).
async function billingStatusNow(truckId: string, catalog: Awaited<ReturnType<typeof getPlanCatalog>>, now: Date): Promise<BillingStatus | null> {
  if (!(await billingSwitchOn())) return null
  const store = await serverBillingStore()
  const stored = await store.truck(truckId)
  if (!stored) return null
  return billingStatusOf(await billingContextFor(store, stored, catalog, now))?.status ?? null
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null) as { secret?: unknown; truckId?: unknown } | null
  const secret = process.env.INBOUND_SCHEDULE_SECRET
  if (!secret || body?.secret !== secret) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })
  const truckId = typeof body?.truckId === 'string' ? body.truckId.trim() : ''
  if (!truckId) return NextResponse.json({ error: 'truckId required' }, { status: 400 })
  if (process.env.EMPTY_SCHEDULE_EMAIL !== 'on') return NextResponse.json({ ok: true, sent: false, reason: 'switched off' })

  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
  const { data: truck, error: tErr } = await db.from('trucks').select('id, name, country, operator_id, dashboard_token, active, is_active, plan, trial_expires_at').eq('id', truckId).maybeSingle()
  if (tErr) return NextResponse.json({ error: `truck unreadable: ${tErr.message}` }, { status: 500 })
  if (!truck) return NextResponse.json({ error: 'No such truck' }, { status: 404 })
  if (!truck.operator_id || !truck.dashboard_token) return NextResponse.json({ ok: true, sent: false, reason: 'no operator' })
  const { data: operator } = await db.from('operators').select('email, first_name').eq('id', truck.operator_id).maybeSingle()
  if (!operator?.email) return NextResponse.json({ ok: true, sent: false, reason: 'no operator email' })

  // emails-i18n-1e/1f (Dominic, 15 December 2026): active trucks only — never inactive or paused by billing; an ended trial
  // on Pay as you go counts (lib/empty-schedule-eligibility.ts says exactly what each word means here).
  let refusal: string | null
  try {
    const now = new Date()
    const catalog = await getPlanCatalog()
    refusal = emptyScheduleRefusal(truck, catalog, await billingStatusNow(truck.id, catalog, now), now)
  } catch (err) {
    console.error(`[empty-schedule email] plan or billing unreadable for truck=${truck.id} — not sending:`, err instanceof Error ? err.message : err)
    refusal = 'plan or billing unreadable'
  }
  if (refusal) return NextResponse.json({ ok: true, sent: false, reason: refusal })

  const locale = await localeForTruck(truck)
  const mail = composeEmptyScheduleEmail({
    locale,
    truckName: truck.name,
    firstName: operator.first_name ?? null,
    manageUrl: `${HATCHGRAB_PUBLIC_ORIGIN}${manageTabHref('schedule', { token: truck.dashboard_token })}`,
  })
  // senderName 'HatchGrab' → hello@hatchgrab.com with Reply-To the same (email-sender-1), as the scraper sent it before.
  const sent = await sendConfirmationEmail({ to: operator.email, subject: mail.subject, html: mail.html, text: mail.text, senderName: 'HatchGrab', locale })
  return NextResponse.json({ ok: true, sent, locale })
}
