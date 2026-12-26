// lib/plan-offer.ts — 🔴 WHAT THE PUBLIC PRICING SURFACES SAY, COMPUTED FROM THE PLAN DATA (Stage B of the new pricing,
// docs/pricing-pages-report.md).
//
// The landing pricing section, /features, Manage › Billing's table, the /compare calculator and the plans PDF all read
// THIS module, which reads only public.plans / plan_prices / plan_features (lib/plans.ts) and the country's money
// format. It returns DATA — amounts as minor units, shapes, flags, feature keys — never sentences: every word is a
// message, chosen by the component that renders it.
// ⛔ NO PLAN KEY, NAME, PRICE, ALLOWANCE, FEE OR THRESHOLD IS WRITTEN HERE. Which fee sentence a card gets is chosen by
// the SHAPE of its price row (included 0 / > 0 / NULL), never by its key; the "cheapest plan" thresholds are solved
// from the prices.
// PURE AND CLIENT-SAFE.
import { FEATURES, type Feature } from '@/lib/features'
import {
  publicPlans, planPriceFor, planAllowsFeature, expiryFallbackFor, signupDefaultPlan, activePlans,
  type PlanCatalog, type PlanRow, type PlanPrice,
} from '@/lib/plans'
import { FEATURE_TABLE, FEATURE_GROUPS, BASE_CARD_BULLETS, ADDED_FEATURE_BULLETS, type FeatureGroup, type FeatureTableRow } from '@/lib/feature-table'
import { minorDigits } from '@/lib/money-format'

/**
 * The shape of a plan's price row, which decides its fee sentence:
 *   • 'feeOnly'  — nothing included (0) and a fee: "0.99%* on online card orders only…"
 *   • 'included' — an amount included each month, then a fee: "First £4,000 … included each month, then 0.99%*…"
 *   • 'noFee'    — unlimited (NULL) or no fee at all: "No HatchGrab fees on online orders…"
 */
export type FeeShape = 'feeOnly' | 'included' | 'noFee'

export interface OfferPlan {
  plan: PlanRow
  price: PlanPrice
  monthlyMinor: number
  /** Online orders included each month; null = unlimited. */
  includedMinor: number | null
  feeBps: number
  shape: FeeShape
  highlighted: boolean
}

export function feeShape(p: Pick<PlanPrice, 'includedOnlineMinor' | 'feeBps'>): FeeShape {
  if (p.includedOnlineMinor === null || p.feeBps <= 0) return 'noFee'
  return p.includedOnlineMinor > 0 ? 'included' : 'feeOnly'
}

/** The public plans a country's pages show, in sort_order — each with its price row there (a plan unpriced in the country is left out;
 *  world-countries-1: so is a plan whose row there is switched off, `offered = false` — Unlimited-only countries). */
export function offerPlans(catalog: PlanCatalog, countryCode: string | null | undefined): OfferPlan[] {
  const out: OfferPlan[] = []
  for (const plan of publicPlans(catalog)) {
    const price = planPriceFor(catalog, plan.key, countryCode)
    if (!price || price.offered === false) continue
    out.push({ plan, price, monthlyMinor: price.monthlyMinor, includedMinor: price.includedOnlineMinor, feeBps: price.feeBps, shape: feeShape(price), highlighted: plan.isHighlighted })
  }
  return out
}

/** The trial the pages advertise: the signup-default plan's length when it is a trial, else the first active trial plan's. */
export function offerTrialMonths(catalog: PlanCatalog): number | null {
  const d = (() => { try { return signupDefaultPlan(catalog) } catch { return null } })()
  if (d && d.isTrial && d.trialMonths) return d.trialMonths
  return activePlans(catalog).find(p => p.isTrial && p.trialMonths)?.trialMonths ?? null
}

/** trial-column-1: the trial PLAN the pages advertise, by the same rule as offerTrialMonths — the signup-default plan when it is an
 *  active trial (what every new truck starts on, in every country: lib/provision-truck.ts), else the first active trial plan; null
 *  when the catalogue has none. */
export function offerTrialPlan(catalog: PlanCatalog): PlanRow | null {
  const d = (() => { try { return signupDefaultPlan(catalog) } catch { return null } })()
  if (d && d.isTrial && d.active) return d
  return activePlans(catalog).find(p => p.isTrial) ?? null
}

/** The plan a truck moves to when its plan ends, and whether it has no monthly fee in the country.
 *  world-countries-1: the COUNTRY'S trial-end plan (lib/plans.ts expiryFallbackFor) — Unlimited where it is the only plan. */
export function offerFallback(catalog: PlanCatalog, countryCode: string | null | undefined): { plan: PlanRow; free: boolean } {
  const plan = expiryFallbackFor(catalog, countryCode)
  const price = planPriceFor(catalog, plan.key, countryCode)
  return { plan, free: !price || price.monthlyMinor === 0 }
}

// ── the cards ────────────────────────────────────────────────────────────────────────────────────────────────────────

export interface CardFeatureBullet { feature: Feature; comingSoon: boolean; sub: { feature: Feature; comingSoon: boolean }[] }

/** website-features-1 (26 December 2026): what the surface may show about accounting. `connection` — the Xero / QuickBooks connection is
 *  switched on (lib/accounting/connection-shown.ts, accounting-1's environment check); absent or false, its bullet and row are left out.
 *  `sage` — Sage's files are offered in the country (lib/accounting/offer.ts SAGE_COUNTRIES): the accounting-files row names Sage. */
export interface AccountingShown { connection?: boolean; sage?: boolean }
/** The ADDED_FEATURE_BULLETS entries a card may list: not `hidden`, and a `connection` one only while the connection is on. */
const bulletsShown = (o: AccountingShown = {}) => ADDED_FEATURE_BULLETS.filter(b => !b.hidden && (!b.connection || o.connection === true))
/** Every feature the bullets list (shown or not) — an added feature not among them still shows under its generic name. */
const LISTED: readonly Feature[] = ADDED_FEATURE_BULLETS.map(b => b.feature)

/** The first card's base bullets (lib/feature-table.ts BASE_CARD_BULLETS) the first plan actually has. */
export function baseBullets(catalog: PlanCatalog, first: OfferPlan): string[] {
  return BASE_CARD_BULLETS.filter(b => !b.feature || planAllowsFeature(catalog, first.plan.key, b.feature)).map(b => b.key)
}

/**
 * The features a card ADDS over the card before it: on for this plan, off for the previous one (plan_features).
 * Ordered as ADDED_FEATURE_BULLETS lists them, then any other added feature in FEATURES order; a feature marked `under`
 * another is shown beneath it when both are added (else on its own).
 */
export function addedFeatureBullets(catalog: PlanCatalog, plan: OfferPlan, previous: OfferPlan, shown?: readonly Pick<TableColumn, 'plan' | 'trial'>[], opts: AccountingShown = {}): CardFeatureBullet[] {
  const added = FEATURES.filter(f => planAllowsFeature(catalog, plan.plan.key, f) && !planAllowsFeature(catalog, previous.plan.key, f))
  const listed = LISTED
  // plan-features-1: the standing order (byAvailability) against the plans the cards show (default: this card and the one before).
  const ordered = byAvailability([...bulletsShown(opts).filter(b => added.includes(b.feature)), ...added.filter(f => !listed.includes(f)).map(feature => ({ feature, under: undefined, comingSoon: false }))],
    b => b, catalog, shown ?? [previous, plan])
  const out: CardFeatureBullet[] = []
  for (const b of ordered) {
    if (b.under && added.includes(b.under)) continue   // shown beneath its parent below
    out.push({
      feature: b.feature, comingSoon: !!b.comingSoon,
      sub: ordered.filter(x => x.under === b.feature).map(x => ({ feature: x.feature, comingSoon: !!x.comingSoon })),
    })
  }
  return out
}

/**
 * world-countries-1 (31 October 2026): A COUNTRY WITH ONE PLAN (Unlimited only, where HatchGrab may not take a platform fee).
 * Its single card is the first card — "Everything to run a service" and the base bullets — and, since there is no card before
 * it to say "Everything in …, plus", it also lists what makes it more than the base: the features it has that SOME other active
 * public plan switches off (the catalogue's own split, never a list here), in the cards' order. Empty for a plan that adds none.
 */
export function singlePlanExtras(catalog: PlanCatalog, plan: OfferPlan, opts: AccountingShown = {}): CardFeatureBullet[] {
  const others = publicPlans(catalog).filter(p => p.key !== plan.plan.key)
  // plan-features-1 (15 December 2026): a feature the card's base bullets already show (BASE_CARD_BULLETS — e.g. kitchen ticket
  // printing, once Pay as you go lost it) is not listed a second time as an extra.
  const inBase = new Set(BASE_CARD_BULLETS.map(b => b.feature).filter((f): f is Feature => !!f))
  const added = FEATURES.filter(f => planAllowsFeature(catalog, plan.plan.key, f) && others.some(o => !planAllowsFeature(catalog, o.key, f)) && !inBase.has(f))
  const listed = LISTED
  // plan-features-1: the standing order; one plan is shown, so only "coming soon last" can move anything.
  const ordered = byAvailability([...bulletsShown(opts).filter(b => added.includes(b.feature)), ...added.filter(f => !listed.includes(f)).map(feature => ({ feature, under: undefined, comingSoon: false }))],
    b => b, catalog, [plan])
  return ordered.filter(b => !(b.under && added.includes(b.under))).map(b => ({
    feature: b.feature, comingSoon: !!b.comingSoon,
    sub: ordered.filter(x => x.under === b.feature).map(x => ({ feature: x.feature, comingSoon: !!x.comingSoon })),
  }))
}

/**
 * The money bullets a card adds over the card before it, by the SHAPE of its price (never its key):
 *   • 'noFee'    → `unlimitedOrders` and `samePrice`;
 *   • 'included' / 'feeOnly' → none — the fee sentence under the price already states the included amount and the fee
 *     (the "{included} of online orders a month with no HatchGrab fee" bullet was taken off on Dominic's request,
 *     20 October 2026, as a repeat of that line).
 */
export function moneyBullets(plan: OfferPlan): ('unlimitedOrders' | 'samePrice')[] {
  if (plan.shape === 'noFee') return ['unlimitedOrders', 'samePrice']
  return []
}

// ── which plan is cheapest ───────────────────────────────────────────────────────────────────────────────────────────

/** A plan's monthly cost, in minor units, at `salesMinor` of online card orders a month. */
export function monthlyCostMinor(p: Pick<OfferPlan, 'monthlyMinor' | 'includedMinor' | 'feeBps'>, salesMinor: number): number {
  if (p.includedMinor === null) return p.monthlyMinor
  return p.monthlyMinor + (p.feeBps / 10000) * Math.max(0, salesMinor - p.includedMinor)
}

/** The cheapest plan at a volume — ties go to the earlier plan in sort_order. */
export function cheapestAt(plans: OfferPlan[], salesMinor: number): OfferPlan | null {
  let best: OfferPlan | null = null
  let bestCost = Infinity
  for (const p of plans) {
    const c = monthlyCostMinor(p, salesMinor)
    if (c < bestCost - 1e-9) { best = p; bestCost = c }
  }
  return best
}

export interface CheapestBand { plan: OfferPlan; fromMinor: number | null; toMinor: number | null }

/**
 * 🔴 "WHICH PLAN IS CHEAPEST FOR ME?" — SOLVED, NEVER TYPED. As monthly online sales rise from nothing, where does the
 * cheapest plan change? Each crossover is found exactly (the costs are piecewise-linear: scanned in whole units of the
 * currency, then bisected to the minor unit) and ROUNDED TO THE NEAREST 100 in the country's currency (GB today:
 * under 2,900 → the first plan; 2,900–8,000 → the second; over 8,000 → the third). A plan that is never cheapest is left
 * out; a band that rounding empties is dropped.
 */
export function cheapestBands(plans: OfferPlan[], currency: string, rounding: 'hundred' | 'easy' = 'hundred'): CheapestBand[] {
  if (!plans.length) return []
  const unit = 10 ** minorDigits(currency)            // minor units in one whole unit
  const round = 100 * unit                            // round to the nearest 100 in the currency
  // seo-wording-2 (22 December 2026): 'easy' — the product information page's "about" figures: two significant figures, never finer
  // than 100 (GB: 2,929 → 2,900 and 8,040 → 8,000; JPY 474,747 → 470,000), so every currency reads as an easy number.
  const roundAt = (minor: number): number => {
    if (rounding !== 'easy') return Math.round(minor / round) * round
    const major = minor / unit
    const step = Math.max(100, 10 ** (Math.floor(Math.log10(Math.max(major, 1))) - 1))
    return Math.round(major / step) * step * unit
  }
  const finiteFees = plans.filter(p => p.includedMinor !== null && p.feeBps > 0)
  const maxMonthly = Math.max(...plans.map(p => p.monthlyMinor))
  const maxIncluded = Math.max(0, ...plans.map(p => p.includedMinor ?? 0))
  const minFee = finiteFees.length ? Math.min(...finiteFees.map(p => p.feeBps)) : 1
  // Beyond this volume every fee-charging plan has passed every flat price, so nothing changes any more.
  const limit = maxIncluded + Math.ceil((maxMonthly + unit) * 10000 / minFee) + unit
  const changes: { at: number; to: OfferPlan }[] = []
  let current = cheapestAt(plans, 0)
  for (let s = unit; s <= limit + unit; s += unit) {
    const here = cheapestAt(plans, s)
    if (here && here !== current) {
      let lo = s - unit, hi = s                       // cheapestAt(lo) = current, cheapestAt(hi) = here
      while (hi - lo > 1) { const mid = Math.floor((lo + hi) / 2); if (cheapestAt(plans, mid) === current) lo = mid; else hi = mid }
      changes.push({ at: hi, to: here })
      current = here
    }
  }
  const first = cheapestAt(plans, 0)!
  const bands: CheapestBand[] = []
  let from: number | null = null
  let who = first
  for (const c of changes) {
    const at = roundAt(c.at)
    if (from === null || at > from) bands.push({ plan: who, fromMinor: from, toMinor: at })
    from = at; who = c.to
  }
  bands.push({ plan: who, fromMinor: from, toMinor: null })
  return bands
}

// ── the table ────────────────────────────────────────────────────────────────────────────────────────────────────────

export type TableCell = 'on' | 'off' | 'soon'

/**
 * trial-column-1 (16 November 2026): ONE COLUMN OF THE PLAN TABLE — the free trial, or a public plan offered in the country.
 * The money fields are what the column's "WHAT YOU PAY" rows read; `trial` is set only on the trial's column.
 */
export interface TableColumn extends Pick<OfferPlan, 'plan' | 'monthlyMinor' | 'includedMinor' | 'feeBps' | 'shape'> {
  /** The trial's column: its length in months (null = the plan row names none). Absent on a plan's column. */
  trial?: { months: number | null }
}

/**
 * 🔴 THE TABLE'S COLUMNS: the FREE TRIAL FIRST (every new truck starts on it), then the public plans offered in the country
 * (offerPlans, sort_order). /features, Manage › Billing and every other render of components/pricing/PlanTable.tsx read this.
 *   • The trial is public.plans' trial row (offerTrialPlan). Its FEATURE cells are its own plan_features switches through
 *     tableCell — exactly as every plan's — so a feature switched off for the trial shows "—" there.
 *   • Its MONEY cells are the billing rule, not a price row (the trial has none in any country): while a truck is trialling it
 *     pays no plan fee and no order is billed (lib/billing/rules.ts planLevelAt — `monthlyMinor: 0`, `price: null`; the order
 *     pricer returns null "not billable" for a trialling level). So: nothing a month, every online order free of a HatchGrab fee
 *     (the 'noFee' shape — "Unlimited", 0%), walk-up orders by its switch. scripts/trial-column-1.cjs holds the two together.
 *   • No trial plan, or a country with no plan offered → no trial column (the table is exactly the plans').
 */
export function tableColumns(catalog: PlanCatalog, countryCode: string | null | undefined): TableColumn[] {
  const plans: TableColumn[] = offerPlans(catalog, countryCode)
  const trial = offerTrialPlan(catalog)
  if (!trial || plans.length === 0) return plans
  return [{ plan: trial, monthlyMinor: 0, includedMinor: null, feeBps: 0, shape: 'noFee', trial: { months: trial.trialMonths } }, ...plans]
}

/** A feature row's cell for a plan: "—" when the plan switches its feature off, "Coming soon" for an unbuilt product, else ✓. */
export function tableCell(catalog: PlanCatalog, row: FeatureTableRow, plan: Pick<OfferPlan, 'plan'>): TableCell {
  if (row.feature && !planAllowsFeature(catalog, plan.plan.key, row.feature)) return 'off'
  return row.comingSoon ? 'soon' : 'on'
}

/** plans-everywhere-1 (19 November 2026): rows that describe ONLINE CARD PAYMENTS — left out where trucks can't take them
 *  (lib/country-settings-types.ts offersOnlineCardPayments false: billed_at_truck, or no country_billing row). */
// plans-everywhere-2: + 'tap_to_pay' ("Take payment on your phone", Stripe in person) — no Stripe for trucks where they can't take cards.
export const CARD_ONLY_ROWS: readonly string[] = ['online_payments', 'tap_to_pay']

/** delivery-1 (15 December 2026): rows shown only where the country offers delivery (delivery-3: CountrySettings.deliveryOffered —
 *  delivery_available AND the lookup ready, the deliveryGate check). */
export const DELIVERY_ROWS: readonly string[] = ['delivery']

/** website-features-1 (26 December 2026): the accounting rows by what the surface may show — the connection row only while it is switched on;
 *  the files row named with Sage where Sage's files are offered, the "Xero and QuickBooks" one elsewhere. */
export const CONNECTION_ROWS: readonly string[] = ['accounting_connection']
export const SAGE_ROW = 'accounting_files_sage', NO_SAGE_ROW = 'accounting_files'
const accountingRowShown = (id: string, o: AccountingShown) =>
  CONNECTION_ROWS.includes(id) ? o.connection === true : id === SAGE_ROW ? o.sage === true : id === NO_SAGE_ROW ? o.sage !== true : true

/** The table's feature rows, by group, in the STANDING ORDER (plan-features-1: `byAvailability` against the plans the table shows).
 *  `cards: false` (a country without online card payments) leaves out the card-only rows; absent or true, every row.
 *  delivery-1: the delivery rows only with `delivery: true` (the country's deliveryOffered) — absent, they are left out. */
export function tableGroups(opts: { cards?: boolean; delivery?: boolean; catalog: PlanCatalog; plans: readonly Pick<TableColumn, 'plan' | 'trial'>[] } & AccountingShown): { group: FeatureGroup; rows: FeatureTableRow[] }[] {
  return FEATURE_GROUPS.map(group => ({
    group,
    rows: byAvailability(FEATURE_TABLE.filter(r => r.group === group && (opts.cards !== false || !CARD_ONLY_ROWS.includes(r.id)) && (opts.delivery === true || !DELIVERY_ROWS.includes(r.id))
      && accountingRowShown(r.id, opts)), r => r, opts.catalog, opts.plans),
  }))
}

// ── 🔴 THE STANDING ORDER OF EVERY PLAN FEATURE LIST (plan-features-1, Dominic, 15 December 2026) ─────────────────────────
// Within each section a list of plan features is ordered BY AVAILABILITY, worked out from the plan data at render time —
// never a hand-kept order:
//   (1) on every plan · (2) Pro and Unlimited only · (3) Unlimited only · (4) "Coming soon" last;
// within a tier the list's own order is kept (a stable sort). Generically: a row's tier is HOW MANY of the plans shown LACK its
// feature (0 = on every plan; the plans are cumulative, so 1 = all but the first, 2 = only the last…), and a coming-soon row
// goes after every tier. The free trial's column is not counted (it has every feature, so it would decide nothing).
// Used by tableGroups (the plan table on desktop and its phone rows, /features, Manage › Billing, the new look's compact table,
// the plans PDF), the cards' feature bullets (addedFeatureBullets, singlePlanExtras), the /features lede (upgradeSummary) and
// the enquiry answer pack. scripts/plan-features-1.cjs fails if any of them breaks the rule.

/** A list item's availability: its feature (or features, all needed — the comparison pages' "plan:a+b"; none = on every plan),
 *  whether it is on NO plan (a comparison row HatchGrab answers "No"), and whether it is a product not built yet. */
export interface AvailabilityItem { feature?: Feature; features?: readonly Feature[]; none?: boolean; comingSoon?: boolean }

/** The tier of one item against the plans shown: 0 = on every plan, n = lacking on n of them (on none = all of them); coming
 *  soon = after everything. */
export function availabilityTier(item: AvailabilityItem, catalog: PlanCatalog, plans: readonly Pick<TableColumn, 'plan' | 'trial'>[]): number {
  const shown = plans.filter(p => !p.trial)
  if (item.comingSoon) return shown.length + 1
  if (item.none) return shown.length
  const fs = [...(item.features ?? []), ...(item.feature ? [item.feature] : [])]
  return fs.length ? shown.filter(p => fs.some(f => !planAllowsFeature(catalog, p.plan.key, f))).length : 0
}

/** 🔴 THE ONE ORDERING HELPER: `items` sorted by availability tier, each tier keeping the list's own order (stable). */
export function byAvailability<T>(items: readonly T[], of: (x: T) => AvailabilityItem, catalog: PlanCatalog, plans: readonly Pick<TableColumn, 'plan' | 'trial'>[]): T[] {
  return items.map((x, i) => ({ x, i, tier: availabilityTier(of(x), catalog, plans) }))
    .sort((a, b) => a.tier - b.tier || a.i - b.i)
    .map(e => e.x)
}

/** "WHAT YOU PAY": walk-up orders are "Free" while the plan has them (else "—"). */
export const walkUpFree = (catalog: PlanCatalog, plan: Pick<OfferPlan, 'plan'>): boolean => planAllowsFeature(catalog, plan.plan.key, 'walkup_orders')

/**
 * The plans after the first that ADD features (for the /features lede: "{plans} add {features}…"), and those features —
 * in the cards' order (ADDED_FEATURE_BULLETS, then FEATURES order), a feature the cards show `under` another left to it.
 */
export function upgradeSummary(catalog: PlanCatalog, plans: OfferPlan[], opts: AccountingShown = {}): { plans: OfferPlan[]; features: Feature[] } {
  if (plans.length < 2) return { plans: [], features: [] }
  const base = plans[0]
  // website-features-1: the connection only while it is switched on (as the cards)
  const added = FEATURES.filter(f => !planAllowsFeature(catalog, base.plan.key, f) && plans.slice(1).some(p => planAllowsFeature(catalog, p.plan.key, f)))
    .filter(f => !ADDED_FEATURE_BULLETS.some(b => b.feature === f && b.connection) || opts.connection === true)
  const listed = LISTED
  const comingSoon = (f: Feature) => !!ADDED_FEATURE_BULLETS.find(b => b.feature === f)?.comingSoon
  // plan-features-1: the standing order (byAvailability) against the plans shown.
  const features = byAvailability([
    ...bulletsShown(opts).filter(b => added.includes(b.feature) && !(b.under && added.includes(b.under))).map(b => b.feature),
    ...added.filter(f => !listed.includes(f)),
  ], f => ({ feature: f, comingSoon: comingSoon(f) }), catalog, plans)
  return { plans: plans.slice(1).filter(p => added.some(f => planAllowsFeature(catalog, p.plan.key, f))), features }
}
