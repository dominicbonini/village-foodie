// lib/demo-expiry-reminder.ts — demo-email (23 December 2026, docs/demo-email-report.md): THE ONE "YOUR DEMO WILL BE DELETED" REMINDER.
//
// Wording approved by Dominic (23 Dec); the English is messages/en-GB.json `demoExpiryReminder` and must not be edited without him. No
// offer and no discount. "Start free, keep my menu" → the demo link that opens the sign-up straight away (/try/<slug>?start=1);
// "Or open your demo" → the normal demo link (/try/<slug>). Neither carries the dashboard token.
//
// SENT BY THE EXISTING HOURLY DEMO SWEEP (app/api/cron/demo-cleanup), after the founder's follow-up — no new cron. Rules, all here:
//   • due      — expires_at (its CURRENT value: it only moves later, on return visits) is within REMINDER_BEFORE_HOURS (72) and still ahead;
//                with the 14 days an email gives, that is day 11;
//   • who      — a LANDING demo (no discovery_truck_id) with a visitor_email, not claimed by a sign-up, and a menu that was actually built
//                (at least one active dish);
//   • when     — the founder email's quiet hours: never between 21:00 and 08:30 on the demo truck's own clock (lib/demo-followup.ts
//                inSendWindow); a held one waits for the next hourly run in the window;
//   • not with the founder email — a demo sent its follow-up in THIS sweep (skipIds) waits for the next run;
//   • once     — demo_sessions.expiry_reminder_sent_at is set BEFORE the send by a conditional update (`is null`), so two overlapping runs
//                cannot both send. A send Brevo REFUSES is un-marked so the next hour retries; an unknown outcome stays marked;
//   • from     — "Dominic from HatchGrab", reply-to hello@hatchgrab.com (the founder email's sender), in the demo's language;
//   • counted  — demo_events 'expiry_reminder_sent' (Admin › Demos).
//   • demo-emails-dedupe-1 (27 December 2026, docs/demo-emails-dedupe-1-report.md) — NEVER AFTER SIGN-UP, ONE AT A TIME PER PERSON:
//       – not to an address that belongs to an account (lib/demo-email-once.ts hasAccountFor) — whether or not the sign-up claimed this demo;
//       – not to an address the founder email went to in THIS sweep (skipEmails — two demos of one person, one email per sweep);
//       – not to an address another of its demos was reminded about in the last REMINDER_BEFORE_HOURS (two demos built the same day
//         would otherwise remind the same person twice for the same moment) — checked before the claim and again after it, the
//         earlier claim (then the lower truck id) keeping it.
//   • demo-emails-dedupe-2 (28 December 2026, docs/demo-emails-dedupe-2-report.md) — "STOP THESE EMAILS": a small footer link (no login)
//     plus the RFC 8058 one-click headers (lib/demo-email-stop.ts); not to an address on the stop list; an unreadable list holds it.
// {date} = the deletion date in the demo country's long date format on the demo's clock, as /api/demo/save-email states it.
import type { SupabaseClient } from '@supabase/supabase-js'
import { isDemoIdentifier } from '@/lib/demo'
import { recordDemoEvent } from '@/lib/demo-events'
import { truckTimeSettings } from '@/lib/truck-time'
import { localeForTruck } from '@/lib/i18n/server-locale'
import { translatorFor } from '@/lib/i18n/translator'
import type { AppLocale } from '@/lib/i18n/locales'
import { formatLongDate, localDateOfInstant, timeSettingsOr } from '@/lib/time-utils'
import { inSendWindow, type FollowupSend } from '@/lib/demo-followup'
import { withEmailDirection } from '@/lib/email-layout'
import { HATCHGRAB_LOGO_URL } from '@/lib/email-config'
import { HATCHGRAB_LOGO_ORANGE_HEX } from '@/lib/brand'
import { demoWalkthroughUrl } from '@/lib/demo-link-email'
import { hasAccountFor, normaliseDemoEmail } from '@/lib/demo-email-once'
import { demoEmailsStopped, demoEmailStopUrl, oneClickHeaders } from '@/lib/demo-email-stop'   // demo-emails-dedupe-2
import '@/lib/i18n/catalog/demoExpiryReminder'

export const REMINDER_BEFORE_HOURS = 72
export const REMINDER_BATCH = 50

export interface ReminderWords { subject: string; heading: string; body: string; button: string; noCard: string; openDemo: string; signoffName: string; signoffTeam: string
  /** demo-emails-dedupe-2: the footer link's words ("Stop these emails"). */
  stopLink: string }

/** The approved words in a locale, with the date filled in (en-GB fills any gap, as everywhere). */
export function reminderWords(locale: AppLocale, date: string): ReminderWords {
  const t = translatorFor(locale, 'demoExpiryReminder')
  return {
    subject: t('subject', { date }), heading: t('heading', { date }), body: t('body'), button: t('button'), noCard: t('noCard'),
    openDemo: t('openDemo'), signoffName: t('signoffName'), signoffTeam: t('signoffTeam'),
    stopLink: t('stopLink'),
  }
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** The two links: the sign-up one (?start=1 opens "Start free" at once) and the plain demo. */
export function reminderLinks(base: string, slug: string): { signup: string; demo: string } {
  const demo = demoWalkthroughUrl(base, slug)
  return { signup: `${demo}?start=1`, demo }
}

/** The email — the demo link email's shape (logo, heading, one orange button), then the small link and the sign-off; `links.stop` (the
 *  address's "Stop these emails" link) in grey at the foot when there is one. */
export function renderReminder(w: ReminderWords, links: { signup: string; demo: string; stop?: string | null }, locale: string): { subject: string; html: string; text: string } {
  const html = withEmailDirection(locale, `
<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.55;color:#334155;max-width:600px">
  <img src="${HATCHGRAB_LOGO_URL}" alt="HatchGrab" width="180" style="margin-bottom:24px;display:block"/>
  <h2 style="color:#0f172a;margin:0 0 12px">${esc(w.heading)}</h2>
  <p style="margin:0 0 20px">${esc(w.body)}</p>
  <p style="margin:0 0 8px">
    <a href="${esc(links.signup)}" style="background:${HATCHGRAB_LOGO_ORANGE_HEX};color:#fff;padding:14px 28px;text-decoration:none;border-radius:8px;font-weight:bold;display:inline-block">${esc(w.button)}</a>
  </p>
  <p style="margin:0 0 20px;color:#64748b;font-size:13px">${esc(w.noCard)}</p>
  <p style="margin:0 0 24px;font-size:13px"><a href="${esc(links.demo)}" style="color:${HATCHGRAB_LOGO_ORANGE_HEX}">${esc(w.openDemo)}</a></p>
  <p style="margin:0">${esc(w.signoffName)}<br>${esc(w.signoffTeam)}</p>
${links.stop ? `  <p style="margin:24px 0 0;color:#94a3b8;font-size:12px"><a href="${esc(links.stop)}" style="color:#94a3b8">${esc(w.stopLink)}</a></p>\n` : ''}</div>`)
  const text = [w.heading, '', w.body, '', `${w.button}: ${links.signup}`, w.noCard, '', `${w.openDemo}: ${links.demo}`, '', w.signoffName, w.signoffTeam,
    ...(links.stop ? ['', `${w.stopLink}: ${links.stop}`] : [])].join('\n')
  return { subject: w.subject, html, text }
}

export interface ReminderRun { due: number; sent: number; held: number; skipped: number; failed: number; sentIds: string[] }

/**
 * Sends every reminder due now. Never throws for one demo. `send` is the founder email's Brevo sender in production and a recorder in the
 * harness; with none, nothing is claimed and nothing is sent. `skipIds` = demos sent the founder email in this same sweep.
 */
export async function sendDueExpiryReminders(
  supabase: SupabaseClient, now: Date, send: FollowupSend | null, opts: {
    base: string; skipIds?: ReadonlySet<string>
    /** demo-emails-dedupe-1: addresses (lowercase) sent the founder email in this same sweep — their reminder waits for the next run. */
    skipEmails?: ReadonlySet<string>
    /** Checks only: limit the run to these demos (scripts/_demo-email-live.cjs runs it on ONE test demo of the live database, so no real
     *  visitor's demo is ever claimed by a check). The sweep never passes it. */
    only?: readonly string[]
  },
): Promise<ReminderRun> {
  const run: ReminderRun = { due: 0, sent: 0, held: 0, skipped: 0, failed: 0, sentIds: [] }
  if (!send) return run
  const latest = new Date(now.getTime() + REMINDER_BEFORE_HOURS * 3_600_000).toISOString()
  let q = supabase.from('demo_sessions')
    .select('truck_id, visitor_email, expires_at')
    .is('expiry_reminder_sent_at', null).is('discovery_truck_id', null).is('claimed_by_operator_id', null)
    .not('visitor_email', 'is', null)
    .gt('expires_at', now.toISOString()).lte('expires_at', latest)
  if (opts.only) q = q.in('truck_id', [...opts.only])
  const { data, error } = await q.order('expires_at', { ascending: true }).limit(REMINDER_BATCH)
  if (error) throw new Error(`expiry reminder query failed: ${error.message}`)

  for (const row of (data ?? []) as { truck_id: string; visitor_email: string | null; expires_at: string }[]) {
    run.due++
    const truckId = String(row.truck_id)
    const to = (row.visitor_email ?? '').trim()
    if (!isDemoIdentifier(truckId) || !to) { run.skipped++; continue }
    if (opts.skipIds?.has(truckId)) { run.held++; continue }   // the founder email went this sweep — next run
    if (opts.skipEmails?.has(normaliseDemoEmail(to))) { run.held++; continue }   // demo-emails-dedupe-1: …to this person, for another demo
    try {
      const { data: truck } = await supabase.from('trucks').select('id, slug, country, timezone').eq('id', truckId).maybeSingle()
      if (!truck || !truck.slug) { run.skipped++; continue }
      const { count } = await supabase.from('menu_items_db').select('*', { count: 'exact', head: true }).eq('truck_id', truckId).eq('is_active', true)
      if (!count) { run.skipped++; continue }
      const time = timeSettingsOr(await truckTimeSettings(truck as { country?: string | null; timezone?: string | null }).catch(() => null), 'demo expiry reminder')
      if (!inSendWindow(now, time.timeZone)) { run.held++; continue }
      // demo-emails-dedupe-2: never to an address that pressed "Stop these emails" (or that Admin stopped). Unreadable list → hold.
      const stopped = await demoEmailsStopped(supabase, to)
      if (stopped === null) { run.held++; continue }
      if (stopped) { run.skipped++; continue }
      // demo-emails-dedupe-1: never after sign-up; one reminder at a time per person.
      const account = await hasAccountFor(supabase, to)
      if (account === null) { run.held++; continue }
      if (account) { run.skipped++; continue }
      if (await reminderSentToAddress(supabase, to, truckId, now)) { run.skipped++; continue }

      // ONCE: claim the send first. A second overlapping run finds the column set and claims nothing.
      const stamp = now.toISOString()
      const { data: claimed } = await supabase.from('demo_sessions').update({ expiry_reminder_sent_at: stamp })
        .eq('truck_id', truckId).is('expiry_reminder_sent_at', null).is('claimed_by_operator_id', null).select('truck_id')
      if (!claimed || (claimed as unknown[]).length === 0) { run.skipped++; continue }
      const standDown = await reminderSentToAddress(supabase, to, truckId, now, { stamp, truckId }).catch(() => null)
      if (standDown !== false) {
        await supabase.from('demo_sessions').update({ expiry_reminder_sent_at: null }).eq('truck_id', truckId).eq('expiry_reminder_sent_at', stamp)
        if (standDown) run.skipped++; else run.held++
        continue
      }

      const locale = await localeForTruck(truck as { country?: string | null })
      const date = formatLongDate(localDateOfInstant(row.expires_at, time.timeZone), time)
      const stop = demoEmailStopUrl(opts.base, to, locale)
      const msg = renderReminder(reminderWords(locale, date), { ...reminderLinks(opts.base, String(truck.slug)), stop }, locale)
      const outcome = await send({ to, ...msg, ...(stop ? { headers: oneClickHeaders(stop) } : {}) })
      if (outcome === 'sent') {
        run.sent++
        run.sentIds.push(truckId)
        await recordDemoEvent(supabase, { demoId: truckId, event: 'expiry_reminder_sent', source: 'landing' })
      } else {
        run.failed++
        if (outcome === 'refused') {
          await supabase.from('demo_sessions').update({ expiry_reminder_sent_at: null }).eq('truck_id', truckId).eq('expiry_reminder_sent_at', stamp)
        }
      }
    } catch (err) {
      run.failed++
      console.error(`[demo-expiry-reminder] ${truckId}:`, err instanceof Error ? err.message : err)
    }
  }
  return run
}

/**
 * demo-emails-dedupe-1: was ANOTHER demo of this address reminded in the last REMINDER_BEFORE_HOURS? With `mine` (just after claiming):
 * only one that wins over this claim — earlier, or at the same instant with a lower truck id.
 */
export async function reminderSentToAddress(
  supabase: SupabaseClient, email: string, exceptTruckId: string, now: Date, mine?: { stamp: string; truckId: string },
): Promise<boolean> {
  const since = new Date(now.getTime() - REMINDER_BEFORE_HOURS * 3_600_000).toISOString()
  const { data, error } = await supabase.from('demo_sessions').select('truck_id, expiry_reminder_sent_at')
    .eq('visitor_email', normaliseDemoEmail(email)).gte('expiry_reminder_sent_at', since).neq('truck_id', exceptTruckId).limit(20)
  if (error) throw new Error(`reminder address check failed: ${error.message}`)
  const rows = (data ?? []) as { truck_id: string; expiry_reminder_sent_at: string }[]
  if (!mine) return rows.length > 0
  const t = (iso: string) => new Date(iso).getTime()
  return rows.some(r => t(r.expiry_reminder_sent_at) < t(mine.stamp) || (t(r.expiry_reminder_sent_at) === t(mine.stamp) && String(r.truck_id) < mine.truckId))
}
