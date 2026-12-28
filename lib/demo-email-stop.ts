// lib/demo-email-stop.ts — demo-emails-dedupe-2 (28 December 2026, docs/demo-emails-dedupe-2-report.md): "STOP THESE EMAILS".
//
// The founder follow-up and the day-11 reminder carry a one-click link (no login) and RFC 8058 one-click headers. Pressing it puts the
// ADDRESS on public.demo_email_stops (migration 20261194); both emails check that list before they send, for every demo of that address.
// Admin › Demos has the same action ("No more demo emails").
//
// 🔴 PRIVACY: the list keeps a SHA-256 hash of the lowercase address, never the address itself — enough to say "this address asked us to
// stop" when an email is about to go, and nothing more. It outlives the demos (a stop must stay a stop).
// 🔴 THE LINK CANNOT BE FORGED FOR SOMEONE ELSE: it carries the hash and an HMAC of it (keyed with DEMO_EMAIL_STOP_SECRET, else the
// service-role key — the precedent of lib/audit/pseudonymise.ts), so only a link we sent stops an address.
// The demo-link email ("Your HatchGrab demo link") is not on this list's rules: it is sent only when the visitor asks for it on screen.
import { createHash, createHmac, timingSafeEqual } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import { normaliseDemoEmail } from '@/lib/demo-email-once'

export const DEMO_EMAIL_STOPS_TABLE = 'demo_email_stops'
export type StopSource = 'link' | 'one_click' | 'admin'

/** The stored form of an address: SHA-256 (hex) of the trimmed, lowercase address. */
export const demoEmailHash = (email: string): string => createHash('sha256').update(normaliseDemoEmail(email), 'utf8').digest('hex')
export const isDemoEmailHash = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{64}$/.test(v)

function secret(): string {
  return process.env.DEMO_EMAIL_STOP_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY || ''
}
/** The link's signature for a hash (32 hex characters). Empty when the server has no secret at all (then no link is valid). */
export function stopSignature(hash: string): string {
  const k = secret()
  return k ? createHmac('sha256', k).update(`demo-email-stop:${hash}`, 'utf8').digest('hex').slice(0, 32) : ''
}
export function validStopLink(hash: unknown, sig: unknown): hash is string {
  if (!isDemoEmailHash(hash) || typeof sig !== 'string' || !/^[0-9a-f]{32}$/.test(sig)) return false
  const want = stopSignature(hash)
  return want.length === 32 && timingSafeEqual(Buffer.from(want), Buffer.from(sig))
}

/** The "Stop these emails" link for an address, on the given site base, in the email's language. `null` when the server has no secret
 *  (no link could be checked, so none is offered — the email then goes without it). */
export function demoEmailStopUrl(base: string, email: string, locale: string): string | null {
  const h = demoEmailHash(email)
  const sig = stopSignature(h)
  return sig ? `${base.replace(/\/$/, '')}/api/demo/email-stop?h=${h}&s=${sig}&l=${encodeURIComponent(locale)}` : null
}

/** Put an address (or its hash) on the list. Idempotent: a second stop keeps the first one's time. */
export async function stopDemoEmails(supabase: SupabaseClient, address: { email: string } | { hash: string }, source: StopSource): Promise<boolean> {
  const hash = 'hash' in address ? address.hash : demoEmailHash(address.email)
  if (!isDemoEmailHash(hash)) return false
  const { error } = await supabase.from(DEMO_EMAIL_STOPS_TABLE).upsert({ email_hash: hash, source }, { onConflict: 'email_hash', ignoreDuplicates: true })
  if (error) { console.error(`[demo-email-stop] could not record a stop (${source}): ${error.message}`); return false }
  return true
}

/** Has this address asked for no more demo emails? `null` = could not tell (the sweeps then hold the email for the next run). */
export async function demoEmailsStopped(supabase: SupabaseClient, email: string): Promise<boolean | null> {
  const { data, error } = await supabase.from(DEMO_EMAIL_STOPS_TABLE).select('email_hash').eq('email_hash', demoEmailHash(email)).limit(1)
  if (error) { console.warn(`[demo-email-stop] stop list unreadable: ${error.message}`); return null }
  return Array.isArray(data) && data.length > 0
}

/** Which of these hashes are on the list (Admin › Demos shows "Demo emails stopped"). Empty on any error. */
export async function stoppedHashes(supabase: SupabaseClient, hashes: string[]): Promise<Set<string>> {
  const list = [...new Set(hashes.filter(isDemoEmailHash))]
  if (!list.length) return new Set()
  const { data, error } = await supabase.from(DEMO_EMAIL_STOPS_TABLE).select('email_hash').in('email_hash', list)
  if (error) return new Set()
  return new Set(((data ?? []) as { email_hash: string }[]).map(r => r.email_hash))
}

/** RFC 8058 headers for Brevo's `headers`: the mail client's own "Unsubscribe" button posts to the same link. */
export const oneClickHeaders = (url: string): Record<string, string> => ({ 'List-Unsubscribe': `<${url}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' })
