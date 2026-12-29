// lib/loyalty/store.ts — loyalty-1 (5 November 2026, docs/loyalty-1-report.md): the loyalty job's and server functions' reads and
// writes against Supabase (service role). An in-memory twin stands in for it in scripts/loyalty-1.cjs.
// 🔴 READS ONLY from orders and order_payments. Writes only the loyalty tables: settings directly; stamps, reversals and redemptions
// ONLY through the three atomic database functions (migration 20261073), which lock the card's row.
// A failed read THROWS (the job then stops; its next run retries) — except the global switch, which reads as OFF when it can't be read.
import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
// loyalty-2 (25 December 2026): every truck with settings (not only those switched on — reversals and restores still run), the plan
// check, the visit key and the reward's terms (loyalty_apply_stamp_2), restores, the checkout claim, the reward-ready queue.
import { stampStyleOf } from './stamp-emoji'
import { expiryOf, type LoyaltySettings, type Reward, type RewardTerms, type RewardType, type StampOrder } from './model'
import type { ApplyResult, DueNotice, LoyaltyJobStore, LoyaltyTruck, ReverseResult } from './run'
import type { ClaimResult, LoyaltyServiceStore, RedeemResult } from './service'
import { NETTING_COLUMNS, netted } from '@/lib/payments/reversals'   // till-pack-2
import { truckCan } from '@/lib/plans'
import { getPlanCatalog } from '@/lib/plans-server'
import { truckTimeZone } from '@/lib/truck-time'
import { getCountrySettings } from '@/lib/country-settings'
import { toMinor } from '@/lib/order-repricing'
import { coveredDishes, highestPriceMinor, type ScopeDish } from './free-item'

type Row = Record<string, unknown>
const s = (v: unknown) => (typeof v === 'string' ? v : null)
const n = (v: unknown) => (typeof v === 'number' ? v : v === null || v === undefined || v === '' ? null : Number(v))
const PAGE = 1000, CHUNK = 200
const ORDER_COLS = 'order_key, truck_id, status, collected_at, customer_email, customer_phone, total, payment_status, event_id, order_type, delivery_due_at'   // loyalty-3: + customer_phone
const REWARD_COLS = 'id, card_id, earned_at, expires_at, redeemed_at, voided_at, claimed_at, claim_ref, reward_type, reward_menu_item_id, reward_item_name, reward_amount_minor, reward_value_minor, reward_label, reward_category_ids, reward_item_ids, reward_cap_minor'
// loyalty-rewards-1: the categories, items and cap of a free item (settings and earned rewards); an old single dish is a list of one.
const idList = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && !!x).map(String) : [])

export const settingsOf = (r: Row): LoyaltySettings => ({
  truckId: String(r.truck_id), enabled: r.enabled === true, enabledAt: s(r.enabled_at), stampsRequired: Number(r.stamps_required ?? 8),
  rewardType: r.reward_type === 'free_item' || r.reward_type === 'amount_off' ? r.reward_type : null, rewardMenuItemId: s(r.reward_menu_item_id),
  rewardCategoryIds: idList(r.reward_category_ids),
  rewardItemIds: idList(r.reward_item_ids).length || idList(r.reward_category_ids).length || !s(r.reward_menu_item_id) ? idList(r.reward_item_ids) : [String(r.reward_menu_item_id)],
  rewardCapMinor: n(r.reward_cap_minor), rewardLastValueMinor: n(r.reward_last_value_minor),
  rewardAmountMinor: n(r.reward_amount_minor), rewardLabel: s(r.reward_label), rewardExpiresDays: n(r.reward_expires_days),
  rewardExpiry: expiryOf(r.reward_expiry), stampStyle: stampStyleOf(r.stamp_style),   // stamps-colour-1: an old food icon reads as 'emoji'
})
/** loyalty-rewards-2: the price a free item copies when nothing it covers is on the menu: the last known highest price, else the cap,
 *  else null (never a price seen). Brief §A; migration 20261196's loyalty_apply_stamp_5 / loyalty_manual_stamp_3 apply the same rule. */
export const lastKnownValue = (s: Pick<LoyaltySettings, 'rewardLastValueMinor' | 'rewardCapMinor'>): number | null =>
  typeof s.rewardLastValueMinor === 'number' && s.rewardLastValueMinor >= 0 ? s.rewardLastValueMinor
    : typeof s.rewardCapMinor === 'number' && s.rewardCapMinor > 0 ? s.rewardCapMinor : null
export const termsOfRow = (r: Row): RewardTerms | null => (r.reward_type === 'free_item' || r.reward_type === 'amount_off')
  ? { type: r.reward_type as RewardType, menuItemId: s(r.reward_menu_item_id), itemName: s(r.reward_item_name), amountMinor: n(r.reward_amount_minor), valueMinor: n(r.reward_value_minor), label: s(r.reward_label) ?? '',
      categoryIds: idList(r.reward_category_ids), itemIds: idList(r.reward_item_ids), capMinor: n(r.reward_cap_minor) }
  : null
export const rewardOf = (r: Row): Reward => ({ id: String(r.id), cardId: String(r.card_id), earnedAt: String(r.earned_at), expiresAt: s(r.expires_at),
  redeemedAt: s(r.redeemed_at), voidedAt: s(r.voided_at), claimedAt: s(r.claimed_at), claimRef: s(r.claim_ref), terms: termsOfRow(r) })
const rowOf = (v: LoyaltySettings, updatedBy: string | null): Row => ({
  truck_id: v.truckId, enabled: v.enabled, enabled_at: v.enabledAt, stamps_required: v.stampsRequired, reward_type: v.rewardType,
  reward_menu_item_id: v.rewardMenuItemId, reward_amount_minor: v.rewardAmountMinor,
  reward_category_ids: v.rewardCategoryIds ?? [], reward_item_ids: v.rewardItemIds ?? [], reward_cap_minor: v.rewardCapMinor ?? null, reward_label: v.rewardLabel, reward_expires_days: v.rewardExpiresDays,
  reward_expiry: v.rewardExpiry, stamp_style: v.stampStyle,
  updated_at: new Date().toISOString(), updated_by: updatedBy,
})
const chunks = <T>(xs: T[], size = CHUNK): T[][] => { const out: T[][] = []; for (let i = 0; i < xs.length; i += size) out.push(xs.slice(i, i + size)); return out }
const fail = (what: string, e: { message: string } | null) => { if (e) throw new Error(`[loyalty] ${what}: ${e.message}`) }

export function supabaseLoyaltyStore(db: SupabaseClient): LoyaltyJobStore & LoyaltyServiceStore & { loyaltyTruck(truckId: string): Promise<LoyaltyTruck | null> } {
  /** Test mode and the succeeded charged / refunded amounts, per order (order_payments — read only). */
  async function paymentFacts(keys: string[]): Promise<Map<string, { testMode: boolean; chargedMinor: number; refundedMinor: number }>> {
    const out = new Map<string, { testMode: boolean; chargedMinor: number; refundedMinor: number }>()
    for (const k of keys) out.set(k, { testMode: false, chargedMinor: 0, refundedMinor: 0 })
    for (const part of chunks(keys)) {
      const { data, error } = await db.from('order_payments').select(`order_key, kind, amount_minor, state, livemode, ${NETTING_COLUMNS}`).in('order_key', part)
      fail('payments', error)
      for (const p of netted((data ?? []) as Row[]) as Row[]) {   // till-pack-2: a (payment, reversal) pair is nothing
        const f = out.get(String(p.order_key)); if (!f) continue
        if (p.livemode === false) f.testMode = true
        if (p.state !== 'succeeded') continue
        if (p.kind === 'charge') f.chargedMinor += Number(p.amount_minor) || 0
        if (p.kind === 'refund') f.refundedMinor += Number(p.amount_minor) || 0
      }
    }
    return out
  }
  async function stampedKeys(keys: string[]): Promise<Set<string>> {
    const out = new Set<string>()
    for (const part of chunks(keys)) {
      const { data, error } = await db.from('loyalty_stamps').select('order_key').in('order_key', part)
      fail('stamps', error)
      for (const r of (data ?? []) as Row[]) out.add(String(r.order_key))
    }
    return out
  }
  /** Each order's current status and payment facts (for reversals and restores). */
  async function orderFacts(keys: string[]): Promise<Map<string, { status: string | null; paymentStatus: string | null; chargedMinor: number; refundedMinor: number }>> {
    const out = new Map<string, { status: string | null; paymentStatus: string | null; chargedMinor: number; refundedMinor: number }>()
    if (!keys.length) return out
    const pay = await paymentFacts(keys)
    for (const part of chunks(keys)) {
      const { data, error } = await db.from('orders').select('order_key, status, payment_status').in('order_key', part)
      fail('orders', error)
      for (const o of (data ?? []) as Row[]) {
        const k = String(o.order_key)
        out.set(k, { status: s(o.status), paymentStatus: s(o.payment_status), chargedMinor: pay.get(k)!.chargedMinor, refundedMinor: pay.get(k)!.refundedMinor })
      }
    }
    return out
  }
  /** The trucks behind settings rows: active, the plan check, the clock, and today's reward terms (the dish's name and price). */
  async function trucksFor(rows: Row[]): Promise<LoyaltyTruck[]> {
    const ids = rows.map(r => String(r.truck_id))
    const { data: trucks, error: tErr } = await db.from('trucks').select('*').in('id', ids)
    fail('trucks', tErr)
    const byId = new Map(((trucks ?? []) as Row[]).map(t => [String(t.id), t]))
    // loyalty-rewards-1: each free-item truck's menu (active dishes), for the covered dishes' highest price — copied onto the reward
    const freeTrucks = rows.filter(r => r.reward_type === 'free_item').map(r => String(r.truck_id))
    const menus = new Map<string, ScopeDish[]>()
    if (freeTrucks.length) {
      const { data: its, error: iErr } = await db.from('menu_items_db').select('id, truck_id, name, price, category_id, is_available').in('truck_id', freeTrucks).eq('is_active', true)
      fail('menu items', iErr)
      for (const it of (its ?? []) as Row[]) {
        const tr = byId.get(String(it.truck_id))
        const list = menus.get(String(it.truck_id)) ?? []
        list.push({ id: String(it.id), name: String(it.name ?? ''), categoryId: s(it.category_id), priceMinor: toMinor(Number(it.price) || 0, s(tr?.currency) ?? 'GBP'), visible: it.is_available !== false })
        menus.set(String(it.truck_id), list)
      }
    }
    const catalog = await getPlanCatalog()
    const out: LoyaltyTruck[] = []
    for (const r of rows) {
      const t = byId.get(String(r.truck_id))
      const settings = settingsOf(r)
      let terms: RewardTerms | null = null
      if (settings.rewardType && settings.rewardLabel) {
        if (settings.rewardType === 'free_item') {
          const scope = { categoryIds: settings.rewardCategoryIds, itemIds: settings.rewardItemIds, capMinor: settings.rewardCapMinor }
          const menu = menus.get(settings.truckId) ?? []
          const shown = coveredDishes(menu, scope)
          const covered = shown.length ? shown : coveredDishes(menu, scope, true)   // the price of what's on the menu; hidden dishes only if nothing is
          // loyalty-rewards-2: a filled card ALWAYS earns its reward. Nothing it covers on the menu now (a category emptied) → the last
          // known highest price (migration 20261196 keeps it), else the cap, else no price at all (a free item once something it covers
          // is back; never an invented amount of money off) — lastKnownValue below.
          terms = { type: 'free_item', menuItemId: null, itemName: covered.length === 1 ? covered[0].name : null, amountMinor: null,
            valueMinor: covered.length ? highestPriceMinor(covered) : lastKnownValue(settings), label: settings.rewardLabel,
            categoryIds: scope.categoryIds, itemIds: scope.itemIds, capMinor: scope.capMinor }
        } else {
          terms = { type: 'amount_off', menuItemId: null, itemName: null, amountMinor: settings.rewardAmountMinor, valueMinor: null, label: settings.rewardLabel }
        }
      }
      out.push({ settings, active: !!t && t.active !== false, planAllows: !!t && truckCan(t as never, catalog, 'loyalty'), country: s(t?.country) ?? 'GB',
        timeZone: await truckTimeZone({ timezone: s(t?.timezone), country: s(t?.country) ?? 'GB' }), terms })
    }
    return out
  }
  const rpcRow = async (fn: string, args: Row): Promise<Row> => {
    const { data, error } = await db.rpc(fn, args)
    fail(fn, error)
    const row = Array.isArray(data) ? data[0] : data
    if (!row) throw new Error(`[loyalty] ${fn}: no answer`)
    return row as Row
  }

  return {
    async globalEnabled() {
      const { data, error } = await db.from('platform_switches').select('loyalty_enabled').limit(1).maybeSingle()
      if (error) { console.error('[loyalty] the global switch could not be read — treated as OFF:', error.message); return false }
      return (data as Row | null)?.loyalty_enabled === true
    },
    async loyaltyTrucks(): Promise<LoyaltyTruck[]> {
      const { data, error } = await db.from('truck_loyalty_settings').select('*')
      fail('settings', error)
      const rows = (data ?? []) as Row[]
      if (!rows.length) return []
      return trucksFor(rows)
    },
    /** One truck's settings, plan check, clock and terms (the backfill — written, never called). */
    async loyaltyTruck(truckId: string): Promise<LoyaltyTruck | null> {
      const { data, error } = await db.from('truck_loyalty_settings').select('*').eq('truck_id', truckId).maybeSingle()
      fail('settings', error)
      return data ? (await trucksFor([data as Row]))[0] ?? null : null
    },
    async unstampedCollectedOrders(truckId, sinceIso, untilIso) {
      const rows: Row[] = []
      for (let from = 0; ; from += PAGE) {
        let q = db.from('orders').select(ORDER_COLS).eq('truck_id', truckId).eq('status', 'collected').gte('collected_at', sinceIso)
          .or('customer_email.not.is.null,customer_phone.not.is.null').gt('total', 0)   // loyalty-3: an email or a phone number
        if (untilIso) q = q.lt('collected_at', untilIso)
        const { data, error } = await q.order('collected_at', { ascending: true }).order('order_key', { ascending: true }).range(from, from + PAGE - 1)
        fail('orders', error)
        rows.push(...((data ?? []) as Row[]))
        if (!data || data.length < PAGE) break
      }
      const keys = rows.map(r => String(r.order_key))
      const done = await stampedKeys(keys)
      const open = rows.filter(r => !done.has(String(r.order_key)))
      const pay = await paymentFacts(open.map(r => String(r.order_key)))
      return open.map((o): StampOrder => ({
        orderKey: String(o.order_key), truckId: String(o.truck_id), status: s(o.status), collectedAt: s(o.collected_at), customerEmail: s(o.customer_email),
        customerPhone: s(o.customer_phone), total: n(o.total), paymentStatus: s(o.payment_status), eventId: s(o.event_id), orderType: s(o.order_type), deliveryDueAt: s(o.delivery_due_at),
        ...pay.get(String(o.order_key))!,
      }))
    },
    async standingStamps(truckId, sinceIso) {
      const stamps: Row[] = []
      for (let from = 0; ; from += PAGE) {
        const { data, error } = await db.from('loyalty_stamps').select('order_key').eq('truck_id', truckId).is('reversed_at', null).gte('stamped_at', sinceIso)
          .order('stamped_at', { ascending: true }).order('order_key', { ascending: true }).range(from, from + PAGE - 1)
        fail('stamps', error)
        stamps.push(...((data ?? []) as Row[]))
        if (!data || data.length < PAGE) break
      }
      const keys = stamps.map(r => String(r.order_key))
      const orders = new Map<string, Row>()
      for (const part of chunks(keys)) {
        const { data, error } = await db.from('orders').select('order_key, status, payment_status').in('order_key', part)
        fail('orders', error)
        for (const o of (data ?? []) as Row[]) orders.set(String(o.order_key), o)
      }
      const pay = await paymentFacts(keys)
      return keys.map(k => {
        const o = orders.get(k)
        return { orderKey: k, order: o ? { status: s(o.status), paymentStatus: s(o.payment_status), chargedMinor: pay.get(k)!.chargedMinor, refundedMinor: pay.get(k)!.refundedMinor } : null }
      })
    },
    async redeemedRewards(truckId, sinceIso) {
      const { data, error } = await db.from('loyalty_rewards').select('redeemed_order_key').eq('truck_id', truckId).not('redeemed_order_key', 'is', null)
        .gte('redeemed_at', sinceIso).limit(PAGE)
      fail('rewards', error)
      const keys = ((data ?? []) as Row[]).map(r => String(r.redeemed_order_key))
      const facts = await orderFacts(keys)
      return keys.map(k => ({ orderKey: k, order: facts.get(k) ?? null }))
    },
    async applyStamp(a): Promise<ApplyResult> {
      // loyalty-3: the card by the email key, else the phone key, else a new one (migration 20261191); loyalty-rewards-1: _4 also copies
      // the free item's categories, items and cap onto the reward (migration 20261195); loyalty-rewards-2: _5 fills a missing price from
      // the last known one, else the cap (migration 20261196)
      const r = await rpcRow('loyalty_apply_stamp_5', { p_truck_id: a.truckId, p_email_key: a.keys.emailKey, p_phone_key: a.keys.phoneKey, p_order_key: a.orderKey, p_visit_key: a.visitKey,
        p_stamped_at: a.stampedAt, p_stamps_required: a.stampsRequired, p_expiry: a.settings.rewardExpiry,
        p_reward_type: a.terms.type, p_reward_item: a.terms.menuItemId, p_reward_item_name: a.terms.itemName, p_reward_amount: a.terms.amountMinor,
        p_reward_value: a.terms.valueMinor, p_reward_label: a.terms.label,
        p_reward_categories: a.terms.categoryIds ?? null, p_reward_items: a.terms.itemIds ?? null, p_reward_cap: a.terms.capMinor ?? null,
        p_notify_due: a.notifyDueAt, p_now: a.nowIso })
      return { result: r.out_result as ApplyResult['result'], cardId: s(r.out_card_id), stamps: n(r.out_stamps), rewardId: s(r.out_reward_id), split: r.out_split === true }
    },
    async restoreReward(a) {
      const r = await rpcRow('loyalty_restore_reward', { p_order_key: a.orderKey, p_now: a.nowIso })
      return r.out_result === 'restored' ? 'restored' : 'none'
    },
    async dueNotices(nowIso, limit): Promise<DueNotice[]> {
      const { data, error } = await db.from('loyalty_rewards').select('id, truck_id, earned_from_stamp_id, reward_label, expires_at, redeemed_at, voided_at, notify_attempts')
        .is('notified_at', null).not('notify_due_at', 'is', null).lte('notify_due_at', nowIso).order('notify_due_at', { ascending: true }).limit(limit)
      fail('notices', error)
      const rows = (data ?? []) as Row[]
      if (!rows.length) return []
      const stampIds = rows.map(r => s(r.earned_from_stamp_id)).filter((x): x is string => !!x)
      const stampOrder = new Map<string, string>()
      for (const part of chunks(stampIds)) {
        const { data: st, error: e } = await db.from('loyalty_stamps').select('id, order_key').in('id', part)
        fail('stamps', e)
        for (const x of (st ?? []) as Row[]) stampOrder.set(String(x.id), String(x.order_key))
      }
      const orderKeys = [...new Set([...stampOrder.values()])]
      const orders = new Map<string, Row>()
      for (const part of chunks(orderKeys)) {
        const { data: os, error: e } = await db.from('orders').select('order_key, customer_email, country').in('order_key', part)
        fail('orders', e)
        for (const o of (os ?? []) as Row[]) orders.set(String(o.order_key), o)
      }
      const truckIds = [...new Set(rows.map(r => String(r.truck_id)))]
      const { data: ts, error: te } = await db.from('trucks').select('id, name, contact_email, timezone, country').in('id', truckIds)
      fail('trucks', te)
      const trucks = new Map(((ts ?? []) as Row[]).map(t => [String(t.id), t]))
      const out: DueNotice[] = []
      for (const r of rows) {
        const t = trucks.get(String(r.truck_id)) ?? {}
        const o = orders.get(stampOrder.get(String(r.earned_from_stamp_id)) ?? '') ?? null
        const country = s(o?.country) ?? s(t.country) ?? 'GB'
        let locale = 'en-GB'
        try { locale = (await getCountrySettings(country)).locale } catch { /* the default */ }
        const expired = !!s(r.expires_at) && Date.parse(String(r.expires_at)) <= Date.parse(nowIso)
        out.push({ rewardId: String(r.id), truckId: String(r.truck_id), truckName: s(t.name) ?? '', replyTo: s(t.contact_email), label: s(r.reward_label) ?? '',
          timeZone: await truckTimeZone({ timezone: s(t.timezone), country: s(t.country) ?? 'GB' }), expiresAt: s(r.expires_at),
          attempts: Number(r.notify_attempts) || 0, to: s(o?.customer_email), locale, usable: !r.redeemed_at && !r.voided_at && !expired })
      }
      return out
    },
    async markNotice(a) {
      const patch: Row = { notify_attempts: Math.min(a.attempts, 20) }
      if (a.status) { patch.notify_status = a.status; patch.notified_at = a.nowIso }
      if (a.retryAt) patch.notify_due_at = a.retryAt
      const { error } = await db.from('loyalty_rewards').update(patch).eq('id', a.rewardId)
      fail('notice', error)
    },
    async reverseStamp(a): Promise<ReverseResult> {
      const r = await rpcRow('loyalty_reverse_stamp', { p_order_key: a.orderKey, p_reason: a.reason, p_now: a.nowIso })
      return { result: r.out_result as ReverseResult['result'], cardId: s(r.out_card_id), stamps: n(r.out_stamps), voidedRewardId: s(r.out_voided_reward_id) }
    },
    // ── the server functions' reads ──
    async settings(truckId) {
      const { data, error } = await db.from('truck_loyalty_settings').select('*').eq('truck_id', truckId).maybeSingle()
      fail('settings', error)
      return data ? settingsOf(data as Row) : null
    },
    async saveSettings(v, updatedBy) {
      const { error } = await db.from('truck_loyalty_settings').upsert(rowOf(v, updatedBy), { onConflict: 'truck_id' })
      fail('save settings', error)
    },
    async menuItemBelongs(truckId, itemId) {
      const { data, error } = await db.from('menu_items_db').select('id').eq('id', itemId).eq('truck_id', truckId).maybeSingle()
      fail('menu item', error)
      if (data) return true
      // loyalty-rewards-1: a ticked category is this truck's too
      const { data: c, error: cErr } = await db.from('menu_categories').select('id').eq('id', itemId).eq('truck_id', truckId).maybeSingle()
      fail('menu category', cErr)
      return !!c
    },
    /** loyalty-3: the card for these keys — the email's card first, else the phone's (loyalty_card_keys). */
    async card(truckId, keys) {
      let cardId: string | null = null
      for (const [kind, hash] of [['email', keys.emailKey], ['phone', keys.phoneKey]] as const) {
        if (!hash || cardId) continue
        const { data, error } = await db.from('loyalty_card_keys').select('card_id').eq('truck_id', truckId).eq('kind', kind).eq('key_hash', hash).maybeSingle()
        fail('card key', error)
        cardId = (data as Row | null)?.card_id ? String((data as Row).card_id) : null
      }
      if (!cardId) return null
      const { data, error } = await db.from('loyalty_cards').select('id, stamps, lifetime_stamps, target').eq('id', cardId).eq('truck_id', truckId).maybeSingle()
      fail('card', error)
      const c = data as Row | null
      return c ? { id: String(c.id), stamps: Number(c.stamps), lifetimeStamps: Number(c.lifetime_stamps), target: n(c.target) } : null
    },
    async rewards(cardId): Promise<Reward[]> {
      const { data, error } = await db.from('loyalty_rewards').select(REWARD_COLS).eq('card_id', cardId)
      fail('rewards', error)
      return ((data ?? []) as Row[]).map(rewardOf)
    },
    async redeem(a): Promise<RedeemResult> {
      const { data, error } = await db.rpc('loyalty_redeem_reward_2', { p_reward_id: a.rewardId, p_order_key: a.orderKey, p_ref: a.ref ?? 'none', p_now: a.nowIso })
      fail('loyalty_redeem_reward_2', error)
      return String(data) as RedeemResult
    },
    async claim(a): Promise<ClaimResult> {
      const { data, error } = await db.rpc('loyalty_claim_reward', { p_reward_id: a.rewardId, p_ref: a.ref, p_now: a.nowIso })
      fail('loyalty_claim_reward', error)
      return String(data) as ClaimResult
    },
    async release(a) {
      const { error } = await db.rpc('loyalty_release_claim', { p_reward_id: a.rewardId, p_ref: a.ref })
      fail('loyalty_release_claim', error)
    },
    async reward(rewardId) {
      const { data, error } = await db.from('loyalty_rewards').select(REWARD_COLS + ', truck_id').eq('id', rewardId).maybeSingle()
      fail('reward', error)
      return data ? { ...rewardOf(data as unknown as Row), truckId: String((data as unknown as Row).truck_id) } : null
    },
    async visitStamped(cardId, visitKey, exceptOrderKey) {
      const { data, error } = await db.from('loyalty_stamps').select('order_key').eq('card_id', cardId).eq('visit_key', visitKey).is('reversed_at', null).limit(5)
      fail('stamps', error)
      return ((data ?? []) as Row[]).some(r => String(r.order_key) !== exceptOrderKey)
    },
    async orderStamped(orderKey) {
      const { data, error } = await db.from('loyalty_stamps').select('id').eq('order_key', orderKey).is('reversed_at', null).maybeSingle()
      fail('stamps', error)
      return !!data
    },
  }
}
