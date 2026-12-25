// lib/accounting/service.ts — accounting-1 (25 December 2026, docs/accounting-1-report.md): THE DIRECT CONNECTION, server side.
//   • supabasePostStore / postDepsFor — the database and the real programs for lib/accounting/post.ts (the cron and "Send now");
//   • accountingPage — what Manage › Settings › Accounting shows, in one read (the program's chart refreshed on open, the cached copy
//     when the program can't be reached);
//   • saveAccounting (the "where each part goes" picks and the drafts switch), createAccounts ("Create these for me"), sendNow,
//     disconnect (tokens removed at the program and here; days already sent stay), saveNewConnection (the OAuth callback).
// Service role only. Never reads a customer's name, email or phone.
import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { supabaseCloseStore } from '@/lib/accounting/store'
import { truckBooks, fileWords } from '@/lib/accounting/export'
import { configuredProviders, providerConfigured, clientOf, quickBooksEnvironment, type ProviderId } from '@/lib/accounting/config'
import { encryptToken, decryptToken } from '@/lib/accounting/crypto'
import { xero } from '@/lib/accounting/providers/xero'
import { quickbooks, setQuickBooksBase } from '@/lib/accounting/providers/quickbooks'
import type { Chart, Connected, Provider } from '@/lib/accounting/providers/types'
import { accessToken, postTruck, type ConnRow, type DocRow, type PostDeps, type PostStore, type PostResult } from '@/lib/accounting/post'
import { ACCOUNT_ROWS, CREATED, PAYMENT_ROWS, choicesFor, defaultMapping, taxChoicesFor, taxKeysFor, type AccountRow } from '@/lib/accounting/mapping'
import type { Mapping, MappedRef } from '@/lib/accounting/coding'
import { addDays, tradingDayOf, type DaySummary, type Line } from '@/lib/accounting/model'
import { composeAccountingFailureEmail } from '@/lib/accounting/email'
import { sendConfirmationEmail } from '@/lib/email'
import { isDemoIdentifier } from '@/lib/demo'
import { formatMinor } from '@/lib/money-format'
import { intlDateLocale } from '@/lib/time-utils'
import { manageTabHref } from '@/lib/manage-links'
import { HATCHGRAB_PUBLIC_ORIGIN } from '@/lib/brand'
import { translatorFor } from '@/lib/i18n/translator'
import '@/lib/i18n/catalog/manageSettings'

type Truck = Record<string, unknown> & { id: string; name?: string | null; country?: string | null; operator_id?: string | null; dashboard_token?: string | null }

type CreatedRow = 'online' | 'card' | 'cash' | 'unmarked' | 'tips'
export const PROGRAM_NAMES: Record<ProviderId, string> = { xero: 'Xero', quickbooks: 'QuickBooks' }
export const providerOf = (p: ProviderId): Provider => { if (p === 'quickbooks') setQuickBooksBase(quickBooksEnvironment()); return p === 'xero' ? xero : quickbooks }
const CONN_COLS = 'truck_id, provider, tenant_id, org_name, region, access_token_enc, refresh_token_enc, access_expires_at, refresh_expires_at, token_version, '
  + 'status, pause_reason, pause_part, mapping, drafts, chart, chart_at, start_day, last_sent'
const DOC_COLS = 'id, truck_id, book, trading_day, kind, reference, credit, total_minor, currency, status, provider, remote_id, remote_payment_ids, payments_status, '
  + 'attempts, next_attempt_at, first_failed_at, last_error, failure_emailed_at, sent_at'

export function supabasePostStore(db: SupabaseClient): PostStore {
  const fail = (what: string, e: { message: string } | null) => { if (e) throw new Error(`[accounting] ${what}: ${e.message}`) }
  return {
    async connections() {
      const { data, error } = await db.from('accounting_connections').select(CONN_COLS).in('status', ['active', 'paused']).order('truck_id')
      fail('connections read failed', error)
      return (data ?? []) as unknown as ConnRow[]
    },
    async connection(truckId) {
      const { data, error } = await db.from('accounting_connections').select(CONN_COLS).eq('truck_id', truckId).maybeSingle()
      fail('connection read failed', error)
      return (data ?? null) as unknown as ConnRow | null
    },
    async updateConnection(truckId, patch) {
      const { error } = await db.from('accounting_connections').update({ ...patch, updated_at: new Date().toISOString() }).eq('truck_id', truckId)
      fail('connection update failed', error)
    },
    async claimRefresh(truckId, version, now) {
      const { data, error } = await db.rpc('accounting_claim_refresh', { p_truck_id: truckId, p_version: version, p_now: now.toISOString() })
      fail('refresh claim failed', error)
      return data === true
    },
    async saveTokens(truckId, version, access, refresh, accessExp, refreshExp) {
      const { data, error } = await db.rpc('accounting_save_tokens', { p_truck_id: truckId, p_version: version, p_access: access, p_refresh: refresh,
        p_access_expires: accessExp.toISOString(), p_refresh_expires: refreshExp.toISOString() })
      fail('token save failed', error)
      return data === true
    },
    async openDocuments(truckId, fromDay) {
      const { data, error } = await db.from('accounting_documents').select(DOC_COLS).eq('truck_id', truckId).gte('trading_day', fromDay)
        .or('status.in.(pending,failed),and(status.eq.draft,payments_status.eq.waiting)').order('trading_day').limit(500)
      fail('documents read failed', error)
      return (data ?? []) as unknown as DocRow[]
    },
    async updateDocument(id, patch) {
      const { error } = await db.from('accounting_documents').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', id)
      fail('document update failed', error)
    },
    async day(truckId, book, day) {
      const { data, error } = await db.from('accounting_days').select('summary').eq('truck_id', truckId).eq('book', book).eq('trading_day', day).maybeSingle()
      fail('day read failed', error)
      return (data?.summary ?? null) as DaySummary | null
    },
  }
}

async function truckRow(db: SupabaseClient, truckId: string): Promise<Truck | null> {
  const { data } = await db.from('trucks').select('*').eq('id', truckId).maybeSingle()
  return (data ?? null) as Truck | null
}

/** How each line and each document reads in the program: "Food and drink sales · 20%", and the payment split. */
export function lineWords(locale: string, fmt: { currency: string; locale: string }) {
  const w = fileWords(locale, fmt)
  return {
    describe: (l: Line) => (l.treatment === 'taxable' && l.rateMilli ? `${w.part(l.part)} · ${(l.rateMilli / 1000).toLocaleString(locale)}%` : w.part(l.part)),
    memo: (d: { payments: Parameters<typeof w.paidLine>[0] }, currency: string) => w.paidLine(d.payments, currency),
  }
}

export function postDepsFor(db: SupabaseClient): PostDeps {
  return {
    store: supabasePostStore(db),
    close: supabaseCloseStore(db),
    providers: { xero: providerOf('xero'), quickbooks: providerOf('quickbooks') },
    http: fetch,
    now: () => new Date(),
    seal: encryptToken,
    open: decryptToken,
    client: clientOf,
    async books(truckId) { const t = await truckRow(db, truckId); return t ? truckBooks(t) : null },
    async words(truckId) {
      const t = await truckRow(db, truckId)
      const b = await truckBooks(t ?? { id: truckId })
      const lw = lineWords(b.locale, b.fmt)
      return { describe: lw.describe, memo: (d, currency) => lw.memo(d, currency) }
    },
    async notify(truckId, provider, day) {
      const t = await truckRow(db, truckId)
      if (!t?.operator_id || !t.dashboard_token) throw new Error('no operator')
      const { data: op } = await db.from('operators').select('email').eq('id', t.operator_id).maybeSingle()
      if (!op?.email) throw new Error('no operator email')
      const b = await truckBooks(t)
      const mail = composeAccountingFailureEmail({ locale: b.locale, truckName: String(t.name ?? ''), program: PROGRAM_NAMES[provider], day: dayText(day, b.locale),
        settingsUrl: `${HATCHGRAB_PUBLIC_ORIGIN}${manageTabHref('settings', { token: String(t.dashboard_token) })}#accounting` })
      const ok = await sendConfirmationEmail({ to: op.email, subject: mail.subject, html: mail.html, text: mail.text, senderName: 'HatchGrab', locale: b.locale })
      if (!ok) throw new Error('send failed')
    },
    isDemo: isDemoIdentifier,
  }
}

export const dayText = (day: string, locale: string) => {
  try { return new Intl.DateTimeFormat(intlDateLocale(locale), { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).format(new Date(`${day}T12:00:00Z`)) } catch { return day }
}
const atText = (iso: string, locale: string, timeZone: string) => {
  try { return new Intl.DateTimeFormat(intlDateLocale(locale), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone }).format(new Date(iso)) } catch { return iso }
}

// ── The Settings page ───────────────────────────────────────────────────────────────────────────────────────────────────────────────
export interface Choice { id: string; label: string }
export interface AccountingView {
  available: true
  /** Programs whose app is set up (env vars). */
  providers: ProviderId[]
  planAllows: boolean
  taxWord: string
  connection: null | {
    provider: ProviderId; program: string; orgName: string | null
    status: 'active' | 'paused' | 'revoked'; pauseReason: string | null; pausePart: string | null; pausePartLabel: string | null
    drafts: boolean; draftsAvailable: boolean
    lastSent: null | { at: string; day: string; amount: string; reference: string }
    failure: null | { day: string }
    rows: { row: AccountRow; picked: string | null; choices: Choice[] }[]
    taxRows: { key: string; rateMilli: number | null; picked: string | null; choices: Choice[] }[]
    /** Rows "Create these for me" would fill (their account is missing). */
    creatable: AccountRow[]
    chartAt: string | null
    /** The chart could not be refreshed now (the cached copy is shown). */
    stale: boolean
  }
}

const accLabel = (a: { code: string | null; name: string }) => (a.code ? `${a.code} · ${a.name}` : a.name)

async function truckRates(db: SupabaseClient, truck: Truck, rule: { rateMilli: number | null }): Promise<(number | null)[]> {
  const rates: (number | null)[] = [rule.rateMilli]
  const { data } = await db.from('menu_items_db').select('tax_rate_milli').eq('truck_id', truck.id).eq('is_active', true).not('tax_rate_milli', 'is', null).limit(1000)
  for (const r of (data ?? []) as { tax_rate_milli: number | null }[]) rates.push(r.tax_rate_milli)
  const { data: days } = await db.from('accounting_days').select('summary').eq('truck_id', truck.id).order('trading_day', { ascending: false }).limit(31)
  for (const d of (days ?? []) as { summary: DaySummary }[]) for (const doc of [d.summary.sales, d.summary.adjustment]) for (const l of doc?.lines ?? []) rates.push(l.treatment === 'taxable' ? l.rateMilli : l.treatment === 'zero' ? 0 : null)
  return rates
}

export function rowLabel(t: (k: string, p?: Record<string, string>) => string, part: string | null, taxWord: string): string | null {
  if (!part) return null
  if (part === 'tax') return t('accounting.row.tax', { tax: taxWord })
  return t(`accounting.row.${part}`)
}

export async function accountingPage(db: SupabaseClient, truck: Truck, planAllows: boolean): Promise<AccountingView | { available: false }> {
  const providers = configuredProviders()
  if (!providers.length) return { available: false }
  const b = await truckBooks(truck)
  const t = translatorFor(b.locale, 'manageSettings')
  const { loadChargeRules } = await import('@/lib/order-charge-rules')
  const taxWord = (await loadChargeRules(truck as never)).taxLabel || 'VAT'
  const store = supabasePostStore(db)
  const conn = await store.connection(truck.id)
  if (!conn || !providerConfigured(conn.provider)) return { available: true, providers, planAllows, taxWord, connection: null }
  // the chart: refreshed on open (cached when the program can't be reached)
  let chart: Chart | null = conn.chart, stale = false
  if (conn.status !== 'revoked' && planAllows) {
    try {
      const deps = postDepsFor(db)
      const access = await accessToken(deps, conn)
      chart = await providerOf(conn.provider).chart({ access, tenantId: conn.tenant_id, http: fetch, currency: b.currency, region: conn.region })
      await store.updateConnection(truck.id, { chart, chart_at: new Date().toISOString() })
      conn.chart_at = new Date().toISOString()
    } catch (e) { stale = true; console.error('[accounting] chart refresh failed (cached copy shown):', e instanceof Error ? e.message : e) }
  }
  const after = await store.connection(truck.id) ?? conn
  const c: Chart = chart ?? { accounts: [], taxes: [] }
  const keys = taxKeysFor(await truckRates(db, truck, b.rule))
  const m = after.mapping ?? {}
  const rows = ACCOUNT_ROWS.map(row => ({ row, picked: m.accounts?.[row]?.id ?? null, choices: choicesFor(c, row).map(a => ({ id: a.id, label: accLabel(a) })) }))
  const taxRows = keys.map(key => ({ key, rateMilli: key.startsWith('taxable:') ? Number(key.split(':')[1]) : key === 'zero' ? 0 : null, picked: m.tax?.[key]?.id ?? null,
    choices: taxChoicesFor(c, key).map(x => ({ id: x.id, label: x.name })) }))
  const creatable = (Object.keys(CREATED) as AccountRow[]).filter(row => { const p = m.accounts?.[row]; return !p || !c.accounts.some(a => a.id === p.id && a.active) })
  const { data: failedDoc } = await db.from('accounting_documents').select('trading_day, first_failed_at').eq('truck_id', truck.id).eq('status', 'failed')
    .lte('first_failed_at', new Date(Date.now() - 24 * 3600 * 1000).toISOString()).order('trading_day').limit(1).maybeSingle()
  const ls = after.last_sent
  return {
    available: true, providers, planAllows, taxWord,
    connection: {
      provider: after.provider, program: PROGRAM_NAMES[after.provider], orgName: after.org_name, status: after.status, pauseReason: after.pause_reason,
      pausePart: after.pause_part, pausePartLabel: rowLabel(t as unknown as (k: string, p?: Record<string, string>) => string, after.pause_part, taxWord),
      drafts: after.drafts, draftsAvailable: providerOf(after.provider).drafts,
      lastSent: ls ? { at: atText(ls.at, b.locale, b.timeZone), day: dayText(ls.day, b.locale), amount: formatMinor(ls.amountMinor, { ...b.fmt, currency: ls.currency }), reference: ls.reference } : null,
      failure: failedDoc ? { day: dayText(String(failedDoc.trading_day), b.locale) } : null,
      rows, taxRows, creatable, chartAt: after.chart_at, stale,
    },
  }
}

/** The picks and the drafts switch. Every pick must be one of the program's own accounts / rates (the cached chart). Saving clears a pause
 *  that a pick caused — the next run checks everything again before it sends. */
export async function saveAccounting(db: SupabaseClient, truck: Truck, body: Record<string, unknown>): Promise<{ ok: true } | { ok: false; reason: string }> {
  const store = supabasePostStore(db)
  const conn = await store.connection(truck.id)
  if (!conn || conn.status === 'revoked') return { ok: false, reason: 'not_connected' }
  const chart: Chart = conn.chart ?? { accounts: [], taxes: [] }
  const mapping: Mapping & { contactId?: string } = { ...conn.mapping, accounts: { ...(conn.mapping.accounts ?? {}) }, tax: { ...(conn.mapping.tax ?? {}) } }
  const accounts = (body.accounts ?? {}) as Record<string, unknown>
  for (const [row, id] of Object.entries(accounts)) {
    if (!(ACCOUNT_ROWS as readonly string[]).includes(row)) return { ok: false, reason: 'bad_row' }
    const a = choicesFor(chart, row as AccountRow).find(x => x.id === id)
    if (!a) return { ok: false, reason: 'bad_account' }
    mapping.accounts![row as AccountRow] = { id: a.id, code: a.code, name: a.name }
  }
  const tax = (body.tax ?? {}) as Record<string, unknown>
  for (const [key, id] of Object.entries(tax)) {
    if (!/^(none|zero|exempt|taxable:\d{1,6})$/.test(key)) return { ok: false, reason: 'bad_row' }
    const x = taxChoicesFor(chart, key).find(r => r.id === id)
    if (!x) return { ok: false, reason: 'bad_account' }
    mapping.tax![key] = { id: x.id, name: x.name, rateMilli: x.rateMilli } satisfies MappedRef
  }
  const patch: Partial<ConnRow> = { mapping }
  if (typeof body.drafts === 'boolean') patch.drafts = body.drafts
  if (conn.status === 'paused' && (Object.keys(accounts).length || Object.keys(tax).length)) Object.assign(patch, { status: 'active', pause_reason: null, pause_part: null })
  await store.updateConnection(truck.id, patch)
  return { ok: true }
}

/** "Create these for me": the missing clearing accounts (Stripe clearing, Card reader clearing, Cash takings, Walk-up takings) and Tips, in the
 *  truck's language, then picked. An account already there under that name is used, not made twice. */
export async function createAccounts(db: SupabaseClient, truck: Truck): Promise<{ ok: true; created: string[] } | { ok: false; reason: string }> {
  const store = supabasePostStore(db)
  const conn = await store.connection(truck.id)
  if (!conn || conn.status === 'revoked') return { ok: false, reason: 'not_connected' }
  const b = await truckBooks(truck)
  const t = translatorFor(b.locale, 'manageSettings')
  const deps = postDepsFor(db)
  const provider = providerOf(conn.provider)
  try {
    const ctx = { access: await accessToken(deps, conn), tenantId: conn.tenant_id, http: fetch, currency: b.currency, region: conn.region }
    let chart = await provider.chart(ctx)
    const mapping: Mapping & { contactId?: string } = { ...conn.mapping, accounts: { ...(conn.mapping.accounts ?? {}) } }
    const created: string[] = []
    const taken = new Set(chart.accounts.map(a => a.code ?? '').filter(Boolean))
    for (const row of Object.keys(CREATED) as AccountRow[]) {
      const p = mapping.accounts![row]
      if (p && chart.accounts.some(a => a.id === p.id && a.active)) continue
      const name = t(`accounting.accountName.${row as CreatedRow}`)
      const existing = chart.accounts.find(a => a.active && a.name.trim().toLowerCase() === name.trim().toLowerCase() && (row === 'tips' || a.payable))
      const a = existing ?? await provider.createAccount(ctx, { name, kind: CREATED[row]!, taken })
      if (a.code) taken.add(a.code)
      if (!existing) { created.push(name); chart = { ...chart, accounts: [...chart.accounts, a] } }
      mapping.accounts![row] = { id: a.id, code: a.code, name: a.name }
    }
    const patch: Partial<ConnRow> = { mapping, chart, chart_at: new Date().toISOString() }
    if (conn.status === 'paused' && conn.pause_part && (PAYMENT_ROWS as readonly string[]).concat('tips').includes(conn.pause_part)) Object.assign(patch, { status: 'active', pause_reason: null, pause_part: null })
    await store.updateConnection(truck.id, patch)
    return { ok: true, created }
  } catch (e) {
    console.error('[accounting] create accounts failed:', e instanceof Error ? e.message : e)
    return { ok: false, reason: 'program_failed' }
  }
}

/** "Send now": completed days not yet sent, without waiting for 05:00 or a retry's backoff. */
export async function sendNow(db: SupabaseClient, truck: Truck): Promise<{ ok: true; result: PostResult } | { ok: false; reason: string }> {
  const store = supabasePostStore(db)
  const conn = await store.connection(truck.id)
  if (!conn || conn.status !== 'active') return { ok: false, reason: conn?.status === 'paused' ? 'paused' : 'not_connected' }
  return { ok: true, result: await postTruck(postDepsFor(db), conn, { force: true }) }
}

/** Disconnect: the program is asked to drop the tokens, then the connection row goes (tokens with it). Days already sent stay. */
export async function disconnect(db: SupabaseClient, truck: Truck): Promise<{ ok: true }> {
  const store = supabasePostStore(db)
  const conn = await store.connection(truck.id)
  if (conn?.refresh_token_enc && providerConfigured(conn.provider)) {
    try { await providerOf(conn.provider).revoke(fetch, clientOf(conn.provider), decryptToken(conn.refresh_token_enc)) } catch (e) { console.error('[accounting] revoke at the program failed (tokens deleted here anyway):', e instanceof Error ? e.message : e) }
  }
  await db.from('accounting_connections').delete().eq('truck_id', truck.id)
  return { ok: true }
}

/** The OAuth callback's save: one connection per truck; defaults picked from the program's chart; nothing before yesterday is ever sent. */
export async function saveNewConnection(db: SupabaseClient, truck: Truck, provider: ProviderId, c: Connected, userId: string | null): Promise<void> {
  const b = await truckBooks(truck)
  const t = translatorFor(b.locale, 'manageSettings')
  const p = providerOf(provider)
  let chart: Chart = { accounts: [], taxes: [] }
  try { chart = await p.chart({ access: c.access, tenantId: c.tenantId, http: fetch, currency: b.currency, region: c.region }) } catch (e) { console.error('[accounting] first chart read failed:', e instanceof Error ? e.message : e) }
  const names = Object.fromEntries((Object.keys(CREATED) as AccountRow[]).map(row => [row, t(`accounting.accountName.${row as CreatedRow}`)]))
  const mapping = defaultMapping(chart, provider, names, taxKeysFor(await truckRates(db, truck, b.rule)), b.country === 'US')
  const today = tradingDayOf(new Date().toISOString(), b.timeZone) ?? new Date().toISOString().slice(0, 10)
  const row = {
    truck_id: truck.id, provider, tenant_id: c.tenantId, org_name: c.orgName, region: c.region, scopes: c.scopes.slice(0, 1000),
    access_token_enc: encryptToken(c.access), refresh_token_enc: encryptToken(c.refresh), access_expires_at: c.accessExpiresAt.toISOString(), refresh_expires_at: c.refreshExpiresAt.toISOString(),
    token_version: 0, refresh_lock_until: null, status: 'active', pause_reason: null, pause_part: null, mapping, drafts: true, chart, chart_at: new Date().toISOString(),
    start_day: addDays(today, -1), last_sent: null, connected_by: userId, updated_at: new Date().toISOString(),
  }
  const { error } = await db.from('accounting_connections').upsert(row, { onConflict: 'truck_id' })
  if (error) throw new Error(`[accounting] connection save failed: ${error.message}`)
}
