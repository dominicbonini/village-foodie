// lib/loyalty/settings.ts — loyalty-2 (25 December 2026, docs/loyalty-2-report.md): MANAGE › SETTINGS › LOYALTY, server side.
// get_loyalty_settings / update_loyalty_settings (app/api/manage/route.ts) — what the Settings section needs in one read, and the save.
import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'
import { supabaseLoyaltyStore } from './store'
import { readSettings, writeSettings } from './service'
import { STAMPS_DEFAULT, DEFAULT_EXPIRY, type LoyaltySettings, type SettingsInput, type SettingsProblem } from './model'
import { cardLook, logoStampOf, stampUrl, type CardLook } from './view'
import { pictureUrl, truckEmojiOf } from './stamp-emoji'
import { loyaltySwitchOn } from './gate'

type Truck = Record<string, unknown> & { id: string; name?: string | null; logo_storage_path?: string | null; cuisine_type?: string | null; truck_emoji?: string | null }

export interface LoyaltyPage {
  /** The global switch (or the local override) — false: the section is not shown at all. */
  available: boolean
  /** The truck's plan includes it (Pro and Unlimited). False: the section shows locked. */
  planAllows: boolean
  settings: LoyaltySettings
  /** The truck's dishes for the reward picker (active ones; hidden ones flagged), in Manage › Menu's order. loyalty-rewards-1: + category. */
  items: { id: string; name: string; price: number; visible: boolean; categoryId: string | null }[]
  /** loyalty-rewards-1: the menu's categories for "Which items count?" (active ones, in Manage › Menu's order). */
  categories: { id: string; name: string }[]
  look: CardLook
  /** stamps-colour-1: the logo stamp's URL (the "Your logo" chip and stamps), or null when the truck has no (readable) logo. */
  logoStamp: string | null
  /** stamps-colour-1: "Your emoji" — the menu's emoji (truck_emoji, then the cuisine's, then 🍕) and its bundled picture. */
  emoji: { emoji: string; src: string }
}

const defaults = (truckId: string): LoyaltySettings => ({ truckId, enabled: false, enabledAt: null, stampsRequired: STAMPS_DEFAULT, rewardType: null,
  rewardMenuItemId: null, rewardCategoryIds: [], rewardItemIds: [], rewardCapMinor: null, rewardAmountMinor: null, rewardLabel: null, rewardExpiresDays: null, rewardExpiry: DEFAULT_EXPIRY, stampStyle: null })

export async function loyaltyPage(db: SupabaseClient, truck: Truck, planAllows: boolean, req: { headers: { get(n: string): string | null } } | null): Promise<LoyaltyPage | { available: false }> {
  if (!(await loyaltySwitchOn(db, req))) return { available: false }
  const store = supabaseLoyaltyStore(db)
  const settings = (await readSettings(store, truck.id)) ?? defaults(truck.id)
  const [{ data: rows }, { data: cats }] = await Promise.all([
    db.from('menu_items_db').select('id, name, price, is_available, category_id').eq('truck_id', truck.id).eq('is_active', true).order('sort_order', { ascending: true }).order('name'),
    db.from('menu_categories').select('id, name').eq('truck_id', truck.id).eq('is_active', true).order('sort_order', { ascending: true }).order('name'),
  ])
  const items = ((rows ?? []) as { id: string; name: string; price: number | string | null; is_available: boolean | null; category_id: string | null }[])
    .map(r => ({ id: r.id, name: r.name, price: Number(r.price ?? 0), visible: r.is_available !== false, categoryId: r.category_id ?? null }))
  const categories = ((cats ?? []) as { id: string; name: string }[]).map(c => ({ id: String(c.id), name: String(c.name ?? '') }))
  const look = await cardLook(db, truck, settings)
  const logo = await logoStampOf(db, truck)
  const emoji = truckEmojiOf(truck)
  return { available: true, planAllows, settings, items, categories, look,
    logoStamp: logo?.ok && truck.logo_storage_path ? stampUrl(truck.id, truck.logo_storage_path) : null, emoji: { emoji, src: pictureUrl(emoji) } }
}

const pick = (b: Record<string, unknown>): SettingsInput => {
  const out: SettingsInput = {}
  const keys = ['enabled', 'stampsRequired', 'rewardType', 'rewardMenuItemId', 'rewardCategoryIds', 'rewardItemIds', 'rewardCapMinor', 'rewardAmountMinor', 'rewardLabel', 'rewardExpiry', 'stampStyle'] as const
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
