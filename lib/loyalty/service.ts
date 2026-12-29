// lib/loyalty/service.ts — loyalty-1 (5 November 2026, docs/loyalty-1-report.md): THE SERVER FUNCTIONS; wired by loyalty-2
// (25 December 2026, docs/loyalty-2-report.md):
//   readyReward(truckId, email)       → the checkout's ONLY question: a reward ready to use now, or null. Never the stamp count, never
//                                       whether a card exists (a customer with stamps but no reward gets the same null as a stranger).
//   cardForOrder(order)               → the order confirmation's card (stamps, how many to go, a ready reward, "already got a stamp for
//                                       this visit"): only for the order's own address, reached through the order's own link.
//   claimReward / releaseClaim / redeemReward → hold a reward for one checkout, then redeem it against the placed order (atomic in the
//                                       database: a reward is used once; one reward per order).
//   openRewardsForItem               → how many unexpired earned rewards name a dish (the menu's delete block).
//   readSettings / writeSettings     → a truck's settings, validated (lib/loyalty/model.ts nextSettings).
// The email is never stored: it is normalised and hashed with the truck id (the same key reviews use), then thrown away.
import { heldElsewhere, isAvailable, nextSettings, progressOf, type LoyaltySettings, type Reward, type RewardTerms, type SettingsInput, type SettingsProblem } from './model'
import { hasKey, type CardKeys } from './keys'
// loyalty-3 (26 December 2026, docs/loyalty-3-report.md): every lookup takes the card's KEYS (the email's and/or the phone's keyed
// hashes, lib/loyalty/keys.ts) instead of an email: the card is the email's, else the phone's.

export type RedeemResult = 'redeemed' | 'already_redeemed_here' | 'not_found' | 'already_redeemed' | 'voided' | 'expired' | 'wrong_order' | 'order_used' | 'claimed_elsewhere'
export type ClaimResult = 'claimed' | 'not_found' | 'already_redeemed' | 'voided' | 'expired' | 'claimed_elsewhere'
export interface LoyaltyServiceStore {
  settings(truckId: string): Promise<LoyaltySettings | null>
  saveSettings(s: LoyaltySettings, updatedBy: string | null): Promise<void>
  menuItemBelongs(truckId: string, itemId: string): Promise<boolean>
  card(truckId: string, keys: CardKeys): Promise<{ id: string; stamps: number; lifetimeStamps: number; target?: number | null } | null>
  rewards(cardId: string): Promise<Reward[]>
  redeem(a: { rewardId: string; orderKey: string; nowIso: string; ref?: string | null }): Promise<RedeemResult>
  claim(a: { rewardId: string; ref: string; nowIso: string }): Promise<ClaimResult>
  release(a: { rewardId: string; ref: string }): Promise<void>
  reward(rewardId: string): Promise<(Reward & { truckId: string }) | null>
  openRewardsForItem(truckId: string, itemId: string, nowIso: string): Promise<number>
  visitStamped(cardId: string, visitKey: string, exceptOrderKey: string): Promise<boolean>
  orderStamped(orderKey: string): Promise<boolean>
}

export interface LoyaltyCardView {
  stamps: number
  stampsRequired: number
  lifetimeStamps: number
  rewards: Pick<Reward, 'id' | 'earnedAt' | 'expiresAt'>[]
}

/** The terms a reward gives: its own (loyalty-2), else — a loyalty-1 reward earned before terms were copied — the truck's settings. */
export function termsFor(r: Pick<Reward, 'terms'>, s: LoyaltySettings | null): RewardTerms | null {
  if (r.terms) return r.terms
  if (!s?.rewardType || !s.rewardLabel) return null
  return { type: s.rewardType, menuItemId: s.rewardMenuItemId, itemName: null, amountMinor: s.rewardAmountMinor, valueMinor: null, label: s.rewardLabel,
    categoryIds: s.rewardCategoryIds ?? [], itemIds: s.rewardItemIds ?? [], capMinor: s.rewardCapMinor ?? null }
}

/** The customer's card at this truck, or null: no usable email, loyalty not set up, or no card yet. */
export async function getLoyaltyCard(store: LoyaltyServiceStore, truckId: string, keys: CardKeys, now: Date = new Date()): Promise<LoyaltyCardView | null> {
  if (!hasKey(keys)) return null
  const [settings, card] = await Promise.all([store.settings(truckId), store.card(truckId, keys)])
  if (!settings || !card) return null
  const nowIso = now.toISOString()
  const rewards = (await store.rewards(card.id)).filter(r => isAvailable(r, nowIso)).sort((a, b) => a.earnedAt.localeCompare(b.earnedAt))
  return { stamps: card.stamps, stampsRequired: settings.stampsRequired, lifetimeStamps: card.lifetimeStamps, rewards: rewards.map(r => ({ id: r.id, earnedAt: r.earnedAt, expiresAt: r.expiresAt })) }
}

export interface ReadyReward { rewardId: string; terms: RewardTerms; expiresAt: string | null }

/**
 * The reward a customer can use at checkout now — the one that runs out first (no expiry last), not held by another checkout — or
 * null. Works whether the truck's switch is on or off, and on any plan: earned rewards can always be used (Dominic: switching off
 * or downgrading pauses earning only). `ref` is this checkout's claim reference (its own hold does not hide the reward).
 */
export async function readyReward(store: LoyaltyServiceStore, truckId: string, keys: CardKeys, now: Date = new Date(), ref: string | null = null): Promise<ReadyReward | null> {
  if (!hasKey(keys)) return null
  const card = await store.card(truckId, keys)
  if (!card) return null
  const nowIso = now.toISOString()
  const usable = (await store.rewards(card.id)).filter(r => isAvailable(r, nowIso) && !heldElsewhere(r, ref, nowIso))
  if (!usable.length) return null
  usable.sort((a, b) => (a.expiresAt ?? '9999').localeCompare(b.expiresAt ?? '9999') || a.earnedAt.localeCompare(b.earnedAt))
  const settings = usable.some(r => !r.terms) ? await store.settings(truckId) : null
  for (const r of usable) {
    const terms = termsFor(r, settings)
    if (terms) return { rewardId: r.id, terms, expiresAt: r.expiresAt }
  }
  return null
}

export interface OrderCardView {
  stamps: number
  target: number
  left: number
  /** This visit already earned a stamp on another order ("You've already got a stamp for this visit."). */
  alreadyThisVisit: boolean
  /** This order's own stamp is in. */
  stampedThisOrder: boolean
  /** A reward ready to use, by its words. */
  ready: { label: string; expiresAt: string | null } | null
}

/** The order confirmation's stamp card for the order's own address. Null when there is no address. A customer with no card yet sees
 *  an empty card (0 stamps). */
export async function cardForOrder(store: LoyaltyServiceStore, args: { truckId: string; keys: CardKeys; orderKey: string; visitKey: string | null; settings: LoyaltySettings; now?: Date }): Promise<OrderCardView | null> {
  if (!hasKey(args.keys)) return null
  const nowIso = (args.now ?? new Date()).toISOString()
  const card = await store.card(args.truckId, args.keys)
  if (!card) {
    const p = progressOf(0, null, args.settings.stampsRequired)
    return { stamps: 0, target: p.target, left: p.target, alreadyThisVisit: false, stampedThisOrder: false, ready: null }
  }
  const [rewards, stampedThisOrder, other] = await Promise.all([
    store.rewards(card.id),
    store.orderStamped(args.orderKey),
    args.visitKey ? store.visitStamped(card.id, args.visitKey, args.orderKey) : Promise.resolve(false),
  ])
  const usable = rewards.filter(r => isAvailable(r, nowIso)).sort((a, b) => (a.expiresAt ?? '9999').localeCompare(b.expiresAt ?? '9999'))
  const first = usable.map(r => ({ r, t: termsFor(r, args.settings) })).find(x => x.t)
  const p = progressOf(card.stamps, card.target ?? null, args.settings.stampsRequired)
  return { stamps: p.stamps, target: p.target, left: p.left, alreadyThisVisit: !stampedThisOrder && other, stampedThisOrder,
    ready: first ? { label: first.t!.label, expiresAt: first.r.expiresAt } : null }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Hold a reward for one checkout (30 minutes). */
export async function claimReward(store: LoyaltyServiceStore, rewardId: string, ref: string, now: Date = new Date()): Promise<ClaimResult> {
  if (!UUID.test(rewardId)) return 'not_found'
  return store.claim({ rewardId, ref, nowIso: now.toISOString() })
}
export async function releaseClaim(store: LoyaltyServiceStore, rewardId: string, ref: string): Promise<void> {
  if (UUID.test(rewardId)) await store.release({ rewardId, ref })
}

/** Redeem a reward against an order (atomic and idempotent in the database). `ref` = the checkout's claim. */
export async function redeemReward(store: LoyaltyServiceStore, rewardId: string, orderKey: string, now: Date = new Date(), ref: string | null = null): Promise<RedeemResult> {
  if (!UUID.test(rewardId)) return 'not_found'
  if (!UUID.test(orderKey)) return 'wrong_order'
  return store.redeem({ rewardId, orderKey, nowIso: now.toISOString(), ref })
}

/** How many customers hold an unexpired, unused reward for this dish (the menu's delete block). */
export async function openRewardsForItem(store: LoyaltyServiceStore, truckId: string, itemId: string, now: Date = new Date()): Promise<number> {
  if (!UUID.test(itemId)) return 0
  return store.openRewardsForItem(truckId, itemId, now.toISOString())
}

export async function readSettings(store: LoyaltyServiceStore, truckId: string): Promise<LoyaltySettings | null> {
  return store.settings(truckId)
}

/** Validate and save a settings change. Refusals name the field (`problems`), and nothing is written. */
export async function writeSettings(store: LoyaltyServiceStore, truckId: string, input: SettingsInput, updatedBy: string | null, now: Date = new Date()):
  Promise<{ ok: true; settings: LoyaltySettings } | { ok: false; problems: SettingsProblem[] }> {
  const current = await store.settings(truckId)
  // loyalty-rewards-1: every category and item the free item would cover must be this truck's (asked once each)
  const listed = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string').slice(0, 600) : [])
  const wanted = new Set<string>([
    ...(input.rewardMenuItemId ? [input.rewardMenuItemId] : []),
    ...(input.rewardCategoryIds !== undefined ? listed(input.rewardCategoryIds) : current?.rewardCategoryIds ?? []),
    ...(input.rewardItemIds !== undefined ? listed(input.rewardItemIds) : current?.rewardItemIds ?? []),
    ...(current?.rewardMenuItemId ? [current.rewardMenuItemId] : []),
  ])
  const ok = new Set<string>()
  await Promise.all([...wanted].filter(id => /^[0-9a-f-]{36}$/i.test(id)).map(async id => { if (await store.menuItemBelongs(truckId, id)) ok.add(id) }))
  const r = nextSettings(truckId, current, input, now.toISOString(), id => ok.has(id))
  if (!r.ok) return r
  await store.saveSettings(r.value, updatedBy)
  return { ok: true, settings: r.value }
}
