// lib/accounting/store.ts — accounting-1 (25 December 2026, docs/accounting-1-report.md): the database half of closing days
// (lib/accounting/close.ts CloseStore) — service role only. Reads in pages of 1,000 (the API's cap) and `in` lists in chunks of 200.
// Never reads a customer's name or phone; the email is read only to tell an online order from a walk-up, and is never stored.
import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { withoutReversals } from '@/lib/payments/reversals'
import type { CloseStore, ClosedDay, Snapshot } from '@/lib/accounting/close'
import type { AccEvent, AccOrder, AccPayment, DaySummary } from '@/lib/accounting/model'

export const ACC_ORDER_COLS = 'order_key, id, created_at, updated_at, event_date, event_id, van_id, customer_email, status, total, total_minor, currency, items, '
  + 'discount_amt, discount_code, food_minor, tax_minor, tax_inclusive, tax_rate_milli, tax_breakdown, tip_minor, service_fee_minor, card_surcharge_minor, '
  + 'delivery_fee_minor, vat_regime'
const PAY_COLS = 'id, order_key, kind, channel, method, amount_minor, state, created_at, reverses_payment_id, livemode'
const PAGE = 1000, CHUNK = 200

type Q = { range: (a: number, b: number) => PromiseLike<{ data: unknown[] | null; error: { message: string } | null }> }
async function paged<T>(build: () => Q): Promise<T[]> {
  const out: T[] = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await build().range(from, from + PAGE - 1)
    if (error) throw new Error(`[accounting] read failed: ${error.message}`)
    out.push(...((data ?? []) as T[]))
    if (!data || data.length < PAGE) return out
  }
}
const chunks = <T,>(a: T[]) => { const o: T[][] = []; for (let i = 0; i < a.length; i += CHUNK) o.push(a.slice(i, i + CHUNK)); return o }
/** A payment row counts when it is live money — lib/payments/ledger isLiveRow's rule: livemode true, or a test-mode ONLINE row on a truck
 *  whose connected Stripe account is itself a test account (operators.stripe_account_livemode === false; a failed lookup counts nothing). */
async function testAccount(db: SupabaseClient, truckId: string): Promise<boolean> {
  const { data: t } = await db.from('trucks').select('operator_id').eq('id', truckId).maybeSingle()
  if (!t?.operator_id) return false
  const { data: op } = await db.from('operators').select('stripe_account_livemode').eq('id', t.operator_id).maybeSingle()
  return op?.stripe_account_livemode === false
}

export function supabaseCloseStore(db: SupabaseClient): CloseStore {
  return {
    ordersByEventDate: (truckId, from, to) => paged<AccOrder>(() => db.from('orders').select(ACC_ORDER_COLS).eq('truck_id', truckId)
      .gte('event_date', from).lte('event_date', to).order('created_at').order('order_key') as unknown as Q),
    ordersUpdatedBetween: (truckId, fromIso, toIso) => paged<AccOrder>(() => db.from('orders').select(ACC_ORDER_COLS).eq('truck_id', truckId)
      .gte('updated_at', fromIso).lt('updated_at', toIso).order('updated_at').order('order_key') as unknown as Q),
    async ordersByKeys(truckId, keys) {
      const out: AccOrder[] = []
      for (const c of chunks(keys)) {
        const { data, error } = await db.from('orders').select(ACC_ORDER_COLS).eq('truck_id', truckId).in('order_key', c)
        if (error) throw new Error(`[accounting] read failed: ${error.message}`)
        out.push(...((data ?? []) as unknown as AccOrder[]))
      }
      return out
    },
    async paymentsFor(truckId, keys) {
      const rows: Record<string, unknown>[] = []
      for (const c of chunks(keys)) {
        const { data, error } = await db.from('order_payments').select(PAY_COLS).eq('truck_id', truckId).in('order_key', c)
        if (error) throw new Error(`[accounting] read failed: ${error.message}`)
        rows.push(...((data ?? []) as Record<string, unknown>[]))
      }
      const isTest = rows.some(r => r.livemode === false && r.channel === 'online') ? await testAccount(db, truckId).catch(() => false) : false
      const live = (r: Record<string, unknown>) => r.livemode === true || (isTest && r.livemode === false && r.channel === 'online')
      return withoutReversals(rows as never[]).filter((r: Record<string, unknown>) => r.state === 'succeeded' && live(r) && (r.kind === 'charge' || r.kind === 'refund'))
        .map((r: Record<string, unknown>) => ({ order_key: String(r.order_key), kind: r.kind as 'charge' | 'refund', channel: (r.channel as string) ?? null, method: (r.method as string) ?? null,
          amount_minor: Number(r.amount_minor) || 0, created_at: (r.created_at as string) ?? null })) as AccPayment[]
    },
    async paymentOrderKeysBetween(truckId, fromIso, toIso) {
      const rows = await paged<{ order_key: string }>(() => db.from('order_payments').select('order_key').eq('truck_id', truckId)
        .gte('created_at', fromIso).lt('created_at', toIso).order('created_at').order('id') as unknown as Q)
      return [...new Set(rows.map(r => r.order_key))]
    },
    async events(truckId, from, to) {
      const rows = await paged<Record<string, unknown>>(() => db.from('truck_events').select('id, event_date, start_time, end_time, venue_name, status, auto_close')
        .eq('truck_id', truckId).gte('event_date', from).lte('event_date', to).order('event_date').order('id') as unknown as Q)
      return rows.map(r => ({ id: String(r.id), event_date: String(r.event_date), start_time: (r.start_time as string) ?? null, end_time: (r.end_time as string) ?? null,
        name: String(r.venue_name ?? ''), status: (r.status as string) ?? null, auto_close: typeof r.auto_close === 'boolean' ? r.auto_close : null })) as AccEvent[]
    },
    async closedDays(truckId, book, from, to) {
      const rows = await paged<{ trading_day: string; summary: DaySummary }>(() => db.from('accounting_days').select('trading_day, summary').eq('truck_id', truckId)
        .eq('book', book).gte('trading_day', from).lte('trading_day', to).order('trading_day') as unknown as Q)
      return rows as ClosedDay[]
    },
    async snapshots(keys) {
      const out: Snapshot[] = []
      for (const c of chunks(keys)) {
        const { data, error } = await db.from('accounting_order_snapshots').select('order_key, trading_day, share, accounted_in').in('order_key', c)
        if (error) throw new Error(`[accounting] read failed: ${error.message}`)
        out.push(...((data ?? []) as unknown as Snapshot[]))
      }
      return out
    },
    async closeDay(truckId, book, day, summary, snapshots) {
      const docs = [summary.sales, summary.adjustment].filter(d => d && d.totalMinor > 0).map(d => ({
        kind: d!.kind, reference: d!.reference, credit: d!.credit, total_minor: d!.totalMinor, currency: summary.currency,
      }))
      const { data, error } = await db.rpc('accounting_close_day', { p_truck_id: truckId, p_book: book, p_day: day, p_summary: summary, p_documents: docs, p_snapshots: snapshots })
      if (error) throw new Error(`[accounting] closing ${day} failed: ${error.message}`)
      return data === 'already' ? 'already' : 'closed'
    },
  }
}
