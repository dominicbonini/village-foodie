// app/api/loyalty/mark/[truckId]/route.ts — loyalty-2 (25 December 2026, docs/loyalty-2-report.md): THE STAMP MARK as a PNG mask
// (black ink, transparent elsewhere) made from the truck's own logo (lib/loyalty/mark.ts). Public like the logo itself (the truck's
// public media); the URL carries ?v=<hash of the logo's path>, so it is cached for a long time and a new logo is a new URL.
// 404 when the truck has no logo or the logo does not make a usable mark (the pages then draw an icon).
import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { markForLogo } from '@/lib/loyalty/mark'
import { resolveTruckLogo } from '@/lib/truck-logo'

export const runtime = 'nodejs'

export async function GET(req: NextRequest, { params }: { params: Promise<{ truckId: string }> }) {
  const { truckId } = await params
  if (!truckId || truckId.length > 100) return new NextResponse(null, { status: 404 })
  const db = createClient((process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL)!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } })
  const { data: truck } = await db.from('trucks').select('id, logo_storage_path').eq('id', truckId).maybeSingle()
  const path = (truck as { logo_storage_path?: string | null } | null)?.logo_storage_path ?? null
  if (!path) return new NextResponse(null, { status: 404 })
  const url = await resolveTruckLogo(db, truckId, path)
  const mark = url ? await markForLogo(url) : null
  if (!mark?.png) return new NextResponse(null, { status: 404 })
  const versioned = !!req.nextUrl.searchParams.get('v')
  return new NextResponse(new Uint8Array(mark.png), { headers: {
    'content-type': 'image/png',
    'cache-control': versioned ? 'public, max-age=31536000, immutable' : 'public, max-age=3600',
  } })
}
