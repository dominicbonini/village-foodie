// lib/demo-followup.ts — demo-kitchen-2 (7 December 2026, docs/demo-kitchen-2-report.md): THE FOUNDER'S ONE FOLLOW-UP EMAIL.
//
// To a LANDING-demo visitor who gave an email (outreach demos ask for none), once per demo, about an hour after the email was given
// (demo-v3-1, 14 December 2026: "Email me the link" at the end of the demo — email_given_at; it was an hour after the build),
// from "Dominic from HatchGrab", reply-to hello@hatchgrab.com, in the demo's language. Wording approved by Dominic (7 Dec);
// the English is messages/en-GB.json `demoFollowup` and must not be edited without him.
//
// SENT BY THE EXISTING HOURLY DEMO SWEEP (app/api/cron/demo-cleanup) — no new cron. Rules, all here:
//   • due      — the email given (email_given_at) at least FOLLOWUP_AFTER_MINS ago and at most FOLLOWUP_MAX_AGE_HOURS ago (the upper
//                bound also stops a deploy from emailing every older demo at once); demo-v3-1: keyed on email_given_at, not created_at;
//   • who      — a landing demo (no discovery_truck_id) with a visitor_email, not claimed by a sign-up, session still there,
//                still unexpired, and a menu that was actually built (at least one active dish);
//   • when     — never between 21:00 and 08:00 on the demo truck's own clock; a held one waits for 08:30. Weekends are fine.
//                The sweep runs on the hour, so "08:30" in practice means the first run at or after it (09:00 in the UK);
//   • once     — demo_sessions.followup_sent_at is set BEFORE the send by a conditional update (`followup_sent_at is null`),
//                so two overlapping runs cannot both send. A send Brevo REFUSES is un-marked so the next hour retries; a
//                send whose outcome is unknown (a network error) stays marked — never risk a second copy;
//   • counted  — demo_events 'followup_sent' (Admin › Demos).
// 🔴 NO TOKEN, NO LINK. The email carries no link at all: it asks the visitor to reply.
import type { SupabaseClient } from '@supabase/supabase-js'
import { isDemoIdentifier } from '@/lib/demo'
import { recordDemoEvent } from '@/lib/demo-events'
import { truckTimeZone } from '@/lib/truck-time'
import { localeForTruck } from '@/lib/i18n/server-locale'
import { translatorFor } from '@/lib/i18n/translator'
import type { AppLocale } from '@/lib/i18n/locales'
import { HATCHGRAB_HELLO } from '@/lib/email-config'
import '@/lib/i18n/catalog/demoFollowup'

export const FOLLOWUP_AFTER_MINS = 60
export const FOLLOWUP_MAX_AGE_HOURS = 24
/** The send window on the demo truck's clock: from 08:30 (held ones go then) until 21:00. */
export const SEND_FROM_MINS = 8 * 60 + 30
export const QUIET_FROM_MINS = 21 * 60
export const FOLLOWUP_BATCH = 50
export const FOLLOWUP_SENDER_NAME = 'Dominic from HatchGrab'
export const FOLLOWUP_REPLY_TO = HATCHGRAB_HELLO

/** Minutes since midnight at `at` on `timeZone`'s clock (0–1439). */
export function localMinutes(at: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(at)
  const h = Number(parts.find(p => p.type === 'hour')?.value ?? 0)
  const m = Number(parts.find(p => p.type === 'minute')?.value ?? 0)
  return (h % 24) * 60 + m
}

/** May the follow-up go now? 08:30 ≤ local time < 21:00. */
export function inSendWindow(at: Date, timeZone: string): boolean {
  const m = localMinutes(at, timeZone)
  return m >= SEND_FROM_MINS && m < QUIET_FROM_MINS
}

export interface FollowupWords { subject: string; greeting: string; intro: string; help: string; signoff: string; role: string; stop: string }

/** The approved words in a locale (en-GB fills any gap, as everywhere). */
export function followupWords(locale: AppLocale): FollowupWords {
  const t = translatorFor(locale, 'demoFollowup')
  return { subject: t('subject'), greeting: t('greeting'), intro: t('intro'), help: t('help'), signoff: t('signoff'), role: t('role'), stop: t('stop') }
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Plain and personal: no banner, no logo, no button — a short letter. `dir` for the right-to-left languages. */
export function renderFollowup(w: FollowupWords, opts: { rtl?: boolean } = {}): { subject: string; html: string; text: string } {
  const dir = opts.rtl ? ' dir="rtl"' : ''
  const p = 'margin:0 0 16px'
  const html = `<div${dir} style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.55;color:#1e293b;max-width:560px">
<p style="${p}">${esc(w.greeting)}</p>
<p style="${p}">${esc(w.intro)}</p>
<p style="${p}">${esc(w.help)}</p>
<p style="${p}">${esc(w.signoff)}<br>Dominic<br>${esc(w.role)}</p>
<p style="margin:24px 0 0;color:#64748b;font-size:13px">${esc(w.stop)}</p>
</div>`
  const text = [w.greeting, '', w.intro, '', w.help, '', w.signoff, 'Dominic', w.role, '', w.stop].join('\n')
  return { subject: w.subject, html, text }
}

const RTL = new Set(['ar', 'he', 'ur'])
export const isRtlLocale = (locale: string) => RTL.has(locale.split('-')[0])

/** 'sent' (accepted), 'refused' (definitely not sent — safe to retry), 'unknown' (may have been sent — never retry). */
export type FollowupOutcome = 'sent' | 'refused' | 'unknown'
export type FollowupSend = (msg: { to: string; subject: string; html: string; text: string }) => Promise<FollowupOutcome>

/** The real sender: Brevo, the existing verified HatchGrab address, as "Dominic from HatchGrab", reply-to hello@. */
export function brevoFollowupSender(apiKey: string): FollowupSend {
  return async ({ to, subject, html, text }) => {
    try {
      const res = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: { accept: 'application/json', 'api-key': apiKey, 'content-type': 'application/json' },
        body: JSON.stringify({
          sender: { name: FOLLOWUP_SENDER_NAME, email: HATCHGRAB_HELLO },
          to: [{ email: to }],
          replyTo: { email: HATCHGRAB_HELLO },   // FOLLOWUP_REPLY_TO — written as the constant so the sender check (email-sender-1) reads it
          subject, htmlContent: html, textContent: text,
        }),
      })
      if (res.ok) return 'sent'
      console.error('[demo-followup] Brevo refused:', res.status, (await res.text().catch(() => '')).slice(0, 300))
      return res.status >= 500 ? 'unknown' : 'refused'
    } catch (err) {
      console.error('[demo-followup] Brevo unreachable:', err instanceof Error ? err.message : err)
      return 'unknown'
    }
  }
}

export interface FollowupRun { due: number; sent: number; held: number; skipped: number; failed: number
  /** demo-email (23 December 2026): the demos sent the follow-up in this run — the day-11 reminder (lib/demo-expiry-reminder.ts) waits a
   *  sweep for them, so one demo never gets two emails in the same hour. */
  sentIds?: string[] }

/**
 * Sends every follow-up that is due now. Never throws for one demo: each is decided on its own. `send` is the Brevo sender
 * in production and a recorder in the harness; with no sender at all nothing is claimed and nothing is sent.
 */
export async function sendDueFollowups(supabase: SupabaseClient, now: Date, send: FollowupSend | null): Promise<FollowupRun> {
  const run: FollowupRun = { due: 0, sent: 0, held: 0, skipped: 0, failed: 0, sentIds: [] }
  if (!send) return run
  const latest = new Date(now.getTime() - FOLLOWUP_AFTER_MINS * 60_000).toISOString()
  const earliest = new Date(now.getTime() - FOLLOWUP_MAX_AGE_HOURS * 3_600_000).toISOString()
  const { data, error } = await supabase.from('demo_sessions')
    .select('truck_id, visitor_email, email_given_at')
    .is('followup_sent_at', null).is('discovery_truck_id', null).is('claimed_by_operator_id', null)
    .not('visitor_email', 'is', null)
    .lte('email_given_at', latest).gte('email_given_at', earliest).gt('expires_at', now.toISOString())
    .order('email_given_at', { ascending: true }).limit(FOLLOWUP_BATCH)
  if (error) throw new Error(`follow-up query failed: ${error.message}`)

  for (const row of (data ?? []) as { truck_id: string; visitor_email: string | null }[]) {
    run.due++
    const truckId = String(row.truck_id)
    const to = (row.visitor_email ?? '').trim()
    if (!isDemoIdentifier(truckId) || !to) { run.skipped++; continue }
    try {
      const { data: truck } = await supabase.from('trucks').select('id, country, timezone').eq('id', truckId).maybeSingle()
      if (!truck) { run.skipped++; continue }
      // Only a demo whose menu was actually built: a failed reading leaves no dishes (and the orphan sweep removes it).
      const { count } = await supabase.from('menu_items_db').select('*', { count: 'exact', head: true }).eq('truck_id', truckId).eq('is_active', true)
      if (!count) { run.skipped++; continue }
      const tz = await truckTimeZone(truck as { country?: string | null; timezone?: string | null })
      if (!inSendWindow(now, tz)) { run.held++; continue }

      // ONCE: claim the send first. A second overlapping run finds the column set and claims nothing.
      const stamp = now.toISOString()
      const { data: claimed } = await supabase.from('demo_sessions').update({ followup_sent_at: stamp })
        .eq('truck_id', truckId).is('followup_sent_at', null).is('claimed_by_operator_id', null).select('truck_id')
      if (!claimed || (claimed as unknown[]).length === 0) { run.skipped++; continue }

      const locale = await localeForTruck(truck as { country?: string | null })
      const msg = renderFollowup(followupWords(locale), { rtl: isRtlLocale(locale) })
      const outcome = await send({ to, ...msg })
      if (outcome === 'sent') {
        run.sent++
        run.sentIds?.push(truckId)
        await recordDemoEvent(supabase, { demoId: truckId, event: 'followup_sent', source: 'landing' })
      } else {
        run.failed++
        // Refused for certain → un-mark (only our own stamp) so the next hour tries again. Unknown → leave it sent.
        if (outcome === 'refused') {
          await supabase.from('demo_sessions').update({ followup_sent_at: null }).eq('truck_id', truckId).eq('followup_sent_at', stamp)
        }
      }
    } catch (err) {
      run.failed++
      console.error(`[demo-followup] ${truckId}:`, err instanceof Error ? err.message : err)
    }
  }
  return run
}
