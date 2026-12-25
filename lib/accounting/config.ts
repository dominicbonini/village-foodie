// lib/accounting/config.ts — accounting-1 (25 December 2026, docs/accounting-1-report.md): WHICH CONNECTIONS ARE SET UP, from the
// environment. Server only. Nothing is shown — no Settings › Accounting section, no button, no route — for a program whose variables are
// missing, and nothing at all without the token key:
//   XERO_CLIENT_ID, XERO_CLIENT_SECRET                       — the Xero app (developer.xero.com › My Apps)
//   QUICKBOOKS_CLIENT_ID, QUICKBOOKS_CLIENT_SECRET            — the Intuit app (developer.intuit.com › Keys & credentials)
//   QUICKBOOKS_ENVIRONMENT                                    — 'sandbox' (the default) or 'production'
//   ACCOUNTING_TOKEN_KEY                                      — 32 random bytes, base64 or hex: encrypts the stored tokens (AES-256-GCM)
//                                                               and signs the OAuth state
// Callback URLs (register them in each app): https://www.hatchgrab.com/api/accounting/callback/xero and …/callback/quickbooks.
import 'server-only'

export type ProviderId = 'xero' | 'quickbooks'
export const PROVIDERS: readonly ProviderId[] = ['xero', 'quickbooks']
export const PRODUCTION_ORIGIN = 'https://www.hatchgrab.com'

const set = (k: string) => typeof process.env[k] === 'string' && process.env[k]!.trim() !== ''
export function tokenKeyConfigured(): boolean {
  const raw = process.env.ACCOUNTING_TOKEN_KEY?.trim()
  if (!raw) return false
  const key = /^[0-9a-fA-F]{64}$/.test(raw) ? Buffer.from(raw, 'hex') : Buffer.from(raw, 'base64')
  return key.length === 32
}
export function providerConfigured(p: ProviderId): boolean {
  if (!tokenKeyConfigured()) return false
  return p === 'xero' ? set('XERO_CLIENT_ID') && set('XERO_CLIENT_SECRET') : set('QUICKBOOKS_CLIENT_ID') && set('QUICKBOOKS_CLIENT_SECRET')
}
export const configuredProviders = (): ProviderId[] => PROVIDERS.filter(providerConfigured)
export const quickBooksEnvironment = (): 'sandbox' | 'production' => (process.env.QUICKBOOKS_ENVIRONMENT === 'production' ? 'production' : 'sandbox')
export const clientOf = (p: ProviderId) => p === 'xero'
  ? { id: process.env.XERO_CLIENT_ID ?? '', secret: process.env.XERO_CLIENT_SECRET ?? '' }
  : { id: process.env.QUICKBOOKS_CLIENT_ID ?? '', secret: process.env.QUICKBOOKS_CLIENT_SECRET ?? '' }

/** The callback the app is registered with: www.hatchgrab.com in production; the request's own origin in development (Xero and Intuit
 *  both accept http://localhost redirect URIs for testing). */
export function callbackUrl(p: ProviderId, requestOrigin?: string | null): string {
  const origin = process.env.NODE_ENV === 'production' || !requestOrigin ? PRODUCTION_ORIGIN : requestOrigin
  return `${origin}/api/accounting/callback/${p}`
}
