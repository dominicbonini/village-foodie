// POST /api/location-banner — country-detection (23 December 2026, docs/country-detection-report.md §6): the location strip
// (components/public/landing/LocationBanner.tsx) says each time it is SHOWN, and which rule showed it — 'c' (the IP country differs from
// the page) or 'd' (the IP country is the page's, but the device time zone points 3+ hours away to another switched-on country).
// 🔴 NO PERSONAL DATA: the body is two country codes and the rule letter, nothing else is read — no cookie, no IP address, no user agent.
// The server only LOGS one line (Vercel's logs); nothing is stored. Anything else in the body → 400, and nothing is logged.
import { NextRequest, NextResponse } from 'next/server'
import { locationBannerLogLine } from '@/lib/location-banner-log'

export const dynamic = 'force-dynamic'

export async function POST(req: NextRequest) {
  const line = locationBannerLogLine(await req.text().catch(() => ''))
  if (!line) return new NextResponse(null, { status: 400 })
  console.info(line)
  return new NextResponse(null, { status: 204, headers: { 'Cache-Control': 'no-store' } })
}
