// lib/solution-pricing.ts — website-features-2 (26 December 2026, docs/website-features-2-report.md): THE RESOURCE PAGES' PRICING LINE,
// moved out of app/(public)/(site)/_solution/solution-page.tsx unchanged (so a fixture harness can check it), plus one rule:
//   a page gated by a plan feature (lib/solution-pages.ts SOLUTION_FEATURE — the loyalty page) prices only the offered plans that HAVE that
//   feature (plan_features via planAllowsFeature), so it never names a plan without it — GB after 20261187: "From £29 a month on Pro.".
//   The other three pages price every offered plan, exactly as before.
import { planAllowsFeature, type PlanCatalog } from '@/lib/plans'
import type { OfferPlan } from '@/lib/plan-offer'
import { SOLUTION_FEATURE, type SolutionPage } from '@/lib/solution-pages'
import { planMoneyFormatOf, offersOnlineCardPayments, type CountrySettings } from '@/lib/country-settings-types'
import { formatAmount, pctLabel } from '@/lib/money-format'

/** The translator the line needs (the solutionPages namespace's pricing.* keys). */
type PricingT = (key: 'pricing.noMonthly' | 'pricing.from' | 'pricing.cardFees', values?: Record<string, string>) => string

/** The offered plans a page's pricing line may name: those with the page's feature, or all of them for an ungated page. */
export function pricedPlans(page: SolutionPage, catalog: PlanCatalog, plans: OfferPlan[]): OfferPlan[] {
  const f = SOLUTION_FEATURE[page]
  return f ? plans.filter(p => planAllowsFeature(catalog, p.plan.key, f)) : plans
}

/** "No monthly fee on Pay as you go (0.99% on online orders). Card processing fees apply to online orders." / "From £29 a month on Pro. …"
 *  — the free plan if one of the priced plans is free, else the cheapest; null when there is none. */
export function solutionPricingLine(page: SolutionPage, s: CountrySettings, catalog: PlanCatalog, plans: OfferPlan[], t: PricingT): string | null {
  const priced = pricedPlans(page, catalog, plans)
  const free = priced.find(p => p.monthlyMinor === 0 && p.shape !== 'noFee')
  const cheapest = [...priced].sort((a, b) => a.monthlyMinor - b.monthlyMinor)[0]
  const first = free ? t('pricing.noMonthly', { plan: free.plan.name, fee: pctLabel(free.feeBps / 100, { locale: s.locale }) })
    : cheapest ? t('pricing.from', { plan: cheapest.plan.name, price: formatAmount(cheapest.monthlyMinor, planMoneyFormatOf(s)) })
    : null
  if (!first) return null
  return offersOnlineCardPayments(s) ? `${first} ${t('pricing.cardFees')}` : first
}
