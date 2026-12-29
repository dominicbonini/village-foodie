// lib/loyalty/reward-line.ts — loyalty-rewards-3 (29 December 2026, docs/loyalty-rewards-3-report.md): THE "Loyalty reward −£3.00" LINE.
//
// An order that used a MONEY-OFF loyalty reward (a money-off reward, or a free item's money-off fallback) stores
//   discount_code = 'LOYALTY:<reward id>:<ref>'  (online, + Add order: 'LOYALTY:<reward id>:dash-<key>', an offline replay: 'LOYALTY:offline:<ref>')
//   discount_amt  = what came off, in MAJOR units (never more than the food — the pricing engine caps it).
// Every surface that shows the order — the kitchen card and KDS, the printed ticket (Bluetooth and wired share one renderer), the
// customer's confirmation page and their email — asks THIS function, so they cannot disagree about when the line shows or how much.
// A free-item reward stores no code (its line carries `loyalty: true` and prints "(LOYALTY)"), so it never gets this line.
// A promo code is not a loyalty reward and gets nothing here.
// PURE AND CLIENT-SAFE: no database, no formatting — each surface formats with its own money.

export const LOYALTY_CODE_PREFIX = 'LOYALTY:'
export const isLoyaltyCode = (code: unknown): boolean => typeof code === 'string' && code.startsWith(LOYALTY_CODE_PREFIX)

/** What a money-off loyalty reward took off this order, in MAJOR units — 0 when it used none (no reward, a free item, a promo code). */
export function loyaltyMoneyOff(order: { discount_code?: unknown; discount_amt?: unknown } | null | undefined): number {
  if (!order || !isLoyaltyCode(order.discount_code)) return 0
  const n = Number(order.discount_amt)
  return Number.isFinite(n) && n > 0 ? n : 0
}
