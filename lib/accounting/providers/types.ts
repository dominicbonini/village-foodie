// lib/accounting/providers/types.ts — accounting-1 (25 December 2026, docs/accounting-1-report.md): what the poster needs from Xero and
// QuickBooks. Every call takes the HTTP function it is given (the harness passes a mock; nothing here reaches a real company in a test).
import type { Doc, Line, PayType } from '@/lib/accounting/model'
import type { Mapping } from '@/lib/accounting/coding'

export interface RemoteAccount { id: string; code: string | null; name: string; type: string; active: boolean; payable: boolean; income: boolean }
export interface RemoteTax { id: string; name: string; rateMilli: number; active: boolean; sales: boolean }
export interface Chart { accounts: RemoteAccount[]; taxes: RemoteTax[] }
export type RemoteStatus = 'draft' | 'authorised' | 'paid' | 'voided' | 'deleted'
export interface RemoteDoc { id: string; status: RemoteStatus; paidMinor: number; parts?: string[] }
export interface Tokens { access: string; refresh: string; accessExpiresAt: Date; refreshExpiresAt: Date }
export interface Connected extends Tokens { tenantId: string; orgName: string | null; region: string | null; scopes: string }
export interface Ctx { access: string; tenantId: string; http: typeof fetch; currency: string; region: string | null }
export interface DocInput { doc: Doc; day: string; currency: string; contactId: string; mapping: Mapping; draft: boolean; memo: string; describe: (l: Line) => string; us: boolean }

/** temporary: retry with backoff · revoked: the connection is gone (connect again) · account_missing / tax_changed: pause, pick again ·
 *  rejected: the program refused the document (kept failed and retried with backoff, the message shown). */
export type ErrorKind = 'temporary' | 'revoked' | 'unauthorised' | 'account_missing' | 'tax_changed' | 'rejected'
export class ProviderError extends Error {
  constructor(public kind: ErrorKind, message: string, public retryAfterMs?: number) { super(message) }
}

export interface Provider {
  id: 'xero' | 'quickbooks'
  /** Draft invoices exist (Xero); QuickBooks has none, so the switch is hidden there and documents go final. */
  drafts: boolean
  authorizeUrl(clientId: string, redirectUri: string, state: string): string
  exchange(http: typeof fetch, client: { id: string; secret: string }, code: string, redirectUri: string, realmId: string | null, now: Date): Promise<Connected>
  refresh(http: typeof fetch, client: { id: string; secret: string }, refreshToken: string, now: Date): Promise<Tokens>
  revoke(http: typeof fetch, client: { id: string; secret: string }, refreshToken: string): Promise<void>
  chart(ctx: Ctx): Promise<Chart>
  createAccount(ctx: Ctx, spec: { name: string; kind: 'clearing' | 'tips'; taken: Set<string> }): Promise<RemoteAccount>
  ensureContact(ctx: Ctx): Promise<string>
  findDoc(ctx: Ctx, doc: Doc): Promise<RemoteDoc | null>
  createDoc(ctx: Ctx, input: DocInput): Promise<RemoteDoc>
  /** The payment split into the mapped clearing accounts (refunds out of them, for a credit note). Returns the remote payment ids. */
  addPayments(ctx: Ctx, remote: RemoteDoc, input: DocInput): Promise<string[]>
  docStatus(ctx: Ctx, remote: { id: string }, doc: Doc): Promise<RemoteDoc | null>
}
export const PAY_ACCOUNT: Record<PayType, 'online' | 'cash' | 'card' | 'unmarked'> = { online: 'online', cash: 'cash', card: 'card', unmarked: 'unmarked' }

/** One HTTP call with a timeout; network errors, timeouts, 429 and 5xx are temporary. Returns the parsed JSON (or null). */
export async function call(http: typeof fetch, url: string, init: RequestInit, timeoutMs = 20000): Promise<{ status: number; json: unknown; headers: Headers }> {
  const ac = new AbortController()
  const timer = setTimeout(() => ac.abort(), timeoutMs)
  let res: Response
  try { res = await http(url, { ...init, signal: ac.signal }) } catch (e) {
    throw new ProviderError('temporary', `network: ${e instanceof Error ? e.message : String(e)}`)
  } finally { clearTimeout(timer) }
  let json: unknown = null
  try { json = await res.json() } catch { json = null }
  if (res.status === 429) {
    const ra = Number(res.headers?.get?.('retry-after'))
    throw new ProviderError('temporary', 'rate limited (429)', Number.isFinite(ra) && ra > 0 ? ra * 1000 : 60000)
  }
  if (res.status >= 500) throw new ProviderError('temporary', `server ${res.status}`)
  if (res.status === 401) throw new ProviderError('unauthorised', 'unauthorised (401)')
  return { status: res.status, json, headers: res.headers }
}
export const basic = (c: { id: string; secret: string }) => `Basic ${Buffer.from(`${c.id}:${c.secret}`).toString('base64')}`
export const form = (o: Record<string, string>) => new URLSearchParams(o).toString()
export const major = (minor: number, digits: number) => Number((minor / 10 ** digits).toFixed(digits))
