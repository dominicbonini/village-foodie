// lib/loyalty/view.ts — loyalty-2 (25 December 2026, docs/loyalty-2-report.md): WHAT A CUSTOMER SEES OF A TRUCK'S STAMP CARD — the
// card's colour, what a stamp shows (stamps-colour-1: the logo in colour, or an emoji picture) and the reward's words — for the order confirmation (and the Wallet
// passes in stage 2). Server-side; one place, so every surface draws the same card.
import 'server-only'
import { createHash } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import { supabaseLoyaltyStore } from './store'
import { cardForOrder, type OrderCardView } from './service'
import { visitKeyOf, type LoyaltySettings } from './model'
import { stampForLogo, readableCardColour } from './mark'
import { pictureUrl, resolveStampStyle, truckEmojiOf } from './stamp-emoji'
import { loyaltySwitchOn } from './gate'
import { walletOffer } from './wallet/config'
import { truckCan } from '@/lib/plans'
import { getPlanCatalog } from '@/lib/plans-server'
import { truckTimeZone } from '@/lib/truck-time'
import { resolveTruckLogo } from '@/lib/truck-logo'
import { isDemoIdentifier } from '@/lib/demo'
import { hasKey, keysOf } from './keys'

/** stamps-colour-1: the logo stamp's URL (/api/loyalty/stamp — the logo in colour, in a circle), or an emoji's bundled picture. */
export type StampLook = { kind: 'logo'; url: string } | { kind: 'emoji'; emoji: string; src: string }
export interface CardLook { truckName: string; colour: string; stamp: StampLook }
export interface RewardWords { type: 'free_item' | 'amount_off'; label: string; dish: string | null; amountMinor: number | null }
/** loyalty-2 stage 2: the "Add to … Wallet" links, each null when that platform isn't configured (or, for Google, not offered there). */
export interface WalletLinks { apple: string | null; google: string | null }
export interface OrderLoyalty extends CardLook { card: OrderCardView; reward: RewardWords; perVisit: true; wallet: WalletLinks }

type Truck = Record<string, unknown> & { id: string; name?: string | null; logo_storage_path?: string | null; cuisine_type?: string | null; truck_emoji?: string | null; timezone?: string | null; country?: string | null }

/** The logo stamp route's URL for a truck's logo — keyed on the logo's path so a new logo is a new URL (long-lived caching is safe). */
export const stampUrl = (truckId: string, logoPath: string) =>
  `/api/loyalty/stamp/${encodeURIComponent(truckId)}?v=${createHash('sha256').update(logoPath).digest('hex').slice(0, 12)}`

/** The truck's logo stamp (read even with an emoji chosen: the card's colour comes from the logo), or null with no usable logo. */
export async function logoStampOf(db: SupabaseClient, truck: Truck) {
  const logoUrl = truck.logo_storage_path ? await resolveTruckLogo(db, truck.id, truck.logo_storage_path) : null
  return logoUrl ? await stampForLogo(logoUrl) : null
}

/** The card's colour and stamp for a truck: stamps-colour-1 — the logo in colour when it's chosen (or automatic) and there is one,
 *  otherwise the truck's emoji (its menu emoji, then its cuisine's, then 🍕) or the star / heart / flame. */
export async function cardLook(db: SupabaseClient, truck: Truck, settings: Pick<LoyaltySettings, 'stampStyle'>): Promise<CardLook> {
  const logo = await logoStampOf(db, truck)
  const hasLogo = !!logo?.ok && !!truck.logo_storage_path
  const style = resolveStampStyle(settings.stampStyle, hasLogo, truckEmojiOf(truck))
  return {
    truckName: String(truck.name ?? ''),
    colour: readableCardColour(logo?.colour),   // loyalty-3: always ≥ 4.5:1 with white; no logo → navy #0F2440
    stamp: style.kind === 'logo' && hasLogo ? { kind: 'logo', url: stampUrl(truck.id, truck.logo_storage_path as string) }
      : { kind: 'emoji', emoji: style.kind === 'emoji' ? style.emoji : '⭐', src: pictureUrl(style.kind === 'emoji' ? style.emoji : null) },
  }
}

/** The reward's words for the card: its type, its label and (for a free dish) the dish's name. */
export async function rewardWords(db: SupabaseClient, s: LoyaltySettings): Promise<RewardWords | null> {
  if (!s.rewardType || !s.rewardLabel) return null
  let dish: string | null = null
  // loyalty-rewards-1: a dish's name only when the reward covers ONE ticked item (no category) — else the words alone ("{left} more · Reward: …")
  const oneItem = !(s.rewardCategoryIds ?? []).length && (s.rewardItemIds ?? []).length === 1 ? s.rewardItemIds[0] : (!(s.rewardItemIds ?? []).length && !(s.rewardCategoryIds ?? []).length ? s.rewardMenuItemId : null)
  if (s.rewardType === 'free_item' && oneItem) {
    const { data } = await db.from('menu_items_db').select('name').eq('id', oneItem).maybeSingle()
    dish = (data as { name?: string } | null)?.name ?? null
  }
  return { type: s.rewardType, label: s.rewardLabel, dish, amountMinor: s.rewardAmountMinor }
}

/**
 * The order confirmation's stamp card, or null. Shown ONLY when loyalty is on (the global switch — or the local override — the truck's
 * switch and its plan) and the order has an email or (loyalty-3) a phone number; never on a demo truck. Reached through the order's own link, for its own address.
 */
export async function loyaltyForOrder(db: SupabaseClient, req: { headers: { get(name: string): string | null } } | null,
  o: { orderKey: string; truckId: string; email: string | null; phone?: string | null; eventId: string | null; at: string | null }): Promise<OrderLoyalty | null> {
  if (isDemoIdentifier(o.truckId)) return null
  if (!(await loyaltySwitchOn(db, req))) return null              // ← the only read while loyalty is off
  // loyalty-3: the order's phone number counts too — read here (never added to the order page's own answer)
  let phone = o.phone ?? null
  if (phone === null || phone === undefined) {
    const { data: ph } = await db.from('orders').select('customer_phone').eq('order_key', o.orderKey).maybeSingle()
    phone = (ph as { customer_phone?: string | null } | null)?.customer_phone ?? null
  }
  if (!o.email && !phone) return null
  const store = supabaseLoyaltyStore(db)
  const settings = await store.settings(o.truckId)
  if (!settings?.enabled) return null
  const { data: truck } = await db.from('trucks').select('*').eq('id', o.truckId).maybeSingle()
  if (!truck || !truckCan(truck as never, await getPlanCatalog(), 'loyalty')) return null
  const reward = await rewardWords(db, settings)
  if (!reward) return null
  const tz = await truckTimeZone({ timezone: (truck as Truck).timezone ?? null, country: (truck as Truck).country ?? 'GB' })
  const keys = keysOf(o.truckId, o.email, phone, (truck as Truck).country ?? 'GB')
  if (!hasKey(keys)) return null
  const card = await cardForOrder(store, { truckId: o.truckId, keys, orderKey: o.orderKey, settings,
    visitKey: visitKeyOf(o.eventId, o.at ?? new Date().toISOString(), tz) })
  if (!card) return null
  // loyalty-2 stage 2: a pass is made only when one of these is tapped (app/api/wallet/apple, app/api/wallet/google)
  const offer = walletOffer((truck as Truck).country ?? null)
  const q = `o=${encodeURIComponent(o.orderKey)}&t=${encodeURIComponent(String((truck as Truck & { slug?: string }).slug ?? o.truckId))}`
  // loyalty-3: a pass is made from the order's email (Wallet passes stay email-only): no email, no Wallet buttons
  const wallet: WalletLinks = { apple: offer.apple && o.email ? `/api/wallet/apple?${q}` : null, google: offer.google && o.email ? `/api/wallet/google?${q}` : null }
  return { ...(await cardLook(db, truck as Truck, settings)), card, reward, perVisit: true, wallet }
}
