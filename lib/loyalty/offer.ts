// lib/loyalty/offer.ts — loyalty-rewards-1 (29 December 2026, docs/loyalty-rewards-1-report.md): WHAT A READY REWARD OFFERS NOW, against
// today's menu — the checkout's lookup (app/api/orders/loyalty-reward), + Add order's lookup (lib/loyalty/panel.ts addOrderLookup) and the
// server's decision at submit (lib/loyalty/checkout.ts) all read it from here.
//   • a free item → the dishes it covers on the menu now (names, menu order), its cap, and the one dish when it covers exactly one;
//   • a free item with NOTHING it covers left on the menu → money off instead, up to the highest price copied when it was earned (and
//     never above the cap): an earned reward never stops working;
//   • money off → its amount.
import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import type { RewardTerms } from './model'
import { coveredDishes, fallbackOffMinor, scopeOfTerms, type ScopeDish } from './free-item'
import { toMinor } from '@/lib/order-repricing'

export interface RewardOffer {
  type: 'free_item' | 'amount_off'
  label: string
  /** A free item: the names of the dishes it covers on the menu now. */
  covered: string[]
  /** A free item covering exactly one dish: that dish ("Use" adds it when the basket has none). */
  single: string | null
  capMinor: number | null
  /** Money off: the amount (a money-off reward, or a free item turned money off). */
  amountMinor: number | null
  /** True when a free item gives money off because nothing it covers is left on the menu. */
  fallback: boolean
}

/** The truck's dishes as the scope sees them (active ones; `visible` = not hidden). Prices are the MENU's: the checkout values lines at the
 *  event's prices itself (the price book), this list only says which dishes are covered and what is left. */
export async function readMenuDishes(db: SupabaseClient, truckId: string, currency: string): Promise<ScopeDish[]> {
  const { data, error } = await db.from('menu_items_db').select('id, name, price, category_id, is_available').eq('truck_id', truckId).eq('is_active', true)
  if (error) throw new Error(`[loyalty] menu: ${error.message}`)
  return ((data ?? []) as { id: string; name: string; price: number | string | null; category_id: string | null; is_available: boolean | null }[])
    .map(r => ({ id: String(r.id), name: String(r.name ?? ''), categoryId: r.category_id ?? null, priceMinor: toMinor(Number(r.price) || 0, currency), visible: r.is_available !== false }))
}

/** The offer of a reward's terms against the dishes on the menu now; null = nothing usable (a money-off amount of nothing). */
export function offerFor(terms: RewardTerms, dishes: ScopeDish[]): RewardOffer | null {
  if (terms.type === 'amount_off') {
    return terms.amountMinor ? { type: 'amount_off', label: terms.label, covered: [], single: null, capMinor: null, amountMinor: terms.amountMinor, fallback: false } : null
  }
  const scope = scopeOfTerms(terms)
  const covered = coveredDishes(dishes, scope)
  if (covered.length) {
    const names = [...new Set(covered.map(d => d.name))]
    return { type: 'free_item', label: terms.label, covered: names, single: names.length === 1 ? names[0] : null, capMinor: scope.capMinor, amountMinor: null, fallback: false }
  }
  // nothing it covers is on the menu now — money off, up to the highest price copied (a loyalty-1 reward with no copied price: the hidden
  // dishes' own prices, the best that is known)
  const known = terms.valueMinor ?? coveredDishes(dishes, scope, true).reduce((m, d) => Math.max(m, d.priceMinor), 0)
  const off = fallbackOffMinor(known, scope.capMinor)
  return off > 0 ? { type: 'amount_off', label: terms.label, covered: [], single: null, capMinor: scope.capMinor, amountMinor: off, fallback: true } : null
}
