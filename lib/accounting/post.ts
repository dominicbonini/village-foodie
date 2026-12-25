// lib/accounting/post.ts — accounting-1 (25 December 2026, docs/accounting-1-report.md): SENDING THE DAYS TO XERO / QUICKBOOKS.
// Run by the hourly cron (app/api/cron/accounting-post) and by "Send now". For each connected truck:
//   1. a fresh access token — refreshed one-at-a-time (accounting_claim_refresh) and the rotated refresh token saved atomically at the version
//      read (accounting_save_tokens); a refused refresh → the connection is REVOKED ("connect again"), never retried blindly;
//   2. close every complete day since the connection's start (lib/accounting/close.ts) — the same frozen days the files use;
//   3. the documents due: pending or failed (after their backoff), from 05:00 the morning after their day on the truck's clock; drafts waiting
//      for approval are looked at for their payments;
//   4. the mapping checked against the program's chart: a missing, archived or non-payment account, or a tax rate no longer at its rate →
//      the connection PAUSES with the part named ("Pick the account for {part} again") — another account is never used instead;
//   5. per document: look the reference up first (idempotent — a timeout after the program saved it never makes a second one), create it if
//      missing (a draft when the truck asked for drafts and the program has them), then its payments (Xero: only once approved).
// Temporary failures (network, timeout, 429, 5xx) retry with backoff (5 minutes doubling, at most 6 hours); a 429 stops that truck's run.
// After a day of failures the truck is emailed once and Settings says "Couldn't send {day}. We'll keep trying." Stripe's fees are never sent.
import { closeDays, lastPossibleDay, type CloseStore, type TruckBooks } from '@/lib/accounting/close'
import { checkMapping, type MappingProblem } from '@/lib/accounting/mapping'
import { addDays, wallToInstant, PAY_TYPES, type DaySummary, type Doc, type Line } from '@/lib/accounting/model'
import type { Mapping } from '@/lib/accounting/coding'
import { ProviderError, type Chart, type Ctx, type Provider, type RemoteDoc } from '@/lib/accounting/providers/types'

import type { ProviderId } from '@/lib/accounting/config'
export type { ProviderId }
export interface ConnRow {
  truck_id: string; provider: ProviderId; tenant_id: string; org_name: string | null; region: string | null
  access_token_enc: string | null; refresh_token_enc: string | null; access_expires_at: string | null; refresh_expires_at: string | null
  token_version: number; status: 'active' | 'paused' | 'revoked'; pause_reason: string | null; pause_part: string | null
  mapping: Mapping & { contactId?: string }; drafts: boolean; chart: Chart | null; chart_at: string | null; start_day: string; last_sent: LastSent | null
}
export interface LastSent { at: string; day: string; amountMinor: number; currency: string; reference: string }
export interface DocRow {
  id: string; truck_id: string; book: string; trading_day: string; kind: 'sales' | 'adjustment'; reference: string; credit: boolean; total_minor: number; currency: string
  status: 'pending' | 'sent' | 'failed' | 'draft'; provider: ProviderId | null; remote_id: string | null; remote_payment_ids: string[]
  payments_status: 'none' | 'waiting' | 'sent'; attempts: number; next_attempt_at: string | null; first_failed_at: string | null; last_error: string | null
  failure_emailed_at: string | null; sent_at: string | null
}
export interface PostStore {
  connections(): Promise<ConnRow[]>
  connection(truckId: string): Promise<ConnRow | null>
  updateConnection(truckId: string, patch: Partial<ConnRow>): Promise<void>
  claimRefresh(truckId: string, version: number, now: Date): Promise<boolean>
  saveTokens(truckId: string, version: number, access: string, refresh: string, accessExp: Date, refreshExp: Date): Promise<boolean>
  /** Documents not finished (pending, failed, or a draft waiting for its payments) on or after `fromDay`. */
  openDocuments(truckId: string, fromDay: string): Promise<DocRow[]>
  updateDocument(id: string, patch: Partial<DocRow>): Promise<void>
  day(truckId: string, book: string, day: string): Promise<DaySummary | null>
}
export interface PostDeps {
  store: PostStore
  close: CloseStore
  providers: Record<ProviderId, Provider>
  http: typeof fetch
  now: () => Date
  seal: (s: string) => string
  open: (s: string) => string
  client: (p: ProviderId) => { id: string; secret: string }
  books: (truckId: string) => Promise<(TruckBooks & { country: string }) | null>
  words: (truckId: string) => Promise<{ describe: (l: Line) => string; memo: (d: Doc, currency: string) => string }>
  /** The once-only email after a day of failures. */
  notify: (truckId: string, provider: ProviderId, day: string) => Promise<void>
  isDemo: (truckId: string) => boolean
  sleep?: (ms: number) => Promise<void>
}
export interface PostResult { truckId: string; sent: string[]; drafted: string[]; failed: string[]; paused: MappingProblem | null; revoked: boolean; rateLimited: boolean }

const MIN = 60000, HOUR = 60 * MIN
export const backoffMs = (attempts: number) => Math.min(6 * HOUR, 5 * MIN * 2 ** Math.max(0, attempts - 1))
export const FAILURE_NOTICE_MS = 24 * HOUR
export const KEEP_ALIVE_MS = 14 * 24 * HOUR

/** A fresh access token (refreshing, one at a time, and saving the rotated refresh token at the version read). */
export async function accessToken(deps: PostDeps, conn: ConnRow, force = false): Promise<string> {
  const now = deps.now()
  if (!force && conn.access_token_enc && conn.access_expires_at && Date.parse(conn.access_expires_at) > now.getTime() + MIN) return deps.open(conn.access_token_enc)
  if (!conn.refresh_token_enc) throw new ProviderError('revoked', 'no refresh token')
  if (conn.refresh_expires_at && Date.parse(conn.refresh_expires_at) <= now.getTime()) {
    await deps.store.updateConnection(conn.truck_id, { status: 'revoked', pause_reason: 'expired', access_token_enc: null, refresh_token_enc: null })
    throw new ProviderError('revoked', 'the refresh token expired')
  }
  if (!(await deps.store.claimRefresh(conn.truck_id, conn.token_version, now))) {
    // someone else is refreshing: use theirs once it is saved
    await (deps.sleep ?? (ms => new Promise(r => setTimeout(r, ms))))(1500)
    const again = await deps.store.connection(conn.truck_id)
    if (again && again.token_version !== conn.token_version && again.access_token_enc) { Object.assign(conn, again); return deps.open(again.access_token_enc) }
    throw new ProviderError('temporary', 'another refresh is in progress')
  }
  let t
  try { t = await deps.providers[conn.provider].refresh(deps.http, deps.client(conn.provider), deps.open(conn.refresh_token_enc), now) } catch (e) {
    if (e instanceof ProviderError && e.kind === 'revoked') {
      await deps.store.updateConnection(conn.truck_id, { status: 'revoked', pause_reason: 'revoked', access_token_enc: null, refresh_token_enc: null })
      conn.status = 'revoked'
    }
    // otherwise the 60-second lease simply runs out; the old refresh token is still good (Xero allows a retry for 30 minutes)
    throw e
  }
  const access = deps.seal(t.access), refresh = deps.seal(t.refresh || deps.open(conn.refresh_token_enc))
  const version = conn.token_version
  if (!(await deps.store.saveTokens(conn.truck_id, version, access, refresh, t.accessExpiresAt, t.refreshExpiresAt))) throw new ProviderError('temporary', 'tokens changed while refreshing')
  Object.assign(conn, { access_token_enc: access, refresh_token_enc: refresh, access_expires_at: t.accessExpiresAt.toISOString(), refresh_expires_at: t.refreshExpiresAt.toISOString(), token_version: version + 1, refresh_lock_until: null })
  return t.access
}

const docOf = (s: DaySummary, kind: 'sales' | 'adjustment'): Doc | null => (kind === 'sales' ? s.sales : s.adjustment)
const errText = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 480)

export async function postTruck(deps: PostDeps, conn: ConnRow, opts: { force?: boolean } = {}): Promise<PostResult> {
  const res: PostResult = { truckId: conn.truck_id, sent: [], drafted: [], failed: [], paused: null, revoked: false, rateLimited: false }
  if (conn.status === 'revoked' || deps.isDemo(conn.truck_id)) { res.revoked = conn.status === 'revoked'; return res }
  const provider = deps.providers[conn.provider]
  const now = deps.now()
  const books = await deps.books(conn.truck_id)
  if (!books) return res
  try {
    await closeDays(deps.close, books, conn.start_day, lastPossibleDay(now, books.timeZone), now)
  } catch (e) { console.error('[accounting] closing days failed (the next run retries):', errText(e)) ; return res }
  const open = conn.status === 'active' ? (await deps.store.openDocuments(conn.truck_id, conn.start_day)).sort((a, b) => a.trading_day.localeCompare(b.trading_day) || (a.kind === 'sales' ? -1 : 1)) : []
  const postableAt = (d: DocRow) => wallToInstant(addDays(d.trading_day, 1), '05:00', books.timeZone).getTime()
  const due = open.filter(d => (d.status === 'draft' && d.payments_status === 'waiting')
    || ((d.status === 'pending' || d.status === 'failed') && (opts.force || ((!d.next_attempt_at || Date.parse(d.next_attempt_at) <= now.getTime()) && now.getTime() >= postableAt(d)))))
  if (!due.length) {
    // KEEP-ALIVE: Xero drops a refresh token unused for 60 days, QuickBooks after 100 — refresh when under 14 days are left (paused ones too)
    if (conn.refresh_expires_at && Date.parse(conn.refresh_expires_at) - now.getTime() < KEEP_ALIVE_MS) {
      try { await accessToken(deps, conn, true) } catch (e) { res.revoked = e instanceof ProviderError && e.kind === 'revoked' }
    }
    return res
  }
  let access: string
  try { access = await accessToken(deps, conn) } catch (e) {
    res.revoked = e instanceof ProviderError && e.kind === 'revoked'
    return res
  }
  const ctx: Ctx = { access, tenantId: conn.tenant_id, http: deps.http, currency: books.currency, region: conn.region }
  // retry once with a refreshed token when the program says the token is no longer good
  const authed = async <T,>(f: () => Promise<T>): Promise<T> => {
    try { return await f() } catch (e) {
      if (!(e instanceof ProviderError) || e.kind !== 'unauthorised') throw e
      ctx.access = await accessToken(deps, conn, true)
      try { return await f() } catch (e2) {
        if (e2 instanceof ProviderError && e2.kind === 'unauthorised') {
          await deps.store.updateConnection(conn.truck_id, { status: 'revoked', pause_reason: 'revoked', access_token_enc: null, refresh_token_enc: null })
          throw new ProviderError('revoked', 'the program no longer accepts the connection')
        }
        throw e2
      }
    }
  }
  const summaries = new Map<string, DaySummary>()
  for (const d of due) if (!summaries.has(d.trading_day)) { const s = await deps.store.day(conn.truck_id, d.book, d.trading_day); if (s) summaries.set(d.trading_day, s) }
  const words = await deps.words(conn.truck_id)
  let chart: Chart
  try {
    chart = await authed(() => provider.chart(ctx))
    await deps.store.updateConnection(conn.truck_id, { chart, chart_at: now.toISOString() })
  } catch (e) {
    if (e instanceof ProviderError && e.kind === 'revoked') { res.revoked = true; return res }
    for (const d of due.filter(x => x.status !== 'draft')) await failed(deps, conn, d, e, res)
    return res
  }
  const toSend = due.filter(d => d.status !== 'draft').map(d => docOf(summaries.get(d.trading_day)!, d.kind)).filter(Boolean) as Doc[]
  const problem = checkMapping(conn.mapping, chart, toSend)
  if (problem) {
    await deps.store.updateConnection(conn.truck_id, { status: 'paused', pause_reason: problem.reason, pause_part: problem.part })
    res.paused = problem
    return res
  }
  let contactId = conn.mapping.contactId ?? ''
  for (const d of due) {
    const summary = summaries.get(d.trading_day)
    const doc = summary ? docOf(summary, d.kind) : null
    if (!summary || !doc) continue
    const input = { doc, day: d.trading_day, currency: summary.currency, contactId, mapping: conn.mapping, draft: conn.drafts && provider.drafts,
      memo: words.memo(doc, summary.currency), describe: words.describe, us: books.country === 'US' }
    try {
      if (!contactId) { contactId = await authed(() => provider.ensureContact(ctx)); input.contactId = contactId; await deps.store.updateConnection(conn.truck_id, { mapping: { ...conn.mapping, contactId } }); conn.mapping.contactId = contactId }
      if (d.status === 'draft') {
        // a draft waiting for approval: its payments go once it is approved; deleted or voided in the program → nothing more to do
        const st = d.remote_id ? await authed(() => provider.docStatus(ctx, { id: d.remote_id! }, doc)) : null
        if (!st || st.status === 'deleted' || st.status === 'voided') { await deps.store.updateDocument(d.id, { payments_status: 'none', last_error: 'deleted in the accounting program' }); continue }
        if (st.status === 'draft') continue
        const ids = st.paidMinor >= doc.totalMinor ? [] : await authed(() => provider.addPayments(ctx, st, input))
        await deps.store.updateDocument(d.id, { status: 'sent', payments_status: 'sent', remote_payment_ids: [...(d.remote_payment_ids ?? []), ...ids], sent_at: now.toISOString(), last_error: null })
        res.sent.push(d.reference)
        continue
      }
      // 🔴 IDEMPOTENT: the reference first — a timeout after the program saved it must never make a second one
      let remote: RemoteDoc | null = await authed(() => provider.findDoc(ctx, doc))
      if (!remote) remote = await authed(() => provider.createDoc(ctx, input))
      const hasPayments = PAY_TYPES.some(t => doc.payments[t] > 0)
      if (remote.status === 'draft') {
        await deps.store.updateDocument(d.id, { status: 'draft', provider: conn.provider, remote_id: remote.id, payments_status: hasPayments ? 'waiting' : 'none', attempts: d.attempts + 1, last_error: null, next_attempt_at: null, sent_at: now.toISOString() })
        res.drafted.push(d.reference)
      } else {
        const ids = remote.paidMinor >= doc.totalMinor || !hasPayments ? [] : await authed(() => provider.addPayments(ctx, remote!, input))
        await deps.store.updateDocument(d.id, { status: 'sent', provider: conn.provider, remote_id: remote.id, payments_status: hasPayments ? 'sent' : 'none', remote_payment_ids: ids,
          attempts: d.attempts + 1, last_error: null, next_attempt_at: null, sent_at: now.toISOString() })
        res.sent.push(d.reference)
      }
      if (d.kind === 'sales') {
        const last: LastSent = { at: now.toISOString(), day: d.trading_day, amountMinor: doc.totalMinor, currency: summary.currency, reference: d.reference }
        if (!conn.last_sent || conn.last_sent.day <= d.trading_day) { await deps.store.updateConnection(conn.truck_id, { last_sent: last }); conn.last_sent = last }
      }
    } catch (e) {
      if (e instanceof ProviderError && e.kind === 'revoked') { res.revoked = true; return res }
      if (e instanceof ProviderError && (e.kind === 'account_missing' || e.kind === 'tax_changed')) {
        const part = /tax/i.test(e.message) || e.kind === 'tax_changed' ? 'tax' : ((/for (\w+)/.exec(e.message)?.[1] ?? 'sales') as MappingProblem['part'])
        await deps.store.updateConnection(conn.truck_id, { status: 'paused', pause_reason: e.kind, pause_part: part })
        res.paused = { reason: e.kind, part }
        return res
      }
      await failed(deps, conn, d, e, res)
      if (e instanceof ProviderError && e.retryAfterMs) { res.rateLimited = true; return res }
    }
  }
  return res
}

async function failed(deps: PostDeps, conn: ConnRow, d: DocRow, e: unknown, res: PostResult) {
  const now = deps.now()
  const attempts = d.attempts + 1
  const wait = e instanceof ProviderError && e.retryAfterMs ? Math.max(e.retryAfterMs, MIN) : backoffMs(attempts)
  const first = d.first_failed_at ?? now.toISOString()
  const patch: Partial<DocRow> = { status: 'failed', provider: conn.provider, attempts, first_failed_at: first, last_error: errText(e), next_attempt_at: new Date(now.getTime() + wait).toISOString() }
  if (!d.failure_emailed_at && now.getTime() - Date.parse(first) >= FAILURE_NOTICE_MS) {
    try { await deps.notify(conn.truck_id, conn.provider, d.trading_day); patch.failure_emailed_at = now.toISOString() } catch (err) { console.error('[accounting] the failure email was not sent:', errText(err)) }
  }
  await deps.store.updateDocument(d.id, patch)
  Object.assign(d, patch)
  res.failed.push(d.reference)
}

/** The cron's run: every connection, one at a time, within a time budget. */
export async function runPosting(deps: PostDeps, budgetMs = 240000): Promise<PostResult[]> {
  const started = Date.now()
  const out: PostResult[] = []
  for (const c of await deps.store.connections()) {
    if (Date.now() - started > budgetMs) break
    try { out.push(await postTruck(deps, c)) } catch (e) { console.error(`[accounting] ${c.truck_id}: the run stopped (the next one retries):`, errText(e)) }
  }
  return out
}
