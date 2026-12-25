// lib/loyalty/settings.ts — loyalty-2 (25 December 2026, docs/loyalty-2-report.md): MANAGE › SETTINGS › LOYALTY, server side.
// get_loyalty_settings / update_loyalty_settings (app/api/manage/route.ts) — what the Settings section needs in one read, and the save.
import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { supabaseLoyaltyStore } from './store'
import { readSettings, writeSettings } from './service'
import { STAMPS_DEFAULT, DEFAULT_EXPIRY, type LoyaltySettings, type SettingsInput, type SettingsProblem } from './model'
import { cardLook, markUrl, type CardLook } from './view'
import { markForLogo } from './mark'
import { iconForCuisine } from './icons'
import { loyaltySwitchOn } from './gate'
import { resolveTruckLogo } from '@/lib/truck-logo'

type Truck = Record<string, unknown> & { id: string; name?: string | null; logo_storage_path?: string | null; cuisine_type?: string | null }

export interface LoyaltyPage {
  /** The global switch (or the local override) — false: the section is not shown at all. */
  available: boolean
  /** The truck's plan includes it (Pro and Unlimited). False: the section shows locked. */
  planAllows: boolean
  settings: LoyaltySettings
  /** The truck's dishes for the reward picker (active ones; hidden ones flagged). */
  items: { id: string; name: string; price: number; visible: boolean }[]
  look: CardLook
  /** The logo's mark (for the "Your logo" chip), or null when there is no logo or it doesn't work small. */
  logoMark: string | null
  /** The icon the cuisine suggests (used when there is no logo). */
  cuisineIcon: string
}

const defaults = (truckId: string): LoyaltySettings => ({ truckId, enabled: false, enabledAt: null, stampsRequired: STAMPS_DEFAULT, rewardType: null,
  rewardMenuItemId: null, rewardAmountMinor: null, rewardLabel: null, rewardExpiresDays: null, rewardExpiry: DEFAULT_EXPIRY, stampStyle: null })

export async function loyaltyPage(db: SupabaseClient, truck: Truck, planAllows: boolean, req: { headers: { get(n: string): string | null } } | null): Promise<LoyaltyPage | { available: false }> {
  if (!(await loyaltySwitchOn(db, req))) return { available: false }
  const store = supabaseLoyaltyStore(db)
  const settings = (await readSettings(store, truck.id)) ?? defaults(truck.id)
  const { data: rows } = await db.from('menu_items_db').select('id, name, price, is_available').eq('truck_id', truck.id).eq('is_active', true).order('name')
  const items = ((rows ?? []) as { id: string; name: string; price: number | string | null; is_available: boolean | null }[])
    .map(r => ({ id: r.id, name: r.name, price: Number(r.price ?? 0), visible: r.is_available !== false }))
  const look = await cardLook(db, truck, settings)
  const logoUrl = truck.logo_storage_path ? await resolveTruckLogo(db, truck.id, truck.logo_storage_path) : null
  const mark = logoUrl ? await markForLogo(logoUrl) : null
  return { available: true, planAllows, settings, items, look, logoMark: mark?.ok && truck.logo_storage_path ? markUrl(truck.id, truck.logo_storage_path) : null,
    cuisineIcon: iconForCuisine(truck.cuisine_type) }
}

const pick = (b: Record<string, unknown>): SettingsInput => {
  const out: SettingsInput = {}
  const keys = ['enabled', 'stampsRequired', 'rewardType', 'rewardMenuItemId', 'rewardAmountMinor', 'rewardLabel', 'rewardExpiry', 'stampStyle'] as const
  for (const k of keys) if (b[k] !== undefined) (out as Record<string, unknown>)[k] = b[k]
  if (typeof out.rewardLabel === 'string') out.rewardLabel = out.rewardLabel.trim() || null
  return out
}

export async function saveLoyalty(db: SupabaseClient, truck: Truck, body: Record<string, unknown>, userId: string | null):
  Promise<{ ok: true; settings: LoyaltySettings; look: CardLook } | { ok: false; problems: SettingsProblem[] }> {
  const r = await writeSettings(supabaseLoyaltyStore(db), truck.id, pick(body), userId)
  if (!r.ok) return r
  return { ok: true, settings: r.settings, look: await cardLook(db, truck, r.settings) }
}
