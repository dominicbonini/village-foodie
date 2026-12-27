'use client'
// components/manage/reports/ReportsSent.tsx (was ReportsAccounting.tsx) — reports-layout-1 (26 December 2026, docs/reports-layout-1-report.md); reports-sales-1
// (27 December 2026, docs/reports-sales-1-report.md): Reports › Sales' "SENT TO {PROGRAM}" SECTION (the Accounting sub-tab is gone — merged
// into Sales). It follows the page's one filter (`from`/`to`; with the Event filter, that event's trading day), at most the latest 93 days of it.
//   • connected (active or paused): "Sent to {program} · {organisation} · drafts on", Send now (not while paused), Settings ›, and the daily
//     summaries for the dates — get_accounting_history (lib/accounting/history.ts; read-only, nothing is closed by looking): day, markets,
//     total (with "+ refund −£x" for a credit note that day), status and reference. Statuses: Sent, Sent as draft, Sending soon, Couldn't
//     send — retrying, Paused — pick an account again, Waiting — close {event} to finish this day, Nothing to send, Not trading. "Details":
//     that day's audit report (the daily summary's row, accounting-1) and its download.
//   • not connected on Pro / Unlimited: one line, "Connect Xero or QuickBooks to send your sales automatically. Settings ›".
//   • Pay as you go, or connections switched off (no program's app keys): nothing.
// On the dev server the fixture connection stands in while no keys are set (lib/accounting/preview.ts; cookie hg-accounting-preview).
import { useCallback, useEffect, useRef, useState } from 'react'
import { useT } from '@/lib/i18n/use-t'
import '@/lib/i18n/catalog/manageReports'
import '@/lib/i18n/catalog/manageSettings'
import { formatMinor, type MoneyFormat } from '@/lib/money-format'
import type { DaySummary, Line } from '@/lib/accounting/model'
import type { AccountantColumn } from '@/lib/accounting/files'

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the manage page's api() answers any action's shape
type Api = (action: string, extra?: Record<string, unknown>) => Promise<any>
type Status = 'sent' | 'draft' | 'failed' | 'paused' | 'nothing' | 'not_trading' | 'waiting' | 'sending' | null
type Day = {
  day: string; label: string; markets: string[]; totalMinor: number | null; total: string | null
  adjustment: { credit: boolean; totalMinor: number } | null; adjustmentText: string | null
  status: Status; waitingEvent: string | null; references: string[]; closed: boolean; summary: DaySummary | null
}
type History = {
  ok: true; available: boolean; planAllows: boolean
  connection: null | { provider: string; program: string; orgName: string | null; status: 'active' | 'paused' | 'revoked'; drafts: boolean }
  from: string; to: string; currency: string; days: Day[]
}
const CARD = 'bg-white border border-slate-200 rounded-xl p-4'
const btn = 'inline-flex items-center justify-center text-sm font-semibold px-4 py-2 rounded-xl border disabled:opacity-50'
const STATUS_TONE: Record<Exclude<Status, null>, string> = {
  sent: 'text-emerald-700', draft: 'text-emerald-700', failed: 'text-amber-700', paused: 'text-red-700', nothing: 'text-slate-500', not_trading: 'text-slate-400', waiting: 'text-amber-700', sending: 'text-slate-600',
}
const STATUS_KEY = {
  sent: 'accountingTab.status.sent', draft: 'accountingTab.status.draft', failed: 'accountingTab.status.failed', paused: 'accountingTab.status.paused',
  nothing: 'accountingTab.status.nothing', not_trading: 'accountingTab.status.notTrading', waiting: 'accountingTab.status.waiting',
  sending: 'accountingTab.status.sending',
} as const
const REASON_KEY: Record<string, string> = { no_days: 'noDays', too_long: 'tooLong', qb_too_many: 'qbTooMany', sage_rate: 'sageRate' }
/** get_accounting_history's longest range (lib/accounting/history.ts HISTORY_MAX_DAYS). */
export const SENT_MAX_DAYS = 93
const addDays = (ymd: string, n: number) => { const d = new Date(`${ymd}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10) }
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000) + 1

export function ReportsSent({ api, fmt, from, to, showToast, onOpenSettings, focus = 0 }: {
  api: Api
  /** The truck's money format (the amounts in Details). */
  fmt: MoneyFormat
  /** The page's applied dates (YYYY-MM-DD). */
  from: string
  to: string
  showToast: (msg: string, kind?: 'success' | 'error') => void
  /** Opens Settings › Accounting. */
  onOpenSettings: () => void
  /** Bumped by Settings › Accounting's "See what's been sent ›": scroll this section into view once it has drawn. */
  focus?: number
}) {
  const t = useT('manageReports')
  const tS = useT('manageSettings')
  const [hist, setHist] = useState<History | null>(null)
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [open, setOpen] = useState<Day | null>(null)
  const ref = useRef<HTMLElement | null>(null)
  // at most the latest 93 days of the page's dates (the history's own limit)
  const clamped = from && to && daysBetween(from, to) > SENT_MAX_DAYS
  const f = clamped ? addDays(to, -(SENT_MAX_DAYS - 1)) : from

  const load = useCallback(async () => {
    if (!f || !to || f > to) return
    try {
      const r = await api('get_accounting_history', { from: f, to })
      if (r?.ok) { setHist(r as History); setFailed(false) } else setFailed(true)
    } catch { setFailed(true) }
  }, [api, f, to])
  useEffect(() => { const id = setTimeout(() => { void load() }, 0); return () => clearTimeout(id) }, [load])
  useEffect(() => {
    if (!focus || !hist) return
    const id = setTimeout(() => ref.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50)
    return () => clearTimeout(id)
  }, [focus, hist])

  const sendNow = async () => {
    setBusy(true)
    try {
      const r = await api('accounting_send_now')
      const res = (r?.result ?? {}) as { sent?: string[]; drafted?: string[] }
      const n = (res.sent?.length ?? 0) + (res.drafted?.length ?? 0)
      showToast(n ? tS('accounting.sendNowDone', { n }) : tS('accounting.sendNowNothing'), 'success')
      await load()
    } catch { showToast(tS('accounting.saveFailed'), 'error') } finally { setBusy(false) }
  }

  // Pay as you go, or connections switched off: nothing at all.
  if (failed && !hist) return null
  if (!hist || !hist.available || !hist.planAllows) return null
  const c = hist.connection
  if (!c || c.status === 'revoked') {
    return (
      <p ref={el => { ref.current = el }} className="text-sm text-slate-600 px-1" data-reports-sent="not-connected">
        {t('accountingTab.notConnected')}{' '}
        <button type="button" onClick={onOpenSettings} className="font-semibold text-orange-600 hover:text-orange-700 whitespace-nowrap" data-accounting-tab-settings="">{t('accountingTab.settings')}</button>
      </p>
    )
  }

  const statusText = (d: Day) => d.status === 'waiting' ? t('accountingTab.status.waiting', { event: d.waitingEvent || d.label }) : d.status ? t(STATUS_KEY[d.status]) : ''
  const totalCell = (d: Day) => d.status === 'not_trading' || d.total == null ? null : (
    <span className="tabular-nums">
      <span className="font-semibold text-slate-900">{d.total}</span>
      {d.adjustment && d.adjustmentText && <span className="block text-xs text-slate-500" data-accounting-tab-adjustment="">{d.adjustment.credit ? t('accountingTab.refund', { amount: d.adjustmentText }) : `+ ${d.adjustmentText}`}</span>}
    </span>
  )
  const detailsBtn = (d: Day) => d.summary && d.status !== 'not_trading'
    ? <button type="button" onClick={() => setOpen(d)} className="text-sm font-semibold text-orange-600 hover:text-orange-700 whitespace-nowrap" data-accounting-tab-details={d.day}>{t('accountingTab.details')}</button>
    : null

  return (
    <section ref={el => { ref.current = el }} className={`${CARD} space-y-3 scroll-mt-24`} data-reports-sent="connected" data-accounting-tab="">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <p className="text-sm font-semibold text-slate-900 min-w-0 break-words" data-accounting-tab-sending="">
          {t('sales.sentTo', { program: c.program })}
          {c.orgName && <span className="font-normal text-slate-600"> · {c.orgName}</span>}
          {c.drafts && <span className="font-normal text-slate-500" data-accounting-tab-drafts=""> · {t('sales.draftsOn')}</span>}
        </p>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => { void sendNow() }} disabled={busy || c.status === 'paused'} className={`${btn} bg-slate-900 border-slate-900 text-white`} data-accounting-tab-send="">{tS('accounting.sendNow')}</button>
          <button type="button" onClick={onOpenSettings} className={`${btn} bg-white border-slate-300 text-slate-800`} data-accounting-tab-settings="">{t('accountingTab.settings')}</button>
        </div>
      </div>
      {clamped && <p className="text-xs text-slate-500" data-reports-sent-clamped="">{t('sales.clamped', { n: SENT_MAX_DAYS })}</p>}
      <div data-accounting-tab-days="">
        {/* laptop: a table */}
        <table className="hidden sm:table w-full text-sm">
          <thead><tr className="text-left text-xs text-slate-400 border-b border-slate-100">
            <th className="font-medium pb-1.5 w-28">{t('accountingTab.colDay')}</th>
            <th className="font-medium pb-1.5">{t('accountingTab.colMarkets')}</th>
            <th className="font-medium pb-1.5 text-right w-28">{t('accountingTab.colTotal')}</th>
            <th className="font-medium pb-1.5 pl-4">{t('accountingTab.colStatus')}</th>
            <th className="font-medium pb-1.5 hidden lg:table-cell">{t('accountingTab.colReference')}</th>
            <th className="pb-1.5 w-16"><span className="sr-only">{t('accountingTab.details')}</span></th>
          </tr></thead>
          <tbody>
            {hist.days.map(d => (
              <tr key={d.day} className="border-b border-slate-50 last:border-0 align-top" data-accounting-tab-day={d.day} data-status={d.status ?? ''}>
                <td className="py-2 text-slate-800 whitespace-nowrap">{d.label}</td>
                <td className="py-2 text-slate-600 break-words pr-3">{d.markets.join(', ')}</td>
                <td className="py-2 text-right">{totalCell(d)}</td>
                <td className={`py-2 pl-4 ${d.status ? STATUS_TONE[d.status] : ''}`} data-accounting-tab-status-text="">{statusText(d)}</td>
                <td className="py-2 text-xs text-slate-500 font-mono hidden lg:table-cell">{d.references.map(r => <span key={r} className="block whitespace-nowrap">{r}</span>)}</td>
                <td className="py-2 text-right">{detailsBtn(d)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {/* phone: one block per day */}
        <ul className="sm:hidden divide-y divide-slate-100">
          {hist.days.map(d => (
            <li key={d.day} className="py-2.5" data-accounting-tab-day-m={d.day}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-800">{d.label}</p>
                  {d.markets.length > 0 && <p className="text-xs text-slate-500 break-words">{d.markets.join(', ')}</p>}
                </div>
                <div className="text-right text-sm shrink-0">{totalCell(d)}</div>
              </div>
              <div className="flex items-start justify-between gap-3 mt-1">
                <div className="min-w-0">
                  <p className={`text-sm ${d.status ? STATUS_TONE[d.status] : ''}`}>{statusText(d)}</p>
                  {d.references.length > 0 && <p className="text-[11px] text-slate-400 font-mono break-all">{d.references.join(' · ')}</p>}
                </div>
                {detailsBtn(d)}
              </div>
            </li>
          ))}
        </ul>
      </div>
      {open && open.summary && <DayDetails api={api} day={open} summary={open.summary} fmt={fmt} onClose={() => setOpen(null)} />}
    </section>
  )
}

const partSum = (lines: readonly Line[], part: string) => lines.filter(l => l.part === part).reduce((s, l) => s + l.grossMinor, 0)

/** "Details": that day's audit report — the "For your accountant" file's row for it, on screen — and the file itself (that one day). */
function DayDetails({ api, day, summary, fmt, onClose }: { api: Api; day: Day; summary: DaySummary; fmt: MoneyFormat; onClose: () => void }) {
  const t = useT('manageReports')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState<string | null>(null)
  const m = (n: number) => formatMinor(n, { ...fmt, currency: summary.currency })
  const s = summary.sales, a = summary.adjustment, au = summary.audit
  const sign = a?.credit ? -1 : 1
  const col = (k: AccountantColumn) => t(`accounting.col.${k}`)
  const rows: [string, string][] = [
    [col('reference'), s.totalMinor !== 0 ? s.reference : '—'],
    [col('orders'), String(au.orders)], [col('onlineOrders'), String(au.online.orders)], [col('walkupOrders'), String(au.walkup.orders)],
    [col('grossSales'), m(s.totalMinor)], [col('netSales'), m(s.lines.reduce((x, l) => x + l.netMinor, 0))], [col('tax'), m(s.lines.reduce((x, l) => x + l.taxMinor, 0))],
    [col('delivery'), m(partSum(s.lines, 'delivery'))], [col('tips'), m(partSum(s.lines, 'tips'))], [col('service'), m(partSum(s.lines, 'service'))],
    [col('freeDishes'), String(au.freeDishes)], [col('freeDishValue'), m(au.freeDishValueMinor)], [col('moneyOff'), m(au.moneyOffMinor)], [col('promo'), m(au.promoMinor)],
    [col('paidOnline'), m(s.payments.online)], [col('paidCash'), m(s.payments.cash)], [col('paidCard'), m(s.payments.card)], [col('notMarked'), m(s.payments.unmarked)],
    ...(au.estimatedTax ? [[col('estimatedTax'), t('accounting.yes')] as [string, string]] : []),
    [col('events'), au.events.map(e => `${e.name || t('accounting.noEvent')} (${e.orders} · ${m(e.grossMinor)})`).join('; ') || '—'],
    ...(a ? [[col('adjReference'), a.reference], [col('adjType'), a.credit ? t('accounting.creditNote') : t('accounting.extraInvoice')], [col('adjTotal'), m(sign * a.totalMinor)]] as [string, string][] : []),
    [col('refundsToday'), m(au.refundsMinor)],
  ]
  const download = async () => {
    setBusy(true); setNote(null)
    try {
      const r = await api('get_accounting_file', { format: 'accountant', from: day.day, to: day.day })
      if (!r?.ok) { const k = REASON_KEY[String(r?.reason)]; setNote(k ? t(`accounting.err.${k as 'noDays'}`, { rate: String(r?.rate ?? '') }) : t('accounting.err.failed')); return }
      const url = URL.createObjectURL(new Blob([r.csv], { type: 'text/csv;charset=utf-8' }))
      const el = document.createElement('a'); el.href = url; el.download = String(r.filename); el.click(); URL.revokeObjectURL(url)
    } catch { setNote(t('accounting.err.failed')) } finally { setBusy(false) }
  }
  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center p-0 sm:p-4" role="dialog" aria-modal="true" aria-label={day.label} onClick={onClose} data-accounting-tab-details-dialog="">
      <div className="bg-white w-full sm:max-w-lg rounded-t-2xl sm:rounded-2xl max-h-[85dvh] flex flex-col" onClick={e => e.stopPropagation()}>
        <div className="px-4 pt-4 pb-2 border-b border-slate-100">
          <p className="text-xs font-bold uppercase tracking-wide text-slate-500">{t('accountingTab.summariesTitle')}</p>
          <p className="text-base font-bold text-slate-900">{day.label}</p>
        </div>
        <dl className="overflow-y-auto px-4 py-2 text-sm">
          {rows.map(([k, v]) => (
            <div key={k} className="flex items-baseline justify-between gap-4 py-1.5 border-b border-slate-50 last:border-0">
              <dt className="text-slate-500">{k}</dt><dd className="text-slate-900 text-right tabular-nums break-words min-w-0">{v}</dd>
            </div>
          ))}
        </dl>
        {note && <p className="mx-4 mb-2 text-xs rounded-lg px-2.5 py-1.5 border bg-amber-50 border-amber-200 text-amber-800" data-accounting-tab-details-note="">{note}</p>}
        <div className="px-4 py-3 border-t border-slate-100 flex gap-2 justify-end">
          <button type="button" onClick={onClose} className="text-sm font-semibold text-slate-600 rounded-lg px-3 py-2 hover:bg-slate-100">{t('forecasts.close')}</button>
          <button type="button" onClick={() => { void download() }} disabled={busy} className="text-sm font-semibold bg-slate-900 text-white rounded-lg px-4 py-2 disabled:opacity-50" data-accounting-tab-details-download="">{t('accountingTab.download')}</button>
        </div>
      </div>
    </div>
  )
}
