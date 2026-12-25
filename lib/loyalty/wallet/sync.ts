// lib/loyalty/wallet/sync.ts — loyalty-2 stage 2 (25 December 2026, docs/loyalty-2-report.md): KEEPING PASSES IN STEP. Run by the
// 10-minute loyalty job (app/api/cron/loyalty-stamps) after the stamps. For every pass it compares the card NOW (lib/loyalty/wallet/data.ts
// passState: its look and its numbers) with what the pass last showed (`pushed_hash`); when they differ — a stamp, a redemption or a
// restored reward, a reward expiring, a new logo / colour / name — it updates the pass: Apple: `updated_at` moves (Wallet's "last
// modified") and an APNs push goes to each registered device, which then fetches the new pass from the web service; Google: the truck's
// LoyaltyClass (when the look changed) and the object are PATCHed. Nothing happens for a platform that isn't configured. Bounded per run.
import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { passState, hashOf, type PassRow, type Platform } from './data'
import { pushUpdate, type ApnsSend } from './apple'
import { loyaltyClass, patchObject, upsert } from './google'
import type { AppleWalletConfig, GoogleWalletConfig } from './config'

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- rows from the untyped service-role client
type Row = Record<string, any>
export const SYNC_MAX = 500

export interface SyncDeps {
  now?: Date
  apple: { cfg: AppleWalletConfig; sender: () => Promise<{ send: ApnsSend; close: () => void }> } | null
  google: { cfg: GoogleWalletConfig; fetch?: typeof fetch; fallbackLogoUrl: string } | null
}
export interface SyncResult { checked: number; apple: number; google: number; pushes: number; failed: number }

export async function syncPasses(db: SupabaseClient, d: SyncDeps): Promise<SyncResult> {
  const out: SyncResult = { checked: 0, apple: 0, google: 0, pushes: 0, failed: 0 }
  const platforms: Platform[] = [...(d.apple ? ['apple' as const] : []), ...(d.google ? ['google' as const] : [])]
  if (!platforms.length) return out
  const now = d.now ?? new Date()
  const { data, error } = await db.from('loyalty_passes').select('*').in('platform', platforms).is('revoked_at', null)
    .order('pushed_at', { ascending: true, nullsFirst: true }).limit(SYNC_MAX)
  if (error || !data) return out
  const cache = new Map<string, unknown>()
  const classesDone = new Set<string>()
  let apns: { send: ApnsSend; close: () => void } | null = null
  try {
    for (const r of data as Row[]) {
      out.checked++
      const p: PassRow = { id: String(r.id), cardId: String(r.card_id), truckId: String(r.truck_id), platform: r.platform, serial: String(r.serial), authToken: String(r.auth_token),
        qrToken: String(r.qr_token), locale: String(r.locale || 'en-GB'), pushedHash: r.pushed_hash ?? null, updatedAt: String(r.updated_at) }
      const s = await passState(db, p.cardId, p.locale, now, cache)
      if (!s) continue
      const h = hashOf(s)
      if (h === p.pushedHash) continue
      try {
        if (p.platform === 'apple' && d.apple) {
          await db.from('loyalty_passes').update({ pushed_hash: h, pushed_at: now.toISOString(), updated_at: now.toISOString() }).eq('id', p.id)
          const { data: devs } = await db.from('loyalty_pass_devices').select('device_id, push_token').eq('pass_id', p.id)
          const tokens = ((devs as Row[] | null) ?? []).map(x => String(x.push_token))
          if (tokens.length) {
            apns ??= await d.apple.sender()
            const res = await pushUpdate(tokens, apns.send)
            out.pushes += res.sent; out.failed += res.failed
            if (res.gone.length) await db.from('loyalty_pass_devices').delete().eq('pass_id', p.id).in('push_token', res.gone)
          }
          out.apple++
        } else if (p.platform === 'google' && d.google) {
          const lookChanged = !p.pushedHash || p.pushedHash.split(':')[0] !== s.lookHash
          if (lookChanged && !classesDone.has(s.truckId)) { await upsert(d.google.cfg, 'loyaltyClass', loyaltyClass(d.google.cfg, s, d.google.fallbackLogoUrl), d.google.fetch); classesDone.add(s.truckId) }
          await patchObject(d.google.cfg, s, p, d.google.fetch)
          await db.from('loyalty_passes').update({ pushed_hash: h, pushed_at: now.toISOString(), updated_at: now.toISOString() }).eq('id', p.id)
          out.google++
        }
      } catch { out.failed++ }
    }
  } finally { apns?.close() }
  return out
}
