// lib/accounting/files.ts — accounting-1 (25 December 2026, docs/accounting-1-report.md): THE IMPORT FILES — Xero, QuickBooks, Sage and
// "For your accountant" — built from the frozen daily summaries (lib/accounting/model.ts), and the column rules each must keep (Step 0 of
// the report: what each program's own help page says).
//
// PURE: no database, no clock. lib/accounting/export.ts loads (and closes) the days and calls these; the harness validates every file
// with `validate*` below.
//   XERO        the sales invoice CSV template (*ContactName … BrandingTheme). One invoice per day, one row per line; a credit note is the
//               same rows with NEGATIVE unit amounts (Xero imports a negative total as a credit note). Amounts tax-exclusive with the stored
//               tax in TaxAmount. Payments can't be imported → the payment split goes in the first line's description.
//               ⚠️ NOT CHECKED against Xero's own help page (it needs a Xero login); built from the published template (Q4 = A).
//   QUICKBOOKS  QuickBooks Online's invoice import: invoices only — no negative amounts and no credit notes (Intuit: "You can't add negative
//               charges, such as discounts or credit notes"), at most 100 invoices and 1,000 rows a file. A US truck with sales tax set up
//               can't import at all (the button is hidden there, Q2 = B). UK: an item tax code per row (the VAT rate) and its VAT amount.
//               The payment split goes in the Memo.
//   SAGE        Sage Accounting (UK) sales quick entries: one row per entry (no multi-line invoice) — so one entry per part of the day,
//               references HG-YYYYMMDD-SALES-1, -2…; Type "Invoice" / "Cr Note"; customer reference HATCHGRAB (≤ 10 characters, must
//               exist); Reference ≤ 25 and unique; Details: only the first 25 characters are imported; VAT Rate one of Standard / Zero Rated
//               / Lower Rate / Exempt / No VAT; DD-MM-YYYY; no foreign currency. A different column set when not VAT registered. GB and IE
//               trucks only (Q3 = A). The payment split stays in the accountant's file.
//   ACCOUNTANT  one human-readable row per day: everything in the daily summary, in the truck's language.
import { csvAmount, csvCell, CSV_BOM } from '@/lib/accounts/csv'
import { minorDigits } from '@/lib/money-format'
import { PAY_TYPES, type DaySummary, type Doc, type Line, type Part, type Payments, type Treatment } from '@/lib/accounting/model'

export type FileFormat = 'xero' | 'quickbooks' | 'sage' | 'accountant'
export const CONTACT_NAME = 'HatchGrab daily sales'
export const SAGE_CUSTOMER_REF = 'HATCHGRAB'
export const QB_MAX_INVOICES = 100
export const QB_MAX_ROWS = 1000
export const QB_MAX_DAYS = 100

/** The words a file needs, in the truck's language (manageReports.accounting.*). Column headers of Xero / QuickBooks / Sage stay the
 *  programs' own (English) names — they are field names, not words. */
export interface FileWords {
  part: (p: Part) => string
  /** "Paid: online card £1.00 · cash £2.00 …" — the split, for formats that can't carry payments. */
  paidLine: (p: Payments, currency: string) => string
  /** The accountant file's headers and cell words. */
  header: (key: AccountantColumn) => string
  rateHeader: (kind: 'net' | 'tax' | 'adjNet' | 'adjTax', rateMilli: number | null) => string
  yes: string
  /** An order with no event (a walk-up on a day with none). */
  noEvent: string
  creditNote: string
  extraInvoice: string
}

/** How a part at a treatment and rate is coded in a program: its account and its tax code. */
export interface Coding {
  account: (part: Part) => string
  tax: (l: Pick<Line, 'treatment' | 'rateMilli'>) => string | null
}

export type DateOrder = 'dmy' | 'mdy'
const ymd = (day: string) => { const [y, m, d] = day.split('-'); return { y, m, d } }
export const dateFor = (day: string, order: DateOrder, sep = '/') => { const { y, m, d } = ymd(day); return order === 'mdy' ? `${m}${sep}${d}${sep}${y}` : `${d}${sep}${m}${sep}${y}` }
const row = (cells: readonly (string | number | null | undefined)[]) => cells.map(c => csvCell(c ?? '')).join(',')
const file = (header: readonly string[], rows: readonly (readonly (string | number | null | undefined)[])[], bom = true) =>
  (bom ? CSV_BOM : '') + [row(header), ...rows.map(row)].join('\r\n') + '\r\n'
const docsOf = (days: readonly DaySummary[]) => days.flatMap(d => [d.sales, d.adjustment].filter(x => x && x.totalMinor !== 0).map(doc => ({ day: d, doc: doc as Doc })))
const rateText = (milli: number | null) => (milli === null ? '' : `${(milli / 1000).toFixed(3).replace(/\.?0+$/, '')}%`)

// ── XERO ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
export const XERO_COLUMNS = ['*ContactName', 'EmailAddress', 'POAddressLine1', 'POAddressLine2', 'POAddressLine3', 'POAddressLine4', 'POCity', 'PORegion',
  'POPostalCode', 'POCountry', '*InvoiceNumber', 'Reference', '*InvoiceDate', '*DueDate', 'Total', 'InventoryItemCode', '*Description', '*Quantity',
  '*UnitAmount', 'Discount', '*AccountCode', '*TaxType', 'TaxAmount', 'TrackingName1', 'TrackingOption1', 'TrackingName2', 'TrackingOption2', 'Currency',
  'BrandingTheme'] as const

export function xeroFile(days: readonly DaySummary[], c: Coding, w: FileWords, order: DateOrder): string {
  const rows: string[][] = []
  for (const { day, doc } of docsOf(days)) {
    const sign = doc.kind === 'adjustment' && doc.credit ? -1 : 1
    const date = dateFor(day.day, order)
    doc.lines.forEach((l, i) => {
      const cell: Record<string, string> = {}
      cell['*ContactName'] = CONTACT_NAME
      cell['*InvoiceNumber'] = doc.reference
      cell['Reference'] = doc.reference
      cell['*InvoiceDate'] = date; cell['*DueDate'] = date
      const desc = [w.part(l.part), rateText(l.treatment === 'none' ? null : l.rateMilli)].filter(Boolean).join(' ')
      cell['*Description'] = i === 0 ? `${desc} — ${w.paidLine(doc.payments, day.currency)}` : desc
      cell['*Quantity'] = '1'
      cell['*UnitAmount'] = csvAmount(sign * l.netMinor, day.currency)
      cell['*AccountCode'] = c.account(l.part)
      cell['*TaxType'] = c.tax(l) ?? ''
      cell['TaxAmount'] = csvAmount(sign * l.taxMinor, day.currency)
      cell['Currency'] = day.currency
      rows.push(XERO_COLUMNS.map(k => cell[k] ?? ''))
    })
  }
  return file(XERO_COLUMNS, rows)
}

// ── QUICKBOOKS ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
export const QB_COLUMNS_UK = ['InvoiceNo', 'Customer', 'InvoiceDate', 'DueDate', 'Memo', 'Item(Product/Service)', 'ItemDescription', 'ItemQuantity', 'ItemRate',
  'ItemAmount', 'ItemTaxCode', 'ItemTaxAmount', 'Currency'] as const
export const QB_COLUMNS_US = ['InvoiceNo', 'Customer', 'InvoiceDate', 'DueDate', 'Memo', 'Item(Product/Service)', 'ItemDescription', 'ItemQuantity', 'ItemRate',
  'ItemAmount', 'Currency'] as const

/** A positive document's lines with no amount below zero (QuickBooks refuses negative charges): a negative line is folded into the
 *  largest line of the same document, so the invoice keeps its total. */
function noNegative(lines: readonly Line[]): Line[] {
  const out = lines.map(l => ({ ...l }))
  for (const neg of out.filter(l => l.grossMinor < 0)) {
    const big = out.filter(l => l.grossMinor > 0).sort((a, b) => b.grossMinor - a.grossMinor)[0]
    if (!big) break
    big.grossMinor += neg.grossMinor; big.netMinor += neg.netMinor; big.taxMinor += neg.taxMinor
    neg.grossMinor = 0; neg.netMinor = 0; neg.taxMinor = 0
  }
  return out.filter(l => l.grossMinor !== 0 || l.taxMinor !== 0)
}

export type QbResult = { ok: true; csv: string; invoices: number; rows: number; creditNotesLeftOut: number } | { ok: false; reason: 'too_many_days' | 'too_many_rows' }

export function quickBooksFile(days: readonly DaySummary[], c: Coding, w: FileWords, order: DateOrder, us: boolean): QbResult {
  if (days.length > QB_MAX_DAYS) return { ok: false, reason: 'too_many_days' }
  const cols = us ? QB_COLUMNS_US : QB_COLUMNS_UK
  const rows: string[][] = []
  let invoices = 0, credit = 0
  for (const { day, doc } of docsOf(days)) {
    if (doc.kind === 'adjustment' && doc.credit) { credit++; continue }
    invoices++
    const date = dateFor(day.day, order)
    noNegative(doc.lines).forEach((l, i) => {
      const cell: Record<string, string> = {
        InvoiceNo: doc.reference, Customer: CONTACT_NAME, InvoiceDate: date, DueDate: date,
        Memo: i === 0 ? w.paidLine(doc.payments, day.currency) : '',
        'Item(Product/Service)': w.part(l.part), ItemDescription: [w.part(l.part), rateText(l.treatment === 'none' ? null : l.rateMilli)].filter(Boolean).join(' '),
        ItemQuantity: '1', ItemRate: csvAmount(us ? l.grossMinor : l.netMinor, day.currency), ItemAmount: csvAmount(us ? l.grossMinor : l.netMinor, day.currency),
        ItemTaxCode: c.tax(l) ?? '', ItemTaxAmount: csvAmount(l.taxMinor, day.currency), Currency: day.currency,
      }
      rows.push(cols.map(k => cell[k] ?? ''))
    })
  }
  if (invoices > QB_MAX_INVOICES) return { ok: false, reason: 'too_many_days' }
  if (rows.length > QB_MAX_ROWS) return { ok: false, reason: 'too_many_rows' }
  return { ok: true, csv: file(cols, rows), invoices, rows: rows.length, creditNotesLeftOut: credit }
}

// ── SAGE ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────
export const SAGE_COLUMNS_VAT = ['Type', 'Customer Reference', 'Date', 'Customer name', 'Reference', 'Ledger Account', 'Details', 'Net', 'VAT Rate', 'VAT', 'Total',
  'Analysis Type 1', 'Analysis Type 2', 'Analysis Type 3'] as const
export const SAGE_COLUMNS_NO_VAT = ['Type', 'Customer Reference', 'Date', 'Customer name', 'Reference', 'Ledger Account', 'Details', 'Total',
  'Analysis Type 1', 'Analysis Type 2', 'Analysis Type 3'] as const
export const SAGE_VAT_RATES = ['Standard', 'Zero Rated', 'Lower Rate', 'Exempt', 'No VAT'] as const
export type SageVatRate = (typeof SAGE_VAT_RATES)[number]
/** The UK format's VAT words for a country's rates: the standard rate → Standard, its one lower rate → Lower Rate. */
export const SAGE_RATES: Record<string, { standard: number; lower: number[] }> = { GB: { standard: 20000, lower: [5000] }, IE: { standard: 23000, lower: [13500] } }
export const SAGE_COUNTRIES = Object.keys(SAGE_RATES)

export function sageVatRate(country: string, l: Pick<Line, 'treatment' | 'rateMilli'>): SageVatRate | null {
  if (l.treatment === 'none') return 'No VAT'
  if (l.treatment === 'exempt') return 'Exempt'
  if (l.treatment === 'zero') return 'Zero Rated'
  const r = SAGE_RATES[country]
  if (!r || l.rateMilli === null) return null
  if (l.rateMilli === r.standard) return 'Standard'
  if (r.lower.includes(l.rateMilli)) return 'Lower Rate'
  return null
}
/** First 25 characters (Sage imports no more), cut on a character boundary. */
export const sageDetails = (s: string) => [...s].slice(0, 25).join('')

export type SageResult = { ok: true; csv: string; registered: boolean } | { ok: false; reason: 'country' | 'rate'; rateMilli?: number | null }

export function sageFile(days: readonly DaySummary[], country: string, ledger: (part: Part) => string, w: FileWords): SageResult {
  if (!SAGE_COUNTRIES.includes(country)) return { ok: false, reason: 'country' }
  const docs = docsOf(days)
  const registered = docs.some(({ doc }) => doc.lines.some(l => l.treatment !== 'none'))
  const cols = registered ? SAGE_COLUMNS_VAT : SAGE_COLUMNS_NO_VAT
  const rows: string[][] = []
  for (const { day, doc } of docs) {
    const type = doc.kind === 'adjustment' && doc.credit ? 'Cr Note' : 'Invoice'
    // one entry per line; a negative line (an adjustment that moved money between rates) is folded so every entry is positive
    noNegative(doc.lines).forEach((l, i) => {
      const vat = sageVatRate(country, l)
      if (registered && !vat) throw Object.assign(new Error('sage rate'), { sageRate: l.rateMilli })
      const cell: Record<string, string> = {
        Type: type, 'Customer Reference': SAGE_CUSTOMER_REF, Date: dateFor(day.day, 'dmy', '-'), 'Customer name': CONTACT_NAME,
        Reference: `${doc.reference}-${i + 1}`, 'Ledger Account': ledger(l.part),
        Details: sageDetails([w.part(l.part), rateText(l.treatment === 'none' ? null : l.rateMilli)].filter(Boolean).join(' ')),
        Net: csvAmount(l.netMinor, day.currency), 'VAT Rate': vat ?? 'No VAT', VAT: csvAmount(l.taxMinor, day.currency), Total: csvAmount(l.grossMinor, day.currency),
      }
      rows.push(cols.map(k => cell[k] ?? ''))
    })
  }
  return { ok: true, csv: file(cols, rows), registered }
}
export function sageFileSafe(days: readonly DaySummary[], country: string, ledger: (part: Part) => string, w: FileWords): SageResult {
  try { return sageFile(days, country, ledger, w) } catch (e) {
    const r = (e as { sageRate?: number | null }).sageRate
    if (r !== undefined) return { ok: false, reason: 'rate', rateMilli: r }
    throw e
  }
}

// ── FOR YOUR ACCOUNTANT ────────────────────────────────────────────────────────────────────────────────────────────────────────────
export const ACCOUNTANT_COLUMNS = ['date', 'reference', 'orders', 'onlineOrders', 'walkupOrders', 'currency', 'grossSales', 'netSales', 'tax', 'delivery', 'tips',
  'service', 'freeDishes', 'freeDishValue', 'moneyOff', 'promo', 'paidOnline', 'paidCash', 'paidCard', 'notMarked', 'estimatedTax', 'events',
  'adjReference', 'adjType', 'adjNet', 'adjTax', 'adjTotal', 'adjOnline', 'adjCash', 'adjCard', 'adjNotMarked', 'refundsToday'] as const
export type AccountantColumn = (typeof ACCOUNTANT_COLUMNS)[number]

const partSum = (lines: readonly Line[], part: Part) => lines.filter(l => l.part === part).reduce((s, l) => s + l.grossMinor, 0)
const allRates = (days: readonly DaySummary[]) => {
  const m = new Map<string, number | null>()
  for (const d of days) for (const doc of [d.sales, d.adjustment]) for (const l of doc?.lines ?? []) if (l.part === 'sales' || l.part === 'delivery') m.set(String(l.treatment === 'none' ? 'none' : l.rateMilli), l.treatment === 'none' ? null : l.rateMilli)
  return [...m.values()].sort((a, b) => (a ?? -1) - (b ?? -1))
}

export function accountantFile(days: readonly DaySummary[], w: FileWords, eventName: (name: string) => string): string {
  const rates = allRates(days)
  const perRate = rates.length > 1
  const header = [...ACCOUNTANT_COLUMNS.map(k => w.header(k)), ...(perRate ? rates.flatMap(r => [w.rateHeader('net', r), w.rateHeader('tax', r), w.rateHeader('adjNet', r), w.rateHeader('adjTax', r)]) : [])]
  const rows = days.map(d => {
    const s = d.sales, a = d.adjustment, cur = d.currency
    const amt = (n: number) => csvAmount(n, cur)
    const sign = a?.credit ? -1 : 1
    const base: (string | number)[] = [
      d.day, s.totalMinor !== 0 ? s.reference : '', d.audit.orders, d.audit.online.orders, d.audit.walkup.orders, cur,
      amt(s.totalMinor), amt(s.lines.reduce((x, l) => x + l.netMinor, 0)), amt(s.lines.reduce((x, l) => x + l.taxMinor, 0)),
      amt(partSum(s.lines, 'delivery')), amt(partSum(s.lines, 'tips')), amt(partSum(s.lines, 'service')),
      d.audit.freeDishes, amt(d.audit.freeDishValueMinor), amt(d.audit.moneyOffMinor), amt(d.audit.promoMinor),
      amt(s.payments.online), amt(s.payments.cash), amt(s.payments.card), amt(s.payments.unmarked),
      d.audit.estimatedTax ? w.yes : '', d.audit.events.map(e => `${e.name ? eventName(e.name) : w.noEvent} (${e.orders} · ${amt(e.grossMinor)})`).join('; '),
      a ? a.reference : '', a ? (a.credit ? w.creditNote : w.extraInvoice) : '',
      a ? amt(sign * a.lines.reduce((x, l) => x + l.netMinor, 0)) : '', a ? amt(sign * a.lines.reduce((x, l) => x + l.taxMinor, 0)) : '', a ? amt(sign * a.totalMinor) : '',
      ...(a ? PAY_TYPES.map(t => amt(sign * a.payments[t])) : ['', '', '', '']), amt(d.audit.refundsMinor),
    ]
    if (!perRate) return base
    const cell = (doc: Doc | null, r: number | null, k: 'netMinor' | 'taxMinor', sg = 1) => amt(sg * (doc?.lines ?? []).filter(l => (l.part === 'sales' || l.part === 'delivery') && (l.treatment === 'none' ? null : l.rateMilli) === r).reduce((x, l) => x + l[k], 0))
    return [...base, ...rates.flatMap(r => [cell(s, r, 'netMinor'), cell(s, r, 'taxMinor'), cell(a, r, 'netMinor', sign), cell(a, r, 'taxMinor', sign)])]
  })
  return file(header, rows)
}

// ── THE COLUMN RULES (Step 0), CHECKED ─────────────────────────────────────────────────────────────────────────────────────────────
/** Parse our own CSV back (RFC 4180, a BOM allowed). */
export function parseCsv(text: string): string[][] {
  const s = text.replace(/^\uFEFF/, '')
  const out: string[][] = []
  let rowCells: string[] = [], cell = '', q = false
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]
    if (q) { if (ch === '"') { if (s[i + 1] === '"') { cell += '"'; i++ } else q = false } else cell += ch; continue }
    if (ch === '"') q = true
    else if (ch === ',') { rowCells.push(cell); cell = '' }
    else if (ch === '\r') { /* CRLF */ }
    else if (ch === '\n') { rowCells.push(cell); out.push(rowCells); rowCells = []; cell = '' }
    else cell += ch
  }
  if (cell || rowCells.length) { rowCells.push(cell); out.push(rowCells) }
  return out
}
const num = (s: string) => (/^-?\d+(\.\d+)?$/.test(s) ? Number(s) : NaN)

export function validateXero(csv: string): string[] {
  const p = parseCsv(csv), problems: string[] = []
  if (p[0]?.join(',') !== XERO_COLUMNS.join(',')) problems.push('header is not the Xero template')
  const req = XERO_COLUMNS.map((c, i) => [c, i] as const).filter(([c]) => c.startsWith('*'))
  const totals = new Map<string, number>()
  p.slice(1).forEach((r, n) => {
    if (r.length !== XERO_COLUMNS.length) problems.push(`row ${n + 2}: ${r.length} cells`)
    for (const [c, i] of req) if (!r[i]) problems.push(`row ${n + 2}: ${c} empty`)
    if (Number.isNaN(num(r[18])) || Number.isNaN(num(r[22]))) problems.push(`row ${n + 2}: amount not a number`)
    totals.set(r[10], (totals.get(r[10]) ?? 0) + num(r[18]) + num(r[22]))
  })
  for (const [inv, t] of totals) { if (/-ADJ/.test(inv) ? false : t < 0) problems.push(`${inv}: a sales invoice with a negative total`) }
  return problems
}
export function validateQuickBooks(csv: string, us: boolean): string[] {
  const cols = us ? QB_COLUMNS_US : QB_COLUMNS_UK
  const p = parseCsv(csv), problems: string[] = []
  if (p[0]?.join(',') !== cols.join(',')) problems.push('header is not the QuickBooks layout')
  const rows = p.slice(1)
  if (rows.length > QB_MAX_ROWS) problems.push(`more than ${QB_MAX_ROWS} rows`)
  const invoices = new Set(rows.map(r => r[0]))
  if (invoices.size > QB_MAX_INVOICES) problems.push(`more than ${QB_MAX_INVOICES} invoices`)
  const amtCol = cols.indexOf('ItemAmount'), taxCol = cols.indexOf('ItemTaxAmount' as never)
  rows.forEach((r, n) => {
    for (const k of ['InvoiceNo', 'Customer', 'InvoiceDate', 'DueDate', 'ItemAmount'] as const) if (!r[cols.indexOf(k as never)]) problems.push(`row ${n + 2}: ${k} empty`)
    if (!us && !r[cols.indexOf('ItemTaxCode' as never)]) problems.push(`row ${n + 2}: ItemTaxCode empty`)
    const a = num(r[amtCol]); if (Number.isNaN(a) || a < 0) problems.push(`row ${n + 2}: a negative or missing amount`)
    if (taxCol >= 0) { const t = num(r[taxCol]); if (Number.isNaN(t) || t < 0) problems.push(`row ${n + 2}: a negative VAT amount`) }
    if (/-ADJ/.test(r[0]) && rows.some(x => x[0] === r[0] && num(x[amtCol]) < 0)) problems.push(`row ${n + 2}: a credit note`)
  })
  return problems
}
export function validateSage(csv: string, registered: boolean): string[] {
  const cols = registered ? SAGE_COLUMNS_VAT : SAGE_COLUMNS_NO_VAT
  const p = parseCsv(csv), problems: string[] = []
  if (p[0]?.join(',') !== cols.join(',')) problems.push('header is not the Sage quick entry layout')
  const seen = new Set<string>()
  const at = (r: string[], k: string) => r[cols.indexOf(k as never)]
  const money = (s: string) => /^\d{1,8}(\.\d{1,2})?$/.test(s)
  p.slice(1).forEach((r, n) => {
    const where = `row ${n + 2}`
    if (!['Invoice', 'Cr Note'].includes(at(r, 'Type'))) problems.push(`${where}: Type`)
    const ref = at(r, 'Customer Reference'); if (!ref || ref.length > 10) problems.push(`${where}: Customer Reference`)
    if (!/^\d{2}-\d{2}-\d{4}$/.test(at(r, 'Date'))) problems.push(`${where}: Date not DD-MM-YYYY`)
    if ((at(r, 'Customer name') ?? '').length > 50) problems.push(`${where}: Customer name`)
    const reference = at(r, 'Reference'); if (!reference || reference.length > 25) problems.push(`${where}: Reference length`)
    if (seen.has(reference)) problems.push(`${where}: Reference not unique`); seen.add(reference)
    if (!/^\d{1,8}$/.test(at(r, 'Ledger Account'))) problems.push(`${where}: Ledger Account`)
    if ([...(at(r, 'Details') ?? '')].length > 25) problems.push(`${where}: Details over 25 characters`)
    if (registered) {
      for (const k of ['Net', 'VAT', 'Total']) if (!money(at(r, k))) problems.push(`${where}: ${k} not a positive amount`)
      if (!SAGE_VAT_RATES.includes(at(r, 'VAT Rate') as SageVatRate)) problems.push(`${where}: VAT Rate`)
      if (Math.round((num(at(r, 'Net')) + num(at(r, 'VAT'))) * 100) !== Math.round(num(at(r, 'Total')) * 100)) problems.push(`${where}: Net + VAT ≠ Total`)
    } else if (!money(at(r, 'Total'))) problems.push(`${where}: Total not a positive amount`)
  })
  return problems
}
/** Minor units of a currency, for checks. */
export const toMinorOf = (s: string, currency: string) => Math.round(Number(s) * 10 ** minorDigits(currency))
export type { Treatment }
