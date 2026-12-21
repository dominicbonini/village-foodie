// lib/admin/pricing-check-actions.ts — what the admin Pricing check route DOES (pricing-check-1, 23 October 2026).
//
// The database is reached only through a PricingStore, so the SAME code runs in the route (against the service-role
// store in lib/admin/pricing-check-store.ts) and in scripts/pricing-check-1.cjs (against an in-memory one). Every rule
// is checked here, with the plain sentence the page shows, before any write; the database CHECKs stay behind them.
//
// 🔴 THE HISTORY RULE: a competitor's price is never edited in place. edit_plan INSERTS a new row (the old row's values
// with the edited fields on top, source 'admin', unverified) and stamps superseded_at on the old one. A country's
// benchmark the same, with at most one current row per country. Mark verified / Undo verified, and a key-feature cell,
// are the only in-place writes.
// 🔴 FIELD ALLOWLISTS: each action names the fields it accepts; anything else is refused, not ignored. This file is the
// ONE place the page's field names meet column names, so no column name ships to a browser.

import type { Benchmark, Competitor, CompetitorPlan, ComparisonEntry } from '@/lib/pricing-check'
import { updateFeature, addFeature, setFeatureValue, verifyFeatures } from '@/lib/admin/feature-actions'

type Row = Record<string, unknown>
export interface PricingStore {
  counts(): Promise<{ competitors: number; plans: number; benchmarks: number; research: number }>
  listAll(): Promise<{ competitors: Row[]; plans: Row[]; benchmarks: Row[] }>
  insertMany(table: 'competitors' | 'plans' | 'benchmarks', rows: Row[]): Promise<number>
  getPlan(id: string): Promise<Row | null>
  insertPlan(row: Row): Promise<Row>
  /** Stamp superseded_at on ONE row, only while it is still current. False when it no longer is. */
  supersedePlan(id: string, at: string): Promise<boolean>
  deletePlan(id: string): Promise<void>
  /** Set (or clear) verified_at / verified_by on a CURRENT row. Null when the row is not current. */
  setPlanVerified(id: string, at: string | null, by: string | null): Promise<Row | null>
  getCompetitor(id: string): Promise<Row | null>
  findCompetitorByName(name: string): Promise<Row | null>
  insertCompetitor(row: Row): Promise<Row>
  updateCompetitor(id: string, cols: Row): Promise<Row | null>
  currentBenchmark(code: string): Promise<Row | null>
  supersedeBenchmark(id: string, at: string): Promise<boolean>
  unsupersedeBenchmark(id: string): Promise<void>
  insertBenchmark(row: Row): Promise<Row>
  // ── compare-de-1: public.comparison_entries (20261042) ──
  /** False while the table is not there (the migration has not run). */
  entriesReady(): Promise<boolean>
  listEntries(): Promise<Row[]>
  insertEntry(row: Row): Promise<Row>
  updateEntry(id: string, cols: Row): Promise<Row | null>
  deleteEntry(id: string): Promise<void>
  /** Which of these ids already exist in the table. */
  existingIds(table: 'competitors' | 'plans' | 'benchmarks' | 'entries', ids: string[]): Promise<string[]>
  // ── comparison-features-1 (20261047): the master feature list and the competitors' answers. Optional, so a store
  //    without them (a harness's, or before the migration) still serves the rest; the actions refuse with a plain 503.
  /** Every comparison_features row; null while the table is not there. */
  features?(): Promise<Row[] | null>
  insertFeature?(row: Row): Promise<Row>
  updateFeature?(key: string, cols: Row): Promise<Row | null>
  /** Every CURRENT competitor_feature_values row ([] while the table is not there). */
  featureValues?(): Promise<Row[]>
  getFeatureValue?(id: string): Promise<Row | null>
  insertFeatureValue?(row: Row): Promise<Row>
  /** Stamp superseded_at on ONE row, only while it is current. False when it no longer is. */
  supersedeFeatureValue?(id: string, at: string): Promise<boolean>
  /** Put a superseded row back (its replacement's insert failed). */
  unsupersedeFeatureValue?(id: string): Promise<void>
  /** Set (or clear) verified_at / verified_by on current rows, by id. */
  setFeatureValuesVerified?(ids: string[], at: string | null, by: string | null): Promise<number>
  /** compare-autopublish-1 (20261079): Admin's "Undo verified" blocks the automatic verification (and clears it); "Mark verified" lifts it. */
  setPlanAutoBlocked?(id: string, blocked: boolean): Promise<Row | null>
  setFeatureValuesAutoBlocked?(ids: string[], blocked: boolean): Promise<number>
  /** checked_on on ONE current row — an "unchanged" confirmed by both checks. */
  touchFeatureValueChecked?(id: string, date: string): Promise<boolean>
  /** A feature added or switched to checked: an 'unknown' row for every active competitor that has no current row for it,
   *  and every active competitor due (next_check_at no later than today). Returns how many rows were added. */
  markFeatureDue?(key: string, today: string): Promise<number>
  /** compare-suits-1 (20261075): competitor_feature_checks rows for a country and for every country ('' country). [] before. */
  featureChecks?(code: string): Promise<Row[]>
  /** compare-suits-1: pending feature findings for a country (or every country) — their competitor and `found`. */
  pendingFeatureFindings?(code: string): Promise<Row[]>
  /** site-accuracy-fixes (21 December 2026): the same two reads for EVERY country at once — a run over every live comparison page
   *  (the sitemap, /llms.txt) filters them per country instead of reading the ~7,800 shared ('' country) rows again for each. */
  allFeatureChecks?(): Promise<Row[]>
  allPendingFeatureFindings?(): Promise<Row[]>
}

export type ActionResult<T> = { ok: true; data: T } | { ok: false; status: number; error: string }
const refuse = <T>(status: number, error: string): ActionResult<T> => ({ ok: false, status, error })
export interface Stamp { by: string; at: string; today: string }

// ── columns ↔ fields ────────────────────────────────────────────────────────────────────────────────────────────────
type Kind = 'text' | 'textOrNull' | 'url' | 'bool' | 'boolOrNull' | 'int0' | 'int0OrNull' | 'int1OrNull' | 'num' | 'date' | 'currency' | 'country' | 'textArray'
  | { oneOf: readonly string[]; nullable?: boolean }
interface Def { col: string; kind: Kind }

const COMPETITOR: Record<keyof Competitor, Def> = {
  id: { col: 'id', kind: 'text' }, name: { col: 'name', kind: 'text' }, website: { col: 'website', kind: 'url' },
  focus: { col: 'focus', kind: { oneOf: ['food_truck', 'street_food_markets', 'nearest_local', 'pop_up', 'pos'], nullable: true } },
  paymentProviders: { col: 'payment_providers', kind: 'textOrNull' },
  // comparison-features-1 (29 Oct 2026): the twelve fixed feature columns (pre_orders … pay_at_truck, payment_methods,
  // min_term) are RETIRED and no longer read — the answers are in competitor_feature_values (lib/comparison-features.ts).
  featuresCheckedOn: { col: 'features_checked_on', kind: 'date' }, featuresVerifiedAt: { col: 'features_verified_at', kind: 'textOrNull' },
  notes: { col: 'notes', kind: 'textOrNull' },
  // competitor-check-1 (20261043): read tolerantly (CHECK_COMPETITOR_COLUMNS), defaults below when absent.
  lifecycle: { col: 'lifecycle', kind: { oneOf: ['active', 'candidate', 'closed', 'not_relevant'] } },
  addedAsCandidate: { col: 'added_as_candidate', kind: 'bool' }, checkUrls: { col: 'check_urls', kind: 'textArray' },
  checkIntervalDays: { col: 'check_interval_days', kind: 'int0' }, nextCheckAt: { col: 'next_check_at', kind: 'textOrNull' },
  lastCheckedAt: { col: 'last_checked_at', kind: 'textOrNull' }, deepCheckedAt: { col: 'deep_checked_at', kind: 'textOrNull' },
  checkRequestedAt: { col: 'check_requested_at', kind: 'textOrNull' },
  // compare-suits-1 (20261075), read tolerantly (SUITS_COMPETITOR_COLUMNS).
  category: { col: 'category', kind: { oneOf: ['food_truck', 'general_pos', 'restaurant', 'marketplace'], nullable: true } },
  categoryBy: { col: 'category_by', kind: { oneOf: ['auto', 'admin'], nullable: true } },
  // compare-autopublish-1 (20261078), read tolerantly (SUITS_COMPETITOR_COLUMNS).
  checkFailures: { col: 'check_failures', kind: 'int0' }, checkUrlsBy: { col: 'check_urls_by', kind: { oneOf: ['auto', 'admin'], nullable: true } },
  // compare-fix-1: read with the suits columns (tolerantly), for the publish step's "not sold here".
  notInCountries: { col: 'not_in_countries', kind: 'textArray' },
  // compare-square-1: the food-truck class (A / B / null), read for the publish step's ranking only.
  foodTruckClass: { col: 'food_truck_class', kind: { oneOf: ['A', 'B'], nullable: true } },
}
const PLAN: Record<keyof CompetitorPlan, Def> = {
  id: { col: 'id', kind: 'text' }, competitorId: { col: 'competitor_id', kind: 'text' },
  countryCode: { col: 'country_code', kind: 'country' }, planName: { col: 'plan_name', kind: 'text' },
  currency: { col: 'currency', kind: 'currency' }, priceHidden: { col: 'price_hidden', kind: 'bool' },
  monthlyMinor: { col: 'monthly_minor', kind: 'int0OrNull' }, yearlyOnly: { col: 'yearly_only', kind: 'bool' },
  setupMinor: { col: 'setup_minor', kind: 'int0' },
  truckFeeBps: { col: 'truck_fee_bps', kind: 'int0' }, truckFeeFixedMinor: { col: 'truck_fee_fixed_minor', kind: 'int0' },
  customerFeeBps: { col: 'customer_fee_bps', kind: 'int0' }, customerFeeFixedMinor: { col: 'customer_fee_fixed_minor', kind: 'int0' },
  cardMode: { col: 'card_mode', kind: { oneOf: ['bundled', 'separate', 'unknown'] } },
  cardBps: { col: 'card_bps', kind: 'int0OrNull' }, cardFixedMinor: { col: 'card_fixed_minor', kind: 'int0OrNull' },
  cardRateAssumed: { col: 'card_rate_assumed', kind: 'bool' },
  orderCap: { col: 'order_cap', kind: 'int1OrNull' }, includedOrders: { col: 'included_orders', kind: 'int0OrNull' },
  overageFixedMinor: { col: 'overage_fixed_minor', kind: 'int0OrNull' },
  vat: { col: 'vat', kind: { oneOf: ['incl', 'excl', 'unknown'] } },
  status: { col: 'status', kind: { oneOf: ['counted', 'hidden', 'closed', 'excluded'] } },
  unclear: { col: 'unclear', kind: 'bool' }, secondHand: { col: 'second_hand', kind: 'bool' },
  source: { col: 'source', kind: { oneOf: ['research', 'manual', 'admin'] } }, sourceUrl: { col: 'source_url', kind: 'url' },
  checkedOn: { col: 'checked_on', kind: 'date' }, verifiedAt: { col: 'verified_at', kind: 'textOrNull' }, verifiedBy: { col: 'verified_by', kind: 'textOrNull' },
  notes: { col: 'notes', kind: 'textOrNull' }, supersededAt: { col: 'superseded_at', kind: 'textOrNull' }, createdAt: { col: 'created_at', kind: 'textOrNull' },
  // compare-autopublish-1 (20261078 / 20261079).
  autoVerifiedAt: { col: 'auto_verified_at', kind: 'textOrNull' }, autoBlocked: { col: 'auto_blocked', kind: 'bool' },
}
const BENCH: Record<keyof Benchmark, Def> = {
  id: { col: 'id', kind: 'text' }, countryCode: { col: 'country_code', kind: 'country' }, currency: { col: 'currency', kind: 'currency' },
  mealMinor: { col: 'meal_minor', kind: 'int0' }, mealSourceLabel: { col: 'meal_source_label', kind: 'textOrNull' },
  mealSourceUrl: { col: 'meal_source_url', kind: 'url' }, mealSourceOk: { col: 'meal_source_ok', kind: 'bool' },
  orderMultiplier: { col: 'order_multiplier', kind: 'num' }, eurRate: { col: 'eur_rate', kind: 'num' }, eurRateDate: { col: 'eur_rate_date', kind: 'date' },
  cardBps: { col: 'card_bps', kind: 'int0OrNull' }, cardFixedMinor: { col: 'card_fixed_minor', kind: 'int0OrNull' },
  plannedProMinor: { col: 'planned_pro_minor', kind: 'int0OrNull' }, plannedProIncludedMinor: { col: 'planned_pro_included_minor', kind: 'int0OrNull' },
  plannedUnlimitedMinor: { col: 'planned_unlimited_minor', kind: 'int0OrNull' },
  // comparison-features-1: ios_app_available / android_app_available are RETIRED here — the app rows read country_settings.
  notes: { col: 'notes', kind: 'textOrNull' }, checkedOn: { col: 'checked_on', kind: 'date' },
  supersededAt: { col: 'superseded_at', kind: 'textOrNull' }, createdAt: { col: 'created_at', kind: 'textOrNull' },
}

/** What an admin may change on a plan (Edit / Add competitor). Ids, source, verification and history are not here. */
const PLAN_EDITABLE = ['planName', 'currency', 'priceHidden', 'monthlyMinor', 'yearlyOnly', 'setupMinor', 'truckFeeBps', 'truckFeeFixedMinor',
  'customerFeeBps', 'customerFeeFixedMinor', 'cardMode', 'cardBps', 'cardFixedMinor', 'cardRateAssumed', 'orderCap', 'includedOrders',
  'overageFixedMinor', 'vat', 'status', 'unclear', 'secondHand', 'sourceUrl', 'checkedOn', 'notes'] as const
/** What "Edit country data" may change (currency only when the country has no benchmark yet). */
const BENCH_EDITABLE = ['mealMinor', 'mealSourceLabel', 'mealSourceUrl', 'mealSourceOk', 'orderMultiplier', 'eurRate', 'eurRateDate', 'cardBps',
  'cardFixedMinor', 'plannedProMinor', 'plannedProIncludedMinor', 'plannedUnlimitedMinor', 'notes', 'checkedOn'] as const
const COMPETITOR_NEW = ['name', 'website', 'focus', 'paymentProviders', 'notes'] as const
/** compare-de-1: the columns added by 20261042 — left out of the select while that migration has not run. */
export const COMPARE_COMPETITOR_COLUMNS = ['capacity_slots', 'multi_location_schedule', 'kds', 'pay_at_truck', 'payment_methods', 'min_term'] as const
/** competitor-check-1: the columns added by 20261043 — left out of the select while that migration has not run. */
export const CHECK_COMPETITOR_COLUMNS = ['lifecycle', 'added_as_candidate', 'check_urls', 'check_interval_days', 'next_check_at', 'last_checked_at', 'deep_checked_at', 'check_requested_at'] as const
/** competitor-check-1: what a competitor column reads as when the row does not carry it (before 20261043). */
const ABSENT: Record<string, unknown> = { lifecycle: 'active', added_as_candidate: false, check_urls: [], check_interval_days: 90, pinned: false, hidden: false, auto_blocked: false, check_failures: 0, not_in_countries: [] }
/** compare-suits-1: the competitor columns added by 20261075 — left out of the select while that migration has not run. */
export const SUITS_COMPETITOR_COLUMNS = ['category', 'category_by', 'check_failures', 'check_urls_by', 'not_in_countries'] as const

const LABEL: Record<string, string> = {
  planName: 'Plan name', currency: 'Currency', monthlyMinor: 'Monthly price', setupMinor: 'Setup fee', truckFeeBps: 'Fee the truck pays (%)',
  truckFeeFixedMinor: 'Fixed fee the truck pays', customerFeeBps: 'Fee customers pay (%)', customerFeeFixedMinor: 'Fixed fee customers pay',
  cardMode: 'Card processing', cardBps: 'Card rate (%)', cardFixedMinor: 'Card fixed part', orderCap: 'Order cap', includedOrders: 'Orders included',
  overageFixedMinor: 'Price per extra order', vat: 'VAT', status: 'Counted', sourceUrl: 'Pricing page', checkedOn: 'Checked on', mealMinor: 'Meal price',
  mealSourceUrl: 'Meal price source', orderMultiplier: 'Order size', eurRate: 'Exchange rate', eurRateDate: 'Rate date', name: 'Name', website: 'Website', focus: 'Built for',
}

/** One value checked against its kind. Returns the stored value, or an error sentence. */
function check(field: string, kind: Kind, v: unknown): { ok: true; value: unknown } | { ok: false; error: string } {
  const label = LABEL[field] ?? field
  const isInt = (x: unknown) => typeof x === 'number' && Number.isInteger(x)
  if (typeof kind === 'object') {
    if (v === null && kind.nullable) return { ok: true, value: null }
    return typeof v === 'string' && kind.oneOf.includes(v) ? { ok: true, value: v } : { ok: false, error: `${label}: choose one of the options.` }
  }
  switch (kind) {
    case 'text': return typeof v === 'string' && v.trim() ? { ok: true, value: v.trim() } : { ok: false, error: `${label} can’t be empty.` }
    case 'textOrNull': return v === null || v === '' ? { ok: true, value: null } : typeof v === 'string' ? { ok: true, value: v.trim() } : { ok: false, error: `${label} must be text.` }
    case 'url': {
      if (v === null || v === '') return { ok: true, value: null }
      if (typeof v !== 'string') return { ok: false, error: `${label} must be a web address.` }
      try { const u = new URL(v.trim()); return u.protocol === 'https:' || u.protocol === 'http:' ? { ok: true, value: u.toString() } : { ok: false, error: `${label} must start with https://.` } }
      catch { return { ok: false, error: `${label} must be a web address.` } }
    }
    case 'bool': return typeof v === 'boolean' ? { ok: true, value: v } : { ok: false, error: `${label} must be yes or no.` }
    case 'boolOrNull': return v === null || typeof v === 'boolean' ? { ok: true, value: v } : { ok: false, error: `${label} must be yes, no or not known.` }
    case 'int0': return isInt(v) && (v as number) >= 0 ? { ok: true, value: v } : { ok: false, error: `${label} must be a whole number, 0 or more.` }
    case 'int0OrNull': return v === null || (isInt(v) && (v as number) >= 0) ? { ok: true, value: v } : { ok: false, error: `${label} must be a whole number, 0 or more, or empty.` }
    case 'int1OrNull': return v === null || (isInt(v) && (v as number) >= 1) ? { ok: true, value: v } : { ok: false, error: `${label} must be 1 or more, or empty.` }
    case 'num': return typeof v === 'number' && Number.isFinite(v) && v > 0 ? { ok: true, value: v } : { ok: false, error: `${label} must be a number above 0.` }
    case 'date': return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) ? { ok: true, value: v } : { ok: false, error: `${label} must be a date.` }
    case 'currency': return typeof v === 'string' && /^[A-Z]{3}$/.test(v.trim().toUpperCase()) ? { ok: true, value: v.trim().toUpperCase() } : { ok: false, error: `${label} must be a three-letter code, e.g. GBP.` }
    case 'country': return typeof v === 'string' && /^[A-Z]{2}$/.test(v.trim().toUpperCase()) ? { ok: true, value: v.trim().toUpperCase() } : { ok: false, error: 'Country must be a two-letter code.' }
    case 'textArray': return Array.isArray(v) && v.every(x => typeof x === 'string') ? { ok: true, value: v } : { ok: false, error: `${label} must be a list.` }
  }
}

/** Fields → columns, refusing any field not on the allowlist. */
function toColumns<T extends string>(fields: unknown, allowed: readonly T[], defs: Record<string, Def>): { ok: true; cols: Row } | { ok: false; error: string } {
  if (!fields || typeof fields !== 'object' || Array.isArray(fields)) return { ok: false, error: 'Nothing to save.' }
  const cols: Row = {}
  for (const [k, v] of Object.entries(fields as Row)) {
    if (!(allowed as readonly string[]).includes(k)) return { ok: false, error: `“${k}” can’t be changed here.` }
    const r = check(k, defs[k].kind, v)
    if (!r.ok) return r
    cols[defs[k].col] = r.value
  }
  return { ok: true, cols }
}

const mapOut = <T>(row: Row, defs: Record<string, Def>): T => {
  const o: Row = {}
  for (const [f, d] of Object.entries(defs)) {
    let v = row[d.col] ?? (d.col in ABSENT ? ABSENT[d.col] : null)
    // compare-de-1: a yes/no/unknown column the row does not carry (20261042 not run yet) reads as 'unknown'.
    if (v === null && typeof d.kind === 'object' && !d.kind.nullable && (d.kind.oneOf as readonly string[]).includes('unknown')) v = 'unknown'
    if ((d.kind === 'num') && typeof v === 'string') v = Number(v)   // numeric columns arrive as strings
    o[f] = v
  }
  return o as T
}
const ENTRY: Record<keyof ComparisonEntry, Def> = {
  id: { col: 'id', kind: 'text' }, countryCode: { col: 'country_code', kind: 'country' }, competitorId: { col: 'competitor_id', kind: 'text' },
  primaryPlanId: { col: 'primary_plan_id', kind: 'textOrNull' }, chooseWhen: { col: 'choose_when', kind: 'textOrNull' },
  sortOrder: { col: 'sort_order', kind: 'int0' }, verifiedAt: { col: 'verified_at', kind: 'textOrNull' }, verifiedBy: { col: 'verified_by', kind: 'textOrNull' },
  createdAt: { col: 'created_at', kind: 'textOrNull' },
  groupLabel: { col: 'group_label', kind: 'textOrNull' },   // global-players-1 (20261046), read tolerantly
  pinned: { col: 'pinned', kind: 'bool' }, hidden: { col: 'hidden', kind: 'bool' },   // compare-suits-1 (20261075), read tolerantly
  autoVerifiedAt: { col: 'auto_verified_at', kind: 'textOrNull' }, autoBlocked: { col: 'auto_blocked', kind: 'bool' },   // compare-autopublish-1
}
export const entryOut = (r: Row) => mapOut<ComparisonEntry>(r, ENTRY)
export const competitorOut = (r: Row) => mapOut<Competitor>(r, COMPETITOR)
export const planOut = (r: Row) => mapOut<CompetitorPlan>(r, PLAN)
export const benchmarkOut = (r: Row) => mapOut<Benchmark>(r, BENCH)
/** The columns each table is read with (the store selects exactly these). */
export const COLUMNS = {
  competitors: [...Object.values(COMPETITOR).map(d => d.col), 'updated_at'].join(', '),
  /** compare-suits-1: the select before 20261075 runs. */
  competitorsNoSuits: [...Object.values(COMPETITOR).map(d => d.col).filter(c => !(SUITS_COMPETITOR_COLUMNS as readonly string[]).includes(c)), 'updated_at'].join(', '),
  /** competitor-check-1: the select before 20261043 runs (the store falls back to it on an unknown column). */
  competitorsNoCheck: [...Object.values(COMPETITOR).map(d => d.col).filter(c => !(CHECK_COMPETITOR_COLUMNS as readonly string[]).includes(c) && !(SUITS_COMPETITOR_COLUMNS as readonly string[]).includes(c)), 'updated_at'].join(', '),
  /** compare-de-1: the competitors select before 20261042 runs (the store falls back to it on an unknown column). */
  competitorsLegacy: [...Object.values(COMPETITOR).map(d => d.col).filter(c => !(COMPARE_COMPETITOR_COLUMNS as readonly string[]).includes(c) && !(CHECK_COMPETITOR_COLUMNS as readonly string[]).includes(c) && !(SUITS_COMPETITOR_COLUMNS as readonly string[]).includes(c)), 'updated_at'].join(', '),
  plans: Object.values(PLAN).map(d => d.col).join(', '),
  benchmarks: Object.values(BENCH).map(d => d.col).join(', '),
}

/** 🔴 THE HISTORY RULE, in one place: a NEW row with the old row's values and `cols` on top (source 'admin', unverified,
 *  checked today unless `cols` says otherwise), inserted first; then the old row superseded — a lost race takes the new
 *  row back out. Used by Edit (edit_plan) and by accepting an automatic check's finding (competitor-check-1). */
export async function newPlanVersion(store: PricingStore, old: Row, cols: Row, stamp: Stamp): Promise<ActionResult<{ plan: CompetitorPlan; row: Row }>> {
  if (old.superseded_at != null) return refuse(409, 'That plan has been edited since this page loaded. Reload to see it.')
  const next: Row = {}
  for (const d of Object.values(PLAN)) if (!['id', 'superseded_at', 'verified_at', 'verified_by', 'created_at', 'auto_verified_at', 'auto_blocked'].includes(d.col)) next[d.col] = old[d.col] ?? null
  Object.assign(next, cols, { source: 'admin', checked_on: cols.checked_on ?? stamp.today })
  if ('card_bps' in cols && !('card_rate_assumed' in cols)) next.card_rate_assumed = cols.card_bps === null
  const p = planProblem(next); if (p) return refuse(400, p)
  const inserted = await store.insertPlan(next)
  if (!(await store.supersedePlan(String(old.id), stamp.at))) {
    await store.deletePlan(inserted.id as string)
    return refuse(409, 'That plan has been edited since this page loaded. Nothing was changed — reload to see it.')
  }
  return { ok: true, data: { plan: planOut(inserted), row: inserted } }
}

/** A plan row must still make sense as a whole: a counted plan has a price. */
export function planProblem(cols: Row): string | null {
  if (cols.status === 'counted' && cols.monthly_minor === null) return 'A counted plan needs a monthly price (or set it to “Price hidden”).'
  if (cols.price_hidden === true && cols.status === 'counted') return 'A hidden price can’t be counted — set Counted to “Price hidden”.'
  return null
}

// ── reads ───────────────────────────────────────────────────────────────────────────────────────────────────────────
export async function loadState(store: PricingStore): Promise<ActionResult<{
  empty: boolean; importable: boolean; competitors: Competitor[]; plans: CompetitorPlan[]; benchmarks: Benchmark[]
  entries: ComparisonEntry[]; entriesReady: boolean
}>> {
  const counts = await store.counts()
  const empty = counts.competitors === 0 && counts.plans === 0 && counts.benchmarks === 0
  const all = await store.listAll()
  // compare-de-1: the comparison entries. (competitor-check-2: the German research is no longer imported from here — the
  // nightly workflow's first step imports it, lib/data-import; the tab shows that line.)
  const entriesReady = await store.entriesReady()
  const entries = entriesReady ? (await store.listEntries()).map(entryOut) : []
  return { ok: true, data: {
    empty, importable: empty && counts.research === 0,
    competitors: all.competitors.map(competitorOut), plans: all.plans.map(planOut), benchmarks: all.benchmarks.map(benchmarkOut),
    entries, entriesReady,
  } }
}

// ── the one-time import ─────────────────────────────────────────────────────────────────────────────────────────────
export interface ResearchPayload { competitors: Row[]; plans: Row[]; benchmarks: Row[] }

/** Inserts data/pricing-research-1/*.json. Refused once ANY research row exists, or while any table has rows. */
export async function importResearch(store: PricingStore, payload: ResearchPayload): Promise<ActionResult<{ competitors: number; plans: number; benchmarks: number }>> {
  const counts = await store.counts()
  if (counts.research > 0) return refuse(409, 'The research data has already been imported. Nothing was changed.')
  if (counts.competitors || counts.plans || counts.benchmarks) return refuse(409, 'The tables already hold rows, so the research import is switched off. Nothing was changed.')
  if (!Array.isArray(payload.competitors) || !Array.isArray(payload.plans) || !Array.isArray(payload.benchmarks) || !payload.plans.every(p => p.source === 'research' || p.source === 'manual'))
    return refuse(500, 'The research files are not in the expected shape. Nothing was changed.')
  const c = await store.insertMany('competitors', payload.competitors)
  const b = await store.insertMany('benchmarks', payload.benchmarks)
  const p = await store.insertMany('plans', payload.plans)
  return { ok: true, data: { competitors: c, plans: p, benchmarks: b } }
}

// ── the writes ──────────────────────────────────────────────────────────────────────────────────────────────────────
export async function act(store: PricingStore, body: Row, stamp: Stamp): Promise<ActionResult<Row>> {
  const id = typeof body.id === 'string' ? body.id : null
  switch (body.action) {
    case 'verify':
    case 'unverify': {
      if (!id) return refuse(400, 'Which plan?')
      const on = body.action === 'verify'
      const r0 = await store.setPlanVerified(id, on ? stamp.at : null, on ? stamp.by : null)
      // compare-autopublish-1: Admin's choice wins — "Undo verified" also blocks the automatic verification; "Mark verified" lifts it.
      const r = r0 && store.setPlanAutoBlocked ? (await store.setPlanAutoBlocked(id, !on)) ?? r0 : r0
      return r ? { ok: true, data: { plan: planOut(r) } } : refuse(409, 'That plan has been edited since this page loaded. Reload to see it.')
    }
    case 'edit_plan': {
      if (!id) return refuse(400, 'Which plan?')
      const old = await store.getPlan(id)
      if (!old) return refuse(404, 'That plan is gone. Reload the page.')
      if (old.superseded_at !== null) return refuse(409, 'That plan has been edited since this page loaded. Reload to see it.')
      const r = toColumns(body.fields, PLAN_EDITABLE, PLAN as Record<string, Def>)
      if (!r.ok) return refuse(400, r.error)
      const v = await newPlanVersion(store, old, r.cols, stamp)
      return v.ok ? { ok: true, data: { plan: v.data.plan } } : v
    }
    case 'edit_benchmark': {
      const code = typeof body.countryCode === 'string' ? body.countryCode.trim().toUpperCase() : ''
      if (!/^[A-Z]{2}$/.test(code)) return refuse(400, 'Which country?')
      const old = await store.currentBenchmark(code)
      const allowed = old ? BENCH_EDITABLE : ([...BENCH_EDITABLE, 'currency'] as const)
      const r = toColumns(body.fields, allowed, BENCH as Record<string, Def>)
      if (!r.ok) return refuse(400, r.error)
      const next: Row = { country_code: code }
      if (old) for (const d of Object.values(BENCH)) if (!['id', 'superseded_at', 'created_at'].includes(d.col)) next[d.col] = old[d.col] ?? null
      Object.assign(next, r.cols, { checked_on: r.cols.checked_on ?? stamp.today })
      for (const need of ['currency', 'meal_minor', 'eur_rate', 'eur_rate_date']) if (next[need] === undefined || next[need] === null)
        return refuse(400, `${LABEL[Object.keys(BENCH).find(k => (BENCH as Record<string, Def>)[k].col === need) ?? need] ?? need} is needed for a new country.`)
      if (old && !(await store.supersedeBenchmark(old.id as string, stamp.at))) return refuse(409, 'This country’s data has been edited since this page loaded. Reload to see it.')
      try { return { ok: true, data: { benchmark: benchmarkOut(await store.insertBenchmark(next)) } } }
      catch (e) { if (old) await store.unsupersedeBenchmark(old.id as string); throw e }
    }
    // ── comparison-features-1: the master list and the answers (lib/admin/feature-actions.ts) ──
    case 'feature_update': return updateFeature(store, body, stamp)
    case 'feature_add': return addFeature(store, body, stamp)
    case 'feature_value': return setFeatureValue(store, body, stamp)
    case 'add_competitor': {
      const comp = toColumns(body.competitor, COMPETITOR_NEW, COMPETITOR as Record<string, Def>)
      if (!comp.ok) return refuse(400, comp.error)
      const planFields = { ...(body.plan as Row ?? {}) }
      const code = typeof planFields.countryCode === 'string' ? planFields.countryCode.trim().toUpperCase() : ''
      delete planFields.countryCode
      if (!/^[A-Z]{2}$/.test(code)) return refuse(400, 'Which country is the plan for?')
      const plan = toColumns(planFields, PLAN_EDITABLE, PLAN as Record<string, Def>)
      if (!plan.ok) return refuse(400, plan.error)
      if (!plan.cols.plan_name || !plan.cols.currency) return refuse(400, 'The plan needs a name and a currency.')
      const existing = await store.findCompetitorByName(comp.cols.name as string)
      const competitor = existing ?? await store.insertCompetitor({ ...comp.cols, created_at: stamp.at, updated_at: stamp.at })
      const row: Row = {
        competitor_id: competitor.id, country_code: code, price_hidden: false, yearly_only: false, setup_minor: 0, truck_fee_bps: 0,
        truck_fee_fixed_minor: 0, customer_fee_bps: 0, customer_fee_fixed_minor: 0, card_mode: 'unknown', card_bps: null, card_fixed_minor: null,
        order_cap: null, included_orders: null, overage_fixed_minor: null, vat: 'unknown', status: 'counted', unclear: false, second_hand: false,
        monthly_minor: null, source_url: null, notes: null,
        ...plan.cols, source: 'admin', checked_on: plan.cols.checked_on ?? stamp.today,
      }
      if (!('card_rate_assumed' in plan.cols)) row.card_rate_assumed = row.card_bps === null
      const p = planProblem(row); if (p) return refuse(400, p)
      const inserted = await store.insertPlan(row)
      return { ok: true, data: { competitor: competitorOut(competitor), plan: planOut(inserted) } }
    }
    // ── compare-de-1 ──────────────────────────────────────────────────────────────────────────────────────────────────
    case 'verify_features':
    case 'unverify_features':
      // comparison-features-1: per country — the competitor's current answers there, and its features stamp.
      return verifyFeatures(store, body, stamp, body.action === 'verify_features')
    case 'entry_add': {
      const code = typeof body.countryCode === 'string' ? body.countryCode.trim().toUpperCase() : ''
      const cid = typeof body.competitorId === 'string' ? body.competitorId : null
      if (!/^[A-Z]{2}$/.test(code) || !cid) return refuse(400, 'Which country and which competitor?')
      if (!(await store.entriesReady())) return refuse(503, 'Run supabase/migrations/20261042_compare_de_1.sql first, then reload.')
      const list = (await store.listEntries()).filter(e => e.country_code === code)
      if (list.some(e => e.competitor_id === cid)) return refuse(409, 'That competitor is already on this country’s page.')
      const planId = typeof body.primaryPlanId === 'string' && body.primaryPlanId ? body.primaryPlanId : null
      const r = await store.insertEntry({ country_code: code, competitor_id: cid, primary_plan_id: planId, choose_when: null,
        sort_order: list.reduce((m, e) => Math.max(m, Number(e.sort_order) || 0), 0) + 1, verified_at: null, verified_by: null })
      return { ok: true, data: { entry: entryOut(r) } }
    }
    case 'entry_update': {
      if (!id) return refuse(400, 'Which entry?')
      const f = (body.fields && typeof body.fields === 'object' ? body.fields : {}) as Row
      const cols: Row = {}
      for (const [k, v] of Object.entries(f)) {
        if (k === 'chooseWhen') { if (v !== null && typeof v !== 'string') return refuse(400, 'The “passt, wenn” line must be text.'); cols.choose_when = typeof v === 'string' && v.trim() ? v.trim() : null }
        else if (k === 'primaryPlanId') { if (v !== null && typeof v !== 'string') return refuse(400, 'Choose a plan.'); cols.primary_plan_id = v || null }
        else if (k === 'groupLabel') {
          // global-players-1: the label under the tool's name; empty = the label for its focus.
          if (v !== null && typeof v !== 'string') return refuse(400, 'The group label must be text.')
          const label = typeof v === 'string' && v.trim() ? v.trim() : null
          if (label && label.length > 60) return refuse(400, 'The group label can be at most 60 characters.')
          cols.group_label = label
        }
        else return refuse(400, `“${k}” can’t be changed here.`)
      }
      // An edit takes the verification back: the line or the plan shown has changed since it was checked.
      const r = await store.updateEntry(id, { ...cols, verified_at: null, verified_by: null })
      return r ? { ok: true, data: { entry: entryOut(r) } } : refuse(404, 'That entry is gone. Reload the page.')
    }
    // compare-suits-1 (20261075): Admin's pin / hide. They decide WHO is shown, not what is said, so the verification stays.
    case 'entry_flags': {
      if (!id) return refuse(400, 'Which entry?')
      const cols: Row = {}
      for (const k of ['pinned', 'hidden'] as const) if (k in body) {
        if (typeof body[k] !== 'boolean') return refuse(400, `${k === 'pinned' ? 'Pin' : 'Hide'} must be on or off.`)
        cols[k] = body[k]
      }
      if (!Object.keys(cols).length) return refuse(400, 'Nothing to save.')
      const r = await store.updateEntry(id, cols)
      return r ? { ok: true, data: { entry: entryOut(r) } } : refuse(404, 'That entry is gone. Reload the page.')
    }
    // compare-suits-1: a competitor's category, Admin's — marked so the checker never overwrites it (lib/admin/competitor-check-actions.ts).
    case 'competitor_category': {
      const cid = typeof body.competitorId === 'string' ? body.competitorId : null
      if (!cid) return refuse(400, 'Which competitor?')
      const v = body.category
      if (v !== null && !['food_truck', 'general_pos', 'restaurant', 'marketplace'].includes(String(v))) return refuse(400, 'Choose food truck, general POS, restaurant, marketplace or not known.')
      const r = await store.updateCompetitor(cid, { category: v, category_by: 'admin', updated_at: stamp.at })
      return r ? { ok: true, data: { competitor: competitorOut(r) } } : refuse(404, 'That competitor is gone. Reload the page.')
    }
    case 'entry_verify':
    case 'entry_unverify': {
      if (!id) return refuse(400, 'Which entry?')
      const on = body.action === 'entry_verify'
      // compare-autopublish-1: "Undo verified" also blocks (and clears) the automatic verification; "Mark verified" lifts the block.
      const r = await store.updateEntry(id, { verified_at: on ? stamp.at : null, verified_by: on ? stamp.by : null, auto_blocked: !on, ...(on ? {} : { auto_verified_at: null }) })
      return r ? { ok: true, data: { entry: entryOut(r) } } : refuse(404, 'That entry is gone. Reload the page.')
    }
    case 'entry_move': {
      if (!id || (body.dir !== 'up' && body.dir !== 'down')) return refuse(400, 'Which entry, and up or down?')
      const all = await store.listEntries()
      const me = all.find(e => e.id === id)
      if (!me) return refuse(404, 'That entry is gone. Reload the page.')
      const list = all.filter(e => e.country_code === me.country_code).sort((a, b) => Number(a.sort_order) - Number(b.sort_order))
      const i = list.findIndex(e => e.id === id), j = body.dir === 'up' ? i - 1 : i + 1
      if (j < 0 || j >= list.length) return { ok: true, data: { entry: entryOut(me) } }
      // Renumber the country's list 1…n with the two swapped, so equal or missing orders can't stall a move.
      const next = list.slice(); [next[i], next[j]] = [next[j], next[i]]
      for (let k = 0; k < next.length; k++) if (Number(next[k].sort_order) !== k + 1) await store.updateEntry(String(next[k].id), { sort_order: k + 1 })
      return { ok: true, data: { moved: true } }
    }
    case 'entry_remove': {
      if (!id) return refuse(400, 'Which entry?')
      await store.deleteEntry(id)
      return { ok: true, data: { removed: true } }
    }
    default:
      return refuse(400, 'Unknown action.')
  }
}
