// app/api/wallet/google/route.ts — loyalty-2 stage 2 (25 December 2026, docs/loyalty-2-report.md): "ADD TO GOOGLE WALLET".
// GET ?o=<order key>&t=<truck slug> — the order confirmation's button. Created HERE, only when tapped: the truck's LoyaltyClass and the
// card's LoyaltyObject are made (or brought up to date) at Google, then a 302 to Google's save page with a signed JWT naming the object.
// The same object on every later tap. 404 when Google isn't configured or not offered in the truck's country
// (lib/loyalty/wallet/google-countries.ts), loyalty off, no email, a demo truck, a wrong truck. Rate-limited like the Apple button.
import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { loyaltyLookupRatelimit } from '@/lib/ratelimit'
import { googleConfig, googleWalletCountry } from '@/lib/loyalty/wallet/config'
import { walletContext, passFor } from '@/lib/loyalty/wallet/data'
import { googleSaveLink } from '@/lib/loyalty/wallet/server'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const notFound = () => NextResponse.json({ error: 'Not found' }, { status: 404, headers: { 'cache-control': 'no-store' } })

export async function GET(req: NextRequest) {
  const cfg = googleConfig()
  if (!cfg) return notFound()
  const o = req.nextUrl.searchParams.get('o') ?? '', t = req.nextUrl.searchParams.get('t') ?? ''
  const fwd = req.headers.get('x-forwarded-for')
  const ip = (fwd ? fwd.split(',')[0].trim() : '') || 'unknown'
  try { if (!(await loyaltyLookupRatelimit.limit(`wallet-tap:${ip}`)).success) return NextResponse.json({ error: 'Too many requests' }, { status: 429 }) } catch { /* fail open, as the lookup */ }
  const db = createClient((process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL)!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } })
  try {
    const c = await walletContext(db, req, o, t)
    if (!c || !googleWalletCountry(String(c.truck.country ?? ''))) return notFound()
    const pass = await passFor(db, { cardId: c.cardId, truckId: String(c.truck.id), platform: 'google', locale: c.locale })
    if (!pass) return notFound()
    const link = await googleSaveLink(db, pass, cfg)
    if (!link) return notFound()
    const now = new Date().toISOString()
    await db.from('loyalty_passes').update({ pushed_hash: link.hash, pushed_at: now, updated_at: now }).eq('id', pass.id)
    return NextResponse.redirect(link.url, { status: 302, headers: { 'cache-control': 'no-store' } })
  } catch (e) {
    console.error('[wallet] google save link failed:', e instanceof Error ? e.message : e)
    return notFound()
  }
}
