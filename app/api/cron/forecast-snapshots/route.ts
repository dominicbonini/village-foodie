// app/api/cron/forecast-snapshots/route.ts — forecast-ui-1 (24 December 2026, docs/forecast-ui-1-report.md). FORECAST ACCURACY, AUTOMATIC,
// every 15 minutes (vercel.json crons): the forecast of every market that has just started is saved as it stood at its start, and after a
// market closes what it actually sold is stored beside it (lib/forecast/snapshots.ts). Nothing is asked of any truck.
// Authorised as the other crons: Vercel's `Bearer CRON_SECRET`, or a signed-in admin by hand (app/api/cron/till-close/route.ts).
import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { verifyAdmin } from '@/lib/auth/admin'
import { takeSnapshots, fillActuals } from '@/lib/forecast/snapshots'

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
  try {
    const snapshots = await takeSnapshots(db)
    const actuals = await fillActuals(db)
    return NextResponse.json({ snapshots, actuals })
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 })
  }
}
