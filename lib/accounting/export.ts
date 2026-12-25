// lib/accounting/export.ts — accounting-1 (25 December 2026, docs/accounting-1-report.md): Manage › Reports › "Download for your accounting
// software" — the four files, built on the server (it alone reads the payment ledger) from the frozen days (lib/accounting/close.ts).
// Every plan. Downloading closes the complete days in the range — a day in a file is a day summarised, so a later refund or edit to one of its
// orders goes in an adjustment on its own day, exactly as for the direct connection.
import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { closeDays, hasSalesIn, type TruckBooks } from '@/lib/accounting/close'
import { supabaseCloseStore } from '@/lib/accounting/store'
import { accountantFile, quickBooksFile, sageFileSafe, xeroFile, QB_MAX_DAYS, type FileFormat, type FileWords, type DateOrder } from '@/lib/accounting/files'
import { quickBooksCoding, sageLedger, xeroCoding, type Mapping } from '@/lib/accounting/coding'
import { addDays, PAY_TYPES, type DaySummary } from '@/lib/accounting/model'
import { countrySettingsForTruck } from '@/lib/country-settings'
import { moneyFormatOf } from '@/lib/country-settings-types'
import { formatMinor } from '@/lib/money-format'
import { loadChargeRules } from '@/lib/order-charge-rules'
import { truckTimeSettings } from '@/lib/truck-time'
import { localeForTruck } from '@/lib/i18n/server-locale'
import { translatorFor } from '@/lib/i18n/translator'
import '@/lib/i18n/catalog/manageReports'

export const MAX_FILE_DAYS = 366
type TruckRow = { id: string; country?: string | null; timezone?: string | null; currency?: string | null; tax_rate_milli?: number | null } & Record<string, unknown>

import { quickBooksHidden, sageOffered } from '@/lib/accounting/offer'
export { quickBooksHidden, sageOffered }

export async function truckBooks(truck: TruckRow): Promise<TruckBooks & { country: string; dateOrder: DateOrder; locale: string; fmt: { currency: string; locale: string } }> {
  const cs = await countrySettingsForTruck(truck)
  const time = await truckTimeSettings(truck)
  const rules = await loadChargeRules(truck as never)
  const fmt = moneyFormatOf(cs)
  return {
    id: truck.id, currency: cs.menuCurrency ?? cs.currency, timeZone: time.timeZone,
    rule: { inclusive: rules.taxInclusive, rateMilli: rules.taxRateMilli ?? null },
    country: cs.countryCode, dateOrder: time.dateOrder, locale: await localeForTruck(truck), fmt,
  }
}

export function fileWords(locale: string, fmt: { currency: string; locale: string }): FileWords {
  const t = translatorFor(locale, 'manageReports')
  const rate = (m: number | null) => (m === null ? t('accounting.noRate') : `${(m / 1000).toLocaleString(locale)}%`)
  return {
    part: p => t(`accounting.part.${p}`),
    paidLine: (p) => t('accounting.paid', { list: PAY_TYPES.filter(k => p[k] !== 0).map(k => `${t(`accounting.pay.${k}`)} ${formatMinor(p[k], fmt)}`).join(' · ') }),
    header: k => t(`accounting.col.${k}`),
    rateHeader: (kind, m) => t(`accounting.rateCol.${kind}`, { rate: rate(m) }),
    yes: t('accounting.yes'), noEvent: t('accounting.noEvent'), creditNote: t('accounting.creditNote'), extraInvoice: t('accounting.extraInvoice'),
  }
}

/** Which buttons the screen shows — and, given a range, whether it has any sales (accounting-1 review: "No sales in these dates." instead
 *  of the buttons when not). A range the files would refuse anyway (malformed, back to front, over a year) answers hasSales: true, so the
 *  buttons stay and the download explains the refusal. Nothing is closed by asking. */
export async function accountingOffer(db: SupabaseClient, truck: TruckRow, from?: string, to?: string): Promise<{ quickbooks: boolean; sage: boolean; hasSales?: boolean }> {
  const offer = { quickbooks: !quickBooksHidden(truck, (await loadChargeRules(truck as never)).taxRateMilli), sage: sageOffered(truck) }
  if (from === undefined || to === undefined) return offer
  const ymd = /^\d{4}-\d{2}-\d{2}$/
  if (!ymd.test(from) || !ymd.test(to) || from > to || addDays(from, MAX_FILE_DAYS) <= to) return { ...offer, hasSales: true }
  return { ...offer, hasSales: await hasSalesIn(supabaseCloseStore(db), await truckBooks(truck), from, to) }
}

export type FileAnswer =
  | { ok: true; filename: string; csv: string; days: number; note: 'xero' | 'quickbooks' | 'sage' | null }
  | { ok: false; reason: 'bad_range' | 'too_long' | 'no_days' | 'qb_hidden' | 'qb_too_many' | 'sage_country' | 'sage_rate'; rate?: string }

export async function accountingFile(db: SupabaseClient, truck: TruckRow, format: FileFormat, from: string, to: string, now = new Date()): Promise<FileAnswer> {
  const ymd = /^\d{4}-\d{2}-\d{2}$/
  if (!ymd.test(from) || !ymd.test(to) || from > to) return { ok: false, reason: 'bad_range' }
  let n = 0
  for (let d = from; d <= to && n <= MAX_FILE_DAYS; d = addDays(d, 1)) n++
  if (n > MAX_FILE_DAYS) return { ok: false, reason: 'too_long' }
  if (format === 'quickbooks' && quickBooksHidden(truck, (await loadChargeRules(truck as never)).taxRateMilli)) return { ok: false, reason: 'qb_hidden' }
  if (format === 'quickbooks' && n > QB_MAX_DAYS) return { ok: false, reason: 'qb_too_many' }
  if (format === 'sage' && !sageOffered(truck)) return { ok: false, reason: 'sage_country' }
  const books = await truckBooks(truck)
  const days: DaySummary[] = (await closeDays(supabaseCloseStore(db), books, from, to, now)).map(d => d.summary)
  if (!days.length) return { ok: false, reason: 'no_days' }
  const w = fileWords(books.locale, books.fmt)
  // the truck's own codes when it is connected to this program
  let mapping: Mapping | null = null
  if (format === 'xero' || format === 'quickbooks') {
    const { data } = await db.from('accounting_connections').select('provider, mapping').eq('truck_id', truck.id).maybeSingle()
    if (data && data.provider === format) mapping = data.mapping as Mapping
  }
  const name = (kind: string) => `hatchgrab-${kind}-${from}-to-${to}.csv`
  if (format === 'xero') return { ok: true, filename: name('xero'), csv: xeroFile(days, xeroCoding(books.country, mapping), w, books.dateOrder), days: days.length, note: 'xero' }
  if (format === 'quickbooks') {
    const r = quickBooksFile(days, quickBooksCoding(mapping), w, books.dateOrder, books.country === 'US')
    if (!r.ok) return { ok: false, reason: 'qb_too_many' }
    return { ok: true, filename: name('quickbooks'), csv: r.csv, days: days.length, note: 'quickbooks' }
  }
  if (format === 'sage') {
    const r = sageFileSafe(days, books.country, sageLedger, w)
    if (!r.ok) return r.reason === 'rate' ? { ok: false, reason: 'sage_rate', rate: r.rateMilli == null ? '' : `${(r.rateMilli / 1000).toLocaleString(books.locale)}%` } : { ok: false, reason: 'sage_country' }
    return { ok: true, filename: name('sage'), csv: r.csv, days: days.length, note: 'sage' }
  }
  return { ok: true, filename: name('daily-summary'), csv: accountantFile(days, w, n2 => n2), days: days.length, note: null }
}
