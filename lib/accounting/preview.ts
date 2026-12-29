// lib/accounting/preview.ts — reports-sales-1 (27 December 2026, docs/reports-sales-1-report.md): THE ACCOUNTING DEV PREVIEW. Server only.
// On the dev server (NODE_ENV 'development') and ONLY there, Settings › Accounting and Reports › Sales' "Sent to …" section can be looked
// at on localhost without any app keys. Read-only and offline: nothing is fetched from Xero or Intuit, and the preview's Save / Create /
// Send now answer "done" without writing a row.
//   • stamps-colour-1 (29 December 2026, docs/stamps-colour-1-report.md): the DEFAULT (no cookie) is now the real NOT-CONNECTED state —
//     the Connect buttons disabled and labelled "Needs the Xero app keys" / "Needs the Intuit app keys" while those keys are missing. The
//     pretend connection (accounting-1's fixture: Xero, "Pizza Kitchen Ltd", drafts on) shows only when the ? menu's Dev preview switch
//     "Pretend Xero is connected" is on (cookie `hg-accounting-preview=connected`; off by default).
//   • cookie `hg-accounting-preview`: `connected` = the pretend connection; `off` = the real behaviour (no keys → no section, as in
//     production); anything else or none (incl. reports-sales-1's old `on` and the preview's own Disconnect, `disconnected`) = not connected.
//   • The preview only stands in while NO program's keys are set; with real keys the real connection is read as usual.
//   • reports-one-1 (29 December 2026, docs/reports-one-1-report.md): two more Dev preview switches, only while "Pretend Xero is connected"
//     is on — cookie `hg-accounting-preview-trouble`: `failed` = "Pretend a day didn't send" (the latest finished day with sales shows
//     "! Needs attention" and the amber banner), `revoked` = "Pretend Xero is disconnected" (the red banner). In the preview the finished
//     days with sales read as sent as drafts (the fixture has drafts on), so the By day card's status column has something to show.
//   • 🔴 A production build never honours the cookie: accountingPreviewOn() is false whenever NODE_ENV is not 'development', and it needs
//     a real request (jobs and crons never see the preview). Checked by scripts/reports-sales-1.cjs (bundled with NODE_ENV=production).
import 'server-only'
import { cookieOf } from '@/lib/loyalty/gate'
import { configuredProviders, PROVIDERS, type ProviderId } from '@/lib/accounting/config'

export const ACCOUNTING_PREVIEW_COOKIE = 'hg-accounting-preview'
/** stamps-colour-1: the cookie value the Dev preview switch "Pretend Xero is connected" sets. */
export const PREVIEW_CONNECTED = 'connected'
type Req = { headers: { get(name: string): string | null } } | null | undefined

/** The preview's state for this request: null = no preview (production, no request, cookie `off`, or real keys are set). */
export function accountingPreviewState(req: Req): null | 'connected' | 'disconnected' {
  if (process.env.NODE_ENV !== 'development' || !req) return null
  const v = cookieOf(req, ACCOUNTING_PREVIEW_COOKIE)
  if (v === 'off') return null
  if (configuredProviders().length > 0) return null
  return v === PREVIEW_CONNECTED ? 'connected' : 'disconnected'   // stamps-colour-1: not connected unless "Pretend Xero is connected" is on
}
export const accountingPreviewOn = (req: Req): boolean => accountingPreviewState(req) !== null

/** reports-one-1: the cookie of the two "Pretend …" trouble switches. */
export const ACCOUNTING_TROUBLE_COOKIE = 'hg-accounting-preview-trouble'
/** reports-one-1: the pretend trouble — only with the pretend connection (dev server only, as above). */
export function accountingPreviewTrouble(req: Req): null | 'failed' | 'revoked' {
  if (accountingPreviewState(req) !== 'connected') return null
  const v = cookieOf(req, ACCOUNTING_TROUBLE_COOKIE)
  return v === 'failed' || v === 'revoked' ? v : null
}

/** Dev server only: the programs whose keys are missing (their Connect buttons are drawn disabled, "Needs the … app keys"). */
export function providersNeedingKeys(req: Req): ProviderId[] {
  if (process.env.NODE_ENV !== 'development' || !req || cookieOf(req, ACCOUNTING_PREVIEW_COOKIE) === 'off') return []
  const set = configuredProviders()
  return PROVIDERS.filter(p => !set.includes(p))
}

// ── accounting-1's fixture (scripts/archive/accounting-1-screens.cjs, the "connected" state) ─────────────────────────────────────────────
const acc = (id: string, code: string, name: string) => ({ id, label: `${code} · ${name}` })
const SALES = [acc('A200', '200', 'Sales'), acc('A260', '260', 'Other Revenue')]
const PAYABLE = [acc('ACRD', '612', 'Card reader clearing'), acc('ACSH', '611', 'Cash takings'), acc('ASTR', '610', 'Stripe clearing'), acc('AWLK', '613', 'Walk-up takings'), acc('A090', '090', 'Business Bank Account')]
const ALL = [...SALES, acc('ATIP', '820', 'Tips'), ...PAYABLE]
export const PREVIEW_CONNECTION = {
  provider: 'xero' as const, program: 'Xero', orgName: 'Pizza Kitchen Ltd', status: 'active' as const, pauseReason: null, pausePart: null, pausePartLabel: null,
  drafts: true, draftsAvailable: true, lastSent: { at: '2 Dec, 05:04', day: 'Tue 1 Dec', amount: '£604.50', reference: 'HG-20261201-SALES' }, failure: null,
  rows: [
    { row: 'sales', picked: 'A200', choices: ALL }, { row: 'delivery', picked: 'A200', choices: ALL }, { row: 'tips', picked: 'ATIP', choices: ALL },
    { row: 'online', picked: 'ASTR', choices: PAYABLE }, { row: 'cash', picked: 'ACSH', choices: PAYABLE }, { row: 'card', picked: 'ACRD', choices: PAYABLE },
    { row: 'unmarked', picked: 'AWLK', choices: PAYABLE },
  ],
  taxRows: [
    { key: 'none', rateMilli: null, picked: 'NONE', choices: [{ id: 'NONE', label: 'No VAT' }] },
    { key: 'taxable:20000', rateMilli: 20000, picked: 'OUTPUT2', choices: [{ id: 'OUTPUT2', label: '20% (VAT on Income)' }] },
  ],
  creatable: ['unmarked'], chartAt: '2026-12-02T05:04:00Z', stale: false,
  preview: true,
}
/** What get_accounting_history reads as the connection while the preview is on (start_day far back: every day counts). */
export const PREVIEW_HISTORY_CONN = { provider: 'xero' as const, org_name: 'Pizza Kitchen Ltd', status: 'active' as const, drafts: true, start_day: '2000-01-01' }
/** reports-one-1: the history's connection with the pretend trouble ("Pretend Xero is disconnected" → revoked). */
export const previewHistoryConn = (trouble: null | 'failed' | 'revoked') => ({ ...PREVIEW_HISTORY_CONN, status: trouble === 'revoked' ? 'revoked' as const : 'active' as const })

/** Settings › Accounting's page in the preview. */
export function previewAccountingPage(state: 'connected' | 'disconnected', planAllows: boolean, taxWord: string, needsKeys: ProviderId[], trouble: null | 'failed' | 'revoked' = null) {
  // reports-one-1: "Last sent" this morning at 05:04 (UTC — the fixture's truck is in London), for yesterday's sales
  const now = new Date(), y = new Date(now.getTime() - 86_400_000)
  const sentToday = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 5, 4))
  const sentAt = sentToday <= now ? sentToday : new Date(sentToday.getTime() - 86_400_000)
  const ymd = (sentToday <= now ? y : new Date(y.getTime() - 86_400_000)).toISOString().slice(0, 10)
  // The day it sent is worked out from that date, so "today 05:04" never sits next to the fixture's old "Tue 1 Dec" (the preview's words are English, like its £ amount)
  const day = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${ymd}T12:00:00Z`))
  const at = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'UTC' }).format(sentAt)
  const lastSent = { ...PREVIEW_CONNECTION.lastSent, at, day, reference: `HG-${ymd.replace(/-/g, '')}-SALES`, iso: sentAt.toISOString(), ymd }
  const base = { ...PREVIEW_CONNECTION, lastSent }
  const connection = state !== 'connected' ? null : trouble === 'revoked' ? { ...base, status: 'revoked' as const } : base
  return { available: true as const, providers: [...PROVIDERS], planAllows, taxWord, connection, needsKeys, preview: true }
}
