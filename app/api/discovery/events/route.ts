import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { createSlug, getVenueSlug } from '@/lib/utils'
import { isHatchGrabHost } from '@/lib/brand'
import { formatImageUrl } from '@/lib/image-utils'
/* ⛔ PRIVATE EVENTS NEVER REACH THIS FEED. See the note at the operator-events leg. */
import { readPrivateEventIds } from '@/lib/private-events/read'
/* 🔴 PHASE 2D-2 — VILLAGE FOODIE IS UK-ONLY. Every discovery read below is limited to its market
 * (VILLAGE_FOODIE_COUNTRY, 'GB'): scraped events, the trucks list and the orphan-name fallback. A US row —
 * written hidden anyway (lib/discovery-country.ts) — can therefore never reach this feed, the truck pages or
 * the venue pages, which all read it. On the Village Foodie host, operator events are limited the same way. */
import { VILLAGE_FOODIE_COUNTRY, countryOf } from '@/lib/discovery-country'
/* 🔴 A ROW NAMING NO PUBLIC PLACE ("Private Hire", "Closed", "TBC") IS NEVER SERVED — the second guard; the gate
 * already writes such rows non-public (lib/discovery-private.ts). */
import { isNonPublicDiscoveryRow } from '@/lib/discovery-private'
/* 🔴 AN EVENT THAT RUNS PAST MIDNIGHT (lib/event-window.ts, the one rule) stays listed until it ENDS — a 20:00–00:30
 * event dated yesterday is still on at 00:15. Every other event is kept by exactly the date test it always had. */
import { crossesMidnight, isUpcomingOrRunning } from '@/lib/event-window'
import { getLocalDateInTz, getNowMinsInTz, addDaysYmd, DISCOVERY_TIME_SETTINGS } from '@/lib/time-utils'
import { truckTimeZone } from '@/lib/truck-time'
import { readEventRegions } from '@/lib/event-region-read'
import { listCountrySettingsCached } from '@/lib/country-settings'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
)

export const revalidate = 300

function toddmmyyyy(isoDate: string): string {
  const [y, m, d] = isoDate.split('-')
  return `${d}/${m}/${y}`
}

// Convert DD/MM/YYYY back to YYYY-MM-DD for correct chronological string sort
function toIso(ddmmyyyy: string): string {
  const [d, m, y] = ddmmyyyy.split('/')
  return `${y}-${m}-${d}`
}

const normalize = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '')

const EV_SELECT = `
  id,
  event_date,
  start_time,
  end_time,
  truck_name,
  venue_name,
  village,
  event_notes,
  discovery_truck_id,
  show_on_vf,
  show_on_hg,
  discovery_trucks!discovery_truck_id (
    name,
    cuisine,
    phone,
    order_url,
    accepted_methods,
    notes,
    website,
    menu_url,
    logo_url,
    photo_url,
    aliases,
    excluded,
    show_on_vf,
    show_on_hg
  ),
  venues!venue_id (
    id,
    name,
    village,
    postcode,
    latitude,
    longitude,
    phone,
    website,
    photo_url
  )
`

const TR_SELECT = 'name, cuisine, phone, order_url, accepted_methods, notes, website, menu_url, logo_url, photo_url, aliases, exclude_reason, excluded, show_on_vf, show_on_hg'

/**
 * ══ 🔴 WHICH OPERATOR EVENTS ARE "UPCOMING" — lib/event-window.ts ══════════════════════════════════════════
 * EVERY event is decided on ITS TRUCK'S clock (17 October 2026, Dominic's decision, docs/midnight-followups-report.md):
 * dated on or after the truck's own today, or an overnight event (end < start) from its yesterday that is still running.
 * This was the UTC date for an ordinary event — a GB truck's yesterday was listed from 00:00 to 01:00 BST and a US
 * truck's today dropped off from 20:00 EDT. A truck whose zone cannot be resolved keeps the UTC `today` it had.
 */
async function upcomingOperatorRows<T extends { event_date: string; start_time?: string | null; end_time?: string | null; trucks?: unknown }>(rows: T[], today: string): Promise<T[]> {
  const zones = new Map<string, Promise<string | null>>()
  const zoneOf = (truck: { id?: string; country?: string | null; timezone?: string | null } | null) => {
    const key = truck?.id ?? ''
    if (!zones.has(key)) zones.set(key, truckTimeZone(truck).catch(() => null))
    return zones.get(key) as Promise<string | null>
  }
  const keep = await Promise.all(rows.map(async e => {
    const tz = await zoneOf(e.trucks as never)
    if (!tz) return !crossesMidnight(e.start_time, e.end_time) && e.event_date >= today
    return isUpcomingOrRunning(e, getLocalDateInTz(tz), getNowMinsInTz(tz))
  }))
  return rows.filter((_, i) => keep[i])
}

export async function GET(req: NextRequest) {
  const today = new Date().toISOString().split('T')[0]
  // 🔴 THE SCRAPED ROWS ARE VILLAGE FOODIE'S MARKET'S (GB), SO "today" FOR THEM IS ITS ZONE'S (DISCOVERY_TIME_SETTINGS, the
  // GB country row) — was the UTC date, which listed yesterday's events from 00:00 to 01:00 BST. The operator leg decides
  // every event on its own truck's clock (see upcomingOperatorRows); `today` below is only its fallback for a truck whose
  // zone cannot be read, and the floor of its read.
  const vfZone = DISCOVERY_TIME_SETTINGS.timeZone
  const vfToday = getLocalDateInTz(vfZone)
  const slug = req.nextUrl.searchParams.get('slug')

  const host = req.headers.get('host') || ''
  const isHG = isHatchGrabHost(host)
  // Per-site boolean: HatchGrab reads show_on_hg, Village Foodie reads show_on_vf.
  const showCol = isHG ? 'show_on_hg' : 'show_on_vf'

  let evData: any[] = []
  let trData: any[] = []

  try {
    // 🔴 SUPERSEDED DUPLICATES ARE HIDDEN HERE — `superseded_by is null`. The gate also flips the
    // loser's show_on_* off, so this filter is belt-and-braces; it exists so a row marked by hand in
    // SQL (superseded_by set, show_on_* untouched) is hidden too.
    // ⚠️ TOLERANT OF THE COLUMN NOT EXISTING YET. Until 20260911_discovery_events_superseded.sql is
    // applied, PostgREST rejects the filter (42703); the query is retried WITHOUT it and a warning is
    // logged, so applying the migration late costs nothing but the hiding. Fail-closed on any OTHER
    // error is unchanged below.
    // 🔴 `yesterday` (lib/event-window.ts): the same read for YESTERDAY's rows, of which only an overnight event that is
    // still running is kept (filtered below). A SECOND QUERY, NOT A WIDER ONE: the main read is capped at 1000 rows (and
    // PostgREST's max_rows is 1000), so widening it to yesterday would let yesterday's rows push the last upcoming ones
    // out. The main read is unchanged; yesterday's survivors are added in front of it (they sort first).
    const evQuery = (withSuperseded: boolean, yesterday = false) => {
      let q = supabase.from('discovery_events').select(EV_SELECT).eq('country', VILLAGE_FOODIE_COUNTRY).eq(showCol, true)
      q = yesterday ? q.eq('event_date', addDaysYmd(vfToday, -1)) : q.gte('event_date', vfToday)
      if (withSuperseded) q = q.is('superseded_by', null)
      return q.order('event_date', { ascending: true }).order('start_time', { ascending: true, nullsFirst: false }).limit(1000)
    }
    const evRead = async (yesterday: boolean) => {
      const r = await evQuery(true, yesterday)
      if (r.error && /superseded_by/.test(r.error.message || '')) {
        console.warn('[Discovery] superseded_by column absent — migration 20260911 not applied; serving without the duplicate filter')
        return await evQuery(false, yesterday)
      }
      return r
    }
    const evPromise = evRead(false)
    const [evResult, trResult, ydResult] = await Promise.all([
      evPromise,

      // 19 October 2026 (US dress rehearsal Finding 2): the trucks list is pinned to Village Foodie's market on
      // the Village Foodie host only. On HatchGrab a row of any country lists when it is public there (rows of
      // other countries are written hidden — lib/discovery-country.ts — so this shows nothing new by itself).
      (isHG ? supabase.from('discovery_trucks').select(TR_SELECT)
        : supabase.from('discovery_trucks').select(TR_SELECT).eq('country', VILLAGE_FOODIE_COUNTRY))
        .eq(showCol, true)
        .order('name'),

      evRead(true),
    ])

    if (evResult.error || trResult.error) {
      throw evResult.error || trResult.error
    }

    // Yesterday's rows: only an overnight event whose end is still ahead on Village Foodie's clock (lib/event-window.ts).
    // A failed read of them costs only those rows — never the feed.
    if (ydResult.error) console.error('[Discovery] yesterday\'s overnight events query failed:', ydResult.error.message)
    const vfNow = getNowMinsInTz(vfZone)
    const running = (ydResult.data || []).filter(e => crossesMidnight(e.start_time, e.end_time) && isUpcomingOrRunning(e, vfToday, vfNow))
    evData = [...running, ...(evResult.data || [])]
    trData = trResult.data || []
  } catch (err) {
    // FAIL CLOSED: on error we drop the scraped-discovery feed entirely rather than fall back to an
    // UNFILTERED query — the old fallback could leak hg_only/hidden rows onto the public Village Foodie
    // site. Operator events are computed separately below and are unaffected by this.
    console.error('[Discovery] Scraped-discovery query failed — failing closed (empty):', err)
    evData = []
    trData = []
  }

  // Suppression is now AUTOMATIC via `excluded`: a graduated truck's scraped shadow is excluded=true, so the
  // ordinary truck-level gate below drops all its events (no is_customer join, no hatchgrab_truck_id link).

  // ── Orphaned-event fallback: ~half of discovery_events have a NULL discovery_truck_id (imported without
  //    FK resolution), so the join returns no truck → their static logo/photo/details AND their visibility
  //    (excluded/show_on_*) are lost. Recover the STATIC truck by normalized name so those events get their
  //    profile back AND are gated exactly like a linked event (an excluded / off-this-site truck's orphaned
  //    events must NOT show). Prefer the row WITH a logo on a normalized-name collision (the typo dupes).
  const discByName = new Map<string, any>()
  try {
    const { data: allDisc } = await supabase
      .from('discovery_trucks')
      .select('name, logo_url, photo_url, cuisine, phone, order_url, accepted_methods, website, menu_url, notes, show_on_vf, show_on_hg, excluded')
      .eq('country', VILLAGE_FOODIE_COUNTRY)
    for (const t of allDisc || []) {
      const k = normalize(t.name || '')
      if (!k) continue
      const cur = discByName.get(k)
      if (!cur || (!cur.logo_url && t.logo_url)) discByName.set(k, t)   // prefer the row that has a logo
    }
  } catch (err) {
    console.error('[Discovery] orphaned-event fallback map build failed:', err)
  }

  // directions-link-fix (21 October 2026): each event carries its country's short name ("UK", "Ireland" —
  // country_settings.short_name) so the card's Google directions link resolves a foreign address
  // (lib/maps-links.ts). A failed read leaves the key out; the link works without it.
  const countryRows = await listCountrySettingsCached().catch(() => [])
  const countryNames = new Map(countryRows.map(c => [c.countryCode, c.shortName]))
  const countryNameOf = (code: string) => (countryNames.get(code) ? { countryName: countryNames.get(code) as string } : {})
  // address-formats-1 (21 October 2026): each event also carries its country's address format (lib/address-formats.ts),
  // so the card and the calendar write its area line that country's way. A failed read leaves it out: the old line.
  const addressFormats = new Map(countryRows.map(c => [c.countryCode, c.addressFormat]))
  const addressFormatOf = (code: string) => (addressFormats.get(code) ? { addressFormat: addressFormats.get(code) as string } : {})

  // ── Map discovery events ───────────────────────────────────────
  const mappedDiscoveryEvents = evData.map((e: any, idx: number) => {
    // Join first; if the event has a null FK (orphaned), fall back to the name-matched static truck. `{}` if
    // neither resolves → the show_on_* gate below drops it (fail-safe: an unknown truck never surfaces).
    const truck = e.discovery_trucks || discByName.get(normalize(e.truck_name || '')) || {}
    const venue = e.venues || {}

    // A private booking or a generic title ("Closed", "TBC") is not a place anyone can go — never served, whatever flags
    // the stored row carries (rows written before 16 October 2026 were stored public).
    if (isNonPublicDiscoveryRow(e)) return null

    // Master hide (replaces the old exclude_reason ~ 'y' filter) — also how a graduated truck's scraped
    // shadow is suppressed.
    if (truck.excluded) return null

    // Truck-level gate (in case the event row passed but its truck is not shown on this site).
    if (!truck[showCol]) return null

    const truckSlug = createSlug(truck.name || e.truck_name || '')
    if (slug && truckSlug !== slug) return null

    return {
      id: `event-${idx}`,
      date: toddmmyyyy(e.event_date),
      startTime: e.start_time || '',
      endTime: e.end_time || '',
      truckName: truck.name || e.truck_name,
      venueName: e.venue_name || '',
      village: e.village || venue.village || '',
      // 🔴 THE VENUE-PAGE KEY, COMPUTED FROM THE VENUE ROW WHEN THERE IS ONE. Derived here rather than on
      // the client because the client never sees `venue_id` — it only ever had the event's own scraped
      // text to group by, which is why an empty village used to split a venue into two pages.
      // ⚠️ Undefined when the event resolved no venue; `venueGroupKey` falls back to the old key there.
      venueSlug: venue.id ? getVenueSlug(venue.name || '', venue.village || '') : undefined,
      postcode: venue.postcode || '',
      venueLat: venue.latitude ? parseFloat(String(venue.latitude)) : undefined,
      venueLong: venue.longitude ? parseFloat(String(venue.longitude)) : undefined,
      // Scraped rows are read for Village Foodie's country only (the query above).
      ...countryNameOf(VILLAGE_FOODIE_COUNTRY),
      ...addressFormatOf(VILLAGE_FOODIE_COUNTRY),
      venuePhone: venue.phone || '',
      venueWebsite: venue.website || '',
      venuePhoto: formatImageUrl(venue.photo_url || null, 'photos'),
      type: truck.cuisine || '',
      phoneNumber: truck.phone || '',
      orderUrl: truck.order_url || '',
      acceptedMethods: truck.accepted_methods || '',
      websiteUrl: truck.website || '',
      menuUrl: truck.menu_url || '',
      notes: truck.notes || '',
      eventNotes: e.event_notes || '',
      logoUrl: formatImageUrl(truck.logo_url || null, 'logos'),
      foodPhotoUrl: formatImageUrl(truck.photo_url || null, 'photos'),
      source: 'discovery' as const,
    }
  }).filter(Boolean)

  // ── Operator events (additive — failure must never break discovery map) ──
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || ''

  // Operator-event visibility is now read DIRECTLY off the truck's own NOT-NULL show_on_vf/show_on_hg —
  // no more "linked discovery_trucks.visibility, default public if unlinked" (that missing-link default was
  // the leak the audit flagged). order_link_vf/order_link_hg drive the per-site Order CTA in the listing.
  let mappedOperatorEvents: any[] = []
  try {
    /* ══ repeat-events (22 December 2026, Dominic Q2 = A): THE TRUCK FILTERS ARE IN THE QUERY, AND THE CAP IS PER TRUCK ═══════════
     * This read took every truck's confirmed future events in date order, cut them at the database's 1,000 rows and then at 200 ACROSS
     * ALL TRUCKS — before the active / hidden / country / site filters below. With regular pitches (12 weeks of dates each) the first
     * 200 rows platform-wide would have won, and later dates, then whole trucks, would have dropped off the map, the listing, the
     * venue pages and the truck pages (docs/repeat-events-report.md §2 Q2). Now:
     *   • the query reads only trucks that can appear here — active, not excluded, shown on this site, and (Village Foodie) in its
     *     country — through an inner join, so a hidden or test truck takes no places;
     *   • it is read in pages of 1,000 (up to OPERATOR_PAGES), so the database's row cap cannot cut a truck off;
     *   • each truck keeps its next OPERATOR_PER_TRUCK dates (after the "upcoming" filter), so every truck keeps its next dates.
     * ⚠️ THE FILTERS BELOW STAY, UNCHANGED — the query narrowing is an addition, never a replacement; the payload's shape (every key
     * of every row) is unchanged. */
    const OPERATOR_PER_TRUCK = 100, OPERATOR_PAGES = 10, PAGE = 1000
    const opQuery = (from: number) => supabase
      .from('truck_events')
      .select(`
        id,
        event_date,
        start_time,
        end_time,
        venue_name,
        town,
        postcode,
        latitude,
        longitude,
        notes,
        status,
        trucks!truck_id!inner (
          id,
          name,
          cuisine_type,
          logo_storage_path,
          cover_image_path,
          contact_phone,
          website,
          phone_is_whatsapp,
          slug,
          active,
          country,
          timezone,
          excluded,
          show_on_vf,
          show_on_hg,
          order_link_vf,
          order_link_hg
        )
      `)
      .in('status', ['confirmed', 'open'])
      // From two days before the UTC date — every zone's yesterday — so an overnight event from the truck's yesterday is
      // read; `upcomingOperatorRows` below keeps exactly the old set plus the ones still running (lib/event-window.ts).
      .gte('event_date', addDaysYmd(today, -2))
      .eq('trucks.active', true)
      .or('excluded.is.null,excluded.eq.false', { referencedTable: 'trucks' })
      .eq(`trucks.${showCol}`, true)
      .match(isHG ? {} : { 'trucks.country': VILLAGE_FOODIE_COUNTRY })
      .order('event_date', { ascending: true })
      .order('start_time', { ascending: true })
      .order('id', { ascending: true })
      .range(from, from + PAGE - 1)
    const opResult: { data: any[] | null; error: { message: string } | null } = { data: [], error: null }
    for (let page = 0; page < OPERATOR_PAGES; page++) {
      const r = await opQuery(page * PAGE)
      if (r.error) { opResult.error = r.error; break }
      opResult.data!.push(...(r.data ?? []))
      if (!r.data || r.data.length < PAGE) break
    }

    if (opResult.error) {
      console.error('[Discovery] Operator events query failed:', opResult.error.message)
    } else {
      // 🔴 THE LIMIT AFTER THE FILTER, NEVER IN THE QUERY (lib/event-window.ts "UPCOMING"): yesterday's rows must not take places
      // in it. repeat-events (Q2 = A): PER TRUCK — each truck's next OPERATOR_PER_TRUCK dates (the rows are in date order).
      const perTruck = new Map<string, number>()
      const opRows = (await upcomingOperatorRows(opResult.data || [], today)).filter((e: any) => {
        const k = String(e.trucks?.id ?? '')
        const n = (perTruck.get(k) ?? 0) + 1
        perTruck.set(k, n)
        return n <= OPERATOR_PER_TRUCK
      })
      // READ-THROUGH (Option D): fetch each operator truck's LINKED discovery_trucks row once (keyed by
      // hatchgrab_truck_id) so the mapping below can fill profile gaps (photo/logo/cuisine/contact) from the
      // truck's own discovery record. NOTHING is copied/moved — the discovery row stays source-of-truth, so a
      // plan change never loses data. Best-effort: on failure the map is empty and we fall back to
      // operator-only fields (previous behaviour), never throw.
      const opTruckIds = Array.from(new Set(opRows.map((e: any) => e.trucks?.id).filter(Boolean)))
      const linkedByTruckId = new Map<string, any>()
      if (opTruckIds.length) {
        try {
          const { data: linkedRows } = await supabase
            .from('discovery_trucks')
            .select('hatchgrab_truck_id, logo_url, photo_url, cuisine, phone, mobile, accepted_methods, website, menu_url')
            .in('hatchgrab_truck_id', opTruckIds)
          for (const r of linkedRows || []) if (r.hatchgrab_truck_id) linkedByTruckId.set(r.hatchgrab_truck_id, r)
        } catch (err) {
          console.error('[Discovery] operator read-through (linked discovery) fetch failed:', err)
        }
      }
      /* ══ ⛔ PRIVATE EVENTS ARE DROPPED FROM THIS FEED ENTIRELY (20261014) ════════════════════════
       * This one mapper feeds THREE public surfaces — the Village Foodie listing, the truck page and
       * the map (§70.2) — so this is the single place that has to hold, and it is the surface where
       * a leak would be worst: the map plots `latitude`/`longitude`, so publishing a private event
       * here would put a wedding's coordinates on a public map.
       * ⛔ DROPPED, NOT REDACTED. Decision 4 is "NEVER on the map, Village Foodie discovery, or the
       * truck page's event list as an orderable event". A redacted row with null coordinates would
       * still be a row: it would appear in the listing, count towards "events near you", and have to
       * be special-cased by every consumer of this payload. Absence needs no special case.
       * 🔴 FAILING CLOSED HERE MEANS AN EMPTY `mappedOperatorEvents`, which is this leg's existing
       * behaviour on any error (see the `opResult.error` branch above) — so the failure mode is one
       * the surface already handles, not a new one. The discovery_events leg above is untouched and
       * keeps serving scraped rows.
       * ⚠️ ONE PROBED READ FOR THE WHOLE PAGE (limit 200), not one per event. */
      const privacy = await readPrivateEventIds(
        supabase, opRows.map((e: any) => e.id), '/api/discovery/events')
      // The events' states (lib/event-region-read.ts): a separate best-effort read; a key only when one is known.
      // address-formats-1: each event's region is read in ITS truck's address format (NSW, "Co. Kerry" kept; junk dropped).
      const formatByEvent = new Map(opRows.map((e: { id: string; trucks?: unknown }) => [e.id, addressFormats.get(countryOf(e.trucks as { country?: string | null } | null))]))
      const regions = await readEventRegions(supabase, opRows.map((e: { id: string }) => e.id), (id: string) => formatByEvent.get(id))

      mappedOperatorEvents = opRows
        .filter((e: any) => {
          /* ⛔ FIRST, BEFORE ANY OTHER TEST. Nothing below may short-circuit past it. */
          if (privacy.isPrivate(e.id)) return false
          const truck = e.trucks as any
          if (!truck) return false
          if (!truck.active) return false
          // Village Foodie is UK-only: an operator truck from another country is not on its map.
          if (!isHG && countryOf(truck) !== VILLAGE_FOODIE_COUNTRY) return false
          if (truck.excluded) return false   // master hide
          // Gate by the truck's OWN per-site boolean (NOT NULL, no missing-link default → no leak).
          if (!truck[showCol]) return false
          if (slug && createSlug(truck.name || '') !== slug) return false
          return true
        })
        .map((e: any) => {
          const truck = e.trucks as any
          // Read-through profile: operator's OWN fields always win; the linked discovery row only fills gaps.
          const linked = (truck?.id && linkedByTruckId.get(truck.id)) || {}
          const opPhone = truck?.contact_phone || null
          const phoneNumber = opPhone || linked.phone || linked.mobile || null
          // Keep the contact method consistent with WHOSE phone we used (operator's flag vs scraped methods).
          const acceptedMethods = opPhone
            ? (truck?.phone_is_whatsapp ? 'Whatsapp' : null)
            : (linked.accepted_methods || null)
          return {
            id: e.id,
            date: toddmmyyyy(e.event_date),
            startTime: e.start_time || '',
            endTime: e.end_time || '',
            truckName: truck?.name || '',
            // HatchGrab only: the truck's own slug — an operator-built truck page (lib/truck-header.ts) takes its events by
            // it. Village Foodie never builds that page, so its feed carries no new key.
            ...(isHG && truck?.slug ? { truckSlug: truck.slug } : {}),
            venueName: e.venue_name || '',
            status: e.status, // 'open' = LIVE (operator-started); 'confirmed' = Pre-order
            village: e.town || '',
            postcode: e.postcode || '',
            ...(regions.get(e.id) ? { region: regions.get(e.id) } : {}),
            venueLat: e.latitude ? parseFloat(String(e.latitude)) : undefined,
            venueLong: e.longitude ? parseFloat(String(e.longitude)) : undefined,
            ...countryNameOf(countryOf(truck)),
            ...addressFormatOf(countryOf(truck)),
            venuePhone: null,
            venueWebsite: null,
            venuePhoto: null,
            type: truck?.cuisine_type || linked.cuisine || '',
            phoneNumber,
            orderUrl: truck?.slug ? `${process.env.NEXT_PUBLIC_HATCHGRAB_URL}/trucks/${truck.slug}/order` : null,
            // Per-site order-link flags — the listing gates the Order CTA on these (HG=order_link_hg,
            // VF=order_link_vf). Defaults preserve today: HG on, VF off.
            orderLinkVf: truck?.order_link_vf ?? false,
            orderLinkHg: truck?.order_link_hg ?? true,
            acceptedMethods,
            websiteUrl: truck?.website || linked.website || null,
            menuUrl: linked.menu_url || null,
            notes: e.notes || '',
            eventNotes: '',
            logoUrl: truck?.logo_storage_path
              ? `${supabaseUrl}/storage/v1/object/public/truck-media/${truck.logo_storage_path}`
              : formatImageUrl(linked.logo_url || null, 'logos'),
            foodPhotoUrl: truck?.cover_image_path
              ? `${supabaseUrl}/storage/v1/object/public/truck-media/${truck.cover_image_path}`
              : formatImageUrl(linked.photo_url || null, 'photos'),
            source: 'operator' as const,
          }
        })
    }
  } catch (err) {
    console.error('[Discovery] Operator events query failed:', err)
    // Fall through with empty array — existing discovery events unaffected
  }

  const visibleOperatorEvents = mappedOperatorEvents

  // ── Dedup: operator version wins ──────────────────────────────
  const operatorKeys = new Set(
    visibleOperatorEvents.map((e: any) =>
      `${normalize(e.truckName)}-${e.date}-${normalize(e.venueName)}`
    )
  )

  // TEMPORARY (trial): HatchGrab shows operator/approved events only; scraped discovery events are Village-Foodie-only.
  // To be replaced by the per-truck customer-mode state machine (discovery → preview → live).
  const filteredDiscovery = isHG ? [] : (mappedDiscoveryEvents as any[]).filter(e =>
    !operatorKeys.has(`${normalize(e.truckName)}-${e.date}-${normalize(e.venueName)}`)
  )

  // ── Merge and sort chronologically ────────────────────────────
  const allEvents = [...visibleOperatorEvents, ...filteredDiscovery]
    .sort((a: any, b: any) => {
      const da = toIso(a.date), db = toIso(b.date)
      if (da < db) return -1
      if (da > db) return 1
      return (a.startTime || '').localeCompare(b.startTime || '')
    })

  // ── Trucks list (discovery only) ─────────────────────────────
  const trucks = trData
    .filter((t: any) =>
      !t.excluded &&
      t[showCol] === true
    )
    .map((t: any) => ({
      rawName: t.name,
      cleanKey: createSlug(t.name),
      type: t.cuisine || '',
      phoneNumber: t.phone || '',
      orderUrl: t.order_url || '',
      acceptedMethods: t.accepted_methods || '',
      truckNotes: t.notes || '',
      websiteUrl: t.website || '',
      menuUrl: t.menu_url || '',
      logoUrl: formatImageUrl(t.logo_url, 'logos'),
      foodPhotoUrl: formatImageUrl(t.photo_url, 'photos'),
      aliases: Array.isArray(t.aliases) ? t.aliases.join(',') : (t.aliases || ''),
      exclude: t.exclude_reason || '',
    }))

  return NextResponse.json({ events: allEvents, trucks })
}
