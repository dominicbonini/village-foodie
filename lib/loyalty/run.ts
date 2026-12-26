// lib/loyalty/run.ts — loyalty-1 (5 November 2026, docs/loyalty-1-report.md): THE STAMPING JOB (app/api/cron/loyalty-stamps, every
// 10 minutes) and THE BACKFILL (written, never called — whether past orders count is Dominic's decision at launch).
//
// 🔴 OFF UNLESS THE GLOBAL SWITCH IS ON: platform_switches.loyalty_enabled (false). It is read FIRST and, while it is false, the job
// returns before reading anything else.
// It ONLY READS orders and their payment rows; it writes only the loyalty tables, and stamps, reversals, restores and redemptions only
// through the atomic database functions (migrations 20261073 and 20261186), so it is safe to run twice or in parallel.
//
// loyalty-2 (25 December 2026, docs/loyalty-2-report.md):
//   1 · NEW STAMPS only for a truck whose switch is on AND whose plan has 'loyalty' (Pro / Unlimited): switching off or downgrading
//       pauses earning, nothing else. One stamp per customer per visit (the event; else the truck-local day). A delivery counts once
//       its promised time has passed (completedAtOf). The reward copies the terms of the day.
//   2 · REVERSALS for every truck that has used loyalty (on or off): a cancelled or fully refunded order loses its stamp.
//   3 · RESTORES: a reward redeemed on an order that is now cancelled or fully refunded comes back (a partial refund changes nothing).
//   4 · THE REWARD-READY EMAIL, one per reward, never between 21:00 and 08:00 on the truck's clock (held to 08:00), sent to the
//       address on the order that earned it — read at send time, never stored by loyalty. No address any more → skipped.
import { REVERSAL_LOOKBACK_DAYS, STAMP_LOOKBACK_DAYS, completedAtOf, reversalOf, stampDecision, visitKeyOf, type LoyaltySettings, type RewardTerms, type StampOrder } from './model'
import { inQuietHours, outOfQuietHours } from '@/lib/reviews/model'
import type { CardKeys } from './keys'

export interface LoyaltyTruck {
  settings: LoyaltySettings
  active: boolean
  /** The truck's plan has 'loyalty' (lib/features.ts, via truckCan). */
  planAllows: boolean
  timeZone: string
  /** loyalty-3: the truck's country — a phone number written nationally is read in it. */
  country?: string | null
  /** Today's reward terms (the dish's name and price filled in), or null when the reward is not set up. */
  terms: RewardTerms | null
}
export type ApplyResult = { result: 'stamped' | 'duplicate' | 'wrong_truck' | 'same_visit'; cardId: string | null; stamps: number | null; rewardId: string | null
  /** loyalty-3: the order's email and phone were on two different cards (the email's card was used, nothing merged). */
  split?: boolean }
export type ReverseResult = { result: 'reversed' | 'already_reversed' | 'no_stamp'; cardId: string | null; stamps: number | null; voidedRewardId: string | null }
type Facts = Pick<StampOrder, 'status' | 'paymentStatus' | 'chargedMinor' | 'refundedMinor'>

/** A reward whose ready email is due: who to write to is read from the order that earned it, at send time. */
export interface DueNotice {
  rewardId: string
  truckId: string
  truckName: string
  replyTo: string | null
  timeZone: string
  label: string
  expiresAt: string | null
  attempts: number
  /** The earning order's address and language (its country's locale); null when the order is gone or anonymised. */
  to: string | null
  locale: string
  /** Still usable (not redeemed, voided or expired)? */
  usable: boolean
}
export type NoticeSend = (n: DueNotice) => Promise<{ sent: boolean; reason?: string }>

export interface LoyaltyJobStore {
  globalEnabled(): Promise<boolean>
  /** Every truck with loyalty settings (switched on or off), with its plan check, clock and today's terms. */
  loyaltyTrucks(): Promise<LoyaltyTruck[]>
  /** The truck's collected orders with a customer email, collected at or after `sinceIso` (and before `untilIso` when given), that have
   *  no stamp yet — with their payment facts (test mode, charged, refunded). */
  unstampedCollectedOrders(truckId: string, sinceIso: string, untilIso?: string | null): Promise<StampOrder[]>
  /** The truck's stamps still standing, stamped at or after `sinceIso`, with their orders' current facts. */
  standingStamps(truckId: string, sinceIso: string): Promise<{ orderKey: string; order: Facts | null }[]>
  /** The truck's rewards redeemed at or after `sinceIso`, with the redeeming order's current facts. */
  redeemedRewards(truckId: string, sinceIso: string): Promise<{ orderKey: string; order: Facts | null }[]>
  applyStamp(a: { truckId: string; customerKey: string; keys: CardKeys; orderKey: string; visitKey: string; stampedAt: string; stampsRequired: number;
    settings: LoyaltySettings; terms: RewardTerms; notifyDueAt: string; nowIso: string }): Promise<ApplyResult>
  reverseStamp(a: { orderKey: string; reason: 'cancelled' | 'refunded'; nowIso: string }): Promise<ReverseResult>
  restoreReward(a: { orderKey: string; nowIso: string }): Promise<'restored' | 'none'>
  /** Rewards whose ready email is due (notify_due_at ≤ now, not yet notified), oldest first, at most `limit`. */
  dueNotices(nowIso: string, limit: number): Promise<DueNotice[]>
  /** Record the outcome; `retryAt` keeps it queued (held for the night, or a failed send). */
  markNotice(a: { rewardId: string; status: 'sent' | 'skipped' | 'failed' | null; nowIso: string; retryAt?: string | null; attempts: number }): Promise<void>
}
export type LoyaltyJobDeps = { now: () => Date; isDemo: (truckId: string) => boolean; send?: NoticeSend }
export type LoyaltyRunResult = {
  enabled: boolean; trucks: number; stamped: number; duplicates: number; sameVisit: number; rewards: number; reversed: number; voided: number
  restored: number; notified: number; held: number; noticeSkipped: number; noticeFailed: number; skipped: Record<string, number>
}

export const NOTICE_MAX_ATTEMPTS = 3
export const NOTICE_BATCH = 100
const daysAgo = (now: Date, d: number) => new Date(now.getTime() - d * 86_400_000).toISOString()

export async function runLoyaltyStamps(store: LoyaltyJobStore, deps: LoyaltyJobDeps): Promise<LoyaltyRunResult> {
  const r: LoyaltyRunResult = { enabled: false, trucks: 0, stamped: 0, duplicates: 0, sameVisit: 0, rewards: 0, reversed: 0, voided: 0, restored: 0, notified: 0, held: 0, noticeSkipped: 0, noticeFailed: 0, skipped: {} }
  if (!(await store.globalEnabled())) return r          // ← the only read while the global switch is off
  r.enabled = true
  const now = deps.now(), nowIso = now.toISOString()
  for (const t of await store.loyaltyTrucks()) {
    const s = t.settings
    if (!t.active || deps.isDemo(s.truckId)) continue
    // 1 · new stamps: switched on, on a plan with loyalty, with a reward set up
    if (s.enabled && s.enabledAt && t.planAllows && t.terms) {
      r.trucks++
      const since = new Date(Math.max(Date.parse(s.enabledAt), Date.parse(daysAgo(now, STAMP_LOOKBACK_DAYS)))).toISOString()
      await stampOrders(store, t, await store.unstampedCollectedOrders(s.truckId, since), deps, nowIso, r)
    } else if (s.enabled && !t.planAllows) {
      r.skipped.plan = (r.skipped.plan ?? 0) + 1
    }
    // 2 · reversals: stamped orders since cancelled or fully refunded (on or off: a stamp must not outlive its order)
    for (const st of await store.standingStamps(s.truckId, daysAgo(now, REVERSAL_LOOKBACK_DAYS))) {
      const why = st.order ? reversalOf(st.order) : null
      if (!why) continue
      const x = await store.reverseStamp({ orderKey: st.orderKey, reason: why, nowIso })
      if (x.result === 'reversed') { r.reversed++; if (x.voidedRewardId) r.voided++ }
    }
    // 3 · restores: a reward used on an order since cancelled or fully refunded comes back
    for (const rd of await store.redeemedRewards(s.truckId, daysAgo(now, REVERSAL_LOOKBACK_DAYS))) {
      if (!rd.order || !reversalOf(rd.order)) continue
      if ((await store.restoreReward({ orderKey: rd.orderKey, nowIso })) === 'restored') r.restored++
    }
  }
  // 4 · reward-ready emails
  if (deps.send) await sendNotices(store, deps.send, nowIso, r)
  return r
}

async function stampOrders(store: LoyaltyJobStore, t: LoyaltyTruck, orders: StampOrder[], deps: LoyaltyJobDeps, nowIso: string, r: LoyaltyRunResult) {
  const s = t.settings
  const sorted = [...orders].sort((a, b) => String(completedAtOf(a) ?? '').localeCompare(String(completedAtOf(b) ?? '')))
  for (const o of sorted) {
    const d = stampDecision({ ...o, country: o.country ?? t.country ?? 'GB' }, s, deps.isDemo, nowIso)   // loyalty-3: the truck's country reads a phone
    if (!d.stamp) { r.skipped[d.reason] = (r.skipped[d.reason] ?? 0) + 1; continue }
    const x = await store.applyStamp({ truckId: s.truckId, customerKey: d.customerKey, keys: d.keys, orderKey: o.orderKey, visitKey: visitKeyOf(o.eventId, d.stampedAt, t.timeZone),
      stampedAt: d.stampedAt, stampsRequired: s.stampsRequired, settings: s, terms: t.terms!, notifyDueAt: outOfQuietHours(nowIso, t.timeZone), nowIso })
    if (x.result === 'stamped') { r.stamped++; if (x.rewardId) r.rewards++ }
    else if (x.result === 'duplicate') r.duplicates++
    else if (x.result === 'same_visit') r.sameVisit++
    else r.skipped[x.result] = (r.skipped[x.result] ?? 0) + 1
  }
}

async function sendNotices(store: LoyaltyJobStore, send: NoticeSend, nowIso: string, r: LoyaltyRunResult) {
  for (const n of await store.dueNotices(nowIso, NOTICE_BATCH)) {
    if (!n.usable || !n.to) { await store.markNotice({ rewardId: n.rewardId, status: 'skipped', nowIso, attempts: n.attempts }); r.noticeSkipped++; continue }
    if (inQuietHours(nowIso, n.timeZone)) {          // re-checked at send time: a run that lands in the night holds it to 08:00
      await store.markNotice({ rewardId: n.rewardId, status: null, nowIso, retryAt: outOfQuietHours(nowIso, n.timeZone), attempts: n.attempts }); r.held++; continue
    }
    const res = await send(n)
    const attempts = n.attempts + 1
    if (res.sent) { await store.markNotice({ rewardId: n.rewardId, status: 'sent', nowIso, attempts }); r.notified++ }
    else if (attempts >= NOTICE_MAX_ATTEMPTS) { await store.markNotice({ rewardId: n.rewardId, status: 'failed', nowIso, attempts }); r.noticeFailed++ }
    else await store.markNotice({ rewardId: n.rewardId, status: null, nowIso, retryAt: new Date(Date.parse(nowIso) + 30 * 60_000).toISOString(), attempts })
  }
}

/**
 * ⛔ WRITTEN, NOT CALLED (Dominic's launch decision). Stamps a truck's PAST collected orders, under the same rules as the job — except
 * that orders collected BEFORE the truck switched loyalty on are included (that is the point of a backfill), from `fromIso` (default:
 * every order) up to the moment loyalty was switched on. Dry run by default: it reports what it would stamp and writes nothing.
 * Idempotent like the job (a stamp is unique per order and per visit), so it can be stopped and run again.
 */
export async function backfillTruckLoyalty(store: LoyaltyJobStore & { loyaltyTruck(truckId: string): Promise<LoyaltyTruck | null> }, deps: LoyaltyJobDeps,
  truckId: string, opts: { fromIso?: string | null; dryRun?: boolean } = {}): Promise<{ wouldStamp: number; stamped: number; duplicates: number; rewards: number; skipped: Record<string, number> } | { refused: 'loyalty_off' | 'demo_truck' }> {
  const t = await store.loyaltyTruck(truckId)
  const s = t?.settings
  if (!t || !s || !s.enabled || !s.enabledAt || !t.terms) return { refused: 'loyalty_off' }
  if (deps.isDemo(truckId)) return { refused: 'demo_truck' }
  const nowIso = deps.now().toISOString()
  const orders = await store.unstampedCollectedOrders(truckId, opts.fromIso ?? '1970-01-01T00:00:00.000Z', s.enabledAt)
  // The job's rule with the "after switched on" condition lifted: judged as though loyalty had been on since the dawn of time.
  const asIfAlwaysOn: LoyaltyTruck = { ...t, settings: { ...s, enabledAt: '1970-01-01T00:00:00.000Z' } }
  const r = { wouldStamp: 0, stamped: 0, duplicates: 0, sameVisit: 0, rewards: 0, reversed: 0, voided: 0, restored: 0, notified: 0, held: 0, noticeSkipped: 0, noticeFailed: 0, enabled: true, trucks: 1, skipped: {} as Record<string, number> }
  const eligible = orders.filter(o => {
    const d = stampDecision({ ...o, country: o.country ?? t.country ?? 'GB' }, asIfAlwaysOn.settings, deps.isDemo, nowIso)
    if (!d.stamp) r.skipped[d.reason] = (r.skipped[d.reason] ?? 0) + 1
    return d.stamp
  })
  r.wouldStamp = eligible.length
  if (opts.dryRun !== false) return { wouldStamp: r.wouldStamp, stamped: 0, duplicates: 0, rewards: 0, skipped: r.skipped }
  await stampOrders(store, asIfAlwaysOn, eligible, deps, nowIso, r)
  return { wouldStamp: r.wouldStamp, stamped: r.stamped, duplicates: r.duplicates, rewards: r.rewards, skipped: r.skipped }
}
