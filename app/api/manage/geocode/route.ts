import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { addressFormatOrDefault, regionDisplay, renderTemplate } from '@/lib/address-formats'
// security-tidy-1 (29 December 2026; docs/security-tidy-1-report.md): this route asks Gemini on OUR key, and it had no check at
// all — anyone could call it and run up the bill. It now needs a VALID Manage link for the truck (a hard check, whatever
// AUTH_MODE says), then the member gate like its neighbours, then a per-truck daily limit; a repeat address is answered from a
// cache without asking Gemini again.
import { manageErrorBody } from '@/lib/i18n/manage-errors'
import { localeForTruck } from '@/lib/i18n/server-locale'
import { callerLocale } from '@/lib/i18n/caller-locale'
import { requireMember } from '@/lib/auth/require-member'
import { geocodeRatelimit, GEOCODE_DAILY_LIMIT } from '@/lib/ratelimit'
import { cachedGeocode, rememberGeocode } from '@/lib/geocode-cache'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
)

/** The day's lookups left for this truck. Fails OPEN: an Upstash outage must never stop an event saving. */
async function withinDailyLimit(truckId: string): Promise<boolean> {
  try { return (await geocodeRatelimit.limit(`geocode:${truckId}`)).success } catch { return true }
}

export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({})) as Record<string, string | null | undefined>
  const { token, venueName, town, postcode, country, addressFormat, region, suburb } = body ?? {}

  // 🔴 THE LINK IS A HARD CHECK — missing or not a truck's current Manage link → refused, in the page's language (no truck to
  // read it from: lib/i18n/caller-locale.ts). Not subject to AUTH_MODE, which only governs the member gate below.
  if (!token || typeof token !== 'string') {
    return NextResponse.json(manageErrorBody(callerLocale(req), 'link_invalid'), { status: 401 })
  }
  const { data: truck } = await supabase
    .from('trucks')
    .select('id, country, operator_id')
    .eq('dashboard_token', token)
    .maybeSingle()
  if (!truck) {
    return NextResponse.json(manageErrorBody(callerLocale(req), 'link_invalid'), { status: 401 })
  }
  { const gate = await requireMember(req, supabase, truck, 'geocode', { route: '/api/manage/geocode', group: 'group1' }); if (gate.refuse) return gate.refuse }

  if (!town && !postcode) {
    return NextResponse.json({ lat: null, lng: null })
  }

  // 🔴 address-formats-2 (21 October 2026): THE QUERY IS THE TRUCK'S ADDRESS FORMAT'S GEOCODE TEMPLATE (lib/address-formats.ts
  // `templates.geocode`) — the region and suburb where it has them ("Bondi Pavilion, Bondi Beach NSW 2026, Australia").
  // GB's and the US's templates are the join this route always made ([venue, town, postcode, country]), so their
  // queries are unchanged; no format → GB's. 'UK' stays the country when none is sent, as before.
  const format = addressFormatOrDefault(addressFormat)
  const locationString = renderTemplate(format.templates.geocode, {
    venue: venueName, locality: town, suburb, region: regionDisplay(format, region), postalCode: postcode, country: country || 'UK',
  })

  // A repeat of an address already found is answered from the cache — no Gemini call, and it does not count against the limit.
  const hit = await cachedGeocode(locationString)
  if (hit) return NextResponse.json({ lat: hit.lat, lng: hit.lng, confidence: hit.confidence ?? null })
  // Past the day's limit: a polite refusal with no pin (Manage saves the event without one, as it does when a lookup fails).
  if (!(await withinDailyLimit(String(truck.id)))) {
    return NextResponse.json(manageErrorBody(await localeForTruck(truck), 'geocode_limit', { limit: GEOCODE_DAILY_LIMIT }, { lat: null, lng: null }), { status: 429 })
  }

  const prompt = `You are a geocoding service. Return ONLY a JSON object with the latitude and longitude for this location. Be as precise as possible using the venue name, town, and postcode.

Location: "${locationString}"

Return ONLY valid JSON, no markdown, no explanation:
{ "lat": 52.1234, "lng": 0.5678, "confidence": "high|medium|low" }

If you cannot determine the location with reasonable confidence, return:
{ "lat": null, "lng": null, "confidence": "none" }`

  // Geocoding is BEST-EFFORT (it only fills latitude/longitude). A slow/stalled Gemini call must never hang
  // the event save (the "Import schedule" spinner). Hard-cap the call at 10s via AbortController: on
  // timeout the fetch aborts → falls to the catch → returns no-coordinates, so the event saves WITHOUT
  // lat/lng instead of the spinner waiting minutes for Gemini to settle.
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 10_000)
  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${process.env.GEMINI_API_KEY}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: {
            temperature: 0,
            responseMimeType: 'application/json',
          },
        }),
        signal: controller.signal,
      }
    )

    const data = await res.json()
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text
    if (!text) return NextResponse.json({ lat: null, lng: null })

    const parsed = JSON.parse(text)
    if (typeof parsed.lat === 'number' && typeof parsed.lng === 'number') await rememberGeocode(locationString, { lat: parsed.lat, lng: parsed.lng, confidence: parsed.confidence })
    return NextResponse.json({
      lat: parsed.lat,
      lng: parsed.lng,
      confidence: parsed.confidence,
    })
  } catch {
    // Timeout/abort, network, or parse error → best-effort: no coordinates, NEVER block the save.
    return NextResponse.json({ lat: null, lng: null })
  } finally {
    clearTimeout(timeout)
  }
}
