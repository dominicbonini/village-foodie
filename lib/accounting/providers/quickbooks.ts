// lib/accounting/providers/quickbooks.ts — accounting-1 (25 December 2026, docs/accounting-1-report.md): QUICKBOOKS ONLINE (Accounting
// API v3, OAuth 2.0, scope com.intuit.quickbooks.accounting).
//   • Tokens: access 60 minutes; refresh valid 100 days from its last use, its VALUE changes (save the newest every time) and a second
//     refresh with the same value is refused (invalid_grant) — hence the poster's one-refresher-at-a-time claim. Hard limit 5 years.
//   • No draft invoices in QuickBooks Online: documents go final and the drafts switch is hidden for it (Q1 = A).
//   • An invoice line posts to its ITEM's income account, so each part has an item ("HatchGrab: Food and drink sales" …) whose income
//     account is the one picked in Settings (created or re-pointed as needed).
//   • A day's payment split: one Payment per type into its clearing account, PaymentRefNum = the reference. A credit note: one
//     RefundReceipt per refund type, paid out of that clearing account, DocNumber = the reference (its lines shared out in proportion).
//   • Tax: the stored tax is sent as the transaction's tax (TxnTaxDetail.TotalTax), never worked out by QuickBooks; outside the US the
//     lines carry the tax code picked per rate and the amounts are tax-exclusive.
//   ⚠️ Tested with mocked responses only (no sandbox credentials were given) — the report lists what to check in the sandbox.
import { call, basic, form, major, ProviderError, type Chart, type Connected, type Ctx, type DocInput, type Provider, type RemoteAccount, type RemoteDoc, type Tokens } from './types'
import { taxKey } from '@/lib/accounting/coding'
import { CONTACT_NAME } from '@/lib/accounting/files'
import { PAY_TYPES, type Doc, type Line } from '@/lib/accounting/model'
import { allocate } from '@/lib/order-tax'
import { minorDigits } from '@/lib/money-format'

export const QB_SCOPE = 'com.intuit.quickbooks.accounting'
const TOKEN = 'https://oauth.platform.intuit.com/oauth2/v1/tokens/bearer'
const DAY = 86400000
const MINOR = 'minorversion=75'
export const qbBase = (env: 'sandbox' | 'production') => (env === 'production' ? 'https://quickbooks.api.intuit.com' : 'https://sandbox-quickbooks.api.intuit.com')
let BASE = qbBase('sandbox')
export function setQuickBooksBase(env: 'sandbox' | 'production') { BASE = qbBase(env) }

const q = (s: string) => s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")
function refusal(json: unknown, status: number): ProviderError {
  const errs = (((json as Record<string, unknown>)?.Fault as Record<string, unknown>)?.Error ?? []) as Record<string, unknown>[]
  const m = errs.map(e => `${e.code ?? ''} ${e.Message ?? ''} ${e.Detail ?? ''}`.trim()).join(' · ') || `QuickBooks ${status}`
  if (/(Account|Item)/i.test(m) && /(not found|inactive|deleted|does not exist|610)/i.test(m)) return new ProviderError('account_missing', m.slice(0, 480))
  if (/Tax/i.test(m) && /(not found|inactive|invalid|does not exist)/i.test(m)) return new ProviderError('tax_changed', m.slice(0, 480))
  return new ProviderError('rejected', m.slice(0, 480))
}
async function api(ctx: Ctx, method: 'GET' | 'POST', path: string, body?: unknown) {
  const sep = path.includes('?') ? '&' : '?'
  const r = await call(ctx.http, `${BASE}/v3/company/${encodeURIComponent(ctx.tenantId)}${path}${sep}${MINOR}`, {
    method, headers: { authorization: `Bearer ${ctx.access}`, accept: 'application/json', 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) })
  if (r.status >= 400) throw refusal(r.json, r.status)
  return r.json as Record<string, unknown>
}
const query = async (ctx: Ctx, sql: string) => ((await api(ctx, 'GET', `/query?query=${encodeURIComponent(sql)}`)).QueryResponse ?? {}) as Record<string, unknown>

async function tokenCall(http: typeof fetch, client: { id: string; secret: string }, body: Record<string, string>, now: Date): Promise<Tokens> {
  const r = await call(http, TOKEN, { method: 'POST', headers: { authorization: basic(client), 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' }, body: form(body) })
  const j = (r.json ?? {}) as Record<string, unknown>
  if (r.status >= 400 || typeof j.access_token !== 'string') {
    if (j.error === 'invalid_grant' || r.status === 400) throw new ProviderError('revoked', `QuickBooks refused the token (${String(j.error ?? r.status)})`)
    throw new ProviderError('rejected', `QuickBooks token ${r.status}`)
  }
  return { access: j.access_token as string, refresh: String(j.refresh_token ?? ''), accessExpiresAt: new Date(now.getTime() + (Number(j.expires_in) || 3600) * 1000),
    refreshExpiresAt: new Date(now.getTime() + (Number(j.x_refresh_token_expires_in) || 100 * 86400) * 1000) }
}

const itemName = (input: DocInput, l: Line) => `HatchGrab: ${input.describe({ ...l, treatment: 'none', rateMilli: null })}`.slice(0, 100)
async function ensureItem(ctx: Ctx, name: string, accountId: string): Promise<string> {
  const found = ((await query(ctx, `select * from Item where Name = '${q(name)}'`)).Item ?? []) as Record<string, unknown>[]
  const it = found[0]
  if (it) {
    if ((it.IncomeAccountRef as Record<string, unknown>)?.value !== accountId || it.Active === false) {
      await api(ctx, 'POST', '/item', { Id: it.Id, SyncToken: it.SyncToken, sparse: true, Active: true, IncomeAccountRef: { value: accountId } })
    }
    return String(it.Id)
  }
  const r = await api(ctx, 'POST', '/item', { Name: name, Type: 'Service', IncomeAccountRef: { value: accountId } })
  return String((r.Item as Record<string, unknown>)?.Id ?? '')
}
async function salesLines(ctx: Ctx, input: DocInput, lines: readonly Line[]) {
  const d = minorDigits(input.currency)
  const out: Record<string, unknown>[] = []
  for (const l of lines) {
    const a = input.mapping.accounts?.[l.part === 'service' ? 'sales' : l.part]
    if (!a) throw new ProviderError('account_missing', `no account for ${l.part}`)
    const tax = input.mapping.tax?.[taxKey(l)]
    if (!tax) throw new ProviderError('tax_changed', `no tax code for ${taxKey(l)}`)
    const amount = input.us ? l.netMinor : l.netMinor
    out.push({ DetailType: 'SalesItemLineDetail', Amount: major(amount, d), Description: input.describe(l),
      SalesItemLineDetail: { ItemRef: { value: await ensureItem(ctx, itemName(input, l), a.id) }, Qty: 1, UnitPrice: major(amount, d), TaxCodeRef: { value: tax.id } } })
  }
  return out
}
const taxTotal = (lines: readonly Line[], d: number) => major(lines.reduce((s, l) => s + l.taxMinor, 0), d)

export const quickbooks: Provider = {
  id: 'quickbooks',
  drafts: false,
  authorizeUrl: (clientId, redirectUri, state) => `https://appcenter.intuit.com/connect/oauth2?${form({ client_id: clientId, response_type: 'code', scope: QB_SCOPE, redirect_uri: redirectUri, state })}`,
  async exchange(http, client, code, redirectUri, realmId, now): Promise<Connected> {
    if (!realmId) throw new ProviderError('rejected', 'QuickBooks sent no company id')
    const t = await tokenCall(http, client, { grant_type: 'authorization_code', code, redirect_uri: redirectUri }, now)
    const ctx: Ctx = { access: t.access, tenantId: realmId, http, currency: '', region: null }
    const info = ((await api(ctx, 'GET', `/companyinfo/${encodeURIComponent(realmId)}`)).CompanyInfo ?? {}) as Record<string, unknown>
    return { ...t, tenantId: realmId, orgName: typeof info.CompanyName === 'string' ? info.CompanyName : null, region: typeof info.Country === 'string' ? info.Country : null, scopes: QB_SCOPE }
  },
  refresh: (http, client, refreshToken, now) => tokenCall(http, client, { grant_type: 'refresh_token', refresh_token: refreshToken }, now),
  async revoke(http, client, refreshToken) {
    const r = await call(http, 'https://developer.api.intuit.com/v2/oauth2/tokens/revoke', { method: 'POST', headers: { authorization: basic(client), 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify({ token: refreshToken }) })
    // accounting-1 review: a refused revoke THROWS, so Disconnect and the deletions can log it (lib/accounting/revoke.ts never lets it block)
    if (r.status >= 400) throw new ProviderError('rejected', `revoke refused (${r.status})`)
  },
  async chart(ctx): Promise<Chart> {
    const acc = ((await query(ctx, 'select * from Account maxresults 1000')).Account ?? []) as Record<string, unknown>[]
    const accounts = acc.map(x => ({ id: String(x.Id), code: typeof x.AcctNum === 'string' && x.AcctNum ? x.AcctNum : null, name: String(x.Name ?? ''), type: String(x.AccountType ?? ''),
      active: x.Active !== false, payable: x.AccountType === 'Bank' || x.AccountType === 'Other Current Asset', income: x.AccountType === 'Income' || x.AccountType === 'Other Income' }))
    let taxes: Chart['taxes']
    if (ctx.region === 'US') {
      // US companies (automated sales tax): two codes — taxable and not.
      taxes = [{ id: 'TAX', name: 'Taxable', rateMilli: -1, active: true, sales: true }, { id: 'NON', name: 'Non-taxable', rateMilli: 0, active: true, sales: true }]
    } else {
      const codes = ((await query(ctx, 'select * from TaxCode maxresults 1000')).TaxCode ?? []) as Record<string, unknown>[]
      const rates = new Map((((await query(ctx, 'select * from TaxRate maxresults 1000')).TaxRate ?? []) as Record<string, unknown>[]).map(r => [String(r.Id), Number(r.RateValue ?? 0)]))
      taxes = codes.map(c => {
        const list = (((c.SalesTaxRateList as Record<string, unknown>)?.TaxRateDetail ?? []) as Record<string, unknown>[])
        const pct = list.reduce((s, r) => s + (rates.get(String((r.TaxRateRef as Record<string, unknown>)?.value)) ?? 0), 0)
        return { id: String(c.Id), name: String(c.Name ?? ''), rateMilli: Math.round(pct * 1000), active: c.Active !== false, sales: list.length > 0 || /exempt|no vat|outside/i.test(String(c.Name)) }
      })
    }
    return { accounts, taxes }
  },
  async createAccount(ctx, spec): Promise<RemoteAccount> {
    const body = spec.kind === 'clearing'
      ? { Name: spec.name, AccountType: 'Other Current Asset', AccountSubType: 'OtherCurrentAssets' }
      : { Name: spec.name, AccountType: 'Other Current Liability', AccountSubType: 'OtherCurrentLiabilities' }
    const r = await api(ctx, 'POST', '/account', body)
    const x = (r.Account ?? {}) as Record<string, unknown>
    return { id: String(x.Id), code: null, name: spec.name, type: body.AccountType, active: true, payable: spec.kind === 'clearing', income: false }
  },
  async ensureContact(ctx) {
    const c = ((await query(ctx, `select * from Customer where DisplayName = '${q(CONTACT_NAME)}'`)).Customer ?? []) as Record<string, unknown>[]
    if (c[0]) return String(c[0].Id)
    const r = await api(ctx, 'POST', '/customer', { DisplayName: CONTACT_NAME })
    return String((r.Customer as Record<string, unknown>)?.Id ?? '')
  },
  async findDoc(ctx, doc: Doc): Promise<RemoteDoc | null> {
    const credit = doc.kind === 'adjustment' && doc.credit
    const ent = credit ? 'RefundReceipt' : 'Invoice'
    const list = ((await query(ctx, `select * from ${ent} where DocNumber = '${q(doc.reference)}'`))[ent] ?? []) as Record<string, unknown>[]
    if (!list.length) return null
    const d = minorDigits(ctx.currency || 'GBP')
    if (credit) {
      // one receipt per refund type, named in its PrivateNote — the parts already there
      const parts = list.map(x => String(x.PrivateNote ?? '').split(' ').pop() ?? '')
      const paid = list.reduce((s, x) => s + Math.round(Number(x.TotalAmt ?? 0) * 10 ** d), 0)
      return { id: String(list[0].Id), status: 'authorised', paidMinor: paid, parts }
    }
    const x = list[0]
    return { id: String(x.Id), status: 'authorised', paidMinor: Math.round((Number(x.TotalAmt ?? 0) - Number(x.Balance ?? 0)) * 10 ** d) }
  },
  async createDoc(ctx, input): Promise<RemoteDoc> {
    const d = minorDigits(input.currency)
    const credit = input.doc.kind === 'adjustment' && input.doc.credit
    const base = { CustomerRef: { value: input.contactId }, TxnDate: input.day, DocNumber: input.doc.reference.slice(0, 21), CurrencyRef: { value: input.currency },
      ...(input.us ? {} : { GlobalTaxCalculation: 'TaxExcluded' }) }
    if (!credit) {
      const lines = await salesLines(ctx, input, input.doc.lines)
      const r = await api(ctx, 'POST', '/invoice', { ...base, DueDate: input.day, PrivateNote: input.memo.slice(0, 4000), Line: lines, TxnTaxDetail: { TotalTax: taxTotal(input.doc.lines, d) } })
      return { id: String((r.Invoice as Record<string, unknown>)?.Id ?? ''), status: 'authorised', paidMinor: 0 }
    }
    // a credit note: one refund receipt per refund type (its lines shared out in proportion), each paid out of that type's account
    const existing = await quickbooks.findDoc(ctx, input.doc)
    const done = new Set(existing?.parts ?? [])
    const types = PAY_TYPES.filter(t => input.doc.payments[t] > 0)
    const shares = types.map(t => input.doc.payments[t])
    let first = existing?.id ?? ''
    for (const [i, t] of types.entries()) {
      if (done.has(t)) continue
      const acct = input.mapping.accounts?.[t]
      if (!acct) throw new ProviderError('account_missing', `no account for ${t}`)
      const part = input.doc.lines.map(l => ({ ...l }))
      const gross = part.map(l => allocate(l.grossMinor, shares)[i]), tax = part.map(l => allocate(l.taxMinor, shares)[i])
      const lines = part.map((l, j) => ({ ...l, grossMinor: gross[j], taxMinor: tax[j], netMinor: gross[j] - tax[j] })).filter(l => l.grossMinor !== 0 || l.taxMinor !== 0)
      const r = await api(ctx, 'POST', '/refundreceipt', { ...base, PrivateNote: `${input.doc.reference} ${t}`, DepositToAccountRef: { value: acct.id }, Line: await salesLines(ctx, input, lines),
        TxnTaxDetail: { TotalTax: taxTotal(lines, d) } })
      first ||= String((r.RefundReceipt as Record<string, unknown>)?.Id ?? '')
    }
    return { id: first, status: 'paid', paidMinor: input.doc.totalMinor }
  },
  async addPayments(ctx, remote, input) {
    if (input.doc.kind === 'adjustment' && input.doc.credit) return []   // refund receipts already paid it out
    const d = minorDigits(input.currency)
    const ref = input.doc.reference.slice(0, 21)
    const have = new Set((((await query(ctx, `select * from Payment where PaymentRefNum = '${q(ref)}'`)).Payment ?? []) as Record<string, unknown>[]).map(p => String(p.PrivateNote ?? '').split(' ').pop()))
    const ids: string[] = []
    for (const t of PAY_TYPES.filter(x => input.doc.payments[x] > 0)) {
      if (have.has(t)) continue
      const a = input.mapping.accounts?.[t]
      if (!a) throw new ProviderError('account_missing', `no account for ${t}`)
      const amount = major(input.doc.payments[t], d)
      const r = await api(ctx, 'POST', '/payment', { CustomerRef: { value: input.contactId }, TotalAmt: amount, TxnDate: input.day, DepositToAccountRef: { value: a.id },
        PaymentRefNum: ref, PrivateNote: `${input.doc.reference} ${t}`, CurrencyRef: { value: input.currency }, Line: [{ Amount: amount, LinkedTxn: [{ TxnId: remote.id, TxnType: 'Invoice' }] }] })
      ids.push(String((r.Payment as Record<string, unknown>)?.Id ?? ''))
    }
    return ids
  },
  async docStatus(ctx, remote, doc) { return quickbooks.findDoc(ctx, doc).then(r => r ?? null).catch(() => ({ id: remote.id, status: 'authorised' as const, paidMinor: 0 })) },
}
export const QB_REFRESH_DAYS = 100
export const QB_DAY_MS = DAY
