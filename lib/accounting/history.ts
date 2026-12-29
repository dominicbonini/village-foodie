// lib/accounting/history.ts — reports-layout-1 (26 December 2026, docs/reports-layout-1-report.md). WHAT'S BEEN SENT: Manage › Reports ›
// Accounting's status card and "DAILY SUMMARIES", and the "waiting" line in Settings › Accounting. READ-ONLY: nothing is closed by looking —
// a day not closed yet is worked out with the same closeDays over a store that writes nothing (the numbers a download or the morning's
// posting would freeze); only a download or a posting closes days (accounting-1, unchanged).
//   • One row per trading day in the range (default: the last 14 complete-able days, ending at lastPossibleDay): its markets, the day's
//     sales total, a refund / change from earlier days on it (the ADJ document), its references and a status:
//       sent / draft ("Sent as draft") — every document of the day accepted by the program (any still a draft → draft);
//       failed ("Couldn't send — retrying") — a document failed and will be tried again;
//       paused ("Paused — pick an account again") — the connection is paused and the day's documents are waiting;
//       nothing ("Nothing to send") — a trading day with nothing in it;
//       not_trading ("Not trading") — no market and no sales;
//       waiting ("Waiting — close {event} to finish this day") — an event that day is still open (accounting-1 open item 9);
//       sending ("Sending soon", loyalty-3 9c) — complete but not sent yet, and the truck is connected (active, the day on or after its start):
//         the next run sends it;
//       null — complete but never going (no connection, revoked, before it started), or still in progress.
//   • `waiting` (for Settings): the oldest day held open by an event the truck left open, whatever the range.
// Service role only. Never reads a customer's name, email or phone.
import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { supabaseCloseStore } from '@/lib/accounting/store'
import { closeDays, lastPossibleDay, type CloseStore } from '@/lib/accounting/close'
import { truckBooks } from '@/lib/accounting/export'
import { configuredProviders, providerConfigured, type ProviderId } from '@/lib/accounting/config'
import { PROGRAM_NAMES, providerOf, dayText } from '@/lib/accounting/service'
import { addDays, eventStillOpen, type AccEvent, type DaySummary } from '@/lib/accounting/model'
import { formatMinor } from '@/lib/money-format'

export const HISTORY_DEFAULT_DAYS = 14
export const HISTORY_MAX_DAYS = 93
export type DayStatus = 'sent' | 'draft' | 'failed' | 'paused' | 'nothing' | 'not_trading' | 'waiting' | 'sending' | null
export interface HistEvent extends AccEvent { label: string }
export interface DocLite { trading_day: string; kind: 'sales' | 'adjustment'; reference: string; status: 'pending' | 'sent' | 'failed' | 'draft'; total_minor: number }
export interface ConnLite { provider: ProviderId; status: 'active' | 'paused' | 'revoked'; start_day: string }
export interface HistDay {
  day: string
  markets: string[]
  /** The day's sales total (minor units); null while the day isn't worked out (waiting, in progress). */
  totalMinor: number | null
  /** A refund or change to an earlier day's orders, on this day: a credit note (credit) or extra lines. */
  adjustment: { credit: boolean; totalMinor: number } | null
  status: DayStatus
  waitingEvent: string | null
  references: string[]
  /** Frozen (closed by a download or a posting) — false = worked out now, not closed. */
  closed: boolean
  summary: DaySummary | null
}

/** The row for each day — plain, so the harness can drive it. */
export function historyDays(input: {
  days: readonly string[]
  summaries: ReadonlyMap<string, { summary: DaySummary; closed: boolean }>
  events: readonly HistEvent[]
  docs: readonly DocLite[]
  conn: ConnLite | null
}): HistDay[] {
  return input.days.map(day => {
    const evs = input.events.filter(e => e.event_date === day && e.status !== 'cancelled')
    const s = input.summaries.get(day) ?? null
    const fromEvents = [...new Set(evs.map(e => e.label).filter(Boolean))]
    const markets = fromEvents.length ? fromEvents : [...new Set((s?.summary.audit.events ?? []).map(e => e.name).filter(Boolean))]
    const base = { day, markets, totalMinor: null, adjustment: null, status: null as DayStatus, waitingEvent: null, references: [] as string[], closed: !!s?.closed, summary: s?.summary ?? null }
    if (!s) {
      const open = evs.find(eventStillOpen)
      if (open) return { ...base, status: 'waiting', waitingEvent: open.label }
      return base                                                     // still in progress (its events haven't ended, or before 04:00)
    }
    const sum = s.summary
    const adj = sum.adjustment && sum.adjustment.totalMinor !== 0 ? { credit: sum.adjustment.credit, totalMinor: sum.adjustment.totalMinor } : null
    const total = sum.sales.totalMinor
    const references = [sum.sales.totalMinor !== 0 ? sum.sales.reference : null, adj ? sum.adjustment!.reference : null].filter(Boolean) as string[]
    const row = { ...base, totalMinor: total, adjustment: adj, references }
    if (total === 0 && !adj) return { ...row, status: (evs.length === 0 && sum.audit.orders === 0 ? 'not_trading' : 'nothing') as DayStatus }
    const docs = input.docs.filter(d => d.trading_day === day && d.total_minor > 0)
    const c = input.conn
    // loyalty-3 9c: complete, not sent, and the next run will send it → "Sending soon"; with no connection it stays blank
    const goesNext = !!c && c.status === 'active' && day >= c.start_day
    if (!s.closed || !docs.length) return goesNext ? { ...row, status: 'sending' as DayStatus } : row
    if (docs.every(d => d.status === 'sent' || d.status === 'draft')) return { ...row, status: (docs.some(d => d.status === 'draft') ? 'draft' : 'sent') as DayStatus }
    if (!c || c.status === 'revoked' || day < c.start_day) return row          // never going: the files are how this day reaches the books
    if (c.status === 'paused') return { ...row, status: 'paused' as DayStatus }
    if (docs.some(d => d.status === 'failed')) return { ...row, status: 'failed' as DayStatus }
    return { ...row, status: 'sending' as DayStatus }                          // pending: goes at the next run
  })
}

type Truck = Record<string, unknown> & { id: string }
type EventRow = { id: string; event_date: string; start_time: string | null; end_time: string | null; venue_name: string | null; private_name?: string | null; status: string | null; auto_close: boolean | null }
const EVENT_COLS = 'id, event_date, start_time, end_time, venue_name, private_name, status, auto_close'
const toEvent = (r: EventRow): HistEvent => ({ id: r.id, event_date: r.event_date, start_time: r.start_time, end_time: r.end_time, name: r.venue_name ?? '', status: r.status,
  auto_close: typeof r.auto_close === 'boolean' ? r.auto_close : null, label: (r.venue_name || r.private_name || '').trim() })
const ymd = /^\d{4}-\d{2}-\d{2}$/

/** The oldest day held open by an event the truck left open (opened by hand, not closing itself) — for Settings' "{day} is waiting…". */
export async function waitingDay(db: SupabaseClient, truck: Truck, locale: string, timeZone: string, now = new Date()): Promise<{ day: string; label: string; event: string } | null> {
  const last = lastPossibleDay(now, timeZone)
  const { data, error } = await db.from('truck_events').select(EVENT_COLS).eq('truck_id', truck.id).eq('status', 'open').lte('event_date', last).order('event_date').limit(50)
  if (error) throw new Error(`[accounting] read failed: ${error.message}`)
  const e = ((data ?? []) as EventRow[]).map(toEvent).find(eventStillOpen)
  return e ? { day: e.event_date, label: dayText(e.event_date, locale), event: e.label } : null
}

export type HistoryAnswer = {
  ok: true
  /** A Xero / QuickBooks app is set up (env vars) — the status card shows only then. */
  available: boolean
  planAllows: boolean
  connection: null | { provider: ProviderId; program: string; orgName: string | null; status: 'active' | 'paused' | 'revoked'; drafts: boolean }
  from: string; to: string
  currency: string
  days: (HistDay & { label: string; total: string | null; adjustmentText: string | null })[]
  waiting: { day: string; label: string; event: string } | null
} | { ok: false; reason: 'bad_range' }

/** reports-sales-1: `preview` (dev server only, lib/accounting/preview.ts) stands in for the connection while no program's keys are set:
 *  the days are still worked out read-only from the truck's own orders and events; only the connection is the fixture's. */
/** reports-one-1 (dev preview only, lib/accounting/preview.ts): the finished days with sales read as sent as drafts (nothing was really sent);
 *  "Pretend a day didn't send" makes the latest of them `failed`; "Pretend Xero is disconnected" leaves the latest unsent (null). Pure. */
export function previewStatuses(rows: HistDay[], status: ConnLite['status'], trouble: null | 'failed' | 'revoked'): HistDay[] {
  const finished = rows.filter(r => r.summary && (r.totalMinor ?? 0) > 0 && (r.status === 'sending' || r.status === null))
  const latest = finished[0]?.day ?? null                                         // rows are newest first
  return rows.map(r => {
    if (!finished.includes(r)) return r
    if (r.day === latest && trouble === 'failed') return { ...r, status: 'failed' as DayStatus }
    if (r.day === latest && (trouble === 'revoked' || status === 'revoked')) return { ...r, status: null }
    return { ...r, status: 'draft' as DayStatus }
  })
}

export async function accountingHistory(db: SupabaseClient, truck: Truck, planAllows: boolean, from?: unknown, to?: unknown, now = new Date(),
  preview?: { conn: (ConnLite & { org_name: string | null; drafts: boolean }) | null; trouble?: null | 'failed' | 'revoked' }): Promise<HistoryAnswer> {
  const b = await truckBooks(truck)
  const last = lastPossibleDay(now, b.timeZone)
  const t2 = typeof to === 'string' && to ? to : last
  const f2 = typeof from === 'string' && from ? from : addDays(t2, -(HISTORY_DEFAULT_DAYS - 1))
  if (!ymd.test(f2) || !ymd.test(t2) || f2 > t2 || addDays(f2, HISTORY_MAX_DAYS) <= t2) return { ok: false, reason: 'bad_range' }
  const store = supabaseCloseStore(db)
  // 🔴 READ-ONLY: the same closeDays, over a store whose closeDay writes nothing — a day not closed yet is worked out, never frozen.
  const dry: CloseStore = { ...store, closeDay: async () => 'closed' }
  const closed = new Set((await store.closedDays(truck.id, '', f2, t2)).map(d => d.trading_day))
  const all = await closeDays(dry, b, f2, t2, now)
  const summaries = new Map(all.map(d => [d.trading_day, { summary: d.summary, closed: closed.has(d.trading_day) }]))
  const { data: evData, error: evErr } = await db.from('truck_events').select(EVENT_COLS).eq('truck_id', truck.id).gte('event_date', f2).lte('event_date', t2).order('event_date').limit(2000)
  if (evErr) throw new Error(`[accounting] read failed: ${evErr.message}`)
  const { data: docData, error: docErr } = await db.from('accounting_documents').select('trading_day, kind, reference, status, total_minor').eq('truck_id', truck.id).eq('book', '')
    .gte('trading_day', f2).lte('trading_day', t2).limit(1000)
  if (docErr) throw new Error(`[accounting] read failed: ${docErr.message}`)
  const available = configuredProviders().length > 0 || !!preview
  type ConnRead = ConnLite & { org_name: string | null; drafts: boolean }
  let conn: ConnRead | null = preview?.conn ?? null
  if (available && !preview) {
    const { data } = await db.from('accounting_connections').select('provider, org_name, status, drafts, start_day').eq('truck_id', truck.id).maybeSingle()
    const row = data as ConnRead | null
    if (row && providerConfigured(row.provider)) conn = row
  }
  const days: string[] = []
  for (let d = t2; d >= f2; d = addDays(d, -1)) days.push(d)          // newest first
  let rows = historyDays({ days, summaries, events: ((evData ?? []) as EventRow[]).map(toEvent), docs: (docData ?? []) as DocLite[], conn })
  if (preview?.conn) rows = previewStatuses(rows, preview.conn.status, preview.trouble ?? null)   // reports-one-1: dev preview only
  const money = (n: number) => formatMinor(n, b.fmt)
  return {
    ok: true, available, planAllows,
    connection: conn ? { provider: conn.provider, program: PROGRAM_NAMES[conn.provider], orgName: conn.org_name, status: conn.status, drafts: conn.drafts && providerOf(conn.provider).drafts } : null,
    from: f2, to: t2, currency: b.currency,
    days: rows.map(r => ({ ...r, label: dayText(r.day, b.locale), total: r.totalMinor == null ? null : money(r.totalMinor), adjustmentText: r.adjustment ? money(r.adjustment.totalMinor) : null })),
    waiting: await waitingDay(db, truck, b.locale, b.timeZone, now),
  }
}
