// lib/delivery/test-pay-at-truck.ts — delivery-4 (16 December 2026): PAY AT TRUCK FOR ONLINE DELIVERY, FOR TESTING ONLY.
//
// Online delivery is card only (lib/delivery/server.ts deliveryGate blocks it with 'card' when card payments are not ready).
// The test truck has no card payments, and localhost runs on LIVE Stripe keys, so card set-up is not an option there — so an
// online delivery order could never be placed end to end on localhost. This is the ONE server-side switch that lets it be
// paid at the truck instead, read by the delivery gate AND by /api/orders/submit's payment check (never by the browser).
//
// It applies only when BOTH hold:
//   (a) this server is not production: NODE_ENV !== 'production' AND VERCEL_ENV unset (every Vercel deployment sets it —
//       production, preview and development alike), and
//   (b) the truck is on the allowlist below.
// Everything else about a delivery order (area, minimum, charge, free-from, slots, the half-hour limit, emails, the
// dashboard, the kitchen screen, tickets) is exactly as built. Manage › Settings › Delivery still shows the card banner.

/** 🔴 EXACTLY the test truck, on purpose: Pizza Kitchen (test-truck) has no card payments and is the truck Dominic tests
 *  delivery on by hand. No live trading truck may ever be here — a live truck's online delivery stays card only. */
export const DELIVERY_PAY_AT_TRUCK_TEST_TRUCKS: readonly string[] = ['test-truck']

type Env = { NODE_ENV?: string; VERCEL_ENV?: string }

/** True when this server may take an ONLINE delivery order for `truckId` paid at the truck (testing only, see above). */
export function deliveryPayAtTruckForTesting(truckId: string | null | undefined, env: Env = process.env as Env): boolean {
  if (env.NODE_ENV === 'production') return false
  if (env.VERCEL_ENV) return false
  return !!truckId && DELIVERY_PAY_AT_TRUCK_TEST_TRUCKS.includes(truckId)
}
