// app/api/cron/regular-pitches/route.ts — repeat-events (22 December 2026, docs/repeat-events-build-report.md). THE LIGHT TOP-UP, once
// a day (vercel.json crons). A regular pitch with no end date keeps its dates made 12 weeks ahead (spec "Generating dates").
//   • ONE READ of the pitches that need it (no end date, made up to less than today + 84 in their truck's zone), one read of their
//     trucks, then inserts only for those — a day with nothing to do is two small selects.
//   • NEVER BACKFILLS: dates start from the later of today and the day after the last one made (lib/regular-pitches/server.ts topUpPitch).
//   • A TRUCK THAT CAN'T TRADE IS LEFT ALONE — inactive, hidden or in setup (excluded), a demo, no plan, or online ordering paused by
//     billing. Its existing dates and orders stay; nothing is advanced, so it resumes from the next valid date when it can trade again.
//   • Safe to run twice or in parallel: a date is unique per pitch (truck_events_pitch_date_key).
// Authorised as the other crons: Vercel's `Bearer CRON_SECRET`, or a signed-in admin by hand (app/api/cron/till-close/route.ts).
import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { verifyAdmin } from '@/lib/auth/admin'
import { truckCanTrade } from '@/lib/regular-pitches/can-trade'
import { getLocalDateInTz } from '@/lib/time-utils'
import { truckTimeZone } from '@/lib/truck-time'
import { getPlanCatalog } from '@/lib/plans-server'
import { billingGateForTruck } from '@/lib/billing/gate'
import { topUpPitch, PITCH_COLUMNS, type PitchRow } from '@/lib/regular-pitches/server'
import { addDays, TOP_UP_DAYS } from '@/lib/regular-pitches/dates'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

async function authorised(req: NextRequest): Promise<boolean> {
  const secret = process.env.CRON_SECRET
  const authz = req.headers.get('authorization') || ''
  if (secret && authz === `Bearer ${secret}`) return true
  return verifyAdmin(req)
}

export async function GET(req: NextRequest) {
  if (!await authorised(req)) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })
  const db = createClient((process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL)!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } })
  // Behind in ANY zone: made up to before the latest possible "today + 84" (UTC + 1 day covers every zone ahead of UTC).
  const utcToday = new Date().toISOString().slice(0, 10)
  const { data: due, error } = await db.from('regular_pitches').select(PITCH_COLUMNS)
    .is('end_date', null).lt('generated_until', addDays(utcToday, TOP_UP_DAYS + 1))
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  const pitches = (due ?? []) as unknown as PitchRow[]
  if (!pitches.length) return NextResponse.json({ pitches: 0, made: 0 })
  const truckIds = [...new Set(pitches.map(p => p.truck_id))]
  const { data: trucks, error: tErr } = await db.from('trucks')
    .select('id, active, excluded, plan, timezone, country, default_auto_open, default_auto_close').in('id', truckIds)
  if (tErr) return NextResponse.json({ error: tErr.message }, { status: 500 })
  const catalog = await getPlanCatalog()
  let made = 0, skippedTrucks = 0, topped = 0
  for (const t of (trucks ?? []) as { id: string; active: boolean | null; excluded: boolean | null; plan: string | null; timezone: string | null; country: string | null; default_auto_open: boolean | null; default_auto_close: boolean | null }[]) {
    const billing = await billingGateForTruck(t, catalog)
    if (!truckCanTrade(t, billing.onlineOrderingPaused)) { skippedTrucks++; continue }
    const today = getLocalDateInTz(await truckTimeZone(t))
    for (const p of pitches.filter(x => x.truck_id === t.id)) {
      if (p.generated_until && p.generated_until >= addDays(today, TOP_UP_DAYS)) continue
      try { made += await topUpPitch(db, t, p, today); topped++ }
      catch (e) { console.error(`[cron/regular-pitches] ${p.id}:`, e instanceof Error ? e.message : e) }
    }
  }
  return NextResponse.json({ pitches: topped, made, skippedTrucks })
}
