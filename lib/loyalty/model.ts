// lib/loyalty/model.ts — loyalty-1 (5 November 2026, docs/loyalty-1-report.md): THE RULES OF A STAMP CARD, pure (no database).
//
// V1 (Dominic's decisions, the reference manual's "Loyalty stamp cards"): ONE STAMP PER ORDER, every plan, no flexible stamp rules.
//   • A stamp is earned when an order is COLLECTED, has a customer email (online orders; walk-ups only where an email was given), a
//     total above zero, belongs to a truck whose loyalty is on, and was collected AFTER the truck switched it on. Never a demo truck's
//     order, never a test-mode order (a Stripe test payment: order_payments.livemode = false).
//   • At `stamps_required` the card earns a reward and loses that many stamps; extra stamps carry over (supabase migration 20261073,
//     loyalty_apply_stamp — the atomic part).
//   • An order later cancelled (or rejected) or FULLY refunded loses its stamp (loyalty_reverse_stamp). A partial refund keeps it.
// The customer is the SAME salted hash reviews-weather-1 uses (lib/reviews/model.ts: sha256 of the truck id and the trimmed,
// lower-cased email), so one customer is one key per truck across reviews and loyalty; the address itself is never stored.
// loyalty-2 (25 December 2026, docs/loyalty-2-report.md) — Dominic's rules for the UI build, on top of the above:
//   • Pro and Unlimited only ('loyalty' in lib/features.ts); on a downgrade or with the truck's switch off no NEW stamps, earned
//     rewards still work.
//   • A stamp is earned when the order is COLLECTED — or, for a delivery (whose "out for delivery" IS the collected step), once its
//     promised time has passed too: the same rule as review requests (lib/reviews/model.ts completionOf). Partial refunds change
//     nothing; a full refund or a cancellation removes the stamp.
//   • AT MOST ONE STAMP PER CUSTOMER PER VISIT: the order's scheduled event (e:<event id>); an order with no event counts per
//     truck-local calendar day (d:YYYY-MM-DD) — supabase migration 20261186 (loyalty_apply_stamp_2) enforces it.
//   • The card keeps the target it started with if the truck raises it; a lowered target applies at once (one reward per stamp).
//   • A reward copies the terms when it is earned (type, dish, amount, the dish's price then, the words) and lasts 3 / 6 / 12 months
//     or for ever (reward_expiry).
import { emailHash, normaliseEmail } from '@/lib/reviews/model'
import { stampStyleOf, type StampStyle } from './stamp-emoji'
import { contactOf } from './contact'
import { keysOfContact, type CardKeys } from './keys'
// loyalty-3 (26 December 2026, docs/loyalty-3-report.md): a card is found by the order's email AND/OR its phone number (each a keyed
// hash, lib/loyalty/keys.ts): an order with either earns its stamp. The decision carries both keys; the database function
// (loyalty_apply_stamp_3) finds the card by the email, else the phone, else makes one.

export { emailHash, normaliseEmail }

export const EXPIRIES = ['3m', '6m', '12m', 'none'] as const
export type Expiry = (typeof EXPIRIES)[number]
export const DEFAULT_EXPIRY: Expiry = '12m'
export const expiryOf = (v: unknown): Expiry => ((EXPIRIES as readonly string[]).includes(v as string) ? (v as Expiry) : DEFAULT_EXPIRY)
export const EXPIRY_MONTHS: Record<Expiry, number | null> = { '3m': 3, '6m': 6, '12m': 12, none: null }
/** The use-by date of a reward earned at `fromIso` (null = no expiry): calendar months, as Postgres' interval arithmetic. */
export function useByOf(fromIso: string, expiry: Expiry): string | null {
  const m = EXPIRY_MONTHS[expiry]
  if (m === null) return null
  const d = new Date(fromIso)
  const day = d.getUTCDate()
  d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() + m)
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()
  d.setUTCDate(Math.min(day, last))
  return d.toISOString()
}

// stamps-colour-1: the five choices (logo / emoji / star / heart / flame) live in ./stamp-emoji; an old food icon is read as 'emoji'.
export { STAMP_STYLES, isStampStyle, type StampStyle } from './stamp-emoji'

/** The visit a stamp counts for: the scheduled event, else the truck-local calendar day of completion. */
export function visitKeyOf(eventId: string | null | undefined, completedAtIso: string, timeZone: string): string {
  const id = String(eventId ?? '').trim()
  if (/^[0-9A-Za-z_-]{1,64}$/.test(id)) return `e:${id}`
  let day: string
  try { day = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(completedAtIso)) }
  catch { day = completedAtIso.slice(0, 10) }
  return `d:${day}`
}

/** The stamps a card needs now: its own target, or today's setting if that is lower (raised settings wait for the next card). */
export const targetOf = (cardTarget: number | null | undefined, stampsRequired: number): number =>
  Math.min(Number.isInteger(cardTarget) ? Number(cardTarget) : stampsRequired, stampsRequired)
/** "{n} stamps · {left} more": never below 1 more (a lowered target with enough stamps rewards at the next stamp). */
export function progressOf(cardStamps: number, cardTarget: number | null | undefined, stampsRequired: number): { stamps: number; target: number; left: number } {
  const target = targetOf(cardTarget, stampsRequired)
  const stamps = Math.max(0, Math.min(cardStamps, target))
  return { stamps, target, left: Math.max(1, target - cardStamps) }
}

/** How far back the job looks for collected orders it has not stamped (older ones: the backfill, a launch decision). */
export const STAMP_LOOKBACK_DAYS = 7
/** How far back it re-checks stamped orders for a cancellation or a full refund. */
export const REVERSAL_LOOKBACK_DAYS = 90
export const STAMPS_MIN = 2
export const STAMPS_MAX = 20
export const STAMPS_DEFAULT = 8
export const EXPIRES_MAX_DAYS = 3650
export const LABEL_MAX = 80
export const AMOUNT_MAX_MINOR = 100_000_000

export type RewardType = 'free_item' | 'amount_off'
export interface LoyaltySettings {
  truckId: string
  enabled: boolean
  enabledAt: string | null
  stampsRequired: number
  rewardType: RewardType | null
  rewardMenuItemId: string | null
  /** loyalty-rewards-1: a free item from these categories (items added later count too) and/or these items, worth up to the cap
   *  (null = any price). An old single-dish setting reads as rewardItemIds = [rewardMenuItemId]. */
  rewardCategoryIds: string[]
  rewardItemIds: string[]
  rewardCapMinor: number | null
  /** loyalty-rewards-2: the highest price of anything the free item covers, the last time anything it covers was on the menu (kept
   *  by the database — migration 20261196 — never written by the app). What a reward earned while the categories are empty copies. */
  rewardLastValueMinor?: number | null
  rewardAmountMinor: number | null
  rewardLabel: string | null
  rewardExpiresDays: number | null
  /** loyalty-2 */
  rewardExpiry: Expiry
  stampStyle: StampStyle | null
}

/** The order facts a stamp decision needs (orders + its payment ledger rows). */
export interface StampOrder {
  orderKey: string
  truckId: string
  status: string | null
  collectedAt: string | null
  customerEmail: string | null
  /** loyalty-3: the order's phone number as typed, and the truck's country (to read a national number). */
  customerPhone?: string | null
  country?: string | null
  total: number | null
  paymentStatus: string | null
  /** Any Stripe test-mode payment row (order_payments.livemode = false). */
  testMode: boolean
  /** Succeeded charges and refunds, minor units. */
  chargedMinor: number
  refundedMinor: number
  /** loyalty-2: the visit and the delivery rule. */
  eventId?: string | null
  orderType?: string | null
  deliveryDueAt?: string | null
}

export type StampDecision =
  | { stamp: true; customerKey: string; keys: CardKeys; stampedAt: string }
  | { stamp: false; reason: 'loyalty_off' | 'demo_truck' | 'not_collected' | 'no_time' | 'before_enabled' | 'no_email' | 'zero_total' | 'test_mode' | 'cancelled' | 'refunded' | 'not_delivered_yet' }

/** When the order counts as complete: collected_at; for a delivery the later of collected_at and its promised time (reviews' rule). */
export function completedAtOf(o: Pick<StampOrder, 'collectedAt' | 'orderType' | 'deliveryDueAt'>): string | null {
  if (!o.collectedAt || Number.isNaN(Date.parse(o.collectedAt))) return null
  if (o.orderType === 'delivery' && o.deliveryDueAt && Number.isFinite(Date.parse(o.deliveryDueAt)) && Date.parse(o.deliveryDueAt) > Date.parse(o.collectedAt)) {
    return new Date(Date.parse(o.deliveryDueAt)).toISOString()
  }
  return o.collectedAt
}

/** Fully refunded: the ledger says so (payment_status 'refunded'), or the succeeded refunds cover the succeeded charges. */
export function fullyRefunded(o: Pick<StampOrder, 'paymentStatus' | 'chargedMinor' | 'refundedMinor'>): boolean {
  return o.paymentStatus === 'refunded' || (o.chargedMinor > 0 && o.refundedMinor >= o.chargedMinor)
}
const CANCELLED = new Set(['cancelled', 'rejected'])

/** Should this order earn a stamp on this truck? `isDemo` is lib/demo.ts isDemoIdentifier. */
export function stampDecision(o: StampOrder, s: Pick<LoyaltySettings, 'enabled' | 'enabledAt'>, isDemo: (truckId: string) => boolean, nowIso?: string): StampDecision {
  if (!s.enabled || !s.enabledAt) return { stamp: false, reason: 'loyalty_off' }
  if (isDemo(o.truckId)) return { stamp: false, reason: 'demo_truck' }
  if (CANCELLED.has(String(o.status ?? ''))) return { stamp: false, reason: 'cancelled' }
  if (o.status !== 'collected') return { stamp: false, reason: 'not_collected' }
  if (!o.collectedAt || Number.isNaN(Date.parse(o.collectedAt))) return { stamp: false, reason: 'no_time' }
  if (Date.parse(o.collectedAt) < Date.parse(s.enabledAt)) return { stamp: false, reason: 'before_enabled' }
  const completedAt = completedAtOf(o) ?? o.collectedAt
  if (nowIso && Date.parse(completedAt) > Date.parse(nowIso)) return { stamp: false, reason: 'not_delivered_yet' }   // loyalty-2: out for delivery, not yet due
  const contact = contactOf(o.customerEmail, o.customerPhone, o.country)
  if (!contact.email && !contact.phone) return { stamp: false, reason: 'no_email' }   // loyalty-3: no email AND no usable phone
  if (!(Number(o.total) > 0)) return { stamp: false, reason: 'zero_total' }
  if (o.testMode) return { stamp: false, reason: 'test_mode' }
  if (fullyRefunded(o)) return { stamp: false, reason: 'refunded' }
  const keys = keysOfContact(o.truckId, contact)
  return { stamp: true, customerKey: (keys.emailKey ?? keys.phoneKey)!, keys, stampedAt: completedAt }
}

/** Should a stamped order lose its stamp? 'cancelled' (cancelled or rejected), 'refunded' (fully), or null (it stands). */
export function reversalOf(o: Pick<StampOrder, 'status' | 'paymentStatus' | 'chargedMinor' | 'refundedMinor'>): 'cancelled' | 'refunded' | null {
  if (CANCELLED.has(String(o.status ?? ''))) return 'cancelled'
  if (fullyRefunded(o)) return 'refunded'
  return null
}

// ── settings ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
export type SettingsProblem =
  | 'stamps_required' | 'reward_type' | 'reward_menu_item' | 'reward_amount' | 'reward_label' | 'reward_expires_days' | 'enabled_without_reward'
  | 'reward_expiry' | 'stamp_style' | 'reward_cap'
export type SettingsInput = Partial<Pick<LoyaltySettings, 'enabled' | 'stampsRequired' | 'rewardType' | 'rewardMenuItemId' | 'rewardCategoryIds' | 'rewardItemIds' | 'rewardCapMinor' | 'rewardAmountMinor' | 'rewardLabel' | 'rewardExpiresDays' | 'rewardExpiry' | 'stampStyle'>>
/** At most this many categories / items on one reward (a menu's worth; the picker never gets near it). */
export const SCOPE_MAX = 500
const ids = (v: unknown): string[] | null => Array.isArray(v) && v.length <= SCOPE_MAX && v.every(x => typeof x === 'string' && /^[0-9a-f-]{36}$/i.test(x)) ? [...new Set(v as string[])] : null

const int = (v: unknown): number | null => (typeof v === 'number' && Number.isSafeInteger(v) ? v : null)

/** A settings change applied over the current settings (or the defaults), validated as the table's CHECKs are — plus every reward
 *  category and item must be this truck's (`itemBelongs`, asked of each id). `enabledAt` is set when loyalty is switched ON (every time).
 *  loyalty-rewards-1: a free item needs at least one category or item ticked; an old `rewardMenuItemId` input is read as one item. */
export function nextSettings(truckId: string, current: LoyaltySettings | null, input: SettingsInput, nowIso: string, itemBelongs: (id: string) => boolean):
  { ok: true; value: LoyaltySettings } | { ok: false; problems: SettingsProblem[] } {
  const base: LoyaltySettings = current ?? { truckId, enabled: false, enabledAt: null, stampsRequired: STAMPS_DEFAULT, rewardType: null, rewardMenuItemId: null,
    rewardCategoryIds: [], rewardItemIds: [], rewardCapMinor: null, rewardAmountMinor: null, rewardLabel: null, rewardExpiresDays: null, rewardExpiry: DEFAULT_EXPIRY, stampStyle: null }
  const v: LoyaltySettings = { ...base, rewardCategoryIds: base.rewardCategoryIds ?? [], rewardItemIds: base.rewardItemIds ?? [], rewardCapMinor: base.rewardCapMinor ?? null, ...Object.fromEntries(Object.entries(input).filter(([, x]) => x !== undefined)), truckId }
  // an old single-dish input (or setting) is a list of one; a new list replaces the old dish
  if (input.rewardMenuItemId && input.rewardCategoryIds === undefined && input.rewardItemIds === undefined) { v.rewardCategoryIds = []; v.rewardItemIds = [input.rewardMenuItemId] }
  if (input.rewardCategoryIds !== undefined || input.rewardItemIds !== undefined) v.rewardMenuItemId = null
  const problems: SettingsProblem[] = []
  const stamps = int(v.stampsRequired)
  if (stamps === null || stamps < STAMPS_MIN || stamps > STAMPS_MAX) problems.push('stamps_required')
  if (v.rewardType !== null && v.rewardType !== 'free_item' && v.rewardType !== 'amount_off') problems.push('reward_type')
  if (v.rewardType === 'free_item') {
    const cats = ids(v.rewardCategoryIds), items = ids(v.rewardItemIds)
    if (!cats || !items) problems.push('reward_menu_item')
    else {
      v.rewardCategoryIds = cats; v.rewardItemIds = items
      if (v.rewardMenuItemId && !cats.length && !items.length) v.rewardItemIds = [v.rewardMenuItemId]
      const all = [...v.rewardCategoryIds, ...v.rewardItemIds]
      if (!all.length || !all.every(id => itemBelongs(id))) problems.push('reward_menu_item')
    }
    if (v.rewardCapMinor !== null) { const c = int(v.rewardCapMinor); if (c === null || c < 1 || c > AMOUNT_MAX_MINOR) problems.push('reward_cap') }
    v.rewardAmountMinor = null
  } else if (v.rewardType === 'amount_off') {
    const a = int(v.rewardAmountMinor)
    if (a === null || a < 1 || a > AMOUNT_MAX_MINOR) problems.push('reward_amount')
    v.rewardMenuItemId = null; v.rewardCategoryIds = []; v.rewardItemIds = []; v.rewardCapMinor = null
  } else {
    v.rewardMenuItemId = null; v.rewardAmountMinor = null; v.rewardCategoryIds = []; v.rewardItemIds = []; v.rewardCapMinor = null
  }
  if (v.rewardLabel !== null) {
    const l = typeof v.rewardLabel === 'string' ? v.rewardLabel.trim() : ''
    if (!l || l.length > LABEL_MAX) problems.push('reward_label'); else v.rewardLabel = l
  }
  if (v.rewardExpiresDays !== null) { const d = int(v.rewardExpiresDays); if (d === null || d < 1 || d > EXPIRES_MAX_DAYS) problems.push('reward_expires_days') }
  if (!(EXPIRIES as readonly string[]).includes(v.rewardExpiry)) problems.push('reward_expiry')
  // stamps-colour-1: an old food icon sent by a stale page is saved as 'emoji' (only the five new values are ever saved)
  if (v.stampStyle !== null) { const st = stampStyleOf(v.stampStyle); if (!st) problems.push('stamp_style'); else v.stampStyle = st }
  if (v.enabled === true && v.rewardType === null) problems.push('enabled_without_reward')
  if (v.enabled === true && v.rewardType !== null && !v.rewardLabel && !problems.includes('reward_label')) problems.push('reward_label')   // loyalty-2: customers see these words
  if (problems.length) return { ok: false, problems }
  v.enabled = v.enabled === true
  if (v.enabled && !base.enabled) v.enabledAt = nowIso      // switched on now: only orders collected from here earn stamps
  return { ok: true, value: v }
}

// ── rewards ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
export interface Reward { id: string; cardId: string; earnedAt: string; expiresAt: string | null; redeemedAt: string | null; voidedAt: string | null
  /** loyalty-2: the terms copied when it was earned (null on a loyalty-1 reward: the truck's settings then apply), and a checkout's hold. */
  terms?: RewardTerms | null
  claimedAt?: string | null
  claimRef?: string | null
}
/** What an earned reward gives — fixed when it is earned. `valueMinor` is the highest price of any item it covered then (the money-off
 *  amount if nothing it covers is left on the menu). loyalty-rewards-1: the categories, items and cap (absent on a loyalty-2 reward,
 *  whose one dish — `menuItemId` — reads as a list of one, lib/loyalty/free-item.ts scopeOfTerms). */
export interface RewardTerms { type: RewardType; menuItemId: string | null; itemName: string | null; amountMinor: number | null; valueMinor: number | null; label: string
  categoryIds?: string[]; itemIds?: string[]; capMinor?: number | null }
export const CLAIM_MINUTES = 30
/** Held by another checkout right now? */
export const heldElsewhere = (r: Pick<Reward, 'claimedAt' | 'claimRef'>, ref: string | null, nowIso: string): boolean =>
  !!r.claimedAt && Date.parse(r.claimedAt) > Date.parse(nowIso) - CLAIM_MINUTES * 60_000 && r.claimRef !== ref
/** A reward the customer can still use: not redeemed, not voided, not expired. */
export const isAvailable = (r: Reward, nowIso: string): boolean =>
  !r.redeemedAt && !r.voidedAt && (!r.expiresAt || Date.parse(r.expiresAt) > Date.parse(nowIso))
