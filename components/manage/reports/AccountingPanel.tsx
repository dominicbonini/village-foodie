'use client'
// components/manage/reports/AccountingPanel.tsx — reports-one-1 (29 December 2026, docs/reports-one-1-report.md): Reports › Sales' ACCOUNTING
// PANEL — a side panel on a laptop or iPad, a full-height sheet on a phone. It replaces Manage › Settings › Accounting (accounting-1's file,
// components/manage/AccountingSettings.tsx, removed in reports-one-1): the same reads and saves (get_accounting_settings, update_accounting_settings, accounting_create_accounts,
// accounting_send_now, accounting_disconnect), laid out as the brief's board 5h:
//   • the connection box — "✓ Connected to Xero · Pizza Kitchen Ltd", "Each morning, yesterday's sales go to Xero. Nothing to do at the
//     truck.", "Last sent: today 05:04 (Sat 19 Dec) · Next: tomorrow 05:00", Send now · What's been sent · Disconnect. Not connected: the
//     Connect buttons (on the dev server without keys: disabled, "Needs the … app keys");
//   • "Save as drafts in Xero" — "Approve each day in Xero before it's final." (Xero only);
//   • NEW "Your accountant uses" — Xero · QuickBooks · Sage (GB/IE) · FreeAgent (GB) · Other / not sure — "Puts their file first in Download."
//     (set_accountant_software; truck_accounting_prefs);
//   • "Accountant settings — Set up for you. Only change these if your accountant asks." (closed unless something needs a pick): WHERE SALES
//     AND PAYMENTS GO (seven rows), the "{tax} rates" rows with stamps-colour-1's help line, and the Stripe note. Something the connection
//     couldn't set up opens it at that row with one amber line, and "Set up the missing accounts" while accounts are missing.
import { useCallback, useEffect, useState } from 'react'
import { Toggle } from '@/components/manage/primitives'
import { useT } from '@/lib/i18n/use-t'
import '@/lib/i18n/catalog/manageReports'
import '@/lib/i18n/catalog/manageSettings'

type ProviderId = 'xero' | 'quickbooks'
type Row = 'sales' | 'delivery' | 'tips' | 'online' | 'cash' | 'card' | 'unmarked'
type Choice = { id: string; label: string }
export type AccountantUses = 'xero' | 'quickbooks' | 'sage' | 'freeagent' | 'other'
export type Conn = {
  provider: ProviderId; program: string; orgName: string | null
  status: 'active' | 'paused' | 'revoked'; pauseReason: string | null; pausePart: string | null; pausePartLabel: string | null
  drafts: boolean; draftsAvailable: boolean
  lastSent: null | { at: string; day: string; amount: string; reference: string; iso?: string; ymd?: string }
  failure: null | { day: string }
  rows: { row: Row; picked: string | null; choices: Choice[] }[]
  taxRows: { key: string; rateMilli: number | null; picked: string | null; choices: Choice[] }[]
  creatable: Row[]; chartAt: string | null; stale: boolean
}
export type AccountingPage = { available: true; providers: ProviderId[]; planAllows: boolean; taxWord: string; connection: Conn | null
  waiting?: { day: string; label: string; event: string } | null; needsKeys?: ProviderId[]; accountantUses?: AccountantUses | null }

const PROGRAM: Record<ProviderId, string> = { xero: 'Xero', quickbooks: 'QuickBooks' }
/** The brief's rows, in its order. */
const ROWS: Row[] = ['sales', 'delivery', 'tips', 'online', 'card', 'cash', 'unmarked']
const selectCls = 'w-full sm:w-56 text-sm rounded-xl border border-slate-200 bg-white px-3 py-2 text-slate-800 disabled:opacity-50'
const linkCls = 'text-sm font-semibold text-orange-600 hover:text-orange-700 disabled:opacity-50'

export function AccountingPanel({ api, page, reload, onClose, showToast, connectHref, onWhatsSent, timeZone, locale, trouble, sageOffered, country, accountantUses, onAccountantUses }: {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the manage page's api() answers any action's shape
  api: (action: string, extra?: Record<string, unknown>) => Promise<any>
  page: AccountingPage
  reload: () => Promise<void>
  onClose: () => void
  showToast: (msg: string, kind?: 'success' | 'error') => void
  connectHref: (p: ProviderId) => string
  /** Closes the panel and shows the By day card. */
  onWhatsSent: () => void
  timeZone: string
  locale: string
  /** The report's banner: a day that didn't send (its label), so the panel says so too. */
  trouble: { failedDay: string | null } | null
  sageOffered: boolean
  country: string | null
  accountantUses: AccountantUses | null
  onAccountantUses: (v: AccountantUses | null) => void
}) {
  const t = useT('manageReports')
  const tS = useT('manageSettings')
  const [busy, setBusy] = useState<string | null>(null)
  const c = page.connection
  const program = c?.program ?? ''
  const paused = c?.status === 'paused'
  const missingRow = c && c.status !== 'revoked'
    ? (ROWS.find(r => { const x = c.rows.find(y => y.row === r); return x && !x.picked }) ?? (c.taxRows.some(k => !k.picked) ? 'tax' : null))
    : null
  const attentionRow = paused ? (c?.pausePart ?? null) : missingRow
  const [open, setOpen] = useState<boolean>(!!attentionRow)
  useEffect(() => { if (attentionRow) setOpen(true) }, [attentionRow])
  // jump to the row that needs a pick once the settings are open
  useEffect(() => {
    if (!open || !attentionRow) return
    const id = setTimeout(() => document.querySelector(`[data-panel-row="${attentionRow}"]`)?.scrollIntoView({ block: 'center', behavior: 'smooth' }), 60)
    return () => clearTimeout(id)
  }, [open, attentionRow])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const run = useCallback(async (key: string, action: string, extra: Record<string, unknown> = {}, ok?: (r: Record<string, unknown>) => string | null, failWords = tS('accounting.saveFailed')) => {
    setBusy(key)
    try {
      const r = await api(action, extra)
      const msg = ok?.(r ?? {})
      if (msg) showToast(msg, 'success')
      await reload()
    } catch { showToast(failWords, 'error') } finally { setBusy(null) }
  }, [api, reload, showToast, tS])

  // ── "Last sent: today 05:04 (Sat 19 Dec) · Next: tomorrow 05:00" ──
  const rel = (iso: string) => {
    const d = new Date(iso)
    const ymd = (x: Date) => new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(x)
    const today = ymd(new Date()), that = ymd(d)
    const diff = Math.round((Date.parse(`${that}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 86_400_000)
    const time = new Intl.DateTimeFormat(locale, { timeZone, hour: '2-digit', minute: '2-digit' }).format(d)
    const day = Math.abs(diff) <= 1 ? new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(diff, 'day') : new Intl.DateTimeFormat(locale, { timeZone, day: 'numeric', month: 'short' }).format(d)
    return t('panel.at', { day, time })
  }
  const nextRun = () => {
    const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone, hour: '2-digit', hourCycle: 'h23' }).format(new Date()))
    const time = new Intl.DateTimeFormat(locale, { timeZone: 'UTC', hour: '2-digit', minute: '2-digit' }).format(new Date(Date.UTC(2026, 0, 1, 5, 0)))
    return t('panel.at', { day: new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }).format(hour >= 5 ? 1 : 0, 'day'), time })
  }

  const connectButtons = (
    <div className="flex flex-wrap gap-2" data-accounting-connect="">
      {page.providers.map(p => page.needsKeys?.includes(p)
        ? <button key={p} type="button" disabled className="inline-flex items-center justify-center text-sm font-semibold px-4 py-2 rounded-xl border bg-slate-100 border-slate-200 text-slate-500 cursor-not-allowed" data-accounting-connect-button={p} data-needs-keys="">
            {tS(p === 'xero' ? 'accounting.needsXeroKeys' : 'accounting.needsIntuitKeys')}</button>
        : <a key={p} href={connectHref(p)} className="inline-flex items-center justify-center text-sm font-semibold px-4 py-2 rounded-xl border bg-slate-900 border-slate-900 text-white" data-accounting-connect-button={p}>{tS('accounting.connect', { program: PROGRAM[p] })}</a>
      )}
    </div>
  )

  const taxWord = page.taxWord
  const taxLabel = (k: { key: string; rateMilli: number | null }) => k.key === 'none' ? tS('accounting.taxNone', { tax: taxWord })
    : k.rateMilli === 0 ? tS('accounting.taxZero', { tax: taxWord })
    : tS('accounting.taxRate', { rate: `${((k.rateMilli ?? 0) / 1000).toLocaleString(locale)}%`, tax: taxWord })
  const select = (value: string | null, choices: Choice[], aria: string, onPick: (id: string) => void, key: string) => (
    <select key={key} aria-label={aria} className={selectCls} value={value ?? ''} disabled={!!busy} onChange={e => { if (e.target.value) onPick(e.target.value) }}>
      {!value && <option value="">{tS('accounting.choose')}</option>}
      {value && !choices.some(x => x.id === value) && <option value={value}>{tS('accounting.choose')}</option>}
      {choices.map(x => <option key={x.id} value={x.id}>{x.label}</option>)}
    </select>
  )
  const amber = (id: string) => attentionRow === id && (
    <p className="text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-2.5 py-1.5 mt-1.5" data-panel-amber="">
      {paused && c?.pausePartLabel ? tS('accounting.paused', { part: c.pausePartLabel }) : t('panel.missing')}</p>
  )
  const line = (id: string, label: string, control: React.ReactNode) => (
    <div key={id} className={`py-2.5 border-t border-slate-100 first:border-t-0 ${attentionRow === id ? 'bg-amber-50/60 -mx-2 px-2 rounded-lg' : ''}`} data-panel-row={id} data-accounting-row={id}>
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 sm:gap-3">
        <p className="text-sm text-slate-800 min-w-0">{label}</p>
        <div className="shrink-0">{control}</div>
      </div>
      {amber(id)}
    </div>
  )

  const usesChoices: AccountantUses[] = ['xero', 'quickbooks', ...(sageOffered ? ['sage' as const] : []), ...(country === 'GB' ? ['freeagent' as const] : []), 'other']
  const usesWord = (v: AccountantUses) => v === 'other' ? t('panel.usesOther') : v === 'freeagent' ? 'FreeAgent' : v === 'sage' ? 'Sage' : PROGRAM[v]
  const saveUses = async (v: AccountantUses) => {
    const next = accountantUses === v ? null : v
    setBusy('uses')
    try { await api('set_accountant_software', { software: next }); onAccountantUses(next); showToast(tS('accounting.saved'), 'success') }
    catch { showToast(tS('accounting.saveFailed'), 'error') } finally { setBusy(null) }
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true" aria-label={tS('accounting.title')} data-accounting-panel="">
      <button type="button" aria-label={t('panel.close')} className="absolute inset-0 bg-black/30 cursor-default" onClick={onClose} />
      <div className="relative w-full md:w-[440px] h-full bg-white shadow-2xl flex flex-col" data-accounting-panel-body="">
        <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-slate-100">
          <p className="text-base font-black text-slate-900">{tS('accounting.title')}</p>
          <button type="button" onClick={onClose} className="text-sm font-semibold text-slate-600 rounded-lg px-3 py-1.5 hover:bg-slate-100" data-accounting-panel-close="">{t('panel.close')}</button>
        </div>
        <div className="flex-1 overflow-y-auto px-4 py-4 space-y-5">
          {/* the connection box */}
          <section className="rounded-xl border border-slate-200 p-3.5 space-y-2" data-panel-connection={c && c.status !== 'revoked' ? 'connected' : 'not-connected'}>
            {c && c.status !== 'revoked' ? (
              <div className="space-y-1.5" data-accounting-connected="">
                <p className="text-sm font-semibold text-emerald-700">{tS('accounting.connected', { program, organisation: c.orgName ?? '' })}</p>
                <p className="text-sm text-slate-600">{t('panel.each', { program })}</p>
                <p className="text-xs text-slate-500" data-accounting-last-sent="">{c.lastSent?.iso
                  ? t('panel.lastSent', { when: rel(c.lastSent.iso), day: c.lastSent.day, next: nextRun() })
                  : t('panel.notSent', { next: nextRun() })}</p>
                {trouble?.failedDay && <p className="text-xs font-semibold text-amber-800" data-accounting-failure="">{tS('accounting.failure', { day: trouble.failedDay })}</p>}
                {!trouble?.failedDay && c.failure && <p className="text-xs font-semibold text-amber-800" data-accounting-failure="">{tS('accounting.failure', { day: c.failure.day })}</p>}
                {page.waiting && <p className="text-xs font-semibold text-amber-800" data-accounting-waiting="">{tS('accounting.waiting', { day: page.waiting.label, event: page.waiting.event || page.waiting.label })}</p>}
                {c.stale && <p className="text-xs text-amber-700" data-accounting-stale="">{tS('accounting.stale', { program })}</p>}
                <div className="flex flex-wrap items-center gap-x-1.5 gap-y-1 pt-1 text-sm" data-panel-links="">
                  <button type="button" className={linkCls} disabled={!!busy || paused} data-accounting-send=""
                    onClick={() => { void run('send', 'accounting_send_now', {}, r => { const res = (r.result ?? {}) as { sent?: string[]; drafted?: string[] }; const n = (res.sent?.length ?? 0) + (res.drafted?.length ?? 0); return n ? tS('accounting.sendNowDone', { n }) : tS('accounting.sendNowNothing') }) }}>{tS('accounting.sendNow')}</button>
                  <span className="text-slate-300" aria-hidden="true">·</span>
                  <button type="button" className={linkCls} onClick={onWhatsSent} data-accounting-see-sent="">{t('panel.whatsSent')}</button>
                  <span className="text-slate-300" aria-hidden="true">·</span>
                  <button type="button" className="text-sm font-semibold text-red-700 hover:text-red-800 disabled:opacity-50" disabled={!!busy} data-accounting-disconnect=""
                    onClick={() => { if (window.confirm(tS('accounting.disconnectConfirm', { program }))) void run('disconnect', 'accounting_disconnect') }}>{tS('accounting.disconnect')}</button>
                </div>
              </div>
            ) : (
              <div className="space-y-2.5">
                {c?.status === 'revoked'
                  ? <p className="text-sm font-semibold text-red-700" data-accounting-revoked="">{tS('accounting.revoked', { program })}</p>
                  : <p className="text-sm text-slate-600">{t('accountingTab.notConnected')}</p>}
                {connectButtons}
              </div>
            )}
          </section>

          {/* drafts (Xero only) */}
          {c && c.status !== 'revoked' && c.draftsAvailable && (
            <div className="flex items-start justify-between gap-3" data-accounting-drafts="">
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-800">{t('panel.drafts', { program })}</p>
                <p className="text-xs text-slate-500 mt-0.5">{t('panel.draftsHelp', { program })}</p>
              </div>
              <Toggle on={c.drafts} disabled={!!busy} ariaLabel={t('panel.drafts', { program })}
                onToggle={() => { void run('drafts', 'update_accounting_settings', { drafts: !c.drafts }, () => tS('accounting.saved')) }} />
            </div>
          )}

          {/* your accountant uses */}
          <div className="space-y-2" data-panel-uses={accountantUses ?? ''}>
            <div>
              <p className="text-sm font-semibold text-slate-800">{t('panel.uses')}</p>
              <p className="text-xs text-slate-500 mt-0.5">{t('panel.usesHelp')}</p>
            </div>
            <div role="radiogroup" aria-label={t('panel.uses')} className="flex flex-wrap gap-2">
              {usesChoices.map(v => (
                <button key={v} type="button" role="radio" aria-checked={accountantUses === v} disabled={busy === 'uses'} onClick={() => { void saveUses(v) }} data-panel-uses-choice={v}
                  className={`px-3 py-1.5 rounded-full text-sm font-semibold border transition-colors disabled:opacity-60 ${accountantUses === v ? 'bg-slate-900 border-slate-900 text-white' : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'}`}>{usesWord(v)}</button>
              ))}
            </div>
          </div>

          {/* accountant settings (connected only) */}
          {c && c.status !== 'revoked' && (
            <div className="border-t border-slate-100 pt-4" data-panel-settings={open ? 'open' : 'closed'}>
              <button type="button" onClick={() => setOpen(o => !o)} aria-expanded={open} className="w-full flex items-start justify-between gap-3 text-left" data-panel-settings-toggle="">
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-slate-800">{t('panel.settings')}</span>
                  <span className="block text-xs text-slate-500 mt-0.5">{t('panel.settingsHelp')}</span>
                </span>
                <span className={`text-slate-400 transition-transform ${open ? 'rotate-90' : ''}`} aria-hidden="true">›</span>
              </button>
              {open && (
                <div className="mt-3 space-y-5">
                  <div data-accounting-where="">
                    <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500 mb-1">{t('panel.where')}</p>
                    {ROWS.map(r => {
                      const row = c.rows.find(x => x.row === r)
                      if (!row) return null
                      return line(r, tS(`accounting.row.${r}`), select(row.picked, row.choices, tS(`accounting.row.${r}`), id => { void run(`row:${r}`, 'update_accounting_settings', { accounts: { [r]: id } }, () => tS('accounting.saved')) }, r))
                    })}
                    {c.creatable.length > 0 && missingRow && missingRow !== 'tax' && (
                      <button type="button" className="mt-2 inline-flex items-center justify-center text-sm font-semibold px-4 py-2 rounded-xl border bg-white border-slate-300 text-slate-800 disabled:opacity-50" disabled={!!busy} data-accounting-create=""
                        onClick={() => { void run('create', 'accounting_create_accounts', {}, () => tS('accounting.created'), tS('accounting.createFailed')) }}>{t('panel.setUp')}</button>
                    )}
                  </div>
                  <div data-panel-tax="">
                    {/* stamps-colour-1's "{tax} rates" and its help line, here as the section's heading */}
                    <p className="text-[11px] font-bold uppercase tracking-wide text-slate-500">{tS('accounting.row.tax', { tax: taxWord })}</p>
                    <p className="text-xs text-slate-500 mb-1" data-accounting-row-help="">{tS('accounting.taxRatesHelp', { program })}</p>
                    {c.taxRows.map(k => line(c.taxRows.length > 0 && k === c.taxRows.find(x => !x.picked) ? 'tax' : `tax:${k.key}`, taxLabel(k),
                      select(k.picked, k.choices, `${tS('accounting.row.tax', { tax: taxWord })} ${taxLabel(k)}`, id => { void run(`tax:${k.key}`, 'update_accounting_settings', { tax: { [k.key]: id } }, () => tS('accounting.saved')) }, k.key)))}
                  </div>
                  <aside className="rounded-xl bg-slate-50 border border-slate-200 p-3 text-xs text-slate-600 leading-relaxed" data-accounting-stripe-note="">{t('panel.stripe', { program })}</aside>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
