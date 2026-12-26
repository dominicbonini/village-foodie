'use client'
// components/manage/reports/ReportsAccounting.tsx — reports-layout-1 (26 December 2026, docs/reports-layout-1-report.md). MANAGE › REPORTS ›
// ACCOUNTING: what's been sent, and the import files.
//   • THE STATUS CARD (only while a Xero / QuickBooks app is set up — no card when connections are switched off):
//       connected — "✓ Sending to {program} · {organisation}", "As drafts" when drafts are on, "Each morning, yesterday's sales go over as one
//                   daily summary.", Send now, Settings ›;
//       not connected (Pro / Unlimited) — "Connect Xero or QuickBooks to send your sales automatically." and Settings ›;
//       Pay as you go — "Available on Pro and Unlimited".
//   • DAILY SUMMARIES — get_accounting_history (lib/accounting/history.ts; read-only, nothing is closed by looking): the last 14 days by
//     default, with a range picker; day, markets, total (with "+ refund −£x" for a credit note that day), status and reference. Statuses:
//     Sent, Sent as draft, Couldn't send — retrying, Paused — pick an account again, Nothing to send, Waiting — close {event} to finish this
//     day, Not trading. "Details": that day's audit report (the "For your accountant" row, accounting-1) and its download.
//   • "Download for your accounting software" — accounting-1's block, moved here from Sales & profit unchanged (components/manage/
//     AccountingDownloads.tsx, in its own card).
import { useCallback, useEffect, useState } from 'react'
import { useT } from '@/lib/i18n/use-t'
import '@/lib/i18n/catalog/manageReports'
import '@/lib/i18n/catalog/manageSettings'
import { formatMinor, type MoneyFormat } from '@/lib/money-format'
import { AccountingDownloads } from '@/components/manage/AccountingDownloads'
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

export function ReportsAccounting({ api, fmt, defaultFrom, defaultTo, showToast, onOpenSettings }: {
  api: Api
  /** The truck's money format (the amounts in Details). */
  fmt: MoneyFormat
  /** The download block's starting dates — the same as Sales & profit's (the last 7 days). */
  defaultFrom: string
  defaultTo: string
  showToast: (msg: string, kind?: 'success' | 'error') => void
  /** Opens Settings › Accounting. */
  onOpenSettings: () => void
}) {
  const t = useT('manageReports')
  const tS = useT('manageSettings')
  const [hist, setHist] = useState<History | null>(null)
  const [failed, setFailed] = useState(false)
  const [from, setFrom] = useState<string | null>(null)
  const [to, setTo] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [open, setOpen] = useState<Day | null>(null)

  const load = useCallback(async (f: string | null, tt: string | null) => {
    try {
      const r = await api('get_accounting_history', f && tt ? { from: f, to: tt } : {})
      if (r?.ok) { setHist(r as History); setFailed(false); if (!f) { setFrom(r.from); setTo(r.to) } } else setFailed(true)
    } catch { setFailed(true) }
  }, [api])
  useEffect(() => { const id = setTimeout(() => { void load(null, null) }, 0); return () => clearTimeout(id) }, [load])
  // A changed range is read again (debounced), once both ends are valid.
  useEffect(() => {
    if (!from || !to || !hist || (from === hist.from && to === hist.to) || from > to) return
    const id = setTimeout(() => { void load(from, to) }, 300)
    return () => clearTimeout(id)
  }, [from, to, hist, load])

  const sendNow = async () => {
    setBusy(true)
    try {
      const r = await api('accounting_send_now')
      const res = (r?.result ?? {}) as { sent?: string[]; drafted?: string[] }
      const n = (res.sent?.length ?? 0) + (res.drafted?.length ?? 0)
      showToast(n ? tS('accounting.sendNowDone', { n }) : tS('accounting.sendNowNothing'), 'success')
      await load(from, to)
    } catch { showToast(tS('accounting.saveFailed'), 'error') } finally { setBusy(false) }
  }

  const settingsLink = (
    <button type="button" onClick={onOpenSettings} className={`${btn} bg-white border-slate-300 text-slate-800`} data-accounting-tab-settings="">{t('accountingTab.settings')}</button>
  )
  const c = hist?.connection
  const statusCard = !hist || !hist.available ? null : !hist.planAllows ? (
    <div className={CARD} data-accounting-tab-status="locked">
      <p className="text-sm font-semibold text-slate-700">{tS('accounting.locked')}</p>
    </div>
  ) : c && c.status !== 'revoked' ? (
    <div className={`${CARD} space-y-3`} data-accounting-tab-status="connected">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-sm font-semibold text-emerald-700" data-accounting-tab-sending="">{t('accountingTab.sending', { program: c.program, organisation: c.orgName ?? '' })}</p>
        {c.drafts && <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600" data-accounting-tab-drafts="">{t('accountingTab.asDrafts')}</span>}
      </div>
      <p className="text-sm text-slate-600">{t('accountingTab.eachMorning')}</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => { void sendNow() }} disabled={busy || c.status === 'paused'} className={`${btn} bg-slate-900 border-slate-900 text-white`} data-accounting-tab-send="">{tS('accounting.sendNow')}</button>
        {settingsLink}
      </div>
    </div>
  ) : (
    <div className={`${CARD} space-y-3`} data-accounting-tab-status="not-connected">
      <p className="text-sm text-slate-700">{t('accountingTab.notConnected')}</p>
      <div>{settingsLink}</div>
    </div>
  )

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
    <div className="space-y-4" data-accounting-tab="">
      {statusCard}

      <section className={CARD} data-accounting-tab-days="">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-bold uppercase tracking-wide text-slate-500">{t('accountingTab.summariesTitle')}</p>
          {from && to && (
            <div className="flex flex-wrap items-center gap-2 text-sm text-slate-600">
              <input type="date" value={from} max={to || undefined} onChange={e => setFrom(e.target.value)} aria-label={t('accounting.rangeFrom')}
                className="rounded-lg border border-slate-200 px-2 py-1.5 text-sm" data-accounting-tab-from="" />
              <span aria-hidden="true">–</span>
              <input type="date" value={to} min={from || undefined} onChange={e => setTo(e.target.value)} aria-label={t('accounting.rangeTo')}
                className="rounded-lg border border-slate-200 px-2 py-1.5 text-sm" data-accounting-tab-to="" />
            </div>
          )}
        </div>
        {!hist ? (failed ? <p className="text-sm text-slate-500 mt-3">{t('accountingTab.loadError')}</p> : <div className="h-24 mt-3 animate-pulse bg-slate-50 rounded-lg" />) : (
          <>
            {/* laptop: a table */}
            <table className="hidden sm:table w-full mt-3 text-sm">
              <thead><tr className="text-left text-xs text-slate-400 border-b border-slate-100">
                <th className="font-medium pb-1.5 w-32">{t('accountingTab.colDay')}</th>
                <th className="font-medium pb-1.5">{t('accountingTab.colMarkets')}</th>
                <th className="font-medium pb-1.5 text-right w-32">{t('accountingTab.colTotal')}</th>
                <th className="font-medium pb-1.5 pl-4">{t('accountingTab.colStatus')}</th>
                <th className="font-medium pb-1.5">{t('accountingTab.colReference')}</th>
                <th className="pb-1.5 w-16"><span className="sr-only">{t('accountingTab.details')}</span></th>
              </tr></thead>
              <tbody>
                {hist.days.map(d => (
                  <tr key={d.day} className="border-b border-slate-50 last:border-0 align-top" data-accounting-tab-day={d.day} data-status={d.status ?? ''}>
                    <td className="py-2 text-slate-800 whitespace-nowrap">{d.label}</td>
                    <td className="py-2 text-slate-600 break-words pr-3">{d.markets.join(', ')}</td>
                    <td className="py-2 text-right">{totalCell(d)}</td>
                    <td className={`py-2 pl-4 ${d.status ? STATUS_TONE[d.status] : ''}`} data-accounting-tab-status-text="">{statusText(d)}</td>
                    <td className="py-2 text-xs text-slate-500 font-mono">{d.references.map(r => <span key={r} className="block whitespace-nowrap">{r}</span>)}</td>
                    <td className="py-2 text-right">{detailsBtn(d)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {/* phone: one block per day */}
            <ul className="sm:hidden mt-2 divide-y divide-slate-100">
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
          </>
        )}
      </section>

      {/* accounting-1's block, moved here from Sales & profit (its own card; staff, refused its offer, see nothing) */}
      <AccountingDownloads api={api} defaultFrom={defaultFrom} defaultTo={defaultTo} standalone />

      {open && open.summary && <DayDetails api={api} day={open} summary={open.summary} fmt={fmt} onClose={() => setOpen(null)} />}
    </div>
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
