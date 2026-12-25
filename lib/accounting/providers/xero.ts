// lib/accounting/providers/xero.ts — accounting-1 (25 December 2026, docs/accounting-1-report.md): XERO (Accounting API 2.0, OAuth 2.0).
//   • Scopes (granular, for apps created since March 2026): openid profile email offline_access accounting.invoices accounting.payments
//     accounting.settings accounting.contacts — invoices and credit notes, payments, accounts and tax rates (and creating the clearing
//     accounts), the "HatchGrab daily sales" contact.
//   • Tokens: access 30 minutes; refresh 60 days, ROTATED on every use (the new one must be saved — lib/accounting/post.ts does it
//     atomically); a lost response may be retried with the old one for 30 minutes.
//   • Limits: 60 calls a minute and 5 at once per organisation, 1,000 a day (Starter) or 5,000 (paid tiers): the poster calls one at a time
//     and stops a truck's run at the first 429 (Retry-After).
//   • A payment can only go on an APPROVED invoice (Xero's Payments page) — so a draft carries the payment split in its reference, and the
//     payments follow on a later run once someone approves it in Xero (Q1 = A).
//   • Every create carries an Idempotency-Key, and the poster looks the reference up before any retry.
import { call, basic, form, major, ProviderError, type Chart, type Connected, type Ctx, type DocInput, type Provider, type RemoteAccount, type RemoteDoc, type RemoteStatus, type Tokens } from './types'
import { taxKey } from '@/lib/accounting/coding'
import { CONTACT_NAME } from '@/lib/accounting/files'
import { PAY_TYPES, type Doc, type Line } from '@/lib/accounting/model'
import { minorDigits } from '@/lib/money-format'

export const XERO_SCOPES = 'openid profile email offline_access accounting.invoices accounting.payments accounting.settings accounting.contacts'
const ID = 'https://identity.xero.com/connect/token'
const API = 'https://api.xero.com/api.xro/2.0'
const DAY = 86400000

const headers = (ctx: Ctx, extra: Record<string, string> = {}) => ({ authorization: `Bearer ${ctx.access}`, 'xero-tenant-id': ctx.tenantId, accept: 'application/json', 'content-type': 'application/json', ...extra })
/** A Xero validation refusal, sorted: an account that no longer exists → pause; a tax rate → pause; anything else → rejected. */
function refusal(json: unknown, status: number): ProviderError {
  const msgs: string[] = []
  const walk = (v: unknown) => { if (!v || typeof v !== 'object') return; const o = v as Record<string, unknown>
    if (typeof o.Message === 'string') msgs.push(o.Message)
    for (const x of Object.values(o)) if (Array.isArray(x)) x.forEach(walk); else if (x && typeof x === 'object') walk(x) }
  walk(json)
  const m = msgs.join(' · ') || `Xero ${status}`
  if (/account/i.test(m) && /(not valid|archived|deleted|does not exist|cannot be found|not found)/i.test(m)) return new ProviderError('account_missing', m)
  if (/tax/i.test(m) && /(not valid|archived|deleted|does not exist|not found|invalid)/i.test(m)) return new ProviderError('tax_changed', m)
  return new ProviderError('rejected', m.slice(0, 480))
}
async function api(ctx: Ctx, method: string, path: string, body?: unknown, extra: Record<string, string> = {}) {
  const r = await call(ctx.http, `${API}${path}`, { method, headers: headers(ctx, extra), body: body === undefined ? undefined : JSON.stringify(body) })
  if (r.status === 404) return { status: 404, json: null as unknown }
  if (r.status >= 400) throw refusal(r.json, r.status)
  return r
}
const statusOf = (s: unknown): RemoteStatus => s === 'DRAFT' || s === 'SUBMITTED' ? 'draft' : s === 'PAID' ? 'paid' : s === 'VOIDED' ? 'voided' : s === 'DELETED' ? 'deleted' : 'authorised'
const ymd = (day: string) => day
const accountRef = (m: DocInput['mapping'], part: Line['part']) => m.accounts?.[part === 'service' ? 'sales' : part]

async function tokenCall(http: typeof fetch, client: { id: string; secret: string }, body: Record<string, string>, now: Date): Promise<Tokens & { scope?: string }> {
  const r = await call(http, ID, { method: 'POST', headers: { authorization: basic(client), 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' }, body: form(body) })
  const j = (r.json ?? {}) as Record<string, unknown>
  if (r.status >= 400 || typeof j.access_token !== 'string') {
    if (j.error === 'invalid_grant' || r.status === 400) throw new ProviderError('revoked', `Xero refused the token (${String(j.error ?? r.status)})`)
    throw new ProviderError('rejected', `Xero token ${r.status}`)
  }
  return { access: j.access_token as string, refresh: String(j.refresh_token ?? ''), accessExpiresAt: new Date(now.getTime() + (Number(j.expires_in) || 1800) * 1000),
    refreshExpiresAt: new Date(now.getTime() + 60 * DAY), scope: typeof j.scope === 'string' ? j.scope : undefined }
}

function lineItems(input: DocInput) {
  const d = minorDigits(input.currency)
  return input.doc.lines.map(l => {
    const a = accountRef(input.mapping, l.part)
    const tax = input.mapping.tax?.[taxKey(l)]
    if (!a) throw new ProviderError('account_missing', `no account for ${l.part}`)
    if (!tax) throw new ProviderError('tax_changed', `no tax rate for ${taxKey(l)}`)
    return { Description: input.describe(l), Quantity: 1, UnitAmount: major(l.netMinor, d), LineAmount: major(l.netMinor, d),
      ...(a.code ? { AccountCode: a.code } : { AccountID: a.id }), TaxType: tax.id, TaxAmount: major(l.taxMinor, d) }
  })
}

export const xero: Provider = {
  id: 'xero',
  drafts: true,
  authorizeUrl: (clientId, redirectUri, state) => `https://login.xero.com/identity/connect/authorize?${form({ response_type: 'code', client_id: clientId, redirect_uri: redirectUri, scope: XERO_SCOPES, state })}`,
  async exchange(http, client, code, redirectUri, _realm, now): Promise<Connected> {
    const t = await tokenCall(http, client, { grant_type: 'authorization_code', code, redirect_uri: redirectUri }, now)
    const r = await call(http, 'https://api.xero.com/connections', { method: 'GET', headers: { authorization: `Bearer ${t.access}`, accept: 'application/json' } })
    const list = (Array.isArray(r.json) ? r.json : []) as Record<string, unknown>[]
    const org = list.filter(c => c.tenantType === 'ORGANISATION').sort((a, b) => String(b.updatedDateUtc ?? '').localeCompare(String(a.updatedDateUtc ?? '')))[0]
    if (!org) throw new ProviderError('rejected', 'no Xero organisation was connected')
    const ctx: Ctx = { access: t.access, tenantId: String(org.tenantId), http, currency: '', region: null }
    const o = await api(ctx, 'GET', '/Organisation')
    const info = ((o.json as Record<string, unknown>)?.Organisations as Record<string, unknown>[] | undefined)?.[0] ?? {}
    return { ...t, tenantId: String(org.tenantId), orgName: String(info.Name ?? org.tenantName ?? '') || null, region: typeof info.CountryCode === 'string' ? info.CountryCode : null, scopes: t.scope ?? XERO_SCOPES }
  },
  refresh: (http, client, refreshToken, now) => tokenCall(http, client, { grant_type: 'refresh_token', refresh_token: refreshToken }, now),
  async revoke(http, client, refreshToken) {
    const r = await call(http, 'https://identity.xero.com/connect/revocation', { method: 'POST', headers: { authorization: basic(client), 'content-type': 'application/x-www-form-urlencoded' }, body: form({ token: refreshToken }) })
    // accounting-1 review: a refused revoke THROWS, so Disconnect and the deletions can log it (lib/accounting/revoke.ts never lets it block)
    if (r.status >= 400) throw new ProviderError('rejected', `revoke refused (${r.status})`)
  },
  async chart(ctx): Promise<Chart> {
    const a = await api(ctx, 'GET', '/Accounts')
    const t = await api(ctx, 'GET', '/TaxRates')
    const accounts = (((a.json as Record<string, unknown>)?.Accounts ?? []) as Record<string, unknown>[]).map(x => ({
      id: String(x.AccountID), code: typeof x.Code === 'string' && x.Code ? x.Code : null, name: String(x.Name ?? ''), type: String(x.Type ?? ''),
      active: x.Status === 'ACTIVE', payable: x.Type === 'BANK' || x.EnablePaymentsToAccount === true, income: x.Class === 'REVENUE' || x.Type === 'REVENUE' || x.Type === 'SALES' || x.Type === 'OTHERINCOME',
    }))
    const taxes = (((t.json as Record<string, unknown>)?.TaxRates ?? []) as Record<string, unknown>[]).map(x => ({
      id: String(x.TaxType), name: String(x.Name ?? ''), rateMilli: Math.round(Number(x.EffectiveRate ?? x.DisplayTaxRate ?? 0) * 1000), active: x.Status === 'ACTIVE', sales: x.CanApplyToRevenue !== false,
    }))
    return { accounts, taxes }
  },
  async createAccount(ctx, spec): Promise<RemoteAccount> {
    let n = 1, code = ''
    do { code = `HG${String(n).padStart(2, '0')}`; n++ } while (spec.taken.has(code) && n < 100)
    const body = spec.kind === 'clearing'
      ? { Code: code, Name: spec.name, Type: 'CURRENT', EnablePaymentsToAccount: true }
      : { Code: code, Name: spec.name, Type: 'CURRLIAB' }
    const r = await api(ctx, 'PUT', '/Accounts', body)
    const x = (((r.json as Record<string, unknown>)?.Accounts ?? []) as Record<string, unknown>[])[0]
    if (!x) throw new ProviderError('rejected', 'Xero did not create the account')
    return { id: String(x.AccountID), code, name: spec.name, type: body.Type, active: true, payable: spec.kind === 'clearing', income: false }
  },
  async ensureContact(ctx) {
    const q = await api(ctx, 'GET', `/Contacts?where=${encodeURIComponent(`Name=="${CONTACT_NAME}"`)}`)
    const found = (((q.json as Record<string, unknown>)?.Contacts ?? []) as Record<string, unknown>[]).find(c => c.ContactStatus !== 'ARCHIVED')
    if (found) return String(found.ContactID)
    const r = await api(ctx, 'PUT', '/Contacts', { Contacts: [{ Name: CONTACT_NAME }] }, { 'Idempotency-Key': `hg-contact-${ctx.tenantId}`.slice(0, 128) })
    return String((((r.json as Record<string, unknown>)?.Contacts ?? []) as Record<string, unknown>[])[0]?.ContactID ?? '')
  },
  async findDoc(ctx, doc: Doc): Promise<RemoteDoc | null> {
    const credit = doc.kind === 'adjustment' && doc.credit
    const r = credit
      ? await api(ctx, 'GET', `/CreditNotes?where=${encodeURIComponent(`CreditNoteNumber=="${doc.reference}"`)}`)
      : await api(ctx, 'GET', `/Invoices?InvoiceNumbers=${encodeURIComponent(doc.reference)}`)
    const list = (((r.json as Record<string, unknown>)?.[credit ? 'CreditNotes' : 'Invoices'] ?? []) as Record<string, unknown>[])
      .filter(x => x.Status !== 'DELETED' && x.Status !== 'VOIDED')
    const x = list[0]
    if (!x) return null
    const d = minorDigits(String(x.CurrencyCode ?? ctx.currency ?? 'GBP'))
    const paid = credit ? Number(x.Total ?? 0) - Number(x.RemainingCredit ?? x.Total ?? 0) : Number(x.AmountPaid ?? 0)
    return { id: String(credit ? x.CreditNoteID : x.InvoiceID), status: statusOf(x.Status), paidMinor: Math.round(paid * 10 ** d) }
  },
  async createDoc(ctx, input): Promise<RemoteDoc> {
    const credit = input.doc.kind === 'adjustment' && input.doc.credit
    const common = { Contact: { ContactID: input.contactId }, Date: ymd(input.day), Reference: input.memo.slice(0, 255), LineAmountTypes: 'Exclusive',
      Status: input.draft ? 'DRAFT' : 'AUTHORISED', CurrencyCode: input.currency, LineItems: lineItems(input) }
    const key = { 'Idempotency-Key': `hg-${ctx.tenantId}-${input.doc.reference}`.slice(0, 128) }
    const r = credit
      ? await api(ctx, 'PUT', '/CreditNotes?unitdp=4', { CreditNotes: [{ Type: 'ACCRECCREDIT', CreditNoteNumber: input.doc.reference, ...common }] }, key)
      : await api(ctx, 'PUT', '/Invoices?unitdp=4', { Invoices: [{ Type: 'ACCREC', InvoiceNumber: input.doc.reference, DueDate: ymd(input.day), ...common }] }, key)
    const x = (((r.json as Record<string, unknown>)?.[credit ? 'CreditNotes' : 'Invoices'] ?? []) as Record<string, unknown>[])[0]
    if (!x) throw new ProviderError('rejected', 'Xero did not return the document')
    return { id: String(credit ? x.CreditNoteID : x.InvoiceID), status: statusOf(x.Status), paidMinor: 0 }
  },
  async addPayments(ctx, remote, input) {
    const credit = input.doc.kind === 'adjustment' && input.doc.credit
    const d = minorDigits(input.currency)
    const pays = PAY_TYPES.filter(t => input.doc.payments[t] > 0).map(t => {
      const a = input.mapping.accounts?.[t]
      if (!a) throw new ProviderError('account_missing', `no account for ${t}`)
      return { ...(credit ? { CreditNote: { CreditNoteID: remote.id } } : { Invoice: { InvoiceID: remote.id } }), Account: { AccountID: a.id }, Date: ymd(input.day),
        Amount: major(input.doc.payments[t], d), Reference: `${input.doc.reference} ${t}` }
    })
    if (!pays.length) return []
    const r = await api(ctx, 'PUT', '/Payments?summarizeErrors=true', { Payments: pays }, { 'Idempotency-Key': `hg-${ctx.tenantId}-${input.doc.reference}-pay`.slice(0, 128) })
    return (((r.json as Record<string, unknown>)?.Payments ?? []) as Record<string, unknown>[]).map(p => String(p.PaymentID))
  },
  async docStatus(ctx, remote, doc) {
    const credit = doc.kind === 'adjustment' && doc.credit
    const r = await api(ctx, 'GET', `/${credit ? 'CreditNotes' : 'Invoices'}/${encodeURIComponent(remote.id)}`)
    if (r.status === 404) return null
    const x = (((r.json as Record<string, unknown>)?.[credit ? 'CreditNotes' : 'Invoices'] ?? []) as Record<string, unknown>[])[0]
    if (!x) return null
    const dg = minorDigits(String(x.CurrencyCode ?? ctx.currency ?? 'GBP'))
    const paid = credit ? Number(x.Total ?? 0) - Number(x.RemainingCredit ?? x.Total ?? 0) : Number(x.AmountPaid ?? 0)
    return { id: remote.id, status: statusOf(x.Status), paidMinor: Math.round(paid * 10 ** dg) }
  },
}
