// lib/loyalty/wallet/server.ts — loyalty-2 stage 2 (25 December 2026, docs/loyalty-2-report.md): the pieces the Wallet routes and the
// loyalty job share — the Apple pass response, the "Add to Google Wallet" link, and the job's sync wired to the environment.
import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { HATCHGRAB_PUBLIC_ORIGIN, brandAssetUrl, ICON_512_PNG } from '@/lib/brand'
import { appleConfig, googleConfig, type AppleWalletConfig, type GoogleWalletConfig } from './config'
import { passState, hashOf, logoBytes, logoStampBytes, type PassRow, type PassState } from './data'
import { buildPkpass, apnsSender, PKPASS_TYPE } from './apple'
import { loyaltyClass, loyaltyObject, upsert, saveLink } from './google'
import { syncPasses, type SyncResult } from './sync'
import type { StripMark } from './strip'
import { pictureSvg } from '../picture-server'

export const walletOrigin = () => HATCHGRAB_PUBLIC_ORIGIN.replace(/\/$/, '')
export const fallbackLogoUrl = () => brandAssetUrl(ICON_512_PNG)   // Google's programLogo when the truck has no logo: the HatchGrab bolt

/** stamps-colour-1: what the strip's stamps show — the logo stamp (in colour), else the emoji's bundled picture. */
async function stripMark(s: PassState): Promise<StripMark> {
  const png = await logoStampBytes(s)
  return png ? { kind: 'logo', png } : { kind: 'emoji', svg: await pictureSvg(s.stamp.kind === 'emoji' ? s.stamp.emoji : null) }
}

/** The .pkpass for a pass, with Last-Modified (Wallet's If-Modified-Since). */
export async function applePassBytes(db: SupabaseClient, p: PassRow, cfg: AppleWalletConfig, now: Date = new Date()): Promise<{ bytes: Buffer; state: PassState } | null> {
  const s = await passState(db, p.cardId, p.locale, now)
  if (!s) return null
  const bytes = await buildPkpass(s, p, cfg, walletOrigin(), { logo: await logoBytes(s.logoUrl), mark: await stripMark(s), now })
  return { bytes, state: s }
}
export const pkpassHeaders = (p: PassRow, updatedAt: string) => ({ 'content-type': PKPASS_TYPE, 'content-disposition': `attachment; filename="loyalty-card.pkpass"`,
  'last-modified': new Date(updatedAt).toUTCString(), 'cache-control': 'no-store' })

/** On a tap: the class and the object made (or brought up to date) at Google, then the signed save link. */
export async function googleSaveLink(db: SupabaseClient, p: PassRow, cfg: GoogleWalletConfig, fetchImpl: typeof fetch = fetch, now: Date = new Date()): Promise<{ url: string; hash: string } | null> {
  const s = await passState(db, p.cardId, p.locale, now)
  if (!s) return null
  await upsert(cfg, 'loyaltyClass', loyaltyClass(cfg, s, fallbackLogoUrl()), fetchImpl)
  await upsert(cfg, 'loyaltyObject', loyaltyObject(cfg, s, p), fetchImpl)
  return { url: saveLink(cfg, p, walletOrigin(), now), hash: hashOf(s) }
}

/** The loyalty job's Wallet step, from the environment (nothing when neither platform is configured). */
export async function walletSync(db: SupabaseClient, now: Date = new Date()): Promise<SyncResult | null> {
  const a = appleConfig(), g = googleConfig()
  if (!a && !g) return null
  return syncPasses(db, { now, apple: a ? { cfg: a, sender: () => apnsSender(a) } : null, google: g ? { cfg: g, fallbackLogoUrl: fallbackLogoUrl() } : null })
}
