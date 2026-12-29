// lib/loyalty/panel.ts — loyalty-3 (26 December 2026, docs/loyalty-3-report.md): THE DASHBOARD'S LOYALTY PANEL AND + ADD ORDER'S
// LOYALTY LINE, server-side (the named dashboard actions in app/api/dashboard/action/route.ts call these, behind the same token / PIN /
// member gate as every other action).
//
//   • Shown only when the truck is on a plan with 'loyalty' (Pro / Unlimited) AND loyalty is on (the global switch — or the dev-only
//     override — and the truck's own switch): loyaltyDashboardState.
//   • The list: this truck's customers from orders in the last 12 months, matched to cards by key (lib/loyalty/keys.ts — the order's
//     email and phone are hashed here and thrown away; nothing new is stored). A full email or phone number not in the list still finds
//     the card.
//   • A customer: the card, any ready rewards, and the history (stamps with the order number and market, rewards earned and used, the
//     manual changes and who made them).
//   • The panel's buttons: Use reward now / + Add stamp / − Remove stamp — atomic in the database (migration 20261191).
import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { supabaseLoyaltyStore } from './store'
import { loyaltySwitchOn } from './gate'
import { isAvailable, progressOf, visitKeyOf, type Reward } from './model'
import { termsFor } from './service'
import { contactOf, hasContact } from './contact'
import { keysOfContact, hasKey, type CardKeys } from './keys'
import { emailHash } from '@/lib/reviews/model'
import { truckCan } from '@/lib/plans'
import { getPlanCatalog } from '@/lib/plans-server'
import { truckTimeZone } from '@/lib/truck-time'
import { phoneDisplay } from '@/lib/phone'
import { isDemoIdentifier } from '@/lib/demo'
import { cardLook, type StampLook } from './view'
import { offerFor, readMenuDishes } from './offer'

type Row = Record<string, unknown>
type Req = { headers: { get(name: string): string | null } } | null
type Truck = Row & { id: string; country?: string | null; timezone?: string | null; currency?: string | null }
const str = (v: unknown) => (typeof v === 'string' && v ? v : null)
const PAGE = 1000
const MAX_ORDER_PAGES = 20            // the newest 20,000 orders of the last 12 months (a truck's year; past that the oldest drop off)
const LIST_MAX = 200
export const PANEL_MONTHS = 12

/** What the dashboard needs to show Loyalty at all: null = hidden (wrong plan, loyalty off, a demo truck). */
export interface LoyaltyDashboardState { on: true; target: number; rewardType: 'free_item' | 'amount_off' | null; rewardLabel: string | null }
export async function loyaltyDashboardState(db: SupabaseClient, req: Req, truck: Truck): Promise<LoyaltyDashboardState | null> {
  if (isDemoIdentifier(truck.id)) return null
  if (!(await loyaltySwitchOn(db, req))) return null          // ← the only read while loyalty is off (cached a minute)
  if (!truckCan(truck as never, await getPlanCatalog(), 'loyalty')) return null
  const s = await supabaseLoyaltyStore(db).settings(truck.id)
  if (!s?.enabled) return null
  return { on: true, target: s.stampsRequired, rewardType: s.rewardType, rewardLabel: s.rewardLabel }
}

interface Customer { cardId: string; name: string | null; email: string | null; phone: string | null; orders: number; lastAt: string; today: boolean }

const localDay = (iso: string, tz: string) => { try { return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso)) } catch { return iso.slice(0, 10) } }

/** Every card key of the truck: hash → card id, per kind. */
async function keyIndex(db: SupabaseClient, truckId: string): Promise<{ email: Map<string, string>; phone: Map<string, string> }> {
  const out = { email: new Map<string, string>(), phone: new Map<string, string>() }
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await db.from('loyalty_card_keys').select('card_id, kind, key_hash').eq('truck_id', truckId).order('id').range(from, from + PAGE - 1)
    if (error) throw new Error(`[loyalty panel] keys: ${error.message}`)
    for (const r of (data ?? []) as Row[]) (r.kind === 'phone' ? out.phone : out.email).set(String(r.key_hash), String(r.card_id))
    if (!data || data.length < PAGE) break
  }
  return out
}

/** The truck's customers from the last 12 months' orders, by card (newest order first) — kept a minute per server instance, so typing in
 *  the search box doesn't re-read a year of orders on every keystroke (cards and rewards are always read fresh). */
const CUSTOMER_CACHE_MS = 60_000
const customerCache = new Map<string, { at: number; data: Map<string, Customer> }>()
async function customersByCard(db: SupabaseClient, truck: Truck, tz: string): Promise<Map<string, Customer>> {
  const hit = customerCache.get(truck.id)
  if (hit && Date.now() - hit.at < CUSTOMER_CACHE_MS) return new Map([...hit.data].map(([k, v]) => [k, { ...v }]))
  const data = await readCustomersByCard(db, truck, tz)
  customerCache.set(truck.id, { at: Date.now(), data })
  if (customerCache.size > 500) customerCache.delete(customerCache.keys().next().value as string)
  return new Map([...data].map(([k, v]) => [k, { ...v }]))
}
async function readCustomersByCard(db: SupabaseClient, truck: Truck, tz: string): Promise<Map<string, Customer>> {
  const idx = await keyIndex(db, truck.id)
  const out = new Map<string, Customer>()
  if (!idx.email.size && !idx.phone.size) return out
  const since = new Date(); since.setUTCMonth(since.getUTCMonth() - PANEL_MONTHS)
  const today = localDay(new Date().toISOString(), tz)
  const country = truck.country ?? 'GB'
  for (let page = 0; page < MAX_ORDER_PAGES; page++) {
    const { data, error } = await db.from('orders').select('customer_name, customer_email, customer_phone, created_at, placed_at, status')
      .eq('truck_id', truck.id).gte('created_at', since.toISOString()).or('customer_email.not.is.null,customer_phone.not.is.null')
      .order('created_at', { ascending: false }).order('order_key', { ascending: true }).range(page * PAGE, page * PAGE + PAGE - 1)
    if (error) throw new Error(`[loyalty panel] orders: ${error.message}`)
    for (const o of (data ?? []) as Row[]) {
      if (o.status === 'cancelled' || o.status === 'rejected') continue
      const c = contactOf(o.customer_email, o.customer_phone, country)
      if (!hasContact(c)) continue
      const k = keysOfContact(truck.id, c)
      const cardId = (k.emailKey && idx.email.get(k.emailKey)) || (k.phoneKey && idx.phone.get(k.phoneKey)) || null
      if (!cardId) continue
      const at = str(o.placed_at) ?? String(o.created_at)
      let cu = out.get(cardId)
      if (!cu) { cu = { cardId, name: null, email: null, phone: null, orders: 0, lastAt: at, today: false }; out.set(cardId, cu) }
      cu.orders++
      const name = str(o.customer_name)?.trim() || null
      if (!cu.name && name && name.toLowerCase() !== 'walk-up') cu.name = name
      // the contact shown is one this card is actually found by (the newest of each)
      if (!cu.email && c.email && k.emailKey && idx.email.get(k.emailKey) === cardId) cu.email = c.email
      if (!cu.phone && c.phone && k.phoneKey && idx.phone.get(k.phoneKey) === cardId) cu.phone = phoneDisplay(c.phone, country) ?? c.phone
      if (localDay(at, tz) === today) cu.today = true
    }
    if (!data || data.length < PAGE) break
  }
  return out
}

interface CardRow { id: string; stamps: number; target: number | null }
async function cardsOf(db: SupabaseClient, truckId: string, ids: string[]): Promise<Map<string, CardRow>> {
  const out = new Map<string, CardRow>()
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await db.from('loyalty_cards').select('id, stamps, target').eq('truck_id', truckId).in('id', ids.slice(i, i + 200))
    if (error) throw new Error(`[loyalty panel] cards: ${error.message}`)
    for (const c of (data ?? []) as Row[]) out.set(String(c.id), { id: String(c.id), stamps: Number(c.stamps) || 0, target: c.target == null ? null : Number(c.target) })
  }
  return out
}
const REWARD_COLS = 'id, card_id, earned_at, expires_at, redeemed_at, redeemed_order_key, voided_at, claimed_at, claim_ref, reward_type, reward_menu_item_id, reward_item_name, reward_amount_minor, reward_value_minor, reward_label, earned_from_stamp_id, reward_category_ids, reward_item_ids, reward_cap_minor'
const idList = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && !!x) : [])
const rewardOfRow = (r: Row): Reward & { redeemedOrderKey: string | null; earnedFromStampId: string | null } => ({
  id: String(r.id), cardId: String(r.card_id), earnedAt: String(r.earned_at), expiresAt: str(r.expires_at), redeemedAt: str(r.redeemed_at), voidedAt: str(r.voided_at),
  claimedAt: str(r.claimed_at), claimRef: str(r.claim_ref), redeemedOrderKey: str(r.redeemed_order_key), earnedFromStampId: str(r.earned_from_stamp_id),
  terms: r.reward_type === 'free_item' || r.reward_type === 'amount_off'
    ? { type: r.reward_type, menuItemId: str(r.reward_menu_item_id), itemName: str(r.reward_item_name), amountMinor: r.reward_amount_minor == null ? null : Number(r.reward_amount_minor), valueMinor: r.reward_value_minor == null ? null : Number(r.reward_value_minor), label: str(r.reward_label) ?? '',
        categoryIds: idList(r.reward_category_ids), itemIds: idList(r.reward_item_ids), capMinor: r.reward_cap_minor == null ? null : Number(r.reward_cap_minor) }
    : null,
})
async function openRewardsOf(db: SupabaseClient, truckId: string): Promise<Map<string, number>> {
  const out = new Map<string, number>()
  const nowIso = new Date().toISOString()
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await db.from('loyalty_rewards').select('card_id, expires_at').eq('truck_id', truckId).is('redeemed_at', null).is('voided_at', null).order('id').range(from, from + PAGE - 1)
    if (error) throw new Error(`[loyalty panel] rewards: ${error.message}`)
    for (const r of (data ?? []) as Row[]) if (!r.expires_at || String(r.expires_at) > nowIso) out.set(String(r.card_id), (out.get(String(r.card_id)) ?? 0) + 1)
    if (!data || data.length < PAGE) break
  }
  return out
}

async function cardByKeys(db: SupabaseClient, truckId: string, keys: CardKeys): Promise<string | null> {
  const c = await supabaseLoyaltyStore(db).card(truckId, keys)
  return c?.id ?? null
}

// ── the list ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────
export type PanelFilter = 'today' | 'ready' | 'all'
export interface PanelRow { cardId: string; name: string | null; contact: string | null; stamps: number; target: number; ready: boolean; today: boolean }
export async function panelList(db: SupabaseClient, truck: Truck, state: LoyaltyDashboardState, a: { filter?: unknown; q?: unknown }): Promise<{ rows: PanelRow[]; more: boolean }> {
  const filter: PanelFilter = a.filter === 'ready' || a.filter === 'all' ? a.filter : 'today'
  const q = typeof a.q === 'string' ? a.q.trim().slice(0, 120) : ''
  const tz = await truckTimeZone({ timezone: truck.timezone ?? null, country: truck.country ?? 'GB' })
  const custs = await customersByCard(db, truck, tz)
  // a full email or phone number finds its card even when it is not in the list (an older customer)
  const typed = q ? contactOf(q, q, truck.country ?? 'GB') : { email: null, phone: null }
  if (hasContact(typed)) {
    const id = await cardByKeys(db, truck.id, keysOfContact(truck.id, typed))
    if (id && !custs.has(id)) custs.set(id, { cardId: id, name: null, email: typed.email, phone: typed.phone ? phoneDisplay(typed.phone, truck.country ?? 'GB') ?? typed.phone : null, orders: 0, lastAt: '', today: false })
  }
  const [cards, open] = await Promise.all([cardsOf(db, truck.id, [...custs.keys()]), openRewardsOf(db, truck.id)])
  const needle = q.toLowerCase(), digits = q.replace(/\D/g, '')
  const typedCard = hasContact(typed) ? await cardByKeys(db, truck.id, keysOfContact(truck.id, typed)) : null
  let rows: (PanelRow & { lastAt: string })[] = []
  for (const cu of custs.values()) {
    const card = cards.get(cu.cardId)
    if (!card) continue
    const p = progressOf(card.stamps, card.target, state.target)
    const row = { cardId: cu.cardId, name: cu.name, contact: cu.email ?? cu.phone, stamps: p.stamps, target: p.target, ready: (open.get(cu.cardId) ?? 0) > 0, today: cu.today, lastAt: cu.lastAt }
    if (q) {
      const hit = cu.cardId === typedCard
        || (cu.name ?? '').toLowerCase().includes(needle) || (cu.email ?? '').includes(needle)
        || (digits.length >= 3 && (cu.phone ?? '').replace(/\D/g, '').includes(digits.replace(/^0+/, '')))
      if (!hit) continue
    } else if (filter === 'today' && !row.today) continue
    else if (filter === 'ready' && !row.ready) continue
    rows.push(row)
  }
  rows.sort((x, y) => y.lastAt.localeCompare(x.lastAt))
  const more = rows.length > LIST_MAX
  rows = rows.slice(0, LIST_MAX)
  return { rows: rows.map(r => ({ cardId: r.cardId, name: r.name, contact: r.contact, stamps: r.stamps, target: r.target, ready: r.ready, today: r.today })), more }
}

// ── a customer ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────
export type HistoryItem =
  | { kind: 'stamp'; at: string; order: string | null; market: string | null; reversed: 'cancelled' | 'refunded' | null }
  | { kind: 'reward_earned'; at: string; label: string }
  | { kind: 'reward_used'; at: string; label: string; order: string | null; by: string | null; manual: boolean }
  | { kind: 'stamp_added' | 'stamp_removed'; at: string; by: string | null }
  | { kind: 'phone_on_other_card'; at: string }
export interface PanelCustomer {
  /** The card's colour and stamp, drawn as everywhere (lib/loyalty/view.ts cardLook). */
  look: { colour: string; stamp: StampLook }
  cardId: string; name: string | null; contact: string | null; orders: number
  stamps: number; target: number
  rewards: { id: string; label: string; expiresAt: string | null; type: 'free_item' | 'amount_off' }[]
  history: HistoryItem[]
}

export async function panelCustomer(db: SupabaseClient, truck: Truck, state: LoyaltyDashboardState, a: { cardId?: unknown; email?: unknown; phone?: unknown }): Promise<PanelCustomer | null> {
  const country = truck.country ?? 'GB'
  let cardId = typeof a.cardId === 'string' && /^[0-9a-f-]{36}$/i.test(a.cardId) ? a.cardId : null
  const typed = contactOf(a.email, a.phone, country)
  if (!cardId && hasContact(typed)) cardId = await cardByKeys(db, truck.id, keysOfContact(truck.id, typed))
  if (!cardId) return null
  const card = (await cardsOf(db, truck.id, [cardId])).get(cardId)
  if (!card) return null                                         // not this truck's card
  const tz = await truckTimeZone({ timezone: truck.timezone ?? null, country })
  const cu = (await customersByCard(db, truck, tz)).get(cardId)
  const p = progressOf(card.stamps, card.target, state.target)
  const nowIso = new Date().toISOString()
  const [{ data: rws, error: rErr }, { data: sts, error: sErr }, { data: evs, error: eErr }] = await Promise.all([
    db.from('loyalty_rewards').select(REWARD_COLS).eq('card_id', cardId),
    db.from('loyalty_stamps').select('id, order_key, stamped_at, reversed_at, reversed_reason').eq('card_id', cardId).order('stamped_at', { ascending: false }).limit(200),
    db.from('loyalty_card_events').select('kind, actor, reward_id, created_at').eq('card_id', cardId).order('created_at', { ascending: false }).limit(200),
  ])
  if (rErr || sErr || eErr) throw new Error(`[loyalty panel] customer: ${(rErr ?? sErr ?? eErr)!.message}`)
  const rewards = ((rws ?? []) as Row[]).map(rewardOfRow)
  const settings = rewards.some(r => !r.terms) ? await supabaseLoyaltyStore(db).settings(truck.id) : null
  const labelOf = (r: Reward) => termsFor(r, settings)?.label ?? ''
  // the orders behind stamps and used rewards: their numbers and markets
  const orderKeys = [...new Set([...((sts ?? []) as Row[]).map(s => String(s.order_key)), ...rewards.map(r => r.redeemedOrderKey).filter((x): x is string => !!x)])]
  const orders = new Map<string, { id: string | null; event: string | null }>()
  for (let i = 0; i < orderKeys.length; i += 200) {
    const { data } = await db.from('orders').select('order_key, id, event_id').in('order_key', orderKeys.slice(i, i + 200))
    for (const o of (data ?? []) as Row[]) orders.set(String(o.order_key), { id: str(o.id) ?? (o.id != null ? String(o.id) : null), event: str(o.event_id) })
  }
  const eventIds = [...new Set([...orders.values()].map(o => o.event).filter((x): x is string => !!x))]
  const markets = new Map<string, string>()
  if (eventIds.length) {
    const { data } = await db.from('truck_events').select('id, venue_name').in('id', eventIds)
    for (const e of (data ?? []) as Row[]) if (str(e.venue_name)) markets.set(String(e.id), String(e.venue_name))
  }
  const history: HistoryItem[] = []
  for (const s of (sts ?? []) as Row[]) {
    const o = orders.get(String(s.order_key))
    history.push({ kind: 'stamp', at: String(s.stamped_at), order: o?.id ?? null, market: o?.event ? markets.get(o.event) ?? null : null,
      reversed: s.reversed_reason === 'cancelled' || s.reversed_reason === 'refunded' ? s.reversed_reason : null })
  }
  const manualUse = new Map<string, { by: string | null; at: string }>()
  for (const e of (evs ?? []) as Row[]) {
    const at = String(e.created_at), by = str(e.actor)
    if (e.kind === 'reward_used' && e.reward_id) manualUse.set(String(e.reward_id), { by, at })
    else if (e.kind === 'stamp_added' || e.kind === 'stamp_removed') history.push({ kind: e.kind, at, by })
    else if (e.kind === 'phone_on_other_card') history.push({ kind: 'phone_on_other_card', at })
  }
  for (const r of rewards) {
    if (r.voidedAt) continue
    history.push({ kind: 'reward_earned', at: r.earnedAt, label: labelOf(r) })
    if (r.redeemedAt) {
      const m = manualUse.get(r.id)
      history.push({ kind: 'reward_used', at: r.redeemedAt, label: labelOf(r), order: r.redeemedOrderKey ? orders.get(r.redeemedOrderKey)?.id ?? null : null, by: m?.by ?? null, manual: !!m && !r.redeemedOrderKey })
    }
  }
  history.sort((x, y) => y.at.localeCompare(x.at))
  const ready = rewards.filter(r => isAvailable(r, nowIso)).sort((x, y) => (x.expiresAt ?? '9999').localeCompare(y.expiresAt ?? '9999') || x.earnedAt.localeCompare(y.earnedAt))
  const lt = await supabaseLoyaltyStore(db).settings(truck.id)
  const look = await cardLook(db, truck as never, { stampStyle: lt?.stampStyle ?? null })
  return {
    look: { colour: look.colour, stamp: look.stamp },
    cardId, name: cu?.name ?? null, contact: cu?.email ?? cu?.phone ?? (typed.email ?? (typed.phone ? phoneDisplay(typed.phone, country) ?? typed.phone : null)),
    orders: cu?.orders ?? 0, stamps: p.stamps, target: p.target,
    rewards: ready.map(r => ({ id: r.id, label: labelOf(r), expiresAt: r.expiresAt, type: termsFor(r, settings)?.type ?? 'free_item' })).filter(r => r.label),
    history: history.slice(0, 300),
  }
}

// ── the panel's buttons ────────────────────────────────────────────────────────────────────────────────────────────────────────
export type PanelOpResult = 'added' | 'removed' | 'used' | 'at_zero' | 'not_found' | 'no_reward' | 'already_redeemed' | 'voided' | 'expired' | 'claimed_elsewhere'
export async function panelOp(db: SupabaseClient, truck: Truck, a: { cardId?: unknown; op?: unknown; rewardId?: unknown; actor: string | null }): Promise<PanelOpResult> {
  const cardId = typeof a.cardId === 'string' && /^[0-9a-f-]{36}$/i.test(a.cardId) ? a.cardId : null
  if (!cardId) return 'not_found'
  const actor = a.actor ? a.actor.slice(0, 120) : null
  const now = new Date().toISOString()
  if (a.op === 'use') {
    const rewardId = typeof a.rewardId === 'string' && /^[0-9a-f-]{36}$/i.test(a.rewardId) ? a.rewardId : null
    if (!rewardId) return 'not_found'
    const { data: rw } = await db.from('loyalty_rewards').select('card_id').eq('id', rewardId).eq('truck_id', truck.id).maybeSingle()
    if (!rw || String((rw as Row).card_id) !== cardId) return 'not_found'
    const { data, error } = await db.rpc('loyalty_use_reward_now', { p_reward_id: rewardId, p_truck_id: truck.id, p_actor: actor, p_now: now })
    if (error) throw new Error(`[loyalty panel] use: ${error.message}`)
    return String(data) as PanelOpResult
  }
  if (a.op !== 'add' && a.op !== 'remove') return 'not_found'
  const lt = await supabaseLoyaltyStore(db).loyaltyTruck(truck.id)
  if (!lt) return 'not_found'
  const t = lt.terms
  // loyalty-rewards-1: _2 also copies the free item's categories, items and cap onto a reward this stamp earns (migration 20261195);
  // loyalty-rewards-2: _3 fills a missing price from the last known one, else the cap (migration 20261196)
  const { data, error } = await db.rpc('loyalty_manual_stamp_3', { p_card_id: cardId, p_truck_id: truck.id, p_delta: a.op === 'add' ? 1 : -1, p_actor: actor,
    p_stamps_required: lt.settings.stampsRequired, p_expiry: lt.settings.rewardExpiry,
    p_reward_type: t?.type ?? null, p_reward_item: t?.menuItemId ?? null, p_reward_item_name: t?.itemName ?? null, p_reward_amount: t?.amountMinor ?? null,
    p_reward_value: t?.valueMinor ?? null, p_reward_label: t?.label ?? null,
    p_reward_categories: t?.categoryIds ?? null, p_reward_items: t?.itemIds ?? null, p_reward_cap: t?.capMinor ?? null, p_now: now })
  if (error) throw new Error(`[loyalty panel] stamp: ${error.message}`)
  const row = (Array.isArray(data) ? data[0] : data) as Row | null
  return String(row?.out_result ?? 'not_found') as PanelOpResult
}

// ── + Add order's loyalty line ─────────────────────────────────────────────────────────────────────────────────────────────────
export type LookupAnswer =
  | { state: 'new' }
  | { state: 'found'; cardId: string; stamps: number; target: number; alreadyThisVisit: boolean
      /** loyalty-rewards-1: the reward's offer against today's menu (lib/loyalty/offer.ts) — the covered dishes, the one dish when it covers
       *  one, the cap; or money off (`fallback`: nothing it covers is left on the menu). */
      ready: { rewardId: string; label: string; type: 'free_item' | 'amount_off'; covered: string[]; single: string | null; capMinor: number | null; amountMinor: number | null; fallback: boolean } | null }
/** The card for what was typed (email or phone), for the line under the fields. Never creates anything. */
export async function addOrderLookup(db: SupabaseClient, truck: Truck, state: LoyaltyDashboardState, a: { email?: unknown; phone?: unknown; eventId?: unknown }): Promise<LookupAnswer | null> {
  const country = truck.country ?? 'GB'
  const c = contactOf(a.email, a.phone, country)
  if (!hasContact(c)) return null
  const keys = keysOfContact(truck.id, c)
  if (!hasKey(keys)) return null
  const store = supabaseLoyaltyStore(db)
  const card = await store.card(truck.id, keys)
  if (!card) return { state: 'new' }
  const nowIso = new Date().toISOString()
  const tz = await truckTimeZone({ timezone: truck.timezone ?? null, country })
  const eventId = typeof a.eventId === 'string' ? a.eventId : null
  const [rewards, already] = await Promise.all([store.rewards(card.id), store.visitStamped(card.id, visitKeyOf(eventId, nowIso, tz), '')])
  const usable = rewards.filter(r => isAvailable(r, nowIso) && !(r.claimedAt && Date.parse(r.claimedAt) > Date.now() - 30 * 60_000))
    .sort((x, y) => (x.expiresAt ?? '9999').localeCompare(y.expiresAt ?? '9999') || x.earnedAt.localeCompare(y.earnedAt))
  const settings = usable.some(r => !r.terms) ? await store.settings(truck.id) : null
  let ready: Extract<LookupAnswer, { state: 'found' }>['ready'] = null
  let dishes: Awaited<ReturnType<typeof readMenuDishes>> | null = null
  for (const r of usable) {
    const t = termsFor(r, settings)
    if (!t) continue
    if (t.type === 'free_item' && !dishes) dishes = await readMenuDishes(db, truck.id, truck.currency ?? 'GBP')
    const o = offerFor(t, dishes ?? [])
    if (!o) continue
    ready = { rewardId: r.id, label: o.label, type: o.type, covered: o.covered, single: o.single, capMinor: o.capMinor, amountMinor: o.amountMinor, fallback: o.fallback }
    break
  }
  const p = progressOf(card.stamps, card.target ?? null, state.target)
  return { state: 'found', cardId: card.id, stamps: p.stamps, target: p.target, alreadyThisVisit: already, ready }
}

/** Tests and the report: the phone key of a number as the panel computes it. */
export const phoneKeyOf = (truckId: string, e164: string) => emailHash(truckId, e164)
