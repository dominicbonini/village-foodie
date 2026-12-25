// lib/loyalty/wallet/config.ts — loyalty-2 stage 2 (25 December 2026, docs/loyalty-2-report.md): the Wallet accounts, from environment
// variables ONLY. Dominic hasn't set up the Apple or Google accounts yet: with any variable missing that platform is OFF — its button is
// hidden on the order confirmation, its routes answer 404 and the loyalty job pushes nothing. Nothing breaks.
//
//   Apple (all five needed):
//     APPLE_WALLET_PASS_TYPE_ID      e.g. pass.com.hatchgrab.stampcard
//     APPLE_WALLET_TEAM_ID           the 10-character Team ID
//     APPLE_WALLET_CERT_PEM          the Pass Type ID certificate (PEM text, or the PEM base64-encoded)
//     APPLE_WALLET_KEY_PEM           its private key (PEM text, or base64 of it)
//     APPLE_WALLET_WWDR_PEM          Apple's WWDR intermediate certificate (G4), PEM or base64
//     APPLE_WALLET_KEY_PASSPHRASE    optional — only if the private key is encrypted
//   Google (all three needed):
//     GOOGLE_WALLET_ISSUER_ID        the numeric issuer id from the Google Pay & Wallet Console
//     GOOGLE_WALLET_SA_EMAIL         the service account's email
//     GOOGLE_WALLET_SA_KEY_PEM       the service account's private key (the JSON key file's "private_key", PEM or base64)
// The pass web service's address is HATCHGRAB_PUBLIC_ORIGIN (lib/brand.ts) — always https in production.
// Values are read per call (never cached at import), so a test can set and clear them.
import { GOOGLE_WALLET_COUNTRIES } from './google-countries'

/** PEM text as pasted into an environment variable: real newlines, "\n" escapes, or the whole PEM base64-encoded. */
export function pemOf(v: string | undefined | null): string | null {
  if (!v || !v.trim()) return null
  let s = v.trim()
  if (!s.includes('-----BEGIN')) {
    try { s = Buffer.from(s, 'base64').toString('utf8').trim() } catch { return null }
    if (!s.includes('-----BEGIN')) return null
  }
  return s.replace(/\\n/g, '\n')
}

export interface AppleWalletConfig { passTypeId: string; teamId: string; certPem: string; keyPem: string; keyPassphrase: string | null; wwdrPem: string }
export interface GoogleWalletConfig { issuerId: string; saEmail: string; saKeyPem: string }

export function appleConfig(env: NodeJS.ProcessEnv = process.env): AppleWalletConfig | null {
  const passTypeId = env.APPLE_WALLET_PASS_TYPE_ID?.trim(), teamId = env.APPLE_WALLET_TEAM_ID?.trim()
  const certPem = pemOf(env.APPLE_WALLET_CERT_PEM), keyPem = pemOf(env.APPLE_WALLET_KEY_PEM), wwdrPem = pemOf(env.APPLE_WALLET_WWDR_PEM)
  if (!passTypeId || !teamId || !certPem || !keyPem || !wwdrPem) return null
  return { passTypeId, teamId, certPem, keyPem, wwdrPem, keyPassphrase: env.APPLE_WALLET_KEY_PASSPHRASE || null }
}

export function googleConfig(env: NodeJS.ProcessEnv = process.env): GoogleWalletConfig | null {
  const issuerId = env.GOOGLE_WALLET_ISSUER_ID?.trim(), saEmail = env.GOOGLE_WALLET_SA_EMAIL?.trim(), saKeyPem = pemOf(env.GOOGLE_WALLET_SA_KEY_PEM)
  if (!issuerId || !/^\d+$/.test(issuerId) || !saEmail || !saKeyPem) return null
  return { issuerId, saEmail, saKeyPem }
}

/** Google Wallet only where Google offers it (lib/loyalty/wallet/google-countries.ts — keep that list up to date). */
export const googleWalletCountry = (country: string | null | undefined): boolean => !!country && GOOGLE_WALLET_COUNTRIES.has(country.toUpperCase())

/** What the order confirmation may offer for a truck in `country`: each platform only when configured (and, for Google, available there). */
export function walletOffer(country: string | null | undefined, env: NodeJS.ProcessEnv = process.env): { apple: boolean; google: boolean } {
  return { apple: !!appleConfig(env), google: !!googleConfig(env) && googleWalletCountry(country) }
}
