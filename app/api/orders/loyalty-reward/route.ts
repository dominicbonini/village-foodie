// app/api/orders/loyalty-reward/route.ts — loyalty-2 (25 December 2026, docs/loyalty-2-report.md): THE CHECKOUT'S ONE QUESTION.
// loyalty-3 (26 December 2026): `phone` as well as `email` — the card is the email's, else the phone's. A phone lookup is the same call
// and counts toward the SAME per-IP limit (one request = one lookup, whichever it carries).
// POST { truckId, email, phone, ref } → { reward: null } or { reward: { type, label, dish, amountMinor, capMinor } } — a reward READY to use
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
import { toMinor } from '@/lib/order-repricing'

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
    const t = ready.terms
    let dish: { name: string; price: number; visible: boolean } | null = null
    let capMinor: number | null = null
    if (t.type === 'free_item' && t.menuItemId) {
      const { data: m } = await db.from('menu_items_db').select('name, price, is_available, is_active').eq('id', t.menuItemId).eq('truck_id', truck.id).maybeSingle()
      const visible = !!m && m.is_active !== false && m.is_available !== false
      dish = { name: (m?.name as string | undefined) ?? t.itemName ?? '', price: Number(m?.price) || 0, visible }
      capMinor = t.valueMinor ?? (m ? toMinor(Number(m.price) || 0, truck.currency ?? 'GBP') : 0)
    }
    return NextResponse.json({ reward: { type: t.type, label: t.label, dish, amountMinor: t.amountMinor, capMinor } }, { headers: { 'cache-control': 'no-store' } })
  } catch (e) {
    console.error('[loyalty] reward lookup failed (answered none):', e instanceof Error ? e.message : e)
    return none()
  }
}
