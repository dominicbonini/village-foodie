// lib/accounting/coding.ts — accounting-1 (25 December 2026, docs/accounting-1-report.md): WHICH ACCOUNT AND TAX CODE EACH PART OF A DAY
// GETS IN AN IMPORT FILE. A truck connected to the same program uses its own choices (Settings › Accounting, the mapping); otherwise the
// program's usual defaults for the country. Pure.
// ⚠️ The default tax names are each program's standard names as published for the country (Xero's UK names are the ones its own
// template uses); a truck whose books use other names picks them when it connects, or renames in the file. Listed in the report.
import type { Coding } from '@/lib/accounting/files'
import type { Line, Part, Treatment } from '@/lib/accounting/model'

/** The mapping saved for a connection: an account per part and payment type, a tax code per treatment/rate. */
export interface MappedRef { id: string; code?: string | null; name: string; rateMilli?: number | null }
export interface Mapping {
  accounts?: Partial<Record<'sales' | 'delivery' | 'tips' | 'online' | 'cash' | 'card' | 'unmarked', MappedRef>>
  /** key: 'none' | 'zero' | 'exempt' | `taxable:${rateMilli}` */
  tax?: Record<string, MappedRef>
}
export const taxKey = (l: Pick<Line, 'treatment' | 'rateMilli'>): string => (l.treatment === 'taxable' ? `taxable:${l.rateMilli ?? 0}` : l.treatment)

const XERO_TAX: Record<string, (t: Treatment, rate: number | null) => string> = {
  GB: (t, r) => t === 'taxable' ? `${(r ?? 0) / 1000}% (VAT on Income)` : t === 'zero' ? 'Zero Rated Income' : t === 'exempt' ? 'Exempt Income' : 'No VAT',
  AU: (t) => (t === 'taxable' ? 'GST on Income' : 'GST Free Income'),
  NZ: (t) => (t === 'taxable' ? 'GST on Income' : t === 'zero' ? 'Zero Rated' : 'No GST'),
}
const xeroTaxName = (country: string, t: Treatment, rate: number | null) =>
  (XERO_TAX[country] ?? ((tt: Treatment) => (tt === 'taxable' ? 'Tax on Sales' : 'Tax Exempt')))(t, rate)

const accountOf = (m: Mapping | null | undefined, part: Part) => {
  const k = part === 'service' ? 'sales' : part
  const a = m?.accounts?.[k as 'sales' | 'delivery' | 'tips']
  return a ? (a.code || a.name) : null
}

export function xeroCoding(country: string, mapping?: Mapping | null): Coding {
  return {
    account: part => accountOf(mapping, part) ?? (part === 'tips' ? '260' : '200'),
    tax: l => mapping?.tax?.[taxKey(l)]?.name ?? xeroTaxName(country, l.treatment, l.rateMilli),
  }
}
/** QuickBooks maps the file's VAT column to its own codes at import ("just add the VAT rate"): the rate, or the truck's code name. */
export function quickBooksCoding(mapping?: Mapping | null): Coding {
  return {
    account: part => accountOf(mapping, part) ?? '',
    tax: l => mapping?.tax?.[taxKey(l)]?.name ?? (l.treatment === 'taxable' ? `${(l.rateMilli ?? 0) / 1000}%` : l.treatment === 'zero' ? '0%' : l.treatment === 'exempt' ? 'Exempt' : 'No VAT'),
  }
}
/** Sage Accounting's usual sales ledger accounts: 4000 sales (and delivery), 4900 other income (tips, service charge). */
export const sageLedger = (part: Part): string => (part === 'tips' || part === 'service' ? '4900' : '4000')
