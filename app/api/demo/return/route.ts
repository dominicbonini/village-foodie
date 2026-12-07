// app/api/demo/return/route.ts
// The return link from the saved-demo email (spec Stage 4).
//
// ⛔ demo-kitchen-2 (7 December 2026): it now redirects to /try/<slug>, not the dashboard (see GET below).
// It CANNOT just point at /dashboard/<token>: by the time they click, the original event is in the past —
// closed or simply over — so they'd land on a dead board where no order can be placed and conclude the product
// doesn't work. So the link re-provisions first: a fresh event (now → next hour +2h) and a fresh slot grid, THEN
// redirect. ⚠️ demo-2 (30 October 2026): the new service starts EMPTY — no orders are seeded on a build or any
// restart any more (lib/provision-demo.ts, lib/demo-restart.ts); the demo's orders are the ones the visitor places.
//
// Re-provisioning runs the SAME provisionDemo path as first-run, via `existingTruckId` → the
// `replaceExisting` branch in lib/provision-demo-event. That branch deletes the previous same-day event
// (and its orders) before writing the new one — mandatory, because slot_capacity is keyed on
// (truck_id, event_date, slot) and a second same-day event would silently overwrite the first's grid.

import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { provisionDemo } from '@/lib/provision-demo'
import { isDemoIdentifier } from '@/lib/demo'
import { routedAddress } from '@/lib/visitor-country'
import { VISITOR_COUNTRY_COOKIE } from '@/lib/visitor-country-types'

const supabase = createClient(
  (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL)!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
)

/** Land them on the landing page with a flag rather than a JSON error — this URL is clicked from an email
 *  by a non-technical person, and a raw error object is a dead end. */
// Language Phase 1e tidy: straight to the visitor's country page ('/uk?demo=expired#try') — the router's own decision
// (routedAddress), so there is no second hop through /landing. Off a HatchGrab host it is /landing, as before.
async function bounce(req: NextRequest, reason: string) {
  const search = new URLSearchParams({ demo: reason }).toString()
  const routed = await routedAddress('landing', {
    host: req.headers.get('host'), search: `?${search}`,
    cookie: req.cookies.get(VISITOR_COUNTRY_COOKIE)?.value, ip: req.headers.get('x-vercel-ip-country'),
  })
  const url = new URL(routed ?? `/landing?${search}`, req.url)
  url.hash = 'try'
  return NextResponse.redirect(url)
}

export async function GET(req: NextRequest) {
  const token = req.nextUrl.searchParams.get('t')?.trim()
  if (!token || !isDemoIdentifier(token)) return await bounce(req, 'invalid')

  const { data: truck } = await supabase
    .from('trucks').select('id, slug').eq('dashboard_token', token).single()

  // Expired and swept, or never existed. Either way the honest outcome is "build a new one", not an error.
  if (!truck || !isDemoIdentifier(truck.id as string)) return await bounce(req, 'expired')

  // 🔴 demo-kitchen-2 (7 December 2026): THE DESTINATION IS THE WALKTHROUGH, /try/<slug> — NEVER /dashboard/<token>.
  // A dashboard token must not appear in a page address (Dominic, 7 Dec). Saved-demo emails sent before demo-kitchen-2
  // carry this route's ?t=<token> link, so it keeps working — the SAME truck, the same slug, no new demo — and lands on
  // the walkthrough like every other link a visitor holds. New emails link to /try/<slug> directly (save-email).
  const tryUrl = new URL(`/try/${encodeURIComponent(truck.slug as string)}`, req.url)
  try {
    await provisionDemo(supabase, { existingTruckId: truck.id as string })
  } catch (err) {
    // The truck and its menu still exist — send them to the demo anyway: opening /try/<slug> starts a fresh service
    // itself when the old one has ended (the walkthrough's T1), so a failed re-provision costs nothing visible.
    console.error('[demo/return] re-provision failed:', err)
  }
  return NextResponse.redirect(tryUrl)
}
