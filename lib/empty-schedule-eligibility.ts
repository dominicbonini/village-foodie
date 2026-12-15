// lib/empty-schedule-eligibility.ts — emails-i18n-1e (15 December 2026; docs/emails-i18n-1e-report.md). PURE.
// WHICH TRUCKS MAY GET THE "No upcoming events" EMAIL (app/api/scraper/empty-schedule-email), on top of the scraper's own
// rules (a schedule page, nothing found on it, no future events, not in the last 14 days).
// Dominic (15 December 2026): "Limit it to active trucks only (on trial or a paid plan — never a cancelled, inactive or expired one)."
// Read against what the app actually stores (there is no "cancelled" state anywhere — plans and billing have none):
//   • inactive  → trucks.active or trucks.is_active is false (account deletion sets active false). Refused.
//   • a plan    → the truck's assigned plan (trucks.plan) is a trial or a customer plan: never Demo, never an internal non-trial
//                 plan (Tester), never a key the table doesn't have or an inactive plan. The trial plan is itself flagged
//                 is_internal in the live table, so "internal" means internal AND not a trial — billing's own rule
//                 (lib/billing/rules.ts billableOf).
//   • expired   → NOT a refusal (Dominic, 15 December 2026, emails-i18n-1f: "a truck on Pay as you go after its trial is active
//                 and should count. Only paused-by-billing or inactive trucks are excluded."). A plan whose end date has passed
//                 has moved to its country's trial-end plan (lib/plans.ts effectivePlan), and that truck is active.
//   • cancelled → billing 'paused' (trial over with no valid payment method, or an invoice unpaid past its pause day — the
//                 state that already stops online ordering). Refused. Dominic confirmed this meaning (15 December 2026, 1f).
// `billingStatus` is lib/billing/rules.ts billingStatusOf for the truck now, or null when billing doesn't apply (switch off,
// country not set up, not a customer, internal plan). The route fails CLOSED: if billing can't be read, no email.
import type { PlanCatalog, TruckPlanFields } from '@/lib/plans'
import { planByKey } from '@/lib/plans'
import type { BillingStatus } from '@/lib/billing/rules'

export type EmptyScheduleRefusal = 'inactive' | 'not_on_a_plan' | 'billing_paused'

export interface EmptyScheduleTruck extends TruckPlanFields {
  active?: boolean | null
  is_active?: boolean | null
}

/** null = may be sent; otherwise why not. */
export function emptyScheduleRefusal(truck: EmptyScheduleTruck, catalog: PlanCatalog, billingStatus: BillingStatus | null, now: Date = new Date()): EmptyScheduleRefusal | null {
  if (truck.active === false || truck.is_active === false) return 'inactive'
  const assigned = planByKey(catalog, truck.plan)
  if (!assigned || !assigned.active || assigned.isDemo || (assigned.isInternal && !assigned.isTrial)) return 'not_on_a_plan'
  if (billingStatus === 'paused') return 'billing_paused'
  void now   // kept in the signature (the route passes it); the plan's end date no longer refuses (1f)
  return null
}
