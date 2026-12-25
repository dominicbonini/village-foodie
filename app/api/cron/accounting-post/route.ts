// app/api/cron/accounting-post/route.ts — accounting-1 (25 December 2026, docs/accounting-1-report.md): the daily summaries to Xero /
// QuickBooks (lib/accounting/post.ts runPosting). HOURLY (vercel.json, ":20"): a day goes from 05:00 the morning after on the truck's clock,
// so trucks in every time zone are covered; retries follow each document's own backoff. Does nothing at all while no program is set up.
import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { verifyAdmin } from '@/lib/auth/admin'
import { configuredProviders } from '@/lib/accounting/config'
import { postDepsFor } from '@/lib/accounting/service'
import { runPosting } from '@/lib/accounting/post'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 300

async function authorised(req: NextRequest): Promise<boolean> {
  const secret = process.env.CRON_SECRET
  const authz = req.headers.get('authorization') || ''
  if (secret && authz === `Bearer ${secret}`) return true
  return verifyAdmin(req)
}

export async function GET(req: NextRequest) {
  if (!await authorised(req)) return NextResponse.json({ error: 'Unauthorised' }, { status: 401 })
  if (!configuredProviders().length) return NextResponse.json({ enabled: false })
  const db = createClient((process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL)!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } })
  const results = await runPosting(postDepsFor(db))
  return NextResponse.json({
    enabled: true, trucks: results.length,
    sent: results.reduce((s, r) => s + r.sent.length, 0), drafted: results.reduce((s, r) => s + r.drafted.length, 0),
    failed: results.reduce((s, r) => s + r.failed.length, 0), paused: results.filter(r => r.paused).length, revoked: results.filter(r => r.revoked).length,
  })
}
