'use client'
// components/manage/AccountingDownloads.tsx — accounting-1 (25 December 2026, docs/accounting-1-report.md): the import files — ⬇ Xero,
// ⬇ QuickBooks, ⬇ Sage and the accountant's daily summary. Every plan. One sales invoice per trading day plus credit notes, in each program's
// own import format (lib/accounting/files.ts, built on the server by get_accounting_file — downloading closes the finished days in the range).
//   • QuickBooks: hidden for a US truck with sales tax, with the line "QuickBooks can't import invoices when sales tax is set up…";
//   • Sage: GB and IE trucks only, with its help line (the "HatchGrab daily sales" customer must exist first) always shown;
//   • after a download, that program's one-line import help;
//   • when the dates have no sales (get_accounting_file 'offer' with the range → hasSales), "No sales in these dates." instead of the buttons.
// reports-sales-1 (27 December 2026, docs/reports-sales-1-report.md): Reports › Sales' ONE "FOR YOUR ACCOUNTANT" CARD. It no longer has dates of
// its own — the page's one filter decides them (`from`/`to`; with the Event filter, that event's trading day) — and it holds every download, in
// the brief's order: ⬇ Xero, ⬇ QuickBooks, ⬇ Sage, then the page's two spreadsheets (`spreadsheets`: ⬇ Orders, ⬇ Events), ⬇ Daily summary (the
// accountant file, renamed), the help line, then `children` (france-records-1's "Daily totals by VAT rate", with its own month picker).
// The requests are accounting-1's, unchanged (same format, from, to), so each file is byte-for-byte what it was.
import { useEffect, useState } from 'react'
import { useT } from '@/lib/i18n/use-t'
import '@/lib/i18n/catalog/manageReports'

type Format = 'xero' | 'quickbooks' | 'sage' | 'accountant'
const REASON_KEY: Record<string, string> = { no_days: 'noDays', too_long: 'tooLong', qb_too_many: 'qbTooMany', sage_rate: 'sageRate' }

export function AccountingDownloads({ api, from, to, spreadsheets, children }: {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the manage page's api() answers any action's shape
  api: (action: string, extra?: Record<string, unknown>) => Promise<any>
  /** The page's applied dates (YYYY-MM-DD). */
  from: string
  to: string
  /** The page's two spreadsheet buttons (⬇ Orders, ⬇ Events), drawn after Sage. */
  spreadsheets?: React.ReactNode
  /** Under the help line: france-records-1's daily totals by VAT rate (its own month picker), where the country has it. */
  children?: React.ReactNode
}) {
  const t = useT('manageReports')
  const [offer, setOffer] = useState<{ quickbooks: boolean; sage: boolean } | null>(null)
  const [busy, setBusy] = useState<Format | null>(null)
  const [note, setNote] = useState<{ kind: 'ok' | 'error'; text: string; help?: string } | null>(null)
  /** Whether the chosen dates have sales: null until the first answer (the buttons then show, as before). */
  const [hasSales, setHasSales] = useState<boolean | null>(null)

  useEffect(() => {
    // the offer and, for these dates, whether there are sales — asked again (debounced) when the dates change; nothing is closed by asking
    let live = true
    const timer = setTimeout(() => {
      api('get_accounting_file', { format: 'offer', from, to }).then(r => {
        if (!live || !r || typeof r.quickbooks !== 'boolean') return
        setOffer({ quickbooks: r.quickbooks, sage: r.sage })
        setHasSales(typeof r.hasSales === 'boolean' ? r.hasSales : null)
      }).catch(() => { /* not offered (e.g. staff) */ })
    }, offer ? 300 : 0)
    return () => { live = false; clearTimeout(timer) }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `offer` only picks the delay; re-asking when it arrives would loop
  }, [api, from, to])

  if (!offer) return null
  const download = async (format: Format) => {
    setBusy(format); setNote(null)
    try {
      const r = await api('get_accounting_file', { format, from, to })
      if (!r?.ok) {
        const k = REASON_KEY[String(r?.reason)]
        setNote({ kind: 'error', text: k ? t(`accounting.err.${k as 'noDays'}`, { rate: String(r?.rate ?? '') }) : t('accounting.err.failed') })
        return
      }
      const blob = new Blob([r.csv], { type: 'text/csv;charset=utf-8' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a'); a.href = url; a.download = String(r.filename)
      a.click(); URL.revokeObjectURL(url)
      setNote({ kind: 'ok', text: t('accounting.downloaded', { n: Number(r.days) }), help: r.note && r.note !== 'sage' ? t(`accounting.help.${r.note as 'xero'}`) : undefined })
    } catch {
      setNote({ kind: 'error', text: t('accounting.err.failed') })
    } finally { setBusy(null) }
  }
  const button = (f: Format, label: string) => (
    <button key={f} type="button" disabled={!!busy || !from || !to || from > to} onClick={() => { void download(f) }} data-accounting-download={f}
      className="px-4 py-2 border border-slate-200 text-slate-700 text-sm font-medium rounded-xl hover:bg-slate-50 transition-colors disabled:opacity-50">{label}</button>
  )
  return (
    <section className="bg-white border border-slate-200 rounded-xl p-4 space-y-2" data-accounting-downloads="" data-reports-accountant="">
      <p className="text-sm font-semibold text-slate-900">{t('accounts.title')}</p>
      {hasSales === false
        ? <p className="text-sm text-slate-500" data-accounting-no-sales="">{t('accounting.noSales')}</p>
        : <>
          <div className="flex flex-wrap gap-2">
            {button('xero', t('accounting.xero'))}
            {offer.quickbooks && button('quickbooks', t('accounting.quickbooks'))}
            {offer.sage && button('sage', t('accounting.sage'))}
            {spreadsheets}
            {button('accountant', t('sales.dlDaily'))}
          </div>
          <p className="text-xs text-slate-400" data-accounting-line="">{t('sales.downloadHelp')}</p>
          {offer.sage && <p className="text-xs text-slate-500" data-accounting-sage-help="">{t('accounting.help.sage')}</p>}
          {!offer.quickbooks && <p className="text-xs text-slate-500" data-accounting-qb-hidden="">{t('accounting.qbHidden')}</p>}
        </>}
      {note && (
        <div className={`text-xs rounded-lg px-2.5 py-1.5 border ${note.kind === 'ok' ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-amber-50 border-amber-200 text-amber-800'}`} data-accounting-note={note.kind}>
          <p className="font-semibold">{note.text}</p>
          {note.help && <p className="mt-0.5">{note.help}</p>}
        </div>
      )}
      {children}
    </section>
  )
}
