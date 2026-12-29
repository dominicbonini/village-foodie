'use client'
// components/manage/AccountingSettings.tsx — accounting-1 (25 December 2026, docs/accounting-1-report.md): Manage › Settings › Accounting —
// THE XERO / QUICKBOOKS CONNECTION. Pro and Unlimited (Pay as you go sees it locked; the import files in Reports work on every plan).
// The whole section is hidden while no program's app is set up (env vars) — the page asks `onAvailable`.
//   • not connected: "Connect Xero" / "Connect QuickBooks" (a full-page visit to /api/accounting/connect/<program>);
//   • connected: "✓ Connected to {program} · {organisation}", the last day sent, Disconnect;
//   • "WHERE EACH PART GOES" — one dropdown per part from the program's own accounts and tax rates (refreshed on open), "Create these for me";
//   • "Send as drafts" (Xero only — QuickBooks has no drafts), the Stripe feed note ("Send now" moved to Reports › Accounting only, loyalty-3 9b);
//   • paused ("Pick the account for {part} again", the row marked), revoked, and a day of failures ("Couldn't send {day}. We'll keep trying.").
//   • reports-layout-1 (26 Dec 2026): "See what's been sent ›" (Reports › Accounting — the daily summaries and their statuses) under the
//     one-line "Last sent", and "{day} is waiting for {event} to be closed." when an event left open holds a day back (get_accounting_settings
//     `waiting`, lib/accounting/history.ts waitingDay).
//   • reports-sales-1 (27 Dec 2026): "See what's been sent ›" opens Reports › Sales at its "Sent to …" section; on the dev server a missing
//     program's Connect button is drawn disabled, "Needs the Xero app keys" / "Needs the Intuit app keys" (`needsKeys`).
// Saved through /api/manage: get_accounting_settings, update_accounting_settings, accounting_create_accounts,
// accounting_disconnect (app/api/manage/route.ts).
import { useCallback, useEffect, useState } from 'react'
import { Card, Toggle } from './primitives'
import { SUBCARD_HEADING } from '@/lib/ui-tokens'
import { useT } from '@/lib/i18n/use-t'
import '@/lib/i18n/catalog/manageSettings'

type ProviderId = 'xero' | 'quickbooks'
type Row = 'sales' | 'delivery' | 'tips' | 'online' | 'cash' | 'card' | 'unmarked'
type Choice = { id: string; label: string }
type Conn = {
  provider: ProviderId; program: string; orgName: string | null
  status: 'active' | 'paused' | 'revoked'; pauseReason: string | null; pausePart: string | null; pausePartLabel: string | null
  drafts: boolean; draftsAvailable: boolean
  lastSent: null | { at: string; day: string; amount: string; reference: string }
  failure: null | { day: string }
  rows: { row: Row; picked: string | null; choices: Choice[] }[]
  taxRows: { key: string; rateMilli: number | null; picked: string | null; choices: Choice[] }[]
  creatable: Row[]; chartAt: string | null; stale: boolean
}
type Page = { available: true; providers: ProviderId[]; planAllows: boolean; taxWord: string; connection: Conn | null; waiting?: { day: string; label: string; event: string } | null
  /** reports-sales-1 (dev server only, lib/accounting/preview.ts): programs whose app keys are missing — drawn disabled, "Needs the … app keys". */
  needsKeys?: ProviderId[] }

const PROGRAM: Record<ProviderId, string> = { xero: 'Xero', quickbooks: 'QuickBooks' }
/** The brief's rows, in its order: the tax row sits after Food and drink sales. */
const ORDER: (Row | 'tax')[] = ['sales', 'tax', 'delivery', 'tips', 'online', 'cash', 'card', 'unmarked']
const selectCls = 'w-full sm:w-64 text-sm rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-800 disabled:opacity-50'
const btn = 'inline-flex items-center justify-center text-sm font-semibold px-4 py-2 rounded-xl border disabled:opacity-50'

export function AccountingSettings({ api, showToast, onAvailable, connectHref, onSeeSent }: {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the manage page's api() answers any action's shape
  api: (action: string, extra?: Record<string, unknown>) => Promise<any>
  showToast: (msg: string, kind?: 'success' | 'error') => void
  onAvailable?: (available: boolean) => void
  connectHref: (p: ProviderId) => string
  /** reports-layout-1: opens Reports › Accounting. */
  onSeeSent?: () => void
}) {
  const t = useT('manageSettings')
  const [page, setPage] = useState<Page | null>(null)
  const [busy, setBusy] = useState<string | null>(null)

  const load = useCallback(async () => {
    const r = await api('get_accounting_settings')
    onAvailable?.(r?.available === true)
    if (r?.available === true) setPage(r as Page)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- onAvailable is the page's setter
  }, [api])

  useEffect(() => {
    let live = true
    load().catch(() => { if (live) onAvailable?.(false) })
    // back from the program's sign-in: ?accounting=connected | failed | cancelled&program=xero
    try {
      const u = new URL(window.location.href)
      const outcome = u.searchParams.get('accounting'), prog = u.searchParams.get('program') as ProviderId | null
      if (outcome && prog && PROGRAM[prog]) {
        if (outcome === 'connected') showToast(t('accounting.connectedToast', { program: PROGRAM[prog] }), 'success')
        else if (outcome === 'failed') showToast(t('accounting.connectFailed', { program: PROGRAM[prog] }), 'error')
        u.searchParams.delete('accounting'); u.searchParams.delete('program')
        window.history.replaceState(window.history.state, '', u.toString())
      }
    } catch { /* no URL to read */ }
    return () => { live = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- read once per mount
  }, [load])

  const run = async (key: string, action: string, extra: Record<string, unknown> = {}, ok?: (r: Record<string, unknown>) => string | null, failWords = t('accounting.saveFailed')) => {
    setBusy(key)
    try {
      const r = await api(action, extra)
      const msg = ok?.(r)
      if (msg) showToast(msg, 'success')
      await load()
    } catch { showToast(failWords, 'error') } finally { setBusy(null) }
  }

  if (!page) return null
  const c = page.connection
  const program = c?.program ?? ''
  const header = (
    <div className="min-w-0" data-accounting-header="">
      <div className="flex items-center gap-2 flex-wrap">
        <p className={SUBCARD_HEADING}>{t('accounting.title')}</p>
        <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-slate-100 text-slate-600" data-accounting-badge="">{t('accounting.badge')}</span>
      </div>
      <p className="text-xs text-slate-500 mt-0.5">{t('accounting.subtitle')}</p>
    </div>
  )
  const stripeNote = (
    <aside className="self-start rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs text-slate-600 leading-relaxed" data-accounting-stripe-note="">{t('accounting.stripeNote')}</aside>
  )

  if (!page.planAllows) {
    return (
      <Card className="p-4 space-y-2">
        <div data-accounting-locked="">{header}</div>
        <p className="text-sm font-semibold text-slate-700" data-accounting-locked-line="">{t('accounting.locked')}</p>
        <p className="text-xs text-slate-500">{t('accounting.lockedFiles')}</p>
      </Card>
    )
  }

  const connectButtons = (
    <div className="flex flex-wrap gap-2" data-accounting-connect="">
      {page.providers.map(p => page.needsKeys?.includes(p)
        ? <button key={p} type="button" disabled className={`${btn} bg-slate-100 border-slate-200 text-slate-500 cursor-not-allowed`} data-accounting-connect-button={p} data-needs-keys="">
            {t(p === 'xero' ? 'accounting.needsXeroKeys' : 'accounting.needsIntuitKeys')}</button>
        : <a key={p} href={connectHref(p)} className={`${btn} bg-slate-900 border-slate-900 text-white`} data-accounting-connect-button={p}>{t('accounting.connect', { program: PROGRAM[p] })}</a>
      )}
    </div>
  )

  if (!c || c.status === 'revoked') {
    return (
      <Card className="p-4">
        <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_260px]">
          <div className="space-y-4 min-w-0">
            {header}
            {c?.status === 'revoked' && <p className="text-sm font-semibold text-red-700" data-accounting-revoked="">{t('accounting.revoked', { program })}</p>}
            {connectButtons}
          </div>
          {stripeNote}
        </div>
      </Card>
    )
  }

  const paused = c.status === 'paused'
  const taxWord = page.taxWord
  const taxLabel = (k: { key: string; rateMilli: number | null }) => k.key === 'none' ? t('accounting.taxNone', { tax: taxWord })
    : k.rateMilli === 0 ? t('accounting.taxZero', { tax: taxWord })
    : t('accounting.taxRate', { rate: `${((k.rateMilli ?? 0) / 1000).toLocaleString()}%`, tax: taxWord })
  const rowLine = (label: string, marked: boolean, control: React.ReactNode, id: string, help?: string) => (
    <div key={id} className={`flex flex-col sm:flex-row sm:items-start sm:justify-between gap-1.5 sm:gap-4 py-2.5 border-t border-slate-100 first:border-t-0 ${marked ? 'bg-red-50 -mx-2 px-2 rounded-lg' : ''}`} data-accounting-row={id} data-marked={marked ? '1' : undefined}>
      <div className="sm:pt-2 min-w-0">
        {/* first-letter: a lower-case tax word ("btw", "moms") still starts the heading with a capital — "Btw-tarieven", "Momssatser" */}
        <p className={`text-sm font-medium first-letter:uppercase ${marked ? 'text-red-700' : 'text-slate-800'}`}>{label}</p>
        {/* stamps-colour-1: the "{tax} rates" row says what it does — "Match each rate you charge to the same rate in {program}." */}
        {help && <p className="text-xs text-slate-500 mt-0.5 sm:max-w-[16rem]" data-accounting-row-help="">{help}</p>}
      </div>
      <div className="space-y-1.5">{control}</div>
    </div>
  )
  const select = (value: string | null, choices: Choice[], aria: string, onPick: (id: string) => void, key: string) => (
    <select key={key} aria-label={aria} className={selectCls} value={value ?? ''} disabled={!!busy} onChange={e => { if (e.target.value) onPick(e.target.value) }}>
      {!value && <option value="">{t('accounting.choose')}</option>}
      {value && !choices.some(x => x.id === value) && <option value={value}>{t('accounting.choose')}</option>}
      {choices.map(x => <option key={x.id} value={x.id}>{x.label}</option>)}
    </select>
  )

  return (
    <Card className="p-4">
      <div className="grid gap-5 md:grid-cols-[minmax(0,1fr)_260px]">
        <div className="space-y-4 min-w-0">
          {header}
          {/* connected */}
          <div className="space-y-1" data-accounting-connected="">
            <p className="text-sm font-semibold text-emerald-700">{t('accounting.connected', { program, organisation: c.orgName ?? '' })}</p>
            <p className="text-xs text-slate-500" data-accounting-last-sent="">{c.lastSent
              ? t('accounting.lastSent', { when: c.lastSent.at, day: c.lastSent.day, amount: c.lastSent.amount, reference: c.lastSent.reference })
              : t('accounting.notSentYet')}</p>
            {onSeeSent && <button type="button" onClick={onSeeSent} className="text-sm font-semibold text-orange-600 hover:text-orange-700" data-accounting-see-sent="">{t('accounting.seeSent')}</button>}
          </div>
          {page.waiting && <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm font-semibold text-amber-800" data-accounting-waiting="">{t('accounting.waiting', { day: page.waiting.label, event: page.waiting.event || page.waiting.label })}</p>}
          {paused && c.pausePartLabel && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-3" data-accounting-paused="">
              <p className="text-sm font-semibold text-red-700">{t('accounting.paused', { part: c.pausePartLabel })}</p>
              <p className="text-xs text-red-700/80 mt-0.5">{t('accounting.pausedNote')}</p>
            </div>
          )}
          {!paused && c.failure && <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm font-semibold text-amber-800" data-accounting-failure="">{t('accounting.failure', { day: c.failure.day })}</p>}
          {c.stale && <p className="text-xs text-amber-700" data-accounting-stale="">{t('accounting.stale', { program })}</p>}

          {/* where each part goes */}
          <div data-accounting-where="">
            <p className="text-[11px] font-bold tracking-wide text-slate-500 mb-1">{t('accounting.whereTitle')}</p>
            {ORDER.map(r => {
              if (r === 'tax') {
                const marked = paused && c.pausePart === 'tax'
                const many = c.taxRows.length > 1
                return rowLine(t('accounting.row.tax', { tax: taxWord }), marked, c.taxRows.map(k => (
                  <label key={k.key} className="block">
                    {many && <span className="block text-xs text-slate-500 mb-0.5">{taxLabel(k)}</span>}
                    {select(k.picked, k.choices, `${t('accounting.row.tax', { tax: taxWord })} ${taxLabel(k)}`, id => { void run(`tax:${k.key}`, 'update_accounting_settings', { tax: { [k.key]: id } }, () => t('accounting.saved')) }, k.key)}
                  </label>
                )), 'tax', t('accounting.taxRatesHelp', { program }))
              }
              const row = c.rows.find(x => x.row === r)
              if (!row) return null
              const marked = paused && c.pausePart === r
              return rowLine(t(`accounting.row.${r}`), marked,
                select(row.picked, row.choices, t(`accounting.row.${r}`), id => { void run(`row:${r}`, 'update_accounting_settings', { accounts: { [r]: id } }, () => t('accounting.saved')) }, r), r)
            })}
            {c.creatable.length > 0 && (
              <button type="button" className={`${btn} mt-2 bg-white border-slate-300 text-slate-800`} disabled={!!busy} data-accounting-create=""
                onClick={() => { void run('create', 'accounting_create_accounts', {}, () => t('accounting.created'), t('accounting.createFailed')) }}>{t('accounting.createForMe')}</button>
            )}
          </div>

          {c.draftsAvailable && (
            <div className="flex items-start justify-between gap-3 border-t border-slate-100 pt-3" data-accounting-drafts="">
              <p className="text-sm text-slate-700">{t('accounting.drafts', { program })}</p>
              <Toggle on={c.drafts} disabled={!!busy} ariaLabel={t('accounting.drafts', { program })}
                onToggle={() => { void run('drafts', 'update_accounting_settings', { drafts: !c.drafts }, () => t('accounting.saved')) }} />
            </div>
          )}
          <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3">
            {/* loyalty-3 9b: "Send now" lives only on Reports › Accounting now — Settings keeps "See what's been sent ›". */}
            <button type="button" className={`${btn} bg-white border-slate-300 text-red-700`} disabled={!!busy} data-accounting-disconnect=""
              onClick={() => { if (window.confirm(t('accounting.disconnectConfirm', { program }))) void run('disconnect', 'accounting_disconnect') }}>{t('accounting.disconnect')}</button>
          </div>
        </div>
        {stripeNote}
      </div>
    </Card>
  )
}
