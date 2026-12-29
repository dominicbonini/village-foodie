// app/api/orders/loyalty-reward/route.ts — loyalty-2 (25 December 2026, docs/loyalty-2-report.md): THE CHECKOUT'S ONE QUESTION.
// loyalty-3 (26 December 2026): `phone` as well as `email` — the card is the email's, else the phone's. A phone lookup is the same call
// and counts toward the SAME per-IP limit (one request = one lookup, whichever it carries).
// POST { truckId, email, phone, ref } → { reward: null } or { reward: { type, label, covered, single, capMinor, amountMinor, fallback } } —
// (loyalty-rewards-1: the dishes a free item covers now, lib/loyalty/offer.ts) a reward READY to use
// now at this truck for this address. 🔴 Nothing else, ever: not the stamps, not whether a card exists (no card, no reward, a bad email,
// loyalty off, a truck that does not exist and "too many lookups" all answer the same `{ reward: null }`).
// Rate-limited by IP (lib/ratelimit.ts loyaltyLookupRatelimit, ~10 per 10 minutes); past that it silently answers null. It is the
// checkout's own call, not a card lookup: there is no endpoint that tells anyone a stamp count.
import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { loyaltyLookupRatelimit } from '@/lib/ratelimit'
import { loyaltySwitchOn } from '@/lib/loyalty/gate'
import { supabaseLoyaltyStore } from '@/lib/loyalty/store'
import { readyReward } from '@/lib/loyalty/service'
import { loyaltyEmail } from '@/lib/loyalty/contact'
import { hasKey, keysOf } from '@/lib/loyalty/keys'
import { isDemoIdentifier } from '@/lib/demo'
import { offerFor, readMenuDishes } from '@/lib/loyalty/offer'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const none = () => NextResponse.json({ reward: null }, { headers: { 'cache-control': 'no-store' } })
const REF = /^[A-Za-z0-9_-]{8,64}$/

async function under(key: string): Promise<boolean> {
  try { return (await loyaltyLookupRatelimit.limit(key)).success } catch (err) {
    console.error('[loyalty] lookup rate-limit check failed, allowing through:', err instanceof Error ? err.message : err)
    return true
  }
}

export async function POST(req: NextRequest) {
  let body: { truckId?: unknown; email?: unknown; phone?: unknown; ref?: unknown }
  try { body = await req.json() } catch { return none() }
  const truckId = typeof body.truckId === 'string' ? body.truckId.trim() : ''
  const email = loyaltyEmail(body.email)
  const phoneRaw = typeof body.phone === 'string' && body.phone.trim() ? body.phone : null
  const ref = typeof body.ref === 'string' && REF.test(body.ref) ? body.ref : null
  if (!truckId || truckId.length > 100 || (!email && !phoneRaw) || isDemoIdentifier(truckId)) return none()
  const fwd = req.headers.get('x-forwarded-for')
  const ip = (fwd ? fwd.split(',')[0].trim() : '') || 'unknown'
  if (!(await under(`loyalty-lookup:${ip}`))) return none()
  const db = createClient((process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL)!, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } })
  try {
    if (!(await loyaltySwitchOn(db, req))) return none()
    const { data: truck } = await db.from('trucks').select('id, currency, country').eq('id', truckId).maybeSingle()
    if (!truck) return none()
    const keys = keysOf(truck.id, email, phoneRaw, truck.country ?? 'GB')
    if (!hasKey(keys)) return none()
    const ready = await readyReward(supabaseLoyaltyStore(db), truck.id, keys, new Date(), ref)
    if (!ready) return none()
    // loyalty-rewards-1: the offer against today's menu — the covered dishes (names; the checkout picks the free line from its basket by
    // the same rule the server re-runs), the one dish when it covers one, the cap; or money off when nothing it covers is left.
    const t = ready.terms
    const offer = offerFor(t, t.type === 'free_item' ? await readMenuDishes(db, truck.id, truck.currency ?? 'GBP') : [])
    if (!offer) return none()
    return NextResponse.json({ reward: { type: offer.type, label: offer.label, covered: offer.covered, single: offer.single, capMinor: offer.capMinor,
      amountMinor: offer.amountMinor, fallback: offer.fallback } }, { headers: { 'cache-control': 'no-store' } })
  } catch (e) {
    console.error('[loyalty] reward lookup failed (answered none):', e instanceof Error ? e.message : e)
    return none()
  }
}
