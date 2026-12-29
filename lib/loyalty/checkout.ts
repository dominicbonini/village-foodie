// lib/loyalty/checkout.ts — loyalty-2 (25 December 2026, docs/loyalty-2-report.md): A REWARD AT CHECKOUT, server-side.
//
// The browser only ever says "use my reward" plus a random checkout
// reference. Everything else is decided here, from the customer's own card:
//   • a free item → loyalty-rewards-1 (29 December 2026, docs/loyalty-rewards-1-report.md): ONE unit of the best basket line the
//     reward covers (its categories/items, at event prices with the chosen size — lib/loyalty/free-item.ts pickFreeItem: the biggest
//     saving, capped; a tie goes to the dearer item) is split off as its own line, priced like any line, then marked `loyalty: true`
//     with the reward's words and loyalty_value = the saving. Its extras and toppings stay charged (the line keeps them at their
//     price), so a capped or fully free unit is never folded into a discount. The kitchen sees the "LOYALTY" badge / "(LOYALTY)" as
//     before. When the reward covers exactly ONE dish and the basket has none, Use adds it. When nothing it covers is left on the menu,
//     the reward becomes money off up to the highest price it covered when earned (and its cap) — it never stops working.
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
import { toMinor, fromMinor, type PriceBook } from '@/lib/order-repricing'
import type { OrderCalculation } from '@/lib/order-calculations'
import { isChoiceGroup, lineItemMinor, pickFreeItem, type FreePick, type PickLine } from './free-item'
import { offerFor, readMenuDishes, type RewardOffer } from './offer'
import { hasKey, keysOf } from './keys'

export const LOYALTY_CODE_PREFIX = 'LOYALTY:'
export const isLoyaltyCode = (code: unknown): boolean => typeof code === 'string' && code.startsWith(LOYALTY_CODE_PREFIX)
const REF = /^[A-Za-z0-9_-]{8,64}$/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** The fields only the server writes on a reward line — stripped from anything a customer sends. */
export const LOYALTY_LINE_FIELDS = ['loyalty', 'loyalty_reward_id', 'loyalty_ref', 'loyalty_label', 'loyalty_value'] as const

export interface CheckoutRewardRequest { use?: unknown; dish?: unknown; ref?: unknown }
/** loyalty-rewards-1: a free item's plan for this order — the dishes it covers on the menu now (by name, as order lines carry them), its
 *  cap, and the ONE dish it covers when it covers exactly one (Use adds it when the basket has none). */
export interface FreeItemPlan { covered: Set<string>; capMinor: number | null; single: string | null }
export type FreeLine = { name: string; quantity: 1; unit_price: number; loyalty: true; loyalty_reward_id: string; loyalty_ref: string; loyalty_label: string; loyalty_value: number; [k: string]: unknown }
export interface AppliedReward {
  rewardId: string
  ref: string
  terms: RewardTerms
  /** A free item: which line is free is decided from the basket once it is priced (splitFreeUnit → finishFreeLine). */
  freeItem: FreeItemPlan | null
  /** For money off: the fixed discount handed to the pricing engine, and the marker stored as discount_code. */
  discount: { code: string; type: 'fixed'; value: number } | null
  discountCode: string | null
}
export type RewardRefusal = 'loyalty_promo_clash' | 'loyalty_reward_unavailable'

/** Decide the reward for this order, or why not. `null` reward = the customer did not ask for one. */
export async function resolveCheckoutReward(a: {
  db: SupabaseClient; req: { headers: { get(name: string): string | null } } | null; truck: { id: string; currency?: string | null; country?: string | null }
  email: string | null | undefined; phone?: string | null | undefined; discountCode: unknown; request: CheckoutRewardRequest | null | undefined; now?: Date
  /** + Add order: money-off rewards aren't used there (loyalty-3) — a free item turned money off is refused too. */
  freeItemOnly?: boolean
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
  let freeItem: FreeItemPlan | null = null
  let discount: AppliedReward['discount'] = null
  let offer: RewardOffer | null
  try { offer = offerFor(ready.terms, ready.terms.type === 'free_item' ? await readMenuDishes(a.db, a.truck.id, currency) : []) }
  catch { return { ok: false, code: 'loyalty_reward_unavailable' } }
  if (!offer) return { ok: false, code: 'loyalty_reward_unavailable' }
  if (offer.type === 'free_item') {
    freeItem = { covered: new Set(offer.covered), capMinor: offer.capMinor, single: offer.single }
  } else {
    // money off — the reward's own amount, or a free item with nothing it covers left on the menu (up to the highest price it copied)
    if (!offer.amountMinor || (a.freeItemOnly && offer.fallback)) return { ok: false, code: 'loyalty_reward_unavailable' }
    discount = { code: 'LOYALTY', type: 'fixed', value: fromMinor(offer.amountMinor, currency) }
  }
  if ((await claimReward(store, ready.rewardId, ref, now)) !== 'claimed') return { ok: false, code: 'loyalty_reward_unavailable' }
  return { ok: true, reward: { rewardId: ready.rewardId, ref, terms: ready.terms, freeItem, discount,
    discountCode: discount ? `${LOYALTY_CODE_PREFIX}${ready.rewardId}:${ref}` : null } }
}

/** A free item covering ONE dish with none of it in the basket: the basket with that dish added (no options) — "Use adds it". Any other
 *  case: the basket as it is. */
export function withSingleDish<T extends { name?: unknown }>(items: T[] | null | undefined, plan: FreeItemPlan | null): T[] {
  const list = Array.isArray(items) ? items : []
  if (!plan?.single || list.some(it => typeof it?.name === 'string' && plan.covered.has(it.name))) return list
  return [...list, { name: plan.single, quantity: 1, modifiers: [] } as unknown as T]
}

/** Each dish's options that are part of the item (its required pick-one groups — Size, Base…): dish name → option names. */
export async function choiceNamesByDish(db: SupabaseClient, truckId: string): Promise<Map<string, Set<string>>> {
  const [{ data: groups, error: gErr }, { data: links, error: lErr }, { data: opts, error: oErr }] = await Promise.all([
    db.from('modifier_groups').select('id, is_required, min_choices, max_choices').eq('truck_id', truckId),
    db.from('item_modifier_groups').select('group_id, excluded_option_ids, menu_items_db!inner(name, truck_id)').eq('menu_items_db.truck_id', truckId),
    db.from('modifier_options').select('id, name, group_id, modifier_groups!inner(truck_id)').eq('modifier_groups.truck_id', truckId),
  ])
  if (gErr || lErr || oErr) throw new Error(`[loyalty] modifier groups: ${(gErr ?? lErr ?? oErr)!.message}`)
  const choice = new Set(((groups ?? []) as { id: string; is_required: boolean | null; min_choices: number | null; max_choices: number | null }[]).filter(g => isChoiceGroup(g)).map(g => g.id))
  const byGroup = new Map<string, { id: string; name: string }[]>()
  for (const o of (opts ?? []) as { id: string; name: string; group_id: string }[]) if (choice.has(o.group_id)) byGroup.set(o.group_id, [...(byGroup.get(o.group_id) ?? []), o])
  const out = new Map<string, Set<string>>()
  for (const l of (links ?? []) as unknown as { group_id: string; excluded_option_ids: string[] | null; menu_items_db: { name: string } | null }[]) {
    const name = l.menu_items_db?.name
    const list = byGroup.get(l.group_id)
    if (!name || !list) continue
    const ex = new Set(l.excluded_option_ids ?? [])
    const set = out.get(name) ?? new Set<string>()
    for (const o of list) if (!ex.has(o.id)) set.add(o.name)
    out.set(name, set)
  }
  return out
}

/** BEFORE PRICING: which basket line gives the free unit (lib/loyalty/free-item.ts pickFreeItem, valued from the server's own price
 *  book — the event's prices — never from the browser), and the basket with that ONE unit split off as its own line, LAST. Null when
 *  nothing covered is in the basket. `excluded(i)` = a line that can't be free (an operator's hand-priced line). */
export function splitFreeUnit<T extends { name?: unknown; quantity?: unknown; modifiers?: unknown }>(items: T[], plan: FreeItemPlan,
  book: Pick<PriceBook, 'itemPrice' | 'optionPrice'>, choice: Map<string, Set<string>>, currency: string, excluded?: (index: number) => boolean):
  { items: T[]; pick: FreePick } | null {
  const lines: PickLine[] = items.map((it, i) => {
    const name = String(it?.name ?? '')
    const dish = book.itemPrice[name]
    const mods = (Array.isArray(it?.modifiers) ? it.modifiers : []) as { name?: unknown }[]
    return { key: String(i), name, quantity: Math.floor(Number(it?.quantity) || 0), excluded: dish === undefined || !!excluded?.(i),
      itemMinor: dish === undefined ? 0 : lineItemMinor(toMinor(dish, currency), mods.map(m => ({ name: m?.name, priceMinor: toMinor(book.optionPrice[name]?.[String(m?.name ?? '')] ?? 0, currency) })), choice.get(name) ?? new Set()) }
  })
  const pick = pickFreeItem(lines, plan.covered, plan.capMinor)
  if (!pick) return null
  const i = Number(pick.key)
  const line = items[i]
  const q = Math.floor(Number(line.quantity) || 0)
  const rest = q > 1 ? items.map((it, j) => (j === i ? { ...it, quantity: q - 1 } : it)) : items.filter((_, j) => j !== i)
  return { items: [...rest, { ...line, quantity: 1 }], pick }
}

/** AFTER PRICING: the last line (the free unit) at its price less the saving — extras stay charged — marked as the reward's line, and
 *  the totals brought down by the saving. Never a discount: the free item is its own line (loyalty-2's rule), so Reports › Sales and the
 *  accounting summary count it exactly as before (loyalty_value = the value given free). */
export function finishFreeLine<R extends { items: { unit_price: number; [k: string]: unknown }[]; calculation: OrderCalculation }>(priced: R, pick: FreePick,
  reward: Pick<AppliedReward, 'rewardId' | 'ref' | 'terms'>, currency: string): R {
  const last = priced.items[priced.items.length - 1]
  if (!last) return priced
  const fullMinor = toMinor(Number(last.unit_price) || 0, currency)
  const saving = Math.min(pick.savingMinor, fullMinor)
  const line: FreeLine = { ...last, name: String(last.name), quantity: 1, unit_price: fromMinor(fullMinor - saving, currency), loyalty: true,
    loyalty_reward_id: reward.rewardId, loyalty_ref: reward.ref, loyalty_label: reward.terms.label, loyalty_value: fromMinor(saving, currency) }
  const c = priced.calculation
  const sub = (v: number) => fromMinor(toMinor(v, currency) - saving, currency)
  const subtotal = sub(c.subtotal)
  return { ...priced, items: [...priced.items.slice(0, -1), line],
    calculation: { ...c, itemsTotal: sub(c.itemsTotal), subtotal, total: Math.max(0, fromMinor(toMinor(subtotal, currency) - toMinor(c.discountAmt, currency), currency)) } }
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
