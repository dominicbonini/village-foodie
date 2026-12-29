'use client'
// components/manage/reports/ReportsSales.tsx — reports-one-1 (29 December 2026, docs/reports-one-1-report.md): MANAGE › REPORTS › SALES AS
// ONE REPORT (design boards 5e–5h). Layout, wording and where things live only: what goes to Xero / QuickBooks and how (one invoice per
// trading day, the 04:00 cut-off, credit notes, drafts), the files' contents and the plan rules are unchanged.
//   1 · TOP BAR — the chips Today · Yesterday · This week · Last week · This month · Last month · Choose dates (reports-one-2), "All markets ▾",
//       one orange "Download ▾", and the dates in words under the chips. Everything updates as it is picked (no "View report"). The last
//       choice is remembered per truck (this device's localStorage, `hg-reports-dates:<truck>`); the default is Today (reports-one-2; was
//       This week). Today and Yesterday are TRADING days (the accounting send's 04:00 cut-off: at 01:30 "Today" is still last night's
//       market). EXACTLY ONE chip is selected: Choose dates selects itself only; typed dates select Choose dates, or the preset they match
//       exactly. Today and Yesterday show no "▲ x% on the … before" line; with no sales they say "No sales yet today" / "No sales yesterday".
//   2 · BANNER, only when needed — amber "Sat 19 Dec didn't send to Xero." (Try again · See why); red "Xero is disconnected. Sales aren't
//       being sent." (Reconnect).
//   3 · FOUR TILES — Sales · Profit on items · Orders · Average order; the change on the period before under Sales and Orders; "Also: £64.00
//       tips · £18.00 refunded".
//   4 · BY DAY — Day | Market | Orders | Sales | Profit on items | Xero; trading days only; "4 trading days · 3 days closed"; tap a day for
//       its details. The card's corner: connected "✓ Xero each morning · Accounting ›"; Pro/Unlimited not connected "Send sales to Xero or
//       QuickBooks automatically · Connect ›" (not when the accountant uses Sage or FreeAgent); other plans nothing.
//   5 · WHAT SOLD (top 6; "All 34 items ›") beside HOW CUSTOMERS PAID (Card online · Card at the truck · Cash · Not recorded).
//   6 · "See all 196 orders ›" — the existing orders list (the page's, `renderOrders`).
//   7 · NO SALES — "No sales from 21 to 27 Dec", "Your last sales were on Sun 20 Dec.", "Show the week of 14 Dec"; Download greyed out.
//   8 · DOWNLOAD MENU — For you: Sales summary (PDF), All orders (CSV); For your accountant: FIRST "Your accountant uses: Xero ▾" (Xero ·
//       QuickBooks · Sage where its file is offered · FreeAgent in GB · Other / not sure — reports-one-2, moved here from the Accounting panel
//       so it works with or without the Xero / Intuit keys; changing it saves at once and reorders the files under it), then the import files,
//       Accountant report (CSV), Daily VAT totals (CSV) (whole periods); the accountant's software first ("· your software"); "All files use
//       the dates and market above."
//   9 · the ACCOUNTING PANEL (AccountingPanel.tsx).
// Phone (375): chips scroll sideways → dates + market + Download → banner → 2×2 tiles → How customers paid → By day as a list → What sold
// (top 4) → "See all … orders ›" and "✓ Accounting ›".
// The connection parts show only where a Xero / QuickBooks app is set up (or the dev server's preview, lib/accounting/preview.ts): a truck
// in production without keys sees no connect prompt, no status column, no banner and no panel — as before.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useT } from '@/lib/i18n/use-t'
import '@/lib/i18n/catalog/manageReports'
import '@/lib/i18n/catalog/manageSettings'
import { useTruckTime } from '@/components/TruckTimeContext'
import { useCountrySettings } from '@/components/CountrySettingsProvider'
import { moneyFormatOf } from '@/lib/country-settings-types'
import { formatMinor, minorDigits, type MoneyFormat } from '@/lib/money-format'
import { formatYmdShortMonth, formatTime, clockOfInstantInTz, intlDateLocale } from '@/lib/time-utils'
import { summarise, type AccountRow, type Channel, type PaymentMethod, type TaxBasis } from '@/lib/accounts/ledger'
import { ordersCsv, type CsvWords } from '@/lib/accounts/csv'
import { formatRateMilli } from '@/lib/order-charge-lines'
import { VanFilter, VAN_FILTER_ALL, matchesVanFilter, vanFilterFilenameSuffix, type VanFilterValue } from '@/components/manage/VanFilter'
import { useDailyTotals, type DailyTotalsTruck } from '@/components/manage/DailyTotalsCsv'
import {
  CHIP_KEYS, chipRange, chipOf, comparisonRange, isDayChip, changeOf, weekStartDay, weekOf, byDay, closedDays, paidTotals, itemsSold, dayBadge, dailyTotalsSpan, marketOf, isCancelled,
  type ChipKey, type Range, type ReportOrder, type DayRow, type DayBadge, type HistStatus,
} from '@/lib/reports/sales-view'
import { summaryHtml, type SummaryWords } from '@/lib/reports/summary-print'
import { tradingDayOf } from '@/lib/accounting/model'
import { AccountingPanel, type AccountingPage, type AccountantUses } from '@/components/manage/reports/AccountingPanel'
import { salesSummaryPdf } from '@/lib/reports/summary-pdf-canvas'
import { isNativeApp, deliverPdf } from '@/lib/reports/summary-pdf-deliver'

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the manage page's api() answers any action's shape
type Api = (action: string, extra?: Record<string, unknown>) => Promise<any>
type Provider = 'xero' | 'quickbooks'
type HistDay = { day: string; label: string; markets: string[]; totalMinor: number | null; status: HistStatus; waitingEvent: string | null; references: string[]; summary: unknown }
type History = { ok: true; available: boolean; planAllows: boolean; from: string; to: string
  connection: null | { provider: Provider; program: string; orgName: string | null; status: 'active' | 'paused' | 'revoked'; drafts: boolean }; days: HistDay[] }
type Offer = { quickbooks: boolean; sage: boolean; hasSales: boolean | null; accountantUses: AccountantUses | null }
type Compare = { orders: number; salesMinor: number; byMarket: Record<string, { orders: number; salesMinor: number }> }
/* eslint-disable @typescript-eslint/no-explicit-any -- get_report's rows are the page's loose order rows, as ReportsTab's were */
type Report = { orders: any[]; eventsMap?: Record<string, { venue_name: string | null; town: string | null; van_id: string | null }>; eventsByDate?: Record<string, { venue_name: string | null; town: string | null }>
  accounts?: { rows: AccountRow[]; currency: string; taxLabel: string; taxInclusive: boolean }; compare?: Compare; charges?: { taxLabel: string } | null; [k: string]: any }
/* eslint-enable @typescript-eslint/no-explicit-any */
export type SalesTruck = DailyTotalsTruck & { id: string; name?: string | null }

const HISTORY_MAX_DAYS = 93
const CARD = 'bg-white border border-slate-200 rounded-xl'
const chipCls = (on: boolean) => `shrink-0 px-3 py-1.5 rounded-full text-sm font-semibold border whitespace-nowrap transition-colors ${on ? 'bg-slate-900 border-slate-900 text-white' : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'}`
const selCls = 'border border-slate-200 rounded-xl px-3 py-2 text-sm bg-white text-slate-900 max-w-[12rem] truncate'
const storeKey = (truckId: string) => `hg-reports-dates:${truckId}`

/** An order's total in minor units (the simple totals: the change lines, the phone's order rows). */
const orderMinor = (o: ReportOrder, digits: number) => Math.round((Number(o.total) || 0) * 10 ** digits)

export function ReportsSales({ truck, api, showToast, hasAdvanced, panelSignal = 0, onOpenMenu, onOpenBilling, connectHref, renderOrders }: {
  truck: SalesTruck
  api: Api
  showToast: (msg: string, kind?: 'success' | 'error') => void
  hasAdvanced: boolean
  /** Bumped to open the Accounting panel (an old Settings › Accounting link, the program's sign-in coming back). */
  panelSignal?: number
  onOpenMenu: () => void
  onOpenBilling: () => void
  connectHref: (p: Provider) => string
  /** The page's existing orders list (Orders / Items, Export CSV) for these orders. */
  renderOrders: (p: { orders: ReportOrder[]; report: Report; from: string; to: string; onBack: () => void }) => React.ReactNode
}) {
  const t = useT('manageReports')
  const tS = useT('manageSettings')
  const ts = useTruckTime()
  const cs = useCountrySettings()
  const truckFmt = moneyFormatOf(cs)
  const locale = ts.locale
  // reports-one-2: the TRADING day (04:00 cut-off, as the accounting send), so Today / Yesterday and every chip's end follow the market,
  // not the calendar: an order at 00:40 at a market that started yesterday is yesterday's (the report reads orders by their event date).
  const today = tradingDayOf(new Date().toISOString(), ts.timeZone) ?? new Date().toISOString().slice(0, 10)
  const firstDay = useMemo(() => weekStartDay(intlDateLocale(locale)), [locale])

  // ── the dates: remembered per truck, Today by default (reports-one-2) ──
  const [saved] = useState<{ chip: ChipKey; range: Range }>(() => {
    try {
      const v = typeof window === 'undefined' ? null : JSON.parse(localStorage.getItem(storeKey(truck.id)) || 'null') as { key?: ChipKey; from?: string; to?: string } | null
      if (v?.key && v.key !== 'custom' && (CHIP_KEYS as readonly string[]).includes(v.key)) return { chip: v.key, range: chipRange(v.key, today, firstDay) }
      if (v?.key === 'custom' && v.from && v.to && v.from <= v.to) return { chip: 'custom', range: { from: v.from, to: v.to > today ? today : v.to } }
    } catch { /* nothing saved */ }
    return { chip: 'today', range: chipRange('today', today, firstDay) }
  })
  const [chip, setChip] = useState<ChipKey>(saved.chip)
  const [range, setRange] = useState<Range>(saved.range)
  const [choosing, setChoosing] = useState(false)
  const pick = (key: ChipKey, r?: Range) => {
    const next = r ?? (key === 'custom' ? range : chipRange(key, today, firstDay))
    setChip(key); setRange(next)
    try { localStorage.setItem(storeKey(truck.id), JSON.stringify(key === 'custom' ? { key, from: next.from, to: next.to } : { key })) } catch { /* private mode */ }
  }
  /** Typed dates: Choose dates — or the preset they are exactly (this week's dates select This week). */
  const pickTyped = (r: Range) => pick(chipOf(r, today, firstDay), r)

  const [marketPick, setMarket] = useState('')
  const [vans, setVans] = useState<{ id: string; name: string }[]>([])
  const [vanFilter, setVanFilter] = useState<VanFilterValue>(VAN_FILTER_ALL)
  useEffect(() => { api('get_vans').then(r => setVans((r?.vans || []).map((v: { id: string; name: string }) => ({ id: v.id, name: v.name })))).catch(() => {}) }, [api])

  // ── the reads ──
  const [report, setReport] = useState<Report | null | undefined>(undefined)
  const [compare, setCompare] = useState<Compare | null>(null)
  const [lastSale, setLastSale] = useState<string | null>(null)
  const readKey = `${chip}|${range.from}|${range.to}`
  const [readDone, setReadDone] = useState('')
  const loading = readDone !== readKey
  const [hist, setHist] = useState<History | null>(null)
  const [offer, setOffer] = useState<Offer | null>(null)
  const [page, setPage] = useState<AccountingPage | null>(null)
  const [accountantUses, setAccountantUses] = useState<AccountantUses | null>(null)
  const seq = useRef(0)
  const load = useCallback(async () => {
    const id = ++seq.current
    const cmp = comparisonRange(chip, range)
    try {
      const r = await api('get_report', { dateFrom: range.from, dateTo: range.to, compareFrom: cmp.from, compareTo: cmp.to })
      if (id !== seq.current) return
      setReport((r?.report?.orders ? r.report : null) as Report | null)
      setCompare((r?.report?.compare ?? r?.compare ?? null) as Compare | null)
      setLastSale(typeof r?.lastSaleDate === 'string' ? r.lastSaleDate : null)
    } catch { if (id === seq.current) setReport(null) } finally { if (id === seq.current) setReadDone(`${chip}|${range.from}|${range.to}`) }
  }, [api, chip, range])
  useEffect(() => { const id = setTimeout(() => { void load() }, 0); return () => clearTimeout(id) }, [load])
  const histFrom = useMemo(() => { const n = Math.round((Date.parse(`${range.to}T12:00:00Z`) - Date.parse(`${range.from}T12:00:00Z`)) / 86_400_000) + 1; return n > HISTORY_MAX_DAYS ? new Date(Date.parse(`${range.to}T12:00:00Z`) - (HISTORY_MAX_DAYS - 1) * 86_400_000).toISOString().slice(0, 10) : range.from }, [range])
  const loadHist = useCallback(async () => {
    try { const r = await api('get_accounting_history', { from: histFrom, to: range.to }); setHist(r?.ok ? r as History : null) } catch { setHist(null) }
  }, [api, histFrom, range.to])
  useEffect(() => { const id = setTimeout(() => { void loadHist() }, 0); return () => clearTimeout(id) }, [loadHist])
  useEffect(() => {
    let live = true
    api('get_accounting_file', { format: 'offer', from: range.from, to: range.to }).then(r => {
      if (!live || !r || typeof r.quickbooks !== 'boolean') return
      setOffer({ quickbooks: r.quickbooks, sage: r.sage, hasSales: typeof r.hasSales === 'boolean' ? r.hasSales : null, accountantUses: r.accountantUses ?? null })
      setAccountantUses(r.accountantUses ?? null)
    }).catch(() => { /* not offered (staff) */ })
    return () => { live = false }
  }, [api, range.from, range.to])
  const loadPage = useCallback(async () => {
    try { const r = await api('get_accounting_settings'); setPage(r?.available === true ? r as AccountingPage : null); if (r?.accountantUses !== undefined) setAccountantUses(r.accountantUses ?? null) } catch { setPage(null) }
  }, [api])
  useEffect(() => { const id = setTimeout(() => { void loadPage() }, 0); return () => clearTimeout(id) }, [loadPage])

  // ── the panel ──
  const [panelOpen, setPanelOpen] = useState(false)
  const [signalSeen, setSignalSeen] = useState(0)
  const panel = panelOpen || panelSignal > signalSeen
  const setPanel = (open: boolean) => { setPanelOpen(open); if (!open) setSignalSeen(panelSignal) }
  useEffect(() => { const id = setTimeout(() => {
    // back from the program's sign-in: ?accounting=connected | failed | cancelled&program=xero (the panel opens via panelSignal)
    try {
      const u = new URL(window.location.href)
      const outcome = u.searchParams.get('accounting'), prog = u.searchParams.get('program')
      if (outcome && (prog === 'xero' || prog === 'quickbooks')) {
        const name = prog === 'xero' ? 'Xero' : 'QuickBooks'
        if (outcome === 'connected') showToast(tS('accounting.connectedToast', { program: name }), 'success')
        else if (outcome === 'failed') showToast(tS('accounting.connectFailed', { program: name }), 'error')
        u.searchParams.delete('accounting'); u.searchParams.delete('program')
        window.history.replaceState(window.history.state, '', u.toString())
      }
    } catch { /* no URL */ }
  }, 0); return () => clearTimeout(id)
  // eslint-disable-next-line react-hooks/exhaustive-deps -- once per mount
  }, [])

  // ── what the screen holds, after the market (and van) filter ──
  const eventsMap = useMemo(() => report?.eventsMap ?? {}, [report])
  const eventsByDate = useMemo(() => report?.eventsByDate ?? {}, [report])
  const mkt = useCallback((eventId: string | null | undefined, eventDate: string | null | undefined) => marketOf(eventId, eventDate, eventsMap, eventsByDate), [eventsMap, eventsByDate])
  const inVan = useCallback((eventId: string | null | undefined) => { if (vanFilter === VAN_FILTER_ALL) return true; const ev = eventId ? eventsMap[eventId] : null; return !!ev && matchesVanFilter(ev.van_id, vanFilter) }, [vanFilter, eventsMap])
  const allOrders = useMemo(() => (report?.orders ?? []) as ReportOrder[], [report])
  const markets = useMemo(() => [...new Set(allOrders.map(o => mkt(o.event_id, o.event_date)).filter(Boolean))].sort((a, b) => a.localeCompare(b, locale)), [allOrders, mkt, locale])
  // a market that isn't in the new dates counts as All markets (the pick is kept while a read is under way)
  const market = marketPick && (report === undefined || loading || markets.includes(marketPick)) ? marketPick : ''
  const orders = useMemo(() => allOrders.filter(o => (!market || mkt(o.event_id, o.event_date) === market) && inVan(o.event_id)), [allOrders, market, mkt, inVan])
  const accounts = report?.accounts ?? null
  const rows = useMemo(() => accounts ? accounts.rows.filter(r => (!market || mkt(r.eventId, r.eventDate) === market) && inVan(r.eventId)) : null, [accounts, market, mkt, inVan])
  const tt = useMemo(() => rows ? summarise(rows).totals : null, [rows])
  const accCurrency: string = accounts?.currency ?? truckFmt.currency
  const digits = minorDigits(accCurrency)
  const accFmt: MoneyFormat = { currency: accCurrency, locale: truckFmt.locale }
  const money = (minor: number) => formatMinor(minor, accFmt)
  const minorOf = (o: ReportOrder) => orderMinor(o, digits)
  const live = orders.filter(o => !isCancelled(o))
  const simple = { orders: live.length, salesMinor: live.reduce((s, o) => s + minorOf(o), 0) }
  const salesMinor = tt ? tt.grossMinor : simple.salesMinor
  const orderCount = tt ? tt.orders : simple.orders
  const prev = compare ? (market ? compare.byMarket[market] ?? { orders: 0, salesMinor: 0 } : compare) : null
  const cmp = comparisonRange(chip, range)
  const days = byDay({ rows, orders, marketOfRow: (id, d) => mkt(id, d), minorOf: o => orderMinor(o, digits) })   // the React Compiler memoises it
  const closed = closedDays(range, today, days.map(d => d.day))
  const items = useMemo(() => itemsSold(orders), [orders])
  const paid = rows ? paidTotals(rows) : null
  const tipsMinor = orders.reduce((s, o) => s + (Number(o.tip_minor) || 0), 0)
  const noSales = report !== undefined && !loading && orders.length === 0

  // ── words ──
  const dayShort = (ymd: string) => formatYmdShortMonth(ymd, ts, { weekday: 'short', day: 'numeric', month: 'short' })
  const datesWords = useMemo(() => {
    const at = (ymd: string) => new Date(`${ymd}T12:00:00Z`)
    const f = new Intl.DateTimeFormat(intlDateLocale(locale), { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) as Intl.DateTimeFormat & { formatRange?: (a: Date, b: Date) => string }
    // With a year, English puts a comma after the weekday ("Mon, 21 Dec – Sun, 27 Dec 2026") where the day alone has none ("Mon 21 Dec",
    // the By day table's style): drop it only where the language's own day-without-year has no comma, so every other language keeps its style.
    const bare = new Intl.DateTimeFormat(intlDateLocale(locale), { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(at(range.from))
    const tidy = (w: string) => (bare.includes(',') ? w : w.replace(/,(?=\s)/g, ''))
    if (range.from === range.to) return tidy(f.format(at(range.from)))
    return tidy(typeof f.formatRange === 'function' ? f.formatRange(at(range.from), at(range.to)).replace(/\s*[–-]\s*/, ' – ') : `${f.format(at(range.from))} – ${f.format(at(range.to))}`)
  }, [range, locale])
  const pct = (x: number) => new Intl.NumberFormat(intlDateLocale(locale), { style: 'percent', maximumFractionDigits: 0 }).format(Math.abs(x))
  const changeLine = (now: number, before: number | undefined) => {
    if (before === undefined || isDayChip(chip)) return null   // reports-one-2: one day isn't compared with the day before
    const c = changeOf(now, before)
    if (c === null) return null
    const up = c >= 0
    const words = cmp.basis === 'week' ? t('one.change.week', { pct: pct(c) }) : cmp.basis === 'month' ? t('one.change.month', { pct: pct(c) }) : t('one.change.days', { pct: pct(c), n: cmp.days })
    return <p className={`text-xs font-semibold ${up ? 'text-emerald-700' : 'text-red-700'}`} data-reports-change="">{up ? '▲' : '▼'} {words}</p>
  }
  const program = hist?.connection?.program ?? page?.connection?.program ?? 'Xero'
  const badgeWords = (b: DayBadge) => b === 'in' ? t('one.status.in', { program }) : b === 'draft' ? t('one.status.draft', { program }) : b === 'tomorrow' ? t('one.status.tomorrow') : b === 'attention' ? t('one.status.attention') : ''
  const badgeTone = (b: DayBadge) => b === 'in' || b === 'draft' ? 'text-emerald-700' : b === 'attention' ? 'text-amber-700 font-semibold' : 'text-slate-500'

  // ── accounting: who sees what ──
  const available = !!page && !!hist?.available
  const planAllows = !!page?.planAllows
  const conn = hist?.connection ?? null
  const connected = available && planAllows && !!conn && conn.status !== 'revoked'
  const showStatus = available && planAllows && !!conn
  const histByDay = useMemo(() => new Map((hist?.days ?? []).map(d => [d.day, d])), [hist])
  const badgeOf = (day: string): DayBadge => !showStatus || !hist || day < hist.from || day > hist.to ? null : dayBadge(histByDay.get(day), conn?.status ?? null)
  const failedDay = showStatus ? (hist?.days ?? []).find(d => d.status === 'failed' || d.status === 'paused') ?? null : null
  const revoked = available && planAllows && conn?.status === 'revoked'
  const hideConnect = accountantUses === 'sage' || accountantUses === 'freeagent'

  const [sendBusy, setSendBusy] = useState(false)
  const sendNow = async () => {
    setSendBusy(true)
    try {
      const r = await api('accounting_send_now')
      const res = (r?.result ?? {}) as { sent?: string[]; drafted?: string[] }
      const n = (res.sent?.length ?? 0) + (res.drafted?.length ?? 0)
      showToast(r?.ok === false ? tS('accounting.saveFailed') : n ? tS('accounting.sendNowDone', { n }) : tS('accounting.sendNowNothing'), r?.ok === false ? 'error' : 'success')
      await loadHist()
    } catch { showToast(tS('accounting.saveFailed'), 'error') } finally { setSendBusy(false) }
  }
  const reconnect = () => {
    const p = conn?.provider ?? 'xero'
    if (!page || page.needsKeys?.includes(p)) { setPanel(true); return }
    window.location.href = connectHref(p)
  }
  const byDayRef = useRef<HTMLElement | null>(null)

  // ── views ──
  const [view, setView] = useState<'report' | 'orders'>('report')
  const viewKey = `${range.from}|${range.to}|${market}`
  const [allItemsFor, setAllItemsFor] = useState<string | null>(null)
  const showAllItems = allItemsFor === viewKey
  const [openDay, setOpenDay] = useState<DayRow | null>(null)

  // ── downloads ──
  const daily = useDailyTotals(truck, api, accFmt.currency)
  const span = dailyTotalsSpan(daily.kind, range)
  const fileScope = `${range.from}-to-${range.to}${market ? `-${market.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24)}` : ''}${vanFilterFilenameSuffix(vans, vanFilter)}`
  const csvWords: CsvWords = {
    header: k => t(`accountsCsv.header.${k}`),
    channel: (c: Channel) => t(c === 'online' ? 'accounts.online' : 'accounts.walkUp'),
    payment: (p: PaymentMethod) => t(p === 'card_online' ? 'accounts.cardOnline' : p === 'pay_at_truck' ? 'accounts.payAtTruck' : 'accounts.walkUp'),
    taxBasis: (b: TaxBasis) => t(`accountsCsv.taxBasis.${b}`),
    event: (id, d) => { const ev = (id ? eventsMap[id] : null) ?? (d ? eventsByDate[d] : null); return ev ? ([ev.venue_name, ev.town].filter(Boolean).join(', ') || t('csv.unknownEvent')) : t('csv.unknownEvent') },
    rateHeader: (kind: 'net' | 'tax', rateMilli: number | null) => t(kind === 'net' ? 'accountsCsv.header.netAtRate' : 'accountsCsv.header.taxAtRate', { rate: rateMilli === null ? t('accountsCsv.noRate') : `${formatRateMilli(rateMilli)}%` }),
  }
  const save = (text: string, name: string) => {
    const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }))
    const a = document.createElement('a'); a.href = url; a.download = name; a.click(); URL.revokeObjectURL(url)
  }
  const [dlBusy, setDlBusy] = useState<string | null>(null)
  const REASON: Record<string, string> = { no_days: 'noDays', too_long: 'tooLong', qb_too_many: 'qbTooMany', sage_rate: 'sageRate' }
  const importFile = async (format: 'xero' | 'quickbooks' | 'sage' | 'accountant') => {
    setDlBusy(format)
    try {
      const r = await api('get_accounting_file', { format, from: range.from, to: range.to })
      if (!r?.ok) { const k = REASON[String(r?.reason)]; showToast(k ? t(`accounting.err.${k as 'noDays'}`, { rate: String(r?.rate ?? '') }) : t('accounting.err.failed'), 'error'); return }
      save(String(r.csv), String(r.filename))
      const help = r.note && r.note !== 'sage' ? t(`accounting.help.${r.note as 'xero'}`) : format === 'sage' ? t('accounting.help.sage') : ''
      showToast([t('accounting.downloaded', { n: Number(r.days) }), help].filter(Boolean).join(' '), 'success')
    } catch { showToast(t('accounting.err.failed'), 'error') } finally { setDlBusy(null) }
  }
  const dailyFile = async () => {
    setDlBusy('daily')
    try { await daily.download(span.from, span.to) } catch (e) { showToast(e instanceof Error ? e.message : t('daily.failed'), 'error') } finally { setDlBusy(null) }
  }
  const ordersFile = () => { if (rows && rows.length) save(ordersCsv(rows, csvWords), `orders-${fileScope}.csv`) }
  const taxWord = page?.taxWord || accounts?.taxLabel || report?.charges?.taxLabel || 'VAT'

  // reports-one-2: in the iOS / Android apps a real PDF file (the web views ignore window.print()) — drawn on the phone with its own fonts
  // and handed to the share sheet, or opened in the phone's browser (lib/reports/summary-pdf-deliver.ts); in a browser, print as before.
  const printSummary = () => {
    const words: SummaryWords = {
      title: t('one.print.title'), dates: datesWords, market: market || null, truckName: truck.name ?? '', lang: locale, dir: /^(ar|he|fa|ur)\b/.test(locale) ? 'rtl' : 'ltr',
      tiles: [
        { label: t('one.tile.sales'), value: money(salesMinor) },
        { label: t('one.tile.profit'), value: tt && tt.dishesWithCost > 0 ? money(tt.profitMinor) : '—', sub: tt && tt.dishesWithCost > 0 && salesMinor > 0 ? t('one.profitPct', { pct: pct(tt.profitMinor / salesMinor) }) : null },
        { label: t('one.tile.orders'), value: String(orderCount) },
        { label: t('one.tile.average'), value: orderCount > 0 ? money(Math.round(salesMinor / orderCount)) : '—' },
      ],
      also: alsoWords,
      byDayTitle: t('one.byDay.title'), cols: { day: t('one.byDay.day'), market: t('one.byDay.market'), orders: t('one.byDay.orders'), sales: t('one.byDay.sales'), profit: t('one.byDay.profit') },
      days: days.map(d => ({ day: dayShort(d.day), markets: d.markets.join(', '), orders: String(d.orders), sales: money(d.salesMinor), profit: d.profitMinor == null ? '—' : money(d.profitMinor) })),
      total: { label: `${t('one.byDay.trading', { n: days.length })} · ${t('one.byDay.closed', { n: closed })}`, orders: String(orderCount), sales: money(salesMinor), profit: tt && tt.dishesWithCost > 0 ? money(tt.profitMinor) : '—' },
      soldTitle: t('sales.whatSold'), sold: items.slice(0, 10).map(i => ({ name: i.name, qty: String(i.qty), sales: formatMinor(Math.round(i.revenue * 10 ** digits), accFmt) })),
      paidTitle: t('one.paid.title'), paid: paidRows.map(p => ({ label: p.label, pct: p.pct, amount: p.amount, bold: p.key === 'cash' })),
      footer: t('one.print.footer', { date: formatYmdShortMonth(today, ts, { day: 'numeric', month: 'short', year: 'numeric' }) }),
    }
    if (isNativeApp()) {
      let bytes: Uint8Array
      try { bytes = salesSummaryPdf(words) } catch { showToast(t('accounting.err.failed'), 'error'); return }
      deliverPdf(bytes, `sales-summary-${fileScope}.pdf`, { api, title: `${words.title} · ${words.dates}`, onFailed: () => showToast(t('accounting.err.failed'), 'error') })
      return
    }
    const html = summaryHtml(words)
    const frame = document.createElement('iframe')
    frame.setAttribute('aria-hidden', 'true'); frame.setAttribute('data-sales-summary', ''); frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0'
    frame.srcdoc = html
    frame.onload = () => { try { frame.contentWindow?.focus(); frame.contentWindow?.print() } finally { setTimeout(() => frame.remove(), 60_000) } }
    document.body.appendChild(frame)
  }

  const alsoParts = [tipsMinor > 0 ? t('one.tips', { amount: money(tipsMinor) }) : null, tt && tt.refundedMinor > 0 ? t('one.refunded', { amount: money(tt.refundedMinor) }) : null].filter(Boolean) as string[]
  const alsoWords = alsoParts.length ? t('one.also', { list: alsoParts.join(' · ') }) : null
  const paidSum = paid ? paid.online + paid.card + paid.cash + paid.unmarked : 0
  const paidRows = paid ? (['online', 'card', 'cash', 'unmarked'] as const).map(k => ({ key: k, label: t(`one.paid.${k}`), amount: money(paid[k]), pct: paidSum > 0 ? pct(paid[k] / paidSum) : pct(0), share: paidSum > 0 ? paid[k] / paidSum : 0 })) : []

  // ── the Download menu ──
  const [menu, setMenu] = useState<null | 'top' | 'phone'>(null)
  useEffect(() => {
    if (!menu) return
    const close = (e: MouseEvent) => { if (!(e.target as Element | null)?.closest?.('[data-download-wrap]')) setMenu(null) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenu(null) }
    document.addEventListener('mousedown', close); window.addEventListener('keydown', esc)
    return () => { document.removeEventListener('mousedown', close); window.removeEventListener('keydown', esc) }
  }, [menu])
  const nothingToDownload = noSales || orders.length === 0
  type Item = { key: string; label: string; note?: string | null; run: () => void; off?: boolean }
  const accountantItems: Item[] = offer ? [
    { key: 'xero', label: t('one.dl.import', { program: 'Xero' }), run: () => { void importFile('xero') } },
    ...(offer.quickbooks ? [{ key: 'quickbooks', label: t('one.dl.import', { program: 'QuickBooks' }), run: () => { void importFile('quickbooks') } }] : []),
    ...(offer.sage ? [{ key: 'sage', label: t('one.dl.import', { program: 'Sage' }), run: () => { void importFile('sage') } }] : []),
    { key: 'accountant', label: t('one.dl.accountant'), run: () => { void importFile('accountant') } },
    { key: 'daily', label: t('one.dl.daily', { tax: taxWord }), run: () => { void dailyFile() },
      note: span.widened ? t(daily.kind === 'month' ? (span.periods > 1 ? 'one.dl.wholeMonths' : 'one.dl.wholeMonth') : 'one.dl.wholePeriod', { period: periodWords(span.from, span.to) }) : null },
  ] : []
  // ── "Your accountant uses" (reports-one-2: here, not in the panel) — saved at once, the files under it reorder straight away ──
  const [usesBusy, setUsesBusy] = useState(false)
  const usesChoices: AccountantUses[] = ['xero', 'quickbooks', ...(offer?.sage ? ['sage' as const] : []), ...(truck.country === 'GB' ? ['freeagent' as const] : []), 'other']
  const usesWord = (v: AccountantUses) => v === 'other' ? t('panel.usesOther') : v === 'freeagent' ? 'FreeAgent' : v === 'sage' ? 'Sage' : v === 'quickbooks' ? 'QuickBooks' : 'Xero'
  const saveUses = async (v: AccountantUses) => {
    const before = accountantUses
    setAccountantUses(v); setUsesBusy(true)
    try { await api('set_accountant_software', { software: v }); showToast(tS('accounting.saved'), 'success') }
    catch { setAccountantUses(before); showToast(tS('accounting.saveFailed'), 'error') } finally { setUsesBusy(false) }
  }
  const firstKey = accountantUses === 'freeagent' ? 'accountant' : accountantUses && accountantUses !== 'other' ? accountantUses : null
  const ordered = firstKey && accountantItems.some(i => i.key === firstKey) ? [accountantItems.find(i => i.key === firstKey)!, ...accountantItems.filter(i => i.key !== firstKey)] : accountantItems
  function periodWords(from: string, to: string) {
    const at = (ymd: string) => new Date(`${ymd}T12:00:00Z`)
    if (daily.kind === 'thirds') { const f = new Intl.DateTimeFormat(intlDateLocale(locale), { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) as Intl.DateTimeFormat & { formatRange?: (a: Date, b: Date) => string }; return f.formatRange ? f.formatRange(at(from), at(to)) : `${f.format(at(from))} – ${f.format(at(to))}` }
    const f = new Intl.DateTimeFormat(intlDateLocale(locale), { month: 'short', year: 'numeric', timeZone: 'UTC' }) as Intl.DateTimeFormat & { formatRange?: (a: Date, b: Date) => string }
    if (from.slice(0, 7) === to.slice(0, 7)) return f.format(at(from))
    return f.formatRange ? f.formatRange(at(from), at(to)) : `${f.format(at(from))} – ${f.format(at(to))}`
  }
  const menuRow = (i: Item, mine = false) => (
    <button key={i.key} type="button" role="menuitem" disabled={!!dlBusy || nothingToDownload || i.off} onClick={() => { setMenu(null); i.run() }} data-download-item={i.key}
      className="w-full text-left px-3 py-2 rounded-lg hover:bg-slate-50 disabled:opacity-50 disabled:hover:bg-transparent">
      <span className="text-sm font-medium text-slate-800">{i.label}</span>
      {mine && <span className="text-sm text-orange-600 font-semibold"> {t('one.dl.yours')}</span>}
      {i.note && <span className="block text-xs text-slate-500">{i.note}</span>}
      {market && i.key !== 'summary' && i.key !== 'orders' && <span className="block text-xs text-slate-500" data-download-all-markets="">{t('one.dl.allMarkets')}</span>}
    </button>
  )
  const downloadMenu = (where: 'top' | 'phone') => (
    <div className="relative" data-download-wrap="">
      <button type="button" onClick={() => setMenu(m => (m === where ? null : where))} disabled={nothingToDownload} aria-haspopup="menu" aria-expanded={menu === where} data-download-button={where}
        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-orange-600 text-white text-sm font-semibold hover:bg-orange-700 disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap">
        {t('one.download')} <span aria-hidden="true">▾</span>
      </button>
      {menu === where && (
        <div role="menu" className="absolute right-0 top-full mt-2 z-40 w-[min(20rem,calc(100vw-2rem))] bg-white border border-slate-200 rounded-xl shadow-xl p-1.5" data-download-menu="">
          <p className="px-3 pt-2 pb-1 text-[11px] font-bold uppercase tracking-wide text-slate-500">{t('one.dl.forYou')}</p>
          {menuRow({ key: 'summary', label: t('one.dl.summary'), run: printSummary })}
          {menuRow({ key: 'orders', label: t('one.dl.orders'), run: ordersFile, off: !rows || rows.length === 0 })}
          {ordered.length > 0 && <>
            <p className="px-3 pt-3 pb-1 text-[11px] font-bold uppercase tracking-wide text-slate-500 border-t border-slate-100 mt-1">{t('one.dl.forAccountant')}</p>
            <div className="px-3 py-2 flex items-center justify-between gap-2" data-download-uses={accountantUses ?? ''}>
              <label htmlFor={`hg-uses-${where}`} className="text-sm text-slate-700 min-w-0">{t('one.dl.uses')}</label>
              <select id={`hg-uses-${where}`} value={accountantUses ?? ''} disabled={usesBusy} onChange={e => { if (e.target.value) void saveUses(e.target.value as AccountantUses) }}
                className="shrink-0 max-w-[10rem] text-sm font-semibold text-slate-900 border border-slate-200 rounded-lg bg-white px-2 py-1 disabled:opacity-60" data-download-uses-select="">
                {!accountantUses && <option value="">{tS('accounting.choose')}</option>}
                {usesChoices.map(v => <option key={v} value={v}>{usesWord(v)}</option>)}
              </select>
            </div>
            {ordered.map((i, n) => menuRow(i, n === 0 && i.key === firstKey))}
          </>}
          {available && !planAllows && (
            <button type="button" onClick={() => { setMenu(null); onOpenBilling() }} className="w-full text-left px-3 py-2 rounded-lg hover:bg-slate-50 border-t border-slate-100 mt-1" data-download-upsell="">
              <span className="text-sm text-slate-600">{t('one.dl.upsell')}</span> <span className="text-xs font-bold text-orange-600">· {t('one.dl.pro')}</span>
            </button>
          )}
          <p className="px-3 pt-2 pb-1.5 text-xs text-slate-500 border-t border-slate-100 mt-1" data-download-footer="">{t('one.dl.footer')}</p>
        </div>
      )}
    </div>
  )
  const marketSelect = (
    <select aria-label={t('one.marketLabel')} value={market} onChange={e => setMarket(e.target.value)} className={selCls} data-reports-market="">
      <option value="">{t('one.allMarkets')}</option>
      {markets.map(m => <option key={m} value={m}>{m}</option>)}
    </select>
  )

  if (view === 'orders' && report) {
    return <>{renderOrders({ orders, report, from: range.from, to: range.to, onBack: () => setView('report') })}</>
  }

  // ── the corner of By day ──
  const corner = !available ? null
    : !planAllows ? null
    : conn && conn.status !== 'revoked'
      ? <p className="text-xs text-slate-600 whitespace-nowrap" data-byday-corner="connected">{t('one.corner.connected', { program })} <span className="text-slate-300">·</span> <button type="button" onClick={() => setPanel(true)} className="font-semibold text-orange-600 hover:text-orange-700" data-open-panel="">{t('one.corner.accounting')}</button></p>
      : hideConnect ? null
      : <p className="text-xs text-slate-600" data-byday-corner="connect">{t('one.corner.connectLine')} <span className="text-slate-300">·</span> <button type="button" onClick={() => setPanel(true)} className="font-semibold text-orange-600 hover:text-orange-700 whitespace-nowrap" data-open-panel="">{t('one.corner.connect')}</button></p>

  const tile = (key: string, label: string, value: string, extra?: React.ReactNode) => (
    <div className={`${CARD} min-w-0 px-3 py-3`} data-reports-total={key}>
      <p className="text-xs font-medium text-slate-500 truncate">{label}</p>
      <p className="text-xl font-black text-slate-900 tabular-nums truncate">{value}</p>
      {extra}
    </div>
  )
  const profitOk = !!tt && tt.dishesWithCost > 0

  return (
    <div className="flex flex-col gap-4" data-reports-one="">
      {/* ── 1 · TOP BAR ── */}
      <div className="space-y-2" data-reports-topbar="">
        <div className="flex items-center gap-2">
          <div className="flex-1 min-w-0 flex items-center gap-2 overflow-x-auto no-scrollbar -mx-1 px-1 py-0.5" role="group" aria-label={t('one.chips.label')} data-reports-chips="">
            {CHIP_KEYS.map(k => <button key={k} type="button" aria-pressed={chip === k} onClick={() => { setChoosing(false); pick(k) }} className={chipCls(chip === k)} data-chip={k}>{t(`one.chips.${k}`)}</button>)}
            {/* reports-one-2: exactly one chip — Choose dates selects itself (the dates stay as they are until typed) */}
            <button type="button" aria-pressed={chip === 'custom'} aria-expanded={choosing} onClick={() => { if (chip === 'custom') setChoosing(c => !c); else { setChoosing(true); pick('custom', range) } }} className={chipCls(chip === 'custom')} data-chip="custom">{t('one.chips.choose')}</button>
          </div>
          <div className="hidden md:flex items-center gap-2 shrink-0">
            <VanFilter vans={vans} value={vanFilter} onChange={setVanFilter} showUnassigned={Object.values(eventsMap).some(e => !e.van_id)} />
            {marketSelect}
            {downloadMenu('top')}
          </div>
        </div>
        {choosing && (
          <div className="flex flex-wrap items-center gap-2" data-reports-custom="">
            {t.rich('filter.range', {
              from: () => <input key="from" type="date" value={range.from} max={today} onChange={e => { const v = e.target.value; if (v && v <= range.to) pickTyped({ from: v, to: range.to }) }} className="border border-slate-200 rounded-xl px-3 py-2 text-sm bg-white" data-custom-from="" />,
              sep: chunks => <span key="sep" className="text-sm text-slate-400">{chunks}</span>,
              until: () => <input key="until" type="date" value={range.to} max={today} onChange={e => { const v = e.target.value > today ? today : e.target.value; if (v && v >= range.from) pickTyped({ from: range.from, to: v }) }} className="border border-slate-200 rounded-xl px-3 py-2 text-sm bg-white" data-custom-to="" />,
            })}
          </div>
        )}
        {/* On a phone the dates get their own line, with the market and Download under them, so the words never squeeze into a column */}
        <div className="flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
          <p className="text-sm text-slate-600 min-w-0" data-reports-dates="">{datesWords}{loading && <span className="text-slate-400"> · {t('filter.loading')}</span>}</p>
          <div className="flex md:hidden items-center justify-between gap-2">
            {marketSelect}
            {downloadMenu('phone')}
          </div>
        </div>
        {vans.length > 1 && <div className="md:hidden"><VanFilter vans={vans} value={vanFilter} onChange={setVanFilter} showUnassigned={Object.values(eventsMap).some(e => !e.van_id)} /></div>}
      </div>

      {/* ── 2 · BANNER ── */}
      {revoked && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 flex flex-wrap items-center justify-between gap-2" role="alert" data-reports-banner="revoked">
          <p className="text-sm font-semibold text-red-800">{t('one.banner.revoked', { program })}</p>
          <button type="button" onClick={reconnect} className="text-sm font-semibold text-red-800 underline underline-offset-2" data-banner-reconnect="">{t('one.banner.reconnect')}</button>
        </div>
      )}
      {!revoked && failedDay && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 flex flex-wrap items-center justify-between gap-2" role="status" data-reports-banner="failed">
          <p className="text-sm font-semibold text-amber-900">{t('one.banner.failed', { day: dayShort(failedDay.day), program })}</p>
          <div className="flex items-center gap-3">
            {failedDay.status === 'failed' && <button type="button" onClick={() => { void sendNow() }} disabled={sendBusy} className="text-sm font-semibold text-amber-900 underline underline-offset-2 disabled:opacity-50" data-banner-retry="">{t('one.banner.tryAgain')}</button>}
            <button type="button" onClick={() => setPanel(true)} className="text-sm font-semibold text-amber-900 underline underline-offset-2" data-banner-why="">{t('one.banner.seeWhy')}</button>
          </div>
        </div>
      )}

      {report === undefined && <p className="text-sm text-slate-400 text-center py-10">{t('filter.loading')}</p>}

      {/* ── 7 · NO SALES (once) ── */}
      {noSales && (
        <div className={`${CARD} px-4 py-8 text-center space-y-2`} data-reports-no-sales="">
          <p className="text-base font-bold text-slate-900" data-no-sales-title="">{chip === 'today' ? t('one.none.today') : chip === 'yesterday' ? t('one.none.yesterday') : t('one.none.title', noSalesWords(range))}</p>
          {lastSale && <p className="text-sm text-slate-600" data-no-sales-last="">{t('one.none.last', { date: dayShort(lastSale) })}</p>}
          {lastSale && (() => { const w = weekOf(lastSale, firstDay); return (
            <button type="button" onClick={() => { setChoosing(false); const k = chipOf(w, today, firstDay); pick(k, w) }} className="mt-1 inline-flex px-4 py-2 rounded-xl border border-slate-300 text-sm font-semibold text-slate-800 hover:bg-slate-50" data-no-sales-show="">
              {t('one.none.show', { date: formatYmdShortMonth(w.from, ts, { day: 'numeric', month: 'short' }) })}</button>) })()}
        </div>
      )}

      {report !== undefined && !noSales && orders.length > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4" data-reports-body="">
          {/* ── 3 · FOUR TILES ── */}
          <div className="md:col-span-2 order-1 space-y-2" data-reports-totals="">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
              {tile('sales', t('one.tile.sales'), money(salesMinor), changeLine(simple.salesMinor, prev?.salesMinor))}
              {tile('profit', t('one.tile.profit'), profitOk ? money(tt!.profitMinor) : '—', profitOk
                ? <>
                    {salesMinor > 0 && <p className="text-xs font-semibold text-slate-700" data-profit-pct="">{t('one.profitPct', { pct: pct(tt!.profitMinor / salesMinor) })}</p>}
                    <p className="text-[11px] text-slate-500 leading-snug mt-0.5" data-profit-help="">{t('one.profitHelp')}</p>
                    {tt!.dishesWithCost < tt!.dishes && <p className="text-[11px] text-amber-700 leading-snug mt-0.5" data-profit-partial="">{t('one.profitPartial')}</p>}
                  </>
                : tt && <button type="button" onClick={onOpenMenu} className="text-xs font-semibold text-orange-600 hover:text-orange-700 text-left" data-profit-add="">{t('one.profitAdd')}</button>)}
              {tile('orders', t('one.tile.orders'), String(orderCount), changeLine(simple.orders, prev?.orders))}
              {tile('average', t('one.tile.average'), orderCount > 0 ? money(Math.round(salesMinor / orderCount)) : '—')}
            </div>
            {alsoWords && <p className="text-xs text-slate-500 px-1" data-reports-also="">{alsoWords}</p>}
          </div>

          {/* ── 5b · HOW CUSTOMERS PAID (second on a phone) ── */}
          {paid && (
            <section className={`${CARD} p-4 order-2 md:order-4`} data-reports-paid="">
              <p className="text-sm font-semibold text-slate-900 mb-3">{t('one.paid.title')}</p>
              <div className="space-y-2.5">
                {paidRows.map(p => (
                  <div key={p.key} data-paid={p.key}>
                    <div className={`flex items-baseline justify-between gap-3 text-sm ${p.key === 'cash' ? 'font-bold text-slate-900' : 'text-slate-700'}`}>
                      <span className="min-w-0">{p.label}</span>
                      <span className="tabular-nums whitespace-nowrap"><span className="text-slate-500 font-normal mr-2">{p.pct}</span>{p.amount}</span>
                    </div>
                    <div className="h-1.5 rounded-full bg-slate-100 mt-1"><div className={`h-1.5 rounded-full ${p.key === 'cash' ? 'bg-slate-800' : 'bg-slate-400'}`} style={{ width: `${Math.round(p.share * 100)}%` }} /></div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* ── 4 · BY DAY ── */}
          <section ref={el => { byDayRef.current = el }} className={`${CARD} p-4 order-3 md:order-2 md:col-span-2 scroll-mt-24`} data-reports-byday="" data-status-column={showStatus ? '1' : '0'}>
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 mb-3">
              <p className="text-sm font-semibold text-slate-900">{t('one.byDay.title')}</p>
              {corner}
            </div>
            {/* laptop: a table */}
            <table className="hidden md:table w-full text-sm" data-byday-table="">
              <thead><tr className="text-left text-xs text-slate-400 border-b border-slate-100">
                <th className="font-medium pb-1.5">{t('one.byDay.day')}</th>
                <th className="font-medium pb-1.5">{t('one.byDay.market')}</th>
                <th className="font-medium pb-1.5 text-right">{t('one.byDay.orders')}</th>
                <th className="font-medium pb-1.5 text-right">{t('one.byDay.sales')}</th>
                <th className="font-medium pb-1.5 text-right">{t('one.byDay.profit')}</th>
                {showStatus && <th className="font-medium pb-1.5 pl-4">{program}</th>}
              </tr></thead>
              <tbody>
                {days.map(d => { const b = badgeOf(d.day); return (
                  <tr key={d.day} onClick={() => setOpenDay(d)} className="border-b border-slate-50 last:border-0 cursor-pointer hover:bg-slate-50" data-byday-row={d.day} data-badge={b ?? ''}>
                    <td className="py-2 text-slate-800 whitespace-nowrap font-medium">{dayShort(d.day)}</td>
                    <td className="py-2 text-slate-600 pr-3 break-words">{d.markets.join(', ') || '—'}</td>
                    <td className="py-2 text-right tabular-nums text-slate-700">{d.orders}</td>
                    <td className="py-2 text-right tabular-nums font-semibold text-slate-900">{money(d.salesMinor)}</td>
                    <td className="py-2 text-right tabular-nums text-slate-700">{d.profitMinor == null ? '—' : money(d.profitMinor)}</td>
                    {showStatus && <td className={`py-2 pl-4 whitespace-nowrap ${badgeTone(b)}`} data-byday-status="">{badgeWords(b)}</td>}
                  </tr>) })}
                <tr className="border-t border-slate-200" data-byday-total="">
                  <td colSpan={2} className="pt-2 text-xs text-slate-500">{t('one.byDay.trading', { n: days.length })} · {t('one.byDay.closed', { n: closed })}</td>
                  <td className="pt-2 text-right tabular-nums font-semibold text-slate-900">{orderCount}</td>
                  <td className="pt-2 text-right tabular-nums font-black text-slate-900">{money(salesMinor)}</td>
                  <td className="pt-2 text-right tabular-nums font-semibold text-slate-900">{profitOk ? money(tt!.profitMinor) : '—'}</td>
                  {showStatus && <td />}
                </tr>
              </tbody>
            </table>
            {/* phone: a list */}
            <ul className="md:hidden divide-y divide-slate-100" data-byday-list="">
              {days.map(d => { const b = badgeOf(d.day); return (
                <li key={d.day}>
                  <button type="button" onClick={() => setOpenDay(d)} className="w-full text-left py-2.5" data-byday-item={d.day} data-badge={b ?? ''}>
                    <span className="flex items-baseline justify-between gap-3"><span className="text-sm font-semibold text-slate-900">{dayShort(d.day)}</span><span className="text-sm font-bold tabular-nums text-slate-900">{money(d.salesMinor)}</span></span>
                    <span className="flex items-baseline justify-between gap-3 mt-0.5"><span className="text-xs text-slate-500">{t('one.byDay.ordersN', { n: d.orders })} · {t('one.byDay.marketsN', { n: Math.max(1, d.markets.length) })}</span>{showStatus && <span className={`text-xs whitespace-nowrap ${badgeTone(b)}`}>{badgeWords(b)}</span>}</span>
                  </button>
                </li>) })}
            </ul>
            <p className="md:hidden text-xs text-slate-500 pt-2 border-t border-slate-100" data-byday-foot="">{t('one.byDay.closed', { n: closed })} · {t('one.byDay.tapHint')}</p>
          </section>

          {/* ── 5a · WHAT SOLD ── */}
          {hasAdvanced && (
            <section className={`${CARD} p-4 order-4 md:order-3`} data-reports-what-sold="">
              <p className="text-sm font-semibold text-slate-900 mb-3">{t('sales.whatSold')}</p>
              <ul className="space-y-2" data-reports-items={showAllItems ? 'all' : 'top'}>
                {(showAllItems ? items : items.slice(0, 6)).map((i, n) => (
                  <li key={i.name} className={!showAllItems && n >= 4 ? 'hidden md:block' : ''} data-sold={i.name}>
                    <div className="flex items-baseline justify-between gap-3 text-sm">
                      <span className="text-slate-700 truncate min-w-0">{i.name}</span>
                      <span className="tabular-nums whitespace-nowrap"><span className="text-slate-500 mr-2">{i.qty}</span><span className="font-semibold text-slate-900">{formatMinor(Math.round(i.revenue * 10 ** digits), accFmt)}</span></span>
                    </div>
                    <div className="h-1.5 rounded-full bg-slate-100 mt-1"><div className="h-1.5 rounded-full bg-orange-400" style={{ width: `${Math.round((i.qty / Math.max(1, items[0]?.qty ?? 1)) * 100)}%` }} /></div>
                  </li>
                ))}
              </ul>
              {!showAllItems && items.length > 4 && (
                <button type="button" onClick={() => setAllItemsFor(viewKey)} className={`mt-3 text-sm font-semibold text-orange-600 hover:text-orange-700 ${items.length <= 6 ? 'md:hidden' : ''}`} data-reports-all-items="">{t('one.sold.all', { n: items.length })}</button>
              )}
            </section>
          )}

          {/* ── 6 · SEE ALL ORDERS, and Accounting on a phone ── */}
          <div className="order-5 md:col-span-2 flex flex-wrap items-center justify-between gap-3 px-1">
            <button type="button" onClick={() => setView('orders')} className="text-sm font-semibold text-orange-600 hover:text-orange-700" data-reports-see-orders="">{t('one.seeAll', { n: live.length })}</button>
            {available && planAllows && <button type="button" onClick={() => setPanel(true)} className="md:hidden text-sm font-semibold text-slate-700" data-reports-accounting-link="">{connected ? t('one.accountingLinkOn') : t('one.corner.accounting')}</button>}
          </div>
        </div>
      )}

      {/* ── a day's details ── */}
      {openDay && (() => {
        const h = histByDay.get(openDay.day), b = badgeOf(openDay.day)
        const dayOrders = orders.filter(o => o.event_date === openDay.day)
        const dp = openDay.paid, dsum = dp.online + dp.card + dp.cash + dp.unmarked
        return (
          <div className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center p-0 sm:p-4" role="dialog" aria-modal="true" aria-label={dayShort(openDay.day)} onClick={() => setOpenDay(null)} data-byday-details="">
            <div className="bg-white w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl max-h-[88dvh] flex flex-col" onClick={e => e.stopPropagation()}>
              <div className="px-4 pt-4 pb-2 border-b border-slate-100 flex items-baseline justify-between gap-3">
                <p className="text-base font-bold text-slate-900">{dayShort(openDay.day)}</p>
                <p className="text-base font-black tabular-nums text-slate-900">{money(openDay.salesMinor)}</p>
              </div>
              <div className="overflow-y-auto px-4 py-3 space-y-4 text-sm">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500 mb-1">{t('one.day.markets')}</p>
                  {openDay.byMarket.map(m => <div key={m.market} className="flex justify-between gap-3 py-1"><span className="text-slate-700 min-w-0">{m.market || t('one.noMarket')}</span><span className="tabular-nums text-slate-600 whitespace-nowrap">{t('one.byDay.ordersN', { n: m.orders })} · <span className="font-semibold text-slate-900">{money(m.salesMinor)}</span></span></div>)}
                </div>
                {rows && dsum > 0 && (
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500 mb-1">{t('one.paid.title')}</p>
                    {(['online', 'card', 'cash', 'unmarked'] as const).filter(k => dp[k] > 0).map(k => <div key={k} className={`flex justify-between gap-3 py-1 ${k === 'cash' ? 'font-bold text-slate-900' : 'text-slate-700'}`}><span>{t(`one.paid.${k}`)}</span><span className="tabular-nums">{money(dp[k])}</span></div>)}
                  </div>
                )}
                {showStatus && (
                  <div data-byday-details-sent="">
                    <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500 mb-1">{t('one.day.sent', { program })}</p>
                    <p className={badgeTone(b)}>{badgeWords(b) || '—'}</p>
                    {h?.status === 'waiting' && <p className="text-xs text-amber-700">{t('accountingTab.status.waiting', { event: h.waitingEvent || dayShort(openDay.day) })}</p>}
                    {h?.status === 'failed' && <p className="text-xs text-amber-700">{t('accountingTab.status.failed')}</p>}
                    {h?.status === 'paused' && <p className="text-xs text-amber-700">{t('accountingTab.status.paused')}</p>}
                    {(h?.references ?? []).map(r => <p key={r} className="text-xs font-mono text-slate-500">{r}</p>)}
                  </div>
                )}
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500 mb-1">{t('one.day.orders')}</p>
                  <ul className="divide-y divide-slate-50">
                    {dayOrders.map(o => (
                      <li key={o.order_key} className={`flex items-baseline justify-between gap-3 py-1.5 ${isCancelled(o) ? 'opacity-50' : ''}`}>
                        <span className="min-w-0 truncate"><span className="font-mono text-slate-400 mr-2">#{o.id}</span>{o.created_at ? formatTime(clockOfInstantInTz(new Date(o.created_at), ts.timeZone), ts) : ''}{market ? '' : (mkt(o.event_id, o.event_date) ? ` · ${mkt(o.event_id, o.event_date)}` : '')}</span>
                        <span className="tabular-nums font-semibold text-slate-900">{money(minorOf(o))}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
              <div className="px-4 py-3 border-t border-slate-100 flex justify-end">
                <button type="button" onClick={() => setOpenDay(null)} className="text-sm font-semibold text-slate-700 rounded-lg px-4 py-2 hover:bg-slate-100" data-byday-details-close="">{t('panel.close')}</button>
              </div>
            </div>
          </div>
        )
      })()}

      {/* ── 9 · THE ACCOUNTING PANEL ── */}
      {panel && page && (
        <AccountingPanel api={api} page={page} reload={async () => { await Promise.all([loadPage(), loadHist()]) }} onClose={() => setPanel(false)} showToast={showToast} connectHref={connectHref}
          onWhatsSent={() => { setPanel(false); setTimeout(() => byDayRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50) }}
          timeZone={ts.timeZone} locale={intlDateLocale(locale)} trouble={failedDay ? { failedDay: dayShort(failedDay.day) } : null} />
      )}
    </div>
  )

  /** "No sales from 21 to 27 Dec": the start without what it shares with the end (same month → the day only; same year → day and month). */
  function noSalesWords(r: Range) {
    const sameYear = r.from.slice(0, 4) === r.to.slice(0, 4), sameMonth = r.from.slice(0, 7) === r.to.slice(0, 7)
    const to = formatYmdShortMonth(r.to, ts, sameYear && r.to.slice(0, 4) === today.slice(0, 4) ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' })
    const from = sameMonth ? String(Number(r.from.slice(8, 10))) : formatYmdShortMonth(r.from, ts, sameYear ? { day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short', year: 'numeric' })
    return { from, to }
  }
}
