// lib/regular-pitches/scraper.ts — repeat-events (22 December 2026). THE SCRAPER'S TWO RULES FOR REGULAR PITCHES (spec "Clashes and
// duplicates"), pure so a harness can prove them; app/api/inbound-schedule/route.ts applies them.
//   1. pitchSkipsDate — the website listing a pitch's SKIPPED date at the pitch's place never queues it again.
//   2. websiteTimeFlag — the website showing an existing event's place and date at a DIFFERENT time is flagged on that event
//      (`truck_events.website_time`, '17:00–20:00'), never ignored and never written over the event.
import { normalizeVenue } from '@/lib/venue-signature'

/** True when one of the truck's pitches skipped `date` at a place matching the incoming (normalised) venue. */
export function pitchSkipsDate(pitches: readonly { venue_name: string; skip_dates: readonly string[] | null }[], date: string, incomingVenue: string, sameVenue: (a: string, b: string) => boolean): boolean {
  return pitches.some(p => (p.skip_dates ?? []).includes(date) && sameVenue(normalizeVenue(p.venue_name || ''), incomingVenue))
}

const hm = (t: string | null | undefined): string | null => {
  const m = /^(\d{1,2}):(\d{2})/.exec(String(t ?? '').trim())
  return m ? `${m[1].padStart(2, '0')}:${m[2]}` : null
}

/**
 * The flag to store on an existing event the website lists at the same place and date: the website's times when they differ from the
 * event's, null when they match again (an old flag cleared), undefined when nothing changes (a cancelled event, no times on the website,
 * or the same flag already there).
 */
export function websiteTimeFlag(existing: { status: string; start_time: string | null; end_time: string | null; website_time: string | null }, webStart: string | null, webEnd: string | null): string | null | undefined {
  if (existing.status === 'cancelled') return undefined
  const ws = hm(webStart), we = hm(webEnd)
  if (!ws || !we) return undefined
  const same = ws === hm(existing.start_time) && we === hm(existing.end_time)
  const want = same ? null : `${ws}–${we}`
  return want === (existing.website_time ?? null) ? undefined : want
}
