// lib/reviews/store.ts — reviews-weather-1 (5 November 2026); reviews-1 (25 December 2026): the ReviewStore (lib/reviews/run.ts) over
// Supabase, service role. reviews-1: only collected orders are candidates (delivery orders are collected when they go out for delivery);
// the closed-market rule and its truck_events read are gone.
// Only the job and the unsubscribe route use it. Nothing here is imported by any customer page or the order paths.
import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { timingOf } from './model'
import type { ReviewStore, ReviewTruck, ReviewOrder, RequestRow } from './run'
import { NETTING_COLUMNS, netted } from '@/lib/payments/reversals'   // till-pack-2

type Row = Record<string, unknown>
const s = (v: unknown) => (typeof v === 'string' ? v : null)
const ORDER_COLS = 'order_key, truck_id, status, collected_at, customer_email, payment_status, country, currency, order_type, delivery_due_at, placed_at, created_at'
const TRUCK_COLS = 'id, name, contact_email, is_active, active, timezone, country'

function truckOf(settings: Row, truck: Row | null): ReviewTruck | null {
  if (!truck) return null
  return {
    truckId: String(settings.truck_id), name: s(truck.name) ?? '', contactEmail: s(truck.contact_email),
    enabled: settings.review_requests_enabled === true, reviewUrl: s(settings.google_review_url),
    timing: timingOf(settings.review_request_timing),
    active: truck.is_active !== false && truck.active !== false,
    timezone: s(truck.timezone), country: s(truck.country),
  }
}
const requestOf = (q: Row): RequestRow => ({
  id: String(q.id), truckId: String(q.truck_id), orderKey: String(q.order_key), emailHash: String(q.email_hash), locale: String(q.locale),
  dueAt: String(q.due_at), status: String(q.status), attempts: Number(q.attempts ?? 0), sentAt: s(q.sent_at), unsubscribeToken: String(q.unsubscribe_token),
  createdAt: String(q.created_at),
})

export function supabaseReviewStore(db: SupabaseClient): ReviewStore {
  async function ordersFacts(rows: Row[]): Promise<ReviewOrder[]> {
    if (!rows.length) return []
    const keys = rows.map(r => String(r.order_key))
    // till-pack-2: the reversals too, so a refund that failed (reversed — it used to be deleted) does not count as a refund.
    const { data: refunds } = await db.from('order_payments').select(`order_key, kind, ${NETTING_COLUMNS}`).in('order_key', keys).in('kind', ['refund', 'reversal']).eq('state', 'succeeded')
    const refunded = new Set(netted((refunds ?? []) as Row[]).filter(r => (r as Row).kind === 'refund').map(r => String((r as Row).order_key)))
    return rows.map(o => ({
      orderKey: String(o.order_key), truckId: String(o.truck_id), status: s(o.status), collectedAt: s(o.collected_at), customerEmail: s(o.customer_email),
      paymentStatus: s(o.payment_status), hasRefund: refunded.has(String(o.order_key)), orderType: s(o.order_type), deliveryDueAt: s(o.delivery_due_at),
      orderedAt: s(o.placed_at) ?? s(o.created_at), country: s(o.country), currency: s(o.currency),
    }))
  }

  return {
    async globalEnabled() {
      const { data } = await db.from('platform_switches').select('review_requests_enabled').eq('id', true).maybeSingle()
      return (data as Row | null)?.review_requests_enabled === true
    },
    async enabledTrucks() {
      const { data: settings } = await db.from('truck_review_settings').select('*').eq('review_requests_enabled', true)
      const list = (settings ?? []) as Row[]
      if (!list.length) return []
      const { data: trucks } = await db.from('trucks').select(TRUCK_COLS).in('id', list.map(x => String(x.truck_id)))
      const byId = new Map(((trucks ?? []) as Row[]).map(t => [String(t.id), t]))
      return list.map(x => truckOf(x, byId.get(String(x.truck_id)) ?? null)).filter((t): t is ReviewTruck => !!t)
    },
    async truck(truckId) {
      const [{ data: settings }, { data: truck }] = await Promise.all([
        db.from('truck_review_settings').select('*').eq('truck_id', truckId).maybeSingle(),
        db.from('trucks').select(TRUCK_COLS).eq('id', truckId).maybeSingle(),
      ])
      return settings ? truckOf(settings as Row, (truck as Row | null) ?? null) : null
    },
    async candidateOrders(truckId, sinceIso) {
      const { data: collected } = await db.from('orders').select(ORDER_COLS).eq('truck_id', truckId).eq('status', 'collected').gte('collected_at', sinceIso).not('customer_email', 'is', null)
      const rows = (collected ?? []) as Row[]
      if (!rows.length) return []
      const { data: asked } = await db.from('review_requests').select('order_key').in('order_key', rows.map(r => String(r.order_key)))
      const done = new Set(((asked ?? []) as Row[]).map(a => String(a.order_key)))
      return ordersFacts(rows.filter(r => !done.has(String(r.order_key))))
    },
    async order(orderKey) {
      const { data } = await db.from('orders').select(ORDER_COLS).eq('order_key', orderKey).maybeSingle()
      return data ? (await ordersFacts([data as Row]))[0] : null
    },
    async optedOut(truckId, hash) {
      const { data } = await db.from('review_request_optouts').select('truck_id').eq('truck_id', truckId).eq('email_hash', hash).maybeSingle()
      return !!data
    },
    async priorRequests(truckId, hash) {
      const { data } = await db.from('review_requests').select('status, due_at, sent_at').eq('truck_id', truckId).eq('email_hash', hash)
      return ((data ?? []) as Row[]).map(p => ({ status: String(p.status), dueAt: String(p.due_at), sentAt: s(p.sent_at) }))
    },
    async insertRequest(r) {
      const { error } = await db.from('review_requests').insert({
        truck_id: r.truckId, order_key: r.orderKey, email_hash: r.emailHash, locale: r.locale, completed_at: r.completedAt, completion_signal: r.signal,
        due_at: r.dueAt, status: r.status, skip_reason: r.skipReason, unsubscribe_token: r.unsubscribeToken,
      })
      return !error
    },
    async dueRequests(nowIso, limit) {
      const { data } = await db.from('review_requests').select('*').eq('status', 'scheduled').lte('due_at', nowIso).order('due_at', { ascending: true }).limit(limit)
      return ((data ?? []) as Row[]).map(requestOf)
    },
    async updateRequest(id, patch) {
      const row: Row = { updated_at: new Date().toISOString() }
      if (patch.status !== undefined) row.status = patch.status
      if (patch.attempts !== undefined) row.attempts = patch.attempts
      if (patch.sentAt !== undefined) row.sent_at = patch.sentAt
      if (patch.skipReason !== undefined) row.skip_reason = patch.skipReason
      if (patch.dueAt !== undefined) row.due_at = patch.dueAt
      await db.from('review_requests').update(row).eq('id', id)
    },
    async deleteRequestsBefore(iso) {
      const { data } = await db.from('review_requests').delete().lt('created_at', iso).select('id')
      return (data ?? []).length
    },
    async requestByToken(token) {
      const { data } = await db.from('review_requests').select('*').eq('unsubscribe_token', token).maybeSingle()
      return data ? requestOf(data as Row) : null
    },
    async addOptOut(truckId, hash, source) {
      const { data } = await db.from('review_request_optouts').select('truck_id').eq('truck_id', truckId).eq('email_hash', hash).maybeSingle()
      if (!data) await db.from('review_request_optouts').insert({ truck_id: truckId, email_hash: hash, source })
    },
  }
}
