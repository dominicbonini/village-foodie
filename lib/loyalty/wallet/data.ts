// lib/loyalty/wallet/data.ts — loyalty-2 stage 2 (25 December 2026, docs/loyalty-2-report.md): what a Wallet pass shows, read from
// HatchGrab (the only source of truth — a pass only displays it), and the pass rows themselves.
//   • passState — the card as a pass shows it: truck name, colour, stamp mark, "4 of 8", the reward's words, "4 more", and the ready
//     reward with its use-by date. `lookHash` (name, colour, mark, logo) and `cardHash` (the numbers and words) tell the loyalty job when
//     a pass needs a push: a stamp, a redemption, an expiry, a new logo / colour / name.
//   • walletContext — the tap: an order's own link (its key, and the truck it belongs to) → the truck, its settings and the customer's
//     card (made empty if they have no stamp yet). Loyalty must be on (the global switch, the truck's switch and its plan), the order must
//     have an email, never a demo truck.
//   • passFor — the customer card's pass for a platform, created on the first tap (random serial, web-service token and QR token), the
//     same one on every later tap (a customer who deleted it adds it again from their next confirmation).
import 'server-only'
import { createHash, randomBytes } from 'crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import { supabaseLoyaltyStore } from '../store'
import { emailHash, normaliseEmail, targetOf, type LoyaltySettings } from '../model'
import { cardLook } from '../view'
import { loyaltySwitchOn } from '../gate'
import { stampForLogo } from '../mark'
import { truckCan } from '@/lib/plans'
import { getPlanCatalog } from '@/lib/plans-server'
import { isDemoIdentifier } from '@/lib/demo'
import { resolveTruckLogo } from '@/lib/truck-logo'
import { truckTimeZone } from '@/lib/truck-time'
import { getCountrySettings } from '@/lib/country-settings'

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- rows from the untyped service-role client
type Row = Record<string, any>
type Req = { headers: { get(name: string): string | null } } | null

export type Platform = 'apple' | 'google'
export interface PassRow { id: string; cardId: string; truckId: string; platform: Platform; serial: string; authToken: string; qrToken: string; locale: string; pushedHash: string | null; updatedAt: string }
export interface PassState {
  truckId: string; truckName: string; colour: string; country: string; timeZone: string; locale: string
  stamp: { kind: 'logo'; logoUrl: string } | { kind: 'emoji'; emoji: string }   // stamps-colour-1: the logo in colour, or an emoji picture
  logoUrl: string | null
  stamps: number; target: number; left: number
  rewardLabel: string
  ready: { label: string; expiresAt: string | null } | null
  lookHash: string; cardHash: string
}

const h = (v: unknown) => createHash('sha256').update(JSON.stringify(v)).digest('hex').slice(0, 24)
export const token = (bytes = 24) => randomBytes(bytes).toString('base64url')
export const hashOf = (s: Pick<PassState, 'lookHash' | 'cardHash'>) => `${s.lookHash}:${s.cardHash}`

const passOf = (r: Row): PassRow => ({ id: String(r.id), cardId: String(r.card_id), truckId: String(r.truck_id), platform: r.platform, serial: String(r.serial),
  authToken: String(r.auth_token), qrToken: String(r.qr_token), locale: String(r.locale || 'en-GB'), pushedHash: r.pushed_hash ?? null, updatedAt: String(r.updated_at) })

/** The card as a pass shows it (null when the card or the truck's loyalty settings are gone). */
export async function passState(db: SupabaseClient, cardId: string, locale: string, now: Date = new Date(), cache: Map<string, unknown> = new Map()): Promise<PassState | null> {
  const { data: card } = await db.from('loyalty_cards').select('id, truck_id, stamps, target').eq('id', cardId).maybeSingle()
  if (!card) return null
  const truckId = String((card as Row).truck_id)
  const per = async <T>(key: string, f: () => Promise<T>): Promise<T> => { if (!cache.has(key)) cache.set(key, await f()); return cache.get(key) as T }
  const truck = await per(`truck:${truckId}`, async () => (await db.from('trucks').select('*').eq('id', truckId).maybeSingle()).data as Row | null)
  const settings = await per(`settings:${truckId}`, () => supabaseLoyaltyStore(db).settings(truckId)) as LoyaltySettings | null
  if (!truck || !settings || !settings.rewardLabel) return null
  const look = await per(`look:${truckId}`, () => cardLook(db, truck as never, settings))
  const logoUrl = await per(`logo:${truckId}`, async () => truck.logo_storage_path ? await resolveTruckLogo(db, truckId, truck.logo_storage_path) : null)
  const timeZone = await per(`tz:${truckId}`, () => truckTimeZone({ timezone: truck.timezone ?? null, country: truck.country ?? 'GB' }))
  const { data: rw } = await db.from('loyalty_rewards').select('id, reward_label, expires_at, earned_at')
    .eq('card_id', cardId).is('redeemed_at', null).is('voided_at', null)
    .or(`expires_at.is.null,expires_at.gt.${now.toISOString()}`).order('earned_at', { ascending: true }).limit(1)
  const r = (rw as Row[] | null)?.[0]
  const target = targetOf((card as Row).target, settings.stampsRequired)
  const stamps = Math.max(0, Math.min(target, Number((card as Row).stamps) || 0))
  const stamp = look.stamp.kind === 'logo' && logoUrl ? { kind: 'logo' as const, logoUrl } : { kind: 'emoji' as const, emoji: look.stamp.kind === 'emoji' ? look.stamp.emoji : '⭐' }
  const ready = r ? { label: String(r.reward_label || settings.rewardLabel), expiresAt: r.expires_at ?? null } : null
  const base = { truckId, truckName: look.truckName, colour: look.colour, country: String(truck.country ?? 'GB'), timeZone, locale, stamp, logoUrl, stamps, target, left: target - stamps, rewardLabel: settings.rewardLabel, ready }
  return { ...base,
    lookHash: h([base.truckName, base.colour, stamp.kind === 'logo' ? truck.logo_storage_path : stamp.emoji, truck.logo_storage_path ?? null]),
    cardHash: h([stamps, target, base.rewardLabel, ready, locale]) }
}

/** The tap's context: the order (by its key, on the truck its link names) → the truck, the customer's card (made if new), the locale. */
export async function walletContext(db: SupabaseClient, req: Req, orderKey: string, truckParam: string): Promise<{ truck: Row; cardId: string; locale: string } | null> {
  if (!/^[0-9a-f-]{36}$/i.test(orderKey) || !truckParam) return null
  const { data: order } = await db.from('orders').select('order_key, truck_id, customer_email').eq('order_key', orderKey).maybeSingle()
  if (!order || !(order as Row).customer_email || isDemoIdentifier(String((order as Row).truck_id))) return null
  const { data: truck } = await db.from('trucks').select('*').eq('id', (order as Row).truck_id).maybeSingle()
  if (!truck || (truckParam !== (truck as Row).slug && truckParam !== (truck as Row).id)) return null
  if (!(await loyaltySwitchOn(db, req))) return null
  const settings = await supabaseLoyaltyStore(db).settings(String((truck as Row).id))
  if (!settings?.enabled || !truckCan(truck as never, await getPlanCatalog(), 'loyalty')) return null
  const email = normaliseEmail((order as Row).customer_email)
  if (!email) return null
  const key = emailHash(String((truck as Row).id), email)   // the card key: the keyed hash of (truck + normalised email), as everywhere
  // loyalty-3: through loyalty_card_keys, so a card first made by a phone number and later linked to this email is the one found
  const { data: cardId, error } = await db.rpc('loyalty_card_for_pass_2', { p_truck_id: (truck as Row).id, p_email_key: key })
  if (error || !cardId) return null
  let locale = 'en-GB'
  try { locale = (await getCountrySettings(String((truck as Row).country ?? 'GB'))).locale } catch { /* the default */ }
  return { truck: truck as Row, cardId: String(cardId), locale }
}

/** The card's pass for `platform`: the existing one, else a new one (random serial, token and QR token). */
export async function passFor(db: SupabaseClient, a: { cardId: string; truckId: string; platform: Platform; locale: string }): Promise<PassRow | null> {
  const { data: have } = await db.from('loyalty_passes').select('*').eq('card_id', a.cardId).eq('platform', a.platform).maybeSingle()
  if (have) {
    if ((have as Row).revoked_at) return null
    if ((have as Row).locale !== a.locale) await db.from('loyalty_passes').update({ locale: a.locale }).eq('id', (have as Row).id)
    return passOf({ ...(have as Row), locale: a.locale })
  }
  const row = { card_id: a.cardId, truck_id: a.truckId, platform: a.platform, serial: token(24), auth_token: token(32), qr_token: token(24), locale: a.locale }
  const { data, error } = await db.from('loyalty_passes').insert(row).select('*').maybeSingle()
  if (error || !data) {
    const { data: again } = await db.from('loyalty_passes').select('*').eq('card_id', a.cardId).eq('platform', a.platform).maybeSingle()   // a parallel tap
    return again ? passOf(again as Row) : null
  }
  return passOf(data as Row)
}

export async function passBySerial(db: SupabaseClient, serial: string): Promise<PassRow | null> {
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(serial)) return null
  const { data } = await db.from('loyalty_passes').select('*').eq('serial', serial).is('revoked_at', null).maybeSingle()
  return data ? passOf(data as Row) : null
}

/** The truck's logo as image bytes (for the pass's logo and icon), or null. */
export async function logoBytes(url: string | null, fetchImpl: typeof fetch = fetch): Promise<Buffer | null> {
  if (!url) return null
  try {
    const res = await fetchImpl(url, { signal: AbortSignal.timeout(5000) })
    if (!res.ok) return null
    const b = Buffer.from(await res.arrayBuffer())
    return b.length > 0 && b.length <= 8 * 1024 * 1024 ? b : null
  } catch { return null }
}

/** stamps-colour-1: the logo stamp's bytes (the logo in colour, a circle on transparent), or null (then the emoji is drawn). */
export async function logoStampBytes(state: PassState): Promise<Buffer | null> {
  if (state.stamp.kind !== 'logo') return null
  const m = await stampForLogo(state.stamp.logoUrl)
  return m.ok && m.png ? m.png : null
}
