// app/api/wallet/apple/route.ts — loyalty-2 stage 2 (25 December 2026, docs/loyalty-2-report.md): "ADD TO APPLE WALLET".
// GET ?o=<order key>&t=<truck slug> — the order confirmation's button. The pass is created HERE, only when tapped: the order's own link
// names the customer's card (its email's keyed hash — never stored, never in the pass); the card's pass is made the first time and the
// same one is sent on every later tap (a customer who deleted it adds it again from their next confirmation). Answers the .pkpass.
// 404 for anything else: Apple not configured (lib/loyalty/wallet/config.ts), loyalty off, no email, a demo truck, a wrong truck.
// Rate-limited by IP (the lookup's limiter, its own key). The web service Wallet calls afterwards is ./v1/[...path].
import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { loyaltyLookupRatelimit } from '@/lib/ratelimit'
import { appleConfig } from '@/lib/loyalty/wallet/config'
import { walletContext, passFor, hashOf } from '@/lib/loyalty/wallet/data'
import { applePassBytes, pkpassHeaders } from '@/lib/loyalty/wallet/server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const notFound = () => NextResponse.json({ error: 'Not found' }, { status: 404, headers: { 'cache-control': 'no-store' } })

export async function GET(req: NextRequest) {
  const cfg = appleConfig()
  if (!cfg) return notFound()
  const o = req.nextUrl.searchParams.get('o') ?? '', t = req.nextUrl.searchParams.get('t') ?? ''
  const fwd = req.headers.get('x-forwarded-for')
  const ip = (fwd ? fwd.split(',')[0].trim() : '') || 'unknown'
  try { if (!(await loyaltyLookupRatelimit.limit(`wallet-tap:${ip}`)).success) return NextResponse.json({ error: 'Too many requests' }, { status: 429 }) } catch { /* fail open, as the lookup */ }
  const db = createClient((process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL)!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } })
  try {
    const c = await walletContext(db, req, o, t)
    if (!c) return notFound()
    const pass = await passFor(db, { cardId: c.cardId, truckId: String(c.truck.id), platform: 'apple', locale: c.locale })
    if (!pass) return notFound()
    const built = await applePassBytes(db, pass, cfg)
    if (!built) return notFound()
    const now = new Date().toISOString()
    await db.from('loyalty_passes').update({ pushed_hash: hashOf(built.state), pushed_at: now, updated_at: now }).eq('id', pass.id)
    return new NextResponse(new Uint8Array(built.bytes), { status: 200, headers: pkpassHeaders(pass, now) })
  } catch (e) {
    console.error('[wallet] apple pass failed:', e instanceof Error ? e.message : e)
    return notFound()
  }
}
