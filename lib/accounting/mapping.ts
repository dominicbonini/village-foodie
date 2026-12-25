// lib/accounting/mapping.ts — accounting-1 (25 December 2026, docs/accounting-1-report.md): "WHERE EACH PART GOES" — the defaults picked for
// a new connection, and the check before every posting. Pure.
//   • Defaults: Food and drink sales → Xero's 200 Sales (else an income account named Sales, else the first income account); Delivery
//     charges → the same; Tips → an account named Tips; the four payment types → Stripe clearing / Cash takings / Card reader clearing /
//     Walk-up takings when they exist (in the truck's language or English) — "Create these for me" makes the missing ones. Tax: per rate the
//     truck sells at, the program's active sales rate at exactly that percentage; no tax → its 0 % "no VAT" rate.
//   • The check: every account and tax code a document needs must still exist, be active (and take payments, for a payment type), and a
//     tax code must still be at the rate it was picked for. Otherwise posting PAUSES with the part named — never another account instead.
import type { Chart, RemoteAccount, RemoteTax } from '@/lib/accounting/providers/types'
import type { Mapping, MappedRef } from '@/lib/accounting/coding'
import { taxKey } from '@/lib/accounting/coding'
import { PAY_TYPES, type Doc } from '@/lib/accounting/model'

export type AccountRow = 'sales' | 'delivery' | 'tips' | 'online' | 'cash' | 'card' | 'unmarked'
export const ACCOUNT_ROWS: readonly AccountRow[] = ['sales', 'delivery', 'tips', 'online', 'cash', 'card', 'unmarked']
export const PAYMENT_ROWS: readonly AccountRow[] = ['online', 'cash', 'card', 'unmarked']
/** The accounts "Create these for me" makes, by row. */
export const CREATED: Partial<Record<AccountRow, 'clearing' | 'tips'>> = { online: 'clearing', card: 'clearing', cash: 'clearing', unmarked: 'clearing', tips: 'tips' }
export const ENGLISH_NAMES: Partial<Record<AccountRow, string>> = { online: 'Stripe clearing', card: 'Card reader clearing', cash: 'Cash takings', unmarked: 'Walk-up takings', tips: 'Tips' }

const ref = (a: RemoteAccount): MappedRef => ({ id: a.id, code: a.code, name: a.name })
const tref = (t: RemoteTax): MappedRef => ({ id: t.id, name: t.name, rateMilli: t.rateMilli })
const named = (accounts: RemoteAccount[], names: string[]) => accounts.find(a => a.active && names.some(n => a.name.trim().toLowerCase() === n.trim().toLowerCase()))

/** The tax keys a truck needs: 'none' always; each rate it sells at (its own and its dishes'). */
export function taxKeysFor(rates: readonly (number | null)[]): string[] {
  const out = new Set<string>(['none'])
  for (const r of rates) { if (r === null || r === undefined) continue; out.add(r === 0 ? 'zero' : `taxable:${r}`) }
  return [...out]
}

export function defaultMapping(chart: Chart, provider: 'xero' | 'quickbooks', names: Partial<Record<AccountRow, string>>, keys: readonly string[], us = false): Mapping {
  const acc = chart.accounts.filter(a => a.active)
  const income = acc.filter(a => a.income)
  const sales = acc.find(a => provider === 'xero' && a.code === '200') ?? income.find(a => /sales/i.test(a.name)) ?? income[0]
  const accounts: Mapping['accounts'] = {}
  if (sales) { accounts.sales = ref(sales); accounts.delivery = ref(income.find(a => /deliver/i.test(a.name)) ?? sales) }
  for (const row of ['tips', 'online', 'cash', 'card', 'unmarked'] as const) {
    const a = named(acc, [names[row] ?? '', ENGLISH_NAMES[row] ?? ''].filter(Boolean))
    if (a && (row === 'tips' || a.payable)) accounts[row] = ref(a)
  }
  const tax: Record<string, MappedRef> = {}
  const sellable = chart.taxes.filter(t => t.active && t.sales)
  for (const k of keys) {
    let t: RemoteTax | undefined
    if (us) t = sellable.find(x => x.id === (k.startsWith('taxable:') ? 'TAX' : 'NON'))
    else if (k === 'none') t = sellable.find(x => x.rateMilli === 0 && /(no vat|no gst|no tax|tax exempt|out of scope|outside|exempt)/i.test(x.name)) ?? sellable.find(x => x.rateMilli === 0)
    else if (k === 'zero') t = sellable.find(x => x.rateMilli === 0 && /zero/i.test(x.name)) ?? sellable.find(x => x.rateMilli === 0)
    else if (k === 'exempt') t = sellable.find(x => x.rateMilli === 0 && /exempt/i.test(x.name))
    else { const r = Number(k.split(':')[1]); t = sellable.find(x => x.rateMilli === r && /(income|sales|output)/i.test(x.name)) ?? sellable.find(x => x.rateMilli === r) }
    if (t) tax[k] = tref(t)
  }
  return { accounts, tax }
}

export type MappingProblem = { reason: 'not_mapped' | 'account_missing' | 'tax_changed'; part: AccountRow | 'tax' }

/** What a document needs mapped, checked against the program's current chart. null = fine. */
export function checkMapping(m: Mapping, chart: Chart, docs: readonly Doc[]): MappingProblem | null {
  const needAcc = new Set<AccountRow>(), needTax = new Set<string>()
  for (const d of docs) {
    for (const l of d.lines) { needAcc.add(l.part === 'service' ? 'sales' : l.part as AccountRow); needTax.add(taxKey(l)) }
    for (const t of PAY_TYPES) if (d.payments[t] > 0) needAcc.add(t)
  }
  for (const row of ACCOUNT_ROWS) {
    if (!needAcc.has(row)) continue
    const picked = m.accounts?.[row]
    if (!picked) return { reason: 'not_mapped', part: row }
    const live = chart.accounts.find(a => a.id === picked.id)
    if (!live || !live.active || (PAYMENT_ROWS.includes(row) && !live.payable)) return { reason: 'account_missing', part: row }
  }
  for (const k of needTax) {
    const picked = m.tax?.[k]
    if (!picked) return { reason: 'not_mapped', part: 'tax' }
    const live = chart.taxes.find(t => t.id === picked.id)
    if (!live || !live.active) return { reason: 'tax_changed', part: 'tax' }
    const want = k.startsWith('taxable:') ? Number(k.split(':')[1]) : 0
    // a tax code is still at the rate it was picked for (QuickBooks US "Taxable" has no single rate: -1)
    if (live.rateMilli !== -1 && live.rateMilli !== want) return { reason: 'tax_changed', part: 'tax' }
    if (picked.rateMilli != null && picked.rateMilli !== live.rateMilli) return { reason: 'tax_changed', part: 'tax' }
  }
  return null
}
/** Every row the Settings card shows, and which choices each may take. */
export function choicesFor(chart: Chart, row: AccountRow): RemoteAccount[] {
  return chart.accounts.filter(a => a.active && (PAYMENT_ROWS.includes(row) ? a.payable : true)).sort((a, b) => a.name.localeCompare(b.name))
}
export function taxChoicesFor(chart: Chart, key: string): RemoteTax[] {
  const want = key.startsWith('taxable:') ? Number(key.split(':')[1]) : 0
  return chart.taxes.filter(t => t.active && t.sales && (t.rateMilli === -1 ? key.startsWith('taxable:') : t.rateMilli === want)).sort((a, b) => a.name.localeCompare(b.name))
}
