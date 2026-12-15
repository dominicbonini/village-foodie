// lib/operator-welcome-server.ts — the operator welcome email's server side (emails-i18n-1, 15 December 2026; Part C).
// Gathers the facts (the truck's name, its country's language, app stores and contact address), sends (lib/operator-welcome.ts) and
// RECORDS every attempt in public.operator_welcome_emails (migration 20261158), so a failed send is never lost: Admin reads the
// latest attempt per truck (welcomeStatusFor) and can resend.
// SERVER ONLY (service role). `db` is passed in so the checks can run it against an in-memory fake.
import 'server-only'
import { localeForTruck } from '@/lib/i18n/server-locale'
import { countryEmail } from '@/lib/contact-address'
import { readMailAliases } from '@/lib/contact-address-server'
import { HATCHGRAB_HELLO } from '@/lib/email-config'
import { appStoreUrlFor, GOOGLE_PLAY_URL } from '@/lib/app-badges'
import { composeOperatorWelcome, sendWelcomeEmail, scrubError, type WelcomeFacts, type WelcomeSendResult } from '@/lib/operator-welcome'

/** The temporary password rule, unchanged (moved here from create-operator so the resend uses the very same one). */
export function generateTempPassword(): string {
  const chars = 'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789'
  return Array.from({ length: 12 }, () =>
    chars[Math.floor(Math.random() * chars.length)]
  ).join('')
}

export type WelcomeKind = 'created' | 'resend' | 'resend_new_password'

export interface WelcomeAttempt {
  kind: WelcomeKind; status: 'sent' | 'failed'; attemptedAt: string; providerMessageId: string | null; error: string | null; locale: string | null
}

// A minimal structural view of the Supabase client — only what is used here, so a fake can stand in.
type Q = PromiseLike<{ data: unknown; error: { message: string } | null }>
interface Db {
  from(table: string): {
    select(cols: string): { eq(c: string, v: string): { maybeSingle(): Q; order(c: string, o: { ascending: boolean }): { limit(n: number): Q } } }
    insert(row: Record<string, unknown>): Q
  }
}

export interface WelcomeDeps {
  db: Db
  fetchImpl?: typeof fetch
  apiKey?: string
  /** The mail aliases list (outreach_settings 'mail_aliases'); defaults to the live read, [] when it fails. */
  aliases?: () => Promise<string[]>
  base?: string
  now?: () => Date
}

/** Everything the email needs about the truck. Throws only when the truck cannot be read. */
export async function welcomeFactsFor(deps: WelcomeDeps, truckId: string): Promise<{ locale: string; truckName: string; replyTo: string; stores: WelcomeFacts['stores']; appStoreUrl: string; country: string | null }> {
  const { data: truck, error } = await deps.db.from('trucks').select('id, name, country').eq('id', truckId).maybeSingle()
  if (error || !truck) throw new Error(`truck ${truckId} not found`)
  const tr = truck as { name?: string | null; country?: string | null }
  const locale = await localeForTruck(tr)
  let stores = { ios: false, android: false }
  if (tr.country) {
    const { data: cs } = await deps.db.from('country_settings').select('ios_app_available, android_app_available').eq('country_code', tr.country).maybeSingle()
    const row = (cs ?? {}) as { ios_app_available?: boolean | null; android_app_available?: boolean | null }
    stores = { ios: row.ios_app_available === true, android: row.android_app_available === true }
  }
  const aliases = await (deps.aliases ?? readMailAliases)().catch(() => [] as string[])
  return {
    locale,
    // The truck's own name, as stored; an empty one cannot happen for a truck Admin opens, but never print "undefined".
    truckName: (tr.name ?? '').trim() || truckId,
    replyTo: countryEmail(locale, aliases) || HATCHGRAB_HELLO,
    stores,
    appStoreUrl: appStoreUrlFor(tr.country),
    country: tr.country ?? null,
  }
}

/** Compose, send and record one welcome email. Never throws for a failed SEND (that is recorded and returned); a failed RECORD is
 *  logged and reported in `recorded: false` so the caller can say so. */
export async function sendAndRecordWelcome(deps: WelcomeDeps, a: {
  operatorId: string; truckId: string; email: string; password: string | null; kind: WelcomeKind; sentBy: string | null
}): Promise<{ result: WelcomeSendResult; recorded: boolean; locale: string | null; attemptedAt: string }> {
  const attemptedAt = (deps.now ?? (() => new Date()))().toISOString()
  let result: WelcomeSendResult
  let locale: string | null = null
  try {
    const facts = await welcomeFactsFor(deps, a.truckId)
    locale = facts.locale
    const msg = composeOperatorWelcome({
      locale: facts.locale, truckName: facts.truckName, email: a.email, password: a.password,
      base: deps.base ?? process.env.NEXT_PUBLIC_HATCHGRAB_URL ?? 'https://www.hatchgrab.com',
      stores: facts.stores, appStoreUrl: facts.appStoreUrl, googlePlayUrl: GOOGLE_PLAY_URL,
    })
    result = await sendWelcomeEmail({ ...msg, to: a.email, replyTo: facts.replyTo }, deps.fetchImpl ?? fetch, 'apiKey' in deps ? deps.apiKey : process.env.BREVO_API_KEY)
  } catch (err) {
    result = { ok: false, error: scrubError(err instanceof Error ? err.message : 'could not build the email') }
  }
  const { error } = await deps.db.from('operator_welcome_emails').insert({
    operator_id: a.operatorId, truck_id: a.truckId, kind: a.kind, status: result.ok ? 'sent' : 'failed', attempted_at: attemptedAt,
    provider_message_id: result.ok ? result.messageId : null, error: result.ok ? null : result.error, locale, sent_by: a.sentBy,
  })
  if (error) console.error('[operator-welcome] could not record the attempt:', error.message)
  if (!result.ok) console.error('[operator-welcome] welcome email failed:', result.error)
  return { result, recorded: !error, locale, attemptedAt }
}

/** The truck's latest welcome attempt, or null when none was ever recorded (an account made before emails-i18n-1). */
export async function welcomeStatusFor(db: Db, truckId: string): Promise<WelcomeAttempt | null> {
  const { data, error } = await db.from('operator_welcome_emails')
    .select('kind, status, attempted_at, provider_message_id, error, locale').eq('truck_id', truckId)
    .order('attempted_at', { ascending: false }).limit(1)
  if (error) throw new Error(`welcome status: ${error.message}`)
  const r = (data as Record<string, unknown>[] | null)?.[0]
  if (!r) return null
  return {
    kind: r.kind as WelcomeKind, status: r.status as 'sent' | 'failed', attemptedAt: String(r.attempted_at),
    providerMessageId: (r.provider_message_id as string | null) ?? null, error: (r.error as string | null) ?? null, locale: (r.locale as string | null) ?? null,
  }
}
