// lib/loyalty/checkout.ts — loyalty-2 (25 December 2026, docs/loyalty-2-report.md): A REWARD AT CHECKOUT, server-side.
//
// The browser only ever says "use my reward" (and, when the reward dish has been hidden, which dish it picked) plus a random checkout
// reference. Everything else is decided here, from the customer's own card:
//   • a free item → ONE ordinary line of that dish at 0 (no options), carrying `loyalty: true` and the reward's words, so the kitchen
//     cooks it like any line (the KDS shows a "LOYALTY" badge, the ticket "(LOYALTY)") and the customer sees "{dish} (loyalty reward)"
//     at 0 (loyalty-3's wording). Never folded into a discount. If the dish has been hidden (or deleted), any visible dish up to the reward dish's
//     price then counts.
//   • money off → a fixed discount of the reward's amount (never more than the food), recorded on the order as
//     discount_code = 'LOYALTY:<reward id>:<ref>' (the edit path keeps it; nothing customer-facing shows the code).
//   • one offer per order: refused with a promo code ("Rewards can't be used with a promo code.").
// The reward is CLAIMED for this checkout reference (30 minutes) before the order is placed, then REDEEMED against the placed order
// (finaliseRedemption — the pay-at-truck path straight after the insert, the card path when the paid draft is promoted). A retry of the
// same checkout reuses its reference, so a refused submit (sold out, a changed menu) never locks the customer out of their own reward.
import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { supabaseLoyaltyStore } from './store'
import { claimReward, readyReward, redeemReward, type RedeemResult } from './service'
import type { RewardTerms } from './model'
import { loyaltySwitchOn } from './gate'
import { isDemoIdentifier } from '@/lib/demo'
import { toMinor, fromMinor } from '@/lib/order-repricing'
import { hasKey, keysOf } from './keys'

export const LOYALTY_CODE_PREFIX = 'LOYALTY:'
export const isLoyaltyCode = (code: unknown): boolean => typeof code === 'string' && code.startsWith(LOYALTY_CODE_PREFIX)
const REF = /^[A-Za-z0-9_-]{8,64}$/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** The fields only the server writes on a reward line — stripped from anything a customer sends. */
export const LOYALTY_LINE_FIELDS = ['loyalty', 'loyalty_reward_id', 'loyalty_ref', 'loyalty_label', 'loyalty_value'] as const

export interface CheckoutRewardRequest { use?: unknown; dish?: unknown; ref?: unknown }
export type FreeLine = { name: string; quantity: 1; unit_price: 0; loyalty: true; loyalty_reward_id: string; loyalty_ref: string; loyalty_label: string; loyalty_value: number; [k: string]: unknown }
export interface AppliedReward {
  rewardId: string
  ref: string
  terms: RewardTerms
  freeLine: FreeLine | null
  /** For money off: the fixed discount handed to the pricing engine, and the marker stored as discount_code. */
  discount: { code: string; type: 'fixed'; value: number } | null
  discountCode: string | null
}
export type RewardRefusal = 'loyalty_promo_clash' | 'loyalty_reward_unavailable'

type MenuRow = { id: string; name: string; price: number | string | null; is_available: boolean | null; is_active: boolean | null }
const visible = (m: MenuRow | undefined) => !!m && m.is_active !== false && m.is_available !== false

/** Decide the reward for this order, or why not. `null` reward = the customer did not ask for one. */
export async function resolveCheckoutReward(a: {
  db: SupabaseClient; req: { headers: { get(name: string): string | null } } | null; truck: { id: string; currency?: string | null; country?: string | null }
  email: string | null | undefined; phone?: string | null | undefined; discountCode: unknown; request: CheckoutRewardRequest | null | undefined; now?: Date
}): Promise<{ ok: true; reward: AppliedReward | null } | { ok: false; code: RewardRefusal }> {
  const r = a.request
  if (!r || r.use !== true) return { ok: true, reward: null }
  if (a.discountCode) return { ok: false, code: 'loyalty_promo_clash' }
  const ref = typeof r.ref === 'string' && REF.test(r.ref) ? r.ref : null
  const keys = keysOf(a.truck.id, a.email, a.phone, a.truck.country)   // loyalty-3: the card by the email, else the phone
  if (!ref || !hasKey(keys) || isDemoIdentifier(a.truck.id) || !(await loyaltySwitchOn(a.db, a.req))) return { ok: false, code: 'loyalty_reward_unavailable' }
  const store = supabaseLoyaltyStore(a.db)
  const now = a.now ?? new Date()
  const ready = await readyReward(store, a.truck.id, keys, now, ref)
  if (!ready) return { ok: false, code: 'loyalty_reward_unavailable' }
  const currency = a.truck.currency ?? 'GBP'
  let freeLine: FreeLine | null = null
  let discount: AppliedReward['discount'] = null
  if (ready.terms.type === 'free_item') {
    const { data, error } = await a.db.from('menu_items_db').select('id, name, price, is_available, is_active').eq('truck_id', a.truck.id)
    if (error) return { ok: false, code: 'loyalty_reward_unavailable' }
    const rows = (data ?? []) as MenuRow[]
    const own = rows.find(m => m.id === ready.terms.menuItemId)
    const asked = typeof r.dish === 'string' ? r.dish : null
    let dish: MenuRow | undefined
    if (visible(own)) {
      dish = own
      if (asked && asked !== own!.name) return { ok: false, code: 'loyalty_reward_unavailable' }
    } else {
      // hidden or deleted: any dish on the menu up to the reward dish's price when it was earned (else its stored price)
      const cap = ready.terms.valueMinor ?? (own ? toMinor(Number(own.price) || 0, currency) : 0)
      dish = rows.find(m => m.name === asked && visible(m) && toMinor(Number(m.price) || 0, currency) <= cap)
    }
    if (!dish) return { ok: false, code: 'loyalty_reward_unavailable' }
    freeLine = { name: dish.name, quantity: 1, unit_price: 0, loyalty: true, loyalty_reward_id: ready.rewardId, loyalty_ref: ref, loyalty_label: ready.terms.label,
      loyalty_value: Number(dish.price) || 0 }
  } else {
    if (!ready.terms.amountMinor) return { ok: false, code: 'loyalty_reward_unavailable' }
    discount = { code: 'LOYALTY', type: 'fixed', value: fromMinor(ready.terms.amountMinor, currency) }
  }
  if ((await claimReward(store, ready.rewardId, ref, now)) !== 'claimed') return { ok: false, code: 'loyalty_reward_unavailable' }
  return { ok: true, reward: { rewardId: ready.rewardId, ref, terms: ready.terms, freeLine, discount,
    discountCode: discount ? `${LOYALTY_CODE_PREFIX}${ready.rewardId}:${ref}` : null } }
}

/** The reward an order carries (its free line, or its money-off marker), or null. */
export function rewardOnOrder(items: unknown, discountCode: unknown): { rewardId: string; ref: string } | null {
  for (const it of Array.isArray(items) ? items : []) {
    const l = it as Record<string, unknown>
    if (l?.loyalty === true && typeof l.loyalty_reward_id === 'string' && UUID.test(l.loyalty_reward_id) && typeof l.loyalty_ref === 'string') {
      return { rewardId: l.loyalty_reward_id, ref: l.loyalty_ref }
    }
  }
  if (isLoyaltyCode(discountCode)) {
    const [, id, ref] = String(discountCode).split(':')
    if (id && UUID.test(id) && ref) return { rewardId: id, ref }
  }
  return null
}

/** After the order exists: redeem its reward against it (idempotent — the card promotion may run twice). Never throws. */
export async function finaliseRedemption(db: SupabaseClient, orderKey: string, items: unknown, discountCode: unknown): Promise<RedeemResult | 'none' | 'error'> {
  const on = rewardOnOrder(items, discountCode)
  if (!on) return 'none'
  try {
    const res = await redeemReward(supabaseLoyaltyStore(db), on.rewardId, orderKey, new Date(), on.ref)
    if (res !== 'redeemed' && res !== 'already_redeemed_here') console.error(`[loyalty] order ${orderKey} carries reward ${on.rewardId} but it could not be redeemed: ${res}`)
    return res
  } catch (e) {
    console.error(`[loyalty] redeeming the reward on order ${orderKey} failed:`, e instanceof Error ? e.message : e)
    return 'error'
  }
}
