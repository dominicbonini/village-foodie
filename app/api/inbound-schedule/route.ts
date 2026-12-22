import { addressFormatOf, type AddressFormatKey } from '@/lib/address-formats'
import { NextRequest, NextResponse } from 'next/server'
import { truckTimeSettings } from '@/lib/truck-time'
import { getLocalDateInTz, formatYmdShortMonth, formatTime } from '@/lib/time-utils'
import { manageTabHref } from '@/lib/manage-links'
import { createClient } from '@supabase/supabase-js'
import { sendConfirmationEmail } from '@/lib/email'
import { translatorFor } from '@/lib/i18n/translator'
import '@/lib/i18n/catalog/emailOperator'
import { normalizeVenue, venuesFuzzyMatch } from '@/lib/venue-signature'
import { findVenue, normName, type VenueRow } from '@/lib/venue-matcher'
import { admitDiscoveryEvents, type TruckRow } from '@/lib/discovery-gate'
import { getVanOrderReadyDefault } from '@/lib/van-utils'
import { pitchSkipsDate, websiteTimeFlag } from '@/lib/regular-pitches/scraper'   // repeat-events: the scraper's two pitch rules
/* 🔴 PRIVATE EVENTS (20261014): the ONE place the "is it private?" decision lives. */
import { scrapedPrivacyFields } from '@/lib/private-events/write'
// Phase 2D-2: the batch's country, and the rule that nothing is matched, bridged or emailed across countries.
import { normaliseCountry, inCountry, countryOf } from '@/lib/discovery-country'
// The event's state (truck_events.region, US Polish 19 Oct 2026): the importer's rule — two letters, zip_state countries only.
import { normaliseRegion } from '@/lib/event-address'
import { getCountrySettings } from '@/lib/country-settings'
import { HATCHGRAB_LOGO_ORANGE_HEX } from '@/lib/brand'   // emails-i18n-1b: the one email orange (the logo's) — every button, link and accent

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
)

// CALL-SITE venue-name dedup: the byte-mirrored primitive `venuesFuzzyMatch` (lib/venue-signature.ts, kept
// IDENTICAL to run-scraper.js's isFuzzyMatch — anti-drift invariant) PLUS containment, composed HERE not in
// the primitive. Mirrors the existing run-scraper.js pattern (:771/827) `isFuzzyMatch(a,b) || a.includes(b)
// || b.includes(a)`, but ADDS a MIN length-gate the scraper's bare .includes lacks — so a short generic
// token ("bell") can't be a substring of an unrelated venue (§25 substring caution). Used ONLY by the dedup
// FALLBACK (when venue_id can't be the key); NOT by reject-memory (that stays strict Lev-1 — a suppression
// false-positive silently loses a real event, so it must not loosen).
const DEDUP_CONTAINMENT_MIN = 5
function venueNameDedupMatch(a: string, b: string): boolean {
  if (venuesFuzzyMatch(a, b)) return true
  return a.length >= DEDUP_CONTAINMENT_MIN && b.length >= DEDUP_CONTAINMENT_MIN && (a.includes(b) || b.includes(a))
}

const INBOUND_SECRET = process.env.INBOUND_SCHEDULE_SECRET

function toISODate(ddmmyyyy: string): string | null {
  if (!ddmmyyyy) return null
  const parts = String(ddmmyyyy).split('/')
  if (parts.length !== 3) return null
  let y = parseInt(parts[2])
  if (y < 100) y += 2000
  return `${y}-${parts[1].padStart(2,'0')}-${parts[0].padStart(2,'0')}`
}

export async function POST(req: NextRequest) {
  const body = await req.json()
  const { secret, events } = body
  // 🔴 PHASE 2D-2 — THE COUNTRY OF EVERY ROW IN THIS BATCH. Absent → GB (the Apps Script sends none; every
  // current source is British). Trucks, venues and HatchGrab links are only ever looked for in it.
  const country = normaliseCountry(body?.country)
  // 🔴 AND, WHEN THE CALLER KNOWS IT, THE HATCHGRAB TRUCK ITSELF (scraper Pass B passes hgTruck.id). Used
  // instead of matching the name — but only if that truck trades in this batch's country.
  const givenTruckId = typeof body?.hatchgrab_truck_id === 'string' && body.hatchgrab_truck_id.trim() ? body.hatchgrab_truck_id.trim() : null

  if (!INBOUND_SECRET || secret !== INBOUND_SECRET) {
    return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })
  }

  if (!Array.isArray(events) || events.length === 0) {
    return NextResponse.json({ error: 'No events provided' }, { status: 400 })
  }

  const rows = events
    .map((e: any) => ({
      event_date: toISODate(e.event_date),
      start_time: e.start_time || null,
      end_time: e.end_time || null,
      truck_name: e.truck_name || '',
      venue_name: e.venue_name || null,
      village: e.village || null,
      postcode: e.postcode || null,
      event_notes: e.event_notes || null,
      source: e.source || null,
      ai_notes: e.ai_notes || null,
      region: e.region || null,
    }))
    .filter(r => r.event_date && r.truck_name)

  // Fetch lookup tables once. The BRIDGE below still resolves each row's venue with `findVenue` for the
  // truck_events coordinates/postcode it stamps — that is the bridge's own, unchanged behaviour.
  const [{ data: allDiscoveryTrucks }, { data: allVenuesRaw }] = await Promise.all([
    supabase.from('discovery_trucks').select('id, name, aliases, country').eq('country', country),
    supabase.from('venues').select('id, name, village, latitude, longitude, postcode, country').eq('country', country),
  ])
  const allVenues = inCountry((allVenuesRaw ?? []) as VenueRow[], country)
  const venueMatchByRow = new Map(rows.map(r => [r, findVenue(r.venue_name, r.village, allVenues, country)]))

  // ── 🔴 THE DISCOVERY WRITE GOES THROUGH THE SHARED GATE. ───────────────────────────────────────
  // This replaces the enrichment + upsert that used to live here. What the gate adds: the name+aliases
  // truck match, the R5 acceptance check on the venue match (a rejected match leaves venue_id NULL rather
  // than guessing), venue creation for a genuinely new (name, village), and the duplicate rule.
  // 🔴 IT DOES NOT TOUCH `rows`. The bridge loop below iterates the same untrimmed array it always did,
  // so a row the gate marks as a duplicate is STILL offered to the operator for approval. That is the
  // one placement constraint on this design (docs/trading-truck-rules-review.md §6) and this honours it.
  // ⚠️ A write failure inside the gate is a 500 for the batch, exactly as the old upsert error was —
  // the bridge does not run on rows that did not land in discovery_events.
  const gate = await admitDiscoveryEvents(supabase, rows.map(r => ({
    event_date: r.event_date!, start_time: r.start_time, end_time: r.end_time, truck_name: r.truck_name,
    venue_name: r.venue_name, village: r.village, event_notes: r.event_notes, source: r.source, ai_notes: r.ai_notes,
    ...(r.region ? { region: r.region } : {}),
  })), { lookups: { trucks: inCountry((allDiscoveryTrucks ?? []) as TruckRow[], country), venues: allVenues }, country })
  const gateFailed = gate.outcomes.filter(o => o.wrote === 'failed')
  if (gateFailed.length > 0) {
    console.error('Inbound schedule write failed:', gateFailed.map(o => `${o.key}: ${o.error}`).join(' | '))
    return NextResponse.json({ error: `discovery write failed for ${gateFailed.length} row(s): ${gateFailed[0].error}` }, { status: 500 })
  }
  if (gate.markFailed > 0) console.warn(`[inbound-schedule] ${gate.markFailed} duplicate mark(s) failed — superseded columns absent? apply 20260911_discovery_events_superseded.sql`)

  // ── Bridge: promote events to truck_events for linked HatchGrab trucks ──
  // Fetch all discovery_trucks that have a hatchgrab_truck_id once, then match locally
  const { data: linkedTrucksAny } = await supabase
    .from('discovery_trucks')
    .select('hatchgrab_truck_id, name, country')
    .not('hatchgrab_truck_id', 'is', null)
  // Only links made in this batch's country — a US name never reaches a UK operator through a UK link.
  const linkedTrucks = inCountry(linkedTrucksAny ?? [], country)
  // The HatchGrab trucks' own countries, read once: a link is used only when the truck trades here too.
  const hgCountry = new Map<string, string>()
  {
    const ids = Array.from(new Set([...(linkedTrucks.map(t => t.hatchgrab_truck_id).filter(Boolean) as string[]), ...(givenTruckId ? [givenTruckId] : [])]))
    if (ids.length) {
      const { data: hg } = await supabase.from('trucks').select('id, country').in('id', ids)
      for (const t of (hg ?? []) as { id: string; country?: string | null }[]) hgCountry.set(t.id, countryOf(t))
    }
  }

  /* ── THE EVENT'S STATE (US Polish batch, 19 October 2026; docs/us-polish-batch-report.md) ──────────────────────
   * A row's `region` (the payload's own, or the model's `state` that lib/admin/screenshot-events.ts sends as `region`)
   * is written to truck_events.region exactly as Manage's importer saves it: only in a country whose address format has
   * a region list (address-formats-2: the US's states, Australia's, Ireland's counties, Canada's provinces), only as a
   * code in THAT list, NEVER inferred (not from the truck's base town, not from the venue). Every other row — every GB
   * row — inserts exactly the columns it always did: the key is absent, not null. */
  let regionFormat: AddressFormatKey | null = null
  try { const f = addressFormatOf((await getCountrySettings(country)).addressFormat); regionFormat = f?.regions ? f.key : null } catch { regionFormat = null }
  const eventRegionOf = (r: { region?: unknown }) => (regionFormat ? normaliseRegion(r.region, regionFormat) : null)

  let bridgedCount = 0
  const notifiedTruckIds = new Set<string>()
  // Per-truck cache of the order-ready default to seed onto each new scraped event (master-switch model —
  // new events start matching the Settings default). One van lookup per truck, not per row.
  const orderReadyDefaultCache = new Map<string, boolean | null>()

  const pitchSkipsByTruck = new Map<string, { venue_name: string; skip_dates: string[] | null }[]>()   // repeat-events
  for (const row of rows) {
    if (!row.truck_name) continue

    // Normalised match: exact, or one name contains the other
    let truckId: string | null = null
    if (givenTruckId) truckId = givenTruckId
    else {
      const normIncoming = normName(row.truck_name)
      const matched = (linkedTrucks || []).find(t => {
        const normDb = normName(t.name)
        return normDb === normIncoming ||
          normDb.includes(normIncoming) ||
          normIncoming.includes(normDb)
      })
      truckId = matched?.hatchgrab_truck_id ?? null
    }
    if (!truckId) continue
    // 🔴 NEVER ACROSS COUNTRIES: the HatchGrab truck must trade in this batch's country (trucks.country).
    if (hgCountry.get(truckId) !== country) continue

    // Preference gate: skip truck_events write for manual-only trucks
    const { data: truckPref } = await supabase
      .from('trucks')
      .select('scraper_preference')
      .eq('id', truckId)
      .single()
    if (truckPref?.scraper_preference === 'manual') continue

    const incomingVenue = normalizeVenue(row.venue_name || '')
    // Resolve the incoming venue ONCE per row (precompute map) — reused by the dedup PRIMARY key below AND
    // the insert stamps further down (never resolved twice; Section 25 single-resolution rule).
    const venueMatch = venueMatchByRow.get(row) ?? { venue: null, confidence: 'none' as const }
    const incomingVenueId = venueMatch.venue?.id ?? null

    // Reject-memory (Stage 3): skip events the operator previously rejected. Checked FIRST and
    // independent of any truck_events row, so a rejected-then-deleted event stays gone. Same
    // signature match (truck_id + event_date + fuzzy venue) reusing lib/venue-signature.
    const { data: suppressed } = await supabase
      .from('rejected_event_signatures')
      .select('scraped_signature')
      .eq('truck_id', truckId)
      .eq('event_date', row.event_date!)
    const isSuppressed = (suppressed || []).some(s =>
      venuesFuzzyMatch(normalizeVenue(s.scraped_signature), incomingVenue)
    )
    if (isSuppressed) continue

    /* ══ repeat-events (22 December 2026): A REGULAR PITCH'S SKIPPED DATE IS NEVER QUEUED AGAIN (spec "Clashes and duplicates"). The
     * operator skipped it (or cancelled it — a cancel records the date as skipped) at this place; the website still listing it changes
     * nothing. A cancelled date's own row also stops it below, as for every cancelled event. */
    {
      // Read once per truck per request (a truck has a handful of pitches); pitchSkipsDate checks the date itself.
      let pitchSkips = pitchSkipsByTruck.get(truckId)
      if (!pitchSkips) {
        const { data } = await supabase.from('regular_pitches').select('venue_name, skip_dates').eq('truck_id', truckId)
        pitchSkips = (data ?? []) as { venue_name: string; skip_dates: string[] | null }[]
        pitchSkipsByTruck.set(truckId, pitchSkips)
      }
      if (pitchSkipsDate(pitchSkips, row.event_date!, incomingVenue,
        (a, b) => venueNameDedupMatch(a, b) || venuesFuzzyMatch(a, b))) continue
    }

    // Dedup (Stage 2): fetch this truck's events on this date (date is exact-equality — so the same venue
    // on a DIFFERENT date is never a dupe; recurring events stay distinct by construction), then decide
    // "already exists" by TWO complementary rules:
    //   PRIMARY  — (truck_id, event_date, venue_id) when BOTH resolve a venue_id. This survives the
    //              operator editing venue_name post-approval (the name changes, the venue_id doesn't), so a
    //              re-scrape of an approved-then-renamed event is still caught (Section 27 backlog :2675).
    //   FALLBACK — name match when either venue_id is null (e.g. venue not in the directory, like "Belchamp
    //              Community House"): venuesFuzzyMatch OR MIN-gated containment (venueNameDedupMatch), which
    //              recognises Gemini rephrasing the same venue ("Community House" vs "Belchamp Community
    //              House") while keeping different-prefix venues distinct (stambournevillagehall vs
    //              toppesfieldvillagehall — neither contains the other).
    // Name fallback compares against the IMMUTABLE scraped_signature (survives operator renames; falls back
    // to venue_name for legacy rows with no signature).
    const { data: sameDay } = await supabase
      .from('truck_events')
      .select('id, venue_name, scraped_signature, venue_id, status, start_time, end_time, website_time')
      .eq('truck_id', truckId)
      .eq('event_date', row.event_date!)
    const dup = (sameDay || []).find(r => {
      if (incomingVenueId && r.venue_id && r.venue_id === incomingVenueId) return true   // PRIMARY: venue_id
      return venueNameDedupMatch(normalizeVenue(r.scraped_signature || r.venue_name || ''), incomingVenue)
    })
    if (dup) {
      /* repeat-events: THE SAME PLACE AND DATE AT A DIFFERENT TIME IS FLAGGED, never ignored and never written over (spec). The existing
       * event — a regular pitch's date or any other — keeps every field; only `website_time` records what the website shows, and the
       * event card says so until the operator changes the times or dismisses it. */
      const flag = websiteTimeFlag(dup as { status: string; start_time: string | null; end_time: string | null; website_time: string | null }, row.start_time ?? null, row.end_time ?? null)
      if (flag !== undefined) {
        const { error: flagErr } = await supabase.from('truck_events').update({ website_time: flag }).eq('id', dup.id).eq('truck_id', truckId)
        if (flagErr) console.warn('[inbound-schedule] website time not flagged:', flagErr.message)
      }
      continue
    }

    // Reuse the single venue match resolved once per row above (coords + postcode + the anchor/
    // confidence stamps all come from the same VenueMatch — never resolved twice).
    const match = venueMatch
    /* ══ 🔴 A PRIVATE EVENT GETS NO VENUE GUESS (16 October 2026, docs/private-event-approval-fix-report.md) ═══════
     * A private booking is never on a map and its venue is only the truck's own reference, so a GUESSED venue (and its
     * coordinates and postcode) is all risk and no use — Pizzeria Gusto's "Private Event" rows arrived pinned to a junk
     * venue at the centre of the UK. The privacy test is the same one the insert spreads below (`scrapedPrivacyFields`);
     * the dedup above still uses the match, unchanged. A generic title is also never matched at all (lib/venue-matcher
     * `isGenericVenueName`), for every event type. */
    const scrapedPrivate = scrapedPrivacyFields(row.venue_name, row.event_notes).is_private
    const matchedVenue = scrapedPrivate ? null : match.venue
    const latitude: number | null = matchedVenue?.latitude ?? null
    const longitude: number | null = matchedVenue?.longitude ?? null
    const venuePostcode: string | null = matchedVenue?.postcode ?? null

    // Seed order_ready_override from the truck's order-ready default (cached per truck).
    if (!orderReadyDefaultCache.has(truckId)) {
      orderReadyDefaultCache.set(truckId, await getVanOrderReadyDefault(supabase, truckId))
    }
    const seededOrderReady = orderReadyDefaultCache.get(truckId)!

    const { data: insertedEvent, error: insertErr } = await supabase.from('truck_events').insert({
      truck_id:   truckId,
      order_ready_override: seededOrderReady,
      /* ⚠️ THE VALUE IS UNCHANGED; this only records that a creation path wrote it. `event_type_id` is
       * left NULL: a scraped event arrives unconfirmed and unreviewed, and applying a type to it
       * before anybody has looked at it would be deciding service settings from a guess. */
      order_ready_source: 'seed',
      venue_name: row.venue_name || null,
      town:       row.village || null,
      /* ══ 🔴 "PRIVATE" IN THE FOUND TEXT MARKS THE EVENT PRIVATE (20261014, decision 9) ══════════
       * Pizzeria Gusto's schedule lists these as venue_name "Private Hire" with no time and no town,
       * so the signal is already in the data this bridge receives.
       * ⛔ WHOLE WORD, CASE-INSENSITIVE, AND NOTHING ELSE — "Private Hire"/"private event"/"PRIVATE
       * PARTY" yes; "Privateer Brewery" no; "wedding" NO, by decision. A wedding fair is a public
       * event a truck wants on the map, and hiding it would be hiding trade.
       * ⛔ SPREAD FROM `scrapedPrivacyFields`, NOT WRITTEN AS A COLUMN HERE. `is_private` has one
       * writer in this repository and scripts/private-events.cjs proves it by searching for the
       * column name; this keeps that proof exact. The type and the token come at CONFIRM — nobody has
       * looked at this event yet, and issuing a live ordering link from a scraped guess would be
       * publishing something no operator approved.
       * ⚠️ THIS AFFECTS ROWS CREATED FROM NOW ON. Gusto's six existing 'cancelled' rows are not
       * touched by this and are not backfilled anywhere — see 20261014's header. */
      ...scrapedPrivacyFields(row.venue_name, row.event_notes),
      // Scraped postcode first; fall back to the matched venue's postcode; null if neither.
      postcode:   row.postcode || venuePostcode || null,
      event_date: row.event_date,
      start_time: row.start_time || null,
      end_time:   row.end_time || null,
      notes:      row.event_notes || null,
      status:     'unconfirmed',
      source:     'scraper',
      // Immutable as-scraped venue — set ONCE here, never touched by events/action update.
      scraped_signature: row.venue_name || null,
      latitude,
      longitude,
      // Venue anchor + provenance/confidence (migration 20260612_truck_events_venue_id). 'scraper'
      // source = matcher best-effort guess (NOT operator-validated). 'none' confidence → NULL.
      venue_id:               matchedVenue?.id ?? null,
      venue_id_source:        matchedVenue ? 'scraper' : null,
      venue_match_confidence: matchedVenue ? match.confidence : null,
      ...(eventRegionOf(row) ? { region: eventRegionOf(row) } : {}),
    }).select('id').single()
    if (insertErr) {
      console.error('[inbound-schedule] bridge insert failed:', insertErr.message)
      continue
    }
    bridgedCount++
    // Per-event stock is sparse-override (rows created only on a dashboard edit) — no snapshot at
    // creation. insertedEvent.id is captured for future per-event use (Phase 4/5).
    void insertedEvent

    // Best-effort notification — once per truck per batch, with event list
    if (!notifiedTruckIds.has(truckId)) {
      notifiedTruckIds.add(truckId)
      // Collect events for this truck for the email (gathered below after loop)
    }
  }

  // Send one notification email per truck that had new events bridged. AWAITED (Promise.all) so
  // the sends complete before the handler returns — on serverless (Vercel) an unawaited promise
  // can be killed when the response is sent, so a fire-and-forget IIFE never actually emailed.
  // Per-send try/catch keeps one truck's failure from breaking the others (events still bridged).
  await Promise.all([...notifiedTruckIds].map(async (truckId) => {
      try {
        const { data: truck } = await supabase
          .from('trucks')
          .select('contact_email, name, dashboard_token, timezone, country')
          .eq('id', truckId)
          .single()
        if (!truck?.contact_email) return
        // 🔴 Belt and braces: a truck in another country is never emailed about this batch.
        if (countryOf(truck) !== country) return
        // 🔴 THE TRUCK'S CLOCK AND STYLE (Phase 2B): its today, and how its dates and times read.
        const ts = await truckTimeSettings(truck)

        // Fetch the new unconfirmed events just written for this truck
        const { data: newEvents } = await supabase
          .from('truck_events')
          .select('event_date, venue_name, town, start_time, end_time')
          .eq('truck_id', truckId)
          .eq('status', 'unconfirmed')
          .eq('source', 'scraper')
          .gte('event_date', getLocalDateInTz(ts.timeZone))
          .order('event_date', { ascending: true })
          .limit(20)

        const n = (newEvents || []).length
        /* 🔴 THE LINK THIS EMAIL SENDS, BUILT BY THE ONE BUILDER (5 October 2026). It is also the link
         * that was BROKEN for every trial truck: `?tab=schedule` was read at mount and then overridden
         * by the trial-defaults-to-Billing effect, so an operator asked to review found events landed on
         * a price list. The fix is in app/manage/[token]/page.tsx (`urlAskedForTab`); this call keeps the
         * URL itself out of a template literal. */
        const manageUrl = `${process.env.NEXT_PUBLIC_HATCHGRAB_URL}${manageTabHref('schedule', { token: truck.dashboard_token })}`

        // Language Phase 2: the short month by the product's rule ("Sep", never Intl's en-GB "Sept").
        const fmtDate = (iso: string) => formatYmdShortMonth(iso, ts, { weekday: 'short', day: 'numeric', month: 'short' })
        // start–end in the truck's style; omit cleanly if either is missing.
        const fmtTimeRange = (st?: string | null, et?: string | null) => {
          const a = st ? formatTime(String(st), ts) : ''
          const b = et ? formatTime(String(et), ts) : ''
          return a && b ? `${a}–${b}` : a || ''
        }
        // languages-1 (22 October 2026): the email's words in the truck's language (`emailOperator.newEvents`; en-GB exactly as before).
        const tm = translatorFor(ts.locale, 'emailOperator')
        const venueLine = (e: any) => `${e.venue_name || tm('newEvents.unknownVenue')}${e.town ? `, ${e.town}` : ''}`

        // Venue-first hierarchy: bold venue on line 1, date | time on line 2 with scannable emojis.
        // Each event is two stacked text lines separated by an <hr> — reflows cleanly on mobile +
        // Outlook/Gmail. Inline CSS only.
        // ANTI AUTO-LINK: Apple Mail / Gmail "data detectors" auto-wrap date & time strings in blue
        // calendar <a> links. Wrapping each value in our own <a> with forced dark colour +
        // text-decoration:none + pointer-events:none pre-empts that, so they render as plain text.
        const noLink = 'color:#1e293b !important;text-decoration:none !important;pointer-events:none;cursor:default'
        const eventBlockHtml = (e: any) => {
          const t = fmtTimeRange(e.start_time, e.end_time)
          const timePart = t
            ? ` <span style="color:#cbd5e1">|</span> <a style="${noLink}">⏱️ ${t}</a>`
            : ''
          return `<div style="padding:14px 0">
            <div style="font-weight:bold;color:#1e293b;font-size:16px;line-height:1.35">📍 ${venueLine(e)}</div>
            <div style="font-size:14px;line-height:1.5;margin-top:5px">
              <a style="${noLink}">📅 ${fmtDate(e.event_date)}</a>${timePart}
            </div>
          </div>`
        }
        // <hr> divider BETWEEN blocks (not after the last).
        const eventListHtml = (newEvents || []).map(eventBlockHtml)
          .join('<hr style="border:none;border-top:1px solid #eef2f6;margin:0" />')

        const eventListText = (newEvents || []).map(e => {
          const t = fmtTimeRange(e.start_time, e.end_time)
          return `  📍 ${venueLine(e)}\n  📅 ${fmtDate(e.event_date)}${t ? ` | ⏱️ ${t}` : ''}`
        }).join('\n\n')

        // languages-1 (22 October 2026): the email's event count is an ICU plural rather than a hand-added "s".
        const nv = { n, count: String(n) }
        await sendConfirmationEmail({
          to: truck.contact_email,
          locale: ts.locale,   // emails-i18n-1: the truck's language's direction (RTL for Arabic, Hebrew, Urdu)
          subject: tm('newEvents.subject', { truck: truck.name }),
          html: `<div style="font-family:-apple-system,sans-serif;max-width:480px;margin:0 auto;padding:20px;color:#334155">
            <p>${tm('newEvents.hi')}</p>
            <p>${tm.markup('newEvents.found', { ...nv, b: c => `<strong>${c}</strong>` })}</p>
            <p style="font-weight:600;margin:20px 0 0">${tm('newEvents.listHeading')}</p>
            <div style="border-top:1px solid #eef2f6;border-bottom:1px solid #eef2f6">${eventListHtml}</div>
            <p style="margin-top:16px">${tm('newEvents.approve')}</p>
            <p style="margin:24px 0 8px">
              <a href="${manageUrl}" style="background:${HATCHGRAB_LOGO_ORANGE_HEX};color:white;padding:12px 24px;text-decoration:none;border-radius:8px;font-weight:bold;display:inline-block">
                ${tm('newEvents.cta')}
              </a>
            </p>
            <p style="color:#94a3b8;font-size:12px;margin-top:24px">${tm('newEvents.signoff')}</p>
          </div>`,
          text: tm('newEvents.text', { ...nv, list: eventListText, url: manageUrl }),
          senderName: 'HatchGrab',
          truckName: truck.name,
        })
      } catch (err) {
        console.error(`[inbound-schedule] notification failed for truck ${truckId}:`, err)
      }
  }))

  console.log(`[inbound-schedule] wrote ${rows.length} discovery rows, bridged ${bridgedCount} to truck_events`)
  return NextResponse.json({ ok: true, inserted: rows.length, bridged: bridgedCount })
}
